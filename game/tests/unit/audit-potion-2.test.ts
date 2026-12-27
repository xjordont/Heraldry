// The independent audit of potion-2: what a careless reading of 4237 to 4281 gets wrong.
import { beforeAll, describe, expect, it } from 'vitest';
import { D as DB } from '../../src/engine/data.ts';
import { sum } from '../../src/engine/query.ts';
import { speedOf } from '../../src/engine/move.ts';
import { abilityMod, addCond } from '../../src/engine/unit.ts';
import { C, ready, table, type Table, type TableOpts, type Who } from '../kit.ts';

const FULL = 'fx.audit-potion-2.full';
beforeAll(async () => { await ready('potion-1', 'potion-2', 'potion-3', 'arcane-1', 'arcane-2', 'scroll-1'); C.addRule(FULL, FULL, { name: 'Full', mods: [{ q: 'nrgMax', v: 9 }] }); });

type X = Partial<Who>;
type AB = [number, number, number, number];
const bag = (items: string[]) => items.map((e) => ({ e, q: 1 }));
const hero = (items: string[] = [], x: X = {}, ab: AB = [3, 3, 0, 0]): Who => ({ plain: ab, rec: { items: bag(items) }, ap: 9, luck: 0, ...x });
const foe = (items: string[] = [], x: X = {}): Who => hero(items, { side: 1, hp: 40, ...x });
const mage = (powers: string[], items: string[] = [], x: X = {}): Who => ({ plain: [0, 0, 2, 0], ap: 9, nrg: 9, luck: 0, ...x, rules: [FULL], rec: { items: bag(items), powers: powers.map((p) => `pow.arcane.${p}`), lvl: 5 } });
const D = (n: string): string => `pot.t3.${n}`;
const E = (n: string): string => `pot.t4.${n}`;
const LS = 'wpn.longsword', LB = 'wpn.longbow';
/** A holds these items and acts first, with 9 AP. */
const open = (items: string[], who: Record<string, Who> = {}, rows: string[] = ['AB......'], o: Partial<TableOpts> = {}, a: Who = hero(items)): Table =>
  table({ rows, who: { A: a, B: foe(), ...who }, ...o }).set((s) => { for (const u of s.units) delete u.x?.martial; }).start('A');
const lost = (t: Table, k: string, from = 20): number => from - t.u(k).hp;
const conds = (t: Table, k: string): string[] => t.u(k).cond.map((c) => c.c).sort();
const give = (t: Table, k: string, ...c: string[]): Table => t.run((g) => { for (const x of c) addCond(g, g.s.units[t.id(k)], x as never, { by: 1, ent: 'test' }); });
const last = (t: Table) => t.evs('damage.roll').at(-1) as unknown as { adv: string[]; dis: string[] };
const dealt = (t: Table): number => (t.evs('damage').at(-1) as unknown as { n: number }).n;
const mod = (t: Table, k: string, ab: 'STR' | 'DEX' | 'INT' | 'SPI'): number => abilityMod(t.s, t.u(k), ab);
const asked = (t: Table, w: RegExp): boolean => t.asked.some((q) => q.options.some((o) => w.test(o.id)));
/** B strikes A with a longsword that shows this die: what A suffers. */
const struck = (t: Table, die = 8, by = 'B'): number => { const hp = t.u('A').hp + t.u('A').thp; t.end().start(by).dice([10, die]).act('attack:0', 'A'); const n = hp - t.u('A').hp - t.u('A').thp; t.free().end(); return n; };

describe('Tier 3', () => {
  it('pot.t3.acid (4237): a Large Monster of whom one square is in the Aura suffers, and the thrower too', () => {
    const t = open([D('acid')], { W: { m: 'mon.dire-wolf' } }, ['A.W.....', '........']);
    const w = t.u('W').hp;
    t.dice([6, 2], [6, 2]).act('item:0', { at: [1, 0] });
    expect([lost(t, 'A'), t.u('W').hp]).toEqual([4, w - 4]);
  });
  it('pot.t3.dragon-egg (4238): two eggs of a round explode both, and a wall protects', () => {
    const t = open([D('dragon-egg'), D('dragon-egg')], { B: foe(), C: hero() }, ['..A.B..', '#######', '...C...'], {}, hero([D('dragon-egg'), D('dragon-egg')]));
    const i = t.u('A').items.findIndex((x) => x.e === D('dragon-egg'));
    t.act(`item:${i}`, [3, 0]);
    const j = t.u('A').items.findIndex((x) => x.e === D('dragon-egg') && x.q > 0);
    t.act(`item:${j}`, [1, 0]);
    t.dice([6, 1], [6, 1], [6, 2], [6, 2]).end().round();
    expect([lost(t, 'B', 40), lost(t, 'C'), t.left]).toEqual([6, 0, 0]);
  });
  it('pot.t3.dragon-egg (4238): it explodes though whoever placed it is Knocked Out', () => {
    const t = open([D('dragon-egg')], { B: foe([LS]) }, ['A.B.....']);
    t.act('item:0', [0, 1]).end().run((g) => { g.s.units[0].hp = 0; }).run((g) => { addCond(g, g.s.units[0], 'knockedOut', { by: 1, ent: 'test' }); });
    t.free().round();
    expect(lost(t, 'B', 40)).toBeGreaterThanOrEqual(2);
  });
  it('pot.t3.elixir-of-health (4239): Cursed goes first, so the HP come back', () => {
    const t = open([D('elixir-of-health')], {}, ['AB'], {}, hero([D('elixir-of-health')], { hp: 5, cond: { cursed: true, bleeding: true } }));
    t.dice([6, 3], [6, 3]).act('item:0', 'A');
    expect([conds(t, 'A'), t.u('A').hp]).toEqual([[], 11]);
  });
  it('pot.t3.oil-of-invisibility (4240): a harmful Power ends it, and its damage has no Advantage', () => {
    const it_ = [D('oil-of-invisibility')];
    const t = open(it_, {}, ['A...B...'], {}, mage(['arcane-bolt', 'shield', 'arcane-armour'], it_));
    t.act('item:0').dice([20, 15], [12, 5]).act('power:pow.arcane.arcane-bolt', 'B');
    const r = t.evs('damage.roll').at(-1) as unknown as { adv: string[] } | undefined;
    expect(r?.adv ?? []).toEqual([]);
    expect(conds(t, 'A')).toEqual([]);
  });
  it('pot.t3.oil-of-invisibility (4240): a Trip ends it, and a distant archer cannot aim at the user before that', () => {
    const t = open([D('oil-of-invisibility')], { C: foe([LB]) }, ['AB....C.']);
    t.act('item:0').end().start('C');
    expect(t.no('attack:0', 'A')).toBeTruthy();
    const u = open([D('oil-of-invisibility')]);
    u.act('item:0').act('trip:-1', 'B');
    expect(conds(u, 'A')).toEqual([]);
  });
  it('pot.t3.oil-of-keen-edge (4241): it goes on a weapon, not on a shield, and a second oil replaces it (4180)', () => {
    const t = open([D('oil-of-keen-edge'), LS, 'shd.wooden-shield', E('oil-of-sharpness')]);
    const at = (e: string): number => t.u('A').items.findIndex((x) => x.e === e);
    expect(t.no(`item:${at(D('oil-of-keen-edge'))}`, { o: [at('shd.wooden-shield')] })).toBeTruthy();
    t.act(`item:${at(D('oil-of-keen-edge'))}`, { o: [at(LS)] }).act(`item:${at(E('oil-of-sharpness'))}`, { o: [at(LS)] });
    t.dice([8, 5]).act('attack:0', 'B');
    expect(dealt(t)).toBe(12);
  });
  it('pot.t3.oil-of-arcane-vestment (4242): with Barkskin only the higher AV bonus counts (4177)', () => {
    const items = [D('oil-of-arcane-vestment'), D('potion-of-barkskin'), 'arm.gambeson'];
    const with_ = (n: number): number => { const t = open(items, { B: foe([LS]) }); for (let i = 0; i < n; i++) t.act(`item:${i}`); t.end().start('B').dice([10, 9], [3, 1]).act('attack:0', 'A'); return lost(t, 'A'); };
    const [none, oil, both] = [with_(0), with_(1), with_(2)];
    expect([none - oil, none - both]).toEqual([2, 3]);
  });
  it('pot.t3.potion-of-ability-enhancement (4243): of two with one name the latest counts (500), and SPI does not add to Courage', () => {
    const items = [D('potion-of-ability-enhancement'), D('potion-of-ability-enhancement')];
    const t = open(items);
    t.say('DEX').act('item:0');
    const i = t.u('A').items.findIndex((x) => x.e === items[0] && x.q > 0);
    t.say('INT').act(`item:${i}`);
    expect([mod(t, 'A', 'DEX'), mod(t, 'A', 'INT')]).toEqual([3, 2]);
    const u = open([D('potion-of-ability-enhancement'), D('potion-of-courage')]);
    u.say('SPI').act('item:0').act('item:1');
    expect(mod(u, 'A', 'SPI')).toBe(2);
  });
  it('pot.t3.potion-of-barkskin (4244): beside the +2 AV of the Broodguard only the +3 counts (4177), in the activation of an enemy too', () => {
    const t = open([D('potion-of-barkskin'), E('potion-of-broodguard-transformation')], { B: foe([LS]) });
    t.act('item:0').act('item:1');
    // 8 + STR 3, less the higher of 3 and 2.
    expect(struck(t)).toBe(8);
  });
  it('pot.t3.potion-of-clairvoyance (4245): the Cover still gives Disadvantage (814), and 12" is within', () => {
    const t = open([D('potion-of-clairvoyance'), LB], {}, ['A..cc.......B...']);
    t.act('item:0').act('attack:0', 'B');
    expect(last(t).dis.join()).toMatch(/Cover/i);
    expect(open([D('potion-of-clairvoyance'), LB], {}, ['A..cc........B..']).act('item:0').no('attack:0', 'B')).toBeTruthy();
  });
  it('pot.t3.potion-of-courage (4246): no other condition is kept away', () => {
    const t = open([D('potion-of-courage')]).act('item:0');
    give(t, 'A', 'frightened', 'stunned');
    expect(conds(t, 'A')).toEqual(['stunned']);
  });
  it('pot.t3.potion-of-displacement (4247): the bite of a Monster has Disadvantage, a Power has not', () => {
    const t = open([D('potion-of-displacement')], { W: { m: 'mon.dire-wolf' }, B: mage(['arcane-bolt'], [], { side: 1 }) }, ['AW......', '........', 'B.......']);
    t.act('item:0').end().start('W');
    expect(last(t).dis.length).toBeGreaterThan(0);
    t.end().start('B').dice([20, 15], [12, 5]).act('power:pow.arcane.arcane-bolt', 'A');
    expect(last(t).dis).toEqual([]);
  });
  it('pot.t3.potion-of-evasion (4248): the user\'s own acid counts as the first area', () => {
    const t = open([D('potion-of-evasion'), D('acid')], {}, ['A.B.....']);
    t.act('item:0').dice([6, 3], [6, 3]).act('item:1', { at: [1, 0] });
    expect([lost(t, 'A'), lost(t, 'B', 40)]).toEqual([0, 6]);
  });
  it('pot.t3.potion-of-fire-giants-strength (4249): beside a Hill Giant\'s only +5 counts (4177)', () => {
    const t = open(['pot.t2.potion-of-hill-giants-strength', D('potion-of-fire-giants-strength')]);
    t.act('item:0').act('item:1');
    expect(mod(t, 'A', 'STR')).toBe(8);
  });
  it('pot.t3.potion-of-gaseous-form (4250): not even an adjacent enemy may aim at them, an ally may, and no Reflex Attack', () => {
    const t = open([D('potion-of-gaseous-form'), LS], { B: foe([LS]), C: hero([E('stone-salve')], { hp: 5 }) }, ['BA......', '..C.....', '........', '........'], {}, hero([D('potion-of-gaseous-form'), LS], { hp: 5 }));
    t.act('item:0').end().start('B');
    expect(t.no('attack:0', 'A')).toBeTruthy();
    t.say('react.reflex').move(0, 3);
    expect(lost(t, 'B', 40)).toBe(0);
    t.end().start('C');
    expect(t.no('item:0', 'A')).toBe(null);
  });
  it('pot.t3.potion-of-greater-arcane-strikes (4251): the blow that is Dodged was the next one', () => {
    const t = open([D('potion-of-greater-arcane-strikes'), LS], { B: foe([], { ap: 9 }) });
    t.act('item:0').say('react.dodge').act('attack:0', 'B');
    t.dice([10, 5], [10, 5]).act('attack:0', 'B');
    expect(dealt(t)).toBe(8);
  });
  it('pot.t3.potion-of-heroism (4252): Temporary HP do not add up, nor the +2 with that of Fine Fettle (4177)', () => {
    const t = open([D('potion-of-heroism')], {}, ['AB'], {}, hero([D('potion-of-heroism')], { thp: 5 })).act('item:0');
    expect(t.u('A').thp).toBe(12);
    // Of Fine Fettle and Heroism only one +2 counts.
    const u = open([D('potion-of-heroism'), E('draught-of-fine-fettle')]);
    u.act('item:0').act('item:1', 'A');
    expect(sum(u.s, 'check', u.id('A'))).toBe(2);
  });
  it('pot.t3.potion-of-spellward (4253): an ally\'s Power does not use it up, and Faith Shielding gives the Check Advantage', () => {
    const items = [D('potion-of-spellward'), E('potion-of-faith-shielding')];
    const t = open(items, { B: mage(['arcane-bolt'], [], { side: 1 }), C: mage([], ['scr.arcane.t2.scroll-of-fireball']) }, ['A......B', '.......C']);
    t.act('item:0').act('item:1').end().start('C').dice([20, 15], [20, 15], [6, 2], [6, 2], [6, 2]).act('item:0', { at: [0, 0] });
    // The scroll of an ally: 2 + 2 + 2, halved, and the ward is still there.
    expect([lost(t, 'A'), t.left]).toEqual([3, 0]);
    t.end().start('B').dice([20, 15], [20, 2], [20, 18]).act('power:pow.arcane.arcane-bolt', 'A');
    expect([lost(t, 'A'), t.left]).toEqual([3, 0]);
  });
  it('pot.t3.potion-of-shadow-teleportation (4254): an occupied space is no destination, and the user may stand in Cover', () => {
    const t = open([D('potion-of-shadow-teleportation')], { C: hero(), B: foe() }, ['...A......BcC...'], {});
    expect(t.no('item:0')).toBeTruthy();
    const u = open([D('potion-of-shadow-teleportation')], { C: hero(), B: foe() }, ['cA........BcC...']).move(0, 0);
    expect(u.no('item:0')).toBe(null);
    u.stop = true; u.act('item:0');
    const at = u.ask!.options!.map((o) => (o as unknown as { sq: number }).sq);
    expect([at.includes(u.sq(10, 0)), at.includes(u.sq(12, 0)), at.includes(u.sq(11, 1))]).toEqual([false, false, true]);
  });
  it('pot.t3.potion-of-spider-climb (4255): a climb of 3" costs its inches and no Check', () => {
    const t = open([D('potion-of-spider-climb')], {}, ['A3.....B']);
    t.act('item:0').dice().move(1, 0);
    expect(t.u('A').sq).toBe(t.sq(1, 0));
  });
  it('pot.t3.potion-of-superior-healing (4256): never above the maximum, and nothing for a Cursed user', () => {
    const t = open([D('potion-of-superior-healing')], {}, ['AB'], {}, hero([D('potion-of-superior-healing')], { hp: 18 }));
    t.dice([6, 6], [6, 6], [6, 6]).act('item:0', 'A');
    expect(t.u('A').hp).toBe(t.u('A').hpMax);
    const u = open([], {}, ['AB'], {}, hero([D('potion-of-superior-healing')], { hp: 3, cond: { cursed: true } }));
    u.act('item:0', 'A');
    expect(u.u('A').hp).toBe(3);
  });
});

describe('Tier 4', () => {
  it('pot.t4.draught-of-fine-fettle (4262): a Knocked Out ally is back with all HP and without Prone, a Cursed one too', () => {
    const t = open([E('draught-of-fine-fettle')], { C: hero([], { hp: 0, cond: { knockedOut: true, prone: true, cursed: true, slowed: true } }) }, ['AC..B...']);
    t.act('item:0', 'C');
    expect([t.u('C').hp, conds(t, 'C')]).toEqual([20, []]);
  });
  it('pot.t4.oil-of-etherealness (4263): a Move passes through a wall and does not end in it, a Shift before the oil does not pass', () => {
    const t = open([E('oil-of-etherealness')], {}, ['A#..B...', '.#......', '.#......']);
    expect(t.no('shift', [2, 0])).toBeTruthy();
    t.act('item:0');
    expect(t.no('move', [1, 0])).toBeTruthy();
    t.move(2, 0);
    expect(t.u('A').sq).toBe(t.sq(2, 0));
  });
  it('pot.t4.oil-of-greater-arcane-vestment (4264): no rider of a slashing Critical Hit, and no Deadly die', () => {
    for (const w of [LS, 'wpn.morningstar']) {
      const t = open([E('oil-of-greater-arcane-vestment'), 'arm.gambeson'], { B: foe([w]) });
      const die = w === LS ? 10 : 8;
      t.act('item:0').end().start('B').dice([die, die], [3, 1]).act('attack:0', 'A');
      expect([conds(t, 'A'), t.left]).toEqual([[], 0]);
    }
  });
  it('pot.t4.oil-of-sharpness (4265): beside Rage only the higher bonus of the type counts (4177)', () => {
    const t = open([E('oil-of-sharpness'), E('potion-of-rage'), LS]);
    t.act('item:0', { o: [2] }).act('item:1').dice([10, 5]).act('attack:0', 'B');
    expect(dealt(t)).toBe(12);
  });
  it('pot.t4.potion-of-broodguard-transformation (4266): its +4 STR does not add to the Fire Giant\'s +5', () => {
    const t = open([E('potion-of-broodguard-transformation'), D('potion-of-fire-giants-strength')]);
    t.act('item:0').act('item:1');
    expect(mod(t, 'A', 'STR')).toBe(8);
  });
  it('pot.t4.potion-of-cloud-giants-strength (4267): with Rage 2 more damage and not 4', () => {
    const t = open([E('potion-of-cloud-giants-strength'), E('potion-of-rage'), LS]);
    t.act('item:0').act('item:1').dice([10, 5]).act('attack:0', 'B');
    expect(dealt(t)).toBe(5 + 9 + 2);
  });
  it('pot.t4.potion-of-faith-shielding (4268): the user\'s own Casting Check has no Advantage', () => {
    const it_ = [E('potion-of-faith-shielding')];
    const t = open(it_, {}, ['A...B...'], {}, mage(['arcane-bolt'], it_));
    t.act('item:0').dice([20, 15], [12, 5]).act('power:pow.arcane.arcane-bolt', 'B');
    expect([dealt(t), t.left]).toEqual([5 + 2, 0]);
  });
  it('pot.t4.potion-of-flying (4269): ranged attacks have the 2 more, and it counts movement made before the drink', () => {
    const t = open([E('potion-of-flying'), LB], {}, ['A........B..']);
    t.move(4, 0).act('item:0').dice([8, 5]).act('attack:0', 'B');
    expect(dealt(t)).toBe(10);
  });
  it('pot.t4.potion-of-immunity (4270): a condition that is already there ends (R-94, owner), against Prone a Trip has no effect (owner, D-157), and poison damage takes Poisoned with it', () => {
    const t = open([], {}, ['AB'], {}, hero([E('potion-of-immunity')], { cond: { slowed: true } }));
    t.say('The Slowed condition').act('item:0');
    expect(conds(t, 'A')).toEqual([]);
    const u = open([E('potion-of-immunity')]);
    u.say('The Prone condition').act('item:0').end().start('B');
    expect(u.no('trip:-1', 'A')).toBeNull();
    u.dice([20, 20], [20, 19]).act('trip:-1', 'A', { opts: ['STR'] });
    expect(conds(u, 'A')).toEqual([]);
    const w = open([E('potion-of-immunity')]);
    w.say('Poison damage').act('item:0');
    give(w, 'A', 'poisoned', 'slowed');
    expect(conds(w, 'A')).toEqual(['slowed']);
  });
  it('pot.t4.potion-of-invisibility (4271): a Trip keeps it, a harmful Power ends it', () => {
    const t = open([E('potion-of-invisibility')]);
    t.act('item:0').act('trip:-1', 'B');
    expect(conds(t, 'A')).toEqual(['invisible']);
    const it_ = [E('potion-of-invisibility')];
    const u = open(it_, {}, ['A...B...'], {}, mage(['arcane-bolt'], it_));
    u.act('item:0').dice([20, 15], [12, 5]).act('power:pow.arcane.arcane-bolt', 'B');
    expect(conds(u, 'A')).toEqual([]);
  });
  it('pot.t4.potion-of-longevity (4272): an area Power is halved as well, and the Temporary HP go first', () => {
    const t = open([E('potion-of-longevity')], { B: mage(['fireball'], [], { side: 1 }) }, ['A......B']);
    t.act('item:0').end().start('B').dice([20, 15], [6, 3], [6, 3], [6, 3]).act('power:pow.arcane.fireball', { at: [0, 0] } as never);
    expect([t.u('A').thp, t.u('A').hp]).toEqual([7, 20]);
  });
  it('pot.t4.potion-of-polymorph (4273): the bite is a melee weapon attack for Rage and Arcane Strikes, and only Beasts to LVL 4 are offered', () => {
    const t = table({ rows: ['.....', '.....', '..A..', '...B.', '.....'], who: { A: hero([E('potion-of-polymorph'), D('potion-of-greater-arcane-strikes'), LS, 'shd.wooden-shield']), B: foe([LS]) } }).set((s) => { for (const u of s.units) delete u.x?.martial; }).start('A');
    t.stop = true;
    t.act('item:0');
    const ids = t.ask!.options!.map((o) => o.id);
    expect(ids.length).toBeGreaterThan(3);
    for (const i of ids) expect(DB.profile(i.split('|')[0]).lvl).toBeLessThanOrEqual(4);
    t.answer('mon.dire-wolf|mon.dire-wolf.bite');
    while (t.ask?.point === 'square') t.answer(t.ask.options![0].id);
    t.stop = false;
    t.act('item:1').act('nat:mon.dire-wolf.bite', 'B');
    expect(Object.keys((t.evs('damage').at(-1) as unknown as { by?: Record<string, number>; type: string }).by ?? {}).join() || (t.evs('damage').at(-1) as unknown as { type: string }).type).toBe('arcane');
    t.end().start('B').act('attack:0', 'A');
    expect(asked(t, /block|parry/)).toBe(false);
  });
  it('pot.t4.potion-of-protection-from-arrows (4274): the +4 AV does not add to Barkskin, and a Monster archer counts (R-131)', () => {
    const t = open([E('potion-of-protection-from-arrows'), D('potion-of-barkskin')], { B: foe([LB]) }, ['A....B..']);
    t.act('item:0').act('item:1').end().start('B').dice([8, 7]).act('attack:0', 'A');
    // 7 + DEX 3, less 4 AV, is 6, halved.
    expect(lost(t, 'A')).toBe(3);
    const u = open([E('potion-of-protection-from-arrows')], { W: { m: 'mon.forsaken-archer' } }, ['A.....W.']);
    u.act('item:0').dice([10, 4], [10, 4], [10, 4]).end().start('W');
    expect(lost(u, 'A')).toBe(4);
  });
  it('pot.t4.potion-of-protection-from-poison (4275): poison and necrotic damage are nothing, other damage is', () => {
    const t = open([E('potion-of-protection-from-poison'), 'pot.t1.poison-smoke'], {}, ['A...B...'], {}, hero([E('potion-of-protection-from-poison'), 'pot.t1.poison-smoke']));
    t.act('item:0').act('item:1', { at: [1, 0] });
    expect(lost(t, 'A')).toBe(0);
    give(t, 'A', 'cursed');
    expect(conds(t, 'A')).toEqual(['cursed']);
  });
  it('pot.t4.potion-of-rage (4276): no more damage with a bow', () => {
    const t = open([E('potion-of-rage'), LB], {}, ['A...B...']);
    t.act('item:0').dice([8, 5]).act('attack:0', 'B');
    expect(dealt(t)).toBe(8);
  });
  it('pot.t4.potion-of-superior-blindsight (4277): 18" is within and 19" is not, and a visible target gives no Advantage', () => {
    const at = (n: number): Table => open([E('potion-of-superior-blindsight'), LB], { B: foe([], { cond: { invisible: true } }) }, [`A${'.'.repeat(n - 1)}B`]).act('item:0');
    expect([at(18).no('attack:0', 'B'), at(19).no('attack:0', 'B') === null]).toEqual([null, false]);
    const t = open([E('potion-of-superior-blindsight'), LB], {}, ['A...B...']);
    t.act('item:0').act('attack:0', 'B');
    expect(last(t).adv).toEqual([]);
  });
  it('pot.t4.potion-of-superior-blindsight (4277): whoever is Hidden in Darkness is aimed at without Cover, and with Advantage', () => {
    const t = open([E('potion-of-superior-blindsight'), LB], { B: foe([], { cond: { hidden: true } }) }, ['A......B'], { dark: true });
    t.act('item:0').act('attack:0', 'B');
    expect([last(t).adv.length > 0, last(t).dis]).toEqual([true, []]);
  });
  it('pot.t4.potion-of-superior-darkvision (4278): no Cover from Darkness to 24", and beyond it as before', () => {
    const at = (n: number, on: boolean): string[] => { const t = open([E('potion-of-superior-darkvision'), LB], {}, [`A${'.'.repeat(n - 1)}B`], { dark: true }); if (on) t.act('item:0'); t.act('attack:0', 'B'); return last(t).dis; };
    expect(at(10, false).join()).toMatch(/Cover/i);
    expect(at(10, true)).toEqual([]);
    const t = open([E('potion-of-superior-darkvision')], {}, ['AB'], { dark: true }).act('item:0');
    expect(sum(t.s, 'darkvision', t.id('A'))).toBe(24);
  });
  it('pot.t4.potion-of-superior-arcane-strikes (4279): beside the Greater one only the 5 count (4177)', () => {
    const t = open([D('potion-of-greater-arcane-strikes'), E('potion-of-superior-arcane-strikes'), LS]);
    t.act('item:0').act('item:1').dice([10, 5]).act('attack:0', 'B');
    expect(dealt(t)).toBe(13);
    t.dice([10, 5], [10, 5]).act('attack:0', 'B');
    expect(dealt(t)).toBe(13);
    t.dice([10, 5], [10, 5]).act('attack:0', 'B');
    expect(dealt(t)).toBe(8);
  });
  it('pot.t4.potion-of-speed (4280): the 3" reach a listed Fly Speed (R-220)', () => {
    const t = open([E('potion-of-speed'), E('potion-of-flying')]);
    t.act('item:1');
    const was = speedOf(t.s, t.u('A'), 'fly');
    t.act('item:0');
    expect(speedOf(t.s, t.u('A'), 'fly') - was).toBe(6);
  });
  it('pot.t4.stone-salve (4281): a Knocked Out ally gets the HP, and other conditions stay', () => {
    const t = open([E('stone-salve')], { C: hero([], { hp: 0, cond: { knockedOut: true, prone: true, slowed: true } }) }, ['AC..B...']);
    t.dice([6, 4]).act('item:0', 'C');
    expect([t.u('C').hp, conds(t, 'C').includes('slowed'), conds(t, 'C').includes('knockedOut')]).toEqual([4, true, false]);
  });

  // The second auditor's tests, of the entries that the first one corrected.
  it('pot.t4.draught-of-fine-fettle (4262): the +2 is the higher of two potions, Hidden and Wounds are not removed, and the enemy gets nothing', () => {
    const t = open([E('draught-of-fine-fettle'), D('potion-of-heroism')], { C: hero([], { hp: 1, cond: { bleeding: true, blinded: true, burning: true, frightened: true, immobilized: true, prone: true, silenced: true, sleeping: true, weakened: true, poisoned: 6 } }) }, ['A.......', '.C...B..']);
    t.set((s) => { s.units[t.id('C')].wounds = 2; }).act('item:0', 'C');
    expect([t.u('C').hp, t.u('C').wounds, conds(t, 'C'), sum(t.s, 'check', t.id('C'))]).toEqual([20, 2, [], 2]);
    const u = open([E('draught-of-fine-fettle'), D('potion-of-heroism')], {}, ['A......B'], {}, hero([], { hp: 5, cond: { slowed: true, invisible: true }, rec: { items: bag([E('draught-of-fine-fettle'), D('potion-of-heroism')]) } }));
    u.act('item:1').act('item:0', 'A');
    expect([u.u('A').hp, u.u('A').thp, conds(u, 'A'), sum(u.s, 'check', u.id('A'))]).toEqual([20, 12, ['invisible'], 2]);
  });
  it('pot.t4.potion-of-protection-from-arrows (4274): thrown attacks count, Barkskin still guards in melee, and it ends with the round', () => {
    const t = open([E('potion-of-protection-from-arrows'), D('potion-of-barkskin')], { B: foe(['wpn.dagger', LS]) }, ['AB......']);
    // The melee attack meets only Barkskin: 7 + 3 - 3 is 7.
    t.act('item:0').act('item:1').end().start('B').dice([8, 7]).act('attack:1', 'A');
    expect(lost(t, 'A')).toBe(7);
    const u = open([E('potion-of-protection-from-arrows')], { B: foe(['wpn.handaxe']) }, ['A...B...']);
    // 3 + 3 - 4 is 2, halved.
    u.act('item:0').end().start('B').dice([6, 3]).act('attack:0:thrown', 'A');
    expect(lost(u, 'A')).toBe(1);
    const v = open([E('potion-of-protection-from-arrows')], { B: foe([LB]) }, ['A....B..']);
    v.act('item:0').end().round().start('B').dice([8, 6]).act('attack:0', 'A');
    expect(lost(v, 'A')).toBe(9);
  });
  it('pot.t4.potion-of-protection-from-arrows (4274): a ranged Power meets no +4 AV, only Resistance', () => {
    const t = open([E('potion-of-protection-from-arrows')], {}, ['A.....B.']);
    const ask = (k: 'power' | 'attack', ranged: boolean) => sum(t.s, 'av', t.id('A'), { src: { k, tg: [t.id('A')], rng: ranged } } as never);
    t.act('item:0');
    expect(ask('power', true)).toBe(0);
    expect(sum(t.s, 'av', t.id('A'))).toBe(0);
  });
  it('pot.t4.potion-of-superior-blindsight (4277): whoever was Hidden in Darkness beyond 18" gives Advantage once the user has come near', () => {
    const t = open([E('potion-of-superior-blindsight'), LB], { B: foe([], { cond: { hidden: true } }) }, ['A' + '.'.repeat(19) + 'B...'], { dark: true });
    t.act('item:0');
    expect(t.no('attack:0', 'B')).toBeTruthy();
    t.move(4, 0).act('attack:0', 'B');
    expect([last(t).adv.length > 0, last(t).dis]).toEqual([true, []]);
  });
  it('pot.t4.potion-of-superior-blindsight (4277): who has given themselves away by an attack still has the Cover of Darkness that it ignores (D-383, owner)', () => {
    const t = open([E('potion-of-superior-blindsight'), LB], { B: foe([LB], { cond: { hidden: true } }) }, ['A......B'], { dark: true });
    t.act('item:0').end().start('B').act('attack:0', 'A').end().start('A').act('attack:0', 'B');
    expect(last(t).adv).toEqual(['Potion of Superior Blindsight']);
  });
  it('pot.t4.potion-of-superior-blindsight (4277): Hidden behind Cover Terrain, with Advantage against Disadvantage, and over with the round', () => {
    const t = open([E('potion-of-superior-blindsight'), LB], { B: foe([], { cond: { hidden: true } }) }, ['A.....cB']);
    expect(t.no('attack:0', 'B')).toBeTruthy();
    t.act('item:0').act('attack:0', 'B');
    expect([last(t).adv.length > 0, last(t).dis.join()]).toEqual([true, expect.stringMatching(/Cover/i)]);
    const u = open([E('potion-of-superior-blindsight'), LB], { B: foe([], { cond: { invisible: true } }) }, ['A......B']);
    u.act('item:0').end().round().start('A');
    expect(u.no('attack:0', 'B')).toBeTruthy();
  });
  it('pot.t4.potion-of-superior-blindsight (4277): the Cover of smoke is ignored, and gives Advantage, Hidden or not (D-383, owner), and other Cover stays', () => {
    const SMOKE = 'pot.t1.smokestick';
    const smoky = (gap: number): Table => {
      const t = open([E('potion-of-superior-blindsight'), LB], { B: foe([SMOKE]) }, ['A' + '.'.repeat(gap - 1) + 'B' + '.'.repeat(5)]);
      return t.end().start('B').act('item:0').end().start('A');
    };
    const plain = smoky(8);
    plain.act('attack:0', 'B');
    expect(last(plain).dis.join()).toMatch(/Cover/i);
    const t = smoky(8);
    t.act('item:0').act('attack:0', 'B');
    expect([last(t).dis, last(t).adv]).toEqual([[], ['Potion of Superior Blindsight']]);
    const u = smoky(8);
    give(u, 'B', 'hidden').act('item:0').act('attack:0', 'B');
    expect([last(u).dis, last(u).adv.length > 0]).toEqual([[], true]);
    // The damage has ended Hidden, and the smoke is still there.
    u.act('attack:0', 'B');
    expect(last(u).adv).toEqual(['Potion of Superior Blindsight']);
  });
  it('pot.t4.potion-of-superior-blindsight (4277): the smoke round a target is ignored, but not Cover Terrain or a combatant in the way', () => {
    const dis = (row: string, drunk = true): string => {
      const t = open([E('potion-of-superior-blindsight'), LB], { C: foe(['pot.t1.smokestick']), ...(row.includes('F') ? { F: foe() } : {}) }, [row, '.'.repeat(row.length), '.'.repeat(row.length), '..........C' + '.'.repeat(row.length - 11), ...Array(3).fill('.'.repeat(row.length))]);
      t.end().start('C').act('item:0').end().start('A');
      if (drunk) t.act('item:0');
      return last(t.act('attack:0', 'B')).dis.join();
    };
    expect(dis('A.........B.', false)).toMatch(/Cover/i);
    expect(dis('A.........B.')).toBe('');
    expect(dis('A........cB.')).toMatch(/Cover/i);
    expect(dis('A....F....B.')).toMatch(/Cover/i);
  });
  it('pot.t4.potion-of-superior-blindsight (4277): whoever leaves the smoke for open ground loses Hidden, and so the Advantage against them', () => {
    const t = open([E('potion-of-superior-blindsight'), LB], { B: foe(['pot.t1.smokestick']) }, ['A.......B.........', ...Array(4).fill('.'.repeat(18))]);
    t.end().start('B').act('item:0').end().start('A');
    give(t, 'B', 'hidden').act('item:0');
    expect(conds(t, 'B')).toEqual(['hidden']);
    t.end().start('B').move(13, 0);
    expect(conds(t, 'B')).toEqual([]);
  });
});

describe('sweep 2', () => {
  it('sweep 2 pot.t4.potion-of-superior-blindsight (4277): a Power finds the Invisible to 18" and not at 19", and its damage roll has no Advantage, for it is no attack', () => {
    const at = (n: number): Table => open([], { B: foe([], { cond: { invisible: true } }) }, [`A${'.'.repeat(n - 1)}B`], {}, mage(['arcane-bolt'], [E('potion-of-superior-blindsight')])).act('item:0');
    const no = (t: Table): string | null => t.no('power:pow.arcane.arcane-bolt', 'B');
    expect([no(at(18)), no(at(19)) === null]).toEqual([null, false]);
    const t = at(8).dice([20, 15], [12, 5]).act('power:pow.arcane.arcane-bolt', 'B');
    expect([last(t).adv, t.left]).toEqual([[], 0]);
  });
  it('sweep 2 pot.t4.potion-of-superior-blindsight (4277): a Blinded user aims at 18" without the Disadvantage, and Blocking Terrain still blocks', () => {
    const go = (row: string): Table => open([E('potion-of-superior-blindsight'), LB], {}, [row], {}, hero([E('potion-of-superior-blindsight'), LB], { cond: { blinded: true } }));
    const t = go(`A${'.'.repeat(17)}B`);
    expect(t.no('attack:0', 'B')).not.toBeNull();
    t.act('item:0').act('attack:0', 'B');
    expect(last(t).dis).toEqual([]);
    expect(go('A..#...B').act('item:0').no('attack:0', 'B')).not.toBeNull();
  });
});
