// The 24 ready-made Heroes of Basic Mode (16677 and after): what the engine works out from ancestry, background, class, talents, and
// equipment equals what the book prints for each of them.
import { describe, expect, it } from 'vitest';
import { D } from '../../src/engine/data.ts';
import { avPlan } from '../../src/engine/hp.ts';
import { ability, best, entries, maxHp, maxLuck, maxNrg, hasCond, mods } from '../../src/engine/query.ts';
import { addCond } from '../../src/engine/unit.ts';
import { abilityMod, gear, profile, speed } from '../../src/engine/unit.ts';
import type { Unit } from '../../src/engine/types.ts';
import { printed } from '../../src/setup/heroes.ts';
import { ready, table, type Table, type Who } from '../kit.ts';
import { castCost } from '../../src/engine/cast.ts';
import { actions, grips } from '../../src/engine/legal.ts';

const db = await ready();
interface Printed { id: string; name: string; lines: [number, number]; hp: number; spd: number; sz: number; nrg: number; ab: number[]; ap: number; luck: number; ad: string; senses: string; rules: { e: string }[]; items: { e: string; q: number; line: number; name: string; dmg?: { dice: [number, number][]; flat: number; add: string[]; type: string }[]; traits?: { t: string }[]; dexPen?: number; maxSpeed?: number }[] }
const HEROES = (db.raw as unknown as { heroes: Printed[] }).heroes.filter((h) => h.id.startsWith('hero.basic.'));
/** Alone on open ground, with the first weapon and the shield in hand. */
const alone = (id: string): [Table, Unit] => { const t = table({ rows: ['A'], who: { A: { hero: id } } }); return [t, t.u('A')]; };
const dice = (l: readonly { d: number }[]): string => l.map((x) => `d${x.d}`).join(' + ') || 'None';

describe('the ready-made Heroes compute to their printed statistics', () => {
  it('there are 24 of them', () => expect(HEROES).toHaveLength(24));
  for (const h of HEROES) {
    it(`${h.id} (${h.lines[0]}): HP, NRG, Luck, AP, Speed, Size, and ability scores`, () => {
      const [t, u] = alone(h.id);
      expect({ hp: maxHp(t.s, u), nrg: maxNrg(t.s, u), luck: maxLuck(t.s, u), ap: u.apMax, spd: speed(t.s, u) / 2, sz: u.sz, ab: (['STR', 'DEX', 'INT', 'SPI'] as const).map((a) => ability(t.s, u, a)) })
        .toEqual({ hp: h.hp, nrg: h.nrg, luck: h.luck, ap: h.ap, spd: h.spd, sz: h.sz, ab: h.ab });
      expect([u.hp, u.nrg, u.luck]).toEqual([h.hp, h.nrg, h.luck]);
    });
    it(`${h.id} (${h.lines[0]}): AD "${h.ad}", and sight in the dark: ${h.senses || 'none'}`, () => {
      const [t, u] = alone(h.id), chest = avPlan(t.s, u, null, -1, false).dice, all = avPlan(t.s, u, null, -1, true).dice, shield = all.slice(chest.length);
      expect(`${dice(chest)}${chest.length ? ' (Chest)' : ''}${shield.length ? ` + ${dice(shield)} (Shield, Block only)` : ''}`).toBe(h.ad);
      const far = best(t.s, 'darkvision', u.id, 'max') ?? 0;
      expect(far).toBe(Number(/\((\d+)"\)/.exec(h.senses)?.[1] ?? 0));
    });
    it(`${h.id} (${h.lines[0]}): every weapon's damage, traits, and penalties as printed`, () => {
      const [t, u] = alone(h.id), rec = printed(db, h.id);
      expect(rec.items.map((i) => [i.e, i.q])).toEqual(h.items.map((i) => [i.e, i.q]));
      h.items.forEach((p, i) => {
        if (p.dmg) {
          const w = D.weapon(u.items[i])!, held = u.weapons.findIndex((x) => x.i === i);
          expect(`${p.name}: ${w.dice.map((x) => x.type).join()}`).toBe(`${p.name}: ${p.dmg.map((x) => x.type).join()}`);
          if (held >= 0 && u.weapons[held].hands === 1) {
            const f = profile(t.s, u, held, undefined, w.one ? 'thrown' : w.traits.includes('ranged') ? 'ranged' : 'melee');
            // The sheet names the ability score that a Thrown weapon really adds, which is the higher one (1494).
            const adds = f.ab === 'best' ? (abilityMod(t.s, u, 'STR') >= abilityMod(t.s, u, 'DEX') ? 'STR' : 'DEX') : f.ab;
            expect({ who: p.name, dice: f.dice.map((x) => [x.n, x.sides]), ab: adds }).toEqual({ who: p.name, dice: p.dmg.flatMap((x) => x.dice), ab: p.dmg[0].add[0] ?? null });
          }
        }
        const a = D.armour(u.items[i]) ?? D.shield(u.items[i]);
        if (a && p.dexPen !== undefined) expect([p.name, a.dexPen]).toEqual([p.name, p.dexPen]);
        if (a && p.maxSpeed !== undefined) expect([p.name, a.maxSpeed]).toEqual([p.name, p.maxSpeed]);
      });
      expect(gear(t.s, u).weapons.length + (gear(t.s, u).shield ? 1 : 0)).toBeGreaterThan(0);
    });
  }
});

// Batch heroes: each sheet in a battle.
await ready('heroes');
const basic = (rows: string[], who: Record<string, Who>): Table => table({ rows, who, profile: 'basic' });
const learn = (rows: string[], who: Record<string, Who>): Table => table({ rows, who, profile: 'learn' });
/** Puts one weapon alone in the main hand. */
function hold(t: Table, e: string, k: 'main' | 'both' = 'main'): Table {
  const u = t.u('A'), i = u.items.findIndex((x) => x.e === e), g = grips(t.s, u).find((x) => x.h[k] === i && Object.keys(x.h).length === 1)!;
  return t.act('gear', { opts: [g.id] });
}
const H = (n: string): Who => ({ hero: n.includes('.') ? n : `hero.basic.${n}` });
const foe: Who = { plain: [0, 0, 0, 0], side: 1 }, friend: Who = { plain: [0, 0, 0, 0] };
const lostBy = (t: Table, who = 'B'): number => maxHp(t.s, t.u(who)) - t.u(who).hp;
const armour = (id: string): string => { const t = table({ rows: ['A'], who: { A: { hero: id } }, profile: id.includes('learn') ? 'learn' : 'basic' }); return dice(avPlan(t.s, t.u('A'), null, -1, true).dice); };
/** Every Power on the sheet costs what the sheet prints, and can be cast where its targets are in reach. */
function casts(name: string, targets: Record<string, unknown[]>, x: { rows?: string[]; who?: Record<string, Who> } = {}): void {
  const id = `hero.basic.${name}`, sheet = (db.raw as unknown as { heroes: { id: string; powers: { ids: string[]; cost: { ap?: number; nrg?: number } }[] }[] }).heroes.find((h) => h.id === id)!;
  for (const p of sheet.powers) for (const pow of p.ids) {
    const t = basic(x.rows ?? ['BAC'], { A: H(name), C: { ...friend, hp: 5 }, B: foe, ...x.who });
    t.start('A');
    const u = t.u('A'), had = [u.ap, u.nrg], cost = castCost(t.s, u, pow);
    expect([pow, cost.ap, cost.nrg]).toEqual([pow, p.cost.ap ?? 0, p.cost.nrg ?? 0]);
    // Mage Hand and Telekinetic Hand ask for a small object, which this board has not: their own batches press them.
    if (pow === 'pow.arcane.mage-hand' || pow === 'pow.psychic.telekinetic-hand') continue;
    const to = targets[pow] ?? [];
    expect([pow, t.no(`power:${pow}`, ...(to as never[]))]).toEqual([pow, null]);
    t.act(`power:${pow}`, ...(to as never[]));
    expect(t.evs('cast')).toHaveLength(1);
    // Sleight of Spell and Deep Elf Magic are not Powers of the list.
    expect([pow, t.u('A').nrg]).toEqual([pow, had[1] - cost.nrg]);
  }
}

describe('the sheets repeat their entries', () => {
  it('a rule marked as differing from its entry is one of those that were read', () => {
    // RC531 (BOOK-08 to BOOK-21): the sheets now print Agile and Versatile as 3653 and 3669 do (16820, 17153, and others), so neither differs any more.
    // RC532 3664 adds that a Versatile weapon in two hands "is not a two-handed weapon for other rules", which the sheets leave out (17152).
    const read = ['trait.versatile', 'gen.bulwark', 'bg.vagabond', 'trait.sweep', 'trait.thrown', 'anc.human.versatile', 'anc.human.determined-resolve', 'bg.pauper', 'gen.inner-light', 'anc.demonborn.infernal-resistance', 'bg.noble', 'tal.wizard.arcane-reserve', 'bg.artisan', 'mat.masterwork', 'bg.farmer', 'gen.weapon-specialist', 'bg.courier', 'anc.drakeblood.draconic-resistance', 'anc.drakeblood.breath-weapon', 'tal.paladin.lay-on-hands', 'tal.druid.wild-shape', 'bg.alchemist', 'rule.8-5', 'anc.deep-elf.sunlight-sensitivity', 'anc.deep-elf.deep-elf-magic', 'bg.apprentice', 'bg.merchant'];
    const all = (db.raw as unknown as { heroes: { rules: { e: string; vs?: string }[] }[] }).heroes.flatMap((h) => h.rules);
    expect([...new Set(all.filter((r) => r.vs !== 'same' && !read.includes(r.e)).map((r) => r.e))]).toEqual([]);
  });
});

describe('Learn to Play', () => {
  it('hero.learn.edric (16175): longsword 1d8 + 3, knives 1d4 + 3, and AD d8 and d8', () => {
    const t = learn(['AB'], { A: H('hero.learn.edric'), B: foe });
    t.start('A').dice([8, 5]).act('attack:0', 'B');
    expect(lostBy(t)).toBe(8);
    expect(armour('hero.learn.edric')).toBe('d8 + d8');
    const k = learn(['A....B'], { A: H('hero.learn.edric'), B: foe });
    hold(k.start('A'), 'wpn.throwing-knives');
    k.dice([4, 3]).act('attack:0:thrown', 'B');
    expect(lostBy(k)).toBe(3 + 3);
    expect(t.u('A').items.map((i) => [i.e, i.q])).toContainEqual(['wpn.throwing-knives', 3]);
  });
  it('hero.learn.mara (16185): no DEX Pen in the teaching game, and Backstab adds DEX to the first melee attack on a Prone enemy', () => {
    const t = learn(['A.....B'], { A: H('hero.learn.mara'), B: foe });
    t.start('A').dice([6, 4]).act('attack:0', 'B');
    expect(lostBy(t)).toBe(7);
    const k = learn(['AB'], { A: H('hero.learn.mara'), B: { ...foe, cond: { prone: true } } });
    hold(k.start('A'), 'wpn.dagger');
    // Advantage against the Prone: two dice, the higher.
    k.dice([4, 3], [4, 1]).act('attack:0', 'B');
    expect(lostBy(k)).toBe(3 + 3 + 3);
    // The second attack: Advantage and the Disadvantage of Multiple Attacks do not stack up, and Backstab is spent.
    k.dice([4, 2], [4, 1]).act('attack:0', 'B');
    expect(lostBy(k)).toBeLessThanOrEqual(9 + 2 + 3);
  });
  it('hero.learn.varek (16197): battleaxe 1d8 + 3 one-handed or 1d10 + 3 in both hands, and a Javelin to draw', () => {
    const t = learn(['AB'], { A: H('hero.learn.varek'), B: foe });
    t.start('A').dice([10, 6]).act('attack:0', 'B');
    expect(lostBy(t)).toBe(9);
    expect(grips(t.s, t.u('A')).map((g) => g.h.main)).toContain(t.u('A').items.findIndex((x) => x.e === 'wpn.javelin'));
    expect(armour('hero.learn.varek')).toBe('d6');
    const o = learn(['AB'], { A: H('hero.learn.varek'), B: foe });
    hold(o.start('A'), 'wpn.battleaxe');
    o.dice([8, 6]).act('attack:0', 'B');
    expect(lostBy(o)).toBe(6 + 3);
  });
  it('hero.learn.senna (16206): Shortbow 1d6 + 3, Leather Coat d2, and Backstab', () => {
    const t = learn(['A.....B'], { A: H('hero.learn.senna'), B: foe });
    t.start('A').dice([6, 4]).act('attack:0', 'B');
    expect(lostBy(t)).toBe(7);
    expect(armour('hero.learn.senna')).toBe('d2');
    expect(t.u('A').rules.map((r) => r.r)).toContain('tal.rogue.backstab');
  });
});

/** The squares of a board on which a hero stands alone beside a foe. */
const vs = (name: string, b: Partial<Who> = {}, rows = ['AB']): Table => basic(rows, { A: H(name), B: { ...foe, ...b } });
/** A foe with one weapon strikes the Hero A. */
const struck = (name: string, roll: [number, number][], say: string[] = []): Table => {
  const t = basic(['AB'], { A: H(name), B: { plain: [3, 0, 0, 0], side: 1, rec: { items: [{ e: 'wpn.longsword', q: 1 }] } } });
  t.start('B').say(...say).dice(...roll).act('attack:0', 'A');
  return t;
};
const legal1 = (t: Table, button: string, ...on: unknown[]): void => expect([button, t.no(button, ...(on as never[]))]).toEqual([button, null]);
const x = (id: string): string => `hero.basic.${id}`;
const hurt: Partial<Who> = { hp: 10 };

describe('the ready-made Heroes in a battle', () => {
  it(`hero.basic.ironscar (16677): Soldier adds 1 to the first melee attack only, and Shield Drill 1 AV against a melee attack`, () => {
    const t = vs('ironscar');
    t.start('A').dice([6, 3]).act('attack:0', 'B');
    expect(lostBy(t)).toBe(3 + 4 + 1);
    t.dice([6, 3], [6, 4]).act('attack:0', 'B');
    expect(lostBy(t)).toBe(8 + 3 + 4);
    const d = struck('ironscar', [[10, 5], [6, 2]]);
    expect(lostBy(d, 'A')).toBe(5 + 3 - 2 - 1);
  });
  it(`hero.basic.gallowtusk (16714): Heavy Strike rolls one more base die for 2 AP, and Combat Mastery spares the second attack`, () => {
    const t = vs('gallowtusk', { hp: 40 });
    t.start('A').dice([10, 3], [10, 2]).act('ability:gen.heavy-strike#act.strike', 'B');
    expect([t.u('A').ap, 40 - t.u('B').hp]).toEqual([1, 9]);
    t.dice([10, 3]).act('attack:0', 'B');
    expect([t.left, 40 - t.u('B').hp]).toEqual([0, 16]);
  });
  it(`hero.basic.gallowtusk (16723): Savage Attacks adds 2 to an exploding die of a melee Critical Hit`, () => {
    const t = vs('gallowtusk', { hp: 40 });
    t.start('A').dice([10, 10], [10, 4]).act('attack:0', 'B');
    expect(40 - t.u('B').hp).toBe(10 + 4 + 2 + 4);
  });
  it(`hero.basic.gallowtusk (16722): Aggressive is offered at the start of an activation when not Engaged, and Graze takes 2 HP through a Dodge`, () => {
    const t = basic(['A....B'], { A: H('gallowtusk'), B: foe });
    t.start('A');
    expect(t.asked.length).toBeGreaterThan(0);
    const g = vs('gallowtusk');
    g.start('A').say('react.dodge').dice([10, 3], [20, 19]).act('attack:0', 'B');
    expect(lostBy(g)).toBe(2);
  });
  it(`hero.basic.gallowtusk (16727): Vagabond rerolls a natural 1 on the INT Check of the Bandages, which remove Bleeding from an ally`, () => {
    const t = basic(['AC.......B'], { A: H('gallowtusk'), C: { ...friend, cond: { bleeding: true } }, B: foe });
    t.start('A').say('yes').dice([20, 1], [20, 15]).act('item:3', 'C'); // RC532 2641: "you may reroll it before resolving Critical Failure".
    expect([hasCond(t.u('C'), 'bleeding'), t.left, t.u('A').items[3].q]).toEqual([false, 0, 0]);
  });
  it(`hero.basic.gallowtusk (16744): the Great Falchion Sweeps all in reach with one die at Disadvantage, and the Handaxe can be thrown`, () => {
    const t = basic(['BAC'], { A: H('gallowtusk'), B: foe, C: foe });
    t.start('A').dice([10, 8], [10, 3]).act('attack:0', 'B', 'C', { opts: ['sweep'] });
    expect([lostBy(t, 'B'), lostBy(t, 'C')]).toEqual([7, 7]);
    const h = basic(['A...B'], { A: H('gallowtusk'), B: foe });
    hold(h.start('A'), 'wpn.handaxe');
    h.dice([6, 3]).act('attack:0:thrown', 'B');
    expect(lostBy(h)).toBe(7);
  });
  it(`hero.basic.blackknife (16750): Smuggler hides at 0 inches in Cover, and two Light weapons are one attack`, () => {
    const t = basic(['AcB'], { A: H('blackknife'), B: foe });
    t.start('A').move(1, 0);
    expect(t.no('hide')).not.toMatch(/Cover|distance|close|near/i);
    const d = vs('blackknife');
    legal1(d.start('A'), 'attack:0+1', 'B');
    legal1(d, 'attack:1:thrown', 'B');
    expect(armour(x('blackknife'))).toBe('d2');
  });
  it(`hero.basic.blackknife (16774): Finesse Strike may add 1 to a base die, and Lockpicks are there to use`, () => {
    const t = vs('blackknife');
    t.start('A').say('yes', 'Finesse', '+1').dice([4, 2]).act('attack:0', 'B');
    expect(lostBy(t)).toBe(2 + 1 + 3);
    expect(t.u('A').items.map((i) => i.e)).toContain('gear.lockpicks');
  });
  it(`hero.basic.sootfinger (16786): the Smokestick, two weapons, and Quick Step's 4" Shift`, () => {
    const t = basic(['A..........B'], { A: H('sootfinger'), B: foe });
    legal1(t.start('A'), 'item:4');
    t.shift(4, 0);
    expect([t.u('A').sq, t.u('A').ap]).toEqual([t.sq(4, 0), 2]);
    t.act('item:4');
    expect([t.s.zones.length, t.u('A').items[4].q]).toEqual([1, 0]);
  });
  it(`hero.basic.sootfinger (16800): Pauper keeps them at 1 HP on 4 or more, once an adventure`, () => {
    const d = basic(['AB'], { A: { ...H('sootfinger'), hp: 2 }, B: { plain: [3, 0, 0, 0], side: 1, rec: { items: [{ e: 'wpn.longsword', q: 1 }] } } });
    d.start('B').say('yes').dice([10, 6], [2, 1], [6, 4]).act('attack:0', 'A'); // RC532 2633: "you may roll 1d6. On 4-6, remain at 1 HP instead."
    expect(d.u('A').hp).toBe(1);
  });
  it(`hero.basic.hearthbell (16825): every Power at its printed cost`, () => {
    casts('hearthbell', { 'pow.divine.sacred-spark': ['B'], 'pow.divine.sign-of-warding': ['C'], 'pow.divine.lantern-of-faith': [[5, 0]], 'pow.divine.healing-touch': ['C'], 'pow.divine.armour-of-faith': ['C'] });
  });
  it(`hero.basic.hearthbell (16851): Healing Hands adds 2 to Healing Touch of 1d10 + SPI, and Inner Light shines 3"`, () => {
    const t = basic(['AC........B'], { A: H('hearthbell'), C: { ...friend, hp: 2 }, B: foe });
    t.start('A').dice([20, 15], [10, 5]).act('power:pow.divine.healing-touch', 'C');
    expect(t.u('C').hp).toBe(2 + 5 + 4 + 2);
    expect(best(t.s, 'light', t.id('A'), 'max')).toBe(3);
  });
  it(`hero.basic.embervow (16862): Hellstep Shifts 3" for 1 AP, fire is halved, and the Rapier cannot be held for want of DEX`, () => {
    const t = basic(['A.........B'], { A: H('embervow'), B: foe });
    legal1(t.start('A'), 'ability:anc.demonborn.fiendish-legacy.hellstep#act.hellstep');
    expect(mods(t.s, 'resist', t.id('A')).map((m) => String(m.m.raw))).toContain('fire');
    const i = t.u('A').items.findIndex((z) => z.e === 'wpn.rapier');
    expect(grips(t.s, t.u('A')).some((g) => Object.values(g.h).includes(i))).toBe(false);
    casts('embervow', { 'pow.divine.sacred-spark': ['B'], 'pow.divine.sign-of-warding': ['C'], 'pow.divine.lantern-of-faith': [[5, 0]], 'pow.divine.sacred-flame': ['B'], 'pow.divine.warding-sigil': ['C'] });
  });
  it(`hero.basic.embervow (16887): Wrath of Faith adds 2 holy damage to Sacred Spark, and the Quarterstaff Trips`, () => {
    const t = vs('embervow');
    t.start('A').dice([20, 15], [4, 3]).act('power:pow.divine.sacred-spark', 'B');
    expect(lostBy(t)).toBe(3 + 2);
    legal1(t, 'trip:0', 'B');
  });
  it(`hero.basic.embervow (16886): Intercessor takes an attack meant for an ally, for 1 AP and 2 less damage`, () => {
    const t = basic(['CBA'], { A: H('embervow'), C: friend, B: { plain: [3, 0, 0, 0], side: 1, rec: { items: [{ e: 'wpn.longsword', q: 1 }] } } });
    t.start('B').say('gen.intercessor').dice([10, 5], [3, 1]).act('attack:0', 'C');
    expect([lostBy(t, 'C'), lostBy(t, 'A'), t.u('A').ap]).toEqual([0, 5 + 3 - 1 - 2, 2]);
  });
  it(`hero.basic.graveglass (16899): every Power at its printed cost, and the Torch shines 3"`, () => {
    casts('graveglass', { 'pow.arcane.arcane-dart': ['B'], 'pow.arcane.spark-ward': [], 'pow.arcane.arcane-salvo': ['B', 'B', 'B'], 'pow.arcane.arcane-bolt': ['B'] });
    const t = vs('graveglass');
    expect(best(t.s, 'light', t.id('A'), 'max')).toBeNull();
    hold(t.start('A'), 'gear.torch');
    expect(best(t.s, 'light', t.id('A'), 'max')).toBe(3);
  });
  it(`hero.basic.graveglass (16923): Knowledge adds 2 to the Casting Check, and Arcane Salvo deals 1d4 + 2 three times with INT shared out`, () => {
    const t = basic(['A.....B'], { A: H('graveglass'), B: foe });
    t.start('A').dice([20, 4], [4, 1], [4, 1], [4, 1]).act('power:pow.arcane.arcane-salvo', 'B', 'B', 'B');
    expect(lostBy(t)).toBe(3 * 3 + 6);
  });
  it(`hero.basic.starcinder (16936): every Power at its printed cost, Sharp Mind, and Dimensional Step`, () => {
    casts('starcinder', { 'pow.arcane.arcane-dart': ['B'], 'pow.arcane.spark-ward': [], 'pow.arcane.burning-hands': [{ at: [1, 0], dir: 3 }], 'pow.arcane.ice-ray': ['B'] });
    const t = basic(['A..........B'], { A: H('starcinder'), B: foe });
    t.start('A').act('ability:gen.sharp-mind#act.focus');
    expect(castCost(t.s, t.u('A'), 'pow.arcane.ice-ray').ap).toBe(1);
    t.act('ability:tal.wizard.dimensional-step#act.blink', [6, 0]);
    expect([t.u('A').sq, t.u('A').nrg, t.u('A').ap]).toEqual([t.sq(6, 0), 9, 3]);
  });
  it(`hero.basic.starcinder (16973): the Masterwork Quarterstaff rerolls a natural 1 of its damage die, and the Hammer is a 1d2 weapon`, () => {
    const t = vs('starcinder');
    t.start('A').dice([6, 1], [6, 4]).act('attack:0', 'B');
    expect([lostBy(t), t.left]).toEqual([4 - 2, 0]);
    expect(D.weapon(t.u('A').items[2])!.dice).toMatchObject([{ n: 1, sides: 2 }]);
  });
  it(`hero.basic.redhand (16973): Rage and Vicious add 2 each, and only under their conditions`, () => {
    const t = vs('redhand', { hp: 40 });
    t.start('A').dice([12, 5]).act('attack:0', 'B');
    expect(40 - t.u('B').hp).toBe(5 + 1 + 4);
    const r = basic(['AB'], { A: { ...H('redhand'), hp: 9 }, B: { ...foe, hp: 40, cond: { prone: true } } });
    r.start('A').dice([12, 5], [12, 2]).act('attack:0', 'B');
    expect(40 - r.u('B').hp).toBe(5 + 1 + 4 + 2 + 2);
    expect(maxHp(r.s, r.u('A'))).toBe(19);
  });
  it(`hero.basic.cairnwrath (17012): Weapon Specialist adds 2 to the first slashing attack, Blood Frenzy 2 against a foe at half HP, and both hands roll 1d10`, () => {
    const t = vs('cairnwrath', { hp: 10 });
    t.start('A').dice([10, 5]).act('attack:0', 'B');
    expect(10 - t.u('B').hp).toBe(Math.min(10, 5 + 3 + 2 + 2));
    const w = vs('cairnwrath', { hp: 40 });
    w.start('A').dice([10, 5]).act('attack:0', 'B');
    expect(40 - w.u('B').hp).toBe(5 + 3 + 2);
  });
  it(`hero.basic.thornmere (17050): every Power at its printed cost, and Hunter's Mark adds 2 for 1 NRG and 0 AP`, () => {
    casts('thornmere', { 'pow.druidic.thorn-shot': ['B'], 'pow.druidic.trail-sign': [[5, 0]], 'pow.druidic.falcon-eye': [], 'pow.druidic.entangling-roots': [{ at: [5, 0] }] });
    const t = basic(['A.....B'], { A: H('thornmere'), B: foe });
    t.start('A').act('ability:tal.ranger.hunters-mark#act.mark', 'B');
    expect([t.u('A').nrg, t.u('A').ap]).toEqual([2, 3]);
    // Keen Shot, which is taken when it is offered, adds 1 to the die.
    t.dice([6, 3]).act('attack:0', 'B');
    expect(lostBy(t)).toBe(3 + 1 + 3 + 2);
  });
  it(`hero.basic.galefletch (17086): every Power at its printed cost, and Ambush Archer adds 2 against a foe yet to act`, () => {
    casts('galefletch', { 'pow.druidic.thorn-shot': ['B'], 'pow.druidic.trail-sign': [[5, 0]], 'pow.druidic.falcon-eye': [], 'pow.druidic.tanglefoot': ['B'] });
    const t = basic(['A.....B'], { A: H('galefletch'), B: foe });
    t.start('A').dice([6, 3]).act('attack:0', 'B');
    expect(lostBy(t)).toBe(3 + 3 + 2);
  });
  it(`hero.basic.oathscale (17123): every Orison and Blessing, Lay on Hands of 1d4 + SPI, and Shield Master adds 1 AV to Block`, () => {
    casts('oathscale', { 'pow.divine.oathspark': ['B'], 'pow.divine.steadfast-word': ['C'], 'pow.divine.mark-of-challenge': ['B'], 'pow.divine.blessing': ['C'] });
    const t = basic(['AC.......B'], { A: H('oathscale'), C: { ...friend, hp: 3 }, B: foe });
    t.start('A').dice([4, 3]).act('ability:tal.paladin.lay-on-hands#act.use', 'C');
    expect([t.u('C').hp, t.u('A').nrg, t.u('A').ap]).toEqual([3 + 3 + 2, 4, 2]);
    const d = struck('oathscale', [[10, 4], [6, 2], [8, 3]], ['react.block']);
    expect(d.evs('damage')[0]).toBeTruthy();
    expect(lostBy(d, 'A')).toBe(4 + 3 - 2 - 3 - 1);
  });
  it(`hero.basic.oathscale (17132): the Breath Weapon deals 1d6 fire after a SPI Check, for 2 AP, once a round, and fire is resisted`, () => {
    const t = basic(['AB'], { A: H('oathscale'), B: foe });
    t.start('A').dice([20, 15], [6, 4]).act('ability:anc.drakeblood.breath-weapon#act.line', { at: [0, 0], dir: 3 });
    expect([lostBy(t), t.u('A').ap]).toEqual([4, 1]);
    expect(t.no('ability:anc.drakeblood.breath-weapon#act.cone', { at: [0, 0], dir: 3 })).toBeTruthy();
    expect(mods(t.s, 'resist', t.id('A')).map((m) => String(m.m.raw)).join()).toMatch(/fire|drakeblood/);
  });
  it(`hero.basic.dawnwarden (17158): every Power at its printed cost, Believer is Immune to Frightened, and the Targe and Lantern`, () => {
    casts('dawnwarden', { 'pow.divine.oathspark': ['B'], 'pow.divine.steadfast-word': ['C'], 'pow.divine.mark-of-challenge': ['B'], 'pow.divine.smite': [] });
    const t = vs('dawnwarden');
    t.run((g) => { addCond(g, g.s.units[t.id('A')], 'frightened', {}); });
    expect(hasCond(t.u('A'), 'frightened')).toBe(false);
    hold(t.start('A'), 'gear.lantern');
    expect(best(t.s, 'light', t.id('A'), 'max')).toBe(4);
    t.act('ability:gear.lantern#act.off');
    expect([best(t.s, 'light', t.id('A'), 'max') ?? 0, t.u('A').ap]).toEqual([0, 2]);
  });
  it(`hero.basic.dawnwarden (17184): Oath of Protection takes 1d4 + SPI off the damage to an ally, for 1 AP and 1 NRG`, () => {
    const t = basic(['CBA'], { A: H('dawnwarden'), C: friend, B: { plain: [3, 0, 0, 0], side: 1, rec: { items: [{ e: 'wpn.longsword', q: 1 }] } } });
    t.start('B').say('oath-of-protection').dice([10, 7], [4, 3]).act('attack:0', 'C');
    expect([lostBy(t, 'C'), t.u('A').ap, t.u('A').nrg]).toEqual([7 + 3 - 5, 2, 4]);
  });
  it(`hero.basic.mossgrave (17194): every Power at its printed cost`, () => {
    casts('mossgrave', { 'pow.druidic.vine-lash': ['B'], 'pow.druidic.verdant-touch': ['C'], 'pow.druidic.pebble-ward': ['C'], 'pow.druidic.ironbark': ['C'], 'pow.druidic.regrowth': ['C'] });
  });
  it(`hero.basic.mossgrave (17218): Wild Shape into each of the four Novice Forms, with the printed Speed and Size`, () => {
    for (const [form, spd, sz] of [['wolf', 7, 1], ['boar', 6, 1], ['great-eagle', 5, 2], ['lynx', 7, 0]] as const) {
      const t = basic(['A....B'], { A: H('mossgrave'), B: foe });
      t.start('A').act(`ability:tal.druid.wild-shape#act.${form}`);
      expect([form, speed(t.s, t.u('A')) / 2, t.u('A').sz]).toEqual([form, spd, sz]);
    }
  });
  it(`hero.basic.furrowroot (17235): every Power at its printed cost, Thornwhip, the Sling, and Brave Heart`, () => {
    casts('furrowroot', { 'pow.druidic.vine-lash': ['B'], 'pow.druidic.verdant-touch': ['C'], 'pow.druidic.pebble-ward': ['C'], 'pow.druidic.fog-bank': [{ at: [8, 0] }], 'pow.druidic.earthen-spike': ['B'] });
    const t = basic(['A.....B'], { A: H('furrowroot'), B: foe });
    legal1(t.start('A'), 'attack:1', 'B');
    t.dice([6, 4]).act('ability:tal.druid.thornwhip#act.lash', 'B');
    expect([lostBy(t), t.u('A').nrg, t.u('A').ap]).toEqual([4 + 4, 8, 2]);
    t.run((g) => { addCond(g, g.s.units[t.id('A')], 'frightened', {}); });
    expect(hasCond(t.u('A'), 'frightened')).toBe(false);
  });
  it(`hero.basic.thoughtwake (17276): every Power at its printed cost`, () => {
    casts('thoughtwake', { 'pow.psychic.mind-needle': ['B'], 'pow.psychic.thought-barrier': ['C'], 'pow.psychic.mind-spike': ['B'], 'pow.psychic.telekinetic-push': ['B'] });
  });
  it(`hero.basic.gnawthought (17312): every Power at its printed cost, Teeth of 1d4 + DEX, and the acid flask`, () => {
    casts('gnawthought', { 'pow.psychic.mind-needle': ['B'], 'pow.psychic.thought-barrier': ['C'], 'pow.psychic.neural-jolt': ['B'], 'pow.psychic.thought-snare': ['B'] });
    const t = vs('gnawthought');
    t.start('A').dice([4, 3]).act('nat:anc.ratkin.teeth', 'B');
    expect(lostBy(t)).toBe(5);
    const f = basic(['A...B'], { A: H('gnawthought'), B: foe });
    f.start('A').dice([6, 4]).act('item:2', { at: [4, 0] });
    expect(lostBy(f)).toBe(4);
  });
  it(`hero.basic.gnawthought (17333): a Healing Potion is drunk, or given to an adjacent ally, and each is one use`, () => {
    const t = basic(['AC........B'], { A: { ...H('gnawthought'), hp: 2 }, C: { ...friend, hp: 2 }, B: foe });
    t.start('A').dice([6, 4]).act('ability:hero.basic.gnawthought#act.give', 'C');
    expect([t.u('C').hp, t.u('A').hp, t.u('A').ap, t.u('A').items[3].q]).toEqual([6, 2, 2, 1]);
    legal1(t, 'item:3', 'A');
    const far = basic(['A.C.......B'], { A: H('gnawthought'), C: { ...friend, hp: 2 }, B: foe });
    far.start('A');
    expect(far.no('ability:hero.basic.gnawthought#act.give', 'C')).toBeTruthy();
  });
  it(`hero.basic.ashborn (17351): every Sorcery at its printed cost`, () => {
    casts('ashborn', { 'pow.sorcery.ember-pulse': ['B'], 'pow.sorcery.blood-flicker': [[1, 1]], 'pow.sorcery.hex-glare': ['B'], 'pow.sorcery.chaos-bolt': ['B'], 'pow.sorcery.bloodspark': ['B'] });
  });
  it(`hero.basic.ashborn (17377): a failed Bloodspark still resolves and costs 2 HP, and Burning Soul adds 1 fire damage to it`, () => {
    const t = vs('ashborn', { hp: 40 });
    t.start('A').dice([20, 2], [10, 5]).act('power:pow.sorcery.bloodspark', 'B');
    expect([t.u('A').hp, 40 - t.u('B').hp]).toEqual([11 - 2, 5 + 4 + 1]);
  });
  it(`hero.basic.stormcrook (17390): every Sorcery at its printed cost, lightning breath and resistance, and Channel Energy restores 2 NRG`, () => {
    casts('stormcrook', { 'pow.sorcery.ember-pulse': ['B'], 'pow.sorcery.blood-flicker': [[1, 1]], 'pow.sorcery.hex-glare': ['B'], 'pow.sorcery.crackling-jolt': ['B'], 'pow.sorcery.razorwind': [{ at: [0, 0], dir: 3 }] });
    const t = vs('stormcrook');
    t.start('A').dice([20, 15], [6, 4]).act('ability:anc.drakeblood.breath-weapon#act.cone', { at: [0, 0], dir: 3 });
    expect(t.evs('damage').map((e) => JSON.stringify(e)).join()).toMatch(/lightning/);
    const c = basic(['AB'], { A: { ...H('stormcrook'), nrg: 3 }, B: foe });
    c.start('A').act('ability:gen.channel-energy#act.channel');
    expect([c.u('A').nrg, c.u('A').ap]).toEqual([5, 1]);
  });
  it(`hero.basic.silkshade (17431): Marked for Death adds 3 to the first weapon attack on the mark, and Basic Venom 1d4 poison`, () => {
    const t = basic(['AB'], { A: H('silkshade'), B: { ...foe, hp: 40 } });
    t.start('A').act('ability:tal.assassin.marked-for-death#act.mark', 'B').act('item:2', { o: [0] });
    t.dice([4, 2], [4, 3]).act('attack:0', 'B');
    expect(40 - t.u('B').hp).toBeGreaterThanOrEqual(2 + 2 + 3 + 3);
    expect(t.u('A').items[2].q).toBe(0);
  });
  it(`hero.basic.nightloom (17467): Poison Hand adds 3 to the venom, and Deep Elf Magic casts Lull for 1 AP and 1 Luck, once a round`, () => {
    const t = basic(['AB'], { A: H('nightloom'), B: { ...foe, hp: 40 } });
    t.start('A').act('item:3', { o: [0] });
    t.dice([8, 2], [4, 3]).act('attack:0', 'B');
    expect(40 - t.u('B').hp).toBeGreaterThanOrEqual(2 + 3 + 3 + 3);
    const l = vs('nightloom');
    l.start('A').free().act('power:pow.arcane.lull@anc.deep-elf.deep-elf-magic#act.cast', 'B');
    expect([l.u('A').luck, l.u('A').ap]).toEqual([l.u('A').luckMax - 1, 2]);
  });
  it(`hero.basic.nightloom (17475): Sunlight Sensitivity rolls a Spot Check in the Light with two dice and the lower`, () => {
    const t = basic(['A....B'], { A: H('nightloom'), B: { ...foe, hidden: true } });
    t.start('A').dice([20, 15], [20, 3]).act('spot', 'B');
    expect([t.left, t.evs('check')[0]]).toMatchObject([0, { kind: 'spot', nat: 3 }]);
  });
  it(`hero.basic.crowwick (17505): every Power at its printed cost`, () => {
    casts('crowwick', { 'pow.arcane.glamour-shard': ['B'], 'pow.arcane.false-footing': ['B'], 'pow.arcane.stage-smoke': [[4, 0]], 'pow.arcane.force-push': ['B'] });
  });
  const archer: Who = { plain: [0, 3, 0, 0], side: 1, rec: { items: [{ e: 'wpn.shortbow', q: 1 }] } };
  it('scr.arcane.basic.scroll-of-minor-illusion (17525): 1 AP and no NRG against 12, and the first ranged attack from within 3" only is at Disadvantage', () => {
    // D stands beside the line to A, so that B gives no Cover.
    const t = basic(['A...B', '....D'], { A: H('crowwick'), B: archer, D: archer });
    t.start('A').dice([20, 15]).act('item:2', [4, 0]);
    expect([t.u('A').ap, t.u('A').nrg, t.u('A').items[2].q, t.s.zones.length]).toEqual([2, 7, 0, 1]);
    t.end().start('B').dice([6, 5], [6, 2], [2, 1]).act('attack:0', 'A');
    expect([t.left, lostBy(t, 'A')]).toEqual([0, 2 + 3 - 1]);
    t.end().start('D').dice([6, 3], [2, 1]).act('attack:0', 'A');
    expect(t.left).toBe(0);
  });
  it('scr.arcane.basic.scroll-of-minor-illusion (17525): an attacker farther than 3" from the point is not troubled, and a failed Check destroys the scroll', () => {
    const t = basic(['A.........B'], { A: H('crowwick'), B: archer });
    t.start('A').dice([20, 15]).act('item:2', [2, 0]).end();
    t.start('B').dice([6, 5], [2, 1]).act('attack:0', 'A');
    expect([t.left, lostBy(t, 'A')]).toEqual([0, 5 + 3 - 1]);
    const f = vs('crowwick');
    f.start('A').dice([20, 2]).act('item:2', [3, 0]);
    expect([f.u('A').items[2].q, f.s.zones.length]).toEqual([0, 0]);
  });
  // 17525: "This is an Arcane scroll: make an INT Casting Check against 12". A Trickster has access to Arcane Spells, so it is one die.
  // 17508: "INT: +2 | SPI: +1", so 10 is the lowest die that succeeds, and with SPI it would fail (9 + 2 = 11 fails, 16311).
  it('scr.arcane.basic.scroll-of-minor-illusion (17525): the Casting Check adds INT and is rolled with one die (engine)', () => {
    const t = vs('crowwick');
    t.start('A').dice([20, 10]).act('item:2', [3, 0]);
    expect([t.u('A').items[2].q, t.s.zones.length]).toEqual([0, 1]);
  });
  it(`hero.basic.gildmirror (17537): Tumble Shifts 2", and with the metal Sickle put away every Power is cast at its printed cost`, () => {
    for (const [p, on] of [['glamour-shard', ['B']], ['false-footing', ['B']], ['stage-smoke', [[4, 0]]], ['grease', [{ at: [5, 0] }]], ['static-field', ['B']]] as const) {
      const t = basic(['BAC'], { A: H('gildmirror'), B: foe, C: friend });
      t.start('A');
      const had = [t.u('A').ap, t.u('A').nrg];
      t.act(`power:pow.arcane.${p}`, ...(on as unknown as never[]));
      expect([p, t.u('A').nrg]).toEqual([p, had[1] - (p === 'grease' || p === 'static-field' ? 1 : 0)]);
    }
    const t = basic(['A.........B'], { A: H('gildmirror'), B: foe });
    t.start('A').shift(2, 0);
    expect(t.u('A').ap).toBe(2);
  });
});

describe('every rule on a sheet is the Hero\'s own in a battle', () => {
  // Weapon traits are read from the weapon, and these three are given by the material or quality of an item.
  const rest = ['mat.masterwork', 'rule.8-5', 'anc.human.versatile', 'bg.artisan', 'bg.merchant'];
  /** The shared ancestry rule under which a trait is held (2203). */
  const shared = (e: string): string => `rule.6-8.${e.split('.').pop()}`;
  // Creation and Town rules change a number alone, or nothing in a battle: the statistics above show them.
  for (const h of (db.raw as unknown as { heroes: { id: string; lines: [number, number]; rules: { e: string }[] }[] }).heroes.filter((z) => z.id.startsWith('hero.basic.'))) {
    it(`${h.id} (${h.lines[0]}): holds every rule of its sheet`, () => {
      const [t, u] = alone(h.id), held = entries(t.s, u.id).map((e) => e.r.ent);
      // Teeth are an attack of the Hero, and no rule beside it.
      const natural = actions(t.start('A').s, u.id).filter((b) => b.id.startsWith('nat:')).map((b) => b.id.slice(4));
      const missing = h.rules.map((r) => r.e).filter((e) => !e.startsWith('trait.') && !rest.includes(e) && !natural.includes(e) && !held.includes(shared(e)) && !held.some((id) => id === e || id.startsWith(`${e}.`) || id.startsWith(`${e}#`)));
      expect(missing).toEqual([]);
    });
  }
  it(`hero.basic.stormcrook (17398): the chosen Draconic Resistance is lightning`, () => {
    const [t, u] = alone(x('stormcrook'));
    expect(u.x?.['pick:anc.drakeblood.draconic-resistance']).toBe('lightning');
    expect(mods(t.s, 'resist', u.id).map((m) => String(m.m.raw)).join()).toMatch(/lightning|drakeblood/);
  });
});
