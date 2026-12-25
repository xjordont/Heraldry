// Contact sheets of generated boards: node tools/mapsheet.ts [ids|all] [--seeds 1,2,3] [--printed] [--out dir] [--px 12] [--svg]
// One row for each board: the printed layout (with --printed), then one map for each seed.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';
import type { MapSpec } from '../src/data/gen.ts';
import { T_BLOCKING, T_COVER, T_IMPASSABLE, TAG } from '../src/engine/types.ts';
import { generate } from '../src/setup/mapgen.ts';
import type { Generated } from '../src/setup/mapgen.ts';

const GROUND: Record<string, string> = {
  tree: '#7fa65a', oldtree: '#5f8a42', palm: '#7fa65a', thicket: '#5f8d57', undergrowth: '#a9bf72', scrub: '#bcc98a', reeds: '#a3ad5a', reedbed: '#7fa58c', mangrove: '#5f8f7a', grove: '#b6cf96', camp: '#d9b98a', vines: '#7d9a4a', razor: '#93a04a',
  dune: '#e8cf8f', outcrop: '#c2ab8a', rubble: '#c9bfae', debris: '#cfd6dc', screen: '#cdbb7a', fence: '#cdb68a', curtain: '#c7a0a0',
  trail: '#ece0c2', road: '#e5d8b8', clearing: '#eef0d8', court: '#efe9da', floor: '#f3eee2', hall: '#f3eee2', flagstone: '#efe9da', doorway: '#e8d49a', archway: '#e8d49a', gateway: '#e8c46a', stair: '#d9cfe8', slope: '#dcd3ea', platform: '#e6c9e6', tower: '#dcb0dc', highground: '#efe2c8', bank: '#e9e2c4', island: '#e4dfb0', hummock: '#e4dfb0', ledge: '#f0d9a8',
  mud: '#c9ad83', muck: '#bda37a', fen: '#cdb48c', sand: '#efd79a', crumble: '#cbb593', ice: '#d7ecf5', frost: '#eaf3f7', icefloor: '#cfe6f2', water: '#a8d3e6', flooded: '#a8d3e6', ford: '#b8dcea', deep: '#5f9cc4', web: '#d8d8d8', ravine: '#d8c8a4',
  brush: '#a9bf72', rockshelf: '#cdb79a', dais: '#8d86a0', colleg: '#b8a68a', colback: '#a8947a', coltop: '#97836a', colchest: '#c9a94a', gallery: '#e6c9e6', oasis: '#dcebb8', desert: '#f3e2b0', shifting: '#e8c98a', scorched: '#d8cdc2', heated: '#eeb79a', duneside: '#e8cf8f', dunecrest: '#d9b868', stakes: '#cdb68a',
  sanctum: '#8fc2d6', mudside: '#c9ad83', mudcrest: '#b3946a', reedscreen: '#cdbb7a', frozendebris: '#c3d3dc', icerubble: '#c3d3dc', icedoor: '#e8d49a', throne: '#c8b8ea', unstable: '#e6c4a0', circle: '#cfa8d8', weakledge: '#e6b088', cavern: '#ece9f0', tunnel: '#e4e0ea', walkway: '#dcc08a',
};
const esc = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
const base = (climate: string): string => ({ greenmark: '#f4f3e4', ashlands: '#efece6', undermarches: '#e9e6ea', 'pale-city': '#f2f6f8', 'sun-drowned': '#f8efd8', mire: '#eef0e2' } as Record<string, string>)[climate] ?? '#f6f3ea';

/** One board as an SVG group. */
export function boardSvg(g: Generated, px: number, title: string): string {
  const { map } = g; const { w, h } = map; const o: string[] = [`<rect width="${w * px}" height="${h * px}" fill="${base(map.climate)}"/>`];
  const cell = (s: number, fill: string, x = ''): string => `<rect x="${(s % w) * px}" y="${((s / w) | 0) * px}" width="${px}" height="${px}" fill="${fill}" ${x}/>`;
  for (let s = 0; s < w * h; s++) {
    const f = map.feat[s] < 0 ? null : map.features[map.feat[s]]; const t = map.type[s]; const tag = map.tags[s]; const x = (s % w) * px; const y = ((s / w) | 0) * px;
    const art = f?.art ?? ''; let fill = GROUND[art] ?? '';
    if (!fill) fill = t === T_BLOCKING ? '#4a4540' : t === T_IMPASSABLE ? (tag & TAG.pit ? '#1d1a22' : '#9a8f86') : t === T_COVER ? '#b5c48e' : tag & TAG.difficult ? '#d9c39a' : tag & TAG.slippery ? '#d7ecf5' : '';
    if (fill) o.push(cell(s, fill));
    if (t === T_IMPASSABLE && !(tag & TAG.pit)) o.push(`<path d="M${x} ${y}L${x + px} ${y + px}M${x + px} ${y}L${x} ${y + px}" stroke="#5b524b" stroke-width="1"/>`);
    if (t === T_COVER) o.push(`<circle cx="${x + px / 2}" cy="${y + px / 2}" r="${px / 6}" fill="#0004"/>`);
    if (tag & TAG.difficult) o.push(`<path d="M${x + 2} ${y + px - 2}L${x + px - 2} ${y + 2}" stroke="#0005" stroke-width="1"/>`);
    if (tag & TAG.slippery) o.push(`<path d="M${x + 2} ${y + px / 2}L${x + px - 2} ${y + px / 2}" stroke="#4aa0c855" stroke-width="1"/>`);
    if (tag & TAG.dangerous) o.push(`<circle cx="${x + px / 2}" cy="${y + px / 2}" r="${px / 4}" fill="none" stroke="#c0392b" stroke-width="1"/>`);
    if (map.elev[s]) o.push(`<text x="${x + 1}" y="${y + px - 2}" font-size="${px * 0.55}" fill="#6a3d8a">${map.elev[s]}</text>`);
  }
  // Deep Darkness and Deep Shadow, and the squares by which the board can be left
  for (const s of map.zones.dark ?? map.zones.shadow ?? []) o.push(cell(s, '#2b1d4a', 'fill-opacity="0.16"'));
  for (const p of g.pieces) if (p.kind === 'edge' && !/^(g\d|rf)$/.test(p.id)) for (const s of p.cells) { const x = (s % w) * px; const y = ((s / w) | 0) * px; o.push(`<rect x="${s % w === w - 1 ? x + px - 3 : x}" y="${s >= w * (h - 1) ? y + px - 3 : y}" width="${s % w === 0 || s % w === w - 1 ? 3 : px}" height="${s < w || s >= w * (h - 1) ? 3 : px}" fill="#2e9e5b"/>`); }
  for (const [id, c] of Object.entries(map.zones)) {
    if (id !== 'A' && id !== 'B') continue;
    const set = new Set(c); const col = id === 'A' ? '#1f5fbf' : '#b03030'; let d = '';
    for (const s of c) { const x = (s % w) * px; const y = ((s / w) | 0) * px; if (!set.has(s - w)) d += `M${x} ${y}h${px}`; if (!set.has(s + w)) d += `M${x} ${y + px}h${px}`; if (s % w === 0 || !set.has(s - 1)) d += `M${x} ${y}v${px}`; if (s % w === w - 1 || !set.has(s + 1)) d += `M${x + px} ${y}v${px}`; }
    o.push(`<path d="${d}" stroke="${col}" stroke-width="2" fill="none"/>`);
  }
  let grid = ''; for (let i = 6; i < w; i += 6) grid += `M${i * px} 0V${h * px}`; for (let i = 6; i < h; i += 6) grid += `M0 ${i * px}H${w * px}`;
  o.push(`<path d="${grid}" stroke="#0002" stroke-width="0.5"/>`);
  for (const [id, c] of Object.entries(map.marks)) {
    const xs = c.map((s) => s % w); const ys = c.map((s) => (s / w) | 0); const x0 = Math.min(...xs) * px; const y0 = Math.min(...ys) * px; const x1 = (Math.max(...xs) + 1) * px; const y1 = (Math.max(...ys) + 1) * px;
    const f = map.features.find((q) => q.id === id); const group = /^g\d/.test(id); const extra = g.report.extra.includes(id);
    const fill = group ? (extra ? '#e0905055' : '#d9534fcc') : f ? '#ffffff88' : /^(c|w|k|b|n)\d|chest/.test(id) ? '#f2c94ccc' : '#9b59b6cc';
    o.push(`<rect x="${x0 + 1}" y="${y0 + 1}" width="${x1 - x0 - 2}" height="${y1 - y0 - 2}" rx="${px / 3}" fill="${fill}" stroke="#222" stroke-width="0.8"/><text x="${(x0 + x1) / 2}" y="${(y0 + y1) / 2 + px * 0.28}" font-size="${px * 0.72}" text-anchor="middle" font-family="sans-serif" fill="#111">${esc(id)}</text>`);
  }
  o.push(`<rect width="${w * px}" height="${h * px}" fill="none" stroke="#222" stroke-width="1.5"/>`);
  return `<text x="0" y="-4" font-size="11" font-family="sans-serif" fill="#111">${esc(title)}</text>${o.join('')}`;
}
export function sheet(specs: MapSpec[], seeds: number[], px: number, printed: boolean): string {
  const big = Math.max(...specs.map((s) => s.w)) * px; const cols = seeds.length + (printed ? 1 : 0); const rows = specs.length; const o: string[] = [];
  specs.forEach((spec, r) => {
    const runs: [string, Generated][] = [...(printed ? [['printed', generate(spec, 0, { layout: 'printed' })] as [string, Generated]] : []), ...seeds.map((s) => [`seed ${s}`, generate(spec, s)] as [string, Generated])];
    runs.forEach(([name, g], c) => {
      const p = g.report; const t = `${spec.id} ${name}  ${p.turn} try ${p.attempts}/${p.passed}${p.fallback && name !== 'printed' ? ' FALLBACK' : ''} sight ${p.sight} routes ${p.routes} bias ${p.bias}${p.failed.length ? ` FAILED ${p.failed.length}` : ''}`;
      o.push(`<g transform="translate(${10 + c * (big + 12)},${18 + r * (big + 24)})">${boardSvg(g, px, t)}</g>`);
      if (p.failed.length) console.log(spec.id, name, p.failed.slice(0, 12));
    });
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${20 + cols * (big + 12)}" height="${10 + rows * (big + 24)}"><rect width="100%" height="100%" fill="#fff"/>${o.join('')}</svg>`;
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].split('/').pop()!)) {
  const args = process.argv.slice(2); const flag = (n: string): string | null => { const i = args.indexOf(n); return i < 0 ? null : args.splice(i, 2)[1] ?? ''; }; const on = (n: string): boolean => { const i = args.indexOf(n); if (i < 0) return false; args.splice(i, 1); return true; };
  const seeds = (flag('--seeds') ?? '1,2,3').split(',').filter(Boolean).map(Number); const out = flag('--out') ?? '/tmp/mapsheets'; const px = Number(flag('--px') ?? 12); const file = flag('--data') ?? new URL('../data/generated/maps.json', import.meta.url); const printed = on('--printed'); const svg = on('--svg'); const per = Number(flag('--per') ?? 3);
  const all = JSON.parse(readFileSync(file, 'utf8')) as MapSpec[]; const want = args.filter((a) => a !== 'all'); const specs = want.length ? want.map((id) => { const s = all.find((x) => x.id === id); if (!s) throw new Error(`No board ${id}`); return s; }) : all;
  mkdirSync(out, { recursive: true });
  for (let i = 0; i < specs.length; i += per) {
    const part = specs.slice(i, i + per); const text = sheet(part, seeds, px, printed); const name = join(out, `${part[0].id}${part.length > 1 ? `_${part[part.length - 1].id}` : ''}`);
    if (svg) writeFileSync(`${name}.svg`, text);
    await sharp(Buffer.from(text)).png().toFile(`${name}.png`); console.log(`${name}.png`);
  }
}
