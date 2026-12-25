// Who controls a Hireling: the vocabulary's `maker` knows Summons and Animal Companions only (15556).
// And which object is an objective whatever its kind: a Check names only its kind and key.
import type { CustomFile } from '../../src/engine/custom.ts';
import type { ECtx } from '../../src/engine/expr.ts';
import { isGoal } from '../../src/engine/object.ts';
import type { Uid } from '../../src/engine/types.ts';

export default {
  fns: {
    /** Does `hero` command this Hireling or Animal Companion? */
    generalMine: (c: ECtx, who: Uid, hero: Uid) => { const u = c.s.units[who]; return !!u && (u.kind === 'hireling' || u.kind === 'companion') && u.x?.own === hero; },
    /**
     * Is this object (`oid` of a Check) an objective, worth Coins, or a way out (2650)? With `only`, just an objective of the scenario (2646),
     * which a Treasure Chest is not, though it can be carried. In a Check, `o('goal')` is not known. It goes by the object and not by its key, which several may share.
     */
    generalScores: (c: ECtx, oid: unknown, only?: number) => { const o = c.s.objs.find((x) => x.id === oid); return !!o && (only ? o.kind !== 'chest' && isGoal({ ...o, cv: 0 }) : isGoal(o) || !!o.x?.exit); },
    /** A number that stands for this Power, because a rule keeps only numbers in `v`: 0 for what is no Power (2663). */
    generalPower: (_c: ECtx, ent: unknown) => { const id = String(ent ?? ''); if (!id.startsWith('pow.')) return 0; let n = 7; for (let i = 0; i < id.length; i++) n = (n * 31 + id.charCodeAt(i)) % 1000003; return n + 1; },
  },
} satisfies CustomFile;
