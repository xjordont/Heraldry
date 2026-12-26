// The finishing audit of what the second audit and the ninth scenario look corrected. Every number is worked out from the line that the test names.
import { beforeAll, describe, expect, it } from 'vitest';
import { addCond } from '../../src/engine/unit.ts';
import { hasCond, moved } from '../../src/engine/query.ts';
import { TAG, type SizeCode } from '../../src/engine/types.ts';
import { C, ready, table, type Table } from '../kit.ts';

type One = Record<string, unknown>;
const FULL = 'fx.finish2.full', BIG = (z: number): string => `fx.finish2.size${z}`;
beforeAll(async () => {
  await ready();
  C.addRule(FULL, FULL, { name: 'Full', mods: [{ q: 'nrgMax', v: 9 }] });
  for (const z of [2, 3]) C.addRule(BIG(z), BIG(z), { name: 'Big', mods: [{ q: 'size', v: z - 1 }] });
});
const put = (rows: string[], who: Record<string, One>, x: One = {}): Table => table({ rows, who, ...x } as never);
const foe = (x: One = {}): One => ({ plain: [0, 0, 0, 0], side: 1, hp: 60, luck: 0, ap: 9, ...x });
const lost = (t: Table, k: string): number => t.u(k).hpMax - t.u(k).hp;
const asked = (t: Table, w: string): number => t.asked.filter((q) => JSON.stringify(q).includes(w)).length;

describe('markers that spring on a step (2847, 2922)', () => {
  for (const [id, act, name, far] of [['tal.rogue.scatter-caltrops', 'scatter', 'Caltrops', 2], ['tal.ranger.hazard-setter', 'snare', 'Snare', 1]] as const) {
    const set = (rows: string[], b: One = {}): Table => put(rows, { A: { plain: [0, 0, 0, 0], ap: 9, rec: { talents: [id] } }, B: foe(b) }).start('A').act(`ability:${id}#act.${act}`, { sq: [1] }).end();
    const there = (t: Table): boolean => t.s.zones.length > 0;
    it(`${id}: a step from a space within ${far}" to one beyond it enters no space within reach, and the way back does`, () => {
      const t = set([`A${'.'.repeat(far)}B......`]).start('B').move(far + 2, 0);
      expect([lost(t, 'B'), there(t)], name).toEqual([0, true]);
      t.move(far + 1, 0);
      expect([lost(t, 'B') > 0, hasCond(t.u('B'), id.includes('rogue') ? 'slowed' : 'immobilized'), there(t)]).toEqual([true, true, false]);
    });
    it(`${id}: whoever stands beside it and does not move, or is only struck there, springs nothing`, () => {
      const t = set([`A${'.'.repeat(far)}B......`]).start('B').end().round();
      expect([lost(t, 'B'), there(t)]).toEqual([0, true]);
    });
    it(`${id}: a Large enemy already within reach is struck once by a step inside it`, () => {
      const t = set([`A${'.'.repeat(far)}B......`, '..........', '..........'], { rules: [BIG(2)] }).set((s) => { s.units[1].sz = 2; moved(s); }).start('B').move(far, 1);
      expect([t.evs('damage').length, there(t)]).toEqual([1, false]);
    });
  }
});

describe('Arcane Spells (3027, 4800, 4987, 4997, R-343)', () => {
  const DART = 'pow.arcane.arcane-dart';
  const mage = (item: string, x: One = {}, rec: One = {}): One => ({ plain: [0, 0, 3, 0], hp: 40, ap: 9, nrg: 9, luck: 0, rules: [FULL], ...x, rec: { items: item ? [{ e: item, q: 1, slot: 'off' }] : [], powers: [DART], lvl: 5, ...rec } });
  const low = (n = 10): [number, number][] => Array.from({ length: n }, () => [4, 1]);
  const check = (t: Table): { total: number; nat: number } => t.evs('check')[0] as never;
  it('itm.vanes-annotated-grimoire (4987): a natural 1 with 20 in all is no Critical Cast, and costs its 1d4 HP', () => {
    // INT 16 and the 4: 1 + 20 is 21, and over 20.
    let t!: Table, seed = 0;
    do { t = put(['A...B...'], { A: mage('itm.vanes-annotated-grimoire', { plain: [0, 0, 16, 0] }), B: foe() }, { seed: ++seed }).say('yes').start('A'); t.act(`power:${DART}`, 'B'); } while (check(t).nat !== 1 && seed < 200);
    const e = check(t) as unknown as One;
    expect([e.nat, e.total, asked(t, "Vane's manner")]).toEqual([1, 21, 1]);
    expect(lost(t, 'B')).toBe(0);
    expect(t.evs('hploss').filter((x) => (x as unknown as One).kind === 'loss' && (x as unknown as One).u === 0)).toHaveLength(1);
  });
  it('itm.vanes-annotated-grimoire (4987): a real Counterspell stops the casting, and the next one has neither the 4 nor a price', () => {
    const t = put(['A...B...'], { A: mage('itm.vanes-annotated-grimoire'), B: foe({ plain: [0, 0, 9, 0], nrg: 9, rules: [FULL], rec: { talents: ['tal.wizard.counterspell'], cls: 'cls.wizard', lvl: 5 } }) });
    t.say('Declare', 'counter', 'yes').start('A').free().act(`power:${DART}`, 'B');
    const after = t.u('A').hp, n = t.evs('check').length;
    expect(asked(t, 'Counterspell')).toBeGreaterThan(0);
    t.act(`power:${DART}`, 'B');
    const e = t.evs('check').slice(n).find((x) => (x as unknown as { u: number }).u === t.id('A')) as unknown as { total: number; nat: number };
    expect(e.total - e.nat).toBe(3);
    expect(t.u('A').hp).toBe(after);
  });
  it('itm.vanes-blood-written-tome (4999): 9 HP are enough for 2d4, and AV does not help', () => {
    const t = put(['A...B...'], { A: mage('itm.vanes-blood-written-tome', { hp: 9, av: 5 }), B: foe() }).say('yes').start('A').dice([4, 4], [4, 4], [20, 1], ...low()).act(`power:${DART}`, 'B');
    expect(t.u('A').hp).toBe(1);
    expect(lost(t, 'B')).toBeGreaterThan(0);
  });
  it('tal.wizard.spell-savant (3027): the +1 is for Arcane Spells, and not for a Psychic Power', () => {
    const plus = (p: string, talents: string[]): number => { const t = put(['A...B...'], { A: mage('', {}, { talents, powers: [p] }), B: foe() }).start('A'); t.free().act(`power:${p}`, 'B'); const c = t.evs('check').find((x) => (x as unknown as { u: number }).u === 0) as unknown as { total: number; nat: number }; return c.total - c.nat; };
    const S = ['tal.wizard.spell-savant'], P = 'pow.psychic.telekinetic-push';
    expect([plus(DART, S) - plus(DART, []), plus(P, S) - plus(P, [])]).toEqual([1, 0]);
  });
  it('itm.void-weaver (4800, R-343): an Arcane scroll costs the same with it as without it', () => {
    const cost = (w: string): number => { const t = put(['A...B...'], { A: mage('', {}, { items: [{ e: w, q: 1 }, { e: 'scr.arcane.t1.scroll-of-arcane-salvo', q: 1 }] }), B: foe() }).start('A').free(); t.act('item:1', 'B', 'B', 'B'); return 9 - t.u('A').nrg; };
    expect(cost('itm.void-weaver')).toBe(cost('wpn.quarterstaff'));
  });
});

describe('Potion of Shadow (4295)', () => {
  it('pot.t5.potion-of-shadow (4295): the blow that ends it still has the 3, the second blow has not, and in the next round nothing is left', () => {
    const t = put(['AB'], { A: { plain: [3, 0, 0, 0], ap: 9, luck: 0, rec: { items: [{ e: 'pot.t5.potion-of-shadow', q: 1 }, { e: 'wpn.longsword', q: 1 }] } }, B: foe() }, { dark: true }).start('A').act('item:0');
    const blow = (...d: [number, number][]): number => { const n = t.u('B').hp; t.dice(...d).act('attack:0', 'B'); return n - t.u('B').hp; };
    // Invisible evens out the Disadvantage of the dark for the first blow alone.
    expect([blow([10, 5]), blow([10, 5], [10, 5])]).toEqual([11, 8]);
    t.end().round().start('A');
    t.run((g) => { addCond(g, g.s.units[0], 'invisible', { by: 0, ent: 'test' }); });
    expect(blow([10, 5], [10, 5])).toBe(8);
  });
  it('pot.t5.potion-of-shadow (4295): another condition that ends takes nothing away', () => {
    const t = put(['AB'], { A: { plain: [3, 0, 0, 0], ap: 9, luck: 0, cond: { slowed: true }, rec: { items: [{ e: 'pot.t5.potion-of-shadow', q: 1 }, { e: 'wpn.longsword', q: 1 }] } }, B: foe() }, { dark: true }).start('A').act('item:0');
    t.set((s) => { s.units[0].cond = s.units[0].cond.filter((c) => c.c !== 'slowed'); });
    const n = t.u('B').hp; t.dice([10, 5]).act('attack:0', 'B');
    expect(n - t.u('B').hp).toBe(11);
  });
});

/** A board whose columns have these heights and kinds: 'h' a hazard of 1 HP, 'i' ice. A stands in row 3 at column x. */
const W = 24; let n = 0;
const lay = (h: string, k: string, x: number, sz: number, item = ''): Table => {
  const t = put(Array.from({ length: W }, () => '.'.repeat(W)), { A: { plain: [0, 0, 0, 0], hp: 40, ap: 6, luck: 0, rules: sz > 1 ? [BIG(sz)] : [], rec: { items: item ? [{ e: item, q: 1 }] : [] } }, B: foe() });
  return t.set((s) => {
    const m = { ...s.map, id: `fx.finish2.${n++}`, elev: s.map.elev.slice(), tags: s.map.tags.slice(), type: s.map.type.slice(), feat: s.map.feat.slice(), features: [...s.map.features] };
    for (let q = 0; q < W * W; q++) { m.elev[q] = Number(h[q % W] ?? 0); const c = k[q % W]; if (c === 'h') { m.tags[q] |= TAG.dangerous; m.feat[q] = m.features.length; } if (c === 'i') m.tags[q] |= TAG.slippery; }
    m.features.push({ id: 'spikes', name: 'Spikes', type: 0, tags: TAG.dangerous, cells: [...m.feat.keys()].filter((q) => m.feat[q] === m.features.length), hazard: { name: 'Spikes', roll: '1', type: 'psychic' } } as never);
    s.map = m; s.terrKey = m.id; const a = s.units[0], b = s.units[1]; a.at = b.at = 'in'; a.sz = sz as SizeCode; a.sq = 3 * W + x; a.z = m.elev[a.sq]; b.sq = 20 * W; b.z = m.elev[b.sq]; moved(s);
  }).start('A');
};
const push = (t: Table, d: number): Table => t.run((g) => g.push('forced', { u: 0, k: 'slide', d, by: 1, sid: -1, dir: 2 }));

describe('squares at their elevation (836, 905, 913, 4289)', () => {
  it('rule.2-9 (836), rule.2-9-4 (905): a Huge one carried across a gap of 1" or 2" meets no hazard on its floor, and one on its far rim once', () => {
    const hp = (h: string, k: string, d: number): number => { const t = push(lay(h, k, 0, 3), d); expect(t.u('A').sq % W).toBe(d); return t.u('A').hp; };
    expect([hp('33303333333', '...h', 4), hp('33300333333', '...hh', 5), hp('33303333333', '....hhh', 4)]).toEqual([40, 40, 39]);
  });
  it('rule.2-9-4 (905): on flat ground each half still counts, and a feature under both counts once', () => {
    expect([push(lay('', '...h', 0, 2), 2).u('A').hp, push(lay('', '..hhh', 0, 2), 3).u('A').hp, push(lay('', '....h', 0, 2), 2).u('A').hp]).toEqual([39, 39, 40]);
  });
  it('rule.2-9-4 (905): whoever is carried over the edge and falls lands in the hazard below it', () => {
    const t = push(lay('333', '...hhhhh', 0, 2), 3), f = t.evs('fall').length;
    expect(f).toBe(1);
    expect(t.evs('damage').filter((e) => JSON.stringify(e).includes('Spikes') || (e as unknown as { type?: string }).type === 'psychic').length).toBeGreaterThan(0);
  });
  it('rule.2-9-5 (913): a Large walker rolls for ice under one half on level ground', () => {
    const t = lay('', '...i', 0, 2).dice([20, 20]).move(2, 3);
    expect([t.evs('check').length, t.left]).toEqual([1, 0]);
  });
  it('pot.t5.potion-of-levitation (4289): flight over a hazard and into the air suffers nothing, until the fall at the end of the round lands in it', () => {
    const t = lay('', '...hhhhhhhh', 0, 1, 'pot.t5.potion-of-levitation').act('item:0'), b = t.s.units[0];
    expect([b.hp, t.evs('fall').length]).toEqual([40, 0]);
    push(t, 5);
    expect(t.u('A').hp).toBe(40);
  });
});
