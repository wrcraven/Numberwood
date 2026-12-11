"""
Performance layer for recorded voices. Kokoro decides how a sentence sounds by
predicting a length for every speech sound and a pitch curve; this module lets
a direction script change those, plus loudness, breath and tone, before and
after the audio is made, the way a voice director shapes a read. Used by
record.py; the scripts and the reasons behind them are in direction.py.

Direction markup (stripped before the words are spoken):
  *word*     operative word: longer stressed vowel, higher pitch, a little louder
  ~word~     drawn-out word (a thinking "Hmm", a hushed "Shh", an imitated sound)
  ^word      pitch lifts on this word (surprise, delight, a real question)
  _word      pitch and loudness drop on this word (an aside, a dry joke, a calm landing)
  /  //  /// a beat of silence: short, medium, long (lengths set per character)
  {> ... }   rush these words (an idea running away with the speaker)
  {< ... }   hold these words back (careful, deliberate, important)
  (( ... ))  whisper these words (no voice in the sound, only breath)
  [word](/fəˈnɛtɪks/)  say a word with exactly these sounds (^ and _ can mark one: _[word](/.../))
"""
from __future__ import annotations

import re
import zlib
from dataclasses import dataclass, field, replace

import numpy as np
import torch

RATE = 24000
FRAME = 600  # samples per predicted duration unit
VOWELS = set('AIOWYaeiouæɑɒɔəɛɜɪʊʌᵊ')
STRESS = 'ˈˌ'
PUNCT = set(';:,.!?—…"“”')
PAUSE_SYMBOLS = set(';:,.!?—…')


@dataclass(frozen=True)
class Voice:
    """How a character speaks when nothing else is asked for."""
    voice: str
    rate: float | None = None    # target syllables per second WHILE speaking (pauses excluded); None keeps speed
    max_speed: float = 1.35      # never speed the model up past this to reach the rate (past ~1.35 it slurs)
    speed: float = 1.0           # Kokoro's own tempo, used when rate is None
    lift: float = 0.0            # semitones, by resampling: body size (formants) and pitch together
    pitch: float = 0.0           # semitones, pitch only
    range: float = 1.0           # melody width: >1 more animated, <1 flatter and calmer
    gain: float = 1.0
    beats: tuple[float, float, float] = (0.16, 0.34, 0.6)  # seconds for / // ///
    pause: float = 1.0           # scales every pause (beats and punctuation) together
    comma: float = 1.0           # pause at , ; : (x the model's own)
    stop: float = 1.0            # pause at . ! ? (x the model's own)
    final: float = 1.12          # phrase-final lengthening of the last syllable before . ! ?
    emph_len: float = 1.35       # stressed-vowel length on *operative* words
    emph_pitch: float = 1.5      # semitones up on *operative* words
    emph_loud: float = 2.0       # dB up on *operative* words
    aside_loud: float = -1.5     # dB on _dropped words
    drift: float = 0.0           # >0: a sentence starts unhurried and speeds up toward its end
    bite: float = 1.0            # <1: word endings clipped short (a quick, crisp talker)
    breath: float = 0.0          # 0 full voice .. 1 whisper, across the whole line
    eq: tuple[tuple[str, float, float, float], ...] = ()  # (kind, Hz, dB, Q): where the voice sits


@dataclass
class Span:
    start: int
    end: int
    kind: str
    pause: float = 0.0


@dataclass
class Script:
    plain: str
    spans: list[Span] = field(default_factory=list)


# ^ and _ also take a word with given sounds: _[word](/.../)
_TOKEN = re.compile(r"\(\(|\)\)|\{[<>]|\}|\*[^*]+\*|~[^~]+~|[\^_]\[[^\]]+\]\(/[^)]*/\)|\^[\w'-]+|_[\w'-]+|/{1,3}")
_PHONEMES = re.compile(r'\[[^\]]+\]\(/[^)]*/\)')


def parse(marked: str) -> Script:
    """Strip the markup, remembering which characters of the plain text each mark covers."""
    out: list[str] = []
    spans: list[Span] = []
    stack: list[tuple[str, int]] = []
    pos = 0
    protected = [m.span() for m in _PHONEMES.finditer(marked)]  # [word](/.../) passes through untouched
    for m in _TOKEN.finditer(marked):
        if any(a <= m.start() < b for a, b in protected):
            continue
        out.append(marked[pos:m.start()])
        here = len(''.join(out))
        tok = m.group()
        if tok in ('{<', '{>', '(('):
            stack.append(({'{<': 'hold', '{>': 'rush', '((': 'whisper'}[tok], here))
        elif tok in ('}', '))'):
            kind, s = stack.pop()
            spans.append(Span(s, here, kind))
        elif tok.startswith('/'):
            spans.append(Span(here, here, 'beat', pause=len(tok)))
        else:
            kind = {'*': 'emph', '~': 'draw', '^': 'up', '_': 'down'}[tok[0]]
            word = tok[1:-1] if tok[0] in '*~' else tok[1:]
            out.append(word)
            spans.append(Span(here, here + len(word), kind))
        pos = m.end()
    out.append(marked[pos:])
    if stack:
        raise ValueError(f'unclosed span in: {marked}')
    raw = ''.join(out)
    plain = re.sub(r'\s+', ' ', raw).strip()
    lead = len(raw) - len(raw.lstrip())

    def fix(i: int) -> int:
        return len(re.sub(r'\s+', ' ', raw[:i]).lstrip()) if i > lead else 0
    for s in spans:
        s.start, s.end = fix(s.start), fix(s.end)
    return Script(plain, spans)


def spoken_text(marked: str) -> str:
    """The words a listener hears (phoneme overrides shown as their word)."""
    return re.sub(r'\[([^\]]+)\]\(/[^)]*/\)', r'\1', parse(marked).plain)


def _align(tokens, plain: str) -> list[tuple[int, int]]:
    """Character span of each G2P token in the plain text."""
    spans, cur = [], 0
    low = plain.lower()
    for t in tokens:
        txt = t.text.lower()
        i = low.find(txt, cur) if txt else -1
        if i < 0:
            spans.append((cur, cur))
            continue
        spans.append((i, i + len(txt)))
        cur = i + len(txt)
    return spans


def _overlap(a: tuple[int, int], s: Span) -> bool:
    return a[0] < s.end and s.start < a[1]


def _smooth(x: np.ndarray, ms: float) -> np.ndarray:
    n = max(3, int(RATE * ms / 1000) | 1)
    k = np.hanning(n)
    k /= k.sum()
    return np.convolve(np.pad(x, n // 2, mode='edge'), k, mode='valid')[: len(x)]


def _biquad(kind: str, hz: float, db: float, q: float):
    """RBJ audio-EQ-cookbook coefficients."""
    a = 10 ** (db / 40)
    w = 2 * np.pi * hz / RATE
    alpha = np.sin(w) / (2 * q)
    c = np.cos(w)
    if kind == 'peak':
        b = [1 + alpha * a, -2 * c, 1 - alpha * a]
        d = [1 + alpha / a, -2 * c, 1 - alpha / a]
    elif kind == 'low':  # low shelf
        sq = 2 * np.sqrt(a) * alpha
        b = [a * ((a + 1) - (a - 1) * c + sq), 2 * a * ((a - 1) - (a + 1) * c), a * ((a + 1) - (a - 1) * c - sq)]
        d = [(a + 1) + (a - 1) * c + sq, -2 * ((a - 1) + (a + 1) * c), (a + 1) + (a - 1) * c - sq]
    elif kind == 'high':  # high shelf
        sq = 2 * np.sqrt(a) * alpha
        b = [a * ((a + 1) + (a - 1) * c + sq), -2 * a * ((a - 1) + (a + 1) * c), a * ((a + 1) + (a - 1) * c - sq)]
        d = [(a + 1) - (a - 1) * c + sq, 2 * ((a - 1) - (a + 1) * c), (a + 1) - (a - 1) * c - sq]
    elif kind == 'hp':  # high-pass; db unused
        b = [(1 + c) / 2, -(1 + c), (1 + c) / 2]
        d = [1 + alpha, -2 * c, 1 - alpha]
    else:
        raise ValueError(kind)
    return np.array(b) / d[0], np.array(d) / d[0]


def place(audio: np.ndarray, eq) -> np.ndarray:
    """Tone shaping for where a voice 'sits' (chest warmth, forward bite, bright head voice)."""
    from scipy.signal import lfilter
    for kind, hz, db, q in eq:
        b, a = _biquad(kind, hz, db, q)
        audio = lfilter(b, a, audio)
    return np.asarray(audio, dtype=np.float32)


@dataclass
class Take:
    audio: np.ndarray
    syllables: int
    speaking_s: float
    speed: float


class Performer:
    def __init__(self, pipe):
        self.pipe = pipe
        self.model = pipe.model
        self.vocab = self.model.vocab
        self._rev = {n: s for s, n in self.vocab.items()}

    def _sym(self, i: int) -> str:
        return self._rev.get(i, '')

    def render(self, marked: str, v: Voice, seed: int | None = None, **over) -> Take:
        v = replace(v, **over)
        script = parse(marked)
        _, tokens = self.pipe.g2p(script.plain)
        tspans = _align(tokens, script.plain)
        space = self.vocab[' ']

        # one entry per speech symbol
        ids: list[int] = []
        dur: list[float] = []      # duration factor
        semi: list[float] = []     # pitch lift, semitones
        loud: list[float] = []     # loudness, dB
        wh: list[float] = []       # whisper amount 0..1
        beat_after: dict[int, float] = {}

        sentence_pos = self._sentences(tokens)
        for ti, (t, span) in enumerate(zip(tokens, tspans)):
            ps = t.phonemes or ''
            factor, lift, db, whisper = 1.0, 0.0, 0.0, v.breath
            emph = draw = False
            for s in script.spans:
                if s.kind == 'beat' or not _overlap(span, s):
                    continue
                if s.kind == 'rush':
                    factor *= 0.8
                elif s.kind == 'hold':
                    factor *= 1.22
                elif s.kind == 'emph':
                    emph = True
                    lift += v.emph_pitch
                    db += v.emph_loud
                elif s.kind == 'draw':
                    draw = True
                elif s.kind == 'up':
                    lift += 2.5
                elif s.kind == 'down':
                    lift -= 2.0
                    db += v.aside_loud
                elif s.kind == 'whisper':
                    whisper = 1.0
                    factor *= 1.08  # whispered words come out a little longer
                    db -= 3.0
            if v.drift and ti in sentence_pos:
                k, n = sentence_pos[ti]
                factor *= 1 + v.drift * (0.5 - k / max(1, n - 1))
            final = self._is_final(tokens, ti)
            last_sound = len(ps.rstrip(''.join(PUNCT))) - 1
            stressed = False
            for ci, ch in enumerate(ps):
                if ch in STRESS:
                    stressed = True
                f = factor
                if draw and ch in 'mnŋlɹsʃzʒfvθð' and not any(c in VOWELS for c in ps):
                    f *= 1.9  # a word with no vowel ("Hmm", "Shh") is drawn out on its consonants
                if ch in VOWELS:
                    if emph and stressed:
                        f *= v.emph_len
                    if draw:
                        f *= 1.7
                    if final and not any(c in VOWELS for c in ps[ci + 1:]):
                        f *= v.final
                    stressed = False
                if ci == last_sound and ch not in PUNCT and not final:
                    f *= v.bite
                if ch in ',;:—':
                    f *= v.comma * v.pause
                if ch in '.!?…':
                    f *= v.stop * v.pause
                if ch in self.vocab:
                    ids.append(self.vocab[ch]); dur.append(f); semi.append(lift); loud.append(db); wh.append(whisper)
            if t.whitespace:
                ids.append(space); dur.append(factor); semi.append(0.0); loud.append(db); wh.append(whisper)
            for s in script.spans:
                if s.kind == 'beat' and span[1] <= s.start and (ti + 1 >= len(tspans) or tspans[ti + 1][0] >= s.start):
                    if ids:
                        beat_after[len(ids) - 1] = max(beat_after.get(len(ids) - 1, 0), v.beats[int(s.pause) - 1] * v.pause)
        while ids and ids[-1] == space:
            for arr in (ids, dur, semi, loud, wh):
                arr.pop()

        pack = self.pipe.load_voice(v.voice)
        ref = pack[len(ids) - 1]
        if seed is not None:
            torch.manual_seed(seed)
        audio, frames, take_speed = self._forward(ids, ref, v, np.array(dur), np.array(semi) + v.pitch,
                                                  np.array(wh), np.array(loud))
        syl = sum(1 for i in ids if self._sym(i) in VOWELS)
        pause_frames = sum(fr for i, fr in zip(ids, frames[1:-1]) if self._sym(i) in PAUSE_SYMBOLS)
        speaking = (frames[1:-1].sum() - pause_frames) * FRAME / RATE
        # beats of silence between words
        cuts = sorted(beat_after.items())
        if cuts:
            ends = np.cumsum(frames)
            pieces, last = [], 0
            for pi, sec in cuts:
                at = min(int(ends[pi + 1] * FRAME), len(audio))
                pieces += [audio[last:at], np.zeros(int(sec * RATE), dtype=np.float32)]
                last = at
            pieces.append(audio[last:])
            audio = np.concatenate(pieces)
        if v.eq:
            audio = place(audio, v.eq)
        return Take(audio, syl, speaking, take_speed)

    @staticmethod
    def _sentences(tokens) -> dict[int, tuple[int, int]]:
        """token index -> (position among word tokens in its sentence, sentence word count)"""
        out, group = {}, []
        for i, t in enumerate(tokens):
            if t.phonemes and t.text not in PUNCT:
                group.append(i)
            if t.text in ('.', '!', '?') or i == len(tokens) - 1:
                for k, gi in enumerate(group):
                    out[gi] = (k, len(group))
                group = []
        return out

    @staticmethod
    def _is_final(tokens, ti) -> bool:
        nxt = tokens[ti + 1].text if ti + 1 < len(tokens) else '.'
        return nxt in ('.', '!', '?', '…', '...') and tokens[ti].text not in PUNCT

    @torch.no_grad()
    def _forward(self, ids, ref_s, v: Voice, dur_factor, semitones, whisper, loud_db):
        m = self.model
        input_ids = torch.LongTensor([[0, *ids, 0]]).to(m.device)
        ref_s = ref_s.to(m.device)
        n = input_ids.shape[-1]
        lengths = torch.full((1,), n, dtype=torch.long, device=m.device)
        mask = torch.zeros((1, n), dtype=torch.bool, device=m.device)
        bert_dur = m.bert(input_ids, attention_mask=(~mask).int())
        d_en = m.bert_encoder(bert_dur).transpose(-1, -2)
        s = ref_s[:, 128:]
        d = m.predictor.text_encoder(d_en, s, lengths, mask)
        x, _ = m.predictor.lstm(d)
        natural = torch.sigmoid(m.predictor.duration_proj(x)).sum(axis=-1).squeeze(0).cpu().numpy()
        shaped = natural * np.array([1.0, *dur_factor, 1.0])
        syms = [''] + [self._sym(i) for i in ids] + ['']
        # In fast speech vowels squeeze far more than consonants, and a consonant cut to a single
        # 25 ms frame can vanish ("plan" heard as "land"), so consonants never go below 80% of the
        # model's own length; the tempo is found with that floor in place.
        consonant = np.array([c != '' and c not in VOWELS and c not in PAUSE_SYMBOLS and c not in STRESS and c != ' ' for c in syms])
        floor = np.where(consonant, np.round(natural * 0.8), 1).clip(min=1)

        def frames_for(base: np.ndarray, sp: float) -> np.ndarray:
            return np.maximum(np.round(base / sp), floor).clip(min=1)
        speed = v.speed
        if v.rate:
            # The character's base tempo: the speed at which the model's own, undirected timing
            # gives the target syllables per second while speaking (after any resampling lift).
            # Direction (holds, emphasis, drawn words, lengthening) then bends time around that
            # tempo, as a director would. Whole frames are counted, as they will be rendered.
            syl = max(1, sum(1 for c in syms if c in VOWELS))
            speaking = np.array([c not in PAUSE_SYMBOLS for c in syms])
            speaking[0] = speaking[-1] = False
            want = v.rate / (2 ** (v.lift / 12))
            speed = 1.0
            for _ in range(6):
                got = syl / (frames_for(natural, speed)[speaking].sum() * FRAME / RATE)
                speed = float(np.clip(speed * want / got, 0.6, min(1.35, v.max_speed)))
        pred = torch.from_numpy(frames_for(shaped, speed).astype(np.int64)).to(m.device)
        idx = torch.repeat_interleave(torch.arange(n, device=m.device), pred)
        aln = torch.zeros((n, idx.shape[0]), device=m.device)
        aln[idx, torch.arange(idx.shape[0])] = 1
        aln = aln.unsqueeze(0)
        en = d.transpose(-1, -2) @ aln
        F0, N = m.predictor.F0Ntrain(en, s)
        frames = pred.cpu().numpy()

        def per_frame(vals: np.ndarray) -> np.ndarray:
            vals = np.asarray(vals, dtype=np.float64)
            edge = (vals[0], vals[-1]) if len(vals) else (0.0, 0.0)
            return np.repeat(np.array([edge[0], *vals, edge[1]]), frames)

        # pitch: widen or narrow the melody around the speaker's own centre, then local lifts
        f0 = F0.squeeze(0).cpu().numpy().astype(np.float64)
        voiced = f0 > 60
        if voiced.any():
            centre = np.median(np.log(f0[voiced]))
            lf = np.log(np.where(voiced, f0, np.exp(centre)))
            # An animated melody mostly climbs higher; its low notes move far less. Widening
            # both ways evenly would push a voice's lows into a creak, so troughs get about a
            # third of the widening, and no note goes more than a semitone under the voice's
            # own low (its 5th percentile on this line).
            dev = lf - centre
            lf = centre + np.where(dev > 0, v.range * dev, (1 + (v.range - 1) * 0.35) * dev)
            lifts = np.repeat(per_frame(semitones), 2)[: len(f0)]  # F0 runs at twice the frame rate
            k = np.hanning(15); k /= k.sum()
            lifts = np.convolve(np.pad(lifts, 7, mode='edge'), k, mode='valid')[: len(f0)]
            lf = lf + lifts * np.log(2) / 12
            floor = np.log(np.percentile(f0[voiced], 5)) - np.log(2) / 12
            f0 = np.where(voiced, np.exp(np.maximum(lf, floor)), f0)
        F0v = torch.tensor(f0, dtype=F0.dtype, device=m.device).unsqueeze(0)
        t_en = m.text_encoder(input_ids, lengths, mask)
        asr = t_en @ aln
        audio = m.decoder(asr, F0v, N, ref_s[:, :128]).squeeze().cpu().numpy().astype(np.float32)
        # whisper: the same words with no pitch in the source, mixed in where asked
        w = np.repeat(per_frame(whisper), FRAME)[: len(audio)]
        if w.max() > 0:
            breathy = m.decoder(asr, torch.zeros_like(F0v), N, ref_s[:, :128]).squeeze().cpu().numpy().astype(np.float32)
            w = _smooth(w, 30)
            audio = (1 - w) * audio + w * breathy[: len(audio)]
        # loudness: operative words up, asides down, smoothly
        g = np.repeat(per_frame(loud_db), FRAME)[: len(audio)]
        if np.any(g):
            audio = audio * (10 ** (_smooth(g, 40) / 20))
        return audio.astype(np.float32), frames, speed


def seed_for(key: str) -> int:
    """Same line, same take: the decoder's noise is seeded from the line itself."""
    return zlib.crc32(key.encode('utf-8'))
