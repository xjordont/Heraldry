// Engine corrections for RC531 (lane fix1): the Subterranean Spring of Vigour's Geode (SPR-01, 11564).
import { beforeAll, describe, expect, it } from 'vitest';
import { load, scene, type Scene } from '../scenario/kit.ts';
import { ready } from '../kit.ts';
import { die } from '../../src/engine/hp.ts';

const BATCHES = ['sec-undermarches', 'monsters-basic'];
beforeAll(async () => { await load(...BATCHES); await ready(...BATCHES); });

const SPRING = 'sec.undermarches.subterranean-spring-of-vigour', UM3 = 'scn.undermarches-3';
const spring = (t: Scene) => t.s.objs.find((o) => o.key === 'spring' && !o.gone) ?? null;
const paid = (t: Scene, side: 0 | 1): number => ((t.s.parties[side]?.coins ?? []) as { n: number; ent?: string }[]).filter((c) => c.ent === SPRING).reduce((n, c) => n + c.n, 0);
const setup = (): Scene => scene(UM3, { mode: 'pvpve', size: 2, sec: SPRING, lvl: 1 }).clear(true);
const drink = (t: Scene, w: string): Scene => { t.put(w, 'spring').start(w).dice([6, 1]).act(t.way('spring', 'drink')); t.end(); return t; };
const fall = (t: Scene, w: string): Scene => t.run((g) => die(g, g.s.units[t.id(w)], 'test'));

describe('SPR-01: the Geode of the Spring (11564)', () => {
  it('sec.undermarches.subterranean-spring-of-vigour (11564): when a Hero leaving the battlefield ends the drinks, the party that took the latest drink finds the Geode, not the party of whoever left', () => {
    const t = setup();
    drink(t, 'A1'); drink(t, 'B1');
    // 2 drinks, 3 Heroes left: more can be taken, and nobody has found it yet.
    fall(t, 'B2');
    expect([paid(t, 0), paid(t, 1), spring(t) !== null]).toEqual([0, 0, true]);
    // 2 drinks, 2 Heroes left: no more can be taken. B1's was the latest: B's party gains 2 x (2 + 4 x 1) = 12.
    fall(t, 'A2');
    expect([paid(t, 0), paid(t, 1), spring(t)]).toEqual([0, 12, null]);
  });
  it('sec.undermarches.subterranean-spring-of-vigour (11564): the latest drinker\'s party finds it though the drinker has left, and with no drink taken nobody does', () => {
    const t = setup();
    drink(t, 'A1');
    fall(t, 'A1');
    expect([paid(t, 0), spring(t) !== null]).toEqual([0, true]);
    fall(t, 'B1');
    // 1 drink, 2 Heroes left (A2, B2): one more can be taken.
    expect([paid(t, 0), paid(t, 1), spring(t) !== null]).toEqual([0, 0, true]);
    fall(t, 'B2');
    expect([paid(t, 0), paid(t, 1), spring(t)]).toEqual([12, 0, null]);
    const u = setup();
    fall(u, 'A2'); fall(u, 'B2');
    expect([paid(u, 0), paid(u, 1), spring(u) !== null]).toEqual([0, 0, true]);
  });
});
