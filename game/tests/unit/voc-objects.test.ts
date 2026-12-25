// Objects on the battlefield: carrying, claiming, contesting, objects with HP, rules attached to an object, Interact with a combatant or from
// afar, tallies and shared limits, and the machinery that scenarios share. Every number is a line of the manuscript.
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
const coins = (t: Table, side = 0): number => (t.s.parties[side] as unknown as { coins: number }).coins;

beforeAll(async () => { await ready(); });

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
  // 4726: "While deployed, Tier 1-2 Powers treat it as Blocking Terrain for LOS and Areas of Effect. It remains Cover Terrain for every other purpose."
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
  // 4726: "While deployed, Tier 1-2 Powers treat it as Blocking Terrain for LOS and Areas of Effect. It remains Cover Terrain for every other purpose."
  it('the Wall of the World stops the lesser Powers alone (4726)', () => {
    const t = put(['A.....B'], { A: hero({ nrg: 5, rec: { powers: ['pow.arcane.arcane-dart'], items: [{ e: 'wpn.shortbow', q: 1 }] } }), B: foe() });
    run(t, 'B', [{ op: 'object', how: 'place', at: 't0', key: 'wall', terrain: { type: 1 }, rule: { name: 'Wall of the World', aura: [{ r: 99, mods: [{ q: 'untargetable', if: "atk.power && atk.tier <= 2 && between(by, self, 'wall')" }] }] } }], { sel: [{ sq: [t.sq(4, 0)] }] } as never);
    t.start('A');
    expect(t.no('power:pow.arcane.arcane-dart', 'B')).toContain('Wall of the World');
    expect(t.no('attack:0', 'B')).toBeNull();
    // From beside it the line is free.
    t.move(2, 2);
    expect(t.no('power:pow.arcane.arcane-dart', 'B')).toBeNull();
  });
});

/* --------------------------------------- Interact from afar, keys, and hands */

describe('Interact from a distance', () => {
  const LEVER: RuleSpec = { name: 'Lever', acts: [{ id: 'pull', name: 'Pull', cost: { ap: 1 }, do: [{ op: 'tally', key: 'pulled' }] }] };
  const lever = (t: Table, x: number, y: number, more: One = {}): Table => { C.rules.has(`${ID}lever`) || C.addRule(`${ID}lever`, `${ID}lever`, LEVER); return t.run((g) => { addObj(g, { at: t.sq(x, y), kind: 'lever', name: 'Lever', key: 'lever', rule: `${ID}lever`, ...more }); }); };
  // 2181: "you may Interact with hazards, levers, and floor plates from 1 inch farther away".
  it('interactReach lets the holder reach levers and hazards 1" farther, and nothing else (2181)', () => {
    const r = rule('pole', { mods: [{ q: 'interactReach', v: 1, if: "e('kind') == 'lever' || e('kind') == 'hazard' || e('kind') == 'plate'" }] });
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
    C.addPower(`${ID}mage-hand`, { id: `${ID}mage-hand`, target: [{ t: 'object', range: 8, if: "!o('locked')" }], do: [{ op: 'object', how: 'use' }] } as never);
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
      { op: 'object', how: 'reveal', of: 'kind:hazard', if: 'nearObj(self, okey, 6)' },
      { op: 'may', label: 'Disarm the nearest', do: [{ op: 'object', how: 'use', of: 'nearest:hazard' }] },
    ]);
    expect(t.s.objs.map((o) => [o.known === undefined, !!o.gone])).toEqual([[true, true], [true, false], [false, false]]);
    expect(t.left).toBe(0);
    expect(t.u('A').ap).toBe(3);
  });
});
