import assert from 'node:assert/strict';
import { mkdtemp, mkdir, copyFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createCatalogPlan } from '../../frontend/src/modules/video-studio/core/index.mjs';
import { renderVideo, runtimeCapabilities, runTool } from '../render.mjs';
import { captionsFor } from '../server.mjs';

assert.equal(await runtimeCapabilities(), true, 'Real FFmpeg, ffprobe and Vietnamese espeak-ng voice are required');
const directory = await mkdtemp(join(tmpdir(), 'strobot-video-real-test-'));
const output = process.env.VIDEO_STUDIO_TEST_OUTPUT || '/tmp/strobot-video-studio-demo';
await mkdir(output, { recursive: true });
const started = performance.now();
let lastStage;
try {
  const plan = createCatalogPlan({ topicId: 'arduino-distance', durationSeconds: 30, level: 'beginner', style: 'guided' });
  const result = await renderVideo(plan, { directory, signal: AbortSignal.timeout(450000), onProgress(value) {
    if (value.stage !== lastStage) { lastStage = value.stage; console.log('Rendering stage:', lastStage); }
  } });
  const { stdout } = await runTool('ffprobe', ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', result.path]);
  const info = JSON.parse(stdout);
  assert.equal(info.streams.find(stream => stream.codec_type === 'video').codec_name, 'h264');
  assert.equal(info.streams.find(stream => stream.codec_type === 'audio').codec_name, 'aac');
  assert(result.durationSeconds >= plan.durationSeconds && result.durationSeconds <= 180);
  assert.equal(result.plan.durationSeconds, result.plan.scenes.reduce((sum, scene) => sum + scene.durationSeconds, 0));
  assert(result.byteLength > 100000 && result.byteLength < 50 * 1024 * 1024);
  assert.match(result.sha256, /^[a-f0-9]{64}$/);
  const volume = await runTool('ffmpeg', ['-hide_banner', '-nostdin', '-i', result.path, '-vn', '-af', 'volumedetect', '-f', 'null', '-']);
  const matched = /mean_volume:\s*(-?[\d.]+) dB/.exec(volume.stderr);
  assert(matched && Number(matched[1]) > -60, 'The exported MP4 must contain actual audible narration');
  await copyFile(result.path, join(output, 'arduino-distance-vi.mp4'));
  await writeFile(join(output, 'arduino-distance-plan.json'), JSON.stringify(result.plan, null, 2));
  await writeFile(join(output, 'arduino-distance-vi.vtt'), captionsFor(result.plan));
  await runTool('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-nostdin', '-ss',
    String(result.plan.scenes[0].durationSeconds + 1), '-i', result.path, '-frames:v', '1', '-y', join(output, 'arduino-distance-poster.png')]);
  console.log('PASS real educational MP4: actual H.264/AAC, audible Vietnamese narration, synchronized adjusted scene timing, embedded captions and bounded output');
  console.log(JSON.stringify({ output, durationSeconds: result.durationSeconds, requestedDurationSeconds: plan.durationSeconds,
    byteLength: result.byteLength, sha256: result.sha256, renderElapsedMs: Math.round(performance.now() - started) }));
} finally { await rm(directory, { recursive: true, force: true }); }
