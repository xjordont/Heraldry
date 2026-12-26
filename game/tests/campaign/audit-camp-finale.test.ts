// The independent audit of camp-finale: what a careless reading of 15789 to 16120 gets wrong. The numbers in brackets are lines of the book.
import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { battleOf, openCampaign } from '../../src/campaign/index.ts';
import { audit, Camp, heroes } from '../../src/campaign/bench.ts';
import { newGame, SETUP, step } from '../../src/engine/index.ts';
import { D } from '../../src/engine/data.ts';
import { G, run } from '../../src/engine/core.ts';
import { distHalf } from '../../src/engine/geom.ts';
import { sum } from '../../src/engine/query.ts';
import { stand } from '../../src/engine/setup.ts';
import { view } from '../../src/engine/space.ts';
import { ctx } from '../../src/engine/flow.ts';
import type { Json, MapData, Op, State, Unit } from '../../src/engine/types.ts';
import { addCond } from '../../src/engine/unit.ts';
import { placements } from '../../src/monsters/area.ts';
import { priority, primaryOf } from '../../src/monsters/target.ts';
import { addObj } from '../../src/scenarios/objects.ts';
import { roleOf } from '../../src/scenarios/random.ts';
import { civilians, due, edge, MINIONS } from '../../src/scenarios/triumph.scn.ts';
import { C, legal, ready, Table, type Db } from '../kit.ts';

let db: Db;
beforeAll(async () => { db = await ready(); expect(openCampaign(db)).toEqual([]); });
const BOSS_RULE = 'rule.11-5-4.triumph-boss-rules';
const COLOSSUS = 'mon.the-last-colossus', W = 36;
const xy = (q: number): [number, number] => [q % W, (q / W) | 0];
interface Opt { n?: number; boss?: string; at?: string; south?: 'N' | 'E' | 'S' | 'W'; seed?: number; flat?: boolean; weather?: string; extra?: string[]; carried?: Record<string, Json>; items?: string[] }
const bare = (m: MapData): MapData => {
  m.type.fill(0); m.elev.fill(0); m.tags.fill(0); m.feat.fill(-1); m.features = []; m.dark = false;
  const l = Array.from({ length: W * W }, (_, q) => q);
  m.zones = { edgeN: l.filter((q) => q < 3 * W), edgeS: l.filter((q) => q >= 33 * W), edgeW: l.filter((q) => q % W < 3), edgeE: l.filter((q) => q % W > 32) };
  return m;
};
/** A Finale that is ready to be played, in Round 1, with nobody active. The Heroes are A, B, C, and D. */
function fin(slug: string, o: Opt = {}): Table & { raw: State } {
  const n = o.n ?? 2, was = SETUP.map;
  let s: State;
  try {
    if (o.flat !== false) SETUP.map = (a, b) => bare(was(a, b));
    let r = newGame({ seed: o.seed ?? 3, mode: 'pve', profile: 'core', scenario: `tobj.${slug}`, size: n as 1, weather: o.weather ?? 'none', variants: [`ground:${o.at ?? 'scn.greenmark-1'}`, `boss:${o.boss ?? COLOSSUS}`, 'sec:none', ...(o.extra ?? [])] }, { ...(o.carried ? { carried: o.carried } : {}), parties: [{ side: 0, name: 'Party', heroes: heroes(...[9, 9, 9, 9].slice(0, n)).map((h, i) => (i || !o.items ? h : { ...h, items: o.items.map((e) => ({ e, q: 1, slot: 'both' as const })) })), leader: 0 }] });
    for (let i = 0; i < 300 && r.state.ask && !(r.state.phase === 'party' && r.state.round === 1); i++) {
      const q = r.state.ask, e = q.options.find((x) => x.id === `edge${o.south ?? 'S'}`);
      r = step(r.state, e ? { n: q.n, pick: [e.id] } : legal.fallback(r.state, q)!);
    }
    s = r.state;
  } finally { SETUP.map = was; }
  const raw = structuredClone(s);
  s.stack = [{ op: 'test:idle', step: 0, v: {} }] as never; s.ask = null; s.active = -1;
  for (const u of s.units) { u.acting = false; u.ap = u.apMax; }
  run(new G(s));
  const names = Object.fromEntries(s.parties[0]!.heroes.map((id, i) => ['ABCD'[i], id]));
  const t = new Table(s, names) as Table & { raw: State };
  t.raw = raw; t.ev = []; t.last = [];
  return t;
}
const boss = (t: Table): Unit => t.s.units.find((u) => u.x?.key === 'boss')!;
const objs = (t: Table, k: string) => t.s.objs.filter((o) => o.kind === k && !o.gone);
const put = (t: Table, who: string | number, x: number, y: number): Table => t.set((s) => { stand(s, s.units[t.id(who)], y * W + x); });
/** Takes everyone but these off the board. */
const only = (t: Table, ...who: (string | number)[]): Table => { const l = who.map((x) => t.id(x)); return t.set((s) => { for (const u of s.units) if (!l.includes(u.id) && u.kind !== 'thing' && !u.x?.obj && u.at === 'in') u.at = 'gone'; }); };
let made = 0;
/** Runs ops as an effect of `who` on these targets, inside an activation or outside any. */
const effect = (t: Table, who: string | number, ops: unknown[], tg: number[][]): Table => {
  const ent = `fx.audit-finale.p${made++}`, u = t.id(who);
  C.addProg(`${ent}#do`, ent, ops as Op[]);
  return t.run((g) => g.push('prog', { c: ctx({ self: u, tgt: tg[0][0], by: u, own: u, ent, sel: tg.map((l) => ({ u: l })) }), ps: [{ p: `${ent}#do`, i: 0 }] }));
};
/** Fire damage from this Hero, outside any activation. It ignores AV. */
const burn = (t: Table, u: Unit | string, n: number, by: string | number = 'A'): Table => effect(t, by, [{ op: 'damage', to: 't0', roll: String(n), type: 'fire', noDodge: true }], [[typeof u === 'string' ? t.id(u) : u.id]]);
const slay = (t: Table, u: Unit, by: string | number = 'A'): Table => burn(t.set((s) => { s.units[u.id].hp = 1; s.units[u.id].thp = 0; }), u, 5, by);
const hpOf = (t: Table, k: string, i = 0): number => t.s.units[objs(t, k)[i].body![0]].hp;
/** The way to use an object, as a button. */
const use = (t: Table, k: string, how: string, i = 0): string => { const o = objs(t, k)[i]; return `interact:${o.id}:${o.acts!.find((x) => x.endsWith(how))}`; };
const monsters = (t: Table): Table => t.run((g) => g.push('phase.monster', {}));
const sent = (t: Table): Unit[] => { const g = t.s.groups.find((x) => x.x?.sent === 'triumph'); return g ? g.units.map((i) => t.s.units[i]) : []; };
const out = (t: Table, who: string, q: number): Table => { const [x, y] = xy(q); put(t, who, x, y); t.start(who); return t.act('leave', [x, y]); };

const book = readFileSync(new URL('../../../source/Heraldry_RC529.md', import.meta.url), 'utf8').split('\n');
const cells = (n: number): string[] => book[n - 1].split('|').map((x) => x.replaceAll('**', '').trim());
const COMPS = ['vault', 'barracks', 'outer-walls', 'war-room', 'undercroft'].map((x) => `comp.the-${x}`);
const camp = (lvl: number[], f: (c: Camp['c']) => void = () => {}): Camp => Camp.at('solo', lvl, (c) => { c.parties[0].comps = [...COMPS]; f(c); });
const chief = (roll: number): Camp => camp([9, 9]).go('h1', 'h2').dice([10, 5, 'Event'], [20, roll, 'Triumph Boss'], ...(roll < 16 ? [[10, 1, 'Triumph Objective'] as [number, number, string]] : [])).say('yes').say('mire', 'scn.mire-1');

describe('the campaign around the Finale', () => {
  it('audit rule.11-5-4.triumph-support (15842): Strange Tracks adds no Group to a Finale, which has exactly one, and it is number 2', () => {
    const next = (c: Camp['c']): void => { c.parties[0].next = [{ ent: 'jny.greenmark.18', from: 'journey', x: { k: 'groups', n: 1 } }]; };
    const go = camp([9, 9], next).go('h1', 'h2').dice([10, 5, 'Event'], [20, 3, 'Boss'], [10, 1, 'Objective']).say('yes').say('greenmark', 'scn.greenmark-1');
    expect(battleOf(go.c).opts.variants!.filter((x) => x.startsWith('groups:'))).toEqual([]);
    // Elsewhere it counts.
    const no = camp([9, 9], next).go('h1', 'h2').say('no').dice([6, 1, 'Core Scenario'], [10, 5, 'Event']).say('greenmark');
    expect(battleOf(no.c).opts.variants).toContain('groups:1');
  });
  it('audit rule.11-5-4.triumph-setup (15833): the party chooses its South edge after a Stalactite Maze too, because that is no Setup Roll-off', () => {
    const t = camp([9, 9], (c) => { c.parties[0].next = [{ ent: 'jny.undermarches.5', from: 'journey', x: { k: 'fact', key: 'noWinner' } }]; }).go('h1', 'h2').dice([10, 5, 'Event'], [20, 3, 'Boss'], [10, 1, 'Objective']).say('yes').say('greenmark', 'scn.greenmark-1');
    const b = battleOf(t.c); expect(b.setup.carried?.noWinner).toBeUndefined();
    expect(newGame({ ...b.opts, weather: 'none' }, b.setup).state.ask!.options.map((x) => x.id)).toEqual(expect.arrayContaining(['edgeN', 'edgeE', 'edgeS', 'edgeW']));
  });
  it('audit rule.11-5, rule.11-5-4 (15797, 15819): the fifth Component does not end a solo campaign, and the Finale is offered after it', () => {
    const t = Camp.at('solo', [9, 9], (c) => { c.parties[0].comps = COMPS.slice(0, 4); c.parties[0].coins = 290; }).dice([6, 1, 'Core Scenario'], [10, 5, 'Event'], [20, 10, 'Journey'], [20, 10, 'Journey']).go('h1', 'h2').say('greenmark').win();
    expect(t.q.at).toBe('town.act'); t.say('comp.the-armoury');
    if (t.q.at === 'town.purse') t.say('coins');
    expect([t.p().coins, t.p().comps.length, t.c.over]).toEqual([0, 5, null]);
    const u = new Camp(t.c).set((c) => { c.parties[0].comps = c.parties[0].comps.filter((x) => x !== 'comp.the-armoury').concat('comp.the-armoury'); }).say('end');
    expect(u.go('h1', 'h2').q.at).toBe('finale');
  });
  it('audit rule.11-5-1 (15793): the fourth permanent death comes before the Finale could be attempted, and three do not end anything', () => {
    const t = (n: number): Camp => { const c = camp([9, 9, 9], (x) => { x.parties[0].graves = Array.from({ length: n }, () => ({ m: { hero: { id: 'g', name: 'G' } } })) as never; }).go('h1', 'h2').say('no').dice([6, 1, 'Core Scenario'], [10, 5, 'Event'], [20, 10], [20, 10]).say('greenmark').win((u) => { const x = u('h1'); x.at = 'dead'; x.hp = 0; }); expect(c.c.over).toBeNull(); return c.say('end'); };
    expect(t(3).c.over).toMatchObject({ winners: [] }); expect(t(2).c.over).toBeNull();
  });
  it('audit rule.11-5-2 (15801): a withdrawal keeps the loot that came out and nothing else, and the ledger agrees', () => {
    const t = Camp.at('solo', [3, 3]).dice([6, 1, 'Core Scenario'], [10, 5, 'Event'], [20, 10]).go('h1', 'h2').say('greenmark').win((u) => { u('h1').at = 'escaped'; }, { grade: 'withdrawal', winner: -1, lines: [{ why: 'Chest', n: 7 }, { why: 'Boss', n: 200, kept: false }] });
    expect(t.p().coins).toBe(27); expect(t.sum()).toBe(7);
  });
  it('audit rule.11-5-3 (15815): the second roll stands even if it repeats, and a competitive campaign rolls once', () => {
    const past = (c: Camp['c']): void => { c.past = [{ scenario: 'scn.greenmark-2' }] as never; };
    const t = Camp.at('solo', [3, 3], past).dice([6, 2, 'Core Scenario'], [6, 2, 'Core Scenario'], [10, 5, 'Event']).go('h1', 'h2').say('greenmark');
    expect([t.c.adv!.scenario, t.left]).toEqual(['scn.greenmark-2', 0]);
    const r = Camp.at('rival', [3, 3], past, [6, 1, 'Climate'], [6, 2, 'Core Scenario'], [10, 5], [10, 5]);
    expect([r.c.adv!.scenario, r.left]).toEqual(['scn.greenmark-2', 0]);
  });
  it('audit rule.11-5-4.defeat, rule.11-5-4.victory (15873 to 15877): after the Finale there is no Town and no Journey, and the dead do not share in Triumph', () => {
    const go = (winner: 0 | -1): Camp => chief(3).win((u) => { const x = u('h2'); x.at = 'dead'; x.hp = 0; }, { winner, grade: winner ? 'catastrophe' : 'costly' });
    const won = go(0), lost = go(-1);
    expect(won.c.over).toMatchObject({ winners: [0] }); expect(lost.c.over).toMatchObject({ winners: [] });
    expect(won.c.log.filter((x) => x.k === 'fate').map((x) => x.hero)).toEqual(['h1']);
    expect(lost.c.log.filter((x) => x.k === 'fate')).toEqual([]);
    for (const t of [won, lost]) { expect(t.left).toBe(0); expect(t.p().town).toBeUndefined(); expect(audit(t.c).filter((x) => !/ledger/.test(x))).toEqual([]); }
  });
});

describe('the Triumph Boss table (16101)', () => {
  for (let n = 1; n <= 15; n++) {
    const [, roll, name] = cells(16104 + n), id = name.toLowerCase().replaceAll(/[^a-z]+/g, '-');
    it(`audit tboss.${id} (${16104 + n}): a ${n} on the d20 is this Boss, who stands in the centre alone in Group 1, with a Boss Scale of 3`, () => {
      expect(Number(roll)).toBe(n);
      const v = battleOf(chief(n).c).opts.variants!, m = v.find((x) => x.startsWith('boss:'))!.slice(5);
      expect(D.profile(m).name).toBe(name);
      const t = fin('the-arcane-anchors', { n: 3, boss: m }), b = boss(t);
      expect([b.group, t.raw.groups[0].awake, t.raw.groups[0].units]).toEqual([1, true, [b.id]]);
      expect(distHalf(W, t.raw.units[b.id].sq, b.sz, 17 * W + 17, 2)).toBeLessThanOrEqual(2);
      const s = (fin('the-arcane-anchors', { n: 1, boss: m })); expect(boss(s).hpMax).toBeLessThan(b.hpMax);
      expect(roleOf(b.key)).not.toBe('Elite');
    });
  }
  it('audit rule.11-5-4.triumph-boss-table, rule.11-5-4.party-choice (16101, 16120): 16 to 20 leave the choice among all fifteen', () => {
    for (const n of [16, 17, 18, 19, 20]) { const t = chief(n); expect([t.q.at, t.q.options.length, t.q.options.some((x) => x.no)]).toEqual(['boss', 15, false]); }
    expect(cells(16120).slice(1, 3)).toEqual(['16–20', 'Party choice']);
  });
});

describe('the ten objectives', () => {
  it('audit rule.11-5-4.triumph-objective-table (15881): the number of each thing for 1 to 4 Heroes, as printed', () => {
    const want: [string, string, number, number[]][] = [['the-arcane-anchors', 'pillar', 15895, [1, 2, 3, 4]], ['the-artifact-extraction', 'chest', 15932, [2, 3, 4, 5]], ['collapse-the-portal', 'gate', 15985, [1, 2, 3, 4]], ['banish-the-shadows', 'beacon', 16011, [1, 2, 3, 4]], ['purge-the-altars', 'altar', 16048, [1, 2, 3, 4]]];
    for (const [slug, kind, line, l] of want) l.forEach((n, i) => { expect(book[line - 1 + i]).toMatch(new RegExp(`^- \\*\\*${i + 1} Hero(es)?:\\*\\* ${n} `)); expect(objs(fin(slug, { n: i + 1 }), kind)).toHaveLength(n); });
    [2, 3, 4, 5].forEach((n, i) => { expect(book[16086 + i]).toMatch(new RegExp(` ${n} Civilians`)); expect(civilians(fin('defend-the-innocent', { n: i + 1 }).raw)).toHaveLength(n); });
  });
  it('audit rule.11-5-4.triumph-minions (15852): the types for each Climate, in the order of the roll', () => {
    for (let n = 15852; n <= 15857; n++) {
      const [, land, die, l] = cells(n), names = l.split(';').map((x) => x.replace(/^\s*\d = /, '').trim()), key = land.toLowerCase().replace('the ', '').replace(' ', '-');
      expect(MINIONS[key].map((m) => D.profile(`mon.${m}`).name)).toEqual(names); expect(die).toBe(`1d${names.length}`);
    }
  });
  it('audit rule.11-5-4.triumph-boss-rules (15865): among two under Objective Pressure the nearest, and with the same distance the one with fewer HP', () => {
    const t = fin('the-artifact-extraction', { n: 3 }); only(t, 'A', 'B', 'C', boss(t).id); put(t, boss(t).id, 16, 10); put(t, 'A', 14, 20); put(t, 'B', 17, 16); put(t, 'C', 17, 13);
    t.run((g) => { const o = addObj(g, { at: 20 * W + 14, key: 'artifact', kind: 'artifact', name: 'Artifact', carry: true, primary: true }); o.held = t.id('A'); g.s.units[t.id('A')].carry = [o.id]; g.s.scen.$did = { unseal: [[t.id('B'), g.s.round]] } as never; });
    burn(t, boss(t), 5, 'C');
    const pick = (): number[] => primaryOf(t.s, boss(t)).tied;
    expect(pick()).toEqual([t.id('B')]);
    put(t, 'A', 16, 16); put(t, 'B', 18, 16); t.set((s) => { s.units[t.id('A')].hp = 4; s.units[t.id('B')].hp = 9; }); expect(pick()).toEqual([t.id('A')]);
    // What was opened in the round before no longer counts, and what a Hero carries does.
    t.set((s) => { s.round++; put(t, 'A', 16, 24); }); put(t, 'A', 16, 24); expect(pick()).toEqual([t.id('A')]);
    t.set((s) => { s.units[t.id('A')].at = 'escaped'; }); expect(pick()).toEqual([t.id('C')]);
  });
  it('audit rule.11-5-4.triumph-success-and-failure (15871): three Heroes need two at the North edge, and one is not enough', () => {
    const t = fin('the-moving-storm', { n: 3 }); only(t, 'A', 'B', 'C', boss(t).id); slay(t, boss(t)); expect(t.s.over).toBeNull();
    put(t, 'B', 20, 20); put(t, 'C', 22, 20); out(t, 'A', 7); expect(t.s.over).toBeNull(); out(t, 'B', 9); expect(t.s.over).toMatchObject({ winner: 0 });
  });
  it('audit tobj.the-arcane-anchors (15902): each Pillar 8" from the Boss, 40 HP and AV 2, and the support Monsters are not Immune', () => {
    const t = fin('the-arcane-anchors', { n: 4 }), b = boss(t), hp = b.hp, w = t.s.units.find((u) => u.group === 2)!, was = w.hp;
    for (const o of objs(t, 'pillar')) { expect(distHalf(W, o.sq, 1, t.raw.units[b.id].sq, b.sz)).toBeGreaterThanOrEqual(16); expect(t.s.units[o.body![0]]).toMatchObject({ hp: 40, av: 2 }); }
    burn(t, b, 9); burn(t, w, 1); expect(t.s.units[b.id].hp).toBe(hp); expect(t.s.units[w.id].hp).toBeLessThan(was);
    // Three down, one left: still Immune.
    for (const o of objs(t, 'pillar').slice(1)) burn(t, t.s.units[o.body![0]], 40);
    burn(t, b, 9); expect(t.s.units[b.id].hp).toBe(hp);
  });
  it('audit tobj.the-endless-tide (15913): never more than 2 for each Hero at once, and 3 for each Hero in all, however many fall', () => {
    const t = fin('the-endless-tide', { n: 1 }); only(t, 'A', boss(t).id); put(t, boss(t).id, 17, 17); put(t, 'A', 17, 30);
    const fire = (): number => { t.run((g) => { g.fire('monsterPhaseStart', { u: -1 }); }); return sent(t).length; };
    expect([fire(), fire(), fire()]).toEqual([1, 2, 2]);
    slay(t, sent(t)[0]); expect(fire()).toBe(3); for (const u of sent(t)) if (u.at === 'in') slay(t, t.s.units[u.id]); expect(fire()).toBe(3);
  });
  it('audit tobj.the-endless-tide (15917, 15452): a Hidden Ferry holds back the first placement alone', () => {
    const t = fin('the-endless-tide', { n: 2, carried: { ferry: [{ side: 0, n: 1, ent: 'jny.mire.19' }] } }); only(t, 'A', 'B', boss(t).id); t.say('jny.mire.19', 'yes');
    const fire = (): number => { t.run((g) => { g.fire('monsterPhaseStart', { u: -1 }); }); return sent(t).length; };
    expect([fire(), fire()]).toEqual([0, 2]);
  });
  it('audit tobj.the-artifact-extraction (15941): with four Heroes the first three Chests are empty without a roll, and only the fourth rolls', () => {
    const t = fin('the-artifact-extraction', { n: 4 }); only(t, 'A', boss(t).id); put(t, boss(t).id, 0, 32);
    for (let i = 0; i < 4; i++) { const [x, y] = xy(objs(t, 'chest')[0].sq); put(t, 'A', x, y + 1); t.set((s) => { const u = s.units[t.id('A')]; u.ap = u.apMax; u.hp = u.hpMax = 900; s.scen.$ra = { q: [], done: [t.id('A')] } as never; }).start('A').dice([20, 20], ...(i === 3 ? [[6, 5, 'Artifact'] as [number, number, string]] : [])).act(use(t, 'chest', 'unseal')); expect([t.left, objs(t, 'artifact').length]).toEqual([0, i === 3 ? 1 : 0]); t.free().end(); }
    expect(objs(t, 'chest')).toHaveLength(1);
  });
  it('audit tobj.the-gauntlet (15952): every Climate has Elites on its table for 4 Heroes, and one Hero meets one of them', () => {
    for (const at of ['greenmark', 'ashlands', 'undermarches', 'pale-city', 'sun-drowned', 'mire']) { const t = fin('the-gauntlet', { n: 1, at: `scn.${at}-1` }); expect(t.raw.groups).toHaveLength(1); expect(t.raw.groups[0].units.map((i) => roleOf(t.raw.units[i].key))).toEqual(['Elite']); }
    // No Boss yet, so nothing has been won.
    const t = fin('the-gauntlet', { n: 2 }); expect(t.s.over).toBeNull(); slay(t, t.s.units[t.s.groups[0].units[1]]); expect(boss(t)).toBeUndefined();
  });
  it('audit tobj.collapse-the-portal (15990): 30 HP and AV 1, and +2 AV for the Boss, once and not for each Gate', () => {
    const t = fin('collapse-the-portal', { n: 3 }), b = boss(t).id, av = (): number => sum(t.s, 'av', b), l = objs(t, 'gate'); for (const o of l) expect(t.s.units[o.body![0]]).toMatchObject({ hp: 30, av: 1 });
    const with_ = av(); burn(t, t.s.units[l[0].body![0]], 30); burn(t, t.s.units[l[1].body![0]], 30); expect(av()).toBe(with_); burn(t, t.s.units[l[2].body![0]], 30); expect(av()).toBe(with_ - 2);
    expect(sent(t)).toHaveLength(0);
  });
  it('audit tobj.banish-the-shadows (16018): a melee attack reaches the Boss in the dark, and other Monsters may be shot at within 4"', () => {
    const t = fin('banish-the-shadows', { n: 1, items: ['wpn.shortbow'] }), w = t.s.units.find((u) => u.group === 2)!; only(t, 'A', boss(t).id, w.id); put(t, boss(t).id, 2, 2); put(t, 'A', 20, 20); put(t, w.id, 20, 17);
    t.start('A'); expect(t.no('attack:0', w.id)).toBeNull();
    const m = fin('banish-the-shadows', { n: 1, items: ['wpn.longsword'] }); only(m, 'A', boss(m).id); put(m, boss(m).id, 16, 16); put(m, 'A', 17, 19); m.start('A'); expect(m.no('attack:0', boss(m).id)).toBeNull();
  });
  it('audit tobj.the-moving-storm (16033): 6" of an Aura, no farther, and Monsters outside suffer nothing', () => {
    const t = fin('the-moving-storm', { n: 2 }), w = t.s.units.find((u) => u.group === 2)!; only(t, 'A', 'B', boss(t).id, w.id); put(t, boss(t).id, 1, 1); put(t, w.id, 30, 1);
    // 5 is South, 2": the centre comes to 18, 20. A stands 6" from it, and B 7".
    put(t, 'A', 18, 26); put(t, 'B', 25, 20); const hp = [t.u('A').hp, t.u('B').hp, boss(t).hp, t.s.units[w.id].hp];
    t.dice([8, 5, 'Direction'], [6, 2, 'moves'], [10, 1]).round(); expect(t.left).toBe(0);
    expect([t.u('A').hp, t.u('B').hp, boss(t).hp, t.s.units[w.id].hp]).toEqual([hp[0], hp[1] - 1, hp[2], hp[3]]);
  });
  it('audit tobj.purge-the-altars (16055): never above Max HP, nothing for a Boss more than 6" away, and nothing once the Altar is gone', () => {
    const t = fin('purge-the-altars', { n: 1 }), b = boss(t).id, o = objs(t, 'altar')[0], [x, y] = xy(o.sq); only(t, 'A', b); put(t, 'A', 1, 34);
    expect(t.s.units[o.body![0]]).toMatchObject({ hp: 35, av: 1 });
    const end = (): Table => t.run((g) => { for (const k of Object.keys(g.s.units[b].used)) delete g.s.units[b].used[k]; g.fire('actEnd', { u: b }); });
    put(t, b, x, y - 4); t.set((s) => { s.units[b].hp = s.units[b].hpMax - 5; }); t.dice([8, 8], [8, 8], [8, 8]); end(); expect([t.left, t.s.units[b].hp]).toEqual([0, t.s.units[b].hpMax]);
    t.set((s) => { s.units[b].hp = 10; }); put(t, b, x, y > 18 ? y - 12 : y + 8); t.dice(); end(); expect(t.s.units[b].hp).toBe(10);
    put(t, b, x, y - 4); burn(t, t.s.units[o.body![0]], 35); t.dice(); end(); expect(t.s.units[b].hp).toBe(10);
  });
  it('audit tobj.the-twin-threat (16070): when the scheduled form has fallen the survivor acts, and the sequence goes on as if it had not', () => {
    const t = fin('the-twin-threat', { n: 2 }), [a, b] = t.s.units.filter((u) => u.x?.key === 'boss').map((u) => u.id); only(t, 'A', 'B', a, b); put(t, a, 3, 3); put(t, b, 9, 3); put(t, 'A', 1, 34); put(t, 'B', 34, 34);
    expect([t.raw.units[a].hpMax, t.raw.units[b].hpMax].reduce((x, y) => x + y)).toBe(boss(fin('the-moving-storm', { n: 2 })).hpMax);
    slay(t, t.s.units[a]); expect(due(t.s)!.id).toBe(b); t.start('A').end();
    // Alpha's turn is over although Omega took it: now it is Omega's own.
    expect((t.s.scen.$twin as unknown as { n: number }).n).toBe(1); expect(due(t.s)!.id).toBe(b);
    t.round(); expect(t.s.units[a]).toMatchObject({ at: 'in', hp: 16 }); expect(due(t.s)!.id).toBe(b);
  });
  it('audit tobj.defend-the-innocent (16092, 16097): a Civilian at 0 HP is gone, two may live for two Heroes, and one alone is a defeat at once', () => {
    const t = fin('defend-the-innocent', { n: 2 }), l = civilians(t.s).map((u) => u.id); for (const i of l) expect(t.s.units[i]).toMatchObject({ hp: 5, av: 0, spd: 8, sz: 1, ap: 0 });
    only(t, 'A', 'B', boss(t).id, ...l); effect(t, boss(t).id, [{ op: 'damage', to: 't0', roll: '5', type: 'fire' }], [[l[0]]]); expect(t.s.units[l[0]].at).not.toBe('in'); expect(t.s.over).toBeNull();
    effect(t, boss(t).id, [{ op: 'damage', to: 't0', roll: '5', type: 'fire' }], [[l[1]]]); expect(t.s.over).toMatchObject({ winner: -1 });
  });
  it('audit tobj.defend-the-innocent (16094, 16096): whoever is safe by the South edge still counts, so that one more may die of three, and not two', () => {
    const t = fin('defend-the-innocent', { n: 2 }), l = civilians(t.s).map((u) => u.id); only(t, 'A', 'B', boss(t).id, ...l); put(t, boss(t).id, 2, 2);
    put(t, l[0], 10, 34); put(t, l[1], 16, 10); put(t, l[2], 24, 10);
    t.set((s) => { s.phase = 'party'; }).run((g) => g.fire('partyPhaseEnd', { u: -1 }));
    // 4" to the south for the others, and the first is out.
    expect([t.s.units[l[0]].at === 'in', xy(t.s.units[l[1]].sq)[1], xy(t.s.units[l[2]].sq)[1], t.s.over]).toEqual([false, 14, 14, null]);
    const kill = (u: number): void => { effect(t, boss(t).id, [{ op: 'damage', to: 't0', roll: '5', type: 'fire' }], [[u]]); };
    kill(l[1]); expect(t.s.over).toBeNull();
    kill(l[2]); expect(t.s.over).toMatchObject({ winner: -1 });
  });
  it('audit tobj.defend-the-innocent (16094): without a legal Hero too, no Civilian counts when the Boss places an area', () => {
    const t = fin('defend-the-innocent', { n: 1 }), l = civilians(t.s).map((u) => u.id); only(t, boss(t).id, ...l);
    put(t, boss(t).id, 17, 17); l.forEach((id, i) => put(t, id, 20 + i, 24));
    expect(placements(t.s, t.s.units[boss(t).id], { t: 'area', shape: { burst: 2 }, range: 12 } as never, ctx({ self: boss(t).id, tgt: boss(t).id, by: boss(t).id, own: boss(t).id, ent: BOSS_RULE, sel: [] }))).toEqual([]);
  });
});

describe('the second sweep', () => {
  it('audit rule.11-5-4.triumph-setup (15833, 15836), rule.11-5-4.triumph-support (15842): with East as the South edge the Heroes stand within 3" of it, and the one support Group, Awake and number 2, comes from the middle of the West edge, 8" from the Heroes and 6" from the Boss', () => {
    for (const n of [1, 3]) {
      const s = fin('the-artifact-extraction', { n, south: 'E' }).raw, b = s.units.find((u) => u.x?.key === 'boss')!, l = s.groups[1].units.map((i) => s.units[i]);
      const hs = s.parties[0]!.heroes.map((i) => s.units[i]);
      expect(hs.every((u) => W - 1 - (u.sq % W) < 3)).toBe(true);
      expect([s.groups.length, s.groups[0].units.includes(b.id), s.groups[0].awake, s.groups[1].awake, s.phase, s.round]).toEqual([2, true, true, true, 'party', 1]);
      expect(l.some((u) => distHalf(W, u.sq, u.sz, 18 * W, 1) <= 6)).toBe(true);
      for (const u of l) { expect(distHalf(W, u.sq, u.sz, b.sq, b.sz)).toBeGreaterThanOrEqual(12); for (const h of hs) expect(distHalf(W, u.sq, u.sz, h.sq, h.sz)).toBeGreaterThanOrEqual(16); }
    }
  });
  // 15865: "choose the nearest, then the one with the lowest current HP, then use Random Determination". choose() in src/monsters/target.ts prefers the most recent attacker (7689) before that.
  it('audit rule.11-5-4.triumph-boss-rules (15865): with the same distance and the same HP it is Random Determination, also when one of the two has hit the Boss last', () => {
    const t = fin('the-artifact-extraction', { n: 3 }); only(t, 'A', 'B', 'C', boss(t).id); put(t, boss(t).id, 16, 10); put(t, 'A', 16, 16); put(t, 'B', 18, 16); put(t, 'C', 17, 25);
    t.run((g) => { const o = addObj(g, { at: 16 * W + 16, key: 'artifact', kind: 'artifact', name: 'Artifact', carry: true, primary: true }); o.held = t.id('A'); g.s.units[t.id('A')].carry = [o.id]; g.s.scen.$did = { unseal: [[t.id('B'), g.s.round]] } as never; });
    t.set((s) => { s.units[t.id('A')].hp = 9; s.units[t.id('B')].hp = 9; const m = s.units[boss(t).id].mon!; m.lastHit = t.id('B'); });
    expect([...primaryOf(t.s, boss(t)).tied].sort()).toEqual([t.id('A'), t.id('B')].sort());
  });
});

describe('sweep 2: Triumph Boss priorities', () => {
  it('sweep rule.11-5-4.triumph-boss-rules (15865, 15866): a carrier whom the Boss cannot see gives way to Vengeful Focus, and that to the nearest', () => {
    const t = fin('the-artifact-extraction', { n: 3 }); only(t, 'A', 'B', 'C', boss(t).id); put(t, boss(t).id, 16, 10); put(t, 'A', 16, 18); put(t, 'B', 17, 14); put(t, 'C', 21, 18);
    t.run((g) => { const o = addObj(g, { at: 18 * W + 16, key: 'artifact', kind: 'artifact', name: 'Artifact', carry: true, primary: true }); o.held = t.id('A'); g.s.units[t.id('A')].carry = [o.id]; });
    burn(t, boss(t), 5, 'C');
    const pick = (): number[] => primaryOf(t.s, boss(t)).tied, veil = (k: string, on: boolean): void => { t.run((g) => { const u = g.s.units[t.id(k)]; if (on) addCond(g, u, 'invisible', {}); else u.cond = u.cond.filter((c) => c.c !== 'invisible'); }); };
    expect(pick()).toEqual([t.id('A')]);
    veil('A', true); expect(pick()).toEqual([t.id('C')]);
    veil('C', true); expect(pick()).toEqual([t.id('B')]);
    veil('A', false); expect(pick()).toEqual([t.id('A')]);
  });
});
