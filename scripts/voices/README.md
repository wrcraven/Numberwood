# Character voices (D35, D67)

Every line the game can say is recorded ahead of time and shipped as one small
AAC file per line (`src/assets/voices/clips/`, index `manifest.json`). The game
only plays these files: no speech service, no network, the same voices on every
device. Lines come from `src/audio/lines.ts` (listed by `list-lines.ts`).

## Engine (since 2026-12-17)
- **Qwen3-TTS 12Hz 1.7B** (Alibaba Qwen team, Apache-2.0 code and weights), run on the CPU at build time.
  - `Qwen/Qwen3-TTS-12Hz-1.7B-VoiceDesign` @ `5ecdb67327fd37bb2e042aab12ff7391903235d3`: makes a voice from a written description (`design.py`).
  - `Qwen/Qwen3-TTS-12Hz-1.7B-Base` @ `fd4b254389122332181a7c3db7f27e918eec64e3` (model.safetensors sha256 starts `38fc7fc51c5e776e`): acts every line in that voice (`record.py`).
- Before this the voices were Kokoro-82M with hand-made prosody direction (`perform.py`, `direction.py`, removed; see git history before this commit). Kokoro reads; Qwen3-TTS acts: questions rise, jokes land, excitement speeds up, from the meaning of the line, in a voice that is the same from line to line.

## Casting (`cast.py`)
| Character | Voice (designed, not cloned) | Articulation (syllables/s), pauses |
|---|---|---|
| Guide (narrator) | warm, kind woman in her thirties, clear gentle American voice, reading a picture book to a five-year-old, unhurried, smiling | 3.7, pauses x1 (K x1.2, g1 x1.15, g2 x1.1, g3 x1.05) |
| Inventor (beaver) | cheerful, scatterbrained middle-aged man, warm medium-low baritone, quick and bouncy, words tumbling out, dry deadpan wit | 4.0, x0.85 |
| Field mouse | small, curious: light, bright, youthful female voice, a little higher than an adult woman's, soft and sweet, never shrill; breathless bursts, then listening | 3.9, x0.85 |
| Hedgehog (D69, re-cast D93) | kind, softly spoken young man voicing a shy cartoon hedgehog: warm, clear, friendly and conversational, gentle enthusiasm when he notices something | 3.8, x1 |
| Crow (D73) | older woman, deep husky low alto, dramatic storyteller who savours her theories; never shrill (seed 2 of 4, median pitch about 156 Hz) | 3.6, x1.1 |
| Old turtle (D85) | very old, kind man, warm, deep, slightly creaky, slow and wise (seed 2 of 6, about 93 Hz) | 3.3, x1.25 |

No real person's voice is cloned or imitated: each reference voice in `refs/` was
generated from the description alone. Voices imply genders the canon may leave open.

## Re-record
```
apt install sox rubberband-cli ffmpeg espeak-ng
python3.12 -m venv venv && . venv/bin/activate
pip install torch==2.9.1 torchaudio==2.9.1 --index-url https://download.pytorch.org/whl/cpu
pip install qwen-tts==0.1.1 "huggingface_hub<1.0" faster-whisper==1.2.1 jiwer librosa soundfile numpy
hf download Qwen/Qwen3-TTS-12Hz-1.7B-Base --revision fd4b254389122332181a7c3db7f27e918eec64e3 --local-dir models/base
QWEN_TTS_BASE=models/base python scripts/voices/record.py
```
- Incremental: only lines whose text, character voice or recording code changed are acted again (`takes.json`). It can be stopped and resumed. The whole game takes about 1.5 to 2 hours on 4 CPU cores with AMX (bfloat16, 8 lines at a time: about 2 s per second of speech); a few new lines take minutes.
- Each take is listened to by Whisper small.en before it is kept; a take with more than 10% of words wrong, or an implausible pace, is acted again with another seed (up to 4 tries, best kept). The run prints any line still unclear.
- Then the line is phrased (`phrasing.py`, D93, design/VOICE_PACING.md): words brought up to the character's articulation rate (Rubber Band, pitch unchanged, at most 25% faster, never slowed) and a pause set at each comma, colon, full stop and ellipsis (word times from Whisper, the gap itself from the audio's energy); then silence trimmed, loudness set on speech only, gentle EQ, AAC 64 kb/s mono.
- `pace.py` re-phrases clips already recorded (used once, 2026-12-19, on every line recorded before D93; `--measure` only reports pace and pauses).
- Text the voice reads differs from the screen only in `say()`: "=" is read "equals", "0.25" is read "zero point two five".

## Checks
- `python scripts/voices/check_clarity.py` - Whisper listen-back over every clip, words right per character (fails over 10% wrong on any line).
- `python scripts/voices/report.py [pack ...]` - pace, pauses and pitch per character (and per grade for the guide).
- `npm run validate:content` fails if a line has no clip or a clip is not in the index; `tests/e2e/voices.spec.ts` plays lines in the browser.
- A recogniser cannot judge pleasantness: ask real listeners which voices grate before re-casting (`design.py`).
