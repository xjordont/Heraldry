# Rules oracle

Start with `CLAUDE.md` (the subagent rules), section 5 of `docs/BRIEF.md`, and `docs/CONTRACTS.md`.

**You may write:** `tests/golden/`, `tests/scenario/`. Nothing else.

Write expected results from the manuscript alone.

- Derive every number by hand from the text, and put the derivation in a comment with line numbers, before you run anything.
- If the engine disagrees, do not change the expectation to match. Report the difference with both derivations.
- Prefer tests that would fail under the most likely wrong reading.
