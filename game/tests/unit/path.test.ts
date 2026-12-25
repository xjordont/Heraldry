// The printed numbers and examples of movement: 4.4.2 to 4.4.10, 2.9.3 to 2.9.7, 5.5.4, and the movers of 9.6. Each test names its lines in the manuscript.
import { describe, expect, it } from 'vitest';
import { cellsOf, emptyOcc, gridOf, occPut, OCC } from '../../src/engine/geom.ts';
import type { Grid, Occ } from '../../src/engine/geom.ts';
import * as X from '../../src/engine/path.ts';
import type { Mover } from '../../src/engine/path.ts';
import { TAG } from '../../src/engine/types.ts';
import type { Feature, MapData, PathStep, SizeCode, Sq, Unit } from '../../src/engine/types.ts';

const KEY: Record<string, [number, number, number, number]> = {
  '.': [0, 0, 0, 0], c: [1, 0, 0, 0], i: [2, 0, 0, 0], '#': [3, 0, 0, 0], o: [2, TAG.pit, -4, 0], v: [2, TAG.pit | TAG.climbable, -2, 0], b: [2, TAG.climbable, 0, 0],
  d: [0, TAG.difficult, 0, 0], n: [0, TAG.difficult | TAG.natural, 0, 0], '~': [0, TAG.shallow | TAG.natural, 0, 0], '=': [0, TAG.deep | TAG.natural, 0, 0],
  s: [0, TAG.slippery | TAG.natural, 0, 0], '!': [0, TAG.dangerous, 0, 0], '%': [0, TAG.dangerous | TAG.difficult, 0, 0], '/': [0, TAG.stair, 1, 0],
  1: [0, 0, 1, 0], 2: [0, 0, 2, 0], 3: [0, 0, 3, 0], P: [0, TAG.climbable, 2, 2], Q: [0, TAG.climbable, 3, 2], R: [0, 0, 3, 3], f: [0, TAG.indoors, 0, 0],
};
const board = (...rows: string[]): { g: Grid; xy: (x: number, y: number) => Sq } => {
  const w = rows[0].length; const h = rows.length; const n = w * h;
  const m = { id: 't', w, h, type: new Uint8Array(n), tags: new Uint16Array(n), elev: new Int8Array(n), feat: new Int16Array(n).fill(-1), features: [] as Feature[], marks: {}, zones: {}, dark: false, climate: 'greenmark' } as unknown as MapData;
  rows.join('').split('').forEach((ch, i) => { const [type, tags, elev, body] = KEY[ch] ?? KEY['.']; m.type[i] = type; m.tags[i] = tags; m.elev[i] = elev; if (type || body) { m.feat[i] = m.features.length; m.features.push({ id: `f${i}`, name: ch, type: body || type, tags: [], cells: [i] } as unknown as Feature); } });
  return { g: gridOf(m), xy: (x, y) => y * w + x };
};
const open = (n = 20): ReturnType<typeof board> => board(...Array.from({ length: n }, () => '.'.repeat(n)));
const nobody = (g: Grid): Occ => emptyOcc(g.w, g.h, 1);
/** Others start at uid 1: [square, Size, team, bits]. The mover is uid 0, on team 0. */
const with_ = (g: Grid, ...us: [Sq, SizeCode, number, number?][]): Occ => { const o = emptyOcc(g.w, g.h, us.length + 1); us.forEach(([sq, sz, team, bits], i) => { o.info[i + 1] = sz | (bits ?? 0) | (team << 8); occPut(g.w, o, i + 1, sq); }); return o; };
/** Speed is given in inches. */
const mover = (sq: Sq, speed = 6, over: Partial<Mover> = {}): Mover => X.moverFor({ groups: [] }, { id: 0, kind: 'hero', side: 0, group: 0, sz: over.sz ?? 1, sq, z: 0, spd: speed * 2, cond: [] } as unknown as Unit, over);
const walk = (...sqs: Sq[]): PathStep[] => sqs.map((s) => [s, 'w']);
/** Cost in inches of the best route, or null. */
const inches = (g: Grid, o: Occ, m: Mover, to: Sq): number | null => { const c = X.reach(g, o, m).cost[to]; return c < 0 ? null : c / 2; };

describe('walking (1311 to 1337)', () => {
  it('Speed 5": one orthogonal and two diagonal squares cost 4", and then only an orthogonal square fits (1337)', () => {
    const { g, xy } = open(); const o = nobody(g); const m = mover(xy(5, 5), 5); const p = walk(xy(6, 5), xy(7, 6), xy(8, 7));
    expect([X.verifyPath(g, o, m, p).ok, X.verifyPath(g, o, m, p).cost]).toEqual([true, 8]);
    expect(X.verifyPath(g, o, m, [...p, [xy(9, 7), 'w']])).toMatchObject({ ok: true, cost: 10 });
    expect(X.verifyPath(g, o, m, [...p, [xy(9, 8), 'w']])).toMatchObject({ ok: false, at: 3, why: 'There is not enough movement left.' });
    expect(X.verifyPath(g, o, m, walk(xy(7, 5)))).toMatchObject({ ok: false, at: 0 });
  });
  it('Difficult Terrain costs 2" for an orthogonal step and 3" for a diagonal one (901)', () => {
    const { g } = board('.d', 'dd'); const o = nobody(g); expect(X.stepCost(g, o, mover(0), 0, 1).cost).toBe(4); expect(X.stepCost(g, o, mover(0), 0, 3).cost).toBe(6); expect(X.stepCost(g, o, mover(1), 1, 0).cost).toBe(2);
    expect(X.stepCost(g, o, mover(0, 6, { noDifficult: true }), 0, 1).cost).toBe(2); expect(X.stepCost(g, o, mover(0, 6, { noNatural: true }), 0, 1).cost).toBe(4);
  });
  it('cannot enter Impassable or Blocking Terrain, or a pit, and says why', () => {
    const { g } = board('.i', '.#', '.o'); const o = nobody(g);
    expect(X.stepCost(g, o, mover(0), 0, 1).why).toBe('Impassable Terrain is in the way.'); expect(X.stepCost(g, o, mover(2), 2, 3).why).toBe('Blocking Terrain is in the way.'); expect(X.stepCost(g, o, mover(4), 4, 5).ok).toBe(false);
    expect(X.stepCost(g, o, mover(0), 0, 99).why).toBe('That square is off the battlefield.');
  });
  it('turns a corner only when one of the 2 positions beside it is open (1333)', () => {
    const { g } = board('.#', '#.'); expect(X.stepCost(g, nobody(g), mover(0), 0, 3).why).toBe('Both ways around that corner are closed.');
    const b = board('.#', '..'); expect(X.stepCost(b.g, nobody(b.g), mover(0), 0, 3)).toMatchObject({ ok: true, cost: 3 });
    // Enemies close a corner as terrain does. Allies do not.
    const c = board('..', '#.'); expect(X.stepCost(c.g, with_(c.g, [1, 1, 1]), mover(0), 0, 3).ok).toBe(false); expect(X.stepCost(c.g, with_(c.g, [1, 1, 0]), mover(0), 0, 3).ok).toBe(true);
  });
  it('passes allies but not enemies, and stops on neither (1319, 1321)', () => {
    const { g } = board('....'); const ally = with_(g, [1, 1, 0]); const foe = with_(g, [1, 1, 1]);
    expect(X.verifyPath(g, ally, mover(0), walk(1, 2)).ok).toBe(true); expect(X.verifyPath(g, ally, mover(0), walk(1))).toMatchObject({ ok: false, at: 1, why: 'You cannot stop there.' });
    expect(X.verifyPath(g, foe, mover(0), walk(1, 2))).toMatchObject({ ok: false, at: 0, why: 'An enemy is in the way.' });
    const r = X.reach(g, ally, mover(0)); expect([...r.cost]).toEqual([0, -1, 4, 6]); expect(X.pathTo(r, 2)).toEqual(walk(1, 2)); expect(X.pathTo(r, 1)).toBeNull();
    expect(X.stepCost(g, ally, mover(0, 6, { alone: true }), 0, 1).why).toBe('A combatant is in the way.');
    expect(X.verifyPath(g, foe, mover(0, 6, { through: true }), walk(1, 2)).ok).toBe(true);
  });
  it('passes a Hidden enemy, which stops being Hidden (1892)', () => {
    const { g } = board('...'); const o = with_(g, [1, 1, 1, OCC.hidden]); const v = X.verifyPath(g, o, mover(0), walk(1, 2)); expect(v.ok).toBe(true); expect(v.steps[0].over).toEqual([1]); expect(X.verifyPath(g, o, mover(0), walk(1)).ok).toBe(false);
  });
  it('Small passes Large and Huge combatants, enemies included, and nobody else (631)', () => {
    const { g } = board('.....', '.....'); const small = mover(0, 6, { sz: 0, small: true });
    expect(X.verifyPath(g, with_(g, [1, 2, 1]), small, walk(1, 2, 3)).ok).toBe(true); expect(X.verifyPath(g, with_(g, [1, 2, 1]), small, walk(1, 2)).ok).toBe(false);
    expect(X.verifyPath(g, with_(g, [1, 1, 1]), small, walk(1, 2)).ok).toBe(false); expect(X.verifyPath(g, with_(g, [1, 2, 1]), mover(0), walk(1, 2, 3)).ok).toBe(false);
  });
  it('a Large combatant needs every square to be legal, and pays the highest cost (1335, 18387)', () => {
    const { g, xy } = board('......', '...d..', '......', '....#.', '......'); const o = nobody(g); const m = mover(xy(0, 0), 6, { sz: 2 });
    expect(X.stepCost(g, o, m, 0, 1).cost).toBe(2); expect(X.stepCost(g, o, m, xy(1, 0), xy(2, 0)).cost).toBe(4); expect(X.stepCost(g, o, m, xy(1, 1), xy(2, 0)).cost).toBe(6);
    expect(X.stepCost(g, o, m, xy(3, 1), xy(3, 2)).why).toBe('Blocking Terrain is in the way.'); expect(X.stepCost(g, o, m, xy(4, 0), xy(5, 0)).why).toBe('That square is off the battlefield.');
    expect(X.stepCost(g, o, m, 0, 1)).toMatchObject({ entered: [2, 8], left: [0, 6] });
    // Through an ally, but not to a stop on one.
    const ally = with_(g, [xy(2, 1), 1, 0]); expect(X.verifyPath(g, ally, m, walk(1, 2, 3)).ok).toBe(true); expect(X.verifyPath(g, ally, m, walk(1)).ok).toBe(false);
  });
  it('does not enter the square of an unresolved marker (1331)', () => { const { g } = board('...', '###'); const o = nobody(g); o.marks.push(1); expect(X.stepCost(g, o, mover(0), 0, 1).why).toBe('A marker is in the way.'); });
  it('keeps out of squares that a rule bars (4603), and away from what it fears (1884)', () => {
    const { g } = board('.....'); const o = nobody(g); expect(X.stepCost(g, o, mover(0, 6, { shut: [1] }), 0, 1).why).toBe('A rule bars that square.');
    const scared = mover(2, 6, { tethers: [{ sq: 4, sz: 1, hold: 'away' }] }); expect([...X.reach(g, o, scared).cost]).toEqual([4, 2, 0, -1, -1]); expect(X.stepCost(g, o, scared, 2, 3).why).toBe('A rule stops you from willingly moving that way.');
    expect([...X.reach(g, o, mover(2, 6, { tethers: [{ sq: 4, sz: 1, hold: 'near' }] })).cost]).toEqual([-1, -1, 0, 2, 4]);
  });
  it('goes up and down by stairs, and by nothing else without a Climb or a Jump (1349)', () => {
    const { g } = board('.//2', '..12'); expect(X.verifyPath(g, nobody(g), mover(0), walk(1, 2)).cost).toBe(4); expect(X.stepCost(g, nobody(g), mover(2), 2, 3)).toMatchObject({ ok: true, z: 2 }); expect(X.stepCost(g, nobody(g), mover(5), 5, 6).why).toBe('That change of elevation needs a Climb or a Jump.');
  });
  it('ignores the first 1" of additional cost beside a Trailblazer (2920)', () => {
    const { g } = board('.nnn'); const o = nobody(g); const m = mover(0, 6, { waive: 2 }); expect(X.verifyPath(g, o, m, walk(1, 2))).toMatchObject({ cost: 6, waived: 2 }); expect([...X.reach(g, o, m).cost]).toEqual([0, 2, 6, 10]);
    const d = board('.dd'); expect(X.verifyPath(d.g, nobody(d.g), m, walk(1, 2)).cost).toBe(8);
  });
});

describe('what a step sets off', () => {
  it('Dangerous Terrain, Slippery Terrain, and Deep Water (907, 915, 927)', () => {
    const { g } = board('.!s=.'); const o = nobody(g); const s = X.verifyPath(g, o, mover(0), walk(1, 2, 3, 4)).steps;
    expect(s.map((x) => [x.danger, x.slip, x.deep])).toEqual([[[1], [], false], [[], [2], false], [[], [], true], [[], [], false]]);
    expect(X.stepCost(g, o, mover(0, 6, { noDanger: true }), 0, 1).danger).toEqual([]); expect(X.stepCost(g, o, mover(1, 6, { noSlip: true }), 1, 2).slip).toEqual([]);
  });
  it('avoids hazards among equally short routes, and only among those (7697, 7698)', () => {
    const { g, xy } = board('.....', '.!!!.', '.....'); const o = nobody(g); const r = X.reach(g, o, mover(xy(0, 1)));
    // Around the fire is 5": the way through is 4" and stays the shortest.
    expect(r.cost[xy(4, 1)]).toBe(8); expect(r.risk[xy(4, 1)]).toBe(12); const calm = X.reach(g, o, mover(xy(0, 1), 6, { careful: true })); expect([calm.cost[xy(4, 1)], calm.risk[xy(4, 1)]]).toEqual([10, 0]);
    const tie = board('.!.', '...'); const t = X.reach(tie.g, nobody(tie.g), mover(0)); expect(t.risk[5]).toBe(0); expect(X.pathTo(t, 5)).toEqual(walk(4, 5));
  });
  it('prefers fewer turns when everything else is equal', () => { const { g, xy } = open(); const p = X.pathTo(X.reach(g, nobody(g), mover(xy(2, 2), 9)), xy(8, 5))!; let turns = 0; let at = xy(2, 2); let last = 0; for (const [s] of p) { if (last && s - at !== last) turns++; last = s - at; at = s; } expect(turns).toBe(1); });
});

describe('Shift (1341 to 1349)', () => {
  it('counts a diagonal as 1", and Difficult Terrain as 2"', () => {
    const { g, xy } = board('...', '..d', 'dd.'); const o = nobody(g); const one = mover(xy(1, 1), 1, { mode: 'shift' });
    expect(X.stepCost(g, o, one, xy(1, 1), 0).cost).toBe(2); expect(X.verifyPath(g, o, one, walk(0)).ok).toBe(true); expect(X.verifyPath(g, o, one, walk(xy(2, 1)))).toMatchObject({ ok: false, why: 'There is not enough movement left.' });
    expect(X.reach(g, o, one).order.sort()).toEqual([0, 1, 2, 3, 4, 8]);
  });
  it('has no Climb and no Jump', () => { const { g } = board('.P', '.o.'.slice(0, 2)); const m = mover(0, 6, { mode: 'shift' }); expect(X.stepCost(g, nobody(g), m, 0, 1, 'c').why).toBe('Only a Move on foot can include a Climb or a Jump.'); expect(X.reach(g, nobody(g), m).cost[1]).toBe(-1); });
  it('Tumble: 2", and through enemies (2637)', () => { const { g } = board('...'); expect(X.verifyPath(g, with_(g, [1, 1, 1]), mover(0, 2, { mode: 'shift', through: true }), walk(1, 2)).ok).toBe(true); });
});

describe('Climb (1391 to 1399)', () => {
  it('costs 2" for each 1" climbed, with a STR Check, and the square climbed onto', () => {
    const { g } = board('.P', '..'); const o = nobody(g); const s = X.stepCost(g, o, mover(0), 0, 1, 'c'); expect(s).toMatchObject({ ok: true, cost: 10, check: 'STR', z: 2 });
    expect(X.stepCost(g, o, mover(1), 1, 0, 'c')).toMatchObject({ ok: true, cost: 10, z: 0 });
    expect(X.stepCost(g, o, mover(0, 4), 0, 1, 'c').why).toBe('That is farther than one Move allows.');
    // Three inches up need more than Speed 6".
    const b = board('.Q'); expect(X.reach(b.g, nobody(b.g), mover(0, 6)).cost[1]).toBe(-1); expect(X.reach(b.g, nobody(b.g), mover(0, 7)).cost[1]).toBe(14);
  });
  it('needs something to climb by (1399), and nobody on top', () => {
    const { g } = board('.2'); const o = nobody(g); expect(X.stepCost(g, o, mover(0), 0, 1, 'c').why).toBe('That surface has nothing to climb by.'); expect(X.stepCost(g, o, mover(0, 6, { climbAny: true }), 0, 1, 'c').ok).toBe(true);
    const b = board('.P'); expect(X.stepCost(b.g, with_(b.g, [1, 1, 0]), mover(0), 0, 1, 'c').why).toBe('The landing point is not legal.');
    const c = board('..'); expect(X.stepCost(c.g, nobody(c.g), mover(0, 6, { climbAny: true }), 0, 1, 'c').why).toBe('There is nothing to climb there.');
  });
  it('is not for the Prone (1317), or for those who cannot Climb (4341)', () => { const { g } = board('.P'); expect(X.stepCost(g, nobody(g), mover(0, 6, { prone: true }), 0, 1, 'c').why).toBe('A Prone combatant cannot Climb or Jump.'); expect(X.stepCost(g, nobody(g), mover(0, 6, { noClimb: true }), 0, 1, 'c').why).toBe('This combatant cannot Climb.'); });
  it('Acrobatic: 1" for each 1", still with a Check (2632). Climb X: no Check, and any surface (7730). A Monster never fails (529)', () => {
    const { g } = board('.P'); const o = nobody(g); expect(X.stepCost(g, o, mover(0, 6, { climbCheap: true }), 0, 1, 'c')).toMatchObject({ cost: 6, check: 'STR' }); expect(X.stepCost(g, o, mover(0, 6, { climbCheap: true, climbSure: true, climbAny: true }), 0, 1, 'c')).toMatchObject({ cost: 6, check: '' }); expect(X.stepCost(g, o, mover(0, 6, { noCheck: true }), 0, 1, 'c').check).toBe('');
  });
  it('crosses a Barricade as 1" of vertical movement (12221)', () => { const { g } = board('.b.', '###'); const o = nobody(g); expect(X.stepCost(g, o, mover(0), 0, 2, 'c')).toMatchObject({ ok: true, cost: 8, check: 'STR' }); expect(X.stepCost(g, o, mover(0), 0, 1, 'c').ok).toBe(false); 
    // A Jump over it costs the same. The route takes the Climb for someone whose STR is better.
    const how = (strong: boolean): unknown => { const r = X.reach(g, o, mover(0, 6, { strong })); return [r.cost[2], X.pathTo(r, 2)]; }; expect([how(false), how(true)]).toEqual([[8, [[2, 'j']]], [8, [[2, 'c']]]]);
  });
  it('takes a Large combatant onto a platform, across its edge', () => { const { g } = board('..PP', '..PP'); const m = mover(0, 6, { sz: 2 }); expect(X.stepCost(g, nobody(g), m, 0, 1, 'c').ok).toBe(false); expect(X.stepCost(g, nobody(g), m, 0, 2, 'c')).toMatchObject({ ok: true, cost: 12, z: 2 }); });
  it('leaves a pit by a climbable side', () => { const { g } = board('v.', '##'); expect(X.reach(g, nobody(g), mover(0)).cost[1]).toBe(10); const b = board('o.', '##'); expect(X.reach(b.g, nobody(b.g), mover(0, 20)).cost[1]).toBe(-1); });
});

describe('Jump (1401 to 1411)', () => {
  it('costs 2" for each orthogonal square and 3" for each diagonal one, with a DEX Check (1411)', () => {
    const { g, xy } = board('.oo...', '.oo...', '..oo..', '......'); const o = nobody(g); expect(X.stepCost(g, o, mover(0), 0, 3, 'j')).toMatchObject({ ok: true, cost: 12, check: 'DEX' }); expect(X.stepCost(g, o, mover(0, 5), 0, 3, 'j').why).toBe('That is farther than one Move allows.');
    expect(X.stepCost(g, o, mover(xy(1, 2)), xy(1, 2), xy(3, 0), 'j')).toMatchObject({ ok: true, cost: 12 }); expect(X.stepCost(g, o, mover(0), 0, xy(4, 1), 'j').why).toBe('That is not one straight step.');
    expect(X.stepCost(g, o, mover(0), 0, 1, 'j').why).toBe('The landing point is not legal.');
  });
  it('does not enter what it crosses, and pays for its landing point like any other (1409)', () => {
    const { g } = board('.!!.!'); const o = nobody(g); const s = X.stepCost(g, o, mover(0), 0, 3, 'j'); expect([s.ok, s.danger, s.entered]).toEqual([true, [], [3]]); expect(X.stepCost(g, o, mover(3), 3, 4, 'j').danger).toEqual([4]);
    // The dearer of Jump and Difficult Terrain counts, once (1387).
    const b = board('.od'); expect(X.stepCost(b.g, nobody(b.g), mover(0), 0, 2, 'j').cost).toBe(8);
  });
  it('gains at most 1" (1407), and clears low obstacles but not walls or enemies', () => {
    const j = (rows: string[], to: number, o?: Occ, x: Partial<Mover> = {}): string => { const { g } = board(...rows); const s = X.stepCost(g, o ?? nobody(g), mover(0, 8, x), 0, to, 'j'); return s.ok ? `ok ${s.z}` : s.why; };
    expect([j(['.o1'], 2), j(['.o2'], 2), j(['.o2'], 2, undefined, { jumpRise: 6 }), j(['.i.'], 2), j(['2o.'], 2)]).toEqual(['ok 1', 'A Jump cannot gain that much elevation.', 'ok 2', 'ok 0', 'ok 0']);
    expect([j(['.#.'], 2), j(['.R.'], 2)]).toEqual(['Blocking Terrain is in the way.', 'Impassable Terrain is in the way.']); const { g } = board('...'); expect(j(['...'], 2, with_(g, [1, 1, 1]))).toBe('An enemy is in the way.'); expect(j(['...'], 2, with_(g, [1, 1, 0]))).toBe('ok 0');
    const m = nobody(g); m.marks.push(1); expect(j(['...'], 2, m)).toBe('ok 0');
  });
  it('a failed Jump ends at the last legal point before the gap, and may fall (1407)', () => {
    const { g } = board('...o.'); const o = nobody(g); expect(X.jumpFail(g, o, mover(0), 0, 4)).toEqual({ sq: 2, fall: 0 }); expect(X.jumpFail(g, o, mover(2), 2, 4)).toEqual({ sq: 2, fall: 0 }); expect(X.jumpFail(g, with_(g, [2, 1, 0]), mover(0), 0, 4)).toEqual({ sq: 1, fall: 0 });
    const b = board('3..o.'); expect(X.jumpFail(b.g, nobody(b.g), mover(0), 0, 4)).toEqual({ sq: 2, fall: 3 }); const h = board('..!.'); expect(X.jumpFail(h.g, nobody(h.g), mover(0), 0, 3)).toEqual({ sq: 1, fall: 0 });
  });
  it('Standing Leap: up to X" at 1" for each 1", without a Check (7763). Springing and the Boots only waive the Check (4202, 4865)', () => {
    const { g } = board('.oo...', '######'); const o = nobody(g); expect(X.stepCost(g, o, mover(0, 6, { leap: 12 }), 0, 3, 'j')).toMatchObject({ cost: 6, check: '' }); expect(X.stepCost(g, o, mover(0, 6, { jumpFree: 12 }), 0, 3, 'j')).toMatchObject({ cost: 12, check: '' }); expect(X.stepCost(g, o, mover(0, 9, { leap: 4 }), 0, 3, 'j')).toMatchObject({ cost: 12, check: 'DEX' });
    const r = X.reach(g, o, mover(0, 6)); expect([r.cost[3], r.risk[3], X.pathTo(r, 3)]).toEqual([12, 2, [[3, 'j']]]);
  });
  it('needs a legal takeoff point', () => { const { g } = board('...o.'); const o = with_(g, [2, 1, 0]); expect(X.stepCost(g, o, mover(0), 2, 4, 'j').why).toBe('You need a legal place to stand before you Climb or Jump.'); expect(X.reach(g, o, mover(0, 8)).cost[4]).toBe(14); });
});

describe('Fly (1325)', () => {
  const fly = (sq: Sq, speed: number, over: Partial<Mover> = {}): Mover => mover(sq, speed, { mode: 'fly', ...over });
  it('ignores ground terrain, Impassable Terrain, and combatants, but not walls, and lands on a legal square', () => {
    const { g } = board('.dio!.', '######'); const o = with_(g, [1, 1, 1]); const r = X.reach(g, o, fly(0, 6)); expect([...r.cost].slice(0, 6)).toEqual([0, -1, -1, -1, 8, 10]); const v = X.verifyPath(g, o, fly(0, 6), X.pathTo(r, 4)!); expect([v.ok, v.landing, v.steps.every((s) => s.danger.length === 0)]).toEqual([true, [4], true]);
    const b = board('.#.'); expect(X.reach(b.g, nobody(b.g), fly(0, 6)).cost[2]).toBe(-1);
  });
  it('pays 1" for each 1" up and down', () => {
    const { g } = board('.R..', '####'); const o = nobody(g); const r = X.reach(g, o, fly(0, 10)); expect([...r.cost].slice(0, 4)).toEqual([0, 8, 16, 18]); expect(X.verifyPath(g, o, fly(0, 10), X.pathTo(r, 2)!)).toMatchObject({ ok: true, cost: 16, z: 0 });
    expect(X.reach(g, o, fly(0, 10, { z: 3 })).cost[1]).toBe(2); expect(X.reach(g, o, fly(0, 10, { hover: true })).cost[2]).toBe(10); expect(X.reach(g, o, fly(0, 10, { windy: true })).cost[1]).toBe(16);
  });
  it('goes around a tower when that is shorter than over it', () => { const { g, xy } = board('.....', '..R..', '.....'); const r = X.reach(g, nobody(g), fly(xy(0, 1), 12)); expect(r.cost[xy(4, 1)]).toBe(10); });
  it('does not Climb or Jump, and walkers do not fly', () => { const { g } = board('.P'); expect(X.stepCost(g, nobody(g), fly(0, 6), 0, 1, 'c').ok).toBe(false); expect(X.stepCost(g, nobody(g), mover(0), 0, 1, 'f').why).toBe('Only a flying Move goes through the air.'); });
});

describe('water, earth, and solid things', () => {
  it('water is Difficult without a Swim speed or Amphibious (921, 929, 7723, 7767)', () => { const { g } = board('.~=.'); const o = nobody(g); expect([...X.reach(g, o, mover(0)).cost]).toEqual([0, 4, 8, 10]); expect([...X.reach(g, o, mover(0, 6, { water: true })).cost]).toEqual([0, 2, 4, 6]); expect([...X.reach(g, o, mover(1, 6, { water: true, mode: 'swim' })).cost]).toEqual([-1, 0, 2, -1]); });
  it('Burrow passes earth and what stands on it, not worked floors, stone, or water (7728), and Earth Glide natural stone (7733)', () => {
    const { g } = board('..f.', '####'); const m = (glide = false): Mover => mover(0, 6, { mode: 'burrow', glide }); expect([...X.reach(g, with_(g, [1, 1, 1]), m()).cost].slice(0, 4)).toEqual([0, -1, -1, -1]);
    const b = board('....'); expect([...X.reach(b.g, with_(b.g, [1, 1, 1]), m()).cost]).toEqual([0, -1, 4, 6]); const c = board('.#.', '~~~'); c.g.tags[1] = TAG.natural; c.g.fields.clear(); expect([...X.reach(c.g, nobody(c.g), m(true)).cost]).toEqual([0, -1, 4, -1, -1, -1]); expect(X.reach(c.g, nobody(c.g), m()).cost[2]).toBe(-1);
  });
  it('Ethereal passes solids 1" thick, and Incorporeal any (7735, 7745), and neither stops inside', () => {
    const b = board('.#.##.', '.#.##.', '.#.##.');
    expect([...X.reach(b.g, nobody(b.g), mover(6, 9, { phase: 'thin' })).cost].slice(6, 12)).toEqual([0, -1, 4, -1, -1, -1]); expect([...X.reach(b.g, with_(b.g, [8, 1, 1]), mover(6, 9, { phase: 'all' })).cost].slice(6, 12)).toEqual([0, -1, -1, -1, -1, 10]);
  });
});

describe('straight lines, and what they set off', () => {
  it('measures the longest unbroken straight run in grid distance, not in cost (2802, 7729, 9163)', () => {
    const { g, xy } = open(); const w = g.w; const p = walk(xy(3, 2), xy(4, 2), xy(5, 3), xy(6, 4), xy(7, 5), xy(7, 6)); const r = X.straightRun(w, xy(2, 2), p)!; expect([r.len, r.dir, r.first, r.last, r.from, r.to]).toEqual([9, 3, 2, 4, xy(4, 2), xy(7, 5)]);
    expect(X.straightRun(w, xy(2, 2), p, { ending: true })!.len).toBe(2); expect(X.straightRun(w, xy(2, 2), [])).toBeNull();
    // Only squares that come closer to the target count.
    expect(X.straightRun(w, xy(2, 2), walk(xy(3, 2), xy(4, 2), xy(5, 2)), { toward: { sq: xy(4, 1), sz: 1 } })!.len).toBe(4); expect(X.straightRun(w, xy(2, 2), [[xy(5, 2), 'j']])!.len).toBe(6);
  });
  it('lists the straight runs toward a target, each up to the last legal position (2809, 8098, 12061)', () => {
    const { g, xy } = open(); const foe = xy(8, 5); const o = with_(g, [foe, 1, 1], [xy(5, 5), 1, 1]); const m = mover(xy(2, 5), 8); expect(X.straightRuns(g, o, m, 16, { sq: foe, sz: 1 }).find((c) => c.dir === 2)!.end).toBe(xy(4, 5));
    const boar = { ...m, through: true }; const run = X.straightRuns(g, o, boar, 16, { sq: foe, sz: 1 }).find((c) => c.dir === 2)!; expect([run.end, run.cost]).toEqual([xy(7, 5), 10]); expect(X.verifyPath(g, o, boar, run.path).steps.flatMap((s) => s.over)).toEqual([2]);
    expect(X.straightRuns(g, nobody(g), mover(xy(10, 10), 3))).toHaveLength(8);
  });
  it('finds the step that leaves an enemy\'s melee distance, with Reach and height (1707)', () => {
    const { g, xy } = open(); const m = mover(xy(5, 5)); const o = with_(g, [xy(6, 5), 1, 1]); const p = X.verifyPath(g, o, m, walk(xy(5, 4), xy(4, 4), xy(3, 4), xy(2, 4))); const foe = (reach: number, z = 0): X.Threat[] => [{ u: 1, sq: xy(6, 5), sz: 1, z, reach }];
    // Circling an enemy does not leave its melee distance.
    expect(X.provokes(g, m, p, foe(1))).toEqual([{ step: 1, from: xy(5, 4), by: [1] }]); expect(X.provokes(g, m, p, foe(2))).toEqual([{ step: 2, from: xy(4, 4), by: [1] }]); expect(X.provokes(g, m, p, foe(1, 2))).toEqual([]);
  });
  it('clips a long route to what one Move allows, ending where the mover may stop', () => {
    const { g, xy } = open(); const o = with_(g, [xy(6, 2), 1, 0]); const m = mover(xy(2, 2), 4); const long = X.pathTo(X.reach(g, o, m, 200), xy(12, 2))!; expect(long).toHaveLength(10); const p = X.clipPath(g, o, m, long); expect(p.length).toBeGreaterThanOrEqual(3); expect(X.verifyPath(g, o, m, p).ok).toBe(true);
    const straight = walk(...Array.from({ length: 10 }, (_, i) => xy(3 + i, 2))); expect(X.clipPath(g, o, m, straight)).toEqual(straight.slice(0, 3));
  });
  it('counts every square of a Large mover', () => { const { g, xy } = open(); const p = X.stepCost(g, nobody(g), mover(0, 6, { sz: 3 }), xy(4, 4), xy(5, 5)); expect(p.entered).toHaveLength(5); expect(p.left).toHaveLength(5); expect(cellsOf(g.w, xy(5, 5), 3)).toHaveLength(9); });
});
