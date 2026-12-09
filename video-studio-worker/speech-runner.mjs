import { createRequire } from 'node:module';
import { join } from 'node:path';
import { stat } from 'node:fs/promises';

const require = createRequire(import.meta.url);
const voice = 'piper-vais1000-vi-int8';
const emit = value => process.stdout.write('STROBOT_SPEECH ' + JSON.stringify(value) + '\n');
const fail = code => { emit({ type: 'error', code }); process.exitCode = 1; };

try {
  let input = '';
  for await (const bytes of process.stdin) {
    input += bytes.toString();
    if (input.length > 65536) throw Error('VIDEO_STUDIO_NARRATION_INVALID');
  }
  const request = JSON.parse(input);
  const directory = process.env.VIDEO_STUDIO_VOICE_MODEL_DIR;
  const model = join(directory, 'vi_VN-vais1000-medium.onnx');
  const tokens = join(directory, 'tokens.txt'), dataDir = join(directory, 'espeak-ng-data');
  for (const path of [model, tokens, join(dataDir, 'phontab')]) await stat(path);
  const sherpa = require('sherpa-onnx-node');
  const tts = new sherpa.OfflineTts({ model: {
    vits: { model, tokens, dataDir, noiseScale: 0.42, noiseScaleW: 0.55, lengthScale: 1.06 },
    numThreads: 1, debug: 0, provider: 'cpu',
  }, maxNumSentences: 1 });
  if (tts.sampleRate !== 22050) throw Error('VIDEO_STUDIO_VOICE_UNAVAILABLE');
  if (request.check === true) emit({ type: 'ready', voice });
  else {
    if (!Array.isArray(request.scenes) || request.scenes.length < 1 || request.scenes.length > 8
      || typeof request.directory !== 'string') throw Error('VIDEO_STUDIO_NARRATION_INVALID');
    for (let index = 0; index < request.scenes.length; index++) {
      const text = request.scenes[index];
      if (typeof text !== 'string' || !text.trim() || text.length > 6000) throw Error('VIDEO_STUDIO_NARRATION_INVALID');
      const audio = tts.generate({ text, sid: 0, speed: 0.96 });
      if (audio.sampleRate !== 22050 || !audio.samples?.length) throw Error('VIDEO_STUDIO_VOICE_UNAVAILABLE');
      if (audio.samples.length / audio.sampleRate > 59.5) throw Error('VIDEO_STUDIO_NARRATION_TOO_LONG');
      let peak = 0;
      for (const sample of audio.samples) {
        if (!Number.isFinite(sample)) throw Error('VIDEO_STUDIO_VOICE_UNAVAILABLE');
        peak = Math.max(peak, Math.abs(sample));
      }
      if (peak < 0.001) throw Error('VIDEO_STUDIO_VOICE_UNAVAILABLE');
      const gain = Math.min(1, 0.94 / peak);
      if (gain < 1) for (let i = 0; i < audio.samples.length; i++) audio.samples[i] *= gain;
      sherpa.writeWave(join(request.directory, `speech-${index}.wav`), audio);
      emit({ type: 'scene', completed: index + 1, total: request.scenes.length });
    }
    emit({ type: 'ready', voice });
  }
} catch (error) {
  fail(['VIDEO_STUDIO_NARRATION_TOO_LONG', 'VIDEO_STUDIO_NARRATION_INVALID'].includes(error.message)
    ? error.message : 'VIDEO_STUDIO_VOICE_UNAVAILABLE');
}
