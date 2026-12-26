// Summons (2.5.1 and 8.2), Monsters that Monsters create (9.5), and anyone else who arrives during play.
import { defOps, take, type G } from './core.ts';
import { D } from './data.ts';
import { C } from './content.ts';
import { actor, enlist } from './actors.ts';
import { landed, party, putAt, soon } from './battle.ts';
import { canPlace, distHalf, footprint, nearestPlaces } from './geom.ts';
import { G2, dist, distTo, losToSq, occ, on } from './space.ts';
import { leave } from './hp.ts';
import { pocket } from './object.ts';
import { ability, touch } from './query.ts';
import { coat, human } from './unit.ts';
import { wakeCheck, wakeGroup } from './move.ts';
import type { Ctx } from './flow.ts';
import type { Choice, Side, SizeCode, Sq, State, Uid, Unit } from './types.ts';

/** As the board letters its columns: Z, then AA. */
const label = (w: number, q: Sq): string => `${q % w >= 26 ? 'A' : ''}${String.fromCharCode(65 + (q % w) % 26)}${((q / w) | 0) + 1}`;
export { label as squareName };

/** Legal places for a newcomer of size `sz`, in LOS and within `r` inches of `u`, and within `by.d` inches of the square `by.q`. */
export function arrivals(s: State, u: Unit, sz: SizeCode, r: number | null, los = true, by?: { q: Sq; d: number }): Sq[] {
  const g = G2(s), o = occ(s), out: Sq[] = [], fp = footprint(g.w, sz);
  for (let q = 0; q < g.n; q++) {
    if (!canPlace(g, o, q, sz)) continue;
    if (by && distHalf(g.w, q, sz, by.q, 1) > by.d * 2) continue;
    // One of its squares must be both within the range and in LOS (608).
    const far = r === null ? 999 : r * 2;
    for (const d of fp) if (los ? losToSq(s, u, q + d, far) : distTo(s, u, q + d) <= far) { out.push(q); break; }
  }
  return out;
}
export interface Arrival { side: Side; group?: number; sq: Sq; how?: string; name?: string; noCv?: boolean }
/** Creates a combatant from a profile and puts it on the board. `later`: see `putAt`. */
export function spawn(g: G, key: string, o: Arrival, later = false): Unit {
  const s = g.s, p = D.profile(key);
  const same = s.units.filter((x) => x.key === key).length;
  const u = enlist(s, actor(s, p, { side: o.side, group: o.group, name: o.name ?? (same ? `${p.name} ${same + 1}` : p.name), noCv: o.noCv }));
  g.emit('summon', { u: u.id, key, name: u.name, side: u.side, group: u.group, sq: o.sq, how: o.how });
  putAt(g, u, o.sq, o.how ?? 'summon', later);
  return u;
}
/** Made by a Power, or by a scroll that casts one. Only then does the Summon Power Standard apply (8.2), and with it the activation at once (3.3). */
const byPower = (g: G, v: Record<string, any>): boolean => (v.ent ? C.powers.has(v.ent) : /^(power|scroll)$/.test(g.srcOpt((v.c as Ctx).src)?.k ?? ''));
const allies = (s: State, side: Side): Unit[] => s.units.filter((x) => x.kind === 'summon' && x.side === side && (on(x) || x.at === 'banished' || x.at === 'swallowed'));

defOps({
  /** v: { c, key, n, at, range, sq?, monster?, now?, idle?, rests?, ent }. `now`, `idle`, and `rests` are what the rule says about activating at once. Result: the combatants that stay. */
  summon(g, f) {
    const s = g.s, v = f.v, c = v.c as Ctx, u = s.units[c.own >= 0 ? c.own : c.self], p = D.profile(v.key), made = (v.made ??= []) as Uid[];
    if (f.step === 0) {
      f.step = 1; v.i = 0;
      // Earlier Summons of the same Power go first (8.2).
      if (!v.monster && v.ent && byPower(g, v)) for (const x of allies(s, u.side)) if (x.x?.from === v.ent && x.x?.own === u.id) { g.emit('note', { k: 'dispelled', u: x.id }); leave(g, x, 'gone', u.id); }
      return;
    }
    if (f.step === 1) {
      if (v.i >= v.n) { f.step = 5; return; }
      const fixed = v.sq !== undefined && v.sq !== null ? (v.sq as Sq) : -1, gr = G2(s);
      let l: Sq[];
      if (fixed >= 0 && v.within !== undefined) l = arrivals(s, u, p.sz, v.range, true, { q: fixed, d: v.within });
      else if (fixed >= 0) l = canPlace(gr, occ(s), fixed, p.sz) ? [fixed] : v.i > 0 || v.monster ? nearestPlaces(gr, occ(s), p.sz, { sq: fixed, sz: 1 }) : [];
      else if (v.at === 'near') { const all = arrivals(s, u, p.sz, v.range, false); const d = Math.min(...all.map((q) => dist(s, u, { ...u, sq: q, sz: p.sz } as Unit))); l = all.filter((q) => dist(s, u, { ...u, sq: q, sz: p.sz } as Unit) === d); } else l = arrivals(s, u, p.sz, v.range);
      if (!l.length) { v.i = v.n; g.emit('note', { k: 'noroom', key: v.key, name: p.name }); return; }
      f.step = 2;
      if (l.length === 1 || !human(u.side)) { v.$ = [String(l[g.rd(l.length, `where ${p.name} appears`)])]; return; }
      return g.ask(u.side, 'square', u.id, `Place ${p.name}`, l.map((q): Choice => ({ id: String(q), label: label(s.map.w, q), sq: q })), { ent: v.ent, ctx: { sz: p.sz } });
    }
    if (f.step === 2) {
      const sq = Number((take(f) as string[])[0]);
      f.step = 3;
      const monster = !!v.monster || p.kind === 'monster', x = spawn(g, v.key, { side: u.side, group: monster ? u.group : 0, sq, noCv: true }, true);
      v.x = x.id;
      if (monster) {
        // 9.5, Created Monsters: Awake, in the creator's Group, and first active in the next Monster Phase.
        x.acted = s.phase === 'monster';
        if (u.group > 0) wakeGroup(g, u.group, 'reinforced', u.id);
      } else {
        x.x = { ...(x.x ?? {}), from: v.ent ?? '', own: u.id, INT: ability(s, u, 'INT'), SPI: ability(s, u, 'SPI') };
      }
      return;
    }
    if (f.step === 3) {
      const x = s.units[v.x], l = allies(s, u.side);
      f.step = 4;
      // The choice comes at once: nothing that arriving there does has happened yet (580).
      if (x.kind !== 'summon' || !human(u.side) || l.length <= 2) return;
      return g.ask(u.side, 'units', party(s, u.side)?.leader ?? -1, 'A party can keep 2 Summons. Which one is dispelled?', l.map((y): Choice => ({ id: String(y.id), label: y.name, u: y.id })), { ent: 'rule.2-5-1' });
    }
    if (f.step === 4) {
      const a = take(f) as string[] | undefined, x = s.units[v.x];
      if (Array.isArray(a)) { const y = s.units[Number(a[0])]; g.emit('note', { k: 'dispelled', u: y.id }); leave(g, y, 'gone', u.id); }
      f.step = 6;
      if (on(x)) landed(g, x, 'summon');
      return;
    }
    if (f.step === 6) {
      const x = s.units[v.x];
      v.i++; f.step = 1;
      if (!on(x)) return;
      made.push(x.id);
      // 3148: not at all during the round in which it appears.
      if (v.rests) x.acted = true;
      g.fire('summoned', { u: x.id, by: u.id, e: { kind: v.key } });
      wakeCheck(g, x);
      if (x.kind === 'summon' && human(x.side) && (v.now || (!v.idle && byPower(g, v))) && s.phase !== 'setup' && !party(s, x.side)?.passed) soon(s, x.id);
      return;
    }
    g.pop(made);
  },
  /** Coats a weapon in the hands with the item being used, or with the rule named in `a.rule` (7.14.1). The new coating replaces the old one. */
  'x:coat'(g, f) {
    const s = g.s, c = f.v.c as Ctx, a = f.v.a as { rule?: string }, u = s.units[c.self], i = c.sel?.[0]?.o?.[0] ?? -1;
    g.drop();
    coat(g, u, i, a.rule ?? c.ent ?? '', c.own);
  },
  'x:takeItem'(g, f) {
    const s = g.s, c = f.v.c as Ctx, u = s.units[c.self], o = s.objs.find((x) => x.id === c.names?.obj);
    g.drop();
    if (o && !o.gone && o.x?.item) pocket(g, u, o);
  },
});
export { C, coat };
