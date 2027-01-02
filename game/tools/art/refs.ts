// node tools/art/refs.ts <folder>: cuts the references that tools/art/draw.py shows to the model, 512 px each, as art/tokens/drawings.json names them:
// `ART-CLA-ROGUE@cx,cy,r` is that square of a picture of the book, `1.3.0/lynx` is the drawing that version 1.3.0 of the game had, and `set/mara`
// is another drawing of art/tokens/. These may have a square as well: `1.4.0/porter@cx,cy,r`.
import sharp from 'sharp';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { GAME, INK, REPO, readPicture } from './lib.ts';

const dir = process.argv[2], SIDE = 512;
if (!dir) throw new Error('say where to put them');
mkdirSync(dir, { recursive: true });
const rows = JSON.parse(readFileSync(join(GAME, 'art/tokens/drawings.json'), 'utf8')) as { ref: string }[];
/** The commits in which these versions of the game put their drawings. */
const OLD: Record<string, string> = { '1.3.0': '6109b29', '1.4.0': 'a8c65a4' };
for (const ref of new Set(rows.map((r) => r.ref))) {
  const to = join(dir, `${ref.replace('/', '-')}.png`), [id, at] = ref.split('@'), [set, file] = id.split('/');
  const src = !file ? readPicture(join(INK, `${id}.png`)) : set === 'set' ? readPicture(join(GAME, 'art/tokens', `${file}.png`)) : execFileSync('git', ['show', `${OLD[set]}:game/art/tokens/${file}.png`], { cwd: REPO, maxBuffer: 1e7 });
  const white = await sharp(src).flatten({ background: '#fff' }).png().toBuffer();
  if (!at) { await sharp(white).resize(SIDE, SIDE, { fit: 'contain', background: '#fff' }).png().toFile(to); continue; }
  const [cx, cy, r] = at.split(',').map(Number), { width: w, height: h } = await sharp(white).metadata(), R = Math.round(r * Math.max(w!, h!));
  const wide = await sharp(white).extend({ top: R, bottom: R, left: R, right: R, background: '#fff' }).png().toBuffer();
  await sharp(wide).extract({ left: Math.round(cx * w!), top: Math.round(cy * h!), width: 2 * R, height: 2 * R }).resize(SIDE, SIDE).png().toFile(to);
}
