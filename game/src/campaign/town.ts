// Phase 4 (11.2.4): the Town Phase. An action is one entry of ACTIONS and one handler, and its price goes through `toll`.
import type { Side } from '../engine/types.ts';
import { DB, defOps, K, NotBuilt, ROSTER_MAX, WAIT, type Handler } from './core.ts';
import { hireOption } from './crew.ts';
import './orders.ts';
import { best, perks, PERKS } from './perks.ts';
import type { Frame, Option } from './types.ts';

const TAP = 4;
export interface Action {
  /** Why it cannot be done now, besides the price, or null. */
  no: (k: K, side: Side) => string | null;
  /** f.v.side is the party. Choose first (questions with `back: 1`), then `toll`, and then do it. */
  run: Handler;
}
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
      const a = k.one(f, 'who', { side, at: 'town.hero', title: "Chirurgeon's Care: whose Wound?", ent: 'town.chirurgeons-care', back: 1, options: p.heroes.map((m) => { const h = m.hero, no = h.wounds ? cannot(k, side, 'town.chirurgeons-care', n * h.lvl, h.id) : `${h.name} has no Wound.`; return { id: h.id, label: h.name, note: `${n * h.lvl}c`, ...(no ? { no } : {}) }; }) });
      if (!a) return WAIT;
      const h = k.member(side, a).hero;
      if (!toll(k, f, 'town.chirurgeons-care', n * h.lvl, a)) return WAIT;
      h.wounds--;
      k.log(side, { k: 'wound', n: -1, hero: a, name: h.name, why: "Chirurgeon's Care", ent: 'town.chirurgeons-care' });
    },
  },
};
const placeOf = (act: string): string => DB.town.find(act)?.at ?? '';
const tapOf = (act: string): number => DB.town.find(act)?.tap ?? 1;
interface Cut { id: string; label: string; coins: number }
/** The ways to pay less for this action (15155): one reduction for one price. */
function cuts(k: K, side: Side, act: string, coins: number, hero?: string): Cut[] {
  const out: Cut[] = [];
  k.party(side).mods.forEach((m, i) => { if (m.k === 'off' && m.uses !== 0 && m.at.some((x) => x === act || x === placeOf(act)) && (!m.hero || m.hero === hero)) out.push({ id: `mod${i}`, label: k.name(m.ent), coins: Math.max(0, coins - m.n) }); });
  for (const { id, x } of perks(k, side)) for (const [i, y] of (x.cuts?.(k, side, act, coins, hero) ?? []).entries()) out.push({ id: `${id}${i}`, label: y.label, coins: Math.max(0, y.coins) });
  return coins ? out.filter((x) => x.coins < coins) : [];
}
const free = (k: K, side: Side, act: string, hero?: string): number => k.party(side).mods.findIndex((m) => m.k === 'free' && m.uses !== 0 && m.at.some((x) => x === act || x === placeOf(act)) && (!m.hero || m.hero === hero));
/** Why the party cannot pay for this action, or null. */
export function cannot(k: K, side: Side, act: string, coins: number, hero?: string): string | null {
  const p = k.party(side), tap = free(k, side, act, hero) >= 0 ? 0 : tapOf(act), least = Math.min(coins, ...cuts(k, side, act, coins, hero).map((x) => x.coins));
  return p.town!.tap < tap ? `It takes ${tap} TAP, and ${p.town!.tap} ${p.town!.tap === 1 ? 'is' : 'are'} left.` : least > p.coins ? `It costs ${least}c, and the Treasury holds ${p.coins}c.` : null;
}
/** Pays TAP and Coins for an action, once, and counts its use. The party chooses among several prices. False: return WAIT. */
export function toll(k: K, f: Frame, act: string, coins: number, hero?: string): boolean {
  if (f.v.did?.toll) return true;
  const side = f.v.side as Side, p = k.party(side), l = cuts(k, side, act, coins, hero), o = (id: string, label: string, n: number): Option => ({ id, label: `${label}: ${n}c`, ...(n > p.coins ? { no: `The Treasury holds ${p.coins}c.` } : {}) });
  const a = l.length ? k.one(f, 'price', { side, at: 'town.price', title: `${k.name(act)}: which price?`, ent: act, back: 1, options: [...l.map((x) => o(x.id, x.label, x.coins)), o('full', 'The full price', coins)] }) : 'full';
  if (!a) return false;
  const x = l.find((y) => y.id === a), i = free(k, side, act, hero), use = (n: number): void => { const m = p.mods[n]; if (m.uses !== undefined) m.uses--; };
  k.first(f, 'toll');
  k.pay(side, x?.coins ?? coins, x ? `${k.name(act)} (${x.label})` : k.name(act), act);
  if (x?.id.startsWith('mod')) use(Number(x.id.slice(3)));
  if (i >= 0) use(i); else p.town!.tap -= tapOf(act);
  p.town!.used[act] = (p.town!.used[act] ?? 0) + 1;
  return true;
}
const component = (k: K, side: Side): number => { const n = k.party(side).comps.length; return DB.campaignTables.componentCost.find((x) => x.done === n || (x.orMore && n >= x.done))!.cost; };

defOps({
  'town.open'(k, f) {
    const p = k.party(f.v.side), v = k.c.adv!;
    if (k.first(f, 'open')) {
      const fix = p.mods.flatMap((m) => (m.k === 'tap' ? [m.n] : [])), more = p.mods.reduce((n, m) => n + (m.k === 'more' ? m.n : 0), 0);
      // 3240: the APL of the party that completed the adventure, for the whole phase.
      p.town = { tap: (fix.length ? Math.min(...fix) : TAP) + more + best(k, p.side, 'tap', 0), apl: v.apl[p.side], reserve: best(k, p.side, 'reserve', 0), used: {} };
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
    const a = k.one(f, 'act', { side, at: 'town.act', title: `The Town Phase: ${t.tap} TAP left.`, ent: 'rule.11-2-4', options: [...options, { id: 'end', label: 'Leave Town' }], orders: ['gear', 'retire', 'dismiss', 'sell'] });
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
  /** Unspent TAP and what was good for this Town Phase alone are gone. */
  'town.close'(k, f) { const p = k.party(f.v.side); p.mods = []; delete p.town; },
  /** 15657: after both Town Phases. A solo campaign goes on to its Finale instead (15797). */
  triumph(k) {
    if (!k.rival) return;
    const won = k.c.parties.filter((p) => new Set(p.comps).size >= 5).map((p) => p.side);
    if (won.length) return k.end(won, won.length > 1 ? 'Both parties complete their fifth Component: a shared Triumph.' : `${k.party(won[0]).name} completes five Components.`, 'rule.11-1-5.triumph');
  },
});
