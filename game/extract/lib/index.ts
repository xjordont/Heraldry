// Everything a module needs: import { ... } from '../lib/index.ts'. A module is one file in extract/modules/, named as it
// calls itself. See extract/modules/traits.ts for a small one. Readers that several modules share are in extract/parse/, and
// the types of every file that they write are in src/data/gen.ts.
//
//   find     ctx.sec('7.7'), child(s, 'Name' | /re/), subtree(s), allBlocks(s), ctx.at(line)
//   read     onlyTable(s), tables(s), records(table, header), fields(block), fieldMap(block), labelled(text)
//   parse    parseDice, parseDmg, findDmg, parseWeaponDamage, parseReq, parseTraits, parseCost, parseSize, num, rollRange
//   check    expectCount, checkRolls, must, fail, IdSet (every failure names a manuscript line)
//   build    entry, entryOf (several runs of lines), ledger(kind, entries), slug, titleSlug
//   prose    proseRules(ctx, section, { skip, owned }) makes 'rule.*' entries; return them as `rules`
//
// While you work: node extract/run.ts --only <name> --orphans <section>
export * from './blocks.ts';
export * from './context.ts';
export * from './dice.ts';
export * from './error.ts';
export * from './inline.ts';
export * from './json.ts';
export * from './prose.ts';
export * from './sections.ts';
export * from './slug.ts';
export * from './source.ts';
export * from './table.ts';
