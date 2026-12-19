# Chapter 5: Under the Old Fields

**Status (2026-12-19):** built (D85–D88). All four quests play after chapter 4, and each pays 40 XP once (800 XP after chapter 5). It closes the first arc.

The working title and beats are from NARRATIVE.md: revisit an abandoned agricultural structure; compare earlier observations; restore access safely; discover an ancient measurement device beneath it. It confirms that earlier residents knew these phenomena and does not explain why. It ends with readiness to explore beyond home (WORLD_BIBLE §27: "The initial storyline concludes with the discovery of an ancient measurement device beneath an abandoned agricultural structure. The device does not explain the disturbances, but it establishes that earlier inhabitants were aware of similar phenomena.").

The place stays in the woodland: the "old fields" are the low land past the grassland edge (x 76–88, z 19–28, ground y 3), with an abandoned barn at the stream's edge (x 78–85, z 19–21). No new region or travel. Every quest keeps the slice rules: one maths job with a question for each grade K–6, a real action that needs the answer, a recovery path, and XP paid once.

## New resident
The **old turtle** (role label "Old turtle", D85): the woods' oldest resident, who farmed the old fields when young. NARRATIVE.md's "turtle mentor knows enough to admit uncertainty". He sits by the barn from the start (one line before chapter 5). His voice is designed from a written description (Qwen3-TTS VoiceDesign, seed 2 of 6, median pitch about 93 Hz, the lowest in the cast); no real person is cloned.

## Quests
| # | Quest | What happens | Maths job | Action |
|---|---|---|---|---|
| 1 | **The barn that hums** (`q_fields_01`) | The hedgehog maps the five marks: each lies further east than the last, pointing to the old fields. The turtle's barn hums at night; a heavy hatch in its floor sits under a sagging beam. "Prop it first." | Two props, 3 blocks high: counting, doubles, what is left of 10 carried, 2 × 3, the ridge 2 times as high as the beam, volume, 2h = 6. | Build both props (6 blocks) in the outline. The beam straightens and the hatch opens over a flooded cellar. |
| 2 | **Water in the cellar** (`q_fields_02`) | The inventor: a flooded cellar beside dry fields is "terribly inefficient". Three old flumes, 2, 4 and 6 steps long, 1 unit a step. | Counting, adding, a two-step take-away, 3 × 2, 1/3 of 12, 4/12 in simplest form, sharing 12 in the ratio 1 : 2 : 3. | The cellar's gates (the gates panel): 2, 4 and 6. Equal shares spill the short flume and are refused. The fields turn green; something round lies at the bottom. |
| 3 | **The hum beneath** (`q_fields_03`) | With the water gone the hum is louder: a stone wheel at the bottom of the steps. | Counting jumps, 6 + 6, every second chime, 12 ÷ 6, first common multiple with the roots' 4, comparing two patterns (× 2), the unit rate. | Beat board at the hatch: cups on 6 and 12. Three rhythms (3, 4, 6) all meet on beat 12. |
| 4 | **What the old ones measured** (`q_fields_04`) | The inventor's Lifting Machine works first time (he measured first). The stone has three rings of cups marked 3, 4 and 6, a dry basin, and the ring with three dots (the sixth mark). The turtle's grandmother called it the counting stone: one unit of water for every cup. | Cups on a ring by counting, 4 + 3 + 2, skip-counting by 4s, 12 ÷ 6, 12 ÷ 3 + 12 ÷ 4 + 12 ÷ 6, all three rings, the ratio 4 : 2 = 2 : 1. | The stone's gates: 9 units as 4, 3, 2. Its rings turn and tip in time with the chime-wings and the roots. Then the turtle: "That, I do not know. Nobody here does." Past the hills, perhaps somebody remembers. "Chapter 5 complete! The first story is complete." |

## How it is wired
- `src/content/story/chapter5.json` (the turtle in `npcs`; residents move with `npc_stations`: the hedgehog, the mouse and the crow on `fields_started`, the inventor on `barn_propped`). Generated once by a scratch script; edit the JSON directly.
- `OLD_FIELDS` and `barnPropCells` in `woodland.ts` (the clearing keeps wild things out). `BARN_PROPS_PROJECT`, `CELLAR_FLUMES`, `COUNTING_STONE`, two `GATE_SETS` entries and `HUM_RHYTHM` (a sixth `BOARDS` entry) in `devices.ts`.
- Questions: `propsVariants`, `flumeVariants`, `humVariants`, `stoneVariants` (K–6) with explainers in `explainer.ts` (`fieldsExplainer`).
- Art: `src/render/oldFields.ts` (barn, beam, hatch, outlines, flumes, fields, hum ring, plinth and counting stone); the turtle model in `models.ts`. The view comes from `Game.fieldsView()`.
- The chapter-end banner is generic now (`BANNER_FLAGS`: chapter 1 and chapter 5), and the journal lists "The first story is complete".
- Tests: game.test.ts "chapter 5" and e2e `tests/e2e/m6-fields.spec.ts`. Hooks: `__nw.finishBarn/finishFlumes/finishHum/finishStone`.

## Not in this chapter
No new region or travel, no save change, no timed play, no reveal of who made the stone or why the beats come (arc 2 begins "beyond the familiar boundaries").
