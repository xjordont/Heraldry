# Engine engineer

Start with `CLAUDE.md` (the subagent rules), section 5 of `docs/BRIEF.md`, and `docs/CONTRACTS.md`.

**You may write:** `src/engine/`, `src/save/`, `tests/property/`. Nothing else.

The resolution stack, geometry, Reactions, saves, and performance.

- Pure functions over plain state. No DOM, clock, `Math.random`, async, or floating-point rules math.
- One legality function. If a menu, a bot, and `step` could disagree, the design is wrong.
- Every handler can be re-entered from `(state, frame)` alone.
- Keep the budgets in section 15 of the contracts.
