// What the vocabulary cannot say: which Power Mindlock Venom closes (4390), which item Dragonbile destroys (4387),
// and which Reactions are Special Abilities (4385).
import { D, human, take, touch, type Ctx, type CustomFile, type ECtx, type G, type Unit } from '../../src/engine/custom.ts';
import { clings } from '../../src/engine/unit.ts';
import { dropItem } from '../../src/engine/actors.ts';
import type { Choice } from '../../src/engine/types.ts';

/** The places among `u.powers` of the Powers of the highest Tier that they know. */
function highest(u: Unit): number[] {
  const tier = u.powers.map((p) => D.power(p)?.tier ?? 0), top = Math.max(0, ...tier);
  return u.powers.map((_, i) => i).filter((i) => tier[i] === top);
}
/** Carried Chest and Hands items that are mundane: no special item, and no enchantment. */
function mundane(u: Unit): number[] {
  return u.items.map((_, i) => i).filter((i) => {
    const it = u.items[i], at = D.slotOf(it);
    return it.q > 0 && (at === 'chest' || at === 'hands' || at === 'main' || at === 'off' || at === 'both' || ['main', 'off', 'both', 'chest'].includes(it.slot ?? ''))
      && !it.e.startsWith('itm.') && !it.plus && !(it.qual ?? []).some((q) => q.includes('enchanted'));
  });
}

export default {
  ops: {
    /** The poisoner chooses. Saves `$lock`, its place among the target's Powers, and `n('has')` is 1 if there is one. */
    /** 4394, R-103: whoever clings to a wall lets go of it and falls. */
    'poison2.unhand'(g: G, f) {
      const t = g.s.units[(f.v.c as Ctx).tgt];
      g.drop();
      if (!clings(g.s, t)) return;
      delete t.x!.cling;
      g.push('fall', { u: t.id, sq: t.sq, z: t.z, by: (f.v.c as Ctx).self });
    },
    'poison2.mindlock'(g: G, f) {
      const c = f.v.c as Ctx, u = g.s.units[c.self], t = g.s.units[c.tgt], l = highest(t);
      if (f.step === 0) {
        if (l.length < 2 || !human(u.side)) return g.pop({ names: l.length ? { lock: l[0], has: 1 } : { has: 0 } });
        f.step = 1;
        return g.ask(u.side, 'pick', u.id, `Mindlock Venom: which Power of ${t.name}?`, l.map((i): Choice => ({ id: String(i), label: D.power(t.powers[i])!.name })), { ent: c.ent });
      }
      return g.pop({ names: { lock: Number((take(f) as string[])[0]), has: 1 } });
    },
    /** The poisoner chooses one of the target's mundane Chest or Hands items, and it is gone. */
    'poison2.dragonbile'(g: G, f) {
      const c = f.v.c as Ctx, u = g.s.units[c.self], t = g.s.units[c.tgt], l = mundane(t);
      let i: number;
      if (f.step === 0) {
        if (!l.length) return g.pop();
        if (l.length > 1 && human(u.side)) {
          f.step = 1;
          return g.ask(u.side, 'pick', u.id, `Dragonbile: which item of ${t.name} is destroyed?`, l.map((x): Choice => ({ id: String(x), label: t.items[x].name ?? D.name(t.items[x].e) })), { ent: c.ent });
        }
        i = l[0];
      } else i = Number((take(f) as string[])[0]);
      const it = t.items[i], held = it.slot !== undefined;
      it.q--;
      // As with Drop: what was in the hands or worn leaves them, and others of its kind stay in the pack.
      if (it.q <= 0 || held) { dropItem(g.s, t, i); delete it.coat; delete it.coat2; }
      touch(g.s);
      g.emit('item', { u: t.id, k: 'lost', e: it.e, name: it.name });
      g.pop();
    },
  },
  fns: {
    'poison2.locked': (c: ECtx, ent: unknown, i: number) => (c.s.units[c.self].powers[i] === ent ? 1 : 0),
    /** Is the Reaction of this entry a Special Ability: no core Reaction, and nothing that an item gives? */
    'poison2.special': (_: ECtx, ent: unknown) => (/^(tal|gen|anc|cls|mon|sa|bg|sum|hire|cmp|com|vet)\./.test(String(ent)) ? 1 : 0),
  },
} satisfies CustomFile;
