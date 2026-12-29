// Treasure rolls (7.6), and what a shop says of a finished item: its price, its Tier, and how it can be had (7.5).
import { C } from '../engine/content.ts';
import { defOps, type G } from '../engine/core.ts';
import { STOCK } from '../engine/ops.ts';
import { sum, type Part } from '../engine/query.ts';
import type { State, Unit } from '../engine/types.ts';
import { T, isLegend, itemId, listPrice, plusOf, priceOf, type Finished } from './data.ts';

export interface Item { e: string; q: number; qual?: string[]; plus?: number }
export interface Haul { coins: number; items: Item[] }
export { listPrice, priceOf };
/** What happens to what was found: objects.ts decides whether it must be carried out. */
export const LOOT: { take: (g: G, u: Unit, h: Haul, why: string, ent?: string, carried?: boolean) => void } = { take: () => {} };

/** Treasure tier of an APL (7.6.2). */
export const tierOf = (apl: number): number => Math.min(5, Math.max(1, Math.ceil(apl / 2)));
type Mode = 'normal' | 'adv' | 'dis';

/** The dice of one Treasure roll, in the order thrown. */
const d100 = (g: G, mode: Mode, why: string): number[] => {
  const a = g.roll(100, why);
  return mode === 'normal' ? [a] : [a, g.roll(100, `${why}, ${mode === 'adv' ? 'with Advantage' : 'with Disadvantage'}`)];
};
type Entry = { roll?: [number, number]; item?: Finished; table?: string };
/** 7.5: only the Tier 4 and Tier 5 Enhanced tables may give Enchanted +4 or +5. */
const barred = (t: { id: string; tier: number }, it: Finished): boolean => plusOf(it) > 3 && !(t.tier > 3 && t.id.includes('-enhanced-'));
/** One roll on a named table, down to the item. */
export function rollTable(g: G, id: string): Item {
  const t = T.tables.get(id) as { id: string; name: string; tier: number; die: number; entries: Entry[] } | undefined;
  if (!t) throw new Error(`No treasure table "${id}"`);
  const l = t.entries;
  if (l.every((x) => x.item && barred(t, x.item))) throw new Error(`${t.name} has nothing that it may give`);
  for (;;) {
    const r = t.die ? g.roll(t.die, t.name) : 0, x = t.die ? l.find((y) => r >= y.roll![0] && r <= y.roll![1])! : l[g.rd(l.length, t.name, l.map((y) => C.name(y.item!.e)))];
    if (x.table) return rollTable(g, x.table);
    const it = x.item!;
    if (!barred(t, it)) return { ...it, ...(it.qual ? { qual: [...it.qual] } : {}), q: 1 };
  }
}
/** The id of a table in this tier, or in the highest tier below it that has one (14068). */
const tableAt = (name: string, tier: number): string => { for (let n = tier; n > 0; n--) if (T.tables.has(`tier-${n}-${name}`)) return `tier-${n}-${name}`; return `tier-1-${name}`; };
STOCK.of = (start) => [...T.cost.keys()].filter((e) => e.startsWith(start) && T.cost.get(e)! > 0).sort((a, b) => T.cost.get(b)! - T.cost.get(a)! || (a < b ? -1 : 1));
/** Does this party already control this artifact: with its Heroes or Hirelings, as loot in hand or secured, or away from this adventure (`p.x.owned`, from BattleSetup)? */
const owns = (s: State, side: number, e: string): boolean => {
  const p = s.parties[side as 0], has = (l: unknown): boolean => ((l ?? []) as Item[]).some((i) => i.e === e && i.q > 0);
  return !!p && (s.units.some((u) => u.side === side && has(u.items)) || ((p.x.owned ?? []) as string[]).includes(e) || p.coins.some((c) => has(c.items)) || s.objs.some((o) => !o.gone && (o.held >= 0 ? s.units[o.held].side : o.owner) === side && (has(o.x?.items) || has(o.x?.item ? [o.x.item] : []))));
};
/**
 * One Treasure roll for one party, with both rules about Legendary Artifacts (3475 and 3476). A result that breaks either one is rolled
 * again once, as a whole. If the second result breaks one too, a copy of what the party controls becomes half its price, and an artifact
 * beyond the first of this adventure becomes a roll on the Tier 4 Special table of its kind. The coins of the result count either way.
 */
export function treasureRoll(g: G, side: number, tier: number, mode: Mode, again = false): Haul {
  const s = g.s, p = s.parties[side as 0], dice = d100(g, mode, `Treasure, Tier ${tier}`), r = mode === 'adv' ? Math.max(...dice) : Math.min(...dice), full = Number(p?.x.artifact ?? 0) > 0;
  const row = T.treasure.find((x) => x.tier === tier && r >= x.roll[0] && r <= x.roll[1])!;
  const out: Haul = { coins: row.coins, items: [] }, said = { r, dice, mode, tier, result: row.result, side }, after: Record<string, unknown>[] = [];
  const retry = (why: 'limit' | 'owned', e?: string): Haul => { g.emit('note', { k: 'treasureAgain', why, ...said, ...(e ? { e } : {}), ent: 'rule.7-6-2' }); return treasureRoll(g, side, tier, mode, true); };
  for (const x of row.gains as { table?: string; item?: Finished }[]) {
    const t = x.table ? T.tables.get(x.table)! : null;
    // A table of artifacts alone can give nothing more to a party that has had one, so nobody rolls on it.
    const none = full && !!t?.instead && (t.entries as Entry[]).every((y) => y.item && isLegend(y.item.e));
    let it: Item | null = none ? null : t ? rollTable(g, t.id) : { ...x.item!, q: 1 };
    if (full && (!it || isLegend(it.e))) { if (!again) return retry('limit', it?.e); it = rollTable(g, t!.instead); after.push({ k: 'treasureInstead', name: T.tables.get(t!.instead)!.name }); }
    if (isLegend(it!.e)) {
      if (owns(s, side, it!.e)) { if (!again) return retry('owned', it!.e); const half = Math.floor(priceOf(it!) / 2); out.coins += half; after.push({ k: 'treasureHalf', e: it!.e, n: half }); continue; }
      if (p) p.x.artifact = 1;
    }
    put(out, it!);
  }
  g.emit('note', { k: 'treasure', ...said, coins: out.coins, items: out.items, ent: 'rule.7-6-1' });
  for (const x of after) g.emit('note', { ...x, side, ent: 'rule.7-6-2' });
  return out;
}
const put = (h: Haul, it: Item): void => { const y = h.items.find((z) => itemId(z) === itemId(it)); if (y) y.q += it.q; else h.items.push({ ...it }); };
/** 3483 and 14685: a find that its rule banks at once goes straight into the party's account. No Hero carries it, and the party keeps it whatever the result. */
function bank(g: G, side: number, h: Haul, why: string, ent?: string): void {
  const p = g.s.parties[side as 0];
  if (!p || (!h.coins && !h.items.length)) return;
  const c = { n: h.coins, why, kind: 'loot', ...(ent ? { ent } : {}), ...(h.items.length ? { items: h.items, worth: h.items.reduce((n, it) => n + priceOf(it) * it.q, 0) } : {}) };
  p.coins.push({ ...c, banked: true });
  g.emit('coins', { worth: 0, ...c, side, banked: true });
}
defOps({
  /**
   * Treasure rolls that a combatant's party makes. v: { u, n, mode, tier?, table? (rolls on this one instead), why?, ent, coins? and items? (what else the marker holds, 3459), carried?,
   * banked? (only if the rule says that the rewards are banked immediately, 3483) }. Result: the find.
   */
  treasure(g, f) {
    const s = g.s, v = f.v, u = s.units[v.u], tier = v.tier ?? tierOf(s.apl), parts: Part[] = [];
    sum(s, 'treasureAdv', u.id, {}, parts);
    // 2.4: any number of one kind counts once, and one of each cancels.
    const adv = v.mode === 'adv' || parts.some((x) => x.n > 0), dis = v.mode === 'dis' || parts.some((x) => x.n < 0), mode: Mode = adv === dis ? 'normal' : adv ? 'adv' : 'dis';
    const all: Haul = { coins: Number(v.coins ?? 0), items: ((v.items ?? []) as Item[]).map((x) => ({ ...x })) };
    for (let i = 0; v.table && i < v.n; i++) { const it = rollTable(g, tableAt(v.table, tier)); put(all, it); g.emit('note', { k: 'text', text: `${T.tables.get(tableAt(v.table, tier))!.name}: ${C.name(it.e)}.`, side: u.side, ent: v.ent }); }
    for (let i = 0; !v.table && i < v.n; i++) { const h = treasureRoll(g, u.side, tier, mode); all.coins += h.coins; for (const it of h.items) put(all, it); }
    g.pop(all);
    if (all.coins || all.items.length) { const l = all.items.map((it) => it.e); g.fire('treasure', { u: u.id, e: { n: all.coins, names: { items: l, potions: l.filter((e) => e.startsWith('pot.')) } } }); }
    if (v.banked) bank(g, u.side, all, v.why ?? 'Treasure', v.ent); else LOOT.take(g, u, all, v.why ?? 'Treasure', v.ent, v.carried);
  },
});

/* ---------------------------------------------------------------- the market */

export type Rarity = 'common' | 'rare' | 'very rare' | 'legendary';
/** What a shop says about one finished item. */
export interface Ware {
  /** Printed price, or null when the book lists none for exactly this item. */
  price: number | null;
  /** Item Tier, 1 to 5. 0: mundane equipment and gear, which have none, and enhanced items that no table lists. */
  tier: number;
  rarity: Rarity;
  /** Bought at the Grand Hall at once, reserved by a commission first, or neither. */
  how: 'market' | 'commission' | null;
  /** What it costs that way: a Very Rare commission costs a quarter more (15483). Null when it is not for sale. */
  cost: number | null;
  /** Why it is not for sale, in words for the player. */
  no?: string;
}
/** Printed Tier of a consumable or a special item. For an enhanced item, the lowest Tier of the Enhanced tables that list it. */
export const itemTier = (it: Finished): number => T.tiers.get(itemId(it)) ?? T.tiers.get(it.e) ?? 0;
/** 7.5: Tier 3, 4, and 5 consumables and special items, and Enchanted +3, +4, and +5. No other quality has a rarity, whichever table lists the item. */
export const rarityOf = (it: Finished): Rarity => { const n = Math.max(T.tiers.get(it.e) ?? 0, plusOf(it)); return n > 4 ? 'legendary' : n > 3 ? 'very rare' : n > 2 ? 'rare' : 'common'; };
/**
 * Price, Tier, rarity, and how a party with this APL can get it (7.5, 3810, and the Grand Hall, 15591 to 15592). An enhanced item goes by the lowest Enhanced
 * table that lists it: Tier 1 and 2 at the market, "every other enhanced item" by commission, and from Tier 4 on as a Tier 4 item.
 */
export function ware(it: Finished, apl: number): Ware {
  const price = listPrice(it), rarity = rarityOf(it), w: Ware = { price, tier: itemTier(it), rarity, how: null, cost: null };
  if (it.e.startsWith('trinket.')) return { ...w, no: 'Human Trinkets can be sold, but nobody sells them.' };
  if (price === null || it.e === 'wpn.unarmed-combat') return { ...w, no: 'The book lists no price for this item, so it cannot be bought or commissioned.' };
  if (isLegend(it.e)) return { ...w, no: 'A Legendary Artifact cannot be bought or commissioned.' };
  if (rarity === 'legendary') return { ...w, no: 'Legendary items cannot be bought or commissioned.' };
  const enhanced = !!it.qual?.length || !!it.plus;
  if (enhanced && w.tier > 4) return { ...w, no: 'A Tier 5 item cannot be bought or commissioned.' };
  if (rarity === 'very rare' || (enhanced && w.tier === 4)) return apl < 7 ? { ...w, no: rarity === 'very rare' ? 'A Very Rare item can be commissioned only by a party with APL 7 or higher.' : 'An item from a Tier 4 Enhanced table can be commissioned only by a party with APL 7 or higher.' } : { ...w, how: 'commission', cost: price + Math.floor(price / 4) };
  if (enhanced) return w.tier < 3 ? { ...w, how: 'market', cost: price } : { ...w, how: 'commission', cost: price };
  return { ...w, how: rarity === 'rare' || it.e.startsWith('itm.') ? 'commission' : 'market', cost: price };
}
/** Every finished item with a printed price, once each, as a shop sees it at this APL. */
export function wares(apl: number): (Ware & { item: Finished })[] {
  const all = new Map<string, Finished>([...T.cost.keys()].map((e) => [itemId({ e }), { e }]));
  for (const t of T.tables.values()) for (const x of t.entries as Entry[]) if (x.item?.qual) all.set(itemId(x.item), x.item);
  return [...all.values()].map((item) => ({ item, ...ware(item, apl) }));
}
