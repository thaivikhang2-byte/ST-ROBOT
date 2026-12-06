import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { readFile, stat, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { createCanvas, GlobalFonts } from '@napi-rs/canvas';
import { validateVideoPlan, renderVideoFrame } from '../frontend/src/modules/video-studio/core/index.mjs';

export const VIDEO_WIDTH = 960;
export const VIDEO_HEIGHT = 540;
export const VIDEO_FPS = 12;
export const MAX_VIDEO_BYTES = 50 * 1024 * 1024;
const FFMPEG = process.env.VIDEO_STUDIO_FFMPEG || 'ffmpeg';
const FFPROBE = process.env.VIDEO_STUDIO_FFPROBE || 'ffprobe';
const ESPEAK = process.env.VIDEO_STUDIO_ESPEAK || 'espeak-ng';
const font = '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf';
GlobalFonts.registerFromPath(font, 'DejaVu Sans');
GlobalFonts.registerFromPath('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', 'DejaVu Sans');

export class RenderError extends Error {
  constructor(code) { super(code); this.name = 'RenderError'; this.code = code; }
}

function check(signal) { if (signal?.aborted) throw new RenderError('VIDEO_STUDIO_CANCELLED'); }

/** No shell, inherited provider credentials, user paths or executable arguments. */
export function runTool(binary, args, { signal, input, timeoutMs = 60000 } = {}) {
  check(signal);
  return new Promise((resolve, reject) => {
    const child = spawn(binary, args, { stdio: ['pipe', 'pipe', 'pipe'],
      env: { PATH: process.env.PATH, LANG: 'C.UTF-8', HOME: '/tmp' } });
    let stdout = '', stderr = '', timedOut = false, settled = false;
    const stop = () => child.kill('SIGKILL');
    const timer = setTimeout(() => { timedOut = true; stop(); }, timeoutMs);
    const finish = (error) => {
      if (settled) return;
      settled = true; clearTimeout(timer); signal?.removeEventListener('abort', stop);
      if (signal?.aborted) reject(new RenderError('VIDEO_STUDIO_CANCELLED'));
      else if (timedOut) reject(new RenderError('VIDEO_STUDIO_TOOL_TIMEOUT'));
      else if (error) reject(new RenderError('VIDEO_STUDIO_RENDER_FAILED'));
      else resolve({ stdout, stderr });
    };
    signal?.addEventListener('abort', stop, { once: true });
    child.stdout.on('data', bytes => { stdout = (stdout + bytes.toString()).slice(-65536); });
    child.stderr.on('data', bytes => { stderr = (stderr + bytes.toString()).slice(-65536); });
    child.once('error', finish);
    child.once('close', code => finish(code === 0 ? null : Error('Tool exited')));
    child.stdin.on('error', () => {});
    child.stdin.end(input || '');
    if (signal?.aborted) stop();
  });
}

export async function runtimeCapabilities() {
  const timeout = AbortSignal.timeout(12000);
  try {
    await runTool(FFMPEG, ['-version'], { signal: timeout, timeoutMs: 10000 });
    await runTool(FFPROBE, ['-version'], { signal: timeout, timeoutMs: 10000 });
    const voices = await runTool(ESPEAK, ['--voices=vi'], { signal: timeout, timeoutMs: 10000 });
    if (!/\bvi\b/.test(voices.stdout)) return false;
    return true;
  } catch { return false; }
}

async function mediaInfo(path, signal) {
  const { stdout } = await runTool(FFPROBE, ['-v', 'error', '-show_entries',
    'format=duration:stream=codec_type,codec_name,width,height', '-of', 'json', path], { signal });
  let info;
  try { info = JSON.parse(stdout); } catch { throw new RenderError('VIDEO_STUDIO_MEDIA_INVALID'); }
  const duration = Number(info?.format?.duration);
  if (!Number.isFinite(duration) || duration <= 0 || duration > 181) throw new RenderError('VIDEO_STUDIO_MEDIA_INVALID');
  return { ...info, duration };
}

async function writeFrame(stream, bytes, childFinished, signal) {
  check(signal);
  if (stream.destroyed) throw new RenderError('VIDEO_STUDIO_RENDER_FAILED');
  if (!stream.write(bytes)) {
    await Promise.race([once(stream, 'drain'), childFinished.then(() => { throw new RenderError('VIDEO_STUDIO_RENDER_FAILED'); })]);
  }
  check(signal);
}

export async function renderVideo(inputPlan, { directory, signal, onProgress = () => {} } = {}) {
  const requested = validateVideoPlan(inputPlan);
  check(signal); onProgress({ progress: 3, stage: 'narration' });
  const sceneDurations = [], narrationDurations = [], speechFiles = [];
  for (let index = 0; index < requested.scenes.length; index++) {
    check(signal);
    const scene = requested.scenes[index];
    const speechFile = join(directory, `speech-${index}.wav`);
    await runTool(ESPEAK, ['-v', 'vi', '-s', '165', '-p', '48', '-a', '150', '-w', speechFile, '--stdin'],
      { signal, input: scene.narration, timeoutMs: 30000 });
    const info = await mediaInfo(speechFile, signal);
    const duration = Math.max(scene.durationSeconds, Math.ceil((info.duration + 0.45) * VIDEO_FPS) / VIDEO_FPS);
    if (duration > 60) throw new RenderError('VIDEO_STUDIO_NARRATION_TOO_LONG');
    sceneDurations.push(duration); narrationDurations.push(info.duration); speechFiles.push(speechFile);
    onProgress({ progress: 5 + Math.round((index + 1) / requested.scenes.length * 17), stage: 'narration' });
  }
  const durationSeconds = sceneDurations.reduce((sum, duration) => sum + duration, 0);
  if (durationSeconds > 180) throw new RenderError('VIDEO_STUDIO_NARRATION_TOO_LONG');
  const plan = validateVideoPlan({ ...requested, durationSeconds,
    scenes: requested.scenes.map((scene, index) => ({ ...scene, durationSeconds: sceneDurations[index], narrationSeconds: narrationDurations[index] })) });
  const narrationFile = join(directory, 'narration.wav');
  const filters = sceneDurations.map((duration, index) =>
    `[${index}:a]aformat=sample_fmts=s16:sample_rates=22050:channel_layouts=mono,apad,atrim=duration=${duration.toFixed(6)},asetpts=PTS-STARTPTS[a${index}]`).join(';')
    + ';' + sceneDurations.map((_duration, index) => `[a${index}]`).join('')
    + `concat=n=${sceneDurations.length}:v=0:a=1[aout]`;
  await runTool(FFMPEG, ['-hide_banner', '-loglevel', 'error', '-nostdin', ...speechFiles.flatMap(path => ['-i', path]),
    '-filter_complex', filters, '-map', '[aout]', '-c:a', 'pcm_s16le', '-y', narrationFile], { signal });
  onProgress({ progress: 25, stage: 'rendering' });
  const output = join(directory, 'video.mp4');
  const child = spawn(FFMPEG, ['-hide_banner', '-loglevel', 'error', '-nostdin', '-f', 'image2pipe',
    '-framerate', String(VIDEO_FPS), '-vcodec', 'png', '-i', 'pipe:0', '-i', narrationFile,
    '-map', '0:v:0', '-map', '1:a:0', '-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '26',
    '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '96k', '-movflags', '+faststart',
    '-t', durationSeconds.toFixed(6), '-shortest', '-threads', '1', '-fs', String(MAX_VIDEO_BYTES), '-y', output],
  { stdio: ['pipe', 'ignore', 'pipe'], env: { PATH: process.env.PATH, LANG: 'C.UTF-8', HOME: '/tmp' } });
  let logs = '', finished = false;
  child.stderr.on('data', bytes => { logs = (logs + bytes.toString()).slice(-4096); });
  child.stdin.on('error', () => {});
  const kill = () => child.kill('SIGKILL');
  signal?.addEventListener('abort', kill, { once: true });
  const timeout = setTimeout(kill, 420000);
  const childFinished = new Promise((resolve, reject) => {
    child.once('error', () => { finished = true; reject(new RenderError('VIDEO_STUDIO_RENDER_FAILED')); });
    child.once('close', code => { finished = true; code === 0 ? resolve() : reject(new RenderError('VIDEO_STUDIO_RENDER_FAILED')); });
  });
  // Attach a rejection handler before producing frames, including early encoder failures.
  childFinished.catch(() => {});
  try {
    const canvas = createCanvas(VIDEO_WIDTH, VIDEO_HEIGHT), ctx = canvas.getContext('2d');
    const frames = Math.ceil(durationSeconds * VIDEO_FPS);
    for (let frame = 0; frame < frames; frame++) {
      check(signal);
      if (finished) throw new RenderError('VIDEO_STUDIO_RENDER_FAILED');
      renderVideoFrame(ctx, plan, frame / VIDEO_FPS, { width: VIDEO_WIDTH, height: VIDEO_HEIGHT });
      await writeFrame(child.stdin, canvas.toBuffer('image/png'), childFinished, signal);
      if (frame % VIDEO_FPS === 0) onProgress({ progress: 25 + Math.floor(frame / frames * 70), stage: 'rendering' });
    }
    child.stdin.end(); await childFinished; check(signal);
  } finally { clearTimeout(timeout); signal?.removeEventListener('abort', kill); if (!finished) kill(); }
  onProgress({ progress: 97, stage: 'checking' });
  const info = await mediaInfo(output, signal), metadata = await stat(output);
  if (metadata.size < 1024 || metadata.size >= MAX_VIDEO_BYTES
    || !info.streams?.some(stream => stream.codec_type === 'video' && stream.codec_name === 'h264'
      && stream.width === VIDEO_WIDTH && stream.height === VIDEO_HEIGHT)
    || !info.streams?.some(stream => stream.codec_type === 'audio' && stream.codec_name === 'aac')
    || Math.abs(info.duration - durationSeconds) > 1) throw new RenderError('VIDEO_STUDIO_MEDIA_INVALID');
  const sha256 = createHash('sha256').update(await readFile(output)).digest('hex');
  await Promise.all(speechFiles.concat(narrationFile).map(path => unlink(path).catch(() => {})));
  onProgress({ progress: 100, stage: 'ready' });
  return { path: output, plan, durationSeconds: info.duration, byteLength: metadata.size, sha256,
    width: VIDEO_WIDTH, height: VIDEO_HEIGHT, fps: VIDEO_FPS, voice: 'espeak-ng-vi' };
}
