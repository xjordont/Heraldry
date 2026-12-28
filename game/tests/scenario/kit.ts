// Whole adventures for tests: laid out by the real setup, then held still before Round 1, so that every activation is yours to script.
//
//   beforeAll(async () => { await ready('scn-greenmark-1'); });
//   const t = scene('scn.greenmark-1', { mode: 'pve', size: 2 });     // A1, A2 (and B1, B2 in competitive play)
//   t.clear().fell('boar', 'A1');                                     // no random Monsters, and A1 defeats the Boar
//   t.use('A1', 'pelt').leave('A1');                                  // beside the object, Interact, and out by the nearest exit
//   expect(t.end_).toMatchObject({ winner: 0, grade: 'major' });
//
// Everything of tests/kit.ts works as well: dice, say, start, act, no, move, end, round, set, run, u, evs.
import { expect, it } from 'vitest';
import type { HeroRecord } from '../../src/engine/api.ts';
import { cloneState } from '../../src/engine/clone.ts';
import { OPS } from '../../src/engine/core.ts';
import { ctx, openSrc } from '../../src/engine/flow.ts';
import { canPlace, distHalf, nearestPlaces } from '../../src/engine/geom.ts';
import { EXITS } from '../../src/engine/move.ts';
import { C } from '../../src/engine/index.ts';
import { stand } from '../../src/engine/setup.ts';
import { G2, objCells, occ } from '../../src/engine/space.ts';
import * as E from '../../src/engine/index.ts';
import type { Ev, GameOptions, Hook, Obj, Op, Outcome, RuleSpec, Side, Sq, State, Uid } from '../../src/engine/types.ts';
import { DEF, SCN } from '../../src/scenarios/registry.ts';
import type { ScenarioDef } from '../../src/scenarios/types.ts';
import { J, verdict } from '../../src/scenarios/judge.ts';
import { profileOf, ready as dealt } from '../../tools/load.ts';
import { picker } from '../../src/ai/random.ts';
import { play } from '../../tools/play.ts';
import { ready, Table } from '../kit.ts';

export { ready };
export interface SceneOpts {
  mode?: 'pve' | 'pvpve'; size?: number; seed?: number;
  /** Level of every Hero, and so the APL. For one of each party: [1, 3]. */
  lvl?: number | [number, number];
  /** Default: no Secondary Objective and no Weather. `sec: []` and `wea: 'roll'` roll for them. */
  sec?: string | string[]; wea?: string;
  /** Changes to the records of the Heroes, by letter: { A1: { items: [...] } }. */
  rec?: Record<string, Partial<HeroRecord>>;
  /** 'role:Theft,Protection', 'groups:1', ... */
  variants?: string[];
  /** Facts that a campaign brings along. */
  carried?: Record<string, unknown>;
}
let db: Awaited<ReturnType<typeof ready>>;

export class Scene extends Table {
  /** What happened while the board was laid out: rolls, placings, and Groups. */
  laid: Ev[] = [];
  get end_(): Outcome | null { return this.s.over; }
  get j(): J { return new J(this.s, DEF.of(this.s)!); }
  obj(key: string): Obj { const o = this.s.objs.find((x) => x.key === key); if (!o) throw new Error(`No object "${key}". There are: ${this.s.objs.map((x) => x.key).join(', ')}`); return o; }
  coins(side: Side = 0): number { return this.j.worth(side); }
  /** Distance in inches between two of: a letter, an object, a mark or zone, or a square. The nearest squares count. */
  gap(a: string | Sq, b: string | Sq): number { const w = this.s.map.w; return Math.min(...this.cells(a).flatMap((x) => this.cells(b).map((y) => distHalf(w, x, 1, y, 1)))) / 2; }
  cells(a: string | Sq): Sq[] {
    if (typeof a === 'number') return [a];
    const { w, h } = this.s.map;
    if (a === 'centre') return [(h >> 1) * w + (w >> 1)];
    const body = this.s.units.find((x) => x.x?.key === a);
    const o = body ? undefined : this.s.objs.find((x) => x.key === a); if (o) return o.held >= 0 ? [this.s.units[o.held].sq] : objCells(o);
    const f = body ? [] : this.s.map.features.filter((x) => x.id === a || x.sem?.includes(a)); if (f.length) return f.flatMap((x) => x.cells);
    if (!body && (this.s.map.marks[a] ?? this.s.map.zones[a])) return this.s.map.marks[a] ?? this.s.map.zones[a];
    const u = body ?? this.u(a), n = Math.max(1, u.sz); return Array.from({ length: n * n }, (_, i) => u.sq + (i % n) + ((i / n) | 0) * w);
  }
  /** Stands somebody on a square, or as near to a letter, an object, or a mark as there is room. Nothing answers it. */
  put(who: string, to: string | Sq): this { const cs = this.cells(to); return this.set((s) => { const u = s.units[this.id(who)]; u.sq = -1; u.at = 'reserve'; const inWall = u.sz <= 1 && s.zones.some((z) => z.v?.noLos === 3 && z.cells.includes(cs[0])) && canPlace(G2(s), occ(s), cs[0], u.sz, u.id); const q = inWall ? cs[0] : nearestPlaces(G2(s), occ(s), u.sz, { sq: cs[0], sz: 1 })[0]; stand(s, u, q); }); }
  /** Takes every Monster off the board but those of the scenario (or `all` of them). */
  clear(all = false): this { return this.set((s) => { for (const g of s.groups) if (all || g.x?.rnd) for (const i of g.units) s.units[i].at = 'gone'; }); }
  /** Runs ops as an effect of somebody, or with '' of the scenario. */
  ops(who: string, ops: Op[], names: Record<string, unknown> = {}): this { const k = `fx.scene.p${n++}`, u = who ? this.id(who) : -1; C.addProg(`${k}#do`, k, ops); return this.run((g) => g.push('prog', { c: ctx({ self: u, tgt: u, by: u, own: u, ent: k, names: names as never }), ps: [{ p: `${k}#do`, i: 0 }] })); }
  /** Somebody deals so much damage to another, or with no number defeats them. AV and the rest do not count. */
  hurt(who: string, by: string, d: number): this { const u = this.id(who); return this.ops(by, [{ op: 'damage', to: '$x', roll: String(d), type: 'psychic', ignoreAv: true }], { x: u }); }
  /** Somebody declares an attack on another, and nothing more of it: for the rules that a real attack sets off. */
  attacked(who: string, by: string): this { const u = this.id(who), a = this.id(by); return this.run((g) => { const x = openSrc(g, { k: 'attack', by: a, ent: 'act.attack', name: 'Attack', harmful: true, damaging: true, aff: [u], tg: [u] }); g.fire('attackDeclared', { u: a, tgt: u, src: x.id, e: { n: 1, targets: [u] } }); g.fire('aimed', { u, by: a, src: x.id, e: {} }); }); }
  /** A Hero whose own rule brings them back at once falls again. */
  fell(who: string, by = ''): this { const u = this.id(who); this.fall(who, by, u); for (let i = 0; i < 3 && this.s.units[u].kind === 'hero' && this.s.units[u].hp > 0 && !this.s.over; i++) this.fall(who, by, u); return this; }
  private fall(who: string, by: string, u: Uid): this { return by ? this.hurt(who, by, 999) : this.ops('', [{ op: 'lose', to: '$x', roll: '999', sure: true }], { x: u }); }
  /** A moment of the round: 'monsterPhaseStart', 'roundStart', ... */
  fire(at: Hook): this { return this.set((s) => { s.phase = at.startsWith('monster') ? 'monster' : at === 'roundEnd' ? 'end' : 'party'; }).run((g) => g.fire(at, { u: -1 })); }
  /** Their own Shift along these squares, with nothing paid: what "moves within" a distance is (R-207, owner). */
  stride(who: string | Uid, path: Sq[]): this { const u = typeof who === 'number' ? who : this.id(who); return this.run((g) => g.push('move', { u, mode: 'shift', path: path.map((q) => [q, 'w']), max: 999, granted: 1, by: -1 } as never)); }
  /** Their own Shift of `n` squares in a direction: 1 North, 3 East, 5 South, and 7 West (10.1). */
  glide(who: string | Uid, n: number, dir: number): this { const u = this.s.units[typeof who === 'number' ? who : this.id(who)], [x, y] = [[0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1]][dir - 1]; return this.stride(u.id, Array.from({ length: n }, (_, i) => u.sq + (i + 1) * (x + y * this.s.map.w))); }
  /** Their own Shift of one square onto this one, from beside it. */
  stepIn(who: string | Uid, to: Sq): this {
    const id = typeof who === 'number' ? who : this.id(who), w = this.s.map.w, on = [1, -1, w, -w].map((d) => to + d).filter((q) => q >= 0 && q < w * this.s.map.h && distHalf(w, q, 1, to, 1) === 2), g = G2(this.s);
    const from = on.find((q) => !g.type[q] && g.elev[q] === g.elev[to] && !this.s.units.some((u) => u.at === 'in' && u.sq === q)) ?? on[0];
    return this.set((s) => { Object.assign(s.units[id], { sq: from, z: g.elev[to], at: 'in' }); }).stride(id, [to]);
  }
  /** Beside the object, starts an activation, and uses it: the first way, or the one whose path ends in `how`. The activation goes on. */
  use(who: string, key: string, how = ''): this { const o = this.obj(key); if (this.s.ask?.point !== 'act' || this.s.ask.u !== this.id(who)) { this.put(who, key); this.start(who); } return this.act(this.way(key, how)); }
  /** The button for that, for `t.no(...)`. */
  way(key: string, how = ''): string { const o = this.obj(key), h = (o.acts ?? []).find((x) => x.endsWith(how)); if (!h) throw new Error(`"${key}" has no way "${how}": ${o.acts}`); return `interact:${o.id}:${h}`; }
  /** Ends the open activation, and leaves in a new one from the nearest way out. */
  leave(who: string): this {
    if (this.s.ask?.point === 'act') this.end();
    const x = EXITS.of(this.s, this.u(who));
    if (!x) throw new Error(`${who} has no way out`);
    this.put(who, x.cells.find((q) => this.s.units.every((u) => u.at !== 'in' || distHalf(this.s.map.w, q, 1, u.sq, u.sz) > 6)) ?? x.cells[0]).set((s) => { const u = s.units[this.id(who)]; u.ap = u.apMax; u.acted = false; });
    for (const x of this.s.units.filter((y) => y.kind === 'npc' && y.at === 'in' && y.x?.with === this.id(who))) this.put(x.name, this.u(who).sq);
    const q = this.u(who).sq, w = this.s.map.w;
    return this.start(who).act('leave', [q % w, (q / w) | 0]);
  }
  /** Ends rounds until this one has begun, or the adventure is over. */
  until(round: number): this { while (!this.s.over && this.s.round < round) this.round(); return this; }
  /** Looks at the adventure as the engine does after every action. For changes made with `set`. */
  judge(): this { return this.run((g) => verdict(g, false)); }
}
let n = 0;
/** A definition for one test, on the printed map of `id`. It takes the place of the real one in this file's process, so give its rules ids of their own ('fx.layer.x'). */
export function define(id: string, def: Omit<Partial<ScenarioDef>, 'id' | 'judge'> & { judge?: Partial<ScenarioDef['judge']> }, specs: Record<string, RuleSpec> = {}): void {
  for (const r in specs) if (!C.rules.has(r)) C.addRule(r, r, { name: r, ...specs[r] });
  SCN.scenarios.set(id, { rounds: 8, deploy: { zones: ['A', 'B'], word: 'edge' }, finalGroups: 0, exits: (s) => s.map.zones.x ?? null, clock: 'clock.pursuit', ...def, id, judge: { out: 'half', done: () => false, tie: () => 0, ...def.judge } });
}

/** The same adventure as it really begins: the state at the first question of Round 1, and all events so far. */
export const begun = (id: string, o: SceneOpts = {}): { state: State; events: Ev[] } => lay(id, o, false).r;
/** An adventure, laid out as `suggest` says, before Round 1. */
export const scene = (id: string, o: SceneOpts = {}): Scene => lay(id, o, true).t!;
function lay(id: string, o: SceneOpts, hold: boolean): { r: { state: State; events: Ev[] }; t?: Scene } {
  const mode = o.mode ?? 'pve', size = o.size ?? 2, sides = mode === 'pve' ? 1 : 2, seed = o.seed ?? 1, was = OPS.battle, sec = o.sec === undefined ? ['none'] : [o.sec].flat();
  const parties = dealt(db, id, size, sides, picker(seed)).map((p) => ({ ...p, heroes: p.heroes.map((h, i) => ({ ...h, ...(o.lvl === undefined ? {} : { lvl: Array.isArray(o.lvl) ? o.lvl[p.side as 0] : o.lvl }), ...o.rec?.[`${p.side ? 'B' : 'A'}${i + 1}`] })) }));
  const variants = ['auto-setup', ...sec.map((x) => `sec:${x}`), ...(o.variants ?? [])];
  let s: State, laid: Ev[] = [];
  if (hold) OPS.battle = OPS['test:idle'];
  try { const r = E.newGame({ seed, mode, profile: profileOf(id), scenario: id, size, ...(o.wea === 'roll' ? {} : { weather: o.wea ?? 'none' }), variants } as GameOptions, { parties, ...(o.carried ? { carried: o.carried } : {}) } as never); s = r.state; laid = r.events; } finally { OPS.battle = was; }
  if (!hold) return { r: { state: s, events: laid } };
  s = cloneState(s);
  s.stack = [{ op: 'test:idle', step: 0, v: {} }] as never;
  s.round = 1; s.phase = 'party';
  s.scen.$ra ??= { q: [], done: [] } as never; s.scen.$now ??= [];
  for (const u of s.units) if (u.side !== 2) u.ap = u.apMax;
  const names: Record<string, Uid> = {};
  for (const p of s.parties) p?.heroes.forEach((h, i) => { names[`${p.side ? 'B' : 'A'}${i + 1}`] = h; });
  for (const u of s.units) if (typeof u.x?.key === 'string') names[u.x.key] ??= u.id;
  const t = new Scene(s, names);
  t.laid = laid;
  return { r: { state: s, events: laid }, t: t.fire('battleStart') };
}
export const load = async (...batches: string[]): Promise<void> => { db = await ready(...batches); };

/** One test for each mode and size: random games from several seeds, each legal at every step and over in time. */
export function everySize(id: string, o: { seeds?: number; modes?: ('pve' | 'pvpve')[]; sizes?: number[]; variants?: string[]; name?: string } = {}): void {
  for (const mode of o.modes ?? (['pve', 'pvpve'] as const)) for (const size of o.sizes ?? [1, 2, 3, 4]) it(`${o.name ?? id}: random games come to an end, ${mode}, ${size} a side`, () => {
    for (let seed = 1; seed <= (o.seeds ?? 2); seed++) {
      const r = play(db, { seed: seed * 100 + size, scenario: id, mode, size, variants: ['auto-setup', ...(o.variants ?? [])] }, { every: 10 });
      expect(r.bad, `seed ${r.seed}`).toBeUndefined();
      expect(r.rounds).toBeLessThanOrEqual(DEF.of({ opts: { scenario: id } } as State)!.rounds);
    }
  }, 240000);
}
