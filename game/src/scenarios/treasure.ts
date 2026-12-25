// Treasure rolls (7.6).
import { defOps, type G } from '../engine/core.ts';
import { sum } from '../engine/query.ts';
import type { State, Unit } from '../engine/types.ts';
import { T, isLegend, itemId, priceOf } from './data.ts';

export interface Item { e: string; q: number; qual?: string[]; plus?: number }
export interface Haul { coins: number; items: Item[] }
export { priceOf };
/** What happens to what was found: objects.ts decides whether it must be carried out. */
export const LOOT: { take: (g: G, u: Unit, h: Haul, why: string, ent?: string) => void } = { take: () => {} };

/** Treasure tier of an APL (7.6.2). */
export const tierOf = (apl: number): number => Math.min(5, Math.max(1, Math.ceil(apl / 2)));
type Mode = 'normal' | 'adv' | 'dis';

const d100 = (g: G, mode: Mode, why: string): number => {
  const a = g.roll(100, why);
  if (mode === 'normal') return a;
  const b = g.roll(100, `${why}, ${mode === 'adv' ? 'with Advantage' : 'with Disadvantage'}`);
  return mode === 'adv' ? Math.max(a, b) : Math.min(a, b);
};
/** One roll on a named table, down to the item. */
export function rollTable(g: G, id: string): Item {
  const t = T.tables.get(id);
  if (!t) throw new Error(`No treasure table "${id}"`);
  const l = t.entries as { roll?: [number, number]; item?: Omit<Item, 'q'> & { q?: number }; table?: string }[];
  let x = l[0];
  if (t.die) { const r = g.roll(t.die, t.name); x = l.find((y) => !y.roll || (r >= y.roll[0] && r <= y.roll[1])) ?? l[l.length - 1]; } else if (l.length > 1) x = l[g.rd(l.length, t.name)];
  if (x.table) return rollTable(g, x.table);
  return { ...x.item!, q: x.item!.q ?? 1 };
}
/** Is this artifact already with the party, or in its storage? */
const owns = (s: State, side: number, e: string): boolean => {
  const p = s.parties[side as 0];
  return !!p && (p.heroes.some((h) => s.units[h].items.some((i) => i.e === e && i.q > 0)) || ((p.x.owned ?? []) as string[]).includes(e) || (p.coins as { items?: Item[] }[]).some((c) => c.items?.some((i) => i.e === e)) || s.objs.some((o) => !o.gone && o.held >= 0 && s.units[o.held].side === side && ((o.x?.items ?? []) as unknown as Item[]).some((i) => i.e === e)));
};
/** One Treasure roll for one party, with both rules about Legendary Artifacts. */
export function treasureRoll(g: G, side: number, tier: number, mode: Mode, again = false): Haul {
  const s = g.s, p = s.parties[side as 0], r = d100(g, mode, `Treasure, Tier ${tier}`);
  const row = T.treasure.find((x) => x.tier === tier && r >= x.roll[0] && r <= x.roll[1])!;
  const legends = (row.gains as { table?: string }[]).filter((x) => x.table && T.tables.get(x.table)?.instead);
  const full = legends.length > 0 && !!p && Number(p.x.artifact ?? 0) > 0;
  if (full && !again) return treasureRoll(g, side, tier, mode, true);
  const out: Haul = { coins: row.coins ?? 0, items: [] };
  for (const x of row.gains as { table?: string; item?: Item }[]) {
    const it = x.item ? { ...x.item, q: x.item.q ?? 1 } : rollTable(g, full && T.tables.get(x.table!)?.instead ? T.tables.get(x.table!)!.instead : x.table!);
    if (isLegend(it.e) && owns(s, side, it.e)) { if (!again) return treasureRoll(g, side, tier, mode, true); out.coins += Math.floor(priceOf(it) / 2); continue; }
    if (isLegend(it.e) && p) p.x.artifact = 1;
    const same = out.items.find((y) => itemId(y) === itemId(it));
    if (same) same.q += it.q; else out.items.push(it);
  }
  g.emit('note', { k: 'treasure', r, tier, result: row.result, coins: out.coins, items: out.items, side });
  return out;
}
defOps({
  /** Treasure rolls that a combatant's party makes. v: { u, n, mode, tier?, why?, ent, coins? (added to the find), items? }. Result: the find. */
  treasure(g, f) {
    const s = g.s, v = f.v, u = s.units[v.u], tier = v.tier ?? tierOf(s.apl);
    const up = sum(s, 'treasureAdv', u.id), n = (v.mode === 'adv' ? 1 : v.mode === 'dis' ? -1 : 0) + Math.sign(up), mode: Mode = n > 0 ? 'adv' : n < 0 ? 'dis' : 'normal';
    const all: Haul = { coins: Number(v.coins ?? 0), items: [...((v.items ?? []) as Item[])] };
    for (let i = 0; i < v.n; i++) { const h = treasureRoll(g, u.side, tier, mode); all.coins += h.coins; for (const it of h.items) { const y = all.items.find((x) => itemId(x) === itemId(it)); if (y) y.q += it.q; else all.items.push(it); } }
    g.pop(all);
    LOOT.take(g, u, all, v.why ?? 'Treasure', v.ent);
  },
});
