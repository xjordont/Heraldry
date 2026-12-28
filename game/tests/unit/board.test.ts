// The parts of the board that need no canvas: the drawing of the ground as recorded strokes, the camera, the labels, and the
// pace of the playback. What it looks like is checked on dist/board-demo.html.
import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import type { Ev, MapData, State } from '../../src/engine/types.ts';
import { TAG } from '../../src/engine/types.ts';
import { BACK, Camera, chase, density, signAt, MAX_AREA, RULE, survey, ZOOM_CHOOSE, ZOOM_MAX } from '../../src/board/camera.ts';
import { exitRuns, exitSign } from '../../src/board/signs.ts';
import { ground, kindFor, loops, regions } from '../../src/board/cells.ts';
import { battle, events, feats, unit } from '../../src/board/demo/scenes.ts';
import { heaps, darkness, shapeOf } from '../../src/board/objects.ts';
import { checkSize, MAX_SIDE } from '../../src/board/pen.ts';
import { defaultLabel, frame, graves, labelsOf, lookKey, lookOf, roomOf, shortsOf, tagsOf, WORST, worstOf } from '../../src/board/pieces.ts';
import { choreograph, sumOf } from '../../src/board/play.ts';
import type { Cue, Score } from '../../src/board/play.ts';
import { known, sheet } from '../../src/board/terrain.ts';
import { generate } from '../../src/setup/mapgen.ts';
import { KINDS } from '../../src/setup/terrain.ts';

const specs = JSON.parse(readFileSync(new URL('../../data/generated/maps.json', import.meta.url), 'utf8')) as (Parameters<typeof generate>[0] & { id: string })[];
const make = (id: string): MapData => generate(specs.find((x) => x.id === id)!, 3).map, maps = specs.map((x) => make(x.id)), byId = (id: string): MapData => maps.find((m) => m.id === id)!;
const strokes = (m: MapData, lod = 2): string => JSON.stringify(sheet(ground(m), lod).ops.map((o) => [o.fill, o.line, o.w, o.pen.c.map((v) => Math.round(v * 1e4))]));

describe('ground', () => {
  test('the same map is always drawn with the same strokes', () => {
    for (const m of [maps[0], byId('undermarches-1')]) expect(strokes(make(m.id))).toBe(strokes(m));
    expect(strokes(maps[0])).not.toBe(strokes(maps[1]));
  });
  test('every kind of terrain that the map maker knows has a drawing', () => {
    expect(Object.keys(KINDS).filter((k) => !known(k))).toEqual([]);
    const on = new Set(maps.flatMap((m) => m.features.map((f) => f.art).filter(Boolean) as string[])); expect([...on].filter((k) => !known(k))).toEqual([]);
  });
  test('a kind without a drawing is drawn from its rules', () => {
    const g = ground(maps[0]), like = { ...g, kind: g.kind.map((k, s) => (g.type[s] === 1 ? 'something new' : k)) }; expect(sheet(like, 2).ops.length).toBeGreaterThan(50); expect(JSON.stringify(sheet(like, 2).ops.map((o) => o.pen.c.length))).not.toBe(JSON.stringify(sheet({ ...g, kind: g.kind.map((k, s) => (g.type[s] === 1 ? '' : k)) }, 2).ops.map((o) => o.pen.c.length)));
  });
  test('strokes are real numbers and stay near the board', () => {
    for (const m of maps) for (const o of sheet(ground(m), 3).ops) { expect(o.pen.c.every(Number.isFinite)).toBe(true); expect(o.box[0]).toBeGreaterThan(-1.5); expect(o.box[2]).toBeLessThan(m.w + 1.5); }
  });
  test('a patch changes the ground and leaves the map alone', () => {
    const m = maps[0], before = m.type.slice(), s = m.type.findIndex((t, i) => t === 0 && m.tags[i] === 0), g = ground(m, [{ id: 9, cells: [s], type: 3 } as never]);
    expect(g.type[s]).toBe(3); expect(known(g.kind[s])).toBe(true); expect(m.type).toEqual(before);
  });
  test('ground without a drawing of its own gets one from its rules', () => {
    for (let type = 0; type < 4; type++) for (const tag of [0, ...Object.values(TAG)]) { const k = kindFor(type, tag); if (k) expect([type, tag, known(k)]).toEqual([type, tag, true]); else expect(type).toBe(0); }
    for (const tag of [TAG.difficult, TAG.dangerous, TAG.slippery, TAG.shallow, TAG.deep, TAG.pit, TAG.stair, TAG.door, TAG.bridge]) expect(kindFor(0, tag)).not.toBe('');
  });
  test('the line round squares closes, keeps corners apart, and goes round holes', () => {
    expect(loops(4, 4, [0]).map((l) => l.length)).toEqual([4]); expect(loops(4, 4, [0, 5])).toHaveLength(2);
    const ringed = [0, 1, 2, 4, 6, 8, 9, 10]; expect(loops(4, 4, ringed)).toHaveLength(2); expect(loops(4, 4, [])).toEqual([]);
    const full = Array.from({ length: 16 }, (_, i) => i); expect(loops(4, 4, full)[0].length).toBeGreaterThanOrEqual(4);
  });
  test('regions hold every square with a drawing once', () => {
    for (const m of maps) { const g = ground(m), cells = regions(g, new Set()).flatMap((r) => r.cells); expect(new Set(cells).size).toBe(cells.length); expect(cells.length).toBe(g.kind.filter(Boolean).length); }
  });
});

describe('canvas limits', () => {
  test('no canvas grows past 4096 pixels', () => { expect(MAX_SIDE).toBe(4096); expect(() => checkSize(4096, 4096)).not.toThrow(); expect(() => checkSize(4097, 10)).toThrow(); expect(() => checkSize(10, 5000)).toThrow(); });
  test('pixel density stays at 2 or below, and lower for very large screens', () => {
    expect(density(390, 844, 3)).toBe(2); expect(density(1440, 900, 1)).toBe(1); expect(density(1440, 900, 1.5)).toBe(1.5);
    for (const [w, h] of [[360, 640], [1440, 900], [2560, 1440], [3840, 2160], [5120, 1440]]) for (const r of [1, 2, 3]) { const d = density(w, h, r); expect(d).toBeLessThanOrEqual(2); expect(w * d).toBeLessThanOrEqual(MAX_SIDE + 1e-6); expect(h * d).toBeLessThanOrEqual(MAX_SIDE + 1e-6); expect(w * h * d * d).toBeLessThanOrEqual(MAX_AREA + 1); }
  });
});

describe('camera', () => {
  const cam = (): Camera => { const c = new Camera(); c.w = c.h = 36; c.vw = 390; c.vh = 844; c.d = 2; c.set({ x: 18, y: 18, px: 30 }); return c; };
  test('screen and board agree both ways, also with parts of the view covered', () => {
    const c = cam(); c.inset = { top: 60, right: 0, bottom: 200, left: 0 }; const [x, y] = c.toScreen(10.5, 12.25), [a, b] = c.toBoard(x, y); expect(a).toBeCloseTo(10.5); expect(b).toBeCloseTo(12.25); expect(c.square(x, y)).toBe(12 * 36 + 10); expect(c.square(-4000, 0)).toBe(-1); expect(c.toScreen(c.x, c.y)).toEqual([195, 352]);
  });
  test('a zoom keeps the square under the finger', () => { const c = cam(), at = c.toBoard(250, 300); c.set(c.zoomAt(60, 250, 300)); const now = c.toBoard(250, 300); expect(now[0]).toBeCloseTo(at[0]); expect(now[1]).toBeCloseTo(at[1]); });
  test('the zoom has limits and the board cannot leave the view', () => {
    const c = cam(); c.set({ x: 18, y: 18, px: 1e4 }); expect(c.px).toBe(ZOOM_MAX); c.set({ x: -500, y: 900, px: 40 }); const [x0] = c.toScreen(0, 0), [, y1] = c.toScreen(0, 36); expect(x0).toBeLessThan(390 * 0.75); expect(y1).toBeGreaterThan(844 * 0.25); c.set({ x: 18, y: 18, px: 0.1 }); expect(c.px).toBeGreaterThan(5);
  });
  test('squares come to rest on whole device pixels, and the whole board fits', () => { const c = cam(); for (const p of [9.13, 17.77, 33.4]) expect(Number.isInteger(c.snap(p) * c.d)).toBe(true); expect(c.snap(c.fitPx) * 37.4).toBeLessThanOrEqual(390); });
  test('a view that the game chooses begins with a whole column, at the edge or right of the numbers of the rows', () => {
    const c = cam(); for (const x of [12.3, 17.71, 25.05]) { c.set(c.ruled(c.hold([x - 0.5, 10, x + 0.5, 11], 30, 30), [x - 0.5, 10, x + 0.5, 11])); const off = [0, RULE].map((r) => { const [left] = c.toBoard(r, 100); return Math.abs(left - Math.round(left)); }); expect(Math.min(...off)).toBeLessThan(0.02); expect(c.sees([x - 0.5, 10, x + 0.5, 11], 0)).toBe(true); }
  });
  test('it moves no more than it must to show something', () => { const c = cam(); c.set({ x: 18, y: 18, px: ZOOM_CHOOSE }); expect(c.sees([17, 17, 19, 19])).toBe(true); const same = c.nudge([17, 17, 18, 18]); expect([same.x, same.y]).toEqual([c.x, c.y]); c.set(c.nudge([30, 5, 31, 6])); expect(c.sees([30, 5, 31, 6])).toBe(true); expect(c.px).toBe(ZOOM_CHOOSE); });
});

describe('pieces', () => {
  const some = unit(1, { key: 'mon.goblin', name: 'Goblin 3', side: 2, sq: 0 });
  test('labels', () => { expect(defaultLabel(some)).toBe('G3'); expect(defaultLabel({ ...some, kind: 'hero', side: 0, name: 'Edda' })).toBe('E'); });
  test('labels are unique for a battle, and a newcomer changes none', () => {
    const at = (id: number, name: string, side: 0 | 1 | 2 = 2): State['units'][number] => unit(id, { key: 'x', name, side, sq: id }), all = [at(0, 'Edda', 0), at(1, 'Edric', 0), at(2, 'Giant Bat 1'), at(3, 'Gloom Hulk 1'), at(4, 'Goblin 1'), at(5, 'Goblin 2'), at(6, 'Wolf 1'), at(7, 'White Court Guard 1')], l = labelsOf(all);
    expect([...l.values()]).toEqual(['E', 'Ed', 'Gb1', 'Gh1', 'Go1', 'Go2', 'W1', 'Wc1']); expect(new Set(l.values()).size).toBe(8); expect([...labelsOf([...all, at(8, 'Edwin', 1)])].slice(0, 8)).toEqual([...l]);
  });
  test('the sum beside the dice adds up', () => { expect([sumOf(3, 4, false), sumOf(14, 12, false), sumOf(7, 7, true), sumOf(5, 5, false)]).toEqual(['+ 1 = 4', '- 2 = 12', '= 7', '']); });
  test('a Monster has fuller names for a place with room, and never the last word alone, which may be another creature', () => {
    const at = (id: number, name: string, side: 0 | 1 | 2 = 2): State['units'][number] => unit(id, { key: 'x', name, side, sq: id }), m = tagsOf([at(0, 'Edda', 0), at(1, 'Dire Wolf 2'), at(2, 'Skeleton Warrior'), at(3, 'Winter Wolf 1'), at(4, 'Goblin 3')]);
    expect([...m]).toEqual([[1, ['Dire Wolf 2', 'D. Wolf 2']], [2, ['Skeleton Warrior', 'S. Warrior', 'S. Warr.']], [3, ['Winter Wolf 1', 'W. Wolf 1']], [4, ['Goblin 3']]]);
    expect([...tagsOf([at(0, 'Dire Wolf 1'), at(1, 'Dusk Wolf 1')]).values()]).toEqual([['Dire Wolf 1'], ['Dusk Wolf 1']]);
    const l = lookOf(some, { groups: [] }, {}); expect(lookKey({ ...l, far: 1 })).not.toBe(lookKey({ ...l, far: 2 })); expect(lookKey({ ...l, over: true })).not.toBe(lookKey(l)); expect(lookKey({ ...l, left: true })).not.toBe(lookKey({ ...l, right: true }));
  });
  test('height shows on a piece only when it is not the height of its ground, or when the piece is chosen', () => { const s = { groups: [] }, high = { ...some, z: 2 }; expect([lookOf(high, s, {}, { ground: 2 }).z, lookOf(high, s, {}, { ground: 0 }).z, lookOf(high, s, {}, { ground: 2, chosen: true }).z]).toEqual([0, 2, 2]); });
  test('the worst condition is the one that shows', () => { expect(worstOf([])).toBeNull(); expect(worstOf([{ c: 'slowed' }, { c: 'stunned' }])).toBe('stunned'); expect(worstOf([{ c: 'prone' }, { c: 'knockedOut' }])).toBe('knockedOut'); expect(new Set(WORST).size).toBe(16); });
  test('the shape comes from the side that looks', () => { const s = { groups: [] }, hero = { ...some, side: 0 as const }; expect(lookOf(some, s, {}).form).toBe('monster'); expect(lookOf(hero, s, {}).form).toBe('yours'); expect(lookOf(hero, s, { side: 1 }).form).toBe('rival'); });
  test('a new state is a new picture, a small wound is not', () => { const s = { groups: [] }, k = (o: object): string => lookKey(lookOf({ ...some, hp: 100, hpMax: 100, ...o }, s, {})); expect(k({ acted: true })).not.toBe(k({})); expect(k({ cond: [{ c: 'prone', by: -1 }] })).not.toBe(k({})); expect(k({ hp: 98 })).toBe(k({ hp: 97 })); });
  test('darkness lies where no light reaches', () => {
    const m = maps.find((x) => x.dark)!, s = battle(m), d = darkness(s), light = new Set(s.zones.filter((z) => z.light).flatMap((z) => z.cells)); expect(d.cells.length).toBeGreaterThan(100); expect(d.cells.some((c) => light.has(c))).toBe(false); expect(darkness(battle(maps.find((x) => !x.dark)!)).cells).toEqual([]);
  });
});

describe('playback', () => {
  const s0 = battle(maps[0], 1, 4, 24, { close: true }), { events: evs, after } = events(s0), run = (e: readonly Ev[], v: State = s0, o: object = {}): Score => choreograph(e, v, { speed: 'normal', ...o });
  const kinds = (s: Score): Set<Cue['k']> => new Set(s.cues.map((c) => c.k));
  /** The state that the board shows once every change has been made. */
  const end = (score: Score, v: State): Map<number, { sq: number; hp: number; at: string; cond: string[] }> => {
    const out = new Map(v.units.map((u) => [u.id, { sq: u.sq, hp: u.hp, at: u.at as string, cond: u.cond.map((c) => c.c as string) }]));
    for (const c of score.changes) if (c.c === 'unit') { const u = out.get(c.u)!; if (c.set.sq !== undefined) u.sq = c.set.sq; if (c.set.hp !== undefined) u.hp = c.set.hp; if (c.set.at) u.at = c.set.at; } else if (c.c === 'cond') { const u = out.get(c.u)!; u.cond = u.cond.filter((x) => x !== (c.on?.c ?? c.off)); if (c.on) u.cond.push(c.on.c); } else if (c.c === 'add') out.set(c.unit.id, { sq: c.unit.sq, hp: c.unit.hp, at: 'in', cond: [] });
    return out;
  };
  test('events alone lead to the state after them, at every speed', () => {
    for (const speed of ['normal', 'fast', 'instant']) for (const reduced of [false, true]) for (const [view, e, a] of [[s0, evs, after], [s0, feats(s0).events, feats(s0).after]] as const) {
      const got = end(run(e, view, { speed, reduced, after: a }), view); for (const u of a.units) { const g = got.get(u.id)!; expect([u.name, g.at === 'in']).toEqual([u.name, u.at === 'in']); if (u.at === 'in') expect([u.name, g.sq, g.cond.includes('knockedOut')]).toEqual([u.name, u.sq, u.cond.some((c) => c.c === 'knockedOut')]); }
    }
  });
  test('every event is told once, in order, inside the playback', () => {
    for (const speed of ['normal', 'fast', 'instant'] as const) { const s = run(evs, s0, { speed, after }); expect(s.marks).toHaveLength(evs.length); s.marks.forEach((m, i) => { expect(Number.isFinite(m)).toBe(true); if (i) expect(m).toBeGreaterThanOrEqual(s.marks[i - 1]); expect(m).toBeLessThanOrEqual(s.length + 1e-6); }); for (const c of s.cues) expect(c.t1).toBeLessThanOrEqual(s.length + 1e-6); }
  });
  test('each attack lands within a second, and the next follows within a second', () => {
    let count = 0, followed = 0;
    for (const [id, seed] of [['greenmark-1', 1], ['greenmark-3', 2], ['mire-2', 3], ['ashlands-5', 4]] as const) for (const rival of [false, true]) {
      const v = battle(byId(id), seed, 4, 24, { close: true, rival }), { events: e, after: a } = events(v), s = run(e, v, { after: a }), blows = e.flatMap((x, i) => (x.t === 'attack' ? [i] : [])); count += blows.length;
      for (const c of s.cues) if (c.k === 'strike') { expect(c.hit - c.t0).toBeLessThan(700); expect(c.t1 - c.t0).toBeLessThan(1000); }
      for (let i = 1; i < blows.length; i++) if (e.slice(blows[i - 1], blows[i]).every((x) => !/^(act|move|round|phase|cast|wake|step)/.test(x.t))) { followed++; expect(s.marks[blows[i]] - s.marks[blows[i - 1]]).toBeLessThan(1000); }
    }
    expect(count).toBeGreaterThan(30); expect(followed).toBeGreaterThan(3);
  });
  const spot = (n: number): number => (n % 20) + Math.floor(n / 20) * 36 * 6, crowd = (many: number): State => ({ ...s0, units: [unit(0, { key: 'hero', name: 'Edda', kind: 'hero', side: 0, sq: 35 * 36, hp: 900, hpMax: 900 }), ...Array.from({ length: many }, (_, i) => unit(i + 1, { key: 'mon.goblin', name: `Goblin ${i + 1}`, side: 2, sq: spot(i) }))], groups: [] });
  const phase = (many: number, strikes: number): Ev[] => [{ t: 'phase', k: 'monster' }, ...Array.from({ length: many }, (_, i): Ev[] => {
    const u = i + 1, sq = spot(i), steps: Ev[] = [1, 2, 3, 4, 5, 6].map((n) => ({ t: 'step', u, sq: sq + n * 36, z: 0, how: 'w' }));
    const blow: Ev[] = Array.from({ length: strikes }, () => [{ t: 'attack', u, tg: [0], src: u, how: 'melee', types: ['slashing'] }, { t: 'damage.roll', u, src: u, dice: [{ d: 6, r: 4, kept: true }], total: 4 }, { t: 'hploss', u: 0, by: u, n: 4, was: 900, now: 896 }] as Ev[]).flat();
    return [{ t: 'act.start', u, ap: 4 }, { t: 'move.start', u, from: sq }, ...steps, { t: 'move.end', u, sq: sq + 6 * 36 }, ...blow, { t: 'act.end', u }] as Ev[];
  }).flat()];
  test('what was said of a blow is gone from the map when the next thing begins, so that the line under the map speaks of the same', () => {
    let count = 0;
    for (const [id, seed] of [['greenmark-1', 1], ['greenmark-3', 2], ['mire-2', 3], ['ashlands-5', 4]] as const) for (const speed of ['normal', 'fast'] as const) {
      const v = battle(byId(id), seed, 4, 24, { close: true }), { events: e, after: a } = events(v), s = run(e, v, { after: a, speed });
      e.forEach((x, i) => { if (x.t !== 'attack' && x.t !== 'cast') return; count++; const old = s.cues.filter((c) => (c.k === 'word' || c.k === 'dice' || c.k === 'hit') && c.t0 < s.marks[i] - 0.01 && c.t1 > s.marks[i] + 0.01); expect(old, `${id} ${speed} ${i}`).toEqual([]); });
    }
    expect(count).toBeGreaterThan(20);
  });
  test('a result that a question has cut off from its blow can be read before the next Monster begins', () => {
    const next: Ev[] = [{ t: 'act.start', u: 2, ap: 4 }, { t: 'attack', u: 2, tg: [0], src: 9, how: 'melee' }, { t: 'totalmiss', u: 2, tg: [0] }, { t: 'act.end', u: 2 }] as Ev[];
    for (const end of [{ t: 'hploss', u: 0, by: 1, n: 4, was: 900, now: 896 }, { t: 'totalmiss', u: 1, tg: [0] }, { t: 'block', u: 0 }] as Ev[]) {
      const s = run([end, { t: 'act.end', u: 1 } as Ev, ...next], crowd(2)); expect(s.marks[2] - s.marks[0], end.t).toBeGreaterThanOrEqual(500);
      // And before those who only walk take the line.
      const w = run([end, { t: 'act.end', u: 1 } as Ev, ...phase(1, 0).slice(1).map((x) => ({ ...x, u: 2 }) as Ev)], crowd(2)); expect(w.marks[2] - w.marks[0], end.t).toBeGreaterThanOrEqual(500);
    }
  });
  test('20 Awake Monsters are done within 20 seconds also where questions cut the phase into pieces', () => {
    for (const every of [1, 2, 4]) for (const strikes of [1, 2]) {
      const list = phase(20, strikes), parts: Ev[][] = [[]]; let n = 0;
      list.forEach((e) => { parts[parts.length - 1].push(e); if (e.t === 'attack' && ++n % every === 0) parts.push([]); });
      const v = structuredClone(crowd(20)); let spent = 0;
      for (const p of parts.filter((x) => x.length)) {
        const s = choreograph(p, v, { speed: 'normal', spent }); spent += s.phase![1] - s.phase![0];
        for (const e of p) { const u = v.units.find((x) => x.id === e.u); if (!u) continue; if (e.t === 'act.start') u.acting = true; if (e.t === 'act.end') { u.acting = false; u.acted = true; } if (e.t === 'step') u.sq = e.sq; }
      }
      if (process.env.HS_SAY) console.log(every, strikes, Math.round(spent)); expect(spent, `${every} ${strikes}`).toBeLessThanOrEqual(20_000);
    }
  });
  test('a phase that is far from its limit is not rushed where a question cuts it, nor is the blow of a Hero just before it', () => {
    const hero: Ev[] = [{ t: 'attack', u: 0, tg: [1], src: 5, how: 'melee' }, { t: 'hploss', u: 1, by: 0, n: 2, was: 900, now: 898 }, { t: 'act.end', u: 0 }] as Ev[], l = phase(6, 1), cut = l.findIndex((e) => e.t === 'attack') + 1, v = crowd(6);
    const s = choreograph([...hero, ...l.slice(0, cut)], v, { speed: 'normal', spent: 0 }), free = choreograph([...hero, ...l.slice(0, cut)], v, { speed: 'normal' }); expect(s.pace).toBe(1); expect(s.length).toBe(free.length);
    // In a long phase only the phase itself moves together, and what comes before it keeps its time.
    const many = choreograph([...hero, ...phase(20, 2)], crowd(20), { speed: 'normal', spent: 0 }); expect(many.pace).toBeLessThan(1); expect(many.marks[1]).toBe(s.marks[1]); expect(many.phase![0]).toBeCloseTo(s.phase![0]); expect(many.phase![1] - many.phase![0]).toBeLessThanOrEqual(18_501);
    // The batch that ends the phase holds to what is left of its time as well, and what comes after the phase does not.
    const end = phase(6, 2).slice(1), last = [...end, { t: 'phase', k: 'end' }, { t: 'check', u: 0, d: [12], nat: 12, total: 12, ok: true }] as Ev[], late = choreograph(last, crowd(6), { speed: 'normal', spent: 14_500 }); expect(late.phase![1] - late.phase![0]).toBeLessThanOrEqual(4001); expect(late.length).toBeGreaterThan(late.phase![1]);
  });
  test('what befalls somebody at the end of the round is shown where they stand', () => {
    const s = run([{ t: 'phase', k: 'end' }, { t: 'check', u: 0, d: [3], nat: 3, total: 3, ok: false }, { t: 'hploss', u: 0, n: 1, was: 900, now: 899 }, { t: 'check', u: 3, d: [3], nat: 3, total: 3, ok: false }] as Ev[], crowd(4)), l = s.cues.filter((c) => c.k === 'look');
    expect(l).toHaveLength(2); expect(l[1].t0 - s.marks[2]).toBeGreaterThanOrEqual(250);
  });
  test('what befalls many at once is shown at once', () => {
    const shake = (n: number): Ev[] => [{ t: 'phase', k: 'end' }, ...Array.from({ length: n }, (_, i): Ev[] => [{ t: 'check', u: i, d: [3], nat: 3, total: 3, ok: false }, { t: 'hploss', u: i, n: 1, was: 900, now: 899 }] as Ev[]).flat()] as Ev[], s = run(shake(16), crowd(16)), l = s.cues.filter((c) => c.k === 'look');
    expect(l).toHaveLength(1); expect(l[0]).toMatchObject({ crowd: true }); expect(s.length).toBeLessThan(6000);
    expect(run(shake(4), crowd(4)).cues.filter((c) => c.k === 'look')).toHaveLength(4);
  });
  test('a phase keeps to its time when the Monsters act first in the round', () => {
    const s = choreograph([{ t: 'phase', k: 'end' }, { t: 'check', u: 0, d: [12], nat: 12, total: 12, ok: true }, { t: 'round.start', round: 2 }, ...phase(20, 2)] as Ev[], crowd(20), { speed: 'normal', spent: 0 }); expect(s.phase![0]).toBeGreaterThan(0); expect(s.pace).toBeLessThan(1);
    expect(s.phase![1] - s.phase![0]).toBeGreaterThan(5000); expect(s.phase![1] - s.phase![0]).toBeLessThanOrEqual(18_501);
  });
  test('those who hide on their way walk with the others', () => {
    const l = phase(6, 0).flatMap((e): Ev[] => (e.t === 'move.start' ? [{ t: 'cond', u: e.u, on: { c: 'hidden' }, c: 'hidden' } as never, e] : [e])); expect(run(l, crowd(6)).length).toBeLessThan(run(phase(6, 0), crowd(6)).length + 600);
  });
  test('those who only walk are shown together', () => { const s = run(phase(6, 0), crowd(6)), l = s.cues.filter((c) => c.k === 'look'); expect(l).toHaveLength(1); expect(l[0]).toMatchObject({ crowd: true }); for (let i = 0; i < 6; i++) expect((l[0] as { cells: number[] }).cells).toEqual(expect.arrayContaining([spot(i), spot(i) + 6 * 36])); });
  test('walks without a blow overlap', () => { const s = run(phase(20, 0), crowd(20)); expect(s.length).toBeLessThan(5000); const m = s.cues.filter((c) => c.k === 'move'); expect(m).toHaveLength(20); expect(m[1].t0).toBeLessThan(m[0].t1); });
  test('20 Awake Monsters that all walk and strike twice are done within 20 seconds', () => { const s = run(phase(20, 2), crowd(20)); expect(s.length).toBeLessThanOrEqual(20_000); expect(run(phase(20, 2), crowd(20), { speed: 'fast' }).length).toBeLessThan(s.length * 0.5); });
  test('instant takes no time and shows nothing in between', () => { const s = run(evs, s0, { speed: 'instant', after }); expect(s.length).toBe(0); expect(s.cues).toEqual([]); expect(s.changes.every((c) => c.t === 0)).toBe(true); });
  test('reduced motion has no travel, rings, or splashes, and keeps words and numbers', () => { for (const e of [evs, feats(s0).events]) { const k = kinds(run(e, s0, { reduced: true, after })); for (const x of ['move', 'splash', 'ring'] as const) expect(k.has(x)).toBe(false); expect(k.has('hit')).toBe(true); expect(k.has('dice')).toBe(true); } });
  test('words stand clear of the other side of the blow', () => {
    const v = { ...crowd(1), units: [unit(0, { key: 'a', name: 'Edda', side: 0, sq: 36 * 5 + 5 }), unit(1, { key: 'b', name: 'Goblin 1', side: 2, sq: 36 * 6 + 5 })] }, e: Ev[] = [{ t: 'attack', u: 0, tg: [1], src: 1, how: 'melee' }, { t: 'damage.roll', u: 0, src: 1, dice: [{ d: 8, r: 1, kept: true }], total: 1 }, { t: 'totalmiss', u: 0, tg: [1] }], back: Ev[] = [{ ...e[0], u: 1, tg: [0] }, { ...e[1], u: 1 }, { ...e[2], u: 1, tg: [0] }];
    const side = (s: Score, k: 'word' | 'dice'): number => { const c = s.cues.find((x) => x.k === k)!; return 'side' in c ? c.side : 9; }; expect(side(run(e, v), 'word')).not.toBe(0); expect(side(run(e, v), 'dice')).toBe(0); expect(side(run(back, v), 'word')).toBe(0); expect(side(run(back, v), 'dice')).not.toBe(0);
  });
  test('unknown and empty events do no harm', () => { expect(run([]).length).toBe(0); expect(() => run([{ t: 'hold', u: 3 }, { t: 'cond', u: 999, c: 'prone' }, { t: 'forced', u: 1 }, { t: 'attack' }, { t: 'step', u: 999, sq: 4 }] as Ev[])).not.toThrow(); });
});

describe('death markers', () => {
  test('rule.5-8.death (1815): a marker lies in the space where a Hero died, and nowhere else', () => {
    // On a map 10 wide: square 23 is column 3 of row 2. A living Hero, a slain Hireling or Monster, and a Hero who died off the battlefield leave none.
    const u = (kind: string, at: string, sq: number, sz = 1): never => ({ kind, at, sq, sz }) as never;
    expect(graves([u('hero', 'dead', 23), u('hero', 'in', 24), u('hireling', 'dead', 25), u('monster', 'dead', 26), u('hero', 'dead', -1), u('hero', 'dead', 30, 2)], 10)).toEqual([[3.5, 2.5], [1, 4]]);
  });
});
describe('what a piece says about itself', () => {
  const s = { groups: [], objs: [{ id: 3, kind: 'objective', key: 'x', name: 'Dispatch Satchel' }, { id: 4, kind: 'objective', key: 'y', name: 'Strongbox' }] } as never, u = battle(maps[0]).units[0];
  test('two conditions are both named, and more are counted', () => {
    const of = (...c: string[]): (string | number)[] => { const l = lookOf({ ...u, hp: 5, cond: c.map((x) => ({ c: x, by: -1 })) } as never, s, {}); return [l.worst, l.second, l.more]; };
    expect(of('bleeding', 'stunned')).toEqual(['Stunned', 'Bleeding', 1]); expect(of('slowed', 'blinded', 'cursed')).toEqual(['Blinded', 'Slowed', 2]); expect(of('stunned', 'prone')).toEqual(['Stunned', '', 0]);
  });
  test('what is carried has the shape that it has on the ground', () => { const of = (carry: number[]): string => lookOf({ ...u, carry } as never, s, {}).carry; expect([of([]), of([3]), of([4])]).toEqual(['', 'bag', 'chest']); });
  test('the Strongbox shows before a Satchel, in the hand and on the ground, and a gravestone hides neither', () => {
    expect([lookOf({ ...u, carry: [3, 4] } as never, s, {}).carry, lookOf({ ...u, carry: [4, 3] } as never, s, {}).carry]).toEqual(['chest', 'chest']);
    const lie = (name: string, sq: number, held = -1): never => ({ kind: 'objective', key: name, name, sq, held }) as never, l = heaps([lie('Strongbox', 12), lie('Satchel', 12), lie('Satchel', 15), lie('Satchel', 3, 2)], 10, [[5.5, 1.5]]);
    expect(l.map((x) => [x.shape, x.x, x.y, x.nth, x.of])).toEqual([['bag', 2, 1, 0, 2], ['chest', 2, 1, 1, 2], ['bag', 5, 1, 0, 1]]);
    expect(l[1].dx).toBeGreaterThan(l[0].dx); expect(l[2].dx).toBeGreaterThan(0); expect(l[2].dy).toBeGreaterThan(0);
  });
  test('a Treasure Chest does not look like the Strongbox, and a name of five letters stands whole', () => {
    const of = (name: string): string => shapeOf({ kind: name === 'Strongbox' ? 'objective' : 'chest', key: 'c1', name }); expect([of('Strongbox'), of('Treasure Chest')]).toEqual(['chest', 'coffer']);
    expect([...shortsOf(['Edric', 'Varek', 'Mossgrave'].map((name, id) => ({ id, side: 0, name })) as never).values()]).toEqual(['Edric', 'Varek', 'Moss']);
  });
  test('names cut short are never alike', () => {
    const l = ['Ironbrow', 'Ironscar', 'Drumskull', 'Edric', 'Edric'].map((name, id) => ({ id, side: id % 2, name })) as never, m = shortsOf(l); expect([...m]).toEqual([[0, 'Ironb'], [1, 'Irons'], [2, 'Drum']]);
  });
  test('a sheet that leaves next to no room does not shrink the board to a speck', () => { const c = new Camera(); Object.assign(c, { w: 24, h: 24, vw: 360, vh: 400, inset: { top: 0, right: 0, bottom: 395, left: 0 } }); expect(c.fitPx).toBeGreaterThanOrEqual(6); });
  test('a view on its way elsewhere does not take what it still sees for seen', () => {
    const c = new Camera(); Object.assign(c, { w: 60, h: 60, vw: 390, vh: 500, x: 15, y: 15, px: 30 }); const here = [14, 14, 16, 16] as const, there = { x: 45, y: 45, px: 30 };
    expect(chase(c, null, here)).toBeNull(); const s = chase(c, there, here)!; expect(s).not.toBeNull(); expect(c.at(s).sees(here, 1)).toBe(true); expect([c.x, c.y]).toEqual([15, 15]);
  });
  test('the view draws back for a crowd, not too far, and comes back after it', () => {
    const c = new Camera(); Object.assign(c, { w: 60, h: 60, vw: 390, vh: 500, x: 15, y: 15, px: 30 });
    const wide = survey(c, null, [10, 10, 25, 20])!; expect(wide.px).toBeLessThan(30); expect(c.at(wide).sees([10, 10, 25, 20], 0.5)).toBe(true);
    const far = survey(c, null, [2, 2, 58, 58])!; expect(far.px).toBeCloseTo(30 * BACK); expect([far.x, far.y]).toEqual([30, 30]);
    expect(chase(c, wide, [14, 14, 16, 16], 30)!.px).toBe(30);
  });
  test('a place that is no place leaves the view where it is, and never blank', () => { const c = new Camera(); Object.assign(c, { w: 36, h: 36, vw: 390, vh: 844, x: 18, y: 18, px: 30 }); for (const s of [{ x: NaN, y: 3, px: 30 }, { x: 3, y: Infinity, px: 30 }, { x: 3, y: 3, px: NaN }]) c.set(s); expect([c.x, c.y, c.px]).toEqual([18, 18, 30]); });
  test('a board smaller than the view stands in its middle, when the game chooses the view', () => { const c = new Camera(); Object.assign(c, { w: 24, h: 24, vw: 390, vh: 700 }); expect(c.hold([0, 20, 24, 24], 14, 52).y).toBe(12); });
  test('the sign for the way out hides nobody who stands where it would point, and no square that may be chosen', () => {
    const view = [20, 20, 384, 349] as const, long = [100, 24] as const, small = [26, 24] as const, over = (s: { x: number; y: number }, [w, h]: readonly [number, number] | readonly number[], r: readonly number[]): boolean => r[2] > s.x - w / 2 && r[0] < s.x + w / 2 && r[3] > s.y - h / 2 && r[1] < s.y + h / 2;
    expect(signAt(334, 180, [[...long], [...small]], view, [], [])).toEqual({ x: 334, y: 180, i: 0 });
    // Mara stands at the right edge, and the square beside her is chosen.
    const mara = [300, 160, 345, 200] as const, sq = [345, 160, 384, 200] as const, a = signAt(334, 180, [[...long], [...small]], view, [mara, sq], [])!;
    expect(a.i).toBe(0); expect([mara, sq].some((r) => over(a, long, r))).toBe(false);
    // The squares that may be chosen fill all but a corner: only the arrow has room. When they fill everything, it still keeps off her.
    const wish = [[0, 0, 340, 400], [340, 60, 400, 400]] as const, b = signAt(334, 100, [[...long], [...small]], view, [mara], [...wish])!; expect(b.i).toBe(1); expect(wish.some((r) => over(b, small, r))).toBe(false);
    const c = signAt(334, 180, [[...long], [...small]], view, [mara], [[0, 0, 400, 400]])!; expect(over(c, long, mara)).toBe(false);
    expect(signAt(334, 180, [[...long], [...small]], view, [[0, 0, 400, 400]], [])).toBeNull();
  });
});
describe('the name of a way out', () => {
  const box = (a: readonly number[], [w, h]: readonly [number, number]): number[] => [a[0] - w / 2, a[1] - h / 2, a[0] + w / 2, a[1] + h / 2], meet = (a: readonly number[], b: readonly number[]): boolean => a[2] > b[0] && a[0] < b[2] && a[3] > b[1] && a[1] < b[3];
  type Four = [number, number, number, number];
  const cam = new Camera(); Object.assign(cam, { w: 24, h: 24, vw: 390, vh: 500, x: 19, y: 13, px: 34 });
  const size: [number, number] = [82, 18], view: Four = [20, 20, 387, 497], edge = Array.from({ length: 24 }, (_, y) => y * 24 + 23), sq = (x: number, y: number): Four => { const [a, b] = cam.toScreen(x, y); return [a, b, a + 34, b + 34]; };
  test('keeps off the squares that may be chosen while the same edge has room, and lies whole in the view', () => {
    const wish: Four[] = []; for (let x = 17; x < 24; x++) for (let y = 9; y < 17; y++) wish.push(sq(x, y));
    const b = box(exitSign(edge, cam, size, view, cam.toScreen(21.5, 12.5), [sq(21, 12), ...wish])!, size);
    expect(wish.some((r) => meet(b, r))).toBe(false); expect(b[0] >= view[0] && b[1] >= view[1] && b[2] <= view[2] && b[3] <= view[3]).toBe(true);
  });
  test('never covers the Hero who is about to leave', () => {
    const own = sq(23, 12), at = exitSign(edge, cam, size, view, cam.toScreen(23.5, 12.5), [own])!;
    expect(at).not.toBeNull(); expect(meet(box(at, size), own)).toBe(false);
  });
  test('is left out where it would be cut off, or hide somebody', () => {
    expect(exitSign([0], cam, size, view, null, [])).toBeNull();
    expect(exitSign(edge, cam, size, view, null, [[0, 0, 390, 500]])).toBeNull();
  });
  test('has one arrow for each side, and none inside the map', () => {
    expect(exitRuns(edge, 24, 24)[0]).toMatchObject({ x: 24, y: 12, dx: 1, dy: 0, n: 24 }); expect(exitRuns([30], 24, 24)).toEqual([]);
  });
});

test('a frame can be drawn on a piece of any size: the canvas refuses a radius under 0', () => {
  const g = new Proxy({}, { get: (_, k) => (k === 'arc' ? (_x: number, _y: number, r: number) => { if (r < 0) throw new Error(`The radius provided (${r}) is negative.`); } : () => {}), set: () => true }) as unknown as Parameters<typeof frame>[0];
  for (const form of ['yours', 'rival', 'monster'] as const) for (const d of [1, 2]) for (const r of [0.5, 1, 2.8, 5, 12, 40]) expect(() => frame(g, form, r, d)).not.toThrow();
});
describe('whose is what, where pieces stand close', () => {
  const at = (bodies: number[], things: number[] = [], feet: number[] = []) => ({ bodies: new Set(bodies), things: new Set(things), feet: new Set(feet) }), all = (): boolean => true;
  test('a load keeps inside its own square when somebody stands at the left, or the map ends there', () => {
    expect(roomOf(12, 1, 10, at([11, 12]), all).next).toBe(true); expect(roomOf(12, 1, 10, at([12, 13]), all).next).toBe(false); expect(roomOf(10, 1, 10, at([10]), all).next).toBe(true);
    // A large piece has two squares at its left.
    expect(roomOf(12, 2, 10, at([12, 13, 22, 23, 21]), all).next).toBe(true); expect(lookKey({ ...lookOf(battle(maps[0]).units[0], { groups: [] }, {}), next: true })).not.toBe(lookKey(lookOf(battle(maps[0]).units[0], { groups: [] }, {})));
  });
  test('a Satchel beside somebody does not cut their name, and another body does', () => {
    expect(roomOf(12, 1, 10, at([12], [13]), all)).toMatchObject({ left: true, right: true, far: 3 }); expect(roomOf(12, 1, 10, at([12, 13]), all)).toMatchObject({ left: true, right: false, far: 1 });
    // A name that has to stay inside its own square would lie on it.
    expect(roomOf(12, 1, 10, at([12, 2], [13]), all).right).toBe(false); expect(roomOf(12, 1, 10, at([12], [13]), () => false)).toMatchObject({ left: false, right: false, far: 0 });
  });
  test('what somebody dropped looks like no treasure', () => {
    const of = (kind: string, key: string, name: string): string => shapeOf({ kind, key, name });
    expect([of('item', 'wpn.club', 'Club'), of('item', 'shd.heater-shield', 'Heater Shield'), of('objective', 'x', 'Dispatch Satchel'), of('item', 'pot.t1.x', 'Healing Potion')]).toEqual(['weapon', 'shield', 'bag', 'bag']);
    const lie = (kind: string, key: string, name: string): never => ({ kind, key, name, sq: 12, held: -1 }) as never;
    expect(heaps([lie('objective', 's', 'Strongbox'), lie('objective', 'a', 'Satchel'), lie('item', 'wpn.club', 'Club')], 10).map((l) => l.shape)).toEqual(['weapon', 'bag', 'chest']);
  });
});
