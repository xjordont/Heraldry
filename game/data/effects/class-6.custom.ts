// "Choose one enemy affected by that roll" (3141, 3149, 3203) and "one enemy damaged by it" (3155). A query cannot say either: one who has dodged is
// affected no longer (R-84), and one whom the Sorcery has reduced to 0 HP is on no board that a query could ask. And "once for each Power you cast"
// (3149, 3203), when the zone of that Power rolls again and again.
import { human, isAlly, take, type Ctx, type CustomFile, type ECtx, type G, type State, type Src, type Uid } from '../../src/engine/custom.ts';
import type { Choice } from '../../src/engine/types.ts';

/** `hit`: the enemies whom the roll affects. `hurt`: those whom the Source has damaged, standing or fallen. */
function enemies(s: State, src: Src | null, self: Uid, of: 'hit' | 'hurt'): Uid[] {
  if (!src) return [];
  const l = of === 'hit' ? src.aff.filter((t) => src.dodged[t] !== 1 && s.units[t].at === 'in') : Object.keys(src.dealt).map(Number).filter((t) => src.dealt[t] > 0);
  // Whoever has fallen is nobody's enemy any more, so ask who is not on the side of the user.
  return [...new Set(l)].filter((t) => t !== self && !isAlly(s, s.units[self], s.units[t]));
}

export default {
  ops: {
    /** a: { of, title }. The one chosen is saved as `$foe`, and `n('foe')` is 0 when there is nobody. */
    pickFoe(g: G, f) {
      const c = f.v.c as Ctx, u = g.s.units[c.self], { of, title } = f.v.a as { of: 'hit' | 'hurt'; title: string };
      if (f.step === 0) {
        const l = enemies(g.s, g.srcOpt(c.src), c.self, of);
        if (l.length < 2 || !human(u.side)) return g.pop({ names: { foe: l.length ? [l[l.length < 2 ? 0 : g.rd(l.length, title)]] : [] } });
        f.step = 1;
        return g.ask(u.side, 'units', u.id, title, l.map((t): Choice => ({ id: String(t), label: g.s.units[t].name, u: t })), { ent: c.ent });
      }
      return g.pop({ names: { foe: [Number((take(f) as string[])[0])] } });
    },
    /** A new casting: its die has not been given yet. */
    freshDie(g: G, f) {
      const c = f.v.c as Ctx, u = g.s.units[c.self];
      delete u.x?.[`die:${String(g.srcOpt(c.src)?.ent)}`];
      g.pop();
    },
    /** The die of this casting has been given: nothing that its zone rolls later gets another. */
    markDie(g: G, f) {
      const c = f.v.c as Ctx, u = g.s.units[c.self], ent = g.srcOpt(c.src)?.ent;
      if (ent) (u.x ??= {})[`die:${ent}`] = 1;
      g.pop();
    },
  },
  fns: {
    foesHit: (c: ECtx, self: Uid) => enemies(c.s, c.src, self, 'hit').length,
    foesHurt: (c: ECtx, self: Uid) => enemies(c.s, c.src, self, 'hurt').length,
    /** "Once for each Power you cast" (3149, 3203): each roll of its zone is a Source of its own, so ask whether the casting has had its die. */
    dieDue: (c: ECtx, self: Uid) => (c.src?.k === 'zone' && c.s.units[self].x?.[`die:${c.src.ent}`] ? 0 : 1),
  },
} satisfies CustomFile;
