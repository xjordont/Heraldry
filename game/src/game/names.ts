// Names for parties, in the manner of the Dying Lands. The book prints two, the Road Wardens and the Black Briar Raiders; the rest are ours.
import type { Pick } from '../ai/random.ts';

const OURS = ['Ashen Lanterns', 'Grey Pennon', 'Hollow Oath', 'Last Candle Company', 'Salt Road Wardens', 'Broken Tabards', 'Thornfield Muster', 'Winter Banner', 'Tollgate Company', 'Quiet Bell', 'Lantern and Spade', 'Mended Shield', 'Barrow Wardens', 'Rainward Company', 'Hedgerow Lances', 'Saint Orrin\'s Few', 'Copper Pilgrims', 'Fallow Field Muster', 'Ember Watch', 'Wayside Swords'];
const THEIRS = ['Black Pike Company', 'Crow Banner', 'Widow\'s Tithe', 'Gallows Oak Riders', 'Red Ditch Raiders', 'Iron Penny', 'Nettle Crown', 'Sable Hounds', 'Grave Toll', 'Bramble Knives', 'Carrion Pennant', 'Split Crown', 'Wolfsbane Company', 'Cold Hearth Raiders', 'Vulture Coin', 'Blackwater Reavers', 'Rust Banner', 'Hanged Lily', 'Low Road Knives', 'Bone Meadow Riders'];
export const partyName = (side: 0 | 1, pick: Pick, not = ''): string => { const l = (side ? THEIRS : OURS).filter((n) => n !== not); return l[pick(l.length)]; };
