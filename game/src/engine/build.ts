// From a Hero's record to a combatant, and which items are in hand when nothing says otherwise.
import type { HeroRecord, HirelingRecord } from './api.ts';
import { actor, arm, blank, enlist, holdNo, lasting, stow } from './actors.ts';
import { C } from './content.ts';
import { D } from './data.ts';
import { ability, flag, maxHp, maxLuck, maxNrg, touch } from './query.ts';
import type { ItemInst, Side, State, Unit } from './types.ts';

const WORN = { chest: 'chest', head: 'head', cloak: 'cloak', gloves: 'gloves', boots: 'boots', belt: 'belt', neck: 'neck' } as const;
const meets = (s: State, u: Unit, it: ItemInst): boolean => !s.rules.gearLimits || Object.entries(D.asks(it).req).every(([a, n]) => lasting(s, u, a as 'STR', it.e) >= (n ?? 0));
/** A metal weapon or shield in hand stops every Arcane Spell and Druidic Ritual (5271), so whoever knows one begins with it carried. Elven weapons do not count (5273). */
const stops = (it: ItemInst): boolean => { const w = D.weapon(it); return (!!w?.metal && !w.traits.includes('elven')) || !!D.shield(it)?.castMetal; };
const casts = (s: State, u: Unit): boolean => u.powers.some((p) => { const { trad } = D.power(p); return (trad === 'arcane' || trad === 'druidic') && !flag(s, 'custom', u.id, { e: { k: 'castInMetal', trad } }); });
/** Equips the first legal item for each slot, and fills the hands in the order of the list: a weapon, then a shield, then a second Light weapon. What the record has equipped already stays. */
export function outfit(s: State, u: Unit): void {
  const items = u.items;
  const HANDS = ['main', 'off', 'both'], set = items.filter((i) => i.slot && i.slot !== 'consumable').map((i) => i.slot!);
  let rings = 0;
  if (set.every((x) => HANDS.includes(x))) items.forEach((it) => {
    const at = D.slotOf(it);
    if (at === null || at === 'hands' || !meets(s, u, it)) return;
    if (at === 'ring') { if (rings < 2) it.slot = rings++ ? 'ring2' : 'ring1'; return; }
    const w = WORN[at as 'chest'];
    if (!w || items.some((x) => x.slot === w)) return;
    it.slot = w;
  });
  // What is worn may change a score that a weapon or a shield asks for.
  touch(s);
  if (set.length) return;
  const free = casts(s, u);
  const hand = (i: number, k: 'main' | 'off' | 'both', held: { main?: number }): boolean => !(free && stops(items[i])) && !holdNo(s, u, { ...held, [k]: i });
  // A shield that is a weapon too comes first only when there is no other weapon.
  const arms = (it: ItemInst, i: number): boolean => { const w = D.weapon(it); return !!w && w.hands !== 0 && (hand(i, 'main', {}) || hand(i, 'both', {})); }, pure = items.findIndex((it, i) => !D.shield(it) && arms(it, i)), main = pure < 0 ? items.findIndex(arms) : pure;
  if (main < 0) { const sh = items.findIndex((it, i) => !!D.shield(it) && hand(i, 'off', {})); if (sh >= 0) items[sh].slot = 'off'; return; }
  const p = D.weapon(items[main])!;
  if (p.hands === 2) { items[main].slot = 'both'; return; }
  items[main].slot = 'main';
  const sh = items.findIndex((it, i) => !!D.shield(it) && hand(i, 'off', { main }));
  if (sh >= 0) { items[sh].slot = 'off'; return; }
  if (p.versatile && !holdNo(s, u, { both: main })) { delete items[main].slot; items[main].slot = 'both'; return; }
  const off = items.findIndex((it, i) => { const w = D.weapon(it); return i !== main && !!w && w.hands === 1 && hand(i, 'off', { main }); });
  if (off >= 0) items[off].slot = 'off';
}

export function hero(s: State, r: HeroRecord, side: Side): Unit {
  const k = D.hero(r);
  const u = blank({
    key: `hero:${r.id}`, name: r.name, kind: 'hero', side, sz: k.sz, lvl: r.lvl, ab: [...r.ab], hp: r.hpMax, hpMax: r.hpMax, apMax: 3, ap: 3, luck: r.luckMax, luckMax: r.luckMax, spd: (r.fixed?.spd ?? k.spd) * 2,
    wounds: r.wounds, injuries: [...r.injuries], items: r.items.map((i): ItemInst => ({ ...i, ...(i.qual ? { qual: [...i.qual] } : {}) })), nat: [...k.nat], powers: [...r.powers], tags: ['living'], cls: r.cls, anc: r.anc, bg: r.bg,
  });
  if (r.picks) { u.x = {}; for (const p in r.picks) u.x[`pick:${p}`] = r.picks[p]; }
  if (k.martial) (u.x ??= {}).martial = 1;
  // The miniature that the player chose (2034). No rule reads it.
  if (r.portrait) (u.x ??= {}).portrait = r.portrait;
  enlist(s, u);
  for (const p of [...k.rules, ...(r.marks ?? [])]) u.rules.push({ r: p, id: s.nextId++, own: -1 });
  // What is printed on this Hero's own sheet alone (17333).
  if (C.rules.has(r.id)) u.rules.push({ r: r.id, id: s.nextId++, own: -1 });
  touch(s);
  outfit(s, u);
  arm(u);
  touch(s);
  stow(null, s, u);
  u.nrgMax = k.martial || !k.cast ? 0 : Math.max(0, r.lvl + 2 * ability(s, u, k.cast));
  refill(s, u);
  if (r.hp !== undefined) u.hp = Math.min(u.hp, r.hp);
  return u;
}
export function hireling(s: State, r: HirelingRecord, side: Side): Unit {
  const u = actor(s, D.profile(r.entry), { side, name: r.name });
  u.key = `hire:${r.id}`;
  if (r.items) u.items = r.items.map((i) => ({ ...i }));
  enlist(s, u);
  if (r.hp !== undefined) u.hp = Math.min(u.hp, r.hp);
  return u;
}
/** Current HP, NRG, and Luck equal to their maximums (6.2, step 10). */
export function refill(s: State, u: Unit): void {
  touch(s);
  u.hp = maxHp(s, u);
  u.nrg = maxNrg(s, u);
  u.luck = maxLuck(s, u);
}
