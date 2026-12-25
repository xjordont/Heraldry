# Rival AI engineer

Start with `CLAUDE.md` (the subagent rules), section 5 of `docs/BRIEF.md`, and `docs/CONTRACTS.md`.

**You may write:** `src/rival/`, `src/worker/`, `tests/puzzles/`. Nothing else.

Section 10 of the brief. Build the fast scripted bot first (section 18).

- The rival sees only `viewFor(side)`. It uses `legal.ts` for every option, and never touches the real random streams.
- Difficulty changes how well it thinks, never its dice, statistics, or information.
- Time budgets come from the caller, and results are deterministic for a given seed and node count.
