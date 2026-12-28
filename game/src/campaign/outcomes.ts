// Runs the vocabulary of types.ts (Out): what Journeys, Expedition events, contracts, and Components do.
import { emptyState, parties } from '../engine/setup.ts';
import { checkOdds, type CheckArgs } from '../engine/flow.ts';
import { G } from '../engine/core.ts';
import type { Ability, MapData, Side } from '../engine/types.ts';
import { itemName } from '../setup/create.ts';
import { rollTable, tierOf, treasureRoll, wares } from '../scenarios/treasure.ts';
import { setTables } from '../scenarios/data.ts';
import { DB, defOps, K, NotBuilt, part, WAIT, type Handler } from './core.ts';
import { LEFT_BEHIND } from '../data/adapter.ts';
import type { Frame, From, Gear, Member, Next, Out, TownMod } from './types.ts';

/** The custom hook: { o: 'custom', fn: 'name', v }. A hook is a handler as in core.ts. f.v has side, ent, that, and x.v. */
export const HOOKS: Record<string, Handler> = Object.create(null);

const CONSUMABLE = /^(pot|psn|scr)\./;
/** 3467: also gear that its use hangs, places, throws, or drives in. */
export const isConsumable = (e: string): boolean => CONSUMABLE.test(e) || !!DB.gear.find(e)?.consumable || LEFT_BEHIND.has(e);
/** Not magical, not a consumable, and not named treasure: weapons, armour, shields without a quality, and gear. */
export const isMundane = (it: Gear): boolean => /^(wpn|arm|shd|gear)\./.test(it.e) && !it.qual?.length && !it.plus && !isConsumable(it.e);
/** Bought at `pct` percent: rounded up (15151). */
export const cut = (price: number, pct: number): number => Math.ceil((price * pct) / 100);

/** An empty board of 24" by 24". */
export function blank(): MapData { const w = 24, n = w * w; return { id: 'blank', w, h: w, type: new Uint8Array(n), tags: new Uint16Array(n), elev: new Int8Array(n), feat: new Int16Array(n).fill(-1), features: [], marks: {}, zones: {}, dark: false, climate: 'none' }; }
/** A place outside of any battle where the engine can be asked about these Heroes: unit i is hero i. Its dice are not used. */
function desk(l: readonly Member[]): G {
  const s = emptyState({ seed: 1, mode: 'pve', profile: 'core', scenario: 'none', size: Math.max(1, l.length) }, blank());
  parties(s, { parties: [{ side: 0, name: '', heroes: l.map((m) => m.hero), start: l.flatMap((m, u) => m.marks.map((x) => ({ k: 'rule' as const, u, r: x.r, ...(x.v ? { v: x.v } : {}) }))) }] });
  return new G(s);
}
/** What this Hero adds to a Check, and whether it is rolled twice, as the engine sees it. The engine tells odds, so the bonus is read from where they change. */
/** The chance to pass such a Check against 12, in percent. */
export function chanceOf(c: { n: number; mode: string }): number {
  if (c.mode === 'auto') return 100;
  const p = Array.from({ length: 20 }, (_, i) => i + 1).filter((r) => r === 20 || (r !== 1 && r + c.n >= 12)).length;
  return Math.round(c.mode === 'normal' ? p * 5 : c.mode === 'dis' ? (p * p) / 4 : (400 - (20 - p) * (20 - p)) / 4);
}
export function checkOf(m: Member, ab: Ability, ent: string): { n: number; mode: 'normal' | 'adv' | 'dis' | 'auto' } {
  const g = desk([m]), odds = (b: number): number => checkOdds(g, { u: 0, ab, kind: 'check', why: 'Journey', ent, bonus: [{ n: b, why: '' }] } satisfies CheckArgs), low = odds(-200);
  if (low === 400) return { n: 0, mode: 'auto' };
  // At the worst only a natural 20 passes: 20 of 400, 39 with Advantage, and 1 with Disadvantage. One more than that needs a 19.
  let b = -60;
  while (odds(b) === low) b++;
  return { n: -7 - b, mode: low === 20 ? 'normal' : low > 20 ? 'adv' : 'dis' };
}

type V = { side: Side; ent: string; from: From; that: string[] | null };
const RUN: { [T in Out['o']]: (k: K, f: Frame, x: Extract<Out, { o: T }>, v: V) => typeof WAIT | void } = {
  coins(k, _f, x, v) { k.coins(v.side, k.num(v.side, x.n, k.name(v.ent), v.ent), x.why ?? k.name(v.ent), v.ent); },
  item(k, _f, x, v) {
    const it: Gear = x.table ? desked(k, v, (g) => rollTable(g, x.table!)) : { e: x.e!, q: x.q ?? 1 };
    k.give(v.side, it, k.name(v.ent), v.ent);
  },
  treasure(k, _f, x, v) {
    for (let i = 0; i < (x.n ?? 1); i++) {
      const h = desked(k, v, (g) => treasureRoll(g, 0, tierOf(k.apl(v.side)), x.mode ?? 'normal'));
      k.coins(v.side, h.coins, `${k.name(v.ent)}: treasure`, v.ent);
      for (const it of h.items) k.give(v.side, it, `${k.name(v.ent)}: treasure`, v.ent);
    }
  },
  who(k, f, x, v) {
    const l = k.crew(v.side), n = Math.min(x.n ?? 1, l.length), set = (ids: string[]): void => { k.below(f).v.that = ids; };
    if (x.how === 'all' || !l.length) return set(l.map((m) => m.hero.id));
    if (x.how === 'random') { const left = l.map((m) => m.hero), out: string[] = []; while (out.length < n) out.push(left.splice(k.rd(left.map((h) => h.name), k.name(v.ent)), 1)[0].id); return set(out); }
    const a = k.ask(f, 'who', { side: v.side, at: 'outcome.who', title: x.why ?? `${k.name(v.ent)}: choose ${n > 1 ? `${x.upTo ? 'up to ' : ''}${n} Heroes` : 'a Hero'}.`, ent: v.ent, options: k.heroes(l), min: x.upTo ? 0 : n, max: n });
    return a ? set(a) : WAIT;
  },
  check(k, f, x, v) {
    const id = v.that?.[0];
    if (!id) return;
    const m = k.party(v.side).heroes.find((y) => y.hero.id === id);
    if (!m) return;
    if (f.v.ok === undefined) {
      // 15387: +1 on the next SPI Check to resist Frightened, wherever it is made: on the way home too (15345, 15451).
      const boons = k.party(v.side).boons, calm = x.ab === 'SPI' && x.fail?.some((y) => y.o === 'next' && y.x.k === 'cond' && y.x.c === 'frightened') ? boons.findIndex((b) => b.r === 'jny.pale-city.4' && b.hero === id) : -1;
      const c = checkOf(m, x.ab, v.ent), why = `${k.name(v.ent)}: ${x.ab} Check`;
      // 523 to 529: 12 or more passes, a natural 1 fails, and a natural 20 succeeds. 967: one Luck Point rolls it again, once.
      if (calm >= 0) c.n += 1;
      const go = (key: string): boolean => {
        const d = c.mode === 'normal' ? [k.roll(f, key, 20, why, v.ent)] : [k.roll(f, key, 20, why, v.ent), k.roll(f, `${key}+`, 20, why, v.ent)], r = c.mode === 'dis' ? Math.min(...d) : Math.max(...d), ok = r === 20 || (r !== 1 && r + c.n >= 12);
        if (k.first(f, `say.${key}`)) k.ev.push({ t: 'check', side: v.side, hero: id, ab: x.ab, ok, d, total: r + c.n, why, ent: v.ent });
        return ok;
      };
      let ok = c.mode === 'auto' || go('d');
      if (!ok && (m.now?.luck ?? 0) > 0) {
        const a = k.one(f, 'luck', { side: v.side, at: 'outcome.luck', title: `${m.hero.name} fails the ${x.ab} Check. Spend 1 Luck Point to roll it again?`, ent: 'rule.2-10', options: [{ id: 'yes', label: 'Spend 1 Luck Point', note: `${chanceOf(c)}% to pass. ${m.now!.luck} ${m.now!.luck === 1 ? 'Luck Point is' : 'Luck Points are'} left, and they are full again when the next adventure begins.` }, { id: 'no', label: 'Let it stand' }] });
        if (!a) return WAIT;
        if (a === 'yes') { if (k.first(f, 'paid')) m.now!.luck--; ok = go('luck'); }
      }
      if (calm >= 0) boons.splice(calm, 1);
      f.v.ok = ok;
    }
    if (!k.outs(f, 'then', (f.v.ok ? x.pass : x.fail) ?? [], v.ent, v.from)) return WAIT;
  },
  choice(k, f, x, v) {
    const coins = k.party(v.side).coins, a = k.one(f, 'pick', { side: v.side, at: 'outcome.choice', title: x.title, ent: v.ent, options: x.of.map((o, i) => ({ id: String(i), label: o.label, ...(o.cost ? { note: `${o.cost}c` } : {}), ...((o.cost ?? 0) > coins && !(f.v.did?.paid) ? { no: `That costs ${o.cost}c, and the Treasury holds ${coins}c.` } : {}) })) });
    if (!a) return WAIT;
    const o = x.of[Number(a)];
    if (o.cost && k.first(f, 'paid')) k.pay(v.side, o.cost, k.name(v.ent), v.ent);
    if (!k.outs(f, 'then', o.do ?? [], v.ent, v.from)) return WAIT;
  },
  wound(k, _f, x, v) { for (const id of v.that ?? []) if (k.party(v.side).heroes.some((m) => m.hero.id === id)) k.wound(v.side, id, x.n ?? 1, k.name(v.ent), v.ent); },
  injury(k, _f, x, v) {
    for (const id of v.that ?? []) {
      const h = k.party(v.side).heroes.find((m) => m.hero.id === id)?.hero;
      if (!h || h.injuries.includes(x.n)) continue;
      h.injuries.push(x.n);
      k.log(v.side, { k: 'injury', n: x.n, hero: id, name: h.name, why: k.name(v.ent), ent: v.ent });
    }
  },
  next(k, _f, x, v) {
    const y = x.x, own = y.k === 'hp' || y.k === 'luck' || y.k === 'cond' || (y.k === 'rule' && !y.all);
    // 15299: nobody is there to begin the adventure like that, so nothing is rolled either.
    if (own && v.that && !v.that.length) return;
    if (own && !v.that) throw new Error(`${v.ent}: "next" with ${y.k} needs a "who" before it`);
    const z = 'n' in y && typeof y.n === 'string' ? { ...y, n: k.num(v.side, y.n, k.name(v.ent), v.ent) } : y;
    for (const hero of v.that && y.k !== 'groups' ? v.that : [undefined]) later(k, v.side, { ent: v.ent, from: v.from, ...(hero && (own || y.k === 'fact') ? { hero } : {}), x: z } as Next);
  },
  town(k, _f, x, v) {
    const { that, ...m } = x.m;
    // Whoever has died of it needs nothing more in Town.
    const l = that ? (v.that ?? []).filter((id) => k.party(v.side).heroes.some((h) => h.hero.id === id)) : [undefined];
    if (!l.length) return;
    for (const hero of l) k.party(v.side).mods.push({ ...m, ent: v.ent, ...(hero ? { hero } : {}) } as TownMod);
    k.log(v.side, { k: 'mark', name: k.name(v.ent), why: 'For the next Town Phase', ent: v.ent });
  },
  lose(k, f, x, v) {
    const p = k.party(v.side), ok = (it: Gear): boolean => (x.what === 'consumable' ? isConsumable(it.e) : isMundane(it));
    // Carried: what the Heroes have in their packs, and what was brought out of this adventure (15299). Each piece is as likely as any other.
    const lists = x.from === 'storage' ? [{ l: p.storage, hero: undefined as string | undefined }] : [...k.crew(v.side).map((m) => ({ l: m.hero.items as Gear[], hero: m.hero.id as string | undefined })), { l: p.storage.filter((i) => i.road), hero: undefined }];
    const all = lists.flatMap(({ l, hero }) => l.filter((it) => !it.slot && ok(it)).map((it) => ({ it, hero, l: hero || x.from === 'storage' ? l : p.storage })));
    if (!all.length) return k.outs(f, 'none', x.none ?? [], v.ent, v.from) ? undefined : WAIT;
    const each = all.flatMap((y) => Array.from({ length: y.it.q }, () => y)), y = each[(f.v.pick ??= k.rd(each.map((z) => itemName(DB, z.it)), k.name(v.ent))) as number], name = itemName(DB, y.it);
    if (x.pay && p.coins >= x.pay) {
      const a = k.one(f, 'pay', { side: v.side, at: 'outcome.pay', title: `${k.name(v.ent)}: the ${name} would be lost.`, ent: v.ent, options: [{ id: 'pay', label: `Pay ${x.pay}c and keep it` }, { id: 'no', label: 'Let it go' }] });
      if (!a) return WAIT;
      if (a === 'pay') { k.pay(v.side, x.pay, k.name(v.ent), v.ent); return; }
    }
    k.gone(v.side, part(y.l, y.l.indexOf(y.it)), k.name(v.ent), v.ent, y.hero);
  },
  buy(k, f, x, v) {
    setTables(DB.raw as never);
    const p = k.party(v.side), l = wares(k.apl(v.side)).filter((w) => w.price !== null && x.tiers.includes(w.tier) && (x.what === 'potion' ? w.item.e.startsWith('pot.') : CONSUMABLE.test(w.item.e)));
    const a = k.one(f, 'what', { side: v.side, at: 'outcome.buy', title: `${k.name(v.ent)}: buy one item at ${x.pct}% of its price.`, ent: v.ent, options: [...l.map((w) => { const n = cut(w.price!, x.pct); return { id: w.item.e, label: itemName(DB, { ...w.item }), ent: w.item.e, note: `${n}c`, ...(n > p.coins ? { no: `It costs ${n}c, and the Treasury holds ${p.coins}c.` } : {}) }; }), { id: 'none', label: 'Buy nothing' }] });
    if (!a) return WAIT;
    if (a === 'none') return;
    const w = l.find((y) => y.item.e === a)!, crew = x.hero ? k.crew(v.side) : [], h = crew.length ? k.one(f, 'hero', { side: v.side, at: 'outcome.who', title: `Who carries the ${itemName(DB, w.item)}?`, ent: v.ent, options: k.heroes(crew) }) : '';
    if (h === null) return WAIT;
    k.pay(v.side, cut(w.price!, x.pct), `${k.name(v.ent)}: ${itemName(DB, w.item)}`, v.ent);
    k.give(v.side, { ...w.item, q: 1, ...(x.noSale ? { noSale: 1 as const } : {}) }, k.name(v.ent), v.ent, h || undefined);
  },
  custom(k, f, x, v) { const h = HOOKS[x.fn]; if (!h) throw new NotBuilt(`The hook "${x.fn}" of ${v.ent}`); return h(k, f); },
};
/** Asks the tables of src/scenarios for something, with the dice of the campaign. */
function desked<T>(k: K, v: V, f: (g: G) => T): T {
  setTables(DB.raw as never);
  const g = desk([]);
  g.roll = (d: number, why: string) => k.throw(d, why, v.ent);
  g.rd = (n: number, why: string, names?: string[]) => k.rd(names ?? Array.from({ length: n }, (_, i) => String(i + 1)), why);
  // 3476: no second copy of an artifact that the party controls already.
  const p = k.party(v.side);
  g.s.parties[0] = { side: 0, name: p.name, heroes: [], leader: -1, passed: false, coins: [], x: { owned: [...p.storage, ...p.heroes.flatMap((m) => m.hero.items)].map((i) => i.e) } };
  return f(g);
}
/** Puts something down for the next adventure of a party. */
export function later(k: K, side: Side, x: Next): void {
  k.party(side).next.push(x);
  k.log(side, { k: 'next', name: k.name(x.ent), why: 'For the next adventure', ent: x.ent, ...(x.hero ? { hero: x.hero } : {}) });
}
defOps({
  /** v: { side, l, ent, from, that, i }. */
  outs(k, f) {
    const l = f.v.l as Out[];
    if (f.v.i >= l.length) return;
    return k.push('out', { side: f.v.side, x: l[f.v.i++], ent: f.v.ent, from: f.v.from, that: f.v.that });
  },
  out(k, f) { const x = f.v.x as Out; return (RUN[x.o] as (k: K, f: Frame, x: Out, v: V) => typeof WAIT | void)(k, f, x, f.v as V); },
});
