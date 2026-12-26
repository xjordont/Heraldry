// The engine as everything else sees it: load the rules once, then `newGame` and `step`.
import type { BattleSetup, EngineApi } from './api.ts';
import { advice, bindAdvice } from './advice.ts';
import { adapt, type Adapted, type Raw } from '../data/adapter.ts';
import { cloneState } from './clone.ts';
import { C, Content, setContent, type CustomFile } from './content.ts';
import { CORE, CORE_PROGS } from './corefx.ts';
import { defOps, G, IllegalDecision, OPS, run } from './core.ts';
import { setDb } from './data.ts';
import { WORDS } from './expr.ts';
import { listens } from './flow.ts';
import * as legal from './legal.ts';
import { preview } from './preview.ts';
import { emptyState, parties } from './setup.ts';
import { filterEvents, sampleState, viewFor } from './view.ts';
import './attack.ts';
import './battle.ts';
import './cast.ts';
import './hp.ts';
import './lands.ts';
import './life.ts';
import './move.ts';
import './ops.ts';
import './spells.ts';
import './summon.ts';
import './words.ts';
import '../monsters/index.ts';
import { SETUP, begin } from './start.ts';
import { atOnce, type Steps } from './steps.ts';
import { loadScenarios } from '../scenarios/index.ts';
import type { Decision, EffectFile, Ev, GameOptions, State, StepResult } from './types.ts';

export interface Batches { effects?: [string, unknown][]; customs?: [string, unknown][]; scenarios?: [string, unknown][] }
export let DATA: Adapted;
/** Loads the data and every batch of effects. Returns what could not be read: an empty list in a finished game. */
export const init = (raw: Raw, b: Batches = {}): string[] => atOnce(opening(raw, b));
/** The same in steps. Nothing may ask the engine before the last of them. */
export function* opening(raw: Raw, b: Batches = {}): Steps<string[]> {
  DATA = adapt(raw);
  // A Hireling or companion reloads its own weapon only if its profile lists Reload (1291).
  for (const f of ['hirelings', 'companions']) for (const h of (raw[f] ?? []) as { id: string; abilities?: { name: string }[] }[]) if (h.abilities?.some((a) => a.name === 'Reload')) { const n = DATA.attacks.get(`${h.id}.attack`); if (n?.range) n.reload = true; }
  setDb(DATA.db);
  yield;
  const c = new Content();
  setContent(c);
  c.names = DATA.names;
  // What `.tag('...')` may ask of a combatant: the tags that some profile has.
  WORDS['.tag'] = [new Set(['living', 'object', ...[...DATA.actors.values()].flatMap((p) => p.tags)])];
  const scn = loadScenarios(raw, b.scenarios ?? []);
  c.problems.push(...scn.problems);
  yield;
  const customs = [...(b.customs ?? []), ...scn.customs].map(([f, x]) => [f, x as CustomFile] as const);
  // Every batch shares one list of names, and the last of two would silently speak for both.
  const said = new Set<string>();
  for (const [f, x] of customs) {
    for (const k in x.ops ?? {}) { if (said.has(k)) c.problems.push(`${f}: custom op "${k}" is defined twice`); said.add(k); }
    for (const k in x.rules ?? {}) if (c.customRules.has(k)) c.problems.push(`${f}: rule "${k}" is defined twice`);
    for (const k in x.fns ?? {}) { if (c.customFns[k]) c.problems.push(`${f}: function "${k}" is defined twice`); c.customFns[k] = x.fns![k]; }
    for (const k in x.rules ?? {}) c.customRules.set(k, x.rules![k]);
    for (const k in x.ops ?? {}) { delete OPS[`x:${k}`]; defOps({ [`x:${k}`]: x.ops![k] }); }
  }
  for (const p in CORE_PROGS) c.addProg(p, 'rule.8-2', CORE_PROGS[p]);
  c.load(CORE);
  c.load(DATA.params);
  for (const [, x] of [...(b.effects ?? []), ...scn.effects]) { yield; c.load(x as EffectFile); }
  yield;
  // Every poison is applied in the same way: 1 AP, and one weapon in the hands (7.14.1).
  for (const id of c.names.keys()) if (id.startsWith('psn.') && c.rules.has(id) && !c.uses.has(id)) c.uses.set(id, c.addAct(`${id}#use`, id, { id: 'use', cost: { ap: 1 }, harmful: false, target: [{ t: 'item', if: "n('held') == 1", label: 'Choose the weapon to coat' }], do: [{ op: 'custom', fn: 'coat' }] }));
  // Bandages, as far as Bleeding (1862) needs them (4648). The batch with the gear may define its own.
  if (c.names.has('gear.bandages') && !c.uses.has('gear.bandages')) c.uses.set('gear.bandages', c.addAct('gear.bandages#use', 'gear.bandages', { id: 'use', cost: { ap: 1 }, interact: true, harmful: false, target: [{ t: 'unit', who: 'allyOrSelf', range: 2, if: "cond(tgt, 'bleeding') && (tgt == self || adj(self, tgt))", label: 'Choose yourself, or an adjacent ally' }], do: [{ op: 'check', who: 'self', ab: 'INT', about: 'wound', pass: [{ op: 'custom', fn: 'bandaged' }] }] }));
  return c.problems;
}

/** Runs a copy of nothing: changes the state it is given. For searches that own their copy. */
export function advance(s: State, d: Decision): Ev[] {
  const no = legal.check(s, d);
  if (no) throw new IllegalDecision(no);
  const f = s.stack[s.stack.length - 1];
  f.v.$ = d.act ?? d.pick ?? null;
  s.ask = null;
  s.turnNo++;
  const g = new G(s);
  g.listens = (h) => listens(s, h);
  run(g);
  return g.ev;
}
/** The one door into the engine: an answer goes in, and the next question comes out. The state given is never changed. */
export function step(s: State, d: Decision): StepResult {
  const t = cloneState(s);
  const events = advance(t, d);
  return { state: t, events, next: t.ask };
}
export function newGame(opts: GameOptions, setup: BattleSetup): StepResult {
  const s = emptyState(opts, setup.map ?? SETUP.map(opts, setup));
  parties(s, setup);
  SETUP.build(s, setup);
  return begin(s);
}
/** The same in steps: the search for a map that keeps every promise of its scenario is the longest part. */
export function* newGameSteps(opts: GameOptions, setup: BattleSetup): Steps<StepResult> {
  const map = setup.map ?? (yield* SETUP.mapping(opts, setup));
  yield;
  return newGame(opts, { ...setup, map });
}

export const engine: EngineApi = {
  newGame, step, viewFor, filterEvents, sampleState,
  actions: legal.actions, needs: legal.needs, targets: legal.targets, moves: legal.moves, path: legal.path, declare: legal.declare, check: legal.check, preview, fallback: legal.fallback,
};
export { advice, bindAdvice, C, legal, SETUP, begin };
