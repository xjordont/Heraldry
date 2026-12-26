// The book's own data in the interface: the manuscript as blocks, the glossary, and every parsed entry with its exact text.
import { computed, signal } from '@preact/signals';
import type { CodexBlock, CodexItem, GlossaryTerm } from '../data/gen.ts';
import { headParts, plain } from './inline.ts';
import { blockText, paginate, powerOf, profilesOf, rulesOf, termsOf } from './pages.ts';
import { loadDb, openDb, type Data, type Db } from '../data/load.ts';

export type Kind =
  | 'monster' | 'power' | 'weapon' | 'armour' | 'shield' | 'item' | 'special' | 'hero' | 'class' | 'ancestry' | 'background' | 'talent' | 'trait' | 'quality'
  | 'condition' | 'action' | 'reaction' | 'rule' | 'injury' | 'scenario' | 'summon' | 'companion' | 'hireling' | 'weather' | 'other';
/** A parsed entry. Its text and flavour may be left out of the data, so ask textOf() and flavourOf(). */
export type Entry = { id: string; name: string; lines?: [number, number]; line?: number } & Record<string, any>;
export interface Term { term: string; def?: string; anchor?: string; ent?: string; /** Its section has no words to show, so that its name leads straight to it. */ bare?: boolean }

/** One paragraph in the manuscript's exact words, for a build without the payloads. */
const SAMPLE: CodexBlock[] = [
  { t: 'h', l: 2, id: '2-core-mechanics', n: 441, x: '2. Core Mechanics' },
  { t: 'p', n: 443, x: 'Heraldry Skirmish uses fixed procedures for uncertainty, movement, visibility, terrain, and resource spending. Uncertain actions use a **Check** against **12**. Unless a rule says otherwise, this section applies to every mode of play.' },
];
const KINDS: Record<string, Kind> = {
  monsters: 'monster', 'scenario-monsters': 'monster', profiles: 'monster', powers: 'power', weapons: 'weapon', armours: 'armour', shields: 'shield', potions: 'item', poisons: 'item', scrolls: 'item', gear: 'item',
  'profile-items': 'item', 'special-items': 'special', heroes: 'hero', classes: 'class', ancestries: 'ancestry', backgrounds: 'background', talents: 'talent', 'class-abilities': 'talent', 'ancestry-traits': 'talent',
  traits: 'trait', 'universal-abilities': 'trait', qualities: 'quality', rules: 'rule', scenarios: 'scenario', quickplay: 'scenario', summons: 'summon', companions: 'companion', hirelings: 'hireling', weather: 'weather',
};

/** The data, once it has been read. The lead's engine loader and the interface share this one copy. */
export const db = signal<Db | null>(null);
export const codex = signal<readonly CodexBlock[]>([]);
export const missing = signal(false);
/** The manuscript as the Codex shows it, page by page. */
export const book = computed(() => paginate(codex.value));
let glossary: { sections: Record<string, string>; terms: GlossaryTerm[] } = { sections: {}, terms: [] };
const byId = new Map<string, { kind: Kind; e: Entry }>();
let terms: Map<string, Term> | null = null;

export function setDb(d: Db): void {
  const raw = d.raw as unknown as Record<string, unknown>;
  byId.clear();
  const take = (f: string, list: unknown): void => {
    if (!Array.isArray(list)) return;
    for (const e of list as Entry[]) {
      if (typeof e?.id !== 'string' || byId.has(e.id)) continue;
      const k = KINDS[f] ?? 'other';
      byId.set(e.id, { kind: k === 'rule' && ['condition', 'action', 'reaction', 'injury'].includes(e.kind) ? (e.kind as Kind) : k, e });
    }
  };
  for (const f in raw) if (f !== 'maps' && f !== 'special-profiles') take(f, raw[f]);
  for (const [f, l] of Object.entries((raw['special-profiles'] ?? {}) as Record<string, unknown>)) take(f, l);
  const g = raw.glossary as typeof glossary | undefined;
  glossary = g?.terms ? g : { sections: {}, terms: [] };
  terms = null;
  codex.value = d.codex;
  db.value = d;
}
let loading: Promise<Db> | undefined;
/** Reads the payloads out of the page, once. They stand last in the file, so this waits for the parser. */
export function loadBook(): Promise<Db> {
  return (loading ??= (async () => {
    if (document.readyState === 'loading') await new Promise((ok) => document.addEventListener('DOMContentLoaded', ok, { once: true }));
    let d: Db;
    try { d = await loadDb(); } catch {
      missing.value = true;
      d = openDb({ glossary: { sections: { 2: '2-core-mechanics' }, terms: [] } } as unknown as Data, SAMPLE);
    }
    setDb(d);
    return d;
  })());
}

/** An entry by its id, or by a path inside it: 'mon.dire-wolf.takedown#on.0' gives the Dire Wolf. */
export function entry(path: string | undefined): { kind: Kind; e: Entry } | undefined {
  void db.value;
  let id = (path ?? '').split('#')[0];
  while (id) {
    const hit = byId.get(id);
    if (hit) return hit;
    id = id.slice(0, Math.max(0, id.lastIndexOf('.')));
  }
  return undefined;
}
export function all(kind: Kind): Entry[] {
  void db.value;
  const out: Entry[] = [];
  for (const x of byId.values()) if (x.kind === kind) out.push(x.e);
  return out;
}
export const nameOf = (id: string | undefined, or = ''): string => entry(id)?.e.name ?? or;
/** An ancestry names some of its traits, and 6.8 (2191 to 2205) says what they do: '- **Fey Ancestry**'. */
const BARE = /^\s*- \*\*[^*:]+\*\*\s*$/;
export function textOf(e: Entry | undefined): string {
  if (!e) return '';
  try { const t: string = e.text ?? db.value?.textOf(e) ?? ''; return e.effect && BARE.test(t) ? `${t.trimEnd().slice(0, -2)}:** ${e.effect}` : t; } catch { return ''; }
}
export function flavourOf(e: Entry | undefined): string | undefined {
  if (!e) return undefined;
  // The Iron-Vein Vault prints a second one under its Monster, whom nobody has seen yet (12867).
  const own = (t: string | undefined): string | undefined => (e.id.startsWith('scn.') ? t?.split('\n\n')[0] : t);
  try { return own(e.flavour ?? db.value?.flavourOf(e)); } catch { return undefined; }
}

/* ------------------------------------------------------------ game terms */

/** A term without what a sentence puts on it: its cost, its brackets, its distance, and its punctuation. 'Darkvision (9").', 'Pushed 2"', and 'Recharge 5-6'. */
const key = (s: string): string => {
  let x = s.toLowerCase().replace(/\s*\[[^\]]*\]/g, '').replace(/\s+/g, ' ').trim(), was = '';
  while (was !== x) { was = x; x = x.replace(/[:.,;]+$|'s$|'$/, '').replace(/\s*\([^)]*\)$/, '').replace(/ (?:up to )?[x\d]+"$/, '').replace(/ [x\d]+[-\u2013][y\d]+$/, ''); }
  return x;
};
const WORTH: readonly Kind[] = ['condition', 'action', 'reaction', 'trait', 'quality'];
/** The rule itself, without its table cell or list mark. */
const ruleOf = (e: Entry): string => e.rule ?? textOf(e).replace(/^\|[^|]*\| ?([\s\S]*?) ?\|$/, '$1').replace(/^- \*\*[^*]*\*\*\s*/, '');

/** How many lines of the manuscript an item of a list takes, with what stands inside it. */
const linesOf = (x: CodexItem): number => (typeof x === 'string' ? x : x.x).split('\n').length + (typeof x === 'string' ? 0 : x.b.reduce((n, b) => n + (b.t === 'ul' || b.t === 'ol' ? b.i.reduce((m, y) => m + linesOf(y), 0) : b.t === 'table' ? b.r.length + 2 : b.t === 'hr' ? 1 : (b as { x: string }).x.split('\n').length), 0));
/** The place around a line of the manuscript, for 'Read it in the Codex': its own line in a list of Talents or Special Abilities, its Power, its term, or its section. */
export function anchorAt(line: number | undefined): string | undefined {
  if (!line) return undefined;
  const c = codex.value;
  let lo = 0, hi = c.length;
  while (lo < hi) { const m = (lo + hi) >> 1; if (c[m].n <= line) lo = m + 1; else hi = m; }
  const on = c[lo - 1];
  for (let i = lo - 1; i >= 0; i--) {
    const b = c[i], w = powerOf(b);
    if (w) return w.id;
    if (b.t !== 'h') continue;
    const near = c.slice(i, lo), term = termsOf(near).get(on), own = on.t === 'ul' ? rulesOf(near).get(on) : undefined;
    if (term) return term.id;
    if (own && on.t === 'ul') { let at = on.n; for (let k = 0; k < on.i.length; k++) { at += linesOf(on.i[k]); if (line < at) return own[k]?.id ?? b.id; } }
    return b.id;
  }
  return undefined;
}

let printed: { of: unknown; at: Map<number, string> } | null = null;
/** The place of a profile that a scenario prints, by its first line. */
function profileAt(line: number | undefined): string | undefined {
  if (printed?.of !== codex.value) printed = { of: codex.value, at: new Map([...profilesOf(codex.value)].map(([b, x]) => [b.n, x.id])) };
  return line ? printed.at.get(line) : undefined;
}
/** The place of an entry in the Codex. */
export const placeOf = (e: Entry): string | undefined => (e.id.startsWith('mon.') ? profileAt(e.lines?.[0]) : undefined) ?? (e.anchor as string | undefined) ?? anchorAt(e.lines?.[0] ?? e.line);

/** Terms that the book explains in a sentence of a section, and not in its glossary: their names, the section, and how the sentence begins. */
const TOLD: readonly [names: string[], section: string, begins: string][] = [
  [['STR', 'Strength'], '2.2', 'Strength (STR):'], [['DEX', 'Dexterity'], '2.2', 'Dexterity (DEX):'], [['INT', 'Intelligence'], '2.2', 'Intelligence (INT):'], [['SPI', 'Spirit'], '2.2', 'Spirit (SPI):'],
  [['Tabletop Mode'], '2.6', 'Tabletop Mode:'], [['Grid Mode'], '2.6', 'Grid Mode:'], [['Cone'], '2.7.3', 'Cone X"'], [['Line'], '2.7.3', 'Line X"'], [['Resting'], '3.4', 'A Resting Monster Group'],
  [['Slide'], '4.4.6', 'Slide X"'], [['Town Phase'], '11.2.4', ''], [['Hide distance'], '5.9', 'Your Hide distance'], [['Special Ability'], '9.6', ''], [['0 HP', 'Reduced to 0 HP'], '5.8', ''],
];
/** The text of that sentence: a paragraph, an item of a list, or the last cell of a table's line. An empty beginning means the first paragraph. */
function told(section: string, begins: string): Term | undefined {
  const c = codex.value, id = glossary.sections[section], from = c.findIndex((b) => b.t === 'h' && b.id === id);
  if (from < 0) return undefined;
  const level = (c[from] as { l: number }).l;
  let anchor = id;
  for (let i = from + 1; i < c.length; i++) {
    const b = c[i];
    if (b.t === 'h') { if (b.l <= level) return undefined; anchor = b.id; continue; }
    if (b.t === 'table') { const r = begins && b.r.find((x) => plain(x[0]).startsWith(begins)); if (r) return { term: '', def: r[r.length - 1], anchor }; continue; }
    const list = b.t === 'p' ? [b.x] : b.t === 'ul' || b.t === 'ol' ? (begins ? b.i.map((x) => (typeof x === 'string' ? x : x.x)) : []) : [], x = list.find((t) => plain(t).startsWith(begins) && !/^\*(?!\*)/.test(t));
    if (x) return { term: '', def: x, anchor };
  }
  return undefined;
}

/** The place that explains a term of the glossary. 'See 6.13' names a section, and the Codex gives a long one several pages: when the page that opens it does not speak of the term, this is the line of a list that gives its rules, a heading, or else the first bold mention, in that section and then in the whole book. */
function explained(t: GlossaryTerm): string | undefined {
  const c = codex.value, { pages, at } = book.peek(), p = pages[at.get(t.anchor ?? '') ?? -1], w = t.term.replace(/\s*[([].*$/, '').replace(/ X.*$/, '').toLowerCase(), from = p ? c.findIndex((b, i) => i >= p.from && i < p.to && (b.t === 'h' || b.t === 'table') && b.id === t.anchor) : -1;
  if (from < 0) return t.anchor;
  const says = (b: CodexBlock): boolean => blockText(b).toLowerCase().includes(w), head = c[from], level = head.t === 'h' ? head.l : 9;
  for (let i = from; i < p.to; i++) if (says(c[i])) return t.anchor;
  let to = from + 1;
  while (to < c.length && !(c[to].t === 'h' && (c[to] as { l: number }).l <= level)) to++;
  const own = c.slice(from, to), bold = (b: CodexBlock): boolean => b.t !== 'h' && b.t !== 'hr' && says(b) && JSON.stringify(b).toLowerCase().includes(`**${w}`);
  for (const l of rulesOf(own).values()) for (const x of l) if (x && key(x.name) === w) return x.id;
  const h = own.find((b) => b.t === 'h' && says(b)) ?? c.slice(pages[0].from).find((b) => b.t === 'h' && headParts(b.x).title.toLowerCase().startsWith(w));
  if (h) return (h as { id: string }).id;
  return anchorAt((own.find(bold) ?? c.slice(pages[0].from).find(bold))?.n) ?? t.anchor;
}

/** Where a word stands: the head of its column, and the name of its table, list, or section. */
export interface Around { col?: string; head?: string; /** Its cell names what the line is about. */ own?: boolean; /** The entry whose own words these are. */ name?: string }
/** Words with more than one meaning: which one, by the sentence and the place. The first that fits is meant. */
const SENSES: Record<string, readonly [means: string, when: (text: string, at: Around) => boolean][]> = {};
const inTraits = (at: Around): boolean => /^traits?$/i.test(at.col ?? ''), ofArmour = (t: string, at: Around): boolean => !/weapon/i.test(`${at.head} ${at.col}`) && /\b(armou?rs?|shields?|chest)\b/i.test(`${at.head} ${at.col} ${t}`);
SENSES.light = [['trait.light', (t, at) => inTraits(at) || /\bweapons?\b|\*\*(Agile|Finesse|Thrown|Trip|Parrying)\b/i.test(t)], ['#2.8.2', () => true]];
SENSES.trip = [['trait.trip', (t, at) => inTraits(at) || (/\d*d\d+.*\*\*Trip\*\*/.test(t) && !/\*\*Trip\*\* (action|\[)/.test(t))]];
SENSES.heavy = [['sa.heavy', (t, at) => /special abilit/i.test(at.head ?? '') || /^\*\*Heavy(\.\*\*|:\*\* .*forced movement)/.test(t)], ['trait.heavy', () => true]];
// 13157: 'use the **Deep Elf** profile' means the Commander's, and not the ancestry.
SENSES['deep elf'] = [['mon.outpost-commander-deep-elf', (t) => t.includes('**Deep Elf** profile')]];
// Basic Mode has a Goblin of its own (17585).
SENSES.goblin = [['mon.basic.goblin', (t) => /\bBasic Mode\b|\*\*(Goblin Horde:|Default Monster Groups)\*\*/.test(t)]];
SENSES.goblins = SENSES.goblin;
SENSES['dwarf commander'] = [['mon.outpost-commander-dwarf-commander', () => true]];
for (const q of ['masterwork', 'silvered', 'cold iron', 'elven', 'sacred', 'palesteel', 'adamantine']) SENSES[q] = [[`qual.a.${q.replace(' ', '-')}`, ofArmour], [`mat.${q.replace(' ', '-')}`, () => true]];
for (const n of [1, 2, 3, 4, 5]) SENSES[`enchanted +${n}`] = [[`qual.a.enchanted-${n}`, ofArmour], [`qual.w.enchanted-${n}`, () => true]];

const ofEntry = (id: string): Term | undefined => { const e = byId.get(id)?.e; return e && { term: e.name, anchor: placeOf(e), ent: id, ...(byId.get(id)!.kind === 'monster' ? { bare: true } : {}) }; };
const senses = new Map<string, Term | undefined>();
/** What the glossary says about a term as it stands in a sentence, whatever its number, cost, or punctuation. */
export function findTerm(text: string, sentence = '', at: Around = {}): Term | undefined {
  if (!db.value) return undefined;
  if (!terms) {
    terms = new Map();
    senses.clear();
    const heads = new Map(codex.value.flatMap((b, i) => (b.t === 'h' ? [[b.id, i] as const] : []))), glossaryAt = glossary.terms.find((t) => t.def && /glossary/.test(t.anchor ?? ''))?.anchor;
    const put = (k: string, t: Term): void => { const x = key(k); if (x && !terms!.has(x)) terms!.set(x, t); };
    for (const t of glossary.terms) {
      if (!t.def) continue;
      let place: string | undefined, sought = false;
      // The place is looked for when the term is first shown, since looking for all of them at once would hold up a phone.
      const own: Term = t.anchor === glossaryAt && t.line ? { ...t, anchor: `term-${t.line}` } : { ...t, get anchor() { if (!sought) { sought = true; place = explained(t); } return place; } };
      put(t.term, own);
      const short = /\(([A-Z][A-Za-z]{1,3})\)$/.exec(t.term);
      if (short) put(short[1], own);
    }
    for (const [names, section, begins] of TOLD) { const t = told(section, begins); if (t) for (const n of names) put(n, { ...t, term: names[names.length - 1] }); }
    for (const [id, x] of byId) if (WORTH.includes(x.kind)) put(x.e.name, ofEntry(id)!);
    // 4.4.5 is named Teleportation, and every sentence says 'Teleport'.
    const jump = glossary.terms.find((t) => t.term === 'Teleportation');
    if (jump) put('Teleport', jump);
    // Every other abbreviation of the table in 2.1.1.
    const i = heads.get(glossary.sections['2.1.1'] ?? '');
    for (let j = (i ?? 0) + 1; i !== undefined && codex.value[j] && codex.value[j].t !== 'h'; j++) { const b = codex.value[j]; if (b.t === 'table') for (const r of b.r) put(plain(r[0]), { term: plain(r[0]).trim(), def: r[1], anchor: glossary.sections['2.1.1'] }); }
    for (const t of glossary.terms) {
      if (t.def) continue;
      // A section that opens with a table or a list has no words for a slip: its name leads straight to it.
      const from = t.anchor ? heads.get(t.anchor) : undefined;
      let words = false;
      if (from !== undefined) for (let j = from + 1; j < from + 4 && codex.value[j]; j++) if (codex.value[j].t === 'p') { words = true; break; }
      put(t.term, words ? t : { ...t, bare: true });
    }
  }
  const k = key(text);
  if (!k || k.length > 48) return undefined;
  for (const [means, when] of SENSES[k] ?? []) {
    if (!when(sentence, at)) continue;
    if (!senses.has(means)) senses.set(means, means[0] === '#' ? { term: text.replace(/[:.]+$/, ''), anchor: glossary.sections[means.slice(1)] } : ofEntry(means));
    const t = senses.get(means);
    if (t) return t;
  }
  const less = (n: number, add = ''): Term | undefined => terms!.get(k.slice(0, -n) + add);
  const bit = terms.get(k) ?? terms.get(`${k}s`) ?? terms.get(k.replace(/ (?:[+-]?\d+|d\d+|[smlh])$/, ''));
  return bit ?? (k.endsWith('ies') ? less(3, 'y') : undefined) ?? (k.endsWith('s') ? less(1) ?? (k.endsWith('es') ? less(2) : undefined) : k.endsWith('ed') ? less(1) ?? less(2) : undefined);
}
/** What has a name of its own, and an entry: first of all, if two share the name. */
const NAMED: readonly Kind[] = ['power', 'item', 'weapon', 'armour', 'shield', 'special', 'talent', 'trait', 'summon', 'companion', 'hireling', 'monster'];
let owned: { of: unknown; ids: Map<string, string[]> } | null = null;
/** A bold name that no rule or glossary term explains, such as a potion, a Power, or a Talent. A label at the head of its own lines leads nowhere. */
export function findName(text: string, sentence = '', at: Around = {}): Term | undefined {
  if (!db.value || at.own || /:\s*$/.test(text) || sentence.includes(`**${text}**:`)) return undefined;
  const k = key(text), label = /^\*\*([^*]+)\*\*( \||$|(?<=[.:]\*\*))/.exec(sentence.replace(/^(?:- )?/, ''))?.[1];
  // What a line, a card, or a Power says about itself. A cell of a table may hold nothing but a name, and means another entry.
  if (key(at.name ?? '') === k || (label && key(label) === k && !at.col)) return undefined;
  if (owned?.of !== db.value) {
    const ids = new Map<string, string[]>();
    // What one Monster fights with is no entry for others, and the short profiles of Learn to Play and Basic Mode stand behind the Bestiary's.
    for (const k of NAMED) for (const [id, x] of byId) if (x.kind === k && !(k !== 'monster' && k !== 'summon' && /^(mon|hero)\./.test(id)) && !/^mon\.(basic|learn)\./.test(id)) { const n = key(x.e.name ?? ''); ids.set(n, [...(ids.get(n) ?? []), id]); }
    for (const [id, x] of byId) if (id.startsWith('clock.')) ids.set(`${key(x.e.name)} clock`, [id]);
    // What a town offers, a trinket, an injury, and the one rule of Section 10 that others send to by its name.
    for (const [id, x] of byId) if (/^(town|trinket|inj)\.|^rule\.10\.monsters-placed-after-setup$/.test(id)) { const n = key(x.e.name ?? ''); if (n && !ids.has(n)) ids.set(n, [id]); }
    owned = { of: db.value, ids };
  }
  const l = owned.ids.get(k) ?? (k.endsWith('s') ? owned.ids.get(k.slice(0, -1)) : undefined) ?? (/\bPressure Clock\b/.test(sentence) ? owned.ids.get(`${k} clock`) : undefined);
  const id = l?.[0], t = id ? ofEntry(id) : undefined;
  // The people and beasts of a Secondary Objective have no place but the one that speaks of them.
  if (!t?.anchor || (t.bare && t.anchor.startsWith('climate-'))) return undefined;
  // 'Makes two **Rapier** attacks during their attack step': the Monster's own, as its entry gives it.
  if (entry(id)!.kind === 'weapon' && /\bMonster\b|\battack step\b/.test(sentence)) return undefined;
  return meaning(t) ? t : { ...t, bare: true };
}
/** Entries by their names, for bold words in the log. A rule comes last, since an item, a Power, or a Monster of that name is what a battle speaks of, and the Main-Gauche is a weapon first. */
let named: { of: unknown; ids: Map<string, string> } | null = null;
function byName(k: string): string | undefined {
  if (named?.of !== db.value) {
    const ids = new Map<string, string>(), late = (k: Kind): number => (k === 'rule' ? 2 : k === 'shield' ? 1 : 0), l = [...byId].sort((a, b) => late(a[1].kind) - late(b[1].kind));
    for (const [id, x] of l) { const n = key(x.e.name ?? ''); if (n && !ids.has(n)) ids.set(n, id); }
    named = { of: db.value, ids };
  }
  return named.ids.get(k) ?? (k.endsWith('ies') ? named.ids.get(`${k.slice(0, -3)}y`) : undefined) ?? (k.endsWith('ves') ? named.ids.get(`${k.slice(0, -3)}f`) : undefined) ?? (k.endsWith('men') ? named.ids.get(`${k.slice(0, -2)}an`) : undefined) ?? (k.endsWith('s') ? named.ids.get(k.slice(0, -1)) ?? named.ids.get(k.slice(0, -2)) : undefined);
}
/** What stands behind an effect that has no entry: 'fx.scn-mire-3.reeds' belongs to 'scn.mire-3', and 'fx.sec-mire.reeds' to the Secondary Objective of The Mire that speaks of reeds. */
function origin(id: string): string | undefined {
  const m = /^fx\.(scn|sec)-([^.]+)\.([a-z]+)/.exec(id);
  if (!m || byId.has(id)) return undefined;
  if (m[1] === 'scn') return byId.has(`scn.${m[2]}`) ? `scn.${m[2]}` : undefined;
  for (const [k, x] of byId) if (k.startsWith(`sec.${m[2]}.`) && (k.includes(m[3]) || textOf(x.e).toLowerCase().includes(m[3]))) return k;
  return undefined;
}
/** Where bold words of a log line lead: to a term of the rules, or to the entry `ent`. */
export interface Lead { words: string; t?: Term; ent?: string }
/** One name in a log line. `ents` are the entries that the line is about. */
function lead(words: string, ents: readonly string[], sentence: string): Lead | undefined {
  const k = key(words), own = ents.map((id) => ({ id, x: entry(id) })).filter((y) => y.x), says = (y: (typeof own)[number]): boolean => textOf(y.x!.e).toLowerCase().includes(k), card = (id: string): Lead => ({ words, ent: id });
  if (!/[a-z]{2}/.test(k)) return undefined;
  // 'Masterwork Dagger' is the Dagger of this line.
  const same = own.find((y) => !WORTH.includes(y.x!.kind) && y.x!.kind !== 'rule' && (key(y.x!.e.name) === k || k.endsWith(` ${key(y.x!.e.name)}`)));
  if (same) return card(same.id);
  const t = findTerm(words, sentence), known = t && !t.def && !t.ent ? byName(k) : undefined;
  // The glossary only points to the page of a Monster or a Power. Its card shows the same without leaving the battle.
  if (known && entry(known)!.kind !== 'rule') return card(known);
  if (t) return { words, t };
  // What a Monster does stands in its own entry, even when a weapon has the same name.
  const beast = own.find((y) => y.x!.kind === 'monster' && says(y));
  if (beast) return card(beast.id);
  // 'Breath Weapon: Line 6"', '4 Zombies', '3 AP', '1d4 fire damage', and 'Masterwork Dagger'.
  for (const x of [k, k.replace(/:.*$/, ''), k.replace(/ \d+$/, ''), k.replace(/^(?:aura )?\d+(?:d\d+)?"? (?:× )?/, ''), k.replace(/^\S* ?(\w+) damage$/, '$1')]) {
    const id = byName(x), u = id ? undefined : x === k ? undefined : findTerm(x, sentence);
    if (id) return card(id);
    if (u) return { words, t: u };
  }
  if (/\bdamage$/.test(k)) { const u = findTerm('Damage Types'); if (u) return { words, t: u }; }
  for (let x = k; x.includes(' ');) { x = x.slice(x.indexOf(' ') + 1); const id = byName(x); if (id && entry(id)!.kind !== 'rule') return card(id); }
  // Ground that a scenario, an objective, or the weather lays down has a name only here: it leads to what laid it.
  const told = own.find(says) ?? [...own].reverse().find((y) => y.x!.kind !== 'rule'), laid = ents.map(origin).find((id) => id);
  return laid ? card(laid) : told && card(told.id);
}
/** Bold words of a log line, each with the way to its entry. A list of names is parted, since each has its own: 'Hydra and 4 Zombies'. */
export function leads(words: string, ents: readonly string[], sentence = ''): Lead[] {
  if (!db.value) return [{ words }];
  const one = lead(words, ents, sentence), parts = words.split(/(, and |, | and )/);
  if (parts.length < 2 || (one && (one.t || key(nameOf(one.ent)) === key(words)))) return [one ?? { words }];
  const l = parts.map((x, i) => (i % 2 ? { words: x } : lead(x, ents, sentence)));
  return l.every((x) => x) ? (l as Lead[]) : [one ?? { words }];
}
/** What a slip says about a term: the glossary's words, the rule's own, or the opening of its section. */
export function meaning(t: Term): string {
  if (t.def) return t.def;
  const x = t.ent ? entry(t.ent) : undefined;
  if (x) {
    // A price list or a stat line has no sentence for a slip.
    if (['weapon', 'armour', 'monster', 'summon', 'companion', 'hireling'].includes(x.kind) || t.ent!.startsWith('clock.')) return '';
    if (x.kind === 'power') return textOf(x.e).split('\n').filter((l) => l.startsWith('- ')).map((l) => l.slice(2)).join('\n\n');
    return typeof x.e.effect === 'string' && !WORTH.includes(x.kind) ? x.e.effect : ruleOf(x.e);
  }
  const c = codex.value, i = t.anchor ? c.findIndex((b) => b.t === 'h' && b.id === t.anchor) : -1;
  for (let j = i + 1; i >= 0 && j < Math.min(c.length, i + 4); j++) { const b = c[j]; if (b.t === 'p') return b.x; }
  return '';
}
/** '5.5.2' or '8.2 Casting Powers' to the anchor of that section. */
export function findSection(text: string): string | undefined {
  if (!db.value) return undefined;
  const m = /^((?:\d{1,2}|[ABC])(?:\.\d{1,2}){1,2})(?=$|[\s.,:;])/.exec(text.trim());
  return m ? glossary.sections[m[1]] : undefined;
}
