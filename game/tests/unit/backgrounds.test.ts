// Backgrounds (6.10, lines 2393 to 2580). Expected numbers are worked out by hand from the text of the entries.
import { beforeAll, describe, expect, it } from 'vitest';
import { C, ready, table, type Db, type Table, type Who } from '../kit.ts';
import { attach, hideDistance, speed } from '../../src/engine/unit.ts';
import { primaryOf, priority } from '../../src/monsters/index.ts';
import { conclude } from '../../src/engine/battle.ts';
import { maxHp, maxNrg } from '../../src/engine/query.ts';
import { moverOf } from '../../src/engine/move.ts';
import { verifyPath } from '../../src/engine/path.ts';
import { G2, occ } from '../../src/engine/space.ts';
import { asks, choose, draft, finish, missing, randomHero, sheet, starting, type Draft } from '../../src/setup/create.ts';
import { record, scores } from '../../src/setup/heroes.ts';
import { CAUSE, TAG, type ActSpec, type CauseName, type Op, type TagName } from '../../src/engine/types.ts';

let db: Db;
beforeAll(async () => { db = await ready('backgrounds'); });

const ID = 'fx.test-backgrounds.';
let n = 0;
/** A button that runs these ops. */
const kit = (ops: unknown[], x: Partial<ActSpec> = {}): { r: string; go: string } => { const r = `${ID}k${n++}`; C.addRule(r, r, { name: 'Kit', acts: [{ id: 'go', name: 'Kit', cost: {}, ...x, do: ops as Op[] }] }); return { r, go: `ability:${r}#act.go` }; };
type Ab = [number, number, number, number];
const hero = (rules: string[] = [], x: Partial<Who> = {}, items: string[] = ['wpn.longsword'], ab: Ab = [0, 0, 0, 0]): Who => ({ plain: ab, ap: 9, rules, ...x, rec: { items: items.map((e, i) => ({ e, q: 1, ...(i ? {} : { slot: 'main' as const }) })), ...x.rec } });
const foe = (x: Partial<Who> = {}): Who => ({ plain: [0, 0, 0, 0], side: 1, hp: 60, ap: 0, ...x });
const put = (rows: string[], who: Record<string, Who>, x: object = {}): Table => table({ rows, who, ...x } as never).set((s) => { for (const u of s.units) delete u.x?.martial; });
const hp = (t: Table, who: string): number => t.u(who).hp;
const effect = (t: Table, who: string, ops: unknown[], by = who): Table => { const ent = `${ID}p${n++}`; C.addProg(`${ent}#do`, ent, ops as Op[]); const u = t.id(who), b = t.id(by); return t.run((g) => g.push('prog', { c: { self: b, tgt: u, by: b, own: b, ent, names: {} }, ps: [{ p: `${ent}#do`, i: 0 }] })); };

/* ------------------------------------------------ creation */

const made = (bg: string, cls = 'cls.fighter'): Draft => choose(db, choose(db, choose(db, draft('h', 'T'), 'anc', 'anc.dwarf'), 'bg', bg), 'cls', cls);
const kitOf = (bg: string): string[] => starting(db, made(bg)).map((i) => `${i.q} ${i.e}`);
const AB = ['STR', 'DEX', 'INT', 'SPI'];
/** What the background adds to the four scores, and to maximum Luck. */
const bonus = (bg: string): [number[], number] => {
  const c = { id: 'x', name: 'x', anc: 'anc.dwarf', cls: 'cls.fighter', talents: [], powers: [], items: [] };
  const a = record(db, { ...c, bg } as never), base = scores(db, { anc: 'anc.dwarf', bg: 'bg.merchant', cls: 'cls.fighter' } as never);
  return [scores(db, { anc: 'anc.dwarf', bg, cls: 'cls.fighter' } as never).map((v, i) => v - base[i]), a.luckMax - record(db, { ...c, bg: 'bg.soldier' } as never).luckMax];
};
/** A finished Hero of this background, and the coins that the background brought. */
const built = (bg: string, cls = 'cls.fighter'): { h: ReturnType<typeof randomHero>['hero']; coins: number } => {
  const x = randomHero(db, () => 0, { id: 'h', name: 'T', roll: [], set: { anc: 'anc.dwarf', bg, cls, pkg: `pkg.${cls.slice(4)}.a` } });
  return { h: x.hero, coins: x.coins - db.packages.get(x.draft.a.pkg[0]).coins };
};
/** The same Hero in a battle. */
const battle = (h: ReturnType<typeof built>['h']): Table => table({ rows: ['A.'], who: { A: { plain: [0, 0, 0, 0], rec: { ...h, fixed: undefined, hpMax: h.hpMax } } } });
const fought = (h: ReturnType<typeof built>['h']): { hpMax: number; nrgMax: number; spd: number } => { const t = battle(h), u = t.u('A'); return { hpMax: maxHp(t.s, u), nrgMax: maxNrg(t.s, u), spd: u.spd }; };
const maxSpeed = (h: ReturnType<typeof built>['h']): number => { const t = battle(h); return speed(t.s, t.u('A')) / 2; };
const START: [string, string, string | null, number, string[]][] = [
  // bg, test name, ability, coins, items
  ['farmer', 'bg.farmer (2422):', 'STR', 1, ['1 wpn.sickle', '1 gear.bandages']],
  ['nomad', 'bg.nomad (2430):', 'STR', 1, ['1 wpn.scimitar']],
  ['sailor', 'bg.sailor (2438):', 'STR', 1, ['1 gear.rope', '1 wpn.shortsword', '1 shd.buckler']],
  ['soldier', 'bg.soldier (2446):', 'STR', 1, ['1 wpn.spear']],
  ['smuggler', 'bg.smuggler (2454):', 'DEX', 1, ['1 wpn.dagger', '1 gear.lockpicks']],
  ['courier', 'bg.courier (2462):', 'DEX', 1, ['1 wpn.shortbow']],
  ['scout', 'bg.scout (2470):', 'DEX', 1, ['1 wpn.shortbow']],
  ['performer', 'bg.performer (2478):', 'DEX', 1, ['3 wpn.throwing-knives']],
  ['artisan', 'bg.artisan (2486):', 'INT', 1, ['1 gear.hammer']],
  ['scholar', 'bg.scholar (2494):', 'INT', 1, ['1 wpn.quarterstaff']],
  ['apprentice', 'bg.apprentice (2502):', 'INT', 1, []],
  ['alchemist', 'bg.alchemist (2510):', 'INT', 1, ['2 pot.t1.acid', '2 pot.t1.healing-potion']],
  ['believer', 'bg.believer (2518):', 'SPI', 1, ['3 gear.holy-water', '1 gear.lantern']],
  ['hermit', 'bg.hermit (2526):', 'SPI', 0, ['1 wpn.quarterstaff']],
  ['cultist', 'bg.cultist (2534):', 'SPI', 1, ['1 wpn.dagger', '1 gear.torch']],
  ['shepherd', 'bg.shepherd (2542):', 'SPI', 1, ['1 wpn.sling', '1 wpn.quarterstaff', '1 gear.bandages']],
  ['merchant', 'bg.merchant (2550):', null, 1, ['1 wpn.sickle']],
  ['noble', 'bg.noble (2558):', null, 0, ['1 wpn.rapier']],
  ['pauper', 'bg.pauper (2566):', null, 0, ['1 wpn.club']],
  ['vagabond', 'bg.vagabond (2574):', null, 1, ['1 gear.bandages']],
];
describe('what each background gives at creation', () => {
  for (const [id, title, ab, coins, items] of START) {
    it(`${title} ${ab ? `+1 ${ab}` : '+1 maximum Luck'}, ${coins}c, and its items`, () => {
      expect(bonus(`bg.${id}`)).toEqual([AB.map((a) => (a === ab ? 1 : 0)), ab ? 0 : 1]);
      expect(kitOf(`bg.${id}`).sort()).toEqual([...items].sort());
      expect(built(`bg.${id}`).coins).toBe(coins);
    });
  }
  it('rule.6-10 (2393): one background is chosen, or rolled on 1d20 over all twenty', () => {
    const d = choose(db, choose(db, draft('h', 'T'), 'anc', 'anc.dwarf'), 'cls', 'cls.fighter');
    const q = asks(db, d).find((x) => x.id === 'bg')!;
    expect([q.need, q.dice, q.options.length, q.options.every((o) => !o.no)]).toEqual([1, [20], 20, true]);
    expect(missing(db, d).join(' ')).toMatch(/background/);
  });
  it('bg.farmer (2427): +3 Max HP, on the sheet and in the battle', () => {
    const f = built('bg.farmer').h, s = built('bg.soldier').h;
    expect(sheet(db, f).hp - sheet(db, s).hp).toBe(3);
    expect(fought(f).hpMax - fought(s).hpMax).toBe(3);
  });
  it('bg.courier (2467): +1" SPD, on the sheet and in the battle', () => {
    const c = built('bg.courier').h, s = built('bg.soldier').h;
    expect(sheet(db, c).spd - sheet(db, s).spd).toBe(1);
    expect([fought(c).spd, maxSpeed(c) - maxSpeed(s)]).toEqual([fought(s).spd, 1]);
  });
  it('bg.artisan (2491): one chosen mundane starting weapon, Chest armour, or shield is Masterwork, and nothing else', () => {
    const d = choose(db, made('bg.artisan'), 'pkg', 'pkg.fighter.a'), q = asks(db, d).find((x) => x.id === 'bg.artisan')!, items = starting(db, d);
    expect(q.need).toBe(1);
    for (const o of q.options) { const e = o.id.slice(o.id.indexOf(':') + 1); expect(e).toMatch(/^(wpn|arm|shd)\./); expect(items.find((i) => i.e === e)?.qual ?? []).toEqual([]); }
    const b = finish(db, choose(db, choose(db, choose(db, d, 'bg.artisan', q.options[0].id), 'general', asks(db, d).find((x) => x.id === 'general')!.options.find((o) => !o.no)!.id), 'talent', asks(db, d).find((x) => x.id === 'talent')!.options.find((o) => !o.no)!.id));
    expect([...b.hero.items, ...b.storage].filter((i) => i.qual?.includes('qual.w.masterwork') || i.qual?.some((x) => x.includes('masterwork'))).map((i) => i.q)).toEqual([1]);
  });
  it('bg.apprentice (2507): a non-Martial class has 2 more Max NRG, and a Martial one none but 3 Tier 1 scrolls of one tradition', () => {
    const w = built('bg.apprentice', 'cls.wizard').h, x = built('bg.scholar', 'cls.wizard').h;
    expect([sheet(db, w).nrg - sheet(db, x).nrg, fought(w).nrgMax - fought(x).nrgMax]).toEqual([2, 2]);
    expect(w.items.filter((i) => i.e.startsWith('scr.'))).toEqual([]);
    const f = built('bg.apprentice').h, s = f.items.filter((i) => i.e.startsWith('scr.'));
    expect([sheet(db, f).nrg, fought(f).nrgMax, s.reduce((k, i) => k + i.q, 0)]).toEqual([0, 0, 3]);
    expect(new Set(s.map((i) => /^scr\.(arcane|divine)\.t1\./.exec(i.e)?.[1])).size).toBe(1);
  });
  it('bg.merchant (2554): nothing happens in a battle', () => {
    expect(C.rules.get('bg.merchant')?.on ?? []).toEqual([]);
  });
});

/* ------------------------------------------------ Nomad */

const lose = (t: Table, who: string, k: number, ent: string): number => { const before = hp(t, who); t.run((g) => { g.push('lose', { u: t.id(who), n: k, by: -1, sid: -1, ent, why: ent }); }); return before - hp(t, who); };
it('bg.nomad (2435): 1 less HP loss or damage from weather, once per round, and not from another cause', () => {
  const t = put(['A.......'], { A: hero(['bg.nomad']) }).say('yes', 'yes');
  expect([lose(t, 'A', 3, 'cond.bleeding'), lose(t, 'A', 3, 'wea.x'), lose(t, 'A', 3, 'wea.x')]).toEqual([3, 2, 3]);
  t.round();
  expect([lose(t, 'A', 3, 'wea.x'), lose(t, 'A', 3, 'wea.x')]).toEqual([2, 3]);
});
// RC532 2497: "you may reduce that damage or HP loss by 1".
it('bg.nomad (2435): damage and HP loss of the weather share the one use', () => {
  const t = glad(['A.......'], { A: hero(['bg.nomad']) });
  C.addRule('wea.test-backgrounds.w', 'wea.test-backgrounds.w', { name: 'Wind', on: [{ at: 'actEnd', do: [{ op: 'damage', to: 'it', roll: '3', type: 'ice' }, { op: 'lose', to: 'it', roll: '3' }] }] });
  t.run((g) => { attach(g, g.s.units[0], 'wea.test-backgrounds.w', -1, { t: 'adventure' }); }).start('A').end();
  expect(20 - hp(t, 'A')).toBe(5);
});

/* ------------------------------------------------ Sailor */

const paint = (t: Table, cells: [number, number][], tags: TagName[], cause: CauseName[] = []): Table =>
  t.set((s) => { s.patches.push({ id: 900 + s.patches.length, cells: cells.map(([a, b]) => t.sq(a, b)), addTags: tags.reduce((k, y) => k | TAG[y], 0), ...(cause.length ? { cause: cause.reduce((k, y) => k | CAUSE[y], 0) } : {}) }); s.terrKey = `tb${n++}`; });
/** Inches that the Move action along row 0 to column `to` costs. */
const costs = (t: Table, to: number): number => { const u = t.u('A'), v = verifyPath(G2(t.s), occ(t.s), moverOf(t.s, u, 'walk', { act: 1 }), Array.from({ length: to }, (_, i) => [t.sq(i + 1, 0), 'w']), 40); return v.ok ? v.cost / 2 : -1; };
const ROW: [number, number][] = [[1, 0], [2, 0], [3, 0]];
it('bg.sailor (2443): no additional cost from wind, rain, or Shallow Water, but from mud and Deep Water', () => {
  const walk = (rules: string[], ch: string, cause: CauseName[] = []): number => { const t = put([`A${ch}${ch}....`], { A: hero(rules) }); if (cause.length) paint(t, ROW, ['difficult'], cause); return costs(t, 2); };
  expect([walk(['bg.sailor'], '~'), walk([], '~'), walk(['bg.sailor'], '.', ['wind']), walk(['bg.sailor'], '.', ['rain']), walk(['bg.sailor'], '.', ['ice'])]).toEqual([2, 4, 2, 2, 2]);
  expect([walk(['bg.sailor'], 'd'), walk(['bg.sailor'], '=')]).toEqual([4, 4]);
});
it('bg.sailor (2443): no Check on Slippery Terrain caused by water, ice, rain, or weather, and one on any other', () => {
  const checks = (rules: string[], cause: CauseName[], ch = '.'): number => { const t = put([`A${ch}${ch}${ch}...`], { A: hero(rules, { spd: 12 }) }); if (ch === '.') paint(t, ROW, ['slippery'], cause); t.start('A').dice([20, 19], [20, 19], [20, 19]).move(4, 0); return t.evs('check').length; };
  expect([checks(['bg.sailor'], ['water']), checks(['bg.sailor'], ['ice']), checks(['bg.sailor'], ['rain']), checks(['bg.sailor'], ['wind'])]).toEqual([0, 0, 0, 0]);
  expect(checks([], ['water'])).toBeGreaterThan(0);
  expect(checks(['bg.sailor'], ['stone' as CauseName])).toBeGreaterThan(0);
});
it('bg.sailor (2443): Slippery Terrain made by the weather asks for no Check', () => {
  const t = put(['A......'], { A: hero(['bg.sailor'], { spd: 12 }) });
  paint(t, ROW, ['slippery'], ['weather']).start('A').dice([20, 19], [20, 19], [20, 19]).move(4, 0);
  expect(t.evs('check')).toHaveLength(0);
});
it('bg.sailor (2444): Advantage against forced movement by wind or water, and against no other', () => {
  const roll = (against: string, fail: unknown[]): number => {
    const k = kit([{ op: 'check', who: 'self', ab: 'STR', against, fail }]);
    const t = put(['.A.....'], { A: hero(['bg.sailor', k.r]) }).start('A').dice([20, 3], [20, 15]).act(k.go);
    return 2 - t.left;
  };
  const push = [{ op: 'slide', to: 'self', d: 1, dir: 3 }];
  expect([roll('wind', push), roll('water', push)]).toEqual([2, 2]);
  expect([roll('gas', push), roll('wind', [{ op: 'lose', to: 'self', roll: '1' }])]).toEqual([1, 1]);
});

/* ------------------------------------------------ Soldier */

const soldier = (items = ['wpn.longsword'], x: Partial<Who> = {}): Table => put(['AB......'], { A: hero(['bg.soldier'], x, items), B: foe() }).start('A');
it('bg.soldier (2451): the first melee attack of a round deals 1 more damage of the weapon type, and the next one does not', () => {
  const t = soldier().dice([8, 4], [8, 4], [8, 4]).act('attack:0', 'B');
  expect(hp(t, 'B')).toBe(55);
  expect(t.evs('damage')[0]).toMatchObject({ type: 'slashing' });
  t.act('attack:0', 'B');
  expect(hp(t, 'B')).toBe(51);
});
it('bg.soldier (2451): an attack that AV stops is still the first one', () => {
  const t = put(['AB......'], { A: hero(['bg.soldier']), B: foe({ av: 20 }) }).start('A').dice([8, 4]).act('attack:0', 'B');
  t.set((s) => { s.units[1].av = 0; }).dice([8, 4], [8, 4]).act('attack:0', 'B');
  expect(hp(t, 'B')).toBe(56);
});
it('bg.soldier (2451): a ranged attack gets nothing and spends nothing, and the next round has it again', () => {
  const t = put(['AB......'], { A: { plain: [0, 0, 0, 0], ap: 9, rules: ['bg.soldier'], rec: { items: [{ e: 'wpn.sling', q: 1, slot: 'main' }, { e: 'wpn.longsword', q: 1, slot: 'off' }] } }, B: foe() }).start('A').dice([4, 3]).act('attack:0', 'B');
  expect(hp(t, 'B')).toBe(57);
  t.dice([8, 4], [8, 4]).act('attack:1', 'B');
  expect(hp(t, 'B')).toBe(52);
  t.end().round().start('A').dice([8, 4]).act('attack:1', 'B');
  expect(hp(t, 'B')).toBe(47);
});

/* ------------------------------------------------ Smuggler and Scout */

it('bg.smuggler (2459): a Hide distance of 0" while in Cover from that enemy, the usual one else, and a body between is no Cover', () => {
  const of = (rows: string[], rules: string[] = ['bg.smuggler'], who: Record<string, Who> = {}): number => { const t = put(rows, { A: hero(rules), B: foe(), ...who }); return hideDistance(t.s, t.u('A'), t.u('B')); };
  const usual = of(['A....B'], []);
  expect(usual).toBeGreaterThan(0);
  // A stands in Cover Terrain (2.8.4), not adjacent to B.
  const covered = (rules: string[]): number => { const t = put(['A....B'], { A: hero(rules), B: foe() }); t.set((st) => { st.patches.push({ id: 950, cells: [t.sq(0, 0)], type: 1 }); st.terrKey = `tb${n++}`; }); return hideDistance(t.s, t.u('A'), t.u('B')); };
  expect([of(['A....B']), covered(['bg.smuggler']), covered([])]).toEqual([usual, 0, usual]);
  expect(of(['AC...B'], ['bg.smuggler'], { C: hero() })).toBe(usual);
});
it('bg.scout (2475): the first 1" of additional cost of each Move costs nothing, in a Shift or a granted movement nothing changes', () => {
  const walk = (rules: string[], o: object): number => { const t = put(['Add....'], { A: hero(rules) }); const v = verifyPath(G2(t.s), occ(t.s), moverOf(t.s, t.u('A'), 'walk', o), [[t.sq(1, 0), 'w'], [t.sq(2, 0), 'w']], 40); return v.ok ? v.cost / 2 : -1; };
  expect([walk(['bg.scout'], { act: 1 }), walk([], { act: 1 }), walk(['bg.scout'], { granted: 1 })]).toEqual([3, 4, 4]);
  const t = put(['Add....'], { A: hero(['bg.scout'], { spd: 3 }) }).start('A').move(2, 0);
  expect(t.u('A').sq).toBe(t.sq(2, 0));
});

/* ------------------------------------------------ Performer */

// RC532 2545: "you may reduce the final damage dealt to each target by that enemy's next attack this round by 1".
/** The same board, with a "yes" ready for every question that says "may". */
const glad: typeof put = (...x) => put(...x).say(...Array<string>(9).fill('yes'));
const show = (rows = ['AB......', 'CD......']): Table => glad(rows, { A: hero(['bg.performer']), B: foe({ ap: 9, rec: { items: [{ e: 'wpn.longsword', q: 1, slot: 'main' }] } }), C: hero([], { hp: 40 }), D: foe() });
it('bg.performer (2483): the next attack of an enemy that was damaged deals 1 less, and only that one', () => {
  const t = show().start('A').dice([8, 5]).act('attack:0', 'B');
  t.end().start('B').dice([8, 5], [8, 5], [8, 5]).act('attack:0', 'C').act('attack:0', 'C');
  expect(40 - hp(t, 'C')).toBe(4 + 5);
});
it('bg.performer (2483): once per round, so the second enemy is not weakened, and it ends with the round', () => {
  const t = show(['AB......', 'DC......']).start('A').dice([8, 5], [8, 5], [8, 5]).act('attack:0', 'B').act('attack:0', 'D');
  expect(t.u('D').rules.some((r) => r.r.startsWith('bg.performer'))).toBe(false);
  t.end().round().start('B').dice([8, 5]).act('attack:0', 'C');
  expect(40 - hp(t, 'C')).toBe(5);
});
// RC532 2545: "you may reduce the final damage dealt to each target by that enemy's next attack this round by 1".
it('bg.performer (2483): within 6" and not beyond, never below 0, and not for an ally', () => {
  for (const [col, less] of [[6, 1], [7, 0]]) {
    const row = 'A' + '.'.repeat(col - 1) + 'B';
    const t = glad([row, '.'.repeat(col) + 'C'], { A: hero(['bg.performer'], {}, ['wpn.shortbow']), B: foe({ ap: 9, rec: { items: [{ e: 'wpn.longsword', q: 1, slot: 'main' }] } }), C: hero([], { hp: 40 }) }).start('A').dice([6, 3]).act('attack:0', 'B');
    t.end().start('B').dice([8, 3]).act('attack:0', 'C');
    expect(40 - hp(t, 'C')).toBe(3 - less);
  }
  const t = glad(['AC......'], { A: hero(['bg.performer']), C: hero() }).start('A');
  effect(t, 'C', [{ op: 'damage', to: 'tgt', roll: '2', type: 'fire' }], 'A');
  expect(t.u('C').rules).toEqual(glad(['AC'], { A: hero(), C: hero() }).u('C').rules);
});

/* ------------------------------------------------ Scholar, Hermit, Believer */

const checkDice = (rules: string[], op: Record<string, unknown>, x: Partial<ActSpec> = {}, rows = ['A.......'], who: Record<string, Who> = {}): number => {
  const k = kit([{ op: 'check', who: 'self', ...op }], x);
  const t = put(rows, { A: hero([...rules, k.r]), ...who }).start('A').dice([20, 9], [20, 9]).act(k.go);
  return 2 - t.left;
};
it('bg.scholar (2499): Advantage on INT Checks to Interact with, decipher, or investigate', () => {
  const s = ['bg.scholar'];
  expect(checkDice(s, { ab: 'INT' }, { interact: true })).toBe(2);
  expect([checkDice(s, { ab: 'INT', about: 'inscription' }), checkDice(s, { ab: 'INT', about: 'clue' }), checkDice(s, { ab: 'INT', about: 'hazard' })]).toEqual([2, 2, 2]);
});
it('bg.scholar (2499): not for magic, another ability, or a Check that does none of these', () => {
  const s = ['bg.scholar'];
  expect([checkDice(s, { ab: 'INT', about: 'inscription magical' }), checkDice(s, { ab: 'DEX' }, { interact: true }), checkDice(s, { ab: 'INT' })]).toEqual([1, 1, 1]);
});
it('bg.hermit (2531): Advantage on SPI Checks while no ally is within 4", and on no other ability', () => {
  const h = ['bg.hermit'], ally = (col: number, x: Partial<Who> = {}): number => checkDice(h, { ab: 'SPI' }, {}, ['A' + '.'.repeat(col - 1) + 'C...'], { C: hero([], x) });
  expect([checkDice(h, { ab: 'SPI' }), ally(5), ally(4), ally(1)]).toEqual([2, 2, 1, 1]);
  expect(checkDice(h, { ab: 'INT' })).toBe(1);
  expect(checkDice(h, { ab: 'SPI' }, {}, ['AB......'], { B: foe() })).toBe(2);
});
it('bg.hermit (2531): a Knocked Out ally within 4" counts (R-149), and a Casting Check has no Advantage', () => {
  expect(checkDice(['bg.hermit'], { ab: 'SPI' }, {}, ['AC......'], { C: hero([], { hp: 0 }) })).toBe(1);
  expect(checkDice(['bg.hermit'], { ab: 'cast' })).toBe(1);
});
it('bg.believer (2523): Immune to Frightened', () => {
  const t = put(['A.......'], { A: hero(['bg.believer']) });
  effect(t, 'A', [{ op: 'cond', to: 'tgt', c: 'frightened' }]);
  expect(t.u('A').cond).toEqual([]);
});
it('bg.believer (2523): allies within 6" resist or remove Frightened with Advantage, not farther, not other conditions, not enemies', () => {
  const near = (col: number, op: Record<string, unknown>, x: Partial<Who> = {}): number => {
    const k = kit([{ op: 'check', who: 'self', ab: 'SPI', ...op }]);
    const t = put(['A' + '.'.repeat(col - 1) + 'C...'], { A: hero([k.r], x), C: hero(['bg.believer']) }).start('A').dice([20, 9], [20, 9]).act(k.go);
    return 2 - t.left;
  };
  const resist = { fail: [{ op: 'cond', to: 'self', c: 'frightened' }] }, remove = { pass: [{ op: 'uncond', to: 'self', c: 'frightened' }] };
  expect([near(6, resist), near(3, remove), near(7, resist), near(3, { fail: [{ op: 'cond', to: 'self', c: 'prone' }] })]).toEqual([2, 2, 1, 1]);
  expect(near(3, resist, { side: 1 })).toBe(1);
});

/* ------------------------------------------------ Cultist */

const kill = (col: number, byWho: 'A' | 'C' = 'C', own = 10): Table => {
  const row = 'A' + '.'.repeat(col - 1) + 'CB';
  // RC532 2601: "you may restore up to 2 HP to yourself".
  const t = glad([row], { A: hero(['bg.cultist'], { hp: own }), C: hero([], {}), B: foe({ hp: 1 }) });
  return effect(t, 'B', [{ op: 'damage', to: 'tgt', roll: '5', type: 'fire' }], byWho);
};
it('bg.cultist (2539): an ally within 6" who reduces an enemy to 0 HP restores 2 HP to you, and 7" is too far', () => {
  expect([hp(kill(6), 'A'), hp(kill(7), 'A'), hp(kill(3), 'A'), hp(kill(3, 'A'), 'A')]).toEqual([12, 10, 12, 12]);
});
// RC532 2601: "you may restore up to 2 HP to yourself".
it('bg.cultist (2539): once per round, up to the maximum, and not for an ally who falls', () => {
  const t = glad(['ACBD.E..'], { A: hero(['bg.cultist'], { hp: 10 }), C: hero([], { hp: 1 }), B: foe({ hp: 1 }), D: foe({ hp: 1 }), E: foe({ hp: 1 }) });
  const hit = (who: string, by: string): number => { effect(t, who, [{ op: 'damage', to: 'tgt', roll: '5', type: 'fire' }], by); return hp(t, 'A'); };
  expect([hit('C', 'B'), hit('B', 'A'), hit('D', 'A')]).toEqual([10, 12, 12]);
  t.round();
  expect(hit('E', 'A')).toBe(14);
  expect(hp(kill(3, 'C', 19), 'A')).toBe(20);
});

/* ------------------------------------------------ Shepherd */

/** Whom a wolf may choose among, by name. */
const flock = (rows: string[], who: Record<string, Who> = {}, f?: (t: Table) => void): string[] => {
  const all: Record<string, Who> = { A: hero(['bg.shepherd']), W: { m: 'mon.dire-wolf' }, C: hero(), D: hero(), ...who };
  const t = put(rows, Object.fromEntries(Object.entries(all).filter(([k]) => rows.join('').includes(k))));
  f?.(t);
  return ['A', 'C', 'D'].filter((k) => rows.join('').includes(k) && priority(t.s, t.u('W'), t.u(k)) !== null);
};
it('bg.shepherd (2547): a Monster ignores you for another within 8" of you who is no farther from it', () => {
  expect(flock(['W....CA'])).toEqual(['C']);
  expect(flock(['W.....A', '.....C.'])).toEqual(['C']);
  expect(flock(['W....AC'])).toEqual(['A', 'C']);
  const t = put(['W....CA'], { W: { m: 'mon.dire-wolf' }, A: hero(['bg.shepherd']), C: hero() });
  expect(primaryOf(t.s, t.u('W')).tied).toEqual([t.id('C')]);
});
it('bg.shepherd (2547): 8" of you, not 9"', () => {
  expect([flock(['W...C.......A']), flock(['W..C........A'])]).toEqual([['C'], ['A', 'C']]);
});
it('bg.shepherd (2547): not for a Monster that you damaged this round or that is Engaged with you', () => {
  expect(flock(['WA.....', 'C......'])).toContain('A');
  const hurt = (t: Table): void => { effect(t, 'W', [{ op: 'damage', to: 'tgt', roll: '1', type: 'fire' }], 'A'); };
  expect(flock(['W....CA'], {}, hurt)).toContain('A');
  expect(flock(['W....CA'], {}, (t) => { hurt(t); t.round(); })).toEqual(['C']);
});
it('bg.shepherd (2547, R-150): the other may not be Hidden, Invisible, out of sight, or a Monster, but may be Knocked Out', () => {
  // Put straight into the state: the choice of target is what is asked here, not whether C could have hidden there.
  const hide = (t: Table): void => { t.u('C').cond.push({ c: 'hidden', by: -1 }); };
  expect(flock(['W....CA'], {}, hide)).toContain('A');
  expect(flock(['W....CA'], {}, (t) => { t.u('C').cond.push({ c: 'invisible', by: -1 }); })).toContain('A');
  expect(flock(['W....CA'], { C: hero([], { hp: 0 }) })).not.toContain('A');
  expect(flock(['W..#..A', '...C...'])).not.toEqual([]);
  expect(flock(['W..A...', '.###...', '.C.....'])).toContain('A');
});
it('bg.shepherd (2547): of two Shepherds as far from the Monster, both can still be chosen', () => {
  expect(flock(['.....A', 'W.....', '.....C'], { C: hero(['bg.shepherd']) })).toEqual(['A', 'C']);
  // Owner, D-235: another combatant with this rule does not count, so that the farther one can be chosen as well.
  expect(flock(['W...CA'], { C: hero(['bg.shepherd']) })).toEqual(['A', 'C']);
});

/* ------------------------------------------------ Noble, Pauper, Vagabond, Alchemist */

const over = (t: Table, winner: 0 | 1 | -1, grade: string): Table => t.run((g) => conclude(g, { winner, grade, why: 'test', coins: [10, 0], detail: { accounts: [{ coins: 10, items: [], lines: [], cut: 0 }, null] } }));
const noble = (x: { ko?: string; gone?: boolean; winner?: 0 | 1 | -1; grade?: string } = {}): number => {
  const t = put(['AC..B'], { A: hero(['bg.noble']), C: hero(['bg.noble']), B: foe() }, { apl: 3 });
  t.set((s) => { if (x.gone) for (const i of [0, 1]) s.units[i].at = 'escaped'; for (const w of x.ko ?? '') s.units[t.id(w)].hp = 0; });
  return over(t, x.winner ?? 0, x.grade ?? 'major').s.over!.coins[0];
};
it('bg.noble (2563): 2c x APL once for the party, with two Nobles, one Knocked Out, or both extracted', () => {
  expect([noble(), noble({ ko: 'A' }), noble({ gone: true })]).toEqual([16, 16, 16]);
});
it('bg.noble (2563): nothing when every Noble was Knocked Out or the party did not win', () => {
  expect([noble({ ko: 'AC' }), noble({ winner: 1, grade: 'win' }), noble({ winner: -1, grade: 'withdrawal' })]).toEqual([10, 10, 10]);
});

const fall = (die: number, how: 'damage' | 'loss'): { t: Table; hp: () => number; again: () => number } => {
  // RC532 2633: "you may roll 1d6. On 4-6, remain at 1 HP instead."
  const t = glad(['A.....'], { A: hero(['bg.pauper'], { hp: 3 }) }).dice([6, die], ...(die < 4 ? [[20, 10] as [number, number]] : []));
  const hit = (): number => { if (how === 'loss') lose(t, 'A', 9, 'cond.bleeding'); else effect(t, 'A', [{ op: 'damage', to: 'tgt', roll: '9', type: 'fire' }]); return hp(t, 'A'); };
  return { t, hp: hit, again: () => { t.set((s) => { s.units[0].hp = 3; }); return hit(); } };
};
it('bg.pauper (2571): on 4 to 6 remain at 1 HP, on 1 to 3 fall, for damage and for HP loss', () => {
  const down = (die: number, how: 'damage' | 'loss'): [number, boolean] => { const x = fall(die, how), left = x.hp(); return [left, x.t.evs('ko').length > 0]; };
  expect([down(4, 'damage'), down(6, 'loss')]).toEqual([[1, false], [1, false]]);
  expect([down(3, 'damage')[1], down(1, 'loss')[1]]).toEqual([true, true]);
});
it('bg.pauper (2571): once per adventure, and a roll of 3 spends it', () => {
  const x = fall(5, 'damage');
  x.hp(); x.t.round(); x.t.dice([20, 12]); x.again();
  expect([x.t.evs('ko').length, x.t.left, x.t.evs('roll').filter((e) => (e as { why?: string }).why === 'Pauper').length]).toEqual([1, 0, 1]);
  const y = fall(3, 'damage');
  y.hp();
  y.t.set((s) => { s.units[0].cond = []; s.units[0].wounds = 0; }).dice([20, 12]); y.again();
  expect([y.t.evs('ko').length, y.t.evs('roll').filter((e) => (e as { why?: string }).why === 'Pauper').length]).toEqual([2, 1]);
});

const test = (dice: [number, number][], op: Record<string, unknown> = {}): { left: number; t: Table; go: string } => {
  const k = kit([{ op: 'check', who: 'self', ab: 'STR', fail: [{ op: 'lose', to: 'self', roll: '1' }], ...op }]);
  // RC532 2641: "you may reroll it before resolving Critical Failure".
  const t = glad(['A.......'], { A: hero(['bg.vagabond', k.r]) }).start('A').dice(...dice).act(k.go);
  return { left: t.left, t, go: k.go };
};
it('bg.vagabond (2579): a natural 1 is rolled again, and the new result counts', () => {
  const x = test([[20, 1], [20, 15]]);
  expect([x.left, hp(x.t, 'A')]).toEqual([0, 20]);
  const y = test([[20, 1], [20, 2]]);
  expect([y.left, hp(y.t, 'A')]).toEqual([0, 19]);
});
it('bg.vagabond (2579): once per round, and only a 1', () => {
  const x = test([[20, 1], [20, 1]]);
  expect([x.left, hp(x.t, 'A')]).toEqual([0, 19]);
  x.t.dice([20, 1], [20, 15]).act(x.go);
  expect([x.t.left, hp(x.t, 'A')]).toEqual([1, 18]);
  x.t.free().end().round().start('A').dice([20, 1], [20, 15]).act(x.go);
  expect(x.t.left).toBe(0);
  expect(test([[20, 2], [20, 15]]).left).toBe(1);
});
it('bg.vagabond (2579): not on a Casting Check', () => {
  expect(test([[20, 1], [20, 15]], { ab: 'cast' }).left).toBe(1);
});
it('bg.vagabond (2579): not on a Check that is part of a Reaction', () => {
  const r = `${ID}rx`; C.addRule(r, r, { name: 'Duck', reacts: [{ id: 'duck', on: 'declare', cost: {}, effect: { k: 'dodge' } }] });
  const t = put(['AB......'], { A: hero(['bg.vagabond', r]), B: foe({ ap: 9, rec: { items: [{ e: 'wpn.longsword', q: 1, slot: 'main' }] } }) }).start('B').say('react').dice([8, 4], [20, 1]).act('attack:0', 'A');
  expect(t.evs('check')).toMatchObject([{ nat: 1 }]);
  expect(t.evs('roll').filter((e) => (e as { why?: string }).why === 'Vagabond')).toEqual([]);
});

const HEAL = 'pot.t1.healing-potion', ACID = 'pot.t1.acid';
const find = (t: Table, who: string, ...items: string[]): Table => t.run((g) => { g.push('treasure', { u: t.id(who), n: 0, mode: 'normal', items: items.map((e) => ({ e, q: 1 })), why: 'Chest' }); });
const pack = (t: Table): string[] => t.u('A').items.filter((i) => i.e.startsWith('pot.')).map((i) => `${i.e} ${i.q}`);
it('bg.alchemist (2515): the first potions that the party finds, one more of one of those types, once an adventure', () => {
  const t = put(['AC..B'], { A: hero(['bg.alchemist'], {}, []), C: hero([], {}, []), B: foe() }).start('A');
  find(t, 'C', 'gear.rope');
  expect(pack(t)).toEqual([]);
  t.say(ACID);
  find(t, 'C', HEAL, 'gear.rope', ACID);
  expect(pack(t)).toEqual([`${ACID} 1`]);
  find(t, 'A', HEAL);
  // The finder has the find itself in hand (R-54), and nothing more.
  expect(pack(t)).toEqual([`${ACID} 1`, `${HEAL} 1`]);
});
it('bg.alchemist (2515): not for the finds of the rivals, and also while Knocked Out in the Active Party', () => {
  const t = put(['AC..B'], { A: hero(['bg.alchemist'], {}, []), C: hero([], {}, []), B: foe() }).set((s) => { s.units[0].hp = 0; });
  find(t, 'B', HEAL);
  expect(pack(t)).toEqual([]);
  find(t, 'C', HEAL);
  expect(pack(t)).toEqual([`${HEAL} 1`]);
});
