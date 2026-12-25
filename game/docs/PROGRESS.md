# Progress

**Read this first after a restart or a compaction.** Then `git log --oneline -20`, then the brief's section for the current phase.

- **Gate reached:** G2 (`npm run gate -- 2`, 2026-12-25 17:47 UTC). Next: G3. Ledger: 1,545 of 3,764 audited.
- **Waves.** Wave 6 landed at 17:50 UTC: Psion, Trickster, learn, basic, heroes, poison-1 and -2, the adventure rules, and the odds. Running since about 18:00: `wf/gaps.js` (17 open gaps, then a second audit of every row that is only `tested`) and `wf/content.js` with monster-rules, universal-1, and universal-2. After 18:50 UTC: monsters-1 to -15 (role `monster`), then items, potions, scrolls, poison-3, and Tier 2 and 3 Powers, then scenarios (role `scenario`), one usage window for each of the three. Beside them: the rival's planner, a critic and a playtester of the first screens for G3, and the campaign's bot.
- **Full suite at 17:55:** 7,829 pass, 6 fail with known causes (the first three jobs in `gaps.js`).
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
