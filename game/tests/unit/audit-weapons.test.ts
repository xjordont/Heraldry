// The independent audit of weapons, weapon traits, and materials (7.7 to 7.9). Expected results come from the manuscript's
// text alone. A test that fails here is a finding, and stays until the rule works.
import { beforeAll, describe, expect, it } from 'vitest';
import { C, legal, ready, table, type Table } from '../kit.ts';
import { arm, handsNo } from '../../src/engine/actors.ts';
import { attackNo } from '../../src/engine/attack.ts';
import { D } from '../../src/engine/data.ts';
import type { RuleSpec } from '../../src/engine/types.ts';

beforeAll(async () => { await ready('weapons'); });

type One = Record<string, unknown>;
type Abs = [number, number, number, number];
type Item = string | { e: string; q?: number; qual?: string[] };
const hero = (items: Item[], ab: Abs = [3, 0, 0, 0], x: One = {}): One => ({ plain: ab, rec: { items: items.map((i) => (typeof i === 'string' ? { e: i, q: 1 } : { q: 1, ...i })) }, ...x });
const foe = (x: One = {}, ab: Abs = [0, 0, 0, 0], items: Item[] = []): One => ({ ...hero(items, ab, { hp: 60, ...x }), side: 1 });
const mob = (m: string, x: One = {}): One => ({ m, ...x });
const put = (rows: string[], who: Record<string, One>): Table => table({ rows, who } as never);
const duel = (a: One, b: One = foe()): Table => put(['.AB.....'], { A: a, B: b }).start('A');
const lost = (t: Table, who = 'B'): number => t.u(who).hpMax - t.u(who).hp;
const is = (t: Table, c: string, who = 'B'): boolean => t.u(who).cond.some((x) => x.c === c);
const dis = (t: Table): string[] => (t.evs('damage.roll').at(-1) as unknown as { dis: string[] }).dis;
const q = (e: string, k: string): Item => ({ e, qual: [`qual.w.${k}`] });
const more = (t: Table): Table => t.set((s) => { s.units[0].ap = 3; });
let fx = 0;
const rule = (spec: RuleSpec): string => { const id = `fx.audit-weapons.${++fx}`; C.addRule(id, id, spec); return id; };

/* ------------------------------------------------- every weapon in the tables */

// Copied by hand from the rows 3638 to 3701: id, line, STR Req, DEX Req, the die it rolls when nothing else is held, flat damage,
// type, traits, and the printed Range of the ranged table.
type W = [id: string, line: number, str: number, dex: number, die: number, flat: number, type: 'P' | 'B' | 'S', traits: string, range?: number];
const ROWS: W[] = [
  ['club', 3639, 0, 0, 4, 0, 'B', ''], ['mace', 3640, 1, 0, 6, 0, 'B', 'parrying'], ['morningstar', 3641, 2, 0, 8, 0, 'B', 'deadly'], ['flail', 3642, 3, 0, 8, 0, 'B', 'sweep trip'],
  ['war-maul', 3643, 4, 0, 12, 0, 'B', 'fatal heavy'], ['greathammer', 3644, 5, 0, 12, 1, 'B', 'fatal heavy'], ['dagger', 3645, 0, 0, 4, 0, 'P', 'agile finesse light'], ['stiletto', 3646, 1, 2, 4, 0, 'P', 'deadly finesse light'],
  ['shortsword', 3647, 2, 0, 6, 0, 'S', 'light parrying'], ['rapier', 3648, 0, 3, 8, 0, 'P', 'agile finesse parrying'], ['estoc', 3649, 3, 2, 10, 0, 'P', 'fatal finesse versatile'], ['baselard', 3650, 2, 2, 6, 0, 'S', 'agile light parrying'],
  ['sabre', 3651, 1, 3, 8, 0, 'S', 'agile finesse parrying'], ['scimitar', 3652, 2, 3, 8, 0, 'S', 'agile finesse graze'], ['longsword', 3653, 3, 0, 10, 0, 'S', 'parrying versatile'], ['bastard-sword', 3654, 4, 0, 12, 0, 'S', 'parrying versatile'],
  ['langes-messer', 3655, 3, 2, 10, 0, 'S', 'deadly parrying versatile'], ['great-falchion', 3656, 3, 0, 10, 0, 'S', 'graze sweep'], ['flamberge', 3657, 5, 0, 12, 1, 'S', 'deadly graze heavy parrying'], ['zweihander', 3658, 6, 1, 12, 2, 'S', 'cleave fatal heavy'],
  ['claymore', 3659, 5, 0, 12, 0, 'S', 'cleave graze heavy'], ['battleaxe', 3660, 3, 0, 10, 0, 'S', 'cleave parrying versatile'], ['greataxe', 3661, 4, 0, 12, 1, 'S', 'cleave fatal heavy'], ['handaxe', 3662, 1, 0, 6, 0, 'S', 'light thrown'],
  ['throwing-cross', 3663, 0, 4, 6, 0, 'S', 'agile deadly thrown'], ['billhook', 3664, 1, 2, 6, 0, 'S', 'agile light trip'], ['war-pick', 3665, 2, 0, 8, 0, 'P', 'fatal parrying'], ['glaive', 3666, 3, 1, 10, 0, 'S', 'graze reach sweep'],
  ['halberd', 3667, 4, 1, 10, 0, 'S', 'heavy reach trip'], ['poleaxe', 3668, 5, 1, 12, 0, 'S', 'cleave heavy parrying'], ['pike', 3669, 4, 0, 10, 0, 'P', 'heavy reach trip'], ['trident', 3670, 3, 2, 10, 0, 'P', 'thrown trip versatile'],
  ['spear', 3671, 1, 1, 8, 0, 'P', 'reach thrown versatile'], ['partisan', 3672, 3, 0, 8, 0, 'P', 'parrying reach'], ['sickle', 3673, 0, 2, 6, 0, 'S', 'light trip'], ['scythe', 3674, 3, 1, 10, 0, 'S', 'graze sweep trip'],
  ['greatscythe', 3675, 5, 2, 12, 1, 'S', 'graze heavy sweep trip'], ['scourge', 3676, 2, 3, 8, 0, 'S', 'agile finesse graze sweep'], ['hook-and-chain', 3677, 2, 4, 6, 0, 'S', 'agile entangle reach trip'], ['swordbreaker', 3678, 1, 3, 4, 0, 'P', 'finesse light parrying'],
  ['quarterstaff', 3679, 0, 0, 6, 0, 'B', 'parrying trip'], ['weighted-cord', 3680, 1, 2, 6, 0, 'B', 'entangle finesse trip'],
  ['throwing-knives', 3688, 0, 0, 4, 0, 'P', 'agile light thrown', 10], ['javelin', 3689, 1, 1, 6, 0, 'P', 'agile thrown', 6],
  ['sling', 3692, 0, 0, 4, 0, 'B', 'agile ranged reload', 12], ['shortbow', 3693, 0, 2, 6, 0, 'P', 'ranged', 12], ['longbow', 3694, 2, 3, 8, 0, 'P', 'ranged', 18], ['composite-bow', 3695, 3, 4, 10, 0, 'P', 'deadly ranged', 18],
  ['greatbow', 3696, 4, 5, 10, 0, 'P', 'deadly heavy ranged', 24], ['hand-crossbow', 3697, 0, 3, 6, 0, 'P', 'light ranged reload', 12], ['light-crossbow', 3698, 2, 2, 8, 0, 'P', 'ranged reload', 18], ['heavy-crossbow', 3699, 3, 3, 10, 0, 'P', 'heavy ranged reload', 18],
  ['repeating-crossbow', 3700, 2, 4, 6, 0, 'P', 'agile ranged', 18], ['blowgun', 3701, 0, 2, 4, 0, 'P', 'agile ranged reload', 10],
];
/** 3394. */
const NO_METAL = ['club', 'net', 'lasso', 'sling', 'shortbow', 'longbow', 'composite-bow', 'greatbow', 'blowgun', 'quarterstaff', 'weighted-cord'];
const both = (id: string): boolean => D.weapon({ e: id, q: 1 })!.hands === 2;

describe('audit: every weapon', () => {
  for (const [name, line, str, dex, die, flat, type, words, range] of ROWS) {
    const id = `wpn.${name}`, has = (t: string): boolean => words.split(' ').includes(t);
    it(`${id} (${line}): a Critical Hit with its rider and traits, then a second attack, its Reqs, its range, and its metal`, () => {
      const far = has('ranged');
      const t = put([far ? '.A...B..' : '.AB.....'], { A: hero([{ e: id, q: name === 'throwing-knives' ? 3 : 1 }], [6, 7, 0, 0]), B: foe({ hp: 300, av: 4, ap: 3 }) }).start('A');
      const size = has('fatal') ? ({ 8: 10, 10: 12, 12: 20 } as Record<number, number>)[die] : die;
      t.dice([die, die], [size, 2], ...(has('deadly') ? [[die, 1] as [number, number]] : []), ...(has('entangle') ? [[20, 2], [20, 3]] as [number, number][] : [])).act('attack:0', 'B');
      expect(t.left).toBe(0);
      const mod = has('ranged') || has('finesse') ? 7 : 6;
      expect(lost(t)).toBe(die + 2 + (has('deadly') ? 1 : 0) + flat + mod - { P: 0, B: 2, S: 4 }[type]);
      expect(is(t, 'bleeding')).toBe(type === 'S');
      expect(t.u('B').ap).toBe(type === 'B' ? 2 : 3);
      // The second attack in the activation: only Agile frees it from Disadvantage (3582, 5.7).
      more(t);
      if (has('reload')) { expect(t.no('attack:0', 'B')).toMatch(/reload/i); t.act('reload:0'); } else expect(t.no('attack:0', 'B')).toBeNull();
      t.dice(...(has('agile') ? [[die, 2]] : [[die, 3], [die, 2]]) as [number, number][], ...(has('entangle') ? [[20, 2], [20, 3]] as [number, number][] : [])).act('attack:0', 'B');
      expect(t.left).toBe(0);
      expect(dis(t)).toEqual(has('agile') ? [] : ['Multiple Attacks']);

      const grip = (a: Abs): string | null => { const u = put(['.A......'], { A: hero([{ e: id }], a) }).u('A'); return handsNo(u, both(id) ? { both: 0 } : { main: 0 }); };
      expect(grip([str, dex, 0, 0])).toBeNull();
      if (str) expect(grip([str - 1, dex, 0, 0])).toMatch(new RegExp(`STR ${str}`));
      if (dex) expect(grip([str, dex - 1, 0, 0])).toMatch(new RegExp(`DEX ${dex}`));

      const reach = range ?? (has('thrown') ? 6 : null);
      if (reach !== null) {
        const at = (x: number): string | null => put([`A${'.'.repeat(x - 1)}B`], { A: hero([{ e: id }], [6, 7, 0, 0]), B: foe() }).start('A').no(far ? 'attack:0' : 'attack:0:thrown', 'B');
        expect(at(reach)).toBeNull();
        expect(at(reach + 1)).toBeTruthy();
      }
      expect(D.weapon({ e: id, q: 1 })!.metal).toBe(!NO_METAL.includes(name));
    });
  }
  it('wpn.net (3690): needs STR 1 and DEX 2, reaches 10", and is no metal', () => {
    const at = (x: number): string | null => put([`A${'.'.repeat(x - 1)}B`], { A: hero(['wpn.net'], [1, 2, 0, 0]), B: foe() }).start('A').no('attack:0:thrown', 'B');
    expect(at(10)).toBeNull();
    expect(at(11)).toBeTruthy();
    expect(handsNo(put(['A'], { A: hero(['wpn.net'], [1, 1, 0, 0]) }).u('A'), { both: 0 })).toMatch(/DEX 2/);
    expect(D.weapon({ e: 'wpn.net', q: 1 })!.metal).toBe(false);
  });
  it('wpn.lasso (3691): needs STR 1 and DEX 4, reaches 6", and is no metal', () => {
    const at = (x: number): string | null => put([`A${'.'.repeat(x - 1)}B`], { A: hero(['wpn.lasso'], [1, 4, 0, 0]), B: foe() }).start('A').no('attack:0:thrown', 'B');
    expect(at(6)).toBeNull();
    expect(at(7)).toBeTruthy();
    expect(handsNo(put(['A'], { A: hero(['wpn.lasso'], [1, 3, 0, 0]) }).u('A'), { both: 0 })).toMatch(/DEX 4/);
    expect(D.weapon({ e: 'wpn.lasso', q: 1 })!.metal).toBe(false);
  });
  it('wpn.unarmed-combat (3638): it Trips with free hands, counts in the chain, and is magical or metal for nobody', () => {
    const t = duel(hero([], [2, 0, 0, 0]));
    t.dice([20, 18, 'Trip'], [20, 17, 'Trip']).act('trip:-1', 'B');
    expect(is(t, 'prone')).toBe(true);
    expect(legal.actions(duel(hero(['wpn.club'])).s, 0).some((b) => b.id === 'trip:-1')).toBe(false);
    expect(D.weapon({ e: 'wpn.unarmed-combat', q: 1 })!.metal).toBe(false);
  });
});

/* ------------------------------------------------------------------- traits */

describe('audit: traits', () => {
  it('trait.agile (3582): in a pair each weapon has its own count', () => {
    // The Dagger attacks alone, then with the Shortsword: its second attack, and the second of the activation for both.
    const t = duel(hero(['wpn.dagger', 'wpn.shortsword'], [2, 2, 0, 0]));
    t.dice([4, 2]).act('attack:0', 'B');
    t.say('Dagger').dice([4, 3], [6, 5], [6, 2]).act('attack:0+1', 'B');
    expect(t.left).toBe(0);
    expect(lost(t)).toBe(4 + 5);
  });
  it('trait.agile (3582): after one Javelin is lost, the first throw of the other is not the second attack with it', () => {
    const t = put(['.A...B..'], { A: hero(['wpn.javelin', 'wpn.javelin'], [1, 1, 0, 0]), B: foe() }).start('A');
    t.dice([6, 1]).act('attack:0:thrown', 'B');
    expect(t.u('A').weapons).toHaveLength(1);
    t.dice([6, 4], [6, 3]).act('attack:0:thrown', 'B');
    expect(dis(t)).toContain('Multiple Attacks');
    expect(t.left).toBe(0);
  });
  it('trait.cleave (3583): no Cleave against an enemy two squares away', () => {
    const t = put(['.AB.....', '...C....', '....D...'], { A: hero(['wpn.battleaxe'], [3, 0, 0, 0]), B: mob('mon.goblin'), C: mob('mon.goblin'), D: mob('mon.goblin') }).start('A');
    t.dice([10, 5]).act('attack:0', 'B'); // C and D stand 2 and 3 squares away
    expect(t.asked.filter((x) => x.title.startsWith('Cleave'))).toHaveLength(0);
  });
  it('trait.cleave (3583): a kill in a second attack of the round Cleaves again, and the free attack needs no AP', () => {
    const t = put(['..B.....', '.AC.....', '..D.....'], { A: hero(['wpn.battleaxe'], [3, 0, 0, 0]), B: mob('mon.goblin'), C: mob('mon.goblin'), D: mob('mon.goblin') }).start('A').set((s) => { s.units[0].ap = 1; });
    t.say('C').dice([10, 4], [10, 5], [10, 2]).act('attack:0', 'B');
    expect(t.left).toBe(0);
    expect([t.u('B').hp, t.u('C').hp, t.u('A').ap]).toEqual([0, 1, 0]);
  });
  it('trait.cleave (3583): The World-Breaker (4804), a Claymore, follows a Graze that kills as well, and is offered once', () => {
    const t = put(['.AB.....', '..C.....'], { A: hero(['itm.the-world-breaker'], [6, 6, 0, 0]), B: mob('mon.goblin', { hp: 2 }), C: mob('mon.goblin', { hp: 30 }) }).start('A');
    expect(t.u('A').weapons).toHaveLength(1);
    t.say('C').dice([12, 1], [12, 5], [12, 4]).act('attack:0', 'B');
    expect(t.left).toBe(0);
    expect([t.u('B').hp, lost(t, 'C')]).toEqual([0, 10 - (t.u('C').av ?? 0)]);
  });
  it('trait.deadly (3584): no Deadly die for the die that a Disadvantage has dropped', () => {
    const t = duel(hero(['wpn.stiletto'], [1, 2, 0, 0]));
    t.dice([4, 2]).act('attack:0', 'B').dice([4, 4], [4, 3]).act('attack:0', 'B');
    expect(t.left).toBe(0);
    expect(lost(t)).toBe(4 + 5);
  });
  it('trait.entangle (3585): a Parry that succeeds does not stop it (1691)', () => {
    const t = duel(hero(['wpn.weighted-cord'], [1, 2, 0, 0]), foe({}, [6, 0, 0, 0], ['wpn.mace'])).say('react.parry');
    t.dice([6, 3], [6, 4, 'Parry'], [20, 19, 'Entangle'], [20, 18, 'Entangle']).act('attack:0', 'B');
    expect(t.left).toBe(0);
    expect(lost(t)).toBe(0);
    expect(is(t, 'immobilized')).toBe(true);
  });
  it('trait.entangle (3585): it lasts through the activation of the target, and ends with the next one of its wielder alone', () => {
    const t = put(['.AB.....', '..C.....'], { A: hero(['wpn.weighted-cord'], [1, 2, 0, 0]), B: foe(), C: hero(['wpn.weighted-cord'], [1, 2, 0, 0]) }).start('A');
    t.dice([6, 3], [20, 19], [20, 18]).act('attack:0', 'B').end();
    t.start('B');
    expect(legal.path(t.s, t.id('B'), 'walk', t.sq(4, 0))).toBeFalsy();
    t.end().round().start('C');
    expect(is(t, 'immobilized')).toBe(true);
    t.end().start('A');
    expect(is(t, 'immobilized')).toBe(false);
  });
  it('trait.fatal (3586): it is a rule of the Critical Hit, so the exploding dice of a Parry keep their size (1690)', () => {
    const t = duel(hero(['wpn.club']), foe({}, [2, 0, 0, 0], ['wpn.war-pick'])).say('react.parry').dice([4, 3], [8, 8, 'Parry'], [8, 2, 'Parry']).act('attack:0', 'B');
    expect(t.left).toBe(0);
    expect(lost(t, 'A')).toBe(8 + 2 + 2);
  });
  it('trait.finesse (3587): a Parry with a Finesse weapon adds DEX', () => {
    const t = duel(hero(['wpn.club'], [4, 0, 0, 0]), foe({}, [0, 4, 0, 0], ['wpn.rapier'])).say('react.parry').dice([4, 3], [8, 3, 'Parry']).act('attack:0', 'B');
    expect(lost(t)).toBe(0); // 3 + 4 meets 3 + 4
  });
  it('trait.graze (3588): declared Dodge and Total Miss together cost 2 HP once, and no resistance lowers it', () => {
    const r = rule({ name: 'Hard', mods: [{ q: 'immune', v: 'slashing' }] });
    const t = duel(hero(['wpn.scimitar'], [2, 3, 0, 0]), foe({ rules: [r] })).say('react.dodge').dice([8, 1]).act('attack:0', 'B');
    expect(t.left).toBe(0);
    expect(lost(t)).toBe(2);
    const block = duel(hero(['wpn.scimitar'], [2, 3, 0, 0]), foe({ av: 30 })).dice([8, 4]).act('attack:0', 'B');
    expect(lost(block)).toBe(0); // stopped by AV: neither missed nor dodged
  });
  it('trait.heavy (3589): with the War Maul, Push and the blunt rider both happen', () => {
    const t = duel(hero(['wpn.war-maul'], [4, 0, 0, 0]), foe({ hp: 99, ap: 3 })).say('push').dice([12, 12], [20, 2]).act('attack:0', 'B');
    expect(t.u('B').sq).toBe(t.sq(4, 0));
    expect(t.u('B').ap).toBe(2);
    expect(is(t, 'prone')).toBe(false);
  });
  it('trait.heavy (3589): a Sweep with the Greatscythe asks for each target', () => {
    const t = put(['..B.....', '.A......', '..C.....'], { A: hero(['wpn.greatscythe'], [5, 2, 0, 0]), B: foe({ hp: 99 }), C: foe({ hp: 99 }) }).start('A');
    t.say('prone', 'no').dice([12, 12], [12, 12], [12, 2]).act('attack:0', 'B', { opts: ['sweep'] });
    expect(t.left).toBe(0);
    expect(['B', 'C'].filter((x) => is(t, 'prone', x))).toHaveLength(1);
    expect(['B', 'C'].filter((x) => is(t, 'bleeding', x))).toHaveLength(2);
    expect(t.asked.filter((x) => x.title.startsWith('Heavy'))).toHaveLength(2);
  });
  it('trait.light (3590): a pair of Hand Crossbows needs a Reload for each', () => {
    const t = put(['.A...B..'], { A: hero(['wpn.hand-crossbow', 'wpn.hand-crossbow'], [0, 3, 0, 0]), B: foe() }).start('A');
    t.dice([6, 3], [6, 2]).act('attack:0+1', 'B');
    expect([t.no('attack:0', 'B'), t.no('attack:1', 'B')].every((x) => /reload/i.test(x ?? ''))).toBe(true);
    t.act('reload:1');
    expect(t.no('attack:1', 'B')).toBeNull();
    expect(t.no('attack:0', 'B')).toMatch(/reload/i);
    expect(t.no('attack:0+1', 'B')).toMatch(/reload/i);
  });
  it('trait.light (3590): alone, the second weapon is an Off-Hand Weapon with one base die, and in a pair it is not', () => {
    const r = rule({ name: 'Another die', mods: [{ q: 'baseDice', v: 1 }] });
    const a = (): One => hero(['wpn.shortsword', 'wpn.shortsword'], [2, 0, 0, 0], { rules: [r] });
    const off = duel(a()).dice([6, 3]).act('attack:1', 'B');
    expect(off.left).toBe(0);
    const two = duel(a()).dice([6, 3], [6, 3], [6, 2], [6, 2]).act('attack:0+1', 'B');
    expect(two.left).toBe(0);
  });
  it('trait.parrying (3591): a Longsword in two hands parries with its d10, and a ranged attack cannot be parried', () => {
    const t = duel(hero(['wpn.club'], [6, 0, 0, 0]), foe({}, [3, 0, 0, 0], ['wpn.longsword'])).say('react.parry').dice([4, 3], [10, 9, 'Parry']).act('attack:0', 'B');
    expect(t.left).toBe(0);
    expect(lost(t)).toBe(0);
    const bow = put(['.A.B....'], { A: hero(['wpn.shortbow'], [0, 2, 0, 0]), B: foe({}, [3, 0, 0, 0], ['wpn.longsword']) }).start('A').dice([6, 3]).act('attack:0', 'B');
    expect(bow.asked.some((x) => x.options.some((o) => o.id.includes('react.parry')))).toBe(false);
  });
  it('trait.ranged (3592): DEX even when STR is higher, and no Sweep, Trip, or melee with a bow in hand', () => {
    const t = put(['.A.B....'], { A: hero(['wpn.longbow'], [6, 3, 0, 0]), B: foe() }).start('A').dice([8, 3]).act('attack:0', 'B');
    expect(lost(t)).toBe(6);
    expect(attackNo(t.s, t.u('A'), { w: 0, how: 'thrown', t: [t.id('B')] })).toBeTruthy();
  });
  it('trait.reach (3593): measured to the nearest square of a Large target', () => {
    const t = (x: number): string | null => { const row = `A${'.'.repeat(x - 1)}O......`; const g = put([row, '.'.repeat(row.length), '.'.repeat(row.length)], { A: hero(['wpn.pike'], [4, 0, 0, 0]), O: mob('mon.ogre') }).start('A'); return g.no('attack:0', 'O'); };
    expect(t(2)).toBeNull();
    expect(t(3)).toBeTruthy();
  });
  it('trait.reload (3594): stowing the crossbow and taking it up again does not load it (3396)', () => {
    const t = put(['.A...B..'], { A: hero(['wpn.light-crossbow', 'wpn.club'], [2, 2, 0, 0]), B: foe() }).set((s) => { const u = s.units[0]; delete u.items[1].slot; u.items[0].slot = 'both'; u.weapons = u.weapons.slice(0, 1); }).start('A');
    t.dice([8, 3]).act('attack:0', 'B');
    const gear = (g: One): void => { more(t); t.decide({ n: t.s.ask!.n, act: { k: 'gear', ...g } as never }); };
    gear({ main: 1 });
    gear({ both: 0 });
    expect(t.no('attack:0', 'B')).toMatch(/reload/i);
  });
  it('trait.sweep (3595): Advantage and the Disadvantage of Sweep cancel, so one die is rolled', () => {
    const t = put(['..B.....', '.A......', '..C.....'], { A: hero(['wpn.flail']), B: foe({ cond: { prone: true } }), C: foe({ cond: { prone: true } }) }).start('A').dice([8, 5]).act('attack:0', 'B', { opts: ['sweep'] });
    expect(t.left).toBe(0);
    expect([lost(t, 'B'), lost(t, 'C')]).toEqual([8, 8]);
  });
  it('trait.sweep (3595): the second Sweep of an activation with the Agile Scourge has the Disadvantage of Sweep still', () => {
    const t = put(['..B.....', '.A......', '..C.....'], { A: hero(['wpn.scourge'], [2, 3, 0, 0]), B: foe(), C: foe() }).start('A');
    t.dice([8, 5], [8, 6]).act('attack:0', 'B', { opts: ['sweep'] }).dice([8, 5], [8, 6]).act('attack:0', 'B', { opts: ['sweep'] });
    expect(dis(t)).toEqual(['Sweep']);
  });
  it('trait.thrown (3596): a melee attack first does not use up the throw, and a throw at an adjacent enemy is legal', () => {
    const t = duel(hero(['wpn.handaxe'], [2, 0, 0, 0]));
    t.dice([6, 3]).act('attack:0', 'B');
    expect(t.no('attack:0:thrown', 'B')).toBeNull();
    t.dice([6, 3], [6, 4]).act('attack:0:thrown', 'B');
    expect(t.no('attack:0', 'B')).toMatch(/thrown/);
  });
  it('trait.thrown (3596): a Total Miss in melee loses nothing', () => {
    const t = duel(hero(['wpn.handaxe'], [2, 0, 0, 0])).dice([6, 1]).act('attack:0', 'B');
    expect(t.u('A').weapons).toHaveLength(1);
  });
  it('trait.trip (3597): the Pike Trips at its Reach', () => {
    const t = put(['.A.B....'], { A: hero(['wpn.pike'], [4, 0, 0, 0]), B: foe() }).start('A');
    expect(t.no('trip:0', 'B')).toBeNull();
  });
  it('trait.versatile (3598): beside another weapon the lower die, for a throw too', () => {
    const t = put(['.A..B...'], { A: hero(['wpn.spear', 'wpn.dagger'], [1, 1, 0, 0]), B: foe() }).set((s) => { const u = s.units[0]; u.items[0].slot = 'main'; u.items[1].slot = 'off'; arm(u); }).start('A');
    expect(t.u('A').weapons).toHaveLength(2);
    t.dice([6, 5]).act('attack:0:thrown', 'B');
    expect(t.left).toBe(0);
    expect(lost(t)).toBe(6);
  });
});

/* ----------------------------------------------------------- thrown weapons */

describe('audit: thrown weapons', () => {
  const at = (items: Item[], ab: Abs, x: One = {}): Table => put(['.A...B..'], { A: hero(items, ab, x), B: foe() }).start('A');
  it('rule.7-7.thrown-weapons (3604): Luck replaces a Total Miss, and then nothing is lost', () => {
    const t = at(['wpn.handaxe'], [2, 0, 0, 0], { luck: 1 }).say('Spend Luck').dice([6, 1], [6, 4]).act('attack:0:thrown', 'B');
    expect(t.left).toBe(0);
    expect(t.u('A').weapons).toHaveLength(1);
  });
  it('rule.7-7.thrown-weapons (3604): a pair of which both dice show 1 is lost whole, and the hands are free', () => {
    const t = at(['wpn.handaxe', 'wpn.handaxe'], [2, 0, 0, 0]).dice([6, 1], [6, 1]).act('attack:0+1:thrown', 'B');
    expect(t.u('A').weapons).toEqual([]);
    expect(t.u('A').items.filter((i) => i.q > 0)).toEqual([]);
    expect(lost(t)).toBe(0);
  });
  it('rule.7-7.thrown-weapons (3604): of two Handaxes carried as one entry only the held one is lost, and it leaves the hand', () => {
    const t = at([{ e: 'wpn.handaxe', q: 2 }], [2, 0, 0, 0]).dice([6, 1]).act('attack:0:thrown', 'B');
    expect(t.u('A').items[0].q).toBe(1);
    t.end().round().start('A');
    // Either the second one is at hand now, or no weapon is. What was lost holds no hand and is not "returning".
    expect(t.u('A').weapons.length === 0 || t.no('attack:0:thrown', 'B') === null).toBe(true);
  });
  it('rule.7-9.throwing-knives (3684): a Sleeping target adds no die to a knife in melee, and two knives lost leave one', () => {
    const t = at([{ e: 'wpn.throwing-knives', q: 3 }], [0, 2, 0, 0]);
    t.dice([4, 1]).act('attack:0:thrown', 'B');
    t.dice([4, 1]).act('attack:0:thrown', 'B');
    expect(t.u('A').items[0].q).toBe(1);
    t.end().round().start('A').dice([4, 3]).act('attack:0:thrown', 'B');
    expect(t.no('attack:0:thrown', 'B')).toMatch(/thrown/);
  });
});

/* ---------------------------------------------------------------- materials */

describe('audit: materials', () => {
  it('rule.7-8 (3630): bare hands gain nothing from the material of a weapon that is stowed', () => {
    const t = put(['.AB.....'], { A: hero([q('wpn.dagger', 'adamantine')], [3, 0, 0, 0]), B: foe({ av: 2 }) }).set((s) => { delete s.units[0].items[0].slot; s.units[0].weapons = []; }).start('A');
    t.dice().act('nat:wpn.unarmed-combat', 'B');
    expect(lost(t)).toBe(1 + 3 - 2);
  });
  it('mat.adamantine (3620): a pair ignores AV only when the Adamantine weapon counts', () => {
    const go = (keep: string): number => lost(duel(hero([q('wpn.shortsword', 'adamantine'), 'wpn.shortsword'], [2, 0, 0, 0]), foe({ av: 3 })).say(keep).dice([6, 5], [6, 4]).act('attack:0+1', 'B'));
    expect(go('Shortsword: 7')).toBe(6);
    expect(go('Shortsword: 6')).toBe(3);
  });
  it('mat.adamantine (3620), mat.palesteel (3625): a metal quality makes a Club metal, and Sacred does not (3395)', () => {
    const metal = (k: string): boolean => D.weapon({ e: 'wpn.club', q: 1, qual: [`qual.w.${k}`] })!.metal;
    expect(['adamantine', 'palesteel', 'silvered', 'cold-iron', 'sacred', 'masterwork', 'elven'].map(metal)).toEqual([true, true, true, true, false, false, false]);
  });
  it('mat.cold-iron (3621): the 2 damage are of the type that the attack deals now, and none come with a Total Miss', () => {
    const r = rule({ name: 'Flaming', mods: [{ q: 'dmgType', v: 'fire' }] });
    const t = duel(hero([q('wpn.longsword', 'cold-iron')], [3, 0, 0, 0], { rules: [r] }), mob('mon.dryad-grovewarden', { av: 0, hp: 60 })).dice([10, 5]).act('attack:0', 'B');
    const x = t.evs('damage.roll').at(-1) as unknown as { flat: { n: number; type: string }[]; total: number };
    expect(x.total).toBe(10);
    expect(x.flat.every((f) => f.type === 'fire')).toBe(true);
    const miss = duel(hero([q('wpn.longsword', 'cold-iron')]), mob('mon.dryad-grovewarden', { hp: 60 })).dice([10, 1]).act('attack:0', 'B');
    expect(lost(miss)).toBe(0);
  });
  it('mat.silvered (3626): thrown weapons too, and the other weapon in hand gives nothing', () => {
    const t = put(['.A...B..'], { A: hero([q('wpn.javelin', 'silvered'), 'wpn.javelin'], [1, 1, 0, 0]), B: mob('mon.wererat', { av: 2, hp: 60 }) }).start('A');
    t.dice([6, 4]).act('attack:0:thrown', 'B');
    expect(lost(t)).toBe(4 + 1 + 2);
    t.dice([6, 4], [6, 5]).act('attack:1:thrown', 'B');
    // The plain one meets 2 AV, and the Lycanthrope is Resistant to it (7748): half of 3, rounded down (1633).
    expect(lost(t)).toBe(7 + Math.floor((4 + 1 - 2) / 2));
  });
  it('mat.sacred (3623): one d4 also on a Critical Hit, and none on a Total Miss', () => {
    const imp = (): Table => duel(hero([q('wpn.longsword', 'sacred')]), mob('mon.imp', { av: 0, hp: 60 }));
    const crit = imp().dice([10, 10], [10, 2], [4, 3]).act('attack:0', 'B');
    expect(crit.left).toBe(0);
    expect(lost(crit)).toBe(10 + 2 + 3 + 3);
    const miss = imp().dice([10, 1]).act('attack:0', 'B');
    expect(miss.left).toBe(0);
  });
  it('mat.elven (3622), mat.palesteel (3625): both on an Estoc lower both Reqs by 1', () => {
    const u = put(['A'], { A: hero([{ e: 'wpn.estoc', qual: ['qual.w.elven', 'qual.w.palesteel'] }], [2, 1, 0, 0]) }).u('A');
    expect(handsNo(u, { main: 0 })).toBeNull();
  });
  it('mat.masterwork (3624): only a retained 1 is rolled again, not one that Disadvantage or Advantage dropped', () => {
    const t = duel(hero([q('wpn.longsword', 'masterwork')]), foe({ cond: { prone: true } })).dice([10, 1], [10, 6]).act('attack:0', 'B');
    expect(t.left).toBe(0);
    expect(lost(t)).toBe(9);
  });
  it('mat.masterwork (3624): the Check of a Net: the 1 is rolled again, so it is no Critical Failure and the Net is kept', () => {
    const t = put(['.A...B..'], { A: hero([q('wpn.net', 'masterwork')], [1, 2, 0, 0]), B: foe() }).set((s) => { s.units[0].ab = [0, 0, 0, 0]; }).start('A');
    t.dice([20, 19], [20, 1], [20, 5, 'Masterwork']).act('attack:0:thrown', 'B');
    expect(t.left).toBe(0);
    expect(t.u('A').weapons).toHaveLength(1);
  });
  it('mat.masterwork (3624): each item has its own reroll, also after the first one was lost', () => {
    const t = put(['.A...B..'], { A: hero([q('wpn.handaxe', 'masterwork'), q('wpn.handaxe', 'masterwork')], [2, 0, 0, 0]), B: foe() }).start('A');
    t.dice([6, 1], [6, 1, 'Masterwork']).act('attack:0:thrown', 'B');
    expect(t.u('A').weapons).toHaveLength(1);
    t.dice([6, 1], [6, 3], [6, 5, 'Masterwork']).act('attack:0:thrown', 'B');
    expect(t.left).toBe(0);
    expect(lost(t)).toBe(5 + 2);
  });
  it('mat.masterwork (3624): each item has its own reroll, also when it is drawn in place of the first', () => {
    const t = put(['.AB.....'], { A: hero([q('wpn.mace', 'masterwork'), q('wpn.morningstar', 'masterwork')], [3, 0, 0, 0]), B: foe() }).start('A');
    t.decide({ n: t.s.ask!.n, act: { k: 'gear', main: 0 } as never });
    t.dice([6, 1], [6, 3, 'Masterwork']).act('attack:0', 'B');
    more(t).decide({ n: t.s.ask!.n, act: { k: 'gear', main: 1 } as never });
    t.dice([8, 1], [8, 4], [8, 5, 'Masterwork']).act('attack:0', 'B');
    expect(t.left).toBe(0);
    expect(lost(t)).toBe(3 + 3 + 5 + 3);
  });
});

/* ------------------------------------- the closing audit: rows that were corrected */

describe('closing audit', () => {
  const far = (items: Item[], ab: Abs, d = 4, x: One = {}, b: One = foe()): Table => put([`A${'.'.repeat(d - 1)}B`], { A: hero(items, ab, x), B: b }).start('A');
  const equip = (t: Table, g: One): Table => { more(t); return t.decide({ n: t.s.ask!.n, act: { k: 'gear', ...g } as never }); };
  const asks = (t: Table, w: string): number => t.asked.filter((x) => x.title.startsWith(w)).length;
  const ring = ['..B.....', '.A......', '..C.....'];

  it('trait.agile (3582): the second attack with the Dagger is freed also as the third of the activation, and the count starts anew in the next one', () => {
    const t = duel(hero(['wpn.dagger', 'wpn.shortsword'], [2, 2, 0, 0]));
    t.dice([4, 2]).act('attack:0', 'B');
    t.dice([6, 2], [6, 3]).act('attack:1', 'B');
    t.dice([4, 2]).act('attack:0', 'B');
    expect(dis(t)).toEqual([]);
    t.end().round().start('A').dice([4, 2]).act('attack:0', 'B').dice([4, 2]).act('attack:0', 'B');
    expect(dis(t)).toEqual([]);
    t.dice([4, 2], [4, 3]).act('attack:0', 'B');
    expect(dis(t)).toEqual(['Multiple Attacks']);
    expect(t.left).toBe(0);
  });
  it('trait.agile (3582): of two Javelins carried as one entry the second is another weapon, once the first is lost', () => {
    const t = far([{ e: 'wpn.javelin', q: 2 }], [1, 1, 0, 0]).dice([6, 1]).act('attack:0:thrown', 'B');
    equip(t, { main: 0 }).dice([6, 4], [6, 3]).act('attack:0:thrown', 'B');
    expect(dis(t)).toEqual(['Multiple Attacks']);
    expect(t.left).toBe(0);
  });

  it('trait.cleave (3583): no Cleave when a rule keeps the target above 0 HP', () => {
    const r = rule({ name: 'Undying', tags: ['undying'], on: [{ at: 'zeroBefore', do: [{ op: 'survive', to: 'self', hp: 1 }] }] });
    const t = put(['.AB.....', '..C.....'], { A: hero(['wpn.claymore'], [5, 0, 0, 0]), B: mob('mon.goblin', { rules: [r] }), C: mob('mon.goblin') }).start('A').dice([12, 9]).act('attack:0', 'B');
    expect(t.u('B').hp).toBe(1);
    expect(asks(t, 'Cleave')).toBe(0);
  });
  it('trait.cleave (3583): a Reflex Attack is paid for, so its kill Cleaves, and it does so against an enemy who has not moved', () => {
    const t = put(['.AB.....', '.C......'], { A: hero(['wpn.battleaxe'], [3, 0, 0, 0], { ap: 3 }), B: { ...foe({ hp: 4, ap: 3 }) }, C: mob('mon.goblin') }).start('B');
    // Reflex: 1d10 with Disadvantage. Then the Injury roll of the Hero who falls is whatever the seeded dice give.
    t.say('react.reflex', 'C').free().move(5, 0);
    expect(t.evs('attack').filter((e) => (e as unknown as { reflex: boolean }).reflex)).toHaveLength(1);
    const killed = t.evs('ko').length + t.evs('dead').length > 0;
    expect(asks(t, 'Cleave')).toBe(killed ? 1 : 0);
    expect(killed).toBe(true);
  });
  it('trait.cleave (3583): neither an ally nor the one who fell is offered', () => {
    const t = put(['.AB.....', '.DC.....'], { A: hero(['wpn.claymore'], [5, 0, 0, 0]), B: mob('mon.goblin'), C: mob('mon.goblin'), D: hero([]) }).start('A').say('no').dice([12, 9]).act('attack:0', 'B');
    expect(t.asked.find((x) => x.title.startsWith('Cleave'))!.options.map((o) => o.id)).toEqual([String(t.id('C')), 'no']);
  });

  it('trait.graze (3588): a Dodge that fails brings the damage and no 2 HP, and a Total Miss that is blocked still brings 2', () => {
    const t = duel(hero(['wpn.scimitar'], [2, 3, 0, 0]), foe({ ap: 3 })).say('react.dodge').dice([8, 4], [20, 2, 'Dodge']).act('attack:0', 'B');
    expect(t.left).toBe(0);
    expect(lost(t)).toBe(4 + 3);
    const b = duel(hero(['wpn.scimitar'], [2, 3, 0, 0]), foe({ ap: 3, av: 9 }, [2, 0, 0, 0], ['wpn.mace'])).say('react.parry').dice([8, 1]).act('attack:0', 'B');
    expect(lost(b)).toBe(2);
  });

  it('trait.heavy (3589): in a Sweep, neither who dodged nor who fell is pushed, and the other one is', () => {
    const t = put(ring, { A: hero(['wpn.greatscythe'], [5, 2, 0, 0]), B: foe({ hp: 99, ap: 3 }), C: foe({ hp: 99 }) }).start('A');
    t.say('react.dodge', 'prone').dice([12, 12], [12, 12], [12, 2], [20, 20, 'Dodge']).act('attack:0', 'B', { opts: ['sweep'] });
    expect(t.left).toBe(0);
    expect(asks(t, 'Heavy')).toBe(1);
    expect([is(t, 'prone', 'B'), is(t, 'prone', 'C'), is(t, 'bleeding', 'B')]).toEqual([false, true, false]);
    expect([lost(t, 'B'), lost(t, 'C')]).toEqual([2, 12 + 2 + 1 + 5]); // Graze for the one who dodged
    const k = put(ring, { A: hero(['wpn.greatscythe'], [5, 2, 0, 0]), B: mob('mon.goblin'), C: foe({ hp: 99 }) }).start('A');
    k.say('prone').dice([12, 12], [12, 12], [12, 2]).act('attack:0', 'B', { opts: ['sweep'] });
    expect(asks(k, 'Heavy')).toBe(1);
    expect(is(k, 'prone', 'C')).toBe(true);
  });
  it('trait.heavy (3589): every target of a Critical Sweep counts as hit once, and the push goes away from the attacker', () => {
    const r = rule({ name: 'Count', on: [{ at: 'attackHit', do: [{ op: 'lose', to: 'self', roll: '1' }] }] });
    const t = put(['........', '........', '...B....', '...AC...', '........', '........'], { A: hero(['wpn.greatscythe'], [5, 2, 0, 0], { rules: [r] }), B: foe({ hp: 99 }), C: foe({ hp: 99 }) }).start('A');
    t.say('push', 'push').dice([12, 12], [12, 12], [12, 2]).act('attack:0', 'B', { opts: ['sweep'] });
    expect(lost(t, 'A')).toBe(2);
    expect([t.u('B').sq, t.u('C').sq]).toEqual([t.sq(3, 0), t.sq(6, 3)]);
  });

  it('trait.light (3590): both weapons must be legal: a knife and a Handaxe reach 6", and not once one of them has flown', () => {
    const items = ['wpn.handaxe', { e: 'wpn.throwing-knives', q: 3 }];
    expect(far(items, [2, 0, 0, 0], 8).no('attack:1:thrown', 'B')).toBeNull();
    expect(far(items, [2, 0, 0, 0], 8).no('attack:0+1:thrown', 'B')).toBeTruthy();
    const t = far(items, [2, 0, 0, 0], 6);
    expect(t.no('attack:0+1:thrown', 'B')).toBeNull();
    t.dice([6, 3]).act('attack:0:thrown', 'B');
    expect(t.no('attack:0+1:thrown', 'B')).toBeTruthy();
    expect(t.no('attack:1:thrown', 'B')).toBeNull();
  });
  it('trait.light (3590): the Critical Hit of the weapon that is discarded does nothing, and a Total Miss may be chosen', () => {
    const t = duel(hero(['wpn.shortsword', 'wpn.dagger'], [2, 2, 0, 0])).say('Dagger').dice([6, 6], [6, 2], [4, 3]).act('attack:0+1', 'B');
    expect(t.left).toBe(0);
    expect(lost(t)).toBe(3 + 2);
    expect(is(t, 'bleeding')).toBe(false);
    const s = far(['wpn.handaxe', { e: 'wpn.throwing-knives', q: 3 }], [2, 0, 0, 0]).say('Throwing Knives').dice([6, 4], [4, 1]).act('attack:0+1:thrown', 'B');
    expect(lost(s)).toBe(0);
    expect(s.u('A').items.map((i) => i.q)).toEqual([1, 2]);
  });

  it('rule.7-7.thrown-weapons (3604): what has been thrown is not back by stowing it, and makes no Reflex Attack before its wielder activates again', () => {
    const t = put(['.AB.....'], { A: hero(['wpn.spear', 'wpn.club'], [1, 1, 0, 0]), B: foe({ ap: 3 }) }).set((s) => { const u = s.units[0]; delete u.items[1].slot; u.items[0].slot = 'both'; arm(u); }).start('A');
    t.dice([8, 3]).act('attack:0:thrown', 'B');
    equip(t, { main: 1 });
    equip(t, { both: 0 });
    expect(t.no('attack:0', 'B')).toMatch(/thrown/);
    t.set((s) => { s.units[0].ap = 3; }).end().start('B').move(5, 0);
    expect(t.asked.some((x) => x.title === 'Move' && x.options.some((o) => o.id.includes('react.reflex')))).toBe(false);
    const c = put(['.AB.....'], { A: hero(['wpn.spear'], [1, 1, 0, 0], { ap: 3 }), B: foe({ ap: 3 }) }).start('B').move(5, 0);
    expect(c.asked.some((x) => x.title === 'Move' && x.options.some((o) => o.id.includes('react.reflex')))).toBe(true);
  });
  it('rule.7-7.thrown-weapons (3604): with the last knife lost the hands are free, and one of two base dice that shows 1 loses nothing', () => {
    const t = far([{ e: 'wpn.throwing-knives', q: 1 }], [0, 2, 0, 0], 1).dice([4, 1]).act('attack:0:thrown', 'B');
    expect(t.u('A').weapons).toEqual([]);
    expect(t.no('nat:wpn.unarmed-combat', 'B')).toBeNull();
    const r = rule({ name: 'Two dice', mods: [{ q: 'baseDice', v: 1 }] });
    const k = far(['wpn.javelin'], [1, 1, 0, 0], 4, { rules: [r] }).dice([6, 1], [6, 2]).act('attack:0:thrown', 'B');
    expect(k.u('A').weapons).toHaveLength(1);
    const l = far(['wpn.javelin'], [1, 1, 0, 0], 4, { rules: [r] }).dice([6, 1], [6, 1]).act('attack:0:thrown', 'B');
    expect(l.u('A').weapons).toHaveLength(0);
  });

  it('mat.elven (3622): an Arcane Spell can be cast with an Elven Dagger in hand, and not with a plain one (5271)', () => {
    C.addPower('pow.arcane.arcane-dart', { target: [{ t: 'unit', who: 'enemy' }], do: [{ op: 'damage', to: 't0', roll: '1d4', type: 'arcane' }] } as never);
    const go = (i: Item): string | null => put(['.A...W..'], { A: { plain: [0, 0, 3, 0], nrg: 9, rec: { items: [{ q: 1, ...(i as One) }], powers: ['pow.arcane.arcane-dart'] } }, W: mob('mon.goblin') }).start('A').no('power:pow.arcane.arcane-dart', 'W');
    expect(go(q('wpn.dagger', 'elven'))).toBeNull();
    expect(go({ e: 'wpn.dagger', slot: 'main' } as Item)).toMatch(/metal/i);
  });
  it('mat.elven (3622): it changes nothing about the damage', () => {
    expect(lost(duel(hero([q('wpn.rapier', 'elven')], [0, 2, 0, 0]), foe({ av: 1 })).dice([8, 4]).act('attack:0', 'B'))).toBe(4 + 2 - 1);
  });

  it('mat.masterwork (3624, 3769): the reroll of AD belongs to the item: a second Chest item worn later in the round has its own, and the first has none left', () => {
    const M = { e: 'arm.mail-shirt', qual: ['qual.a.masterwork'] }, one = rule({ name: 'Fine', mods: [{ q: 'custom', if: "e('k') == 'masterAd:chest'" }] });
    const t = put(['.AB.....'], { A: hero([M, M], [3, 0, 0, 0], { rules: [one], hp: 60, rec: { hpMax: 60, items: [M, M].map((x) => ({ q: 1, ...x })) } }), B: foe({}, [3, 0, 0, 0], ['wpn.longsword']) });
    const wear = (i: number): void => { t.set((s) => { const l = s.units[0].items; for (const x of l) delete x.slot; l[i].slot = 'chest'; s.units[1].ap = 3; }); };
    const { adN, ad } = D.armour(t.u('A').items[0])!, rest = Array.from({ length: adN - 1 }, (): [number, number] => [ad, 2]);
    // B hits, and the first AD shows 1. `again`: is it rolled again?
    const hit = (again: boolean): void => { t.dice([10, 5], [10, 5], [ad, 1], ...(again ? [[ad, 3, 'Masterwork'] as [number, number, string]] : []), ...rest).act('attack:0', 'A'); expect(t.left).toBe(0); };
    wear(0); t.start('B').dice([10, 5], [ad, 1], [ad, 3, 'Masterwork'], ...rest).act('attack:0', 'A');
    expect(t.left).toBe(0);
    wear(1); hit(true);
    wear(0); hit(false);
  });
  it('mat.masterwork (3624): of two base dice that show 1 one is rolled again', () => {
    const r = rule({ name: 'Two dice', mods: [{ q: 'baseDice', v: 1 }] });
    const t = duel(hero([q('wpn.longsword', 'masterwork')], [3, 0, 0, 0], { rules: [r] })).dice([10, 1], [10, 1], [10, 4, 'Masterwork']).act('attack:0', 'B');
    expect(t.left).toBe(0);
    expect(lost(t)).toBe(1 + 4 + 3);
  });
  it('mat.masterwork (3624): in a pair each weapon has its reroll, and a Parry later in the round has none left', () => {
    const t = duel(hero([q('wpn.shortsword', 'masterwork'), q('wpn.shortsword', 'masterwork')], [2, 0, 0, 0], { ap: 3 }), foe({ ap: 3 }, [2, 0, 0, 0], ['wpn.club']));
    t.say('Shortsword: 7').dice([6, 1], [6, 5, 'Masterwork'], [6, 1], [6, 3, 'Masterwork']).act('attack:0+1', 'B');
    expect(t.left).toBe(0);
    expect(lost(t)).toBe(7);
    more(t).end().start('B').say('react.parry').dice([4, 3], [6, 1, 'Parry']).act('attack:0', 'A');
    expect(t.left).toBe(0);
    expect(lost(t, 'A')).toBe(3 + 2);
  });
  it('mat.masterwork (3624): a second Handaxe of the same entry has a reroll of its own', () => {
    const t = far([{ ...(q('wpn.handaxe', 'masterwork') as One), q: 2 } as Item], [2, 0, 0, 0]).dice([6, 1], [6, 1, 'Masterwork']).act('attack:0:thrown', 'B');
    equip(t, { main: 0 }).dice([6, 1], [6, 3], [6, 5, 'Masterwork']).act('attack:0:thrown', 'B');
    expect(t.left).toBe(0);
    expect(lost(t)).toBe(5 + 2);
  });
  it('mat.masterwork (3624): Luck after a Masterwork reroll brings no second one', () => {
    const t = duel(hero([q('wpn.longsword', 'masterwork')], [3, 0, 0, 0], { luck: 1 })).say('Spend Luck').dice([10, 1], [10, 2, 'Masterwork'], [10, 1]).act('attack:0', 'B');
    expect(t.left).toBe(0);
    expect(lost(t)).toBe(0);
  });

  it('wpn.claymore (3659): a kill Cleaves, the free attack can be a Critical Hit with Heavy, and nobody at 0 HP is asked about', () => {
    const t = put(['.AB.....', '..C.....'], { A: hero(['wpn.claymore'], [5, 0, 0, 0]), B: mob('mon.goblin'), C: foe({ hp: 99 }) }).start('A');
    t.say('C', 'prone').dice([12, 12], [12, 2], [12, 12], [12, 12], [12, 3]).act('attack:0', 'B');
    expect(t.left).toBe(0);
    expect(asks(t, 'Heavy')).toBe(1);
    expect([lost(t, 'C'), is(t, 'prone', 'C'), is(t, 'bleeding', 'C'), t.u('A').ap]).toEqual([12 + 3 + 5, true, true, 2]);
    expect(t.no('trip:0', 'C')).toBeTruthy(); // no Trip among its traits
    expect(t.no('attack:0:thrown', 'C')).toBeTruthy();
  });
  it('wpn.greatscythe (3675): a Total Miss of a Sweep costs both targets 2 HP and asks nothing, and it Trips', () => {
    const t = put(ring, { A: hero(['wpn.greatscythe'], [5, 2, 0, 0]), B: foe({ av: 5 }), C: foe({ av: 5 }) }).start('A').dice([12, 1], [12, 9]).act('attack:0', 'B', { opts: ['sweep'] });
    expect(t.left).toBe(0);
    expect([lost(t, 'B'), lost(t, 'C'), asks(t, 'Heavy')]).toEqual([2, 2, 0]);
    expect(t.no('trip:0', 'B')).toBeNull();
    // One target, not a Sweep: one die, and no Disadvantage.
    const one = duel(hero(['wpn.greatscythe'], [5, 2, 0, 0])).dice([12, 4]).act('attack:0', 'B');
    expect(lost(one)).toBe(4 + 1 + 5);
  });

  for (const [name, line, ab] of [['net', 3690, [1, 2, 0, 0]], ['lasso', 3691, [1, 4, 0, 0]]] as [string, number, Abs][]) {
    it(`wpn.${name} (${line}): two hands, no damage whatever is added, one throw in an activation, and ${name === 'net' ? 'no Trip' : 'a Trip while it is in hand'}`, () => {
      const id = `wpn.${name}`, r = rule({ name: 'Hard blows', mods: [{ q: 'dmg', v: 3 }] });
      expect(handsNo(put(['A'], { A: hero([id], ab) }).u('A'), { main: 0 })).toMatch(/two hands/);
      const t = far([id], ab, 1, { rules: [r] });
      if (name === 'net') expect(t.no('trip:0', 'B')).toBeTruthy(); else expect(t.no('trip:0', 'B')).toBeNull();
      t.dice([20, 15], [20, 14]).act('attack:0:thrown', 'B');
      expect(t.left).toBe(0);
      expect([is(t, 'immobilized'), lost(t), t.u('A').ap]).toEqual([true, 0, 2]);
      expect(t.no('attack:0:thrown', 'B')).toBeTruthy();
      expect(t.no('trip:0', 'B')).toBeTruthy();
      expect(t.no('attack:0', 'B')).toBeTruthy(); // nor in melee, until it is back
      t.end().start('B').end();
      expect(is(t, 'immobilized')).toBe(true);
      t.round().start('A');
      expect(is(t, 'immobilized')).toBe(false);
      expect(t.no('attack:0:thrown', 'B')).toBeNull();
    });
    it(`wpn.${name} (${line}): it is Thrown and not Ranged, so it can Entangle in melee as well (3592, 3596), and only a throw can lose it (3609)`, () => {
      const t = far([`wpn.${name}`], ab, 1).dice([20, 1], [20, 9]).act('attack:0', 'B');
      expect(t.left).toBe(0);
      expect([is(t, 'immobilized'), t.u('A').weapons.length, lost(t)]).toEqual([false, 1, 0]);
      t.dice([20, 19], [20, 18]).act('attack:0', 'B');
      expect(is(t, 'immobilized')).toBe(true);
    });
    it(`wpn.${name} (${line}): of two in one entry the Critical Failure loses one, the other can be drawn and thrown, and a Monster is caught too`, () => {
      const t = far([{ e: `wpn.${name}`, q: 2 }], ab, 4, {}, mob('mon.goblin')).dice([20, 1], [20, 9]).act('attack:0:thrown', 'B');
      expect([t.u('A').weapons.length, t.u('A').items[0].q, is(t, 'immobilized')]).toEqual([0, 1, false]);
      equip(t, { both: 0 }).dice([20, 19], [20, 18]).act('attack:0:thrown', 'B');
      expect(t.left).toBe(0);
      expect([is(t, 'immobilized'), t.u('B').hp]).toEqual([true, t.u('B').hpMax]);
    });
  }
});

// The second auditor's checks: the reroll of AD is counted by the item (3624, 3769).
describe('second audit: Masterwork', () => {
  const M = (e: string): Item => ({ e, qual: ['qual.a.masterwork'] });
  const guard = (items: Item[]): Table => put(['.AB.....'], { A: hero(['wpn.longsword'], [6, 0, 0, 0], { ap: 3 }), B: { ...foe({ ap: 6 }, [3, 0, 0, 0], items), rec: { hpMax: 60, items: items.map((i) => (typeof i === 'string' ? { e: i, q: 1 } : { q: 1, ...i })) } } }).start('A');
  it('mat.masterwork (3624, 3769): second audit: Chest and shield each reroll their own 1 in one Block, once in the round, and both are back in the next', () => {
    const t = guard([M('arm.mail-shirt'), M('shd.round-shield')]), hit = (...d: [number, number, string?][]): number => { const was = t.u('B').hp; more(t).say('react.block').dice([10, 9], ...(d as [number, number][])).act('attack:0', 'B'); expect(t.left).toBe(0); return was - t.u('B').hp; };
    // 9 + STR 6 = 15, less the AV of both dice.
    expect(hit([6, 1], [6, 4, 'Masterwork'], [6, 1], [6, 3, 'Masterwork'])).toBe(15 - 4 - 3);
    t.free().end().round().start('A');
    expect(hit([6, 1], [6, 5, 'Masterwork'], [6, 1], [6, 6, 'Masterwork'])).toBe(15 - 5 - 6);
  });
  it('mat.masterwork (3624): second audit: the reroll of the armour does not use up that of the weapon', () => {
    const t = guard([M('arm.mail-shirt'), q('wpn.mace', 'masterwork')]);
    t.dice([10, 9], [6, 1], [6, 2, 'Masterwork']).act('attack:0', 'B');
    expect(lost(t)).toBe(15 - 2);
    t.end().start('B').dice([6, 1], [6, 4, 'Masterwork']).act('attack:0', 'A');
    expect([t.left, lost(t, 'A')]).toEqual([0, 4 + 3]);
  });
  it('mat.masterwork (3624): second audit: a 1 on the exploding die is no base die, and of two 1s with Disadvantage the retained one is rolled again', () => {
    const t = duel(hero([q('wpn.longsword', 'masterwork')])).dice([10, 10], [10, 1]).act('attack:0', 'B');
    expect([t.left, lost(t)]).toEqual([0, 10 + 1 + 3]);
    // The reroll is still there. The second attack has Disadvantage (5.7): both dice show 1, one 1 is retained, and it is rolled again.
    more(t).dice([10, 1], [10, 1], [10, 6, 'Masterwork']).act('attack:0', 'B');
    expect([t.left, lost(t)]).toEqual([0, 14 + 6 + 3]);
  });
});
