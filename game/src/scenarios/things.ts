// The ops about things and parties, for the entries of chapters 6 to 10: object, tally, claim, escort, arrive, party, and still.
import { dropItem } from '../engine/actors.ts';
import { dropObj, freeNear, takeObj } from '../engine/battle.ts';
import { copyData } from '../engine/clone.ts';
import { C } from '../engine/content.ts';
import { defOps, take } from '../engine/core.ts';
import { D } from '../engine/data.ts';
import { dice, num, test, type ECtx } from '../engine/expr.ts';
import { cellsOf, distHalf, nearestPlaces } from '../engine/geom.ts';
import { interactNo } from '../engine/legal.ts';
import { did, fit, handy, isGoal, lying, make, mayCarry, pocket, removeObj, tallied, tally, takes, unlay, unled, whose } from '../engine/object.ts';
import { chooser, entOf, ex, MORE, name, partyOf, setName, sub, targets, untilOf, type Run } from '../engine/ops.ts';
import { bodyOf, placeAt } from '../engine/place.ts';
import { moved, objOf, touch } from '../engine/query.ts';
import { rollNumber } from '../engine/roll.ts';
import { distTo, G2, objCells, occ, on } from '../engine/space.ts';
import { marked, resolveSpot } from '../engine/target.ts';
import { human } from '../engine/unit.ts';
import type { Choice, GroupState, Json, Obj, Op, Side, Sq, State, Uid, Unit } from '../engine/types.ts';
import { arriveGroup, ferry, LATE, late, placeNpc, reinforce, reinforceNo, setHostile, tried, type Reinforce } from './arrivals.ts';
import { claim, reveal } from './objects.ts';
import { anyPack, packName } from './random.ts';
import { DEF } from './registry.ts';

type As<K extends Op['op']> = Extract<Op, { op: K }>;
const says = (r: Run, e: string | undefined): boolean => !e || test(e, ex(r));
const handOf = (r: Run): number => handy({ names: r.c.names, e: r.c.e });
/** What a program sees while it looks at one object. */
const seeing = (r: Run, o: Obj): ECtx => { const e = ex(r); return { ...e, names: { ...e.names, obj: o.id, okind: o.kind, okey: o.key } } as ECtx; };
const amount = (r: Run, n: string | number | undefined, d: number): number => (n === undefined ? d : dice(n).dice.length ? rollNumber(r.g, n, name(r), ex(r), { u: r.c.self, ent: entOf(r) }) : num(n, ex(r)));

/** The objects that `of` names. */
function found(r: Run, o: As<'object'>): Obj[] {
  const s = r.g.s, w = o.of ?? 'obj', ids = (l: unknown): Obj[] => (Array.isArray(l) ? l : [l]).map((i) => objOf(s, Number(i))).filter((x): x is Obj => !!x && !x.gone);
  let l: Obj[];
  if (w === 'obj') l = ids(handOf(r));
  else if (w === 'carried') { const u = s.units[targets(r, o.to ?? 'self', undefined, true)[0] ?? -1]; l = u ? ids(u.carry) : []; } else if (/^t\d$/.test(w)) l = ids(r.c.sel?.[Number(w[1])]?.o ?? []);
  else if (w.startsWith('$')) l = ids(r.c.names?.[w.slice(1)] ?? -1);
  else {
    const at = w.indexOf(':'), k = w.slice(at + 1), all = s.objs.filter((x) => !x.gone && (w.startsWith('obj:') ? x.key === k : x.kind === k || (w.startsWith('nearest:') && x.key === k)));
    const ok = o.if ? all.filter((x) => test(o.if, seeing(r, x))) : all;
    if (!w.startsWith('nearest:') || ok.length < 2) return ok;
    const u = s.units[r.c.self >= 0 ? r.c.self : r.c.own], from = u && on(u) ? u : bodyOf(s, placeAt((s.map.h >> 1) * s.map.w + (s.map.w >> 1)));
    const d = ok.map((x) => Math.min(...(x.held >= 0 ? [s.units[x.held].sq] : objCells(x)).map((q) => distTo(s, from, q)))), m = Math.min(...d), t = ok.filter((_, i) => d[i] === m);
    return [t[t.length > 1 ? r.g.rd(t.length, `nearest ${k}`) : 0]];
  }
  return o.if ? l.filter((x) => test(o.if, seeing(r, x))) : l;
}
/** The squares that `at` names: all of an area, of a choice, or of a mark, or else the nearest free square to a place, which `aim` then keeps. */
function squares(r: Run, at: string, aim: { sq?: Sq } = {}): Sq[] {
  const s = r.g.s, n = r.c.names ?? {}, sel = /^t(\d)$/.exec(at), l = sel ? (r.c.sel?.[Number(sel[1])]?.sq as Sq[] | undefined) : undefined;
  if (at === 'area') return [...((n.cells as Sq[] | undefined) ?? [])];
  if (l?.length) return [...l];
  if (at.startsWith('$') && Array.isArray(n[`${at.slice(1)}Cells`])) return [...(n[`${at.slice(1)}Cells`] as Sq[])];
  if (at.startsWith('mark:') && marked(s, at.slice(5)).length > 1) return [...marked(s, at.slice(5))];
  const x = resolveSpot(r.g, r.c, at);
  if (x < 0) return [];
  aim.sq = bodyOf(s, x).sq;
  return [freeNear(s, aim.sq)];
}
/** The item that the user is placing: the one in use, or the one whose rule this is, in hand before the bag. A named shield has the rule of the mundane one that it is, too (4685). */
function itemOf(r: Run, u: Unit): number {
  const i = r.c.names?.item as number | undefined;
  if (typeof i === 'number') return i;
  const e = entOf(r).split('#')[0], l = u.items.map((it, k) => ({ it, k })).filter(({ it }) => it.q > 0 && (it.e === e || D.itemRules(it).includes(e)));
  return (l.find(({ it }) => it.slot) ?? l[0])?.k ?? -1;
}
const PICK_UP = 'core.take-item#act.take';

/** `to`: where one that had to wait has found room. */
function place(r: Run, p: As<'object'>, to?: Sq): void {
  let o = p;
  const g = r.g, s = g.s, u = r.c.self >= 0 ? s.units[r.c.self] : undefined, aim: { sq?: Sq } = {}, cs = to === undefined ? squares(r, o.at ?? 'point', aim) : [to];
  if (!cs.length) return;
  // 11037: a marker or an objective without a legal space within 2" waits for the end of the next Monster Phase.
  if (aim.sq !== undefined && !o.item && DEF.of(s) && s.phase !== 'setup' && distHalf(s.map.w, aim.sq, 1, cs[0], 1) > 4) {
    late(s).push({ t: 'object', o: copyData(o), c: copyData(r.c), path: r.path, sq: aim.sq, r: tried(s) });
    g.emit('note', { k: 'text', text: `There is no room yet for the ${o.name ?? name(r)}.` });
    return;
  }
  let item: Json | undefined, entry = '';
  if (o.item && u) {
    const i = itemOf(r, u), it = u.items[i];
    if (!it) return;
    entry = it.e;
    const { slot: _, q: __, charges: ___, ...rest } = it;
    item = { ...rest, q: 1 } as unknown as Json;
    // What the item says of itself while it stands there: Wall of the World (4726).
    const wall = o.terrain && D.itemRules(it).flatMap((p) => C.rules.get(p)?.mods.powerWall ?? [])[0]?.raw;
    if (wall !== undefined) o = { ...o, terrain: { ...o.terrain, powerWall: String(wall) } };
    // An item with uses has been paid for by using it.
    if (r.c.names?.item === undefined || !D.usesOf(it.e)) { it.q--; if (it.q <= 0 || it.slot) dropItem(s, u, i); }
  }
  const kind = o.kind ?? (item ? 'item' : 'marker'), what = o.name ?? (entry ? C.name(entry) : name(r)), until = o.until ? untilOf(r, o.until, r.c.self) : undefined, made: number[] = [];
  (o.each ? cs.map((q) => [q]) : [cs]).forEach((l, i) => {
    const x = make(g, { kind, name: what, sq: Math.min(...l), key: o.key === undefined ? entry || undefined : o.each && cs.length > 1 ? `${o.key}${i + 1}` : o.key, cells: l, own: r.c.own, ...(until ? { until } : {}), ...(r.c.v ? { v: r.c.v } : {}) }, o, ex(r), r.path);
    if (item) { x.x = { ...x.x, item, ...(o.terrain ? {} : { pass: true }) }; if (!x.acts?.some((a) => takes(C.acts.get(a)!))) x.acts = [...(x.acts ?? []), PICK_UP]; }
    made.push(x.id);
  });
  if (o.as) setName(r.c, o.as, made.length === 1 ? made[0] : made);
}
LATE.object = (g, x) => {
  const s = g.s, o = x.o as As<'object'>, r = { g, c: { ...x.c!, src: -1 }, path: x.path!, st: 0, x: {} } as unknown as Run, q = freeNear(s, x.sq);
  if (distHalf(s.map.w, x.sq, 1, q, 1) <= 4) place(r, o, q); else g.emit('note', { k: 'text', text: `There is no room for the ${o.name ?? name(r)}.` });
};
/** Carries an object to other squares, with its body and its terrain. */
function shiftTo(r: Run, x: Obj, to: Sq): void {
  const s = r.g.s, w = s.map.w, dx = (to % w) - (x.sq % w), dy = ((to / w) | 0) - ((x.sq / w) | 0), go = (q: Sq): Sq => { const a = (q % w) + dx, b = ((q / w) | 0) + dy; return a >= 0 && b >= 0 && a < w && b < s.map.h ? b * w + a : -1; };
  if (x.sq === to) return;
  const own = s.patches.filter((p) => p.obj === x.id);
  if (own.length) unlay(r.g, x);
  if (x.cells) x.cells = x.cells.map(go).filter((q) => q >= 0);
  x.sq = to; delete x.z;
  for (const i of x.body ?? []) { const q = go(s.units[i].sq); if (q >= 0) s.units[i].sq = q; }
  moved(s); touch(s);
  if (own.length) fit(r.g, x, { terrain: { ...(own[0].type !== undefined ? { type: own[0].type } : {}), ...(own[0].elev !== undefined ? { h: own[0].elev } : {}) } }, ex(r));
  for (const p of s.patches) if (p.obj === x.id) { if (own[0]?.addTags) p.addTags = own[0].addTags; if (own[0]?.wall) p.wall = own[0].wall; }
  r.g.emit('place', { obj: x.id, sq: to, kind: x.kind, name: x.name, how: 'moved' });
}
/** Puts an object into somebody's hands, or an item into their bag. */
function grab(r: Run, x: Obj, u: Unit): void {
  const g = r.g, s = g.s;
  if (x.gone || x.held === u.id || !on(u)) return;
  if (x.x?.item) return pocket(g, u, x);
  if (u.kind !== 'summon' && !mayCarry(s, u)) return;
  if (x.held >= 0) { const h = s.units[x.held]; h.carry = h.carry.filter((i) => i !== x.id); }
  takeObj(g, u, x);
}
/** Brings an object to 0 HP, or takes some of them. What never had HP is destroyed at once. */
function smash(r: Run, x: Obj, n: number | null): void {
  const g = r.g, s = g.s, b = x.body?.length ? s.units[x.body[0]] : undefined;
  if (b) {
    const hp = n === null ? 0 : Math.max(0, b.hp - n), was = b.hp;
    if (hp === was) return;
    for (const i of x.body!) s.units[i].hp = hp;
    touch(s);
    g.emit('hploss', { u: b.id, by: r.c.own, n: was - hp, was, now: hp, why: name(r), ent: entOf(r), src: r.c.src });
    if (hp <= 0) g.then('ruin', { u: b.id, by: r.c.own, sid: r.c.src });
    return;
  }
  if (n !== null || x.x?.broken) return;
  if (r.c.own >= 0) x.x = { ...x.x, by: r.c.own };
  g.fire('destroyed', { u: -1, by: r.c.own, src: r.c.src, e: { obj: x.id, kind: x.kind, type: '' } });
  if (x.x?.wreck) { x.x = { ...x.x, broken: 1 }; touch(s); } else removeObj(g, x, 'destroyed');
}

MORE.object = (r: Run, o: As<'object'>) => {
  const g = r.g, s = g.s;
  if (o.how === 'use') return use(r, o);
  if (o.how === 'place') { if (says(r, o.if)) place(r, o); return; }
  const l = found(r, o);
  if (o.as) setName(r.c, o.as, l.length === 1 ? l[0].id : l.map((x) => x.id));
  const u = o.how === 'take' ? s.units[targets(r, o.to ?? 'self')[0] ?? -1] : undefined;
  for (const x of l) switch (o.how) {
    case 'set': if (o.name !== undefined) x.name = o.name; if (o.kind !== undefined) x.kind = o.kind; if (o.key !== undefined) x.key = o.key; fit(g, x, o, ex(r), r.path); g.emit('note', { k: 'object', o: x.id, why: 'set', text: x.name }); break;
    case 'remove': removeObj(g, x, 'spent'); break;
    case 'take': if (u) grab(r, x, u); break;
    case 'drop': if (x.held >= 0) { const h = s.units[x.held], q = o.at === undefined ? -1 : squares(r, o.at)[0] ?? -1; dropObj(g, h, x, ...(q >= 0 ? [q] as const : [])); } break;
    case 'move': { const q = lying(x) ? squares(r, o.at ?? 'point')[0] ?? -1 : -1; if (q >= 0) shiftTo(r, x, q); break; }
    case 'reveal': { const t = o.to === undefined ? undefined : s.units[targets(r, o.to, undefined, true)[0] ?? -1]?.side; if (t !== 2) reveal(g, x, t); break; }
    case 'mend': { const b = x.body?.length ? s.units[x.body[0]] : undefined, n = amount(r, o.n, 0); if (!b || b.hp <= 0 || n <= 0) break; const was = b.hp, now = Math.min(b.hpMax, was + n); for (const i of x.body!) s.units[i].hp = now; touch(s); if (now > was) g.emit('heal', { u: b.id, by: r.c.own, n: now - was, was, now, max: b.hpMax, ent: entOf(r), src: r.c.src }); break; }
    case 'break': smash(r, x, o.n === undefined ? null : amount(r, o.n, 0)); break;
  }
};
/** An Interact with an object from where the user stands, at no cost. With several ways to use it, the user chooses. */
function use(r: Run, o: As<'object'>): number | void {
  const g = r.g, s = g.s;
  if (r.st === 0) {
    const x = found(r, o)[0], u = chooser(r, o.to ?? 'self');
    // From afar nobody completes an objective that does not say so (5477).
    if (!x || !u || !lying(x) || (isGoal(x) && !x.x?.hand)) return;
    const l = (x.acts ?? []).filter((h) => { const a = C.acts.get(h); return !!a && !a.spec.target?.length && !(takes(a) && !x.x?.item) && !interactNo(g, u, x, h, true); });
    if (!l.length) return;
    r.x.o = x.id; r.x.u = u.id;
    if (l.length === 1 || !human(u.side)) { r.x.how = l.length === 1 ? l[0] : l[g.rd(l.length, name(r), l.map((h) => C.acts.get(h)!.name))]; return 1; }
    g.ask(u.side, 'pick', u.id, x.name, l.map((h): Choice => ({ id: h, label: C.acts.get(h)!.name })), { ent: entOf(r) });
    return 1;
  }
  if (r.st === 1) {
    const how = (r.x.how as string | undefined) ?? (take(r.f) as string[])[0];
    r.x.far = 1;
    g.push('interact', { u: r.x.u, o: r.x.o, how, sel: [], free: 1, names: { far: 1 } });
    return 2;
  }
  take(r.f);
}

/* --------------------------------------------------------- tallies and claims */

MORE.tally = (r: Run, o: As<'tally'>) => {
  const g = r.g, s = g.s;
  if (!says(r, o.if)) return;
  const by = o.who === undefined ? r.c.self : targets(r, o.who, undefined, true)[0];
  if (by === undefined) return;
  const w = whose(s, by, handOf(r)), per = o.per ?? '', now = tallied(s, o.key, per, w);
  let to = o.to !== undefined ? amount(r, o.to, 0) : now + amount(r, o.n, 1);
  if (o.max !== undefined) to = Math.min(to, Math.max(now, num(o.max, ex(r))));
  if (o.min !== undefined) to = Math.max(to, Math.min(now, num(o.min, ex(r))));
  if (o.as) setName(r.c, o.as, to);
  if (to === now) return;
  tally(s, o.key, to - now, w);
  if (to > now && by >= 0) did(s, o.key, by);
  touch(s);
  g.emit('note', { k: 'tally', key: o.key, n: to, d: to - now, side: w.side, u: w.u });
  g.fire('tally', { u: by, ...(r.c.own >= 0 ? { by: r.c.own } : {}), e: { kind: o.key, n: to, d: to - now, ...(w.obj >= 0 ? { obj: w.obj } : {}) } });
};
MORE.claim = (r: Run, o: As<'claim'>) => {
  const g = r.g, s = g.s;
  if (r.st || !says(r, o.if)) return;
  const key = o.key ?? r.path, w = whose(s, r.c.self, handOf(r));
  let ok: boolean;
  if (o.per === undefined) ok = (w.side === 0 || w.side === 1) && claim(g, w.side as Side, key);
  else { ok = tallied(s, `claim:${key}`, o.per, w) === 0; if (ok) tally(s, `claim:${key}`, 1, w); }
  if (sub(r, `${r.path}.${ok ? 'do' : 'else'}`)) return 1;
};

/* ------------------------------------------------------------------ parties */

/** The sides that a word or an expression names, with -1 for a party that is not there: its choices are left to Random Determination (14776). */
function sides(r: Run, w: string): number[] {
  const s = r.g.s, win = Number(s.scen.winner ?? 0);
  if (w === 'each') return s.parties[1] ? [win, 1 - win] : [0];
  if (w === 'winner') return [s.parties[1] ? win : 0];
  if (w === 'loser') return [s.parties[1] ? 1 - win : -1];
  const n = num(w, ex(r));
  return n === 0 || (n === 1 && s.parties[1]) ? [n] : [];
}
MORE.party = (r: Run, o: As<'party'>) => {
  const s = r.g.s, c = r.c;
  if (r.st === 0) {
    if (!says(r, o.if)) return;
    r.x.l = sides(r, o.side);
    if (!r.x.l.length) { sub(r, `${r.path}.else`); return 2; }
    r.x.was = [c.self, c.own, c.tgt, c.it, c.names?.side ?? null];
    r.x.i = 0;
  }
  if (r.st === 2) return;
  const k = r.x.l[r.x.i++] as number | undefined;
  if (k === undefined) { const [a, b, t, i, n] = r.x.was; c.self = a; c.own = b; c.tgt = t; c.it = i; if (n === null) delete c.names?.side; else setName(c, 'side', n); return; }
  const u: Uid = k < 0 ? -1 : s.parties[k]!.leader;
  c.self = c.own = c.tgt = c.it = u;
  setName(c, 'side', k);
  sub(r, `${r.path}.do`);
  return 1;
};

/* ------------------------------------------------------------------ people */

MORE.escort = (r: Run, o: As<'escort'>) => {
  const g = r.g, s = g.s;
  if (!says(r, o.if)) return;
  const h = o.with === undefined ? undefined : s.units[targets(r, o.with)[0] ?? -1];
  for (const i of targets(r, o.who)) {
    const x = s.units[i];
    if (!h) { unled(g, x); continue; }
    if (x.x?.with === h.id || x.id === h.id) continue;
    x.x = { ...x.x, with: h.id };
    touch(s);
    g.emit('note', { k: 'escort', u: x.id, by: h.id });
  }
};
MORE.still = (r: Run, o: As<'still'>) => {
  const g = r.g, s = g.s;
  if (!says(r, o.if)) return;
  for (const i of targets(r, o.who)) {
    const u = s.units[i];
    if (!!u.still === !o.off || u.kind === 'thing') continue;
    if (o.off) { delete u.still; const { nospace: _, ...x } = u.x ?? {}; u.x = x; } else { u.still = 1; u.x = { ...u.x, nospace: 1 }; }
    touch(s); moved(s);
    g.emit('note', { k: 'still', u: u.id, off: !!o.off });
    // Whoever stood on it makes room.
    if (o.off) { const cs = cellsOf(s.map.w, u.sq, u.sz); if (s.units.some((y) => y.id !== u.id && on(y) && !y.still && cellsOf(s.map.w, y.sq, y.sz).some((q) => cs.includes(q)))) g.then('roomFor', { u: u.id }); }
  }
};

MORE.mount = (r: Run, o: As<'mount'>) => {
  const g = r.g, s = g.s, w = s.map.w;
  if (r.st || !says(r, o.if)) return;
  if (o.off) { for (const i of targets(r, o.who)) { const k = s.units[i].x?.on as { u: Uid } | undefined; if (k) g.then('tumble', { u: k.u, one: i }); } return; }
  const b = s.units[targets(r, o.on!)[0] ?? -1];
  let n = 0;
  if (b && on(b)) for (const i of targets(r, o.who)) {
    const u = s.units[i];
    if (i === b.id || u.sz > 1 || u.x?.on) continue;
    // One square of the body for each, the nearest first.
    const free = cellsOf(w, b.sq, b.sz).filter((q) => !s.units.some((x) => x.id !== i && on(x) && x.x?.on && x.sq === q)).sort((p, q) => distTo(s, u, p) - distTo(s, u, q) || p - q);
    if (!free.length) continue;
    u.sq = free[0]; u.x = { ...u.x, on: { u: b.id, h: num(o.h!, ex(r)) } }; u.z = b.z + num(o.h!, ex(r));
    b.x = { ...b.x, ridden: 1 };
    touch(s); moved(s); n++;
    g.emit('place', { u: i, sq: u.sq, z: u.z, how: 'mount', on: b.id });
  }
  setName(r.c, 'mounted', n);
};

/** The Groups of these combatants, once each. */
const groupsOf = (r: Run, who: string): GroupState[] => { const s = r.g.s, out = new Set<GroupState>(); for (const i of targets(r, who, undefined, true)) { const x = s.groups[s.units[i].group - 1]; if (x) out.add(x); } return [...out]; };
MORE.hostile = (r: Run, o: As<'hostile'>) => {
  if (says(r, o.if)) for (const x of groupsOf(r, o.who)) setHostile(r.g, x, o.to, partyOf(r), ...(o.spare ? [partyOf(r, o.spare)] : []));
};
MORE.control = (r: Run, o: As<'control'>) => {
  const g = r.g, s = g.s;
  if (!says(r, o.if)) return;
  for (const i of targets(r, o.who)) {
    const u = s.units[i], was = u.x?.led;
    if (!u.mon || (was !== undefined) !== !!o.off) continue;
    if (o.off) { const { led: _, ...x } = u.x!; Object.assign(u, { x, kind: 'monster', side: 2, group: was, apMax: 0, ap: 0, apHeld: 0 }); }
    else { const n = num(o.ap ?? 2, ex(r)); Object.assign(u, { x: { ...u.x, led: u.group }, kind: 'npc', side: partyOf(r, o.to), group: 0, apMax: n, ap: n }); }
    touch(s); moved(s);
    g.emit('note', { k: 'text', u: u.id, text: o.off ? `${u.name} is no longer under control.` : `${s.parties[u.side]?.name ?? 'The party'} now controls ${u.name}.` });
  }
};

defOps({
  /** Whoever stands in the space of this combatant goes to the nearest legal ground, and falls there from the height where they were (14126). v: { u }. */
  roomFor(g, f) {
    const s = g.s, u = s.units[f.v.u], w = s.map.w, cs = cellsOf(w, u.sq, u.sz), done = (f.v.did ??= []) as number[];
    delete f.v.$;
    const y = s.units.find((x) => x.id !== u.id && on(x) && !x.still && !done.includes(x.id) && cellsOf(w, x.sq, x.sz).some((q) => cs.includes(q)));
    if (!y || !on(u)) return g.drop();
    done.push(y.id);
    const G = G2(s), l = nearestPlaces(G, occ(s), y.sz, { sq: y.sq, sz: y.sz }, { u: y.id, ok: (q) => !cellsOf(w, q, y.sz).some((c) => cs.includes(c)) });
    if (!l.length) return;
    const q = l[l.length > 1 ? g.rd(l.length, `${y.name}: nearest legal space`) : 0];
    if (y.z > G.elev[q]) g.push('fall', { u: y.id, sq: q, z: y.z, by: -1 }); else g.push('place', { u: y.id, sq: q, by: -1, k: 'place' });
  },
});

/* ---------------------------------------------------------------- arrivals */

const EDGES = ['N', 'E', 'S', 'W'] as const;
const NAMES = { N: 'the north edge', E: 'the east edge', S: 'the south edge', W: 'the west edge' };
const edge = (s: State, e: string): Sq[] => { const { w, h } = s.map, out: Sq[] = []; for (let i = 0; i < (e === 'N' || e === 'S' ? w : h); i++) out.push(e === 'N' ? i : e === 'S' ? (h - 1) * w + i : e === 'W' ? i * w : i * w + w - 1); return out; };
const middleOf = (s: State, e: string): Sq => { const l = edge(s, e); return l[l.length >> 1]; };
/** Edges that a deployment zone touches (12591). */
const taken = (s: State): Set<string> => new Set(((s.scen.zones ?? []) as string[]).flatMap((z) => { const cs = new Set(s.map.zones[z] ?? []); return EDGES.filter((e) => edge(s, e).filter((q) => cs.has(q)).length * 2 >= Math.min(s.map.w, s.map.h) || (cs.size > 0 && [...cs].every((q) => edge(s, e).includes(q)))); }));
MORE.arrive = (r: Run, o: As<'arrive'>) => {
  const g = r.g, s = g.s;
  let e: string | undefined;
  if (r.st === 2) return;
  if (r.st === 3) {
    const no = (take(r.f) as string[])[0] === 'yes', d = r.x.d as Reinforce;
    // 15452: each party that has a ferry may ignore it. The second one is asked when the first lets them come.
    const said = [...((r.x.said as number[] | undefined) ?? []), Number(r.x.side)], two = no ? null : ferry(s, said), q = two ? s.parties[two.side] : null;
    if (two && q) { r.x.said = said; r.x.side = two.side; r.x.by = two.ent; g.ask(two.side, 'pick', q.leader, `${C.name(two.ent)}: ignore these reinforcements?`, [{ id: 'yes', label: 'Ignore them' }, { id: 'no', label: 'Let them come' }], { ent: two.ent, ctx: { suggest: 'yes' } }); return 3; }
    s.scen.$ferry = Number(s.scen.$ferry ?? 0) + 1;
    if (no) g.emit('reinforce', { ok: false, why: `${C.name(r.x.by)}: ignored`, key: d.key });
    return setName(r.c, o.as ?? 'arrived', no ? [] : reinforce(g, { ...d, asked: true }));
  }
  if (r.st === 0) {
    if (!says(r, o.if)) return;
    if (o.group !== undefined && !waiting(s, o.group).length) return;
    const m = /^edge:(nearest|random)$/.exec(o.at ?? '');
    if (m && (o.mid || o.free || m[1] === 'random')) {
      const used = o.free ? taken(s) : null, l: string[] = EDGES.filter((x) => !used?.has(x));
      if (!l.length) return;
      if (m[1] === 'random') e = l[g.rd(l.length, 'battlefield edge', l.map((x) => NAMES[x as 'N']))];
      else {
        const at = bodyOf(s, resolveSpot(g, r.c, o.near ?? (r.c.self >= 0 ? 'self' : 'centre')));
        const d = l.map((x) => Math.min(...edge(s, x).map((q) => distTo(s, at, q)))), t = l.filter((_, i) => d[i] === Math.min(...d));
        // 12223: the party that lost the Setup Roll-off chooses among edges that are equally near. Without a rival, chance does (14776).
        const lost = s.parties[1] ? s.parties[1 - Number(s.scen.winner ?? 0)] : null;
        if (t.length === 1) e = t[0];
        else if (!lost) e = t[g.rd(t.length, 'battlefield edge', t.map((x) => NAMES[x as 'N']))];
        else { g.ask(lost.side, 'pick', lost.leader, 'Which edge do they come from?', t.map((x): Choice => ({ id: x, label: NAMES[x as 'N'], sq: middleOf(s, x) })), { ent: entOf(r) }); return 1; }
      }
    }
  } else e = (take(r.f) as string[])[0];
  const x = e !== undefined ? 0 : resolveSpot(g, r.c, o.at ?? 'point'), sq = e !== undefined ? middleOf(s, e) : x < 0 ? -1 : bodyOf(s, x).sq;
  if (sq < 0) return;
  const val = (y: string | number | undefined): number | undefined => (y === undefined ? undefined : num(y, ex(r)));
  if (o.group !== undefined) {
    const l = waiting(s, o.group);
    for (const y of l) if (arriveGroup(g, y.n, sq) && o.hostile) setHostile(g, y, o.hostile, partyOf(r));
    return setName(r.c, o.as ?? 'arrived', l.flatMap((y) => y.units.filter((i) => on(s.units[i]))));
  }
  let units = (o.units ?? []).map((y) => ({ m: y.m, n: Math.max(0, amount(r, y.n, 1)) })).filter((y) => y.n > 0), key = o.key ?? r.path, name = o.name;
  if (o.npc) return setName(r.c, o.as ?? 'arrived', units.flatMap((y) => Array.from({ length: y.n }, () => placeNpc(g, { m: y.m, at: sq, ...(o.name ? { name: o.name } : {}), ...(o.key ? { key: o.key } : {}), ...(o.npc === 'prey' ? { prey: true } : {}), ...(o.worth === undefined ? {} : { worth: num(o.worth, ex(r)) }), ...(entOf(r).startsWith('sec.') ? { sec: entOf(r) } : {}) })?.id ?? -1)).filter((i) => i >= 0));
  if (o.random) {
    const w = o.random === true ? {} : o.random, p = anyPack(g, s, s.map.climate, s.opts.size, val(w.maxLvl), w.types?.split(' '));
    if (!p) { setName(r.c, o.as ?? 'arrived', []); return sub(r, `${r.path}.else`) ? 2 : undefined; }
    units = p.map((y) => ({ m: y.mon, n: y.n })); key += `:${s.groups.length + 1}`; name ??= packName(p);
  }
  const cap = val(o.cap), total = val(o.total), within = val(o.within);
  const d: Reinforce = { key, units, sq, awake: o.awake !== false, ...(name ? { name } : {}), ...(o.hostile ? { hostile: o.hostile, side: partyOf(r) } : {}), ...(cap === undefined ? {} : { cap }), ...(total === undefined ? {} : { total }), ...(within === undefined ? {} : { within }), ...(o.cv ? { cv: true } : {}), ...(o.ready ? { ready: true } : {}) };
  const by = units.length && !reinforceNo(s, d) ? ferry(s) : null, p = by ? s.parties[by.side] : null;
  if (by && p) { r.x.d = d; r.x.by = by.ent; r.x.side = by.side; g.ask(by.side, 'pick', p.leader, `${C.name(by.ent)}: ignore these reinforcements?`, [{ id: 'yes', label: 'Ignore them' }, { id: 'no', label: 'Let them come' }], { ent: by.ent, ctx: { suggest: 'yes' } }); return 3; }
  setName(r.c, o.as ?? 'arrived', !units.length ? [] : reinforce(g, d));
};
const waiting = (s: State, k: string): GroupState[] => s.groups.filter((x) => x.x?.wait && (x.name === k || String(x.n) === k || !!x.x[k]));
