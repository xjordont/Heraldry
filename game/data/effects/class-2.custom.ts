// Pickpocket (2840): one consumable item of the enemy, or Coins of their side. No op chooses from another's pack.
import { D, take, type Ctx, type CustomFile, type G, type Unit } from '../../src/engine/custom.ts';
import { itemKey } from '../../src/engine/data.ts';
import type { ItemInst } from '../../src/engine/types.ts';

const ENT = 'tal.rogue.pickpocket';
/** 7.2 (RC532 3463) names potions, poisons, scrolls, and some adventuring gear, from Bandages to Waterskins: whatever a use expends. Three special items are labelled Consumable. */
const NAMED = /^itm\.(vanes-marginal-notes|old-wodes-tithe-bundle|vial-of-iron-vein-blood)$/;
const consumable = (e: string): boolean => D.usesOf(e) > 0 || NAMED.test(e);

/** Unbanked Coins that the side of `u` carries. The Treasury is not on the battlefield. */
const carried = (g: G, u: Unit): number => Math.max(0, (g.s.parties[u.side as 0 | 1]?.coins ?? []).reduce((n, c) => n + (c.banked ? 0 : c.n), 0));

function steal(g: G, thief: Unit, victim: Unit, pick: string): void {
  if (pick === 'coins') {
    const n = Math.min(2 * g.s.apl, carried(g, victim));
    const from = g.s.parties[victim.side as 0 | 1]!, to = g.s.parties[thief.side as 0 | 1]!;
    from.coins.push({ n: -n, why: 'Pickpocket', banked: false, kind: 'loot', ent: ENT });
    to.coins.push({ n, why: 'Pickpocket', banked: false, kind: 'loot', ent: ENT });
    g.emit('coins', { side: thief.side, n, why: 'Pickpocket', ent: ENT, kind: 'loot' });
    g.emit('note', { k: 'text', u: victim.id, text: `${thief.name} steals ${n}c from ${victim.name}'s side.` });
    return;
  }
  const it = victim.items.find((x) => x.q > 0 && itemKey(x) === pick);
  if (!it) return;
  it.q -= 1;
  const own = thief.items.find((x) => itemKey(x) === pick && (!x.slot || x.slot === 'consumable'));
  if (own) own.q += 1;
  else { const got: ItemInst = { ...it, q: 1 }; if (got.slot !== 'consumable') delete got.slot; thief.items.push(got); }
  g.emit('item', { u: victim.id, k: 'used', e: it.e, n: 1, ent: ENT });
  g.emit('item', { u: thief.id, k: 'gained', e: it.e, n: 1, ent: ENT });
}

export default {
  ops: {
    /** The usual check for who is no longer Hidden (5.9), once more, because the action's own one came too early. */
    'class2.look'(g, f) { if (f.step++) return g.pop(); g.push('unseen', {}); },
    /** a: { k }. Op `use` reads its `r` as an expression, so it cannot name such a key. */
    spendAct(g: G, f) {
      g.s.units[(f.v.c as Ctx).self].used[`act:${String(f.v.a.k)}`] = 1;
      g.pop();
    },
    pickpocket(g: G, f) {
      // Inside `each`, which leaves out a target that has dodged.
      const c = f.v.c as Ctx, thief = g.s.units[c.self], victim = g.s.units[c.it ?? -1];
      if (!victim) return g.pop();
      if (f.step === 1) { const p = take(f) as string[]; steal(g, thief, victim, p[0]); return g.pop(); }
      const found = new Map<string, ItemInst>();
      for (const it of victim.items) if (it.q > 0 && (victim.kind === 'hero' || victim.kind === 'hireling') && consumable(it.e)) found.set(itemKey(it), it);
      const coins = victim.kind === 'hero' || victim.kind === 'hireling' ? Math.min(2 * g.s.apl, carried(g, victim)) : 0;
      const opts = [...found].map(([id, it]) => ({ id, label: it.name ?? D.name(it.e) }));
      if (coins > 0) opts.push({ id: 'coins', label: `${coins}c in Coins` });
      if (!opts.length) { g.emit('note', { k: 'text', u: thief.id, text: `${victim.name} carries nothing to steal.` }); return g.pop(); }
      if (opts.length === 1) { steal(g, thief, victim, opts[0].id); return g.pop(); }
      f.step = 1;
      return g.ask(thief.side, 'pick', thief.id, 'Pickpocket: steal what?', opts);
    },
  },
} satisfies CustomFile;
