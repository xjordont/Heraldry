// Who stands for a Hero on the map and in every list. A player may choose a picture. Printed Heroes have their own. Everybody else gets the
// face of their own ancestry and class, always the same for the same Hero, and no two alike at one table.
// The entries are those of data/art/index.json: `face.` ones are in tools/art/tokens.ts.

/** What is known of a Hero wherever one is shown. */
export interface Someone { id: string; name?: string; cls?: string; anc?: string; portrait?: string }
/** `suits`: classes that the picture was drawn for, or nothing where it could be anybody. */
interface Face { pic: string; suits: string }
const f = (pic: string, suits = ''): Face => ({ pic, suits });
const CLASSES = ['assassin', 'berserker', 'cleric', 'druid', 'fighter', 'paladin', 'psion', 'ranger', 'rogue', 'sorcerer', 'trickster', 'wizard'];
/** The faces of a people: one for each class, the figure of its page in the book, and those of its ready-made Heroes. */
const kin = (id: string, ...more: Face[]): Face[] => [...CLASSES.map((c) => f(`face.${id}.${c}`, c)), f(`anc.${id}`), ...more];

const FACES: Record<string, readonly Face[]> = {
  human: kin('human', ...CLASSES.map((c) => f(`cls.${c}`, c)), f('hero.basic.blackknife', 'rogue'), f('hero.basic.thornmere', 'ranger'), f('hero.basic.dawnwarden', 'paladin'), f('hero.basic.mossgrave', 'druid'), f('hero.basic.thoughtwake', 'psion'), f('hero.basic.silkshade', 'assassin')),
  dwarf: kin('dwarf', f('hero.basic.ironscar', 'fighter'), f('hero.basic.hearthbell', 'cleric paladin'), f('hero.basic.cairnwrath', 'berserker')),
  elf: kin('elf', f('hero.basic.galefletch', 'ranger assassin rogue'), f('hero.basic.starcinder', 'wizard cleric psion sorcerer druid')),
  gnome: kin('gnome', f('hero.basic.graveglass', 'wizard psion sorcerer cleric druid'), f('hero.basic.gildmirror', 'trickster rogue assassin')),
  halfling: kin('halfling', f('hero.basic.crowwick', 'trickster rogue assassin'), f('hero.basic.furrowroot', 'druid cleric')),
  orc: kin('orc', f('hero.basic.gallowtusk', 'fighter paladin cleric'), f('hero.basic.redhand', 'berserker')),
  goblin: kin('goblin', f('hero.basic.sootfinger', 'rogue assassin trickster')),
  ratkin: kin('ratkin', f('hero.basic.gnawthought', 'psion sorcerer wizard')),
  'deep-elf': kin('deep-elf', f('hero.basic.nightloom', 'assassin rogue trickster')),
  demonborn: kin('demonborn', f('hero.basic.ashborn', 'sorcerer wizard psion'), f('hero.basic.embervow', 'cleric paladin fighter')),
  drakeblood: kin('drakeblood', f('hero.basic.oathscale', 'paladin fighter'), f('hero.basic.stormcrook', 'sorcerer wizard druid')),
};
const last = (id: string): string => id.slice(id.lastIndexOf('.') + 1);
/** The ancestries that have faces: each of the book. */
export const KINS = Object.keys(FACES);
/** The faces of an ancestry, for a player who chooses one. */
export const facesOf = (anc: string | undefined): string[] => (FACES[last(anc ?? '')] ?? []).map((x) => x.pic);
/** Every face there is. */
export const everyFace = (): string[] => [...KNOWN];

/** Ids such as `own.2` and `h3` come again in every battle and every campaign, so there the name counts too. */
const OFTEN = /^(own\.|rival\.|h)\d+$/;
const whoIs = (h: Someone): string => (OFTEN.test(h.id) ? `${h.id} ${h.name ?? ''}` : h.id);
/** A number from a name, the same on every device. */
function mix(s: string): number { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193) >>> 0; h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d) >>> 0; return (h ^ (h >>> 13)) >>> 0; }
const PRINTED = /^hero\.(basic|learn)\./;
const KNOWN = new Set(Object.values(FACES).flatMap((l) => l.map((x) => x.pic)));
/** What a Hero is shown as whatever the others look like, or nothing. Version 1.3.0 had other faces: whoever was given one of those gets a new one. */
const fixed = (h: Someone): string | undefined => (h.portrait && (!h.portrait.startsWith('face.') || KNOWN.has(h.portrait)) ? h.portrait : PRINTED.test(h.id) ? h.id : undefined);

/** The face of one Hero. `taken`: what others at the table are shown as. */
export function faceFor(h: Someone, taken: ReadonlySet<string> = new Set()): string | undefined {
  const own = fixed(h), cls = last(h.cls ?? ''), l = FACES[last(h.anc ?? '')] ?? (h.cls ? [f(h.cls, cls)] : []);
  if (own || !l.length) return own;
  // First somebody who is not at the table yet, then somebody drawn for this class, then somebody who could be anyone, and a ready-made Hero of the book last: that face is theirs.
  const rank = (x: Face): number => (taken.has(x.pic) ? 8 : 0) + (PRINTED.test(x.pic) ? 3 : x.suits.split(' ').includes(cls) ? 0 : x.suits ? 2 : 1), best = Math.min(...l.map(rank)), of = l.filter((x) => rank(x) === best);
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
