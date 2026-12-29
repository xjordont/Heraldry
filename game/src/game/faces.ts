// Who stands for a Hero on the map and in every list. A player may choose a picture. Printed Heroes have their own. Everybody else gets a
// face of their own ancestry, one that suits their class where the book has it, always the same for the same Hero, and no two alike at one table.
// The entries are those of data/art/index.json: `face.` ones are in tools/art/tokens.ts.

/** What is known of a Hero wherever one is shown. */
export interface Someone { id: string; name?: string; cls?: string; anc?: string; portrait?: string }
/** `suits`: classes that the picture was drawn for, or nothing where it could be anybody. `who`: the picture of the same person, who is shown from nearer by. */
interface Face { pic: string; suits: string; who?: string }
const f = (pic: string, suits = '', who?: string): Face => ({ pic, suits, ...(who ? { who } : {}) });
/** Two rows for a ready-made Hero of the book: their head, and then the same person from the belt up. */
const both = (hero: string, name: string, suits: string): Face[] => [f(`hero.basic.${hero}`, suits), f(name, suits, `hero.basic.${hero}`)];

const FACES: Record<string, readonly Face[]> = {
  human: [
    ...['assassin', 'berserker', 'cleric', 'druid', 'fighter', 'paladin', 'psion', 'ranger', 'rogue', 'sorcerer', 'trickster', 'wizard'].map((c) => f(`cls.${c}`, c)),
    f('anc.human', 'fighter ranger rogue'), f('hero.basic.blackknife', 'rogue'), f('hero.basic.thornmere', 'ranger'), f('hero.basic.dawnwarden', 'paladin'), f('hero.basic.mossgrave', 'druid'), f('hero.basic.thoughtwake', 'psion'), f('hero.basic.silkshade', 'assassin'),
    f('face.human.veteran', 'fighter paladin'), f('face.human.survivor', 'fighter berserker'), f('face.human.pilgrim', 'cleric paladin'), f('face.human.book-carrier', 'cleric wizard'), f('face.human.lantern-bearer', 'cleric wizard'),
    f('face.human.sage', 'wizard'), f('face.human.magus', 'wizard'), f('face.human.blood-caster', 'sorcerer'), f('face.human.storm-caller', 'sorcerer'), f('face.human.whirlwind', 'sorcerer'),
    f('face.human.mover', 'cleric psion'), f('face.human.brooder', 'assassin psion'), f('face.human.door-opener', 'psion rogue trickster'), f('face.human.root-reader', 'berserker druid'), f('face.human.grove-keeper', 'druid'), f('face.human.vine-caster', 'druid'),
    f('face.human.hunter', 'ranger'), f('face.human.trapper', 'berserker ranger'), f('face.human.lookout', 'assassin ranger'), f('face.human.climber', 'ranger rogue trickster'), f('face.human.watcher', 'assassin rogue trickster'),
  ],
  dwarf: [
    f('anc.dwarf', 'fighter paladin'), f('face.dwarf.hall-warden', 'fighter paladin', 'anc.dwarf'), ...both('ironscar', 'face.dwarf.wall', 'fighter'), ...both('hearthbell', 'face.dwarf.hearth-keeper', 'cleric paladin'), ...both('cairnwrath', 'face.dwarf.grudge-keeper', 'berserker'),
    f('face.dwarf.miner'), f('face.dwarf.delver'), f('face.dwarf.shield-bearer', 'fighter paladin berserker'),
  ],
  elf: [
    f('anc.elf'), f('face.elf.bow-bearer', 'ranger assassin rogue', 'anc.elf'), ...both('galefletch', 'face.elf.wind-archer', 'ranger assassin rogue'), ...both('starcinder', 'face.elf.star-reader', 'wizard cleric psion sorcerer druid'),
    f('face.elf.tall'), f('face.elf.pale'), f('cls.trickster', 'trickster rogue'),
  ],
  gnome: [f('anc.gnome'), f('face.gnome.tinker', '', 'anc.gnome'), ...both('graveglass', 'face.gnome.lens-grinder', 'wizard psion sorcerer cleric druid'), ...both('gildmirror', 'face.gnome.mountebank', 'trickster rogue assassin'), f('face.gnome.tunneller')],
  halfling: [f('anc.halfling'), f('face.halfling.slinger', '', 'anc.halfling'), ...both('crowwick', 'face.halfling.joker', 'trickster rogue assassin'), ...both('furrowroot', 'face.halfling.gardener', 'druid cleric'), f('face.halfling.bow-seeker')],
  orc: [f('anc.orc'), f('face.orc.sworn-blade', 'fighter paladin', 'anc.orc'), ...both('gallowtusk', 'face.orc.old-tusk', 'fighter paladin cleric'), ...both('redhand', 'face.orc.red-hand', 'berserker'), f('face.orc.axe-bearer', 'berserker fighter')],
  goblin: [f('anc.goblin'), f('face.goblin.quick-hand', '', 'anc.goblin'), ...both('sootfinger', 'face.goblin.cutpurse', 'rogue assassin trickster')],
  ratkin: [f('anc.ratkin'), f('face.ratkin.packrat', '', 'anc.ratkin'), ...both('gnawthought', 'face.ratkin.whisperer', 'psion sorcerer wizard')],
  'deep-elf': [f('anc.deep-elf'), f('face.deep-elf.outcast', '', 'anc.deep-elf'), ...both('nightloom', 'face.deep-elf.night-blade', 'assassin rogue trickster')],
  demonborn: [f('anc.demonborn'), f('face.demonborn.wayfarer', '', 'anc.demonborn'), ...both('ashborn', 'face.demonborn.ash-walker', 'sorcerer wizard psion'), ...both('embervow', 'face.demonborn.penitent', 'cleric paladin fighter')],
  drakeblood: [f('anc.drakeblood'), f('face.drakeblood.spear-bearer', '', 'anc.drakeblood'), ...both('oathscale', 'face.drakeblood.oath-bearer', 'paladin fighter'), ...both('stormcrook', 'face.drakeblood.staff-bearer', 'sorcerer wizard druid')],
};
const last = (id: string): string => id.slice(id.lastIndexOf('.') + 1);
/** The ancestries that have faces: each of the book. */
export const KINS = Object.keys(FACES);
/** The faces of an ancestry, for a player who chooses one. */
export const facesOf = (anc: string | undefined): string[] => (FACES[last(anc ?? '')] ?? []).map((x) => x.pic);
/** Every face there is. */
export const everyFace = (): string[] => [...new Set(Object.values(FACES).flatMap((l) => l.map((x) => x.pic)))];

/** Ids such as `own.2` and `h3` come again in every battle and every campaign, so there the name counts too. */
const OFTEN = /^(own\.|rival\.|h)\d+$/;
const whoIs = (h: Someone): string => (OFTEN.test(h.id) ? `${h.id} ${h.name ?? ''}` : h.id);
/** A number from a name, the same on every device. */
function mix(s: string): number { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193) >>> 0; h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d) >>> 0; return (h ^ (h >>> 13)) >>> 0; }
const PRINTED = /^hero\.(basic|learn)\./;
/** What a Hero is shown as whatever the others look like, or nothing. */
const fixed = (h: Someone): string | undefined => h.portrait || (PRINTED.test(h.id) ? h.id : undefined);

/** The face of one Hero. `taken`: what others at the table are shown as. */
export function faceFor(h: Someone, taken: ReadonlySet<string> = new Set()): string | undefined {
  const own = fixed(h), cls = last(h.cls ?? ''), l = FACES[last(h.anc ?? '')] ?? (h.cls ? [f(h.cls, cls)] : []);
  if (own || !l.length) return own;
  // First somebody who is not at the table yet, then somebody drawn for this class, then somebody who could be anyone.
  const near = new Set([...taken].map((p) => l.find((x) => x.pic === p)?.who ?? p)), rank = (x: Face): number => (taken.has(x.pic) ? 8 : 0) + (near.has(x.who ?? x.pic) ? 4 : 0) + (x.suits.split(' ').includes(cls) ? 0 : x.suits ? 2 : 1), best = Math.min(...l.map(rank)), of = l.filter((x) => rank(x) === best);
  return of[mix(whoIs(h)) % of.length].pic;
}
/** Do they bring their own picture? */
export const hasFace = (h: Someone): boolean => !!fixed(h);
/** The faces of everybody at one table, in the order of the list. Those who were chosen or printed come first, and the others keep clear of them. */
export function seats(l: readonly Someone[]): Map<string, string> {
  const out = new Map<string, string>(), taken = new Set<string>();
  for (const own of [true, false]) for (const h of l) if (!!fixed(h) === own && !out.has(h.id)) { const p = faceFor(h, taken); if (p) { out.set(h.id, p); taken.add(p); } }
  return out;
}
