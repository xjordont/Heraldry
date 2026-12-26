// Every printed map against its data, and a contact sheet of the 36. Called by tools/outcomes.ts --maps.
// The board is looked at as the game lays it, with its Heroes, Monsters, and objects, in both modes, at each size, from several seeds; and once more as the book draws it.
// A Medium combatant that walks, climbs, jumps 2", swims, and opens doors starts from the first Hero's square and has to come to everything.
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Db } from '../src/data/load.ts';
import type { MapSpec } from '../src/data/gen.ts';
import { cellsOf, fits, grid, onBoard } from '../src/engine/geom.ts';
import { EXITS } from '../src/engine/move.ts';
import { objCells } from '../src/engine/space.ts';
import type { MapData, Sq, State } from '../src/engine/types.ts';
import { demandsOf, generate, piecesOf } from '../src/setup/mapgen.ts';
import { flood, neighbours, standable } from '../src/setup/terrain.ts';
import { launch } from './browsers.ts';
import { invariants } from './invariants.ts';

export interface Look { /** What is wrong. */ bad: string[]; /** Out of reach because the text itself closes it. */ shut: string[]; checks: number }
/** Everything on a board that is laid out: does it fit, and can a Medium walker come to it? */
export function checkBoard(s: State, id: string, size: number): Look {
  const { map } = s, { w, h } = map, bad: string[] = invariants(s).slice(), shut: string[] = [], g = grid(s), def = demandsOf(id), n = w * h; let checks = 0;
  const closed = new Set([...(def.free ?? []), ...(def.sealed ?? [])]), heroes = s.units.filter((u) => u.kind === 'hero' && u.at === 'in');
  if (!heroes.length) return { bad: [...bad, 'no Hero stands on the board'], shut, checks };
  const seen = flood(map, [heroes[0].sq], 1, { doors: true, climb: true, jump: 2 });
  const near = (l: readonly Sq[]): boolean => l.some((q) => q >= 0 && q < n && (seen[q] || neighbours(w, h, q).some((x) => seen[x])));
  const reach = (what: string, l: readonly Sq[], key = what): void => { checks++; if (!near(l)) (closed.has(key) ? shut : bad).push(`${what} cannot be reached`); };
  const inside = (what: string, l: readonly Sq[]): void => { checks++; if (!l.length || l.some((q) => q < 0 || q >= n)) bad.push(`${what} is off the board`); };
  for (const f of map.features) inside(`the terrain ${f.id}`, f.cells);
  for (const [k, l] of Object.entries(map.marks)) { inside(`the mark ${k}`, l); reach(`the mark ${k}`, l, k); }
  for (const k of ['A', 'B']) { const z = map.zones[k]; if (!z?.length) continue; checks++; const ok = z.filter((q) => seen[q]).length; if (ok < size) bad.push(`zone ${k}: ${ok} squares can be reached, for ${size} Heroes`); }
  for (const u of heroes) { const x = EXITS.of(s, u); if (x) { checks++; if (!x.cells.some((q) => seen[q])) bad.push(`${u.name} has no way out that can be reached`); } }
  for (const u of s.units) {
    if (u.at !== 'in') continue;
    if (!onBoard(w, h, u.sq, u.sz)) { bad.push(`${u.name} hangs over the edge`); continue; }
    checks++;
    // A Monster that is still a statue is part of the terrain that is drawn for it (the Cursed Colossus).
    if (u.kind !== 'thing' && !u.still && !fits(g, u.sq, u.sz)) bad.push(`${u.name} stands in terrain where it does not fit`);
    reach(`${u.name}${u.side === 2 ? ` of Group ${u.group}` : ''}`, cellsOf(w, u.sq, u.sz), String(u.x?.key ?? u.name));
  }
  for (const o of s.objs) {
    if (o.gone || o.held >= 0 || o.sq < 0) continue;
    const l = objCells(o); inside(o.name, l); reach(`${o.name} (${o.key})`, l, o.key); checks++;
    // An object may be terrain itself (with HP, as a barricade), or stand in terrain that carries its mark. Anything else needs ground to stand on.
    if (!l.some((q) => standable(map, q, { doors: true })) && !s.patches.some((p) => p.obj === o.id) && !map.features.some((f) => f.cells.includes(o.sq) && (f.id === o.key || s.units.some((u) => u.kind === 'thing' && u.x?.obj === o.id) || map.marks[f.id] || map.marks[o.key]?.includes(o.sq)))) bad.push(`${o.name} (${o.key}) stands in a wall`);
  }
  return { bad, shut, checks };
}
/** The drawing of the book: every piece lies on its board, and is in the finished map, with its zones and marks. */
export function checkPrinted(spec: MapSpec): string[] {
  const out: string[] = [], n = spec.w * spec.h, drawn = piecesOf(spec);
  for (const p of drawn) if (!p.cells.length || p.cells.some((q) => q < 0 || q >= n)) out.push(`${p.id} (${p.name}) is off the board`);
  for (const size of [1, 2, 3, 4] as const) {
    const g = generate(spec, 1, { layout: 'printed', size }), has = new Set([...g.pieces.map((p) => p.id), ...Object.keys(g.placed)]);
    out.push(...g.report.failed.map((x) => `as printed, for ${size}: ${x}`));
    if (g.map.w !== spec.w || g.map.h !== spec.h) out.push('the finished map has another size');
    for (const p of drawn) if (!has.has(p.id)) out.push(`${p.id} (${p.name}) is missing in the finished map`);
    for (const p of drawn) if (p.kind === 'zone' && !(g.placed[p.id]?.length)) out.push(`${p.id} has no squares`);
  }
  return [...new Set(out)];
}

/* ----------------------------------------------------------------- the sheet */

const root = join(import.meta.dirname, '..');
/** Pictures of these states by the board of the game: one PNG for each climate, and one of all. */
export async function contact(states: { title: string; s: State }[], out: string, px = 720): Promise<string[]> {
  const { build } = await import('esbuild'), sharp = (await import('sharp')).default;
  mkdirSync(out, { recursive: true });
  const js = await build({ stdin: { resolveDir: root, loader: 'ts', contents: `import { createBoard } from './src/board/index.ts'; import { art, artFor, crop } from './src/ui/assets.ts'; import { loadDb } from './src/data/load.ts'; import { openEngine } from './src/game/engine.ts';
(window as any).open_ = async () => openEngine(await loadDb());
let b: any = null; const host = document.getElementById('host')!;
(window as any).show = (s: any) => { const m = s.map; s.map = { ...m, type: Uint8Array.from(m.type), tags: Uint16Array.from(m.tags), elev: Int8Array.from(m.elev), feat: Int16Array.from(m.feat) }; b?.destroy(); host.replaceChildren(); b = createBoard(host, { art: { entry: artFor, crop, load: art }, overview: false, reducedMotion: true, names: false }); b.setState(s); b.setOverlay('deploy', { yours: s.map.zones.A ?? [], rival: s.map.zones.B ?? [] }); b.fit(false); };` },
    bundle: true, write: false, format: 'iife', target: ['chrome120'], loader: { '.json': 'json' }, charset: 'utf8', legalComments: 'none' });
  const safe = (t: string): string => t.replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--');
  const text = (id: string, file: string): string => { const f = join(root, '.cache', file); return existsSync(f) ? `<script type="text/plain" id="${id}">${readFileSync(f, 'utf8')}</script>` : ''; };
  const browser = await launch('chromium'), shots: { title: string; png: Buffer }[] = [], files: string[] = [];
  try {
    const page = await browser.newPage({ viewport: { width: px, height: px } }), errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.setContent(`<!DOCTYPE html><html><body style="margin:0;background:#FCFAF5"><div id="host" style="width:${px}px;height:${px}px;position:relative;overflow:hidden"></div>${text('hs-data', 'data.b64')}${text('hs-codex', 'codex.b64')}${text('hs-art', 'art.b64')}<script>${safe(js.outputFiles[0].text)}</script></body></html>`);
    await page.evaluate(() => (window as unknown as { open_: () => Promise<unknown> }).open_());
    for (const { title, s } of states) {
      const m = s.map as MapData;
      await page.evaluate((x) => (window as unknown as { show: (s: unknown) => void }).show(x), JSON.parse(JSON.stringify({ ...s, map: { ...m, type: [...m.type], tags: [...m.tags], elev: [...m.elev], feat: [...m.feat] } })));
      await page.waitForTimeout(500);
      shots.push({ title, png: await page.screenshot() });
    }
    if (errors.length) throw new Error(errors[0]);
  } finally { await browser.close(); }
  const head = 34, sheet = async (file: string, l: typeof shots, cols: number, one: number): Promise<void> => {
    const rows = Math.ceil(l.length / cols), W = cols * (one + 12) + 12, H = rows * (one + head + 8) + 8, esc = (t: string): string => t.replace(/&/g, '&amp;').replace(/</g, '&lt;');
    const parts = await Promise.all(l.map(async ({ title, png }, i) => { const left = 12 + (i % cols) * (one + 12), top = 8 + Math.floor(i / cols) * (one + head + 8); return [{ input: await sharp(png).resize(one, one).png().toBuffer(), left, top: top + head }, { input: Buffer.from(`<svg width="${one}" height="${head}"><text x="2" y="24" font-size="${one > 500 ? 22 : 17}" font-family="sans-serif" font-weight="bold">${esc(title)}</text></svg>`), left, top }]; }));
    await sharp({ create: { width: W, height: H, channels: 3, background: '#ffffff' } }).composite(parts.flat()).png().toFile(join(out, file)); files.push(join(out, file));
  };
  for (let i = 0; i < shots.length; i += 6) await sheet(`${states[i].s.map.climate}.png`, shots.slice(i, i + 6), 3, px);
  await sheet('all-36.png', shots, 6, Math.round(px * 0.6));
  return files;
}
export interface MapRow { id: string; boards: number; checks: number; fallback: number; bad: Map<string, number>; shut: Set<string> }
/** Lays every scenario out in each mode, at each size, from each seed. */
export function maps(db: Db, ids: string[], seeds: number[], lay: (scenario: string, mode: 'pve' | 'pvpve', size: number, seed: number) => State): { rows: MapRow[]; pictures: { title: string; s: State }[] } {
  const rows: MapRow[] = [], pictures: { title: string; s: State }[] = [];
  for (const id of ids) {
    const key = id.slice(4), spec = db.maps.all.find((m) => m.id === id || m.id === key)!, name = db.scenarios.all.find((x) => x.id === id)?.name ?? id, row: MapRow = { id, boards: 0, checks: 0, fallback: 0, bad: new Map(), shut: new Set() }, note = (x: string): void => { row.bad.set(x, (row.bad.get(x) ?? 0) + 1); };
    for (const x of checkPrinted(spec)) note(x);
    for (const mode of ['pve', 'pvpve'] as const) for (const size of [1, 2, 3, 4] as const) for (const seed of seeds) {
      const at = `${mode}, ${size} a side, seed ${seed}`;
      try {
        const s = lay(id, mode, size, seed), l = checkBoard(s, spec.id, size), g = generate(spec, seed, { size, mode }).report;
        row.boards++; row.checks += l.checks; if (g.fallback) row.fallback++;
        for (const x of l.bad) note(`${at}: ${x}`);
        for (const x of l.shut) row.shut.add(x);
        if (mode === 'pvpve' && size === 4 && seed === seeds[0]) pictures.push({ title: `${key}: ${name}`, s });
      } catch (e) { note(`${at}: ${(e as Error).message}`); }
    }
    rows.push(row);
  }
  return { rows, pictures };
}
