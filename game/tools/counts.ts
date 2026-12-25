// Compares data/generated/ with the counts of the brief's section 7. Exit 1 when one differs.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const root = join(import.meta.dirname, '..');
type Row = Record<string, any>;
const read = (f: string): any => JSON.parse(readFileSync(join(root, `data/generated/${f}.json`), 'utf8'));

export function counts(): { what: string; want: string; have: string }[] {
  const n = (f: string, ok: (x: Row) => boolean = () => true): number => (read(f) as Row[]).filter(ok).length;
  const mon = read('monsters') as Row[], pow = read('powers') as Row[], tal = read('talents') as Row[], rnd = read('random-monsters') as Row[], trait = read('traits') as Row[], qual = read('qualities') as Row[], wpn = read('weapons') as Row[], enh = read('enhanced') as Row[], scn = read('scenarios') as Row[], home = read('scenario-monsters') as Row[], bosses = read('triumph-bosses') as Row[];
  const by = (l: Row[], k: string): string => { const m = new Map<string, number>(); for (const x of l) m.set(String(x[k]), (m.get(String(x[k])) ?? 0) + 1); return [...m].sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([a, b]) => `${a} ${b}`).join(', '); };
  const flat = (l: Row[], k: string): number => l.reduce((a, x) => a + ((x[k] as unknown[]) ?? []).length, 0);
  const rows: [string, unknown, unknown][] = [
    ['ancestries, backgrounds, trinkets', '11, 20, 10', [n('ancestries'), n('backgrounds'), n('trinkets')].join(', ')],
    ['classes, packages, Class Talents, General Talents', '12, 36, 132, 40', [n('classes'), n('packages'), tal.filter((x) => x.cls).length, tal.filter((x) => !x.cls).length].join(', ')],
    ['weapon traits (mechanical, material)', '17, 7', [trait.filter((x) => !/^mat\./.test(x.id)).length, trait.filter((x) => /^mat\./.test(x.id)).length].join(', ')],
    ['qualities (weapon, armour)', '12, 12', [qual.filter((x) => /^qual\.w\./.test(x.id)).length, qual.filter((x) => /^qual\.a\./.test(x.id)).length].join(', ')],
    ['weapon rows', 43 + 14, wpn.filter((x) => x.table === 'melee' || x.table === 'ranged').length],
    ['Chest armour, shields', '16, 11', [n('armours'), n('shields')].join(', ')],
    ['potions, poisons, scrolls, gear', '100, 100, 120, 27', ['potions', 'poisons', 'scrolls', 'gear'].map((f) => n(f)).join(', ')],
    ['Permanent Special Items', 143, n('special-items')],
    ['quality-and-item pairs of the Enhanced tables', 228, new Set(enh.filter((r) => !r.item).map((r) => r.name)).size],
    ['Powers by tradition', 'arcane 66, divine 66, druidic 66, psychic 63, sorcery 63', by(pow, 'trad')],
    ['Wild Shape forms, summon profiles', '7', n('wild-shape')],
    ['backlash results', 30, n('backlash')],
    ['Monsters (Climate, Boss)', '120, 15', [mon.filter((m) => m.climate !== 'boss').length, mon.filter((m) => m.climate === 'boss').length].join(', ')],
    ['Monster attacks, ability bullets', '191, 562', [flat(mon, 'attacks'), flat(mon, 'abilities')].join(', ')],
    ['Multi-Attack lines, AI Steps', '48, 100', [mon.filter((m) => m.multiAttack).length, flat(mon, 'ai')].join(', ')],
    ['universal abilities', 57, n('universal-abilities')],
    ['Random Monster tables, rows, cells', '30, 300, 1200', [rnd.length, flat(rnd, 'rows'), rnd.reduce((a, t) => a + (t.rows as Row[]).reduce((b, r) => b + r.cells.length, 0), 0)].join(', ')],
    ['Core Scenarios, Secondary Objectives, Weather results, Pressure Clocks', '36, 120, 36, 4', [scn.length, n('secondary'), n('weather'), n('clocks')].join(', ')],
    ['one-line and stat-row Monsters of chapter 10', 48, home.length],
    ['Journey results, Expedition Events', '120, 10', [n('journeys'), n('expedition')].join(', ')],
    ['Town Phase actions, Legendary Veteran benefits', '16, 10', [n('town'), n('veterans')].join(', ')],
    ['ready-made Heroes, separate Monster profiles, replay variants', '28, 5, 9', [n('heroes'), n('profiles'), n('variants')].join(', ')],
    ['Specialist Hirelings, Animal Companions, Stronghold Components', '15, 11, 10', [n('hirelings'), n('companions'), n('components')].join(', ')],
    ['Triumph Bosses, Triumph Objectives', '15, 10', [bosses.length, n('triumph-objectives')].join(', ')],
    ['maps', 38, n('maps')],
  ];
  return rows.map(([what, want, have]) => ({ what, want: String(want), have: String(have) }));
}

if (import.meta.filename === process.argv[1]) {
  let bad = 0;
  for (const r of counts()) { const ok = r.want === r.have; if (!ok) bad++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${r.what}: ${r.have}${ok ? '' : ` (expected ${r.want})`}`); }
  process.exit(bad ? 1 : 0);
}
