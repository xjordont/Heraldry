// 9.1 to 9.7: what every Monster has in common, and the Boss rules. The script of 9.5 stands instruction by instruction in tests/golden/monster-ai.test.ts and
// tests/unit/monster-ai.test.ts. Here are the clauses that those two leave out, and a whole activation where one is at stake.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { C } from '../../src/engine/content.ts';
import { D, setDb, type ActorProfile } from '../../src/engine/data.ts';
import { ctx } from '../../src/engine/flow.ts';
import { distHalf } from '../../src/engine/geom.ts';
import { maxHp } from '../../src/engine/query.ts';
import type { AiNote, CondName, NatAttack, Op, RuleSpec } from '../../src/engine/types.ts';
import { addCond, gainAp, loseAp } from '../../src/engine/unit.ts';
import { explain } from '../../src/monsters/index.ts';
import type { Db } from '../../src/data/load.ts';
import { markRoom } from '../../src/scenarios/placing.ts';
import { define, load, scene, type Scene } from '../scenario/kit.ts';
import { ready, table, type Table, type TableOpts, type Who } from '../kit.ts';

const NAT: Record<string, NatAttack> = {}, MON: Record<string, ActorProfile> = {};
const mon = (id: string, x: Partial<ActorProfile> = {}): void => { MON[`fx.mr.${id}`] = { id: `fx.mr.${id}`, name: id, kind: 'monster', hp: 40, av: 0, spd: 4, lvl: 3, cv: 3, sz: 1, ap: 2, ab: null, tags: ['living'], rules: [], nat: ['fx.mr.bite'], ...x } as ActorProfile; };
const rule = (id: string, r: RuleSpec): string => { const k = `fx.mr.${id}`; C.rules.delete(k); C.addRule(k, k, { name: id, ...r }); return k; };
const step = (id: string, do_: Op[]): NonNullable<ActorProfile['ai']>[number] => ({ id: rule(id, { acts: [{ id: 'step', cost: {}, do: do_ }] }), n: 1, name: id, ends: true });
const burn = (n: number, to = 'enemies(self, 12)'): Op => ({ op: 'damage', to, roll: String(n), type: 'psychic' });
const MAP = 'scn.greenmark-2', WOLF = 'mon.dire-wolf', VOID = 'mon.the-ancient-void-dragon';
let db: Db;
beforeAll(async () => {
  await load('scn-greenmark-1', 'monsters-basic'); db = await ready('scn-greenmark-1', 'monsters-basic');
  const was = D;
  NAT['fx.mr.bite'] = { id: 'fx.mr.bite', name: 'Bite', kind: 'melee', reach: 1, dmg: [{ roll: '1d8', type: 'slashing' }] } as NatAttack;
  mon('wolf'); mon('ghoul', { ai: [step('howl', [burn(1)])] });
  mon('tyrant', { boss: true, lvl: 10, cv: 200, hp: 0, f: { hp: '20 * scale' } });
  mon('roarer', { boss: true, lvl: 10, cv: 200, ai: [step('decree', [burn(2)])] });
  rule('spray', { acts: [{ id: 'use', cost: {}, target: [{ t: 'unit', who: 'enemy', range: 6 }], do: [{ op: 'damage', to: 'tgt', roll: '1d6', type: 'slashing' }] }] });
  mon('spitter', { nat: [], rules: ['fx.mr.spray'] });
  setDb({ ...was, nat: (id) => NAT[id] ?? was.nat(id), profile: (id) => MON[id] ?? was.profile(id) });
});

const hero = (x: Partial<Who> = {}): Who => ({ plain: [0, 0, 0, 0], hp: 20, ...x });
const field = (rows: string[], m: Record<string, string | Who>, h: Record<string, Partial<Who>> = {}, o: Partial<TableOpts> = {}): Table => {
  const who: Record<string, Who> = {}, id = (k: string): string => (k.includes('.') ? k : `fx.mr.${k}`);
  for (const ch of new Set(rows.join('').replace(/[^A-Z]/g, ''))) { const k = m[ch]; who[ch] = k === undefined ? hero(h[ch]) : typeof k === 'string' ? { m: id(k) } : k.hire ? k : { ...k, m: id(k.m!) }; }
  return table({ rows, who, ...o });
};
let n = 0;
const ops = (t: Table, by: string, l: Op[], tgt = by): Table => { const k = `fx.mr.p${n++}`, u = t.id(by); C.addProg(`${k}#do`, k, l); return t.run((g) => { g.push('prog', { c: ctx({ self: u, tgt: t.id(tgt), by: u, own: u, ent: k, rec: 1 }), ps: [{ p: `${k}#do`, i: 0 }] }); }); };
const give = (t: Table, who: string, c: CondName, by = -1): Table => t.run((g) => { addCond(g, g.s.units[t.id(who)], c, { by }); });
const has = (t: Table, who: string, c: CondName): boolean => t.u(who).cond.some((x) => x.c === c);
const notes = (t: Table): AiNote[] => t.last.filter((e) => e.t === 'ai') as unknown as AiNote[];
const attacks = (t: Table): string[] => t.last.filter((e) => e.t === 'attack').map((e) => `${e.name}>${(e.tg as number[]).map((x) => t.u(x).name).join()}`);
const coins = (t: Table, side = 0): number => t.s.parties[side]!.coins.reduce((m, c) => m + c.n, 0);
const starts = (t: Table, who: string): number => t.evs('act.start').filter((e) => e.u === t.id(who)).length;
const phase = (t: Table): string[] => { t.run((g) => { g.push('phase.monster', {}); }); return t.last.filter((e) => e.t === 'act.start').map((e) => t.u(e.u!).name); };
const slay = (t: Table, by: string, who: string): Table => ops(t, by, [{ op: 'damage', to: 'tgt', roll: '200', type: 'psychic', ignoreAv: true }], who);

describe('9.1 Monster Stat Profile', () => {
  it('rule.9-1 (7561): AV takes from blunt, piercing, and slashing damage of any source, and from no other type', () => {
    const at = (type: string): number => { const t = field(['A..W'], { W: { m: 'wolf', av: 3 } }); ops(t, 'A', [{ op: 'damage', to: 'tgt', roll: '9', type: type as 'fire' }], 'W'); return 40 - t.u('W').hp; };
    expect(['blunt', 'piercing', 'slashing', 'fire', 'psychic'].map((x) => at(x))).toEqual([6, 6, 6, 9, 9]);
  });
  it('rule.9-1 (7560): current HP begins at the listed Max HP, and healing does not go beyond it', () => {
    const t = field(['A..W'], { W: WOLF }), was = db.monsters.get(WOLF).hp as number;
    expect([t.u('W').hp, maxHp(t.s, t.u('W'))]).toEqual([was, was]);
    ops(t, 'W', [{ op: 'heal', to: 'self', roll: '5' }]);
    expect(t.u('W').hp).toBe(was);
  });
  it('rule.9-1 (7564): the party whose source defeats the Monster collects the CV, once', () => {
    const t = field(['A..W', '', 'B'], { W: 'wolf' }, { B: { side: 1 } });
    slay(t, 'B', 'W');
    expect([coins(t, 0), coins(t, 1)]).toEqual([0, 3]);
    slay(t, 'A', 'W');
    expect([coins(t, 0), coins(t, 1)]).toEqual([0, 3]);
  });
  it('rule.9-1 (7564): defeated "otherwise" counts too, and a Summon earns the Coins for its party (RC532 7638)', () => {
    const t = ops(field(['A..W'], { W: 'wolf' }), 'A', [{ op: 'remove', who: 'tgt', how: 'defeated' }], 'W');
    expect([t.u('W').at, coins(t)]).toEqual(['dead', 3]);
    const s = field(['S..W', 'A'], { W: 'wolf', S: { m: 'mon.summon.dire-wolf', side: 0 } });
    slay(s, 'S', 'W');
    expect([s.u('W').at, coins(s)]).toEqual(['dead', 3]);
  });
  it('rule.9-1 (7564): when another Monster or nobody defeats them, no party collects', () => {
    const t = slay(field(['X..W', 'A'], { W: 'wolf', X: { m: 'wolf', group: 2 } }), 'X', 'W');
    expect([t.u('W').at, coins(t)]).toEqual(['dead', 0]);
  });
  it('rule.9-1 (7565): every Monster of Size S has the Small ability, and the other way round', () => {
    const l = [...db.monsters.all, ...db.scenarioMonsters.all].filter((m) => (m.sz === 0) !== m.abilities.some((a) => a.sa === 'sa.small')).map((m) => m.id);
    expect(l).toEqual([]);
  });
  it('rule.9-1 (7567): no ability scores in the damage: 1d8 is what the die shows', () => {
    const t = field(['AW'], { W: 'wolf' }).dice([8, 5, 'Bite']).start('W');
    expect([t.u('A').hp, t.u('W').ab]).toEqual([15, null]);
  });
  it('rule.9-1 (7569): Monsters never make Checks: they fail without a die', () => {
    const t = ops(field(['A..W'], { W: 'wolf' }).dice(), 'A', [{ op: 'check', who: 'tgt', ab: 'STR', fail: [{ op: 'cond', to: 'tgt', c: 'prone' }], pass: [burn(1, 'tgt')] }], 'W');
    expect([has(t, 'W', 'prone'), t.u('W').hp]).toEqual([true, 40]);
  });
  it('rule.9-1 (7570): a listed attack can be Dodged, Blocked, and Parried, and a Special Ability only what 5.5 allows: no Parry, but Dodge, and Block against slashing damage', () => {
    const A = { plain: [0, 0, 0, 0] as [number, number, number, number], ap: 3, rec: { items: [{ e: 'wpn.longsword', q: 1 }, { e: 'shd.shield', q: 1 }] } };
    const shd = db.shields.all.at(0)!.id;
    A.rec.items[1].e = shd;
    const offered = (m: string, row: string): string => { const t = field([row], { W: m }, { A }); t.stop = true; t.start('W'); const l: string[] = []; for (let i = 0; i < 6 && t.ask && t.ask.title !== 'idle'; i++) { l.push(...t.ask.options.map((o) => o.id)); const no = t.ask.options.find((o) => /no|pass|decline/i.test(o.id)) ?? t.ask.options.at(-1)!; t.answer(no.id); } return ['dodge', 'block', 'parry'].filter((k) => l.some((x) => x.includes(k))).join(); };
    expect(offered('wolf', 'AW')).toBe('dodge,block,parry');
    expect(offered('spitter', 'A...W')).toBe('dodge,block');
  });
  it('rule.9-1 (7578): no Reactions: nobody strikes at a Hero who walks away', () => {
    const t = field(['.AW'], { W: 'wolf' }).dice().start('A').move(0, 3);
    expect([attacks(t), t.u('A').hp]).toEqual([[], 20]);
  });
  it('rule.9-1 (7580, 7584): at 0 HP they leave play, without Wounds and without an Injuries Roll', () => {
    const t = slay(field(['A..W'], { W: 'wolf' }).dice(), 'A', 'W');
    expect([t.u('W').at, t.u('W').wounds, t.evs('roll').length]).toEqual(['dead', 0, 0]);
  });
  it('rule.9-1 (7582): a gain of AP shakes them as a loss does, and only the first attack of the next activation has Disadvantage', () => {
    for (const f of [gainAp, loseAp] as const) {
      const t = field(['AW'], { W: 'ghoul' }).run((g) => { (f as (g: unknown, u: unknown, n: number, why: string) => void)(g, g.s.units[t0(g)], 1, 'test'); });
      t.dice([8, 6, 'Bite'], [8, 2, 'Bite']).start('W');
      expect([notes(t)[0].none, t.u('A').hp]).toEqual(['shaken', 18]);
      t.free().round().start('W');
      expect(notes(t)[0].by).toBe('step');
    }
  });
});
const t0 = (g: unknown): number => (g as { s: { units: { kind: string; id: number }[] } }).s.units.find((u) => u.kind === 'monster')!.id;

describe('9.2 and 9.3: generated Groups, their places, and their Guard Points', () => {
  const made = (def: Parameters<typeof define>[1], o: Parameters<typeof scene>[1] = {}): Scene => { define(MAP, def); return scene(MAP, o); };
  const chest = (at: string, key: string) => ({ at, kind: 'chest', key, name: key, x: { n: 1 } }) as never;
  const pack = (at: string, x: object = {}) => ({ name: 'Pack', units: [{ m: WOLF, at }, { m: WOLF, at }, { m: WOLF, at }], ...x }) as never;
  const marks = (t: Scene): string[] => Object.keys(t.s.map.marks);
  it('rule.9-2 (7590): random Groups are made during setup, before a Hero is deployed, each with a place and a Guard Point', () => {
    const t = made({ finalGroups: 2, random: undefined } as never, { size: 2 }), made_ = t.laid.findIndex((e) => e.t === 'note' && e.k === 'groupMade'), first = t.laid.findIndex((e) => e.t === 'place' && t.s.units[e.u!].kind === 'hero');
    expect(t.s.groups.length).toBeGreaterThan(0);
    expect(made_).toBeGreaterThanOrEqual(0);
    expect(made_).toBeLessThan(first);
    for (const g of t.s.groups) { expect(g.guard).toBeGreaterThanOrEqual(0); expect(g.units.length).toBeGreaterThan(0); }
  });
  it('rule.9-3 (7598 to 7600): a Group begins Resting, and each of its Monsters within 3" of its starting point', () => {
    const m = marks(made({}))[0], t = made({ groups: () => [pack(m)] } as never), g = t.s.groups[0];
    expect(g.awake).toBe(false);
    for (const i of g.units) expect(distHalf(t.s.map.w, t.s.units[i].sq, t.s.units[i].sz, t.cells(m)[0], 1)).toBeLessThanOrEqual(6);
  });
  it('rule.9-3 (7602 to 7605): without a Guard Point of the scenario, the nearest landmark, then the nearest major terrain, then the starting position', () => {
    const l = marks(made({})), m = l[0], base = made({ groups: () => [pack(m)] } as never), w = base.s.map.w, at = base.cells(m)[0], far = (k: string): number => distHalf(w, at, 1, base.cells(k)[0], 1);
    const by = l.slice(1).filter((k) => far(k) > 0).sort((a, b) => far(a) - far(b)), near = by[0], other = by.at(-1)!;
    const t = made({ objects: () => [chest(other, 'far'), chest(near, 'near')], groups: () => [pack(m)] } as never);
    expect(t.cells('near')).toContain(t.s.groups[0].guard);
    // No landmark: a named terrain piece, and no other is nearer.
    const q = base.s.groups[0].guard, f = base.s.map.features.filter((x) => x.sem?.length && x.cells.length >= 4), d = (cells: number[]): number => Math.min(...cells.map((c) => distHalf(w, at, 1, c, 1)));
    expect(f.some((x) => x.cells.includes(q))).toBe(true);
    expect(distHalf(w, at, 1, q, 1)).toBe(Math.min(...f.map((x) => d(x.cells))));
    // One that the scenario names comes before all of this (7601).
    expect(made({ objects: () => [chest(near, 'near')], groups: () => [pack(m, { guard: other })] } as never).s.groups[0].guard).toBe(base.cells(other)[0]);
  });
  it('rule.9-3.default-monster-allegiance (7612): neutral Groups do not wake because of each other, not even when one walks past, and do not Engage', () => {
    const t = field(['A......XW'], { W: { m: 'wolf', asleep: true }, X: { m: 'wolf', group: 2 } });
    t.start('X');
    expect([t.s.groups[0].awake, attacks(t)]).toEqual([false, ['Bite>A'].filter(() => t.u('A').hp < 20)]);
  });
  it('rule.9-3.default-monster-allegiance (7612): hostile to all: the other Group is an enemy who wakes and is attacked, and their own Group stays allied', () => {
    const t = field(['A.........', '', '..XYW'], { W: { m: 'wolf', asleep: true }, X: { m: 'wolf', group: 2 }, Y: { m: 'wolf', group: 2 } }).set((s) => { s.groups[1].hostileToAll = true; for (const i of s.groups[1].units) s.units[i].side = 4 as never; });
    t.start('Y');
    expect(attacks(t)).toEqual(['Bite>W']);
    expect(t.s.groups[0].awake).toBe(true);
  });
});

describe('9.4 Resting and Awake', () => {
  const rest = (rows: string[], h: Record<string, Partial<Who>> = {}, x: Partial<Who> = {}): Table => field(rows, { W: { m: 'wolf', asleep: true, ...x }, V: { m: 'wolf', asleep: true } }, h);
  const awake = (t: Table): boolean => t.s.groups[0].awake;
  const WALL = Array(11).fill('.....#');
  it('rule.9-4 (7624): a movement to within 6" wakes them without LOS, and one to 7" behind the same wall does not', () => {
    const go = (x: number): boolean => awake(rest(['A....#.....W', ...WALL]).start('A').move(x, 0));
    expect([go(4), go(3)]).toEqual([false, false]);
    const near = (x: number): boolean => awake(rest(['A....#...W', ...WALL]).start('A').move(x, 0));
    expect([near(2), near(3)]).toEqual([false, true]);
  });
  it('rule.9-4 (7625): a visible enemy who comes to within 12" in LOS wakes them, 13" does not, and any Monster of the Group will do', () => {
    const go = (rows: string[], x: number): boolean => awake(rest(rows).start('A').move(x, 0));
    expect([go(['A...............W'], 3), go(['A...............W'], 4)]).toEqual([false, true]);
    expect(go(['A............V..W'], 1)).toBe(true);
  });
  it('rule.9-4 (7631): a Hidden enemy wakes them only within the Hide distance, and stays Hidden, and an Invisible one is not seen at 12"', () => {
    const go = (rows: string[], x: number, h: Partial<Who>): Table => rest(rows, { A: h }).start('A').move(x, 0);
    const hide = { hidden: true, plain: [0, 0, 0, 0] as [number, number, number, number] };
    const wall = (x: number): [boolean, boolean] => { const t = go(['A....#W', ...WALL], x, hide); return [awake(t), has(t, 'A', 'hidden')]; };
    expect([wall(3), wall(4)]).toEqual([[false, true], [true, true]]);
    const inv = go(['A...........W'], 3, { cond: { invisible: true } });
    expect(awake(inv)).toBe(false);
    // The 6" trigger speaks of movement, not of sight.
    expect(awake(go(['A...........W'], 5, { cond: { invisible: true }, spd: 6 }))).toBe(false);
    expect(awake(go(['A..........W'], 5, { cond: { invisible: true } }))).toBe(true);
  });
  it('rule.9-4 (7626, 7627): damage wakes them, and an attack that deals none does not', () => {
    const hit = (n: string): boolean => awake(ops(rest(['A..............W']), 'A', [{ op: 'damage', to: 'tgt', roll: n, type: 'psychic' }], 'W'));
    expect([hit('0'), hit('1')]).toEqual([false, true]);
  });
  it('rule.9-4 (7620, 7633): Resting they do not activate; once Awake they stay so, with nobody in sight', () => {
    const t = rest(['A..............W']);
    expect(phase(t)).toEqual([]);
    ops(t, 'A', [{ op: 'damage', to: 'tgt', roll: '1', type: 'psychic' }], 'W');
    t.round().round();
    expect([awake(t), phase(t)]).toEqual([true, ['W']]);
  });
});

describe('9.5 the script', () => {
  it('rule.9-5 (7637): the first valid instruction ends the activation: one that cannot reach anybody moves and does nothing else', () => {
    const t = field(['A.........W'], { W: 'wolf' }).dice().start('W');
    expect([notes(t).length, attacks(t), t.u('W').ap === undefined || t.u('W').spentAp === 0]).toEqual([1, [], true]);
  });
  it('rule.9-5.core-ai-rules (7651): Monsters leave a Treasure Chest beside them alone', () => {
    define(MAP, { objects: (() => [{ at: 'x', kind: 'chest', key: 'c', name: 'Chest', x: { n: 1 } }]) as never }); define(MAP, {});
    const m = Object.keys(scene(MAP).s.map.marks)[0];
    define(MAP, { objects: () => [{ at: m, kind: 'chest', key: 'c', name: 'Chest', x: { n: 1 } }] as never, groups: () => [{ name: 'Pack', awake: true, units: [{ m: WOLF, at: m }] }] as never });
    const t = scene(MAP), was = JSON.stringify(t.obj('c'));
    phase(t); phase(t);
    expect(JSON.stringify(t.obj('c'))).toBe(was);
  });
  it('rule.9-5.core-ai-rules (7654): a Monster made by a Monster joins its Group, is Awake, is worth nothing, and acts from the next Monster Phase on', () => {
    const t = field(['A..........W', ...Array(3).fill(''), '...........X'], { W: { m: 'wolf', group: 2 }, X: { m: 'wolf', group: 1 } });
    t.set((s) => { s.phase = 'monster'; });
    ops(t, 'W', [{ op: 'summon', key: WOLF, n: 1, at: 'self', within: 3, monster: true }]);
    const u = t.s.units.at(-1)!;
    expect([u.kind, u.group, t.s.groups[1].awake, u.side]).toEqual(['monster', 2, true, 2]);
    expect(phase(t)).not.toContain(u.name);
    t.round();
    expect(phase(t)).toContain(u.name);
    slay(t, 'A', u.name);
    expect([t.s.units[u.id].at, coins(t)]).toEqual(['dead', 0]);
  });
  it('rule.9-5.core-ai-rules (7654): with no legal space it is not placed', () => {
    const t = field(['###', '#W#', '###', 'A'], { W: 'wolf' }), was = t.s.units.length;
    ops(t, 'W', [{ op: 'summon', key: WOLF, n: 1, at: 'self', within: 1, monster: true }]);
    expect(t.s.units.filter((u) => u.at === 'in').length).toBe(was);
  });
  it('rule.9-5.scenario-overrides (7717): a Boar goes for whoever hurt them last, and a Monster without that line for the nearest', () => {
    const go = (m: string): string => { const t = field(['A..WW...B', '...WW....'], { W: m }).set((s) => { s.units[1].mon!.lastHit = 2; }).start('W'); return t.u(notes(t)[0].prim).name; };
    expect([go('mon.great-forest-boar'), go('mon.ogre')]).toEqual(['B', 'A']);
  });
});

describe('9.6 how Special Abilities are read', () => {
  it('rule.9-6 (7721): a Monster that words an ability in its own way has the universal rule all the same', () => {
    // 7863 says "they use Shift 1"", 10294 repeats the whole sentence, and 13707 says "within the Aura".
    const r = (m: string): string[] => D.profile(m).rules.map((x) => (typeof x === 'string' ? x : x.r));
    expect([r('mon.goblin').includes('sa.nimble'), r('mon.the-broodmother-prime').includes('sa.terror-aura'), r('mon.ice-wyrm').includes('sa.terror-aura')]).toEqual([true, true, true]);
    const all = [...db.monsters.all, ...db.scenarioMonsters.all].flatMap((m) => m.abilities.filter((a) => a.sa && !C.rules.has(a.sa)).map((a) => a.sa));
    expect(all.filter((x) => /nimble|terror|charge|pounce|undead|fly/.test(x!))).toEqual([]);
  });
  it('rule.9-6.interpreting-monster-special-abilities (7793): a condition with an ending of its own keeps it: Slowed to the end of the next activation, not of the round, and Bleeding for good', () => {
    const t = field(['A...W'], { W: 'wolf' });
    ops(t, 'W', [{ op: 'cond', to: 'tgt', c: 'slowed' }, { op: 'cond', to: 'tgt', c: 'bleeding' }], 'A');
    t.round();
    expect([has(t, 'A', 'slowed'), has(t, 'A', 'bleeding')]).toEqual([true, true]);
    t.start('A').end().round();
    expect([has(t, 'A', 'slowed'), has(t, 'A', 'bleeding')]).toEqual([false, true]);
  });
  it('rule.9-6.interpreting-monster-special-abilities (7786): two abilities at the start resolve in printed order, before the steps', () => {
    const l = ['first', 'second'].map((x, i) => rule(x, { on: [{ at: 'actStart', do: [burn(i + 1)] }] }));
    mon('herald', { rules: l, ai: [step('last', [burn(4)])] });
    const t = field(['A...W'], { W: 'herald' }).start('W');
    expect(t.last.filter((e) => e.t === 'damage').map((e) => e.n)).toEqual([1, 2, 4]);
  });
  it('rule.9-6.interpreting-monster-special-abilities (7790): movement that they impose on somebody else leaves them their own', () => {
    mon('shover', { rules: [rule('shove', { on: [{ at: 'actStart', do: [{ op: 'push', to: 'self.primary', d: 2 }] }] })] });
    const t = field(['...AW'], { W: 'shover' }).dice([8, 3, 'Bite']).start('W');
    expect([t.u('A').sq, t.u('W').sq, t.u('A').hp]).toEqual([1, 2, 17]);
  });
});

describe('9.7 entries', () => {
  /** The printed text of every entry, which the game itself does not load. */
  const RAW = ['monsters', 'scenario-monsters'].map((f) => JSON.parse(readFileSync(join(import.meta.dirname, `../../data/generated/${f}.json`), 'utf8')) as { id: string; climate: string; text: string; ai?: { id: string; n: number; text: string }[] }[]);
  const cells = (text: string): string[] => text.split('\n').find((l, i, a) => /^\|\s*-/.test(a[i - 1] ?? '') && l.startsWith('|'))!.split('|').slice(1, -1).map((x) => x.trim());
  it('rule.9-7.reading-a-stat-line (7803): HP, AV, SPD, LVL, CV, and Sz of every bestiary entry, in this order, are those of the combatant', () => {
    let k = 0;
    for (const m of RAW[0].filter((x) => x.climate !== 'boss')) {
      const [hp, av, spd, lvl, cv, sz] = cells(m.text), p = D.profile(m.id);
      expect([p.hp, p.av, p.spd, p.lvl, p.cv, 'SMLH'[p.sz]], m.id).toEqual([Number(hp), Number(av), parseInt(spd, 10), Number(lvl), Number(cv.replace(/c$/, '')), sz]);
      k++;
    }
    expect(k).toBeGreaterThan(100);
  });
  it('rule.9-7 (7799): every Climate has its Monsters, and the Bosses follow', () => {
    const c = new Set(db.monsters.all.map((m) => m.climate));
    expect([...c].sort()).toEqual(['ashlands', 'boss', 'greenmark', 'mire', 'pale-city', 'sun-drowned', 'undermarches']);
  });
  it('rule.9-7.monster-roles (7807): every entry prints one of the seven Roles, and no rule of the battle knows it', () => {
    const roles = ['Minion', 'Soldier', 'Skirmisher', 'Cannon', 'Brute', 'Controller', 'Elite'];
    for (const m of db.monsters.all.filter((x) => x.climate !== 'boss')) { expect(roles, m.id).toContain(m.role); const p = D.profile(m.id); expect([...p.tags].filter((x) => roles.some((r) => r.toLowerCase() === x))).toEqual([]); expect('role' in p).toBe(false); }
  });
  it('rule.9-7.entry-structure (7824): AI Steps are numbered from 1 without a gap, and a printed "on d6 N+" is the die of the script', () => {
    for (const m of RAW.flat()) {
      expect((m.ai ?? []).map((a) => a.n), m.id).toEqual((m.ai ?? []).map((_, i) => i + 1));
      for (const a of m.ai ?? []) { const g = /on d6 (\d)\+/.exec(a.text); expect(D.profile(m.id).ai!.find((x) => x.id === a.id)!.gate ?? 0, a.id).toBe(g ? Number(g[1]) : 0); }
    }
  });
});

describe('9.7 Bosses', () => {
  const bosses = () => db.monsters.all.filter((m) => m.climate === 'boss');
  it('rule.9-7.bosses (10161, 10163): LVL 10 and 200c each, and none on a random table', () => {
    expect(bosses().length).toBeGreaterThan(5);
    for (const m of bosses()) { const p = D.profile(m.id); expect([p.boss, p.lvl, p.cv], m.id).toEqual([true, 10, 200]); }
    const all = JSON.stringify(db.randomMonsters.all);
    for (const m of bosses()) expect(all.includes(`"${m.id}"`), m.id).toBe(false);
  });
  it('rule.9-7.bosses (10164): Boss Scale is the starting Party Size, fixed when the Boss is placed, and a Hireling does not count', () => {
    const hp = (size: number, kill = false): number => { const t = field(['A...W', 'H'], { W: 'tyrant', H: { hire: 'hire.torchbearer' } }, {}, { size }); if (kill) slay(t, 'W', 'A').round(); return maxHp(t.s, t.u('W')); };
    expect([hp(1), hp(3), hp(4), hp(3, true)]).toEqual([20, 60, 80, 60]);
  });
  it('rule.9-7.bosses (10165): Immune to the five conditions, and only the three with a substitute shake them', () => {
    const go = (c: CondName): [boolean, boolean] => { const t = field(['A...W'], { W: 'roarer' }); give(t, 'W', c, t.id('A')); return [has(t, 'W', c), !!t.u('W').mon!.shaken]; };
    expect((['stunned', 'sleeping', 'immobilized', 'silenced', 'frightened', 'weakened'] as const).map(go)).toEqual([[false, true], [false, true], [false, true], [false, false], [false, false], [true, false]]);
  });
  it('rule.9-7.bosses (10165): the substitute: no AI Step and Disadvantage until the end of the next activation, and then both are back', () => {
    const t = give(field(['AW'], { W: 'roarer' }, { A: { hp: 60 } }), 'W', 'stunned', 0).dice([8, 7, 'Bite'], [8, 3, 'Bite']).start('W');
    expect([notes(t)[0].none, t.u('A').hp]).toEqual(['shaken', 57]);
    t.free().round().start('W');
    expect(notes(t)[0]).toMatchObject({ by: 'step', name: 'decree' });
  });
  it('rule.9-7.bosses (10165): forced movement moves them, and the damage of an effect stays whole', () => {
    const t = ops(field(['A.W'], { W: 'roarer' }), 'A', [{ op: 'damage', to: 'tgt', roll: '5', type: 'fire' }, { op: 'cond', to: 'tgt', c: 'immobilized' }, { op: 'push', to: 'tgt', d: 2 }], 'W');
    expect([t.u('W').hp, t.u('W').sq]).toEqual([35, 4]);
  });
  it('rule.9-7.bosses (10166): the party that defeats a Boss collects the 200c', () => {
    expect(coins(slay(field(['A.W'], { W: 'roarer' }), 'A', 'W'))).toBe(200);
  });
  it('rule.9-7.bosses (10167, 10173): the Boss does not act in the Monster Phase, and others of its Group do', () => {
    const t = field(['A......W', '.......X'], { W: 'roarer', X: 'wolf' });
    expect(phase(t)).toEqual(['X']);
  });
  it('rule.9-7.bosses (10169): a Hero who does nothing at all triggers it, a Hero triggers it once in a round, and again in the next', () => {
    const t = field(['A......W', '', 'B'], { W: 'roarer' }, { A: { hp: 90 }, B: { hp: 90 } });
    t.start('A').end(); expect(starts(t, 'W')).toBe(1);
    t.start('A').end(); expect(starts(t, 'W')).toBe(1);
    t.start('B').end(); expect(starts(t, 'W')).toBe(2);
    t.round().start('A').end(); expect(starts(t, 'W')).toBe(3);
  });
  it('rule.9-7.bosses (10169, 5342): Summons called by the activation act before the Boss', () => {
    const t = field(['A......W'], { W: 'roarer' }, { A: { hp: 90 } }).start('A');
    ops(t, 'A', [{ op: 'summon', key: 'mon.summon.dire-wolf', n: 1, at: 'self', within: 2, act: true }]);
    if (t.ask?.point === 'act') t.end();
    for (let i = 0; i < 4 && t.ask?.point === 'act'; i++) t.end();
    const l = t.evs('act.start').map((e) => t.s.units[e.u!].kind);
    expect(l).toEqual(['hero', 'summon', 'monster']);
  });
  it('rule.9-7.bosses (10167, R-42): a Boss that is still Resting does not answer', () => {
    const t = field(['A..................W'], { W: { m: 'roarer', asleep: true } }).start('A').end();
    expect(starts(t, 'W')).toBe(0);
  });
  it('rule.9-7.bosses (10175): the whole printed Multi-Attack also in the later activations of a round, and the player is told why there is no AI Step', () => {
    const t = field(['WWWA', 'WWW.', 'WWWB'], { W: VOID }, { A: { hp: 300 }, B: { hp: 400 } });
    t.start('A').end().start('B').end();
    const l = t.last.filter((e) => e.t === 'attack' && e.u !== t.id('A') && e.u !== t.id('B'));
    expect(l.length).toBe(3);
    const a = t.last.find((e) => e.t === 'ai') as unknown as AiNote;
    expect(a.none).toBe('later');
    expect(explain(t.s, a).join(' ')).toMatch(/AI Step/);
  });
  it('rule.9-7.bosses (10177): the start of the Monster Phase keeps its own time for a Boss', () => {
    mon('chanter', { boss: true, rules: [rule('chant', { on: [{ at: 'monsterPhaseStart', do: [burn(1)] }] })] });
    const t = field(['A......W'], { W: 'chanter' });
    phase(t);
    expect([t.u('A').hp, starts(t, 'W')]).toEqual([19, 0]);
  });
});

describe('RC531 engine corrections', () => {
  it('rule.9-5.standard-monster-ai-script (7758): a way to Engage that is longer than this activation\'s movement is no legal route, so the Monster attacks from where it stands', () => {
    const go = (pits: string): [number, number] => { const t = table({ rows: ['A.W', pits], who: { A: hero({ hp: 60 }), W: { m: 'mon.undead-sentinel' } } }).free().start('W'); return [t.u('W').sq, t.evs('attack').length]; };
    // Pits from x = 1 to 22 under row 0: the only way beside A goes round by x = 23, far beyond the Sentinel's Speed. Its Reach of 2" covers A from (2, 0).
    const far = ['o' + 'o'.repeat(22) + '.'];
    const t = table({ rows: ['AoW', ...far], who: { A: hero({ hp: 60 }), W: { m: 'mon.undead-sentinel' } } }).free().start('W');
    expect([t.u('W').sq, t.evs('attack').length]).toEqual([t.sq(2, 0), 1]);
    // With (1, 0) open it stays too: its Reach attack is legal where it stands (RC532 7783).
    expect(go('o'.repeat(23) + '.')).toEqual([t.sq(2, 0), 1]);
  });
  it('rule.9-3 (7680): each Monster, a Large one by its nearest square, keeps its Group mark\'s printed distance; a Group moved off its mark keeps only the 3" of 7680', async () => {
    await load('scn-sun-drowned-2', 'monsters-basic', 'monsters-8', 'monsters-14');
    const t = scene('scn.sun-drowned-4', { seed: 3, size: 4 }), w = t.s.map.w, chests = t.s.objs.filter((o) => o.kind === 'chest');
    const near = (q: number, sz: 1 | 2): number => Math.min(...chests.map((o) => distHalf(w, q, sz, o.sq, 1)));
    const at = t.s.map.marks.g2[0], big = [...markRoom(t.s, 'g2', at, 2)!];
    // "near" a Chest is within 3" (11171): a 2 by 2 footprint counts from its nearest square, so some footprints reach beyond 3" from their first square.
    expect(big.length).toBeGreaterThan(0);
    expect(big.every((q) => near(q, 2) <= 6)).toBe(true);
    expect(big.some((q) => near(q, 1) > 6)).toBe(true);
    // A start that breaks the terms, as a Group placed elsewhere by a rule, is no reason to pull its Monsters back to the mark's Chest.
    const off = Array.from({ length: w * t.s.map.h }, (_, q) => q).find((q) => near(q, 1) > 12)!;
    expect(markRoom(t.s, 'g2', off, 1)).toBeNull();
  });
});
