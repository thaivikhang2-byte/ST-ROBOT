#!/bin/sh
set -eu
# Official Sherpa ONNX conversion of the Piper VAIS1000 voice, CC BY 4.0.
# Pin the release asset digest published by the upstream GitHub release.
voice_archive=/tmp/strobot-voice-model.tar.bz2
curl --fail --location --retry 3 --max-time 180 \
  'https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/vits-piper-vi_VN-vais1000-medium-int8.tar.bz2' \
  --output "$voice_archive"
echo '60e8b82a27cfb9bfa527f5789f0879d02ec73a7397659973b937c823c326d5dd  /tmp/strobot-voice-model.tar.bz2' | sha256sum --check --status
mkdir -p /opt/strobot-voice
tar -xjf "$voice_archive" --strip-components=1 -C /opt/strobot-voice
chmod -R a+rX /opt/strobot-voice
rm "$voice_archive"
