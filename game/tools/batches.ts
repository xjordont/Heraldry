// Who builds what: every ledger entry of a gate belongs to exactly one batch. `node tools/batches.ts` lists the batches, and
// `node tools/batches.ts <name>` prints the entries of one, with their lines and status. The names are those of the files in data/effects/ and data/ledger/status/.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { coverage, type Entry } from './coverage.ts';

type Test = (e: Entry) => boolean;
const root = join(import.meta.dirname, '..'), raw = <T>(f: string): T => JSON.parse(readFileSync(join(root, 'data/generated', f), 'utf8')) as T;
const id = (re: RegExp): Test => (e) => re.test(e.id), kind = (...k: string[]): Test => (e) => k.includes(e.kind), any = (...t: Test[]): Test => (e) => t.some((f) => f(e)), all = (...t: Test[]): Test => (e) => t.every((f) => f(e));
const between = (a: number, b: number): Test => (e) => e.lines[0] >= a && e.lines[0] <= b;
const list = (l: readonly string[]): Test => { const s = new Set(l); return (e) => s.has(e.id); };
const cls = (...c: string[]): Test => id(new RegExp(`^(cls|pkg|tal)\\.(${c.join('|')})(\\.|$)`));
const slice = (l: Entry[], n: number, of: number): Test => list(l.slice(Math.floor((n * l.length) / of), Math.floor(((n + 1) * l.length) / of)).map((e) => e.id));

export interface Batch { name: string; gate: 'G2' | 'G3' | 'G4' | 'G5' | 'G7'; what: string; test: Test; role?: 'effects' | 'monster' | 'tables' | 'hero' | 'scenario' | 'campaign' }
/** Builds the list from the ledger. An earlier batch keeps an entry that a later one would take as well. */
export function batches(entries: Entry[]): Batch[] {
  const g4 = entries.filter((e) => e.gate === 'G4'), powers = raw<{ id: string; tier: number; trad: string }[]>('powers.json'), items = g4.filter((e) => e.kind === 'item'), monsters = g4.filter((e) => e.kind === 'monster').sort((a, b) => a.lines[0] - b.lines[0]);
  const out: Batch[] = [];
  const add = (gate: Batch['gate'], name: string, what: string, test: Test, role: Batch['role'] = 'effects'): void => { out.push({ gate, name, what, test, role }); };
  for (let n = 1; n <= 6; n++) add('G2', `rules-${n}`, 'core rules, chapters 1 to 5', () => false);
  add('G3', 'learn', 'Appendix A: Learn to Play', all(kind('rule', 'scenario', 'scenario-rule', 'example', 'monster-profile'), id(/^(rule\.a|scn\.learn|example\.a|mon\.learn)/)), 'hero');
  add('G3', 'heroes', 'the 28 ready-made Heroes', kind('hero', 'profile-item'), 'hero');
  add('G3', 'basic', 'Appendix B: The Courier\'s Strongbox, Basic Mode, and its variants', all((e) => e.gate === 'G3', id(/^(rule\.b|scn\.basic|variant|mon\.basic)/)), 'hero');
  add('G4', 'ancestries', 'ancestries, traits, common traits, and trinkets (6.7 to 6.9)', any(kind('ancestry', 'ancestry-trait', 'trinket'), id(/^rule\.6-(7|8|9)(\.|$)/)));
  add('G4', 'backgrounds', 'backgrounds (6.10)', any(kind('background'), id(/^rule\.6-10$/)));
  add('G4', 'general', 'General Talents (6.12)', any(kind('general-talent'), id(/^rule\.6-12(\.|$)/)));
  add('G4', 'class-shared', 'what all classes share (6.13)', any(id(/^cls\.(martial|hybrid|caster)\./), id(/^rule\.6-13(?!\.wild)/)));
  for (const [n, a, b] of [['class-1', 'fighter', 'berserker'], ['class-2', 'rogue', 'assassin'], ['class-3', 'ranger', 'cleric'], ['class-4', 'paladin', 'wizard'], ['class-5', 'psion', 'trickster'], ['class-6', 'sorcerer', 'druid']]) add('G4', n, `${a} and ${b}, with packages and talents`, any(cls(a, b), ...(b === 'druid' ? [id(/^rule\.6-13\.wild/)] : [])));
  add('G4', 'summons', 'Summons (6, 8.2)', any(kind('summon'), id(/^rule\.8-2\.summon/)));
  add('G4', 'progression', 'creation, party structure, Level gains, training, Hirelings, and party building (6.1 to 6.6, 6.14 to 6.17)', id(/^rule\.6(-|$)/), 'tables');
  add('G4', 'weapons', 'weapons, weapon traits, and materials (7.7 to 7.9)', any(kind('weapon', 'trait'), id(/^rule\.7-(7|8|9)(\.|$)/)));
  add('G4', 'armour', 'armour, shields, and qualities (7.10 to 7.12)', any(kind('armour', 'shield', 'quality'), id(/^rule\.7-(10|12)(\.|$)|^rule\.7-11(\.(weapon|armour)-|$)/)));
  add('G4', 'gear', 'item rules and adventuring gear (7.1 to 7.5, 7.13, 7.14, 7.16, 7.17)', any(kind('gear'), id(/^rule\.7(-[1-5]|-13|-14|-16|-17)?(-1|-2|\.|$)/)));
  add('G4', 'tables', 'treasure, enhanced equipment, and random Monster tables (7.6, 7.11, 9.8)', any(kind('random-table'), id(/^rule\.(7-6|7-11|9-8)/)), 'tables');
  add('G4', 'casting', 'casting rules, scroll rules, and backlash (7.15, 8.1, 8.2)', any(kind('backlash'), id(/^rule\.(8|7-15)/)));
  add('G4', 'potion-1', 'potions of Tiers 1 and 2', id(/^pot\.t[12]\./)); add('G4', 'potion-2', 'potions of Tiers 3 and 4', id(/^pot\.t[34]\./)); add('G4', 'potion-3', 'potions of Tier 5', id(/^pot\.t5\./));
  add('G4', 'poison-1', 'poisons of Tier 1 (the model batch)', id(/^psn\.t1\./)); add('G4', 'poison-2', 'poisons of Tiers 2 and 3', id(/^psn\.t[23]\./)); add('G4', 'poison-3', 'poisons of Tiers 4 and 5', id(/^psn\.t[45]\./));
  add('G4', 'scroll-1', 'arcane scrolls, first half', slice(g4.filter((e) => e.id.startsWith('scr.arcane')), 0, 2)); add('G4', 'scroll-2', 'arcane scrolls, second half', id(/^scr\.arcane/)); add('G4', 'scroll-3', 'divine scrolls', id(/^scr\.divine/));
  for (let n = 0; n < 5; n++) add('G4', `items-${n + 1}`, 'permanent special items (7.17)', slice(items, n, 5));
  for (const trad of ['arcane', 'divine', 'sorcery', 'druidic', 'psychic']) for (const [n, lo, hi] of [[1, 0, 1], [2, 2, 2], [3, 3, 3]]) add('G4', `${trad}-${n}`, `${trad} Powers, Tier ${lo === hi ? lo : `${lo} and ${hi}`}`, list(powers.filter((p) => p.trad === trad && p.tier >= lo && p.tier <= hi).map((p) => p.id)));
  add('G4', 'monster-rules', 'Monster rules and the printed AI (9.1 to 9.7)', all(id(/^rule\.9-[1-7](\.|$)/), between(7556, 10200)), 'monster');
  add('G4', 'universal-1', 'universal Monster abilities, first half (9.6)', slice(g4.filter((e) => e.kind === 'universal-ability'), 0, 2), 'monster'); add('G4', 'universal-2', 'universal Monster abilities, second half', kind('universal-ability'), 'monster');
  for (let n = 0; n < 15; n++) { const l = monsters.slice(n * 9, n * 9 + 9).map((e) => e.id), own = new Set(l); add('G4', `monsters-${n + 1}`, `the bestiary from ${l[0]} to ${l.at(-1)}`, (e) => own.has(e.id) || (/^mon\.(?!summon|learn|basic)/.test(e.id) && own.has(e.id.split('.').slice(0, 2).join('.'))), 'monster'); }
  // Chapter 10. A scenario's own rules and Monsters belong to it by their lines.
  const g5 = entries.filter((e) => e.gate === 'G5'), scn = g5.filter((e) => e.kind === 'scenario').sort((a, b) => a.lines[0] - b.lines[0]), sec = g5.filter((e) => e.kind === 'secondary').sort((a, b) => a.lines[0] - b.lines[0]);
  add('G5', 'adventure-1', 'scenario rules, preparation, Secondary Objectives, and weather in general, and the Pressure Clocks (10 to 10.3, 10.5.4 to 10.5.8)', any(kind('clock'), id(/^rule\.10(-[123](-1)?)?(\.|$)/)), 'scenario');
  add('G5', 'adventure-2', 'the Core Scenario table, solo and cooperative play, and scaling (10.4 to 10.6)', id(/^rule\.10-[456](-|\.|$)/), 'scenario');
  const climates = ['greenmark', 'ashlands', 'undermarches', 'pale-city', 'sun-drowned', 'mire'];
  for (const c of climates) {
    const own = sec.filter((e) => e.id.startsWith(`sec.${c}.`)), from = own[0]?.lines[0] ?? 0, to = Math.max(...own.map((e) => e.lines[1]), 0);
    add('G5', `sec-${c}`, `the 20 Secondary Objectives of ${c}, with their Monsters`, any(id(new RegExp(`^sec\\.${c}\\.`)), all((e) => e.gate === 'G5', between(from, to))), 'scenario');
  }
  add('G5', 'weather-1', 'the weather of the Greenmark, the Ashlands, and the Undermarches', id(/^wea\.(greenmark|ashlands|undermarches)\./), 'scenario'); add('G5', 'weather-2', 'the weather of the Pale City, the Sun-Drowned, and the Mire', kind('weather'), 'scenario');
  const from = new Map(scn.map((e, i) => [e.id, [e.lines[0], (scn[i + 1]?.lines[0] ?? 14697) - 1] as const]));
  for (const c of climates) for (const [n, a, b] of [[1, 1, 2], [2, 3, 4], [3, 5, 6]]) { const x = from.get(`scn.${c}-${a}`), y = from.get(`scn.${c}-${b}`); if (x && y) add('G5', `scn-${c}-${n}`, `scenarios ${a} and ${b} of ${c}, with their rules and Monsters`, all((e) => e.gate === 'G5', any(between(...x), between(...y))), 'scenario'); }
  // Chapter 11.
  add('G7', 'camp-crew', 'Specialist Hirelings and Animal Companions (11.2.5, 11.2.6)', any(kind('hireling', 'companion'), id(/^rule\.11-2-[56](\.|$)/)));
  add('G7', 'camp-finale', 'the solo and cooperative campaign and the Triumph Finale (11.5)', any(kind('triumph-objective', 'triumph-boss'), id(/^rule\.11-5/)), 'campaign');
  add('G7', 'camp-town', 'the Town Phase, the Stronghold, and the Legendary Veterans (11.2.4, 11.3, 11.4)', any(kind('town', 'component', 'veteran'), id(/^rule\.11-(2-4|3|4)(\.|$)/)), 'campaign');
  add('G7', 'camp-journey-1', 'Journey Home, the Greenmark and the Ashlands', any(id(/^jny\.(greenmark|ashlands)\./)), 'campaign'); add('G7', 'camp-journey-2', 'Journey Home, the Undermarches and the Pale City', id(/^jny\.(undermarches|pale-city)\./), 'campaign'); add('G7', 'camp-journey-3', 'Journey Home, the Sun-Drowned and the Mire', kind('journey'), 'campaign');
  add('G7', 'camp-core', 'setup, the Three Fates, recruits, the Expedition, and the Aftermath (11.1 to 11.2.3)', (e) => e.gate === 'G7', 'campaign');
  return out;
}
/** Batch by entry id, and the entries that nobody has. */
export function assign(entries: Entry[], l = batches(entries)): { by: Map<string, string>; left: Entry[] } {
  const by = new Map<string, string>(), left: Entry[] = [];
  for (const e of entries) { if (e.gate !== 'G3' && e.gate !== 'G4' && e.gate !== 'G5' && e.gate !== 'G7') continue; const b = l.find((x) => x.test(e)); if (b) by.set(e.id, b.name); else left.push(e); }
  return { by, left };
}

if (import.meta.main) {
  const c = coverage(), l = batches(c.entries), { by, left } = assign(c.entries, l), [name] = process.argv.slice(2);
  if (name && !name.startsWith('--')) {
    const b = l.find((x) => x.name === name);
    if (!b) { console.error(`No batch "${name}". ${l.map((x) => x.name).join(' ')}`); process.exit(1); }
    console.log(`${b.name} (${b.gate}): ${b.what}`);
    for (const e of c.entries) if (by.get(e.id) === name) console.log(`${e.id}\t${e.lines[0]}${e.lines[1] > e.lines[0] ? `-${e.lines[1]}` : ''}\t${e.kind}\t${e.status}${e.batch && e.batch !== name ? ` in ${e.batch}` : ''}\t${e.name}`);
  } else {
    for (const b of l) { const m = c.entries.filter((e) => by.get(e.id) === b.name), n = (s: string): number => m.filter((e) => e.status === s).length; if (m.length) console.log(`${b.gate} ${b.name.padEnd(14)} ${String(m.length).padStart(4)}  ${String(n('implemented')).padStart(4)} built ${String(n('tested')).padStart(4)} tested ${String(n('audited')).padStart(4)} audited  ${b.what}`); }
    if (left.length) { console.log(`Nobody has ${left.length}: ${left.slice(0, 20).map((e) => e.id).join(' ')}`); process.exit(1); }
  }
}
