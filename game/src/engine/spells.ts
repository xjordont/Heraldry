// Ops about magic: casting by a rule, and ending what a Power, a potion, or a special item keeps up.
import { info, castable, castCost, castCtx, castNo, DECLARES, empNo, foretell, settleNames, specsOf } from './cast.ts';
import { C, DISPELS, dispelOk, type CRule } from './content.ts';
import { defOps, take, type G } from './core.ts';
import { D } from './data.ts';
import { compile, num, test, VOC, type ECtx } from './expr.ts';
import { openSrc, type Ctx } from './flow.ts';
import { leave } from './hp.ts';
import { chooser, entOf, ex, halted, MORE, name, scan, setName, targets, type Run } from './ops.ts';
import { burden, touch } from './query.ts';
import { dist, distTo, inZone, losToSq, view, zoneCells } from './space.ts';
import { AUTO, lookCtx, resolveWho, selAny, unitNo } from './target.ts';
import type { Choice, Expiry, Half, Op, Sel, State, Uid, Unit } from './types.ts';
import { detach, endCond, endZone, freeAp, freeNrg, human, isEnemy, OBJECTS, shifted, coatsOn, stacked } from './unit.ts';
import { split } from './who.ts';

type As<K extends Op['op']> = Extract<Op, { op: K }>;

/** Every way to share out so many points, all of one sign, among so many: the most even first. */
export function shares(n: number, among: number): number[][] {
  const out: number[][] = [], put = (l: number[], left: number): void => { if (l.length === among - 1) { out.push([...l, left]); return; } for (let k = left; k >= 0; k--) put([...l, k], left - k); };
  put([], Math.abs(n));
  const spread = (l: number[]): number => l.reduce((a, k) => a + k * k, 0), sorted = out.map((l, i) => ({ l, i })).sort((a, b) => spread(a.l) - spread(b.l) || a.i - b.i);
  return sorted.map(({ l }) => (n < 0 ? l.map((k) => (k ? -k : 0)) : l));
}
/** Separate effects of one use (4487, 5517): whose they are, in order, and how the points are shared out. */
MORE.apart = (r: Run, o: As<'each'>) => {
  const g = r.g, s = g.s;
  if (r.st === 0) {
    const l = (r.x.l = split(o.of, '+').flatMap((w) => targets(r, o, w))).filter((u) => !o.if || test(o.if, ex(r, u)));
    if (!l.length) return;
    r.x.l = l;
    const n = o.share === undefined ? 0 : num(o.share, ex(r)), ways = shares(n, l.length), u = s.units[r.c.self], told = r.c.names?.shared as [Uid, number][] | undefined;
    // Shared out at the declaration (D-539). An instance whose target a rule has replaced keeps its points, and one without a target loses them.
    if (told) { const left = [...told]; r.f.v.$ = [l.map((x, i) => { const at = left.findIndex(([y]) => y === x), k = at >= 0 ? at : left.length > l.length - i - 1 ? left.findIndex(([y]) => !l.includes(y)) : -1; return k < 0 ? 0 : left.splice(k, 1)[0][1]; }).join(',')]; return 1; }
    if (ways.length === 1 || !u || !human(u.side)) r.f.v.$ = [ways[0].join(',')];
    else g.ask(u.side, 'pick', u.id, `${name(r)}: share out ${n}`, ways.map((w): Choice => ({ id: w.join(','), label: w.map((k, i) => `${s.units[l[i]].name} ${k < 0 ? k : `+${k}`}`).join(', ') })), { ent: entOf(r) });
    return 1;
  }
  if (r.st > 1) { take(r.f); return; }
  const ab = /^self\.(STR|DEX|INT|SPI)$/.exec(String(o.share ?? ''))?.[1];
  g.push('apart', { p: `${r.path}.do`, c: { ...r.c, names: { ...r.c.names, ...(ab ? { shareOf: ab } : {}) } }, l: r.x.l, pts: (take(r.f) as string[])[0].split(',').map(Number), ids: [], i: 0, die: Math.min(Number(r.c.names?.critAt ?? 0) || 0, r.x.l.length - 1), sid: r.c.src ?? -1, ent: entOf(r), name: name(r) });
  // A die from a Critical Cast belongs to the one that the caster has chosen (8.2, D-419), or to the first.
  if (r.c.names?.critDie && scan(`${r.path}.do`).damaging) delete r.c.names.critDie;
  return 2;
};
/** What stood in the Source of the whole use and is nobody's part of it. */
const WHOLE = new Set(['apart', 'after', 'killed', 'gone', 'tmp', 'extra', 'cells', 'die']);
defOps({
  /** v: { p (their program), c, l (whose), pts, ids (their Sources), i, die (which has the die of a Critical Cast), sid (the whole use), ent, name }. */
  apart(g, f) {
    const s = g.s, a = f.v as { p: string; c: Ctx; l: Uid[]; pts: number[]; ids: number[]; i: number; die: number; sid: number; ent: string; name: string }, src = g.srcOpt(a.sid), n = src ? g.srcOpt(a.ids[a.i]) : null;
    if (f.step === 0) {
      const sc = scan(a.p), by = src?.by ?? a.c.self, u = s.units[by];
      a.l.forEach((t, i) => {
        const x = openSrc(g, {
          k: src?.k ?? 'rule', by, ent: src?.ent ?? a.ent, name: a.l.length > 1 ? `${src?.name ?? a.name} (${i + 1} of ${a.l.length})` : src?.name ?? a.name, harmful: sc.harmful, damaging: sc.damaging, tg: [t], aff: [t],
          ...(src ? { side: src.side, melee: src.melee, ranged: src.ranged, tier: src.tier, trad: src.trad, reacted: [...src.reacted], protectedUnits: [...src.protectedUnits], v: Object.fromEntries(Object.entries(src.v ?? {}).filter(([k]) => !WHOLE.has(k))) } : {}),
          ...(sc.noDodge || sc.allChecked || src?.noDodge ? { noDodge: true } : {}), ...(src?.viaReaction ? { viaReaction: true } : {}), ...(src?.noReact ? { noReact: true } : {}),
        });
        a.ids.push(x.id);
        if (u) foretell(s, u, x, [a.p], { ...a.c, src: x.id, tgt: t, it: t });
        if (!sc.dice && !(i === a.die && a.c.names?.critDie)) x.flat = true;
      });
      f.step = 1;
      return;
    }
    take(f);
    if (f.step === 1) {
      // Every Reaction to any of them comes before the first die (4.5).
      if (a.i < a.ids.length) { const x = g.src(a.ids[a.i++]); if (x.harmful && !x.noReact) g.push('window', { sid: x.id, w: x.k === 'power' || x.k === 'scroll' ? 'resolve' : 'declare' }); return; }
      f.step = 2; a.i = 0;
      return;
    }
    const x = g.srcOpt(a.ids[a.i]);
    if (!x) return g.pop(null);
    if (f.step === 2) {
      const t = x.tg[0], P = src ? C.powers.get(src.ent) : undefined, spec = P?.spec.target?.find((y) => y.t === 'unit'), by = s.units[x.by];
      const no = src?.cancelled || x.cancelled ? 'It is cancelled.' : s.units[t].at !== 'in' ? 'Not on the board.' : spec && by ? unitNo(s, by, { t: 'unit', who: spec.who, range: spec.range, los: spec.los, unseen: spec.unseen }, a.c, s.units[t]) : null;
      if (no) { g.emit('note', { k: 'fails', u: t, src: x.id, why: no }); g.push('srcEnd', { sid: x.id, told: 1 }); a.i++; return; }
      // A Reaction to the whole use protects against each of them, from one pool (1439).
      if (src) { x.rx.unshift(...src.rx.filter((d) => d.k === 'reduce').map((d) => ({ ...d, st: 0 as const }))); x.ward.push(...src.ward); for (const k in src.pool) x.pool[k] ??= src.pool[k]; }
      f.step = 3;
      g.push('prog', { c: { ...a.c, src: x.id, tgt: t, it: t, names: { ...a.c.names, i: a.i + 1, share: a.pts[a.i], ...(a.i === a.die ? {} : { critDie: 0 }) } }, ps: [{ p: a.p, i: 0 }] });
      return;
    }
    if (src) {
      for (const k in x.dealt) src.dealt[k] = (src.dealt[k] ?? 0) + x.dealt[k];
      if (x.v?.killed) (src.v ??= {}).killed = [...((src.v.killed as number[] | undefined) ?? []), ...(x.v.killed as number[])];
      for (const k in x.pool) if (src.rx.some((d) => d.k === 'reduce' && (d.for < 0 || d.for === Number(k) || d.v?.area))) src.pool[k] = x.pool[k];
    }
    f.step = 2; a.i++;
    g.push('srcEnd', { sid: x.id, told: 1 });
  },
});

/** Casts a Power at once (3157, 4291, 4551): first which one and how it is Empowered, then its options, then its targets. */
MORE.cast = (r: Run, o: As<'cast'>) => {
  const g = r.g, s = g.s, u = s.units[resolveWho(g, r.c, o.who ?? 'self')[0]];
  if (!u) return;
  if (r.st === 0) {
    if (halted(r, u.id) || (o.if && !test(o.if, ex(r)))) return;
    r.x.own = { ...(o.ap === undefined ? {} : { ap: num(o.ap, ex(r)) }), ...(o.nrg === undefined ? {} : { nrg: num(o.nrg, ex(r)) }), ...(o.empower ? { emp: true } : {}) };
    const l: Choice[] = [];
    for (const p of castable(s, u, o, r.path, ex(r))) {
      if (castNo(s, u, p, undefined, false, true)) continue;
      const sp = C.powers.get(p)!.spec;
      for (let e = -1; e < (empNo(r.x.own) ? 0 : sp.emp?.length ?? 0); e++) {
        const k = castCost(s, u, p, e, undefined, r.x.own), specs = specsOf(sp, e);
        if (k.ap > freeAp(u, 'power') || k.nrg > freeNrg(u) || (specs.length && !selAny(s, u, specs, settleNames(s, castCtx(p, u, e))))) continue;
        l.push({ id: `${p}|${e}`, label: `${info(p).name}${e < 0 ? '' : `, ${sp.emp![e].label ?? `Empower ${sp.emp![e].nrg} NRG`}`}`, ent: p, cost: { ap: k.ap, nrg: k.nrg } } as Choice);
      }
    }
    if (!l.length) { g.emit('note', { k: 'fails', u: u.id, src: r.c.src, why: 'There is no Power to cast.' }); return; }
    if (!human(u.side) || (l.length === 1 && !o.may)) { r.f.v.$ = [human(u.side) ? l[0].id : AUTO.option(g, u, l, name(r))]; return 1; }
    g.ask(u.side, 'pick', u.id, `${name(r)}: cast which Power?`, o.may ? [...l, { id: 'no', label: 'Do not cast' }] : l, { ent: entOf(r) });
    return 1;
  }
  if (r.st === 1) {
    const [p, e] = (take(r.f) as string[])[0].split('|');
    if (p === 'no') return;
    r.x.p = p; r.x.e = Number(e);
    const l = human(u.side) ? (C.powers.get(p)!.spec.opts ?? []).filter((y) => !y.if || test(y.if, lookCtx(s, castCtx(p, u, r.x.e)))) : [];
    if (l.length) g.ask(u.side, 'pick', u.id, info(p).name, l.map((y): Choice => ({ id: y.id, label: y.label })), { ent: p, min: 0, max: l.length }); else r.f.v.$ = [];
    return 2;
  }
  const c = (): ReturnType<typeof castCtx> => settleNames(s, castCtx(r.x.p, u, r.x.e, r.x.opts));
  if (r.st === 2) {
    r.x.opts = take(r.f) as string[];
    g.push('sel', { u: u.id, specs: specsOf(C.powers.get(r.x.p)!.spec, r.x.e), c: c(), title: info(r.x.p).name, ent: r.x.p });
    return 3;
  }
  if (r.st === 3) {
    const sel = take(r.f) as Sel[] | null;
    if (!sel) return;
    g.push('cast', { u: u.id, p: r.x.p, sel, emp: r.x.e, ...(r.x.opts.length ? { opts: r.x.opts } : {}), own: r.x.own, by: r.path, ...(o.tag ? { tag: o.tag } : {}), ...(o.mods ? { rule: `${r.path}.rule` } : {}) });
    return 4;
  }
  setName(r.c, 'cast', (take(r.f) as { ok?: boolean } | null)?.ok ? 1 : 0);
};

/* ------------------------------------------------------- ending effects */

const MADE: Record<string, string> = { pow: 'power', scr: 'scroll', pot: 'potion', psn: 'poison', itm: 'item' };
/** What no Power, item, or ability keeps up: conditions, Injuries, weather, scenario rules, and the rules of the game. */
const NOBODYS = new Set(['', 'act', 'cav', 'clock', 'cond', 'core', 'inj', 'react', 'rule', 'scn', 'sec', 'tobj', 'wea']);
/** The class of the entry that made an effect, or ''. A Special Ability is one of a class, an ancestry, a Monster, and so on (1203). */
export const madeBy = (ent: string | undefined): string => { const k = /^[a-z]*/.exec(ent ?? '')![0]; return MADE[k] ?? (NOBODYS.has(k) ? '' : 'ability'); };

interface Effect { id: string; ent: string; name: string; /** Who holds it, or -1. */ u: Uid; by: Uid; boon: boolean }
type Which = Pick<As<'dispel'>, 'of' | 'los' | 'zones' | 'bonus' | 'with'>;
/** Does it help its holder? What an enemy made never does (D-400). */
const boon = (s: State, r: CRule, u: Uid, by: Uid): boolean => !(by >= 0 && isEnemy(s, s.units[by], s.units[u])) && (Object.values(r.mods).flat().some((m) => !burden(m)) || r.acts.length + r.reacts.length + r.on.length + r.aura.length > 0);
/** Something that lasts for a time, and neither for good nor only while its Source resolves or its zone holds somebody. */
const timed = (e: Expiry | undefined): boolean => !!e && e.t !== 'lasting' && e.t !== 'src' && e.t !== 'zone';
/** Every ongoing effect of these classes on `to`, or within a distance of the user, the best to end first. */
export function effects(x: ECtx, o: Which, to: readonly Uid[] | null, within: Half | null): Effect[] {
  const s = x.s, me = s.units[x.self], out = new Map<string, Effect>(), words = new Set(o.of.split(' ')), rule = (r: string | undefined): CRule | undefined => (r ? C.rules.get(r) : undefined);
  const fits = (ent: string, r?: CRule): boolean => words.has(madeBy(ent)) || !!r?.spec.tags?.some((t) => words.has(t));
  const add = (e: Effect): void => {
    if (out.has(e.id) || (o.bonus && !e.boon)) return;
    if (o.with && !compile(o.with)({ ...x, tgt: e.u, it: e.u, by: e.by, e: { ...x.e, ent: e.ent, made: madeBy(e.ent), tier: (e.ent.startsWith('pow.') ? D.power(e.ent) : e.ent.startsWith('scr.') ? D.scroll(e.ent) : null)?.tier ?? 0 } })) return;
    out.set(e.id, e);
  };
  for (const y of s.units) {
    if (y.at !== 'in' || (to && !to.includes(y.id)) || (within !== null && y !== me && (dist(s, me, y) > within || (o.los && !view(s, me, y, 999, false, null, x.ent).ok)))) continue;
    for (const i of y.rules) { const r = rule(i.r); if (r && timed(i.until) && fits(r.ent, r)) add({ id: `rule|${y.id}|${r.ent}|${i.fx ?? 0}|${i.own}`, ent: r.ent, name: r.name, u: y.id, by: i.own, boon: boon(s, r, y.id, i.own) }); }
    // A coating on a weapon in hand. The poison there is no effect on whoever holds it.
    y.weapons.forEach((w, n) => { for (const c of coatsOn(w.coat)) { const r = rule(c.r); if (r && !r.ent.startsWith('psn.') && fits(r.ent, r)) add({ id: `coat|${y.id}|${n}|${c.r}`, ent: r.ent, name: r.name, u: y.id, by: c.by, boon: true }); } });
    for (const c of y.cond) if (words.has(c.c) || (words.has('marks') && c.c !== 'knockedOut' && !!c.ent && words.has(madeBy(c.ent))) || (words.has('poison') && (c.c === 'poisoned' || c.ent?.startsWith('psn.')))) add({ id: `cond|${y.id}|${c.c}`, ent: `cond.${c.c}`, name: C.name(`cond.${c.c}`), u: y.id, by: c.by, boon: c.c === 'hidden' || c.c === 'invisible' });
    if (words.has('marks') && y.thp > 0 && y.x?.thpOf && words.has(madeBy(String(y.x.thpOf)))) add({ id: `thp|${y.id}`, ent: String(y.x.thpOf), name: `Temporary HP of ${C.name(String(y.x.thpOf))}`, u: y.id, by: -1, boon: true });
  }
  // A Summon that a listed maker created is one of its marks (3476, RC531): on a combatant, only the Summon itself.
  const marked = (y: Unit): boolean => words.has('marks') && words.has(madeBy(String(y.x?.from ?? ''))) && (!to || to.includes(y.id));
  if (words.has('summon') || words.has('marks')) for (const y of s.units) if (y.kind === 'summon' && y.at === 'in' && (words.has('summon') ? !to || to.includes(y.id) || to.includes(Number(y.x?.own ?? -1)) : marked(y)) && (within === null || (dist(s, me, y) <= within && !(o.los && y !== me && !view(s, me, y, 999, false, null, x.ent).ok)))) add({ id: `summon|${y.id}`, ent: String(y.x?.from ?? ''), name: y.name, u: y.id, by: Number(y.x?.own ?? -1), boon: true });
  if (within === null && !o.zones) return [...out.values()];
  const near = (cs: readonly number[]): boolean => (!to || !!o.zones) && (within === null || cs.some((q) => distTo(s, me, q) <= within && (!o.los || losToSq(s, me, q, 999, x.ent))));
  for (const z of s.zones) { const r = rule(z.r), ent = z.ent ?? r?.ent ?? ''; if (timed(z.until) && fits(ent, r) && near(zoneCells(s, z)) && (!to || to.some((t) => inZone(s, s.units[t], z)))) add({ id: `zone|${z.id}`, ent, name: z.name, u: -1, by: z.own, boon: false }); }
  if (to) return [...out.values()];
  for (const b of s.objs) { const r = rule(b.r ?? b.bear); if (r && !b.gone && timed(b.until) && fits(r.ent, r) && near(b.cells ?? [b.sq])) add({ id: `object|${b.id}`, ent: r.ent, name: b.name, u: -1, by: b.own ?? -1, boon: false }); }
  // A Weather Shift is everywhere (5315).
  for (const w of s.global) { const r = rule(w.r); if (r && timed(w.until) && fits(r.ent, r)) add({ id: `global|${w.id}`, ent: r.ent, name: r.name, u: -1, by: w.own, boon: false }); }
  return [...out.values()];
}
function endEffect(g: G, id: string, by: Uid, why: string): void {
  const s = g.s, [k, a, b, fx, own] = id.split('|'), n = Number(a);
  switch (k) {
    case 'rule': detach(g, s.units[n], (r) => timed(r.until) && C.rules.get(r.r)?.ent === b && (r.fx ?? 0) === Number(fx) && r.own === Number(own), why); return;
    case 'coat': { const w = s.units[n].weapons[Number(b)]; w.coat = stacked(coatsOn(w.coat).filter((c) => c.r !== fx)); touch(s); return; }
    case 'cond': endCond(g, s.units[n], b as never, { why, by, explicit: true }); return;
    case 'thp': { const u = s.units[n]; g.emit('thp', { u: n, was: u.thp, now: 0, why }); u.thp = 0; return; }
    case 'summon': g.emit('note', { k: 'dispelled', u: n }); leave(g, s.units[n], 'gone', by); return;
    case 'zone': { const z = s.zones.find((y) => y.id === n); if (z) endZone(g, z, why); return; }
    case 'object': OBJECTS.end(g, s.objs.find((y) => y.id === n)!); return;
    default: { const r = s.global.find((y) => y.id === n); if (!r) return; s.global = s.global.filter((y) => y !== r); touch(s); shifted(s); g.emit('rule.end', { u: -1, ent: C.rules.get(r.r)?.ent, name: C.rules.get(r.r)?.name, id: n, why }); }
  }
}
/** Which effect a Power ends, or how its points are shared out, is part of its declaration (D-539, D-544). */
DECLARES.ask = (g, u, a, ops) => {
  const s = g.s, x = { ...lookCtx(s, a.c) }, title = info(a.p).name;
  for (const o of ops) {
    if (o.op === 'each' && o.own && o.share !== undefined && a.c.names?.shared === undefined) {
      const l = split(o.of, '+').flatMap((w) => { const m = /^t(\d)$/.exec(w.trim()); return m ? a.sel[Number(m[1])]?.u ?? [] : []; }), n = num(o.share, x), ways = shares(n, l.length || 1);
      if (l.length < 2 || ways.length < 2) continue;
      a.shares = l;
      g.ask(u.side, 'pick', u.id, `${title}: share out ${n}`, ways.map((w): Choice => ({ id: w.join(','), label: w.map((k, i) => `${s.units[l[i]].name} ${k < 0 ? k : `+${k}`}`).join(', ') })), { ent: a.p, ctx: { sid: a.sid } });
      return true;
    }
    if (o.op === 'dispel' && o.to === undefined && !o.all && !o.may && !o.if && a.c.names?.ends === undefined) {
      const all = effects(x, o, null, o.within === undefined ? null : Math.round(num(o.within, x) * 2)), n = Math.min(all.length, o.n === undefined ? 1 : num(o.n, x));
      if (n <= 0) continue;
      if (all.length <= n) { setName(a.c, 'ends', all.map((e) => e.id)); continue; }
      endAsk(g, u, title, all, n, a.p, n);
      return true;
    }
  }
  return false;
};
DECLARES.told = (a, l) => {
  if (a.shares) { const u = a.shares as Uid[]; delete a.shares; setName(a.c, 'shared', l[0].split(',').map((k, i) => [u[i], Number(k)])); } else setName(a.c, 'ends', l);
};
const endAsk = (g: G, u: Unit, title: string, all: Effect[], many: number, ent: string, min: number, none = false): void => { const s = g.s; g.ask(u.side, 'pick', u.id, `${title}: end which effect?`, [...all.map((e): Choice => ({ id: e.id, label: e.u >= 0 && s.units[e.u].name !== e.name ? `${e.name}: ${s.units[e.u].name}` : e.name, ...(e.u >= 0 ? { u: e.u } : {}) })), ...(none ? [{ id: 'no', label: 'None' }] : [])], { ent, ...(many > 1 ? { min, max: many } : {}) }); };
/** Ends ongoing effects of the user's choice (3476, 4599, 5754, 7600). */
MORE.dispel = (r: Run, o: As<'dispel'>) => {
  const g = r.g, s = g.s, u = chooser(r);
  let l: string[];
  if (r.st === 0) {
    const all = !u || (o.if && o.to === undefined && !test(o.if, ex(r))) ? [] : effects({ ...ex(r), self: u.id }, o, o.to === undefined ? null : targets(r, o, o.to, o.if), o.within === undefined ? null : Math.round(num(o.within, ex(r)) * 2));
    const n = o.all ? all.length : o.n === undefined ? 1 : num(o.n, ex(r));
    if (!all.length || n <= 0) { setName(r.c, 'ended', 0); return; }
    // Whoever does not ask takes help from enemies and burdens from friends.
    const good = (e: Effect): boolean => { const x = s.units[e.u] ?? s.units[e.by]; return !x || isEnemy(s, u!, x) === (e.u < 0 || e.boon); };
    const told = o.to === undefined ? r.c.names?.ends as string[] | undefined : undefined;
    // Chosen at the declaration (D-544), once: what has ended or gone out of reach since then is lost.
    if (told) { delete r.c.names!.ends; l = told.filter((id) => all.some((e) => e.id === id)); }
    else if (!human(u!.side)) l = [...all.filter(good), ...(o.may ? [] : all.filter((e) => !good(e)))].slice(0, n).map((e) => e.id);
    else if (all.length <= n && !o.may) l = all.map((e) => e.id);
    else {
      const many = Math.min(n, all.length);
endAsk(g, u!, name(r), all, many, entOf(r), o.may ? 0 : many, !!o.may && many === 1);
      return 1;
    }
  } else l = (take(r.f) as string[]).filter((x) => x !== 'no');
  for (const id of l) endEffect(g, id, u!.id, name(r));
  setName(r.c, 'ended', l.length);
};
Object.assign(VOC.fn, {
  /** Is the Source a Power with a Range other than Self (R-99)? An area placed within that Range counts. */
  rangedPower: { args: 0, run: (c: ECtx) => { const e = c.src?.k === 'power' ? c.src.ent : ''; return !!e && C.powers.has(e) && (D.power(e).range !== undefined || (C.powers.get(e)!.spec.target ?? []).some((t) => 'range' in t && t.range === 'global')); } },
  /** How many ongoing effects of these classes are within so many inches of the user, for the `if` of a Power that ends one (5678). With a third argument, only those in LOS. */
  ongoing: { args: [2, 3], run: (c: ECtx, of: string, d: number, los?: unknown) => (of.split(' ').every((w) => DISPELS.has(w)) ? effects(c, { of, los: !!los }, null, Math.round(d * 2)).length : (dispelOk(of), 0)) },
} satisfies typeof VOC.fn);

/** 10406: any bell or chime, wherever it hangs. */
MORE.ring = (r: Run, o: As<'ring'>) => { if (!o.if || test(o.if, ex(r))) r.g.fire('rung', { u: r.c.self, src: r.c.src, e: { kind: o.kind ?? 'bell' } }); };
