// Names to ids for the character modules: items of chapter 7, qualities, traditions, and universal Special Abilities.
// Reads the names from the manuscript's own tables, so that heroes, powers, and profiles can resolve what they print.
import type { Ability, Tradition } from '../../src/engine/types.ts';
import type { Cost, Ctx, ExtractModule, ListBlock, Section, TableBlock } from '../lib/index.ts';
import { expectCount, fail, IdSet, isCost, labelled, must, onlyTable, parseCost, plain, slug, subtree, tables, titleSlug } from '../lib/index.ts';
import type { ItemRef, PrintedCost } from '../../src/data/gen.ts';

export type ItemKind = 'wpn' | 'arm' | 'shd' | 'pot' | 'psn' | 'scr' | 'gear';
/** One row of an item table in chapter 7. */
export interface CatalogItem { id: string; kind: ItemKind; name: string; line: number; cell: Record<string, string>; set?: number }
export interface TraditionRef { trad: Tradition; name: string; sec: Section }

export interface Names {
  items: CatalogItem[];
  byId: Map<string, CatalogItem>;
  traditions: TraditionRef[];
  /** '2 Bandages', '3 Elven Throwing Knives', 'Lantern': an item, or null. */
  find(printed: string, line: number): ItemRef | null;
  /** The same, but an unknown name is kept for `finish()`, which throws with all of them. */
  item(printed: string, line: number): ItemRef;
  finish(): void;
  /** Tradition by the name of its Powers, singular or plural: 'Arcane Spell', 'Sorceries'. */
  tradition(name: string, line: number): Tradition;
  /** Entry id of a universal Special Ability (9.6), if there is one by that name. */
  sa(name: string): string | undefined;
}

/** '5"' or '+3' or '16'. */
export function inches(x: string, line: number): number {
  const m = /^(\d+)"$/.exec(plain(x).trim());
  return m ? parseInt(m[1], 10) : fail(line, `expected a distance in inches, found: ${x}`);
}
export function int(x: string, line: number): number {
  const m = /^[+-]?\d+$/.exec(plain(x).trim());
  return m ? parseInt(m[0], 10) : fail(line, `expected a whole number, found: ${x}`);
}
/** Cost tag of a label, if it is one. Fails on Town Action Points, which no Hero spends. */
export function costOfTag(tag: string | undefined, line: number): { cost?: PrintedCost } {
  if (tag === undefined) return {};
  if (!isCost(tag)) return fail(line, `expected a cost, found: ${tag}`);
  const { tap, ...cost }: Cost = parseCost(tag, line);
  if (tap !== undefined) fail(line, `unexpected Town cost: ${tag}`);
  return { cost };
}
/** The part between '**Trigger:**' and the next label, if the text has one. */
export function triggerOf(text: string): string | undefined {
  return /(?:^|\s)\*\*Trigger:\*\*\s*(.+?)(?=\s+\*\*[A-Z][A-Za-z ]*:\*\*|$)/.exec(text)?.[1];
}
/** The only list of a section's body. */
export function onlyList(s: Section): ListBlock {
  const l = s.body.filter((b): b is ListBlock => b.t === 'ul' || b.t === 'ol');
  if (l.length !== 1) fail(s.n, `${s.title}: expected one list, found ${l.length}`);
  return l[0];
}
export const SCORES: Ability[] = ['STR', 'DEX', 'INT', 'SPI'];
/** 'STR -1, DEX +1, INT 0, SPI +1' in that order. */
export function scoreList(x: string, line: number): [number, number, number, number] {
  const parts = plain(x).trim().split(/,\s*/);
  expectCount('ability scores', parts.length, 4, line);
  return parts.map((p, i) => {
    const m = /^([A-Z]{3}) ([+-]?\d+)$/.exec(p);
    if (!m || m[1] !== SCORES[i]) fail(line, `expected ${SCORES[i]}, found: ${p}`);
    return parseInt(m[2], 10);
  }) as [number, number, number, number];
}

/** Every item of chapter 7 that a Hero can start with. */
function catalogue(ctx: Ctx): CatalogItem[] {
  const out: CatalogItem[] = [];
  const ids = new IdSet();
  const read = (t: TableBlock, prefix: string, kind: ItemKind, key: string): void => {
    const at = t.head.findIndex((h) => plain(h) === key);
    if (at < 0) fail(t.n, `item table has no column ${key}`);
    for (const r of t.rows) {
      const name = plain(r.cells[at]);
      const set = /\((\d+)\)$/.exec(name);
      out.push({
        id: ids.claim(`${prefix}.${titleSlug(name)}`, r.n), kind, name, line: r.n,
        cell: Object.fromEntries(t.head.map((h, i) => [plain(h), r.cells[i]])), ...(set ? { set: parseInt(set[1], 10) } : {}),
      });
    }
  };
  read(onlyTable(ctx.sec('7.8')), 'wpn', 'wpn', 'Weapon');
  read(onlyTable(ctx.sec('7.9')), 'wpn', 'wpn', 'Weapon');
  read(onlyTable(ctx.sec('7.10')), 'arm', 'arm', 'Armour');
  read(onlyTable(ctx.sec('7.12')), 'shd', 'shd', 'Shield');
  read(onlyTable(ctx.sec('7.16')), 'gear', 'gear', 'Item');
  const tiered = (num: string, shape: RegExp, prefix: (m: RegExpExecArray) => string, kind: ItemKind, count: number): void => {
    let n = 0;
    for (const s of subtree(ctx.sec(num))) {
      const m = shape.exec(s.title);
      if (!m) { if (tables(s).length) fail(s.n, `${s.title}: a table outside the tiers`); continue; }
      read(onlyTable(s), prefix(m), kind, 'Item');
      n++;
    }
    expectCount(`tiers in ${num}`, n, count, ctx.sec(num).n);
  };
  tiered('7.13', /^Tier (\d) Potions$/, (m) => `pot.t${m[1]}`, 'pot', 5);
  tiered('7.14', /^Tier (\d) Poisons$/, (m) => `psn.t${m[1]}`, 'psn', 5);
  tiered('7.15', /^Tier (\d) (Arcane|Divine) Scrolls$/, (m) => `scr.${slug(m[2])}.t${m[1]}`, 'scr', 6);
  return out;
}

const key = (x: string): string => plain(x).replace(/\s+/g, ' ').trim().toLowerCase();
/** 'Handaxes' may be 'Handaxe', and 'Torches' may be 'Torch'. */
const singular = (x: string): string[] => [x, ...(x.endsWith('es') ? [x.slice(0, -2)] : []), ...(x.endsWith('s') ? [x.slice(0, -1)] : [])];

/** Traditions, from the sections of chapter 8 whose name is a kind of Power. */
function readTraditions(ctx: Ctx): TraditionRef[] {
  const words: Record<string, Tradition> = { arcane: 'arcane', divine: 'divine', sorceries: 'sorcery', druidic: 'druidic', psychic: 'psychic' };
  const out = ctx.sec('8').children.flatMap((s): TraditionRef[] => {
    const trad = words[slug(s.name).split('-')[0]];
    return trad ? [{ trad, name: s.name, sec: s }] : [];
  });
  expectCount('traditions', out.length, 5, ctx.sec('8').n);
  return out;
}

function build(ctx: Ctx): Names {
  const items = catalogue(ctx);
  const byName = new Map<string, CatalogItem[]>();
  const put = (k: string, it: CatalogItem): void => { const l = byName.get(k) ?? []; if (!l.includes(it)) l.push(it); byName.set(k, l); };
  for (const it of items) {
    put(key(it.name), it);
    put(key(it.name).replace(/\s*\([^()]*\)$/, ''), it);
  }
  const quality = (name: string): string[] => onlyTable(must(ctx.sec('7.11').children.find((s) => s.name === name), ctx.sec('7.11').n, `no ${name}`)).rows.map((r) => plain(r.cells[0]));
  const qualities = new Map<ItemKind, string[]>([['wpn', quality('Weapon Qualities')], ['arm', quality('Armour and Shield Qualities')], ['shd', quality('Armour and Shield Qualities')]]);

  const lookup = (name: string, line: number): CatalogItem | null => {
    for (const k of singular(key(name))) {
      const hit = byName.get(k);
      if (!hit) continue;
      if (hit.length > 1) fail(line, `${name} is ${hit.map((h) => `${h.id} (${h.line})`).join(' and ')}`);
      return hit[0];
    }
    return null;
  };
  const find = (printed: string, line: number): ItemRef | null => {
    const m = /^(?:(\d+) )?(.+)$/.exec(plain(printed).trim());
    if (!m) return null;
    const q = m[1] ? parseInt(m[1], 10) : 1;
    const ref = (it: CatalogItem, qual?: string): ItemRef => ({ e: it.id, q, name: m[2], ...(qual ? { qual } : {}), ...(it.set ? { set: it.set } : {}) });
    const it = lookup(m[2], line);
    if (it) return ref(it);
    for (const [kind, names] of qualities) for (const qual of names) {
      if (!m[2].startsWith(`${qual} `)) continue;
      const base = lookup(m[2].slice(qual.length + 1), line);
      if (base?.kind === kind) return ref(base, `qual.${kind === 'wpn' ? 'w' : 'a'}.${slug(qual)}`);
    }
    return null;
  };
  const unknown: string[] = [];
  let first = 0;
  const traditions = readTraditions(ctx);
  const universal = new Map(ctx.sec('9.6').body.flatMap((b) => (b.t === 'ul' ? b.items.map((i): [string, string] => {
    const name = must(labelled(i.x), i.n, 'a universal Special Ability without a name').name.replace(/ X$/, '');
    return [name, `sa.${slug(name)}`];
  }) : [])));
  return {
    items, byId: new Map(items.map((i) => [i.id, i])), traditions, find,
    item: (printed, line) => {
      const r = find(printed, line);
      if (r) return r;
      first ||= line;
      unknown.push(`${printed} (${line})`);
      return { e: '', q: 0, name: printed };
    },
    finish: () => { if (unknown.length) fail(first, `unknown items: ${unknown.join(', ')}`); },
    tradition: (name, line) => {
      const k = plain(name).replace(/ies$/, 'y').replace(/s$/, '').toLowerCase();
      const hit = traditions.filter((t) => t.name.replace(/ies$/, 'y').replace(/s$/, '').toLowerCase() === k);
      return hit.length === 1 ? hit[0].trad : fail(line, `unknown tradition: ${name}`);
    },
    sa: (name) => universal.get(name),
  };
}

const names: ExtractModule = {
  name: 'heroes-names',
  run(ctx) {
    const data = build(ctx);
    return { files: {}, ledger: [], data, counts: { 'item names': data.items.length } };
  },
};
export default names;
