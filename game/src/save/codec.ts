// Saved games as text. Pure: no browser calls, so that tests and tools can read a save too.
// A record is JSON with typed arrays spelled out, a checksum over that text, a schema version, and a sequence number.

/** Version of what the game puts into a save. Raise it with a migration below whenever the shape changes. */
export const SCHEMA = 1;
/** One step for each version: MIGRATE[1] turns a version 1 body into version 2. */
export const MIGRATE: Record<number, (body: any) => any> = {};

const ARRAYS = { Int8Array, Uint8Array, Uint8ClampedArray, Int16Array, Uint16Array, Int32Array, Uint32Array, Float32Array, Float64Array } as const;
type ArrayName = keyof typeof ARRAYS;
const TAG = '$ta';

function toBase64(b: Uint8Array): string {
  let s = '';
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
  return btoa(s);
}
function fromBase64(t: string): Uint8Array<ArrayBuffer> {
  const s = atob(t), out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}
/** Runs of the same number, which is most of a map, become [value, count] pairs. Little-endian whatever the device. */
export function encode(x: unknown): string {
  return JSON.stringify(x, (_, v) => {
    if (!ArrayBuffer.isView(v) || v instanceof DataView) return v;
    const a = v as unknown as ArrayLike<number> & { constructor: { name: string }; length: number }, name = Object.keys(ARRAYS).find((k) => v instanceof ARRAYS[k as ArrayName])!;
    const runs: number[] = [];
    for (let i = 0; i < a.length;) { let j = i + 1; while (j < a.length && Object.is(a[j], a[i])) j++; runs.push(a[i], j - i); i = j; }
    // Fractions keep every bit, -0 included, as bytes.
    if (name[0] === 'F') return { [TAG]: name, b: toBase64(new Uint8Array(v.buffer, v.byteOffset, v.byteLength)) };
    if (runs.length < a.length) return { [TAG]: name, n: a.length, r: runs };
    return { [TAG]: name, n: a.length, v: Array.from(a) };
  });
}
export function decode<T>(text: string): T {
  return JSON.parse(text, (_, v) => {
    if (!v || typeof v !== 'object' || !(TAG in v)) return v;
    const C = ARRAYS[v[TAG] as ArrayName];
    if (!C) throw new Error('This save holds something that this version cannot read.');
    if (v.b !== undefined) return new C(fromBase64(v.b as string).buffer);
    if (v.v) return C.from(v.v as number[]);
    const out = new C(v.n as number), r = v.r as number[];
    for (let i = 0, at = 0; i < r.length; i += 2) { out.fill(r[i], at, at + r[i + 1]); at += r[i + 1]; }
    return out;
  }) as T;
}

/** 64 bits of a mixing hash (cyrb53's idea, both halves kept). It finds damage; it is not a lock. */
export function checksum(s: string): string {
  let a = 0xdeadbeef, b = 0x41c6ce57;
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (b >>> 0).toString(16).padStart(8, '0') + (a >>> 0).toString(16).padStart(8, '0');
}

/** What a list of saves shows without reading the saves. */
export interface Meta {
  id: string;
  /** 'battle' and 'campaign' are games. 'roster' holds Heroes. */
  kind: 'battle' | 'campaign' | 'roster';
  name: string;
  /** One plain line: 'Round 3 of 5, Greenmark'. */
  note: string;
  /** Milliseconds since 1970. */
  at: number;
  auto?: boolean;
  /** The game is finished: do not offer to continue it. */
  done?: boolean;
}
export interface Rec { v: number; seq: number; sum: string; meta: Meta; body: string }

const sumOf = (r: Omit<Rec, 'sum'>): string => checksum(`${r.v}|${r.seq}|${JSON.stringify(r.meta)}|${r.body}`);
export function seal(meta: Meta, data: unknown, seq: number): Rec {
  const r = { v: SCHEMA, seq, meta, body: encode(data) };
  return { ...r, sum: sumOf(r) };
}
export type Bad = 'damaged' | 'newer' | 'empty';
export const sound = (r: Rec | null | undefined): r is Rec => !!r && typeof r.body === 'string' && !!r.meta && r.sum === sumOf(r);
/** Reads a record. The caller tries the other slot if this says why it cannot. */
export function unseal<T>(r: Rec | null | undefined): { data: T; meta: Meta } | { bad: Bad } {
  if (!r) return { bad: 'empty' };
  if (!sound(r)) return { bad: 'damaged' };
  if (r.v > SCHEMA) return { bad: 'newer' };
  try {
    let data = decode<any>(r.body);
    for (let v = r.v; v < SCHEMA; v++) { const up = MIGRATE[v]; if (!up) return { bad: 'damaged' }; data = up(data); }
    return { data: data as T, meta: r.meta };
  } catch { return { bad: 'damaged' }; }
}
/** The newer sound record of two, and the slot that the next save goes to: never over the only good one. */
export function choose(a: Rec | null | undefined, b: Rec | null | undefined): { best: Rec | null; next: 0 | 1; seq: number } {
  const A = sound(a) ? a : null, B = sound(b) ? b : null, best = A && B ? (A.seq >= B.seq ? A : B) : A ?? B;
  return { best, next: best === A && A ? 1 : 0, seq: Math.max(A?.seq ?? 0, B?.seq ?? 0) + 1 };
}

/* ------------------------------------------------------------------- files */

const HEAD = 'HERALDRY1';
/** A save as a file or a code to copy: one line that names the game, then gzip in base64. */
export async function toFile(rs: Rec[]): Promise<string> {
  const zip = new Blob([JSON.stringify(rs)]).stream().pipeThrough(new CompressionStream('gzip'));
  const b = new Uint8Array(await new Response(zip).arrayBuffer()), t = toBase64(b);
  return `${HEAD} ${checksum(t)}\n${(t.match(/.{1,100}/g) ?? []).join('\n')}\n`;
}
export async function fromFile(text: string): Promise<Rec[]> {
  const t = text.trim(), m = /^HERALDRY(\d+)\s+([0-9a-f]{16})\s+([\s\S]+)$/.exec(t);
  if (!m) throw new Error('This is not a Heraldry Skirmish save.');
  if (m[1] !== '1') throw new Error('This save was made by a newer version of the game.');
  const body = m[3].replace(/\s+/g, '');
  if (checksum(body) !== m[2]) throw new Error('This save is damaged or not complete.');
  const rs = (await new Response(new Blob([fromBase64(body)]).stream().pipeThrough(new DecompressionStream('gzip'))).json()) as Rec[];
  if (!Array.isArray(rs) || !rs.length || !rs.every(sound)) throw new Error('This save is damaged or not complete.');
  if (rs.some((r) => r.v > SCHEMA)) throw new Error('This save was made by a newer version of the game.');
  return rs;
}
/** 'heraldry-the-dust-company-2026-12-25.txt' */
export function fileName(m: Meta): string {
  const s = m.name.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'save';
  return `heraldry-${s.slice(0, 40)}-${new Date(m.at).toISOString().slice(0, 10)}.txt`;
}
