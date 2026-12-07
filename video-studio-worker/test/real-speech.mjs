import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, copyFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { speechRuntimeCapabilities, synthesizeNarration, VOICE_ID } from '../speech.mjs';

assert.equal(await speechRuntimeCapabilities(), true, 'Bundled Vietnamese neural voice must load without a speech API');
const directory = await mkdtemp(join(tmpdir(), 'strobot-real-speech-'));
try {
  const progress = [];
  const result = await synthesizeNarration([
    { narration: 'Hôm nay, chúng ta sẽ lắp mạch Arduino. Nối LED qua điện trở 220 Ω tới chân D8 và GND.' },
    { narration: 'Cảm biến HC-SR04 dùng chân TRIG D9 và ECHO D10. Mở Serial ở 9600 baud để đọc khoảng cách.' },
    { narration: 'Dùng display.show với Image.HEART để hiện trái tim trên micro:bit. sleep(500) giữ hình, sau đó display.clear tắt màn hình.' },
  ], directory, { signal: AbortSignal.timeout(180000), onProgress: value => progress.push(value) });
  assert.equal(result.voice, VOICE_ID);
  assert.deepEqual(progress, [{ completed: 1, total: 3 }, { completed: 2, total: 3 }, { completed: 3, total: 3 }]);
  for (const path of result.files) {
    const wave = await readFile(path);
    assert.equal(wave.toString('ascii', 0, 4), 'RIFF');
    assert.equal(wave.toString('ascii', 8, 12), 'WAVE');
    let cursor = 12, sampleRate, peak = 0, squares = 0, count = 0;
    while (cursor + 8 <= wave.length) {
      const kind = wave.toString('ascii', cursor, cursor + 4), size = wave.readUInt32LE(cursor + 4);
      if (kind === 'fmt ') {
        assert.equal(wave.readUInt16LE(cursor + 8), 1, '16-bit PCM');
        assert.equal(wave.readUInt16LE(cursor + 10), 1, 'mono');
        sampleRate = wave.readUInt32LE(cursor + 12);
        assert.equal(wave.readUInt16LE(cursor + 22), 16);
      }
      if (kind === 'data') {
        assert(cursor + 8 + size <= wave.length);
        for (let i = cursor + 8; i + 1 < cursor + 8 + size; i += 2) {
          const sample = wave.readInt16LE(i) / 32768;
          peak = Math.max(peak, Math.abs(sample)); squares += sample * sample; count++;
        }
      }
      cursor += 8 + size + (size % 2);
    }
    assert.equal(sampleRate, 22050);
    assert(count > sampleRate * 2 && count < sampleRate * 60);
    assert(peak > 0.05 && peak < 0.95, 'Audible speech without full-scale clipping');
    assert(Math.sqrt(squares / count) > 0.005, 'Speech must not be an empty or silent WAV');
  }
  const output = process.env.VIDEO_STUDIO_TEST_OUTPUT || '/tmp/strobot-video-studio-demo';
  await mkdir(output, { recursive: true });
  await copyFile(result.files[0], join(output, 'vietnamese-neural-voice.wav'));
  console.log('PASS actual offline Vietnamese neural voice: three Arduino/micro:bit scenes, 22050Hz mono PCM, audible non-clipped samples and ordered progress');
} finally { await rm(directory, { recursive: true, force: true }); }
