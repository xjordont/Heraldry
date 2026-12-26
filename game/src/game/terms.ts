// The terms of a battle as one party needs them: every sum worked out, every count scaled, and 'Party A' replaced by whoever it is. The words stay those of
// the book. It decides nothing: the counts are printed ones, and the scenarios themselves are tested against them (tests/unit/terms.test.ts).
import { SCN } from '../scenarios/index.ts';

/** Whose eyes read the terms. Without `roles`, nobody knows yet who has which. */
export interface Here { mode: 'pve' | 'pvpve'; size: number; /** Scenario APL. */ apl: number; names?: readonly (string | undefined)[]; roles?: readonly string[] }
/** Average Party Level of the scenario (10.6.1): of each party, rounded down, and then of both. */
export const scenarioApl = (parties: readonly (readonly { lvl: number }[])[]): number => {
  const mean = (l: number[]): number => Math.floor(l.reduce((a, b) => a + b, 0) / Math.max(1, l.length)), l = parties.filter((p) => p.length).map((p) => mean(p.map((h) => h.lvl)));
  return Math.max(1, l.length ? mean(l) : 1);
};

/** Markers whose number follows the party (10.6.9): how many the book prints, and what one of them is called. `fixed`: always this many. */
export const COUNTED: Record<string, { n: number; one: string; all: string; fixed?: true }> = {
  'scn.greenmark-2': { n: 3, one: 'Standing Stone', all: 'Standing Stones' },
  'scn.greenmark-3': { n: 3, one: 'Stolen Wagon', all: 'Stolen Wagons' },
  'scn.greenmark-4': { n: 3, one: 'Spider Silk Bundle', all: 'Spider Silk Bundles' },
  'scn.greenmark-5': { n: 4, one: 'Clue', all: 'Clues' },
  'scn.ashlands-6': { n: 3, one: 'Binding Point', all: 'Binding Points' },
  'scn.undermarches-1': { n: 5, one: 'Crystal Cluster', all: 'Crystal Clusters' },
  'scn.undermarches-3': { n: 3, one: 'Gemstone Cluster', all: 'Gemstone Clusters' },
  'scn.undermarches-5': { n: 3, one: 'Font of Light', all: 'Fonts of Light' },
  'scn.undermarches-6': { n: 3, one: 'Shadow Orb', all: 'Shadow Orbs' },
  'scn.pale-city-1': { n: 5, one: 'Arcane Treasure Chest', all: 'Arcane Treasure Chests' },
  'scn.pale-city-2': { n: 3, one: 'Alchemical Reagent Chest', all: 'Alchemical Reagent Chests' },
  'scn.pale-city-3': { n: 3, one: 'Ancient Heirloom', all: 'Ancient Heirlooms' },
  'scn.pale-city-4': { n: 3, one: 'Clockwork Core', all: 'Clockwork Cores', fixed: true },
  'scn.sun-drowned-3': { n: 3, one: 'Royal Sarcophagus', all: 'Royal Sarcophagi' },
  'scn.sun-drowned-6': { n: 3, one: 'Glyphic Stone', all: 'Glyphic Stones' },
  'scn.mire-2': { n: 3, one: 'Offering Pile', all: 'Offering Piles' },
  'scn.mire-3': { n: 3, one: 'Glimmering Geode', all: 'Glimmering Geodes' },
  'scn.mire-5': { n: 3, one: 'Cursed Effigy', all: 'Cursed Effigies' },
  'scn.mire-6': { n: 3, one: 'Hoard Chest', all: 'Hoard Chests' },
};
/** 14991: printed number × Party Size / 4, rounded up. Against rivals it is the printed number (14999). */
export const placed = (scenario: string, at: Here): number => { const x = COUNTED[scenario]; return !x ? 0 : x.fixed || at.mode === 'pvpve' ? x.n : Math.max(1, Math.ceil((x.n * at.size) / 4)); };

/** Which party has each role, or null while nobody knows. A scenario without roles: undefined. */
export function rolesIn(scenario: string, at?: Here): { how: 'd2' | 'secret'; names: readonly string[]; mine?: string; theirs?: string } | undefined {
  const r = SCN.scenarios.get(scenario)?.roles;
  if (!r || at?.mode === 'pve') return undefined;
  const [mine, theirs] = at?.roles ?? [];
  return { how: r.how as 'd2' | 'secret', names: r.names, ...(mine && theirs ? { mine, theirs } : {}) };
}
const N = '[A-Z][\\w\']*(?: (?:of )?[A-Z][\\w\']*)*';
/** One text of the scenario, for this party. Without `at` it stays as it is printed. */
export function plainly(text: string, scenario: string, at?: Here): string {
  if (!at) return text;
  const x = COUNTED[scenario], n = placed(scenario, at), coin = 2 + 4 * at.apl, solo = at.mode === 'pve', share = (need: number, all: string): string => (n === 1 ? `the ${x.one}` : need === n ? (n === 2 ? `both ${all}` : `all ${n} ${all}`) : `at least ${need} of the ${n} ${all}`);
  let t = text
    .replace(/(\d+) × \(2 \+ \(4 × APL\)\)/g, (_, k: string) => String(Number(k) * coin))
    .replace(/ as defined in \*\*10\.6\.10\*\*/g, '').replace(/,? using \*\*10\.6\.9\*\*/g, '')
    .replace(/at least half the party/g, at.size === 1 ? 'your Hero' : `at least ${Math.ceil(at.size / 2)} of your ${at.size} Heroes`);
  if (x) t = t.replace(/, rounded up, (?=have|adds)/g, ' ')
    .replace(new RegExp(`a majority of the (?:placed )?(${N})(?: (?:placed|available) after scaling)?`, 'g'), (_, all: string) => share(Math.floor(n / 2) + 1, all))
    .replace(new RegExp(`at least half of the (?:placed )?(${N})(?: (?:placed|available) after scaling)?(?:, rounded up)?`, 'g'), (_, all: string) => share(Math.ceil(n / 2), all))
    .replace(new RegExp(`([Ee])very (${N}) placed after scaling`, 'g'), (_, e: string, one: string) => (n === 1 ? `${e === 'E' ? 'T' : 't'}he ${one}` : `${e}very one of the ${n} ${x.all}`))
    .replace(new RegExp(`all (${N}) placed after scaling`, 'g'), (_, all: string) => (n === 1 ? `the ${x.one}` : `all ${n} ${all}`));
  // Every sentence that speaks to the other way of playing goes, and so does what it left behind. The full stops inside a number such as 10.5.10 end nothing.
  t = t.replace(solo ? /(?<=^|[.!?] |- |\n)In competitive (?:PvPvE )?play, (?:[^.]|\.(?=\d))*\.\s*/g : /(?<=^|[.!?] |- |\n)In solo (?:or|and) cooperative play, (?:[^.]|\.(?=\d))*\.\s*/g, '').replace(/^(?:- )+(?=- |$)/gm, '');
  // The words that only say which way of playing this is go too.
  t = t.replace(/(?:^|\n)- *(?=\n|$)/g, '').replace(solo ? /(?<=^|[.!?] |- |\n)In (?:solo (?:or|and) cooperative play|all modes), (\w)/g : /(?<=^|[.!?] |- |\n)In (?:competitive(?: PvPvE)? play|all modes), (\w)/g, (_, x: string) => x.toUpperCase());
  if (solo) t = t.replace(/^Use (?:the )?\*\*[^*]+\*\* objective\. /, '').replace(/ ?The \*\*[^*]+\*\* objective is not used\./g, '').replace(/ ?\*\*[^*]+\*\* objective is not used\./g, '');
  const r = rolesIn(scenario, at);
  if (r) {
    const a = r.mine ? r.mine === r.names[0] : null, party = (l: string): string => (a === null ? `the ${r.names[l === 'A' ? 0 : 1]} party` : (l === 'A') === a ? 'your party' : 'the other party');
    t = t.replace(/ \(Party [AB]\)/g, '').replace(/\ba Party ([AB]) Hero\b/g, (_, l: string) => `a Hero of ${party(l)}`).replace(/(^|[.!?:] |\n|- )?(\*\*)?Party ([AB])\b/g, (_, before: string | undefined, bold: string | undefined, l: string) => { const p = party(l); return `${before ?? ''}${bold ?? ''}${before !== undefined ? p.charAt(0).toUpperCase() + p.slice(1) : p}`; });
  }
  return t.trim();
}
/** What each role has to do: '- **Jailers (Party A):** Reinforce ...', one line for each. */
export function duties(text: string, scenario: string, at: Here): { role: string; text: string; whose?: 'mine' | 'theirs' | 'both' }[] {
  const r = rolesIn(scenario, at);
  if (!r) return [];
  return r.names.flatMap((role) => {
    const l = text.split('\n').map((y) => /^- \*\*(?:The )?([^*]+?)(?: \(Party [AB]\))?:\*\* (.*)$/.exec(y.trim())).find((y) => y && y[1].replace(/^The /, '') === role.replace(/^The /, ''));
    return l ? [{ role, text: plainly(l[2], scenario, at), ...(r.mine ? { whose: r.mine === r.theirs ? 'both' as const : role === r.mine ? 'mine' as const : 'theirs' as const } : {}) }] : [];
  }).filter((x) => !(r.mine && r.mine === r.theirs && x.role !== r.mine));
}
/** Which role a count on the panel belongs to, where the count itself does not say whose it is. */
export const ROLE_OF: Record<string, string> = {
  'Binding Points Sealed': 'Sealers', 'Binding Points Broken': 'Openers', 'The Vault Record is extracted': 'Openers', 'Fonts of Light consecrated': "Light's Wardens", 'Ritual Steps': 'Usurpers', 'Shadow Orbs destroyed': 'Disruptors', 'The Shadow Caller is defeated': 'Disruptors',
  'Glyphic Stones shattered': 'Liberators', 'Glyphic Stones Reinforced': 'Jailers', "Cinder Lord's Boon": 'Liberators', 'The Mire Titan is defeated': 'The Hunt', 'The Heartwood is destroyed': 'Cleansers', 'Cursed Effigies destroyed': 'Cursebreakers', "Salttide's Pact is in force": 'Power Usurpers',
};
