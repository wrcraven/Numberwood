"""
Phrasing: the pace and the pauses of every line, set the way a professional
narrator times a read (D89). Used by record.py on every new take and once by
pace.py on the takes already recorded.

What the research says, and what this does with it (see design/VOICE_PACING.md):
- Natural slower speech is NOT stretched words: speakers who slow down keep
  their words close to normal speed and spend the extra time in pauses at
  phrase and sentence boundaries. Stretching every sound evenly (what the
  previous pipeline did, up to 20%) is what makes a voice sound slowed down
  and mechanical. So the words are kept at a natural articulation rate (sped
  up, never slowed, when a take reads slower than the character's rate) and
  time goes into pauses where the punctuation asks for them.
- Pauses follow the punctuation, longest to shortest: an ellipsis (a dramatic
  beat), a sentence end, a colon/semicolon/dash, a comma. Readers' pauses at
  commas are clearly shorter than at full stops; audiobook practice puts
  micro-pauses between clauses at about 250-600 ms and sentence pauses at
  about 0.5-1 s. A pause the take already has is kept if it is in range,
  lengthened if it is too short (a comma the model ran through) and shortened
  if it drags.
- Children's listening: pauses at boundaries are what help younger listeners,
  so the guide's pauses grow a little for the youngest grades while her words
  stay at a natural speed.

Everything here is deterministic (the same take and text always give the same
result), so pace.py can be run again safely.
"""
from __future__ import annotations

import re
from dataclasses import dataclass

import numpy as np

RATE = 24000
HOP = 0.01  # seconds per energy frame

# pause targets in seconds: (shortest, aim, longest), before the character and grade factors
PAUSE = {
    ',': (0.20, 0.30, 0.45),
    ';': (0.30, 0.40, 0.60),  # also ":" and a dash
    '.': (0.42, 0.55, 0.80),  # also "!" and "?"
    '…': (0.55, 0.70, 1.00),  # an ellipsis: a beat
}

# Each character's articulation rate (syllables a second while speaking, pauses left out, as measured by
# articulation_rate) and how long their pauses run relative to PAUSE are set in cast.py ('rate', 'pause').
MAX_SPEEDUP = 1.25


def narrator_pause_scale(grade: int | None) -> float:
    """The guide pauses a little longer for the youngest children (K-1), her words stay at the same speed."""
    if grade is None:
        return 1.0
    return {0: 1.2, 1: 1.15, 2: 1.1, 3: 1.05}.get(grade, 1.0)


NUM = dict(zip('0 1 2 3 4 5 6 7 8 9 10 11 12'.split(), 'zero one two three four five six seven eight nine ten eleven twelve'.split()))


def syllables(text: str) -> int:
    """Syllables from the spelling (vowel groups, a silent final e)."""
    words = re.sub(r'\d+', lambda m: ' ' + NUM.get(m.group(), m.group()) + ' ', text.lower()).replace('=', ' equals ')
    n = 0
    for w in re.findall(r"[a-z']+", words):
        groups = len(re.findall(r'[aeiouy]+', w))
        if w.endswith('e') and not w.endswith(('le', 'ee')) and groups > 1:
            groups -= 1
        n += max(1, groups)
    return max(1, n)


def boundaries(text: str) -> list[tuple[int, str]]:
    """(index of the word a pause follows, kind) for each punctuation mark inside the line (not at its end)."""
    words = text.split()
    out = []
    for i, w in enumerate(words[:-1]):
        w = w.replace('...', '…')
        if w.endswith('…'):
            out.append((i, '…'))
        elif re.search(r'[.!?]["\')\]]?$', w) and not re.fullmatch(r'(?:[A-Za-z]\.)+', w) and not re.search(r'\d\.$', w):
            out.append((i, '.'))
        elif re.search(r'[;:—–]$', w) or words[i + 1] in ('—', '–', '-'):
            out.append((i, ';'))
        elif w.endswith(','):
            out.append((i, ','))
    return out


def energy_db(audio: np.ndarray) -> np.ndarray:
    hop = int(HOP * RATE)
    n = len(audio) // hop
    frames = audio[: n * hop].reshape(n, hop)
    rms = np.sqrt(np.mean(frames ** 2, axis=1) + 1e-12)
    return 20 * np.log10(rms / (rms.max() + 1e-12))


@dataclass
class Gap:
    start: float  # seconds: the quiet stretch between two words
    end: float
    kind: str  # ',', ';', '.', '…' or '' (no punctuation)

    @property
    def length(self) -> float:
        return self.end - self.start


def quiet_runs(db: np.ndarray, floor: float = -40.0, shortest: float = 0.04) -> list[tuple[float, float]]:
    out, start = [], None
    for i, q in enumerate(db < floor):
        if q and start is None:
            start = i
        elif not q and start is not None:
            if (i - start) * HOP >= shortest:
                out.append((start * HOP, i * HOP))
            start = None
    return out


def find_gaps(audio: np.ndarray, words: list[tuple[float, float]], text: str) -> list[Gap]:
    """The quiet stretch at each punctuation mark. `words` are (start, end) times of the line's words (None-free,
    in order, one per word of `text`), from a recogniser; each gap is searched near the boundary they give."""
    db = energy_db(audio)
    runs = quiet_runs(db)
    gaps = []
    for i, kind in boundaries(text):
        lo, hi = words[i][1] - 0.12, words[i + 1][0] + 0.12
        near = [r for r in runs if r[1] > lo and r[0] < hi]
        if near:
            s, e = max(near, key=lambda r: r[1] - r[0])
            gaps.append(Gap(s, e, kind))
            continue
        # no silence: the words run together; cut at the quietest point between them
        last = len(db) - 1
        a = min(last, max(0, int((words[i][1] - 0.05) / HOP)))
        b = min(last, max(a, int((words[i + 1][0] + 0.05) / HOP)))
        m = a + int(np.argmin(db[a:b + 1]))
        gaps.append(Gap(m * HOP, m * HOP, kind))
    return gaps


def articulation_rate(audio: np.ndarray, text: str) -> float:
    """Syllables a second while actually speaking (quiet stretches of 150 ms or more left out)."""
    db = energy_db(audio)
    paused = sum(e - s for s, e in quiet_runs(db, shortest=0.15))
    speaking = max(0.3, len(audio) / RATE - paused)
    return syllables(text) / speaking


def speedup(audio: np.ndarray, text: str, aim: float) -> float:
    """How much faster to play the words (1.0 = unchanged): only a take slower than the character's rate is sped up."""
    rate = articulation_rate(audio, text)
    return 1.0 if rate >= aim * 0.97 else min(MAX_SPEEDUP, aim / rate)


def faster(audio: np.ndarray, factor: float) -> np.ndarray:
    """The same take played faster, pitch unchanged (Rubber Band, finer engine)."""
    import subprocess
    import tempfile
    from pathlib import Path

    import soundfile as sf
    if factor <= 1.0:
        return audio
    with tempfile.TemporaryDirectory() as tmp:
        a, b = Path(tmp) / 'a.wav', Path(tmp) / 'b.wav'
        sf.write(a, audio, RATE, subtype='FLOAT')
        subprocess.run(['rubberband', '-q', '--fine', '-t', f'{1 / factor:.4f}', str(a), str(b)], check=True, capture_output=True)
        out, _ = sf.read(b, dtype='float32')
    return out


def phrase(audio: np.ndarray, text: str, rate: float, pause_scale: float, aligner) -> tuple[np.ndarray, dict]:
    """A take with its words at the character's rate (never slowed) and its punctuation pauses set; plus what was done.
    `aligner.words(audio, text)` gives each word's (start, end) seconds, or None."""
    before = articulation_rate(audio, text)
    factor = speedup(audio, text, rate)
    audio = faster(audio, factor)
    info: dict = {'speedup': round(factor, 3), 'rate_before': round(before, 2), 'pauses': []}
    if boundaries(text):
        words = aligner.words(audio, text)
        if words is None:
            info['unaligned'] = True
        else:
            audio, log = set_pauses(audio, find_gaps(audio, words, text), pause_scale)
            info['pauses'] = [(k, round(a, 3), round(b, 3)) for k, a, b in log]
    return audio, info


def set_pauses(audio: np.ndarray, gaps: list[Gap], scale: float) -> tuple[np.ndarray, list[tuple[str, float, float]]]:
    """Make each punctuation pause fall in its range. Returns the audio and (kind, before, after) per pause."""
    out, at, log = [], 0, []
    fade = int(0.012 * RATE)
    for g in sorted(gaps, key=lambda g: g.start):
        lo, aim, hi = (x * scale for x in PAUSE[g.kind])
        have = g.length
        if lo <= have <= hi:
            log.append((g.kind, have, have))
            continue
        want = aim if have < lo else hi
        mid = int((g.start + g.end) / 2 * RATE)
        if mid <= at:
            continue
        piece = audio[at:mid].copy()
        rest_start = mid
        if want > have:
            add = int((want - have) * RATE)
            # soften the cut on both sides (it is at the quietest point, so this is inaudible when there was silence)
            piece[-fade:] *= np.linspace(1, 0, fade)
            out += [piece, np.zeros(add, np.float32)]
            nxt = audio[rest_start:rest_start + fade].copy()
            audio = audio.copy()
            audio[rest_start:rest_start + fade] = nxt * np.linspace(0, 1, fade)
        else:
            drop = int((have - want) * RATE)
            out.append(piece[: max(0, len(piece) - drop // 2)])
            rest_start = mid + (drop - drop // 2)
        at = rest_start
        log.append((g.kind, have, want))
    out.append(audio[at:])
    return np.concatenate(out).astype(np.float32), log
