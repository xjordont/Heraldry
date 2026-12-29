// Phase 4 (11.2.4): the Town Phase. An action is one entry of ACTIONS and one handler, and its price goes through `toll`.
import { copyData } from '../engine/clone.ts';
import { cellsOf, distHalf } from '../engine/geom.ts';
import type { State, Side, Unit } from '../engine/types.ts';
import { awaited } from '../scenarios/arrivals.ts';
import { gainAsks, gainLevel, MAX_LEVEL, trainingCost, trainLimit, type Answers } from '../setup/advance.ts';
import { generalNo, itemName, powerOptions, SAVANT, talentNo, talentPicks } from '../setup/create.ts';
import { itemId, listPrice, priceOf, setTables } from '../scenarios/data.ts';
import { spoils } from '../scenarios/spoils.ts';
import { ware, wares } from '../scenarios/treasure.ts';
import { boardOf } from './battle.ts';
import { DB, defOps, Illegal, K, lotOf, NotBuilt, part, pile, ROSTER_MAX, WAIT, type Handler } from './core.ts';
import { hireOption } from './crew.ts';
import './orders.ts';
import { cut, isMundane, later } from './outcomes.ts';
import { best, perks, PERKS, type Reduced } from './perks.ts';
import { bring } from './rules.ts';
import type { Campaign, Frame, Gear, Member, Option } from './types.ts';

const TAP = 4;
export interface Action {
  /** Why it cannot be done now, besides the price, or null. */
  no: (k: K, side: Side) => string | null;
  /** f.v.side is the party. Choose first (questions with `back: 1`), then `toll`, and then do it. */
  run: Handler;
}
/** One piece of gear that the party owns: 'storage:3' or 'h1:0', and with ':2' a second one of the same pile. */
interface Piece { id: string; at: string; i: number; it: Gear }
const shelf = (k: K, side: Side, at: string): Gear[] => (at === 'storage' ? k.party(side).storage : k.member(side, at).hero.items as Gear[]);
function pieces(k: K, side: Side, ok: (it: Gear) => boolean = () => true, copies = 1): Piece[] {
  return ['storage', ...k.party(side).heroes.map((m) => m.hero.id)].flatMap((at) => shelf(k, side, at).flatMap((it, i) => (it.q > 0 && ok(it) ? Array.from({ length: Math.min(copies, Math.ceil(it.q / lotOf(it.e))) }, (_, n) => { const m = lotOf(it.e); return { id: `${at}:${i}${n ? `:${n + 1}` : ''}`, at, i, it: m > 1 ? { ...it, q: Math.min(m, it.q - n * m) } : it }; }) : [])));
}
const where = (k: K, side: Side, x: Piece): string => `${itemName(DB, x.it)} (${x.at === 'storage' ? 'Storage' : k.member(side, x.at).hero.name})`;
let set: object | null = null;
const shops = new Map<number, ReturnType<typeof wares>>();
/** The price lists of the book, once for each set of data. */
export const tables = (): void => { if (set === DB.raw) return; setTables(DB.raw as never); set = DB.raw; shops.clear(); };
/** `wares` for this APL. Nobody may change what is in it. */
export function stock(apl: number): ReturnType<typeof wares> { tables(); let l = shops.get(apl); if (!l) shops.set(apl, (l = wares(apl))); return l; }
/** 7.2: base value. Where a rule granted the quality, it is the value from before (15517). */
const valueOf = (it: Gear): number => it.worth ?? priceOf(it);
/** 3401: a sale is rounded down. What is priced by the set is sold by the set, and fewer of them bring their share of its value. */
const saleOf = (it: Gear, pct: number): number => { const m = lotOf(it.e); return Math.floor((valueOf(it) * pct * Math.min(m, it.q)) / (100 * m)); };
/** What these things would bring at the normal rate, as far as they may be sold. */
export const raisable = (l: readonly Gear[]): number => { tables(); return l.reduce((n, it) => { const m = lotOf(it.e); return n + (it.q > 0 && !saleNo(it) ? Math.floor(it.q / m) * saleOf({ ...it, q: m }, 50) + (it.q % m ? saleOf({ ...it, q: it.q % m }, 50) : 0) : 0); }, 0); };
const saleNo = (it: Gear): string | null => (it.noSale ? `The ${itemName(DB, it)} cannot be sold.` : it.issue ? 'Personal issue cannot be sold before the recruit has completed an adventure.' : null);
/** Sells pieces, the last of a list first, so that the others keep their places. */
function sellAll(k: K, side: Side, l: Piece[], pct: number, ent: string): void {
  for (const x of [...l].sort((a, b) => b.i - a.i)) {
    const it = part(shelf(k, side, x.at), x.i, Math.min(lotOf(x.it.e), x.it.q)), n = saleOf(it, pct);
    k.gone(side, it, 'Sold', ent, x.at === 'storage' ? undefined : x.at);
    k.coins(side, n, `${itemName(DB, it)}: sold at ${pct}%`, ent);
  }
}
/** A pending commission (15483): what was reserved, in which Town Phase, and for how much. */
interface Order { item: Gear; made: number; price: number; cost: number }
const order = (k: K, side: Side): Order | undefined => k.party(side).x.commission as unknown as Order | undefined;
interface Contract { made: number; tap: number; term?: string }
const contract = (k: K, side: Side): Contract | undefined => k.party(side).x.contract as unknown as Contract | undefined;
/** 15498: Research Power and Transcribe Lore share one use for each Hero. */
const studied = (k: K, side: Side, m: Member): string | null => (k.party(side).town!.used[`spire:${m.hero.id}`] ? `${m.hero.name} has studied at the Arcane Spire in this Town Phase already.` : null);
const tierOf = (id: string): number => DB.powers.find(id)?.tier ?? 0;
/** Powers of Tier 1 to 3 that this Hero could learn now (15498, 5382): of their own tradition, and of no higher Tier than they can use. */
const lessons = (m: Member, top = 3): Option[] => powerOptions(DB, m.hero.cls, m.hero.lvl, m.hero.powers).filter((o) => !o.no && tierOf(o.id) <= top).map((o) => ({ id: o.id, label: o.name, ent: o.id }));
const known = (m: Member): string[] => m.hero.powers.filter((p) => tierOf(p) >= 1 && tierOf(p) <= 3 && DB.powers.get(p).trad === DB.classes.get(m.hero.cls).powers?.trad);
/** Scrolls of the Tier 1 and 2 Arcane Spells and Divine Prayers that this Hero knows. */
const scribable = (m: Member) => DB.scrolls.all.filter((s) => s.tier <= 2 && !!s.cost && (s.power ?? []).some((p) => m.hero.powers.includes(p) && tierOf(p) >= 1 && tierOf(p) <= 2 && /^(arcane|divine)$/.test(DB.powers.get(p).trad)));
const whoOf = (k: K, side: Side, l: readonly Member[], no: (m: Member) => string | null, note?: (m: Member) => string): Option[] => k.heroes(l, no).map((o, i) => ({ ...o, ...(note ? { note: note(l[i]) } : {}) }));
const nobody = (k: K, side: Side, no: (m: Member) => string | null, else_: string): string | null => (k.party(side).heroes.some((m) => !no(m)) ? null : else_);

/* ----------------------------------------------------------------- talents */

const isGeneral = (id: string): boolean => !DB.talents.get(id).cls;
/** What may take the place of this Talent (15511): the same tier of the class, or the same list of General Talents. */
function swaps(h: Member['hero'], out: string): Option[] {
  const t = DB.talents.get(out), has = h.talents.filter((x) => x !== out);
  return DB.talents.all.filter((x) => x.id !== out && (t.cls ? x.cls === t.cls && x.tier === t.tier && !talentNo(DB, h.cls, x.id, x.tier!, has) : !x.cls && x.list === t.list && !generalNo(DB, h.cls, x.id, has))).map((x) => ({ id: x.id, label: x.name, ent: x.id }));
}
const swapNo = (h: Member['hero'], out: string): string | null => {
  const by = h.talents.find((x) => (DB.talents.find(x)?.requires ?? []).includes(out));
  return by ? `${DB.talents.get(by).name} requires it.` : swaps(h, out).length ? null : 'Nothing else is left on that list.';
};
const chosen = (h: Member['hero'], done: readonly string[] = []): string[] => h.talents.filter((t) => DB.talents.has(t) && (isGeneral(t) || DB.talents.get(t).cls === h.cls) && !done.includes(t));
const MASTER = 'masterwork', fineOf = (it: Gear): string => `qual.${it.e.startsWith('wpn.') ? 'w' : 'a'}.${MASTER}`;
/** Coins for a Masterwork Upgrade (15517), or null where the book lists no such item. */
const upgrade = (it: Gear): number | null => { if (!isMundane(it) || !/^(wpn|arm|shd)\./.test(it.e)) return null; const n = listPrice({ e: it.e, qual: [fineOf(it)] }); return n === null ? null : Math.max(1, n - priceOf(it)); };

/** By the id of the town entry. An action without an entry here is on the list, and says that it is not built. */
export const ACTIONS: Record<string, Action> = {
  'town.recruit-hero': {
    no: (k, side) => { const p = k.party(side); return p.heroes.length >= ROSTER_MAX ? `The Roster holds ${ROSTER_MAX} Heroes, and it is full.` : p.town!.used['town.recruit-hero'] ? 'One recruit has joined in this Town Phase already.' : null; },
    run(k, f) {
      if (!toll(k, f, 'town.recruit-hero', DB.town.get('town.recruit-hero').cost!.coins!)) return WAIT;
      if (!k.call(f, 'who', 'create', { recruit: 1 })) return WAIT;
    },
  },
  'town.chirurgeons-care': {
    no: (k, side) => (k.party(side).heroes.some((m) => m.hero.wounds) ? null : 'Nobody has a Wound.'),
    run(k, f) {
      const side = f.v.side as Side, p = k.party(side), n = DB.town.get('town.chirurgeons-care').cost!.coins!;
      const a = k.one(f, 'who', { side, at: 'town.hero', title: "Chirurgeon's Care: whose Wound?", ent: 'town.chirurgeons-care', back: 1, options: p.heroes.map((m) => { const h = m.hero, no = h.wounds ? cannot(k, side, 'town.chirurgeons-care', n * h.lvl, h.id) : `${h.name} has no Wound.`; return { id: h.id, label: h.name, note: fee(k, side, 'town.chirurgeons-care', n * h.lvl, h.id), ...(no ? { no } : {}) }; }) });
      if (!a) return WAIT;
      const h = k.member(side, a).hero;
      if (!toll(k, f, 'town.chirurgeons-care', n * h.lvl, a)) return WAIT;
      h.wounds--;
      k.log(side, { k: 'wound', n: -1, hero: a, name: h.name, why: "Chirurgeon's Care", ent: 'town.chirurgeons-care' });
    },
  },
  /** One trade after another, at 0 TAP, until the party leaves the hall. */
  'town.buy-and-sell-goods': {
    no: () => null,
    run(k, f) {
      const side = f.v.side as Side, act = 'town.buy-and-sell-goods', p = k.party(side), t = p.town!;
      tables();
      for (;;) {
        // 2554 and 15482: one benefit for the whole Roster, for one sale or for one purchase.
        const merchant = p.heroes.some((m) => m.hero.bg === 'bg.merchant') && !t.used.merchant, less = (list: number): Reduced[] => (merchant ? [{ label: 'The Merchant, at 90%', coins: cut(list, 90), use: 'merchant' }] : []);
        const o = order(k, side), due = o && o.made < k.c.n && !t.used.commission ? o : undefined, l = stock(t.apl).filter((w) => w.how === 'market'), mine = pieces(k, side);
        // The quarter that a Very Rare commission costs on top is a purchase modifier already, and the Merchant's does not stack with one.
        const extra = due && due.cost === due.price ? less(due.price) : [];
        const a = k.one(f, 'what', { side, at: 'town.shop', title: 'The Grand Hall: buy or sell.', ent: act, back: 1, options: [
          { id: 'none', label: 'Leave the Grand Hall' },
          ...(due ? [((no): Option => ({ id: 'commission', label: `Collect the ${itemName(DB, due.item)}`, ent: due.item.e, note: `${due.cost}c`, ...(no ? { no } : {}) }))(cannot(k, side, act, due.cost, undefined, extra))] : []),
          ...mine.map((x): Option => { const no = saleNo(x.it); return { id: `sell:${x.id}`, label: `Sell: ${where(k, side, x)}`, ent: x.it.e, note: `${saleOf(x.it, 50)}c`, ...(no ? { no } : {}) }; }),
          ...l.map((w): Option => { const no = cannot(k, side, act, w.cost!, undefined, less(w.cost!)); return { id: `buy:${itemId(w.item)}`, label: `Buy: ${itemName(DB, w.item)}`, ent: w.item.e, note: `${w.cost}c`, ...(no ? { no } : {}) }; }),
        ] });
        if (!a) return WAIT;
        if (a === 'none') return;
        if (a.startsWith('sell:')) {
          const x = mine.find((y) => `sell:${y.id}` === a)!, at = (id: string, label: string, pct: number): Option & { pct: number } => ({ id, label: `${label}, at ${pct}%: ${saleOf(x.it, pct)}c`, pct });
          const rates = [at('half', 'The normal rate', 50), ...(merchant ? [at('merchant', 'The Merchant', 75)] : []), ...p.mods.flatMap((m, i) => (m.k === 'sale' && m.uses !== 0 ? [at(`mod${i}`, k.name(m.ent), m.pct)] : []))];
          const b = rates.length > 1 ? k.one(f, 'rate', { side, at: 'town.rate', title: `Sell the ${itemName(DB, x.it)} at which rate?`, ent: act, back: 1, options: rates.map(({ pct: _, ...y }) => y) }) : 'half';
          if (!b) return WAIT;
          if (b === 'merchant') t.used.merchant = 1;
          if (b.startsWith('mod')) { const m = p.mods[Number(b.slice(3))]; if (m.uses !== undefined) m.uses--; }
          sellAll(k, side, [x], rates.find((y) => y.id === b)!.pct, act);
          t.used[act] = (t.used[act] ?? 0) + 1;
        } else {
          const w = l.find((y) => `buy:${itemId(y.item)}` === a), it = a === 'commission' ? due!.item : { ...w!.item, q: lotOf(w!.item.e) }, n = a === 'commission' ? due!.cost : w!.cost!;
          if (!toll(k, f, act, n, undefined, a === 'commission' ? extra : less(n))) return WAIT;
          if (a === 'commission') { t.used.commission = 1; delete p.x.commission; }
          // 15664: what the Vault Reserve has paid for, in whole or in part, is never sold.
          k.give(side, { ...it, ...(f.v.vault ? { noSale: 1 as const } : {}) }, a === 'commission' ? 'A commission collected' : 'Bought at the Grand Hall', act);
        }
        f.v = { side, id: f.v.id };
      }
    },
  },
  'town.commission-rare-item': {
    no: (k, side) => { const o = order(k, side); return o ? `A commission is pending already: the ${itemName(DB, o.item)}.` : null; },
    run(k, f) {
      const side = f.v.side as Side, act = 'town.commission-rare-item', p = k.party(side);
      tables();
      const l = stock(p.town!.apl).filter((w) => w.how === 'commission' || ((w.rarity === 'very rare' || (w.tier === 4 && !!w.no)) && w.price !== null && !w.item.e.startsWith('trinket.')));
      const a = k.one(f, 'what', { side, at: 'town.commission', title: 'Reserve which item for the next Town Phase?', ent: act, back: 1, options: l.map((w): Option => ({ id: itemId(w.item), label: itemName(DB, w.item), ent: w.item.e, note: `${w.cost ?? w.price}c`, ...(w.how ? {} : { no: w.no! }) })) });
      if (!a) return WAIT;
      const it = l.find((w) => itemId(w.item) === a)!.item, w = ware(it, p.town!.apl);
      if (!toll(k, f, act, 0)) return WAIT;
      p.x.commission = { item: { ...it, q: lotOf(it.e) }, made: k.c.n, price: w.price!, cost: w.cost! } as unknown as Campaign['parties'][0]['x'][string];
      k.log(side, { k: 'mark', name: itemName(DB, it), e: it.e, why: `Commissioned for ${w.cost}c`, ent: act });
    },
  },
  'town.appraise-and-fence': {
    no: (k, side) => (pieces(k, side, (it) => !saleNo(it)).length ? null : 'The party has nothing that it may sell.'),
    run(k, f) {
      const side = f.v.side as Side, act = 'town.appraise-and-fence';
      tables();
      const l = pieces(k, side, undefined, 2);
      const a = k.ask(f, 'what', { side, at: 'town.fence', title: 'Appraise and Fence: sell up to two items at 70%.', ent: act, back: 1, min: 1, max: 2, options: l.map((x): Option => { const no = saleNo(x.it); return { id: x.id, label: where(k, side, x), ent: x.it.e, note: `${saleOf(x.it, 70)}c`, ...(no ? { no } : {}) }; }) });
      if (!a) return WAIT;
      if (!toll(k, f, act, 0)) return WAIT;
      sellAll(k, side, l.filter((x) => a.includes(x.id)), 70, act);
    },
  },
  'town.cleanse-affliction': {
    no: (k, side) => nobody(k, side, (m) => (scars(m).length ? null : 'none'), 'Nobody has a lingering injury.'),
    run(k, f) {
      const side = f.v.side as Side, act = 'town.cleanse-affliction', p = k.party(side), n = DB.town.get(act).cost!.coins!;
      const a = k.one(f, 'what', { side, at: 'town.injury', title: 'Cleanse Affliction: which one?', ent: act, back: 1, options: p.heroes.flatMap((m) => scars(m).map((x): Option => { const no = cannot(k, side, act, n, m.hero.id); return { id: `${m.hero.id}|${x}`, label: `${m.hero.name}: ${k.name(x)}`, ent: x, note: fee(k, side, act, n, m.hero.id), ...(no ? { no } : {}) }; })) });
      if (!a) return WAIT;
      const [id, x] = a.split('|'), m = k.member(side, id), h = m.hero;
      if (!toll(k, f, act, n, id)) return WAIT;
      const i = Number(x.slice(4));
      if (h.injuries.includes(i)) { h.injuries = h.injuries.filter((y) => y !== i); k.log(side, { k: 'injury', n: -i, hero: id, name: h.name, why: `Cleansed: ${k.name(x)}`, ent: act }); }
      else lift(k, side, m, x, act);
    },
  },
  'town.quiet-the-bells': {
    no: (k, side) => nobody(k, side, (m) => (song(m) ? null : 'none'), 'Nobody has Heard the Song.'),
    run(k, f) {
      const side = f.v.side as Side, act = 'town.quiet-the-bells';
      const a = k.one(f, 'who', { side, at: 'town.hero', title: 'Quiet the Bells: for whom?', ent: act, back: 1, options: whoOf(k, side, k.party(side).heroes, (m) => (song(m) ? cannot(k, side, act, 0, m.hero.id) : `${m.hero.name} has not Heard the Song.`)) });
      if (!a) return WAIT;
      if (!toll(k, f, act, 0, a)) return WAIT;
      const m = k.member(side, a);
      lift(k, side, m, song(m)!.r, act);
    },
  },
  'town.resurrection': {
    no: (k, side) => { const p = k.party(side); return !p.dead.length ? 'There is no death record.' : p.dead.every((d) => k.raiseNo(side, d.m.hero.id)) ? k.raiseNo(side, p.dead[0].m.hero.id) : null; },
    run(k, f) {
      const side = f.v.side as Side, act = 'town.resurrection', n = DB.town.get(act).cost!.coins!, l = k.party(side).dead.map((d) => d.m);
      const a = k.one(f, 'who', { side, at: 'town.hero', title: 'Resurrection: who returns to life?', ent: act, back: 1, options: whoOf(k, side, l, (m) => k.raiseNo(side, m.hero.id) ?? cannot(k, side, act, n * m.hero.lvl, m.hero.id), (m) => fee(k, side, act, n * m.hero.lvl, m.hero.id)) });
      if (!a) return WAIT;
      if (!toll(k, f, act, n * l.find((m) => m.hero.id === a)!.hero.lvl, a)) return WAIT;
      k.raise(side, a, act);
    },
  },
  'town.scribe-scroll': {
    no: (k, side) => nobody(k, side, (m) => (scribable(m).length ? null : 'none'), 'Nobody knows a Tier 1 or Tier 2 Arcane Spell or Divine Prayer that there is a scroll of.'),
    run(k, f) {
      const side = f.v.side as Side, act = 'town.scribe-scroll', p = k.party(side), pct = DB.town.get(act).cost!.pct!, price = (s: { cost: number | null }): number => cut(s.cost!, pct);
      const a = k.one(f, 'who', { side, at: 'town.hero', title: 'Scribe Scroll: who writes?', ent: act, back: 1, options: whoOf(k, side, p.heroes, (m) => (scribable(m).length ? null : `${m.hero.name} knows no Power that they could write down.`)) });
      if (!a) return WAIT;
      const l = scribable(k.member(side, a)), b = k.one(f, 'what', { side, at: 'town.scroll', title: 'Which scroll?', ent: act, back: 1, options: l.map((s): Option => { const no = cannot(k, side, act, price(s), a); return { id: s.id, label: s.name, ent: s.id, note: fee(k, side, act, price(s), a), ...(no ? { no } : {}) }; }) });
      if (!b) return WAIT;
      if (!toll(k, f, act, price(DB.scrolls.get(b)), a)) return WAIT;
      k.give(side, { e: b, q: 1, noSale: 1 }, `Scribed by ${k.member(side, a).hero.name}`, act);
    },
  },
  'town.research-power': {
    no: (k, side) => nobody(k, side, (m) => studied(k, side, m) ?? (lessons(m).length ? null : 'none'), 'Nobody can learn a new Power at the Arcane Spire now.'),
    run(k, f) {
      const side = f.v.side as Side, act = 'town.research-power', n = DB.town.get(act).cost!.coins!, price = (id: string): number => n * tierOf(id) * tierOf(id);
      const a = k.one(f, 'who', { side, at: 'town.hero', title: 'Research Power: who learns?', ent: act, back: 1, options: whoOf(k, side, k.party(side).heroes, (m) => studied(k, side, m) ?? (lessons(m).length ? null : `There is no new Power for ${m.hero.name}.`)) });
      if (!a) return WAIT;
      const m = k.member(side, a), b = k.one(f, 'what', { side, at: 'town.power', title: `Which Power does ${m.hero.name} learn?`, ent: act, back: 1, options: lessons(m).map((o) => { const no = cannot(k, side, act, price(o.id), a); return { ...o, note: `Tier ${tierOf(o.id)}, ${fee(k, side, act, price(o.id), a)}`, ...(no ? { no } : {}) }; }) });
      if (!b) return WAIT;
      if (!toll(k, f, act, price(b), a)) return WAIT;
      k.party(side).town!.used[`spire:${a}`] = 1;
      m.hero.powers.push(b);
      k.log(side, { k: 'mark', hero: a, name: m.hero.name, why: `Learns ${k.name(b)}`, ent: act });
    },
  },
  'town.transcribe-lore': {
    no: (k, side) => nobody(k, side, (m) => studied(k, side, m) ?? (known(m).some((x) => lessons(m, tierOf(x)).length) ? null : 'none'), 'Nobody can exchange a Power at the Arcane Spire now.'),
    run(k, f) {
      const side = f.v.side as Side, act = 'town.transcribe-lore', n = DB.town.get(act).cost!.coins!, price = (id: string): number => n * tierOf(id) * tierOf(id);
      const a = k.one(f, 'who', { side, at: 'town.hero', title: 'Transcribe Lore: who exchanges a Power?', ent: act, back: 1, options: whoOf(k, side, k.party(side).heroes, (m) => studied(k, side, m) ?? (known(m).some((x) => lessons(m, tierOf(x)).length) ? null : `${m.hero.name} has no Power to exchange.`)) });
      if (!a) return WAIT;
      const m = k.member(side, a), out = k.one(f, 'out', { side, at: 'town.forget', title: 'Which Power is given up?', ent: act, back: 1, options: known(m).map((x) => ({ id: x, label: k.name(x), ent: x, note: `Tier ${tierOf(x)}`, ...(lessons(m, tierOf(x)).length ? {} : { no: 'There is nothing to take in its place.' }) })) });
      if (!out) return WAIT;
      const b = k.one(f, 'what', { side, at: 'town.power', title: `Which Power takes the place of ${k.name(out)}?`, ent: act, back: 1, options: lessons(m, tierOf(out)).map((o) => { const no = cannot(k, side, act, price(o.id), a); return { ...o, note: `Tier ${tierOf(o.id)}, ${fee(k, side, act, price(o.id), a)}`, ...(no ? { no } : {}) }; }) });
      if (!b) return WAIT;
      if (!toll(k, f, act, price(b), a)) return WAIT;
      k.party(side).town!.used[`spire:${a}`] = 1;
      m.hero.powers = m.hero.powers.map((x) => (x === out ? b : x));
      k.log(side, { k: 'mark', hero: a, name: m.hero.name, why: `Learns ${k.name(b)} in place of ${k.name(out)}`, ent: act });
    },
  },
  /** 6.16: one Level, or several for a Hero below the APL of this Town Phase. Every choice of every Level is made before anything is paid. */
  'town.train': {
    no: (k, side) => nobody(k, side, (m) => (m.hero.lvl < MAX_LEVEL ? null : 'none'), `Everybody is of Level ${MAX_LEVEL}.`),
    run(k, f) {
      const side = f.v.side as Side, act = 'town.train', apl = k.party(side).town!.apl;
      const a = k.one(f, 'who', { side, at: 'town.hero', title: 'Train: who gains a Level?', ent: act, back: 1, options: whoOf(k, side, k.party(side).heroes, (m) => (m.hero.lvl >= MAX_LEVEL ? `${m.hero.name} is of Level ${MAX_LEVEL}, the highest there is.` : cannot(k, side, act, trainingCost(DB, m.hero.lvl, m.hero.lvl + 1), m.hero.id)), (m) => (m.hero.lvl >= MAX_LEVEL ? `Level ${m.hero.lvl}` : fee(k, side, act, trainingCost(DB, m.hero.lvl, m.hero.lvl + 1), m.hero.id))) });
      if (!a) return WAIT;
      const m = k.member(side, a), was = m.hero.lvl, top = trainLimit(m.hero, apl);
      const to = top === was + 1 ? String(top) : k.one(f, 'to', { side, at: 'town.to', title: `Catch-Up Training: up to which Level?`, ent: act, back: 1, options: Array.from({ length: top - was }, (_, i): Option => { const x = was + 1 + i, n = trainingCost(DB, was, x), no = cannot(k, side, act, n, a); return { id: String(x), label: `Level ${x}`, note: `${n}c`, ...(no ? { no } : {}) }; }) });
      if (!to) return WAIT;
      let h = m.hero;
      while (h.lvl < Number(to)) {
        const l: Answers = {};
        for (;;) {
          const q = gainAsks(DB, h, l).find((x) => !(x.id in l)), min = q?.min ?? q?.need;
          if (!q) break;
          if (min === 0 && q.options.every((o) => o.no)) { l[q.id] = []; continue; }
          const b = k.ask(f, `${h.lvl + 1}:${q.id}`, { side, at: 'town.level', title: `${h.name}, Level ${h.lvl + 1}: ${q.title}`, ent: q.ent, back: 1, min, max: q.need, options: q.options.map((o) => ({ id: o.id, label: o.name, ...(o.no ? { no: o.no } : {}) })) });
          if (!b) return WAIT;
          l[q.id] = b;
        }
        h = gainLevel(DB, h, l);
      }
      if (!toll(k, f, act, trainingCost(DB, was, h.lvl), a)) return WAIT;
      m.hero = h;
      for (let n = was + 1; n <= h.lvl; n++) k.log(side, { k: 'level', n: 1, hero: a, name: h.name, why: `Reaches Level ${n}`, ent: act });
    },
  },
  /** 15511, and 15777 for several at once. Each exchange is legal by itself, in the order in which they are named. */
  'town.retrain': {
    no: (k, side) => nobody(k, side, (m) => (chosen(m.hero).some((t) => !swapNo(m.hero, t)) ? null : 'none'), 'Nobody has a Talent that could be exchanged.'),
    run(k, f) {
      const side = f.v.side as Side, act = 'town.retrain', n = DB.town.get(act).cost!.coins!, many = best(k, side, 'retrain', 1), ask = (key: string, at: string, title: string, options: Option[], need = 1): string[] | null => k.ask(f, key, { side, at, title, ent: act, back: 1, options, min: need, max: need });
      const a = k.one(f, 'who', { side, at: 'town.hero', title: 'Retrain: who?', ent: act, back: 1, options: whoOf(k, side, k.party(side).heroes, (m) => (chosen(m.hero).some((t) => !swapNo(m.hero, t)) ? cannot(k, side, act, n * m.hero.lvl, m.hero.id) : `${m.hero.name} has no Talent to exchange.`), (m) => fee(k, side, act, n * m.hero.lvl, m.hero.id)) });
      if (!a) return WAIT;
      const m = k.member(side, a), h = copyData(m.hero), done: string[] = [], said: string[] = [];
      for (let i = 0; i < many; i++) {
        const left = chosen(h, done);
        if (i && !left.some((t) => !swapNo(h, t))) break;
        const out = ask(`out${i}`, 'town.untrain', i ? 'Exchange another Talent?' : 'Which Talent is given up?', [...(i ? [{ id: 'none', label: 'That is all' }] : []), ...left.map((t): Option => { const no = swapNo(h, t); return { id: t, label: k.name(t), ent: t, ...(no ? { no } : {}) }; })])?.[0];
        if (!out) return WAIT;
        if (out === 'none') break;
        const x = ask(`in${i}`, 'town.talent', `Which Talent takes the place of ${k.name(out)}?`, swaps(h, out))?.[0];
        if (!x) return WAIT;
        const p = talentPicks(DB, x), pick = p ? ask(`pick${i}`, 'town.pick', p.title, p.options.map((o) => ({ id: o.id, label: o.name }))) : [];
        if (!pick) return WAIT;
        // The two spells that came with Spell Savant go with it, and come with it.
        if (out === SAVANT) { const own = h.powers.filter((y) => tierOf(y) >= 1), lost = ask(`lose${i}`, 'town.forget', 'Which two Arcane Spells go with Spell Savant?', own.map((y) => ({ id: y, label: k.name(y), ent: y })), Math.min(2, own.length)); if (!lost) return WAIT; h.powers = h.powers.filter((y) => !lost.includes(y)); }
        if (x === SAVANT) { const won = ask(`learn${i}`, 'town.power', 'Spell Savant: learn 2 more Arcane Spells', powerOptions(DB, h.cls, h.lvl, h.powers).map((o) => ({ id: o.id, label: o.name, ent: o.id, ...(o.no ? { no: o.no } : {}) })), 2); if (!won) return WAIT; h.powers.push(...won); }
        h.talents = h.talents.map((t) => (t === out ? x : t));
        if (h.picks) delete h.picks[out];
        if (pick.length) (h.picks ??= {})[x] = pick[0];
        done.push(x);
        said.push(`${k.name(x)} in place of ${k.name(out)}`);
      }
      if (!toll(k, f, act, n * h.lvl, a)) return WAIT;
      m.hero = h;
      for (const why of said) k.log(side, { k: 'mark', hero: a, name: h.name, why, ent: act });
    },
  },
  'town.masterwork-upgrade': {
    no: (k, side) => { tables(); return pieces(k, side, (it) => upgrade(it) !== null).length ? null : 'The party has no mundane weapon, Chest armour, or shield that has a listed Masterwork value.'; },
    run(k, f) {
      const side = f.v.side as Side, act = 'town.masterwork-upgrade';
      tables();
      const l = pieces(k, side, (it) => upgrade(it) !== null, 2), of = (id: string): Piece => l.find((x) => x.id === id)!, name = (it: Gear): string => itemName(DB, { ...it, qual: [fineOf(it)] });
      const ask = (key: string, title: string, sum: number, left: Piece[], more: Option[]): string | null => k.one(f, key, { side, at: 'town.upgrade', title, ent: act, back: 1, options: [...more, ...left.map((x): Option => { const n = upgrade(x.it)!, no = cannot(k, side, act, sum + n); return { id: x.id, label: where(k, side, x), ent: x.it.e, note: sum ? `${n}c` : fee(k, side, act, n), ...(no ? { no } : {}) }; })] });
      const a = ask('one', 'Masterwork Upgrade: which item?', 0, l, []);
      if (!a) return WAIT;
      const first = upgrade(of(a).it)!, rest = l.filter((x) => x.id !== a), b = rest.length ? ask('two', 'A second item?', first, rest, [{ id: 'none', label: 'Only the one' }]) : 'none';
      if (!b) return WAIT;
      const two = b === 'none' ? [of(a)] : [of(a), of(b)];
      if (!toll(k, f, act, two.reduce((n, x) => n + upgrade(x.it)!, 0))) return WAIT;
      for (const { at, i } of two) {
        const x = shelf(k, side, at)[i], fine = { qual: [fineOf(x)], worth: valueOf(x) };
        k.log(side, { k: 'mark', name: name(x), e: x.e, why: 'Upgraded at the Ironworks', ent: act, ...(at === 'storage' ? {} : { hero: at }) });
        const q = Math.min(lotOf(x.e), x.q);
        if (x.q === q) Object.assign(x, fine);
        else { const { slot: _, ...y } = part(shelf(k, side, at), i, q); pile(shelf(k, side, at), { ...y, ...fine }); }
      }
    },
  },
  'town.accept-contract': {
    no: (k, side) => (contract(k, side) ? 'One side contract is active already.' : null),
    run(k, f) {
      const side = f.v.side as Side, act = 'town.accept-contract';
      if (!toll(k, f, act, 0)) return WAIT;
      k.party(side).x.contract = { made: k.c.n, tap: f.v.tap };
      k.log(side, { k: 'mark', name: k.name(act), why: 'A side contract for the next adventure', ent: act });
    },
  },
  'town.map-room': {
    no: (k, side) => (k.party(side).next.some((n) => n.ent === 'town.map-room') ? 'The approaches of the next battlefield have been studied already.' : null),
    run(k, f) {
      const side = f.v.side as Side, ent = 'town.map-room';
      if (!toll(k, f, ent, 0)) return WAIT;
      later(k, side, { ent, from: 'town', x: k.rival ? { k: 'rolloff', to: 'us' } : { k: 'scenario' } });
    },
  },
};
const placeOf = (act: string): string => DB.town.find(act)?.at ?? '';
const tapOf = (act: string): number => DB.town.find(act)?.tap ?? 1;
interface Cut extends Reduced { id: string }
/** The ways to pay less for this action (15151): one reduction for one price. `more`: those of the action itself. */
function cuts(k: K, side: Side, act: string, coins: number, hero?: string, more: Reduced[] = []): Cut[] {
  const out: Cut[] = more.map((x, i) => ({ ...x, id: `more${i}` }));
  k.party(side).mods.forEach((m, i) => { if (m.k === 'off' && m.uses !== 0 && m.at.some((x) => x === act || x === placeOf(act)) && (!m.hero || m.hero === hero)) out.push({ id: `mod${i}`, label: k.name(m.ent), coins: Math.max(0, coins - m.n) }); });
  for (const { id, x } of perks(k, side)) for (const [i, y] of (x.cuts?.(k, side, act, coins, hero) ?? []).entries()) out.push({ ...y, id: `${id}${i}`, coins: Math.max(0, y.coins) });
  return coins ? out.filter((x) => x.coins < coins) : [];
}
/** Something that makes this action cost 0 TAP. What costs none already does not use it up. */
const free = (k: K, side: Side, act: string, hero?: string): number => (tapOf(act) ? k.party(side).mods.findIndex((m) => m.k === 'free' && m.uses !== 0 && m.at.some((x) => x === act || x === placeOf(act)) && (!m.hero || m.hero === hero)) : -1);
/** 15674 and D-1085 (owner): the Vault Reserve pays the Coin cost of any Town action, a recruit included, but no Training Costs and no Components. */
const vault = (k: K, side: Side, act: string): number => (act.startsWith('comp.') || act === 'town.train' ? 0 : k.party(side).town!.reserve);
/** The Coins that a reduction with a limited use has to save before it is worth taking without a question. */
export const WORTH = 3;
/** What the action costs this party now, with the best reduction that it has (15151). */
export const least = (k: K, side: Side, act: string, coins: number, hero?: string): number => Math.min(coins, ...cuts(k, side, act, coins, hero).map((x) => x.coins));
/** What it costs this party to bring this Hero back, with whatever takes something off the price. */
export const lifePrice = (c: Campaign, side: Side, h: { id: string; lvl: number }): number => { tables(); return least(new K(c), side, 'town.resurrection', DB.town.get('town.resurrection').cost!.coins! * h.lvl, h.id); };
/** The price as the list shows it. The one that is paid stands last. */
function fee(k: K, side: Side, act: string, coins: number, hero?: string): string {
  const x = cuts(k, side, act, coins, hero).sort((a, b) => a.coins - b.coins)[0], has = k.party(side).coins + vault(k, side, act);
  return !x || (coins - x.coins < WORTH && coins <= has) ? `${coins}c` : `Normally ${coins}c. With ${x.label}, ${x.coins}c`;
}
/** Why the party cannot pay for this action, or null. */
export function cannot(k: K, side: Side, act: string, coins: number, hero?: string, more: Reduced[] = []): string | null {
  const p = k.party(side), r = vault(k, side, act), tap = free(k, side, act, hero) >= 0 ? 0 : tapOf(act), least = Math.min(coins, ...cuts(k, side, act, coins, hero, more).map((x) => x.coins));
  return p.town!.tap < tap ? `It takes ${tap} TAP, and ${p.town!.tap} ${p.town!.tap === 1 ? 'is' : 'are'} left.` : least > p.coins + r ? `It costs ${least}c, and the Treasury holds ${p.coins}c${r ? `, with ${r}c in the Vault Reserve` : ''}.` : null;
}
/** Pays TAP and Coins for an action, once, and counts its use. The party chooses among several prices, and whether the Vault Reserve pays (f.v.vault: so much of it). False: return WAIT. */
export function toll(k: K, f: Frame, act: string, coins: number, hero?: string, more: Reduced[] = []): boolean {
  if (f.v.did?.toll) return true;
  const side = f.v.side as Side, p = k.party(side), r = vault(k, side, act), l = cuts(k, side, act, coins, hero, more), sure = l.find((x) => x.sure), o = (id: string, label: string, n: number): Option => ({ id, label: `${label}: ${n}c`, ...(n > p.coins + r ? { no: `The Treasury holds ${p.coins}c.` } : {}) });
  const a = sure ? sure.id : l.length ? k.one(f, 'price', { side, at: 'town.price', title: `${k.name(act)}: which price?`, ent: act, back: 1, options: [...l.map((x) => o(x.id, x.label, x.coins)), o('full', 'The full price', coins)] }) : 'full';
  if (!a) return false;
  const x = l.find((y) => y.id === a), n = x?.coins ?? coins, i = free(k, side, act, hero), use = (j: number): void => { const m = p.mods[j]; if (m.uses !== undefined) m.uses--; };
  if (n > p.coins + r) throw new Illegal(`It costs ${n}c, and the Treasury holds ${p.coins}c.`);
  const part = Math.min(n, r), b = !part ? 'coins' : n > p.coins ? 'vault' : k.one(f, 'purse', { side, at: 'town.purse', title: `${k.name(act)}: who pays the ${n}c?`, ent: 'comp.the-vault', back: 1, options: [{ id: 'vault', label: part < n ? `The Vault Reserve pays ${part}c, and the Treasury ${n - part}c` : 'The Vault Reserve' }, { id: 'coins', label: 'The Treasury' }] });
  if (!b) return false;
  k.first(f, 'toll');
  f.v.vault = b === 'vault' ? part : 0;
  if (f.v.vault) { p.town!.reserve -= part; k.log(side, { k: 'mark', n: -part, name: 'Vault Reserve', why: `${k.name(act)}: ${part}c from the Vault Reserve`, ent: 'comp.the-vault' }); }
  k.pay(side, n - f.v.vault, x ? `${k.name(act)} (${x.label})` : k.name(act), act);
  if (x?.id.startsWith('mod')) use(Number(x.id.slice(3)));
  if (x?.use) p.town!.used[x.use] = (p.town!.used[x.use] ?? 0) + 1;
  f.v.tap = i >= 0 ? 0 : tapOf(act);
  if (i >= 0) use(i); else p.town!.tap -= tapOf(act);
  p.town!.used[act] = (p.town!.used[act] ?? 0) + 1;
  return true;
}
const component = (k: K, side: Side): number => { const n = k.party(side).comps.length; return DB.campaignTables.componentCost.find((x) => x.done === n || (x.orMore && n >= x.done))!.cost; };

defOps({
  'town.open'(k, f) {
    const p = k.party(f.v.side), v = k.c.adv!;
    if (k.first(f, 'open')) {
      // 15568: "Each party's campaign records are open information. A party need not announce its plans or its pending commission until the Town Phase ends." (viewOf)
      p.x.shown = copyData({ heroes: p.heroes, comps: p.comps, vets: p.vets, hirelings: p.hirelings, dead: p.dead, graves: p.graves, retired: p.retired, coins: p.coins, storage: p.storage, goods: p.goods, order: p.x.commission ?? null }) as never;
      const fix = p.mods.flatMap((m) => (m.k === 'tap' ? [m.n] : [])), more = p.mods.reduce((n, m) => n + (m.k === 'more' ? m.n : 0), 0);
      // 3240: the APL of the party that completed the adventure, for the whole phase.
      p.town = { tap: (fix.length ? Math.min(...fix) : TAP) + more + best(k, p.side, 'tap', 0), apl: v.apl[p.side], reserve: best(k, p.side, 'reserve', 0), used: {} };
      if (p.town.reserve) p.town.used.vault = 1;
    }
    for (const { id, x } of perks(k, p.side)) if (x.open && !k.outs(f, id, x.open, id, 'perk')) return WAIT;
  },
  /** One action after another, in any order, until the party has had enough. */
  'town.act'(k, f) {
    const side = f.v.side as Side, p = k.party(side), t = p.town!;
    const options = DB.town.all.map((x): Option => {
      const y = ACTIONS[x.id], no = !y ? `${x.name} is not built.` : y.no(k, side) ?? (typeof x.cost?.coins === 'number' && !x.cost.per ? cannot(k, side, x.id, x.cost.coins) : t.tap < x.tap && !p.mods.some((m) => m.k === 'free' && m.uses !== 0 && m.at.some((y) => y === x.id || y === x.at)) ? `It takes ${x.tap} TAP, and ${t.tap} ${t.tap === 1 ? 'is' : 'are'} left.` : null);
      return { id: x.id, label: x.name, ent: x.id, note: `${x.tap} TAP`, ...(no ? { no } : {}) };
    });
    const n = component(k, side), left = DB.components.all.filter((x) => !p.comps.includes(x.id)), no = p.town!.used.build ? 'One Component has been completed in this Town Phase already.' : cannot(k, side, 'comp.the-vault', n);
    options.push(...left.map((x): Option => { const y = PERKS[x.id] ? no : `${x.name} is not built.`; return { id: x.id, label: `Build ${x.name}`, ent: x.id, note: `1 TAP, ${n}c`, ...(y ? { no: y } : {}) }; }));
    options.push(hireOption(k, side));
    const a = k.one(f, 'act', { side, at: 'town.act', title: `The Town Phase: ${t.tap} TAP left${t.reserve ? `, and ${t.reserve}c in the Vault Reserve` : ''}.`, ent: 'rule.11-2-4', options: [...options, { id: 'end', label: 'Leave Town' }], orders: ['gear', 'retire', 'dismiss', 'sell', 'assign'] });
    if (!a) return WAIT;
    if (a === 'end') return;
    // Back to the list afterwards: this frame begins anew.
    f.v = { side };
    if (a === 'hire') return k.push('town.hire', { side });
    return a.startsWith('comp.') ? k.push('town.build', { side, id: a }) : k.push('town.do', { side, id: a });
  },
  'town.do'(k, f) { const x = ACTIONS[f.v.id]; if (!x) throw new NotBuilt(f.v.id); return x.run(k, f); },
  'town.build'(k, f) {
    const side = f.v.side as Side, p = k.party(side), id = f.v.id as string;
    if (!PERKS[id]) throw new NotBuilt(`${k.name(id)} (${id})`);
    if (!toll(k, f, id, component(k, side))) return WAIT;
    p.town!.used.build = 1;
    p.comps.push(id);
    k.log(side, { k: 'comp', name: k.name(id), why: 'Completed', ent: id, pub: 1 });
  },
  /** Unspent TAP, the Vault Reserve, and what was good for this Town Phase alone are gone, and so is an order that nobody has collected (15483). */
  'town.close'(k, f) {
    const p = k.party(f.v.side), x = order(k, p.side);
    if (x && x.made < k.c.n) { delete p.x.commission; k.log(p.side, { k: 'mark', name: itemName(DB, x.item), why: 'The commission expires', ent: 'town.commission-rare-item' }); }
    p.mods = []; delete p.town;
  },
  /** 15660: after both Town Phases. A solo campaign goes on to its Finale instead (15797). */
  triumph(k) {
    // 15568: the Town Phase ends, and both parties reveal their changes.
    for (const p of k.c.parties) delete p.x.shown;
    if (!k.rival) return;
    const won = k.c.parties.filter((p) => new Set(p.comps).size >= 5).map((p) => p.side);
    if (won.length) return k.end(won, won.length > 1 ? 'Both parties complete their fifth Component: a shared Triumph.' : `${k.party(won[0]).name} completes five Components.`, 'rule.11-1-5.triumph');
  },
});

/* ------------------------------------------------------------- the Chapel */

/** What Cleanse Affliction can take away: lingering injuries by number, and marks that an injury rule has left. */
function scars(m: Member): string[] { return [...m.hero.injuries.map((n) => `inj.${n}`), ...m.marks.filter((x) => x.r.startsWith('inj.')).map((x) => x.r)]; }
/** Heard the Song (10405), as a battle has left it in the marks of a Hero. */
function song(m: Member): Member['marks'][0] | undefined { return m.marks.find((x) => /heard-the-song$/.test(x.r) || x.name === 'Heard the Song'); }
function lift(k: K, side: Side, m: Member, r: string, ent: string): void {
  const x = m.marks.find((y) => y.r === r)!;
  m.marks = m.marks.filter((y) => y !== x);
  k.log(side, { k: 'mark', n: -1, hero: m.hero.id, name: m.hero.name, why: `Removed: ${x.name}`, ent });
}

/* ------------------------------------------------------- the Guild of Keys */

/** 15523 to 15530: the terms in the order of the d6, whether one can be met in this adventure, and whether it has been. */
export interface Term { id: string; /** `board`: the adventure as it will be, if it is known (boardOf in battle.ts). */ can: (route: boolean, board: State | null) => boolean; met: (x: Deeds) => boolean }
export interface Deeds { /** A Hero was extracted. */ out: boolean; /** A living Hero stands on an edge at the end, where the scenario has no route for Heroes. */ edge: boolean; /** Monster Groups that this party has defeated. */ groups: number; /** Things and captives brought out, besides those of the primary objective. */ salvage: number; survey: boolean }
export const TERMS: Term[] = [
  // The exception of 15528 stands in for a route that is missing.
  { id: 'monster', can: (_, b) => !b || b.groups.length > 0, met: (x) => x.groups > 0 && (x.out || x.edge) },
  // The exception is about Heroes alone. Without a route nothing can be extracted, and where only the primary objective can be, the term asks for more than there is.
  { id: 'salvage', can: (route, b) => route && (!b || spoils(b)), met: (x) => x.salvage > 0 },
  { id: 'survey', can: (_, b) => !b || b.map.feat.some((n, q) => n >= 0 && central(b, q)) || b.objs.some((o) => !o.gone && o.held < 0), met: (x) => x.survey },
];
/** Does the Core Scenario let Heroes leave (12153)? In solo and cooperative play all of them do. */
export const routeOf = (scenario: string, rival: boolean): boolean => !rival || !/^None\b/.test(DB.scenarios.find(scenario)?.blocks.find((b) => b.label === 'Escape Conditions')?.text ?? '');
/** What each party has done for a contract, read from the finished battle. */
export function contractFacts(c: { mode: Campaign['mode']; parties: readonly { side: Side }[] }, s: State): Deeds[] {
  const felled = (s.scen.$felled ?? {}) as Record<string, number>, { w, h } = s.map, rim = (u: Unit): boolean => cellsOf(w, u.sq, u.sz).some((q) => q < w || q >= w * (h - 1) || q % w === 0 || q % w === w - 1);
  // 11039: a Group is defeated while none of its Monsters is on the battlefield, waiting to deploy, or waiting for room to join it (`awaited`).
  const groups = [...new Set(s.units.filter((u) => u.kind === 'monster').map((u) => u.group))].map((n) => s.units.filter((u) => u.kind === 'monster' && u.group === n)).filter((l) => l.every((u) => u.at === 'dead' || u.at === 'gone') && !awaited(s, l[0].group));
  return c.parties.map((p) => {
    const heroes = s.units.filter((u) => u.side === p.side && u.kind === 'hero');
    return {
      out: heroes.some((u) => u.at === 'escaped'), edge: !routeOf(s.opts.scenario, c.mode === 'rival') && heroes.some((u) => u.at === 'in' && u.hp > 0 && rim(u)),
      // D-1068 (owner): the party that defeated its last Monster has defeated the Group.
      groups: groups.filter((l) => felled[l[0].group] === p.side).length,
      salvage: s.objs.filter((o) => o.x?.out && o.owner === p.side && !o.x.primary).length + s.units.filter((u) => u.kind === 'npc' && u.x?.saved === p.side + 1 && u.x.sec).length,
      survey: !!s.parties[p.side]?.x['contract.survey'],
    };
  });
}
const CONTRACT = 'town.accept-contract', PAY = 5;
/** The side contract of this adventure, once its term is known: what it demands, and what it pays (15530). */
export function contractOf(c: Campaign, side: Side): { id: string; name: string; text: string; pay: number } | null {
  const x = c.parties[side]?.x.contract as unknown as Contract | undefined, i = TERMS.findIndex((t) => t.id === x?.term), t = i < 0 ? undefined : DB.town.get(CONTRACT).terms![i] as { name: string; text: string };
  return t && c.adv ? { id: TERMS[i].id, name: t.name, text: t.text, pay: PAY * c.adv.apl[side] } : null;
}
/** Has this party done what the term asks, whoever still has to come out? */
export function contractDone(rival: boolean, s: State, side: Side, term: string): boolean {
  const d = contractFacts({ mode: rival ? 'rival' : 'solo', parties: s.parties.flatMap((p, i) => (p ? [{ side: i as Side }] : [])) }, s)[side];
  return !!d && !!TERMS.find((t) => t.id === term)?.met({ ...d, out: true });
}
/** Has this party met the term by now, a Hero who has come out included? */
export function contractMet(rival: boolean, s: State, side: Side, term: string): boolean {
  const d = contractFacts({ mode: rival ? 'rival' : 'solo', parties: s.parties.flatMap((p, i) => (p ? [{ side: i as Side }] : [])) }, s)[side];
  return !!d && !!TERMS.find((t) => t.id === term)?.met(d) && (d.out || d.edge);
}
defOps({
  /** Once the adventure is known, and before anybody is deployed: the term of a side contract, and the Map Room where the adventure is fixed. */
  'town.ready'(k, f) {
    const v = k.c.adv!, p = k.party(f.v.side), x = contract(k, p.side);
    // 15531: Advantage on one Interact Check instead of a choice of scenarios.
    if (v.finale) for (const n of p.next) if (n.ent === 'town.map-room') n.x = { k: 'rule', r: 'town.map-room', all: true };
    if (!x) return;
    // 15530: not for the Triumph Finale.
    if (v.finale) { delete p.x.contract; k.log(p.side, { k: 'mark', name: k.name(CONTRACT), why: 'Void: there is no side contract in the Triumph Finale', ent: CONTRACT }); return; }
    const route = routeOf(v.scenario, k.rival), board = boardOf(k.c);
    if (!TERMS.some((t) => t.can(route, board))) {
      delete p.x.contract;
      if (x.tap) p.mods.push({ k: 'more', n: x.tap, ent: CONTRACT });
      k.log(p.side, { k: 'mark', name: k.name(CONTRACT), why: 'Cancelled: no term can be met in this adventure', ent: CONTRACT });
      return;
    }
    let i = 0, t: Term;
    do t = TERMS[Math.ceil(k.roll(f, `term${i++}`, 6, 'Contract term', CONTRACT) / 2) - 1]; while (!t.can(route, board));
    x.term = t.id;
    k.log(p.side, { k: 'mark', name: DB.town.get(CONTRACT).terms![TERMS.indexOf(t)].name, why: 'The term of the side contract', ent: CONTRACT });
    if (t.id === 'survey') later(k, p.side, { ent: CONTRACT, from: 'town', x: { k: 'rule', r: 'town.accept-contract', all: true } });
  },
  /** 15530: paid in the Aftermath, at the APL of the start of the adventure, if at least one Hero came out. */
  'contract.pay'(k, f) {
    const p = k.party(f.v.side), x = contract(k, p.side), v = k.c.adv!, d = (v.result!.facts.contract as unknown as Deeds[] | undefined)?.[p.side];
    if (!x?.term) return;
    delete p.x.contract;
    const t = TERMS.find((y) => y.id === x.term)!, name = DB.town.get(CONTRACT).terms![TERMS.indexOf(t)].name;
    if (d && t.met(d) && (d.out || d.edge)) k.coins(p.side, PAY * v.apl[p.side], `Side contract completed: ${name}`, CONTRACT);
    else k.log(p.side, { k: 'mark', name, why: 'The side contract was not completed', ent: CONTRACT });
  },
});

/** Within 6" of the centre of the battlefield (15526). */
function central(s: State, q: number): boolean { const { w, h } = s.map; return distHalf(w, q, 1, ((h >> 1) - 1) * w + (w >> 1) - 1, 2) <= 12; }
/** Beside a terrain piece or an objective marker that lies within 6" of the centre of the battlefield (15526). */
function surveying(s: State, u: Unit): boolean {
  if (u.kind !== 'hero' || u.at !== 'in' || s.parties[u.side as Side]?.x['contract.survey']) return false;
  const w = s.map.w, own = cellsOf(w, u.sq, u.sz), ok = (q: number): boolean => q >= 0 && central(s, q) && own.some((o) => Math.abs((o % w) - (q % w)) <= 1 && Math.abs(((o / w) | 0) - ((q / w) | 0)) <= 1);
  return s.map.feat.some((n, q) => n >= 0 && ok(q)) || s.objs.some((o) => !o.gone && o.held < 0 && (o.cells ?? [o.sq]).some(ok));
}
bring({
  batch: 'camp-town.battle', source: '15526, 15531',
  rules: {
    // Any Interact there will do, and there is one for its own sake.
    'town.accept-contract': {
      name: 'Survey Writ',
      acts: [{ id: 'survey', name: 'Survey the Ground', cost: { ap: 1 }, interact: true, harmful: false, if: "!self.engaged && fn('camp.survey', self)", do: [] }],
      on: [{ at: 'actionDone', if: "e('kind') == 'interact' && !self.engaged && fn('camp.survey', self)", do: [{ op: 'custom', fn: 'camp.surveyed' }] }],
    },
    'town.map-room': { name: 'Map Room', mods: [{ q: 'checkAdv', if: "kind == 'interact'", once: 'party' }] },
  },
}, {
  'x:camp.surveyed'(g, f) {
    const u = g.s.units[(f.v.c as { self: number }).self];
    g.pop();
    g.s.parties[u.side as Side]!.x['contract.survey'] = 1;
    g.emit('note', { k: 'text', u: u.id, text: `${u.name} surveys the ground for the side contract.`, ent: CONTRACT });
  },
}, { 'camp.survey': (c: { s: State }, u: number) => surveying(c.s, c.s.units[u]) });
