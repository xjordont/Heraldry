// The campaign as everything else sees it. docs/CAMPAIGN.md describes it.
import type { Db } from '../data/load.ts';
import { OPS, PHASES, setDb } from './core.ts';
import './phases.ts';
import { loadRules } from './rules.ts';

/** Once, after `init` of the engine: the campaign shares its data and brings its own battle rules. Returns what is wrong. */
export function openCampaign(db: Db): string[] {
  setDb(db);
  const steps = Object.entries(PHASES).flatMap(([id, p]) => p.steps.flatMap((x) => (typeof x === 'string' ? [x] : x.each)).filter((x) => !OPS[x]).map((x) => `Phase "${id}" names a step "${x}" that nobody has written`));
  return [...steps, ...loadRules()];
}
export { advance, check, fallback, Illegal, lotOf, newCampaign, NotBuilt, type Stepped } from './core.ts';
export { battleOf, report, type Battle } from './battle.ts';
export { migrate, viewOf } from './save.ts';
export { decide, type Mind, type Said } from './rival.ts';
export { rumours, type Rumour } from './rumours.ts';
export { ACTIONS, stock } from './town.ts';
export { enrol, rosterNo } from './crew.ts';
export { EVENTS } from './expedition.ts';
export { FINALE } from './finale.ts';
export { HOOKS } from './outcomes.ts';
export { JOURNEYS } from './journeys.ts';
export { PERKS } from './perks.ts';
export type * from './types.ts';
