// What consistency-b4 corrected beyond the tests of the audit c3: Dangerous Terrain made during play (905, 836), and the hazards that a Monster goes round (7698).
import { beforeAll, describe, expect, it } from 'vitest';
import { load, scene, type Scene } from './kit.ts';
import { placeAt } from '../../src/engine/place.ts';
import { grid } from '../../src/engine/geom.ts';
import { moverOf } from '../../src/engine/move.ts';
import { CORE_PROGS } from '../../src/engine/corefx.ts';

beforeAll(async () => { await load(); });
const bare = { A1: { items: [], talents: [] }, A2: { items: [], talents: [] } };
/** Level ground, with some squares higher, and a 3" x 3" patch at `q`, its top left square. */
const field = (op: object, high: (q: number, w: number) => Record<number, number> = () => ({})): [Scene, number, number] => {
  const t = scene('scn.mire-1', { size: 2, lvl: 1, sec: 'none', rec: bare }).clear(true), w = t.s.map.w, m = 18 * w + 18;
  const flat = (up: Record<number, number>): void => { t.set((s) => { s.map = { ...s.map, type: s.map.type.map(() => 0), tags: s.map.tags.map(() => 0), elev: s.map.elev.map((_, i) => up[i] ?? 0) }; s.patches = []; s.terrKey = `b4:${JSON.stringify(up)}`; }); };
  flat({}); t.set((s) => { s.global = s.global.filter((x) => !/scn/.test(x.r)); for (const u of s.units) if (u.kind === 'hero') { u.hp = u.hpMax = 60; u.sq = 0; } });
  t.ops('', [{ ...op, at: '$q', name: 'b4' } as never], { q: placeAt(m) });
  const q = Math.min(...t.s.zones.find((z) => z.name === 'b4')!.cells); flat(high(q, w)); return [t, q, w];
};
const sit = (t: Scene, q: number, up = 0): Scene => t.set((s) => { Object.assign(s.units[t.id('A1')], { sq: q, at: 'in', z: grid(s).elev[q] + up }); });
const walk = (t: Scene, path: [number, string][]): Scene => t.run((g) => { g.push('move', { u: t.id('A1'), mode: 'walk', path, max: 48, move: 1 } as never); });
const shove = (t: Scene, d: number, dir = 3): Scene => t.ops('', [{ op: 'slide', to: '$x', d, dir } as never], { x: t.id('A1') });
const hurt = (t: Scene): number => t.evs('damage').filter((e) => (e as unknown as { u: number }).u === t.id('A1')).length;
const wings = (t: Scene): Scene => t.set((s) => { s.units[t.id('A1')].ap = 4; }).ops('A1', [{ op: 'grant', to: 'self', until: 'adventure', rule: { name: 'Wings', mods: [{ q: 'fly', v: 12 }, { q: 'custom', if: "e('k') == 'hover'" }] } } as never]);
const LIST: [string, number, object][] = [
  ['clock.collapse', 14793, { op: 'zone', shape: { rect: [3, 3] }, until: 'adventure', hazard: true, rule: 'fx.clock.rubble' }],
  ['rule.8-2.primal-backlash.elemental-spill', 5433, { ...CORE_PROGS['core.spill.fire'][0], shape: { rect: [3, 3] } }],
];
for (const [id, line, op] of LIST) describe(id, () => {
  it(`b4 ${id} (${line}, 905): each movement inside it hurts once, however many squares it has, and standing still does nothing`, () => {
    const [t, q, w] = field(op); walk(sit(t, q), [[q + 1, 'w'], [q + 2, 'w'], [q + 2 + w, 'w']]); expect(hurt(t)).toBe(1);
    walk(t, [[q + 1 + w, 'w']]); expect(hurt(t)).toBe(2); shove(t, 1); expect(hurt(t)).toBe(3);
    t.run((g) => { g.fire('actEnd', { u: t.id('A1') }); }).fire('roundEnd'); expect(hurt(t)).toBe(3);
  });
  it(`b4 ${id} (${line}, 905, 1410): pushed off a ledge inside it, down onto lower ground inside it, they end in it, so it hurts once`, () => {
    const [t, q] = field(op, (a) => ({ [a]: 4 })); shove(sit(t, q), 1);
    expect([t.u('A1').z, t.s.zones.find((z) => z.name === 'b4')!.cells.includes(t.u('A1').sq), hurt(t)]).toEqual([0, true, 1]);
  });
  it(`b4 ${id} (${line}, 836, R-327): in the air above it, a Push that begins and ends over it does nothing`, () => {
    const [t, q] = field(op); shove(sit(wings(t), q, 4), 1); expect([t.u('A1').sq, t.u('A1').z, hurt(t)]).toEqual([q + 1, 4, 0]);
  });
  it(`b4 ${id} (${line}, 836, R-327): pushed through the air onto a ledge that is part of it, they enter it there`, () => {
    const [t, q] = field(op, (a) => ({ [a + 2]: 4 })); shove(sit(wings(t), q - 1, 4), 3); expect([t.u('A1').sq, hurt(t)]).toEqual([q + 2, 1]);
  });
});

describe('rule.9-5.movement-priorities', () => {
  /** Is a patch with this rule a hazard to a Wolf that walks, or to a Hero? */
  const hot = (rule: object, hero = false): boolean => {
    const [t, q] = field({ op: 'zone', shape: { rect: [3, 3] }, until: 'adventure', rule });
    t.ops('', [{ op: 'arrive', key: 'b4', units: [{ m: 'mon.dire-wolf' }], at: '$q' } as never], { q: placeAt(q - 6) }); sit(t, q - 3);
    return moverOf(t.s, hero ? t.u('A1') : t.s.units.at(-1)!, 'walk').hot.includes(q);
  };
  it('b4 rule.9-5.movement-priorities (7698): only an area that does something to this Monster is a hazard to it', () => {
    const area = (x: string): object => ({ name: 'x', mods: [{ q: 'barred', type: 'hazard', if: x }] });
    expect([hot(area('self.hp > 0')), hot(area('self.hero')), hot({ name: 'x' })]).toEqual([true, false, false]);
  });
  it('b4 rule.9-5.movement-priorities (7698): of two ways that are equally short, a Monster takes the one round the Tar Pit, and it goes through when there is no other as short', () => {
    // The Hero is 9 squares east of the Wolf and two rows off, so the one diagonal step to a square beside them may come anywhere on the way. `down`: from above the Pit into its first row, and otherwise the other way round.
    const way = (all: boolean, down: boolean): boolean => {
      const [t, q, w] = field({ op: 'zone', shape: { rect: [3, 3] }, until: 'adventure', rule: { name: 'Tar', mods: [{ q: 'barred', type: 'hazard' }] } }), z = t.s.zones.find((x) => x.name === 'b4')!.cells;
      t.set((s) => { const l = s.zones.find((x) => x.name === 'b4')!; l.cells = all ? z.concat([-1, 3, 4].flatMap((r) => [0, 1, 2].map((c) => q + r * w + c))) : z; });
      t.ops('', [{ op: 'arrive', key: 'b4', units: [{ m: 'mon.dire-wolf' }], at: '$q', awake: true } as never], { q: placeAt(q - 3) });
      const id = t.s.units.at(-1)!.id; t.set((s) => { Object.assign(s.units[id], { sq: q - 3 - (down ? w : 0), z: 0, at: 'in' }); s.units[t.id('A2')].at = 'gone'; s.zones = s.zones.filter((x) => x.name === 'b4'); }); sit(t, q + 6 + (down ? w : -2 * w));
      t.run((g) => { g.s.phase = 'monster'; g.push('activation', { u: id }); });
      const l = t.s.zones.find((x) => x.name === 'b4')!.cells, steps = t.evs('step').filter((e) => (e as unknown as { u: number }).u === id).map((e) => (e as unknown as { sq: number }).sq);
      if (!steps.some((x) => x % w > q % w + 2)) throw new Error(`the Wolf did not pass: ${steps.map((x) => x - q)}`);
      return steps.some((x) => l.includes(x));
    };
    expect([way(false, true), way(false, false), way(true, true), way(true, false)]).toEqual([false, false, true, true]);
  });
});
