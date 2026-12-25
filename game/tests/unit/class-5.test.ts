// The Wizard (3008 to 3042). Expected numbers are worked out by hand from the text.
import { beforeAll, describe, expect, it } from 'vitest';
import { C, ready, table, type Db, type Table, type TableOpts, type Who } from '../kit.ts';
import { maxHp, maxNrg } from '../../src/engine/query.ts';
import { answered, asks, choose, draft, dueRolls, finish, roll, sheet, tierAt, type Draft } from '../../src/setup/create.ts';
import { tier0 } from '../../src/setup/heroes.ts';
import { gainAsks, gainLevel, type Answers } from '../../src/setup/advance.ts';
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
    expect([t.u('A').ap, t.u('A').nrg]).toEqual([9, 8]);
    const { ap } = t.u('A');
    t.dice(d20(8), [6, 2]).act(P(BOLT), 'B');
    expect([ap - t.u('A').ap, last(t).total, lost(t, 'B')]).toEqual([1, 12, 2]);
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
  it('tal.wizard.quick-cast (3035): a spell cast as a Reaction may have the +1 for 1 NRG', () => {
    const ID = 'pow.arcane.spell-shield';
    C.powers.delete(ID);
    C.addPower(ID, { id: ID, react: { on: 'declare', protects: 'self', effect: { k: 'reduce', roll: '4' } }, target: [], do: [] } as never);
    const t = put(['AB'], { A: wiz('quick-cast', { rec: { cls: 'cls.wizard', nrgMax: 9, powers: [ID], talents: [T('quick-cast')] } }), B: foe({ plain: [3, 0, 0, 0], rec: { items: items('wpn.longsword') } }) })
      .start('B').say(ID, 'Quick Cast').dice(d20(8), [10, 5]).act('attack:0', 'A');
    // 8 + 3 + 1 = 12: the ward stands, and 8 damage less 4 is 4. The spell costs 1 NRG, and Quick Cast another.
    expect([t.left, last(t).total, lost(t, 'A'), t.u('A').nrg]).toEqual([0, 12, 4, 7]);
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
