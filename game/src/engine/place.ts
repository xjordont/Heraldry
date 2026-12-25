// A place as a value. Expressions and saved names hold a square, with the size of what stood there, as one number beyond every Uid. So dist(),
// count(), a query, `toward`, and `from` take a combatant or a place, and nobody has to say which it is.
import { grid, level } from './geom.ts';
import type { SizeCode, Sq, State, Uid, Unit } from './types.ts';

export const PLACE = 1 << 20;
const SZ = 1 << 16;
/** The place at a square, or -1 for no square. */
export const placeAt = (sq: Sq, sz: SizeCode = 0): number => (sq < 0 ? -1 : PLACE + sz * SZ + sq);
export const isPlace = (x: unknown): x is number => typeof x === 'number' && x >= PLACE;
/** Its square. A plain square stays what it is. */
export const sqOf = (x: number): Sq => (x >= PLACE ? x % SZ : x);
const NOBODY = { kind: 'npc', side: 2, group: 0, name: '', at: 'in', lvl: 0, ab: null, hp: 1, hpMax: 1, thp: 0, cond: [], rules: [], weapons: [], items: [], nat: [], powers: [], tags: [], used: {}, carry: [], mon: null } as unknown as Unit;
/** Whoever or whatever a value names, as something to measure from. A place stands on its own ground, and nobody is there. */
export function bodyOf(s: State, x: Uid): Unit {
  if (x < PLACE) return s.units[x];
  const sq = x % SZ, sz = (((x - PLACE) / SZ) | 0) as SizeCode;
  return { ...NOBODY, id: x, sq, sz, z: level(grid(s), sq, sz) };
}
