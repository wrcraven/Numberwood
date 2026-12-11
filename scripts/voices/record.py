"""
Record every line the game can say with Kokoro (Apache-2.0 open-weight neural
voices), one distinct voice per character, and pack them into one audio file
plus an index for the game. Runs offline once the model is downloaded; the game
itself never calls a speech service.

Setup (Python 3.10-3.12): pip install "kokoro>=0.9.4" soundfile numpy ; ffmpeg ; espeak-ng
Run from the repo root:  python scripts/voices/record.py
Writes one small audio file per line to src/assets/voices/clips/ and an index,
src/assets/voices/manifest.json (line key -> [file id, seconds]). The game
decodes only the lines it is about to say, so a phone never holds the whole
recording in memory. A line is recorded again only when its read, its voice or
the recording code changed (scripts/voices/takes.json remembers how each clip
was made); a line the game no longer says loses its file. Delete takes.json to
record every line again (for example after upgrading Kokoro or ffmpeg).
Lines come from src/audio/lines.ts (via scripts/voices/list-lines.ts). How each
character speaks and how each line is read (pace, beats, operative words, pitch)
is directed in direction.py and performed by perform.py.
"""
import dataclasses
import hashlib
import inspect
import json
import subprocess
import sys
import tempfile
from pathlib import Path

import numpy as np
import soundfile as sf

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / 'src' / 'assets' / 'voices'
CLIPS = OUT / 'clips'
TAKES = Path(__file__).parent / 'takes.json'  # how each clip was made (not shipped with the game)
RATE = 24000
# the same tone and encoding for every clip: a gentle low cut, a little presence, AAC mono
FILTER = 'highpass=f=70,equalizer=f=3500:t=q:w=1:g=1.5'
ENCODE = ['-c:a', 'aac', '-b:a', '80k', '-ac', '1', '-movflags', '+faststart', '-map_metadata', '-1',
          '-fflags', '+bitexact', '-flags:a', '+bitexact']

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


def clip_id(key: str) -> str:
    """A stable file name for a line: the same line always lands in the same file."""
    return hashlib.sha1(key.encode('utf-8')).hexdigest()[:12]


def engine_hash() -> str:
    """Everything that shapes the sound besides the line's own direction."""
    import perform
    src = Path(perform.__file__).read_text() + inspect.getsource(lift) + inspect.getsource(tidy) + FILTER + ' '.join(ENCODE)
    return hashlib.sha1(src.encode('utf-8')).hexdigest()[:12]


def recipe(key: str, read: str, over: dict, cast, engine: str) -> str:
    blob = json.dumps({'key': key, 'read': read, 'over': over, 'voice': dataclasses.asdict(cast), 'engine': engine},
                      sort_keys=True, ensure_ascii=False)
    return hashlib.sha1(blob.encode('utf-8')).hexdigest()[:16]


def encode(audio: np.ndarray, path: Path) -> None:
    with tempfile.TemporaryDirectory() as tmp:
        wav = Path(tmp) / 'line.wav'
        sf.write(wav, audio, RATE, subtype='PCM_16')
        subprocess.run(['ffmpeg', '-hide_banner', '-loglevel', 'error', '-y', '-i', str(wav), '-af', FILTER, *ENCODE, str(path)],
                       check=True)


def main() -> None:
    todo = lines()
    unknown = sorted({l['speaker'] for l in todo} - CAST.keys())
    if unknown:
        sys.exit(f'no voice cast for: {unknown} (add them to CAST)')
    check_reads(todo)
    manifest = OUT / 'manifest.json'
    before = json.loads(manifest.read_text())['clips'] if manifest.exists() else {}
    takes = json.loads(TAKES.read_text()) if TAKES.exists() else {}
    engine = engine_hash()
    CLIPS.mkdir(parents=True, exist_ok=True)
    actor = None
    clips: dict[str, list] = {}
    made: dict[str, str] = {}
    recorded = 0
    for i, line in enumerate(todo, 1):
        key = line['key']
        cast = CAST[line['speaker']]
        read, over = direction(line['speaker'], line['text'], line.get('grade'))
        cid, how = clip_id(key), recipe(key, read, over, cast, engine)
        path = CLIPS / f'{cid}.m4a'
        old = before.get(key)
        if takes.get(key) == how and path.exists() and isinstance(old, list) and old[0] == cid:
            clips[key], made[key] = old, how  # unchanged: keep the take exactly as it is
            continue
        if actor is None:
            from kokoro import KPipeline  # imported late, only when something needs recording
            from perform import Performer
            actor = Performer(KPipeline(lang_code='a', repo_id='hexgrad/Kokoro-82M'))
        from perform import seed_for
        take = actor.render(read, cast, seed=seed_for(key), **over)
        audio = tidy(lift(take.audio, cast.lift), over.get('gain', cast.gain))
        encode(audio, path)
        clips[key], made[key] = [cid, round(len(audio) / RATE, 3)], how
        recorded += 1
        rate = take.syllables / take.speaking_s * 2 ** (cast.lift / 12)
        print(f'{i:3}/{len(todo)} {line["speaker"][:12]:12} g{str(line.get("grade") if line.get("grade") is not None else "-"):1} '
              f'{len(audio) / RATE:5.1f}s {rate:4.1f} syl/s x{take.speed:.2f}  {line["text"][:52]}')
    used = {c[0] for c in clips.values()}
    gone = [f for f in CLIPS.glob('*.m4a') if f.stem not in used]
    for f in gone:
        f.unlink()
    (OUT / 'voices.m4a').unlink(missing_ok=True)  # the old single-file pack
    voices = {k: v.voice for k, v in CAST.items()}
    manifest.write_text(json.dumps({'engine': 'Kokoro-82M v1.0 (Apache-2.0)', 'voices': voices, 'clips': clips}, indent=1) + '\n')
    TAKES.write_text(json.dumps(made, indent=1, ensure_ascii=False) + '\n')
    total = sum(c[1] for c in clips.values())
    size = sum((CLIPS / f'{c}.m4a').stat().st_size for c in used)
    print(f'{len(clips)} lines, {total / 60:.1f} min, {size / 1e6:.1f} MB in {CLIPS}: '
          f'{recorded} recorded, {len(gone)} removed')


if __name__ == '__main__':
    main()
