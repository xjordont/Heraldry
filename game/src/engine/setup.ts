// The empty battle: options, rule switches, and a state with nobody in it yet.
import { makeRng } from './rng.ts';
import { terrKeyOf } from './geom.ts';
import { G2 } from './space.ts';
import { moved, touch } from './query.ts';
import { hero, hireling } from './build.ts';
import type { BattleSetup } from './api.ts';
import type { GameOptions, GroupState, MapData, PartyState, Profile, RuleProfile, Side, Sq, State, Unit } from './types.ts';

/** Rules that the appendices switch off or change (16128 to 16170, 16562 onward). */
export const PROFILES: Record<Profile, RuleProfile> = {
  core: { id: 'core', wounds: true, injuries: true, luck: true, koDamageRemoves: false, koIsOut: false, freeGear: false, gearLimits: true, monsterAi: 'core' },
  basic: { id: 'basic', wounds: false, injuries: false, luck: true, koDamageRemoves: true, koIsOut: false, freeGear: false, gearLimits: true, monsterAi: 'core' },
  learn: { id: 'learn', wounds: false, injuries: false, luck: false, koDamageRemoves: false, koIsOut: true, freeGear: true, gearLimits: false, monsterAi: 'learn', rounds: 4 },
};

export function emptyState(opts: GameOptions, map: MapData): State {
  const s: State = {
    v: 1, rules: { ...PROFILES[opts.profile] }, opts: { ...opts }, map, patches: [], terrKey: '', rng: makeRng(opts.seed), scriptAt: 0, nextId: 1,
    round: 0, phase: 'setup', monstersFirst: false, init: 0, initPrev: -1, turn: 0, active: -1,
    units: [], objs: [], zones: [], groups: [], parties: [null, null], srcs: [], stack: [], global: [], damage: {}, apl: 1, scen: {}, ask: null, over: null, turnNo: 0,
  };
  s.terrKey = terrKeyOf(s);
  return s;
}
/** Puts someone on the board without any event: only before a battle starts. */
export function stand(s: State, u: Unit, sq: Sq): Unit {
  const g = G2(s);
  u.at = 'in'; u.sq = sq;
  let z = -99;
  for (let dy = 0, n = u.sz < 2 ? 1 : u.sz; dy < n; dy++) for (let dx = 0; dx < n; dx++) z = Math.max(z, g.elev[sq + dy * s.map.w + dx]);
  u.z = z;
  touch(s); moved(s);
  return u;
}
/** Makes both parties from their records. Nobody is on the board yet. */
export function parties(s: State, setup: BattleSetup): void {
  for (const p of setup.parties) {
    const hs = p.heroes.map((r) => hero(s, r, p.side)), ps: PartyState = { side: p.side, name: p.name, heroes: hs.map((h) => h.id), leader: -1, passed: false, coins: [], x: p.owned?.length ? { owned: [...p.owned] } : {} };
    s.parties[p.side] = ps;
    const l = hs[p.leader ?? -1];
    if (l) { l.leader = true; ps.leader = l.id; }
    for (const r of p.hirelings ?? []) hireling(s, r, p.side);
  }
  // 10.6.1: both parties' APL together, rounded down.
  const lv = s.parties.filter((p): p is PartyState => !!p).map((p) => aplOf(p.heroes.map((h) => s.units[h].lvl)));
  if (lv.length) s.apl = Math.max(1, Math.floor(lv.reduce((a, b) => a + b, 0) / lv.length));
}
/** Average Party Level: the average Level of the Heroes, rounded down (10.6.1). */
export const aplOf = (lvls: number[]): number => (lvls.length ? Math.floor(lvls.reduce((a, b) => a + b, 0) / lvls.length) : 1);
export function group(s: State, name: string, guard: Sq, awake = false): GroupState {
  const g: GroupState = { n: s.groups.length + 1, name, units: [], awake, acted: false, guard };
  s.groups.push(g);
  return g;
}
export type { Side };
