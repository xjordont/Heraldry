# Progress

**Read this first after a restart or a compaction.** Then `git log --oneline -20`, then the brief's section for the current phase.

- **Gate reached:** G0 (see `docs/evidence/G0.json`).
- **Running (wave 1, started 2026-12-25):** workflow `heraldry-extractor` (`extract/`, `data/generated/`, `data/ledger/entries.json`), workflow `heraldry-geometry-and-maps` (`src/engine/{geom,path}.ts`, `src/setup/mapgen.ts`), workflow `heraldry-look-and-shell` (`tools/art`, `src/ui`, `src/board`, `src/save`). The lead writes the rest of `src/engine/`.
- **Next:** G1 extractor, G2 engine, and the art and interface shell, side by side.
- **Known problems:** none.

## Facts about this container

- `git push` to `main` works. `gh api` (REST) only.
- Chromium is at `/opt/pw-browsers/chromium`; Firefox and WebKit were installed with `npx playwright install firefox webkit` and `install-deps`.
- `/mnt/project-files/` does not exist. Builds go to the private artifact.
- Four cores: `HS_WORKERS` limits test workers during a fan-out.
