// npm run art: packs the approved ink art into one base64 payload, .cache/art.b64, and writes data/art/index.json and
// data/art/furniture.json.
//   --only ART-MON,MARK-  encode these ids alone (for trying settings); writes no payload
//   --jobs n              encoder processes at once (default 3)
// Each picture is reduced to one bit (two in a few) for each point, and packed as src/ui/ink.ts reads it. The reduced ones are kept as WebP in .cache/art/, keyed by
// their source and settings, so that a second run takes seconds.
import sharp, { type Region } from 'sharp';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { writeFurniture } from './furniture.ts';
import { writeIndex } from './index.ts';
import { learn, pack, type Ink } from './ink.ts';
import { NEAR, TOKENS } from './tokens.ts';
import { CACHE, GAME, INK, REPO, inkIds, inkMask, joinPayload, pool, quantize, readPicture, type Crop, type Mask, type Packed } from './lib.ts';

// The brief asks for 10.4 MB of art. The tailpieces took it to 10.9, and a portrait for everybody who stands on the map to 13.
// The page as a whole must stay under 16.5 MB (tools/build.ts), and everything but the art is 3.2.
const BUDGET = 13.2e6, LIMIT = 13.3e6, COUNT = 346;
const VERSION = 5; // raise it when quantize() or the encoder settings change

interface Settings { long: number; levels: number }
/** Long side in pixels. Chapter openers give way first (docs/BRIEF.md, section 15), then backgrounds. Tailpieces are the large pictures of the briefings, and look coarse below this. */
function settings(id: string): Settings {
  const long = /^ART-CH\d/.test(id) ? 640 : id.startsWith('ART-BAC-') ? 704 : 768;
  return { long, levels: GREY.includes(id) ? 4 : 2 };
}
/** Pictures that one bit does not serve at this size, by eye: the weave of a cloth, a whole town, and faces in half shadow. They get four ink levels. */
const GREY = ['ART-ITE-7-8-MELEE-WEAPONS', 'ART-BAS-GREYTHORN', 'ART-END-WHAT-IS-HERALDRY-SKIRMISH'];

interface Source { id: string; key: string; mask: () => Promise<Mask>; levels: number }

/** The approved ink pictures. */
function pictures(): Source[] {
  const ids = inkIds();
  if (ids.length !== COUNT) throw new Error(`${ids.length} pictures in assets/art/ink, not ${COUNT}`);
  return ids.map((id) => {
    const src = readPicture(join(INK, `${id}.png`)), s = settings(id);
    return { id, key: keyOf(src, s), levels: s.levels, mask: () => inkMask(src, s.long) };
  });
}

/**
 * Portraits of their own for pictures whose crop is too small, as packed, for a large piece on the map: the crop's square,
 * cut from the full-size original, or the drawing that shows the same creature from nearer by. crop() in src/ui/assets.ts prefers them.
 */
function faces(): Source[] {
  const crops = JSON.parse(readFileSync(join(GAME, 'data/art/crops.json'), 'utf8')) as Record<string, Crop>;
  for (const id of Object.keys(NEAR)) if (!crops[id]) throw new Error(`${id} has a drawing from nearer by, and no crop`);
  return Object.entries(crops).filter(([id, c]) => NEAR[id] || 2 * c.r * settings(id).long < FACE_BELOW).map(([id, own]) => {
    const near = NEAR[id], c = near?.c ?? own, src = readPicture(near ? join(GAME, 'art/tokens', `${near.file}.png`) : join(INK, `${id}.png`)), side = near ? OWN : FACE;
    return { id: `FACE-${id.slice(4)}`, key: keyOf(src, { c, side, levels: 2 }), levels: 2, mask: () => square(src, c, side) };
  });
}
/** The square around a crop circle, cut from a full-size drawing. */
async function square(src: Buffer, c: Crop, side: number): Promise<Mask> {
  const { data, info } = await sharp(src).ensureAlpha().extractChannel('alpha').raw().toBuffer({ resolveWithObject: true });
  const R = Math.round(c.r * Math.max(info.width, info.height));
  const wide = await sharp(data, { raw: info }).extend({ top: R, bottom: R, left: R, right: R, background: '#000' }).extractChannel(0).png().toBuffer();
  const a = await sharp(wide).extract({ left: Math.round(c.cx * info.width), top: Math.round(c.cy * info.height), width: 2 * R, height: 2 * R })
    .resize(side, side, { kernel: 'lanczos3' }).extractChannel(0).raw().toBuffer();
  return { a, w: side, h: side };
}
/** They are pure black, like the pictures they belong to: more points say more than more greys. */
const FACE = 288, FACE_BELOW = 250;

/**
 * The pictures of tokens.ts: a drawing of its own as its crop shows it, and a part of a larger picture only where the picture, as packed,
 * has too few pixels for it. The others are drawn from the picture itself.
 */
function tokens(): Source[] {
  return TOKENS.filter((t) => t.file || 2 * t.c.r * settings(t.from!).long < FACE_BELOW).map((t) => {
    const src = readPicture(t.file ? join(GAME, 'art/tokens', `${t.file}.png`) : join(INK, `${t.from}.png`)), side = t.file ? OWN : FACE;
    return { id: t.id, key: keyOf(src, { c: t.c, side, levels: 2 }), levels: 2, mask: () => square(src, t.c, side) };
  });
}
const OWN = 336;

/** The owner's cover in two parts (its lettering, and its framed scene), so that a title screen can stack or part them. */
function cover(): Source[] {
  const src = readPicture(join(REPO, 'assets/art/cover/front.png'));
  const part = (id: string, long: number, levels: number, box: Region, clear?: { x: [number, number]; y: number }): Source => ({
    id, key: keyOf(src, { long, levels, box, clear }), levels,
    mask: async () => {
      const { data, info } = await sharp(src).ensureAlpha().extractChannel('alpha').extract(box).raw().toBuffer({ resolveWithObject: true });
      if (clear) for (let y = 0; y < clear.y; y++) data.fill(0, y * info.width + clear.x[0], y * info.width + clear.x[1]);
      const out = await sharp(data, { raw: { width: info.width, height: info.height, channels: 1 } })
        .resize(long, long, { fit: 'inside', kernel: 'lanczos3' }).extractChannel(0).raw().toBuffer({ resolveWithObject: true });
      return { a: out.data, w: out.info.width, h: out.info.height };
    },
  });
  return [
    part('COVER-WORDMARK', 1024, 4, { left: 300, top: 30, width: 2136, height: 660 }),
    // The subtitle's descenders reach into the first rows of the frame, between the two skulls.
    part('COVER-SCENE', 1152, 2, { left: 60, top: 820, width: 2616, height: 2645 }, { x: [180, 2434], y: 14 }),
  ];
}

/** The approved marks: chapter arms, castle logo, coin, and the press device. Four ink levels, as they are shown small. */
function marks(): Source[] {
  const dir = join(REPO, 'typst/templates/marks/cream');
  const svg = (id: string, file: string, long: number): Source => {
    const text = readFileSync(join(dir, file), 'utf8');
    // Each file is a paper silhouette under the ink. Only the ink is packed.
    const ink = text.replace(/<path\b[^>]*fill="#(?!000000|000")[0-9a-fA-F]{3,6}"[^>]*\/>/g, '');
    if (ink === text || !/<path/.test(ink)) throw new Error(`${file}: cannot tell the ink from the paper`);
    return { id, key: keyOf(Buffer.from(ink), { long, levels: 4 }), levels: 4, mask: async () => inkMask(await sharp(Buffer.from(ink), { density: 72 }).png().toBuffer(), long) };
  };
  const press = readPicture(join(REPO, 'assets/art/brand/escutcheon-press-logo.png'));
  return [
    ...Array.from({ length: 15 }, (_, i) => svg(`MARK-ARMS-${String(i + 1).padStart(2, '0')}`, `arms-${String(i + 1).padStart(2, '0')}.svg`, 288)),
    svg('MARK-LOGO', 'logo.svg', 512),
    svg('MARK-COIN', 'coin.svg', 144),
    { id: 'MARK-PRESS', key: keyOf(press, { long: 448, levels: 4 }), levels: 4, mask: () => inkMask(press, 448) },
  ];
}

function keyOf(src: Buffer, opts: object): string {
  return createHash('sha256').update(src).update(JSON.stringify([VERSION, opts])).digest('hex').slice(0, 20);
}

async function encode(s: Source): Promise<Buffer> {
  const m = await quantize(await s.mask(), s.levels);
  const rgba = Buffer.alloc(m.w * m.h * 4);
  for (let i = 0; i < m.a.length; i++) rgba[i * 4 + 3] = m.a[i];
  return sharp(rgba, { raw: { width: m.w, height: m.h, channels: 4 } }).webp({ lossless: true, quality: 100, effort: 6 }).toBuffer();
}

const flag = (n: string): string | undefined => { const i = process.argv.indexOf(n); return i < 0 ? undefined : process.argv[i + 1]; };
const only = flag('--only')?.split(',');
const dir = join(CACHE, 'art'), keyFile = join(dir, 'keys.json');
mkdirSync(dir, { recursive: true });
const keys = (existsSync(keyFile) ? JSON.parse(readFileSync(keyFile, 'utf8')) : {}) as Record<string, string>;
sharp.concurrency(1);

const sources = [...cover(), ...marks(), ...faces(), ...tokens(), ...pictures()].filter((s) => !only || only.some((p) => s.id.startsWith(p)));
let made = 0;
const inks = await pool(sources, Number(flag('--jobs') ?? 3), async (s): Promise<Ink & { id: string }> => {
  const file = join(dir, `${s.id}.webp`);
  let data: Buffer;
  if (keys[s.id] === s.key && existsSync(file)) data = readFileSync(file);
  else {
    data = await encode(s);
    writeFileSync(file, data);
    keys[s.id] = s.key;
    if (++made % 20 === 0) { writeFileSync(keyFile, JSON.stringify(keys)); console.log(`  ${made} encoded`); }
  }
  const { data: a, info } = await sharp(data).ensureAlpha().extractChannel('alpha').raw().toBuffer({ resolveWithObject: true });
  for (let i = 0; i < a.length; i++) a[i] = Math.round((a[i] * (s.levels - 1)) / 255);
  return { id: s.id, w: info.width, h: info.height, planes: s.levels > 2 ? 2 : 1, a };
});
writeFileSync(keyFile, JSON.stringify(keys));
const lore = learn(inks), packed = inks.map((m): Packed => ({ id: m.id, w: m.w, h: m.h, planes: m.planes, data: pack(m, lore) }));

const groups: Record<string, { n: number; kb: number }> = {};
for (const p of packed) {
  const g = (groups[p.id.replace(/^(ART-[A-Z]+|[A-Z]+).*$/, '$1')] ??= { n: 0, kb: 0 });
  g.n++;
  g.kb += (p.data.length * 4) / 3000;
}
for (const g of Object.values(groups)) g.kb = Math.round(g.kb);
if (only) console.log(JSON.stringify({ made, groups }));
else {
  const b64 = joinPayload(packed, lore).toString('base64');
  writeFileSync(join(CACHE, 'art.b64'), b64);
  writeIndex(new Map(packed.map((p) => [p.id, [p.w, p.h]])));
  writeFurniture();
  console.log(JSON.stringify({ file: '.cache/art.b64', pictures: packed.length, made, mb: +(b64.length / 1e6).toFixed(3), budget: BUDGET / 1e6, groups }));
  if (b64.length > LIMIT) { console.error(`FAIL: the art payload is over the ${LIMIT / 1e6} MB hard limit`); process.exit(1); }
  if (b64.length > BUDGET) console.warn(`WARNING: the art payload is over its ${BUDGET / 1e6} MB budget`);
}
