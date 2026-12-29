// "Choose one enemy affected by that roll" (3141, 3149, 3203) and "one enemy damaged by it" (3155). A query cannot say either: one who has dodged is
// affected no longer (R-84), and one whom the Sorcery has reduced to 0 HP is on no board that a query could ask. And "once for each Power you cast"
// (3149, 3203), when the zone of that Power rolls again and again. And a flat bonus once for each combatant (R-77), when a Sorcery rolls for the first
// target, and then for the others (6495).
import { human, isAlly, maxNrg, mods, take, type Ctx, type CustomFile, type ECtx, type G, type State, type Src, type Uid } from '../../src/engine/custom.ts';
import type { Choice, Unit } from '../../src/engine/types.ts';

type Of = 'hit' | 'hurt' | 'roll';
/** `hit`: the enemies whom the Source affects. `roll`: only those of them for whom this one roll was made (3149). `hurt`: those whom the Source has damaged, standing or fallen. */
function enemies(s: State, src: Src | null, self: Uid, of: Of, rolled?: unknown): Uid[] {
  if (!src) return [];
  const l = of !== 'hurt' ? (of === 'roll' && Array.isArray(rolled) ? (rolled as Uid[]) : src.aff).filter((t) => src.dodged[t] !== 1 && s.units[t].at === 'in') : Object.keys(src.dealt).map(Number).filter((t) => src.dealt[t] > 0);
  // Whoever has fallen is nobody's enemy any more, so ask who is not on the side of the user.
  return [...new Set(l)].filter((t) => t !== self && !isAlly(s, s.units[self], s.units[t]));
}

/** The zone whose program is rolling now: the innermost one at work. Nothing for a delayed effect that is no zone. */
function zoneAt(s: State, src: Src): number | undefined {
  if (src.k !== 'zone') return undefined;
  for (let i = s.stack.length - 1; i >= 0; i--) { const z = (s.stack[i].v?.c as Ctx | undefined)?.names?.home; if (typeof z === 'number') return z; }
  return undefined;
}

/** Who has had the flat bonus `k` of `u` from this zone, or from the casting that laid it. */
const given = (u: Unit, k: string, z: number): Uid[] => (u.x?.[`flat:${k}:${z}`] as Uid[] | undefined) ?? [];

export default {
  ops: {
    /** a: { of, title }. `of: 'roll'` is for the hook attackRolled. The one chosen is saved as `$foe`, and `n('foe')` is 0 when there is nobody. */
    pickFoe(g: G, f) {
      const c = f.v.c as Ctx, u = g.s.units[c.self], { of, title } = f.v.a as { of: Of; title: string };
      if (f.step === 0) {
        const l = enemies(g.s, g.srcOpt(c.src), c.self, of, c.e?.targets);
        if (l.length < 2 || !human(u.side)) return g.pop({ names: { foe: l.length ? [l[l.length < 2 ? 0 : g.rd(l.length, title)]] : [] } });
        f.step = 1;
        return g.ask(u.side, 'units', u.id, title, l.map((t): Choice => ({ id: String(t), label: g.s.units[t].name, u: t })), { ent: c.ent });
      }
      return g.pop({ names: { foe: [Number((take(f) as string[])[0])] } });
    },
    /**
     * A casting has worked, and what it does later still has the die to come, unless the casting itself has given it: then the zones that it has just
     * laid have had it too. A casting that failed left nothing, and changes nothing.
     */
    freshDie(g: G, f) {
      const c = f.v.c as Ctx, u = g.s.units[c.self], src = g.srcOpt(c.src), k = `die:${String(src?.ent)}`;
      if (src && u.x?.[k] === src.id) { for (const z of g.s.zones) if (z.id > src.id && z.own === u.id && (z.ent ?? z.r.split('#')[0]) === src.ent) u.x[`die:${z.id}`] = 1; } else delete u.x?.[k];
      g.pop();
    },
    /** The die of this casting has been given: nothing that it does later gets another. Each zone goes by itself, so that two castings of one Power are told apart. */
    markDie(g: G, f) {
      const c = f.v.c as Ctx, u = g.s.units[c.self], src = g.srcOpt(c.src);
      if (src) (u.x ??= {})[`die:${zoneAt(g.s, src) ?? src.ent}`] = src.id;
      g.pop();
    },
    /** a: { k }. Whoever this roll was for has had the flat bonus of the Source (R-77), or of the zone that rolls: `k` is `rolled` for damage, `psychic` for psychic damage, and `healed` for healing. */
    markFlat(g: G, f) {
      const c = f.v.c as Ctx, src = g.srcOpt(c.src), k = (f.v.a as { k: string }).k, z = src ? zoneAt(g.s, src) : undefined, u = g.s.units[c.self];
      if (src) {
        const had = (src.v?.[k] as Uid[] | undefined) ?? [], now = k === 'healed' ? [c.it as Uid] : (c.e?.targets as Uid[] | undefined) ?? [];
        (src.v ??= {})[k] = [...new Set([...had, ...now])];
        if (z !== undefined) (u.x ??= {})[`flat:${k}:${z}`] = [...new Set([...given(u, k, z), ...now])];
      }
      g.pop();
    },
    /** a: { k }. The casting is done: the zones that it has laid know whom it has given the flat bonus. */
    flatZones(g: G, f) {
      const c = f.v.c as Ctx, src = g.srcOpt(c.src), u = g.s.units[c.self], k = (f.v.a as { k: string }).k, had = src?.v?.[k] as Uid[] | undefined;
      if (src && had) for (const z of g.s.zones) if (z.id > src.id && z.own === u.id && (z.ent ?? z.r.split('#')[0]) === src.ent) (u.x ??= {})[`flat:${k}:${z.id}`] = [...had];
      g.pop();
    },
  },
  fns: {
    /** Is there room for more NRG? */
    nrgRoom: (c: ECtx, u: Uid) => c.s.units[u].nrg < maxNrg(c.s, c.s.units[u]),
    /** Does a Power of `own` direct the activation of this combatant (3204, R-85)? */
    directs: (c: ECtx, own: Uid, u: Uid) => mods(c.s, 'steer', u).some((x) => x.en.own === own),
    foesHit: (c: ECtx, self: Uid) => enemies(c.s, c.src, self, 'hit').length,
    foesRolled: (c: ECtx, self: Uid) => enemies(c.s, c.src, self, 'roll', c.e?.targets).length,
    foesHurt: (c: ECtx, self: Uid) => enemies(c.s, c.src, self, 'hurt').length,
    /** Has this roll of the Source the flat bonus for them, or did an earlier one have it (R-77)? */
    flatDue: (c: ECtx, tgt: Uid, k = 'rolled') => {
      if (!c.src) return 1;
      const z = zoneAt(c.s, c.src);
      return (c.src.v?.[k] as Uid[] | undefined)?.includes(tgt) || (z !== undefined && given(c.s.units[c.self], k, z).includes(tgt)) ? 0 : 1;
    },
    healDue: (c: ECtx, tgt: Uid) => ((c.src?.v?.healed as Uid[] | undefined)?.includes(tgt) ? 0 : 1),
    /** "Once for each Power you cast" (3149, 3203): each roll of its zone is a Source of its own, so ask whether the casting has had its die. */
    dieDue: (c: ECtx, self: Uid) => (c.src?.k === 'zone' && c.s.units[self].x?.[`die:${zoneAt(c.s, c.src) ?? c.src.ent}`] ? 0 : 1),
  },
} satisfies CustomFile;
