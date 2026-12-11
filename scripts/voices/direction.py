"""
Voice direction: who each character is, how that shows in the way they talk,
and a marked-up read for every line (markup is explained in perform.py).

Each character is built with the voice actor's tools (pitch, pace, pause,
placement, texture, attitude) from who they are: what they want, what they
fear, their comic rhythm. Research behind the numbers (D45, D46):
- Pace: kindergarten and second-grade children understood sentences better at
  2.6-3.4 syllables a second than at 4.7-6.3 (1973 comprehension study); typical
  6-10 year olds were not helped by 25% slower speech, so older children get a
  more natural pace. Adults talking to children usually run too fast.
- Clear speech (talking to be understood): slower, more and longer pauses,
  higher and more varied pitch, more energy at 1-3 kHz, stronger loud/soft
  contrast between syllables, longer vowels.
- Stress: listeners hear an operative word from pitch first, then length, then
  loudness; all three are raised together here.
- A phrase ending is heard from final-syllable lengthening plus the pause.
- Size: a smaller body has a shorter vocal tract, so higher resonances (not only
  higher pitch); this is what makes the field mouse sound small.
- Whisper has no pitch at all, longer sounds and less energy.
- Comic timing: a beat before the turn; a dry, falling delivery for an aside.
- Two characters can share a slow pace yet differ: one draws words out, the
  other bites them off with silence between (the guide vs the mouse).
"""
from perform import Voice

CAST = {
    # THE GUIDE (narrator). Wants the child to get there by their own thinking;
    # never gives answers away, never sounds disappointed. Attitude: a patient
    # grown-up sitting beside you. Pitch: mid, warm, a little more melody than
    # everyday talk. Pace: by the child's grade (GUIDE_PACE), words drawn out
    # rather than chopped. Pause: room to think after every idea, and before a
    # result. Placement: chest warmth plus clear presence (clear-speech energy
    # at 1-3 kHz). Texture: full, never breathy. She is never sped up past about her own
    # natural reading pace: a number-heavy line that reads slowly stays slow.
    'narrator': Voice('af_heart', rate=3.7, max_speed=1.1, range=1.18, comma=1.3, stop=1.5, final=1.15,
                      emph_len=1.28, emph_pitch=1.4, emph_loud=2.0, aside_loud=-1.0, beats=(0.18, 0.38, 0.65),
                      eq=(('low', 220, 1.0, 0.7), ('peak', 2500, 2.0, 0.9))),
    # THE INVENTOR (beaver). Wants to be useful with a machine of his own;
    # privately fears his inventions are pointless, so he jokes first. Builds
    # before he understands; failures are discoveries. Attitude: delighted.
    # Pitch: low-mid, the widest melody of the three. Pace: fast, and his
    # sentences speed up as an idea runs away with him (drift); short pauses,
    # because he doesn't wait for anyone, except the beat before a dry joke.
    # Placement: forward, in the mask. Growth: "slow is a kind of fast" is said
    # slower and sincerely. Instructions slow down so a child can follow them.
    'npc_inventor': Voice('am_puck', rate=4.9, lift=-0.5, range=1.3, comma=0.75, stop=0.95, final=1.06,
                          emph_len=1.42, emph_pitch=2.4, emph_loud=2.5, aside_loud=-2.5, drift=0.22,
                          beats=(0.14, 0.32, 0.55), eq=(('low', 160, 1.0, 0.7), ('peak', 1300, 2.0, 1.2))),
    # THE FIELD MOUSE. Wants to find out what everything is and write it down;
    # impatient with half answers; reaches confident, wrong conclusions with
    # total seriousness. Attitude: breathless curiosity. Pitch: high, lively
    # melody. Size: small, so resonances lifted too. Pace: quick little bursts
    # with words bitten off and silences between (stops to listen), but slow
    # and careful when dictating to her notebook. Placement: bright head voice.
    # Texture: hushes to a whisper when she is listening for something.
    'npc_field_mouse': Voice('af_bella', rate=4.6, lift=2.0, pitch=0.8, range=1.45, comma=0.9, stop=1.15,
                             final=1.04, emph_len=1.35, emph_pitch=2.4, emph_loud=2.0, bite=0.88, gain=0.95,
                             beats=(0.16, 0.36, 0.62),
                             eq=(('hp', 140, 0, 0.7), ('low', 300, -2.0, 0.7), ('peak', 4200, 2.0, 1.0))),
}

# The guide's pace (syllables a second while speaking) and pause length, by the
# grade of the question a line belongs to. None: lines every child hears.
GUIDE_PACE: dict[int | None, tuple[float, float]] = {
    None: (3.7, 1.0),
    0: (3.5, 1.1),
    1: (3.6, 1.05),
    2: (3.8, 1.0),
    3: (3.9, 0.95),
    4: (4.05, 0.9),
    5: (4.2, 0.85),
    6: (4.3, 0.85),
}

# Instructions from a fast talker are slowed so a young child can follow them.
INSTRUCTION = {'rate': 4.4, 'drift': 0.0}

# A word can be given exact sounds, [thrum](/θɹˈʌm/), when the default stress makes it unclear.
# Per-line reads. Key: (speaker, text exactly as the game says it). Value: the
# marked read, or (marked read, {voice overrides}). Lines not listed get an
# automatic read for their speaker (see auto_direct), so new lines still sound right.
THRUM = '[thrum](/θɹˈʌm/)'
LINES: dict[tuple[str, str], str | tuple[str, dict]] = {
    # ---- the inventor ------------------------------------------------------
    ('npc_inventor', 'Oh! A new neighbor, and you have already looked at my crossing.'):
        '^Oh! / A *new* neighbor, {> and you have already looked at} my *crossing*.',
    ('npc_inventor', 'Two rows of six planks, gone in the spring flood. I like to say it saves on maintenance.'):
        'Two rows of six planks, / _gone / in the spring flood. // I like to say // _it _saves _on _maintenance.',
    ('npc_inventor', "My plank-launcher would fling them across, but it keeps flinging them into the stream. Let's plan it properly instead."):
        "My *plank-launcher* {> would fling them across, but it keeps flinging them} / into the *stream*. // _Let's plan it *properly* instead.",
    ('npc_inventor', 'Oh! A new neighbor. Perfect timing, I need a fresh pair of eyes.'):
        '^Oh! / A *new* neighbor. / *Perfect* timing, {> I need a fresh pair of} *eyes*.',
    ('npc_inventor', 'The crossing lost its deck in the spring flood. I like to say it saves on maintenance.'):
        'The crossing lost its *deck* in the spring flood. // I like to say // _it _saves _on _maintenance.',
    ('npc_inventor', 'Could you look at the gap and tell me what is missing? I would look myself, but I am busy building a plank-launcher.'):
        'Could you look at the *gap*, and tell me what is ^missing? / I would look myself, {> but I am busy building a} ^plank-launcher.',
    ('npc_inventor', 'The crossing is just up the path, by the stream. Count what is missing while I keep launching. Carefully!'):
        ('The crossing is just up the path, by the stream. / *Count* what is missing, {> while I keep launching.} // _Carefully!', INSTRUCTION),
    ('npc_inventor', 'Two rows of six? Hmm. My launcher would have thrown all of them into the stream.'):
        'Two rows of ^six? / ~Hmm~. // My launcher would have *thrown* {> all of them into the} *stream*.',
    ('npc_inventor', "Let's do this the slow way, with a plan. Slow is a kind of fast if you only do it once."):
        ("Let's do this the *slow* way, / with a *plan*. // *Slow* / is a kind of *fast*, / if you only do it *once*.", {'rate': 4.2, 'drift': 0.0}),
    ('npc_inventor', "I drew the outline of the new deck right over the gap. Before we cut any wood, let's work out the plan together."):
        ("I drew the *outline* of the new deck, right over the gap. / Before we cut *any* wood, / let's work out the plan *together*.", INSTRUCTION),
    ('npc_inventor', 'Plan done, planks stacked. Now the fun part: putting them in, one at a time, no launching.'):
        # ticking off a checklist, proud of himself, then the excitement breaks through
        ("{< *Plan* done. / *Planks* stacked.} // Now the ^fun part: / putting them in, {< one at a time,} / *no* _launching.", {'rate': 4.4}),
    ('npc_inventor', 'The planks are stacked right by the crossing. Bump into the stack to pick some up, then walk out over the gap and lay them down, one row at a time.'):
        ('The planks are stacked right by the *crossing*. / *Bump* into the stack to pick some up, / then walk out over the *gap*, and *lay* them down, / {< one row at a time}.', INSTRUCTION),

    # the bridge is finished (t_inventor_finish): proud of the child, then the hook into the otter
    ('npc_inventor', 'You did it! Twelve planks, two rows of six, and not one of them in the stream. I checked twice.'):
        'You *did* it! / *Twelve* planks, two rows of six, {> and not one of them in the} *stream*. // _I _checked _twice.',
    # "channel B ." keeps the full stop its own sound, so the sentence ends (a bare "B." reads as an abbreviation)
    ('npc_inventor', 'The stabilizer is set as well: four units in channel A, eight in channel B. Perfectly balanced, unlike my plank-launcher.'):
        ('The stabilizer is set as well: / *four* units in channel A, / *eight* in channel B . // *Perfectly* balanced, / _unlike _my _plank-launcher.', {'drift': 0.1}),
    ('npc_inventor', 'Now a new crossing must be tested properly, slowly, carefully, with a clipboard... Wait, who is that?'):
        ('Now a new crossing must be tested *properly*, / {< *slowly*, / *carefully*, / with a clipboard...} /// ^Wait, / who is ^that?', {'drift': 0.0}),
    # after it is done (t_inventor_done, repeatable): deadpan, then warm
    ('npc_inventor', 'The otter tested it at full speed, twice. I am calling that a pass.'):
        ('The otter tested it at *full* speed, / *twice*. // I am calling that a _pass.', {'range': 1.0, 'drift': 0.0, 'rate': 4.5}),
    # a callback to "Slow is a kind of fast if you only do it once": same rhythm, now sincere
    ('npc_inventor', 'Thank you, neighbor. Slow really was a kind of fast.'):
        ('Thank you, / *neighbor*. / *Slow* / *really* was / a kind of *fast*.', {'rate': 4.1, 'drift': 0.0, 'range': 1.15, 'breath': 0.08, 'gain': 0.95}),

    # ---- the field mouse ---------------------------------------------------
    ('npc_field_mouse', 'Shh! Did you hear that? A sort of thrum, thrum, thrum from downstream.'):
        (f'((~Shh~! // Did you *hear* ^that?)) /// A sort of {{< {THRUM}, / {THRUM}, / {THRUM}}} / from *downstream*.', {'breath': 0.2, 'gain': 0.85}),
    ('npc_field_mouse', 'I am writing it down. I think it is a very large frog. A very large, very regular frog.'):
        '{< I am / writing it / _down.} // I think it is a *very* large ^frog. /// A very large, / very *regular* _frog.',

    # ---- the guide: story moments --------------------------------------------
    ('narrator', 'The old crossing is broken. Two rows of six deck planks are missing, and the water is too deep to wade.'):
        'The old crossing is *broken*. / *Two* rows of *six* deck planks are missing, and the water is too *deep* to wade.',
    ('narrator', 'Two rows. Six planks in each row. The posts on both banks still look strong.'):
        '*Two* rows. / *Six* planks in each row. / The posts on both banks still look *strong*.',
    ('narrator', 'This whole meadow is yours to build on. Open Build to pick shapes, materials and colours. Basic materials never run out.'):
        'This *whole* meadow is ^yours to build on. / Open *Build* to pick shapes, materials and colours. Basic materials *never* run out.',
    ('narrator', 'Follow the golden arrow by your feet. It always points to your next goal. Just walk right up to it.'):
        'Follow the *golden* arrow by your feet. It *always* points to your next goal. / Just *walk* right up to it.',
    ('narrator', 'I will read things out loud for you.'):
        'I will read things out *loud* for you.',

    # ---- the guide: help with typing answers (short, calm, matter-of-fact) ----
    ('narrator', 'Type a number in each box first.'): 'Type a *number* in each box first.',
    ('narrator', 'Use digits, like 12.'): 'Use *digits*, / like twelve.',
    ('narrator', 'That number is too long. Try a shorter one.'): 'That number is too *long*. / Try a *shorter* one.',
    ('narrator', 'A fraction cannot have 0 on the bottom.'): 'A fraction cannot have *zero* on the _bottom.',
    ('narrator', 'Fill in every box.'): 'Fill in *every* box.',

    # ---- the guide: gentle corrections. Softer, slower, a beat after "Not quite"
    # so it never sounds like a buzzer; then the way forward, warmly. ----------
    ('narrator', 'Not quite yet. You can look at a hint, or I can show you how it works.'):
        ('Not quite _yet. // You can look at a *hint*, or I can *show* you how it works.', {'gain': 0.95, 'range': 1.08, 'pause': 1.1}),
    ('narrator', 'Not quite. Look at the picture again, or try a hint.'):
        ('Not _quite. // Look at the *picture* again, or try a *hint*.', {'gain': 0.95, 'range': 1.08, 'pause': 1.1}),
    ('narrator', 'Close! Check which channel should get more. B gets the bigger share.'):
        ('^Close! // Check which channel should get *more*. / B gets the *bigger* share.', {'range': 1.12}),
    ('narrator', 'Not quite. Split all 12 tiles into 3 equal groups instead.'):
        ('Not _quite. // Split *all* 12 tiles into 3 *equal* groups instead.', {'gain': 0.95, 'range': 1.08, 'pause': 1.1}),
    # misconception notes: name what happened without blame, then the key idea
    ('narrator', 'That is one row. There is another row to count too.'):
        'That is *one* row. / There is *another* row to count too.',
    ('narrator', 'That is how many are in one row. How many in both rows together?'):
        'That is how many are in *one* row. // How many in *both* rows together?',
    ('narrator', 'It looks like the 2 and the 6 were added. Each row has 6 tiles, and there are 2 rows.'):
        'It looks like the 2 and the 6 were *added*. // *Each* row has 6 tiles, and there are *2* rows.',
    ('narrator', 'One third is a smaller part of the deck, so the answer is less than 12.'):
        'One third is a *smaller* part of the deck, so the answer is *less* than 12.',
    ('narrator', 'Those shares are equal. In 1 to 2, B gets 2 times as much as A.'):
        'Those shares are _equal. // In 1 to 2, B gets *2 times* as much as A.',
    ('narrator', '1 and 2 only make 3 units. All 12 units need to be shared out.'):
        '1 and 2 only make *3* units. / *All* 12 units need to be shared out.',

    # ---- the guide: counting the deck (kindergarten) -------------------------
    ('narrator', 'Count the highlighted deck tiles.'): 'Count the *highlighted* deck tiles.',
    ('narrator', 'Count one row first. Then keep counting along the next row.'):
        'Count *one* row first. / Then keep counting along the *next* row.',
    ('narrator', 'The first row has 6 tiles. Keep going: 7, 8, ...'):
        'The first row has *6* tiles. / Keep going: / {< 7, / 8, /} ...',
    ('narrator', 'One row has 6 tiles. Counting every row gives 12 tiles.'):
        'One row has 6 tiles. Counting *every* row / gives *12* tiles.',
    ('narrator', 'Yes! One row has 6 tiles. Counting every row gives 12 tiles.'):
        ('^Yes! // One row has 6 tiles. Counting *every* row / gives *12* tiles.', {'range': 1.26}),
    ('narrator', "Let's count the deck tiles together. We touch each tile once and say the next number."):
        "Let's count the deck tiles *together*. / We touch each tile *once*, and say the *next* number.",
    ('narrator', 'Start at the first row: 1, 2, 3, 4, 5, 6.'):
        'Start at the first row: / {< 1, 2, 3, 4, 5, *6*.}',
    ('narrator', "Keep going on the next row. Don't start again at 1!"):
        "Keep going on the *next* row. / Don't start again at ^1!",
    ('narrator', 'One tile is left. What number does it get? That number is how many tiles there are.'):
        'One tile is *left*. / What number does ^it get? // That number is *how many* tiles there are.',

    # ---- the guide: adding the rows (grade 1) --------------------------------
    ('narrator', 'There are 6 tiles in each of 2 rows. How many in all?'):
        'There are 6 tiles in each of *2* rows. // How many in *all*?',
    ('narrator', 'Add the rows together: 6 plus 6.'): 'Add the rows *together*: / 6 plus 6.',
    ('narrator', 'Start at 6 and count on 6 more.'): 'Start at *6*, and count on 6 *more*.',
    ('narrator', '6 plus 6 equals 12. The deck needs 12 tiles.'):
        '6 plus 6 equals / *12*. The deck needs 12 tiles.',
    ('narrator', 'Yes! 6 plus 6 equals 12. The deck needs 12 tiles.'):
        ('^Yes! // 6 plus 6 equals / *12*. The deck needs 12 tiles.', {'range': 1.26}),
    ('narrator', 'This row has 6 tiles.'): '*This* row has 6 tiles.',
    ('narrator', 'The next row has 6 tiles too.'): 'The *next* row has 6 tiles *too*.',
    ('narrator', '6 plus 6 means: start at 6, then count on 6 more.'):
        '6 plus 6 means: / start at *6*, then count on 6 *more*.',
    ('narrator', '6... then 7, 8, 9, 10, 11...'):
        '*6*... then / {< 7, 8, 9, 10, 11...}',
    ('narrator', 'What number comes on the last tile? That is 6 plus 6.'):
        'What number comes on the *last* tile? // That is 6 plus 6.',

    # ---- the guide: groups and times (grade 3) -------------------------------
    ('narrator', 'How many deck tiles are in 2 rows of 6?'): 'How many deck tiles are in 2 rows of *6*?',
    ('narrator', '2 rows of 6 means 2 groups of 6.'): '2 rows of 6 means 2 *groups* of 6.',
    ('narrator', '2 times 6 is the same as 6 plus 6.'): '2 *times* 6 is the *same* as 6 *plus* 6.',
    ('narrator', '2 times 6 equals 12. The deck needs 12 tiles.'):
        '2 times 6 equals / *12*. The deck needs 12 tiles.',
    ('narrator', 'Yes! 2 times 6 equals 12. The deck needs 12 tiles.'):
        ('^Yes! // 2 times 6 equals / *12*. The deck needs 12 tiles.', {'range': 1.26}),
    ('narrator', '2 rows of 6 means 2 equal groups, with 6 in each group.'):
        '2 rows of 6 means 2 *equal* groups, with 6 in *each* group.',
    ('narrator', 'Here is one group of 6.'): 'Here is *one* group of 6.',
    ('narrator', 'And another group of 6.'): 'And *another* group of 6.',
    ('narrator', 'So 2 times 6 is the same as 6 plus 6.'): '_So / 2 *times* 6 is the *same* as 6 *plus* 6.',
    ('narrator', 'What is 2 times 6? You can add the rows if that helps.'):
        'What is 2 times *6*? // You can *add* the rows, if that helps.',

    # ---- the guide: one third (grade 4) --------------------------------------
    ('narrator', 'What is one third of the 12 deck tiles?'): 'What is one *third* of the 12 deck tiles?',
    ('narrator', 'One third means split the tiles into 3 equal groups.'):
        'One third means: / split the tiles into 3 *equal* groups.',
    ('narrator', '12 tiles in 3 equal groups. How many in each group?'):
        '12 tiles, in 3 equal groups. // How many in *each* group?',
    ('narrator', '12 divided by 3 equals 4, so one third of 12 is 4.'):
        '12 divided by 3 equals / *4*, so one third of 12 is *4*.',
    ('narrator', 'Yes! 12 divided by 3 equals 4, so one third of 12 is 4.'):
        ('^Yes! // 12 divided by 3 equals / *4*, so one third of 12 is *4*.', {'range': 1.26}),
    ('narrator', 'To find one third, we share all 12 tiles into 3 equal groups.'):
        'To find one *third*, we share *all* 12 tiles into 3 equal groups.',
    ('narrator', 'Deal them out like cards: one to each group, again and again, until none are left.'):
        'Deal them out like *cards*: / one to *each* group, again and again, until *none* are left.',
    ('narrator', 'Every group got the same number of tiles. Count the tiles of one colour.'):
        'Every group got the *same* number of tiles. / Count the tiles of *one* colour.',
    ('narrator', 'How many tiles are in one group? That is one third of 12.'):
        'How many tiles are in *one* group? // That is one *third* of 12.',

    # ---- the guide: sharing energy, ratio (grade 6) --------------------------
    ('narrator', 'Split 12 units of stabilizer energy between channels A and B in a 1 to 2 ratio.'):
        'Split *12* units of stabilizer energy between channels *A* and *B*, in a 1 to *2* ratio.',
    ('narrator', '1 to 2 means B gets 2 parts for every 1 part A gets. That is 3 parts in all.'):
        '1 to 2 means B gets *2* parts for every *1* part A gets. / That is *3* parts in all.',
    ('narrator', '12 units divided by 3 parts = 4 units in each part.'):
        '12 units divided by 3 parts, equals *4* units in each part.',
    ('narrator', 'A gets 1 part = 4 units. B gets 2 parts = 8 units. 4 plus 8 equals 12, so no energy is lost or made up.'):
        'A gets 1 part, equals *4* units. / B gets 2 parts, equals *8* units. // 4 plus 8 equals *12*, so no energy is *lost* or made _up.',
    ('narrator', 'Yes! A gets 1 part = 4 units. B gets 2 parts = 8 units. 4 plus 8 equals 12, so no energy is lost or made up.'):
        ('^Yes! // A gets 1 part, equals *4* units. / B gets 2 parts, equals *8* units. // 4 plus 8 equals *12*, so no energy is *lost* or made _up.', {'range': 1.24}),
    ('narrator', '1 to 2 means A gets 1 part and B gets 2 parts. That is 3 parts, all the same size.'):
        '1 to 2 means A gets *1* part, and B gets *2* parts. / That is 3 parts, all the *same* size.',
    ('narrator', 'Share the 12 units out one at a time: one into each part, round and round.'):
        'Share the 12 units out *one* at a time: / one into *each* part, {< round and round}.',
    ('narrator', 'Every part got the same amount. Count the units in one part.'):
        'Every part got the *same* amount. / Count the units in *one* part.',
    ('narrator', 'How many units are in one part? Then A gets 1 part, and B gets 2 parts.'):
        'How many units are in *one* part? // Then A gets *1* part, and B gets *2* parts.',
}


def auto_direct(speaker: str, text: str) -> tuple[str, dict]:
    """A sensible read for a line nobody has directed yet.

    The guide: praise lifts ("Yes!" then a beat); a gentle correction ("Not
    quite", "Close!") comes in softer; a beat after a colon; a question after a
    statement gets a little room first. No automatic emphasis: choosing the
    operative word needs a person who understands the line.
    """
    import re
    over: dict = {}
    t = text
    if speaker == 'narrator':
        if t.startswith('Yes! '):
            t = '^Yes! // ' + t[5:]
            over['range'] = 1.26
        elif t.startswith(('Not quite', 'Close!')):
            over.update(gain=0.95, range=1.08, pause=1.1)
            t = re.sub(r'^(Not quite( yet)?\.|Close!)', lambda m: m.group(1) + ' /', t)
        t = re.sub(r'(?<=[.!?])\s+(?=\S[^.!?]*\?)', ' // ', t)  # room before a question
        t = re.sub(r':\s', ': / ', t)
        t = t.replace(' = ', ' equals ')
    return t, over


def direction(speaker: str, text: str, grade: int | None = None) -> tuple[str, dict]:
    """The marked read and voice overrides for one line."""
    d = LINES.get((speaker, text))
    read, over = auto_direct(speaker, text) if d is None else ((d, {}) if isinstance(d, str) else d)
    over = dict(over)
    if speaker == 'narrator':
        rate, pause = GUIDE_PACE.get(grade, GUIDE_PACE[None])
        over.setdefault('rate', rate)
        over['pause'] = over.get('pause', 1.0) * pause
    return read, over
