# Progress

**Read this first after a restart or a compaction.** Then `git log --oneline -20`, then the brief's section for the current phase.

- **Gate reached:** G1. G2 passes every check but one (`npm run gate -- 2`, 2026-12-25 16:15 UTC): 146 of 149 entries are audited, and `rule.1-5-1`, `rule.4-5`, and `rule.5-8.death` need a second auditor, because the first one corrected them.
- **Running (wave 6, from 16:42 UTC):** `heraldry-sweep` (`wf_a7d1d3c4-681`, `wf/sweep.js`) does the first jobs below, and `heraldry-content` (`wf_63a6bae4-cbc`, `wf/content.js`) writes class-5 (Psion and Trickster: the author before had put the Wizard of class-4 there), learn, basic, heroes, poison-1, and poison-2. The wave is sized for what this usage window still holds; after 18:50 UTC comes the large one. Ledger: 1,205 of 3,764 audited. The full suite passes, except the odds test below.
- **First jobs of the next wave:**
  1. `fix:odds`: two oracle tests in `tests/unit/advice.test.ts` fail, and they are right. They measured stand-in Powers until the real ones came. The preview (`src/engine/odds.ts`, `preview.ts`, `advice.react`) leaves out damage that a talent adds after the hit (Embervow about 2 more, Ironscar, Oathscale, Hearthbell) and what may keep a target above 0 HP (Sootfinger). The two tests take about five minutes: put them in a file of their own.
  2. One sweeping auditor for the entries that a closer or an auditor corrected: list them with status `tested` in `data/ledger/status/` (about 40, the three of G2 first), and `monsters-basic` (62).
  3. Engine gaps: casting (`arcane-rebound`, `chaotic-echo`), `tobj.defend-the-innocent` (16094), `jny.mire.19`, `town.accept-contract`, and `rule.11-2-1`. The Finale has `rounds: Infinity`, which `src/game/battle.ts` and `brief.ts` would print. `tools/checkspecs.ts` does not read `.scn.ts` files yet.
  4. Audit of adventure-1 and adventure-2 (53 entries). poison-1 is written (20 entries) and needs tests and an audit.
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
