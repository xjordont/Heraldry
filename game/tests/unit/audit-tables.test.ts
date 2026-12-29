// Audit of the batch "tables": treasure (7.6), finished items in shops (7.5, 7.11), and Random Monster Groups (9.8, 10.6.4).
// The rules are written here a second time, from the manuscript alone, as makers of dice: each makes random dice and says what must come
// of them. The game then has to use exactly those dice, of those sizes and in that order, and to arrive at the same result.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { SETUP, newGame, step } from '../../src/engine/index.ts';
import { stand } from '../../src/engine/setup.ts';
import { itemId, type Finished } from '../../src/scenarios/data.ts';
import { SCN } from '../../src/scenarios/index.ts';
import { finishWith } from '../../src/scenarios/judge.ts';
import { addObj } from '../../src/scenarios/objects.ts';
import { column, finalGroups, rollPack, type Pack } from '../../src/scenarios/random.ts';
import { itemTier, listPrice, priceOf, rollTable, treasureRoll, ware, wares, type Item } from '../../src/scenarios/treasure.ts';
import { printed } from '../../src/setup/heroes.ts';
import { nameOf, setDb } from '../../src/ui/book.ts';
import { Log } from '../../src/ui/log.ts';
import { board as grid, legal, ready, table, Table, type Db, type Roll } from '../kit.ts';
import { readManuscript } from '../../extract/lib/source.ts';

/* ------------------------------------------------------------ the manuscript */

const BOOK = ['', ...readManuscript().lines];
const plain = (x: string): string => x.replaceAll('**', '').trim();
interface Line { n: number; c: string[] }
/** The table whose heading is at line n: its column names and its rows. */
function read(n: number): { head: string[]; rows: Line[]; end: number } {
  while (!BOOK[n].startsWith('| ') && !BOOK[n].startsWith('|  ')) n++;
  const cut = (x: string): string[] => x.replace(/^\|/, '').replace(/\|\s*$/, '').split('|').map(plain), head = cut(BOOK[n]), rows: Line[] = [];
  for (n += 2; BOOK[n].startsWith('|'); n++) rows.push({ n, c: cut(BOOK[n]) });
  return { head, rows, end: n - 1 };
}
const faces = (x: string): [number, number] => { const m = /^(\d+)(?:–(\d+))?$/.exec(x)!; return [Number(m[1]), Number(m[2] ?? m[1])]; };
const lineOf = (x: string): number => { const n = BOOK.indexOf(x); if (n < 0) throw new Error(`No line "${x}"`); return n; };

let db: Db;
const raw = (f: string): any[] => (db.raw as unknown as Record<string, any[]>)[f];
/** A printed item: what it is, its price, its Tier, and the kind of thing that a shop sees in it. */
interface Printed { id: string; item: Finished; cost: number; tier: number; kind: 'consumable' | 'special' | 'enhanced'; plus: number; line: number }
/** A table that treasure rolls on. `die` is 0 where 7.17.2 asks for Random Determination. */
interface Chart { name: string; die: number; rows: { f: [number, number]; x: Printed }[] }
const CHARTS = new Map<string, Chart>();
const every = (): Printed[] => [...CHARTS.values()].flatMap((c) => c.rows.map((r) => r.x));

function chart(n: number): void {
  const m = /^#### (Tier (\d) (.+?))(?: \((?:d\d+|APL .+)\))?$/.exec(BOOK[n]);
  if (!m) return;
  const t = read(n), tier = Number(m[2]), at = t.head.findIndex((x) => /^(Cost|Value) \(c\)$/.test(x)), enhanced = m[3].startsWith('Enhanced');
  const specials = raw('special-items'), quals = raw('qualities').filter((q) => q.of === (m[3].includes('Weapon') ? 'weapon' : 'armour'));
  CHARTS.set(m[1], {
    name: m[1], die: Number(t.head[0].slice(1)),
    rows: t.rows.map(({ n: line, c }) => {
      const f = faces(c[0]), cost = Number(c[at]);
      if (!enhanced) {
        const e = [...raw('potions'), ...raw('poisons'), ...raw('scrolls'), ...specials].find((x) => x.lines[0] === line);
        return { f, x: { id: `${e.id}||0`, item: { e: e.id }, cost, tier, kind: e.id.startsWith('itm.') ? 'special' : 'consumable', plus: 0, line } };
      }
      const s = specials.find((x) => x.name === c[1]);
      if (s) return { f, x: { id: `${s.id}||0`, item: { e: s.id }, cost, tier: s.tier, kind: 'special', plus: 0, line } };
      const q = quals.filter((x) => c[1].startsWith(`${x.name} `)).sort((a, b) => b.name.length - a.name.length)[0], base = raw(m[3].includes('Weapon') ? 'weapons' : m[3].includes('Armour') ? 'armours' : 'shields').filter((x) => x.name === c[1].slice(q.name.length + 1)), plus = Number(/^Enchanted \+(\d)$/.exec(q.name)?.[1] ?? 0);
      if (base.length !== 1) throw new Error(`Line ${line}: ${c[1]}`);
      return { f, x: { id: `${base[0].id}|${plus ? '' : q.id}|${plus}`, item: { e: base[0].id, qual: [q.id], ...(plus ? { plus } : {}) }, cost, tier, kind: 'enhanced', plus, line } };
    }),
  });
}
/** 7.17.2 and 7.17.3: the entries with a label join the group of their Tier and category. */
function named(): void {
  const more = new Map<string, Printed[]>();
  for (let n = lineOf('#### 7.17.3 Named Special Items and Artifacts'); !/^## /.test(BOOK[n]); n++) {
    const m = /^\*\*Tier (\d) (Special Item|Special Weapon|Legendary Artifact|Legendary Weapon)\*\*$/.exec(BOOK[n]);
    if (!m) continue;
    const e = raw('special-items').find((x) => x.lines[0] === n), name = m[2] === 'Legendary Weapon' ? 'Tier 5 Legendary Artifact Weapons' : `Tier ${m[1]} ${m[2]}s`, l = more.get(name) ?? [];
    expect(BOOK[n + 2], `line ${n}`).toContain(e.name);
    l.push({ id: `${e.id}||0`, item: { e: e.id }, cost: Number(/Cost: \*\*(\d+)c\*\*/.exec(BOOK[n + 2])![1]), tier: Number(m[1]), kind: 'special', plus: 0, line: n + 2 });
    more.set(name, l);
  }
  for (const [name, l] of more) { const c = CHARTS.get(name); CHARTS.set(name, { name, die: 0, rows: [...(c?.rows ?? []), ...l.map((x) => ({ f: [0, 0] as [number, number], x }))] }); }
  // 4757 (RC531): "the **Tier 5 Legendary Shields** join **Tier 5 Legendary Artifact Armour and Shields**", and Random Determination chooses among all of them.
  expect(BOOK[4754]).toContain('and the **Tier 5 Legendary Shields** join **Tier 5 Legendary Artifact Armour and Shields**');
  const ls = CHARTS.get('Tier 5 Legendary Shields')!, la = CHARTS.get('Tier 5 Legendary Artifact Armour and Shields')!;
  CHARTS.set(la.name, { name: la.name, die: 0, rows: [...la.rows, ...ls.rows].map((r) => ({ f: [0, 0] as [number, number], x: r.x })) }); CHARTS.delete(ls.name);
}
interface Result { n: number; f: [number, number]; coins: number; refs: string[]; item?: string }
const RESULTS = new Map<number, Result[]>();
const HEADS = [3552, 3567, 3585, 3604, 3623];
function results(): void {
  HEADS.forEach((at, i) => {
    expect(BOOK[at]).toMatch(new RegExp(`^#### Tier ${i + 1} Treasure Table \\(APL ${2 * i + 1}–${2 * i + 2}\\)$`));
    RESULTS.set(i + 1, read(at).rows.map(({ n, c }) => { const m = /^(\d+)c \+ (.+)$/.exec(c[1])!, refs = m[2].startsWith('roll on the ') ? m[2].slice(12).split(' and the ') : []; return { n, f: faces(c[0]), coins: Number(m[1]), refs, ...(refs.length ? {} : { item: raw('potions').find((x) => x.name === m[2]).id }) }; }));
  });
}
interface Mon { id: string; role: string }
const MONS = new Map<string, Mon>();
interface Band { id: string; climate: string; apl: number; line: number; end: number; rows: Pack[][][] }
const slug = (x: string): string => x.toLowerCase().replace(/[^a-z]+/g, '-');
/** The thirty bands of 9.8, by line, without their contents: the names of the tests need no more. */
const BANDS: Omit<Band, 'rows'>[] = [];
{
  let climate = '';
  for (let n = 10645; n < 11106; n++) {
    const h = /^#### (.+) Random Monster Table$/.exec(BOOK[n]), b = /^\*\*APL (\d+)–(\d+) \(d10\)\*\*$/.exec(BOOK[n]);
    if (h) climate = slug(h[1].replace(/^The /, ''));
    if (b) BANDS.push({ id: `rule.9-8.${climate}-apl-${b[1]}-${b[2]}`, climate, apl: Number(b[1]), line: n, end: read(n).end });
  }
}
/** Its columns, one for each number of Heroes, each with ten Groups. */
const packs = (b: Omit<Band, 'rows'>): Pack[][][] => { const t = read(b.line); expect(t.rows.map((r) => r.c[0])).toEqual(['1', '2', '3', '4', '5', '6', '7', '8', '9', '10']); return [1, 2, 3, 4].map((h) => { expect(t.head[h]).toBe(h === 1 ? '1 Hero' : `${h} Heroes`); return t.rows.map((r) => r.c[h].split(', ').map((x) => { const at = x.indexOf(' '), m = MONS.get(x.slice(at + 1)); if (!m) throw new Error(`Line ${r.n}: no Monster "${x}"`); return { mon: m.id, n: Number(x.slice(0, at)) }; })); }); };
const role = new Map<string, string>();

beforeAll(async () => {
  db = await ready(); setDb(db);
  for (let n = lineOf('### 7.11 Item Qualities'); n < lineOf('#### 7.17.3 Named Special Items and Artifacts'); n++) if (BOOK[n].startsWith('#### Tier ')) chart(n);
  // RC531 prints the owner's ruling on the Tier 5 Enhanced Shield Table: no Legendary Artifact, and 16 to 17 and 18 to 20 (4215, 4216).
  expect(CHARTS.get('Tier 5 Enhanced Shield Table')!.rows.slice(-2).map((r) => [r.x.item.e, r.f])).toEqual([['itm.gorgon-faced-wall-shield', [16, 17]], ['itm.bulwark-of-the-ancients', [18, 20]]]);
  named(); results();
  for (const x of raw('monsters')) { const m = /^#+ (.+?) \[(\w+)\]$/.exec(BOOK[x.lines[0]]); if (m) { MONS.set(m[1], { id: x.id, role: m[2] }); role.set(x.id, m[2]); } }
});

/* ------------------------------------------------------------------ dice */

/** A small generator of its own, so that a failure can be repeated. */
function dicer(seed: number): (n: number) => number { let a = seed * 0x9e3779b1; return (n) => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return 1 + (((t ^ (t >>> 14)) >>> 0) % n); }; }
type Pick = (n: number) => number;
const board = (x: { apl?: number; size?: number; duel?: boolean; items?: Item[] } = {}): Table => table({
  rows: ['A...B...'], apl: x.apl ?? 1, size: x.size ?? 1,
  who: { A: { plain: [1, 1, 1, 1], rec: { items: x.items ?? [] } }, ...(x.duel ? { B: { plain: [1, 1, 1, 1], side: 1 as const } } : {}) },
});
/** The game must use these dice, all of them, and no others. */
function play<X>(t: Table, dice: Roll[], f: (g: any) => X): X { let out!: X; t.dice(...dice).run((g) => { out = f(g); }); expect(t.left, 'dice left over').toBe(0); return out; }
const listed = (l: Item[]): string[] => l.flatMap((x) => Array.from({ length: x.q }, () => itemId(x))).sort();

/* --------------------------------------------------- the rules of 7.6, again */

/** `tries`: what each d100 came to, with the reason when it did not stand. `half`: artifacts paid at half their price. `lower`: tables rolled on in place of a second artifact. */
interface Made { dice: Roll[]; coins: number; items: string[]; again: number; tries: { d: number[]; r: number; why?: 'limit' | 'owned'; e?: string }[]; half: { e: string; n: number }[]; lower: string[] }
/** What a party has: the artifacts that it controls, and whether a Treasure roll has given it one in this adventure. */
interface Has { own: Set<string>; full: boolean }
const legend = (x: Printed): boolean => x.kind === 'special' && x.tier === 5;
const SMALLEST = [2, 3, 4, 6, 8, 10, 12, 20, 100];
function draw(name: string, p: Pick, dice: Roll[]): Printed {
  // 3478: scrolls take 1d2 for the tradition first.
  const s = /^(Tier \d) Scrolls$/.exec(name);
  if (s) { const d = p(2); dice.push([2, d, name]); name = `${s[1]} ${d === 1 ? 'Arcane' : 'Divine'} Scrolls`; }
  const c = CHARTS.get(name);
  if (!c) throw new Error(`The book has no table "${name}"`);
  // 2.6.3: the smallest die that holds every option, rolled again above the last of them.
  const die = c.die || SMALLEST.find((x) => x >= c.rows.length)!;
  for (;;) { const r = p(die); dice.push([die, r, c.name]); const x = c.die ? c.rows.find((y) => r >= y.f[0] && r <= y.f[1]) : c.rows[r - 1]; if (x) return x.x; }
}
/** The Tier 4 Special table that corresponds to a table of Tier 5 (3476). */
const lower = (name: string): string => (name.endsWith('Weapons') ? 'Tier 4 Special Weapons' : /Shield/.test(name) ? 'Tier 4 Special Armour and Shields' : 'Tier 4 Special Items');
/** One Treasure roll by 7.6.2. `first` fixes the first d100. */
function treasure(tier: number, mode: 'normal' | 'adv' | 'dis', has: Has, p: Pick, first?: number): Made {
  const dice: Roll[] = [], tries: Made['tries'] = [], half: Made['half'] = [], low: string[] = [];
  for (let again = 0; ; again++) {
    const a = first !== undefined && !again ? first : p(3) === 1 && tier === 5 ? 76 + p(24) : p(100);
    dice.push([100, a, `Tier ${tier}`]);
    let r = a;
    if (mode !== 'normal') { const b = p(100); dice.push([100, b, mode === 'adv' ? 'with Advantage' : 'with Disadvantage']); r = mode === 'adv' ? Math.max(a, b) : Math.min(a, b); }
    const row = RESULTS.get(tier)!.find((x) => r >= x.f[0] && r <= x.f[1])!, items: string[] = row.item ? [`${row.item}||0`] : [];
    let coins = row.coins, reroll = false;
    const it: Made['tries'][number] = { d: dice.slice(mode === 'normal' ? -1 : -2).map((x) => x[1]), r };
    tries.push(it);
    for (const name of row.refs) {
      // Nobody needs to know which artifact it would have been, where the whole table is of artifacts.
      const all = has.full && CHARTS.get(name)?.rows.every((x) => legend(x.x)), x = all ? null : draw(name, p, dice);
      if (x && !legend(x)) items.push(x.id);
      else if (has.full) { if (!again) { reroll = true; it.why = 'limit'; break; } items.push(draw(lower(name), p, dice).id); low.push(lower(name)); }
      else if (has.own.has(x!.item.e)) { if (!again) { reroll = true; it.why = 'owned'; it.e = x!.item.e; break; } half.push({ e: x!.item.e, n: Math.floor(x!.cost / 2) }); coins += Math.floor(x!.cost / 2); }
      else { has.full = true; has.own.add(x!.item.e); items.push(x!.id); }
    }
    if (!reroll) return { dice, coins, items: items.sort(), again, tries, half, lower: low };
  }
}

/* --------------------------------------------------- the rules of 9.8, again */

const count = (l: Pack[][], r: string): number => l.reduce((n, g) => n + g.reduce((m, x) => m + (role.get(x.mon) === r ? x.n : 0), 0), 0);
const same = (a: Pack[], b: Pack[]): boolean => a.length === b.length && a.every((x) => b.some((y) => y.mon === x.mon && y.n === x.n));
/** One Group beside those made, or null when 9.8 has no answer because every result repeats an Elite. */
function pack(cells: Pack[][], made: Pack[][], p: Pick): { dice: Roll[]; group: Pack[]; twice: boolean } | null {
  const elites = new Set(made.flat().filter((x) => role.get(x.mon) === 'Elite').map((x) => x.mon)), ok = cells.filter((c) => !c.some((x) => elites.has(x.mon)));
  if (!ok.length) return null;
  const fresh = ok.filter((c) => !made.some((m) => same(m, c))), may = fresh.length ? fresh : ok, dice: Roll[] = [];
  const roll = (): Pack[] => { for (;;) { const r = p(10); dice.push([10, r, `group ${made.length + 1}`]); if (may.includes(cells[r - 1])) return cells[r - 1]; } };
  const a = roll(), twice = ['Cannon', 'Controller'].some((r) => count([a], r) > 0 && count([a, ...made], r) > 1);
  return { dice, group: twice ? roll() : a, twice };
}

/* ================================================================= the tests */

describe('Treasure Tables (7.6)', () => {
  HEADS.forEach((at, i) => {
    const tier = i + 1;
    it(`rule.7-6.tier-${tier}-treasure-table (${at + 2}): each of the 100 faces gives the coins of its own row and one thing from each table that the row names`, () => {
      const p = dicer(100 + tier);
      let next = 1;
      for (const r of RESULTS.get(tier)!) { expect(r.f[0], `line ${r.n}`).toBe(next); next = r.f[1] + 1; }
      expect(next).toBe(101);
      for (let d = 1; d <= 100; d++) {
        const t = board({ apl: 2 * tier - (d % 2) }), want = treasure(tier, 'normal', { own: new Set(), full: false }, p, d), got = play(t, want.dice, (g) => treasureRoll(g, 0, tier, 'normal'));
        expect([got.coins, listed(got.items)], `roll ${d}`).toEqual([want.coins, want.items]);
      }
    });
  });
  it('rule.7-6-2 (3473, 3477): every table that treasure can roll on has the printed entries, prices, and die, and those of 7.17.3 besides', () => {
    let n = 0;
    for (const c of CHARTS.values()) {
      const id = c.name.toLowerCase().replace(/[^a-z0-9]+/g, '-'), long = c.die === 0;
      for (const { f, x } of c.rows) {
        n++;
        expect(listPrice(x.item), `line ${x.line}`).toBe(x.cost);
        if (long) continue;
        for (const d of new Set(f)) expect(itemId(play(board(), [[c.die, d, c.name]], (g) => rollTable(g, id))), `line ${x.line}`).toBe(x.id);
      }
      if (long) { const die = SMALLEST.find((x) => x >= c.rows.length)!; expect(c.rows.map((_, i) => itemId(play(board(), [[die, i + 1, c.name]], (g) => rollTable(g, id)))).sort(), c.name).toEqual(c.rows.map((r) => r.x.id).sort()); }
    }
    // 288 enhanced rows (RC531 took The Aegis and Wall of the World off the Tier 5 Enhanced Shield Table, 4215, 4216), 100 potions, 100 poisons, 120 scrolls, and 143 special items.
    expect(n).toBe(288 + 100 + 100 + 120 + 143);
  });
});

describe('Treasure rolls (7.6.1, 7.6.2)', () => {
  it('rule.7-6-2 (3465 to 3482): 3,000 random rolls of every Tier, with and without Advantage, come out as the book says for whatever a party controls', () => {
    const seen = { again: 0, half: 0, lower: 0, shield: 0 };
    for (let seed = 1; seed <= 3000; seed++) {
      const p = dicer(seed), tier = p(2) === 1 ? 5 : p(5), arts = every().filter(legend), own = Array.from({ length: p(4) === 1 ? 60 : p(4) - 1 }, () => arts[p(arts.length) - 1].item.e), has: Has = { own: new Set(own), full: p(3) === 1 };
      const t = board({ apl: 2 * tier, duel: p(2) === 1, items: [...has.own].map((e) => ({ e, q: 1 })) });
      t.set((s) => { if (has.full) s.parties[0]!.x.artifact = 1; });
      const full = has.full, mode = (['normal', 'adv', 'dis'] as const)[p(3) - 1], want = treasure(tier, mode, has, p), got = play(t, want.dice, (g) => treasureRoll(g, 0, tier, mode));
      expect([got.coins, listed(got.items), !!t.s.parties[0]!.x.artifact], `seed ${seed}`).toEqual([want.coins, want.items, has.full]);
      seen.again += want.again; if (want.again && !want.items.length) seen.half++; if (want.again && full && want.dice.some((d) => d[2]?.startsWith('Tier 4 Special'))) seen.lower++; if (want.dice.some((d) => d[2] === 'Tier 5 Enhanced Shield Table')) seen.shield++;
    }
    // The rare paths were all taken.
    expect(Object.entries(seen).filter(([, n]) => n < 10)).toEqual([]);
  });
  it('rule.7-6-2 (3476): the limit of one artifact holds from chest to chest, and for each party alone', () => {
    const t = board({ apl: 9, duel: true });
    t.run((g) => { for (const x of [1, 2, 3]) addObj(g, { at: t.sq(x === 3 ? 5 : 0, x === 3 ? 0 : 1) + (x === 2 ? 1 : 0), key: `c${x}`, kind: 'chest', name: 'Treasure Chest', rolls: {} }); });
    const open = (who: string, key: string): void => { const o = t.s.objs.find((x) => x.key === key)!, a = legal.actions(t.s, t.id(who)).find((x) => x.id.includes('core.chest') && !x.no && x.id.includes(String(o.id))) ?? legal.actions(t.s, t.id(who)).find((x) => x.id.includes('core.chest') && !x.no)!; t.act(a.id); };
    const has: Has = { own: new Set(), full: false }, p = dicer(7), one = treasure(5, 'normal', has, p, 100), two = treasure(5, 'normal', has, p, 100);
    expect([one.items.length, has.full, two.again]).toEqual([1, true, 1]);
    t.start('A'); t.dice(...one.dice); open('A', 'c1'); t.dice(...two.dice); open('A', 'c2'); expect(t.left).toBe(0);
    expect(listed(t.s.parties[0]!.coins.flatMap((c) => (c.items ?? []) as Item[]))).toEqual([...one.items, ...two.items].sort());
    t.end();
    const other = treasure(5, 'normal', { own: new Set(), full: false }, p, 100);
    t.start('B'); t.dice(...other.dice); open('B', 'c3'); expect(t.left).toBe(0);
    expect(listed((t.s.parties[1]!.coins[0].items ?? []) as Item[])).toEqual(other.items);
  });
  it('rule.7-6-1 (3451 to 3461): 400 random markers of 1 to 3 rolls, with and without Disadvantage, give the sum of their rolls once', () => {
    for (let seed = 1; seed <= 400; seed++) {
      const p = dicer(5000 + seed), tier = p(5), n = p(3), mode = (['normal', 'dis'] as const)[p(2) - 1], has: Has = { own: new Set(), full: false }, t = board({ apl: 2 * tier - p(2) + 1, size: p(4) });
      t.run((g) => { addObj(g, { at: t.sq(1, 0), kind: 'chest', name: 'Treasure Chest', rolls: { n, ...(mode === 'dis' ? { mode } : {}) } }); });
      t.start('A');
      const all = Array.from({ length: n }, () => treasure(tier, mode, has, p)), can = (): string[] => legal.actions(t.s, t.id('A')).filter((a) => a.id.includes('core.chest') && !a.no).map((a) => a.id);
      t.dice(...all.flatMap((x) => x.dice)).act(can()[0]);
      const loot = t.s.objs.find((o) => o.kind === 'loot')!;
      expect([t.left, can(), loot.held, loot.x!.coins, listed(loot.x!.items as unknown as Item[])], `seed ${seed}`).toEqual([0, [], t.id('A'), all.reduce((s, x) => s + x.coins, 0), all.flatMap((x) => x.items).sort()]);
    }
  });
  it('rule.7-6-1 (3453, 3460): each Treasure roll is reported with its own find, also when two rolls find the same item', () => {
    const t = board();
    play(t, [[100, 27], [100, 36]], (g) => g.push('treasure', { u: t.id('A'), n: 2 }));
    // Two rolls, and one Healing Potion from each.
    expect(t.evs('note').filter((e) => e.k === 'treasure').map((e) => (e.items as Item[]).map((x) => x.q))).toEqual([[1], [1]]);
  });
  it('rule.7-6-1 (3458): a find counts at the sum of its coins and list prices', () => {
    const worth = new Map(every().map((x) => [x.id, x.cost]));
    for (let seed = 1; seed <= 200; seed++) {
      const p = dicer(9000 + seed), tier = p(5), t = board({ apl: 2 * tier, duel: true }), want = treasure(tier, 'normal', { own: new Set(), full: false }, p);
      play(t, want.dice, (g) => g.push('treasure', { u: t.id('A'), n: 1 }));
      const c = t.s.parties[0]!.coins[0];
      expect([c.n, c.worth, c.banked], `seed ${seed}`).toEqual([want.coins, want.items.reduce((n, x) => n + worth.get(x)!, 0), false]);
    }
  });
});

/* ------------------------------- the second audit: what was mended after the first */

describe('Treasure rolls, after the first audit (7.6.1, 7.6.2)', () => {
  /** A battle that begins through the one door for a campaign, with artifacts wherever a party can have them. Letters: a Hero and a Hireling for each side. */
  interface Kept { hero?: string[]; hireling?: string[]; owned?: string[] }
  const begun = (lvl: number, own: [Kept, Kept?], other = lvl): Table => {
    const was = SETUP.build, it = (l?: string[]): any[] => (l ?? []).map((e) => ({ e, q: 1 }));
    try {
      SETUP.build = (s) => s.units.forEach((u) => stand(s, u, 3 * u.id));
      const parties = own.map((k, i) => ({ side: i as 0 | 1, name: i ? 'Rivals' : 'Wardens', heroes: [{ ...printed(db, 'hero.basic.ironscar'), id: `h${i}`, lvl: i ? other : lvl, items: it(k!.hero) }], hirelings: [{ id: `x${i}`, entry: 'hire.sellsword', name: `Sellsword ${i}`, items: it(k!.hireling) }], ...(k!.owned ? { owned: k!.owned } : {}) }));
      return new Table(newGame({ seed: 1, mode: own[1] ? 'pvpve' : 'pve', profile: 'core', scenario: 'test', size: 1 }, { map: grid(['............']), parties }).state, { A: 0, a: 1, ...(own[1] ? { B: 2, b: 3 } : {}) });
    } finally { SETUP.build = was; }
  };
  const some = (p: Pick, n: number): string[] => { const l = every().filter(legend); return Array.from({ length: n }, () => l[p(l.length) - 1].item.e); };
  const loot = (t: Table): any[] => t.s.objs.filter((o) => o.kind === 'loot' && !o.gone);

  it('rule.7-6-2 (3465 to 3470, 14920): the tables are those of the APL, and in competitive play of the average of both parties, rounded down', () => {
    for (let a = 1; a <= 10; a++) for (const b of [0, 1, 4, 10]) {
      const t = begun(a, b ? [{}, {}] : [{}], b), apl = b ? Math.floor((a + b) / 2) : a, tier = apl <= 2 ? 1 : apl <= 4 ? 2 : apl <= 6 ? 3 : apl <= 8 ? 4 : 5;
      const want = treasure(tier, 'normal', { own: new Set(), full: false }, dicer(a * 100 + b), 1);
      play(t, want.dice, (g) => g.push('treasure', { u: t.id('A'), n: 1 }));
      expect([t.s.apl, t.evs('note').filter((e) => e.k === 'treasure').map((e) => [e.tier, e.r])], `${a} and ${b}`).toEqual([apl, [[tier, 1]]]);
    }
  });
  it('rule.7-6-2 (3475): 800 battles begun with artifacts in Storage, with Hirelings, in hand, and in the account, for both parties, know exactly those of the party that rolls', () => {
    const seen = { owned: 0, half: 0, rival: 0, stored: 0 };
    for (let seed = 1; seed <= 800; seed++) {
      const p = dicer(300000 + seed), duel = p(2) === 1, many = (): number => (p(3) === 1 ? 12 : p(4) - 1);
      const mine: Kept = { hero: some(p, many()), hireling: some(p, p(3) - 1), ...(p(4) > 1 ? { owned: some(p, many()) } : {}) }, theirs: Kept = { hero: some(p, many()), hireling: some(p, 1), owned: some(p, many()) };
      const before = JSON.stringify([mine, theirs]), t = begun(9, duel ? [mine, theirs] : [mine]), inHand = some(p, p(2) - 1), banked = some(p, p(2) - 1), unbanked = some(p, p(2) - 1), rival = duel ? some(p, 3) : [];
      const as = (l: string[]): any[] => l.map((e) => ({ e, q: 1 }));
      t.run((g) => { for (const [i, e] of inHand.entries()) { const o = addObj(g, { at: t.sq(1, 3), key: `l${i}`, kind: 'loot', name: 'Loot', carry: true, x: { coins: 0, items: as([e]) as never } }); o.held = t.id('a'); o.sq = -1; g.s.units[t.id('a')].carry.push(o.id); } });
      t.set((s) => { s.parties[0]!.coins.push({ n: 0, why: 'x', banked: true, items: as(banked) }, { n: 0, why: 'x', banked: false, items: as(unbanked) }); if (duel) s.parties[1]!.coins.push({ n: 0, why: 'x', banked: true, items: as(rival) }); });
      const has: Has = { own: new Set([...mine.hero!, ...mine.hireling!, ...(mine.owned ?? []), ...inHand, ...banked, ...unbanked]), full: false }, first = 77 + p(23);
      const want = treasure(5, 'normal', has, p, first), got = play(t, want.dice, (g) => treasureRoll(g, 0, 5, 'normal'));
      expect([got.coins, listed(got.items)], `seed ${seed}`).toEqual([want.coins, want.items]);
      expect(t.evs('note').filter((e) => e.k === 'treasureAgain').map((e) => [e.why, e.e, e.side]), `seed ${seed}`).toEqual(want.tries.filter((x) => x.why).map((x) => [x.why, x.e, 0]));
      expect(t.evs('note').filter((e) => e.k === 'treasureHalf').map((e) => ({ e: e.e, n: e.n })), `seed ${seed}`).toEqual(want.half);
      // What the campaign handed over stays as it was.
      expect(JSON.stringify([mine, theirs])).toBe(before);
      seen.owned += want.again; seen.half += want.half.length;
      const e = want.tries[0].e; if (e && mine.owned?.includes(e) && ![...mine.hero!, ...mine.hireling!, ...inHand, ...banked, ...unbanked].includes(e)) seen.stored++;
      if (duel && want.items.some((x) => [...theirs.hero!, ...theirs.owned!, ...rival].includes(x.slice(0, -3)))) seen.rival++;
      // The other party, on the same battlefield, knows its own and no others.
      if (!duel) continue;
      const other = treasure(5, 'normal', { own: new Set([...theirs.hero!, ...theirs.hireling!, ...theirs.owned!, ...rival]), full: false }, p, 77 + p(23)), theirGot = play(t, other.dice, (g) => treasureRoll(g, 1, 5, 'normal'));
      expect([theirGot.coins, listed(theirGot.items)], `seed ${seed}, the rivals`).toEqual([other.coins, other.items]);
    }
    // 800, not 600: with the Legendary Shields joined to their table in RC531 (4757), 600 gave only 8 halves, too few to count.
    expect(Object.entries(seen).filter(([, n]) => n < 10)).toEqual([]);
  });
  it('rule.7-6-1 and rule.7-6-2 (3453, 3459, 3460, 3483): 500 random markers, with other contents or without, go where their rule says, and every report is that of its own roll', () => {
    for (let seed = 1; seed <= 500; seed++) {
      const p = dicer(400000 + seed), tier = p(2) === 1 ? 5 : p(5), duel = p(2) === 1, side = duel ? p(2) - 1 : 0, banked = p(2) === 1, n = p(4) - 1, mode = (['normal', 'adv', 'dis'] as const)[p(3) - 1], coins = p(3) === 1 ? p(40) : 0;
      // Often what the rolls themselves give, so that finds and contents run together.
      const more = Array.from({ length: p(3) - 1 }, () => (p(2) === 1 ? every().find((x) => x.item.e === RESULTS.get(1)!.find((r) => r.item)!.item)! : every().filter((x) => !legend(x))[p(500) - 1]));
      const t = begun(2 * tier, duel ? [{}, {}] : [{}]), has: Has = { own: new Set(), full: false }, rolls = Array.from({ length: n }, () => treasure(tier, mode, has, p)), was: string[] = [];
      t.set((s) => { s.apl = 2 * tier; });
      const given = more.map((x) => ({ ...x.item, q: 1 })) as Item[], text = JSON.stringify(given);
      play(t, rolls.flatMap((x) => x.dice), (g) => { const emit = g.emit.bind(g); g.emit = (k: string, x: any) => { was.push(JSON.stringify([k, x])); return emit(k, x); }; g.push('treasure', { u: t.id(side ? 'B' : 'A'), n, mode, coins, items: given, why: 'Marker', ent: 'rule.7-6-1', ...(banked ? { banked } : {}) }); });
      const all = coins + rolls.reduce((m, x) => m + x.coins, 0), items = [...more.map((x) => x.id), ...rolls.flatMap((x) => x.items)].sort(), at = `seed ${seed}`, acc = t.s.parties[side]!.coins;
      expect(JSON.stringify(given), at).toBe(text);
      if (!all && !items.length) { expect([acc, loot(t)], at).toEqual([[], []]); continue; }
      if (banked || duel) expect([loot(t), acc.map((c) => [c.n, listed(c.items ?? [] as any), c.banked, c.worth ?? 0]), t.evs('coins').map((e) => [e.side, e.n, listed(e.items ?? []), !!e.banked, e.worth])], at).toEqual([[], [[all, items, banked, items.reduce((m, x) => m + every().find((y) => y.id === x)!.cost, 0)]], [[side, all, items, banked, items.reduce((m, x) => m + every().find((y) => y.id === x)!.cost, 0)]]]);
      else expect([acc, loot(t).map((o) => [o.held, o.x.coins, listed(o.x.items)])], at).toEqual([[], [[t.id('A'), all, items]]]);
      if (duel) expect(t.s.parties[1 - side]!.coins, at).toEqual([]);
      const told = t.evs('note').filter((e) => e.k === 'treasure');
      expect(told.map((e) => [e.coins, listed(e.items), e.dice, e.r, e.mode, e.side, e.tier]), at).toEqual(rolls.map((x) => { const l = x.tries[x.tries.length - 1]; return [x.coins, x.items, l.d, l.r, mode, side, tier]; }));
      // Nothing changes a report after it was made.
      for (const e of [...told, ...t.evs('coins')]) { const { t: k, ...x } = e as any; expect(was.some((y) => { const [a, b] = JSON.parse(y); return a === k && JSON.stringify(b.items) === JSON.stringify(x.items) && (b.coins ?? b.n) === (x.coins ?? x.n); }), `${at}: ${JSON.stringify(e)}`).toBe(true); }
    }
  });
  it('rule.7-6-2 (3483, 14852 to 14855): banked at once, a find is kept whatever the result, and otherwise only as the result allows', () => {
    const potion = 'pot.t1.healing-potion';
    for (const [grade, duel, keeps] of [['major', false, true], ['withdrawal', false, false], ['catastrophe', false, false], ['conceded', true, false], ['win', true, true]] as const) for (const banked of [true, false]) {
      const t = begun(1, duel ? [{}, {}] : [{}]);
      play(t, [[100, 27]], (g) => g.push('treasure', { u: t.id('A'), n: 1, ...(banked ? { banked } : {}) }));
      // In solo play it lies in the Hero's hands until they leave, and then the account has it (14854 counts only what was extracted).
      if (!banked && !duel && keeps) continue;
      t.run((g) => finishWith(g, duel ? 1 : -1, grade, 'Over.'));
      const a = (t.s.over!.detail as any).accounts[0];
      expect([a.coins, a.items.map((x: Item) => [x.e, x.q])], `${grade}, ${banked ? 'banked' : 'not banked'}`).toEqual(banked || keeps ? [13, [[potion, 1]]] : [0, []]);
    }
  });
  it('rule.7-6-1 and rule.7-6-2 (3451 to 3476): the log of 500 random rolls names every die, every find, and every reason for another roll', () => {
    const seen = { limit: 0, owned: 0, half: 0, lower: 0 };
    for (let seed = 1; seed <= 500; seed++) {
      const p = dicer(500000 + seed), tier = p(3) > 1 ? 5 : p(5), mode = (['normal', 'adv', 'dis'] as const)[p(3) - 1], has: Has = { own: new Set(some(p, p(2) === 1 ? 40 : 0)), full: p(3) === 1 }, full = has.full;
      const t = begun(9, [{ owned: [...has.own] }]);
      if (full) t.set((s) => { s.parties[0]!.x.artifact = 1; });
      const want = treasure(tier, mode, has, p, p(2) === 1 ? 77 + p(23) : undefined);
      play(t, want.dice, (g) => treasureRoll(g, 0, tier, mode));
      const l = new Log({ name: (e) => nameOf(e) });
      for (const e of t.ev) l.add(e, t.s);
      const text = l.lines.filter((x) => x.k === 'say').map((x) => x.text).join(' '), at = `seed ${seed}: ${text}`, last = want.tries.length - 1;
      const heads = want.tries.map((x) => `**Treasure roll**, Tier ${tier}: ${mode === 'normal' ? '' : `with **${mode === 'adv' ? 'Advantage' : 'Disadvantage'}**, `}1d100 = ${mode === 'normal' ? x.r : `${x.d.join(' and ')}, keep ${x.r}`}. It gives `), parts = text.split(/(?=\*\*Treasure roll\*\*)/);
      expect(parts.length, at).toBe(want.tries.length);
      // The sums beside the sentences show the same dice, and strike out the one that was not kept.
      expect(l.lines.flatMap((x) => x.sums).filter((x) => x.label === `Treasure roll, Tier ${tier}`).map((x) => [x.dice.map((d) => d.r), x.dice.filter((d) => d.kept).map((d) => d.r)]), at).toEqual(want.tries.map((x) => [x.d, [x.r]]));
      heads.forEach((h, i) => { expect(parts[i].startsWith(h), at).toBe(true); expect(parts[i].includes('rolled again'), at).toBe(i < last); });
      want.tries.slice(0, last).forEach((x, i) => { seen[x.why!]++; expect(parts[i], at).toContain(x.why === 'owned' ? `It gives **${nameOf(x.e!)}**, which Wardens controls already` : 'Wardens may find only 1 in an adventure'); });
      for (const x of want.items) expect(parts[last], at).toContain(nameOf(x.split('|')[0]));
      expect(parts[last].slice(heads[last].length), at).toMatch(new RegExp(`^${want.coins}c\\b`));
      for (const h of want.half) { seen.half++; expect(parts[last], at).toContain(`Wardens controls **${nameOf(h.e)}** already, so half its list price, ${h.n}c, takes its place.`); }
      for (const x of want.lower) { seen.lower++; expect(parts[last], at).toContain(`comes from the ${x} table`); }
      expect([parts[last].includes('half its list price'), parts[last].includes('takes its place'), parts[last].includes(' table.')], at).toEqual([want.half.length > 0, want.half.length > 0, want.lower.length > 0]);
      expect(text, at).not.toMatch(/[\u2014\u2013\u201c\u201d\u2018\u2019\u2026]|undefined|null|NaN|Someone| {2}/);
    }
    expect(Object.entries(seen).filter(([, n]) => n < 10)).toEqual([]);
  });
  // The act `open` in src/scenarios/objects.ts hands x.coins and x.items of the chest to the treasure step.
  it('rule.7-6-1 (3459, 11325, 13437): a chest that holds more than its rolls gives all of it to the Hero who opens it', () => {
    expect(BOOK[11425]).toContain('**1 Treasure roll with Disadvantage** and one **Silvered Dagger**');
    const t = board(), dagger = { e: 'wpn.dagger', qual: ['qual.w.silvered'], q: 1 };
    t.run((g) => { addObj(g, { at: t.sq(1, 0), kind: 'chest', name: 'Treasure Chest', rolls: { mode: 'dis' }, x: { coins: 5, items: [dagger] } }); });
    t.start('A').dice([100, 27], [100, 40]).act(legal.actions(t.s, t.id('A')).find((a) => a.id.includes('core.chest'))!.id);
    expect(t.left).toBe(0);
    expect(loot(t).map((o) => [o.x.coins, listed(o.x.items)])).toEqual([[18, [itemId({ e: 'pot.t1.healing-potion' }), itemId(dagger)].sort()]]);
  });
  // `drop` in src/engine/battle.ts names the owner of the object, and owns() in src/scenarios/treasure.ts looks at it.
  it('rule.7-6-2 (3475, 18151): an artifact that a Hero has only put down is still the party\'s, so that a chest does not give a second copy of it', () => {
    expect(plain(BOOK[18262])).toContain('A party cannot hold two copies of the same named Legendary Artifact');
    const t = board({ apl: 9, items: [{ e: 'itm.whisper', q: 1, slot: 'main' } as Item] }), c = CHARTS.get('Tier 5 Legendary Artifact Weapons')!, i = c.rows.findIndex((r) => r.x.item.e === 'itm.whisper') + 1, row = RESULTS.get(5)!.find((r) => r.refs[0] === c.name)!;
    expect(i).toBeGreaterThan(0);
    t.run((g) => { addObj(g, { at: t.sq(1, 0), kind: 'chest', name: 'Treasure Chest', rolls: {} }); });
    t.start('A').decide({ n: t.s.ask!.n, act: { k: 'drop', i: 0 } });
    // Whisper twice: the first is rolled again, and half its price takes the place of the second.
    t.dice([100, row.f[0]], [12, i], [100, 95], [12, i]);
    const can = (k: string): string => legal.actions(t.s, t.id('A')).find((a) => a.id.includes(k) && !a.no)!.id;
    t.act(can('core.chest')); t.act(can('core.take-item'));
    expect(t.evs('note').filter((e) => e.k === 'treasureAgain').map((e) => e.why)).toEqual(['owned']);
    const copies = (t.u('A').items as Item[]).filter((x) => x.e === 'itm.whisper').reduce((n, x) => n + x.q, 0) + loot(t).flatMap((o) => o.x.items as Item[]).filter((x) => x.e === 'itm.whisper').length;
    expect(copies).toBe(1);
  });
  it('audit rule.7-6-1 (3456, 3457), rule.7-6-2 (3475): treasure in a bundle that a rival takes up is theirs, and an artifact in it no longer the first party\'s', () => {
    const own = (held: number, owner: number): string[] => {
      const t = board({ apl: 9, duel: true }), c = CHARTS.get('Tier 5 Legendary Artifact Weapons')!, i = c.rows.findIndex((r) => r.x.item.e === 'itm.whisper') + 1, row = RESULTS.get(5)!.find((r) => r.refs[0] === c.name)!;
      t.run((g) => { const o = addObj(g, { at: t.sq(1, 0), kind: 'loot', name: 'Bundle', carry: true, x: { pass: true, coins: 0, items: [{ e: 'itm.whisper', q: 1 }] as never } }); o.owner = owner as 0; if (held >= 0) { o.held = held; g.s.units[held].carry.push(o.id); } });
      t.dice([100, row.f[0]], [12, i], [100, 95], [12, i]).run((g) => g.push('treasure', { u: t.id('A'), n: 1, ent: 'rule.7-6-1' }));
      return t.evs('note').filter((e) => e.k === 'treasureAgain').map((e) => String(e.why));
    };
    // The first party's own, lying or in hand. In the hands of the rival it is a different matter: one roll, and Whisper is gained.
    expect(own(-1, 0)).toEqual(['owned']);
    expect(own(0, 0)).toEqual(['owned']);
    expect(own(1, 0)).toEqual([]);
  });
});

describe('Finished items in shops (7.5, 7.11, 15482, 15483)', () => {
  /** What the Grand Hall says of a printed item. RC532 15591: "items from the Tier 1 and Tier 2 Enhanced tables at list price. Every other enhanced item [...] requires Commission Rare Item". */
  const shop = (x: Printed, apl: number): [string | null, number | null] => {
    const rank = x.kind === 'enhanced' ? Math.max(x.plus, Math.min(...every().filter((y) => y.id === x.id).map((y) => y.tier))) : x.tier;
    if (rank === 5 || (rank === 4 && apl < 7)) return [null, null];
    if (rank === 4) return ['commission', Math.floor((x.cost * 125) / 100)];
    return [rank === 3 || x.kind === 'special' ? 'commission' : 'market', x.cost];
  };
  it('rule.7-5 (3432 to 3435, 15482, 15483): every printed item of every table has its price and its way into a shop at each APL', () => {
    for (const x of every()) for (let apl = 1; apl <= 10; apl++) { const w = ware(x.item, apl); expect([w.price, w.how, w.cost, !!w.no], `line ${x.line}, APL ${apl}`).toEqual([x.cost, ...shop(x, apl), w.how === null]); }
    const all = new Set(wares(5).map((x) => itemId(x.item)));
    expect(every().filter((x) => !all.has(x.id))).toEqual([]);
  });
  it('rule.7-5 (3433 to 3435): the Item Tier is that of its table, and of the lowest table for an enhanced item', () => {
    for (const x of every()) expect(itemTier(x.item), `line ${x.line}`).toBe(Math.min(...every().filter((y) => y.id === x.id).map((y) => y.tier)));
  });
  it('rule.7-11 (3742): 2,000 random pairs of a mundane item and a quality are priced only where a table prints them, and otherwise keep the value of the item', () => {
    const print = new Map(every().map((x) => [x.id, x.cost])), p = dicer(42), bases = [...raw('weapons'), ...raw('armours'), ...raw('shields')].filter((x) => x.cost), quals = raw('qualities');
    let none = 0;
    for (let i = 0; i < 2000; i++) {
      const b = bases[p(bases.length) - 1], q = quals.filter((y) => (y.of === 'weapon') === b.id.startsWith('wpn.'))[p(12) - 1], plus = Number(/\+(\d)$/.exec(q.name)?.[1] ?? 0), it: Finished = { e: b.id, qual: [q.id], ...(plus ? { plus } : {}) }, cost = print.get(`${b.id}|${plus ? '' : q.id}|${plus}`);
      expect([listPrice(it), priceOf(it), ware(it, 10).price], `${q.name} ${b.name}`).toEqual([cost ?? null, cost ?? b.cost, cost ?? null]);
      if (cost === undefined) { none++; expect([ware(it, 10).how, ware(it, 10).cost]).toEqual([null, null]); }
    }
    expect(none).toBeGreaterThan(500);
  });
});

describe('Random Monster Groups (9.8, 10.6.4)', () => {
  for (const b of BANDS) it(`${b.id} (${b.line + 2}): forty cells as printed, and 120 random Groups beside random others by the rules of 9.8`, () => {
    const own = JSON.parse(readFileSync(join(import.meta.dirname, '../../data/ledger/entries.json'), 'utf8')).find((x: { id: string }) => x.id === b.id);
    expect(own.lines).toEqual([b.line, b.end]);
    const l = packs(b);
    for (let h = 1; h <= 4; h++) for (const apl of [b.apl, b.apl + 1]) expect(column(b.climate, apl, h), `${h} Heroes, APL ${apl}`).toEqual(l[h - 1]);
    for (let seed = 1; seed <= 120; seed++) {
      const p = dicer(b.line * 1000 + seed), h = p(4), cells = l[h - 1], made: Pack[][] = [];
      // Often a few Groups, and sometimes nearly the whole column, so that duplicates come to be allowed.
      for (let k = p(3) === 1 ? p(14) : p(6) - 1; k > 0; k--) { const x = cells[p(10) - 1]; if (p(4) === 1 || !made.some((m) => same(m, x))) made.push(x); }
      const want = pack(cells, made, p), t = board({ apl: b.apl + p(2) - 1, size: h });
      if (!want) { expect(() => rollPack({} as never, t.s, b.climate, made, h)).toThrow('Elite'); continue; }
      expect(play(t, want.dice, (g) => rollPack(g, g.s, b.climate, made, h)), `seed ${seed}`).toEqual(want.group);
    }
  });
  it('rule.9-8 (10543 to 10551): 1,200 whole adventures of up to six Groups follow the rules from the first Group to the last', () => {
    let conc = 0, dup = 0;
    for (let seed = 1; seed <= 1200; seed++) {
      const p = dicer(70000 + seed), b = BANDS[p(BANDS.length) - 1], h = p(4), cells = packs(b)[h - 1], t = board({ apl: b.apl, size: h }), made: Pack[][] = [], dice: Roll[] = [];
      for (let n = finalGroups(p(2) * h, p(4) - 1); n > 0; n--) { const x = pack(cells, made, p)!; dice.push(...x.dice); made.push(x.group); if (x.twice) conc++; }
      dup += dice.length - made.length;
      const got: Pack[][] = [];
      play(t, dice, (g) => { while (got.length < made.length) got.push(rollPack(g, g.s, b.climate, got, h)); });
      expect(got, `seed ${seed}`).toEqual(made);
      expect(made.every((x, i) => made.every((y, k) => i === k || !same(x, y))), `seed ${seed}`).toBe(true);
    }
    expect([conc > 100, dup > conc]).toEqual([true, true]);
  });
  it('rule.9-8 (10543 to 10551, 14916 to 14934, 14963, 14973 to 14980): 48 adventures laid out by the game itself have the Groups that their own dice give', () => {
    // Bare adventures on the first map of each Climate. Nothing but their own reserve keeps room for a Group.
    const was = [SCN.scenarios, SCN.secondaries, SCN.weathers].map((m) => [m, new Map<string, unknown>(m)] as const);
    try {
      for (const [m] of was) m.clear();
      for (let seed = 1; seed <= 48; seed++) {
        const p = dicer(800 + seed), climate = ['greenmark', 'ashlands', 'undermarches', 'pale-city', 'sun-drowned', 'mire'][seed % 6], id = `scn.${climate}-1`, size = p(4), duel = p(2) === 1, reserve = p(6) - 1, minionSwarm = p(2) === 1, lvl = [p(10), p(10)];
        SCN.scenarios.set(id, { id, rounds: 4, minionSwarm, reserve, deploy: { zones: ['A', 'B'], word: 'edge' }, judge: { out: 'half', done: () => false, tie: () => 0 } } as never);
        const party = (side: 0 | 1): { side: 0 | 1; name: string; heroes: any[] } => ({ side, name: `Party ${side + 1}`, heroes: Array.from({ length: size }, (_, i) => ({ ...printed(db, 'hero.basic.ironscar'), id: `h${side}${i}`, lvl: lvl[side] })) });
        let r = newGame({ seed, mode: duel ? 'pvpve' : 'pve', profile: 'core', scenario: id, size, variants: ['auto-setup'] }, { parties: duel ? [party(0), party(1)] : [party(0)] });
        const ev = [...r.events];
        for (let i = 0; r.next && r.state.round < 1 && i < 200; i++) { r = step(r.state, legal.fallback(r.state, r.next)!); ev.push(...r.events); }
        const s = r.state, apl = duel ? Math.floor((lvl[0] + lvl[1]) / 2) : lvl[0], total = duel ? 2 * size : size, text = `seed ${seed}: ${climate}, APL ${apl}, ${total} Heroes, ${reserve} reserved`;
        expect([s.round, s.apl], text).toEqual([1, apl]);
        const d10 = ev.filter((e) => e.t === 'roll' && String(e.why).startsWith('Random Monsters')), cells = packs(BANDS.find((b) => b.climate === climate && (b.apl === apl || b.apl + 1 === apl))!)[size - 1], made: Pack[][] = [];
        let at = 0;
        for (let n = Math.min(6 - reserve, total === 1 ? 2 : total === 2 ? 3 : total < 5 ? 4 : 5); n > 0; n--) made.push(pack(cells, made, () => Number(d10[at++].r))!.group);
        expect(at, `${text}: dice`).toBe(d10.length);
        const want = made.map((g) => g.flatMap((x) => Array.from({ length: x.n + (minionSwarm && size === 4 && role.get(x.mon) === 'Minion' ? 1 : 0) }, () => x.mon)).sort());
        expect(s.groups.map((g) => g.units.map((u) => s.units[u].key).sort()), text).toEqual(want);
        // The Monster Phase may come first (14754), and a Group that sees a Hero then wakes: every other Group is still Resting (14963).
        const woken = new Set(ev.filter((e) => e.t === 'wake').map((e) => Number(e.g)));
        expect(s.groups.filter((g) => g.awake && !woken.has(g.n)), `${text}: Resting`).toEqual([]);
      }
    } finally { for (const [m, old] of was) { m.clear(); for (const [k, x] of old) (m as Map<string, unknown>).set(k, x); } }
  });
  it('rule.9-8 (10547): a Group that is rolled is a copy, so that what happens to it changes neither the table nor a later roll', () => {
    const t = board({ apl: 1, size: 4 }), a = play(t, [[10, 1]], (g) => rollPack(g, g.s, 'greenmark', [], 4)), was = JSON.stringify(a);
    a[0].n = 99; a.push({ mon: 'mon.goblin', n: 1 });
    expect(JSON.stringify(column('greenmark', 1, 4)[0])).toBe(was);
  });
  it('rule.9-8 (10545, 14926 to 14934): the number of Groups for every number of Heroes and of reserved Groups', () => {
    const l = read(lineOf('#### 10.6.4 Final Random Monster Groups')).rows.map((r) => { const m = /^(\d)(?:–(\d))? Hero(?:es)?$/.exec(r.c[0])!; return { a: Number(m[1]), b: Number(m[2] ?? m[1]), n: Number(r.c[1]) }; });
    for (let heroes = 1; heroes <= 8; heroes++) for (let keep = 0; keep <= 8; keep++) { const n = l.find((x) => heroes >= x.a && heroes <= x.b)!.n; expect(finalGroups(heroes, keep), `${heroes} Heroes, ${keep} reserved`).toBe(n > 6 - keep ? Math.max(0, 6 - keep) : n); }
  });
});
