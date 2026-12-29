// The audit of 2.8 to 2.10 of the rulebook, lines 756 to 986: what an ordinary test of Cover, light, Hidden, terrain, elevation, and Luck misses.
// Every expected result was worked out by hand from source/Heraldry_RC529.md. Numbers in comments are its lines.
import { beforeAll, describe, expect, it } from 'vitest';
import { darkness } from '../../src/board/objects.ts';
import { info } from '../../src/engine/cast.ts';
import { preview } from '../../src/engine/preview.ts';
import { stand } from '../../src/engine/setup.ts';
import { darkAt } from '../../src/engine/space.ts';
import { TAG, type CondName, type EffectFile, type Feature, type Op, type PathStep, type PowerSpec, type RuleSpec, type SizeCode, type TargetSpec, type Uid } from '../../src/engine/types.ts';
import { addCond, attacksOf } from '../../src/engine/unit.ts';
import { C, invariants, legal, ready, table, type On, type Table, type TableOpts, type Who } from '../kit.ts';

/* ------------------------------------------------------------ small effects */

const spot = (label: string, shape: TargetSpec['shape']): TargetSpec => ({ t: 'area', shape, range: 30, hits: 'any', label });
const FAR: TargetSpec = { t: 'unit', who: 'any', range: 24, los: false, unseen: true } as TargetSpec;
type Preview = ReturnType<typeof preview>;
const one = (name: string, target: TargetSpec[], doing: Op[], harmful = false): RuleSpec =>
  ({ name, acts: [{ id: 'go', name, cost: { ap: 0 }, ...(target.length ? { target } : {}), harmful, do: doing }] });
const LAB: EffectFile = {
  batch: 'audit-rules-2-lab', source: '756-986',
  rules: {
    'a2.lamp': { name: 'Lamp', mods: [{ q: 'light', v: 3 }] },
    'a2.dark12': { name: 'Darkvision', mods: [{ q: 'darkvision', v: 12 }] },
    'a2.no-cover': { name: 'True sight', mods: [{ q: 'ignoreCover' }] },
    'a2.see-invisible': { name: 'See Invisible', mods: [{ q: 'seeInvisible' }] },
    // As 2877 prints it: "Weapon attacks you make while Hidden deal +3 damage and ignore Cover."
    'a2.heart': { name: 'Heartseeker', mods: [{ q: 'dmg', v: 3, if: 'atk.weapon && atk.hiddenAtStart' }, { q: 'ignoreCover', if: 'atk.weapon && atk.hiddenAtStart' }] },
    // As 4767 prints it, on the weapon itself: only attacks with this weapon ignore Cover.
    'wpn.longbow': { name: 'Stormcaller', mods: [{ q: 'ignoreCover' }] },
    'a2.steady': { name: 'Steady', mods: [{ q: 'dmgAdv', if: 'atk.attack', once: 'round' }] },
    'a2.shaky': { name: 'Shaky', mods: [{ q: 'checkDis', once: 'round' }] },
    'a2.sure': { name: 'Sure', mods: [{ q: 'checkAdv', once: 'round' }] },
    'a2.steadfast': { name: 'Steadfast', mods: [{ q: 'check', v: 3, once: 'round' }] },
    'a2.swim8': { name: 'Swim', mods: [{ q: 'swim', v: 8 }] },
    'a2.fly6': { name: 'Fly', mods: [{ q: 'fly', v: 6 }] },
    'a2.woodwise': { name: 'Woodwise', mods: [{ q: 'ignoreTerrain', v: 'natural' }] },
    // Areas.
    'a2.gloom': one('Gloom', [spot('Gloom', { rect: [1, 2] })], [{ op: 'zone', at: 'area', rule: { name: 'Gloom' }, dark: 'normal', until: 'roundEnd' }]),
    'a2.fog': one('Fog', [spot('Fog', { rect: [1, 2] })], [{ op: 'zone', at: 'area', rule: { name: 'Fog' }, cover: true, until: 'roundEnd' }]),
    'a2.murk': one('Murk', [spot('Murk', { burst: 2 })], [{ op: 'zone', at: 'area', rule: { name: 'Murk' }, dark: 'magical', until: 'roundEnd' }]),
    'a2.grove': one('Grove', [spot('Grove', { burst: 2 })], [{ op: 'zone', at: 'area', rule: { name: 'Grove' }, terrain: { type: 1 }, until: 'roundEnd' }]),
    'a2.sandstorm': one('Sandstorm', [], [{ op: 'zone', at: 'self', shape: { aura: 2 }, rule: { name: 'Sandstorm' }, cover: true, until: 'roundEnd' }]),
    'a2.blast': one('Blast', [spot('Blast', { burst: 2 })], [{ op: 'damage', to: 'area', roll: '1d6', type: 'fire' }], true),
    // Movement and conditions that one combatant forces on another.
    'a2.shove2': one('Shove', [FAR], [{ op: 'push', to: 't0', d: 2 }], true),
    'a2.shove3': one('Shove', [FAR], [{ op: 'push', to: 't0', d: 3 }], true),
    'a2.drag': one('Drag', [FAR], [{ op: 'pull', to: 't0', d: 2 }], true),
    'a2.wave': one('Wave', [FAR], [{ op: 'push', to: 't0', d: 1 }, { op: 'cond', to: 't0', c: 'prone' }], true),
    'a2.blink': one('Blink', [FAR], [{ op: 'teleport', who: 't0', d: 3 }]),
    'a2.waltz': one('Waltz', [FAR], [{ op: 'shift', who: 't0', d: 2 }]),
    'a2.lull': one('Lull', [FAR], [{ op: 'cond', to: 't0', c: 'sleeping' }], true),
    'a2.bare': one('Bare', [FAR], [{ op: 'uncond', to: 't0', c: ['hidden', 'invisible'] }]),
    'a2.fade': one('Fade', [], [{ op: 'cond', to: 'self', c: 'invisible' }]),
    'a2.strike': one('Strike', [FAR], [{ op: 'damage', to: 't0', roll: '30', type: 'arcane', ignoreAv: true, noDodge: true }], true),
    'a2.venom': one('Venom', [FAR], [{ op: 'cond', to: 't0', c: 'poisoned', d: 6 }], true),
    'a2.heave': { name: 'Heave', acts: [{ id: 'go', name: 'Heave', cost: { ap: 0 }, do: [{ op: 'check', who: 'self', ab: 'STR', pass: [{ op: 'thp', to: 'self', n: 5 }] }] }] },
    'a2.lance': { name: 'Lance', mods: [{ q: 'ignoreCover', if: 'atk.power' }] },
    // A blessing in dice, as 11468 prints it: "+1d4 to one d20 roll".
    'a2.attuned': { name: 'Attuned', mods: [{ q: 'check', v: '1d4' }] },
    // One damage roll for each target.
    'a2.shards': one('Shards', [spot('Shards', { burst: 2 })], [{ op: 'damage', to: 'area', roll: '1d6', type: 'fire', sep: true }], true),
    'a2.reveal': one('Reveal', [FAR], [{ op: 'uncond', to: 't0', c: 'hidden' }]),
    'a2.tester': one('Tester', [spot('Tester', { burst: 1 })], [{ op: 'zone', at: 'area', rule: { name: 'Tester', on: [{ at: 'enters', who: 'any', do: [{ op: 'check', who: 'it', ab: 'DEX', fail: [{ op: 'cond', to: 'it', c: 'prone' }] }] }] }, until: 'roundEnd' }]),
    'a2.snare': one('Snare', [spot('Snare', { burst: 1 })], [{ op: 'zone', at: 'area', rule: { name: 'Snare', on: [{ at: 'enters', who: 'any', if: 'it.monster', do: [{ op: 'halt', who: 'it' }] }] }, until: 'roundEnd' }]),
    // Whoever is hit falls: a stand-in for any rider that knocks a mover down.
    'a2.blindsight': { name: 'Blindsight', mods: [{ q: 'blindsight', v: 9 }] },
    'a2.brand': one('Brand', [FAR], [{ op: 'grant', to: 't0', rule: 'a2.lamp', until: 'roundEnd' }], true),
    'a2.gas': { name: 'Gas', on: [{ at: 'actStart', if: 'false', do: [{ op: 'check', who: 'self', ab: 'STR', terrain: true, against: 'hazard', fail: [{ op: 'damage', to: 'self', roll: '1d6', type: 'poison' }] }] }] },
    'a2.fell': { name: 'Fell', on: [{ at: 'attackDamaged', do: [{ op: 'cond', to: 'tgt', c: 'prone' }] }] },
  },
};
const DART: Record<string, PowerSpec> = {
  'pow.arcane.arcane-dart': { target: [{ t: 'unit', who: 'any', range: 12 }], do: [{ op: 'damage', to: 't0', roll: '1d4', type: 'arcane' }] } as PowerSpec,
};
const WATER: Record<string, RuleSpec> = {
  'sa.swim': { mods: [{ q: 'swim', v: "v('x')" }] },
  'sa.amphibious': { mods: [{ q: 'ignoreTerrain', v: 'water' }] },
};
beforeAll(async () => {
  await ready();
  const was = C.problems.length;
  C.load(LAB);
  for (const p in DART) if (!C.powers.has(p)) C.addPower(p, DART[p]);
  // The abilities of swimming Monsters (7767 and 7723) come with the batch of the universal abilities. Until they are there, these stand in.
  for (const id in WATER) if (!C.rules.has(id)) C.load({ batch: 'audit-rules-2-water', source: '7723, 7767', rules: { [id]: WATER[id] } });
  expect(C.problems.slice(was)).toEqual([]);
});

/* ------------------------------------------------------------------- tools */

type P = Who & { xy: [number, number]; sz?: SizeCode };
interface Patch { cells: [number, number][]; type?: 0 | 1 | 2 | 3; tags?: number; elev?: number; hazard?: Feature['hazard'] }
interface Opt extends Omit<TableOpts, 'rows' | 'who'> { paint?: Patch[]; init?: 0 | 1 }
/** Terrain in rows, extra features in `paint`, and combatants by column and row, so that they may stand in terrain. */
function field(rows: string[], who: Record<string, P>, o: Opt = {}): Table {
  const bare = Object.fromEntries(Object.entries(who).map(([k, { cond: _c, hidden: _h, xy: _x, sz: _s, ...w }]) => [k, w]));
  const { paint = [], init = 0, ...opts } = o;
  const t = table({ rows: rows.length ? rows : ['.'], who: bare, ...opts });
  t.set((s) => {
    s.init = init;
    const m = { ...s.map, type: s.map.type.slice(), tags: s.map.tags.slice(), elev: s.map.elev.slice(), feat: s.map.feat.slice(), features: [...s.map.features] };
    for (const p of paint) {
      const f = m.features.length, cells = p.cells.map(([x, y]) => y * m.w + x);
      m.features.push({ id: `painted-${f}`, name: `Feature ${f}`, type: p.type ?? 0, tags: p.tags ?? 0, cells, ...(p.hazard ? { hazard: p.hazard } : {}) });
      for (const c of cells) { m.type[c] = p.type ?? 0; m.tags[c] = p.tags ?? 0; m.elev[c] = p.elev ?? 0; m.feat[c] = f; }
    }
    s.map = m;
  });
  t.set((s) => { for (const k in who) { const u = s.units[t.id(k)]; if (who[k].sz !== undefined) u.sz = who[k].sz!; stand(s, u, who[k].xy[1] * s.map.w + who[k].xy[0]); } });
  if (Object.values(who).some((w) => w.cond || w.hidden)) t.run((g) => {
    for (const k in who) { const u = g.s.units[t.id(k)]; for (const c in who[k].cond ?? {}) addCond(g, u, c as CondName, { calm: true }); if (who[k].hidden) addCond(g, u, 'hidden'); }
  });
  t.ev = []; t.asked = [];
  return t;
}
/** Squares from (x, y), w wide and h high. */
const box = (x: number, y: number, w: number, h = 1): [number, number][] => Array.from({ length: w * h }, (_, i) => [x + (i % w), y + Math.floor(i / w)]);
const FIRE = { roll: '1d6', type: 'fire' } as const, ACID = { roll: '1d6', type: 'acid' } as const;
const fire = (cells: [number, number][]): Patch => ({ cells, tags: TAG.dangerous, hazard: FIRE });
const acid = (cells: [number, number][]): Patch => ({ cells, tags: TAG.dangerous, hazard: ACID });
const ice = (cells: [number, number][]): Patch => ({ cells, tags: TAG.slippery });
const deep = (cells: [number, number][]): Patch => ({ cells, tags: TAG.deep | TAG.natural });
const at = (t: Table, who: string): [number, number] => { const u = t.u(who); return [u.sq % t.s.map.w, Math.floor(u.sq / t.s.map.w)]; };
const has = (t: Table, who: string | Uid, c: CondName): boolean => t.u(who).cond.some((x) => x.c === c);
const uses = (t: Table, rule: string, ...on: On[]): Table => t.act(`ability:${rule}#act.go`, ...on);
const go = (t: Table, mode: 'walk' | 'fly' | 'swim', x: number, y: number): Table => {
  const p = legal.path(t.s, t.s.active, mode, t.sq(x, y));
  if (!p) throw new Error(`No ${mode} to ${x}, ${y}`);
  return t.decide({ n: t.ask!.n, act: { k: 'move', mode, path: p.path as PathStep[] } });
};
const cost = (t: Table, x: number, y: number, mode: 'walk' | 'fly' | 'swim' | 'shift' = 'walk'): number | null => { const c = legal.moves(t.s, t.s.active, mode).cost[t.sq(x, y)]; return c < 0 ? null : c / 2; };
/** HP that one attack costs its target. The faces are the base dice in order: one for a normal roll, two for Advantage or Disadvantage. */
const hurt = (t: Table, on: string, d: number, faces: number[], button = 'attack:0'): number => {
  const was = t.u(on).hp;
  t.dice(...faces.map((f): [number, number] => [d, f])).act(button, on);
  expect(t.left, 'dice that nobody rolled').toBe(0);
  return was - t.u(on).hp;
};
/** One attack of a combatant who has no buttons, such as a Monster. Gives the mode of its base dice: names of what gave Advantage and Disadvantage. */
const strikes = (t: Table, who: string, on: string[], how: 'melee' | 'ranged', x: Record<string, unknown> = {}): { adv: string[]; dis: string[] } => {
  const k = attacksOf(t.s, t.u(who)).find((a) => a.how === how);
  if (!k) throw new Error(`${who} has no ${how} attack`);
  t.ev = [];
  t.run((g) => { g.push('attack', { u: t.id(who), w: k.w, ...(k.nat ? { nat: k.nat } : {}), how, t: on.map((o) => t.id(o)), ...x }); });
  const r = t.evs('damage.roll')[0] as any;
  expect(r, 'the attack rolled').toBeTruthy();
  return { adv: r.adv, dis: r.dis };
};
/** What the d20 of the last Check was modified by. */
const checked = (t: Table): { adv: string[]; dis: string[]; d: number[] } => { const l = t.evs('check'), e = l[l.length - 1] as any; expect(e, 'a Check').toBeTruthy(); return { adv: e.adv, dis: e.dis, d: e.d }; };

// The Shortbow deals 1d6 piercing (3693), and DEX is added once. With DEX 2, a retained 5 is 7 damage. A 1 is a Total Miss and a 6 a Critical
// Hit (1547, 1549), so neither is used without need. A bare Hero has 20 HP, no AV, and 0 AP here, so that nobody reacts.
const archer = (x: number, y: number, more: Partial<P> = {}): P => ({ plain: [0, 2, 0, 0], rec: { items: [{ e: 'wpn.shortbow', q: 1 }] }, xy: [x, y], ...more });
const armed = (e: string, x: number, y: number, more: Partial<P> = {}): P => ({ plain: [0, 0, 0, 0], rec: { items: [{ e, q: 1 }] }, xy: [x, y], ...more });
const foe = (x: number, y: number, more: Partial<P> = {}): P => ({ plain: [0, 0, 0, 0], side: 1, ap: 0, xy: [x, y], ...more });
const friend = (x: number, y: number, more: Partial<P> = {}): P => ({ plain: [0, 0, 0, 0], ap: 0, xy: [x, y], ...more });
/** One die: neither Advantage nor Disadvantage, or both. */
const plainShot = (t: Table, on = 'B'): void => { expect(hurt(t, on, 6, [5])).toBe(5 + 2); };
/** Two dice, and the higher is ignored (535). */
const worseShot = (t: Table, on = 'B'): void => { expect(hurt(t, on, 6, [5, 3])).toBe(3 + 2); };
const KO: Partial<P> = { hp: 0, cond: { knockedOut: true, prone: true } };

/* --------------------------------------------------------------------- 2.8 */

describe('2.8 Cover, Light, Hidden, and Visibility', () => {
  it('rule.2-8 (764): with Cover from the one enemy that has LOS, an enemy behind a wall inside the Hide distance does not prevent Hide (owner, section 5)', () => {
    // A stands in Cover. F has LOS from 8" away. B is 2" away, with a wall between: no LOS, and only an enemy with LOS prevents it (1251 as corrected).
    const rows = ['c#......'];
    const both = field(rows, { A: friend(0, 0, { ap: 3 }), B: foe(2, 0), F: foe(0, 8) }).start('A');
    expect(both.no('hide')).toBeNull();
    // Without B it is legal, and without F as well: outside the LOS of every enemy, distance does not matter (1250).
    expect(field(rows, { A: friend(0, 0, { ap: 3 }), F: foe(0, 8) }).start('A').no('hide')).toBeNull();
    expect(field(rows, { A: friend(0, 0, { ap: 3 }), B: foe(2, 0) }).start('A').no('hide')).toBeNull();
  });
  it('rule.2-8 (764, 1916): a clear view partway through an enemy\'s Move does not end Hidden, and a clear view at its end does', () => {
    // A wall along row 1 with a gap at column 5, and A behind the gap. B walks along row 4 past it.
    const at4 = (x: number): Table => field(['.........', '#####.####'], { A: friend(5, 0, { hidden: true }), B: foe(3, 4, { ap: 3 }) }).start('B').move(x, 4);
    expect(has(at4(7), 'A', 'hidden')).toBe(true);
    expect(has(at4(5), 'A', 'hidden')).toBe(false);
  });
  it('rule.2-8 (766): an area that hits a Hidden combatant for damage ends Hidden, and one that it Dodges does not', () => {
    // 1903: they take damage. Dodge (1658): 11 + 0 fails, and 12 passes. The Dodge is declared first, and resolved after the damage dice (1536, 1537).
    const t = (d20: number): Table => { const x = field(['.....c'], { A: archer(0, 0, { rules: ['a2.blast'] }), B: foe(5, 0, { hidden: true, ap: 3 }) }).start('A').say('react.dodge').dice([6, 4], [20, d20]); return uses(x, 'a2.blast', { at: [5, 0] }); };
    expect(has(t(11), 'B', 'hidden')).toBe(false);
    const ok = t(12);
    expect([has(ok, 'B', 'hidden'), ok.u('B').hp]).toEqual([true, 20]);
  });

  it('rule.2-8-1 (770): when a scenario turns the state from Darkness to Light, Cover and Hidden go with it at once', () => {
    const dark = { dark: true }, who = (): Record<string, P> => ({ A: archer(0, 0, { ap: 3 }), B: foe(6, 0, { hidden: true, ap: 3 }) });
    const t = field([], who(), dark).start('A');
    expect(t.no('attack:0', 'B')).not.toBeNull();
    t.set((s) => { s.scen.lit = 1; });
    t.act('wait');
    expect(has(t, 'B', 'hidden')).toBe(false);
    plainShot(t);
  });

  it('rule.2-8-2 (781): a Knocked Out carrier still lights the ground around them', () => {
    // A Light Source is measured from its carrier (781). Nothing puts it out when they fall.
    const t = field([], { A: archer(0, 0), B: foe(6, 0), K: friend(6, 2, { ...KO, rules: ['a2.lamp'] }) }, { dark: true }).start('A');
    plainShot(t);
  });
  it('rule.2-8-2 (781, 785): a Light Source that somebody picks up shines from them, and they cannot Hide', () => {
    // A brazier or lamp on the board, now carried by B. Aura 3" from B lights D, and B cannot be Hidden (785).
    const held = (t: Table): Table => t.set((s) => { const o = { id: s.objs.length, kind: 'light', key: 'lamp', name: 'Lamp', sq: -1, held: t.id('B'), acts: [], x: { r: 3 } }; s.objs.push(o as never); s.units[t.id('B')].carry.push(o.id); });
    const lit = held(field([], { A: archer(0, 0), B: foe(6, 0), D: foe(7, 1) }, { dark: true }).start('A'));
    plainShot(lit, 'D');
    const hides = held(field(['......c'], { A: archer(0, 0), B: foe(6, 0, { ap: 3 }) }).start('B'));
    expect(hides.no('hide')).not.toBeNull();
  });
  it('rule.2-8-2 (783): light in one square of a Large target is enough, because the pair with the least Cover counts', () => {
    // B stands on columns 6 and 7. The lamp at column 10 lights column 7 and not column 6 (Aura 3").
    const t = field([], { A: archer(0, 0), B: foe(6, 0, { sz: 2 }), L: friend(10, 0, { rules: ['a2.lamp'] }) }, { dark: true }).start('A');
    plainShot(t);
  });
  it('rule.2-8-2 (783): the board paints Darkness where the rules have it: a carried lamp, a lamp on the ground, and Magical Darkness that light removes', () => {
    const t = field([], { L: friend(2, 2, { rules: ['a2.lamp'] }) }, { dark: true }).set((s) => {
      s.objs.push({ id: s.objs.length, kind: 'light', key: 'lamp', name: 'Lamp', sq: 12, held: -1, acts: [], x: { r: 3 } } as never);
      s.zones.push({ id: s.nextId++, r: '', own: -1, side: -1, name: 'Gloom', dark: 'magical', cells: [2, 3, 4, 5, 6, 7, 8], until: { t: 'roundEnd', r: 9 } } as never);
    });
    const d = darkness(t.s);
    // The lamp of L reaches 3" and lights columns 0 to 4 of the first row (2.24" at most), and the one at column 12 columns 9 to 15.
    expect([d.cells.length > 0, d.magical]).toEqual([true, [5, 6, 7, 8]]);
    for (let q = 0; q < t.s.map.w * t.s.map.h; q++) expect(d.magical.includes(q) ? 2 : d.cells.includes(q) ? 1 : 0).toBe(darkAt(t.s, q));
    expect([2, 9, 12, 15, 16].map((q) => d.cells.includes(q))).toEqual([false, false, false, false, true]);
  });
  it('rule.2-8-2 (785): a combatant whom an enemy turns into a Light Source is Hidden no longer', () => {
    // As Ashmoth Dust does (4342), or Oil of Light on the weapon they hold (4196).
    const t = field(['.....c'], { A: friend(0, 0, { ap: 3, rules: ['a2.brand'] }), B: foe(5, 0, { hidden: true, ap: 3 }) }).start('A');
    expect(has(t, 'B', 'hidden')).toBe(true);
    uses(t, 'a2.brand', 'B');
    expect(has(t, 'B', 'hidden')).toBe(false);
    expect(t.end().start('B').no('hide')).not.toBeNull();
  });

  it('rule.2-8-2 (781, 783): a Large carrier lights 3" from each of its squares, whoever it is, and not 4"', () => {
    // The Monster stands on columns 4 and 5. Column 8 is 3" from column 5, and column 9 is 4" away.
    const t = field([], { A: archer(0, 5), M: { m: 'mon.skeleton-warrior', sz: 2, xy: [4, 0], rules: ['a2.lamp'] }, B: foe(8, 0), D: foe(9, 1) }, { dark: true }).start('A');
    plainShot(t, 'B');
    worseShot(t, 'D');
  });

  it('rule.2-8-3 (791, 608): a Large target with one row of squares in Darkness and one in the open is shot without Cover', () => {
    // The area covers column 5 only, which is the nearer one. Column 6 is lit, in LOS, and in range: that pair grants no Cover, so it is used (608, 806).
    // Fog that provides Cover works that way, and Darkness provides Cover "as described in 2.8.4" (791).
    for (const area of ['a2.fog', 'a2.gloom']) {
      const t = field([], { A: archer(0, 0, { rules: [area] }), B: foe(5, 0, { sz: 2 }) }).start('A');
      uses(t, area, { at: [5, 0] });
      plainShot(t);
    }
  });
  it('rule.2-8-3 (791, 1910): the same Large combatant cannot stay Hidden on the dark half of its space', () => {
    // "An enemy has LOS to them and they do not have Cover from that enemy" (1910).
    const t = field([], { A: archer(0, 0, { rules: ['a2.gloom'] }), B: foe(5, 0, { sz: 2, ap: 3 }) }).start('A');
    uses(t, 'a2.gloom', { at: [5, 0] }).end().start('B');
    expect(t.no('hide')).not.toBeNull();
  });
  it('rule.2-8-3 (791): an adjacent enemy finds no Cover in it, on a diagonal and beside a Large target too', () => {
    plainShot(field([], { A: archer(4, 2), B: foe(5, 1) }, { dark: true }).start('A'));
    plainShot(field([], { A: archer(4, 2), B: foe(5, 0, { sz: 2 }) }, { dark: true }).start('A'));
    // 2" away it is there again.
    worseShot(field([], { A: archer(3, 2), B: foe(5, 1) }, { dark: true }).start('A'));
  });
  it('rule.2-8-3 (793): Magical Darkness inside a dark battlefield still stops ordinary Darkvision', () => {
    const t = field([], { A: archer(0, 0, { rules: ['a2.murk', 'a2.dark12'] }), B: foe(8, 0), D: foe(5, 6) }, { dark: true }).start('A');
    uses(t, 'a2.murk', { at: [8, 0] });
    plainShot(t, 'D');
    worseShot(t, 'B');
  });
  it('rule.2-8-3 (791, 7726): Blindsight (9") ignores the Cover of Darkness within 9", and not beyond', () => {
    const shot = (x: number): Table => field([], { A: archer(0, 0, { rules: ['a2.blindsight'] }), B: foe(x, 0) }, { dark: true }).start('A');
    plainShot(shot(8));
    worseShot(shot(11));
  });

  it('rule.2-8-3 (791, 961): in Darkness an enemy in the next square but 2" higher is not adjacent, and has Cover', () => {
    // Adjacent needs a vertical separation of 1" or less (469). The archer below gains nothing from the height.
    const shot = (elev: number): Table => field([], { A: archer(4, 0), B: foe(5, 0) }, { dark: true, paint: [{ cells: box(5, 0, 1), elev }] }).start('A');
    plainShot(shot(1));
    worseShot(shot(2));
  });
  it('rule.2-8-3 (791, 793): the Cover of Darkness holds against a Monster too, and its Darkvision ends at its range', () => {
    const shot = (x: number, rules: string[] = []): string[] => strikes(field([], { S: { m: 'mon.skeleton-archer', xy: [0, 0], rules }, B: friend(x, 0) }, { dark: true }).free(), 'S', ['B'], 'ranged').dis;
    expect(shot(6)).toHaveLength(1);
    expect(shot(12, ['a2.dark12'])).toEqual([]);
    expect(shot(13, ['a2.dark12'])).toHaveLength(1);
  });

  it('rule.2-8-4 (803): a body gives Cover when its Size is the same or larger, for every pair of Sizes', () => {
    for (const mid of [0, 1, 2, 3] as const) for (const end of [0, 1, 2, 3] as const) {
      const t = field([], { A: archer(0, 1), M: friend(3, 1, { sz: mid }), B: foe(8, 1, { sz: end }) }).start('A').dice([6, 5], [6, 3], [6, 5]);
      t.act('attack:0', 'B');
      const r = t.evs('damage.roll')[0] as any;
      expect(r.dis, `Size ${mid} in front of Size ${end}`).toEqual(mid >= end ? ['Cover'] : []);
    }
  });
  it('rule.2-8-4 (803): any combatant counts: a Summon, a Hireling, a Monster, and a Hidden one', () => {
    for (const [name, m] of Object.entries({ summon: { m: 'mon.summon.dire-wolf', side: 0 }, hireling: { hire: 'hire.archer' }, monster: { m: 'mon.skeleton-warrior' }, hidden: { plain: [0, 0, 0, 0], ap: 0, hidden: true } } as Record<string, Partial<P>>)) {
      const t = field([], { A: archer(0, 0), M: { ...m, xy: [3, 0] } as P, B: foe(6, 0) }).start('A');
      const r = strikes(t.free(), 'A', ['B'], 'ranged');
      expect(r.dis, name).toEqual(['Cover']);
    }
  });
  it('rule.2-8-4 (806, 608): a Large archer shoots from the square that gives no Cover', () => {
    // M stands on row 0, between A's upper squares and B on row 1. The lower squares of A see B past M: row 1 to row 1.
    plainShot(field([], { A: archer(0, 0, { sz: 2 }), M: friend(4, 0), B: foe(8, 1) }).start('A'));
    // Two bodies on both rows: every pair crosses one.
    worseShot(field([], { A: archer(0, 0, { sz: 2 }), M: friend(4, 0), N: friend(4, 1), B: foe(8, 1) }).start('A'));
  });
  it('rule.2-8-4 (801): an area that provides Cover and moves with a combatant gives it to its occupants', () => {
    // Sandstorm Dance (13855): an Aura centred on its user that provides Cover. B bears it, and D stands inside. E is outside.
    const t = field([], { A: archer(0, 0, { ap: 3 }), B: foe(6, 0, { ap: 3, rules: ['a2.sandstorm'] }), D: foe(7, 1), E: foe(5, 8) }).start('B');
    uses(t, 'a2.sandstorm').end().start('A');
    worseShot(t, 'B');
    worseShot(t.end().start('A'), 'D');
    plainShot(t.end().start('A'), 'E');
  });
  it('rule.2-8-4 (812, R-219): whoever ignores Cover ignores the Cover of Darkness too, with a low wall in the way or without', () => {
    // R-219, as the owner settled it: "ignore Cover" ignores the Cover that Darkness provides as well.
    const eyes = { rules: ['a2.no-cover'] };
    plainShot(field(['...i'], { A: archer(0, 0, eyes), B: foe(6, 0) }).start('A'));
    plainShot(field([], { A: archer(0, 0, eyes), B: foe(6, 0) }, { dark: true }).start('A'));
    plainShot(field(['...i'], { A: archer(0, 0, eyes), B: foe(6, 0) }, { dark: true }).start('A'));
  });
  it('rule.2-8-4 (812): a weapon whose attacks ignore Cover does so, and other weapons do not', () => {
    // Longbow (3694): 1d8, and DEX 3 is added. It has the rule of the Stormcaller Composite Bow (4767) here.
    const bow = field(['...i'], { A: { ...armed('wpn.longbow', 0, 0), plain: [2, 3, 0, 0] }, B: foe(6, 0) }).start('A');
    expect(hurt(bow, 'B', 8, [5])).toBe(5 + 3);
  });
  it('rule.2-8-4 (812): a rule that ignores Cover for some attacks only is asked with the attack', () => {
    // Heartseeker (2877): from Hidden, +3 damage, and no Cover. Advantage from Hidden (1898): 5 and 3, and 5 is kept: 5 + 2 + 3.
    const t = field(['...i'], { A: archer(0, 0, { hidden: true, rules: ['a2.heart'] }), B: foe(6, 0) }).start('A');
    expect(hurt(t, 'B', 6, [5, 3])).toBe(5 + 2 + 3);
  });
  it('rule.2-8-4 (812): and so is one that ignores Cover for Powers only, in the Casting Check and in the damage dice', () => {
    // As Spell Lance (5640), Powers print "Ignore Cover". 13 + 2 passes with one d20, and one d4 shows 3.
    const t = field(['.....c'], { A: { plain: [0, 0, 2, 0], rec: { powers: ['pow.arcane.arcane-dart'] }, xy: [0, 0], rules: ['a2.lance'] }, B: foe(5, 0) }).start('A').dice([20, 13], [4, 3]).act('power:pow.arcane.arcane-dart', 'B');
    expect([t.left, t.u('B').hp]).toEqual([0, 17]);
  });
  it('rule.2-8-4 (812): the preview of such an attack or Power shows no Cover, and the preview of any other one does', () => {
    const dart = (rules: string[]): Preview => preview(field(['.....c'], { A: { plain: [0, 0, 2, 0], rec: { powers: ['pow.arcane.arcane-dart'] }, xy: [0, 0], rules }, B: foe(5, 0) }).start('A').s, 0, { k: 'power', p: 'pow.arcane.arcane-dart', sel: [{ u: [1] }] } as never);
    const shot = (rules: string[]): Preview => preview(field(['...i'], { A: archer(0, 0, { hidden: true, rules }), B: foe(6, 0) }).start('A').s, 0, { k: 'attack', w: 0, t: [1], how: 'ranged' } as never);
    const covered = (p: Preview): boolean[] => [!!p.odds[0].cover, p.notes.some((n) => n.includes('Cover'))];
    expect([covered(dart(['a2.lance'])), covered(dart([]))]).toEqual([[false, false], [true, true]]);
    expect([covered(shot(['a2.heart'])), covered(shot([]))]).toEqual([[false, false], [true, true]]);
  });
  it('rule.2-8-4 (816): ranged attacks of Monsters and Hirelings have Disadvantage against Cover as well', () => {
    const t = field(['.....c'], { S: { m: 'mon.skeleton-archer', xy: [0, 0] }, H: { hire: 'hire.archer', ap: 3, xy: [0, 2] }, B: foe(5, 0) }).free();
    expect(strikes(t, 'S', ['B'], 'ranged').dis).toEqual(['Cover']);
    // The Archer's Steady Shot (15575): the first ranged attack that it resolves each round ignores Cover, and the next one does not.
    expect(strikes(t, 'H', ['B'], 'ranged').dis).toEqual([]);
    expect(strikes(t, 'H', ['B'], 'ranged').dis).toEqual(['Cover']);
  });
  it('rule.2-8-4 (808): Advantage from Hidden and Disadvantage from four kinds of Cover cancel out', () => {
    // 537: any number of each makes a normal roll. In Darkness, behind a low wall, behind a body, and in Cover Terrain.
    const t = field(['.i...c'], { A: archer(0, 0, { hidden: true }), M: friend(3, 0), B: foe(5, 0) }, { dark: true }).start('A');
    expect(has(t, 'A', 'hidden')).toBe(true);
    plainShot(t);
  });

  it('rule.2-8-4 (816): a harmful Reaction Power has Disadvantage on its Casting Check and on its damage when whoever it answers has Cover', () => {
    // Synaptic Backlash (7248): Range 12", and the combatant who attacked suffers 1d6 + INT. A stands on Cover Terrain, 5" away. The profile gets
    // the printed Range here. The test after this one takes it from the data.
    const id = 'pow.psychic.synaptic-backlash', x = info(id) as { range?: unknown }, was = x.range, own = C.powers.get(id);
    C.powers.delete(id);
    C.addPower(id, { id, react: { on: 'declare', protects: 'none', if: 'atk.harmful && same(tgt, self)', commit: 'damaged', after: true }, do: [{ op: 'damage', to: 'by', roll: '1d6 + INT', type: 'psychic' }] } as PowerSpec);
    x.range = 12;
    try {
      const shot = (map: string[], ...d: [number, number][]): Table =>
        field(map, { A: archer(0, 0), B: { plain: [0, 0, 2, 0], side: 1, ap: 1, nrg: 9, rec: { powers: [id] }, xy: [5, 0] } }).start('A').say(id).dice([6, 3], ...d).act('attack:0', 'B');
      // In the open: 15 + 2 passes, and 5 + 2 is 7 damage. In Cover: 15 and 14 pass, and of 5 and 3 the 3 counts: 5 damage.
      const open = shot([], [20, 15], [6, 5]), behind = shot(['c'], [20, 15], [20, 14], [6, 5], [6, 3]);
      expect([open.left, open.u('A').hp]).toEqual([0, 20 - 7]);
      expect([behind.left, behind.u('A').hp]).toEqual([0, 20 - 5]);
    } finally { if (was === undefined) delete x.range; else x.range = was; C.powers.delete(id); if (own) C.powers.set(id, own); }
  });

  it('rule.2-8-4 (816): the printed Range of a Reaction Power reaches the engine, so Cover counts against it without any help', () => {
    // 6131: Range 18". 6424 and 7248: Range 12". The Shadow Ward before 6424 prints "Self", and has none to meet Cover with.
    expect(['pow.divine.rebuke-the-profane', 'pow.sorcery.spiteful-reprisal', 'pow.psychic.synaptic-backlash'].map((p) => (info(p) as { range?: number }).range)).toEqual([18, 12, 12]);
    const id = 'pow.psychic.synaptic-backlash', own = C.powers.get(id);
    C.powers.delete(id);
    C.addPower(id, { id, react: { on: 'declare', protects: 'none', if: 'atk.harmful && same(tgt, self)', commit: 'damaged', after: true }, do: [{ op: 'damage', to: 'by', roll: '1d6 + INT', type: 'psychic' }] } as PowerSpec);
    try {
      const shot = (map: string[], ...d: [number, number][]): Table =>
        field(map, { A: archer(0, 0), B: { plain: [0, 0, 2, 0], side: 1, ap: 1, nrg: 9, rec: { powers: [id] }, xy: [5, 0] } }).start('A').say(id).dice([6, 3], ...d).act('attack:0', 'B');
      // 9 + 2 is 11 and fails: in Cover the second d20 decides, and in the open there is none. 5 and 2: the 2 counts, + 2 is 4.
      const open = shot([], [20, 15], [6, 5]), fails = shot(['c'], [20, 15], [20, 9]), hits = shot(['c'], [20, 10], [20, 18], [6, 5], [6, 2]);
      expect([open, fails, hits].map((t) => [t.left, t.u('A').hp])).toEqual([[0, 20 - 7], [0, 20], [0, 20 - 4]]);
    } finally { C.powers.delete(id); if (own) C.powers.set(id, own); }
  });

  it('rule.2-8-5 (824): with both conditions, the combatant is still Hidden for every other rule: a talent for attacks "while Hidden" applies', () => {
    // Heartseeker (2877). The attack has no Advantage, because the Hidden benefit of 5.9 waits (824): one die, 5 + 2, and + 3 for the talent.
    const t = field([], { A: archer(0, 0, { cond: { hidden: true, invisible: true }, rules: ['a2.heart'] }), B: foe(5, 0) }).start('A');
    expect(hurt(t, 'B', 6, [5])).toBe(5 + 2 + 3);
  });
  it('rule.2-8-5 (824): and Hidden still ends in the open, while Invisible stays', () => {
    // 1910: an enemy with LOS, and no Cover. Invisible does not depend on Cover (1934).
    const t = field([], { A: friend(0, 0, { ap: 3, cond: { hidden: true, invisible: true } }), B: foe(6, 0) }).start('A').act('wait');
    expect([has(t, 'A', 'hidden'), has(t, 'A', 'invisible')]).toEqual([false, true]);
  });
  it('rule.2-8-5 (826): whoever a Monster finds with Search cannot Hide again until the end of the round', () => {
    // 7674: "On a failure, that enemy loses Hidden." The rule names the condition and takes it away, as Spot does. H holds Cover from the Goblin, 4" away.
    const at = (d20: number): Table => field(['....c'], { W: { m: 'mon.goblin', xy: [0, 0] }, H: friend(4, 0, { ap: 3, hidden: true }) }).dice([20, d20]).start('W').start('H');
    const found = at(5), kept = at(15);
    expect([has(found, 'H', 'hidden'), has(kept, 'H', 'hidden')]).toEqual([false, true]);
    expect(found.no('hide')).toBeTruthy();
    expect(found.act('wait').end().round().start('H').no('hide')).toBeNull();
  });
  it('rule.2-8-5 (826): a condition that a rule has taken away can be regained in the next round, each by itself', () => {
    const t = field(['.....c'], { A: friend(0, 0, { ap: 3, rules: ['a2.bare'] }), B: foe(5, 0, { ap: 3, rules: ['a2.fade'], cond: { invisible: true }, hidden: true }) }).start('A').say('any');
    uses(t, 'a2.bare', 'B');
    expect([has(t, 'B', 'hidden'), has(t, 'B', 'invisible')]).toEqual([false, false]);
    t.end().start('B');
    expect(t.no('hide')).not.toBeNull();
    uses(t, 'a2.fade');
    expect(has(t, 'B', 'invisible')).toBe(false);
    t.end().round().start('B');
    expect(t.no('hide')).toBeNull();
    uses(t, 'a2.fade');
    expect(has(t, 'B', 'invisible')).toBe(true);
  });
  it('rule.2-8-5 (826): a rule that would remove Hidden from somebody who is not Hidden has removed nothing, so they may Hide', () => {
    // "Cannot regain the removed condition": here there was none to remove.
    const t = field(['.....c'], { A: friend(0, 0, { ap: 3, rules: ['a2.reveal'] }), B: foe(5, 0, { ap: 3 }) }).start('A');
    uses(t, 'a2.reveal', 'B').end().start('B');
    expect(t.no('hide')).toBeNull();
  });
  it('rule.2-8-5 (824): a harmful Power cannot choose an Invisible and Hidden enemy 2" away, and can choose it when adjacent', () => {
    const cast = (x: number): string | null => field([], { A: { plain: [0, 0, 2, 0], rec: { powers: ['pow.arcane.arcane-dart'] }, xy: [0, 0] }, B: foe(x, 0, { cond: { hidden: true, invisible: true } }) }).start('A').no('power:pow.arcane.arcane-dart', 'B');
    expect(cast(2)).not.toBeNull();
    expect(cast(1)).toBeNull();
  });
});

/* --------------------------------------------------------------------- 2.9 */

describe('2.9 Terrain', () => {
  it('rule.2-9 (836): a Large combatant that enters two features in one step resolves each of them once', () => {
    // Fire on row 0 and acid on row 1, from column 2. A walks from column 0 to 3: 4 fire and 3 acid.
    const t = field([], { A: friend(0, 0, { ap: 3, sz: 2 }) }, { paint: [fire(box(2, 0, 4)), acid(box(2, 1, 4))] }).start('A').dice([6, 4], [6, 3]).move(3, 0);
    expect([t.left, t.u('A').hp]).toEqual([0, 20 - 7]);
  });
  it('rule.2-9 (836): and so does one that is pushed into them, or teleported there', () => {
    const paint = (): Patch[] => [fire(box(4, 0, 4)), acid(box(4, 1, 4))];
    const p = field([], { A: friend(1, 0, { ap: 3, rules: ['a2.shove3'] }), B: foe(2, 0, { sz: 2 }) }, { paint: paint() }).start('A').dice([6, 4], [6, 3]);
    uses(p, 'a2.shove3', 'B');
    expect([p.left, p.u('B').hp]).toEqual([0, 20 - 7]);
    const q = field([], { A: friend(0, 5, { ap: 3, rules: ['a2.blink'] }), B: friend(1, 0, { sz: 2 }) }, { paint: paint() }).start('A').say('E1').dice([6, 4], [6, 3]);
    uses(q, 'a2.blink', 'B');
    expect([q.left, at(q, 'B'), q.u('B').hp]).toEqual([0, [4, 0], 20 - 7]);
  });
  it('rule.2-9 (836): and one that falls onto them', () => {
    // A ledge 3" high on columns 0 to 3. B is pushed off its edge, loses 2 HP to the fall (1419), and lands on fire and acid.
    const t = field([], { A: friend(1, 0, { ap: 3, rules: ['a2.shove3'] }), B: foe(2, 0, { sz: 2 }) }, { paint: [{ cells: box(0, 0, 4, 2), elev: 3 }, fire(box(4, 0, 4)), acid(box(4, 1, 4))] }).start('A').dice([6, 4], [6, 3]);
    uses(t, 'a2.shove3', 'B');
    expect(at(t, 'B')).toEqual([4, 0]);
    expect([t.left, t.u('B').hp]).toEqual([0, 20 - 2 - 7]);
  });

  it('rule.2-9 (836, 905, 1791): a Large Hero whom the first of two hazards Knocks Out has entered the second as well', () => {
    // One step enters fire (row 0) and acid (row 1). 2 HP: the fire of 3 Knocks them Out (Wound 1, and a Punctured Lung leaves them there), and the
    // acid is damage while Knocked Out (Wound 2). A push does the same.
    const paint = (): Patch[] => [fire(box(4, 0, 4)), acid(box(4, 1, 4))];
    const dice: [number, number][] = [[6, 3], [20, 4], [6, 3]];
    const t = field([], { A: friend(2, 0, { ap: 3, sz: 2, hp: 2 }) }, { paint: paint() }).start('A').dice(...dice).move(5, 0);
    expect([t.left, at(t, 'A'), t.u('A').wounds]).toEqual([0, [3, 0], 2]);
    const p = field([], { A: friend(1, 0, { ap: 3, rules: ['a2.shove2'] }), B: foe(2, 0, { sz: 2, hp: 2 }) }, { paint: paint() }).start('A').dice(...dice);
    uses(p, 'a2.shove2', 'B');
    expect([p.left, at(p, 'B'), p.u('B').wounds]).toEqual([0, [4, 0], 2]);
  });

  it('rule.2-9-1 (844): a Large combatant fits only where all of its squares may be entered', () => {
    // A gap of one square between two low walls, and a gap of two.
    const one1 = field(['...i', '...i', '....', '...i', '...i'], { A: friend(0, 1, { ap: 3, sz: 2, spd: 9 }) }).start('A');
    expect(cost(one1, 3, 2)).toBeNull();
    const two = field(['...i', '....', '....', '...i'], { A: friend(0, 1, { ap: 3, sz: 2, spd: 9 }) }).start('A');
    expect(cost(two, 3, 1)).toBe(3);
  });
  it('rule.2-9-1 (844, 846): a low wall gives a Huge target no Cover when one of its squares can be seen past the wall', () => {
    // The wall covers rows 0 and 1 of column 4. B fills rows 0 to 2. The line from (0, 2) to row 2 is clear.
    plainShot(field(['....i', '....i'], { A: archer(0, 2), B: foe(7, 0, { sz: 3 }) }).start('A'));
    // A high wall on all three rows stops LOS, although B is Huge.
    expect(field(['....#', '....#', '....#', '....#'], { A: archer(0, 2), B: foe(7, 0, { sz: 3 }) }).start('A').no('attack:0', 'B')).not.toBeNull();
  });

  it('rule.2-9-2 (836, 890): a trait for Natural terrain helps a Large combatant only with the Natural squares', () => {
    // Row 0 is natural mud, and row 1 structural rubble, both Difficult. Woodwise ignores the mud. The rubble still costs 2" (1343).
    const paint: Patch[] = [{ cells: box(2, 0, 3), tags: TAG.difficult | TAG.natural }, { cells: box(2, 1, 3), tags: TAG.difficult }];
    const t = field([], { A: friend(0, 0, { ap: 3, sz: 2, spd: 9, rules: ['a2.woodwise'] }), M: friend(1, 5) }, { paint }).start('A');
    expect(cost(t, 1, 0)).toBe(2);
    const mud = field([], { A: friend(0, 0, { ap: 3, sz: 2, spd: 9, rules: ['a2.woodwise'] }) }, { paint: [{ cells: box(2, 0, 3, 2), tags: TAG.difficult | TAG.natural }] }).start('A');
    expect(cost(mud, 1, 0)).toBe(1);
  });
  it('rule.2-9-2 (897): created Cover Terrain over ice and flames leaves both tags at work', () => {
    // 941 as well: all applicable tags remain in effect.
    const t = field([], { A: friend(0, 0, { ap: 3, rules: ['a2.grove'] }) }, { paint: [{ cells: box(2, 0, 4), tags: TAG.slippery | TAG.dangerous, hazard: FIRE }] }).start('A');
    uses(t, 'a2.grove', { at: [3, 0] });
    t.dice([6, 4], [20, 12]).move(3, 0);
    expect([t.left, t.u('A').hp]).toEqual([0, 16]);
  });

  it('rule.2-9-3 (901, 1343): a Large combatant pays for the worst of the squares it enters, 3" on a diagonal', () => {
    const t = field([], { A: friend(0, 0, { ap: 3, sz: 2, spd: 9 }) }, { paint: [{ cells: box(2, 1, 4, 4), tags: TAG.difficult }] }).start('A');
    expect(cost(t, 1, 0)).toBe(2);
    expect(cost(t, 0, 1)).toBe(1);
    expect(cost(t, 1, 1)).toBe(3);
  });
  it('rule.2-9-3 (901, 1379): forced movement pays 3" for a diagonal, and running out of distance is no Collision', () => {
    const cells = box(3, 3, 5, 5), who = (r: string): Record<string, P> => ({ A: friend(1, 1, { ap: 3, rules: [r] }), B: foe(2, 2) });
    const two = field([], who('a2.shove2'), { paint: [{ cells, tags: TAG.difficult }] }).start('A').say('south-east');
    uses(two, 'a2.shove2', 'B');
    expect(two.evs('collision')).toEqual([]);
    expect(at(two, 'B')).not.toEqual([3, 3]);
    const three = field([], who('a2.shove3'), { paint: [{ cells, tags: TAG.difficult }] }).start('A').say('south-east');
    uses(three, 'a2.shove3', 'B');
    expect(at(three, 'B')).toEqual([3, 3]);
    // A Pull too: one square of 2" and no more.
    const pull = field(['.dddd'], { A: friend(0, 0, { ap: 3, rules: ['a2.drag'] }), B: foe(4, 0) }).start('A');
    uses(pull, 'a2.drag', 'B');
    expect(at(pull, 'B')).toEqual([3, 0]);
  });

  it('rule.2-9-4 (905, 1791): a Knocked Out Hero who is pushed into flames suffers them, and marks a Wound', () => {
    // "A combatant that enters it ... suffers the listed effect" (905). Damage while Knocked Out is a Wound for each source (1791).
    const t = field([], { A: friend(0, 0, { ap: 3, rules: ['a2.shove2'] }), B: foe(1, 0, KO) }, { paint: [fire(box(3, 0, 2))] }).start('A').dice([6, 4]);
    uses(t, 'a2.shove2', 'B');
    expect(at(t, 'B')).toEqual([3, 0]);
    expect(t.left).toBe(0);
    expect(t.u('B').wounds).toBe(1);
  });
  it('rule.2-9-4 (905, 1355): and so does one who is teleported into them', () => {
    const t = field([], { A: friend(0, 5, { ap: 3, rules: ['a2.blink'] }), B: friend(1, 0, KO) }, { paint: [fire(box(4, 0, 1))] }).start('A').say('E1').dice([6, 4]);
    uses(t, 'a2.blink', 'B');
    expect(at(t, 'B')).toEqual([4, 0]);
    expect([t.left, t.u('B').wounds]).toEqual([0, 1]);
  });
  it('rule.2-9-4 (905): Monsters, Summons, and Hirelings suffer hazards like anyone else', () => {
    for (const [name, m] of Object.entries({ monster: { m: 'mon.skeleton-warrior', av: 0 }, summon: { m: 'mon.summon.dire-wolf', side: 0, av: 0 }, hireling: { hire: 'hire.archer', av: 0 } } as Record<string, Partial<P>>)) {
      const t = field([], { A: friend(0, 0, { ap: 3, rules: ['a2.shove2'] }), B: { ...m, hp: 20, xy: [1, 0] } as P }, { paint: [fire(box(2, 0, 4))] }).start('A').dice([6, 4]);
      uses(t, 'a2.shove2', 'B');
      expect([t.left, t.u('B').hp], name).toEqual([0, 16]);
    }
  });
  it('rule.2-9-4 (905, 2.3): a Monster passes a Check that a hazard demands, and rolls nothing', () => {
    const gas: Patch = { cells: box(2, 0, 2), tags: TAG.dangerous, hazard: { rule: 'a2.gas#on.0.do', name: 'Gas' } };
    const t = field([], { A: friend(0, 0, { ap: 3, rules: ['a2.shove2'] }), M: { m: 'mon.skeleton-warrior', xy: [1, 0] } }, { paint: [gas] }).start('A').dice();
    const was = t.u('M').hp;
    uses(t, 'a2.shove2', 'M');
    expect([at(t, 'M'), t.u('M').hp]).toEqual([[3, 0], was]);
  });
  it('rule.2-9-4 (905, 915): the Slide on ice is a forced movement of its own, and sets off flames once', () => {
    // A fails on the first square of ice, and slides 2" east: over the flames of columns 2 and 3.
    const t = field([], { A: friend(0, 0, { ap: 3 }) }, { paint: [ice(box(1, 0, 1, 2)), fire(box(2, 0, 4, 2))] }).start('A').dice([20, 11], [6, 4]).move(1, 0);
    expect([t.left, at(t, 'A'), t.u('A').hp]).toEqual([0, [3, 0], 16]);
  });
  it('rule.2-9-4 (905, 1329): flight above it does not enter it, and landing in it does', () => {
    const who = (): Record<string, P> => ({ A: friend(0, 0, { ap: 3, rules: ['a2.fly6'] }) }), paint = (): Patch[] => [fire(box(2, 0, 3, 12))];
    const over = go(field([], who(), { paint: paint() }).start('A').dice(), 'fly', 6, 0);
    expect(over.u('A').hp).toBe(20);
    const onto = go(field([], who(), { paint: paint() }).start('A').dice([6, 4]), 'fly', 3, 0);
    expect([onto.left, onto.u('A').hp]).toEqual([0, 16]);
  });

  it('rule.2-9-4 (905): a push that a rule may stop halfway is still one forced movement, and sets off one feature once', () => {
    // The Snare stops Monsters only. B, a Hero, is pushed 3" through it, from the edge of the flames to their middle.
    const t = field([], { A: friend(0, 1, { ap: 3, rules: ['a2.shove3', 'a2.snare'] }), B: foe(1, 1) }, { paint: [fire(box(2, 0, 6, 4))] }).start('A');
    uses(t, 'a2.snare', { at: [4, 1] }).dice([6, 4]);
    uses(t, 'a2.shove3', 'B');
    expect([t.left, at(t, 'B'), t.u('B').hp]).toEqual([0, [4, 1], 16]);
  });
  it('rule.2-9-4 (905): walking out of the flames sets nothing off, and a second movement inside them does', () => {
    // Whoever stands in the last square and leaves neither enters, crosses, nor ends in them.
    const out = field([], { A: friend(3, 0, { ap: 3 }) }, { paint: [fire(box(0, 0, 4))] }).start('A').dice().move(6, 0);
    expect(out.u('A').hp).toBe(20);
    const stay = field([], { A: friend(0, 0, { ap: 3 }) }, { paint: [fire(box(0, 0, 8))] }).start('A').dice([6, 4], [6, 3]).move(2, 0).move(4, 0);
    expect([stay.left, stay.u('A').hp]).toEqual([0, 20 - 7]);
  });

  it('rule.2-9-5 (913, 9.1): a Monster passes the Check without a roll', () => {
    const t = field([], { M: { m: 'mon.skeleton-warrior', xy: [0, 0] }, A: friend(0, 6) }, { paint: [ice(box(1, 0, 6, 3))] }).dice();
    const p = legal.path(t.s, t.id('M'), 'walk', t.sq(4, 0));
    t.run((g) => { g.push('move', { u: t.id('M'), mode: 'walk', path: p!.path, max: 10, move: 1 }); });
    expect([at(t, 'M'), has(t, 'M', 'prone')]).toEqual([[4, 0], false]);
  });
  it('rule.2-9-5 (913, 1329): flight over ice takes no Check', () => {
    const t = field([], { A: friend(0, 0, { ap: 3, rules: ['a2.fly6'] }) }, { paint: [ice(box(1, 0, 4, 12))] }).start('A').dice();
    expect(at(go(t, 'fly', 6, 0), 'A')).toEqual([6, 0]);
  });
  it('rule.2-9-5 (913): "during each activation" is each of their own (D-333): a granted Shift in an ally\'s activation takes no second Check, and their own next activation does', () => {
    // B crossed ice in their own activation. In A's activation they Shift 2" further, by their own choice. The owner (D-333): the limit "resets only at the start of each of that combatant's own activations".
    const t = field([], { A: friend(0, 6, { ap: 3, rules: ['a2.waltz'] }), B: friend(0, 0, { ap: 3 }) }, { paint: [ice(box(1, 0, 12, 4))] }).start('B').dice([20, 12]).move(3, 0).end().start('A');
    t.dice([20, 12]).stop = true;
    uses(t, 'a2.waltz', 'B');
    expect(t.ask?.domain).toBe('path');
    t.stop = false;
    t.decide({ n: t.ask!.n, act: { k: 'shift', path: [[t.sq(4, 0), 'w'], [t.sq(5, 0), 'w']] } });
    expect(at(t, 'B')).toEqual([5, 0]);
    expect(t.left).toBe(1);
    t.end().start('B').move(6, 0);
    expect([at(t, 'B'), t.left]).toEqual([[6, 0], 0]);
  });
  it('rule.2-9-5 (915): a Hero who is Knocked Out or put to Sleep on ice becomes Prone and slides', () => {
    // Both make them Prone (1776, 1970). Neither has a direction, so whoever caused it chooses: 2" to the south.
    const who = (r: string): Record<string, P> => ({ A: friend(0, 6, { ap: 3, rules: [r] }), B: foe(3, 0) }), paint = (): Patch[] => [ice(box(0, 0, 8, 5))];
    const lull = field([], who('a2.lull'), { paint: paint() }).start('A').say('South,');
    uses(lull, 'a2.lull', 'B');
    expect([has(lull, 'B', 'sleeping'), has(lull, 'B', 'prone'), at(lull, 'B')]).toEqual([true, true, [3, 2]]);
    const down = field([], who('a2.strike'), { paint: paint() }).start('A').say('South,').dice([20, 16]);
    down.free();
    uses(down, 'a2.strike', 'B');
    expect(at(down, 'B')).toEqual([3, 2]);
  });
  it('rule.2-9-5 (915): someone knocked down in the middle of a Move slides the way they were going', () => {
    // A leaves B's reach on ice. B's Reflex Attack fells A on the way: "the horizontal direction they were travelling" (915), so B has no choice.
    const t = field([], { A: friend(2, 0, { ap: 3 }), B: { ...armed('wpn.mace', 2, 1), plain: [2, 0, 0, 0], side: 1, ap: 3, rules: ['a2.fell'] } }, { paint: [ice(box(0, 0, 12, 1))] }).start('A').say('react.reflex');
    t.free().dice([20, 15], [6, 4], [6, 3]);
    t.move(6, 0);
    expect(has(t, 'A', 'prone')).toBe(true);
    const [x, y] = at(t, 'A');
    expect(y).toBe(0);
    expect(t.asked.filter((q) => /which way/.test(q.title))).toEqual([]);
    expect(x).toBeGreaterThan(3);
  });
  it('rule.2-9-5 (915): someone pushed and then knocked Prone by the same effect may slide on in the direction of the push', () => {
    // Whether that push still gives the direction is reported as a ruling. East is legal under both readings.
    const t = field([], { A: friend(0, 0, { ap: 3, rules: ['a2.wave'] }), B: foe(2, 0) }, { paint: [ice(box(2, 0, 10, 1))] }).start('A').say('East');
    uses(t, 'a2.wave', 'B');
    expect([has(t, 'B', 'prone'), at(t, 'B')]).toEqual([true, [5, 0]]);
  });
  it('rule.2-9-5 (913, 836): one square of a Large combatant on ice is enough for the Check, and all of it slides', () => {
    const t = field([], { A: friend(0, 0, { ap: 3, sz: 2 }) }, { paint: [ice(box(3, 1, 10, 1))] }).start('A').dice([20, 11]).move(4, 0);
    // Columns 2 and 3 are the first footprint that touches the ice: the Check fails there, and 2" further east is column 4.
    expect([t.left, has(t, 'A', 'prone'), at(t, 'A')]).toEqual([0, true, [4, 0]]);
  });

  // A cliff 2" high with handholds. Climbing it costs 4".
  const cliff = (cells: [number, number][]): Patch => ({ cells, elev: 2, tags: TAG.climbable });
  const path = (t: Table, ...steps: [number, number, 'w' | 'c' | 'j'][]): Table => t.decide({ n: t.ask!.n, act: { k: 'move', mode: 'walk', path: steps.map(([x, y, how]) => [t.sq(x, y), how]) as PathStep[] } });
  it('rule.2-9-5 (915, 1395): a failed Climb from a standing start has no horizontal direction, so Random Direction decides', () => {
    // Nobody controls it. The cliff is to the east, and the roll of 5 is south (11090: 1 is north, and each number turns 45 degrees).
    const t = field([], { A: friend(5, 2, { ap: 3 }) }, { paint: [ice(box(0, 0, 6, 7)), cliff(box(6, 0, 3, 7))] }).start('A').dice([20, 3], [8, 5]);
    path(t, [6, 2, 'c']);
    expect([t.left, has(t, 'A', 'prone'), at(t, 'A')]).toEqual([0, true, [5, 4]]);
  });
  it('rule.2-9-5 (915, 1395): after some steps of the same Move, a failed Climb slides the climber the way they walked', () => {
    // 1" east onto the ice (its Check is 12), and then a Climb to the south that fails: the horizontal travel was east.
    const t = field([], { A: friend(2, 2, { ap: 3, spd: 8 }) }, { paint: [ice(box(3, 0, 10, 3)), cliff(box(0, 3, 13, 3))] }).start('A').dice([20, 12], [20, 3]);
    path(t, [3, 2, 'w'], [3, 3, 'c']);
    expect([t.left, has(t, 'A', 'prone'), at(t, 'A')]).toEqual([0, true, [5, 2]]);
  });
  it('rule.2-9-5 (915, 1405): a failed Jump slides the way of the Jump, and not the way from the start of the Move', () => {
    // 2" east onto ice, where the DEX Check succeeds, and then a Jump 3" south that fails at the takeoff, because ice comes next. 2" south of it is row 2, and 2" east would be column 5.
    const t = field([], { A: friend(1, 0, { ap: 3, spd: 8 }) }, { paint: [ice(box(3, 0, 9, 7))] }).start('A').dice([20, 15], [20, 3]);
    path(t, [2, 0, 'w'], [3, 0, 'w'], [3, 3, 'j']);
    expect([t.left, has(t, 'A', 'prone'), at(t, 'A')]).toEqual([0, true, [3, 2]]);
    // 1405: "place them at the last legal point before the gap, obstacle, hazard, or landing point". Ice from row 2 on tests whoever enters it, so it is a hazard (R-331): they lie on dry ground in row 1, and do not Slide.
    const dry = field([], { A: friend(1, 0, { ap: 3, spd: 8 }) }, { paint: [ice(box(0, 2, 12, 5))] }).start('A').dice([20, 3]);
    path(dry, [2, 0, 'w'], [3, 0, 'w'], [3, 3, 'j']);
    expect([dry.left, has(dry, 'A', 'prone'), at(dry, 'A')]).toEqual([0, true, [3, 1]]);
  });
  it('rule.2-9-4.hazards (929, 1451): Dangerous Terrain, Slippery Terrain, and an area that tests whoever enters it are hazards, and Difficult Terrain is none: a failed Jump stops before a hazard', () => {
    const jump = (...paint: Patch[]): [number, number] => at(path(field([], { A: friend(1, 0, { ap: 3, spd: 12 }) }, { paint }).start('A').dice([20, 3]), [6, 0, 'j']), 'A');
    const strip: [number, number][] = [[4, 0], [5, 0]];
    expect([jump(fire(strip)), jump(ice(strip))]).toEqual([[3, 0], [3, 0]]);
    // Nothing here harms, tests, or attacks anybody: the last legal point is the one before the landing point.
    expect([jump(), jump({ cells: strip, tags: TAG.difficult })]).toEqual([[5, 0], [5, 0]]);
    const area = field([], { A: friend(1, 0, { ap: 3, spd: 12, rules: ['a2.tester'] }) }).start('A');
    uses(area, 'a2.tester', { at: [5, 1] }).dice([20, 3]);
    // Of a circle of 1" round [5, 1], only [5, 0] is on the line of the Jump.
    expect(at(path(area, [6, 0, 'j']), 'A')).toEqual([4, 0]);
  });
  it('rule.2-9-5 (913, 1409): a Jump over ice takes the Check of the Jump alone, and one that lands on ice takes both', () => {
    const over = path(field([], { A: friend(2, 0, { ap: 3 }) }, { paint: [ice([[3, 0]])] }).start('A').dice([20, 15]), [4, 0, 'j']);
    expect([over.left, at(over, 'A'), over.evs('check').map((e: any) => e.kind)]).toEqual([0, [4, 0], ['jump']]);
    const onto = path(field([], { A: friend(2, 0, { ap: 3 }) }, { paint: [ice([[4, 0]])] }).start('A').dice([20, 15], [20, 12]), [4, 0, 'j']);
    expect([onto.left, at(onto, 'A'), onto.evs('check').map((e: any) => e.kind)]).toEqual([0, [4, 0], ['jump', 'slip']]);
  });
  it('rule.2-9-5 (915, 1419): a Hero Knocked Out by the fall from a push slides the way of the push', () => {
    // A ledge 4" high: 3 HP lost. B has 1 HP, falls onto ice at column 4, and the fall Knocks them Out. They were being moved east.
    const t = field([], { A: friend(1, 1, { ap: 3, rules: ['a2.shove2'] }), B: foe(2, 1, { hp: 1 }) }, { paint: [{ cells: box(0, 0, 4, 3), elev: 4 }, ice(box(4, 0, 12, 6))] }).start('A').free();
    uses(t, 'a2.shove2', 'B');
    expect([has(t, 'B', 'prone'), at(t, 'B')]).toEqual([true, [6, 1]]);
    expect(t.asked.filter((q) => /^Slide/.test(q.title))).toEqual([]);
  });
  it('rule.2-9-5 (915, 1776): and so does one whom a hazard Knocks Out on the way', () => {
    // The flames of column 4 lie on ice. A 4 on the Injuries Table leaves B Knocked Out.
    const t = field([], { A: friend(1, 1, { ap: 3, rules: ['a2.shove2'] }), B: foe(2, 1, { hp: 1 }) }, { paint: [{ cells: box(4, 0, 1, 3), tags: TAG.slippery | TAG.dangerous, hazard: FIRE }, ice(box(5, 0, 8, 3))] }).start('A').dice([6, 3], [20, 4]);
    uses(t, 'a2.shove2', 'B');
    expect([t.left, has(t, 'B', 'prone'), at(t, 'B')]).toEqual([0, true, [6, 1]]);
    expect(t.asked.filter((q) => /^Slide/.test(q.title))).toEqual([]);
  });
  it('rule.2-9-5 (913, 915): whoever is Prone already and fails the Check stops there, and does not slide again', () => {
    // "If a combatant becomes Prone": this one was. The DEX Check of 3 fails on the first square of ice.
    const t = field([], { A: friend(0, 0, { ap: 3, cond: { prone: true } }) }, { paint: [ice(box(1, 0, 10, 3))] }).start('A').dice([20, 3]).move(3, 0);
    expect([t.left, has(t, 'A', 'prone'), at(t, 'A')]).toEqual([0, true, [1, 0]]);
  });
  it('rule.2-9-5 (915, 7653): when a Monster knocks somebody down there, its choice is rolled and nobody is asked', () => {
    // "Use Random Determination among the legal options" (7653). In row 0 the north is illegal: the 1 is rerolled, and 3 is east.
    const t = field([], { M: { m: 'mon.skeleton-warrior', xy: [0, 8] }, B: friend(3, 0) }, { paint: [ice(box(0, 0, 10, 5))] }).dice([8, 1], [8, 3]);
    t.run((g) => { addCond(g, g.s.units[t.id('B')], 'prone', { by: t.id('M') }); });
    expect([t.left, at(t, 'B'), t.asked.length]).toEqual([0, [5, 0], 0]);
  });

  it('rule.2-9-6 (921): a Shift of 1" cannot enter it, unless the combatant has a Swim speed', () => {
    const wade = field(['.~~~'], { A: friend(0, 0, { ap: 3 }) }).start('A');
    expect(cost(wade, 1, 0, 'shift')).toBeNull();
    const swim = field(['.~~~'], { A: friend(0, 0, { ap: 3, rules: ['a2.swim8'] }) }).start('A');
    expect(cost(swim, 1, 0, 'shift')).toBe(1);
  });
  it('rule.2-9-6 (921): a Hireling and a Summon wade at the same cost', () => {
    for (const m of [{ hire: 'hire.archer' }, { m: 'mon.summon.dire-wolf', side: 0 }] as Partial<P>[]) {
      const t = field(['.~~~', '.~~~', '.~~~'], { A: { ...m, ap: 3, xy: [0, 0] } as P }).start('A');
      expect(cost(t, 2, 0)).toBe(4);
    }
  });

  it('rule.2-9-7 (927): Monsters, Summons, and Hirelings attack with Disadvantage while they swim', () => {
    for (const [name, m] of Object.entries({ monster: { m: 'mon.skeleton-warrior' }, summon: { m: 'mon.summon.dire-wolf', side: 0 }, hireling: { hire: 'hire.archer' } } as Record<string, Partial<P>>)) {
      const t = field([], { S: { ...m, xy: [1, 0] } as P, B: name === 'monster' ? friend(2, 0) : foe(2, 0) }, { paint: [deep(box(0, 0, 2, 2))] }).free();
      const how = attacksOf(t.s, t.u('S'))[0].how as 'melee' | 'ranged';
      expect(strikes(t, 'S', ['B'], how).dis, name).toContain('Deep Water');
    }
  });
  it('rule.2-9-7 (927, 836): a Large combatant with one square in Deep Water swims, and cannot be knocked Prone', () => {
    const t = field([], { S: { ...friend(0, 0, { sz: 2 }), plain: [2, 0, 0, 0] }, A: friend(0, 6, { ap: 3, rules: ['a2.wave'] }), B: foe(2, 0) }, { paint: [deep([[1, 1]])] }).free();
    expect(strikes(t, 'S', ['B'], 'melee').dis).toEqual(['Deep Water']);
    t.run((g) => { addCond(g, g.s.units[t.id('S')], 'prone'); });
    expect(has(t, 'S', 'prone')).toBe(false);
  });
  it('rule.2-9-7 (927): a Dodge is a DEX Check, so a swimmer Dodges with Disadvantage', () => {
    const t = field([], { A: archer(0, 0), B: foe(5, 0, { ap: 3 }) }, { paint: [deep(box(4, 0, 4, 4))] }).start('A').say('react.dodge').dice([6, 5], [20, 15], [20, 6]).act('attack:0', 'B');
    expect(checked(t).dis).toEqual(['Deep Water']);
    expect([t.left, t.u('B').hp]).toEqual([0, 13]);
  });
  it('rule.2-9-7 (927, 1796): a swimmer cannot be Prone, not even Knocked Out', () => {
    // "You remain Prone unless a rule prevents you from being Prone" (Knocked Out, 5.9).
    const t = field([], { A: friend(0, 0, { ap: 3, rules: ['a2.strike'] }), B: foe(4, 0) }, { paint: [deep(box(3, 0, 4, 4))] }).start('A').free();
    t.s.opts.seed = 3;
    uses(t, 'a2.strike', 'B');
    expect(t.u('B').hp <= 1).toBe(true);
    expect(has(t, 'B', 'prone')).toBe(false);
  });
  it('rule.2-9-7 (927): a Prone combatant who is pushed into it is no longer Prone', () => {
    const t = field([], { A: friend(0, 0, { ap: 3, rules: ['a2.shove2'] }), B: foe(1, 0, { cond: { prone: true } }) }, { paint: [deep(box(2, 0, 4, 4))] }).start('A');
    uses(t, 'a2.shove2', 'B');
    expect([at(t, 'B'), has(t, 'B', 'prone')]).toEqual([[2, 0], false]);
  });
  it('rule.2-9-7 (927, 929): Swim (8") takes away the Disadvantage, and its user still cannot be Prone in Deep Water', () => {
    // 929 lists movement penalties, movement Checks, Difficult Terrain, and Disadvantage. "Cannot be Prone" is none of them.
    const t = field([], { A: friend(0, 5, { ap: 3, rules: ['a2.lull'] }), S: foe(1, 1, { rules: ['a2.swim8'] }) }, { paint: [deep(box(0, 0, 4, 4))] }).start('A');
    uses(t, 'a2.lull', 'S');
    expect([has(t, 'S', 'sleeping'), has(t, 'S', 'prone')]).toEqual([true, false]);
  });
  it('rule.2-9-7 (929, 1709): Swim lifts only the Disadvantage that water causes, and a Reflex Attack keeps its own', () => {
    // A Mace deals 1d6, and STR adds 1. Two dice, 5 and 2: the 2 counts, whether or not the attacker has Swim (8"). An attack of their own has one die then.
    const who = (rules: string[]): P => ({ ...armed('wpn.mace', 2, 0), plain: [1, 0, 0, 0], side: 1, ap: 3, rules }), water = (): Patch[] => [deep(box(0, 0, 12, 1))];
    for (const rules of [[], ['a2.swim8']]) {
      const t = field([], { A: friend(2, 1, { ap: 3 }), B: who(rules) }, { paint: water() }).start('A').say('react.reflex').dice([6, 5], [6, 2]).move(6, 3);
      expect([t.left, t.u('A').hp], rules.join()).toEqual([0, 20 - 3]);
    }
    const own = (rules: string[], faces: number[]): number => hurt(field([], { A: friend(2, 1), B: who(rules) }, { paint: water(), init: 1 }).start('B'), 'A', 6, faces);
    expect([own([], [5, 2]), own(['a2.swim8'], [5])]).toEqual([3, 6]);
  });
  it('rule.2-9-7 (929): the Crocodile, with its printed Swim (7") and Amphibious, bites in Deep Water without Disadvantage', () => {
    // 9887 to 9903.
    const t = field([], { S: { m: 'mon.crocodile', xy: [0, 0] }, B: friend(2, 0) }, { paint: [deep(box(0, 0, 2, 2))] }).free();
    expect(strikes(t, 'S', ['B'], 'melee').dis).toEqual([]);
  });

  it('rule.2-9-8 (935): a Large combatant is adjacent through any of its squares that has LOS, and not through a wall', () => {
    // A wall beside the upper row of A only. B stands behind it: touching by the corner of A's lower row.
    const open = field(['..#', '...'], { A: friend(0, 0, { ap: 3, sz: 2 }), B: foe(3, 0) }).start('A');
    expect(open.no('push', 'B')).not.toBeNull();
    const beside = field(['..#', '...'], { A: friend(0, 0, { ap: 3, sz: 2 }), B: foe(2, 1) }).start('A');
    expect(beside.no('push', 'B')).toBeNull();
    // Walls on both rows between them: not adjacent, so Hide is not barred by Engagement.
    const shut = field(['..#', '..#', '..#'], { A: friend(0, 0, { ap: 3, sz: 2 }), B: foe(3, 0) }).start('A');
    expect(shut.no('hide')).toBeNull();
  });
  it('rule.2-9-8 (937): a Large flyer passes over a low wall, and cannot end with one square on it', () => {
    const t = field(['...i....', '...i....'], { A: friend(0, 0, { ap: 3, sz: 2, rules: ['a2.fly6'] }) }).start('A');
    expect([2, 3, 4].map((x) => cost(t, x, 0, 'fly') !== null)).toEqual([false, false, true]);
  });
  it('rule.2-9-8 (941): created Cover Terrain over a pit and over water gives its Cover, and the pit stays closed', () => {
    const t = field(['...oo=='], { A: friend(0, 0, { ap: 3, rules: ['a2.grove'] }) }).start('A');
    uses(t, 'a2.grove', { at: [4, 0] });
    expect(cost(t, 3, 0)).toBeNull();
    expect(cost(t, 1, 0)).toBe(1);
    expect((t.s.map.tags[5] & TAG.deep) !== 0).toBe(true);
  });

  it('rule.2-9-9 (953): higher ground gives a Monster and a Hireling Advantage too', () => {
    const t = field(['2....', '2....'], { S: { m: 'mon.skeleton-archer', xy: [0, 0] }, H: { hire: 'hire.archer', xy: [0, 1] }, B: foe(5, 0) }).free();
    expect(strikes(t, 'S', ['B'], 'ranged').adv).toContain('higher elevation');
    expect(strikes(t, 'H', ['B'], 'ranged').adv).toEqual(['higher elevation']);
  });
  it('rule.2-9-9 (953, 3595): a Sweep against two enemies who are both lower has Advantage, which cancels the Disadvantage of Sweep', () => {
    // Glaive (3666): Reach and Sweep. Everything that holds for every target applies to the shared roll (R-16). 6 + 0 for each: one die.
    const t = field(['.2'], { A: { ...armed('wpn.glaive', 1, 0), plain: [3, 1, 0, 0] }, B: foe(2, 0), D: foe(2, 1) }).start('A').dice([10, 6]);
    t.act('attack:0', { opts: ['sweep'] });
    expect(t.left).toBe(0);
    expect([t.u('B').hp, t.u('D').hp]).toEqual([20 - 9, 20 - 9]);
  });
  it('rule.2-9-9 (953): and against one lower enemy and one on the same level it keeps its Disadvantage', () => {
    const t = field(['.2', '.2'], { A: { ...armed('wpn.glaive', 1, 0), plain: [3, 1, 0, 0] }, B: foe(2, 0), D: foe(1, 1) }).start('A').dice([10, 6], [10, 4]);
    t.act('attack:0', { opts: ['sweep'] });
    expect(t.left).toBe(0);
    expect([t.u('B').hp, t.u('D').hp]).toEqual([20 - 7, 20 - 7]);
  });
  it('rule.2-9-9 (953): a difference of 1" gives a Monster nothing, and its Reflex Attack from 2" above is rolled normally', () => {
    const low = field(['1.', '..'], { S: { m: 'mon.skeleton-warrior', xy: [0, 0] }, B: friend(1, 0) }).free();
    expect(strikes(low, 'S', ['B'], 'melee').adv).toEqual([]);
    // A Reflex Attack has Disadvantage, and the height gives Advantage: one die (537). Glaive (3666): Reach. 6 + 3 for STR.
    const t = field(['2.'], { A: friend(1, 0, { ap: 3 }), B: { ...armed('wpn.glaive', 0, 0), plain: [3, 1, 0, 0], side: 1, ap: 3 } }).start('A').say('react.reflex').dice([10, 6]).move(4, 0);
    expect([t.left, t.u('A').hp]).toEqual([0, 11]);
  });
  it('rule.2-9-9 (945, 961): a Large combatant stands at the height of its highest square', () => {
    // Columns 2 and 3 are 1" and 2" high: the footprint is supported at 2". An enemy on the ground beside it is 2" lower: not adjacent.
    const t = field(['..12', '..12'], { A: friend(2, 0, { ap: 3, sz: 2 }), B: foe(1, 0) }).start('A');
    expect(t.u('A').z).toBe(2);
    expect(t.no('push', 'B')).not.toBeNull();
  });
});

/* -------------------------------------------------------------------- 2.10 */

describe('2.10 Luck Points', () => {
  const SPEND = 'Spend Luck';
  const offers = (t: Table): number[][] => t.asked.filter((q) => q.point === 'luck').map((q) => q.options.filter((o) => o.cost?.luck).map((o) => o.u!));
  it('rule.2-10 (973): a damage roll with Advantage that counts once each round is rerolled with that Advantage', () => {
    // 2 and 3, 3 kept. Luck: 2 and 5, 5 kept: 5 + 2.
    const t = field([], { A: archer(0, 0, { luck: 1, rules: ['a2.steady'] }), B: foe(5, 0) }).start('A').say(SPEND).dice([6, 2], [6, 3], [6, 2], [6, 5]).act('attack:0', 'B');
    expect([t.left, t.u('B').hp]).toEqual([0, 20 - 7]);
  });
  it('rule.2-10 (973): a Check with Disadvantage that counts once each round is rerolled with that Disadvantage', () => {
    // 15 and 5 fail. "The reroll uses the same Advantage or Disadvantage": 18 and 7 fail again.
    const t = field([], { A: friend(0, 0, { ap: 3, luck: 1, rules: ['a2.heave', 'a2.shaky'] }), B: foe(5, 0) }).start('A').say(SPEND).dice([20, 15], [20, 5], [20, 18], [20, 7]);
    uses(t, 'a2.heave');
    expect([t.left, t.u('A').thp, t.u('A').luck]).toEqual([0, 0, 0]);
  });
  it('rule.2-10 (973): and one with such an Advantage keeps the Advantage', () => {
    // 5 and 6 fail. Luck: 4 and 14 pass.
    const t = field([], { A: friend(0, 0, { ap: 3, luck: 1, rules: ['a2.heave', 'a2.sure'] }), B: foe(5, 0) }).start('A').say(SPEND).dice([20, 5], [20, 6], [20, 4], [20, 14]);
    uses(t, 'a2.heave');
    expect([t.left, t.u('A').thp]).toEqual([0, 5]);
  });
  it('rule.2-10 (973): and a bonus of that kind belongs to the reroll of the same Check as well', () => {
    // 5 + 3 fails. Luck: 10 + 3 passes.
    const t = field([], { A: friend(0, 0, { ap: 3, luck: 1, rules: ['a2.heave', 'a2.steadfast'] }), B: foe(5, 0) }).start('A').say(SPEND).dice([20, 5], [20, 10]);
    uses(t, 'a2.heave');
    expect([t.left, t.u('A').thp]).toEqual([0, 5]);
  });
  it('rule.2-10 (973, 3624): Masterwork that the first roll did not need rerolls a natural 1 of the Luck roll', () => {
    // Masterwork Mace: 1d6. The 2 is not a 1, so Masterwork is unused. The Luck roll shows 1: the complete roll is made anew, Masterwork and all: 5.
    const mace: Partial<P> = { rec: { items: [{ e: 'wpn.mace', q: 1, qual: ['qual.w.masterwork'] }] }, plain: [2, 0, 0, 0] };
    const plain = field([], { A: { ...armed('wpn.mace', 0, 0), ...mace }, B: foe(1, 0) }).start('A').dice([6, 1], [6, 5]).act('attack:0', 'B');
    expect([plain.left, plain.u('B').hp]).toEqual([0, 13]);
    const t = field([], { A: { ...armed('wpn.mace', 0, 0), ...mace, luck: 1 }, B: foe(1, 0) }).start('A').say(SPEND).dice([6, 2], [6, 1], [6, 5]).act('attack:0', 'B');
    expect([t.left, t.u('B').hp]).toEqual([0, 13]);
  });
  it('rule.2-10 (973, 3624): Masterwork that was spent on the first roll does not reroll a second 1', () => {
    const mace: Partial<P> = { rec: { items: [{ e: 'wpn.mace', q: 1, qual: ['qual.w.masterwork'] }] }, plain: [2, 0, 0, 0], luck: 1 };
    const t = field([], { A: { ...armed('wpn.mace', 0, 0), ...mace }, B: foe(1, 0) }).start('A').say(SPEND).dice([6, 1], [6, 2], [6, 1]).act('attack:0', 'B');
    expect([t.left, t.u('B').hp]).toEqual([0, 20]);
  });
  it('rule.2-10 (969): poison damage at the end of an activation is a damage roll that affects the Hero', () => {
    const t = field([], { A: friend(0, 0, { ap: 3, rules: ['a2.venom'] }), B: foe(5, 0, { ap: 3, luck: 1 }) }).start('A');
    uses(t, 'a2.venom', 'B').end().start('B').say(SPEND).dice([6, 6], [6, 2]).end();
    expect([t.left, t.u('B').hp, t.u('B').luck]).toEqual([0, 18, 0]);
  });
  it('rule.2-10 (969): a Hero may answer the damage roll of a Monster with Luck, and only the Heroes it affects are asked', () => {
    const t = field([], { S: { m: 'mon.skeleton-archer', xy: [0, 0] }, B: friend(5, 0, { luck: 1 }), D: friend(5, 3, { luck: 1 }) }).say(SPEND).dice([10, 9], [10, 2]);
    strikes(t, 'S', ['B'], 'ranged');
    expect(offers(t)).toEqual([[t.id('B')]]);
    expect([t.left, t.u('B').hp]).toEqual([0, 20 - 6]);
  });
  it('rule.2-10 (969): a Knocked Out Hero may spend it on a damage roll that directly affects them', () => {
    // Nothing in 5.8 or 5.9 forbids it: it is no action and no Reaction.
    const t = field([], { A: archer(0, 0), B: foe(3, 0, { ...KO, luck: 1 }) }).start('A').say(SPEND).dice([6, 5], [6, 4], [6, 1], [6, 1]).act('attack:0', 'B');
    expect(offers(t)).toEqual([[t.id('B')]]);
    expect([t.left, t.u('B').wounds, t.u('B').luck]).toEqual([0, 0, 0]);
  });
  it('rule.2-10 (749, 969): a Hero who has declared a Dodge may still reroll the damage, because the window closes when the defence begins', () => {
    // The first d6 is seen, then Luck, then the Dodge: 5 + 0 fails, and the new roll of 2 stands.
    const t = field([], { A: archer(0, 0, { rules: ['a2.blast'] }), B: foe(5, 0, { luck: 1, ap: 3 }) }).start('A').say('react.dodge', SPEND).dice([6, 6], [6, 2], [20, 5]);
    uses(t, 'a2.blast', { at: [5, 0] });
    expect([t.left, t.u('B').hp, t.u('B').luck]).toEqual([0, 18, 0]);
  });
  it('rule.2-10 (973, 3590): with two Light weapons, Luck rerolls both rolls before one is chosen', () => {
    const t = field([], { A: { plain: [1, 0, 0, 0], luck: 1, rec: { items: [{ e: 'wpn.handaxe', q: 1 }, { e: 'wpn.handaxe', q: 1 }] }, xy: [0, 0] }, B: foe(1, 0) }).start('A');
    t.say(SPEND, '1').dice([6, 2], [6, 3], [6, 4], [6, 5]).act('attack:0+1', 'B');
    expect(t.left).toBe(0);
    expect(t.u('B').hp).toBe(20 - 6);
  });
  it('rule.2-10 (969): a Check of a Hireling offers Luck to the Hero it is made against, and to no Hero beside the Hireling', () => {
    // A Hireling pushes B: 15 and 14 succeed. B spends Luck: 15 and 3 fail.
    const t = field([], { H: { hire: 'hire.archer', ap: 3, xy: [0, 0] }, K: friend(0, 1, { luck: 1 }), B: foe(1, 0, { luck: 1 }) }).start('H').say(SPEND).dice([20, 15], [20, 14], [20, 15], [20, 3]).act('push', 'B');
    expect(offers(t)).toEqual([[t.id('B')]]);
    expect([t.left, at(t, 'B')]).toEqual([0, [1, 0]]);
  });
  it('rule.2-10 (969): the damage roll of a Summon has the Summon as its source, so no Hero of its side may reroll it', () => {
    const t = field([], { A: friend(0, 3, { luck: 1 }), S: { m: 'mon.summon.dire-wolf', side: 0, xy: [0, 0] }, B: foe(1, 0) }).free();
    strikes(t, 'S', ['B'], 'melee');
    expect(offers(t)).toEqual([]);
  });
  it('rule.2-10 (973, 18165): Luck rerolls the entire Check, dice that a rule adds to it included', () => {
    // 7 + 4 fails. Luck: 9 + 3 passes, and 9 + 1 fails. With the first 4 kept, both would pass.
    const roll = (d4: number): Table => uses(field([], { A: friend(0, 0, { ap: 3, luck: 1, rules: ['a2.heave', 'a2.attuned'] }), B: foe(5, 0) }).start('A').say(SPEND).dice([20, 7], [4, 4], [20, 9], [4, d4]), 'a2.heave');
    const good = roll(3), bad = roll(1);
    expect([good.left, good.u('A').thp]).toEqual([0, 5]);
    expect([bad.left, bad.u('A').thp]).toEqual([0, 0]);
  });
  it('rule.2-10 (969, 979): of two separate damage rolls, each may be rerolled once, and only by the Hero whom it affects', () => {
    // "A roll can be rerolled by Luck only once": the limit is for the roll, so that B and D may both spend a point here.
    const t = field([], { A: friend(0, 0, { ap: 3, rules: ['a2.shards'] }), B: foe(6, 0, { luck: 1 }), D: foe(7, 1, { luck: 1 }) }).start('A').say(SPEND, SPEND).free();
    uses(t, 'a2.shards', { at: [6, 0] });
    expect(offers(t).sort()).toEqual([[t.id('B')], [t.id('D')]]);
    expect([t.u('B').luck, t.u('D').luck]).toEqual([0, 0]);
  });
  it('rule.2-10 (969, 971): a Spot Check is made against the Hidden Hero it looks for, who may have it rerolled', () => {
    // A finds B with 18. B spends Luck, and 3 finds nobody. D stands aside and is not asked.
    const t = field(['.....c'], { A: friend(0, 0, { ap: 3 }), B: foe(5, 0, { hidden: true, luck: 1 }), D: foe(9, 3, { luck: 1 }) }).start('A').say(SPEND).dice([20, 18], [20, 3]).act('spot', 'B');
    expect(offers(t)).toEqual([[t.id('B')]]);
    expect([t.left, has(t, 'B', 'hidden'), t.u('B').luck]).toEqual([0, true, 0]);
  });
  it('rule.2-10 (969): nothing here leaves the state in disorder', () => {
    const t = field([], { A: archer(0, 0, { luck: 1 }), B: foe(5, 0, { luck: 1, hp: 3 }) }).start('A').say(SPEND, SPEND).free().act('attack:0', 'B');
    expect(invariants(t.s)).toEqual([]);
  });
});
