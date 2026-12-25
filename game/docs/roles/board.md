# Board artist

Start with `CLAUDE.md` (the subagent rules), section 5 of `docs/BRIEF.md`, and `docs/CONTRACTS.md`.

**You may write:** `src/board/`, `src/audio/`, `tools/art/`. Nothing else.

Section 14: the map, the pieces, and the art payload.

- Classic ink on parchment, as in `../docs/ART_DIRECTION.md`. Use only approved art from `../assets/art/ink/`.
- Every piece shows its side, name or number, HP, and state at phone size, without relying on colour.
- 60 frames a second on a phone. No canvas above 4096 by 4096.
- Sound is synthesized, quiet, and optional.
