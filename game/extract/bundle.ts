// Packs the rules data for the page: node extract/bundle.ts writes .cache/data.b64 and .cache/codex.b64 from data/generated/.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import type { Generated } from '../src/data/gen.ts';
import { leanOf, openDb } from '../src/data/load.ts';
import { GAME } from './lib/index.ts';

const DIR = join(GAME, 'data/generated');
/** Every file of data/generated/, by its name without '.json'. */
export function readGenerated(): Generated {
  return Object.fromEntries(readdirSync(DIR).filter((f) => f.endsWith('.json')).sort()
    .map((f) => [f.slice(0, -5), JSON.parse(readFileSync(join(DIR, f), 'utf8'))])) as unknown as Generated;
}

/** JSON, then gzip, then base64. The same value gives the same bytes: Node writes no time into the gzip header. */
export function pack(value: unknown): string {
  const zip = gzipSync(JSON.stringify(value), { level: 9 });
  // Bytes 4 to 7 are the time, and byte 9 is the operating system: 255 says that it is unknown.
  zip.fill(0, 4, 8);
  zip[9] = 255;
  return zip.toString('base64');
}

export interface Bundle { data: string; codex: string; /** Bytes before packing: as generated, and as shipped. */ raw: { generated: number; data: number; codex: number } }
/** Both payloads. Throws if the game could not give back a text or a flavour exactly as the extractor wrote it. */
export function bundle(all: Generated = readGenerated()): Bundle {
  const { codex, ...rest } = all;
  const data = leanOf(all);
  const db = openDb(data, codex);
  const check = (was: unknown, now: unknown): void => {
    if (!was || typeof was !== 'object') return;
    const [w, n] = [was as Record<string, unknown>, now as Record<string, unknown>];
    if (typeof w.id === 'string' && typeof w.text === 'string' && db.textOf(n as never) !== w.text) throw new Error(`bundle: the text of ${w.id} is not the same`);
    if (typeof w.id === 'string' && w.lines && 'text' in w && db.flavourOf(n as never) !== w.flavour) throw new Error(`bundle: the flavour of ${w.id} is not the same`);
    for (const k in w) check(w[k], n[k]);
  };
  check(rest, data);
  const size = (x: unknown): number => Buffer.byteLength(JSON.stringify(x));
  return { data: pack(data), codex: pack(codex), raw: { generated: size(rest), data: size(data), codex: size(codex) } };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const out = bundle();
  mkdirSync(join(GAME, '.cache'), { recursive: true });
  for (const k of ['data', 'codex'] as const) writeFileSync(join(GAME, `.cache/${k}.b64`), out[k]);
  console.log(`data.b64    ${out.data.length} bytes (${out.raw.data} raw; ${out.raw.generated} before the texts were dropped)`);
  console.log(`codex.b64   ${out.codex.length} bytes (${out.raw.codex} raw)`);
}
