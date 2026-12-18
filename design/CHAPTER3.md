# Chapter 3: The Orchard That Grew Sideways

**Status (2026-12-18):** built (D77–D80): all four quests play after chapter 2, each pays 40 XP once (480 XP after chapter 3).

From NARRATIVE.md: growth imbalance during competition; build/repair distribution beds; reason about equal allocation, patterns, fractions; reconcile neighbours; find an old irrigation mark matching the first clue. Same woodland, no new region, no save change. Every quest keeps the slice rules: one maths job per quest with a question for each grade K–6, a real action the answer is needed for, a recovery path, XP paid once.

## Setting
The old orchard on the open land east of the second listening post (x 50–58, z 20–25, ground y 3): four rows of three fruit trees running east from an old stone sluice. Rows 1–2 are the field mouse's apples, rows 3–4 the inventor's pears. The gathering's fruit table is a few days away and both want the best basket (the competition). Two raised beds go on the terrace just north (y 4). Nothing wild grows in the orchard.

## Quests
| # | Quest | What happens | Maths job | Action |
|---|---|---|---|---|
| 1 | **The orchard that grew sideways** (`q_orchard_01`) | The field mouse's apple trees lean sideways, all towards the pear rows. The inventor's "Growth Booster" boards on the sluice send every drop to his pears, and the thirsty trees lean towards the water. The crow is sure the trees are trying to see the gathering (a rumour). | Equal shares and fractions: 12 units, 4 rows. | The sluice's gates panel: 3 units into each row. The trees start to straighten. |
| 2 | **Beds for the saplings** (`q_orchard_02`) | Seeds from the leaning trees sprouted sideways. The mouse and the inventor each want a bed of saplings for the gathering. Two outlined beds, 4 blocks long, on the terrace. | Counting, pairs, unit fractions, perimeter, a fraction times a whole. | Build both beds (8 blocks) with the build tools; saplings are planted on them. |
| 3 | **The sluice's pulse** (`q_orchard_03`) | The water still arrives in surges. The hedgehog brings the beat board: the sluice surges every 3 beats, the same rhythm as the chime-wings and the second post. | Patterns and fractions of the beats. | The beat board at the sluice: cups on 3, 6, 9, 12. |
| 4 | **Fair, not equal** (`q_orchard_04`) | The neighbours argue over water for the new beds. A tree needs 1 unit, a sapling half a unit: fair is not always equal. They agree. Under the moss on the old sluice: the ring with three dots. Chapter 3 complete. | Fractions, unit rate, ratio: 16 units as 3, 3, 3, 3, 2, 2. | The sluice's gates panel again, six gates. Then the mark. |

## Not in this chapter
No new region, no new characters needing new voices (the field mouse, the inventor, the crow and the hedgehog), no save schema change, no timed play, no runtime-generated dialogue, no reveal of who made the marks.

## How it is wired
- `src/content/story/chapter3.json` (merged after chapters 1–2). Residents move to the orchard with `npc_stations` (mouse on chapter2_complete; inventor and crow on orchard_started; hedgehog on beds_planted).
- Gates: `GATE_SETS` in `src/content/devices.ts` (q_orchard_01: 4 gates, 12 units; q_orchard_04: 6 gates, 16 units as 3, 3, 3, 3, 2, 2), the same water panel as the wheel. Beds: `BUILD_SITES` (`ORCHARD_BEDS_PROJECT`, requirement `site_built`). Surges: `BOARDS` (`SLUICE_RHYTHM`, every 3 of 12).
- Questions: `orchardVariants`, `bedVariants`, `surgeVariants`, `fairVariants` (K–6) with explainers in `explainer.ts`.
- Art: `src/render/orchard.ts` (leaning apple rows, booster boards, channels with water, saplings, surges every 3 beats, the mark on the sluice's top). `Game.orchardView()`.
- Tests: game.test.ts "chapter 3", e2e `tests/e2e/m4-orchard.spec.ts`. Hooks `__nw.finishOrchard/finishBeds/finishSurge/finishFair`.
