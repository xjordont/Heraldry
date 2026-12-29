// Things on the battlefield that are not combatants: markers, chests, carried objectives, loot, and the way out (10, 10.5.9, 7.6).
import { take, type G, type Handler } from '../engine/core.ts';
import type { Ctx } from '../engine/flow.ts';
import { dropItem } from '../engine/actors.ts';
import { C } from '../engine/content.ts';
import { dropObj, FOUND, freeNear, party, takeObj } from '../engine/battle.ts';
import { compile, type ECtx } from '../engine/expr.ts';
import { cellsOf, distHalf } from '../engine/geom.ts';
import { leave } from '../engine/hp.ts';
import { EXITS, arrive, moverOf, speedOf } from '../engine/move.ts';
import { pathTo, reach } from '../engine/path.ts';
import { ABOUT, checkWords } from '../engine/facts.ts';
import { fit, mayCarry, removeObj, RETAKE } from '../engine/object.ts';
import { flag, moved, touch } from '../engine/query.ts';
import { G2, objCells, occ, on, treads } from '../engine/space.ts';
import { lasting } from '../engine/setup.ts';
import type { Lasting } from '../engine/api.ts';
import type { Choice, Json, Obj, Op, RuleSpec, Side, Sq, State, Uid, Unit } from '../engine/types.ts';
import { DEF } from './registry.ts';
import { LOOT, priceOf, type Haul } from './treasure.ts';
import type { Coin, ObjDef } from './types.ts';

/** 2 + (4 x APL), the unit in which scenarios pay. */
export const coin = (s: State): number => 2 + 4 * s.apl;
const look = (s: State, u: Uid = -1): ECtx => ({ s, self: u, tgt: u, by: u, own: u, it: u, src: null });
/** An expression of a scenario: `coin`, `apl`, `size`, and `n('name')` for its counters. */
export const value = (s: State, e: string | number, u: Uid = -1): number => (typeof e === 'number' ? e : Number(compile(e)({ ...look(s, u), names: { coin: coin(s) } } as unknown as ECtx)));

/* ----------------------------------------------------------------- finding */

export const obj = (s: State, key: string): Obj | undefined => s.objs.find((o) => o.key === key);
export const objs = (s: State, kind: string): Obj[] => s.objs.filter((o) => o.kind === kind);
export const lies = (o: Obj | undefined): o is Obj => !!o && !o.gone && o.held < 0 && o.sq >= 0;
/** Where it is now: on the ground, or with whoever carries it. */
export const whereIs = (s: State, o: Obj): Sq => (o.held >= 0 ? s.units[o.held].sq : o.sq);
export const markOf = (s: State, id: string): Sq => { const at = (s.scen.marks as Record<string, Sq> | undefined)?.[id]; if (at !== undefined) return at; const m = s.map.marks[id]; if (!m?.length) throw new Error(`The map has no mark "${id}"`); return m[0]; };

/** Where somebody stands, and after forced movement (the only trigger with `how` beside a trail) every square that they were carried across: it is movement (1359), and goes its whole way before anything hears of it. */
export const wayOf = (u: Unit, e: unknown): Sq[] => { const x = e as { how?: unknown; trail?: unknown } | null | undefined; return [u.sq, ...(x?.how && Array.isArray(x.trail) ? (x.trail as Sq[]).slice(1) : [])]; };

/** Puts an object on the board. */
export function addObj(g: G, d: ObjDef): Obj {
  const s = g.s, sq = typeof d.at === 'number' ? d.at : markOf(s, d.at), many = typeof d.at === 'string' ? s.map.marks[d.at] ?? [] : [];
  const acts = [...(d.acts ?? [])];
  if (d.rolls && !d.acts) acts.push('core.chest#act.open');
  if (d.carry) acts.unshift(typeof d.carry === 'string' ? d.carry : 'core.carry#act.take');
  const o: Obj = {
    id: s.objs.length, kind: d.kind, key: d.key ?? (typeof d.at === 'string' ? d.at : `${d.kind}${s.objs.length}`), name: d.name, sq, held: -1,
    ...(many.length > 1 ? { cells: [...many] } : {}), ...(acts.length ? { acts } : {}), ...(d.secret !== undefined ? { secret: d.secret, known: [...(d.known ?? [])] } : {}),
    ...(d.cv !== undefined ? { cv: value(s, d.cv) } : {}), ...(d.tags ? { tags: d.tags.flatMap((t) => checkWords(t, ABOUT, d.name)) } : {}),
    x: { ...(d.primary ? { primary: 1 } : {}), ...(d.rolls ? { n: d.rolls.n ?? 1, mode: d.rolls.mode ?? 'normal', ...(d.rolls.banked ? { banked: true } : {}) } : {}), ...(d.carry ? { carry: 1 } : {}), ...d.x },
  };
  s.objs.push(o);
  // What else it is: a rule, a body with HP, light, or terrain (types.ts, ObjMake).
  const { rule, bear, hp, av, broken, single, light, terrain } = d, more = { rule, bear, hp, av, broken, single, light, terrain };
  if (Object.values(more).some((x) => x !== undefined)) fit(g, o, more, look(s));
  moved(s); touch(s);
  g.emit('place', { obj: o.id, sq, kind: o.kind, name: o.name, how: 'object' });
  return o;
}
export { removeObj };
/** Shows a hidden face to one side, or to everybody. */
export function reveal(g: G, o: Obj, to?: Side): void {
  if (o.secret === undefined || !o.known) return;
  if (to === undefined) { delete o.known; g.emit('secret', { obj: o.id, name: o.name, face: o.secret }); return; }
  if (!o.known.includes(to)) o.known.push(to);
  g.emit('secret', { obj: o.id, name: o.name, face: o.secret, only: to });
}

/** 11362, 11525, 11618, R-221: the face-down markers on the battlefield that this party has not looked at. */
export const faceDown = (s: State, side: Side): Obj[] => s.objs.filter((o) => !o.gone && o.secret !== undefined && !!o.known && !o.known.includes(side));
/** The party secretly looks at one of them, and it stays face down for everybody else. Where there may be none, `glimpse` asks first. A handler: it leaves the stack by itself. */
export function peek(g: G, f: { step: number; v: Record<string, any> }, u: Unit, title: string, ent: string): void {
  const s = g.s, side = u.side as Side, l = faceDown(s, side);
  if (f.step === 0 && l.length > 1) { f.step = 1; return g.ask(side as 0 | 1, 'pick', u.id, title, l.map((o) => ({ id: `o:${o.id}`, label: o.name, ...(o.held < 0 && o.sq >= 0 ? { sq: o.sq } : {}) })), { ent }); }
  const o = f.step === 0 ? l[0] : s.objs[Number((take(f as never) as string[])[0].slice(2))];
  g.drop();
  if (o) reveal(g, o, side);
}
/** "That party gains Advantage on its next Initiative roll" (11462, 11625, 11718). */
export const foresight: Op = { op: 'grant', to: 'party', until: 'adventure', rule: { name: 'Foresight', mods: [{ q: 'custom', v: 1, once: 'next', if: "e('k') == 'initAdv'" }] } };
/** 11462, 11718: `look` at one face-down marker, or `foresight` if there is none for this party to look at. */
export const glimpse = (look: Op): Op => ({ op: 'if', if: "fn('anyFaceDown', self)", then: [look], else: [foresight] });

/* ----------------------------------------------------------------- accounts */

/** Adds to a party's account. Nothing is safe before it is banked (10.5.11). */
export function credit(g: G, side: Side, c: Omit<Coin, 'banked'> & { banked?: boolean }): void {
  const p = party(g.s, side);
  if (!p || (!c.n && !c.items?.length)) return;
  const x: Coin = { banked: false, ...c };
  if (x.items?.length) x.worth = x.items.reduce((n, it) => n + priceOf(it) * it.q, 0);
  (p.coins as Coin[]).push(x);
  g.emit('coins', { side, n: x.n, worth: x.worth ?? 0, why: x.why, ent: x.ent, kind: x.kind, items: x.items });
}
/** Has this reward been claimed? Each is paid once across all parties unless its text says otherwise (11189). */
export const claimed = (s: State, key: string): Side | -1 => { const c = (s.scen.$claims ?? {}) as Record<string, Side>; return c[key] ?? -1; };
export function claim(g: G, side: Side, key: string): boolean {
  if (claimed(g.s, key) >= 0) return false;
  ((g.s.scen.$claims ??= {}) as Record<string, Side>)[key] = side;
  g.emit('claim', { side, key });
  g.fire('claimed', { u: -1, e: { key, side } });
  return true;
}

/* ------------------------------------------------------------------- loot */

/** 10.5.9 and 3456: what a Hero took. In solo play, and where the scenario or the rule says so, it must be carried out. Otherwise it counts at once. */
export function takeLoot(g: G, u: Unit, h: Haul, why: string, ent?: string, carried = false): void {
  const s = g.s, def = DEF.of(s);
  if (!h.coins && !h.items.length) return;
  if (s.opts.mode !== 'pve' && !def?.carryLoot && !carried) { credit(g, u.side, { n: h.coins, items: h.items.map((x) => ({ ...x })), why, kind: 'loot', ent, by: u.id }); return lend(g, u, h.items); }
  const o = addObj(g, { at: u.sq, key: `loot${s.objs.length}`, kind: 'loot', name: why, carry: true, x: { pass: true, coins: h.coins, items: h.items as unknown as Json, ...(ent ? { ent } : {}) } });
  takeObj(g, u, o);
}
LOOT.take = takeLoot;
/** R-54: the finder may equip and use what the party has not banked yet. The find itself still says what is banked. */
function lend(g: G, u: Unit, items: Haul['items'], o?: number): void {
  if (u.kind !== 'hero') return;
  for (const { e, q, qual, plus } of items) if (q > 0) u.items.push({ e, q, ...(qual ? { qual: [...qual] } : {}), ...(plus !== undefined ? { plus } : {}), ...(/^(pot|psn|scr)\./.test(e) ? { slot: 'consumable' as const } : {}), loot: { q, ...(o === undefined ? {} : { o }) } });
  if (items.length) touch(g.s);
}
/** An unbanked item that was used up or lost is not banked (R-54). */
export function tallyLoot(s: State): void {
  for (const u of s.units) for (const it of u.items) {
    let n = it.loot ? it.loot.q - Math.max(0, it.q) : 0;
    if (!it.loot || n <= 0) continue;
    const same = (x: Haul['items'][number]): boolean => x.e === it.e && (x.plus ?? 0) === (it.plus ?? 0) && [...(x.qual ?? [])].sort().join() === [...(it.qual ?? [])].sort().join();
    const strike = (l: Haul['items']): Haul['items'] => l.map((x) => { const k = same(x) ? Math.min(n, x.q) : 0; n -= k; return k ? { ...x, q: x.q - k } : x; }).filter((x) => x.q > 0);
    const o = it.loot.o === undefined ? undefined : s.objs.find((x) => x.id === it.loot!.o);
    if (o && !o.gone && o.x) o.x.items = strike((o.x.items ?? []) as unknown as Haul['items']) as unknown as Json;
    else if (u.side < 2) for (const c of (party(s, u.side)?.coins ?? []) as Coin[]) if (n > 0 && !c.banked && c.items?.length) { c.items = strike(c.items); c.worth = c.items.reduce((k, x) => k + priceOf(x) * x.q, 0); }
    it.loot = { ...it.loot, q: Math.max(0, it.q) };
  }
}
FOUND.up = (g, u, o) => { if (o.kind === 'loot') lend(g, u, (o.x?.items ?? []) as unknown as Haul['items'], o.id); };
FOUND.down = (g, u, o) => {
  if (o.kind !== 'loot') return;
  tallyLoot(g.s);
  u.items.forEach((it, i) => { if (it.loot?.o !== o.id || it.q <= 0) return; it.q = 0; it.loot = { ...it.loot, q: 0 }; dropItem(g.s, u, i); });
};
RETAKE.loot = (g, u, it) => takeLoot(g, u, { coins: 0, items: [{ e: it.e, q: Math.max(1, it.q), ...(it.qual ? { qual: it.qual } : {}), ...(it.plus !== undefined ? { plus: it.plus } : {}) }] }, C.title(it), undefined, it.loot?.o !== undefined);
/** List price of what a bundle of loot holds. */
export const lootWorth = (o: Obj): number => Number(o.x?.coins ?? 0) + ((o.x?.items ?? []) as unknown as Haul['items']).reduce((n, it) => n + priceOf(it) * it.q, 0);

/* ---------------------------------------------------------------- the way out */

/** Every square on an edge of the battlefield: 'N', 'E', 'S', 'W', or several. */
export function edgeCells(s: State, which = 'NESW'): Sq[] {
  const { w, h } = s.map, out: Sq[] = [];
  for (let q = 0; q < w * h; q++) { const x = q % w, y = (q / w) | 0; if ((which.includes('N') && y === 0) || (which.includes('S') && y === h - 1) || (which.includes('W') && x === 0) || (which.includes('E') && x === w - 1)) out.push(q); }
  return out;
}
/** The edges that a set of squares touches. */
export function edgesOf(s: State, qs: readonly Sq[]): string {
  const { w, h } = s.map;
  return ['N', 'E', 'S', 'W'].filter((e) => qs.some((q) => (e === 'N' ? q < w : e === 'S' ? q >= w * (h - 1) : e === 'W' ? q % w === 0 : q % w === w - 1))).join('');
}
const secObj = (o: Obj): boolean => !!o.x?.sec;
EXITS.of = (s, u) => {
  const def = DEF.of(s);
  // A Porter leaves with what they carry (15570).
  if (!def || !on(u) || u.hp <= 0 || !(u.kind === 'hero' || flag(s, 'custom', u.id, { e: { k: 'mayLeave' } }) || (u.carry.length > 0 && mayCarry(s, u)))) return null;
  const core = def.exits?.(s, u) ?? null, extra = s.objs.filter((o) => o.x?.exit && lies(o) && (o.x.side === undefined || o.x.side === u.side));
  // An exit that is a place, and not an edge, needs no movement beyond it.
  if (core || extra.length) {
    const { w, h } = s.map, edge = (q: Sq): boolean => q < w || q >= w * (h - 1) || q % w === 0 || q % w === w - 1, own = core ?? [], zone = own.every(edge) ? [] : own, open = extra.flatMap(objCells);
    if (!extra.length) return { kind: 'core', cells: own, cost: zone.length ? 0 : 2 };
    return { kind: 'core', cells: [...own, ...open], cost: 2, free: [...zone, ...open.filter((q) => !edge(q))] };
  }
  // 14820, R-58: only where the scenario provides no route at all. One that opens during play is not missing before it opens.
  if (s.opts.mode === 'pve' && s.rules.id === 'core' && !def.exits) return { kind: 'withdraw', cells: edgeCells(s), cost: 2 };
  // 11029: only for what a Secondary Objective wants carried or led away.
  if (u.carry.some((i) => secObj(s.objs[i])) || escorts(s, u).some((x) => x.x?.sec)) return { kind: 'secondary', cells: edgeCells(s), cost: 2 };
  return null;
};
EXITS.go = (g, u, kind) => {
  tallyLoot(g.s);
  const s = g.s, side = u.side;
  for (const id of [...u.carry]) {
    const o = s.objs[id];
    if ((kind === 'withdraw' && !secObj(o) && o.kind !== 'loot') || (kind === 'secondary' && !secObj(o))) putNear(g, u, o);
  }
  // Nor does a fallback edge save anybody whom the Core Scenario wants led out: like an objective, they stay behind (11027, 14820).
  if (kind !== 'core') for (const x of escorts(s, u)) if (!x.x?.sec) delete x.x!.with;
  const out = u.carry.map((i) => s.objs[i]), npc = escorts(s, u).filter((x) => distHalf(s.map.w, x.sq, x.sz, u.sq, u.sz) <= 4);
  u.carry = [];
  g.emit('extract', { u: u.id, side, sq: u.sq, objs: out.map((o) => o.id), kind });
  for (const o of out) {
    o.held = -1; o.gone = true; o.owner = side; (o.x ??= {}).out = 1; o.x.by = u.id;
    if (o.kind === 'loot') credit(g, side, { n: Number(o.x.coins ?? 0), items: (o.x.items ?? []) as unknown as Coin['items'], why: o.name, kind: 'loot', ent: o.x.ent as string });
    else if (o.cv) credit(g, side, { n: o.cv, why: o.name, kind: secObj(o) ? 'secondary' : 'objective', ent: secObj(o) ? String(o.x.sec) : s.opts.scenario });
  }
  for (const x of npc) { (x.x ??= {}).saved = side + 1; if (x.x.worth) credit(g, side, { n: Number(x.x.worth), why: x.name, kind: x.x.sec ? 'secondary' : 'objective', ent: String(x.x.sec ?? s.opts.scenario) }); g.emit('extract', { u: x.id, side, sq: x.sq, objs: [], kind }); leave(g, x, 'escaped', u.id); }
  (u.x ??= {}).out = kind;
  leave(g, u, 'escaped', -1);
  g.fire('extracted', { u: u.id, e: { kind, objs: out.map((o) => o.id) } });
};
/** NPCs that follow this Hero (11031). */
export const escorts = (s: State, u: Unit): Unit[] => s.units.filter((x) => x.kind === 'npc' && on(x) && Number(x.x?.with ?? -1) === u.id);
/** Places where an escorted NPC could end within 2" of a Hero who stands at `end`, cheapest first. */
function beside(s: State, x: Unit, u: Unit, end: Sq): { r: ReturnType<typeof reach>; l: Sq[] } {
  const w = s.map.w, r = reach(G2(s), occ(s), moverOf(s, x, 'walk'), speedOf(s, x, 'walk')), at = new Set(cellsOf(w, end, u.sz));
  const l: Sq[] = [];
  r.cost.forEach((c, q) => { if ((c >= 0 || q === x.sq) && distHalf(w, q, x.sz, end, u.sz) <= 4 && !cellsOf(w, q, x.sz).some((y) => at.has(y))) l.push(q); });
  return { r, l: l.sort((p, q) => Math.max(0, r.cost[p]) - Math.max(0, r.cost[q]) || distHalf(w, p, x.sz, end, u.sz) - distHalf(w, q, x.sz, end, u.sz) || p - q) };
}
EXITS.heldNo = (s, u, end) => { for (const x of escorts(s, u)) if (!beside(s, x, u, end).l.length) return `${x.name} cannot follow you there.`; return null; };
EXITS.follow = (g, u) => {
  const s = g.s;
  for (const x of escorts(s, u)) {
    const { r, l } = beside(s, x, u, u.sq), to = l[0];
    if (to === undefined || to === x.sq) continue;
    for (const [q] of pathTo(r, to) ?? []) { const was = x.sq; x.sq = q; x.z = G2(s).elev[q]; g.emit('step', { u: x.id, from: was, sq: q, z: x.z, how: 'w', cost: 0, mode: 'walk' }); }
    arrive(g, x);
  }
};

/** Puts a carried object in the nearest legal space (11027). */
export function putNear(g: G, u: Unit, o: Obj, own = false): void {
  dropObj(g, u, o, own ? u.sq : freeNear(g.s, u.sq, o));
}

/* ------------------------------------------------------------ rules and acts */

const carried = (c: ECtx): Obj[] => { const u = c.s.units[c.self]; return u ? u.carry.map((i) => c.s.objs[i]).filter((o) => o && !o.x?.stuck) : []; };
export const FNS: Record<string, (c: ECtx, ...a: any[]) => any> = {
  /** 11027 and 11028: a Hero who may contest objectives. */
  mayTake: (c) => { const u = c.s.units[c.self]; return u && mayCarry(c.s, u) ? 1 : 0; },
  bears: (c) => (carried(c).length ? 1 : 0),
  /** Does this combatant carry the object with this name? */
  bearsKey: (c, k: string) => { const u = c.s.units[c.self]; return u?.carry.some((i) => c.s.objs[i]?.key === k) ? 1 : 0; },
  coin: (c) => coin(c.s),
  /** 11462: is there a face-down marker that this combatant's party has not looked at? */
  anyFaceDown: (c, u: Uid) => (faceDown(c.s, c.s.units[u].side as Side).length ? 1 : 0),
  /** One drink for each Hero who starts the adventure, up to 4, whatever becomes of them. */
  drinks: (c) => Math.min(4, c.s.parties.reduce((n, p) => n + (p?.heroes.length ?? 0), 0)),
  /** A counter of the scenario. */
  tally: (c, k: string) => Number(c.s.scen[k] ?? 0),
  /** Has the party of `self` this role? A name of `roles` in the definition. */
  role: (c, k: string) => { const u = c.s.units[c.self]; return u && (c.s.scen.roles as string[] | undefined)?.[u.side] === k ? 1 : 0; },
  /** The party that rolled this Secondary Objective, 0 or 1 (11183). */
  rolled: (c, id: string) => Number((c.s.scen.secOf as Record<string, number> | undefined)?.[id] ?? 0),
  /** The word `treads` of the engine (space.ts), by its older name. */
  treads: (c, a: Uid, at: string) => (treads(c, a, at) ? 1 : 0),
  objx: (c, k: string) => { const id = (c as any).names?.obj; const o = id === undefined ? undefined : c.s.objs[id]; return Number(o?.x?.[k] ?? 0); },
};
export const RULES: Record<string, RuleSpec> = {
  'core.carry': { name: 'Carried objective', acts: [{ id: 'take', name: 'Pick up', cost: { ap: 1 }, harmful: false, if: "fn('mayTake')", do: [{ op: 'custom', fn: 'pickUp' }] }] },
  'core.chest': { name: 'Treasure Chest', acts: [{ id: 'open', name: 'Open', cost: { ap: 1 }, harmful: false, if: 'self.contests', do: [{ op: 'custom', fn: 'open' }] }] },
  'core.bearer': {
    name: 'Carried objectives',
    acts: [
      { id: 'place', name: 'Put down', cost: { ap: 1 }, harmful: false, if: "fn('bears')", do: [{ op: 'custom', fn: 'putDown' }] },
      { id: 'give', name: 'Hand over', cost: { ap: 1 }, harmful: false, if: "fn('bears')", target: [{ t: 'unit', who: 'ally', range: 'melee', if: 'tgt.mayCarry && !tgt.knockedOut', label: 'Choose an adjacent ally' }], do: [{ op: 'custom', fn: 'handOver' }] },
    ],
  },
};
/** Which carried thing: a question only when there are several. */
function which(g: G, f: { step: number; v: Record<string, any> }, u: Unit, title: string): Obj | null {
  const s = g.s, l = u.carry.map((i) => s.objs[i]).filter((o) => !o.x?.stuck);
  if (f.step === 0) { if (l.length <= 1) return l[0] ?? null; f.step = 1; g.ask(u.side, 'pick', u.id, title, l.map((o): Choice => ({ id: String(o.id), label: o.name })), { ent: 'rule.10' }); return null; }
  return s.objs[Number((take(f as any) as string[])[0])];
}
export const OPS: Record<string, Handler> = {
  /** Leaves something to the campaign (`Lasting` in api.ts), for the party of `self`, or with `hero: 1` for `self`. a: the fields of Lasting but `side` and `u`. */
  lasting(g, f) { const c = f.v.c as Ctx, u = g.s.units[c.self], { hero, ...a } = f.v.a as Record<string, Json>; g.drop(); if (u && u.side !== 2) lasting(g.s, { ent: c.ent, name: '', ...a, side: u.side, ...(hero ? { u: u.id } : {}) } as Lasting); },
  /** The object in use leaves play. */
  takeAway(g, f) { const o = g.s.objs[(f.v.c as Ctx).names?.obj]; g.drop(); if (o) removeObj(g, o); },
  pickUp(g, f) { const c = f.v.c as Ctx, u = g.s.units[c.self], o = g.s.objs[c.names?.obj]; g.drop(); if (lies(o) && on(u)) takeObj(g, u, o); },
  putDown(g, f) { const u = g.s.units[(f.v.c as Ctx).self], o = which(g, f, u, 'Put down what?'); if (!o) { if (!g.s.ask) g.drop(); return; } g.drop(); putNear(g, u, o); },
  handOver(g, f) {
    const c = f.v.c as Ctx, u = g.s.units[c.self], t = g.s.units[c.tgt], o = which(g, f, u, `Hand over what to ${t?.name}?`);
    if (!o) { if (!g.s.ask) g.drop(); return; }
    g.drop();
    if (!t) return;
    u.carry = u.carry.filter((x) => x !== o.id);
    takeObj(g, t, o);
  },
  /** 7.6.1: the chest's Treasure rolls, then what else it holds. */
  open(g, f) {
    const c = f.v.c as Ctx, s = g.s, u = s.units[c.self], o = s.objs[c.names?.obj];
    if (f.step === 0) { f.step = 1; if (!o || o.gone) return g.drop(); f.v.name = o.name; f.v.n = Number(o.x?.n ?? 1); f.v.mode = o.x?.mode ?? 'normal'; removeObj(g, o, 'opened'); g.push('treasure', { u: u.id, n: f.v.n, mode: f.v.mode, ent: c.ent, why: o.name, ...(o.x?.banked ? { banked: true } : {}), ...(o.x?.coins ? { coins: o.x.coins } : {}), ...(o.x?.items ? { items: o.x.items } : {}) }); return; }
    take(f); g.drop();
  },
};
