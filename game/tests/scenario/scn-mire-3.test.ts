// Salttide's Reckoning (14545) and The Serpent's Sunken Hoard (14627). Expected values are worked out from the manuscript.
import { picker } from '../../src/ai/random.ts';
import { step } from '../../src/engine/index.ts';
import { viewFor } from '../../src/engine/view.ts';
import { look } from '../../src/rival/look.ts';
import { scripted } from '../../src/rival/scripted.ts';
import { think } from '../../src/rival/think.ts';
import { beforeAll, describe, expect, it } from 'vitest';
import { everySize, load, scene, type Scene } from './kit.ts';
import { table, type Table } from '../kit.ts';
import { hasLos } from '../../src/engine/space.ts';
import { d20 } from '../../src/engine/flow.ts';
import { addCond } from '../../src/engine/unit.ts';
import { C } from '../../src/engine/index.ts';
import { progress } from '../../src/scenarios/index.ts';

const M5 = 'scn.mire-5', M6 = 'scn.mire-6', SAL = 'mon.edrava-salttide', SERP = 'mon.great-swamp-serpent', HOARD = `${M6}.retrieving-hoard`;
beforeAll(async () => { await load('scn-mire-3'); });

const has = (t: Table, who: string, c: string): boolean => t.u(who).cond.some((x) => x.c === c);
const effigies = (t: Scene) => t.j.objs('effigy');
const smash = (t: Scene, i: number, by: string): Scene => t.hurt(effigies(t)[i].body![0] as never, by, 99).judge();
const plain = { plain: [0, 0, 0, 0] };
const quiet = (t: Scene): Scene => t.clear();
/** A scene of two parties in which the Cursebreakers are A and the Usurpers B. */
const rivals = (o: object = {}): Scene => { for (let seed = 1; seed < 20; seed++) { const t = scene(M5, { mode: 'pvpve', seed, ...o }); if ((t.s.scen.roles as string[])[0] === 'Cursebreakers') return t; } throw new Error('no seed'); };
const round = (t: Scene, n: number): Scene => t.set((s) => { s.round = n; });
const pactAct = (t: Scene, who: string): string => `ability:${M5}.salttides-pact#act.pact@${t.id('sal')}`;
/** B1 beside Salttide, in an activation. */
const beside = (t: Scene, who: string): Scene => { t.put(who, 'sal'); t.set((s) => { const u = s.units[t.id(who)]; u.ap = 3; u.acted = false; }); return t.start(who); };

describe('scn.mire-5: the board', () => {
  for (const [mode, size, n] of [['pve', 1, 1], ['pve', 2, 2], ['pve', 3, 3], ['pve', 4, 3], ['pvpve', 1, 3], ['pvpve', 4, 3]] as const)
    it(`scn.mire-5 (14562): ${n} Cursed Effigies for ${size} a side, ${mode}, on the Ritual Island with Salttide and the Crocodiles`, () => {
      for (const seed of [1, 2, 3]) {
        const t = scene(M5, { mode, size, seed });
        expect(effigies(t)).toHaveLength(n);
        for (const o of effigies(t)) expect(t.cells('isl')).toContain(o.sq);
        expect(t.cells('isl')).toContain(t.u('sal').sq);
        const g = t.s.groups[t.u('sal').group - 1], l = g.units.map((i) => t.s.units[i]);
        expect(g.awake).toBe(true);
        expect(l.map((u) => u.key)).toEqual([SAL, 'mon.crocodile', 'mon.crocodile']);
        expect(t.j.objs('chest').map((o) => [o.x?.n, o.x?.mode])).toEqual([[1, 'dis'], [1, 'dis']]);
        // 14600: Group 1 is off the battlefield.
        for (const i of t.s.groups.find((y) => y.x?.rnd)!.units) expect(t.s.units[i].at).not.toBe('in');
      }
    });
  it(`scn.mire-5 (14572): each Effigy has 12 + 2 x APL HP and 1 + APL/4 AV`, () => {
    for (const [lvl, hp, av] of [[1, 14, 1], [4, 20, 2], [8, 28, 3]]) {
      const t = scene(M5, { lvl }), u = t.s.units[effigies(t)[0].body![0]];
      expect([u.hp, u.av]).toEqual([hp, av]);
    }
  });
  it('mon.edrava-salttide (14574): the statistics follow Party Size and APL', () => {
    const of = (size: number, lvl: number) => { const u = scene(M5, { size, lvl }).u('sal'); return [u.hpMax, u.av, u.spd / 2, u.lvl, u.mon!.cv, u.sz]; };
    expect(of(2, 1)).toEqual([30, 2, 5, 6, 12, 1]);
    expect(of(4, 6)).toEqual([110, 4, 5, 9, 52, 1]);
  });
  it(`scn.mire-5 (14549): the roles go by 1d2, and the parties deploy apart`, () => {
    const seen = new Set<string>();
    for (let seed = 1; seed <= 12; seed++) seen.add((scene(M5, { mode: 'pvpve', seed }).s.scen.roles as string[]).join());
    expect([...seen].sort()).toEqual(['Cursebreakers,Power Usurpers', 'Power Usurpers,Cursebreakers']);
    expect((scene(M5).s.scen.roles as string[])[0]).toBe('Cursebreakers');
  });
  it(`scn.mire-5 (14600): Group 1 enters Awake at the start of Round 3 at the middle of a short edge`, () => {
    for (const seed of [1, 2, 3, 4]) {
      const t = scene(M5, { seed }), g = t.s.groups.find((x) => x.x?.rnd)!;
      t.clear().set((s) => { for (const i of g.units) s.units[i].at = 'reserve'; });
      t.until(2);
      expect(g.units.every((i) => t.s.units[i].at !== 'in')).toBe(true);
      t.until(3);
      const u = t.s.units[g.units[0]], w = t.s.map.w, x = u.sq % w, y = (u.sq / w) | 0, a = t.cells('A');
      const northSouth = new Set(a.map((q) => q % w)).size > new Set(a.map((q) => (q / w) | 0)).size;
      expect(u.at).toBe('in');
      expect(t.s.groups[g.n - 1].awake).toBe(true);
      const [across, along] = northSouth ? [x, y] : [y, x];
      expect(Math.min(across, w - 1 - across)).toBeLessThanOrEqual(3);
      expect(Math.abs(along - w / 2)).toBeLessThanOrEqual(4);
    }
  });
  it(`scn.mire-5.scenario-minions (14606): with 4 Heroes each group of Minions gets one more`, () => {
    for (const [size, extra] of [[3, 0], [4, 1]]) {
      const t = quiet(scene(M5, { size }));
      t.ops('', [{ op: 'arrive', key: 'x', units: [{ m: 'mon.bogling', n: 2 }], at: 'edge:random' }]);
      expect(t.s.units.filter((u) => u.key === 'mon.bogling' && u.at === 'in')).toHaveLength(2 + extra);
    }
  });
});

describe('scn.mire-5: the Effigies and the ritual', () => {
  it(`scn.mire-5.cursed-effigies (14610): at the start of each round every Hero within 6" of an intact Effigy is Cursed`, () => {
    const t = quiet(scene(M5));
    t.put('A1', effigies(t)[0].sq).put('A2', 0);
    t.fire('roundStart');
    expect([has(t, 'A1', 'cursed'), has(t, 'A2', 'cursed')]).toEqual([true, false]);
    const u = quiet(scene(M5));
    u.put('A1', effigies(u)[0].sq).set((s) => { for (const o of s.objs) if (o.kind === 'effigy') o.gone = true; });
    u.fire('roundStart');
    expect(has(u, 'A1', 'cursed')).toBe(false);
  });
  it(`scn.mire-5.cursed-effigies (14610): each destroyed Effigy takes 1 AV from Salttide for good`, () => {
    const t = quiet(scene(M5, { size: 4 }));
    smash(t, 0, 'A1');
    expect(effigies(t)[0].gone).toBe(true);
    const av = (): number => { const before = t.u('sal').hp; t.ops('A1', [{ op: 'damage', to: '$x', roll: '5', type: 'blunt' }], { x: t.id('sal') }); return 5 - (before - t.u('sal').hp); };
    expect(av()).toBe(1);
    smash(t, 1, 'A1');
    t.round().round();
    expect(av()).toBe(0);
  });
  it(`scn.mire-5.curse-ritual (14608): at the end of Round 7, with Salttide alive and a majority intact, it completes, and not before`, () => {
    const t = round(quiet(rivals()), 6).round();
    expect(t.s.scen.ritualDone).toBeUndefined();
    t.round();
    expect(t.s.scen.ritualDone).toBe(1);
    // 14621: without the Pact the adventure goes on.
    expect(t.end_).toBeNull();
  });
  it(`scn.mire-5.curse-ritual (14608): no ritual when Salttide is dead`, () => {
    const t = round(quiet(rivals()), 7);
    t.set((s) => { s.scen.pact = 1; }).fell('sal', 'A1');
    t.round();
    expect(t.s.scen.ritualDone).toBeUndefined();
  });
});

describe('scn.mire-5: what the ritual needs, and the Pact in play', () => {
  it(`scn.mire-5.curse-ritual (14608): a majority of the placed Effigies has to be intact, whoever destroyed the others`, () => {
    for (const [n, done] of [[1, 1], [2, undefined]] as const) {
      const t = round(quiet(rivals()), 7);
      for (let i = 0; i < n; i++) smash(t, i, 'B1');
      t.round();
      expect(t.s.scen.ritualDone).toBe(done);
    }
  });
  it('mon.edrava-salttide.target-priority (14582): Party B under the Pact counts neither for the cloud nor for the roots', () => {
    const t = field(put(open(), { S: [0, 5], A: [6, 5], B: [7, 6] }), { A: plain, B: { ...plain, side: 1 } });
    t.set((s) => { s.scen.roles = ['Cursebreakers', 'Power Usurpers']; s.scen.pact = 1; }).dice([20, 20], [20, 20]).start('S');
    expect(t.s.zones.map((z) => z.name)).toEqual(['Grasping Roots']);
    const u = field(put(open(), { S: [0, 5], A: [6, 5], B: [7, 6] }), { A: plain, B: { ...plain, side: 1 } }).start('S');
    expect(u.s.zones.map((z) => z.name)).toEqual(['Salttide Cloud']);
  });
  it('mon.edrava-salttide.powercasting (14584): no second cloud while one of theirs is there', () => {
    const t = field(put(open(), { S: [0, 5], A: [6, 5], B: [7, 6] }), { A: plain, B: plain }).start('S');
    expect(t.s.zones.map((z) => z.name)).toEqual(['Salttide Cloud']);
    // It blocks LOS: the two cannot see across it.
    expect(hasLos(t.s, t.u('S'), t.u('B'))).toBe(false);
    t.set((s) => { const u = s.units[t.id('S')]; u.ap = u.apMax; u.acted = false; }).end();
    t.start('S');
    expect(t.s.zones.map((z) => z.name)).toEqual(['Salttide Cloud', 'Grasping Roots']);
  });
});

describe('scn.mire-5: endings', () => {
  it(`scn.mire-5 (14620): the Cursebreakers win at once with 2 of 3 Effigies, whatever the Coin Value`, () => {
    const t = quiet(rivals());
    t.ops('B1', [{ op: 'coins', n: 500, kind: 'loot' }]);
    smash(t, 0, 'A1');
    expect(t.end_).toBeNull();
    smash(t, 1, 'A2');
    expect(t.end_).toMatchObject({ winner: 0, grade: 'win' });
  });
  it(`scn.mire-5 (14618): Effigies that the other party destroys do not win for the Cursebreakers`, () => {
    const t = quiet(rivals());
    smash(t, 0, 'B1'); smash(t, 1, 'B1');
    expect(t.end_).toBeNull();
  });
  it(`scn.mire-5 (14621): the Usurpers win when the ritual completes with the Pact in force`, () => {
    const t = round(quiet(rivals()), 7);
    t.set((s) => { s.scen.pact = 1; }).ops('A1', [{ op: 'coins', n: 500, kind: 'loot' }]);
    expect(t.end_).toBeNull();
    t.round();
    expect(t.end_).toMatchObject({ winner: 1, grade: 'win' });
  });
  it(`scn.mire-5 (14623): otherwise after Round 8 the most Coin Value wins, and then the most Monster CV`, () => {
    const t = round(quiet(rivals()), 8);
    t.ops('B1', [{ op: 'coins', n: 3, kind: 'loot' }]).round();
    expect(t.end_).toMatchObject({ winner: 1, why: 'Round 8 is over.' });
    const u = round(quiet(rivals()), 8);
    u.ops('A1', [{ op: 'coins', n: 3, kind: 'loot' }]).ops('B1', [{ op: 'coins', n: 3, kind: 'cv' as never }]).round();
    expect(u.end_).toMatchObject({ winner: 1 });
    expect(round(quiet(rivals()), 8).round().end_).toMatchObject({ winner: -1, grade: 'draw' });
  });
  it(`scn.mire-5 (14566): solo, a majority and half the party out is the victory`, () => {
    const t = quiet(scene(M5, { size: 4 }));
    smash(t, 0, 'A1'); smash(t, 1, 'A1');
    expect(t.end_).toBeNull();
    t.leave('A1');
    expect(t.end_).toBeNull();
    t.leave('A2');
    expect(t.end_).toMatchObject({ winner: 0, grade: 'major' });
  });
  it(`scn.mire-5 (14566): solo, lost after Round 8, and when too few Effigies are left for a majority`, () => {
    expect(round(quiet(scene(M5, { size: 4 })), 8).round().end_).toMatchObject({ winner: -1, grade: 'catastrophe' });
    const t = quiet(scene(M5, { size: 4 }));
    t.hurt(effigies(t)[0].body![0] as never, '', 99);
    t.ops('', [{ op: 'damage', to: '$x', roll: '99', type: 'psychic', ignoreAv: true }], { x: effigies(t)[1].body![0] }).judge();
    expect(t.end_).toMatchObject({ winner: -1, grade: 'catastrophe' });
  });
});

describe("scn.mire-5: Salttide's Counting Stone", () => {
  it(`scn.mire-5.claiming-salttides-counting-stone (14614): it drops where Salttide fell, is picked up for 1 AP, and is worth 10 x (2 + 4 x APL)`, () => {
    const t = quiet(scene(M5, { lvl: 3 }));
    expect(t.s.objs.some((o) => o.key === 'stone')).toBe(false);
    const at = t.u('sal').sq;
    t.fell('sal', 'A1');
    expect(t.obj('stone')).toMatchObject({ sq: at });
    expect(t.obj('stone').cv).toBe(140);
    t.put('A1', 'stone').start('A1');
    const ap = t.u('A1').ap;
    t.use('A1', 'stone');
    expect([t.obj('stone').held, ap - t.u('A1').ap]).toEqual([t.id('A1'), 1]);
  });
  it(`scn.mire-5 (14616): in competitive play only the carrier escapes, and the Stone alone does not end it`, () => {
    const t = quiet(rivals());
    t.fell('sal', 'A1');
    expect(() => t.leave('B1')).toThrow(/no way out/);
    t.use('B1', 'stone');
    expect(() => t.leave('B2')).toThrow(/no way out/);
    t.leave('B1');
    expect(t.coins(1)).toBe(60);
    expect(t.end_).toBeNull();
  });
});

describe("scn.mire-5: Salttide's Pact", () => {
  const ask = (t: Scene, d20: number): Scene => { t.dice([20, d20], ...(d20 >= 18 ? [[20, d20] as [number, number]] : [])).act(pactAct(t, 'B1')); t.free(); return t; };
  it(`scn.mire-5.salttides-pact (14612): 2 AP and a SPI Check, from Round 3 at the earliest, for Party B alone`, () => {
    const t = round(quiet(rivals()), 2);
    beside(t, 'B1');
    expect(t.no(pactAct(t, 'B1'))).not.toBeNull();
    round(t, 3);
    expect(t.no(pactAct(t, 'B1'))).toBeNull();
    t.end(); beside(t, 'A1');
    expect(t.no(pactAct(t, 'A1'))).not.toBeNull();
    // Only beside Salttide.
    t.end(); t.put('B2', 0).set((s) => { const u = s.units[t.id('B2')]; u.ap = 3; u.acted = false; }); t.start('B2');
    expect(t.no(pactAct(t, 'B2'))).not.toBeNull();
    t.end(); beside(t, 'B1');
    const ap = t.u('B1').ap;
    ask(t, 1);
    expect([t.s.scen.pact, ap - t.u('B1').ap]).toEqual([undefined, 2]);
    t.end(); beside(t, 'B1');
    ask(t, 20);
    expect(t.s.scen.pact).toBe(1);
  });
  it(`scn.mire-5.salttides-pact (14612): damage by Party B starts the two rounds again, and that of Party A does not`, () => {
    const t = round(quiet(rivals()), 3);
    t.hurt('sal', 'A1', 3);
    beside(t, 'B1');
    expect(t.no(pactAct(t, 'B1'))).toBeNull();
    t.end().hurt('sal', 'B2', 3);
    beside(t, 'B1');
    expect(t.no(pactAct(t, 'B1'))).not.toBeNull();
    t.end(); round(t, 5); beside(t, 'B1');
    expect(t.no(pactAct(t, 'B1'))).not.toBeNull();
    t.end(); round(t, 6); beside(t, 'B1');
    expect(t.no(pactAct(t, 'B1'))).toBeNull();
  });
  it(`scn.mire-5.salttides-pact (14612): a later blow by Party B ends the Pact`, () => {
    const t = quiet(rivals());
    t.set((s) => { s.scen.pact = 1; }).hurt('sal', 'A1', 3);
    expect(t.s.scen.pact).toBe(1);
    t.hurt('sal', 'B1', 3);
    expect(t.s.scen.pact).toBeUndefined();
  });
  it('mon.edrava-salttide.target-priority (14582): while the Pact is in force Salttide chooses among Party A alone', () => {
    const who = (pact: boolean): number => {
      const t = quiet(rivals({ size: 1 }));
      t.set((s) => { for (const u of s.units) if (u.key === SAL) u.at = 'in'; if (pact) s.scen.pact = 1; });
      t.put('B1', 'sal').put('A1', t.u('sal').sq + 6 * t.s.map.w);
      t.start('sal');
      return t.u('sal').mon!.primary ?? -1;
    };
    const t = quiet(rivals({ size: 1 }));
    expect(who(false)).toBe(t.id('B1'));
    expect(who(true)).toBe(t.id('A1'));
  });
});

/** Salttide on a board of their own: APL 1. */
const field = (rows: string[], who: Record<string, unknown>): Table => table({ rows, who: { S: { m: SAL }, ...who } } as never);
const open = (n = 24): string[] => Array.from({ length: 12 }, () => '.'.repeat(n));
const put = (rows: string[], l: Record<string, [number, number]>): string[] => { const r = rows.map((x) => x.split('')); for (const k in l) r[l[k][1]][l[k][0]] = k; return r.map((x) => x.join('')); };
/** The Powercasting step is left out, so that the attacks can be seen. */
const attacking = (t: Table): Table => t.set((s) => { s.global.push({ r: 'fx.test.no-steps', id: s.nextId++, own: -1 }); });

describe('mon.edrava-salttide', () => {
  beforeAll(() => { if (!C.rules.has('fx.test.no-steps')) C.addRule('fx.test.no-steps', 'fx.test.no-steps', { name: 'No Steps', mods: [{ q: 'noAiSteps' }] }); });
  it('mon.edrava-salttide.powercasting (14584): two enemies who fit a 4" x 4" area get a cloud that blocks LOS until the round ends, and nothing else happens', () => {
    const t = field(put(open(), { S: [0, 5], A: [8, 5], B: [10, 6] }), { A: plain, B: plain }).start('S');
    expect(t.s.zones.map((z) => [z.name, z.cells.length])).toEqual([['Salttide Cloud', 16]]);
    for (const k of ['A', 'B']) expect(t.s.zones[0].cells).toContain(t.u(k).sq);
    expect([t.u('A').hp, t.u('B').hp]).toEqual([20, 20]);
    t.round();
    expect(t.s.zones).toHaveLength(0);
  });
  it('mon.edrava-salttide.powercasting (14584): with a cloud of theirs active, or one enemy alone, roots within 8" make Difficult Terrain and ask a STR Check', () => {
    const t = field(put(open(), { S: [0, 5], A: [6, 5] }), { A: plain }).dice([20, 1]).start('S');
    expect(t.s.zones.map((z) => z.name)).toEqual(['Grasping Roots']);
    expect(has(t, 'A', 'immobilized')).toBe(true);
    // Aura 2": the squares within 2" of the enemy, a diagonal being 1.5": the middle, 4 beside, 4 diagonal, and 4 two along.
    expect(t.s.zones[0].cells).toHaveLength(13);
    t.round();
    expect(t.s.zones).toHaveLength(0);
    const ok = field(put(open(), { S: [0, 5], A: [6, 5] }), { A: plain }).dice([20, 20]).start('S');
    expect([has(ok, 'A', 'immobilized'), ok.left]).toEqual([false, 0]);
  });
  it('mon.edrava-salttide.powercasting (14584): beyond 8" with one enemy the step is not valid', () => {
    const t = field(put(open(), { S: [0, 5], A: [12, 5] }), { A: plain }).start('S');
    expect(t.s.zones).toHaveLength(0);
  });
  it('mon.edrava-salttide.staff-of-mires (14587): 1d8 + APL/2 blunt, and Poisoned [d4] on a Critical Hit alone', () => {
    const go = (...d: [number, number][]) => { const t = attacking(field(['SA'], { A: plain })).dice(...d).start('S'); return [20 - t.u('A').hp, has(t, 'A', 'poisoned')]; };
    expect(go([8, 5])).toEqual([5, false]);
    expect(go([8, 8], [8, 2])).toEqual([10, true]);
  });
  it('mon.edrava-salttide.curse-bolt (14588): 1d8 + APL/2 necrotic at 10", and a SPI Check or Weakened', () => {
    const t = attacking(field(['S.........A'], { A: plain })).dice([8, 4], [20, 1]).start('S');
    expect([20 - t.u('A').hp, has(t, 'A', 'weakened')]).toEqual([4, true]);
    const u = attacking(field(['S.........A'], { A: plain })).dice([8, 4], [20, 20]).start('S');
    expect([has(u, 'A', 'weakened'), u.left]).toEqual([false, 0]);
  });
  it('mon.edrava-salttide.undead (14592): never Poisoned, Bleeding, Frightened, or Sleeping', () => {
    const t = field(['S.A'], { A: plain });
    t.run((g) => { for (const c of ['poisoned', 'bleeding', 'frightened', 'sleeping'] as const) addCond(g, t.u('S'), c, {}); });
    expect(t.u('S').cond).toEqual([]);
  });
  it('mon.edrava-salttide.summon-bog-minions (14593): only at half HP or after an Effigy, 1d2 Boglings or 1d2 Zombies within 3", at most 6 at once', () => {
    const t = quiet(scene(M5, { size: 2 }));
    const minions = () => t.s.units.filter((u) => (u.key === 'mon.bogling' || u.key === 'mon.zombie') && u.at === 'in');
    const act = (): void => { t.set((s) => { const u = s.units[t.id('sal')]; u.at = 'in'; u.mon!.spent = {}; u.used = {}; u.ap = u.apMax; u.acted = false; }); t.start('sal'); if (t.s.ask?.point === 'act') t.end(); };
    t.put('A1', 0).put('A2', 1);
    act();
    expect(minions()).toHaveLength(0);
    t.set((s) => { const u = s.units[t.id('sal')]; u.hp = 15; });
    act();
    const first = minions();
    expect(first.length).toBeGreaterThanOrEqual(1);
    expect(first.length).toBeLessThanOrEqual(2);
    for (const m of first) { expect(t.gap(m.sq, t.u('sal').sq)).toBeLessThanOrEqual(3); expect([m.mon!.noCv, t.s.groups[m.group - 1].awake]).toEqual([true, true]); }
    for (let i = 0; i < 10; i++) act();
    expect(minions()).toHaveLength(6);
    // 8 in the whole adventure.
    t.set((s) => { for (const u of s.units) if (u.key === 'mon.bogling' || u.key === 'mon.zombie') u.at = 'dead'; });
    for (let i = 0; i < 6; i++) act();
    expect(minions()).toHaveLength(2);
    const v = quiet(scene(M5, { size: 2 }));
    smash(v, 0, 'A1');
    v.put('A1', 0).put('A2', 1).start('sal');
    expect(v.s.units.some((u) => (u.key === 'mon.bogling' || u.key === 'mon.zombie') && u.at === 'in')).toBe(true);
  });
  it('mon.edrava-salttide.aura-of-misfortune (14594): within 3" an enemy rerolls 18+ and keeps the lower', () => {
    const go = (x: number): [number, number] => {
      const t = field(put(['..........'], { S: [0, 0], A: [x, 0] }), { A: { ...plain, cond: { immobilized: true } } });
      t.start('A').dice([20, 19], ...(x <= 3 ? [[20, 2] as [number, number]] : []));
      t.run((g) => { n = d20(g, t.id('A'), 'test'); });
      return [n, t.left];
    };
    let n = 0;
    expect(go(3)).toEqual([2, 0]);
    expect(go(4)).toEqual([19, 0]);
  });
});

/* ------------------------------------------------------------ The Serpent's Sunken Hoard */

const stir = (t: Scene): Scene => { t.put('A1', 'hc1'); return t.run((g) => g.fire('moveEnd', { u: t.id('A1'), e: {} })); };
const serpent = (t: Scene) => t.s.units.find((u) => u.key === SERP);
const chests = (t: Scene) => t.j.objs('hoard');
/** Somebody in the water beside a chest tries to haul it up. */
const haul = (t: Scene, who: string, i: number): Scene => {
  const k = chests(t)[i].key;
  // Deep Water gives Disadvantage and a natural 1 fails: try until it comes up.
  for (let n = 0; n < 40 && !chests(t)[i].gone && !t.end_; n++) { t.put(who, k).set((s) => { const u = s.units[t.id(who)]; u.ap = 3; u.acted = false; }); t.start(who).act(t.way(k)); if (t.s.ask?.point === 'act') t.end(); }
  expect(chests(t)[i].gone).toBe(true);
  return t;
};
const slay = (t: Scene, by: string): Scene => { if (!serpent(t)) stir(t); (t as unknown as { names: Record<string, number> }).names.serpent = serpent(t)!.id; return t.fell('serpent', by).judge(); };

describe('scn.mire-6: the board and the Serpent', () => {
  for (const [mode, size, n] of [['pve', 1, 1], ['pve', 2, 2], ['pve', 3, 3], ['pve', 4, 3], ['pvpve', 1, 3], ['pvpve', 4, 3]] as const)
    it(`scn.mire-6 (14649): ${n} Hoard Chests in the pool for ${size} a side, ${mode}, two Resting Groups, and no Serpent yet`, () => {
      for (const seed of [1, 2, 3]) {
        const t = scene(M6, { mode, size, seed });
        expect(chests(t)).toHaveLength(n);
        for (const c of chests(t)) expect(t.cells('sinkhole')).toContain(c.sq);
        expect(serpent(t)).toBeUndefined();
        const rnd = t.s.groups.filter((g) => g.x?.rnd);
        expect(rnd.length).toBeGreaterThanOrEqual(2);
        expect(rnd.every((g) => !g.awake)).toBe(true);
        for (const side of mode === 'pve' ? [0] : [0, 1]) for (const h of t.j.heroes(side as 0)) expect(t.gap(h.sq, 'sinkhole')).toBeGreaterThan(6);
      }
    });
  it(`mon.great-swamp-serpent.lurker-in-the-deep (14670): a Hero who comes within 6" of the pool brings them up in Deep Water, Awake, once`, () => {
    const t = quiet(scene(M6));
    const pool = t.cells('sinkhole'), w = t.s.map.w;
    const at = (d: number): number => { for (let q = 0; q < w * w; q++) if (t.gap(q, 'sinkhole') === d && t.s.map.type[q] === 0 && t.s.units.every((u) => u.at !== 'in' || u.sq !== q)) return q; throw new Error('none'); };
    t.put('A1', at(7)).run((g) => g.fire('moveEnd', { u: t.id('A1'), e: {} }));
    expect(serpent(t)).toBeUndefined();
    t.put('A1', at(6)).run((g) => g.fire('moveEnd', { u: t.id('A1'), e: {} }));
    const u = serpent(t)!;
    for (const q of [u.sq, u.sq + 1, u.sq + w, u.sq + w + 1]) expect(pool).toContain(q);
    expect([u.at, t.s.groups[u.group - 1].awake, u.sz]).toEqual(['in', true, 2]);
    t.run((g) => g.fire('moveEnd', { u: t.id('A1'), e: {} }));
    expect(t.s.units.filter((x) => x.key === SERP)).toHaveLength(1);
  });
  it('mon.great-swamp-serpent.lurker-in-the-deep (14670): a real Move that ends within 6" is enough', () => {
    const t = quiet(scene(M6, { size: 1 })), w = t.s.map.w;
    const from = [...Array(w * w).keys()].find((q) => t.gap(q, 'sinkhole') === 7 && t.s.map.type[q] === 0 && t.s.map.type[q + 1] === 0 && t.gap(q + 1, 'sinkhole') === 6)!;
    t.put('A1', from).start('A1').move((from + 1) % w, ((from + 1) / w) | 0);
    expect(serpent(t)).toBeDefined();
  });
  it('mon.great-swamp-serpent (14655): the statistics follow Party Size and APL', () => {
    const of = (size: number, lvl: number) => { const t = stir(quiet(scene(M6, { size, lvl }))), u = serpent(t)!; return [u.hpMax, u.av, u.spd / 2, u.lvl, u.mon!.cv, u.sz]; };
    expect(of(2, 1)).toEqual([35, 2, 4, 7, 24, 2]);
    expect(of(4, 6)).toEqual([120, 5, 4, 9, 104, 2]);
  });
});

/** The Serpent on a board of their own: APL 1, Large, on the two left squares of the first two rows. */
const den = (rows: string[], who: Record<string, unknown>): Table => table({ rows, who: { W: { m: SERP }, ...who } } as never);
const hero = { plain: [0, 0, 0, 0], hp: 60 };

describe('mon.great-swamp-serpent', () => {
  it('mon.great-swamp-serpent.target-priority (14659): an enemy in the pool comes first, then one within 1" of it, then the nearest', () => {
    const go = (b: string, c: string): number => {
      const t = quiet(scene(M6, { size: 3 }));
      stir(t);
      (t as unknown as { names: Record<string, number> }).names.W = serpent(t)!.id;
      const pool = t.cells('sinkhole'), w = t.s.map.w, free = (d: number): number => [...Array(w * w).keys()].find((q) => t.gap(q, 'sinkhole') === d && t.s.map.type[q] === 0 && t.s.units.every((u) => u.at !== 'in' || u.sq !== q))!;
      const near = (): number => [...Array(w * w).keys()].filter((q) => t.gap(q, 'sinkhole') > 2 && t.s.map.type[q] === 0).sort((x, y) => t.gap(x, t.u('W').sq) - t.gap(y, t.u('W').sq))[0];
      t.put('A1', near());
      t.put('A2', b === 'pool' ? pool.filter((q) => t.s.units.every((u) => u.at !== 'in' || u.sq !== q)).at(-1)! : free(c === 'far' ? 4 : 5));
      t.put('A3', free(b === 'pool' || c === 'far' ? 5 : 1));
      t.set((s) => { s.units[t.id('W')].at = 'in'; });
      t.start('W');
      return t.u('W').mon!.primary ?? -1;
    };
    const t = quiet(scene(M6, { size: 3 }));
    expect(go('pool', '')).toBe(t.id('A2'));
    expect(go('bank', '')).toBe(t.id('A3'));
    expect(go('bank', 'far')).toBe(t.id('A1'));
  });
  it('mon.great-swamp-serpent.crushing-bite (14664): a Critical Hit Immobilizes until 1 AP and a STR or DEX Check, rolled with Disadvantage by Vicious Coils (14671)', () => {
    const t = den(['W.A', '...'], { A: hero }).dice([12, 12], [12, 3]).start('W');
    expect([has(t, 'A', 'immobilized'), 60 - t.u('A').hp]).toEqual([true, 16]);
    t.free().end().round().round();
    expect(has(t, 'A', 'immobilized')).toBe(true);
    t.start('A');
    const ap = t.u('A').ap;
    const l = t.s.units[t.id('A')].rules.find((r) => r.r.includes('crushing-bite'))!;
    const way = `ability:${l.r}#act.escape`;
    // Disadvantage: two d20, the lower counts.
    t.dice([20, 20], [20, 1]).act(way);
    expect([has(t, 'A', 'immobilized'), ap - t.u('A').ap, t.left]).toEqual([true, 1, 0]);
    t.dice([20, 20], [20, 19]).act(way);
    expect(has(t, 'A', 'immobilized')).toBe(false);
  });
  it('mon.great-swamp-serpent.crushing-bite (14664): a plain hit, 1d12 + APL, does not Immobilize', () => {
    const t = den(['W.A', '...'], { A: hero }).dice([12, 11]).start('W');
    expect([has(t, 'A', 'immobilized'), 60 - t.u('A').hp]).toEqual([false, 12]);
  });
  it('mon.great-swamp-serpent.constrict (14661): in their next activation the Immobilized and Engaged target takes 2d6 + APL blunt and goes free, and nothing else happens', () => {
    const t = den(['W.A', '...'], { A: hero }).dice([12, 12], [12, 3]).start('W');
    t.free().end().round();
    const hp = t.u('A').hp;
    t.dice([6, 4], [6, 5]).start('W');
    expect([hp - t.u('A').hp, has(t, 'A', 'immobilized'), t.left]).toEqual([10, false, 0]);
  });
  it('mon.great-swamp-serpent.constrict (14661): not a turn later, and not against somebody who is Immobilized by another', () => {
    const t = den(['W.A', '...'], { A: hero }).dice([12, 12], [12, 3]).start('W');
    t.set((s) => { s.units[t.id('W')].x!.coils = 5; });
    t.free().end().round();
    const hp = t.u('A').hp;
    t.dice([12, 2]).start('W');
    expect([hp - t.u('A').hp, t.left]).toEqual([3, 0]);
    const away = den(['W.A.......', '..........'], { A: hero }).dice([12, 12], [12, 3]).start('W');
    away.free().end().round();
    away.set((s) => { s.units[away.id('A')].sq = 9; }).start('W').end();
    expect(has(away, 'A', 'immobilized')).toBe(true);
    const u = den(['W.A', '...'], { A: { ...hero, cond: { immobilized: true } } }).dice([12, 2]).start('W');
    expect([60 - u.u('A').hp, u.left]).toEqual([3, 0]);
  });
  it('mon.great-swamp-serpent.tail-lash (14669): every enemy within 3" but the Primary Target takes 1d8 + APL/2 and is Pushed 2" away', () => {
    const t = den(['W.A.......', '..........', '..........', 'B.........', '..........', '..........', '..........', '.........C'], { A: { ...hero, hp: 60 }, B: hero, C: hero });
    t.set((s) => { s.units[t.id('A')].hp = 10; });
    const w = t.s.map.w, from = t.u('B').sq;
    t.dice([8, 5, 'Tail Lash'], [12, 2]).start('W');
    expect([60 - t.u('B').hp, 60 - t.u('C').hp, 10 - t.u('A').hp]).toEqual([5, 0, 3]);
    expect(t.u('B').sq).toBe(from + 2 * w);
  });
  it('mon.great-swamp-serpent.lurker-in-the-deep (14670): in Deep Water and not Engaged they become Hidden, without Cover too', () => {
    const rows = ['W=........', '==........', '..........', '..........', '..........', '.........A'];
    const t = den(rows, { A: hero }).set((s) => { s.map.tags[0] = s.map.tags[1]; s.map.tags[s.map.w] = s.map.tags[1]; s.map.tags[s.map.w + 1] = s.map.tags[1]; });
    t.set((s) => { s.units[t.id('W')].spd = 0; });
    t.start('W');
    expect(has(t, 'W', 'hidden')).toBe(true);
    t.end().round();
    expect(has(t, 'W', 'hidden')).toBe(true);
    const dry = den(['W.........', '..........', '..........', '..........', '..........', '.........A'], { A: hero }).start('W');
    expect(has(dry, 'W', 'hidden')).toBe(false);
    // Engaged, even in Deep Water.
    const held = den(['W=A', '==.'], { A: hero }).set((s) => { s.map.tags[0] = s.map.tags[1]; }).free().start('W');
    expect(has(held, 'W', 'hidden')).toBe(false);
  });
  it('mon.great-swamp-serpent.vicious-coils (14671): the escape is a Check with Disadvantage', () => {
    const t = den(['W.A', '...'], { A: hero }).dice([12, 12], [12, 3]).start('W');
    t.free().end().start('A');
    const way = `ability:${t.u('A').rules.find((r) => r.r.includes('crushing-bite'))!.r}#act.escape`;
    t.dice([20, 1], [20, 20]).act(way);
    expect(has(t, 'A', 'immobilized')).toBe(true);
  });
  it("mon.great-swamp-serpent.serpents-fury (14672): at half HP the Bite also asks a STR Check or Poisoned [d8], and above half it does not", () => {
    const go = (hp: number, ...d: [number, number][]) => { const t = den(['W.A', '...'], { A: hero }); t.set((s) => { const u = s.units[t.id('W')]; u.hp = hp < 0 ? Math.floor(u.hpMax / 2) : Math.floor(u.hpMax / 2) + 1; }); t.dice(...d).start('W'); return [has(t, 'A', 'poisoned'), t.left]; };
    expect(go(-1, [12, 5], [20, 1])).toEqual([true, 0]);
    expect(go(-1, [12, 5], [20, 20])).toEqual([false, 0]);
    expect(go(1, [12, 5])).toEqual([false, 0]);
  });
  it('mon.great-swamp-serpent.amphibious (14668): water costs them no more movement', () => {
    const t = den(['W.~~~~~~~~~~A', '..~~~~~~~~~~.'], { A: hero }).free().start('W');
    expect(t.evs('step').length).toBeGreaterThanOrEqual(4);
  });
});

describe('scn.mire-6: the Hoard', () => {
  it(`scn.mire-6.retrieving-hoard (14685): 3 AP and a STR Check by a Hero in Deep Water, the Chest is banked and gone`, () => {
    const t = quiet(scene(M6, { mode: 'pvpve' }));
    const k = chests(t)[0].key;
    t.put('A1', k).start('A1');
    expect(t.s.map.tags[t.u('A1').sq]).toBeTruthy();
    t.dice([20, 1], [20, 1], [100, 1]).act(t.way(k));
    expect([chests(t)[0].gone ?? false, t.u('A1').ap]).toEqual([false, 0]);
    t.free().end();
    haul(t, 'A1', 0);
    expect(chests(t)[0].gone).toBe(true);
    const l = t.s.parties[0]!.coins as { ent?: string; banked: boolean }[];
    expect(l.filter((c) => c.ent === HOARD).length).toBeGreaterThan(0);
    expect(l.filter((c) => c.ent === HOARD).every((c) => c.banked)).toBe(true);
  });
  it(`scn.mire-6.retrieving-hoard (14685): a Hero on dry land beside the pool cannot haul`, () => {
    const t = quiet(scene(M6));
    const k = chests(t)[0].key;
    t.put('A1', 0).start('A1');
    expect(t.no(t.way(k))).not.toBeNull();
  });
  it(`scn.mire-6 (14649): a Serpent Scale token worth 2 x (2 + 4 x APL) on a 1 of 1d4 alone`, () => {
    const seen = new Set<string>();
    for (let seed = 1; seed <= 24; seed++) {
      const t = quiet(scene(M6, { seed }));
      haul(t, 'A1', 0);
      const scale = (t.s.parties[0]!.coins as { why: string; n: number }[]).filter((c) => c.why === 'Serpent Scale token');
      expect(scale.map((c) => c.n)).toEqual(scale.length ? [12] : []);
      seen.add(String(scale.length));
    }
    expect([...seen].sort()).toEqual(['0', '1']);
  });
});

describe('scn.mire-6: endings', () => {
  const coins = (t: Scene, side: 0 | 1, n: number, ent = HOARD): Scene => t.set((s) => { (s.parties[side]!.coins as object[]).push({ n, why: 'test', banked: true, kind: 'loot', ent }); });
  it(`scn.mire-6 (14689): it ends when the Serpent is defeated and every Chest retrieved, and not before`, () => {
    const t = quiet(scene(M6, { mode: 'pvpve' }));
    haul(t, 'A1', 0); haul(t, 'A1', 1);
    slay(t, 'B1');
    expect(t.end_).toBeNull();
    haul(t, 'A1', 2);
    expect(t.end_).toMatchObject({ grade: 'win' });
  });
  it(`scn.mire-6 (14691): the most Coin Value from Hoard Chests wins, whatever else a party holds, and the killing blow pays 2 x (2 + 4 x APL)`, () => {
    const t = quiet(scene(M6, { mode: 'pvpve' }));
    haul(t, 'A1', 0); haul(t, 'A1', 1);
    coins(t, 1, 9999, 'something.else');
    slay(t, 'B1');
    haul(t, 'A1', 2);
    expect(t.end_).toMatchObject({ winner: 0 });
    expect((t.s.parties[1]!.coins as { why: string; n: number }[]).filter((c) => c.why.startsWith('Killing blow')).map((c) => c.n)).toEqual([12]);
  });
  it(`scn.mire-6 (14693): with nothing retrieved, all other sources decide, after Round 8`, () => {
    const t = round(quiet(scene(M6, { mode: 'pvpve' })), 8);
    coins(t, 1, 5, 'something.else').round();
    expect(t.end_).toMatchObject({ winner: 1 });
  });
  it(`scn.mire-6 (14695): equal Coin Value goes to the most damage dealt to the Serpent`, () => {
    const t = round(quiet(scene(M6, { mode: 'pvpve' })), 8);
    stir(t);
    (t as unknown as { names: Record<string, number> }).names.serpent = serpent(t)!.id;
    t.hurt('serpent', 'A1', 3).hurt('serpent', 'B1', 4).round();
    expect(t.end_).toMatchObject({ winner: 1 });
  });
  it(`scn.mire-6 (14643): solo, the Serpent, half the Chests rounded up, and half the party out`, () => {
    const t = quiet(scene(M6, { size: 4 }));
    slay(t, 'A1');
    haul(t, 'A2', 0);
    t.leave('A1');
    expect(t.end_).toBeNull();
    haul(t, 'A2', 1);
    t.leave('A3');
    expect(t.end_).toMatchObject({ winner: 0, grade: 'major' });
  });
  it(`scn.mire-6 (14643): solo, lost after Round 8 with the Serpent alive`, () => {
    const t = quiet(scene(M6, { size: 2 }));
    haul(t, 'A1', 0);
    round(t, 8).round();
    expect(t.end_).toMatchObject({ winner: -1, grade: 'catastrophe' });
  });
  it(`scn.mire-6 (14687): no escape in competitive play`, () => {
    expect(() => quiet(scene(M6, { mode: 'pvpve' })).leave('A1')).toThrow(/no way out/);
  });
});

describe('scn.mire: the panel, the rival, and random games', () => {
  it(`scn.mire-5 (14551): the goals and the panel`, () => {
    const t = quiet(rivals()), goals = (side: 0 | 1) => t.j.def.goals!(t.j, side);
    expect(goals(0).filter((g) => g.k === 'kill')).toHaveLength(4);
    expect(goals(1).filter((g) => g.k === 'guard')).toHaveLength(3);
    expect(progress(t.s)).toContainEqual({ label: 'Cursed Effigies destroyed', n: 0, of: 2 });
  });
  it(`scn.mire-5 (14551, 14612): the Usurpers want the Pact from Salttide once it is open to them, and to spare them before and after`, () => {
    const t = quiet(rivals()), of = (): string[] => t.j.def.goals!(t.j, 1).filter((g) => g.u === t.u('sal').id || g.sq === t.u('sal').sq).map((g) => g.k).sort(), worth = (): number => t.j.def.goals!(t.j, 1).reduce((n, g) => n + (g.k === 'spare' || (g.k === 'use' && g.act) ? g.worth : 0), 0);
    expect(of()).toEqual(['hold', 'spare']);
    round(t, 3);
    expect(of()).toEqual(['spare', 'use']);
    const before = worth();
    t.hurt('sal', 'B1', 1);
    expect(of()).toEqual(['hold', 'spare']);
    t.set((s) => { s.scen.pact = 1; });
    expect(of()).toEqual(['spare']);
    expect(worth()).toBeGreaterThan(before);
    // The Cursebreakers have no Pact to make.
    expect(t.j.def.goals!(t.j, 0).some((g) => g.k === 'spare' || g.k === 'use' && g.u !== undefined)).toBe(false);
  });
  it(`scn.mire-5 (14551, 14612): the rival beside Salttide makes the Pact, walks up to them for it, and strikes neither before nor after`, () => {
    /** What the rival does with B1 from here on, up to the Pact, and the last reason that it gives. */
    const plays = (t: Scene, level: 'captain' | null): { did: string[]; why: string } => {
      const pact = pactAct(t, 'B1').replace(/^ability:/, ''), did: string[] = [];
      let why = '', s = t.s;
      for (let i = 0; i < 8 && s.ask?.point === 'act' && s.ask.u === t.id('B1'); i++) {
        const q = s.ask, x = level ? think(viewFor(s, 1), q, { level, seed: 7 }) : null, d = x?.decision ?? scripted(s, q, picker(1)), a = d.act as unknown as { k: string; r?: string; t?: number[] | number; sel?: { u?: number[] }[] };
        why = x?.reason ?? '';
        did.push(a.k === 'ability' && a.r === pact ? 'pact' : [a.t ?? [], a.sel?.map((y) => y.u ?? []) ?? []].flat(2).includes(t.id('sal')) ? `${a.k} at Salttide` : a.k);
        if (did.at(-1) === 'pact') break;
        s = step(s, d).state;
        for (let n = 0; n < 40 && s.ask && s.ask.point !== 'act'; n++) s = step(s, scripted(s, s.ask, picker(1))).state;
      }
      return { did, why };
    };
    for (const level of [null, 'captain'] as const) for (const far of [false, true]) {
      const t = beside(round(quiet(rivals()), 4), 'B1');
      // 4" away, on open ground: one Move, and the 2 AP that are left.
      if (far) { const s = t.s, q = [...s.map.type.keys()].find((c) => t.gap(c, 'sal') === 4 && s.map.type[c] === 0 && s.map.elev[c] === s.map.elev[t.u('sal').sq] && s.units.every((u) => u.at !== 'in' || t.gap(c, u.sq) > 2))!; t.put('B1', q); }
      const { did, why } = plays(t, level);
      expect(did.at(-1), `${level} ${far} ${did.join()}`).toBe('pact');
      expect(did.filter((x) => /at Salttide/.test(x))).toEqual([]);
      if (level) expect(why).toMatch(/uses Salttide's Pact, because the scenario rewards it/);
      // In force: no blow at Salttide, who does nothing to Party B.
      const u = beside(round(quiet(rivals()), 4), 'B1').set((s) => { s.scen.pact = 1; });
      expect(plays(u, level).did.filter((x) => /(attack|power) at Salttide/.test(x))).toEqual([]);
    }
    const t = round(quiet(rivals()), 4), l = look(t.s, 1), sal = t.u('sal');
    expect(l.kill(sal)).toBeLessThan(0);
    expect(l.blow(sal, [0, 1])).toBeLessThan(0);
    // Nothing is lost by a blow that does no damage, and Party A has nothing to lose.
    expect(l.blow(sal, [1])).toBeCloseTo(0);
    expect(look(t.s, 0).blow(sal, [0, 1])).toBeGreaterThan(0);
  });
  it(`scn.mire-6 (14631): the goals and the panel`, () => {
    const t = quiet(scene(M6, { mode: 'pvpve' }));
    expect(t.j.def.goals!(t.j, 0).filter((g) => g.k === 'use')).toHaveLength(3);
    expect(progress(t.s)).toContainEqual({ label: 'Hoard Chests retrieved', n: 0, of: 3 });
  });
  everySize(M5);
  everySize(M6);
});
