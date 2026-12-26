// 13012, 4289, R-342: the Crumbling Ledge beneath a Hero who has drunk the Potion of Levitation (close-audit-1).
import { beforeAll, describe, expect, it } from 'vitest';
import { inPit } from '../../src/engine/geom.ts';
import { G2 } from '../../src/engine/space.ts';
import { load, scene, type Scene } from './kit.ts';

const C = 'scn.undermarches-2', ST = 'mon.chasm-stalker';
beforeAll(async () => { await load('scn-undermarches-1'); });

type XY = [number, number];
const has = (t: Scene, who: string, c: string): boolean => t.u(who).cond.some((x) => x.c === c);
const xy = (t: Scene, q: number): XY => [q % t.s.map.w, (q / t.s.map.w) | 0];
const at = (t: Scene, x: number, y: number): number => y * t.s.map.w + x;
const stand = (t: Scene, who: string | number, x: number, y: number): Scene => t.set((s) => { const u = s.units[t.id(who)]; u.sq = at(t, x, y); u.at = 'in'; u.z = 0; });
const fresh = (t: Scene, who: string): Scene => t.set((s) => { const u = s.units[t.id(who)]; u.ap = u.apMax; u.acted = false; });
const ledges = (t: Scene, weak?: boolean) => t.s.map.features.filter((f) => f.sem?.includes('ledge') && (weak === undefined || f.sem.includes('crumbling-ledge') === weak));
const pit = (t: Scene, q: number): boolean => inPit(G2(t.s), q, 1);
const onEdge = (t: Scene, weak?: boolean): XY => { for (const f of ledges(t, weak)) for (const q of f.cells) if (pit(t, q - 1) || pit(t, q + 1)) return xy(t, q); throw new Error('no ledge'); };
const only = (t: Scene, ...keep: string[]): Scene => t.set((s) => { for (const u of s.units) if (u.key === ST) u.at = keep.includes(String(u.x?.key)) ? 'in' : 'gone'; });
const bare = (o: Parameters<typeof scene>[1] = {}): Scene => only(scene(C, o)).clear();
const shove = (t: Scene, who: string, by = ''): Scene => t.ops(by, [{ op: 'push', to: '$x', d: 1, dir: pit(t, t.u(who).sq + 1) ? '3' : '7' }], { x: t.id(who) });
const grant = (t: Scene, who: string, name: string, mod: Record<string, unknown>): Scene => t.ops('', [{ op: 'grant', to: '$x', until: 'adventure', rule: { name, mods: [mod as never] } }], { x: t.id(who) });
/** A1 on a Crumbling Ledge, with the potion drunk, and the DEX Check at the end of the activation failed. A2 stands far away. */
const failed = (before: (t: Scene) => void = () => {}): Scene => {
  const t = bare({ size: 2, rec: { A1: { items: [{ e: 'pot.t5.potion-of-levitation', n: 1 }] as never } } });
  stand(t, 'A1', ...onEdge(t, true)); stand(t, 'A2', 2, 2); before(t); fresh(t, 'A1').start('A1').act('item:0');
  t.dice([20, 1], [20, 1]); t.end(); t.dice(); return t.free() as Scene;
};
const here = (t: Scene): boolean => t.u('A1').at === 'in';

describe('close-fix-1 scn.undermarches-2.chasm-fall (13012, 4289): on a failed Check, whoever has drunk the Potion of Levitation', () => {
  it('stays until the end of the round, is lost then with a Wound, and the potion helps nobody to catch themselves', () => {
    const t = failed(), hp = t.u('A1').hp; expect([here(t), t.u('A1').hp > 0, hp]).toEqual([true, true, hp]);
    expect(t.u('A1').ap).toBeGreaterThan(0);
    t.say('yes'); t.round();
    expect([t.u('A1').at, t.u('A1').wounds]).toEqual(['gone', 1]);
  });
  it('catches themselves then with a Climb Speed of their own, for 1 AP (13054)', () => {
    const t = failed((x) => grant(x, 'A1', 'Claws', { q: 'climb', v: 5 }));
    t.say('yes'); t.round();
    expect([here(t), has(t, 'A1', 'prone')]).toEqual([true, true]);
    expect(ledges(t).some((f) => f.cells.includes(t.u('A1').sq))).toBe(true);
  });
  it('falls from where they are if something has carried them over the Chasm, and not at all if it has carried them to safe ground', () => {
    const t = failed(); shove(t, 'A1'); expect([here(t), pit(t, t.u('A1').sq)]).toEqual([true, true]);
    t.round(); expect(here(t)).toBe(false);
    const y = failed(); stand(y, 'A1', 4, 4); expect(xy(y, y.u('A1').sq)).toEqual([4, 4]);
    y.round(); expect([here(y), y.u('A1').wounds]).toEqual([true, 0]);
  });
});
