// Golden tests for 2.8 to 2.10 (lines 756 to 986): Cover, light, Darkness, Hidden and Invisible, terrain, elevation, and Luck.
// Every number is worked out from the manuscript. A comment gives the lines that it comes from.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import type { G } from '../../src/engine/core.ts';
import { stand } from '../../src/engine/setup.ts';
import { TAG, type CondName, type EffectFile, type Feature, type PathStep, type PowerSpec, type SizeCode } from '../../src/engine/types.ts';
import { addCond } from '../../src/engine/unit.ts';
import { KINDS } from '../../src/setup/terrain.ts';
import { C, legal, ready, table, type On, type Table, type TableOpts, type Who } from '../kit.ts';

/* ------------------------------------------------------------------- tools */

const Z = (name: string): { t: 'area'; shape: { burst: number }; range: number; hits: 'any'; label: string } => ({ t: 'area', shape: { burst: 2 }, range: 30, hits: 'any', label: name });
/** Small rules that stand in for other parts of the book. */
const RULES: EffectFile = {
  batch: 'rules-2-test', source: '756-986',
  rules: {
    'fx.r2.lamp': { name: 'Lamp', mods: [{ q: 'light', v: 3 }] },
    'fx.r2.lamp5': { name: 'Great lamp', mods: [{ q: 'light', v: 5 }] },
    'fx.r2.torch': { name: 'Torch', acts: [{ id: 'go', cost: { ap: 0 }, do: [{ op: 'grant', to: 'self', rule: 'fx.r2.lamp', until: 'roundEnd' }] }] },
    'fx.r2.shade': { name: 'Shade', mods: [{ q: 'stayHidden', if: "e('kind') == 'light'" }] },
    'fx.r2.dark12': { name: 'Darkvision', mods: [{ q: 'darkvision', v: 12 }] },
    'fx.r2.super9': { name: 'Superior Darkvision', mods: [{ q: 'superDark', v: 9 }] },
    'fx.r2.smoke': { name: 'Smoke', acts: [{ id: 'go', cost: { ap: 1 }, target: [Z('Smoke')], do: [{ op: 'zone', at: 'area', rule: { name: 'Smoke' }, cover: true, until: 'roundEnd' }] }] },
    'fx.r2.gloom': { name: 'Gloom', acts: [{ id: 'go', cost: { ap: 1 }, target: [Z('Gloom')], do: [{ op: 'zone', at: 'area', rule: { name: 'Gloom' }, dark: 'normal', until: 'roundEnd' }] }] },
    'fx.r2.murk': { name: 'Murk', acts: [{ id: 'go', cost: { ap: 1 }, target: [Z('Murk')], do: [{ op: 'zone', at: 'area', rule: { name: 'Murk' }, dark: 'magical', until: 'roundEnd' }] }] },
    'fx.r2.fog': { name: 'Fog', acts: [{ id: 'go', cost: { ap: 1 }, target: [Z('Fog')], do: [{ op: 'zone', at: 'area', rule: { name: 'Fog' }, v: { noLos: 1 }, until: 'roundEnd' }] }] },
    'fx.r2.trail': { name: 'Trail', acts: [{ id: 'go', cost: { ap: 1 }, target: [Z('Trail')], do: [{ op: 'zone', at: 'area', rule: { name: 'Trail' }, terrain: { tags: ['difficult'] }, until: 'roundEnd' }] }] },
    'fx.r2.grove': { name: 'Grove', acts: [{ id: 'go', cost: { ap: 1 }, target: [Z('Grove')], do: [{ op: 'zone', at: 'area', rule: { name: 'Grove' }, terrain: { type: 1 }, until: 'roundEnd' }] }] },
    'fx.r2.blast': { name: 'Blast', acts: [{ id: 'go', cost: { ap: 1 }, target: [Z('Blast')], harmful: true, do: [{ op: 'damage', to: 'area', roll: '1d6', type: 'fire' }] }] },
    'fx.r2.explosion': { name: 'Explosion', acts: [{ id: 'go', cost: { ap: 1 }, target: [Z('Explosion')], harmful: true, do: [{ op: 'damage', to: 'area', roll: '2d6', type: 'fire' }] }] },
    'fx.r2.covered': { name: 'Covered', mods: [{ q: 'cover' }] },
    'fx.r2.past-bodies': { name: 'Past bodies', mods: [{ q: 'ignoreCover', v: 'units' }] },
    'fx.r2.see-through': { name: 'See through', mods: [{ q: 'ignoreCover', v: 'through' }] },
    'fx.r2.see-invisible': { name: 'See Invisible', mods: [{ q: 'seeInvisible' }] },
    'fx.r2.vanish': { name: 'Vanish', acts: [{ id: 'go', cost: { ap: 1 }, do: [{ op: 'cond', to: 'self', c: 'invisible' }] }] },
    'fx.r2.strip-invisible': { name: 'Strip', acts: [{ id: 'go', cost: { ap: 1 }, target: [{ t: 'unit', who: 'any', range: 12, unseen: true }], harmful: false, do: [{ op: 'uncond', to: 't0', c: 'invisible' }] }] },
    'fx.r2.strip-hidden': { name: 'Strip', acts: [{ id: 'go', cost: { ap: 1 }, target: [{ t: 'unit', who: 'any', range: 12, unseen: true }], harmful: false, do: [{ op: 'uncond', to: 't0', c: 'hidden' }] }] },
    'fx.r2.shove': { name: 'Shove', acts: [{ id: 'go', cost: { ap: 1 }, target: [{ t: 'unit', who: 'any', range: 12 }], harmful: true, do: [{ op: 'push', to: 't0', d: 2 }] }] },
    'fx.r2.heave': { name: 'Heave', acts: [{ id: 'str', name: 'Heave', cost: { ap: 0 }, do: [{ op: 'check', who: 'self', ab: 'STR', against: 'lift', pass: [{ op: 'thp', to: 'self', n: 5 }] }] }, { id: 'spi', name: 'Pray', cost: { ap: 0 }, do: [{ op: 'check', who: 'self', ab: 'SPI', against: 'pray', pass: [{ op: 'thp', to: 'self', n: 5 }] }] }] },
    'fx.r2.swim8': { name: 'Swim', mods: [{ q: 'swim', v: 8 }] },
    'fx.r2.amphibious': { name: 'Amphibious', mods: [{ q: 'ignoreTerrain', v: 'water' }] },
    'fx.r2.fly6': { name: 'Fly', mods: [{ q: 'fly', v: 6 }] },
    'fx.r2.woodwise': { name: 'Woodwise', mods: [{ q: 'ignoreTerrain', v: 'natural' }] },
    'fx.r2.gas': { name: 'Gas', on: [{ at: 'enters', who: 'any', do: [{ op: 'check', who: 'self', ab: 'STR', terrain: true, against: 'gas', fail: [{ op: 'damage', to: 'self', roll: '1d6', type: 'poison', noDodge: true }] }] }] },
  },
};
/** Powers as printed (5470, 5497, 5527, 5611, 6351), for as long as their own batch is not there. */
const POWERS: Record<string, PowerSpec> = {
  'pow.arcane.arcane-dart': { target: [{ t: 'unit', who: 'any', range: 12 }], do: [{ op: 'damage', to: 't0', roll: '1d4', type: 'arcane' }] } as PowerSpec,
  'pow.arcane.false-footing': { target: [{ t: 'unit', who: 'enemy', range: 2 }], harmful: true, do: [{ op: 'cond', to: 't0', c: 'prone' }] } as PowerSpec,
  'pow.arcane.burning-hands': { target: [{ t: 'area', shape: { cone: 3 }, hits: 'enemy' }], do: [{ op: 'damage', to: 'area', roll: '1d6 + INT', type: 'fire' }] } as PowerSpec,
  'pow.arcane.arcane-ward': { target: [{ t: 'unit', who: 'allyOrSelf', range: 12 }], do: [{ op: 'grant', to: 't0', rule: { name: 'Arcane Ward', mods: [{ q: 'av', v: 2 }] }, until: 'roundEnd' }] } as PowerSpec,
  'pow.sorcery.hex-glare': { target: [{ t: 'unit', who: 'enemy', range: 8 }], harmful: true, do: [{ op: 'check', who: 't0', ab: 'SPI', against: 'blinded', fail: [{ op: 'cond', to: 'tgt', c: 'blinded' }] }] } as PowerSpec,
};
beforeAll(async () => {
  await ready();
  const was = C.problems.length;
  C.load(RULES);
  for (const p in POWERS) if (!C.powers.has(p)) C.addPower(p, POWERS[p]);
  expect(C.problems.slice(was)).toEqual([]);
});

type P = Who & { xy: [number, number]; sz?: SizeCode };
interface Patch { cells: [number, number][]; type?: 0 | 1 | 2 | 3; tags?: number; elev?: number; hazard?: Feature['hazard']; name?: string; h?: number }
interface Opt extends Omit<TableOpts, 'rows' | 'who'> { paint?: Patch[]; init?: 0 | 1 }
/** Terrain in rows, extra features in `paint`, and combatants by column and row, so that they may stand in terrain. */
function field(rows: string[], who: Record<string, P>, o: Opt = {}): Table {
  const bare = Object.fromEntries(Object.entries(who).map(([k, { cond: _c, hidden: _h, xy: _x, sz: _s, ...w }]) => [k, w]));
  const { paint = [], init = 0, ...opts } = o;
  const t = table({ rows: rows.length ? rows : ['.'], who: bare, ...opts });
  t.set((s) => {
    s.init = init;
    if (paint.length) {
      const m = { ...s.map, type: s.map.type.slice(), tags: s.map.tags.slice(), elev: s.map.elev.slice(), feat: s.map.feat.slice(), features: [...s.map.features] };
      for (const p of paint) {
        const f = m.features.length, cells = p.cells.map(([x, y]) => y * m.w + x);
        m.features.push({ id: `painted-${f}`, name: p.name ?? `Feature ${f}`, type: p.type ?? 0, tags: p.tags ?? 0, cells, ...(p.hazard ? { hazard: p.hazard } : {}), ...(p.h !== undefined ? { h: p.h } : {}) });
        for (const c of cells) { m.type[c] = p.type ?? 0; m.tags[c] = p.tags ?? 0; m.elev[c] = p.elev ?? 0; m.feat[c] = f; }
      }
      s.map = m;
    }
  });
  t.set((s) => { for (const k in who) { const u = s.units[t.id(k)]; if (who[k].sz !== undefined) u.sz = who[k].sz!; stand(s, u, who[k].xy[1] * s.map.w + who[k].xy[0]); } });
  if (Object.values(who).some((w) => w.cond || w.hidden)) t.run((g) => {
    for (const k in who) { const u = g.s.units[t.id(k)]; if (who[k].hidden) addCond(g, u, 'hidden'); for (const c in who[k].cond ?? {}) addCond(g, u, c as CondName, {}); }
  });
  t.ev = []; t.asked = [];
  return t;
}
const run = (n: number, y = 0, from = 0): [number, number][] => Array.from({ length: n }, (_, i) => [from + i, y]);
const xy = (t: Table, who: string): [number, number] => { const u = t.u(who); return [u.sq % t.s.map.w, Math.floor(u.sq / t.s.map.w)]; };
const has = (t: Table, who: string, c: CondName): boolean => t.u(who).cond.some((x) => x.c === c);
const uses = (t: Table, rule: string, ...on: On[]): Table => t.act(`ability:${rule}#act.go`, ...on);
/** Takes a Move by fly, swim, or walk. */
const go = (t: Table, mode: 'walk' | 'fly' | 'swim', x: number, y: number): Table => {
  const p = legal.path(t.s, t.s.active, mode, t.sq(x, y));
  if (!p) throw new Error(`No ${mode} to ${x}, ${y}`);
  return t.decide({ n: t.ask!.n, act: { k: 'move', mode, path: p.path as PathStep[] } });
};
/** Movement cost to a square in inches, or null when it cannot be reached. */
const cost = (t: Table, x: number, y: number, mode: 'walk' | 'fly' | 'swim' | 'shift' = 'walk'): number | null => { const c = legal.moves(t.s, t.s.active, mode).cost[t.sq(x, y)]; return c < 0 ? null : c / 2; };
/** HP that one attack costs its target. The faces are the base dice, in order: one for a normal roll, and two for Advantage or Disadvantage. */
const hurt = (t: Table, on: string, d: number, faces: number[], button = 'attack:0'): number => {
  const was = t.u(on).hp;
  t.dice(...faces.map((f): [number, number] => [d, f])).act(button, on);
  expect(t.left, 'dice that nobody rolled').toBe(0);
  return was - t.u(on).hp;
};

// The Shortbow deals 1d6 piercing (3693), and DEX is added once (1493). With DEX 2, a retained 5 is 7 damage. Faces 1 and 6 are kept out of
// the way: they are a Total Miss and a Critical Hit (1546 to 1548). A bare Hero has no AV, and 0 AP here, so that nobody reacts.
const archer = (x: number, y: number, more: Partial<P> = {}): P => ({ plain: [0, 2, 0, 0], rec: { items: [{ e: 'wpn.shortbow', q: 1 }] }, xy: [x, y], ...more });
const foe = (x: number, y: number, more: Partial<P> = {}): P => ({ plain: [0, 0, 0, 0], side: 1, ap: 0, xy: [x, y], ...more });
const friend = (x: number, y: number, more: Partial<P> = {}): P => ({ plain: [0, 0, 0, 0], ap: 0, xy: [x, y], ...more });
const NORMAL = [5], TWO = [5, 3], PLAIN = 5 + 2, WORSE = 3 + 2, BETTER = 5 + 2;
/** Shoots with one die (no Advantage or Disadvantage). */
const plainShot = (t: Table, on = 'B'): void => { expect(hurt(t, on, 6, NORMAL)).toBe(PLAIN); };
/** Shoots with Disadvantage: two dice, and the higher is ignored (535). */
const worseShot = (t: Table, on = 'B'): void => { expect(hurt(t, on, 6, TWO)).toBe(WORSE); };
/** Shoots with Advantage: two dice, and the lower is ignored (533). */
const betterShot = (t: Table, on = 'B'): void => { expect(hurt(t, on, 6, TWO)).toBe(BETTER); };

/* --------------------------------------------------------------------- 2.8 */

describe('2.8 Cover, Light, Hidden, and Visibility', () => {
  it('rule.2-8 (760): an Exposed combatant is attacked normally', () => {
    plainShot(field([], { A: archer(0, 0), B: foe(5, 0) }).start('A'));
  });
  it('rule.2-8 (761): a combatant in Cover may still be targeted, and a ranged attack against them has Disadvantage', () => {
    const t = field(['.....c'], { A: archer(0, 0), B: foe(5, 0) }).start('A');
    expect(t.no('attack:0', 'B')).toBeNull();
    worseShot(t);
  });
  it('rule.2-8 (762): a Hidden combatant cannot be targeted by an attack or a Power that requires LOS', () => {
    const who = (hidden: boolean): Record<string, P> => ({ A: archer(0, 0, { plain: [0, 2, 2, 0], rec: { items: [{ e: 'wpn.shortbow', q: 1 }], powers: ['pow.arcane.arcane-dart'] } }), B: foe(5, 0, { hidden }) });
    const seen = field(['.....c'], who(false)).start('A'), t = field(['.....c'], who(true)).start('A');
    expect(has(t, 'B', 'hidden')).toBe(true);
    for (const b of ['attack:0', 'power:pow.arcane.arcane-dart']) { expect(seen.no(b, 'B'), b).toBeNull(); expect(t.no(b, 'B'), b).toBeTruthy(); }
  });
  it('rule.2-8 (764): Hide needs Cover from every enemy that has LOS, not from one of them', () => {
    // H stands behind an Impassable square. B looks across it. C looks down the open column.
    const one = field(['.i'], { H: friend(0, 0, { ap: 3 }), B: foe(6, 0), C: foe(0, 6) }).start('H');
    expect(one.no('hide')).toBeTruthy();
    const both = field(['.i'], { H: friend(0, 0, { ap: 3 }), B: foe(6, 0), C: foe(8, 0) }).start('H');
    expect(both.no('hide')).toBeNull();
    both.act('hide');
    expect(has(both, 'H', 'hidden')).toBe(true);
  });
  it('rule.2-8 (764): Hide is also legal outside the LOS of every enemy, without any Cover', () => {
    const t = field(['.#'], { H: friend(0, 0, { ap: 3 }), B: foe(6, 0) }).start('H');
    expect(t.no('hide')).toBeNull();
    // The same place in plain sight (step 1) gives nothing to hide behind.
    expect(field([], { H: friend(0, 0, { ap: 3 }), B: foe(6, 0) }).start('H').no('hide')).toBeTruthy();
  });
  it('rule.2-8 (764): a combatant who loses Cover loses Hidden with it, and is Exposed', () => {
    // From (6, 0) the line crosses the wall. From (2, 4) it leaves H at a slope of 2, clear of the wall at (1, 0), and the distance is 3 + 2 = 5".
    const t = field(['.i'], { H: friend(0, 0, { hidden: true }), B: archer(6, 0, { side: 1, spd: 8 }) }).start('B').act('wait');
    expect(has(t, 'H', 'hidden')).toBe(true);
    t.move(2, 4);
    expect(has(t, 'H', 'hidden')).toBe(false);
    plainShot(t, 'H');
  });
  it('rule.2-8 (766): moving within the Hide distance of 2" ends Hidden, although the Cover remains', () => {
    const t = field(['.i'], { H: friend(0, 0, { hidden: true }), B: archer(6, 0, { side: 1 }) }).start('B').move(3, 0);
    expect(has(t, 'H', 'hidden')).toBe(true);
    t.move(2, 0);
    expect(has(t, 'H', 'hidden')).toBe(false);
    worseShot(t, 'H');
  });
  it('rule.2-8 (766): Spot ends Hidden on 12 or more, and does nothing on 11', () => {
    const t = field(['.i'], { H: friend(0, 0, { hidden: true }), B: foe(6, 0, { ap: 3 }) }).start('B').dice([20, 11]).act('spot', 'H');
    expect(has(t, 'H', 'hidden')).toBe(true);
    t.dice([20, 12]).act('spot', 'H');
    expect(has(t, 'H', 'hidden')).toBe(false);
  });
  it('rule.2-8 (766): an area affects a combatant in Cover and a Hidden one, because it does not target them', () => {
    // 1d6 fire, once for the area (747): a 4 is 4 damage to each.
    const t = field(['.i', 'c'], { H: friend(0, 0, { hidden: true }), K: friend(0, 1), B: foe(6, 0, { ap: 3, rules: ['fx.r2.blast'] }) }).start('B').dice([6, 4, 'Blast']);
    uses(t, 'fx.r2.blast', { at: [0, 1] });
    expect(t.left).toBe(0);
    expect([t.u('H').hp, t.u('K').hp]).toEqual([16, 16]);
  });
});

describe('2.8.1 Visibility State', () => {
  it('rule.2-8-1 (775): a battlefield whose state nothing sets is in Light', () => {
    const t = field([], { A: archer(0, 0), B: foe(6, 0) });
    expect(t.s.map.dark).toBe(false);
    plainShot(t.start('A'));
  });
  it('rule.2-8-1 (770): Darkness is one state of the whole battlefield', () => {
    const t = field([], { A: archer(10, 6), B: foe(4, 6), D: foe(16, 6), E: foe(10, 0) }, { dark: true }).start('A');
    worseShot(t);
    // The second and third weapon attacks have Disadvantage anyway (1753), so each target gets its own activation.
    worseShot(t.end().start('A'), 'D');
    worseShot(t.end().start('A'), 'E');
  });
});

describe('2.8.2 Light', () => {
  const brazier = (t: Table, x: number, y: number): Table => t.set((s) => { s.objs.push({ id: s.nextId++, kind: 'light', key: 'brazier', name: 'Brazier', sq: y * s.map.w + x, held: -1 }); });
  it('rule.2-8-2 (779): Light has no effect of its own', () => {
    const t = field(['.i'], { A: archer(8, 0, { side: 1 }), B: friend(0, 0, { ap: 3 }), L: friend(0, 2, { rules: ['fx.r2.lamp'] }) }).start('A');
    worseShot(t);
    expect(t.end().start('B').no('hide')).toBeNull();
    plainShot(field([], { A: archer(0, 0), B: foe(5, 0), L: foe(5, 2, { rules: ['fx.r2.lamp'] }) }).start('A'));
  });
  it('rule.2-8-2 (781): a Light Source with no listed size has Aura 3"', () => {
    plainShot(brazier(field([], { A: archer(0, 0), B: foe(7, 0) }, { dark: true }), 7, 3).start('A'));
    worseShot(brazier(field([], { A: archer(0, 0), B: foe(7, 0) }, { dark: true }), 7, 4).start('A'));
  });
  it('rule.2-8-2 (781): a carried Light Source is measured from its carrier, and moves with them', () => {
    const t = field([], { A: archer(0, 0), B: foe(7, 0), L: friend(7, 3, { ap: 3, rules: ['fx.r2.lamp'] }) }, { dark: true });
    plainShot(t.start('A'));
    t.end().start('L').move(7, 4).end().start('A');
    worseShot(t);
  });
  it('rule.2-8-2 (781, 787): its Aura is measured as an area, in a straight line, from every square of the carrier', () => {
    // 5" (740): 4 across and 3 down is exactly 5. Counting diagonals as 1.5" would make it 5.5. 5 across and 1 down is 5.1.
    plainShot(field([], { A: archer(0, 0), B: foe(7, 0), L: friend(11, 3, { rules: ['fx.r2.lamp5'] }) }, { dark: true }).start('A'));
    worseShot(field([], { A: archer(0, 0), B: foe(7, 0), L: friend(12, 1, { rules: ['fx.r2.lamp5'] }) }, { dark: true }).start('A'));
    // A Large carrier stands on columns 9 and 10. Column 13 is 3" from the nearer one, and column 14 is 4".
    plainShot(field([], { A: archer(13, 6), B: foe(13, 0), L: friend(9, 0, { sz: 2, rules: ['fx.r2.lamp'] }) }, { dark: true }).start('A'));
    worseShot(field([], { A: archer(14, 6), B: foe(14, 0), L: friend(9, 0, { sz: 2, rules: ['fx.r2.lamp'] }) }, { dark: true }).start('A'));
  });
  it('rule.2-8-2 (783): a Light Source removes Darkness, but no other source of Cover', () => {
    worseShot(brazier(field(['.......c'], { A: archer(0, 0), B: foe(7, 0) }, { dark: true }), 7, 2).start('A'));
  });
  it('rule.2-8-2 (783): it removes Darkness that a rule has made in one area as well', () => {
    const at = (y: number): Table => uses(field([], { A: archer(0, 0, { rules: ['fx.r2.gloom'] }), B: foe(6, 0), L: friend(6, y, { rules: ['fx.r2.lamp'] }) }).start('A'), 'fx.r2.gloom', { at: [6, 0] });
    plainShot(at(3));
    worseShot(at(4));
  });
  it('rule.2-8-2 (785): whoever carries a Light Source cannot become or stay Hidden', () => {
    const at = (rules: string[]): Table => field(['.i'], { H: friend(0, 0, { ap: 3, rules }), B: foe(6, 0) }).start('H');
    expect(at([]).no('hide')).toBeNull();
    expect(at(['fx.r2.lamp']).no('hide')).toBeTruthy();
    const t = at(['fx.r2.torch']).act('hide');
    expect(has(t, 'H', 'hidden')).toBe(true);
    expect(has(uses(t, 'fx.r2.torch'), 'H', 'hidden')).toBe(false);
  });
  it('rule.2-8-2 (785): unless a rule says otherwise', () => {
    const t = field(['.i'], { H: friend(0, 0, { ap: 3, rules: ['fx.r2.torch', 'fx.r2.shade'] }), B: foe(6, 0) }).start('H').act('hide');
    expect(has(uses(t, 'fx.r2.torch'), 'H', 'hidden')).toBe(true);
  });
  it('rule.2-8-2 (787): Blocking Terrain stops its Aura, and Cover Terrain does not', () => {
    const at = (ch: string): Table => brazier(field(['.', `.......${ch}`], { A: archer(0, 0), B: foe(7, 0) }, { dark: true }), 7, 3).start('A');
    worseShot(at('#'));
    plainShot(at('c'));
  });
  it('rule.2-8-2 (787): it is not a harmful effect: nobody may react to it, and it does not end Invisible', () => {
    const t = field([], { U: friend(0, 0, { ap: 3, cond: { invisible: true }, rules: ['fx.r2.torch'] }), B: foe(1, 0, { ap: 3 }) }).start('U');
    uses(t, 'fx.r2.torch');
    expect(t.asked.filter((q) => q.point === 'react')).toEqual([]);
    expect(t.u('B').hp).toBe(20);
    expect(has(t, 'U', 'invisible')).toBe(true);
  });
});

describe('2.8.3 Darkness', () => {
  it('rule.2-8-3 (791): Darkness gives Cover against enemies that are not adjacent', () => {
    worseShot(field([], { A: archer(0, 0), B: foe(2, 0) }, { dark: true }).start('A'));
    plainShot(field([], { A: archer(1, 0), B: foe(2, 0) }, { dark: true }).start('A'));
  });
  it('rule.2-8-3 (791): it is the target who must stand in it, not the attacker', () => {
    plainShot(field([], { A: archer(0, 0), B: foe(8, 0, { rules: ['fx.r2.lamp'] }) }, { dark: true }).start('A'));
    worseShot(field([], { A: archer(0, 0, { rules: ['fx.r2.lamp'] }), B: foe(8, 0) }, { dark: true }).start('A'));
  });
  it('rule.2-8-3 (791): a rule may darken one area, and only its occupants have Cover', () => {
    const at = (x: number): Table => uses(field([], { A: archer(0, 0, { rules: ['fx.r2.gloom'] }), B: foe(x, 0) }).start('A'), 'fx.r2.gloom', { at: [6, 0] });
    worseShot(at(8));
    plainShot(at(9)); // the line crosses all of the Darkness, but B stands beyond it
  });
  it('rule.2-8-3 (791): its Cover is enough to Hide, outside the Hide distance', () => {
    const at = (x: number, dark: boolean): string | null => field([], { H: friend(0, 0, { ap: 3 }), B: foe(x, 0) }, { dark }).start('H').no('hide');
    expect(at(3, true)).toBeNull();
    expect(at(3, false)).toBeTruthy();
    expect(at(2, true)).toBeTruthy();
  });
  it('rule.2-8-3 (791): it does not limit LOS', () => {
    worseShot(field([], { A: archer(0, 0), B: foe(12, 0) }, { dark: true }).start('A')); // the full 12" of the bow
  });
  it('rule.2-8-3 (793): ordinary Darkvision ignores the Cover of Darkness, but not of Magical Darkness', () => {
    const at = (rule: string, sense: string[]): Table => uses(field([], { A: archer(0, 0, { rules: [rule, ...sense] }), B: foe(6, 0) }).start('A'), rule, { at: [6, 0] });
    worseShot(at('fx.r2.gloom', []));
    plainShot(at('fx.r2.gloom', ['fx.r2.dark12']));
    worseShot(at('fx.r2.murk', ['fx.r2.dark12']));
    plainShot(at('fx.r2.murk', ['fx.r2.super9'])); // another rule says otherwise (7765)
  });
  it('rule.2-8-3 (793): a battlefield in Darkness is in non-magical Darkness, and Darkvision works to its range', () => {
    const at = (x: number): Table => field([], { A: archer(0, 0, { rules: ['fx.r2.super9'] }), B: foe(x, 0) }, { dark: true }).start('A');
    plainShot(at(9));
    worseShot(at(10));
    plainShot(field([], { A: archer(0, 0, { rules: ['fx.r2.dark12'] }), B: foe(12, 0) }, { dark: true }).start('A'));
  });
  it('rule.2-8-3 (783, 793): a Light Source removes Magical Darkness too, because it is Darkness', () => {
    const t = field([], { A: archer(0, 0, { rules: ['fx.r2.murk'] }), B: foe(6, 0), L: friend(6, 3, { rules: ['fx.r2.lamp'] }) }).start('A');
    plainShot(uses(t, 'fx.r2.murk', { at: [6, 0] }));
  });
});

describe('2.8.4 Cover', () => {
  const smoke = (a: [number, number], b: [number, number]): Table => uses(field([], { A: archer(...a, { rules: ['fx.r2.smoke'] }), B: foe(...b) }).start('A'), 'fx.r2.smoke', { at: [5, 0] });
  it('rule.2-8-4 (797): an area that provides Cover changes neither movement nor LOS', () => {
    const t = smoke([0, 0], [9, 0]); // smoke on columns 3 to 7
    expect(cost(t, 5, 0)).toBe(5);
    plainShot(t); // five squares of smoke on the line: LOS holds, and B, beyond them, is Exposed
  });
  it('rule.2-8-4 (801): the occupant of an area that provides Cover has it, except from an adjacent enemy', () => {
    worseShot(smoke([0, 0], [5, 0]));
    plainShot(smoke([4, 0], [5, 0]));
  });
  it('rule.2-8-4 (801): the occupant of Cover Terrain has Cover, except from an adjacent enemy', () => {
    worseShot(field(['.....c'], { A: archer(3, 0), B: foe(5, 0) }).start('A'));
    plainShot(field(['.....c'], { A: archer(4, 0), B: foe(5, 0) }).start('A'));
    plainShot(field(['.', '.....c'], { A: archer(4, 0), B: foe(5, 1) }).start('A')); // diagonally adjacent
  });
  it('rule.2-8-4 (802): a sight line that crosses a feature other than Open Terrain gives Cover', () => {
    worseShot(field(['...i'], { A: archer(0, 0), B: foe(6, 0) }).start('A'));
    plainShot(field(['...d'], { A: archer(0, 0), B: foe(6, 0) }).start('A')); // Difficult Terrain is Open Terrain
  });
  it('rule.2-8-4 (802): touching the corner of such a feature is enough', () => {
    // From (0, 0) to (4, 4) the line runs through the corner (2, 2) of the square in column 2, row 1.
    for (const ch of ['i', 'c', '#']) worseShot(field(['.', `..${ch}`], { A: archer(0, 0), B: foe(4, 4) }).start('A'));
    plainShot(field(['.', '...i'], { A: archer(0, 0), B: foe(4, 4) }).start('A')); // column 3, row 1 is not touched
  });
  it('rule.2-8-4 (802): terrain in the attacker\'s own space gives the target nothing', () => {
    plainShot(field(['c'], { A: archer(0, 0), B: foe(6, 0) }).start('A'));
  });
  it('rule.2-8-4 (803): a combatant in the way gives Cover, whichever side they are on', () => {
    worseShot(field([], { A: archer(0, 0), M: friend(3, 0), B: foe(6, 0) }).start('A'));
    worseShot(field([], { A: archer(0, 0), M: foe(3, 0), B: foe(6, 0) }).start('A'));
  });
  it('rule.2-8-4 (803): only if their Size is the same as the target\'s or larger', () => {
    plainShot(field([], { A: archer(0, 0), M: foe(3, 0, { sz: 0 }), B: foe(6, 0) }).start('A'));
    worseShot(field([], { A: archer(0, 0), M: foe(3, 0), B: foe(6, 0, { sz: 0 }) }).start('A'));
    worseShot(field([], { A: archer(0, 0), M: foe(3, 0, { sz: 0 }), B: foe(6, 0, { sz: 0 }) }).start('A'));
    plainShot(field([], { A: archer(0, 0), M: foe(3, 0), B: foe(6, 0, { sz: 2 }) }).start('A'));
  });
  it('rule.2-8-4 (803): and only if they are neither Prone nor Knocked Out', () => {
    plainShot(field([], { A: archer(0, 0), M: friend(3, 0, { cond: { prone: true } }), B: foe(6, 0) }).start('A'));
    plainShot(field([], { A: archer(0, 0), M: friend(3, 0, { hp: 0, cond: { prone: true, knockedOut: true } }), B: foe(6, 0) }).start('A'));
  });
  it('rule.2-8-4 (803): the line must cross a combatant: touching the corner of their square gives no Cover', () => {
    plainShot(field([], { A: archer(0, 0), M: foe(2, 1), B: foe(4, 4) }).start('A'));
  });
  it('rule.2-8-4 (804): a rule may say that a combatant has Cover', () => {
    worseShot(field([], { A: archer(0, 0), B: foe(6, 0, { rules: ['fx.r2.covered'] }) }).start('A'));
  });
  it('rule.2-8-4 (806): a Large target is judged by the target square, and the pair with the least Cover counts', () => {
    // The target covers columns 6 and 7, rows 0 and 1. Three of its squares are Cover Terrain, and the far one is open: its own space is ignored (802).
    plainShot(field(['......cc', '......c'], { A: archer(0, 0), B: foe(6, 0, { sz: 2 }) }).start('A'));
    worseShot(field(['......cc', '......cc'], { A: archer(0, 0), B: foe(6, 0, { sz: 2 }) }).start('A'));
  });
  it('rule.2-8-4 (808): Cover is binary: four sources of it still make one Disadvantage', () => {
    worseShot(field(['..i...c'], { A: archer(0, 0), M: foe(4, 0), B: foe(6, 0, { rules: ['fx.r2.covered'] }) }, { dark: true }).start('A'));
  });
  it('rule.2-8-4 (810): the Example: the Ranger, their Fighter, and the Skeleton Warrior', () => {
    // Skeleton Warrior: 6 HP and 0 AV (9406). The lower of 4 and 2 is 2, and DEX 2 makes 4: 2 HP left.
    const who = (): Record<string, P> => ({ R: archer(0, 0), F: friend(1, 0), S: { m: 'mon.skeleton-warrior', xy: [4, 0] } });
    const t = field([], who()).start('R');
    expect(t.no('attack:0', 'S')).toBeNull();
    t.dice([6, 4], [6, 2]).act('attack:0', 'S');
    expect(t.left).toBe(0);
    expect([t.u('S').hp, t.u('F').hp]).toEqual([2, 20]);
    // From (0, 1) the line passes beneath the Fighter's square: at column 1 it is at 1.4 down, and at column 2 at 1.1. One die: 2 + 2 = 4.
    const u = field([], who()).start('R').shift(0, 1);
    expect(u.u('R').ap).toBe(2);
    u.dice([6, 2]).act('attack:0', 'S');
    expect(u.left).toBe(0);
    expect(u.u('S').hp).toBe(2);
  });
  it('rule.2-8-4 (812): a rule that ignores Cover from one source leaves the other sources', () => {
    const at = (row: string): Table => field([row], { A: archer(0, 0, { rules: ['fx.r2.past-bodies'] }), M: foe(3, 0), B: foe(6, 0) }).start('A');
    plainShot(at('.'));
    worseShot(at('....i'));
  });
  it('rule.2-8-4 (812): a rule that only draws LOS through terrain does not take away its Cover', () => {
    const at = (rules: string[]): Table => field(['..cc'], { A: archer(0, 0, { rules }), B: foe(6, 0) }).start('A');
    expect(at([]).no('attack:0', 'B')).toBeTruthy();
    worseShot(at(['fx.r2.see-through']));
  });
  it('rule.2-8-4 (814): Cover from a combatant in the way is not enough to become or to remain Hidden', () => {
    const at = (row: string, more: Partial<P> = {}): Table => field([row], { H: friend(0, 0, { ap: 3, ...more }), M: friend(3, 0), B: foe(6, 0, { ap: 3 }) });
    expect(at('.').start('H').no('hide')).toBeTruthy();
    expect(at('.i').start('H').no('hide')).toBeNull();
    expect(has(at('.', { hidden: true }).start('B').act('wait'), 'H', 'hidden')).toBe(false);
    expect(has(at('.i', { hidden: true }).start('B').act('wait'), 'H', 'hidden')).toBe(true);
  });
  it('rule.2-8-4 (816): a thrown weapon has Disadvantage against Cover too', () => {
    // Javelin: 1d6 piercing, Range 6" (3689). STR and DEX are 2 (1494).
    const j = { plain: [2, 2, 0, 0] as [number, number, number, number], rec: { items: [{ e: 'wpn.javelin', q: 2 }] } };
    expect(hurt(field(['.....c'], { A: archer(0, 0, j), B: foe(5, 0) }).start('A'), 'B', 6, [5, 3], 'attack:0:thrown')).toBe(5);
    expect(hurt(field([], { A: archer(0, 0, j), B: foe(5, 0) }).start('A'), 'B', 6, [5], 'attack:0:thrown')).toBe(7);
  });
  const mage = (x: number, y: number, power: string, ab: [number, number, number, number]): P => ({ plain: ab, nrg: 5, rec: { powers: [power] }, xy: [x, y] });
  it('rule.2-8-4 (816): a non-area damaging ranged Power rolls its base damage dice with Disadvantage against Cover', () => {
    // Seeded dice. INT 20 passes every Casting Check that is not a natural 1, and nobody rolls one here.
    const dice = (row: string): { kept: number[]; all: number[] } => {
      const t = field([row], { A: mage(0, 0, 'pow.arcane.arcane-dart', [0, 0, 20, 0]), B: foe(5, 0) }).start('A').act('power:pow.arcane.arcane-dart', 'B');
      const base = (t.evs('damage.roll')[0].dice as { r: number; k: string; kept: boolean }[]).filter((d) => d.k === 'base');
      return { kept: base.filter((d) => d.kept).map((d) => d.r), all: base.map((d) => d.r) };
    };
    const c = dice('.....c');
    expect(c.all).toHaveLength(2);
    expect(c.kept).toEqual([Math.min(...c.all)]);
    expect(dice('.').all).toHaveLength(1);
  });
  it('rule.2-8-4 (816): the Check that the caster makes for a harmful LOS-based Power has Disadvantage against Cover', () => {
    // False Footing (5497): 1d20 + INT 2 against 12. Of 15 and 5, the 5 counts: 7 fails.
    const at = (row: string): Table => field([row], { A: mage(0, 0, 'pow.arcane.false-footing', [0, 0, 2, 0]), B: foe(2, 0) }).start('A');
    const t = at('.i').dice([20, 15], [20, 5]).act('power:pow.arcane.false-footing', 'B');
    expect(t.left).toBe(0);
    expect(has(t, 'B', 'prone')).toBe(false);
    const u = at('.').dice([20, 10]).act('power:pow.arcane.false-footing', 'B');
    expect(u.left).toBe(0);
    expect(has(u, 'B', 'prone')).toBe(true);
  });
  it('rule.2-8-4 (816): that holds for a damaging Power as well: both its Casting Check and its damage dice', () => {
    // Arcane Dart (5470): the lower of 15 and 11, and INT 2, is 13: success. Then the lower of 4 and 2 on 1d4.
    const t = field(['.....c'], { A: mage(0, 0, 'pow.arcane.arcane-dart', [0, 0, 2, 0]), B: foe(5, 0) }).start('A').dice([20, 15], [20, 11], [4, 3], [4, 2]).act('power:pow.arcane.arcane-dart', 'B');
    expect(t.left).toBe(0);
    expect(t.u('B').hp).toBe(18);
  });
  it('rule.2-8-4 (816): Cover does not change a Check that the target makes', () => {
    // Hex Glare (6351): the caster rolls two dice, 13 + 2 = 15. The target rolls one, and 11 fails.
    const t = field(['.....c'], { A: mage(0, 0, 'pow.sorcery.hex-glare', [0, 0, 0, 2]), B: foe(5, 0) }).start('A').dice([20, 15], [20, 13], [20, 11]).act('power:pow.sorcery.hex-glare', 'B');
    expect(t.left).toBe(0);
    expect(has(t, 'B', 'blinded')).toBe(true);
  });
  it('rule.2-8-4 (816): a Power that is not harmful is cast normally at an ally who would have Cover', () => {
    const t = field(['.....c'], { A: mage(0, 0, 'pow.arcane.arcane-ward', [0, 0, 2, 0]), K: friend(5, 0) }).start('A').dice([20, 10]).act('power:pow.arcane.arcane-ward', 'K');
    expect(t.left).toBe(0);
    expect(t.u('K').rules.length).toBeGreaterThan(0);
  });
  it('rule.2-8-4 (816): Cover never applies to a melee weapon attack, even one with Reach across a low wall', () => {
    // Partisan: 1d8 piercing, Reach (3672). 5 + STR 3 = 8.
    const t = field(['.i'], { A: { plain: [3, 0, 0, 0], rec: { items: [{ e: 'wpn.partisan', q: 1 }] }, xy: [0, 0] }, B: foe(2, 0) }, { dark: true }).start('A');
    expect(hurt(t, 'B', 8, [5])).toBe(8);
  });
  it('rule.2-8-4 (818): Areas of Effect ignore Cover, in their damage and in the Casting Check', () => {
    const t = field(['.....c'], { A: archer(0, 0, { rules: ['fx.r2.blast'] }), B: foe(5, 0) }).start('A').dice([6, 5, 'Blast']);
    uses(t, 'fx.r2.blast', { at: [5, 0] });
    expect(t.left).toBe(0);
    expect(t.u('B').hp).toBe(15);
    // Burning Hands (5527): Cone 3", 1d6 + INT fire. 10 + 2 = 12 passes, and 4 + 2 = 6.
    const u = field(['..c'], { A: mage(0, 0, 'pow.arcane.burning-hands', [0, 0, 2, 0]), B: foe(2, 0) }).start('A').dice([20, 10], [6, 4]).act('power:pow.arcane.burning-hands', { at: [0, 0], dir: 1 });
    expect(u.left).toBe(0);
    expect(u.u('B').hp).toBe(14);
  });
  it('rule.2-8-4 (818): hazards ignore Cover', () => {
    const t = field(['.x'], { A: friend(0, 0, { ap: 3 }), B: foe(8, 0) }, { dark: true, feature: { x: { hazard: { roll: '1d6', type: 'fire' } } } }).start('A').dice([6, 5]).move(1, 0);
    expect(t.left).toBe(0);
    expect(t.u('A').hp).toBe(15);
  });
});

describe('2.8.5 Hidden and Invisible', () => {
  const both = { hidden: true, cond: { invisible: true } } as const;
  it('rule.2-8-5 (822): a combatant may have both, and neither blocks LOS', () => {
    const t = field(['.i'], { H: friend(0, 0, both), B: foe(6, 0, { ap: 3 }) }).start('B');
    expect([has(t, 'H', 'hidden'), has(t, 'H', 'invisible')]).toEqual([true, true]);
    expect(t.no('spot', 'H')).toBeNull(); // Spot needs LOS (1265)
  });
  it('rule.2-8-5 (824): with both, Invisible governs targeting: an adjacent enemy may attack, with Disadvantage', () => {
    // Longsword in two hands, 1d10 (3653), and STR 3: the lower of 7 and 4 makes 7.
    const t = field([], { H: friend(1, 0, both), B: { plain: [3, 0, 0, 0], side: 1, rec: { items: [{ e: 'wpn.longsword', q: 1 }] }, xy: [0, 0] } }).start('B');
    expect(t.no('attack:0', 'H')).toBeNull();
    expect(hurt(t, 'H', 10, [7, 4])).toBe(7);
  });
  it('rule.2-8-5 (824): with both, an enemy that ignores Invisible may target them from afar, and with Hidden alone it may not', () => {
    const at = (more: Partial<P>): Table => field(['.i'], { H: friend(0, 0, more), B: archer(6, 0, { side: 1, rules: ['fx.r2.see-invisible'] }) }).start('B');
    expect(at({ hidden: true }).no('attack:0', 'H')).toBeTruthy();
    expect(at(both).no('attack:0', 'H')).toBeNull();
  });
  it('rule.2-8-5 (824): with both, the first attack does not gain the Advantage of Hidden, and it ends both', () => {
    const at = (more: Partial<P>): Table => field(['.i'], { H: archer(0, 0, more), B: foe(6, 0, { rules: [] }), W: foe(0, 6) }).start('H');
    // B has Cover behind the wall, and W does not: only W shows the Advantage alone. W sees H, so H is made Hidden just before the attack.
    const alone = at({}).run((g: G) => { addCond(g, g.s.units[0], 'hidden'); });
    betterShot(alone, 'W');
    expect(has(alone, 'H', 'hidden')).toBe(false);
    const t = at({}).run((g: G) => { addCond(g, g.s.units[0], 'hidden'); addCond(g, g.s.units[0], 'invisible'); });
    plainShot(t, 'W');
    expect([has(t, 'H', 'hidden'), has(t, 'H', 'invisible')]).toEqual([false, false]);
  });
  it('rule.2-8-5 (824): once Invisible ends, Hidden gives its benefit again', () => {
    const t = field([], { H: archer(0, 0, { ...both, rules: ['fx.r2.strip-invisible'] }), B: foe(6, 0) }, { dark: true }).start('H');
    uses(t, 'fx.r2.strip-invisible', 'H');
    expect([has(t, 'H', 'hidden'), has(t, 'H', 'invisible')]).toEqual([true, false]);
    // B stands in Darkness: Disadvantage from Cover and Advantage from Hidden cancel (541). One die, where Invisible would have left two.
    plainShot(t);
  });
  it('rule.2-8-5 (824): with both, they are still Hidden for every other rule: an enemy may move through their space', () => {
    const at = (more: Partial<P>): Table => field(['.......', '#######'], { H: friend(3, 0, more), B: foe(0, 0, { ap: 3 }) }, { dark: true }).start('B');
    expect(cost(at({ cond: { invisible: true } }), 5, 0)).toBeNull();
    const t = at(both);
    expect(cost(t, 5, 0)).toBe(5);
    t.move(5, 0);
    expect([has(t, 'H', 'hidden'), has(t, 'H', 'invisible')]).toEqual([false, true]);
  });
  it('rule.2-8-5 (824): Spot removes only Hidden', () => {
    const t = field(['.i'], { H: friend(0, 0, both), B: foe(6, 0, { ap: 3 }) }).start('B').dice([20, 12]).act('spot', 'H');
    expect([has(t, 'H', 'hidden'), has(t, 'H', 'invisible')]).toEqual([false, true]);
  });
  it('rule.2-8-5 (826): whoever loses Hidden to a rule such as Spot cannot regain it until the end of the round', () => {
    const t = field(['.i'], { H: friend(0, 0, { ap: 3, hidden: true }), B: foe(6, 0, { ap: 3 }) }).start('B').dice([20, 12]).act('spot', 'H').end().start('H');
    expect(t.no('hide')).toBeTruthy();
    t.act('wait').end().round().start('H');
    expect(t.no('hide')).toBeNull();
  });
  it('rule.2-8-5 (826): losing Hidden through its ordinary end does not prevent regaining it', () => {
    // The attack ends Hidden (1908). H is still behind the wall, 6" away.
    const t = field(['.i'], { H: archer(0, 0, { hidden: true }), B: foe(6, 0) }).start('H');
    plainShot(t); // Cover and Hidden cancel (541)
    expect(has(t, 'H', 'hidden')).toBe(false);
    expect(t.no('hide')).toBeNull();
    expect(has(t.act('hide'), 'H', 'hidden')).toBe(true);
  });
  it('rule.2-8-5 (826): the same holds for Invisible: gone until the end of the round after a rule removes it, but not after an attack', () => {
    const at = (): Table => field([], { H: archer(0, 0, { rules: ['fx.r2.vanish', 'fx.r2.strip-invisible'] }), B: foe(6, 0) }).start('H');
    const t = uses(uses(at(), 'fx.r2.vanish'), 'fx.r2.strip-invisible', 'H');
    expect(has(t, 'H', 'invisible')).toBe(false);
    const again = 'ability:fx.r2.vanish#act.go';
    if (t.no(again) === null) t.act(again);
    expect(has(t, 'H', 'invisible')).toBe(false);
    if (t.ask?.point === 'act') t.act('wait').end();
    expect(has(uses(t.round().start('H'), 'fx.r2.vanish'), 'H', 'invisible')).toBe(true);
    const u = uses(at(), 'fx.r2.vanish');
    plainShot(u);
    expect(has(u, 'H', 'invisible')).toBe(false);
    expect(has(uses(u, 'fx.r2.vanish'), 'H', 'invisible')).toBe(true);
  });
  it('rule.2-8-5 (826): a rule that removes only Hidden does not keep Invisible away', () => {
    const t = field(['.i'], { H: friend(0, 0, { ap: 3, hidden: true, rules: ['fx.r2.vanish', 'fx.r2.strip-hidden'] }), B: foe(6, 0) }).start('H');
    uses(t, 'fx.r2.strip-hidden', 'H');
    expect(t.no('hide')).toBeTruthy();
    expect(has(uses(t, 'fx.r2.vanish'), 'H', 'invisible')).toBe(true);
  });
});

/* --------------------------------------------------------------------- 2.9 */

describe('2.9 Terrain', () => {
  const fire = { roll: '1d6', type: 'fire' } as const;
  it('rule.2-9 (830): a feature has one type and any number of tags, and each works', () => {
    // Undergrowth (869): Cover Terrain, Difficult, and Natural. 2" to enter, and Cover for its occupant.
    const t = field([], { A: archer(0, 0), B: foe(5, 0) }, { paint: [{ cells: [[5, 0], [1, 0]], type: 1, tags: TAG.difficult | TAG.natural }] }).start('A');
    expect(cost(t, 1, 0)).toBe(2);
    worseShot(field([], { A: archer(0, 0), B: foe(5, 0) }, { paint: [{ cells: [[5, 0]], type: 1, tags: TAG.difficult | TAG.natural }] }).start('A'));
  });
  it('rule.2-9 (832): in play, an assignment changes only while a rule changes it', () => {
    const t = field([], { A: friend(0, 0, { ap: 3, rules: ['fx.r2.trail'] }), B: foe(12, 8) }).start('A');
    expect(cost(t, 1, 0)).toBe(1);
    uses(t, 'fx.r2.trail', { at: [2, 0] });
    expect(cost(t, 1, 0)).toBe(2);
    t.end().round().start('A');
    expect(cost(t, 1, 0)).toBe(1);
  });
  it('rule.2-9 (836): a combatant on several squares resolves one hazard once', () => {
    // A Large combatant steps from columns 0 and 1 to columns 1 and 2, and both rows of column 2 burn: one roll.
    const t = field([], { A: friend(0, 0, { ap: 3, sz: 2 }) }, { paint: [{ cells: [[2, 0], [2, 1]], tags: TAG.dangerous, hazard: fire }] }).start('A').dice([6, 4]).move(1, 0);
    expect(t.left).toBe(0);
    expect(t.u('A').hp).toBe(16);
  });
  it('rule.2-9 (836): and every tag of every square applies to them', () => {
    // Column 2 is Difficult in row 0 and Slippery in row 1: the step costs 2", and there is a DEX Check.
    const t = field([], { A: friend(0, 0, { ap: 3, sz: 2 }) }, { paint: [{ cells: [[2, 0]], tags: TAG.difficult }, { cells: [[2, 1]], tags: TAG.slippery }] }).start('A');
    expect(cost(t, 1, 0)).toBe(2);
    t.dice([20, 12]).move(1, 0);
    expect(t.left).toBe(0);
    expect(xy(t, 'A')).toEqual([1, 0]);
  });
});

describe('2.9.1 Terrain Types', () => {
  it('rule.2-9-1 (840): Open Terrain affects neither movement, Cover, nor LOS', () => {
    const t = field([], { A: archer(0, 0), B: foe(9, 0) }).start('A');
    expect([cost(t, 5, 0), cost(t, 6, 0), cost(t, 2, 2)]).toEqual([5, null, 3]);
    plainShot(t);
  });
  it('rule.2-9-1 (842): Cover Terrain may be entered at no extra cost, and cannot be seen across its depth', () => {
    const t = field(['.cc'], { A: archer(0, 0), B: foe(6, 0) }).start('A');
    expect([cost(t, 1, 0), cost(t, 2, 0)]).toEqual([1, 2]);
    expect(t.no('attack:0', 'B')).toBeTruthy();
    // At its edge, A sees out of it. The line leaves through A's own space, so B is Exposed.
    plainShot(t.move(2, 0));
  });
  it('rule.2-9-1 (844): Impassable Terrain cannot be entered, gives Cover, and does not block LOS', () => {
    const t = field(Array(12).fill('...i'), { A: archer(0, 0, { rules: [] }), B: foe(6, 0) }).start('A');
    expect(cost(t, 3, 0)).toBeNull();
    worseShot(t);
  });
  it('rule.2-9-1 (844): a combatant may Jump over it to a legal landing point', () => {
    // From (0, 0) over (1, 0) to (2, 0): two squares at 2" each (1411), with a DEX Check.
    const at = (): Table => field(Array(12).fill('.i'), { A: friend(0, 0, { ap: 3 }) }).start('A');
    expect([cost(at(), 1, 0), cost(at(), 2, 0), cost(at(), 3, 0)]).toEqual([null, 4, 5]);
    const t = at().dice([20, 12]).move(2, 0);
    expect(t.left).toBe(0);
    expect(xy(t, 'A')).toEqual([2, 0]);
  });
  it('rule.2-9-1 (846): Blocking Terrain cannot be entered, and it blocks LOS', () => {
    const t = field(Array(12).fill('.#'), { A: archer(0, 0), B: foe(6, 0) }).start('A');
    expect(cost(t, 1, 0)).toBeNull();
    expect(t.no('attack:0', 'B')).toBeTruthy();
  });
  it('rule.2-9-1 (848): a rule may block LOS through ground that can be walked on', () => {
    const t = uses(field([], { A: archer(0, 0, { rules: ['fx.r2.fog'] }), B: foe(9, 0) }).start('A'), 'fx.r2.fog', { at: [5, 0] });
    expect(t.no('attack:0', 'B')).toBeTruthy();
    expect(cost(t, 5, 0)).toBe(5);
  });
  it('rule.2-9-1 (852): the generator uses the standard assignments of the table', () => {
    // The rows of the table: features, type, and tags.
    const rows = readFileSync(join(import.meta.dirname, '../../../source/Heraldry_RC529.md'), 'utf8').split('\n').slice(855, 880).map((l) => l.split('|').slice(1, 4).map((x) => x.trim()));
    expect(rows[0][0]).toMatch(/^Roads, floors/);
    expect(rows[rows.length - 1][0]).toMatch(/^Stable upper surfaces/);
    const TYPE = ['**Open Terrain**', '**Cover Terrain**', '**Impassable Terrain**', '**Blocking Terrain**'], WORD: Record<string, string> = { difficult: 'Difficult Terrain', dangerous: 'Dangerous Terrain', slippery: 'Slippery Terrain', shallow: 'Shallow Water', deep: 'Deep Water', natural: 'Natural' };
    let n = 0;
    for (const id in KINDS) {
      const k = KINDS[id], row = rows.find((r) => r[0].toLowerCase().includes(k.row.toLowerCase()));
      if (k.line || !row) continue;
      n++;
      expect(row[1], id).toContain(TYPE[k.type]);
      // Natural follows its own definition (890), so a kind may add it: a boulder is unworked stone.
      for (const w in WORD) if (w !== 'natural' || row[2].includes('**Natural**')) expect(k.tags.includes(w as never), `${id}: ${w}`).toBe(row[2].includes(`**${WORD[w]}**`));
    }
    expect(n).toBeGreaterThan(40);
  });
  it('rule.2-9-1 (878): chasms and pits are Impassable, but provide no Cover', () => {
    const t = field(Array(12).fill('...o'), { A: archer(0, 0), B: foe(6, 0) }).start('A');
    expect(cost(t, 3, 0)).toBeNull();
    plainShot(t);
  });
  it('rule.2-9-1 (882): where features overlap, the most obstructive type counts, and every tag stays', () => {
    // Cover Terrain laid over Difficult ground: Cover for its occupant, and still 2" for a step.
    const t = uses(field(['.', '.....dd'], { A: archer(0, 1, { rules: ['fx.r2.grove'] }), B: foe(5, 1), K: friend(4, 0, { ap: 3 }) }).start('A'), 'fx.r2.grove', { at: [5, 1] });
    expect(t.no('attack:0', 'B')).toBeTruthy(); // the line crosses the squares in columns 3 and 4, which neither occupies
    t.end().start('K');
    expect(cost(t, 6, 1)).not.toBeNull();
    expect(cost(t, 5, 0)).toBe(1);
    expect(cost(t, 6, 1)! - cost(t, 6, 0)!).toBe(2);
  });
  it('rule.2-9-1 (884): a raised surface controls its own squares: on a platform, the ground is Open', () => {
    // A platform (880) on supports that are Impassable (876). Its top is entered and stood on, and gives no Cover to whoever stands at its edge.
    const t = field([], { A: archer(0, 0), B: foe(5, 0) }, { paint: [{ cells: [[5, 0]], type: 0, elev: 2, h: 2, name: 'Platform' }] }).start('A');
    expect(t.u('B').z).toBe(2);
    plainShot(t);
  });
});

describe('2.9.2 Terrain Tags', () => {
  it('rule.2-9-2 (888): a tag grants no Cover', () => {
    for (const ch of ['d', 'n', 's', '~', '=', 'x']) plainShot(field([`.....${ch}`], { A: archer(0, 0), B: foe(5, 0) }).start('A'));
    for (const ch of ['d', 'n', 's', '~', '=', 'x']) plainShot(field([`...${ch}`], { A: archer(0, 0), B: foe(5, 0) }).start('A'));
  });
  it('rule.2-9-2 (888): and takes none away', () => {
    for (const tags of [TAG.difficult, TAG.shallow | TAG.natural, TAG.slippery]) worseShot(field([], { A: archer(0, 0), B: foe(5, 0) }, { paint: [{ cells: [[5, 0]], type: 1, tags }] }).start('A'));
  });
  it('rule.2-9-2 (890): terrain that a rule creates is not Natural unless the rule says so', () => {
    // Somebody who ignores Difficult Terrain that is Natural (roots), but not rubble, and not what an ability made.
    const at = (ch: string): Table => field([`.${ch}`], { A: friend(0, 0, { ap: 3, rules: ['fx.r2.woodwise', 'fx.r2.trail'] }) }).start('A');
    expect(cost(at('n'), 1, 0)).toBe(1);
    expect(cost(at('d'), 1, 0)).toBe(2);
    expect(cost(uses(at('.'), 'fx.r2.trail', { at: [2, 0] }), 1, 0)).toBe(2);
  });
  it('rule.2-9-2 (897): the tags work in Cover Terrain as in Open Terrain', () => {
    const t = field([], { A: friend(0, 0, { ap: 3 }) }, { paint: [{ cells: [[1, 0]], type: 1, tags: TAG.difficult }, { cells: [[0, 1]], type: 1, tags: TAG.dangerous, hazard: { roll: '1d6', type: 'piercing' } }] }).start('A');
    expect(cost(t, 1, 0)).toBe(2);
    t.dice([6, 3]).move(0, 1);
    expect(t.left).toBe(0);
    expect(t.u('A').hp).toBe(17);
  });
});

describe('2.9.3 Difficult Terrain', () => {
  it('rule.2-9-3 (901): entering a square costs 2" straight and 3" on a diagonal', () => {
    const t = field(['.dddd', 'ddddd', 'ddddd'], { A: friend(0, 0, { ap: 3 }) }).start('A');
    // Speed 5": 2 and 4 straight, 3 diagonally, 3 + 2 = 5. A third straight square would be 6, and two diagonals too.
    expect([cost(t, 1, 0), cost(t, 2, 0), cost(t, 1, 1), cost(t, 2, 1)]).toEqual([2, 4, 3, 5]);
    expect([cost(t, 3, 0), cost(t, 2, 2)]).toEqual([null, null]);
  });
  it('rule.2-9-3 (901): it is the square entered that counts, so leaving it is free of the penalty', () => {
    const t = field(['d....'], { A: friend(0, 0, { ap: 3 }) }).start('A');
    expect([cost(t, 1, 0), cost(t, 5, 0)]).toEqual([1, 5]);
  });
  it('rule.2-9-3 (901): a Shift of 1" cannot pay for it', () => {
    const t = field(['.d'], { A: friend(0, 0, { ap: 3 }) }).start('A');
    expect(cost(t, 1, 0, 'shift')).toBeNull();
    expect(cost(t, 0, 1, 'shift')).toBe(1);
  });
  it('rule.2-9-3 (901): a Push spends 2" of its distance on it', () => {
    // Shoved 2" (1387): one square of Difficult Terrain, not two.
    const t = uses(field(['..ddd'], { A: friend(0, 0, { ap: 3, rules: ['fx.r2.shove'] }), B: foe(1, 0) }).start('A').dice(), 'fx.r2.shove', 'B');
    expect(xy(t, 'B')).toEqual([2, 0]);
  });
});

describe('2.9.4 Dangerous Terrain', () => {
  const fire = { roll: '1d6', type: 'fire' } as const, burning = (cells: [number, number][]): Patch => ({ cells, tags: TAG.dangerous, hazard: fire });
  const WALL = ['.', '##########'];
  it('rule.2-9-4 (905): whoever enters it suffers its hazard, and AV does not stop fire', () => {
    const t = field(WALL, { A: friend(0, 0, { ap: 3, av: 3 }) }, { paint: [burning([[2, 0]])] }).start('A').dice([6, 4]).move(2, 0);
    expect(t.left).toBe(0);
    expect(t.u('A').hp).toBe(16);
  });
  it('rule.2-9-4 (905): one feature is resolved once in a Move, however many of its squares are crossed', () => {
    const t = field(WALL, { A: friend(0, 0, { ap: 3 }) }, { paint: [burning(run(3, 0, 1))] }).start('A').dice([6, 4]).move(5, 0);
    expect(t.left).toBe(0);
    expect(t.u('A').hp).toBe(16);
    expect(xy(t, 'A')).toEqual([5, 0]);
  });
  it('rule.2-9-4 (905): two features are resolved once each', () => {
    const t = field(WALL, { A: friend(0, 0, { ap: 3 }) }, { paint: [burning([[1, 0]]), { cells: [[3, 0]], tags: TAG.dangerous, hazard: { roll: '1d6', type: 'acid' } }] }).start('A').dice([6, 4], [6, 2]).move(5, 0);
    expect(t.left).toBe(0);
    expect(t.u('A').hp).toBe(14);
  });
  it('rule.2-9-4 (905): the limit is for each movement, and ending a movement inside counts', () => {
    // The first Move enters. The second starts and ends inside: it counts again.
    const t = field(WALL, { A: friend(0, 0, { ap: 3 }) }, { paint: [burning(run(6, 0, 1))] }).start('A').dice([6, 4], [6, 3]).move(2, 0).move(5, 0);
    expect(t.left).toBe(0);
    expect(t.u('A').hp).toBe(13);
  });
  it('rule.2-9-4 (905): a Shift into it is a movement too', () => {
    const t = field(WALL, { A: friend(0, 0, { ap: 3 }) }, { paint: [burning([[1, 0]])] }).start('A').dice([6, 5]).shift(1, 0);
    expect(t.left).toBe(0);
    expect(t.u('A').hp).toBe(15);
  });
  it('rule.2-9-4 (905): forced movement into it, or across it, sets it off once', () => {
    const at = (cells: [number, number][]): Table => uses(field(WALL, { A: friend(0, 0, { ap: 3, rules: ['fx.r2.shove'] }), B: foe(1, 0) }, { paint: [burning(cells)] }).start('A').dice([6, 4]), 'fx.r2.shove', 'B');
    const into = at([[2, 0], [3, 0]]), across = at([[2, 0]]);
    for (const t of [into, across]) { expect(t.left).toBe(0); expect(xy(t, 'B')).toEqual([3, 0]); expect(t.u('B').hp).toBe(16); }
  });
  it('rule.2-9-4 (905): a combatant that Jumps over it does not enter it', () => {
    // A chasm on both sides of the fire makes the Jump the only way: three squares to land would be 6", so the fire is one square of a wall that is jumped.
    const t = field(['.', '##########'], { A: friend(0, 0, { ap: 3, spd: 6 }) }, { paint: [{ cells: [[1, 0]], type: 2, tags: TAG.pit | TAG.dangerous, elev: -4, hazard: fire }] }).start('A').dice([20, 12]).move(2, 0);
    expect(t.left).toBe(0);
    expect(t.u('A').hp).toBe(20);
  });
  it('rule.2-9-4 (905): a hazard may call for a Check instead', () => {
    const gas: Patch = { cells: [[1, 0]], tags: TAG.dangerous, hazard: { rule: 'fx.r2.gas#on.0.do', name: 'Gas' } };
    const pass = field(WALL, { A: friend(0, 0, { ap: 3 }) }, { paint: [gas] }).start('A').dice([20, 12]).move(1, 0);
    expect([pass.left, pass.u('A').hp]).toEqual([0, 20]);
    const fail = field(WALL, { A: friend(0, 0, { ap: 3 }) }, { paint: [gas] }).start('A').dice([20, 11], [6, 4]).move(1, 0);
    expect([fail.left, fail.u('A').hp]).toEqual([0, 16]);
  });
  it('rule.2-9-4 (907): a scenario\'s hazard beats the default of the table', () => {
    const t = field(WALL, { A: friend(0, 0, { ap: 3 }) }, { paint: [{ cells: [[1, 0]], tags: TAG.dangerous, hazard: { roll: '2d4', type: 'fire' }, name: 'Lava' }] }).start('A').dice([4, 3], [4, 2]).move(1, 0);
    expect(t.left).toBe(0);
    expect(t.u('A').hp).toBe(15);
  });
});

describe('2.9.5 Slippery Terrain', () => {
  const LANE = (row: string): string[] => [row, '################'];
  it('rule.2-9-5 (913): the first time in an activation takes one DEX Check, and later squares and Moves take none', () => {
    const t = field(LANE('..ssssssss'), { A: friend(0, 0, { ap: 3 }) }).start('A').dice([20, 12]).move(5, 0).move(9, 0);
    expect(t.left).toBe(0);
    expect(xy(t, 'A')).toEqual([9, 0]);
    expect(has(t, 'A', 'prone')).toBe(false);
  });
  it('rule.2-9-5 (913): the next activation takes a new one', () => {
    const t = field(LANE('..ssssssss'), { A: friend(0, 0, { ap: 3 }) }).start('A').dice([20, 12]).move(5, 0).end().start('A').dice([20, 12]).move(7, 0);
    expect(t.left).toBe(0);
    expect(xy(t, 'A')).toEqual([7, 0]);
  });
  it('rule.2-9-5 (913, 915): on a failure the mover falls Prone, stops, and slides 2" the way they were going', () => {
    // The first Slippery square is column 2. Movement ends there, and the Slide goes on to column 4, short of the 5 that was declared.
    const t = field(LANE('..ssssssss'), { A: friend(0, 0, { ap: 3 }) }).start('A').dice([20, 11]).move(5, 0);
    expect(t.left).toBe(0);
    expect(has(t, 'A', 'prone')).toBe(true);
    expect(xy(t, 'A')).toEqual([4, 0]);
    expect(t.u('A').ap).toBe(2);
  });
  it('rule.2-9-5 (915): the Slide stops at the last legal position', () => {
    const t = field(LANE('..ss#sssss'), { A: friend(0, 0, { ap: 3 }) }).start('A').dice([20, 5]).move(3, 0);
    expect(xy(t, 'A')).toEqual([3, 0]);
    expect(t.u('A').hp).toBe(20); // a Collision deals no damage by itself (1371)
  });
  it('rule.2-9-5 (915): on a diagonal, 2" is one square of 1.5"', () => {
    const cells = Array.from({ length: 64 }, (_, i): [number, number] => [2 + (i % 8), 2 + Math.floor(i / 8)]);
    const t = field([], { A: friend(1, 1, { ap: 3 }) }, { paint: [{ cells, tags: TAG.slippery }] }).start('A').dice([20, 5]).move(4, 4, [2, 2], [3, 3]);
    expect(xy(t, 'A')).toEqual([3, 3]);
  });
  it('rule.2-9-5 (913): forced movement onto it takes no Check', () => {
    const t = uses(field(LANE('..sssss'), { A: friend(0, 0, { ap: 3, rules: ['fx.r2.shove'] }), B: foe(1, 0) }).start('A').dice(), 'fx.r2.shove', 'B');
    expect(xy(t, 'B')).toEqual([3, 0]);
    expect(has(t, 'B', 'prone')).toBe(false);
  });
  it('rule.2-9-5 (913): a Shift is voluntary movement, and takes the Check', () => {
    const t = field(LANE('.sssss'), { A: friend(0, 0, { ap: 3 }) }).start('A').dice([20, 11]).shift(1, 0);
    expect(t.left).toBe(0);
    expect(xy(t, 'A')).toEqual([3, 0]);
  });
  it('rule.2-9-5 (915): Trip gives no direction of travel, so the controller of the Trip chooses it', () => {
    // Quarterstaff (3679) has Trip. A Check with Disadvantage (1741): the lower of 15 and 12 passes.
    const t = field(['ssssss', 'ssssss', 'ssssss', 'ssssss'], { A: { plain: [0, 0, 0, 0], rec: { items: [{ e: 'wpn.quarterstaff', q: 1 }] }, xy: [0, 0] }, B: foe(1, 0) }).start('A').dice([20, 15], [20, 12]);
    t.stop = true;
    t.act('trip:0', 'B');
    expect(has(t, 'B', 'prone')).toBe(true);
    expect(t.ask?.side).toBe(0);
    expect(t.ask?.point).not.toBe('act');
    const south = t.ask!.options.find((o) => /\bsouth\b/i.test(o.label));
    expect(south, JSON.stringify(t.ask!.options)).toBeTruthy();
    t.answer(south!.id);
    expect(xy(t, 'B')).toEqual([1, 2]);
  });
  it('rule.2-9-5 (915): with no controller, Random Direction decides, and a direction without a legal Slide is rerolled', () => {
    // In the north-west corner. 1 is North, off the battlefield: rerolled. 3 is East (11088).
    const t = field(['ssssss', 'ssssss', 'ssssss'], { B: friend(0, 0) }).dice([8, 1], [8, 3]).run((g) => { addCond(g, g.s.units[0], 'prone', { by: -1 }); });
    expect(t.left).toBe(0);
    expect(xy(t, 'B')).toEqual([2, 0]);
  });
  it('rule.2-9-5 (915): and if no direction allows a Slide, nothing is rolled', () => {
    const t = field(['s#', '##'], { B: friend(0, 0) }).dice().run((g) => { addCond(g, g.s.units[0], 'prone', { by: -1 }); });
    expect(has(t, 'B', 'prone')).toBe(true);
    expect(xy(t, 'B')).toEqual([0, 0]);
  });
  it('rule.2-9-5 (917): a Slide off a ledge ends in a fall, and that fall does not slide again', () => {
    // An icy ledge 3" high on columns 0 to 3, and ice below it. The Check fails on column 2. The Slide takes column 3, and then the edge.
    // A fall of 3" costs 2 HP (1419). The landing is icy and leaves A Prone, but there is no second Slide.
    const paint: Patch[] = [{ cells: run(2, 0, 0), elev: 3 }, { cells: run(2, 0, 2), elev: 3, tags: TAG.slippery }, { cells: run(8, 0, 4), tags: TAG.slippery }];
    const t = field(LANE('.'), { A: friend(0, 0, { ap: 3 }) }, { paint }).start('A').dice([20, 5]).move(3, 0);
    expect(t.left).toBe(0);
    expect(t.u('A').hp).toBe(18);
    expect(has(t, 'A', 'prone')).toBe(true);
    expect([...xy(t, 'A'), t.u('A').z]).toEqual([4, 0, 0]);
  });
  it('rule.2-9-5 (915): a fall onto ice from elsewhere does slide, the way the combatant was pushed', () => {
    // Pushed off a dry ledge 3" high: 2 HP, Prone on the ice at column 4, and then 2" further.
    const paint: Patch[] = [{ cells: run(4, 0, 0), elev: 3 }, { cells: run(8, 0, 4), tags: TAG.slippery }];
    const t = uses(field(LANE('.'), { A: friend(2, 0, { ap: 3, rules: ['fx.r2.shove'] }), B: foe(3, 0) }, { paint }).start('A').dice(), 'fx.r2.shove', 'B');
    expect(t.u('B').hp).toBe(18);
    expect(has(t, 'B', 'prone')).toBe(true);
    expect(xy(t, 'B')).toEqual([6, 0]);
  });
});

describe('2.9.6 Shallow Water', () => {
  it('rule.2-9-6 (921): it may be waded, and it is Difficult Terrain', () => {
    const t = field(['.~~~', '####'], { A: friend(0, 0, { ap: 3 }) }).start('A');
    expect([cost(t, 1, 0), cost(t, 2, 0), cost(t, 3, 0)]).toEqual([2, 4, null]);
    expect(xy(t.move(2, 0), 'A')).toEqual([2, 0]);
  });
  it('rule.2-9-6 (921): unless a Swim speed or Amphibious says otherwise', () => {
    const at = (rule: string): Table => field(['.~~~~~~~~~', '##########'], { A: friend(0, 0, { ap: 3, rules: [rule] }) }).start('A');
    const s = at('fx.r2.swim8');
    expect([cost(s, 1, 0, 'swim'), cost(s, 8, 0, 'swim'), cost(s, 9, 0, 'swim')]).toEqual([1, 8, null]);
    expect(xy(go(s, 'swim', 8, 0), 'A')).toEqual([8, 0]);
    const a = at('fx.r2.amphibious');
    expect([cost(a, 1, 0), cost(a, 5, 0), cost(a, 6, 0)]).toEqual([1, 5, null]);
  });
  it('rule.2-9-6 (921): it grants no Cover by itself, and reeds in it are Cover Terrain with the tag', () => {
    plainShot(field(['.....~'], { A: archer(0, 0), B: foe(5, 0) }).start('A'));
    const t = field([], { A: archer(0, 0), B: foe(5, 0) }, { paint: [{ cells: [[5, 0], [0, 1]], type: 1, tags: TAG.shallow | TAG.natural }] }).start('A');
    expect(cost(t, 0, 1)).toBe(2);
    worseShot(t);
  });
  it('rule.2-9-6 (921): wading is not swimming: a wader attacks normally and can fall Prone', () => {
    const t = field(['~'], { A: archer(0, 0), B: foe(5, 0) }).start('A');
    plainShot(t);
    t.run((g) => { addCond(g, g.s.units[0], 'prone', { by: -1 }); });
    expect(has(t, 'A', 'prone')).toBe(true);
  });
});

describe('2.9.7 Deep Water', () => {
  const sword = (x: number, y: number, more: Partial<P> = {}): P => ({ plain: [3, 0, 0, 0], rec: { items: [{ e: 'wpn.longsword', q: 1 }] }, xy: [x, y], ...more });
  it('rule.2-9-7 (925, 927): a swimmer pays 2" for each 1", and stays at the same elevation', () => {
    const t = field(['.===', '####'], { A: friend(0, 0, { ap: 3 }) }).start('A');
    expect([cost(t, 1, 0), cost(t, 2, 0), cost(t, 3, 0)]).toEqual([2, 4, null]);
    t.move(2, 0);
    expect([...xy(t, 'A'), t.u('A').z]).toEqual([2, 0, 0]);
  });
  it('rule.2-9-7 (927): a swimmer cannot be Prone', () => {
    const t = field(['.='], { A: { plain: [0, 0, 0, 0], rec: { items: [{ e: 'wpn.quarterstaff', q: 1 }] }, xy: [0, 0] }, B: foe(1, 0) });
    t.run((g) => { addCond(g, g.s.units[1], 'prone', { by: 0 }); });
    expect(has(t, 'B', 'prone')).toBe(false);
    t.start('A');
    if (t.no('trip:0', 'B') === null) t.dice([20, 15], [20, 14]).act('trip:0', 'B');
    expect(has(t, 'B', 'prone')).toBe(false);
  });
  it('rule.2-9-7 (927): so a Prone combatant who moves into it is no longer Prone', () => {
    const t = field(['.='], { A: friend(0, 0, { ap: 3, cond: { prone: true } }) }).start('A').move(1, 0);
    expect(has(t, 'A', 'prone')).toBe(false);
  });
  it('rule.2-9-7 (927): the attack damage rolls of a swimmer have Disadvantage, in melee and at range', () => {
    // Longsword in two hands (3653): the lower of 7 and 4, and STR 3, is 7.
    expect(hurt(field(['='], { A: sword(0, 0), B: foe(1, 0) }).start('A'), 'B', 10, [7, 4])).toBe(7);
    worseShot(field(['='], { A: archer(0, 0), B: foe(5, 0) }).start('A'));
  });
  it('rule.2-9-7 (927): it is the swimmer who is hindered, not whoever attacks them', () => {
    expect(hurt(field(['.='], { A: sword(0, 0), B: foe(1, 0) }).start('A'), 'B', 10, [7])).toBe(10);
  });
  it('rule.2-9-7 (927): a damaging Power is not an attack, so its dice are rolled normally', () => {
    // Arcane Dart (5470): 10 + INT 2 passes, and one d4.
    const t = field(['='], { A: { plain: [0, 0, 2, 0], rec: { powers: ['pow.arcane.arcane-dart'] }, xy: [0, 0] }, B: foe(5, 0) }).start('A').dice([20, 10], [4, 3]).act('power:pow.arcane.arcane-dart', 'B');
    expect(t.left).toBe(0);
    expect(t.u('B').hp).toBe(17);
  });
  it('rule.2-9-7 (927): STR and DEX Checks have Disadvantage, and SPI Checks do not', () => {
    const t = field(['='], { A: friend(0, 0, { ap: 3, rules: ['fx.r2.heave'] }) }).start('A').dice([20, 15], [20, 8]).act('ability:fx.r2.heave#act.str');
    expect([t.left, t.u('A').thp]).toEqual([0, 0]);
    t.dice([20, 15]).act('ability:fx.r2.heave#act.spi');
    expect([t.left, t.u('A').thp]).toEqual([0, 5]);
    // Dodge is a DEX Check (1657): of 15 and 8, the 8 counts, and 7 damage stands.
    const d = field(['.....='], { A: archer(0, 0), B: foe(5, 0, { ap: 3 }) }).start('A').say('react.dodge').dice([6, 5], [20, 15], [20, 8]).act('attack:0', 'B');
    expect([d.left, d.u('B').hp, d.u('B').ap]).toEqual([0, 13, 2]);
  });
  it('rule.2-9-7 (929): a Swim speed is used in full, without any Disadvantage', () => {
    const t = field(['==========', '##########'], { A: sword(0, 0, { rules: ['fx.r2.swim8', 'fx.r2.heave'] }), B: foe(9, 0) }).start('A');
    expect([cost(t, 1, 0, 'swim'), cost(t, 8, 0, 'swim')]).toEqual([1, 8]);
    go(t, 'swim', 8, 0);
    expect(hurt(t, 'B', 10, [7])).toBe(10);
    t.dice([20, 12]).act('ability:fx.r2.heave#act.str');
    expect(t.left).toBe(0);
  });
});

describe('2.9.7 Deep Water and Amphibious', () => {
  it('rule.2-9-7 (931): Amphibious: full Speed, and no Disadvantage caused by swimming', () => {
    // The Special Ability (7723), here on a Hero: 7 + STR 3 = 10 with one die, and a STR Check with one die.
    const a: P = { plain: [3, 0, 0, 0], rec: { items: [{ e: 'wpn.longsword', q: 1 }] }, rules: ['fx.r2.amphibious', 'fx.r2.heave'], xy: [0, 0] };
    const t = field(['==========', '##########'], { A: a, B: foe(6, 0) }).start('A');
    expect([cost(t, 1, 0), cost(t, 5, 0)]).toEqual([1, 5]);
    expect(hurt(t.move(5, 0), 'B', 10, [7])).toBe(10);
    t.dice([20, 9]).act('ability:fx.r2.heave#act.str');
    expect([t.left, t.u('A').thp]).toEqual([0, 5]);
  });
});

describe('2.9.8 Terrain and Other Rules', () => {
  const sword: Partial<P> = { plain: [3, 0, 0, 0], rec: { items: [{ e: 'wpn.longsword', q: 1 }] } };
  const corner = (a: string, b: string): Table => field([`.${a}`, b], { A: friend(0, 0, { ...sword, ap: 3 }), B: foe(1, 1) }).start('A');
  it('rule.2-9-8 (935): without LOS, neighbours are neither adjacent nor Engaged', () => {
    // Two Blocking squares share the corner that the line touches (692).
    const t = corner('#', '#');
    expect(t.no('attack:0', 'B')).toBeTruthy();
    expect(legal.engaged(t.s, t.u('A'))).toBe(false);
    expect(t.no('hide')).toBeNull(); // not Engaged (1255), and outside every enemy's LOS (1250)
  });
  it('rule.2-9-8 (935): one Blocking square at the corner leaves LOS, and Impassable Terrain never matters', () => {
    for (const t of [corner('#', '.'), corner('i', 'i')]) {
      expect(legal.engaged(t.s, t.u('A'))).toBe(true);
      expect(hurt(t, 'B', 10, [7])).toBe(10);
    }
  });
  it('rule.2-9-8 (937): Fly ignores Impassable Terrain on the way, but cannot end on it', () => {
    const t = field(Array(12).fill('.i'), { A: friend(0, 0, { ap: 3, rules: ['fx.r2.fly6'] }) }).start('A');
    expect([cost(t, 1, 0, 'fly'), cost(t, 2, 0, 'fly'), cost(t, 6, 0, 'fly'), cost(t, 7, 0, 'fly')]).toEqual([null, 2, 6, null]);
    expect(xy(go(t.dice(), 'fly', 2, 0), 'A')).toEqual([2, 0]);
  });
  it('rule.2-9-8 (937): Fly does not ignore Blocking Terrain', () => {
    const t = field(Array(12).fill('.#'), { A: friend(0, 0, { ap: 3, rules: ['fx.r2.fly6'] }) }).start('A');
    expect(cost(t, 2, 0, 'fly')).toBeNull();
  });
  it('rule.2-9-8 (939): whoever stands on a stable upper surface has not entered the feature beneath it', () => {
    // The top of a low wall (876), 1" high, on which one can stand: a Climb of 2" and a STR Check (1393, 1395). The wall gives them no Cover.
    const t = field([], { A: archer(0, 0), B: foe(4, 0, { ap: 3 }) }, { paint: [{ cells: [[5, 0]], type: 0, tags: TAG.climbable, elev: 1, h: 1, name: 'Low wall' }] }).start('B').dice([20, 12]).move(5, 0);
    expect(t.left).toBe(0);
    expect([...xy(t, 'B'), t.u('B').z]).toEqual([5, 0, 1]);
    plainShot(t.end().start('A'));
  });
  it('rule.2-9-8 (941): created Cover Terrain does not replace Impassable or Blocking Terrain', () => {
    const at = (ch: string): Table => uses(field(Array(12).fill(`.....${ch}`), { A: archer(2, 0, { rules: ['fx.r2.grove'] }), B: foe(6, 0), K: friend(4, 0, { ap: 3 }) }).start('A'), 'fx.r2.grove', { at: [4, 1] });
    for (const ch of ['i', '#']) expect(cost(at(ch).end().start('K'), 5, 0), ch).toBeNull();
    // Over Open Terrain, and over Cover Terrain, it is Cover Terrain.
    for (const ch of ['.', 'c']) expect(cost(at(ch).end().start('K'), 5, 0), ch).toBe(1);
  });
});

describe('2.9.9 Elevation', () => {
  const spear = (x: number, y: number, e: string, more: Partial<P> = {}): P => ({ plain: [3, 0, 0, 0], rec: { items: [{ e, q: 1 }] }, xy: [x, y], ...more });
  it('rule.2-9-9 (947, 949): higher elevation begins at a difference of 2 levels', () => {
    plainShot(field(['1'], { A: archer(0, 0), B: foe(5, 0) }).start('A'));
    betterShot(field(['2'], { A: archer(0, 0), B: foe(5, 0) }).start('A'));
    plainShot(field(['3....2'], { A: archer(0, 0), B: foe(5, 0) }).start('A'));
    betterShot(field(['4....2'], { A: archer(0, 0), B: foe(5, 0) }).start('A'));
  });
  it('rule.2-9-9 (951): a feature described as raised stands 2" high unless a height is stated', () => {
    expect([KINDS.highground.h, KINDS.platform.h, KINDS.gallery.h]).toEqual([2, 2, 2]);
  });
  it('rule.2-9-9 (953): the lower combatant suffers nothing for attacking upward', () => {
    plainShot(field(['.....3'], { A: archer(0, 0), B: foe(5, 0) }).start('A'));
  });
  it('rule.2-9-9 (953): a melee attack with Reach from 2" above has Advantage too', () => {
    // Partisan (3672): the higher of 5 and 3 on 1d8, and STR 3.
    expect(hurt(field(['2'], { A: spear(0, 0, 'wpn.partisan'), B: foe(1, 0) }).start('A'), 'B', 8, [5, 3])).toBe(8);
  });
  it('rule.2-9-9 (953): a damaging Power is not an attack, and gains nothing from height', () => {
    const t = field(['3'], { A: { plain: [0, 0, 2, 0], rec: { powers: ['pow.arcane.arcane-dart'] }, xy: [0, 0] }, B: foe(5, 0) }).start('A').dice([20, 10], [4, 3]).act('power:pow.arcane.arcane-dart', 'B');
    expect([t.left, t.u('B').hp]).toEqual([0, 17]);
  });
  it('rule.2-9-9 (955, 963): height does not add to range', () => {
    const at = (x: number): Table => field(['4'], { A: archer(0, 0), B: foe(x, 0) }).start('A');
    betterShot(at(12));
    expect(at(13).no('attack:0', 'B')).toBeTruthy();
  });
  it('rule.2-9-9 (955): nor does it take away Cover: over a combatant in the way, Advantage and Disadvantage cancel', () => {
    plainShot(field(['3'], { A: archer(0, 0), M: foe(2, 0), B: foe(5, 0) }).start('A'));
  });
  it('rule.2-9-9 (955): nor does it change LOS: Blocking Terrain and the depth of Cover Terrain still hide the target', () => {
    const at = (row: string): string | null => field([row], { A: archer(0, 0), B: foe(5, 0) }).start('A').no('attack:0', 'B');
    expect(at('4')).toBeNull();
    expect(at('4..#')).toBeTruthy();
    expect(at('4..c')).toBeTruthy();
  });
  it('rule.2-9-9 (955, 963): an area reaches every elevation', () => {
    const t = field(['.....3'], { A: archer(0, 0, { rules: ['fx.r2.blast'] }), B: foe(5, 0) }).start('A').dice([6, 4]);
    uses(t, 'fx.r2.blast', { at: [4, 0] });
    expect([t.left, t.u('B').hp]).toEqual([0, 16]);
  });
  it('rule.2-9-9 (961): combatants are adjacent, and Engaged, at 1" of vertical separation, and not at 2"', () => {
    const at = (h: string): Table => field([h], { A: spear(0, 0, 'wpn.longsword'), B: foe(1, 0) }).start('A');
    const one = at('1'), two = at('2');
    expect(legal.engaged(one.s, one.u('A'))).toBe(true);
    expect(hurt(one, 'B', 10, [7])).toBe(10);
    expect(legal.engaged(two.s, two.u('A'))).toBe(false);
    expect(two.no('attack:0', 'B')).toBeTruthy();
  });
  it('rule.2-9-9 (961): Reach allows 2 squares and 2" of height, each by itself, and no more', () => {
    const at = (row: string, x: number, y: number): string | null => field([row], { A: spear(0, 0, 'wpn.partisan'), B: foe(x, y) }).start('A').no('attack:0', 'B');
    expect(at('2', 2, 2)).toBeNull(); // 2 squares diagonally, and 2" up
    expect(at('3', 1, 0)).toBeTruthy();
    expect(at('2', 3, 0)).toBeTruthy();
  });
});

/* -------------------------------------------------------------------- 2.10 */

describe('2.10 Luck Points', () => {
  /** Combatants who were asked about Luck, one list for each question. */
  const offers = (t: Table): number[][] => t.asked.filter((q) => q.point === 'luck').map((q) => q.options.filter((o) => o.cost?.luck).map((o) => o.u!));
  const SPEND = 'Spend Luck';
  it('rule.2-10 (969, 981): a Hero may reroll their own damage roll, and the new result stands even if it is worse', () => {
    const t = field([], { A: archer(0, 0, { luck: 1 }), B: foe(5, 0) }).start('A').say(SPEND).dice([6, 5], [6, 2]).act('attack:0', 'B');
    expect([t.left, t.u('B').hp, t.u('A').luck]).toEqual([0, 20 - 4, 0]);
  });
  it('rule.2-10 (969): it is offered after the roll is seen, and before anything follows from it', () => {
    const t = field([], { A: archer(0, 0, { luck: 1 }), B: foe(5, 0) }).start('A').dice([6, 5]);
    t.stop = true;
    t.act('attack:0', 'B');
    expect(t.ask?.point).toBe('luck');
    expect([t.left, t.u('B').hp]).toEqual([0, 20]);
    t.answer('no');
    expect([t.u('B').hp, t.u('A').luck]).toEqual([13, 1]);
  });
  it('rule.2-10 (969): a Hero may reroll a damage roll that directly affects them', () => {
    const t = field([], { A: archer(0, 0), B: foe(5, 0, { luck: 1 }) }).start('A').say(SPEND).dice([6, 5], [6, 3]).act('attack:0', 'B');
    expect([t.left, t.u('B').hp, t.u('B').luck]).toEqual([0, 15, 0]);
  });
  it('rule.2-10 (969): nobody else may: not an ally of the attacker, a bystander, or a Hero with no Luck', () => {
    const t = field([], { A: archer(0, 0), K: friend(0, 3, { luck: 2 }), D: foe(5, 3, { luck: 2 }), B: foe(5, 0) }).start('A').dice([6, 5]).act('attack:0', 'B');
    expect(offers(t)).toEqual([]);
    expect(t.u('B').hp).toBe(13);
  });
  it('rule.2-10 (969): only Heroes spend it: a Hireling\'s roll against a Monster offers it to nobody', () => {
    // Archer (hireling) against a Dire Wolf, with a lucky Hero beside them.
    const t = field([], { R: { hire: 'hire.archer', xy: [0, 0] }, K: friend(0, 2, { luck: 2 }), W: { m: 'mon.dire-wolf', xy: [5, 0] } }).start('R');
    const b = legal.actions(t.s, t.id('R')).find((x) => /^(attack|nat):/.test(x.id) && !x.no)!;
    t.act(b.id, 'W');
    expect(t.evs('damage.roll')).toHaveLength(1);
    expect(offers(t)).toEqual([]);
  });
  it('rule.2-10 (969): a Hero may reroll their own Check', () => {
    // Dodge (1657): 5 fails, and after the reroll 12 passes: no damage.
    const t = field([], { A: archer(0, 0), B: foe(5, 0, { ap: 3, luck: 1 }) }).start('A').say('react.dodge').dice([6, 5], [20, 5], [20, 12]);
    t.stop = true;
    t.act('attack:0', 'B');
    if (t.ask?.point === 'react') t.answer(t.ask.options.find((o) => o.id.includes('dodge'))!.id);
    expect(t.ask?.point).toBe('luck'); // the damage roll affects B as well: keep it
    t.answer('no');
    expect(t.ask?.point).toBe('luck');
    t.stop = false;
    t.answer(t.ask!.options.find((o) => o.cost?.luck)!.id);
    expect([t.left, t.u('B').hp, t.u('B').luck]).toEqual([0, 20, 0]);
  });
  it('rule.2-10 (969): that includes damage without an attacker: a hazard, and a Check that terrain demands', () => {
    // Burning ground: 5, and then 2 (905). Ice: 5 fails, and then 12 passes (913).
    const f = field(['.x'], { A: friend(0, 0, { ap: 3, luck: 1 }) }, { feature: { x: { hazard: { roll: '1d6', type: 'fire' } } } }).start('A').say(SPEND).dice([6, 5], [6, 2]).move(1, 0);
    expect([f.left, f.u('A').hp, f.u('A').luck]).toEqual([0, 18, 0]);
    const i = field(['.sss', '####'], { A: friend(0, 0, { ap: 3, luck: 1 }) }).start('A').say(SPEND).dice([20, 5], [20, 12]).move(3, 0);
    expect([i.left, has(i, 'A', 'prone'), xy(i, 'A'), i.u('A').luck]).toEqual([0, false, [3, 0], 0]);
  });
  it('rule.2-10 (969, 971): a Hero may reroll a Check that is made against them', () => {
    // Push (1731): a STR Check with Disadvantage. 13 succeeds, and B spends Luck: 4 fails, and B stays.
    const t = field([], { A: friend(0, 0, { ap: 3 }), B: foe(1, 0, { luck: 1 }) }).start('A').say(SPEND).dice([20, 15], [20, 13], [20, 18], [20, 4]).act('push', 'B');
    expect([t.left, t.u('B').luck]).toEqual([0, 0]);
    expect(xy(t, 'B')).toEqual([1, 0]);
  });
  it('rule.2-10 (971): a Casting Check whose Power would affect the Hero is made against them', () => {
    // Arcane Dart (5470): 15 + 2 succeeds. B rerolls it: 5 + 2 fails, and there is no damage roll.
    const t = field([], { A: { plain: [0, 0, 2, 0], rec: { powers: ['pow.arcane.arcane-dart'] }, xy: [0, 0] }, B: foe(5, 0, { luck: 1 }) }).start('A').say(SPEND).dice([20, 15], [20, 5]).act('power:pow.arcane.arcane-dart', 'B');
    expect([t.left, t.u('B').hp, t.u('B').luck]).toEqual([0, 20, 0]);
  });
  it('rule.2-10 (973): the reroll has the same Advantage or Disadvantage', () => {
    const worse = field(['.....c'], { A: archer(0, 0, { luck: 1 }), B: foe(5, 0) }).start('A').say(SPEND).dice([6, 5], [6, 2], [6, 5], [6, 4]).act('attack:0', 'B');
    expect([worse.left, worse.u('B').hp]).toEqual([0, 20 - 6]);
    const better = field(['2'], { A: archer(0, 0, { luck: 1 }), B: foe(5, 0) }).start('A').say(SPEND).dice([6, 2], [6, 3], [6, 5], [6, 4]).act('attack:0', 'B');
    expect([better.left, better.u('B').hp]).toEqual([0, 20 - 7]);
  });
  it('rule.2-10 (973): the whole damage roll is built again: Total Miss, Critical Hit, exploding dice, and total', () => {
    // A 1 is a Total Miss (1548). After the reroll a 6 is a Critical Hit that explodes for 3: 6 + 3 + 2 = 11.
    const up = field([], { A: archer(0, 0, { luck: 1 }), B: foe(5, 0) }).start('A').say(SPEND).dice([6, 1], [6, 6], [6, 3]).act('attack:0', 'B');
    expect([up.left, up.u('B').hp]).toEqual([0, 9]);
    // The other way round: B undoes a Critical Hit of 11, explosion and all, and takes 4 + 2 = 6. AV 3 counts again, because piercing ignores it only on a Critical Hit (1557).
    const down = field([], { A: archer(0, 0), B: foe(5, 0, { luck: 1, av: 3 }) }).start('A').say(SPEND).dice([6, 6], [6, 3], [6, 4]).act('attack:0', 'B');
    expect([down.left, down.u('B').hp]).toEqual([0, 17]);
    // And into a Total Miss, which ends the attack.
    const miss = field([], { A: archer(0, 0), B: foe(5, 0, { luck: 1 }) }).start('A').say(SPEND).dice([6, 5], [6, 1]).act('attack:0', 'B');
    expect([miss.left, miss.u('B').hp]).toEqual([0, 20]);
  });
  it('rule.2-10 (975): the new result of a shared roll applies to everyone it affects', () => {
    const t = field([], { A: archer(0, 0, { rules: ['fx.r2.blast'] }), B: foe(5, 0, { luck: 1 }), D: foe(5, 1), K: friend(4, 1) }).start('A').say(SPEND).dice([6, 5], [6, 2]);
    uses(t, 'fx.r2.blast', { at: [5, 0] });
    expect([t.left, t.u('B').hp, t.u('D').hp, t.u('K').hp]).toEqual([0, 18, 18, 18]);
  });
  it('rule.2-10 (977): the side that won Initiative decides first, and within a side the Heroes are offered together', () => {
    const at = (init: 0 | 1): number[][] => {
      const t = field([], { A: archer(0, 0, { luck: 1, rules: ['fx.r2.blast'] }), K: friend(4, 1, { luck: 1 }), B: foe(5, 0, { luck: 1 }), D: foe(5, 1, { luck: 1 }) }, { init }).start('A').dice([6, 5]);
      uses(t, 'fx.r2.blast', { at: [5, 0] });
      expect(t.left).toBe(0);
      return offers(t).map((x) => x.sort());
    };
    expect(at(0)).toEqual([[0, 1], [2, 3]]);
    expect(at(1)).toEqual([[2, 3], [0, 1]]);
  });
  it('rule.2-10 (977, 979): one roll is rerolled by Luck only once, by one Hero', () => {
    // A has 2 Luck, and so has B. After A's reroll nobody is asked again about this roll.
    const t = field([], { A: archer(0, 0, { luck: 2 }), B: foe(5, 0, { luck: 2 }) }).start('A').say(SPEND).dice([6, 2], [6, 5]).act('attack:0', 'B');
    expect(offers(t)).toEqual([[0]]);
    expect([t.left, t.u('A').luck, t.u('B').luck, t.u('B').hp]).toEqual([0, 1, 2, 13]);
  });
  it('rule.2-10 (969): it does not touch rolls that are neither a Check nor damage: the Injuries Roll and Armour Dice', () => {
    // B falls to 0 HP. The damage roll offers Luck once, and the Injuries Roll (1787) does not. Result 20: 5.8.1.
    const t = field([], { A: archer(0, 0), B: foe(5, 0, { hp: 3, luck: 2 }) }).start('A').dice([6, 5], [20, 20]).act('attack:0', 'B');
    expect(t.left).toBe(0);
    expect(offers(t)).toEqual([[1]]);
    // Chest armour rolls its AD (1607) after the one offer on the damage.
    const u = field([], { A: archer(0, 0), B: foe(5, 0, { luck: 2, plain: [5, 0, 0, 0], rec: { items: [{ e: 'arm.gambeson', q: 1 }] } }) }).start('A').act('attack:0', 'B');
    expect(offers(u)).toEqual([[1]]);
  });
  it('rule.2-10 (983): Luck starts each adventure at its maximum', () => {
    // A Hero is built anew for each adventure, and their record holds only the maximum.
    const t = field([], { A: friend(0, 0, { rec: { luckMax: 2 } }), B: foe(5, 0) });
    expect([t.u('A').luck, t.u('A').luckMax]).toEqual([2, 2]);
  });
  it('rule.2-10 (985): the Example: an Explosion, one Hero from each side, and one reroll', () => {
    // 2d6: 2 and 3 make 5. The Initiative winner (side 0) declines. B spends 1: 4 and 5 make 9, which is worse, and stands for both.
    const t = field([], { K: friend(4, 0, { luck: 1 }), B: foe(5, 0, { luck: 2 }), Z: { plain: [0, 0, 0, 0], rules: ['fx.r2.explosion'], xy: [0, 0] } }, { init: 0 }).start('Z').dice([6, 2], [6, 3], [6, 4], [6, 5]);
    t.stop = true;
    uses(t, 'fx.r2.explosion', { at: [5, 0] });
    expect([t.ask?.point, t.ask?.side]).toEqual(['luck', 0]);
    t.answer('no');
    expect([t.ask?.point, t.ask?.side]).toEqual(['luck', 1]);
    t.answer(t.ask!.options.find((o) => o.cost?.luck)!.id);
    expect(t.ask?.point).toBe('act'); // no third question
    expect([t.left, t.u('K').hp, t.u('B').hp, t.u('K').luck, t.u('B').luck]).toEqual([0, 11, 11, 1, 1]);
  });
});
