// The Quake (13062) and The Undermarches Outpost Raid (13127), with their Monsters. Every number is a line of the manuscript.
import { take, type G } from '../engine/core.ts';
import type { ECtx } from '../engine/expr.ts';
import { ctx, NOISE, type Ctx } from '../engine/flow.ts';
import { canPlace, cellsOf as spaceOf, distHalf, terrKeyOf } from '../engine/geom.ts';
import { wakeGroup } from '../engine/move.ts';
import { placeAt } from '../engine/place.ts';
import { levelAt } from '../engine/move.ts';
import { moved, touch } from '../engine/query.ts';
import { G2, hasLos, losToSq, occ, on, unseen } from '../engine/space.ts';
import { isEnemy } from '../engine/unit.ts';
import { TAG, T_BLOCKING, T_COVER, type Frame, type Side, type Sq, type State, type TargetSpec, type Uid, type Unit } from '../engine/types.ts';
import { placements } from '../monsters/area.ts';
import { choose, settle } from '../monsters/target.ts';
import { generate, setupChoices, turned, type SideName } from '../setup/mapgen.ts';
import { T } from './data.ts';
import { setMap } from './ground.ts';
import { wayOf } from './objects.ts';
import type { Goal, ScenarioFile } from './types.ts';

const Q = 'scn.undermarches-3', R = 'scn.undermarches-4', FX = 'fx.scn-undermarches-2';
const ROCK = 'mon.rock-elemental-guardian', ELF = 'mon.outpost-commander-deep-elf', DWARF = 'mon.outpost-commander-dwarf-commander', GUARDS = 'mon.elite-guard';
const EDGES: Record<string, string> = { N: 'The northern edge', E: 'The eastern edge', S: 'The southern edge', W: 'The western edge' };

/* ------------------------------------------------------------- The Quake */

/** The board turned so that the Main Exit lies on the edge that the winner of the Setup Roll-off named (13082). */
function faceExit(s: State, to: SideName): void {
  const spec = T.maps.get(Q) as unknown as Parameters<typeof generate>[0];
  const was = generate(spec, s.opts.seed, { size: s.opts.size as 1 | 2 | 3 | 4, mode: s.opts.mode }), now = turned(spec, was, { exit: to });
  if (now !== was) setMap(s, { ...now.map, id: `${now.map.id}:${to}`, climate: s.map.climate });
}
const cellsOf = (s: State, id: string): Sq[] => s.map.features.find((f) => f.id === id)?.cells ?? [];
const beams = (s: State): string[] => s.map.features.filter((f) => f.sem?.includes('beam') && !((s.scen.fallen ?? []) as string[]).includes(f.id)).map((f) => f.id);
const edgeIds = ['cw', 'ce'];
const openEdges = (s: State): string[] => (s.scen.opened ?? []) as string[];
/** Every open Exit: the Main Exit until it falls, and whatever has been opened. */
const exitSquares = (s: State): Sq[] => [...(s.scen.mainShut ? [] : s.map.zones.mx ?? []), ...openEdges(s).flatMap((id) => cellsOf(s, id))];
function patch(s: State, cells: Sq[], name: string, x: { type?: 0 | 3; addTags?: number }, g: G): void {
  s.patches.push({ id: g.id(), cells, name, ...x });
  s.terrKey = terrKeyOf(s); moved(s); touch(s);
}
function openEdge(g: G, id: string, why: string): void {
  const s = g.s;
  s.scen.opened = [...openEdges(s), id];
  patch(s, cellsOf(s, id), 'Exit', { type: 0 }, g);
  g.emit('note', { k: 'text', text: why });
}
/** Which of the two edges lies farther west or north, for its name. */
const edgeName = (s: State, id: string): string => {
  const c = cellsOf(s, id), w = s.map.w;
  return c.every((q) => q % w === c[0] % w) ? (c[0] % w === 0 ? 'western' : 'eastern') : c[0] < w ? 'northern' : 'southern';
};
const mined = (s: State): number => s.objs.filter((o) => o.kind === 'vein' && o.x?.mined).length;
const veins = (s: State): number => s.objs.filter((o) => o.kind === 'vein').length;

/* ------------------------------------------------------- The Outpost Raid */

const towerCells = (s: State): Sq[] => s.map.features.filter((f) => f.sem?.includes('tower')).flatMap((f) => f.cells);
const heroesUp = (s: State): Unit[] => s.units.filter((u) => u.kind === 'hero' && on(u));
/** The enemies whom the Commander sees within 10". */
const inSight = (s: State, u: Unit): Unit[] => s.units.filter((x) => on(x) && !x.x?.inert && x.kind !== 'thing' && isEnemy(s, u, x) && !unseen(s, u, x) && distHalf(s.map.w, u.sq, u.sz, x.sq, x.sz) <= 20 && hasLos(s, u, x));
const VEIL: TargetSpec = { t: 'area', shape: { burst: 3 }, range: 10, hits: 'enemy' } as TargetSpec;
const veilSpots = (s: State, u: Unit, c: Ctx) => placements(s, u, VEIL, c, [], true).filter((x) => x.foes.length >= 2);

export default {
  batch: 'scn-undermarches-2',
  source: '13062-13231',
  scenarios: [{
    id: Q,
    rounds: 7,
    rules: [`${FX}.quake`],
    // 13109: both parties in the central Safe Zone, and no Hero within 3" of an opposing Hero.
    deploy: { zones: ['s'], word: 'Safe Zone', by: 'same', gap: 3.5 },
    // 13082: the party that won the Setup Roll-off names the Main Exit.
    choices: [{ key: 'exit', title: 'Which battlefield edge is the Main Exit?', who: 'winner', options: (a) => setupChoices(T.maps.get(Q) as never).find((c) => c.id === 'exit')!.options!.map((x) => ({ id: x, label: EDGES[x] })) }],
    // 13121: the Main Exit while it stands, and whatever an aftershock or the Emergency Clearance has opened.
    exits: (s) => { const l = exitSquares(s); return l.length ? l : null; },
    objects: (a) => {
      faceExit(a.s, a.choice('exit') as SideName);
      // 13084, and 10.6.9 for the Veins.
      return [
        ...a.scaledMarks('v').map((at) => ({ at, kind: 'vein', name: 'Gemstone Vein', primary: true, acts: [`${FX}.vein#act.mine`], x: { pass: true } })),
        { at: 'c1', kind: 'chest', name: 'Treasure Chest', rolls: { n: 1 } },
      ];
    },
    // 13102: the Guardian comes later, and keeps room under the six.
    reserve: 1,
    random: [{ at: 'g1' }, { at: 'g2' }],
    clock: 'clock.collapse',
    judge: {
      out: 'half',
      done: (j) => j.extracted('gem', 0).length >= Math.ceil(veins(j.s) / 2),
      lost: (j) => {
        const left = veins(j.s) - mined(j.s) + j.objs('gem').filter((o) => !o.gone || o.x?.out).length;
        return left < Math.ceil(veins(j.s) / 2) ? 'Too few Gemstone Clusters can still be extracted.' : null;
      },
      // 13123.
      ends: (j) => (mined(j.s) >= veins(j.s) && j.anyFled() ? 'Every Gemstone Cluster has been mined, and all surviving Heroes of a party have escaped.' : null),
      total: (j, side) => j.worth(side, 'objective'),
      // 13125: the Coin Value from all other sources.
      met: (j, side) => j.worth(side, 'objective') > 0,
      tie: (j, side) => j.worth(side) - j.worth(side, 'objective'),
      progress: (j) => [
        // 13078: once enough Clusters are out, the other Veins are no open step.
        { label: 'Gemstone Clusters mined', n: mined(j.s), ...(j.pve && j.extracted('gem', 0).length >= Math.ceil(veins(j.s) / 2) ? {} : { of: veins(j.s) }) },
        { label: 'Unstable Support Beams standing', n: beams(j.s).length },
        ...j.sides().map((side) => ({ label: 'Gemstone Clusters extracted', n: j.extracted('gem', side).length, ...(j.pve ? { of: Math.ceil(veins(j.s) / 2) } : {}), side })),
        ...(j.pve ? [{ label: 'Heroes extracted', n: j.out(0).length, of: j.need }] : []),
        ...j.sides().map((side) => ({ label: 'Coin Value', n: j.worth(side), side })),
      ],
    },
    goals: (j, side): Goal[] => {
      const worth = 5 * j.coin, rock = j.foes(ROCK).find(on);
      return [
        ...j.objs('vein').filter((o) => !o.gone && !o.x?.mined).map((o) => ({ k: 'use' as const, obj: o.id, worth })),
        ...j.objs('gem').filter((o) => !o.gone).flatMap((o): Goal[] => {
          const b = j.bearer(o.key!);
          return b?.side === side ? [{ k: 'exit', who: b.id, worth }] : [{ k: b ? 'deny' : 'carry', obj: o.id, ...(b ? { u: b.id } : {}), worth }];
        }),
        ...(mined(j.s) >= veins(j.s) ? j.heroes(side).filter((h) => h.at === 'in' && !h.carry.length).map((h): Goal => ({ k: 'exit', who: h.id, worth: j.coin })) : []),
        ...j.objs('chest').filter((o) => !o.gone).map((o) => ({ k: 'use' as const, obj: o.id, worth: j.coin })),
        ...(rock ? [{ k: 'kill' as const, u: rock.id, worth: j.coin }] : []),
      ];
    },
  }, {
    id: R,
    rounds: 8,
    rules: [`${R}.alarm-system`, `${R}.reinforcements`],
    // 13212: opposite corner zones.
    deploy: { zones: ['A', 'B'], word: 'corner' },
    // 13222: only the Plans need to be carried out, over any edge.
    exits: (s, u) => (s.opts.mode === 'pve' || u.carry.some((i) => s.objs[i].key === 'plans') ? s.map.zones.x : null),
    objects: (a) => {
      // 13157: the faction is settled before anything is placed.
      a.s.scen.faction = a.roll('1d2', 'Outpost faction: 1 Deep Elf, 2 Dwarf Commander');
      return [
        { at: 'pl', key: 'plans', kind: 'objective', name: 'Battle Plans', carry: `${R}.retrieving-the-battle-plans#act.take`, cv: '4 * coin', primary: true, x: { pass: true } },
        ...['c1', 'c2'].map((at) => ({ at, kind: 'chest', name: 'Treasure Chest', rolls: { n: 1, mode: 'dis' as const } })),
      ];
    },
    // 13205: the Commander in the Tent, and a Guard on each of two Towers. One heading, one Group.
    groups: (a) => [{
      name: 'Outpost Commander', awake: true, guard: 'cmd',
      units: [{ m: a.s.scen.faction === 1 ? ELF : DWARF, at: 'cmd', key: 'commander', primary: true }, { m: GUARDS, at: 'gd1' }, { m: GUARDS, at: 'gd2' }],
    }],
    // 13209 and 13210: the second is placed by a party, at least 8" from every deployment zone (11113, R-264).
    random: [{ at: 'g1', x: { passage: 1 } }, { at: 'g2', place: { min: [['zone', 8]] } }],
    // 13220: the reinforcements keep room under the six.
    reserve: 1,
    clock: 'clock.pursuit',
    // 13199: the Guards have the Commander's AV less 1, and the Commander's SPD, and belong to the same faction.
    ready: (a) => {
      const c = a.s.units.find((u) => u.x?.key === 'commander')!;
      for (const u of a.s.units) if (u.key === GUARDS) { u.av = c.av - 1; u.spd = c.spd; u.tags.push(a.s.scen.faction === 1 ? 'deep-elf' : 'dwarf'); }
    },
    judge: {
      out: 'half',
      done: (j) => j.took('plans') === 0 && j.slain('commander'),
      lost: (j) => (j.lostObj('plans') ? 'The Battle Plans are lost.' : null),
      ends: (j) => (j.took('plans') >= 0 && j.slain('commander') ? 'The Battle Plans have been escaped with, and the Commander is defeated.' : null),
      // 13227 and 13228. The layer pays the Commander's CV to whoever defeats them.
      pay: (j) => {
        if (j.pve) return;
        const p = j.took('plans'), k = j.slain('commander') ? j.killer('commander') : -1;
        if (p >= 0 && !j.slain('commander')) j.pay(p as Side, 3 * j.coin, 'The Battle Plans, with the Commander alive');
        if (k >= 0 && k !== p) j.pay(k as Side, 2 * j.coin, 'The Outpost Commander is defeated');
      },
      // 13231.
      met: (j, side) => j.took('plans') === side && j.slain('commander') && j.killer('commander') === side,
      tie: (j, side) => j.worth(side, 'cv'),
      progress: (j) => [
        { label: 'The Outpost Commander is defeated', n: j.slain('commander') ? 1 : 0, of: 1 },
        ...(j.pve ? [{ label: 'The Battle Plans are extracted', n: j.took('plans') === 0 ? 1 : 0, of: 1 }, { label: 'Heroes extracted', n: j.out(0).length, of: j.need }] : []),
        ...j.sides().map((side) => ({ label: 'Coin Value', n: j.worth(side), side })),
      ],
    },
    goals: (j, side): Goal[] => {
      const foe = j.foes('commander').find(on), o = j.obj('plans'), b = j.bearer('plans'), worth = 4 * j.coin;
      return [
        ...(foe ? [{ k: 'kill' as const, u: foe.id, worth: 4 * j.coin }] : []),
        ...(o && !o.gone ? [b?.side === side ? { k: 'exit' as const, who: b.id, worth } : { k: b ? 'deny' as const : 'carry' as const, obj: o.id, ...(b ? { u: b.id } : {}), worth }] : []),
        ...j.objs('chest').filter((x) => !x.gone).map((x) => ({ k: 'use' as const, obj: x.id, worth: j.coin })),
      ];
    },
  }],
  ops: {
    /** 13113: each Beam still standing on its own die, and two or more falling may open a Collapsed Tunnel edge. */
    quakeBeams(g: G) {
      const s = g.s, w = s.map.w, loser = s.parties[1] ? ((1 - Number(s.scen.winner ?? 0)) as Side) : undefined;
      let fell = 0;
      for (const id of beams(s)) {
        if (g.roll(6, 'Aftershock: does this Unstable Support Beam collapse?', loser === undefined ? {} : { side: loser }) > 3) continue;
        const q = cellsOf(s, id)[0];
        s.scen.fallen = [...((s.scen.fallen ?? []) as string[]), id];
        patch(s, [q], 'Collapsed Beam', { type: 0 }, g);
        const around = Array.from({ length: w * s.map.h }, (_, i) => i).filter((i) => distHalf(w, q, 1, i, 1) <= 2 && G2(s).type[i] !== T_BLOCKING);
        patch(s, around, 'Fallen rubble', { addTags: TAG.difficult }, g);
        g.emit('note', { k: 'text', text: 'An Unstable Support Beam collapses.' });
        // Collapsing terrain wakes the Resting Groups within 6" by itself (7626, D-628).
        NOISE.heard(g, [q], -1);
        fell++;
      }
      if (fell >= 2 && g.roll(6, 'Aftershock: does a Collapsed Tunnel edge open?', loser === undefined ? {} : { side: loser }) >= 4) {
        const shut = edgeIds.filter((id) => !openEdges(s).includes(id));
        if (shut.length) { const id = shut[g.rd(shut.length, 'Aftershock: which Collapsed Tunnel edge', shut.map((x) => `The ${edgeName(s, x)} edge`))]; openEdge(g, id, `The ${edgeName(s, id)} Collapsed Tunnel edge becomes a new Exit.`); }
      }
      return g.pop();
    },
    /** 13117: the Main Exit falls unless two Beams still stand. */
    quakeBlock(g: G, f: Frame) {
      const s = g.s;
      if (f.step === 1) return g.pop();
      if (beams(s).length >= 2) return g.pop();
      s.scen.mainShut = 1;
      patch(s, s.map.zones.mx, 'Collapsed Main Exit', { type: 3 }, g);
      g.emit('note', { k: 'text', text: 'The Main Exit collapses.' });
      NOISE.heard(g, s.map.zones.mx, -1);
      // Whoever has any square on it comes to the legal space nearest to their own (3427), a tie being rolled, and so does whatever lies there (`unbury`).
      f.step = 1;
      g.push('ground', { cells: s.map.zones.mx });
    },
    /** 13119: the Collapsed Tunnel edge nearest the middle of the battlefield. */
    quakeClear(g: G) {
      const s = g.s, w = s.map.w, mid = (s.map.h >> 1) * w + (w >> 1);
      if (exitSquares(s).length) return g.pop();
      const d = edgeIds.map((id) => Math.min(...cellsOf(s, id).map((q) => distHalf(w, mid, 1, q, 1)))), l = edgeIds.filter((_, i) => d[i] === Math.min(...d));
      const id = l[l.length > 1 ? g.rd(l.length, 'Emergency Clearance: which edge', l.map((x) => `The ${edgeName(s, x)} edge`)) : 0];
      openEdge(g, id, `Emergency Clearance: the ${edgeName(s, id)} Collapsed Tunnel edge opens.`);
      return g.pop();
    },
    /** 13102: where the Guardian erupts. The party whose Hero is nearest the middle chooses a place along a wall. */
    quakeErupt(g: G, f: Frame) {
      const s = g.s, w = s.map.w, me = (f.v.c as Ctx).self;
      if (f.step === 1) { const q = Number(String((take(f) as string[])[0]).split(':')[1]); return g.pop({ names: { where: placeAt(q) } }); }
      const mid = (s.map.h / 2 - 1) * w + w / 2 - 1, wall = (q: Sq): boolean => [0, 1].some((a) => [0, 1].some((b) => {
        const x = (q % w) + a, y = ((q / w) | 0) + b;
        return [-1, 0, 1].some((i) => [-1, 0, 1].some((k) => x + i >= 0 && y + k >= 0 && x + i < w && y + k < s.map.h && G2(s).type[(y + k) * w + x + i] === T_BLOCKING));
      }));
      const places = Array.from({ length: w * s.map.h }, (_, q) => q).filter((q) => canPlace(G2(s), occ(s), q, 2) && wall(q));
      if (!places.length) return g.pop({ names: { where: placeAt(mid) } });
      const near = (side: Side): number => Math.min(1e9, ...heroesUp(s).filter((u) => u.side === side && u.hp > 0).map((u) => distHalf(w, u.sq, u.sz, mid, 2)));
      const a = near(0), b = s.parties[1] ? near(1) : 1e9;
      const side: Side = a < b ? 0 : b < a ? 1 : s.parties[1] ? ((1 - Number(s.scen.winner ?? 0)) as Side) : 0;
      const p = s.parties[side]!, foes = heroesUp(s).filter((u) => u.side !== side);
      const to = (q: Sq): number => Math.min(1e9, ...foes.map((u) => distHalf(w, q, 2, u.sq, u.sz)));
      const hint = [...places].sort((x, y) => to(x) - to(y) || x - y)[0];
      f.step = 1;
      return g.ask(side, 'pick', p.leader ?? me, 'From which wall does the Rock Elemental Guardian erupt?', places.map((q) => ({ id: `sq:${q}`, label: `Column ${(q % w) + 1}, row ${((q / w) | 0) + 1}`, sq: q })), { ent: ROCK, ctx: { suggest: `sq:${hint}` } });
    },
    /** 13093: two Critical Hits on one target in one activation. */
    fistCrit(g: G, f: Frame) {
      const c = f.v.c as Ctx, u = g.s.units[c.self];
      const was = (u.x?.fist ?? {}) as { act?: string; n?: Record<string, number> }, act = `${g.s.round}.${u.acts}`, n = was.act === act ? { ...was.n } : {};
      n[c.tgt] = (n[c.tgt] ?? 0) + 1;
      (u.x ??= {}).fist = { act, n };
      return g.pop({ names: { two: n[c.tgt] >= 2 ? 1 : 0 } });
    },
    /** 13216 and 13209: the alarm, and the Group in the passage that a Hero approaches. */
    raidLook(g: G, f: Frame) {
      const s = g.s, w = s.map.w, towers = towerCells(s), c = f.v.c as Ctx, up = heroesUp(s), m = up.find((u) => u.id === c.self);
      // 1359: whoever is carried past by forced movement has come as near as one who walks the same way.
      const heroes = [...up, ...(m ? wayOf(m, c.e).slice(1).map((sq) => ({ ...m, sq, z: levelAt(s, sq, m) })) : [])];
      if (!s.scen.alarm && heroes.some((u) => towers.some((q) => distHalf(w, u.sq, u.sz, q, 1) <= 24 && losToSq(s, u, q)))) { s.scen.alarm = 1; touch(s); g.emit('note', { k: 'text', text: 'The alarm is raised.' }); }
      for (const x of s.groups) if (!x.awake && x.x?.passage && x.units.some((i) => on(s.units[i]) && heroes.some((h) => distHalf(w, h.sq, h.sz, s.units[i].sq, s.units[i].sz) <= 12))) wakeGroup(g, x.n, 'near');
      return g.pop();
    },
    /** 13216: every Resting Group wakes at the start of the next Monster Phase, once. */
    raidWake(g: G) {
      g.s.scen.alarm = 2; touch(g.s);
      for (const x of g.s.groups) if (!x.awake && !x.x?.wait) wakeGroup(g, x.n, `${R}.alarm-system`);
      return g.pop();
    },
    raidRaise(g: G) {
      if (!g.s.scen.alarm) { g.s.scen.alarm = 1; touch(g.s); g.emit('note', { k: 'text', text: 'The alarm is raised: fighting is heard.' }); }
      return g.pop();
    },
    /** 13175: the darkness where two or more enemies can be covered, or else the witchlight on the nearest visible one. */
    umbralVeil(g: G, f: Frame) {
      const c = f.v.c as Ctx, u = g.s.units[c.self], spots = veilSpots(g.s, u, c);
      if (spots.length) {
        const x = spots[spots.length > 1 ? g.rd(spots.length, 'Umbral Veil: where', spots.map((_, i) => `place ${i + 1}`)) : 0];
        return g.pop({ names: { veil: 1, spot: placeAt(x.sel.at as Sq) } });
      }
      // Of several who are equally near: the lowest current HP, then the most recent attacker, then a die (7683 to 7687).
      const who = settle(g, choose(g.s, u, inSight(g.s, u)).tied, 'Umbral Veil: whom to outline');
      return g.pop({ names: { veil: 0, them: who >= 0 ? [who] : [] } });
    },
  },
  fns: {
    /** Is there anything for Umbral Veil to do? */
    veilUse: (c: ECtx, a: Uid) => (a >= 0 && on(c.s.units[a]) && (veilSpots(c.s, c.s.units[a], ctx({ self: a, own: a, ent: `${ELF}.umbral-veil` })).length || inSight(c.s, c.s.units[a]).length) ? 1 : 0),
    /** 13174: a Deep Elf or Spider Monster. */
    underling: (c: ECtx, a: Uid) => { const u = c.s.units[a]; return u?.kind === 'monster' && (u.tags.includes('spider') || u.tags.includes('deep-elf') || u.key.startsWith('mon.deep-elf-')) ? 1 : 0; },
    /** On Cover Terrain itself, as against an area that gives Cover without changing the ground (797). */
    onCover: (c: ECtx, a: Uid) => { const u = c.s.units[a]; return u && spaceOf(c.s.map.w, u.sq, u.sz).some((q) => G2(c.s).type[q] === T_COVER) ? 1 : 0; },
    commanderUp: (c: ECtx) => (c.s.units.some((u) => u.x?.key === 'commander' && u.at !== 'dead' && u.at !== 'gone') ? 1 : 0),
    mainOpen: (c: ECtx) => (c.s.scen.mainShut ? 0 : 1),
  },
  specs: {
    [`${FX}.quake`]: { name: 'The Quake', on: [
      // 13102, then 13113 and 13117, in the order of the text.
      { at: 'roundEnd', do: [
        { op: 'if', if: 'round == 2', then: [
          { op: 'custom', fn: 'quakeErupt' },
          { op: 'arrive', units: [{ m: ROCK }], at: '$where', awake: true, hostile: 'all', key: 'guardian', name: 'Rock Elemental Guardian' },
        ] },
        { op: 'if', if: 'round == 2 || round == 4 || round == 6', then: [
          { op: 'check', who: 'all()', ab: 'DEX', terrain: false, fail: [{ op: 'cond', to: 'tgt', c: 'prone' }] },
          { op: 'custom', fn: 'quakeBeams' },
        ] },
        { op: 'if', if: 'round == 5', then: [{ op: 'custom', fn: 'quakeBlock' }] },
      ] },
      { at: 'partyPhaseStart', if: "!fn('mainOpen')", do: [{ op: 'custom', fn: 'quakeClear' }] },
    ] },
    [`${Q}.aftershocks`]: { name: 'Aftershocks' },
    [`${Q}.blocked-exit`]: { name: 'Blocked Exit' },
    [`${Q}.emergency-clearance`]: { name: 'Emergency Clearance' },
    [`${Q}.mining-gemstones`]: { name: 'Mining Gemstones' },
    // 13115.
    [`${FX}.vein`]: {
      name: 'Gemstone Vein',
      acts: [{ id: 'mine', name: 'Mine the Gemstone Vein', cost: { ap: 2 }, interact: true, harmful: false, if: "self.hero && self.contests && !o('mined')", needs: [["!o('mined')", "This Vein is mined already."]], do: [
        { op: 'check', who: 'self', ab: 'STR', pass: [
          { op: 'object', how: 'set', of: 'obj', x: { mined: 1, primary: 0 } },
          { op: 'object', how: 'place', at: 'sq:self', kind: 'gem', name: 'Gemstone Cluster', carry: true, cv: '5 * coin', pass: true, x: { primary: 1 }, as: 'gem' },
          { op: 'object', how: 'take', of: '$gem', to: 'self' },
        ] },
      ] }],
    },
    [`${ROCK}.stone-fist`]: {
      name: 'Stone Fist',
      on: [{ at: 'attackHit', if: "self.acting && e('crit')", do: [{ op: 'custom', fn: 'fistCrit' }, { op: 'cond', to: 'tgt', c: 'stunned', if: "n('two')" }] }],
    },
    // 13099: two attacks, as the data has them.
    [`${ROCK}.multi-attack`]: {},
    // 13100.
    [`${ROCK}.summon-rubble`]: {
      name: 'Summon Rubble',
      on: [{ at: 'actStart', if: '!self.engaged && self.primary >= 0', do: [{ op: 'each', of: 'self.primary', if: 'dist(self, tgt) <= 8', do: [{ op: 'terrain', at: 'sq:tgt', shape: { aura: 2 }, add: ['difficult'] }] }] }],
    },
    [`${R}.retrieving-the-battle-plans`]: {
      name: 'Retrieving the Battle Plans',
      acts: [{ id: 'take', name: 'Take the Battle Plans', cost: { ap: 2 }, interact: true, harmful: false, if: 'self.hero', do: [
        { op: 'object', how: 'take', of: 'obj', to: 'self' },
        // From now on they are picked up like any dropped objective (11023).
        { op: 'object', how: 'set', of: 'obj', carry: true },
      ] }],
    },
    [`${R}.alarm-system`]: {
      name: 'Alarm System',
      on: [
        ...(['battleStart', 'moveStep', 'moveEnd', 'forcedEnd', 'teleported', 'actStart', 'actEnd', 'monsterPhaseStart'] as const).map((at) => ({ at, who: 'any' as const, do: [{ op: 'custom' as const, fn: 'raidLook' }] })),
        { at: 'attackDeclared', who: 'any', if: 'tgt >= 0 && enemy(self, tgt)', do: [{ op: 'custom', fn: 'raidRaise' }] },
        { at: 'aimed', who: 'any', if: 'atk.harmful && enemy(self, by)', do: [{ op: 'custom', fn: 'raidRaise' }] },
        { at: 'damaged', who: 'any', if: 'tgt >= 0 && enemy(self, tgt)', do: [{ op: 'custom', fn: 'raidRaise' }] },
        { at: 'monsterPhaseStart', if: "scen('alarm') == 1", do: [{ op: 'custom', fn: 'raidWake' }] },
      ],
    },
    [`${R}.reinforcements`]: {
      name: 'Reinforcements',
      on: [{ at: 'roundEnd', if: "round == 4 && fn('commanderUp')", once: 'adventure', do: [{ op: 'arrive', random: true, at: 'edge:random', awake: true }] }],
    },
    // The Commander of the Deep Elves.
    [`${ELF}.poisoned-rapier`]: {
      name: 'Poisoned Rapier',
      on: [{ at: 'attackDamaged', do: [{ op: 'check', who: 'tgt', ab: 'STR', fail: [{ op: 'damage', to: 'tgt', roll: '1d4', type: 'poison' }] }] }],
    },
    [`${ELF}.fey-ancestry`]: { name: 'Fey Ancestry', mods: [{ q: 'condImmune', v: 'sleeping' }] },
    [`${ELF}.command-underlings`]: { name: 'Command Underlings', aura: [{ r: 6, who: 'ally', if: "fn('underling', self)", mods: [{ q: 'dmg', v: 1, if: 'atk.attack' }] }] },
    // The Darkness gives Cover (2.8.3), and does not block LOS: 13175 does not say so, as 8859 does of the Priest's.
    [`${ELF}.umbral-veil`]: {
      name: 'Umbral Veil',
      on: [{ at: 'actStart', once: 'adventure', if: "fn('veilUse', self)", do: [
        { op: 'custom', fn: 'umbralVeil' },
        { op: 'if', if: "n('veil')", then: [{ op: 'zone', at: '$spot', shape: { burst: 3 }, dark: 'magical', name: 'Umbral Veil' }], else: [
          // Darkness or an area, but not what a rule gives of itself (804), such as the Cover of distance in a Heat Haze (7117).
          { op: 'uncond', to: '$them', c: 'hidden' },
          { op: 'grant', to: '$them', rule: { name: 'Pale Witchlight', mods: [{ q: 'noHide' }, { q: 'condImmune', v: 'hidden' }, { q: 'noCover', if: "e('from') == 'dark' || e('from') == 'space' && !fn('onCover', self)" }] } },
        ] },
        { op: 'endAct', who: 'self' },
      ] }],
    },
    // The Dwarf Commander.
    [`${DWARF}.stone-endurance`]: { name: 'Stone Endurance', on: [{ at: 'incoming', if: 'amount >= 6', once: 'adventure', do: [{ op: 'mitigate', n: '1d6 + apl / 3' }] }] },
    [`${DWARF}.forge-tempered`]: { name: 'Forge-Tempered', mods: [{ q: 'reduce', v: 2, type: 'fire' }] },
  },
  numbers: {
    [Q]: '3.5: farther than 3", on a grid that counts in half inches.',
    [`${ROCK}.stone-fist`]: 'Two, "both".',
  },
} satisfies ScenarioFile;
