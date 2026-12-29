// Treasure (7.6), finished items and their prices (7.5 and 7.11), and Random Monster Groups (9.8 and 10.6.4).
// Every table is read again from the manuscript here, with a reader of its own, and compared with what the game rolls on.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import type { G } from '../../src/engine/core.ts';
import { SETUP, newGame } from '../../src/engine/index.ts';
import { stand } from '../../src/engine/setup.ts';
import { T, itemId, plusOf, priceOf, type Finished } from '../../src/scenarios/data.ts';
import { account, finishWith } from '../../src/scenarios/judge.ts';
import { addObj } from '../../src/scenarios/objects.ts';
import { column, finalGroups, rollPack, roleOf, swarm, type Pack } from '../../src/scenarios/random.ts';
import { itemTier, listPrice, rarityOf, rollTable, tierOf, treasureRoll, ware, wares, type Haul, type Item } from '../../src/scenarios/treasure.ts';
import { nameOf, setDb } from '../../src/ui/book.ts';
import { Log, type Line } from '../../src/ui/log.ts';
import { C, board, legal, ready, table, Table, type Db, type Roll } from '../kit.ts';
import { printed } from '../../src/setup/heroes.ts';
import { readManuscript } from '../../extract/lib/source.ts';

/* ------------------------------------------------------------ the manuscript */

const MS = ['', ...readManuscript().lines];
const bare = (x: string): string => x.replace(/\*/g, '').trim();
const cells = (n: number): string[] => MS[n].split('|').slice(1, -1).map(bare);
const slug = (x: string): string => x.toLowerCase().replace(/[’']/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const find = (l: string, from = 1): number => { const n = MS.indexOf(l, from); if (n < 0) throw new Error(`The manuscript has no line "${l}"`); return n; };
/** The rows of the first table at or after a line, without its two header lines, each with its line. */
function rowsAt(n: number): { n: number; c: string[] }[] {
  while (!MS[n].startsWith('|')) n++;
  const out: { n: number; c: string[] }[] = [];
  for (n += 2; MS[n].startsWith('|'); n++) out.push({ n, c: cells(n) });
  return out;
}
const range = (x: string): [number, number] => { const l = x.split('–').map(Number); return [l[0], l[l.length - 1]]; };

let db: Db;
const raw = <X = any>(f: string): X[] => (db.raw as unknown as Record<string, X[]>)[f];
/** The id of an entry with this printed name, in these files. Exactly one must have it. */
function named(name: string, ...files: string[]): string {
  const l = files.flatMap((f) => raw<{ id: string; name: string; aka?: string }>(f)).filter((x) => x.name === name || (x.aka && (x.aka === name || `${x.name} (${x.aka})` === name)));
  if (l.length !== 1) throw new Error(`${l.length} entries are named "${name}"`);
  return l[0].id;
}

/* -------------------------------------------------------------- small helpers */

const bench = (x: { apl?: number; size?: number; duel?: boolean; items?: Item[]; rules?: string[] } = {}): Table => table({
  rows: ['A...B...'], apl: x.apl ?? 1, size: x.size ?? 1,
  who: { A: { plain: [1, 1, 1, 1], rec: { items: x.items ?? [] }, rules: x.rules ?? [] }, ...(x.duel ? { B: { plain: [1, 1, 1, 1], side: 1 as const } } : {}) },
});
/** Runs code of the engine with these dice, and checks that it used all of them. */
function rolled<X>(t: Table, dice: Roll[], f: (g: G) => X): X {
  let out!: X;
  t.dice(...dice).run((g) => { out = f(g); });
  expect(t.left, 'dice left over').toBe(0);
  return out;
}
const one = (dice: Roll[], o: { tier?: number; mode?: 'normal' | 'adv' | 'dis'; t?: Table; side?: number } = {}): Haul => rolled(o.t ?? bench(), dice, (g) => treasureRoll(g, o.side ?? 0, o.tier ?? 1, o.mode ?? 'normal'));
/** The whole frame, as a marker starts it: what lies with the looting Hero at the end. */
const marker = (t: Table, dice: Roll[], v: Record<string, unknown> = {}): Haul => { rolled(t, dice, (g) => g.push('treasure', { u: t.id('A'), n: 1, ...v })); const o = t.s.objs[t.s.objs.length - 1]; return { coins: Number(o.x!.coins), items: o.x!.items as unknown as Item[] }; };
const ids = (h: Haul): string[] => h.items.map((x) => itemId(x));
/** Rows of a Tier by the table that they roll on: the lowest face that gives it. */
const faceOf = (tier: number, name: string): number => { const l = T.treasure.filter((r) => r.tier === tier && String(r.result).includes(`**${name}**`)); return l[l.length - 1].roll[0]; };
/** The place of an entry in a table, for a scripted die: the face, or its number in a Random Determination. */
const spot = (id: string, e: string): number => { const l = T.tables.get(id)!.entries as { roll?: [number, number]; item: { e: string } }[], i = l.findIndex((x) => x.item.e === e); if (i < 0) throw new Error(`${e} is not in ${id}`); return l[i].roll?.[0] ?? i + 1; };
const rdDie = (n: number): number => [2, 3, 4, 6, 8, 10, 12, 20, 100].find((d) => d >= n)!;
const dieOf = (id: string): number => { const t = T.tables.get(id)!; return t.die || rdDie(t.entries.length); };

beforeAll(async () => { db = await ready(); setDb(db); });

/* ------------------------------------------------------------- treasure rolls */

describe('Treasure rolls (7.6.1)', () => {
  it('rule.7-6-1 (3451): with Disadvantage, 1d100 is rolled twice and the lower result counts', () => {
    // 27 to 36 is 13c and a Healing Potion. 82 to 100 is a Special Weapon.
    expect(one([[100, 90, 'Treasure'], [100, 30, 'Disadvantage']], { mode: 'dis' })).toEqual({ coins: 13, items: [{ e: 'pot.t1.healing-potion', q: 1 }] });
    expect(one([[100, 30], [100, 90]], { mode: 'dis' }).coins).toBe(13);
    expect(one([[100, 30], [100, 90, 'Advantage'], [10, 1]], { mode: 'adv' }).coins).toBe(16);
  });
  it('rule.7-6-1 (3452): one Treasure roll is one 1d100, and faces 1 and 100 are on the table of every Tier', () => {
    expect(one([[100, 27]]).coins).toBe(13);
    for (const tier of [1, 2, 3, 4, 5]) for (const r of [1, 100]) expect(T.treasure.filter((x) => x.tier === tier && r >= x.roll[0] && r <= x.roll[1])).toHaveLength(1);
  });
  it('rule.7-6-1 (3453, 3454): two and three Treasure rolls give every result, and equal finds are counted together', () => {
    expect(marker(bench(), [[100, 27], [100, 36]], { n: 2 })).toEqual({ coins: 26, items: [{ e: 'pot.t1.healing-potion', q: 2 }] });
    const h = marker(bench(), [[100, 27], [100, 24], [20, 1, 'Tier 1 Poisons'], [100, 45], [20, 3, 'Enhanced Weapon']], { n: 3 });
    expect(h.coins).toBe(13 + 12 + 12);
    expect(h.items).toEqual([{ e: 'pot.t1.healing-potion', q: 1 }, { e: 'psn.t1.basic-venom', q: 1 }, { e: 'wpn.mace', qual: ['qual.w.masterwork'], q: 1 }]);
  });
  it('rule.7-6-1 (3451, 3453): every roll of a marker with Disadvantage has it', () => {
    expect(marker(bench(), [[100, 30], [100, 90], [100, 90], [100, 30]], { n: 2, mode: 'dis' }).items).toEqual([{ e: 'pot.t1.healing-potion', q: 2 }]);
  });
  it('rule.7-6-1 (3483, 14685): a Hoard Chest banks its rewards at once for the party of the Hero who opens it, and nothing is left to carry', () => {
    const t = bench();
    t.run((g) => { addObj(g, { at: t.sq(1, 0), kind: 'chest', name: 'Hoard Chest', rolls: { n: 2, mode: 'dis', banked: true } }); });
    t.start('A').dice([100, 30], [100, 90], [100, 30], [100, 90]).act(legal.actions(t.s, t.id('A')).find((a) => a.id.includes('core.chest') && !a.no)!.id);
    expect(t.left).toBe(0);
    expect(t.s.objs.filter((o) => !o.gone)).toEqual([]);
    expect(t.s.parties[0]!.coins).toMatchObject([{ n: 26, why: 'Hoard Chest', banked: true, items: [{ e: 'pot.t1.healing-potion', q: 2 }] }]);
    expect(t.s.parties[1]?.coins ?? []).toEqual([]);
  });
  it('rule.7-6-1 (3456, 3457): a chest resolves its rolls when it is opened, lays the find with that Hero, and yields nothing twice', () => {
    const t = bench();
    t.run((g) => { addObj(g, { at: t.sq(1, 0), kind: 'chest', name: 'Treasure Chest', rolls: { n: 2, mode: 'dis' } }); });
    t.start('A');
    const open = (): string[] => legal.actions(t.s, t.id('A')).filter((a) => a.id.includes('core.chest') && !a.no).map((a) => a.id);
    expect(open()).toHaveLength(1);
    t.dice([100, 30], [100, 90], [100, 30], [100, 90]).act(open()[0]);
    expect(t.left).toBe(0);
    expect(open()).toEqual([]);
    expect(t.s.objs[0].gone).toBe(true);
    const loot = t.s.objs[1];
    expect([loot.kind, loot.held, loot.x!.coins, loot.x!.items]).toEqual(['loot', t.id('A'), 26, [{ e: 'pot.t1.healing-potion', q: 2 }]]);
    // 3481: nothing is banked yet.
    expect(account(t.s, 0)).toBe(0);
  });
  it('rule.7-6-1 (3458): coins and items count toward the Coin Value of the party that found them, an item at its list price', () => {
    const t = bench({ duel: true });
    rolled(t, [[100, 45], [20, 7, 'Enhanced Weapon']], (g) => g.push('treasure', { u: t.id('A'), n: 1 }));
    // 12c and a Masterwork Longsword, 18c by line 3865.
    expect(cells(3860)).toEqual(['7', 'Masterwork Longsword', '18']);
    expect([account(t.s, 0), account(t.s, 1)]).toEqual([30, 0]);
    expect(t.s.parties[0]!.coins.every((x) => !x.banked)).toBe(true);
  });
  it('rule.7-6-1 (3459): what else a marker holds comes in addition, in full', () => {
    const h = marker(bench(), [[100, 27]], { coins: 5, items: [{ e: 'wpn.dagger', qual: ['qual.w.silvered'], q: 1 }] });
    expect(h).toEqual({ coins: 18, items: [{ e: 'wpn.dagger', qual: ['qual.w.silvered'], q: 1 }, { e: 'pot.t1.healing-potion', q: 1 }] });
  });
  it('rule.7-6-1 (3453, 3459, 3460): each Treasure roll is reported with its own find, whatever else the marker holds and however many rolls find the same item', () => {
    const t = bench(), dagger = { e: 'wpn.dagger', qual: ['qual.w.silvered'], q: 1 };
    expect(marker(t, [[100, 27], [100, 36], [100, 30]], { n: 3, coins: 5, items: [dagger] })).toEqual({ coins: 5 + 3 * 13, items: [dagger, { e: 'pot.t1.healing-potion', q: 3 }] });
    expect(t.evs('note').filter((e) => e.k === 'treasure').map((e) => [e.r, e.coins, e.items])).toEqual([27, 36, 30].map((r) => [r, 13, [{ e: 'pot.t1.healing-potion', q: 1 }]]));
  });
  it('rule.7-6-1 (3461): Advantage and Disadvantage do not stack, and one of each cancels any number of the other', () => {
    C.addRule('test.lucky', 'test.lucky', { name: 'Lucky find', mods: [{ q: 'treasureAdv', v: 1 }] });
    C.addRule('test.luckier', 'test.luckier', { name: 'Luckier find', mods: [{ q: 'treasureAdv', v: 1 }] });
    C.addRule('test.unlucky', 'test.unlucky', { name: 'Unlucky find', mods: [{ q: 'treasureAdv', v: -1 }] });
    const both = ['test.lucky', 'test.luckier'];
    expect(marker(bench({ rules: both }), [[100, 1], [100, 27, 'with Advantage']]).coins).toBe(13);
    expect(marker(bench({ rules: both }), [[100, 27]], { mode: 'dis' }).coins).toBe(13);
    expect(marker(bench({ rules: [...both, 'test.unlucky'] }), [[100, 27]]).coins).toBe(13);
    expect(marker(bench({ rules: ['test.unlucky'] }), [[100, 90], [100, 27, 'with Disadvantage']], { mode: 'dis' }).coins).toBe(13);
  });
});

describe('Treasure generation (7.6.2)', () => {
  it('rule.7-6-2 (3465 to 3470): the Tier follows the APL', () => {
    const want = [3531, 3532, 3533, 3534, 3535].flatMap((n) => { const m = /^Tier (\d): APL (\d+)–(\d+)$/.exec(bare(MS[n].replace(/^\s*- /, '')))!; return [Number(m[2]), Number(m[3])].map((apl) => [apl, Number(m[1])]); });
    expect(want).toHaveLength(10);
    for (const [apl, tier] of want) expect([apl, tierOf(apl)]).toEqual([apl, tier]);
    for (const [apl, tier] of want) expect(marker(bench({ apl }), [[100, T.treasure.find((r) => r.tier === tier && r.gains[0].item)!.roll[0], `Tier ${tier}`]]).items).toHaveLength(1);
  });
  it('rule.7-6-2 (3472): the listed coins are fixed, whatever the APL and the size of the party', () => {
    expect(marker(bench({ apl: 1, size: 4 }), [[100, 27]]).coins).toBe(13);
    expect(marker(bench({ apl: 2, size: 1 }), [[100, 27]]).coins).toBe(13);
  });
  it('rule.7-6-2 (3474, 3477): a result that names two tables rolls once on each, and gives both', () => {
    // 51 to 53 on the Tier 2 table: Tier 1 Potions, and Tier 1 Special Armour and Shields.
    expect(one([[100, 51], [20, 1, 'Tier 1 Potions'], [6, 5, 'Tier 1 Special Armour and Shields']], { tier: 2 })).toEqual({ coins: 28, items: [{ e: 'pot.t1.acid', q: 1 }, { e: 'itm.vanguards-targe', q: 1 }] });
  });
  it('rule.7-6-2 (3478): scrolls take 1d2 for the tradition, 1 arcane and 2 divine, and then one roll on that table', () => {
    expect(bare(MS[3544])).toContain('roll 1d2: 1 = Arcane, 2 = Divine');
    for (const [d, trad] of [[1, 'arcane'], [2, 'divine']] as const) for (const tier of [1, 2, 3]) {
      const it = rolled(bench(), [[2, d, `Tier ${tier} Scrolls`], [20, 20, `Tier ${tier} ${trad} Scrolls`]], (g) => rollTable(g, `tier-${tier}-scrolls`));
      expect(it.e.startsWith(`scr.${trad}.t${tier}.`)).toBe(true);
    }
  });
  it('rule.7-6-2 (3479 to 3481): each Treasure Table uses only the scrolls that are its own', () => {
    const used = (tier: number): string[] => [...new Set(T.treasure.filter((r) => r.tier === tier).flatMap((r) => [...String(r.result).matchAll(/\*\*(Tier \d Scrolls)\*\*/g)].map((m) => m[1])))].sort();
    for (const n of [3545, 3546, 3547]) {
      const [a, b] = bare(MS[n]).split(/ Treasure Tables? uses? only /), scrolls = [...b.matchAll(/Tier \d Scrolls/g)].map((m) => m[0]);
      for (const m of a.matchAll(/Tier (\d)/g)) expect(used(Number(m[1])), `Tier ${m[1]}`).toEqual(scrolls);
    }
  });
  it('rule.7-6-2 (3482): enhanced treasure uses the Enhanced table of its own Tier', () => {
    let n = 0;
    for (const r of T.treasure) for (const x of r.gains) if (x.table?.includes('enhanced')) { n++; expect(T.tables.get(x.table)!.tier).toBe(r.tier); }
    expect(n).toBe(15);
  });
  it('rule.7-6-2 (3483, 3484): an item that no Hero can equip is found and secured all the same', () => {
    const t = bench({ duel: true, apl: 7 }), at = faceOf(4, 'Tier 4 Special Armour and Shields');
    rolled(t, [[100, at], [6, 5]], (g) => g.push('treasure', { u: t.id('A'), n: 1 }));
    expect(raw('special-items').find((x: { id: string }) => x.id === 'itm.bulwark-of-the-ancients').req).toEqual({ STR: 5 });
    expect(t.s.parties[0]!.coins[0].items).toEqual([{ e: 'itm.bulwark-of-the-ancients', q: 1 }]);
  });
  it('rule.7-6-2 (3483, 14685): rewards that are banked immediately go into the account of that Hero and their party at once, and nobody carries them', () => {
    expect(bare(MS[14789])).toContain('Their rewards and any Serpent Scale token are banked immediately by the retrieving Hero\'s party');
    for (const duel of [false, true]) for (const side of duel ? [0, 1] : [0]) {
      // Two rolls of 13c and a Healing Potion each, and a Serpent Scale: 2 x (2 + (4 x APL)) = 12c at APL 1.
      const t = bench({ duel }), who = side ? 'B' : 'A';
      rolled(t, [[100, 27], [100, 36]], (g) => g.push('treasure', { u: t.id(who), n: 2, coins: 12, banked: true, why: 'Hoard Chest', ent: 'scn.mire-6' }));
      const potion = priceOf({ e: 'pot.t1.healing-potion' });
      expect(potion).toBeGreaterThan(0);
      expect(t.s.parties[side]!.coins).toEqual([{ n: 38, why: 'Hoard Chest', banked: true, kind: 'loot', ent: 'scn.mire-6', items: [{ e: 'pot.t1.healing-potion', q: 2 }], worth: 2 * potion }]);
      expect(t.s.parties[1 - side]?.coins ?? []).toEqual([]);
      expect([t.s.objs.length, t.s.units[t.id(who)].carry]).toEqual([0, []]);
      expect(account(t.s, side as 0 | 1)).toBe(38 + 2 * potion);
      expect(t.evs('coins').map((e) => [e.side, e.n, e.worth, e.why, e.banked])).toEqual([[side, 38, 2 * potion, 'Hoard Chest', true]]);
    }
  });
  it('rule.7-6-2 (3483, 14855): banked rewards outlast a Catastrophe and a surrender, and the same find unbanked does not', () => {
    for (const duel of [false, true]) for (const banked of [false, true]) {
      const t = bench({ duel });
      rolled(t, [[100, 27]], (g) => g.push('treasure', { u: t.id('A'), n: 1, ...(banked ? { banked } : {}) }));
      // Unbanked, it waits: with the Hero in solo play, and in the account in competitive play (3483).
      expect([t.s.objs.length, t.s.parties[0]!.coins.map((c) => c.banked)]).toEqual(banked ? [0, [true]] : duel ? [0, [false]] : [1, []]);
      t.run((g) => finishWith(g, duel ? 1 : -1, duel ? 'conceded' : 'catastrophe', 'It is over.'));
      const a = (t.s.over!.detail as any).accounts[0];
      expect([a.coins, a.items]).toEqual(banked ? [13, [{ e: 'pot.t1.healing-potion', q: 1 }]] : [0, []]);
    }
  });
});

describe('Legendary Artifacts in treasure (7.6.2)', () => {
  const WEAPONS = 'tier-5-legendary-artifact-weapons', ARTIFACTS = 'tier-5-legendary-artifacts', SHIELDS = 'tier-5-enhanced-shield-table';
  const at = (name: string): number => faceOf(5, name);
  const face = (id: string, e: string): Roll => [dieOf(id), spot(id, e)];
  const notes = (t: Table, k: string): string[] => t.evs('note').filter((e) => e.k === k).map((e) => String(e.why ?? e.n));

  it('rule.7-6-2 (3475): an artifact that the party controls is rolled again once, as a whole result', () => {
    const t = bench({ apl: 9, items: [{ e: 'itm.whisper', q: 1 }] });
    // The second result is an ordinary one: its own coins, and nothing of the first.
    const h = one([[100, at('Tier 5 Legendary Artifact Weapons')], face(WEAPONS, 'itm.whisper'), [100, 6]], { t, tier: 5 });
    expect(h).toEqual({ coins: 44, items: [{ e: named('Potion of Superior Healing', 'potions'), q: 1 }] });
    expect(notes(t, 'treasureAgain')).toEqual(['owned']);
  });
  it('rule.7-6-2 (3475): the same artifact again becomes half its list price, rounded down, beside the coins of the result', () => {
    const t = bench({ apl: 9, items: [{ e: 'itm.void-weaver', q: 1 }] }), r = at('Tier 5 Legendary Artifact Weapons');
    expect(one([[100, r], face(WEAPONS, 'itm.void-weaver'), [100, r], face(WEAPONS, 'itm.void-weaver')], { t, tier: 5 })).toEqual({ coins: 62 + 61, items: [] });
    expect(priceOf({ e: 'itm.void-weaver' })).toBe(122);
    // Nothing was gained, so the limit of one is still untouched.
    expect(one([[100, r], face(WEAPONS, 'itm.whisper')], { t, tier: 5 }).items).toEqual([{ e: 'itm.whisper', q: 1 }]);
  });
  it('rule.7-6-2 (3475): a different artifact on the second roll is simply gained', () => {
    const t = bench({ apl: 9, items: [{ e: 'itm.whisper', q: 1 }] });
    expect(one([[100, at('Tier 5 Legendary Artifact Weapons')], face(WEAPONS, 'itm.whisper'), [100, at('Tier 5 Legendary Artifacts')], face(ARTIFACTS, 'itm.charm-of-epic-luck')], { t, tier: 5 })).toEqual({ coins: 55, items: [{ e: 'itm.charm-of-epic-luck', q: 1 }] });
  });
  it('rule.7-6-2 (3475): Storage counts as controlled, and what the other party controls does not', () => {
    const r = at('Tier 5 Legendary Artifact Weapons'), stored = bench({ apl: 9 }).set((s) => { s.parties[0]!.x.owned = ['itm.whisper']; });
    expect(one([[100, r], face(WEAPONS, 'itm.whisper'), [100, 6]], { t: stored, tier: 5 }).coins).toBe(44);
    const duel = bench({ apl: 9, duel: true, items: [{ e: 'itm.whisper', q: 1 }] });
    expect(one([[100, r], face(WEAPONS, 'itm.whisper')], { t: duel, tier: 5, side: 1 }).items).toEqual([{ e: 'itm.whisper', q: 1 }]);
  });
  it('rule.7-6-2 (3475): a battle is told which artifacts a party controls and did not bring, and its rolls then know them', () => {
    const hero = { ...printed(db, 'hero.basic.ironscar'), lvl: 9 }, r = at('Tier 5 Legendary Artifact Weapons'), dice = (e: string): Roll[] => [[100, r], face(WEAPONS, e), [100, 6]];
    const stored = ['itm.whisper', 'itm.void-weaver'];
    // The scenario only puts both Heroes on the board.
    const make = (): Table => { const was = SETUP.build; try { SETUP.build = (s) => s.units.forEach((u) => stand(s, u, 4 * u.id)); return new Table(newGame({ seed: 1, mode: 'pvpve', profile: 'core', scenario: 'test', size: 1 }, { map: board(['A...B...']), parties: [{ side: 0, name: 'Wardens', heroes: [{ ...hero, id: 'a' }], owned: stored }, { side: 1, name: 'Rivals', heroes: [{ ...hero, id: 'b' }] }] }).state, { A: 0, B: 1 }); } finally { SETUP.build = was; } };
    expect(make().s.parties.map((p) => p!.x)).toEqual([{ owned: stored }, {}]);
    for (const e of stored) {
      const t = make();
      expect(one(dice(e), { t, tier: 5 })).toEqual({ coins: 44, items: [{ e: 'pot.t3.potion-of-superior-healing', q: 1 }] });
      expect(notes(t, 'treasureAgain')).toEqual(['owned']);
      // It is the other party's affair alone.
      expect(ids(one(dice(e).slice(0, 2), { t, tier: 5, side: 1 }))).toEqual([`${e}||0`]);
    }
    // Another artifact than those is gained, and what the campaign handed over is not changed by the battle.
    expect(ids(one([[100, r], face(WEAPONS, 'itm.maelthorns-chain')], { t: make(), tier: 5 }))).toEqual(['itm.maelthorns-chain||0']);
    expect(stored).toEqual(['itm.whisper', 'itm.void-weaver']);
  });
  it('rule.7-6-2 (3475, 3483): an artifact that was banked at once is controlled, and counts as the one of this adventure', () => {
    const t = bench({ apl: 9 }), r = at('Tier 5 Legendary Artifact Weapons');
    rolled(t, [[100, r], face(WEAPONS, 'itm.whisper')], (g) => g.push('treasure', { u: t.id('A'), n: 1, banked: true }));
    expect([t.s.parties[0]!.coins[0].items, t.s.parties[0]!.x.artifact]).toEqual([[{ e: 'itm.whisper', q: 1 }], 1]);
    // Another adventure begins with the same account: only 3475 is left to say no.
    t.set((s) => { delete s.parties[0]!.x.artifact; });
    expect(one([[100, r], face(WEAPONS, 'itm.whisper'), [100, 6]], { t, tier: 5 }).coins).toBe(44);
    expect(notes(t, 'treasureAgain')).toEqual(['owned']);
  });
  it('rule.7-6-2 (3476): after the first artifact of an adventure, a second one is rolled again, and an ordinary result then stands', () => {
    const t = bench({ apl: 9 });
    one([[100, at('Tier 5 Legendary Artifacts')], face(ARTIFACTS, 'itm.vanes-iron-cage')], { t, tier: 5 });
    expect(one([[100, 100], [100, 6]], { t, tier: 5 }).coins).toBe(44);
    expect(notes(t, 'treasureAgain')).toEqual(['limit']);
  });
  it('rule.7-6-2 (3476): if the second roll is an artifact too, its coins stay and the Tier 4 Special table of its kind is rolled', () => {
    for (const [name, lower, start] of [['Tier 5 Legendary Artifact Weapons', 'tier-4-special-weapons', 'Special Weapons'], ['Tier 5 Legendary Artifacts', 'tier-4-special-items', 'Special Items'], ['Tier 5 Legendary Artifact Armour and Shields', 'tier-4-special-armour-and-shields', 'Special Armour']]) {
      const t = bench({ apl: 9 });
      one([[100, 100], face(WEAPONS, 'itm.whisper')], { t, tier: 5 });
      const h = one([[100, 100], [100, at(name)], [dieOf(lower), 1, start]], { t, tier: 5 }), row = T.treasure.find((x) => x.tier === 5 && at(name) === x.roll[0])!;
      expect(h.coins, name).toBe(row.coins);
      expect(h.items.map((x) => itemTier(x)), name).toEqual([4]);
      expect(T.tables.get(lower)!.entries[0].item.e).toBe(h.items[0].e);
    }
  });
  it('rule.7-6-2 (3476): the limit holds for each party, and for one adventure', () => {
    const t = bench({ apl: 9, duel: true }), r = at('Tier 5 Legendary Artifact Weapons');
    one([[100, r], face(WEAPONS, 'itm.whisper')], { t, tier: 5 });
    expect(ids(one([[100, r], face(WEAPONS, 'itm.void-weaver')], { t, tier: 5, side: 1 }))).toEqual(['itm.void-weaver||0']);
    expect(bench({ apl: 9 }).s.parties[0]!.x.artifact).toBeUndefined();
  });
  it('rule.7-6-2 (3476, 4144): the Enhanced Shield Table holds no artifact, and is never rolled again (owner, on 4126 to 4145)', () => {
    const t = bench({ apl: 9 }), r = at('Tier 5 Enhanced Shield Table'), row = T.treasure.find((x) => x.tier === 5 && x.roll[0] === r)!;
    one([[100, 100], face(WEAPONS, 'itm.whisper')], { t, tier: 5 });
    expect(one([[100, r], [20, 18]], { t, tier: 5 })).toEqual({ coins: row.coins, items: [{ e: 'itm.bulwark-of-the-ancients', q: 1 }] });
    expect(notes(t, 'treasureAgain')).toEqual([]);
    for (let d = 16; d <= 20; d++) expect(one([[100, r], [20, d]], { t, tier: 5 }).items).toEqual([{ e: d < 18 ? 'itm.gorgon-faced-wall-shield' : 'itm.bulwark-of-the-ancients', q: 1 }]);
    // RC531 prints the table without them, 16 to 17 and 18 to 20 (4215, 4216): "| 16–17 | Gorgon-Faced Wall Shield | 76 |", "| 18–20 | Bulwark of the Ancients | 80 |". With no artifact on it, no result is ever sent elsewhere.
    expect([MS[4210], MS[4211]]).toEqual(['| 16–17 | Gorgon-Faced Wall Shield | 76 |', '| 18–20 | Bulwark of the Ancients | 80 |']);
    expect(T.tables.get(SHIELDS)!.instead).toBeUndefined();
  });
  it('rule.7-6-2 (3475, 3476): seeded rolls of every Tier never give a second artifact, or one that the party controls', () => {
    let artifacts = 0, again = 0;
    for (let seed = 1; seed <= 120; seed++) {
      const t = table({ rows: ['A'], seed, apl: 9, who: { A: { plain: [0, 0, 0, 0], rec: { items: [{ e: 'itm.whisper', q: 1 }] } } } }), found: Item[] = [];
      t.run((g) => { for (let i = 0; i < 12; i++) found.push(...treasureRoll(g, 0, 1 + ((seed + i) % 5), (['normal', 'adv', 'dis'] as const)[i % 3]).items); });
      const l = found.filter((x) => itemTier(x) === 5 && x.e.startsWith('itm.'));
      expect(l.reduce((n, x) => n + x.q, 0), `seed ${seed}`).toBeLessThan(2);
      expect(l.map((x) => x.e)).not.toContain('itm.whisper');
      for (const x of found) expect(listPrice(x), itemId(x)).toBeGreaterThan(0);
      artifacts += l.length; again += notes(t, 'treasureAgain').length;
    }
    expect([artifacts > 20, again > 3]).toEqual([true, true]);
  });
});

describe('What the log says of a Treasure roll', () => {
  const told = (t: Table): Line[] => { const l = new Log({ name: (e) => nameOf(e) }); for (const e of t.ev) l.add(e, t.s); return l.lines.filter((x) => x.k === 'say'); };
  const say = (t: Table): string => told(t).map((x) => x.text).join(' ');
  const r = (name: string): number => faceOf(5, name), on = (id: string, e: string): Roll => [dieOf(id), spot(id, e)], W = 'tier-5-legendary-artifact-weapons', LW = 'Tier 5 Legendary Artifact Weapons';

  it('rule.7-6-1 (3451, 3453, 3460): an opened chest tells every roll with its dice, and what it gives', () => {
    const open = (duel: boolean): Table => {
      const t = bench({ duel });
      t.run((g) => { addObj(g, { at: t.sq(1, 0), kind: 'chest', name: 'Treasure Chest', rolls: { n: 2, mode: 'dis' } }); });
      t.start('A').dice([100, 45], [100, 90], [20, 1], [100, 90], [100, 30]).act(legal.actions(t.s, t.id('A')).find((a) => a.id.includes('core.chest'))!.id);
      return t;
    };
    const rolls = '**Treasure roll**, Tier 1: with **Disadvantage**, 1d100 = 45 and 90, keep 45. It gives 12c and **Masterwork Dagger**. **Treasure roll**, Tier 1: with **Disadvantage**, 1d100 = 90 and 30, keep 30. It gives 13c and **Healing Potion**.';
    const t = open(false), l = told(t);
    expect(l.map((x) => x.text)).toEqual(['On the battlefield: the Treasure Chest at B1.', `A uses **Interact** to open the Treasure Chest. ${rolls} A picks up the Treasure Chest.`]);
    expect(l[1].sums.map((x) => [x.label, x.dice, x.parts.map((p) => p.text), x.total])).toEqual([
      ['Treasure roll, Tier 1', [{ d: 100, r: 45, kept: true }, { d: 100, r: 90, kept: false }], ['12c + roll on the Tier 1 Enhanced Weapon Table'], '12c and Masterwork Dagger'],
      ['Treasure roll, Tier 1', [{ d: 100, r: 90, kept: false }, { d: 100, r: 30, kept: true }], ['13c + Healing Potion'], '13c and Healing Potion'],
    ]);
    expect(l[1].ents).toContain('rule.7-6-1');
    expect(told(open(true))[1].text).toBe(`A uses **Interact** to open the Treasure Chest. ${rolls} Party gains 25c, **Masterwork Dagger**, and **Healing Potion**: Treasure Chest.`);
  });
  it('rule.7-6-1 (3452): one roll without Advantage, and one with it', () => {
    const t = bench();
    one([[100, 27]], { t });
    expect(say(t)).toBe('**Treasure roll**, Tier 1: 1d100 = 27. It gives 13c and **Healing Potion**.');
    const u = bench();
    one([[100, 1], [100, 27]], { t: u, mode: 'adv' });
    expect(say(u)).toBe('**Treasure roll**, Tier 1: with **Advantage**, 1d100 = 1 and 27, keep 27. It gives 13c and **Healing Potion**.');
  });
  it('rule.7-6-2 (3475): why an artifact that the party controls is rolled again, and what half its price is for', () => {
    const t = bench({ apl: 9, items: [{ e: 'itm.void-weaver', q: 1 }] }), n = r(LW);
    one([[100, n], on(W, 'itm.void-weaver'), [100, n], on(W, 'itm.void-weaver')], { t, tier: 5 });
    expect(say(t)).toBe(`**Treasure roll**, Tier 5: 1d100 = ${n}. It gives **Void-Weaver**, which Party controls already, so the whole result is rolled again. **Treasure roll**, Tier 5: 1d100 = ${n}. It gives 123c. Party controls **Void-Weaver** already, so half its list price, 61c, takes its place.`);
    expect(told(t)[0].ents).toContain('rule.7-6-2');
  });
  it('rule.7-6-2 (3476): why a second artifact is rolled again, and where the item then comes from', () => {
    const t = bench({ apl: 9 }), n = r(LW);
    one([[100, n], on(W, 'itm.whisper')], { t, tier: 5 });
    t.ev = [];
    const h = one([[100, n], [100, n], [dieOf('tier-4-special-weapons'), 1]], { t, tier: 5 });
    expect(say(t)).toBe(`**Treasure roll**, Tier 5: 1d100 = ${n}. It gives another **Legendary Artifact**, and Party may find only 1 in an adventure, so the whole result is rolled again. **Treasure roll**, Tier 5: 1d100 = ${n}. It gives 62c and **${nameOf(h.items[0].e)}**. Party may find only 1 **Legendary Artifact** in an adventure, so the item comes from the Tier 4 Special Weapons table.`);
  });
  it('rule.7-6-2 (3483): rewards that are banked at once are told as banked', () => {
    const t = bench();
    rolled(t, [[100, 27], [100, 36]], (g) => g.push('treasure', { u: t.id('A'), n: 2, banked: true, why: 'Hoard Chest' }));
    expect(say(t)).toMatch(/ Party banks 26c and 2 × \*\*Healing Potion\*\* at once: Hoard Chest\.$/);
  });
  it('rule.7-6-1 (3453): the log gives every enhanced item its printed name', () => {
    for (const x of raw('enhanced')) if (!x.item) {
      const t = bench();
      t.run((g) => g.emit('coins', { side: 0, n: 0, why: 'Test', items: [{ e: x.base, qual: x.qualities, plus: x.plus, q: 1 }] }));
      expect(say(t), `line ${x.line}`).toBe(`Party gains **${x.name}**: Test.`);
    }
  });
});

/** What a printed result of a Treasure Table names: its coins, and the tables or the item. */
const readResult = (x: string): { coins: number; tables: string[]; item?: string } => { const m = /^(\d+)c \+ (?:roll on the (.+?)(?: and the (.+))?|(.+))$/.exec(x)!; return { coins: Number(m[1]), tables: [m[2], m[3]].filter(Boolean), ...(m[4] ? { item: m[4] } : {}) }; };
describe('Treasure Tables (7.6)', () => {
  for (const tier of [1, 2, 3, 4, 5]) {
    const head = MS.findIndex((x) => x.startsWith(`#### Tier ${tier} Treasure Table`)), rows = rowsAt(head);
    it(`rule.7-6.tier-${tier}-treasure-table (${head + 2}): every row is as printed, and covers 1d100 once with its printed chance`, () => {
      const e = JSON.parse(readFileSync(join(import.meta.dirname, '../../data/ledger/entries.json'), 'utf8')).find((x: { id: string }) => x.id === `rule.7-6.tier-${tier}-treasure-table`);
      expect(e.lines).toEqual([head + 2, rows[rows.length - 1].n]);
      const mine = T.treasure.filter((x) => x.tier === tier);
      expect(mine).toHaveLength(rows.length);
      let next = 1;
      rows.forEach(({ n, c }, i) => {
        const [a, b] = range(c[0]), x = readResult(c[1]);
        expect(a, `line ${n}`).toBe(next); next = b + 1;
        expect(`${b - a + 1}%`, `line ${n}`).toBe(c[2]);
        expect([mine[i].line, mine[i].roll, mine[i].coins], `line ${n}`).toEqual([n, [a, b], x.coins]);
        const got = (mine[i].gains as { table?: string; item?: { e: string } }[]).map((y) => (y.table ? T.tables.get(y.table)!.name : C.name(y.item!.e)));
        expect(got, `line ${n}`).toEqual(x.item ? [x.item] : x.tables);
      });
      expect(next).toBe(101);
    });
    it(`rule.7-6.tier-${tier}-treasure-table (${head + 2}): both ends of every row give its coins and one thing from each table that it names`, () => {
      for (const { n, c } of rows) for (const d of new Set(range(c[0]))) {
        const x = readResult(c[1]), t = bench({ apl: tier * 2 }), dice: Roll[] = [[100, d, `Tier ${tier}`]], want: string[] = [];
        for (const name of x.tables) {
          let id = slug(name);
          if (name.endsWith('Scrolls')) { dice.push([2, 2, name]); id = id.replace('-scrolls', '-divine-scrolls'); }
          dice.push([dieOf(id), 1, T.tables.get(id)!.name]);
          const e = T.tables.get(id)!.entries[0].item as Finished;
          want.push(itemId(e));
        }
        if (x.item) want.push(itemId({ e: named(x.item, 'potions') }));
        const h = one(dice, { t, tier });
        expect([h.coins, ids(h)], `line ${n}, roll ${d}`).toEqual([x.coins, want]);
      }
    });
  }
  it('rule.7-6-2 (3474): every table that a result names is there whole, and each of its entries is an item of the book', () => {
    const seen = new Set<string>(), walk = (id: string): void => {
      if (seen.has(id)) return;
      seen.add(id);
      const t = T.tables.get(id)!;
      let next = 1;
      for (const x of t.entries as { roll?: [number, number]; table?: string; item?: Finished }[]) {
        if (t.die) { expect(x.roll![0], id).toBe(next); next = x.roll![1] + 1; } else expect(x.roll, id).toBeUndefined();
        if (x.table) walk(x.table); else { expect(C.names.has(x.item!.e), x.item!.e).toBe(true); expect(listPrice(x.item!), itemId(x.item!)).toBeGreaterThan(0); }
      }
      if (t.die) expect(next, id).toBe(t.die + 1);
    };
    for (const r of T.treasure) for (const x of r.gains) if (x.table) walk(x.table);
    expect(seen.size).toBe(T.tables.size - 1);
    // 4721: the one printed table that nothing rolls on.
    expect([...T.tables.keys()].filter((id) => !seen.has(id))).toEqual(['tier-5-legendary-shields']);
  });
  it('rule.7-6-2 (4681, 4682): a Special table without a die gives each of its entries by Random Determination, those of 7.17.3 included', () => {
    const id = 'tier-2-special-weapons', l = T.tables.get(id)!.entries as { item: Finished }[];
    expect(l.map((x) => C.name(x.item.e))).toContain("Cael's Brand");
    for (let i = 0; i < l.length; i++) expect(rolled(bench(), [[12, i + 1, 'Tier 2 Special Weapons']], (g) => rollTable(g, id)).e).toBe(l[i].item.e);
    // 12 is not on the list of 11: the die is rolled again.
    expect(rolled(bench(), [[12, 12], [12, 1]], (g) => rollTable(g, id)).e).toBe(l[0].item.e);
  });
});

/* ------------------------------------------------- finished items and shops */

interface Printed { line: number; tier: number; of: string; roll: [number, number]; name: string; value: number; item: Finished }
/** The fifteen Enhanced tables, read here from the manuscript. The names of the qualities and of the mundane items are in their own tables. */
function enhanced(): Printed[] {
  const out: Printed[] = [];
  for (let n = find('### 7.11 Item Qualities'); n < find('### 7.12 Shields'); n++) {
    const m = /^#### Tier (\d) Enhanced (Weapon|Armour|Shield) Table \(d20\)$/.exec(MS[n]);
    if (!m) continue;
    const of = m[2].toLowerCase(), qs = raw<{ id: string; name: string; of: string }>('qualities').filter((q) => q.of === (of === 'weapon' ? 'weapon' : 'armour'));
    for (const { n: line, c } of rowsAt(n)) {
      const q = qs.find((x) => c[1].startsWith(`${x.name} `)), special = raw<{ id: string; name: string }>('special-items').find((x) => x.name === c[1]);
      const plus = q ? Number(/\+(\d)$/.exec(q.name)?.[1] ?? 0) : 0;
      if (!!q === !!special) throw new Error(`line ${line}: ${c[1]}`);
      out.push({ line, tier: Number(m[1]), of, roll: range(c[0]), name: c[1], value: Number(c[2]), item: q ? { e: named(c[1].slice(q.name.length + 1), `${of}s`), qual: [q.id], ...(plus ? { plus } : {}) } : { e: special!.id } });
    }
  }
  return out;
}

describe('Enhanced equipment (7.11)', () => {
  it('rule.7-11 (3782 to 4145): the 290 printed rows are the rows of the fifteen tables that treasure rolls on', () => {
    const l = enhanced();
    // RC531 prints 288 rows: the two Legendary Artifacts left the Tier 5 Enhanced Shield Table, whose last rows are now 16 to 17 and 18 to 20 (4215, 4216).
    expect(l).toHaveLength(288);
    expect(new Set(l.map((x) => `${x.tier} ${x.of}`)).size).toBe(15);
    for (const x of l) {
      const t = T.tables.get(`tier-${x.tier}-enhanced-${x.of}-table`)!, y = t.entries.find((z: { roll: [number, number] }) => z.roll[0] === x.roll[0]);
      expect([t.die, y.roll, itemId(y.item)], `line ${x.line}`).toEqual([20, x.roll, itemId(x.item)]);
    }
    // Rows that take two or three faces make a table shorter, and it still covers the d20.
    for (const t of T.tables.values()) if (t.id.includes('-enhanced-')) expect(l.filter((x) => t.id === `tier-${x.tier}-enhanced-${x.of}-table`).reduce((n, x) => n + x.roll[1] - x.roll[0] + 1, 0), t.id).toBe(20);
  });
  it('rule.7-11 (4071 to 4074, 4130 to 4145): each face of the two short tables gives its row', () => {
    for (const x of enhanced().filter((y) => y.of === 'shield' && y.tier > 3 && (y.tier < 5 || y.roll[0] < 16))) for (let d = x.roll[0]; d <= x.roll[1]; d++) expect(itemId(rolled(bench(), [[20, d, 'Enhanced Shield']], (g) => rollTable(g, `tier-${x.tier}-enhanced-shield-table`))), `line ${x.line}`).toBe(itemId(x.item));
  });
  it('rule.7-11 (3742): every one of the 290 rows has its printed value as its price, for treasure and for a shop', () => {
    for (const x of enhanced()) for (const apl of [1, 10]) expect([listPrice(x.item), priceOf(x.item), ware(x.item, apl).price], `line ${x.line}`).toEqual([x.value, x.value, x.value]);
  });
  it('rule.7-11 (3742): the price is the same however the item writes its enchantment', () => {
    for (const x of enhanced().filter((y) => y.item.plus)) expect([listPrice({ e: x.item.e, qual: x.item.qual }), plusOf({ e: x.item.e, qual: x.item.qual })], `line ${x.line}`).toEqual([x.value, x.item.plus]);
  });
  it('rule.7-11 (3742): a quality never changes the price of the item without it, and a named shield never that of the shield under it', () => {
    for (const f of ['weapons', 'armours', 'shields']) for (const x of raw<{ id: string; name: string; cost?: number | null }>(f)) if (x.cost != null) expect(priceOf({ e: x.id }), x.name).toBe(x.cost);
    expect(cells(find('### 7.12 Shields') + 10).slice(0, 2)).toEqual(['Buckler', '3']);
    expect(priceOf({ e: 'shd.buckler' })).toBe(3);
  });
  it('rule.7-11 (3742): a granted quality without a listed value leaves the value as it was, and the item cannot be bought', () => {
    const it: Finished = { e: 'wpn.halberd', qual: ['qual.w.masterwork'] }, was = priceOf({ e: 'wpn.halberd' });
    expect(enhanced().some((x) => itemId(x.item) === itemId(it))).toBe(false);
    expect([listPrice(it), priceOf(it)]).toEqual([null, was]);
    expect(was).toBeGreaterThan(0);
    expect(ware(it, 10)).toMatchObject({ price: null, how: null, cost: null });
    expect(priceOf({ e: 'wpn.halberd', plus: 5 })).toBe(was);
    // A second quality on a Masterwork Longsword: 18c, and not the 12c of a plain one.
    expect(priceOf({ e: 'wpn.longsword', qual: ['qual.w.masterwork', 'qual.w.silvered'] })).toBe(18);
  });
  it('rule.7-5 (3432): only the Enhanced tables of Tiers 4 and 5 give Enchanted +4 or +5, and any other table rolls again', () => {
    let n = 0;
    for (const t of T.tables.values()) for (const x of t.entries) if (x.item && plusOf(x.item) > 3) { n++; expect(t.id).toMatch(/^tier-[45]-enhanced-/); }
    expect(n).toBe(enhanced().filter((x) => (x.item.plus ?? 0) > 3).length);
    const plus = { e: 'wpn.longbow', qual: ['qual.w.enchanted-4'], plus: 4 }, plain = { e: 'wpn.longbow' };
    T.tables.set('test-table', { id: 'test-table', name: 'Test Table', tier: 3, die: 2, entries: [{ roll: [1, 1], item: plus }, { roll: [2, 2], item: plain }] });
    try { expect(rolled(bench(), [[2, 1], [2, 1], [2, 2]], (g) => rollTable(g, 'test-table'))).toEqual({ ...plain, q: 1 }); } finally { T.tables.delete('test-table'); }
    expect(rolled(bench(), [[20, 18]], (g) => rollTable(g, 'tier-4-enhanced-weapon-table'))).toEqual({ ...plus, q: 1 });
  });
  it('rule.7-5 (3432): a find is a copy, so that nothing done to it changes the table', () => {
    const it = rolled(bench(), [[20, 1]], (g) => rollTable(g, 'tier-1-enhanced-weapon-table'));
    it.qual!.push('x'); it.q = 9;
    expect(rolled(bench(), [[20, 1]], (g) => rollTable(g, 'tier-1-enhanced-weapon-table'))).toEqual({ e: 'wpn.dagger', qual: ['qual.w.masterwork'], q: 1 });
  });
});

describe('Item availability (7.5)', () => {
  const RARITY = ['common', 'common', 'common', 'rare', 'very rare', 'legendary'] as const;
  it('rule.7-5 (3433 to 3435, 15482, 15483): each of the 290 rows has the Tier of its lowest table, a rarity by its enchantment, and its way into a shop', () => {
    const l = enhanced(), low = new Map<string, number>();
    for (const x of l) low.set(itemId(x.item), Math.min(x.tier, low.get(itemId(x.item)) ?? 9));
    for (const x of l) {
      const own = raw<{ id: string; tier: number }>('special-items').find((y) => y.id === x.item.e), plus = x.item.plus ?? 0, rarity = RARITY[own?.tier ?? plus];
      // RC532 15591: whatever is in no Tier 1 or Tier 2 Enhanced table needs a commission.
      const rank = own?.tier ?? Math.max(plus, low.get(itemId(x.item))!);
      expect([itemTier(x.item), rarityOf(x.item)], `line ${x.line}`).toEqual([own?.tier ?? low.get(itemId(x.item)), rarity]);
      const early = ware(x.item, 6), late = ware(x.item, 7);
      if (rank === 5) expect([early.how, late.how, late.cost], `line ${x.line}`).toEqual([null, null, null]);
      else if (rank === 4) expect([early.how, early.cost, late.how, late.cost], `line ${x.line}`).toEqual([null, null, 'commission', Math.floor((x.value * 5) / 4)]);
      else expect([early.how, early.cost, late.how, late.cost], `line ${x.line}`).toEqual([own || rank === 3 ? 'commission' : 'market', x.value, own || rank === 3 ? 'commission' : 'market', x.value]);
      expect(!!early.no, `line ${x.line}`).toBe(early.how === null);
    }
  });
  it('rule.7-5 (3433 to 3435): consumables are sold in Tiers 1 and 2, commissioned in Tier 3, and in Tier 4 from APL 7', () => {
    for (const f of ['potions', 'poisons', 'scrolls']) for (const x of raw<{ id: string; tier: number; cost: number }>(f)) {
      const how = [6, 7].map((apl) => ware({ e: x.id }, apl).how);
      expect([itemTier({ e: x.id }), how], x.id).toEqual([x.tier, x.tier < 3 ? ['market', 'market'] : x.tier === 3 ? ['commission', 'commission'] : x.tier === 4 ? [null, 'commission'] : [null, null]]);
    }
  });
  it('rule.7-5 (3435, 4683): special items need a commission in every Tier, and a Legendary Artifact cannot be had at all', () => {
    for (const x of raw<{ id: string; tier: number; cost: number }>('special-items')) {
      const w = ware({ e: x.id }, 10);
      expect([w.tier, w.price, w.how, w.cost], x.id).toEqual(x.tier === 5 ? [5, x.cost, null, null] : [x.tier, x.cost, 'commission', x.tier === 4 ? Math.floor((x.cost * 5) / 4) : x.cost]);
    }
    expect(ware({ e: 'itm.whisper' }, 10).no).toContain('Legendary Artifact');
  });
  it('rule.7-5 (15482): mundane equipment and gear are on the market at any APL, and a Human Trinket and bare hands are not', () => {
    for (const e of ['wpn.longsword', 'arm.full-plate', 'shd.buckler', 'gear.rope', 'wpn.club']) expect(ware({ e }, 1), e).toMatchObject({ tier: 0, rarity: 'common', how: 'market', cost: T.cost.get(e) });
    for (const e of ['trinket.1', 'wpn.unarmed-combat', 'nothing']) expect(ware({ e }, 10).how, e).toBeNull();
  });
  it('rule.7-5 (3432 to 3435): the whole catalogue lists each finished item once, with a price', () => {
    const l = wares(7), pairs = new Set(enhanced().filter((x) => x.item.qual).map((x) => itemId(x.item)));
    expect(new Set(l.map((x) => itemId(x.item))).size).toBe(l.length);
    expect(l).toHaveLength(T.cost.size + pairs.size);
    for (const x of l) expect([x.price !== null, x.how === null], itemId(x.item)).toEqual([true, x.cost === null]);
    expect(l.filter((x) => x.how === 'market' && x.rarity !== 'common')).toEqual([]);
    expect(wares(6).filter((x) => x.how === 'commission' && x.rarity !== 'rare').every((x) => x.tier === 3 || (x.item.e.startsWith('itm.') && x.tier < 3))).toBe(true);
  });
});

/* -------------------------------------------------------- Random Monster Groups */

interface Band { id: string; line: number; end: number; climate: string; apl: [number, number]; head: string[]; rows: { n: number; c: string[] }[] }
/** The thirty tables of 9.8, read here from the manuscript. */
const BANDS: Band[] = ((): Band[] => {
  const out: Band[] = [], from = find('### 9.8 Random Monster Generation Tables'), to = MS.findIndex((x, i) => i > from && /^#{2,3} /.test(x));
  let climate = '';
  for (let n = from; n < to; n++) {
    const h = /^#### (?:The )?(.+) Random Monster Table$/.exec(MS[n]), b = /^\*\*APL (\d+)–(\d+) \(d10\)\*\*$/.exec(MS[n]);
    if (h) climate = slug(h[1]);
    if (!b) continue;
    const rows = rowsAt(n);
    out.push({ id: `rule.9-8.${climate}-apl-${b[1]}-${b[2]}`, line: n, end: rows[rows.length - 1].n, climate, apl: [Number(b[1]), Number(b[2])], head: cells(rows[0].n - 2), rows });
  }
  return out;
})();
/** '1 Orc, 3 Beastman' as numbers and names. */
const readCell = (x: string): [number, string][] => x.split(', ').map((y) => { const m = /^(\d+) (.+)$/.exec(y)!; return [Number(m[1]), m[2]]; });

describe('Random Monster tables (9.8)', () => {
  it('rule.9-8 (10543): there are six Climates with five bands of APL each, and they are the Climates of the maps', () => {
    expect(BANDS).toHaveLength(30);
    expect(T.random).toHaveLength(30);
    const climates = [...new Set(BANDS.map((b) => b.climate))];
    expect(climates).toHaveLength(6);
    for (const c of climates) expect(BANDS.filter((b) => b.climate === c).map((b) => b.apl)).toEqual([[1, 2], [3, 4], [5, 6], [7, 8], [9, 10]]);
    for (const x of T.scenarios.values()) if (/-[1-6]$/.test(x.id) && x.climate && climates.includes(x.climate)) for (let apl = 1; apl <= 10; apl++) expect(column(x.climate, apl, 4)).toHaveLength(10);
    expect(new Set([...T.maps.values()].map((m) => m.climate).filter((c) => climates.includes(c))).size).toBe(6);
  });
  for (const b of BANDS) it(`${b.id} (${b.line}): its ten rows and four columns are as printed, and every cell names Monsters of the bestiary`, () => {
    const t = T.random.find((x) => x.id === b.id)!;
    expect(t.lines).toEqual([b.line, b.end]);
    expect(b.head).toEqual(['d10', '1 Hero', '2 Heroes', '3 Heroes', '4 Heroes']);
    expect(b.rows.map((r) => r.c[0])).toEqual(['1', '2', '3', '4', '5', '6', '7', '8', '9', '10']);
    expect(t.rows).toHaveLength(10);
    for (const { n, c } of b.rows) {
      expect(c, `line ${n}`).toHaveLength(5);
      for (let heroes = 1; heroes <= 4; heroes++) {
        const want = readCell(c[heroes]).map(([k, name]) => {
          const l = raw<{ id: string; name: string; climate: string }>('monsters').filter((m) => m.name === name && m.climate === b.climate);
          expect(l, `line ${n}: ${name}`).toHaveLength(1);
          return { mon: l[0].id, n: k };
        });
        for (const apl of b.apl) expect(column(b.climate, apl, heroes)[Number(c[0]) - 1], `line ${n}, ${heroes} Heroes, APL ${apl}`).toEqual(want);
        for (const x of want) { expect(roleOf(x.mon), x.mon).toMatch(/^(Skirmisher|Minion|Soldier|Controller|Cannon|Elite|Brute)$/); expect(x.n).toBeGreaterThan(0); }
      }
    }
  });
});

describe('Random Monster Groups (9.8)', () => {
  /** One Group beside those made, with these d10 results. */
  const pack = (climate: string, apl: number, heroes: number, made: Pack[][], ...d: number[]): Pack[] => { const t = bench({ apl, size: heroes }); return rolled(t, d.map((x): Roll => [10, x, `group ${made.length + 1}`]), (g) => rollPack(g, g.s, climate, made, heroes)); };
  const at = (climate: string, apl: number, heroes: number, r: number): Pack[] => column(climate, apl, heroes)[r - 1];
  const has = (p: Pack[], role: string): number => p.reduce((n, x) => n + (roleOf(x.mon) === role ? x.n : 0), 0);

  it('rule.9-8 (10543): 1d10 on the table of the Climate and the APL, in the column of the party that the Group is placed against', () => {
    // Line 10653: 1 Bandit, 1 Bugbear, 1 Goblin Shaman and 3 Beastmen, or 3 Bandits.
    expect(cells(10652).slice(1)).toEqual(['1 Bandit', '1 Bugbear', '1 Goblin Shaman, 3 Beastman', '3 Bandit']);
    expect([1, 2, 3, 4].map((h) => pack('greenmark', 2, h, [], 2))).toEqual([[{ mon: 'mon.bandit', n: 1 }], [{ mon: 'mon.bugbear', n: 1 }], [{ mon: 'mon.goblin-shaman', n: 1 }, { mon: 'mon.beastman', n: 3 }], [{ mon: 'mon.bandit', n: 3 }]]);
    // The same roll one band higher (10668).
    expect(cells(10667)[1]).toBe('1 Bugbear');
    expect(pack('greenmark', 3, 1, [], 2)).toEqual([{ mon: 'mon.bugbear', n: 1 }]);
    expect(() => pack('nowhere', 1, 1, [])).toThrow('No Random Monster table');
  });
  it('rule.9-8 (10547): a duplicate result is rolled again until the Group is distinct', () => {
    const made = [at('greenmark', 1, 1, 1), at('greenmark', 1, 1, 9)];
    expect(pack('greenmark', 1, 1, made, 1, 9, 1, 4)).toEqual(at('greenmark', 1, 1, 4));
  });
  it('rule.9-8 (10547, 10645): two results that print the same Group are duplicates of each other', () => {
    expect([cells(10736)[1], cells(10737)[1]]).toEqual(['4 Undead Warrior', '4 Undead Warrior']);
    expect(pack('ashlands', 1, 1, [at('ashlands', 1, 1, 9)], 10, 1)).toEqual(at('ashlands', 1, 1, 1));
  });
  it('rule.9-8 (10547): the same Monsters in another number are a distinct Group', () => {
    // 3 Goblins and 4 Goblins (10652, 10660).
    expect(pack('greenmark', 1, 1, [at('greenmark', 1, 1, 1)], 9)).toEqual([{ mon: 'mon.goblin', n: 4 }]);
  });
  it('rule.9-8 (10547): an Elite that another Group already has is rolled again, even in a different company', () => {
    // 1 Bandit Captain with 4 Beastmen, with 4 Goblins, and with 4 Briarlings (3 Heroes, APL 3 to 4).
    const l = column('greenmark', 3, 3), i = l.map((p, k) => (has(p, 'Elite') ? k + 1 : 0)).filter(Boolean);
    expect(i.length).toBeGreaterThan(1);
    expect(l[i[0] - 1]).not.toEqual(l[i[1] - 1]);
    expect(pack('greenmark', 3, 3, [l[i[0] - 1]], i[1], 1)).toEqual(l[0]);
  });
  it('rule.9-8 (10549): when no unused legal result is left, duplicates are allowed, and an Elite still comes only once', () => {
    // Every result of the column is on the battlefield. Row 3 (10654) is the Bandit Captain, an Elite.
    const l = column('greenmark', 1, 4);
    expect(l[2]).toEqual([{ mon: 'mon.bandit-captain', n: 1 }]);
    expect(pack('greenmark', 1, 4, l, 3, 3, 1)).toEqual(l[0]);
    // One unused legal result is enough to forbid duplicates.
    expect(pack('greenmark', 1, 4, l.filter((_, i) => i !== 7), 1, 3, 2, 8)).toEqual(l[7]);
    // An unused result that repeats an Elite is not a legal one.
    expect(pack('greenmark', 1, 4, [...l.filter((_, i) => i !== 2), [{ mon: 'mon.bandit-captain', n: 1 }, { mon: 'mon.goblin', n: 1 }]], 3, 1)).toEqual(l[0]);
  });
  it('rule.9-8 (10551): a second Controller or Cannon is rolled again once, and then the result stands', () => {
    // 3 Heroes, APL 1 to 2: rows 2 and 4 (10653, 10655) each have a Goblin Shaman, a Controller.
    const l = column('greenmark', 1, 3);
    expect([has(l[1], 'Controller'), has(l[3], 'Controller'), has(l[0], 'Controller')]).toEqual([1, 1, 0]);
    expect(pack('greenmark', 1, 3, [l[1]], 4, 1)).toEqual(l[0]);
    expect(pack('greenmark', 1, 3, [l[1]], 4, 4)).toEqual(l[3]);
    for (const b of BANDS) for (let h = 1; h <= 4; h++) for (const role of ['Cannon', 'Controller']) {
      const c = column(b.climate, b.apl[0], h), i = c.findIndex((p) => has(p, role) === 1 && !has(p, 'Elite')), k = c.findIndex((p, x) => x > i && has(p, role) === 1 && JSON.stringify(p) !== JSON.stringify(c[i]) && !has(p, 'Elite'));
      if (i >= 0 && k >= 0) expect(pack(b.climate, b.apl[0], h, [c[i]], k + 1, k + 1), `${b.id}, ${h} Heroes, ${role}`).toEqual(c[k]);
    }
  });
  it('rule.9-8 (10551): the reroll for role concentration still refuses duplicates and repeated Elites, without a second reroll for roles', () => {
    const l = column('greenmark', 1, 3), captain = l.findIndex((p) => has(p, 'Elite')) + 1;
    expect(captain).toBeGreaterThan(0);
    // Row 4 has a second Controller. Then: a duplicate, a repeated Elite, and row 4 again, which now stands.
    expect(pack('greenmark', 1, 3, [l[1], l[captain - 1]], 4, 2, captain, 4)).toEqual(l[3]);
  });
  it('rule.9-8 (10551): one Cannon beside one Controller is no concentration, and a Group with neither is never rolled again for it', () => {
    let n = 0;
    for (const b of BANDS) for (let h = 1; h <= 4; h++) {
      const c = column(b.climate, b.apl[0], h), i = c.findIndex((p) => has(p, 'Cannon') === 1 && !has(p, 'Controller')), k = c.findIndex((p) => has(p, 'Controller') === 1 && !has(p, 'Cannon')), z = c.findIndex((p) => !has(p, 'Cannon') && !has(p, 'Controller') && !has(p, 'Elite'));
      if (i < 0 || k < 0 || has(c[i], 'Elite') || has(c[k], 'Elite')) continue;
      n++;
      expect(pack(b.climate, b.apl[0], h, [c[i]], k + 1), b.id).toEqual(c[k]);
      if (z >= 0) expect(pack(b.climate, b.apl[0], h, [c[i], c[i]], z + 1), b.id).toEqual(c[z]);
    }
    expect(n).toBeGreaterThan(5);
  });
  it('rule.9-8 (10551): two Cannons in one Group are rolled again too (R-60)', () => {
    const b = BANDS.flatMap((x) => [1, 2, 3, 4].map((h) => ({ x, h, i: column(x.climate, x.apl[0], h).findIndex((p) => has(p, 'Cannon') > 1 && !has(p, 'Elite')) }))).find((y) => y.i >= 0)!;
    expect(b).toBeDefined();
    const c = column(b.x.climate, b.x.apl[0], b.h);
    expect(pack(b.x.climate, b.x.apl[0], b.h, [], b.i + 1, b.i + 1)).toEqual(c[b.i]);
  });
  it('rule.9-8 (10547, 10549): no column can run out of legal results within the six Groups of a battlefield', () => {
    for (const b of BANDS) for (let h = 1; h <= 4; h++) {
      const c = column(b.climate, b.apl[0], h), key = c.map((p) => JSON.stringify(p)), el = c.map((p) => p.filter((x) => roleOf(x.mon) === 'Elite').map((x) => x.mon));
      const seen = new Set<string>(), walk = (used: number[], elites: Set<string>): void => {
        const id = `${[...used].sort((x, y) => x - y)}`;
        if (seen.has(id)) return;
        seen.add(id);
        const legalNow = c.map((_, i) => i).filter((i) => !el[i].some((m) => elites.has(m))), fresh = legalNow.filter((i) => !used.some((u) => key[u] === key[i]));
        if (!fresh.length) throw new Error(`${b.id}, ${h} Heroes: nothing new after ${used.map((x) => x + 1)}`);
        if (used.length < 5) for (const i of fresh) walk([...used, i], new Set([...elites, ...el[i]]));
      };
      walk([], new Set());
    }
  });
  it('rule.9-8 (10543 to 10551): seeded Groups are distinct and never repeat an Elite, for every Climate, APL, and party size', () => {
    for (const climate of new Set(BANDS.map((b) => b.climate))) for (let apl = 1; apl <= 10; apl++) for (let h = 1; h <= 4; h++) {
      const t = table({ rows: ['A'], seed: apl * 10 + h, apl, size: h, who: { A: { plain: [0, 0, 0, 0] } } }), made: Pack[][] = [];
      t.run((g) => { for (let i = 0; i < 6; i++) made.push(rollPack(g, g.s, climate, made, h)); });
      expect(new Set(made.map((p) => JSON.stringify(p))).size, `${climate}, APL ${apl}, ${h} Heroes`).toBe(6);
      const elites = made.flatMap((p) => p.filter((x) => roleOf(x.mon) === 'Elite').map((x) => x.mon));
      expect(new Set(elites).size).toBe(elites.length);
      for (const p of made) expect(column(climate, apl, h)).toContainEqual(p);
    }
  });
  it('rule.9-8 (10545, 14928 to 14934): the number of Groups follows the Heroes of both parties, and leaves room for those of the scenario', () => {
    const rows = rowsAt(find('#### 10.6.4 Final Random Monster Groups'));
    expect(rows).toHaveLength(5);
    const seen = new Set<number>();
    for (const { n, c } of rows) { const [a, b] = range(c[0].replace(/ Hero(es)?$/, '')); for (let h = a; h <= b; h++) { seen.add(h); expect(finalGroups(h, 0), `line ${n}, ${h} Heroes`).toBe(Number(c[1])); } }
    expect([...seen]).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect([0, 1, 2, 5, 6, 7].map((keep) => finalGroups(8, keep))).toEqual([5, 5, 4, 1, 0, 0]);
    // A scenario's own number replaces the table, and not the limit of six.
    expect([finalGroups(8, 0, 2), finalGroups(1, 4, 3), finalGroups(1, 0, 0)]).toEqual([2, 2, 0]);
  });
  it('rule.9-8 (14973 to 14980): Minion Swarm adds one Minion to a Group of them for a party of 4, and nobody else', () => {
    const n = (size: number, m: string, on = true): number => swarm(bench({ size }).s, m, 3, on);
    expect([1, 2, 3, 4].map((size) => n(size, 'mon.goblin'))).toEqual([3, 3, 3, 4]);
    expect([n(4, 'mon.goblin', false), n(4, 'mon.bandit-captain'), n(4, 'mon.orc')]).toEqual([3, 3, 3]);
    // "+1 Minion to each group" is one for each kind only because no printed Group has two kinds.
    for (const b of BANDS) for (let h = 1; h <= 4; h++) for (const p of column(b.climate, b.apl[0], h)) expect(p.filter((x) => roleOf(x.mon) === 'Minion').length).toBeLessThan(2);
  });
});
