// The Wizard (3008 to 3042). Expected numbers are worked out by hand from the text.
import { beforeAll, describe, expect, it } from 'vitest';
import { C, ready, table, type Db, type Table, type TableOpts, type Who } from '../kit.ts';
import { addCond } from '../../src/engine/unit.ts';
import { maxHp, maxNrg } from '../../src/engine/query.ts';
import { answered, asks, choose, draft, dueRolls, finish, roll, sheet, tierAt, type Draft } from '../../src/setup/create.ts';
import { tier0 } from '../../src/setup/heroes.ts';
import { gainAsks, gainLevel, type Answers } from '../../src/setup/advance.ts';
import { actions } from '../../src/engine/legal.ts';
import { look } from '../../src/rival/look.ts';
import { aim } from '../../src/rival/plan.ts';
import type { HeroRecord } from '../../src/engine/api.ts';
import type { PowerSpec } from '../../src/engine/types.ts';

let db: Db;
beforeAll(async () => { db = await ready('class-5'); });

/* ------------------------------------------------------------ making one */

const first = (n: number): number => Math.floor(n / 2);
function fill(d: Draft, set: Record<string, string | string[]>): Draft {
  for (let n = 0; n < 40; n++) {
    for (const x of dueRolls(d)) d = roll(db, d, x, first);
    const q = asks(db, d).find((x) => !answered(x) && !x.wait);
    if (!q) break;
    d = choose(db, d, q.id, set[q.id] ?? q.options.filter((o) => !o.no).slice(0, q.need).map((o) => o.id));
  }
  return d;
}
const build = (pkg: string, talent = 'tal.wizard.dimensional-step') => finish(db, fill(draft('h1', 'Testwick'), { anc: 'anc.human', bg: 'bg.scholar', cls: 'cls.wizard', 'anc.human.versatile': 'INT', pkg, talent }));
function gain(h: HeroRecord): HeroRecord {
  const a: Answers = {};
  for (let n = 0; n < 20; n++) {
    const q = gainAsks(db, h, a).find((x) => !answered(x));
    if (!q) break;
    a[q.id] = q.options.filter((o) => !o.no).slice(0, q.need).map((o) => o.id);
  }
  return gainLevel(db, h, a);
}
const tiers = (h: HeroRecord): number[] => h.powers.map((p) => db.powers.get(p).tier).filter((x) => x > 0);

describe('the class', () => {
  it('cls.wizard (3008): Caster, the class modifiers, +2 HP, +2 a Level, and INT casts', () => {
    const k = db.classes.get('cls.wizard');
    expect([k.archetype, k.mods, k.hp, k.hpLevel, k.cast]).toEqual(['Caster', [-1, -1, 3, 0], 2, 2, 'INT']);
    const h = build('pkg.wizard.a').hero;
    expect(h.hpMax).toBe(db.ancestries.get('anc.human').hp + 2);
    const up = gain(h);
    expect([up.lvl, up.hpMax - h.hpMax]).toEqual([2, 2]);
    expect(sheet(db, h).cast).toBe('INT');
    expect(k.packages).toEqual(['pkg.wizard.a', 'pkg.wizard.b', 'pkg.wizard.c']);
    expect(k.talents).toHaveLength(11);
  });
  it('cls.wizard.tier-0-cantrips (3015): three Tier 0 Cantrips, beside the four chosen spells', () => {
    const own = tier0(db, 'cls.wizard'), h = build('pkg.wizard.a').hero;
    expect(own).toHaveLength(3);
    expect(own.map((p) => [db.powers.get(p).trad, db.powers.get(p).tier])).toEqual([['arcane', 0], ['arcane', 0], ['arcane', 0]]);
    expect(own.every((p) => h.powers.includes(p))).toBe(true);
    expect([h.powers.length, tiers(h).length]).toEqual([7, 4]);
  });
  it('cls.wizard.starting-arcane-spells (3016): four of Tier 1, one more at Levels 3, 5, 7, and 9, Tier 2 at 5, and Tier 3 at 9', () => {
    let h = build('pkg.wizard.a').hero;
    expect(tiers(h)).toEqual([1, 1, 1, 1]);
    const count = [4];
    while (h.lvl < 9) { h = gain(h); count.push(tiers(h).length); }
    expect(count).toEqual([4, 4, 5, 5, 6, 6, 7, 7, 8]);
    const k = db.classes.get('cls.wizard');
    expect([1, 4, 5, 8, 9].map((l) => tierAt(k, l))).toEqual([1, 1, 2, 2, 3]);
  });
  const pack = (letter: string): [string[], number] => {
    const k = db.packages.get(`pkg.wizard.${letter}`);
    return [k.items.map((i) => `${i.q} ${i.e}`), k.coins];
  };
  const held = (letter: string): string[] => { const b = build(`pkg.wizard.${letter}`); return [...b.hero.items, ...b.storage].map((i) => i.e); };
  it('pkg.wizard.a (3020): Quarterstaff, Bandages, and Magnifying Glass', () => {
    expect(pack('a')).toEqual([['1 wpn.quarterstaff', '1 gear.bandages', '1 gear.magnifying-glass'], 0]);
    expect(held('a')).toEqual(expect.arrayContaining(['wpn.quarterstaff', 'gear.bandages', 'gear.magnifying-glass']));
  });
  it('pkg.wizard.b (3021): Quarterstaff, 2 Torches, and 1c', () => {
    expect(pack('b')).toEqual([['1 wpn.quarterstaff', '2 gear.torch'], 1]);
    expect(build('pkg.wizard.b').hero.items.find((i) => i.e === 'gear.torch')!.q).toBe(2);
  });
  it('pkg.wizard.c (3022): Elven Dagger, Sling, and Scroll of Arcane Bolt', () => {
    expect(pack('c')).toEqual([['1 wpn.dagger', '1 wpn.sling', '1 scr.arcane.t1.scroll-of-arcane-bolt'], 0]);
    expect(db.packages.get('pkg.wizard.c').items[0].qual).toBe('qual.w.elven');
    expect(held('c')).toEqual(expect.arrayContaining(['wpn.dagger', 'wpn.sling', 'scr.arcane.t1.scroll-of-arcane-bolt']));
  });
});

/* ------------------------------------------------------------ the talents */

const T = (name: string): string => `tal.wizard.${name}`;
const DART = 'pow.arcane.arcane-dart', HAND = 'pow.arcane.mage-hand', BOLT = 'pow.arcane.arcane-bolt', SALVO = 'pow.arcane.arcane-salvo', FIRE = 'pow.arcane.fireball', TIME = 'pow.arcane.meteor-impact', SMITE = 'pow.divine.guiding-bolt';
const hurts = (roll: string, type = 'arcane'): PowerSpec => ({ target: [{ t: 'unit', who: 'enemy', range: 24 }], do: [{ op: 'damage', to: 't0', roll, type }] }) as PowerSpec;
/** Plain Powers under printed ids, so that Tier, Tradition, and cost come from the book, and nothing else is needed. */
function powers(): void {
  const set: Record<string, PowerSpec> = {
    [DART]: hurts('1d4'), [BOLT]: hurts('1d6'), [SALVO]: hurts('1d6'), [FIRE]: hurts('2d6', 'fire'), [TIME]: hurts('2d6', 'fire'),
    [HAND]: { target: [], do: [] } as unknown as PowerSpec,
  };
  for (const [id, p] of Object.entries(set)) { C.powers.delete(id); C.addPower(id, { ...p, id } as never); }
}
beforeAll(() => powers());
const items = (...l: string[]) => l.map((e) => ({ e, q: 1 }));
/** A Wizard with INT 3 who knows the Powers above. */
const wiz = (talent: string | string[], x: Partial<Who> = {}): Who => ({ plain: [0, 0, 3, 0], ap: 9, nrg: 9, ...x, rec: { cls: 'cls.wizard', nrgMax: 9, talents: [talent].flat().filter(Boolean).map(T), powers: [DART, HAND, BOLT, SALVO, FIRE, TIME], ...x.rec } });
const foe = (x: Partial<Who> = {}): Who => ({ plain: [0, 0, 0, 0], side: 1, hp: 60, ap: 9, ...x });
const mage = (x: Partial<Who> = {}): Who => ({ ...wiz([]), side: 1, hp: 60, ...x });
const put = (rows: string[], who: Record<string, Who>, x: Partial<TableOpts> = {}): Table => table({ rows, who, ...x }).set((s) => { for (const u of s.units) delete u.x?.martial; });
const lost = (t: Table, who: string): number => maxHp(t.s, t.u(who)) - t.u(who).hp;
const offered = (t: Table, name: string): number => t.asked.filter((a) => JSON.stringify(a.options).includes(name)).length;
const P = (id: string): string => `power:${id}`;
/** The printed Scroll of Arcane Bolt, with the plain effect of the Power. */
function scroll(): string {
  const id = 'scr.arcane.t1.scroll-of-arcane-bolt';
  C.powers.delete(id);
  C.addPower(id, { ...hurts('1d6'), id } as never);
  return id;
}
/** A d20 for a Casting Check. */
const d20 = (n: number): [number, number] => [20, n];
const last = (t: Table) => t.evs('check').at(-1) as unknown as { ok: boolean; total: number };

describe('tal.wizard.arcane-reserve', () => {
  it('tal.wizard.arcane-reserve (3026): Max NRG rises by 1 + Level', () => {
    const nrg = (t: string | string[], lvl: number): number => { const x = put(['A.'], { A: wiz(t, { lvl, rec: { nrgMax: 0, cls: 'cls.wizard', talents: [t].flat().filter(Boolean).map(T) } }) }); return maxNrg(x.s, x.u('A')); };
    expect([nrg('arcane-reserve', 1) - nrg([], 1), nrg('arcane-reserve', 5) - nrg([], 5)]).toEqual([2, 6]);
  });
});

describe('tal.wizard.spell-savant', () => {
  it('tal.wizard.spell-savant (3027): +1 to the Casting Check of an Arcane Spell', () => {
    // 8 + 3 INT = 11 fails against 12, and with the talent it is 12.
    const without = put(['A...B'], { A: wiz([]), B: foe() }).start('A').dice(d20(8)).act(P(BOLT), 'B');
    expect([last(without).total, last(without).ok]).toEqual([11, false]);
    const t = put(['A...B'], { A: wiz('spell-savant'), B: foe() }).start('A').dice(d20(8), [6, 2]).act(P(BOLT), 'B');
    expect([last(t).total, last(t).ok, lost(t, 'B')]).toEqual([12, true, 2]);
  });
  it('tal.wizard.spell-savant (3027, R-343): no +1 for a scroll', () => {
    const id = scroll(), t = put(['A...B'], { A: { ...wiz('spell-savant'), rec: { ...wiz('spell-savant').rec, items: items(id) } }, B: foe() }).start('A').dice(d20(8), [6, 2]).act('item:0', 'B');
    expect(last(t).total).toBe(11);
  });
  it('tal.wizard.spell-savant (3027): 2 more Arcane Spells when it is taken', () => {
    const h = build('pkg.wizard.a', 'tal.wizard.spell-savant').hero;
    expect(tiers(h)).toHaveLength(6);
  });
});

describe('tal.wizard.counterspell', () => {
  const go = (a: Partial<Who> = {}, c: Partial<Who> = {}, rows = ['A...B', '...C.']) => put(rows, { A: mage(a), B: foe({ side: 0 }), C: { ...wiz('counterspell'), side: 0, ...c } }).start('A').say('Counterspell');
  it('tal.wizard.counterspell (3028): an INT Check against 12 cancels the Power before its Casting Check, and the caster keeps nothing', () => {
    // 9 + 3 INT = 12: the Check passes.
    const t = go().dice(d20(9)).act(P(BOLT), 'B');
    expect([t.left, lost(t, 'B'), t.u('C').ap, t.u('C').nrg, t.u('A').ap, t.u('A').nrg]).toEqual([0, 0, 8, 8, 7, 8]);
  });
  it('tal.wizard.counterspell (3028): on a failure the Power resolves normally', () => {
    const t = go().dice(d20(8), d20(15), [6, 4]).act(P(BOLT), 'B');
    expect([t.left, lost(t, 'B'), t.u('C').ap]).toEqual([0, 4, 8]);
  });
  it('tal.wizard.counterspell (3028): only 1 against each declared Power, and another against the next one', () => {
    const t = put(['A...B', '...C.', '...D.'], { A: mage(), B: foe({ side: 0 }), C: { ...wiz('counterspell'), side: 0 }, D: { ...wiz('counterspell'), side: 0 } }).start('A').say('Counterspell', 'Counterspell').dice(d20(2), d20(15), [6, 4]).act(P(BOLT), 'B');
    expect([offered(t, 'Counterspell'), lost(t, 'B'), t.u('C').ap + t.u('D').ap]).toEqual([1, 4, 17]);
    t.dice(d20(15)).say('Counterspell').act(P(BOLT), 'B');
    expect(offered(t, 'Counterspell')).toBe(2);
  });
  it('tal.wizard.counterspell (3028): the Tier may not exceed what the Wizard can cast: 1 at first, 2 from Level 5, and 3 from Level 9', () => {
    const at = (p: string, lvl: number): number => offered(go({}, { lvl }).free().act(P(p), 'B'), 'Counterspell');
    expect([at(DART, 1), at(BOLT, 1), at(FIRE, 4), at(FIRE, 5), at(TIME, 8), at(TIME, 9)]).toEqual([1, 1, 0, 1, 0, 1]);
  });
  it('tal.wizard.counterspell (3028): the caster must be a visible enemy within 18"', () => {
    const rows = (n: number): string[] => [`A${'.'.repeat(n - 1)}C`, '.B'.padEnd(n + 1, '.')];
    const at = (n: number): number => offered(go({}, {}, rows(n)).free().act(P(BOLT), 'B'), 'Counterspell');
    expect([at(18), at(19)]).toEqual([1, 0]);
    expect(offered(go({ cond: { hidden: true } }).free().act(P(BOLT), 'B'), 'Counterspell')).toBe(0);
    const own = put(['A...B', '...C.'], { A: wiz([]), B: foe(), C: wiz('counterspell') }).start('A').say('Counterspell').act(P(BOLT), 'B');
    expect(offered(own, 'Counterspell')).toBe(0);
  });
  it('tal.wizard.counterspell (3028, R-81): reading a scroll is not casting a Power', () => {
    const t = go({ rec: { cls: 'cls.wizard', items: items(scroll()) } }).dice(d20(15), [6, 4]).act('item:0', 'B');
    expect([t.left, offered(t, 'Counterspell'), lost(t, 'B')]).toEqual([0, 0, 4]);
  });
});

describe('tal.wizard.dimensional-step', () => {
  const B = `ability:${T('dimensional-step')}#act.blink`;
  const go = () => put(['A..........', '...B.......'], { A: wiz('dimensional-step'), B: foe() }).start('A');
  it('tal.wizard.dimensional-step (3029): teleports up to 6" for 0 AP and 1 NRG, once in an activation', () => {
    const t = go().act(B, [6, 0]);
    expect([t.u('A').sq, t.u('A').ap, t.u('A').nrg]).toEqual([t.sq(6, 0), 9, 8]);
    expect(t.no(B, [5, 0])).toBeTruthy();
    expect(t.end().round().start('A').no(B, [5, 0])).toBeNull();
  });
  it('tal.wizard.dimensional-step (3029): not farther than 6", not onto somebody, and only where they can see', () => {
    expect(go().no(B, [7, 0])).toBeTruthy();
    expect(go().no(B, [3, 1])).toBeTruthy();
    const wall = put(['A.#..'], { A: wiz('dimensional-step') }).start('A');
    expect([wall.no(B, [1, 0]), !!wall.no(B, [3, 0])]).toEqual([null, true]);
  });
});

describe('tal.wizard.empowered-cantrip', () => {
  const go = (x: Partial<Who> = {}) => put(['A...B'], { A: wiz('empowered-cantrip', x), B: foe() }).start('A');
  it('tal.wizard.empowered-cantrip (3033): the first damaging Tier 0 Arcane Spell of each activation deals +2', () => {
    const t = go().dice(d20(15), [4, 2]).act(P(DART), 'B');
    expect(lost(t, 'B')).toBe(4);
    t.dice(d20(15), [4, 2]).act(P(DART), 'B');
    expect(lost(t, 'B')).toBe(6);
    t.end().round().start('A').dice(d20(15), [4, 1]).act(P(DART), 'B');
    expect(lost(t, 'B')).toBe(9);
  });
  it('tal.wizard.empowered-cantrip (3033): neither a spell of Tier 1 nor a harmless cantrip uses it up', () => {
    const t = go().dice(d20(15), [6, 2]).act(P(BOLT), 'B');
    expect(lost(t, 'B')).toBe(2);
    t.free().act(P(HAND));
    t.dice(d20(15), [4, 2]).act(P(DART), 'B');
    expect(lost(t, 'B')).toBe(6);
  });
});

describe('tal.wizard.empowered-cantrip in the eyes of the rival', () => {
  it('3033: the scripted rival counts the 2 before the cantrip is cast, and no longer after the first', () => {
    const worth = (t: ReturnType<typeof put>): number => { const u = t.u('A'), b = actions(t.s, u.id).find((x) => x.id === P(DART))!; return aim({ s: t.s, u, l: look(t.s, 0) } as Parameters<typeof aim>[0], b)!.v; };
    const plain = put(['A...B'], { A: wiz([]), B: foe() }).start('A'), t = put(['A...B'], { A: wiz('empowered-cantrip'), B: foe() }).start('A');
    expect(worth(t)).toBeGreaterThan(1.3 * worth(plain));
    for (const x of [t, plain]) x.dice(d20(15), [4, 2]).act(P(DART), 'B').set((s) => { s.units[x.id('B')].hp = s.units[x.id('B')].hpMax; });
    expect(worth(t)).toBeCloseTo(worth(plain), 6);
  });
});
describe('tal.wizard.empowered-cantrip after a failure', () => {
  it('tal.wizard.empowered-cantrip (3033): a first cantrip whose Casting Check fails was the first one cast', () => {
    const t = put(['A...B'], { A: wiz('empowered-cantrip'), B: foe() }).start('A').dice(d20(2)).act(P(DART), 'B').dice(d20(15), [4, 2]).act(P(DART), 'B');
    expect([t.left, lost(t, 'B')]).toEqual([0, 2]);
  });
});

describe('tal.wizard.spell-echo', () => {
  const E = (p: string): string => `power:${p}@${T('spell-echo')}#act.echo`;
  const go = () => put(['A...B'], { A: wiz('spell-echo'), B: foe() }).start('A');
  it('tal.wizard.spell-echo (3034): a Tier 1 spell that succeeded is cast again for 1 AP and 2 NRG, with a new Casting Check', () => {
    const t = go().dice(d20(15), [6, 2]).act(P(BOLT), 'B');
    const { ap, nrg } = t.u('A');
    t.dice(d20(15), [6, 5]).act(E(BOLT), 'B');
    expect([t.left, ap - t.u('A').ap, nrg - t.u('A').nrg, lost(t, 'B')]).toEqual([0, 1, 2, 7]);
    // The Power that was cast with Spell Echo is not cast with it again.
    expect(t.no(E(BOLT), 'B')).toBeTruthy();
  });
  it('tal.wizard.spell-echo (3034): not after a failure, not for another Tier, and not from an earlier activation', () => {
    const failed = go().dice(d20(2)).act(P(BOLT), 'B');
    expect(failed.no(E(BOLT), 'B')).toBeTruthy();
    const other = go().dice(d20(15), [4, 2]).act(P(DART), 'B').dice(d20(15), [6, 2], [6, 2]).act(P(FIRE), 'B');
    expect([!!other.no(E(DART), 'B'), !!other.no(E(FIRE), 'B')]).toEqual([true, true]);
    const later = go().dice(d20(15), [6, 2]).act(P(BOLT), 'B').end().round().start('A');
    expect(later.no(E(BOLT), 'B')).toBeTruthy();
  });
});

describe('tal.wizard.quick-cast', () => {
  const Q = `ability:${T('quick-cast')}#act.quicken`;
  const go = (x: Partial<Who> = {}) => put(['A...B'], { A: wiz('quick-cast', x), B: foe() }).start('A');
  it('tal.wizard.quick-cast (3035): 1 NRG for 1 AP less and +1 on the Casting Check of a spell of Tier 1 or higher', () => {
    const t = go().act(Q);
    // Owner, D-299: nothing is paid before a spell follows.
    expect([t.u('A').ap, t.u('A').nrg]).toEqual([9, 9]);
    const { ap } = t.u('A');
    t.dice(d20(8), [6, 2]).act(P(BOLT), 'B');
    expect([ap - t.u('A').ap, last(t).total, lost(t, 'B'), 9 - t.u('A').nrg]).toEqual([1, 12, 2, 2]);
    // Only that one spell.
    t.dice(d20(8)).act(P(BOLT), 'B');
    expect([last(t).total, last(t).ok]).toEqual([11, false]);
    expect(ap - t.u('A').ap).toBe(3);
  });
  it('tal.wizard.quick-cast (3035): a cantrip neither gains from it nor uses it up, and it costs no less than 1 AP', () => {
    const t = go().act(Q), { ap } = t.u('A');
    t.dice(d20(8)).act(P(DART), 'B');
    expect([ap - t.u('A').ap, last(t).total]).toEqual([1, 11]);
    t.dice(d20(8), [6, 2]).act(P(BOLT), 'B');
    expect([ap - t.u('A').ap, last(t).total]).toEqual([2, 12]);
  });
  it('tal.wizard.quick-cast (3035): once in each activation, and it ends with the activation', () => {
    const t = go().act(Q);
    expect(t.no(Q)).toBeTruthy();
    t.end().round().start('A');
    const { ap } = t.u('A');
    t.dice(d20(8)).act(P(BOLT), 'B');
    expect([ap - t.u('A').ap, last(t).total]).toEqual([2, 11]);
    expect(t.no(Q)).toBeNull();
  });
  it('tal.wizard.quick-cast (3035): Q1: a spell cast as a Reaction in an enemy\'s activation does not have the +1', () => {
    const ID = 'pow.arcane.spell-shield';
    C.powers.delete(ID);
    C.addPower(ID, { id: ID, react: { on: 'declare', protects: 'self', effect: { k: 'reduce', roll: '4' } }, target: [], do: [] } as never);
    const t = put(['AB'], { A: wiz('quick-cast', { rec: { cls: 'cls.wizard', nrgMax: 9, powers: [ID], talents: [T('quick-cast')] } }), B: foe({ plain: [3, 0, 0, 0], rec: { items: items('wpn.longsword') } }) })
      .start('B').say(ID, 'Quick Cast').dice(d20(8), [10, 5]).act('attack:0', 'A');
    // 8 + 3 = 11: the ward fails. The spell costs 1 NRG.
    expect([t.left, last(t).total, lost(t, 'A'), t.u('A').nrg]).toEqual([0, 11, 8, 8]);
  });
});

describe('tal.wizard.arcane-resistance', () => {
  const HOLD = 'pow.arcane.arcane-snare', PRAY = 'pow.divine.censure';
  const holds = (id: string): void => { C.powers.delete(id); C.addPower(id, { id, target: [{ t: 'unit', who: 'enemy', range: 12 }], do: [{ op: 'check', who: 't0', ab: 'STR', fail: [{ op: 'cond', to: 'tgt', c: 'slowed' }] }] } as never); };
  const go = (p: string, b: Partial<Who> = {}) => { holds(HOLD); holds(PRAY); return put(['A...B'], { A: wiz([], { rec: { cls: 'cls.wizard', nrgMax: 9, powers: [HOLD, PRAY, BOLT, FIRE] } }), B: { ...wiz('arcane-resistance'), side: 1, hp: 60, ...b } }).start('A'); };
  it('tal.wizard.arcane-resistance (3036): arcane damage is halved, and fire damage is not', () => {
    const t = go(BOLT).dice(d20(15), [6, 5]).act(P(BOLT), 'B');
    expect(lost(t, 'B')).toBe(2);
    t.dice(d20(15), [6, 2], [6, 3]).act(P(FIRE), 'B');
    expect(lost(t, 'B')).toBe(7);
  });
  it('tal.wizard.arcane-resistance (3036, R-78): a Dodge against an Arcane Spell gains nothing', () => {
    // The Dodge passes on 7 alone being short of 12, so the halved damage is suffered.
    const t = go(BOLT).say('react.dodge').dice(d20(15), [6, 5], [20, 7]).act(P(BOLT), 'B');
    expect([t.left, last(t).total, lost(t, 'B')]).toEqual([0, 7, 2]);
  });
  it('tal.wizard.arcane-resistance (3036): +2 on a Check to resist an Arcane Spell, and on no other', () => {
    const t = go(HOLD).dice(d20(15), [20, 7]).act(P(HOLD), 'B');
    expect(last(t).total).toBe(9);
    const u = go(PRAY).dice(d20(15), [20, 7]).act(P(PRAY), 'B');
    expect(last(u).total).toBe(7);
  });
});

describe('tal.wizard.overchannel', () => {
  const go = (x: Partial<Who> = {}) => put(['A...B'], { A: wiz('overchannel', x), B: foe() }).start('A');
  it('tal.wizard.overchannel (3040): each die of an Arcane Spell that shows 1 or 2 may be rolled again, and the new result counts', () => {
    const t = go().say('Overchannel').dice(d20(15), [6, 1], [6, 2], [6, 2], [6, 1]).act(P(FIRE), 'B');
    expect([t.left, lost(t, 'B')]).toEqual([0, 3]);
    const x = go().say('Overchannel').dice(d20(15), [6, 3], [6, 4]).act(P(FIRE), 'B');
    expect([x.left, lost(x, 'B')]).toEqual([0, 7]);
  });
  it('tal.wizard.overchannel (3040): it may be declined, and it says nothing to a weapon', () => {
    const t = go().dice(d20(15), [6, 1], [6, 2]).act(P(FIRE), 'B');
    expect([t.left, lost(t, 'B')]).toEqual([0, 3]);
    const w = put(['AB'], { A: wiz('overchannel', { rec: { items: items('wpn.quarterstaff'), cls: 'cls.wizard', talents: [T('overchannel')] } }), B: foe() }).start('A').say('Overchannel').dice([6, 1]).act('attack:0', 'B');
    expect([w.left, offered(w, 'Overchannel')]).toEqual([0, 0]);
  });
});

describe('tal.wizard.perfect-formula', () => {
  const go = (x: Partial<Who> = {}) => put(['A...B'], { A: wiz('perfect-formula', x), B: foe() }).start('A').say('Perfect Formula');
  it('tal.wizard.perfect-formula (3041): a failed Casting Check is rerolled with Advantage for 1 NRG and 0 AP', () => {
    const t = go().dice(d20(2), d20(4), d20(14), [6, 3]).act(P(BOLT), 'B');
    expect([t.left, lost(t, 'B'), t.u('A').ap, t.u('A').nrg]).toEqual([0, 3, 7, 7]);
  });
  it('tal.wizard.perfect-formula (3041): the new result must be used, and a success is left alone', () => {
    const t = go().dice(d20(2), d20(3), d20(4)).act(P(BOLT), 'B');
    expect([t.left, lost(t, 'B'), last(t).ok]).toEqual([0, 0, false]);
    const ok = go().dice(d20(15), [6, 3]).act(P(BOLT), 'B');
    expect([offered(ok, 'Perfect Formula'), ok.u('A').nrg]).toEqual([0, 8]);
  });
});

describe('tal.wizard.magic-resistance', () => {
  const HOLD = 'pow.arcane.arcane-snare';
  const go = (side: 0 | 1 = 1) => {
    C.powers.delete(HOLD);
    C.addPower(HOLD, { id: HOLD, target: [{ t: 'unit', who: 'any', range: 12 }], do: [{ op: 'check', who: 't0', ab: 'STR', fail: [{ op: 'cond', to: 'tgt', c: 'slowed' }] }] } as never);
    powers();
    C.powers.delete(BOLT);
    C.addPower(BOLT, { id: BOLT, target: [{ t: 'unit', who: 'any', range: 12 }], do: [{ op: 'damage', to: 't0', roll: '1d6', type: 'arcane' }] } as never);
    return put(['A...B'], { A: wiz([], { rec: { cls: 'cls.wizard', nrgMax: 9, powers: [HOLD, BOLT], items: items('wpn.quarterstaff') } }), B: { ...wiz('magic-resistance'), side, hp: 60 } }).start('A');
  };
  it('tal.wizard.magic-resistance (3042): +2 on Checks to resist an enemy Power, and 2 less damage from it', () => {
    const t = go().dice(d20(15), [20, 7]).act(P(HOLD), 'B');
    expect(last(t).total).toBe(9);
    t.dice(d20(15), [6, 5]).act(P(BOLT), 'B');
    expect(lost(t, 'B')).toBe(3);
  });
  it('tal.wizard.magic-resistance (3042): nothing against the Power of an ally, or against a weapon', () => {
    const t = go(0).dice(d20(15), [20, 7]).act(P(HOLD), 'B');
    expect(last(t).total).toBe(7);
    t.dice(d20(15), [6, 5]).act(P(BOLT), 'B');
    expect(lost(t, 'B')).toBe(5);
    const w = put(['AB'], { A: foe({ side: 0, plain: [3, 0, 0, 0], rec: { items: items('wpn.longsword') } }), B: { ...wiz('magic-resistance'), side: 1, hp: 60 } }).start('A').dice([10, 5]).act('attack:0', 'B');
    expect(lost(w, 'B')).toBe(8);
  });
  it('tal.wizard.magic-resistance (3042): a Dodge is no Check to resist (R-78)', () => {
    const t = go().say('react.dodge').dice(d20(15), [6, 5], [20, 7]).act(P(BOLT), 'B');
    expect([t.left, last(t).total, lost(t, 'B')]).toEqual([0, 7, 3]);
  });
  it('tal.wizard.magic-resistance (3042): the Power that an enemy casts from a scroll counts', () => {
    const id = scroll(), t = put(['A...B'], { A: wiz([], { rec: { cls: 'cls.wizard', items: items(id) } }), B: { ...wiz('magic-resistance'), side: 1, hp: 60 } }).start('A').dice(d20(15), [6, 5]).act('item:0', 'B');
    expect([t.left, lost(t, 'B')]).toEqual([0, 3]);
  });
});

/* ============================================================ Psion and Trickster (3046 to 3119) */

const PSY = (n: string): string => `tal.psion.${n}`;
const TRK = (n: string): string => `tal.trickster.${n}`;
const NEEDLE = 'pow.psychic.mind-needle', SPIKE = 'pow.psychic.mind-spike', KPUSH = 'pow.psychic.telekinetic-push', PULL = 'pow.psychic.telekinetic-pull', TWIN = 'pow.psychic.lapse', BIGP = 'pow.psychic.neural-jolt', BIGA = 'pow.arcane.spell-lance';
const SHARD = 'pow.arcane.glamour-shard', TRIP = 'pow.arcane.false-footing', SMOKE = 'pow.arcane.stage-smoke', ARC = 'pow.arcane.arcane-bolt', FIREB = 'pow.arcane.fireball';
// Plain Powers under printed ids, so that the Tier, the Tradition, and the cost come from the book: one roll for up to two targets.
const two = (id: string, type: string, roll = '1d6'): void => { C.powers.delete(id); C.addPower(id, { id, target: [{ t: 'unit', who: 'any', n: 2, upTo: true, range: 24 }], do: [{ op: 'damage', to: 't0', roll, type }] } as never); };
const plainPowers = (): void => { two(TWIN, 'psychic'); two(ARC, 'arcane'); two(FIREB, 'fire', '2d6'); two(BIGP, 'psychic', '2d6'); two(BIGA, 'arcane', '2d6'); };
const pc = (cls: string, talents: string[], o: Partial<Who> = {}, powers: string[] = [], lvl = 9, plain: [number, number, number, number] = [0, 0, 3, 0], items: { e: string; q: number }[] = []): Who =>
  ({ plain, rec: { cls, lvl, talents, powers, items }, nrg: 9, ...o });
const psion = (talents: string[], o: Partial<Who> = {}, powers: string[] = []): Who => pc('cls.psion', talents.map(PSY), o, powers);
const tricky = (talents: string[], o: Partial<Who> = {}, powers: string[] = [], items = [{ e: 'wpn.dagger', q: 1 }]): Who => pc('cls.trickster', talents.map(TRK), o, powers, 9, [0, 3, 2, 0], items);
const other = (o: Partial<Who> = {}): Who => ({ plain: [0, 0, 0, 0], side: 1, ...o });
const board2 = (rows: string[], who: Record<string, Who>, x: Partial<TableOpts> = {}): Table => table({ rows, who, ...x });
const cnd = (t: Table, who: string, c: string): boolean => t.u(who).cond.some((x) => x.c === c);
const where = (t: Table, who: string): [number, number] => [t.u(who).sq % t.s.map.w, Math.floor(t.u(who).sq / t.s.map.w)];

const born = (cls: string, anc: string, pkg: string, talent: string) => finish(db, fill(draft('h1', 'Testwick'), { anc, bg: 'bg.scholar', cls, 'anc.human.versatile': 'INT', pkg, talent }));
const pack = (id: string): [string[], number] => { const k = db.packages.get(id); return [k.items.map((i) => `${i.q} ${i.e}`), k.coins]; };

describe('the Psion', () => {
  const build = (pkg: string) => born('cls.psion', 'anc.human', pkg, PSY('thoughtstep'));
  it('cls.psion (3046): Caster, the class modifiers, +3 HP, +2 a Level, and INT casts', () => {
    const k = db.classes.get('cls.psion');
    expect([k.archetype, k.mods, k.hp, k.hpLevel, k.cast, k.nrg]).toEqual(['Caster', [-1, 0, 2, 0], 3, 2, 'INT', true]);
    const h = build('pkg.psion.a').hero;
    expect(h.hpMax).toBe(db.ancestries.get('anc.human').hp + 3);
    const up = gain(h);
    expect([up.lvl, up.hpMax - h.hpMax]).toEqual([2, 2]);
    expect(k.packages).toEqual(['pkg.psion.a', 'pkg.psion.b', 'pkg.psion.c']);
    expect(k.talents).toHaveLength(11);
  });
  it('cls.psion.tier-0-psychic-techniques (3053): three Techniques, beside the three chosen Abilities', () => {
    const own = tier0(db, 'cls.psion'), h = build('pkg.psion.a').hero;
    expect(own.map((p) => [db.powers.get(p).trad, db.powers.get(p).tier])).toEqual([['psychic', 0], ['psychic', 0], ['psychic', 0]]);
    expect(own.every((p) => h.powers.includes(p))).toBe(true);
    expect([h.powers.length, tiers(h).length]).toEqual([6, 3]);
  });
  it('cls.psion.starting-psychic-abilities (3054): three of Tier 1, one more at Levels 3, 5, 7, and 9, Tier 2 at 5, and Tier 3 at 9', () => {
    let h = build('pkg.psion.a').hero;
    expect(tiers(h)).toEqual([1, 1, 1]);
    const count = [3];
    for (let l = 2; l <= 9; l++) { h = gain(h); count.push(tiers(h).length); }
    expect(count).toEqual([3, 3, 4, 4, 5, 5, 6, 6, 7]);
    expect(h.powers.every((p) => db.powers.get(p).trad === 'psychic')).toBe(true);
    expect([2, 4, 5, 8, 9].map((l) => tierAt(db.classes.get('cls.psion'), l))).toEqual([1, 1, 2, 2, 3]);
  });
  it('pkg.psion.a (3058): Dagger, Gambeson, and Targe', () => {
    expect(pack('pkg.psion.a')).toEqual([['1 wpn.dagger', '1 arm.gambeson', '1 shd.targe'], 0]);
    expect(build('pkg.psion.a').hero.items.length).toBeGreaterThan(0);
  });
  it('pkg.psion.b (3059): Quarterstaff, Leather Coat, Bandages, Magnifying Glass, and 1c', () => {
    expect(pack('pkg.psion.b')).toEqual([['1 wpn.quarterstaff', '1 arm.leather-coat', '1 gear.bandages', '1 gear.magnifying-glass'], 1]);
    expect(build('pkg.psion.b').hero.items.length).toBeGreaterThan(0);
  });
  it('pkg.psion.c (3060): Dagger, Gambeson, 3 Throwing Knives, and 2c', () => {
    expect(pack('pkg.psion.c')).toEqual([['1 wpn.dagger', '1 arm.gambeson', '3 wpn.throwing-knives'], 2]);
    expect(build('pkg.psion.c').hero.items.length).toBeGreaterThan(0);
  });
});

describe('the Psion talents', () => {
  beforeAll(plainPowers);
  it('tal.psion.mental-shield (3064): 1 AP, and 6 less from a Power of psychic or arcane damage', () => {
    for (const power of [BIGP, BIGA]) {
      const t = board2(['AP......'], { A: psion([], {}, [BIGP, BIGA]), P: psion(['mental-shield'], { side: 1 }) });
      t.start('A').say('Mental Shield').dice([20, 15], [6, 5], [6, 4]).act(`power:${power}`, 'P');
      // 9 rolled, 6 less.
      expect([t.u('P').hp, t.u('P').ap], power).toEqual([17, 2]);
    }
  });
  it('tal.psion.mental-shield (3064): never offered against fire damage', () => {
    const t = board2(['AP......'], { A: psion([], {}, [FIREB]), P: psion(['mental-shield'], { side: 1 }) });
    t.start('A').say('Mental Shield').dice([20, 15], [6, 5], [6, 4]).act(`power:${FIREB}`, 'P');
    expect([t.u('P').hp, t.u('P').ap]).toEqual([11, 3]);
    expect(t.asked.some((q) => q.options.some((o) => o.label.includes('Mental Shield')))).toBe(false);
  });
  it('tal.psion.mental-shield (3064): covers only the holder, not the other target', () => {
    const t = board2(['A.P.....', '..B.....'], { A: psion([], {}, [BIGP]), P: psion(['mental-shield'], { side: 1 }), B: other() });
    t.start('A').say('Mental Shield').dice([20, 15], [6, 5], [6, 4]).act(`power:${BIGP}`, ['P', 'B']);
    expect([t.u('P').hp, t.u('B').hp]).toEqual([17, 11]);
  });
  it('tal.psion.kinetic-push (3065): 1 AP and 1 NRG, 1d6 + INT psychic damage, and 3" directly away', () => {
    const t = board2(['P..E....'], { P: psion(['kinetic-push']), E: other() });
    t.start('P').dice([6, 4]).act(`ability:${PSY('kinetic-push')}#act.push`, 'E');
    expect([t.u('E').hp, where(t, 'E'), t.u('P').ap, t.u('P').nrg]).toEqual([20 - 7, [6, 0], 2, 8]);
  });
  it('tal.psion.kinetic-push (3065): once during each activation, a visible enemy within 10"', () => {
    const id = `ability:${PSY('kinetic-push')}#act.push`;
    const t = board2(['P.........E.B...'], { P: psion(['kinetic-push']), E: other(), B: { plain: [0, 0, 0, 0] } });
    expect([t.start('P').no(id, 'E'), t.no(id, 'B')]).toEqual([null, expect.any(String)]);
    t.dice([6, 1]).act(id, 'E');
    expect(t.no(id, 'E')).toBeTruthy();
    const far = board2(['P..........E....'], { P: psion(['kinetic-push']), E: other() });
    expect(far.start('P').no(id, 'E')).toBeTruthy();
    const wall = board2(['P.#.E...', '..#.....', '..#.....'], { P: psion(['kinetic-push']), E: other() });
    expect(wall.start('P').no(id, 'E')).toBeTruthy();
    const hid = board2(['P..cE...'], { P: psion(['kinetic-push']), E: other({ hidden: true }) });
    expect(hid.start('P').no(id, 'E')).toBeTruthy();
  });
  it('tal.psion.mind-spear (3066): +3 to psychic damage of a Power, once for each target (R-77)', () => {
    const t = board2(['P.A.....', '..B.....'], { P: psion(['mind-spear'], {}, [TWIN]), A: other(), B: other() });
    t.start('P').dice([20, 15], [6, 4]).act(`power:${TWIN}`, ['A', 'B']);
    expect([t.u('A').hp, t.u('B').hp]).toEqual([13, 13]);
    t.dice([20, 15], [6, 1]).act(`power:${TWIN}`, 'A');
    expect(t.u('A').hp).toBe(13 - 4);
  });
  it('tal.psion.mind-spear (3066): nothing for arcane damage, or for psychic damage that is no Power', () => {
    const t = board2(['P.A.....'], { P: psion(['mind-spear', 'kinetic-push'], {}, [ARC]), A: other() });
    t.start('P').dice([20, 15], [6, 4]).act(`power:${ARC}`, 'A');
    expect(t.u('A').hp).toBe(16);
    t.dice([6, 2]).act(`ability:${PSY('kinetic-push')}#act.push`, 'A');
    expect(t.u('A').hp).toBe(16 - 5);
  });
  it('tal.psion.thoughtstep (3067): 1 AP, up to 8" to a free space in sight, once during each activation', () => {
    const id = `ability:${PSY('thoughtstep')}#act.blink`;
    const t = board2(['PA................'], { P: psion(['thoughtstep']), A: other() });
    expect(t.start('P').no(id, [9, 0])).toBeTruthy();
    expect(t.no(id, [1, 0])).toBeTruthy();
    t.act(id, [8, 0]);
    expect([where(t, 'P'), t.u('P').ap]).toEqual([[8, 0], 2]);
    expect(t.no(id, [8, 1])).toBeTruthy();
    const wall = board2(['P.#.....', '..#.....', '..#.....', '..#.....', '..#.....', '..#.....', '..#.....', '..#.....', '..#.....', '..#.....', '..#.....', '..#.....'], { P: psion(['thoughtstep']) });
    expect(wall.start('P').no(id, [4, 0])).toBeTruthy();
  });
  it('tal.psion.psychic-echo (3071): 1d6 + INT to one enemy not damaged, within 6" of a damaged one', () => {
    const t = board2(['PA.....B......C...'], { P: psion(['psychic-echo'], {}, [TWIN]), A: other(), B: other(), C: other() });
    t.start('P').say('yes', 'yes', 'yes').dice([20, 15], [6, 2], [6, 5]).act(`power:${TWIN}`, 'A');
    // B is 6" from A, C is farther, and A has been damaged by the Ability itself.
    expect([t.u('A').hp, t.u('B').hp, t.u('C').hp, t.left]).toEqual([18, 12, 20, 0]);
    // Once during each activation.
    t.dice([20, 15], [6, 2]).act(`power:${TWIN}`, 'A');
    expect([t.u('B').hp, t.left]).toEqual([12, 0]);
  });
  it('tal.psion.psychic-echo (3071): the player chooses, and never one whom that Ability damaged', () => {
    const t = board2(['P.A.....', '..B.....', '....C...'], { P: psion(['psychic-echo'], {}, [TWIN]), A: other(), B: other(), C: other() });
    t.start('P').say('yes', 'yes', 'yes').dice([20, 15], [6, 2], [6, 1]).act(`power:${TWIN}`, ['A', 'B']);
    expect([t.u('A').hp, t.u('B').hp, t.u('C').hp]).toEqual([18, 18, 16]);
    const u = board2(['P.A.....', '..B.....', '....C...'], { P: psion(['psychic-echo'], {}, [TWIN]), A: other(), B: other(), C: other({ name: 'Cedar' }) });
    u.start('P').say('yes', 'yes', 'yes').say('Cedar').dice([20, 15], [6, 2], [6, 1]).act(`power:${TWIN}`, 'A');
    expect([u.u('B').hp, u.u('C').hp]).toEqual([20, 16]);
  });
  it('tal.psion.psychic-echo (3071): the damaged one may have fallen, and a use is not spent on nobody', () => {
    const t = board2(['P.A.B...'], { P: psion(['psychic-echo'], {}, [TWIN]), A: { m: 'mon.goblin', hp: 1 }, B: other() });
    t.start('P').say('yes', 'yes', 'yes').dice([20, 15], [6, 2], [6, 5]).act(`power:${TWIN}`, 'A');
    expect([t.u('A').at, t.u('B').hp]).not.toEqual(['in', 20]);
    expect(t.u('B').hp).toBe(12);
    // Nobody is near A, so the use is kept for the next cast in the same activation.
    const u = board2(['P.A.............', '', '', '', '............B.C.'], { P: psion(['psychic-echo'], {}, [TWIN, SPIKE]), A: other(), B: other(), C: other() });
    u.start('P').say('yes', 'yes', 'yes').dice([20, 15], [6, 2]).act(`power:${TWIN}`, 'A');
    u.dice([20, 15], [10, 1], [6, 3]).act(`power:${SPIKE}`, 'B');
    expect([u.u('A').hp, u.u('B').hp, u.u('C').hp, u.left]).toEqual([18, 16, 14, 0]);
  });
  it('tal.psion.psychic-echo (3071): not after damage of another tradition', () => {
    const t = board2(['P.A.....', '..B.....'], { P: psion(['psychic-echo'], {}, [ARC]), A: other(), B: other() });
    t.start('P').dice([20, 15], [6, 2]).act(`power:${ARC}`, 'A');
    expect([t.u('B').hp, t.left]).toEqual([20, 0]);
  });
  const LASH = `ability:${PSY('ego-lash')}#act.lash`;
  it('tal.psion.ego-lash (3072): a failed SPI Check makes Prone, with a Slide of up to 2"', () => {
    const t = board2(['P..E....'], { P: psion(['ego-lash']), E: other() });
    t.start('P').say('East, 2"').dice([20, 2]).act(LASH, 'E');
    expect([cnd(t, 'E', 'prone'), where(t, 'E'), t.u('P').ap, t.u('P').nrg]).toEqual([true, [5, 0], 2, 8]);
    expect(t.no(LASH, 'E')).toBeTruthy();
    // "May": the Slide can be left out.
    const u = board2(['P..E....'], { P: psion(['ego-lash']), E: other() });
    u.start('P').dice([20, 2]).act(LASH, 'E');
    const pick = u.asked.find((q) => q.title.startsWith('Slide'))!;
    expect(pick.options.some((o) => o.id === 'no' || /not|stay/i.test(o.label))).toBe(true);
  });
  it('tal.psion.ego-lash (3072): a passed Check brings nothing, and the range is 10"', () => {
    const t = board2(['P..E....'], { P: psion(['ego-lash']), E: other() });
    t.start('P').dice([20, 19]).act(LASH, 'E');
    expect([cnd(t, 'E', 'prone'), where(t, 'E'), t.left]).toEqual([false, [3, 0], 0]);
    const far = board2(['P..........E....'], { P: psion(['ego-lash']), E: other() });
    expect(far.start('P').no(LASH, 'E')).toBeTruthy();
  });
  const mind = (): void => {
    const act = (id: string, ab: string, then: unknown) => ({ id, cost: {}, target: [{ t: 'unit', who: 'enemy', range: 6 }], do: [{ op: 'check', who: 't0', ab, fail: [then] }] });
    C.addRule('fx.test.mind', 'fx.test.mind', { name: 'Mind', acts: [act('daze', 'SPI', { op: 'cond', to: 'tgt', c: 'prone' }), act('puzzle', 'INT', { op: 'cond', to: 'tgt', c: 'prone' }), act('shove', 'STR', { op: 'push', to: 'tgt', d: 2 }), act('knock', 'STR', { op: 'cond', to: 'tgt', c: 'prone' })] as never });
  };
  beforeAll(mind);
  const use = (id: string): string => `ability:fx.test.mind#act.${id}`;
  const facing = (): Table => board2(['E..P....'], { E: other({ rules: ['fx.test.mind'] }), P: psion(['iron-mind'], { side: 0 }) }).start('E');
  it('tal.psion.iron-mind (3073): once a round, reroll a failed SPI or INT Check, and keep the new result', () => {
    for (const id of ['daze', 'puzzle']) {
      const t = facing();
      t.say('Iron Mind').dice([20, 2], [20, 19]).act(use(id), 'P');
      expect([cnd(t, 'P', 'prone'), t.left], id).toEqual([false, 0]);
    }
    // The new result counts, and the second failure of the round is not rerolled.
    const u = facing();
    u.say('Iron Mind').dice([20, 19 - 17], [20, 3]).act(use('daze'), 'P');
    expect([cnd(u, 'P', 'prone'), u.left]).toEqual([true, 0]);
    u.set((s) => { s.units[u.id('P')].cond = []; });
    u.say('Iron Mind').dice([20, 2]).act(use('puzzle'), 'P');
    expect([cnd(u, 'P', 'prone'), u.left]).toEqual([true, 0]);
  });
  it('tal.psion.iron-mind (3073): no reroll of a STR Check, and it is no Reaction (R-82)', () => {
    const t = facing();
    t.say('Iron Mind').dice([20, 2]).act(use('knock'), 'P');
    expect([cnd(t, 'P', 'prone'), t.left, t.u('P').ap]).toEqual([true, 0, 3]);
  });
  it('tal.psion.iron-mind (3073): a Casting Check with INT is an INT Check, and a success is not rerolled', () => {
    const t = board2(['P.A.....'], { P: psion(['iron-mind'], {}, [TWIN]), A: other() });
    t.start('P').say('Iron Mind').dice([20, 2], [20, 15], [6, 3]).act(`power:${TWIN}`, 'A');
    expect([t.u('A').hp, t.left]).toEqual([17, 0]);
    const u = board2(['P.A.....'], { P: psion(['iron-mind'], {}, [TWIN]), A: other() });
    u.start('P').say('Iron Mind').dice([20, 15], [6, 3]).act(`power:${TWIN}`, 'A');
    expect([u.u('A').hp, u.left, u.asked.some((q) => q.options.some((o) => o.label.includes('Iron Mind')))]).toEqual([17, 0, false]);
  });
  it('tal.psion.iron-mind (3073): Immune to Frightened', () => {
    const t = board2(['P.......'], { P: psion(['iron-mind']) });
    t.run((g) => addCond(g, g.s.units[t.id('P')], 'frightened'));
    t.run((g) => addCond(g, g.s.units[t.id('P')], 'prone'));
    expect([cnd(t, 'P', 'frightened'), cnd(t, 'P', 'prone')]).toEqual([false, true]);
  });
  it('tal.psion.iron-mind (3073): Advantage on a Check against forced movement of an enemy, and not against being made Prone', () => {
    const t = facing();
    t.dice([20, 2], [20, 19]).act(use('shove'), 'P');
    expect([where(t, 'P'), t.left]).toEqual([[3, 0], 0]);
    const u = facing();
    u.dice([20, 2]).act(use('knock'), 'P');
    expect([cnd(u, 'P', 'prone'), u.left]).toEqual([true, 0]);
  });
  const pushed = (talents: string[], rows = ['P..E............'], e: Partial<Who> = {}): Table => board2(rows, { P: psion(talents, {}, [KPUSH, PULL, NEEDLE]), E: other(e) }).start('P');
  it('tal.psion.force-blast (3074): a Push or Pull of 1" or more deals 2 psychic damage, then SPI or Stunned', () => {
    for (const [power, x] of [[KPUSH, 7], [PULL, 1]] as const) {
      const t = pushed(['force-blast']);
      t.dice([20, 15], [20, 2]).act(`power:${power}`, 'E');
      expect([where(t, 'E')[0], t.u('E').hp, cnd(t, 'E', 'stunned')], power).toEqual([x, 18, true]);
    }
    const ok = pushed(['force-blast']);
    ok.dice([20, 15], [20, 19]).act(`power:${KPUSH}`, 'E');
    expect([ok.u('E').hp, cnd(ok, 'E', 'stunned')]).toEqual([18, false]);
  });
  it('tal.psion.force-blast (3074): nothing for one who does not move, for an ally, or for Kinetic Push, which is no Power', () => {
    const t = board2(['PE..'], { P: psion(['force-blast'], {}, [PULL]), E: other() }).start('P');
    t.dice([20, 15]).act(`power:${PULL}`, 'E');
    expect([t.u('E').hp, t.left]).toEqual([20, 0]);
    const a = board2(['P..B....'], { P: psion(['force-blast'], {}, [PULL]), B: { plain: [0, 0, 0, 0] } }).start('P');
    a.dice([20, 15]).act(`power:${PULL}`, 'B');
    expect([a.u('B').hp, a.left]).toEqual([20, 0]);
    const k = board2(['P..E....'], { P: psion(['force-blast', 'kinetic-push']), E: other() }).start('P');
    k.dice([6, 1]).act(`ability:${PSY('kinetic-push')}#act.push`, 'E');
    expect([k.u('E').hp, k.left]).toEqual([16, 0]);
  });
  const overload = (a: Partial<Who> = {}): Table => board2(['P.A.....', '..B.....'], { P: psion(['psychic-overload'], {}, [TWIN]), A: other(a), B: other({ name: 'Birch' }) }).start('P');
  it('tal.psion.psychic-overload (3078): 1 NRG for one more die of the base die, on one enemy, which does not explode', () => {
    const t = overload();
    const nrg = t.u('P').nrg, cost = db.powers.get(TWIN).nrg;
    // The bonus die shows its highest face, and nothing more is rolled.
    t.say('Psychic Overload', 'Birch').dice([20, 15], [6, 2], [6, 6]).act(`power:${TWIN}`, ['A', 'B']);
    expect([t.u('A').hp, t.u('B').hp, t.left, nrg - t.u('P').nrg]).toEqual([18, 12, 0, cost + 1]);
    // Once during each activation.
    t.say('Psychic Overload').dice([20, 15], [6, 2]).act(`power:${TWIN}`, 'A');
    expect([t.u('A').hp, t.left]).toEqual([16, 0]);
  });
  it('tal.psion.psychic-overload (3078): declined it costs nothing and is still there', () => {
    const t = overload();
    const nrg = t.u('P').nrg;
    t.dice([20, 15], [6, 2]).act(`power:${TWIN}`, 'B');
    t.say('Psychic Overload', 'Birch').dice([20, 15], [6, 2], [6, 3]).act(`power:${TWIN}`, ['A', 'B']);
    expect([t.u('A').hp, t.u('B').hp, t.left, nrg - t.u('P').nrg]).toEqual([18, 13, 0, 2 * db.powers.get(TWIN).nrg + 1]);
  });
  const slid = (talents: string[], answer: string[]): number => {
    const t = board2(['P..E............'], { P: psion(talents, {}, [KPUSH]), E: other() }).start('P');
    t.say(...answer).dice([20, 15]).act(`power:${KPUSH}`, 'E');
    return where(t, 'E')[0];
  };
  it('tal.psion.master-telekinetic (3079): up to 4" more on a Push of a Psychic Ability', () => {
    expect(slid([], [])).toBe(7);
    expect(slid(['master-telekinetic'], ['East, 8"'])).toBe(11);
    expect(slid(['master-telekinetic'], ['East, 5"'])).toBe(8);
    const k = board2(['P..E............'], { P: psion(['master-telekinetic', 'kinetic-push']), E: other() }).start('P');
    k.dice([6, 1]).act(`ability:${PSY('kinetic-push')}#act.push`, 'E');
    // Its own 3" and no more. How far is a choice all the same (owner, D-322).
    expect([where(k, 'E')[0], k.asked.flatMap((q) => q.options).some((o) => o.label.includes('4"'))]).toEqual([6, false]);
  });
  it('tal.psion.mindquake (3080): a Monster becomes Stunned, once during each activation', () => {
    const t = board2(['P.A.....', '', '', '....B...'], { P: psion(['mindquake'], {}, [TWIN]), A: { m: 'mon.orc' }, B: { m: 'mon.orc' } }).start('P').say('yes', 'yes', 'yes');
    t.dice([20, 15], [6, 2]).act(`power:${TWIN}`, 'A');
    expect([cnd(t, 'A', 'stunned'), t.left]).toEqual([true, 0]);
    t.dice([20, 15], [6, 2]).act(`power:${TWIN}`, 'B');
    expect(cnd(t, 'B', 'stunned')).toBe(false);
  });
  it('tal.psion.mindquake (3080): anybody else passes SPI with Disadvantage or loses 1 AP', () => {
    const t = board2(['P.A.....'], { P: psion(['mindquake'], {}, [TWIN]), A: other() }).start('P').say('yes', 'yes', 'yes');
    t.dice([20, 15], [6, 2], [20, 19], [20, 2]).act(`power:${TWIN}`, 'A');
    expect([t.u('A').ap, cnd(t, 'A', 'stunned'), t.left]).toEqual([2, false, 0]);
    const u = board2(['P.A.....'], { P: psion(['mindquake'], {}, [TWIN]), A: other({ ap: 0 }) }).start('P').say('yes', 'yes', 'yes');
    u.dice([20, 15], [6, 2], [20, 3], [20, 2]).act(`power:${TWIN}`, 'A');
    expect([u.u('A').ap, u.left]).toEqual([0, 0]);
  });
  it('tal.psion.mindquake (3080): the player chooses one of those damaged', () => {
    const t = board2(['P.A.....', '..B.....'], { P: psion(['mindquake'], {}, [TWIN]), A: { m: 'mon.orc' }, B: { m: 'mon.orc' } }).start('P').say('yes', 'yes', 'yes');
    t.say('B').dice([20, 15], [6, 2]).act(`power:${TWIN}`, ['A', 'B']);
    expect([cnd(t, 'A', 'stunned'), cnd(t, 'B', 'stunned')]).toEqual([false, true]);
  });
});

describe('Mental Shield and Psychic Overload, further', () => {
  beforeAll(plainPowers);
  it('tal.psion.mental-shield (3064): a source that is no Power counts too, and only its damage is reduced', () => {
    const t = board2(['A..P....'], { A: psion(['kinetic-push']), P: psion(['mental-shield'], { side: 1 }) });
    t.start('A').say('Mental Shield').dice([6, 4]).act(`ability:${PSY('kinetic-push')}#act.push`, 'P');
    expect([t.u('P').hp, where(t, 'P'), t.u('P').ap, t.left]).toEqual([19, [6, 0], 2, 0]);
  });
  it('tal.psion.psychic-overload (3078): one who has dodged is affected no longer (R-84)', () => {
    C.powers.delete('pow.psychic.reality-pin');
    C.addPower('pow.psychic.reality-pin', { id: 'pow.psychic.reality-pin', target: [{ t: 'unit', who: 'any', n: 2, upTo: true, range: 24 }], do: [{ op: 'damage', to: 't0', roll: '1d6', type: 'psychic' }, { op: 'damage', to: 't0', roll: '1d6', type: 'psychic' }] } as never);
    const t = board2(['P.A.....', '..B.....'], { P: psion(['psychic-overload'], {}, ['pow.psychic.reality-pin']), A: other({ plain: [0, 3, 0, 0] }), B: other({ ap: 0 }) }).start('P');
    const nrg = t.u('P').nrg;
    // Declined at the first roll, then A dodges, and the second roll has only B to choose.
    t.say('|react.dodge|', 'no', 'Psychic Overload').dice([20, 15], [6, 2], [20, 19], [6, 1], [6, 4]).act('power:pow.psychic.reality-pin', ['A', 'B']);
    expect([t.u('A').hp, t.u('B').hp, t.left, nrg - t.u('P').nrg]).toEqual([20, 20 - 2 - 1 - 4, 0, db.powers.get('pow.psychic.reality-pin').nrg + 1]);
  });
});

/* ============================================================ Trickster */

type Item = { e: string; q: number; qual?: string[] };
const ELVEN: Item = { e: 'wpn.dagger', q: 1, qual: ['qual.w.elven'] };
/** Stops at every question, and answers the one that names this. */
const yes = (t: Table, what: string): Table => { const o = t.ask!.options.find((x) => x.label.includes(what) || x.id.includes(what)); expect(o, `${what} in ${t.ask!.title}: ${t.ask!.options.map((x) => x.label).join(', ')}`).toBeTruthy(); return t.answer(o!.id); };
const halt = (t: Table): Table => { t.stop = true; return t; };
/** A granted Shift by these squares: the kit's `shift` goes no farther than the Shift action. */
const slip = (t: Table, ...sq: [number, number][]): Table => t.decide({ n: t.ask!.n, act: { k: 'shift', path: sq.map(([x, y]) => [t.sq(x, y), 'w']) } } as never);
const trk = (talents: string[], o: Partial<Who> = {}, powers: string[] = [], items: Item[] = [ELVEN], lvl = 1): Who =>
  pc('cls.trickster', talents.map(TRK), o, powers, lvl, [0, 3, 2, 0], items);
const act = (t: string, id: string): string => `ability:${TRK(t)}#act.${id}`;

describe('the Trickster', () => {
  const build = (pkg: string) => born('cls.trickster', 'anc.human', pkg, TRK('arcane-gambit'));
  it('cls.trickster (3084): Hybrid, the class modifiers, +3 HP, +2 a Level, and INT casts', () => {
    const k = db.classes.get('cls.trickster');
    expect([k.archetype, k.mods, k.hp, k.hpLevel, k.cast, k.nrg]).toEqual(['Hybrid', [-1, 2, 1, 0], 3, 2, 'INT', true]);
    const h = build('pkg.trickster.a').hero;
    expect(h.hpMax).toBe(db.ancestries.get('anc.human').hp + 3);
    expect(gain(h).hpMax - h.hpMax).toBe(2);
    expect(k.packages).toEqual(['pkg.trickster.a', 'pkg.trickster.b', 'pkg.trickster.c']);
    expect(k.talents).toHaveLength(11);
  });
  it('cls.trickster.tier-0-cantrips (3091): the three Trickster Cantrips, beside the two chosen spells', () => {
    const own = tier0(db, 'cls.trickster'), h = build('pkg.trickster.a').hero;
    expect([...own].sort()).toEqual([TRIP, SHARD, SMOKE].sort());
    expect(own.every((p) => h.powers.includes(p))).toBe(true);
    expect([h.powers.length, tiers(h).length]).toEqual([5, 2]);
  });
  it('cls.trickster.starting-arcane-spells (3092): two of Tier 1, one more at Levels 3, 5, 7, and 9, and Tier 2 at 7', () => {
    let h = build('pkg.trickster.a').hero;
    expect(tiers(h)).toEqual([1, 1]);
    const count = [2];
    for (let l = 2; l <= 9; l++) { h = gain(h); count.push(tiers(h).length); }
    expect(count).toEqual([2, 2, 3, 3, 4, 4, 5, 5, 6]);
    expect([6, 7, 9].map((l) => tierAt(db.classes.get('cls.trickster'), l))).toEqual([1, 2, 2]);
  });
  const lurk = (cls: string, rows = ['PwE.....']): Table => board2(rows, { P: pc(cls, [], {}, [], 1, [0, 0, 0, 0]), E: other() }).start('P');
  it('cls.trickster.practised-vanishing (3093): Hide distance 0", so Cover is enough at any distance', () => {
    expect(lurk('cls.fighter').no('hide')).toBeTruthy();
    const t = lurk('cls.trickster');
    t.act('hide');
    expect(cnd(t, 'P', 'hidden')).toBe(true);
    // Every other requirement stands: no Cover, no Hidden.
    expect(lurk('cls.trickster', ['P.E.....']).no('hide')).toBeTruthy();
  });
  it('cls.trickster.practised-vanishing (3093): no Hide while Engaged, and Hidden is lost on becoming Engaged', () => {
    expect(lurk('cls.trickster', ['PE......']).no('hide')).toMatch(/Engaged/);
    const t = lurk('cls.trickster');
    t.act('hide').end().start('E').move(1, 1);
    expect(cnd(t, 'P', 'hidden')).toBe(false);
  });
  it('pkg.trickster.a (3097): Elven Rapier, Leather Coat, and Bandages', () => {
    expect(pack('pkg.trickster.a')).toEqual([['1 wpn.rapier', '1 arm.leather-coat', '1 gear.bandages'], 0]);
    expect(db.packages.get('pkg.trickster.a').items.map((i) => i.qual)).toEqual(['qual.w.elven', undefined, undefined]);
    expect(build('pkg.trickster.a').hero.items.find((i) => i.e === 'wpn.rapier')!.qual).toEqual(['qual.w.elven']);
  });
  it('pkg.trickster.b (3098): Shortbow, Elven Dagger, Gambeson, and Caltrops', () => {
    expect(pack('pkg.trickster.b')).toEqual([['1 wpn.shortbow', '1 wpn.dagger', '1 arm.gambeson', '1 gear.caltrops'], 0]);
    expect(db.packages.get('pkg.trickster.b').items[1].qual).toBe('qual.w.elven');
    expect(build('pkg.trickster.b').hero.items.find((i) => i.e === 'wpn.dagger')!.qual).toEqual(['qual.w.elven']);
  });
  it('pkg.trickster.c (3099): Elven Dagger, Leather Coat, Lockpicks, 3 Elven Throwing Knives, Smokestick, Caltrops, and 2c', () => {
    expect(pack('pkg.trickster.c')).toEqual([['1 wpn.dagger', '1 arm.leather-coat', '1 gear.lockpicks', '3 wpn.throwing-knives', '1 pot.t1.smokestick', '1 gear.caltrops'], 2]);
    const items = db.packages.get('pkg.trickster.c').items;
    expect([items[0].qual, items[3].qual]).toEqual(['qual.w.elven', 'qual.w.elven']);
    expect(build('pkg.trickster.c').hero.items.find((i) => i.e === 'wpn.throwing-knives')!.q).toBe(3);
  });
});

describe('the Trickster talents', () => {
  beforeAll(plainPowers);
  const GAMBIT = act('arcane-gambit', 'gambit');
  it('tal.trickster.arcane-gambit (3103): 1 AP, 1 NRG, a melee attack with Advantage on its base die, then Shift 2" and Hidden', () => {
    const t = halt(board2(['PE......'], { P: trk(['arcane-gambit']), E: other({ ap: 0 }) }).start('P'));
    t.dice([4, 1], [4, 3]).act(GAMBIT, 'E');
    // The better die, 3, and DEX 3.
    expect([t.u('E').hp, t.u('P').ap, t.u('P').nrg, t.left]).toEqual([14, 2, 8, 0]);
    expect(t.ask?.ctx).toMatchObject({ mode: 'shift', max: 4 });
    t.shift(0, 1);
    expect([where(t, 'P'), cnd(t, 'P', 'hidden')]).toEqual([[0, 1], false]);
  });
  it('tal.trickster.arcane-gambit (3103): Hidden where the conditions are met, and nothing without damage', () => {
    const u = halt(board2(['PE......', '.w......'], { P: trk(['arcane-gambit']), E: other({ ap: 0 }) }).start('P'));
    u.dice([4, 1], [4, 3]).act(GAMBIT, 'E');
    slip(u, [0, 1], [0, 2]);
    expect([where(u, 'P'), cnd(u, 'P', 'hidden')]).toEqual([[0, 2], true]);
    const armoured = halt(board2(['PE......'], { P: trk(['arcane-gambit']), E: other({ av: 30, ap: 0 }) }).start('P'));
    armoured.dice([4, 1], [4, 3]).act(GAMBIT, 'E');
    expect([armoured.u('E').hp, armoured.ask?.domain]).toEqual([20, 'act']);
    const far = board2(['P.E.....'], { P: trk(['arcane-gambit']), E: other() }).start('P');
    expect(far.no(GAMBIT, 'E')).toBeTruthy();
  });
  it('tal.trickster.sleight-of-spell (3104): the first Trickster Cantrip of each of their activations costs 0 AP', () => {
    const t = board2(['P..E....'], { P: trk(['sleight-of-spell'], {}, [SMOKE, TWIN]), E: other() }).start('P');
    t.dice([20, 15]).act(`power:${SMOKE}`, [1, 0]);
    expect(t.u('P').ap).toBe(3);
    t.dice([20, 15]).act(`power:${SMOKE}`, [1, 0]);
    expect(t.u('P').ap).toBe(2);
    t.end().round().start('P').dice([20, 15]).act(`power:${SMOKE}`, [1, 0]);
    expect(t.u('P').ap).toBe(3);
  });
  it('tal.trickster.sleight-of-spell (3104): a spell is no Cantrip, and a failed casting is the use all the same', () => {
    const t = board2(['P..E....'], { P: trk(['sleight-of-spell'], {}, [SMOKE, ARC]), E: other() }).start('P');
    t.dice([20, 15], [6, 2]).act(`power:${ARC}`, 'E');
    expect(t.u('P').ap).toBe(1);
    t.dice([20, 2]).act(`power:${SMOKE}`, [1, 0]);
    expect(t.u('P').ap).toBe(1);
    t.dice([20, 15]).act(`power:${SMOKE}`, [1, 0]);
    expect(t.u('P').ap).toBe(0);
  });
  const SAM = 'Smoke and Mirrors';
  const duellist = (): Who => pc('cls.fighter', [], { side: 1 }, [], 1, [3, 0, 0, 0], [{ e: 'wpn.dagger', q: 1 }]);
  it('tal.trickster.smoke-and-mirrors (3105): after a successful Dodge, Shift 2", once per round', () => {
    const t = halt(board2(['PE......'], { P: trk(['smoke-and-mirrors']), E: duellist() }).start('E'));
    t.dice([4, 2], [20, 18]).act('attack:0', 'P');
    yes(t, 'react.dodge');
    yes(t, SAM);
    expect(t.ask?.ctx).toMatchObject({ mode: 'shift', max: 4 });
    t.shift(0, 1);
    expect([where(t, 'P'), t.u('P').hp, t.left]).toEqual([[0, 1], 20, 0]);
    t.u('P').ap = 3;
    t.set((s) => { s.units[t.id('P')].sq = 0; });
    t.dice([4, 2], [20, 18]).act('attack:0', 'P');
    yes(t, 'react.dodge');
    expect([t.ask?.domain, t.left, where(t, 'P')]).toEqual(['act', 0, [0, 0]]);
  });
  it('tal.trickster.smoke-and-mirrors (3105): nothing after a failed Dodge, or a failed casting', () => {
    const t = halt(board2(['PE......'], { P: trk(['smoke-and-mirrors']), E: duellist() }).start('E'));
    t.dice([4, 2], [20, 2]).act('attack:0', 'P');
    yes(t, 'react.dodge');
    expect([t.ask?.domain, t.u('P').hp]).toEqual(['act', 18]);
    const c = halt(board2(['P..E....'], { P: trk(['smoke-and-mirrors'], {}, [ARC]), E: other({ ap: 0 }) }).start('P'));
    c.dice([20, 2]).act(`power:${ARC}`, 'E');
    expect(c.ask?.domain).toBe('act');
  });
  it('tal.trickster.smoke-and-mirrors (3105): after a casting, a Cantrip too, then Hidden where they can, and declining spends nothing', () => {
    const t = halt(board2(['P..E....', '.w......'], { P: trk(['smoke-and-mirrors'], {}, [ARC, SMOKE]), E: other({ ap: 0 }) }).start('P'));
    t.dice([20, 15], [6, 2]).act(`power:${ARC}`, 'E');
    expect(t.ask!.title + t.ask!.options.map((o) => o.label).join()).toContain(SAM);
    t.answer(t.ask!.options.at(-1)!.id);
    expect(t.ask?.domain).toBe('act');
    t.dice([20, 15]).act(`power:${SMOKE}`, [0, 4]);
    yes(t, SAM);
    expect(t.ask?.ctx).toMatchObject({ mode: 'shift', max: 4 });
    slip(t, [0, 1], [0, 2]);
    expect([where(t, 'P'), cnd(t, 'P', 'hidden'), t.left]).toEqual([[0, 2], true, 0]);
  });
  const thief = (e: Partial<Who> = {}): Table => halt(board2(['PE......'], { P: trk(['spellthief'], { nrg: 2 }), E: pc('cls.psion', [], { side: 1, ap: 0, ...e }, [], 1, [0, 0, 0, 0]) }).start('P'));
  it('tal.trickster.spellthief (3106): melee damage gives 1 NRG and a Shift of 2", and takes 1 NRG, once per round', () => {
    const t = thief({ nrg: 3 });
    const max = maxNrg(t.s, t.u('P'));
    expect(max).toBeGreaterThan(2);
    t.dice([4, 2]).act('attack:0', 'E').answer('yes'); // RC532 3169: "you may gain 1 NRG and Shift 2"".
    expect([t.u('P').nrg, t.u('E').nrg, t.ask?.ctx.mode]).toEqual([3, 2, 'shift']);
    t.answer('no');
    t.dice([4, 2]).act('attack:0', 'E');
    expect([t.u('P').nrg, t.u('E').nrg, t.ask?.ctx.mode]).toEqual([3, 2, undefined]);
  });
  it('tal.trickster.spellthief (3106): an enemy without NRG stays at 0, and no damage or a ranged attack gives nothing', () => {
    const t = thief({ nrg: 0 });
    t.dice([4, 2]).act('attack:0', 'E').answer('yes'); // RC532 3169: "you may gain 1 NRG and Shift 2"".
    expect([t.u('P').nrg, t.u('E').nrg]).toEqual([3, 0]);
    const armoured = thief({ av: 30, nrg: 3 });
    armoured.dice([4, 2]).act('attack:0', 'E');
    expect([armoured.u('P').nrg, armoured.u('E').nrg]).toEqual([2, 3]);
    const bow = board2(['P...E...'], { P: trk(['spellthief'], { nrg: 2 }, [], [{ e: 'wpn.shortbow', q: 1 }]), E: pc('cls.psion', [], { side: 1, nrg: 3, ap: 0 }, [], 1, [0, 0, 0, 0]) }).start('P');
    bow.dice([6, 2]).act('attack:0', 'E');
    expect([bow.u('P').nrg, bow.u('E').nrg, bow.u('E').hp < maxHp(bow.s, bow.u('E'))]).toEqual([2, 3, true]);
  });
  const BLINK = act('blink-step', 'blink');
  it('tal.trickster.blink-step (3110): 0 AP and 1 NRG, teleport up to 6", once per round', () => {
    const t = board2(['P....E..........'], { P: trk(['blink-step']), E: other() }).start('P');
    expect(t.no(BLINK, [7, 0])).toBeTruthy();
    expect(t.no(BLINK, [5, 0])).toBeTruthy();
    t.act(BLINK, [6, 0]);
    expect([where(t, 'P'), t.u('P').ap, t.u('P').nrg, cnd(t, 'P', 'hidden')]).toEqual([[6, 0], 3, 8, false]);
    expect(t.no(BLINK, [6, 1])).toBeTruthy();
    expect(t.end().round().start('P').no(BLINK, [6, 1])).toBeNull();
  });
  it('tal.trickster.blink-step (3110): arriving behind Cover makes them Hidden', () => {
    const t = board2(['P....E..', '........', '....w...'], { P: trk(['blink-step']), E: other() }).start('P');
    t.act(BLINK, [3, 3]);
    expect(cnd(t, 'P', 'hidden')).toBe(true);
  });
  const DAZ = 'Dazzle Strike';
  const dazzle = (e: Partial<Who> = {}): Table => halt(board2(['P..E....'], { P: trk(['dazzle-strike'], {}, [SMOKE, TWIN]), E: pc('cls.fighter', [], { side: 1, ...e }, [], 1, [0, 3, 0, 0], [{ e: 'wpn.longsword', q: 1 }]) }).start('P'));
  /** Answers whatever else is asked of the attacker, and counts what is asked of the other side. */
  const finishStrike = (t: Table): number => {
    let theirs = 0;
    for (let n = 0; n < 6 && t.ask && t.ask.domain !== 'act'; n++) { if (t.ask.side === 1) theirs++; t.answer(t.ask.options.some((o) => o.id === 'no') ? 'no' : t.ask.options[0].id); }
    return theirs;
  };
  it('tal.trickster.dazzle-strike (3111): 1 AP after a casting, Shift 2" and a melee attack that no Reaction answers, once an activation', () => {
    const t = dazzle({ av: 1 });
    t.dice([20, 15]).act(`power:${SMOKE}`, [0, 4]);
    yes(t, DAZ);
    expect(t.ask?.ctx).toMatchObject({ mode: 'shift', max: 4 });
    slip(t.dice([4, 3]), [1, 0], [2, 0]);
    const theirs = finishStrike(t);
    // 3 and DEX 3, less 1 AV. No Dodge and no Parry was offered.
    expect([where(t, 'P'), t.u('E').hp, t.u('E').ap, t.u('P').ap, t.left, theirs]).toEqual([[2, 0], 15, 3, 1, 0, 0]);
    t.dice([20, 15]).act(`power:${SMOKE}`, [0, 4]);
    expect([t.u('P').ap, t.ask?.ctx.mode]).toEqual([0, undefined]);
  });
  it('tal.trickster.dazzle-strike (3111): not after a failed casting, and declining spends neither the AP nor the use', () => {
    const t = dazzle();
    t.dice([20, 2]).act(`power:${SMOKE}`, [0, 4]);
    expect([t.u('P').ap, t.ask?.domain]).toEqual([2, 'act']);
    const u = dazzle();
    u.dice([20, 15]).act(`power:${SMOKE}`, [0, 4]);
    u.answer(u.ask!.options.at(-1)!.id);
    expect(u.u('P').ap).toBe(2);
    u.dice([20, 15]).act(`power:${SMOKE}`, [0, 4]);
    yes(u, DAZ);
    expect(u.u('P').ap).toBe(0);
  });
  const DBL = 'False Double';
  const duel = (p: Partial<Who> = {}): Table => halt(board2(['PE......'], { P: trk(['false-double'], p), E: pc('cls.fighter', [], { side: 1 }, [TWIN, TRIP, BIGP], 1, [3, 0, 3, 0], [ELVEN]) }).start('E'));
  it('tal.trickster.false-double (3112): 1 AP and 2 NRG, no damage from a weapon attack, then Shift 2", once per round', () => {
    const t = duel();
    t.dice([4, 3]).act('attack:0', 'P');
    yes(t, DBL);
    expect([t.u('P').hp, t.u('P').ap, t.u('P').nrg]).toEqual([20, 2, 7]);
    expect(t.ask?.ctx).toMatchObject({ mode: 'shift', max: 4 });
    t.shift(0, 1);
    expect(where(t, 'P')).toEqual([0, 1]);
    t.set((s) => { s.units[t.id('P')].sq = 0; });
    t.dice([4, 3]).act('attack:0', 'P');
    expect(t.ask!.options.some((o) => o.label.includes(DBL))).toBe(false);
    t.answer('no');
    expect([t.u('P').hp, t.u('P').nrg, t.ask?.domain]).toEqual([17, 7, 'act']);
  });
  it('tal.trickster.false-double (3112): no damage from a harmful Power, and the Shift also after one that deals none', () => {
    const t = duel();
    t.dice([20, 15], [6, 5], [6, 4]).act(`power:${BIGP}`, 'P');
    yes(t, DBL);
    expect([t.u('P').hp, t.u('P').nrg, t.ask?.ctx.mode]).toEqual([20, 7, 'shift']);
    const u = duel();
    u.dice([20, 15]).act(`power:${TRIP}`, 'P');
    yes(u, DBL);
    expect([u.u('P').nrg, u.ask?.ctx.mode]).toEqual([7, 'shift']);
  });
  it('tal.trickster.false-double (3112): not without 2 NRG', () => {
    const t = duel({ nrg: 1 });
    t.dice([4, 3]).act('attack:0', 'P');
    expect(t.ask!.options.some((o) => o.label.includes(DBL))).toBe(false);
  });
  const HEX = 'Hexed Blade';
  const hex = (e: Partial<Who> = {}): Table => board2(['PE......'], { P: trk(['hexed-blade']), E: other({ ap: 0, ...e }) }).start('P');
  it('tal.trickster.hexed-blade (3113): 3 more arcane damage and Silenced, once during each activation', () => {
    const t = hex();
    t.say(HEX).dice([4, 2]).act('attack:0', 'E');
    expect([t.u('E').hp, cnd(t, 'E', 'silenced')]).toEqual([20 - 5 - 3, true]);
    t.set((s) => { s.units[t.id('E')].cond = []; });
    t.say(HEX).dice([4, 2], [4, 2]).act('attack:0', 'E');
    expect(cnd(t, 'E', 'silenced')).toBe(false);
  });
  it('tal.trickster.hexed-blade (3113): AV takes from the weapon and not from the arcane 3, and no damage means no Silence', () => {
    const t = hex({ av: 2 });
    t.say(HEX).dice([4, 2]).act('attack:0', 'E');
    expect([t.u('E').hp, cnd(t, 'E', 'silenced')]).toEqual([20 - 3 - 3, true]);
    C.addRule('fx.test.arcaneward', 'fx.test.arcaneward', { name: 'Arcane Ward', mods: [{ q: 'immune', v: 'arcane' }] });
    const u = hex({ av: 30, rules: ['fx.test.arcaneward'] });
    u.say(HEX).dice([4, 2]).act('attack:0', 'E');
    expect([u.u('E').hp, cnd(u, 'E', 'silenced'), u.left]).toEqual([20, false, 0]);
  });
  it('tal.trickster.hexed-blade (3113): not on a Total Miss, not at range, and declining keeps the use', () => {
    const miss = hex();
    miss.say(HEX).dice([4, 1]).act('attack:0', 'E');
    expect([miss.u('E').hp, cnd(miss, 'E', 'silenced'), miss.asked.some((q) => q.options.some((o) => o.label.includes(HEX)))]).toEqual([20, false, false]);
    const bow = board2(['P...E...'], { P: trk(['hexed-blade'], {}, [], [{ e: 'wpn.shortbow', q: 1 }]), E: other({ ap: 0 }) }).start('P');
    bow.say(HEX).dice([6, 2]).act('attack:0', 'E');
    expect([cnd(bow, 'E', 'silenced'), bow.asked.some((q) => q.options.some((o) => o.label.includes(HEX)))]).toEqual([false, false]);
    const t = hex();
    t.dice([4, 2]).act('attack:0', 'E');
    expect([t.u('E').hp, cnd(t, 'E', 'silenced')]).toEqual([15, false]);
    t.say(HEX).dice([4, 2], [4, 2]).act('attack:0', 'E');
    expect(cnd(t, 'E', 'silenced')).toBe(true);
  });
  const deceive = (rows = ['P..E....'], p: Partial<Who> = {}): Table => board2(rows, { P: trk(['ascendant-deception'], p, [ARC, 'pow.arcane.arcane-mark', SHARD]), E: other({ ap: 0 }) }).start('P');
  it('tal.trickster.ascendant-deception (3117): the first spell of Tier 1 or higher costs 1 AP less and is cast with Advantage', () => {
    const t = deceive();
    t.dice([20, 2], [20, 15], [6, 2]).act(`power:${ARC}`, 'E');
    expect([t.u('E').hp, t.u('P').ap, t.left]).toEqual([18, 2, 0]);
    // The second is as printed: 2 AP, and one d20.
    t.dice([20, 2]).act(`power:${ARC}`, 'E');
    expect([t.u('P').ap, t.left]).toEqual([0, 0]);
    t.end().round().start('P').dice([20, 2], [20, 15], [6, 2]).act(`power:${ARC}`, 'E');
    expect([t.u('P').ap, t.left]).toEqual([2, 0]);
  });
  it('tal.trickster.ascendant-deception (3117): never below 1 AP, and a Cantrip is not of Tier 1', () => {
    C.powers.delete('pow.arcane.arcane-mark');
    C.addPower('pow.arcane.arcane-mark', { id: 'pow.arcane.arcane-mark', target: [{ t: 'unit', who: 'enemy', range: 24 }], do: [{ op: 'damage', to: 't0', roll: '1d6', type: 'arcane' }] } as never);
    const t = deceive(['PE......']);
    t.dice([20, 15], [6, 2]).act(`power:${SHARD}`, 'E');
    expect([t.u('P').ap, t.left]).toEqual([2, 0]);
    if (t.ask?.ctx.mode === 'shift') t.shift(0, 0);
    t.dice([20, 2], [20, 15], [6, 2]).act('power:pow.arcane.arcane-mark', 'E');
    expect([t.u('P').ap, t.left]).toEqual([1, 0]);
  });
  it('tal.trickster.ascendant-deception (3117): casting it does not break Hidden, and the next does', () => {
    // Behind a low wall, so that it is the casting alone that could reveal them. The wall covers E as well.
    const t = deceive(['PwE.....'], { hidden: true });
    t.dice([20, 15], [6, 2]).act(`power:${ARC}`, 'E');
    expect([cnd(t, 'P', 'hidden'), t.u('E').hp, t.left]).toEqual([true, 18, 0]);
    t.u('P').ap = 3;
    t.dice([20, 15], [20, 15], [6, 2]).act(`power:${ARC}`, 'E');
    expect([cnd(t, 'P', 'hidden'), t.left]).toEqual([false, 0]);
  });
  const mis = (e: Partial<Who> = {}, p: Partial<Who> = {}, items: Item[] = [ELVEN], rows = ['PE......']): Table => board2(rows, { P: trk(['fatal-misdirection'], p, [], items), E: other({ ap: 0, ...e }) }).start('P');
  it('tal.trickster.fatal-misdirection (3118): against one who cannot see them, 1d6 more, which does not explode, and no AV', () => {
    const t = mis({ av: 3 }, { hidden: true });
    t.dice([4, 2], [4, 1], [6, 6]).act('attack:0', 'E');
    // The better die, 2, and DEX 3, and 6, past 3 AV.
    expect([t.u('E').hp, t.left]).toEqual([20 - 11, 0]);
    // Only the first such attack of the activation.
    t.set((s) => { s.units[t.id('P')].cond.push({ c: 'hidden' } as never); });
    t.dice([4, 2], [4, 1]).act('attack:0', 'E');
    expect([t.u('E').hp, t.left]).toEqual([9 - 2, 0]);
  });
  it('tal.trickster.fatal-misdirection (3118): one who can see them takes no more, and keeps the AV, until the first attack on one who cannot', () => {
    const t = mis({ av: 3 });
    t.dice([4, 2]).act('attack:0', 'E');
    expect([t.u('E').hp, t.left]).toEqual([18, 0]);
    t.set((s) => { s.units[t.id('P')].cond.push({ c: 'hidden' } as never); });
    t.dice([4, 2], [4, 1], [6, 1]).act('attack:0', 'E');
    expect([t.u('E').hp, t.left]).toEqual([12, 0]);
  });
  it('tal.trickster.fatal-misdirection (3118): a Blinded enemy beyond 2" cannot see them, and the die is of the primary type', () => {
    const bow = [{ e: 'wpn.shortbow', q: 1 }];
    const near = mis({ cond: { blinded: true } }, {}, bow, ['P.E.....']);
    near.dice([6, 2]).act('attack:0', 'E');
    expect(near.left).toBe(0);
    const far = mis({ cond: { blinded: true } }, {}, bow, ['P....E..']);
    far.dice([6, 2], [6, 4]).act('attack:0', 'E');
    expect([far.left, far.u('E').hp < near.u('E').hp]).toEqual([0, true]);
    C.addRule('fx.test.pierceproof', 'fx.test.pierceproof', { name: 'Pierceproof', mods: [{ q: 'immune', v: 'piercing' }] });
    const proof = mis({ rules: ['fx.test.pierceproof'] }, { hidden: true });
    proof.dice([4, 2], [4, 1], [6, 4]).act('attack:0', 'E');
    expect([proof.u('E').hp, proof.left]).toEqual([20, 0]);
  });
  const ghost = (talents: string[], rows = ['P..E....'], p: Partial<Who> = {}): Table => board2(rows, { P: trk(talents, { hidden: true, ...p }, [SHARD, TRIP, TWIN, SMOKE], [ELVEN]), E: other({ ap: 3 }) }).start('P');
  it('tal.trickster.phantom (3119): a Trickster Cantrip does not break Hidden, and a spell of Tier 1 does', () => {
    for (const talents of [[], ['phantom']]) {
      const t = ghost(talents, ['PwE.....']);
      t.dice([20, 15]).act(`power:${TRIP}`, 'E');
      expect([cnd(t, 'E', 'prone'), cnd(t, 'P', 'hidden'), t.left], String(talents)).toEqual([true, talents.length > 0, 0]);
    }
    const t = ghost(['phantom']);
    t.dice([20, 15], [6, 2], [6, 1]).act(`power:${TWIN}`, 'E');
    expect(cnd(t, 'P', 'hidden')).toBe(false);
  });
  it('tal.trickster.phantom (3119): losing Cover does not break Hidden', () => {
    for (const talents of [[], ['phantom']]) {
      const t = ghost(talents);
      t.move(1, 2);
      expect(cnd(t, 'P', 'hidden'), String(talents)).toBe(talents.length > 0);
    }
    const t = ghost(['phantom']);
    t.move(2, 0);
    expect(cnd(t, 'P', 'hidden')).toBe(false);
  });
  it('tal.trickster.phantom (3119): while Hidden, enemies cannot use Reactions against their weapon attacks', () => {
    const asked = (talents: string[], hidden: boolean): boolean => {
      const t = ghost(talents, ['PE......'], { hidden });
      t.free().act('attack:0', 'E');
      return t.asked.some((q) => q.side === 1 && q.options.some((o) => o.id.includes('react.dodge')));
    };
    expect([asked([], true), asked(['phantom'], true), asked(['phantom'], false)]).toEqual([true, false, true]);
  });
});

describe('Psion and Trickster: the edges of each clause', () => {
  beforeAll(plainPowers);
  /** Declines whatever is still asked, and counts what of it was asked of a side and names this. */
  const rest = (t: Table, side: number, what = ''): number => {
    let n = 0;
    for (let i = 0; i < 8 && t.ask && t.ask.domain !== 'act'; i++) { if (t.ask.side === side && t.ask.options.some((o) => o.id !== 'no' && (o.label + o.id).includes(what))) n++; t.answer(t.ask.options.some((o) => o.id === 'no') ? 'no' : t.ask.options[0].id); }
    return n;
  };
  const twice = (): void => { C.powers.delete('pow.psychic.reality-pin'); C.addPower('pow.psychic.reality-pin', { id: 'pow.psychic.reality-pin', target: [{ t: 'unit', who: 'any', range: 24 }], do: [{ op: 'damage', to: 't0', roll: '1d6', type: 'psychic' }, { op: 'damage', to: 't0', roll: '1d6', type: 'psychic' }] } as never); };
  it('tal.psion.mind-spear (3066): +3 once to a combatant, when a Power rolls twice for them (R-77)', () => {
    twice();
    const t = board2(['P.A.....'], { P: psion(['mind-spear'], {}, ['pow.psychic.reality-pin']), A: other({ ap: 0 }) }).start('P');
    t.dice([20, 15], [6, 2], [6, 1]).act('power:pow.psychic.reality-pin', 'A');
    expect([t.u('A').hp, t.left]).toEqual([20 - 5 - 1, 0]);
  });
  it('tal.psion.thoughtstep (3067): never onto a space that is taken', () => {
    const t = board2(['P..A....'], { P: psion(['thoughtstep']), A: other() }).start('P');
    expect(t.no(`ability:${PSY('thoughtstep')}#act.blink`, [3, 0])).toBeTruthy();
  });
  it('tal.psion.psychic-echo (3071): a Technique is a Psychic Ability, only an enemy is chosen, and no other bonus joins the damage', () => {
    // Under Caster Supremacy Mind Needle rolls two dice.
    const t = board2(['P.A.....', '..F.....', '....B...'], { P: psion(['psychic-echo', 'mind-spear'], {}, [NEEDLE]), A: other({ ap: 0 }), F: { plain: [0, 0, 0, 0], side: 0 }, B: other({ ap: 0 }) }).start('P').say('yes', 'yes', 'yes');
    t.dice([20, 15], [6, 2], [6, 1], [6, 2]).act(`power:${NEEDLE}`, 'A');
    // A: 3 and Mind Spear 3. B: 2 and INT 3, without Mind Spear.
    expect([t.u('A').hp, t.u('F').hp, t.u('B').hp, t.left]).toEqual([14, 20, 15, 0]);
  });
  it('tal.psion.psychic-echo (3071): a Hidden enemy may be chosen, because no LOS is needed (owner, D-305)', () => {
    const t = board2(['P.A.....', '..B.....'], { P: psion(['psychic-echo'], {}, [TWIN]), A: other({ ap: 0 }), B: other({ ap: 0, hidden: true }) }).start('P').say('yes', 'yes', 'yes');
    t.dice([20, 15], [6, 2], [6, 2]).act(`power:${TWIN}`, 'A');
    expect([t.u('B').hp < 20, t.left]).toEqual([true, 0]);
  });
  it('tal.psion.iron-mind (3073): no Advantage against the shove of an ally', () => {
    C.addRule('fx.test.jostle', 'fx.test.jostle', { name: 'Jostle', acts: [{ id: 'go', cost: {}, target: [{ t: 'unit', who: 'ally', range: 6 }], do: [{ op: 'check', who: 't0', ab: 'STR', fail: [{ op: 'push', to: 'tgt', d: 2 }] }] }] });
    const t = board2(['F..P....'], { F: { plain: [0, 0, 0, 0], side: 0, rules: ['fx.test.jostle'] }, P: psion(['iron-mind']) }).start('F');
    t.dice([20, 2]).act('ability:fx.test.jostle#act.go', 'P');
    expect([where(t, 'P'), t.left]).toEqual([[5, 0], 0]);
  });
  it('tal.psion.force-blast (3074): a Push that moves nobody deals nothing', () => {
    // E stands in a corner, walled in on every side that is away from P.
    const t = board2(['E..P....', '##......'], { P: psion(['force-blast'], {}, [KPUSH]), E: other({ ap: 0 }) }).start('P');
    t.stop = true;
    t.dice([20, 15]).act(`power:${KPUSH}`, 'E');
    rest(t, 0);
    expect([where(t, 'E'), t.u('E').hp, t.u('E').cond.some((c) => c.c === 'stunned'), t.left]).toEqual([[0, 0], 20, false, 0]);
  });
  it('tal.psion.psychic-overload (3078): no offer without 1 NRG left, or for a Power of another tradition', () => {
    const asked = (power: string, nrg: number): boolean => {
      const t = board2(['P.A.....'], { P: psion(['psychic-overload'], { nrg }, [TWIN, ARC]), A: other({ ap: 0 }) }).start('P');
      t.stop = true;
      t.dice([20, 15], [6, 2]).act(`power:${power}`, 'A');
      return !!t.ask?.options.some((o) => o.label.includes('Psychic Overload'));
    };
    expect([asked(TWIN, 9), asked(TWIN, db.powers.get(TWIN).nrg), asked(ARC, 9)]).toEqual([true, false, false]);
  });
  it('tal.psion.master-telekinetic (3079): a Pull too, and never the Slide of Ego Lash, which is no Psychic Ability', () => {
    const t = board2(['P........E......'], { P: psion(['master-telekinetic'], {}, [PULL]), E: other({ ap: 0 }) }).start('P');
    t.say('West, 7"').dice([20, 15]).act(`power:${PULL}`, 'E');
    expect(where(t, 'E')).toEqual([2, 0]);
    const l = board2(['P..E....'], { P: psion(['master-telekinetic', 'ego-lash']), E: other({ ap: 0 }) }).start('P');
    l.say('East, 6"').dice([20, 2]).act(`ability:${PSY('ego-lash')}#act.lash`, 'E');
    expect(where(l, 'E')).toEqual([3, 0]);
  });
  const SAM = 'Smoke and Mirrors';
  it('tal.trickster.smoke-and-mirrors (3105): one use a round for the casting and the Dodge together', () => {
    const t = halt(board2(['PE......'], { P: trk(['smoke-and-mirrors'], {}, [TRIP]), E: pc('cls.fighter', [], { side: 1 }, [], 1, [3, 0, 0, 0], [{ e: 'wpn.dagger', q: 1 }]) }).start('P'));
    t.dice([20, 15]).act(`power:${TRIP}`, 'E');
    t.answer('no');
    yes(t, SAM);
    t.answer('no');
    t.end().start('E');
    t.dice([4, 2], [20, 18]).act('attack:0', 'P');
    yes(t, 'react.dodge');
    expect([t.ask?.domain, t.u('P').hp, t.left]).toEqual(['act', 20, 0]);
  });
  it('tal.trickster.blink-step (3110): never onto a space that is taken', () => {
    const t = board2(['P..E....'], { P: trk(['blink-step']), E: other() }).start('P');
    expect(t.no(act('blink-step', 'blink'), [3, 0])).toBeTruthy();
  });
  it('tal.trickster.dazzle-strike (3111): once during each activation, and no Reaction reduces the damage', () => {
    const t = halt(board2(['PE......'], { P: trk(['dazzle-strike'], {}, [SMOKE]), E: trk(['false-double'], { side: 1 }) }).start('P'));
    t.dice([20, 15]).act(`power:${SMOKE}`, [0, 4]);
    yes(t, 'Dazzle Strike');
    t.dice([4, 2]).answer('no');
    const theirs = rest(t, 1);
    expect([t.u('E').hp < maxHp(t.s, t.u('E')), t.u('E').nrg, theirs, t.left]).toEqual([true, 9, 0, 0]);
    t.u('P').ap = 3;
    t.dice([20, 15]).act(`power:${SMOKE}`, [0, 4]);
    expect([t.ask?.domain, t.u('P').ap]).toEqual(['act', 2]);
  });
  it('tal.trickster.dazzle-strike (3111): not after a spell cast as a Reaction in the activation of another (R-65), and no Advantage there either (3117)', () => {
    const t = halt(board2(['PE......'], { P: trk(['dazzle-strike', 'ascendant-deception'], {}, ['pow.arcane.spell-shield']), E: pc('cls.fighter', [], { side: 1 }, [], 1, [3, 0, 0, 0], [{ e: 'wpn.dagger', q: 1 }]) }).start('E'));
    t.dice([20, 15], [4, 3]).act('attack:0', 'P');
    yes(t, 'spell-shield');
    t.dice([8, 2], [6, 2], [4, 2]);
    expect(rest(t, 0, 'Dazzle')).toBe(0);
    expect(t.evs('check')[0].adv).toEqual([]);
  });
  it('tal.trickster.false-double (3112): a Monster attacks with a weapon attack too (R-131)', () => {
    const t = halt(board2(['PE......'], { P: trk(['false-double']), E: { m: 'mon.orc' } }));
    t.start('E');
    for (let n = 0; n < 6 && t.ask && !t.ask.options.some((o) => o.label.includes('False Double')); n++) t.answer(t.ask.options.some((o) => o.id === 'no') ? 'no' : t.ask.options[0].id);
    const hp = t.u('P').hp;
    yes(t, 'False Double');
    rest(t, 1);
    expect([t.u('P').hp, t.u('P').nrg]).toEqual([hp, 7]);
  });
  const blast = (): void => { C.powers.delete('pow.psychic.reality-pin'); C.addPower('pow.psychic.reality-pin', { id: 'pow.psychic.reality-pin', target: [{ t: 'area', shape: { burst: 2 }, range: 24, hits: 'enemy' }], do: [{ op: 'damage', to: 'area', roll: '2d6', type: 'psychic' }] } as never); };
  const under = (talent: string): Table => halt(board2(['P...E...'], { P: talent.startsWith('tal.psion') ? pc('cls.psion', [talent], {}, []) : pc('cls.trickster', [talent], {}, [], 1), E: pc('cls.psion', [], { side: 1 }, ['pow.psychic.reality-pin'], 1, [0, 0, 3, 0]) }).start('E'));
  it('tal.trickster.false-double (3112): one who is merely inside an area is not targeted (R-191)', () => {
    blast();
    const u = under(TRK('false-double'));
    u.dice([20, 15], [6, 5], [6, 4]).act('power:pow.psychic.reality-pin', { at: [0, 0] });
    expect(rest(u, 0, 'False Double')).toBe(0);
    expect(u.u('P').hp).toBe(maxHp(u.s, u.u('P')) - 9);
  });
  it('tal.psion.mental-shield (3064): an area that would affect them counts', () => {
    blast();
    const u = under(PSY('mental-shield'));
    u.dice([20, 15], [6, 5], [6, 4]).act('power:pow.psychic.reality-pin', { at: [0, 0] });
    yes(u, 'Mental Shield');
    rest(u, 0);
    expect(u.u('P').hp).toBe(maxHp(u.s, u.u('P')) - 3);
  });
  it('tal.trickster.phantom (3119): their Powers can still be answered', () => {
    const t = board2(['P..E....'], { P: trk(['phantom'], { hidden: true }, [ARC]), E: other() }).start('P');
    t.stop = true;
    t.dice([20, 15], [20, 15], [6, 2], [6, 1]).act(`power:${ARC}`, 'E');
    expect(t.ask!.options.some((o) => o.id.includes('react.dodge'))).toBe(true);
  });
});
