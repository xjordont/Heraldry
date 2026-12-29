// Every thing that a Secondary Objective (11190 to 11926), a scenario (12009 to 14696), or a Pressure Clock (14793) puts on the board, and that harms, tests, or hinders whoever comes near, enters, passes, or
// stands there. The list and every answer come from the text of the entries, by 529, 836, 905, 1325, 1355, 1359, 1405, and 7698, and by R-325, R-327, R-331, R-333, and R-334.
import { beforeAll, describe, expect, it } from 'vitest';
import { load, scene, type Scene } from './kit.ts';
import { ready } from '../kit.ts';
import { jumpFail, reach, reachSlow } from '../../src/engine/path.ts';
import { moverOf } from '../../src/engine/move.ts';
import { placeAt } from '../../src/engine/place.ts';
import { distHalf, grid, near2 } from '../../src/engine/geom.ts';
import { G2, objCells, occFor } from '../../src/engine/space.ts';
import { OPS } from '../../src/engine/core.ts';
import { C } from '../../src/engine/index.ts';
import { addCond } from '../../src/engine/unit.ts';
import type { Hook, Sq, State } from '../../src/engine/types.ts';

/** Who had to make a Check, and of what kind. A Monster's leaves no event when it passes. */
const asked: { u: number; kind: string; ent: string }[] = [];
beforeAll(async () => {
  await load(); await ready('monsters-basic');
  const was = OPS.check; OPS.check = (g, f) => { if (!f.step) asked.push({ u: f.v.u, kind: String(f.v.kind), ent: String(f.v.ent) }); return was(g, f); };
});

type Way = 'step' | 'land' | 'push' | 'teleport' | 'over';
interface Row {
  /** The entry, its line, and what is meant. */
  id: string; line: number; what: string; scn?: string;
  /** Where it is: the key of an object, with the distance at which it answers, or the squares of an area. */
  at: string | ((s: State) => Sq[]); r?: number;
  /** What it does to each combatant within `r` reaches as an Aura of that size does (RC532 772, 14713): a circle, not a count of squares. */
  wave?: true;
  /** Whom it harms or tests. */
  who: 'heroes' | 'all';
  /** What sets it off, of: a step, the landing of a flight, a Push, a teleport, and a flight overhead. */
  on: string;
  /** The Check, and what a Monster takes who has passed it. No `ab`: there is none. */
  ab?: 'STR' | 'DEX' | 'SPI'; left?: 'nothing' | 'half' | 'all';
  /** Does a failed Jump stop before it, and does a Monster prefer another way that is as short, on foot and in flight? */
  jump: boolean; round: boolean; fly?: boolean;
  /** Is it spent when it has worked once? */
  spent: boolean;
  /** How many squares of it somebody has to walk before it answers. */
  deep?: number; keep?: boolean; first?: (t: Scene, id: number) => void;
}
const zone = (name: string) => (s: State): Sq[] => { const z = s.zones.find((x) => x.name === name && x.cells.length); if (!z) throw new Error(`${name}: ${s.zones.map((x) => x.name)}`); return [...z.cells]; };
const kept = (key: string) => (s: State): Sq[] => [...(s.scen[key] as Sq[])];
const G = 'sec.greenmark.', A = 'sec.ashlands.', U = 'sec.undermarches.', P = 'sec.pale-city.', S = 'sec.sun-drowned.', M = 'sec.mire.';
/** "Moves within" is a Move, a Shift, or forced movement, and never a teleport. RC532 1505: "A combatant moves within a distance when a Move, Shift, or forced movement takes them into it or farther through it. Teleportation does not count." */
const OWN = 'step land over push';
const ALL = 'step land push teleport over', GROUND = 'step land push teleport';
const ROWS: Row[] = [
  { id: `${G}entangling-bramble-patch`, line: 11232, what: 'the Dense Brambles', at: zone('Dense Brambles'), who: 'heroes', on: 'step push', ab: 'DEX', jump: true, round: false, spent: false },
  { id: `${G}fey-circle-of-illusions`, line: 11277, what: 'the Mushroom Ring', at: zone('Mushroom Ring'), who: 'heroes', on: GROUND, ab: 'SPI', jump: true, round: false, spent: true },
  { id: `${A}the-bell-beneath`, line: 11383, what: 'the 3" round the Buried Bell', at: 'bell', r: 3, who: 'heroes', on: ALL, ab: 'SPI', jump: true, round: false, spent: false },
  { id: `${U}cavern-fungus-grove-hazard-and-boon`, line: 11467, what: 'the Fungus Grove', at: zone('Fungus Grove'), who: 'heroes', on: GROUND, ab: 'SPI', jump: true, round: false, spent: false },
  { id: `${U}ancient-cave-hazard-swinging-log`, line: 11492, what: 'the Tension Wire', at: 'wire', r: 0, who: 'all', on: 'step push', ab: 'DEX', left: 'nothing', jump: true, round: true, spent: true },
  { id: `${U}unstable-guano-platform`, line: 11521, what: 'the platform with somebody on it', at: kept('platform'), who: 'all', on: GROUND, jump: true, round: true, spent: true },
  { id: `${U}the-lodestone-anomaly`, line: 11531, what: 'the squares beside the Lodestone', at: 'lodestone', r: 1.5, who: 'all', on: ALL, jump: true, round: true, fly: true, spent: false },
  { id: `${U}flooded-section-with-hidden-current`, line: 11544, what: 'the flooded tunnel', at: kept('flood'), who: 'heroes', on: 'step push', ab: 'STR', jump: true, round: false, spent: false },
  { id: `${P}precarious-icicle-formation`, line: 11562, what: 'the ground under the icicles', at: 'formation', r: 0, who: 'all', on: ALL, ab: 'DEX', left: 'half', jump: true, round: true, fly: true, spent: true },
  { id: `${P}icy-rune-hazard`, line: 11582, what: 'the Frost Rune', at: 'rune1', r: 0, who: 'heroes', on: GROUND, ab: 'DEX', jump: true, round: false, spent: true },
  { id: `${P}glyph-of-absolute-zero`, line: 11665, what: 'the Glyph of Absolute Zero', at: 'glyph', r: 0, who: 'all', on: GROUND, ab: 'DEX', left: 'nothing', jump: true, round: true, spent: true },
  { id: `${S}ancient-tomb-entrance-hazard`, line: 11710, what: 'the Pressure Plate', at: 'plate', r: 0, who: 'all', on: GROUND, ab: 'DEX', left: 'nothing', jump: true, round: true, spent: true },
  { id: `${S}glyph-of-the-burning-sun`, line: 11783, what: 'the 1" round the Glyph of the Burning Sun', at: 'glyph', r: 1, who: 'all', on: OWN, ab: 'DEX', left: 'nothing', jump: true, round: true, fly: true, spent: true },
  { id: `${M}leech-infested-shallows`, line: 11806, what: 'the Leech-Infested Shallows', at: zone('Leech-Infested Shallows'), who: 'heroes', on: GROUND, jump: true, round: false, spent: true },
  { id: `${M}bubbling-tar-pit`, line: 11826, what: 'the Tar Pit', at: zone('Tar Pit'), who: 'all', on: GROUND, left: 'all', jump: true, round: true, spent: false },
  { id: `${M}grasping-mangrove-thicket-maze`, line: 11832, what: 'the Mangrove Maze', at: zone('Mangrove Maze'), who: 'all', on: 'step push', ab: 'DEX', left: 'nothing', jump: true, round: true, spent: false, deep: 2 },
  { id: `${M}whispering-willows-of-despair`, line: 11900, what: 'the Willows', at: zone('Willows'), who: 'heroes', on: GROUND, ab: 'SPI', jump: true, round: false, spent: false },
  { id: `${M}glyph-of-a-thousand-bites`, line: 11906, what: 'the 1" round the Glyph of a Thousand Bites', at: 'glyph', r: 1, who: 'all', on: OWN, left: 'all', jump: true, round: true, fly: true, spent: true },
  { id: `${M}marsh-gas-seep-and-ignition`, line: 11910, what: 'the 2" round a Gas Seep, for whoever is Burning', at: 'seep1', r: 2, who: 'all', on: OWN, ab: 'DEX', left: 'half', jump: true, round: true, fly: true, spent: true, first: (t, id) => { t.run((g) => { addCond(g, g.s.units[id], 'burning', {}); }); } },
  { id: 'scn.greenmark-4', line: 12289, what: 'a Webbed Section', at: (s) => s.zones.find((z) => /web/i.test(z.name) && z.cells.length)!.cells.slice(), who: 'all', on: GROUND, ab: 'DEX', left: 'nothing', jump: true, round: true, spent: false },
  // Whoever lands in it makes the Check with their first step on its ground (tests/scenario/audit-scn-greenmark-3.test.ts): until then it costs them nothing.
  { id: 'scn.greenmark-6', line: 12410, what: 'the Sacred Grove', at: (s) => s.patches.find((p) => p.name === 'The Sacred Grove')!.cells.slice(), who: 'heroes', on: 'step push teleport', ab: 'SPI', jump: true, round: false, spent: false },
  { id: 'scn.ashlands-1', line: 12532, what: 'an Unstable Floor', at: (s) => s.map.features.find((f) => f.id === 'u1')!.cells.slice(), who: 'heroes', on: 'step land push', jump: true, round: false, spent: false },
  { id: 'scn.ashlands-3', line: 12658, what: 'the minor hazard of a shifted zone', at: zone('Minor hazard'), who: 'heroes', on: GROUND, jump: true, round: false, spent: true },
  { id: 'scn.ashlands-4', line: 12731, what: 'the 1" round a Dust Hazard', at: zone('Dust Hazard'), who: 'all', on: OWN, ab: 'DEX', left: 'nothing', jump: true, round: true, fly: true, spent: true },
  { id: 'scn.sun-drowned-3', line: 14005, what: 'the 1" round a Pressure Plate', at: 'pp1', r: 1, who: 'heroes', on: OWN, ab: 'DEX', jump: true, round: false, spent: true },
  { id: 'scn.mire-4', line: 14529, what: 'the Corrupted Muck', at: (s) => s.zones.find((z) => /muck/i.test(z.name))!.cells.slice(), who: 'heroes', on: GROUND, ab: 'STR', jump: true, round: false, spent: false },
  { id: 'clock.collapse', line: 14793, what: 'a collapse marker', at: zone('Collapse'), who: 'all', on: GROUND, left: 'all', jump: true, round: true, spent: false },
];
const bare = { A1: { items: [], talents: [] }, A2: { items: [], talents: [] } };
const sit = (t: Scene, q: number, id = t.id('A1')): Scene => t.set((s) => { Object.assign(s.units[id], { sq: q, at: 'in', z: grid(s).elev[q] }); });
const beast = (t: Scene, m = 'mon.dire-wolf'): number => { t.ops('', [{ op: 'arrive', key: 'ph', units: [{ m }], at: '$q', awake: true } as never], { q: placeAt(0) }); const u = t.s.units.at(-1)!; t.set((s) => { const x = s.units[u.id]; x.hp = x.hpMax = 60; x.av = 0; }); return u.id; };
interface Spot { t: Scene; cells: Set<Sq>; /** The first square of it, and one step towards it from the free ground before it. */ q: Sq; d: number; /** How many squares of it lie in that line. */ n: number }
/** The thing alone on a flat board, and a way to it with room before and behind. */
function spot(x: Row): Spot {
  const sec = x.id.startsWith('sec'), clock = x.id.startsWith('clock');
  const t = scene(sec ? x.scn ?? `scn.${x.id.split('.')[1]}-1` : clock ? 'scn.greenmark-1' : x.id, { size: 2, lvl: 1, sec: sec ? x.id : 'none', rec: bare }).clear(true) as Scene, { w, h } = t.s.map, mid = (h >> 1) * w + (w >> 1);
  if (clock) t.set((s) => { s.scen.clock = 'clock.collapse'; s.round = 4; }).run((g) => { g.push('x:clockCollapse', {}); });
  (x as Row & { before?: (t: Scene) => void }).before?.(t);
  if (x.line === 12658) t.ops('', [{ op: 'zone', at: '$q', shape: { rect: [3, 3] }, name: 'Minor hazard', hazard: 'trap', until: 'adventure', rule: 'fx.scn-ashlands-2.sand' } as never], { q: placeAt(mid) });
  if ((x as Row & { raw?: true }).raw) {
    const cells = new Set((x.at as (s: State) => Sq[])(t.s)), g = grid(t.s);
    for (const c of cells) for (const d of [1, -1, w, -w]) if (!cells.has(c - d) && c - d >= 0 && c - d < w * h && (g.type[c] < 2 || g.elev[c] > 0)) return { t, cells, q: c, d, n: 1 };
    throw new Error(`${x.what}: ${t.s.map.features.map((f) => `${f.id}/${f.name}/${f.sem}`)}`);
  }
  t.set((s) => {
    s.map = { ...s.map, type: s.map.type.map(() => 0), tags: s.map.tags.map(() => 0), elev: s.map.elev.map(() => 0), feat: s.map.feat.map(() => -1) }; s.patches = s.patches.filter((p) => p.zone !== undefined && p.name === 'Collapse' || p.name === 'The Sacred Grove'); s.terrKey = `ph${x.line}`;
    for (const u of s.units) if (u.kind === 'hero') { u.sq = 0; u.hp = u.hpMax = 60; u.av = 0; } else u.at = 'gone';
    s.units[t.id('A2')].sq = w - 1;
    const o = typeof x.at === 'string' ? t.obj(x.at) : null; for (const y of s.objs) if (y.id !== o?.id) y.gone = true;
    if (o) { const y = s.objs[o.id]; y.sq = mid; if (y.cells) y.cells = [mid]; for (const b of y.body ?? []) Object.assign(s.units[b], { sq: mid, z: 0, at: 'in' }); if (x.at === 'formation') Object.assign(s.scen.sites as object, { formation: [mid], line: [mid - 1, mid, mid + 1], patch: [mid, mid + 1] }); }
  });
  const ring = (o: Sq, c: Sq): boolean => (x.wave ? ((o % w) - (c % w)) ** 2 + (((o / w) | 0) - ((c / w) | 0)) ** 2 <= x.r! ** 2 : distHalf(w, o, 1, c, 1) <= near2(x.r!));
  const all = Array.from({ length: w * h }, (_, i) => i), cells = new Set(typeof x.at === 'string' ? all.filter((c) => objCells(t.obj(x.at as string)).some((o) => ring(o, c))) : x.r ? all.filter((c) => (x.at as (s: State) => Sq[])(t.s).some((o) => distHalf(w, o, 1, c, 1) <= near2(x.r!))) : x.at(t.s));
  const line = (q: Sq, d: number, n: number): Sq[] | null => { const l = Array.from({ length: n }, (_, i) => q + d * i); return l.every((c) => c >= 0 && c < w * h) && (Math.abs(d) !== 1 || ((l[0] / w) | 0) === ((l[n - 1] / w) | 0)) ? l : null; };
  // A Gas Seep has a body: past it in the row beside.
  for (const d of [1, -1, w, -w]) for (const c of cells) {
    if (t.s.units.some((u) => u.at === 'in' && u.kind === 'thing' && (u.sq % w === c % w || ((u.sq / w) | 0) === ((c / w) | 0)))) continue;
    if (cells.has(c - d)) continue;
    let n = 1; while (cells.has(c + d * n)) n++;
    const l = line(c - 4 * d, d, n + 7); if (l && n >= (x.deep ?? 1) && l.slice(0, 4).every((y) => !cells.has(y)) && l.slice(4 + n).every((y) => !cells.has(y))) return { t, cells, q: c, d, n };
  }
  throw new Error(`${x.what}: no room (${[...cells].slice(0, 9)})`);
}
/** 11521: somebody stands on the platform already, out of the way. */
const other = ({ t, cells, q, d, n }: Spot, x: Row): void => { if (x.line === 11521) sit(t, [...cells].find((c) => !Array.from({ length: n }, (_, i) => q + d * i).includes(c))!, t.id('A2')); };
/** Moves them that way, and says whether it did something to them. */
function go(p: Spot, x: Row, id: number, way: Way): { hit: boolean; tested: string[]; lost: number; cond: string[] } {
  const { t, q, d, n } = p, deep = x.deep ?? 1, end = q + d * (deep - 1), a = (from: Sq, to: Sq): Sq[] => { const l: Sq[] = []; for (let c = from + d; ; c += d) { l.push(c); if (c === to) return l; } };
  x.first?.(t, id); other(p, x);
  const base = q - d * (way === 'push' ? 1 : 2); sit(t, base, id); asked.length = 0; const e = t.ev.length, hp = t.s.units[id].hp, had = new Set(t.s.units[id].cond.map((c) => c.c));
  if (way === 'teleport') t.run((g) => { g.push('place', { u: id, sq: end, k: 'teleport' } as never); });
  else if (way === 'push') t.ops('', [{ op: 'push', to: '$x', d: deep + (x.line === 12410 ? 1 : 0), from: '$p' } as never], { x: id, p: placeAt(base - 2 * d) });
  else t.run((g) => { g.push('move', { u: id, mode: way === 'step' ? 'walk' : 'fly', path: a(base, way === 'over' ? q + d * (n + 1) : end).map((c) => [c, way === 'step' ? 'w' : 'f']), max: 96, move: 1 } as never); });
  const l = t.ev.slice(e) as unknown as { t: string; u?: number; d?: number; why?: string; c?: string }[], mine = l.filter((v) => v.u === id), tested = asked.filter((y) => y.u === id && /^(sec|scn|fx|clock)/.test(y.ent)).map((y) => y.kind);
  const rolled = x.line === 12532 && l.some((v) => v.t === 'roll');
  return { hit: rolled || tested.length > 0 || mine.some((v) => v.t === 'damage' || v.t === 'cond') || (t.s.units[id].x?.leeches ?? 0) as number > 0, tested, lost: hp - t.s.units[id].hp, cond: t.s.units[id].cond.map((c) => c.c).filter((c) => !had.has(c)) };
}

describe('whom it harms, and what sets it off', () => {
  for (const x of ROWS) it(`placed ${x.id} (${x.line}): ${x.what} answers ${x.who === 'all' ? 'everybody' : 'Heroes alone'}: ${x.on.replaceAll(' ', ', ')}, and nothing else`, () => {
    for (const way of ['step', 'land', 'push', 'teleport', 'over'] as const) for (const who of ['Hero', 'Monster'] as const) {
      const p = spot(x), id = who === 'Hero' ? p.t.id('A1') : beast(p.t), r = go(p, x, id, way), sets = x.on.split(' ').includes(way) && (who === 'Hero' || x.who === 'all');
      expect([who, way, r.hit]).toEqual([who, way, sets]);
      if (sets && x.ab) expect([who, way, r.tested.length > 0, r.tested.every((k) => k === 'terrain')]).toEqual([who, way, true, true]);
      if (sets && !x.ab) expect([who, way, r.tested]).toEqual([who, way, []]);
      // 529 and R-333: a Monster passes, and takes what a passed Check leaves.
      if (sets && who === 'Monster' && x.left === 'nothing') expect([way, r.lost, r.cond]).toEqual([way, 0, []]);
      if (sets && who === 'Monster' && x.left === 'half') { const raw = (p.t.evs('damage') as unknown as { u: number; n: number }[]).filter((e) => e.u === id); expect([way, raw.length, r.lost <= 5, r.cond]).toEqual([way, 1, true, []]); }
    }
  });
});
interface Stand {
  id: string; line: number; what: string; at: Row['at']; r?: number; wave?: true; who: 'heroes' | 'all'; ab?: Row['ab']; left?: 'nothing' | 'all';
  /** The moment at which it answers whoever stands there, whether it reaches the air above as well, and the dice of the thing itself. */
  hook: Hook; air: boolean; dice?: [number, number][]; first?: (t: Scene) => void; raw?: true;
}
const named = (re: RegExp) => (s: State): Sq[] => s.map.features.filter((f) => re.test(`${f.id} ${f.name} ${f.sem?.join(' ')}`)).flatMap((f) => f.cells);
const STANDS: Stand[] = [
  { id: `${G}blighted-effigy`, line: 11292, what: 'the Aura 2" of the Blighted Effigy', at: 'effigy', r: 2, who: 'heroes', ab: 'STR', hook: 'actEnd', air: true },
  { id: `${U}cavern-fungus-grove-hazard-and-boon`, line: 11467, what: 'the Fungus Grove', at: zone('Fungus Grove'), who: 'heroes', ab: 'SPI', hook: 'actEnd', air: false },
  { id: `${U}sulphur-pool-and-geyser`, line: 11500, what: 'the Sulphur Pool', at: zone('Sulphur Pool'), who: 'all', left: 'all', hook: 'actEnd', air: false },
  { id: `${U}rumbling-forewarning-of-collapse`, line: 11555, what: 'the marked ceiling', at: kept('fall'), who: 'all', ab: 'DEX', left: 'nothing', hook: 'monsterPhaseStart', air: true, first: (t) => { t.set((s) => { s.round = 3; s.scen.fall = [650, 651, 686, 687]; }); } },
  { id: `${S}sudden-sand-geyser-eruption`, line: 11690, what: 'the 2" round the Geyser Vent', at: 'vent', r: 2, who: 'all', ab: 'DEX', left: 'nothing', hook: 'monsterPhaseStart', air: true, first: (t) => { t.ops('', [{ op: 'object', how: 'place', at: '$q', key: 'vent', kind: 'marker', name: 'Geyser Vent', pass: true, rule: `${S}sudden-sand-geyser-eruption` } as never], { q: placeAt(666) }); } },
  { id: `${S}collapsing-dune-hazard`, line: 11738, what: 'the Sand Dune', at: 'dune', r: 0, who: 'all', ab: 'DEX', left: 'nothing', hook: 'actEnd', air: false },
  { id: `${S}scorched-earth-scar`, line: 11751, what: 'the scorched ground', at: (s) => s.zones.find((z) => /corch/.test(z.name))!.cells.slice(), who: 'all', left: 'all', hook: 'actEnd', air: false },
  { id: `${M}leech-infested-shallows`, line: 11806, what: 'the Leech-Infested Shallows', at: zone('Leech-Infested Shallows'), who: 'heroes', hook: 'actEnd', air: false },
  { id: `${M}bubbling-tar-pit`, line: 11826, what: 'the Tar Pit', at: zone('Tar Pit'), who: 'all', left: 'all', hook: 'actStart', air: false },
  { id: `${M}whispering-willows-of-despair`, line: 11900, what: 'the Willows', at: zone('Willows'), who: 'heroes', ab: 'SPI', hook: 'actEnd', air: false },
  { id: 'scn.greenmark-4', line: 12289, what: 'a Webbed Section', at: (s) => s.zones.find((z) => /web/i.test(z.name) && z.cells.length)!.cells.slice(), who: 'all', ab: 'DEX', left: 'nothing', hook: 'actEnd', air: false },
  { id: 'scn.undermarches-2', line: 13012, what: 'a Crumbling ledge', at: named(/crumbling/i), who: 'heroes', ab: 'DEX', hook: 'actEnd', air: false, raw: true },
  { id: 'scn.pale-city-4', line: 13653, what: 'the squares beside a Sparking Conduit', at: (s) => [s.map.marks.sc1[0]], r: 1.5, who: 'all', left: 'all', hook: 'roundEnd', air: false, first: (t) => { t.set((s) => { const { sc1, sc2: _2, sc3: _3, sc4: _4, ...marks } = s.map.marks; s.map = { ...s.map, marks: { ...marks, sc1: [666] } }; void sc1; }); } },
  { id: 'scn.sun-drowned-6', line: 14230, what: 'the Obsidian Dais', at: named(/dais/i), who: 'heroes', hook: 'actEnd', air: false, raw: true },
  { id: 'scn.mire-4', line: 14529, what: 'the Corrupted Muck', at: (s) => s.zones.find((z) => /muck/i.test(z.name))!.cells.slice(), who: 'heroes', ab: 'STR', hook: 'actEnd', air: false },
  { id: 'scn.mire-5', line: 14610, what: 'the 6" round a Cursed Effigy', at: 'ef1', r: 6, wave: true, who: 'heroes', hook: 'roundStart', air: true },
];
describe('whom it harms that stands there', () => {
  for (const x of STANDS) it(`placed ${x.id} (${x.line}): ${x.what} answers ${x.who === 'all' ? 'everybody' : 'Heroes alone'} at ${x.hook}, ${x.air ? 'and in the air above it too' : 'and nobody in the air above it'}`, () => {
    for (const who of ['Hero', 'Monster'] as const) for (const where of ['in', 'beside', 'air'] as const) {
      const p = spot({ ...x, on: '', jump: false, round: false, spent: false, first: undefined, before: x.first } as never), { t, q, d } = p, id = who === 'Hero' ? t.id('A1') : beast(t);
      sit(t, where === 'beside' ? q - d : q, id); if (where === 'air') t.set((s) => { s.units[id].z += 2; });
      asked.length = 0; const e = t.ev.length, hp = t.s.units[id].hp; if (x.hook.startsWith('act')) t.run((g) => { g.fire(x.hook, { u: id }); }); else t.fire(x.hook);
      const mine = (t.ev.slice(e) as unknown as { t: string; u?: number }[]).filter((v) => v.u === id && (v.t === 'damage' || v.t === 'cond')), tests = asked.filter((y) => y.u === id), hit = tests.length > 0 || mine.length > 0 || Number(t.s.units[id].x?.leeches ?? 0) > 0, sets = (who === 'Hero' || x.who === 'all') && (where === 'in' || (where === 'air' && x.air));
      expect([who, where, hit]).toEqual([who, where, sets]);
      if (sets) expect([who, where, tests.length > 0, tests.every((y) => y.kind === 'terrain')]).toEqual([who, where, !!x.ab, true]);
      if (sets && who === 'Monster') expect([where, hp - t.s.units[id].hp > 0, mine.length > 0]).toEqual([where, x.left === 'all', x.left === 'all']);
    }
  });
});
describe('the Checks that are left', () => {
  const only = (id: string, line: number, key?: string): Spot => spot({ id, line, what: id, at: key ?? ((s: State) => [18 * s.map.w + 18]), ...(key ? { r: 0 } : {}), who: 'all', on: '', jump: false, round: false, spent: false });
  it('placed sec.undermarches.sulphur-pool-and-geyser (11505): the Line of the Geyser asks everybody for a Terrain Check, and a Monster in it suffers nothing and is not Pushed', () => {
    const { t, q } = only(`${U}sulphur-pool-and-geyser`, 11505, 'vent'), w = t.s.map.w, l = [1, -1, w, -w, w + 1, w - 1, 1 - w, -1 - w].map((d) => { const u = beast(t); sit(t, q + 2 * d, u); return [u, q + 2 * d] as const; });
    asked.length = 0; let n = 0; for (let i = 0; i < 12 && !n; i++) { t.fire('monsterPhaseStart'); n = asked.length; }
    expect([n > 0, asked.every((y) => y.kind === 'terrain'), l.every(([u, at]) => t.s.units[u].hp === 60 && t.s.units[u].sq === at)]).toEqual([true, true, true]);
  });
  it('placed scn.undermarches-3.aftershocks (13113): an aftershock is no thing that the scenario places, so a Monster fails its Check, and falls Prone (R-333)', () => {
    const { t, q } = only('scn.undermarches-3', 13113), u = beast(t); sit(t, q, u); t.set((s) => { s.round = 2; }).fire('roundEnd'); expect(t.s.units[u].cond.map((c) => c.c)).toEqual(['prone']);
  });
  it('placed scn.mire-4 (14491, 905): the Thorny Vines harm everybody who enters, lands, or is Pushed or teleported there, and nobody who flies above', () => {
    for (const way of ['step', 'land', 'teleport', 'over'] as const) for (const who of ['Hero', 'Monster'] as const) {
      const t = scene('scn.mire-4', { size: 2, lvl: 1, sec: 'none', rec: bare }).clear(true) as Scene, w = t.s.map.w, g = grid(t.s), thorn = (c: Sq): boolean => /vine/i.test(t.s.map.features[g.feat[c]]?.name ?? '') && !!t.s.map.features[g.feat[c]].hazard && t.s.objs.every((o) => o.gone || o.sq !== c), id = who === 'Hero' ? t.id('A1') : beast(t);
      t.set((s) => { for (const u of s.units) if (u.id !== id) u.at = 'gone'; }); const free = (c: Sq): boolean => g.type[c] < 2 && g.elev[c] === 0 && t.s.objs.every((o) => o.gone || o.sq !== c);
      const q = Array.from({ length: w * t.s.map.h }, (_, i) => i).find((c) => c % w > 1 && thorn(c) && free(c - 1) && !(t.s.map.features[g.feat[c - 1]]?.hazard)); if (q === undefined) throw new Error(t.s.map.features.map((f) => `${f.name}${f.hazard ? '!' : ''}`).join());
      sit(t, q - 1, id); t.set((s) => { s.units[id].hp = s.units[id].hpMax = 60; s.units[id].av = 0; }); const e = t.ev.length;
      if (way === 'teleport') t.run((k) => { k.push('place', { u: id, sq: q, k: 'teleport' } as never); }); else if (way === 'over') { t.run((k) => { k.push('move', { u: id, mode: 'fly', path: [[q, 'f'], [q - 1, 'f']], max: 96, move: 1 } as never); }); } else t.run((k) => { k.push('move', { u: id, mode: way === 'step' ? 'walk' : 'fly', path: [[q, way === 'step' ? 'w' : 'f']], max: 96, move: 1 } as never); });
      expect([who, way, (t.ev.slice(e) as unknown as { t: string; u: number; n: number }[]).filter((v) => v.t === 'damage' && v.u === id).length]).toEqual([who, way, way === 'over' ? 0 : 1]);
    }
  });
  it('placed (529, R-333): the Checks that no placed thing requires are these alone, and any other in a rule of a scenario or a Secondary Objective is a Terrain Check', () => {
    const out = new Set<string>(), walk = (l: unknown, p: string): void => { if (Array.isArray(l)) l.forEach((y) => walk(y, p)); else if (l && typeof l === 'object') { const o = l as Record<string, unknown>; if (o.op === 'check' && o.terrain === false) out.add(p.split('#')[0]); for (const k in o) if (k !== 'rule') walk(o[k], p); } };
    for (const [p, ops] of C.progs) walk(ops, p);
    // Rounds 3 (11434), the end of each round (12663), the opening of the vault (12909), an aftershock (13113), a Scorpion's venom (11702), Marsh Fever (11874), the forewarning (11554), and the Cryptstrangler (D-1126, owner).
    expect([...out].sort()).toEqual(['fx.scn-undermarches-2.quake', 'fx.sec-ashlands.buried-check', 'fx.sec-sun-drowned.venom', 'scn.ashlands-3.temporal-instability', 'scn.ashlands-6.binding-point-states', 'sec.mire.sudden-marsh-fever-outbreak', 'sec.undermarches.predators-treasure-lure', 'sec.undermarches.rumbling-forewarning-of-collapse']);
  });
  it('placed (529, R-333): inside an act, each Check beyond the Interact Check itself is a Terrain Check where the placed thing requires it, and these alone are none', () => {
    const terrain: string[] = [], none: string[] = [];
    for (const [p, a] of C.acts) {
      if (!/^(fx\.)?(sec|scn|clock)[.-]/.test(p)) continue;
      const walk = (l: unknown, at: string, deep: boolean, who: string): void => { if (Array.isArray(l)) l.forEach((y) => walk(y, at, deep, who)); else if (l && typeof l === 'object') { const o = l as Record<string, unknown>; let d = deep; if (o.op === 'check') { if (deep || o.who !== 'self') (o.terrain === true ? terrain : none).push(p); d = true; } for (const k in o) if (k !== 'rule') walk(o[k], at, d || k === 'then' || k === 'else' || k === 'rows', who); } };
      walk(a.spec.do, p, false, '');
    }
    // The pedestal (11393), the tree (11289), the cache (11207), the corpse (11866), and the beam (11798).
    expect(terrain.sort()).toEqual(['sec.ashlands.rigged-pedestal#act.take', 'sec.greenmark.ancient-tree-of-wisdom#act.commune', 'sec.greenmark.lost-hunters-secure-cache#act.search', 'sec.mire.bloated-corpse-discovery#act.search', 'sec.sun-drowned.the-solar-reflector-array#act.focus']);
    // Two rewards that somebody uses (11317, 11819: an item), the search of the idol itself, and the Cryptstrangler's pull (11497: a combatant's ability).
    expect(none.sort()).toEqual(['fx.sec-ashlands.reliquary#act.open', 'fx.sec-ashlands.reliquary-kept#act.open', 'fx.sec-mire.essence#act.use', 'sec.mire.curse-of-the-drowned-spirit#act.find', 'sec.undermarches.predators-treasure-lure#act.take']);
  });
  it('placed sec.greenmark.lost-hunters-secure-cache, ancient-tree-of-wisdom (11207, 11289, 529): the Snare and the roots ask for a Terrain Check, after the Interact Check that failed', () => {
    for (const [sec, line, act, fail] of [['lost-hunters-secure-cache', 11207, 'search', 'INT'], ['ancient-tree-of-wisdom', 11289, 'commune', 'SPI']] as const) {
      const t = scene('scn.greenmark-1', { size: 2, lvl: 1, sec: `${G}${sec}`, rec: bare }).clear(true) as Scene, o = t.s.objs.find((y) => !y.gone && C.acts.has(`${G}${sec}#act.${act}`) && JSON.stringify(y).includes(`${G}${sec}`))!;
      t.put('A1', o.key!).start('A1'); asked.length = 0; t.dice([20, 2], [20, 19]).act(t.way(o.key!, act)).free();
      expect([line, fail, asked.map((y) => y.kind)]).toEqual([line, fail, ['interact', 'terrain']]);
    }
  });
  it('placed sec.undermarches.the-lodestone-anomaly (11531, 955, 961, 1405): height counts for whoever lands, falls, rises, or is Pushed beside it, and for the hazard that it is', () => {
    const go2 = (h: number): { t: Scene; q: number; a: number } => { const { t, q } = only(`${U}the-lodestone-anomaly`, 11531, 'lodestone'), a = t.id('A1'); t.set((s) => { const e = s.map.elev.slice(); for (let i = 2; i < 7; i++) e[q + i] = h; s.map = { ...s.map, elev: e }; s.terrKey = `ph-l${h}`; }); return { t, q, a }; };
    const held = (t: Scene, a: number): boolean => t.s.units[a].cond.some((c) => c.c === 'immobilized'), fly = (t: Scene, u: number, path: [number, 'f' | 'w'][]): void => { t.run((g) => { g.push('move', { u, mode: 'fly', path, max: 96, move: 1 } as never); }); };
    // From a ledge 3" high: over the square beside the Lodestone at that height, and down only at the end of the flight.
    let x = go2(3); sit(x.t, x.q + 3, x.a); fly(x.t, x.a, [[x.q + 2, 'f'], [x.q + 1, 'f']]); expect([x.t.s.units[x.a].sq - x.q, x.t.s.units[x.a].z, held(x.t, x.a)]).toEqual([1, 0, true]);
    // Past it at that height nothing holds them.
    x = go2(3); sit(x.t, x.q + 2, x.a); fly(x.t, x.a, [[x.q + 1, 'f'], [x.q + 1 + x.t.s.map.w, 'f'], [x.q + 1 + 2 * x.t.s.map.w, 'f']]); expect([x.t.s.units[x.a].z, held(x.t, x.a)]).toEqual([0, false]);
    // Pushed off the ledge they fall beside it.
    x = go2(3); sit(x.t, x.q + 2, x.a); x.t.ops('', [{ op: 'push', to: '$x', d: 1, from: '$p' } as never], { x: x.a, p: placeAt(x.q + 6) }); expect([x.t.s.units[x.a].sq - x.q, x.t.s.units[x.a].z, held(x.t, x.a)]).toEqual([1, 0, true]);
    // Down from 2" above the square beside it to 1".
    for (const hov of [2, 3]) { x = go2(0); sit(x.t, x.q + 1, x.a); x.t.ops('A1', [{ op: 'grant', to: 'self', until: 'roundEnd', rule: { name: 'Levitation', mods: [{ q: 'fly', v: 14 }, { q: 'custom', if: "e('k') == 'hover'" }] } } as never]).set((s) => { s.units[x.a].z = hov; }); fly(x.t, x.a, [[x.q + 1, 'w']]); expect([hov, x.t.s.units[x.a].z, held(x.t, x.a)]).toEqual([hov, hov - 1, hov === 2]); }
    // What is a hazard: the level ground beside it, and not a ledge 2" above it, nor for a flight at that height.
    for (const h of [1, 2]) {
      const { t, q } = go2(0), m = beast(t), b = beast(t, 'mon.harpy'); t.set((s) => { const e = s.map.elev.slice(); for (let i = 1; i < 7; i++) e[q + i] = h; s.map = { ...s.map, elev: e }; s.terrKey = `ph-m${h}`; }); sit(t, q + 6, m); sit(t, q + 5, b);
      const hot = moverOf(t.s, t.s.units[m], 'walk').hot, haze = moverOf(t.s, t.s.units[b], 'fly').haze; expect([h, hot.includes(q + 1), hot.includes(q - 1), haze.includes(q + 1), haze.includes(q - 1)]).toEqual([h, h === 1, true, h === 1, h === 1]);
    }
  });
  it('placed rule.9-5.movement-priorities (7698, 11906, R-334): the way of a flight counts each square where a hazard reaches it, and both searches agree', () => {
    const t = only(`${M}glyph-of-a-thousand-bites`, 11906, 'glyph').t, w = t.s.map.w, q = t.obj('glyph').sq, id = beast(t, 'mon.harpy'); sit(t, q - 4, id);
    const u = t.s.units[id], m = moverOf(t.s, u, 'fly'), g = G2(t.s), o = occFor(t.s, u), a = reach(g, o, { ...m, speed: 40 }, 40), b = reachSlow(g, o, { ...m, speed: 40 }, 40), far = q + 4 + 2 * w;
    expect([...a.cost]).toEqual([...b.cost]); expect([...a.risk]).toEqual([...b.risk]); expect([a.risk[far], a.risk[q + 4] > 0, a.cost[q + 4]]).toEqual([0, true, 16]);
  });
});
describe('whether it is a hazard (1405, 7698, R-331, R-334)', () => {
  const ends = (p: Spot, id: number): number => { const { t, q, d, n } = p, from = q - 2 * d; sit(t, from, id); const u = t.s.units[id]; return (jumpFail(G2(t.s), occFor(t.s, u), moverOf(t.s, u, 'walk'), from, q + d * (n + 1)).sq - q) / d; };
  for (const x of ROWS) it(`placed ${x.id} (${x.line}): a failed Jump ${x.jump ? 'stops before' : 'may end in'} ${x.what}, and a Monster ${x.round ? 'goes round it' : 'takes no notice'} on foot, and ${x.fly ? 'the whole way' : 'nowhere on the way'} in flight`, () => {
    const p = spot(x), { t, q, d, n } = p, id = t.id('A1'); x.first?.(t, id); other(p, x);
    expect(ends(p, id)).toBe(x.jump ? -1 : n);
    const wolf = beast(t), harpy = beast(t, 'mon.harpy'); for (const m of [wolf, harpy]) x.first?.(t, m);
    sit(t, q - 3 * d, wolf); sit(t, 1, harpy); const f = moverOf(t.s, t.s.units[harpy], 'fly'), a = moverOf(t.s, t.s.units[wolf], 'walk'), g = G2(t.s), bad = (m: { hot: Sq[] }, c: Sq): boolean => m.hot.includes(c) || (g.tags[c] & 32) !== 0 && grid(t.s).tags[c] === g.tags[c] && x.line === 14793;
    expect([bad(a, q), bad(f, q), f.haze.includes(q)]).toEqual([x.round, x.round, !!x.fly]);
  });
  for (const x of ROWS) it(`placed ${x.id} (${x.line}): ${x.what} ${x.spent ? 'is spent, and no hazard any more, once it has worked' : 'goes on when it has worked once'}`, () => {
    const p = spot(x), one = p.t.id('A1'), two = p.t.id('A2'); go(p, x, one, 'step'); sit(p.t, p.t.s.map.w * p.t.s.map.h - 1, one);
    // Whoever passed the Check at the Bell has silenced it, and whoever failed has not (11384, 11385).
    if (x.line === 11383 && p.t.s.objs.find((o) => o.key === 'bell')!.gone) return;
    // What is left of the platform is a pit, which nobody jumps past either, and no trap.
    if (x.line === 11521) { expect([!!p.t.s.scen.platformDown, moverOf(p.t.s, p.t.s.units[one], 'walk').brink]).toEqual([true, []]); return; }
    p.t.set((s) => { const u = s.units[two]; u.cond = []; u.hp = 60; }); expect([ends(p, two), go(p, x, two, 'step').hit]).toEqual([x.spent ? p.n : -1, !x.spent]);
  });
});
