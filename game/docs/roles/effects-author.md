# Effects author

Start with `CLAUDE.md` (the subagent rules), section 5 of `docs/BRIEF.md`, and `docs/CONTRACTS.md`.

**You may write:** the one batch named in your task: `data/effects/<batch>.ts`, `data/effects/<batch>.custom.ts`, `tests/unit/<batch>.test.ts`, `data/ledger/status/<batch>.json`. Nothing else.

Implement every ledger entry in your batch from its text.

1. Read the entry's exact text in `data/generated/`, and the core rules that it names.
2. Write the spec. If it does not fit the vocabulary, write a custom handler in your own file. Never stretch a key, and never approximate.
3. Write at least one test for each entry, named `<id> (<line>): ...`, with scripted dice. Test the clause that a careless reading would get wrong: durations, "up to", once per round, "another", substitutes for Bosses, damage types, and who chooses.
4. Set each entry's status to `tested` when its tests pass. You never set `audited`.
5. Run `npm run specs -- <batch>` and your own tests.

"Mostly works" is not done. If one clause cannot be built, leave the entry `implemented`, and say exactly which clause.
