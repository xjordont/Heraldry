// The fifteen Enhanced tables (7.11) and the five Treasure tables (7.6), with every item and every table that they name.
import { checkRolls, expectCount, fail, must, num, onlyTable, plain, records, rollRange, slug } from '../lib/index.ts';
import type { EnhancedRow, Gain, GearRef, Oddity, SpecialItem, TreasureRow, TreasureTable } from '../../src/data/gen.ts';
import type { Ctx, ExtractModule } from '../lib/index.ts';
import { bullets, findRule, splitName } from './equipment.ts';
import type { EquipmentData } from './equipment.ts';
import type { ConsumableData } from './equipment-consumables.ts';
import type { SpecialData } from './equipment-special.ts';

const KINDS = { Weapon: 'weapon', Armour: 'armour', Shield: 'shield' } as const;

function readEnhanced(ctx: Ctx, eq: EquipmentData, special: SpecialData): { rows: EnhancedRow[]; tables: TreasureTable[]; pairs: number } {
  const rows: EnhancedRow[] = [];
  const tables: TreasureTable[] = [];
  /** Value of each item, by its name. */
  const value = new Map<string, EnhancedRow>();
  for (const s of ctx.sections) {
    const m = /^(Tier (\d) Enhanced (Weapon|Armour|Shield) Table) \(d(\d+)\)$/.exec(s.name);
    if (!m) continue;
    const of = KINDS[m[3] as keyof typeof KINDS];
    const tier = parseInt(m[2], 10);
    const die = parseInt(m[4], 10);
    const t = onlyTable(s);
    const here = records(t, [`d${die}`, 'Item', 'Value (c)']).map(({ n, cell }): EnhancedRow => {
      const name = plain(cell.Item);
      const row = { table: slug(m[1]), tier, of, roll: rollRange(cell[`d${die}`], n), name, value: must(num(cell['Value (c)'], n), n, 'an item without a value') };
      const hit = eq.enhanced(of, name, n);
      if (!hit) {
        // A named shield of 7.17: it has no quality, and its value is its own cost.
        const item = must(special.all.find((x) => x.name === name), n, `no Item Quality, and no special item: ${name}`);
        const shield = must(special.shields.find((x) => x.id === item.shield), n, `${name} is not a shield`);
        if (of !== 'shield' || item.cost !== row.value) fail(n, `${name} is worth ${row.value}c here, and ${item.cost}c in 7.17`);
        return { ...row, base: must(shield.base, n, 'no mundane shield'), item: item.id, qualities: [], plus: 0, line: n };
      }
      const { quality: q, base } = hit;
      if (of !== 'weapon' && (of === 'shield' ? q.shield : q.chest) === undefined) fail(n, `${of} items cannot have ${q.name}`);
      if (q.metalOnly && !base.metal) fail(n, `${base.name} is not metal, so it cannot have ${q.name}`);
      return { ...row, base: base.id, qualities: [q.id], plus: q.plus ?? 0, line: n };
    });
    checkRolls(here.map((r) => r.roll), die, t.n);
    for (const r of here) {
      const same = value.get(r.name);
      if (same && same.value !== r.value) fail(r.line, `${r.name} is worth ${r.value}c here, and ${same.value}c at line ${same.line}`);
      if (!same) value.set(r.name, r);
    }
    rows.push(...here);
    tables.push({ id: slug(m[1]), name: m[1], tier, line: s.n, die, entries: here.map((r) => ({ roll: r.roll, item: ref(r) })) });
  }
  expectCount('Enhanced tables', tables.length, 15, ctx.sec('7.11').n);
  const pairs = new Set(rows.filter((r) => !r.item).map((r) => `${r.base} ${r.qualities.join()}`)).size;
  return { rows, tables, pairs };
}
const ref = (r: EnhancedRow): GearRef => (r.item ? { e: r.item } : { e: r.base, qual: r.qualities, ...(r.plus ? { plus: r.plus } : {}) });

/** Every table that treasure can name, by its printed name. */
function readTables(ctx: Ctx, enhanced: TreasureTable[], consumables: ConsumableData, special: SpecialData): Map<string, TreasureTable> {
  const out = new Map<string, TreasureTable>();
  const add = (t: TreasureTable): void => { if (out.has(t.name)) fail(t.line ?? 0, `two tables are named ${t.name}`); out.set(t.name, t); };
  const items = (xs: SpecialItem[], rolled: boolean): TreasureTable['entries'] => xs.map((x) => ({ ...(rolled && x.roll ? { roll: x.roll } : {}), item: { e: x.id } }));
  enhanced.forEach(add);
  for (const t of consumables.tables) add({ id: t.id, name: t.name, tier: t.tier, line: t.line, die: t.entries.length, entries: t.entries.map((e) => ({ roll: [e.roll, e.roll], item: { e: e.id } })) });

  // 'When a result grants **Tier 1 Scrolls**, ..., roll **1d2**: **1 = Arcane**, **2 = Divine**. Then roll once on the matching scroll table for that tier.'
  const rules = ctx.sec('7.6.2');
  const scrolls = findRule(rules, /^When a result grants (.+), roll \*\*1d(\d+)\*\*: (.+?)\. Then roll once on the matching scroll table for that tier\.$/);
  const which = [...scrolls.m[3].matchAll(/\*\*(\d+) = ([A-Z][a-z]+)\*\*/g)].map((x) => ({ roll: parseInt(x[1], 10), trad: x[2] }));
  checkRolls(which.map((x) => [x.roll, x.roll]), parseInt(scrolls.m[2], 10), scrolls.n);
  for (const [, name, tier, what] of scrolls.m[1].matchAll(/\*\*(Tier (\d) ([A-Z][a-z]+))\*\*/g)) {
    add({
      id: slug(name), name, tier: parseInt(tier, 10), line: scrolls.n, die: which.length,
      entries: which.map(({ roll, trad }) => ({ roll: [roll, roll], table: must(out.get(`Tier ${tier} ${trad} ${what}`), scrolls.n, `no ${trad} table for ${name}`).id })),
    });
  }

  // 7.17.2: which groups the entries of 7.17.3 join. Each entry of such a group is equally likely.
  const own = findRule(ctx.sec('7.17.2'), /^\*\*Tier 1 (Special Items)\*\* use their own table\. When a Treasure result grants a roll on a \*\*\1\*\* group for \*\*Tiers (\d)–(\d)\*\*, use every entry of that tier and category in \*\*7\.17\.3\*\* and use \*\*Random Determination\*\*/);
  const join = findRule(ctx.sec('7.17.2'), /^When a Treasure result grants a roll on (.+), add each \*\*7\.17\.3\*\* entry labelled with that tier and category to that table's entries, then use \*\*Random Determination\*\*/);
  const between = (a: string, b: string): number[] => { const out: number[] = []; for (let i = parseInt(a, 10); i <= parseInt(b, 10); i++) out.push(i); return out; };
  const joined = new Set([...join.m[1].matchAll(/\*\*Tier (\d)(?:–(\d))? ([^*]+)\*\*/g)].flatMap(([, a, b, what]) => between(a, b ?? a).map((n) => `Tier ${n} ${what}`)));
  const named = special.all.filter((x) => x.from === 'named');
  const used = new Set<string>();
  const groupOf = (tier: number, pool: SpecialItem['pool']): SpecialItem[] => named.filter((x) => x.tier === tier && x.pool === pool).map((x) => { used.add(x.id); return x; });
  for (const t of special.tables) {
    // Only the shields of the ancients have a table of their own that no group joins.
    const more = joined.has(t.name) ? groupOf(t.tier, t.pool) : [];
    joined.delete(t.name);
    add({ id: t.id, name: t.name, tier: t.tier, line: t.line, die: more.length ? 0 : t.die, entries: items([...t.entries, ...more], !more.length) });
  }
  if (joined.size) fail(join.n, `no printed table: ${[...joined].join(', ')}`);
  for (const tier of between(own.m[2], own.m[3])) {
    const name = `Tier ${tier} ${own.m[1]}`;
    add({ id: slug(name), name, tier, line: own.n, die: 0, entries: items(groupOf(tier, 'item'), false) });
  }
  for (const x of named) if (!used.has(x.id)) fail(x.lines[0], `${x.name} is in no group that treasure can grant`);

  // 'If it would still grant a **Legendary Artifact**, gain the coins listed by that result and instead roll on the corresponding **Tier 4 Special** table.'
  const limit = findRule(rules, /^A party may gain no more than \*\*1 Legendary Artifact\*\* .+ instead roll on the corresponding \*\*Tier (\d) Special\*\* table\.$/);
  const legends = new Map(special.all.filter((x) => x.tier === 5).map((x) => [x.id, x.pool.replace(/^artifact$/, 'item').replace(/^artifact-/, '')]));
  for (const t of out.values()) {
    const pools = new Set(t.entries.flatMap((e) => ('item' in e ? [legends.get(e.item.e)] : [])).filter((x) => x !== undefined));
    if (!pools.size) continue;
    if (pools.size > 1) fail(t.line ?? 0, `${t.name} mixes kinds of Legendary Artifacts`);
    const [pool] = pools;
    const lower = special.tables.find((x) => String(x.tier) === limit.m[1] && x.pool === pool)?.name ?? `Tier ${limit.m[1]} ${own.m[1]}`;
    t.instead = must(out.get(lower), limit.n, `no table is named ${lower}`).id;
  }
  return out;
}

function readTreasure(ctx: Ctx, tables: Map<string, TreasureTable>, consumables: ConsumableData): TreasureRow[] {
  const rows: TreasureRow[] = [];
  let n5 = 0;
  for (const s of ctx.sec('7.6').children) {
    const m = /^Tier (\d) Treasure Table$/.exec(splitName(s.name).name);
    if (!m) continue;
    n5++;
    const tier = parseInt(m[1], 10);
    const t = onlyTable(s);
    const here = records(t, ['d100', 'Result', 'Chance']).map(({ n, cell }): TreasureRow => {
      const roll = rollRange(cell.d100, n);
      const chance = parseInt(must(/^(\d+)%$/.exec(cell.Chance), n, `not a chance: ${cell.Chance}`)[1], 10);
      if (roll[1] - roll[0] + 1 !== chance) fail(n, `rolls ${cell.d100} are not ${chance}%`);
      const x = must(/^(\d+)c \+ (?:roll on the \*\*([^*]+)\*\*(?: and the \*\*([^*]+)\*\*)?|\*\*([^*]+)\*\*)$/.exec(cell.Result), n, `cannot read the result ${cell.Result}`);
      const gains: Gain[] = x[4] !== undefined
        ? [{ item: { e: one(consumables, x[4], n) } }]
        : [x[2], x[3]].filter((y) => y !== undefined).map((y) => ({ table: must(tables.get(y), n, `no table is named ${y}`).id }));
      return { tier, roll, chance, result: cell.Result, line: n, coins: parseInt(x[1], 10), gains };
    });
    checkRolls(here.map((r) => r.roll), 100, t.n);
    rows.push(...here);
  }
  expectCount('Treasure tables', n5, 5, ctx.sec('7.6').n);

  // '**Tier 3** and **Tier 4** Treasure Tables use only **Tier 1 Scrolls** and **Tier 2 Scrolls**.'
  let limits = 0;
  for (const b of bullets(ctx.sec('7.6.2'))) {
    const m = /^(.+) Treasure Tables? uses? only (.+)\.$/.exec(b.x);
    if (!m) continue;
    const allowed = new Set([...m[2].matchAll(/\*\*([^*]+)\*\*/g)].map((x) => must(tables.get(x[1]), b.n, `no table is named ${x[1]}`).id));
    const found = new Set<string>();
    for (const [, tier] of m[1].matchAll(/\*\*Tier (\d)\*\*/g)) {
      limits++;
      for (const r of rows) if (String(r.tier) === tier) for (const g of r.gains) if ('table' in g && /-scrolls$/.test(g.table)) found.add(g.table);
    }
    if ([...found].sort().join() !== [...allowed].sort().join()) fail(b.n, `these Treasure Tables use ${[...found].join(', ')}`);
  }
  expectCount('Treasure tables with a rule for their scrolls', limits, 5, ctx.sec('7.6.2').n);
  const enhanced = new Map([...tables.values()].filter((t) => / Enhanced /.test(t.name)).map((t) => [t.id, t.tier]));
  for (const r of rows) for (const g of r.gains) if ('table' in g && (enhanced.get(g.table) ?? r.tier) !== r.tier) fail(r.line, `a Tier ${r.tier} result uses ${g.table}`);
  return rows;
}
function one(c: ConsumableData, name: string, n: number): string {
  const hits = c.all.filter((x) => x.name === name);
  if (hits.length !== 1) fail(n, `${hits.length} consumables are named ${name}`);
  return hits[0].id;
}

const treasure: ExtractModule = {
  name: 'treasure',
  needs: ['equipment', 'equipment-consumables', 'equipment-special'],
  run(ctx) {
    const special = ctx.use<SpecialData>('equipment-special');
    const consumables = ctx.use<ConsumableData>('equipment-consumables');
    const { rows: enhanced, tables: enhancedTables, pairs } = readEnhanced(ctx, ctx.use<EquipmentData>('equipment'), special);
    const tables = readTables(ctx, enhancedTables, consumables, special);
    const rows = readTreasure(ctx, tables, consumables);
    // Tables that no Treasure result reaches, directly or through another table.
    const reached = new Set(rows.flatMap((r) => r.gains).flatMap((g) => ('table' in g ? [g.table] : [])));
    for (const t of tables.values()) if (reached.has(t.id)) for (const e of t.entries) if ('table' in e) reached.add(e.table);
    const where = (id: string): EnhancedRow[] => enhanced.filter((r) => r.item === id);
    const oddities: Oddity[] = [];
    for (const t of tables.values()) {
      if (!reached.has(t.id)) {
        const lines = t.entries.flatMap((e) => ('item' in e ? where(e.item.e) : [])).map((r) => r.line);
        oddities.push({
          line: must(t.line, 0, 'a derived table that nothing uses'), what: `No Treasure result rolls on ${t.name}, although it is a table with a d${t.die}`,
          reading: lines.length ? `Treasure grants its items only where an Enhanced table lists them (lines ${lines.join(' and ')}).` : 'Treasure cannot grant its items.',
        });
      } else if (t.instead && enhancedTables.includes(t)) {
        const legends = enhanced.filter((r) => r.table === t.id && special.all.some((x) => x.id === r.item && x.tier === 5));
        oddities.push({
          line: legends[0].line, what: `${t.name} grants ${legends.map((r) => r.name).join(' and ')}, which are Legendary Artifacts (7.17.1), so the limit on them (7.6.2) covers this table too, but no Special table corresponds to it`,
          reading: `The limit and the reroll of a duplicate apply. In place of a second Legendary Artifact, roll on ${must([...tables.values()].find((x) => x.id === t.instead), t.line ?? 0, 'no such table').name}.`,
        });
      }
    }
    expectCount('unique quality-and-item pairs', pairs, 228, ctx.sec('7.11').n);
    return {
      files: { 'enhanced.json': enhanced, 'treasure.json': { rows, tables: [...tables.values()] } },
      ledger: [],
      oddities,
      counts: { 'enhanced rows': enhanced.length, 'quality-and-item pairs': pairs, 'treasure results': rows.length, tables: tables.size },
    };
  },
};
export default treasure;
