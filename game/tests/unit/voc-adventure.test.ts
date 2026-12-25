// The adventure layer: Monsters that a rule places or wakes, whom they choose, allegiance that changes, rules held by a party or by the
// battlefield, rewards, and the ways off the board. Every number is a line of the manuscript.
import { beforeAll, describe, expect, it } from 'vitest';
import { C, legal, ready, table, type Table } from '../kit.ts';
import { compile } from '../../src/engine/expr.ts';
import { ctx, openSrc, type Ctx } from '../../src/engine/flow.ts';
import { lookCtx } from '../../src/engine/target.ts';
import { foes, primaryOf } from '../../src/monsters/target.ts';
import type { ActSpec, Obj, Op, RuleSpec } from '../../src/engine/types.ts';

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
