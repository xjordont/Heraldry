// Packs the book's diagrams and scenario maps for the Codex: node tools/figs.ts writes .cache/figs.b64 from ../figures/.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { pack } from '../extract/bundle.ts';
import { lineMap } from '../extract/lib/relines.ts';
import type { Fig } from '../src/ui/figures.tsx';

const root = join(import.meta.dirname, '..'), from = join(root, '../figures');
interface Placement { id: string; caption: string; scope: 'full' | 'column' }

/** Every figure, numbered in the order of the book, as it is printed. A key 'B01021' is the line of the block that it stands behind, in RC529, from which ../figures/ was last built (as maps.ts reads scenario_specs.json); `line` is that line in the active manuscript. */
export function readFigures(): Fig[] {
  const at = Object.entries(JSON.parse(readFileSync(join(from, 'placements.json'), 'utf8')) as Record<string, Placement[]>).map(([k, l]) => [lineMap(529)(Number(k.slice(1))), l] as const).sort((a, b) => a[0] - b[0]);
  const all = at.flatMap(([line, l]) => l.map((f) => ({ line, f }))), n = new Map(all.map(({ f }, i) => [f.id, i + 1]));
  const say = (s: string): string => s.replace(/FIG-\d+/g, (x) => `Figure ${n.get(x) ?? x}`);
  return all.map(({ line, f }) => {
    const own = f.id.toLowerCase(), svg = readFileSync(join(from, 'out', `${f.id}.svg`), 'utf8'), size = /viewBox="0 0 ([\d.]+) [\d.]+"/.exec(svg);
    if (!size) throw new Error(`${f.id} has no size`);
    // Its patterns have names of its own, since several figures can stand on one page. The size is the page's business.
    const x = say(svg).replace(/\bid="([^"]+)"/g, `id="${own}-$1"`).replace(/url\(#([^)]+)\)/g, `url(#${own}-$1)`).replace(/href="#([^"]+)"/g, `href="#${own}-$1"`)
      .replace(/<title>[\s\S]*?<\/title>\s*/, '').replace(/<desc>[\s\S]*?<\/desc>\s*/, '').replace(/^[\s\S]*?<svg([^>]*)>/, (_, a: string) => `<svg${a.replace(/ (width|height)="[^"]*"/g, '')} aria-hidden="true" focusable="false">`);
    return { id: own, n: n.get(f.id)!, line, w: Number(size[1]), title: say(/<title>([\s\S]*?)<\/title>/.exec(svg)?.[1] ?? ''), caption: say(f.caption), svg: x.trim() };
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const out = pack(readFigures());
  mkdirSync(join(root, '.cache'), { recursive: true });
  writeFileSync(join(root, '.cache/figs.b64'), out);
  console.log(`figs.b64    ${out.length} bytes`);
}
