// Builds dist/heraldry.html: one file, no network, no other assets.
import { build, type BuildOptions } from 'esbuild';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { gzipSync } from 'node:zlib';

const root = join(import.meta.dirname, '..');
const dev = process.argv.includes('--dev');
const outFile = process.argv.find((a) => a.startsWith('--out='))?.slice(6) ?? join(root, 'dist/heraldry.html');
const run = (...a: string[]): void => { if (spawnSync(process.execPath, a.map((x, i) => (i ? x : join(root, x))), { cwd: root, stdio: ['ignore', 'ignore', 'inherit'] }).status) { console.error(`FAIL: ${a.join(' ')}`); process.exit(1); } };
run('tools/genindex.ts');
// The rules data is packed for every build. Fonts and art change seldom: delete .cache/fonts.css or .cache/art.b64, or run them by hand, to renew them.
run('extract/bundle.ts');
run('tools/figs.ts');
for (const [file, tool] of [['.cache/fonts.css', 'tools/fonts.ts'], ['.cache/art.b64', 'tools/art/pack.ts']]) if (!existsSync(join(root, file)) && existsSync(join(root, tool))) run(tool);

const common: BuildOptions = {
  bundle: true,
  minify: !dev,
  format: 'iife',
  platform: 'browser',
  target: ['chrome120', 'firefox121', 'safari17.4'],
  jsx: 'automatic',
  jsxImportSource: 'preact',
  legalComments: 'none',
  charset: 'utf8',
  loader: { '.json': 'json' },
  define: { 'process.env.NODE_ENV': '"production"' },
};

async function bundle(entry: string): Promise<string> {
  const r = await build({ ...common, write: false, entryPoints: [join(root, entry)] });
  return r.outputFiles![0].text;
}
const safeScript = (s: string): string => s.replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--');
const read = (p: string): string => (existsSync(join(root, p)) ? readFileSync(join(root, p), 'utf8') : '');

// One script for the page and for the rival's worker, packed like the rules data. The small script below unpacks it and runs it as #hs-run, and
// src/worker/client.ts starts the worker from the text of #hs-run.
const main = await bundle('src/boot.ts');
const code = gzipSync(safeScript(main), { level: 9 }).toString('base64');
const START = `(async()=>{try{const b=Uint8Array.from(atob(document.getElementById('hs-code').textContent),c=>c.charCodeAt(0));const t=await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).text();const s=document.createElement('script');s.id='hs-run';s.textContent=t;document.body.append(s)}catch(e){console.error(e);document.getElementById('app').append('This browser is too old for the game. It needs Safari 17.4, or a current Chrome, Edge, or Firefox.')}})()`;
const css = read('src/ui/style.css') + read('.cache/fonts.css');
const payloads: string[] = [];
const sizes: Record<string, number> = { code: code.length, unpacked: main.length, css: css.length };
for (const [id, file] of [['hs-data', '.cache/data.b64'], ['hs-codex', '.cache/codex.b64'], ['hs-figs', '.cache/figs.b64'], ['hs-art', '.cache/art.b64']]) {
  const t = read(file);
  if (!t) continue;
  payloads.push(`<script type="text/plain" id="${id}">${t}</script>`);
  sizes[id] = t.length;
}
const html = `<!DOCTYPE html>
<html lang="en-CA">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="color-scheme" content="light">
<meta name="theme-color" content="#FCFAF5">
<title>Heraldry Skirmish</title>
<style>${css}</style>
</head>
<body>
<div id="app">${read('src/ui/shell.html').trim()}</div>
<script type="text/plain" id="hs-code">${code}</script>
<script>${START}</script>
${payloads.join('\n')}
</body>
</html>
`;
mkdirSync(join(root, 'dist'), { recursive: true });
writeFileSync(outFile, html);
const bytes = Buffer.byteLength(html);
const sha = createHash('sha256').update(html).digest('hex');
console.log(JSON.stringify({ file: outFile, bytes, mb: +(bytes / 1e6).toFixed(2), sha256: sha, sizes }));
if (bytes > 15.5e6) {
  console.error('FAIL: heraldry.html is over the 15.5 MB hard limit');
  process.exit(1);
}
