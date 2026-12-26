// What a goal of the primary objective asks for, in plain words: what to do, where, what it costs, and what it sets off. Each goes with a count of the panel,
// by the name that the scenario gives it. The AP and the Checks are those of the book (tests/unit/tasks.test.ts holds them against the manuscript).
import { leavesAstray, leavingEnds } from '../scenarios/index.ts';
import { squareName } from '../ui/log.ts';
import type { Obj, Side, State, Unit } from '../engine/types.ts';

const list = (a: string[], or = 'and'): string => (a.length < 2 ? a[0] ?? '' : a.length === 2 ? `${a[0]} ${or} ${a[1]}` : `${a.slice(0, -1).join(', ')}, ${or} ${a[a.length - 1]}`);
interface Look { s: State; solo: boolean; /** ' at A1, B2, or C3', or nothing while none of them lies on the map. */ at: (key: RegExp, open?: (o: Obj) => boolean) => string; /** The same as a sentence: 'They are at A1 and B2.' */ lie: (key: RegExp, open?: (o: Obj) => boolean) => string }
type Task = string | ((x: Look) => string);
const AGAIN = 'After a failure they can try again.', OUT = 'Whoever carries it then leaves by an edge of the map.', OUTS = 'Whoever carries them then leaves by an edge of the map.';
const still = (flag: string) => (o: Obj): boolean => !o.x?.[flag];
const looks = (s: State): Look => {
  const of = (key: RegExp, open: (o: Obj) => boolean = () => true): string[] => s.objs.filter((o) => key.test(String(o.key ?? '')) && !o.gone && o.held < 0 && o.sq >= 0 && open(o)).map((o) => squareName(s.map.w, o.sq));
  return { s, solo: s.opts.mode === 'pve', at: (k, o) => { const l = of(k, o); return l.length ? ` at ${list(l, 'or')}` : ''; }, lie: (k, o) => { const l = of(k, o); return !l.length ? '' : l.length > 1 ? ` They are at ${list(l)}.` : ` It is at ${l[0]}.`; } };
};
const boss = (who: string, then = ''): string => `Attack ${who} until they are at 0 HP.${then ? ` ${then}` : ''}`;

/** 14126: the Colossus is a statue, awake, awake and brought low so that it can be climbed, or defeated. */
const giant = (s: State): 'inert' | 'up' | 'down' | 'fallen' => {
  const u = s.units?.find((x) => x.kind === 'monster' && x.key === 'mon.cursed-colossus');
  return !u || (u.still && u.hp > 0) ? 'inert' : u.hp <= 0 || u.at === 'dead' || u.at === 'gone' ? 'fallen' : u.cond.some((c) => /^(prone|immobilized|stunned)$/.test(c.c)) ? 'down' : 'up';
};
/** 14126, 14128, 14143: how to come by the Heartstone, as things stand. Once it has been picked up, it is carried like anything else. */
const heartstone = ({ s, at }: Look): string => {
  const o = s.objs?.find((x) => x.key === 'heart'), how = giant(s), here = at(/^heart$/);
  if (o?.x?.out) return 'The Heartstone has left the battlefield.';
  if (o && o.held >= 0) return 'Whoever carries the Heartstone leaves by an edge of the map. If they drop it, a Hero beside it can take it: Interact [1 AP].';
  if (s.scen?.heart) return `The Heartstone lies on the ground. Beside it${here}: Interact [1 AP] to take it. ${OUT}`;
  if (how === 'fallen') return `The Colossus is defeated, and the Heartstone lies on the ground. Beside it${here}: Interact [2 AP] to take it. ${OUT}`;
  if (how === 'inert') return `Climb to the chest of the Colossus${here}, and beside it: Interact [2 AP] to take the Heartstone. The Colossus then wakes, as it does after 15 damage. ${OUT}`;
  return `The Colossus is awake, with the Heartstone in its chest${here}. It can be climbed only while it is Prone, Immobilized, or Stunned${how === 'down' ? ', as it is now' : ''}. Then climb onto it from beside it, with a STR Check, and up there: Interact [2 AP] to take the Heartstone. ${OUT}`;
};

/** By scenario and by the name of the count. The key '' belongs to the objective as a whole, where no count speaks of it. */
export const TASKS: Record<string, Record<string, Task>> = {
  'scn.ashlands-1': {
    'The Star Lens is extracted': (x) => `Beside the Star Lens${x.at(/^lens$/)}: Interact [1 AP] to take it. ${OUT}`,
    'Orrery Fragments extracted': (x) => `Beside a Fragment${x.at(/^or\d/)}: Interact [1 AP] to take it. ${OUT}`,
    '': 'To take one of them: Interact [1 AP] beside it. Only what a Hero carries off the map counts.',
  },
  'scn.ashlands-2': {
    'Trial Points': (x) => `Each Pedestal gives your party 1 point, once. Beside it: Interact [2 AP] and a Check, which is INT for Insight${x.at(/^pe1$/)}, STR for Might${x.at(/^pe2$/)}, and SPI for Will${x.at(/^pe3$/)}. ${AGAIN} The first success of all brings the Guardian Construct, Awake, to the middle of the Courtyard.`,
    'The Gateway is open': (x) => `Beside the Sealed Gateway${x.at(/^gateway$/)}: Interact [3 AP], with no Check. The party needs 2 Trial Points for it${x.solo ? ', and all 3 for the objective' : ''}. It cannot begin while the Guardian Construct is Awake, within 6", and has LOS to that Hero.${x.solo ? '' : ' Whoever opens it claims the Vault Keystone, and wins.'}`,
  },
  'scn.ashlands-3': {
    'Treasure Chests looted': (x) => `No Chest is on the map at first. Each start of Rounds 2 to 5 shifts one Unstable Ground zone, and on a 5 or 6 of a d6 a Chest appears in its middle.${x.lie(/chest|^c\d|^ug/i)} Beside a Chest: Interact [1 AP] to loot it.`,
    '': 'Each start of Rounds 2 to 5 shifts one Unstable Ground zone, and on a 5 or 6 of a d6 a Treasure Chest appears in its middle. Beside it: Interact [1 AP] to loot it. Then carry it off the map.',
  },
  'scn.ashlands-4': {
    'The Greater Tablet Cache is extracted': (x) => `One of the 3 Caches is the Greater one. Beside the lectern${x.at(/^lectern$/)}: Interact [2 AP] and an INT Check show which. ${AGAIN} Beside a Cache${x.at(/^ca\d/)}: Interact [1 AP] to take it. ${OUT}`,
    'The Archive Codex is extracted': (x) => `Beside the lectern${x.at(/^lectern$/)}: Interact [1 AP] to take the Codex. ${OUT}`,
    'Extracted Coin Value': 'If nobody leaves with the Codex, the party with the most of this wins. It counts what the Heroes loot from Chests, and what they carry off the map. Coins for defeated Monsters only break a tie.',
  },
  'scn.ashlands-5': {
    'Ritual Steps': (x) => `Beside the altar${x.at(/^altar$/)}: Interact [2 AP] and a SPI Check for 1 step. ${AGAIN} Any Hero of the party may do it. The second step removes every Broken Saint Revenant.`,
    'Extracted Coin Value': "If nobody completes the Ritual or leaves with Kest's Reliquary, the party with the most of this wins. It counts what the Heroes loot from Chests, and what they carry off the map. Coins for Ritual Steps do not count, and those for defeated Monsters only break a tie.",
    '': "Beside the altar: Interact [1 AP] to take Kest's Reliquary. It wakes the Broken Saint Revenants. Whoever carries it then leaves by an edge of the map.",
  },
  'scn.ashlands-6': {
    'Binding Points Broken': (x) => `Attack a Binding Point until it is at 0 HP, or beside it: Interact [2 AP] and a STR Check, which breaks it at once. ${AGAIN}${x.lie(/^bp\d/, (o) => Number(o.x?.state ?? 0) !== 2)}`,
    'Binding Points Sealed': (x) => `Beside a Binding Point: Interact [2 AP] and a SPI Check. A failure costs the Hero 1d4 necrotic damage. One that is Broken takes Interact [3 AP], with Disadvantage.${x.lie(/^bp\d/, (o) => Number(o.x?.state ?? 0) !== 1)}`,
    'The Vault Record is extracted': (x) => `Once the vault is open, beside the lectern inside it${x.at(/^rec$/)}: Interact [1 AP] to take the Record. ${OUT}`,
  },
  'scn.undermarches-1': {
    'Crystal Nodes harvested': (x) => `Beside a Crystal Node: Interact [2 AP] and an INT Check. ${AGAIN} On a success the Hero carries a Crystal Cluster.${x.lie(/^n\d/)}`,
    'Crystal Clusters extracted': 'Whoever carries a Crystal Cluster leaves by an edge of the map.',
  },
  'scn.undermarches-2': {
    'The Survey Map is delivered': (x) => `Beside the Survey Map${x.at(/^map$/)}: Interact [1 AP] to take it. ${x.solo ? 'Its bearer crosses the Chasm, and leaves by the edge on the far side.' : `Its bearer crosses the Chasm, and beside the Cartographer's Stone${x.at(/^stone$/)} delivers it.`} If the Map falls into the Chasm, it is lost.`,
  },
  'scn.undermarches-3': {
    'Gemstone Clusters mined': (x) => `Beside a Gemstone Vein: Interact [2 AP] and a STR Check. ${AGAIN} On a success the Hero carries a Gemstone Cluster.${x.lie(/^v\d/, still('mined'))}`,
    // 13117: that moment comes once.
    'Unstable Support Beams standing': (x) => (x.s.scen?.mainShut ? 'The Main Exit has collapsed, because fewer than 2 Beams stood at the end of Round 5.' : x.s.round > 5 ? 'The Main Exit held at the end of Round 5, so it stays open.' : 'At the end of Round 5 the Main Exit collapses, unless at least 2 Beams stand then.'),
    'Gemstone Clusters extracted': 'Whoever carries a Gemstone Cluster leaves by an exit that is open.',
  },
  'scn.undermarches-4': {
    'The Outpost Commander is defeated': boss('the Outpost Commander', 'If they still stand at the end of Round 4, one more Monster Group arrives.'),
    'The Battle Plans are extracted': (x) => `Beside the Battle Plans${x.at(/^plans$/)}: Interact [2 AP] to take them. ${OUTS}`,
    '': 'To take the Battle Plans: Interact [2 AP] beside them. Whoever carries them then leaves by an edge of the map.',
  },
  'scn.undermarches-5': {
    'The Heart of Shadow is extracted': (x) => `Beside the Heart of Shadow${x.at(/^heart$/)}: Interact [1 AP] to take it. Its bearer has -1 SPI. ${OUT}`,
    'Fonts of Light consecrated': (x) => `Beside an unlit Font: Interact [2 AP] and a SPI Check. ${AGAIN}${x.lie(/^f\d/, still('lit'))}`,
    '': 'Beside the Heart of Shadow: Interact [1 AP] to take it. Its bearer has -1 SPI, and leaves with it by an edge of the map.',
  },
  'scn.undermarches-6': {
    'Shadow Orbs destroyed': (x) => `Attack an Orb until it is at 0 HP.${x.lie(/^o\d/)}`,
    'The Shadow Caller is defeated': boss('the Shadow Caller', 'Their Ritual goes on 1 step at the end of each round while they are in the Binding Circle and at least half of the Orbs stand.'),
    'Ritual Steps': 'The Ritual goes on 1 step at the end of each round while the Shadow Caller is alive in the Binding Circle and at least half of the Orbs stand. At 6 the Bound Shadow Spirit appears. Beside it: Interact [3 AP] and a SPI Check to bind it.',
  },
  'scn.pale-city-1': {
    'Chest contents extracted': (x) => `Beside an Arcane Treasure Chest: Interact [1 AP] to loot it. One that is Magically Sealed takes Interact [2 AP] and an INT Check. ${AGAIN} ${OUTS}${x.lie(/^c\d/)}`,
  },
  'scn.pale-city-2': {
    'Rare Reagents extracted': (x) => `Beside a Reagent Chest: Interact [1 AP] to loot it. ${OUTS}${x.lie(/^rc\d/)}`,
  },
  'scn.pale-city-3': {
    'Heirlooms extracted': 'Beside an Heirloom that lies free: Interact [1 AP] to take it. Whoever carries it then leaves by an edge of the map.',
    'Sarcophagi opened': (x) => `Beside a Sarcophagus: Interact [2 AP] and a STR Check. ${AGAIN} Each one releases a Restless Spirit, and some are empty.${x.solo ? '' : ' An Heirloom inside takes Interact [1 AP] more, and counts once it is carried off the map.'}${x.lie(/^sa\d/, still('open'))}`,
  },
  'scn.pale-city-4': {
    'Clockwork Guardians defeated': 'Attack each of them until they are at 0 HP. Each drops a Clockwork Core where they fall.',
    'Clockwork Cores extracted': `Beside a Core: Interact [1 AP] to take it. ${OUT}`,
    // 13657, 13659: between rivals no count speaks of the Cores.
    '': `Beside a Clockwork Core: Interact [1 AP] to take it. ${OUT}`,
  },
  'scn.pale-city-5': {
    'The Ice Wyrm is defeated': boss('the Ice Wyrm', 'Until then nobody can loot the Central Hoard Pile.'),
    'The Hoard is extracted': (x) => `Once the Wyrm is defeated, beside the Central Hoard Pile${x.at(/^hoard$/)}: Interact [3 AP] to take it. ${OUT}`,
    'The Central Hoard Pile is looted': (x) => `Once the Wyrm is defeated, beside the Pile${x.at(/^hoard$/)}: Interact [3 AP]. Whoever loots it wins, and has its contents at once.`,
    'Damage to the Ice Wyrm': 'If the Wyrm is defeated and nobody loots the Hoard, the party with the most damage gains Coins.',
  },
  'scn.pale-city-6': {
    'The Magistrate is defeated': boss('the Frost Bailiff Magistrate', 'Then both of their items drop where they fell.'),
    'An item is extracted': `Beside the Heartfrost Shard or the Staff of Winter: Interact [1 AP] to take it. ${OUT}`,
    'Shard Seekers: item extracted': `Once the Magistrate is defeated, beside the Heartfrost Shard: Interact [1 AP] to take it. ${OUT}`,
    'Bounty Hunters: item extracted': `Once the Magistrate is defeated, beside the Staff of Winter: Interact [1 AP] to take it. ${OUT}`,
  },
  'scn.greenmark-1': {
    'The Boar is defeated': boss('the Great Forest Boar', 'They leave the Pristine Boar Pelt where they fall.'),
    'The Pelt is extracted': (x) => `Once the Boar is defeated, beside the Pelt${x.at(/^pelt$/)}: Interact [1 AP] to take it. ${OUT}`,
    'Damage to the Boar': 'If nobody leaves with the Pelt, the party with the most damage wins.',
    '': 'Defeat the Great Forest Boar. Beside the Pelt that they leave: Interact [1 AP] to take it. Whoever carries it then leaves by an edge of the map.',
  },
  'scn.greenmark-2': {
    'Standing Stones claimed': (x) => `Beside a Standing Stone: Interact [2 AP] and a SPI Check. ${AGAIN} The first attempt of all brings the Antlered Warden, Awake, to that Stone.${x.lie(/^s\d/, still('claim'))}`,
  },
  'scn.greenmark-3': {
    'The Toll Captain is defeated': boss('the Toll Captain', 'If they still stand at the end of Round 3 with more than half of their HP, Bandits arrive.'),
    'Stolen Wagons looted': (x) => `Beside a Wagon: Interact [1 AP]. Not while the Toll Captain holds it hostage.${x.lie(/^w\d/)}`,
  },
  'scn.greenmark-4': {
    'Silk Bundles extracted': (x) => `Beside a Silk Bundle: Interact [2 AP] and an INT Check. The Hero carries it after a failure too, but then it is worth less, and a natural 1 ruins it. ${OUT}${x.lie(/^b\d/)}`,
  },
  'scn.greenmark-5': {
    'Clues deciphered': (x) => `Beside a Clue: Interact [1 AP] and an INT Check. ${AGAIN} Once more than half are deciphered, the Emissary and the Forest-Road Reeve, who is Awake, appear in the Bandit Camp.${x.lie(/^k\d/, still('read'))}`,
    'The Emissary or the Satchel is extracted': 'Once the Emissary has appeared: Defeat the Forest-Road Reeve, or draw them more than 3" away from the Emissary. Then beside the Emissary: Interact [1 AP] to lead them. They follow that Hero, and both leave by the same edge of the map. If the Emissary falls, take the Diplomatic Satchel instead: Interact [1 AP] beside it, and carry it off by any edge of the map.',
  },
  'scn.greenmark-6': {
    'Ritual Progress': 'It goes on 1 step at the end of each round in which nobody attacked the Old Growth Treant, no Hero touched or carried the Heartwood Totem, and the Totem is beside the Treant.',
    'Ward Steps': (x) => `Beside the Mother Tree${x.at(/^mothertree$/)}: Interact [2 AP] and a SPI Check for 1 step, at most 1 in each round. A party loses all of them if one of its Heroes attacks the Treant or touches the Totem.`,
    'Damage to the Treant': 'If the Treant is defeated before the ritual is complete and nobody leaves with the Totem, the party with the most damage gains Coins.',
    '': 'Beside the Old Growth Treant: Interact [3 AP] and a STR Check to pry the Totem loose. Whoever carries it then leaves by an edge of the map.',
  },
  'scn.sun-drowned-1': {
    'The Raider Chieftain is defeated': boss('the Raider Chieftain'),
    'The Wellspring is held after that': (x) => `At the end of a round, a Hero stands within 2" of the Wellspring${x.at(/^well$/)}, and no Monster does.`,
    'Controls the Wellspring': (x) => `At the end of the round, only your Heroes stand within 2" of the Wellspring${x.at(/^well$/)}, and no Monster does. The end of Round 7 decides.`,
  },
  'scn.sun-drowned-2': {
    'Elemental Loci searched': (x) => `Beside a Locus: Interact [1 AP] and an INT Check. ${AGAIN} The first two successes bring Flame Guardians, and the third reveals the Lost Brazier.${x.lie(/^lc\d/, still('found'))}`,
    "The Brazier's power is claimed": (x) => `Beside the Lost Brazier: Interact [1 AP] to take it. Its bearer, beside the Altar of Binding${x.at(/^altar$/)}: Interact [3 AP] and a SPI Check. On a failure everybody within 2" takes 1d8 fire damage, and they can try again.`,
  },
  'scn.sun-drowned-3': {
    'Sarcophagi looted': (x) => `Beside a Sarcophagus: Interact [2 AP] and a STR or INT Check to open it. ${AGAIN} Then Interact [1 AP] to loot it.${x.solo ? '' : ` ${OUTS}`}${x.lie(/^sa\d/, still('looted'))}`,
    'Sarcophagus loot brought out': 'Whoever carries the loot of a Sarcophagus leaves by an edge of the map.',
  },
  'scn.sun-drowned-4': {
    'The Hoard of the Wastes is looted': 'Defeat the Great Sandwyrm first. Then beside the Hoard: Interact [2 AP]. What it holds is the party\'s at once.',
    'Damage to the Sandwyrm': 'It counts every HP that the party takes from the Great Sandwyrm.',
    '': 'Defeat the Great Sandwyrm first. The Hoard then lies where they fell, and beside it: Interact [2 AP]. Whoever loots it wins, and has its contents at once.',
  },
  'scn.sun-drowned-5': {
    'The Heartstone is extracted': (x) => heartstone(x),
    'Damage to the Colossus': (x) => ({ inert: 'It wakes after 15 damage.', up: 'The Colossus is awake, and hostile to all.', down: 'The Colossus is awake, and hostile to all.', fallen: 'The Colossus is defeated.' })[giant(x.s)],
    '': (x) => heartstone(x),
  },
  'scn.sun-drowned-6': {
    'Glyphic Stones shattered': (x) => `Attack a Stone until it is at 0 HP. Once enough are shattered, the Cinder Lord appears on the Dais.${x.lie(/^gs\d/)}`,
    'Glyphic Stones Reinforced': (x) => `Beside a Stone: Interact [2 AP] and a SPI Check. ${AGAIN} A Reinforced Stone that is damaged regains 3 HP for Interact [1 AP].${x.lie(/^gs\d/, still('reinforced'))}`,
    "Cinder Lord's Boon": 'The Cinder Lord gives it at the start of their next activation after they appear. Do not attack them before that, or the Boon is lost.',
  },
  'scn.mire-1': {
    'The Reliquary is extracted': (x) => `Beside the Reliquary${x.at(/^reliquary$/)}: Interact [2 AP] and a SPI Check to take it. A failure costs the Hero 1d6 psychic damage, and they can try again. ${OUT}`,
    '': 'Beside the Reliquary: Interact [2 AP] and a SPI Check to take it. A failure costs the Hero 1d6 psychic damage. Whoever carries it then leaves by an edge of the map.',
  },
  'scn.mire-2': {
    'The Sunstone Amulet is extracted': `It lies in one of the Offering Piles. ${OUT}`,
    'Offering Piles brought out': (x) => `Beside a Pile: Interact [1 AP] to loot it. ${OUTS}${x.lie(/^of\d/)}`,
    'Coin Value from the Offering Piles': (x) => `Beside a Pile: Interact [1 AP] to loot it. ${OUTS}${x.lie(/^of\d/)}`,
  },
  'scn.mire-3': {
    'The Mire Titan is defeated': (x) => boss('the Mire Titan', [x.solo ? '' : 'The party of whoever deals the last blow wins.', x.s.units?.some((u) => u.key === 'mon.mire-titan') ? 'A Wandering Mire Titan is another Monster, and does not count.' : ''].filter(Boolean).join(' ')),
    'Glimmering Geodes escaped with': (x) => `Beside a Geode: Interact [1 AP] to take it. ${OUT}${x.lie(/^ge\d/)}`,
  },
  'scn.mire-4': {
    'The Heartwood is destroyed': (x) => `Attack the Blighted Heartwood${x.at(/^hw$/)} until it is at 0 HP.`,
    'Syphon Steps': (x) => `Beside the Heartwood${x.at(/^hw$/)}: Interact [3 AP] and an INT Check for 1 step. ${AGAIN}`,
  },
  'scn.mire-5': {
    'Cursed Effigies destroyed': (x) => `Attack an Effigy until it is at 0 HP. Heroes within 6" of one at the start of a round become Cursed.${x.lie(/^ef\d/)}`,
    "Salttide's Pact is in force": 'After 2 full rounds in which your party did no damage to Edrava Salttide, beside them: Interact [2 AP] and a SPI Check. Then keep them alive, and more than half of the Effigies intact, until the end of Round 7.',
  },
  'scn.mire-6': {
    'Hoard Coin Value': 'The Coins and Treasure from the Hoard Chests that the party has retrieved.',
    'The Great Swamp Serpent is defeated': boss('the Great Swamp Serpent', 'They appear once a Hero enters, or uses Interact, within 6" of the Sinkhole Pool.'),
    'Hoard Chests retrieved': (x) => `In the Deep Water of the Sinkhole Pool: Interact [3 AP] and a STR Check. ${AGAIN} What a Chest holds is the party's at once.${x.lie(/^hc\d/)}`,
  },
};
/** What to do for this count, or nothing where its name says it all. */
export function task(s: State, label: string): string {
  const t = TASKS[s.opts.scenario]?.[label];
  return t === undefined ? '' : (typeof t === 'string' ? t : t(looks(s))).trim();
}
/** Counts that a scenario does not keep, though a player waits for them: the Hoard, which nobody has to carry off between rivals (13726). */
export function more(s: State): { label: string; n: number; of?: number; side?: Side }[] {
  return s.opts.scenario === 'scn.pale-city-5' && s.opts.mode === 'pvpve' ? [{ label: 'The Central Hoard Pile is looted', n: s.scen.looted ? 1 : 0, of: 1 }] : [];
}

/* --------------------------------------------------------------- what an ending keeps */

/** 10.5.11, in one sentence for each grade of an adventure without rivals. */
export const KEEPS: Record<string, string> = {
  major: 'A **Major Victory** keeps everything: the treasure that was carried out, the CV of the Monsters, the reward of the objective, and that of the Secondary Objective.',
  costly: 'A **Costly Victory** keeps the treasure that was carried out, but only three quarters of all Coins, because a Secondary Objective was not completed.',
  withdrawal: 'A **Withdrawal** keeps only what the Heroes carried off the battlefield. The CV of the Monsters, and the rewards of the primary and the Secondary Objective, are lost.',
  catastrophe: 'A **Catastrophe** keeps nothing that was not banked during the battle.',
};

/** The Triumph Finale ends in Victory or in Defeat alone, and a lost one ends the campaign (15799, 15875). */
export const isFinale = (scenario: string): boolean => scenario.startsWith('tobj.');
export const LOST = 'the **Triumph Finale** is lost, and the campaign ends in defeat';
export const LAST: Record<'won' | 'lost', string> = { won: 'The **Triumph Finale** is won, and the campaign ends in Triumph.', lost: 'The **Triumph Finale** is lost, and the campaign ends in defeat. There is no Aftermath, and no other Town Phase.' };
/** What it means that this Hero leaves now, where it ends the adventure. */
export function lastOut(s: State, u: number): string | null {
  const t = leavingEnds(s, u);
  if (!t && leavesAstray(s, u)) return `**This is not the way out that the objective asks for**, so ${s.units[u].name} will not count as extracted.`;
  if (t && /Withdrawal/.test(t) && isFinale(s.opts.scenario)) return '**This loses the Triumph Finale, and the campaign with it**, for nobody else is left. In the Finale there is no Withdrawal, and nothing is kept.';
  return t && /Withdrawal/.test(t) ? `**This ends the adventure as a Withdrawal**, for nobody else is left. ${KEEPS.withdrawal.replace('A **Withdrawal**', 'The party')}`.replace('The party keeps only what the Heroes carried', 'The party keeps only what its Heroes carried') : t;
}

/* ------------------------------------------------------------ what one Interact brings */

const NONE_LOST = 'On a failure, nothing happens, and they can try again.';
type Deed = (s: State, u: Unit) => string;
/** By scenario and act: what a success and a failure bring, said before anybody spends the AP. */
const BRINGS: Record<string, Deed | string> = {
  'scn.ashlands-2#insight': (s, u) => trial(s, u), 'scn.ashlands-2#might': (s, u) => trial(s, u), 'scn.ashlands-2#will': (s, u) => trial(s, u),
  'scn.ashlands-2#open': (s, u) => (s.opts.mode === 'pve' ? 'The Gateway opens, and is the way out. No Check is needed.' : `The Gateway opens. ${u.name} claims the Vault Keystone, and your party wins. No Check is needed.`),
  'scn.ashlands-4#read': (_, u) => `On a success, ${u.name} learns which Tablet Cache is the Greater one. ${NONE_LOST}`,
  'scn.ashlands-5#quiet': (_, u) => `On a success, the party of ${u.name} gains 1 Ritual Step. The second one removes every Broken Saint Revenant. ${NONE_LOST}`,
  'scn.ashlands-5#take': (_, u) => `${u.name} takes Kest's Reliquary. The Broken Saint Revenants wake.`,
  'scn.ashlands-6#seal': 'On a success, the Binding Point is Sealed, with 3 HP and 1 AV more. On a failure, the Hero suffers 1d4 necrotic damage.',
  'scn.ashlands-6#reseal': 'On a success, the Binding Point is Sealed again, with half of its HP and 3 more. On a failure, the Hero suffers 1d4 necrotic damage.',
  'scn.ashlands-6#force': `On a success, the Binding Point is Broken at once. ${NONE_LOST}`,
  'scn.undermarches-1#harvest': (_, u) => `On a success, ${u.name} carries a Crystal Cluster. ${NONE_LOST}`,
  'scn.undermarches-3#mine': (_, u) => `On a success, ${u.name} carries a Gemstone Cluster. ${NONE_LOST}`,
  'scn.undermarches-5#consecrate': `On a success, the Font is lit. ${NONE_LOST}`,
  'scn.pale-city-1#unseal': (_, u) => `On a success, ${u.name} loots the Chest and carries what it holds. ${NONE_LOST}`,
  'scn.pale-city-3#open': `On a success, the Sarcophagus opens and shows whether an Heirloom lies in it, and a Restless Spirit appears. ${NONE_LOST}`,
  'scn.pale-city-5#loot': (s, u) => (s.opts.mode === 'pve' ? `${u.name} carries the Central Hoard Pile. It counts once they leave the battlefield with it.` : 'Your party has the Hoard at once, and wins.'),
  'scn.greenmark-2#activate': (s) => `On a success, your party claims this Stone for good. ${NONE_LOST}${s.units.some((x) => x.key === 'mon.antlered-warden') ? '' : ' Whatever the Check shows, the Antlered Warden then appears beside the Stone, Awake.'}`,
  'scn.greenmark-4#harvest': (_, u) => `On a success, ${u.name} carries the Bundle. On a failure, they carry it too, but it is worth a third less. A natural 1 ruins it.`,
  'scn.greenmark-5#decipher': `On a success, the Clue is deciphered. Once more than half are, the Emissary and the Forest-Road Reeve appear in the Bandit Camp. ${NONE_LOST}`,
  'scn.greenmark-6#tend': `On a success, your party gains 1 Ward Step. ${NONE_LOST}`,
  'scn.greenmark-6#pry': (_, u) => `On a success, ${u.name} carries the Heartwood Totem, and it triggers Guardian's Fury. ${NONE_LOST}`,
  'scn.sun-drowned-2#search': `The first two successes of all bring Flame Guardians, and the third reveals the Lost Brazier. ${NONE_LOST}`,
  'scn.sun-drowned-2#bind': `On a success, the power of the Brazier is claimed. On a failure, everybody within 2" suffers 1d8 fire damage.`,
  'scn.sun-drowned-3#force': `On a success, the Sarcophagus is open, and can be looted. ${NONE_LOST}`,
  'scn.sun-drowned-3#unseal': `On a success, the Sarcophagus is open, and can be looted. ${NONE_LOST}`,
  'scn.sun-drowned-5#take': (s, u) => `${u.name} carries the Heartstone.${s.scen.heart || giant(s) !== 'inert' ? '' : ' The Colossus then wakes.'}`,
  'scn.sun-drowned-6#reinforce': `On a success, the Stone is Reinforced: 5 HP more. ${NONE_LOST}`,
  'scn.mire-1#claim': (_, u) => `On a success, ${u.name} carries the Reliquary. On a failure, they suffer 1d6 psychic damage.`,
  'scn.mire-4#syphon': `On a success, your party gains 1 Syphon Step. ${NONE_LOST}`,
  'scn.mire-6#haul': `On a success, your party has what the Chest holds at once. ${NONE_LOST}`,
};
function trial(s: State, u: Unit): string {
  return `On a success, the party of ${u.name} gains 1 Trial Point.${s.units.some((x) => x.key === 'mon.guardian-construct') ? '' : ' It is the first success of all, so the Guardian Construct then appears in the middle of the Courtyard, Awake.'} ${NONE_LOST}`;
}
/** `id` of a button: 'interact:4:scn.ashlands-2.the-trials#act.insight'. */
export function brings(s: State, u: Unit, id: string): string | null {
  const m = /^interact:\d+:(scn\.[a-z-]+-\d+)\.[^#]*#act\.([\w-]+)$/.exec(id), x = m && BRINGS[`${m[1]}#${m[2]}`];
  return !x ? null : typeof x === 'string' ? x : x(s, u);
}
