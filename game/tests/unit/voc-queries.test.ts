// The words of docs/EFFECTS.md for combatants, places, and facts (sections 3, 4, and 7): each one with the clause of an entry that asked for it,
// under a test id, and with a case that must not count. The line numbers are those of source/Heraldry_RC529.md.
import { beforeAll, describe, expect, it } from 'vitest';
import type { G } from '../../src/engine/core.ts';
import { ctx, type Ctx } from '../../src/engine/flow.ts';
import { test } from '../../src/engine/expr.ts';
import { cells } from '../../src/engine/space.ts';
import { placeAt } from '../../src/engine/place.ts';
import { stand } from '../../src/engine/setup.ts';
import { AUTO, selNo } from '../../src/engine/target.ts';
import type { ActSpec, Expr, ItemInst, Mod, Op, RuleSpec, State, TargetSpec, Trigger } from '../../src/engine/types.ts';
import { C, DATA, legal, ready, table, type Table, type TableOpts, type Who } from '../kit.ts';

beforeAll(async () => { await ready(); });

/* ----------------------------------------------------------------- helpers */

let n = 0;
/** A rule made for one test. */
const R = (spec: RuleSpec, id = `vq.r${n++}`): string => { C.addRule(id, 'rule.5', { name: id, ...spec }); return id; };
const M = (...mods: Mod[]): string => R({ mods });
const on = (...l: Trigger[]): string => R({ on: l });
/** An ability with the button 'ability:<id>#act.go'. */
const act = (target: TargetSpec[], dos: Op[], x: Partial<ActSpec> = {}): string => R({ acts: [{ id: 'go', name: 'Go', cost: { ap: 1 }, target, do: dos, ...x }] });
const go = (id: string): string => `ability:${id}#act.go`;
const it1 = (e: string, x: Partial<ItemInst> = {}): ItemInst => ({ e, q: 1, ...x });
const SWORD: Who = { plain: [3, 0, 0, 0], rec: { items: [it1('wpn.longsword')] } };
const H = (rules: string[] = [], x: Who = {}): Who => ({ plain: [0, 0, 0, 0], ...x, rules });
const foe = (rules: string[] = [], x: Who = {}): Who => H(rules, { side: 1, ...x });
const mon = (m: string, x: Who = {}): Who => ({ m, ...x });
const T = (rows: string[], who: Record<string, Who>, o: Partial<TableOpts> = {}): Table => table({ rows, who, ...o });
/** Combatants of 4 and 9 squares stand here with their first square. */
const size = (t: Table, who: string, sz: 2 | 3): Table => t.set((s) => { const u = s.units[t.id(who)]; u.sz = sz as never; stand(s, u, u.sq); });
const hurt = (t: Table, who: string): number => t.u(who).hpMax - t.u(who).hp;
const has = (t: Table, who: string, c: string): boolean => t.u(who).cond.some((x) => x.c === c);
const xy = (t: Table, who: string): [number, number] => { const q = t.u(who).sq; return [q % t.s.map.w, Math.floor(q / t.s.map.w)]; };
/** An expression with these combatants in the roles. */
const ask = (t: Table, e: Expr, self: string, tgt?: string): boolean => test(e, look(t, self, tgt));
const look = (t: Table, self: string, tgt?: string): never => ({ s: t.s, self: t.id(self), tgt: tgt ? t.id(tgt) : -1, by: t.id(self), own: t.id(self), it: tgt ? t.id(tgt) : -1, src: null }) as never;
/** Runs ops for somebody, or for nobody, outside any activation. */
const does = (t: Table, who: string | null, ops: Op[], x: Partial<Ctx> = {}): Table => {
  const p = `vq.p${n++}`, u = who === null ? -1 : t.id(who);
  C.addProg(p, 'rule.5', ops);
  return t.run((g: G) => { g.push('prog', { c: ctx({ self: u, tgt: u, by: u, own: u, ent: 'rule.5', ...x }) as never, ps: [{ p, i: 0 }] }); });
};
const bad = (f: () => unknown): string => { try { f(); } catch (e) { return (e as Error).message; } return ''; };

/* ------------------------------------------------------ 1. who: distances and filters */

describe('Who: distances, filters, and the nearest', () => {
  it('classes.15 and heroes.15: allies of one combatant beside another', () => {
    // 2837: "Engaged by one of your allies". 3230: "an enemy adjacent to at least one of your allies".
    const t = T(['.B...', '..W.C', '.....', 'A....'], { A: H(), B: H(), C: foe(), W: mon('mon.dire-wolf') });
    expect(ask(t, 'allyOn(self, tgt)', 'A', 'W')).toBe(true);
    // From the diagonal, too, and the ally itself does not count.
    expect(ask(t, 'allyOn(self, tgt)', 'B', 'W')).toBe(false);
    // C, of the other party, is an enemy of the wolf as well, but no ally of A.
    expect(ask(t, 'allyOn(self, tgt)', 'A', 'C')).toBe(false);
    expect(ask(t, "count('allies', self, 99, adj(it, tgt)) == 1", 'A', 'W')).toBe(true);
    // An ally on 0 HP engages nobody (1475).
    expect(ask(T(['.B...', '..W..', 'A....'], { A: H(), B: H([], { hp: 0, cond: { knockedOut: true } }), W: mon('mon.dire-wolf') }), 'allyOn(self, tgt)', 'A', 'W')).toBe(false);
  });
  it('monsters.0: adj and melee as distances, in a query and in `within`', () => {
    // 7928: "each combatant adjacent to this Monster suffers 1d4 piercing damage": the diagonal is adjacent, and 1" is not (1.5", 606).
    const t = T(['A..', '.W.', '..B', '...C'], { A: H(), B: H(), C: H(), W: mon('mon.dire-wolf') }).dice([4, 3], [4, 2]);
    does(t, 'W', [{ op: 'damage', to: 'others(self, adj)', roll: '1d4', type: 'piercing' }]);
    expect(['A', 'B', 'C'].map((k) => hurt(t, k))).toEqual([3, 2, 0]);
    // 7752: another ally within the melee distance of the attack. A spear reaches 2 squares, so the ally may stand 2 squares away.
    const pack = M({ q: 'dmg', v: 1, if: "count('allies', self, 99, adj(it, tgt)) > 0" }), far = M({ q: 'dmg', v: 2, if: "count('others', tgt, melee, ally(self, it)) > 0" });
    const swing = (w: string, x: number): number => { const u = T([`AW${'.'.repeat(x)}B`], { A: { ...SWORD, rec: { items: [it1(w)] }, rules: [pack, far] }, B: H(), W: mon('mon.dire-wolf', { av: 0, hp: 40 }) }).start('A').dice([w === 'wpn.longsword' ? 10 : 8, 5]).act('attack:0', 'W'); return hurt(u, 'W'); };
    expect([swing('wpn.longsword', 0), swing('wpn.longsword', 1)]).toEqual([5 + 3 + 1 + 2, 5 + 3]);
    // An Aura or a trigger "within" adjacent hears the diagonal neighbour and not one 2" away.
    const hears = on({ at: 'moveEnd', who: 'any', within: 'adj', do: [{ op: 'cond', to: 'tgt', c: 'slowed' }] });
    const near = (x: number, y: number): boolean => has(T(['W....', '.....', '....A'], { A: H(), W: mon('mon.dire-wolf', { rules: [hears] }) }).start('A').move(x, y), 'A', 'slowed');
    expect([near(1, 1), near(2, 0)]).toEqual([true, false]);
  });
  it('monsters.1: a query filters each candidate, as `it`', () => {
    // 7963: "While adjacent to another allied Orc, this Monster has +1 AV." 8240: "a target within 8" that is Engaged by an allied Undead".
    const wall = "count('allies', self, adj, it.key == 'mon.orc') > 0", focused = "count('others', tgt, adj, ally(self, it) && it.undead) > 0";
    const t = T(['OP.G..A.S', '........'], { O: mon('mon.orc'), P: mon('mon.orc'), G: mon('mon.goblin'), A: H(), S: mon('mon.skeleton-archer') });
    expect([ask(t, wall, 'O'), ask(t, wall, 'P'), ask(t, wall, 'G')]).toEqual([true, true, false]);
    // The skeleton is beside nobody, and then beside A.
    const u = T(['S.....AZ'], { S: mon('mon.skeleton-archer'), A: H(), Z: mon('mon.goblin') }), v = T(['S.....AZ'], { S: mon('mon.skeleton-archer'), A: H(), Z: mon('mon.zombie') });
    expect([ask(u, focused, 'S', 'A'), ask(v, focused, 'S', 'A')]).toEqual([false, true]);
    // The same filter chooses whom an op reaches: "each allied Orc within 6"".
    expect(has(does(t, 'O', [{ op: 'cond', to: 'allies(self, 6, it.key != \'mon.orc\')', c: 'slowed' }]), 'P', 'slowed')).toBe(false);
  });
  it('monsters.2: the nearest one of a query, and a tie is a random choice (664)', () => {
    // 8123: "the nearest other combatant adjacent to this Monster suffers 1d8 blunt damage".
    const sweep: Op[] = [{ op: 'damage', to: 'nearest(others(self, adj))', roll: '1d8', type: 'blunt' }];
    const t = does(T(['.AO.B'], { A: H(), B: H(), O: mon('mon.orc') }).dice([8, 5]), 'O', sweep);
    expect([hurt(t, 'A'), hurt(t, 'B'), t.left]).toEqual([5, 0, 0]);
    // Nobody adjacent: nobody.
    expect(does(T(['A.O.B'], { A: H(), B: H(), O: mon('mon.orc') }).dice(), 'O', sweep).evs('damage')).toEqual([]);
    // 9452: "Shift 3" toward the nearest enemy". A is 4" away, and B 6".
    expect(xy(does(T(['A...O.....B'], { A: H(), B: H(), O: mon('mon.orc') }), 'O', [{ op: 'shift', who: 'self', d: 3, must: true, toward: 'nearest(enemies(self, 99))' }]), 'O')).toEqual([1, 0]);
    // The filter comes before the choice: "the nearest enemy that is not Prone".
    const up = does(T(['.AO.B'], { A: H([], { cond: { prone: true } }), B: H(), O: mon('mon.orc') }), 'O', [{ op: 'cond', to: 'nearest(enemies(self, 8, los, !it.prone))', c: 'slowed' }]);
    expect([has(up, 'A', 'slowed'), has(up, 'B', 'slowed')]).toEqual([false, true]);
    // Two others at the same distance: one of them, by a roll.
    const two = does(T(['AOB'], { A: H(), B: H(), O: mon('mon.orc') }), 'O', sweep);
    expect(two.evs('damage').length).toBe(1);
  });
  it('heroes.11: a tie for the nearest enemy is left to the player when the player moves', () => {
    // 2321: "may move up to 2" toward the nearest enemy in LOS before taking their first action".
    const orc = on({ at: 'actStart', may: 'Move', do: [{ op: 'pickUnits', from: { t: 'unit', who: 'enemy', if: 'nearest(self, tgt)' }, as: 'x', title: 'Toward whom?' }, { op: 'move', who: 'self', d: 2, toward: '$x', must: true }] });
    const t = T(['B...A...C', '', '', 'D'], { A: H([orc]), B: foe(), C: foe(), D: foe() });
    t.say('yes', 'C', '6').start('A');
    const q = t.asked.find((x) => x.title.includes('Toward whom'))!;
    // B and C are 4" away, and D is farther.
    expect(q.options.filter((o) => !o.no && o.u !== undefined).map((o) => o.u)).toEqual([t.id('B'), t.id('C')]);
    // "Up to": the path is chosen, and the kit takes the shortest that is legal. It leads to C.
    expect(xy(t, 'A')).toEqual([5, 0]);
  });
  it('scenarios.30: the nearest enemy, and the Primary Target of a Monster', () => {
    // 14288: "At the start of the Shade's activation, the nearest enemy within 8" must pass a STR Check". 12125: the Primary Target within 8".
    const grip = on({ at: 'actStart', do: [{ op: 'cond', to: 'self.primary', c: 'immobilized', if: 'dist(self, tgt) <= 8 && !tgt.immobilized' }] });
    const at = (x: number): Table => T([`${'.'.repeat(x)}A`, 'W'], { A: H(), W: mon('mon.dire-wolf', { rules: [grip] }) }, { seed: 3 }).start('W');
    expect([has(at(7), 'A', 'immobilized'), has(at(12), 'A', 'immobilized')]).toEqual([true, false]);
  });
  it('refuses words that nobody knows when the content loads', () => {
    const op = (o: Op): string => bad(() => C.addProg(`vq.p${n++}`, 'rule.5', [o]));
    expect(op({ op: 'cond', to: 'enemys(self, 3)', c: 'slowed' })).toContain('Unknown combatants "enemys(self, 3)"');
    expect(op({ op: 'cond', to: 'enemies()', c: 'slowed' })).toContain('needs a centre');
    expect(op({ op: 'cond', to: 'tgt.hp', c: 'slowed' })).toContain('not a combatant');
    expect(op({ op: 'pull', to: 'tgt', d: 1, from: 'edge:near' })).toContain('Unknown edge');
    expect(op({ op: 'damage', to: 'nearest(self)', roll: '1', type: 'fire' })).toContain('nearest()');
    expect(op({ op: 'zone', at: 'markk:altar', shape: { burst: 2 } })).not.toBe('');
    expect(op({ op: 'cond', to: 'enemies(self, 3, los, it.ork)', c: 'slowed' })).not.toBe('');
    expect(bad(() => M({ q: 'av', v: 1, if: "count('alies', self, 2) > 0" }))).not.toBe('');
    expect(bad(() => M({ q: 'av', v: 1, if: "holds(self, 'mele')" }))).not.toBe('');
    expect(bad(() => M({ q: 'av', v: 1, if: "atk.of('powers')" }))).not.toBe('');
    expect(bad(() => M({ q: 'av', v: 1, if: "item(self, 'gear.lockpick') > 0" }))).toContain('gear.lockpick');
    expect(op({ op: 'may', label: 'x', cost: { item: { e: 'gear.waterskins' } }, do: [] } as unknown as Op)).toContain('gear.waterskins');
    expect(op({ op: 'cond', to: 'enemies(self, 3) + tgt.maker + $x + t4', c: 'slowed' })).toBe('');
  });
});

/* ------------------------------------------------------ 2. who: lists */

describe('Who: choices, unions, and the targets of the Source', () => {
  /** 5733: up to three targets, the first within 18", and each of the others within 4" of the one before it (5737). */
  const spark = (): string => act([{ t: 'unit', who: 'enemy', range: 18 }, { t: 'unit', who: 'enemy', n: 2, upTo: true, range: 18, chain: 4 }], [{ op: 'damage', to: 't0', roll: '2d6 + INT', type: 'lightning' }, { op: 'damage', to: 't1', roll: '2d4 + INT', type: 'lightning' }]);
  it('powers-2.9 and powers-1.13: a chain is measured from the target before, and never returns', () => {
    const id = spark(), t = T(['A..B...C...D', '..E'], { A: H([id], { plain: [0, 0, 2, 0] }), B: foe(), C: foe(), D: foe(), E: foe() }).start('A');
    // B to C is 4", C to D is 4", and B to D is 8".
    expect(t.no(go(id), 'B', ['C', 'D'])).toBe(null);
    expect(t.no(go(id), 'B', ['D', 'C'])).toBe('Too far from the one before.');
    expect(t.no(go(id), 'B', ['C', 'B'])).toBe('Already chosen.');
    expect(t.no(go(id), 'B', ['C', 'C'])).not.toBe(null);
    // "Up to": the first alone is enough.
    expect(t.no(go(id), 'B', { u: [] })).toBe(null);
    // While choosing, the screen offers the next link and keeps the links that are chosen.
    const offers = (second: string[]): string[] => legal.targets(t.s, t.id('A'), go(id), [{ u: [t.id('B')] }], undefined, { u: second.map((x) => t.id(x)) }).units.filter((x) => !x.no).map((x) => t.s.units[x.u].name).sort();
    expect([offers([]), offers(['C'])]).toEqual([['C', 'E'], ['C', 'D']]);
  });
  it('powers-1.12 and powers-2.9: one roll for all additional targets, by t0.rest or t1 + t2', () => {
    // 5282: "If a single damage expression affects multiple combatants, roll it once and apply the total to each" is for Powers: this is one op for them all.
    const both = (to: string): string => act([{ t: 'unit', who: 'enemy', range: 18, n: 3, upTo: true, chain: 4 }], [{ op: 'cond', to, c: 'slowed' }]);
    const run = (to: string, ...l: string[]): string[] => { const id = both(to), t = T(['AB...C...D'], { A: H([id]), B: foe(), C: foe(), D: foe() }).start('A').act(go(id), l); return ['B', 'C', 'D'].filter((k) => has(t, k, 'slowed')); };
    expect([run('t0.first', 'B', 'C', 'D'), run('t0.rest', 'B', 'C', 'D'), run('t0.rest', 'B')]).toEqual([['B'], ['C', 'D'], []]);
    // Four choices, and the later ones as one list, each once.
    const four = act([0, 1, 2, 3].map((k): TargetSpec => ({ t: 'unit', who: 'enemy', range: 20, ...(k ? { upTo: true } : {}) })), [{ op: 'lose', to: 't1 + t2 + t3 + t1', roll: '1' }]);
    const t = T(['ABCDE'], { A: H([four]), B: foe(), C: foe(), D: foe(), E: foe() }).start('A').act(go(four), 'B', 'C', 'D', 'E');
    expect(['B', 'C', 'D', 'E'].map((k) => hurt(t, k))).toEqual([0, 1, 1, 1]);
  });
  it('powers-1.12 (5282): in a Power, one op for several targets is one roll', () => {
    // 5733: 2d6 + INT to the first, and 2d4 + INT to up to two more. With INT 2: 4 + 1 + 2 = 7, and one roll of 3 + 1 + 2 = 6 for both others.
    const id = 'pow.arcane.chain-spark', was = C.powers.get(id);
    C.addPower(id, { id, target: [{ t: 'unit', who: 'any', range: 18 }, { t: 'unit', who: 'any', n: 2, upTo: true, range: 18, chain: 4 }], do: [{ op: 'damage', to: 't0', roll: '2d6 + INT', type: 'lightning' }, { op: 'damage', to: 't1', roll: '2d4 + INT', type: 'lightning' }] });
    const t = T(['A..B', '', '......C', '', '', '........D'], { A: H([], { plain: [0, 0, 2, 0], nrg: 6, rec: { powers: [id] } }), B: foe(), C: foe(), D: foe() }).start('A').dice([20, 12], [6, 4], [6, 1], [4, 3], [4, 1]).act(`power:${id}`, 'B', ['C', 'D']);
    expect([hurt(t, 'B'), hurt(t, 'C'), hurt(t, 'D'), t.left]).toEqual([7, 6, 6, 0]);
    if (was) C.powers.set(id, was); else C.powers.delete(id);
  });
  it('powers-2.10: a union with a saved choice', () => {
    // 6568: "they and one adjacent combatant of your choice each suffer 1d6 + SPI arcane damage", after a Pull of 4".
    const lash = act([{ t: 'unit', who: 'enemy', range: 12 }], [{ op: 'pull', to: 't0', d: 4 }, { op: 'pickUnits', from: { t: 'unit', who: 'any', if: 'adj(tgt, at(t0))', range: 'global', distinct: true }, as: 'near', title: 'Who else?' }, { op: 'damage', to: 't0 + $near', roll: '1d6 + SPI', type: 'arcane' }]);
    // C, beside where B ends, and D, who is not. Outside a Power, each has a roll of their own: 4 + SPI 2, and 1 + 2.
    const t = T(['A......B', '...C....', 'D'], { A: H([lash], { plain: [0, 0, 0, 2] }), B: foe(), C: foe(), D: foe() }).start('A').say('West').dice([6, 4], [6, 1]).act(go(lash), 'B');
    expect([hurt(t, 'B'), hurt(t, 'C'), hurt(t, 'D'), t.left]).toEqual([6, 3, 0, 0]);
    // C is the only other one beside them, so nobody asks.
    expect(t.asked.some((q) => q.title === 'Who else?')).toBe(false);
  });
  it('powers-1.13: distinct, and no link to a choice that was not made', () => {
    // 5794: "two additional targets, each within 6" of the previous target".
    const id = act([{ t: 'unit', who: 'enemy', range: 20 }, { t: 'unit', who: 'enemy', upTo: true, range: 'global', near: [0, 6], distinct: true }, { t: 'unit', who: 'enemy', upTo: true, range: 'global', near: [1, 6], distinct: true }], [{ op: 'cond', to: 't0 + t1 + t2', c: 'slowed' }]);
    const t = T(['AB.....C.....D'], { A: H([id]), B: foe(), C: foe(), D: foe() }).start('A');
    expect(t.no(go(id), 'B', 'C', 'D')).toBe(null);
    expect(t.no(go(id), 'B', 'C', 'B')).toBe('Already chosen.');
    expect(t.no(go(id), 'B', { u: [] }, 'C')).toBe('Choose the earlier target first.');
    expect(bad(() => act([{ t: 'unit', near: [1, 6] }, { t: 'unit' }], []))).toContain('earlier choice');
  });
  it('consumables.41: targets within a distance of each other', () => {
    // 4543: "up to 3 targets within 8" of each other".
    const id = act([{ t: 'unit', who: 'enemy', n: 3, upTo: true, range: 20, together: 8 }], [{ op: 'damage', to: 't0', roll: '4d6', type: 'lightning' }]);
    const t = T(['A.B...C...D.E'], { A: H([id]), B: foe(), C: foe(), D: foe(), E: foe() }).start('A');
    // B to C 4", B to D 8", and B to E 10".
    expect([t.no(go(id), ['B', 'C', 'D']), t.no(go(id), ['C', 'E'])]).toEqual([null, null]);
    expect(t.no(go(id), ['B', 'C', 'E'])).toBe('Too far from another target.');
  });
  it('heroes.13: all targets of an attack in progress, and its dice that exploded', () => {
    // 2652: "add 1 damage of that attack's primary damage type to that attack before mitigation". A Sweep is one shared roll with two targets.
    // Scourge (Sweep, STR 2, DEX 3): one die with Disadvantage, 6 and 4 keep 4: 4 + 3, and + 1 for each target.
    const lead = on({ at: 'attackRolled', who: 'allyOrSelf', once: 'round', do: [{ op: 'extra', to: 'targets', roll: '1' }] });
    const t = T(['BAC', '', 'D'], { A: { plain: [2, 3, 0, 0], rec: { items: [it1('wpn.scourge')] }, rules: [lead] }, B: foe(), C: foe(), D: foe() }).start('A').dice([8, 6], [8, 4]).act('attack:0', { opts: ['sweep'] });
    expect([hurt(t, 'B'), hurt(t, 'C'), hurt(t, 'D')]).toEqual([8, 8, 0]);
    // 2322: "add +2 to one exploding bonus die": the 10 of a d10 explodes, and the 4 after it does not. 10 + 4 + 3 + 2.
    const savage = on({ at: 'attackCrit', do: [{ op: 'extra', to: 'targets', roll: '2', if: 'atk.melee && atk.exploded > 0' }] });
    const swing = (...d: [number, number][]): number => { const u = T(['AB'], { A: { ...SWORD, rules: [savage] }, B: foe([], { hp: 40 }) }).start('A').dice(...d).act('attack:0', 'B'); expect(u.left).toBe(0); return hurt(u, 'B'); };
    expect([swing([10, 10], [10, 4]), swing([10, 9])]).toEqual([10 + 4 + 3 + 2, 9 + 3]);
    // Outside a Source there is nobody.
    expect(does(T(['AB'], { A: H(), B: foe() }), 'A', [{ op: 'cond', to: 'targets + affected', c: 'slowed' }]).evs('cond')).toEqual([]);
  });
});

/* ------------------------------------------------------ 3. places */

describe('Places: squares, markers, marks, and edges', () => {
  const orb = (s: State, sq: number, x: Record<string, unknown> = {}): void => { const id = s.nextId++; s.objs.push({ id, kind: 'marker', key: 'shadow-orb', name: 'Shadow Orb', sq, held: -1, acts: [], ...x } as never); if (typeof x.held === 'number') s.units[x.held].carry.push(id); };
  it('powers-2.11: distance from a chosen or a saved square', () => {
    // 6391: "up to two enemies within 1" of either your starting space or destination": 1" straight, so the diagonal does not count (606).
    const step = act([{ t: 'square', range: 6 }, { t: 'unit', who: 'enemy', n: 2, upTo: true, range: 'global', if: 'dist(tgt, at(self)) <= 1 || dist(tgt, at(t0)) <= 1' }], [{ op: 'teleport', who: 'self', d: 6, to: 't0' }, { op: 'damage', to: 't1', roll: '1d4 + SPI', type: 'fire' }]);
    const t = T(['AB...C', '......D', '.E'], { A: H([step], { plain: [0, 0, 0, 1] }), B: foe(), C: foe(), D: foe(), E: foe() }).start('A');
    // The destination (4, 0) is beside C, and D and E are beside neither place.
    expect(t.no(go(step), [4, 0], ['B', 'C'])).toBe(null);
    expect([t.no(go(step), [4, 0], ['D']), t.no(go(step), [4, 0], ['E'])]).toEqual(['It does not qualify.', 'It does not qualify.']);
    // To (5, 1), D is beside it, and so is C.
    expect(t.no(go(step), [5, 1], ['C', 'D'])).toBe(null);
    t.dice([4, 3], [4, 3]).act(go(step), [4, 0], ['B', 'C']);
    expect([xy(t, 'A'), hurt(t, 'B'), hurt(t, 'C'), hurt(t, 'D')]).toEqual([[4, 0], 4, 4, 0]);
    // 7076: "each ally within 6" of that point", with a point within 12".
    const shelter = act([{ t: 'point', range: 12 }], [{ op: 'thp', to: 'alliesOrSelf(t0, 6)', n: 5 }]);
    const u = T(['A........B.C', 'D'], { A: H([shelter]), B: H(), C: H(), D: foe() }).start('A').act(go(shelter), [6, 0]);
    expect(['A', 'B', 'C', 'D'].map((k) => u.u(k).thp)).toEqual([5, 5, 5, 0]);
    const v = T(['A........B.C', 'D'], { A: H([shelter]), B: H(), C: H(), D: foe() }).start('A').act(go(shelter), [3, 0]);
    expect(['A', 'B', 'C', 'D'].map((k) => v.u(k).thp)).toEqual([5, 5, 0, 0]);
  });
  it('classes.41: conditions about a square, for the whole footprint', () => {
    // 2883: "Teleport up to 8" to a legal unoccupied space in Cover Terrain that you can see". Cover is 'i' and 'c'.
    const jump = act([{ t: 'square', range: 8, if: "terrain($sq, 'cover')" }], [{ op: 'teleport', who: 'self', d: 8, to: 't0' }]);
    const t = T(['A...c....c', '...'], { A: H([jump]) }).start('A');
    expect([t.no(go(jump), [4, 0]), t.no(go(jump), [3, 0]) === null, t.no(go(jump), [9, 0]) === null]).toEqual([null, false, false]);
    expect(xy(t.act(go(jump), [4, 0]), 'A')).toEqual([4, 0]);
  });
  it('classes.41: a teleport that asks for the squares when it happens, for a combatant of four squares', () => {
    // Whoever has a square in it is in Cover Terrain. The thicket hides what lies deeper in the first row, and from the third row they see its edge.
    const leap = act([], [{ op: 'teleport', who: 'self', d: 8, where: "terrain($sq, 'cover')" }]);
    const t = size(T(['A...ccc', '....ccc'], { A: H([leap]) }), 'A', 2).start('A');
    t.stop = true;
    t.act(go(leap));
    expect(t.s.ask!.options.filter((o) => o.sq !== undefined).map((o) => [o.sq! % 24, Math.floor(o.sq! / 24)])).toEqual([[3, 0], [4, 0], [3, 1], [4, 1], [5, 1], [6, 1]]);
    expect(xy(t.answer(String(t.sq(4, 0))), 'A')).toEqual([4, 0]);
  });
  it('scenarios.2: Pull toward a marker, and an area where somebody stands', () => {
    // 11529: "Pull every combatant within 4" of the Lodestone 1" directly toward it".
    const pull: Op[] = [{ op: 'pull', to: 'any(obj:lodestone, 4)', d: 1, from: 'obj:lodestone' }];
    const t = T(['A...', '', '....B', '', '', '', '', '....C'], { A: H(), B: H(), C: mon('mon.dire-wolf') }).set((s) => orb(s, 2, { key: 'lodestone' }));
    does(t, null, pull);
    // C is 7" away.
    expect([xy(t, 'A'), xy(t, 'C')]).toEqual([[1, 0], [4, 7]]);
    expect(xy(t, 'B')).not.toEqual([4, 2]);
    // 13100: "An Aura 2" area centred on that target becomes Difficult Terrain for the rest of the adventure": it stays when the target goes.
    const u = does(T(['....A....', '....'], { A: H() }), 'A', [{ op: 'zone', at: 'sq:self', shape: { aura: 2 }, terrain: { tags: ['difficult'] }, until: 'adventure', name: 'Mire' }]);
    const at = (tt: Table, x: number): boolean => test(`terrain($q, 'difficult')`, { ...(look(tt, 'A') as object), names: { q: placeAt(tt.sq(x, 0)) } } as never);
    expect([at(u, 2), at(u, 6), at(u, 7)]).toEqual([true, true, false]);
    // Two squares of it cost 2" each, and the next one 1": 5" (901).
    u.start('A').move(7, 0);
    expect([at(u, 2), at(u, 9)]).toEqual([true, false]);
  });
  it('scenarios.2: toward the nearest hazard, or the edge of the battlefield', () => {
    // 11542: "moves 1d4" toward the nearest hazard, or the nearest edge if there is none".
    const run = (rows: string[], from: string, way = ''): [number, number] => xy(does(T(rows, { A: H() }).say(...(way ? [way] : [])), 'A', [{ op: 'pull', to: 'self', d: 2, from }]), 'A');
    const mid = ['', '', '', '', '', '....x...A'];
    expect(run(mid, 'terrain:dangerous', 'West, ')).toEqual([6, 5]);
    // The board is 24 by 12, and from (8, 5) the nearest edge is the north.
    expect(run(mid, 'edge:nearest', 'North, ')).toEqual([8, 3]);
    expect(run(['', '', '', '', '', '........A'], 'terrain:dangerous')).toEqual([8, 5]);
    // 11546 as a whole: the edge only when there is no hazard.
    const drift: Op[] = [{ op: 'pull', to: 'self', d: 2, from: 'terrain:dangerous', if: "at('terrain:dangerous') >= 0" }, { op: 'pull', to: 'self', d: 2, from: 'edge:nearest', if: "at('terrain:dangerous') < 0" }];
    const go2 = (rows: string[], way: string): [number, number] => xy(does(T(rows, { A: H() }).say(way), 'A', drift), 'A');
    expect([go2(mid, 'West, '), go2(['', '', '', '', '', '........A'], 'North, ')]).toEqual([[6, 5], [8, 3]]);
  });
  it('scenarios.22: marks and marked zones of a map', () => {
    // 13368: "within the Binding Circle". 14659: within 1" of the Sinkhole Pool.
    const t = T(['A.B..C'], { A: H(), B: H(), C: H() }).set((s) => { s.map = { ...s.map, marks: { circle: [2, 3] } } as never; });
    expect(['A', 'B', 'C'].map((k) => ask(t, "inMark(self, 'circle')", k))).toEqual([false, true, false]);
    expect(['A', 'B', 'C'].map((k) => ask(t, "nearMark(self, 'circle', 1)", k))).toEqual([false, true, false]);
    expect(['A', 'B', 'C'].map((k) => ask(t, "nearMark(self, 'circle', 2)", k))).toEqual([true, true, true]);
    expect(xy(does(t, 'C', [{ op: 'pull', to: 'self', d: 1, from: 'mark:circle' }]), 'C')).toEqual([4, 0]);
  });
  it('scenarios.22: objects', () => {
    // 13355: "While the Shadow Caller is within 1" of an intact Shadow Orb". 12707: "a valid enemy carrying the Archive Codex".
    const t = T(['A.B'], { A: H(), B: H() }).set((s) => { orb(s, s.map.w); orb(s, 2, { key: 'codex', held: 1 }); });
    expect(['A', 'B'].map((k) => ask(t, "nearObj(self, 'shadow-orb', 1)", k))).toEqual([true, false]);
    expect(['A', 'B'].map((k) => ask(t, "self.bears('codex')", k))).toEqual([false, true]);
    expect([ask(t, "objs('shadow-orb') == 1", 'A'), ask(t, "objs('lever') == 0", 'A')]).toEqual([true, true]);
  });
  it('scenarios.22 (12432): the round in which somebody touched or carried an object', () => {
    // Guardian's Fury begins when the Totem is touched, and ends with a round in which nobody touched or carried it, beside the Treant.
    C.addRule('vq.totem', 'rule.5', { name: 'Totem', acts: [{ id: 'touch', name: 'Touch', cost: { ap: 1 }, do: [{ op: 'note', text: 'touched' }] }] });
    const fury = R({ mods: [{ q: 'dmg', v: 1 }] }, 'vq.fury');
    const guard = R({ on: [
      { at: 'interacted', who: 'any', if: "lastTo('totem', 'round') >= 0 && !has(self, 'vq.fury')", do: [{ op: 'grant', to: 'self', rule: fury, until: 'adventure' }] },
      { at: 'roundEnd', if: "lastTo('totem', 'round') < 0 && count('heroes', self, 99, it.bears('totem')) == 0 && adj(self, at('obj:totem'))", do: [{ op: 'revoke', to: 'self', rule: fury }] },
    ] });
    const t = T(['A..', '..W'], { A: H(), W: mon('mon.goblin', { rules: [guard] }) }).set((s) => orb(s, 1, { key: 'totem', acts: ['vq.totem#act.touch'] })).start('A');
    const angry = (): boolean => ask(t, "has(self, 'vq.fury')", 'W');
    expect(angry()).toBe(false);
    t.act(`interact:${t.s.objs[0].id}:vq.totem#act.touch`).end();
    expect([angry(), ask(t, "lastTo('totem') == tgt", 'W', 'A')]).toEqual([true, true]);
    // It was touched in this round, and in the next one nobody did.
    t.round();
    expect(angry()).toBe(true);
    t.round();
    expect(angry()).toBe(false);
  });
  it('scenarios.1: queries, choices, and random picks without a holder', () => {
    // 11958: "Slide one random Hero from each party 1" using Random Direction".
    const gust = (side: 0 | 1): Op[] => [{ op: 'pickUnits', from: { t: 'unit', who: 'hero', if: `tgt.side == ${side}` }, random: true, as: `h${side}`, title: 'Gust' }, { op: 'slide', to: `$h${side}`, d: 1, dir: 'random' }];
    const mid = ['', '', '....A.B...C', '', '....W'], who = { A: H(), B: H(), C: foe(), W: mon('mon.dire-wolf') };
    const t = does(T(mid, who, { seed: 5 }), null, [...gust(0), ...gust(1)]);
    const slid = t.evs('forced').map((e) => t.s.units[e.u as number].name);
    expect([slid.length, 'AB'.includes(slid[0]), slid[1]]).toEqual([2, true, 'C']);
    // Everyone, one party, and the Monsters.
    const all = (to: string): string[] => { const x = does(T(mid, who), null, [{ op: 'cond', to, c: 'slowed' }]); return ['A', 'B', 'C', 'W'].filter((k) => has(x, k, 'slowed')); };
    expect([all('all()'), all('heroes()'), all('heroes(1)'), all('monsters()')]).toEqual([['A', 'B', 'C', 'W'], ['A', 'B', 'C'], ['C'], ['W']]);
    // 14145: "within 3" of a randomly determined Hero".
    const near = does(T(mid, who), null, [{ op: 'pickUnits', from: { t: 'unit', who: 'hero' }, random: true, as: 'h', title: 'Who' }, { op: 'pickSquare', from: { t: 'square', if: 'dist($sq, $h) <= 3' }, random: true, as: 'q', title: 'Where' }, { op: 'cond', to: 'any($q, 3)', c: 'slowed' }]);
    expect(near.s.units.some((u) => u.cond.some((c) => c.c === 'slowed'))).toBe(true);
  });
  it('scenarios.1 (11433, 11080): the party that lost the Setup Roll-off chooses one Hero from each party, and without a rival it is a roll', () => {
    const sand: Op[] = [{ op: 'party', side: 'loser', do: [0, 1].flatMap((side): Op[] => [{ op: 'pickUnits', from: { t: 'unit', who: 'hero', if: `tgt.side == ${side}` }, as: `h${side}`, title: `Bury ${side}` }, { op: 'cond', to: `$h${side}`, c: 'slowed' }]) }];
    const who = { A: H(), B: H(), C: foe(), D: foe() }, rows = ['A..B', '', 'C..D'];
    const asked = (winner: number): [number[], string[]] => { const t = does(T(rows, who).set((s) => { s.scen.winner = winner as never; s.parties[0]!.leader = 0; s.parties[1]!.leader = 2; }).say('B', 'D'), null, sand); return [t.asked.map((q) => q.side), ['A', 'B', 'C', 'D'].filter((k) => has(t, k, 'slowed'))]; };
    expect(asked(0)).toEqual([[1, 1], ['B', 'D']]);
    expect(asked(1)).toEqual([[0, 0], ['B', 'D']]);
    const solo = [1, 2, 3, 4, 5, 6].map((seed) => { const t = does(T(['A..B', '', '...W'], { A: H(), B: H(), W: mon('mon.goblin') }, { seed }), null, sand); return `${t.asked.length}${['A', 'B'].filter((k) => has(t, k, 'slowed')).join('')}`; });
    expect([...new Set(solo)].sort()).toEqual(['0A', '0B']);
  });
});

/* ------------------------------------------------------ 4. walls and areas */

describe('Areas: walls, free squares, and areas that do not overlap', () => {
  /** From a square, in the direction of the one beside it. The test boards are 24 squares wide. */
  const to = (at: [number, number], by: [number, number]): { at: [number, number]; dir: number } => ({ at, dir: by[1] * 24 + by[0] });
  const wall = (len: number, range: number): TargetSpec => ({ t: 'area', shape: { wall: len }, range });
  it('powers-1.23 and powers-2.22: a wall stands along squares that nobody occupies', () => {
    // 5682 to 5686: Arcane Barrier: a wall 6" long and 1" thick within 18", and it blocks movement and LOS until the end of the round.
    const id = act([wall(6, 18)], [{ op: 'zone', at: 'area', name: 'Arcane Barrier', veil: 'wall' } as Op]);
    const t = T(['A..............B', '...C............', '....#...........'], { A: H([id]), B: foe(), C: foe() }).start('A');
    // East along row 0 from (3, 0), and south from (3, 0) through C, and from (4, 0) through the wall of the map.
    expect([t.no(go(id), to([3, 0], [4, 0])), t.no(go(id), to([3, 0], [3, 1])) === null, t.no(go(id), to([4, 0], [4, 1])) === null]).toEqual([null, false, false]);
    // B stands at 15, 0: from (12, 0) the wall would run into them.
    expect(t.no(go(id), to([12, 0], [13, 0]))).not.toBe(null);
    t.act(go(id), to([3, 0], [4, 0]));
    expect(t.s.zones.map((z) => z.cells.map((q) => q % t.s.map.w))).toEqual([[3, 4, 5, 6, 7, 8]]);
    // "Any area" without combatants, too: 2" by 2".
    const free = act([{ t: 'area', shape: { rect: [2, 2] }, range: 12, empty: true }], [{ op: 'zone', at: 'area', name: 'X' }]);
    const u = T(['A....B'], { A: H([free]), B: foe() }).start('A');
    expect([u.no(go(free), { at: [8, 0] }), u.no(go(free), { at: [5, 0] }) === null]).toEqual([null, false]);
  });
  it('powers-1.23 (R-10): no wall over a marker that lies on the ground, and one over the squares beside it', () => {
    const id = act([wall(6, 18)], [{ op: 'zone', at: 'area', name: 'Arcane Barrier', veil: 'wall' } as Op]);
    const t = T(['A..........', ''], { A: H([id]) }).set((s) => { s.objs.push({ id: s.nextId++, kind: 'marker', key: 'm', name: 'Marker', sq: 5, held: -1, acts: [] } as never); }).start('A');
    expect([t.no(go(id), to([3, 0], [4, 0])) === null, t.no(go(id), to([3, 1], [4, 1]))]).toEqual([false, null]);
  });
  it('powers-2.22: the first time each enemy touches the wall in a round', () => {
    // 6931: 1d6 + SPI slashing damage, and "touches" is entering a square beside it (R-10). Whoever stands beside it when it is made touches it too.
    const vines = act([wall(6, 18)], [{ op: 'zone', at: 'area', name: 'Wall of Vines', rim: true, rule: { name: 'Wall of Vines', on: [{ at: 'enters', who: 'any', once: 'round', if: 'enemy(own, it)', do: [{ op: 'damage', to: 'it', roll: '1d6 + SPI', type: 'slashing' }] }] } }]);
    const t = T(['A........B', '', '.C......', '', 'D....E..'], { A: H([vines]), B: foe(), C: foe([], { hp: 30 }), D: H(), E: foe() }).start('A').dice([6, 5]).act(go(vines), to([2, 1], [3, 1])).end();
    // C stands at (1, 2), beside (2, 1). The wall that rises is the first touch, and a step along it is nothing more.
    expect(hurt(t, 'C')).toBe(5);
    t.start('C').move(3, 2);
    expect([hurt(t, 'C'), t.left]).toEqual([5, 0]);
    // An ally touches it for nothing, and B, who stays 2" away, is not touched.
    t.end().start('D').dice().move(2, 2).end().start('B').move(9, 1);
    expect([hurt(t, 'D'), hurt(t, 'B')]).toEqual([0, 0]);
    // It is the first time for each of them: E touches it in the same round.
    t.end().start('E').dice([6, 2]).move(5, 2);
    expect([hurt(t, 'E'), hurt(t, 'C')]).toEqual([2, 5]);
  });
  it('consumables.56: areas that do not overlap', () => {
    // 4538: four areas of 2" by 2", "non-overlapping".
    const id = act([0, 1].map((): TargetSpec => ({ t: 'area', shape: { rect: [2, 2] }, range: 20, apart: true })), [{ op: 'cond', to: 'area', c: 'slowed' }]);
    const t = T(['A'], { A: H([id]) }).start('A');
    expect([t.no(go(id), { at: [5, 5] }, { at: [7, 5] }), t.no(go(id), { at: [5, 5] }, { at: [6, 6] }) === null]).toEqual([null, false]);
  });
  it('powers-1.14 and powers-2.34: near a large combatant, on every side', () => {
    // 5706: "1 legal unoccupied destination in your LOS within 1" of that combatant". The Ogre covers (6, 4) to (7, 5).
    const id = act([{ t: 'unit', who: 'enemy', range: 12 }, { t: 'square', range: 'global', near: [0, 1] }], [{ op: 'teleport', who: 'self', d: 24, to: 't1' }]);
    const t = T(['', '', '', '', 'A.....O'], { A: H([id]), O: mon('mon.ogre') }).start('A');
    expect(cells(t.s, t.u('O')).length).toBe(4);
    expect([[5, 4], [8, 4], [8, 5], [6, 6], [7, 3]].map(([x, y]) => t.no(go(id), 'O', [x, y]))).toEqual([null, null, null, null, null]);
    // 2" from it, and on it.
    expect([[9, 4], [7, 5], [6, 7]].map(([x, y]) => t.no(go(id), 'O', [x, y]) === null)).toEqual([false, false, false]);
  });
  it('powers-2.33: each Summon within a distance of the chosen point', () => {
    // 7102: "Each Hound must be within 3" of a chosen point in range" (12").
    const id = act([{ t: 'point', range: 12 }], [{ op: 'summon', key: 'mon.summon.carrion-hound', n: 2, at: 'point', within: 3 }]);
    const t = T(['A...............'], { A: H([id]) }).start('A').act(go(id), [8, 0]);
    const l = t.s.units.filter((u) => u.kind === 'summon');
    expect(l.length).toBe(2);
    const asked = t.asked.filter((q) => q.options.some((o) => o.sq !== undefined));
    expect(asked.length).toBe(2);
    const far = (q: number): number => { const x = Math.abs((q % t.s.map.w) - 8), y = Math.floor(q / t.s.map.w); return Math.max(x, y) + Math.min(x, y) / 2; };
    expect(Math.max(...asked[0].options.map((o) => far(o.sq!)))).toBe(3);
    // The point itself is one choice among many.
    expect(asked[0].options.length).toBeGreaterThan(10);
  });
});

/* ------------------------------------------------------ 5. facts */

describe('Facts: marks, sources, gear, Powers, and what happened', () => {
  it('classes.25: a mark belongs to its maker', () => {
    // 2888: "your first weapon attack during each of your activations against your Marked for Death target"; 2874: + 3 damage.
    const mark = act([{ t: 'unit', who: 'enemy', range: 12 }], [{ op: 'revoke', to: 'enemies(self, 99)', rule: 'vq.mark', own: true }, { op: 'grant', to: 't0', rule: { name: 'Marked', mods: [] }, until: 'adventure' }], { cost: { ap: 0 } });
    const inner = `${mark}#act.go.do.1.rule`;
    const hunt = M({ q: 'dmg', v: 3, if: `atk.weapon && has(tgt, '${inner}', self)` });
    const who = { A: { ...SWORD, rules: [mark, hunt] }, B: { ...SWORD, rules: [mark, hunt] }, C: foe([], { hp: 60 }), D: foe([], { hp: 60 }) };
    const t = T(['ACB', '.D.'], who).start('A').act(go(mark), 'C').dice([10, 5]).act('attack:0', 'C');
    expect(hurt(t, 'C')).toBe(5 + 3 + 3);
    // For B, C is no mark, though A has marked them.
    t.end().start('B').dice([10, 5]).act('attack:0', 'C');
    expect(hurt(t, 'C')).toBe(11 + 5 + 3);
    // Both may mark the same one, and ending one of them leaves the other (2.1.2 would hide a second copy).
    t.act(go(mark), 'C');
    expect([ask(t, `has(tgt, '${inner}', self)`, 'A', 'C'), ask(t, `has(tgt, '${inner}', self)`, 'B', 'C')]).toEqual([true, true]);
    does(t, 'B', [{ op: 'revoke', to: 'all()', rule: inner, own: true }]);
    expect([ask(t, `has(tgt, '${inner}', self)`, 'A', 'C'), ask(t, `has(tgt, '${inner}', self)`, 'B', 'C'), ask(t, `has(tgt, '${inner}')`, 'B', 'C')]).toEqual([true, false, true]);
  });
  it('consumables.3: a filter for a weapon in the bag', () => {
    // 4218: "A melee blunt weapon you hold." 4197 takes a Sling.
    const oil = act([{ t: 'item', if: "wpn(n('item'), 'melee') && wpn(n('item'), 'blunt') && n('held')" }], [{ op: 'note', text: 'x' }]);
    const items = [it1('wpn.quarterstaff', { slot: 'both' }), it1('wpn.longsword'), it1('wpn.sling'), it1('wpn.club')];
    const t = T(['A'], { A: H([oil], { rec: { items } }) }).start('A'), i = (e: string): number => t.u('A').items.findIndex((x) => x.e === e);
    expect(legal.targets(t.s, 0, go(oil)).picks.map((x) => Number(x.id))).toEqual([i('wpn.quarterstaff')]);
    const facts = (e: string): boolean[] => ['melee', 'ranged', 'blunt', 'slashing', 'thrown', 'wpn.sling'].map((k) => test(`wpn(${i(e)}, '${k}')`, look(t, 'A')));
    expect([facts('wpn.sling'), facts('wpn.longsword')]).toEqual([[false, true, true, false, false, true], [true, false, false, true, false, false]]);
    expect([ask(t, "holds(self, 'melee')", 'A'), ask(t, "holds(self, 'ranged')", 'A')]).toEqual([true, false]);
  });
  it('consumables.14: the kind of thing that a Source comes from', () => {
    // 4268: "Resistant to all damage from Powers, scrolls, and effects from special items".
    const magic = "atk.of('power') || atk.of('scroll') || atk.of('special')";
    const src = (k: string, ent: string): never => ({ s: null, self: 0, tgt: 0, by: 0, own: 0, it: 0, src: { k, ent, v: {} } }) as never;
    const is = (k: string, ent: string): boolean => test(magic, src(k, ent));
    // The zone of a Power is still the Power, and a potion, a weapon, and a Monster's ability are none of them.
    expect([is('power', 'pow.arcane.fireball'), is('zone', 'pow.arcane.fireball'), is('scroll', 'scr.arcane.t3.scroll-of-meteor-swarm'), is('item', 'itm.karnessas-iron-seal')]).toEqual([true, true, true, true]);
    expect([is('attack', 'wpn.longsword'), is('item', 'pot.t2.oil-of-shillelagh'), is('ability', 'mon.orc.shield-wall'), is('hazard', 'psn.t3.mindlock-venom')]).toEqual([false, false, false, false]);
    expect([test("atk.of('potion')", src('item', 'pot.t2.oil-of-shillelagh')), test("atk.of('ability')", src('ability', 'mon.orc.shield-wall'))]).toEqual([true, true]);
  });
  it('consumables.15 and powers-1.10: whom a Source aims at, and whom it only affects', () => {
    // 6000: "whenever an enemy declares an attack against the warded ally". 4220: Checks of harmful Powers against you.
    const t = T(['A.B', 'C'], { A: H(), B: H(), C: foe() }), src = { tg: [1], aff: [1, 2], v: {} };
    const says = (e: string): boolean => test(e, { ...(look(t, 'B', 'A') as object), src } as never);
    expect([says('in(atk.tg, self)'), says('in(atk.tg, tgt)'), says('in(atk.aff, self)'), says('atk.at(self)')]).toEqual([true, false, true, true]);
    // The hook knows them all: this ward costs whoever attacks A the first time 1 HP, and an attack at B nothing.
    const ward = on({ at: 'attackDeclared', who: 'enemy', if: "in(atk.tg, own) || in(atk.tg, self)", do: [{ op: 'lose', to: 'by', roll: '1' }] });
    const at = (who: string): number => { const u = T(['AC', '.B'], { A: H([ward]), B: H(), C: foe([], { plain: [3, 0, 0, 0], rec: { items: [it1('wpn.longsword')] } }) }).start('C').act('attack:0', who); return hurt(u, 'C'); };
    expect([at('A'), at('B')]).toEqual([1, 0]);
  });
  it("powers-1.10 (6000): e('targets') of attackDeclared holds every target of a Sweep, where tgt is only the first", () => {
    const mine = on({ at: 'attackDeclared', who: 'enemy', if: "in(e('targets'), self)", do: [{ op: 'lose', to: 'by', roll: '1' }] }), first = on({ at: 'attackDeclared', who: 'enemy', if: 'tgt == self', do: [{ op: 'lose', to: 'by', roll: '1' }] });
    const cost = (r: string, sweep: boolean): number => { const t = T(['BC', 'A.'], { A: { plain: [4, 0, 0, 0], ap: 3, rec: { items: [it1('wpn.great-falchion')] } }, B: foe([], { hp: 60 }), C: foe([r], { hp: 60 }) }).start('A'); if (sweep) t.act('attack:0', { opts: ['sweep'] }); else t.act('attack:0', 'B'); return hurt(t, 'A'); };
    expect([cost(mine, true), cost(first, true), cost(mine, false)]).toEqual([1, 0, 0]);
  });
  it('consumables.49: Powers that somebody knows', () => {
    // 4424: "knows one or more Divine Prayers". 4437: "knows at least one Power". A Monster knows none.
    const div = Object.keys((DATA as never as { powers: Record<string, unknown> }).powers ?? {}).find((x) => x.startsWith('pow.divine.')) ?? 'pow.divine.sanctuary';
    const t = T(['AB', 'W'], { A: H([], { rec: { powers: [div] } }), B: H([], { rec: { powers: ['pow.arcane.arcane-dart'] } }), W: mon('mon.dire-wolf') });
    const l = (e: string): boolean[] => ['A', 'B', 'W'].map((k) => ask(t, e, k));
    expect([l("knows(self, 'divine') > 0"), l("knows(self, 'any') > 0"), l("knows(self, 'arcane', 0) == 1"), l("knows(self, 'arcane', 2) > 0")]).toEqual([[true, false, false], [true, true, false], [false, true, false], [false, false, false]]);
  });
  it('consumables.55: spaces that they stood in during this round', () => {
    // 4291: "any space you previously occupied this round".
    const back = act([{ t: 'square', range: 'global', los: false, if: 'been(self, $sq)' }], [{ op: 'teleport', who: 'self', d: 24, to: 't0', los: false }], { cost: { ap: 0 } });
    const t = T(['A.........'], { A: H([back]) }).round().start('A').move(3, 0).shift(4, 0);
    expect([[0, 0], [3, 0], [6, 0], [1, 1]].map(([x, y]) => t.no(go(back), [x, y]) === null)).toEqual([true, true, false, false]);
    expect(xy(t.act(go(back), [0, 0]), 'A')).toEqual([0, 0]);
    // The next round forgets them.
    t.end().round().start('A');
    expect([t.no(go(back), [3, 0]) === null]).toEqual([false]);
  });
  it('gear.41: a Summon that you control', () => {
    // 5118: "a Summon you control".
    const call = act([{ t: 'point', range: 6 }], [{ op: 'summon', key: 'mon.summon.carrion-hound', at: 'point' }]);
    const t = T(['A......B'], { A: H([call]), B: H([call]) }).start('A').act(go(call), [2, 0]).end().start('B').act(go(call), [5, 0]);
    const [mine, theirs] = t.s.units.filter((u) => u.kind === 'summon').map((u) => u.id);
    const own = (who: string, u: number): boolean => test('tgt.maker == self', { ...(look(t, who) as object), tgt: u } as never);
    expect([own('A', mine), own('A', theirs), own('B', theirs), own('A', t.id('B'))]).toEqual([true, false, true, false]);
    expect(ask(t, "count('allies', self, 99, it.maker == self) == 1", 'A')).toBe(true);
  });
  it('heroes.7: damage by one combatant to another in this round', () => {
    // 2546: "This rule does not apply to a Monster you damaged this round": HP that somebody lost otherwise is no damage (1570).
    const t = T(['ACB'], { A: SWORD, B: H(), C: mon('mon.ogre') }), was = "damagedBy(tgt, self, 'round') > 0", act1 = "damagedBy(tgt, self, 'act') > 0";
    expect(ask(does(t, 'A', [{ op: 'lose', to: 'enemies(self, 1)', roll: '2' }]), was, 'A', 'C')).toBe(false);
    t.start('A').dice([10, 5]).act('attack:0', 'C');
    expect([ask(t, was, 'A', 'C'), ask(t, act1, 'A', 'C'), ask(t, was, 'B', 'C')]).toEqual([true, true, false]);
    t.free().end().round();
    expect([ask(t, was, 'A', 'C'), ask(t, 'damagedBy(tgt, self) > 0', 'A', 'C')]).toEqual([false, true]);
  });
  it('monsters.43: whom a movement went through', () => {
    // 10236: "each combatant passed adjacent suffers 2d6 blunt damage". 7770: those whose spaces it moved through.
    const quake = on({ at: 'moveEnd', do: [{ op: 'cond', to: 'passed(adj)', c: 'slowed' }] });
    const t = T(['A.....', '..B...', '', '....C.'], { A: H([quake]), B: foe([], { hp: 0, cond: { knockedOut: true } }), C: foe() }).start('A').move(5, 0);
    expect([has(t, 'B', 'slowed'), has(t, 'C', 'slowed'), has(t, 'A', 'slowed')]).toEqual([true, false, false]);
    const over = on({ at: 'moveEnd', do: [{ op: 'cond', to: 'passed', c: 'slowed' }] });
    const u = T(['A.B..', '#####', '..C..'], { A: H([over]), B: H(), C: H() }).start('A').move(4, 0);
    expect([has(u, 'B', 'slowed'), has(u, 'C', 'slowed')]).toEqual([true, false]);
  });
  it('scenarios.23: gear that somebody carries, and pays with', () => {
    // 11567: "Make a DEX Check with Lockpicks". 11956: 1 fire damage "unless they declare the use of a Waterskin" (1 use).
    const sun = on({ at: 'actEnd', if: "self.spentOn('move') >= 2 || self.used('act:attacks') > 0", do: [{ op: 'may', label: 'Drink from a Waterskin', cost: { ap: 0, item: { e: 'gear.waterskin' } }, do: [], else: [{ op: 'damage', to: 'self', roll: '1', type: 'fire' }] }] });
    const hero = (l: ItemInst[]): Who => H([sun], { rec: { items: l } });
    const walk = (l: ItemInst[], ...say: string[]): Table => T(['A.........'], { A: hero(l) }).say(...say).start('A').move(5, 0).move(9, 0).end();
    const dry = walk([]), wet = walk([it1('gear.waterskin', { q: 2 })], 'yes');
    expect([hurt(dry, 'A'), hurt(wet, 'A'), wet.u('A').items.map((x) => x.q)]).toEqual([1, 0, [1]]);
    // Without a Waterskin nobody asks, and 1 AP is not enough.
    expect(dry.asked).toEqual([]);
    expect(hurt(T(['A.........'], { A: hero([]) }).start('A').move(5, 0).end(), 'A')).toBe(0);
    const t = T(['AB'], { A: H([], { rec: { items: [it1('gear.lockpicks')] } }), B: H() });
    // A lit Torch is a rule of the gear that gives light. The light of a Power is no Torch.
    C.addRule('vq.torch', 'gear.torch', { name: 'Torch', mods: [{ q: 'light', v: 3, if: "self.x('lit') == 1" }] });
    C.addRule('vq.glow', 'pow.divine.light', { name: 'Glow', mods: [{ q: 'light', v: 3 }] });
    const l = T(['ABC'], { A: H(['vq.torch']), B: H(['vq.torch']), C: H(['vq.glow']) }).set((s) => { s.units[0].x = { ...s.units[0].x, lit: 1 }; });
    expect(['A', 'B'].map((k) => ask(t, "item(self, 'gear.lockpicks') > 0", k))).toEqual([true, false]);
    expect(['A', 'B', 'C'].map((k) => ask(l, "lit(self) == 'gear.torch'", k))).toEqual([true, false, false]);
  });
  it('scenarios.25: AP spent in this activation, and on what', () => {
    // 11971: "3 AP or more". 11956: "2 AP or more on Move actions".
    const t = T(['A.........W'], { A: SWORD, W: mon('mon.dire-wolf') }).start('A');
    const says = (...l: string[]): boolean[] => l.map((e) => ask(t, e, 'A'));
    expect(says('self.spent == 0', "self.spentOn('move') == 0")).toEqual([true, true]);
    t.move(5, 0);
    expect(says('self.spent == 1', "self.spentOn('move') == 1", "self.spentOn('attack') == 0")).toEqual([true, true, true]);
    t.move(9, 0).dice([10, 5]).act('attack:0', 'W');
    expect(says('self.spent >= 3', "self.spentOn('move') == 2", "self.spentOn('attack') == 1")).toEqual([true, true, true]);
    // The next activation begins with nothing.
    t.free().end().round().start('A');
    expect(says('self.spent == 0', "self.spentOn('move') == 0")).toEqual([true, true]);
    // The hook says on what, and how much: "whenever they spend AP on a Move".
    const tax = on({ at: 'apSpent', if: "e('kind') == 'move' && amount == 1", do: [{ op: 'lose', to: 'self', roll: '1' }] });
    expect(hurt(T(['A..'], { A: H([tax]) }).start('A').move(1, 0).act('wait'), 'A')).toBe(1);
  });
});

/* ------------------------------------------------------ 6. without a player */

describe('Choices of Monsters and of nobody', () => {
  it('monsters.2: a tie among enemies goes to the lowest HP, then to whoever hurt them last (7683 to 7689)', () => {
    const t = T(['AOB'], { A: H([], { hp: 20 }), B: H([], { hp: 12 }), O: mon('mon.orc') });
    // No roll: B has fewer HP. "Others", the combatants of either side, are settled in the same way (R-174 as amended, 7788). Among allies a die decides.
    expect(does(t, 'O', [{ op: 'cond', to: 'nearest(enemies(self, 8))', c: 'slowed' }]).evs('rd')).toEqual([]);
    expect([has(t, 'A', 'slowed'), has(t, 'B', 'slowed')]).toEqual([false, true]);
    const o = does(T(['AOB'], { A: H([], { hp: 20 }), B: H([], { hp: 12 }), O: mon('mon.orc') }), 'O', [{ op: 'cond', to: 'nearest(others(self, 8))', c: 'slowed' }]);
    expect([o.evs('rd').length, has(o, 'A', 'slowed'), has(o, 'B', 'slowed')]).toEqual([0, false, true]);
    expect(does(T(['AOB'], { A: mon('mon.goblin'), B: mon('mon.goblin'), O: mon('mon.orc') }), 'O', [{ op: 'cond', to: 'nearest(allies(self, 8))', c: 'slowed' }]).evs('rd').length).toBe(1);
  });
  it('heroes.11: several ops on one nearest combatant name the same one', () => {
    // 8275: "the nearest combatant within 2" must pass a STR Check or become Prone": the same one suffers what follows.
    const t = does(T(['AOB'], { A: H(), B: H(), O: mon('mon.orc') }), 'O', [{ op: 'each', of: 'nearest(others(self, 2))', do: [{ op: 'cond', to: 'it', c: 'slowed' }, { op: 'cond', to: 'it', c: 'prone' }] }]);
    const both = ['A', 'B'].map((k) => [has(t, k, 'slowed'), has(t, k, 'prone')]);
    expect(both.map(([a, b]) => a === b)).toEqual([true, true]);
    expect(both.filter(([a]) => a).length).toBe(1);
  });
  it('powers-2.9 and powers-1.23: the choices of a Monster obey the same words', () => {
    const chain: TargetSpec[] = [{ t: 'unit', who: 'enemy', range: 12 }, { t: 'unit', who: 'enemy', n: 2, upTo: true, range: 'global', chain: 4 }];
    const wall: TargetSpec[] = [{ t: 'area', shape: { wall: 6 }, range: 12 }];
    for (let seed = 1; seed < 9; seed++) {
      const t = T(['A..B...C..', '....W.....', '.........D'], { A: H(), B: H(), C: H(), D: H(), W: mon('mon.dire-wolf') }, { seed });
      t.run((g: G) => {
        const u = g.s.units[t.id('W')], c = ctx({ self: u.id, tgt: u.id, by: u.id, own: u.id, ent: 'rule.5' });
        for (const l of [chain, wall]) { const sel = AUTO.sel(g, u, l, c, 'test'); expect(sel).not.toBe(null); expect(selNo(g.s, u, l, sel!, c)).toBe(null); }
      });
    }
  });
  it('scenarios.2: somebody else as the Primary Target (11536, 11572)', () => {
    // "They treat the combatant that caused the disturbance as their Primary Target until that target is no longer legal."
    const anger: Op[] = [{ op: 'grant', to: 'monsters()', rule: { name: 'Anger', mods: [{ q: 'priority', v: 9, if: "same(tgt, v('t'))" }] }, v: { t: 'by.id' }, until: 'adventure' }];
    const grip = on({ at: 'actStart', do: [{ op: 'cond', to: 'self.primary', c: 'slowed' }] });
    const at = (x: string | null): string[] => { const t = T(['B.W....A'], { A: H(), B: H(), W: mon('mon.dire-wolf', { rules: [grip] }) }); if (x) does(t, null, anger, { by: t.id(x) }); t.start('W'); return ['A', 'B'].filter((k) => t.evs('cond').some((e) => e.c === 'slowed' && e.u === t.id(k))); };
    // B is nearer, and A is the one whom they blame.
    expect([at(null), at('A')]).toEqual([['B'], ['A']]);
  });
  it('refuses a target that asks for what it cannot have', () => {
    const t = (x: TargetSpec, first?: TargetSpec): string => bad(() => act(first ? [first, x] : [x], []));
    expect(t({ t: 'point', range: 6, chain: 4 })).toContain("t: 'unit'");
    expect(t({ t: 'unit', empty: true })).toContain("t: 'area'");
    expect(t({ t: 'unit', distinct: true })).toContain('earlier choice');
    expect(t({ t: 'unit', withn: 3 } as never)).toContain('unknown key "withn"');
    expect(t({ t: 'unit', together: '8x' as never })).not.toBe('');
    expect(t({ t: 'square', near: [0, 1] }, { t: 'unit' })).toBe('');
    expect(bad(() => R({ reacts: [{ id: 'x', on: 'resolve', cost: { ap: 1, item: { e: 'gear.waterskin' } } }] }))).toContain('A Reaction costs no item');
    expect(bad(() => C.addProg(`vq.p${n++}`, 'rule.5', [{ op: 'summon', key: 'mon.summon.carrion-hound', at: 'near', within: 3 }]))).toContain('from a place');
  });
});
