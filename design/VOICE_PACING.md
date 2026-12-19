# Voice pacing and read-aloud (D93, D94)

The person's playtest (2026-12-19): the guide "speaks too slowly", every line
should "pause appropriately for commas", timed like the best narrators, and the
hedgehog "sounds robotic". Every prompt that is not already spoken should have a
"read aloud" option.

## What good narrators do (research summary)
- **Pace.** Audiobook narration runs at about 150 to 160 words a minute (ACX's
  commonly quoted average is about 155; vendors and narrators settle around 150).
  Speech for preschool to grade 3 is often quoted at about 120 to 124 words a
  minute (Fred Rogers, as described by audiologist Ray Hull, WSU), while cartoon
  dialogue can run at 180 to 190. Adults follow 160 to 170 comfortably.
- **Slow down with pauses, not with stretched words.** Uniformly slowing a
  recording stretches every sound and every pause evenly, which is not what
  people do when they speak slowly (Lund University notes on slowed speech).
  Slower speech helps some children mainly when the listener gets time to
  catch up (Frontiers in Psychology 2015, 8-year-olds; Swedish study of a 25%
  rate reduction), and both too-fast and too-slow speech raise listening
  effort (KAIST, 2026).
- **Pauses follow the punctuation and the structure.** In read speech, pauses
  at clause and sentence boundaries are longer than at phrase and comma
  boundaries (one corpus: 652 ms vs 471 ms on average, BYU thesis on American
  English pausing); readers' silent pauses at commas are reliably shorter than
  at full stops (keystroke and overt-reading study, PMC5116534). A pause also
  grows with the length of the phrase before it (Zvonik & Cummins 2003; Kentner
  2007). Practical audiobook conventions: micro-pauses of about 250 to 600 ms
  between clauses, about 0.5 s or more at sentence ends, longer at paragraph
  breaks and before a twist (narrators' guides; Google Play Books lets
  producers set 0.5 to 2 s pauses). 250 ms is the classic threshold between
  an articulatory gap and a real pause (Goldman-Eisler 1968).

## What the game does
- **Words at a natural speed.** Each character has an articulation rate
  (syllables a second while speaking, pauses removed; `cast.py` `rate`). A take
  that speaks slower is brought up to it (Rubber Band, pitch unchanged, at most
  25% faster); a faster take is never slowed. The old words-a-minute caps
  (D46/D67) that stretched takes by up to 20% are gone.
- **Pauses by punctuation** (`scripts/voices/phrasing.py`): comma 0.20 to 0.45 s
  (aim 0.30), colon, semicolon or dash 0.30 to 0.60 s (aim 0.40), sentence end
  0.42 to 0.80 s (aim 0.55), ellipsis 0.55 to 1.0 s (aim 0.70). A pause inside
  its range is left as acted; a shorter one (a comma the model ran through) is
  lengthened to the aim; a longer one is shortened to the top of the range.
  Each character scales these (`pause`: the inventor and the mouse 0.85, the
  crow 1.1, the old turtle 1.25). The guide's pauses grow for the youngest
  children (K x1.2, grade 1 x1.15, grade 2 x1.1, grade 3 x1.05) while her words
  keep their speed.
- **Between lines** said one after another, the game leaves 0.3 s on top of the
  room at the ends of each clip (about half a second: a breath between
  sentences).
- Result for the guide: story lines about 157 words a minute (was about 135),
  question lines a little slower for the youngest grades through longer pauses.

## Read aloud (D94)
- Every written prompt has its voice: quest titles and goals, journal entries,
  the gates panels' plans, short notices (toasts) and the quest banner.
- Speaker buttons ("Read it to me") on the goal card, the journal, the speech
  bubble and every panel read even when automatic reading is switched off in
  Settings. Automatic reading still follows the setting.
- Notices and the quest banner are read only when nothing else is being said,
  so they never cut a character off.
- Text built from numbers that change (such as "3 of 12 laid") is not recorded;
  the goal button then reads the goal itself.
