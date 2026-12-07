import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeSpeechText } from '../speech-text.mjs';
import { synthesizeNarration, VOICE_ID } from '../speech.mjs';

test('pronunciation expands hardware labels and units without changing the displayed script', () => {
  const text = 'Arduino: nối LED qua 220 Ω tới D8; GND nối đất. HC-SR04 dùng TRIG D9, ECHO D10 và 5V. Serial.begin(9600).';
  const result = normalizeSpeechText(text);
  assert.match(result, /ác đui nô/); assert.match(result, /lét qua 220 ôm tới đê 8/);
  assert.match(result, /hát xê, ét e rờ không bốn/); assert.match(result, /trích đê 9, ê cô đê 10 và 5 vôn/);
  assert.match(result, /chín nghìn sáu trăm bốt/);
  assert.match(text, /Serial\.begin\(9600\)/);
  assert.doesNotMatch(normalizeSpeechText('Nối chân GND và chân VCC.'), /chân chân/);
});

test('pronunciation preserves Vietnamese accents, punctuation and ordinary words', () => {
  assert.equal(normalizeSpeechText('  Khi vật ở gần, đèn sáng.\nĐưa vật ra xa, đèn tắt! '),
    'Khi vật ở gần, đèn sáng. Đưa vật ra xa, đèn tắt!');
  assert.match(normalizeSpeechText('micro:bit chờ 500 ms rồi đọc 20 cm.'), /mai crô bít chờ 500 mi li giây rồi đọc 20 xen ti mét/);
});

test('invalid narration and cancellation fail before launching a native speech process', async () => {
  assert.equal(VOICE_ID, 'piper-vais1000-vi-int8');
  assert.throws(() => normalizeSpeechText(' '), /NARRATION_INVALID/);
  assert.throws(() => normalizeSpeechText('a'.repeat(3001)), /NARRATION_TOO_LONG/);
  await assert.rejects(synthesizeNarration([], '/tmp/unused'), { code: 'VIDEO_STUDIO_NARRATION_INVALID' });
  const controller = new AbortController(); controller.abort();
  await assert.rejects(synthesizeNarration([{ narration: 'Bài học.' }], '/tmp/unused', { signal: controller.signal }),
    { code: 'VIDEO_STUDIO_CANCELLED' });
});

test('MicroPython dotted command names are pronounced as complete operations', () => {
  assert.match(normalizeSpeechText('display.show với Image.HEART rồi display.clear'), /hiển thị hình với hình trái tim rồi xóa màn hình/);
});
