// The audit of weather-1 (11939-11976). Every expected value is worked out from the text.
import { beforeAll, describe, expect, it } from 'vitest';
import { ready } from './kit.ts';
import { C, legal, table, type Table } from '../kit.ts';
import { SCN } from '../../src/scenarios/registry.ts';
import { avPlan } from '../../src/engine/hp.ts';
import { ctx } from '../../src/engine/flow.ts';
import { sum } from '../../src/engine/query.ts';
import { TAG, type Op, type State } from '../../src/engine/types.ts';

const G = 'wea.greenmark.', A = 'wea.ashlands.', U = 'wea.undermarches.';
beforeAll(async () => {
  await ready('weather-1', 'psychic-1', 'potion-2');
  const add = (id: string, spec: object): void => { if (!C.rules.has(id)) C.addRule(id, id, spec as never); };
  add('fx.aw1.sand', { name: 'Sand Cloak', mods: [{ q: 'noWeather', v: 'sand' }] });
  add('fx.aw1.wings', { name: 'Wings', mods: [{ q: 'fly', v: 6 }, { q: 'custom', if: "e('k') == 'hover'" }] });
  add('fx.aw1.eyes', { name: 'Eyes', mods: [{ q: 'darkvision', v: 6 }] });
  add('fx.aw1.roar', { name: 'Roar', tags: ['sound'], acts: [{ id: 'roar', name: 'Roar', cost: { ap: 1 }, harmful: false, tags: ['sound'], do: [] }] });
});

type Who = Record<string, unknown>;
function sky(id: string, rows: string[], who: Who, set?: (s: State) => void): Table {
  const t = table({ rows, who: who as never });
  t.set((s) => { set?.(s); for (const r of SCN.weathers.get(id)!.rules ?? []) s.global.push({ r, id: 900, own: -1, wx: 1 }); });
  return t.run((g) => g.fire('battleStart', { u: -1 }));
}
const hero = (x: object = {}): object => ({ plain: [0, 0, 0, 0], ...x });
const pair = (x: object = {}, y: object = {}): Who => ({ A: hero(x), B: hero({ side: 1, ...y }) });
const items = (...e: [string, string?][]): object => ({ rec: { items: e.map(([x, slot]) => ({ e: x, q: 1, ...(slot ? { slot } : {}) })) } });
const bow = items(['wpn.longbow', 'both']);
const DART = 'pow.arcane.arcane-dart';   // Range 12", 1d4 arcane (5470)
const mage = { plain: [0, 0, 2, 0], nrg: 9, rec: { cls: 'cls.wizard', powers: [DART] } };
const difficult = (t: Table, x: number, y: number): boolean => t.s.patches.some((p) => p.cells.includes(t.sq(x, y)) && !!((p.addTags ?? 0) & TAG.difficult));
const has = (t: Table, who: string, c: string): boolean => t.u(who).cond.some((x) => x.c === c);
const dis = (t: Table): string[] => (t.evs('damage.roll' as never).at(-1) as never as { dis: string[] }).dis;
const shift = (t: Table): Table => t.run((g) => {
  const ops: Op[] = [{ op: 'weather', until: 'roundEnd', rule: { name: 'Blue Skies' } }];
  if (!C.progs.has('fx.aw1.shift#do')) C.addProg('fx.aw1.shift#do', 'fx.aw1.shift', ops);
  g.push('prog', { c: ctx({ self: 0, tgt: 0, by: 0, own: 0, ent: 'fx.aw1.shift' }), ps: [{ p: 'fx.aw1.shift#do', i: 0 }] });
});

describe('audit: the Greenmark', () => {
  it('audit wea.greenmark.blackwater-deluge (11943): Indoors and Rocky ground stays as it is', () => {
    const t = sky(G + 'blackwater-deluge', ['A.c....B'], pair(), (s) => {
      s.map.tags[3] |= TAG.indoors; s.terrKey += '!';
      s.map.features.push({ id: 'rock', name: 'Rocks', type: 0, tags: 0, cells: [4], sem: ['rocky'] }); s.map.feat[4] = s.map.features.length - 1;
    });
    expect([1, 2, 3, 4, 5].map((x) => difficult(t, x, 0))).toEqual([true, true, false, false, true]);
  });
  it('audit wea.greenmark.blackwater-deluge (11943): a shot reaches 6" and not 7"', () => {
    const at = (row: string): string | null => { const t = sky(G + 'blackwater-deluge', [row], pair(bow)); return t.start('A').no('attack:0', 'B'); };
    expect(at('A.....B')).toBeNull();
    expect(at('A......B')).toBeTruthy();
  });
  it('audit wea.greenmark.heavy-rain-and-mud (11944): "ranged attacks" are no Powers', () => {
    const t = sky(G + 'heavy-rain-and-mud', ['A..........B'], pair(mage));
    t.dice([20, 15], [4, 2]).start('A').act(`power:${DART}`, 'B');
    expect([dis(t), t.u('B').hp]).toEqual([[], 18]);
  });
  it('audit wea.greenmark.thick-morning-fog (11945): Light, and Cover against a Power as well', () => {
    const t = sky(G + 'thick-morning-fog', ['A...B'], pair(mage));
    expect(t.s.zones.some((z) => z.dark)).toBe(false);
    t.dice([20, 15], [20, 16], [4, 4], [4, 1]).start('A').act(`power:${DART}`, 'B');
    expect([(t.evs('check' as never)[0] as never as { dis: string[] }).dis, t.left]).toEqual([['Cover'], 0]);
  });
  it('audit wea.greenmark.strong-gusting-winds (11946): Powers are unaffected, and 1 HP of a thrown weapon is lost', () => {
    const t = sky(G + 'strong-gusting-winds', ['A...B'], pair(mage));
    t.dice([20, 15], [4, 3]).start('A').act(`power:${DART}`, 'B');
    expect(t.u('B').hp).toBe(17);
    const k = items(['wpn.throwing-knives', 'main']), row = ['A...B'];
    const w = sky(G + 'strong-gusting-winds', row, pair(k)), d = table({ rows: row, who: pair(k) as never });
    for (const x of [w, d]) x.dice([4, 3]).start('A').act('attack:0:thrown', 'B');
    expect(w.u('B').hp - d.u('B').hp).toBe(1);
  });
  it('audit wea.greenmark.strong-gusting-winds (11946): the air is Difficult Terrain for a flier, so 6" reach 3"', () => {
    const who = pair({ rules: ['fx.aw1.wings'], spd: 6 }), rows = ['A..........B'];
    const t = sky(G + 'strong-gusting-winds', rows, who).start('A'), d = table({ rows, who: who as never }).start('A');
    const fly = (x: Table, to: number): boolean => !!legal.path(x.s, x.id('A'), 'fly', to, []);
    expect([fly(d, 6), fly(t, 3), fly(t, 4)]).toEqual([true, true, false]);
  });
  it('audit wea.greenmark.strong-gusting-winds (11946): nobody on the ground is rolled for, though they can fly', () => {
    const t = sky(G + 'strong-gusting-winds', ['A...B'], pair({ rules: ['fx.aw1.wings'] }));
    t.dice().round();
    expect([t.u('A').sq, t.left]).toEqual([0, 0]);
  });
  it('audit wea.greenmark.intermittent-showers (11947): rain beyond 10" is at an end under a Weather Shift, mud and aim alike', () => {
    const wet = sky(G + 'intermittent-showers', ['A..........B'], pair(bow));
    wet.dice([6, 1]).round().free().start('A').act('attack:0', 'B');
    expect(dis(wet)).toEqual(['Heavy Rain and Mud']);
    const t = sky(G + 'intermittent-showers', ['A..........B'], pair(bow));
    t.dice([6, 1]).round().free(); shift(t);
    t.start('A').act('attack:0', 'B');
    expect(dis(t)).toEqual([]);
  });
  it('audit wea.greenmark.dappled-sunlight (11948): Light, and nothing on the ground', () => {
    const t = sky(G + 'dappled-sunlight', ['A..B'], pair());
    expect([t.s.zones, t.s.patches, t.s.global.filter((x) => x.wx)]).toEqual([[], [], []]);
  });
});

describe('audit: the Ashlands', () => {
  it('audit wea.ashlands.ashfall-blackout (11954): Monsters and companions breathe ash too, and walls stay walls', () => {
    const t = sky(A + 'ashfall-blackout', ['W.#...P'], { W: { m: 'mon.dire-wolf', asleep: true }, P: { hire: 'pet.bear' }, A: hero() });
    const [w, p] = [t.u('W').hp, t.u('P').hp];
    expect(difficult(t, 2, 0)).toBe(false);
    t.start('W').end().start('P').end();
    expect([t.u('W').hp, t.u('P').hp]).toEqual([w - 1, p - 1]);
  });
  it('audit wea.ashlands.dust-haze (11955): Cover against a Power beyond 10" as well, and AV is no help against the HP loss', () => {
    const t = sky(A + 'dust-haze', ['A..........B'], pair(mage, { av: 5 }));
    t.dice([20, 15], [20, 16], [4, 4], [4, 1]).start('A').act(`power:${DART}`, 'B');
    expect([(t.evs('check' as never)[0] as never as { dis: string[] }).dis, t.left]).toEqual([['Cover'], 0]);
    const u = sky(A + 'dust-haze', ['A..B'], pair({}, { av: 5 }));
    u.dice([20, 19], [20, 2]).round();
    expect([u.u('A').hp, u.u('B').hp]).toEqual([20, 19]);
  });
  it('audit wea.ashlands.blistering-sun (11956): 1 AP of Move and a Shift are not enough, and a Monster never suffers', () => {
    const t = sky(A + 'blistering-sun', ['A...........B'], pair());
    t.start('A').move(3, 0).shift(4, 0).end();
    expect(t.u('A').hp).toBe(20);
    const m = sky(A + 'blistering-sun', ['W.A'], { W: { m: 'mon.dire-wolf' }, A: hero({ hp: 90 }) }), hp = m.u('W').hp;
    m.start('W').end();
    expect(m.u('W').hp).toBe(hp);
  });
  it('audit wea.ashlands.blistering-sun (11956): declining the Waterskin keeps it, and it can be declared in a later round', () => {
    const t = sky(A + 'blistering-sun', ['A.............B'], pair(items(['gear.waterskin'])));
    const skins = (): number => t.u('A').items.reduce((n, i) => n + (i.e === 'gear.waterskin' ? i.q : 0), 0);
    t.start('A').move(5, 0).move(8, 0).end();
    expect([t.u('A').hp, skins()]).toEqual([19, 1]);
    t.round().say('Declare a Waterskin', 'yes').start('A').move(5, 0).move(2, 0).end();
    expect([t.u('A').hp, skins()]).toEqual([19, 0]);
  });
  it('audit wea.ashlands.unsettling-stillness (11957): the Checks of others stay plain', () => {
    const t = sky(A + 'unsettling-stillness', ['A..B'], pair());
    C.addProg('fx.aw1.str#do', 'fx.aw1.str', [{ op: 'check', who: 'self', ab: 'STR' }]);
    t.dice([20, 9]).run((g) => g.push('prog', { c: ctx({ self: 0, tgt: 0, by: 0, own: 0, ent: 'fx.aw1.str' }), ps: [{ p: 'fx.aw1.str#do', i: 0 }] }));
    expect(t.left).toBe(0);
  });
  it('audit wea.ashlands.sudden-sand-gusts (11958): the Hero is drawn from the whole party, and one who ignores sand is spared', () => {
    const t = sky(A + 'sudden-sand-gusts', ['.......', '.A...C.', '.......'], { A: hero({ rules: ['fx.aw1.sand'] }), C: hero() });
    t.set((s) => { s.parties[0]!.leader = t.id('A'); });
    const [a, c] = [t.u('A').sq, t.u('C').sq];
    t.dice([6, 1], [2, 1]).run((g) => g.fire('monsterPhaseStart', { u: -1 }));
    expect([t.u('A').sq, t.u('C').sq, has(t, 'A', 'blinded'), t.left]).toEqual([a, c, false, 0]);
    t.dice([6, 1], [2, 2], [8, 3], [20, 2]).run((g) => g.fire('monsterPhaseStart', { u: -1 }));
    expect([t.u('A').sq, t.u('C').sq, has(t, 'C', 'blinded'), t.left]).toEqual([a, c + 1, true, 0]);
  });
  it('audit wea.ashlands.clear-skies-hot-air (11959): Light, and nothing on the ground', () => {
    const t = sky(A + 'clear-skies-hot-air', ['A..B'], pair());
    expect([t.s.zones, t.s.patches]).toEqual([[], []]);
  });
});

describe('audit: the Undermarches', () => {
  const gloom = U + 'deep-gloom-and-condensation';
  it('audit wea.undermarches.deep-gloom-and-condensation (11967): Darkvision 6" is no help at 7", and Powers are no attacks', () => {
    const own = (s: State): void => { s.scen.ownLight = 1; };
    const t = sky(gloom, ['A......B'], pair({ ...bow, rules: ['fx.aw1.eyes'] }), own);
    t.free().start('A').act('attack:0', 'B');
    expect(dis(t)).toEqual(['Deep Gloom and Condensation']);
    const p = sky(gloom, ['A......B'], pair(mage), own);
    p.dice([20, 15], [4, 2]).start('A').act(`power:${DART}`, 'B');
    expect(dis(p)).toEqual([]);
  });
  it('audit wea.undermarches.deep-gloom-and-condensation (11967): no Chest armour, no loss for a Hero with other AV', () => {
    const t = sky(gloom, ['A..B'], pair({ av: 3 }));
    expect(avPlan(t.s, t.u('A'), null, t.id('B'), false).n).toBe(3);
  });
  it('audit wea.undermarches.quiet-still-and-dark (11968): a scenario with its own lighting keeps it', () => {
    expect(sky(U + 'quiet-still-and-dark', ['A..B'], pair(), (s) => { s.scen.ownLight = 1; }).s.zones).toEqual([]);
  });
  it('audit wea.undermarches.disorienting-echoes (11969): an Animal Companion is a Hireling (3256), and wakes at 12" but not at 13"', () => {
    for (const [row, awake] of [['P...........W', true], ['P............W', false]] as const) {
      const t = sky(U + 'disorienting-echoes', [row], { P: { hire: 'pet.bear', ap: 3, rules: ['fx.aw1.roar'] }, W: { m: 'mon.dire-wolf', asleep: true } });
      t.start('P').act('ability:fx.aw1.roar#act.roar');
      expect(t.s.groups[0].awake, row).toBe(awake);
    }
  });
  it('audit wea.undermarches.minor-cave-tremors (11970): a Monster fails without a roll, and each who fails has a direction of their own', () => {
    const rows = ['A......................B', ...Array(10).fill('.'), '..................W...C.'];
    const t = sky(U + 'minor-cave-tremors', rows, { A: hero(), B: hero(), C: hero(), W: { m: 'mon.dire-wolf', asleep: true } });
    const [a, b, c, w] = ['A', 'B', 'C', 'W'].map((x) => t.u(x).sq);
    // Quadrant 4 is the lower right one. C fails and goes West, the wolf goes North.
    t.dice([4, 4], [20, 2], [8, 7], [8, 1]).round();
    expect([t.u('A').sq, t.u('B').sq, t.u('C').sq, t.u('W').sq, t.left]).toEqual([a, b, c - 1, w - 24, 0]);
  });
  it('audit wea.undermarches.stagnant-foul-air (11971): AP of different actions add up, a pass is free, and Monsters are spared', () => {
    const t = sky(U + 'stagnant-foul-air', ['A.....B'], pair({ ...bow, ap: 4 }));
    t.dice([8, 3], [20, 19]).start('A').move(1, 0).shift(2, 0).act('attack:0', 'B').end();
    expect([has(t, 'A', 'weakened'), t.left]).toEqual([false, 0]);
    const m = sky(U + 'stagnant-foul-air', ['W......A'], { W: { m: 'mon.dire-wolf' }, A: hero({ hp: 90 }) });
    m.start('W').end();
    expect(has(m, 'W', 'weakened')).toBe(false);
  });
  it('audit wea.undermarches.phosphorescent-bloom (11972): Light', () => {
    expect(sky(U + 'phosphorescent-bloom', ['A..B'], pair()).s.zones).toEqual([]);
  });
});

describe('the closer: corrections of weather-1', () => {
  const nat = (k: string): object => ({ m: k });
  it('close wea.greenmark.heavy-rain-and-mud (11944): a thrown weapon is a ranged attack, a Shift ends the Disadvantage, and Impassable ground is unchanged', () => {
    const spear = items(['wpn.throwing-knives', 'main']);
    if (!C.rules.has('fx.cw1.arm')) C.addRule('fx.cw1.arm', 'fx.cw1.arm', { name: 'Long Arm', mods: [{ q: 'range', v: 12 }] } as never);
    const t = sky(G + 'heavy-rain-and-mud', ['A..........B', '#.'], pair({ ...spear, rules: ['fx.cw1.arm'] }));
    expect([0, 1].map((x) => difficult(t, x, 1))).toEqual([false, true]);
    t.start('A').act('attack:0:thrown', 'B');
    expect(dis(t)).toEqual(['Heavy Rain and Mud']);
    const u = sky(G + 'heavy-rain-and-mud', ['A..........B'], pair(bow));
    shift(u).start('A').act('attack:0', 'B');
    expect(dis(u)).toEqual([]);
  });
  it('close wea.greenmark.heavy-rain-and-mud (11944): the distance to a Large target is that to its nearest square', () => {
    for (const [row, want] of [['A.........W', []], ['A..........W', ['Heavy Rain and Mud']]] as const) {
      const t = sky(G + 'heavy-rain-and-mud', [row], { A: hero(bow), W: nat('mon.gorebeak-bear') });
      t.start('A').act('attack:0', 'W');
      expect(dis(t), row).toEqual(want);
    }
  });
  it('close wea.greenmark.intermittent-showers (11947): the aim suffers where all ground is Indoors too, and a roll of 3 brings nothing', () => {
    for (const [die, want] of [[2, ['Heavy Rain and Mud']], [3, []]] as const) {
      const t = sky(G + 'intermittent-showers', ['A..........B'], pair(bow), (s) => { for (let q = 0; q < s.map.tags.length; q++) s.map.tags[q] |= TAG.indoors; s.terrKey += '!'; });
      t.dice([6, die]).round();
      expect(difficult(t, 3, 0)).toBe(false);
      t.free().start('A').act('attack:0', 'B');
      expect(dis(t), String(die)).toEqual(want);
    }
  });
  it('close wea.greenmark.intermittent-showers (11947): after the Shift is over the rain of a new round is back', () => {
    const t = sky(G + 'intermittent-showers', ['A..........B'], pair(bow));
    t.dice([6, 1]).round(); shift(t);
    t.dice([6, 2]).round().free().start('A').act('attack:0', 'B');
    expect([dis(t), difficult(t, 3, 0)]).toEqual([['Heavy Rain and Mud'], true]);
  });
  it('close wea.ashlands.sudden-sand-gusts (11958): a Hireling and an Animal Companion are no Heroes, and one Hero needs no draw', () => {
    const t = sky(A + 'sudden-sand-gusts', ['.......', '.A.H.P.', '.......'], { A: hero(), H: { hire: 'hire.guard' }, P: { hire: 'pet.bear' } });
    const at = ['A', 'H', 'P'].map((x) => t.u(x).sq);
    t.dice([6, 2], [8, 1], [20, 19]).run((g) => g.fire('monsterPhaseStart', { u: -1 }));
    expect([['A', 'H', 'P'].map((x) => t.u(x).sq), has(t, 'A', 'blinded'), t.left]).toEqual([[at[0] - 24, at[1], at[2]], false, 0]);
  });
  it('close wea.ashlands.sudden-sand-gusts (11958): against a wall the Hero stays, and is Blinded all the same', () => {
    const t = sky(A + 'sudden-sand-gusts', ['.......', '.A#....', '.......'], { A: hero() }), a = t.u('A').sq;
    t.dice([6, 1], [8, 3], [20, 2]).run((g) => g.fire('monsterPhaseStart', { u: -1 }));
    expect([t.u('A').sq, has(t, 'A', 'blinded')]).toEqual([a, true]);
  });
  const gloom = U + 'deep-gloom-and-condensation', lit = (s: State): void => { s.scen.ownLight = 1; };
  it('close wea.undermarches.deep-gloom-and-condensation (11967): Mind Link ignores penalties from Darkness (7228), Superior Blindsight within 18" (4277)', () => {
    const shot = (rules: string[], row = 'A.......B'): string[] => { const t = sky(gloom, [row], pair({ ...bow, rules }), lit); t.start('A').act('attack:0', 'B'); return dis(t); };
    const id = (ent: string): string => [...C.rules.values()].find((r) => r.ent === ent)!.path;
    expect(shot([])).toEqual(['Deep Gloom and Condensation']);
    expect(shot([id('pow.psychic.mind-link')])).toEqual([]);
    expect(shot([id('pot.t4.potion-of-superior-blindsight')])).toEqual([]);
  });
  it('close wea.undermarches.deep-gloom-and-condensation (11967): the dampness reaches a Hireling and an Animal Companion in non-metal armour', () => {
    for (const hire of ['hire.guard', 'pet.bear']) for (const [e, want] of [['arm.leather-coat', -1], ['arm.half-plate', 0]] as const) {
      const t = sky(gloom, ['P..A'], { P: { hire }, A: hero() }), d = table({ rows: ['P..A'], who: { P: { hire }, A: hero() } as never });
      for (const x of [t, d]) x.set((s) => { const u = s.units[x.id('P')]; u.items = [{ e, q: 1, slot: 'chest' }] as never; });
      const n = (x: Table): number => sum(x.s, 'ad', x.id('P'));
      expect(n(t) - n(d), `${hire} ${e}`).toBe(want);
    }
  });
  it('close wea.undermarches.disorienting-echoes (11969): twice the Range to the inch, for a Monster as well, and a Shift silences the echo', () => {
    if (!C.rules.has('fx.cw1.cry')) C.addRule('fx.cw1.cry', 'fx.cw1.cry', { name: 'Cry', tags: ['sound'], acts: [{ id: 'cry', name: 'Cry', cost: { ap: 1 }, harmful: false, tags: ['sound'], target: [{ t: 'unit', who: 'enemy', range: 4 }], do: [] }] } as never);
    const go = 'ability:fx.cw1.cry#act.cry', id = U + 'disorienting-echoes';
    expect(sky(id, ['A.......B'], pair({ rules: ['fx.cw1.cry'] })).start('A').no(go, 'B')).toBeNull();
    expect(sky(id, ['A........B'], pair({ rules: ['fx.cw1.cry'] })).start('A').no(go, 'B')).toBeTruthy();
    const w = { m: 'mon.dire-wolf', asleep: true };
    const t = sky(id, ['H..B....W'], { H: { hire: 'hire.guard', ap: 3, rules: ['fx.cw1.cry'] }, B: hero({ side: 1 }), W: w });
    t.start('H').act(go, 'B');
    expect(t.s.groups[0].awake).toBe(true);
    const u = sky(id, ['A.......B', '', '', '', '', '', '', '........W'], { ...pair({ rules: ['fx.cw1.cry'] }), W: w });
    shift(u).start('A');
    expect(u.no(go, 'B')).toBeTruthy();
    expect(u.s.groups[0].awake).toBe(false);
  });
  it('close wea.undermarches.disorienting-echoes (11969): the shout of a Summon wakes nobody', () => {
    const t = sky(U + 'disorienting-echoes', ['S.......W'], { S: { m: 'mon.summon.rift-hound', side: 0, ap: 3, rules: ['fx.aw1.roar'] }, W: { m: 'mon.dire-wolf', asleep: true }, });
    t.start('S').act('ability:fx.aw1.roar#act.roar');
    expect(t.s.groups[0].awake).toBe(false);
  });
});

/* Sweep 3, auditor b1. */
describe('sweep 3', () => {
  const gust = A + 'sudden-sand-gusts', gloom = U + 'deep-gloom-and-condensation';
  const dis = (t: Table): string[][] => t.evs('damage.roll' as never).map((e) => (e as never as { dis: string[] }).dis);
  it('sweep3 wea.ashlands.sudden-sand-gusts (11958): one of two Heroes in each party, one die of direction each, and 3 is no gust', () => {
    const who = { A: hero(), C: hero(), B: hero({ side: 1 }), D: hero({ side: 1 }) }, rows = ['..........', '.A.C..B.D.', '..........'];
    const t = sky(gust, rows, who).dice([6, 2], [2, 2], [8, 1], [20, 19], [2, 1], [8, 5], [20, 2]).run((g) => g.fire('monsterPhaseStart', { u: -1 }));
    const w = t.s.map.w, was = { A: t.sq(1, 1), C: t.sq(3, 1), B: t.sq(6, 1), D: t.sq(8, 1) }, blind = (x: string): boolean => t.u(x).cond.some((c) => c.c === 'blinded');
    // 11086: 1 is north, and 5 is south.
    expect([t.u('A').sq - was.A, t.u('C').sq - was.C, t.u('B').sq - was.B, t.u('D').sq - was.D, t.left]).toEqual([0, -w, w, 0, 0]);
    expect(['A', 'C', 'B', 'D'].map(blind)).toEqual([false, false, true, false]);
    const u = sky(gust, rows, who).dice([6, 3]).run((g) => g.fire('monsterPhaseStart', { u: -1 }));
    expect([u.left, u.evs('slide' as never).length]).toEqual([0, 0]);
  });
  it('sweep3 wea.undermarches.deep-gloom-and-condensation (11967): exactly 6" is not beyond 6", and 7" is', () => {
    for (const [d, want] of [[6, false], [7, true]] as const) { const t = sky(gloom, ['A' + '.'.repeat(d - 1) + 'B'], pair(bow)); t.start('A').act('attack:0', 'B'); expect([d, dis(t)[0].some((x) => /Gloom/.test(x))]).toEqual([d, want]); }
  });
  it('sweep3 wea.undermarches.deep-gloom-and-condensation (11967): "on that armour\'s AD rolls": the AD of a Block has no penalty, and that of non-metal Chest armour has it once', () => {
    const t = sky(gloom, ['A.B'], pair(items(['arm.leather-coat', 'chest'], ['shd.buckler', 'off'])));
    const u = table({ rows: ['A.B'], who: pair(items(['arm.leather-coat', 'chest'], ['shd.buckler', 'off'])) as never });
    const n = (x: Table, block: boolean): number => avPlan(x.s, x.s.units[x.id('A')], null, x.id('B'), block).n;
    expect([n(t, false) - n(u, false), n(t, true) - n(u, true)]).toEqual([-1, -1]);
    const v = sky(gloom, ['A.B'], pair(items(['shd.buckler', 'off']))), w = table({ rows: ['A.B'], who: pair(items(['shd.buckler', 'off'])) as never });
    expect(n(v, true) - n(w, true)).toBe(0);
  });
});
