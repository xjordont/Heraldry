// The Triumph Finale (11.5, lines 15789 to 16120): the campaign around it, its ground, and its ten objectives as battles.
// Every expected number was worked out by hand from source/Heraldry_RC529.md. The numbers in brackets are its lines.
// The battlefield is 36 by 36 squares of 1". The centre is the footprint of the squares 17 and 18.
import { beforeAll, describe, expect, it } from 'vitest';
import { battleOf, JOURNEYS, openCampaign, PERKS } from '../../src/campaign/index.ts';
import { Camp, heroes } from '../../src/campaign/bench.ts';
import { newGame, SETUP, step } from '../../src/engine/index.ts';
import { G, run } from '../../src/engine/core.ts';
import { distHalf } from '../../src/engine/geom.ts';
import { sum } from '../../src/engine/query.ts';
import { stand } from '../../src/engine/setup.ts';
import { view } from '../../src/engine/space.ts';
import { ctx } from '../../src/engine/flow.ts';
import type { MapData, Op, State, Unit } from '../../src/engine/types.ts';
import { priority, primaryOf } from '../../src/monsters/target.ts';
import { concede } from '../../src/scenarios/index.ts';
import { addObj } from '../../src/scenarios/objects.ts';
import { roleOf } from '../../src/scenarios/random.ts';
import { civilians, due, edge } from '../../src/scenarios/triumph.scn.ts';
import { picker, randomAnswer } from '../../src/ai/random.ts';
import { C, invariants, legal, ready, Table, type Db } from '../kit.ts';

beforeAll(async () => { db = await ready(); openCampaign(db); });
let db: Db;
/** Components and Journeys that nobody has written yet do nothing here, and are taken away again. */
const quiet = (f: () => void) => (): void => {
  const l = db.components.all.map((x) => x.id).filter((x) => !PERKS[x]), j = db.journeys.all.map((x) => x.id).filter((x) => !JOURNEYS[x]);
  for (const x of l) PERKS[x] = {};
  for (const x of j) JOURNEYS[x] = [];
  try { f(); } finally { for (const x of l) delete PERKS[x]; for (const x of j) delete JOURNEYS[x]; }
};

const COLOSSUS = 'mon.the-last-colossus', W = 36;
const xy = (q: number): [number, number] => [q % W, (q / W) | 0];
interface Opt { n?: number; boss?: string; at?: string; south?: 'N' | 'E' | 'S' | 'W'; seed?: number; flat?: boolean; weather?: string; items?: string[] }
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
    let r = newGame({ seed: o.seed ?? 3, mode: 'pve', profile: 'core', scenario: `tobj.${slug}`, size: n as 1, weather: o.weather ?? 'none', variants: [`ground:${o.at ?? 'scn.greenmark-1'}`, `boss:${o.boss ?? COLOSSUS}`, 'sec:none'] }, { parties: [{ side: 0, name: 'Party', heroes: heroes(...[9, 9, 9, 9].slice(0, n)).map((h, i) => (i || !o.items ? h : { ...h, items: o.items.map((e) => ({ e, q: 1, slot: 'both' as const })) })), leader: 0 }] });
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
  const ent = `fx.camp-finale.p${made++}`, u = t.id(who);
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

/* ================================================================ campaign */

const COMPS = (): string[] => ['vault', 'barracks', 'armoury', 'apothecary', 'outer-walls'].map((x) => `comp.the-${x}`);
/** At the first question of an expedition, with this party. */
const camp = (lvl: number[], comps: number, f: (c: Camp['c']) => void = () => {}): Camp => Camp.at('solo', lvl, (c) => { c.parties[0].comps = COMPS().slice(0, comps); f(c); });
const asks = (t: Camp): string => t.go('h1', 'h2').q.at!;

describe('the solo campaign', () => {
  it('rule.11-5 (15789): the Finale belongs to solo and cooperative campaigns, and to no other', quiet(() => {
    expect(asks(camp([9, 9], 5))).toBe('finale');
    const r = Camp.at('rival', [9, 9], (c) => { c.parties.forEach((p) => { p.comps = COMPS(); }); });
    expect(r.q.at).not.toBe('finale');
  }));
  it('rule.11-5-4 (15821): five different Components, and APL 9 or 10', quiet(() => {
    expect(asks(camp([9, 9], 4))).not.toBe('finale');
    // The average is rounded down: 9 and 8 are APL 8, and 10 and 8 are APL 9.
    expect(asks(camp([9, 8], 5))).not.toBe('finale');
    expect(asks(camp([10, 8], 5))).toBe('finale');
    // The same Component twice is one.
    expect(asks(camp([9, 9], 5, (c) => { c.parties[0].comps[4] = 'comp.the-vault'; }))).not.toBe('finale');
    // Nobody has to.
    expect(camp([9, 9], 5).go('h1', 'h2').say('no').c.adv!.finale).toBeUndefined();
  }));
  it('rule.11-5-1 (15793): the fourth Hero who is dead for good ends the campaign, five Components do not', quiet(() => {
    const dead = (n: number): Camp => camp([1, 1, 1, 1, 1], 5, (c) => { c.parties[0].graves = Array.from({ length: n }, (_, i) => ({ id: `g${i}`, name: `Grave ${i}` })) as never; });
    const four = dead(4), three = dead(3);
    expect(three.c.over).toBeNull();
    expect(four.c.over).toMatchObject({ winners: [], ent: 'rule.11-5-1' });
  }));
  it('rule.11-5-1 (15795): a death counts when the next adventure comes, and not for whoever is brought back before', quiet(() => {
    const t = Camp.at('solo', [1, 1, 1, 1, 1], (c) => { c.parties[0].graves = [0, 1, 2].map((i) => ({ id: `g${i}`, name: `Grave ${i}` })) as never; });
    t.go('h1', 'h2', 'h3', 'h4').to('battle').win((u) => { u('h2').at = 'dead'; }).to('town.act');
    expect(t.c.over).toBeNull();
    expect(t.p().graves).toHaveLength(3);
    const back = Camp.at('solo', [1, 1, 1, 1, 1]); back.c = structuredClone(t.c);
    t.say('end');
    expect(t.c.over).toMatchObject({ winners: [], ent: 'rule.11-5-1' });
    back.run((k) => { k.raise(0, 'h2', 'rule.11-5-1'); }).say('end');
    expect(back.c.over).toBeNull();
    expect(back.p().graves).toHaveLength(3);
  }));
  it('rule.11-5-3 (15815): a Core Scenario that was played last is rolled again once, and Journey Home comes before Town', quiet(() => {
    const go = (...r: [number, number, string][]): Camp => { const t = Camp.at('solo', [1, 1], (c) => { c.past = [{ n: 0, scenario: 'scn.greenmark-2' }] as never; }).go('h1', 'h2').dice(...r, [10, 5, 'Event']).say('greenmark'); expect(t.left).toBe(0); return t; };
    expect(go([6, 2, 'Core Scenario'], [6, 2, 'Core Scenario']).c.adv!.scenario).toBe('scn.greenmark-2');
    expect(go([6, 2, 'Core Scenario'], [6, 4, 'Core Scenario']).c.adv!.scenario).toBe('scn.greenmark-4');
    expect(go([6, 3, 'Core Scenario']).c.adv!.scenario).toBe('scn.greenmark-3');
    const u = Camp.at('solo', [1, 1], (c) => { c.past = [{ n: 0, scenario: 'scn.greenmark-2' }] as never; });
    u.go('h1', 'h2').to('battle').win().to('town.act');
    const ph = u.ev.filter((e) => e.t === 'phase').map((e) => (e as { id: string }).id);
    expect(ph.indexOf('aftermath')).toBeLessThan(ph.indexOf('town'));
    expect(u.ev.findIndex((e) => e.t === 'result' && e.ent.startsWith('jny'))).toBeLessThan(u.ev.findIndex((e) => e.t === 'phase' && e.id === 'town'));
  }));
  it('rule.11-5-2 (15809): what a Journey grants counts before the first Coin is spent in Town', quiet(() => {
    const t = Camp.at('solo', [1, 1]).go('h1', 'h2').to('battle').set((c) => { c.parties[0].mods = [{ k: 'more', n: 1, ent: 'jny.greenmark.1' }] as never; }).win().to('town.act');
    expect(t.p().town!.tap).toBe(5);
  }));
  it('rule.11-5-4.triumph-setup (15815): the ground is rolled again once when it was the last to be played', quiet(() => {
    const t = camp([9, 9], 5, (c) => { c.past = [{ n: 0, scenario: 'scn.mire-3' }] as never; }).go('h1', 'h2').say('yes').dice([6, 3, 'Core Scenario'], [6, 5, 'Core Scenario'], [20, 1, 'Triumph Boss'], [10, 8, 'Triumph Objective']).say('mire', 'roll').to('battle');
    expect(battleOf(t.c).opts.variants).toContain('ground:scn.mire-5'); expect(t.c.adv!.scenario).toBe('tobj.purge-the-altars');
  }));
  it('rule.11-5-4.triumph-setup (15834): Climate, ground, Boss, and objective from the campaign into the battle', quiet(() => {
    const t = camp([9, 9], 5).go('h1', 'h2').say('yes');
    t.dice([6, 4, 'Core Scenario'], [20, 3, 'Triumph Boss'], [10, 7, 'Triumph Objective']).say('greenmark', 'roll').to('battle');
    const b = battleOf(t.c);
    expect(b.opts.scenario).toBe('tobj.the-moving-storm');
    expect(b.opts.variants).toEqual(expect.arrayContaining(['ground:scn.greenmark-4', `boss:${COLOSSUS}`, 'sec:none']));
    expect(t.c.adv!.climate).toBe('greenmark');
    expect(t.left).toBe(0);
  }));
  it('rule.11-5-4.party-choice (16120): from 16 on the party chooses any of the fifteen, and 15 is still a Boss', quiet(() => {
    const go = (n: number): Camp => camp([9, 9], 5).go('h1', 'h2').say('yes').dice([20, n, 'Triumph Boss'], ...(n < 16 ? [[10, 1, 'Triumph Objective'] as [number, number, string]] : [])).say('mire', 'scn.mire-1');
    for (const n of [16, 20]) {
      const t = go(n);
      expect(t.q.at).toBe('boss');
      expect(t.q.options).toHaveLength(15);
      t.dice([10, 1, 'Triumph Objective']).say('tboss.sirrach-the-black').to('battle');
      expect(battleOf(t.c).opts.variants).toContain('boss:mon.sirrach-the-black');
    }
    expect(battleOf(go(15).to('battle').c).opts.variants).toContain('boss:mon.vossegar-of-the-flooded-cathedral');
  }));
  it('rule.11-5-4.defeat (15875): a lost Finale ends the campaign without Journey, Aftermath, or Town', quiet(() => {
    const go = (winner: 0 | -1): Camp => camp([9, 9], 5).go('h1', 'h2').say('yes').free().to('battle').win(() => {}, { winner, grade: winner ? 'catastrophe' : 'major', lines: [{ why: 'Boss', n: 200, kind: 'cv' }] });
    const t = go(-1);
    expect(t.c.over).toMatchObject({ winners: [], ent: 'rule.11-5-4.defeat' });
    expect(t.ev.some((e) => e.t === 'result' && e.ent.startsWith('jny'))).toBe(false);
    expect(t.ev.some((e) => e.t === 'phase' && e.id === 'town')).toBe(false);
    expect(t.p().coins).toBe(20);
    expect(go(0).c.over).toMatchObject({ winners: [0], ent: 'rule.11-1-5.triumph' });
  }));
});

/* =================================================================== setup */

describe('the ground', () => {
  it('rule.11-5-4.triumph-setup (15832): 36 by 36, the Boss in the centre and Awake, the party within 3" of its South edge, and the party first', () => {
    for (const e of ['N', 'E', 'S', 'W'] as const) {
      const t = fin('endless-tide'.replace(/^/, 'the-'), { south: e }), s = t.raw, b = boss(t);
      expect([s.map.w, s.map.h]).toEqual([36, 36]);
      const [x, y] = xy(b.sq);
      expect(b.sz).toBe(3); expect([x, y].every((v) => v >= 16 && v <= 17)).toBe(true);
      expect(s.groups[b.group! - 1]).toMatchObject({ n: 1, awake: true });
      for (const id of s.parties[0]!.heroes) { const [hx, hy] = xy(s.units[id].sq); expect({ N: hy, S: 35 - hy, W: hx, E: 35 - hx }[e]).toBeLessThan(3); }
      // North is the edge opposite.
      const q = edge(t.s, 'N').map(xy);
      expect(q.every(([a, c]) => ({ N: c === 35, S: c === 0, W: a === 35, E: a === 0 })[e])).toBe(true);
      expect(s.monstersFirst).toBeFalsy(); expect(s.phase).toBe('party'); expect(s.round).toBe(1);
      // No PvE Initiative in Round 1, and no Secondary Objective (15830).
      expect((s.scen.sec as string[] | undefined) ?? []).toEqual([]);
      // Nor a Pressure Clock: the Finale uses only what is listed (15823), and has no other limit (15875).
      expect(s.scen.clock).toBeUndefined(); expect(s.global.some((r) => r.r.startsWith('clock.'))).toBe(false);
    }
  });
  it('rule.11-5-4.triumph-support (15842): one Awake Group, number 2, at the midpoint of the North edge, 8" from the party and 6" from the Boss', () => {
    for (const n of [1, 2, 3, 4]) {
      const t = fin('the-moving-storm', { n, seed: 10 + n }), l = t.raw.groups;
      expect(l).toHaveLength(2);
      expect(l[1]).toMatchObject({ n: 2, awake: true });
      const us = l[1].units.map((i) => t.raw.units[i]), b = boss(t);
      expect(Math.min(...us.map((u) => distHalf(W, u.sq, u.sz, 17, 2)))).toBeLessThanOrEqual(2);
      for (const u of us) { expect(distHalf(W, u.sq, u.sz, b.sq, b.sz)).toBeGreaterThanOrEqual(12); for (const h of t.raw.parties[0]!.heroes) expect(distHalf(W, u.sq, u.sz, t.raw.units[h].sq, 1)).toBeGreaterThanOrEqual(16); }
    }
  });
  it('rule.11-5-4.triumph-boss-table (16101): each of the fifteen Bosses stands on the board, with Max HP by Boss Scale', () => {
    const t = camp([9, 9], 5); void t;
    const hp: [string, number][] = [['the-ancient-void-dragon', 0], ['the-hollow-crown-of-the-ashlands', 0], ['the-last-colossus', 96], ['avatar-of-the-old-growth', 0], ['the-broodmother-prime', 0], ['captain-veyr-of-the-forsaken', 0], ['the-frost-bailiff-magistrate', 0], ['the-sun-crowned-prince', 0], ['the-antlered-warden-of-the-tithe', 0], ['the-voice-beneath-the-bells', 0], ['maelthorn-the-verdant', 0], ['sirrach-the-black', 0], ['visath-the-white', 0], ['khorrun-the-dracolich', 0], ['vossegar-of-the-flooded-cathedral', 0]];
    for (const [k, v] of hp) {
      const a = boss(fin('the-moving-storm', { n: 1, boss: `mon.${k}` })), b = boss(fin('the-moving-storm', { n: 3, boss: `mon.${k}` }));
      expect(a.key).toBe(`mon.${k}`); expect(b.hpMax).toBe(3 * a.hpMax); expect(a.mon!.boss).toBe(true);
      if (v) expect(a.hpMax).toBe(v);
    }
  });
  it('every ground of the thirty-six carries every objective, whichever edge is the South edge', () => {
    const slugs = ['the-arcane-anchors', 'the-endless-tide', 'the-artifact-extraction', 'the-gauntlet', 'collapse-the-portal', 'banish-the-shadows', 'the-moving-storm', 'purge-the-altars', 'the-twin-threat', 'defend-the-innocent'], bad: string[] = [];
    let i = 0;
    for (const c of ['greenmark', 'ashlands', 'undermarches', 'pale-city', 'sun-drowned', 'mire']) for (let k = 1; k <= 6; k++) for (const slug of slugs) {
      const o: Opt = { n: 1 + (i % 4), at: `scn.${c}-${k}`, south: (['N', 'E', 'S', 'W'] as const)[(i >> 2) % 4], seed: 100 + i, flat: false };
      i++;
      try { const t = fin(slug, o), e = invariants(t.raw); if (t.raw.phase !== 'party' || e.length) bad.push(`${slug} ${JSON.stringify(o)}: ${t.raw.phase} ${e[0] ?? ''}`); } catch (e) { bad.push(`${slug} ${JSON.stringify(o)}: ${String(e).slice(0, 120)}`); }
    }
    expect(bad.slice(0, 5)).toEqual([]);
  }, 600_000);
});

/* ================================================================== common */

describe('what the ten have in common', () => {
  it('rule.11-5-4.triumph-boss-rules (15865): a Hero with the objective first, then the last to damage the Boss, then the nearest', () => {
    const t = fin('banish-the-shadows', { n: 3 });
    only(t, 'A', 'B', 'C', boss(t).id); put(t, boss(t).id, 16, 16); put(t, 'A', 15, 20); put(t, 'B', 17, 20); put(t, 'C', 20, 20);
    t.set((s) => { for (const o of s.objs) if (o.kind === 'beacon') o.x = { ...o.x, lit: 1 }; });
    const pick = (): number[] => primaryOf(t.s, boss(t)).tied;
    burn(t, boss(t), 5, 'C');
    expect(pick()).toEqual([t.id('C')]);
    // Another Hero takes that over.
    burn(t, boss(t), 5, 'B');
    expect(pick()).toEqual([t.id('B')]);
    // Whoever lights a Beacon this round comes before that.
    t.set((s) => { const o = s.objs.find((x) => x.kind === 'beacon')!; o.x = { ...o.x, lit: 0 }; o.sq = 21 * W + 14; });
    t.start('A').act(use(t, 'beacon', 'light', objs(t, 'beacon').findIndex((o) => !o.x?.lit)));
    expect(objs(t, 'beacon').every((o) => o.x?.lit)).toBe(true);
    expect(priority(t.s, boss(t), t.u('A'))! > priority(t.s, boss(t), t.u('B'))!).toBe(true);
    expect(priority(t.s, boss(t), t.u('B'))! > priority(t.s, boss(t), t.u('C'))!).toBe(true);
    // It is over with the round.
    t.set((s) => { s.round++; });
    expect(priority(t.s, boss(t), t.u('A'))).toBe(priority(t.s, boss(t), t.u('C')));
  });
  it('rule.11-5-4.victory (15873): the objective and half the party, rounded up, by the North edge and only after the rest', () => {
    const t = fin('the-moving-storm', { n: 3 });
    only(t, 'A', 'B', 'C', boss(t).id);
    put(t, 'A', 10, 0); t.start('A');
    // Before the Boss is slain nobody is extracted: they can only withdraw.
    const early = t.s.units[t.id('A')]; expect(early.x?.out).toBeUndefined(); t.end();
    slay(t, boss(t)); expect(t.s.over).toBeNull();
    out(t, 'A', 5); expect(t.s.over).toBeNull(); expect(t.u('A').x?.out).toBe('core');
    out(t, 'B', 7); expect(t.s.over).toMatchObject({ winner: 0, grade: 'major' });
  });
  it('rule.11-5-4.triumph-success-and-failure (15871): the wrong edge does not count, one Hero is enough for a party of two, and a concession is a Defeat', () => {
    const t = fin('the-moving-storm', { n: 2 });
    slay(only(t, 'A', 'B', boss(t).id), boss(t));
    expect(concede(t.s, 0).state.over).toMatchObject({ winner: -1 });
    expect(() => out(t, 'B', 35 * W + 7)).toThrow(/way out/); t.end(); expect(t.s.over).toBeNull();
    out(t, 'A', 7); expect(t.s.over).toMatchObject({ winner: 0 });
  });
  it('rule.11-5-4.defeat (15875): it is lost when every Hero is dead, and no round limit ends it', () => {
    const t = fin('the-moving-storm', { n: 2 });
    only(t, 'A', 'B', boss(t).id); put(t, 'A', 17, 21); put(t, 'B', 18, 21);
    t.set((s) => { s.round = 30; }).free().round();
    expect(t.s.over).toBeNull();
    t.set((s) => { for (const k of ['A', 'B']) { const u = s.units[t.id(k)]; u.hp = 0; u.at = 'dead'; } });
    t.round();
    expect(t.s.over).toMatchObject({ winner: -1, grade: 'catastrophe' });
  });
  it('rule.11-5-2 (15803): the reward for the Boss is lost when nobody escapes, and kept with the victory', () => {
    const a = fin('the-moving-storm', { n: 1 }), b = fin('the-moving-storm', { n: 1 });
    slay(only(a, 'A', boss(a).id), boss(a)); slay(only(b, 'A', boss(b).id), boss(b));
    out(a, 'A', 7); expect(a.s.over!.coins[0]).toBe(200);
    b.set((s) => { const u = s.units[b.id('A')]; u.hp = 0; u.at = 'dead'; }).round();
    expect(b.s.over!.coins[0]).toBe(0);
  });
  it('rule.11-5-4.triumph-minions (15846): one roll for each placement, one Group for them all, Awake, and no more than the limits', () => {
    const t = fin('the-endless-tide', { n: 2 });
    only(t, 'A', 'B', boss(t).id); put(t, 'A', 3, 30); put(t, 'B', 5, 30);
    const wave = (die: number): void => { t.set((s) => { s.scen.$sent = { r: 0, n: 0 }; for (const u of s.units) if (u.kind === 'monster') u.acted = true; for (const g of s.groups) g.acted = true; }); t.dice([3, die, 'Triumph Minion'], [4, 1, 'edge']); t.run((g) => { g.s.phase = 'monster'; g.fire('monsterPhaseStart', { u: -1 }); }); expect(t.left).toBe(0); };
    wave(1); expect(sent(t).map((u) => u.key)).toEqual(['mon.goblin', 'mon.goblin']);
    const n = t.s.groups.find((x) => x.x?.sent)!.n; expect(n).toBe(3); expect(t.s.groups[n - 1].awake).toBe(true);
    // The whole Group falls, and the next ones join it all the same.
    for (const u of sent(t)) slay(t, u);
    wave(2); expect(sent(t).slice(2).map((u) => u.key)).toEqual(['mon.beastman', 'mon.beastman']);
    expect(t.s.groups.filter((x) => x.x?.sent)).toHaveLength(1);
    // 3 x Party Size in all: 6. Four are placed, two more fit, and then nothing comes and nothing is rolled.
    wave(3); expect(sent(t)).toHaveLength(6);
    t.dice(); t.run((g) => { g.fire('monsterPhaseStart', { u: -1 }); }); expect(sent(t)).toHaveLength(6);
  });
  it('rule.11-5-4.triumph-objective-table (15881): the objects are no combatants, and whoever has HP can be attacked', () => {
    const t = fin('purge-the-altars', { n: 1, items: ['wpn.longsword'] }), o = objs(t, 'altar')[0];
    only(t, 'A', boss(t).id); const [x, y] = xy(o.sq);
    put(t, boss(t).id, 2, 2); put(t, 'A', x, y + 1);
    expect(t.s.groups.some((g) => g.units.some((i) => t.s.units[i].x?.obj !== undefined))).toBe(false);
    const b = t.s.units[o.body![0]]; expect([b.hp, b.av, b.kind]).toEqual([35, 1, 'thing']);
    // It can be attacked, but it takes no condition, and it cannot be moved or healed.
    burn(t, b, 10); expect(hpOf(t, 'altar')).toBe(25);
    effect(t, 'A', [{ op: 'cond', to: 't0', c: 'prone' }, { op: 'push', to: 't0', d: 3 }, { op: 'heal', to: 't0', roll: '5' }], [[b.id]]);
    const c = t.s.units[b.id]; expect([c.cond.length, c.sq, c.hp]).toEqual([0, o.sq, 25]);
    // A Check that it has to make fails, without a roll that could save it.
    effect(t, 'A', [{ op: 'check', who: 't0', ab: 'STR', pass: [{ op: 'thp', to: 'self', n: 9 }], fail: [{ op: 'thp', to: 'self', n: 2 }] }], [[b.id]]);
    expect(t.u('A').thp).toBe(2);
    t.start('A'); expect(t.no('attack:0', b.id)).toBeNull();
  });
});

/* ================================================================= the ten */

describe('the ten objectives', () => {
  it('tobj.the-arcane-anchors (15885): Ward-Pillars round the centre, and a Boss whom nothing touches until the last has fallen', () => {
    for (const n of [1, 2, 3, 4]) {
      const t = fin('the-arcane-anchors', { n }), l = objs(t, 'pillar'), b = boss(t);
      expect(l).toHaveLength(n);
      for (const o of l) { expect([t.s.units[o.body![0]].hp, t.s.units[o.body![0]].av]).toEqual([40, 2]); expect(distHalf(W, o.sq, 1, b.sq, b.sz)).toBeGreaterThanOrEqual(16); }
      if (n < 4) continue;
      // Equally spaced: one to each side of the centre.
      expect(new Set(l.map((o) => { const [x, y] = xy(o.sq); return Math.abs(x - 18) > Math.abs(y - 18) ? (x > 18 ? 'E' : 'W') : y > 18 ? 'S' : 'N'; })).size).toBe(4);
    }
    const t = fin('the-arcane-anchors', { n: 2 }), full = boss(t).hpMax;
    only(t, 'A', 'B', boss(t).id); put(t, 'A', 16, 21); put(t, 'B', 18, 21);
    const try1 = (): void => { burn(t, boss(t), 10); effect(t, 'A', [{ op: 'cond', to: 't0', c: 'slowed' }], [[boss(t).id]]); };
    try1(); expect([boss(t).hp, boss(t).cond.length]).toEqual([full, 0]);
    burn(t, t.s.units[objs(t, 'pillar')[0].body![0]], 40); expect(objs(t, 'pillar')).toHaveLength(1);
    try1(); expect([boss(t).hp, boss(t).cond.length]).toEqual([full, 0]);
    burn(t, t.s.units[objs(t, 'pillar')[0].body![0]], 40);
    try1(); expect([boss(t).hp, boss(t).cond.map((c) => c.c)]).toEqual([full - 10, ['slowed']]);
    slay(t, boss(t)); expect(t.s.over).toBeNull(); out(t, 'A', 7); expect(t.s.over).toMatchObject({ winner: 0 });
  });
  it('tobj.the-endless-tide (15907): the Boss keeps 1 HP until Round 8 is over, and may fall in Round 9', () => {
    const t = fin('the-endless-tide', { n: 2 });
    only(t, 'A', 'B', boss(t).id); put(t, 'A', 16, 21);
    t.set((s) => { s.round = 8; }); burn(t, boss(t), 9999); expect(boss(t).hp).toBe(1);
    burn(t, boss(t), 9999); expect(boss(t).hp).toBe(1);
    t.set((s) => { s.round = 9; }); burn(t, boss(t), 5); expect(boss(t).at).toBe('dead');
  });
  it('tobj.the-endless-tide (15917): as many Minions as the starting party, at a random edge, never more than twice the party at once', () => {
    const t = fin('the-endless-tide', { n: 1 });
    only(t, 'A', boss(t).id); put(t, 'A', 3, 30);
    const wave = (e: number, n: number): void => { const was = sent(t).length; t.set((s) => { s.scen.$sent = { r: 0, n: 0 }; }).dice([3, 1, 'Triumph Minion'], [4, e, 'edge']).run((g) => { g.s.phase = 'monster'; g.fire('monsterPhaseStart', { u: -1 }); }); expect(sent(t)).toHaveLength(was + n); };
    wave(2, 1); expect(xy(sent(t)[0].sq)[0]).toBe(35);
    wave(4, 1); expect(xy(sent(t)[1].sq)[0]).toBe(0);
    // Two are there already: nobody comes, and nothing is rolled.
    t.dice().run((g) => { g.fire('monsterPhaseStart', { u: -1 }); }); expect(sent(t)).toHaveLength(2);
    // One falls, and one more may come. That makes three, and there will never be a fourth.
    slay(t, sent(t)[0]); wave(1, 1); slay(t, sent(t)[1]); slay(t, sent(t)[2]);
    t.dice().run((g) => { g.fire('monsterPhaseStart', { u: -1 }); }); expect(sent(t)).toHaveLength(3);
  });
  it('tobj.the-endless-tide (15919): out by the North edge in Rounds 9 and 10, not before and not after', () => {
    const go = (): Table => { const t = fin('the-endless-tide', { n: 2 }); only(t, 'A', 'B', boss(t).id); put(t, 'B', 2, 30); return t; };
    const a = go(); a.set((s) => { s.round = 9; }); out(a, 'A', 7); expect(a.s.over).toMatchObject({ winner: 0 });
    // In Round 8 the way is not open yet, so nobody leaves (14820, R-58).
    const b = go(); b.set((s) => { s.round = 8; }); expect(() => out(b, 'A', 7)).toThrow(); expect(b.s.over).toBeNull(); expect(b.u('A').at).toBe('in');
    b.set((s) => { s.round = 10; }); b.dice().free().round(); expect(b.s.over).toMatchObject({ winner: -1 });
    // Three Heroes need two. With one left it is lost at once.
    const c = fin('the-endless-tide', { n: 3 }); only(c, 'A', 'B', 'C', boss(c).id); put(c, 'C', 2, 30);
    c.set((s) => { s.round = 3; s.units[c.id('A')].at = 'dead'; s.units[c.id('A')].hp = 0; s.units[c.id('B')].at = 'dead'; s.units[c.id('B')].hp = 0; }).round();
    expect(c.s.over).toMatchObject({ winner: -1 });
  });
  it('tobj.the-artifact-extraction (15922): one Chest more than Heroes on the midline, an INT Check for 1 AP, and nothing in the first', () => {
    for (const n of [1, 2, 3, 4]) { const l = objs(fin('the-artifact-extraction', { n }), 'chest'); expect(l).toHaveLength(n + 1); if (n % 2) for (const o of l) expect(Math.abs(xy(o.sq)[1] - 18)).toBeLessThanOrEqual(3); }
    const t = fin('the-artifact-extraction', { n: 2 }); only(t, 'A', 'B', boss(t).id); put(t, boss(t).id, 0, 0);
    const open = (r: number, ...more: [number, number, string][]): void => { const [x, y] = xy(objs(t, 'chest')[0].sq); put(t, 'A', x, y + 1); t.set((s) => { const u = s.units[t.id('A')]; u.ab = [0, 0, 0, 0]; u.ap = u.apMax; }).start('A').dice([20, r], ...more).act(use(t, 'chest', 'unseal')); expect(t.left).toBe(0); };
    open(1); expect(objs(t, 'chest')).toHaveLength(3); expect(t.u('A').ap).toBe(t.u('A').apMax - 1); t.free().end();
    // Two are left closed after this one: it is empty, without a roll.
    open(19); expect(objs(t, 'chest')).toHaveLength(2); expect(objs(t, 'artifact')).toHaveLength(0); t.free().end();
    // One is left closed: on a 5 the Artifact is in the one just opened.
    open(19, [6, 5, 'Artifact']); expect(objs(t, 'artifact')).toHaveLength(1); expect(objs(t, 'chest')).toHaveLength(1);
  });
  it('tobj.the-artifact-extraction (15941): on a 6 it is in the last Chest, and whoever takes it out by the North edge wins alone', () => {
    const t = fin('the-artifact-extraction', { n: 1 }); only(t, 'A', boss(t).id); put(t, boss(t).id, 0, 30);
    const open = (...more: [number, number, string][]): void => { const [x, y] = xy(objs(t, 'chest')[0].sq); put(t, 'A', x, y + 1); t.set((s) => { const u = s.units[t.id('A')]; u.ap = u.apMax; }).start('A').dice([20, 19], ...more).act(use(t, 'chest', 'unseal')); expect(t.left).toBe(0); };
    open([6, 6, 'Artifact']); expect(objs(t, 'artifact')).toHaveLength(0); t.free().end();
    open(); expect(objs(t, 'artifact')).toHaveLength(1);
    const take = legal.actions(t.s, t.id('A')).find((b) => b.id.startsWith(`interact:${objs(t, 'artifact')[0].id}`))!; t.free().act(take.id);
    expect(t.u('A').carry).toHaveLength(1);
    // The one who carries it is whom the Boss wants most.
    expect(priority(t.s, boss(t), t.u('A'))).toBeGreaterThanOrEqual(90);
    t.end(); out(t, 'A', 7); expect(t.s.over).toMatchObject({ winner: 0, grade: 'major' });
  });
  it('tobj.the-artifact-extraction (15943): a Hero who falls drops the Artifact, and no Hero left means defeat', () => {
    const t = fin('the-artifact-extraction', { n: 2 }); only(t, 'A', 'B', boss(t).id); put(t, boss(t).id, 0, 0); put(t, 'A', 10, 10); put(t, 'B', 20, 30);
    t.run((g) => { const o = addObj(g, { at: 10 * W + 11, key: 'artifact', kind: 'artifact', name: 'Artifact', carry: true, primary: true }); o.held = t.id('A'); g.s.units[t.id('A')].carry = [o.id]; });
    burn(t, 'A', 999, 'B'); const o = objs(t, 'artifact')[0]; expect(o.held).toBe(-1); expect(distHalf(W, o.sq, 1, 10 * W + 10, 1)).toBeLessThanOrEqual(2);
    t.set((s) => { for (const k of ['A', 'B']) { const u = s.units[t.id(k)]; u.at = 'dead'; u.hp = 0; } }).round(); expect(t.s.over).toMatchObject({ winner: -1 });
  });
  it('tobj.the-gauntlet (15948): Elites of the 9 to 10 band at the printed places, no Boss, and no support Group', () => {
    const at: Record<number, [number, number][]> = { 1: [[18, 0]], 2: [[35, 18], [0, 18]], 3: [[18, 0], [35, 18], [0, 18]], 4: [[18, 0], [35, 18], [0, 18]] };
    for (const n of [1, 2, 3, 4]) {
      const t = fin('the-gauntlet', { n }), l = t.raw.groups; expect(l).toHaveLength(1); expect(l[0]).toMatchObject({ n: 1, awake: true }); expect(boss(t)).toBeUndefined();
      const us = l[0].units.map((i) => t.raw.units[i]); expect(us).toHaveLength(n);
      for (const u of us) expect(roleOf(u.key)).toBe('Elite');
      at[n].forEach(([x, y], i) => expect(distHalf(W, us[i].sq, us[i].sz, y * W + x, 1)).toBeLessThanOrEqual(2));
      if (n === 4) expect(Math.min(distHalf(W, us[3].sq, us[3].sz, 0, 1), distHalf(W, us[3].sq, us[3].sz, 35, 1))).toBeLessThanOrEqual(2);
    }
  });
  it('tobj.the-gauntlet (15970): the Boss comes at once when the last Elite falls, and that activation triggers no Relentless Assault', () => {
    const t = fin('the-gauntlet', { n: 2 }), l = t.s.groups[0].units; put(t, 'A', 10, 30); put(t, 'B', 12, 30);
    t.set((s) => { for (const i of l) stand(s, s.units[i], (3 + s.units[i].id) * W + 3); });
    slay(t, t.s.units[l[0]]); expect(boss(t)).toBeUndefined();
    t.set((s) => { s.units[l[1]].hp = 1; }).start('A'); effect(t, 'A', [{ op: 'damage', to: 't0', roll: '5', type: 'fire', noDodge: true }], [[l[1]]]);
    expect(boss(t).at).toBe('in'); expect(xy(boss(t).sq).every((v) => v >= 16 && v <= 17)).toBe(true); expect(boss(t).hp).toBe(2 * 96);
    t.end(); expect(boss(t).mon!.bossActs).toBe(0);
    // The other Hero does.
    t.start('B').end(); expect(boss(t).mon!.bossActs).toBe(1);
    slay(t, boss(t)); expect(t.s.over).toBeNull(); out(t, 'A', 7); expect(t.s.over).toMatchObject({ winner: 0 });
  });
  it('tobj.collapse-the-portal (15975): Gates across the centre line, +2 AV for the Boss, and a SPI Check for 2 AP', () => {
    for (const n of [1, 2, 3, 4]) { const t = fin('collapse-the-portal', { n }), l = objs(t, 'gate'); expect(l).toHaveLength(n); for (const o of l) expect([t.s.units[o.body![0]].hp, t.s.units[o.body![0]].av]).toEqual([30, 1]); }
    const t = fin('collapse-the-portal', { n: 2 }); only(t, 'A', 'B', boss(t).id); put(t, boss(t).id, 0, 0);
    const av = (): number => boss(t).av + sum(t.s, 'av', boss(t).id); expect(av()).toBe(9);
    const go = (r: number): void => { const [x, y] = xy(objs(t, 'gate')[0].sq); put(t, 'A', x, y + 1); t.set((s) => { const u = s.units[t.id('A')]; u.ab = [0, 0, 0, 0]; u.ap = u.apMax; }).start('A').dice([20, r]).act(use(t, 'gate', 'disrupt')); expect(t.u('A').ap).toBe(t.u('A').apMax - 2); t.free().end(); };
    go(1); expect(objs(t, 'gate')).toHaveLength(2);
    go(19); expect(objs(t, 'gate')).toHaveLength(1); expect(av()).toBe(9);
    burn(t, t.s.units[objs(t, 'gate')[0].body![0]], 30); expect(objs(t, 'gate')).toHaveLength(0); expect(av()).toBe(7);
  });
  it('tobj.collapse-the-portal (15996): Minions within 2" of a random intact Gate, and none once every Gate is gone', () => {
    const t = fin('collapse-the-portal', { n: 2 }); only(t, 'A', 'B', boss(t).id); put(t, boss(t).id, 0, 0); put(t, 'A', 3, 33); put(t, 'B', 5, 33);
    burn(t, t.s.units[objs(t, 'gate')[0].body![0]], 30);
    const o = objs(t, 'gate')[0], fire = (): Table => t.run((g) => { g.s.phase = 'monster'; g.fire('monsterPhaseStart', { u: -1 }); });
    t.dice([3, 2, 'Triumph Minion']); fire(); expect(sent(t)).toHaveLength(2);
    for (const u of sent(t)) { expect(u.key).toBe('mon.beastman'); expect(distHalf(W, u.sq, u.sz, o.sq, 1)).toBeLessThanOrEqual(4); }
    burn(t, t.s.units[o.body![0]], 30); t.dice(); fire(); expect(sent(t)).toHaveLength(2);
  });
  it('tobj.banish-the-shadows (16001): nobody sees farther than 4", and no ranged attack at the Boss, until the last Beacon is lit', () => {
    for (const n of [1, 2, 3, 4]) expect(objs(fin('banish-the-shadows', { n }), 'beacon')).toHaveLength(n);
    const t = fin('banish-the-shadows', { n: 2, items: ['wpn.shortbow'] }); only(t, 'A', 'B', boss(t).id); put(t, boss(t).id, 16, 16); put(t, 'A', 17, 22); put(t, 'B', 17, 24);
    const look = (k: string): boolean => view(t.s, t.u(k), boss(t)).ok;
    t.set((s) => { for (const k of ['A', 'B']) { const u = s.units[t.id(k)]; u.hp = u.hpMax = 900; } });
    // The Colossus fills 16 to 18: A is 4" away, and B is 6" away.
    expect([look('A'), look('B')]).toEqual([true, false]);
    const shoot = (): string | null => { t.set((s) => { for (const u of s.units) u.ap = u.apMax; }).start('A'); const r = t.no('attack:0', boss(t).id); t.end(); return r; };
    expect(shoot()).toMatch(/Banish the Shadows protects/);
    const light = (): void => { const i = objs(t, 'beacon').findIndex((o) => !o.x?.lit), [x, y] = xy(objs(t, 'beacon')[i].sq); put(t, 'B', x, y + 1); t.set((s) => { s.scen.$ra = { q: [], done: [t.id('A'), t.id('B')] } as never; for (const u of s.units) u.ap = u.apMax; }).start('B').act(use(t, 'beacon', 'light', i)); expect(t.u('B').ap).toBe(t.u('B').apMax - 1); t.end(); };
    // The Boss has answered A by Relentless Assault: back to its place.
    light(); put(t, boss(t).id, 16, 16); put(t, 'A', 17, 22); put(t, 'B', 17, 24); expect(look('B')).toBe(false);
    slay(t, boss(t)); // Slain too soon is slain all the same (16020), but the Beacon is still missing.
    expect(t.s.over).toBeNull(); light(); out(t, 'A', 7); expect(t.s.over).toMatchObject({ winner: 0 });
    const u = fin('banish-the-shadows', { n: 1 }); only(u, 'A', boss(u).id); put(u, boss(u).id, 16, 16); put(u, 'A', 17, 26);
    u.set((s) => { for (const o of s.objs) if (o.kind === 'beacon') { o.sq = 27 * W + 17; } }).start('A').act(use(u, 'beacon', 'light')); expect(view(u.s, u.u('A'), boss(u)).ok).toBe(true);
    const v = fin('banish-the-shadows', { n: 1, items: ['wpn.shortbow'] }); only(v, 'A', boss(v).id); put(v, boss(v).id, 16, 16); put(v, 'A', 17, 22); v.set((s) => { for (const o of s.objs) if (o.kind === 'beacon') o.x = { ...o.x, lit: 1 }; }).start('A'); expect(v.no('attack:0', boss(v).id)).toBeNull();
  });
  it('tobj.the-moving-storm (16023): the safe area moves 1d6" in a random direction, and 1d10 arcane for each ally outside it', () => {
    const t = fin('the-moving-storm', { n: 2 }), z = () => t.s.zones.find((x) => x.name === 'Safe area')!; only(t, 'A', 'B', boss(t).id);
    expect(xy(z().at!)).toEqual([18, 18]); put(t, boss(t).id, 2, 2); put(t, 'A', 18, 16); put(t, 'B', 18, 24);
    const a = t.u('A').hp, b = t.u('B').hp, m = boss(t).hp;
    // 1 is North, 4": the centre is at 18, 14. A is inside, and B, 10" away, is not. The Boss is no ally.
    t.dice([8, 1, 'Direction'], [6, 4, 'moves'], [10, 7]).round(); expect(t.left).toBe(0);
    expect(xy(z().at!)).toEqual([18, 14]); expect([t.u('A').hp, t.u('B').hp, boss(t).hp]).toEqual([a, b - 7, m]);
    // It stops with its centre at the edge.
    t.set((s) => { s.zones.find((x) => x.name === 'Safe area')!.at = 2 * W + 18; }); put(t, 'A', 18, 3); put(t, 'B', 19, 3);
    t.dice([8, 1, 'Direction'], [6, 6, 'moves']).round(); expect(xy(z().at!)).toEqual([18, 0]); expect(t.left).toBe(0);
  });
  it('tobj.the-moving-storm (16033): a direction counts from the party, whose South edge may be any edge', () => {
    const t = fin('the-moving-storm', { n: 1, south: 'W' }); only(t, 'A', boss(t).id); put(t, 'A', 20, 18);
    // The party looks East: its North is the East of the map.
    t.dice([8, 1, 'Direction'], [6, 3, 'moves']).round(); expect(xy(t.s.zones.find((x) => x.name === 'Safe area')!.at!)[0]).toBeGreaterThanOrEqual(20);
  });
  it('tobj.purge-the-altars (16038): 3d8 times Boss Scale for the first activation of a round that ends within 6" of an intact Altar', () => {
    for (const n of [1, 2, 3, 4]) { const l = objs(fin('purge-the-altars', { n }), 'altar'); expect(l).toHaveLength(n); for (const o of l) expect(distHalf(W, o.sq, 1, 17 * W + 17, 2)).toBeLessThanOrEqual(12); }
    const t = fin('purge-the-altars', { n: 2 }); only(t, 'A', 'B', boss(t).id); const o = objs(t, 'altar')[0];
    t.set((s) => { for (const x of s.objs) if (x.id !== o.id && x.kind === 'altar') { x.gone = true; } }); put(t, 'A', 3, 33); put(t, 'B', 5, 33);
    const end = (x: number, y: number): void => { put(t, boss(t).id, x, y); t.run((g) => g.fire('actEnd', { u: boss(t).id })); }, [ox, oy] = xy(o.sq);
    t.set((s) => { s.units[boss(t).id].hp = 100; });
    // 7" away: nothing, and it does not use up the first time.
    t.dice(); end(ox + 7, oy); expect(boss(t).hp).toBe(100);
    t.dice([8, 2, 'Altar'], [8, 5, 'Altar'], [8, 3, 'Altar']); end(ox + 6, oy); expect(boss(t).hp).toBe(120); expect(t.left).toBe(0);
    t.dice(); end(ox + 6, oy); expect(boss(t).hp).toBe(120);
    t.free().round(); t.dice([8, 1, 'Altar'], [8, 1, 'Altar'], [8, 1, 'Altar']); end(ox + 6, oy); expect(boss(t).hp).toBe(126);
    t.free().round(); burn(t, t.s.units[o.body![0]], 35); t.dice(); end(ox + 6, oy); expect(boss(t).hp).toBe(126);
  });
  it('tobj.the-twin-threat (16060): Alpha has half rounded up, Omega half rounded down, both in Group 1 and within 6" of the centre', () => {
    // 129 x 1 is odd for no Boss of an even party: with one Hero and an odd HP value the halves differ.
    const t = fin('the-twin-threat', { n: 3 }), [a, b] = t.raw.units.filter((u) => u.x?.key === 'boss');
    expect([a.hpMax, b.hpMax, a.hp, b.hp]).toEqual([144, 144, 144, 144]); expect([a.group, b.group]).toEqual([1, 1]); expect(t.raw.groups[0].awake).toBe(true);
    for (const u of [a, b]) expect(distHalf(W, u.sq, u.sz, 17 * W + 17, 2)).toBeLessThanOrEqual(12);
  });
  it('tobj.the-twin-threat (16070): one form for each Hero, Alpha first, in turn across the rounds, and the survivor for the one that has fallen', () => {
    const t = fin('the-twin-threat', { n: 3 }); const [a, b] = t.s.units.filter((u) => u.x?.key === 'boss').map((u) => u.id);
    only(t, 'A', 'B', 'C', a, b); put(t, 'A', 1, 34); put(t, 'B', 4, 34); put(t, 'C', 7, 34); t.set((s) => { for (const u of s.units) if (u.kind === 'hero') { u.hp = u.hpMax = 900; } });
    const who = (): number[] => t.evs('activate').concat(t.evs('act.start')).filter((e) => [a, b].includes((e as { u: number }).u)).map((e) => (e as { u: number }).u);
    const back = (): void => { t.set((s) => { stand(s, s.units[a], 3 * W + 3); stand(s, s.units[b], 3 * W + 9); }); };
    back(); const seen: number[] = [], turn = (k: string): void => { expect(due(t.s)!.id).toBeDefined(); seen.push(due(t.s)!.id); t.start(k).end(); back(); };
    turn('A'); turn('B'); turn('C'); expect(seen).toEqual([a, b, a]);
    if (who().length) expect([...new Set(who())]).toEqual([a, b]);
    // Both have the same number of activations behind them: the later ones have no AI Steps.
    expect(t.s.units[a].mon!.bossActs).toBe(3); expect(t.s.units[b].mon!.bossActs).toBe(3);
    t.round(); expect(due(t.s)!.id).toBe(b);
    slay(t, t.s.units[b]); expect(due(t.s)!.id).toBe(a);
  });
  it('tobj.the-twin-threat (16072): a form that fell comes back within 2" of the other with 8 HP for each Boss Scale, and both in one round is victory', () => {
    const t = fin('the-twin-threat', { n: 3 }); const [a, b] = t.s.units.filter((u) => u.x?.key === 'boss').map((u) => u.id); only(t, 'A', 'B', 'C', a, b);
    slay(t, t.s.units[a]); expect(t.s.units[a].at).toBe('dead'); t.free().round();
    const x = t.s.units[a], y = t.s.units[b]; expect([x.at, x.hp]).toEqual(['in', 24]); expect(distHalf(W, x.sq, x.sz, y.sq, y.sz)).toBeLessThanOrEqual(4);
    slay(t, t.s.units[b]); slay(t, t.s.units[a]); t.free().round();
    expect([t.s.units[a].at, t.s.units[b].at]).toEqual(['dead', 'dead']); out(t, 'A', 7); expect(t.s.over).toBeNull(); out(t, 'B', 9); expect(t.s.over).toMatchObject({ winner: 0 });
  });
  it('tobj.the-twin-threat (16068): the forms share what is spent, and a Recharge of one is a Recharge of both', () => {
    const t = fin('the-twin-threat', { n: 2 }); const [a, b] = t.s.units.filter((u) => u.x?.key === 'boss').map((u) => u.id); only(t, 'A', 'B', a, b); put(t, 'A', 1, 34); put(t, 'B', 5, 34);
    const look = (): Table => t.run((g) => g.fire('actEnd', { u: a }));
    t.set((s) => { s.units[a].mon!.spent = { breath: true }; s.units[a].used['adventure:x'] = 1 as never; }); look();
    expect([t.s.units[b].mon!.spent.breath, t.s.units[b].used['adventure:x']]).toEqual([true, 1]);
    t.set((s) => { s.units[b].mon!.spent = {}; }); look(); expect(t.s.units[a].mon!.spent.breath).toBeFalsy();
  });
  it('tobj.defend-the-innocent (16077): one Civilian more than Heroes, 5 HP, AV 0, 4", no AP, and no Check that succeeds', () => {
    for (const n of [1, 2, 3, 4]) expect(civilians(fin('defend-the-innocent', { n }).s)).toHaveLength(n + 1);
    const t = fin('defend-the-innocent', { n: 2 }), c = civilians(t.s)[0];
    expect([c.hp, c.av, c.spd, c.sz, c.ap, c.apMax, c.side, c.kind]).toEqual([5, 0, 8, 1, 0, 0, 0, 'npc']); expect(t.s.parties[0]!.heroes).not.toContain(c.id);
    for (let i = 0; i < 6; i++) effect(t, 'A', [{ op: 'check', who: 't0', ab: 'DEX', pass: [{ op: 'thp', to: 'self', n: 9 }], fail: [{ op: 'thp', to: 'self', n: 2 }] }], [[c.id]]); expect(t.u('A').thp).toBe(2);
    burn(t, c, 5); expect(t.s.units[c.id].at).toMatch(/dead|gone/);
    // Two are left for two Heroes. One more, and it is lost at once.
    expect(t.s.over).toBeNull(); burn(t, civilians(t.s)[1], 5); expect(t.s.over).toMatchObject({ winner: -1 });
  });
  it('tobj.defend-the-innocent (16094): the Boss wants the Hero nearest to a Civilian, a Civilian only without any Hero, and others want whom they like', () => {
    const t = fin('defend-the-innocent', { n: 2 }), [c, d, e] = civilians(t.s); only(t, 'A', 'B', boss(t).id, c.id, d.id, e.id, ...t.s.groups[1].units.slice(0, 1)); const wolf = t.s.groups[1].units[0];
    put(t, boss(t).id, 10, 10); put(t, c.id, 13, 10); put(t, d.id, 13, 12); put(t, e.id, 20, 20); put(t, 'A', 9, 13); put(t, 'B', 18, 20); put(t, wolf, 15, 10);
    // A is 1" from the Boss, B 2" from a Civilian. The last to hurt the Boss changes nothing: this priority is the highest.
    burn(t, boss(t), 5, 'A'); expect(primaryOf(t.s, boss(t)).tied).toEqual([t.id('B')]);
    expect(priority(t.s, boss(t), t.s.units[c.id])).toBeNull(); expect(priority(t.s, t.s.units[wolf], t.s.units[c.id])).not.toBeNull();
    // An area that covers them hurts them all the same.
    effect(t, boss(t).id, [{ op: 'damage', to: 't0', roll: '2', type: 'fire' }], [[c.id]]); expect(t.s.units[c.id].hp).toBe(3);
    t.set((s) => { for (const k of ['A', 'B']) s.units[t.id(k)].at = 'escaped'; }); expect(primaryOf(t.s, boss(t)).tied).toEqual([c.id]);
  });
  it('tobj.defend-the-innocent (16094): 4" toward the South edge after each Party Phase, and whoever leaves there is safe', () => {
    const t = fin('defend-the-innocent', { n: 1 }), [c, d] = civilians(t.s); only(t, 'A', boss(t).id, c.id, d.id); put(t, boss(t).id, 1, 1); put(t, c.id, 20, 20); put(t, d.id, 10, 33); put(t, 'A', 30, 5);
    const flee = (): Table => t.run((g) => g.fire('partyPhaseEnd', { u: -1 }));
    flee(); expect(xy(t.s.units[c.id].sq)).toEqual([20, 24]); expect(t.s.units[d.id].at).toBe('escaped');
    flee(); flee(); flee(); expect(t.s.units[c.id].at).toBe('escaped');
    slay(t, boss(t)); expect(t.s.over).toBeNull(); out(t, 'A', 7); expect(t.s.over).toMatchObject({ winner: 0 });
  });
  it('tobj.the-twin-threat (16072): at the start of the Monster Phase only the form that is due does what it does then', () => {
    const t = fin('the-twin-threat', { n: 2 }), [a, b] = t.s.units.filter((u) => u.x?.key === 'boss').map((u) => u.id); only(t, 'A', 'B', a, b);
    const r = 'fx.camp-finale.tick'; if (!C.rules.has(r)) C.addRule(r, r, { name: 'Tick', on: [{ at: 'monsterPhaseStart', who: 'any', do: [{ op: 'thp', to: 'self', n: 3 }] }] } as never);
    t.set((s) => { for (const i of [a, b]) s.units[i].rules.push({ r, id: s.nextId++, own: -1 }); }).free();
    const thp = (): number[] => [a, b].map((i) => t.s.units[i].thp), both = (): boolean => [a, b].every((i) => t.s.units[i].rules.some((x) => x.r === r));
    monsters(t); expect(thp()).toEqual([3, 0]); expect(both()).toBe(true);
    t.set((s) => { for (const u of s.units) u.thp = 0; (s.scen.$twin as { n: number }).n = 1; }); monsters(t); expect(thp()).toEqual([0, 3]);
    // The survivor does it in its place.
    t.set((s) => { for (const u of s.units) u.thp = 0; s.units[b].at = 'dead'; s.units[b].hp = 0; }); monsters(t); expect(thp()[0]).toBe(3);
  });
  it('tobj.the-twin-threat (16068): an odd number of HP leaves Alpha with one more', () => {
    let odd = 0;
    for (const x of db.triumphBosses.all) { const k = x.id.replace('tboss.', 'mon.'), full = boss(fin('the-moving-storm', { n: 1, boss: k })).hpMax; if (full % 2 === 0) continue; odd++; const [a, b] = fin('the-twin-threat', { n: 1, boss: k }).raw.units.filter((u) => u.x?.key === 'boss'); expect([a.hpMax, b.hpMax]).toEqual([(full + 1) / 2, (full - 1) / 2]); }
    expect(odd).toBeGreaterThan(0);
  });
  it('every objective can be played on real ground from the first round on, and nothing breaks', () => {
    const slugs = db.triumphObjectives.all.map((x) => x.id), l = db.triumphBosses.all, rows: string[] = [];
    slugs.forEach((id, i) => {
      const n = 1 + (i % 4), pick = picker(40 + i);
      let r = newGame({ seed: 40 + i, mode: 'pve', profile: 'core', scenario: id, size: n as 1, variants: ['auto-setup', `ground:scn.${['greenmark', 'ashlands', 'undermarches', 'pale-city', 'sun-drowned', 'mire'][i % 6]}-${1 + (i % 6)}`, `boss:${l[(i * 4) % l.length].id.replace('tboss.', 'mon.')}`, 'sec:none'] }, { parties: [{ side: 0, name: 'Party', heroes: heroes(...[9, 9, 9, 9].slice(0, n)), leader: 0 }] }), k = 0;
      try { for (; !r.state.over && k < 1500; k++) r = step(r.state, randomAnswer(r.state, r.next!, pick)); const e = invariants(r.state); if (e.length || r.state.round < 1) rows.push(`${id}: ${e[0]}`); } catch (e) { rows.push(`${id}, step ${k}, Round ${r.state.round}: ${String(e).slice(0, 200)}`); }
    });
    expect(rows).toEqual([]);
  }, 600_000);
});
