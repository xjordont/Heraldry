// Builds dist/heraldry.html: one file, no network, no other assets.
import { build, type BuildOptions, type Plugin } from 'esbuild';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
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

/** The modules of the first script that the second one uses, by their paths. */
const lent = new Set<string>();
/** Every file that the rival's thread needs. They stand in the first script, and the second borrows them from there. */
const first = new Set(Object.keys((await build({ ...common, write: false, metafile: true, absWorkingDir: root, entryPoints: ['src/boot.ts'] })).metafile.inputs));
const borrow: Plugin = {
  name: 'borrow',
  setup(b) {
    b.onResolve({ filter: /^\./ }, async (a) => {
      if (a.pluginData === borrow) return undefined;
      const r = await b.resolve(a.path, { kind: a.kind, importer: a.importer, resolveDir: a.resolveDir, pluginData: borrow }), key = relative(root, r.path).replaceAll('\\', '/');
      if (r.errors.length || !first.has(key)) return r;
      lent.add(key);
      return { path: key, namespace: 'lent' };
    });
    b.onLoad({ filter: /./, namespace: 'lent' }, (a) => ({ contents: `module.exports = globalThis.hsLent[${JSON.stringify(a.path)}]();`, loader: 'js' }));
  },
};
const text = async (o: BuildOptions): Promise<string> => (await build({ ...common, write: false, absWorkingDir: root, ...o })).outputFiles![0].text;
const safeScript = (s: string): string => s.replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--');
const read = (p: string): string => (existsSync(join(root, p)) ? readFileSync(join(root, p), 'utf8') : '');

// Two scripts, packed like the rules data in one payload. The small script below unpacks them, and runs them as #hs-run and #hs-page with a breath in between,
// because a browser reads and starts a script in one go. src/worker/client.ts starts the rival's worker from the text of #hs-run.
const page = await text({ entryPoints: ['src/ui/main.tsx'], plugins: [borrow] });
const run1 = await text({ stdin: { contents: `import './src/boot.ts';\nif (typeof document !== 'undefined') globalThis.hsLent = {${[...lent].sort().map((k) => `${JSON.stringify(k)}: () => require(${JSON.stringify(`./${k}`)})`).join(', ')}};`, resolveDir: root, loader: 'js' } });
/** What the first script gets ready before the second one runs, one after the other. */
const WARM = ['src/engine/index.ts', 'src/gen/content.ts'];
for (const k of WARM) if (!lent.has(k)) throw new Error(`Nothing on the page uses ${k}.`);
const main = `${safeScript(run1)}\0${safeScript(page)}`;
const code = gzipSync(main, { level: 9 }).toString('base64');
const START = `(async()=>{try{const wait=()=>new Promise(f=>setTimeout(f)),a=atob(document.getElementById('hs-code').textContent),b=new Uint8Array(a.length);for(let i=0;i<b.length;i++)b[i]=a.charCodeAt(i);const t=(await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).text()).split('\\0'),run=(id,x)=>{const s=document.createElement('script');s.id=id;s.textContent=x;document.body.append(s)};await wait();run('hs-run',t[0]);for(const k of ${JSON.stringify(WARM)}){await wait();hsLent[k]()}await wait();run('hs-page',t[1])}catch(e){console.error(e);document.getElementById('app').append('This browser is too old for the game. It needs Safari 17.4, or a current Chrome, Edge, or Firefox.')}})()`;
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
<meta name="claude:search" content="Heraldry Skirmish, a single-player digital edition of a tabletop fantasy skirmish game. Lead a party of Heroes on a square-grid battle map against Monsters or a rival party, with dice, Reactions, Powers, and Luck, through scenarios and a campaign. It looks like an ink-on-cream rulebook, with a full Codex of the rules.">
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
if (bytes > 16.5e6) { // a private artifact may have 16 MiB, which is 16.78 MB
  console.error('FAIL: heraldry.html is over the 16.5 MB hard limit');
  process.exit(1);
}
