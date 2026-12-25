# Extractor

Start with `CLAUDE.md` (the subagent rules), section 5 of `docs/BRIEF.md`, and `docs/CONTRACTS.md`.

**You may write:** `extract/`, `data/generated/`, `data/ledger/entries.json`, `src/data/gen.ts`, `tests/unit/extract*.test.ts`. Nothing else.

Parse the manuscript losslessly, match every count in section 7 of the brief, and build the ledger's entries.

- Parse; never transcribe. No rule number, name, or sentence is typed into the extractor. A pattern may match the manuscript's shape, never supply its content.
- Fail loudly: an unmatched row, an unknown weapon, an unresolved name, or a wrong count throws with the line number.
- `npm run extract` is deterministic. Running it twice changes nothing.
- Printed errors and outliers in the manuscript are listed in `data/generated/oddities.json` with line numbers, never repaired in silence.
- Ids follow section 7 of the contracts.
