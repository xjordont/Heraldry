# Progress

**Read this first after a restart or a compaction.** Then `git log --oneline -20`, then the brief's section for the current phase.

- **Gate reached:** G0 (see `docs/evidence/G0.json`).
- **Running (wave 2, started 2026-12-25):**
  - `heraldry-geometry-and-maps`: last stage, `src/setup/{mapgen,terrain}.ts` and `data/generated/maps.json`.
  - `heraldry-look-and-shell`: `src/board/`, `src/ui/`, `src/save/`, `tools/art/`.
  - `heraldry-core-rules`: tests of chapters 1 to 5 in `tests/golden/`, and corrections in `src/engine/`.
  - `heraldry-monster-ai`: `src/monsters/`, the `ai` frame.
- **Finished:** the extractor (`extract/`, `data/generated/`, the ledger), the vocabulary survey of chapters 6 to 10.
- **Lead:** the adventure layer in `src/scenarios/` (setup, judge, clocks, treasure, objects), with *The Broken Courier* and *The Courier's Strongbox* as models. Next, the vocabulary requests of the survey go into the engine once, in general form. Then the content batches for G3 and G4.
- **Known problems:** none that block.

## Facts about this container

- `git push` to `main` works. `gh api` (REST) only.
- Chromium is at `/opt/pw-browsers/chromium`; Firefox and WebKit were installed with `npx playwright install firefox webkit` and `install-deps`.
- `/mnt/project-files/` does not exist. Builds go to the private artifact.
- Four cores: `HS_WORKERS` limits test workers during a fan-out.
