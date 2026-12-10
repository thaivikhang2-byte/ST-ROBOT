import http from 'node:http';
import { createReadStream } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm, readdir, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { randomUUID, timingSafeEqual } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { validateVideoPlan, getCaptionCues } from '../frontend/src/modules/video-studio/core/index.mjs';
import { renderVideo, runtimeCapabilities, VIDEO_WIDTH, VIDEO_HEIGHT, VIDEO_FPS } from './render.mjs';
import { VOICE_ID, synthesizeNarration } from './speech.mjs';

const errors = Object.freeze({
  VIDEO_STUDIO_AUTH: 'Máy chủ dựng video yêu cầu xác thực.',
  VIDEO_STUDIO_PLAN_INVALID: 'Kịch bản video chưa hợp lệ.',
  VIDEO_STUDIO_QUEUE_FULL: 'Bộ dựng đang xử lý đủ số video cho phép. Hãy thử lại sau.',
  VIDEO_STUDIO_RATE_LIMIT: 'Đã đạt giới hạn dựng video trong một giờ.',
  VIDEO_STUDIO_STORAGE_LIMIT: 'Bộ nhớ video tạm đã đầy. Hãy tải và xóa bản cũ hoặc chờ hết hạn.',
  VIDEO_STUDIO_JOB_EXPIRED: 'Video tạm không còn trên bộ dựng. Hãy tạo lại từ kịch bản đã lưu.',
  VIDEO_STUDIO_NOT_READY: 'Video chưa sẵn sàng để tải.',
  NOT_FOUND: 'Không có đường dẫn này.',
});
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const knownFailures = new Set(['VIDEO_STUDIO_RENDER_FAILED', 'VIDEO_STUDIO_RENDER_TIMEOUT',
  'VIDEO_STUDIO_NARRATION_TOO_LONG', 'VIDEO_STUDIO_MEDIA_INVALID', 'VIDEO_STUDIO_VOICE_UNAVAILABLE',
  'VIDEO_STUDIO_VOICE_TIMEOUT', 'VIDEO_STUDIO_NARRATION_INVALID']);
function authorized(header, secret) {
  const expected = Buffer.from('Bearer ' + secret), supplied = Buffer.from(typeof header === 'string' ? header : '');
  return expected.length === supplied.length && timingSafeEqual(expected, supplied);
}
const stamp = seconds => {
  const ms = Math.round(seconds * 1000);
  return [Math.floor(ms / 3600000), Math.floor(ms / 60000) % 60, Math.floor(ms / 1000) % 60]
    .map(value => String(value).padStart(2, '0')).join(':') + '.' + String(ms % 1000).padStart(3, '0');
};
export function captionsFor(plan) {
  return 'WEBVTT\n\n' + getCaptionCues(plan).map((cue, index) => {
    const text = cue.text.replace(/-->/g, '→').replace(/[\r\n]+/g, ' ');
    return `${index + 1}\n${stamp(cue.startSeconds)} --> ${stamp(cue.endSeconds)}\n${text}\n`;
  }).join('\n');
}

export function createStudioWorker({ secret, renderer = renderVideo, available = true,
  rootDirectory = join(tmpdir(), 'strobot-video-studio'), now = Date.now,
  ttlMs = 3600000, renderTimeoutMs = 480000 } = {}) {
  if (typeof secret !== 'string' || secret.length < 32) throw Error('VIDEO_STUDIO_WORKER_SECRET must contain at least 32 characters');
  const jobs = new Map(), queue = [];
  let active = null, closed = false, rateWindow = now(), createdInWindow = 0;
  const view = job => ({ id: job.id, status: job.status, stage: job.stage, phase: job.phase, progress: job.progress,
    updatedAt: new Date(job.updatedAt).toISOString(),
    elapsedSeconds: job.startedAt != null ? Math.max(0, Math.floor(((job.endedAt ?? now()) - job.startedAt) / 1000)) : 0,
    queuePosition: job.status === 'queued' ? Math.max(1, queue.indexOf(job) + 1) : 0,
    createdAt: new Date(job.createdAt).toISOString(), expiresAt: new Date(job.expiresAt).toISOString(),
    requestedDurationSeconds: job.requestedDurationSeconds,
    ...(job.result ? { durationSeconds: job.result.durationSeconds, byteLength: job.result.byteLength,
      sha256: job.result.sha256, width: VIDEO_WIDTH, height: VIDEO_HEIGHT, fps: VIDEO_FPS, voice: VOICE_ID } : {}),
    ...(job.errorCode ? { errorCode: job.errorCode } : {}) });
  const removeDirectory = job => job.directory ? rm(job.directory, { recursive: true, force: true }).catch(() => {}) : Promise.resolve();
  const retainedBytes = () => [...jobs.values()].reduce((sum, job) => sum + (job.result?.byteLength || 0), 0);
  async function cleanup() {
    const expired = [...jobs.values()].filter(job => job.expiresAt <= now());
    for (const job of expired) {
      job.controller.abort(); jobs.delete(job.id);
      const index = queue.indexOf(job); if (index >= 0) queue.splice(index, 1);
      if (job !== active) await removeDirectory(job);
    }
  }
  async function pump() {
    if (active || closed) return;
    const job = queue.shift(); if (!job) return;
    if (job.status !== 'queued' || !jobs.has(job.id)) { void pump(); return; }
    active = job; job.status = 'rendering'; job.stage = 'narration'; job.phase = 'speech'; job.progress = 1;
    job.startedAt = now(); job.updatedAt = now();
    job.finished = new Promise(resolve => { job.finish = resolve; });
    const deadline = setTimeout(() => { job.timedOut = true; job.controller.abort(); }, renderTimeoutMs);
    try {
      await mkdir(rootDirectory, { recursive: true, mode: 0o700 });
      job.directory = await mkdtemp(join(rootDirectory, 'job-'));
      if (job.controller.signal.aborted) throw Error('cancelled');
      const result = await renderer(job.plan, { directory: job.directory, signal: job.controller.signal,
        onProgress: progress => {
          if (job.status !== 'rendering') return;
          if (Number.isFinite(progress.progress)) job.progress = Math.max(job.progress, Math.min(99, Math.floor(progress.progress)));
          if (['narration', 'rendering', 'checking'].includes(progress.stage)) job.stage = progress.stage;
          if (['speech', 'frames', 'encoding', 'verifying'].includes(progress.phase)) job.phase = progress.phase;
          job.updatedAt = now();
        } });
      if (job.controller.signal.aborted || !jobs.has(job.id)) throw Error('cancelled');
      job.result = result; job.plan = validateVideoPlan(result.plan); job.status = 'ready'; job.stage = 'ready'; job.phase = 'ready'; job.progress = 100;
    } catch (error) {
      if (job.timedOut) { job.status = 'failed'; job.errorCode = 'VIDEO_STUDIO_RENDER_TIMEOUT'; }
      else if (job.controller.signal.aborted) { job.status = 'cancelled'; job.errorCode = 'VIDEO_STUDIO_CANCELLED'; }
      else { job.status = 'failed'; job.errorCode = error?.code === 'VIDEO_STUDIO_TOOL_TIMEOUT'
        ? 'VIDEO_STUDIO_RENDER_TIMEOUT' : knownFailures.has(error?.code) ? error.code : 'VIDEO_STUDIO_RENDER_FAILED'; }
      job.stage = job.status; job.phase = job.status; job.result = null;
      await removeDirectory(job);
    } finally {
      clearTimeout(deadline); job.updatedAt = now(); job.endedAt = now(); active = null; job.finish();
      if (!jobs.has(job.id)) await removeDirectory(job);
      if (!closed) queueMicrotask(() => void pump());
    }
  }
  const interval = setInterval(() => { void cleanup(); }, 60000); interval.unref();
  const server = http.createServer(async (req, res) => {
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    const send = (status, body) => { if (!res.destroyed) { res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' }); res.end(JSON.stringify(body)); } };
    const fail = (status, code) => send(status, { code, message: errors[code] || errors.NOT_FOUND });
    try {
      if (req.method === 'GET' && req.url === '/health') return send(available ? 200 : 503, {
        status: available ? 'ok' : 'unavailable', service: 'strobot-video-studio', version: 1,
        rendering: { formats: ['video/mp4'], voice: VOICE_ID, width: VIDEO_WIDTH, height: VIDEO_HEIGHT, fps: VIDEO_FPS },
      });
      if (!authorized(req.headers.authorization, secret)) { req.resume(); return fail(401, 'VIDEO_STUDIO_AUTH'); }
      await cleanup();
      if (req.method === 'POST' && req.url === '/speech') {
        if (!available) return fail(503, 'VIDEO_STUDIO_NOT_READY');
        if (!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type'] || '') || Number(req.headers['content-length'] || 0) > 8192) {
          req.resume(); return fail(400, 'VIDEO_STUDIO_PLAN_INVALID');
        }
        const chunks = []; let size = 0;
        for await (const chunk of req) {
          size += chunk.length;
          if (size > 8192) return fail(413, 'VIDEO_STUDIO_PLAN_INVALID');
          chunks.push(chunk);
        }
        let text = '';
        try {
          const input = JSON.parse(Buffer.concat(chunks).toString('utf8'));
          if (!input || typeof input.text !== 'string' || !input.text.trim() || input.text.length > 3000) throw Error();
          text = input.text.trim();
        } catch { return fail(400, 'VIDEO_STUDIO_NARRATION_INVALID'); }
        await mkdir(rootDirectory, { recursive: true, mode: 0o700 });
        const dir = await mkdtemp(join(rootDirectory, 'tts-'));
        try {
          const out = await synthesizeNarration([{ narration: text }], dir, { signal: AbortSignal.timeout(25000) });
          const wav = await readFile(out.files[0]);
          res.writeHead(200, { 'Content-Type': 'audio/wav', 'Content-Length': wav.length });
          res.end(wav);
          return;
        } finally {
          await rm(dir, { recursive: true, force: true }).catch(() => {});
        }
      }
      if (req.method === 'POST' && req.url === '/jobs') {
        if (!available) return fail(503, 'VIDEO_STUDIO_NOT_READY');
        if (!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type'] || '') || Number(req.headers['content-length'] || 0) > 65536) {
          req.resume(); return fail(400, 'VIDEO_STUDIO_PLAN_INVALID');
        }
        const chunks = []; let size = 0;
        for await (const chunk of req) {
          size += chunk.length;
          if (size > 65536) return fail(413, 'VIDEO_STUDIO_PLAN_INVALID');
          chunks.push(chunk);
        }
        let plan;
        try {
          const input = JSON.parse(Buffer.concat(chunks).toString('utf8'));
          if (!input || typeof input !== 'object' || Array.isArray(input) || Object.keys(input).some(key => key !== 'plan')) throw Error();
          plan = validateVideoPlan(input.plan);
        } catch { return fail(400, 'VIDEO_STUDIO_PLAN_INVALID'); }
        if (queue.length + Number(Boolean(active)) >= 3) return fail(429, 'VIDEO_STUDIO_QUEUE_FULL');
        if (retainedBytes() >= 200 * 1024 * 1024 || jobs.size >= 20) return fail(429, 'VIDEO_STUDIO_STORAGE_LIMIT');
        if (now() - rateWindow >= 3600000) { rateWindow = now(); createdInWindow = 0; }
        if (createdInWindow >= 20) return fail(429, 'VIDEO_STUDIO_RATE_LIMIT');
        const createdAt = now(), id = randomUUID();
        const job = { id, plan, requestedDurationSeconds: plan.durationSeconds, status: 'queued', stage: 'queued', progress: 0,
          createdAt, updatedAt: createdAt, phase: 'queued', expiresAt: createdAt + ttlMs, controller: new AbortController(), directory: null, result: null };
        jobs.set(id, job); queue.push(job); createdInWindow++;
        send(202, view(job)); queueMicrotask(() => void pump()); return;
      }
      const match = /^\/jobs\/([^/]+)(?:\/(video|plan|captions))?$/.exec(req.url || '');
      if (!match || !uuid.test(match[1])) return fail(404, 'NOT_FOUND');
      const job = jobs.get(match[1]); if (!job) return fail(410, 'VIDEO_STUDIO_JOB_EXPIRED');
      if (req.method === 'DELETE' && !match[2]) {
        if (job.status !== 'cancelled') {
          job.controller.abort(); job.status = 'cancelled'; job.stage = 'cancelled'; job.phase = 'cancelled'; job.updatedAt = now(); job.endedAt = now(); job.errorCode = 'VIDEO_STUDIO_CANCELLED';
          const index = queue.indexOf(job); if (index >= 0) queue.splice(index, 1);
          if (active !== job) { job.result = null; await removeDirectory(job); }
        }
        return send(200, view(job));
      }
      if (req.method !== 'GET') return fail(404, 'NOT_FOUND');
      if (!match[2]) return send(200, view(job));
      if (job.status !== 'ready' || !job.result) return fail(409, 'VIDEO_STUDIO_NOT_READY');
      if (match[2] === 'plan') return send(200, job.plan);
      if (match[2] === 'captions') {
        res.writeHead(200, { 'Content-Type': 'text/vtt; charset=utf-8', 'Content-Disposition': 'attachment; filename="strobot-captions.vtt"' });
        res.end(captionsFor(job.plan)); return;
      }
      const metadata = await stat(job.result.path).catch(() => null);
      if (!metadata?.isFile() || metadata.size !== job.result.byteLength) {
        jobs.delete(job.id); await removeDirectory(job);
        return fail(410, 'VIDEO_STUDIO_JOB_EXPIRED');
      }
      const size = job.result.byteLength;
      let start = 0, end = size - 1;
      const range = req.headers.range;
      if (range) {
        const parts = /^bytes=(\d+)-(\d*)$/.exec(range);
        if (!parts || Number(parts[1]) >= size || (parts[2] && Number(parts[2]) < Number(parts[1]))) {
          res.writeHead(416, { 'Content-Range': `bytes */${size}` }); res.end(); return;
        }
        start = Number(parts[1]); end = parts[2] ? Math.min(size - 1, Number(parts[2])) : end;
      }
      res.writeHead(range ? 206 : 200, { 'Content-Type': 'video/mp4', 'Content-Length': end - start + 1,
        'Accept-Ranges': 'bytes', 'Content-Disposition': 'inline; filename="strobot-lesson.mp4"',
        ...(range ? { 'Content-Range': `bytes ${start}-${end}/${size}` } : {}) });
      const stream = createReadStream(job.result.path, { start, end });
      stream.once('error', () => res.destroy());
      res.once('close', () => stream.destroy()); stream.pipe(res);
    } catch { if (!res.headersSent) fail(500, 'VIDEO_STUDIO_NOT_READY'); else res.destroy(); }
  });
  server.requestTimeout = 30000; server.headersTimeout = 10000; server.keepAliveTimeout = 5000;
  async function close() {
    closed = true; clearInterval(interval);
    for (const job of jobs.values()) job.controller.abort();
    queue.length = 0;
    if (active?.finished) {
      let timer;
      try { await Promise.race([active.finished, new Promise(resolve => { timer = setTimeout(resolve, 3000); })]); }
      finally { clearTimeout(timer); }
    }
    await new Promise(resolve => server.close(resolve));
    await Promise.all([...jobs.values()].map(removeDirectory)); jobs.clear();
  }
  return { server, close, cleanup };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const available = await runtimeCapabilities();
  if (!available) throw Error('VIDEO_STUDIO_RUNTIME_UNAVAILABLE: FFmpeg, ffprobe and the offline Vietnamese neural voice are required');
  const rootDirectory = join(tmpdir(), 'strobot-video-studio');
  await mkdir(rootDirectory, {recursive:true, mode:0o700});
  // Jobs are process-local. Remove only this renderer's abandoned temporary
  // directories after restart; the API truthfully expires their old IDs.
  for (const entry of await readdir(rootDirectory, {withFileTypes:true}))
    if (entry.isDirectory() && /^job-[A-Za-z0-9]+$/.test(entry.name)) await rm(join(rootDirectory, entry.name), {recursive:true, force:true});
  const worker = createStudioWorker({ secret: process.env.VIDEO_STUDIO_WORKER_SECRET });
  worker.server.listen(Number(process.env.PORT || 8090), '0.0.0.0');
  for (const event of ['SIGTERM', 'SIGINT']) process.once(event, () => { void worker.close().then(() => process.exit(0)); });
}
