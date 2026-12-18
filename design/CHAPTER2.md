# Chapter 2: The Midnight Notes (plan)

Working title from NARRATIVE.md. The chapter follows the beat pattern familiar activity → anomaly → investigation → complication → experiment → action → consequence. It stays in the same woodland (no new region: the roadmap keeps "curated nearby regions" for later in M3). Every quest keeps the slice rules: one maths job per quest with a question for each grade K–6, a real action the answer is needed for, a recovery path, XP paid once.

## The mystery so far
Chapter 1 ended with the hedgehog's question: the same carved mark (a ring with three dots) is on the flat stone and on the regulator's flap, and the hedgehog has heard three-note chimes at night. Chapter 2 asks what the chimes are and whether the same rhythm turns up in more than one place. It does not explain why (NARRATIVE.md reveal boundary).

## Quests
| # | Quest | What happens | Maths job | Status |
|---|---|---|---|---|
| 1 | **Chimes after dark** (`q_notes_01`) | The hedgehog takes you to the chime hollow on the north meadow, where small glowing chime-wings flash and chime. A crow is sure it is a secret orchestra (a rumour, kept apart from evidence in the journal). The hedgehog has half-built a listening station: a frame with 12 bells, one for each beat. You hang catch-cups on the beats where the chime-wings chime, the station rings along with them, and the journal records the pattern: a chime every 3 beats. | Rhythm on a 12-beat board (see below). The board must be set right (cups on 3, 6, 9 and 12) whatever the grade's question was. | Done (D73) |
| 2 | **The crow's orchestra** | The crow's "drummer" is a loose shutter on the mill hut that knocks every 4 beats. Fix it, and compare the two rhythms: they meet every 12 beats. The rumour becomes a better theory. | Comparing two rhythms (multiples, patterns, ratio). | Done (D74) |
| 3 | **A second listening post** | Build a second listening post on a staked plot past the old regulator (with the build tools, D75). It records the same every-3-beats chime there, even though the chime-wings never fly that far. | Measuring and building (area, perimeter, volume). | Done (D75) |
| 4 | **The midnight record** | Lay the two records side by side with the hedgehog: the same rhythm, in two places. The mark appears a third time, on the listening station's old frame. Chapter 2 complete. | Reading and comparing data (tallies, a picture graph, the mean). | Done (D76) |

## Quest 1 maths: the beat board
The board has 12 beats; the chime-wings chime every 3 beats (beats 3, 6, 9, 12). Grades 4 and 5 also use the crow's 4-beat tapping as a second pattern.

| Grade | Question | Answer | Skill / standard |
|---|---|---|---|
| K | Count the bells on the board (2 rows of 6). | 12 | count_objects, K.CC.B.5 |
| 1 | The first chime is on beat 3. The next comes 3 beats later. 3 + 3 = ? | 6 | add_within_20, 1.OA.C.6 |
| 2 | A chime every 3 beats: 3 + 3 + 3 + 3. On which beat is the 4th chime? (number line) | 12 | equal_groups, 2.OA.C.4 |
| 3 | 12 beats, a chime every 3 beats. How many chimes? (12 ÷ 3, jumps on a number line) | 4 | divide_equal, 3.OA.A.2 |
| 4 | Chime-wings every 3 beats, the crow every 4 beats. On which beat do they first sound together? | 12 | factors_multiples, 4.OA.B.4 |
| 5 | Chime number 1, 2, 3, 4 and beat 3, 6, 9, ?: each beat is how many times its chime number, and what is the 4th beat? | 3 and 12 | numerical_patterns, 5.OA.B.3 |
| 6 | 4 chimes in 12 beats. How many beats for 1 chime (the unit rate)? | 3 | unit_rate, 6.RP.A.2 |

After the question, the board itself is the action: tap the beats that should get a cup, then "Listen". A wrong board is not punished: the station plays it back, and the feedback says which beat stayed silent or rang on its own ("Beat 4 rang, but the chime-wings were quiet then"). After two tries the panel offers to play the chime-wings' pattern slowly while the cups go on one by one, as the wheel's gates offer to deal.

## Quest 2 to 4 maths
| Grade | Quest 2: the shutter's knocks (every 4 beats) | Quest 3: the 3 × 2 × 2 post | Quest 4: the records |
|---|---|---|---|
| K | count on to the next knock: 8 | count the bottom layer: 6 | count a record's marks: 12 |
| 1 | 4 + 4 + 4 = 12 | 6 + 6 = 12 | 4 + 4 + 4 = 12 |
| 2 | skip-count by 4s: 12 | 3 + 3 + 3 + 3 = 12 | 12 + 12 = 24 |
| 3 | 12 ÷ 4 = 3 | area of the plot: 6 | picture graph, each bell = 4: 12 |
| 4 | the next two knocks: 16, 20 | rope round the plot: 10 | the night is how many times one turn: 9 |
| 5 | chimes and knocks by beat 12: 4, 3 | volume: 12 | (4 + 4 + 4) × 2 = 24 |
| 6 | ratio of chimes to knocks: 4 : 3 | 6 × h = 12: 2 | mean of the crow's 6, 3, 6: 5 |

## New characters and creatures
- **The crow** (`npc_crow`): proud, theatrical, means well, collects facts that are not quite facts. Needs a designed voice (free, offline, same Qwen3-TTS pipeline).
- **Chime-wings**: small moth-like insects with glowing wings that flash and chime together in a steady rhythm (a creature, not a character; they never talk).

## Not in this chapter
No new region, no new save schema unless a quest needs it, no timed play, no runtime-generated dialogue.
