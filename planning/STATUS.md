# Current implementation status

**State:** M0 foundation built and passing its gate in a cloud container (desktop Chromium + phone emulation). Not yet tried on a real phone or tablet. Art is procedural PROTOTYPE art.
**Current milestone:** M0 gate met (2026-12-10). M1 not started.
**Next task (M1 task 1):** bridge story beats and journal: add the beaver inventor at the workshop door, the first quest record (available → active → planning) and a journal entry for the inspected 2 × 6 gap, saved in the same versioned save. Then the adaptive planning question (M1 task 2) using `src/domain/learning/sliceVariants.ts`.

## M0 evidence (2026-12-10, branch `claude/project-thread-mxkh60`, local commits only, not pushed)
- **Scope delivered:** Vite + TypeScript app (`index.html`, `src/`), pure domain modules (`src/domain/{math,learning,magic,world}`), persistence (`src/persistence`), authored region + materials (`src/content`), Three.js view (`src/render`), input (`src/input`), DOM HUD (`index.html`, `src/ui/styles.css`), content validator (`scripts/validate-content.ts`), unit tests (`src/**/*.test.ts`), browser tests (`tests/e2e/m0.spec.ts`).
- **What can be played:** walk a round animal avatar around a small woodland (keyboard, or touch joystick on touch screens); drag to orbit, zoom/turn buttons; jump; step up one block; fall into the stream and get returned to the bank; inspect the broken crossing, the plot sign and the workshop door; open Build, pick timber/stone/moss/clay, tap or keyboard-move a target on the personal plot, place and remove blocks, walk on and collide with them; leave and reload and find the same blocks. Placing anywhere else is refused with a child-friendly reason. Settings: reduce motion, keyboard help.
- **Commands run and results:**
  - `npm run typecheck` (tsc 6.0.3 strict): pass
  - `npm run lint` (ESLint 10, domain may not import three/DOM/Date): pass
  - `npm run test` (Vitest): 8 files, 107 tests pass
  - `npm run validate:content`: pass (27 acyclic skills; bridge/wheel variant prompts and answers regenerated from parameters match SLICE_CONTRACT exactly; encounter golden path ends vitality 42 / energy 0 / reservoir 9; XP 40+40+60+20 = 160; bridge gap 12 empty cells flush with both banks; plot 8 × 8 × 8 free of scenery)
  - `npm run build`: pass, JS 598 kB (155 kB gzip), CSP present, no test hooks in production bundle
  - `npm run test:e2e` (Playwright 1.63.0, Chromium with SwiftShader): 13 passed, 2 skipped by design (keyboard-only build test runs on desktop only), projects desktop 1280×800, phone portrait 390×844 and phone landscape 844×390 with touch
  - `python3 validate_package.py`: PASS
- **Browser checks cover:** scene draws (distinct colour count), all HUD controls inside the viewport and ≥ 44 px, no console errors, no requests to other hosts; keyboard and touch joystick movement; tap-to-target on the real canvas (asserted the spot is not under a panel), place, save indicator, invalid edit in the stream refused with message and no state change, reload restores the same block; remove + reload; inspect crossing dialog.
- **Screenshots inspected** (desktop, phone portrait, phone landscape; start, building, crossing): layout fits in both orientations; build panel docks at the bottom in portrait and as a right column in short landscape, and the camera re-centres on the build target so the plot is not hidden under the panel.
- **Not verified:** real iOS Safari / Android Chrome / tablets, real GPU performance and frame rate, screen readers, WebGL context-loss recovery (handler written, not exercised), IndexedDB quota and second-tab conflict in a real browser (covered only by unit tests with an in-memory backend), sound (none yet).
- **Known issues / gaps:** prototype art only (no NPCs yet); foreground trees can block the camera (no camera occlusion handling); build target coordinates text is plain; free-build undo/redo, rotation UI and the bridge project are M1; Three.js bundle not code-split; Playwright browsers on a new machine need `npx playwright install chromium`.
- **Decisions:** D14–D20 in `planning/DECISIONS.md` (toolchain pins, region geometry/bridge transform, water rescue, edit model, test hooks/CSP, working title, protect rule).

## Commands
`npm ci` · `npm run dev` · `npm run check` (typecheck, lint, unit, content, build) · `npm run test:e2e` · `npm run preview`
