# Progress

**Read this first after a restart or a compaction.** Then `git log --oneline -20`, then the brief's section for the current phase.

- **Gate reached:** G0 (see `docs/evidence/G0.json`). G1 has its evidence (`docs/evidence/G1.json`, `node tools/codexcheck.ts`).
- **Running (wave 4, from 2026-12-25 08:55 UTC, after a usage limit stopped wave 3 partway):**
  - `heraldry-engine-close`: the rest of the vocabulary (damage, reactions, casting, life, adventure and objects, and a check of queries, checks, movement, and zones), chapters 1 to 5 settled and audited, and the printed Monster AI audited.
  - `heraldry-table-and-rivals`: `src/engine/advice.ts`, `src/game/` with the first screens to play from, the scripted bot and the planner, and hero creation with party building.
  - Everybody works in a lane (`/tmp/heraldry-lanes/`). Copies of the interrupted lanes are in the lead's scratchpad.
- **Finished:** art, fonts, the ink board (`src/board/`), the interface shell (`src/ui/`, `src/save/`, `node tests/e2e/shell.ts`), sound (`src/audio/`), the extractor (`extract/`, `data/generated/`, the ledger), the vocabulary survey of chapters 6 to 10, the adventure layer in `src/scenarios/`, geometry and the 38 boards, the worked two-round example (`tests/golden/worked-example.test.ts`), the resumable simulator (`npm run sim`).
- **Lead, next:** when the vocabulary closes, launch the content waves over the batches of `tools/batches.ts` (`node tools/batches.ts` lists them). First the batches that the 24 ready-made Heroes need, then the rest of chapters 6 to 9. Every author works in a lane (`tools/lane.sh open <name>`, `sync`, `land`), so that a half-finished edit never breaks the live tree. Then gates 1 and 2.
- **Known problems:** none that block.

## Facts about this container

- `git push` to `main` works. `gh api` (REST) only.
- Chromium is at `/opt/pw-browsers/chromium`; Firefox and WebKit were installed with `npx playwright install firefox webkit` and `install-deps`.
- `/mnt/project-files/` does not exist. Builds go to the private artifact.
- Four cores: `HS_WORKERS` limits test workers during a fan-out.
