// The Legendary Veterans (11.4): what one adds to the Component that they are assigned to, and the order that assigns them. Retirement (orders.ts) makes them.
import type { Side } from '../engine/types.ts';
import { DB, Illegal, K, ORDERS } from './core.ts';
import { best, PERKS, type Perk } from './perks.ts';
import type { Order } from './types.ts';

// "Instead of": the Component itself asks whether its Veteran is there, and gives the better number. These have no more to say.
const better: Perk = {};
Object.assign(PERKS, {
  'vet.master-of-the-treasury': { n: { reserve: 40 } },
  'vet.drillmaster-of-the-old-guard': { n: { retrain: 99 } },
  'vet.keeper-of-relics': better,
  'vet.physician-of-last-resort': { battle: () => [{ k: 'rule', r: 'vet.physician-of-last-resort', all: true }] },
  'vet.warden-of-the-threshold': { n: { journeys: 4 } },
  'vet.archmage-of-the-arcanum': { battle: () => [{ k: 'rule', r: 'vet.archmage-of-the-arcanum', all: true }] },
  'vet.saint-of-the-hearth': better,
  'vet.marshal-of-the-campaign': better,
  'vet.master-of-expeditions': better,
  'vet.master-of-whispers': better,
} satisfies Record<string, Perk>);

/** Why this Veteran cannot go to this Component now, or null (15768). */
export function assignNo(k: K, side: Side, hero: string, comp: string): string | null {
  const p = k.party(side), v = p.vets.find((x) => x.id === hero);
  if (!v) return 'There is no such Legendary Veteran.';
  if (v.comp) return `${v.name} is assigned already, and cannot be reassigned.`;
  if (v.made >= k.c.n) return `${v.name} can be assigned from the next Town Phase on.`;
  if (!p.comps.includes(comp)) return 'That Component has not been completed.';
  const x = p.vets.find((y) => y.comp === comp);
  return x ? `${k.name(comp)} has its Legendary Veteran already: ${x.name}.` : null;
}
Object.assign(ORDERS, {
  /** { order: 'assign', hero, comp }: no TAP, no Coins, and for good. */
  assign: {
    no: (k: K, side: Side, o: Order) => assignNo(k, side, String(o.hero), String(o.comp)),
    run: (k: K, side: Side, o: Order) => {
      const no = assignNo(k, side, String(o.hero), String(o.comp));
      if (no) throw new Illegal(no);
      const p = k.party(side), v = p.vets.find((x) => x.id === o.hero)!, was = best(k, side, 'reserve', 0);
      v.comp = String(o.comp);
      // The Vault Reserve of this Town Phase was given before anybody could be assigned. A Vault that was completed since then gives its first one in the next (15674).
      if (p.town?.used.vault) p.town.reserve += best(k, side, 'reserve', 0) - was;
      const vet = DB.veterans.all.find((x) => x.component === v.comp)!;
      k.log(side, { k: 'mark', hero: v.id, name: v.name, why: `Assigned to ${k.name(v.comp)}: ${vet.name}`, ent: vet.id, pub: 1 });
    },
  },
});
