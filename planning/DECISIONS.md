# Decision register

All entries below are proposed project defaults made during integration, not claims of explicit user approval. Core objective (unified math/story/3D construction browser game) is user-directed. Record later approval or replacement explicitly.

| ID | Decision | Rationale / tradeoff |
|---|---|---|
| D01 | Actual 3D third-person orbit with build inspection camera | one avatar/world; better child orientation than mandatory first-person; overrides earlier 2D proposal |
| D02 | Curated finite regions and protected canon + personal editable plots | story continuity and mobile performance; no infinite terrain in first slice |
| D03 | Guided public works plus genuine unlimited-basic free build | supports both learning and intrinsic creativity; not math per block |
| D04 | Math calibrates energy from sources | reconciles energy generation with conservation and limitation laws |
| D05 | Three integrated story tasks in first chapter, not full arc | prove all three pillars before expanding; ancient device reserved for arc end |
| D06 | Local-first solo, no accounts or online commerce | child privacy, reliability and development scope; cloud later only with approval |
| D07 | TypeScript/Vite/Three.js WebGL2/IndexedDB and browser tests | practical browser architecture, verify dependency versions and devices; no blanket compatibility guarantee |
| D08 | Deterministic mastery heuristic with delayed review | interpretable and testable; not psychometric or efficacy validation |
| D09 | Preserve unnamed canon, proposed story beats, no final title | avoids unapproved branding and continuity conflicts |
| D10 | Original RPG spec archived verbatim; unified root spec governs conflicts | retain details without allowing inconsistent requirements |
| D11 | No mandatory external media | game works independently; shared universe uses fixed vs player-specific events |
| D12 | One ordinary earned currency later, no replenishment waits/paid power | reduces friction and protects child experience |
| D13 | 2026-12-10, proposed: the four project skills in `.claude/skills/` (implement-milestone, author-quest, review-learning, review-release) were newly written from CLAUDE.md and the design contracts, because the original SKILL.md files were not available | keeps the reusable workflows the package promises; alternative was to wait for the originals. Review and replace if the originals turn up; affects CLAUDE.md "Reusable workflows" and README |
| D14 | 2026-12-10, proposed: pinned toolchain Vite 8.4.2, Three.js 0.187.0, TypeScript 6.0.3, Vitest 5.1.2, ESLint 10.16 + typescript-eslint 8.75, Playwright 1.63.0; Node ≥ 22.12 | all MIT/Apache, current stable on the day. TypeScript 7.0 was available but typescript-eslint 8.75 supports only < 6.1. Playwright pinned to 1.63.0 to match the browser build installed in the cloud test container; on a new machine run `npx playwright install chromium`. No runtime dependency besides three |
| D15 | 2026-12-10, proposed: first region geometry. 36 × 32 column diorama, bank ground at y = 2, a 6-wide stream (z 13–18, bed at y = 0, water surface 1.35). The contract's bridge origin [0,2,0] is transformed to (17, 1, 13) so the deck's walking surface is flush with both banks. Personal plot is 8 × 8 columns, 8 layers high (x 3–10, z 2–9). Outside the region counts as solid | fixture said origin is adaptable; flush deck keeps the crossing walkable without steps. Alternative: deck at y = 2 with ramps. Affects SLICE_CONTRACT note only |
| D16 | 2026-12-10, proposed: falling into deep water returns the avatar to its last dry standing place with a friendly message; no swimming, no damage. Avatar auto-steps up one cell, cannot climb two | keeps the stream a real barrier before the bridge exists without any loss; swimming would let children bypass the repair |
| D17 | 2026-12-10, proposed: in M0 only player-placed blocks on the personal plot can be removed; authored terrain is never removed, so tombstones are not needed yet. Quest material `timber_deck` cannot be placed in free build. Saves are re-validated on load against zone permissions, so a tampered save cannot put blocks on protected land | smallest safe edit model; tombstones arrive with the first feature that removes authored cells |
| D18 | 2026-12-10, proposed: read-only test hooks (`window.__nw`) exist only in `vite build --mode test` builds; browser tests run against that production-style build. Production builds carry a strict Content-Security-Policy (no third-party requests) | spec allows debug info only in test builds; CSP enforces the no-network rule |
| D19 | 2026-12-10: the person chose the working title "Numberwood". Used only for the page title, package name and IndexedDB name; design documents keep their unnamed wording (D09) until the name is cleared | name clearance (trademark/attorney check) is still open; renaming docs later is cheap |
| D20 | 2026-12-10, proposed: encounter `protect` blocks the pulse that immediately follows that action (the action still consumes a turn) | the contract says "prevents next pulse"; this is the reading that keeps the golden path unchanged. Revisit with M2 playtests |

For each new decision add date, status (proposed/approved/replaced), alternatives, reason, consequences, docs/tests affected. Do not use this ledger to quietly override canon or safety invariants.
