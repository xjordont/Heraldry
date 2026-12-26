// Who plays a party between the battles: the rival of a campaign, and both players of tools/campaign.ts. `decide` answers any question but a battle, legally, and says why.
//
// It reads `viewOf(c, side)` and nothing else: its own books, what stands in the other Stronghold, and the printed book. It keeps no memory, and works out the same plan again
// at every step of an action, so a campaign that is opened again goes on as it would have. Its chance comes from its own seed, and never from the dice of the campaign.
import type { HeroRecord } from '../engine/api.ts';
import type { Ability, ItemInst } from '../engine/types.ts';
import { picker } from '../ai/random.ts';
import { STYLES, type Roles } from '../rival/taste.ts';
import { itemId, priceOf } from '../scenarios/data.ts';
import { deployNo, hireList, hirelingLimit, MAX_LEVEL, trainingCost, trainLimit } from '../setup/advance.ts';
import { dress, equipNo, gear, itemName, powerOptions, sheet, stopsCasting, worth } from '../setup/create.ts';
import { callings, quickHero, type Made, type Style } from '../setup/party.ts';
import { check, DB, fallback, K, lotOf, ORDERS } from './core.ts';
import { EVENTS } from './expedition.ts';
import { JOURNEYS } from './journeys.ts';
import { isConsumable, isMundane } from './outcomes.ts';
import { bossOf } from './finale.ts';
import { viewOf } from './save.ts';
import { least, stock, tables } from './town.ts';
import type { Answer, CampAsk, Campaign, Gear, Member, Option, Order, Out, Party } from './types.ts';

export interface Said { answer: Answer; /** One plain sentence. */ why: string; /** In Town: what it is about, for `Mind.not`. */ key?: string }
export interface Mind { /** Of its own chance. */ seed: number; /** How it plays, if the party itself does not say so. */ style?: Style; /** What it leaves alone in Town, by the keys of what it said before. */ not?: readonly string[] }

/* ----------------------------------------------------------------- the styles */

interface Lean {
  /** How much it likes to train rather than to save, in percent. */
  train: number;
  /** Stronghold Components, the most wanted first. */
  comps: string[];
  /** Hirelings and Animal Companions. */
  crew: string[];
  /** Consumables, one for each Hero. */
  goods: string[];
  /** What it thinks more of than others do, in points. */
  likes: Record<string, number>;
}
const COMPS = ['the-vault', 'the-stronghold-chapel', 'the-apothecary', 'the-war-room', 'the-expedition-hall', 'the-barracks', 'the-armoury', 'the-outer-walls', 'the-undercroft', 'the-arcanum'];
const LEAN: Record<Style, Lean> = {
  coinhounds: { train: 80, comps: ['the-vault', 'the-outer-walls', 'the-expedition-hall', 'the-barracks'], crew: ['hire.porter', 'pet.pack-mule', 'hire.scout', 'hire.sellsword'], goods: ['gear.lockpicks', 'pot.t1.smokestick'], likes: { 'town.accept-contract': 14, 'town.appraise-and-fence': 8 } },
  'wolf-pack': { train: 130, comps: ['the-barracks', 'the-war-room', 'the-armoury', 'the-apothecary', 'the-expedition-hall'], crew: ['pet.war-hound', 'pet.dire-wolf', 'pet.wild-boar', 'hire.sellsword'], goods: ['pot.t1.potion-of-aggression', 'pot.t1.oil-of-lesser-sharpness'], likes: { 'town.masterwork-upgrade': 10, hire: 6 } },
  shieldwall: { train: 110, comps: ['the-stronghold-chapel', 'the-apothecary', 'the-vault', 'the-armoury'], crew: ['hire.squire', 'hire.guard', 'hire.acolyte', 'hire.sellsword'], goods: ['pot.t1.fortifying-powder'], likes: { 'town.chirurgeons-care': 15, 'town.masterwork-upgrade': 6 } },
  skirmishers: { train: 100, comps: ['the-expedition-hall', 'the-war-room', 'the-undercroft', 'the-vault'], crew: ['hire.archer', 'hire.longbowman', 'hire.crossbowman', 'pet.hawk'], goods: ['gear.caltrops', 'pot.t1.smokestick'], likes: { 'town.map-room': 12 } },
  'carrion-crows': { train: 90, comps: ['the-undercroft', 'the-outer-walls', 'the-vault', 'the-expedition-hall'], crew: ['hire.scout', 'pet.hawk', 'pet.venomous-snake', 'hire.torchbearer'], goods: ['pot.t1.smokestick', 'gear.signal-whistle'], likes: { 'town.appraise-and-fence': 10, 'town.map-room': 6 } },
  hexers: { train: 110, comps: ['the-arcanum', 'the-vault', 'the-apothecary', 'the-stronghold-chapel'], crew: ['hire.apprentice', 'hire.alchemist', 'pet.venomous-snake', 'hire.torchbearer'], goods: ['pot.t1.tanglefoot-bag', 'pot.t1.flash-pellet'], likes: { 'town.research-power': 14, 'town.scribe-scroll': 8 } },
};
const PLAIN: Lean = { train: 100, comps: [], crew: ['hire.squire', 'hire.sellsword', 'pet.war-hound', 'hire.archer'], goods: [], likes: {} };
const POTION = 'pot.t1.healing-potion', KIT = 'gear.healers-kit';
const ABILITY: readonly Ability[] = ['STR', 'DEX', 'INT', 'SPI'];

/* ------------------------------------------------------------ what gear is for */

const tradOf = (h: HeroRecord) => DB.classes.get(h.cls).powers?.trad;
/** What a Hero wears and holds, as one number: only for telling better from worse. */
function worn(h: HeroRecord, like: HeroRecord): number {
  const g = gear(DB), main = like.items.find((x) => x.slot === 'main' || x.slot === 'both'), bow = !!main && !!g.weapon(main)?.traits.includes('ranged'), wall = like.items.some((x) => x.slot && g.shield(x));
  let n = 0;
  for (const it of h.items) if (it.slot) {
    const w = g.weapon(it), a = g.armour(it), s = g.shield(it);
    if (stopsCasting(DB, tradOf(h), it)) n -= 20;
    if (w) n += it.slot === 'off' ? 1 + worth(DB, h, it) * 0.2 : worth(DB, h, it, it.slot === 'both') + (bow === w.traits.includes('ranged') ? 6 : 0);
    else if (s) n += ((s.ad + 1) / 2 + s.av + s.adFlat) * (wall ? 1.2 : 0.45);
    else if (a) n += (a.ad + 1) / 2 + a.adFlat + a.av + a.dexPen * (h.ab[1] > 2 ? 0.55 : 0.2) - Math.max(0, 6 - (a.maxSpeed ?? 9)) * 0.3 + 0.1 * a.quals.length;
    if (it.e.startsWith('itm.')) n += 1 + (DB.specialItems.find(it.e)?.tier ?? 1) * 0.5;
  }
  return n;
}
const known = new Map<string, number>();
/** How much better off this Hero would be with one more thing in the pack, dressed anew. */
function gain(h: HeroRecord, it?: Gear | ItemInst): number {
  if (it && (equipNo(DB, h, it) || !gear(DB).slotOf(it))) return 0;
  const key = JSON.stringify([h.cls, h.lvl, h.anc, h.ab, h.talents, h.items, it ? itemId(it) : '']), was = known.get(key);
  if (was !== undefined) return was;
  if (known.size > 20_000) known.clear();
  const { slot: _, ...x } = (it ?? {}) as ItemInst, n = worn(dress(DB, it ? { ...h, items: [...h.items, { ...x, q: 1 }] } : h), h) - worn(h, h);
  known.set(key, n);
  return n;
}
const isGear = (e: string): boolean => /^(wpn|arm|shd|itm)\./.test(e);

/* --------------------------------------------------------- how a Hero is raised */

const models = new Map<string, Made>();
/** The builder's own idea of this Hero at Level 10, by the way of playing the class that is most like them. What it chose is what they learn. */
function model(h: HeroRecord, style?: Style): Made {
  const key = [h.cls, h.anc, h.bg, style, ...h.talents, ...h.powers].join('|'), was = models.get(key);
  if (was) return was;
  const own = new Set([...h.talents, ...h.powers]), l = callings(h.cls).map((c) => quickHero(DB, picker(97), { lvl: MAX_LEVEL, calling: c.id, anc: h.anc, bg: h.bg, name: 'x', save: true, ...(style ? { style } : {}) }));
  const like = (m: Made): number => [...m.hero.talents, ...m.hero.powers].filter((x) => own.has(x)).length, best = l.reduce((a, b) => (like(b) > like(a) ? b : a));
  if (models.size > 400) models.clear();
  models.set(key, best);
  return best;
}
const rolesOf = (h: HeroRecord): Roles => model(h).roles;

/* ----------------------------------------------------------- what an outcome is worth */

/** Roughly in Coins. */
function good(l: readonly Out[], style: Style | null): number {
  const n = (x: number | string): number => (typeof x === 'number' ? x : 5);
  return l.reduce((sum, x) => {
    switch (x.o) {
      case 'coins': return sum + n(x.n);
      case 'item': return sum + (x.table ? 5 * Number(/tier-(\d)/.exec(x.table)?.[1] ?? 1) : 2);
      case 'treasure': return sum + 8 * (x.n ?? 1);
      case 'check': return sum + (good(x.pass ?? [], style) + good(x.fail ?? [], style)) / 2;
      case 'choice': return sum + Math.max(...x.of.map((o) => good(o.do ?? [], style) - (o.cost ?? 0)));
      case 'wound': return sum - 9;
      case 'injury': return sum - 6;
      case 'lose': return sum - 2;
      case 'buy': return sum + 2;
      case 'town': return sum + (x.m.k === 'tap' ? (x.m.n - 4) * 5 : x.m.k === 'more' ? x.m.n * 5 : x.m.k === 'off' ? x.m.n * 0.7 : 3);
      case 'next': {
        const y = x.x;
        return sum + (y.k === 'hp' || y.k === 'cond' ? -3 : y.k === 'luck' ? (n(y.n) > 0 ? 3 : -3) : y.k === 'rolloff' ? (y.to === 'us' ? 3 : -3) : y.k === 'groups' ? (style === 'coinhounds' || style === 'carrion-crows' ? 1 : -2) : y.k === 'weather' ? (y.how === 'one' ? -2 : 1) : y.k === 'rule' ? (/Disadvantage|suffer|\*\*-\d/.test(DB.journeys.find(y.r)?.effect ?? '') ? -2 : 2) : 1);
      }
      default: return sum;
    }
  }, 0);
}
/** What follows the choice of a Hero, in the lists that everybody can read in the book. */
function after(ent: string | undefined): Out[] {
  const l = JOURNEYS[ent ?? ''] ?? EVENTS[ent ?? ''] ?? [], i = l.findIndex((x) => x.o === 'who' && x.how === 'choose');
  return i < 0 ? [] : l.slice(i + 1);
}

/* ------------------------------------------------------------------- one party */

/** What a party without a rival goes by. */
export const SOLO: Record<string, number> = {
  /** Heroes in the Active Party, if the Roster has them. The advice that a player gets plans for all of theirs. */
  party: 4,
  /** With `few`, it is so many instead, and from Level `crowd` on `host`: a few who are strong lose fewer lives than many who are weak, for the same Coins. The unattended campaigns play like that. */
  few: 0, crowd: 8, host: 2,
  /** What the first Wound, both, and a life that has been given back once take from a Hero's place in the party, where 10 is one Level. */
  wound: 9, wounds: 40, raised: 6, grave: 6,
  /** Coins for each Level of the Hero that stay in the Treasury when somebody trains: for whoever comes home on a stretcher. */
  purse: 6,
  /** The share of what it costs to take everybody into the next band of Monsters that has to be there before the first of them trains for it. */
  leap: 0.7,
};

/** Something that could be done in Town. `on`: with whom, or with what. */
interface Job { act: string; v: number; why: string; on?: string; /** Coins, before any reduction. */ price: number; key?: string }
/** What is decided for each Hero alone. Everything else is wanted or not, whoever it is for. */
const EACH = ['town.train', 'town.chirurgeons-care', 'town.cleanse-affliction', 'town.quiet-the-bells', 'town.resurrection'];
const keyOf = (j: Job): string => j.key ?? (j.act.startsWith('comp.') ? 'comp' : EACH.includes(j.act) ? `${j.act}|${j.on}` : j.act);

class Seat {
  c: Campaign; k: K; q: CampAsk; p: Party; foe?: Party; style: Style | null; lean: Lean; seed: number; not: readonly string[];
  constructor(c: Campaign, o: Mind) {
    tables();
    this.c = viewOf(c, c.ask!.side); this.k = new K(this.c); this.q = this.c.ask!;
    this.p = this.c.parties[this.q.side]; this.foe = this.c.parties[1 - this.q.side];
    this.style = this.p.style ?? o.style ?? null; this.lean = this.style ? LEAN[this.style] : PLAIN; this.seed = o.seed; this.not = o.not ?? [];
  }
  off(key: string): boolean { return this.not.includes(key); }
  /** Its own chance, 0 to n - 1: the same for the same thing in the same adventure. */
  luck(key: string, n: number): number { let x = this.seed ^ Math.imul(this.c.n + 1, 0x9e3779b1) ^ Math.imul(this.q.side + 1, 0x51ed270b); for (let i = 0; i < key.length; i++) x = Math.imul(x ^ key.charCodeAt(i), 0x01000193); const p = picker(x); p(2); p(2); return p(n); }
  get open(): Option[] { return this.q.options.filter((o) => !o.no); }
  has(id: string): boolean { return this.open.some((o) => o.id === id); }
  /** The open option that is worth the most. */
  top(f: (o: Option) => number, l = this.open): Option { return l.map((o) => ({ o, v: f(o) })).reduce((a, b) => (b.v > a.v ? b : a)).o; }
  m(id: string): Member | undefined { return this.p.heroes.find((x) => x.hero.id === id); }
  get rival(): boolean { return this.c.mode === 'rival'; }
  /** What a Hero is worth to the next adventure. */
  force(m: Member): number {
    if (this.rival) return m.hero.lvl * 10 - (m.hero.wounds > 1 ? 14 : m.hero.wounds * 3) - m.hero.injuries.length * 2 + Math.min(4, m.done);
    // Without a rival nobody is in a hurry, and the fourth death for good ends it all (11.5.1). Whoever has been brought back once cannot be brought back again.
    return m.hero.lvl * 10 - [0, SOLO.wound, SOLO.wounds][Math.min(2, m.hero.wounds)] - (m.raised ? SOLO.raised + SOLO.grave * this.p.graves.length : 0) - m.hero.injuries.length * 2 + Math.min(4, m.done);
  }
  /** How many Heroes go: without a rival, 1 to 4 whatever the campaign began with (11.5.1). */
  get size(): number { return this.rival ? this.c.size : !SOLO.few ? Math.max(this.c.size, SOLO.party) : Math.max(...this.p.heroes.map((m) => m.hero.lvl), 1) >= SOLO.crowd ? Math.max(SOLO.few, SOLO.host) : SOLO.few; }
  /** How well expeditions have gone, by this party's own ledger: about 0 to 1, and hopeful about what it has not seen. */
  fared(of: (x: Campaign['past'][number]) => boolean, hope: number, trust: number): number {
    let n = trust, v = trust * hope;
    for (const x of this.c.past) if (of(x)) { n++; v += x.grade === 'major' ? 1 : x.grade === 'costly' ? 0.9 : x.grade === 'withdrawal' ? 0.2 : 0; }
    return v / n;
  }
  /** Those who go on adventures, the best first. */
  get core(): Member[] { return [...this.p.heroes].sort((a, b) => this.force(b) - this.force(a) || (a.hero.id < b.hero.id ? -1 : 1)).slice(0, this.size); }
  get apl(): number { const l = this.core; return l.length ? Math.floor(l.reduce((n, m) => n + m.hero.lvl, 0) / l.length) : 1; }
  get cash(): number { return this.p.coins + (this.p.town?.reserve ?? 0); }
  price(n = this.p.comps.length): number { const l = DB.campaignTables.componentCost; return l.find((x) => x.done === n || (x.orMore && n >= x.done))!.cost; }
  /** The last stretch: every Coin goes into the fifth Component. */
  get race(): boolean { return this.p.comps.length < 5 && (this.p.comps.length === 4 || (this.foe?.comps.length ?? 0) >= 4); }
  /** What it may spend on things that can wait: the Vault Reserve, and a share of the Treasury. */
  spare(pct: number): number { return (this.p.town?.reserve ?? 0) + (this.race ? 0 : Math.floor((this.p.coins * pct) / 100)); }

  /* ------------------------------------------------------------ things and packs */

  /** A thing that somebody in the party would be better off with, and who. `gearOnly`: nothing that is used up. */
  hand(gearOnly = false): { order: Order; why: string } | null {
    if (this.off('gear')) return null;
    const at: [string, Gear[]][] = [['storage', this.p.storage], ...this.p.heroes.map((m): [string, Gear[]] => [m.hero.id, m.hero.items as Gear[]])];
    for (const m of this.p.heroes) if (m.hero.items.some((x) => !x.slot && isGear(x.e)) && gain(m.hero) > 0.25) return { order: { order: 'gear', op: 'dress', hero: m.hero.id }, why: `${m.hero.name} has something better to wear.` };
    let best: { v: number; from: string; i: number; m: Member; it: Gear } | null = null;
    for (const [from, l] of at) l.forEach((it, i) => {
      if (it.slot || it.issue || !isGear(it.e)) return;
      for (const m of this.core) { const v = m.hero.id === from ? 0 : gain(m.hero, it); if (v > 0.5 && (!best || v > best.v)) best = { v, from, i, m, it }; }
    });
    if (best) { const { from, i, m, it } = best as { from: string; i: number; m: Member; it: Gear }; return { order: { order: 'gear', op: 'move', from, i, ...(lotOf(it.e) > 1 ? { q: Math.min(lotOf(it.e), it.q) } : {}), to: m.hero.id }, why: `The ${itemName(DB, it)} serves ${m.hero.name} better.` }; }
    // Then what is drunk, thrown, and read: to whoever can use it and has the least.
    if (!gearOnly) for (const [i, it] of this.p.storage.entries()) {
      const own = (x: Member): number => x.hero.items.find((y) => y.e === it.e)?.q ?? 0, m = isGear(it.e) ? undefined : this.core.filter((x) => this.uses(x, it)).sort((a, b) => own(a) - own(b) || this.load(a) - this.load(b))[0];
      if (m) return { order: { order: 'gear', op: 'move', from: 'storage', i, to: m.hero.id }, why: `${m.hero.name} takes the ${itemName(DB, it)} along.` };
    }
    return null;
  }
  load(m: Member): number { return m.hero.items.reduce((n, x) => n + (isConsumable(x.e) ? x.q : 0), 0); }
  /** Would this Hero take one more of them along? */
  uses(m: Member, it: Gear): boolean {
    // One Healer's Kit for the whole party: whoever takes it along keeps it, and it is not sold again.
    if (it.e === KIT) return !this.core.some((x) => x.hero.items.some((y) => y.e === KIT));
    if (!isConsumable(it.e) || this.load(m) >= 8 || (m.hero.items.find((x) => x.e === it.e)?.q ?? 0) >= 2) return false;
    const s = DB.scrolls.find(it.e);
    return !s || (s.power ?? []).some((x) => DB.powers.find(x)?.trad === tradOf(m.hero));
  }
  /** What nobody needs: by the id that the shop has for it. */
  surplus(): { id: string; it: Gear; n: number }[] {
    const out: { id: string; it: Gear; n: number }[] = [], add = (at: string, l: Gear[]): void => l.forEach((it, i) => {
      if (it.slot || it.noSale || it.issue || it.q < 1 || this.off(`sell:${itemId(it)}`)) return;
      if (it.e === KIT) return;
      const g = gear(DB).weapon(it), m = lotOf(it.e), n = Math.floor(((it.worth ?? priceOf(it)) * Math.min(m, it.q)) / m);
      // Something for the other hand, or to throw, stays in the pack.
      if (n < 2 || (at !== 'storage' && (!isGear(it.e) || (g && (g.traits.includes('ranged') || g.traits.includes('thrown') || g.traits.includes('light')))))) return;
      if (isConsumable(it.e) && this.core.some((m) => this.uses(m, it))) return;
      out.push({ id: `${at}:${i}`, it, n });
    });
    add('storage', this.p.storage);
    for (const m of this.p.heroes) add(m.hero.id, m.hero.items as Gear[]);
    return out.sort((a, b) => b.n - a.n);
  }
  /** What an action costs this party now, with whatever takes something off its price. */
  fee(act: string, coins: number, hero: string): number { return least(this.k, this.p.side, act, coins, hero); }
  /** What the party could sell, except the weapon in hand, and what each brings. */
  pawn(): { id: string; it: Gear; n: number }[] {
    return ([['storage', this.p.storage], ...this.p.heroes.map((m) => [m.hero.id, m.hero.items])] as [string, Gear[]][]).flatMap(([at, items]) => items.flatMap((it, i) => ((it.slot && it.e.startsWith('wpn.')) || it.noSale || it.issue || it.q < 1 || this.off(`sell:${itemId(it)}`) ? [] : [{ id: `${at}:${i}`, it, n: Math.floor(((it.worth ?? priceOf(it)) * Math.min(lotOf(it.e), it.q)) / (2 * lotOf(it.e))) }]))).filter((y) => y.n > 0);
  }
  /** The one whom the Chapel should bring back first, if the TAP are there for it: of those whom the party can pay for, if need be with a sale, the one of the highest Level. */
  lost(): { m: Member; price: number } | null {
    const p = this.p, act = 'town.resurrection', tap = p.town!.tap >= (DB.town.get(act).tap ?? 1) || p.mods.some((m) => m.k === 'free' && m.uses !== 0 && m.at.some((x) => x === act || x === 'the-chapel'));
    const l = tap ? p.dead.map((d) => d.m).filter((m) => !this.off(`${act}|${m.hero.id}`) && !this.k.raiseNo(p.side, m.hero.id) && (m.hero.lvl > 1 || !this.rival || p.heroes.length < this.size)).sort((a, b) => b.hero.lvl - a.hero.lvl).map((m) => ({ m, price: this.fee(act, DB.town.get(act).cost!.coins! * m.hero.lvl, m.hero.id) })) : [];
    if (l.length < 2) return l[0] ?? null;
    const reach = this.cash + this.pawn().reduce((n, y) => n + y.n * y.it.q, 0);
    return l.find((x) => x.price <= reach) ?? l[0];
  }
  /** A sale towards a life that the Coins are short for: what nobody uses first, then what is carried, and armour or a shield in use last. Nobody gives up the weapon in hand, and nothing is sold if it would not be enough. */
  ransom(): (Job & { id: string }) | null {
    const x = this.lost(), need = x ? x.price - this.cash : 0;
    if (!x || need <= 0) return null;
    const l = this.pawn();
    if (l.reduce((n, y) => n + y.n * y.it.q, 0) < need) return null;
    const idle = new Set(this.surplus().map((y) => y.id)), rank = (y: (typeof l)[number]): number => (idle.has(y.id) ? 0 : y.it.slot ? 3 : isConsumable(y.it.e) ? 2 : 1);
    // Within a rank the smallest that is enough by itself, and otherwise the dearest.
    const best = l.sort((a, b) => rank(a) - rank(b) || Number(b.n >= need) - Number(a.n >= need) || (a.n >= need ? a.n - b.n : b.n - a.n))[0];
    return { act: 'town.buy-and-sell-goods', id: `sell:${best.id}`, key: `sell:${itemId(best.it)}`, v: 120, price: 0, why: `The Chapel asks ${x.price}c to bring back ${x.m.hero.name}, and the Treasury is short.` };
  }
  /** Bought in this Town Phase, of this kind, and in this pack: one of a kind is enough for one Hero, or the second would put the first away unused. */
  fresh(m: Member, kind: string): boolean { return this.c.log.some((e) => e.k === 'item' && e.side === this.p.side && e.adv === this.c.n && e.ph === 'town' && !!e.e?.startsWith(kind) && /^Bought/.test(e.why) && m.hero.items.some((x) => x.e === e.e)); }
  /** The next thing to buy or to sell at the Grand Hall. */
  trade(): (Job & { id: string }) | null {
    // First what was bought goes to whoever it is for.
    if (this.hand(true)) return null;
    const life = this.ransom();
    if (life) return life;
    const act = 'town.buy-and-sell-goods', p = this.p, t = p.town!, cash = this.cash - (this.lost()?.price ?? 0), l = stock(t.apl).filter((w) => w.how === 'market' && w.cost! <= cash && !this.off(`buy:${itemId(w.item)}`)), core = this.core, due = this.p.x.commission as unknown as { item: Gear; made: number; cost: number } | undefined;
    if (due && p.heroes.length && !this.off('commission') && due.made < this.c.n && !t.used.commission && due.cost <= cash && !this.race) return { act, id: 'commission', v: 40, price: due.cost, why: `The ${itemName(DB, due.item)} was ordered, and it has arrived.` };
    const pot = l.find((w) => w.item.e === POTION), without = (e: string): Member[] => core.filter((m) => !m.hero.items.some((x) => x.e === e)).slice(p.storage.reduce((n, x) => n + (x.e === e ? x.q : 0), 0)), dry = without(POTION)[0];
    if (pot && dry && pot.cost! * 2 <= cash) return { act, id: `buy:${itemId(pot.item)}`, v: 38, price: pot.cost!, why: `${dry.hero.name} should not leave without a Healing Potion.` };
    // One of them can bring back whoever lies there, as often as an INT Check succeeds.
    const kit = l.find((w) => w.item.e === KIT);
    if (kit && kit.cost! * 3 <= cash && without(KIT).length === core.length && core.length > 1) return { act, id: `buy:${itemId(kit.item)}`, v: 37, price: kit.cost!, why: 'Somebody should carry a Healer\'s Kit, for whoever falls.' };
    const most = Math.min(cash, this.spare(25));
    let best: { v: number; w: (typeof l)[number]; m: Member } | null = null;
    // For each Hero the best of its kind at once, so that nobody buys a Club today and a better staff right after it.
    for (const m of core) for (const kind of ['wpn.', 'arm.', 'shd.']) if (!this.fresh(m, kind)) {
      let top: { g: number; w: (typeof l)[number] } | null = null;
      for (const w of l) if (w.item.e.startsWith(kind) && w.cost! <= most) { const g = gain(m.hero, { ...w.item, q: 1 }); if (g >= 1 && w.cost! <= g * 7 && (!top || g > top.g || (g === top.g && w.cost! < top.w.cost!))) top = { g, w }; }
      const v = top ? top.g / Math.sqrt(Math.max(1, top.w.cost!)) : 0;
      if (top && (!best || v > best.v)) best = { v, w: top.w, m };
    }
    if (best) { const { w, m } = best as { w: (typeof l)[number]; m: Member }; return { act, id: `buy:${itemId(w.item)}`, v: 30, price: w.cost!, why: `${m.hero.name} fights better with the ${itemName(DB, w.item as ItemInst)}.` }; }
    for (const e of this.lean.goods) { const w = l.find((x) => x.item.e === e); if (w && w.cost! <= this.spare(8) && without(e).some((m) => this.load(m) < 5)) return { act, id: `buy:${itemId(w.item)}`, v: 16, price: w.cost!, why: `The ${itemName(DB, w.item as ItemInst)} suits the way this party fights.` }; }
    // What the fence pays more for waits for him.
    const s = this.surplus(), x = s[0];
    return x && !(t.tap > 0 && this.fence(s) >= 2) ? { act, id: `sell:${x.id}`, key: `sell:${itemId(x.it)}`, v: 9, price: 0, why: `Nobody needs the ${itemName(DB, x.it)}, and Coins build walls.` } : null;
  }
  /** Coins that Appraise and Fence brings on top of the normal rate. */
  fence(s = this.surplus()): number { return s.slice(0, 2).reduce((n, x) => n + Math.floor(x.n * 0.7) - Math.floor(x.n * 0.5), 0); }

  /* --------------------------------------------------------------- the Town Phase */

  /** Is one more Level worth its price? In a race, only if it comes back before the fifth Component stands. In solo play the Finale asks for APL 9. */
  pays(m: Member): boolean {
    const cost = trainingCost(DB, m.hero.lvl, m.hero.lvl + 1);
    if (this.race) return false;
    if (!this.rival) return m.hero.lvl < MAX_LEVEL;
    const last = this.c.log.filter((e) => e.k === 'coins' && e.side === this.p.side && e.ph === 'aftermath' && e.n! > 0 && e.adv > this.c.n - 3).reduce((n, e) => n + e.n!, 0), unit = 2 + 4 * this.apl;
    // How many times the unit of the book, 2 + (4 x APL), an adventure has brought in lately.
    const m10 = Math.max(20, Math.min(100, Math.round((last * 10) / Math.min(3, Math.max(1, this.c.n)) / unit)));
    let left = -this.p.coins;
    for (let n = this.p.comps.length; n < 5; n++) left += this.price(n);
    // Coins that this Level adds to each adventure, times the adventures that it takes to pay for the rest.
    return (((4 * m10) / this.c.size) * Math.max(0, left) * this.lean.train) / (m10 * unit * 100) >= cost;
  }
  /** Everything worth doing now, with those it concerns. */
  jobs(): Job[] {
    const p = this.p, t = p.town!, core = this.core, cash = this.cash, out: Job[] = [], add = (act: string, v: number, why: string, price = 0, on?: string): void => { out.push({ act, v: v + (this.lean.likes[act] ?? 0), why, price, ...(on ? { on } : {}) }); };
    const left = t.tap, n = p.comps.length, cost = this.price(), size = this.size;
    // 15660: the race is won by whoever completes the fifth one first.
    // In solo play a Component comes before a Level where the Coins are there for both, and only the TAP are short.
    if (!this.off('comp') && !t.used.build && (n < 5 || cash > 3 * cost)) {
      const id = this.component();
      if (id && p.coins >= cost) add(id, n === 4 && this.rival ? 200 : this.race || (n === 0 && this.rival) ? 75 : !this.rival && p.coins >= cost + 2 * Math.max(0, ...core.filter((m) => m.hero.lvl < MAX_LEVEL).map((m) => trainingCost(DB, m.hero.lvl, m.hero.lvl + 1))) ? 64 : 58, n === 4 ? 'The fifth Component completes the Stronghold.' : `The Treasury can pay for ${this.k.name(id)}, and every Component counts.`, cost);
    }
    const dead = this.lost();
    if (dead) add('town.resurrection', 110, `${dead.m.hero.name} is lost for good unless the Chapel acts now.`, dead.price, dead.m.hero.id);
    // The Roster is never smaller than the party that the campaign began with, however few of them go: whoever stays at home takes the place of the wounded.
    if (p.heroes.length < Math.max(size, this.c.size)) add('town.recruit-hero', 105, 'The party is short of a Hero.', 10);
    else if (!this.rival && !dead && p.heroes.length < Math.min(8, size + 2) && cash >= 16 && p.heroes.filter((m) => m.hero.wounds < 2).length <= size) add('town.recruit-hero', 70, 'A fresh Hero spares whoever is wounded one more adventure.', 10);
    else if (p.heroes.length === size && !dead && cash >= 60 && !this.race) add('town.recruit-hero', 24, 'One Hero on the Bench is a comfort when another falls.', 10);
    const hurt = [...p.heroes].filter((m) => m.hero.wounds && !this.off(`town.chirurgeons-care|${m.hero.id}`)).sort((a, b) => b.hero.wounds - a.hero.wounds || this.force(b) - this.force(a)), h = hurt[0];
    if (h) {
      const price = this.fee('town.chirurgeons-care', 6 * h.hero.lvl, h.hero.id), near = h.hero.wounds > 1;
      if (near) add('town.chirurgeons-care', 100, `${h.hero.name} has ${h.hero.wounds} Wounds, and a third kills.`, price, h.hero.id);
      // The fourth death for good ends a campaign without a rival (11.5): a Wound is treated before anything is built.
      else if (!this.rival && core.includes(h) && price <= this.spare(70)) add('town.chirurgeons-care', 76, `${h.hero.name} should not carry a Wound into the next adventure.`, price, h.hero.id);
      else if (core.includes(h) && price <= Math.max(this.spare(30), p.comps.includes('comp.the-stronghold-chapel') ? price : 0)) add('town.chirurgeons-care', 42, `${h.hero.name} should not carry a Wound into the next adventure.`, price, h.hero.id);
    }
    const song = p.heroes.find((m) => !this.off(`town.quiet-the-bells|${m.hero.id}`) && m.marks.some((x) => /heard-the-song$/.test(x.r) || x.name === 'Heard the Song'));
    if (song) add('town.quiet-the-bells', 50, `${song.hero.name} still hears the bells, and the Chapel asks no Coins for it.`, 0, song.hero.id);
    const scar = core.find((m) => !this.off(`town.cleanse-affliction|${m.hero.id}`) && (m.hero.injuries.length || m.marks.some((x) => x.r.startsWith('inj.'))));
    if (scar && !this.race) add('town.cleanse-affliction', 46, `The injury of ${scar.hero.name} costs more in battle than in the Chapel.`, this.fee('town.cleanse-affliction', 3, scar.hero.id), scar.hero.id);
    // The lowest Level first: the average of the party is rounded down.
    const pupil = [...core].filter((m) => !this.off(`town.train|${m.hero.id}`) && m.hero.lvl < MAX_LEVEL && trainingCost(DB, m.hero.lvl, m.hero.lvl + 1) + (this.rival || m.hero.lvl < 2 ? 0 : SOLO.purse * m.hero.lvl) <= p.coins && this.pays(m)).sort((a, b) => a.hero.lvl - b.hero.lvl || this.force(b) - this.force(a))[0];
    // The Monsters come in bands of two Levels (9.8): the second Level of a band pays more for the same fight, and is worth more than a clean bill of health. Into the next band everybody goes together.
    const rise = pupil && !this.rival ? core.filter((m) => m.hero.lvl <= pupil.hero.lvl).reduce((c, m) => c + trainingCost(DB, m.hero.lvl, m.hero.lvl + 1), 0) : 0;
    if (pupil && (this.rival || pupil.hero.lvl % 2 || pupil.hero.lvl < t.apl || rise * SOLO.leap <= p.coins)) add('town.train', !this.rival ? (pupil.hero.lvl % 2 ? 84 : 62) : n === 0 ? 60 : 62, `${pupil.hero.name} is ready for Level ${pupil.hero.lvl + 1}, and a stronger party earns more.`, trainingCost(DB, pupil.hero.lvl, pupil.hero.lvl + 1), pupil.hero.id);
    const x = this.trade();
    if (x) out.push(x);
    // With nobody to send, there is no next adventure to prepare.
    if (left > 0 && (core.length || this.rival)) {
      if (!p.x.contract) add('town.accept-contract', 10 + 2 * t.apl, 'It costs no Coins, and it pays if its term is met.');
      const s = this.surplus();
      if (this.fence(s) >= 2) add('town.appraise-and-fence', 12 + this.fence(s), `The fence pays well for the ${itemName(DB, s[0].it)}.`);
      if (!p.next.some((y) => y.ent === 'town.map-room')) add('town.map-room', this.rival || this.c.past.length < 4 ? 5 : 13 + 2 * t.apl, this.rival ? 'Whoever knows the ground chooses where to stand.' : 'Two adventures to choose from are better than one.');
      const fine = this.fine();
      if (fine) add('town.masterwork-upgrade', 18, `Masterwork makes the ${itemName(DB, fine.it)} better for good.`, fine.price, fine.id);
      const lore = this.lore();
      if (lore) add('town.research-power', 17, `${lore.m.hero.name} can learn ${this.k.name(lore.id)}.`, lore.price, lore.m.hero.id);
      const quill = this.style === 'hexers' ? this.quill() : null;
      if (quill) add('town.scribe-scroll', 6, `${quill.m.hero.name} writes down what the party will want twice.`, quill.price, quill.m.hero.id);
      const hand = this.hire();
      if (hand) add('hire', 23, `Another pair of hands helps, and ${hand.name} will follow this party.`, hand.cost, hand.id);
      const wish = this.wish();
      if (wish) add('town.commission-rare-item', 14, `${wish.m.hero.name} would be better off with the ${itemName(DB, wish.it as ItemInst)}.`, 0, itemId(wish.it));
    }
    // With nobody alive a return or a recruit comes before all else but the last stone of a race: a sale may help to pay for it, and nothing else is bought.
    const vital = (j: Job): boolean => !!p.heroes.length || j.act === 'town.resurrection' || j.act === 'town.recruit-hero' || !!j.key?.startsWith('sell:') || (this.rival && n === 4 && j.act.startsWith('comp.'));
    return out.filter((j) => vital(j) && !this.off(keyOf(j))).sort((a, b) => b.v - a.v || (a.act < b.act ? -1 : 1));
  }
  /** The next Component: first what the style wants, then what is useful to anybody. */
  component(): string | null {
    const mages = this.core.filter((m) => tradOf(m.hero)).length, late = this.apl >= 8;
    const l = [...new Set([...this.lean.comps, ...COMPS])].map((x) => `comp.${x}`).filter((x) => !this.p.comps.includes(x) && this.q.options.every((o) => o.id !== x || !/is not built/.test(o.no ?? '')));
    // The Arcanum is for casters, and the Barracks are for those who still have much to learn.
    const v = (x: string, i: number): number => i + (x === 'comp.the-arcanum' && mages < 2 ? 9 : 0) + (x === 'comp.the-barracks' && late ? 9 : 0) + this.luck(x, 3) / 2;
    return l.map((x, i) => ({ x, v: v(x, i) })).sort((a, b) => a.v - b.v)[0]?.x ?? null;
  }
  fine(): { id: string; it: Gear; price: number } | null {
    for (const m of this.core) for (const [i, it] of (m.hero.items as Gear[]).entries()) if (it.slot && isMundane(it) && /^(wpn|arm|shd)\./.test(it.e) && !it.issue) {
      const price = priceOf({ e: it.e, qual: [`qual.${it.e.startsWith('wpn.') ? 'w' : 'a'}.masterwork`] }) - priceOf(it);
      if (price > 0 && price <= this.spare(12)) return { id: `${m.hero.id}:${i}`, it, price };
    }
    return null;
  }
  /** The most wanted Power that a caster may learn now, and can pay for. */
  lore(): { m: Member; id: string; price: number } | null {
    for (const m of this.core) {
      if (!tradOf(m.hero) || this.p.town!.used[`spire:${m.hero.id}`]) continue;
      const l = powerOptions(DB, m.hero.cls, m.hero.lvl, m.hero.powers).filter((o) => !o.no && DB.powers.get(o.id).tier <= 3).map((o) => ({ id: o.id, price: 6 * DB.powers.get(o.id).tier ** 2 })).filter((o) => o.price <= this.spare(15));
      const want = model(m.hero, this.style ?? undefined).hero.powers, x = l.filter((o) => want.includes(o.id)).sort((a, b) => b.price - a.price)[0];
      if (x) return { m, ...x };
    }
    return null;
  }
  quill(): { m: Member; id: string; price: number } | null {
    for (const m of this.core) {
      if (m.hero.items.filter((x) => x.e.startsWith('scr.')).reduce((n, x) => n + x.q, 0) + this.p.storage.filter((x) => x.e.startsWith('scr.')).length > 1) continue;
      const s = DB.scrolls.all.filter((x) => x.tier <= 2 && x.cost && (x.power ?? []).some((y) => m.hero.powers.includes(y) && DB.powers.get(y).tier === x.tier && /^(arcane|divine)$/.test(DB.powers.get(y).trad))).map((x) => ({ id: x.id, price: Math.ceil((x.cost! * 60) / 100) })).filter((x) => x.price <= this.spare(8)).sort((a, b) => b.price - a.price)[0];
      if (s) return { m, ...s };
    }
    return null;
  }
  /** A Hireling whom somebody can command, and for whom there is a place in the next adventure. */
  hire(): { id: string; name: string; cost: number } | null {
    const heroes = this.core.map((m) => m.hero), lim = hirelingLimit(DB, heroes.length).max, own = this.p.hirelings;
    if (own.length >= Math.min(lim, 1 + this.p.comps.length)) return null;
    const ok = hireList(DB).filter((x) => x.cost <= this.spare(30) && !own.some((y) => y.entry === x.id)).filter((x) => { const to = this.command([...own, { id: 'new', entry: x.id, name: x.name }]); return !!to.new; });
    const want = this.lean.crew.map((x) => ok.find((y) => y.id === x)).find(Boolean) ?? ok.filter((x) => x.cost >= 30).sort((a, b) => b.cost - a.cost)[0];
    return want ?? null;
  }
  /** Who commands whom, as many as may come. */
  command(l: Party['hirelings']): Record<string, string> {
    const heroes = this.core.map((m) => m.hero), to: Record<string, string> = {};
    for (const x of l) { const h = heroes.find((y) => !deployNo(DB, heroes, [...l.filter((z) => to[z.id]), x], { ...to, [x.id]: y.id })); if (h) to[x.id] = h.id; }
    return to;
  }
  /** A special item that makes a real difference to somebody. */
  wish(): { m: Member; it: Gear } | null {
    if (this.p.x.commission || this.race) return null;
    let best: { v: number; m: Member; it: Gear } | null = null;
    for (const w of stock(this.p.town!.apl)) if (w.how === 'commission' && w.item.e.startsWith('itm.') && w.cost! * 4 <= this.p.coins) for (const m of this.core) { const v = gain(m.hero, { ...w.item, q: 1 }); if (v >= 2 && v * 12 >= w.cost! && (!best || v > best.v)) best = { v, m, it: { ...w.item, q: 1 } }; }
    return best;
  }
  /** Free orders that come before everything else. */
  free(): Said | null {
    const p = this.p, ok = (o: Order): boolean => !!this.q.orders?.includes(o.order) && ORDERS[o.order].no(this.k, p.side, o) === null, say = (o: Order, why: string, key = 'gear'): Said | null => (!this.off(key) && ok(o) ? { answer: o, why, key } : null);
    for (const g of p.goods) {
      const two = g.pair ? p.goods.find((x) => x !== g && x.ent === g.ent) : undefined, x = two ? say({ order: 'sell', id: g.id, pair: 1 }, `Two of them together are worth more: the ${g.name} goes to a buyer.`, 'goods') : g.n && !g.luck ? say({ order: 'sell', id: g.id }, `The ${g.name} is worth Coins now, and nothing on the road.`, 'goods') : null;
      if (x) return x;
    }
    for (const v of p.vets) if (!v.comp) for (const comp of p.comps) { const x = say({ order: 'assign', hero: v.id, comp }, `${v.name} knows more about ${this.k.name(comp)} than anybody.`, 'assign'); if (x) return x; }
    const h = this.hand(), x = h && say(h.order, h.why);
    if (x) return x;
    // 15179: a Retirement Payout can be the last stone of the Stronghold.
    const need = this.price() - p.coins, t = p.town;
    if (this.rival && t && !t.used.build && !t.used.retire && t.tap > 0 && p.comps.length === 4 && need > 0 && p.heroes.length > 1) {
      const pay = (m: Member): number => DB.campaignTables.retirement.find((y) => y.level === m.hero.lvl)!.coins, m = [...p.heroes].filter((y) => pay(y) >= need).sort((a, b) => pay(a) - pay(b))[0];
      if (m) return say({ order: 'retire', hero: m.hero.id }, `The payout of ${m.hero.name} is all that the fifth Component still needs.`, 'retire');
    }
    return null;
  }
  /** Who could still be bought while the party is short of Heroes, though the plan leaves it to the player: a life, or a recruit. */
  owed(): string | null {
    const p = this.p, price = this.fee('town.recruit-hero', 10, ''), act = 'town.resurrection';
    if (p.heroes.length >= Math.max(this.size, this.c.size)) return null;
    const m = this.has(act) ? p.dead.map((d) => d.m).filter((x) => !this.k.raiseNo(p.side, x.hero.id)).map((x) => ({ x, n: this.fee(act, DB.town.get(act).cost!.coins! * x.hero.lvl, x.hero.id) })).filter((y) => y.n <= this.cash).sort((a, b) => b.n - a.n)[0] : undefined;
    const l = [...(m ? [`bring back ${m.x.hero.name} for ${m.n}c`] : []), ...(this.has('town.recruit-hero') && price <= p.coins ? [`sign on a recruit for ${price}c`] : [])];
    return l.length ? `${p.heroes.length ? 'The party is short of a Hero' : 'Nobody is left to send'}, and the Treasury can still ${l.join(', or ')}.` : null;
  }
  town(): Said {
    const x = this.free();
    if (x) return x;
    const j = this.jobs().find((y) => y.price <= (y.act.startsWith('comp.') || y.act === 'town.train' || y.act === 'town.recruit-hero' ? this.p.coins : this.cash) && this.has(y.act));
    return j ? { answer: j.act, why: j.why, key: keyOf(j) } : { answer: 'end', why: this.owed() ?? (this.race ? 'Every Coin is kept for the Stronghold.' : this.p.town?.tap ? 'Nothing else in Town is worth the Coins today.' : 'No TAP is left, and nothing else is worth the Coins today.') };
  }

  /* ------------------------------------------------------------- every question */

  /** The Hero whom the plan is about, or else the best of those who are possible. */
  aim(why: string): Said {
    const j = this.jobs().find((x) => x.act === this.q.ent), id = j?.on && this.has(j.on) ? j.on : null;
    if (id) return { answer: id, why: j!.why };
    if (!this.open.length) return { answer: 'back', why: 'None of this is possible after all.' };
    const m = this.top((o) => { const x = this.m(o.id); return x ? this.force(x) : 0; });
    return { answer: m.id, why };
  }
  /** Answers one question of a new Level as the builder would have. */
  level(): Said {
    const [lvl, id] = this.q.key.split(/:(.*)/s), m = this.p.heroes.find((x) => this.q.title.startsWith(`${x.hero.name}, Level`))!, a = model(m.hero, this.style ?? undefined), own = a.gains[Number(lvl) - 2]?.[id] ?? [];
    const need = this.q.min ?? 1, max = this.q.max ?? need, all = [...own, ...a.gains.flatMap((g) => g[id] ?? []), ...a.hero.talents, ...a.hero.powers], out: string[] = [];
    if (need === 0) { const x = own.find((y) => this.has(y)); return { answer: x ? [x] : [], why: x ? `${m.hero.name} has outgrown ${this.k.name(x)}.` : `${m.hero.name} gives up nothing that they know.` }; }
    if (id === 'gen.weapon-specialist') { const w = this.weapon(m.hero), x = this.open.find((o) => o.id === w); if (x) return { answer: x.id, why: `${m.hero.name} specializes in what they carry.` }; }
    for (const x of [...all, ...this.open.map((o) => o.id)]) if (out.length < max && this.has(x) && !out.includes(x)) out.push(x);
    return { answer: out, why: `It is what a ${DB.classes.get(m.hero.cls).name} like ${m.hero.name} needs next.` };
  }
  weapon(h: HeroRecord): string { const it = h.items.find((x) => x.slot === 'main' || x.slot === 'both'), w = it && gear(DB).weapon(it); return !w ? 'blunt' : w.traits.includes('ranged') ? 'ranged' : w.dice[0]?.type ?? 'blunt'; }
  /** A new Hero: what the party lacks, and what the style is after. */
  create(): Said {
    const has = this.p.heroes.map((m) => rolesOf(m.hero)), want = this.style ? STYLES[this.style].needs : {}, all = callings(), cls = [...new Set(all.map((x) => x.cls))];
    const v = (r: Roles): number => {
      let n = 0;
      for (const y of ['melee', 'ranged', 'guard'] as const) if (r[y] > 1 && !has.some((x) => x[y] > 1)) n += 8;
      if ((r.heal > 1 || r.control > 1) && !has.some((x) => x.heal > 1 || x.control > 1)) n += 8;
      for (const y in want) n += want[y as keyof Roles]! * r[y as keyof Roles] * 0.8;
      return n;
    };
    // The builder draws one of the ways to play the class, and the more it suits the style, the likelier.
    const fit = (x: Roles): number => 4 + Object.entries(want).reduce((n, [y, w]) => n + w! * x[y as keyof Roles], 0) ** 2, mean = (x: string): number => { const of = all.filter((y) => y.cls === x); return of.reduce((n, y) => n + v(y.roles) * fit(y.roles), 0) / of.reduce((n, y) => n + fit(y.roles), 0); };
    const l = cls.map((x) => ({ x, v: mean(x) - (this.p.heroes.some((m) => m.hero.cls === x) ? 12 : 0) + this.luck(`${this.q.n}${x}`, 12) })).sort((a, b) => b.v - a.v)[0];
    const name = DB.classes.get(l.x).name;
    return { answer: { draft: { quick: { cls: l.x, ...(this.style ? { style: this.style } : {}) } } }, why: `The party can use ${/^[AEIOU]/.test(name) ? 'an' : 'a'} ${name}.` };
  }
  /** One of the Active Party, for good or ill. */
  who(): Said {
    const l = after(this.q.ent), x = l[0], all = this.q.options.map((o) => this.m(o.id)).filter((m): m is Member => !!m), name = (id: string): string => this.m(id)!.hero.name;
    if (/^Who carries/.test(this.q.title)) { const o = this.top((y) => -this.load(this.m(y.id)!)); return { answer: o.id, why: `${name(o.id)} has the most room in the pack.` }; }
    if (x?.o === 'check') { const i = ABILITY.indexOf(x.ab), o = this.top((y) => sheet(DB, this.m(y.id)!.hero).ab[i] * 10 + (this.m(y.id)!.now?.luck ?? 0)); return { answer: o.id, why: `${name(o.id)} has the best ${x.ab} for it.` }; }
    const bad = l.length ? good(l, this.style) < 0 : false, need = this.q.min ?? 1, max = this.q.max ?? need, luck = x?.o === 'next' && x.x.k === 'luck';
    const ids = this.open.map((o) => o.id).sort((a, b) => { const v = (id: string): number => { const m = this.m(id)!; return bad ? sheet(DB, m.hero).hp * 10 : this.force(m) * 10 + (luck && id === this.p.leader ? 40 : 0); }; return v(b) - v(a); }).slice(0, bad ? need : Math.max(1, max));
    return { answer: ids, why: !ids.length || !all.length ? 'Nobody has to do it.' : bad ? `${name(ids[0])} can bear it best.` : `${name(ids[0])} will make the most of it.` };
  }
  answer(): Said {
    const q = this.q, one = (id: string, why: string): Said => ({ answer: id, why }), coins = (o: Option): number => Number(/(\d+)c\b(?!.*\d+c\b)/.exec(o.note ?? o.label)?.[1] ?? 0);
    if (q.k === 'draft') return this.create();
    switch (q.at) {
      case 'leader': { const o = this.top((x) => { const h = sheet(DB, this.m(x.id)!.hero); return h.init * 10 + this.m(x.id)!.hero.lvl; }); return one(o.id, `${o.label} gives the most to the Initiative roll.`); }
      case 'setup.outfit': { const x = this.free(); return x ?? one('ready', 'Everybody has what they can carry and use.'); }
      case 'party': {
        const max = q.max ?? 1, n = Math.max(q.min ?? 1, Math.min(max, this.size)), l = this.core.map((m) => m.hero.id).slice(0, n), out = this.p.heroes.filter((m) => !l.includes(m.hero.id));
        return { answer: l, why: out.length ? `${out[0].hero.name} stays behind: the others are the stronger party.` : 'Everybody is needed.' };
      }
      case 'hireling': { const o = this.open.find((x) => x.id !== 'none'); return o ? one(o.id, `${o.label} can command them, and nobody is paid to stay at home.`) : one('none', 'Nobody has a hand free for them.'); }
      case 'goods': { const o = this.open.filter((x) => x.id !== 'none').sort((a, b) => this.force(this.m(b.id)!) - this.force(this.m(a.id)!))[0]; return o ? one(o.id, `${o.label} will need the luck most.`) : one('none', 'Everybody carries one already.'); }
      case 'finale': {
        // It is the last battle either way (11.5.4), so nobody goes there wounded who could be healed first.
        const weak = this.k.crew(this.p.side).find((m) => m.hero.wounds > 0 && this.p.coins >= 6 * m.hero.lvl);
        const green = this.k.crew(this.p.side).find((m) => m.hero.lvl < MAX_LEVEL);
        if (green && !weak) return one('no', `${green.hero.name} has one more Level to learn before the last battle.`);
        return weak || !this.has('yes') ? one('no', weak ? `${weak.hero.name} has to see the Chapel first.` : 'It is not possible yet.') : one('yes', 'The Stronghold stands, and the party is as ready as it will ever be.');
      }
      case 'climate': if (!this.rival) {
        // Back to where it went well, and now and then somewhere new.
        const n = (id: string): number => this.c.past.filter((x) => x.climate === id).length, o = this.top((x) => (x.id === 'roll' ? -1 : this.fared((y) => y.climate === x.id, 0.45, 2) + 0.12 / Math.sqrt(1 + n(x.id)) + this.luck(x.id, 100) / 2000));
        return one(o.id, n(o.id) ? `The party has fared better in ${o.label} than elsewhere.` : `Nobody has tried ${o.label} yet, and it may be kinder.`);
      } else { const was = this.c.past[this.c.past.length - 1]?.climate, o = this.top((x) => (x.id === 'roll' || x.id === was ? -1 : this.luck(x.id, 100))); return one(o.id, was ? `The party has just come from elsewhere, and ${o.label} has not been picked clean.` : `${o.label} is as good a place to begin as any.`); }
      case 'scenario': if (!this.rival) {
        const o = this.top((x) => (x.id === 'roll' ? -1 : this.fared((y) => y.scenario === x.id, 0.4, 1) + this.luck(x.id, 50) / 1000)), seen = this.c.past.some((x) => x.scenario === o.id);
        return one(o.id, seen ? `The party knows its way around ${o.label}.` : `Whatever waits in ${o.label}, it is better than what the party knows of the other.`);
      } else { const was = this.c.past.map((x) => x.scenario), o = this.top((x) => (x.id === 'roll' ? -1 : this.luck(x.id, 50) - 60 * Number(was.slice(-6).includes(x.id)))); return one(o.id, `The party has not fought over ${o.label} of late.`); }
      case 'boss': { const o = this.top((x) => -(DB.monsters.find(bossOf(x.id))?.hp ?? 999)); return one(o.id, `${o.label} is the one that can be brought down soonest.`); }
      case 'weather': {
        const harm = (id: string): number => { const x = String(DB.weather.find(id)?.effect ?? ''); return (x.match(/HP loss|damage|Disadvantage|must pass|reduced|Difficult/g) ?? []).length; };
        if (this.has('yes')) { const w = DB.weather.all.find((x) => q.title.includes(x.name)); return harm(w?.id ?? '') > 1 ? one('yes', 'Almost anything is better than this sky.') : one('no', 'It could be much worse.'); }
        const o = this.top((x) => -harm(x.id)); return one(o.id, `${o.label} does the least harm.`);
      }
      case 'armoury': { const o = this.top((x) => { if (x.id === 'none') return -99; const [id, i] = x.id.split(':'), m = this.m(id)!, r = rolesOf(m.hero), it = m.hero.items[Number(i)]; return m.hero.lvl * 2 + (it.e.startsWith('wpn.') ? r.melee + r.ranged + (this.style === 'shieldwall' ? 0 : 3) : r.guard * 2); }); return one(o.id, `It will do the most good there: ${o.label}.`); }
      case 'journey': { const o = this.top((x) => good(JOURNEYS[x.id] ?? [], this.style) + this.luck(x.id, 10) / 20); return one(o.id, `${o.label} is the kinder way home.`); }
      case 'journey.objective': { const o = this.top((x) => -coins(x)); return one(o.id, `Of all that was carried out, the ${o.label} is worth the least.`); }
      case 'outcome.who': case 'lasting': return this.who();
      case 'outcome.luck': return one('yes', 'Luck does not keep until the next adventure.');
      case 'outcome.pay': return this.has('pay') ? one('pay', 'It is worth more than that.') : one('no', 'There are no Coins for it.');
      case 'outcome.choice': {
        const l = [...(JOURNEYS[q.ent ?? ''] ?? []), ...(EVENTS[q.ent ?? ''] ?? [])].find((x): x is Extract<Out, { o: 'choice' }> => x.o === 'choice' && x.title === q.title), o = this.top((x) => { const y = l?.of[Number(x.id)]; return y ? good(y.do ?? [], this.style) - (y.cost ?? 0) : -Number(x.id); });
        return one(o.id, `It costs the party the least: ${o.label}.`);
      }
      case 'outcome.buy': {
        const dry = this.core.some((m) => !m.hero.items.some((x) => x.e === POTION)), o = this.top((x) => (x.id === 'none' ? 0 : coins(x) > this.p.coins * 0.3 || this.race ? -1 : (x.id === POTION ? (dry ? 9 : 3) : x.id === 'pet.pack-mule' ? (this.style === 'coinhounds' ? 6 : -1) : this.lean.goods.includes(x.id) ? 5 : /healing/.test(x.id) ? 4 : -1)));
        return o.id === 'none' ? one('none', 'Nothing here is worth the Coins.') : one(o.id, `A ${o.label} at this price is a bargain.`);
      }
      case 'crew.room': {
        const cost = (e?: string): number => hireList(DB).find((x) => x.id === e)?.cost ?? 0, l = this.open.filter((x) => x.id !== 'none'), o = l.length ? this.top((x) => -cost(x.ent), l) : null, gift = hireList(DB).find((x) => q.title.includes(`for the ${x.name}?`));
        return o && gift && cost(o.ent) < gift.cost ? one(o.id, `The ${gift.name} is worth more to the party.`) : one('none', 'Everybody on the roster is worth more than a stranger.');
      }
      case 'town.act': return this.town();
      case 'town.shop': { const x = this.trade(); return x && this.has(x.id) ? { ...one(x.id, x.why), key: x.key ?? x.id } : one('none', 'The rest of the hall holds nothing for this party.'); }
      case 'town.rate': { const o = this.top((x) => coins(x) - (x.id === 'merchant' ? 1.5 : 0)); return one(o.id, 'It is the best price for it.'); }
      case 'town.price': { const o = this.top((x) => -coins(x)); return one(o.id, 'Nobody pays more than they have to.'); }
      case 'town.purse': return this.has('vault') ? one('vault', 'The Vault Reserve is lost at the end of the Town Phase, and the Treasury is not.') : one(this.open[0].id, 'It has to be paid.');
      case 'town.fence': { const l = this.surplus().filter((x) => this.has(x.id)).slice(0, q.max ?? 2); return l.length ? { answer: l.map((x) => x.id), why: `Nobody needs the ${l.map((x) => itemName(DB, x.it)).join(' or the ')}, and nobody else pays this much.` } : { answer: 'back', why: 'There is nothing to part with.' }; }
      case 'town.hero': return this.aim(q.ent === 'town.train' ? 'The strongest gains the most from it.' : 'The party needs this Hero most.');
      case 'town.to': { const a = this.p.town!.apl, l = this.open.filter((x) => Number(x.id) <= Math.max(a, 2)), o = l[l.length - 1] ?? this.open[0]; return one(o.id, 'Whoever joins late has to catch up.'); }
      case 'town.level': return this.level();
      case 'town.injury': { const o = this.open.length ? this.top((x) => { const m = this.m(x.id.split('|')[0])!; return this.force(m) + (this.core.includes(m) ? 100 : 0); }) : null; return o ? one(o.id, 'It costs more in battle than in the Chapel.') : one('back', 'There are no Coins for it.'); }
      case 'town.scroll': { const s = this.quill()?.id, o = s && this.has(s) ? this.open.find((x) => x.id === s)! : this.open.length ? this.top(coins) : null; return o ? one(o.id, `The ${o.label} is the one worth having twice.`) : one('back', 'There are no Coins for ink.'); }
      case 'town.power': case 'town.talent': case 'town.pick': {
        const m = this.p.heroes.find((x) => q.title.includes(` ${x.hero.name} `)), want = m ? model(m.hero, this.style ?? undefined).hero : null, l = this.open, need = q.min ?? 1;
        if (l.length < need) return one('back', 'There are no Coins for it.');
        const v = (o: Option): number => (want?.powers.includes(o.id) || want?.talents.includes(o.id) ? 50 : 0) + 5 * (DB.powers.find(o.id)?.tier ?? 0) + this.luck(o.id, 5), out = [...l].sort((a, b) => v(b) - v(a)).slice(0, need);
        return { answer: out.map((o) => o.id), why: `${out[0].label} is what the party lacks.` };
      }
      case 'town.forget': case 'town.untrain': {
        const l = this.open.filter((o) => o.id !== 'none');
        if (l.length < (q.min ?? 1)) return this.has('none') ? one('none', 'That is enough.') : one('back', 'There is nothing to give up.');
        const out = [...l].sort((a, b) => (DB.powers.find(a.id)?.tier ?? 0) - (DB.powers.find(b.id)?.tier ?? 0) || this.luck(a.id, 9) - this.luck(b.id, 9)).slice(0, q.min ?? 1);
        return this.has('none') ? one('none', 'One change is enough.') : { answer: out.map((o) => o.id), why: `${out[0].label} is of the least use.` };
      }
      case 'town.hire': { const h = this.hire()?.id, o = h && this.has(h) ? this.open.find((x) => x.id === h)! : null; return o ? one(o.id, `The ${o.label} suits the way this party fights.`) : one('back', 'Nobody here is worth the Coins.'); }
      case 'town.commission': { const w = this.wish(), id = w && itemId(w.it); return id && this.has(id) ? one(id, `${w!.m.hero.name} would be better off with it.`) : one('back', 'Nothing on the list is worth the wait.'); }
      case 'town.upgrade': {
        const l = this.open.filter((o) => { const m = this.m(o.id.split(':')[0]); return m && this.core.includes(m) && m.hero.items[Number(o.id.split(':')[1])]?.slot && coins(o) <= this.spare(12); });
        return l[0] ? one(l[0].id, 'A finer edge or a better buckle is there for good.') : this.has('none') ? one('none', 'One is enough for today.') : one('back', 'It is not worth the Coins.');
      }
      default: { const a = fallback(this.c); return { answer: a, why: 'Any answer is as good as another.' }; }
    }
  }
}

/** The answer of the party that is asked. It never leaves a question open, and it never answers for the other party or for a battle. */
export function decide(c: Campaign, o: Mind): Said {
  if (!c.ask || c.ask.k === 'battle') throw new Error('There is nothing to answer between the battles.');
  const s = new Seat(c, o), x = s.answer(), no = c.ask.k === 'draft' ? null : check(s.c, x.answer);
  if (!no) return x;
  MISSED.push(`${c.ask.at}: ${JSON.stringify(x.answer)}: ${no}`);
  if (MISSED.length > 50) MISSED.shift();
  return { answer: s.c.ask!.back && !s.open.length ? 'back' : fallback(s.c), why: 'What it had in mind is not possible, so it takes the safest way.' };
}
/** Its own answers that were not legal, for tests and simulations: there should be none. */
export const MISSED: string[] = [];
