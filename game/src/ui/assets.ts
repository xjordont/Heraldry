// The book's ink art, decoded when it is needed. tools/art/pack.ts writes the payload, whose format is documented in
// tools/art/lib.ts, and data/art/. Every picture is black ink on clear ground: lay it on the page's cream.
import { signal } from '@preact/signals';
import CROPS from '../../data/art/crops.json' with { type: 'json' };
import FURNITURE from '../../data/art/furniture.json' with { type: 'json' };
import INDEX from '../../data/art/index.json' with { type: 'json' };
import { NEAR, unpack } from './ink.ts';

export interface ArtMeta {
  id: string;
  /** Size in pixels. */
  w: number;
  h: number;
  kind: 'monster' | 'hero' | 'class' | 'ancestry' | 'background' | 'scenario' | 'climate' | 'bastion' | 'stronghold' | 'tradition' | 'world' | 'item' | 'chapter' | 'tailpiece' | 'cover' | 'mark' | 'portrait' | 'token';
  /** What the book calls it. */
  name: string;
  /** What the picture shows, for `alt`. It is not rules or flavour text, so never print it as such. */
  alt: string;
  /** Game entries it belongs to: 'mon.dire-wolf', 'scn.mire-3', 'pow.arcane.tier-2', or a codex anchor, '#the-mire'. */
  entries: string[];
  /** A token that is part of a larger picture: that picture, whose size `w` and `h` are, and the circle in it. */
  of?: string;
  c?: { cx: number; cy: number; r: number };
}
/** The circle that frames a head or the most telling part of a picture, and where to find the square around it. */
export interface ArtCrop {
  /** Centre, as fractions of the picture's width and height. */
  cx: number;
  cy: number;
  /** Radius, as a fraction of the longer side. */
  r: number;
  /** The picture to draw the square from: this one, or a finer portrait cut from it. */
  art: string;
  /** Left, top, and side of the square in the pixels of `art`. It may reach past the edge, where there is only paper. */
  x: number;
  y: number;
  s: number;
}
/** A small vector ornament. `ink` is a filled path. `cut` is a line drawn over it in paper. `stretch`: may be stretched sideways. */
export interface Ornament { box: [x: number, y: number, w: number, h: number]; ink: string; cut?: { d: string; w: number }; stretch?: true }
export type OrnamentName = keyof typeof FURNITURE;

const META = new Map((INDEX.pictures as ArtMeta[]).map((p) => [p.id, p]));
const BY_ENTRY = new Map<string, string>(INDEX.loans.map((l) => [l.entry, l.art]));
for (const p of META.values()) for (const e of p.entries) BY_ENTRY.set(e, p.id);

export const artMeta = (id: string): ArtMeta | undefined => META.get(id);
export const ornament = (name: OrnamentName): Ornament => FURNITURE[name] as unknown as Ornament;

/** The picture of a game entry, or of the entry that a path is inside: 'mon.dire-wolf.takedown#on.0' gives the Dire Wolf. */
export function artFor(entry: string): string | undefined {
  let id = entry.startsWith('#') ? entry : entry.split('#')[0];
  while (id) {
    const hit = BY_ENTRY.get(id);
    if (hit) return hit;
    id = id.slice(0, Math.max(0, id.lastIndexOf('.')));
  }
  // The weather and the Journeys of a Climate have no picture of their own: they happen in its country.
  const land = /^(?:wea|jny)\.([a-z-]+)/.exec(entry);
  return land ? BY_ENTRY.get(`cli.${land[1]}`) : undefined;
}

/**
 * How to frame a picture as a portrait: `const c = crop(id); g.drawImage(await art(c.art), c.x, c.y, c.s, c.s, x, y, d, d)`.
 * A picture with no crop of its own gets the largest circle at its centre.
 */
export function crop(id: string): ArtCrop {
  const m = META.get(id);
  if (!m) throw new Error(`no picture ${id}`);
  const long = Math.max(m.w, m.h), c = m.c ?? (CROPS as Record<string, { cx: number; cy: number; r: number }>)[id] ?? { cx: 0.5, cy: 0.5, r: Math.min(m.w, m.h) / long / 2 };
  const face = m.kind === 'token' ? undefined : META.get(`FACE-${id.slice(4)}`);
  if (face) return { ...c, art: face.id, x: 0, y: 0, s: face.w };
  return { ...c, art: m.of ?? id, x: c.cx * m.w - c.r * long, y: c.cy * m.h - c.r * long, s: 2 * c.r * long };
}

/** The browser's own decoder, many times faster. Safari 17.4 and Firefox before 133 have none. */
const native = (Uint8Array as unknown as { fromBase64?: (text: string) => Uint8Array<ArrayBuffer> }).fromBase64;
/** Bytes `at` to `at + n` of base64 text. `at` is a multiple of 3. */
function slice(text: string, at: number, n: number): Uint8Array<ArrayBuffer> {
  const from = (at / 3) * 4, part = text.slice(from, from + Math.ceil(n / 3) * 4);
  if (native) return native.call(Uint8Array, part).subarray(0, n);
  const s = atob(part), out = new Uint8Array(n);
  for (let i = 0; i < n; i++) out[i] = s.charCodeAt(i);
  return out;
}
/** Reads the head of a payload. Returns one picture on request, as a PNG. */
export function openArt(text: string): (id: string) => Uint8Array<ArrayBuffer> | undefined {
  const head = slice(text, 0, 8);
  if (String.fromCharCode(...head.subarray(0, 4)) !== 'HSA2') throw new Error('the art payload is damaged');
  const list = 8 + new DataView(head.buffer).getUint32(4, true), size = list + 2 * NEAR, all = slice(text, 0, size), known = new DataView(all.buffer, all.byteOffset + list);
  const rows = JSON.parse(new TextDecoder().decode(all.subarray(8, list))) as [id: string, w: number, h: number, at: number, n: number, planes: number][];
  const lore = Uint16Array.from({ length: NEAR }, (_, i) => known.getUint16(2 * i, true)), at = new Map(rows.map((r) => [r[0], r]));
  return (id) => { const r = at.get(id); return r && unpack(slice(text, size + r[3], r[4]), r[1], r[2], r[5], lore); };
}

/** True once the payload has been read. Components that call artUrl() in their render draw again when it changes. */
export const artReady = signal(false);
let open: ((id: string) => Uint8Array<ArrayBuffer> | undefined) | undefined;
let loading: Promise<void> | undefined;

/** Reads the payload's text out of the page, once. The payload stands last in the file, so this waits for the parser. */
function load(): Promise<void> {
  return (loading ??= (async () => {
    if (document.readyState === 'loading') await new Promise((done) => document.addEventListener('DOMContentLoaded', done, { once: true }));
    const node = document.getElementById('hs-art');
    if (!node) return;
    open = openArt(node.textContent!);
    node.remove(); // or the page would hold the 10 MB twice
    artReady.value = true;
  })());
}
const blobOf = (bytes: Uint8Array<ArrayBuffer>): Blob => new Blob([bytes], { type: 'image/png' });

/** Decoded pictures, least recently used first. `bytes` counts those still being decoded. */
const live = new Map<string, { bmp?: ImageBitmap; wait: Promise<ImageBitmap>; bytes: number; used: number }>();
const TARGET = 64e6, HARD = 96e6, HOLD = 2000;
let bytes = 0;

let timer: ReturnType<typeof setTimeout> | undefined;

/** Closes the oldest pictures: down to the target, except those used in the last two seconds, which only the hard limit takes. */
function trim(): void {
  const now = performance.now();
  for (const [id, e] of live) {
    if (bytes <= TARGET || (bytes <= HARD && now - e.used < HOLD)) break;
    if (!e.bmp) continue;
    e.bmp.close();
    bytes -= e.bytes;
    live.delete(id);
  }
  if (bytes > TARGET) timer ??= setTimeout(() => { timer = undefined; trim(); }, HOLD);
}

/**
 * A picture for a canvas. Draw it at once and do not keep it: the cache closes pictures that it drops. Ask again each
 * time, which costs nothing while it is cached. It holds about 40 whole pictures at most, so draw each one of a long list as it
 * comes, not after a Promise.all of them.
 */
export function art(id: string): Promise<ImageBitmap> {
  const now = performance.now(), had = live.get(id);
  if (had) {
    live.delete(id);
    live.set(id, had);
    had.used = now;
    return had.wait;
  }
  const m = META.get(id);
  if (!m) return Promise.reject(new Error(`no picture ${id}`));
  const e = { wait: decode(id), bytes: m.w * m.h * 4, used: now } as { bmp?: ImageBitmap; wait: Promise<ImageBitmap>; bytes: number; used: number };
  live.set(id, e);
  bytes += e.bytes;
  trim();
  e.wait.then((bmp) => { e.bmp = bmp; e.used = performance.now(); }, () => { live.delete(id); bytes -= e.bytes; });
  return e.wait;
}
/** Pictures decode four at a time, so that a burst of requests does not land on the main thread in one block. */
const LANES = 4;
let busy = 0;
const queue: (() => void)[] = [];
async function decode(id: string): Promise<ImageBitmap> {
  await load();
  if (busy < LANES) busy++;
  else await new Promise<void>((go) => queue.push(go));
  try {
    const data = open?.(id);
    if (!data) throw new Error(`the page holds no picture ${id}`);
    return await createImageBitmap(blobOf(data));
  } finally {
    const next = queue.shift();
    if (next) next();
    else busy--;
  }
}

/** Blob URLs, least recently used first. They hold about 50 kB each, and there is room for the longest page. */
const urls = new Map<string, { url: string; bytes: number }>();
const URL_LIMIT = 12e6;
let urlBytes = 0;

/** The `src` of a picture for an <img>. Empty until the payload has been read, or if there is no such picture. Call it in every render. */
export function artUrl(id: string): string {
  if (!artReady.value) { void load(); return ''; }
  let u = urls.get(id);
  if (u) urls.delete(id);
  else {
    const data = open!(id);
    if (!data) return '';
    u = { url: URL.createObjectURL(blobOf(data)), bytes: data.length };
    urlBytes += u.bytes;
  }
  urls.set(id, u);
  for (const [old, o] of urls) {
    if (urlBytes <= URL_LIMIT) break;
    URL.revokeObjectURL(o.url);
    urlBytes -= o.bytes;
    urls.delete(old);
  }
  return u.url;
}
