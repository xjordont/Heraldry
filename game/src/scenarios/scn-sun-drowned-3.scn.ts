// The Cursed Colossus of the Waste (14079) and The Cinder Lord's Obsidian Prison (14156), with their Monsters. Every number is a line of the manuscript.
import { C } from '../engine/content.ts';
import { take, type G } from '../engine/core.ts';
import type { ECtx } from '../engine/expr.ts';
import { endSrc, openSrc, type CheckResult, type Ctx } from '../engine/flow.ts';
import { cellsOf, level, nearestPlaces, terrKeyOf } from '../engine/geom.ts';
import { mult } from '../engine/hp.ts';
import { leavers, moveNo, moverOf, settle, unsupported } from '../engine/move.ts';
import { make, removeObj } from '../engine/object.ts';
import { calm, flag, mods, moved, named, touch } from '../engine/query.ts';
import { lasting } from '../engine/setup.ts';
import { G2, objCells, occ, on, surface } from '../engine/space.ts';
import { TAG, type Frame, type Obj, type Op, type RuleSpec, type Side, type Sq, type State, type Uid, type Unit } from '../engine/types.ts';
import { placeAt } from '../engine/place.ts';
import { setHostile } from './arrivals.ts';
import type { J } from './judge.ts';
import type { Goal, ScenarioFile } from './types.ts';

const C5 = 'scn.sun-drowned-5', C6 = 'scn.sun-drowned-6', FX = 'fx.scn-sun-drowned-3';
const COL = 'mon.cursed-colossus', LORD = 'mon.bound-cinder-lord', VOLLEY = `${LORD}.cinder-volley`;

/* ------------------------------------------------------------------ shared */

const terrain = (s: State): void => { s.terrKey = terrKeyOf(s); moved(s); touch(s); };
const overlaps = (s: State, u: Unit, cells: readonly Sq[]): boolean => cellsOf(s.map.w, u.sq, u.sz).some((q) => cells.includes(q));
/** A combatant: not an inert body, and on the board. */
const real = (u: Unit): boolean => on(u) && !u.still && u.kind !== 'thing';
/** The nearest legal ground-level space outside these squares, where they are put, and from where they fall (14126). */
function drop(g: G, u: Unit, out: readonly Sq[], z: number): void {
  const s = g.s, G = G2(s), w = s.map.w;
  const l = nearestPlaces(G, occ(s), u.sz, { sq: u.sq, sz: u.sz }, { u: u.id, ok: (q) => cellsOf(w, q, u.sz).every((c) => !out.includes(c) && G.elev[c] === 0) });
  if (!l.length) return;
  settle(g, u, l, { k: 'drop', z });
}

/* ------------------------------------------------------------- the Colossus */

const colossus = (s: State): Unit | undefined => s.units.find((u) => u.kind === 'monster' && u.key === COL);
const thingOf = (s: State, key: string): Obj | undefined => s.objs.find((o) => o.key === key && !o.gone);
const bodyIs = (s: State, u: Uid, key: string): boolean => u >= 0 && s.units[u].kind === 'thing' && s.objs[Number(s.units[u].x?.obj ?? -1)]?.key === key;
/** The statue's squares, as the map drew them. */
const statueCells = (s: State): Sq[] => s.map.features.filter((f) => f.sem?.includes('colossus')).flatMap((f) => f.cells);
/** Is the Colossus down, so that it can be climbed (14126)? */
const down = (u: Unit): boolean => u.hp > 0 && u.cond.some((c) => c.c === 'prone' || c.c === 'immobilized' || c.c === 'stunned');
const gone = (u: Unit | undefined): boolean => !u || !on(u) || u.hp <= 0;

/** The Heartstone while it is still inside, and the Glowing Rune, go where the Colossus goes. */
function follow(s: State, u: Unit): void {
  const w = s.map.w, x = u.sq % w, y = (u.sq / w) | 0, heart = thingOf(s, 'heart'), rune = thingOf(s, 'rune');
  if (heart && heart.held < 0 && !s.scen.heart) { heart.sq = (y + 1) * w + x + 1; delete heart.cells; }
  // The back: the middle of the edge of its space on the side where the marker was on the statue, whichever way the board is turned.
  const [dx, dy] = (s.scen.back as [number, number] | undefined) ?? [0, -1];
  if (rune) rune.sq = (y + 1 + dy) * w + x + 1 + dx;
  touch(s);
}

/** Has climbed onto the Colossus, and stands on its body (op `mount`). */
const aloft = (s: State, u: Unit): boolean => (u.x?.on as { u: Uid } | undefined)?.u === colossus(s)?.id;
/** 14101, 14126: how high they climb: 2", where the chest cavity at 3" is adjacent. */
const UP = 2;
/** The enemies whose melee distance the Climb leaves, but not the Colossus itself, to which they stay adjacent. */
const provokes = (s: State, u: Unit, c: Unit): Uid[] => (u.acting && !flag(s, 'noProvoke', u.id) ? leavers(s, u, c.sq, c.z + UP).filter((i) => i !== c.id) : []);

/** 14297: the Cinder Walls whose squares a combatant stands in, or whose squares the Jump of this step passed over (1457: a Jump enters none of them). */
const walls = (s: State): { id: number; cells: Sq[] }[] => s.zones.filter((z) => z.r.startsWith(`${LORD}.cinder-wall`) || C.rules.get(z.r)?.name === 'Cinder Wall');
function crossed(s: State, u: Unit, trail: unknown): number[] {
  const w = s.map.w, [a, b] = (Array.isArray(trail) ? trail : []) as [Sq, Sq];
  if (a === undefined || b === undefined) return [];
  const ax = a % w, ay = (a / w) | 0, dx = (b % w) - ax, dy = ((b / w) | 0) - ay, n = Math.max(Math.abs(dx), Math.abs(dy)) * 4, over = new Set<Sq>();
  for (let i = 1; i < n; i++) { const q = Math.round(ay + (dy * i) / n) * w + Math.round(ax + (dx * i) / n); if (q !== a && q !== b) for (const c of cellsOf(w, q, u.sz)) over.add(c); }
  for (const c of [...cellsOf(w, a, u.sz), ...cellsOf(w, b, u.sz)]) over.delete(c);
  return walls(s).filter((z) => z.cells.some((c) => over.has(c))).map((z) => z.id);
}
const inWalls = (s: State, u: Unit): number[] => { const mine = cellsOf(s.map.w, u.sq, u.sz); return walls(s).filter((z) => z.cells.some((c) => mine.includes(c))).map((z) => z.id); };
/** Has the wall burnt them this round? */
const burnt = (s: State, u: Unit, z: number): boolean => (u.x?.cinder as Record<string, number> | undefined)?.[z] === s.round;

const s1 = (s: State, by: Uid, u: Uid): void => { const k = `${by}>${u}`; if (s.damage[k]) s.damage[k]--; };

/** 14126, 14128: once it is up again, or before it is removed, whoever is on it is put on the ground, and falls. */
const OFF: Op = { op: 'mount', who: "any(self, 1, fn('sd3Aloft', it))", off: true, if: "!fn('sd3Down')" };
const animate: Op[] = [
  { op: 'custom', fn: 'sd3Wakes' },
  // 14124: permanently Cursed.
  { op: 'cond', to: '$col', c: 'cursed', until: 'adventure', if: "n('woke')" },
];

/* ---------------------------------------------------------- the Cinder Lord */

const lord = (s: State): Unit | undefined => s.units.find((u) => u.kind === 'monster' && u.key === LORD);
/** The Glyphic Stones alone: a Cairn or a Monolith of a Secondary Objective is a stone too, but none that was "placed after scaling" (14177). */
const stones = (s: State): Obj[] => s.objs.filter((o) => o.kind === 'stone' && !o.x?.sec);
const roleOf = (s: State, side: number): string => String((s.scen.roles as string[] | undefined)?.[side] ?? '');
/** The party that frees: solo and cooperative play has the Liberators alone. */
const liberators = (s: State): Side => (roleOf(s, 1) === 'Liberators' ? 1 : 0);

/* ---------------------------------------------------------------- the judge */

const boonTo = (j: J): Side | -1 => (j.n('boon') ? ((j.n('boon') - 1) as Side) : -1);
/** 14234: at the end of Round 4 or later, every intact Stone is Reinforced, and a majority of those placed stand. */
const held = (j: J): boolean => {
  const all = stones(j.s), up = all.filter((o) => !o.gone);
  return j.roundOver && j.round >= 4 && up.length * 2 > all.length && up.every((o) => o.x?.reinforced);
};
const jailers = (j: J): Side | -1 => (j.pve ? -1 : (j.of('Jailers')[0] ?? -1));
const shattered = (j: J): number => stones(j.s).filter((o) => o.gone).length;
const need = (j: J): number => Math.floor(stones(j.s).length / 2) + 1;

const chestUse = (j: J): Goal[] => j.objs('chest').filter((o) => !o.gone).map((o) => ({ k: 'use' as const, obj: o.id, worth: j.coin / 2 }));

const SPECS: Record<string, RuleSpec> = {
  /* ---------------------------------------------------------- scenario 5 */
  // 14101: the heights are those of the map's terrain.
  [`${C5}.colossus-elevation`]: { name: 'Colossus Elevation' },
  [`${C5}.scenario-minions`]: { name: 'Scenario Minions' },
  [`${C5}.retrieving-the-heartstone`]: {
    name: 'Retrieving the Heartstone',
    acts: [{ id: 'take', name: 'Take the Heartstone', cost: { ap: 2 }, interact: true, harmful: false, if: "self.hero && self.contests && !scen('heart') && fn('sd3Reach')", needs: [["fn('sd3Reach')", "The Colossus is awake. Its chest can be reached only while it is Prone, Immobilized, or Stunned."]], do: [
      { op: 'object', how: 'take', of: 'obj', to: 'self' },
      // From now on the normal carried-objective rules.
      { op: 'object', how: 'set', of: 'obj:heart', carry: true },
      { op: 'custom', fn: 'sd3Taken' },
      ...animate,
    ] }],
  },
  [`${C5}.curse-of-binding`]: {
    name: 'Curse of Binding',
    on: [{ at: 'monsterPhaseStart', if: "scen('heart') && !fn('sd3Escaped')", do: [
      { op: 'pickUnits', from: { t: 'unit', who: 'any', if: 'tgt.hero' }, as: 'cursed', title: 'Curse of Binding', random: true },
      { op: 'arrive', units: [{ m: 'mon.skeleton-warrior', n: '1d2' }], at: '$cursed', within: 3, cap: 6, total: 8, key: 'binding', name: 'Skeletons of the Curse', hostile: 'all' },
    ] }],
  },
  // A blow that brings the statue to 0 HP takes it away before anything hears of the damage.
  [`${FX}.statue`]: { name: 'Cursed Colossus', on: (['damaged', 'destroyed'] as const).map((at) => ({ at, ...(at === 'damaged' ? { who: 'any' as const } : {}), do: [
    { op: 'custom' as const, fn: 'sd3Struck' },
    { op: 'if' as const, if: "n('rouse')", then: [...animate, { op: 'if' as const, if: "n('blow')", then: [{ op: 'custom' as const, fn: 'sd3Finish' }] }] },
  ] })) },
  // What holds for the Colossus however it is moved or brought down.
  [`${FX}.colossus`]: {
    name: 'The Cursed Colossus',
    on: [
      { at: 'battleStart', do: [{ op: 'grant', to: 'heroes()', rule: `${COL}.glowing-rune-weakness`, until: 'adventure' }] },
      ...(['condGained', 'condEnded', 'actStart', 'moveStep', 'moveEnd', 'forcedEnd', 'teleported', 'fell'] as const).map((at) => ({ at, who: 'any' as const, if: `self.key == '${COL}'`, do: [{ op: 'custom' as const, fn: 'sd3Follow' }, OFF] })),
      // 4.4.6: whoever is pushed off its body has no surface under them, and falls from there.
      { at: 'forcedEnd', who: 'any', if: "fn('sd3Airborne', self)", do: [{ op: 'custom', fn: 'sd3Land' }] },
      { at: 'zeroAfter', who: 'any', if: `self.key == '${COL}'`, do: [{ op: 'custom', fn: 'sd3Spills' }, OFF] },
    ],
  },
  [`${COL}.awaken-protocol`]: { name: 'Awaken Protocol', acts: [
    // 1303, 1393: a Climb is part of a Move, costs 2" for each 1", and asks for a STR Check. 1395: a failure leaves them Prone where they are.
    { id: 'climb', name: 'Climb onto the Colossus', for: 'other', cost: { ap: 1 }, harmful: false, if: "self.hero && fn('sd3Down') && fn('sd3Climber', self)", do: [
      { op: 'custom', fn: 'sd3Climb' },
      { op: 'mount', who: 'self', on: 'tgt', h: UP, if: "n('climbed') && fn('sd3Down')" },
      { op: 'cond', to: 'self', c: 'prone', if: "n('slipped')" },
    ] },
    { id: 'take', name: 'Take the Heartstone', for: 'other', cost: { ap: 2 }, interact: true, harmful: false, if: "self.contests && !scen('heart') && fn('sd3Aloft', self) && fn('sd3Down')", do: [
      { op: 'object', how: 'take', of: 'obj:heart', to: 'self' },
      { op: 'object', how: 'set', of: 'obj:heart', carry: true },
      { op: 'custom', fn: 'sd3Taken' },
    ] },
  ] },
  // 14125.
  // 14229 (D-985): within 1" of the marker, or standing on the Colossus. A Hero who is only higher does not count.
  [`${COL}.glowing-rune-weakness`]: { name: 'Glowing Rune Weakness', mods: [{ q: 'ignoreAv', if: "atk.attack && self.hero && fn('sd3Col', tgt) && (dist(self, at('obj:rune')) <= 1 || fn('sd3Aloft', self) || fn('sd3Atop', self))" }] },
  // 14124. Cursed keeps them from regaining HP; whatever ends it, it is back.
  [`${COL}.cursed`]: { name: 'Cursed', on: [{ at: 'condEnded', if: "cname == 'cursed' && self.hp > 0", do: [{ op: 'cond', to: 'self', c: 'cursed', until: 'adventure' }] }] },
  [`${COL}.target-priority`]: { mods: [{ q: 'priority', v: 1, if: "tgt.bears('heart')" }] },
  // 14115.
  [`${COL}.falling-rubble`]: { acts: [{ id: 'step', cost: {}, if: '!self.engaged', target: [{ t: 'unit', who: 'enemy', range: 8, if: 'tgt == self.primary && dist(self, tgt) > 2' }], do: [
    { op: 'area', at: 'tgt', shape: { aura: 2 }, hits: 'any' },
    { op: 'damage', to: 'area', roll: '1d8', type: 'blunt' },
    { op: 'cond', to: 'area', c: 'prone' },
  ] }] },

  /* ---------------------------------------------------------- scenario 6 */
  [`${C6}.glyphic-stones`]: { name: 'Glyphic Stones' },
  [`${C6}.shatter`]: {
    name: 'Glyphic Stone',
    on: [{ at: 'destroyed', do: [
      { op: 'custom', fn: 'sd3Shattered' },
      { op: 'arrive', if: "n('free')", units: [{ m: LORD }], at: '$mid', awake: true, key: 'lord', name: 'Bound Cinder Lord', cv: true, total: 1, as: 'lord' },
      { op: 'grant', if: "n('free')", to: '$lord', rule: `${FX}.newly-freed`, until: 'nextRoundEnd' },
      { op: 'if', if: "n('free')", then: [{ op: 'custom', fn: 'sd3Unbound' }] },
    ] }],
  },
  [`${FX}.newly-freed`]: { name: 'Newly Freed', mods: [{ q: 'noAttack' }] },
  [`${C6}.reinforce`]: {
    name: 'Reinforce',
    acts: [{ id: 'reinforce', name: 'Reinforce the Glyphic Stone', cost: { ap: 2 }, interact: true, harmful: false, if: "self.hero && self.contests && fn('sd3Jailer', self) && !o('reinforced')", needs: [["fn('sd3Jailer', self)", "Only the Jailers do this."], ["!o('reinforced')", "This Stone is Reinforced already."]], do: [
      { op: 'check', who: 'self', ab: 'SPI', pass: [{ op: 'custom', fn: 'sd3Reinforce', a: { n: 5 } }] },
    ] }],
  },
  [`${C6}.maintain-a-reinforced-stone`]: {
    name: 'Maintain a Reinforced Stone',
    acts: [{ id: 'maintain', name: 'Maintain the Reinforced Stone', cost: { ap: 1 }, interact: true, harmful: false, if: "self.hero && self.contests && fn('sd3Jailer', self) && o('reinforced') && o('hp') < o('maxHp')", needs: [["fn('sd3Jailer', self)", "Only the Jailers do this."], ["o('reinforced')", "This Stone is not Reinforced yet."], ["o('hp') < o('maxHp')", "This Stone is not damaged."]], do: [{ op: 'custom', fn: 'sd3Restore', a: { n: 3 } }] }],
  },
  [`${C6}.cinder-lords-release`]: {
    name: "Cinder Lord's Release",
    on: [
      // D-992: a real attack, and not a Power or an ability that only damages them.
      { at: 'attackDeclared', who: 'any', if: `self.key != '${LORD}' && in(atk.tg, fn('sd3Lord'))`, do: [{ op: 'custom', fn: 'sd3Attacked' }] },
      // 14238: their CV is for a Cinder Lord who has become hostile.
      { at: 'actStart', who: 'any', if: `self.key == '${LORD}'`, do: [{ op: 'custom', fn: 'sd3Boon' }, { op: 'cv', to: 'self', v: 0, if: "n('calm')" }, { op: 'endAct', who: 'self', if: "n('calm')" }] },
      ...(['actEnd', 'monsterPhaseStart'] as const).map((at) => ({ at, ...(at === 'actEnd' ? { who: 'any' as const } : {}), if: "scen('stirred') && !scen('forfeit') && !scen('boon')", do: [{ op: 'custom' as const, fn: 'sd3Spare' }] })),
    ],
  },
  // 14228: "any one d20 roll" is an Injuries Roll too. That part, and `sd2First`, stand in scn-sun-drowned-1, whose token says the same.
  [`${FX}.boon`]: { name: "Cinder Lord's Boon", mods: [{ q: 'checkNat', v: 20, may: "Spend the Cinder Lord's Boon", once: 'adventure' }], on: [{ at: 'zeroAfter', do: [{ op: 'custom', fn: 'sd2First' }] }] },
  // 14230.
  [`${C6}.dais-energy`]: {
    name: 'Dais Energy',
    on: [{ at: 'actEnd', who: 'any', if: "self.hero && fn('sd3Dais', self) && !fn('sd3Fireproof', self)", do: [{ op: 'damage', to: 'self', roll: '1d4', type: 'fire', noDodge: true }] }],
  },
  [`${LORD}.wish`]: { name: 'Wish' },
  [`${LORD}.multi-attack`]: {},
  // 14203.
  [`${LORD}.cinder-haste`]: { name: 'Cinder Haste', on: [{ at: 'actStart', do: [{ op: 'if', if: `self.hp * 2 <= self.maxHp && !has(self, '${FX}.haste')`, then: [
    { op: 'grant', to: 'self', rule: `${FX}.haste`, until: 'nextActEnd' },
    { op: 'grant', to: 'self', rule: `${FX}.hasted-now`, until: 'curActEnd' },
  ] }] }] },
  [`${FX}.haste`]: { name: 'Hasted Cinders', mods: [{ q: 'baseDice', v: 1, once: 'next' }] },
  [`${FX}.hasted-now`]: { name: 'Haste Kindles' },
  // 14193.
  [`${LORD}.cinder-wall`]: { acts: [{ id: 'step', cost: {}, if: "count('enemies', self, 8) >= 2", target: [{ t: 'area', shape: { line: [6, 1] }, range: 8, hits: 'enemy' }], do: [
    { op: 'zone', at: 'area', name: 'Cinder Wall', until: 'roundEnd', rule: { name: 'Cinder Wall', on: [
      // D-989: Impassable Terrain (`sd3Line`), so a Jump or a flying Move may cross it, and burns as it does. A Jump enters none of its squares,
      // so `${FX}.cinder-leap` hears it. 14297: the first entry or crossing of each wall in a round, whichever comes first.
      { at: 'enters', who: 'any', if: "fn('sd3Fresh', self)", do: [{ op: 'custom', fn: 'sd3Burnt' }, { op: 'damage', to: 'self', roll: '1d8', type: 'fire', noDodge: true }] },
      ...(['leaves', 'actEnd'] as const).map((at) => ({ at, who: 'any' as const, do: [{ op: 'custom' as const, fn: 'sd3Line' }] })),
    ] } },
    { op: 'custom', fn: 'sd3Line' },
  ] }] },
  // 14297: a Jump over the line crosses it (1457), and burns like an entry.
  [`${FX}.cinder-leap`]: { name: 'Cinder Wall', on: [{ at: 'moveStep', who: 'any', if: "e('jump') > 0 && fn('sd3Leapt', self)", do: [{ op: 'custom', fn: 'sd3Burnt', a: { leap: 1 } }, { op: 'damage', to: 'self', roll: '1d8', type: 'fire', noDodge: true }] }] },
  // 14194.
  [VOLLEY]: { acts: [{ id: 'step', cost: {}, if: `!self.engaged && !has(self, '${FX}.hasted-now')`, target: [{ t: 'unit', who: 'enemy', range: 10 }], do: [{ op: 'strike', nat: VOLLEY, n: 3, pick: 'near' }] }] },

  /* -------------------------------------------------------- Flame Mephit */
  [`mon.flame-mephit.death-burst`]: { name: 'Death Burst', on: [{ at: 'zeroAfter', do: [{ op: 'damage', to: 'others(self, 1)', roll: '1d4', type: 'fire', sep: false }] }] },
};

export default {
  batch: 'scn-sun-drowned-3',
  source: '14079-14241',
  scenarios: [{
    id: C5,
    rounds: 8,
    rules: [`${C5}.curse-of-binding`, `${FX}.colossus`],
    // 14137: opposite battlefield edges, within 6" of their edge.
    deploy: { zones: ['A', 'B'], word: 'edge' },
    // 14147: the Hero who carries the Heartstone. 14095: in solo and cooperative play, any Hero, by any edge.
    exits: (s) => s.map.zones.x /* 11023, X1: whoever leaves by the way of the carriers may do so empty-handed */,
    // 14103.
    objects: () => [
      { at: 'hs', key: 'heart', kind: 'objective', name: 'Heartstone of the Colossus', carry: `${C5}.retrieving-the-heartstone#act.take`, cv: '10 * coin', primary: true, x: { pass: true } },
      { at: 'run', key: 'rune', kind: 'marker', name: 'Glowing Rune', x: { pass: true } },
      ...['c1', 'c2'].map((at) => ({ at, kind: 'chest', name: 'Treasure Chest', rolls: { mode: 'dis' as const } })),
    ],
    groups: (a) => [{ name: 'Cursed Colossus', units: [{ m: COL, at: a.mark('hs'), key: 'colossus' }] }],
    random: [{ at: 'g1' }, { at: 'g2' }],
    minionSwarm: true,
    clock: 'clock.swarm',
    lays: (s) => [...statueCells(s), ...s.map.features.filter((f) => f.sem?.includes('chest-cavity')).flatMap((f) => f.cells)],
    // 14126: inert, it is the statue: a body on every square of it, with its AV, and one store of HP.
    ready: (a) => {
      const s = a.s, u = colossus(s)!, w = s.map.w, cs = statueCells(s);
      const xs = cs.map((q) => q % w), ys = cs.map((q) => (q / w) | 0), mid = (l: number[]): number => Math.floor((Math.min(...l) + Math.max(...l)) / 2);
      // 14128: where its space of 3 squares a side will be, centred on the statue.
      s.scen.colSq = (mid(ys) - 1) * w + mid(xs) - 1;
      // Which way its back faces: the back is the one row behind the chest cavity.
      const row = (sem: string): Sq[] => s.map.features.filter((f) => f.sem?.includes(sem)).flatMap((f) => f.cells), chest = row('chest-cavity'), back = s.map.features.filter((f) => f.id === 'colb').flatMap((f) => f.cells);
      const sum = (l: Sq[], f: (q: Sq) => number): number => l.reduce((n, q) => n + f(q), 0), way = (f: (q: Sq) => number): number => sum(back, f) * chest.length - sum(chest, f) * back.length;
      const ax = way((q) => q % w), ay = way((q) => (q / w) | 0);
      s.scen.back = Math.abs(ax) > Math.abs(ay) ? [Math.sign(ax), 0] : [0, Math.sign(ay) || -1];
      u.sq = s.scen.colSq as number; u.z = 0; u.still = 1; u.x = { ...u.x, inert: 1 };
      const heart = thingOf(s, 'heart')!;
      heart.cells = s.map.features.filter((f) => f.sem?.includes('chest-cavity')).flatMap((f) => f.cells);
      make(a.g, { kind: 'statue', name: 'Cursed Colossus', key: 'statue', sq: cs[0], cells: cs }, { hp: u.hpMax, av: u.av, rule: `${FX}.statue`, pass: true }, { s, self: -1, tgt: -1, by: -1, own: -1, it: -1, src: null, names: {}, v: {}, e: {} } as unknown as ECtx);
      terrain(s);
    },
    judge: {
      out: 'half',
      done: (j) => j.took('heart') === 0,
      lost: (j) => (j.lostObj('heart') ? 'The Heartstone is lost.' : null),
      ends: (j) => (j.took('heart') >= 0 ? 'The Heartstone has left the battlefield.' : null),
      // 14151, 14152.
      winner: (j) => (j.took('heart') >= 0 ? (j.took('heart') as Side) : null),
      tie: (j, side) => j.dealt(side, 'colossus'),
      progress: (j) => [
        ...(j.pve ? [{ label: 'The Heartstone is extracted', n: j.took('heart') === 0 ? 1 : 0, of: 1 }, { label: 'Heroes extracted', n: j.out(0).length, of: j.need }] : []),
        ...j.sides().map((side) => ({ label: 'Damage to the Colossus', n: j.dealt(side, 'colossus'), side })),
        ...j.sides().map((side) => ({ label: 'Coin Value', n: j.worth(side), side })),
      ],
    },
    goals: (j, side): Goal[] => {
      const heart = j.obj('heart'), b = j.bearer('heart'), col = colossus(j.s), worth = 10 * j.coin;
      return [
        ...(heart && !heart.gone ? [b?.side === side ? { k: 'exit' as const, who: b.id, worth } : b ? { k: 'deny' as const, obj: heart.id, u: b.id, worth } : { k: 'carry' as const, obj: heart.id, worth }] : []),
        ...(j.pve && j.took('heart') === 0 ? j.heroes(side).filter((h) => h.at === 'in').map((h) => ({ k: 'exit' as const, who: h.id, worth })) : []),
        ...(col && !col.still && !gone(col) ? [{ k: 'kill' as const, u: col.id, worth: j.coin }] : []),
        ...chestUse(j),
      ];
    },
  }, {
    id: C6,
    rounds: 8,
    rules: [`${C6}.dais-energy`, `${C6}.cinder-lords-release`, `${FX}.cinder-leap`],
    // 14160: Party A are the Jailers, Party B the Liberators. 14177: solo and cooperative play takes the Liberators.
    roles: { how: 'd2', names: ['Jailers', 'Liberators'], pve: 'Liberators' },
    deploy: { zones: ['A', 'B'], word: 'short edge' },
    // 14232.
    exits: (s) => (s.opts.mode === 'pve' ? s.map.zones.x : null),
    // 14181, 14183, 14220, and 10.6.9 for the Stones.
    objects: (a) => [
      ...a.scaledMarks('gs').map((at, i) => ({ at, key: `gs${i + 1}`, kind: 'stone', name: 'Glyphic Stone', primary: true, hp: '10 + 2 * apl', av: 2, rule: `${C6}.shatter`, acts: [`${C6}.reinforce#act.reinforce`, `${C6}.maintain-a-reinforced-stone#act.maintain`] })),
      ...['c1', 'c2'].map((at) => ({ at, kind: 'chest', name: 'Treasure Chest', rolls: {} })),
    ],
    // 14209: two Flame Mephits guard the Dais, Awake.
    groups: () => [{ name: 'Flame Mephits', awake: true, guard: 'mp1', units: [{ m: 'mon.flame-mephit', at: 'mp1' }, { m: 'mon.flame-mephit', at: 'mp2' }] }],
    random: [{ at: 'g1' }, { at: 'g2' }],
    // The Cinder Lord comes later, and keeps room under the limit of six Groups.
    reserve: 1,
    clock: 'clock.ritual',
    // A Stone that 10.6.9 leaves out is not there at all.
    ready: (a) => {
      const s = a.s, used = stones(s).map((o) => o.sq);
      const free = s.map.features.filter((f) => f.sem?.includes('glyphic-stone')).flatMap((f) => f.cells).filter((q) => !used.includes(q));
      if (free.length) { s.patches.push({ id: a.g.id(), cells: free, type: 0, raze: true }); terrain(s); }
    },
    judge: {
      out: 'half',
      done: (j) => boonTo(j) === 0,
      lost: (j) => {
        if (j.n('boon')) return null;
        if (j.n('forfeit')) return 'The Cinder Lord was attacked by the Liberators, and the Boon is forfeited.';
        return j.n('released') && j.slain(LORD) ? 'The Cinder Lord has fallen before granting the Boon.' : null;
      },
      ends: (j) => (boonTo(j) >= 0 ? 'The Cinder Lord has granted their Boon.' : held(j) && jailers(j) >= 0 ? 'The prison holds.' : null),
      winner: (j) => (boonTo(j) >= 0 ? (boonTo(j) as Side) : held(j) && jailers(j) >= 0 ? (jailers(j) as Side) : null),
      // 14236, 14237.
      prize: (j, w) => { if (w >= 0 && (w === boonTo(j) || (w === jailers(j) && held(j)))) j.pay(w as Side, 8 * j.coin, w === boonTo(j) ? 'The Cinder Lord is free' : 'The prison holds'); },
      // 14241.
      tie: (j, side) => j.worth(side, 'cv'),
      progress: (j) => [
        { label: 'Glyphic Stones shattered', n: shattered(j), of: need(j) },
        { label: 'Glyphic Stones Reinforced', n: stones(j.s).filter((o) => !o.gone && o.x?.reinforced).length, of: stones(j.s).filter((o) => !o.gone).length },
        { label: "Cinder Lord's Boon", n: j.n('boon') ? 1 : 0, of: 1 },
        ...j.sides().map((side) => ({ label: 'Coin Value', n: j.worth(side), side })),
      ],
    },
    goals: (j, side): Goal[] => {
      const up = stones(j.s).filter((o) => !o.gone), worth = 3 * j.coin;
      const mine = j.role(side) === 'Jailers'
        ? up.filter((o) => !o.x?.reinforced || j.s.units[o.body![0]].hp < j.s.units[o.body![0]].hpMax).map((o) => ({ k: 'use' as const, obj: o.id, worth }))
        : boonTo(j) === side ? j.heroes(side).filter((h) => h.at === 'in' && j.pve).map((h) => ({ k: 'exit' as const, who: h.id, worth: 8 * j.coin }))
          : j.n('released') ? [] : up.map((o) => ({ k: 'kill' as const, u: o.body![0], worth }));
      // 14228: a Liberator who attacks the Cinder Lord forfeits the Boon.
      const lord = j.foes(LORD)[0], spared: Goal[] = lord && j.role(side) === 'Liberators' && !j.n('forfeit') && boonTo(j) < 0 ? [{ k: 'spare', u: lord.id, worth: 8 * j.coin }] : [];
      return [...mine, ...spared, ...chestUse(j)];
    },
  }],
  ops: {
    /** A body of the statue was damaged: the Colossus keeps the HP. 15 or more in all, and it wakes (14126). */
    sd3Struck(g: G, f: Frame) {
      // Every body has the same HP. When they are destroyed, `self` is who did it, and not a body.
      const c = f.v.c as Ctx, s = g.s, u = colossus(s)!, statue = thingOf(s, 'statue');
      if (!u.still || !statue?.body) return g.pop();
      const body = s.units[statue.body[0]];
      const d = u.hp - body.hp;
      if (d > 0) { u.hp = body.hp; if (c.by >= 0) s.damage[`${c.by}>${u.id}`] = (s.damage[`${c.by}>${u.id}`] ?? 0) + d; touch(s); }
      return g.pop({ names: { rouse: u.hpMax - u.hp >= 15 || u.hp <= 0 ? 1 : 0, blow: u.hp <= 0 ? 1 : 0 } });
    },
    /** The blow that brought the statue to 0 HP defeats the Colossus, once it has risen: whoever struck it has the kill. */
    sd3Finish(g: G, f: Frame) {
      const c = f.v.c as Ctx, u = colossus(g.s)!, by = c.by >= 0 ? c.by : c.self;
      u.hp = 1;
      // This last point is part of the damage that sd3Struck has counted already (14154).
      if (by >= 0) s1(g.s, by, u.id);
      C.addProg(`${FX}.finish#do`, `${FX}.statue`, [{ op: 'damage', to: '$col', roll: '1', type: 'arcane', ignoreAv: true }]);
      g.pop();
      g.push('prog', { c: { ...c, self: by, own: by, tgt: u.id, names: { col: u.id } }, ps: [{ p: `${FX}.finish#do`, i: 0 }] });
    },
    /** 14126, 14128: the statue is gone, the Colossus stands where it was, and whoever was on it is put on the ground and falls. */
    sd3Wakes(g: G, f: Frame) {
      const s = g.s, u = colossus(s)!;
      if (f.step === 0) {
        if (!u.still) return g.pop({ names: { woke: 0, col: u.id } });
        // How high each stands now: on the surface under them, or higher.
        const cs = statueCells(s), was = G2(s), on5 = s.units.filter((y) => real(y) && overlaps(s, y, cs)).map((y) => ({ id: y.id, z: Math.max(y.z, level(was, y.sq, y.sz)) })).filter((r) => r.z > 0);
        const statue = thingOf(s, 'statue');
        if (statue) removeObj(g, statue, 'animates');
        s.patches.push({ id: g.id(), cells: cs, type: 0, elev: 0, clearTags: TAG.climbable, raze: true, name: 'Rubble' });
        delete u.still;
        const { inert: _, ...x } = u.x ?? {};
        u.x = x;
        terrain(s);
        // Whoever was on the statue makes room for them.
        const riders = new Set(on5.map((r) => r.id));
        for (const r of on5) s.units[r.id].at = 'reserve';
        moved(s);
        // Nobody else is in the space, whatever their side.
        const taken = new Set(s.units.filter((y) => y.id !== u.id && real(y) && !riders.has(y.id)).flatMap((y) => cellsOf(s.map.w, y.sq, y.sz)));
        const G = G2(s), l = nearestPlaces(G, occ(s), u.sz, { sq: s.scen.colSq as Sq, sz: u.sz }, { u: u.id, ok: (q) => cellsOf(s.map.w, q, u.sz).every((c) => !taken.has(c)) });
        for (const r of on5) s.units[r.id].at = 'in';
        u.sq = l[0] ?? (s.scen.colSq as Sq); u.z = G.elev[u.sq];
        const gr = s.groups[u.group - 1];
        gr.awake = true;
        setHostile(g, gr, 'all', 0);
        follow(s, u);
        g.emit('note', { u: u.id, k: 'text', text: 'The Cursed Colossus wakes and rises from the sand.' });
        f.v.riders = on5;
        f.step = 1;
        moved(s);
        return;
      }
      const r = (f.v.riders as { id: Uid; z: number }[]).shift();
      if (!r) return g.pop({ names: { woke: 1, col: u.id } });
      const y = s.units[r.id];
      if (real(y)) drop(g, y, cellsOf(s.map.w, u.sq, u.sz), r.z);
    },
    /** 14125: the Glowing Rune, and the Heartstone inside, go with it at every step. */
    sd3Follow(g: G) {
      const u = colossus(g.s);
      if (u && !u.still && on(u) && u.hp > 0) follow(g.s, u);
      return g.pop();
    },
    sd3Land(g: G, f: Frame) { const u = g.s.units[(f.v.c as Ctx).self]; g.pop(); g.push('fall', { u: u.id, sq: u.sq, z: u.z, by: (f.v.c as Ctx).by }); },
    /** 4.4.8: the STR Check of the Climb, and then the Reflex Attacks of those whose melee distance it leaves (1303). */
    sd3Climb(g: G, f: Frame) {
      const s = g.s, u = s.units[(f.v.c as Ctx).self], c = colossus(s)!;
      const done = (climbed: number, slipped: number): void => g.pop({ names: { climbed, slipped } });
      switch (f.step) {
        case 0:
          f.step = 1;
          // Whoever has a Climb Speed, or another rule that says so, makes no Check (7730).
          if (!moverOf(s, u, 'walk', { act: 1 }).climbSure) { g.push('check', { u: u.id, ab: 'STR', kind: 'climb', why: 'Climb', ent: 'act.climb', against: 'climb', e: { n: UP } }); return; }
          f.v.$ = { ok: true };
          return;
        case 1: {
          if (!(take(f) as CheckResult).ok) return done(0, 1);
          const who = provokes(s, u, c);
          if (!who.length) return done(1, 0);
          f.step = 2;
          f.v.sid = openSrc(g, { k: 'move', by: u.id, ent: 'act.move', name: 'Climb', harmful: false, damaging: false, aff: [], tg: [] }).id;
          g.push('window', { sid: f.v.sid, w: 'leave', mover: u.id, reactors: who, e: { mover: u.id } });
          return;
        }
        default: {
          take(f);
          const src = s.srcs.find((x) => x.id === f.v.sid);
          done(on(u) && u.hp > 0 && moveNo(s, u, 'walk', { act: 1 }) === null && !u.cond.some((x) => x.c === 'prone') ? 1 : 0, 0);
          if (src) endSrc(g, src);
        }
      }
    },
    /** 14105, 14126: before the defeated Colossus goes, the Heartstone lies on the ground, if nobody carries it. */
    sd3Spills(g: G) {
      const s = g.s, u = colossus(s)!, heart = thingOf(s, 'heart'), rune = thingOf(s, 'rune');
      if (heart && heart.held < 0 && !s.scen.heart) { follow(s, u); g.emit('note', { u: u.id, k: 'text', text: 'The Heartstone rolls free of the fallen Colossus.' }); }
      if (rune) removeObj(g, rune, 'gone with the Colossus');
      return g.pop();
    },
    /** 14126, 14143: the first time the Heartstone is taken. */
    sd3Taken(g: G) {
      const s = g.s, heart = thingOf(s, 'heart')!;
      s.scen.heart = 1;
      delete heart.cells;
      touch(s);
      return g.pop();
    },
    /**
     * 14193: the line is Impassable Terrain wherever nobody stands on it. Whoever does stays there, and may leave, and then their squares close as well.
     * The `terrain` of a zone would put them out of it at once.
     */
    sd3Line(g: G) {
      const s = g.s;
      for (const z of s.zones) if (z.r.startsWith(`${LORD}.cinder-wall`)) {
        const cells = z.cells.filter((q) => !s.units.some((u) => real(u) && cellsOf(s.map.w, u.sq, u.sz).includes(q))), old = s.patches.find((p) => p.zone === z.id);
        if (old?.cells.length === cells.length && cells.every((q) => old.cells.includes(q))) continue;
        s.patches = [...s.patches.filter((p) => p !== old), { id: g.id(), cells, name: z.name, zone: z.id, type: 2 }];
        terrain(s);
      }
      return g.pop();
    },
    /** 14297: the walls that they entered, or leapt over (`leap`), have burnt them this round. */
    sd3Burnt(g: G, f: Frame) {
      const c = f.v.c as Ctx, s = g.s, u = s.units[c.self], leap = (f.v.a as { leap?: number } | undefined)?.leap;
      const l = leap ? crossed(s, u, c.e?.trail) : inWalls(s, u), was = (u.x?.cinder ?? {}) as Record<string, number>;
      u.x = { ...u.x, cinder: { ...was, ...Object.fromEntries(l.map((z) => [z, s.round])) } } as never; touch(s);
      return g.pop();
    },
    /** 14222: a Stone is Reinforced once, gains so much Max HP, and regains as much. */
    sd3Reinforce(g: G, f: Frame) {
      const c = f.v.c as Ctx, s = g.s, o = s.objs[Number(c.names?.obj)], n = (f.v.a as { n: number }).n;
      (o.x ??= {}).reinforced = 1;
      o.name = 'Glyphic Stone (Reinforced)';
      for (const i of o.body ?? []) { const u = s.units[i]; u.hpMax += n; u.hp = Math.min(u.hpMax, u.hp + n); }
      touch(s);
      g.emit('note', { u: c.self, k: 'text', text: `${s.units[c.self].name} reinforces a Glyphic Stone.` });
      return g.pop();
    },
    /** 14224. */
    sd3Restore(g: G, f: Frame) {
      const c = f.v.c as Ctx, s = g.s, o = s.objs[Number(c.names?.obj)], n = (f.v.a as { n: number }).n;
      for (const i of o.body ?? []) { const u = s.units[i]; u.hp = Math.min(u.hpMax, u.hp + n); }
      touch(s);
      return g.pop();
    },
    /** 14226: a shattered Stone is removed from play, and with it the Impassable Terrain. 14228: a majority frees the Cinder Lord. */
    sd3Shattered(g: G, f: Frame) {
      const c = f.v.c as Ctx, s = g.s, i = Number(c.e?.obj ?? c.names?.obj), o = s.objs[i];
      s.patches.push({ id: g.id(), cells: objCells(o), type: 0, raze: true, name: 'Obsidian shards' });
      terrain(s);
      const all = stones(s), broken = all.filter((x) => x.gone || x.id === o.id).length;
      if (s.scen.released || broken * 2 <= all.length) return g.pop({ names: { free: 0 } });
      s.scen.released = 1;
      const w = s.map.w, dais = s.map.features.filter((x) => x.sem?.includes('dais')).flatMap((x) => x.cells);
      const mid = (l: number[]): number => Math.ceil((Math.min(...l) + Math.max(...l)) / 2);
      g.emit('note', { u: -1, k: 'text', text: 'The binding breaks, and the Cinder Lord stands on the Dais.' });
      // The Large space centred on the Dais.
      return g.pop({ names: { free: 1, mid: placeAt(mid(dais.map((q) => (q / w) | 0)) * w + mid(dais.map((q) => q % w))) } });
    },
    /**
     * 14228: only an attack makes them hostile. Until then no Hero is their enemy, so what strikes "enemies" passes them by, and an attack may choose them all the same.
     * A Group at peace with everybody would not activate at all, so one side keeps its other combatants as enemies, whom the Cinder Lord cannot attack yet.
     */
    sd3Unbound(g: G) {
      const s = g.s, u = lord(s);
      if (u) { s.groups[u.group - 1].mild = ['all', s.parties[1] ? 'all' : '']; touch(s); moved(s); }
      return g.pop();
    },
    /** 14228, R-244: the Cinder Lord spares every combatant of Party B until one of them attacks. */
    sd3Spare(g: G) {
      const s = g.s, u = lord(s), b = liberators(s), gr = u && s.groups[u.group - 1];
      if (gr && !calm(gr) && gr.mild?.[b as 0] !== 'all') { gr.mild = b ? ['', 'all'] : ['all', '']; touch(s); moved(s); }
      return g.pop();
    },
    /** 14228: who attacked before the Boon was given. `self` attacks, and the Cinder Lord is `tgt`. */
    sd3Attacked(g: G, f: Frame) {
      const c = f.v.c as Ctx, s = g.s, u = lord(s), b = liberators(s);
      // An attack is declared by `self`; damage that was no attack has who dealt it in `by`.
      const by = s.units[u && c.self === u.id ? c.by : c.self];
      if (!u || s.scen.boon || s.scen.forfeit || !by) return g.pop();
      const gr = s.groups[u.group - 1];
      if (by.side === b) { s.scen.forfeit = 1; setHostile(g, gr, 'all', b); g.emit('note', { u: u.id, k: 'text', text: "The Cinder Lord's Boon is forfeited." }); }
      else if (!s.scen.stirred) { s.scen.stirred = 1; setHostile(g, gr, 'all', b, b); }
      return g.pop();
    },
    /** 14228: at the start of their activation the Boon is given, if no Liberator has attacked them. */
    sd3Boon(g: G, f: Frame) {
      const s = g.s, u = lord(s)!, b = liberators(s);
      const heroes = s.parties[b]!.heroes.map((i) => s.units[i]).filter((h) => h.at !== 'dead' && h.at !== 'gone');
      if (f.step === 0) {
        if (s.scen.boon || s.scen.forfeit || !heroes.length) return g.pop({ names: { calm: 0 } });
        f.step = 1;
        return g.ask(b, 'pick', s.parties[b]!.leader, "Who carries the Cinder Lord's Boon?", heroes.map((h) => ({ id: String(h.id), label: h.name })), { ent: `${C6}.cinder-lords-release` });
      }
      const to = s.units[Number((f.v.$ as string[])[0])];
      delete f.v.$;
      s.scen.boon = b + 1;
      lasting(s, { side: b as 0 | 1, u: to.id, ent: `${C6}.cinder-lords-release`, name: "Cinder Lord's Boon", kind: 'primary', boon: `${FX}.boon` });
      g.emit('note', { u: to.id, k: 'text', text: `${to.name} carries the Cinder Lord's Boon.` });
      const calm = !s.scen.stirred;
      if (calm) setHostile(g, s.groups[u.group - 1], 'none', b);
      touch(s);
      return g.pop({ names: { calm: calm ? 1 : 0 } });
    },
  },
  fns: {
    /** The Colossus itself, or a body of the statue that it is. */
    sd3Col: (c: ECtx, u: Uid) => (u >= 0 && (c.s.units[u].key === COL || bodyIs(c.s, u, 'statue')) ? 1 : 0),
    /** 14143: may the Heartstone be taken where it lies: in the statue, or once the Colossus has fallen for good. */
    sd3Reach: (c: ECtx) => { const u = colossus(c.s); return !u || u.still || gone(u) ? 1 : 0; },
    /** 14145: until it is escaped with. In solo play the adventure may go on after that. */
    sd3Escaped: (c: ECtx) => (c.s.objs.some((o) => o.key === 'heart' && o.x?.out) ? 1 : 0),
    sd3Down: (c: ECtx) => { const u = colossus(c.s); return u && !u.still && on(u) && down(u) ? 1 : 0; },
    /** 14125: on top of the statue, on its shoulders or its chest, which are 3" up. */
    sd3Atop: (c: ECtx, u: Uid) => { const x = c.s.units[u]; return x && colossus(c.s)?.still && x.z >= 3 && overlaps(c.s, x, statueCells(c.s)) ? 1 : 0; },
    sd3Aloft: (c: ECtx, u: Uid) => (u >= 0 && aloft(c.s, c.s.units[u]) ? 1 : 0),
    /** The Colossus is awake, and they stand on nothing. */
    sd3Airborne: (c: ECtx, u: Uid) => { const x = c.s.units[u], b = colossus(c.s); return x && b && !b.still && real(x) && unsupported(c.s, x) ? 1 : 0; },
    /** 4.4.8: can they Climb so high with one Move, and is there room? A Prone combatant cannot (1317). */
    sd3Climber: (c: ECtx, u: Uid) => {
      const s = c.s, x = s.units[u], b = colossus(s);
      if (!x || !b || x.sz > 1 || aloft(s, x) || x.cond.some((k) => k.c === 'prone') || moveNo(s, x, 'walk', { act: 1 }) || named(s, 'noUse', x.id, 'move', { e: {} })) return 0;
      const m = moverOf(s, x, 'walk', { act: 1 });
      return !m.noClimb && m.speed >= UP * (m.climbCheap ? 2 : 4) && s.units.filter((y) => on(y) && aloft(s, y)).length < cellsOf(s.map.w, b.sq, b.sz).length ? 1 : 0;
    },
    /** 14230: stands on the Dais, and does not hover above it (1325, R-327). */
    sd3Dais: (c: ECtx, u: Uid) => { const x = c.s.units[u]; return x && on(x) && x.z >= 2 && x.z <= surface(c.s, x) && overlaps(c.s, x, c.s.map.features.filter((f) => f.sem?.includes('dais')).flatMap((f) => f.cells)) ? 1 : 0; },
    sd3Fireproof: (c: ECtx, u: Uid) => (u >= 0 && mult(c.s, c.s.units[u], 'fire', null, -1).m < 1 ? 1 : 0),
    sd3Lord: (c: ECtx) => lord(c.s)?.id ?? -1,
    /** 14297: they stand in a Cinder Wall that has not burnt them this round. */
    sd3Fresh: (c: ECtx, u: Uid) => { const x = c.s.units[u]; return x && inWalls(c.s, x).some((z) => !burnt(c.s, x, z)) ? 1 : 0; },
    /** 14297: the Jump of this step passed over a Cinder Wall that has not burnt them this round. */
    sd3Leapt: (c: ECtx, u: Uid) => { const x = c.s.units[u]; return x && crossed(c.s, x, c.e?.trail).some((z) => !burnt(c.s, x, z)) ? 1 : 0; },
    sd3Jailer: (c: ECtx, u: Uid) => (u >= 0 && roleOf(c.s, c.s.units[u].side) === 'Jailers' ? 1 : 0),
  },
  specs: SPECS,
} satisfies ScenarioFile;

