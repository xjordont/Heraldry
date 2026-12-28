// Potions (7.13), poisons (7.14), and scrolls (7.15): sixteen tables of twenty.
import type { Consumable, Oddity, ScrollSummon } from '../../src/data/gen.ts';
import type { Tradition } from '../../src/engine/types.ts';
import {
  chapterOf, checkRolls, entry, expectCount, fail, IdSet, isCost, ledger, must, num, onlyTable, parseCost, parseDmg, parseSize, plain, records, rollRange,
  sectionNumber, slug, subtree, tables, titleSlug,
} from '../lib/index.ts';
import type { Ctx, ExtractModule, Section } from '../lib/index.ts';
import { bullets, findRule, placed, wordNumber } from './equipment.ts';

interface PowerRef { id: string; trad: Tradition; tier: number; line: number }
/** Every Power of chapter 8 by its exact name. */
function powerNames(ctx: Ctx): Map<string, PowerRef[]> {
  const out = new Map<string, PowerRef[]>();
  let n = 0;
  for (const s of ctx.sections) {
    const tier = /^Tier ([0-3]) /.exec(s.name)?.[1];
    if (chapterOf(s).num !== '8' || tier === undefined) continue;
    // '8.5 Sorceries' holds the tradition 'sorcery', and '8.4 Divine Prayers' holds 'divine'.
    const trad = slug(ctx.sec(sectionNumber(s)).name).split('-')[0].replace(/ies$/, 'y') as Tradition;
    for (const b of s.body) if (b.t === 'ol') for (const i of b.items) {
      const name = must(/^(.+?) \*\*\[/.exec(i.x), i.n, 'a Power without a cost')[1];
      out.set(name, [...(out.get(name) ?? []), { id: `pow.${trad}.${slug(name)}`, trad, tier: parseInt(tier, 10), line: i.n }]);
      n++;
    }
  }
  expectCount('Powers', n, 324, ctx.sec('8').n);
  return out;
}

/** '... **Guardian Summon** ...: **AP 2**, **SPD 6"**, **Sz M**, **AV 3**, **HP 10**; **Radiant Strike:** **1d8 holy damage**.' */
function summonIn(ctx: Ctx, effect: string, n: number): ScrollSummon | undefined {
  if (!/\bSummon Power Standard\b/.test(effect)) return undefined;
  const who = must(/^Place (?:up to )?([a-z]+) allied \*\*([^*]+? Summon)s?\*\*/.exec(effect), n, 'cannot read what the scroll places');
  const stats = must(/\*\*AP (\d+)\*\*, \*\*SPD (\d+)"\*\*, \*\*Sz ([SMLH])\*\*, \*\*AV (\d+)\*\*, \*\*HP (\d+)\*\*; \*\*([^*]+):\*\* \*\*([^*]+)\*\*\./.exec(effect), n, 'cannot read the profile of the Summon');
  const int = (i: number): number => parseInt(stats[i], 10);
  return {
    name: who[2], n: wordNumber(who[1], n), ap: int(1), spd: int(2), sz: parseSize(stats[3], n), av: int(4), hp: int(5),
    attack: { name: stats[6], dmg: parseDmg(stats[7], ctx.types, n) },
  };
}

/** The cost, trigger, and effect of an entry that opens with a cost, or the whole text as its effect. */
function parts(text: string, n: number): Pick<Consumable, 'ap' | 'nrg' | 'reaction' | 'extra' | 'trigger' | 'effect'> {
  const m = /^\*\*(\[[^\]]+\]):\*\* (?:(.+?) )?\*\*Trigger:\*\* (.+?) \*\*Effect:\*\* (.+)$/.exec(text);
  if (!m) {
    if (/\*\*(?:Trigger|Effect):\*\*/.test(text) || /^\*\*\[/.test(text)) fail(n, 'cannot read a cost, a trigger, and an effect');
    return { effect: text };
  }
  if (!isCost(m[1])) fail(n, `expected a cost, found: ${m[1]}`);
  return { ...parseCost(m[1], n), ...(m[2] ? { extra: m[2] } : {}), trigger: m[3], effect: m[4] };
}

const KINDS = [
  { kind: 'potion' as const, sec: '7.13', use: '7.13.1', shape: /^Tier ([1-5]) Potions$/, cost: /^Drinking, applying, or throwing a potion is a \*\*\[(\d+) AP\]\*\* action/, tables: 5 },
  { kind: 'poison' as const, sec: '7.14', use: '7.14.1', shape: /^Tier ([1-5]) Poisons$/, cost: /^Applying a poison costs \*\*\[(\d+) AP\]\*\*/, tables: 5 },
  { kind: 'scroll' as const, sec: '7.15', use: null, shape: /^Tier ([1-3]) (Arcane|Divine) Scrolls$/, cost: /^Using a scroll always costs \*\*\[(\d+) AP\]\*\*/, tables: 6 },
];
const PREFIX = { potion: 'pot', poison: 'psn', scroll: 'scr' };

export interface ConsumableData { all: Consumable[]; /** Each printed table, by the slug of its heading. */ tables: { id: string; name: string; tier: number; line: number; entries: Consumable[] }[] }

const consumables: ExtractModule = {
  name: 'equipment-consumables',
  needs: ['equipment'],
  run(ctx) {
    const powers = powerNames(ctx);
    const ids = new IdSet();
    const data: ConsumableData = { all: [], tables: [] };
    const by: Record<string, Consumable[]> = {};
    const oddities: Oddity[] = [];
    // 7.15: 'Scroll tier maps directly to Power tier'.
    const mapping = findRule(ctx.sec('7.15').children[0], /^Scroll tier maps directly to Power tier:/);
    for (const k of KINDS) {
      const top = ctx.sec(k.sec);
      const use = findRule(k.use ? ctx.sec(k.use) : must(top.children.find((s) => / Rules$/.test(s.name)), top.n, 'no rules for these items'), k.cost);
      // A scroll costs no NRG, whatever its Power costs.
      const nrg = k.kind === 'scroll' ? { nrg: findRule(top.children[0], /^A scroll does not consume \*\*NRG\*\*\.$/).m ? 0 : fail(top.n, 'do scrolls cost NRG?') } : {};
      const found: Consumable[] = [];
      const read = (s: Section, m: RegExpExecArray): void => {
        const t = onlyTable(s);
        const tier = parseInt(m[1], 10);
        const trad = m[2]?.toLowerCase() as 'arcane' | 'divine' | undefined;
        const entries = records(t, ['d20', 'Item', 'Cost (c)', 'Effect']).map(({ n, cell }): Consumable => {
          const name = plain(cell.Item);
          const [roll] = rollRange(cell.d20, n);
          const { ap, ...rest } = parts(cell.Effect, n);
          if (ap !== undefined && ap !== parseInt(use.m[1], 10)) fail(n, `${name} costs ${ap} AP, and line ${use.n} says ${use.m[1]}`);
          const same = k.kind === 'scroll' ? powers.get(must(/^Scroll of (.+)$/.exec(name), n, `not a scroll: ${name}`)[1]) : undefined;
          for (const p of same ?? []) if (p.tier !== tier || p.trad !== trad) oddities.push({
            line: n, what: `${name} is a Tier ${tier} ${trad} scroll, but the only Power of that name is a Tier ${p.tier} ${p.trad} one (line ${p.line}); line ${mapping.n} maps scroll tiers to Power tiers`,
            reading: 'The scroll keeps the tier and tradition of its own table, and its own printed effect.',
          });
          const summon = summonIn(ctx, rest.effect, n);
          return entry(ctx, ids.claim(`${PREFIX[k.kind]}.${trad ? `${trad}.` : ''}t${tier}.${titleSlug(name)}`, n), name, { n }, {
            kind: k.kind, tier, roll, cost: num(cell['Cost (c)'], n), ap: parseInt(use.m[1], 10), ...(ap === undefined ? { apLine: use.n } : {}), ...nrg,
            ...(trad ? { trad } : {}), ...placed(rest.effect), ...(same ? { power: same.map((p) => p.id) } : {}), ...(summon ? { summon } : {}), ...rest,
          });
        });
        checkRolls(entries.map((e) => [e.roll, e.roll]), 20, t.n);
        found.push(...entries);
        data.tables.push({ id: slug(s.name), name: s.name, tier, line: s.n, entries });
      };
      let count = 0;
      for (const s of subtree(top)) {
        const m = k.shape.exec(s.name);
        if (m) { read(s, m); count++; } else if (tables(s).length) fail(s.n, `${s.title}: a table outside the tiers`);
      }
      expectCount(`${k.kind} tables`, count, k.tables, top.n);
      const [size] = subtree(top).flatMap(bullets).flatMap((i) => { const m = /^Each (scroll|Tier|[a-z]+) table contains \*\*(\d+) entries\*\*, numbered/.exec(i.x); return m ? [{ m, n: i.n }] : []; });
      expectCount(`${k.kind}s`, found.length, count * parseInt(must(size, top.n, 'no rule for the size of the tables').m[2], 10), size.n);
      if (size.m[1] !== 'scroll' && size.m[1] !== 'Tier') oddities.push({ line: size.n, what: `This rule speaks of a ${size.m[1]} table, but the headings of the tables print a Tier`, reading: 'It means the Tier tables of this section.' });
      const same = new Map<string, Consumable>();
      for (const c of found) {
        const twin = same.get(c.effect);
        if (twin) oddities.push({ line: c.lines[0], what: `${c.name} has the same effect as ${twin.name} (line ${twin.lines[0]})`, reading: 'They are two items with the same effect.' });
        same.set(c.effect, c);
      }
      by[k.kind] = found;
      data.all.push(...found);
    }
    expectCount('potions', by.potion.length, 100, ctx.sec('7.13').n);
    expectCount('poisons', by.poison.length, 100, ctx.sec('7.14').n);
    expectCount('scrolls', by.scroll.length, 120, ctx.sec('7.15').n);
    return {
      files: { 'potions.json': by.potion, 'poisons.json': by.poison, 'scrolls.json': by.scroll },
      ledger: [...ledger('potion', by.potion), ...ledger('poison', by.poison), ...ledger('scroll', by.scroll)],
      oddities,
      data,
      counts: { potions: 100, poisons: 100, scrolls: 120, reactions: by.scroll.filter((s) => s.reaction).length, 'named as a Power': by.scroll.filter((s) => s.power).length },
    };
  },
};
export default consumables;
