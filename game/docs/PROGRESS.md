# Progress

**Read this first after a restart or a compaction.** Then `git log --oneline -20`, then the brief's section for the current phase.

- **Gate reached:** G1 (`docs/evidence/G1.json`). G2 waits for 51 audits of chapters 2 to 5, the 24 ready-made Heroes (they need the content batches), and the evidence `properties` and `activation`.
- **Running (wave 5, from 2026-12-25 13:57 UTC).** Everybody works in a lane (`/tmp/heraldry-lanes/`), so the live tree always compiles. The scripts are in the lead's scratchpad (`wf/*.js`). A usage limit stopped waves 3 and 4 partway; whatever had landed was kept.
  - `heraldry-foundations` (`wf_21611199-a2d`, `wf/rest.js`): the rest of the vocabulary, the printed Monster AI, the last audits of chapters 2 to 5, hero creation, ancestries, the scripted bot, the first screens, a model scenario with `docs/SCENARIOS.md`, the town and finale of the campaign with their audits, and at the end the handbook of the vocabulary shortened.
  - `heraldry-content` (`wf_8073bda7-1d2`, `wf/content.js`): the batches that the 24 ready-made Heroes need (backgrounds, general, class-*, summons, armour, gear, casting, the first batch of each tradition, potion-1, scroll-1).
- **Usage is the scarce resource.** A five-hour window (they reset at 13:50, 18:50, 23:50 UTC, and so on) holds about 115 million weighted tokens, whatever the pace. Rules that keep the cost down: lean agents only (`agentType: 'publication-engineer'`, 10,500 tokens at the start instead of 78,000), authors on the faster tier with an auditor on the stronger one, two batches for one author, `docs/AUTHOR.md` with `node tools/pack.ts <batch>` and nothing else to read, and long simulations as shell jobs, which cost nothing.
- **Finished:** art, fonts, the ink board (`src/board/`), the interface shell (`src/ui/`, `src/save/`, `node tests/e2e/shell.ts`), sound (`src/audio/`), the extractor (`extract/`, `data/generated/`, the ledger), the vocabulary survey of chapters 6 to 10, the adventure layer in `src/scenarios/`, geometry and the 38 boards, the worked two-round example (`tests/golden/worked-example.test.ts`), the resumable simulator (`npm run sim`).
- **Handoff to a lower effort setting (asked for by the owner on 2026-12-25).** When both workflows of wave 5 have finished and their work is committed, the lead stops once and tells the owner that it is a good moment to switch. No new wave starts before that. Afterwards the lead goes on from "Lead, next" without asking anything. What to know:
  - Agents set their own model and effort in the scripts, so the switch changes only the lead.
  - Reports of the agents: scratchpad `open/w5_*.json` and the journals of the two runs. Rulings in them still have to be compared with `docs/RULINGS.md` and added from R-267 on.
  - Evidence of G2: `node tools/evidence.ts 2` on a quiet machine, then `npm run gate -- 2`.
  - Commit with the scratchpad's `ci.sh "message" game/src game/tests game/docs game/data game/tools`, only when `npx tsc --noEmit -p .` is clean. Costs: `cost.py <run>`.
- **Lead, next:** after this wave, run `python3 words.py` (scratchpad) to put the new words into the packs, write the evidence of G2, and launch the rest of chapters 7 to 9 with `wf/content.js` (role `monster` for Monsters), then the scenarios (role `scenario`), then the planner of the rival (its assignment is in `wf/table-rivals.js`), a critic and a playtester of the first screens, and the campaign's bot (`wf/campaign.js`).
- **Known problems:** none that block.

## Facts about this container

- `git push` to `main` works. `gh api` (REST) only.
- Chromium is at `/opt/pw-browsers/chromium`; Firefox and WebKit were installed with `npx playwright install firefox webkit` and `install-deps`.
- `/mnt/project-files/` does not exist. Builds go to the private artifact.
- Four cores: `HS_WORKERS` limits test workers during a fan-out.
