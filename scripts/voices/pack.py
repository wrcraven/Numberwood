"""
Read the lines of a recorded voice pack, for the listen-back and pace checks.
A pack is a folder with manifest.json. Each line is its own file,
clips/<name>.m4a (manifest: key -> [name, seconds]); an older pack was one file,
voices.m4a, with each line at an offset (manifest: key -> [start, seconds]).
Both kinds can be read, so an old pack can be compared with a new one.
Needs ffmpeg.
"""
import json
import subprocess
from collections.abc import Iterator
from pathlib import Path

import numpy as np


def decode(path: Path, sr: int) -> np.ndarray:
    """A whole audio file as mono float samples at the given rate."""
    out = subprocess.run(['ffmpeg', '-loglevel', 'error', '-i', str(path), '-f', 'f32le', '-ac', '1', '-ar', str(sr), '-'],
                         check=True, capture_output=True)
    return np.frombuffer(out.stdout, np.float32)


def clips(pack: Path, sr: int) -> Iterator[tuple[str, np.ndarray, float]]:
    """(line key, audio, seconds) for every line in the pack, in manifest order."""
    whole = None
    for key, (where, seconds) in json.loads((pack / 'manifest.json').read_text())['clips'].items():
        if isinstance(where, str):
            yield key, decode(pack / 'clips' / f'{where}.m4a', sr), seconds
            continue
        if whole is None:
            whole = decode(pack / 'voices.m4a', sr)
        yield key, whole[int(where * sr): int((where + seconds) * sr)], seconds
