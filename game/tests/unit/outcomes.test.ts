// tools/outcomes.ts, the proof of gate 5: what it asks for, which battle it plays next, that a battle comes out the same twice, and that the map check sees a mistake.
import { beforeAll, describe, expect, it } from 'vitest';
import type { Db } from '../../src/data/load.ts';
import { cloneState } from '../../src/engine/clone.ts';
import { grid } from '../../src/engine/geom.ts';
import { T_BLOCKING } from '../../src/engine/types.ts';
import { flood, look } from '../../src/rival/look.ts';
import { checkBoard } from '../../tools/outcomes-maps.ts';
import { battle, cells, CORE, GRADES, lacks, lay, missing, next, table, type Cell, type Plan, type Row } from '../../tools/outcomes.ts';
import { ready } from '../kit.ts';

let db: Db;
beforeAll(async () => { db = await ready(...['greenmark', 'ashlands', 'undermarches', 'pale-city', 'sun-drowned', 'mire'].map((c) => `sec-${c}`), 'scn-greenmark-1', 'scn-undermarches-1', 'weather-1', 'weather-2'); });
const PVE = 'scn.greenmark-1/pve/2', PVP = 'scn.greenmark-1/pvpve/2';
const row = (cell: string, k: number, how: Plan['how'], winner: number, x: Partial<Row> = {}): Row => { const [scenario, mode, size] = cell.split('/'); return { id: `${cell}#${k}`, cell, k, seed: 1, scenario, mode: mode as Plan['mode'], size: Number(size), how, hands: [{ bot: 'scripted', lvl: 1 }], sec: [], wea: '', ok: true, winner, grade: winner === 0 ? 'costly' : 'catastrophe', end: 'x', rounds: 8, steps: 1, acts: 1, ms: 1, ...x }; };
const cell = (id: string): Cell => { const c = cells().find((x) => x.id === id); if (!c) throw new Error(id); return c; };

describe('what is asked', () => {
  it('asks for 36 scenarios in both modes at every size, their grades, 120 Secondary Objectives, and 36 Weather results', () => {
    const l = cells(), n = (f: (c: Cell) => boolean): number => l.filter(f).length;
    expect(CORE.every((id) => db.scenarios.all.some((s) => s.id === id))).toBe(true);
    expect([n((c) => !c.about), n((c) => c.about === 'grade'), n((c) => c.about === 'sec'), n((c) => c.about === 'wea')]).toEqual([288, 36, 120, 36]);
    expect(new Set(l.map((c) => c.id)).size).toBe(l.length);
  });
  it('wants a win and a loss, and of a contest a win of either party: a draw is neither', () => {
    expect(lacks(cell(PVE), [])).toEqual(['plain', 'win', 'loss']);
    expect(lacks(cell(PVE), [row(PVE, 0, 'plain', 0), row(PVE, 1, 'plain', -1)])).toEqual([]);
    expect(lacks(cell(PVP), [row(PVP, 0, 'plain', 0), row(PVP, 1, 'plain', -1)])).toEqual(['loss']);
  });
  it('counts the grades of a scenario from all its battles, and a broken battle for nothing', () => {
    const g = cell('scn.greenmark-1/grades'), l = [row(PVE, 0, 'plain', 0, { grade: 'major' }), row(PVE, 1, 'plain', 0, { ok: false, bad: ['Stalled'] })];
    expect(lacks(g, l)).toEqual(GRADES.filter((x) => x !== 'major'));
    expect(missing(l, ['scn.greenmark-1/pve/2'])[0]).toContain('broken: Stalled');
  });
  it('takes a Secondary Objective only when somebody has tried it', () => {
    const id = 'sec.greenmark.lost-childs-trail', of = (tried: boolean, done: boolean): Row => row(PVE, 0, 'plain', 0, { secs: { [id]: { tried, done } } });
    expect([lacks(cell(id), []), lacks(cell(id), [of(false, false)]), lacks(cell(id), [of(true, false)])]).toEqual([['set out'], ['tried'], []]);
  });
});

describe('what is played next', () => {
  it('begins with plain parties, takes a stronger one without a win, a poorer one without a loss, and ends', () => {
    const c = cell(PVE), lost = [row(PVE, 0, 'plain', -1), row(PVE, 1, 'plain', -1)], won = [row(PVE, 0, 'plain', 0), row(PVE, 1, 'plain', 0)];
    expect(next(c, [], db)).toMatchObject({ how: 'plain', id: `${PVE}#0`, mode: 'pve', size: 2 });
    expect(next(c, lost, db)).toMatchObject({ how: 'strong', k: 2 });
    expect(next(c, won, db)).toMatchObject({ how: 'poor', k: 2 });
    expect(next(c, [lost[0], won[1]], db)).toBeNull();
    expect(next(c, lost, db)).toEqual(next(c, lost, db));
  });
  it('sends whoever goes from step to step where every strong party has failed, and nobody where the steps are not written down', () => {
    const lost = (id: string, n: number): Row[] => Array.from({ length: n }, (_, k) => row(id, k, k < 2 ? 'plain' : 'strong', -1)), id = 'scn.sun-drowned-2/pve/1';
    expect(next(cell(id), lost(id, 241), db)?.hands[0].bot).not.toMatch(/^seeker/);
    expect(next(cell(id), lost(id, 242), db)).toMatchObject({ how: 'strong', hands: [{ bot: expect.stringMatching(/^seeker/) }] });
    expect([next(cell(id), lost(id, 4002), db), next(cell(PVE), lost(PVE, 242), db)]).toEqual([null, null]);
  });
  it('plays a broken battle again under its own name', () => { expect(next(cell(PVE), [row(PVE, 0, 'plain', 0, { ok: false })], db)?.id).toBe(`${PVE}#0`); });
});

describe('a battle and its board', () => {
  it('comes to an end, legal at every step, and the same way twice', () => {
    const p = next(cell('scn.greenmark-1/pve/1'), [], db)!, a = battle(db, p), b = battle(db, p);
    expect(a.bad).toBeUndefined();
    expect(a).toMatchObject({ ok: true, wea: p.wea });
    expect(Object.keys(a.secs!)).toEqual(p.sec);
    expect([b.print, b.steps, b.end]).toEqual([a.print, a.steps, a.end]);
  }, 60000);
  it('a long way out never makes a thing worth less in the arms than on the ground: the Survey Map, across the whole Chasm', () => {
    const s = lay(db, { ...next(cell(PVE), [], db)!, scenario: 'scn.undermarches-2', sec: ['none'], wea: 'none' }).state, l = look(s, 0), u = s.units.find((x) => x.kind === 'hero' && x.side === 0)!;
    expect(l.exits(u)!.cells.length).toBeGreaterThan(0);
    expect(l.pull * Math.max(...flood(grid(s), l.exits(u)!.cells))).toBeLessThanOrEqual(0.5 + 1e-9);
  });
  it('table: a scenario that only strong parties win is said to be so', () => {
    const l = table([row(PVE, 0, 'plain', -1), row(PVE, 1, 'plain', -1), row(PVE, 2, 'strong', 0)]).find((x) => x.scenario === 'scn.greenmark-1' && x.mode === 'pve')!;
    expect(l).toMatchObject({ plain: 2, win: 0, loss: 2 });
    expect(l.note).toContain('never won by plain parties; won by scripted at Level 1');
  });
  it('the map check finds nothing on a sound board, and sees a mark walled in and a Monster in a wall', () => {
    const hand = { bot: 'scripted', lvl: 3 }, s = lay(db, { id: '', cell: '', k: 0, seed: 1, scenario: 'scn.greenmark-1', mode: 'pvpve', size: 2, how: 'plain', hands: [hand, hand], sec: ['none'], wea: 'none' }).state;
    expect(checkBoard(s, 'greenmark-1', 2).bad).toEqual([]);
    const walled = cloneState(s), { w, h } = s.map, [mark] = Object.entries(s.map.marks)[0], at = s.map.marks[mark][0], type = s.map.type.slice();
    for (let y = -2; y <= 2; y++) for (let x = -2; x <= 2; x++) { const X = (at % w) + x, Y = Math.floor(at / w) + y; if ((x || y) && X >= 0 && Y >= 0 && X < w && Y < h) type[Y * w + X] = T_BLOCKING; }
    walled.map = { ...s.map, type };
    expect(checkBoard(walled, 'greenmark-1', 2).bad.join('\n')).toContain(`the mark ${mark} cannot be reached`);
    const m = s.units.find((u) => u.side === 2 && u.at === 'in')!, inWall = cloneState(s), t2 = s.map.type.slice(); t2[m.sq] = T_BLOCKING; inWall.map = { ...s.map, type: t2 };
    expect(checkBoard(inWall, 'greenmark-1', 2).bad.join('\n')).toContain(`${m.name} stands in terrain where it does not fit`);
  });
});
