"""
Record every line the game can say, in each character's own voice, ahead of
time (D35, D67). The game only plays these files: nothing is synthesised while
a child plays and nothing is sent anywhere.

Engine: Qwen3-TTS 12Hz 1.7B Base (Apache-2.0, open weights), run on the CPU.
Each character speaks in the voice kept in refs/<speaker>.flac (designed from a
description, see cast.py), and the model acts each line from its meaning.
Every take is checked by ear before it is kept: an offline recogniser (Whisper
small.en) must hear the right words (at most 10% wrong) at a plausible pace,
else the line is acted again with another seed (up to TRIES times; the best
take wins). Then the pace is capped for the child's grade (cast.wpm), silence
trimmed, loudness set on speech only, and each line saved as a small AAC file.

Setup (Python 3.12, about 9 GB disk for the model):
  pip install torch==2.9.1 torchaudio==2.9.1 --index-url https://download.pytorch.org/whl/cpu
  pip install qwen-tts==0.1.1 "huggingface_hub<1.0" faster-whisper==1.2.1 jiwer soundfile numpy
  apt install sox rubberband-cli ffmpeg
  hf download Qwen/Qwen3-TTS-12Hz-1.7B-Base --revision fd4b254389122332181a7c3db7f27e918eec64e3 --local-dir <dir>
Run from the repo root:  QWEN_TTS_BASE=<dir> python scripts/voices/record.py
About 2 seconds of CPU time per second of speech on 4 cores with AMX (the
whole game: about 1.5 to 2 hours). It is incremental and can be stopped at any time: a line
is recorded again only when its text, its character's voice or this recording
code changed (takes.json remembers how each clip was made). Delete takes.json
to record every line again.
"""
import hashlib
import inspect
import json
import os
import re
import subprocess
import sys
import tempfile
from pathlib import Path

import numpy as np
import soundfile as sf

HERE = Path(__file__).parent
ROOT = HERE.parents[1]
OUT = ROOT / 'src' / 'assets' / 'voices'
CLIPS = OUT / 'clips'
TAKES = HERE / 'takes.json'  # how each clip was made (not shipped with the game)
RATE = 24000
MODEL = 'Qwen3-TTS-12Hz-1.7B-Base @ fd4b254, bfloat16'
BATCH = 8  # lines acted together (bfloat16: about 6 GB; twice as fast as float32 on a CPU with AMX)
TRIES = 4
# the same tone and encoding for every clip: a gentle low cut, a little presence, AAC mono
FILTER = 'highpass=f=70,equalizer=f=3500:t=q:w=1:g=1.0'
ENCODE = ['-c:a', 'aac', '-b:a', '64k', '-ac', '1', '-movflags', '+faststart', '-map_metadata', '-1',
          '-fflags', '+bitexact', '-flags:a', '+bitexact']

sys.path.insert(0, str(HERE))
from cast import CAST, MAX_STRETCH, RETAKE, wpm  # noqa: E402
from check_clarity import norm  # noqa: E402

DIGITS = 'zero one two three four five six seven eight nine'.split()
PLURAL = dict(zip('1 2 3 4 5 6 7 8 9 10 11 12'.split(),
                  'ones twos threes fours fives sixes sevens eights nines tens elevens twelves'.split()))


def lines() -> list[dict]:
    out = subprocess.run(['node', str(HERE / 'list-lines.ts')], check=True, capture_output=True, text=True)
    return json.loads(out.stdout)


def say(text: str) -> str:
    """What the voice is given to read (the screen text is unchanged): signs as words.

    "by 3s" is read "by threes" (the model says "3 seconds"), "0.25" digit by
    digit after "point", and "=" as "equals".
    """
    text = re.sub(r'\b(\d+)s\b', lambda m: PLURAL.get(m.group(1), m.group(0)), text)
    text = re.sub(r'(\d+)\.(\d+)', lambda m: f"{'zero' if m.group(1) == '0' else m.group(1)} point "
                  + ' '.join(DIGITS[int(d)] for d in m.group(2)), text)
    text = re.sub(r'\bh\b', 'aitch', text)  # the letter h on its own (an unknown in an equation): the model dropped it
    return re.sub(r'\s*=\s*', ' equals ', text)


def tidy(audio: np.ndarray) -> np.ndarray:
    """Trim silence, set a steady speaking loudness (active speech level), soften the edges."""
    level = np.abs(audio)
    peak = float(level.max()) or 1.0
    on = np.where(level > peak * 0.005)[0]  # gentle trim: a soft first consonant must survive
    if len(on):
        audio = audio[max(0, on[0] - int(0.06 * RATE)): on[-1] + int(0.15 * RATE)]
    win = int(0.02 * RATE)
    frames = audio[: len(audio) // win * win].reshape(-1, win)
    rms = np.sqrt(np.mean(frames ** 2, axis=1))
    active = rms[rms > rms.max() * 10 ** (-35 / 20)] if len(rms) else np.array([1.0])
    speech = float(np.sqrt(np.mean(active ** 2))) or 1.0
    audio = audio * (0.1 / speech)
    peak = float(np.max(np.abs(audio))) or 1.0
    if peak > 0.95:
        audio *= 0.95 / peak
    fade = int(0.008 * RATE)
    audio[:fade] *= np.linspace(0, 1, fade)
    audio[-fade:] *= np.linspace(1, 0, fade)
    return audio.astype(np.float32)


def slow_to(audio: np.ndarray, words: int, cap_wpm: int) -> tuple[np.ndarray, float]:
    """Slow a take that runs faster than the cap (pitch unchanged), by at most MAX_STRETCH."""
    pace = words / (len(audio) / RATE) * 60
    ratio = min(MAX_STRETCH, pace / cap_wpm)
    if ratio <= 1.02:
        return audio, 1.0
    with tempfile.TemporaryDirectory() as tmp:
        a, b = Path(tmp) / 'a.wav', Path(tmp) / 'b.wav'
        sf.write(a, audio, RATE, subtype='FLOAT')
        subprocess.run(['rubberband', '-q', '--fine', '-t', f'{ratio:.4f}', str(a), str(b)], check=True)
        out, _ = sf.read(b, dtype='float32')
    return out, ratio


def clip_id(key: str) -> str:
    """A stable file name for a line: the same line always lands in the same file."""
    return hashlib.sha1(key.encode('utf-8')).hexdigest()[:12]


def engine_hash() -> str:
    """Everything that shapes the sound besides the line itself and its character.

    The text given to the voice, say(line), is part of each line's own recipe, so
    a change to say() records again only the lines whose reading it changes.
    """
    src = MODEL + inspect.getsource(tidy) + inspect.getsource(slow_to) + FILTER + ' '.join(ENCODE)
    return hashlib.sha1(src.encode('utf-8')).hexdigest()[:12]


def recipe(line: dict, engine: str) -> str:
    sp = line['speaker']
    ref = hashlib.sha1((HERE / 'refs' / f'{sp}.flac').read_bytes()).hexdigest()
    blob = json.dumps({'key': line['key'], 'say': say(line['text']), 'cast': {k: v for k, v in CAST[sp].items() if k != 'wpm'}, 'ref': ref,
                       'wpm': wpm(sp, line.get('grade')), 'engine': engine,
             **({'retake': RETAKE[line['text']]} if line['text'] in RETAKE else {})}, sort_keys=True, ensure_ascii=False)
    return hashlib.sha1(blob.encode('utf-8')).hexdigest()[:16]


def encode(audio: np.ndarray, path: Path) -> None:
    with tempfile.TemporaryDirectory() as tmp:
        wav = Path(tmp) / 'line.wav'
        sf.write(wav, audio, RATE, subtype='PCM_16')
        subprocess.run(['ffmpeg', '-hide_banner', '-loglevel', 'error', '-y', '-i', str(wav), '-af', FILTER, *ENCODE, str(path)],
                       check=True)


class Studio:
    """The actor (Qwen3-TTS) and the listener (Whisper), loaded once."""

    def __init__(self) -> None:
        import torch
        from faster_whisper import WhisperModel
        from qwen_tts import Qwen3TTSModel
        torch.set_num_threads(os.cpu_count() or 4)
        self.torch = torch
        path = os.environ.get('QWEN_TTS_BASE', 'Qwen/Qwen3-TTS-12Hz-1.7B-Base')
        self.model = Qwen3TTSModel.from_pretrained(path, device_map='cpu', dtype=torch.bfloat16)
        self.ear = WhisperModel('small.en', device='cpu', compute_type='int8')
        self.voices = {sp: self.model.create_voice_clone_prompt(ref_audio=str(HERE / 'refs' / f'{sp}.flac'),
                                                                ref_text=c['ref_text'])[0] for sp, c in CAST.items()}

    def act(self, batch: list[dict], seed: int) -> list[np.ndarray]:
        self.torch.manual_seed(seed)
        # a cap on the codec frames (12 a second) well above any real read of the longest line, so a take that babbles stops early
        cap = min(2048, 60 + 2 * max(len(say(l['text'])) for l in batch))
        wavs, sr = self.model.generate_voice_clone(text=[say(l['text']) for l in batch], language=['English'] * len(batch),
                                                   voice_clone_prompt=[self.voices[l['speaker']] for l in batch], max_new_tokens=cap)
        assert sr == RATE, sr
        return [np.asarray(w, np.float32) for w in wavs]

    def judge(self, line: dict, audio: np.ndarray) -> tuple[float, str]:
        """(how bad, what was heard): words wrong, plus a penalty for an implausible pace."""
        import jiwer
        import librosa
        clip = librosa.resample(audio, orig_sr=RATE, target_sr=16000)
        quiet = np.zeros(8000, np.float32)
        heard = ' '.join(s.text for s in self.ear.transcribe(np.concatenate([quiet, clip, quiet]), language='en', beam_size=5)[0])
        wrong = jiwer.wer(norm(line['text']), norm(heard))
        pace = len(line['text'].split()) / (len(audio) / RATE) * 60
        if not 60 <= pace <= 260:  # trailing babble, a long silence or a rushed read
            wrong += 0.5
        return wrong, heard.strip()


def main() -> None:
    todo = lines()
    unknown = sorted({l['speaker'] for l in todo} - CAST.keys())
    if unknown:
        sys.exit(f'no voice cast for: {unknown} (add them to cast.py and design a voice)')
    manifest = OUT / 'manifest.json'
    before = json.loads(manifest.read_text())['clips'] if manifest.exists() else {}
    takes = json.loads(TAKES.read_text()) if TAKES.exists() else {}
    engine = engine_hash()
    CLIPS.mkdir(parents=True, exist_ok=True)
    clips: dict[str, list] = {}
    made: dict[str, str] = {}
    pending = []
    for line in todo:
        key, cid, how = line['key'], clip_id(line['key']), recipe(line, engine)
        old = before.get(key)
        if takes.get(key) == how and (CLIPS / f'{cid}.m4a').exists() and isinstance(old, list) and old[0] == cid:
            clips[key], made[key] = old, how  # unchanged: keep the take exactly as it is
        else:
            pending.append((line, cid, how))

    def save() -> None:
        order = {l['key']: i for i, l in enumerate(todo)}
        voices = {sp: f"designed voice, refs/{sp}.flac" for sp in CAST}
        manifest.write_text(json.dumps({'engine': f'{MODEL} (Apache-2.0)', 'voices': voices,
                                        'clips': dict(sorted(clips.items(), key=lambda kv: order[kv[0]]))}, indent=1) + '\n')
        TAKES.write_text(json.dumps(made, indent=1, ensure_ascii=False) + '\n')

    print(f'{len(todo)} lines, {len(pending)} to record', flush=True)
    studio = Studio() if pending else None
    pending.sort(key=lambda p: len(p[0]['text']))  # similar lengths act together (less padding)
    unclear = []
    for b in range(0, len(pending), BATCH):
        group = pending[b: b + BATCH]
        best: list[tuple[float, np.ndarray, str] | None] = [None] * len(group)
        for t in range(TRIES):
            redo = [i for i, x in enumerate(group) if best[i] is None or best[i][0] > 0.1]
            if not redo:
                break
            first = group[redo[0]][0]
            seed = int(hashlib.sha1(first['key'].encode()).hexdigest()[:8], 16) + 1009 * t + 7919 * RETAKE.get(first['text'], 0)
            for i, audio in zip(redo, studio.act([group[i][0] for i in redo], seed)):
                bad, heard = studio.judge(group[i][0], audio)
                if best[i] is None or bad < best[i][0]:
                    best[i] = (bad, audio, heard)
        for (line, cid, how), (bad, audio, heard) in zip(group, best):
            audio = tidy(audio)
            audio, ratio = slow_to(audio, len(line['text'].split()), wpm(line['speaker'], line.get('grade')))
            audio = tidy(audio)
            encode(audio, CLIPS / f'{cid}.m4a')
            clips[line['key']], made[line['key']] = [cid, round(len(audio) / RATE, 3)], how
            if bad > 0.1:
                unclear.append(f"  {bad:.0%} {line['speaker']}: {line['text']}\n       heard: {heard}")
            print(f"{len(clips):3}/{len(todo)} {line['speaker'][:12]:12} {len(audio) / RATE:5.1f}s "
                  f"x{ratio:.2f} {bad:4.0%}  {line['text'][:60]}", flush=True)
        save()

    used = {c[0] for c in clips.values()}
    gone = [f for f in CLIPS.glob('*.m4a') if f.stem not in used]
    for f in gone:
        f.unlink()
    save()
    total = sum(c[1] for c in clips.values())
    size = sum((CLIPS / f'{c}.m4a').stat().st_size for c in used)
    print(f'{len(clips)} lines, {total / 60:.1f} min, {size / 1e6:.1f} MB: {len(pending)} recorded, {len(gone)} removed')
    if unclear:
        print('still unclear after every try (fix the text or say() and record again):\n' + '\n'.join(unclear))


if __name__ == '__main__':
    main()
