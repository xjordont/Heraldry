// node tools/art/drawn.ts <drawing.png>...: takes drawings on white paper (tools/art/draw.py makes them) into art/tokens/, under the same file names.
// `mend` in art/tokens/drawings.json is what was painted over first, as SVG on 512 x 512: a stray stroke of the model, in white.
// What is kept is the ink alone, as in assets/art/ink: black, with its darkness as alpha, in four steps. Paper tone, colour, and lone specks go.
import sharp from 'sharp';
import { readFileSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { GAME } from './lib.ts';

const SIDE = 512, STEP = 85;
/** Specks smaller than this many pixels, with nothing near them, are dust of the drawing tool. */
const DUST = 7;

export async function inkOf(src: string | Buffer, mend = ''): Promise<Buffer> {
  const svg = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${SIDE}" height="${SIDE}">${mend}</svg>`);
  const paper = await sharp(src).flatten({ background: '#fff' }).composite(mend ? [{ input: svg }] : []).png().toBuffer();
  const { data, info } = await sharp(paper).greyscale().negate().linear(1.25, -22).resize(SIDE, SIDE, { fit: 'contain', background: '#000', kernel: 'lanczos3' }).extractChannel(0).raw().toBuffer({ resolveWithObject: true });
  const w = info.width, a = Buffer.from(data.map((v) => Math.min(255, Math.round(v / STEP) * STEP))), seen = new Uint8Array(a.length);
  for (let i = 0; i < a.length; i++) {
    if (!a[i] || seen[i]) continue;
    const spot = [i]; seen[i] = 1;
    for (let k = 0; k < spot.length; k++) for (const d of [-1, 1, -w, w, -w - 1, -w + 1, w - 1, w + 1]) { const j = spot[k] + d; if (j >= 0 && j < a.length && Math.abs((j % w) - (spot[k] % w)) < 2 && a[j] && !seen[j]) { seen[j] = 1; spot.push(j); } }
    if (spot.length < DUST) for (const j of spot) a[j] = 0;
  }
  const rgba = Buffer.alloc(a.length * 4);
  a.forEach((v, i) => { rgba[i * 4 + 3] = v; });
  return sharp(rgba, { raw: { width: w, height: info.height, channels: 4 } }).png({ palette: true, colours: 4, dither: 0, compressionLevel: 9, effort: 10 }).toBuffer();
}

if (process.argv[1]?.endsWith('drawn.ts')) {
  const rows = JSON.parse(readFileSync(join(GAME, 'art/tokens/drawings.json'), 'utf8')) as { file: string; mend?: string }[];
  for (const f of process.argv.slice(2)) {
    const name = basename(f, '.png'), to = join(GAME, 'art/tokens', `${name}.png`), b = await inkOf(f, rows.find((r) => r.file === name)?.mend);
    writeFileSync(to, b);
    console.log(to, Math.round(b.length / 1024), 'KB');
  }
}
