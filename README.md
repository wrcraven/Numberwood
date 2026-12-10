# Original woodland adventure — Claude Code project package

This is a **complete design and development-context starter repository**, not an implemented video game. It unifies an adaptive mathematics RPG, an original serialized woodland fantasy, and an explorable 3D construction/village simulator. Browser-first, elementary K–6, phones/tablets/computers. No final product name selected.

## Start here
1. Extract this ZIP into a new dedicated folder. Keep the hidden `.claude/` directory. If you already have a game repository, copy the package into its root only after comparing existing files; do not blindly overwrite existing instructions or source.
2. Open the folder/repository in Claude Code (terminal, desktop or supported cloud repository workspace). For terminal use, `cd` into the folder and run `claude` if installed. Initialize git if you want version tracking and no repository exists; keep source/design files under version control. For a cloud project, first upload the extracted files to a repository you control, then attach that repository. Merely adding a ZIP to a chat or knowledge collection does not set up the repository instructions or skills.
3. Paste the complete text of `START_HERE_PROMPT.md` into the first Claude Code session. The root `CLAUDE.md` is project instructions; design files are read on demand. If your client exposes project instructions as a separate text field, use the contents of `CLAUDE.md` there as well, and keep the repository files accessible. Do not paste the entire 2,000+ line original context into every conversation.
4. Allow installation/build/test actions when appropriate; review requested commands. Use the normal permission mode; do not bypass permissions. No secrets, accounts, production deployment, external services or broad shell permissions needed. Project skills are available in supported clients; if not, open their `SKILL.md` manually. Cloud execution may handle settings differently; no custom settings file or hooks are required. Use a capable coding/reasoning model available to you; choose higher reasoning for architectural and math-review work if supported, not hard-coded model names.
5. Review M0 results; then use `/implement-milestone` or the manual instructions to continue. Keep `planning/STATUS.md` current across sessions. Ask Claude to read it at the start of a fresh session. Do not approve mass generation of all eight arcs before the vertical slice works.

## Files and authority
| File | What it controls |
|---|---|
| CLAUDE.md | Always-on concise working instructions |
| GAME_SPECIFICATION.md | Unified product design and source precedence |
| START_HERE_PROMPT.md | Bootstrap prompt to paste into the first Claude Code session |
| WORLD_BIBLE.md | Original creative framework, byte-for-byte preserved |
| reference/ORIGINAL_RPG_SPECIFICATION.md | Original comprehensive RPG/education source, byte-for-byte preserved; superseded where unified spec conflicts |
| design/CONSTRUCTION.md | Grid, permissions, blueprints, creative building, village |
| design/LEARNING_ENGINE.md | Exact math, adaptation, evidence, retention, feedback |
| design/NARRATIVE.md | Proposed first arc/chapter, eight-arc mapping, quest contract |
| design/TRANSMEDIA.md | Shared game/book/audio/video canon and independence |
| design/VERTICAL_SLICE.md | First playable journey and precise acceptance tests |
| design/TECHNICAL_ARCHITECTURE.md | Stack, modular boundaries, persistence, test scripts |
| design/EXPERIENCE.md | Original visual/audio identity, UX and device targets |
| design/QUALITY_AND_SAFETY.md | Safety, learning efficacy and release gates |
| content/STARTER_SKILLS.json | Proposed seed skill graph, not full curriculum |
| content/SLICE_CONTRACT.json | Proposed numeric blueprint, water and encounter fixtures |
| content/SOURCE_HASHES.json | SHA-256 hashes the validator uses to confirm the preserved originals are unchanged |
| planning/ROADMAP.md | Dependency-ordered milestones |
| planning/STATUS.md | Current state and evidence |
| planning/DECISIONS.md | Proposed integration choices and future approvals |
| .claude/skills/ | Four reusable development/review workflows |
| validate_package.py | Optional standard-library design-fixture verification |
| REFERENCES.md | Research and source provenance |

## Verify the context package
Optional: run `python3 validate_package.py` from root (Python 3.9+). This verifies expected files, source hashes, JSON graph references and slice arithmetic. It does NOT build or validate a game, certify curriculum alignment, validate the Claude Code runtime, or test devices. App scripts in the design are to be implemented during M0. Do not expect `npm run dev` to work until bootstrap is complete.

## Run the prototype (M0)
Node 22.12 or newer. `npm ci`, then `npm run dev` and open the printed local address. `npm run check` runs typecheck, lint, unit tests, content validation and a production build; `npm run test:e2e` runs the browser checks (first time on a new machine: `npx playwright install chromium`). Saves live only in the browser's IndexedDB; nothing is sent anywhere. See `planning/STATUS.md` for what is verified.

## First deliverable
A child can explore a small inhabited woodland, understand a damaged bridge, solve an appropriately challenging math problem, place all 12 physical bridge pieces, see a resident cross, build freely on their own plot, restore a water wheel, calm an unstable device, befriend a moss carrier and see the repaired village persist after reload. First arc expands only after this journey is enjoyable and robust.
