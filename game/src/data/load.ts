// The rules data in the game. The page carries it as two payloads (extract/bundle.ts writes them): every generated file but
// the codex, and the codex. A text that the codex holds is not in the data a second time, so ask textOf() for it.
import type { CodexBlock, CodexPrint, Generated, MultiAttack } from './gen.ts';

/* ---------------------------------------------------------- inline Markdown */

/** Text without bold, italics, or link targets. */
export function plain(md: string): string {
  return md.replace(/\[([^\]]*)\]\(#[^)]*\)/g, '$1').replace(/\*/g, '');
}
/** One run of text with the same marks: bold, and italic. */
export interface Span { x: string; b: boolean; i: boolean }
/** Splits inline Markdown into spans. Returns null if a mark is left open. */
export function spans(md: string): Span[] | null {
  const out: Span[] = [];
  let b = false, i = false;
  for (const x of md.split(/(\*+)/)) {
    if (!x) continue;
    if (x[0] !== '*') { out.push({ x, b, i }); continue; }
    if (x.length > 3) return null;
    if (x.length >= 2) b = !b;
    if (x.length !== 2) i = !i;
  }
  return b || i ? null : out;
}
/** Is the whole text in italics (bold terms inside are allowed)? */
export function isItalic(md: string): boolean {
  const s = spans(md);
  return !!s && s.length > 0 && s.every((p) => p.i || p.x.trim() === '');
}
const EXAMPLE = /^\*(?:\*\*)?Example\b/;
/** Is this paragraph an example: italics that open with the word Example? */
export const isExample = (md: string): boolean => EXAMPLE.test(md) && isItalic(md);
/** Is this paragraph flavour: wholly in italics, and not an example? */
export const isFlavour = (md: string): boolean => isItalic(md) && !EXAMPLE.test(md);

/* ------------------------------------------------------- texts by their lines */

/** Something with a place in the manuscript: an entry with its lines, or a part of one (an attack, an AI Step) with its line. */
export interface Placed { id: string; lines?: [number, number]; parts?: [number, number][]; line?: number }

/** The lines of the manuscript, from its codex. Line 1 is at 1. `print` lists the lines that are not printed in the usual way. */
export function linesOf(codex: CodexBlock[], print: CodexPrint): string[] {
  const out: string[] = [''];
  /** Puts a block at its line, and returns the line after it. */
  const put = (b: CodexBlock, pad: string): number => {
    let n = b.n;
    const add = (x: string, first: string, more = first): void => { x.split('\n').forEach((l, k) => { out[n++] = pad + (k ? more : first) + l; }); };
    switch (b.t) {
      case 'h': add(b.x, `${'#'.repeat(b.l)} `); break;
      case 'hr': add('---', ''); break;
      case 'p': add(b.x, ''); break;
      case 'q': add(b.x, '> '); break;
      case 'table':
        for (const r of [b.h, null, ...b.r]) add(r ? `| ${r.join(' | ')} |` : `|${b.a.map((a) => ({ l: '---', r: '---:', c: ':---:' })[a]).join('|')}|`, '');
        break;
      default:
        b.i.forEach((it, k) => {
          const mark = b.t === 'ul' ? '- ' : `${(b.s ?? 1) + k}. `, under = ' '.repeat(mark.length);
          add(typeof it === 'string' ? it : it.x, mark, under);
          if (typeof it !== 'string') for (const sub of it.b) n = Math.max(n, put(sub, pad + under));
        });
    }
    return n;
  };
  for (const b of codex) put(b, '');
  for (const [n, x] of print) out[n] = x;
  return Array.from(out, (x) => x ?? '');
}

/** What the codex says at a place: its lines, or its one line without the mark of the list. */
function textAt(lines: string[], x: Placed): string | undefined {
  if (x.lines) return (x.parts ?? [x.lines]).map(([a, b]) => lines.slice(a, b + 1).join('\n')).join('\n\n');
  return x.line === undefined ? undefined : lines[x.line]?.replace(/^\s*(?:- |\d+\. )/, '');
}
/** Every wholly italic paragraph at a place, without its asterisks. */
function flavourAt(codex: CodexBlock[], x: Placed): string | undefined {
  const out: string[] = [];
  for (const [a, b] of x.lines ? (x.parts ?? [x.lines]) : []) {
    let lo = 0, hi = codex.length;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (codex[mid].n < a) lo = mid + 1; else hi = mid; }
    for (; lo < codex.length && codex[lo].n <= b; lo++) {
      const p = codex[lo];
      if (p.t === 'p' && p.n + p.x.split('\n').length - 1 <= b && isFlavour(p.x)) out.push(plain(p.x));
    }
  }
  return out.length ? out.join('\n\n') : undefined;
}

/* ------------------------------------------------------------------ the data */

type Dropped<T> = T extends MultiAttack ? never : T extends { id: string; lines: [number, number]; text: string } ? 'text' | 'flavour' : T extends { id: string; line: number; text: string } ? 'text' : never;
/** A generated thing as the game has it: without the text and the flavour that the codex holds. Use textOf() and flavourOf(). */
export type Lean<T> = T extends string | number | boolean | null | undefined ? T
  : T extends readonly unknown[] ? { [K in keyof T]: Lean<T[K]> }
  : { [K in keyof T as Exclude<K, Dropped<T>>]: Lean<T[K]> };
/** Every generated file but the codex, by its name without '.json'. */
export type Data = Lean<Omit<Generated, 'codex'>>;

/** Drops each text and flavour that the codex gives back exactly. Multi-Attacks keep theirs, because the engine reads it. */
export function leanOf({ codex, ...rest }: Generated): Data {
  const lines = linesOf(codex, rest['codex-print']);
  const walk = (x: unknown): unknown => {
    if (Array.isArray(x)) return x.map(walk);
    if (!x || typeof x !== 'object') return x;
    const e = x as Placed & { text?: string; flavour?: string };
    const placed = typeof e.id === 'string' && !('seq' in e);
    return Object.fromEntries(Object.entries(x).flatMap(([k, v]) =>
      (placed && ((k === 'text' && v === textAt(lines, e)) || (k === 'flavour' && v === flavourAt(codex, e))) ? [] : [[k, walk(v)]])));
  };
  return walk(rest) as Data;
}

/** Entries of one kind, in the printed order. */
export interface Table<T> {
  readonly all: readonly T[];
  /** Throws if there is no such entry. */
  get(id: string): T;
  find(id: string): T | undefined;
  has(id: string): boolean;
}
type Camel<S extends string> = S extends `${infer A}-${infer B}` ? `${A}${Capitalize<Camel<B>>}` : S;
/** Each file under its name in camel case: a table by id if its rows have ids, and otherwise the file as it is. */
type Tables = { readonly [K in keyof Data as Camel<K>]: Data[K] extends (infer E)[] ? (E extends { id: string } ? Table<E> : readonly E[]) : Data[K] };

export type Db = Tables & {
  /** The files by name, for the adapter of the engine. */
  readonly raw: Data;
  /** Empty in a worker that was not given the codex. */
  readonly codex: readonly CodexBlock[];
  /** Any entry, or part of one, by its id. Not the boards, which have the ids of their scenarios. Throws if there is none. */
  entry(id: string): Placed & { name?: string };
  /** Exact Markdown of an entry (its blank lines and list marks included), or of a part of one (without its list mark). */
  textOf(x: Placed): string;
  /** Flavour of an entry, without asterisks. */
  flavourOf(x: Placed): string | undefined;
};

function table<T extends { id: string }>(kind: string, all: readonly T[]): Table<T> {
  const by = new Map(all.map((x) => [x.id, x]));
  if (by.size !== all.length) throw new Error(`Two entries of ${kind} have the same id`);
  return { all, find: (id) => by.get(id), has: (id) => by.has(id), get: (id) => by.get(id) ?? no(`${kind} "${id}"`) };
}
const no = (what: string): never => { throw new Error(`No ${what}`); };
const hasIds = (v: unknown): v is { id: string }[] => Array.isArray(v) && v.length > 0 && v.every((x) => typeof x?.id === 'string');

/** Makes the Db from decoded payloads. Without the codex, textOf() and flavourOf() throw for what the codex holds. */
export function openDb(raw: Data, codex: readonly CodexBlock[] = []): Db {
  const blocks = codex as CodexBlock[];
  const files = Object.fromEntries(Object.entries(raw).map(([k, v]) => [k.replace(/-(\w)/g, (_, c: string) => c.toUpperCase()), hasIds(v) ? table<{ id: string }>(k, v) : v]));
  let lines: string[] | undefined, ids: Map<string, Placed> | undefined;
  const book = (): string[] => (lines ??= blocks.length ? linesOf(blocks, raw['codex-print']) : no('codex in this Db'));
  const index = (): Map<string, Placed> => {
    const out = new Map<string, Placed>();
    const walk = (x: unknown): void => {
      if (!x || typeof x !== 'object') return;
      const e = x as Placed;
      if (typeof e.id === 'string' && (e.lines || e.line !== undefined)) {
        // A changed bestiary Monster (`base`) repeats the parts that it keeps, with their ids.
        const was = out.get(e.id);
        if (was && was.line !== e.line) throw new Error(`Two entries have the id "${e.id}"`);
        if (!was) out.set(e.id, e);
      }
      for (const v of Object.values(x)) walk(v);
    };
    for (const [k, v] of Object.entries(raw)) if (k !== 'maps') walk(v);
    return out;
  };
  return {
    ...files, raw, codex,
    entry: (id: string) => (ids ??= index()).get(id) ?? no(`entry "${id}"`),
    textOf: (x: Placed & { text?: string }) => x.text ?? textAt(book(), x) ?? no(`text of "${x.id}"`),
    flavourOf: (x: Placed & { flavour?: string }) => x.flavour ?? (book(), flavourAt(blocks, x)),
  } as unknown as Db;
}

/* ------------------------------------------------------------------- loading */

/** Undoes `pack` of extract/bundle.ts: base64, then gzip, then JSON. */
export async function unpack<T>(b64: string): Promise<T> {
  // A plain loop: Uint8Array.from() with a function takes many times as long.
  const text = atob(b64.trim()), bytes = new Uint8Array(text.length);
  for (let i = 0; i < bytes.length; i++) bytes[i] = text.charCodeAt(i);
  // Written straight into the stream: WebKit does not let a worker of a page from disk read a Blob.
  const zip = new DecompressionStream('gzip'), w = zip.writable.getWriter(), out = new Response(zip.readable).json() as Promise<T>;
  // A payload that is broken is told of once, by what reads it.
  void w.write(bytes).catch(() => {}); void w.close().catch(() => {});
  return await out;
}

/** Payloads as printed in the page. A worker may do without the codex. */
export interface Payloads { data: string; codex?: string }
/**
 * Loads the Db: from the payloads given (a worker), from those in the page (#hs-data and #hs-codex), or, under Node, from
 * data/generated/. All three give the same data.
 */
export async function loadDb(from?: Payloads): Promise<Db> {
  if (!from && typeof document !== 'undefined') {
    const read = (id: string): string => document.getElementById(id)?.textContent ?? no(`payload #${id} in this page`);
    from = { data: read('hs-data'), codex: read('hs-codex') };
  }
  if (from) {
    const [data, codex] = await Promise.all([unpack<Data>(from.data), from.codex ? unpack<CodexBlock[]>(from.codex) : []]);
    return openDb(data, codex);
  }
  // Not a plain string in import(), so that the browser bundle leaves the extractor out.
  const node = '../../extract/bundle.ts';
  const { readGenerated } = await import(/* @vite-ignore */ node) as typeof import('../../extract/bundle.ts');
  const all = readGenerated();
  return openDb(leanOf(all), all.codex);
}
