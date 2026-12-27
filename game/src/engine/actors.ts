// Making combatants from profiles, and what they hold in their hands.
import type { G } from './core.ts';
import { C } from './content.ts';
import { D, type ActorProfile } from './data.ts';
import { num } from './expr.ts';
import { GRIP } from './flow.ts';
import { gear, hasTrait, human, primaryOf, STOW } from './unit.ts';
import { amount, best, bossScale, flag, mods, touch } from './query.ts';
import type { ItemInst, MonsterState, Side, Sq, State, Uid, Unit, WeaponInst } from './types.ts';

export function blank(o: Partial<Unit> & Pick<Unit, 'key' | 'name' | 'kind' | 'side'>): Unit {
  return {
    id: -1, group: 0, sz: 1, sq: -1, z: 0, at: 'reserve', lvl: 1, ab: null, hp: 1, hpMax: 1, thp: 0, ap: 0, apMax: 0, apHeld: 0, nrgHeld: 0, nrg: 0, nrgMax: 0,
    luck: 0, luckMax: 0, spd: 0, av: 0, wounds: 0, injuries: [], cond: [], lock: [], rules: [], weapons: [], items: [], nat: [], powers: [], tags: [],
    acted: false, acting: false, acts: 0, chain: 0, spentAp: 0, used: {}, carry: [], mon: null, ...o,
  };
}
/** Puts a combatant into the game. It is on the board once it has a square. */
export function enlist(s: State, u: Unit): Unit {
  u.id = s.units.length;
  s.units.push(u);
  if (u.group > 0) { const g = s.groups[u.group - 1]; if (g && !g.units.includes(u.id)) g.units.push(u.id); }
  touch(s);
  return u;
}
const innate = (r: string, s: State): { r: string; id: number; own: Uid } => ({ r, id: s.nextId++, own: -1 });
/** A Monster, Summon, Hireling, companion, or NPC from its printed profile. */
export function actor(s: State, p: ActorProfile, o: { side: Side; group?: number; name?: string; noCv?: boolean; cv?: number }): Unit {
  // 10163: fixed for this Boss from now on. What is no Boss's own rule reads that of the first one.
  const scale = p.boss ? bossScale(s, o.side, o.group ?? 0) : undefined;
  if (scale !== undefined) s.scen.bossScale ??= scale;
  const at = (e: string | undefined, d: number): number => (e === undefined ? d : num(e, { s, self: -1, tgt: -1, by: -1, own: -1, it: -1, src: null, ...(scale !== undefined ? { names: { scale } } : {}) }));
  const hp = at(p.f?.hp, p.hp), lvl = at(p.f?.lvl, p.lvl);
  const mon: MonsterState | null = p.kind === 'monster' ? { m: p.id, lvl, cv: o.cv ?? at(p.f?.cv, p.cv), spent: {}, lastHit: -1, ...(p.boss ? { boss: true, bossActs: 0, scale } : {}), ...(o.noCv ? { noCv: true } : {}) } : null;
  const u = blank({
    key: p.id, name: o.name ?? p.name, kind: p.kind, side: o.side, group: o.group ?? 0, sz: p.sz, lvl, ab: p.ab ? [...p.ab] : null, hp, hpMax: hp,
    apMax: p.kind === 'monster' ? 0 : p.ap, ap: p.kind === 'monster' ? 0 : p.ap, spd: p.spd * 2, av: at(p.f?.av, p.av), tags: [...p.tags], nat: [...p.nat], mon,
  });
  for (const r of p.rules) u.rules.push(typeof r === 'string' ? innate(r, s) : { ...innate(r.r, s), v: { ...r.v } });
  for (const r of p.own ?? []) if (C.rules.has(r)) u.rules.push(innate(r, s));
  if (p.shieldAd) (u.x ??= {}).shieldAd = p.shieldAd;
  return u;
}

/* ------------------------------------------------------------------- hands */

export interface Hands { main?: number; off?: number; both?: number }
const weaponInst = (it: ItemInst, i: number, hands: 1 | 2): WeaponInst | null => {
  const p = D.weapon(it);
  if (!p) return null;
  const qty = p.pair ? undefined : p.qty ?? (hasTrait(p, 'thrown') ? 1 : undefined);
  return { w: it.e, i, hands, ...(it.spent ? { spent: true } : {}), ...(qty !== undefined ? { qty: Math.min(qty, Math.max(1, it.q)) } : {}), ...(it.out ? { out: it.out } : {}), ...(it.coat ? { coat: it.coat } : {}) };
};
/** Rebuilds the list of held weapons from the item slots. */
export function arm(u: Unit): void {
  const old = u.weapons;
  u.weapons = [];
  const at = (slot: 'both' | 'main' | 'off'): void => { const i = u.items.findIndex((x) => x.slot === slot && x.q > 0); if (i < 0) return; const it = u.items[i], pair = !!D.weapon(it)?.pair, w = weaponInst(it, i, slot === 'both' && !pair ? 2 : 1), was = old.filter((x) => x.i === i); if (!w) return; u.weapons.push({ ...w, ...pickUp(was[0]), ...(pair ? { pair } : {}) }); if (pair) { const { coat: _, ...x } = w; u.weapons.push({ ...x, pair, ...(it.coat2 ? { coat: it.coat2 } : {}), ...pickUp(was[1]) }); } };
  at('both'); at('main'); at('off');
}
const pickUp = (w: WeaponInst | undefined): Partial<WeaponInst> => (w ? { ...(w.spent ? { spent: true } : {}), ...(w.out ? { out: w.out } : {}), ...(w.coat ? { coat: w.coat } : {}), ...(w.qty !== undefined ? { qty: w.qty } : {}) } : {});
const SCORE = { STR: [0, 'str'], DEX: [1, 'dex'], INT: [2, 'int'], SPI: [3, 'spi'] } as const;
/** The score that an item's requirement is read against (2061, 3386): with what the combatant has for good (2736) and what other equipped items change, but never with what the item itself gives, nor with a potion or another effect that passes (R-95). Of items, the highest bonus and the worst penalty count (7.4). */
export function lasting(s: State | undefined, u: Unit, a: keyof typeof SCORE, item: string): number {
  if (!u.ab) return Infinity;
  const [i, q] = SCORE[a];
  let own = 0, hi = 0, lo = 0;
  for (const x of s ? mods(s, q, u.id) : []) {
    if (x.en.u !== u.id || x.en.r.ent === item || (x.en.inst && (x.en.inst.until || x.en.inst.own !== -1))) continue;
    const n = amount(x);
    if (!x.en.item) own += n; else if (n > 0) hi = Math.max(hi, n); else lo = Math.min(lo, n);
  }
  return u.ab[i] + own + hi + lo;
}
/** Why these items cannot be held together (7.2), or null. */
export function handsNo(u: Unit, h: Hands, max = 2, reqs = true, s?: State): string | null {
  const l = [h.both, h.main, h.off].filter((x): x is number => x !== undefined && x >= 0);
  if (new Set(l).size !== l.length) return 'One item cannot be in both hands twice.';
  if (h.both !== undefined && h.both >= 0 && l.length > 1) return 'Two hands are needed for that.';
  if ((h.both !== undefined && h.both >= 0 ? 2 : l.length) > max) return 'Not enough hands.';
  let shields = 0;
  for (const i of l) {
    const it = u.items[i];
    if (!it || it.q <= 0) return 'No such item.';
    const w = D.weapon(it), sh = D.shield(it);
    if (sh) shields++;
    if (!w && !sh && D.slotOf(it) !== 'hands') return 'That is not held in the hands.';
    const two = i === h.both, { req, two: full } = D.asks(it);
    if (w && w.hands === 2 && !two) return `${w.name} needs two hands.`;
    if (!w && full && !two) return 'That needs both hands.';
    if (two && !(w ? w.hands === 2 || w.versatile : full)) return 'That is held in one hand.';
    if (reqs) for (const a in req) if (lasting(s, u, a as 'STR', it.e) < req[a as 'STR']!) return `Needs ${a} ${req[a as 'STR']}.`;
    if (u.sz === 0 && w && hasTrait(w, 'heavy')) return 'Too heavy for a Small combatant.';
  }
  return shields > 1 ? 'Only one shield.' : null;
}
/** How many Hands can hold anything: a lasting injury may leave one (1829). */
export const handsMax = (s: State, u: Unit): number => best(s, 'handsMax', u.id, 'min') ?? 2;
/** Whether a Versatile weapon that is held in one hand may be used in both for an attack or a Parry, as the other hand is empty (3598, R-49). */
export const bothHands = (s: State, u: Unit, w: number): boolean => { const gr = gear(s, u); return !!gr.weapons[w]?.versatile && u.weapons[w].hands === 1 && gr.hands === 1 && handsMax(s, u) >= 2; };
/** Why this combatant cannot hold these items now, by 7.2 and by the rules on it, or null. */
export const holdNo = (s: State, u: Unit, h: Hands): string | null => handsNo(u, h, handsMax(s, u), s.rules.gearLimits, s) ?? (Object.values(h).some((i) => i !== undefined && i >= 0 && !!D.shield(u.items[i])) && flag(s, 'noShield', u.id) ? 'Shields cannot be used.' : tooMany(s, u, h) ? 'A Hero can have 5 permanent special items equipped.' : null);
/** 3389: with these in hand, would more than five named permanent items be equipped? */
const tooMany = (s: State, u: Unit, h: Hands): boolean => s.rules.gearLimits && [...u.items.filter((x) => x.slot && !HELD.has(x.slot) && x.q > 0), ...Object.values(h).flatMap((i) => (i !== undefined && i >= 0 ? [u.items[i]] : []))].filter((x) => D.permanent(x.e)).length > 5;
const HELD: ReadonlySet<string> = new Set(['main', 'off', 'both']);
/** 1809: items that a lingering injury makes illegal to hold are stowed at once for 0 AP. When more than one could stay in hand, a player is asked (op `stow`). Everybody else keeps the Primary Weapon if they can, a Versatile one in one Hand. */
export function stow(g: G | null, s: State, u: Unit): void {
  const l = keeps(s, u);
  if (!l) return;
  if (g?.live && l.length > 1 && human(u.side)) return g.then('stow', { u: u.id });
  hold(g, s, u, l.length ? { main: l[0] } : {});
}
/** The items that could stay in hand, each alone, the Primary Weapon first, or null when nothing has to go. */
export function keeps(s: State, u: Unit): number[] | null {
  if (handsMax(s, u) >= 2 && !flag(s, 'noShield', u.id)) return null;
  const l = u.items.map((_, i) => i).filter((i) => ['both', 'main', 'off'].includes(u.items[i].slot ?? '')), first = u.weapons[primaryOf(u)]?.i;
  if (!l.length || !holdNo(s, u, Object.fromEntries(l.map((i) => [u.items[i].slot, i])))) return null;
  l.sort((a, b) => Number(b === first) - Number(a === first));
  return l.filter((x) => !holdNo(s, u, { main: x }));
}
STOW.check = stow;
/** How this item comes to hand, with what is held in the other hand if it may stay there: a shield, or the weapon beside a shield. */
const gripFor = (s: State, u: Unit, i: number): Hands | null => {
  const at = (k: 'main' | 'off' | 'both'): number | undefined => { const x = u.items.findIndex((y) => y.slot === k); return x < 0 ? undefined : x; }, off = at('off');
  const l: Hands[] = D.shield(u.items[i]) ? [{ main: at('main') ?? at('both'), off: i }, { off: i }] : [...(off !== undefined && D.shield(u.items[off]) ? [{ main: i, off }] : []), { main: i }];
  return [...l, { both: i }].find((h) => !holdNo(s, u, h)) ?? null;
};
GRIP.spare = (s, u, what) => u.items.map((_, i) => i).filter((i) => {
  const it = u.items[i], w = D.weapon(it), sh = D.shield(it);
  if (it.q <= 0 || !(what === 'block' ? sh : what === 'parry' ? w?.traits.includes('parrying') || sh?.rules.includes('shd.buckler') : w) || w?.traits.includes('ranged')) return false;
  return !['main', 'off', 'both'].includes(it.slot ?? '') && !!gripFor(s, u, i);
});
GRIP.take = (g, u, i) => { const h = gripFor(g.s, u, i); if (h) hold(g, g.s, u, h); };
/** Changes what is held. Use limits, spent shots, and coatings stay with each item (7.2). */
export function hold(g: G | null, s: State, u: Unit, h: Hands): void {
  for (const w of u.weapons) { const it = u.items[w.i]; if (!it) continue; if (w.spent) it.spent = true; else delete it.spent; if (w.out) it.out = w.out; else delete it.out; const second = w.pair && u.weapons.find((x) => x.i === w.i) !== w, k = second ? 'coat2' : 'coat'; if (w.coat) it[k] = w.coat; else delete it[k]; }
  for (const it of u.items) if (it.slot === 'main' || it.slot === 'off' || it.slot === 'both') delete it.slot;
  for (const k of ['both', 'main', 'off'] as const) { const i = h[k]; if (i !== undefined && i >= 0) u.items[i].slot = k; }
  u.weapons = [];
  arm(u);
  if (u.x) delete u.x.primary;
  touch(s);
  g?.emit('item', { u: u.id, k: 'hands', held: u.items.filter((x) => x.slot === 'main' || x.slot === 'off' || x.slot === 'both').map((x) => x.name ?? x.e) });
}
/** An item that is gone leaves the hands (thrown away, broken, or used up). */
export function dropItem(s: State, u: Unit, i: number): void {
  const it = u.items[i];
  if (!it) return;
  delete it.slot;
  u.weapons = u.weapons.filter((w) => w.i !== i);
  touch(s);
}
export const heldItems = (u: Unit): { i: number; it: ItemInst }[] => u.items.map((it, i) => ({ i, it })).filter(({ it }) => it.slot === 'main' || it.slot === 'off' || it.slot === 'both');
export type { Sq };
