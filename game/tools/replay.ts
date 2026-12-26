// The same battles in Node and in the three browsers: `node tools/replay.ts [--games 144] [--from 1]`. Node plays every scenario in both modes at several sizes with the
// scripted players, and each browser then plays them again from their options and decisions alone. Every last state must have the same fingerprint, to the bit.
import { build } from 'esbuild';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { picker } from '../src/ai/random.ts';
import * as E from '../src/engine/index.ts';
import { ALL, launch } from './browsers.ts';
import { loadAll, profileOf, ready } from './load.ts';
import { play } from './play.ts';
import type { Tape } from './replay-page.ts';

const arg = (k: string, d: string): string => { const i = process.argv.indexOf(`--${k}`); return i < 0 ? d : process.argv[i + 1]; };
const root = join(import.meta.dirname, '..'), games = Number(arg('games', '144')), from = Number(arg('from', '1'));
const { db } = await loadAll(), all = (db.raw as unknown as { scenarios: { id: string }[] }).scenarios.map((s) => s.id).concat('scn.learn-1', 'scn.basic-1');
const tapes: Tape[] = [];
let bad = 0;
for (let i = 0; i < games; i++) {
  const seed = from + i, scenario = all[i % all.length], n = Math.floor(i / all.length), learn = scenario === 'scn.learn-1', basic = scenario === 'scn.basic-1';
  const mode = learn || basic || n % 2 ? 'pvpve' : 'pve', size = learn ? 2 : 1 + ((n + (i % 4)) % 4);
  const opts = { seed, mode, profile: profileOf(scenario), scenario, size, variants: [] }, setup = { parties: ready(db, scenario, size, mode === 'pvpve' ? 2 : 1, picker(seed)) }, log: Tape['log'] = [];
  const r = play(db, { seed, scenario, mode, size, bot: 'scripted' }, { every: 1000, make: () => E.newGame(opts as never, structuredClone(setup) as never), see: (_, d) => log.push(d) });
  if (!r.ok) { bad++; console.log(`Node, ${scenario} seed ${seed}: ${r.bad!.join(' | ')}`); continue; }
  tapes.push({ seed, scenario, opts, setup, log: JSON.parse(JSON.stringify(log)), print: r.print! });
}
const js = (await build({ entryPoints: [join(import.meta.dirname, 'replay-page.ts')], bundle: true, write: false, minify: true, format: 'iife', target: ['chrome120', 'firefox121', 'safari17.4'], logLevel: 'error' })).outputFiles[0].text;
const data = readFileSync(join(root, '.cache/data.b64'), 'utf8'), out: Record<string, unknown> = { games: tapes.length, scenarios: new Set(tapes.map((t) => t.scenario)).size, decisions: tapes.reduce((n, t) => n + t.log.length, 0) };
await Promise.all(ALL.map(async (name) => {
  const b = await launch(name), page = await b.newPage(), l: string[] = [];
  try {
    await page.setContent('<!DOCTYPE html><title>replay</title>');
    await page.addScriptTag({ content: js });
    for (let i = 0; i < tapes.length; i += 12) l.push(...await page.evaluate(([d, t]) => (globalThis as unknown as { replayAll(d: string, t: unknown): Promise<string[]> }).replayAll(d as string, t), [data, tapes.slice(i, i + 12)] as const));
  } catch (e) { l.push((e as Error).message); }
  await b.close();
  out[name] = l.length ? l.slice(0, 5) : 'the same';
  bad += l.length;
}));
console.log(JSON.stringify(out));
process.exit(bad ? 1 : 0);
