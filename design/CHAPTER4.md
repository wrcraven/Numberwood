# Chapter 4: A Map That Won't Stay Still

**Status (2026-12-18):** built (D81–D84). All four quests play after chapter 3, and each pays 40 XP once (640 XP after chapter 4).

The working title is from NARRATIVE.md: visit the edge of the wandering grasslands; paths shift with roots; use coordinate and measurement observations; build safe waymarkers; collect conflicting records. It keeps to the same woodland: "the edge of the wandering grasslands" is a flat rise on the open land past the orchard (x 59–76, z 19–23, ground y 4). Remote travel stays out of this arc. Every quest keeps the slice rules: one maths job with a question for each grade K–6, a real action that needs the answer, a recovery path, and XP paid once. There are no new voices: the field mouse, the inventor, the hedgehog and the crow.

## Setting
The field mouse laid a straight stone path from an old stump 12 steps east to a patch of giant wildflowers, which she wants for the gathering's table. By morning a long root ridge humps across it, 6 steps along, and has pushed the stones out of line. This matches WORLD_BIBLE: "pathways gradually shift as enormous underground roots move through the soil. Navigation requires observation, measurement…".

## Quests
| # | Quest | What happens | Maths job | Action |
|---|---|---|---|---|
| 1 | **A path that moved** (`q_map_01`) | The mouse's path bent overnight. The stump, the ridge, then the hedgehog's map: if the path's end is marked, it can't get lost. | Length of the path: counting, counting on, adding lengths, map squares (× 3), times as long, distance on a grid, distance across 0. Every grade's answer is 12. | Build the end waymarker (2 blocks high) at the flower patch. |
| 2 | **The roots' rhythm** (`q_map_02`) | The ground creaks. The hedgehog's beat board at the ridge: the roots creak every 4 beats, not every 3 like the chime-wings, but the two meet on beat 12. | Counting jumps, counting on, skip-counting, division, the first common multiple with 3, a ×4 pattern, the unit rate. | Beat board: cups on 4, 8 and 12. |
| 3 | **Safe waymarkers** (`q_map_03`) | The inventor wants waymarkers every 4 steps so nobody gets lost on the way to the gathering. | The fencepost count (gaps + 1), what is left to build, blocks needed, positions by a rule, w = s ÷ 4 + 1. | Build 3 waymarkers (6 blocks) at steps 0, 4 and 8. |
| 4 | **Records that disagree** (`q_map_04`) | The mouse wrote 3, 5, 7, 9 (her own small steps). The crow says the ridge never moved (she sat on it: a report, not evidence). The hedgehog measured 3, 4, 5, 6. Predict tomorrow and mark it. Next morning the ridge surfaces at the flag and uncovers an old boundary stone with the ring and three dots (the fifth mark). Chapter 4 complete. | Count on, +1, how far it moved, the next number in the sequence, a rule's fifth term, points on a line, s = m + 2. | Build the flag block at step 7. Then look at the ridge in the morning. |

## How it is wired
- `src/content/story/chapter4.json`. Residents move with `npc_stations`: the mouse on chapter3_complete, the hedgehog and the crow on path_started, the inventor on roots_heard.
- Build sites `END_MARKER_PROJECT`, `PATH_MARKERS_PROJECT` and `RIDGE_FLAG_PROJECT` and the board `ROOT_RHYTHM` are in `src/content/devices.ts`. The cells and the `GRASS_EDGE` layout are in `woodland.ts`, where the clearing keeps wild things out.
- The questions are `pathVariants`, `rootVariants`, `markerVariants` and `ridgeVariants` (K–6), with explainers in `explainer.ts` (`mapExplainer`).
- The art is `src/render/grassland.ts`: the stump, the stones (shoved aside near the ridge), the giant wildflowers, a ridge that swells every 4th beat once felt, the outlines, the pennant and the boundary stone. The view comes from `Game.grassView()`.
- Tests: game.test.ts "chapter 4" and e2e `tests/e2e/m5-map.spec.ts`. Hooks: `__nw.finishPath/finishRoots/finishMarkers/finishRidge`.

## Not in this chapter
No new region or travel, no new voices, no save change, no timed play, and no reveal of who made the marks.
