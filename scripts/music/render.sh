#!/usr/bin/env bash
# Render the theme: compose MIDI -> FluidSynth (FluidR3 GM soundfont, MIT) -> seamless loop -> AAC.
# Needs: python3 with mido, numpy, soundfile; fluidsynth; ffmpeg; /usr/share/sounds/sf2/FluidR3_GM.sf2
# (Ubuntu: apt-get install fluidsynth fluid-soundfont-gm ffmpeg). Output: src/assets/audio/theme.m4a
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
py="${PYTHON:-python3}"
tmp="$(mktemp -d)"
out="$here/../../src/assets/audio"
mkdir -p "$out"
len=$("$py" "$here/compose.py" "$tmp/theme.mid" | sed -E 's/.*loop length ([0-9.]+) s/\1/')
fluidsynth -ni -q -F "$tmp/raw.wav" -r 48000 -g 0.5 \
  -o synth.reverb.room-size=0.78 -o synth.reverb.damp=0.35 -o synth.reverb.width=0.9 -o synth.reverb.level=0.7 \
  -o synth.chorus.active=0 "${SOUNDFONT:-/usr/share/sounds/sf2/FluidR3_GM.sf2}" "$tmp/theme.mid"
"$py" "$here/loop.py" "$tmp/raw.wav" "$tmp/loop.wav" "$len"
# gentle mastering: warm low shelf, soft high cut for a dreamy top, glue compression, quiet background level
ffmpeg -hide_banner -loglevel error -y -i "$tmp/loop.wav" \
  -af "equalizer=f=180:t=q:w=1:g=1.5,highshelf=f=9000:g=-2,acompressor=threshold=0.18:ratio=2.5:attack=20:release=250:makeup=1.6,alimiter=limit=0.89" \
  -c:a aac -b:a 128k -ar 48000 -movflags +faststart "$out/theme.m4a"
echo "wrote $out/theme.m4a (loop ${len} s)"
rm -rf "$tmp"
