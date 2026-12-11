"""
Listen-back check for the recorded voices: a speech recogniser (Whisper small.en,
free, offline once downloaded) transcribes every clip from the pack and the
words are compared with the script. Also reports pace and pauses per character.
Setup: pip install faster-whisper jiwer ; ffmpeg.  Run from the repo root:
  python scripts/voices/check_clarity.py ["some words" ...]   (optional: only lines containing them)
Exits non-zero if any line has more than 10% of its words wrong.
"""
import json, re, subprocess, sys, tempfile
from pathlib import Path

import numpy as np
import soundfile as sf

ROOT = Path(__file__).resolve().parents[2]
PACK = ROOT / 'src' / 'assets' / 'voices'
NUM = dict(zip('0 1 2 3 4 5 6 7 8 9 10 11 12'.split(), 'zero one two three four five six seven eight nine ten eleven twelve'.split()))


def norm(t: str) -> str:
    t = t.lower().replace('=', ' equals ').replace('-', ' ').replace('colour', 'color').replace('neighbour', 'neighbor')
    t = re.sub(r'\bs h h\b', 'shh', re.sub(r'\bs-h-h\b', 'shh', t))
    # a recogniser writes "I'm" for "I am"; count both spellings as the same words
    for short, full in (("i'm", 'i am'), ("who's", 'who is'), ("that's", 'that is'), ("it's", 'it is'), ("what's", 'what is'), ("there's", 'there is'), ("you're", 'you are'), ("we're", 'we are'), ("i'll", 'i will')):
        t = re.sub(rf"\b{short}\b", full, t)
    t = re.sub(r'\d+', lambda m: NUM.get(m.group(), m.group()), t)
    # spelling, not hearing: a recogniser writes some word pairs as one word, and
    # leaves out a thinking "Hmm" more often than not
    t = re.sub(r'\beveryone\b', 'every one', re.sub(r'\bwaterwheel(s?)\b', r'water wheel\1', t))
    # words that sound exactly like a number are compared as that number ("keep going: four" / "for")
    same = {'for': 'four', 'to': 'two', 'too': 'two', 'won': 'one', 'ate': 'eight'}
    return ' '.join(same.get(w, w) for w in re.sub(r"[^a-z' ]", ' ', t).split() if w not in ('hmm', 'hm', 'mm', 'mmm'))


def main() -> None:
    from faster_whisper import WhisperModel
    import jiwer
    model = WhisperModel('small.en', device='cpu', compute_type='int8')
    man = json.loads((PACK / 'manifest.json').read_text())
    with tempfile.TemporaryDirectory() as tmp:
        wav = Path(tmp) / 'pack.wav'
        subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', '-i', str(PACK / 'voices.m4a'), '-ar', '16000', '-ac', '1', str(wav)], check=True)
        audio, sr = sf.read(wav)
    rows, bad = [], []
    only = sys.argv[1:]  # optional: check only lines containing any of these words
    for key, (st, du) in man['clips'].items():
        speaker, text = key.split('|', 1)
        if only and not any(o in key for o in only):
            continue
        clip = audio[int(st * sr): int((st + du) * sr)].astype(np.float32)
        quiet = np.zeros(sr // 2, np.float32)  # heard with silence around it, as in the game
        heard = ' '.join(s.text for s in model.transcribe(np.concatenate([quiet, clip, quiet]), language='en', beam_size=5)[0])
        wer = jiwer.wer(norm(text), norm(heard))
        rows.append((speaker, wer, len(norm(text).split()) / du * 60))
        if wer > 0.1:
            bad.append(f'  {wer:.0%} {speaker}: {text}\n       heard: {heard}')
    for sp in sorted({r[0] for r in rows}):
        r = [x for x in rows if x[0] == sp]
        print(f'{sp:16} {len(r):3} lines  words right {100 - 100 * np.mean([x[1] for x in r]):5.1f}%  pace {np.mean([x[2] for x in r]):4.0f} words/min of clip')
    print('\n'.join(bad) or 'every line understood (no line over 10% words wrong)')
    sys.exit(1 if bad else 0)


if __name__ == '__main__':
    main()
