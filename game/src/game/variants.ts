// The replay variants of Basic Mode (B.7), as the briefing offers them: a short name, one plain sentence, and which go together.
import type { GameOptions } from '../engine/types.ts';

export interface VariantOffer { id: string; name: string; does: string; /** It is nothing without this one. */ needs?: string }
/** In the order of the book. Random Monster Groups are apart, because they ask for a Climate. */
export const VARIANTS: readonly VariantOffer[] = [
  { id: 'advanced-ogre', name: 'Advanced Ogre', does: 'An Ogre sleeps at a fourth Monster Entry, on a fourth Satchel worth 4c.' },
  { id: 'traps', name: 'Traps', does: 'Any Satchel, and the Strongbox, may be trapped, and your Heroes can look for the trap or remove it.' },
  { id: 'hidden-strongbox', name: 'Hidden Strongbox', does: 'Three Strongboxes stand on the midline, and only one of them is real.' },
  { id: 'undead-horde', name: 'Undead Horde', does: 'Whenever a Skeleton Warrior falls, another one comes.' },
  { id: 'goblin-horde', name: 'Goblin Horde', does: 'Whenever a Goblin falls, another one comes.' },
  { id: 'bandit-horde', name: 'Bandit Horde', does: 'Whenever a Bandit falls, another one comes.' },
  { id: 'night-skirmish', name: 'Night Skirmish', does: 'The battlefield is dark, and each party has one Torch.' },
  { id: 'ogre-toll', name: 'Ogre Toll', does: 'A Hero beside the Ogre may pay 2c and make a SPI Check, so that it leaves your party alone.', needs: 'advanced-ogre' },
];
/** Followed by a Climate: 'random-monster-groups:greenmark'. */
const GROUPS = 'random-monster-groups:';
export const HAND = 'by-hand', AUTO = 'auto-setup';
const RIVALS: readonly string[] = ['matched', 'draft'];

export const packsOf = (l: readonly string[]): string | null => l.find((v) => v.startsWith(GROUPS))?.slice(GROUPS.length) ?? null;
/** The Climate whose Monsters come, or null for the three packs of the scenario. */
export const withPacks = (l: readonly string[], climate: string | null): string[] => [...l.filter((v) => !v.startsWith(GROUPS)), ...(climate ? [GROUPS + climate] : [])];
/** One variant on or off, with what it needs, and without what needs it. */
export function flip(l: readonly string[], id: string, on: boolean): string[] {
  const need = VARIANTS.find((v) => v.id === id)?.needs, off = on ? [id, need] : [id, ...VARIANTS.filter((v) => v.needs === id).map((v) => v.id)];
  return [...l.filter((v) => !off.includes(v)), ...(on ? [...(need ? [need] : []), id] : [])];
}
/** Whoever has everybody placed for them lays no terrain by hand. */
export const placing = (l: readonly string[], auto: boolean): string[] => [...l.filter((v) => v !== AUTO && !(auto && v === HAND)), ...(auto ? [AUTO] : [])];
/** What still means something in this kind of game: the variants of Basic Mode go with it, and those of competitive play with the other scenarios. */
export const fitting = (l: readonly string[], profile: GameOptions['profile']): string[] => l.filter((v) => (v === HAND ? profile !== 'learn' && !l.includes(AUTO) : v.startsWith(GROUPS) || VARIANTS.some((x) => x.id === v) ? profile === 'basic' : !RIVALS.includes(v) || profile === 'core'));
/** Their names, for one line of the briefing. */
export const chosen = (l: readonly string[]): string[] => [...(packsOf(l) ? ['Random Monster Groups'] : []), ...VARIANTS.filter((v) => l.includes(v.id)).map((v) => v.name)];
