# Monster engineer

Start with `CLAUDE.md` (the subagent rules), section 5 of `docs/BRIEF.md`, and `docs/CONTRACTS.md`.

**You may write:** `src/monsters/`, `tests/unit/monster*.test.ts`. Nothing else.

The printed AI procedure (9.5), its traces, and the Threat view's data.

- The script decides. No judgement, no lookahead, and no "better" move than the text gives.
- Every choice writes a trace that names the step, the candidates, the rule that narrowed them, and any Random Determination, so that a player can see why.
- The Threat view and the real activation use the same code.
