// The finishing audit of the ninth look's corrections: the Pressure Clocks, exhaustion in the heat, and the Colossus that wakes. Worked out from the lines that the tests name.
import { beforeAll, describe, expect, it } from 'vitest';
import type { Ev, State } from '../../src/engine/types.ts';
import { hasCond } from '../../src/engine/query.ts';
import { SCN } from '../../src/scenarios/registry.ts';
import { nameOf, setDb } from '../../src/ui/book.ts';
import { Log } from '../../src/ui/log.ts';
import { ready, table, type Table } from '../kit.ts';
import { load, scene, type Scene } from './kit.ts';

beforeAll(async () => { setDb(await ready()); await load(); });
const told = (t: { ev: Ev[]; s: State }, from = 0): string[] => { const l = new Log({ name: (e) => nameOf(e) }); for (const e of t.ev.slice(from)) l.add(e, t.s); return l.lines.map((x) => x.text); };

describe('Pressure Clocks', () => {
  it('clock.ritual (14795): it goes on from what a calming left, and the step to 6 is told and lost, with 5 still safe', () => {
    const t = scene('scn.ashlands-6', { size: 4 }).clear(true) as Scene;
    t.set((s) => { s.scen.ritual = 5; }).put('A1', 'pressure-ritual').start('A1').say('INT').dice([20, 20]).act(t.way('pressure-ritual')); t.free().end();
    expect(t.s.scen.ritual).toBe(4);
    t.round(); expect([t.s.scen.ritual, !!t.s.over]).toEqual([5, false]);
    const n = t.ev.length; t.round();
    expect([told(t, n).filter((x) => x.includes('advances')), t.s.over?.winner]).toEqual([['The Pressure Ritual advances to 6 of 6.'], -1]);
  });
  it('clock.ritual (14795): a failed Check calms nothing, and says no count', () => {
    const t = scene('scn.ashlands-6', { size: 4 }).clear(true) as Scene; t.set((s) => { s.scen.ritual = 3; }).put('A1', 'pressure-ritual').start('A1').say('INT');
    const n = t.ev.length, ap = t.u('A1').ap; t.dice([20, 1]).act(t.way('pressure-ritual'));
    expect([t.s.scen.ritual, ap - t.u('A1').ap, told(t, n).join(' ').includes('of 6')]).toEqual([3, 2, false]);
  });
  it('clock.pursuit (14796): silent and at 0 before the end of Round 4', () => {
    const t = scene('scn.ashlands-1', { size: 2 }).clear(true) as Scene; t.set((s) => { s.round = 3; s.scen.pursuit = 0; s.scen.clock = 'clock.pursuit'; });
    const n = t.ev.length; t.ops('', [{ op: 'custom', fn: 'clockPursuit' }]); expect([t.s.scen.pursuit, told(t, n)]).toEqual([0, []]);
    t.set((s) => { s.round = 4; }); t.ops('', [{ op: 'custom', fn: 'clockPursuit' }]); expect(t.s.scen.pursuit).toBe(1);
  });
  it('clock.swarm (14794): no Group gains the bonus twice, and with all of them served nothing more is said', () => {
    const t = scene('scn.sun-drowned-5', { size: 2 }) as Scene; t.set((s) => { s.round = 4; for (const g of s.groups) g.awake = true; });
    let n = 0; for (let i = 0; i < 12; i++) { n = t.ev.length; t.ops('', [{ op: 'custom', fn: 'clockSwarm' }]); }
    const l = t.s.scen.swarmed as number[];
    expect([l.length > 0, new Set(l).size === l.length, told(t, n)]).toEqual([true, true, []]);
    // The inert Colossus is no Group (R-340).
    expect(l).not.toContain(t.u('colossus').group);
  });
});

describe('Unbearable Sun and Heat (11990)', () => {
  const HEAT = 'wea.sun-drowned.unbearable-sun-and-heat';
  const sun = (a: object): Table => {
    const t = table({ rows: ['A..............B'], who: { A: { plain: [0, 0, 0, 0], ...a }, B: { plain: [0, 0, 0, 0], side: 1 } } as never } as never);
    return t.set((s) => { for (const r of SCN.weathers.get(HEAT)!.rules ?? []) s.global.push({ r, id: 900 + s.global.length, own: -1, wx: 1 }); }).run((g) => g.fire('battleStart', { u: -1 })).say('yes', 'yes');
  };
  it('wea.sun-drowned.unbearable-sun-and-heat (11990, 2434): the Nomad is spared in one round and again in the next', () => {
    const t = sun({ rules: ['bg.nomad'] }).round(), tire = (): Table => t.start('A').move(t.u('A').sq + 3, 0).move(t.u('A').sq + 3, 0).end();
    tire(); expect(t.u('A').hp).toBe(20);
    t.round(); tire(); expect(t.u('A').hp).toBe(20);
  });
  it('wea.sun-drowned.unbearable-sun-and-heat (11990): the last HP goes too, and the log says to what', () => {
    const t = sun({ hp: 1 }).round(), n = t.ev.length; t.start('A').move(3, 0).move(6, 0).end();
    expect(t.u('A').hp).toBe(0);
    expect(told(t, n).join(' ')).toContain('loses 1 HP to **Unbearable Sun and Heat** and falls from 1 HP to 0 HP.');
  });
});

describe('the Colossus wakes (14126, 1419)', () => {
  it('mon.cursed-colossus.awaken-protocol (14126): from 1" up a Hero falls without a loss, from 3" up they lose 2 HP, both become Prone, and one beside it stays as they are', () => {
    const t = scene('scn.sun-drowned-5', { size: 3 }).clear() as Scene, G = (id: string): number[] => t.s.map.features.find((f) => f.id === id)!.cells;
    const legs = G('coll'), top = G('colc'), low = legs.find((q) => t.s.map.elev[q] === 1)!;
    t.set((s) => { for (const [k, q] of [['A1', low], ['A2', top[0]]] as const) { const u = s.units[t.id(k)]; u.sq = q; u.z = s.map.elev[q]; } });
    const hp = ['A1', 'A2', 'A3'].map((k) => t.u(k).hp), high = t.u('A2').z, n = t.ev.length;
    t.hurt(t.obj('statue').body!.find((i) => legs.includes(t.s.units[i].sq)) as never, 'A3', 15);
    expect(['A1', 'A2', 'A3'].map((k, i) => hp[i] - t.u(k).hp)).toEqual([0, high - 1, 0]);
    expect(['A1', 'A2', 'A3'].map((k) => hasCond(t.u(k), 'prone'))).toEqual([true, true, false]);
    expect(t.ev.slice(n).filter((e) => e.t === 'fall')).toHaveLength(2);
  });
});
