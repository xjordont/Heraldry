// What the permanent special items of 7.17 need beyond the vocabulary: the shape of a chokepoint (4931), the squares of one threshold or feature
// (4965, 5114), which scroll Vane's Marginal Notes are on (4975), and Vane's Formula (5012), which lengthens what is already on the battlefield.
import { take, type CustomFile } from '../../src/engine/custom.ts';
import type { ECtx } from '../../src/engine/expr.ts';
import type { Expiry, State } from '../../src/engine/types.ts';
import type { Ctx } from '../../src/engine/flow.ts';
import { G2, on, terrainAt } from '../../src/engine/space.ts';
import { sqOf } from '../../src/engine/place.ts';
import { marked } from '../../src/engine/target.ts';
import { SPACE, touch } from '../../src/engine/query.ts';

/** A space between two opposing pieces of Impassable or Blocking Terrain (north and south, or east and west), a doorway, or a bridge. */
function choke(c: ECtx): number {
  const s = c.s, u = s.units[c.self];
  if (!on(u)) return 0;
  if (terrainAt(s, u, 'door bridge')) return 1;
  const g = G2(s), x = u.sq % g.w, y = Math.floor(u.sq / g.w);
  const wall = (dx: number, dy: number): boolean => { const a = x + dx, b = y + dy; return a >= 0 && b >= 0 && a < g.w && b < s.map.h && (g.type[b * g.w + a] === 2 || g.type[b * g.w + a] === 3); };
  return (wall(-1, 0) && wall(1, 0)) || (wall(0, -1) && wall(0, 1)) ? 1 : 0;
}
const SILLS = ['threshold', 'bridge', 'ford', 'gate', 'archway'];
/** Is `q` part of the same terrain piece, or of the same marked threshold, as `t`? Of a long wall only the section within 1" of `t`. */
function same(s: State, q: number, t: number): boolean {
  if (q === t) return true;
  if (SILLS.some((k) => { const l = marked(s, k); return l.includes(q) && l.includes(t); })) return true;
  const g = G2(s), k = g.feat[t], w = s.map.w;
  if (k < 0 || g.feat[q] !== k) return false;
  return s.map.features[k].type < 2 || (Math.abs((q % w) - (t % w)) <= 1 && Math.abs(Math.floor(q / w) - Math.floor(t / w)) <= 1);
}
const piece = (c: ECtx, q: number, t: number): number => (same(c.s, sqOf(q), sqOf(t)) ? 1 : 0);
const sill = (c: ECtx, q: number): number => (SILLS.some((k) => marked(c.s, k).includes(sqOf(q))) ? 1 : 0);
/** 5153: beside a Standing Stone that a scenario places as a marker. */
const stone = (c: ECtx): number => { const u = c.s.units[c.self]; return on(u) && c.s.objs.some((o) => !o.gone && /standing stone/i.test(o.name) && SPACE.nearObj(c.s, o.id, u, 'adj' as never, false)) ? 1 : 0; };
const noted = (c: ECtx): number => (c.src && (c.s.units[c.self].x as Record<string, unknown> | undefined)?.notes === c.src.ent ? 1 : 0);

/** One effect of an Arcane Spell that ends at a counted moment, and the records that hold its end. */
interface Spell { key: string; name: string; ends: { until?: Expiry }[] }
const counted = (e: Expiry | undefined): e is Extract<Expiry, { r: number } | { n: number }> => !!e && ('r' in e || 'n' in e);
function spells(s: State): Spell[] {
  const out = new Map<string, Spell>();
  const add = (ent: string | undefined, on: string, name: string, e: { until?: Expiry }): void => {
    if (!ent?.startsWith('pow.arcane.') && !ent?.startsWith('scr.arcane.')) return;
    if (!counted(e.until)) return;
    const key = `${ent}|${on}`, x = out.get(key) ?? { key, name, ends: [] };
    x.ends.push(e); out.set(key, x);
  };
  const label = (ent: string): string => ent.split('.').at(-1)!.replace(/-/g, ' ');
  for (const u of s.units) {
    for (const r of u.rules) { const ent = r.r.split('#')[0]; add(ent, `u${u.id}`, `${label(ent)} on ${u.name}`, r); }
    for (const k of u.cond) if (k?.ent) add(k.ent, `u${u.id}`, `${label(k.ent)} on ${u.name}`, k);
  }
  for (const z of s.zones) { const ent = z.ent ?? z.r.split('#')[0]; add(ent, `z${z.id}`, `${label(ent)} (area)`, z); }
  return [...out.values()];
}

export default {
  fns: {
    /** Was a Monster among those whom this attack, Power, or ability was aimed at or has affected (R-134)? */
    'items-5.monster': (c: ECtx) => !!c.src && [...c.src.tg, ...c.src.aff].some((u) => c.s.units[u]?.kind === 'monster'),
    'items-5.choke': choke, 'items-5.piece': piece, 'items-5.sill': sill, 'items-5.noted': noted, 'items-5.stone': stone,
  },
  ops: {
    'items-5.apply'(g, f) {
      const c = f.v.c as Ctx, u = g.s.units[c.self], list = [...new Set(u.items.filter((i) => i.q > 0 && i.e.startsWith('scr.arcane.')).map((i) => i.e))];
      if (f.step === 0) {
        f.step = 1;
        if (list.length > 1) return g.ask(u.side, 'pick', u.id, "Vane's Marginal Notes: which Arcane Scroll?", list.map((e) => ({ id: e, label: e.split('.').at(-1)!.replace(/-/g, ' ') })));
      }
      const picked = list.length > 1 ? (take(f) as string[])[0] : list[0];
      if (picked) u.x = { ...u.x, notes: picked } as never;
      return g.pop({});
    },
    'items-5.formula'(g, f) {
      const c = f.v.c as Ctx, u = g.s.units[c.self];
      if (f.step === 0) {
        f.step = 1;
        // At least 1 HP, and the last one too if they wish (D-515).
        return g.ask(u.side, 'pick', u.id, "Vane's Formula: how much HP?", Array.from({ length: Math.max(1, u.hp) }, (_, i) => ({ id: String(i + 1), label: `${i + 1} HP` })));
      }
      if (f.step === 1) {
        const hp = Number((take(f) as string[])[0]);
        f.v.left = Math.floor(hp / 2); f.v.done = {}; f.step = 2;
        g.push('lose', { u: u.id, n: hp, self: 1, sid: -1, why: "Vane's Formula" });
        return;
      }
      const done = f.v.done as Record<string, number>, open = spells(g.s).filter((x) => (done[x.key] ?? 0) < 3);
      if (f.step === 3) {
        const key = (take(f) as string[])[0], x = open.find((y) => y.key === key);
        if (x) {
          // An end is replaced and never edited: the state before this one, and whatever ends at the same moment, hold the same record.
          for (const h of x.ends) { const e = h.until!; if ('r' in e) h.until = { ...e, r: e.r + 1 }; else if ('n' in e) h.until = { ...e, n: e.n + 1 }; }
          done[key] = (done[key] ?? 0) + 1; f.v.left -= 1; touch(g.s);
          g.emit('note', { k: 'extended', u: u.id, why: `${x.name} lasts 1 round longer.` });
        }
        f.step = 2;
        return;
      }
      if (f.v.left <= 0 || !open.length) return g.pop({});
      f.step = 3;
      return g.ask(u.side, 'pick', u.id, "Vane's Formula: which Arcane Spell lasts 1 round longer?", open.map((x) => ({ id: x.key, label: x.name })));
    },
  },
} satisfies CustomFile;
