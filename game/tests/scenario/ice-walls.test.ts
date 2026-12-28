// The Shifting Mirror Maze (11613): nothing but a Check, or a touch, tells which wall is solid, and what they tell is told in the log as well.
import { beforeAll, describe, expect, it } from 'vitest';
import { terrKeyOf } from '../../src/engine/geom.ts';
import { G2 } from '../../src/engine/space.ts';
import type { Ask, Ev, Sq, State } from '../../src/engine/types.ts';
import { filterEvents } from '../../src/engine/view.ts';
import { learned } from '../../src/ui/local.ts';
import { heading, Log } from '../../src/ui/log.ts';
import { nameOf, setDb } from '../../src/ui/book.ts';
import { ready } from '../kit.ts';
import { load, scene, type Scene } from './kit.ts';

const MAZE = 'sec.pale-city.shifting-mirror-maze-illusory-ice-walls', S = 'scn.pale-city-2';
beforeAll(async () => { await load('scn-pale-city-2', 'weather-2', 'sec-pale-city'); setDb(await ready()); });
const lay = (seed = 4): Scene => { const t = scene(S, { size: 2, sec: MAZE, seed }).clear(true); t.stop = true; return t; };
const walls = (s: State): Sq[][] => [0, 1, 2].map((k) => (s.scen.sites as Record<string, Sq[]>)[`w${k}`]);
const solid = (s: State): number => walls(s).findIndex((l) => l.join() === s.patches.find((p) => p.name === 'Solid Ice Wall')!.cells.join());
/** The same battle, but for the wall that is solid. */
const twin = (t: Scene, k: number): Scene => t.set((s) => { s.patches.find((p) => p.name === 'Solid Ice Wall')!.cells = [...walls(s)[k]]; s.terrKey = terrKeyOf(s); });
/** The square before the middle of a wall, the one in it, and the direction (1 to 8) that leads in. */
const gate = (s: State, k: number): { at: Sq; q: Sq; dir: number } => {
  const l = walls(s)[k], w = s.map.w, flat = l[1] - l[0] === 1, g = G2(s);
  for (const q of [l[1], l[2]]) for (const [d, dir] of flat ? [[-w, 5], [w, 1]] : [[-1, 3], [1, 7]]) if (!g.type[q + d] && !g.type[q + 2 * d] && !s.units.some((u) => u.at === 'in' && u.sq === q + d)) return { at: q + d, q, dir };
  throw new Error(`Nobody can stand before wall ${k + 1}`);
};
const told = (t: Scene, evs: Ev[]): string => { const l = new Log({ name: (e) => nameOf(e) }); for (const e of filterEvents(evs, 0)) l.add(e, t.s); return JSON.stringify(l.lines); };

describe('11613: which ice wall is solid', () => {
  it('a teleport offers the same squares whichever wall is solid, and none in any of them', () => {
    for (const near of [0, 1, 2]) {
      const offers = [0, 1, 2].map((k) => {
        const t = twin(lay(), k), { at } = gate(t.s, near);
        t.put('A1', at).ops('A1', [{ op: 'teleport', who: 'self', d: 4 } as never]);
        expect(t.ask!.title).toMatch(/teleport/);
        return t.ask!.options.map((o) => o.sq);
      });
      expect(offers[1]).toEqual(offers[0]); expect(offers[2]).toEqual(offers[0]);
      expect(offers[0].length).toBeGreaterThan(5);
      const l = walls(lay().s).flat();
      expect(offers[0].filter((q) => l.includes(q!))).toEqual([]);
    }
  });
  it('a Push offers the same ways whichever wall is solid. The solid one stops it with a Collision and is known from then on, and an Illusory one lets it through', () => {
    const push = (k: number): Scene => { const t = twin(lay(), k), { at, dir } = gate(t.s, 0); t.put('A1', at); t.ev = []; return t.run((g) => g.push('forced', { u: t.id('A1'), k: 'push', d: 2, by: t.id('A2'), sid: -1, dir: dir - 1 })) as Scene; };
    const a = push(0), b = push(1), pick = (t: Scene): string => t.ask!.options.find((o) => o.sq !== undefined)!.id;
    expect(a.ask!.options).toEqual(b.ask!.options);
    expect(a.ask!.options.length).toBeGreaterThan(1);
    const { at } = gate(lay().s, 0);
    for (const t of [a, b]) { t.ev = []; t.answer(pick(t)); }
    expect([a.u('A1').sq, a.evs('collision').length, (a.s.patches.find((p) => p.name === 'Solid Ice Wall')!.hid ?? 0) & 3]).toEqual([at, 1, 0]);
    expect([b.u('A1').sq === at, b.evs('collision').length]).toEqual([false, 0]);
    for (const t of [a, b]) expect(learned(t.ev)).toBe(true);
  });
  it('a growing Hero is asked for the same squares whichever wall is solid', () => {
    const offers = [0, 1, 2].map((k) => { const t = twin(lay(), k), { at } = gate(t.s, 0); t.put('A1', at).ops('A1', [{ op: 'grant', to: 'self', rule: { name: 'Test Growth', mods: [{ q: 'size', v: 1 }] }, until: 'roundEnd' } as never]); expect(t.ask!.title).toMatch(/becomes/); return t.ask!.options.map((o) => o.sq); });
    expect(offers[1]).toEqual(offers[0]); expect(offers[2]).toEqual(offers[0]);
  });
  it('whoever walks into a wall has learned what it is, so that the step cannot be taken back', () => {
    for (const k of [0, 1]) {
      const t = twin(lay(), k), { at, q } = gate(t.s, 0), w = t.s.map.w;
      t.put('A1', at).start('A1'); t.ev = []; t.move(q % w, (q / w) | 0);
      expect([t.u('A1').sq === at, learned(filterEvents(t.ev, 0))]).toEqual([k === 0, true]);
      if (k) expect(told(t, t.ev)).toContain('Ice Wall 1 is Illusory: ');
    }
  });
  it('the log tells what a Check has shown, and that the walls have shifted', () => {
    for (const k of [0, 1]) {
      const t = twin(lay(), k); t.stop = false;
      t.put('A1', gate(t.s, 0).at).start('A1'); t.ev = [];
      t.dice([20, 19]).act(t.way('wall0', 'reveal'));
      expect(told(t, t.ev)).toContain(`Ice Wall 1 is ${k ? 'Illusory' : 'solid'}.`);
      t.end(); t.ev = []; t.free().round().round();
      expect(told(t, t.ev)).toContain('The ice walls shift.');
    }
    expect(solid(lay().s)).toBeGreaterThanOrEqual(0);
  });
  it('the title of a question names a group in the plural, and spoils no other word', () => {
    const say = (title: string): string => heading({ title, ctx: { k: 'group' } } as unknown as Ask, lay().s);
    expect(say('Place 3 Tundra Wolf up to 4" from here.')).toBe('Place 3 Tundra Wolves up to 4" from here.');
    expect(say('Place 2 Vrymk up to 4" from here.')).toBe('Place 2 Vrymk up to 4" from here.');
  });
});
