// The adventure layer: Monsters that a rule places or wakes, whom they choose, allegiance that changes, rules held by a party or by the
// battlefield, rewards, and the ways off the board. Every number is a line of the manuscript.
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { C, legal, ready, table, type Table } from '../kit.ts';
import { cloneState } from '../../src/engine/clone.ts';
import { compile } from '../../src/engine/expr.ts';
import { ctx, openSrc, type Ctx } from '../../src/engine/flow.ts';
import { lookCtx } from '../../src/engine/target.ts';
import { wakeCheck } from '../../src/engine/move.ts';
import { D } from '../../src/engine/data.ts';
import { foes, primaryOf } from '../../src/monsters/target.ts';
import type { ActSpec, Climate, Obj, Op, RuleSpec, Uid, Unit } from '../../src/engine/types.ts';
import { SCN } from '../../src/scenarios/registry.ts';
import type { ScenarioDef } from '../../src/scenarios/types.ts';

const ID = 'fx.voc-adventure.';
let n = 0;
const rule = (name: string, spec: RuleSpec): string => { const id = ID + name; if (!C.rules.has(id)) C.addRule(id, id, { name, ...spec }); return id; };
type One = Record<string, unknown>;
type Abs = [number, number, number, number];
const hero = (x: One = {}, ab: Abs = [0, 0, 0, 0]): One => ({ plain: ab, ap: 3, ...x });
const rival = (x: One = {}): One => ({ plain: [0, 0, 0, 0], side: 1, ap: 3, ...x });
const wolf = (x: One = {}): One => ({ m: 'mon.dire-wolf', ...x });
const put = (rows: string[], who: Record<string, One>, x: One = {}): Table => table({ rows, who, ...x } as never);
/** Runs ops as an effect of `who` that comes from the entry `ent`. Nobody: the rule of the scenario itself. */
const run = (t: Table, who: string, ops: Op[], x: Partial<Ctx> = {}, ent = `${ID}p${n++}`): Table => {
  C.addProg(`${ent}#do`, ent, ops);
  const u = who ? t.id(who) : -1;
  return t.run((g) => g.push('prog', { c: ctx({ self: u, tgt: u, by: u, own: u, ent, ...x }), ps: [{ p: `${ent}#do`, i: 0 }] }));
};
/** Why the loader refuses these ops, or null. */
const refused = (ops: unknown[]): string | null => { try { C.addProg(`${ID}bad${n++}#do`, `${ID}bad`, ops as Op[]); return null; } catch (e) { return (e as Error).message; } };
const act = (name: string, a: Omit<ActSpec, 'id'>, more: RuleSpec = {}): { r: string; go: string } => { const r = rule(name, { ...more, acts: [{ id: 'go', name, ...a }] }); return { r, go: `ability:${r}#act.go` }; };
const obj = (t: Table, key: string): Obj => { const o = t.s.objs.find((x) => x.key === key && !x.gone); if (!o) throw new Error(`No object ${key}`); return o; };
const on = (t: Table, key: string, how = ''): string => { const o = obj(t, key), h = (o.acts ?? []).find((x) => x.endsWith(how)); return `interact:${o.id}:${h}`; };
const has = (t: Table, who: string, c: string): boolean => t.u(who).cond.some((x) => x.c === c);
const says = (t: Table, e: string, who: string, x: Partial<Ctx> = {}): unknown => compile(e)(lookCtx(t.s, ctx({ self: t.id(who), own: t.id(who), ...x })));
const buttons = (t: Table): string[] => legal.actions(t.s, t.s.ask!.u).filter((x) => !x.no).map((x) => x.id);
const coins = (t: Table, side = 0): number => t.s.parties[side]!.coins.reduce((n, c) => n + c.n, 0);
/** Whom this Monster would choose as their Primary Target, by letter. */
const picks = (t: Table, who: string): string[] => primaryOf(t.s, t.u(who)).tied.map((i) => t.s.units[i].name);

const DART = 'pow.arcane.arcane-dart', BLAST = 'pow.arcane.fireball';
beforeAll(async () => {
  await ready();
  if (!C.powers.has(DART)) C.addPower(DART, { id: DART, target: [{ t: 'unit', who: 'any', range: 12 }], do: [{ op: 'damage', to: 't0', roll: '1d4', type: 'arcane' }] });
});

/* -------------------------------------------------- whom a Monster chooses */

describe('whom a Monster chooses (heroes.6, scenarios.24)', () => {
  // 2180: "Until the end of the round, each Awake Monster within 12" treats this Hero as 2" closer when selecting their Primary Target."
  it('a Hero counts as closer for the choice of the Primary Target alone (2180)', () => {
    const BELL: RuleSpec = { mods: [{ q: 'aiCloser', v: 2, if: 'tgt.awake && dist(self, tgt) <= 12' }] };
    // C is 4" away and A 5".
    const t = put(['W....A', '......', '......', '......', 'C.....'], { W: wolf(), A: hero(), C: hero() });
    expect(picks(t, 'W')).toEqual(['C']);
    run(t, 'A', [{ op: 'grant', to: 'self', rule: BELL, until: 'roundEnd' }]);
    expect(picks(t, 'W')).toEqual(['A']);
    expect(says(t, 'dist(self, tgt)', 'A', { tgt: t.id('W') })).toBe(5);
    t.round();
    expect(picks(t, 'W')).toEqual(['C']);
  });
  it('2" closer is not enough for someone who is 3" farther away (2180)', () => {
    const t = put(['W......A', '........', '........', '........', 'C.......'], { W: wolf(), A: hero(), C: hero() });
    run(t, 'A', [{ op: 'grant', to: 'self', rule: { mods: [{ q: 'aiCloser', v: 2 }] }, until: 'roundEnd' }]);
    expect(picks(t, 'W')).toEqual(['C']);
  });
  // 2546: "they ignore you if they have LOS to another non-Monster combatant within 8" of you that is no farther from that Monster than you are.
  // This rule does not apply to a Monster you damaged this round or that is Engaged with you."
  const SHEPHERD = (): string => rule('Shepherd', { mods: [{ q: 'priority', v: 'never', if: "!adj(self, tgt) && !damagedBy(tgt, self, 'round') && count('others', self, 8, it != tgt && !it.monster && los(tgt, it) && dist(tgt, it) <= dist(tgt, self)) > 0" }] });
  it('a Shepherd is ignored while another is as near (2546)', () => {
    const who = { W: wolf(), A: hero({ rules: [SHEPHERD()], hp: 1 }), C: hero() };
    // Both 4" away, and A has the lowest HP.
    const t = put(['W...A', '.....', '.....', '.....', 'C....'], who);
    expect(picks(t, 'W')).toEqual(['C']);
    expect(picks(put(['W...A', '.....', '.....', '.....', 'C....'], { ...who, A: hero({ hp: 1 }) }), 'W')).toEqual(['A']);
    // Farther away than the Shepherd: the rule says nothing.
    expect(picks(put(['W...A..', '.......', '.......', '.......', '.......', 'C......'], who), 'W')).toEqual(['A']);
    // Damaged by the Shepherd in this round.
    run(t, 'A', [{ op: 'damage', to: 'tgt', roll: '1d4', type: 'fire' }], { tgt: t.id('W') });
    expect(picks(t, 'W')).toEqual(['A']);
  });
  it('a Shepherd who is Engaged with the Monster is not ignored, and one beside another is not attacked (2546)', () => {
    const t = put(['.C.', 'AW.'], { W: wolf(), A: hero({ rules: [SHEPHERD()] }), C: hero() });
    expect(foes(t.s, t.u('W')).map((x) => x.name).sort()).toEqual(['A', 'C']);
  });
  // 12510: "Prioritize the valid Hero carrying the Star Lens. If no valid Hero carries it, prioritize valid Heroes inside the dome."
  it('a rank above another, and the normal order without either (12510)', () => {
    const r = rule('Lens', { mods: [{ q: 'priority', v: 2, if: "tgt.hero && tgt.bears('lens')" }, { q: 'priority', v: 1, if: "tgt.hero && inMark(tgt, 'dome')" }] });
    const t = put(['W.C...A..B'], { W: wolf({ rules: [r] }), A: hero(), B: hero(), C: hero() });
    expect(picks(t, 'W')).toEqual(['C']);
    t.set((s) => { s.map = { ...s.map, zones: { ...s.map.zones, dome: [t.sq(6, 0)] } }; });
    expect(picks(t, 'W')).toEqual(['A']);
    run(t, 'B', [{ op: 'object', how: 'place', at: 'self', key: 'lens', carry: true, as: 'x' }, { op: 'object', how: 'take', of: '$x', to: 'self' }]);
    expect(picks(t, 'W')).toEqual(['B']);
  });
  // 12574: "Prioritize valid Heroes who are Interacting with the Gateway, then valid Heroes belonging to a party with 2 or more Trial Points."
  it('"Interacting with" is what somebody did in their latest activation, and tallies count for a party (12574)', () => {
    const r = rule('Gateway', { mods: [{ q: 'priority', v: 2, if: "tgt.hero && tgt.busy('gateway')" }, { q: 'priority', v: 1, if: "tgt.hero && tgt.tally('trial', 'party') >= 2" }] });
    const t = put(['W.C...A..', '........B'], { W: wolf({ rules: [r] }), A: hero(), B: rival(), C: hero() });
    run(t, '', [{ op: 'object', how: 'place', at: 't0', key: 'gateway', rule: { acts: [{ id: 'try', name: 'Trial', cost: { ap: 1 }, do: [{ op: 'check', who: 'self', ab: 'INT', pass: [{ op: 'tally', key: 'trial' }] }] }] } }], { sel: [{ sq: [t.sq(7, 0)] }] });
    expect(picks(t, 'W')).toEqual(['C']);
    run(t, 'B', [{ op: 'tally', key: 'trial' }]);
    expect(picks(t, 'W')).toEqual(['C']);
    run(t, 'B', [{ op: 'tally', key: 'trial' }]);
    expect(picks(t, 'W')).toEqual(['B']);
    // An attempt that fails is one as well.
    t.dice([20, 2]).start('A').act(on(t, 'gateway')).end();
    expect(picks(t, 'W')).toEqual(['A']);
    // It lasts until they have activated again.
    t.free().round();
    expect(picks(t, 'W')).toEqual(['A']);
    t.start('A').end();
    expect(picks(t, 'W')).toEqual(['B']);
  });
  // 12123: "Prioritize the valid Hero who most recently activated or attempted to activate a Standing Stone." 13380: "... the Hero who most recently failed that Check."
  it('the last one who did it (12123, 13380)', () => {
    const r = rule('Warden', { mods: [{ q: 'priority', v: 1, if: "tgt == lastTo('stone')" }] }), q = rule('Spirit', { mods: [{ q: 'priority', v: 1, if: "tgt == lastTo('unbound', 'round')" }] });
    const t = put(['W.C...A.B'], { W: wolf({ rules: [r] }), A: hero(), B: hero(), C: hero() });
    run(t, '', [{ op: 'object', how: 'place', at: 't0', key: 'north', kind: 'stone', rule: { acts: [{ id: 'wake', name: 'Activate', cost: { ap: 1 }, do: [] }] } }], { sel: [{ sq: [t.sq(7, 0)] }] });
    t.start('A').act(on(t, 'north')).end();
    expect(picks(t, 'W')).toEqual(['A']);
    t.start('B').act(on(t, 'north')).end();
    expect(picks(t, 'W')).toEqual(['B']);
    t.round().round();
    expect(picks(t, 'W')).toEqual(['B']);
    const z = put(['W.C...A.B'], { W: wolf({ rules: [q] }), A: hero(), B: hero(), C: hero() });
    run(z, 'B', [{ op: 'check', who: 'self', ab: 'SPI', tn: 99, fail: [{ op: 'tally', key: 'unbound' }] }]);
    expect(picks(z, 'W')).toEqual(['B']);
    z.round();
    expect(picks(z, 'W')).toEqual(['C']);
  });
  // 12268: "Prioritize valid Heroes who are harvesting a Silk Bundle or attacking an accompanying Giant Tarantula."
  it('a tally can count for somebody else: whoever attacked this one (12268)', () => {
    const guard = rule('Accompanying', { on: [{ at: 'attackDone', who: 'enemy', if: 'atk.at(self)', do: [{ op: 'tally', key: 'spiders', who: 'it' }] }] }), r = rule('Broodmother', { mods: [{ q: 'priority', v: 1, if: "tgt.busy('silk') || tgt.busy('spiders')" }] });
    const t = put(['W.C...A', '......X'], { W: wolf({ rules: [r] }), X: wolf({ rules: [guard] }), A: hero({ rec: { items: [{ e: 'wpn.dagger', q: 1 }] } }), C: hero() });
    t.start('A').act('attack:0', 'X').end();
    expect(says(t, "tgt.busy('spiders')", 'W', { tgt: t.id('A') })).toBe(true);
    expect(picks(t, 'W')).toEqual(['A']);
  });
  it('a misspelt word is refused', () => {
    expect(() => compile("lastTwo('x')")).toThrow();
    expect(refused([{ op: 'tally', key: 'x', whom: 'by' }])).toMatch(/whom/);
  });
});

/* ------------------------------------------------ off the board, and back */

describe('ways off the board (scenarios.38)', () => {
  // 11484: "they move toward the Tunnel Exit and escape when they reach it."
  it('a Monster escapes with what they carry (11484)', () => {
    const t = put(['W...A'], { W: wolf({ rules: [rule('Thief', { mods: [{ q: 'custom', if: "e('k') == 'may:carry'" }] })] }), A: hero() });
    run(t, 'W', [{ op: 'object', how: 'place', at: 'self', key: 'gem', carry: true, as: 'x' }, { op: 'object', how: 'take', of: '$x', to: 'self' }, { op: 'remove', who: 'self', how: 'escaped' }]);
    expect(t.u('W').at).toBe('escaped');
    expect(t.s.objs[0].held).toBe(t.id('W'));
    expect(t.evs('defeat')).toEqual([]);
  });
  // 13052: "A Hero resolves being reduced to 0 HP under 5.8, including their Wound and Injuries Roll, then is removed as Defeated even if the roll restores HP.
  // A non-Hero is resolved as though reduced to 0 HP."
  const FALL: Op[] = [{ op: 'lose', to: 'tgt', roll: 'tgt.hp', sure: true }, { op: 'object', how: 'remove', of: 'carried', to: 'tgt' }, { op: 'remove', who: 'tgt', how: 'gone' }];
  it('a Hero falls into the Chasm: one Wound, one Injuries Roll, and out, but alive (13052)', () => {
    const t = put(['A.B', '..W'], { A: hero(), B: hero(), W: wolf() });
    // 16 or more would put them back on their feet.
    t.dice([20, 17, 'Injuries']);
    run(t, 'A', FALL);
    expect([t.u('A').wounds, t.u('A').at, t.evs('injury').length, t.evs('death').length]).toEqual([1, 'gone', 1, 0]);
    expect(t.u('A').hp).toBeGreaterThan(0);
    run(t.free(), 'B', FALL, { tgt: t.id('W') });
    expect([t.u('W').at, t.evs('defeat').length]).toEqual(['dead', 1]);
  });
  // 7766: "Remove the swallowed target from the battlefield and mark them as swallowed by that Monster ... At the end of each round, they suffer the listed
  // automatic damage ... may spend 1 AP during their activation to make a STR or DEX Check. On a success, place them Prone adjacent to the swallowing Monster."
  const GULP: Op[] = [{ op: 'remove', who: 'tgt', how: 'swallowed', rule: { name: 'Swallowed', on: [{ at: 'roundEnd', do: [{ op: 'damage', to: 'self', roll: '2d6', type: 'acid' }] }], acts: [{ id: 'escape', name: 'Cut a way out', cost: { ap: 1 }, do: [{ op: 'check', who: 'self', ab: ['STR', 'DEX'], pass: [{ op: 'back', who: 'self' }] }] }] } }];
  it('swallowed: the objective stays, the round ends in acid, and a Check brings them out Prone (7766)', () => {
    const t = put(['.....', '.W.A.', '.....'], { W: wolf(), A: hero({ hp: 30 }) });
    run(t, 'A', [{ op: 'object', how: 'place', at: 'self', key: 'gem', carry: true, as: 'x' }, { op: 'object', how: 'take', of: '$x', to: 'self' }]);
    run(t, 'W', GULP, { tgt: t.id('A') });
    expect([t.u('A').at, t.u('A').by, obj(t, 'gem').sq]).toEqual(['swallowed', t.id('W'), t.sq(3, 1)]);
    t.dice([6, 3], [6, 4]).round();
    expect(t.u('A').hp).toBe(23);
    // Nothing else can be done in there.
    t.free().start('A');
    const l = buttons(t);
    expect(l.filter((x) => x !== 'wait' && x !== 'end')).toHaveLength(1);
    t.dice([20, 15], [4, 1, 'returns']).act(l.find((x) => x.endsWith('escape'))!);
    expect([t.u('A').at, has(t, 'A', 'prone'), says(t, 'adj(self, tgt)', 'A', { tgt: t.id('W') })]).toEqual(['in', true, true]);
    expect(t.u('A').rules).toEqual([]);
    t.free().end().round();
    expect(t.u('A').hp).toBe(23);
  });
  it('the death of the Monster frees whoever is inside (7766)', () => {
    const t = put(['.W.A.'], { W: wolf(), A: hero() });
    run(t, 'W', GULP, { tgt: t.id('A') });
    run(t, 'A', [{ op: 'remove', who: 'tgt', how: 'defeated' }], { tgt: t.id('W') });
    expect([t.u('W').at, t.u('A').at, has(t, 'A', 'prone'), t.u('A').rules.length]).toEqual(['dead', 'in', true, 0]);
  });
  // 14053: "Remove them from the battlefield and place a Burrow marker in the space they occupied ... place their Huge footprint centred on the marker if legal."
  it('burrowed: away from the board, and up again at the marker (14053)', () => {
    const t = put(['.....', '.W...', '.....', '.....', '......A'], { W: wolf(), A: hero() });
    run(t, 'W', [{ op: 'object', how: 'place', at: 'self', key: 'burrow', kind: 'marker', pass: true }, { op: 'remove', who: 'self', how: 'burrowed' }]);
    expect([t.u('W').at, picks(t, 'A')]).toEqual(['burrowed', []]);
    run(t, 'W', [{ op: 'object', how: 'move', of: 'obj:burrow', at: 't0' }, { op: 'back', who: 'self', at: 'obj:burrow' }, { op: 'object', how: 'remove', of: 'obj:burrow' }], { sel: [{ sq: [t.sq(4, 3)] }] });
    expect([t.u('W').at, t.u('W').sq]).toEqual(['in', t.sq(4, 3)]);
    // Nobody comes back who was never away.
    run(t, 'A', [{ op: 'back', who: 'self', at: 't0' }], { sel: [{ sq: [t.sq(0, 0)] }] });
    expect(t.u('A').sq).toBe(t.sq(6, 4));
  });
  it('unknown words are refused', () => {
    expect(refused([{ op: 'remove', who: 'self', how: 'eaten' }])).toMatch(/eaten/);
    expect(refused([{ op: 'remove', who: 'self', how: 'gone', rule: {} }])).toMatch(/rule/);
    expect(refused([{ op: 'back', who: 'self', to: 'own' }])).toMatch(/to/);
  });
});

/* ------------------------------------------------------ five small things */

describe('five small arguments and keys (scenarios.39)', () => {
  // 11288: "prevent that Wound but resolve their Injuries Roll normally. This cannot prevent Decapitated or a third Wound."
  const TREE = (): string => rule('Wisdom', { on: [{ at: 'zeroAfter', once: 'next', do: [{ op: 'nowound', to: 'self', injury: true }] }] });
  it('a Wound is prevented and the Injuries Roll is not (11288)', () => {
    const fell = (wounds: number, r: number): Table => { const t = put(['A.B'], { A: hero({ rules: [TREE()] }), B: hero() }); t.set((s) => { s.units[t.id('A')].wounds = wounds; }); return run(t.dice([20, r, 'Injuries']), 'A', [{ op: 'lose', to: 'self', roll: 'self.hp' }]); };
    const a = fell(1, 4);
    expect([a.u('A').wounds, a.evs('injury').length, a.u('A').injuries]).toEqual([1, 1, [4]]);
    expect(fell(0, 1).u('A').at).toBe('dead');
    const t = put(['A.B'], { A: hero({ rules: [TREE()] }), B: hero() });
    t.set((s) => { s.units[t.id('A')].wounds = 2; });
    run(t, 'A', [{ op: 'lose', to: 'self', roll: 'self.hp' }]);
    expect([t.u('A').wounds, t.u('A').at]).toEqual([3, 'dead']);
  });
  // 14594: "An enemy within the Aura that rolls 18+ on a d20 must reroll and use the lower result."
  it('a d20 of 18 or more is rolled again, and the lower result counts (14594)', () => {
    const r = rule('Misfortune', { aura: [{ r: 3, who: 'enemy', mods: [{ q: 'rerollHigh', v: 18 }] }] }), CHECK: Op[] = [{ op: 'check', who: 'self', ab: 'STR', pass: [{ op: 'tally', key: 'ok' }] }];
    const t = put(['W..A....B'], { W: wolf({ rules: [r] }), A: hero(), B: hero() });
    run(t.dice([20, 18], [20, 5]), 'A', CHECK);
    expect(t.evs('check').at(-1)).toMatchObject({ nat: 5, ok: false });
    run(t.dice([20, 18], [20, 20]), 'A', CHECK);
    expect(t.evs('check').at(-1)).toMatchObject({ nat: 18, ok: true });
    run(t.dice([20, 17]), 'A', CHECK);
    expect(t.evs('check').at(-1)).toMatchObject({ nat: 17 });
    run(t.dice([20, 20]), 'B', CHECK);
    expect(t.evs('check').at(-1)).toMatchObject({ nat: 20 });
    expect(t.left).toBe(0);
  });
  // 14365: "allied Monsters within 8" gain protection until the end of the round: enemy Casting Checks for Powers and scrolls that target them or include them in an area have Disadvantage."
  it('a Casting Check is harder for whoever aims at the holder, or has them in the area (14365)', () => {
    const r = rule('Ritual Chant', { mods: [{ q: 'castDisOn', if: 'enemy(self, tgt)' }] });
    const cast = (tgt: string): unknown => { const t = put(['A...W', '....X'], { A: hero({ nrg: 5, rec: { powers: [DART] } }), W: wolf({ rules: [r] }), X: wolf() }); t.start('A').act(`power:${DART}`, tgt); return t.evs('check')[0].dis; };
    expect(cast('W')).toEqual(['Ritual Chant']);
    expect(cast('X')).toEqual([]);
    const t = put(['A...W', '....X'], { A: hero({ rec: {} }), W: wolf({ rules: [r] }), X: wolf() }), dis = (aff: string[]): unknown => { t.run((g) => { const s = openSrc(g, { k: 'power', by: t.id('A'), ent: BLAST, name: 'Blast', harmful: true, damaging: true, aff: aff.map((x) => t.id(x)) } as never); g.push('check', { u: t.id('A'), ab: 'INT', kind: 'cast', why: 'Cast', sid: s.id }); }); return t.evs('check').at(-1)!.dis; };
    expect(dis(['X', 'W'])).toEqual(['Ritual Chant']);
    expect(dis(['X'])).toEqual([]);
  });
  // 12583: "When a Power, scroll, or special item effect targets the Guardian, that effect has no effect on the Guardian. Resolve it against every other target normally."
  it('Powers do nothing to the Guardian, and weapons and other effects do (12583)', () => {
    const r = rule('Nullification', { mods: [{ q: 'unaffected', if: "atk.power || atk.scroll || atk.of('special')" }] });
    const t = put(['A...W.', '.....X'], { A: hero(), W: wolf({ rules: [r], hp: 40 }), X: wolf({ hp: 40 }) });
    const src = (k: string): Partial<Ctx> => { let id = -1; t.run((g) => { id = openSrc(g, { k, by: t.id('A'), ent: BLAST, name: 'Blast', harmful: true, damaging: true, types: ['arcane'], aff: [t.id('W'), t.id('X')] } as never).id; }); return { src: id }; };
    run(t, 'A', [{ op: 'damage', to: 'affected', roll: '1d6', type: 'arcane' }, { op: 'cond', to: 'affected', c: 'prone' }], src('power'), BLAST);
    expect([t.u('W').hp, has(t, 'W', 'prone')]).toEqual([40, false]);
    expect(t.u('X').hp).toBeLessThan(40);
    expect(has(t, 'X', 'prone')).toBe(true);
    run(t, 'A', [{ op: 'damage', to: 'affected', roll: '1d6', type: 'arcane' }], src('ability'));
    expect(t.u('W').hp).toBeLessThan(40);
  });
});

/* ----------------------------------------------- rules of the battlefield */

/** A rule of the scenario or the Weather: nobody holds it. */
const world = (t: Table, r: string, x: One = {}): Table => t.set((s) => { s.global.push({ r, id: s.nextId++, own: -1, ...x }); });

describe('a clock hook of a global rule for each combatant (scenarios.0)', () => {
  // 11955: "At the end of each round, each Hero that is not in Cover must pass a STR Check or suffer 1 HP loss."
  it('each Hero that is not in Cover makes a Check of their own (11955)', () => {
    const r = rule('Dust Haze', { on: [{ at: 'roundEnd', do: [{ op: 'check', who: 'heroes()', if: "!terrain(tgt, 'cover')", ab: 'STR', fail: [{ op: 'lose', to: 'tgt', roll: '1' }] }] }] });
    const t = world(put(['A.c.B', 'W...D'], { A: hero(), B: hero(), C: hero(), D: hero(), W: wolf() }), r);
    t.set((s) => { s.units[t.id('C')].sq = t.sq(2, 0); s.units[t.id('C')].at = 'in'; });
    t.dice([20, 5], [20, 15], [20, 11]).round();
    expect(['A', 'B', 'C', 'D'].map((x) => t.u(x).hpMax - t.u(x).hp)).toEqual([1, 0, 0, 1]);
    expect([t.u('W').hp, t.left]).toEqual([t.u('W').hpMax, 0]);
  });
  // 13799: "At the end of each round, each combatant that is not Resistant or Immune to ice damage and is not Engaged suffers 1 ice damage."
  it('each combatant, Monsters included, unless they are Engaged (13799)', () => {
    const r = rule('Frigid Sanctum', { on: [{ at: 'roundEnd', do: [{ op: 'damage', to: 'any()', if: '!tgt.engaged', roll: '1', type: 'ice' }] }] });
    const t = world(put(['A......W', '........', 'BV......'], { A: hero(), B: hero(), W: wolf(), V: wolf() }), r).round();
    expect(['A', 'B', 'W', 'V'].map((x) => t.u(x).hpMax - t.u(x).hp)).toEqual([1, 0, 1, 0]);
  });
  // 12003: "At the start of Round 3 and Round 5, each Hero must make a SPI Check. On a failure, they immediately lose 1 AP ... On a Critical Failure, they become Stunned instead."
  it('at the start of two rounds alone (12003)', () => {
    const r = rule('Swamp Bloom', { on: [{ at: 'roundStart', if: 'round == 3 || round == 5', do: [{ op: 'check', who: 'heroes()', ab: 'SPI', fail: [{ op: 'ap', to: 'tgt', n: -1 }], fumble: [{ op: 'cond', to: 'tgt', c: 'stunned' }] }] }] });
    const t = world(put(['A.B'], { A: hero(), B: hero() }), r);
    t.round();
    expect(t.evs('check')).toHaveLength(0);
    t.dice([20, 5], [20, 1]).round();
    expect([t.s.round, t.evs('check').length, has(t, 'A', 'stunned'), has(t, 'B', 'stunned')]).toEqual([3, 2, false, true]);
    expect(t.u('A').ap).toBe(t.u('A').apMax - 1);
    t.free().round();
    expect(t.evs('check')).toHaveLength(2);
  });
  // 11970: "roll 1d4 to determine one quadrant. Each combatant in that quadrant must make a DEX Check. On a failure, Slide that combatant 1"."
  it('each combatant in one quarter of the battlefield (11970)', () => {
    const r = rule('Tremors', { on: [{ at: 'roundEnd', do: [{ op: 'set', key: 'q', v: '1d4' }, { op: 'check', who: 'any()', if: "quadrant(tgt) == n('q')", ab: 'DEX', fail: [{ op: 'slide', to: 'tgt', d: 1, dir: 'random' }] }] }] });
    // The board is 24 by 12.
    const t = world(put(['............', '...A.................B', '', '', '', '', '', '', '', '...C'], { A: hero(), B: hero(), C: hero() }), r);
    expect(['A', 'B', 'C'].map((x) => says(t, 'quadrant(self)', x))).toEqual([1, 2, 3]);
    const at = ['A', 'B'].map((x) => t.u(x).sq);
    t.dice([4, 3], [20, 4], [8, 1]).round();
    expect(['A', 'B'].map((x) => t.u(x).sq)).toEqual(at);
    expect(t.u('C').sq).not.toBe(t.sq(3, 9));
    expect(t.left).toBe(0);
  });
  // 14610: "At the start of each round, every Hero within 6" of an intact Cursed Effigy becomes Cursed."
  it('the rule of an object, for every Hero near it (14610)', () => {
    const t = put(['A..e....B', '........W'], { A: hero(), B: hero(), W: wolf() });
    run(t, '', [{ op: 'object', how: 'place', at: 't0', key: 'effigy', hp: 5, rule: { on: [{ at: 'roundStart', who: 'any', within: 4, if: 'it.hero', do: [{ op: 'cond', to: 'it', c: 'cursed' }] }] } }], { sel: [{ sq: [t.sq(3, 0)] }] });
    t.round();
    expect(['A', 'B', 'W'].map((x) => has(t, x, 'cursed'))).toEqual([true, false, false]);
  });
});

/* -------------------------------------------- rules that a party holds */

describe('rules held by a party, and effects that wait (scenarios.19)', () => {
  const ICE: Op = { op: 'grant', to: 'party', until: 'adventure', rule: { name: 'Glacial Prophecy', mods: [{ q: 'immune', type: 'ice', once: 'next', if: 'self.hero' }] } };
  const cold = (t: Table, who: string): number => { const was = t.u(who).hp; run(t, 'W', [{ op: 'damage', to: '$x', roll: '3', type: 'ice' }], { names: { x: [t.id(who)] } }); return was - t.u(who).hp; };
  const phase = (t: Table): Table => t.run((g) => g.fire('monsterPhaseStart', { u: -1 }));
  const four = (): Table => put(['A..B..W', '.......', '......E'], { A: hero(), B: hero(), W: wolf(), E: rival() }, { mode: 'pvpve' });
  // 11587: "The next time a Hero in that party would suffer ice damage, that damage is negated."
  it('one instance helps one Hero of the party once (11587)', () => {
    const t = run(four(), 'A', [ICE]);
    // The other party has nothing of it.
    expect(cold(t, 'E')).toBe(3);
    expect(cold(t, 'B')).toBe(0);
    expect(cold(t, 'B')).toBe(3);
    expect(cold(t, 'A')).toBe(3);
    expect(t.s.parties[0]!.rules).toEqual([]);
  });
  it('lasts for the adventure, reads as a rule of each of them, and copies with the state', () => {
    const t = run(four(), 'A', [ICE]);
    t.round(); t.round();
    expect(says(t, "count('allies', self, 9)", 'A')).toBe(1);
    const was = cloneState(t.s);
    expect(cold(t, 'A')).toBe(0);
    expect(t.s.parties[0]!.rules).toHaveLength(0);
    expect(was.parties[0]!.rules).toHaveLength(1);
  });
  it("'rival' is the other party, and a rule with an end leaves both of them", () => {
    const t = run(four(), 'A', [{ op: 'grant', to: 'rival', until: 'roundEnd', rule: { name: 'Mocked', mods: [{ q: 'str', v: -1 }] } }]);
    expect([says(t, 'self.STR', 'E'), says(t, 'self.STR', 'B')]).toEqual([-1, 0]);
    t.round();
    expect(says(t, 'self.STR', 'E')).toBe(0);
    expect(t.s.parties[1]!.rules).toEqual([]);
  });
  it('is counted for each round, once for them all', () => {
    const t = run(four(), 'A', [{ op: 'grant', to: 'party', until: 'adventure', rule: { name: 'Ward', mods: [{ q: 'immune', type: 'ice', once: 'round' }] } }]);
    expect([cold(t, 'A'), cold(t, 'B')]).toEqual([0, 3]);
    t.round();
    expect([cold(t, 'B'), cold(t, 'A')]).toEqual([0, 3]);
    run(t, 'B', [{ op: 'revoke', to: 'party', rule: 'Ward' }]);
    t.round();
    expect(cold(t, 'B')).toBe(3);
  });
  // 11418: "that party gains 3 x (2 + (4 x APL)) Coins and Advantage on its next Initiative roll."
  it('Advantage on the next Initiative roll, and on no other (11418)', () => {
    const t = run(put(['A..B..W'], { A: hero(), B: hero(), W: wolf() }), 'A', [{ op: 'grant', to: 'party', until: 'adventure', rule: { name: 'Tomb Guardian', mods: [{ q: 'custom', v: 1, if: "e('k') == 'initAdv'", once: 'next' }] } }]);
    const roll = (...d: [number, number][]): unknown => { t.dice(...d).run((g) => g.push('initiative', {})); return t.evs('initiative').at(-1); };
    expect(roll([20, 5], [20, 14])).toMatchObject({ r: 14, first: 'party' });
    expect(roll([20, 5])).toMatchObject({ r: 5, first: 'monster' });
    expect(t.left).toBe(0);
  });
  // 13216: "All Resting Monster groups become Awake at the start of the next Monster Phase."
  const ALARM: Op[] = [{ op: 'grant', to: 'scenario', until: 'adventure', rule: { name: 'Alarm', on: [{ at: 'monsterPhaseStart', once: 'next', do: [{ op: 'wake', who: 'all' }] }] } }];
  it('an effect waits for the start of the next Monster Phase (13216)', () => {
    const t = put(['A..............................W'], { A: hero(), W: wolf({ asleep: true }) });
    run(t, 'A', ALARM);
    expect(t.s.groups[0].awake).toBe(false);
    phase(t);
    expect(t.s.groups[0].awake).toBe(true);
    expect(t.s.global).toHaveLength(0);
  });
  // 11268: "On a 1, place one encounter within 1" of that chime at the start of the next Monster Phase."
  it('it remembers a place and a number (11268)', () => {
    const t = put(['A.....', '......', '......', '......', '......', '.....W'], { A: hero(), W: wolf() });
    run(t, 'A', [{ op: 'object', how: 'place', kind: 'custom', key: 'chime', at: 't0' }], { sel: [{ sq: [t.sq(3, 3)] }] });
    run(t, 'A', [{ op: 'grant', to: 'scenario', until: 'adventure', v: { at: "at('obj:chime')", n: 2 }, rule: { name: 'Jingle', on: [{ at: 'monsterPhaseStart', once: 'next', do: [{ op: 'arrive', key: 'chime', units: [{ m: 'mon.dire-wolf', n: "v('n')" }], at: 'v:at', within: 1 }] }] } }]);
    run(t, 'A', [{ op: 'object', how: 'remove', of: 'obj:chime' }]);
    phase(t);
    const l = t.s.units.filter((u) => u.key === 'mon.dire-wolf' && u.at === 'in').slice(1);
    expect(l).toHaveLength(2);
  });
  it('a misspelt holder is refused', () => {
    expect(refused([{ op: 'grant', to: 'partty', rule: { name: 'X' } }])).toMatch(/partty/);
    expect(refused([{ op: 'grant', to: 'scenario', rule: { name: 'X' } }])).toBeNull();
  });
});

/* ------------------------------------------------- allegiance that changes */

describe('allegiance that changes (scenarios.18)', () => {
  const blow = (t: Table): string => buttons(t).find((x) => /^(attack|nat):/.test(x)) ?? 'no attack';
  const rel = (t: Table, a: string, b: string): unknown[] => ['enemy', 'ally'].map((f) => says(t, `${f}(self, tgt)`, a, { tgt: t.id(b) }));
  const phase = (t: Table): Table => t.run((g) => g.push('phase.monster', {}));
  const starts = (t: Table): string[] => t.evs('act.start').map((e) => t.s.units[e.u!].name);
  // 11597: "Until they become hostile, they do not activate, are not an enemy, and are ignored by other Monsters."
  it('a peaceful Monster does not activate, does not wake, and is nobody\'s enemy (11597)', () => {
    const t = put(['A.W....', '.......', '...V...'], { A: hero({ ap: 3, nat: [] }), W: wolf(), V: wolf({ group: 2, asleep: true }) });
    run(t, 'A', [{ op: 'hostile', who: 'monsters()', to: 'none' }]);
    run(t, 'A', [{ op: 'hostile', who: '$x', to: 'all' }], { names: { x: [t.id('W')] } });
    expect([rel(t, 'A', 'V'), rel(t, 'W', 'V'), rel(t, 'W', 'A')]).toEqual([[false, false], [false, false], [true, false]]);
    // Nobody wakes them by coming near.
    t.start('A').move(3, 0).end();
    expect(t.s.groups[1].awake).toBe(false);
    run(t, 'A', [{ op: 'wake', who: 'all' }]);
    phase(t);
    expect(starts(t)).toEqual(['A', 'W']);
  });
  // "If any combatant attacks the Ice Wraith before they are pacified, then after that attack resolves the Ice Wraith becomes Awake and hostile and immediately makes one listed attack."
  it('it may be attacked, and then its own rule answers (11597)', () => {
    const r = rule('Frozen Watch', { on: [{ at: 'attackDone', who: 'any', if: 'atk.at(self) && !enemy(self, it)', once: 'adventure', do: [{ op: 'hostile', who: 'self', to: 'parties' }, { op: 'wake', who: 'self' }, { op: 'attack', who: 'self', at: 'nearest(enemies(self, 9))' }] }] });
    const t = put(['AW.....'], { A: hero({ hp: 30 }), W: wolf({ hp: 40, asleep: true, rules: [r] }) });
    run(t, 'A', [{ op: 'hostile', who: 'monsters()', to: 'none' }]);
    t.start('A'); t.act(blow(t), 'W');
    expect([t.s.groups[0].awake, rel(t, 'W', 'A')]).toEqual([true, [true, false]]);
    expect(t.evs('attack').map((e) => t.s.units[e.u!].name)).toEqual(['A', 'W']);
  });
  // 11352: "The placed combatants are Awake and hostile to that party." R-237: neutral to the other, until it attacks them.
  it('hostile to one party, and neutral to the other until it attacks them (11352, R-237)', () => {
    const t = put(['A......', '.......', '.....E.'], { A: hero(), E: rival({ hp: 30 }) }, { mode: 'pvpve' });
    run(t, 'A', [{ op: 'arrive', key: 'spirit', units: [{ m: 'mon.dire-wolf' }], at: 'self', within: 4, hostile: 'party' }], { sel: [] });
    const w = t.s.units.find((u) => u.key === 'mon.dire-wolf')!;
    const list = (): string[] => foes(t.s, t.s.units[w.id]).map((u) => u.name);
    expect(w.at).toBe('in');
    t.set((s) => { s.units[w.id].sq = t.sq(4, 2); });
    // Beside the rival, and nobody is their enemy there.
    expect(list()).toEqual([]);
    expect(picks(t, w.name)).toEqual(['A']);
    t.start('E'); t.act(blow(t), w.id);
    expect(list()).toEqual(['E']);
    expect(t.s.groups[0].mild).toBeUndefined();
  });
  // 14228: "the Cinder Lord becomes hostile to every combatant that is not a Party B Hero", and to all when a Party B Hero attacks them.
  it('hostile to all except the combatants of one party (14228, R-244)', () => {
    const t = put(['A.W....', '..V....', '.E.....'], { A: hero(), E: rival({ hp: 30 }), W: wolf({ hp: 60 }), V: wolf({ group: 2 }) }, { mode: 'pvpve' });
    run(t, 'A', [{ op: 'hostile', who: '$x', to: 'all', spare: 'rival' }], { names: { x: [t.id('W')] } });
    expect([rel(t, 'W', 'A'), rel(t, 'W', 'V'), rel(t, 'W', 'E')]).toEqual([[true, false], [true, false], [false, false]]);
    t.set((s) => { s.units[t.id('E')].kind = 'summon'; });
    // R-244: a Summon of that party is spared like its Heroes.
    expect(rel(t, 'W', 'E')).toEqual([false, false]);
    t.set((s) => { s.units[t.id('E')].kind = 'hero'; s.units[t.id('E')].sq = t.sq(3, 0); });
    t.start('E'); t.act(blow(t), 'W');
    expect(rel(t, 'W', 'E')).toEqual([true, false]);
  });
  // 13655: "the repairing party controls the Guardian for 2 full rounds ... the Guardian has 2 AP, activates during that party's Party Phase, retains their printed profile, and cannot carry, control, or score objectives.
  // At the end of the second full round, the Guardian becomes hostile to all."
  it('a party controls a Monster for two full rounds (13655)', () => {
    const REPAIR: Op[] = [{ op: 'grant', to: '$x', until: 'adventure', v: { r: 'round + 2' }, rule: { name: 'Repaired', on: [
      { at: 'roundStart', once: 'next', if: 'self.monster', do: [{ op: 'control', who: 'self', ap: 2 }] },
      { at: 'roundEnd', if: "round == v('r')", do: [{ op: 'control', who: 'self', off: true }, { op: 'hostile', who: 'self', to: 'all' }] },
    ] } }];
    const t = put(['AW...V.'], { A: hero(), W: wolf(), V: wolf({ group: 2, hp: 50 }) });
    run(t, 'A', REPAIR, { names: { x: [t.id('W')] } });
    expect(rel(t, 'W', 'A')).toEqual([true, false]);
    t.round();
    expect([t.u('W').side, t.u('W').ap, rel(t, 'W', 'A'), rel(t, 'W', 'V')]).toEqual([0, 2, [false, true], [true, false]]);
    t.start('W').move(4, 0);
    expect(buttons(t).filter((x) => x.startsWith('interact'))).toEqual([]);
    t.act(blow(t), 'V').end();
    expect(t.evs('attack').at(-1)).toMatchObject({ u: t.id('W') });
    t.round();
    expect([t.u('W').side, t.u('W').ap]).toEqual([0, 2]);
    t.round();
    expect([t.u('W').side, t.u('W').kind, t.u('W').ap, rel(t, 'W', 'A'), rel(t, 'W', 'V')]).toEqual([2, 'monster', 0, [true, false], [true, false]]);
  });
  it('misspelt words are refused', () => {
    expect(refused([{ op: 'hostile', who: 'self', to: 'nobody' }])).toMatch(/nobody/);
    expect(refused([{ op: 'hostile', who: 'self', to: 'all', but: 'party' }])).toMatch(/but/);
    expect(refused([{ op: 'arrive', units: [], hostile: 'us' }])).toMatch(/us/);
    expect(refused([{ op: 'control', who: 'self', rounds: 2 }])).toMatch(/rounds/);
    expect(refused([{ op: 'hostile', who: 'self', to: 'all', spare: 'rival' }, { op: 'control', who: 'self', off: true }])).toBeNull();
  });
});

/* ------------------------------------------------------------------ waking */

describe('waking Monster Groups (scenarios.17)', () => {
  const up = (t: Table): boolean[] => t.s.groups.map((x) => x.awake);
  const cave = (x: One = {}): Table => put(['.......W', 'A.......', '...V...U'], { A: hero(), W: wolf({ asleep: true, ...x }), V: wolf({ group: 2, asleep: true, lvl: 3, ...x }), U: wolf({ group: 3, asleep: true, ...x }) }, { apl: 5 });
  // 11333: "All Resting Monster Groups within 10" immediately become Awake."
  it('all within so many inches of a place (11333)', () => {
    const t = cave();
    run(t, 'A', [{ op: 'wake', who: 'all', r: 6, at: 'self' }]);
    expect(up(t)).toEqual([false, true, false]);
    run(t, 'A', [{ op: 'wake', who: 'all' }]);
    expect(up(t)).toEqual([true, true, true]);
  });
  // 11451: "choose the nearest Resting Monster Group whose total LVL is no greater than half APL, minimum 1. That group becomes Awake. If no such group exists, place 1 Giant Centipede ... within 3" of the Geode."
  const GEODE = (n: number): Op[] => [{ op: 'wake', who: 'nearest', at: 'self', maxLvl: 'max(1, apl / 2)', else: [{ op: 'arrive', key: 'geode', units: [{ m: 'mon.giant-centipede', n: `${n}` }], at: 'self', within: 3 }] }];
  it('the nearest that is weak enough, and else something new (11451)', () => {
    const lvl = D.profile('mon.dire-wolf').lvl;
    const t = cave();
    t.set((s) => { s.apl = 2 * lvl; });
    // V is nearest and too strong. W and U: 7" away, both.
    t.dice([2, 2]);
    run(t, 'A', GEODE(1));
    expect([up(t), t.left]).toEqual([[false, false, true], 0]);
    run(t, 'A', GEODE(1)); run(t, 'A', GEODE(1));
    expect(up(t)).toEqual([true, false, true, true]);
    expect(t.s.units.filter((u) => u.key === 'mon.giant-centipede')).toHaveLength(1);
  });
  // 12812: "This wakes the Broken Saint Revenants if they are still Resting."
  it('a Group by its name, and what a filter says of it (12812)', () => {
    const t = cave();
    t.set((s) => { s.groups[1].name = 'Revenants'; });
    expect(['W', 'V'].map((x) => says(t, "self.inGroup('Revenants')", x))).toEqual([false, true]);
    run(t, 'A', [{ op: 'wake', who: 'group:Revenants' }, { op: 'thp', to: '$woken', n: 2 }]);
    expect(up(t)).toEqual([false, true, false]);
    expect(['W', 'V'].map((x) => t.u(x).thp)).toEqual([0, 2]);
  });
  // 11537: "The Guardians begin Resting and become Awake only as described below." 11541: "They treat the combatant that caused the disturbance as their Primary Target until that target is no longer legal."
  it('Guardians that only their own rule wakes (11537)', () => {
    const r = rule('Ember Guardians', { mods: [{ q: 'noWake', if: "self.inGroup('Group 1')" }], on: [{ at: 'resolved', who: 'any', if: "atk.tag('explosion')", do: [{ op: 'wake', who: 'group:Group 1' }, { op: 'grant', to: '$woken', until: 'adventure', v: { u: 'it' }, rule: { name: 'Disturbed', mods: [{ q: 'priority', v: 9, if: "same(tgt, v('u'))" }] } }] }] });
    const t = world(put(['A.....W', '.......', '....B.V'], { A: hero(), B: hero(), W: wolf({ asleep: true }), V: wolf({ group: 2, asleep: true }) }), r);
    t.start('A').move(5, 0).end();
    expect(up(t)).toEqual([false, true]);
    // 7625: damage does not wake them either.
    run(t, 'A', [{ op: 'damage', to: '$x', roll: '1', type: 'fire' }], { names: { x: [t.id('W')] } });
    expect(up(t)).toEqual([false, true]);
    t.run((g) => { const s = openSrc(g, { k: 'power', by: t.id('A'), ent: BLAST, name: 'Blast', harmful: true, tg: [], aff: [], v: { tags: ['explosion'], cells: [t.sq(0, 2)] } } as never); g.push('srcEnd', { sid: s.id }); });
    expect(up(t)).toEqual([true, true]);
    // B is nearer to V, and A made the noise.
    expect(picks(t, 'W')).toEqual(['A']);
  });
  // 7626: "an Explosion ... occurs within 6""
  it('an Explosion within 6" wakes a Resting Group, and a quiet Power does not (7626)', () => {
    const t = put(['A............W......V'], { A: hero(), W: wolf({ asleep: true }), V: wolf({ group: 2, asleep: true }) });
    const bang = (tags: string[]): void => { t.run((g) => { const s = openSrc(g, { k: 'power', by: t.id('A'), ent: BLAST, name: 'Blast', harmful: true, tg: [], aff: [], v: { tags, cells: [t.sq(10, 0)] } } as never); g.push('srcEnd', { sid: s.id }); }); };
    bang(['heat']);
    expect(up(t)).toEqual([false, false]);
    bang(['explosion']);
    expect(up(t)).toEqual([true, false]);
  });
  // 11241: "Each time a wake trigger from 9.4 other than suffering damage occurs, roll 1d6: the Guardian becomes Awake only on a 6. The Guardian becomes Awake immediately if they are touched, attacked, or damaged."
  it('a sleeping Guardian wakes on a 6, once for each movement (11241, R-236)', () => {
    const r = rule('Sleeping Guardian', { mods: [{ q: 'noWake', v: 6, if: "e('why') != 'damaged'" }] });
    const den = (): Table => put(['A...............W', '................B'], { A: hero(), B: hero(), W: wolf({ asleep: true, rules: [r] }) }).set((s) => { s.units[1].sq = -1; s.units[1].at = 'reserve'; });
    const t = den();
    // Into sight within 12" (one die), and on to within 6" (another one). Then standing there costs no die.
    t.start('A').dice([6, 5]).move(5, 0);
    expect([up(t), t.left]).toEqual([[false], 0]);
    t.dice([6, 3]).move(10, 0).end();
    t.run((g) => { wakeCheck(g); });
    expect([up(t), t.left]).toEqual([[false], 0]);
    t.start('A').dice([6, 6]).move(11, 0);
    expect(up(t)).toEqual([true]);
    const x = den();
    run(x, 'A', [{ op: 'damage', to: '$x', roll: '1', type: 'fire' }], { names: { x: [x.id('W')] } });
    expect(up(x)).toEqual([true]);
  });
  it('misspelt words are refused', () => {
    expect(refused([{ op: 'wake', who: 'nearst' }])).toMatch(/nearst/);
    expect(refused([{ op: 'wake', who: 'nearest', maxLvl: '1', orElse: [] }])).toMatch(/orElse/);
    expect(refused([{ op: 'wake', who: 'nearest', maxLvl: 'lvll' }])).toMatch(/lvll/);
  });
});

/* ------------------------------------------ Monsters that a rule places */

describe('Monsters that a rule places (scenarios.16)', () => {
  const all = (t: Table, m: string): Unit[] => t.s.units.filter((u) => u.key === m && u.at === 'in');
  const land = (climate: Climate, x: One = {}): Table => put(['A........', '.........', '.........', '.........', '.........'], { A: hero(), ...((x.who ?? {}) as Record<string, One>) }, { size: 1, apl: 2, ...x }).set((s) => { s.map = { ...s.map, climate }; });
  // 11035: "Monsters placed by the same resolution form one Monster Group; when that Group is first formed, assign it the next available group number. Later Monsters placed by the same repeated scenario rule join that Group."
  // "A named bestiary Monster placed this way yields 0 CV and no defeat reward unless the scenario explicitly grants one."
  it('one Group for one rule, Awake, worth nothing unless the rule says so (11035)', () => {
    const t = put(['A......W'], { A: hero(), W: wolf() });
    const SEND = (key: string, x: Partial<Extract<Op, { op: 'arrive' }>> = {}): Op[] => [{ op: 'arrive', key, units: [{ m: 'mon.goblin', n: 2 }], at: 'self', within: 4, ...x }];
    run(t, 'A', SEND('one')); run(t, 'A', SEND('one')); run(t, 'A', SEND('two', { awake: false, cv: true }));
    expect(t.s.groups.map((x) => [x.n, x.units.length, x.awake])).toEqual([[1, 1, true], [2, 4, true], [3, 2, false]]);
    expect(t.s.groups[1].units.map((i) => says(t, 'tgt.cv', 'A', { tgt: i }))).toEqual([0, 0, 0, 0]);
    expect(says(t, 'tgt.cv', 'A', { tgt: t.s.groups[2].units[0] })).toBe(1);
  });
  // "If placed during or after a Monster Phase, it cannot activate until the next Monster Phase unless the placing rule explicitly says otherwise."
  it('it waits for the next Monster Phase, unless the rule lets it act (11035)', () => {
    for (const ready of [false, true]) {
      const t = put(['A......W'], { A: hero({ hp: 90 }), W: wolf() }).set((s) => { s.phase = 'monster'; });
      run(t, 'A', [{ op: 'arrive', units: [{ m: 'mon.goblin' }], at: 'self', within: 2, ...(ready ? { ready: true } : {}) }]);
      expect(t.s.units.at(-1)!.acted).toBe(!ready);
    }
  });
  // 11734: "The Ambushers are Awake and roll the base damage dice of their first attack with Advantage." 11838: "Their Blood Drain also inflicts Poisoned [d4] on a target that suffers damage from them."
  it('what else the text says of them is granted to $arrived (11734, 11838)', () => {
    const t = put(['A......'], { A: hero({ hp: 90 }) });
    run(t, 'A', [{ op: 'arrive', units: [{ m: 'mon.goblin' }], at: 'self', within: 1 }, { op: 'grant', to: '$arrived', until: 'adventure', rule: { name: 'Ambush', mods: [{ q: 'dmgAdv', once: 'next' }] } }]);
    const m = t.s.units.at(-1)!.id, hit = (): unknown => { t.run((g) => { g.push('activation', { u: m }); }); return t.evs('damage.roll').at(-1)!.adv; };
    expect([hit(), hit()]).toEqual([['Ambush'], []]);
  });
  // 14593: "No more than 6 Minions placed by this ability may be on the battlefield at the same time, and this ability can place no more than 8 Minions during the adventure."
  it('so many at once, and so many in all (14593)', () => {
    const t = put(['A.........', '..........', '..........', '..........'], { A: hero() });
    const MORE: Op[] = [{ op: 'arrive', key: 'bog', units: [{ m: 'mon.zombie', n: 4 }], at: 'self', within: 4, cap: 6, total: 8 }];
    run(t, 'A', MORE); run(t, 'A', MORE);
    expect(all(t, 'mon.zombie')).toHaveLength(6);
    t.set((s) => { for (const u of s.units.filter((x) => x.key === 'mon.zombie').slice(0, 5)) u.at = 'dead'; });
    run(t, 'A', MORE);
    expect(all(t, 'mon.zombie')).toHaveLength(3);
    // 13780 counts Monsters that are no Minions as well.
    const x = run(put(['A.........', '..........', '..........', '..........'], { A: hero() }), 'A', [{ op: 'arrive', units: [{ m: 'mon.dire-wolf', n: 5 }], at: 'self', within: 4, cap: 4 }]);
    expect(all(x, 'mon.dire-wolf')).toHaveLength(4);
  });
  // 12459, 13220, and 13456: "one additional Random Monster Group, generated by rolling once on the Greenmark Random Monster Table"
  it('a Random Monster Group by one roll, and a new Group each time (12459, 13456)', () => {
    const t = land('greenmark', { size: 2 }), ONE: Op[] = [{ op: 'arrive', random: true, at: 'self', within: 4, hostile: 'all' }];
    // APL 2 with 2 Heroes: a 5 is 1 Satyr Reveler and 2 Goblins.
    run(t.dice([10, 5]), 'A', ONE);
    expect([all(t, 'mon.satyr-reveler').length, all(t, 'mon.goblin').length, t.left]).toEqual([1, 2, 0]);
    run(t.dice([10, 5]), 'A', ONE);
    expect(t.s.groups.map((x) => [x.units.length, x.hostileToAll])).toEqual([[3, true], [3, true]]);
  });
  // 11268: "place one Beast or Goblin encounter from the Greenmark Random Monster Table ... Use an encounter whose total LVL is no greater than half APL, minimum 1. If no such encounter is available, place 1 Dire Wolf instead."
  it('an encounter that fits, and else what the rule names (11268, 11926)', () => {
    const PLACE = (max: string): Op[] => [{ op: 'arrive', random: { types: 'beast goblin', maxLvl: max }, at: 'self', within: 4, else: [{ op: 'arrive', units: [{ m: 'mon.dire-wolf' }], at: 'self', within: 1, name: 'Else' }] }];
    // APL 2 and 1 Hero: four of the ten encounters fit LVL 3, and the first of them is 3 Goblins.
    const t = run(land('greenmark').dice([4, 1]), 'A', PLACE('3'));
    expect([all(t, 'mon.goblin').length, t.s.units.length, t.left]).toEqual([3, 4, 0]);
    const x = run(land('greenmark'), 'A', PLACE('max(1, apl / 2)'));
    expect([x.s.groups.map((y) => y.name), x.s.units.length]).toEqual([['Else'], 2]);
  });
  it('a place that is not there places nothing, and misspelt words are refused', () => {
    const t = run(put(['A......'], { A: hero() }), 'A', [{ op: 'arrive', units: [{ m: 'mon.goblin' }], at: 'obj:chime' }]);
    expect(t.s.units).toHaveLength(1);
    expect(refused([{ op: 'arrive', at: 'self' }])).toMatch(/brings/);
    expect(refused([{ op: 'arrive', random: { lvl: 3 }, at: 'self' }])).toMatch(/lvl/);
    expect(refused([{ op: 'arrive', units: [{ m: 'mon.goblin' }], at: 'self', else: [] }])).toMatch(/else/);
  });
});

/* -------------------------------------------------------------- rewards */

describe('rewards (scenarios.33)', () => {
  const field = (o: One = {}): Table => put(['AB.......', '.........', '........F'], { A: hero(), B: hero(), F: rival() }, { apl: 3, ...o });
  const held = (t: Table): { coins: number; items: string[] }[] => t.s.objs.filter((o) => !o.gone && o.kind === 'loot' && o.held === t.id('A')).map((o) => ({ coins: Number(o.x!.coins), items: (o.x!.items as unknown as { e: string; q: number }[]).map((i) => `${i.q} ${i.e}`) }));
  const got = (t: Table, side = 0): string[] => t.s.parties[side]!.coins.flatMap((c) => (c.items ?? []) as unknown as { e: string; q: number }[]).map((i) => `${i.q} ${i.e}`);
  // 14685: "Their rewards and any Serpent Scale token are banked immediately by the retrieving Hero's party". In solo play a Hero has to carry any other find.
  it('banks treasure and coins at once where the text says so (14685)', () => {
    const t = run(field({ mode: 'pve' }).dice([20, 1]), 'A', [{ op: 'treasure', table: 'potions', tier: 1, banked: true }, { op: 'coins', n: '3', banked: true }]);
    expect(held(t)).toEqual([]);
    expect(got(t)).toHaveLength(1);
    expect(t.s.parties[0]!.coins.map((c) => [c.n, c.banked])).toEqual([[0, true], [3, true]]);
    expect(t.evs('coins').map((e) => e.banked)).toEqual([true, true]);
    expect(run(field(), 'A', [{ op: 'coins', n: '3' }]).evs('coins')[0].banked).toBeUndefined();
  });
  // 11570: "The chest yields 1 Treasure roll and one roll on the Tier 1 Scrolls (1d2: 1 = Arcane, 2 = Divine)."
  it('a roll on a table that the text names (11570)', () => {
    const t = run(field().dice([2, 2], [20, 1]), 'A', [{ op: 'treasure', table: 'scrolls', tier: 1 }]);
    expect(t.left).toBe(0);
    expect(got(t)).toHaveLength(1);
    expect(got(t)[0]).toMatch(/^1 scr\./);
    expect(t.s.parties[0]!.coins[0].n).toBe(0);
  });
  // 14068: "On a 2, roll once on the Special Items group matching the current treasure tier. At Tier 1, use Tier 2 Special Items; at Tier 5, use Tier 4 Special Items."
  it('the tier of the adventure, and the highest one that has such a table (14068)', () => {
    const HOARD: Op[] = [{ op: 'treasure', table: 'special-items', tier: 'max(2, (apl + 1) / 2)' }];
    for (const apl of [1, 3, 5, 8, 10]) {
      const t = run(field({ apl }).dice([6, 1]), 'A', HOARD);
      expect([apl, got(t).length, t.left]).toEqual([apl, 1, 0]);
    }
    // APL 9 is Tier 5, and there are no Tier 5 Scrolls: those of Tier 3 are the last.
    expect(run(field({ apl: 9 }).dice([2, 1], [20, 1]), 'A', [{ op: 'treasure', table: 'scrolls' }]).evs('note').some((e) => /^Tier 3 Scrolls/.test(e.text))).toBe(true);
  });
  // 13454: "resolve its Treasure rolls and place their rewards, together with any other revealed contents, with the Hero as carried loot. Coins, Potions, and Scrolls from these Chests are not banked until that Hero escapes."
  it('carried loot, in competitive play too, and otherwise the party has it at once (13454, 13726)', () => {
    const LOOT = (carried?: boolean): Op[] => [{ op: 'treasure', table: 'potions', tier: 1, ...(carried ? { carried } : {}) }, { op: 'coins', n: '3 * coin', ...(carried ? { carried } : {}) }];
    const t = run(field().dice([20, 1]), 'A', LOOT(true)), at = run(field().dice([20, 1]), 'A', LOOT());
    expect(held(t)).toEqual([{ coins: 0, items: [expect.stringMatching(/^1 pot\./)] }, { coins: 3 * (2 + 4 * 3), items: [] }]);
    expect(coins(t)).toBe(0);
    expect([held(at), coins(at), got(at).length]).toEqual([[], 3 * (2 + 4 * 3), 1]);
    // In solo play a Treasure roll has to be carried out (3456), whatever the rule says.
    expect(held(run(field({ mode: 'pve' }).dice([20, 1]), 'A', [{ op: 'treasure', table: 'potions', tier: 1 }]))).toHaveLength(1);
    // The Hero leaves with it, or falls and drops it.
    t.set((s) => { s.units[t.id('A')].hp = 1; });
    t.dice([20, 20]);
    run(t, 'F', [{ op: 'damage', to: '$x', roll: '30', type: 'fire' }], { names: { x: [t.id('A')] } });
    expect(held(t)).toEqual([]);
    expect(coins(t)).toBe(0);
  });
  // A rule of the whole battle belongs to nobody, so the finder is whom the event concerns.
  it('a rule of the battle gives to the Hero that the event is about (13454)', () => {
    const r = rule('Chest', { on: [{ at: 'castDone', who: 'any', do: [{ op: 'treasure', table: 'potions', tier: 1 }, { op: 'coins', n: '1 * coin', carried: true }] }] });
    const t = world(field(), r).dice([20, 4]);
    t.run((g) => { g.fire('castDone', { u: t.id('F'), e: {} }); });
    expect([got(t, 0).length, got(t, 1).length]).toEqual([0, 1]);
    expect(t.s.objs.find((o) => o.kind === 'loot')!.held).toBe(t.id('F'));
  });
  // 11326 (Sealed Sarcophagus Chamber) and 11609: a Silvered Dagger, a Masterwork Dagger. 11917: "and one mundane weapon."
  it('an item with a quality, and a weapon of the Hero\'s choice (11322, 11609, 11917)', () => {
    const SILVER: Op[] = [{ op: 'item', to: 'self', e: 'wpn.dagger', qual: ['qual.w.silvered'] }];
    const t = run(run(run(field(), 'A', [{ op: 'item', to: 'self', e: 'wpn.dagger' }]), 'A', SILVER), 'A', SILVER);
    expect(t.u('A').items.filter((i) => i.e === 'wpn.dagger').map((i) => [i.q, i.qual])).toEqual([[1, undefined], [2, ['qual.w.silvered']]]);
    t.stop = true;
    run(t, 'A', [{ op: 'item', to: 'self', e: 'wpn.*' }]);
    const l = t.ask!.options.map((x) => x.id);
    expect([l.includes('wpn.mace'), l.includes('wpn.unarmed-combat'), l.every((x) => x.startsWith('wpn.'))]).toEqual([true, false, true]);
    t.answer('wpn.mace');
    expect(t.u('A').items.some((i) => i.e === 'wpn.mace')).toBe(true);
    // A second Potion joins the first, and one that is used up is gone.
    const p = field(), HEAL = 'pot.t1.healing-potion', n = (): number => p.u('A').items.filter((i) => i.e === HEAL).reduce((m, i) => m + i.q, 0);
    for (let i = 0; i < 2; i++) run(p, 'A', [{ op: 'item', to: 'self', e: HEAL }]);
    expect(p.u('A').items.filter((i) => i.e === HEAL)).toHaveLength(1);
    run(p, 'A', [{ op: 'item', to: 'self', e: HEAL, take: true }]);
    expect(n()).toBe(1);
  });
  it('misspelt words are refused', () => {
    expect(refused([{ op: 'treasure', table: 'scroll' }])).toMatch(/scroll/);
    expect(refused([{ op: 'treasure', carry: true }])).toMatch(/carry/);
    expect(refused([{ op: 'coins', n: 1, carried: true, banked: true }])).toMatch(/banked/);
    expect(refused([{ op: 'item', to: 'self', e: 'wpn.dagger', quality: 'silvered' }])).toMatch(/quality/);
  });
});

/* ------------------------------------------ the battle of a scenario */

describe('the battle of a scenario (scenarios.10, .41, .42)', () => {
  const field = (def: Partial<ScenarioDef> = {}, x: One = {}): Table => {
    const d: ScenarioDef = { id: 'scn.voc', rounds: 8, deploy: { zones: ['a', 'b'], word: 'edge' }, judge: { done: () => false, out: 'one', tie: () => 0 }, ...def };
    SCN.scenarios.set(d.id, d);
    return put(['.........', 'A..B.....', '.........', '....F...G', '.........'], { A: hero(), B: hero(), F: rival({ hp: 1 }), G: rival({ hp: 1 }) }, x).set((s) => { s.opts.scenario = d.id; s.map = { ...s.map, id: 'voc' }; });
  };
  afterEach(() => { SCN.scenarios.delete('scn.voc'); });
  const fell = (t: Table, ...l: string[]): Table => t.set((s) => { for (const k of l) { s.units[t.id(k)].hp = 0; s.units[t.id(k)].at = 'dead'; } });
  const leave = (t: Table, who: string): string[] => legal.actions(t.s, t.id(who)).filter((a) => a.id.startsWith('leave') && !a.no).map((a) => a.id);
  // 12616: "The adventure ends after Round 8, when all surviving Heroes from at least one party have escaped, or when all Heroes are defeated."
  it('one fallen party does not end it: the other goes on, unless the scenario says otherwise (11019, scenarios.41, R-222)', () => {
    const fall = (def?: Partial<ScenarioDef>): string => { const t = fell(field(def), 'F', 'G'); t.run((g) => { g.push('fallen', { gone: true }); }); return t.s.phase; };
    expect(fall()).not.toBe('over');
    expect(fall({ judge: { done: () => false, out: 'one', tie: () => 0, ends: (j) => (j.gone(1) ? 'The other party has fallen.' : null) } })).toBe('over');
    // 14762: a battle without a scenario of its own does end.
    const t = fell(put(['A...F'], { A: hero(), F: rival() }), 'F');
    t.run((g) => { g.push('fallen', { gone: true }); });
    expect(t.s.phase).toBe('over');
  });
  // 11023: "A Hero carrying it extracts it by leaving through a legal extraction edge ..." 11481: "Place a Tunnel Exit (1") on a battlefield edge."
  it('an exit is an object that a rule opens, closes, and gives to one party (11023, 13117, scenarios.10)', () => {
    const t = field();
    expect(leave(t.start('A'), 'A')).toEqual([]);
    run(t, 'A', [{ op: 'object', how: 'place', key: 'tunnel', kind: 'exit', name: 'Tunnel Exit', at: 'self', x: { exit: 1 }, pass: true }]);
    expect(leave(t, 'A')).toContain('leave');
    // Shut, and then open to the other party alone.
    run(t, 'A', [{ op: 'object', how: 'set', of: 'obj:tunnel', x: { exit: 0 } }]);
    expect(leave(t, 'A')).toEqual([]);
    run(t, 'A', [{ op: 'object', how: 'set', of: 'obj:tunnel', x: { exit: 1, side: 1 } }]);
    expect(leave(t, 'A')).toEqual([]);
    run(t, 'A', [{ op: 'object', how: 'set', of: 'obj:tunnel', x: { side: 0 } }]);
    // What the Hero carries is extracted with them, and the hook tells which.
    run(t, 'A', [{ op: 'object', how: 'place', key: 'idol', kind: 'objective', name: 'Idol', at: 'self', carry: true, cv: 5 }, { op: 'object', how: 'take', of: 'obj:idol' }]);
    t.act('leave', { sq: [t.sq(0, 1)] });
    expect(t.u('A').at).toBe('escaped');
    const o = t.s.objs.find((x) => x.key === 'idol')!;
    expect([o.gone, o.owner, t.evs('extract').length]).toEqual([true, 0, 1]);
  });
  // 14762: "Treat any choice or roll a scenario assigns to the party that lost the Setup Roll-off as an opposing-party choice or roll."
  it('the party that won or lost the Setup Roll-off, both in turn, or nobody (scenarios.42)', () => {
    const t0 = (x: string): Uid => field().id(x), who = (side: string): Uid[] => {
      const t = field().set((s) => { s.scen.winner = 1; s.parties[0]!.leader = t0('A'); s.parties[1]!.leader = t0('F'); });
      run(t, '', [{ op: 'party', side, do: [{ op: 'thp', to: 'self', n: 2 }], else: [{ op: 'thp', to: 'heroes()', n: 1 }] }]);
      return t.s.units.filter((u) => u.thp === 2).map((u) => u.id);
    };
    expect([who('winner'), who('loser'), who('each'), who('-1')]).toEqual([[t0('F')], [t0('A')], [t0('A'), t0('F')], []]);
  });
  // 11496: "When the hidden Monster is defeated, place a Chest yielding 1 Treasure roll in their space." 11325: "1 Treasure roll with Disadvantage and one Silvered Dagger".
  it('a Chest that a rule places is opened like any other (11496, scenarios.42)', () => {
    const r = rule('False Coins', { on: [{ at: 'zeroAfter', who: 'any', do: [{ op: 'object', how: 'place', key: 'coins', kind: 'chest', name: 'Chest', at: 'it', rule: 'core.chest', x: { n: 1 } }] }] });
    const t = world(field(), r);
    t.run((g) => { g.fire('zeroAfter', { u: t.id('B'), e: {} }); });
    fell(t, 'B').start('A').move(2, 1);
    t.act(on(t, 'coins'));
    expect(t.evs('note').filter((e) => e.k === 'treasure')).toHaveLength(1);
    expect(t.s.objs.find((o) => o.key === 'coins')!.gone).toBe(true);
  });
});

describe('the examples of docs/EFFECTS.md', () => {
  it('are accepted as they are written there', () => {
    const doc = readFileSync(new URL('../../docs/EFFECTS.md', import.meta.url), 'utf8'), from = doc.indexOf('### Objects of the battlefield'), part = doc.slice(from, doc.indexOf('## 9. Powers'));
    // Every op in backquotes that is written out in full. What is left out ("...") stands for no ops at all.
    const l = [...part.matchAll(/`(\{ (?:op|at): [^`]*\})`/g)].map((m) => m[1].replace(/\[\.\.\.\]/g, '[]'));
    expect(l.length).toBeGreaterThan(4);
    for (const x of l) {
      const y = new Function(`return (${x});`)() as Record<string, unknown>;
      expect(y.op ? refused([y]) : ((): string | null => { try { C.addRule(`${ID}doc${n++}`, `${ID}doc`, { name: 'Example', on: [y] } as unknown as RuleSpec); return null; } catch (e) { return (e as Error).message; } })(), x).toBeNull();
    }
  });
});
