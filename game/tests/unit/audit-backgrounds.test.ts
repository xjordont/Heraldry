// Audit of the backgrounds (6.10, lines 2393 to 2580). Every expected number is worked out from the text before the test was run.
import { beforeAll, expect, it } from 'vitest';
import { C, ready, table, type Db, type Table, type Who } from '../kit.ts';
import { attach, hideDistance, speed } from '../../src/engine/unit.ts';
import { priority } from '../../src/monsters/index.ts';
import { conclude } from '../../src/engine/battle.ts';
import { maxHp, maxNrg } from '../../src/engine/query.ts';
import { moverOf } from '../../src/engine/move.ts';
import { verifyPath } from '../../src/engine/path.ts';
import { G2, occ } from '../../src/engine/space.ts';
import { asks, choose, draft, randomHero, sheet, starting, type Draft } from '../../src/setup/create.ts';
import { Camp, heroes } from '../../src/campaign/bench.ts';
import { JOURNEYS, openCampaign, type Roll } from '../../src/campaign/index.ts';
import { CAUSE, TAG, type ActSpec, type CauseName, type Op, type TagName } from '../../src/engine/types.ts';

let db: Db;
beforeAll(async () => { db = await ready('backgrounds'); });

const ID = 'fx.audit-backgrounds.';
let n = 0;
/** A button that runs these ops. */
const kit = (ops: unknown[], x: Partial<ActSpec> = {}): { r: string; go: string } => { const r = `${ID}k${n++}`; C.addRule(r, r, { name: 'Kit', acts: [{ id: 'go', name: 'Kit', cost: {}, ...x, do: ops as Op[] }] }); return { r, go: `ability:${r}#act.go` }; };
type Ab = [number, number, number, number];
const hero = (rules: string[] = [], x: Partial<Who> = {}, items: string[] = ['wpn.longsword'], ab: Ab = [0, 0, 0, 0]): Who => ({ plain: ab, ap: 9, rules, ...x, rec: { items: items.map((e, i) => ({ e, q: 1, ...(i ? {} : { slot: 'main' as const }) })), ...x.rec } });
const foe = (x: Partial<Who> = {}): Who => ({ plain: [0, 0, 0, 0], side: 1, hp: 60, ap: 0, ...x });
const put = (rows: string[], who: Record<string, Who>, x: object = {}): Table => table({ rows, who, ...x } as never).set((s) => { for (const u of s.units) delete u.x?.martial; });
const hp = (t: Table, who: string): number => t.u(who).hp;
const effect = (t: Table, who: string, ops: unknown[], by = who): Table => { const ent = `${ID}p${n++}`; C.addProg(`${ent}#do`, ent, ops as Op[]); const u = t.id(who), b = t.id(by); return t.run((g) => g.push('prog', { c: { self: b, tgt: u, by: b, own: b, ent, names: {} }, ps: [{ p: `${ent}#do`, i: 0 }] })); };

const made = (bg: string, cls = 'cls.fighter'): Draft => choose(db, choose(db, choose(db, draft('h', 'T'), 'anc', 'anc.dwarf'), 'bg', bg), 'cls', cls);
const kitOf = (bg: string): string[] => starting(db, made(bg)).map((i) => `${i.q} ${i.e}`);
/** A finished Hero of this background, and the coins that the background brought. */
const built = (bg: string, cls = 'cls.fighter'): { h: ReturnType<typeof randomHero>['hero']; coins: number } => {
  const x = randomHero(db, () => 0, { id: 'h', name: 'T', roll: [], set: { anc: 'anc.dwarf', bg, cls, pkg: `pkg.${cls.slice(4)}.a` } });
  return { h: x.hero, coins: x.coins - db.packages.get(x.draft.a.pkg[0]).coins };
};
/** The same Hero in a battle. */
const battle = (h: ReturnType<typeof built>['h']): Table => table({ rows: ['A.'], who: { A: { plain: [0, 0, 0, 0], rec: { ...h, fixed: undefined, hpMax: h.hpMax } } } });
const fought = (h: ReturnType<typeof built>['h']): { hpMax: number; nrgMax: number; spd: number } => { const t = battle(h), u = t.u('A'); return { hpMax: maxHp(t.s, u), nrgMax: maxNrg(t.s, u), spd: u.spd }; };
const maxSpeed = (h: ReturnType<typeof built>['h']): number => { const t = battle(h); return speed(t.s, t.u('A')) / 2; };
const paint = (t: Table, cells: [number, number][], tags: TagName[], cause: CauseName[] = []): Table =>
  t.set((s) => { s.patches.push({ id: 900 + s.patches.length, cells: cells.map(([a, b]) => t.sq(a, b)), addTags: tags.reduce((k, y) => k | TAG[y], 0), ...(cause.length ? { cause: cause.reduce((k, y) => k | CAUSE[y], 0) } : {}) }); s.terrKey = `ta${n++}`; });
/** Inches that the Move action along row 0 to column `to` costs. */
const costs = (t: Table, to: number): number => { const u = t.u('A'), v = verifyPath(G2(t.s), occ(t.s), moverOf(t.s, u, 'walk', { act: 1 }), Array.from({ length: to }, (_, i) => [t.sq(i + 1, 0), 'w']), 40); return v.ok ? v.cost / 2 : -1; };
const lose = (t: Table, who: string, k: number, ent: string): number => { const before = hp(t, who); t.run((g) => { g.push('lose', { u: t.id(who), n: k, by: -1, sid: -1, ent, why: ent }); }); return before - hp(t, who); };
const over = (t: Table, winner: 0 | 1 | -1, grade: string): Table => t.run((g) => conclude(g, { winner, grade, why: 'test', coins: [10, 0], detail: { accounts: [{ coins: 10, items: [], lines: [], cut: 0 }, null] } }));
const find = (t: Table, who: string, ...items: string[]): Table => t.run((g) => { g.push('treasure', { u: t.id(who), n: 0, mode: 'normal', items: items.map((e) => ({ e, q: 1 })), why: 'Chest' }); });
const pack = (t: Table): string[] => t.u('A').items.filter((i) => i.e.startsWith('pot.')).map((i) => `${i.e} ${i.q}`);
const checkDice = (rules: string[], op: Record<string, unknown>, x: Partial<ActSpec> = {}, rows = ['A.......'], who: Record<string, Who> = {}): number => {
  const k = kit([{ op: 'check', who: 'self', ...op }], x);
  const t = put(rows, { A: hero([...rules, k.r]), ...who }).start('A').dice([20, 9], [20, 9]).act(k.go);
  return 2 - t.left;
};
/** Whom a wolf may choose among, by name. */
const flock = (rows: string[], who: Record<string, Who> = {}, f?: (t: Table) => void): string[] => {
  const all: Record<string, Who> = { A: hero(['bg.shepherd']), W: { m: 'mon.dire-wolf' }, C: hero(), D: hero(), ...who };
  const t = put(rows, Object.fromEntries(Object.entries(all).filter(([k]) => rows.join('').includes(k))));
  f?.(t);
  return ['A', 'C', 'D'].filter((k) => rows.join('').includes(k) && priority(t.s, t.u('W'), t.u(k)) !== null);
};

/* ------------------------------------------------ creation */

it('rule.6-10 (2393): the twenty backgrounds stand in the order of the table, so a roll of 5 is the Smuggler and 20 the Vagabond', () => {
  const q = asks(db, choose(db, draft('h', 'T'), 'anc', 'anc.dwarf')).find((x) => x.id === 'bg')!;
  expect(q.options.map((o) => o.id.replace('bg.', ''))).toEqual('farmer nomad sailor soldier smuggler courier scout performer artisan scholar apprentice alchemist believer hermit cultist shepherd merchant noble pauper vagabond'.split(' '));
});
it('bg.farmer (2427): the 3 Max HP are there from the first moment, and once', () => {
  const t = battle(built('bg.farmer').h), s = battle(built('bg.soldier').h);
  expect([hp(t, 'A') - hp(s, 'A'), hp(t, 'A')]).toEqual([3, fought(built('bg.farmer').h).hpMax]);
});
it('bg.artisan (2491): Chest armour and a shield may be chosen as well as a weapon, never gear or ammunition', () => {
  const kinds = new Set<string>();
  for (const cls of ['fighter', 'paladin', 'cleric', 'rogue']) for (const p of 'abc') {
    let d: Draft; try { d = choose(db, made('bg.artisan', `cls.${cls}`), 'pkg', `pkg.${cls}.${p}`); } catch { continue; }
    const q = asks(db, d).find((x) => x.id === 'bg.artisan'); if (!q) continue;
    const l = starting(db, d);
    for (const o of q.options) { const e = o.id.slice(o.id.indexOf(':') + 1), i = l.find((x) => x.e === e); kinds.add(e.slice(0, 3)); expect([e, i?.qual?.length ?? 0]).toEqual([e, 0]); if (e.startsWith('arm.')) expect((db.armours.find(e) as { slot?: string } | undefined)?.slot ?? 'chest').toBe('chest'); }
  }
  expect([...kinds].sort()).toEqual(['arm', 'shd', 'wpn']);
});
it('bg.apprentice (2507): a Hybrid class is not Martial, so it has 2 more Max NRG and no scrolls', () => {
  const p = built('bg.apprentice', 'cls.paladin').h, q = built('bg.scholar', 'cls.paladin').h;
  expect([sheet(db, p).nrg - sheet(db, q).nrg, fought(p).nrgMax - fought(q).nrgMax, p.items.filter((i) => i.e.startsWith('scr.')).length]).toEqual([2, 2, 0]);
});

/* ------------------------------------------------ STR */

/** The same board, with a "yes" ready for every question that says "may". */
const glad: typeof put = (...x) => put(...x).say(...Array<string>(9).fill('yes'));
it('bg.nomad (2435): a loss of 1 from terrain is none, and a fall, a Power, or a poison is not reduced and spends nothing (R-146)', () => {
  const t = glad(['A.......'], { A: hero(['bg.nomad']) });
  expect([lose(t, 'A', 2, 'rule.4-4-10'), lose(t, 'A', 2, 'pow.arcane.fireball'), lose(t, 'A', 2, 'psn.t1.x'), lose(t, 'A', 1, 'rule.2-9-4'), lose(t, 'A', 1, 'rule.2-9-4')]).toEqual([2, 2, 2, 0, 1]);
});
// RC532 2497: "you may reduce that damage or HP loss by 1".
it('bg.nomad (2435): a hazard of the scenario counts', () => {
  const t = glad(['Ax......'], { A: hero(['bg.nomad'], { spd: 12 }) }), u = glad(['Ax......'], { A: hero([], { spd: 12 }) });
  const step = (x: Table): number => { x.start('A').dice([4, 3], [6, 3], [20, 1]).free(); x.run((g) => { g.push('prog', { c: { self: 0, tgt: 0, by: -1, own: -1, ent: HAZ, names: {} }, ps: [{ p: `${HAZ}#do`, i: 0 }] }); }); return 20 - hp(x, 'A'); };
  const HAZ = 'scn.audit-backgrounds.vent';
  C.addProg(`${HAZ}#do`, HAZ, [{ op: 'area', at: 'self', shape: { aura: 1 }, hits: 'any' }, { op: 'damage', to: 'tgt', roll: '3', type: 'fire' }] as Op[]);
  expect([step(u), step(t)]).toEqual([3, 2]);
});
it('bg.sailor (2443): Slippery Terrain that something else makes as well still asks for a Check, and wet ground does not', () => {
  const checks = (two: boolean): number => {
    const t = put(['A......'], { A: hero(['bg.sailor'], { spd: 12 }) }), at: [number, number][] = [[1, 0], [2, 0]];
    paint(t, at, ['slippery'], ['ice']); if (two) paint(t, at, ['slippery']);
    t.start('A').dice([20, 19], [20, 19]).move(3, 0); return t.evs('check').length;
  };
  expect([checks(false), checks(true)]).toEqual([0, 1]);
});
it('bg.sailor (2443): the movement of a Shift is as free as that of a Move', () => {
  const t = put(['A~~....'], { A: hero(['bg.sailor']) }), v = verifyPath(G2(t.s), occ(t.s), moverOf(t.s, t.u('A'), 'shift', { act: 1 }), [[t.sq(1, 0), 'w']], 40);
  expect(v.ok && v.cost / 2).toBe(1);
});
it('bg.sailor (2443): of Slippery and Difficult Terrain that the weather made, only the Check goes, and nobody else is spared', () => {
  const go = (rules: string[], tags: TagName[], cause: CauseName[], extra = false): [number, number] => {
    const t = put(['A......'], { A: hero(rules, { spd: 12 }) });
    paint(t, [[1, 0], [2, 0]], tags, cause); if (extra) paint(t, [[1, 0], [2, 0]], ['slippery']);
    const c = costs(t, 2); t.start('A').dice([20, 19], [20, 19]).move(3, 0); return [c, t.evs('check').length];
  };
  const s = ['bg.sailor'];
  // "Weather" stands with Slippery Terrain alone: the cost of weather that is not wind, rain, or ice is paid.
  expect([go(s, ['slippery'], ['weather']), go(s, ['slippery', 'difficult'], ['weather'])]).toEqual([[2, 0], [4, 0]]);
  expect([go([], ['slippery'], ['weather'])[1], go(s, ['slippery'], ['weather'], true)[1], go(s, ['slippery'], [])[1]]).toEqual([1, 1, 1]);
});
it('bg.sailor (2443): the Advantage is for forced movement by wind or water alone, and Disadvantage cancels it', () => {
  const push = [{ op: 'slide', to: 'self', d: 1, dir: 3 }], prone = [{ op: 'cond', to: 'self', c: 'prone' }];
  const d = (op: Record<string, unknown>): number => checkDice(['bg.sailor'], { ab: 'DEX', ...op }, {}, ['.A.....']);
  expect([d({ against: 'water', fail: push }), d({ against: 'water', fail: prone }), d({ fail: push }), d({ against: 'wind', fail: push, dis: '1' })]).toEqual([2, 1, 1, 1]);
});
it('bg.soldier (2451): a melee attack outside your activation is the first of the round too, and a pair of Light weapons is one attack', () => {
  const t = put(['AB......'], { A: hero(['bg.soldier']), B: foe() }).start('B').dice([8, 4], [8, 4], [8, 4]);
  effect(t, 'B', [{ op: 'attack', who: 'self', at: 'tgt', how: 'melee', free: true }], 'A');
  expect(hp(t, 'B')).toBe(55);
  t.end().start('A').act('attack:0', 'B');
  expect(hp(t, 'B')).toBe(51);
  const p = put(['AB......'], { A: { ...hero(['bg.soldier']), rec: { items: [{ e: 'wpn.dagger', q: 1, slot: 'main' }, { e: 'wpn.shortsword', q: 1, slot: 'off' }] } }, B: foe() }).start('A').dice([4, 2], [6, 3]).act('attack:0+1', 'B');
  expect((p.evs('damage.roll') as unknown as { total: number }[]).map((r) => r.total)).toEqual([3, 4]);
  expect(60 - hp(p, 'B')).toBeLessThanOrEqual(4);
});

/* ------------------------------------------------ DEX */

it('bg.smuggler (2459): in Cover, Hide works 2" from an enemy where others cannot, and it does not hide from one beside you', () => {
  const at = (rules: string[], row: string): string | null => { const t = put([row], { A: hero(rules), B: foe() }); t.set((s) => { s.patches.push({ id: 951, cells: [t.sq(0, 0)], type: 1 }); s.terrKey = `ta${n++}`; }); return t.start('A').no('hide'); };
  expect(at(['bg.smuggler'], 'A.B...')).toBeNull();
  expect([at([], 'A.B...'), at(['bg.smuggler'], 'AB....')]).not.toContain(null);
});
it('bg.courier (2467): the extra inch is there in every Move, and armour does not take it away', () => {
  const t = put(['A...............'], { A: hero(['bg.courier']) }), base = put(['A...............'], { A: hero() });
  const s = speed(base.s, base.u('A')) / 2;
  expect(speed(t.s, t.u('A')) / 2).toBe(s + 1);
  expect(t.start('A').move(s + 1, 0).u('A').sq).toBe(s + 1);
  expect(() => base.start('A').move(s + 1, 0)).toThrow();
});
it('bg.scout (2475): each Move of the activation ignores 1"', () => {
  const t = put(['Ad.d....'], { A: hero(['bg.scout'], { spd: 2 }) }).start('A').move(2, 0).move(4, 0);
  expect(t.u('A').sq).toBe(4);
});
const armed = { rec: { items: [{ e: 'wpn.longsword', q: 1, slot: 'main' as const }] } };
// RC532 2545: "you may reduce the final damage dealt to each target by that enemy's next attack this round by 1".
it('bg.performer (2483): an attack that misses is the next attack all the same (R-147), and a Power is none', () => {
  const t = glad(['AB......', 'CD......'], { A: hero(['bg.performer']), B: foe({ ap: 9, ...armed }), C: hero([], { hp: 40 }) }).start('A').dice([8, 5]).act('attack:0', 'B').end().start('B').dice([8, 1], [8, 5], [8, 5]).act('attack:0', 'C').act('attack:0', 'C');
  expect(40 - hp(t, 'C')).toBe(5);
  const p = glad(['AB......', 'CD......'], { A: hero(['bg.performer']), B: foe({ ap: 9, ...armed }), C: hero([], { hp: 40 }) }).start('A').dice([8, 5]).act('attack:0', 'B').end().start('B');
  effect(p, 'C', [{ op: 'damage', to: 'tgt', roll: '3', type: 'fire' }], 'B');
  expect(40 - hp(p, 'C')).toBe(3);
  p.dice([8, 5]).act('attack:0', 'C');
  expect(40 - hp(p, 'C')).toBe(3 + 4);
});
// RC532 2545: "you may reduce the final damage dealt to each target by that enemy's next attack this round by 1".
it('bg.performer (2483): no reduction when AV stopped the damage, two Performers take off 1 and not 2, and never below 0', () => {
  const t = glad(['AB......', 'EC......'], { A: hero(['bg.performer']), E: hero(['bg.performer']), B: foe({ ap: 9, av: 20, ...armed }), C: hero([], { hp: 40 }) }).start('A').dice([8, 5]).act('attack:0', 'B');
  t.end().start('B').dice([8, 5]).act('attack:0', 'C');
  expect(40 - hp(t, 'C')).toBe(5);
  const d = glad(['AB......', 'EC......'], { A: hero(['bg.performer']), E: hero(['bg.performer']), B: foe({ ap: 9, ...armed }), C: hero([], { hp: 40, av: 4 }) }).start('A').dice([8, 5]).act('attack:0', 'B').end().start('E').dice([8, 5]).act('attack:0', 'B').end();
  d.start('B').dice([8, 6]).act('attack:0', 'C');
  expect(40 - hp(d, 'C')).toBe(1);
  const z = glad(['AB......', 'EC......'], { A: hero(['bg.performer']), E: hero(), B: foe({ ap: 9, ...armed }), C: hero([], { hp: 40, av: 6 }) }).start('A').dice([8, 5]).act('attack:0', 'B').end().start('B').dice([8, 6]).act('attack:0', 'C');
  expect(hp(z, 'C')).toBe(40);
});

/* ------------------------------------------------ INT and SPI */

it('bg.scholar (2499): a STR or DEX Check on the same lock, and a Check to resist a hazard, have no Advantage; Disadvantage cancels it', () => {
  const s = ['bg.scholar'];
  expect([checkDice(s, { ab: 'INT', about: 'lock' }, { interact: true }), checkDice(s, { ab: 'STR', about: 'lock' }, { interact: true }), checkDice(s, { ab: 'INT', about: 'magical lock' }, { interact: true }), checkDice(s, { ab: 'INT', dis: '1' }, { interact: true })]).toEqual([2, 1, 1, 1]);
  expect(checkDice(s, { ab: 'INT', against: 'hazard' })).toBe(1);
});
it('bg.alchemist (2515): two Alchemists gain one potion each, and three potions of one type are one choice', () => {
  const H = 'pot.t1.healing-potion', t = put(['ACE.B'], { A: hero(['bg.alchemist'], {}, []), E: hero(['bg.alchemist'], {}, []), C: hero([], {}, []), B: foe() });
  find(t, 'C', H, H, H);
  const of = (w: string): number => t.u(w).items.filter((i) => i.e === H).reduce((k, i) => k + i.q, 0);
  expect([of('A'), of('E')]).toEqual([1, 1]);
  find(t, 'C', H);
  expect([of('A'), of('E')]).toEqual([1, 1]);
});
it('bg.believer (2523): at the edge of 6", from two Believers, one Advantage is all, and it meets Disadvantage as one', () => {
  const roll = (op: Record<string, unknown>): number => {
    const k = kit([{ op: 'check', who: 'self', ab: 'SPI', fail: [{ op: 'cond', to: 'self', c: 'frightened' }], ...op }]);
    return 3 - put(['C.....A.....D'], { A: hero([k.r]), C: hero(['bg.believer']), D: hero(['bg.believer']) }).start('A').dice([20, 9], [20, 9], [20, 9]).act(k.go).left;
  };
  expect([roll({}), roll({ dis: '1' })]).toEqual([2, 1]);
});
it('bg.hermit (2531): an ally who left the battlefield or is dead does not count, and a Hireling does', () => {
  const at = (f: (t: Table) => void, who: Who = hero()): number => {
    const k = kit([{ op: 'check', who: 'self', ab: 'SPI' }]), t = put(['A.C...'], { A: hero(['bg.hermit', k.r]), C: who });
    t.set(() => f(t)); return 2 - t.start('A').dice([20, 9], [20, 9]).act(k.go).left;
  };
  expect([at((t) => { t.u('C').at = 'escaped'; }), at((t) => { t.u('C').at = 'dead'; t.u('C').hp = 0; }), at(() => {}, { hire: 'hire.guard' })]).toEqual([2, 2, 1]);
});
// RC532 2601: "you may restore up to 2 HP to yourself".
it('bg.cultist (2539): an enemy who bleeds out by your doing counts, one who falls to nobody does not, and a Knocked Out Cultist restores nothing', () => {
  const make = (x: Partial<Who> = {}): Table => glad(['ACB.....'], { A: hero(['bg.cultist'], { hp: 10, ...x }), C: hero(), B: foe({ hp: 1 }) });
  const loss = (t: Table, by: number): number => { t.run((g) => { g.push('lose', { u: t.id('B'), n: 3, by, sid: -1, ent: 'cond.bleeding', why: 'x' }); }); return hp(t, 'A'); };
  const a = make(), b = make();
  expect([loss(a, a.id('C')), loss(b, -1)]).toEqual([12, 10]);
  const ko = make().set((s) => { s.units[0].hp = 0; });
  effect(ko, 'B', [{ op: 'damage', to: 'tgt', roll: '5', type: 'fire' }], 'C');
  expect(hp(ko, 'A')).toBe(0);
});
it('bg.shepherd (2547): the Monster walks past the Shepherd in its own activation, and attacks the one it is Engaged with', () => {
  // C and A are 5" away. A has the lower HP, which would settle the tie for A.
  const t = put(['.....C', 'W.....', '......', '.....A'], { W: { m: 'mon.dire-wolf' }, A: hero(['bg.shepherd'], { hp: 3 }), C: hero([], { hp: 60 }) }).free().start('W');
  expect(hp(t, 'A')).toBe(3);
  // Between two adjacent enemies there is no hiding: the lowest HP is attacked (7672).
  const e = put(['CWA...'], { W: { m: 'mon.dire-wolf' }, A: hero(['bg.shepherd'], { hp: 6 }), C: hero([], { hp: 60 }) }).free().start('W');
  expect(hp(e, 'C')).toBe(60);
});
it('bg.shepherd (2547): two inches from a Monster with Reach is not Engaged (1485)', () => {
  expect(flock(['W.A...', '.C....'].map((r) => r))).toEqual(['C']);
  expect(flock(['CW.A..'])).toEqual(['C']);
});

/* ------------------------------------------------ Luck */

const road: Roll[] = [[6, 1, 'Core Scenario'], [10, 5, 'Event']], home: Roll = [20, 10, 'Journey'];
it('bg.merchant (2554): one sale at 75% or one purchase at 90%, rounded up, once in a Town Phase for two Merchants, on the Roster but not in the Active Party', () => {
  expect(openCampaign(db)).toEqual([]);
  JOURNEYS['jny.greenmark.10'] = [];
  const shop = (bg: string): Camp => Camp.at('solo', [1, 1, 1], (c) => { const p = c.parties[0]; p.heroes[1].hero.bg = bg; p.heroes[2].hero.bg = bg; p.storage = [{ e: 'wpn.longsword', q: 2 }]; }).dice(...road, home).say(['h1'], 'greenmark').win().say('town.buy-and-sell-goods');
  // The Longsword costs 12c: 9c at 75%, 6c at 50%, and 10.8c, so 11c, at 90%.
  const s = shop('bg.merchant'), c0 = s.p().coins;
  s.say('sell:storage:0', 'merchant');
  expect(s.p().coins - c0).toBe(9);
  s.say('sell:storage:0');
  expect(s.p().coins - c0).toBe(15);
  const b = shop('bg.merchant'), b0 = b.p().coins;
  b.say('buy:wpn.longsword||0', 'more0');
  expect(b0 - b.p().coins).toBe(11);
  const f = shop('bg.farmer'), f0 = f.p().coins;
  f.say('sell:storage:0');
  expect(f.p().coins - f0).toBe(6);
});
it('bg.noble (2563): a withdrawal or a loss pays nothing, and a Noble of the rivals pays only the rivals', () => {
  const pay = (winner: 0 | 1 | -1, side: 0 | 1, apl = 5): number[] => {
    const t = put(['A...B'], { A: hero(side === 0 ? ['bg.noble'] : []), B: foe({ rules: side === 1 ? ['bg.noble'] : [] }) }, { apl });
    return over(t, winner, winner === -1 ? 'draw' : 'win').s.over!.coins.map((x) => x);
  };
  expect([pay(0, 0)[0], pay(1, 0)[0], pay(-1, 0)[0], pay(0, 1)[0]]).toEqual([20, 10, 10, 10]);
});
// RC532 2633: "you may roll 1d6. On 4-6, remain at 1 HP instead."
it('bg.pauper (2571): exactly 0 HP calls for the die, 1 HP does not, and Temporary HP come first', () => {
  const blow = (k: number, x: Partial<Who>, dice: [number, number][]): [number, number] => { const t = glad(['A.....'], { A: hero(['bg.pauper'], x) }).dice(...dice); effect(t, 'A', [{ op: 'damage', to: 'tgt', roll: `${k}`, type: 'fire' }]); return [hp(t, 'A'), t.left]; };
  expect([blow(5, { hp: 5 }, [[6, 4]]), blow(4, { hp: 5 }, [[6, 4]]), blow(6, { hp: 5, thp: 3 }, [[6, 4]])]).toEqual([[1, 0], [1, 1], [2, 1]]);
});
// RC532 2641: "you may reroll it before resolving Critical Failure".
it('bg.vagabond (2579): the retained die counts, so a 1 beside a 12 with Advantage is no natural 1, and with Disadvantage it is', () => {
  const roll = (op: Record<string, unknown>, dice: [number, number][]): number => { const k = kit([{ op: 'check', who: 'self', ab: 'STR', ...op }]); return glad(['A.......'], { A: hero(['bg.vagabond', k.r]) }).start('A').dice(...dice).act(k.go).left; };
  expect(roll({ adv: '1' }, [[20, 1], [20, 12], [20, 15], [20, 15]])).toBe(2);
  expect(roll({ dis: '1' }, [[20, 1], [20, 12], [20, 15], [20, 15]])).toBeLessThan(2);
});
// RC532 2641: "you may reroll it before resolving Critical Failure".
it('bg.vagabond (2579): the Critical Failure of the 1 never happens, and that of a second 1 does', () => {
  const at = (...d: number[]): number => { const k = kit([{ op: 'check', who: 'self', ab: 'STR', fumble: [{ op: 'lose', to: 'self', roll: '4' }] }]); return 20 - hp(glad(['A.......'], { A: hero(['bg.vagabond', k.r]) }).start('A').dice(...d.map((x) => [20, x] as [number, number])).act(k.go), 'A'); };
  expect([at(1, 9), at(1, 1)]).toEqual([0, 4]);
});

it('bg.sailor (2438, 2443): +1 STR and the printed kit, and rubble on the same rainy ground still costs its additional movement', () => {
  expect(built('bg.sailor').coins).toBe(1);
  expect(kitOf('bg.sailor')).toEqual(expect.arrayContaining(['1 gear.rope', '1 wpn.shortsword', '1 shd.buckler']));
  expect(db.backgrounds.get('bg.sailor').scores).toEqual({ STR: 1 });
  const go = (rules: string[], extra: boolean): number => { const t = put(['A......'], { A: hero(rules, { spd: 12 }) }); paint(t, [[1, 0], [2, 0]], ['difficult'], ['rain']); if (extra) paint(t, [[1, 0], [2, 0]], ['difficult']); return costs(t, 2); };
  expect([go(['bg.sailor'], false), go(['bg.sailor'], true), go([], false)]).toEqual([2, 4, 4]);
});

it('bg.noble (2563): one Noble who has left the battlefield is enough while the other lies Knocked Out, it is paid once, and not to the party that lost', () => {
  const end = (winner: 0 | 1, a: Partial<Who>, at: 'in' | 'escaped' | 'dead'): number[] => {
    const t = put(['A..C...B'], { A: hero(['bg.noble'], a), C: hero(['bg.noble'], { hp: 0 }), B: foe() }, { apl: 3 });
    t.set((s) => { s.units[t.id('A')].at = at; }).run((g) => conclude(g, { winner, grade: 'win', why: 'test', coins: [10, 10], detail: { accounts: [{ coins: 10, items: [], lines: [], cut: 0 }, { coins: 10, items: [], lines: [], cut: 0 }] } }));
    return t.s.over!.coins;
  };
  expect([end(0, {}, 'escaped'), end(0, {}, 'in'), end(0, { hp: 0 }, 'in'), end(0, {}, 'dead'), end(1, {}, 'in')]).toEqual([[16, 10], [16, 10], [10, 10], [10, 10], [10, 10]]);
});
