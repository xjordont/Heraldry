# Progress

**Read this first after a restart or a compaction.** Then `git log --oneline -20`, then the brief's section for the current phase.

- **Gate reached:** G2 (`npm run gate -- 2`, 2026-12-25 17:47 UTC). Next: G3. Ledger: 3,133 of 3,764 audited (83.2%); of G4 2,527 of 2,574, and the rest of it is "tested" and needs an independent auditor.
- **Waves.** `wf_76814372-d5a` (all remaining content of chapters 7 to 9) landed, report in the scratchpad's `open/w7_content.json`. Running: `wf_d318024d-819` (`wf/g3.js`, since 18:52 UTC on 2026-12-25: table corrections and the planner of the rival) and `wf_3e5db731-a88` (`wf/content.js`, since 20:42: the first scenarios, scn-greenmark-1 and -2, scn-ashlands-1, sec-greenmark, weather-1 and -2). Do not start them again. If the usage limit stopped them, their lanes stand in `/tmp/heraldry-lanes/`: relaunch the same items after the reset. After them: the other 20 scenario batches, one sweeping auditor for `node tools/coverage.ts --list tested`, the bot of the campaign.
- **Arena (evidence `battles` and `fired` of G4):** `node tools/arena.ts --name a1 --from 1 --to 1200 --workers 2`, then `--report`. It has found a stack overflow (two effects of one name whose strength asks for a score) and a used-up item that still offered its ability; both are corrected and tested. Every kind of entry that never fires has to be explained or tested on its own.
- **Full suite at 20:40:** 11,900 pass, 2 failed; both were tests older than the content that they met, and are corrected. Since then `src/engine/query.ts` changed (`settled`), and 2,959 tests of the engine, items, and Psychic Powers pass.
- **Usage is the scarce resource.** A five-hour window (they reset at 13:50, 18:50, 23:50 UTC, and so on) holds about 115 million weighted tokens, whatever the pace. Rules that keep the cost down: lean agents only (`agentType: 'publication-engineer'`, 10,500 tokens at the start instead of 78,000), authors on the faster tier with an auditor on the stronger one, two batches for one author, `docs/AUTHOR.md` with `node tools/pack.ts <batch>` and nothing else to read, and long simulations as shell jobs, which cost nothing.
- **Finished:** art, fonts, the ink board (`src/board/`), the interface shell (`src/ui/`, `src/save/`, `node tests/e2e/shell.ts`), sound (`src/audio/`), the extractor (`extract/`, `data/generated/`, the ledger), the vocabulary survey of chapters 6 to 10, the adventure layer in `src/scenarios/`, geometry and the 38 boards, the worked two-round example (`tests/golden/worked-example.test.ts`), the resumable simulator (`npm run sim`).
- **Handoff to a lower effort setting (asked for by the owner on 2026-12-25).** The lead stopped once after wave 5 (16:20 UTC) and told the owner that it is a good moment to switch. Afterwards, or after about 20 minutes without an answer, the lead goes on from "Lead, next" without asking anything. What to know:
  - Agents set their own model and effort in the scripts, so the switch changes only the lead.
  - Reports of the agents: scratchpad `open/w5_*.json` and the journals of the two runs. Rulings in them still have to be compared with `docs/RULINGS.md` and added from R-267 on.
  - Evidence of G2: `node tools/evidence.ts 2` on a quiet machine, then `npm run gate -- 2`.
  - Commit with the scratchpad's `ci.sh "message" game/src game/tests game/docs game/data game/tools`, only when `npx tsc --noEmit -p .` is clean. Costs: `cost.py <run>`.
- **Lead, next:** the jobs above, `python3 words.py` (scratchpad) to put the new words into the packs, then the rest of chapters 7 to 9 with `wf/content.js` (role `monster` for Monsters), learn, basic, and heroes, then the scenarios (role `scenario`, `docs/SCENARIOS.md`), the planner of the rival (its assignment is in `wf/table-rivals.js`), a critic and a playtester of the first screens, and the campaign's bot (`wf/campaign.js`).
- **Known problems:** none that block. A test file gets fresh content from `ready()` in `tests/kit.ts`; one that lends a spec must not lend it at import time to others.

## Facts about this container

- `git push` to `main` works. `gh api` (REST) only.
- Chromium is at `/opt/pw-browsers/chromium`; Firefox and WebKit were installed with `npx playwright install firefox webkit` and `install-deps`.
- `/mnt/project-files/` does not exist. Builds go to the private artifact.
- Four cores: `HS_WORKERS` limits test workers during a fan-out.
