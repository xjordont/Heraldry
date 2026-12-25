// Before an adventure: its Climate, its Core Scenario (10.1.1), and how many Heroes come (10.5.1). It keeps nothing, and rolls with the die that it is given.
import type { Climate } from '../engine/types.ts';
import { T } from './data.ts';

/** One row of the table of 10.1.1. `glance` is a selection aid only: the entry of the scenario decides (11124). */
export interface Glance { climateRoll: number; climate: Climate; climateName: string; roll: number; scenario: string; name: string; intro: boolean; glance: string }
/** Rolls 1 to `d`, and says what for. */
export type Die = (d: number, why: string) => number;
/** `climateRoll` and `roll` are there only where a die decided. */
export interface Ground { climate: Climate; scenario: string; climateRoll?: number; roll?: number }

/** The rows of the table, of one Climate or of all. */
export const glances = (climate?: Climate): Glance[] => (T.glance as Glance[]).filter((x) => !climate || x.climate === climate);
/** The six Climates in the order of the 1d6. */
export const climates = (): { id: Climate; name: string; roll: number }[] => glances().filter((x) => x.roll === 1).map((x) => ({ id: x.climate, name: x.climateName, roll: x.climateRoll }));
/**
 * Steps 2 and 3 of the preparation (11107, 11108): whatever the parties do not select is rolled, 1d6 for the Climate and 1d6 for the
 * Core Scenario. Who names a scenario has named its Climate with it.
 */
export function chooseGround(die: Die, want: { climate?: Climate; scenario?: string } = {}): Ground {
  const l = glances(), own = want.scenario === undefined ? undefined : l.find((x) => x.scenario === want.scenario);
  if (want.scenario !== undefined && !own) throw new Error(`There is no Core Scenario "${want.scenario}".`);
  if (want.climate && !l.some((x) => x.climate === want.climate)) throw new Error(`There is no Climate "${want.climate}".`);
  if (own && want.climate && own.climate !== want.climate) throw new Error(`${own.name} is a Core Scenario of another Climate.`);
  if (own) return { climate: own.climate, scenario: own.scenario };
  const c = want.climate ? undefined : die(6, 'Climate'), climate = want.climate ?? l.find((x) => x.climateRoll === c)!.climate, roll = die(6, 'Core Scenario');
  return { climate, scenario: l.find((x) => x.climate === climate && x.roll === roll)!.scenario, ...(c === undefined ? {} : { climateRoll: c }), roll };
}
/** The standard solo or cooperative party for so many players (14711 to 14716): the totals it may have, and what each player brings where that is fixed. */
export function standardSplit(players: number): { total: number[]; each?: number } {
  if (players === 1) return { total: [3], each: 3 };
  if (players === 2) return { total: [4], each: 2 };
  if (players === 3) return { total: [3, 4] };
  if (players === 4) return { total: [4], each: 1 };
  throw new Error('One to four players share a party.');
}
