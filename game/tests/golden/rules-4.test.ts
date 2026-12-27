// Chapter 4: action basics, every universal action, all movement, Reactions, and illegal actions (manuscript lines 1164 to 1469). Every expected
// result comes from the manuscript and never from the engine, and is worked out by hand beside its test. Numbers in brackets are lines of
// source/Heraldry_RC529.md.
//
// The people. A `plain` Hero has 20 HP, no armour, Speed 5", and 3 AP. A club is 1d4 blunt + STR and has no traits, a quarterstaff 1d6 blunt with
// Trip, and a sling 1d4 blunt + DEX at 12" with Agile and Reload. The Goblin (7849): Small, 6 HP, AV 0, Speed 6". The Skeleton Warrior: Medium, 6 HP,
// AV 0, and Vulnerable to blunt. The Ogre (8111): Large, 46 HP, AV 3, 1d12 + 2 blunt. Weapon attacks roll no d20: a legal attack rolls damage (1471).
// On a base damage die, 1 alone is a Total Miss and the highest face explodes, so that the scripts stay between them.
import { beforeAll, describe, expect, it } from 'vitest';
import { D } from '../../src/engine/data.ts';
import { terrKeyOf } from '../../src/engine/geom.ts';
import { stand } from '../../src/engine/setup.ts';
import { engaged, view } from '../../src/engine/space.ts';
import { TAG, type EffectFile, type Ev, type Op, type PathStep, type ReactSpec, type RuleSpec, type TargetSpec } from '../../src/engine/types.ts';
import { addCond } from '../../src/engine/unit.ts';
import { C, legal, ready, table, type On, type Table, type TableOpts, type Who } from '../kit.ts';

/* ---------------------------------------------------------------- fixtures */

const F = 'fx.rules-4.';
/** The button of an ability of the rule `kit`. */
const ab = (id: string, rule = 'kit'): string => `ability:${F}${rule}#act.${id}`;
const unit = (range: number, more: Partial<TargetSpec> = {}): TargetSpec[] => [{ t: 'unit', who: 'any', range, ...more }];
const act = (id: string, target: TargetSpec[] | undefined, ...ops: Op[]) => ({ id, name: id, cost: { ap: 1 }, ...(target ? { target } : {}), do: ops });
const thp = (n: number): Op => ({ op: 'thp', to: 'self', n });
const react = (name: string, r: Partial<ReactSpec>): RuleSpec => ({ name, reacts: [{ id: name.toLowerCase().replace('test ', ''), on: 'declare', cost: { ap: 1 }, ...r } as ReactSpec] });
const strike: Op[] = [{ op: 'attack', who: 'self', at: 'by', how: 'melee' }];
const ECHO = `${F}echo`, BOLT = 'pow.arcane.arcane-bolt', DART = 'pow.arcane.arcane-dart', S_BOLT = 'scr.arcane.t1.scroll-of-arcane-bolt', S_SHIELD = 'scr.arcane.t1.scroll-of-shield', S_WORD = 'scr.divine.t1.scroll-of-healing-word';

const FIXTURE = {
  batch: 'rules-4.fixture', source: '1164-1469',
  rules: {
    [`${F}kit`]: {
      name: 'Test Kit',
      acts: [
        act('one', undefined, thp(4)), { ...act('two', undefined, thp(5)), cost: { ap: 2 } },
        { ...act('free', undefined, thp(3)), cost: { ap: 0 } }, { ...act('freeRound', undefined, thp(3)), cost: { ap: 0 }, limit: 'round' },
        ...[1, 2, 3, 4, 5].flatMap((n) => [act(`push${n}`, unit(12), { op: 'push', to: 't0', d: n }), act(`pull${n}`, unit(12), { op: 'pull', to: 't0', d: n }), act(`slide${n}`, unit(12), { op: 'slide', to: 't0', d: n, dir: 'choose' })]),
        // The same Push for an effect that names damage for a Collision: 1 HP.
        act('slam', unit(12), { op: 'push', to: 't0', d: 3, collide: [{ op: 'lose', to: 't0', roll: '1' }] }),
        act('shift2', undefined, { op: 'shift', who: 'self', d: 2 }),
        act('port', [{ t: 'square', range: 6, los: false }], { op: 'teleport', who: 'self', d: 6, los: false, to: 't0' }), act('portSight', [{ t: 'square', range: 6 }], { op: 'teleport', who: 'self', d: 6, to: 't0' }),
        act('sic', [{ t: 'unit', who: 'enemy', range: 24, los: false }, { t: 'unit', who: 'allyOrSelf', range: 24, los: false }], { op: 'attack', who: 't0', at: 't1', how: 'any' }),
        act('spark', unit(12, { who: 'enemy' }), { op: 'damage', to: 't0', roll: '1d8', type: 'fire' }), act('sap', unit(12, { who: 'enemy' }), { op: 'lose', to: 't0', roll: '3' }),
        act('twin', unit(12, { who: 'enemy' }), { op: 'damage', to: 't0', roll: '1d8', type: 'fire', sep: true }, { op: 'damage', to: 't0', roll: '1d8', type: 'fire', sep: true }),
        act('patch', [{ t: 'area', shape: { rect: [2, 2] }, range: 12, hits: 'any' }], { op: 'lose', to: 'area', roll: '1' }),
        act('blind', unit(12, { who: 'enemy', los: false }), { op: 'lose', to: 't0', roll: '1' }),
      ],
    },
    // What can be done to an object. `pull` lists no Check, and `pry` lists one: 5 Temporary HP on a success and 2 on a failure.
    [`${F}thing`]: { name: 'Test Lever', acts: [act('pull', undefined, thp(4)), act('pry', undefined, { op: 'check', who: 'self', ab: 'STR', pass: [thp(5)], fail: [thp(2)] })] },
    [`${F}passive`]: { name: 'Test Vigour', mods: [{ q: 'dmg', v: 1 }], on: [{ at: 'attackDamaged', do: [thp(2)] }] },
    [`${F}torch`]: { name: 'Test Torch', mods: [{ q: 'light', v: 3 }] }, [`${F}sneak`]: { name: 'Test Sneak', mods: [{ q: 'hideDist', v: 0 }] },
    [`${F}wings`]: { name: 'Test Wings', mods: [{ q: 'fly', v: 8 }] },
    [`${F}alert`]: { name: 'Test Alertness', mods: [{ q: 'canReact' }] },
    // Reactions. The first costs 0 AP. The second and third reduce damage, for its user and for an ally.
    [`${F}soak`]: react('Test Soak', { cost: {}, protects: 'self', effect: { k: 'reduce', roll: '2' } }), [`${F}pool`]: react('Test Pool', { protects: 'self', effect: { k: 'reduce', roll: '5' } }),
    [`${F}guard`]: react('Test Guard', { protects: 'choose', who: 'ally', effect: { k: 'reduce', roll: '1' } }), [`${F}swap`]: react('Test Swap', { on: 'redirect', protects: 'choose', who: 'ally', effect: { k: 'redirect', to: 'self' } }),
    // Conviction as 1441 describes it: 1 AP is committed, and a retained base die that shows 1 is rolled again.
    [`${F}conv`]: react('Test Conviction', { if: 'same(by, self)', commit: 'baseOne', protects: 'none', effect: { k: 'none' } }),
    [`${F}once`]: react('Test Conviction', { if: 'same(by, self)', commit: 'baseOne', protects: 'none', effect: { k: 'none' }, limit: 'round' }),
    [`${F}drain`]: react('Test Drain', { if: 'enemy(self, by)', protects: 'none', do: [{ op: 'ap', to: 'by', n: -1 }] }),
    [`${F}counter`]: react('Test Counter', { if: 'enemy(self, by)', protects: 'none', do: strike }), [`${F}later`]: react('Test Later', { if: 'enemy(self, by)', protects: 'none', after: true, do: strike }),
    [`${F}aegis`]: react('Test Aegis', { protects: 'self', effect: { k: 'none' }, do: [{ op: 'grant', to: 'self', rule: { name: 'Test Aegis', mods: [{ q: 'av', v: 2 }] }, until: 'roundEnd' }] }),
    [`${F}vanish`]: react('Test Vanish', { protects: 'none', if: 'same(tgt, self)', do: [{ op: 'teleport', who: 'self', d: 6 }] }), [`${F}bar`]: react('Test Bar', { on: 'leave', protects: 'none', do: [{ op: 'teleport', who: 'self', d: 6 }] }), [`${F}net`]: react('Test Net', { on: 'leave', protects: 'none', do: [{ op: 'cond', to: 'by', c: 'immobilized' }] }),
    // Sanctuary (6000): an enemy that attacks its holder makes a SPI Check, and on a failure must choose another target. The second is any enemy's 1 HP for an attack on anybody.
    [`${F}ward`]: { name: 'Test Ward', on: [{ at: 'attackDeclared', who: 'enemy', if: 'atk.at(self)', do: [{ op: 'check', who: 'by', ab: 'SPI', fail: [{ op: 'divert', who: 'self' }] }] }] },
    [`${F}toll`]: { name: 'Test Toll', on: [{ at: 'attackDeclared', who: 'enemy', do: [{ op: 'lose', to: 'by', roll: '1' }] }] },
    // Firm Stance (2621): it waits for the forced movement or the Prone of the source, and ignores that one.
    [`${F}firm`]: react('Test Firm', { if: 'same(tgt, self)', protects: 'self', commit: 'force', effect: { k: 'none' } }),
    [`${F}bash`]: { name: 'Test Bash', on: [{ at: 'attackDamaged', do: [{ op: 'push', to: 'tgt', d: 2 }, { op: 'cond', to: 'tgt', c: 'prone' }] }] },
    [`${F}topple`]: { name: 'Test Topple', on: [{ at: 'attackDamaged', do: [{ op: 'cond', to: 'tgt', c: 'prone' }] }] },
    // It waits for damage, once each round: 4 Temporary HP.
    [`${F}oath`]: react('Test Oath', { if: 'same(tgt, self)', protects: 'none', commit: 'damaged', limit: 'round', effect: { k: 'none' }, do: [thp(4)] }),
    // Its user strikes everybody beside them, whoever has attacked.
    [`${F}spite`]: react('Test Spite', { if: 'enemy(self, by)', protects: 'none', do: [{ op: 'attack', who: 'self', at: 'enemies(self, adj)', how: 'melee' }] }),
    [`${F}snap`]: react('Test Snap', { protects: 'none', if: 'same(tgt, self)', after: true, do: [{ op: 'attack', who: 'self', at: 'by', how: 'ranged' }] }),
  },
} as unknown as EffectFile;

beforeAll(async () => {
  await ready();
  if (C.rules.has(`${F}kit`)) return;
  const was = C.problems.length, powers: Record<string, unknown> = {};
  const bolt = (range: number, roll: string, type: string): object => ({ target: unit(range), do: [{ op: 'damage', to: 't0', roll, type }] });
  // Printed Powers and scrolls whose own batch may not be here yet: their target and damage only (5470, 5520, 4490, 4488).
  if (!C.powers.has(DART)) powers[DART] = { id: DART, ...bolt(12, '1d4', 'arcane') };
  if (!C.powers.has(BOLT)) powers[BOLT] = { id: BOLT, ...bolt(20, '1d12 + INT', 'lightning') };
  if (!C.powers.has(S_BOLT)) powers[S_BOLT] = { id: S_BOLT, ...bolt(20, '1d8', 'lightning') };
  if (!C.powers.has(S_SHIELD)) powers[S_SHIELD] = { id: S_SHIELD, react: { on: 'declare', protects: 'self', if: 'atk.attack', effect: { k: 'none' } }, do: [{ op: 'grant', to: 'self', rule: { name: 'Scroll of Shield', mods: [{ q: 'av', v: 3 }] }, until: 'roundEnd' }] };
  // 4569, for its reader alone: 1d4 HP once the damage has come.
  if (!C.powers.has(S_WORD)) powers[S_WORD] = { id: S_WORD, react: { on: 'declare', if: 'same(tgt, self)', protects: 'none', commit: 'damaged', effect: { k: 'none' } }, do: [{ op: 'heal', to: 'self', roll: '1d4' }] };
  // A Reaction Power of 1 AP and 1 NRG that waits until its user has been damaged, and then gives 4 Temporary HP.
  powers[ECHO] = { id: ECHO, react: { on: 'declare', if: 'same(tgt, self)', protects: 'none', commit: 'damaged', effect: { k: 'none' } }, do: [thp(4)] };
  const printed = D.power;
  D.power = (id) => (id === ECHO ? { id, name: 'Test Echo', trad: 'arcane', tier: 1, ap: 1, nrg: 1, blood: 0, reaction: true } : printed(id));
  C.load({ ...FIXTURE, powers } as EffectFile);
  expect(C.problems.slice(was)).toEqual([]);
});

/* ----------------------------------------------------------------- helpers */

const one = (e: string): { e: string; q: number }[] => [{ e, q: 1 }];
const CLUB = one('wpn.club'), STAFF = one('wpn.quarterstaff'), SLING = one('wpn.sling');
/** A Hero with a club, scores of 0, the test kit, and these rules of the fixture. */
const H = (items = CLUB, rules: string[] = [], more: Partial<Who> = {}): Who => ({ plain: [0, 0, 0, 0], ...more, rec: { items, ...more.rec }, rules: [`${F}kit`, ...rules.map((r) => F + r)] });
/** The same on the opposing side. */
const E = (items = CLUB, rules: string[] = [], more: Partial<Who> = {}): Who => H(items, rules, { side: 1, ...more });
const gob = (more: Partial<Who> = {}): Who => ({ m: 'mon.goblin', ...more });
const skel = (more: Partial<Who> = {}): Who => ({ m: 'mon.skeleton-warrior', ...more });
const T = (rows: string[], who: Record<string, Who>, more: Partial<TableOpts> = {}): Table => table({ rows, who, ...more });
/** Puts someone on any square: the letters of a board always stand on open ground. */
const put = (t: Table, who: string, x: number, y: number): Table => t.set((s) => { stand(s, s.units[t.id(who)], t.sq(x, y)); });
/** Raises squares to a stable surface that has handholds. */
const ledge = (t: Table, elev: number, ...at: [number, number][]): Table => t.set((s) => { s.patches.push({ id: s.nextId++, cells: at.map(([x, y]) => t.sq(x, y)), elev, addTags: TAG.climbable }); s.terrKey = terrKeyOf(s); });
const xy = (t: Table, who: string): [number, number] => [t.u(who).sq % t.s.map.w, Math.floor(t.u(who).sq / t.s.map.w)];
const has = (t: Table, who: string, c: string): boolean => t.u(who).cond.some((x) => x.c === c);
const now = (t: Table): number => t.s.ask!.u;
const buttons = (t: Table, who: string | number = now(t)) => legal.actions(t.s, t.id(who));
/** The ids of what someone could press now. */
const can = (t: Table, who: string | number = now(t)): string[] => buttons(t, who).filter((b) => !b.no).map((b) => b.id);
/** True when the action is refused, whether or not it has a button. */
const refused = (t: Table, b: string, ...on: (On | { opts: string[] })[]): boolean => { try { return t.no(b, ...on) !== null; } catch { return true; } };
type Mode = 'walk' | 'fly' | 'shift';
/** Inches of movement that the cheapest route costs, or null when there is none. */
const cost = (t: Table, x: number, y: number, mode: Mode = 'walk', who: string | number = now(t)): number | null => { const c = legal.moves(t.s, t.id(who), mode).cost[t.sq(x, y)]; return c < 0 ? null : c / 2; };
type Steps = [x: number, y: number, how: PathStep[1]][];
const steps = (t: Table, p: Steps): PathStep[] => p.map(([x, y, h]) => [t.sq(x, y), h]);
/** Declares a Move square by square: 'w' walks, 'c' climbs, 'j' jumps, and 'f' flies. */
const go = (t: Table, p: Steps, mode: 'walk' | 'fly' = 'walk'): Table => t.decide({ n: t.s.ask!.n, act: { k: 'move', mode, path: steps(t, p) } });
const goNo = (t: Table, p: Steps, mode: 'walk' | 'fly' = 'walk'): string | null => legal.check(t.s, { n: t.s.ask!.n, act: { k: 'move', mode, path: steps(t, p) } });
/** Was this Reaction ever offered, and to whom? */
const offered = (t: Table, word: string, who?: string): boolean => t.asked.some((q) => q.options.some((o) => o.id.includes(word) && (who === undefined || o.id.startsWith(`${t.id(who)}|`))));
const reacts = (t: Table, who: string): Ev[] => t.evs('react').filter((e) => e.u === t.id(who));
/** Place of the first event that fits in the list of all events, or -1. */
const at = (t: Table, k: string, f: (e: Ev) => boolean = () => true): number => t.ev.findIndex((e) => e.t === k && f(e));
/** The ways that the open question offers, as squares, for a Push, Pull, or Slide. */
/** The squares of the ways. R-108 (owner): the last answer is to leave the target there, and has no square. */
const ways = (t: Table): [number, number][] => t.s.ask!.options.filter((o) => o.id !== 'stay').map((o) => o.sq as number).map((q): [number, number] => [q % t.s.map.w, Math.floor(q / t.s.map.w)]);
/** Answers every question until the next action: takes the named Reaction, and goes to this square with it. */
const hop = (t: Table, name: string, x: number, y: number): void => {
  while (t.s.ask && t.s.ask.point !== 'act') { const o = t.s.ask.options.find((p) => p.id.includes(name) || p.sq === t.sq(x, y)); t.answer(o ? o.id : 'no'); }
};
/** Stops at the question, and gives the squares where the target could end. */
const choices = (t: Table, button: string, who: string): [number, number][] => { t.stop = true; t.act(button, who); return ways(t); };

/* --------------------------------------------------------------- chapter 4 */

describe('Chapter 4: Actions (1164 to 1189)', () => {
  it('rule.4 (1164): a combatant with AP spends it on actions, and a Monster has none and no use of the list', () => {
    const t = T(['A...G'], { A: H(), G: gob() }).start('A');
    expect([t.u('A').ap, t.u('G').ap, t.u('G').apMax]).toEqual([3, 0, 0]);
    expect(can(t)).toEqual(expect.arrayContaining(['move', 'shift', 'wait']));
    // Every action of 4.2 costs at least 1 AP, which the Goblin does not have.
    expect(buttons(t, 'G').filter((b) => !b.no && (b.cost?.ap ?? 0) > 0)).toEqual([]);
    t.move(1, 0);
    expect(t.u('A').ap).toBe(2);
  });
  it('rule.4 (1164): a Monster activates through its AI, and nobody is asked for its actions', () => {
    const t = T(['A...G'], { A: H(), G: gob() }).start('G');
    expect(t.s.ask?.title).toBe('idle');
    expect(t.asked.some((q) => q.point === 'act' && q.u === t.id('G'))).toBe(false);
  });
  it('rule.4.battlefield-reference-table (1168): each reminder is what the full rule does (1171, 1172)', () => {
    // Shift: 1" without a Reflex Attack. Stand: Prone is gone.
    const t = T(['EA....'], { A: H(CLUB, [], { cond: { prone: true } }), E: E() }).start('A').act('stand').shift(2, 0);
    expect(has(t, 'A', 'prone')).toBe(false);
    expect([xy(t, 'A'), offered(t, 'reflex'), t.u('A').ap]).toEqual([[2, 0], false, 1]);
  });
  it('rule.4.battlefield-reference-table (1173): a Knocked Out combatant is never Engaged and engages nobody, and Reach does not change Engagement', () => {
    const t = T(['AG....', '......', '......', 'B.K...'], { A: H(CLUB, [], { hp: 0, cond: { knockedOut: true } }), G: gob(), B: H(one('wpn.halberd'), [], { plain: [4, 1, 0, 0] }), K: skel() });
    expect([engaged(t.s, t.u('A')), engaged(t.s, t.u('G'))]).toEqual([false, false]);
    t.start('B');
    // The halberd reaches 2", and nobody there is adjacent.
    expect(t.no('attack:0', 'K')).toBeNull();
    expect([engaged(t.s, t.u('B')), engaged(t.s, t.u('K'))]).toEqual([false, false]);
  });
  it('rule.4.battlefield-reference-table (1175): two sources of Cover give one Disadvantage', () => {
    // A low obstacle and an ally on the line. One extra die, not two: the lower of 3 and 2. 6 HP - 2 = 4.
    const t = T(['AiB..G'], { A: H(SLING), B: H(), G: gob() }).start('A').dice([4, 3], [4, 2]).act('attack:0', 'G');
    expect([t.left, t.u('G').hp]).toEqual([0, 4]);
  });
  it('rule.4.battlefield-reference-table (1176): Light takes Darkness away and does nothing else', () => {
    // The torch lights 3" around its bearer B. K stands inside, L outside, and A looks at both from far away.
    const t = (dark: boolean): Table => T(['A.......K.B', '...........', '...........', '...........', '........L..'], { A: H(), K: skel(), L: skel(), B: H(CLUB, ['torch']) }, { dark }), sees = (x: Table, who: string): unknown => { const v = view(x.s, x.u('A'), x.u(who)); return [v.ok, !!v.cover]; };
    expect([sees(t(true), 'K'), sees(t(true), 'L')]).toEqual([[true, false], [true, true]]);
    expect([sees(t(false), 'K'), sees(t(false), 'L')]).toEqual([[true, false], [true, false]]);
  });
  it('rule.4.battlefield-reference-table (1177): Darkness gives Cover against non-adjacent enemies and does not block LOS', () => {
    const t = T(['A...K', '.....', 'B....'], { A: H(), K: skel(), B: H() }, { dark: true });
    expect(view(t.s, t.u('A'), t.u('K'))).toMatchObject({ ok: true, cover: true });
    put(t, 'B', 3, 0);
    expect(view(t.s, t.u('B'), t.u('K'))).toMatchObject({ ok: true, cover: false });
    // Without Darkness nothing covers the same Skeleton (1176).
    const day = T(['A...K'], { A: H(), K: skel() });
    expect(view(day.s, day.u('A'), day.u('K'))).toMatchObject({ ok: true, cover: false });
  });
  it('rule.4.battlefield-reference-table (1181): a swimmer in Deep Water cannot be Prone', () => {
    const t = put(T(['A.=='], { A: H() }), 'A', 2, 0);
    t.run((g) => { addCond(g, g.s.units[0], 'prone'); });
    expect(has(t, 'A', 'prone')).toBe(false);
  });
  it('rule.4.battlefield-reference-table (1178): Difficult Terrain, Shallow Water, and Deep Water cost 2" for 1" (1180, 1181)', () => {
    for (const ch of ['d', '~', '=']) expect([ch, cost(T([`A${ch}..`, '####'], { A: H() }).start('A'), 1, 0)]).toEqual([ch, 2]);
  });
  it('rule.4.battlefield-reference-table (1180): Shallow Water gives no Cover by itself', () => {
    const t = put(T(['A..~', '....', '.G..'], { A: H(), G: gob() }), 'G', 3, 0);
    expect(view(t.s, t.u('A'), t.u('G'))).toMatchObject({ ok: true, cover: false });
  });
  it('rule.4.battlefield-reference-table (1181): a swimmer in Deep Water has Disadvantage on attack damage', () => {
    // The lower of 3 and 2: 6 HP - 2 = 4.
    const t = put(T(['A=G.'], { A: H(), G: gob() }), 'A', 1, 0).start('A').dice([4, 3], [4, 2]).act('attack:0', 'G');
    expect([t.left, t.u('G').hp]).toEqual([0, 4]);
  });
  it('rule.4.battlefield-reference-table (1182): Cover Terrain is seen into near its edge, and not across its depth', () => {
    const t = put(T(['A..c.K', '......', 'G.....'], { A: H(), K: skel(), G: gob() }), 'G', 3, 0);
    expect(view(t.s, t.u('A'), t.u('G'))).toMatchObject({ ok: true, cover: true });
    expect(view(t.s, t.u('A'), t.u('K')).ok).toBe(false);
  });
  it('rule.4.battlefield-reference-table (1183): Impassable Terrain gives Cover and leaves LOS open, and Blocking Terrain blocks LOS (1184)', () => {
    const t = T(['A.i.K', '.....', 'B.#.L'], { A: H(), K: skel(), B: H(), L: skel() });
    expect(view(t.s, t.u('A'), t.u('K'))).toMatchObject({ ok: true, cover: true });
    expect(view(t.s, t.u('B'), t.u('L')).ok).toBe(false);
  });
  it('rule.4.battlefield-reference-table (1186): a difference of 2" is a higher elevation and gives Advantage, and 1" is not', () => {
    // From 2" up: the higher of 2 and 3, so 6 HP - 3 = 3. From 1" up: one die, 6 - 2 = 4.
    const up = (h: string): Table => put(T([`${h}....G`, 'A.....'], { A: H(SLING), G: gob() }), 'A', 0, 0).start('A');
    const two = up('2').dice([4, 2], [4, 3]).act('attack:0', 'G'), onlyOne = up('1').dice([4, 2]).act('attack:0', 'G');
    expect([two.left, two.u('G').hp, onlyOne.left, onlyOne.u('G').hp]).toEqual([0, 3, 0, 4]);
  });
  it('rule.4.battlefield-reference-table (1186): adjacency, Engagement, and melee distance also use the vertical separation', () => {
    // Beside each other with 1" between the levels: adjacent. With 2": neither Engaged nor in reach of a club, and in reach of a halberd.
    const step = (h: string, items = CLUB): Table => put(T([`${h}G..`, 'A...'], { A: H(items, [], { plain: [4, 1, 0, 0] }), G: gob() }), 'A', 0, 0).start('A');
    expect([engaged(step('1').s, step('1').u('A')), step('1').no('attack:0', 'G')]).toEqual([true, null]);
    expect([engaged(step('2').s, step('2').u('A')), step('2').no('attack:0', 'G') === null, step('2', one('wpn.halberd')).no('attack:0', 'G')]).toEqual([false, false, null]);
  });
  it('rule.4.battlefield-reference-table (1187): a rectangle affects exactly the squares of its size', () => {
    // 2 by 2 squares among 9 combatants who stand shoulder to shoulder: 4 of them lose 1 HP each.
    const who: Record<string, Who> = { A: H() };
    for (const k of 'BCDEFGHIJ') who[k] = H(CLUB, [], { ap: 0 });
    const t = T(['A.BCD', '..EFG', '..HIJ'], who).start('A').act(ab('patch'), { at: [3, 1] });
    expect([...'BCDEFGHIJ'].filter((k) => t.u(k).hp === 19).length).toBe(4);
    expect([...'BCDEFGHIJ'].filter((k) => t.u(k).hp === 20).length).toBe(5);
  });
});

describe('4.1 Action Basics (1191 to 1205)', () => {
  it('rule.4-1 (1193): actions come in any order, and Moves need not come together', () => {
    // Move 3", attack for 3 (6 HP - 3 = 3), and Move away again: 3 AP.
    const t = T(['A...G'], { A: H(), G: gob() }).start('A').dice([4, 3]).move(3, 0).act('attack:0', 'G').move(0, 0);
    expect([xy(t, 'A'), t.u('G').hp, t.u('A').ap]).toEqual([[0, 0], 3, 0]);
  });
  it('rule.4-1 (1193): the same action may be repeated while its cost can be paid', () => {
    // Three Moves of 5" are 15". With 0 AP there is no fourth.
    const t = T(['A...................'], { A: H() }).start('A').move(5, 0).move(10, 0).move(15, 0);
    expect([xy(t, 'A'), t.u('A').ap]).toEqual([[15, 0], 0]);
    expect(can(t, 'A')).not.toContain('move');
  });
  it('rule.4-1 (1193): each repetition must meet the requirements again', () => {
    const t = T(['A.....'], { A: H(CLUB, [], { cond: { prone: true } }) }).start('A').act('stand');
    expect(refused(t, 'stand')).toBe(true);
    expect(t.u('A').ap).toBe(2);
  });
  it('rule.4-1 (1193): actions belong to the acting combatant, and others are only asked for Reactions', () => {
    const t = T(['AB..G'], { A: H(), B: H(), G: gob() }).start('A').act('wait').act('wait').end();
    expect(t.asked.filter((q) => q.u === t.id('B'))).toEqual([]);
    expect([t.u('A').acted, t.u('B').acted, t.u('B').ap]).toEqual([true, false, 3]);
  });
  it('rule.4-1 (1195): the same 0 AP action only once during an activation, and again in the next', () => {
    const t = T(['A.....'], { A: H() }).start('A').act(ab('free'));
    expect([t.u('A').ap, t.u('A').thp]).toEqual([3, 3]);
    expect(t.no(ab('free'))).not.toBeNull();
    // Another 0 AP action is still open, and so is the first one in another activation.
    expect(t.no(ab('freeRound'))).toBeNull();
    t.act('wait').end().start('A');
    expect(t.no(ab('free'))).toBeNull();
  });
  it('rule.4-1 (1195): a 0 AP action that prints another limit keeps that limit', () => {
    // Once each round: a second activation in the same round does not open it again, and the next round does.
    const t = T(['A.....'], { A: H() }).start('A').act(ab('freeRound')).act('wait').end().start('A');
    expect(t.no(ab('freeRound'))).not.toBeNull();
    t.act('wait').end().round().start('A');
    expect(t.no(ab('freeRound'))).toBeNull();
  });
  it('rule.4-1 (1195): a 0 AP Reaction is not held to once an activation', () => {
    // Two attacks in one activation, each reduced by 2: 3 - 2 = 1, then the lower of 3 and 4 - 2 = 1. 20 - 2 = 18.
    const t = T(['AE...'], { A: H(CLUB, ['soak']), E: E() }).say('soak', 'soak').start('E').dice([4, 3], [4, 3], [4, 3]).act('attack:0', 'A').act('attack:0', 'A');
    expect([t.left, t.u('A').hp, t.u('A').ap, reacts(t, 'A').length]).toEqual([0, 18, 3, 2]);
  });
  it('rule.4-1 (1197): an action needs enough AP for its whole cost', () => {
    const t = T(['A.....'], { A: H(CLUB, [], { ap: 1 }) }).start('A');
    expect(t.no(ab('two'))).not.toBeNull();
    expect(t.no(ab('one'))).toBeNull();
    expect(T(['A.....'], { A: H(CLUB, [], { ap: 2 }) }).start('A').no(ab('two'))).toBeNull();
  });
  it('rule.4-1 (1199): a Summon has no ability scores, so it cannot take Push, which needs a STR Check', () => {
    const t = T(['SG....'], { S: { m: 'mon.summon.dire-wolf', side: 0 }, G: gob() }).start('S');
    expect(t.u('S').ab).toBeNull();
    expect(refused(t, 'push', 'G')).toBe(true);
  });
  it('rule.4-1 (1201): dropping held items costs no AP, and more than one can be dropped', () => {
    const t = T(['A.....'], { A: H([{ e: 'wpn.club', q: 1 }, { e: 'wpn.dagger', q: 1 }], [], { rec: { items: [{ e: 'wpn.club', q: 1, slot: 'main' }, { e: 'wpn.dagger', q: 1, slot: 'off' }] } }) }).start('A');
    expect(t.u('A').weapons.length).toBe(2);
    t.act('drop', { opts: ['0'] });
    expect([t.u('A').weapons.length, t.u('A').ap]).toEqual([1, 3]);
    t.act('drop', { opts: ['1'] });
    expect([t.u('A').weapons.length, t.u('A').ap]).toEqual([0, 3]);
    // It is not the 1 AP that an activation needs (1067).
    expect(t.no('end')).not.toBeNull();
  });
  it('rule.4-1 (1201): a dropped item lies in the space where its owner stood', () => {
    const t = T(['.A....'], { A: H() }).start('A').act('drop', { opts: ['0'] }).move(4, 0);
    expect(t.s.objs.filter((o) => !o.gone && o.held < 0).map((o) => o.sq)).toEqual([1]);
  });
  it('rule.4-1 (1201): a carried objective marker is not dropped with the held items', () => {
    const t = T(['A.....'], { A: H() });
    t.set((s) => { const o = s.nextId++; s.objs.push({ id: o, kind: 'marker', key: 'relic', name: 'Relic', sq: -1, held: 0 }); s.units[0].carry.push(o); });
    t.start('A');
    expect(legal.targets(t.s, 0, 'drop').picks.map((p) => p.id)).toEqual(['0']);
  });
  it('rule.4-1 (1203): a Special Ability is open only to those who have it', () => {
    const t = T(['AB....'], { A: H(), B: { plain: [0, 0, 0, 0] } }).start('B');
    expect(can(t, 'B').filter((b) => b.startsWith('ability:'))).toEqual([]);
    expect(refused(t, ab('one'))).toBe(true);
    expect(T(['A.....'], { A: H() }).start('A').no(ab('one'))).toBeNull();
  });
  it('rule.4-1 (1205): a passive and a triggered ability are no actions and cost no AP', () => {
    // +1 damage and 2 Temporary HP when the attack damages: 2 + 1 = 3, 6 HP - 3 = 3, and only the attack's 1 AP is spent.
    const t = T(['AG....'], { A: { plain: [0, 0, 0, 0], rec: { items: CLUB }, rules: [`${F}passive`] }, G: gob() }).start('A');
    expect(buttons(t).filter((b) => b.id.startsWith('ability:'))).toEqual([]);
    t.dice([4, 2]).act('attack:0', 'G');
    expect([t.u('G').hp, t.u('A').thp, t.u('A').ap]).toEqual([3, 2, 2]);
  });
});

describe('4.2 Universal Actions (1207 to 1230)', () => {
  it('rule.4-2 (1209): Move, Shift, Attack, Push, Trip, Stand, Hide, Spot, Wait, and Reload each cost 1 AP', () => {
    const t = T(['AG...K'], { A: H([{ e: 'wpn.quarterstaff', q: 1 }], [], { cond: { prone: true } }), G: gob(), K: skel({ hidden: true }) }).start('A');
    const price = Object.fromEntries(buttons(t).map((b) => [b.id, b.cost?.ap]));
    expect(price).toMatchObject({ move: 1, shift: 1, 'attack:0': 1, push: 1, 'trip:0': 1, stand: 1, hide: 1, spot: 1, wait: 1 });
    const b = T(['A..G..'], { A: H(SLING), G: gob() }).start('A').dice([4, 2]).act('attack:0', 'G');
    expect(buttons(b).find((x) => x.id === 'reload:0')?.cost?.ap).toBe(1);
  });
  it('rule.4-2 (1216): Push is a STR Check with Disadvantage that moves an adjacent combatant 2" directly away', () => {
    // The lower of 12 and 10, + STR 2 = 12, which succeeds (519).
    const t = T(['......', '.AG...'], { A: H(CLUB, [], { plain: [2, 0, 0, 0] }), G: gob() }).start('A').dice([20, 12], [20, 10]).act('push', 'G');
    expect([t.left, xy(t, 'G'), t.u('G').hp, t.u('A').ap]).toEqual([0, [4, 1], 6, 2]);
  });
  it('rule.4-2 (1216): a failed Push does nothing and its AP is spent', () => {
    // The lower of 19 and 9, + 2 = 11.
    const t = T(['......', '.AG...'], { A: H(CLUB, [], { plain: [2, 0, 0, 0] }), G: gob() }).start('A').dice([20, 19], [20, 9]).act('push', 'G');
    expect([xy(t, 'G'), t.u('A').ap]).toEqual([[2, 1], 2]);
  });
  it('rule.4-2 (1216): Push takes any adjacent combatant, an ally too, and nobody 2" away', () => {
    const t = T(['.....G', '.AB...', '......', '.K....'], { A: H(), B: H(), K: skel(), G: gob() }).start('A').dice([20, 12], [20, 12]);
    expect([t.no('push', 'B'), t.no('push', 'K') === null]).toEqual([null, false]);
    t.act('push', 'B');
    expect(xy(t, 'B')).toEqual([4, 1]);
  });
  it('rule.4-2 (1217): Trip is a Check with Disadvantage that makes the target Prone, at 12 and not at 11', () => {
    const t = T(['AK....'], { A: H(STAFF), K: skel() }).start('A').dice([20, 11], [20, 15]).act('trip:0', 'K');
    expect([t.left, has(t, 'K', 'prone'), t.u('A').ap]).toEqual([0, false, 2]);
    t.dice([20, 12], [20, 15]).act('trip:0', 'K');
    expect([has(t, 'K', 'prone'), t.u('K').hp, t.u('A').ap]).toEqual([true, 6, 1]);
  });
  it('rule.4-2 (1217): Trip uses STR or DEX', () => {
    // 9 + 3 = 12 with either score.
    for (const plain of [[3, 0, 0, 0], [0, 3, 0, 0]] as [number, number, number, number][]) expect(has(T(['AK....'], { A: H(STAFF, [], { plain }), K: skel() }).start('A').dice([20, 9], [20, 9]).act('trip:0', 'K'), 'K', 'prone')).toBe(true);
  });
  it('rule.4-2 (1217): Trip needs a weapon with Trip, and a target of the same Sz or smaller', () => {
    expect(buttons(T(['AK....'], { A: H(CLUB), K: skel() }).start('A')).filter((b) => b.id.startsWith('trip'))).toEqual([]);
    const t = T(['.O....', 'A.....', '.G....'], { A: H(STAFF), O: { m: 'mon.ogre' }, G: gob() });
    put(t, 'O', 1, 0); put(t, 'G', 0, 2); t.start('A');
    expect([t.no('trip:0', 'O') === null, t.no('trip:0', 'G')]).toEqual([false, null]);
  });
  it('rule.4-2 (1217): Trip works at the melee distance or the Range of its weapon', () => {
    // A halberd reaches 2". A lasso has a Range of 6" (4.2 allows either). A quarterstaff reaches 1".
    const far = (e: string, plain: [number, number, number, number], d: number): boolean => { const t = T(['A.........', '..........', '...K......'], { A: H(one(e), [], { plain }), K: skel() }); return put(t, 'K', d, 0).start('A').no('trip:0', 'K') === null; };
    expect([far('wpn.quarterstaff', [0, 0, 0, 0], 2), far('wpn.halberd', [4, 1, 0, 0], 2), far('wpn.halberd', [4, 1, 0, 0], 3), far('wpn.lasso', [1, 4, 0, 0], 6), far('wpn.lasso', [1, 4, 0, 0], 7)]).toEqual([false, true, false, true, false]);
  });
  it('act.attack (1215): 1 AP makes one melee attack', () => {
    const t = T(['AG....'], { A: H(), G: gob() }).start('A').dice([4, 2]).act('attack:0', 'G');
    expect([t.left, t.u('G').hp, t.u('A').ap, t.evs('attack').length]).toEqual([0, 4, 2, 1]);
  });
  it('act.attack (1215): 1 AP makes one ranged attack', () => {
    const t = T(['A....G'], { A: H(SLING), G: gob() }).start('A').dice([4, 3]).act('attack:0', 'G');
    expect([t.left, t.u('G').hp, t.u('A').ap, t.evs('attack').length]).toEqual([0, 3, 2, 1]);
  });
  it('act.power (1218): uses one known Power for the AP and NRG that it lists', () => {
    // Arcane Dart, 1 AP and 0 NRG: Casting Check 12, 1d4 (3). 6 - 3 = 3. Arcane Bolt, 2 AP and 1 NRG: Check 12, 1d12 (2). 3 - 2 = 1.
    const t = T(['A....G'], { A: { plain: [0, 0, 0, 0], nrg: 3, rec: { powers: [DART, BOLT] } }, G: gob() }).start('A').dice([20, 12], [4, 3]).act(`power:${DART}`, 'G');
    expect([t.u('G').hp, t.u('A').ap, t.u('A').nrg]).toEqual([3, 2, 3]);
    t.dice([20, 12], [12, 2]).act(`power:${BOLT}`, 'G');
    expect([t.u('G').hp, t.u('A').ap, t.u('A').nrg]).toEqual([1, 0, 2]);
  });
  it('act.power (1218): a Power that is not known cannot be used', () => {
    const t = T(['A....G'], { A: { plain: [0, 0, 0, 0], nrg: 3, rec: { powers: [DART] } }, G: gob() }).start('A');
    expect(buttons(t).map((b) => b.id).filter((b) => b.startsWith('power:'))).toEqual([`power:${DART}`]);
    expect(refused(t, `power:${BOLT}`, 'G')).toBe(true);
  });
  it('act.special-ability (1220): costs what the ability lists, 0 AP included', () => {
    const t = T(['A.....'], { A: H() }).start('A').act(ab('free'));
    expect(t.u('A').ap).toBe(3);
    t.act(ab('one'));
    expect(t.u('A').ap).toBe(2);
    t.act(ab('two'));
    expect(t.u('A').ap).toBe(0);
  });
  it('act.stand (1221): 1 AP removes Prone from yourself', () => {
    const t = T(['AB....'], { A: H(CLUB, [], { cond: { prone: true } }), B: H(CLUB, [], { cond: { prone: true } }) }).start('A').act('stand');
    expect([has(t, 'A', 'prone'), has(t, 'B', 'prone'), t.u('A').ap]).toEqual([false, true, 2]);
  });
  it('act.stand (1221): there is nothing to do for someone who is not Prone', () => {
    expect(refused(T(['A.....'], { A: H() }).start('A'), 'stand')).toBe(true);
  });
  it('act.wait (1225): an activation must spend at least 1 AP, and 1 AP for Wait is enough', () => {
    const t = T(['A.....'], { A: H() }).start('A');
    expect(t.no('end')).not.toBeNull();
    t.act(ab('free'));
    expect(t.no('end')).not.toBeNull();
    t.act('wait');
    expect([t.no('end'), t.u('A').ap, xy(t, 'A')]).toEqual([null, 2, [0, 0]]);
  });
  it('act.wait (1225): the AP that is left waits for Reactions', () => {
    // A Dodge with 1 of the 2 AP: DEX Check 12 avoids the attack.
    const t = T(['AE....'], { A: H(), E: E() }).start('A').act('wait').end().say('react.dodge').start('E').dice([4, 3], [20, 12]).act('attack:0', 'A');
    expect([t.left, t.u('A').hp, t.u('A').ap]).toEqual([0, 20, 1]);
  });
  it('rule.4-2-1 (1230): an allied Summon cannot Interact, Spot, or Hide, and can Move, Shift, and attack', () => {
    // In Cover Terrain, with a lever and a sleeping ally beside it, and a Hidden enemy 4" away: a Hero in that place could do all of these.
    const at0 = (who: Who): string[] => { const t = T(['..c...K', '..B....'], { S: who, K: skel({ hidden: true }), B: H(CLUB, [], { cond: { sleeping: true } }) }); put(t, 'S', 2, 0); lever(t, 1, 0, 'pull'); return can(t.start('S')); };
    const barred = (l: string[]): string[] => [...new Set(l.map((b) => b.split(':')[0]).filter((b) => ['interact', 'spot', 'hide', 'wake'].includes(b)))].sort();
    const wolf: Who = { m: 'mon.summon.dire-wolf', side: 0 };
    expect([barred(at0(H())), barred(at0(wolf))]).toEqual([['hide', 'interact', 'spot', 'wake'], []]);
    expect(at0(wolf)).toEqual(expect.arrayContaining(['move', 'shift']));
    // Its attack is a button too.
    expect(can(T(['SG....'], { S: wolf, G: gob() }).start('S')).some((b) => b.startsWith('nat:'))).toBe(true);
  });
  it('rule.4-2-1 (1230): an allied Summon takes no Reactions, although it keeps its AP', () => {
    const t = T(['SE....'], { S: { m: 'mon.summon.dire-wolf', side: 0 }, E: E() }).start('E').dice([4, 2]).act('attack:0', 'S').move(5, 0);
    expect(t.u('S').ap).toBeGreaterThan(0);
    expect(t.asked.flatMap((q) => q.options).filter((o) => o.id.startsWith(`${t.id('S')}|`))).toEqual([]);
  });
});

/** An object with a use of the fixture's lever. Gives the button. */
function lever(t: Table, x: number, y: number, how: 'pull' | 'pry', held = -1): string {
  let id = -1;
  t.set((s) => { id = s.nextId++; s.objs.push({ id, kind: 'lever', key: 'lever', name: 'Lever', sq: held < 0 ? t.sq(x, y) : -1, held, acts: [`${F}thing#act.${how}`] }); });
  return `interact:${id}:${F}thing#act.${how}`;
}

describe('4.3.1 Interact (1234 to 1244)', () => {
  it('act.interact (1236): 1 AP works an adjacent and visible object, and with no Check listed it succeeds (1242)', () => {
    const t = T(['A.....'], { A: H() }), b = lever(t, 1, 0, 'pull');
    t.start('A').dice().act(b);
    expect([t.u('A').thp, t.u('A').ap]).toEqual([4, 2]);
  });
  it('act.interact (1236): not from 2" away', () => {
    const t = T(['A.....'], { A: H() }), b = lever(t, 2, 0, 'pull');
    t.start('A');
    expect(refused(t, b)).toBe(true);
    t.move(1, 0);
    expect(t.no(b)).toBeNull();
  });
  it('act.interact (1236): not an object around a corner that hides it', () => {
    // The line to the diagonal square touches the corner of 2 Blocking squares, which blocks LOS (692).
    const t = T(['A#....', '#.....'], { A: H() }), b = lever(t, 1, 1, 'pull');
    expect(refused(t.start('A'), b)).toBe(true);
    const u = T(['A#....', '......'], { A: H() }), c = lever(u, 1, 1, 'pull');
    expect(u.start('A').no(c)).toBeNull();
  });
  it('act.interact (1242): a listed Check decides between success and failure', () => {
    const pry = (n: number): number => { const t = T(['A.....'], { A: H() }), b = lever(t, 1, 0, 'pry'); return t.start('A').dice([20, n]).act(b).u('A').thp; };
    expect([pry(12), pry(11)]).toEqual([5, 2]);
  });
  it('act.interact (1240): removes Sleeping from an adjacent ally', () => {
    const t = T(['AB..C.'], { A: H(), B: H(CLUB, [], { cond: { sleeping: true } }), C: H(CLUB, [], { cond: { sleeping: true } }) }).start('A');
    expect(refused(t, 'wake', 'C')).toBe(true);
    t.act('wake', 'B');
    expect([has(t, 'B', 'sleeping'), has(t, 'C', 'sleeping'), t.u('A').ap]).toEqual([false, true, 2]);
  });
  it('act.interact (1240): an enemy cannot wake a combatant this way', () => {
    const t = T(['AE....'], { A: H(), E: E(CLUB, [], { cond: { sleeping: true } }) }).start('A');
    expect(can(t)).not.toContain('wake');
    expect(refused(t, 'wake', 'E')).toBe(true);
  });
  it('act.interact (1244): not a carried item', () => {
    const t = T(['AE....'], { A: H(), E: E() }), b = lever(t, 1, 0, 'pull', 1);
    t.start('A');
    expect(refused(t, b)).toBe(true);
    expect(can(t).filter((x) => x.startsWith('interact'))).toEqual([]);
  });
});

describe('4.3.2 Hide (1246 to 1259)', () => {
  it('act.hide (1250): 1 AP and no Check, outside the LOS of every enemy', () => {
    const t = T(['A#...G'], { A: H(), G: gob() }).start('A').dice().act('hide');
    expect([has(t, 'A', 'hidden'), t.u('A').ap]).toEqual([true, 2]);
  });
  it('act.hide (1250): one enemy with LOS and no Cover in the way is enough to prevent it', () => {
    const t = T(['A#...G', '......', '......', '......', 'K.....'], { A: H(), G: gob(), K: skel() }).start('A');
    expect(t.no('hide')).not.toBeNull();
  });
  it('act.hide (1251): with Cover from every enemy that has LOS, and nobody within 2"', () => {
    // In Cover Terrain, with a Goblin 3" away. At 2" it is within the Hide distance.
    const t = (d: number): Table => put(put(T(['..c......', 'A.......G'], { A: H(), G: gob() }), 'A', 2, 0), 'G', 2 + d, 0).start('A');
    expect([t(3).no('hide'), t(2).no('hide') === null]).toEqual([null, false]);
    expect(has(t(3).act('hide'), 'A', 'hidden')).toBe(true);
  });
  it('act.hide (1251): Cover from one enemy does not help against another', () => {
    const t = T(['A..i..G', '.......', '.......', '.......', 'K......'], { A: H(), G: gob(), K: skel() });
    expect(t.start('A').no('hide')).not.toBeNull();
    expect(T(['A..i..G'], { A: H(), G: gob() }).start('A').no('hide')).toBeNull();
  });
  it('act.hide (1251): an enemy within 2" prevents it only with LOS, also when another one has it (owner, section 5)', () => {
    // K sees A, who has Cover from K. G is 2" away behind a wall.
    const t = put(T(['...c#G..', '........', '........', '........', 'A..K....'], { A: H(), G: gob(), K: skel() }), 'A', 3, 0).start('A');
    expect(view(t.s, t.u('K'), t.u('A'))).toMatchObject({ ok: true, cover: true });
    expect(view(t.s, t.u('G'), t.u('A')).ok).toBe(false);
    expect(t.no('hide')).toBeNull();
  });
  it('act.hide (1253): Cover from a combatant on the sight line does not count', () => {
    const t = T(['A..B..G'], { A: H(), B: H(), G: gob() }).start('A');
    expect(view(t.s, t.u('G'), t.u('A'))).toMatchObject({ ok: true, cover: true });
    expect(t.no('hide')).not.toBeNull();
  });
  it('act.hide (1255): not while Engaged, whatever the Cover and the Hide distance', () => {
    // A line that touches the corner of the obstacle gives Cover (802), and the rule sets the Hide distance to 0". Only Engagement is left.
    const t = T(['Ai....', '.G....'], { A: H(CLUB, ['sneak']), G: gob() }).start('A');
    expect(view(t.s, t.u('G'), t.u('A'))).toMatchObject({ ok: true, cover: true });
    expect(t.no('hide')).not.toBeNull();
    expect(T(['Ai....', '......', '..G...'], { A: H(CLUB, ['sneak']), G: gob() }).start('A').no('hide')).toBeNull();
  });
  it('act.hide (1257): not while carrying a Light Source', () => {
    expect(T(['A#...G'], { A: H(CLUB, ['torch']), G: gob() }).start('A').no('hide')).not.toBeNull();
  });
});

describe('4.3.3 Spot (1263 to 1275)', () => {
  /** A Hidden rival in Cover Terrain, `d` inches east of the spotter. */
  const seek = (d: number, plain: [number, number, number, number] = [0, 0, 0, 0], more: Partial<Who> = {}): Table =>
    put(T([`..${'.'.repeat(d)}c`, 'A......E'], { A: H(CLUB, [], { plain }), E: E(CLUB, [], { hidden: true, ...more }) }), 'E', 2 + d, 0).set((s) => { stand(s, s.units[0], 2); }).start('A');
  it('act.spot (1263): 1 AP and a Check of 12 remove Hidden', () => {
    const t = seek(6).dice([20, 12]).act('spot', 'E');
    expect([t.left, has(t, 'E', 'hidden'), t.u('A').ap]).toEqual([0, false, 2]);
  });
  it('act.spot (1267): on a failure nothing happens', () => {
    const t = seek(6).dice([20, 11]).act('spot', 'E');
    expect([has(t, 'E', 'hidden'), t.u('A').ap]).toEqual([true, 2]);
  });
  it('act.spot (1267): uses the higher of INT and SPI', () => {
    // 9 + 3 = 12 with either.
    expect(has(seek(6, [0, 0, 3, -1]).dice([20, 9]).act('spot', 'E'), 'E', 'hidden')).toBe(false);
    expect(has(seek(6, [0, 0, -1, 3]).dice([20, 9]).act('spot', 'E'), 'E', 'hidden')).toBe(false);
    expect(has(seek(6, [5, 5, 2, 2]).dice([20, 9]).act('spot', 'E'), 'E', 'hidden')).toBe(true);
  });
  it('act.spot (1265): within 12" and in LOS', () => {
    expect([seek(12).no('spot', 'E'), seek(13).no('spot', 'E') === null]).toEqual([null, false]);
    const t = T(['A..#.E'], { A: H(), E: E(CLUB, [], { hidden: true }) }).start('A');
    expect(refused(t, 'spot', 'E')).toBe(true);
  });
  it('act.spot (1265): only a Hidden enemy', () => {
    const t = T(['A...E.', '......', '..B...'], { A: H(), E: E(), B: H(CLUB, [], { hidden: true }) }).start('A');
    expect([refused(t, 'spot', 'E'), refused(t, 'spot', 'B')]).toEqual([true, true]);
  });
  it('act.spot (1269): whoever is spotted cannot become Hidden again until the end of the round', () => {
    const t = seek(6).dice([20, 12]).act('spot', 'E').end().start('E');
    expect(t.no('hide')).not.toBeNull();
    t.act('wait').end().round().start('E');
    expect(t.no('hide')).toBeNull();
  });
  it('act.spot (1273): cannot be used on objects', () => {
    const t = seek(6);
    lever(t, 3, 0, 'pull');
    const x = legal.targets(t.s, 0, 'spot');
    expect([x.objects, x.squares, x.units.filter((u) => !u.no).map((u) => u.u)]).toEqual([[], [], [t.id('E')]]);
  });
  it('act.spot (1275): does not remove Invisible', () => {
    const t = seek(6, [0, 0, 0, 0], { cond: { invisible: true } }).dice([20, 12]).act('spot', 'E');
    expect([has(t, 'E', 'hidden'), has(t, 'E', 'invisible')]).toEqual([false, true]);
  });
});

describe('4.3.4 Read Scroll and 4.3.5 Reload (1279 to 1291)', () => {
  it('act.read-scroll (1279): 1 AP uses an equipped scroll, with a Casting Check and no NRG, and destroys it', () => {
    // This Hero has no access to the Power, so the Check has Disadvantage (4467): the lower of 12 and 15 is 12. 1d8 (4): 6 HP - 4 = 2.
    const t = T(['A....G'], { A: H(one(S_BOLT)), G: gob() }).start('A').dice([20, 15], [20, 12], [8, 4]).act('item:0', 'G');
    expect([t.left, t.u('G').hp, t.u('A').ap, t.u('A').nrg]).toEqual([0, 2, 2, 0]);
    expect(t.u('A').items.filter((x) => x.e === S_BOLT && x.q > 0)).toEqual([]);
  });
  it('act.read-scroll (1279): a Hireling and a Summon cannot', () => {
    const t = T(['B..G..'], { B: { hire: 'hire.guard', rec: { items: one(S_BOLT) } }, G: gob() }).start('B');
    expect(refused(t, 'item:0', 'G')).toBe(true);
    const s = T(['S..G..'], { S: { m: 'mon.summon.dire-wolf', side: 0 }, G: gob() });
    s.set((x) => { x.units[0].items.push({ e: S_BOLT, q: 1 }); }).start('S');
    expect(refused(s, 'item:0', 'G')).toBe(true);
  });
  it('act.read-scroll (1281): a scroll marked as a Reaction is read on its trigger, and still costs 1 AP', () => {
    // Scroll of Shield: +3 AV until the end of the round, after a Casting Check of 12 (the lower of 12 and 15). 1d4 (3) - 3 = 0.
    const t = T(['AE....'], { A: H(one(S_SHIELD)), E: E() }).say(S_SHIELD).start('E').dice([20, 12], [20, 15], [4, 3]).act('attack:0', 'A');
    expect([t.left, t.u('A').hp, t.u('A').ap]).toEqual([0, 20, 2]);
    expect(t.u('A').items.filter((x) => x.e === S_SHIELD && x.q > 0)).toEqual([]);
    // It is not an action of the Hero's own activation.
    expect(refused(T(['AE....'], { A: H(one(S_SHIELD)), E: E() }).start('A'), 'item:0')).toBe(true);
  });
  it('act.reload (1289): the weapon begins reloaded, and after a ranged attack it cannot attack until 1 AP reloads it', () => {
    // 1d4 (2) at 6 HP leaves 4. Agile spares the second attack with the sling the Disadvantage (1764): 3 more leave 1.
    const t = T(['A...G.'], { A: H(SLING), G: gob() }).start('A').dice([4, 2]).act('attack:0', 'G');
    expect(t.no('attack:0', 'G')).not.toBeNull();
    t.act('reload:0').dice([4, 3]).act('attack:0', 'G');
    expect([t.left, t.u('G').hp, t.u('A').ap]).toEqual([0, 1, 0]);
  });
  it('act.reload (1287): only a weapon that has been fired since it was last reloaded', () => {
    const t = T(['A...G.'], { A: H(SLING), G: gob() }).start('A');
    expect(refused(t, 'reload:0')).toBe(true);
    t.dice([4, 2]).act('attack:0', 'G').act('reload:0');
    expect(refused(t, 'reload:0')).toBe(true);
  });
  it('act.reload (1289): each weapon has its own Reload, and an empty one stays empty into the next round', () => {
    const two = [{ e: 'wpn.hand-crossbow', q: 1, slot: 'main' }, { e: 'wpn.hand-crossbow', q: 1, slot: 'off' }] as never;
    const t = T(['A...K.'], { A: H(two, [], { plain: [0, 3, 0, 0] }), K: { m: 'mon.ogre' } }).start('A').free().act('attack:0', 'K');
    expect([t.no('attack:0', 'K') === null, t.no('attack:1', 'K')]).toEqual([false, null]);
    expect([refused(t, 'reload:0'), refused(t, 'reload:1')]).toEqual([false, true]);
    t.end().round().start('A');
    expect([t.no('attack:0', 'K') === null, t.no('attack:1', 'K')]).toEqual([false, null]);
  });
  it('act.reload (1289): a Reaction that grants a ranged attack needs the weapon reloaded', () => {
    const t = T(['A...E.'], { A: H(SLING, ['snap']), E: E(SLING) }).start('A').dice([4, 2]).act('attack:0', 'E').end().say('snap').start('E').dice([4, 2]).act('attack:0', 'A');
    expect(t.evs('attack').filter((e) => e.u === t.id('A')).length).toBe(1);
    expect([t.u('A').ap, reacts(t, 'A').length]).toEqual([2, 0]);
    // Loaded, it answers: 1d4 (3), and E is at 17.
    const u = T(['A...E.'], { A: H(SLING, ['snap']), E: E(SLING) }).say('snap').start('E').dice([4, 2], [4, 3]).act('attack:0', 'A');
    expect([u.left, u.u('E').hp, u.u('A').hp]).toEqual([0, 17, 18]);
  });
  it('act.reload (1291): a Monster attack ignores Reload, and a Hireling whose profile lists none needs none', () => {
    // The Goblin's sling, twice in one round: 1d4 + 1 with 2 and 3 is 3 and 4. 20 - 7 = 13.
    const t = T(['A...G.'], { A: H(), G: gob() }).start('A').dice([4, 2], [4, 3]).act(ab('sic'), 'G', 'A').act(ab('sic'), 'G', 'A');
    expect([t.left, t.u('A').hp]).toEqual([0, 13]);
    const b = T(['B...K.'], { B: { hire: 'hire.archer' }, K: { m: 'mon.ogre' } }).start('B').free(), shot = can(b).find((x) => /^(nat|attack)/.test(x))!;
    b.act(shot, 'K');
    expect(b.no(shot, 'K')).toBeNull();
  });
  it('act.reload (1291): the Crossbowman, whose profile lists Reload, must reload', () => {
    const t = T(['B...K.'], { B: { hire: 'hire.crossbowman' }, K: { m: 'mon.ogre' } }).start('B').free(), shot = can(t).find((x) => /^(nat|attack)/.test(x))!;
    t.act(shot, 'K');
    expect(refused(t, shot, 'K')).toBe(true);
    expect(can(t).some((x) => x.startsWith('reload'))).toBe(true);
  });
});

describe('4.4 Movement Rules and 4.4.1 Movement Type Reference (1293 to 1309)', () => {
  it('rule.4-4 (1295): Speed is the distance of one Move action', () => {
    const t = T(['A...............'], { A: H() }).start('A');
    expect([cost(t, 5, 0), cost(t, 6, 0)]).toEqual([5, null]);
    // The next Move has the whole Speed again.
    t.move(3, 0);
    expect([cost(t, 8, 0), cost(t, 9, 0)]).toEqual([5, null]);
    expect(cost(T(['A.........'], { A: H(CLUB, [], { spd: 7 }) }).start('A'), 7, 0)).toBe(7);
  });
  /** E stands beside A and has 3 AP. Was a Reflex Attack offered to E? */
  const duel = (rows: string[], a: Who = H()): Table => T(rows, { A: a, E: E() });
  it('rule.4-4-1 (1301): a Move that leaves an enemy melee distance triggers Reflex Attack', () => {
    expect(offered(duel(['EA.....']).start('A').move(2, 0), 'reflex', 'E')).toBe(true);
  });
  it('rule.4-4-1 (1301): a Move within the melee distance does not', () => {
    // From the east side of E to its south-east corner: adjacent all the way.
    expect(offered(duel(['.....', 'EA...', '.....']).start('A').move(1, 2), 'reflex')).toBe(false);
  });
  it('rule.4-4-1 (1302): a Shift does not', () => {
    const t = duel(['EA.....']).start('A').shift(2, 0);
    expect([xy(t, 'A'), offered(t, 'reflex')]).toEqual([[2, 0], false]);
  });
  it('rule.4-4-1 (1303): a Climb does', () => {
    const t = ledge(duel(['EA.....']), 2, [2, 0]).start('A').dice([20, 15]);
    go(t, [[2, 0, 'c']]);
    expect([xy(t, 'A'), t.u('A').z, offered(t, 'reflex', 'E')]).toEqual([[2, 0], 2, true]);
  });
  it('rule.4-4-1 (1304): a Jump does', () => {
    const t = duel(['EAo....']).start('A').dice([20, 15]);
    go(t, [[3, 0, 'j']]);
    expect([xy(t, 'A'), offered(t, 'reflex', 'E')]).toEqual([[3, 0], true]);
  });
  it('rule.4-4-1 (1305): Push, Pull, and Slide do not (1306, 1307)', () => {
    for (const [b, from, to] of [['push2', 0, 4], ['pull2', 5, 4], ['slide2', 5, 4]] as [string, number, number][]) {
      // E, B, and the user of the effect in one row. B leaves E's melee distance eastwards.
      // Without AP, B cannot Dodge.
      const t = T(['.EB....', 'A......'], { A: H(), B: H(CLUB, [], { ap: 0 }), E: E() });
      put(t, 'A', from, 0).start('A');
      const w = choices(t, ab(b), 'B').findIndex(([x, y]) => x === to && y === 0);
      t.stop = false; t.answer(String(w));
      expect([b, xy(t, 'B'), offered(t, 'reflex')]).toEqual([b, [to, 0], false]);
    }
  });
  it('rule.4-4-1 (1308): a flying Move does', () => {
    const t = duel(['EA.....'], H(CLUB, ['wings'])).start('A');
    go(t, [[2, 0, 'f'], [3, 0, 'f']], 'fly');
    expect([xy(t, 'A'), offered(t, 'reflex', 'E')]).toEqual([[3, 0], true]);
  });
  it('rule.4-4-1 (1309): Teleportation does not', () => {
    const t = duel(['EA.....']).start('A').act(ab('port'), [5, 0]);
    expect([xy(t, 'A'), offered(t, 'reflex')]).toEqual([[5, 0], false]);
  });
});

describe('4.4.2 Move (1311 to 1325)', () => {
  it('act.move (1313): 1 AP moves up to Speed, and less is allowed', () => {
    const t = T(['A.......'], { A: H() }).start('A').move(2, 0);
    expect([xy(t, 'A'), t.u('A').ap]).toEqual([[2, 0], 2]);
  });
  it('act.move (1317): a Prone combatant may move, and cannot Climb or Jump until they Stand', () => {
    const t = ledge(T(['...', 'Ao.', '...'], { A: H(CLUB, [], { cond: { prone: true } }) }), 1, [0, 2]).start('A');
    expect([goNo(t, [[2, 1, 'j']]) === null, goNo(t, [[0, 2, 'c']]) === null]).toEqual([false, false]);
    expect(goNo(t, [[0, 0, 'w'], [1, 0, 'w']])).toBeNull();
    t.act('stand');
    expect([goNo(t, [[2, 1, 'j']]), goNo(t, [[0, 2, 'c']])]).toEqual([null, null]);
    expect(cost(T(['A.......'], { A: H(CLUB, [], { cond: { prone: true } }) }).start('A'), 5, 0)).toBe(5);
  });
  const lane = (who: Who, a: Who = H()): Table => T(['#######', 'A.B...#', '#######'], { A: a, B: who }).start('A');
  it('act.move (1319): through allies and not through enemies', () => {
    expect([cost(lane(H()), 3, 1), cost(lane(gob()), 3, 1)]).toEqual([3, null]);
  });
  it('act.move (1319): through a Hidden enemy, which ends its Hidden before the movement goes on (1892)', () => {
    const t = lane(skel({ hidden: true }));
    expect([cost(t, 3, 1), cost(t, 2, 1)]).toEqual([3, null]);
    t.move(4, 1);
    expect([has(t, 'B', 'hidden'), xy(t, 'A')]).toEqual([false, [4, 1]]);
    expect(at(t, 'cond.end', (e) => e.c === 'hidden')).toBeLessThan(at(t, 'step', (e) => e.sq === t.sq(3, 1)));
  });
  it('act.move (1319): a Small combatant passes a Large enemy, and nobody passes a Medium one', () => {
    const small = (t: Table): Table => t.set((s) => { s.units[0].sz = 0; });
    const hall = (): Table => T(['######', 'A.O...', '......', '######'], { A: H(), O: { m: 'mon.ogre' } }).start('A');
    // The Ogre fills columns 2 and 3 of both rows: 4" to the other side.
    expect([cost(small(hall()), 4, 1), cost(hall(), 4, 1), cost(small(lane(skel())), 3, 1)]).toEqual([4, null, null]);
    expect(cost(small(hall()), 3, 1)).toBeNull();
  });
  it('act.move (1321): cannot end on another combatant, on Impassable Terrain, or on Blocking Terrain', () => {
    const t = T(['AB.i.', '..#..', '.o...'], { A: H(), B: H() }).start('A');
    expect([cost(t, 1, 0), cost(t, 3, 0), cost(t, 2, 1), cost(t, 1, 2)]).toEqual([null, null, null, null]);
  });
  it('act.move (1321): neither ends on a marker nor crosses it, unless the marker\'s own rule allows it (1331)', () => {
    // The passage is 1 square wide, and the marker lies 3" along it.
    const mark = (x: Record<string, unknown>): Table => T(['A.....', '######'], { A: H() }).set((s) => { s.objs.push({ id: s.nextId++, kind: 'marker', key: 'cairn', name: 'Cairn', sq: 3, held: -1, x: x as never }); }).start('A');
    expect([cost(mark({}), 2, 0), cost(mark({}), 3, 0), cost(mark({}), 4, 0)]).toEqual([2, null, null]);
    expect([cost(mark({ pass: true }), 3, 0), cost(mark({ pass: true }), 4, 0)]).toEqual([3, 4]);
  });
  it('act.move (1323): the Reflex Attack comes at the last square within reach, before the Move goes on', () => {
    // A goes south first, still adjacent, and leaves with the second step. The lower of 3 and 2: 20 - 2 = 18. Then A goes on.
    const t = T(['.......', 'EA.....', '.......'], { A: H(), E: E() }).say('reflex').start('A').dice([4, 3], [4, 2]);
    go(t, [[1, 2, 'w'], [2, 2, 'w'], [3, 2, 'w']]);
    expect([t.left, t.u('A').hp, t.u('E').ap, xy(t, 'A')]).toEqual([0, 18, 2, [3, 2]]);
    const hit = at(t, 'attack');
    expect([at(t, 'step', (e) => e.sq === t.sq(1, 2)) < hit, hit < at(t, 'step', (e) => e.sq === t.sq(2, 2))]).toEqual([true, true]);
  });
  const flyer = (rows: string[], who: Record<string, Who> = {}, more: Partial<TableOpts> = {}): Table => T(rows, { A: H(CLUB, ['wings']), ...who }, more).start('A');
  it('act.move (1325): Fly uses the Fly Speed, not the ground Speed', () => {
    const t = flyer(['A.............']);
    expect([cost(t, 5, 0), cost(t, 6, 0), cost(t, 8, 0, 'fly'), cost(t, 9, 0, 'fly')]).toEqual([5, null, 8, null]);
  });
  it('act.move (1325): a flight ignores ground terrain and Impassable Terrain, and passes combatants', () => {
    // Five squares in the top row, straight over everything. Any way around costs more than 7".
    const t = flyer(['AdioxG..'], { G: gob() }, { feature: { x: { hazard: { roll: '1d6', type: 'fire' } } as never } });
    expect(cost(t, 6, 0, 'fly')).toBe(6);
    t.dice();
    go(t, [[1, 0, 'f'], [2, 0, 'f'], [3, 0, 'f'], [4, 0, 'f'], [5, 0, 'f'], [6, 0, 'f']], 'fly');
    expect([xy(t, 'A'), t.u('A').hp, t.u('A').ap]).toEqual([[6, 0], 20, 2]);
  });
  it('act.move (1325): a flight does not pass Blocking Terrain, and does not end on Impassable Terrain or in an occupied space', () => {
    const wall = Array(12).fill('..#....') as string[];
    wall[0] = 'A.#....';
    expect(cost(flyer(wall), 3, 0, 'fly')).toBeNull();
    const t = flyer(['A.i.G..'], { G: gob() });
    expect([cost(t, 2, 0, 'fly'), cost(t, 4, 0, 'fly')]).toEqual([null, null]);
  });
  it('act.move (1325): each 1" of height uses 1" of Fly Speed', () => {
    // One square east and 2" up: 3". One square and 1" up: 2". No STR Check.
    expect([cost(flyer(['A2....']), 1, 0, 'fly'), cost(flyer(['A1....']), 1, 0, 'fly')]).toEqual([3, 2]);
    const t = flyer(['A2....']).dice();
    go(t, [[1, 0, 'f']], 'fly');
    expect([xy(t, 'A'), t.u('A').z]).toEqual([[1, 0], 2]);
  });
  it('act.move (1325): a flight that ends without support becomes a fall', () => {
    // E stands beside the pit and makes A Immobilized when A leaves the second square of the pit. A drops 4" there: 3 HP, and Prone (1419).
    const t = T(['Aooo...', '.E.....'], { A: H(CLUB, ['wings']), E: E(CLUB, ['net']) }).say('net').start('A');
    go(t, [[1, 0, 'f'], [2, 0, 'f'], [3, 0, 'f'], [4, 0, 'f']], 'fly');
    expect([xy(t, 'A'), t.u('A').z, t.u('A').hp, has(t, 'A', 'prone'), t.u('A').ap]).toEqual([[2, 0], -4, 17, true, 2]);
  });
});

describe('4.4.3 Grid Mode Movement (1327 to 1337)', () => {
  it('rule.4-4-3 (1329): 1" for an orthogonal square and 1.5" for a diagonal one, without rounding', () => {
    const t = T(['A.....', '......', '......', '......'], { A: H() }).start('A');
    expect([cost(t, 1, 0), cost(t, 1, 1), cost(t, 2, 2), cost(t, 3, 3), cost(t, 3, 1)]).toEqual([1, 1.5, 3, 4.5, 3.5]);
  });
  it('rule.4-4-3 (1331): no square that overlaps a combatant or terrain that this movement cannot cross', () => {
    const t = T(['Ai....', '......', 'G.....'], { A: H(), G: gob() }).start('A');
    expect([goNo(t, [[1, 0, 'w']]) === null, goNo(t, [[1, 0, 'w'], [2, 0, 'w']]) === null, goNo(t, [[0, 1, 'w'], [0, 2, 'w']]) === null]).toEqual([false, false, false]);
    expect(goNo(t, [[0, 1, 'w'], [1, 1, 'w'], [2, 1, 'w'], [2, 0, 'w']])).toBeNull();
  });
  it('rule.4-4-3 (1333): no diagonal between two closed squares, whether terrain or enemies close them', () => {
    const corner = (rows: string[], who: Record<string, Who> = {}): boolean => goNo(T(rows, { A: H(), ...who }).start('A'), [[1, 1, 'w']]) === null;
    expect([corner(['A#', '#.']), corner(['Ai', '#.']), corner(['A#', 'G.'], { G: gob() }), corner(['AG', 'K.'], { G: gob(), K: skel() })]).toEqual([false, false, false, false]);
    // One open way around the corner is enough.
    expect([corner(['A#', '..']), corner(['A.', 'i.']), corner(['AG', '..'], { G: gob() })]).toEqual([true, true, true]);
  });
  it('rule.4-4-3 (1335): a Large combatant pays the highest cost under its footprint, and all of it must fit', () => {
    const t = T(['O.d...', '......', '......', '######'], { O: { m: 'mon.ogre' }, A: H() });
    // East, one of the 4 squares is Difficult: 2". South, none is: 1".
    expect([cost(t, 1, 0, 'walk', 'O'), cost(t, 0, 1, 'walk', 'O')]).toEqual([2, 1]);
    // A gap 1 square wide.
    const g = T(['O.#...', '..#...', '......', '######'], { O: { m: 'mon.ogre' } });
    expect(cost(g, 1, 0, 'walk', 'O')).toBeNull();
    expect(cost(T(['O.....', '......', '##.###', '......'], { O: { m: 'mon.ogre' } }), 2, 2, 'walk', 'O')).toBeNull();
  });
  it('rule.4-4-3 (1337): Speed 5", one orthogonal and two diagonal squares are 4", then an orthogonal square and not a diagonal one', () => {
    // 1 + 1.5 + 1.5 = 4. 4 + 1 = 5, and 4 + 1.5 = 5.5 is more than 5.
    const t = T(['......', 'A.....', '......', '......', '......'], { A: H() }).start('A'), way: Steps = [[1, 1, 'w'], [2, 2, 'w'], [3, 3, 'w']];
    expect(goNo(t, [...way, [4, 3, 'w']])).toBeNull();
    expect(goNo(t, [...way, [4, 4, 'w']])).not.toBeNull();
    expect(legal.path(t.s, 0, 'walk', t.sq(3, 3), [t.sq(1, 1), t.sq(2, 2)])!.cost).toBe(8);
    go(t, [...way, [4, 3, 'w']]);
    expect([xy(t, 'A'), t.evs('step').map((e) => e.cost as number)]).toEqual([[4, 3], [2, 3, 3, 2]]);
  });
});

describe('4.4.4 Shift (1339 to 1349)', () => {
  it('act.shift (1341): 1 AP for 1", without a Reflex Attack, out of an enemy melee distance', () => {
    const t = T(['EA....'], { A: H(), E: E() }).say('reflex').start('A').shift(2, 0);
    expect([xy(t, 'A'), t.u('A').ap, t.u('E').ap, offered(t, 'reflex')]).toEqual([[2, 0], 2, 3, false]);
  });
  it('act.shift (1343): a diagonal square costs 1" of the Shift, and 2 squares are too far', () => {
    const t = T(['.....', '.....', '..A..', '.....', '.....'], { A: H() }).start('A');
    for (const [x, y] of [[1, 1], [2, 1], [3, 1], [1, 2], [3, 2], [1, 3], [2, 3], [3, 3]]) expect([x, y, cost(t, x, y, 'shift')]).toEqual([x, y, 1]);
    expect([cost(t, 4, 2, 'shift'), cost(t, 4, 4, 'shift')]).toEqual([null, null]);
  });
  it('act.shift (1347): not into Impassable or Blocking Terrain, or an occupied space', () => {
    const t = T(['iA#', '.B.'], { A: H(), B: H() }).start('A');
    expect([cost(t, 0, 0, 'shift'), cost(t, 2, 0, 'shift'), cost(t, 1, 1, 'shift'), cost(t, 0, 1, 'shift')]).toEqual([null, null, null, 1]);
  });
  it('act.shift (1347): 1" does not pay for Difficult Terrain', () => {
    expect(cost(T(['Ad.'], { A: H() }).start('A'), 1, 0, 'shift')).toBeNull();
  });
  it('act.shift (1345): a granted Shift of 2" follows the same rules', () => {
    // 2" pay for one Difficult square (2") or for two diagonal ones (1" each), and not for a Difficult and an open one. No Reflex Attack.
    const t = T(['Ad...', 'E....', '.....'], { A: H(), E: E() }).start('A');
    t.stop = true;
    t.act(ab('shift2'));
    const no = (p: Steps): string | null => legal.check(t.s, { n: t.s.ask!.n, act: { k: 'shift', path: steps(t, p) } });
    expect([no([[1, 0, 'w']]), no([[1, 1, 'w'], [2, 2, 'w']]), no([[1, 0, 'w'], [2, 0, 'w']]) === null, no([[1, 1, 'w'], [2, 1, 'w'], [3, 1, 'w']]) === null]).toEqual([null, null, false, false]);
    t.decide({ n: t.s.ask!.n, act: { k: 'shift', path: steps(t, [[1, 1, 'w'], [2, 2, 'w']]) } });
    expect([xy(t, 'A'), offered(t, 'reflex'), t.s.ask?.point]).toEqual([[2, 2], false, 'act']);
  });
  it('act.shift (1347): hazards apply', () => {
    const t = T(['Ax....'], { A: H() }, { feature: { x: { hazard: { roll: '1d6', type: 'fire' } } as never } }).start('A').dice([6, 4]).shift(1, 0);
    expect([t.left, xy(t, 'A'), t.u('A').hp]).toEqual([0, [1, 0], 16]);
  });
  it('act.shift (1349): no Climb, no Jump, and no change of elevation that would need one', () => {
    const t = ledge(T(['A.', '..'], { A: H() }), 1, [1, 0]).start('A');
    expect([cost(t, 1, 0, 'shift'), cost(T(['A2'], { A: H() }).start('A'), 1, 0, 'shift'), cost(T(['A1'], { A: H() }).start('A'), 1, 0, 'shift')]).toEqual([null, null, null]);
    // The way down is an elevation change too.
    expect(cost(put(T(['.2', 'A.'], { A: H() }), 'A', 1, 0).start('A'), 0, 0, 'shift')).toBeNull();
    // Nor a gap, with a Shift of 2".
    const g = T(['Ao..', '####'], { A: H() }).start('A');
    g.stop = true; g.act(ab('shift2'));
    expect(g.s.ask?.domain === 'path' && legal.check(g.s, { n: g.s.ask.n, act: { k: 'shift', path: [[2, 'j']] } }) === null).toBe(false);
  });
});

describe('4.4.5 Teleportation (1351 to 1355)', () => {
  it('rule.4-4-5 (1353): places a combatant past terrain and enemies, without a Reflex Attack', () => {
    const t = T(['EA#G..', '######'], { A: H(), E: E(), G: gob() }).say('reflex').start('A').act(ab('port'), [5, 0]);
    expect([xy(t, 'A'), t.u('E').ap, offered(t, 'reflex'), t.evs('step').length]).toEqual([[5, 0], 3, false, 0]);
  });
  it('rule.4-4-5 (1355): the destination must be legal, supported, and within the distance', () => {
    const t = T(['A.#ioG....'], { A: H(), G: gob() }).start('A'), no = (x: number, y = 0): boolean => refused(t, ab('port'), [x, y]);
    // 1" away is fine. A wall, an obstacle, the empty air of a pit, and another combatant's square are not. 6" is the limit.
    expect([no(1), no(2), no(3), no(4), no(5), no(6), no(7)]).toEqual([false, true, true, true, true, false, true]);
  });
  it('rule.4-4-5 (1355): a listed LOS requirement holds', () => {
    const t = T(['A.#...'], { A: H() }).start('A');
    expect([refused(t, ab('portSight'), [4, 0]), refused(t, ab('port'), [4, 0]), refused(t, ab('portSight'), [1, 0])]).toEqual([true, false, false]);
  });
  it('rule.4-4-5 (1355): empty air is open to those who can fly', () => {
    const t = T(['A.o...'], { A: H(CLUB, ['wings']) }).start('A'), u = T(['A.o...'], { A: H() }).start('A');
    expect([refused(t, ab('port'), [2, 0]), refused(u, ab('port'), [2, 0])]).toEqual([false, true]);
  });
  it('rule.4-4-5 (1355): the hazard of the destination applies after placement, and intervening terrain does not', () => {
    // Difficult ground and a fire on the way cost nothing. The fire at the end burns for 1d6 (3).
    const t = T(['Adx.x.'], { A: H() }, { feature: { x: { hazard: { roll: '1d6', type: 'fire' } } as never } }).start('A').dice([6, 3]).act(ab('port'), [4, 0]);
    expect([t.left, xy(t, 'A'), t.u('A').hp]).toEqual([0, [4, 0], 17]);
    expect(at(t, 'teleport')).toBeLessThan(at(t, 'damage.roll'));
  });
});

describe('4.4.6 Forced Movement (1357 to 1381)', () => {
  /** A pushes, pulls, or slides whoever is named, along row 0 where the board gives only one way. */
  const shove = (row: string, b: string, who: string, more: Record<string, Who> = {}, o: Partial<TableOpts> = {}): Table => T(['########################', row, '########################'], { A: H(), ...more }, o).start('A').act(ab(b), who);
  it('rule.4-4-6 (1361): Push X" moves the target up to X" away from the source', () => {
    expect(xy(shove('.AG.....', 'push3', 'G', { G: gob() }), 'G')).toEqual([5, 1]);
  });
  it('rule.4-4-6 (1363): Pull X" moves the target up to X" toward the source', () => {
    expect(xy(shove('.A.....G', 'pull3', 'G', { G: gob() }), 'G')).toEqual([4, 1]);
    // It never enters the square of the source.
    expect(xy(shove('.A..G...', 'pull5', 'G', { G: gob() }), 'G')).toEqual([2, 1]);
  });
  it('rule.4-4-6 (1369): every square of a Push increases the distance from the source, and the controller chooses among them', () => {
    // From A at (2,2), G at (3,2) is 1" away. Farther: (4,1), (4,2), and (4,3), and also (3,1) and (3,3) at 1.5". Not (2,1) and (2,3) at 1".
    const t = T(['......', '......', '..AG..', '......', '......'], { A: H(), G: gob() }).start('A'), w = choices(t, ab('push1'), 'G');
    expect(w).toEqual(expect.arrayContaining([[4, 2], [3, 1], [3, 3]]));
    // A diagonal square costs 1.5" and does not fit into 1".
    expect(w.length).toBe(3);
    expect(t.s.ask!.options.map((o) => o.id)).toEqual(['0', '1', '2', 'stay']);
    t.answer(String(w.findIndex(([x, y]) => x === 3 && y === 3)));
    expect(xy(t, 'G')).toEqual([3, 3]);
  });
  it('rule.4-4-6 (1369): the controller chooses each square, so that a Push of 3" may turn a corner', () => {
    // East to (4,2) and (5,2) is 2" and 3" from A at (2,2), and then south to (5,3) is 3.5": each square increases the distance and costs 1".
    // (6,2) is the straight way. Diagonally southeast, 3" go to (5,4).
    const t = T(['......', '......', '..AG..', '......', '......'], { A: H(), G: gob() }).start('A'), seen = new Set<string>();
    const walk = (x: Table, depth: number): void => {
      if (x.s.ask?.point === 'act' || depth > 4) { seen.add(xy(x, 'G').join()); return; }
      for (const o of x.s.ask!.options) { const y = Object.assign(Object.create(Object.getPrototypeOf(x) as object) as Table, x); y.answer(o.id); walk(y, depth + 1); }
    };
    t.stop = true; t.act(ab('push3'), 'G'); walk(t, 0);
    expect([...seen]).toContain('6,2');
    expect([...seen]).toContain('5,3');
  });
  it('rule.4-4-6 (1369): every square of a Pull decreases the distance', () => {
    // From (5,2), 3" from A at (2,2): west is 2", and the diagonals (4,1) and (4,3) are 2.5" and cost 1.5".
    const t = T(['......', '......', '..A..G', '......', '......'], { A: H(), G: gob() }).start('A'), w = choices(t, ab('pull2'), 'G');
    expect([t.s.ask!.options.length, t.s.ask!.options.at(-1)!.id]).toEqual([w.length + 1, 'stay']);
    expect(w[0]).toEqual([3, 2]);
    expect(w.every(([x]) => x < 5)).toBe(true);
  });
  it('rule.4-4-6 (1365): a Slide goes in the direction that the effect names or its controller chooses', () => {
    const t = T(['......', '......', '...G..', '......', 'A.....'], { A: H(), G: gob() }).start('A'), w = choices(t, ab('slide2'), 'G');
    expect(w).toEqual(expect.arrayContaining([[3, 0], [5, 2], [3, 4], [1, 2]]));
    t.answer(String(w.findIndex(([x, y]) => x === 1 && y === 2)));
    expect(xy(t, 'G')).toEqual([1, 2]);
  });
  it('rule.4-4-6 (1371): the target goes as far as it can and stops at the last legal position', () => {
    for (const row of ['.AG..#..', '.AG..i..']) expect([row, xy(shove(row, 'push5', 'G', { G: gob() }), 'G')]).toEqual([row, [4, 1]]);
    // Nobody is pushed through another combatant, whichever side they are on.
    for (const k of [skel(), H()]) expect(xy(shove('.AG..K..', 'push5', 'G', { G: gob(), K: k }), 'G')).toEqual([4, 1]);
  });
  it('rule.4-4-6 (1373): terrain or a combatant that stops the target early is a Collision, without damage of its own', () => {
    for (const [row, more] of [['.AG..#..', {}], ['.AG..i..', {}], ['.AG..K..', { K: skel() }]] as [string, Record<string, Who>][]) {
      const t = shove(row, 'push5', 'G', { G: gob(), ...more });
      expect([row, t.evs('collision').length, t.u('G').hp, has(t, 'G', 'prone')]).toEqual([row, 1, 6, false]);
    }
  });
  it('rule.4-4-6 (1373): a rule that names Collision damage deals it, and only on a Collision', () => {
    // Push 3" with 1 HP for a Collision. The wall is 2" away, and then 3" away: exactly 3" is no early stop.
    expect([shove('.AG..#..', 'slam', 'G', { G: gob() }).u('G').hp, shove('.AG...#.', 'slam', 'G', { G: gob() }).u('G').hp]).toEqual([5, 6]);
  });
  it('rule.4-4-6 (1373): running out of movement in Difficult Terrain is no Collision', () => {
    // Push 3": 2" for the first Difficult square, and 1" is not enough for the second.
    const t = shove('.AGdd...', 'slam', 'G', { G: gob() });
    expect([xy(t, 'G'), t.evs('collision').length, t.u('G').hp]).toEqual([[3, 1], 0, 6]);
  });
  it('rule.4-4-6 (1373): a rise that the target cannot be moved up stops it, and is no Collision', () => {
    // 2" higher ground is Open Terrain, not Impassable or Blocking Terrain: another restriction.
    const t = shove('.AG.2222', 'slam', 'G', { G: gob() });
    expect([xy(t, 'G'), t.u('G').z, t.evs('collision').length, t.u('G').hp]).toEqual([[3, 1], 0, 0, 6]);
  });
  it('rule.4-4-6 (1375): the edge of the battlefield stops the target, and is neither a Collision nor a fall', () => {
    // The board is 24 squares wide: from column 21 only 2 squares are left.
    const t = shove('....................AG', 'slam', 'G', { G: gob() });
    expect([xy(t, 'G'), t.u('G').at, t.evs('collision').length, t.evs('fall').length, t.u('G').hp]).toEqual([[23, 1], 'in', 0, 0, 6]);
  });
  it('rule.4-4-6 (1377): a pit does not stop the target, and falling is no Collision', () => {
    // Push 3" with a pit 1" away: over the edge, down 4", and 3 HP lost (1419). No HP for a Collision.
    const t = shove('.AG.oo..', 'slam', 'G', { G: gob() });
    expect([t.u('G').z, t.u('G').hp, has(t, 'G', 'prone'), t.evs('collision').length]).toEqual([-4, 3, true, 0]);
    // The fall resolves after the movement has ended, from the edge, and not on the far side.
    expect([xy(t, 'G'), at(t, 'forced') < at(t, 'fall')]).toEqual([[4, 1], true]);
  });
  it('rule.4-4-6 (1379): a hazard on the way resolves after the movement has ended', () => {
    // Pushed 3" across a fire in the second square: at the end of the row first, then 1d6 (4). 6 HP - 4 = 2.
    const t = T(['########', '.AG.x...', '########'], { A: H(), G: skel() }, { feature: { x: { hazard: { roll: '1d6', type: 'fire' } } as never } }).start('A').dice([6, 4]).act(ab('push3'), 'G');
    expect([t.left, xy(t, 'G'), t.u('G').hp]).toEqual([0, [5, 1], 2]);
    expect(at(t, 'forced')).toBeLessThan(at(t, 'damage.roll'));
  });
  it('rule.4-4-6 (1359): never triggers Reflex Attack', () => {
    const t = T(['########', '.EB.....', 'A.......', '########'], { A: H(), B: H(), E: E() }).say('reflex').start('A').act(ab('push3'), 'B');
    expect([offered(t, 'reflex'), t.u('E').ap, t.evs('forced').length]).toEqual([false, 3, 1]);
  });
  it('rule.4-4-6 (1381): pushed 3" toward a ledge 2" away, a Skeleton moves 2" and then falls', () => {
    // Two squares of ground, then the edge. The fall is 4" here: 3 HP, and Prone.
    const t = shove('.AS..oo.', 'push3', 'S', { S: skel() }), f = t.evs('forced')[0], fall = t.evs('fall')[0];
    const ground = (f.path as number[]).filter((q) => t.s.map.elev[q] === 0);
    expect(ground).toEqual([t.sq(3, 1), t.sq(4, 1)]);
    expect([fall.from, fall.to, t.u('S').z, t.u('S').hp, has(t, 'S', 'prone')]).toEqual([0, -4, -4, 3, true]);
    expect([t.evs('collision').length, xy(t, 'S')]).toEqual([0, [5, 1]]);
  });
});

describe('4.4.7 Terrain and Movement (1383 to 1389)', () => {
  const row = (r: string, who: Record<string, Who> = {}): Table => T(['########', r, '########'], { A: H(), ...who }).start('A');
  it('rule.4-4-7 (1387): Difficult Terrain costs 2" for 1", and 3" for a diagonal square (901)', () => {
    expect([cost(row('Ad......'), 1, 1), cost(row('Add.....'), 2, 1), cost(row('Addd....'), 3, 1)]).toEqual([2, 4, null]);
    expect(cost(T(['A.', '.d'], { A: H() }).start('A'), 1, 1)).toBe(3);
  });
  it('rule.4-4-7 (1385): Push, Pull, and Slide pay for terrain from their own distance', () => {
    // 3": one Difficult square (2") and one open square (1").
    expect(xy(row('.AGd....', { G: gob() }).act(ab('push3'), 'G'), 'G')).toEqual([4, 1]);
    expect(xy(row('.A..d.G.', { G: gob() }).act(ab('pull3'), 'G'), 'G')).toEqual([4, 1]);
    const t = row('A..Gd...', { G: gob() }), w = choices(t, ab('slide3'), 'G');
    expect(w).toEqual(expect.arrayContaining([[5, 1]]));
  });
  it('rule.4-4-7 (1387): only the highest cost applies to the same 1" of movement', () => {
    // A Jump of 2" onto Difficult Terrain costs 4", not 6" or 8", and so fits into Speed 4".
    const t = T(['########', 'Aod.....', '########'], { A: H(CLUB, [], { spd: 4 }) }).start('A');
    expect([cost(t, 2, 1), goNo(t, [[2, 1, 'j']])]).toEqual([4, null]);
  });
  it('rule.4-4-7 (1387): a Climb onto Difficult Terrain does not pay both costs for the same 1"', () => {
    // Neither the Climb rate nor the ground doubles the other: 1" more of height costs 2" more on either ground.
    const by = (r: string, h: number): number => legal.path(ledge(T([r, '########'], { A: H(CLUB, [], { spd: 12 }) }), h, [1, 0]).start('A').s, 0, 'walk', 1)!.cost / 2;
    expect([by('Ad......', 3) - by('Ad......', 2), by('A.......', 3) - by('A.......', 2)]).toEqual([2, 2]);
    // The step onto the top is 1" of movement, so that Difficult Terrain there cannot cost more than 1" extra.
    expect(by('Ad......', 2) - by('A.......', 2)).toBeLessThanOrEqual(1);
  });
  it('rule.4-4-7 (1389): Teleportation ignores the terrain between and applies that of the destination', () => {
    // Slowing ground does not shorten a teleport of 6".
    const t = row('Addddddd');
    expect([refused(t, ab('port'), [6, 1]), refused(t, ab('port'), [7, 1])]).toEqual([false, true]);
  });
});

describe('4.4.8 Climb (1391 to 1399)', () => {
  const wall = (h: number, spd = 9, more: Partial<Who> = {}): Table => ledge(T(['A...', '####'], { A: H(CLUB, [], { spd, ...more }) }), h, [1, 0]).start('A');
  it('rule.4-4-8 (1393): each 1" climbed costs 2" of movement', () => {
    // Whatever the square itself costs, 1" more of height costs 2" more.
    const c = [1, 2, 3].map((h) => legal.path(wall(h, 12).s, 0, 'walk', 1)!);
    expect([c[1].path, c[2].path]).toEqual([[[1, 'c']], [[1, 'c']]]);
    expect((c[2].cost - c[1].cost) / 2).toBe(2);
    // 2" up costs at least 4": not with Speed 3", and possible with Speed 5".
    expect([goNo(wall(2, 3), [[1, 0, 'c']]) === null, goNo(wall(2, 5), [[1, 0, 'c']])]).toEqual([false, null]);
  });
  it('rule.4-4-8 (1395): a STR Check of 12 takes the climber to the destination', () => {
    const t = wall(2, 9, { plain: [1, 5, 0, 0] }).dice([20, 11]);
    go(t, [[1, 0, 'c']]);
    expect([t.left, xy(t, 'A'), t.u('A').z, t.u('A').hp, has(t, 'A', 'prone'), t.u('A').ap]).toEqual([0, [1, 0], 2, 20, false, 2]);
  });
  it('rule.4-4-8 (1395): on a failure the climber stays, falls Prone, and the movement ends', () => {
    // 10 + 1 = 11. The rest of the path is lost, and so is the AP. Nobody fell: no HP lost.
    const t = wall(2, 9, { plain: [1, 5, 0, 0] }).dice([20, 10]);
    go(t, [[1, 0, 'c'], [2, 0, 'j']]);
    expect([xy(t, 'A'), t.u('A').z, has(t, 'A', 'prone'), t.u('A').hp, t.u('A').ap]).toEqual([[0, 0], 0, true, 20, 2]);
  });
  it('rule.4-4-8 (1395): the cost may not exceed the movement that is left', () => {
    // Speed 6": after 4" of walking, 2" are left, and a climb of 2" needs at least 4".
    const t = ledge(T(['A.....', '######'], { A: H(CLUB, [], { spd: 6 }) }), 2, [5, 0], [1, 1]).start('A');
    expect(goNo(t, [[1, 0, 'w'], [2, 0, 'w'], [3, 0, 'w'], [4, 0, 'w'], [5, 0, 'c']])).not.toBeNull();
    t.move(4, 0);
    expect(goNo(t, [[5, 0, 'c']])).toBeNull();
  });
  it('rule.4-4-8 (1399): a surface without handholds cannot be climbed', () => {
    const t = T(['A2..', '####'], { A: H(CLUB, [], { spd: 9 }) }).start('A');
    expect([goNo(t, [[1, 0, 'c']]) === null, cost(t, 1, 0)]).toEqual([false, null]);
  });
  it('rule.4-4-8 (1399): Terrain Type does not prevent a Climb', () => {
    // A low wall of Impassable Terrain with handholds fills the row: a climber gets over it, and nobody gets over the plain one.
    const over = (ch: string): string[] => ['#####', `A.${ch}..`, '#####'], t = T(over('h'), { A: H(CLUB, [], { spd: 12 }) }).start('A');
    expect(cost(t, 3, 1)).not.toBeNull();
    expect(cost(T(over('#'), { A: H(CLUB, [], { spd: 12 }) }).start('A'), 3, 1)).toBeNull();
  });
});

describe('4.4.9 Jump (1401 to 1411)', () => {
  const lane = (r: string, a: Partial<Who> = {}, o: Partial<TableOpts> = {}, who: Record<string, Who> = {}): Table => T(['############', r, '############'], { A: H(CLUB, [], a), ...who }, o).start('A');
  it('rule.4-4-9 (1403): 2" for each 1", so that 2 squares cost 4" and 3 squares 6" (1411)', () => {
    expect([goNo(lane('Ao..', { spd: 4 }), [[2, 1, 'j']]), goNo(lane('Ao..', { spd: 3 }), [[2, 1, 'j']]) === null]).toEqual([null, false]);
    expect([goNo(lane('Aoo.', { spd: 6 }), [[3, 1, 'j']]), goNo(lane('Aoo.', { spd: 5 }), [[3, 1, 'j']]) === null]).toEqual([null, false]);
  });
  it('rule.4-4-9 (1411): a diagonal square costs 3"', () => {
    // Over (1,1) to (2,2) is 2 diagonal squares: 6".
    const u = (spd: number): Table => T(['Ai.', 'ioi', '.i.'], { A: H(CLUB, [], { spd }) }).start('A');
    expect([goNo(u(6), [[2, 2, 'j']]), goNo(u(5.5), [[2, 2, 'j']]) === null]).toEqual([null, false]);
  });
  it('rule.4-4-9 (1405): a DEX Check of 12 lands at the declared point, and the Move goes on with what is left', () => {
    // 4" for the Jump and 1" on foot: Speed 5".
    const t = lane('Ao...', { plain: [5, 1, 0, 0] }).dice([20, 11]);
    go(t, [[2, 1, 'j'], [3, 1, 'w']]);
    expect([t.left, xy(t, 'A'), has(t, 'A', 'prone'), t.u('A').hp, t.u('A').ap]).toEqual([0, [3, 1], false, 20, 2]);
  });
  it('rule.4-4-9 (1405): a failure ends at the last legal point before the gap, Prone', () => {
    // 10 + 1 = 11. The Jump begins 2" before the pit, so that the last legal point is (1,1). No fall, no HP lost.
    const t = lane('A.o.....', { spd: 6, plain: [5, 1, 0, 0] }).dice([20, 10]);
    go(t, [[3, 1, 'j']]);
    expect([xy(t, 'A'), t.u('A').z, has(t, 'A', 'prone'), t.u('A').hp, t.u('A').ap]).toEqual([[1, 1], 0, true, 20, 2]);
  });
  it('rule.4-4-9 (1405): a failure that ends lower than the start is also a fall from the starting elevation', () => {
    // From a ledge 3" up, across 1" of low ground and an obstacle. The last legal point is the low ground: a fall of 3", 2 HP.
    const t = put(T(['############', '3.i.....', '############', 'A'], { A: H(CLUB, [], { spd: 6 }) }), 'A', 0, 1).start('A').dice([20, 11]);
    go(t, [[3, 1, 'j']]);
    expect([xy(t, 'A'), t.u('A').z, t.u('A').hp, has(t, 'A', 'prone')]).toEqual([[1, 1], 0, 18, true]);
  });
  it('rule.4-4-9 (1407): a Jump gains at most 1" of elevation', () => {
    expect([goNo(lane('Ao1.', { spd: 9 }), [[2, 1, 'j']]), goNo(lane('Ao2.', { spd: 9 }), [[2, 1, 'j']]) === null]).toEqual([null, false]);
  });
  it('rule.4-4-9 (1409): crosses a hazard without entering it, and suffers it at the landing point', () => {
    const fire = { feature: { x: { hazard: { roll: '1d6', type: 'fire' } } as never } };
    const over = lane('Ax..', {}, fire).dice([20, 12]);
    go(over, [[2, 1, 'j']]);
    expect([over.left, xy(over, 'A'), over.u('A').hp]).toEqual([0, [2, 1], 20]);
    const into = lane('Aox.', {}, fire).dice([20, 12], [6, 4]);
    go(into, [[2, 1, 'j']]);
    expect([into.left, xy(into, 'A'), into.u('A').hp]).toEqual([0, [2, 1], 16]);
  });
  it('rule.4-4-9 (1409): crosses low obstacles, and never ends in an illegal position', () => {
    expect(goNo(lane('Ai..'), [[2, 1, 'j']])).toBeNull();
    expect([goNo(lane('Aoo.'), [[2, 1, 'j']]) === null, goNo(lane('Aoi.'), [[2, 1, 'j']]) === null, goNo(lane('AoG.', {}, {}, { G: gob() }), [[2, 1, 'j']]) === null]).toEqual([false, false, false]);
    // Blocking Terrain cannot be moved through (846), and only Impassable Terrain may be jumped (844).
    expect(goNo(lane('A#..'), [[2, 1, 'j']])).not.toBeNull();
  });
});

describe('4.4.10 Falling (1413 to 1423)', () => {
  /** G is pushed off the end of a raised row onto the ground. */
  const drop = (h: number, g: Partial<Who> = {}): Table => { const t = T(['########', `${h}${h}${h}.....`, '########', 'A..G'], { A: H(), G: skel(g) }); put(t, 'A', 1, 1); put(t, 'G', 2, 1); return t.start('A').act(ab('push1'), 'G'); };
  it('rule.4-4-10 (1419): 1 HP for every full 1" beyond the first, and then Prone', () => {
    for (const [h, hp] of [[2, 5], [3, 4], [4, 3]]) { const t = drop(h); expect([h, xy(t, 'G'), t.u('G').z, t.u('G').hp, has(t, 'G', 'prone')]).toEqual([h, [3, 1], 0, hp, true]); }
  });
  it('rule.4-4-10 (1419): a fall of 1" costs no HP, and still ends Prone', () => {
    const t = drop(1);
    expect([t.u('G').z, t.u('G').hp, has(t, 'G', 'prone')]).toEqual([0, 6, true]);
  });
  it('rule.4-4-10 (1421): AV does not reduce it, and it is no damage of any type', () => {
    const t = drop(4, { av: 9 });
    expect([t.u('G').hp, t.evs('damage').length]).toEqual([3, 0]);
  });
  it('rule.4-4-10 (1417): the first surface below is used, or else the nearest legal point no higher than the origin (R-336, owner)', () => {
    // K lies in the first square of the pit. The edge that G is on and the second square of the pit are equally near.
    const t = T(['########', '.AG.oo..', '########', 'K'], { A: H(), G: gob(), K: skel() });
    put(t, 'K', 4, 1).start('A'); t.stop = true; t.act(ab('push2'), 'G'); const l = t.s.ask!.options.filter((o) => /over the edge/.test(o.label)); expect(l.map((o) => o.sq).sort()).toEqual([t.sq(3, 1), t.sq(5, 1)].sort());
    t.answer(l.find((o) => o.sq === t.sq(5, 1))!.id);
    expect([xy(t, 'G'), t.u('G').z, t.u('G').hp]).toEqual([[5, 1], -4, 3]);
  });
  it('rule.4-4-10 (1417): among equally near points, the controller of the effect that caused the fall chooses', () => {
    // K lies in the square below the edge, and 3 other squares of the pit touch it on a side.
    const t = T(['####oo..', '.AG.oo..', '####oo..', 'K'], { A: H(), G: gob(), K: skel() });
    put(t, 'K', 4, 1).start('A');
    t.stop = true; t.act(ab('push3'), 'G');
    expect([t.s.ask?.point, t.s.ask?.side]).toEqual(['pick', 0]);
    // R-108 (owner): 1" is a choice too, which stops short of the edge.
    // And the edge itself is as near as the squares of the pit, and no higher than the origin (R-336, owner).
    expect(ways(t).filter(([x]) => x === x).sort()).toEqual([[3, 1], [3, 1], [4, 0], [4, 2], [5, 1]]);
    expect([t.s.ask!.options.length, t.s.ask!.options.at(-1)!.id]).toEqual([6, 'stay']);
    t.answer(t.s.ask!.options.find((x) => x.sq === t.sq(4, 2))!.id);
    expect([xy(t, 'G'), t.u('G').z, t.u('G').hp]).toEqual([[4, 2], -4, 3]);
  });
  it('rule.4-4-10 (1423): a fall is not movement and triggers no Reflex Attack', () => {
    const t = T(['########', '.AB.oo..', '...E....'], { A: H(), B: H(), E: E() }).say('reflex').start('A').act(ab('push2'), 'B');
    expect([t.u('B').z, offered(t, 'reflex'), t.u('E').ap]).toEqual([-4, false, 3]);
  });
});

describe('4.5 Reactions (1425 to 1453)', () => {
  /** E attacks A with a club. A answers with what `say` names. */
  const pair = (a: Who, say: string[], e: Who = E()): Table => T(['AE....'], { A: a, E: e }).say(...say).start('E');
  it('rule.4-5 (1427): a Reaction may be taken in the reacting combatant\'s own activation, and does not begin or end one', () => {
    // A shoots the adjacent E for 3. E makes a Reflex Attack, the lower of 3 and 2, and A Dodges it with 12, all within A's activation.
    const t = T(['AE....'], { A: H(SLING), E: E() }).say('reflex', 'react.dodge').start('A').dice([4, 3], [4, 3], [4, 2], [20, 12]).act('attack:0', 'E');
    expect([t.left, t.u('E').hp, t.u('A').hp, t.u('A').ap, t.u('E').ap]).toEqual([0, 17, 20, 1, 2]);
    expect([t.s.ask?.point, now(t), t.u('E').acted]).toEqual(['act', 0, false]);
    t.move(0, 1);
    expect(t.u('A').ap).toBe(0);
  });
  it('rule.4-5 (1429): a Reaction needs enough unspent AP', () => {
    const t = pair(H(CLUB, [], { ap: 0 }), ['react.dodge']).dice([4, 3]).act('attack:0', 'A');
    expect([t.u('A').hp, offered(t, 'react.dodge')]).toEqual([17, false]);
  });
  it('rule.4-5 (1435): Dodge is paid at once, also when the attack then misses', () => {
    // The only die shows 1: a Total Miss.
    const t = pair(H(), ['react.dodge']).dice([4, 1], [20, 15]).act('attack:0', 'A');
    expect([t.u('A').hp, t.u('A').ap]).toEqual([20, 2]);
  });
  it('rule.4-5 (1435): Block and Parry are paid at once too', () => {
    const buckler = [{ e: 'wpn.club', q: 1, slot: 'main' }, { e: 'shd.wooden-shield', q: 1, slot: 'off' }] as never;
    for (const [items, say] of [[buckler, 'react.block'], [one('wpn.mace'), 'react.parry']] as [typeof CLUB, string][]) {
      const t = pair(H(items, [], { plain: [1, 0, 0, 0] }), [say]).dice([4, 1], [4, 2], [6, 2]).act('attack:0', 'A');
      expect([say, t.u('A').ap, reacts(t, 'A').length]).toEqual([say, 2, 1]);
    }
  });
  it('rule.4-5 (1441): Conviction commits 1 AP before the dice, and spends it when a retained base die shows 1', () => {
    // The die shows 1 and is rolled again: 3. 6 HP - 3 = 3. 1 AP for the attack and 1 for the Reaction.
    const t = T(['AG....'], { A: H(CLUB, ['conv']), G: gob() }).say('conviction').start('A').dice([4, 1], [4, 3]).act('attack:0', 'G');
    expect([t.left, t.u('G').hp, t.u('A').ap, t.u('A').apHeld]).toEqual([0, 3, 1, 0]);
    expect(at(t, 'react')).toBeLessThan(at(t, 'damage.roll'));
  });
  it('rule.4-5 (1441): when no base die shows 1, the committed AP is released', () => {
    const t = T(['AG....'], { A: H(CLUB, ['conv']), G: gob() }).say('conviction').start('A').dice([4, 2]).act('attack:0', 'G');
    expect([t.left, t.u('G').hp, t.u('A').ap, t.u('A').apHeld, t.evs('react.release').length]).toEqual([0, 4, 2, 0, 1]);
  });
  it('rule.4-5 (1433): a released commitment does not use up a limited use, and a resolved one does', () => {
    // Once each round. The first attack rolls 2: nothing to reroll. The second has Disadvantage: 1 and 3, the 1 is kept, and rerolled as 2.
    // The third is Disadvantage again, and the Reaction is gone. 6 HP is too few for that: the target is the Ogre, 46 HP, AV 3, so only the dice count.
    const t = T(['AO....', '......'], { A: H(CLUB, ['once']), O: { m: 'mon.ogre' } }).say('conviction', 'conviction').start('A').dice([4, 2], [4, 1], [4, 3], [4, 2]).act('attack:0', 'O');
    expect([t.u('A').ap, t.u('A').apHeld]).toEqual([2, 0]);
    t.act('attack:0', 'O');
    expect([t.left, t.u('A').ap, t.evs('react.release').length]).toEqual([0, 0, 1]);
    // In the same round, with more AP, it is not offered again.
    const n = t.asked.length;
    t.set((s) => { s.units[t.id('A')].ap = 3; }).dice([4, 2], [4, 3]).act('attack:0', 'O');
    expect(t.asked.slice(n).some((q) => q.options.some((o) => o.id.includes('conviction')))).toBe(false);
  });
  it('rule.4-5 (1433): a delayed Reaction Power commits AP and NRG, and makes its Casting Check when its trigger occurs (1435)', () => {
    const who = (): Who => H(CLUB, [], { nrg: 2, rec: { items: CLUB, powers: [ECHO] } });
    // 3 damage, and only then the Check: 12 gives 4 Temporary HP, which come too late for this attack.
    const t = pair(who(), [ECHO]).dice([4, 3], [20, 12]).act('attack:0', 'A');
    expect([t.left, t.u('A').hp, t.u('A').thp, t.u('A').ap, t.u('A').nrg]).toEqual([0, 17, 4, 2, 1]);
    // A failed Check still spends the costs.
    const f = pair(who(), [ECHO]).dice([4, 3], [20, 11]).act('attack:0', 'A');
    expect([f.left, f.u('A').hp, f.u('A').thp, f.u('A').ap, f.u('A').nrg]).toEqual([0, 17, 0, 2, 1]);
    // A Total Miss: the trigger never occurs. Nothing is spent, and there is no Check.
    const m = pair(who(), [ECHO]).dice([4, 1]).act('attack:0', 'A');
    expect([m.left, m.u('A').hp, m.u('A').thp, m.u('A').ap, m.u('A').nrg, m.u('A').apHeld, m.u('A').nrgHeld]).toEqual([0, 20, 0, 3, 2, 0, 0]);
  });
  it('rule.4-5 (1441): it cannot wait for the dice, and it cannot be changed for another Reaction', () => {
    // Declined before the roll: the 1 stays a Total Miss and nothing is asked again.
    const t = T(['AG....'], { A: H(CLUB, ['conv', 'later']), G: gob() }).start('A').dice([4, 1]).act('attack:0', 'G');
    expect([t.left, t.u('G').hp, t.u('A').ap]).toEqual([0, 6, 2]);
    expect(t.asked.filter((q) => q.options.some((o) => o.id.includes('conviction'))).length).toBe(1);
  });
  it('rule.4-5 (1433): committed AP can still be lost, and then the Reaction does not come', () => {
    // A has 1 AP after the attack and commits it. E's Reaction takes 1 AP. The 1 on the die stays: a Total Miss, no reroll, and A is at 0 AP.
    const t = T(['AE....'], { A: H(CLUB, ['conv'], { ap: 2 }), E: E(CLUB, ['drain']) }).say('conviction', 'drain').start('A').dice([4, 1], [4, 3]).act('attack:0', 'E');
    expect([t.u('A').ap, t.u('A').apHeld, t.u('E').ap]).toEqual([0, 0, 2]);
    expect([t.left, t.u('E').hp]).toEqual([1, 20]);
  });
  it('rule.4-5 (1433): committed AP cannot be spent on another Reaction', () => {
    // A's last AP is committed to Conviction when E strikes back at once. A cannot Dodge that attack: 2 damage. Then A's own 3 lands.
    const t = T(['AE....'], { A: H(CLUB, ['conv'], { ap: 2 }), E: E(CLUB, ['counter']) }).say('conviction', 'counter', 'react.dodge').start('A').dice([4, 2], [4, 3]).act('attack:0', 'E');
    expect(at(t, 'held')).toBeGreaterThanOrEqual(0);
    expect([t.left, t.u('A').hp, t.u('E').hp, t.u('A').ap, reacts(t, 'A').length]).toEqual([0, 18, 17, 1, 1]);
  });
  it('rule.4-5 (1433): a Reaction to forced movement or Prone is committed before the damage dice, and stops only that one', () => {
    // 2621: "If responding to a damaging source, declare before its damage dice under 4.5. ... Effect: Ignore that forced movement or application of Prone."
    const bash = (rules: string[], ...d: [number, number][]): Table => T(['AE....'], { A: H(CLUB, rules), E: E(CLUB, ['bash']) }).say('firm').start('E').dice(...d).act('attack:0', 'A');
    // 3 damage, then a Push of 2" away from E, which is ignored, and then Prone, which is another application.
    const t = T(['.EA...'], { A: H(CLUB, ['firm']), E: E(CLUB, ['bash']) }).say('firm').start('E').dice([4, 3]).act('attack:0', 'A');
    expect([t.left, t.u('A').hp, xy(t, 'A'), has(t, 'A', 'prone'), t.u('A').ap, t.u('A').apHeld]).toEqual([0, 17, [2, 0], true, 2, 0]);
    expect(at(t, 'react')).toBeLessThan(at(t, 'damage.roll'));
    // Without it, A goes 2" and falls Prone.
    const u = T(['.EA...'], { A: H(), E: E(CLUB, ['bash']) }).start('E').dice([4, 3]).act('attack:0', 'A');
    expect([xy(u, 'A'), has(u, 'A', 'prone')]).toEqual([[4, 0], true]);
    // An attack that only makes A Prone.
    const p = T(['.EA...'], { A: H(CLUB, ['firm']), E: E(CLUB, ['topple']) }).say('firm').start('E').dice([4, 3]).act('attack:0', 'A');
    expect([p.left, p.u('A').hp, has(p, 'A', 'prone'), p.u('A').ap, p.u('A').apHeld]).toEqual([0, 17, false, 2, 0]);
    // A Total Miss moves nobody: "release the commitments without spending them".
    const m = bash(['firm'], [4, 1]);
    expect([m.left, m.u('A').hp, has(m, 'A', 'prone'), m.u('A').ap, m.u('A').apHeld, m.evs('react.release').length]).toEqual([0, 20, false, 3, 0, 1]);
  });
  /**
   * E attacks A, who commits `rx`. Then A's friend C strikes E, and F, beside A, answers that by striking A before the first attack is rolled. That
   * attack has its own window, in which `rx` is still committed to the first one. Every club rolls 2 or 3.
   */
  const inside = (a: Who, rx: string, ...d: [number, number][]): { t: Table; late: string[] } => {
    const t = T(['EAF...', 'C.....'], { A: a, C: H(CLUB, ['counter']), E: E(), F: E(CLUB, ['spite']) }).start('E').dice(...d);
    t.stop = true;
    t.act('attack:0', 'A');
    let late: string[] | null = null;
    const lined = [rx, 'counter', 'spite'];
    for (let i = 0; i < 20 && t.s.ask && t.s.ask.point !== 'act'; i++) {
      const q = t.s.ask, o = lined.length ? q.options.find((x) => x.id.includes(lined[0])) : undefined;
      if (o) { lined.shift(); t.answer(o.id); continue; }
      if (!lined.length && q.point === 'react' && q.options.some((x) => x.u === t.id('A'))) late ??= q.options.filter((x) => x.u === t.id('A')).map((x) => x.id);
      t.answer('no');
    }
    expect(lined).toEqual([]);
    return { t, late: late ?? [] };
  };
  it('rule.4-5 (1433): a limited use that is committed to one source cannot be committed to another', () => {
    // "Committed resources cannot be voluntarily spent or committed elsewhere". F's attack on A: 2. C's attack on E: 3. E's attack on A: 2, and now the oath gives 4.
    const { t, late } = inside(H(CLUB, ['oath']), 'oath', [4, 2], [4, 3], [4, 2]);
    expect(late.some((x) => x.includes('react.dodge'))).toBe(true);
    expect(late.filter((x) => x.includes('oath'))).toEqual([]);
    expect([t.left, t.u('A').hp, t.u('A').thp, t.u('A').ap, t.u('A').apHeld]).toEqual([0, 16, 4, 2, 0]);
  });
  it('rule.4-5 (1433): nor can the last copy of a scroll, or a second scroll in the same round (4473)', () => {
    // 4473: "A Hero may use no more than 1 scroll per round." A has 20 HP, less 2 and 2. A Hero without a class reads it with Disadvantage (4468): 12 heals 3.
    for (const items of [[{ e: 'wpn.club', q: 1 }, { e: S_WORD, q: 1 }], [{ e: 'wpn.club', q: 1 }, { e: S_WORD, q: 2 }]]) {
      const { t, late } = inside(H(items), S_WORD, [4, 2], [4, 3], [4, 2], [20, 12], [20, 13], [4, 3]);
      expect(late.filter((x) => x.includes('scr.'))).toEqual([]);
      expect([t.left, t.u('A').hp, t.u('A').ap, t.u('A').items.find((x) => x.e === S_WORD)?.q ?? 0]).toEqual([0, 19, 2, items[1].q - 1]);
    }
  });
  it('rule.4-5 (1433): a scroll whose trigger never comes is kept, and may still be read this round', () => {
    // A Total Miss does no damage. Then 2 damage, a Casting Check of 12, and 1d4 = 3, of which 2 are missing.
    const t = pair(H([{ e: 'wpn.club', q: 1 }, { e: S_WORD, q: 1 }]), [S_WORD, S_WORD]).dice([4, 1]).act('attack:0', 'A');
    expect([t.left, t.u('A').ap, t.u('A').apHeld, t.u('A').items.find((x) => x.e === S_WORD)?.q]).toEqual([0, 3, 0, 1]);
    t.dice([4, 2], [4, 3], [20, 12], [20, 13], [4, 3]).act('attack:0', 'A');
    expect([t.left, t.u('A').hp, t.u('A').ap, t.u('A').items.some((x) => x.e === S_WORD && x.q > 0)]).toEqual([0, 20, 2, false]);
  });
  it('rule.4-5 (1437): a granted attack has its own declaration window', () => {
    // E answers A's attack with one of its own, which A may Dodge: 12.
    const t = T(['AE....'], { A: H(), E: E(CLUB, ['later']) }).say('later', 'react.dodge').start('A').dice([4, 3], [4, 2], [20, 12]).act('attack:0', 'E');
    expect([t.left, t.u('E').hp, t.u('A').hp, t.u('A').ap]).toEqual([0, 17, 20, 1]);
  });
  it('rule.4-5 (1437): neither a Total Miss nor a Luck reroll opens a new window', () => {
    // E rolls 1, spends Luck, and rolls 3. A was asked once, before the first die.
    const t = T(['AE....'], { A: H(), E: E(CLUB, [], { luck: 1 }) }).say('luck').start('E').dice([4, 1], [4, 3]).act('attack:0', 'A');
    expect([t.left, t.u('A').hp, t.u('E').luck]).toEqual([0, 17, 0]);
    expect(t.asked.filter((q) => q.options.some((o) => o.id.includes('react.dodge'))).length).toBe(1);
  });
  it('rule.4-5 (1439): one Reaction to an ability with two damage effects covers both, from one pool', () => {
    // Reduce by 5: 3 is stopped and 2 are left of the pool. 4 - 2 = 2. 20 - 2 = 18. Both dice come after the only declaration.
    const t = T(['A..E..'], { A: H(CLUB, ['pool']), E: E() }).say('pool', 'pool').start('E').dice([8, 3], [8, 4]).act(ab('twin'), 'A');
    expect([t.left, t.u('A').hp, t.u('A').ap, reacts(t, 'A').length]).toEqual([0, 18, 2, 1]);
    expect(at(t, 'react')).toBeLessThan(at(t, 'damage.roll'));
    expect(t.asked.filter((q) => q.options.some((o) => o.id.includes('pool'))).length).toBe(1);
  });
  it('rule.4-5 (1443): Monsters and allied Summons take no Reactions', () => {
    const t = T(['GA....'], { A: H(), G: gob() }).say('reflex').start('A').move(5, 0);
    expect([offered(t, 'reflex'), t.u('A').hp]).toEqual([false, 20]);
    const s = T(['SE....'], { S: { m: 'mon.summon.dire-wolf', side: 0 }, E: E() }).say('reflex').start('E').move(5, 0);
    expect([offered(s, 'reflex'), s.u('E').hp]).toEqual([false, 20]);
  });
  it('rule.4-5 (1443): an allied Summon reacts when a rule grants it Reactions', () => {
    const t = T(['SE....'], { S: { m: 'mon.summon.dire-wolf', side: 0, rules: [`${F}alert`] }, E: E() }).say('reflex').start('E').free().move(5, 0);
    expect([offered(t, 'reflex', 'S'), reacts(t, 'S').length]).toEqual([true, 1]);
  });
  it('rule.4-5 (1443): Heroes and Hirelings react whenever a rule allows it', () => {
    const t = T(['BE....'], { B: { hire: 'hire.guard' }, E: E() }).say('reflex').start('E').free().move(5, 0);
    expect(reacts(t, 'B').length).toBe(1);
  });
  it('rule.4-5 (1445): more than one Reaction in a round, each to another source', () => {
    // Two attacks, two Dodges with 12: 3 - 2 = 1 AP, and no damage.
    const t = pair(H(), ['react.dodge', 'react.dodge']).dice([4, 3], [20, 12], [4, 3], [4, 3], [20, 12]).act('attack:0', 'A').act('attack:0', 'A');
    expect([t.left, t.u('A').hp, t.u('A').ap]).toEqual([0, 20, 1]);
  });
  it('rule.4-5 (1445): only one Reaction to the same action, those that grant an action included', () => {
    // After the Dodge, A is not asked for the Reaction that would strike back.
    const t = pair(H(CLUB, ['later']), ['react.dodge', 'later']).dice([4, 3], [20, 5]).act('attack:0', 'A');
    expect([t.u('A').ap, reacts(t, 'A').length, t.u('E').hp]).toEqual([2, 1, 20]);
    // The other way round, A strikes back, and there is no second question about that attack.
    const u = pair(H(CLUB, ['later']), ['later']).dice([4, 3], [4, 2]).act('attack:0', 'A');
    expect([u.left, u.u('A').ap, reacts(u, 'A').length, u.u('A').hp, u.u('E').hp]).toEqual([0, 2, 1, 17, 18]);
    expect(u.asked.filter((q) => q.u === u.id('A') && q.options.some((o) => o.id.includes('react.dodge'))).length).toBeLessThanOrEqual(1);
  });
  it('rule.4-5 (1447): the Cleric who Dodges an Ogre gets no other protection from that attack, and may react to another one', () => {
    // C pays 1 AP and rolls 5: the attack hits for 4 + 2 = 6. B could have reduced it, and is not asked. Against the second attack B may.
    const t = T(['.CO.A', '.B...'], { A: H(), B: H(CLUB, ['guard']), C: H(CLUB, [], { name: 'Cleric' }), O: { m: 'mon.ogre' } }).start('A').say('react.dodge').dice([12, 4], [20, 5]).act(ab('sic'), 'O', 'C');
    expect([t.left, t.u('C').hp, t.u('C').ap, reacts(t, 'C').length, reacts(t, 'B').length]).toEqual([0, 14, 2, 1, 0]);
    // The second attack: B reduces 6 by 1. 14 - 5 = 9.
    t.say('guard').dice([12, 4]).act(ab('sic'), 'O', 'C');
    expect([t.u('C').hp, t.u('B').ap, reacts(t, 'B').length]).toEqual([9, 2, 1]);
    t.say('react.dodge').dice([12, 4], [20, 12]).act(ab('sic'), 'O', 'C');
    expect([t.u('C').hp, t.u('C').ap]).toEqual([9, 1]);
  });
  it('rule.4-5 (1449): two allies cannot both protect the same combatant, and the second pays nothing', () => {
    // 3 - 1 = 2: 20 - 2 = 18.
    const t = T(['BAE...', '.D....'], { A: H(), B: H(CLUB, ['guard']), D: H(CLUB, ['guard']), E: E() }).say('guard', 'guard').start('E').dice([4, 3]).act('attack:0', 'A');
    expect([t.u('A').hp, t.u('B').ap + t.u('D').ap, t.evs('react').length]).toEqual([18, 5, 1]);
  });
  it('rule.4-5 (1449): a Reaction to the attacker\'s own roll does not count against the target\'s limit', () => {
    // E rolls 1 and Conviction makes it 3. A still Dodges: 12.
    const t = pair(H(), ['conviction', 'react.dodge'], E(CLUB, ['conv'])).dice([4, 1], [4, 3], [20, 12]).act('attack:0', 'A');
    expect([t.left, t.u('A').hp, t.u('A').ap, t.u('E').ap]).toEqual([0, 20, 2, 1]);
  });
  it('rule.4-5 (1451): another combatant may still react to the source, if they do not modify it', () => {
    // A Dodges with 12, and B strikes at E afterwards for 2.
    const t = T(['AE....', '.B....'], { A: H(), B: H(CLUB, ['later']), E: E() }).say('react.dodge', 'later').start('E').dice([4, 3], [20, 12], [4, 2]).act('attack:0', 'A');
    expect([t.left, t.u('A').hp, t.u('E').hp, t.u('A').ap, t.u('B').ap]).toEqual([0, 20, 18, 2, 2]);
  });
  it('rule.4-5 (1453): an effect that lasts from an earlier Reaction applies to later sources, and leaves the limit free', () => {
    // +2 AV until the end of the round. First attack: 3 - 2 = 1. Second: the lower of 3 and 3, - 2 = 1, with a Dodge that fails (5). 20 - 2 = 18.
    const t = pair(H(CLUB, ['aegis']), ['aegis', 'react.dodge']).dice([4, 3], [4, 3], [4, 3], [20, 5]).act('attack:0', 'A').act('attack:0', 'A');
    expect([t.left, t.u('A').hp, t.u('A').ap, reacts(t, 'A').length]).toEqual([0, 18, 1, 2]);
  });
  it('rule.4-5.declaration-timing (1431): every Reaction is declared before the first damage die', () => {
    const t = T(['AE....', '.B....'], { A: H(), B: H(CLUB, ['later']), E: E() }).say('react.dodge', 'later').start('E').dice([4, 3], [20, 12], [4, 2]).act('attack:0', 'A');
    const first = at(t, 'damage.roll'), declared = t.ev.flatMap((e, i) => (e.t === 'react' ? [i] : []));
    expect(declared.length).toBe(2);
    expect(Math.max(...declared)).toBeLessThan(first);
  });
  it('rule.4-5.declaration-timing (1431): redirection comes first, and then the final target is confirmed', () => {
    // B takes the attack. A is no longer a target and is not asked to Dodge. B has used their Reaction. B: 20 - 3 = 17.
    const t = T(['AE....', '.B....'], { A: H(), B: H(CLUB, ['swap']), E: E() }).say('swap', 'react.dodge').start('E').dice([4, 3]).act('attack:0', 'A');
    expect([t.left, t.u('A').hp, t.u('B').hp, t.u('A').ap, t.u('B').ap]).toEqual([0, 20, 17, 3, 2]);
    expect(offered(t, 'react.dodge')).toBe(false);
  });
  it('rule.4-5.declaration-timing (1431): a source without a declaration step pauses before its first damage die', () => {
    // A walks into a fire. The question comes while the die has not been rolled. 1d6 (4) - 2 = 2. 20 - 2 = 18.
    const t = T(['Ax....'], { A: H(CLUB, ['soak']) }, { feature: { x: { hazard: { roll: '1d6', type: 'fire' } } as never } }).start('A').dice([6, 4]);
    t.stop = true; t.move(1, 0);
    expect([t.left, t.s.ask?.options.some((o) => o.id.includes('soak'))]).toEqual([1, true]);
    t.answer(t.s.ask!.options.find((o) => o.id.includes('soak'))!.id);
    expect([t.left, t.u('A').hp]).toEqual([0, 18]);
  });
  it('rule.4-5.declaration-timing (1431): or before it applies fixed HP loss', () => {
    // An ability takes 3 HP without a roll. The Dodge is offered first, and with 12 it avoids the loss (1659).
    const t = T(['A..E..'], { A: H(), E: E() }).say('react.dodge').start('E').dice([20, 12]).act(ab('sap'), 'A');
    expect([t.left, t.u('A').hp, t.u('A').ap]).toEqual([0, 20, 2]);
  });
});

describe('4.6 Illegal Actions (1455 to 1467)', () => {
  it('rule.4-6 (1457): a target must be legal when the action is declared, and a refused action costs nothing', () => {
    const t = T(['A..G..'], { A: H(), G: gob() }).start('A');
    expect(t.no('attack:0', 'G')).not.toBeNull();
    expect(() => t.act('attack:0', 'G')).toThrow();
    expect([t.u('A').ap, t.u('G').hp]).toEqual([3, 6]);
  });
  /** A stands between E and F, and attacks E, who is warded. */
  const warded = (e: string[] = ['ward'], f: string[] = []): Table => T(['.EAF..', '......'], { A: H(), E: E(CLUB, e), F: E(CLUB, f) }).start('A');
  it('rule.4-6 (1457): a target rejected by a failed Check stays ineligible for that action, and another one must be chosen', () => {
    // "If a failed Check forces that action to choose another target, the rejected target remains ineligible for that action." SPI 11 fails, and 3 damage goes to F.
    const t = warded().dice([20, 11], [4, 3]);
    t.stop = true; t.act('attack:0', 'E');
    expect(t.s.ask?.point).toBe('units');
    expect(t.s.ask!.options.map((o) => o.u)).toEqual([t.id('F')]);
    t.stop = false; t.answer(String(t.id('F')));
    expect([t.left, t.u('E').hp, t.u('F').hp, t.u('A').ap]).toEqual([0, 20, 17, 2]);
    // The next attack is another action: E may be chosen again, and 12 passes.
    t.dice([20, 12], [4, 2], [4, 3]).act('attack:0', 'E');
    expect([t.left, t.u('E').hp]).toEqual([0, 18]);
  });
  it('rule.4-6 (1457): without another legal target the attack is lost, and its AP stays spent', () => {
    // 6000: "If no other legal target exists, the attack is lost and its costs are not refunded."
    const t = T(['.EA..F'], { A: H(), E: E(CLUB, ['ward']), F: E() }).start('A').dice([20, 11]).act('attack:0', 'E');
    expect([t.left, t.u('E').hp, t.u('F').hp, t.u('A').ap, t.evs('damage.roll').length]).toEqual([0, 20, 20, 2, 0]);
  });
  it('rule.4-6 (1457): a Sweep that also hits others goes on without the rejected target', () => {
    // R-200: one Check for the attack, and on a failure only the warded combatant is removed. A flail with Sweep and STR 3 has Disadvantage: 5 and 2, 2 + 3 = 5 for F.
    const t = T(['.EAF..', '......'], { A: H(one('wpn.flail'), [], { plain: [3, 0, 0, 0] }), E: E(CLUB, ['ward']), F: E() }).start('A').dice([20, 11], [8, 5], [8, 2]).act('attack:0', { opts: ['sweep'] });
    expect([t.left, t.u('E').hp, t.u('F').hp, t.u('A').ap]).toEqual([0, 20, 15, 2]);
  });
  it('rule.4-6 (1457): the new target is guarded by its own ward', () => {
    // 6000: "whenever an enemy declares an attack against the warded ally". 11 for E, and then 12 for F: 3 damage.
    const t = warded(['ward'], ['ward']).dice([20, 11], [20, 12], [4, 3]).act('attack:0', 'E');
    expect([t.left, t.u('E').hp, t.u('F').hp, t.u('A').ap]).toEqual([0, 20, 17, 2]);
    // 11 for both: E is not eligible again, and nobody else is there.
    const u = warded(['ward'], ['ward']).dice([20, 11], [20, 11]).act('attack:0', 'E');
    expect([u.left, u.u('E').hp, u.u('F').hp, u.u('A').ap]).toEqual([0, 20, 20, 2]);
  });
  it('rule.4-6 (1457): it is still the same attack, for whoever has answered it already', () => {
    // F's rule asks for 1 HP for each attack of an enemy: once.
    const t = warded(['ward'], ['toll']).dice([20, 11], [4, 3]).act('attack:0', 'E');
    expect([t.left, t.u('A').hp, t.u('F').hp]).toEqual([0, 19, 17]);
  });
  it('rule.4-6 (1457): the rejected combatant cannot step back in with a Reaction', () => {
    const t = warded(['ward', 'swap']).say('swap').dice([20, 11], [4, 3]).act('attack:0', 'E');
    expect([t.left, offered(t, 'swap'), t.u('E').hp, t.u('F').hp]).toEqual([0, false, 20, 17]);
  });
  it('rule.4-6 (1463): an action whose target is no longer legal when it resolves has no effect, and its AP stays spent', () => {
    // E leaves with a Reaction to the attack. No damage die is rolled.
    const t = T(['AE....'], { A: H(), E: E(CLUB, ['vanish']) }).start('A').dice();
    t.stop = true; t.act('attack:0', 'E');
    hop(t, 'vanish', 5, 0);
    expect(xy(t, 'E')).toEqual([5, 0]);
    expect([t.u('E').hp, t.u('A').ap, t.evs('damage.roll').length]).toEqual([20, 2, 0]);
  });
  it('rule.4-6 (1459): distance, LOS, and the kind of target decide what is legal, and no LOS is asked where the rule asks none', () => {
    const t = T(['A..#.G', '......', 'B.....'], { A: H(), B: H(), G: gob() }).start('A');
    // `spark` needs LOS and an enemy. `blind` needs an enemy within 12" and no LOS.
    expect([refused(t, ab('spark'), 'G'), refused(t, ab('spark'), 'B'), refused(t, ab('blind'), 'G'), refused(t, ab('blind'), 'B')]).toEqual([true, true, false, true]);
    const far = T(['A............G.'], { A: H(), G: gob() }).start('A');
    expect([far.u('G').sq, refused(far, ab('blind'), 'G')]).toEqual([13, true]);
  });
  it('rule.4-6 (1461): a Climb or a Jump without a legal destination cannot be attempted, and no Check is made', () => {
    // The top of the ledge is held by somebody else, and the far side of the pit is a wall.
    const t = put(ledge(T(['A.....', 'o.....', '#..B..'], { A: H(CLUB, [], { spd: 9 }), B: H() }), 2, [1, 0]), 'B', 1, 0).start('A').dice();
    for (const p of [[[1, 0, 'c']], [[0, 2, 'j']]] as Steps[]) { expect(goNo(t, p)).not.toBeNull(); expect(() => go(t, p)).toThrow(); }
    expect([t.u('A').ap, xy(t, 'A'), t.evs('check').length]).toEqual([3, [0, 0], 0]);
  });
  it('rule.4-6 (1465): a Move that a Reaction interrupts ends where the Reaction was triggered, and its AP is not returned', () => {
    // A is Immobilized before leaving E's melee distance: still at (1,0).
    const t = T(['EA....'], { A: H(), E: E(CLUB, ['net']) }).say('net').start('A').move(5, 0);
    expect([xy(t, 'A'), has(t, 'A', 'immobilized'), t.u('A').ap]).toEqual([[1, 0], true, 2]);
  });
  it('rule.4-6 (1465): a Move whose path a Reaction has closed ends where the mover is', () => {
    // In a passage 1 square wide, E goes from behind A to the square 3" ahead when A is about to leave. The rest of the path runs through an enemy.
    const t = T(['#########', 'EA.......', '#########'], { A: H(), E: E(CLUB, ['bar']) }).start('A');
    t.stop = true;
    go(t, [[2, 1, 'w'], [3, 1, 'w'], [4, 1, 'w'], [5, 1, 'w']]);
    hop(t, 'bar', 4, 1);
    expect([xy(t, 'E'), xy(t, 'A'), t.u('A').ap, t.s.ask?.point, now(t)]).toEqual([[4, 1], [1, 1], 2, 'act', 0]);
  });
});
