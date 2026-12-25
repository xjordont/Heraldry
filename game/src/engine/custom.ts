// What a <batch>.custom.ts file may use. Import from here, so that a batch depends on one module.
export type { CustomFile, CustomRule } from './content.ts';
export type { ECtx } from './expr.ts';
export type { G, Handler } from './core.ts';
export type { CondName, DmgType, Ev, Frame, Obj, Sel, Src, Sq, State, Uid, Unit, Zone } from './types.ts';
export { C } from './content.ts';
export { D } from './data.ts';
export { take } from './core.ts';
export { num, test, dice } from './expr.ts';
export { ctx, ectx, openSrc, closeSrc, type Ctx, type CheckResult } from './flow.ts';
export { ability, amount, best, flag, hasCond, hasRule, inPlay, isKo, maxHp, maxNrg, maxLuck, mods, moved, named, sum, touch } from './query.ts';
export { rollNumber, terms } from './roll.ts';
export { addCond, attach, detach, endCond, gainAp, gainNrg, gear, giveThp, hasTrait, heal, human, isAlly, isEnemy, loseAp, negatives, profile, spendAp, spendNrg, until } from './unit.ts';
export { adj, area, cells, count, dist, distTo, hideBlocked, losToSq, revealed, unitsAt, unseen, view, zoneCells } from './space.ts';
export { AUTO, itemChoices, lookCtx, objectChoices, resolveSpot, resolveWho, squareChoices, unitChoices } from './target.ts';
export { bodyOf, isPlace, placeAt, sqOf } from './place.ts';
export { coat } from './summon.ts';
export { setName } from './ops.ts';
export type { CustomFile as default } from './content.ts';
