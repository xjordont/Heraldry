# Progress

**Read this first after a restart or a compaction.** Then `git log --oneline -20`, then the brief's section for the current phase.

- **Gate reached:** G0 (see `docs/evidence/G0.json`). G1 has its evidence (`docs/evidence/G1.json`, `node tools/codexcheck.ts`).
- **Running (wave 4, from 2026-12-25 08:57 UTC, after a usage limit stopped wave 3 partway).** Everybody works in a lane (`/tmp/heraldry-lanes/`), so the live tree always compiles. The scripts are in the lead's scratchpad (`wf/*.js`).
  - `heraldry-engine-close` (`wf_00735643-a59`): the rest of the vocabulary (damage, reactions, casting, life, adventure and objects, and a check of queries, checks, movement, and zones), chapters 1 to 5 settled and audited, the printed Monster AI audited, a model scenario with `docs/SCENARIOS.md`, and performance.
  - `heraldry-table-and-rivals` (`wf_c2ef6781-49a`): `src/engine/advice.ts`, `src/game/` with the first screens to play from, the scripted bot and the planner, hero creation with party building, and the treasure tables closed.
  - `heraldry-content` (`wf_a36fd28d-0f6`): a pilot of two content batches (weapons, ancestries) with lean authors.
  - `heraldry-campaign` (`wf_09e81677-65c`): chapter 11, from the core to a bot that plays whole campaigns.
- **Usage is the scarce resource.** A five-hour window holds about 130 million weighted tokens, and an ordinary subagent starts with 78,000 tokens of context. A lean one (`agentType: 'publication-engineer'`, `model: 'opus'`) starts with 10,500. Give lean agents `docs/AUTHOR.md` and `node tools/pack.ts <batch>`, and nothing else to read.
- **Finished:** art, fonts, the ink board (`src/board/`), the interface shell (`src/ui/`, `src/save/`, `node tests/e2e/shell.ts`), sound (`src/audio/`), the extractor (`extract/`, `data/generated/`, the ledger), the vocabulary survey of chapters 6 to 10, the adventure layer in `src/scenarios/`, geometry and the 38 boards, the worked two-round example (`tests/golden/worked-example.test.ts`), the resumable simulator (`npm run sim`).
- **Lead, next:** when the vocabulary closes, launch the content waves over the batches of `tools/batches.ts` (`node tools/batches.ts` lists them). First the batches that the 24 ready-made Heroes need, then the rest of chapters 6 to 9. Every author works in a lane (`tools/lane.sh open <name>`, `sync`, `land`), so that a half-finished edit never breaks the live tree. Then gates 1 and 2.
- **Known problems:** none that block.

## Facts about this container

- `git push` to `main` works. `gh api` (REST) only.
- Chromium is at `/opt/pw-browsers/chromium`; Firefox and WebKit were installed with `npx playwright install firefox webkit` and `install-deps`.
- `/mnt/project-files/` does not exist. Builds go to the private artifact.
- Four cores: `HS_WORKERS` limits test workers during a fan-out.
