// Builds dist/board-demo.html: the board alone, with invented battles on the book's maps. node tools/board-demo.ts [--no-art] [--out=file]
import { build } from 'esbuild';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { generate } from '../src/setup/mapgen.ts';

const root = join(import.meta.dirname, '..'), out = process.argv.find((a) => a.startsWith('--out='))?.slice(6) ?? join(root, 'dist/board-demo.html'), art = !process.argv.includes('--no-art');
const read = (p: string): string => (existsSync(join(root, p)) ? readFileSync(join(root, p), 'utf8') : '');
const IDS = ['greenmark-3', 'ashlands-5', 'undermarches-1', 'pale-city-4', 'sun-drowned-2', 'mire-2', 'undermarches-5', 'ashlands-1', 'mire-4', 'sun-drowned-5', 'learn-1', 'basic-1'];
type Spec = Parameters<typeof generate>[0];
const specs = JSON.parse(read('data/generated/maps.json')) as Spec[];
const maps = IDS.flatMap((id) => { const s = specs.find((x) => (x as { id: string }).id === id); if (!s) return []; const m = generate(s, 3).map; return [{ ...m, type: [...m.type], tags: [...m.tags], elev: [...m.elev], feat: [...m.feat] }]; });
const js = await build({ entryPoints: [join(root, 'src/board/demo/main.ts')], bundle: true, write: false, minify: true, format: 'iife', target: ['chrome120', 'firefox121', 'safari17.4'], loader: { '.json': 'json' }, charset: 'utf8', legalComments: 'none' });
const css = `html,body{height:100%;margin:0;background:#FCFAF5;color:#000;font:600 14px "Source Sans 3",sans-serif}
body{display:flex;flex-direction:column;height:100dvh}#host{flex:1;min-height:0;position:relative;overflow:hidden}canvas:focus{outline:none}canvas:focus-visible{outline:3px solid #000;outline-offset:-3px}
#bar{display:flex;gap:4px;overflow-x:auto;padding:6px;border-top:3px solid #000;flex:none}#bar button,#bar select{font:inherit;min-height:36px;padding:0 9px;background:#FCFAF5;color:#000;border:1px solid #000;border-radius:0;flex:none}#bar button[aria-pressed=true]{background:#000;color:#FCFAF5}#log{padding:4px 8px;border-top:1px solid #000;min-height:20px;flex:none;white-space:nowrap;overflow:hidden}`;
const safe = (s: string): string => s.replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--');
const html = `<!DOCTYPE html>
<html lang="en-CA"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"><title>Board demo</title><style>${read('.cache/fonts.css')}${css}</style></head>
<body><div id="host"></div><div id="log" role="status"></div><div id="bar"></div>
<script type="application/json" id="maps">${safe(JSON.stringify(maps))}</script><script>${safe(js.outputFiles[0].text)}</script>
${art ? `<script type="text/plain" id="hs-art">${read('.cache/art.b64')}</script>` : ''}</body></html>
`;
mkdirSync(dirname(out), { recursive: true }); writeFileSync(out, html);
console.log(JSON.stringify({ file: out, mb: +(Buffer.byteLength(html) / 1e6).toFixed(2), code: js.outputFiles[0].text.length, maps: maps.length }));
