// Objects on the battlefield: carrying, claiming, contesting, objects with HP, rules attached to an object, Interact with a combatant or from
// afar, tallies and shared limits, and the machinery that scenarios share. Every number is a line of the manuscript.
// Requests, by the lines in the names of the tests: heroes.2 (2181), heroes.5 (2183), heroes.41 (3268, 15570), gear.17 (4653, 4167), consumables.35
// (4505, 4605), powers-1.33 (5477, 4489), and scenarios.5 (11215), .6 (12221, 14005), .7 (11023), .8 (11025), .9 (12534, 13017), .11 (11291, 13524),
// .12 (11460, 12453), .13 (11221, 14005), .15 (11029, 12371), and .42 (13333, 11189, 13869). The rest of .10 and .42 is in voc-adventure.test.ts.
import { beforeAll, describe, expect, it } from 'vitest';
import { C, legal, ready, table, type Table } from '../kit.ts';
import { cloneState } from '../../src/engine/clone.ts';
import { compile } from '../../src/engine/expr.ts';
import { ctx, type Ctx } from '../../src/engine/flow.ts';
import { lookCtx } from '../../src/engine/target.ts';
import { darkAt, G2, hasLos } from '../../src/engine/space.ts';
import { sum } from '../../src/engine/query.ts';
import type { ActSpec, Obj, Op, RuleSpec } from '../../src/engine/types.ts';
import { addObj } from '../../src/scenarios/objects.ts';

const ID = 'fx.voc-objects.';
let n = 0;
const rule = (name: string, spec: RuleSpec): string => { const id = ID + name; if (!C.rules.has(id)) C.addRule(id, id, { name, ...spec }); return id; };
type One = Record<string, unknown>;
type Abs = [number, number, number, number];
const hero = (x: One = {}, ab: Abs = [0, 0, 0, 0]): One => ({ plain: ab, ap: 3, ...x });
const foe = (x: One = {}): One => ({ plain: [0, 0, 0, 0], side: 1, ap: 3, ...x });
const wolf = (x: One = {}): One => ({ m: 'mon.dire-wolf', ...x });
const put = (rows: string[], who: Record<string, One>, x: One = {}): Table => table({ rows, who, ...x } as never);
/** Runs ops as an effect of `who` that comes from the entry `ent`. */
const run = (t: Table, who: string, ops: Op[], x: Partial<Ctx> = {}, ent = `${ID}p${n++}`): Table => {
  C.addProg(`${ent}#do`, ent, ops);
  const u = who ? t.id(who) : -1;
  return t.run((g) => g.push('prog', { c: ctx({ self: u, tgt: u, by: u, own: u, ent, ...x }), ps: [{ p: `${ent}#do`, i: 0 }] }));
};
/** Why the loader refuses these ops, or null. */
const refused = (ops: unknown[]): string | null => { try { C.addProg(`${ID}bad${n++}#do`, `${ID}bad`, ops as Op[]); return null; } catch (e) { return (e as Error).message; } };
/** A rule with one ability, and the button for it. */
const act = (name: string, a: Omit<ActSpec, 'id'>, more: RuleSpec = {}): { r: string; go: string } => { const r = rule(name, { ...more, acts: [{ id: 'go', name, ...a }] }); return { r, go: `ability:${r}#act.go` }; };
const obj = (t: Table, key: string): Obj => { const o = t.s.objs.find((x) => x.key === key); if (!o) throw new Error(`No object ${key}`); return o; };
/** The button for an Interact with an object, by a part of the act's path. */
const on = (t: Table, key: string, how = ''): string => { const o = obj(t, key), h = (o.acts ?? []).find((x) => x.endsWith(how)); return `interact:${o.id}:${h}`; };
const body = (t: Table, key: string): string => t.s.units[obj(t, key).body![0]].id as unknown as string;
const hpOf = (t: Table, key: string): number => t.s.units[obj(t, key).body![0]].hp;
const lost = (t: Table, who: string): number => t.u(who).hpMax - t.u(who).hp;
const has = (t: Table, who: string, c: string): boolean => t.u(who).cond.some((x) => x.c === c);
const at = (t: Table, who: string): [number, number] => { const { sq } = t.u(who), w = t.s.map.w; return [sq % w, (sq / w) | 0]; };
/** Are there any left of this item? */
const owns = (t: Table, who: string, e: string): boolean => t.u(who).items.some((i) => i.e === e && i.q > 0);
const dark = (t: Table, x: number, y: number): boolean => darkAt(t.s, t.sq(x, y)) > 0;
const says = (t: Table, e: string, who: string, x: Partial<Ctx> = {}): unknown => compile(e)(lookCtx(t.s, ctx({ self: t.id(who), own: t.id(who), ...x })));
const buttons = (t: Table): string[] => legal.actions(t.s, t.s.ask!.u).filter((x) => !x.no).map((x) => x.id);
const coins = (t: Table, side = 0): number => t.s.parties[side]!.coins.reduce((n, c) => n + c.n, 0);

const DART = 'pow.arcane.arcane-dart';
beforeAll(async () => {
  await ready();
  if (!C.powers.has(DART)) C.addPower(DART, { id: DART, target: [{ t: 'unit', who: 'any', range: 12 }], do: [{ op: 'damage', to: 't0', roll: '1d4', type: 'arcane' }] });
});

/* ------------------------------------------------- objects that are placed */

describe('objects that a combatant places', () => {
  // 4653: a carried or placed Light Source with Aura 4" while unhooded. Hooding costs [0 AP].
  const LAMP: Op[] = [{ op: 'object', how: 'place', at: 't0', key: 'lamp', item: true, light: 4, rule: { name: 'Lantern', acts: [{ id: 'hood', name: 'Hood', cost: { ap: 0 }, do: [{ op: 'object', how: 'set', x: { out: "1 - o('out')" } }] }] } }];
  it('an item placed from the bag shines, can be put out, and is picked up again (4653)', () => {
    const t = put(['A...........B'], { A: hero({ rec: { items: [{ e: 'gear.lantern', q: 1 }] } }), B: foe() }, { dark: true });
    run(t, 'A', LAMP, { sel: [{ sq: [t.sq(1, 0)] }] } as never, 'gear.lantern');
    expect(owns(t, 'A', 'gear.lantern')).toBe(false);
    expect(obj(t, 'lamp').sq).toBe(t.sq(1, 0));
    expect([dark(t, 5, 0), dark(t, 6, 0)]).toEqual([false, true]);
    t.start('A').act(on(t, 'lamp', 'hood'));
    expect(dark(t, 5, 0)).toBe(true);
    expect(t.u('A').ap).toBe(3);
    t.act(on(t, 'lamp', 'take'));
    expect(t.u('A').ap).toBe(2);
    expect(owns(t, 'A', 'gear.lantern')).toBe(true);
    expect(t.s.objs[0].gone).toBe(true);
  });
  // 4167: "Place the Pavise touching your space. While deployed, it is Cover Terrain ... A deployed Pavise can be picked up by you or an adjacent ally with Interact [1 AP]."
  it('a Pavise is Cover Terrain while it stands, and its owner or an ally takes it back (4167)', () => {
    const t = put(['A.C.', '.B..'], { A: hero({ rec: { items: [{ e: 'shd.pavise', q: 1 }] } }, [4, 0, 0, 0]), B: foe(), C: hero() });
    const PAVISE: Op[] = [{ op: 'object', how: 'place', at: 't0', key: 'pavise', item: true, terrain: { type: 1 }, rule: { name: 'Pavise', acts: [{ id: 'take', name: 'Pick up', cost: { ap: 1 }, if: 'allyOrSelf(own, self)', do: [{ op: 'object', how: 'take' }] }] } }];
    expect(t.u('A').items.find((i) => i.e === 'shd.pavise')?.slot).toBe('off');
    run(t, 'A', PAVISE, { sel: [{ sq: [t.sq(1, 0)] }] } as never, 'shd.pavise');
    expect(owns(t, 'A', 'shd.pavise')).toBe(false);
    expect(G2(t.s).type[t.sq(1, 0)]).toBe(1);
    // An enemy next to it has no way to take it.
    t.start('B');
    expect(buttons(t).some((b) => b.startsWith('interact:'))).toBe(false);
    t.end().start('C').act(on(t, 'pavise', 'take'));
    expect(owns(t, 'C', 'shd.pavise')).toBe(true);
    expect(G2(t.s).type[t.sq(1, 0)]).toBe(0);
    expect(t.s.patches).toHaveLength(0);
  });
  // 4639: "The first time a combatant opens, moves, or moves through that object, the bell rings: each Resting Monster Group with at least one Monster within 20 inches of the bell immediately becomes Awake, then remove the bell."
  const RING: Op[] = [{ op: 'wake', who: 'self', r: 20, at: 'obj' }, { op: 'object', how: 'remove' }];
  const BELL: Op[] = [{ op: 'object', how: 'place', at: 't0', key: 'bell', kind: 'bell', name: 'Bell', pass: true, rule: { name: 'Bell', on: [{ at: 'interacted', who: 'any', within: 1, if: "e('kind') == 'chest'", do: RING }, { at: 'enters', who: 'any', within: 0, do: RING }] } }];
  it('a bell hears that the chest beside it is opened, or that someone walks through, once (4639)', () => {
    const board = ['A......................', '......................W', 'B......................'];
    const who = { A: hero(), B: hero(), W: wolf({ asleep: true }) };
    const t = put(board, who);
    t.run((g) => { addObj(g, { at: t.sq(1, 1), kind: 'chest', name: 'Treasure Chest', key: 'chest', rolls: { n: 1 } }); });
    run(t, 'A', BELL, { sel: [{ sq: [t.sq(2, 1)] }] } as never, 'gear.bell');
    expect(t.s.groups[0].awake).toBe(false);
    // W is 20 inches from the bell. Opening the chest rings it.
    t.start('A').free().act(on(t, 'chest'));
    expect(t.s.groups[0].awake).toBe(true);
    expect(obj(t, 'bell').gone).toBe(true);
    const far = put(['A.......................', '.......................W', 'B.......................'], who);
    run(far, 'A', BELL, { sel: [{ sq: [far.sq(2, 1)] }] } as never, 'gear.bell');
    far.start('B').move(1, 2);
    // Beside it nothing happens, and through it the bell rings. This wolf is 21 inches away.
    expect(obj(far, 'bell').gone).toBeUndefined();
    far.move(3, 1, [2, 1]);
    expect(obj(far, 'bell').gone).toBe(true);
    expect(far.s.groups[0].awake).toBe(false);
  });
});

/* --------------------------------------- Interact from afar, keys, and hands */

describe('Interact from a distance', () => {
  const LEVER: RuleSpec = { name: 'Lever', acts: [{ id: 'pull', name: 'Pull', cost: { ap: 1 }, do: [{ op: 'tally', key: 'pulled' }] }] };
  const lever = (t: Table, x: number, y: number, more: One = {}): Table => { C.rules.has(`${ID}lever`) || C.addRule(`${ID}lever`, `${ID}lever`, LEVER); return t.run((g) => { addObj(g, { at: t.sq(x, y), kind: 'lever', name: 'Lever', key: 'lever', rule: `${ID}lever`, ...more }); }); };
  // 2181: "you may Interact with hazards, levers, and floor plates from 1 inch farther away".
  it('interactReach lets the holder reach levers and hazards 1" farther, and nothing else (2181)', () => {
    const r = rule('pole', { mods: [{ q: 'interactReach', v: 1, if: "o('kind') == 'lever' || o('kind') == 'hazard' || o('kind') == 'plate'" }] });
    const t = lever(put(['A.....', '..B...'], { A: hero({ rules: [r] }), B: hero() }), 2, 0);
    t.run((g) => { addObj(g, { at: t.sq(0, 2), kind: 'chest', name: 'Chest', key: 'chest', rolls: {} }); });
    t.start('A').act(on(t, 'lever'));
    expect(says(t, "tally('pulled')", 'A')).toBe(1);
    // The chest is as far away, and is no lever.
    expect(t.no(on(t, 'chest'))).not.toBeNull();
    const far = lever(put(['A.....'], { A: hero({ rules: [r] }) }), 3, 0).start('A');
    expect(far.no(on(far, 'lever'))).not.toBeNull();
    const bare = lever(put(['A.....'], { A: hero() }), 2, 0).start('A');
    expect(bare.no(on(bare, 'lever'))).not.toBeNull();
  });
  // 2183: "Use on one adjacent locked non-magical door, chest, or mechanism. Roll 1d6. On 1-5, it opens. On 6, the key fails and cannot be used on that object again this adventure."
  it('an ability chooses an object by its facts, opens it, and remembers where it failed (2183)', () => {
    const k = act('key', {
      cost: { ap: 1 }, target: [{ t: 'object', range: 1, if: "o('locked') && !o('magic') && !tally('failed', 'object')", label: 'Choose a lock' }],
      do: [{ op: 'table', die: 6, rows: [[1, 5, [{ op: 'object', how: 'set', x: { locked: 0 } }]], [6, 6, [{ op: 'tally', key: 'failed' }]]] }],
    });
    const t = put(['A...', '....'], { A: hero({ rules: [k.r] }) });
    t.run((g) => { for (const [x, y, key, x1] of [[1, 0, 'one', { locked: 1 }], [0, 1, 'two', { locked: 1 }], [1, 1, 'three', { locked: 1, magic: 1 }]] as const) addObj(g, { at: t.sq(x, y), kind: 'door', name: key, key, x: { ...x1 } }); });
    t.start('A').dice([6, 6]).act(k.go, { o: [0] });
    expect(obj(t, 'one').x?.locked).toBe(1);
    expect(t.no(k.go, { o: [0] })).toBe('That object is not legal.');
    expect(t.no(k.go, { o: [2] })).toBe('That object is not legal.');
    t.dice([6, 5]).act(k.go, { o: [1] });
    expect(says(t, "objs('door', 'locked')", 'A')).toBe(2);
    expect(t.no(k.go, { o: [1] })).toBe('That object is not legal.');
  });
  // 5477: "Interact with the target within 8 inches ... pull a lever ... This can never ... complete an objective unless that objective explicitly allows Mage Hand."
  it('`use` is an Interact from afar that completes no objective (5477, 4489)', () => {
    const hand = act('hand', { cost: { ap: 1 }, target: [{ t: 'object', range: 8, if: "!o('locked')" }], do: [{ op: 'object', how: 'use' }] });
    const t = lever(put(['A.........'], { A: hero({ rules: [hand.r] }) }), 8, 0).start('A').act(hand.go, { o: [0] });
    expect(says(t, "tally('pulled')", 'A')).toBe(1);
    // One action, and no more.
    expect(t.u('A').ap).toBe(2);
    expect(t.evs('interact')).toHaveLength(1);
    // Beyond 8 inches it cannot be chosen.
    const far = lever(put(['A.........'], { A: hero({ rules: [hand.r] }) }), 9, 0).start('A');
    expect(far.no(hand.go, { o: [0] })).toBe('That object is not legal.');
    const goal = lever(put(['A.........'], { A: hero({ rules: [hand.r] }) }), 5, 0, { primary: true }).start('A').act(hand.go, { o: [0] });
    expect(says(goal, "tally('pulled')", 'A')).toBe(0);
    const says2 = lever(put(['A.........'], { A: hero({ rules: [hand.r] }) }), 5, 0, { primary: true, x: { hand: 1 } }).start('A').act(hand.go, { o: [0] });
    expect(says(says2, "tally('pulled')", 'A')).toBe(1);
  });
  // 4505: "Choose one unattended non-objective item within 12 inches and LOS. Move it up to 12 inches along a legal path."
  it('an object is moved along a legal path from where it lies (4505)', () => {
    const tk = act('telekinesis', { cost: { ap: 1 }, target: [{ t: 'object', range: 12, if: "!o('goal')" }, { t: 'square', range: 12, path: 0 }], do: [{ op: 'object', how: 'move', at: 't1' }] });
    const t = put(['A....', '.....'], { A: hero({ rules: [tk.r] }) });
    t.run((g) => { addObj(g, { at: t.sq(3, 1), kind: 'crate', name: 'Crate', key: 'crate' }); addObj(g, { at: t.sq(4, 1), kind: 'relic', name: 'Relic', key: 'relic', carry: true }); });
    t.start('A');
    expect(t.no(tk.go, { o: [1] }, [5, 0])).toBe('That object is not legal.');
    // 13 inches from where it lies.
    expect(t.no(tk.go, { o: [0] }, [16, 1])).not.toBeNull();
    t.act(tk.go, { o: [0] }, [15, 1]);
    expect(obj(t, 'crate').sq).toBe(t.sq(15, 1));
    // Behind walls there is no path.
    const shut = put(['A....###', '.....#.#', '.....###'], { A: hero({ rules: [tk.r] }) });
    shut.run((g) => { addObj(g, { at: shut.sq(3, 1), kind: 'crate', name: 'Crate', key: 'crate' }); });
    shut.start('A');
    expect(shut.no(tk.go, { o: [0] }, [6, 1])).not.toBeNull();
    expect(shut.no(tk.go, { o: [0] }, [4, 1])).toBeNull();
  });
  // 4605: "Reveal and mark all hazards in an Aura 6 inches. You may immediately resolve one marked hazard's own Interact procedure if that procedure exists".
  it('Find Hazards reveals, and then uses the procedure of one of them (4605)', () => {
    C.addRule(`${ID}trap`, `${ID}trap`, { name: 'Trap', acts: [{ id: 'disarm', name: 'Disarm', cost: { ap: 1 }, do: [{ op: 'check', who: 'self', ab: 'DEX', pass: [{ op: 'object', how: 'remove' }] }] }] });
    const t = put(['A.........'], { A: hero() });
    t.run((g) => { for (const x of [4, 6, 8]) addObj(g, { at: t.sq(x, 0), kind: 'hazard', name: `Trap ${x}`, key: `trap${x}`, secret: 'Darts', rule: `${ID}trap` }); });
    run(t.dice([20, 12]).say('yes'), 'A', [
      { op: 'object', how: 'reveal', of: 'kind:hazard', if: "dist(self, at('obj')) <= 6" },
      { op: 'may', label: 'Disarm the nearest', do: [{ op: 'object', how: 'use', of: 'nearest:hazard' }] },
    ]);
    expect(t.s.objs.map((o) => [o.known === undefined, !!o.gone])).toEqual([[true, true], [true, false], [false, false]]);
    expect(t.left).toBe(0);
    expect(t.u('A').ap).toBe(3);
  });
});

/* --------------------------------------------------- carried, and by whom */

describe('carrying, claiming, and contesting', () => {
  const MAP = { kind: 'relic', name: 'Survey Map', key: 'map', carry: true };
  /** The rule that every scenario gives to everyone: to put down, and to hand over. */
  const BEARER = { rules: ['core.bearer'] };
  // 13017: "Speed -1 inch while carrying" and 13289: "The -1 SPI penalty applies for as long as the Hero carries it and is removed when the Heart is set down or the Hero is defeated."
  it('`bear` is the rule of whoever carries the object, for as long as they do (13289, 13017)', () => {
    rule('heart', { mods: [{ q: 'spi', v: -1 }, { q: 'speed', v: -1 }] });
    const t = put(['A...', '.B..'], { A: hero(BEARER), B: hero() });
    t.run((g) => { addObj(g, { ...MAP, at: t.sq(1, 0), bear: `${ID}heart` }); });
    t.start('A');
    expect([says(t, 'self.SPI', 'A'), says(t, 'self.spd', 'A')]).toEqual([0, 5]);
    t.act(on(t, 'map', 'take'));
    expect([says(t, 'self.SPI', 'A'), says(t, 'self.spd', 'A')]).toEqual([-1, 4]);
    expect(says(t, "self.bears('map')", 'A')).toBe(true);
    t.act('ability:core.bearer#act.give', 'B');
    expect([says(t, 'self.SPI', 'A'), says(t, 'self.SPI', 'B')]).toEqual([0, -1]);
  });
  // 12534: "A Hero carrying the Star Lens counts as a Light Source with Aura 3 inches."
  it('a carried light shines from its carrier (12534)', () => {
    const t = put(['A.........'], { A: hero() }, { dark: true });
    t.run((g) => { addObj(g, { kind: 'relic', name: 'Star Lens', key: 'lens', at: t.sq(1, 0), carry: true, light: 3 }); });
    t.start('A').act(on(t, 'lens', 'take')).move(5, 0);
    expect([dark(t, 1, 0), dark(t, 2, 0), dark(t, 8, 0), dark(t, 9, 0)]).toEqual([true, false, false, true]);
  });
  // 11209: "Once per adventure, the carrying Hero can crush it [0 AP] to grant themselves or an Engaged ally +1 AP immediately."
  it('the carrier has the abilities of what they carry (11209)', () => {
    rule('bloom', { acts: [{ id: 'crush', name: 'Crush', cost: { ap: 0 }, limit: 'adventure', target: [{ t: 'unit', who: 'allyOrSelf', if: 'tgt.id == self.id || tgt.engaged' }], do: [{ op: 'ap', to: 't0', n: 1 }] }] });
    const t = put(['AC.', 'B..'], { A: hero(), B: hero({ ap: 1 }), C: foe() });
    t.run((g) => { addObj(g, { kind: 'relic', name: 'Sunpetal', key: 'bloom', at: t.sq(1, 1), carry: true, bear: `${ID}bloom` }); });
    t.start('A');
    const go = `ability:${ID}bloom#act.crush`;
    expect(buttons(t)).not.toContain(go);
    t.act(on(t, 'bloom', 'take')).act(go, 'B');
    expect(t.u('B').ap).toBe(2);
    expect(buttons(t)).not.toContain(go);
  });
  // 11023: "If the carrier is reduced to 0 HP ... place it in the nearest legal space to the carrier's last position." 13048: "the Map drops in the space where that Hero fell."
  it('a carrier at 0 HP drops it in the nearest space without another object, or exactly where they fell (11023, 13048)', () => {
    for (const here of [0, 1]) {
      const t = put(['AB..'], { A: foe({ plain: [3, 0, 0, 0], side: 1, rec: { items: [{ e: 'wpn.longsword', q: 1 }] } }), B: hero({ hp: 1, ap: 0 }) });
      t.run((g) => { const o = addObj(g, { ...MAP, at: t.sq(2, 0), x: { here } }); o.held = t.id('B'); o.sq = -1; g.s.units[t.id('B')].carry = [o.id]; addObj(g, { kind: 'mark', name: 'Chalk', key: 'chalk', at: t.sq(1, 0), x: { pass: true } }); });
      t.start('A').free().act('attack:0', 'B');
      expect(t.evs('drop')).toHaveLength(1);
      const o = obj(t, 'map');
      expect(o.held).toBe(-1);
      expect(o.sq === t.sq(1, 0)).toBe(!!here);
    }
  });
  // 11025: "A combatant who cannot contest or control objectives cannot use Interact on an objective or pick one up, and does not count when a scenario checks ... They may keep carrying an objective they already carry."
  it('noContest keeps its holder from every objective, but not from what they carry (11025)', () => {
    const shy = rule('shy', { mods: [{ q: 'noContest' }] });
    const t = put(['A..', '..B'], { A: hero({ rules: [shy, 'core.bearer'] }), B: hero() });
    t.run((g) => { addObj(g, { ...MAP, at: t.sq(1, 0) }); addObj(g, { at: t.sq(0, 1), kind: 'altar', key: 'altar', name: 'Altar', primary: true, rule: `${ID}lever` }); addObj(g, { at: t.sq(1, 1), kind: 'lever', key: 'plain', name: 'Lever', rule: `${ID}lever` }); });
    t.start('A');
    expect(t.no(on(t, 'map', 'take'))).toBe('Not allowed to use objectives.');
    expect(t.no(on(t, 'altar'))).toBe('Not allowed to use objectives.');
    expect(t.no(on(t, 'plain'))).toBeNull();
    expect([says(t, 'self.contests', 'A'), says(t, 'self.contests', 'B')]).toEqual([false, true]);
    // B alone counts beside the altar, although A is nearer.
    expect(says(t, "controls('altar', 1)", 'A')).toBe(-1);
    expect(says(t, "controls('altar', 3)", 'A')).toBe(0);
    t.set((s) => { s.objs[0].held = 0; s.objs[0].sq = -1; s.units[0].carry = [0]; });
    expect(buttons(t)).toContain('ability:core.bearer#act.place');
    expect(buttons(t)).not.toContain('ability:core.bearer#act.give');
  });
  // 3268: a Hireling cannot carry or claim. 15570: the Porter may "pick up, carry, transfer, drop, and extract one treasure chest, relic, or other bulky objective as though they were a Hero".
  it('a Hireling carries nothing, except where its profile says so (3268, 15570)', () => {
    const porter = rule('porter', { mods: [{ q: 'custom', if: "e('k') == 'may:carry'" }] });
    const t = put(['HP.', '...'], { H: { hire: 'hire.torchbearer', ap: 2 }, P: { hire: 'hire.torchbearer', ap: 2, rules: [porter] }, A: hero() } as never, { rows: ['HP.', '..A'] });
    t.run((g) => { addObj(g, { ...MAP, at: t.sq(0, 1) }); addObj(g, { at: t.sq(1, 1), kind: 'altar', key: 'altar', name: 'Altar', primary: true, rule: `${ID}lever` }); });
    t.start('H');
    expect(t.no(on(t, 'map', 'take'))).toBe('Not allowed to use objectives.');
    t.end().start('P').act(on(t, 'map', 'take'));
    expect(obj(t, 'map').held).toBe(t.id('P'));
    expect(t.no(on(t, 'altar'))).toBe('Not allowed to use objectives.');
    expect(says(t, 'self.contests', 'P')).toBe(false);
  });
});

/* ------------------------------------------- rules that belong to an object */

describe('rules attached to an object', () => {
  // 11215: "The first time a Hero moves within 2 inches of an active, unread Signpost, place 1d3 Beastman ... within 3 inches".
  it('waits for whoever comes within its distance, once, and only while its fact allows it (11215)', () => {
    rule('signpost', {
      acts: [{ id: 'read', name: 'Read', cost: { ap: 1 }, if: "!o('read')", do: [{ op: 'check', who: 'self', ab: 'INT', pass: [{ op: 'object', how: 'set', x: { read: 1 } }] }] }],
      on: [{ at: 'enters', who: 'any', within: 2, if: "self.hero && !o('read')", once: 'adventure', do: [{ op: 'arrive', units: [{ m: 'mon.dire-wolf', n: '1d3' }], at: 'obj', within: 3 }] }],
    });
    const post = (read: number): Table => { const t = put(['A.......', '.......B'], { A: hero({ ap: 5 }), B: wolf() }); return t.run((g) => { addObj(g, { at: t.sq(4, 0), kind: 'post', name: 'Signpost', key: 'post', rule: `${ID}signpost`, x: { read } }); }).start('A'); };
    const t = post(0);
    t.move(1, 0);
    expect(t.s.units).toHaveLength(2);
    t.dice([3, 2]).move(2, 0).free();
    const new2 = t.s.units.filter((u) => u.name.includes('Wolf') && u.id > 1);
    expect(new2).toHaveLength(2);
    t.move(1, 0).move(2, 0);
    expect(t.s.units.filter((u) => u.name.includes('Wolf') && u.id > 1)).toHaveLength(2);
    const read = post(1).move(2, 0);
    expect(read.s.units.filter((u) => u.name.includes('Wolf') && u.id > 1)).toHaveLength(0);
  });
  // 11291: "a 1-inch effigy (HP 10, AV 1) with an Aura 2 inches: a Hero ending their activation in the Aura must pass a STR Check or become Weakened. Destroying it ends the Aura and grants 3 x (2 + 4 x APL) Coins."
  it('an effigy has an Aura, HP, and a reward for whoever destroys it (11291)', () => {
    rule('effigy', { aura: [{ r: 2, who: 'any', on: [{ at: 'actEnd', who: 'any', if: 'self.hero', do: [{ op: 'check', who: 'self', ab: 'STR', fail: [{ op: 'cond', to: 'self', c: 'weakened' }] }] }] }], on: [{ at: 'destroyed', do: [{ op: 'coins', n: '3 * coin' }] }] });
    const effigy = (rows: string[]): Table => { const t = put(rows, { A: hero({ rec: { items: [{ e: 'wpn.longsword', q: 1 }] } }, [3, 0, 0, 0]), B: wolf() }, { apl: 2 }); return t.run((g) => { addObj(g, { at: t.sq(4, 0), kind: 'effigy', name: 'Effigy', key: 'effigy', rule: `${ID}effigy`, hp: 10, av: 1 }); }).start('A'); };
    const t = effigy(['.A..........', '...........B']);
    t.dice().end();
    expect(has(t, 'A', 'weakened')).toBe(false);
    const near = effigy(['..A.........', '...........B']).dice([20, 2]).end();
    expect(has(near, 'A', 'weakened')).toBe(true);
    // 5 + 3 - 1 = 7, and again with the Disadvantage of a second attack. That destroys it.
    const hit = effigy(['...A........', '...........B']);
    hit.dice([10, 5], [10, 5], [10, 6]).act('attack:0', body(hit, 'effigy'));
    expect(hpOf(hit, 'effigy')).toBe(3);
    hit.act('attack:0', body(hit, 'effigy'));
    expect(obj(hit, 'effigy').gone).toBe(true);
    expect(coins(hit)).toBe(3 * (2 + 4 * 2));
    // Without it the Aura is over: no Check.
    hit.dice().end();
    expect(has(hit, 'A', 'weakened')).toBe(false);
  });
  // 14610: "At the start of each round, every Hero within 6 inches of an intact Cursed Effigy becomes Cursed."
  it('an event of the round reaches everyone who is near enough (14610)', () => {
    rule('cursed', { on: [{ at: 'roundStart', who: 'any', within: 6, if: 'self.hero', do: [{ op: 'cond', to: 'self', c: 'cursed' }] }] });
    const t = put(['A.....', '......', 'B.........C'], { A: hero(), B: wolf(), C: hero() });
    t.run((g) => { addObj(g, { at: t.sq(3, 0), kind: 'effigy', name: 'Cursed Effigy', key: 'e1', rule: `${ID}cursed`, hp: 10, av: 1 }); });
    t.run((g) => { g.fire('roundStart', { u: -1 }); });
    expect([has(t, 'A', 'cursed'), has(t, 'B', 'cursed'), has(t, 'C', 'cursed')]).toEqual([true, false, false]);
  });
  // 11686: "At the start of each Monster Phase ... each combatant within 2 inches makes a DEX Check": one roll for the vent, and then everyone near it.
  it('`whole` runs once for the object, with everyone near it in `area` (11505)', () => {
    rule('vent', { on: [{ at: 'monsterPhaseStart', within: 2, whole: true, if: "!o('capped')", do: [{ op: 'table', die: 6, rows: [[1, 2, [{ op: 'damage', to: 'area', roll: '1d8', type: 'fire' }]], [3, 6, []]] }] }] });
    const vent = (capped: number): Table => { const t = put(['A...B......C'], { A: hero(), B: hero(), C: hero() }); return t.run((g) => { addObj(g, { at: t.sq(2, 0), kind: 'vent', name: 'Vent', key: 'vent', rule: `${ID}vent`, x: { capped } }); }); };
    const t = vent(0).dice([6, 2], [8, 3]).run((g) => { g.fire('monsterPhaseStart', { u: -1 }); });
    expect([lost(t, 'A'), lost(t, 'B'), lost(t, 'C'), t.left]).toEqual([3, 3, 0, 0]);
    const shut = vent(1).dice().run((g) => { g.fire('monsterPhaseStart', { u: -1 }); });
    expect(lost(shut, 'A')).toBe(0);
  });
  // 11410 and 12151: a Power that is cast close by.
  it('hears a Power that is cast within its distance (11410)', () => {
    rule('skull', { on: [{ at: 'castDone', who: 'any', within: 3, if: 'self.hero', do: [{ op: 'claim', do: [{ op: 'coins', n: '2 * coin' }] }] }] });
    const skull = (x: number): Table => { const t = put(['A.........B'], { A: hero({ nrg: 5, rec: { powers: [DART] } }, [0, 0, 3, 0]), B: foe() }, { apl: 1 }); return t.run((g) => { addObj(g, { at: t.sq(x, 0), kind: 'skull', name: 'Skull', key: 'skull', rule: `${ID}skull` }); }).start('A').dice([20, 15], [4, 1]).act(`power:${DART}`, 'B'); };
    expect(coins(skull(3))).toBe(2 * (2 + 4));
    expect(coins(skull(4))).toBe(0);
  });
});

/* ------------------------------------------------------- objects with HP */

describe('objects that can be destroyed', () => {
  const sword = (x: One = {}): One => hero({ rec: { items: [{ e: 'wpn.longsword', q: 1 }] }, ...x }, [3, 0, 0, 0]);
  const damage = (to: string, roll: string, type: string): Op => ({ op: 'damage', to, roll, type }) as Op;
  // 12221: "Impassable Terrain. ... attack it (HP 15, AV 2 per 1 inch section). A section of Barricade reduced to 0 HP is removed."
  it('a barricade is terrain, section by section, and a section that falls opens the way (12221)', () => {
    const t = put(['A.....', '......'], { A: sword() });
    run(t, 'A', [{ op: 'object', how: 'place', at: 'area', each: true, key: 'bar', kind: 'barricade', name: 'Barricade', hp: 15, av: 2, terrain: { type: 2 } }], { names: { cells: [t.sq(1, 0), t.sq(1, 1)] } } as never);
    expect(t.s.objs.map((o) => o.key)).toEqual(['bar1', 'bar2']);
    expect([G2(t.s).type[t.sq(1, 0)], G2(t.s).type[t.sq(1, 1)]]).toEqual([2, 2]);
    t.start('A').dice([10, 9]).act('attack:0', body(t, 'bar1'));
    // 9 + 3 - 2 = 10.
    expect([hpOf(t, 'bar1'), hpOf(t, 'bar2')]).toEqual([5, 15]);
    t.dice([10, 9], [10, 9]).act('attack:0', body(t, 'bar1'));
    expect([obj(t, 'bar1').gone, obj(t, 'bar2').gone]).toEqual([true, undefined]);
    expect([G2(t.s).type[t.sq(1, 0)], G2(t.s).type[t.sq(1, 1)]]).toEqual([0, 2]);
    expect(t.no('push', body(t, 'bar2'))).toBe('Not a legal target.');
  });
  // 12897 to 12909: HP 12 + 2 x APL and AV 1; Seal: +3 HP and +1 AV; at 0 HP it becomes Broken; Re-Seal: half its printed HP, rounded down, +3 HP, and AV its printed value +1.
  it('a Binding Point is sealed, broken, and sealed again (12897)', () => {
    rule('binding', {
      acts: [
        { id: 'seal', name: 'Seal', cost: { ap: 2 }, if: "!o('sealed') && !o('broken')", do: [{ op: 'check', who: 'self', ab: 'SPI', pass: [{ op: 'object', how: 'set', hp: "o('maxHp') + 3", av: "o('av') + 1", x: { sealed: 1 } }, { op: 'object', how: 'mend', n: 3 }], fail: [damage('self', '1d4', 'necrotic')] }] },
        { id: 'reseal', name: 'Re-seal', cost: { ap: 3 }, if: "o('broken')", do: [{ op: 'check', who: 'self', ab: 'SPI', dis: '1', pass: [{ op: 'object', how: 'set', hp: '(12 + 2 * apl) / 2 + 3', av: 2, x: { sealed: 1 } }] }] },
        { id: 'force', name: 'Force', cost: { ap: 2 }, if: "!o('broken')", do: [{ op: 'check', who: 'self', ab: 'STR', pass: [{ op: 'object', how: 'break' }] }] },
      ],
      on: [{ at: 'destroyed', do: [{ op: 'object', how: 'set', x: { sealed: 0 } }, { op: 'tally', key: 'broken' }] }],
    });
    const t = put(['A..', '..B'], { A: hero({ ap: 5 }), B: foe({ ap: 5 }) }, { apl: 3 });
    t.run((g) => { addObj(g, { at: t.sq(1, 0), kind: 'binding', name: 'Binding Point', key: 'p1', rule: `${ID}binding`, hp: '12 + 2 * apl', av: 1, broken: true, primary: true }); });
    expect(hpOf(t, 'p1')).toBe(18);
    t.start('A').dice([20, 12]).act(on(t, 'p1', 'seal'));
    expect([hpOf(t, 'p1'), says(t, "o('av')", 'A', { names: { obj: 0 } } as never)]).toEqual([21, 2]);
    expect(t.no(on(t, 'p1', 'act.seal'))).toBe('Not possible now.');
    t.end().start('B').dice([20, 12]).act(on(t, 'p1', 'force'));
    // Broken, and still there.
    expect([obj(t, 'p1').gone, obj(t, 'p1').x?.broken, says(t, "tally('broken', 'party')", 'B'), says(t, "tally('broken', 'party')", 'A')]).toEqual([undefined, 1, 1, 0]);
    expect(says(t, "objs('binding', 'broken')", 'A')).toBe(1);
    t.set((s) => { s.units[0].ap = 5; });
    t.end().start('A').dice([20, 12], [20, 15]).act(on(t, 'p1', 'reseal'));
    // 18 / 2 + 3 = 12, and AV 1 + 1 = 2.
    expect([hpOf(t, 'p1'), says(t, "o('av')", 'A', { names: { obj: 0 } } as never), says(t, "objs('binding', 'broken')", 'A')]).toEqual([12, 2, 0]);
  });
  // 13524: "Damage does not accumulate. If a single source of fire damage or an Explosion deals 6 or more final damage to it, destroy it ... otherwise, it suffers no lasting damage."
  it('a Reagent Chest wants enough damage of the right kind at once (13524)', () => {
    const t = put(['A..'], { A: hero() });
    t.run((g) => { addObj(g, { at: t.sq(1, 0), kind: 'reagent', name: 'Reagent Chest', key: 'c1', hp: 1, av: 0, single: { n: 6, types: 'fire explosion' } }); });
    const u = body(t, 'c1') as unknown as number, hurt = (roll: string, type: string): Table => run(t, 'A', [damage('t0', roll, type)], { sel: [{ u: [u] }] } as never);
    hurt('5', 'fire'); hurt('5', 'fire'); hurt('9', 'slashing');
    expect(obj(t, 'c1').gone).toBeUndefined();
    hurt('6', 'fire');
    expect(obj(t, 'c1').gone).toBe(true);
  });
  // 13781: "an ice wall 6 inches long, 1 inch wide ... It is Blocking Terrain, with HP 15 and AV 2 ... Remove it at 0 HP or at the end of the second round after its creation."
  it('a Wall of Ice is one body of six squares, blocks sight, and melts in time (13781)', () => {
    const wall = (t: Table): Table => run(t, 'A', [{ op: 'object', how: 'place', at: 'area', key: 'ice', name: 'Wall of Ice', hp: 15, av: 2, terrain: { type: 3, h: 3 }, until: 'roundEnd+2' }], { names: { cells: [0, 1, 2, 3, 4, 5].map((y) => t.sq(2, y)) } } as never);
    const t = wall(put(['A...B', '.....', '.....', '.....', '.....', '.....'], { A: sword(), B: foe() }));
    expect(t.s.objs).toHaveLength(1);
    expect(hasLos(t.s, t.u('A'), t.u('B'))).toBe(false);
    // It can be hit at any of its squares, and has one pool of HP.
    t.start('A').move(1, 3).dice([10, 9]).act('attack:0', t.s.objs[0].body![3]);
    expect(t.s.objs[0].body!.map((i) => t.s.units[i].hp)).toEqual([5, 5, 5, 5, 5, 5]);
    t.end().free().round();
    expect(obj(t, 'ice').gone).toBeUndefined();
    t.round().round();
    expect(obj(t, 'ice').gone).toBe(true);
    expect(hasLos(t.s, t.u('A'), t.u('B'))).toBe(true);
  });
  // 4519: "Deal 2d8 arcane damage to all targets and objects in the area." An object of several squares suffers it once.
  it('damage to an area strikes the objects in it, once each (4519)', () => {
    const t = put(['A....', '...B.'], { A: hero(), B: foe() });
    t.run((g) => { addObj(g, { at: t.sq(2, 0), kind: 'crate', name: 'Crate', key: 'crate', hp: 20, av: 1 }); addObj(g, { at: t.sq(2, 1), kind: 'chest', name: 'Chest', key: 'chest', rolls: {} }); });
    const shatter = act('shatter', { cost: { ap: 1 }, harmful: true, target: [{ t: 'area', shape: { rect: [2, 2] }, range: 24, hits: 'any' }], do: [damage('area', '2d8', 'arcane')] });
    t.set((s) => { s.units[0].rules.push(...put(['A'], { A: hero({ rules: [shatter.r] }) }).s.units[0].rules.filter((r) => r.r === shatter.r)); });
    t.start('A').dice([8, 4], [8, 5]).act(shatter.go, { at: [2, 0] });
    expect([hpOf(t, 'crate'), lost(t, 'B')]).toEqual([20 - 9, 9]);
    // What has no HP is not hurt.
    expect(obj(t, 'chest').gone).toBeUndefined();
  });
  // 7760: "This Monster deals double damage to terrain features, structures, objective markers, and other objects that have HP."
  it('a Siege Monster deals double damage to objects (7760)', () => {
    const siege = rule('siege', { mods: [{ q: 'custom', if: "e('k') == 'siege'" }] });
    const t = put(['A.B'], { A: sword({ rules: [siege] }), B: foe({ ap: 0 }) }, { apl: 3 });
    t.run((g) => { addObj(g, { at: t.sq(1, 1), kind: 'stone', name: 'Glyphic Stone', key: 'stone', hp: '10 + 2 * apl', av: 2 }); });
    // 5 + 3 = 8, less AV 2, and doubled.
    const max = hpOf(t, 'stone');
    t.start('A').dice([10, 5]).act('attack:0', body(t, 'stone'));
    expect(max - hpOf(t, 'stone')).toBe((5 + 3 - 2) * 2);
  });
  // 15883: "scenario objects, not combatants. They cannot take actions or Reactions, gain conditions, or be moved or healed ... it automatically fails any Check it is required to make."
  it('an object gains no condition, cannot be moved, fails its Checks, and is nobody\'s neighbour (15883)', () => {
    const t = put(['A.B'], { A: hero(), B: foe() });
    t.run((g) => { addObj(g, { at: t.sq(1, 0), kind: 'pillar', name: 'Ward-Pillar', key: 'pillar', hp: 20, av: 2 }); });
    const u = body(t, 'pillar') as unknown as number;
    run(t, 'A', [{ op: 'check', who: 't0', ab: 'STR', against: 'prone', fail: [damage('tgt', '3', 'blunt')] }, { op: 'cond', to: 't0', c: 'slowed' }, { op: 'push', to: 't0', d: 2 }, { op: 'heal', to: 't0', roll: 5 }] as Op[], { sel: [{ u: [u] }] } as never);
    expect(t.s.units[u].hp).toBe(20 - 1);
    expect(t.s.units[u].cond).toHaveLength(0);
    expect(t.s.units[u].sq).toBe(t.sq(1, 0));
    // The two Heroes are everybody.
    expect(says(t, "count('any', self, 3)", 'A')).toBe(2);
  });
  // 14126: a Colossus is "inert and treated as terrain ... While inert ... attacks and damaging effects may target them ... When the Colossus animates, every combatant on the Colossus is placed at the nearest legal ground-level space and resolves Falling".
  it('an inert Monster is an object until something wakes it (14126)', () => {
    const t = put(['A.W.B'], { A: sword(), W: wolf({ hp: 20 }), B: foe() });
    run(t, '', [{ op: 'still', who: 'monsters()' }], { self: 0, own: 0, by: 0, tgt: 0 } as never);
    expect(t.u('W').still).toBe(1);
    expect(says(t, "count('any', self, 9)", 'A')).toBe(2);
    run(t, '', [{ op: 'still', who: '$w', off: true }], { self: 0, own: 0, by: 0, tgt: 0, names: { w: t.id('W') } } as never);
    expect(t.u('W').still).toBeUndefined();
    expect(says(t, "count('any', self, 9)", 'A')).toBe(3);
  });
});

/* ------------------------------------------- Interact with a combatant */

describe('Interact with a combatant', () => {
  /** Makes a neutral creature of a combatant. */
  const tame = (t: Table, who: string): Table => t.set((s) => { const u = s.units[t.id(who)]; u.kind = 'npc'; u.side = 2; });
  // 11221: "A Hero adjacent to the Stag uses Interact [2 AP] and makes a SPI Check": on a success it is secured, and is a carried objective worth 5 x (2 + 4 x APL) Coins.
  it('a Stag is calmed by whoever is beside it, and becomes something to carry (11221)', () => {
    const calm = rule('stag', { acts: [{ id: 'calm', name: 'Calm the Stag', for: 'any', interact: true, cost: { ap: 2 }, do: [
      { op: 'check', who: 'self', ab: 'SPI', pass: [
        { op: 'object', how: 'place', at: 'tgt', kind: 'relic', key: 'stag', name: 'Majestic Stag', carry: true, cv: '5 * coin', as: 'stag' }, { op: 'remove', who: 'tgt', how: 'gone' }, { op: 'object', how: 'take', of: '$stag' },
      ] },
    ] }] });
    const t = tame(put(['AS..B'], { A: hero(), S: { m: 'mon.majestic-stag', rules: [calm] }, B: hero() }, { apl: 2 }), 'S');
    const go = `ability:${calm}#act.calm@${t.id('S')}`;
    t.start('B');
    expect(buttons(t)).not.toContain(go);
    expect(t.no(go)).toBe('It must be adjacent.');
    t.end().start('A');
    expect(buttons(t)).toContain(go);
    t.dice([20, 12]).act(go);
    expect(t.u('A').ap).toBe(1);
    expect(t.u('S').at).toBe('gone');
    expect([obj(t, 'stag').held, obj(t, 'stag').cv]).toEqual([t.id('A'), 5 * (2 + 4 * 2)]);
  });
  // 11779: "A Hero within 2 inches and LOS of ... may use Interact [2 AP]" and 14005: "Interact [1 AP] ... INT Check to disarm".
  it('`reach` lets an object be used from a distance, in LOS (14005)', () => {
    rule('plate', { acts: [{ id: 'disarm', name: 'Disarm', cost: { ap: 1 }, reach: 2, do: [{ op: 'object', how: 'remove' }] }] });
    const plate = (rows: string[]): Table => { const t = put(rows, { A: hero() }); return t.run((g) => { addObj(g, { at: t.sq(3, 0), kind: 'plate', name: 'Pressure Plate', key: 'plate', rule: `${ID}plate`, x: { pass: true } }); }).start('A'); };
    expect(plate(['A....']).no('interact:0:' + `${ID}plate#act.disarm`)).toBe('Out of range.');
    expect(plate(['.A...']).no('interact:0:' + `${ID}plate#act.disarm`)).toBeNull();
    expect(plate(['.A#..']).no('interact:0:' + `${ID}plate#act.disarm`)).toBe('It must be visible.');
  });
  // 11256: "A Hero adjacent to the Child uses Interact [1 AP] to begin escorting them. The Child moves with the escorting Hero, remaining within 2 inches at all times". 12367 and 12371: the escort ends, or somebody else takes over.
  it('an NPC is led by the Hero who spoke to it last, until the escort ends (11256, 12371)', () => {
    const lead = rule('child', { acts: [{ id: 'lead', name: 'Escort', for: 'any', interact: true, cost: { ap: 1 }, if: "tgt.guide != self.id", do: [{ op: 'escort', who: 'tgt', with: 'self' }] }] });
    const t = tame(put(['AC....', '......', '......', '......', '..B...'], { A: hero(), C: { m: 'mon.majestic-stag', rules: [lead] }, B: foe() }), 'C'), go = `ability:${lead}#act.lead@${t.id('C')}`;
    t.start('A').act(go);
    expect(t.u('C').x?.with).toBe(t.id('A'));
    expect(t.no(go)).not.toBeNull();
    t.move(4, 0);
    const [x, y] = at(t, 'C');
    expect(Math.max(Math.abs(x - 4), y)).toBeLessThanOrEqual(2);
    expect(x).toBeGreaterThan(1);
    t.end();
    run(t, 'A', [{ op: 'escort', who: '$c' }], { names: { c: t.id('C') } } as never);
    expect(t.u('C').x?.with).toBeUndefined();
  });
  // 11029: "The Hero cannot declare movement that would leave no legal final position within 2 inches for the NPC."
  it('a Hero cannot go where the NPC cannot follow (11029)', () => {
    const t = tame(put(['A.....', '.###..', '.#C#..', '.###..'], { A: hero(), C: { m: 'mon.majestic-stag' } }), 'C'), walk = (x: number): string | null => { const p = legal.path(t.s, t.id('A'), 'walk', t.sq(x, 0))!; return legal.check(t.s, { n: t.s.ask!.n, act: { k: 'move', mode: 'walk', path: p.path } }); };
    t.start('A');
    expect(walk(5)).toBeNull();
    t.end();
    run(t, 'A', [{ op: 'escort', who: '$c', with: 'self' }], { names: { c: t.id('C') } } as never).start('A');
    expect(walk(2)).toBeNull();
    expect(walk(5)).toMatch(/cannot follow you there/);
  });
  // 12371: "If the escorting Hero is Defeated, the Emissary stops following them and stands in place until a Hero begins escorting them again."
  it('the escort ends when the Hero falls (12371)', () => {
    const t = tame(put(['AB.C'], { A: foe({ plain: [3, 0, 0, 0], side: 1, rec: { items: [{ e: 'wpn.longsword', q: 1 }] } }), B: hero({ hp: 1, ap: 0 }), C: { m: 'mon.majestic-stag' } }), 'C');
    run(t, 'B', [{ op: 'escort', who: '$c', with: 'self' }], { names: { c: t.id('C') } } as never);
    expect(says(t, '$c.guide == self.id', 'B', { names: { c: t.id('C') } } as never)).toBe(true);
    t.start('A').free().act('attack:0', 'B');
    expect(t.u('C').x?.with).toBeUndefined();
  });
});

/* ------------------------------------------------- tallies and shared limits */

describe('tallies, claims, and shared limits', () => {
  const table2 = (acts: Omit<ActSpec, 'id'>, name: string, more: One = {}): Table => {
    rule(name, { acts: [{ id: 'go', ...acts }] });
    const t = put(['A.B', 'C..'], { A: hero({ ap: 5 }), B: foe({ ap: 5 }), C: hero({ ap: 5 }) }, { mode: 'pvpve', ...more });
    return t.run((g) => { addObj(g, { at: t.sq(1, 0), kind: 'pool', name: 'Pool', key: 'pool', rule: ID + name }); });
  };
  const drink = (t: Table, who: string): string | null => { t.start(who); const no = t.no(on(t, 'pool')); if (!no) t.act(on(t, 'pool')); t.end(); return no; };
  const NO = 'It has been done as often as it can be.';
  // 11460: "Max 1 drink per Hero, 4 total across both parties."
  it('a use counts for the Hero and for everybody (11460)', () => {
    const t = table2({ name: 'Drink', cost: { ap: 1 }, caps: [{ n: 1, per: 'unit' }, { n: 2 }], do: [{ op: 'heal', to: 'self', roll: '1' }] }, 'spring');
    expect(drink(t, 'A')).toBeNull();
    expect(drink(t, 'A')).toBe(NO);
    expect(drink(t, 'B')).toBeNull();
    expect(drink(t, 'C')).toBe(NO);
  });
  // 11295: "Max 2 Heroes per party total." 11859: each party once.
  it('a limit for each party, whoever does it (11295, 11859)', () => {
    const t = table2({ name: 'Drink', cost: { ap: 1 }, caps: [{ n: 1, per: 'party' }], do: [] }, 'party-pool');
    expect([drink(t, 'A'), drink(t, 'C'), drink(t, 'B')]).toEqual([null, NO, null]);
  });
  // 12453: "On a success, that party gains 1 Ward Step, to a maximum of 1 Ward Step per party per round and 3 Ward Steps per party."
  it('a limit on successes counts a named tally (12453)', () => {
    const t = table2({ name: 'Tend', cost: { ap: 2 }, caps: [{ key: 'ward', n: 1, per: 'party round' }, { key: 'ward', n: 3, per: 'party' }], do: [{ op: 'check', who: 'self', ab: 'SPI', pass: [{ op: 'tally', key: 'ward' }] }] }, 'ward');
    t.dice([20, 2], [20, 12]);
    expect([drink(t, 'A'), drink(t, 'A'), drink(t, 'C')]).toEqual([null, null, 'Not again this round.']);
    expect(says(t, "tally('ward', 'party')", 'A')).toBe(1);
    expect(says(t, "tally('ward', 'rival')", 'B')).toBe(1);
    t.set((s) => { s.round++; for (const u of s.units) u.ap = 5; });
    t.dice([20, 12]);
    expect(drink(t, 'C')).toBeNull();
    expect(says(t, "tally('ward', 'party')", 'A')).toBe(2);
    expect(says(t, "tally('ward', 'party round')", 'A')).toBe(1);
  });
  // 12597: "grants a Trial Point only once per party per Pedestal."
  it('`per` may name the object (12597)', () => {
    const t = table2({ name: 'Try', cost: { ap: 1 }, caps: [{ n: 1, per: 'party object' }], do: [{ op: 'tally', key: 'trial' }] }, 'pedestal');
    t.run((g) => { addObj(g, { at: t.sq(1, 1), kind: 'pool', name: 'Pedestal 2', key: 'second', rule: `${ID}pedestal` }); });
    expect([drink(t, 'A'), drink(t, 'A')]).toEqual([null, NO]);
    t.start('A').act(on(t, 'second')).end();
    expect(says(t, "tally('trial', 'party')", 'A')).toBe(2);
  });
  // 11404: "When a total of 4 AP has been spent this way, the stone is fully uncovered." and 13333, 13390: a tracker from 0 to 6 that a destroyed Orb lowers by 1.
  it('a tracker has a floor and a top, and others wait for it (13333, 13390)', () => {
    const clock = rule('ritual', { on: [{ at: 'tally', who: 'any', if: "kind == 'ritual' && amount == 3 && e('d') > 0", do: [{ op: 'heal', to: 'heroes()', roll: '1' }] }] });
    const t = put(['A.B'], { A: hero({ hp: 5, rules: [clock] }), B: hero({ hp: 5 }) });
    const step = (n: number): Table => run(t, 'A', [{ op: 'tally', key: 'ritual', n, min: 0, max: 6 }]);
    step(-1);
    expect(says(t, "tally('ritual')", 'A')).toBe(0);
    step(1); step(1);
    expect(t.u('B').hp).toBe(5);
    step(1);
    expect([t.u('A').hp, t.u('B').hp]).toEqual([6, 6]);
    step(9);
    expect(says(t, "tally('ritual')", 'A')).toBe(6);
    run(t, 'A', [{ op: 'tally', key: 'ritual', to: 2 }]);
    expect(says(t, "tally('ritual')", 'B')).toBe(2);
  });
  // 11189: "Each listed Secondary Objective reward can be claimed only once across all parties. A reward ... permitted per marker, per Hero, per party, per round ... uses that printed limit instead."
  it('a reward is claimed once, for all or for each (11189)', () => {
    const t = put(['A.B', 'C..'], { A: hero(), B: foe(), C: hero() }, { mode: 'pvpve', apl: 1 });
    const pay = (who: string, per?: string): Table => run(t, who, [{ op: 'claim', key: per ? 'each' : 'one', ...(per ? { per } : {}), do: [{ op: 'coins', n: '1 * coin' }], else: [{ op: 'nrg', to: 'self', n: 0 }] }] as Op[]);
    pay('A'); pay('B'); pay('C');
    expect([coins(t, 0), coins(t, 1)]).toEqual([6, 0]);
    pay('A', 'party'); pay('B', 'party'); pay('C', 'party');
    expect([coins(t, 0), coins(t, 1)]).toEqual([12, 6]);
  });
  // 13869: "A party controls the Wellspring if, at the end of the round, it is the only party with Heroes within 2 inches of the Wellspring and no Monster is within 2 inches".
  it('controls() names the one party that holds a place (13869)', () => {
    const well = (rows: string[]): unknown => { const t = put(rows, { A: hero(), B: foe(), W: wolf() }, { mode: 'pvpve' }); t.run((g) => { addObj(g, { at: t.sq(4, 0), kind: 'altar', name: 'Wellspring', key: 'well', primary: true }); }); return says(t, "controls('well', 2)", 'A'); };
    expect(well(['..A.....B..W'])).toBe(0);
    expect(well(['A.....B....W'])).toBe(1);
    expect(well(['..A...B....W'])).toBe(-1);
    expect(well(['..A..W..B...'])).toBe(-1);
    expect(well(['A.......B..W'])).toBe(-1);
  });
});
