"""
Set the pace and the pauses of recorded lines (phrasing.py, D89).

  python scripts/voices/pace.py --measure [--speaker S] [--limit N]   report only, change nothing
  python scripts/voices/pace.py [--speaker S]                         re-phrase clips in place

A clip is re-phrased once: takes.json keeps, per line, the recipe it was made
with; lines already phrased (recipe made by the current record.py) are skipped.
Each clip is decoded, its words located (align.py), its words brought up to
the character's articulation rate (Rubber Band, pitch unchanged; never slowed),
its punctuation pauses set, then levelled and encoded exactly as record.py does.
"""
from __future__ import annotations

import argparse
import json
import statistics as st
import subprocess
import sys
from pathlib import Path

import numpy as np

HERE = Path(__file__).parent
sys.path.insert(0, str(HERE))
import phrasing  # noqa: E402
from align import Aligner  # noqa: E402
from cast import CAST, pause_scale  # noqa: E402
from pack import decode  # noqa: E402

ROOT = HERE.parents[1]
OUT = ROOT / 'src' / 'assets' / 'voices'
RATE = phrasing.RATE


def lines() -> list[dict]:
    out = subprocess.run(['node', str(HERE / 'list-lines.ts')], check=True, capture_output=True, text=True)
    return json.loads(out.stdout)


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument('--measure', action='store_true')
    ap.add_argument('--speaker')
    ap.add_argument('--limit', type=int)
    ap.add_argument('--only', nargs='*', help='line keys to do')
    ap.add_argument('--skip-speaker', action='append', default=[], help='leave these characters alone (being re-recorded)')
    args = ap.parse_args()
    import record  # the same finishing (level, tone, encoding) as a fresh recording
    manifest_path = OUT / 'manifest.json'
    manifest = json.loads(manifest_path.read_text())
    takes = json.loads(record.TAKES.read_text())
    engine = record.engine_hash()
    todo = [l for l in lines() if (not args.speaker or l['speaker'] == args.speaker) and l['speaker'] not in args.skip_speaker
            and l['key'] in manifest['clips']]
    if args.only:
        todo = [l for l in todo if l['key'] in set(args.only)]
    if not args.measure:
        todo = [l for l in todo if takes.get(l['key']) != record.recipe(l, engine)]
    if args.limit:
        todo = todo[: args.limit]
    print(f'{len(todo)} lines', flush=True)
    aligner = Aligner()
    stats: dict[str, dict[str, list]] = {}
    for n, line in enumerate(todo, 1):
        cid = manifest['clips'][line['key']][0]
        path = OUT / 'clips' / f'{cid}.m4a'
        audio = decode(path, RATE).copy()
        sp = line['speaker']
        new, info = phrasing.phrase(audio, line['text'], CAST[sp]['rate'], pause_scale(sp, line.get('grade')), aligner)
        s = stats.setdefault(line['speaker'], {'rate': [], 'speed': [], ',': [], '.': [], ';': [], '…': [], 'wpm_before': [], 'wpm_after': []})
        s['rate'].append(info['rate_before'])
        s['speed'].append(info['speedup'])
        for k, a, _ in info['pauses']:
            s[k].append(a)
        words = len(line['text'].split())
        s['wpm_before'].append(words / (len(audio) / RATE) * 60)
        final = record.tidy(new)
        s['wpm_after'].append(words / (len(final) / RATE) * 60)
        if not args.measure:
            record.encode(final, path)
            manifest['clips'][line['key']] = [cid, round(len(final) / RATE, 3)]
            takes[line['key']] = record.recipe(line, engine)
            if n % 20 == 0 or n == len(todo):
                manifest_path.write_text(json.dumps(manifest, indent=1) + '\n')
                record.TAKES.write_text(json.dumps(takes, indent=1, ensure_ascii=False) + '\n')
        print(f"{n:4}/{len(todo)} {line['speaker'][:12]:12} x{info['speedup']:.2f} "
              f"{' '.join(f'{k}{a:.2f}>{b:.2f}' for k, a, b in info['pauses'])}{' UNALIGNED' if info.get('unaligned') else ''}  {line['text'][:50]}",
              flush=True)

    def q(xs: list) -> str:
        if not xs:
            return '-'
        xs = sorted(xs)
        return f'median {st.median(xs):.2f} (p10 {xs[len(xs) // 10]:.2f}, p90 {xs[len(xs) * 9 // 10]:.2f}, n {len(xs)})'
    for sp, s in stats.items():
        print(f'\n{sp}: articulation {q(s["rate"])} syl/s; speed-up {q(s["speed"])}')
        print(f'  wpm before {q(s["wpm_before"])}  after {q(s["wpm_after"])}')
        for k in ',;.…':
            print(f'  pause {k} before: {q(s[k])}')


if __name__ == '__main__':
    main()
