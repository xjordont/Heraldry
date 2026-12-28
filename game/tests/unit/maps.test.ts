// The 38 boards of data/generated/maps.json: the text they come from, the printed layouts, and the measurements that the solver relies on.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import maps from '../../extract/modules/maps.ts';
import { loadCtx } from '../../extract/lib/index.ts';
import type { MapSpec } from '../../src/data/gen.ts';
import * as G from '../../src/engine/geom.ts';
import { T_BLOCKING, T_IMPASSABLE, TAG } from '../../src/engine/types.ts';
import type { MapData, SizeCode, Sq } from '../../src/engine/types.ts';
import { assemble, boardIds, demandsOf, generate, isFail, lay, pack, piecesOf, Rnd, setupChoices, sideOf, turned, unpack, verify } from '../../src/setup/mapgen.ts';
import type { Piece } from '../../src/setup/mapgen.ts';
import { clearLine, discCells, distMap, failures, flood, foot, gridDist, KINDS, neighbours, rectCells, resolve, setDist, standMap, tagBits, touches, TYPE_NAMES } from '../../src/setup/terrain.ts';

const read = <T>(f: string): T => JSON.parse(readFileSync(new URL(`../../data/generated/${f}.json`, import.meta.url), 'utf8')) as T;
const SPECS = read<MapSpec[]>('maps'); const ctx = loadCtx(); const spec = (id: string): MapSpec => SPECS.find((s) => s.id === id)!;
const printed = (s: MapSpec): ReturnType<typeof assemble> => assemble(s, piecesOf(s), false);
const blank = (w: number, h: number, type: (x: number, y: number) => number = () => 0): MapData => ({
  id: 't', w, h, type: Uint8Array.from({ length: w * h }, (_, s) => type(s % w, (s / w) | 0)), tags: new Uint16Array(w * h), elev: new Int8Array(w * h), feat: new Int16Array(w * h).fill(-1), features: [], marks: {}, zones: {}, dark: false, climate: 'none',
});

describe('maps.json', () => {
  it('holds the boards of the 36 scenarios, Appendix A, and Appendix B, under the ids that the scenarios use', () => {
    const scen = read<{ id: string; lines: [number, number]; climate: string }[]>('scenarios');
    expect(SPECS.map((s) => `scn.${s.id}`)).toEqual([...scen.map((s) => s.id), 'scn.learn-1', 'scn.basic-1']); expect(boardIds().sort()).toEqual(SPECS.map((s) => s.id).sort());
    for (const s of scen) { const m = spec(s.id.slice(4)); expect([m.id, m.lines[0], m.climate]).toEqual([m.id, s.lines[0], s.climate]); }
    for (const s of SPECS) expect([s.id, s.w, s.h]).toEqual([s.id, ...(/^(learn|basic)/.test(s.id) ? [24, 24] : [36, 36])]);
  });
  it('is what the manuscript and the figures give today, and the same on every run', () => {
    const r = maps.run(ctx); expect(JSON.stringify(r.files['maps.json'])).toBe(JSON.stringify(SPECS));
    const odd = r.oddities ?? []; expect(odd.length).toBe(24); // RC530 and RC531 settled ten of RC529's 34 (the commit that reads RC531 dropped them from maps.ts). for (const o of odd) expect([o.line, o.what.length > 10, o.reading.length > 10]).toEqual([o.line, true, true]);
  });
  it('quotes its constraints from the lines that print them', () => {
    for (const s of SPECS) for (const c of s.constraints) {
      const m = c.text.match(/^\((\d+)\) (.+)$/s)!; const n = Number(m[1]); expect(ctx.ms.line(n).replace(/\*+/g, ''), c.text).toContain(m[2]);
      expect(n >= s.lines[0] && n <= s.lines[1], `${s.id} ${c.text}`).toBe(true);
    }
  });
  it('names only things that are on the board, so that no constraint is empty', () => {
    for (const s of SPECS) { const { placed } = printed(s); for (const c of s.constraints) for (const r of [c.a, ['edge', 'span', 'terrain', 'kind', 'ground'].includes(c.kind) ? undefined : c.b]) if (r) for (const part of r.split('|')) if (!(c.kind === 'count' || s.constraints.some((d) => d.kind === 'count' && d.min === 0))) expect(resolve(r, placed, s.w, s.h).length, `${s.id} ${part} in ${c.text}`).toBeGreaterThan(0); }
  });
  it('gives every element a class, a shape on the board, and a known kind of terrain', () => {
    for (const s of SPECS) {
      expect(new Set(s.elements.map((e) => e.id)).size, s.id).toBe(s.elements.length); expect(s.elements.some((e) => e.kind === 'zone'), s.id).toBe(true); expect(s.elements.some((e) => e.kind === 'edge'), s.id).toBe(true);
      for (const e of s.elements) {
        expect(['MANDATORY_POSITION', 'CONSTRAINED', 'ILLUSTRATIVE']).toContain(e.class); const c = unpack(e.shape, e.geom, s.w, s.h); expect(c.length, `${s.id} ${e.id}`).toBeGreaterThan(0); expect(c.every((q) => q >= 0 && q < s.w * s.h)).toBe(true); expect(pack(c, s.w)).toEqual({ shape: e.shape, geom: e.geom });
        const K = KINDS[e.kind]; if (['zone', 'edge', 'area', 'marker', 'monster'].includes(e.kind)) expect(K).toBeUndefined(); else expect([e.terrain, e.tags ?? []], `${s.id} ${e.id}`).toEqual([TYPE_NAMES[K.type], K.tags]);
      }
    }
  });
  it('keeps the notes of the figures, with today\'s line numbers', () => {
    const notes = SPECS.flatMap((s) => s.ambiguities.map((a) => [s, a] as const)); const figs = JSON.parse(readFileSync(new URL('../../../figures/src/scenario_specs.json', import.meta.url), 'utf8')) as Record<'scenarios' | 'appendix', Record<string, { undrawn?: unknown[]; ambiguities?: unknown[] }>>;
    const all = [...Object.values(figs.scenarios), ...Object.values(figs.appendix)]; const count = (k: 'undrawn' | 'ambiguities'): number => all.reduce((n, f) => n + (f[k]?.length ?? 0), 0);
    // RC530 settled the three notes that cite the figures' lines 13212, 13239, and 14252 (the Under Passage, Party A's edge, and the murky water), so maps.ts drops them.
    const settled = all.reduce((n, f) => n + ((f.ambiguities ?? []) as string[]).filter((x) => /\b(13212|13239|14252)\b/.test(x)).length, 0); expect(settled).toBe(3);
    expect([notes.length, SPECS.flatMap((s) => s.undrawn).length]).toEqual([count('ambiguities') - settled, count('undrawn')]); expect(notes.length).toBeGreaterThan(0);
    for (const [s, a] of notes) for (const n of a.match(/\b1\d{4}\b/g) ?? []) expect(Number(n) >= s.lines[0] && Number(n) <= s.lines[1], a).toBe(true);
  });
  it('gives every Monster, objective, and marker the name that its scenario prints', () => {
    let n = 0;
    for (const s of SPECS) {
      const text = Array.from({ length: s.lines[1] - s.lines[0] + 1 }, (_, i) => ctx.ms.line(s.lines[0] + i)).join('\n').replace(/\*+/g, '').toLowerCase();
      for (const e of s.elements) if (e.kind === 'monster' && !e.sem?.includes('group')) { n++; expect(text, `${s.id} ${e.id}`).toContain(e.name.replace(/ \d+$/, '').toLowerCase()); }
    }
    expect(n).toBeGreaterThan(50); const named = (id: string, e: string): string | undefined => spec(id).elements.find((x) => x.id === e)?.name;
    expect([named('ashlands-1', 'sen'), named('mire-2', 'sha'), named('mire-1', 'lch2'), named('mire-4', 'th2')]).toEqual(['Observatory Sentinel', 'Lizardfolk Scale-Shaman', 'Giant Leech Swarm', 'Thornling Sprouts']);
  });
  it('reads "near", with no distance, as within 3" (R-23), so that two squares at most lie between a thing and an edge', () => {
    let n = 0;
    for (const s of SPECS) for (const c of s.constraints) if (/\bnear\b/i.test(c.text)) {
      n++; if (c.kind === 'inside') expect(s.constraints.some((d) => d.kind !== 'inside' && d.text.slice(0, 7) === c.text.slice(0, 7) && /\bnear\b/i.test(d.text) && d.max !== undefined), `${s.id} ${c.text}`).toBe(true);
      else expect(c.max, `${s.id} ${c.text}`).toBeLessThanOrEqual(c.kind.startsWith('edge') ? 2 : 3);
    }
    expect(n).toBeGreaterThan(25);
  });
  it('writes in the house style', () => { expect(JSON.stringify(SPECS.map((s) => [s.elements.map((e) => [e.name, e.note])]))).not.toMatch(/[\u2014\u2018\u2019\u201c\u201d\u2026]/); });
});

describe('the printed layouts', () => {
  it.each(SPECS.map((s) => s.id))('%s meets every requirement of its text', (id) => {
    const s = spec(id); const { map, placed } = printed(s); expect(verify(s, map, placed, piecesOf(s))).toEqual([]);
    const g = generate(s, 1, { layout: 'printed' }); expect([g.report.fallback, g.report.failed]).toEqual([true, []]); expect(g.placed).toEqual(placed);
  });
  it('put a few printed distances where the text wants them', () => {
    const cases: [string, string, string, number, number][] = [
      ['ashlands-6', 'zA', 'zB', 50, 50], ['sun-drowned-2', 'lc1', 'alt', 8, 12], ['sun-drowned-1', 'boss', 'wel', 2, 4], ['learn-1', 'chest', '@centre', 10, 12], ['basic-1', 'e1', 'e2', 8, 99], ['greenmark-6', 'g1', 'tree', 13, 16],
    ];
    for (const [id, a, b, lo, hi] of cases) { const s = spec(id); const { placed } = printed(s); const v = setDist(s.w, resolve(a, placed, s.w, s.h)[0][1], resolve(b, placed, s.w, s.h)[0][1]); expect(v >= lo && v <= hi, `${id} ${a} to ${b} is ${v / 2}`).toBe(true); }
  });
  it('builds the Colossus with levels 1, 2, and 3 on a Blocking body (14099, 14101)', () => {
    const { map, placed } = printed(spec('sun-drowned-5')); expect(['coll', 'colb', 'cols', 'colc'].map((k) => map.elev[placed[k][0]])).toEqual([1, 2, 3, 3]);
    for (const s of placed.col) expect([map.type[s], map.features[map.feat[s]].type, !!(map.tags[s] & TAG.climbable)]).toEqual([0, T_BLOCKING, true]);
    expect([map.elev[placed.run[0]], map.elev[placed.hs[0]]]).toEqual([2, 3]); const g = G.gridOf(map); expect(placed.col.every((s) => g.body[s] === T_BLOCKING)).toBe(true);
  });
  it('puts whoever is on a Guard Tower at 2" on an Impassable body (13151, 13205)', () => {
    const { map, placed } = printed(spec('undermarches-4')); const g = G.gridOf(map); for (const id of ['gd1', 'gd2', 'c1', 'c2']) for (const s of placed[id]) expect([id, map.type[s], map.elev[s], g.body[s]]).toEqual([id, 0, 2, T_IMPASSABLE]);
  });
  it('gives the ground the rules that the text prints, and labels what only some Heroes meet', () => {
    const at = (id: string, e: string): { type: string; tags: number; sem: string[] } => { const { map, placed } = printed(spec(id)); const s = placed[e][0]; return { type: TYPE_NAMES[map.type[s]], tags: map.tags[s], sem: map.features[map.feat[s]].sem ?? [] }; };
    // The Sacred Grove is Difficult only for Heroes who fail a Check (12410), so no tag says so
    const grove = at('greenmark-6', 'grove'); expect([grove.type, grove.tags]).toEqual(['cover', tagBits(['natural'])]); expect(grove.sem).toEqual(expect.arrayContaining(['sacred-grove', 'difficult-by-class']));
    // A Hero who carries the Star Lens is the Light Source (12534), not the pedestal
    expect(at('ashlands-1', 'lens').sem).not.toContain('light-source');
    // The archway is Open Terrain (12562), and only its label says that it is sealed ground for the scenario to open
    const s = spec('ashlands-2'); const { map } = printed(s); const gate = map.features.filter((f) => f.sem?.includes('archway')); expect(gate.length).toBeGreaterThan(0); for (const f of gate) for (const q of f.cells) expect([map.type[q], map.tags[q] & TAG.door]).toEqual([0, 0]);
    // RC531 12666 settles what was an oddity: "an archway of **Blocking Terrain** in its centre. The archway becomes **Open Terrain** when the Gateway opens." The scenario keeps it Blocking until then.
    expect(ctx.ms.line(12666)).toContain('an archway of **Blocking Terrain** in its centre. The archway becomes **Open Terrain** when the Gateway opens.'); expect(maps.run(ctx).oddities!.find((o) => o.line === 12666)).toBeUndefined();
    // All the ground of the Throne of Ice is slippery (13764), its doorways, broken ice, and dais included
    const ice = printed(spec('pale-city-6')).map; ice.type.forEach((v, q) => { if (v < T_IMPASSABLE) expect(!!(ice.tags[q] & TAG.slippery), `square ${q}`).toBe(true); });
  });
  it('labels what items and rules ask for', () => {
    const sem = (id: string, t: string): number => printed(spec(id)).map.features.filter((f) => f.sem?.includes(t)).length;
    expect(sem('greenmark-2', 'standing-stone')).toBe(3); for (let n = 1; n <= 6; n++) expect(sem(`greenmark-${n}`, 'ancient-tree')).toBe(1); expect(sem('mire-4', 'ancient-tree')).toBe(1); expect(sem('ashlands-2', 'gate')).toBeGreaterThan(0); expect(sem('undermarches-4', 'threshold')).toBe(1);
  });
});

describe('constraints', () => {
  /** Each kind of check, on a small board, with one arrangement that passes and one that fails. */
  const w = 12; const at = (x: number, y: number): Sq => y * w + x; const box = (x: number, y: number, a: number, b: number): Sq[] => rectCells(w, w, x, y, a, b);
  const run = (kind: string, placed: Record<string, Sq[]>, q: { a?: string; b?: string; min?: number; max?: number } = {}, m = blank(w, w)): number => failures({ text: 't', kind, a: 'a*', b: 'b', ...q }, placed, m).length;
  const pair: [string, Record<string, Sq[]>, Record<string, Sq[]>, { a?: string; b?: string; min?: number; max?: number }?, MapData?][] = [
    ['count', { a1: [0], a2: [1] }, { a1: [0] }, { min: 2, max: 3 }], ['dist', { a1: [0], b: [at(3, 0)] }, { a1: [0], b: [at(3, 1)] }, { max: 3 }], ['dist', { a1: [0], a2: [at(4, 0)] }, { a1: [0], a2: [at(3, 1)] }, { b: undefined, min: 4 }],
    ['near', { a1: [0], b1: [2], b2: [at(9, 9)] }, { a1: [0], b1: [at(5, 5)], b2: [at(9, 9)] }, { b: 'b*', max: 2 }], ['touch', { a1: [0], b: [at(1, 1)] }, { a1: [0], b: [at(2, 1)] }], ['inside', { a1: [0], b: box(0, 0, 2, 2) }, { a1: [5], b: box(0, 0, 2, 2) }], ['outside', { a1: [5], b: box(0, 0, 2, 2) }, { a1: [0], b: box(0, 0, 2, 2) }],
    ['each', { a1: [0], b1: [0], b2: [5], a2: [5] }, { a1: [0], b1: [0], b2: [5], a2: [0] }, { b: 'b*', min: 1, max: 1 }], ['split', { a1: [0], a2: [9], b1: [0], b2: [9] }, { a1: [0], a2: [1], b1: [0, 1], b2: [9] }, { b: 'b*' }],
    ['box', { a1: box(1, 1, 3, 2) }, { a1: box(1, 1, 3, 3) }, { min: 2, max: 3 }], ['short', { a1: box(1, 1, 5, 2) }, { a1: box(1, 1, 5, 3) }, { max: 2 }], ['long', { a1: box(1, 1, 5, 2) }, { a1: box(1, 1, 7, 2) }, { max: 6 }], ['band', { a1: box(0, 2, 12, 3) }, { a1: [...box(0, 2, 12, 3), at(4, 5)] }, { min: 3, max: 3 }], ['thin', { a1: box(0, 2, 12, 2) }, { a1: box(0, 2, 12, 3) }, { min: 1, max: 2 }],
    ['even', { a1: [at(0, 0)], a2: [at(5, 0)], a3: [at(2, 4)] }, { a1: [at(0, 0)], a2: [at(1, 0)], a3: [at(11, 11)] }, { max: 2 }], ['edge', { a1: [at(3, 3)] }, { a1: [at(1, 3)] }, { b: 'NESW', min: 2 }], ['span', { a1: box(3, 0, 1, 12) }, { a1: box(3, 0, 1, 11) }, { b: 'NS' }],
    ['gaps', { a1: [at(3, 0)], a2: [at(3, 2)] }, { a1: [at(3, 0)], a2: [at(3, 1)] }, { min: 1, max: 2 }], ['nearer', { a1: [0], b1: [1], b2: [9] }, { a1: [0], b1: [9], b2: [1] }, { b: 'b1|b2' }], ['quarters', { a1: [at(1, 1)], a2: [at(9, 1)], a3: [at(1, 9)], a4: [at(9, 9)] }, { a1: [at(1, 1)], a2: [at(2, 1)], a3: [at(1, 9)], a4: [at(9, 9)] }],
    ['hidden', { a1: [at(5, 9)], b: [at(5, 1)] }, { a1: [at(5, 3)], b: [at(5, 1)] }, {}, blank(w, w, (_, y) => (y === 6 ? 3 : 0))], ['walk', { a1: [at(5, 3)], b: [at(5, 1)] }, { a1: [at(5, 9)], b: [at(5, 1)] }, {}, blank(w, w, (_, y) => (y === 6 ? 2 : 0))], ['shut', { a1: [at(5, 9)], b: [at(5, 1)] }, { a1: [at(5, 3)], b: [at(5, 1)] }, {}, blank(w, w, (_, y) => (y === 6 ? 2 : 0))],
    ['terrain', { a1: [at(1, 6)] }, { a1: [at(1, 5)] }, { b: 'impassable' }, blank(w, w, (_, y) => (y === 6 ? 2 : 0))],
    ['corners', { a1: box(0, 0, 3, 3), a2: box(9, 9, 3, 3) }, { a1: box(0, 0, 3, 3), a2: box(9, 0, 3, 3) }, { b: undefined }], ['corners', { a1: box(9, 0, 3, 3), a2: box(0, 9, 3, 3) }, { a1: box(9, 0, 3, 3), a2: box(1, 9, 3, 3) }, { b: undefined }],
    ['corners', { a1: box(2, 2, 2, 2), a2: box(8, 8, 2, 2), b: box(4, 4, 4, 4) }, { a1: box(2, 2, 2, 2), a2: box(2, 8, 2, 2), b: box(4, 4, 4, 4) }], ['corners', { a1: box(8, 2, 2, 2), a2: box(2, 8, 2, 2), b: box(4, 4, 4, 4) }, { a1: box(5, 1, 2, 2), a2: box(5, 9, 2, 2), b: box(4, 4, 4, 4) }],
    ['edges', { a1: [at(2, 5)], a2: [at(5, 9)] }, { a1: [at(2, 5)], a2: [at(1, 7)] }, { max: 2 }], ['edges', { a1: [at(1, 1)], a2: [at(0, 6)] }, { a1: [at(1, 1)], a2: [at(6, 6)] }, { max: 2 }],
    ['sides', { a1: [at(2, 2)], a2: [at(3, 1)], a3: [at(2, 9)], b: box(0, 5, 12, 2) }, { a1: [at(2, 2)], a2: [at(3, 1)], a3: [at(4, 4)], b: box(0, 5, 12, 2) }, { min: 1 }], ['sides', { a1: [at(2, 2)], a2: [at(9, 1)], b: box(5, 0, 2, 12) }, { a1: [at(2, 2)], a2: [at(5, 1)], b: box(5, 0, 2, 12) }, { min: 1 }],
    ['spread', { a1: [at(5, 1)], a2: [at(5, 5)], a3: [at(5, 10)], b: box(4, 0, 3, 12) }, { a1: [at(5, 1)], a2: [at(5, 2)], a3: [at(5, 10)], b: box(4, 0, 3, 12) }, { max: 1 }], ['spread', { a1: [at(1, 5)], a2: [at(5, 5)], a3: [at(9, 5)], b: box(0, 4, 12, 3) }, { a1: [at(0, 5)], a2: [at(4, 5)], a3: [at(11, 5)], b: box(0, 4, 12, 3) }, { max: 1 }],
    ['ground', {}, {}, { a: undefined, b: 'slippery' }],
  ];
  /** The one kind that looks at the ground and not at what lies on it. */
  const slick = (q: Sq): MapData => { const m = blank(w, w, (_, y) => (y === 6 ? 2 : 0)); m.type.forEach((v, s) => { if (v === 0 && s !== q) m.tags[s] = tagBits(['slippery']); }); return m; };
  it.each(pair.map(([k, , , q], i) => [k, i, q] as const))('%s (%i) tells a legal arrangement from an illegal one', (kind, i) => { const [, good, bad, q, m] = pair[i]; const ice = kind === 'ground'; expect(run(kind, good, q, ice ? slick(-1) : m)).toBe(0); expect(run(kind, bad, q, ice ? slick(at(3, 3)) : m)).toBeGreaterThan(0); });
  it('fails when what it names is missing, or when it does not know the kind', () => { expect(run('dist', { b: [0] }, { max: 3 })).toBe(1); expect(run('dist', { a1: [0] }, { max: 3 })).toBe(1); expect(run('nonsense', { a1: [0], b: [1] })).toBe(1); });
  it('uses only kinds that these cases cover', () => { const seen = new Set([...pair.map((p) => p[0]), 'elev', 'kind']); for (const s of SPECS) for (const c of s.constraints) expect([...seen], c.text).toContain(c.kind); });
  it('notices when any one marker, Monster, or zone of a printed layout moves far from where the text puts it', () => {
    let caught = 0; let moved = 0;
    for (const s of SPECS) { const pieces = piecesOf(s); const { map, placed } = assemble(s, pieces, false); for (const id of new Set(s.constraints.filter((c) => ['dist', 'inside', 'near'].includes(c.kind) && c.max !== undefined).flatMap((c) => resolve(c.a!, placed, s.w, s.h).map(([i]) => i)))) { if (placed[id].length > 1) continue; moved++; const far = [0, s.w - 1, s.w * (s.h - 1), s.w * s.h - 1].map((q) => { const p = { ...placed, [id]: [q] }; return s.constraints.some((c) => failures(c, p, map).length > 0); }); if (far.filter(Boolean).length >= 3) caught++; } }
    expect(moved).toBeGreaterThan(80); expect(caught).toBe(moved);
  });
  it('notices an arrangement of a printed layout that keeps its distances but not its sense', () => {
    /** Lines of the constraints that a printed layout breaks once its pieces have been changed. */
    const broken = (id: string, change: (p: Record<string, Piece>, w: number) => void): number[] => { const s = spec(id); const ps = piecesOf(s).map((p) => ({ ...p, cells: [...p.cells] })); change(Object.fromEntries(ps.map((p) => [p.id, p])), s.w); const { map, placed } = assemble(s, ps, false); return [...new Set(s.constraints.filter((c) => failures(c, placed, map).length).map((c) => Number(c.text.slice(1, 6))))]; };
    const shift = (p: Piece, by: number): void => { p.cells = p.cells.map((s) => s + by); }; const n = 28;
    for (const [id, line] of [['greenmark-2', 12245], ['greenmark-5', 12464], ['ashlands-3', 12755], ['undermarches-1', 13080], ['undermarches-4', 13316], ['pale-city-1', 13554], ['sun-drowned-3', 14105], ['mire-3', 14554]] as const) {
      expect(broken(id, () => {}), id).toEqual([]);
      // Zone B in a corner beside zone A, 20" away, instead of in the opposite one
      expect(broken(id, (p, w) => { const a = p.zA.cells[0]; p.zB.cells = rectCells(w, w, a % w ? 0 : n, a < w ? 0 : n, 8, 8); }), id).toContain(line);
    }
    expect(broken('ashlands-1', (p, w) => { const [a, b] = [p.p1, p.p2]; const ax = Math.min(...a.cells.map((s) => s % w)); const bx = Math.min(...b.cells.map((s) => s % w)); shift(b, ax - bx); })).toContain(12598);
    expect(broken('undermarches-5', (p, w) => { shift(p.f2, -6 * w); })).toContain(13362);
    expect(broken('undermarches-2', (p, w) => { const north = Math.min(...p.chasm.cells); for (const id in p) if (/^c\d$/.test(id)) p[id].cells = [w * 2 + 4 * Number(id.slice(1))]; expect(north).toBeGreaterThan(w * 3); })).toContain(13120);
    expect(broken('greenmark-2', (p, w) => { p.c1.cells = [w * 10]; p.c2.cells = [w * 25]; })).toContain(12213);
    expect(broken('undermarches-6', (p) => { p.dark.cells = p.dark.cells.filter((s) => !p.tu1.cells.includes(s)); })).toContain(13435);
    expect(broken('undermarches-6', (p) => { p.dark.cells = [...p.dark.cells, p.sc1.cells[0]].sort((a, b) => a - b); })).toContain(13435);
    expect(broken('pale-city-6', (p) => { for (const id in p) if (p[id].kind === 'icedoor') p[id].kind = 'doorway'; })).toContain(13868);
    expect(broken('greenmark-6', (p) => { p.grove.kind = 'clearing'; })).toContain(12513);
    expect(broken('sun-drowned-6', (p, w) => { p.c1.cells = [w * 12 + 6]; })).toContain(14287);
    expect(broken('ashlands-5', (p, w) => { p.c1.cells = [w * 18 + 17]; })).toContain(12886);
  });
});

describe('Grid measurement', () => {
  it('agrees with the engine about distance and adjacency (604 to 610)', () => {
    const w = 17; const d = distMap(w, 13, [40, 100]); for (let s = 0; s < w * 13; s++) { expect(d[s]).toBe(Math.min(G.distSq(w, 40, s), G.distSq(w, 100, s))); expect(gridDist(w, 40, s)).toBe(G.distSq(w, 40, s)); expect(touches(w, [40], [s])).toBe(neighbours(w, 13, 40).includes(s)); }
  });
  it('agrees with the engine about sight between two squares, on every printed board', () => {
    let seen = 0; let shut = 0;
    for (const s of SPECS) { const { map } = printed(s); if (map.elev.some((e) => e !== 0)) continue; const g = G.gridOf(map); const r = new Rnd(5, s.id); for (let k = 0; k < 400; k++) { const a = r.below(s.w * s.h); const b = r.below(s.w * s.h); if (a === b || map.type[a] >= T_IMPASSABLE || map.type[b] >= T_IMPASSABLE) continue; const got = clearLine(map, a, b); expect(got, `${s.id} ${a} ${b}`).toBe(G.sight(g, a, b) >= G.SIGHT.cover); if (got) seen++; else shut++; } }
    expect(Math.min(seen, shut)).toBeGreaterThan(500);
  });
  it('agrees with the engine about where a footprint stands', () => {
    for (const s of SPECS) { const { map } = printed(s); const g = G.gridOf(map); for (const [n, sz] of [[1, 1], [2, 2], [3, 3]] as [number, SizeCode][]) { const st = standMap(map, n); for (let q = 0; q < s.w * s.h; q++) if (!!st[q] !== (G.onBoard(s.w, s.h, q, sz) && G.fits(g, q, sz))) throw new Error(`${s.id}: ${n} at ${q}`); } }
  });
  it('walks round corners as 4.4.3 says, and takes stairs but not walls', () => {
    const m = blank(3, 3, (x, y) => ((x === 1 && y === 0) || (x === 0 && y === 1) ? 2 : 0)); expect([...flood(m, [0], 1)].reduce((a, b) => a + b, 0)).toBe(1);
    const h = blank(5, 1); h.elev[2] = 1; h.elev[3] = 2; expect([...flood(h, [0], 1)]).toEqual([1, 1, 0, 0, 0]); h.tags[2] = tagBits(['stair']); expect([...flood(h, [0], 1)]).toEqual([1, 1, 1, 1, 0]);
  });
  it('draws discs and rectangles on whole squares', () => { expect(discCells(9, 9, 9, 9, 3).length).toBe(9); expect(rectCells(9, 9, 7, 7, 4, 4)).toEqual([70, 71, 79, 80]); expect(foot(9, 9, 80, 2)).toBeNull(); expect(foot(9, 9, 0, 2)).toEqual([0, 1, 9, 10]); });
});

describe('the generator', () => {
  it('draws whole numbers in range, the same for the same seed and board', () => {
    const a = new Rnd(7, 'x'); const b = new Rnd(7, 'x'); const c = new Rnd(8, 'x'); const xs = Array.from({ length: 300 }, () => a.int(-3, 9)); expect(xs).toEqual(Array.from({ length: 300 }, () => b.int(-3, 9))); expect(xs).not.toEqual(Array.from({ length: 300 }, () => c.int(-3, 9)));
    expect([Math.min(...xs), Math.max(...xs), xs.every(Number.isInteger)]).toEqual([-3, 9, true]); expect(new Set(xs).size).toBe(13);
  });
  it('refuses a board that it does not know, and falls back to the printed layout when its budget runs out', () => {
    expect(() => lay({ id: 'nowhere', w: 36, h: 36, climate: 'none' }, new Rnd(1, 'n'))).toThrow('No layout for nowhere'); expect(isFail(new Error('x'))).toBe(false);
    const s = spec('basic-1'); const never: MapSpec = { ...s, constraints: [...s.constraints, { text: '(1) never', kind: 'count', a: 'e*', min: 9 }] }; const g = generate(never, 3);
    expect([g.report.fallback, g.report.passed, g.report.failed.length]).toEqual([true, 0, 1]); expect(g.placed).toEqual(printed(s).placed);
  });
  it('makes room for a Huge footprint where the board allows, and says where it cannot', () => {
    const wide = generate(spec('greenmark-3'), 4, { forFootprints: [3] }); expect([wide.report.fallback, wide.report.tight]).toEqual([false, []]);
    const low = generate(spec('ashlands-4'), 4, { forFootprints: [3] }); expect(low.report.fallback).toBe(false); expect(low.report.tight.length).toBeGreaterThan(0);
  });
  it('stops looking for room that a board has not got, or that it has not found in a few tries', () => {
    let asked = 0;
    for (const s of SPECS) for (const seed of [1, 2]) {
      const { report } = generate(s, seed, { forFootprints: [2, 3] }); expect(report.fallback, `${s.id} ${seed}`).toBe(false); asked++;
      if (report.tight.length) expect(report.attempts, `${s.id} ${seed}`).toBeLessThan(30);
      if (demandsOf(s.id).snug) expect(report.tight.length, `${s.id} ${seed} has room after all`).toBeGreaterThan(0);
    }
    expect(asked).toBe(76);
  });
  it('gives the pieces with their printed names, their kinds, and their labels', () => {
    const g = generate(spec('ashlands-2'), 5); expect(g.pieces.map((p) => p.id)).toEqual(Object.keys(g.placed)); for (const p of g.pieces) expect(g.placed[p.id]).toEqual(p.cells);
    for (const s of SPECS) { const { pieces, map } = generate(s, 3); const by = new Map(pieces.map((p) => [p.id, p])); for (const [id, cells] of Object.entries(map.marks)) { const p = by.get(id)!; expect([p.cells, p.name.length > 0], `${s.id} ${id}`).toEqual([cells, true]); } }
    // A third Glowing Fungi Patch is not in the figure, but some boards have one (12946), and it gives Light like the others
    let third = 0; for (let seed = 1; seed <= 12; seed++) { const fungi = generate(spec('undermarches-1'), seed).pieces.filter((p) => /^fu\d$/.test(p.id)); if (fungi.length === 3) third++; for (const p of fungi) expect([p.name, p.sem.includes('light-source')], `seed ${seed} ${p.id}`).toEqual(['Glowing Fungi Patch', true]); }
    expect(third).toBeGreaterThan(2); expect(third).toBeLessThan(12);
  });
  it('gives five starting points for random Monster Groups, which is the most that can be in play (10.6.4, 10.6.5)', () => { for (const s of SPECS) if (!demandsOf(s.id).noGroups) expect([s.id, ['g1', 'g2', 'g3', 'g4', 'g5'].every((g) => printed(s).placed[g]?.length)]).toEqual([s.id, true]); });
});

describe('what the parties choose', () => {
  it('quotes each choice from the line that gives it, and gives the winner every choice that the text leaves open (11212)', () => {
    const free: string[] = [];
    for (const s of SPECS) {
      const all = setupChoices(s); expect(new Set(all.map((c) => c.id)).size, s.id).toBe(all.length);
      for (const c of all) {
        expect(ctx.ms.line(c.line).replace(/\*+/g, ''), `${s.id} ${c.id}`).toContain(c.quote); expect(c.line === 11212 || (c.line >= s.lines[0] && c.line <= s.lines[1]), `${s.id} ${c.id}`).toBe(true);
        if (c.when === 'before') expect(c.options!.length, `${s.id} ${c.id}`).toBeGreaterThan(1);
        if (c.marks) expect(resolve(c.marks, printed(s).placed, s.w, s.h).length, `${s.id} ${c.marks}`).toBeGreaterThan(0);
        const { placed } = printed(s); const moved = new Set(c.marks ? resolve(c.marks, placed, s.w, s.h).map(([i]) => i) : []);
        if (c.when === 'after' && !s.constraints.some((k) => resolve(k.a ?? '', placed, s.w, s.h).some(([i]) => moved.has(i)))) free.push(`${s.id} ${c.id}`);
      }
      expect(all.some((c) => c.id === 'zone' && c.who === 'winner'), s.id).toBe(s.id !== 'undermarches-3');
    }
    // Constraints limit every placement but one, for which 13210 prints no distance
    expect(free).toEqual(['undermarches-4 group']);
    const who = (id: string): string[] => setupChoices(spec(id)).map((c) => `${c.id} ${c.who}`); expect([who('greenmark-5'), who('undermarches-3'), who('sun-drowned-3')]).toEqual([['zone winner', 'camp winner'], ['exit winner'], ['zone winner', 'plates alternate']]);
  });
  it('names the side of a zone', () => { expect([rectCells(24, 24, 0, 0, 24, 6), rectCells(24, 24, 18, 0, 6, 24), rectCells(24, 24, 16, 0, 8, 8), rectCells(24, 24, 0, 16, 8, 8)].map((c) => sideOf(24, 24, c))).toEqual(['N', 'E', 'NE', 'SW']); });
  it('refuses a choice that the text does not offer', () => {
    expect(() => generate(spec('greenmark-3'), 1, { choose: { zone: 'NW' } })).toThrow('greenmark-3 has no zone at NW: choose N, S'); expect(() => generate(spec('greenmark-3'), 1, { choose: { exit: 'N' } })).toThrow('greenmark-3 has no exit at N'); expect(() => generate(spec('greenmark-3'), 1, { choose: { camp: 'NW' } })).toThrow('greenmark-3 has no Camp');
    expect(() => generate(spec('undermarches-3'), 1, { choose: { zone: 'N' } })).toThrow('undermarches-3 has no zone at N'); for (const camp of [0, 15 * 36 + 15, 7 * 36 + 8, 25 * 36 + 25]) expect(() => generate(spec('greenmark-5'), 1, { choose: { camp } }), `${camp}`).toThrow('no Camp at');
  });
  it('leaves a board alone when nobody has chosen, and when it already lies as chosen', () => {
    for (const s of SPECS) { const g = generate(s, 11); expect(generate(s, 11, { choose: {} }), s.id).toEqual(g); const c = setupChoices(s).find((x) => x.id === 'zone' || x.id === 'exit')!; const at = sideOf(s.w, s.h, g.placed[c.id === 'exit' ? 'mx' : g.placed.zA ? 'zA' : 'zs']); expect(turned(s, g, { [c.id]: at }), s.id).toBe(g); }
  });
});
