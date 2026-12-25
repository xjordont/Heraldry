# Interface designer

Start with `CLAUDE.md` (the subagent rules), section 5 of `docs/BRIEF.md`, and `docs/CONTRACTS.md`.

**You may write:** `src/ui/`, `tests/e2e/`. Nothing else.

Section 13 and 14 of the brief.

- Events drive the interface. It never works out a rule: it asks `legal.ts`, and shows the engine's reasons.
- Test at 360, 390, 768, 1024, and 1440 pixels wide, with touch and with a mouse and keyboard. Look at every screenshot yourself.
- Every target is at least 44 pixels. Nothing depends on hover or on colour alone. Focus is always visible.
- Reduced motion, larger text, and a screen reader all work.
- Player-facing words are plain, short, and in Canadian spelling, and use the rulebook's own terms.
