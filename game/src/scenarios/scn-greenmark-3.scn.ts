// The Ambushed Emissary (12307) and Ritual of the Old Growth (12385).
import type { G } from '../engine/core.ts';
import type { ECtx } from '../engine/expr.ts';
import type { Ctx } from '../engine/flow.ts';
import { cellsOf, distHalf } from '../engine/geom.ts';
import { arrive, moverOf, speedOf } from '../engine/move.ts';
import { reach, pathTo, verifyPath } from '../engine/path.ts';
import { ignores, moved, touch } from '../engine/query.ts';
import { lasting, stand } from '../engine/setup.ts';
import { G2, occ } from '../engine/space.ts';
import { takeObj } from '../engine/battle.ts';
import { unled } from '../engine/object.ts';
import { placeNpc, placesWithin, reinforce } from './arrivals.ts';
import { CAUSE, TAG, type Side, type Sq, type State, type Uid, type Unit } from '../engine/types.ts';
import { generate } from '../setup/mapgen.ts';
import { terrKeyOf } from '../engine/geom.ts';
import { T } from './data.ts';
import { edgeOf, setMap } from './ground.ts';
import { obj, wayOf } from './objects.ts';
import type { J } from './judge.ts';
import type { Setup } from './setup.ts';
import type { Coin, ScenarioFile } from './types.ts';

const E = 'scn.greenmark-5', R = 'scn.greenmark-6', FX = 'fx.scn-greenmark-3';
const REEVE = 'mon.forest-road-reeve', EMISSARY = 'mon.captured-emissary', TREANT = 'mon.old-growth-treant';
/** The scenario's own Clues: the Footprints of a Secondary Objective are none of "the placed Clues" (12365). */
const cluesOf = (s: State) => s.objs.filter((o) => o.kind === 'clue' && !o.x?.sec);
const CLUES = `${E}.finding-the-emissary-deciphering-clues`, GUARDED = `${E}.emissary-guarded-state`, FREED = `${E}.emissary-freed-state`, CONTEST = `${E}.escorting-contested-control`, SATCHEL = `${E}.diplomatic-satchel`;
const PROGRESS = `${R}.ritual-progress`, TEND = `${R}.tend-the-rite`, SHARD = `${R}.living-heartwood-shard`, STEAL = `${R}.stealing-the-totem`, INTRUDERS = `${R}.blighted-intruders`;

/* ----------------------------------------------------------- the Emissary */

const emissary = (s: State): Unit | undefined => s.units.find((u) => u.kind === 'npc' && u.x?.key === 'emissary');
const reeve = (s: State): Unit | undefined => s.units.find((u) => u.key === REEVE);
const gap = (s: State, a: Unit, b: Unit): number => distHalf(s.map.w, a.sq, a.sz, b.sq, b.sz);
/** 12367: within 3" of a Reeve who stands. */
const guarded = (s: State): boolean => { const e = emissary(s), r = reeve(s); return !!e && !!r && e.at === 'in' && r.at === 'in' && r.hp > 0 && gap(s, e, r) <= 6; };
const campCells = (s: State): Sq[] => s.map.features.filter((f) => f.id === 'camp').flatMap((f) => f.cells);
const guideOf = (s: State): Unit | undefined => { const w = emissary(s)?.x?.with; return w === undefined ? undefined : s.units[Number(w)]; };
/** The edges of the battlefield that somebody touches. */
const edges = (s: State, u: Unit, at: Sq = u.sq): string => {
  const { w, h } = s.map, x = at % w, y = (at / w) | 0, n = Math.max(1, u.sz);
  return (y === 0 ? 'N' : '') + (x + n >= w ? 'E' : '') + (y + n >= h ? 'S' : '') + (x === 0 ? 'W' : '');
};
const onEdges = (s: State, which: string): Sq[] => s.map.zones.x.filter((q) => { const x = q % s.map.w, y = (q / s.map.w) | 0; return (which.includes('N') && y === 0) || (which.includes('S') && y === s.map.h - 1) || (which.includes('W') && x === 0) || (which.includes('E') && x === s.map.w - 1); });
const shared = (a: string, b: string): boolean => [...a].some((c) => b.includes(c));
/** 12375: the escort and the Emissary leave by the same edge. A square where the escort stands is a way out only while both touch one edge. */
function escortExits(s: State, u: Unit, e: Unit): Sq[] {
  const mine = edges(s, u);
  if (mine && shared(mine, edges(s, e))) return onEdges(s, [...mine].filter((c) => edges(s, e).includes(c)).join(''));
  // 11029: no way out within one movement, from where the Emissary cannot come to that edge too. What lies farther off is only a direction to go in.
  const r = reach(G2(s), occ(s), moverOf(s, e, 'walk'), speedOf(s, e, 'walk')), far = Math.max(...(['walk', 'fly', 'swim'] as const).map((m) => speedOf(s, u, m) || 0));
  const ends = [...r.cost.keys()].filter((q) => (r.cost[q] >= 0 || q === e.sq) && edges(s, e, q));
  return onEdges(s, 'NESW').filter((q) => q !== u.sq && (distHalf(s.map.w, q, u.sz, u.sq, u.sz) > far || ends.some((p) => p !== q && shared(edges(s, u, q), edges(s, e, p)) && distHalf(s.map.w, p, e.sz, q, u.sz) <= 4)));
}
/** The movement in progress of this combatant. */
const moving = (s: State, u: Unit): Record<string, any> | undefined => s.stack.findLast((x) => x.op === 'move' && x.v.u === u.id)?.v;
/** 12375: when the escort ends a movement on an edge, the Emissary comes to that edge too, if they can stay within 2". 11029: they have one walk of up to their Speed for the whole movement, measured from where they stood when it began. */
function toEdge(g: G, hero: Unit, e: Unit): void {
  const s = g.s, mine = edges(s, hero);
  if (!mine || shared(mine, edges(s, e))) return;
  const now = e.sq, from = Number(e.x?.from ?? now), r = reach(G2(s), occ(s), moverOf(s, e, 'walk'), speedOf(s, e, 'walk'));
  e.sq = from;
  const all = reach(G2(s), occ(s), moverOf(s, e, 'walk'), speedOf(s, e, 'walk'));
  e.sq = now;
  const to = [...r.cost.keys()].filter((q) => r.cost[q] >= 0 && (q === from || all.cost[q] >= 0) && shared(mine, edges(s, e, q)) && distHalf(s.map.w, q, e.sz, hero.sq, hero.sz) <= 4 && q !== hero.sq).sort((a, b) => r.cost[a] - r.cost[b] || a - b)[0];
  if (to === undefined) return;
  for (const [q] of pathTo(r, to) ?? []) { const was = e.sq; e.sq = q; e.z = G2(s).elev[q]; g.emit('step', { u: e.id, from: was, sq: q, z: e.z, how: 'w', cost: 0, mode: 'walk' }); }
  arrive(g, e); touch(s);
}

/** The printed distance holds for every member of a Group, not for its mark alone: whoever stands outside it goes to the nearest free square inside. */
function gather(a: Setup, tag: string, ok: (q: Sq, u: Unit) => boolean): void {
  const s = a.s, w = s.map.w;
  for (const gr of s.groups.filter((x) => x.x?.rnd && x.x?.[tag])) for (const i of gr.units) {
    const u = s.units[i];
    if (u.at !== 'in' || ok(u.sq, u)) continue;
    const from = u.sq;
    u.at = 'reserve'; u.sq = -1; moved(s);
    const q = placesWithin(s, from, u.sz, 24).find((c) => ok(c, u));
    stand(s, u, q ?? from);
  }
}
const gapFrom = (s: State, q: Sq, u: Unit, cells: readonly Sq[]): number => Math.min(...cells.map((c) => distHalf(s.map.w, q, u.sz, c, 1))) / 2;

/* ------------------------------------------------------------ the Treant */

const treant = (s: State): Unit | undefined => s.units.find((u) => u.key === TREANT);
const treeCells = (s: State): Sq[] => s.map.features.filter((f) => f.id === 'tree' || f.sem?.includes('mother-tree')).flatMap((f) => f.cells);
/** Squares within so many inches of the Mother Tree. */
function around(s: State, inches: number): Sq[] {
  const tree = treeCells(s), own = new Set(tree), out: Sq[] = [];
  for (let q = 0; q < s.map.w * s.map.h; q++) if (!own.has(q) && tree.some((t) => distHalf(s.map.w, t, 1, q, 1) <= inches * 2)) out.push(q);
  return out;
}
/** 12410 and 12451: the Sacred Grove is 6", and 8" from step 3. */
const radius = (s: State): number => (Number(s.scen.g6step ?? 0) >= 3 ? 8 : 6);
function inGrove(s: State, u: Unit): boolean {
  if (u.at !== 'in') return false;
  const n = Math.max(1, u.sz), tree = treeCells(s);
  for (let i = 0; i < n * n; i++) { const q = u.sq + (i % n) + ((i / n) | 0) * s.map.w; if (tree.some((t) => distHalf(s.map.w, t, 1, q, 1) <= radius(s) * 2)) return true; }
  return false;
}
const groveSubject = (s: State, u: Unit | undefined): boolean => !!u && u.kind === 'hero' && !['cls.druid', 'cls.ranger'].includes(String(u.cls ?? ''));
const HARD = 'Sacred Grove: Difficult Terrain';
/**
 * 12410: the Grove as Difficult Terrain, on its own squares, so that 901 and 1385 price each square that is entered, on foot or by a push. It is natural ground, and
 * its second cause is one that nothing else in this scenario has (a Webbed Section, 12277): whoever the Grove does not slow ignores that cause (the rule `rite`).
 */
function groveLand(s: State): void {
  const cells = around(s, radius(s)), have = s.patches.findIndex((p) => p.cause === CAUSE.web);
  if (have >= 0 && s.patches[have].cells.length === cells.length) return;
  if (have >= 0) s.patches.splice(have, 1);
  s.patches.push({ id: s.nextId++, cells, name: 'The Sacred Grove', addTags: TAG.difficult | TAG.natural, cause: CAUSE.web });
  s.terrKey = terrKeyOf(s); moved(s); touch(s);
}
/** Whom the Grove slows. It asks for nothing that the rule `rite` answers. */
const groveSlows = (s: State, u: Unit | undefined): boolean => groveSubject(s, u) && u!.x?.grove !== 1;
/** 12410: is the Grove Difficult Terrain for this Hero now? It is natural ground, so whoever ignores natural Difficult Terrain ignores it too. */
const groveHard = (s: State, u: Unit | undefined): boolean => !!u && groveSlows(s, u) && !ignores(s, u.id, 'natural');
/** The name of that ground while such a Hero acts. Only a label: `groveLand` has the cost. */
function groveGround(s: State, u: Unit | undefined): void {
  const want = groveHard(s, u), have = s.patches.findIndex((p) => p.name === HARD);
  if (have >= 0) s.patches.splice(have, 1);
  if (want) s.patches.push({ id: s.nextId++, cells: around(s, radius(s)), name: HARD });
  if (!want && have < 0) return;
  s.terrKey = terrKeyOf(s); moved(s); touch(s);
}
const totemBeside = (s: State): boolean => {
  const t = treant(s), o = obj(s, 'totem');
  return !!t && !!o && !o.gone && o.held < 0 && t.at === 'in' && distHalf(s.map.w, o.sq, 1, t.sq, t.sz) <= 2;
};
const pair = (s: State, k: string): number[] => ((s.scen[k] ??= [0, 0]) as number[]);
/** Has this party forfeited its Ward Steps? A question changes nothing about the state, or a battle that is played again would differ. */
const isForfeit = (s: State, side: number): boolean => !!(s.scen.g6lost as number[] | undefined)?.[side];
const roleIs = (s: State, side: number, role: string): boolean => (s.scen.roles as string[] | undefined)?.[side] === role;
/** 12453: the party forfeits its Ward Steps. */
function forfeit(g: G, u: Unit): void {
  const s = g.s;
  if (u.kind !== 'hero' || !roleIs(s, u.side, 'Protection') || isForfeit(s, u.side) || s.scen.g6done) return;
  pair(s, 'g6lost')[u.side] = 1; touch(s);
  g.emit('note', { k: 'text', u: u.id, text: `${s.parties[u.side as Side]!.name} forfeits its Ward Steps.` });
}
/** 12432: Guardian's Fury, and 12459 the first time it comes early. */
function fury(g: G): void {
  const s = g.s;
  if (!treant(s) || treant(s)!.hp <= 0) return;
  if (!s.scen.g6fury) { s.scen.g6fury = 1; touch(s); g.emit('note', { k: 'text', u: treant(s)!.id, text: "Guardian's Fury is active." }); }
  if (!s.scen.g6first) {
    s.scen.g6first = 1;
    if (Number(s.scen.g6step ?? 0) <= 2) s.scen.g6due = s.phase === 'monster' ? s.round + 1 : s.round;
  }
}
const ward = (s: State, side: Side): number => (isForfeit(s, side) ? 0 : s.scen.g6done ? (s.scen.g6wards as number[])[side] : wardTally(s, side));
/** The Ward Steps that the op `tally` has counted for a party. */
const wardTally = (s: State, side: Side): number => ((s.scen.$tally as Record<string, [number, number, number, number, number][]> | undefined)?.ward ?? []).filter((r) => r[1] === side).reduce((n, r) => n + r[4], 0);
/** 12466: who completed the role of Protection. */
const protectedBy = (j: J, side: Side): boolean => j.role(side) === 'Protection' && !!j.s.scen.g6done && ward(j.s, side) >= 3;
const stoleIt = (j: J, side: Side): boolean => j.role(side) === 'Theft' && j.took('totem') === side;
const treantDamage = (j: J, side: Side): number => j.dealt(side, TREANT);

export default {
  batch: 'scn-greenmark-3',
  source: '12410-12574',
  scenarios: [{
    id: E,
    rounds: 8,
    rules: [`${FX}.road`],
    // 12361: opposite corner zones of 8"x8".
    deploy: { zones: ['A', 'B'], word: 'corner' },
    redrawn: true,
    // 12327: the winner of the Roll-off says in which quadrant the Camp lies.
    choices: [{ key: 'camp', title: 'In which quarter of the battlefield does the Bandit Camp lie?', who: 'winner', options: () => [{ id: 'NW', label: 'North-west' }, { id: 'NE', label: 'North-east' }, { id: 'SE', label: 'South-east' }, { id: 'SW', label: 'South-west' }] }],
    // 12375: with the Emissary by their edge, with the dropped Satchel by any. 12323: in solo and cooperative play every Hero may be extracted.
    exits: (s, u) => {
      const e = emissary(s);
      if (e && e.at === 'in' && e.x?.with === u.id) return escortExits(s, u, e);
      // X1: the Satchel gives every edge to its carriers, and so to anybody.
      return s.map.zones.x;
    },
    objects: (a) => {
      // The Camp's quarter: the same seed, with the Camp where it was chosen. The deployment corners stay where they are.
      const camp = a.s.scen.camp as 'NW' | undefined;
      if (camp) {
        const spec = T.maps.get(E) as unknown as Parameters<typeof generate>[0];
        const g = generate(spec, a.s.opts.seed, { size: a.s.opts.size as 1, mode: a.s.opts.mode, choose: { camp, zone: edgeOf(a.s, 'A') } });
        setMap(a.s, { ...g.map, climate: a.s.map.climate });
      }
      // 12329 and 10.6.9. Clues 1 and 2 are those beside which Groups 1 and 2 stand.
      return [
        ...['c1', 'c2'].map((at) => ({ at, kind: 'chest', name: 'Treasure Chest', rolls: { mode: 'dis' as const } })),
        ...Array.from({ length: a.scaled(4) }, (_, i) => ({ at: `k${i + 1}`, kind: 'clue', name: 'Clue', primary: true, acts: [`${CLUES}#act.decipher`] })),
      ];
    },
    // 12353: the Reeve comes later, and keeps room under the limit of six Groups.
    reserve: 1,
    random: [{ at: 'g1', x: { clue1: 1 } }, { at: 'g2', x: { clue2: 1 } }, { at: 'g3', x: { camp: 1 } }],
    ready: (a) => {
      // 12357 and 12358: within 4" of their Clue.
      // D-879: with a single Clue on the board, the "different Clue" is that one.
      for (const k of [1, 2]) { const o = a.s.objs.find((x) => x.key === `k${k}`) ?? a.s.objs.find((x) => x.key === 'k1'); if (o) gather(a, `clue${k}`, (q, u) => gapFrom(a.s, q, u, [o.sq]) <= 4); }
    },
    clock: 'clock.pursuit',
    judge: {
      out: 'half',
      done: (j) => !!j.s.scen.g5found && (j.saved('emissary') === 0 || j.took('satchel') === 0),
      lost: (j) => (j.obj('satchel')?.gone && j.took('satchel') < 0 ? 'The Diplomatic Satchel is lost.' : null),
      ends: (j) => (j.saved('emissary') >= 0 || j.took('satchel') >= 0 ? 'The Diplomatic Satchel has left the battlefield.' : null),
      winner: (j) => { const e = j.saved('emissary'), w = e >= 0 ? e : j.took('satchel'); return w >= 0 ? (w as Side) : null; },
      pay: (j) => {
        // 12379: the Satchel that left with the Emissary. A dropped one pays as the object that it is.
        const e = j.saved('emissary');
        if (e >= 0) j.pay(e as Side, 6 * j.coin, 'The Diplomatic Satchel', 'objective');
        // 12381: only if neither party secured the Satchel.
        const k = j.killer(REEVE);
        if (!j.pve && e < 0 && j.took('satchel') < 0 && k >= 0) j.pay(k as Side, 2 * j.coin, 'The bounty on the Forest-Road Reeve');
      },
      tie: (j, side) => j.worth(side, 'cv'),
      progress: (j) => {
        const clues = cluesOf(j.s);
        return [
          { label: 'Clues deciphered', n: clues.filter((o) => o.x?.read).length, of: Math.floor(clues.length / 2) + 1 },
          // 12323: either of the two will do, and what has left stays done.
          { label: 'The Emissary or the Satchel is extracted', n: j.saved('emissary') >= 0 || j.took('satchel') >= 0 ? 1 : 0, of: 1 },
          ...j.sides().map((side) => ({ label: 'Coin Value', n: j.worth(side), side })),
        ];
      },
    },
    goals: (j, side) => {
      const e = emissary(j.s), r = reeve(j.s), satchel = j.obj('satchel'), lead = guideOf(j.s), worth = 6 * j.coin;
      return [
        ...(j.s.scen.g5found ? [] : cluesOf(j.s).filter((o) => !o.x?.read).map((o) => ({ k: 'use' as const, obj: o.id, worth: 2 * j.coin }))),
        ...(r && r.at === 'in' && r.hp > 0 ? [{ k: 'kill' as const, u: r.id, worth: 3 * j.coin }] : []),
        ...(e && e.at === 'in' ? [lead ? (lead.side === side ? { k: 'exit' as const, who: lead.id, worth } : { k: 'deny' as const, u: lead.id, worth }) : { k: 'hold' as const, sq: e.sq, worth }] : []),
        ...(satchel && !satchel.gone ? [satchel.held >= 0 ? (j.s.units[satchel.held].side === side ? { k: 'exit' as const, who: satchel.held, worth } : { k: 'deny' as const, u: satchel.held, obj: satchel.id, worth }) : { k: 'carry' as const, obj: satchel.id, worth }] : []),
        ...j.objs('chest').filter((o) => !o.gone).map((o) => ({ k: 'use' as const, obj: o.id, worth: j.coin / 2 })),
      ];
    },
  }, {
    id: R,
    rounds: 8,
    rules: [PROGRESS, INTRUDERS, `${FX}.rite`, `${FX}.grove-combat`],
    roles: { how: 'secret', names: ['Theft', 'Protection'], pve: 'Protection' },
    // 12445: opposite long edges.
    deploy: { zones: ['A', 'B'], word: 'long edge' },
    // 12461: in competitive play only who carries an objective leaves.
    exits: (s) => s.map.zones.x /* 11023, X1: whoever leaves by the way of the carriers may do so empty-handed */,
    objects: (a) => {
      // The Mother Tree is one marker on all of its squares, so that whoever stands beside any of them is beside it (12453).
      a.s.map = { ...a.s.map, marks: { ...a.s.map.marks, mothertree: treeCells(a.s) } };
      return [
        { at: 'mothertree', kind: 'marker', name: 'Mother Tree', acts: [`${TEND}#act.tend`] },
        { at: 'tot', key: 'totem', kind: 'objective', name: 'Heartwood Totem', primary: true, carry: `${STEAL}#act.pry`, cv: '6 * coin' },
        ...['c1', 'c2', 'c3'].map((at) => ({ at, kind: 'chest', name: 'Treasure Chest', rolls: { mode: 'dis' as const } })),
      ];
    },
    groups: () => [{ name: 'Old Growth Treant', awake: true, guard: 'ent', units: [{ m: TREANT, at: 'ent', key: 'treant', primary: true }] }],
    // 12459: the Blighted Intruders keep room under the limit of six.
    reserve: 1,
    random: [{ at: 'g1', x: { grove: 1 } }, { at: 'g2' }, { at: 'g3', x: { chest: 1 } }],
    ready: (a) => {
      groveLand(a.s);
      // 12441: within 8" of the Mother Tree and outside the Grove. 12443: within 3" of one outer Chest.
      gather(a, 'grove', (q, u) => gapFrom(a.s, q, u, treeCells(a.s)) > 6 && gapFrom(a.s, q, u, treeCells(a.s)) <= 8);
      const chests = a.s.objs.filter((o) => o.kind === 'chest').map((o) => o.sq), mark = a.mark('g3');
      const one = [...chests].sort((x, y) => distHalf(a.s.map.w, x, 1, mark, 1) - distHalf(a.s.map.w, y, 1, mark, 1))[0];
      gather(a, 'chest', (q, u) => gapFrom(a.s, q, u, [one]) <= 3);
    },
    clock: 'clock.swarm',
    judge: {
      out: 'half',
      done: (j) => protectedBy(j, 0),
      lost: (j) => (j.s.scen.g6done ? (ward(j.s, 0) >= 3 ? null : 'The ritual is complete without 3 Ward Steps.') : j.slain(TREANT) ? 'The Old Growth Treant has fallen.' : isForfeit(j.s, 0) ? 'The Ward Steps are forfeit.' : null),
      ends: (j) => (j.took('totem') >= 0 ? 'The Heartwood Totem has left the battlefield.' : j.s.scen.g6done ? 'The ritual is complete.' : null),
      winner: (j) => {
        const w = j.sides().filter((side) => stoleIt(j, side) || protectedBy(j, side));
        return w.length === 1 ? w[0] : null;
      },
      pay: (j) => {
        for (const side of j.sides()) {
          // 12453 and 12466: each Ward Step is worth (2 + 4 x APL) Coins once the ritual completes, and 3 of them bring as much again.
          if (j.role(side) !== 'Protection' || !j.s.scen.g6done || !ward(j.s, side)) continue;
          j.pay(side, ward(j.s, side) * j.coin, 'Ward Steps');
          if (ward(j.s, side) < 3) continue;
          j.pay(side, 3 * j.coin, 'The ritual is complete');
          lasting(j.s, { side: side as 0, who: 'each', ent: R, name: "Forest's Blessing", kind: 'primary', next: { k: 'luck', n: 1 } });
        }
        // 12467: a Treant who fell before the ritual was done, with the Totem still here, pays whoever dealt them the most, and not the killer.
        if (!j.slain(TREANT) || j.s.scen.g6done || j.took('totem') >= 0) return;
        const id = treant(j.s)!.id;
        for (const side of j.sides()) { const p = j.s.parties[side]!; p.coins = (p.coins as Coin[]).filter((c) => !(c.kind === 'cv' && c.u === id)); }
        const d = treantDamage(j, 0) - treantDamage(j, 1);
        if (!d) return;
        const to: Side = d > 0 ? 0 : 1;
        j.pay(to, 4 * j.coin, 'Old Growth Treant', 'cv');
        j.pay(to, 4 * j.coin, 'Most damage to the Old Growth Treant');
      },
      tie: (j, side) => treantDamage(j, side),
      progress: (j) => [
        { label: 'Ritual Progress', n: Number(j.s.scen.g6step ?? 0), of: 6 },
        ...j.sides().filter((side) => j.role(side) === 'Protection').map((side) => ({ label: 'Ward Steps', n: ward(j.s, side), of: 3, side })),
        ...(j.pve ? [] : j.sides().map((side) => ({ label: 'Damage to the Treant', n: treantDamage(j, side), side }))),
        ...j.sides().map((side) => ({ label: 'Coin Value', n: j.worth(side), side })),
      ],
    },
    goals: (j, side) => {
      const tree = j.obj('mothertree')!, totem = j.obj('totem'), shard = j.obj('shard'), worth = 6 * j.coin, theft = j.role(side) === 'Theft', guard = treant(j.s);
      const carried = (o: typeof totem, w: number) => (!o || o.gone ? [] : o.held < 0 ? [{ k: 'carry' as const, obj: o.id, worth: w }] : [j.s.units[o.held].side === side ? { k: 'exit' as const, who: o.held, worth: w } : { k: 'deny' as const, u: o.held, obj: o.id, worth: w }]);
      return [
        ...(!theft && !j.s.scen.g6done && ward(j.s, side) < 3 && !isForfeit(j.s, side) ? [{ k: 'use' as const, obj: tree.id, worth }] : []),
        // 12453: whoever harms the Treant forfeits the Ward Steps, and 12466: it has to live until the ritual is complete.
        ...(!theft && !j.s.scen.g6done && !isForfeit(j.s, side) && guard?.at === 'in' ? [{ k: 'spare' as const, u: guard.id, worth: 2 * worth }] : []),
        ...(!theft && j.pve && protectedBy(j, side) ? j.heroes(side).filter((h) => h.at === 'in').map((h) => ({ k: 'exit' as const, who: h.id, worth })) : []),
        // While the Totem lies at the Treant, it is taken from beside the Treant.
        ...(theft ? carried(totem, worth).map((g) => (g.k === 'carry' && guard && totemBeside(j.s) ? { ...g, by: cellsOf(j.s.map.w, guard.sq, guard.sz) } : g)) : []),
        // 12440: an attack on the Treant keeps the ritual from advancing in that round, and 12467: whoever deals them the most damage is paid when they fall.
        ...(theft && !j.s.scen.g6done && guard?.at === 'in' ? [{ k: 'kill' as const, u: guard.id, worth: (4 + (j.s.scen.g6hit !== j.s.round && j.s.scen.g6touched !== j.s.round && Number(j.s.scen.g6step ?? 0) + 9 - j.s.round >= 6 ? 2 : 0)) * j.coin }] : []),
        ...carried(shard, 2 * j.coin),
        ...j.objs('chest').filter((o) => !o.gone).map((o) => ({ k: 'use' as const, obj: o.id, worth: j.coin / 2 })),
      ];
    },
  }],
  fns: {
    g5guarded: (c: ECtx) => (guarded(c.s) ? 1 : 0),
    g5escorts: (c: ECtx, u: Uid) => (emissary(c.s)?.x?.with === u ? 1 : 0),
    g5free: (c: ECtx) => (emissary(c.s)?.x?.freed ? 1 : 0),
    g5opposes: (c: ECtx, u: Uid) => { const l = guideOf(c.s); return l && l.side !== c.s.units[u].side ? 1 : 0; },
    g6apart: (c: ECtx) => (totemBeside(c.s) ? 0 : 1),
    g6beside: (c: ECtx, u: Uid) => { const t = treant(c.s), x = c.s.units[u]; return t && t.at === 'in' && distHalf(c.s.map.w, x.sq, x.sz, t.sq, t.sz) <= 2 ? 1 : 0; },
    g6lies: (c: ECtx) => { const o = obj(c.s, 'totem'); return o && !o.gone && o.held < 0 ? 1 : 0; },
    g6fury: (c: ECtx) => (c.s.scen.g6fury ? 1 : 0),
    g6forfeit: (c: ECtx, u: Uid) => (isForfeit(c.s, c.s.units[u].side) ? 1 : 0),
    g6done: (c: ECtx) => (c.s.scen.g6done ? 1 : 0),
    g6land: (c: ECtx) => around(c.s, radius(c.s)),
    g6inGrove: (c: ECtx, u: Uid) => (u >= 0 && inGrove(c.s, c.s.units[u]) ? 1 : 0),
    g6subject: (c: ECtx, u: Uid) => (groveSubject(c.s, c.s.units[u]) ? 1 : 0),
    g5inCamp: (c: ECtx, u: Uid) => (u >= 0 && c.s.units[u].at === 'in' && campCells(c.s).some((q) => distHalf(c.s.map.w, q, 1, c.s.units[u].sq, c.s.units[u].sz) <= 8) ? 1 : 0),
    g6slows: (c: ECtx, u: Uid) => (u >= 0 && groveSlows(c.s, c.s.units[u]) ? 1 : 0),
    g6due: (c: ECtx) => (c.s.scen.g6due !== undefined && c.s.round >= Number(c.s.scen.g6due) ? 1 : 0),
  },
  ops: {
    /** 12365: more than half of the placed Clues are deciphered: the Reeve, and the Emissary beside them. */
    g5decipher(g, f) {
      const c = f.v.c as Ctx, s = g.s, o = s.objs[c.names?.obj as number];
      o.x = { ...o.x, read: 1 };
      o.name = 'Clue (deciphered)';
      delete o.acts;
      touch(s);
      const clues = cluesOf(s);
      if (s.scen.g5found || clues.filter((x) => x.x?.read).length * 2 <= clues.length) return g.pop();
      s.scen.g5found = 1;
      g.emit('note', { k: 'text', text: 'The Bandit Camp is found.' });
      return g.pop({ names: { found: 1 } });
    },
    g5camp(g) {
      g.drop();
      const s = g.s, cs = s.map.zones.campc;
      // Not a reinforcement that a party could ignore (15452): the scenario's own Monster.
      reinforce(g, { key: 'reeve', units: [{ m: REEVE, n: 1 }], sq: cs[0], name: 'Forest-Road Reeve', awake: true, guard: cs[0], cv: true, asked: true });
      const r = reeve(s);
      placeNpc(g, { m: EMISSARY, at: r && r.at === 'in' ? r.sq : cs[0], key: 'emissary', worth: 3 * (2 + 4 * s.apl), rules: [GUARDED, FREED, CONTEST, SATCHEL] });
    },
    /** 12367: an escort ends when the Reeve comes within 3", and the Emissary has to be freed anew. */
    g5watch(g, f) {
      const s = g.s, e = emissary(s), c = f.v.c as Ctx, mover = s.units[c.self];
      g.drop();
      if (!e || e.at !== 'in') return;
      // Whoever is about to leave has the Emissary with them at the last square, before the step over the edge.
      const way = mover ? moving(s, mover) : undefined, last = !!way?.exit && way.i === way.path.length - 1;
      if (mover && e.x?.with === mover.id && (last || (f.v.a as { edge?: number } | undefined)?.edge)) toEdge(g, mover, e);
      // 12367, R-327: a Reeve whom forced movement carries past them, or an Emissary carried past the Reeve, has been within 3" on the way.
      const r = reeve(s), near = !!r && r.at === 'in' && r.hp > 0 && (mover === r || mover === e) && wayOf(mover, c.e).some((sq) => { const o = mover === r ? e : r; return distHalf(s.map.w, sq, mover.sz, o.sq, o.sz) <= 6; });
      if (!near && !guarded(s)) return;
      if (e.x?.freed) { e.x = { ...e.x, freed: 0 }; touch(s); }
      unled(g, e);
    },
    /** Where the Emissary stands as their escort sets out. */
    g5from(g, f) { const s = g.s, e = emissary(s); g.drop(); if (e && e.x?.with === (f.v.c as Ctx).self) e.x = { ...e.x, from: e.sq }; },
    /** 12369. */
    g5freed(g, f) {
      const s = g.s, e = emissary(s), c = f.v.c as Ctx, r = reeve(s);
      g.drop();
      // Defeated, or ending their activation more than 3" from the Emissary.
      if (!e || e.at !== 'in' || e.x?.freed || (!(f.v.a as { fallen?: number } | undefined)?.fallen && (s.units[c.self] !== r || guarded(s)))) return;
      e.x = { ...e.x, freed: 1 }; touch(g.s);
      g.emit('note', { k: 'text', u: e.id, text: 'The Emissary is Freed.' });
    },
    /** 12371: at the end of a Hero's activation, may they take over at the start of the next one? */
    g5claim(g, f) {
      const s = g.s, u = s.units[(f.v.c as Ctx).self], e = emissary(s), l = guideOf(s);
      g.drop();
      if (!u) return;
      const near = (x: Unit): boolean => !!e && x.at === 'in' && gap(s, x, e) <= 2;
      const yes = !!e && e.at === 'in' && !!l && l.side !== u.side && near(u) && !near(l);
      if (yes || u.x?.g5claim) { u.x = { ...u.x, g5claim: yes ? 1 : 0 }; touch(s); }
    },
    g6touch(g, f) { const s = g.s, u = s.units[(f.v.c as Ctx).self]; g.drop(); if (!u || u.kind !== 'hero') return; s.scen.g6touched = s.round; forfeit(g, u); fury(g); touch(s); },
    g6attacked(g, f) { const s = g.s, c = f.v.c as Ctx, by = s.units[(f.v.a as { by?: number } | undefined)?.by ?? c.by]; g.drop(); s.scen.g6hit = s.round; if (by) forfeit(g, by); fury(g); touch(s); },
    g6take(g, f) { const s = g.s, u = s.units[(f.v.c as Ctx).self], o = obj(s, 'totem'); g.drop(); if (o && !o.gone && o.held < 0) takeObj(g, u, o); },
    /** 12449: a quiet round. */
    g6round(g) {
      const s = g.s, t = treant(s), o = obj(s, 'totem');
      // Whoever still carries the Totem carries it in the next round too, even if they lose it there.
      if (o && !o.gone && o.held >= 0) s.scen.g6touched = s.round + 1;
      if (!t || t.hp <= 0 || s.scen.g6hit === s.round || s.scen.g6touched === s.round || !o || o.held >= 0 || !totemBeside(s)) return g.pop();
      // 12432: the Fury ends in every such round, also once the ritual is complete and the party is still on its way out.
      if (s.scen.g6fury) { s.scen.g6fury = 0; touch(s); g.emit('note', { k: 'text', u: t.id, text: s.scen.g6done ? "Guardian's Fury ends." : "Guardian's Fury ends, and the Treant resumes the ritual." }); }
      if (s.scen.g6done) return g.pop();
      const n = Number(s.scen.g6step ?? 0) + 1;
      s.scen.g6step = n;
      g.emit('note', { k: 'text', text: `Ritual Progress: ${n} of 6.` });
      if (n === 3) {
        const tree = treeCells(s), G = G2(s);
        const more = around(s, 8).filter((q) => !tree.includes(q) && G.type[q] === 0);
        s.patches.push({ id: s.nextId++, cells: more, name: 'Sacred Grove', type: 1, addTags: TAG.natural });
        s.terrKey = terrKeyOf(s); moved(s);
        groveLand(s);
      }
      if (n >= 6) { s.scen.g6wards = [0, 1].map((x) => (isForfeit(s, x) ? 0 : wardTally(s, x as Side))); s.scen.g6done = 1; }
      touch(s);
      return g.pop({ names: { mid: n === 3 ? 1 : 0 } });
    },
    g6ground(g, f) { const s = g.s, u = s.units[(f.v.c as Ctx).self], off = (f.v.a as { off?: number } | undefined)?.off; g.drop(); groveLand(s); groveGround(s, off ? undefined : u); },
    g6entry(g, f) {
      const s = g.s, u = s.units[(f.v.c as Ctx).self], k = (f.v.a as { v: number }).v;
      g.drop();
      if (!u || (u.x?.grove ?? 0) === k) return;
      u.x = { ...u.x, grove: k }; touch(s);
      if (u.acting) groveGround(s, u);
      // Whoever passes has entered no Difficult Terrain: the additional movement of this step is theirs again.
      const a = moving(s, u), was = a?.trail.at(-2) as Sq | undefined;
      if (k !== 1 || !a?.info || was === undefined || a.trail.at(-1) !== u.sq) return;
      const m = { ...moverOf(s, u, a.mode, { speed: a.max }), sq: was, z: G2(s).elev[was] }, plain = verifyPath(G2(s), occ(s), m, [[a.info.sq, a.info.how]], a.max);
      if (!plain.ok) return;
      const back = Math.max(0, a.info.cost - plain.cost);
      a.left += back; a.spent -= back; a.grove = 1;
    },
    /** The way was declared as if all of the Grove were Difficult Terrain. Whoever passed the Check goes on with the movement that is left. */
    g6on(g, f) {
      const s = g.s, u = s.units[(f.v.c as Ctx).self], a = u ? moving(s, u) : undefined;
      if (f.step > 0 || !a?.grove || a.stop || a.steps || a.left < 2 || u.at !== 'in' || u.hp <= 0) return g.pop();
      delete a.grove;
      f.step = 1;
      g.push('walk', { u: u.id, mode: a.mode, d: a.left, ...(a.move ? { move: 1 } : {}), ...(a.act ? { act: 1 } : {}), ...(a.noReflex ? { noReflex: 1 } : {}), by: a.by ?? -1, title: `The Sacred Grove lets you pass: up to ${Math.floor(a.left / 2)}" more`, ent: R });
    },
    g6sent(g) { g.drop(); delete g.s.scen.g6due; },
  },
  specs: {
    // One trigger for each moment, so that nobody is ever asked which of the scenario's own effects comes first.
    [`${FX}.road`]: {
      name: 'The forest road',
      on: [
        // 12359: Group 3 wakes when combat occurs in the Camp or within 4" of it.
        { at: 'attackDeclared', who: 'any', if: "tgt >= 0 && enemy(self, tgt) && !tgt.thing && (fn('g5inCamp', self) || fn('g5inCamp', tgt))", do: [{ op: 'wake', who: 'group:camp' }] },
        // 11114: "resolves a harmful Power against an enemy": a Power (or a scroll) that reaches an enemy, from inside or outside, and not one that fails its Casting Check or reaches nobody. `aimed` comes once for each target of an attack too.
        { at: 'aimed', who: 'any', if: "by >= 0 && (e('kind') == 'attack' || (e('kind') == 'power' || e('kind') == 'scroll') && atk.harmful) && enemy(self, by) && !self.thing && (fn('g5inCamp', self) || fn('g5inCamp', by))", do: [{ op: 'wake', who: 'group:camp' }] },
        { at: 'damaged', who: 'any', if: "by >= 0 && enemy(self, by) && !self.thing && (fn('g5inCamp', self) || fn('g5inCamp', by))", do: [{ op: 'wake', who: 'group:camp' }] },
        ...(['moveStep', 'forcedEnd', 'teleported', 'placed'] as const).map((at) => ({ at, who: 'any' as const, do: [{ op: 'custom' as const, fn: 'g5watch' }] })),
        { at: 'moveStart', who: 'any', do: [{ op: 'custom', fn: 'g5from' }] },
        { at: 'moveEnd', who: 'any', do: [{ op: 'custom', fn: 'g5watch', a: { edge: 1 } }] },
        // 12367 to 12371: Guarded, then Freed, then who may take over.
        { at: 'actEnd', who: 'any', do: [{ op: 'custom', fn: 'g5watch' }, { op: 'custom', fn: 'g5freed' }, { op: 'custom', fn: 'g5claim' }] },
        { at: 'zeroAfter', who: 'any', if: `self.key == '${REEVE}'`, do: [{ op: 'custom', fn: 'g5freed', a: { fallen: 1 } }] },
      ],
    },
    [CLUES]: {
      name: 'Deciphering Clues',
      acts: [{ id: 'decipher', name: 'Decipher the Clue', cost: { ap: 1 }, interact: true, harmful: false, if: "self.hero && self.contests && !o('read')", needs: [["!o('read')", "This Clue is deciphered already."]], do: [
        { op: 'check', who: 'self', ab: 'INT', about: 'clue', pass: [{ op: 'custom', fn: 'g5decipher' }, { op: 'if', if: "n('found')", then: [{ op: 'custom', fn: 'g5camp' }] }] },
      ] }],
    },
    [GUARDED]: {
      name: 'Emissary, Guarded',
      mods: ['noMove', 'noForced', 'noTeleport'].map((q) => ({ q: q as 'noMove', if: `self.key == '${EMISSARY}' && fn('g5guarded')` })),
    },
    // 12369 asks only for a Freed Emissary, so an ally may take over at any time. Whoever opposes the escort needs 12371.
    [FREED]: {
      name: 'Emissary, Freed',
      acts: [{ id: 'g5escort', name: 'Begin escorting', for: 'other', interact: true, cost: { ap: 1 }, harmful: false, if: "self.hero && self.contests && fn('g5free') && !fn('g5guarded') && tgt.guide != self.id && !fn('g5opposes', self)", needs: [["fn('g5free') && !fn('g5guarded')", "The Forest-Road Reeve guards the Emissary. Defeat them, or draw them more than 3\" away."], ["tgt.guide != self.id", "They lead the Emissary already."]], do: [{ op: 'escort', who: 'tgt', with: 'self' }] }],
    },
    [CONTEST]: {
      name: 'Escorting, Contested Control',
      acts: [{ id: 'g5take', name: 'Take over the escort', for: 'other', interact: true, cost: { ap: 1 }, harmful: false, if: "self.hero && self.contests && self.x('g5claim') && self.spent == 0 && tgt.guide >= 0 && fn('g5opposes', self) && !fn('g5guarded')", do: [{ op: 'escort', who: 'tgt', with: 'self' }] }],
    },
    [SATCHEL]: {
      name: 'Diplomatic Satchel',
      on: [{ at: 'zeroAfter', if: `self.key == '${EMISSARY}'`, once: 'adventure', do: [{ op: 'object', how: 'place', at: 'sq:self', kind: 'objective', key: 'satchel', name: 'Diplomatic Satchel', carry: true, cv: '6 * coin', pass: true, x: { primary: 1 } }] }],
    },
    [`${REEVE}.target-priority`]: { mods: [{ q: 'priority', v: 1, if: "tgt.hero && (fn('g5escorts', tgt) || tgt.busy('g5escort') || tgt.busy('g5take'))" }] },
    // D-881: a Group that is Resting obeys too, and all of them go toward the Reeve's own Primary Target.
    [`${REEVE}.brutal-order`]: {
      name: 'Brutal Order',
      on: [{ at: 'actStart', once: 'adventure', if: "self.primary >= 0 && count('allies', self, 6, it.tag('bandit')) > 0", do: [
        { op: 'pickUnits', from: { t: 'unit', who: 'ally', range: 6, if: "tgt.tag('bandit')" }, as: 'lead', title: 'Brutal Order', random: true },
        { op: 'each', of: "allies(self, 99, it.group == $lead.group)", do: [{ op: 'move', who: 'tgt', d: 'tgt.spd', toward: 'self.primary' }] },
      ] }],
    },

    /* ------------------------------------------------------- the rite */
    [`${FX}.rite`]: {
      name: 'The Old Growth',
      // 12410: Difficult Terrain only for each Hero whom it concerns, in whosever activation they move.
      mods: [{ q: 'ignoreTerrain', v: 'web', if: "!fn('g6slows', self)" },
        // R-331: it tests whoever enters.
        { q: 'barred', type: 'hazard', if: "fn('g6subject', self) && !self.x('grove')", cells: "fn('g6land')" }],
      on: [
        // 12410: Difficult Terrain for a Hero who is no Druid and no Ranger, unless they pass a SPI Check as they enter.
        { at: 'actStart', who: 'any', do: [{ op: 'custom', fn: 'g6ground' }] },
        { at: 'actEnd', who: 'any', do: [{ op: 'custom', fn: 'g6ground', a: { off: 1 } }] },
        ...(['moveStep', 'forcedEnd', 'teleported'] as const).flatMap((at) => [
          { at, who: 'any' as const, if: "fn('g6subject', self) && !fn('g6inGrove', self)", do: [{ op: 'custom' as const, fn: 'g6entry', a: { v: 0 } }] },
          { at, who: 'any' as const, if: "fn('g6subject', self) && fn('g6inGrove', self) && !self.x('grove') && !self.flying", do: [{ op: 'check' as const, who: 'self', ab: 'SPI' as const, pass: [{ op: 'custom' as const, fn: 'g6entry', a: { v: 1 } }], fail: [{ op: 'custom' as const, fn: 'g6entry', a: { v: 2 } }] }] },
        ]),
        { at: 'moveEnd', who: 'any', if: "fn('g6subject', self)", do: [{ op: 'custom', fn: 'g6on' }] },
        // 12432, D-887: attacked with a real attack, or the Totem is touched.
        { at: 'aimed', who: 'any', if: `self.key == '${TREANT}' && atk.attack`, do: [{ op: 'custom', fn: 'g6attacked' }] },
        { at: 'pickedUp', who: 'any', if: "self.hero && self.bears('totem')", do: [{ op: 'custom', fn: 'g6touch' }] },
      ],
    },
    // 12441: Group 1 "Becomes Awake if combat occurs within the Sacred Grove" (11114). A rule of its own, apart from what counts as an attack on the Treant (D-887).
    [`${FX}.grove-combat`]: {
      name: 'Combat in the Sacred Grove',
      on: [
        { at: 'attackDeclared', who: 'any', if: "tgt >= 0 && enemy(self, tgt) && !tgt.thing && (fn('g6inGrove', self) || fn('g6inGrove', tgt))", do: [{ op: 'wake', who: 'group:grove' }] },
        // 11114: "resolves a harmful Power against an enemy": a Power (or a scroll) that reaches an enemy, from inside or outside, and not one that fails its Casting Check or reaches nobody. `aimed` comes once for each target of an attack too.
        { at: 'aimed', who: 'any', if: "by >= 0 && (e('kind') == 'attack' || (e('kind') == 'power' || e('kind') == 'scroll') && atk.harmful) && enemy(self, by) && !self.thing && (fn('g6inGrove', self) || fn('g6inGrove', by))", do: [{ op: 'wake', who: 'group:grove' }] },
        { at: 'damaged', who: 'any', if: "by >= 0 && enemy(self, by) && !self.thing && (fn('g6inGrove', self) || fn('g6inGrove', by))", do: [{ op: 'wake', who: 'group:grove' }] },
      ],
    },
    [PROGRESS]: {
      name: 'Ritual Progress',
      on: [{ at: 'roundEnd', do: [
        { op: 'custom', fn: 'g6round' },
        { op: 'each', if: "n('mid')", of: "heroes()", do: [{ op: 'heal', to: 'tgt', roll: '1d6', if: "fn('g6inGrove', tgt)" }] },
      ] }],
    },
    [TEND]: {
      name: 'Tend the Rite',
      acts: [{ id: 'tend', name: 'Tend the Rite', cost: { ap: 2 }, interact: true, harmful: false, if: "self.hero && self.contests && fn('role', 'Protection') && !fn('g6forfeit', self) && !fn('g6done')", needs: [["fn('role', 'Protection')", "Only the party with the role Protection does this."], ["!fn('g6forfeit', self)", "Your party attacked the Old Growth Treant or touched the Totem, and gains no more Ward Steps."], ["!fn('g6done')", "The ritual is over."]], caps: [{ n: 1, per: 'party round', key: 'ward' }, { n: 3, per: 'party', key: 'ward' }], do: [
        { op: 'check', who: 'self', ab: 'SPI', pass: [{ op: 'tally', key: 'ward' }] },
      ] }],
    },
    [SHARD]: {
      name: 'Living Heartwood Shard',
      on: [
        { at: 'zeroAfter', once: 'adventure', do: [{ op: 'object', how: 'place', at: 'sq:self', kind: 'objective', key: 'shard', name: 'Living Heartwood Shard', carry: true, cv: '2 * coin', pass: true }] },
      ],
    },
    [STEAL]: {
      name: 'Stealing the Totem',
      acts: [{ id: 'pry', name: 'Pry the Totem loose', cost: { ap: 3 }, interact: true, harmful: false, if: "self.hero && self.contests && (fn('g6apart') || fn('g6beside', self))", do: [
        { op: 'custom', fn: 'g6touch' },
        { op: 'check', who: 'self', ab: 'STR', pass: [{ op: 'custom', fn: 'g6take' }] },
      ] }],
    },
    // "A Hero adjacent to the Treant" who does not stand beside the Totem itself.
    [`${FX}.pry`]: {
      name: 'The Totem at the Treant',
      acts: [{ id: 'g6pry', name: 'Pry the Totem loose', for: 'other', interact: true, cost: { ap: 3 }, harmful: false, if: "self.hero && self.contests && fn('g6lies') && !fn('g6apart')", do: [
        { op: 'custom', fn: 'g6touch' },
        { op: 'check', who: 'self', ab: 'STR', pass: [{ op: 'custom', fn: 'g6take' }] },
      ] }],
    },
    [INTRUDERS]: {
      name: 'Blighted Intruders',
      on: [{ at: 'monsterPhaseStart', if: "fn('g6due')", do: [
        { op: 'custom', fn: 'g6sent' },
        { op: 'arrive', random: true, key: 'intruders', name: 'Blighted Intruders', at: 'obj:mothertree', within: 3, hostile: 'all' },
      ] }],
    },
    [`${TREANT}.performing-ritual`]: {
      name: 'Performing Ritual',
      on: [
        // The rule that pries the Totem, and the Shard that they drop, speak from the Treant.
        { at: 'battleStart', do: [{ op: 'grant', to: 'self', rule: `${FX}.pry`, until: 'adventure' }, { op: 'grant', to: 'self', rule: SHARD, until: 'adventure' }] },
        { at: 'actStart', if: "!fn('g6fury')", do: [{ op: 'endAct', who: 'self' }] },
      ],
    },
    [`${TREANT}.guardians-fury`]: { name: "Guardian's Fury" },
    [`${TREANT}.target-priority`]: { mods: [{ q: 'priority', v: 1, if: "fn('g6fury') && tgt.hero && (tgt.bears('totem') || tgt.busy('totem') || tgt.busy('g6pry'))" }] },
    [`${TREANT}.multi-attack`]: { multi: [{ if: `has(self, '${FX}.snared')`, seq: [{ nat: `${TREANT}.branch-slam`, n: 1 }] }, {}] },
    // It targets, so whoever is Hidden or out of sight is no such enemy (1890, 7681).
    [`${TREANT}.root-snare`]: {
      name: 'Root Snare',
      on: [{ at: 'actStart', if: "fn('g6fury') && count('enemies', self, 8, !it.immobilized && perceives(self, it)) > 0", do: [
        { op: 'grant', to: 'self', rule: `${FX}.snared`, until: 'curActEnd' },
        { op: 'cond', to: 'nearest(enemies(self, 8, !it.immobilized && perceives(self, it)))', c: 'immobilized' },
      ] }],
    },
    [`${FX}.snared`]: { name: 'A Branch Slam given up' },
    // 12435. All the forest and undergrowth of the board is natural ground.
    [`${TREANT}.plant-stride`]: { name: 'Plant Stride', mods: [{ q: 'ignoreTerrain', v: 'natural' }] },
  },
  numbers: {
    [`${FX}.road`]: '4" is 12359.',
    [SATCHEL]: '6 x coin is the Satchel as it is placed (12329).',
    [`${REEVE}.brutal-order`]: '99: any distance, for the rest of the Group and for whom they make toward.',
  },
} satisfies ScenarioFile;
