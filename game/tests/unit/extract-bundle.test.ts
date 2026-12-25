// The payloads of extract/bundle.ts, and the Db that src/data/load.ts makes from them.
import { build } from 'esbuild';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { bundle, pack, readGenerated } from '../../extract/bundle.ts';
import { GAME, hashText, loadCtx } from '../../extract/lib/index.ts';
import type { Generated, LedgerEntry, Sourced } from '../../src/data/gen.ts';
import { linesOf, loadDb, openDb, plain, unpack } from '../../src/data/load.ts';
import type { Placed } from '../../src/data/load.ts';

const all = readGenerated();
const { codex, ...files } = all;
const packed = bundle(all);
const [node, page] = await Promise.all([loadDb(), loadDb(packed)]);

/** Every entry, or part of one, that has an id and a text, as the extractor wrote it. */
function texts(x: unknown, out: (Placed & { text: string; flavour?: string; hash?: string })[] = []): typeof out {
  if (!x || typeof x !== 'object') return out;
  const e = x as (typeof out)[number];
  if (typeof e.id === 'string' && typeof e.text === 'string') out.push(e);
  for (const v of Object.values(x)) texts(v, out);
  return out;
}
const written = texts(files);

afterEach(() => { vi.unstubAllGlobals(); });

describe('the codex as the source of every text', () => {
  it('gives back the manuscript, line by line', () => {
    const { lines } = loadCtx().ms;
    const got = linesOf(codex, all['codex-print']);
    expect(got.slice(1)).toEqual(lines.slice(0, got.length - 1));
    expect(lines.slice(got.length - 1).join('').trim()).toBe('');
    expect(all['codex-print'].length).toBeLessThan(lines.length / 20);
  });
  it('gives back the text and the flavour of every entry and part, from the page as from the files', () => {
    expect(written.filter((e) => e.lines).length).toBeGreaterThan(2500);
    expect(written.filter((e) => e.line !== undefined).length).toBeGreaterThan(1000);
    for (const e of written) {
      const now = page.entry(e.id);
      expect(page.textOf(now), e.id).toBe(e.text);
      expect(node.textOf(node.entry(e.id)), e.id).toBe(e.text);
      if (e.lines) expect(page.flavourOf(now), e.id).toBe(e.flavour);
      if (e.hash) expect(hashText(page.textOf(now)), e.id).toBe(e.hash);
    }
  });
  it('holds every entry of the ledger, and every line that the ledger has the hash of', () => {
    const ledger = JSON.parse(readFileSync(join(GAME, 'data/ledger/entries.json'), 'utf8')) as LedgerEntry[];
    expect(ledger.length).toBeGreaterThan(3700);
    const lines = linesOf(codex, all['codex-print']);
    for (const e of ledger) {
      // The ledger has whole lines. The text of a part (an attack, an AI Step) leaves out the mark of its list.
      const text = (e.parts ?? [e.lines]).map(([a, b]) => lines.slice(a, b + 1).join('\n')).join('\n\n');
      expect(hashText(text), e.id).toBe(e.textHash);
      expect(plain(text), e.id).toContain(plain(page.textOf(page.entry(e.id)).split('\n')[0]));
    }
  });
  it('keeps no text a second time', () => {
    const left = texts(page.raw).filter((e) => !('seq' in e));
    expect(left.filter((e) => e.lines)).toEqual([]);
    // Several on one line of the manuscript (one-line profiles, and cells of a table), or one that a paragraph continues (14128).
    expect(left.length).toBeLessThan(60);
    const lines = linesOf(codex, all['codex-print']);
    for (const e of left) {
      const [first, ...more] = e.text.split('\n');
      expect(plain(lines[e.line!]), e.id).toContain(plain(first));
      if (!more.length) expect(lines[e.line!].length, e.id).toBeGreaterThan(e.text.length + 3);
    }
  });
  it('drops no text that the codex does not have', async () => {
    const wrong = structuredClone(all);
    wrong.weapons[0].text += ' And more.';
    const db = await loadDb(bundle(wrong));
    expect(db.textOf(db.weapons.all[0])).toBe(wrong.weapons[0].text);
  });
});

describe('Db', () => {
  it('is the same from the page, from a worker, and from the files', async () => {
    expect(page.raw).toEqual(node.raw);
    expect(page.codex).toEqual(node.codex);
    const payload: Record<string, string> = { 'hs-data': packed.data, 'hs-codex': `\n${packed.codex}\n` };
    vi.stubGlobal('document', { getElementById: (id: string) => ({ textContent: payload[id] }) });
    const browser = await loadDb();
    expect(browser.raw).toEqual(node.raw);
    expect(browser.codex).toEqual(codex);
  });
  it('has a table by id for every file whose rows have ids', () => {
    for (const [k, v] of Object.entries(files) as [keyof typeof files, unknown][]) {
      const mine = (node as unknown as Record<string, { all?: { id: string }[]; get(id: string): unknown }>)[k.replace(/-(\w)/g, (_, c: string) => c.toUpperCase())];
      expect(mine, k).toBeDefined();
      if (!Array.isArray(v) || typeof v[0]?.id !== 'string') { expect(mine, k).toBe(node.raw[k]); continue; }
      expect(mine.all!.map((x) => x.id), k).toEqual(v.map((x) => x.id));
      for (const x of mine.all!) expect(mine.get(x.id)).toBe(x);
    }
  });
  it('is typed: numbers as they are, and no text to forget', () => {
    const w = page.weapons.all[0];
    expect(w.hands).toBe(all.weapons[0].hands);
    // @ts-expect-error The codex has it: textOf(w).
    expect(w.text).toBeUndefined();
    const m = page.monsters.all.find((x) => x.multiAttack)!;
    expect(m.multiAttack!.text).toContain('**');
    // @ts-expect-error As above.
    expect(m.attacks[0].text).toBeUndefined();
    expect(page.textOf(m.attacks[0])).toContain(m.attacks[0].name);
    expect(page.glossary.terms).toEqual(all.glossary.terms);
  });
  it('throws for an id that does not exist', () => {
    expect(() => page.weapons.get('wpn.none')).toThrow('No weapons "wpn.none"');
    expect(page.weapons.find('wpn.none')).toBeUndefined();
    expect(page.weapons.has('wpn.none')).toBe(false);
    expect(() => page.entry('wpn.none')).toThrow('No entry "wpn.none"');
  });
  it('works without the codex in a worker, except for texts', async () => {
    const db = await loadDb({ data: packed.data });
    expect(db.raw).toEqual(node.raw);
    expect(() => db.textOf(db.powers.all[0])).toThrow('No codex in this Db');
    expect(() => db.flavourOf(db.monsters.all[0])).toThrow('No codex in this Db');
  });
  it('refuses two entries with one id', () => {
    const twice = { ...node.raw, weapons: [...node.raw.weapons, node.raw.weapons[0]] };
    expect(() => openDb(twice, codex)).toThrow('Two entries of weapons');
  });
});

describe('payloads', () => {
  it('are the same bytes every time, with no time in them', () => {
    expect(bundle()).toEqual(packed);
    for (const b64 of [packed.data, packed.codex]) {
      const bytes = Buffer.from(b64, 'base64');
      expect([...bytes.subarray(0, 10)]).toEqual([0x1f, 0x8b, 8, 0, 0, 0, 0, 0, 2, 255]);
    }
  });
  it('hold every file', async () => {
    expect(Object.keys(await unpack<object>(packed.data)).sort()).toEqual(Object.keys(files).sort());
    expect(await unpack(packed.codex)).toEqual(codex);
    expect(await unpack(pack({ a: 'é', b: [1, null] }))).toEqual({ a: 'é', b: [1, null] });
  });
  it('stay within the budget', () => {
    // BRIEF.md: 1.6 MB for the codex, and 1.8 MB for the code and the rules data together.
    expect(packed.codex.length).toBeLessThan(1.6e6);
    expect(packed.data.length).toBeLessThan(0.9e6);
  });
  it('load in the browser bundle without the extractor', async () => {
    const out = await build({ entryPoints: [join(GAME, 'src/data/load.ts')], bundle: true, write: false, minify: true, format: 'iife', globalName: 'x', platform: 'browser', target: ['chrome120', 'firefox121', 'safari17.4'], logLevel: 'silent' });
    expect(out.warnings).toEqual([]);
    expect(out.outputFiles[0].text.length).toBeLessThan(8000);
    expect(out.outputFiles[0].text).not.toMatch(/node:|gzipSync/);
  });
});

describe('src/data/gen.ts', () => {
  it('declares exactly what the files hold: no field too many, and none missing', () => {
    const dir = mkdtempSync(join(tmpdir(), 'hs-types-'));
    try {
      // Long texts are cut, because only the shapes matter, and rows of one shape are written once.
      const cut = (x: unknown): unknown => (typeof x === 'string' && x.length > 60 ? x.slice(0, 8)
        : Array.isArray(x) ? x.map(cut) : x && typeof x === 'object' ? Object.fromEntries(Object.entries(x).map(([k, v]) => [k, cut(v)])) : x);
      const shape = (x: unknown): string => JSON.stringify(x, (_, v) => (typeof v === 'number' ? 0 : typeof v === 'string' && /[ .]/.test(v) ? '' : v));
      for (const [k, v] of Object.entries(all) as [keyof Generated, unknown][]) {
        const rows = Array.isArray(v) ? [...new Map(v.map((x) => { const c = cut(x); return [shape(c), c]; })).values()] : null;
        const type = `import type { Generated } from '${join(GAME, 'src/data/gen.ts')}';\ntype T = Generated['${k}'];\n`;
        writeFileSync(join(dir, `${k}.ts`), type + (rows ? rows.map((x, i) => `export const e${i}: T[number] = ${JSON.stringify(x)};`).join('\n') : `export const e: T = ${JSON.stringify(cut(v))};`));
      }
      writeFileSync(join(dir, 'tsconfig.json'), JSON.stringify({ extends: join(GAME, 'tsconfig.json'), compilerOptions: { types: [] }, include: ['*.ts'] }));
      const run = spawnSync(join(GAME, 'node_modules/.bin/tsc'), ['-p', dir], { encoding: 'utf8' });
      expect(run.stdout).toBe('');
      expect(run.status).toBe(0);
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });
  it('gives each entry the fields of its place', () => {
    for (const e of written) if (e.lines) expect(e.lines[0], e.id).toBeLessThanOrEqual((e as unknown as Sourced).lines[1]);
  });
});
