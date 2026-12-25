// Contact sheets for checking pictures by eye. Writes PNG files to .cache/sheets/.
//   node tools/art/sheet.ts grid ART-MON 360  pictures with a grid of tenths, for setting crop circles
//   node tools/art/sheet.ts crops ART-MON     every crop circle at 40, 64, and 96 pixels
//   node tools/art/sheet.ts pack ART-MON 480  pictures as packed, at a given width
import sharp, { type OverlayOptions } from 'sharp';
import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { CACHE, GAME, INK, inkIds, readPicture, type Crop } from './lib.ts';

const [mode = 'grid', want = 'ART-MON', arg] = process.argv.slice(2);
const out = join(CACHE, 'sheets');
mkdirSync(out, { recursive: true });
const pats = want.split(',');
const ids = inkIds().filter((id) => pats.some((p) => id.startsWith(p)));
const CREAM = '#FCFAF5';
const esc = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
const svg = (w: number, h: number, body: string): Buffer => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">${body}</svg>`);
const packed = (id: string): Buffer => readFileSync(join(CACHE, 'art', `${id}.webp`));

async function write(name: string, w: number, h: number, tiles: OverlayOptions[]): Promise<void> {
  const file = join(out, `${name}.png`);
  await sharp({ create: { width: w, height: h, channels: 3, background: CREAM } }).composite(tiles).png().toFile(file);
  console.log(file);
}

if (mode === 'grid') {
  const C = Number(arg ?? 360), G = 24, cols = Math.max(1, Math.floor(1560 / (C + G))), rows = Math.max(1, Math.floor(1200 / (C + G))), per = cols * rows;
  for (let s = 0; s * per < ids.length; s++) {
    const tiles: OverlayOptions[] = [];
    let over = '';
    for (const [i, id] of ids.slice(s * per, (s + 1) * per).entries()) {
      const x = (i % cols) * (C + G) + G, y = Math.floor(i / cols) * (C + G) + G;
      const { data, info } = await sharp(readPicture(join(INK, `${id}.png`))).resize(C, C, { fit: 'inside' }).png().toBuffer({ resolveWithObject: true });
      tiles.push({ input: data, left: x, top: y });
      for (let k = 0; k <= 10; k++) {
        const gx = x + (info.width * k) / 10, gy = y + (info.height * k) / 10, o = k === 5 ? 0.9 : 0.45;
        over += `<path d="M${gx} ${y}V${y + info.height}M${x} ${gy}H${x + info.width}" stroke="#e00" stroke-width="1" opacity="${o}"/>`;
        if (k % 2 === 0 && k < 10) over += `<text x="${gx + 1}" y="${y - 1}" font-size="10" fill="#c00">${k}</text><text x="${x - 9}" y="${gy + 9}" font-size="10" fill="#c00">${k}</text>`;
      }
      over += `<text x="${x + 12}" y="${y - 10}" font-size="12" font-weight="bold" fill="#00c">${esc(id)}</text>`;
    }
    const W = cols * (C + G) + G, H = rows * (C + G) + G;
    tiles.push({ input: svg(W, H, over), left: 0, top: 0 });
    await write(`grid-${pats[0]}-${s}`, W, H, tiles);
  }
} else if (mode === 'crops') {
  const crops = JSON.parse(readFileSync(join(GAME, 'data/art/crops.json'), 'utf8')) as Record<string, Crop>;
  const list = ids.filter((id) => crops[id]);
  const W0 = 232, H0 = 122, cols = 6, rows = 9, per = cols * rows;
  for (let s = 0; s * per < list.length; s++) {
    const tiles: OverlayOptions[] = [];
    let over = '';
    for (const [i, id] of list.slice(s * per, (s + 1) * per).entries()) {
      const x = (i % cols) * W0 + 6, y = Math.floor(i / cols) * H0 + 6, c = crops[id];
      const src = sharp(readPicture(join(INK, `${id}.png`)));
      const m = await src.metadata();
      const w = m.width!, h = m.height!, L = Math.max(w, h), R = Math.round(c.r * L), cx = Math.round(c.cx * w), cy = Math.round(c.cy * h);
      const big = await src.extend({ top: R, bottom: R, left: R, right: R, background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer();
      const cut = await sharp(big).extract({ left: cx, top: cy, width: 2 * R, height: 2 * R }).png().toBuffer();
      let dx = 0;
      for (const d of [96, 64, 40]) {
        const round = svg(d, d, `<circle cx="${d / 2}" cy="${d / 2}" r="${d / 2}" fill="#fff"/>`);
        tiles.push({ input: await sharp(cut).resize(d, d).composite([{ input: round, blend: 'dest-in' }]).png().toBuffer(), left: x + dx, top: y });
        over += `<circle cx="${x + dx + d / 2}" cy="${y + d / 2}" r="${d / 2 - 0.5}" fill="none" stroke="#000" stroke-width="1.5"/>`;
        dx += d + 6;
      }
      over += `<text x="${x}" y="${y + 109}" font-size="10" fill="#00c">${esc(id.replace(/^ART-/, '')).slice(0, 38)}</text>`;
    }
    const W = cols * W0 + 6, H = Math.ceil(Math.min(per, list.length - s * per) / cols) * H0 + 6;
    tiles.push({ input: svg(W, H, over), left: 0, top: 0 });
    await write(`crops-${pats[0]}-${s}`, W, H, tiles);
  }
} else if (mode === 'pack') {
  const C = Number(arg ?? 480), cols = Math.max(1, Math.floor(1500 / (C + 10))), per = cols * Math.max(1, Math.floor(1400 / (C + 10)));
  for (let s = 0; s * per < ids.length; s++) {
    const tiles: OverlayOptions[] = [];
    let H = 0;
    for (const [i, id] of ids.slice(s * per, (s + 1) * per).entries()) {
      const y = Math.floor(i / cols) * (C + 10);
      tiles.push({ input: await sharp(packed(id)).resize(C, C, { fit: 'inside' }).png().toBuffer(), left: (i % cols) * (C + 10), top: y });
      H = Math.max(H, y + C + 10);
    }
    await write(`pack-${pats[0]}-${s}`, cols * (C + 10), H, tiles);
  }
} else throw new Error(`Unknown mode ${mode}`);
