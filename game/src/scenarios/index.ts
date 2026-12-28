// The adventure layer: loads the scenario files, lays out the board, and decides the result.
import { party } from '../engine/battle.ts';
import { cloneState } from '../engine/clone.ts';
import { G } from '../engine/core.ts';
import { LEAVE } from '../engine/hp.ts';
import { SETUP, begin } from '../engine/start.ts';
import type { BattleSetup } from '../engine/api.ts';
import { SECRETS } from '../engine/view.ts';
import type { Coin } from './types.ts';
import type { EffectFile, GameOptions, Json, MapData, Side, State, StepResult } from '../engine/types.ts';
import type { CustomFile } from '../engine/content.ts';
import type { Raw } from '../data/adapter.ts';
import type { Steps } from '../engine/steps.ts';
import { generating } from '../setup/mapgen.ts';
import { T, setTables } from './data.ts';
import { finishWith } from './judge.ts';
import { credit } from './objects.ts';
import { DEF, SCN, register } from './registry.ts';
import type { ScenarioFile } from './types.ts';
import './arrivals.ts';
import './clock.ts';
import './setup.ts';
import './things.ts';
import './treasure.ts';

/** Splits scenario files into what the engine's own loader reads, and registers the definitions. */
export function loadScenarios(raw: Raw, files: [string, unknown][]): { effects: [string, EffectFile][]; customs: [string, CustomFile][]; problems: string[] } {
  setTables(raw);
  const l = files as [string, ScenarioFile][];
  return {
    effects: l.filter(([, x]) => x.specs).map(([f, x]) => [f, { batch: x.batch, source: x.source, rules: x.specs, ...(x.numbers ? { numbers: x.numbers } : {}) }]),
    customs: l.filter(([, x]) => x.ops || x.fns || x.rules).map(([f, x]) => [f, { ...(x.ops ? { ops: x.ops } : {}), ...(x.fns ? { fns: x.fns } : {}), ...(x.rules ? { rules: x.rules } : {}) }]),
    problems: register(l),
  };
}
/** CV of a Monster goes to the party whose Hero, Hireling, Power, item, or effect defeated it (10.6.4). Nobody collects otherwise. */
LEAVE.kill = (g, u, by) => {
  const s = g.s, side = by >= 0 ? s.units[by]?.side : 2;
  // D-1068 (owner): a party defeats a Monster Group when it defeats that Group's last Monster, so whoever felled the latest is kept, -1 for nobody.
  if (u.kind === 'monster' && u.group > 0) ((s.scen.$felled ??= {}) as Record<string, number>)[u.group] = side === 0 || side === 1 ? side : -1;
  // R-323: a Summon contributes no Coin Value (590).
  if (by >= 0 && s.units[by].kind === 'summon') return;
  if (u.kind !== 'monster' || side === undefined || side === 2 || !party(s, side)) return;
  ((s.scen.$kills ??= {}) as Record<string, Side>)[u.id] = side;
  if (u.mon && !u.mon.noCv && u.mon.cv > 0) credit(g, side, { n: u.mon.cv, why: u.name, kind: 'cv', ent: u.key, u: u.id });
};
/** 5018, 5140: the final count pays what a defeated Monster is worth then. */
LEAVE.worth = (g, u) => {
  const side = (g.s.scen.$kills as Record<string, Side> | undefined)?.[u.id], n = u.mon?.cv ?? 0, l = side === undefined ? undefined : party(g.s, side)?.coins as Coin[] | undefined;
  if (!l || side === undefined) return;
  const i = l.findIndex((c) => c.kind === 'cv' && c.u === u.id);
  if (i < 0) { if (n > 0) credit(g, side, { n, why: u.name, kind: 'cv', ent: u.key, u: u.id }); } else if (n > 0) l[i].n = n; else l.splice(i, 1);
};
SETUP.build = (s) => { if (SCN.scenarios.has(s.opts.scenario)) s.stack.push({ op: 'battle', step: 0, v: {} }, { op: 'adventure', step: 0, v: {} }); };
SETUP.mapping = function* (o: GameOptions, setup: BattleSetup): Steps<MapData> {
  void setup;
  const spec = T.maps.get(o.scenario);
  if (!spec) throw new Error(`No map for "${o.scenario}"`);
  return (yield* generating(spec as never, o.seed, { size: o.size as 1 | 2 | 3 | 4, mode: o.mode })).map;
};
/** A battle behind a view: faces that nobody has shown are dealt again from those that are left. */
SECRETS.fill = (s, pick) => {
  for (const p of s.parties) if (p && p.secret === null) { const r = DEF.of(s)?.roles?.names; p.secret = r ? { role: r[pick(r.length)] } : {}; }
  const pools = (s.scen.pools ?? {}) as Record<string, Json[]>, left = new Map<string, Json[]>();
  for (const k in pools) { const l = [...pools[k]]; for (const o of s.objs) if (o.x?.pool === k && o.secret !== null && o.secret !== undefined) { const i = l.findIndex((x) => JSON.stringify(x) === JSON.stringify(o.secret)); if (i >= 0) l.splice(i, 1); } left.set(k, l); }
  for (const o of s.objs) if (o.secret === null) { const l = left.get(String(o.x?.pool ?? '')); o.secret = l?.length ? l.splice(pick(l.length), 1)[0] : {}; }
  if (s.scen.$hidden === null) { const d = (s.scen.domains ?? {}) as Record<string, Json[]>, h: Record<string, Json> = {}; for (const k in d) h[k] = d[k][pick(d[k].length)]; s.scen.$hidden = h; }
};
/** Gives up (10.5.10 in solo and cooperative play). In competitive play the other party wins, and only what is banked already is kept. */
export function concede(was: State, side: Side): StepResult {
  const s = cloneState(was), g = new G(s);
  s.ask = null;
  s.stack = [];
  s.turnNo++;
  if (s.opts.mode === 'pve') finishWith(g, -1, 'catastrophe', 'You have given up the adventure.'); else finishWith(g, (1 - side) as Side, 'conceded', `${party(s, side)?.name ?? 'A party'} has given up.`);
  for (const x of g.next.splice(0)) s.stack.push({ op: x.op, step: 0, v: x.v });
  const r = begin(s);
  return { state: s, events: [...g.ev, ...r.events], next: r.next };
}
export { DEF, SCN, T };
export { groundOf, suggested } from './setup.ts';
export { chooseGround, climates, glances, standardSplit } from './choose.ts';
export { spoils } from './spoils.ts';
export { progress, leavingEnds, wayOpen, account } from './judge.ts';
