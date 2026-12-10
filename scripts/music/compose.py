"""
Numberwood main theme: "Lanterns in the Hollow" (original composition).

A moonlit waltz in D minor: a little spooky (pizzicato "tiptoe" bass, ticking
woodblocks, a gliding choir, bassoon mischief) but warm and moving (celesta
and strings lift into F major in the middle). Written as MIDI here, then
rendered offline with FluidSynth and the FluidR3 GM soundfont (MIT licence)
by render.sh. The game ships only the rendered audio file.

Run: python3 scripts/music/compose.py out.mid
"""
import random
import sys

import mido

BPM = 108
TPB = 480  # ticks per beat
BAR = 3 * TPB
rng = random.Random(7)

NOTE = {'C': 0, 'D': 2, 'E': 4, 'F': 5, 'G': 7, 'A': 9, 'B': 11}


def n(name: str) -> int:
    """'C#5' -> MIDI number."""
    pitch = NOTE[name[0]]
    rest = name[1:]
    while rest and rest[0] in '#b':
        pitch += 1 if rest[0] == '#' else -1
        rest = rest[1:]
    return pitch + 12 * (int(rest) + 1)


# chord name -> (bass root, chord tones for voicing) as pitch classes
CHORDS = {
    'Dm': ('D', ['D', 'F', 'A']), 'Dm/C': ('C', ['D', 'F', 'A']), 'Bb': ('Bb', ['Bb', 'D', 'F']),
    'A7': ('A', ['A', 'C#', 'E', 'G']), 'A': ('A', ['A', 'C#', 'E']), 'Gm': ('G', ['G', 'Bb', 'D']),
    'F': ('F', ['F', 'A', 'C']), 'C': ('C', ['C', 'E', 'G']), 'F/A': ('A', ['F', 'A', 'C']),
    'Bbmaj7': ('Bb', ['Bb', 'D', 'F', 'A']), 'Am': ('A', ['A', 'C', 'E']), 'Asus': ('A', ['A', 'D', 'E']),
    'Gm/Bb': ('Bb', ['G', 'Bb', 'D']), 'E7b9': ('E', ['E', 'G#', 'D', 'F']), 'D7': ('D', ['D', 'F#', 'A', 'C']),
    'Dm/A': ('A', ['D', 'F', 'A']), 'C7': ('C', ['C', 'E', 'G', 'Bb']), 'Eb': ('Eb', ['Eb', 'G', 'Bb']),
}

# ---- harmony, one chord per bar -------------------------------------------
INTRO = ['Dm', 'Dm', 'Bb', 'A7', 'Dm', 'Dm', 'Gm/Bb', 'A7']
A = ['Dm', 'Dm/C', 'Bb', 'A7', 'Dm', 'Dm/C', 'Bb', 'A7',
     'Gm', 'Dm', 'Gm', 'Dm', 'Bb', 'A7', 'Dm', 'A7']
B = ['F', 'C', 'Dm', 'A', 'Bb', 'F/A', 'Gm', 'C7',
     'F', 'C', 'Dm', 'Bb', 'Gm', 'A7', 'Dm', 'A7']
BRIDGE = ['Bbmaj7', 'Am', 'Gm', 'Asus', 'Bbmaj7', 'Am', 'Eb', 'A7',
          'Dm', 'Dm/C', 'Bb', 'Am', 'Gm', 'E7b9', 'Asus', 'A7']
OUTRO = ['Dm', 'Dm/C', 'Bb', 'A7', 'Dm', 'Bb', 'Asus', 'A7']

SECTIONS = [('intro', INTRO), ('A1', A), ('B1', B), ('A2', A), ('bridge', BRIDGE), ('B2', B), ('outro', OUTRO)]

# ---- melodies (pitch or None for rest, beats) ------------------------------
MEL_A = [
    [('A4', 1), ('D5', 1), ('F5', 1)], [('E5', 1.5), ('D5', .5), ('C5', 1)], [('D5', 2), ('A4', 1)], [('G4', 1), ('F4', 1), ('E4', 1)],
    [('A4', 1), ('D5', 1), ('F5', 1)], [('A5', 1.5), ('G5', .5), ('F5', 1)], [('G5', 1), ('F5', 1), ('D5', 1)], [('E5', 2), ('C#5', 1)],
    [('Bb4', 1), ('D5', 1), ('G5', 1)], [('F5', 1.5), ('E5', .5), ('D5', 1)], [('Bb4', 1), ('D5', 1), ('G5', 1)], [('A5', 2), ('F5', 1)],
    [('G5', 1), ('F5', 1), ('E5', 1)], [('F5', 1), ('E5', 1), ('C#5', 1)], [('D5', 2), ('A4', 1)], [(None, 1), ('E4', .5), ('F4', .5), ('G4', 1)],
]
MEL_B = [
    [('C5', 2), ('F5', 1)], [('E5', 1.5), ('D5', .5), ('C5', 1)], [('D5', 1), ('F5', 1), ('A5', 1)], [('C#5', 2), ('E5', 1)],
    [('D5', 1.5), ('F5', .5), ('Bb5', 1)], [('A5', 2), ('F5', 1)], [('G5', 1), ('Bb5', 1), ('D6', 1)], [('C6', 2), ('Bb5', 1)],
    [('A5', 2), ('C6', 1)], [('G5', 1.5), ('F5', .5), ('E5', 1)], [('F5', 1), ('A5', 1), ('D6', 1)], [('D6', 1.5), ('C6', .5), ('Bb5', 1)],
    [('Bb5', 1), ('A5', 1), ('G5', 1)], [('A5', 1), ('G5', 1), ('E5', 1)], [('D5', 3)], [(None, 1), ('C#5', 1), ('E5', 1)],
]
MEL_BRIDGE = [  # slow, floating, high flute
    [('F5', 3)], [('E5', 3)], [('D5', 2), ('Bb4', 1)], [('A4', 3)],
    [('F5', 2), ('A5', 1)], [('G5', 2), ('E5', 1)], [('G5', 2), ('Bb5', 1)], [('A5', 3)],
    [('A5', 1), ('D6', 1), ('A5', 1)], [('F5', 1), ('E5', 1), ('D5', 1)], [('F5', 2), ('D5', 1)], [('E5', 3)],
    [('D5', 1), ('Bb4', 1), ('G4', 1)], [('G#4', 2), ('B4', 1)], [('A4', 3)], [('A4', 2), (None, 1)],
]
# bassoon answer phrases in A (the "mischief" voice), placed in bars 4, 8, 12, 16
BASSOON_FILLS = {
    3: [('A2', .5), ('Bb2', .5), ('C#3', .5), ('E3', .5), ('G3', 1)],
    7: [('E3', .5), ('D3', .5), ('C#3', .5), ('A2', .5), ('C#3', 1)],
    11: [('D3', .5), ('E3', .5), ('F3', .5), ('G3', .5), ('A3', 1)],
    15: [('A2', 1), ('C#3', 1), ('E3', 1)],
}

# GM programs and channels
CH = {
    'celesta': (0, 8), 'pizz': (1, 45), 'harp': (2, 46), 'strings': (3, 48), 'choir': (4, 52),
    'bassoon': (5, 70), 'flute': (6, 73), 'clarinet': (7, 71), 'glock': (8, 9), 'drums': (9, 0),
    'cello': (10, 42), 'timp': (11, 47), 'horn': (12, 60),
}
VOLUME = {'celesta': 92, 'pizz': 100, 'harp': 82, 'strings': 70, 'choir': 64, 'bassoon': 96, 'flute': 88,
          'clarinet': 84, 'glock': 62, 'cello': 82, 'timp': 80, 'horn': 66}
PAN = {'celesta': 54, 'pizz': 46, 'harp': 30, 'strings': 64, 'choir': 64, 'bassoon': 78, 'flute': 70,
       'clarinet': 50, 'glock': 84, 'cello': 40, 'timp': 64, 'horn': 36}

events: list[tuple[int, int, mido.Message]] = []  # (tick, order, msg); order puts note_off before note_on


def add(tick: int, msg: mido.Message, order: int = 1) -> None:
    events.append((max(0, int(tick)), order, msg))


def note(inst: str, tick: float, pitch: int, beats: float, vel: int, legato: float = 0.92) -> None:
    ch = CH[inst][0]
    jitter = rng.randint(-6, 6) if inst not in ('drums', 'timp') else 0
    v = max(1, min(127, vel + rng.randint(-5, 5)))
    start = int(tick) + jitter
    add(start, mido.Message('note_on', channel=ch, note=pitch, velocity=v))
    add(start + int(beats * TPB * legato), mido.Message('note_off', channel=ch, note=pitch, velocity=0), 0)


def cc(inst: str, tick: float, control: int, value: int) -> None:
    add(int(tick), mido.Message('control_change', channel=CH[inst][0], control=control, value=max(0, min(127, int(value)))), 2)


def swell(inst: str, start: float, bars: float, lo: int, hi: int, down: bool = False) -> None:
    """Expression (CC11) ramp, one step per eighth."""
    steps = int(bars * 6)
    for i in range(steps + 1):
        f = i / steps
        if down:
            f = 1 - f
        cc(inst, start + i * TPB / 2, 11, lo + (hi - lo) * f)


def melody(inst: str, start: float, bars: list, vel: int, octave: int = 0, legato: float = 0.92) -> None:
    t = start
    for bar in bars:
        for p, d in bar:
            if p is not None:
                note(inst, t, n(p) + 12 * octave, d, vel + (6 if d >= 1.5 else 0), legato)
            t += d * TPB


def pcs(names: list[str]) -> list[int]:
    return [n(x + '4') % 12 for x in names]


def voicing(chord: str, low: int, high: int) -> list[int]:
    tones = pcs(CHORDS[chord][1])
    return [m for m in range(low, high + 1) if m % 12 in tones]


def bass_pitch(chord: str, octave: int = 2) -> int:
    root = CHORDS[chord][0]
    m = n(root + str(octave))
    return m if m >= n('A1') else m + 12


def waltz(start: float, chords: list[str], vel: int, harp_arps: bool, strings: bool, timp: bool) -> None:
    for i, ch in enumerate(chords):
        t = start + i * BAR
        note('pizz', t, bass_pitch(ch), 1, vel + 8)
        if i % 2 == 1:
            note('cello', t, bass_pitch(ch, 2), 3, vel - 18, 0.98)
        up = voicing(ch, n('F3'), n('D4'))[-3:]
        for b in (1, 2):
            for m in up:
                note('pizz', t + b * TPB, m, .5, vel - 16)
        if harp_arps:
            arp = voicing(ch, n('D4'), n('A5'))
            seq = (arp[:4] + arp[4:6])[:6] if len(arp) >= 6 else (arp + arp[::-1])[:6]
            for k, m in enumerate(seq):
                note('harp', t + k * TPB / 2, m, 1.2, vel - 14, 1.6)
        if strings:
            for m in voicing(ch, n('A3'), n('F4')):
                note('strings', t, m, 3, vel - 22, 1.0)
        if timp and i % 4 == 3:
            note('timp', t + 2 * TPB, bass_pitch(ch, 2), 1, vel - 10)


def ticks(start: float, bars: int, vel: int) -> None:
    """Clock-like woodblocks: tick on 1, tock on 3, a soft shaker on the off-beats."""
    for i in range(bars):
        t = start + i * BAR
        note('drums', t, 76, .5, vel)
        note('drums', t + 2 * TPB, 77, .5, vel - 12)
        for b in (0.5, 1.5, 2.5):
            note('drums', t + b * TPB, 70, .25, vel - 34)


def choir_glide(t: float, frm: str, to: str, beats: float, vel: int) -> None:
    """A ghostly 'oooh' that slides (pitch bend ±2 semitones range)."""
    ch = CH['choir'][0]
    span = n(to) - n(frm)
    note('choir', t, n(frm), beats, vel, 1.0)
    steps = 24
    for i in range(steps + 1):
        f = i / steps
        bend = int(8191 * max(-1, min(1, span * f / 2)))
        add(int(t + f * beats * TPB * 0.8), mido.Message('pitchwheel', channel=ch, pitch=bend), 2)
    add(int(t + beats * TPB + 10), mido.Message('pitchwheel', channel=ch, pitch=0), 2)


def compose() -> tuple[mido.MidiFile, int]:
    mid = mido.MidiFile(ticks_per_beat=TPB)
    for inst, (ch, prog) in CH.items():
        if inst == 'drums':
            continue
        add(0, mido.Message('program_change', channel=ch, program=prog), 0)
        cc(inst, 0, 7, VOLUME[inst])
        cc(inst, 0, 10, PAN[inst])
        cc(inst, 0, 91, 72)  # reverb send
        cc(inst, 0, 11, 110)
        add(0, mido.Message('control_change', channel=ch, control=101, value=0), 0)  # pitch bend range = 2
        add(0, mido.Message('control_change', channel=ch, control=100, value=0), 0)
        add(0, mido.Message('control_change', channel=ch, control=6, value=2), 0)
    cc('drums', 0, 7, 70)
    cc('drums', 0, 91, 50)

    t = 0
    for name, chords in SECTIONS:
        bars = len(chords)
        if name == 'intro':
            # music box alone over ticking, then the tiptoe bass sneaks in
            ticks(t, bars, 58)
            for i, ch in enumerate(chords):
                arp = voicing(ch, n('A4'), n('F6'))
                for k in range(6):
                    m = arp[(k * 2 + i) % len(arp)]
                    note('celesta', t + i * BAR + k * TPB / 2, m, .8, 62 + (8 if k == 0 else 0), 1.4)
            swell('strings', t, bars, 30, 96)
            for i, ch in enumerate(chords):
                for m in voicing(ch, n('D4'), n('A4')):
                    note('strings', t + i * BAR, m, 3, 46, 1.0)
            for i, ch in enumerate(chords[4:], start=4):
                note('pizz', t + i * BAR, bass_pitch(ch), 1, 92)
            choir_glide(t + 4 * BAR, 'A4', 'D5', 5, 54)
        elif name in ('A1', 'A2'):
            fuller = name == 'A2'
            waltz(t, chords, 86 if fuller else 78, harp_arps=fuller, strings=fuller, timp=fuller)
            ticks(t, bars, 46 if fuller else 54)
            lead = 'clarinet' if fuller else 'bassoon'
            melody(lead, t, MEL_A, 92 if fuller else 96, octave=0 if fuller else -1, legato=0.85)
            melody('celesta', t, MEL_A, 64 if fuller else 50, octave=1, legato=0.6)
            if fuller:
                for bar, fill in BASSOON_FILLS.items():
                    melody('bassoon', t + bar * BAR, [fill], 92, legato=0.8)
                swell('strings', t, 8, 70, 110)
                swell('strings', t + 8 * BAR, 8, 110, 70, down=True)
            else:
                for bar, fill in BASSOON_FILLS.items():
                    melody('pizz', t + bar * BAR, [[(p, d) for p, d in fill]], 80, octave=1, legato=0.5)
            choir_glide(t + 11 * BAR, 'D5', 'A4', 4, 50)
        elif name in ('B1', 'B2'):
            big = name == 'B2'
            waltz(t, chords, 90 if big else 84, harp_arps=True, strings=True, timp=big)
            melody('strings', t, MEL_B, 98 if big else 90, octave=1 if big else 0, legato=1.0)
            melody('celesta', t, MEL_B, 70, octave=1, legato=0.7)
            swell('strings', t, 4, 80, 118)
            if big:
                melody('horn', t, MEL_B, 74, octave=-1, legato=1.0)
                for i, ch in enumerate(chords):
                    for m in voicing(ch, n('A4'), n('E5'))[:3]:
                        note('choir', t + i * BAR, m, 3, 56, 1.0)
            for i in range(0, bars, 2):  # glock sparkles
                note('glock', t + i * BAR + 2.5 * TPB, n(MEL_B[i][0][0] or 'D5') + 12, .5, 70)
        elif name == 'bridge':
            # mysterious hush: harp, choir pad, flute, tick only
            for i, ch in enumerate(chords):
                bt = t + i * BAR
                note('cello', bt, bass_pitch(ch, 2), 3, 66, 1.0)
                arp = voicing(ch, n('D4'), n('D6'))
                for k in range(6):
                    note('harp', bt + k * TPB / 2, arp[(k * 3 + i) % len(arp)], 1.5, 62, 1.6)
                for m in voicing(ch, n('F4'), n('D5'))[:3]:
                    note('choir', bt, m, 3, 48, 1.0)
            swell('choir', t, 8, 40, 100)
            swell('choir', t + 8 * BAR, 8, 100, 60, down=True)
            melody('flute', t, MEL_BRIDGE, 84, legato=0.98)
            ticks(t + 8 * BAR, 8, 44)
            note('timp', t + 15 * BAR, n('A2'), 3, 84)  # roll-ish
            for k in range(12):
                note('timp', t + 15 * BAR + k * TPB / 4, n('A2'), .25, 46 + k * 3)
        elif name == 'outro':
            waltz(t, chords, 74, harp_arps=False, strings=True, timp=False)
            melody('bassoon', t, MEL_A[:4], 88, octave=-1, legato=0.85)
            melody('celesta', t + 4 * BAR, [MEL_A[0], MEL_A[1], [('D5', 3)], [(None, 3)]], 60, octave=1, legato=0.7)
            ticks(t, bars, 50)
            swell('strings', t, bars, 100, 40, down=True)
            choir_glide(t + 6 * BAR, 'E5', 'A4', 5, 46)
        t += bars * BAR

    total = t
    track = mido.MidiTrack()
    track.append(mido.MetaMessage('set_tempo', tempo=mido.bpm2tempo(BPM), time=0))
    track.append(mido.MetaMessage('time_signature', numerator=3, denominator=4, time=0))
    last = 0
    for tick, _, msg in sorted(events, key=lambda e: (e[0], e[1])):
        track.append(msg.copy(time=tick - last))
        last = tick
    track.append(mido.MetaMessage('end_of_track', time=max(0, total - last)))
    mid.tracks.append(track)
    return mid, total


if __name__ == '__main__':
    mid, total = compose()
    mid.save(sys.argv[1] if len(sys.argv) > 1 else 'theme.mid')
    seconds = total / TPB * 60 / BPM
    print(f'{total // BAR} bars, loop length {seconds:.3f} s')
