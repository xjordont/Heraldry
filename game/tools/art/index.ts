// Writes data/art/index.json, which says what every packed picture shows, how large it is, and which game entries it belongs
// to. tools/art/pack.ts runs it. Names come from the manuscript (data/generated/codex.json). What a picture shows comes from the art
// queue (production/art/SPOT_CATALOG.json).
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { slug, titleSlug } from '../../extract/lib/slug.ts';
import { GAME, REPO, inkIds } from './lib.ts';

/** Id prefixes of the extracted data (data/generated). It has no entries for Climates and Bastions, so `cli` and `bas` are this index's own. */
const PREFIX = {
  monster: 'mon', class: 'cls', ancestry: 'anc', scenario: 'scn', hero: 'hero.basic', background: 'bg', climate: 'cli', bastion: 'bas', stronghold: 'comp',
} as const;

const KIND: Record<string, string> = {
  monster: 'monster', boss: 'monster', class: 'class', ancestry: 'ancestry', scenario: 'scenario', hero: 'hero', background: 'background', climate: 'climate',
  bastion: 'bastion', campaign: 'stronghold', tradition: 'tradition', world: 'world', item: 'item', chapter: 'chapter', cover: 'cover',
};
/**
 * Pictures lent to a creature or person who has none of their own. `same`: the book's words make it the very one drawn.
 * Otherwise it is a picture of their kind, or the nearest likeness.
 */
const LOANS: [entry: string, art: string, same: boolean][] = [
  ['mon.basic.goblin', 'ART-MON-GOBLIN', true],
  ['mon.basic.skeleton-warrior', 'ART-MON-SKELETON-WARRIOR', true],
  ['mon.basic.bandit', 'ART-MON-BANDIT', true],
  ['mon.basic.ogre', 'ART-MON-OGRE', true],
  ['mon.learn.dire-wolf', 'ART-MON-DIRE-WOLF', true],
  ['mon.summon.infernal-imp', 'ART-END-ACTION-POINTS-AND-SUMMONS', true],
  ['mon.summon.cinder-imp', 'ART-MON-IMP', false],
  ['mon.summon.dire-wolf', 'ART-MON-DIRE-WOLF', true],
  ['mon.summon.bear-guardian', 'ART-MON-DIRE-BEAR', false],
  ['mon.restless-spirit', 'ART-MON-ICE-WRAITH', true],
  ['mon.frost-bailiff-magistrate', 'ART-MON-THE-FROST-BAILIFF-MAGISTRATE', true],
  ['mon.mire-titan-mire-3', 'ART-MON-MIRE-TITAN', true],
  ['mon.tomb-herald', 'ART-MON-MUMMY', false],
  ['mon.lizardfolk-scale-shaman', 'ART-MON-LIZARDFOLK-SHAMAN', false],
  ['mon.outpost-commander-deep-elf', 'ART-MON-DEEP-ELF-WARRIOR', false],
  ['mon.antlered-warden', 'ART-MON-THE-ANTLERED-WARDEN-OF-THE-TITHE', false],
  ['mon.broodmother-spider', 'ART-MON-THE-BROODMOTHER-PRIME', false],
  ['mon.majestic-stag', 'ART-END-HERO-CLASSES', false],
  ['pet.dire-wolf', 'ART-MON-DIRE-WOLF', true],
  ['pet.bear', 'ART-MON-DIRE-BEAR', false],
  ['hire.porter', 'ART-END-HIRELINGS', true],
  ['hire.scout', 'ART-END-ADVENTURE-PREPARATION-SEQUENCE', true],
  ['hire.guard', 'ART-END-CORE-TERMS', true],
  ['tal.druid.wild-shape.stag', 'ART-END-HERO-CLASSES', true],
  ['tal.druid.wild-shape.wolf', 'ART-MON-DIRE-WOLF', false],
  ['tal.druid.wild-shape.bear', 'ART-MON-DIRE-BEAR', false],
  // The owner, 2026-12-26: no combatant may stand on the table without a picture. These have none of their own, and are lent the nearest likeness in the book.
  ['mon.lost-child', 'ART-HER-CROWWICK', false],
  ['mon.wounded-poacher', 'ART-HER-THORNMERE', false],
  ['mon.thornling-sprout-sec-greenmark-17', 'ART-MON-BRIARLING', false],
  ['mon.thornling-sprout-mire-4', 'ART-MON-BRIARLING', false],
  ['mon.great-forest-boar', 'ART-MON-GOREBEAK-BEAR', false],
  ['mon.toll-captain', 'ART-MON-BANDIT-CAPTAIN', false],
  ['mon.captured-emissary', 'ART-HER-GILDMIRROR', false],
  ['mon.forest-road-reeve', 'ART-MON-BANDIT-CAPTAIN', false],
  ['mon.old-growth-treant', 'ART-MON-SHAMBLING-MOUND', false],
  ['mon.observatory-sentinel', 'ART-MON-STONE-SENTINEL', false],
  ['mon.guardian-construct', 'ART-MON-IRON-GOLEM', false],
  ['mon.libram-warden', 'ART-MON-SPECTRE', false],
  ['mon.broken-saint-revenant', 'ART-MON-FALLEN-PALADIN', false],
  ['mon.vault-presence', 'ART-MON-GLOOMSPORE-JELLY', false],
  ['mon.alpha-crystal-lurker', 'ART-MON-GLOOM-HULK', false],
  ['mon.chasm-stalker', 'ART-MON-CRYPTSTRANGLER', false],
  ['mon.rock-elemental-guardian', 'ART-MON-STONE-SENTINEL', false],
  ['mon.outpost-commander-dwarf-commander', 'ART-ANC-DWARF', false],
  ['mon.elite-guard', 'ART-MON-WHITE-COURT-GUARD', false],
  ['mon.guardian-shade', 'ART-MON-SPECTRE', false],
  ['mon.shadow-caller', 'ART-MON-TOMB-NECROMANCER', false],
  ['mon.shadow-wisp', 'ART-MON-WILL-O-WISP', false],
  ['mon.bound-shadow-spirit', 'ART-MON-SPECTRE', false],
  ['mon.alchemical-golem', 'ART-MON-BRASS-GOLEM', false],
  ['mon.pale-court-magistrate', 'ART-MON-THE-FROST-BAILIFF-MAGISTRATE', false],
  ['mon.clockwork-guardian', 'ART-MON-IRON-GOLEM', false],
  ['mon.ice-wyrm', 'ART-MON-FROST-WYVERN', false],
  ['mon.ice-mephit', 'ART-MON-IMP', false],
  ['mon.raider-chieftain', 'ART-MON-GNOLL', false],
  ['mon.flame-guardian', 'ART-MON-FIRE-ELEMENTAL', false],
  ['mon.great-sandwyrm', 'ART-MON-BURROWMAW', false],
  ['mon.cursed-colossus', 'ART-MON-THE-LAST-COLOSSUS', false],
  ['mon.bound-cinder-lord', 'ART-MON-FIRE-ELEMENTAL', false],
  ['mon.flame-mephit', 'ART-MON-IMP', false],
  ['mon.salttides-shade', 'ART-MON-BANSHEE', false],
  ['mon.giant-leech-swarm', 'ART-MON-GIANT-CENTIPEDE', false],
  ['mon.blighted-treant-guardian', 'ART-MON-SHAMBLING-MOUND', false],
  ['mon.edrava-salttide', 'ART-MON-SWAMP-HAG', false],
  ['mon.great-swamp-serpent', 'ART-MON-MIASMA-SERPENT', false],
  ['mon.summon.rift-hound', 'ART-MON-BLACKFIRE-HOUND', false],
  ['mon.summon.void-djinn', 'ART-MON-WIND-ELEMENTAL', false],
  ['mon.summon.sprite', 'ART-MON-DRYAD-GROVEWARDEN', false],
  ['mon.summon.burrow-badger', 'ART-MON-GOREBEAK-BEAR', false],
  ['mon.summon.great-hawk', 'ART-MON-HARPY', false],
  ['mon.summon.thornwight', 'ART-MON-BRIARLING', false],
  ['mon.summon.treant', 'ART-MON-SHAMBLING-MOUND', false],
  ['mon.summon.carrion-hound', 'ART-MON-BLACKFIRE-HOUND', false],
  ['pet.pack-mule', 'ART-END-HERO-CLASSES', false],
  ['pet.war-hound', 'ART-MON-TUNDRA-WOLF', false],
  ['pet.hawk', 'ART-MON-HARPY', false],
  ['pet.wild-boar', 'ART-MON-GOREBEAK-BEAR', false],
  ['pet.venomous-snake', 'ART-MON-GIANT-CONSTRICTOR', false],
  ['pet.wolverine', 'ART-MON-DIRE-BEAR', false],
  ['pet.lynx', 'ART-MON-MANTICORE', false],
  ['pet.leopard', 'ART-MON-MANTICORE', false],
  ['pet.lion', 'ART-MON-MANTICORE', false],
  ['hire.torchbearer', 'ART-HER-FURROWROOT', false],
  ['hire.squire', 'ART-HER-OATHSCALE', false],
  ['hire.sellsword', 'ART-CLA-FIGHTER', false],
  ['hire.apothecary', 'ART-HER-MOSSGRAVE', false],
  ['hire.archer', 'ART-HER-GALEFLETCH', false],
  ['hire.crossbowman', 'ART-HER-BLACKKNIFE', false],
  ['hire.longbowman', 'ART-CLA-RANGER', false],
  ['hire.alchemist', 'ART-HER-GNAWTHOUGHT', false],
  ['hire.apprentice', 'ART-HER-GRAVEGLASS', false],
  ['hire.acolyte', 'ART-HER-HEARTHBELL', false],
  ['hire.mauler', 'ART-HER-REDHAND', false],
  ['hire.priest', 'ART-CLA-CLERIC', false],
  ['tal.druid.wild-shape.boar', 'ART-MON-GOREBEAK-BEAR', false],
  ['tal.druid.wild-shape.great-eagle', 'ART-MON-HARPY', false],
  ['tal.druid.wild-shape.lynx', 'ART-MON-MANTICORE', false],
  ['tal.druid.wild-shape.lion', 'ART-MON-MANTICORE', false],
  ['hero.learn.edric', 'ART-HER-IRONSCAR', false],
  ['hero.learn.mara', 'ART-HER-SILKSHADE', false],
  ['hero.learn.varek', 'ART-CLA-BERSERKER', false],
  ['hero.learn.senna', 'ART-CLA-ROGUE', false],
];
/** The queue wrote these lists without the Oxford comma. The comma goes before the words given. */
const OXFORD = [
  'and warlords raise', 'and swamps in the south-east', 'and death finished', 'and unburied dead', 'and bravest Bastion', 'and toll bridges', 'and corpse-haulers',
  'and set up their own', 'and silence', 'and tincture', 'and inherited expectation', 'and the dead.', 'and beast (', 'and drives warriors', 'and wheels away',
  "and a man's leering", 'and grain.', 'and stone opens', 'and sermons', 'and guardians preserved', 'and small minds', 'and the people too slow', 'and stubborn labour',
  'and broken bridges', 'and boiled leather', 'and old violence', 'and bitter herbs', 'and stone wall', 'and crowded with', 'and maps stained', 'and dead patrons',
  'and hidden doors', 'and Gnome, sharing', 'and a rubble field', 'and two javelins', 'and a bag of caltrops', 'and drags them toward', 'and healer',
  'and white pupilless eyes', 'and an instinct', 'and ogres alike',
];

interface CatalogEntry { id: string; family: string; title: string; src_lines: [number, number] | null; brief?: { identity: string } }
interface Heading { id: string; l: number; n: number; x: string }
const readJson = <T>(p: string): T => JSON.parse(readFileSync(p, 'utf8')) as T;
const catalog = readJson<{ entries: CatalogEntry[] }>(join(REPO, 'production/art/SPOT_CATALOG.json')).entries;
const plan = new Map(readJson<{ entries: { id: string; section: string; title: string }[] }>(join(REPO, 'production/art/END_ART_PLAN.json')).entries.map((e) => [e.id, e]));
const headings = readJson<({ t: string } & Heading)[]>(join(GAME, 'data/generated/codex.json')).filter((b) => b.t === 'h');
const bare = (x: string): string => x.replace(/\*\*/g, '').replace(/\s*\[[^\]]*\]$/, '');

/** Scenario headings in the book's order, with the entry id of each. */
const scenarios = new Map<string, string>();
{
  const climates = ['greenmark', 'ashlands', 'undermarches', 'pale-city', 'sun-drowned', 'mire'];
  let at = -1;
  for (const h of headings) {
    const c = /^Climate (\d): (.+) Scenarios$/.exec(bare(h.x)), s = /^Scenario (\d): /.exec(bare(h.x));
    if (c) { at = Number(c[1]) - 1; if (!slug(c[2]).endsWith(climates[at])) throw new Error(`line ${h.n}: Climate ${c[1]} is ${c[2]}`); }
    if (s) scenarios.set(h.id, `${PREFIX.scenario}.${climates[at]}-${s[1]}`);
  }
  if (scenarios.size !== 36 || new Set(scenarios.values()).size !== 36) throw new Error(`${scenarios.size} Core Scenarios, not 36`);
}

/** The heading a picture stands at: by title, and by the nearest line when titles repeat. */
function headingOf(title: string, line?: number): Heading {
  const want = slug(bare(title)), hits = headings.filter((h) => slug(bare(h.x)) === want);
  if (!hits.length) throw new Error(`no heading '${title}'`);
  if (hits.length === 1 || line === undefined) return hits[hits.length - 1];
  return hits.reduce((a, b) => (Math.abs(b.n - line) < Math.abs(a.n - line) ? b : a));
}
function oxford(text: string): string {
  let out = text;
  for (const o of OXFORD) out = out.replace(new RegExp(`([^,]) (?=${o.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`), '$1, ');
  return out;
}

interface Row { id: string; kind: string; name: string; alt: string; entries: string[] }
const rows: Row[] = [];
for (const e of catalog) {
  const tail = plan.get(e.id);
  const kind = tail ? 'tailpiece' : KIND[e.family];
  if (!kind) throw new Error(`${e.id}: family ${e.family}`);
  let name = bare(e.title), entries: string[], alt = e.brief?.identity ?? '';
  if (e.id === 'ART-BAS-GREYTHORN') alt = 'Greythorn, a timber-walled town among ancient oaks, seen from the forest road, with standing stones by the bridge to its gate.';
  if (kind === 'cover') { name = 'The Recommended First Party'; entries = ['cover.party']; }
  else if (kind === 'chapter') {
    const n = Number(/CH(\d\d)/.exec(e.id)![1]), h = headings.find((x) => x.l === 2 && x.x.startsWith(`${n}. `))!;
    name = h.x.replace(/^\d+\. /, '');
    entries = [`ch.${n}`, `#${h.id}`];
  } else if (tail) {
    const h = headings.find((x) => (tail.section === '10' ? x.x === 'Reading a Scenario Before Setup' : x.x.startsWith(`${tail.section} `)));
    if (!h) throw new Error(`${e.id}: no section ${tail.section}`);
    entries = [`end.${tail.section === '10' ? '10' : tail.section.replace(/\./g, '-')}`, `#${h.id}`];
    name = tail.title;
  } else {
    const h = headingOf(e.title, e.src_lines?.[0]);
    entries = [`#${h.id}`];
    const num = /^(\d+(?:\.\d+)+) (.*)$/.exec(name);
    if (num) { name = num[2]; entries.unshift(`sec.${num[1].replace(/\./g, '-')}`); }
    if (kind === 'tradition') {
      const t = /^Tier (\d) (Arcane|Divine|Druidic|Sorceries|Psychic)/.exec(name)!;
      entries.unshift(`pow.${t[2] === 'Sorceries' ? 'sorcery' : t[2].toLowerCase()}.tier-${t[1]}`);
      name = name.replace(/ \(d20\)$/, '');
    } else if (kind === 'scenario') {
      entries.unshift(scenarios.get(h.id) ?? `${PREFIX.scenario}.learn-1`);
      name = name.replace(/^(Scenario \d|A\.4 Quickstart Scenario|Quickstart Scenario): /, '');
    } else if (kind === 'climate') entries.unshift(`${PREFIX.climate}.${slug(name.replace(/^The /, ''))}`);
    else if (kind in PREFIX && !num) entries.unshift(`${PREFIX[kind as keyof typeof PREFIX]}.${titleSlug(name)}`);
  }
  if (!alt) throw new Error(`${e.id}: no subject`);
  rows.push({ id: e.id, kind, name, alt: oxford(alt), entries });
}
rows.sort((a, b) => (a.id < b.id ? -1 : 1));
const have = new Set(inkIds());
if (rows.length !== have.size || rows.some((r) => !have.has(r.id))) throw new Error('the art queue and assets/art/ink disagree');

const ARMS = ['World', 'Mechanics', 'Round', 'Actions', 'Combat', 'Party', 'Equipment', 'Powers', 'Monsters', 'Scenarios', 'Campaign', 'Learn', 'Basic', 'Reference', 'Index'];
const CHARGE = ['A raven on a crown broken in two', 'A die', 'An hourglass', 'Three arrows, points down', 'A bearded axe and a notched sword', 'A tattered banner', 'A great helm',
  'An open hand with an eye', "A horned wyvern's head", 'A ruined arch', 'A war pavilion', 'A key', 'A lantern', 'An open book', 'A quill and an ink pot'];
rows.push(
  { id: 'COVER-WORDMARK', kind: 'mark', name: 'Heraldry', alt: 'Heraldry', entries: ['cover.wordmark'] },
  { id: 'COVER-SCENE', kind: 'cover', name: 'The cover', alt: 'Heroes of two parties face each other and a horned, winged dead thing among ruined towers, in a frame of chain, thorn, and skulls.', entries: ['cover.scene'] },
  ...ARMS.map((name, i): Row => ({
    id: `MARK-ARMS-${String(i + 1).padStart(2, '0')}`, kind: 'mark', name, alt: `${CHARGE[i]}, on a shield.`,
    entries: [`arms.${name.toLowerCase()}`, ...(i < 11 ? [`arms.${i + 1}`] : [])],
  })),
  { id: 'MARK-LOGO', kind: 'mark', name: 'Castle logo', alt: 'A broken shield bearing a three-towered castle, cracked through its gate.', entries: ['mark.logo'] },
  { id: 'MARK-COIN', kind: 'mark', name: 'Coin', alt: 'Coins', entries: ['mark.coin'] },
  { id: 'MARK-PRESS', kind: 'mark', name: 'Escutcheon Press', alt: 'Escutcheon Press', entries: ['mark.press'] },
);

// Everything in the extracted data that a player sees as a piece or a page, and that no picture shows.
const claimed = new Set([...rows.flatMap((r) => r.entries), ...LOANS.map((l) => l[0])]);
const PEOPLE = ['monsters', 'scenario-monsters', 'summons', 'companions', 'hirelings', 'wild-shape', 'heroes', 'backgrounds', 'classes', 'ancestries', 'components', 'scenarios', 'quickplay', 'profiles'];
const known = new Map(PEOPLE.map((f) => [f, readJson<{ id: string }[]>(join(GAME, `data/generated/${f}.json`)).map((e) => e.id)]));
{
  const ids = new Set([...known.values()].flat());
  const strange = [...claimed].filter((id) => !id.startsWith('#') && !ids.has(id) && !/^(cli|bas|ch|sec|end|cover|arms|mark)\.|^pow\.[a-z]+\.tier-\d$/.test(id));
  if (strange.length) throw new Error(`the extracted data has no ${strange.join(', ')}`);
}
const missing = Object.fromEntries([...known].map(([f, ids]) => [f, ids.filter((id) => !claimed.has(id))]).filter(([, ids]) => ids.length));

/** Writes the index. `size` gives the packed width and height of each picture. */
export function writeIndex(size: Map<string, [w: number, h: number]>): void {
  const line = (x: unknown): string => JSON.stringify(x);
  const faces = [...size.keys()].filter((id) => id.startsWith('FACE-')).map((id): Row => {
    const of = rows.find((r) => r.id === `ART-${id.slice(5)}`)!;
    return { id, kind: 'portrait', name: of.name, alt: of.alt, entries: [] };
  });
  const pictures = [...rows, ...faces].map((r) => {
    const s = size.get(r.id);
    if (!s) throw new Error(`${r.id} is not packed`);
    return line({ id: r.id, w: s[0], h: s[1], kind: r.kind, name: r.name, alt: r.alt, entries: r.entries });
  });
  if (pictures.length !== size.size) throw new Error('a packed picture has no row in the index');
  const out = `{
"pictures": [
${pictures.join(',\n')}
],
"loans": [
${LOANS.map(([entry, art, same]) => line({ entry, art, same })).join(',\n')}
],
"unclaimed": ${line(rows.filter((r) => !r.entries.length).map((r) => r.id))},
"missing": ${line(missing)}
}
`;
  writeFileSync(join(GAME, 'data/art/index.json'), out);
}
