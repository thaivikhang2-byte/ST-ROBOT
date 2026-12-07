import { spawn } from 'node:child_process';
import { stat } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { normalizeSpeechText } from './speech-text.mjs';

export const VOICE_ID = 'piper-vais1000-vi-int8';
const require = createRequire(import.meta.url);
const runner = fileURLToPath(new URL('./speech-runner.mjs', import.meta.url));
const defaultModel = '/opt/strobot-voice';
const protocol = 'STROBOT_SPEECH ';

function failure(code) { const error = new Error(code); error.code = code; return error; }
function check(signal) { if (signal?.aborted) throw failure('VIDEO_STUDIO_CANCELLED'); }

function nativeLibraryDirectory() {
  const name = `sherpa-onnx-${process.platform === 'win32' ? 'win' : process.platform}-${process.arch}`;
  return dirname(require.resolve(`${name}/package.json`));
}

/** One isolated process loads the local model once per job. It receives no provider credentials. */
async function runSpeech(request, { signal, timeoutMs = 360000, onProgress = () => {} } = {}) {
  check(signal);
  let libraryDirectory;
  try { libraryDirectory = nativeLibraryDirectory(); }
  catch { throw failure('VIDEO_STUDIO_VOICE_UNAVAILABLE'); }
  return new Promise((resolve, reject) => {
    let child;
    try {
      child = spawn(process.execPath, ['--max-old-space-size=192', runner], {
        stdio: ['pipe', 'pipe', 'pipe'],
        env: { PATH: process.env.PATH, LANG: 'C.UTF-8', HOME: '/tmp',
          LD_LIBRARY_PATH: libraryDirectory,
          VIDEO_STUDIO_VOICE_MODEL_DIR: process.env.VIDEO_STUDIO_VOICE_MODEL_DIR || defaultModel },
      });
    } catch { reject(failure('VIDEO_STUDIO_VOICE_UNAVAILABLE')); return; }
    let timer, buffer = '', ready = false, errorCode, timedOut = false, settled = false;
    const stop = () => child.kill('SIGKILL');
    const finish = (code) => {
      if (settled) return;
      settled = true; clearTimeout(timer); signal?.removeEventListener('abort', stop);
      if (signal?.aborted) reject(failure('VIDEO_STUDIO_CANCELLED'));
      else if (timedOut) reject(failure('VIDEO_STUDIO_VOICE_TIMEOUT'));
      else if (code !== 0 || !ready) reject(failure(errorCode || 'VIDEO_STUDIO_VOICE_UNAVAILABLE'));
      else resolve();
    };
    child.stdout.on('data', bytes => {
      buffer += bytes.toString();
      if (buffer.length > 65536) { errorCode = 'VIDEO_STUDIO_VOICE_UNAVAILABLE'; stop(); return; }
      let end;
      while ((end = buffer.indexOf('\n')) !== -1) {
        const line = buffer.slice(0, end); buffer = buffer.slice(end + 1);
        if (!line.startsWith(protocol)) continue;
        try {
          const event = JSON.parse(line.slice(protocol.length));
          if (event.type === 'ready' && event.voice === VOICE_ID) ready = true;
          if (event.type === 'scene' && Number.isInteger(event.completed) && event.total === request.scenes?.length
            && event.completed >= 1 && event.completed <= event.total) onProgress({ completed: event.completed, total: event.total });
          if (event.type === 'error' && ['VIDEO_STUDIO_NARRATION_TOO_LONG', 'VIDEO_STUDIO_VOICE_UNAVAILABLE',
            'VIDEO_STUDIO_NARRATION_INVALID'].includes(event.code)) errorCode = event.code;
        } catch { errorCode = 'VIDEO_STUDIO_VOICE_UNAVAILABLE'; stop(); }
      }
    });
    // Native diagnostics may contain script text. Drain them without forwarding or retaining them.
    child.stderr.on('data', () => {});
    child.stdin.on('error', () => {});
    child.once('error', () => finish(1)); child.once('close', finish);
    timer = setTimeout(() => { timedOut = true; stop(); }, timeoutMs);
    signal?.addEventListener('abort', stop, { once: true });
    child.stdin.end(JSON.stringify(request));
    if (signal?.aborted) stop();
  });
}

export async function speechRuntimeCapabilities() {
  try { await runSpeech({ check: true }, { timeoutMs: 30000 }); return true; }
  catch { return false; }
}

export async function synthesizeNarration(scenes, directory, { signal, onProgress = () => {} } = {}) {
  check(signal);
  if (!Array.isArray(scenes) || scenes.length < 1 || scenes.length > 8) throw failure('VIDEO_STUDIO_NARRATION_INVALID');
  let texts;
  try { texts = scenes.map(scene => normalizeSpeechText(scene.narration)); }
  catch (error) { throw failure(error.message); }
  const files = texts.map((_text, index) => join(directory, `speech-${index}.wav`));
  await runSpeech({ scenes: texts, directory }, { signal, onProgress });
  for (const path of files) {
    const info = await stat(path).catch(() => null);
    if (!info?.isFile() || info.size < 44 || info.size > 4 * 1024 * 1024) throw failure('VIDEO_STUDIO_VOICE_UNAVAILABLE');
  }
  return { voice: VOICE_ID, files };
}
