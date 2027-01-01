# The video game build (`game/`)

This folder is the digital edition of the rulebook: one HTML file, built from the manuscript. The brief is `docs/BRIEF.md`.

## If you are a subagent

These rules override the repository's instruction to commit.

- Make no Git writes: no commit, push, stash, reset, checkout, or branch. The lead commits.
- Write no `production/STATE.md` entry, and nothing outside `game/`.
- Write only the paths your task assigns. If you need another file changed, say so in your report.
- Ask nothing. Choose the most conservative reading, and report it as a ruling with its line number.
- Read `docs/BRIEF.md` section 5 before you touch a rule, then `docs/CONTRACTS.md`, then your role in `docs/roles/`.
- Take every number, name, and sentence of rules from `../source/Heraldry_RC534.md` (the one that `RC` in `extract/lib/source.ts` names) or `data/generated/`, never from memory or another game.
- Run only your own tests: `npx vitest run tests/unit/<yours>.test.ts`. Ignore errors in other paths, and never fix them.
- Never delete, skip, or loosen a test to make it pass.
- Report in a few lines: done, not done, tests run with results, rulings needed, contract changes requested.

## If you are the lead

- After a compaction or restart, read `docs/PROGRESS.md` first, then `git log --oneline -20`, then the brief's section for the current phase.
- In a new container, run `tools/setup.sh` first.
- Commit by explicit path straight to `main`, and push every commit at once.
- Update `docs/PROGRESS.md` before and after every fan-out.

## Conventions

- TypeScript strict, erasable syntax only (no enums, namespaces, or parameter properties), imports with the `.ts` extension. Node runs the files directly.
- The engine has no DOM, clock, `Math.random`, async, or floating-point rules math.
- Canadian spelling and the Oxford comma everywhere. No em dashes, curly quotes, or typographic ellipses in game text.
