# Vietnamese narration attribution

The worker uses the **Piper VAIS1000 Vietnamese (vi_VN), medium INT8** voice,
converted and distributed by the Sherpa ONNX project. The model card bundled at
`/opt/strobot-voice/MODEL_CARD` identifies the VAIS1000 dataset and its
**Creative Commons Attribution 4.0 International** license:

- Voice and conversion: https://github.com/k2-fsa/sherpa-onnx/releases/tag/tts-models
- Original Piper voice collection: https://github.com/rhasspy/piper/blob/master/VOICES.md
- VAIS1000 dataset: https://ieee-dataport.org/documents/vais-1000-vietnamese-speech-synthesis-corpus
- License: https://creativecommons.org/licenses/by/4.0/

This application normalizes pronunciation of technical terms, uses the published
INT8 conversion, and limits waveform peaks before encoding. It does not clone a
user's voice. The generated narration is synthetic.

Sherpa ONNX is distributed under Apache 2.0. Its packaged phonemizer/data and
other components retain their upstream licenses; source and license information
are available at https://github.com/k2-fsa/sherpa-onnx/tree/v1.12.20 .

The model is downloaded and its SHA-256 checked while building the image. It is
bundled in the image; generating a video performs no network call for speech,
requires no speech API key, and consumes no AI API credit.
