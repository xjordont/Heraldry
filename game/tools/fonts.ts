// npm run fonts: subsets the book's four families to WOFF2 and writes .cache/fonts.css, which the build inlines.
import { createRequire } from 'node:module';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { readManuscript } from '../extract/lib/source.ts';

// The package has no types of its own.
const subsetFont = createRequire(import.meta.url)('subset-font') as (font: Buffer, text: string, options: object) => Promise<Buffer>;

const root = join(import.meta.dirname, '..');
const FONTS = join(root, '../fonts');
const BUDGET = 0.45e6, LIMIT = 0.6e6;

/** Every character the manuscript prints, then what the interface adds to it. */
const book = [...new Set(readManuscript().lines.join('\n'))].filter((c) => c >= ' ').join('');
const ascii = Array.from({ length: 95 }, (_, i) => String.fromCharCode(32 + i)).join('');
const signs = '\u2212\u00d7\u00bd\u00bc\u00be\u00b0\u00b7\u2022'; // minus, times, fractions, degree, dots
const letters = '\u00c0\u00c2\u00c4\u00c7\u00c8\u00c9\u00ca\u00cb\u00ce\u00cf\u00d1\u00d4\u00d6\u00d9\u00db\u00dc\u0152\u00e0\u00e2\u00e4\u00e7\u00e8\u00e9\u00ea\u00eb\u00ee\u00ef\u00f1\u00f4\u00f6\u00f9\u00fb\u00fc\u0153'; // for names that players type
const arrows = '\u2190\u2192\u2191\u2193';
const shapes = '\u25b2\u25bc\u25b6\u25c0\u25c6\u25cf\u25cb\u25a0\u25a1\u2713\u2717'; // Source Sans 3 has them all

const LAYOUT = ['kern', 'liga', 'ccmp', 'locl', 'mark', 'mkmk'];
type Range = { min: number; max: number };
interface Face { family: string; style?: 'italic'; weight: string; file: string; text: string; features: string[]; axes?: Record<string, number | Range> }

// Source Sans 3 has tabular lining figures by default. Its small capitals set labels and tags, as in the book.
// Source Serif 4 is pinned at the optical size of the book's text cuts.
const FACES: Face[] = [
  { family: 'Grenze Gotisch', weight: '500 700', file: 'static/GrenzeGotisch[wght].ttf', text: signs + letters, features: LAYOUT, axes: { wght: { min: 500, max: 700 } } },
  { family: 'Source Serif 4', weight: '400 700', file: 'variable/SourceSerif4[opsz,wght].ttf', text: signs + letters + arrows, features: [...LAYOUT, 'tnum'], axes: { opsz: 14, wght: { min: 400, max: 700 } } },
  { family: 'Source Serif 4', style: 'italic', weight: '400 700', file: 'variable/SourceSerif4-Italic[opsz,wght].ttf', text: signs + letters + arrows, features: [...LAYOUT, 'tnum'], axes: { opsz: 14, wght: { min: 400, max: 700 } } },
  { family: 'Source Sans 3', weight: '400 700', file: 'variable/SourceSans3[wght].ttf', text: signs + letters + arrows + shapes, features: [...LAYOUT, 'smcp', 'c2sc'], axes: { wght: { min: 400, max: 700 } } },
  { family: 'Source Sans 3', style: 'italic', weight: '400', file: 'static/SourceSans3-Italic.ttf', text: signs + letters, features: LAYOUT },
  { family: 'IM Fell English', weight: '400', file: 'static/IMFeENrm28P.ttf', text: '\u00d7' + letters, features: LAYOUT },
  { family: 'IM Fell English', style: 'italic', weight: '400', file: 'static/IMFeENit28P.ttf', text: '\u00d7' + letters, features: LAYOUT },
];

/** The characters that a TrueType or OpenType font maps to a glyph, from its cmap table. */
export function charsOf(b: Buffer): Set<number> {
  let cmap = -1;
  for (let i = 0; i < b.readUInt16BE(4); i++) if (b.toString('latin1', 12 + i * 16, 16 + i * 16) === 'cmap') cmap = b.readUInt32BE(20 + i * 16);
  const out = new Set<number>();
  for (let i = 0; i < b.readUInt16BE(cmap + 2); i++) {
    const t = cmap + b.readUInt32BE(cmap + 8 + i * 8), format = b.readUInt16BE(t);
    if (format === 12) {
      for (let g = 0; g < b.readUInt32BE(t + 12); g++) {
        const at = t + 16 + g * 12;
        for (let c = b.readUInt32BE(at); c <= b.readUInt32BE(at + 4); c++) out.add(c);
      }
    } else if (format === 4) {
      const n = b.readUInt16BE(t + 6);
      for (let s = 0; s < n; s += 2) {
        const end = b.readUInt16BE(t + 14 + s), start = b.readUInt16BE(t + 16 + n + s), delta = b.readUInt16BE(t + 16 + 2 * n + s), at = t + 16 + 3 * n + s, off = b.readUInt16BE(at);
        for (let c = start; c <= end && c < 0xffff; c++) {
          const g = off ? b.readUInt16BE(at + off + 2 * (c - start)) : c;
          if (g && ((g + delta) & 0xffff)) out.add(c);
        }
      }
    }
  }
  return out;
}

if (import.meta.main) {
  const css: string[] = [], sizes: Record<string, number> = {};
  for (const f of FACES) {
    const src = readFileSync(join(FONTS, f.file)), have = charsOf(src);
    const text = [...new Set(ascii + book + f.text)];
    const lack = text.filter((c) => !have.has(c.codePointAt(0)!));
    if (lack.length) throw new Error(`${f.file} has no ${lack.join(' ')}`);
    const out = await subsetFont(src, text.join(''), { targetFormat: 'woff2', keepFeatures: f.features, noHinting: true, ...(f.axes ? { variationAxes: f.axes } : {}) });
    const b64 = out.toString('base64');
    css.push(`@font-face{font-family:'${f.family}';font-style:${f.style ?? 'normal'};font-weight:${f.weight};font-display:block;src:url(data:font/woff2;base64,${b64}) format('woff2')}`);
    sizes[`${f.family}${f.style ? ` ${f.style}` : ''} ${f.weight}`] = b64.length;
  }
  const text = `${css.join('\n')}\n`;
  mkdirSync(join(root, '.cache'), { recursive: true });
  writeFileSync(join(root, '.cache/fonts.css'), text);
  console.log(JSON.stringify({ file: '.cache/fonts.css', mb: +(text.length / 1e6).toFixed(3), budget: BUDGET / 1e6, sizes }));
  if (text.length > LIMIT) { console.error('FAIL: the fonts are over the 0.6 MB hard limit'); process.exit(1); }
  if (text.length > BUDGET) console.warn('WARNING: the fonts are over their 0.45 MB budget');
}
