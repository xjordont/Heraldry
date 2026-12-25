# Progress

**Read this first after a restart or a compaction.** Then `git log --oneline -20`, then the brief's section for the current phase.

- **Gate reached:** G0 (see `docs/evidence/G0.json`).
- **Running (waves 2 and 3, started 2026-12-25):**
  - `heraldry-first-playable`: `src/engine/advice.ts` (odds of Reactions and Luck, approach), `src/game/` (sessions, saves, rival at the table), and the screens Learn to Play, Play Now, and Skirmish.
  - `heraldry-core-rules`: tests of chapters 1 to 5 in `tests/golden/`, audits, and corrections in `src/engine/`.
  - `heraldry-monster-ai`: `src/monsters/`, the `ai` frame.
  - `heraldry-vocabulary-extension`: twelve themes of new vocabulary in `src/engine/` and `docs/EFFECTS.md`, then a closing agent.
  - `heraldry-bots-and-parties`: `src/rival/`, `src/worker/`, `src/setup/{create,advance,party}.ts`, treasure and random tables. Its agents work in lanes.
- **Finished:** art, fonts, the ink board (`src/board/`), the interface shell (`src/ui/`, `src/save/`, `node tests/e2e/shell.ts`), sound (`src/audio/`), the extractor (`extract/`, `data/generated/`, the ledger), the vocabulary survey of chapters 6 to 10, the adventure layer in `src/scenarios/`, geometry and the 38 boards, the worked two-round example (`tests/golden/worked-example.test.ts`), the resumable simulator (`npm run sim`).
- **Lead, next:** when the vocabulary closes, launch the content waves over the batches of `tools/batches.ts` (`node tools/batches.ts` lists them). First the batches that the 24 ready-made Heroes need, then the rest of chapters 6 to 9. Every author works in a lane (`tools/lane.sh open <name>`, `sync`, `land`), so that a half-finished edit never breaks the live tree. Then gates 1 and 2.
- **Known problems:** none that block.

## Facts about this container

- `git push` to `main` works. `gh api` (REST) only.
- Chromium is at `/opt/pw-browsers/chromium`; Firefox and WebKit were installed with `npx playwright install firefox webkit` and `install-deps`.
- `/mnt/project-files/` does not exist. Builds go to the private artifact.
- Four cores: `HS_WORKERS` limits test workers during a fan-out.
