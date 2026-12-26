// Free orders: what a player may do between two answers without TAP. They leave the open question as it is.
import { copyData } from '../engine/clone.ts';
import type { Side, Slot } from '../engine/types.ts';
import { dismiss } from '../setup/advance.ts';
import { dress, equipNo, gear, handsNo, type Hands } from '../setup/create.ts';
import { DB, Illegal, K, lotOf, ORDERS, part, pile } from './core.ts';
import type { Gear, Order, Party } from './types.ts';

const HANDS = ['main', 'off', 'both'] as const;
const shelf = (k: K, side: Side, at: string): Gear[] => (at === 'storage' ? k.party(side).storage : k.member(side, at).hero.items as Gear[]);
const inOne = (l: Gear[]): Gear[] => { const out: Gear[] = []; for (const x of l) pile(out, x); return out; };

/** { order: 'gear', op: 'move', from, i, q?, to } between 'storage' and the ids of Heroes, { op: 'wear', hero, i, slot }, { op: 'stow', hero, i }, or { op: 'dress', hero } (the builder's choice). */
function gearDo(k: K, side: Side, o: Order): void {
  const bad = (t: string): never => { throw new Illegal(t); };
  if (o.op === 'move') {
    const from = shelf(k, side, String(o.from)), to = shelf(k, side, String(o.to)), i = Number(o.i), q = Number(o.q ?? 1), x = from[i];
    if (!x || !Number.isInteger(q) || q < 1 || q > x.q) bad('There is no such item.');
    if (from === to) bad('It is there already.');
    if (x.issue) bad('Personal issue stays with the recruit until they complete an adventure.');
    const { slot: _, ...y } = part(from, i, q);
    return pile(to, y);
  }
  const h = k.member(side, String(o.hero)).hero, l = h.items as Gear[];
  if (o.op === 'dress') { h.items = dress(DB, h).items; return; }
  const i = Number(o.i), x = l[i];
  if (!x) bad('There is no such item.');
  if (o.op === 'stow') { delete x.slot; h.items = inOne(l); return; }
  if (o.op !== 'wear') bad('Nobody knows that order.');
  const no = equipNo(DB, h, x), slot = o.slot as Slot, fits = slotOf(x);
  if (no) bad(no);
  const hand = (HANDS as readonly string[]).includes(slot);
  if (hand ? fits !== 'hands' : fits === 'ring' ? slot !== 'ring1' && slot !== 'ring2' : fits !== slot) bad('It does not go there.');
  let y = x;
  // A set of Throwing Knives is held as a set (3688).
  const m = hand ? lotOf(x.e) : 1;
  if (x.q > m) { y = { ...x, q: m }; delete y.slot; x.q -= m; l.push(y); }
  for (const z of l) if (z !== y && z.slot && (z.slot === slot || (hand && (slot === 'both' ? (HANDS as readonly string[]).includes(z.slot) : z.slot === 'both')))) delete z.slot;
  y.slot = slot;
  const held: Hands = {};
  for (const s of HANDS) { const n = l.findIndex((z) => z.slot === s); if (n >= 0) held[s] = n; }
  const why = hand ? handsNo(DB, h, held) : null;
  if (why) bad(why);
  // 3389: named permanent items.
  if (l.filter((z) => z.slot && z.e.startsWith('itm.')).length > 5) bad('A Hero can have 5 permanent special items equipped.');
  h.items = inOne(l);
}
const slotOf = (x: Gear): string | null => gear(DB).slotOf(x);
/** Why it fails, tried on a copy. */
const tried = (f: (k: K, side: Side, o: Order) => void) => (k: K, side: Side, o: Order): string | null => { try { f(new K(copyData(k.c)), side, o); return null; } catch (e) { return (e as Error).message; } };

/** 15179: one Hero in a Town Phase, with everything that follows from it. */
function retire(k: K, side: Side, o: Order): void {
  const p = k.party(side), m = k.member(side, String(o.hero)), h = m.hero, t = p.town!;
  if (t.used.retire) throw new Illegal('One Hero has retired in this Town Phase already.');
  t.used.retire = 1;
  const pay = DB.campaignTables.retirement.find((x) => x.level === h.lvl)!.coins;
  for (const { slot: _, ...it } of h.items as Gear[]) if (it.issue) k.gone(side, it, `Leaves with ${h.name}`, 'rule.11-1-6', h.id); else pile(p.storage, it);
  h.items = [];
  p.heroes = p.heroes.filter((x) => x !== m);
  p.active = p.active.filter((x) => x !== h.id);
  // Goods and boons are the Hero's own only as far as their rule says so: a thing that can be sold stays with the party.
  for (const g of p.goods) if (g.hero === h.id) delete g.hero;
  p.boons = p.boons.filter((b) => b.hero !== h.id);
  p.next = p.next.filter((n) => n.hero !== h.id);
  p.mods = p.mods.filter((x) => x.hero !== h.id);
  p.retired.push({ hero: h, adv: k.c.n, coins: pay });
  k.log(side, { k: 'retire', hero: h.id, name: h.name, why: `Retires at Level ${h.lvl}`, ent: 'rule.11-1-5.retire', pub: 1 });
  k.coins(side, pay, `${h.name}: Retirement Payout`, 'rule.11-1-5.retirement-payout');
  if (h.lvl >= 10) { p.vets.push({ id: h.id, name: h.name, cls: h.cls, made: k.c.n }); k.log(side, { k: 'mark', hero: h.id, name: h.name, why: 'Becomes a Legendary Veteran', ent: 'rule.11-4', pub: 1 }); }
}
function sell(k: K, side: Side, o: Order): void {
  const p = k.party(side), x = p.goods.find((g) => g.id === o.id), two = x && o.pair ? p.goods.find((g) => g !== x && g.ent === x.ent) : undefined;
  if (!x) throw new Illegal('There is nothing like that to sell.');
  if (o.pair && (!two || !x.pair)) throw new Illegal(`It takes two of them: ${x.name}.`);
  if (!o.pair && !x.n) throw new Illegal(`Nobody buys one ${x.name}.`);
  p.goods = p.goods.filter((g) => g !== x && g !== two);
  k.log(side, { k: 'item', n: two ? -2 : -1, name: x.name, why: 'Sold', ent: x.ent });
  // 11792: at the APL of the adventure in which the second one was found, which is the later of the two.
  const last = two && Number(two.id.slice(1)) > Number(x.id.slice(1)) ? two : x;
  // Each is still worth what it is worth alone: the sum for the pair is an additional one.
  k.coins(side, two ? x.n + two.n + last.pair! : x.n, `${x.name} sold`, x.ent);
}
Object.assign(ORDERS, {
  gear: { no: tried(gearDo), run: gearDo },
  retire: { no: tried(retire), run: retire },
  sell: { no: tried(sell), run: sell },
  /** 15540: no TAP, and nothing back. */
  dismiss: { no: (k, side, o) => (k.party(side).hirelings.some((x) => x.id === o.id) ? null : 'There is no such Hireling.'), run: (k, side, o) => { const p: Party = k.party(side), x = p.hirelings.find((y) => y.id === o.id)!; p.hirelings = dismiss(p.hirelings, x.id); k.log(side, { k: 'hire', n: -1, name: x.name, e: x.entry, why: 'Dismissed', ent: 'rule.11-2-5' }); } },
} satisfies typeof ORDERS);
