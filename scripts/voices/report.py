"""
Prosody report for a recorded voice pack: pace, pauses and pitch per
character, so voice direction can be checked with numbers, not only by ear.
  python scripts/voices/report.py [pack_dir ...]   (default: src/assets/voices)
Pace is in syllables per second (counted from the spoken sounds), overall and
while actually speaking (pauses removed). Pitch range is the spread between the
10th and 90th percentile of the voice's pitch, in semitones.
Setup: pip install librosa ; ffmpeg.
"""
import json, subprocess, sys, tempfile
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).parent))
from pack import clips  # noqa: E402

ROOT = Path(__file__).resolve().parents[2]
NUM = dict(zip('0 1 2 3 4 5 6 7 8 9 10 11 12'.split(), 'zero one two three four five six seven eight nine ten eleven twelve'.split()))


def syllables(text: str) -> int:
    """Syllables from the spelling (vowel groups, a silent final e), close enough to compare packs."""
    import re
    words = re.sub(r'\d+', lambda m: ' ' + NUM.get(m.group(), m.group()) + ' ', text.lower()).replace('=', ' equals ')
    n = 0
    for w in re.findall(r"[a-z']+", words):
        groups = len(re.findall(r'[aeiouy]+', w))
        if w.endswith('e') and not w.endswith(('le', 'ee')) and groups > 1:
            groups -= 1
        n += max(1, groups)
    return max(1, n)


def pauses(clip: np.ndarray, sr: int, floor_db: float = -38) -> list[float]:
    hop = int(0.01 * sr)
    rms = np.array([np.sqrt(np.mean(clip[i:i + hop] ** 2) + 1e-12) for i in range(0, len(clip) - hop, hop)])
    db = 20 * np.log10(rms / (rms.max() + 1e-12))
    quiet = db < floor_db
    out, run = [], 0
    for q in quiet:
        if q:
            run += 1
        else:
            if run * 0.01 >= 0.15:
                out.append(run * 0.01)
            run = 0
    return out


def grades() -> dict[str, int | None]:
    out = subprocess.run(['node', str(ROOT / 'scripts/voices/list-lines.ts')], check=True, capture_output=True, text=True)
    return {l['key']: l.get('grade') for l in json.loads(out.stdout)}


def analyse(pack: Path) -> dict:
    import librosa
    sr = 24000  # the rate the voices are recorded at
    per: dict[str, dict] = {}
    grade_of = grades()
    for key, clip, du in clips(pack, sr):
        speaker, text = key.split('|', 1)
        if speaker == 'narrator' and key in grade_of:
            g = grade_of[key]
            speaker = f'narrator {"all" if g is None else "K" if g == 0 else "g" + str(g)}'
        syl = syllables(text)
        p = [x for x in pauses(clip, sr)]
        f0, voiced, _ = librosa.pyin(clip, fmin=65, fmax=700, sr=sr, frame_length=1024, hop_length=256)
        f0 = f0[voiced & ~np.isnan(f0)]
        d = per.setdefault(speaker, {'syl': 0, 'dur': 0.0, 'speak': 0.0, 'pauses': [], 'f0': [], 'lines': 0, 'ranges': []})
        d['syl'] += syl; d['dur'] += du; d['speak'] += du - sum(p); d['pauses'] += p; d['lines'] += 1
        if len(f0) > 10:
            st_ = 12 * np.log2(f0 / 100)
            d['f0'] += list(st_)
            d['ranges'].append(np.percentile(st_, 90) - np.percentile(st_, 10))
    out = {}
    for sp, d in per.items():
        f0 = np.array(d['f0'])
        out[sp] = {
            'lines': d['lines'],
            'syl_per_s': d['syl'] / d['dur'],
            'articulation_syl_per_s': d['syl'] / max(d['speak'], 1e-6),
            'pauses_per_line': len(d['pauses']) / d['lines'],
            'mean_pause_s': float(np.mean(d['pauses'])) if d['pauses'] else 0.0,
            'median_pitch_hz': float(100 * 2 ** (np.median(f0) / 12)) if len(f0) else 0.0,
            'pitch_range_st': float(np.mean(d['ranges'])) if d['ranges'] else 0.0,
        }
    return out


def main() -> None:
    packs = [Path(p) for p in sys.argv[1:]] or [ROOT / 'src' / 'assets' / 'voices']
    res = {str(p): analyse(p) for p in packs}
    for p, r in res.items():
        print(f'== {p}')
        print(f'  {"speaker":16} lines  syl/s  speaking syl/s  pauses/line  mean pause  pitch Hz  range st')
        for sp, s in sorted(r.items()):
            print(f'  {sp:16} {s["lines"]:5}  {s["syl_per_s"]:5.2f}  {s["articulation_syl_per_s"]:14.2f}  {s["pauses_per_line"]:11.1f}  {s["mean_pause_s"]:9.2f}s  {s["median_pitch_hz"]:8.0f}  {s["pitch_range_st"]:8.1f}')
    json.dump(res, open(Path(tempfile.gettempdir()) / 'voice-report.json', 'w'), indent=1)


if __name__ == '__main__':
    main()
