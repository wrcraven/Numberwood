"""
Voice direction: who each character is, how that shows in the way they talk,
and a marked-up read for every line (markup is explained in perform.py).

Research behind the choices (sources in planning/DECISIONS.md, D45):
- Young listeners (K-3) follow speech best near 120-140 words a minute; adults
  talking to children usually run 160-180. Fred Rogers spoke at about 124.
- Arousal shows in tempo and pitch range: excited speech is faster with a
  wider, higher melody; calm, caring speech is slower with a narrower one.
- Listeners hear a phrase ending from the last syllable stretching AND the
  pause together, so both are shaped, not just the silence.
- Comic timing: a beat before the turn of a joke, and a dry, falling delivery
  for an aside. Rushing a setup kills it.
- Every recurring character needs a rhythm a child could recognise with their
  eyes closed (WORLD_BIBLE 38: the inventor speaks rapidly as possibilities
  grow; a quiet observer delivers perceptive remarks).
"""
from perform import Voice

CAST = {
    # THE GUIDE (narrator). A patient grown-up sitting beside the child: warm,
    # unhurried, never sing-song. Sentence gaps leave time to think; numbers and
    # key words are the operative words; praise lifts, mistakes are met lower
    # and softer, never with disappointment. Target about 130-140 words a minute.
    'narrator': Voice('af_heart', speed=0.82, range=1.12, comma=1.35, stop=1.55, final=1.15,
                      emph_len=1.28, emph_pitch=1.3, beats=(0.18, 0.38, 0.65)),
    # THE INVENTOR (beaver). Builds before understanding the problem and treats
    # every failure as a discovery. Fast, bright, wide melody; his sentences
    # speed up as an idea runs away with him, then he catches himself. Short
    # pauses (he does not wait for anyone) except for the comic beat before a
    # dry joke. About 175-190 words a minute.
    'npc_inventor': Voice('am_puck', speed=1.08, lift=-0.5, range=1.38, comma=0.8, stop=1.0, final=1.06,
                          emph_len=1.42, emph_pitch=2.4, drift=0.22, beats=(0.14, 0.32, 0.55)),
    # THE FIELD MOUSE. Small, quick and fascinated by anything unexplained;
    # impatient with half answers; scribbles everything in a messy notebook.
    # Higher and lighter (a smaller body, so the formants rise too), quick
    # bursts, sudden stops to listen, and very deliberate when she dictates to
    # her notebook. About 160-175 words a minute.
    'npc_field_mouse': Voice('af_bella', speed=1.08, lift=2.0, pitch=0.8, range=1.3, comma=0.85, stop=1.1,
                             final=1.05, emph_len=1.35, emph_pitch=2.2, gain=0.95, beats=(0.16, 0.36, 0.62)),
}

# A word can be given exact sounds, [thrum](/θɹˈʌm/), when the default stress makes it unclear.
# Per-line reads. Key: (speaker, text exactly as the game says it). Value: the
# marked read, or (marked read, {voice overrides}). Lines not listed get an
# automatic read for their speaker (see auto_direct), so new lines still sound right.
LINES: dict[tuple[str, str], str | tuple[str, dict]] = {
    # ---- the inventor ------------------------------------------------------
    ('npc_inventor', 'Oh! A new neighbor, and you have already looked at my crossing.'):
        '^Oh! / A *new* neighbor, {> and you have already looked at} my *crossing*.',
    ('npc_inventor', 'Two rows of six planks, gone in the spring flood. I like to say it saves on maintenance.'):
        'Two rows of six planks, / _gone / in the spring flood. // I like to say // _it _saves _on _maintenance.',
    ('npc_inventor', "My plank-launcher would fling them across, but it keeps flinging them into the stream. Let's plan it properly instead."):
        ("My *plank-launcher* {> would fling them across, but it keeps flinging them} / into the *stream*. // _Let's plan it *properly* instead.", {}),
    ('npc_inventor', 'Oh! A new neighbor. Perfect timing, I need a fresh pair of eyes.'):
        '^Oh! / A *new* neighbor. / *Perfect* timing, {> I need a fresh pair of} *eyes*.',
    ('npc_inventor', 'The crossing lost its deck in the spring flood. I like to say it saves on maintenance.'):
        'The crossing lost its *deck* in the spring flood. // I like to say // _it _saves _on _maintenance.',
    ('npc_inventor', 'Could you look at the gap and tell me what is missing? I would look myself, but I am busy building a plank-launcher.'):
        'Could you look at the *gap* and tell me what is ^missing? / I would look myself, {> but I am busy building a} ^plank-launcher.',
    ('npc_inventor', 'The crossing is just up the path, by the stream. Count what is missing while I keep launching. Carefully!'):
        'The crossing is just up the path, by the stream. / *Count* what is missing {> while I keep launching.} // _Carefully!',
    ('npc_inventor', 'Two rows of six? Hmm. My launcher would have thrown all of them into the stream.'):
        'Two rows of ^six? / ~Hmm~. // My launcher would have *thrown* {> all of them into the} *stream*.',
    ('npc_inventor', "Let's do this the slow way, with a plan. Slow is a kind of fast if you only do it once."):
        ("Let's do this the *slow* way, / with a *plan*. // {< Slow is a kind of fast} / if you only do it *once*.", {'drift': 0.0}),
    ('npc_inventor', "I drew the outline of the new deck right over the gap. Before we cut any wood, let's work out the plan together."):
        'I drew the *outline* of the new deck right over the gap. / Before we cut *any* wood, / {< let\'s work out the plan} *together*.',
    ('npc_inventor', 'Plan done, planks stacked. Now the fun part: putting them in, one at a time, no launching.'):
        '*Plan* done, / *planks* stacked. // Now the ^fun part: / putting them in, {< one at a time,} / _no _launching.',
    ('npc_inventor', 'The planks are stacked right by the crossing. Bump into the stack to pick some up, then walk out over the gap and lay them down, one row at a time.'):
        'The planks are stacked right by the *crossing*. / *Bump* into the stack to pick some up, / {> then walk out over the gap} and *lay* them down, / {< one row at a time}.',

    # ---- the field mouse ---------------------------------------------------
    ('npc_field_mouse', 'Shh! Did you hear that? A sort of thrum, thrum, thrum from downstream.'):
        ('~Shh~! // Did you *hear* ^that? // A sort of / {< [thrum](/θɹˈʌm/), / [thrum](/θɹˈʌm/), / [thrum](/θɹˈʌm/)} / from *downstream*.', {'gain': 0.82, 'range': 1.15}),
    ('npc_field_mouse', 'I am writing it down. I think it is a very large frog. A very large, very regular frog.'):
        '{< I am / writing it / _down.} // I think it is a *very* large ^frog. /// A very large, / very *regular* _frog.',

    # ---- the guide: story moments --------------------------------------------
    ('narrator', 'The old crossing is broken. Two rows of six deck planks are missing, and the water is too deep to wade.'):
        'The old crossing is *broken*. / *Two* rows of *six* deck planks are missing, / and the water is too *deep* to wade.',
    ('narrator', 'Two rows. Six planks in each row. The posts on both banks still look strong.'):
        '*Two* rows. / *Six* planks in each row. // The posts on both banks still look *strong*.',
    ('narrator', 'This whole meadow is yours to build on. Open Build to pick shapes, materials and colours. Basic materials never run out.'):
        'This *whole* meadow is ^yours to build on. / Open *Build* to pick shapes, materials and colours. / Basic materials *never* run out.',
    ('narrator', 'Follow the golden arrow by your feet. It always points to your next goal. Just walk right up to it.'):
        'Follow the *golden* arrow by your feet. / It *always* points to your next goal. / Just *walk* right up to it.',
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
        ('Not quite _yet. // You can look at a *hint*, / or I can *show* you how it works.', {'speed': 0.86, 'gain': 0.95, 'range': 1.05}),
    ('narrator', 'Not quite. Look at the picture again, or try a hint.'):
        ('Not _quite. // Look at the *picture* again, / or try a *hint*.', {'speed': 0.86, 'gain': 0.95, 'range': 1.05}),
    ('narrator', 'Close! Check which channel should get more. B gets the bigger share.'):
        ('^Close! // Check which channel should get *more*. / B gets the *bigger* share.', {'speed': 0.88, 'range': 1.1}),
    ('narrator', 'Not quite. Split all 12 tiles into 3 equal groups instead.'):
        ('Not _quite. // Split *all* 12 tiles / into 3 *equal* groups instead.', {'speed': 0.86, 'gain': 0.95, 'range': 1.05}),
    # misconception notes: name what happened without blame, then the key idea
    ('narrator', 'That is one row. There is another row to count too.'):
        'That is *one* row. / There is *another* row to count too.',
    ('narrator', 'That is how many are in one row. How many in both rows together?'):
        'That is how many are in *one* row. // How many in *both* rows together?',
    ('narrator', 'It looks like the 2 and the 6 were added. Each row has 6 tiles, and there are 2 rows.'):
        ('It looks like the 2 and the 6 were *added*. // *Each* row has 6 tiles, / and there are *2* rows.', {'speed': 0.88}),
    ('narrator', 'One third is a smaller part of the deck, so the answer is less than 12.'):
        'One third is a *smaller* part of the deck, / so the answer is *less* than 12.',
    ('narrator', 'Those shares are equal. In 1 to 2, B gets 2 times as much as A.'):
        'Those shares are _equal. // In 1 to 2, / B gets *2 times* as much as A.',
    ('narrator', '1 and 2 only make 3 units. All 12 units need to be shared out.'):
        '1 and 2 only make *3* units. // *All* 12 units need to be shared out.',

    # ---- the guide: counting the deck (kindergarten) -------------------------
    ('narrator', 'Count the highlighted deck tiles.'): 'Count the *highlighted* deck tiles.',
    ('narrator', 'Count one row first. Then keep counting along the next row.'):
        'Count *one* row first. / Then keep counting along the *next* row.',
    ('narrator', 'The first row has 6 tiles. Keep going: 7, 8, ...'):
        'The first row has *6* tiles. / Keep going: / {< 7, / 8, /} ...',
    ('narrator', 'One row has 6 tiles. Counting every row gives 12 tiles.'):
        'One row has 6 tiles. / Counting *every* row / gives *12* tiles.',
    ('narrator', 'Yes! One row has 6 tiles. Counting every row gives 12 tiles.'):
        ('^Yes! // One row has 6 tiles. / Counting *every* row / gives *12* tiles.', {'range': 1.22}),
    ('narrator', "Let's count the deck tiles together. We touch each tile once and say the next number."):
        "Let's count the deck tiles *together*. / We touch each tile *once*, / and say the *next* number.",
    ('narrator', 'Start at the first row: 1, 2, 3, 4, 5, 6.'):
        'Start at the first row: / {< 1, 2, 3, 4, 5, *6*.}',
    ('narrator', "Keep going on the next row. Don't start again at 1!"):
        "Keep going on the *next* row. / Don't start again at ^1!",
    ('narrator', 'One tile is left. What number does it get? That number is how many tiles there are.'):
        'One tile is *left*. / What number does ^it get? // That number is *how many* tiles there are.',

    # ---- the guide: adding the rows (grades 1-2) -----------------------------
    ('narrator', 'There are 6 tiles in each of 2 rows. How many in all?'):
        'There are 6 tiles in each of *2* rows. // How many in *all*?',
    ('narrator', 'Add the rows together: 6 plus 6.'): 'Add the rows *together*: / 6 plus 6.',
    ('narrator', 'Start at 6 and count on 6 more.'): 'Start at *6*, / and count on 6 *more*.',
    ('narrator', '6 plus 6 equals 12. The deck needs 12 tiles.'):
        '6 plus 6 equals / *12*. / The deck needs 12 tiles.',
    ('narrator', 'Yes! 6 plus 6 equals 12. The deck needs 12 tiles.'):
        ('^Yes! // 6 plus 6 equals / *12*. / The deck needs 12 tiles.', {'range': 1.22}),
    ('narrator', 'This row has 6 tiles.'): '*This* row has 6 tiles.',
    ('narrator', 'The next row has 6 tiles too.'): 'The *next* row has 6 tiles *too*.',
    ('narrator', '6 plus 6 means: start at 6, then count on 6 more.'):
        '6 plus 6 means: / start at *6*, / then count on 6 *more*.',
    ('narrator', '6... then 7, 8, 9, 10, 11...'):
        '*6*... then / {< 7, 8, 9, 10, 11...}',
    ('narrator', 'What number comes on the last tile? That is 6 plus 6.'):
        'What number comes on the *last* tile? // That is 6 plus 6.',

    # ---- the guide: groups and times (grades 2-3) ----------------------------
    ('narrator', 'How many deck tiles are in 2 rows of 6?'): 'How many deck tiles are in 2 rows of *6*?',
    ('narrator', '2 rows of 6 means 2 groups of 6.'): '2 rows of 6 / means 2 *groups* of 6.',
    ('narrator', '2 times 6 is the same as 6 plus 6.'): '2 *times* 6 / is the *same* as 6 *plus* 6.',
    ('narrator', '2 times 6 equals 12. The deck needs 12 tiles.'):
        '2 times 6 equals / *12*. / The deck needs 12 tiles.',
    ('narrator', 'Yes! 2 times 6 equals 12. The deck needs 12 tiles.'):
        ('^Yes! // 2 times 6 equals / *12*. / The deck needs 12 tiles.', {'range': 1.22}),
    ('narrator', '2 rows of 6 means 2 equal groups, with 6 in each group.'):
        '2 rows of 6 / means 2 *equal* groups, / with 6 in *each* group.',
    ('narrator', 'Here is one group of 6.'): 'Here is *one* group of 6.',
    ('narrator', 'And another group of 6.'): 'And *another* group of 6.',
    ('narrator', 'So 2 times 6 is the same as 6 plus 6.'): '_So / 2 *times* 6 / is the *same* as 6 *plus* 6.',
    ('narrator', 'What is 2 times 6? You can add the rows if that helps.'):
        'What is 2 times *6*? // You can *add* the rows, / if that helps.',

    # ---- the guide: sharing energy, ratio (grades 5-6) -----------------------
    ('narrator', 'Split 12 units of stabilizer energy between channels A and B in a 1 to 2 ratio.'):
        'Split *12* units of stabilizer energy / between channels *A* and *B*, / in a 1 to *2* ratio.',
    ('narrator', '1 to 2 means B gets 2 parts for every 1 part A gets. That is 3 parts in all.'):
        '1 to 2 means / B gets *2* parts / for every *1* part A gets. // That is *3* parts in all.',
    ('narrator', '12 units divided by 3 parts = 4 units in each part.'):
        '12 units divided by 3 parts / equals *4* units in each part.',
    ('narrator', 'A gets 1 part = 4 units. B gets 2 parts = 8 units. 4 plus 8 equals 12, so no energy is lost or made up.'):
        ('A gets 1 part, / equals *4* units. / B gets 2 parts, / equals *8* units. // 4 plus 8 equals *12*, / so no energy is *lost*, / or made _up.', {}),
    ('narrator', 'Yes! A gets 1 part = 4 units. B gets 2 parts = 8 units. 4 plus 8 equals 12, so no energy is lost or made up.'):
        ('^Yes! // A gets 1 part, / equals *4* units. / B gets 2 parts, / equals *8* units. // 4 plus 8 equals *12*, / so no energy is *lost*, / or made _up.', {'range': 1.2}),
    ('narrator', '1 to 2 means A gets 1 part and B gets 2 parts. That is 3 parts, all the same size.'):
        '1 to 2 means / A gets *1* part, / and B gets *2* parts. // That is 3 parts, / all the *same* size.',
    ('narrator', 'Share the 12 units out one at a time: one into each part, round and round.'):
        'Share the 12 units out *one* at a time: / one into *each* part, / {< round and round}.',
    ('narrator', 'Every part got the same amount. Count the units in one part.'):
        'Every part got the *same* amount. // Count the units in *one* part.',
    ('narrator', 'How many units are in one part? Then A gets 1 part, and B gets 2 parts.'):
        'How many units are in *one* part? // Then A gets *1* part, / and B gets *2* parts.',

    # ---- the guide: one third (grades 3-4) -----------------------------------
    ('narrator', 'What is one third of the 12 deck tiles?'): 'What is one *third* of the 12 deck tiles?',
    ('narrator', 'One third means split the tiles into 3 equal groups.'):
        'One third means / split the tiles into 3 *equal* groups.',
    ('narrator', '12 tiles in 3 equal groups. How many in each group?'):
        '12 tiles, / in 3 equal groups. // How many in *each* group?',
    ('narrator', '12 divided by 3 equals 4, so one third of 12 is 4.'):
        '12 divided by 3 equals / *4*, / so one third of 12 / is *4*.',
    ('narrator', 'Yes! 12 divided by 3 equals 4, so one third of 12 is 4.'):
        ('^Yes! // 12 divided by 3 equals / *4*, / so one third of 12 / is *4*.', {'range': 1.22}),
    ('narrator', 'To find one third, we share all 12 tiles into 3 equal groups.'):
        'To find one *third*, / we share *all* 12 tiles / into 3 equal groups.',
    ('narrator', 'Deal them out like cards: one to each group, again and again, until none are left.'):
        'Deal them out like *cards*: / one to *each* group, / again and again, / until *none* are left.',
    ('narrator', 'Every group got the same number of tiles. Count the tiles of one colour.'):
        'Every group got the *same* number of tiles. // Count the tiles of *one* colour.',
    ('narrator', 'How many tiles are in one group? That is one third of 12.'):
        'How many tiles are in *one* group? // That is one *third* of 12.',
}




def auto_direct(speaker: str, text: str) -> tuple[str, dict]:
    """A sensible read for a line nobody has directed yet.

    The guide: praise lifts ("Yes!" then a beat); a gentle correction ("Not
    quite", "Close!") comes in softer and slower; a beat after a colon; a
    question after a statement gets a little room first. No automatic emphasis:
    choosing the operative word needs a person who understands the line.
    """
    import re
    over: dict = {}
    t = text
    if speaker == 'narrator':
        if t.startswith('Yes! '):
            t = '^Yes! // ' + t[5:]
            over['range'] = 1.22
        elif t.startswith(('Not quite', 'Close!')):
            over.update(speed=0.86, gain=0.96, range=1.05)
            t = re.sub(r'^(Not quite( yet)?\.|Close!)', lambda m: m.group(1) + ' /', t)

        t = re.sub(r'(?<=[.!?])\s+(?=\S[^.!?]*\?)', ' // ', t)  # room before a question
        t = re.sub(r':\s', ': / ', t)
        t = t.replace(' = ', ' equals / ')
    return t, over


def direction(speaker: str, text: str) -> tuple[str, dict]:
    d = LINES.get((speaker, text))
    if d is None:
        return auto_direct(speaker, text)
    return (d, {}) if isinstance(d, str) else d
