// The book's own data in the interface: the manuscript as blocks, the glossary, and every parsed entry with its exact text.
import { signal } from '@preact/signals';
import type { CodexBlock, GlossaryTerm } from '../data/gen.ts';
import { loadDb, openDb, type Data, type Db } from '../data/load.ts';

export type Kind =
  | 'monster' | 'power' | 'weapon' | 'armour' | 'shield' | 'item' | 'special' | 'hero' | 'class' | 'ancestry' | 'background' | 'talent' | 'trait' | 'quality'
  | 'condition' | 'action' | 'reaction' | 'rule' | 'injury' | 'scenario' | 'summon' | 'companion' | 'hireling' | 'weather' | 'other';
/** A parsed entry. Its text and flavour may be left out of the data, so ask textOf() and flavourOf(). */
export type Entry = { id: string; name: string; lines?: [number, number]; line?: number } & Record<string, any>;
export interface Term { term: string; def?: string; anchor?: string; ent?: string }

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

const key = (s: string): string => s.toLowerCase().replace(/\s*\[[^\]]*\]/g, '').replace(/\s*\([^)]*\)\s*$/, '').replace(/[:.,]+$/, '').replace(/\s+/g, ' ').trim();
const WORTH: readonly Kind[] = ['condition', 'action', 'reaction', 'trait', 'quality'];
/** The rule itself, without its table cell or list mark. */
const ruleOf = (e: Entry): string => e.rule ?? textOf(e).replace(/^\|[^|]*\| ?([\s\S]*?) ?\|$/, '$1').replace(/^- \*\*[^*]*\*\*\s*/, '');
/** What the glossary says about a term as it stands in a sentence, whatever its number, cost, or punctuation. */
export function findTerm(text: string): Term | undefined {
  if (!db.value) return undefined;
  if (!terms) {
    terms = new Map();
    const put = (k: string, t: Term): void => { const x = key(k); if (x && !terms!.has(x)) terms!.set(x, t); };
    for (const t of glossary.terms) if (t.def) { put(t.term, t); const short = /\(([A-Z]{2,4})\)$/.exec(t.term); if (short) put(short[1], t); }
    for (const [id, x] of byId) if (WORTH.includes(x.kind)) put(x.e.name, { term: x.e.name, anchor: x.e.anchor, ent: id });
    for (const t of glossary.terms) if (!t.def) put(t.term, t);
  }
  const k = key(text);
  if (!k || k.length > 48) return undefined;
  const less = (n: number): Term | undefined => terms!.get(k.slice(0, -n));
  return terms.get(k) ?? (k.endsWith('s') ? less(1) ?? (k.endsWith('es') ? less(2) : undefined) : k.endsWith('ed') ? less(1) ?? less(2) : undefined);
}
/** What a slip says about a term: the glossary's words, the rule's own, or the opening of its section. */
export function meaning(t: Term): string {
  if (t.def) return t.def;
  const x = t.ent ? entry(t.ent) : undefined;
  if (x) return ruleOf(x.e);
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
