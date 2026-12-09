import { spawn } from 'node:child_process';
import { readFile, stat, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { createCanvas, GlobalFonts } from '@napi-rs/canvas';
import { VOICE_ID, speechRuntimeCapabilities, synthesizeNarration } from './speech.mjs';
import { validateVideoPlan, createVideoRenderer } from '../frontend/src/modules/video-studio/core/index.mjs';

export const VIDEO_WIDTH = 960;
export const VIDEO_HEIGHT = 540;
export const VIDEO_FPS = 12;
export const MAX_VIDEO_BYTES = 50 * 1024 * 1024;
const FFMPEG = process.env.VIDEO_STUDIO_FFMPEG || 'ffmpeg';
const FFPROBE = process.env.VIDEO_STUDIO_FFPROBE || 'ffprobe';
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
    if (!await speechRuntimeCapabilities()) return false;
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

/** Wait for the write callback rather than adding a childFinished promise handler
 * for every blocked frame. Only one raw frame may be buffered by the producer. */
async function writeFrame(stream, bytes, signal) {
  check(signal);
  if (stream.destroyed || stream.writableEnded) throw new RenderError('VIDEO_STUDIO_RENDER_FAILED');
  await new Promise((resolve, reject) => {
    const abort = () => { cleanup(); reject(new RenderError('VIDEO_STUDIO_CANCELLED')); };
    const close = () => { cleanup(); reject(new RenderError('VIDEO_STUDIO_RENDER_FAILED')); };
    const cleanup = () => {
      signal?.removeEventListener('abort', abort);
      stream.removeListener('close', close);
    };
    signal?.addEventListener('abort', abort, { once: true });
    stream.once('close', close);
    try { stream.write(bytes, error => { cleanup(); error ? reject(new RenderError('VIDEO_STUDIO_RENDER_FAILED')) : resolve(); }); }
    catch { cleanup(); reject(new RenderError('VIDEO_STUDIO_RENDER_FAILED')); }
    if (signal?.aborted) abort();
  });
  check(signal);
}

export async function renderVideo(inputPlan, { directory, signal, onProgress = () => {} } = {}) {
  const requested = validateVideoPlan(inputPlan);
  check(signal); onProgress({ progress: 3, stage: 'narration', phase: 'speech' });
  const sceneDurations = [], narrationDurations = [];
  const speech = await synthesizeNarration(requested.scenes, directory, { signal, onProgress: value => {
    onProgress({ progress: 3 + Math.round(value.completed / Math.max(1, value.total) * 12), stage: 'narration', phase: 'speech' });
  } });
  const speechFiles = speech.files;
  for (let index = 0; index < requested.scenes.length; index++) {
    check(signal);
    const scene = requested.scenes[index];
    const speechFile = speechFiles[index];
    const info = await mediaInfo(speechFile, signal);
    const duration = Math.max(scene.durationSeconds, Math.ceil((info.duration + 0.45) * VIDEO_FPS) / VIDEO_FPS);
    if (duration > 60) throw new RenderError('VIDEO_STUDIO_NARRATION_TOO_LONG');
    sceneDurations.push(duration); narrationDurations.push(info.duration);
    onProgress({ progress: 15 + Math.round((index + 1) / requested.scenes.length * 7), stage: 'narration', phase: 'speech' });
  }
  const durationSeconds = sceneDurations.reduce((sum, duration) => sum + duration, 0);
  if (durationSeconds > 180) throw new RenderError('VIDEO_STUDIO_NARRATION_TOO_LONG');
  const plan = validateVideoPlan({ ...requested, durationSeconds,
    scenes: requested.scenes.map((scene, index) => ({ ...scene, durationSeconds: sceneDurations[index], narrationSeconds: narrationDurations[index] })) });
  const narrationFile = join(directory, 'narration.wav');
  const voiceChain = speech.source === 'cloud-vi'
    ? 'aformat=sample_fmts=s16:sample_rates=44100:channel_layouts=mono,highpass=f=70,lowpass=f=11000,acompressor=threshold=-20dB:ratio=2:attack=12:release=150,alimiter=limit=0.92:level=false'
    : 'aformat=sample_fmts=s16:sample_rates=44100:channel_layouts=mono,highpass=f=85,lowpass=f=6800,equalizer=f=240:t=q:w=1.2:g=2,equalizer=f=3200:t=q:w=1.5:g=-2.5,acompressor=threshold=-18dB:ratio=2.5:attack=10:release=120,alimiter=limit=0.90:level=false';
  const filters = sceneDurations.map((duration, index) =>
    `[${index}:a]${voiceChain},apad,atrim=duration=${duration.toFixed(6)},asetpts=PTS-STARTPTS[a${index}]`).join(';')
    + ';' + sceneDurations.map((_duration, index) => `[a${index}]`).join('')
    + `concat=n=${sceneDurations.length}:v=0:a=1[aout]`;
  await runTool(FFMPEG, ['-hide_banner', '-loglevel', 'error', '-nostdin', '-filter_threads', '1', '-filter_complex_threads', '1', ...speechFiles.flatMap(path => ['-i', path]),
    '-filter_complex', filters, '-map', '[aout]', '-c:a', 'pcm_s16le', '-y', narrationFile], { signal });
  onProgress({ progress: 25, stage: 'rendering', phase: 'frames' });
  const output = join(directory, 'video.mp4');
  const child = spawn(FFMPEG, ['-hide_banner', '-loglevel', 'error', '-nostdin', '-filter_threads', '1', '-filter_complex_threads', '1',
    '-f', 'rawvideo', '-pixel_format', 'rgba', '-video_size', `${VIDEO_WIDTH}x${VIDEO_HEIGHT}`,
    '-framerate', String(VIDEO_FPS), '-threads', '1', '-i', 'pipe:0', '-threads', '1', '-i', narrationFile,
    '-map', '0:v:0', '-map', '1:a:0', '-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '26',
    '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '128k', '-movflags', '+faststart',
    '-t', durationSeconds.toFixed(6), '-shortest', '-threads', '1', '-fs', String(MAX_VIDEO_BYTES), '-y', output],
  { stdio: ['pipe', 'ignore', 'pipe'], env: { PATH: process.env.PATH, LANG: 'C.UTF-8', HOME: '/tmp' } });
  let logs = '', finished = false, timedOut = false;
  child.stderr.on('data', bytes => { logs = (logs + bytes.toString()).slice(-4096); });
  child.stdin.on('error', () => {});
  const kill = () => child.kill('SIGKILL');
  signal?.addEventListener('abort', kill, { once: true });
  const timeout = setTimeout(() => { timedOut = true; kill(); }, 420000);
  const childFinished = new Promise((resolve, reject) => {
    child.once('error', () => { finished = true; reject(new RenderError('VIDEO_STUDIO_RENDER_FAILED')); });
    child.once('close', code => { finished = true;
      if (signal?.aborted) reject(new RenderError('VIDEO_STUDIO_CANCELLED'));
      else if (timedOut) reject(new RenderError('VIDEO_STUDIO_RENDER_TIMEOUT'));
      else code === 0 ? resolve() : reject(new RenderError('VIDEO_STUDIO_RENDER_FAILED'));
    });
  });
  // Attach a rejection handler before producing frames, including early encoder failures.
  childFinished.catch(() => {});
  try {
    const canvas = createCanvas(VIDEO_WIDTH, VIDEO_HEIGHT), ctx = canvas.getContext('2d');
    const drawFrame = createVideoRenderer(plan);
    const frames = Math.ceil(durationSeconds * VIDEO_FPS);
    for (let frame = 0; frame < frames; frame++) {
      check(signal);
      if (finished) throw new RenderError('VIDEO_STUDIO_RENDER_FAILED');
      drawFrame(ctx, frame / VIDEO_FPS, { width: VIDEO_WIDTH, height: VIDEO_HEIGHT });
      // RGBA avoids PNG compression followed by decoding for every frame. The
      // producer yields until FFmpeg has consumed this buffer, bounding memory.
      await writeFrame(child.stdin, canvas.data(), signal);
      if (frame % VIDEO_FPS === 0) onProgress({ progress: 25 + Math.floor(frame / frames * 70), stage: 'rendering', phase: 'frames' });
    }
    onProgress({ progress: 95, stage: 'rendering', phase: 'encoding' });
    child.stdin.end(); await childFinished; check(signal);
  } catch (error) {
    check(signal);
    if (timedOut) throw new RenderError('VIDEO_STUDIO_RENDER_TIMEOUT');
    throw error;
  } finally { clearTimeout(timeout); signal?.removeEventListener('abort', kill); if (!finished) kill(); }
  onProgress({ progress: 97, stage: 'checking', phase: 'verifying' });
  const info = await mediaInfo(output, signal), metadata = await stat(output);
  if (metadata.size < 1024 || metadata.size >= MAX_VIDEO_BYTES
    || !info.streams?.some(stream => stream.codec_type === 'video' && stream.codec_name === 'h264'
      && stream.width === VIDEO_WIDTH && stream.height === VIDEO_HEIGHT)
    || !info.streams?.some(stream => stream.codec_type === 'audio' && stream.codec_name === 'aac')
    || Math.abs(info.duration - durationSeconds) > 1) throw new RenderError('VIDEO_STUDIO_MEDIA_INVALID');
  const sha256 = createHash('sha256').update(await readFile(output)).digest('hex');
  await Promise.all(speechFiles.concat(narrationFile).map(path => unlink(path).catch(() => {})));
  onProgress({ progress: 100, stage: 'ready', phase: 'ready' });
  return { path: output, plan, durationSeconds: info.duration, byteLength: metadata.size, sha256,
    width: VIDEO_WIDTH, height: VIDEO_HEIGHT, fps: VIDEO_FPS, voice: VOICE_ID };
}
