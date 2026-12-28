// RC531 audit, job 11: the 0 HP and condition rules of 5.8 and 5.9, Druid and Paladin talents, the Pale City scenarios and Secondary
// Objectives, the Ember Skull, Shatter, and Command the Moment, each where its text changed from RC529. Every expected number is
// worked out by hand from the RC531 line in the test's name.
import { beforeAll, describe, expect, it } from 'vitest';
import { C, table, type Table, type Who } from '../kit.ts';
import { load, scene, type Scene } from '../scenario/kit.ts';
import { conclude } from '../../src/engine/battle.ts';
import { viewFor } from '../../src/engine/view.ts';
import { addCond } from '../../src/engine/unit.ts';
import { stand } from '../../src/engine/setup.ts';
import { openSrc } from '../../src/engine/flow.ts';
import { addObj } from '../../src/scenarios/objects.ts';
import type { Op, RuleSpec } from '../../src/engine/types.ts';

beforeAll(async () => { await load('rules-6', 'class-4', 'class-6', 'gear', 'scn-pale-city-1', 'scn-pale-city-3', 'sec-pale-city'); });

const FX = 'fx.audit-rc531-11.';
const rule = (name: string, spec: RuleSpec): string => { const id = `${FX}${name}`; if (!C.rules.has(id)) C.addRule(id, id, { name, ...spec }); return id; };
const bare = (x: Partial<Who> = {}): Who => ({ plain: [0, 0, 0, 0], hp: 20, ap: 3, ...x });
const foe = (x: Partial<Who> = {}): Who => bare({ side: 1, ...x });
const has = (t: Table, who: string, c: string): boolean => t.u(who).cond.some((x) => x.c === c);
const sq = (t: Table, x: number, y: number): number => y * t.s.map.w + x;
const over = (t: Table): Table => t.run((g) => conclude(g, { winner: 0, grade: 'win', why: 'test', coins: [0, 0] }));
/** A Hero with a Longsword: 1d10 + 3 slashing (3653, 1484). */
const SWORD: Who = { plain: [3, 0, 0, 0], hp: 20, ap: 3, rec: { items: [{ e: 'wpn.longsword', q: 1 }] } };
/** B, a bare Hero with 5 HP, is hit by A's Longsword: 5 + 3 = 8, so 0 HP, and the Injuries Roll shows `face`. */
const fell = (face: number, b: Partial<Who> = {}, more: [number, number][] = []): Table => {
  const t = table({ rows: ['.AB.....'], who: { A: SWORD, B: foe({ hp: 5, ...b }) } });
  return t.start('A').dice([10, 5], [20, face], ...more).act('attack:0', 'B');
};

/* ------------------------------------------------------------------ 5.8 */

describe('5.8 Injuries (RC531 1835 to 1890)', () => {
  it('rule.5-8.lingering-injuries (1874): with all 17, a 10 adds no injury, but its 1 HP and Prone still come', () => {
    const all = Array.from({ length: 17 }, (_, i) => i + 3);
    const t = fell(10, { rec: { injuries: all } });
    // 1890 to 1905, result 10 (Concussion): "1 HP, Prone". "apply no additional lingering injury, but resolve the rest of the rolled result normally" (1874).
    expect([t.u('B').injuries.length, t.u('B').hp, has(t, 'B', 'knockedOut'), has(t, 'B', 'prone')]).toEqual([17, 1, false, true]);
  });
  it('inj.2 (1889): if the adventure ends before the end of the following round, the Hero with a Severed Artery survives', () => {
    const t = fell(2).end();
    expect([t.u('B').at, t.u('B').hp, has(t, 'B', 'knockedOut')]).toEqual(['in', 0, true]);
    over(t);
    expect(t.u('B').at).toBe('in');
    expect(t.s.phase).toBe('over');
  });
});

/* ------------------------------------------------------------------ 5.9 */

describe('5.9 conditions (RC531 1913 to 2061)', () => {
  it('cond.burning (1937): a combatant in Shallow or Deep Water cannot become Burning, and one on dry ground can', () => {
    const go = (row: string): boolean => {
      const t = table({ rows: [row], who: { A: bare(), B: foe() } });
      t.set((s) => { stand(s, s.units[t.id('B')], sq(t, 4, 0)); });
      t.run((g) => { addCond(g, g.s.units[t.id('B')], 'burning', {}); });
      return has(t, 'B', 'burning');
    };
    expect([go('AB..~...'), go('AB..=...'), go('AB......')]).toEqual([false, false, true]);
  });
  it('cond.hidden (1953): a Hidden combatant\'s position is known to every player', () => {
    const shade = rule('shade', { mods: [{ q: 'hideAnywhere', v: 'cover' }] });
    const t = table({ rows: ['A.....B'], who: { A: bare(), B: foe({ hidden: true, rules: [shade] }) } });
    expect(has(t, 'B', 'hidden')).toBe(true);
    for (const side of [0, 1] as const) expect(viewFor(t.s, side).units[t.id('B')].sq).toBe(t.u('B').sq);
  });
  // RC531 1967: "A Special Ability is harmful only if it can damage an enemy, impose a condition on them, move them, or make them make
  // a Check." It is judged by what the ability can do when it is used, not by what it did as it resolved.
  it('cond.hidden (1967): a Special Ability that can damage an enemy is harmful even when it harms none, so Hidden is lost', () => {
    const shade = rule('shade', { mods: [{ q: 'hideAnywhere', v: 'cover' }] });
    const blast = rule('blast', { acts: [{ id: 'go', name: 'Blast', cost: { ap: 1 }, harmful: true, target: [{ t: 'area', shape: { burst: 1 }, range: 12, hits: 'enemy' }], do: [{ op: 'damage', to: 'area', roll: '3', type: 'fire' }] as Op[] }] });
    const go = (at: [number, number]): [boolean, number] => {
      const t = table({ rows: ['A.........B'], who: { A: bare({ hidden: true, rules: [shade, blast] }), B: foe() } }).start('A');
      t.act(`ability:${blast}#act.go`, { at });
      return [has(t, 'A', 'hidden'), 20 - t.u('B').hp];
    };
    // Aimed at empty ground it damages nobody, but it can damage an enemy: Hidden is lost after it (1965), as when aimed at B.
    expect([go([5, 0]), go([10, 0])]).toEqual([[false, 0], [false, 3]]);
  });
  it('cond.hidden (1967): an ability that hits only an ally still can harm an enemy; one that cannot harm anybody keeps Hidden', () => {
    const shade = rule('shade', { mods: [{ q: 'hideAnywhere', v: 'cover' }] });
    const burn = rule('burn', { acts: [{ id: 'go', name: 'Burn', cost: { ap: 1 }, target: [{ t: 'area', shape: { burst: 1 }, range: 12 }], do: [{ op: 'damage', to: 'area', roll: '3', type: 'fire' }] as Op[] }] });
    const mend = rule('mend', { acts: [{ id: 'go', name: 'Mend', cost: { ap: 1 }, target: [{ t: 'unit', who: 'ally', range: 12 }], do: [{ op: 'heal', to: 'tgt', roll: '2' }] as Op[] }] });
    const daze = rule('daze', { acts: [{ id: 'go', name: 'Daze', cost: { ap: 1 }, harmful: true, target: [{ t: 'unit', who: 'enemy', range: 12 }], do: [{ op: 'check', who: 'tgt', ab: 'SPI' }] as Op[] }] });
    // Burn, no harmful flag of its own, damages whoever stands in it: here only C, an ally. It can damage an enemy, so Hidden is lost.
    const a = table({ rows: ['A....C.....B'], who: { A: bare({ hidden: true, rules: [shade, burn] }), C: bare(), B: foe() } }).start('A');
    a.act(`ability:${burn}#act.go`, { at: [5, 0] });
    expect([has(a, 'A', 'hidden'), 20 - a.u('C').hp]).toEqual([false, 3]);
    // Mend can only heal an ally: not harmful, so Hidden stays.
    const m = table({ rows: ['A....C.....B'], who: { A: bare({ hidden: true, rules: [shade, mend] }), C: bare({ hp: 20 }), B: foe() } }).start('A');
    m.set((s) => { s.units[m.id('C')].hp = 10; }).act(`ability:${mend}#act.go`, 'C');
    expect([has(m, 'A', 'hidden'), m.u('C').hp]).toEqual([true, 12]);
    // Daze makes B roll a Check and nothing else: Hidden gives that Check Disadvantage (1962), two d20, and is lost after it.
    const b = table({ rows: ['A..........B'], who: { A: bare({ hidden: true, rules: [shade, daze] }), B: foe() } }).start('A');
    b.dice([20, 15], [20, 15]).act(`ability:${daze}#act.go`, 'B');
    expect([b.evs('check').length, has(b, 'A', 'hidden')]).toEqual([1, false]);
  });
});

/* ------------------------------------------------------------- talents */

describe('Paladin talents (RC531 3065, 3069)', () => {
  it('tal.paladin.zealous-smite (3065): "each of your activations": a Reflex Attack in an enemy\'s activation is not offered the 1d4', () => {
    const pal: Who = { plain: [3, 0, 0, 2], ap: 9, nrg: 9, rec: { cls: 'cls.paladin', nrgMax: 9, talents: ['tal.paladin.zealous-smite'], items: [{ e: 'wpn.longsword', q: 1 }] } };
    const t = table({ rows: ['AB......'], who: { A: pal, B: { ...SWORD, side: 1, hp: 60, ap: 9 } } });
    t.start('B').say('react.reflex', 'Zealous Smite').dice([10, 5], [10, 5]).move(6, 0);
    expect(t.left).toBe(0);
    expect(t.asked.filter((a) => JSON.stringify(a.options ?? a).includes('Zealous Smite')).length).toBe(0);
    expect(60 - t.u('B').hp).toBe(8); // 5 + 3, and no holy die
  });
});

/* ------------------------------------------------------------ Pale City */

describe('The Pale City scenarios and objectives (RC531 13516 to 13636, 11661 to 11720)', () => {
  const S1 = 'scn.pale-city-1', S2 = 'scn.pale-city-2', S3 = 'scn.pale-city-3', ICE = 'sec.pale-city.precarious-icicle-formation', STATUE = 'sec.pale-city.awakening-frozen-statue';
  const strip = (t: Scene, ...who: string[]): Scene => t.set((s) => { for (const w of who) { const u = s.units[t.id(w)]; u.rules = []; u.items = []; u.weapons = []; u.av = 0; } });
  const paid = (t: Scene, id: string, side: 0 | 1): number => ((t.s.parties[side]?.coins ?? []) as { n: number; ent?: string }[]).filter((c) => c.ent === id).reduce((n, c) => n + c.n, 0);

  it('inj.3 (1890): the Perforated Bowel kills after the adventure ends, so what the Hero extracted stays secured', () => {
    const go = (bowel: boolean): Scene => {
      const t = scene(S1, { mode: 'pvpve', size: 1 }).clear(true);
      const k = t.s.objs.find((o) => o.kind === 'chest' && o.secret === 1)!.key; // 1 is not Magically Sealed (13558)
      t.use('A1', k, 'loot');
      t.leave('A1');
      if (bowel) t.set((s) => { (s.units[t.id('A1')].x ??= {}).bowel = 1; });
      return t.until(9); // after Round 8 the party that escaped wins (13560)
    };
    const [well, ill] = [go(false), go(true)];
    expect([well.u('A1').at, ill.u('A1').at]).toEqual(['escaped', 'dead']);
    expect(well.end_!.coins[0]).toBeGreaterThan(0);
    expect(ill.end_).toMatchObject({ winner: 0, coins: well.end_!.coins });
  });
  it('scn.pale-city-2 (13588): every one of the 6 or 7 buildings has Blocking walls, an open doorway, and an Open floor', () => {
    for (let seed = 1; seed <= 6; seed++) {
      const t = scene(S2, { size: 2, seed }), m = t.s.map, w = m.w;
      const floors = m.features.filter((f) => f.sem?.includes('building') && f.sem?.includes('floor'));
      expect(floors.length, `seed ${seed}`).toBeGreaterThanOrEqual(6);
      expect(floors.length, `seed ${seed}`).toBeLessThanOrEqual(7);
      // Nothing of a building is solid but its walls: no building is a solid block.
      for (const f of m.features.filter((x) => x.sem?.includes('building') && x.type !== 0)) expect(f.sem, `${f.id} seed ${seed}`).toContain('wall');
      for (const f of m.features.filter((x) => x.sem?.includes('building') && x.sem?.includes('wall'))) expect(f.type, f.id).toBe(3);
      const doors = m.features.filter((f) => f.sem?.includes('doorway')).flatMap((f) => f.cells);
      for (const f of floors) {
        const own = f.cells.filter((q) => m.features[m.feat[q]] === f);
        expect(own.length > 0 && own.every((q) => m.type[q] === 0), `${f.id} floor, seed ${seed}`).toBe(true);
        const near = (q: number): number[] => [q - 1, q + 1, q - w, q + w];
        expect(f.cells.some((q) => near(q).some((x) => doors.includes(x))), `${f.id} has a doorway, seed ${seed}`).toBe(true);
      }
    }
  });
  it('scn.pale-city-2.looting-a-reagent-chest (13626): the rewards and the Rare Reagent token are one carried bundle', () => {
    const t = scene(S2, { mode: 'pvpve' }).clear(true);
    t.use('A1', 'rc1', 'loot');
    const held = t.u('A1').carry.map((i) => t.s.objs[i]);
    expect(held).toHaveLength(1);
    expect(held[0].x?.reagent).toBe(1);
  });
  it('sec.pale-city.precarious-icicle-formation (11666): Heroes of both parties first hurt at once: Random Determination among the Heroes, not the parties', () => {
    const go = (pick: number): [number, number] => {
      const t = strip(scene(S3, { size: 2, mode: 'pvpve', sec: ICE }).clear(true), 'A1', 'B1', 'B2');
      const sites = t.s.scen.sites as Record<string, number[]>;
      sites.line.forEach((q, i) => t.set((s) => { const u = s.units[t.id(['A1', 'B1', 'B2'][i])]; u.sq = q; u.at = 'in'; }));
      // Three DEX Checks that fail, 1d10 = 6, then the Random Determination among three Heroes, a d3 (2.6.3).
      t.dice([20, 2], [20, 2], [20, 2], [10, 6], [3, pick]).run((g) => {
        const src = openSrc(g, { k: 'ability', by: t.id('A2'), ent: 'test.blast', v: { tags: ['explosion'] } } as never);
        g.fire('resolved', { u: t.id('A2'), src: src.id, e: { cells: [sites.formation[0]] } });
      });
      expect(t.left).toBe(0);
      return [paid(t, ICE, 0), paid(t, ICE, 1)];
    };
    // APL 1: 2 x (2 + 4) = 12 Coins to the opposing party of the Hero picked. 1 is A1, of Party 1; 2 is B1, of Party 2.
    expect([go(1), go(2)]).toEqual([[0, 12], [12, 0]]);
  });
  it('sec.pale-city.awakening-frozen-statue (11675): the Heart ends Burning and puts out a placed Candle and a carried Torch within 2", and not a Candle at 3"', () => {
    const t = strip(scene(S3, { size: 2, sec: STATUE }).clear(true), 'A1', 'A2'), m = t.s.map, w = m.w;
    const free = (q: number): boolean => m.type[q] === 0 && t.s.units.every((u) => u.at !== 'in' || u.sq !== q) && t.s.objs.every((o) => o.gone || o.sq !== q);
    const q = Array.from({ length: w * m.h }, (_, i) => i).find((i) => i % w < w - 4 && [0, 1, 2, 3].every((d) => free(i + d)))!;
    t.set((s) => { stand(s, s.units[t.id('A1')], q); stand(s, s.units[t.id('A2')], q + 1); s.units[t.id('A2')].items.push({ e: 'gear.torch', q: 1 } as never); });
    t.run((g) => { addObj(g, { at: q + 2, key: 'c2', kind: 'light', name: 'Candle', light: 2, rule: 'fx.gear.placed-candle' } as never); addObj(g, { at: q + 3, key: 'c3', kind: 'light', name: 'Candle', light: 2, rule: 'fx.gear.placed-candle' } as never); });
    t.ops('A1', [{ op: 'grant', to: 'party', until: 'adventure', rule: 'fx.sec-pale-city.heart' }]);
    t.start('A1').ops('A1', [{ op: 'cond', to: 'self', c: 'burning' }]).act('ability:fx.sec-pale-city.heart#act.use');
    const lit = (k: string): boolean => !t.obj(k).gone;
    expect([has(t, 'A1', 'burning'), lit('c2'), lit('c3'), t.u('A2').rules.some((r) => r.r === 'fx.gear.torch-out')]).toEqual([false, false, true, true]);
  });
});
