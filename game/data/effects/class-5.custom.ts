// "When a Psychic Ability damages one or more enemies" (3071) counts whoever it has reduced to 0 HP, who is on no board that a query could ask, and
// "one enemy affected by that roll" (3078) leaves out whoever has dodged (R-84). A query cannot say either.
import { dist, isAlly, unseen, type CustomFile, type ECtx, type Uid } from '../../src/engine/custom.ts';

const foes = (c: ECtx, self: Uid, l: Uid[]): number => l.filter((t) => t !== self && !isAlly(c.s, c.s.units[self], c.s.units[t])).length;
const damaged = (c: ECtx): Uid[] => Object.keys(c.src?.dealt ?? {}).map(Number).filter((t) => c.src!.dealt[t] > 0);
/** Not damaged by the Source, and within 6" of one whom it has damaged, standing or fallen (3071). */
const echoes = (c: ECtx, t: Uid): boolean => !damaged(c).includes(t) && damaged(c).some((d) => dist(c.s, c.s.units[d], c.s.units[t]) <= 12);

export default {
  fns: {
    psiHurt: (c: ECtx, self: Uid) => foes(c, self, damaged(c)),
    /** Of those whom it has damaged, only one who is still in play can be chosen for Mindquake, and the use is not spent on nobody (3080). */
    psiStanding: (c: ECtx, self: Uid) => foes(c, self, damaged(c).filter((t) => c.s.units[t].at === 'in')),
    /** May this one take the echo? */
    psiEcho: (c: ECtx, t: Uid) => (echoes(c, t) ? 1 : 0),
    /** Is there anybody who may, so that the use of the activation is not spent on nobody? */
    psiEchoes: (c: ECtx, self: Uid) => foes(c, self, c.s.units.filter((u) => u.at === 'in' && echoes(c, u.id) && !unseen(c.s, c.s.units[self], u)).map((u) => u.id)),
    psiAffected: (c: ECtx, self: Uid) => foes(c, self, (c.src?.aff ?? []).filter((t) => c.src!.dodged[t] !== 1 && c.s.units[t].at === 'in')),
  },
} satisfies CustomFile;
