"""
Record every line the game can say with Kokoro (Apache-2.0 open-weight neural
voices), one distinct voice per character, and pack them into one audio file
plus an index for the game. Runs offline once the model is downloaded; the game
itself never calls a speech service.

Setup (Python 3.10-3.12): pip install "kokoro>=0.9.4" soundfile numpy ; ffmpeg ; espeak-ng
Run from the repo root:  python scripts/voices/record.py
Writes src/assets/voices/voices.m4a and src/assets/voices/manifest.json.
Lines come from src/audio/lines.ts (via scripts/voices/list-lines.ts). How each
character speaks and how each line is read (pace, beats, operative words, pitch)
is directed in direction.py and performed by perform.py.
"""
import json
import subprocess
import sys
import tempfile
from pathlib import Path

import numpy as np
import soundfile as sf

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / 'src' / 'assets' / 'voices'
RATE = 24000
GAP = 0.25  # seconds of silence between clips in the pack

sys.path.insert(0, str(Path(__file__).parent))
from direction import CAST, direction  # noqa: E402  who each character is and how each line is read


def lines() -> list[dict]:
    out = subprocess.run(['node', str(ROOT / 'scripts/voices/list-lines.ts')], check=True, capture_output=True, text=True)
    return json.loads(out.stdout)


def lift(audio: np.ndarray, semitones: float) -> np.ndarray:
    """Raise pitch (and pace a little) by resampling: small characters sound small."""
    if semitones == 0:
        return audio
    factor = 2 ** (semitones / 12)
    idx = np.arange(0, len(audio) - 1, factor)
    return np.interp(idx, np.arange(len(audio)), audio).astype(np.float32)


def tidy(audio: np.ndarray, gain: float) -> np.ndarray:
    """Trim silence, set a steady speaking loudness, soften the edges.

    Loudness is measured only while someone is actually speaking (an "active
    speech level"), so a line with long pauses is not pushed louder than a
    line without them, and every character sits at the same comfortable level.
    """
    level = np.abs(audio)
    peak = float(level.max()) or 1.0
    # gentle, relative trim: a soft first consonant (the "p" of "plan", a whispered "sh") must survive
    on = np.where(level > peak * 0.005)[0]
    if len(on):
        audio = audio[max(0, on[0] - int(0.06 * RATE)): on[-1] + int(0.15 * RATE)]
    win = int(0.02 * RATE)
    frames = audio[: len(audio) // win * win].reshape(-1, win)
    rms = np.sqrt(np.mean(frames ** 2, axis=1))
    active = rms[rms > rms.max() * 10 ** (-35 / 20)] if len(rms) else np.array([1.0])
    speech = float(np.sqrt(np.mean(active ** 2))) or 1.0
    audio = audio * (0.1 / speech) * gain
    peak = float(np.max(np.abs(audio))) or 1.0
    if peak > 0.95:
        audio *= 0.95 / peak
    fade = int(0.008 * RATE)
    audio[:fade] *= np.linspace(0, 1, fade)
    audio[-fade:] *= np.linspace(1, 0, fade)
    return audio.astype(np.float32)


NUMBER_WORDS = dict(zip('0 1 2 3 4 5 6 7 8 9 10 11 12'.split(),
                        'zero one two three four five six seven eight nine ten eleven twelve'.split()))


def words(text: str) -> list[str]:
    """Words as heard: digits and = spelled out, punctuation ignored."""
    import re
    text = re.sub(r'\d+', lambda m: f' {NUMBER_WORDS.get(m.group(), m.group())} ', text.replace('=', ' equals '))
    return re.sub(r"[^a-z' ]", ' ', text.lower().replace('-', ' ')).split()


def check_reads(todo: list[dict]) -> None:
    """Every directed read must say exactly the words of its line."""
    from perform import spoken_text
    bad = []
    for line in todo:
        read, _ = direction(line['speaker'], line['text'], line.get('grade'))
        if words(spoken_text(read)) != words(line['text']):
            bad.append(f"  {line['speaker']}: {line['text']}\n    read: {read}")
    if bad:
        sys.exit('directed reads that change the words:\n' + '\n'.join(bad))


def main() -> None:
    from kokoro import KPipeline  # imported late so --help works without the model
    from perform import Performer, seed_for

    pipe = KPipeline(lang_code='a', repo_id='hexgrad/Kokoro-82M')
    actor = Performer(pipe)
    todo = lines()
    unknown = sorted({l['speaker'] for l in todo} - CAST.keys())
    if unknown:
        sys.exit(f'no voice cast for: {unknown} (add them to CAST)')
    check_reads(todo)
    pack: list[np.ndarray] = []
    clips: dict[str, list[float]] = {}
    t = 0.0
    for i, line in enumerate(todo, 1):
        cast = CAST[line['speaker']]
        read, over = direction(line['speaker'], line['text'], line.get('grade'))
        take = actor.render(read, cast, seed=seed_for(line['key']), **over)
        audio = tidy(lift(take.audio, cast.lift), over.get('gain', cast.gain))
        clips[line['key']] = [round(t, 3), round(len(audio) / RATE, 3)]
        pack += [audio, np.zeros(int(GAP * RATE), dtype=np.float32)]
        t += len(audio) / RATE + GAP
        rate = take.syllables / take.speaking_s * 2 ** (cast.lift / 12)
        print(f'{i:3}/{len(todo)} {line["speaker"][:12]:12} g{str(line.get("grade") if line.get("grade") is not None else "-"):1} '
              f'{len(audio) / RATE:5.1f}s {rate:4.1f} syl/s x{take.speed:.2f}  {line["text"][:52]}')
    OUT.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory() as tmp:
        wav = Path(tmp) / 'voices.wav'
        sf.write(wav, np.concatenate(pack), RATE, subtype='PCM_16')
        subprocess.run(['ffmpeg', '-hide_banner', '-loglevel', 'error', '-y', '-i', str(wav),
                        '-af', 'highpass=f=70,equalizer=f=3500:t=q:w=1:g=1.5',
                        '-c:a', 'aac', '-b:a', '80k', '-ac', '1', '-movflags', '+faststart', str(OUT / 'voices.m4a')], check=True)
    voices = {k: v.voice for k, v in CAST.items()}
    (OUT / 'manifest.json').write_text(json.dumps({'engine': 'Kokoro-82M v1.0 (Apache-2.0)', 'voices': voices, 'clips': clips}, indent=1) + '\n')
    print(f'wrote {len(clips)} clips, {t / 60:.1f} min, to {OUT}')


if __name__ == '__main__':
    main()
