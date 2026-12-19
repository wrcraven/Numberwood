"""
Where each word of a line falls in its recording: the recogniser (Whisper
small.en, offline) gives word times for what it heard, and those are matched to
the script's words, so a pause can be found at each comma and full stop.
"""
from __future__ import annotations

import difflib
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).parent))
from check_clarity import norm  # noqa: E402

RATE = 24000


class Aligner:
    def __init__(self, ear=None) -> None:
        if ear is None:  # word times only need to be close: the gap itself is found from the audio's energy
            from faster_whisper import WhisperModel
            ear = WhisperModel('base.en', device='cpu', compute_type='int8')
        self.ear = ear

    def words(self, audio: np.ndarray, text: str) -> list[tuple[float, float]] | None:
        """(start, end) seconds for every word of `text` (split on spaces), or None when too little matched."""
        import librosa
        clip = librosa.resample(audio, orig_sr=RATE, target_sr=16000)
        pad = 0.5
        quiet = np.zeros(int(16000 * pad), np.float32)
        segs, _ = self.ear.transcribe(np.concatenate([quiet, clip, quiet]), language='en', beam_size=5, word_timestamps=True)
        heard: list[tuple[str, float, float]] = []
        for s in segs:
            for w in s.words or []:
                for tok in norm(w.word).split():
                    heard.append((tok, max(0.0, w.start - pad), max(0.0, w.end - pad)))
        script = text.split()
        mine: list[tuple[str, int]] = []
        for i, w in enumerate(script):
            for tok in norm(w).split():
                mine.append((tok, i))
        if not heard or not mine:
            return None
        sm = difflib.SequenceMatcher(a=[t for t, _ in mine], b=[t for t, _, _ in heard], autojunk=False)
        times: list[list[float] | None] = [None] * len(script)
        matched = 0
        for a, b, n in sm.get_matching_blocks():
            for k in range(n):
                _, wi = mine[a + k]
                _, s, e = heard[b + k]
                matched += 1
                if times[wi] is None:
                    times[wi] = [s, e]
                else:
                    times[wi][1] = max(times[wi][1], e)
        if matched < 0.6 * len(mine):
            return None
        # words the recogniser missed: spread them over the time between their matched neighbours
        total = len(audio) / RATE
        i = 0
        while i < len(script):
            if times[i] is not None:
                i += 1
                continue
            j = i
            while j < len(script) and times[j] is None:
                j += 1
            lo = times[i - 1][1] if i > 0 else 0.0
            hi = times[j][0] if j < len(script) else total
            step = max(0.0, hi - lo) / (j - i)
            for k in range(i, j):
                times[k] = [lo + step * (k - i), lo + step * (k - i + 1)]
            i = j
        return [(t[0], t[1]) for t in times]  # type: ignore[index]
