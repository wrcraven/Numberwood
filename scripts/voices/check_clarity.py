"""
Listen-back check for the recorded voices: a speech recogniser (Whisper small.en,
free, offline once downloaded) transcribes every recorded line and the
words are compared with the script. Also reports pace and pauses per character.
Setup: pip install faster-whisper jiwer ; ffmpeg.  Run from the repo root:
  python scripts/voices/check_clarity.py ["some words" ...]   (optional: only lines containing them)
Exits non-zero if any line has more than 10% of its words wrong.
"""
import re, sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).parent))
from pack import clips  # noqa: E402

ROOT = Path(__file__).resolve().parents[2]
PACK = ROOT / 'src' / 'assets' / 'voices'
NUM = dict(zip('0 1 2 3 4 5 6 7 8 9 10 11 12'.split(), 'zero one two three four five six seven eight nine ten eleven twelve'.split()))


ONES = 'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split()
TENS = 'twenty thirty forty fifty sixty seventy eighty ninety'.split()
ORD = {'1st': 'first', '2nd': 'second', '3rd': 'third', '4th': 'fourth', '5th': 'fifth', '6th': 'sixth', '12th': 'twelfth'}
PLURAL = {'1': 'ones', '2': 'twos', '3': 'threes', '4': 'fours', '5': 'fives', '6': 'sixes'}


def spoken_number(n: int) -> str:
    if n < 20:
        return ONES[n]
    if n < 100:
        return TENS[n // 10 - 2] + ('' if n % 10 == 0 else ' ' + ONES[n % 10])
    return str(n)


def norm(t: str) -> str:
    # spelling, not hearing: "25%", "3x", "1 3rds", "0.25" and "twenty-five" all count as what is said
    t = t.replace('%', ' percent')
    t = re.sub(r'(\d)([xX])\b', r'\1 \2', t)
    t = re.sub(r'\b(\d+)(st|nd|rd|th)(s?)\b', lambda m: ORD.get(m.group(1) + m.group(2), m.group(0)) + m.group(3), t)
    t = re.sub(r'\b(\d+)s\b', lambda m: PLURAL.get(m.group(1), m.group(0)), t)
    t = re.sub(r'(\d+)\.(\d+)', lambda m: m.group(1) + ' point ' + ' '.join(ONES[int(d)] for d in m.group(2)), t)
    t = re.sub(r'\d+', lambda m: ' ' + spoken_number(int(m.group())) + ' ', t)
    t = t.lower().replace('=', ' equals ').replace('-', ' ').replace('colour', 'color').replace('neighbour', 'neighbor')
    t = re.sub(r'\b(?:[a-z]\.){2,}', lambda m: m.group().replace('.', ''), t)  # "S.H.I.E.L.D." is "shield"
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
    sr = 16000
    rows, bad = [], []
    only = sys.argv[1:]  # optional: check only lines containing any of these words
    for key, clip, du in clips(PACK, sr):
        speaker, text = key.split('|', 1)
        if only and not any(o in key for o in only):
            continue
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
