// Weapons, weapon traits, and materials (7.7 to 7.9). Every expected number is worked out from the manuscript, and the
// statistics of every weapon are read from the manuscript's own tables by a reader of this file.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { C, legal, ready, table, type Db, type Table } from '../kit.ts';
import { attackOdds } from '../../src/engine/odds.ts';
import { handsNo } from '../../src/engine/actors.ts';
import { attackNo } from '../../src/engine/attack.ts';
import { D } from '../../src/engine/data.ts';
import { engaged } from '../../src/engine/space.ts';
import { gear } from '../../src/engine/unit.ts';
import type { RuleSpec } from '../../src/engine/types.ts';
import { readManuscript } from '../../extract/lib/source.ts';

let db: Db;
beforeAll(async () => { db = await ready('weapons', 'poison-1'); });

/* ------------------------------------------------------------------ helpers */

type One = Record<string, unknown>;
type Abs = [number, number, number, number];
type Item = string | { e: string; q?: number; qual?: string[] };
/** A bare Hero with these items (20 HP, no talents). The kit puts them into the hands. */
const hero = (items: Item[], x: One = {}, ab: Abs = [3, 0, 0, 0], rec: One = {}): One => ({ plain: ab, rec: { items: items.map((i) => (typeof i === 'string' ? { e: i, q: 1 } : { q: 1, ...i })), ...rec }, ...x });
const foe = (x: One = {}, ab: Abs = [0, 0, 0, 0], items: Item[] = []): One => ({ ...hero(items, x, ab), side: 1 });
const mob = (m: string, x: One = {}): One => ({ m, ...x });
const put = (rows: string[], who: Record<string, One>): Table => table({ rows, who } as never);
/** A strikes B, who is adjacent. */
const duel = (a: One, b: One = foe()): Table => put(['.AB.....'], { A: a, B: b }).start('A');
const lost = (t: Table, who = 'B'): number => t.u(who).hpMax - t.u(who).hp;
const is = (t: Table, c: string, who = 'B'): boolean => t.u(who).cond.some((x) => x.c === c);
type Rolled = { dice: { d: number; r: number; k: string; type: string; why?: string }[]; flat: { n: number; type: string }[]; adv: string[]; dis: string[]; total: number; tm: boolean; crit: boolean };
const roll = (t: Table): Rolled => t.evs('damage.roll').at(-1) as unknown as Rolled;
const actions = (t: Table, who = 'A') => legal.actions(t.s, t.id(who));
const button = (t: Table, id: string, who = 'A') => actions(t, who).find((x) => x.id === id);
const asked = (t: Table, part: string): boolean => t.asked.some((q) => q.options.some((o) => o.id.includes(part)));
const cleaves = (t: Table): number => t.asked.filter((q) => q.title.startsWith('Cleave')).length;
let fx = 0;
/** A rule that no entry prints, to stand in for one of another batch. */
const rule = (spec: RuleSpec): string => { const id = `fx.weapons.${++fx}`; C.addRule(id, id, spec); return id; };
/** Some other rule that adds a base damage die, as Martial Supremacy does. */
const extraDie = (): string => rule({ name: 'One more die', mods: [{ q: 'baseDice', v: 1, if: 'atk.weapon' }] });

/* ------------------------------------------------- the manuscript's tables */

const MANUSCRIPT = readManuscript().lines;
const lineOf = (re: RegExp): number => MANUSCRIPT.findIndex((l) => re.test(l));
const ABBREVIATIONS = new Map([...MANUSCRIPT[lineOf(/^Damage type abbreviations in weapon tables/)].matchAll(/\*\*\((\w+)\)\*\* (\w+)/g)].map((m) => [m[1], m[2]]));
interface Row { line: number; name: string; id: string; cost: number; hands: number; versatile: boolean; qty?: number; range: number | null; req: Record<string, number>; dmg: { n: number; d: number; flat: number; type: string } | null; two: number | null; traits: string[] }
function rows(from: RegExp, to: RegExp): Row[] {
  const out: Row[] = [];
  let head: string[] = [];
  for (let i = lineOf(from); i < lineOf(to); i++) {
    if (!MANUSCRIPT[i].startsWith('|')) continue;
    const c = MANUSCRIPT[i].split('|').slice(1, -1).map((x) => x.trim().replace(/\*\*/g, ''));
    if (c[0] === 'Weapon') { head = c; continue; }
    if (/^:?-+:?$/.test(c[0])) continue;
    const at = (k: string): string => c[head.indexOf(k)] ?? '-';
    const name = c[0].replace(/ \(\d+\)$/, ''), qty = /\((\d+)\)$/.exec(c[0])?.[1];
    const dmg = /^(?:(\d*)d(\d+)(?:\/1d(\d+))?(?:\+(\d+))?|(\d+)) \((\w+)\)$/.exec(at('Damage'));
    if (!dmg && at('Damage') !== '-') throw new Error(`cannot read damage "${at('Damage')}"`);
    const req: Record<string, number> = {};
    for (const a of ['STR', 'DEX']) if (at(`${a} Req`) !== '-') req[a] = Number(at(`${a} Req`));
    const traits = at('Traits') === '-' ? [] : at('Traits').split(', ').map((x) => x.toLowerCase());
    out.push({
      line: i + 1, name, id: `wpn.${name.toLowerCase().replace(/ /g, '-')}`, cost: Number(at('Cost (c)')), hands: at('Hands') === '1/2' ? 1 : Number(at('Hands')), versatile: at('Hands') === '1/2',
      ...(qty ? { qty: Number(qty) } : {}), range: at('Range') === '-' ? (traits.includes('thrown') ? 6 : null) : Number(at('Range').replace('"', '')), req,
      dmg: dmg ? { n: dmg[2] ? Number(dmg[1] || 1) : 0, d: Number(dmg[2] ?? 0), flat: Number(dmg[4] ?? dmg[5] ?? 0), type: ABBREVIATIONS.get(dmg[6])! } : null,
      two: dmg?.[3] ? Number(dmg[3]) : null, traits,
    });
  }
  return out;
}
let table78: Row[] | null = null, table79: Row[] | null = null;
const melee = (): Row[] => (table78 ??= rows(/^### 7\.8 Melee Weapons/, /^### 7\.9 Ranged Weapons/));
const ranged = (): Row[] => (table79 ??= rows(/^### 7\.9 Ranged Weapons/, /^### 7\.10 Armour/));
const all = (): Row[] => [...melee(), ...ranged()];

/** Each row, by entry id and line: the statistics that the adapter gives, and one attack that shows the die, the modifier, and the type. */
const WEAPONS = [
  'wpn.unarmed-combat (3704)', 'wpn.club (3705)', 'wpn.mace (3706)', 'wpn.morningstar (3707)', 'wpn.flail (3708)', 'wpn.war-maul (3709)', 'wpn.greathammer (3710)',
  'wpn.dagger (3711)', 'wpn.stiletto (3712)', 'wpn.shortsword (3713)', 'wpn.rapier (3714)', 'wpn.estoc (3715)', 'wpn.baselard (3716)', 'wpn.sabre (3717)', 'wpn.scimitar (3718)',
  'wpn.longsword (3719)', 'wpn.bastard-sword (3720)', 'wpn.langes-messer (3721)', 'wpn.great-falchion (3722)', 'wpn.flamberge (3723)', 'wpn.zweihander (3724)', 'wpn.claymore (3725)',
  'wpn.battleaxe (3726)', 'wpn.greataxe (3727)', 'wpn.handaxe (3728)', 'wpn.throwing-cross (3729)', 'wpn.billhook (3730)', 'wpn.war-pick (3731)', 'wpn.glaive (3732)',
  'wpn.halberd (3733)', 'wpn.poleaxe (3734)', 'wpn.pike (3735)', 'wpn.trident (3736)', 'wpn.spear (3737)', 'wpn.partisan (3738)', 'wpn.sickle (3739)', 'wpn.scythe (3740)',
  'wpn.greatscythe (3741)', 'wpn.scourge (3742)', 'wpn.hook-and-chain (3743)', 'wpn.swordbreaker (3744)', 'wpn.quarterstaff (3745)', 'wpn.weighted-cord (3746)',
  'wpn.throwing-knives (3756)', 'wpn.javelin (3757)', 'wpn.net (3758)', 'wpn.lasso (3759)', 'wpn.sling (3760)', 'wpn.shortbow (3761)', 'wpn.longbow (3762)', 'wpn.composite-bow (3763)',
  'wpn.greatbow (3764)', 'wpn.hand-crossbow (3765)', 'wpn.light-crossbow (3766)', 'wpn.heavy-crossbow (3767)', 'wpn.repeating-crossbow (3768)', 'wpn.blowgun (3769)',
];

describe('every row of the weapon tables', () => {
  it('both tables are read whole, and every row has its test', () => {
    expect(ABBREVIATIONS.size).toBe(12);
    expect(melee()).toHaveLength(43);
    expect(ranged()).toHaveLength(14);
    expect(all().map((r) => `${r.id} (${r.line})`)).toEqual(WEAPONS);
  });
  for (const name of WEAPONS) {
    it(`${name}: the printed statistics, and an attack with it`, () => {
      const r = all().find((x) => name.startsWith(`${x.id} (`))!;
      const p = D.weapon({ e: r.id, q: 1 })!;
      expect((db.raw as unknown as { weapons: { id: string; cost: number }[] }).weapons.find((w) => w.id === r.id)!.cost).toBe(r.cost);
      expect(p.name).toBe(r.name);
      expect(p.hands).toBe(r.hands);
      expect(p.versatile).toBe(r.versatile);
      expect(p.req).toEqual(r.req);
      expect(p.range).toBe(r.range);
      expect(p.qty).toBe(r.qty);
      expect([...p.traits].sort()).toEqual([...r.traits].sort());
      expect(p.dice).toEqual(r.dmg && r.dmg.n ? [{ n: r.dmg.n, sides: r.dmg.d, type: r.dmg.type }] : []);
      expect(p.flat).toEqual(r.dmg?.flat ? [{ n: r.dmg.flat, type: r.dmg.type }] : []);
      expect(p.dice2).toEqual(r.two ? [{ n: 1, sides: r.two, type: r.dmg!.type }] : null);

      // STR 6 and DEX 7 tell the two modifiers apart. The die shows 2: no Critical Hit, and no Total Miss.
      const unarmed = r.id === 'wpn.unarmed-combat', shot = r.traits.includes('ranged'), thrown = !shot && r.line > 3757;
      const items: Item[] = unarmed ? [] : [{ e: r.id, q: r.qty ?? 1 }];
      const at = shot || thrown ? 5 : 2;
      const t = put([`.A${'.'.repeat(at - 2)}B..`], { A: hero(items, {}, [6, 7, 0, 0]), B: foe() }).start('A');
      const press = unarmed ? 'nat:wpn.unarmed-combat' : thrown ? 'attack:0:thrown' : 'attack:0';
      // A Net and a Lasso have no damage, so no modifier is added to any either: only the Check of Entangle.
      if (!r.dmg) { t.dice([20, 18, 'Entangle'], [20, 17, 'Entangle']).act(press, 'B'); expect(t.left).toBe(0); expect(lost(t)).toBe(0); expect(t.evs('damage.roll')).toEqual([]); expect(is(t, 'immobilized')).toBe(true); return; }
      // Melee: STR, or DEX with Finesse. Ranged: DEX. Thrown: the higher of the two, here DEX.
      const mod = shot || thrown || r.traits.includes('finesse') ? 7 : 6;
      // A weapon of 1/2 Hands that is held alone is held in both.
      const die = r.two ?? r.dmg.d;
      if (r.traits.includes('entangle')) t.dice([die, 2], [20, 19, 'Entangle'], [20, 18, 'Entangle']); else if (r.dmg.n) t.dice([die, 2]); else t.dice();
      t.act(press, 'B');
      expect(t.left).toBe(0);
      expect(lost(t)).toBe((r.dmg.n ? 2 : 0) + r.dmg.flat + mod);
      expect([...roll(t).dice, ...roll(t).flat].every((x) => x.type === r.dmg!.type)).toBe(true);
    });
  }
});

/* ------------------------------------------------------------------- traits */

describe('mechanical traits', () => {
  it('trait.agile (3582): the second attack with the weapon has no Disadvantage, and the third does', () => {
    const t = duel(hero(['wpn.dagger'], {}, [0, 2, 0, 0]));
    t.dice([4, 2]).act('attack:0', 'B');
    t.dice([4, 2]).act('attack:0', 'B');
    expect(roll(t).dis).toEqual([]);
    t.dice([4, 3], [4, 2]).act('attack:0', 'B');
    expect(roll(t).dis).toContain('Multiple Attacks');
    expect(t.left).toBe(0);
    expect(lost(t)).toBe(4 + 4 + 4);
  });
  it('trait.agile (3582): the preview of a second attack is as good as the attack, also when something answers the declaration', () => {
    const answers = rule({ name: 'Answers', on: [{ at: 'attackDeclared', do: [{ op: 'grant', to: 'self', until: 'source', rule: { name: 'Answer', mods: [{ q: 'dmg', v: 0 }] } }] }] });
    for (const rules of [[], [answers]]) {
      const t = duel(hero(['wpn.rapier'], { rules }, [0, 4, 0, 0]), foe({ hp: 60 }));
      const avg = (): number => attackOdds(t.s, t.u('A'), { w: 0, how: 'melee', t: [t.id('B')] }, t.u('B')).avg;
      const first = avg();
      t.dice([8, 2]).act('attack:0', 'B');
      expect(avg()).toBeCloseTo(first, 9);
      t.dice([8, 2]).act('attack:0', 'B');
      expect(roll(t).dis).toEqual([]);
      expect(avg()).toBeLessThan(first - 0.5);
    }
  });
  it('trait.agile (3582): it counts the attacks made with this weapon, and not the attacks of the activation', () => {
    const t = duel(hero(['wpn.shortsword', 'wpn.dagger'], {}, [2, 2, 0, 0]), foe({ hp: 40 }));
    t.dice([6, 2]).act('attack:0', 'B');
    // The first attack with the Dagger is the second of the activation: Disadvantage.
    t.dice([4, 3], [4, 2]).act('attack:1', 'B');
    expect(roll(t).dis).toContain('Multiple Attacks');
    t.dice([4, 2]).act('attack:1', 'B');
    expect(roll(t).dis).toEqual([]);
    expect(t.left).toBe(0);
  });
  it('trait.agile (3582): Q18: weapons of one entry have one count, also after one of them was lost', () => {
    const t = put(['.A...B'], { A: hero(['wpn.javelin', 'wpn.javelin'], {}, [1, 1, 0, 0]), B: foe() }).start('A');
    t.dice([6, 1]).act('attack:0:thrown', 'B');
    expect(t.u('A').weapons).toHaveLength(1);
    // The first attack with the other Javelin, and the second with its entry.
    t.dice([6, 3]).act('attack:0:thrown', 'B');
    expect(t.left).toBe(0);
    expect(roll(t).dis).not.toContain('Multiple Attacks');
    expect(lost(t)).toBe(3 + 1);
  });

  const goblins = (weapon: string, ab: Abs, extra: string[] = ['.AB.....', '.DC.....']): Table => put(extra, { A: hero([weapon], {}, ab), B: mob('mon.goblin'), C: mob('mon.goblin'), D: mob('mon.goblin') }).start('A');
  it('trait.cleave (3583): a kill offers a free attack on another, which may Cleave again', () => {
    // Greataxe 1d12+1 and STR 4: 2 on the die is 7, and a Goblin has 6 HP. The free attacks count for Multiple Attacks.
    const t = goblins('wpn.greataxe', [4, 0, 0, 0]);
    t.say('C', 'D').dice([12, 2], [12, 3], [12, 2], [12, 4], [12, 3]).act('attack:0', 'B');
    expect(t.left).toBe(0);
    expect(['B', 'C', 'D'].map((x) => t.u(x).hp)).toEqual([0, 0, 0]);
    expect(t.u('A').ap).toBe(2);
    expect(cleaves(t)).toBe(2);
    expect(roll(t).dis).toContain('Multiple Attacks');
  });
  it('trait.cleave (3583): only a target that is reduced to 0 HP, another one, within the melee distance, and only if wanted', () => {
    const lives = goblins('wpn.battleaxe', [3, 0, 0, 0]).dice([10, 2]).act('attack:0', 'B'); // 2 + 3 of 6 HP
    expect(lives.u('B').hp).toBe(1);
    expect(cleaves(lives)).toBe(0);
    const no = goblins('wpn.battleaxe', [3, 0, 0, 0]).say('no').dice([10, 3]).act('attack:0', 'B');
    expect(cleaves(no)).toBe(1);
    expect(no.asked.find((q) => q.title.startsWith('Cleave'))!.options.map((o) => o.id)).toEqual([String(no.id('C')), String(no.id('D')), 'no']);
    expect(no.u('C').hp).toBe(6);
    const far = goblins('wpn.battleaxe', [3, 0, 0, 0], ['.AB.....', '...C....', '...D....']).dice([10, 3]).act('attack:0', 'B');
    expect(cleaves(far)).toBe(0);
    const sword = goblins('wpn.longsword', [3, 0, 0, 0]).dice([10, 3]).act('attack:0', 'B');
    expect(cleaves(sword)).toBe(0);
  });
  it('trait.cleave (3583): a Graze on a Total Miss that reduces the target to 0 HP has reduced it to 0 HP', () => {
    const t = put(['.AB.....', '..C.....'], { A: hero(['wpn.claymore'], {}, [5, 0, 0, 0]), B: mob('mon.goblin', { hp: 2 }), C: mob('mon.goblin') }).start('A');
    t.say('C').dice([12, 1], [12, 3], [12, 2]).act('attack:0', 'B');
    expect(t.left).toBe(0);
    expect(t.u('B').hp).toBe(0);
    expect(t.u('C').hp).toBe(0); // 2 + STR 5, with Disadvantage as the second attack
    expect(t.u('A').ap).toBe(2);
  });
  it('trait.cleave (3583): the free attack of Cleave may Cleave again by a Graze, and any other free attack may not (3405)', () => {
    const board = (x: One = {}): Table => put(['..D.....', '.AB.....', '..C.....'], { A: hero(['wpn.claymore'], x, [5, 0, 0, 0]), B: mob('mon.goblin'), C: mob('mon.goblin', { hp: 2 }), D: mob('mon.goblin') }).start('A');
    // B falls to 2 + 5. The attack on C is a Total Miss, and its Graze takes the last 2 HP. Then D, again with Disadvantage.
    const t = board().say('C', 'D').dice([12, 2], [12, 1], [12, 9], [12, 3], [12, 4]).act('attack:0', 'B');
    expect(t.left).toBe(0);
    expect(['B', 'C', 'D'].map((x) => t.u(x).hp)).toEqual([0, 0, 0]);
    expect(cleaves(t)).toBe(2);
    expect(t.u('A').ap).toBe(2);
    const id = rule({ name: 'Free Blow', acts: [{ id: 'use', cost: {}, target: [{ t: 'unit', who: 'enemy', range: 'melee' }], do: [{ op: 'attack', who: 'self', at: 't0', free: true }] }] });
    const free = board({ rules: [id] }).dice([12, 1]).act(`ability:${id}#act.use`, 'C');
    expect(free.left).toBe(0);
    expect(free.u('C').hp).toBe(0);
    expect(cleaves(free)).toBe(0);
  });
  it('trait.cleave (3583): so has a Graze that follows a Dodge', () => {
    // A Hero at 0 HP rolls on the Injury table: the third die is that roll, and it may give HP back afterwards.
    const t = put(['.AB.....', '..C.....'], { A: hero(['wpn.claymore'], {}, [5, 0, 0, 0]), B: foe({ hp: 2 }), C: mob('mon.goblin') }).start('A');
    t.say('react.dodge', 'C').dice([12, 3], [20, 20, 'Dodge'], [20, 10], [12, 2], [12, 4]).act('attack:0', 'B');
    expect(t.left).toBe(0);
    expect(t.evs('ko')).toHaveLength(1);
    expect(t.u('C').hp).toBe(0);
    // The kill on C offers Cleave once more, on the Hero who is up again.
    expect(cleaves(t)).toBe(2);
  });
  it('trait.cleave (3583): a Total Miss that reduces nobody to 0 HP offers nothing', () => {
    const t = put(['.AB.....', '..C.....'], { A: hero(['wpn.claymore'], {}, [5, 0, 0, 0]), B: mob('mon.goblin'), C: mob('mon.goblin') }).start('A');
    t.dice([12, 1]).act('attack:0', 'B');
    expect(t.u('B').hp).toBe(4);
    expect(t.u('C').hp).toBe(6);
    expect(t.asked.filter((q) => /attack/i.test(q.title))).toEqual([]);
  });

  it('trait.deadly (3584): a Critical Hit adds one die of the size of the base die, and that die does not explode', () => {
    // Morningstar 1d8 and STR 2: the 8 explodes for 3, and the Deadly die shows 8 and does not explode.
    const t = duel(hero(['wpn.morningstar'], {}, [2, 0, 0, 0]), foe({ hp: 40 }));
    t.dice([8, 8], [8, 3, 'Morningstar'], [8, 8, 'Deadly']).act('attack:0', 'B');
    expect(t.left).toBe(0);
    expect(lost(t)).toBe(8 + 3 + 8 + 2);
    const plain = duel(hero(['wpn.morningstar'], {}, [2, 0, 0, 0]));
    plain.dice([8, 7]).act('attack:0', 'B');
    expect(lost(plain)).toBe(9);
  });
  it('trait.deadly (3584): the die of a Versatile weapon in two hands is the higher one, and two base dice give one Deadly die', () => {
    const t = duel(hero(['wpn.langes-messer'], {}, [3, 2, 0, 0]), foe({ hp: 60 }));
    t.dice([10, 10], [10, 2, 'Langes'], [10, 5, 'Deadly']).act('attack:0', 'B');
    expect(lost(t)).toBe(10 + 2 + 5 + 3);
    const two = duel(hero(['wpn.stiletto'], { rules: [extraDie()] }, [1, 2, 0, 0]), foe({ hp: 60 }));
    two.dice([4, 4], [4, 4], [4, 1, 'Stiletto'], [4, 2, 'Stiletto'], [4, 3, 'Deadly']).act('attack:0', 'B');
    expect(two.left).toBe(0);
    expect(lost(two)).toBe(4 + 4 + 1 + 2 + 3 + 2);
  });

  const cord = (b: One = foe()): Table => duel(hero(['wpn.weighted-cord'], {}, [1, 2, 0, 0]), b);
  it('trait.entangle (3585): a DEX Check with Disadvantage, and on a success Immobilized until the start of your next activation', () => {
    const t = cord().dice([6, 3], [20, 19, 'Entangle'], [20, 18, 'Entangle']).act('attack:0', 'B');
    expect(t.left).toBe(0);
    expect(is(t, 'immobilized')).toBe(true);
    t.end().round();
    expect(is(t, 'immobilized')).toBe(true);
    t.start('A');
    expect(is(t, 'immobilized')).toBe(false);
  });
  it('trait.entangle (3585): the lower die counts, and a failure leaves the target free', () => {
    const t = cord().dice([6, 3], [20, 19, 'Entangle'], [20, 2, 'Entangle']).act('attack:0', 'B');
    expect(t.left).toBe(0);
    expect(is(t, 'immobilized')).toBe(false);
  });
  it('trait.entangle (3585): no Check after a Dodge or a Total Miss, but one for an attack without damage', () => {
    const miss = cord().dice([6, 1]).act('attack:0', 'B');
    expect(miss.left).toBe(0);
    expect(miss.evs('check')).toHaveLength(0);
    const dodged = cord().say('react.dodge').dice([6, 3], [20, 20, 'Dodge']).act('attack:0', 'B');
    expect(dodged.left).toBe(0);
    expect(is(dodged, 'immobilized')).toBe(false);
    const net = put(['.A...B'], { A: hero(['wpn.net'], {}, [1, 2, 0, 0]), B: foe() }).start('A').dice([20, 19, 'Entangle'], [20, 18, 'Entangle']).act('attack:0:thrown', 'B');
    expect(net.left).toBe(0);
    expect(is(net, 'immobilized')).toBe(true);
    const away = put(['.A...B'], { A: hero(['wpn.net'], {}, [1, 2, 0, 0]), B: foe() }).start('A').say('react.dodge').dice([20, 20, 'Dodge']).act('attack:0:thrown', 'B');
    expect(away.left).toBe(0);
    expect(is(away, 'immobilized')).toBe(false);
  });

  it('trait.fatal (3586): the exploding dice of a d12 weapon are d20s, and they explode again', () => {
    const t = duel(hero(['wpn.war-maul'], {}, [4, 0, 0, 0]), foe({ hp: 99, ap: 0 }));
    t.dice([12, 12, 'War Maul'], [20, 20], [20, 5]).act('attack:0', 'B');
    expect(t.left).toBe(0);
    expect(lost(t)).toBe(12 + 20 + 5 + 4);
  });
  it('trait.fatal (3586): one size larger for a d8, and nothing without a Critical Hit', () => {
    const t = duel(hero(['wpn.war-pick'], {}, [2, 0, 0, 0]), foe({ hp: 99 }));
    t.dice([8, 8], [10, 10], [10, 4]).act('attack:0', 'B');
    expect(t.left).toBe(0);
    expect(lost(t)).toBe(8 + 10 + 4 + 2);
    const plain = duel(hero(['wpn.war-pick'], {}, [2, 0, 0, 0]));
    plain.dice([8, 7]).act('attack:0', 'B');
    expect(lost(plain)).toBe(9);
  });

  it('trait.finesse (3587): DEX in place of STR for damage, in melee', () => {
    const t = duel(hero(['wpn.rapier'], {}, [1, 3, 0, 0]));
    t.dice([8, 4]).act('attack:0', 'B');
    expect(lost(t)).toBe(4 + 3);
    const low = duel(hero(['wpn.dagger'], {}, [3, 1, 0, 0]));
    low.dice([4, 2]).act('attack:0', 'B');
    expect(lost(low)).toBe(2 + 1); // DEX, although STR is higher
  });

  const scimitar = (b: One = foe()): Table => duel(hero(['wpn.scimitar'], {}, [2, 3, 0, 0]), b);
  it('trait.graze (3588): a Total Miss costs the target 2 HP, whatever their AV', () => {
    const t = scimitar(foe({ av: 30 })).dice([8, 1]).act('attack:0', 'B');
    expect(lost(t)).toBe(2);
    expect(t.evs('totalmiss')).toHaveLength(1);
    const hit = scimitar().dice([8, 4]).act('attack:0', 'B');
    expect(lost(hit)).toBe(4 + 3);
  });
  it('trait.graze (3588): a Dodged attack costs 2 HP, and a parried one costs nothing', () => {
    const t = scimitar().say('react.dodge').dice([8, 5], [20, 20, 'Dodge']).act('attack:0', 'B');
    expect(lost(t)).toBe(2);
    const parry = scimitar(foe({}, [6, 0, 0, 0], ['wpn.longsword'])).say('react.parry').dice([8, 3], [10, 7, 'Parry']).act('attack:0', 'B');
    expect(parry.left).toBe(0);
    expect(lost(parry)).toBe(0);
  });
  it('trait.graze (3588): a Sweep that is a Total Miss costs each target 2 HP, and a dodging one of them as well', () => {
    const sweep = (): Table => put(['..B.....', '.A......', '..C.....'], { A: hero(['wpn.glaive'], {}, [3, 1, 0, 0]), B: foe(), C: foe() }).start('A');
    const miss = sweep().dice([10, 1], [10, 1]).act('attack:0', 'B', { opts: ['sweep'] });
    expect([lost(miss, 'B'), lost(miss, 'C')]).toEqual([2, 2]);
    const one = sweep().say('react.dodge').dice([10, 5], [10, 6], [20, 20, 'Dodge']).act('attack:0', 'B', { opts: ['sweep'] });
    expect([lost(one, 'B'), lost(one, 'C')]).toEqual([2, 5 + 3]);
    const both = sweep().say('react.dodge', 'react.dodge').dice([10, 5], [10, 6], [20, 20, 'Dodge'], [20, 20, 'Dodge']).act('attack:0', 'B', { opts: ['sweep'] });
    expect([lost(both, 'B'), lost(both, 'C')]).toEqual([2, 2]);
  });

  it('trait.heavy (3589): a Small combatant cannot equip it', () => {
    const who = (anc: string): Table => put(['.A......'], { A: hero([{ e: 'wpn.war-maul' }, { e: 'wpn.greatbow' }, { e: 'wpn.club' }], {}, [6, 6, 0, 0], { anc }) }).start('A');
    const small = who('anc.halfling');
    expect(small.u('A').sz).toBe(0);
    expect(handsNo(small.u('A'), { both: 0 })).toMatch(/Small/);
    expect(handsNo(small.u('A'), { both: 1 })).toMatch(/Small/);
    expect(handsNo(small.u('A'), { main: 2 })).toBeNull();
    expect(handsNo(who('anc.human').u('A'), { both: 0 })).toBeNull();
  });
  // Claymore 1d12, STR 5: the 12 explodes for 2, and 19 reaches B.
  const heavy = (answer: string): Table => put(['.AB.....'], { A: hero(['wpn.claymore'], {}, [5, 0, 0, 0]), B: foe({ hp: 60 }) }).start('A').say(answer).dice([12, 12], [12, 2]).act('attack:0', 'B');
  it('trait.heavy (3589): on a Critical Hit, Push 2" directly away, besides the rider of the damage type', () => {
    const t = heavy('push');
    expect(t.u('B').sq).toBe(t.sq(4, 0));
    expect(is(t, 'bleeding')).toBe(true);
    expect(is(t, 'prone')).toBe(false);
    expect(lost(t)).toBe(12 + 2 + 5);
  });
  it('trait.heavy (3589): or Prone, or neither, and not without a Critical Hit', () => {
    const prone = heavy('prone');
    expect(is(prone, 'prone')).toBe(true);
    expect(prone.u('B').sq).toBe(prone.sq(2, 0));
    const none = heavy('no');
    expect(is(none, 'prone')).toBe(false);
    expect(none.u('B').sq).toBe(none.sq(2, 0));
    const plain = duel(hero(['wpn.claymore'], {}, [5, 0, 0, 0])).dice([12, 6]).act('attack:0', 'B');
    expect(plain.asked.filter((q) => q.title.startsWith('Heavy'))).toEqual([]);
  });

  it('trait.heavy (3589): on a Critical Hit of a Sweep, a choice for each target', () => {
    // Greatscythe 1d12+1 and STR 5: both dice show 12, and the 12 explodes for 2.
    const t = put(['...CAB....'], { A: hero(['wpn.greatscythe'], {}, [5, 2, 0, 0]), B: foe({ hp: 60 }), C: foe({ hp: 60 }) }).start('A');
    t.say('push', 'prone').dice([12, 12], [12, 12], [12, 2]).act('attack:0', 'B', { opts: ['sweep'] });
    expect(t.left).toBe(0);
    expect(t.asked.filter((q) => q.title.startsWith('Heavy'))).toHaveLength(2);
    expect([lost(t, 'B'), lost(t, 'C')]).toEqual([20, 20]);
    expect([is(t, 'bleeding', 'B'), is(t, 'bleeding', 'C')]).toEqual([true, true]);
    expect([is(t, 'prone', 'B'), is(t, 'prone', 'C')]).toEqual([false, true]);
    expect([t.u('B').sq, t.u('C').sq]).toEqual([t.sq(7, 0), t.sq(3, 0)]);
  });
  it('trait.heavy (3589): a ranged weapon that has it, too', () => {
    const t = put(['.A...B'], { A: hero(['wpn.heavy-crossbow'], {}, [3, 3, 0, 0]), B: foe({ hp: 60 }) }).start('A').say('prone').dice([10, 10], [10, 2]).act('attack:0', 'B');
    expect(t.left).toBe(0);
    expect(is(t, 'prone')).toBe(true);
  });

  const pair = (a: string, b: string, ab: Abs = [2, 2, 0, 0], x: One = {}, y: One = foe({ hp: 60, ap: 0 })): Table => duel(hero([a, b], x, ab), y);
  it('trait.light (3590): two weapons, each rolled, one total chosen, for 1 AP and one attack of the chain', () => {
    const t = pair('wpn.shortsword', 'wpn.shortsword');
    expect(button(t, 'attack:0+1')).toBeTruthy();
    t.say('Shortsword: 7').dice([6, 2], [6, 5]).act('attack:0+1', 'B');
    expect(t.left).toBe(0);
    expect(lost(t)).toBe(5 + 2);
    expect(t.u('A').ap).toBe(2);
    t.dice([6, 4], [6, 3]).act('attack:0', 'B');
    expect(roll(t).dis).toContain('Multiple Attacks');
    expect(t.left).toBe(0);
  });
  it('trait.light (3590): only the damage type and the traits of the chosen weapon apply', () => {
    // Shortsword (slashing) and Stiletto (piercing, Deadly). The Stiletto's Critical Hit has its Deadly die and ignores AV.
    const st = pair('wpn.shortsword', 'wpn.stiletto', [2, 2, 0, 0], {}, foe({ hp: 60, av: 3 }));
    st.say('Stiletto:').dice([6, 3], [4, 4], [4, 2, 'Stiletto'], [4, 3, 'Deadly']).act('attack:0+1', 'B');
    expect(st.left).toBe(0);
    expect(lost(st)).toBe(4 + 2 + 3 + 2);
    expect(is(st, 'bleeding')).toBe(false);
    const ss = pair('wpn.shortsword', 'wpn.stiletto', [2, 2, 0, 0], {}, foe({ hp: 60, av: 3 }));
    ss.say('Shortsword:').dice([6, 3], [4, 4], [4, 2], [4, 3, 'Deadly']).act('attack:0+1', 'B');
    expect(lost(ss)).toBe(3 + 2 - 3);
  });
  it('trait.light (3590): only the quality and the poison of the chosen weapon apply', () => {
    const rat = (keep: string): Table => put(['.AB.....'], { A: hero([{ e: 'wpn.dagger', qual: ['qual.w.silvered'] }, 'wpn.dagger'], {}, [0, 2, 0, 0]), B: mob('mon.wererat') }).start('A').say(keep).dice([4, 3], [4, 2]).act('attack:0+1', 'B');
    // The silvered one shows 3: 3 + 2 DEX + 2. The plain one shows 2: 2 + 2, less the Wererat's 1 AV, is 3, and half of it 1: a Lycanthrope is Resistant to non-silvered weapon damage (7748).
    expect(lost(rat('Dagger: 7'))).toBe(7);
    expect(lost(rat('Dagger: 4'))).toBe(1);
    const poisoned = put(['.AB.....'], { A: hero(['wpn.shortsword', 'wpn.shortsword', 'psn.t1.basic-venom'], {}, [2, 2, 0, 0]), B: foe({ hp: 60 }) }).start('A');
    poisoned.act('item:2', { o: [0] } as never).say('Shortsword: 6').dice([6, 3], [6, 4]).act('attack:0+1', 'B');
    expect(poisoned.left).toBe(0);
    expect(lost(poisoned)).toBe(4 + 2);
    expect(poisoned.u('A').weapons[0].coat).toBeTruthy();
  });
  it('trait.light (3590): it is not an Off-Hand attack, so what adds a die to weapon attacks adds it to both', () => {
    const r = rule({ name: 'More dice', mods: [{ q: 'baseDice', v: 1, if: '!atk.offhand' }] });
    const t = pair('wpn.shortsword', 'wpn.shortsword', [2, 2, 0, 0], { rules: [r] });
    t.say('Shortsword: 9').dice([6, 2], [6, 1], [6, 3], [6, 4]).act('attack:0+1', 'B');
    expect(t.left).toBe(0);
    expect(lost(t)).toBe(9);
  });
  it('trait.light (3590): Reactions are declared before either roll, and Luck rerolls both', () => {
    const t = pair('wpn.shortsword', 'wpn.shortsword', [2, 2, 0, 0], { luck: 1 });
    t.say('Spend Luck and reroll', 'Shortsword: 7').dice([6, 2], [6, 1], [6, 4], [6, 5]).act('attack:0+1', 'B');
    expect(t.left).toBe(0);
    expect(lost(t)).toBe(5 + 2);
    expect(t.u('A').luck).toBe(0);
    const d = pair('wpn.shortsword', 'wpn.shortsword', [2, 2, 0, 0], {}, foe({ hp: 60 })).say('react.dodge', 'Shortsword: 7').dice([6, 2], [6, 5], [20, 20, 'Dodge']).act('attack:0+1', 'B');
    expect(d.left).toBe(0);
    expect(lost(d)).toBe(0);
  });
  it('trait.light (3590): a Reaction that the chosen weapon does not allow fails, and stays paid for', () => {
    // A Parry is legal against the Dagger (piercing), not against the Ember Dagger (fire). Ember 3 + 1 + 2, Dagger 2 + 2.
    const go = (keep: string, ...parry: [number, number, string][]): Table => pair('itm.ember-dagger', 'wpn.dagger', [0, 2, 0, 0], {}, foe({}, [6, 0, 0, 0], ['wpn.longsword'])).say('react.parry', keep).dice([4, 3], [4, 2], ...parry).act('attack:0+1', 'B');
    const fire = go('Ember Dagger: 6');
    expect(fire.left).toBe(0);
    expect(lost(fire)).toBe(6);
    expect(fire.u('B').ap).toBe(2);
    const steel = go('Dagger: 4', [10, 9, 'Parry']);
    expect(steel.left).toBe(0);
    expect(lost(steel)).toBe(0);
  });
  it('trait.light (3590): two ranged Light weapons attack together too, and one weapon that is not Light does not', () => {
    const t = put(['.A...B'], { A: hero(['wpn.hand-crossbow', 'wpn.hand-crossbow'], {}, [0, 3, 0, 0]), B: foe() }).start('A');
    expect(button(t, 'attack:0+1')).toBeDefined();
    t.say('Hand Crossbow: 5').dice([6, 3], [6, 2]).act('attack:0+1', 'B');
    expect(lost(t)).toBe(2 + 3);
    const axes = put(['.A...B'], { A: hero(['wpn.handaxe', 'wpn.handaxe'], {}, [2, 0, 0, 0]), B: foe() }).start('A');
    expect(button(axes, 'attack:0+1:thrown')).toBeDefined();
    const no = pair('wpn.shortsword', 'wpn.mace');
    expect(button(no, 'attack:0+1')).toBeUndefined();
  });

  it('trait.parrying (3591): every weapon with it may Parry, and no other melee weapon may', () => {
    for (const r of melee().filter((x) => x.id !== 'wpn.unarmed-combat')) {
      const t = duel(hero(['wpn.club']), foe({}, [6, 6, 0, 0], [r.id])).dice([4, 2], [20, 1], [20, 1]).act('attack:0', 'B');
      expect([r.id, asked(t, 'react.parry')]).toEqual([r.id, r.traits.includes('parrying')]);
    }
  });
  it('trait.parrying (3591): the Parry rolls the die of that weapon', () => {
    const t = duel(hero(['wpn.mace']), foe({}, [2, 0, 0, 0], ['wpn.shortsword'])).say('react.parry').dice([6, 3], [6, 4, 'Parry']).act('attack:0', 'B');
    expect(t.left).toBe(0);
    expect(lost(t)).toBe(0); // 4 + 2 meets the 6 that is coming
  });

  it('trait.ranged (3592): no melee attack, DEX to the damage, and the printed range', () => {
    const t = duel(hero(['wpn.shortbow'], {}, [3, 2, 0, 0]));
    expect(actions(t).filter((a) => a.id.startsWith('attack') || a.id.startsWith('nat')).map((a) => a.id)).toEqual(['attack:0']);
    expect(attackNo(t.s, t.u('A'), { w: 0, how: 'melee', t: [t.id('B')] })).toMatch(/melee/);
    const far = (x: number): Table => put([`A${'.'.repeat(x - 1)}B`], { A: hero(['wpn.shortbow'], {}, [3, 2, 0, 0]), B: foe() }).start('A');
    expect(far(12).no('attack:0', 'B')).toBeNull();
    expect(far(13).no('attack:0', 'B')).toBeTruthy();
    const hit = far(5).dice([6, 3]).act('attack:0', 'B');
    expect(lost(hit)).toBe(3 + 2);
  });

  it('trait.reach (3593): 2 squares, diagonals too, and not 3', () => {
    const at = (w: string, x: number, y: number): string | null => {
      const g = ['........', '........', '........', '........', '........'].map((r) => [...r]);
      g[0][1] = 'A'; g[y][1 + x] = 'B';
      return put(g.map((r) => r.join('')), { A: hero([w], {}, [6, 6, 0, 0]), B: foe() }).start('A').no('attack:0', 'B');
    };
    for (const [x, y] of [[1, 0], [2, 0], [2, 2], [2, 1]]) expect(at('wpn.pike', x, y)).toBeNull();
    expect(at('wpn.pike', 3, 0)).toBeTruthy();
    expect(at('wpn.pike', 3, 3)).toBeTruthy();
    expect(at('wpn.longsword', 2, 0)).toBeTruthy();
    expect(at('wpn.longsword', 1, 1)).toBeNull();
  });
  it('trait.reach (3593): it does not change Engagement', () => {
    const t = put(['.A.B....'], { A: hero(['wpn.pike'], {}, [4, 0, 0, 0]), B: foe() }).start('A');
    expect(t.no('attack:0', 'B')).toBeNull();
    expect(engaged(t.s, t.u('A'))).toBe(false);
    expect(engaged(t.s, t.u('B'))).toBe(false);
  });
  it('trait.reach (3593): a Monster attack with Reach', () => {
    const at = (x: number): string | null => { const t = put([`A${'.'.repeat(x - 1)}S`], { A: hero([]), S: mob('mon.undead-sentinel') }); return attackNo(t.s, t.u('S'), { w: -1, nat: 'mon.undead-sentinel.tower-halberd', how: 'melee', t: [t.id('A')] }); };
    expect(at(2)).toBeNull();
    expect(at(3)).toBeTruthy();
  });

  it('trait.reload (3594): after an attack it cannot attack until the Reload action, for 1 AP', () => {
    const t = put(['.A...B'], { A: hero(['wpn.light-crossbow'], {}, [2, 2, 0, 0]), B: foe() }).start('A');
    expect(button(t, 'reload:0')).toBeUndefined();
    t.dice([8, 3]).act('attack:0', 'B');
    expect(t.no('attack:0', 'B')).toMatch(/reload/i);
    t.end().round().start('A');
    expect(t.no('attack:0', 'B')).toMatch(/reload/i);
    t.act('reload:0');
    expect(t.u('A').ap).toBe(2);
    expect(t.no('attack:0', 'B')).toBeNull();
    t.dice([8, 3]).act('attack:0', 'B');
    expect(lost(t)).toBe(5 + 5);
  });

  const field = (a: One, b: One = foe(), c: One = foe()): Table => put(['..B.....', '.A......', '..C.....'], { A: a, B: b, C: c }).start('A');
  const falchion = (x: One = {}): One => hero(['wpn.great-falchion'], x, [3, 0, 0, 0]);
  it('trait.sweep (3595): one base die with Disadvantage for every enemy within reach, each with their own AV, STR once', () => {
    const t = field(falchion({ rules: [extraDie()] }), foe({ av: 2 }), foe()).dice([10, 9], [10, 6]).act('attack:0', 'B', { opts: ['sweep'] });
    expect(t.left).toBe(0);
    expect(roll(t).dis).toContain('Sweep');
    expect([lost(t, 'B'), lost(t, 'C')]).toEqual([6 + 3 - 2, 6 + 3]);
    expect(t.u('A').ap).toBe(2);
  });
  it('trait.sweep (3595): each target may defend as though targeted alone', () => {
    const t = field(falchion(), foe({}, [6, 0, 0, 0], ['wpn.longsword']), foe()).say('react.parry', 'react.dodge').dice([10, 6], [10, 7], [10, 5, 'Parry'], [20, 20, 'Dodge']).act('attack:0', 'B', { opts: ['sweep'] });
    expect(t.left).toBe(0);
    expect([lost(t, 'B'), lost(t, 'C')]).toEqual([0, 2]); // C dodged, and the Falchion grazes
  });
  it('trait.sweep (3595): a Sweep counts as one attack of the chain, and it is a choice', () => {
    const t = field(falchion(), foe({ hp: 40 }), foe({ hp: 40 })).dice([10, 5], [10, 6]).act('attack:0', 'B', { opts: ['sweep'] });
    t.dice([10, 5], [10, 6]).act('attack:0', 'B');
    expect(roll(t).dis).toEqual(['Multiple Attacks']);
    expect(lost(t, 'C')).toBe(8);
    const one = field(falchion(), foe(), foe()).dice([10, 5]).act('attack:0', 'B');
    expect([lost(one, 'B'), lost(one, 'C')]).toEqual([8, 0]);
  });
  it('trait.sweep (3595): only enemies, only within the melee distance, and only in melee', () => {
    const t = put(['..B.....', '.A.C....', '..F.....'], { A: falchion(), B: foe(), C: foe(), F: hero([], { side: 0 }) }).start('A');
    t.dice([10, 5], [10, 6]).act('attack:0', 'B', { opts: ['sweep'] });
    expect([lost(t, 'B'), lost(t, 'C'), lost(t, 'F')]).toEqual([8, 0, 0]);
    const reach = put(['..B.....', '.A.C....'], { A: hero(['wpn.glaive'], {}, [3, 1, 0, 0]), B: foe(), C: foe() }).start('A').dice([10, 5], [10, 6]).act('attack:0', 'B', { opts: ['sweep'] });
    expect([lost(reach, 'B'), lost(reach, 'C')]).toEqual([8, 8]);
    const bow = field(hero(['wpn.shortbow'], {}, [0, 2, 0, 0]));
    expect(button(bow, 'attack:0')!.opts ?? []).toEqual([]);
    expect(button(field(hero(['wpn.longsword'])), 'attack:0')!.opts?.map((o) => o.id) ?? []).not.toContain('sweep');
  });

  const axe = (x: number, n = 1): Table => put([`A${'.'.repeat(x - 1)}B`], { A: hero([{ e: 'wpn.handaxe', q: n }], {}, [2, 0, 0, 0]), B: foe() }).start('A');
  it('trait.thrown (3596): a ranged attack out to 6", once in each activation', () => {
    expect(axe(6).no('attack:0:thrown', 'B')).toBeNull();
    expect(axe(7).no('attack:0:thrown', 'B')).toBeTruthy();
    const t = axe(4).dice([6, 3]).act('attack:0:thrown', 'B');
    expect(lost(t)).toBe(3 + 2);
    expect(t.no('attack:0:thrown', 'B')).toMatch(/thrown/);
    t.end().round().start('A');
    expect(t.no('attack:0:thrown', 'B')).toBeNull();
  });
  it('trait.thrown (3596): it can be lost on a Total Miss', () => {
    const t = axe(4).dice([6, 1]).act('attack:0:thrown', 'B');
    expect(t.evs('item').map((e) => (e as unknown as { k: string }).k)).toContain('lost');
    expect(t.u('A').weapons).toEqual([]);
  });

  it('trait.trip (3597): every weapon with it may Trip, and no other', () => {
    for (const r of all().filter((x) => x.id !== 'wpn.unarmed-combat')) {
      const t = duel(hero([{ e: r.id, q: r.qty ?? 1 }], {}, [6, 6, 0, 0]));
      expect([r.id, !!button(t, 'trip:0')]).toEqual([r.id, r.traits.includes('trip')]);
    }
  });
  it('trait.trip (3597): the Trip action with the weapon: a Check with Disadvantage, and Prone on a success', () => {
    const t = duel(hero(['wpn.billhook'], {}, [1, 2, 0, 0]));
    t.dice([20, 18, 'Trip'], [20, 17, 'Trip']).act('trip:0', 'B');
    expect(t.left).toBe(0);
    expect(is(t, 'prone')).toBe(true);
    expect(t.u('A').ap).toBe(2);
  });

  it('trait.versatile (3598): the higher die in two hands, the lower in one', () => {
    const both = duel(hero(['wpn.longsword'], {}, [3, 0, 0, 0])).dice([10, 9]).act('attack:0', 'B');
    expect(lost(both)).toBe(12);
    const shield = duel(hero(['wpn.longsword', 'shd.buckler'], {}, [3, 3, 0, 0]));
    expect(button(shield, 'attack:0')!.opts?.map((o) => o.id) ?? []).not.toContain('two');
    shield.dice([8, 7]).act('attack:0', 'B');
    expect(lost(shield)).toBe(10);
  });
  it('trait.versatile (3598): held in one hand, with the other empty, it may be used in both for one attack, and is no two-handed weapon for that', () => {
    const r = rule({ name: 'Two-handers only', mods: [{ q: 'dmg', v: 5, if: 'atk.twoHanded' }] });
    const t = put(['.AB.....'], { A: hero([{ e: 'wpn.longsword' }], { rules: [r] }, [3, 0, 0, 0]), B: foe({ hp: 40 }) }).set((s) => { s.units[0].items[0].slot = 'main'; s.units[0].weapons[0].hands = 1; }).start('A');
    t.dice([8, 7]).act('attack:0', 'B');
    expect(lost(t)).toBe(10);
    t.dice([10, 9], [10, 8]).act('attack:0', 'B', { opts: ['two'] });
    expect(t.left).toBe(0);
    expect(lost(t)).toBe(10 + 11);
  });
});

/* ----------------------------------------------------------- thrown weapons */

describe('the rules of thrown weapons', () => {
  const at = (items: Item[], ab: Abs, x = 4, b: One = foe({ hp: 60 }), y: One = {}): Table => put([`A${'.'.repeat(x - 1)}B`], { A: hero(items, y, ab), B: b }).start('A');
  const knives: Item = { e: 'wpn.throwing-knives', q: 3 };
  it('rule.7-7.thrown-weapons (3604): the higher of STR and DEX, and DEX alone with Finesse', () => {
    const str = at(['wpn.javelin'], [3, 1, 0, 0]).dice([6, 3]).act('attack:0:thrown', 'B');
    expect(lost(str)).toBe(6);
    const dex = at(['wpn.javelin'], [1, 3, 0, 0]).dice([6, 3]).act('attack:0:thrown', 'B');
    expect(lost(dex)).toBe(6);
    // The Ember Dagger has Thrown and Finesse: 1d4+1 and DEX 1, although STR is 3.
    const fin = at(['itm.ember-dagger'], [3, 1, 0, 0]).dice([4, 2]).act('attack:0:thrown', 'B');
    expect(lost(fin)).toBe(2 + 1 + 1);
    expect(at(['wpn.javelin'], [1, 1, 0, 0], 7).no('attack:0:thrown', 'B')).toBeTruthy();
  });
  it('rule.7-7.thrown-weapons (3604): a thrown weapon is not used again before the next activation, and keeps its Hands', () => {
    const t = at(['wpn.trident'], [3, 2, 0, 0], 1).dice([10, 3]).act('attack:0:thrown', 'B');
    expect(t.no('attack:0', 'B')).toMatch(/thrown/);
    expect(t.no('trip:0', 'B')).toBeTruthy();
    expect(t.u('A').weapons).toHaveLength(1);
    expect(button(t, 'nat:wpn.unarmed-combat')).toBeUndefined();
    t.end().round().start('A');
    expect(t.no('attack:0', 'B')).toBeNull();
  });
  it('rule.7-7.thrown-weapons (3604): a quantity holds that many weapons, each thrown once', () => {
    // A fourth AP, so that a fourth throw is refused for want of a knife and not of AP.
    const t = at([knives], [0, 2, 0, 0]).set((s) => { s.units[0].ap = 4; });
    t.dice([4, 2]).act('attack:0:thrown', 'B');
    t.dice([4, 2]).act('attack:0:thrown', 'B'); // Agile
    t.dice([4, 3], [4, 2]).act('attack:0:thrown', 'B');
    expect(t.left).toBe(0);
    expect(t.u('A').ap).toBe(1);
    expect(t.no('attack:0:thrown', 'B')).toMatch(/thrown/);
    expect(t.no('attack:0', 'B')).toBeTruthy();
    t.end().round().start('A');
    expect(t.no('attack:0:thrown', 'B')).toBeNull();
  });
  it('rule.7-7.thrown-weapons (3604): a Total Miss loses that one weapon for good', () => {
    const t = at([knives], [0, 2, 0, 0]).dice([4, 1]).act('attack:0:thrown', 'B');
    expect(t.u('A').items[0].q).toBe(2);
    expect(lost(t)).toBe(0);
    t.end().round().start('A');
    expect(t.u('A').items[0].q).toBe(2);
    expect(t.u('A').weapons[0].qty).toBe(2);
    t.dice([4, 3]).act('attack:0:thrown', 'B');
    t.dice([4, 3]).act('attack:0:thrown', 'B'); // Agile
    expect(t.no('attack:0:thrown', 'B')).toMatch(/thrown/);
    // With Disadvantage only the retained die counts: 4 and 1 keep the 1.
    t.end().round().start('A').dice([4, 3]).act('attack:0:thrown', 'B');
    t.dice([4, 3]).act('attack:0:thrown', 'B');
    expect(t.u('A').items[0].q).toBe(2);
    const dis = at([knives], [0, 2, 0, 0], 4, foe({ hp: 60 }), { rules: [rule({ name: 'Unsteady', mods: [{ q: 'dmgDis' }] })] }).dice([4, 4], [4, 1]).act('attack:0:thrown', 'B');
    expect(dis.u('A').items[0].q).toBe(2);
  });
  it('rule.7-7.thrown-weapons (3604): a weapon that rolls a Check is lost on a Critical Failure, not on a failure', () => {
    for (const [e, ab] of [['wpn.net', [1, 2, 0, 0]], ['wpn.lasso', [1, 4, 0, 0]]] as [string, Abs][]) {
      const fail = at([e], ab).dice([20, 19], [20, 2]).act('attack:0:thrown', 'B');
      expect(fail.left).toBe(0);
      expect(fail.u('A').weapons).toHaveLength(1);
      const fumble = at([e], ab).dice([20, 19], [20, 1]).act('attack:0:thrown', 'B');
      expect(fumble.u('A').weapons).toEqual([]);
      expect(fumble.u('A').items.reduce((n, x) => n + x.q, 0)).toBe(0);
      expect(lost(fumble)).toBe(0);
    }
  });
  it('rule.7-7.thrown-weapons (3604): of Handaxes carried as one entry only the held one is lost, and another can be drawn', () => {
    const t = at([{ e: 'wpn.handaxe', q: 2 }], [2, 0, 0, 0]).dice([6, 1]).act('attack:0:thrown', 'B');
    expect(t.u('A').weapons).toEqual([]);
    expect(t.u('A').items.map((x) => x.q)).toEqual([1]);
    // 3607: the one that was not thrown may be thrown in the same activation.
    t.decide({ n: t.s.ask!.n, act: { k: 'gear', main: 0 } as never });
    t.dice([6, 5], [6, 4]).act('attack:0:thrown', 'B');
    expect(t.left).toBe(0);
    expect(lost(t)).toBe(4 + 2);
  });
  it('rule.7-7.thrown-weapons (3604): of two Light thrown weapons each is lost by its own dice, whichever counts', () => {
    const t = at([{ e: 'wpn.handaxe' }, { e: 'wpn.handaxe' }], [2, 0, 0, 0]).say('Handaxe: 6').dice([6, 1], [6, 4]).act('attack:0+1:thrown', 'B');
    expect(t.left).toBe(0);
    expect(lost(t)).toBe(6);
    expect(t.u('A').weapons).toHaveLength(1);
    expect(t.no('attack:0:thrown', 'B')).toMatch(/thrown/); // the one that is left was thrown as well
  });
  it('rule.7-7.thrown-weapons (3604): a weapon that returns is at hand at once, but is not thrown again in this activation', () => {
    const r = rule({ name: 'Returning', mods: [{ q: 'custom', if: "e('k') == 'returns'" }] });
    const t = at(['wpn.spear'], [1, 1, 0, 0], 2, foe({ hp: 60 }), { rules: [r] }).dice([8, 3]).act('attack:0:thrown', 'B');
    expect(t.no('attack:0:thrown', 'B')).toMatch(/once/);
    expect(t.no('attack:0', 'B')).toBeNull();
  });
  it('rule.7-7.thrown-weapons (3604): Hirelings, Summons, and Monsters lose none', () => {
    for (const kind of ['hireling', 'summon', 'monster'] as const) {
      const t = put(['A...B'], { A: hero(['wpn.handaxe'], {}, [2, 0, 0, 0]), B: foe() }).start('A').set((s) => { s.units[0].kind = kind; });
      t.dice([6, 1]).act('attack:0:thrown', 'B');
      expect([kind, t.u('A').weapons.length]).toEqual([kind, 1]);
    }
  });
});

/* ---------------------------------------------------------------- materials */

describe('materials', () => {
  const sword = (quality: string, b: One): Table => duel(hero([{ e: 'wpn.longsword', qual: [quality] }]), b);
  /** 1d10 shows 5, and STR 3. */
  const strike = (t: Table): Table => t.dice([10, 5, 'Longsword']).act('attack:0', 'B');

  it('mat.adamantine (3620): attacks ignore up to 2 AV, and no more than there is', () => {
    expect(lost(strike(sword('qual.w.adamantine', foe({ av: 3 }))))).toBe(8 - 1);
    expect(lost(strike(sword('qual.w.adamantine', foe({ av: 1 }))))).toBe(8);
    expect(lost(strike(duel(hero(['wpn.longsword']), foe({ av: 3 }))))).toBe(5);
  });
  it('mat.adamantine (3620): only the attacks with this weapon, in a pair or a Sweep too', () => {
    const t = duel(hero([{ e: 'wpn.shortsword', qual: ['qual.w.adamantine'] }, 'wpn.shortsword']), foe({ av: 3, hp: 40 }));
    t.dice([6, 4]).act('attack:1', 'B');
    expect(lost(t)).toBe(7 - 3);
    const sweep = put(['..B.....', '.A......', '..C.....'], { A: hero([{ e: 'wpn.great-falchion', qual: ['qual.w.adamantine'] }]), B: foe({ av: 3 }), C: foe({ av: 1 }) }).start('A').dice([10, 6], [10, 7]).act('attack:0', 'B', { opts: ['sweep'] });
    expect([lost(sweep, 'B'), lost(sweep, 'C')]).toEqual([9 - 1, 9]);
  });

  it('mat.cold-iron (3621): against a Fey, ignore up to 2 AV and deal 2 more of the primary type', () => {
    const t = strike(sword('qual.w.cold-iron', mob('mon.dryad-grovewarden', { av: 3 })));
    expect(lost(t)).toBe(5 + 3 + 2 - 1);
    expect(roll(t).flat.every((x) => x.type === 'slashing')).toBe(true);
    const wolf = strike(sword('qual.w.cold-iron', mob('mon.dire-wolf', { av: 3 })));
    expect(lost(wolf)).toBe(5 + 3 - 3);
  });
  it('mat.cold-iron (3621): the 2 damage are for each Fey alone, also on a shared roll; the AV is ignored for each Fey', () => {
    const sweep = (c: One): Table => put(['..B.....', '.A......', '..C.....'], { A: hero([{ e: 'wpn.great-falchion', qual: ['qual.w.cold-iron'] }]), B: mob('mon.dryad-grovewarden', { av: 3 }), C: c }).start('A').dice([10, 6], [10, 7]).act('attack:0', 'B', { opts: ['sweep'] });
    const fey = sweep(mob('mon.satyr-reveler', { av: 0 }));
    expect([lost(fey, 'B'), lost(fey, 'C')]).toEqual([6 + 3 + 2 - 1, 6 + 3 + 2]);
    const mixed = sweep(mob('mon.dire-wolf', { av: 3 }));
    // RC532 768: "Add a flat bonus or penalty only to the damage of the targets it applies to."
    expect([lost(mixed, 'B'), lost(mixed, 'C')]).toEqual([6 + 3 + 2 - 1, 6 + 3 - 3]);
  });

  it('mat.silvered (3626): against a Lycanthrope, ignore up to 2 AV and deal 2 more of the primary type', () => {
    expect(lost(strike(sword('qual.w.silvered', mob('mon.wererat', { av: 3 }))))).toBe(5 + 3 + 2 - 1);
    expect(lost(strike(sword('qual.w.silvered', mob('mon.dryad-grovewarden', { av: 3 }))))).toBe(5 + 3 - 3);
  });

  it('mat.sacred (3623): against a Fiend, 1d4 more holy damage, which does not explode', () => {
    const t = sword('qual.w.sacred', mob('mon.imp', { av: 0, hp: 40 })).dice([10, 5, 'Longsword'], [4, 4, 'Longsword']).act('attack:0', 'B');
    expect(t.left).toBe(0);
    expect(lost(t)).toBe(5 + 3 + 4);
    expect(roll(t).dice.at(-1)!.type).toBe('holy');
    const other = strike(sword('qual.w.sacred', mob('mon.dire-wolf', { av: 0 })));
    expect(lost(other)).toBe(8);
  });

  const master = (b: One = foe({ hp: 60 })): Table => duel(hero([{ e: 'wpn.longsword', qual: ['qual.w.masterwork'] }]), b);
  it('mat.masterwork (3624): a base die that shows 1 is rolled again before Total Miss is judged, once per round', () => {
    const t = master().dice([10, 1], [10, 6, 'Masterwork']).act('attack:0', 'B');
    expect(t.left).toBe(0);
    expect(roll(t).tm).toBe(false);
    expect(lost(t)).toBe(9);
    t.dice([10, 1], [10, 1]).act('attack:0', 'B');
    expect(t.left).toBe(0);
    expect(roll(t).tm).toBe(true);
    t.end().round().start('A').dice([10, 1], [10, 2, 'Masterwork']).act('attack:0', 'B');
    expect(lost(t)).toBe(9 + 5);
  });
  it('mat.masterwork (3624): the new result counts for a Critical Hit, and a new 1 stays', () => {
    const crit = master().dice([10, 1], [10, 10, 'Masterwork'], [10, 2]).act('attack:0', 'B');
    expect(roll(crit).crit).toBe(true);
    expect(lost(crit)).toBe(10 + 2 + 3);
    const still = master().dice([10, 1], [10, 1, 'Masterwork']).act('attack:0', 'B');
    expect(still.left).toBe(0);
    expect(roll(still).tm).toBe(true);
  });
  it('mat.masterwork (3624): a Check that the weapon calls for, as Trip and Entangle', () => {
    const t = duel(hero([{ e: 'wpn.billhook', qual: ['qual.w.masterwork'] }], {}, [1, 2, 0, 0]));
    t.dice([20, 1, 'Trip'], [20, 19, 'Trip'], [20, 18, 'Masterwork']).act('trip:0', 'B');
    expect(t.left).toBe(0);
    expect(is(t, 'prone')).toBe(true);
    const e = duel(hero([{ e: 'wpn.weighted-cord', qual: ['qual.w.masterwork'] }], {}, [1, 2, 0, 0]));
    e.dice([6, 3], [20, 19, 'Entangle'], [20, 1, 'Entangle'], [20, 18, 'Masterwork']).act('attack:0', 'B');
    expect(e.left).toBe(0);
    expect(is(e, 'immobilized')).toBe(true);
  });
  it('mat.masterwork (3624): one reroll in a round for the item, whether damage or Check, and each item has its own', () => {
    const t = duel(hero([{ e: 'wpn.billhook', qual: ['qual.w.masterwork'] }], {}, [1, 2, 0, 0]));
    t.dice([6, 1], [6, 4, 'Masterwork']).act('attack:0', 'B');
    t.dice([20, 1, 'Trip'], [20, 1, 'Trip']).act('trip:0', 'B');
    expect(t.left).toBe(0);
    expect(is(t, 'prone')).toBe(false);
    const two = duel(hero([{ e: 'wpn.shortsword', qual: ['qual.w.masterwork'] }, { e: 'wpn.dagger', qual: ['qual.w.masterwork'] }], {}, [2, 2, 0, 0]), foe({ hp: 60 }));
    two.dice([6, 1], [6, 3, 'Masterwork']).act('attack:0', 'B');
    two.dice([4, 3], [4, 1], [4, 2, 'Masterwork']).act('attack:1', 'B');
    expect(two.left).toBe(0);
    expect(lost(two)).toBe(3 + 2 + 2 + 2);
  });
  it('mat.masterwork (3624): the Parry die of the weapon', () => {
    const t = duel(hero(['wpn.mace']), foe({}, [2, 0, 0, 0], [{ e: 'wpn.shortsword', qual: ['qual.w.masterwork'] }]));
    t.say('react.parry').dice([6, 3], [6, 1, 'Parry'], [6, 4, 'Masterwork']).act('attack:0', 'B');
    expect(t.left).toBe(0);
    expect(lost(t)).toBe(0);
  });

  const holder = (items: Item[], ab: Abs): Table => put(['.A......'], { A: hero(items, {}, ab) }).start('A');
  const q = (e: string, k: string): Item => ({ e, qual: [`qual.w.${k}`] });
  it('mat.elven (3622): DEX Req 1 less, gone below 1, and STR Req as before', () => {
    const rapier = (dex: number, quality: string): string | null => handsNo(holder([q('wpn.rapier', quality)], [0, dex, 0, 0]).u('A'), { main: 0 });
    expect(rapier(2, 'elven')).toBeNull();
    expect(rapier(1, 'elven')).toMatch(/DEX 2/);
    expect(rapier(2, 'masterwork')).toMatch(/DEX 3/);
    expect(handsNo(holder([q('wpn.javelin', 'elven')], [1, 0, 0, 0]).u('A'), { main: 0 })).toBeNull();
    expect(handsNo(holder([q('wpn.javelin', 'elven')], [0, 0, 0, 0]).u('A'), { main: 0 })).toMatch(/STR 1/);
  });
  it('mat.elven (3622): the Elven Bow (4739) has it by its Traits, so it needs DEX 2, where a Longbow needs DEX 3', () => {
    const bow = (e: string, ab: Abs): string | null => handsNo(holder([e], ab).u('A'), { both: 0 });
    expect(bow('itm.elven-bow', [2, 2, 0, 0])).toBeNull();
    expect(bow('itm.elven-bow', [2, 1, 0, 0])).toMatch(/DEX 2/);
    expect(bow('itm.elven-bow', [1, 2, 0, 0])).toMatch(/STR 2/);
    expect(bow('wpn.longbow', [2, 2, 0, 0])).toMatch(/DEX 3/);
  });
  it('mat.elven (3622): it is not metal where metal keeps a Power from being cast (8.2)', () => {
    const t = holder([q('wpn.longsword', 'elven')], [3, 0, 0, 0]);
    expect(gear(t.s, t.u('A')).castAny).toBe(false);
    const plain = holder(['wpn.longsword'], [3, 0, 0, 0]);
    expect(gear(plain.s, plain.u('A')).castAny).toBe(true);
  });
  it('mat.palesteel (3625): STR Req 1 less, gone below 1, and DEX Req as before', () => {
    const maul = (str: number): string | null => handsNo(holder([q('wpn.war-maul', 'palesteel')], [str, 0, 0, 0]).u('A'), { both: 0 });
    expect(maul(3)).toBeNull();
    expect(maul(2)).toMatch(/STR 3/);
    expect(handsNo(holder([q('wpn.mace', 'palesteel')], [0, 0, 0, 0]).u('A'), { main: 0 })).toBeNull();
    expect(handsNo(holder([q('wpn.estoc', 'palesteel')], [2, 1, 0, 0]).u('A'), { main: 0 })).toMatch(/DEX 2/);
  });
});

/* ----------------------------------------------------- the rules of the tables */

describe('unarmed combat and throwing knives', () => {
  const UNARMED = 'nat:wpn.unarmed-combat';
  it('rule.7-8 (3630): Unarmed Combat only while both hands are free', () => {
    expect(button(duel(hero([])), UNARMED)).toBeTruthy();
    for (const held of ['wpn.club', 'shd.buckler']) expect([held, !!button(duel(hero([held], {}, [3, 3, 0, 0])), UNARMED)]).toEqual([held, false]);
    const torch = put(['.AB.....'], { A: hero(['gear.torch']), B: foe() }).set((s) => { s.units[0].items[0].slot = 'main'; }).start('A');
    expect(button(torch, UNARMED)).toBeUndefined();
    const stowed = put(['.AB.....'], { A: hero(['wpn.club']), B: foe() }).set((s) => { delete s.units[0].items[0].slot; s.units[0].weapons = []; }).start('A');
    expect(button(stowed, UNARMED)).toBeTruthy();
  });
  it('rule.7-8 (3630): it is a profile and no item, and it rolls no dice', () => {
    const t = duel(hero([], {}, [3, 0, 0, 0]), foe({ av: 1 }));
    expect(t.u('A').items).toEqual([]);
    expect(t.u('A').weapons).toEqual([]);
    t.dice().act(UNARMED, 'B');
    expect(lost(t)).toBe(1 + 3 - 1);
    expect(roll(t).crit || roll(t).tm).toBe(false);
  });
  it('rule.7-8 (3630): there is nothing to enhance: no coating goes on bare hands', () => {
    const t = duel(hero(['psn.t1.basic-venom']));
    expect(t.no('item:0', { o: [0] } as never)).toBeTruthy();
    expect(t.u('A').items.filter((i) => i.e === 'wpn.unarmed-combat')).toEqual([]);
  });
  it('rule.7-8 (3630): the abbreviations of the damage types', () => {
    expect(Object.fromEntries(ABBREVIATIONS)).toEqual({ Ac: 'acid', B: 'blunt', P: 'piercing', S: 'slashing', F: 'fire', I: 'ice', L: 'lightning', N: 'necrotic', H: 'holy', Ar: 'arcane', Po: 'poison', Ps: 'psychic' });
  });

  const knives = (x: One = {}, b: One = foe({ hp: 60 }), at = 4): Table => put([`A${'.'.repeat(at - 1)}B`], { A: hero([{ e: 'wpn.throwing-knives', q: 3 }], x, [0, 2, 0, 0]), B: b }).start('A');
  it('rule.7-9.throwing-knives (3684): exactly 1 base damage die, whatever would add more', () => {
    const t = knives({ rules: [extraDie()], lvl: 10 }).dice([4, 3]).act('attack:0:thrown', 'B');
    expect(t.left).toBe(0);
    expect(lost(t)).toBe(5);
    const stab = knives({ rules: [extraDie()] }, foe({ hp: 60, cond: { sleeping: true } }), 1).dice([4, 3], [4, 2]).act('attack:0', 'B');
    expect(stab.left).toBe(0);
    // Two d4 for Advantage against a Sleeping target, and one base die kept.
    expect(roll(stab).dice.filter((d) => d.k === 'base' && (d as unknown as { kept: boolean }).kept)).toHaveLength(1);
  });
  it('rule.7-9.throwing-knives (3684): three knives in a set, and otherwise as any thrown weapon', () => {
    const r = ranged().find((x) => x.id === 'wpn.throwing-knives')!;
    expect(r.qty).toBe(3);
    const t = knives();
    expect(t.u('A').weapons[0].qty).toBe(3);
    expect(t.no('attack:0:thrown', 'B')).toBeNull();
    expect(knives({}, foe(), 10).no('attack:0:thrown', 'B')).toBeNull();
    expect(knives({}, foe(), 11).no('attack:0:thrown', 'B')).toBeTruthy();
  });
});
