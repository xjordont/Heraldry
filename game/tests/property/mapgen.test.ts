// Every board of the 38, with 50 seeds each: the printed distances hold, everyone can get where the scenario sends them, and a seed is a map.
// The routes are checked with the engine's own movement (path.ts), not with the solver's.
import { readFileSync } from 'node:fs';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { MapSpec } from '../../src/data/gen.ts';
import { gridOf, SIDE } from '../../src/engine/geom.ts';
import { emptyOcc, moverFor, reach } from '../../src/engine/path.ts';
import { T_BLOCKING, T_IMPASSABLE, TAG } from '../../src/engine/types.ts';
import type { MapData, SizeCode, Sq, Unit } from '../../src/engine/types.ts';
import { assemble, demandsOf, generate, piecesOf, setupChoices, sideOf, turned, verify } from '../../src/setup/mapgen.ts';
import type { Generated } from '../../src/setup/mapgen.ts';
import { edgeGap, failures, neighbours, setDist } from '../../src/setup/terrain.ts';

const SPECS = JSON.parse(readFileSync(new URL('../../data/generated/maps.json', import.meta.url), 'utf8')) as MapSpec[];
const SEEDS = Array.from({ length: 50 }, (_, i) => i + 1);
/** Boards on which solid ground reaches into the deployment zones, because the parties enter through caves and tunnels. */
const TUNNELS = new Set(['undermarches-1', 'undermarches-5', 'undermarches-6', 'pale-city-5']);
/** Markers that the text fixes to a door or a wall: the Binding Points are on the hinges and the lock (12850). */
const FIXED: Record<string, string[]> = { 'ashlands-6': ['bp1', 'bp2', 'bp3'] };

/** The whole map as bytes, typed arrays included. */
const bytes = (g: Generated): string => JSON.stringify(g, (_, v: unknown) => (ArrayBuffer.isView(v) ? `${v.constructor.name}:${Buffer.from(v.buffer, v.byteOffset, v.byteLength).toString('base64')}` : v));
/** Opens the doors, which a scenario's rules do during play. */
const opened = (m: MapData): MapData => { const type = m.type.slice(); for (let s = 0; s < type.length; s++) if (m.tags[s] & TAG.door) type[s] = 0; return { ...m, type }; };
/** Squares that a combatant of a Size can cover, from the first zone, by the engine's movement rules. */
function covers(map: MapData, from: readonly Sq[], sz: SizeCode, over: { noClimb: boolean; noJump: boolean }): Uint8Array {
  const g = gridOf(map); const o = emptyOcc(g.w, g.h, 1); const out = new Uint8Array(g.n); const k = SIDE[sz];
  for (const sq of from) {
    const m = moverFor({ groups: [] }, { id: 0, kind: 'hero', side: 0, group: 0, sz, sq, z: 0, spd: 12, cond: [] } as unknown as Unit, over);
    if (sq % g.w > g.w - k || sq >= g.w * (g.h - k + 1)) continue;
    const { cost } = reach(g, o, m, 4000); let n = 0;
    for (let s = 0; s < g.n; s++) if (cost[s] >= 0) { n++; for (let j = 0; j < k; j++) for (let i = 0; i < k; i++) out[s + j * g.w + i] = 1; }
    if (n > 20) break; // The rest of the zone joins up, or the checks below say so
  }
  return out;
}

describe.each(SPECS.map((s) => [s.id, s] as const))('%s', (id, spec) => {
  const need = demandsOf(id); const { w, h } = spec;
  it('keeps every printed distance, lets everyone through, and repeats itself, for 50 seeds', () => {
    const maps = new Set<string>();
    for (const seed of SEEDS) {
      const g = generate(spec, seed); const { map, placed, report } = g; const say = (x: string): string => `${id}, seed ${seed}: ${x}`;
      expect([report.fallback, report.failed], say('fell back')).toEqual([false, []]);
      for (const c of spec.constraints) expect(failures(c, placed, map), say(c.text)).toEqual([]);

      // One surface for each square, held by the last feature laid there
      const owner = new Int16Array(w * h).fill(-1); map.features.forEach((f, i) => { for (const s of f.cells) owner[s] = i; }); expect(owner, say('one surface')).toEqual(map.feat);
      for (let s = 0; s < w * h; s++) if (map.feat[s] < 0 && (map.type[s] || map.tags[s] || map.elev[s])) throw new Error(say(`bare square ${s} has terrain`));

      // Whatever stands on the board stands on legal ground, out of the deployment zones, and never on another marker
      const zones = ['zA', 'zB'].flatMap((z) => (placed[z] && !need.together ? placed[z] : []));
      for (const [k, cells] of Object.entries(map.marks)) if (!map.features.some((f) => f.id === k)) for (const s of cells) { expect(map.type[s] >= T_IMPASSABLE, say(`${k} is on solid ground`)).toBe(!!FIXED[id]?.includes(k)); expect(zones, say(`${k} is in a zone`)).not.toContain(s); }
      if (!TUNNELS.has(id)) for (const s of zones) expect(map.type[s], say(`solid ground in a zone at ${s}`)).toBeLessThan(T_IMPASSABLE);

      // The engine's own movement reaches every marker, Monster, zone, and exit
      const open = opened(map); const start = placed.zA ?? placed.zs ?? []; const how = { noClimb: !need.climb, noJump: !need.jump }; const seen = covers(open, start, 1, how);
      const near = (cells: readonly Sq[], cov: Uint8Array, r = 1): boolean => { let ring: readonly Sq[] = cells; for (let i = 0; i <= r; i++) { if (ring.some((s) => cov[s])) return true; ring = ring.flatMap((s) => neighbours(w, h, s)); } return false; };
      for (const [k, cells] of [...Object.entries(map.marks), ...Object.entries(map.zones).map(([z, c]) => [`z${z}`, c] as const)]) if (!need.free?.includes(k) && !(k.startsWith('z') && !placed[k])) expect(near(cells, seen), say(`${k} cannot be reached`)).toBe(true);
      for (const p of spec.elements) if (p.kind === 'edge' && !need.free?.includes(p.id)) expect(placed[p.id].some((s) => seen[s]), say(`exit ${p.id}`)).toBe(true);
      for (const n of need.foot ?? [2]) if (n > 1) { const cov = covers(open, start, n as SizeCode, how); for (const [k, cells] of Object.entries(map.marks)) if (!need.tight?.includes(k) && !(need.big?.[k] && need.big[k] !== n)) expect(near(cells, cov, 2), say(`a footprint of ${n} cannot reach ${k}`)).toBe(true); }

      // Nobody is sent to leave by a solid square, and every edge that the text leaves open has a way out
      for (const p of g.pieces) if (p.kind === 'edge') {
        for (const s of p.cells) expect(map.type[s] < T_IMPASSABLE || !!(map.tags[s] & TAG.door) || map.features[map.feat[s]].art === 'collapse', say(`${p.id} is solid at ${s}`)).toBe(true);
        const el = spec.elements.find((e) => e.id === p.id)!; if (need.free?.includes(p.id) || el.shape !== 'runs' && el.geom.length < 4) continue; const whole = p.id === 'x' && id !== 'undermarches-2';
        if (whole) for (const e of 'NESW') { const out = p.cells.filter((s) => edgeGap(w, h, [s], e) === 0 && seen[s]).length; if (need.closed?.includes(e)) expect(out, say(`edge ${e} is walled`)).toBe(0); else expect(out, say(`exits by edge ${e}`)).toBeGreaterThanOrEqual(need.exitMin ?? 4); }
      }
      // The central cavern and every tunnel are in Deep Darkness (13331): all but the parties' caves and the side caverns
      if (id === 'undermarches-6') { const lit = new Set(['enA', 'enB', 'sc1', 'sc1r', 'sc2', 'sc2r'].flatMap((k) => placed[k] ?? [])); const dark = new Set(map.zones.dark); for (let s = 0; s < w * h; s++) if (map.type[s] < T_IMPASSABLE && !lit.has(s)) expect(dark.has(s), say(`${s} is a tunnel in the light`)).toBe(true); }

      const b = bytes(g); expect(bytes(generate(structuredClone(spec), seed)), say('a second run differs')).toBe(b); maps.add(bytes({ ...g, report: { ...report, seed: 0 } }));
    }
    expect(maps.size, `${id} repeats a map`).toBe(SEEDS.length);
  });
});

describe('what the parties choose', () => {
  const opposite: Record<string, string> = { N: 'S', S: 'N', E: 'W', W: 'E', NW: 'SE', SE: 'NW', NE: 'SW', SW: 'NE' };
  it.each(SPECS.map((s) => [s.id, s] as const))('%s: puts the zone, or the exit, on every side that the text offers, before or after the board is made', (id, spec) => {
    const { w, h } = spec; const key = id === 'undermarches-3' ? 'exit' : 'zone'; const options = setupChoices(spec).find((c) => c.id === key)!.options!;
    for (const seed of [1, 2, 3]) {
      const plain = generate(spec, seed); const type = (g: Generated): number[] => [...g.map.type].sort();
      for (const to of options) for (const g of [generate(spec, seed, { choose: { [key]: to } }), turned(spec, plain, { [key]: to })]) {
        const say = `${id}, seed ${seed}, ${key} ${to}`; expect(g.report.fallback, say).toBe(false); expect(sideOf(w, h, g.pieces.find((p) => p.id === (key === 'exit' ? 'mx' : g.placed.zA ? 'zA' : 'zs'))!.cells), say).toBe(to);
        if (g.placed.zB) expect(sideOf(w, h, g.placed.zB), say).toBe(opposite[to]);
        expect(verify(spec, g.map, g.placed, g.pieces), say).toEqual([]); expect(type(g), say).toEqual(type(plain)); expect(Object.keys(g.map.marks), say).toEqual(Object.keys(plain.map.marks));
      }
    }
  });
  it('puts the Bandit Camp in the quadrant, or on the square, that the winner names (12327)', () => {
    const spec = SPECS.find((s) => s.id === 'greenmark-5')!; const c = setupChoices(spec).find((x) => x.id === 'camp')!; const at = (g: Generated): Sq => Math.min(...g.placed.camp);
    for (const sq of c.squares!) { const x = sq % spec.w; const y = (sq / spec.w) | 0; for (const v of [x, y]) expect((v >= 8 && v <= 14) || (v >= 18 && v <= 24)).toBe(true); }
    expect(c.squares!.length).toBe(4 * 7 * 7);
    for (const camp of c.squares!) { const g = generate(spec, camp, { choose: { camp } }); expect([at(g), g.report.fallback, g.report.failed], `camp ${camp}`).toEqual([camp, false, []]); expect(verify(spec, g.map, g.placed, g.pieces), `camp ${camp}`).toEqual([]); }
    for (const q of c.options!) for (const zone of ['NW', 'NE', 'SE', 'SW'] as const) for (const seed of [1, 2, 3]) {
      const g = generate(spec, seed, { choose: { camp: q as 'NW', zone } }); const s = at(g); expect([`${s < 18 * 36 ? 'N' : 'S'}${s % 36 < 18 ? 'W' : 'E'}`, sideOf(36, 36, g.placed.zA), g.report.fallback], `${q} ${zone} ${seed}`).toEqual([q, zone, false]);
      expect(bytes(generate(spec, seed, { choose: { camp: q as 'NW', zone } }))).toBe(bytes(g));
    }
  });
});

describe('any seed', () => {
  it('gives a legal board for any 32-bit seed, any number of Heroes, and either mode', () => {
    fc.assert(fc.property(fc.constantFrom(...SPECS), fc.integer(), fc.constantFrom(1, 2, 3, 4), fc.constantFrom('pve' as const, 'pvpve' as const), (spec, seed, size, mode) => {
      const { map, placed, report } = generate(spec, seed, { size, mode }); return !report.fallback && report.failed.length === 0 && spec.constraints.every((c) => failures(c, placed, map).length === 0);
    }), { numRuns: 150, seed: 529 });
  });
  it('turns boards without changing any distance between two pieces that the text fixes', () => {
    const s = SPECS.find((x) => x.id === 'ashlands-6')!; for (const seed of [1, 2, 3, 4, 5, 6]) { const { placed } = generate(s, seed); expect(setDist(s.w, placed.zA, placed.zB)).toBe(50); }
  });
  it('varies: over 20 seeds, no solid square outside a fixed structure stays put', () => {
    for (const id of ['greenmark-3', 'ashlands-3', 'pale-city-1', 'sun-drowned-4', 'mire-3']) {
      const s = SPECS.find((x) => x.id === id)!; const hits = new Uint8Array(s.w * s.h); for (let k = 1; k <= 20; k++) { const { map } = generate(s, k); for (let q = 0; q < hits.length; q++) if (map.type[q]) hits[q]++; }
      expect(hits.filter((n) => n >= 18).length, id).toBeLessThan(12); expect(hits.filter((n) => n > 0).length, id).toBeGreaterThan(s.w * s.h * 0.5);
    }
  });
  it('keeps Blocking pieces that it adds more than 2 squares from other Blocking Terrain where 10.1 step 7 asks for it (11111)', () => {
    for (const id of ['greenmark-1', 'ashlands-3', 'pale-city-1']) for (let seed = 1; seed <= 10; seed++) {
      const { map } = generate(SPECS.find((x) => x.id === id)!, seed); const walls = map.features.filter((f) => f.type === T_BLOCKING && !f.h);
      for (const a of walls) for (const b of walls) if (a !== b) expect(setDist(map.w, a.cells, b.cells), `${id} ${seed}: ${a.id} and ${b.id}`).toBeGreaterThanOrEqual(6);
    }
  });
  it('has a printed layout for every board, whose pieces come back as they went in', () => { for (const s of SPECS) { const p = piecesOf(s); expect(p.map((x) => x.id)).toEqual(s.elements.map((e) => e.id)); expect(Object.keys(assemble(s, p, false).placed).length).toBe(p.length); } });
});
