// The weather of the Greenmark, the Ashlands, and the Undermarches (11939-11976). Every number is a line of the manuscript.
import { beforeAll, describe, expect, it } from 'vitest';
import { ready } from './kit.ts';
import { C, invariants, table, type Table } from '../kit.ts';
import { DEF, SCN } from '../../src/scenarios/registry.ts';
import { play } from '../../tools/play.ts';
import { sightMax } from '../../src/engine/space.ts';
import { avPlan } from '../../src/engine/hp.ts';
import type { State } from '../../src/engine/types.ts';

const G = 'wea.greenmark.', A = 'wea.ashlands.', U = 'wea.undermarches.';
const ALL = [...['blackwater-deluge', 'heavy-rain-and-mud', 'thick-morning-fog', 'strong-gusting-winds', 'intermittent-showers', 'dappled-sunlight'].map((x) => G + x),
  ...['ashfall-blackout', 'dust-haze', 'blistering-sun', 'unsettling-stillness', 'sudden-sand-gusts', 'clear-skies-hot-air'].map((x) => A + x),
  ...['deep-gloom-and-condensation', 'quiet-still-and-dark', 'disorienting-echoes', 'minor-cave-tremors', 'stagnant-foul-air', 'phosphorescent-bloom'].map((x) => U + x)];
let db: Awaited<ReturnType<typeof ready>>;
beforeAll(async () => { db = await ready('weather-1'); });

type Who = Record<string, unknown>;
/** A small board under one result: its rules as the setup puts them, then the battle begins. */
function sky(id: string, rows: string[], who: Who, set?: (s: State) => void): Table {
  const t = table({ rows, who: who as never });
  t.set((s) => { set?.(s); for (const r of SCN.weathers.get(id)!.rules ?? []) s.global.push({ r, id: 900, own: -1, wx: 1 }); });
  return t.run((g) => g.fire('battleStart', { u: -1 }));
}
const hero = (x: object = {}): object => ({ plain: [0, 0, 0, 0], ...x });
const pair = (x: object = {}, y: object = {}): Who => ({ A: hero(x), B: hero({ side: 1, ...y }) });
const difficult = (t: Table, x: number, y: number): boolean => t.s.patches.some((p) => p.cells.includes(t.sq(x, y)) && !!p.addTags);
const has = (t: Table, who: string, c: string): boolean => t.u(who).cond.some((x) => x.c === c);
const dis_ = (t: Table): string[] => (t.evs('damage.roll' as never)[0] as never as { dis: string[] }).dis;
const far = ['A..........B'];   // 11 squares apart
const near = ['A.....B'];       // 6 squares apart

describe('the Greenmark', () => {
  it('wea.greenmark.blackwater-deluge (11943): LOS is 6", open and cover ground are difficult, rocky ground and walls are not', () => {
    const t = sky(G + 'blackwater-deluge', ['A.c.#..B'], pair());
    expect(sightMax(t.s, t.u('A'))).toBe(12);
    expect([difficult(t, 1, 0), difficult(t, 2, 0), difficult(t, 4, 0)]).toEqual([true, true, false]);
  });
  it('wea.greenmark.blackwater-deluge (11943): a STR Check at the end of an activation outside Cover, and 1 HP on a failure', () => {
    const t = sky(G + 'blackwater-deluge', ['A.c....B'], pair());
    t.dice([20, 2]).start('A').end();
    expect([t.u('A').hp, t.left]).toEqual([19, 0]);
    t.dice([20, 15]).start('A').end();
    expect([t.u('A').hp, t.left]).toEqual([19, 0]);
    t.set((s) => { s.units[t.id('A')].sq = t.sq(2, 0); });
    t.dice().start('A').end();
    expect(t.u('A').hp).toBe(19);
  });
  it('wea.greenmark.blackwater-deluge (11943): a Monster fails without rolling', () => {
    const t = sky(G + 'blackwater-deluge', ['W......A'], { W: { m: 'mon.dire-wolf', asleep: true }, A: hero() });
    const hp = t.u('W').hp;
    t.dice().start('W').end();
    expect(t.u('W').hp).toBe(hp - 1);
  });
  it('wea.greenmark.heavy-rain-and-mud (11944): difficult ground, and Disadvantage beyond 10" only', () => {
    const bow = { rec: { items: [{ e: 'wpn.longbow', q: 1, slot: 'both' }] } };
    for (const [rows, dis] of [[far, true], [near, false], [['A.........B'], false]] as const) {
      const t = sky(G + 'heavy-rain-and-mud', [...rows], pair(bow));
      expect(difficult(t, 1, 0)).toBe(true);
      t.free().start('A').act('attack:0', 'B');
      expect(dis_(t)).toEqual(dis ? ['Heavy Rain and Mud'] : []);
    }
  });
  it('wea.greenmark.thick-morning-fog (11945): every space provides Cover, so a shot has Disadvantage', () => {
    const t = sky(G + 'thick-morning-fog', ['A...B'], pair({ rec: { items: [{ e: 'wpn.longbow', q: 1, slot: 'both' }] } }));
    expect(difficult(t, 1, 0)).toBe(false);
    t.free().start('A').act('attack:0', 'B');
    expect(dis_(t)).toEqual(['Cover']);
  });
  it('wea.greenmark.strong-gusting-winds (11946): -1 to ranged weapon damage, and a 1d6 for who is aloft, 1 to 3 slides', () => {
    const t = sky(G + 'strong-gusting-winds', ['.......', '...A...', '.......'], { A: hero(), }, (s) => { s.units[0].z = 6; });
    const sq = t.u('A').sq;
    t.dice([6, 4], ).round();
    expect([t.u('A').sq, t.left]).toEqual([sq, 0]);
    t.dice([6, 3], [8, 3]).round();
    expect(t.u('A').sq).toBe(sq + 1);
  });
  it('wea.greenmark.intermittent-showers (11947): on 1-2 the rain applies for this round alone', () => {
    const t = sky(G + 'intermittent-showers', far, pair());
    t.dice([6, 2]).round();
    expect([difficult(t, 1, 0), t.s.global.some((x) => C.rules.get(x.r)?.name === 'Heavy Rain and Mud')]).toEqual([true, true]);
    t.dice([6, 3]).round();
    expect([difficult(t, 1, 0), t.s.global.some((x) => C.rules.get(x.r)?.name === 'Heavy Rain and Mud')]).toEqual([false, false]);
    expect(invariants(t.s)).toEqual([]);
  });
  it('wea.greenmark.dappled-sunlight (11948): no effect', () => { expect(SCN.weathers.get(G + 'dappled-sunlight')!.rules).toEqual([]); });
});

describe('the Ashlands', () => {
  it('wea.ashlands.ashfall-blackout (11954): Darkness, difficult ground, and 1 HP outside Cover without a Check', () => {
    const t = sky(A + 'ashfall-blackout', ['A.c....B'], pair());
    expect(t.s.zones.some((z) => z.dark === 'normal')).toBe(true);
    expect([difficult(t, 1, 0), difficult(t, 2, 0)]).toEqual([true, true]);
    t.dice().start('A').end();
    expect(t.u('A').hp).toBe(19);
    t.set((s) => { s.units[t.id('B')].sq = t.sq(2, 0); });
    t.start('B').end();
    expect(t.u('B').hp).toBe(20);
  });
  it('wea.ashlands.dust-haze (11955): beyond 10" a target has Cover, and at the end of the round each Hero in the open checks STR', () => {
    const t = sky(A + 'dust-haze', ['A..........B', 'c.C.....W...'], { A: hero(), B: hero({ side: 1 }), C: hero(), W: { m: 'mon.dire-wolf', asleep: true } });
    const hp = t.u('W').hp;
    t.set((s) => { s.units[t.id('C')].sq = t.sq(0, 1); });
    // C stands in Cover, and the wolf is no Hero.
    t.dice([20, 2], [20, 19]).round();
    expect([t.u('A').hp, t.u('B').hp, t.u('C').hp, t.u('W').hp, t.left]).toEqual([19, 20, 20, hp, 0]);
  });
  it('wea.ashlands.dust-haze (11955): a shot at more than 10" has Disadvantage', () => {
    const bow = { rec: { items: [{ e: 'wpn.longbow', q: 1, slot: 'both' }] } };
    for (const [rows, dis] of [[far, true], [['A.........B'], false]] as const) {
      const t = sky(A + 'dust-haze', [...rows], pair(bow));
      t.free().start('A').act('attack:0', 'B');
      expect(dis_(t)).toEqual(dis ? ['Cover'] : []);
    }
  });
  const sun = A + 'blistering-sun';
  it('wea.ashlands.blistering-sun (11956): 1 fire damage after 2 AP of Move or an Attack, not after 1 AP of Move', () => {
    const t = sky(sun, ['A..............', '..............B'], pair());
    t.start('A').move(3, 0).end();
    expect(t.u('A').hp).toBe(20);
    t.round().start('A').move(8, 0).move(13, 0).end();
    expect(t.u('A').hp).toBe(19);
  });
  it('wea.ashlands.blistering-sun (11956): a declared Waterskin spends 1 use and negates it for the rest of the adventure', () => {
    const t = sky(sun, ['A.............B'], pair({ rec: { items: [{ e: 'gear.waterskin', q: 1 }] } }));
    t.say('Declare a Waterskin', 'yes').start('A').move(5, 0).move(10, 0).end();
    expect([t.u('A').hp, t.u('A').items.filter((i) => i.e === 'gear.waterskin').reduce((n, i) => n + i.q, 0)]).toEqual([20, 0]);
    t.round().start('A').move(9, 0).move(8, 0).end();
    expect(t.u('A').hp).toBe(20);
  });
  it('wea.ashlands.unsettling-stillness (11957): Spot Checks have Disadvantage', () => {
    const t = sky(A + 'unsettling-stillness', ['A.........B'], pair({}, { hidden: true }));
    t.dice([20, 18], [20, 2]).start('A').act('spot', 'B');
    expect([t.evs('check')[0].total, t.left]).toEqual([2, 0]);
  });
  it('wea.ashlands.sudden-sand-gusts (11958): on 1-2 one Hero of each party slides 1" and is Blinded on a failed STR Check', () => {
    const t = sky(A + 'sudden-sand-gusts', ['.......', '.A...B.', '.......'], pair());
    t.set((s) => { s.parties[0]!.leader = t.id('A'); s.parties[1]!.leader = t.id('B'); });
    const [a, b] = [t.u('A').sq, t.u('B').sq];
    t.dice([6, 3]).run((g) => g.fire('monsterPhaseStart', { u: -1 }));
    expect([t.u('A').sq, t.left]).toEqual([a, 0]);
    t.dice([6, 2], [8, 3], [20, 2], [8, 7], [20, 19]).run((g) => g.fire('monsterPhaseStart', { u: -1 }));
    expect([t.u('A').sq, t.u('B').sq, has(t, 'A', 'blinded'), has(t, 'B', 'blinded'), t.left]).toEqual([a + 1, b - 1, true, false, 0]);
  });
  it('wea.ashlands.clear-skies-hot-air (11959): no effect', () => { expect(SCN.weathers.get(A + 'clear-skies-hot-air')!.rules).toEqual([]); });
});

describe('the Undermarches', () => {
  const gloom = U + 'deep-gloom-and-condensation';
  it('wea.undermarches.deep-gloom-and-condensation (11967): Darkness, but own lighting of a scenario goes first', () => {
    expect(sky(gloom, near, pair()).s.zones.some((z) => z.dark === 'normal')).toBe(true);
    expect(sky(gloom, near, pair(), (s) => { s.scen.ownLight = 1; }).s.zones.some((z) => z.dark === 'normal')).toBe(false);
  });
  it('wea.undermarches.deep-gloom-and-condensation (11967): -1 AV for a Monster with AV 1 or more, and none for one without', () => {
    const t = sky(gloom, ['W..O...A'], { W: { m: 'mon.dire-wolf' }, O: { m: 'mon.dire-wolf', av: 2 }, A: hero() });
    const av = (w: string): number => avPlan(t.s, t.u(w), null, t.id('A'), false).n;
    expect([av('O'), av('W')]).toEqual([1, t.u('W').av ? t.u('W').av - 1 : 0]);
  });
  it('wea.undermarches.deep-gloom-and-condensation (11967): -1 on the AD of non-metal Chest armour, not of metal', () => {
    for (const [e, d] of [['arm.leather-coat', -1], ['arm.mail-shirt', 0]] as const) {
      const t = sky(gloom, near, pair({ rec: { items: [{ e, q: 1, slot: 'chest' }] } }));
      const dry = table({ rows: near, who: pair({ rec: { items: [{ e, q: 1, slot: 'chest' }] } }) as never });
      expect(avPlan(t.s, t.u('A'), null, t.id('B'), false).n - avPlan(dry.s, dry.u('A'), null, dry.id('B'), false).n, e).toBe(d);
    }
  });
  it('wea.undermarches.deep-gloom-and-condensation (11967): Disadvantage beyond 6", and none with Darkvision that reaches', () => {
    const bow = { rec: { items: [{ e: 'wpn.longbow', q: 1, slot: 'both' }] } };
    for (const [rows, x, dis] of [[['A......B'], {}, true], [['A.....B'], {}, false], [['A......B'], { rules: ['fx.w1.eyes'] }, false]] as const) {
      if (!C.rules.has('fx.w1.eyes')) C.addRule('fx.w1.eyes', 'fx.w1.eyes', { name: 'Eyes', mods: [{ q: 'darkvision', v: 12 }] });
      const t = sky(gloom, [...rows], pair({ ...bow, ...x }), (s) => { s.scen.ownLight = 1; });
      t.free().start('A').act('attack:0', 'B');
      expect(dis_(t)).toEqual(dis ? ['Deep Gloom and Condensation'] : []);
    }
  });
  it('wea.undermarches.quiet-still-and-dark (11968): Darkness and nothing else', () => {
    const t = sky(U + 'quiet-still-and-dark', near, pair());
    expect([t.s.zones.map((z) => z.dark), difficult(t, 1, 0)]).toEqual([['normal'], false]);
  });
  const loud = U + 'disorienting-echoes';
  it('wea.undermarches.disorienting-echoes (11969): doubles the range of what says it is a sound, and wakes Resting groups within 12"', () => {
    if (!C.acts.has('fx.w1.roar#act.roar')) C.addRule('fx.w1.roar', 'fx.w1.roar', { name: 'Roar', tags: ['sound'], acts: [{ id: 'roar', name: 'Roar', cost: { ap: 1 }, harmful: false, tags: ['sound'], target: [{ t: 'unit', who: 'enemy', range: 4 }], do: [] }], mods: [] });
    const rows = ['A.......B........W...........X'];
    const who = { A: hero({ rules: ['fx.w1.roar'] }), B: hero({ side: 1 }), W: { m: 'mon.dire-wolf', asleep: true, group: 1 }, X: { m: 'mon.dire-wolf', asleep: true, group: 2 } };
    const dry = table({ rows, who: who as never });
    dry.start('A');
    expect(dry.no('ability:fx.w1.roar#act.roar', 'B')).toBeTruthy();   // 8" away, Range 4"
    const t = sky(loud, rows, who);
    t.start('A').act('ability:fx.w1.roar#act.roar', 'B');
    expect(t.s.groups.map((g) => g.awake)).toEqual([false, false]);   // 17" and 29" away
    const u = sky(loud, ['A.......B..W.................X'], who);
    u.start('A').act('ability:fx.w1.roar#act.roar', 'B');
    expect(u.s.groups.map((g) => g.awake)).toEqual([true, false]);
  });
  it('wea.undermarches.disorienting-echoes (11969): a quiet ability wakes nobody', () => {
    if (!C.acts.has('fx.w1.hush#act.hush')) C.addRule('fx.w1.hush', 'fx.w1.hush', { name: 'Hush', acts: [{ id: 'hush', name: 'Hush', cost: { ap: 1 }, harmful: false, do: [] }] });
    const t = sky(loud, ['A..W'], { A: hero({ rules: ['fx.w1.hush'] }), W: { m: 'mon.dire-wolf', asleep: true } });
    t.start('A').act('ability:fx.w1.hush#act.hush');
    expect(t.s.groups[0].awake).toBe(false);
  });
  it('wea.undermarches.minor-cave-tremors (11970): one quadrant checks DEX, and a failure slides 1"', () => {
    // A board of 24 by 12 squares: the quadrants split at column 12 and row 6.
    const rows = ['A......................B', ...Array(10).fill('.'), 'C'];
    const t = sky(U + 'minor-cave-tremors', rows, { A: hero(), B: hero({ side: 1 }), C: hero() });
    const [a, b, c] = [t.u('A').sq, t.u('B').sq, t.u('C').sq];
    t.dice([4, 2], [20, 2], [8, 5]).round();
    expect([t.u('A').sq, t.u('B').sq, t.u('C').sq, t.left]).toEqual([a, b + 24, c, 0]);
    t.dice([4, 1], [20, 19]).round();
    expect([t.u('A').sq, t.left]).toEqual([a, 0]);
  });
  const foul = U + 'stagnant-foul-air';
  it('wea.undermarches.stagnant-foul-air (11971): 3 AP in one activation call for a STR Check, 2 AP do not', () => {
    const t = sky(foul, ['A.......................', '.......................B'], pair());
    t.dice().start('A').move(5, 0).move(10, 0).end();
    expect(has(t, 'A', 'weakened')).toBe(false);
    t.round().dice([20, 2]).start('A').move(9, 0).move(8, 0).move(7, 0).end();
    expect([has(t, 'A', 'weakened'), t.left]).toEqual([true, 0]);
    t.round();
    expect(has(t, 'A', 'weakened')).toBe(false);
  });
  it('wea.undermarches.phosphorescent-bloom (11972): Light and nothing else', () => { expect(SCN.weathers.get(U + 'phosphorescent-bloom')!.rules).toEqual([]); });
});

describe('the clauses between', () => {
  const sword = { rec: { items: [{ e: 'wpn.longbow', q: 1, slot: 'both' }] } };
  it('wea.greenmark.strong-gusting-winds (11946): a ranged weapon hit does 1 less', () => {
    const t = sky(G + 'strong-gusting-winds', ['A.....B'], pair(sword)), u = table({ rows: ['A.....B'], who: pair(sword) as never });
    for (const x of [t, u]) x.dice([8, 5]).start('A').act('attack:0', 'B');
    expect([t.u('B').hp - u.u('B').hp, u.u('B').hp < 20]).toEqual([1, true]);
  });
  it('wea.ashlands.blistering-sun (11956): an Attack action alone counts', () => {
    const t = sky(A + 'blistering-sun', ['A.....B'], pair(sword));
    t.free().start('A').act('attack:0', 'B').end();
    expect(t.u('A').hp).toBe(19);
  });
  it('wea.ashlands.dust-haze (11955): the Weather does nothing to who ignores it', () => {
    if (!C.rules.has('fx.w1.calm')) C.addRule('fx.w1.calm', 'fx.w1.calm', { name: 'Calm', mods: [{ q: 'noWeather' }] });
    const t = sky(A + 'dust-haze', ['A......B'], pair({ rules: ['fx.w1.calm'] }));
    t.dice([20, 2]).round();
    expect([t.u('A').hp, t.u('B').hp, t.left]).toEqual([20, 19, 0]);
  });
  it('wea.ashlands.unsettling-stillness (11957): an Interact Check about speech has Disadvantage, one about a lock does not', () => {
    for (const [id, about] of [['fx.w1.ask', 'speech'], ['fx.w1.pick', 'lock']]) if (!C.acts.has(`${id}#act.go`)) C.addRule(id, id, { name: id, acts: [{ id: 'go', name: id, cost: { ap: 1 }, harmful: false, interact: true, do: [{ op: 'check', who: 'self', ab: 'INT', about }] }] });
    const t = sky(A + 'unsettling-stillness', ['A..B'], pair({ rules: ['fx.w1.ask', 'fx.w1.pick'] }));
    t.dice([20, 9], [20, 8], [20, 7]).start('A').act('ability:fx.w1.ask#act.go').act('ability:fx.w1.pick#act.go');
    expect([t.evs('check' as never).map((e) => (e as never as { dis: string[] }).dis.length), t.left]).toEqual([[1, 0], 0]);
  });
  it('wea.undermarches.disorienting-echoes (11969): speech of a Special Ability wakes, and the roar of a Monster does not', () => {
    if (!C.acts.has('fx.w1.chant#act.chant')) C.addRule('fx.w1.chant', 'fx.w1.chant', { name: 'Chant', tags: ['speech'], acts: [{ id: 'chant', name: 'Chant', cost: { ap: 1 }, harmful: false, tags: ['speech'], do: [] }] });
    const t = sky(U + 'disorienting-echoes', ['A......W'], { A: hero({ rules: ['fx.w1.chant'] }), W: { m: 'mon.dire-wolf', asleep: true } });
    t.start('A').act('ability:fx.w1.chant#act.chant');
    expect(t.s.groups[0].awake).toBe(true);
    const u = sky(U + 'disorienting-echoes', ['V...........W'], { V: { m: 'mon.dire-wolf', group: 2, rules: ['fx.w1.chant'] }, W: { m: 'mon.dire-wolf', asleep: true } });
    u.start('V', { manual: true }).end();
    expect(u.s.groups[0].awake).toBe(false);
  });
});

describe('random games', () => {
  for (const id of ALL) it(`${id}: random games come to an end`, () => {
    for (const [mode, size] of [['pve', 1], ['pvpve', 2], ['pve', 3], ['pvpve', 4]] as const) {
      const r = play(db, { seed: 7 + size, scenario: 'scn.greenmark-1', mode, size, variants: ['auto-setup', 'sec:none', `wea:${id}`] }, { every: 10 });
      expect(r.bad, `${mode} ${size}`).toBeUndefined();
      expect(r.rounds).toBeLessThanOrEqual(DEF.of({ opts: { scenario: 'scn.greenmark-1' } } as State)!.rounds);
    }
  }, 240000);
});
