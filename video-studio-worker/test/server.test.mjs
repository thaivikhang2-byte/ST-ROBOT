import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { createStudioWorker, captionsFor } from '../server.mjs';
import { createCatalogPlan } from '../../frontend/src/modules/video-studio/core/index.mjs';

const secret = 'fixture-video-worker-secret-only-32-characters';
const auth = { Authorization: 'Bearer ' + secret };
const plan = createCatalogPlan({ topicId: 'arduino-distance', durationSeconds: 30, level: 'beginner', style: 'guided' });
const wait = () => new Promise(resolve => setTimeout(resolve, 10));
async function fixture(options = {}) {
  const rootDirectory = await mkdtemp(join(tmpdir(), 'strobot-video-api-test-'));
  const worker = createStudioWorker({ secret, rootDirectory, ...options });
  worker.server.listen(0, '127.0.0.1'); await once(worker.server, 'listening');
  const base = 'http://127.0.0.1:' + worker.server.address().port;
  const request = (path, options = {}) => fetch(base + path, { ...options, headers: { ...auth, ...options.headers } });
  const create = () => request('/jobs', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ plan }) });
  return { worker, rootDirectory, base, request, create, async close() { await worker.close(); await rm(rootDirectory, { recursive: true, force: true }); } };
}
async function rendered(input, { directory, onProgress }) {
  const bytes = Buffer.from('fixture-private-video-data');
  const path = join(directory, 'video.mp4'); await writeFile(path, bytes);
  onProgress({ progress: 95, stage: 'checking' });
  return { path, plan: input, durationSeconds: input.durationSeconds, byteLength: bytes.length,
    sha256: createHash('sha256').update(bytes).digest('hex') };
}

test('health is source-free; every private route requires the worker credential', async () => {
  const f = await fixture({ renderer: rendered });
  try {
    const health = await fetch(f.base + '/health'); assert.equal(health.status, 200);
    const metadata = await health.json();
    assert.equal(metadata.service, 'strobot-video-studio'); assert.equal(metadata.version, 1);
    assert(!JSON.stringify(metadata).includes(secret));
    for (const path of ['/jobs', '/jobs/00000000-0000-4000-8000-000000000000', '/jobs/00000000-0000-4000-8000-000000000000/video']) {
      const response = await fetch(f.base + path); assert.equal(response.status, 401);
      assert.equal((await response.json()).code, 'VIDEO_STUDIO_AUTH');
    }
    const expired = await f.request('/jobs/00000000-0000-4000-8000-000000000000');
    assert.equal(expired.status, 410);
    assert.equal((await expired.json()).code, 'VIDEO_STUDIO_JOB_EXPIRED');
  } finally { await f.close(); }
});

test('creates an asynchronous job, serves only its ready result, timing plan, captions and bounded ranges', async () => {
  const f = await fixture({ renderer: rendered });
  try {
    const response = await f.create(); assert.equal(response.status, 202);
    const created = await response.json(); assert.equal(created.status, 'queued');
    assert(!JSON.stringify(created).includes(plan.scenes[0].narration));
    let status;
    for (let i = 0; i < 100; i++) {
      status = await (await f.request('/jobs/' + created.id)).json();
      if (status.status === 'ready') break;
      await wait();
    }
    assert.equal(status.status, 'ready'); assert.equal(status.progress, 100);
    assert.match(status.sha256, /^[a-f0-9]{64}$/);
    const media = await f.request('/jobs/' + created.id + '/video'); assert.equal(media.headers.get('content-type'), 'video/mp4');
    assert.equal(await media.text(), 'fixture-private-video-data');
    const range = await f.request('/jobs/' + created.id + '/video', { headers: { Range: 'bytes=0-6' } });
    assert.equal(range.status, 206); assert.equal(await range.text(), 'fixture');
    const invalidRange = await f.request('/jobs/' + created.id + '/video', { headers: { Range: 'bytes=999999-' } });
    assert.equal(invalidRange.status, 416);
    assert.deepEqual(await (await f.request('/jobs/' + created.id + '/plan')).json(), plan);
    assert.equal(await (await f.request('/jobs/' + created.id + '/captions')).text(), captionsFor(plan));
    const cancel = await f.request('/jobs/' + created.id, { method: 'DELETE' });
    assert.equal((await cancel.json()).status, 'cancelled');
    assert.equal((await f.request('/jobs/' + created.id + '/video')).status, 409);
    assert.deepEqual(await readdir(f.rootDirectory), []);
  } finally { await f.close(); }
});

test('bounds queue, cancels active work and excludes arbitrary provider messages', async () => {
  const renderer = async (_input, { signal }) => {
    await new Promise((resolve, reject) => signal.addEventListener('abort', () => reject(Error('private-secret-must-not-leave')), { once: true }));
  };
  const f = await fixture({ renderer });
  try {
    const created = [];
    for (let i = 0; i < 3; i++) created.push(await (await f.create()).json());
    const full = await f.create(); assert.equal(full.status, 429); assert.equal((await full.json()).code, 'VIDEO_STUDIO_QUEUE_FULL');
    const cancel = await f.request('/jobs/' + created[0].id, { method: 'DELETE' });
    const body = await cancel.json(); assert.equal(body.status, 'cancelled');
    assert(!JSON.stringify(body).includes('private-secret'));
    let next;
    for (let i = 0; i < 30; i++) {
      next = await f.create();
      if (next.status === 202) break;
      assert.equal(next.status, 429); await next.arrayBuffer(); await wait();
    }
    assert.equal(next.status, 202, 'Cancelled native work must finish cleanup and release its queue slot');
  } finally { await f.close(); }
});

test('expired storage is deleted and cannot be presented as a surviving video', async () => {
  let time = Date.now();
  const f = await fixture({ renderer: rendered, now: () => time, ttlMs: 100 });
  try {
    const created = await (await f.create()).json();
    for (let i = 0; i < 100; i++) {
      const body = await (await f.request('/jobs/' + created.id)).json();
      if (body.status === 'ready') break;
      await wait();
    }
    time += 101; await f.worker.cleanup();
    assert.equal((await f.request('/jobs/' + created.id)).status, 410);
    assert.deepEqual(await readdir(f.rootDirectory), []);
  } finally { await f.close(); }
});

test('validates the supported STEM plan and cannot accept arbitrary renderer paths or keys', async () => {
  const f = await fixture({ renderer: rendered });
  try {
    for (const input of [{ plan, output: '/tmp/escape' }, { plan: { ...plan, topicId: 'politics' } }, { plan: null }]) {
      const response = await f.request('/jobs', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(input) });
      assert.equal(response.status, 400); assert.equal((await response.json()).code, 'VIDEO_STUDIO_PLAN_INVALID');
    }
  } finally { await f.close(); }
});

test('reports real rendering phases, queue order and elapsed work without inventing completed progress', async () => {
  let time = Date.now(), release;
  const started = new Promise(resolve => { release = resolve; });
  let emit, finish;
  const renderer = async (input, options) => {
    emit = options.onProgress; release();
    await new Promise((resolve, reject) => {
      finish = resolve;
      options.signal.addEventListener('abort', () => reject(Error('aborted')), { once: true });
    });
    return rendered(input, options);
  };
  const f = await fixture({ renderer, now: () => time });
  try {
    const first = await (await f.create()).json(); await started;
    const second = await (await f.create()).json();
    assert.equal(first.phase, 'queued');
    const queued = await (await f.request('/jobs/' + second.id)).json();
    assert.equal(queued.queuePosition, 1); assert.equal(queued.elapsedSeconds, 0);
    time += 12000;
    emit({ progress: 30, stage: 'rendering', phase: 'frames' });
    const status = await (await f.request('/jobs/' + first.id)).json();
    assert.equal(status.phase, 'frames'); assert.equal(status.progress, 30);
    assert.equal(status.elapsedSeconds, 12); assert.equal(status.updatedAt, new Date(time).toISOString());
    assert.equal(status.queuePosition, 0);
    time += 2000;
    const stillWorking = await (await f.request('/jobs/' + first.id)).json();
    assert.equal(stillWorking.progress, 30, 'Elapsed time must not fabricate encoded frames');
    assert.equal(stillWorking.elapsedSeconds, 14);
    finish();
    await f.request('/jobs/' + second.id, { method: 'DELETE' });
  } finally { await f.close(); }
});

test('a timed-out render reaches a terminal state, removes partial files and releases its queue slot', async () => {
  let calls = 0;
  const renderer = async (input, options) => {
    calls++;
    if (calls > 1) return rendered(input, options);
    await writeFile(join(options.directory, 'partial.mp4'), 'incomplete-private-video');
    options.onProgress({ progress: 30, stage: 'rendering', phase: 'frames' });
    await new Promise((resolve, reject) => options.signal.addEventListener('abort', () => reject(Error('private tool error')), { once: true }));
  };
  const f = await fixture({ renderer, renderTimeoutMs: 60 });
  try {
    const first = await (await f.create()).json();
    const second = await (await f.create()).json();
    let status, next;
    for (let i = 0; i < 100; i++) {
      status = await (await f.request('/jobs/' + first.id)).json();
      next = await (await f.request('/jobs/' + second.id)).json();
      if (status.status === 'failed' && next.status === 'ready') break;
      await wait();
    }
    assert.equal(status.status, 'failed'); assert.equal(status.phase, 'failed');
    assert.equal(status.errorCode, 'VIDEO_STUDIO_RENDER_TIMEOUT');
    assert.equal(status.progress, 30); assert.equal(next.status, 'ready');
    assert(!JSON.stringify(status).includes('private tool error'));
    assert.equal((await f.request('/jobs/' + first.id + '/video')).status, 409);
    assert.equal((await readdir(f.rootDirectory)).length, 1, 'Only the next completed render retains files');
  } finally { await f.close(); }
});


test('a missing completed file returns a typed expiry before sending successful download headers', async () => {
  let mediaPath;
  const f = await fixture({ renderer: async (input, options) => {
    const result = await rendered(input, options); mediaPath = result.path; return result;
  } });
  try {
    const created = await (await f.create()).json();
    for (let i = 0; i < 100; i++) {
      const status = await (await f.request('/jobs/' + created.id)).json();
      if (status.status === 'ready') break;
      await wait();
    }
    await rm(mediaPath);
    const response = await f.request('/jobs/' + created.id + '/video');
    assert.equal(response.status, 410); assert.equal((await response.json()).code, 'VIDEO_STUDIO_JOB_EXPIRED');
    assert.equal((await f.request('/jobs/' + created.id)).status, 410);
  } finally { await f.close(); }
});

test('keeps safe speech failure codes and excludes native diagnostic text', async () => {
  for (const code of ['VIDEO_STUDIO_VOICE_UNAVAILABLE', 'VIDEO_STUDIO_VOICE_TIMEOUT', 'VIDEO_STUDIO_NARRATION_INVALID']) {
    const f = await fixture({ renderer: async () => { const error = new Error('native private narration'); error.code = code; throw error; } });
    try {
      const created = await (await f.create()).json();
      let status;
      for (let i = 0; i < 100; i++) {
        status = await (await f.request('/jobs/' + created.id)).json();
        if (status.status === 'failed') break;
        await wait();
      }
      assert.equal(status.status, 'failed'); assert.equal(status.errorCode, code);
      assert(!JSON.stringify(status).includes('native private narration'));
    } finally { await f.close(); }
  }
});
