// Preparation for an adventure, step by step (10.1, 10.5.2), as a frame that asks only for what the rules leave to a party.
import { defOps, take, type G } from '../engine/core.ts';
import { C } from '../engine/content.ts';
import { D } from '../engine/data.ts';
import { party } from '../engine/battle.ts';
import { gear } from '../engine/unit.ts';
import { cellsOf, canPlace, distHalf } from '../engine/geom.ts';
import { die } from '../engine/rng.ts';
import { moved, touch } from '../engine/query.ts';
import { aplOf, stand } from '../engine/setup.ts';
import { ctx } from '../engine/flow.ts';
import { hold } from '../engine/actors.ts';
import { grips } from '../engine/legal.ts';
import { LAND as LANDS } from '../engine/lands.ts';
import { G2, objCells, occ } from '../engine/space.ts';
import { squareName } from '../engine/summon.ts';
import type { Ask, AskPoint, Choice, Json, Obj, Side, Sq, State, Unit } from '../engine/types.ts';
import { calls, layGroup, placeNpc, type Lay, type Npc } from './arrivals.ts';
import { T } from './data.ts';
import { KINDS } from '../setup/terrain.ts';
import type { SideName } from '../setup/mapgen.ts';
import { bareMap, cornerOf, edgeOf, endLand, landSpots, putLand, remaining, setMap, shapeOf, startLand, takeEdge, waysOf, type Land } from './ground.ts';
import { addObj, coin, lies, markOf, reveal, value } from './objects.ts';
import { covered, keep, markSpots, release, spots, spotsOrNear } from './placing.ts';
import { finalGroups, packName, rollPack, swarm, type Pack } from './random.ts';
import { DEF, SCN } from './registry.ts';
import type { GroupDef, ObjDef, RandomDef, ScenarioDef, SecondaryDef, SpotSpec } from './types.ts';

/** What a scenario's own functions see while the board is laid out. */
export class Setup {
  g: G; s: State; def: ScenarioDef; pve: boolean; size: number; apl: number;
  constructor(g: G, def: ScenarioDef) { this.g = g; this.s = g.s; this.def = def; this.pve = g.s.opts.mode === 'pve'; this.size = g.s.opts.size; this.apl = g.s.apl; }
  get winner(): Side { return Number(this.s.scen.winner ?? 0) as Side; }
  get loser(): Side { return (1 - this.winner) as Side; }
  get coin(): number { return coin(this.s); }
  mark(id: string): Sq { return markOf(this.s, id); }
  has(id: string): boolean { return !!this.s.map.marks[id]?.length; }
  /** Marks c1, c2, c3, ... in order. */
  marks(prefix: string): string[] { return Object.keys(this.s.map.marks).filter((k) => k.startsWith(prefix) && /^\d+$/.test(k.slice(prefix.length))).sort((a, b) => Number(a.slice(prefix.length)) - Number(b.slice(prefix.length))); }
  /** 10.6.9: how many identical required markers stand, out of the printed number. */
  scaled(printed: number): number { return this.pve ? Math.max(1, Math.ceil((printed * this.size) / 4)) : printed; }
  /** The first of these marks, as many as 10.6.9 leaves. */
  scaledMarks(prefix: string): string[] { const l = this.marks(prefix); return l.slice(0, this.scaled(l.length)); }
  /** n Monsters of a kind around a mark, with Minion Swarm. */
  monsters(m: string, n: number, at: string | Sq, x: { name?: string; key?: string } = {}): GroupDef['units'] { return Array.from({ length: swarm(this.s, m, n, !!this.def.minionSwarm) }, () => ({ m, at, ...x })); }
  role(side: Side): string { return String((this.s.scen.roles as string[] | undefined)?.[side] ?? ''); }
  /** The party with this role, or -1. */
  who(role: string): Side | -1 { return ([0, 1] as Side[]).find((x) => party(this.s, x) && this.role(x) === role) ?? -1; }
  zoneOf(side: Side): Sq[] { return this.s.map.zones[String((this.s.scen.zone as string[] | undefined)?.[side] ?? '')] ?? []; }
  /** Random Determination among several things. */
  rd<X>(l: readonly X[], why: string, name?: (x: X) => string): X { return l[this.g.rd(l.length, why, name ? l.map(name) : undefined)]; }
  /** Values in a random order, for tokens laid face down. */
  shuffle<X>(l: readonly X[]): X[] { const a = [...l]; for (let i = a.length - 1; i > 0; i--) { const j = die(this.s.rng, 'setup', i + 1) - 1; [a[i], a[j]] = [a[j], a[i]]; } return a; }
  add(d: ObjDef): Obj { return addObj(this.g, d); }
  /** An NPC on a mark or a square. The rule with the id of its profile says what a Hero beside it can do. */
  npc(m: string, at: string | Sq, x: Omit<Npc, 'm' | 'at'> = {}): Unit | null { return placeNpc(this.g, { m, at: typeof at === 'number' ? at : this.mark(at), ...x }); }
  /** What a party chose under `choices`. */
  choice(key: string): string { return String(this.s.scen[key] ?? ''); }
  /** A number, an expression, or dice such as '1d3 + 1', rolled in the open. */
  roll(e: string | number, why: string): number { const m = /^(\d+)d(\d+)(?:\s*\+\s*(\d+))?$/.exec(String(e).trim()); if (!m) return this.value(e); let n = Number(m[3] ?? 0); for (let i = 0; i < Number(m[1]); i++) n += this.g.roll(Number(m[2]), why); return n; }
  value(e: string | number): number { return value(this.s, e); }
}

const auto = (s: State): boolean => !!s.opts.variants?.includes('auto-setup');
/** The two of competitive play (11167, 11175) change nothing in solo and cooperative play, which has one mode (14699). */
const RIVALS: ReadonlySet<string> = new Set(['matched', 'draft']);
const variant = (s: State, k: string): boolean => !!s.opts.variants?.includes(k) && !(s.opts.mode === 'pve' && RIVALS.has(k));
const fixed = (s: State, k: string): string | undefined => s.opts.variants?.find((v) => v.startsWith(`${k}:`))?.slice(k.length + 1);
const suggest = (s: State, n: number): number => die(s.rng, 'setup', n) - 1;
/** What "Choose for me" answers. */
export const suggested = (q: Ask): string[] | null => { const x = q.ctx.suggest; return typeof x === 'string' ? [x] : Array.isArray(x) ? x : null; };

/** All the ground that the marker in question would take from this square, or null when the question is about no such marker. */
export function groundOf(s: State, q: Ask, at: Sq): Sq[] | null {
  const p = q.ctx.k === 'sec' ? SCN.secondaries.get(String(q.ctx.id))?.place?.find((x) => x.what === q.ctx.what) : undefined;
  return p && !p.spot.of ? covered(s, p.spot, at) : null;
}
/** Asks a party for a setup choice, unless nobody is there to answer or there is nothing to choose. The answer is in f.v.$ either way. */
function put(g: G, f: { v: Record<string, any> }, side: Side, point: AskPoint, u: number, title: string, options: Choice[], hint: string, ctx: Record<string, any> = {}): boolean {
  if (!party(g.s, side)) { f.v.$ = [options[g.rd(options.length, title, options.map((o) => o.label))].id]; return false; }
  if (options.length === 1 || auto(g.s)) { f.v.$ = [hint]; return false; }
  g.ask(side, point, u, title, options, { ent: 'rule.10-1', ctx: { ...ctx, suggest: hint } });
  return true;
}
const squares = (s: State, l: readonly Sq[]): Choice[] => l.map((q) => ({ id: `sq:${q}`, label: squareName(s.map.w, q), sq: q }));
const sqOf = (x: unknown): Sq => Number(String((x as string[])[0]).split(':')[1]);

/* ------------------------------------------------- what the climate brings */

/** 10.2: one Secondary Objective for each party, all different. */
function rollSecondaries(g: G): void {
  const s = g.s, l = T.secondary.get(s.map.climate) ?? [], own = s.opts.variants?.filter((v) => v.startsWith('sec:')).map((v) => v.slice(4)) ?? [], out: string[] = [];
  if (own.includes('none') || !l.length) { s.scen.sec = []; return; }
  if (own.length) out.push(...own);
  else if (variant(s, 'matched')) out.push(l[0].id);
  else for (const p of s.parties) {
    if (!p) continue;
    let r: number;
    do r = g.roll(20, `Secondary Objective for ${p.name}`, { side: p.side }); while (out.includes(l[r - 1].id));
    out.push(l[r - 1].id);
  }
  s.scen.sec = out;
  // Whose objective is it to place? The first is that of the first party. A shared one belongs to the winner.
  g.emit('scenario', { k: 'secondary', ids: out });
}
/** 10.3: one Weather result for the adventure. */
function rollWeather(g: G, again = false): void {
  const s = g.s, l = T.weather.get(s.map.climate) ?? [];
  if (!l.length || variant(s, 'matched') || s.opts.weather === 'none') return;
  const id = (again ? undefined : fixed(s, 'wea') ?? s.opts.weather) ?? (() => { const r = g.roll(6, 'Weather'); return l.find((x) => r >= x.roll[0] && r <= x.roll[1])!.id as string; })();
  s.scen.wea = id;
  g.emit('weather', { id });
}
/** The rules of the Weather in force. A Weather Shift holds back whatever has the mark (5315). */
const weatherRules = (g: G): void => { for (const r of SCN.weathers.get(String(g.s.scen.wea ?? ''))?.rules ?? []) if (C.rules.has(r)) g.s.global.push({ r, id: g.id(), own: -1, wx: 1 }); };
// 11427: a new result in the middle of the adventure begins as it would have at its start.
LANDS.roll = (g) => {
  rollWeather(g, true); weatherRules(g); touch(g.s); moved(g.s);
  for (const x of g.s.global.filter((y) => y.wx === 1).reverse()) for (const t of [...C.rules.get(x.r)!.on].reverse()) if (t.at === 'battleStart' && (!t.if || t.if({ s: g.s, self: -1, tgt: -1, by: -1, own: -1, it: -1, src: null }))) g.push('prog', { c: ctx({ self: -1, own: -1, ent: C.rules.get(x.r)!.ent, rec: 1, ev: 1 }), ps: [{ p: t.prog, i: 0 }] });
};

/* ------------------------------------------------------------ Guard Points */

const LAND = new Set(['chest', 'objective', 'marker', 'altar', 'portal', 'exit', 'shrine', 'relic', 'wagon', 'prisoner', 'ritual', 'hoard', 'stone']);
/** 9.3: the nearest landmark of the scenario, then the nearest major terrain feature, then where the Group starts. */
function guardFor(g: G, at: Sq): Sq {
  const s = g.s, w = s.map.w, near = (l: { sq: Sq; name: string }[]): Sq | null => {
    if (!l.length) return null;
    let d = 1e9; for (const x of l) d = Math.min(d, distHalf(w, at, 1, x.sq, 1));
    const t = l.filter((x) => distHalf(w, at, 1, x.sq, 1) === d);
    return t[g.rd(t.length, 'Guard Point', t.map((x) => x.name))].sq;
  };
  const marks = s.objs.filter((o) => lies(o) && !o.x?.wea && o.x?.guard !== 0 && (LAND.has(o.kind) || !!o.x?.primary || !!o.x?.landmark)).map((o) => ({ sq: objCells(o)[0], name: o.name }));
  return near(marks) ?? near(s.map.features.filter((x) => x.sem?.length && x.cells.length >= 4).map((x) => ({ sq: x.cells.reduce((a, b) => (distHalf(w, at, 1, b, 1) < distHalf(w, at, 1, a, 1) ? b : a)), name: x.name }))) ?? at;
}

/* -------------------------------------------------------------- deployment */

/** Facts that a campaign brings along (`carried` in api.ts, 15265 and 15267). */
const factsFor = (s: State, key: string): { side: Side; n: number; ent: string }[] => ((s.scen.carried as Record<string, unknown> | undefined)?.[key] ?? []) as { side: Side; n: number; ent: string }[];
/** 15363: solo and cooperative play, and the winner's choices of this Setup Roll-off belong to nobody. */
const noWinner = (s: State): boolean => s.opts.mode === 'pve' && factsFor(s, 'noWinner').length > 0;
/** Squares of a party's zone where this combatant may start. */
function deployAt(s: State, def: ScenarioDef, u: Unit, k: number): Sq[] {
  const core = s.map.zones[String((s.scen.zone as string[])[u.side])] ?? [], far = u.kind === 'hero' ? factsFor(s, 'outside').reduce((n, x) => (x.side === u.side ? Math.max(n, x.n) : n), 0) : 0;
  // 15312, 15375: up to 2" outside the zone, on any side of it (D-1043, owner). For one Hero by name, or for up to `v` of the party.
  const w = s.map.w, gone = s.units.filter((x) => x.side === u.side && x.kind === 'hero' && x.at === 'in' && !core.includes(x.sq)).length;
  const ahead = u.kind === 'hero' ? (factsFor(s, 'forward') as { side: Side; n: number; hero?: string; v?: number }[]).reduce((n, x) => (x.side === u.side && (x.hero ? `hero:${x.hero}` === u.key : gone < (x.v ?? 1)) ? Math.max(n, x.n) : n), 0) : 0;
  const onward = (q: Sq): boolean => core.some((z) => distHalf(w, q, 1, z, 1) <= ahead * 2);
  const wide = far ? s.map.type.reduce<Sq[]>((l, _, q) => (core.some((z) => distHalf(s.map.w, q, 1, z, 1) <= far * 2) ? [...l, q] : l), []) : core, zone = ahead ? [...wide, ...s.map.type.reduce<Sq[]>((l, _, q) => (!wide.includes(q) && onward(q) ? [...l, q] : l), [])] : wide, own = u.kind === 'hero' ? def.deploy.slot?.(s, u.side, k) ?? null : null;
  const g = G2(s), o = occ(s), foes = def.deploy.gap ? s.units.filter((x) => x.at === 'in' && x.kind === 'hero' && x.side !== u.side) : [];
  const set = new Set(zone), ok = (q: Sq, z: Set<Sq>): boolean => z.has(q) && canPlace(g, o, q, u.sz) && !foes.some((x) => distHalf(s.map.w, q, u.sz, x.sq, x.sz) < def.deploy.gap! * 2);
  if (own) { const l = own.filter((q) => ok(q, set)); if (l.length) return l; }
  const l = zone.filter((q) => ok(q, set));
  return l.length ? l : zone.filter((q) => canPlace(g, o, q, u.sz));
}
/** A sound place: near the objective for those who fight at arm's length, behind them for the rest, and close to friends. */
function goodSpot(s: State, u: Unit, l: readonly Sq[]): Sq {
  const w = s.map.w, h = s.map.h, goals = s.objs.filter((o) => lies(o) && (o.x?.primary || o.kind === 'chest')).flatMap(objCells), mid = ((h >> 1) * w) + (w >> 1);
  const far = u.powers.length > 2 || gear(s, u).weapons.some((x) => x && !!x.range && !x.traits.includes('thrown')), mates = s.units.filter((x) => x.side === u.side && x.at === 'in');
  const g = G2(s), cover = (q: Sq): number => { let n = 0; for (const [a, b] of [[0, -1], [1, 0], [0, 1], [-1, 0]]) { const x = (q % w) + a, y = ((q / w) | 0) + b; if (x >= 0 && y >= 0 && x < w && y < h && g.type[y * w + x] > 0) n++; } return Math.min(2, n); };
  let best = l[0], top = 1e9;
  for (const q of l) {
    const to = goals.length ? Math.min(...goals.map((x) => distHalf(w, q, u.sz, x, 1))) : distHalf(w, q, u.sz, mid, 1);
    const near = mates.length ? Math.min(...mates.map((m) => distHalf(w, q, u.sz, m.sq, m.sz))) : 4, v = Math.abs(to - (far ? 4 : 0)) + distHalf(w, q, u.sz, mid, 1) / 4 + Math.abs(near - 4) * 2 - cover(q) * (far ? 3 : 1);
    if (v < top) { top = v; best = q; }
  }
  return best;
}
const waiting = (s: State, side: Side, kind: string): Unit[] => s.units.filter((u) => u.side === side && u.kind === kind && u.at === 'reserve' && !u.x?.late);

/* --------------------------------------------------------------- the frame */

interface Spot { side: Side; k: 'mark' | 'sec' | 'wea' | 'group'; id: string; i: number; /** Its number, where one instruction places several. */ j?: number; what: string; ent?: string }
const CLOCKS = ['clock.collapse', 'clock.swarm', 'clock.ritual', 'clock.pursuit'];
defOps({
  /** Everything between the choice of a scenario and Round 1. */
  adventure(g, f) {
    const s = g.s, v = f.v as Record<string, any>, def = DEF.of(s)!, a = new Setup(g, def), sides = ([0, 1] as Side[]).filter((x) => party(s, x)), core = s.rules.id === 'core';
    // Whatever a step sets off, such as ground that changes under somebody, runs before the next question.
    while (!g.next.length && !g.pending.length) switch (f.step) {
      case 0: {
        g.emit('scenario', { k: 'start', id: def.id, apl: s.apl, size: s.opts.size });
        // 10.6.3: Luck for the party with the lower APL.
        if (sides.length === 2) {
          const l = sides.map((x) => aplOf(party(s, x)!.heroes.map((h) => s.units[h].lvl))), d = Math.abs(l[0] - l[1]), low: Side = l[0] < l[1] ? 0 : 1;
          if (d && s.rules.luck) { for (const h of party(s, low)!.heroes) s.units[h].luck += d; g.emit('note', { k: 'lowerApl', side: low, n: d, ent: 'rule.10-6-3.lower-apl-party-bonus' }); }
        }
        if (core) { if (variant(s, 'draft') && !variant(s, 'matched')) { f.step = 1; break; } rollSecondaries(g); }
        f.step = 3;
        break;
      }
      case 1: {
        // Secondary Objective Draft: two results for each party, one kept.
        const l = T.secondary.get(s.map.climate) ?? [], seen = (v.seen ??= []) as number[], kept = (v.kept ??= []) as string[], side = sides[kept.length];
        if (side === undefined) { s.scen.sec = kept; g.emit('scenario', { k: 'secondary', ids: kept }); f.step = 3; break; }
        const two: string[] = [];
        while (two.length < 2) { const r = g.roll(20, `Secondary Objective for ${party(s, side)!.name}`, { side }); if (seen.includes(r)) continue; seen.push(r); two.push(l[r - 1].id); }
        v.two = two; f.step = 2;
        if (put(g, f, side, 'setup', -1, 'Keep which Secondary Objective?', two.map((id) => ({ id, label: C.name(id), ent: id })), two[0])) return;
        break;
      }
      case 2: { (v.kept as string[]).push((take(f) as string[])[0]); f.step = 1; break; }
      case 3: {
        if (core) rollWeather(g);
        // The Setup Roll-off (11076).
        let win: Side = 0;
        const sure = (s.scen.carried as { rolloff?: Side } | undefined)?.rolloff;
        if (sides.length === 2 && sure !== undefined) win = sure;
        else if (sides.length === 2) for (;;) { const r = sides.map((x) => g.roll(20, `Setup Roll-off for ${party(s, x)!.name}`, { side: x })); if (r[0] !== r[1]) { win = r[0] > r[1] ? 0 : 1; break; } }
        s.scen.winner = win;
        s.scen.secOf = Object.fromEntries(((s.scen.sec ?? []) as string[]).map((id, i, l) => [id, sides.length === 1 ? 0 : l.length === 1 ? win : i]));
        g.emit('scenario', { k: 'rolloff', side: win });
        f.step = 4;
        break;
      }
      case 4: {
        // Roles come before zones where the role decides the zone.
        const r = def.roles;
        if (!r) { f.step = 7; break; }
        if (a.pve) { s.scen.roles = [r.pve, '']; f.step = 7; break; }
        const own = fixed(s, 'role');
        if (own) { s.scen.roles = own.split(',') as unknown as Json; f.step = 7; break; }
        if (r.how === 'd2') { const n = g.roll(2, 'Role assignment'), first = a.winner; s.scen.roles = [0, 1].map((x) => ((x === first) === (n === 1) ? r.names[0] : r.names[1])); g.emit('scenario', { k: 'roles', roles: s.scen.roles }); f.step = 7; break; }
        f.step = 5;
        break;
      }
      case 5: {
        const r = def.roles!, side = sides.find((x) => party(s, x)!.secret === undefined);
        if (side === undefined) { s.scen.roles = [0, 1].map((x) => String((party(s, x as Side)!.secret as { role: string }).role)); for (const x of sides) delete party(s, x)!.secret; g.emit('scenario', { k: 'roles', roles: s.scen.roles }); f.step = 7; break; }
        v.side = side; f.step = 6;
        if (put(g, f, side, 'setup', -1, 'Choose your role in secret.', r.names.map((n) => ({ id: n, label: n })), r.names[suggest(s, 2)], { secret: 1 })) return;
        break;
      }
      case 6: { party(s, v.side)!.secret = { role: (take(f) as string[])[0] }; f.step = 5; break; }
      case 7: {
        const z = def.deploy.zones, by = def.deploy.by ?? 'choice';
        if (by === 'same') { s.scen.zone = [z[0], z[0]]; s.scen.zones = [z[0]]; f.step = 31; break; }
        if (by === 'roles') { const n = def.roles!.names; s.scen.zone = [0, 1].map((x) => z[a.role(x as Side) === n[1] ? 1 : 0]); s.scen.zones = sides.map((x) => (s.scen.zone as string[])[x]); f.step = 31; break; }
        f.step = 8;
        if (def.deploy.edges) {
          // 17641: any edge, chosen before there is terrain to look at. The suggestion is an edge where the map from the seed has a zone already.
          const full = s.map, hint = edgeOf(s, z[suggest(s, z.length)]), bare = auto(s) ? null : bareMap(s), l = bare ? Object.keys(bare.zones) : [hint];
          if (bare) setMap(s, bare);
          if (put(g, f, noWinner(s) ? 1 : a.winner, 'setup', -1, `Choose your ${def.deploy.word}.`, l.map((id) => ({ id, label: bare ? zoneName(s, bare.zones[id]) : id, ...(bare ? { sq: bare.zones[id][bare.zones[id].length >> 1] } : {}) })), hint, { zones: l })) return;
          if (bare) setMap(s, full);
          break;
        }
        if (put(g, f, noWinner(s) ? 1 : a.winner, 'setup', -1, `Choose your ${def.deploy.word}.`, z.map((id) => { const c = s.map.zones[id]; return { id, label: zoneName(s, c), sq: c[c.length >> 1] }; }), z[suggest(s, z.length)], { zones: z })) return;
        break;
      }
      case 8: {
        const z = def.deploy.zones, pick = (take(f) as string[])[0], own = def.deploy.edges ? takeEdge(s, pick as SideName) : pick, other = z.find((x) => x !== own) ?? own;
        s.scen.zone = a.winner === 0 ? [own, other] : [other, own];
        s.scen.zones = sides.map((x) => (s.scen.zone as string[])[x]);
        g.emit('scenario', { k: 'zones', zone: s.scen.zone });
        f.step = 31;
        break;
      }
      case 31: {
        // 17639: terrain that the parties place themselves, one piece after another.
        const defs = variant(s, 'by-hand') ? def.terrain ?? remaining(s, def) : [];
        if (!defs.length) { f.step = 23; break; }
        v.land = startLand(s, def, defs); f.step = 32;
        break;
      }
      case 32: {
        const l = v.land as Land, x = l.wait[0], d = l.defs[x?.d ?? 0];
        if (!x) { endLand(s, l); delete v.land; f.step = 23; break; }
        v.side = a.pve || d.who === 'winner' ? a.winner : l.turn % 2 === 0 ? a.loser : a.winner;
        f.step = 33;
        const k = d.kinds ?? [x.p.kind];
        if (put(g, f, v.side as Side, 'setup', -1, `Choose ${d.what}.`, k.map((id) => ({ id, label: KINDS[id].name })), k.includes(x.p.kind) ? x.p.kind : k[0], { what: d.what, k: 'terrain' })) return;
        break;
      }
      case 33: {
        const l = v.land as Land, x = l.wait[0], d = l.defs[x.d], kind = (v.kind = (take(f) as string[])[0]) as string;
        f.step = 34;
        const ways = d.across ? waysOf(s, x.p) : null, at = ways ? [] : landSpots(s, l, x, d, kind), own = cornerOf(s, x.p);
        if (!ways && !at.length) { v.$ = [`sq:${own}`]; break; }
        const hint = ways ? ways[0].id : `sq:${at.includes(own) ? own : at[suggest(s, at.length)]}`;
        if (put(g, f, v.side as Side, 'setup', -1, `Place ${d.what}.`, ways ? ways.map(({ id, label }) => ({ id, label })) : squares(s, at), hint, { what: d.what, k: 'terrain', ...(ways ? {} : { shape: shapeOf(s, x.p), kind }) })) return;
        break;
      }
      case 34: {
        const l = v.land as Land, x = l.wait[0], d = l.defs[x.d], at = take(f) as string[], way = d.across ? waysOf(s, x.p).find((y) => y.id === at[0])! : null;
        putLand(s, l, v.kind as string, way ? way.cells : sqOf(at));
        if (d.who === 'turns') l.turn++;
        g.emit('scenario', { k: 'terrain', id: x.p.id, side: v.side });
        f.step = 32;
        break;
      }
      case 23: {
        // What else the scenario leaves to one party before anything stands: an exit, a quadrant, a side of the river (12325, 13078).
        const c = (def.choices ?? [])[(v.c ??= 0) as number];
        if (!c) { f.step = 9; break; }
        const l = c.options(a);
        f.step = 24;
        if (!l.length) { v.$ = ['']; break; }
        if (put(g, f, noWinner(s) || c.who === 'loser' ? (noWinner(s) ? 1 : a.loser) : a.winner, 'setup', -1, c.title, l, l[suggest(s, l.length)].id)) return;
        break;
      }
      case 24: { const c = def.choices![v.c as number]; s.scen[c.key] = (take(f) as string[])[0]; g.emit('scenario', { k: 'choice', key: c.key, id: s.scen[c.key] }); v.c++; f.step = 23; break; }
      case 9: {
        // Objects first, on the squares that the map gives. The parties may move those that are theirs to place.
        s.scen.marks = {};
        for (const d of def.objects?.(a) ?? []) a.add(d);
        // R-61: in solo and cooperative play the allied party makes every alternating placement. R-263: otherwise the loser of the Setup Roll-off begins, unless a rule names the winner.
        const q: Spot[] = [], both = (first: Side, n: number): Side => (a.pve || (n % 2 === 0) === (first === 0) ? 0 : 1);
        for (const p of def.placing ?? []) p.marks.filter((m) => a.has(m) && s.objs.some((o) => o.key === m)).forEach((m, i) => q.push({ side: both(p.first === 'winner' ? a.winner : a.loser, i), k: 'mark', id: m, i: (def.placing ?? []).indexOf(p), what: p.what }));
        // 11092: each party places what its own Secondary Objective needs, turn about, the winner first.
        const sec = (s.scen.sec ?? []) as string[], own = sides.map((x): Spot[] => sec.filter((_, i) => (sides.length === 1 || (sec.length === 1 ? a.winner === x : i === x))).flatMap((id) => (SCN.secondaries.get(id)?.place ?? []).flatMap((p, i) => Array.from({ length: p.n === undefined ? 1 : a.roll(p.n, p.what) }, (_, j) => ({ side: x, k: 'sec' as const, id, i, ...(p.n === undefined ? {} : { j }), what: p.what, ent: id })))));
        const turn = sides.length === 2 && a.winner === 1 ? [1, 0] : [0, 1];
        while (own.some((l) => l.length)) for (const x of turn) { const y = own[x]?.shift(); if (y) q.push(y); }
        const w = SCN.weathers.get(String(s.scen.wea ?? ''));
        let n = 0;
        w?.place?.forEach((p, i) => { for (let k = 0, m = a.roll(p.n, p.what); k < m; k++) q.push({ side: both(a.loser, n++), k: 'wea', id: w.id, i, what: p.what, ent: w.id }); });
        v.q = q; v.at = 0; v.sec = {}; v.wea = [];
        f.step = 10;
        break;
      }
      case 10: {
        const q = v.q as Spot[], x = q[v.at as number];
        if (!x) { f.step = 12; break; }
        if (x.k !== 'mark' && def.lays) keep(s, s.map.id, 'core', def.lays(s));
        const own = x.k === 'mark' ? def.placing![x.i].spot : null, names = x.k !== 'mark' ? spec(x).of : undefined, l = names ? names(s) : x.k !== 'mark' ? spotsOrNear(s, spec(x)) : own ? spots(s, own, s.objs.find((o) => o.key === x.id)?.id) : markSpots(s, x.id);
        if (!l.length) { if (!names) g.emit('note', { k: 'noRoom', what: x.what }); v.at++; break; }
        const hint = x.k === 'mark' && l.includes(markOf(s, x.id)) ? `sq:${markOf(s, x.id)}` : `sq:${l[suggest(s, l.length)]}`;
        f.step = 11;
        // A mark that the map has placed is as random as any choice of a missing opponent.
        if (x.k === 'mark' && !party(s, x.side)) { v.$ = [hint]; break; }
        if (put(g, f, x.side, 'setup', -1, `${names ? 'Choose' : 'Place'} ${x.what}.`, squares(s, l), hint, { what: x.what, k: x.k, id: x.id })) return;
        break;
      }
      case 11: {
        const x = (v.q as Spot[])[v.at as number], at = sqOf(take(f));
        v.at++; f.step = 10;
        if (x.k === 'mark') { (s.scen.marks as Record<string, Sq>)[x.id] = at; const o = s.objs.find((y) => y.key === x.id); if (o) { o.sq = at; g.emit('place', { obj: o.id, sq: at, kind: o.kind, name: o.name, how: 'object' }); moved(s); touch(s); } break; }
        const p = x.k === 'sec' ? SCN.secondaries.get(x.id)!.place![x.i] : SCN.weathers.get(x.id)!.place![x.i];
        const key = x.k === 'sec' ? `${p.key}${x.j === undefined ? '' : x.j + 1}` : '';
        if (x.k === 'sec' && !p.spot.of) { const l = covered(s, p.spot, at); if (l.length > 1 || !p.obj) keep(s, x.id, key, l, spec(x).solid?.(s, at, l)); if (p.spot.free) keep(s, x.id, `${key}-way`, p.spot.free(s, l)); }
        if (p.obj) a.add({ ...p.obj, at, key: x.k === 'sec' ? key : `${p.key}${(v.wea as Sq[]).length + 1}`, x: { pass: true, ...p.obj.x, ...(x.k === 'sec' ? { sec: x.id } : { wea: x.id }) } });
        if (p.spot.of) ((s.scen as Record<string, unknown>).$named = { ...(s.scen.$named as Record<string, Sq> | undefined), [p.key]: at });
        if (x.k === 'sec') { ((v.sec as Record<string, Record<string, Sq>>)[x.id] ??= {})[key] = at; const gd = (p as NonNullable<SecondaryDef['place']>[number]).group; if (gd) (v.late ??= []).push({ id: x.id, i: x.i, at }); } else (v.wea as Sq[]).push(at);
        break;
      }
      case 12: {
        def.prepare?.(a);
        for (const id of (s.scen.sec ?? []) as string[]) SCN.secondaries.get(id)?.prepare?.(a, (v.sec as Record<string, Record<string, Sq>>)[id] ?? {}, release(s, id));
        delete s.scen.$held; delete s.scen.$shut;
        SCN.weathers.get(String(s.scen.wea ?? ''))?.prepare?.(a, v.wea as Sq[]);
        // Random Monster Groups are rolled and numbered first (11035).
        const own = (v.groups = def.groups?.(a) ?? []) as GroupDef[], late = (v.late ?? []) as { id: string }[], keep = own.length + (def.reserve ?? 0) + late.length + ((s.scen.sec ?? []) as string[]).reduce<number>((n, id) => n + (SCN.secondaries.get(id)?.reserve ?? 0), 0);
        const heroes = sides.reduce<number>((n, x) => n + party(s, x)!.heroes.length, 0), list = def.random ?? [];
        const n = core || def.finalGroups !== undefined ? finalGroups(heroes, 0, def.finalGroups) + (core ? Number(fixed(s, 'groups') ?? 0) : 0) : list.length;
        const free: number[] = [], made: Pack[][] = [], lay: (Lay & { spot?: SpotSpec; def: RandomDef; i: number })[] = [];
        for (let i = 0; i < Math.max(0, Math.min(n, 6 - keep)); i++) {
          const d: RandomDef = list.length ? { ...list[i % list.length] } : {}, again = i >= list.length && list.length > 0;
          if (again) { delete d.round; delete d.edge; delete d.wait; delete d.awake; delete d.x; }
          const p = d.fixed?.(s) ?? rollPack(g, s, s.map.climate, made, s.opts.size);
          if (!d.fixed) free.push(i);
          made.push(p);
          const mark = !again && d.at ? d.at : `g${i + 1}`, at = (s.scen.marks as Record<string, Sq> | undefined)?.[mark] ?? s.map.marks[mark]?.[0] ?? farSpot(s, s.map.marks[d.at ?? 'g1']?.[0] ?? 0, lay.map((y) => y.at));
          lay.push({ name: packName(p, (m) => calls(s, m)), at, units: p.flatMap((y) => Array.from({ length: swarm(s, y.mon, y.n, !!def.minionSwarm) }, () => ({ m: y.mon }))), awake: d.awake, wait: !!d.round || !!d.wait, x: { ...(d.x ?? {}), rnd: 1, ...(d.round ? { round: d.round, idx: i } : {}) }, ...(d.guard ? { guard: a.mark(d.guard) } : {}), def: d, i, mark, ...(d.place ? { spot: d.place } : {}) });
        }
        v.lay = lay.map(({ def: _d, spot: _s, ...y }) => y); v.i = 0; v.made = made; v.free = free;
        f.step = 21;
        break;
      }
      case 21: {
        // Game Trail (15319): the party may reroll the result of one Random Monster Group.
        const x = factsFor(s, 'regroup').flatMap((y) => Array.from({ length: y.n }, () => y))[(v.again ??= 0) as number], of = v.free as number[], lay = v.lay as Lay[];
        if (!x || !of.length) { f.step = 13; break; }
        f.step = 22;
        if (put(g, f, x.side, 'setup', -1, `${C.name(x.ent)}: reroll one Monster Group?`, [...of.map((i) => ({ id: String(i), label: `Reroll Group ${i + 1}: ${lay[i].name}` })), { id: 'no', label: 'Keep them all' }], 'no', { ent: x.ent })) return;
        break;
      }
      case 22: {
        const a1 = (take(f) as string[])[0], i = Number(a1), made = v.made as Pack[][];
        v.again++; f.step = 21;
        if (a1 === 'no') break;
        const p = rollPack(g, s, s.map.climate, made.filter((_, j) => j !== i), s.opts.size);
        made[i] = p;
        Object.assign((v.lay as Lay[])[i], { name: packName(p, (m) => calls(s, m)), units: p.flatMap((y) => Array.from({ length: swarm(s, y.mon, y.n, !!def.minionSwarm) }, () => ({ m: y.mon }))) });
        break;
      }
      case 13: {
        // Groups that the parties place themselves.
        const lay = v.lay as (Lay & { i: number })[], x = lay[v.i as number];
        if (!x) { f.step = 25; break; }
        const d = entryOf(def, x.i);
        if (!d?.place) { v.i++; break; }
        const l = spots(s, { size: Math.max(1, D.profile(x.units[0].m).sz), ...d.place }), hint = `sq:${l.includes(x.at) || !l.length ? x.at : l[suggest(s, l.length)]}`, nth = lay.slice(0, v.i as number).filter((y) => entryOf(def, y.i)?.place).length;
        // R-263: without `first` the loser of the Setup Roll-off has the first Group. R-61: with one party, all of them are its own.
        const side: Side = a.pve ? 0 : (nth % 2 === 0) === (d.first === 'winner') ? a.winner : a.loser;
        f.step = 14;
        if (!l.length) { v.$ = [hint]; break; }
        if (put(g, f, side, 'setup', -1, `Place Monster Group ${x.i + 1}: ${x.name}.`, squares(s, l), hint, { what: x.name, k: 'group' })) return;
        break;
      }
      case 25: {
        // Monsters of the scenario whose exact place is left to a party (13643).
        const q = (v.groups as GroupDef[]).flatMap((x, i) => x.units.flatMap((y, j) => (y.place ? [{ i, j }] : []))), at = q[0];
        if (!at) { f.step = 19; break; }
        const x = (v.groups as GroupDef[])[at.i], y = x.units[at.j], sz = D.profile(y.m).sz, near = spotsOrNear(s, { size: Math.max(1, sz), ...def.posts?.[y.key ?? ''] });
        // Nobody is offered a place where another Monster of these has been put already.
        const put1 = (v.groups as GroupDef[]).flatMap((z) => z.units.filter((o) => o.exact).map((o) => ({ q: o.at as Sq, sz: D.profile(o.m).sz }))), l = near.filter((q) => put1.every((o) => distHalf(s.map.w, q, sz, o.q, o.sz) > 0)), own = typeof y.at === 'number' ? y.at : a.has(y.at) ? a.mark(y.at) : l[0];
        f.step = 26;
        if (!l.length) { v.$ = [`sq:${own}`]; break; }
        if (put(g, f, noWinner(s) ? 1 : x.by === 'winner' ? a.winner : a.loser, 'setup', -1, `Place ${y.name ?? D.profile(y.m).name}.`, squares(s, l), `sq:${l.includes(own) ? own : l[suggest(s, l.length)]}`, { what: x.name, k: 'group' })) return;
        break;
      }
      case 26: {
        const q = (v.groups as GroupDef[]).flatMap((x, i) => x.units.flatMap((y, j) => (y.place ? [{ i, j }] : []))), { i, j } = q[0];
        const x = (v.groups as GroupDef[])[i], { place: _, ...y } = x.units[j];
        // The list of those that are left gets shorter by the one that has its place.
        x.units[j] = { ...y, at: sqOf(take(f)), exact: true }; f.step = 25;
        break;
      }
      case 19: {
        // Scout's Vantage (15265): one random Group, up to 4" from where it would stand. When both parties bring one, the winner of the Setup Roll-off chooses the order (15254).
        const q = (v.shifts ??= factsFor(s, 'shift')) as ReturnType<typeof factsFor>, l = (v.lay as Lay[]).filter((y) => !y.wait);
        if (!q.length || !l.length) { f.step = 15; break; }
        if (new Set(q.map((y) => y.side)).size > 1) {
          f.step = 27;
          if (put(g, f, a.winner, 'setup', -1, `Both parties have a ${C.name(q[0].ent)}. Whose is resolved first?`, sides.map((y) => ({ id: `side:${y}`, label: party(s, y)!.name })), `side:${a.winner}`, { ent: q[0].ent })) return;
          break;
        }
        f.step = 28;
        break;
      }
      case 27: { const first = Number(String((take(f) as string[])[0]).split(':')[1]); v.shifts = [...(v.shifts as { side: Side }[])].sort((x, y) => Number(y.side === first) - Number(x.side === first)); f.step = 28; break; }
      case 28: {
        const x = (v.shifts as ReturnType<typeof factsFor>)[(v.shift ??= 0) as number], l = (v.lay as Lay[]).filter((y) => !y.wait);
        if (!x) { f.step = 15; break; }
        const t = l[g.rd(l.length, C.name(x.ent), l.map((y) => y.name))], w = s.map.w, sz = D.profile(t.units[0].m).sz, at = s.map.type.reduce<Sq[]>((o, _, y) => (distHalf(w, y, 1, t.at, 1) <= 8 && canPlace(G2(s), occ(s), y, sz) ? [...o, y] : o), []);
        v.shifted = (v.lay as Lay[]).indexOf(t); f.step = 20;
        if (!at.length) { v.$ = [`sq:${t.at}`]; break; }
        if (put(g, f, x.side, 'setup', -1, `Place ${t.name} up to 4" from here.`, squares(s, at), `sq:${at.includes(t.at) ? t.at : at[0]}`, { what: t.name, k: 'group' })) return;
        break;
      }
      case 20: { (v.lay as Lay[])[v.shifted as number].at = sqOf(take(f)); v.shift++; f.step = 28; break; }
      case 14: { const x = (v.lay as Lay[])[v.i as number]; x.at = sqOf(take(f)); keep(s, s.map.id, `group${v.i}`, cellsOf(s.map.w, x.at, D.profile(x.units[0].m).sz)); v.i++; f.step = 13; break; }
      case 15: {
        delete s.scen.$held;
        const lay = v.lay as (Lay & { i: number })[], termsOf = (i: number): SpotSpec | undefined => { const d = entryOf(def, i); return d?.place ?? d?.spot; };
        for (const x of lay) layGroup(g, { ...x, spot: termsOf(x.i), guard: x.guard ?? guardFor(g, x.at) });
        for (const x of v.groups as GroupDef[]) {
          const us = x.units.map((y) => ({ ...y, at: typeof y.at === 'number' ? y.at : a.mark(y.at) })), at = us[0].at;
          layGroup(g, { name: x.name, at, units: us, awake: x.awake, hostileToAll: x.hostileToAll, x: x.x, guard: x.guard ? a.mark(x.guard) : guardFor(g, at) });
        }
        for (const x of (v.late ?? []) as { id: string; i: number; at: Sq }[]) {
          const d = SCN.secondaries.get(x.id)!.place![x.i].group!;
          layGroup(g, { name: d.name, at: x.at, units: d.units.flatMap((y) => Array.from({ length: swarm(s, y.m, a.roll(y.n, d.name), !!def.minionSwarm) }, () => ({ m: y.m }))), awake: d.awake, hostileToAll: d.hostileToAll, noCv: d.noCv, x: { ...(d.x ?? {}), sec: x.id }, guard: x.at });
        }
        for (const id of (s.scen.sec ?? []) as string[]) SCN.secondaries.get(id)?.settled?.(s);
        const rules = [...(def.rules ?? []), ...((s.scen.sec ?? []) as string[]).flatMap((id) => SCN.secondaries.get(id)?.rules ?? []), 'core.bearer', 'core.arrivals'];
        // 14789: a scenario that assigns no clock rolls for one.
        const clock = !a.pve ? undefined : def.clock ?? (core ? CLOCKS[g.roll(4, 'Pressure Clock') - 1] : undefined);
        if (clock) { rules.push(clock); s.scen.clock = clock; CLOCK.start(a, clock); }
        for (const r of rules) if (C.rules.has(r)) s.global.push({ r, id: g.id(), own: -1 });
        weatherRules(g);
        moved(s); touch(s);
        // 15374: one treasure marker with a hidden face, for everybody to see, before anyone is deployed.
        for (const x of factsFor(s, 'treasure')) { const l = s.objs.filter((o) => lies(o) && o.known && o.secret !== undefined && (o.kind === 'chest' || o.kind === 'treasure' || !!o.x?.n || !!o.tags?.includes('chest'))); if (l.length) reveal(g, l[g.rd(l.length, C.name(x.ent), l.map((o) => o.name))]); }
        v.turn = sides.length === 2 ? a.loser : 0; v.placed = [0, 0]; v.held = 0; f.step = 29;
        break;
      }
      case 29: {
        // 16172, 16640: in the teaching games each party chooses what its Heroes hold before anyone is deployed. A core party has done so already (3364).
        const l = s.rules.id === 'core' ? [] : [v.turn as Side, (1 - (v.turn as number)) as Side].flatMap((x) => waiting(s, x, 'hero')), u = l[v.held as number];
        if (!u) { f.step = 16; break; }
        const held = u.items.filter((x) => x.slot === 'main' || x.slot === 'off' || x.slot === 'both').map((x) => x.name ?? C.name(x.e)), k = grips(s, u).filter((x) => x.id);
        f.step = 30;
        if (put(g, f, u.side as Side, 'setup', u.id, `What does ${u.name} hold?`, [{ id: 'keep', label: held.length ? `As now: ${held.join(' and ')}` : 'As now: nothing' }, ...k.map((x) => ({ id: x.id, label: x.label }))], 'keep', { k: 'hands' })) return;
        break;
      }
      case 30: {
        const l = [v.turn as Side, (1 - (v.turn as number)) as Side].flatMap((x) => waiting(s, x, 'hero')), u = l[v.held as number], x = (take(f) as string[])[0];
        v.held++; f.step = 29;
        const h = x === 'keep' ? null : grips(s, u).find((y) => y.id === x)?.h;
        if (h) hold(g, s, u, h);
        break;
      }
      case 16: {
        // Heroes one at a time, the loser first, then whoever the parties hired.
        const kind = ['hero', 'hireling', 'companion'].find((k) => sides.some((x) => waiting(s, x, k).length));
        if (!kind) { f.step = 18; break; }
        let side = v.turn as Side;
        if (!waiting(s, side, kind).length) side = (1 - side) as Side;
        const l = waiting(s, side, kind), u = l.find((x) => x.id === v.u) ?? l[0], at = deployAt(s, def, u, (v.placed as number[])[side]);
        v.side = side; v.u = u.id; f.step = 17;
        if (!at.length) throw new Error(`No room to deploy ${u.name}`);
        if (put(g, f, side, 'deploy', u.id, `Place ${u.name}.`, [...squares(s, at), ...l.filter((x) => x !== u).map((x) => ({ id: `u:${x.id}`, label: `Place ${x.name} first`, u: x.id }))], `sq:${goodSpot(s, u, at)}`)) return;
        break;
      }
      case 17: {
        const x = (take(f) as string[])[0];
        f.step = 16;
        if (x.startsWith('u:')) { v.u = Number(x.slice(2)); break; }
        const u = s.units[v.u as number], q = Number(x.slice(3));
        stand(s, u, q); (v.placed as number[])[u.side as 0]++; v.u = -1; v.turn = 1 - (v.side as number);
        g.emit('place', { u: u.id, sq: q, z: u.z, how: 'deploy' });
        break;
      }
      case 18: {
        def.ready?.(a);
        g.emit('scenario', { k: 'ready', id: def.id });
        return g.pop();
      }
      default: throw new Error(`adventure: step ${f.step}`);
    }

    function spec(x: Spot): SpotSpec { const p = x.k === 'sec' ? SCN.secondaries.get(x.id)!.place![x.i] : SCN.weathers.get(x.id)!.place![x.i]; return x.k === 'wea' ? { ...p.spot, size: p.spot.size ?? 1 } : p.obj && !p.spot.solid && (Number((p.obj.terrain as { type?: number } | undefined)?.type ?? 0) >= 2 || (p.obj.x && 'pass' in p.obj.x && p.obj.x.pass !== true)) ? { ...p.spot, solid: (_, _q, l) => l } : p.spot; }
  },
});
/** Set by clock.ts: what a Pressure Clock puts on the board. */
export const CLOCK: { start: (a: Setup, id: string) => void } = { start: () => {} };

/** What the text says of the place of the i-th random Group: its own instruction, or one that is meant for each of them (13448). A numbered instruction is not copied (10.6.5). */
const entryOf = (def: ScenarioDef, i: number): RandomDef | undefined => { const l = def.random ?? [], d = l[i % Math.max(1, l.length)]; return i < l.length || d?.each ? d : undefined; };
/** Repeated placement patterns: the nearest place that is not within 6" of another random Group (10.6.5). */
function farSpot(s: State, at: Sq, others: Sq[]): Sq {
  const g = G2(s), o = occ(s), w = s.map.w;
  let best = -1, d = 1e9, any = -1, e = 1e9;
  for (let q = 0; q < g.n; q++) {
    if (!canPlace(g, o, q, 1)) continue;
    const n = distHalf(w, at, 1, q, 1);
    if (n < e) { e = n; any = q; }
    if (n < d && others.every((x) => distHalf(w, x, 1, q, 1) > 12)) { d = n; best = q; }
  }
  return best >= 0 ? best : any;
}
/** Where a zone lies: 'North edge', 'South-west corner', ... */
export function zoneName(s: State, c: readonly Sq[]): string {
  const { w, h } = s.map; let x = 0, y = 0;
  for (const q of c) { x += q % w; y += (q / w) | 0; }
  x /= c.length; y /= c.length;
  const ns = y < h * 0.4 ? 'North' : y > h * 0.6 ? 'South' : '', ew = x < w * 0.4 ? 'west' : x > w * 0.6 ? 'east' : '';
  return ns && ew ? `${ns}${ew} corner` : ns ? `${ns} edge` : ew ? `${ew[0].toUpperCase()}${ew.slice(1)} edge` : 'Centre';
}
