"""Fold the reverb tail past the loop point back onto the start, so the file loops with no gap or click.
Usage: python3 loop.py in.wav out.wav LOOP_SECONDS"""
import sys

import numpy as np
import soundfile as sf

data, rate = sf.read(sys.argv[1], always_2d=True)
loop = int(round(float(sys.argv[3]) * rate))
body = data[:loop].copy()
tail = data[loop:]
body[: len(tail)] += tail[: len(body)]
sf.write(sys.argv[2], body, rate, subtype='PCM_16')
print(f'loop {loop} samples at {rate} Hz, folded tail {len(tail)} samples')
