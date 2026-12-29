// The printed Monster AI (9.5, 9.6, and the Boss rules), instruction by instruction. The Monsters here are made for the tests, so that no other
// batch can change them. Every one has 40 HP, Speed 4", and a melee Bite of 1d8.
import { beforeAll, describe, expect, it } from 'vitest';
import { C } from '../../src/engine/content.ts';
import { D, setDb, type ActorProfile } from '../../src/engine/data.ts';
import type { AiNote, NatAttack, RuleSpec } from '../../src/engine/types.ts';
import { addCond, loseAp } from '../../src/engine/unit.ts';
import { explain, threat, type Intent } from '../../src/monsters/index.ts';
import { ready, table, type Table, type TableOpts, type Who } from '../kit.ts';

const NAT: Record<string, NatAttack> = {}, MON: Record<string, ActorProfile> = {};
const nat = (id: string, name: string, die: number, x: Partial<NatAttack> = {}): void => { NAT[`fx.${id}`] = { id: `fx.${id}`, name, kind: x.range ? 'ranged' : 'melee', reach: x.range ? 0 : 1, dmg: [{ roll: `1d${die}`, type: 'blunt' }], ...x } as NatAttack; };
const mon = (id: string, x: Partial<ActorProfile> = {}): void => { MON[`fx.${id}`] = { id: `fx.${id}`, name: id, kind: 'monster', hp: 40, av: 0, spd: 4, lvl: 3, cv: 1, sz: 1, ap: 2, ab: null, tags: ['living'], rules: [], nat: ['fx.bite'], ...x } as ActorProfile; };
const rule = (id: string, r: RuleSpec): void => { C.rules.delete(id); C.addRule(id, id, r); };
/** An AI Step of a Monster, in printed order. */
const ai = (...l: [id: string, spec: RuleSpec['acts'] extends (infer A)[] | undefined ? Omit<A, 'id' | 'cost'> : never, x?: { gate?: number; recharge?: [number, number]; ends?: boolean }][]): Partial<ActorProfile> => ({
  ai: l.map(([id, spec, x], i) => { rule(`fx.${id}`, { name: id, acts: [{ id: 'step', cost: {}, ...spec }] }); return { id: `fx.${id}`, n: i + 1, name: id, ends: true, ...x }; }),
});
const roar = (n: number) => ({ do: [{ op: 'damage' as const, to: 'enemies(self, 12)', roll: String(n), type: 'psychic' as const }] });

beforeAll(async () => {
  await ready();
  const was = D;
  nat('bite', 'Bite', 8); nat('claw', 'Claw', 6); nat('bow', 'Bow', 6, { range: 8 }); nat('spit', 'Spit', 4, { range: 8 }); nat('pike', 'Pike', 8, { reach: 2 });
  mon('wolf');
  mon('fast', { spd: 8 });
  mon('archer', { nat: ['fx.claw', 'fx.bow'] });
  mon('slinger', { nat: ['fx.bow'] });
  mon('spitter', { nat: ['fx.bow', 'fx.spit'] });
  mon('two', { nat: ['fx.bite', 'fx.claw'] });
  mon('pike', { nat: ['fx.pike'] });
  mon('big', { sz: 2 });
  mon('multi', { nat: ['fx.bite', 'fx.claw'], multi: { id: 'fx.multi.multi-attack', text: '', seq: [{ nat: 'fx.bite', n: 1 }, { nat: 'fx.claw', n: 2 }] } });
  mon('volley', { nat: ['fx.claw', 'fx.bow'], multi: { id: 'fx.volley.multi-attack', text: '', seq: [{ nat: 'fx.claw', n: 1 }, { nat: 'fx.bow', n: 1 }] } });
  rule('fx.spread.multi-attack', { multi: [{ if: '!self.engaged', seq: [{ nat: 'fx.bow', n: 3 }], pick: 'near', spread: 'only' }, { spread: 'first' }] });
  mon('spread', { nat: ['fx.claw', 'fx.bow'], multi: { id: 'fx.spread.multi-attack', text: '', seq: [{ nat: 'fx.claw', n: 3 }] } });
  setDb({ ...was, nat: (id) => NAT[id] ?? was.nat(id), profile: (id) => MON[id] ?? was.profile(id) });
});

const hero = (x: Partial<Who> = {}): Who => ({ plain: [0, 0, 0, 0], hp: 20, ...x });
/** Capitals A to H are Heroes, and the others are Monsters: `m` names the kind of each. */
const field = (rows: string[], m: Record<string, string | Who>, h: Record<string, Partial<Who>> = {}, o: Partial<TableOpts> = {}): Table => {
  const who: Record<string, Who> = {};
  for (const ch of new Set(rows.join('').replace(/[^A-Z]/g, ''))) { const k = m[ch]; who[ch] = k === undefined ? hero(h[ch]) : typeof k === 'string' ? { m: `fx.${k}` } : { ...k, m: k.m!.includes('.') ? k.m : `fx.${k.m}` }; }
  return table({ rows, who, ...o });
};
const notes = (t: Table): AiNote[] => t.last.filter((e) => e.t === 'ai') as unknown as AiNote[];
const attacks = (t: Table): string[] => t.last.filter((e) => e.t === 'attack' && !e.reflex).map((e) => `${e.name}>${(e.tg as number[]).map((x) => t.u(x).name).join()}`);
const at = (t: Table, who: string): [number, number] => { const u = t.u(who); return [u.sq % t.s.map.w, Math.floor(u.sq / t.s.map.w)]; };
const rds = (t: Table): string[] => t.last.filter((e) => e.t === 'rd').map((e) => String(e.why));
const says = (t: Table): string => explain(t.s, notes(t)[0]).join(' ');

describe('B. Perception', () => {
  it('7661: an enemy within 12" in LOS is visible, and one farther away is not', () => {
    const near = field(['W...........A'], { W: 'wolf' }).start('W');
    expect(notes(near)[0].by).toBe('visible');
    const t = field(['W............A'], { W: 'wolf' }).start('W');
    expect(notes(t)[0].by).toBe('guard');
    expect(notes(t)[0].cands).toEqual([]);
  });
  it('7641: no LOS, no visible enemy', () => {
    const t = field(['W.#.A', '..#', '..#'].concat(Array(9).fill('..#')), { W: 'wolf' }).start('W');
    expect(notes(t)[0].cands).toEqual([]);
  });
  it('7665: a longer special sense extends perception', () => {
    rule('fx.eyes', { mods: [{ q: 'perception', v: 15 }] });
    const t = field(['W..............A'], { W: { m: 'wolf', rules: ['fx.eyes'] } }).start('W');
    expect(notes(t)[0].cands.map((c) => c.d)).toEqual([15]);
  });
  it('7665: the range printed in an AI Step extends perception for that rule only', () => {
    mon('far', ai(['farsight', { target: [{ t: 'unit', who: 'enemy', range: 18 }], do: [{ op: 'damage', to: 'tgt', roll: '3', type: 'psychic' }] }]));
    const t = field(['W...............A'], { W: 'far' }).start('W');
    expect(t.u('A').hp).toBe(17);
    expect(notes(t)[0].cands).toEqual([]);
  });
  it('7665: a Hidden enemy is not visible, and an Invisible one is not either', () => {
    const t = field(['W..A...B'], { W: 'wolf' }, { A: { cond: { invisible: true } } }).start('W');
    expect(notes(t)[0].cands.map((c) => t.u(c.u).name)).toEqual(['B']);
    const h = field(['W....cA', '', '........B'], { W: 'fast' }, { A: { hidden: true } }).start('W');
    expect(notes(h)[0].cands.map((c) => h.u(c.u).name)).toEqual(['B']);
  });
  it('7726: Blindsight makes a Hidden enemy within its range visible', () => {
    rule('fx.blind', { mods: [{ q: 'blindsight', v: 9 }, { q: 'seeHidden', if: 'dist(self, tgt) <= 9' }, { q: 'ignoreCover', v: 'through', if: 'dist(self, tgt) <= 9' }] });
    const h = field(['W....cA'], { W: { m: 'wolf', rules: ['fx.blind'] } }, { A: { hidden: true } }).start('W');
    expect(notes(h)[0].cands.map((c) => h.u(c.u).name)).toEqual(['A']);
  });
  it('7641: somebody whom a rule protects is not a target', () => {
    rule('fx.veil', { mods: [{ q: 'untargetable' }] });
    const t = field(['W..A...B'], { W: 'wolf' }, { A: { rules: ['fx.veil'] } }).start('W');
    expect(notes(t)[0].prim).toBe(t.id('B'));
  });
});

describe('C. The Standard Monster AI Script', () => {
  it('7669: the Primary Target is the nearest visible enemy', () => {
    const t = field(['A...W..B'], { W: 'wolf' }).start('W');
    expect(notes(t)[0]).toMatchObject({ by: 'visible', prim: t.id('B'), why: 'near', none: 'none' });
    expect(attacks(t)).toEqual(['Bite>B']);
  });
  it('7672: Engaged with one enemy, the Monster attacks them and does not move', () => {
    const t = field(['AW..', '....', '...B'], { W: 'wolf' }, { B: { hp: 1 } }).start('W');
    expect(notes(t)[0].by).toBe('engaged');
    expect(attacks(t)).toEqual(['Bite>A']);
    expect(at(t, 'W')).toEqual([1, 0]);
  });
  it('7672: Engaged with several, the one with the lowest current HP', () => {
    const t = field(['AWB'], { W: 'wolf' }, { A: { hp: 9 }, B: { hp: 8 } }).start('W');
    expect(attacks(t)).toEqual(['Bite>B']);
    expect(rds(t)).toEqual([]);
  });
  it('7672: tied on HP, the most recent attacker', () => {
    const t = field(['AWB'], { W: 'wolf' });
    t.set((s) => { s.units[t.id('W')].mon!.lastHit = t.id('B'); }).start('W');
    expect(attacks(t)).toEqual(['Bite>B']);
    expect(rds(t)).toEqual([]);
  });
  it('7672: still tied, Random Determination', () => {
    const t = field(['AWB'], { W: 'wolf' }).dice([2, 2, 'whom to attack'], [8, 3, 'Bite']).start('W');
    expect(attacks(t)).toEqual(['Bite>B']);
    expect(t.left).toBe(0);
  });
  it('7672: an Engaged Monster uses melee before ranged, and ranged when they have no melee attack', () => {
    expect(attacks(field(['AW'], { W: 'archer' }).start('W'))).toEqual(['Claw>A']);
    expect(attacks(field(['AW'], { W: 'slinger' }).start('W'))).toEqual(['Bow>A']);
  });
  it('7672: Random Determination among several legal attacks of the required type', () => {
    const t = field(['AW'], { W: 'two' }).dice([2, 2, 'which attack'], [6, 3, 'Claw']).start('W');
    expect(attacks(t)).toEqual(['Claw>A']);
  });
  it('7673: they move toward the Primary Target, and attack when they become Engaged', () => {
    const t = field(['A....W'], { W: 'wolf' }).start('W');
    expect(at(t, 'W')).toEqual([1, 0]);
    expect(attacks(t)).toEqual(['Bite>A']);
  });
  it('7673: they stop on the way as soon as they are Engaged with anybody', () => {
    // The shortest route to the Primary Target passes an enemy behind Cover, whom the Monster sees only when it is beside them.
    const t = field(['A.....W', '...B'], { W: { m: 'fast', spd: 8 } }, { A: { hp: 30 } });
    t.start('W');
    expect(notes(t)[0].prim).toBe(t.id('B'));
    expect(at(t, 'W')[0]).toBe(4);
  });
  it('7673: beside two enemies after the movement, they attack as in step 2: the lowest HP, not the Primary Target', () => {
    const t = field(['A.....', 'B....W'], { W: 'wolf' }, { A: { hp: 5 } }).start('W');
    expect(notes(t)[0].prim).toBe(t.id('B'));
    expect(attacks(t)).toEqual(['Bite>A']);
  });
  it('7673: a Knocked Out Primary Target is attacked although nobody is Engaged with them', () => {
    const t = field(['A...W'], { W: 'wolf' }).set((s) => { s.units[0].hp = 0; }).run((g) => addCond(g, g.s.units[0], 'knockedOut')).start('W');
    expect(notes(t)[0]).toMatchObject({ by: 'visible', prim: 0, eng: [] });
    expect(attacks(t)).toEqual(['Bite>A']);
  });
  it('7673: with a ranged attack, the nearest legal firing position, out of melee', () => {
    const t = field(['A..........W'], { W: 'archer' }).start('W');
    expect(at(t, 'W')).toEqual([8, 0]);
    expect(attacks(t)).toEqual(['Bow>A']);
    expect(notes(t)[0].steps).toBe(3);
  });
  it('7673: already in a firing position, they stay there', () => {
    const t = field(['A...W'], { W: 'archer' }).start('W');
    expect(at(t, 'W')).toEqual([4, 0]);
    expect(attacks(t)).toEqual(['Bow>A']);
  });
  it('7673: Random Determination among legal ranged attacks', () => {
    const t = field(['A...W'], { W: 'spitter' }).dice([2, 2, 'which attack'], [4, 3, 'Spit']).start('W');
    expect(attacks(t)).toEqual(['Spit>A']);
  });
  it('7673: Multi-Attack from a firing position only when it has a legal ranged attack, and the others are skipped', () => {
    const t = field(['A...W'], { W: 'volley' }).start('W');
    expect(notes(t)[0].multi).toBeTruthy();
    expect(attacks(t)).toEqual(['Bow>A']);
  });
  it('7674: Search makes a Hidden enemy within 12" roll DEX, and a failure ends Hidden', () => {
    const t = field(['W', '', '', '', '...cA'], { W: 'wolf' }, { A: { hidden: true } });
    expect(t.u('A').cond.map((c) => c.c)).toContain('hidden');
    t.dice([20, 5, 'searches']).start('W');
    expect(notes(t)[0]).toMatchObject({ by: 'search', tgt: t.id('A') });
    expect(t.u('A').cond.map((c) => c.c)).not.toContain('hidden');
    expect(at(t, 'W')).toEqual([0, 0]);
    expect(attacks(t)).toEqual([]);
  });
  it('7674: a passed Check leaves them Hidden', () => {
    const t = field(['W', '', '', '', '...cA'], { W: 'wolf' }, { A: { hidden: true } }).dice([20, 15, 'searches']).start('W');
    expect(t.u('A').cond.map((c) => c.c)).toContain('hidden');
  });
  it('7674: only the nearest of several rolls', () => {
    const t = field(['W', '', '', '', '...cA', '', '.....cB'], { W: 'wolf' }, { A: { hidden: true }, B: { hidden: true } }).dice([20, 15, 'searches']).start('W');
    expect(t.last.filter((e) => e.t === 'check').map((e) => e.u)).toEqual([t.id('A')]);
  });
  it('7675: with nobody to see, they go back toward their Guard Point', () => {
    const t = field(['........W'], { W: 'wolf' });
    t.set((s) => { s.groups[0].guard = t.sq(1, 0); }).start('W');
    expect(notes(t)[0].by).toBe('guard');
    expect(at(t, 'W')).toEqual([4, 0]);
    t.start('W');
    expect(at(t, 'W')).toEqual([1, 0]);
    t.start('W');
    expect(at(t, 'W')).toEqual([1, 0]);
  });
  it('7675: a destination that the scenario gives comes before the Guard Point', () => {
    const t = field(['........W'], { W: 'wolf' });
    t.set((s) => { s.groups[0].x = { goal: t.sq(12, 0) }; }).start('W');
    expect(at(t, 'W')).toEqual([12, 0]);
  });
  it('7675: it is movement only: an Invisible enemy beside the Guard Point is not attacked', () => {
    const t = field(['.A......W'], { W: 'wolf' }, { A: { cond: { invisible: true } } });
    t.set((s) => { s.groups[0].guard = t.sq(2, 0); }).start('W').start('W');
    expect(attacks(t)).toEqual([]);
  });
});

describe('D. AI Step Abilities', () => {
  it('7681: steps are evaluated in ascending order, and the first valid one ends the activation', () => {
    mon('s1', ai(['one', { if: 'self.engaged', ...roar(1) }], ['two', roar(2)], ['three', roar(4)]));
    const t = field(['A...W'], { W: 's1' }).start('W');
    expect(t.u('A').hp).toBe(18);
    expect(attacks(t)).toEqual([]);
    expect(notes(t)).toHaveLength(1);
    expect(notes(t)[0]).toMatchObject({ by: 'step', name: 'two', n: 2, skip: [{ name: 'one', why: 'its condition is not met' }] });
  });
  it('7681: on d6 N+, the die decides, and a failed step gives way to the next', () => {
    mon('s2', ai(['gated', roar(1), { gate: 4 }], ['sure', roar(2)]));
    const t = field(['A...W'], { W: 's2' }).dice([6, 3, 'AI Step 1']).start('W');
    expect(t.u('A').hp).toBe(18);
    expect(field(['A...W'], { W: 's2' }).dice([6, 4, 'AI Step 1']).start('W').u('A').hp).toBe(19);
  });
  it('7681: a step without a legal target is not valid, and no die is rolled for it', () => {
    mon('s3', ai(['reach', { target: [{ t: 'unit', who: 'enemy', range: 3 }], do: [{ op: 'damage', to: 'tgt', roll: '1', type: 'psychic' }] }, { gate: 2 }]));
    const t = field(['A......W'], { W: 's3' }).dice([8, 5, 'Bite']).set((s) => { s.units[1].spd = 16; }).start('W');
    expect(notes(t)[0].skip[0].why).toBe('it has no legal target');
    expect(t.u('A').hp).toBe(15);
  });
  it('7681: a step whose movement has no legal route, or whose attack is not legal after it, is not valid', () => {
    mon('s4', ai(['dive', { target: [{ t: 'unit', who: 'enemy' }], do: [{ op: 'approach', to: 'tgt' }, { op: 'strike', at: 'tgt', adv: '1' }] }]));
    const far = field(['A........W'], { W: 's4' }).start('W');
    expect(notes(far)[0]).toMatchObject({ by: 'visible', skip: [{ why: 'no legal attack' }] });
    expect(at(far, 'W')).toEqual([5, 0]);
    const shut = field(['A.#.W', '..#', '###'], { W: { m: 's4', rules: ['fx.xray'] } }).start('W');
    expect(notes(shut)[0].by).toBe('guard');
    const ok = field(['A...W'], { W: 's4' }).dice([8, 2, 'Bite'], [8, 5, 'Bite']).start('W');
    expect(ok.u('A').hp).toBe(15);
  });
  it('7681: after a step that says so, the Monster goes on with step 2, and never with another AI Step', () => {
    mon('s5', ai(['howl', roar(1), { ends: false }], ['never', roar(9)]));
    const t = field(['A...W'], { W: 's5' }).dice([8, 5, 'Bite']).start('W');
    expect(t.u('A').hp).toBe(14);
    expect(notes(t).map((n) => n.by)).toEqual(['step', 'visible']);
  });
  it('7669: a tie for the target of a step is one Random Determination', () => {
    mon('s6', ai(['hex', { target: [{ t: 'unit', who: 'enemy', range: 8 }], do: [{ op: 'damage', to: 'tgt', roll: '2', type: 'psychic' }] }]));
    const t = field(['A..W..B'], { W: 's6' }).dice([2, 1, 'Primary Target'], [2, 2, 'W: hex']).start('W');
    expect([t.u('A').hp, t.u('B').hp]).toEqual([20, 18]);
  });
  it('a step can choose by another rule: the lowest HP, an expression, and those who come first', () => {
    const pick = (x: object): string => {
      mon('s7', ai(['pick', { target: [{ t: 'unit', who: 'enemy', range: 12, ...x }], do: [{ op: 'damage', to: 'tgt', roll: '1', type: 'psychic' }] }]));
      const t = field(['A..W....B...C'], { W: 's7' }, { B: { hp: 9 }, C: { hp: 12, cond: { bleeding: true } } }).start('W');
      return t.last.filter((e) => e.t === 'damage').map((e) => t.u(e.u as number).name).join();
    };
    expect(pick({})).toBe('A');
    expect(pick({ rank: 'low' })).toBe('B');
    expect(pick({ rank: 'high' })).toBe('A');
    expect(pick({ rank: 'dist(self, tgt)' })).toBe('C');
    expect(pick({ prefer: 'tgt.bleeding' })).toBe('C');
    expect(pick({ prefer: 'tgt.stunned' })).toBe('A');
  });
});

describe('Recharge (7644)', () => {
  const make = (): void => { mon('drake', ai(['breath', roar(3), { recharge: [5, 6] }])); };
  it('is available at first, then spent, and comes back on a roll at the start of a later activation', () => {
    make();
    const t = field(['A..W'], { W: 'drake' }).start('W');
    expect(t.u('A').hp).toBe(17);
    t.set((s) => { s.round++; for (const u of s.units) u.used = {}; }).dice([6, 4, 'Recharge'], [8, 5, 'Bite']).start('W');
    expect(notes(t)[0].skip[0].why).toBe('it is spent');
    expect(t.u('A').hp).toBe(12);
    t.set((s) => { s.round++; for (const u of s.units) u.used = {}; }).dice([6, 5, 'Recharge']).start('W');
    expect(t.u('A').hp).toBe(9);
    expect(t.left).toBe(0);
  });
  it('is used once in a round at most, even if it has come back', () => {
    make();
    const t = field(['A..W'], { W: 'drake' }).start('W').dice([6, 6, 'Recharge'], [8, 5, 'Bite']).start('W');
    expect(t.u('A').hp).toBe(12);
  });
});

describe('E. Target Priorities and Tie-Breakers', () => {
  it('7687: equally near, the lowest current HP', () => {
    const t = field(['A..W..B'], { W: 'wolf' }, { B: { hp: 19 } }).start('W');
    expect(notes(t)[0]).toMatchObject({ prim: t.id('B'), why: 'low' });
  });
  it('7688: then the most recent attacker', () => {
    const t = field(['A..W..B'], { W: 'wolf' });
    t.set((s) => { s.units[t.id('W')].mon!.lastHit = t.id('A'); }).start('W');
    expect(notes(t)[0]).toMatchObject({ prim: t.id('A'), why: 'lastHit' });
    expect(rds(t)).toEqual([]);
  });
  it('7689: then Random Determination', () => {
    const t = field(['A..W..B'], { W: 'wolf' }).dice([2, 2, 'Primary Target'], [8, 3]).start('W');
    expect(notes(t)[0]).toMatchObject({ prim: t.id('B'), why: 'random' });
  });
  it('7640: a Target Priority comes before the nearest, and the normal priorities follow when nobody qualifies', () => {
    rule('fx.hunter.target-priority', { mods: [{ q: 'priority', v: 2, if: 'tgt.bleeding' }, { q: 'priority', v: 1, if: 'tgt.prone' }] });
    mon('hunter', { nat: ['fx.claw', 'fx.bow'] });
    const go = (b: Partial<Who>, c: Partial<Who> = {}): string => { const t = field(['A...W.....B', '', '', '', '.......C'], { W: 'hunter' }, { B: b, C: c }).start('W'); return t.u(notes(t)[0].prim).name; };
    expect(go({})).toBe('A');
    expect(go({ cond: { prone: true } })).toBe('B');
    expect(go({ cond: { prone: true } }, { cond: { bleeding: true } })).toBe('C');
  });
  it('7640: those whom a Target Priority excludes are not valid targets', () => {
    rule('fx.sworn.target-priority', { mods: [{ q: 'priority', v: 'never', if: 'tgt.side == 0' }] });
    mon('sworn');
    const t = field(['A.W....B'], { W: 'sworn' }, { B: { side: 1 } }).start('W');
    expect(notes(t)[0].prim).toBe(t.id('B'));
    expect(attacks(t)).toEqual(['Bite>B']);
  });
  const cone = (): void => { mon('fire', ai(['fan', { target: [{ t: 'area', shape: { burst: 1 }, range: 8, hits: 'any' }], do: [{ op: 'damage', to: 'area', roll: '1', type: 'fire' }] }])); };
  const burnt = (t: Table): string => t.last.filter((e) => e.t === 'damage').map((e) => t.u(e.u as number).name).sort().join('');
  it('7691: an area covers the most enemies', () => {
    cone();
    expect(burnt(field(['A..W', '', '', '.....BC'], { W: 'fire' }).start('W'))).toBe('BC');
  });
  it('7691: then the fewest allies', () => {
    cone();
    expect(burnt(field(['AX...W....BC'], { W: 'fire', X: 'wolf' }, {}).set((s) => { s.units.find((u) => u.name === 'B')!.sq = 20 * 0 + 9; s.units.find((u) => u.name === 'C')!.at = 'gone'; }).start('W'))).toBe('B');
  });
  it('7691: then the Primary Target', () => {
    cone();
    const t = field(['A...W......B'.replace('......B', '.....B')], { W: 'fire' }).start('W');
    expect(burnt(t)).toBe('A');
  });
  it('7691: then Random Determination among placements that differ', () => {
    cone();
    const t = field(['AB..W', '', '', '....', '....CD'], { W: 'fire' }, { A: { hp: 5 } });
    t.set((s) => { s.units[t.id('W')].mon!.lastHit = -1; }).start('W');
    expect(['AB', 'CD']).toContain(burnt(t));
  });
  it('7691: the origin must be in LOS', () => {
    cone();
    const t = field(['W...A..', '...###', '....BC', '......'], { W: 'fire' }).start('W');
    expect(burnt(t)).toContain('A');
  });
});

describe('F. Movement Priorities', () => {
  it('7697: the shortest legal route, around walls', () => {
    const t = field(['A.i..W', '..i...', '......'], { W: 'fast' }).start('W');
    expect(attacks(t)).toEqual(['Bite>A']);
    // Down to the open row, and up again: diagonal steps cost 1.5".
    expect(notes(t)[0]).toMatchObject({ steps: 4, cost: 5.5 });
  });
  it('7698: among equal routes, the one without hazards', () => {
    const on = (row: number): number[] => {
      const rows = ['A.......', '........', '......W.'], x = [...rows[row]]; x[3] = 'x'; rows[row] = x.join('');
      const t = field(rows, { W: 'fast' }).start('W');
      expect(notes(t)[0]).toMatchObject({ steps: 5, cost: 5.5 });
      return t.last.filter((e) => e.t === 'step').map((e) => e.sq as number).filter((q) => q === t.sq(3, row));
    };
    expect(on(1)).toEqual([]);
    expect(on(2)).toEqual([]);
  });
  it('7698: Dangerous Terrain is crossed when every other route is longer', () => {
    const t = field(['A.x.W.'], { W: 'fast' }).start('W');
    expect(attacks(t)).toEqual(['Bite>A']);
    expect(t.last.filter((e) => e.t === 'step').map((e) => e.sq)).toContain(t.sq(2, 0));
  });
  it('RC532 7783: they stop at the nearest position from which their attack is legal, so a Reach attack is made from 2"', () => {
    const t = field(['A....W'], { W: 'pike' }).start('W');
    expect(at(t, 'W')).toEqual([2, 0]);
    expect(attacks(t)).toEqual(['Pike>A']);
  });
  it('RC532 7783: who cannot be Engaged this activation, but is within Reach where they end, is attacked', () => {
    const l = [4, 5, 6, 7, 8, 9].map((n) => field([`A${'.'.repeat(n)}W`], { W: 'pike' }).start('W')), t = l.find((x) => at(x, 'W')[0] === 2)!;
    expect(attacks(t)).toEqual(['Pike>A']);
  });
  it('7699: tied positions are one Random Determination', () => {
    // Three squares of its row are in reach, but only one is nearest. With that one closed, two are left at the same cost.
    const one = field(['....A', '', '', '', '....W'], { W: 'pike' }).start('W');
    expect(rds(one)).toEqual([]);
    const t = field(['....A', '', '....i', '', '....W'], { W: 'pike' }).start('W');
    expect(rds(t)).toHaveLength(1);
    expect(attacks(t)).toEqual(['Pike>A']);
  });
  it('7701: the movement mode that brings them closest', () => {
    rule('fx.wings', { mods: [{ q: 'fly', v: 8 }] });
    const t = field(['A.......W'], { W: { m: 'wolf', rules: ['fx.wings'] } }).start('W');
    expect(notes(t)[0].mode).toBe('fly');
    expect(attacks(t)).toEqual(['Bite>A']);
    expect(notes(field(['A...W'], { W: { m: 'wolf', rules: ['fx.wings'] } }).start('W'))[0].mode).toBe('walk');
  });
  it('7703: Climb and Jump are part of a legal route, and their Checks succeed without a roll', () => {
    const wall = field(['A.w.W', '..w..', '..w..'].concat(Array(9).fill('..w')), { W: 'fast' }).start('W');
    expect(attacks(wall)).toEqual(['Bite>A']);
    expect(wall.last.filter((e) => e.t === 'check')).toEqual([]);
    const pit = field(['A.o.W', '..o..'].concat(Array(10).fill('..o')), { W: 'fast' }).start('W');
    expect(attacks(pit)).toEqual(['Bite>A']);
  });
  it('7705: a Blocked Route changes the Primary Target to the nearest enemy who can be attacked now', () => {
    // A stands behind Impassable Terrain, and B can be reached.
    const b = field(['Ai.W....B', '.i.......', 'ii.......'], { W: { m: 'wolf', spd: 5 } }).start('W');
    expect(notes(b)[0]).toMatchObject({ by: 'visible', blocked: b.id('A'), tgt: b.id('B') });
    expect(attacks(b)).toEqual(['Bite>B']);
  });
  it('7707: nobody can be attacked now, so they go as far as Speed allows, and do not attack', () => {
    const t = field(['A..........W'], { W: 'wolf' }).start('W');
    expect(at(t, 'W')).toEqual([7, 0]);
    expect(attacks(t)).toEqual([]);
    expect(notes(t)[0]).toMatchObject({ left: 6 });
  });
  it('7707: a ranged Monster goes toward the nearest firing position', () => {
    const t = field(['A...........W'], { W: { m: 'slinger', spd: 2 } }).start('W');
    expect(at(t, 'W')).toEqual([10, 0]);
    expect(attacks(t)).toEqual([]);
    t.start('W');
    expect(at(t, 'W')).toEqual([8, 0]);
    expect(attacks(t)).toEqual(['Bow>A']);
  });
  it('7707: when others stand in every place beside the target, they come as near as they can', () => {
    const t = field(['AX....W', 'YZ.....'], { W: 'wolf', X: 'wolf', Y: 'wolf', Z: 'wolf' }).start('W');
    expect(at(t, 'W')).toEqual([2, 0]);
    expect(attacks(t)).toEqual([]);
  });
  it('7709: no legal route toward anybody means No Visible Target', () => {
    const t = field(['Ai...W', 'ii....'], { W: 'wolf' });
    t.set((s) => { s.groups[0].guard = t.sq(8, 0); }).start('W');
    expect(notes(t)[0].by).toBe('guard');
    expect(at(t, 'W')).toEqual([8, 0]);
  });
  it('7707: a Large Monster uses gaps that hold their whole space', () => {
    const t = field(['A..#....', '........', '...#....', '...#.W..'].concat(Array(8).fill('...#')), { W: { m: 'big', spd: 8 } }).start('W');
    expect(attacks(t)).toEqual([]);
    const ok = field(['A..#....', '........', '........', '...#.W..'].concat(Array(8).fill('...#')), { W: { m: 'big', spd: 8 } }).start('W');
    expect(attacks(ok)).toEqual(['Bite>A']);
  });
});

describe('9.1: a loss or gain of AP (7582)', () => {
  it('no AI Steps in the next activation, and Disadvantage on the first attack damage roll', () => {
    mon('s8', { ...ai(['shout', roar(9)]), nat: ['fx.bite'], multi: { id: 'fx.s8.multi-attack', text: '', seq: [{ nat: 'fx.bite', n: 2 }] } });
    const t = field(['AW'], { W: 's8' }).run((g) => { loseAp(g, g.s.units[1], 1, 'test'); });
    t.dice([8, 5, 'Bite'], [8, 3, 'Bite'], [8, 6, 'Bite']).start('W');
    expect(notes(t)[0].none).toBe('shaken');
    expect(t.u('A').hp).toBe(20 - 3 - 6);
    t.free().start('W');
    expect(notes(t)[0].by).toBe('step');
  });
});

describe('9.6: the start of an activation, options, and movement', () => {
  it('7786: Prone ends, Recharge rolls, and the Primary Target is chosen before start-of-activation abilities, and AI Steps come after', () => {
    rule('fx.order', { on: [{ at: 'actStart', do: [{ op: 'damage', to: 'enemies(self, 12)', if: 'tgt != self.primary', roll: '2', type: 'cold' as never }] }] });
    rule('fx.order', { on: [{ at: 'actStart', do: [{ op: 'damage', to: 'enemies(self, 12)', if: 'tgt != self.primary', roll: '2', type: 'ice' }] }] });
    mon('s9', { ...ai(['blast', roar(1), { recharge: [5, 6] }]), rules: ['fx.order'] });
    const t = field(['A...W.....B'], { W: { m: 's9', cond: { prone: true } } });
    t.set((s) => { s.units[t.id('W')].mon!.spent['fx.blast'] = true; }).dice([6, 6, 'Recharge']).start('W');
    expect(t.last.map((e) => (e.t === 'cond.end' && e.c === 'prone' ? 'prone' : e.t === 'roll' ? 'recharge' : e.t === 'damage' ? `${t.u(e.u as number).name}-${e.n}` : '')).filter(Boolean)).toEqual(['prone', 'recharge', 'B-2', 'A-1', 'B-1']);
  });
  it('7787: an ability without a trigger is an option that waits until the normal attack is not legal', () => {
    rule('fx.gout', { name: 'Gout', acts: [{ id: 'use', cost: {}, target: [{ t: 'unit', who: 'enemy', range: 3 }], do: [{ op: 'damage', to: 'tgt', roll: '7', type: 'fire' }] }] });
    mon('sa', { rules: ['fx.gout'] });
    // RC532 7878: "If the Monster's normal attack is also legal this activation, the Monster uses the normal attack."
    const t = field(['AW'], { W: 'sa' }).free().start('W');
    expect(attacks(t)).toHaveLength(1);
    expect(t.last.some((e) => e.t === 'damage' && e.type === 'fire')).toBe(false);
  });
  it('7787: it is used alone when the normal attack is not possible', () => {
    const t = field(['A......W'], { W: 'sa' }).start('W');
    expect(at(t, 'W')).toEqual([3, 0]);
    expect(t.u('A').hp).toBe(13);
  });
  it('7790: movement that a step directs replaces the normal movement, unless it is additional', () => {
    const step = (extra: boolean) => ai([extra ? 'glide' : 'slide', { do: [{ op: 'approach', to: 'edge', d: 2, ...(extra ? { extra: true } : {}) }] }, { ends: false }]);
    mon('sb', step(false)); mon('sc', step(true));
    const rows = ['', '', '', '', '', 'A......W'];
    const a = field(rows, { W: 'sb' }).start('W');
    expect(at(a, 'W')).toEqual([7, 3]);
    expect(attacks(a)).toEqual([]);
    const b = field(rows, { W: 'sc' }).set((s) => { s.units[1].spd = 16; }).start('W');
    expect(attacks(b)).toEqual(['Bite>A']);
  });
});

describe('Multi-Attack (7749)', () => {
  it('makes the listed attacks in order', () => {
    const t = field(['AW'], { W: 'multi' }).dice([8, 2, 'Bite'], [6, 2, 'Claw'], [6, 3, 'Claw']).start('W');
    expect(attacks(t)).toEqual(['Bite>A', 'Claw>A', 'Claw>A']);
    expect(notes(t)[0].multi).toBeTruthy();
  });
  it('chooses the target again for each attack', () => {
    // A falls to the first attack. Knocked Out, they Engage nobody, so the others go to B.
    const t = field(['AWB'], { W: 'multi' }, { A: { hp: 5 }, B: { hp: 9 } });
    t.set((s) => { s.rules.koIsOut = true; }).dice([8, 6, 'Bite'], [20, 8, 'Injuries'], [6, 2, 'Claw'], [6, 3, 'Claw']).start('W');
    expect(attacks(t)).toEqual(['Bite>A', 'Claw>B', 'Claw>B']);
    expect(t.u('B').hp).toBe(4);
  });
  it('a variant changes its attacks and targets: one at each of the three nearest visible enemies', () => {
    const t = field(['A..W..B', '', '', '....C'], { W: 'spread' }).start('W');
    expect(attacks(t).sort()).toEqual(['Bow>A', 'Bow>B', 'Bow>C']);
  });
  it('a variant spreads: every legal enemy once before anyone is attacked twice', () => {
    const t = field(['AWB'], { W: 'spread' }).start('W');
    expect(attacks(t).slice(0, 2).sort()).toEqual(['Claw>A', 'Claw>B']);
    expect(attacks(t)).toHaveLength(3);
  });
});

describe('ops for AI Steps', () => {
  const run = (rows: string[], spec: Parameters<typeof ai>[0][1], x: Partial<Who> = {}, h: Record<string, Partial<Who>> = {}, m: Partial<ActorProfile> = {}): Table => { mon('ops', { ...ai(['it', spec]), ...m }); return field(rows, { W: { m: 'ops', ...x }, X: 'wolf', Y: 'wolf' }, h).start('W'); };
  it('approach in a straight line, and not when there is no line', () => {
    const spec = { target: [{ t: 'unit' as const, who: 'enemy' as const }], do: [{ op: 'approach' as const, to: 'tgt', line: true }] };
    expect(at(run(['A.....W'], spec, { spd: 8 }), 'W')).toEqual([1, 0]);
    expect(notes(run(['AW'], spec))[0].skip[0].why).toBe('no legal route');
  });
  it('approach remembers whom it passed, and not whom it stops beside', () => {
    const go = (pass: object): number[] => { const t = run(['A.......W', '....B...', '', '', '', '....C'], { target: [{ t: 'unit', who: 'enemy', rank: 'dist(self, tgt)' }], do: [{ op: 'approach', to: 'tgt', line: true, ...pass }, { op: 'damage', to: '$passed', if: 'enemy(self, tgt)', roll: '2', type: 'blunt' }] }, { spd: 8 }, { A: { hp: 30 } }); return [t.u('A').hp, t.u('B').hp, t.u('C').hp]; };
    expect(go({})).toEqual([30, 18, 20]);
    expect(go({ pass: 2 })).toEqual([28, 18, 20]);
    expect(go({ pass: 5 })).toEqual([28, 18, 18]);
  });
  it('approach within a distance of the nearest ally, and within it of as many as possible', () => {
    const near = run(['X.......W', '', '', '...........A'], { do: [{ op: 'approach', to: 'allies(self, 24)', within: 3 }] }, { spd: 8 });
    expect(at(near, 'W')).toEqual([3, 0]);
    const most = run(['X....W', '', '', 'Y'], { do: [{ op: 'approach', to: 'allies(self, 24)', within: 3, most: true }] }, { spd: 8 }, {});
    const [x, y] = at(most, 'W');
    expect(Math.max(x, y) + Math.floor(Math.min(x, y) / 2)).toBeLessThanOrEqual(4);
    expect(notes(most)[0].by).toBe('step');
  });
  it('strike: a named attack, several times, with changes, and its results', () => {
    const t = run(['AW'], { do: [{ op: 'strike', nat: 'fx.claw', n: 2, mods: [{ q: 'dmg', v: 2 }] }, { op: 'damage', to: '$hurt', if: "n('hit') > 0", roll: "n('hit')", type: 'psychic' }] }, {}, {}, { nat: ['fx.bite', 'fx.claw'] });
    expect(attacks(t)).toEqual(['Claw>A', 'Claw>A']);
    const dealt = t.last.filter((e) => e.t === 'damage').map((e) => e.n as number);
    if (dealt.length === 3) expect(dealt[2]).toBe(dealt[0] + dealt[1]);
  });
  it('ability: another rule of the Monster, with its Recharge', () => {
    rule('fx.nova', { name: 'Nova', acts: [{ id: 'go', cost: {}, do: [{ op: 'damage', to: 'enemies(self, 3)', roll: '6', type: 'fire' }] }] });
    const t = run(['A.W'], { if: "ready('fx.nova')", do: [{ op: 'ability', id: 'fx.nova#act.go' }] }, {}, {}, { rules: ['fx.nova'], recharge: { 'fx.nova': [6, 6] } });
    expect(t.u('A').hp).toBe(14);
    expect(t.u('W').mon!.spent['fx.nova']).toBe(true);
    t.dice([6, 1, 'Recharge'], [8, 3, 'Bite']).start('W');
    expect(notes(t)[0].skip[0].why).toBe('its condition is not met');
  });
  it('hide, and flee toward the nearest edge', () => {
    const t = run(['', '', '......c.', '.....cWc', '......c.', '', '', '...............', '', '', '', '...................A'], { if: 'canHide(self)', do: [{ op: 'cond', to: 'self', c: 'hidden' }] });
    expect(t.u('W').cond.map((c) => c.c)).toContain('hidden');
    expect(at(run(['', '', 'A.....W'], { do: [{ op: 'approach', to: 'edge' }] }), 'W')[1]).toBe(0);
  });
  it('facts for steps: route, allyOn, run, and hits', () => {
    const t = run(['Ai.W....X.B', 'ii', '', '', '..........'], { target: [{ t: 'unit', who: 'enemy', if: 'route(self, tgt)' }], do: [{ op: 'damage', to: 'tgt', roll: '1', type: 'psychic' }] });
    expect(t.u('B').hp).toBe(19);
    const u = run(['A.....W', '.', '.', '......XB'], { target: [{ t: 'unit', who: 'enemy', if: '!allyOn(self, tgt)' }], do: [{ op: 'damage', to: 'tgt', roll: '1', type: 'psychic' }] });
    expect(u.u('A').hp).toBe(19);
  });
});

describe('allegiance', () => {
  it('7650: groups that are hostile to all have enemies among Monsters', () => {
    const t = field(['X..W....A'], { W: 'wolf', X: { m: 'wolf', group: 2 } });
    expect(notes(t.start('W'))[0].prim).toBe(t.id('A'));
    const u = field(['X..W....A'], { W: 'wolf', X: { m: 'wolf', group: 2 } }).set((s) => { s.groups[1].hostileToAll = true; }).start('W');
    expect(notes(u)[0].prim).toBe(u.id('X'));
    expect(attacks(u)).toEqual(['Bite>X']);
  });
  it('7650: Hirelings, Companions, and Summons are enemies like Heroes', () => {
    for (const kind of ['hireling', 'companion', 'summon'] as const) {
      const t = field(['A.W....B'], { W: 'wolf' }).set((s) => { s.units[0].kind = kind; }).start('W');
      expect(attacks(t)).toEqual(['Bite>A']);
    }
  });
});

describe('the audit of the Monster AI', () => {
  const view = (t: Table): Intent => threat(t.s).list.find((x) => x.u === t.id('W'))!;
  it('7705: the threat view names the new Primary Target after a Blocked Route, and the one given up', () => {
    const t = field(['..iii', 'W.iAi', '..iii', '....B'], { W: 'wolf' }), i = view(t);
    expect([i.primary, i.blocked, i.t]).toEqual([t.id('B'), t.id('A'), t.id('B')]);
    expect(notes(t.start('W'))[0]).toMatchObject({ prim: t.id('B'), blocked: t.id('A') });
  });
  it('7749: it names who gets the rest of a Multi-Attack if the first falls', () => {
    const t = field(['AWB'], { W: 'multi' }, { A: { hp: 1 } }), i = view(t);
    expect([i.t, i.all, i.next]).toEqual([t.id('A'), [t.id('A')], [t.id('B')]]);
    expect(view(field(['AWB'], { W: 'multi' }, { A: { hp: 90 }, B: { hp: 91 } })).next).toEqual([]);
  });
  it('7701: it is not sure while Random Determination picks between two end squares', () => {
    const t = field(['.....', 'W.iA.', '.....'], { W: 'wolf' });
    expect(view(t).sure).toBe(false);
    expect(rds(t.start('W'))).toHaveLength(1);
  });
  it('a Knocked Out Hero with 2 Wounds dies at the first hit, so later attacks count only as far as the earlier ones miss', () => {
    const dmg = (m: string, wounds: number): number => { const t = field(['AW'], { W: m }, { A: { hp: 0 } }); t.set((s) => { s.units[t.id('A')].wounds = wounds; }); return view(t).avg; };
    mon('clawer', { nat: ['fx.claw'] });
    // A 1 on the only base die is a Total Miss (1548): 1 in 8 for the Bite, and 1 in 6 for the first Claw.
    expect(dmg('multi', 2)).toBeCloseTo(dmg('wolf', 2) + (1 / 8) * (1 + 1 / 6) * dmg('clawer', 2), 6);
    expect(dmg('multi', 0)).toBeGreaterThan(dmg('wolf', 0) * 2);
  });
  it('5.3: a blunt Critical Hit may knock them Prone, which gives the later attacks Advantage', () => {
    const dmg = (ap: number): number => { const t = field(['AW'], { W: 'multi' }, { A: { hp: 90 } }); t.set((s) => { s.units[t.id('A')].ap = ap; }); return view(t).avg; };
    expect(dmg(0)).toBeGreaterThan(dmg(3) + 0.05);
  });
  it('7689, R-315: an approach that names several goes to the nearest, and a tie that the hierarchy leaves is rolled, whoever is the Primary Target', () => {
    mon('herder', ai(['herd', { do: [{ op: 'approach', to: 'enemies(self, 12)' }] }]));
    const seen = new Set<number>();
    for (let seed = 1; seed <= 20; seed++) { const t = field(['A...W...B'], { W: 'herder' }, {}, { seed }).start('W'), x = at(t, 'W')[0]; seen.add(x); expect([1, 7]).toContain(x); }
    const near = field(['A...W....B'], { W: 'herder' }, { B: { hp: 1 } }).start('W');
    expect(at(near, 'W')[0]).toBe(1);
    expect(seen.size).toBe(2);
  });
  it('7673: an archer who bumps into an Invisible enemy on the way becomes Engaged, stops, and attacks them', () => {
    const t = field(['W...........A', '..B..........'], { W: 'archer' });
    t.run((g) => { addCond(g, g.s.units[t.id('B')], 'invisible'); });
    t.start('W');
    expect([at(t, 'W'), attacks(t)]).toEqual([[1, 0], ['Claw>B']]);
    expect(says(t)).toContain('Engaged on the way');
  });
});

describe('Bosses', () => {
  const boss = (): Table => { mon('lord', { ...ai(['decree', roar(1)]), boss: true, rules: ['fx.aura'] }); rule('fx.aura', { on: [{ at: 'actStart', do: [{ op: 'damage', to: 'enemies(self, 12)', roll: '2', type: 'ice' }] }] }); return field(['A..W'], { W: 'lord' }); };
  it('10183: the first activation of a round has start-of-activation abilities and AI Steps, and later ones go on from step 2', () => {
    const t = boss().start('W');
    expect(t.u('A').hp).toBe(17);
    t.dice([8, 5, 'Bite']).start('W');
    expect(notes(t)[0].none).toBe('later');
    expect(t.u('A').hp).toBe(12);
  });
});

describe('the trace', () => {
  it('says what the Monster did, and why', () => {
    const t = field(['E...W', '......B'], { W: { m: 'wolf', name: 'Dire Wolf 2' } }, { E: { name: 'Edric' }, B: { hp: 3 } });
    t.set((s) => { s.units[t.id('B')].at = 'gone'; }).start('W');
    expect(says(t)).toBe('Dire Wolf 2: no AI Steps. Engaged with nobody. Primary Target: Edric, the only visible enemy. Shortest route 3 squares. Bite.');
  });
  it('names skipped steps with the reason, the Blocked Route, and Random Determination', () => {
    const t = field(['AW'], { W: 'two' }).start('W');
    expect(says(t)).toBe('W: no AI Steps. Engaged with A. They attack A. Bite or Claw, by Random Determination.');
    const b = field(['Ai.W....B', '.i.......', 'ii.......'], { W: { m: 'wolf', spd: 5 } }).start('W');
    expect(says(b)).toContain('Blocked Route to A. New Primary Target: B.');
  });
  it('has no dashes, curly quotes, or typographic ellipses', () => {
    for (const m of ['wolf', 'archer', 'multi', 's1', 's2']) expect(says(field(['A...W.B'], { W: m }).start('W'))).not.toMatch(/[\u2013\u2014\u2018\u2019\u201c\u201d\u2026]/);
  });
});

describe('the threat view', () => {
  const one = (t: Table): Intent => threat(t.s).list[0];
  it('says what the activation then does, and changes nothing', () => {
    const t = field(['A....W', '', '...B'], { W: 'wolf' }, { B: { hp: 5 } }), was = JSON.stringify(t.s), i = one(t);
    expect(JSON.stringify(t.s)).toBe(was);
    t.start('W');
    expect(i).toMatchObject({ by: 'visible', primary: notes(t)[0].prim, end: t.u('W').sq, atk: ['Bite'], sure: true });
    expect(attacks(t)).toEqual([`Bite>${t.u(i.t).name}`]);
  });
  it('is uncertain with every possible target when a die decides', () => {
    const t = field(['AWB'], { W: 'wolf' }), i = one(t);
    expect(i.sure).toBe(false);
    expect([...i.all].sort()).toEqual([t.id('A'), t.id('B')].sort());
    expect(i.dmg[t.id('A')]).toBeCloseTo(i.dmg[t.id('B')]);
  });
  it('weighs a gate, and a spent Recharge', () => {
    mon('sg', ai(['six', roar(6), { gate: 6 }]));
    const t = field(['A..W'], { W: 'sg' }), i = one(t), bite = one(field(['A..W'], { W: 'wolf' })).avg;
    expect(i.avg).toBeCloseTo(6 / 6 + (5 / 6) * bite, 5);
    expect(i).toMatchObject({ by: 'visible', sure: false });
    mon('sr', ai(['six2', roar(6), { recharge: [5, 6] }]));
    const u = field(['A..W'], { W: 'sr' }).set((s) => { s.units[1].mon!.spent['fx.six2'] = true; });
    expect(one(u).avg).toBeCloseTo(6 / 3 + (2 / 3) * bite, 5);
  });
  it('counts the attackers of each combatant, and leaves out those who are asleep', () => {
    const t = field(['A....W', '....X', '.......B......Y'], { W: 'wolf', X: 'wolf', Y: { m: 'wolf', group: 2, asleep: true } }), v = threat(t.s);
    expect(v.list.map((i) => t.u(i.u).name).sort()).toEqual(['W', 'X']);
    const n = Object.values(v.on).reduce((a, x) => a + x.n + x.maybe, 0);
    expect(n).toBeGreaterThanOrEqual(2);
    expect(Object.values(v.on).reduce((a, x) => a + x.avg, 0)).toBeCloseTo(v.list.reduce((a, i) => a + i.avg, 0));
  });
  it('answers for a move that is only being considered', () => {
    const t = field(['A......W....', '', '', '...........B'], { W: 'wolf' });
    expect(one(t).primary).toBe(t.id('B'));
    expect(threat(t.s, { u: t.id('A'), sq: t.sq(5, 0) }).list[0].primary).toBe(t.id('A'));
    expect(at(t, 'A')).toEqual([0, 0]);
  });
});
