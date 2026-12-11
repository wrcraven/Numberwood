"""
Performance layer for recorded voices: Kokoro decides how a sentence sounds by
predicting a length for every speech sound and a pitch curve; this module lets
a direction script change both before the audio is made, the way a voice
director shapes a read. Used by record.py; see direction.py for the scripts.

Direction markup (stripped before the words are spoken):
  *word*     operative word: longer stressed vowel, raised pitch, a touch louder
  ~word~     drawn-out word (a thinking "Hmm", a hushed "Shh", an imitated sound)
  ^word      pitch lifts on this word (surprise, delight, a real question)
  _word      pitch drops on this word (an aside, a dry joke, a calm landing)
  /  //  /// a beat of silence: short, medium, long (lengths set per character)
  {> ... }   rush these words (an idea running away with the speaker)
  {< ... }   hold these words back (careful, deliberate, important)
"""
from __future__ import annotations

import re
from dataclasses import dataclass, field

import numpy as np
import torch

RATE = 24000
FRAME = 600  # samples per predicted duration unit
VOWELS = set('AIOWYaeiouæɑɒɔəɛɜɪʊʌᵊ')
STRESS = 'ˈˌ'
PUNCT = set(';:,.!?—…"“”')


@dataclass
class Voice:
    """How a character speaks when nothing else is asked for."""
    voice: str
    speed: float = 1.0           # overall tempo (Kokoro's own speed)
    lift: float = 0.0            # semitones, by resampling: changes body size (formants) and pitch together
    pitch: float = 0.0           # semitones, pitch only
    range: float = 1.0           # pitch range: >1 more animated melody, <1 flatter, calmer
    gain: float = 1.0
    beats: tuple[float, float, float] = (0.16, 0.34, 0.6)  # seconds for / // ///
    comma: float = 1.0           # pause length at commas (x model's own)
    stop: float = 1.0            # pause length at . ! ? (x model's own)
    final: float = 1.12          # phrase-final lengthening of the last syllable before . ! ?
    emph_len: float = 1.35       # stressed-vowel length on *operative* words
    emph_pitch: float = 1.5      # semitones raised on *operative* words
    drift: float = 0.0           # >0: each sentence starts unhurried and speeds up toward its end (excited thinking aloud)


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


_TOKEN = re.compile(r"\{[<>]|\}|\*[^*]+\*|~[^~]+~|\^[\w'-]+|_[\w'-]+|/{1,3}")


def parse(marked: str) -> Script:
    """Strip the markup, remembering which characters of the plain text each mark covers."""
    out: list[str] = []
    spans: list[Span] = []
    stack: list[tuple[str, int]] = []
    pos = 0
    for m in _TOKEN.finditer(marked):
        out.append(marked[pos:m.start()])
        here = len(''.join(out))
        tok = m.group()
        if tok in ('{<', '{>'):
            stack.append(('hold' if tok == '{<' else 'rush', here))
        elif tok == '}':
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
    plain = re.sub(r'\s+', ' ', ''.join(out)).strip()
    # collapse moved offsets: recompute against the whitespace-normalised text
    raw = ''.join(out)
    lead = len(raw) - len(raw.lstrip())
    def fix(i: int) -> int:
        return len(re.sub(r'\s+', ' ', raw[:i]).lstrip()) if i > lead else 0
    for s in spans:
        s.start, s.end = fix(s.start), fix(s.end)
    if stack:
        raise ValueError(f'unclosed tempo span in: {marked}')
    return Script(plain, spans)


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


class Performer:
    def __init__(self, pipe):
        self.pipe = pipe
        self.model = pipe.model
        self.vocab = self.model.vocab

    def render(self, marked: str, v: Voice, **over) -> np.ndarray:
        v = Voice(**{**v.__dict__, **over})
        script = parse(marked)
        _, tokens = self.pipe.g2p(script.plain)
        tspans = _align(tokens, script.plain)

        # one entry per phoneme symbol: (symbol, duration factor, pitch semitones, token index)
        ids: list[int] = []
        dur: list[float] = []
        semi: list[float] = []
        tok_of: list[int] = []
        beat_after: dict[int, float] = {}  # phoneme index -> seconds of silence after it

        sentence_tokens = self._sentences(tokens)
        for ti, (t, span) in enumerate(zip(tokens, tspans)):
            ps = (t.phonemes or '')
            factor, lift = 1.0, 0.0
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
                elif s.kind == 'draw':
                    draw = True
                elif s.kind == 'up':
                    lift += 2.5
                elif s.kind == 'down':
                    lift -= 2.0
            # accelerating delivery inside a sentence
            if v.drift and ti in sentence_tokens:
                k, n = sentence_tokens[ti]
                factor *= 1 + v.drift * (0.5 - k / max(1, n - 1))
            final = self._is_final(tokens, ti)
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
                    if final and self._last_vowel(ps, ci):
                        f *= v.final
                    stressed = False
                if ch in ',;:—':
                    f *= v.comma
                if ch in '.!?…':
                    f *= v.stop
                if ch in self.vocab:
                    ids.append(self.vocab[ch]); dur.append(f); semi.append(lift); tok_of.append(ti)
            if t.whitespace:
                ids.append(self.vocab[' ']); dur.append(factor); semi.append(0.0); tok_of.append(ti)
            for s in script.spans:
                if s.kind == 'beat' and span[1] <= s.start and (ti + 1 >= len(tspans) or tspans[ti + 1][0] >= s.start):
                    if span[1] > 0 and ids:
                        beat_after[len(ids) - 1] = max(beat_after.get(len(ids) - 1, 0), v.beats[int(s.pause) - 1])
        # strip a trailing space
        while ids and ids[-1] == self.vocab[' ']:
            ids.pop(); dur.pop(); semi.pop(); tok_of.pop()

        pack = self.pipe.load_voice(v.voice)
        ref = pack[len(ids) - 1]
        audio, frames = self._forward(ids, ref, v.speed, np.array(dur), np.array(semi) + v.pitch, v.range)
        # beats of silence, placed between words
        cuts = sorted(beat_after.items())
        if cuts:
            ends = np.cumsum(frames)  # frame index where phoneme i ends (BOS counted)
            pieces, last = [], 0
            for pi, sec in cuts:
                at = int(ends[pi + 1] * FRAME)  # +1 for BOS
                at = min(at, len(audio))
                pieces += [audio[last:at], np.zeros(int(sec * RATE), dtype=np.float32)]
                last = at
            pieces.append(audio[last:])
            audio = np.concatenate(pieces)
        return audio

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

    @staticmethod
    def _last_vowel(ps: str, ci: int) -> bool:
        return not any(c in VOWELS for c in ps[ci + 1:])

    @torch.no_grad()
    def _forward(self, ids, ref_s, speed, dur_factor, semitones, prange):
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
        duration = torch.sigmoid(m.predictor.duration_proj(x)).sum(axis=-1) / speed
        scale = torch.tensor([1.0, *dur_factor, 1.0], dtype=duration.dtype, device=m.device)
        pred = torch.round(duration * scale).clamp(min=1).long().squeeze()
        idx = torch.repeat_interleave(torch.arange(n, device=m.device), pred)
        aln = torch.zeros((n, idx.shape[0]), device=m.device)
        aln[idx, torch.arange(idx.shape[0])] = 1
        aln = aln.unsqueeze(0)
        en = d.transpose(-1, -2) @ aln
        F0, N = m.predictor.F0Ntrain(en, s)
        # pitch: widen or narrow the melody around the speaker's own centre, then local lifts
        f0 = F0.squeeze(0).cpu().numpy().astype(np.float64)
        voiced = f0 > 60
        if voiced.any():
            centre = np.median(np.log(f0[voiced]))
            lf = np.log(np.where(voiced, f0, np.exp(centre)))
            lf = centre + prange * (lf - centre)
            per_frame = np.repeat(np.array([0.0, *semitones, 0.0]), pred.cpu().numpy())
            per_frame = np.repeat(per_frame, len(f0) // len(per_frame) + 1)[: len(f0)]
            # smooth the lifts so pitch glides instead of stepping (about 60 ms)
            k = np.hanning(15); k /= k.sum()
            per_frame = np.convolve(per_frame, k, mode='same')
            lf = lf + per_frame * np.log(2) / 12
            f0 = np.where(voiced, np.exp(lf), f0)
        F0 = torch.tensor(f0, dtype=F0.dtype, device=m.device).unsqueeze(0)
        t_en = m.text_encoder(input_ids, lengths, mask)
        asr = t_en @ aln
        audio = m.decoder(asr, F0, N, ref_s[:, :128]).squeeze().cpu().numpy().astype(np.float32)
        return audio, pred.cpu().numpy()
