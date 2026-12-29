// The Paladin (2970 to 3004). Expected numbers are worked out by hand from the text.
import { beforeAll, describe, expect, it } from 'vitest';
import { C, ready, table, type Db, type Table, type TableOpts, type Who } from '../kit.ts';
import { addCond, speed } from '../../src/engine/unit.ts';
import { maxHp } from '../../src/engine/query.ts';
import { answered, asks, choose, draft, dueRolls, finish, roll, sheet, tierAt, type Draft } from '../../src/setup/create.ts';
import { tier0 } from '../../src/setup/heroes.ts';
import { gainAsks, gainLevel, type Answers } from '../../src/setup/advance.ts';
import type { HeroRecord } from '../../src/engine/api.ts';

let db: Db;
beforeAll(async () => { db = await ready('class-4'); });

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
const build = (pkg: string) => finish(db, fill(draft('h1', 'Testwick'), { anc: 'anc.human', bg: 'bg.soldier', cls: 'cls.paladin', 'anc.human.versatile': 'STR', pkg }));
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
  it('cls.paladin (2970): Hybrid, the class modifiers, +6 HP, +3 a Level, and SPI casts', () => {
    const k = db.classes.get('cls.paladin');
    expect([k.archetype, k.mods, k.hp, k.hpLevel, k.cast]).toEqual(['Hybrid', [1, -1, 0, 1], 6, 3, 'SPI']);
    const h = build('pkg.paladin.c').hero, a = db.ancestries.get('anc.human');
    expect(h.hpMax).toBe(a.hp + 6);
    const up = gain(h);
    expect([up.lvl, up.hpMax - h.hpMax]).toEqual([2, 3]);
    expect(sheet(db, h).cast).toBe('SPI');
    expect(k.packages).toEqual(['pkg.paladin.a', 'pkg.paladin.b', 'pkg.paladin.c']);
    expect(k.talents).toHaveLength(11);
  });
  it('cls.paladin.tier-0-orisons (2977): all three Tier 0 Orisons, beside the two chosen Prayers', () => {
    const own = tier0(db, 'cls.paladin'), h = build('pkg.paladin.c').hero;
    expect(own).toHaveLength(3);
    expect(own.map((p) => [db.powers.get(p).trad, db.powers.get(p).tier, db.powers.get(p).cls?.includes('cls.paladin')])).toEqual([['divine', 0, true], ['divine', 0, true], ['divine', 0, true]]);
    expect(own.every((p) => h.powers.includes(p))).toBe(true);
    expect([h.powers.length, tiers(h).length]).toEqual([5, 2]);
  });
  it('cls.paladin.starting-divine-prayers (2978): two of Tier 1, one more at Levels 3, 5, 7, and 9, and Tier 2 at Level 7', () => {
    let h = build('pkg.paladin.c').hero;
    expect(tiers(h)).toEqual([1, 1]);
    const count = [2];
    while (h.lvl < 9) { h = gain(h); count.push(tiers(h).length); }
    expect(count).toEqual([2, 2, 3, 3, 4, 4, 5, 5, 6]);
    const k = db.classes.get('cls.paladin');
    expect([1, 6, 7, 10].map((l) => tierAt(k, l))).toEqual([1, 1, 2, 2]);
  });
  const pack = (letter: string): [string[], number] => {
    const k = db.packages.get(`pkg.paladin.${letter}`);
    return [k.items.map((i) => `${i.q} ${i.e}`), k.coins];
  };
  const held = (letter: string): string[] => { const b = build(`pkg.paladin.${letter}`); return [...b.hero.items, ...b.storage].map((i) => i.e); };
  it('pkg.paladin.a (2982): Mace, Targe, and Ring Shirt', () => {
    expect(pack('a')).toEqual([['1 wpn.mace', '1 shd.targe', '1 arm.ring-shirt'], 0]);
    expect(held('a')).toEqual(expect.arrayContaining(['wpn.mace', 'shd.targe', 'arm.ring-shirt']));
  });
  it('pkg.paladin.b (2983): Longsword, Ring Shirt, and a Healer\'s Kit', () => {
    expect(pack('b')).toEqual([['1 wpn.longsword', '1 arm.ring-shirt', '1 gear.healers-kit'], 0]);
    expect(held('b')).toEqual(expect.arrayContaining(['wpn.longsword', 'arm.ring-shirt', 'gear.healers-kit']));
  });
  it('pkg.paladin.c (2984): Quarterstaff, Targe, Gambeson, Holy Water, Bandages, and 3c', () => {
    expect(pack('c')).toEqual([['1 wpn.quarterstaff', '1 shd.targe', '1 arm.gambeson', '1 gear.holy-water', '1 gear.bandages'], 3]);
    expect(held('c')).toEqual(expect.arrayContaining(['wpn.quarterstaff', 'shd.targe', 'arm.gambeson', 'gear.holy-water', 'gear.bandages']));
  });
});

/* ------------------------------------------------------------ the talents */

const BOLT = 'pow.arcane.arcane-bolt';
/** A harmful Power that needs no batch but this one: 1d6 arcane damage to one enemy, and a foe who knows it. */
function caster(): Who {
  C.powers.delete(BOLT);
  C.addPower(BOLT, { id: BOLT, target: [{ t: 'unit', who: 'enemy', range: 12 }], do: [{ op: 'damage', to: 't0', roll: '1d6', type: 'arcane' }] } as never);
  return { plain: [0, 0, 3, 0], side: 1, hp: 60, ap: 9, nrg: 9, rec: { powers: [BOLT], cls: 'cls.wizard', nrgMax: 9 } };
}

const T = (name: string): string => `tal.paladin.${name}`;
const items = (...l: string[]) => l.map((e) => ({ e, q: 1 }));
/** A Paladin with STR 3 and SPI 2, a Longsword (1d10), and one or more Talents. */
const pal = (talent: string | string[], x: Partial<Who> = {}): Who => ({ plain: [3, 0, 0, 2], ap: 9, nrg: 9, ...x, rec: { cls: 'cls.paladin', nrgMax: 9, talents: [talent].flat().map(T), items: items('wpn.longsword'), ...x.rec } });
const hero = (x: Partial<Who> = {}): Who => ({ plain: [3, 0, 0, 0], ap: 9, ...x, rec: { items: items('wpn.longsword'), ...x.rec } });
const foe = (x: Partial<Who> = {}): Who => ({ side: 1, hp: 60, ...hero(x), ...x, ...(x.rec ? { rec: { items: items('wpn.longsword'), ...x.rec } } : {}) });
const put = (rows: string[], who: Record<string, Who>, x: Partial<TableOpts> = {}): Table => table({ rows, who, ...x }).set((s) => { for (const u of s.units) delete u.x?.martial; });
const lost = (t: Table, who: string): number => maxHp(t.s, t.u(who)) - t.u(who).hp;
const offered = (t: Table, name: string): number => t.asked.filter((a) => JSON.stringify(a.options).includes(name)).length;
const x = (t: Table, who: string): number => t.u(who).sq % t.s.map.w;
/** Lines up the squares for the next movement that a rule grants: the engine asks its owner for a path. */
function by(t: Table, ...cells: [number, number][]): Table {
  const k = t as unknown as { reply(q: NonNullable<Table['ask']>): unknown }, old = k.reply.bind(t);
  k.reply = (q) => {
    if (q.domain !== 'path') return old(q);
    k.reply = old;
    const path = cells.map(([a, b]) => [t.sq(a, b), 'w']);
    return { n: q.n, act: (q.ctx as { mode: string }).mode === 'shift' ? { k: 'shift', path } : { k: 'move', mode: 'walk', path } };
  };
  return t;
}
const along = (from: number, to: number): [number, number][] => Array.from({ length: to - from }, (_, i) => [from + i + 1, 0]);
const hit = (n: number): [number, number] => [10, n];

describe('tal.paladin.lay-on-hands', () => {
  it('tal.paladin.lay-on-hands (2988): 1d4 + SPI HP to an adjacent ally or to oneself, for 1 AP and 1 NRG', () => {
    const go = () => put(['AB', '.C', '..', 'D.'], { A: pal('lay-on-hands', { hp: 5 }), B: hero({ hp: 5 }), C: hero({ hp: 5 }), D: hero({ hp: 5 }) }).start('A');
    const t = go().dice([4, 3]).act(`ability:${T('lay-on-hands')}#act.use`, 'B');
    expect([t.u('B').hp, t.u('A').ap, t.u('A').nrg]).toEqual([10, 8, 8]);
    // Diagonally adjacent, and oneself.
    expect([go().dice([4, 1]).act(`ability:${T('lay-on-hands')}#act.use`, 'C').u('C').hp, go().dice([4, 2]).act(`ability:${T('lay-on-hands')}#act.use`, 'A').u('A').hp]).toEqual([8, 9]);
    expect(go().no(`ability:${T('lay-on-hands')}#act.use`, 'D')).toBeTruthy();
  });
  it('tal.paladin.lay-on-hands (2988): a Knocked Out ally comes back, and an enemy is not a target', () => {
    const t = put(['AB', 'C.'], { A: pal('lay-on-hands'), B: hero({ hp: 0, cond: { knockedOut: true } }), C: foe({ hp: 4 }) }).start('A');
    expect(t.no(`ability:${T('lay-on-hands')}#act.use`, 'C')).toBeTruthy();
    t.dice([4, 2]).act(`ability:${T('lay-on-hands')}#act.use`, 'B');
    expect([t.u('B').hp, !!t.u('B').cond.find((c) => c.c === 'knockedOut')]).toEqual([4, false]);
  });
});

describe('tal.paladin.oath-of-protection', () => {
  const go = (rows = ['BA...P'], p: Partial<Who> = {}, b: Partial<Who> = {}) => put(rows, { A: hero({ hp: 20 }), B: foe(b), P: pal('oath-of-protection', p) }).start('B');
  it('tal.paladin.oath-of-protection (2989): takes 1d4 + SPI off the damage against an ally, for 1 AP and 1 NRG', () => {
    const t = go().say('Oath of Protection').dice(hit(5), [4, 3]).act('attack:0', 'A');
    // 5 + 3 STR = 8, less 3 + 2 SPI = 5.
    expect([t.left, lost(t, 'A'), t.u('P').ap, t.u('P').nrg]).toEqual([0, 3, 8, 8]);
  });
  it('tal.paladin.oath-of-protection (2989): the ally must be within 6", and the Paladin is no ally of their own', () => {
    const six = go(['BA.....P']).say('Oath of Protection').dice(hit(5), [4, 1]).act('attack:0', 'A');
    expect(lost(six, 'A')).toBe(5);
    const far = go(['BA......P']).say('Oath of Protection').dice(hit(5)).act('attack:0', 'A');
    expect([offered(far, 'Oath'), lost(far, 'A')]).toEqual([0, 8]);
    const self = go(['BP...A']).say('Oath of Protection').dice(hit(5)).act('attack:0', 'P');
    expect([offered(self, 'Oath'), lost(self, 'P')]).toEqual([0, 8]);
  });
  it('tal.paladin.oath-of-protection (2989): a source that the Paladin cannot see gives no trigger', () => {
    const t = go(['BA...P'], {}, { cond: { hidden: true } }).say('Oath of Protection').dice(hit(5), hit(4)).act('attack:0', 'A');
    expect([offered(t, 'Oath'), lost(t, 'A')]).toEqual([0, 8]);
  });
});

describe('tal.paladin.divine-challenge', () => {
  const C = `ability:${T('divine-challenge')}#act.challenge`;
  const go = (rows = ['A....B....'], b: Partial<Who> = {}) => put(rows, { A: pal('divine-challenge', { spd: 6 }), B: foe({ spd: 6, ...b }) }).start('A');
  it('tal.paladin.divine-challenge (2990): moves up to Speed to the enemy for 1 AP and 2 NRG, and only once a round', () => {
    const t = by(go(), ...along(0, 4)).act(C, 'B');
    expect([x(t, 'A'), t.u('A').ap, t.u('A').nrg]).toEqual([4, 8, 7]);
    expect(t.no(C, 'B')).toBeTruthy();
    expect(t.end().round().start('A').no(C, 'B')).toBeNull();
  });
  it('tal.paladin.divine-challenge (2990): once adjacent, neither may move or Shift farther from the other until the round ends', () => {
    const t = by(go(), ...along(0, 4)).act(C, 'B');
    expect(() => t.move(2, 0)).toThrow();
    expect(() => t.shift(3, 0)).toThrow();
    t.end().start('B');
    expect(() => t.move(7, 0)).toThrow();
    expect(() => t.shift(6, 0)).toThrow();
    t.end().round().start('B');
    expect(() => t.move(7, 0)).not.toThrow();
    t.end().start('A');
    expect(() => t.move(2, 0)).not.toThrow();
  });
  it('tal.paladin.divine-challenge (2990): an enemy too far to reach binds nobody', () => {
    const t = by(go(['A.........B.']), ...along(0, 6)).act(C, 'B');
    expect(x(t, 'A')).toBe(6);
    t.move(5, 0);
    expect(x(t, 'A')).toBe(5);
    t.end().start('B');
    expect(() => t.move(11, 0)).not.toThrow();
  });
  it('tal.paladin.divine-challenge (2990): the movement may draw a Reflex Attack', () => {
    const t = by(put(['CA...B'], { A: pal('divine-challenge', { spd: 6 }), B: foe(), C: foe() }), ...along(1, 4)).start('A').say('react.reflex').dice(hit(4), hit(6)).act(C, 'B');
    expect([offered(t, 'react.reflex'), lost(t, 'A'), x(t, 'A')]).toEqual([1, 7, 4]);
  });
});

describe('tal.paladin.sanctified-weapon', () => {
  const go = (b: Partial<Who> = {}, x: Partial<Who> = {}) => put(['AB......'], { A: pal('sanctified-weapon', x), B: foe(b) }).start('A');
  it('tal.paladin.sanctified-weapon (2991): +3 holy damage on the first melee weapon attack of each of their activations', () => {
    const t = go().dice(hit(5)).act('attack:0', 'B');
    expect(lost(t, 'B')).toBe(11);
    expect(t.evs('damage')[0]).toBeTruthy();
    // The second has Disadvantage for Multiple Attacks, and no bonus.
    t.dice(hit(5), hit(6)).act('attack:0', 'B');
    expect(lost(t, 'B')).toBe(19);
    t.end().round().start('A').dice(hit(5)).act('attack:0', 'B');
    expect(lost(t, 'B')).toBe(30);
  });
  it('tal.paladin.sanctified-weapon (2991, R-68): a first attack that misses takes the bonus with it', () => {
    const t = go().dice(hit(1)).act('attack:0', 'B').dice(hit(5), hit(6)).act('attack:0', 'B');
    expect(lost(t, 'B')).toBe(8);
  });
  it('tal.paladin.sanctified-weapon (2991): a shot is not a melee attack, and nothing outside their own activation counts', () => {
    const t = put(['A...B...'], { A: pal('sanctified-weapon', { rec: { items: items('wpn.shortbow') }, plain: [3, 3, 0, 2] }), B: foe() }).start('A').dice([6, 3]).act('attack:0', 'B');
    expect(lost(t, 'B')).toBe(6);
    const r = put(['AB......'], { A: pal('sanctified-weapon'), B: foe({ spd: 6 }) }).start('B').say('react.reflex').dice(hit(5), hit(6)).move(3, 0);
    expect(lost(r, 'B')).toBe(8);
  });
});

describe('tal.paladin.aura-of-courage', () => {
  const go = (rows: string[]) => put(rows, { P: pal('aura-of-courage', { spd: 6 }), A: hero({ spd: 6 }), B: foe({ spd: 6 }) });
  // The engine counts movement in half inches.
  const spd = (t: Table, who: string): number => speed(t.s, t.u(who)) / 2;
  const fear = (t: Table, who: string): Table => t.run((g) => addCond(g, g.s.units[t.id(who)], 'frightened', { of: t.id('B') }));
  const afraid = (t: Table, who: string): boolean => t.u(who).cond.some((c) => c.c === 'frightened');
  it('tal.paladin.aura-of-courage (2995): +1" Speed for the Paladin and allies within 4", and no enemy', () => {
    const t = go(['BP...A']);
    expect([spd(t, 'P'), spd(t, 'A'), spd(t, 'B')]).toEqual([7, 7, 6]);
    const far = go(['BP....A']);
    expect(spd(far, 'A')).toBe(6);
  });
  it('tal.paladin.aura-of-courage (2995): nobody within 4" can become Frightened', () => {
    const t = fear(fear(fear(go(['BP...A']), 'P'), 'A'), 'B');
    expect([afraid(t, 'P'), afraid(t, 'A')]).toEqual([false, false]);
    expect(afraid(fear(go(['BP....A']), 'A'), 'A')).toBe(true);
  });
  it('tal.paladin.aura-of-courage (2995): a Frightened ally who comes within 4" is rid of it, also when the Paladin comes to them', () => {
    // The source of the fear stands to the right, so that walking left is allowed.
    const walks = fear(go(['P.....A.B.']), 'A').start('A');
    expect(afraid(walks, 'A')).toBe(true);
    walks.move(4, 0);
    expect(afraid(walks, 'A')).toBe(false);
    const comes = fear(go(['BP.......A']), 'A').start('P').move(5, 0);
    expect(afraid(comes, 'A')).toBe(false);
  });
});

describe('tal.paladin.holy-retribution', () => {
  const go = (p: Partial<Who> = {}, rows = ['BP......']) => put(rows, { P: pal('holy-retribution', p), B: foe() }).start('B').say('Holy Retribution');
  it('tal.paladin.holy-retribution (2996): after the attack has damaged them, the adjacent enemy suffers 1d4 + SPI', () => {
    const t = go().dice(hit(5), [4, 3]).act('attack:0', 'P');
    expect([t.left, lost(t, 'P'), lost(t, 'B'), t.u('P').ap, t.u('P').nrg]).toEqual([0, 8, 5, 8, 8]);
  });
  it('tal.paladin.holy-retribution (2996, R-80): the cost is paid although the attack does no damage', () => {
    const t = go({ av: 30 }).dice(hit(5)).act('attack:0', 'P');
    expect([t.left, lost(t, 'B'), t.u('P').ap, t.u('P').nrg]).toEqual([0, 0, 8, 8]);
  });
  it('tal.paladin.holy-retribution (2996): only an adjacent enemy, and only what would affect the Paladin', () => {
    const far = put(['B...P...'], { P: pal('holy-retribution'), B: foe({ rec: { items: items('wpn.shortbow') }, plain: [0, 3, 0, 0] }) }).start('B').say('Holy Retribution').dice([6, 3]).act('attack:0', 'P');
    expect([offered(far, 'Retribution'), lost(far, 'B')]).toEqual([0, 0]);
    const other = put(['ABP.....'], { A: hero(), P: pal('holy-retribution'), B: foe() }).start('B').say('Holy Retribution').dice(hit(5)).act('attack:0', 'A');
    expect([offered(other, 'Retribution'), lost(other, 'B')]).toEqual([0, 0]);
  });
});

describe('tal.paladin.holy-retribution against a Power', () => {
  it('tal.paladin.holy-retribution (2996): a harmful Power of an adjacent enemy is answered as an attack is', () => {
    const t = put(['BP......'], { P: pal('holy-retribution'), B: caster() }).start('B').say('Holy Retribution').dice([20, 15], [6, 2], [4, 3]).act(`power:${BOLT}`, 'P');
    expect([t.left, lost(t, 'P'), lost(t, 'B'), t.u('P').ap]).toEqual([0, 2, 5, 8]);
  });
});

describe('tal.paladin.holy-retribution against harm that is no damage', () => {
  it('tal.paladin.holy-retribution (2996, R-80): a harmful effect that only costs HP is answered, paid for, and punishes nobody', () => {
    const DRAIN = 'pow.arcane.arcane-bolt', b = caster();
    C.powers.delete(DRAIN);
    C.addPower(DRAIN, { id: DRAIN, target: [{ t: 'unit', who: 'enemy', range: 12 }], do: [{ op: 'lose', to: 't0', roll: '1d8' }] } as never);
    const t = put(['BP......'], { P: pal('holy-retribution'), B: b }).start('B').say('Holy Retribution').dice([20, 15], [8, 6]).act(`power:${DRAIN}`, 'P');
    expect([t.left, lost(t, 'P'), lost(t, 'B'), t.u('P').ap, t.u('P').nrg]).toEqual([0, 6, 0, 8, 8]);
  });
});

describe('tal.paladin.shield-of-faith', () => {
  it('tal.paladin.shield-of-faith (2997): a Power is not an attack', () => {
    const t = put(['BP......'], { P: pal('shield-of-faith'), B: caster() }).start('B').say('Shield of Faith').dice([20, 15], [6, 2]).act(`power:${BOLT}`, 'P');
    expect([offered(t, 'Shield of Faith'), lost(t, 'P')]).toEqual([0, 2]);
  });
  const go = (rows = ['BA......', '.P......'], who: Partial<Who> = {}) => put(rows, { A: hero(), B: foe(), P: pal('shield-of-faith', who) }).start('B');
  it('tal.paladin.shield-of-faith (2997): takes 1d8 + SPI off the attack against an adjacent ally, for 1 AP and 2 NRG', () => {
    const t = go().say('Shield of Faith').dice(hit(5), [8, 3]).act('attack:0', 'A');
    expect([t.left, lost(t, 'A'), t.u('P').ap, t.u('P').nrg]).toEqual([0, 3, 8, 7]);
  });
  it('tal.paladin.shield-of-faith (2997): for themself too, to a minimum of 0', () => {
    const t = go(['BP......', '.A......']).say('Shield of Faith').dice(hit(1 + 1), [8, 7]).act('attack:0', 'P');
    expect([t.left, lost(t, 'P'), t.u('P').hp]).toEqual([0, 0, 20]);
  });
  it('tal.paladin.shield-of-faith (2997): once a round, and not for an ally who is not adjacent', () => {
    const t = go().say('Shield of Faith', 'Shield of Faith').dice(hit(5), [8, 3]).act('attack:0', 'A').dice(hit(5), hit(6)).act('attack:0', 'A');
    expect([offered(t, 'Shield of Faith'), lost(t, 'A')]).toEqual([1, 11]);
    const far = go(['BA......', '........', '.P......']).say('Shield of Faith').dice(hit(5)).act('attack:0', 'A');
    expect([offered(far, 'Shield of Faith'), lost(far, 'A')]).toEqual([0, 8]);
  });
});

describe('tal.paladin.zealous-smite', () => {
  const go = (b: Partial<Who> = {}, x: Partial<Who> = {}) => put(['AB......'], { A: pal('zealous-smite', x), B: foe(b) }).start('A');
  it('tal.paladin.zealous-smite (2998): 1d4 holy damage may be added once the damage is rolled, once in an activation', () => {
    const t = go().say('Zealous Smite', 'Zealous Smite').dice(hit(5), [4, 3]).act('attack:0', 'B');
    expect([t.left, lost(t, 'B')]).toEqual([0, 11]);
    t.dice(hit(5), hit(6)).act('attack:0', 'B');
    expect([t.left, lost(t, 'B')]).toEqual([0, 19]);
    t.end().round().start('A').say('Zealous Smite').dice(hit(5), [4, 1]).act('attack:0', 'B');
    expect([t.left, lost(t, 'B')]).toEqual([0, 28]);
  });
  it('tal.paladin.zealous-smite (2998): declined, it waits for a later attack', () => {
    const t = go().dice(hit(5)).act('attack:0', 'B').say('Zealous Smite').dice(hit(5), hit(6), [4, 2]).act('attack:0', 'B');
    expect([t.left, lost(t, 'B')]).toEqual([0, 8 + 10]);
  });
  it('tal.paladin.zealous-smite (2998): nothing on a Total Miss, or on a shot', () => {
    const t = go().say('Zealous Smite').dice(hit(1)).act('attack:0', 'B');
    expect([offered(t, 'Zealous'), lost(t, 'B')]).toEqual([0, 0]);
    const bow = put(['A...B...'], { A: pal('zealous-smite', { rec: { items: items('wpn.shortbow') }, plain: [3, 3, 0, 2] }), B: foe() }).start('A').say('Zealous Smite').dice([6, 3]).act('attack:0', 'B');
    expect([offered(bow, 'Zealous'), lost(bow, 'B')]).toEqual([0, 6]);
  });
});

describe("tal.paladin.crusaders-charge", () => {
  const go = (b: Partial<Who> = {}) => put(['A...B.......'], { A: pal('crusaders-charge', { spd: 6 }), B: foe(b) }).start('A').say('yes', 'yes', 'yes');
  it("tal.paladin.crusaders-charge (3002): after a Move of 3\" straight at the target, 1d6 holy damage and a Push of 2\"", () => {
    const t = go().move(3, 0).dice(hit(5), [6, 3]).act('attack:0', 'B');
    expect([t.left, lost(t, 'B'), x(t, 'B')]).toEqual([0, 11, 6]);
  });
  it("tal.paladin.crusaders-charge (3002): 2\" is too short, and a Shift is no Move", () => {
    const short = put(['A..B.....'], { A: pal('crusaders-charge', { spd: 6 }), B: foe() }).start('A').say('yes', 'yes', 'yes').move(2, 0).dice(hit(5)).act('attack:0', 'B');
    expect([short.left, lost(short, 'B'), x(short, 'B')]).toEqual([0, 8, 3]);
    const shift = go().move(2, 0).shift(3, 0).dice(hit(5)).act('attack:0', 'B');
    expect([lost(shift, 'B'), x(shift, 'B')]).toEqual([8, 4]);
  });
  it('tal.paladin.crusaders-charge (3002): no Push when the attack does no damage', () => {
    C.addRule('fx.test.ward', 'fx.test.ward', { name: 'Ward', mods: [{ q: 'immune', v: 'all' }] });
    const t = go({ rules: ['fx.test.ward'] }).move(3, 0).dice(hit(5), [6, 3]).act('attack:0', 'B');
    expect([lost(t, 'B'), x(t, 'B')]).toEqual([0, 4]);
  });
  it('tal.paladin.crusaders-charge (3002): once in an activation, and again in the next', () => {
    const t = go().move(3, 0).dice(hit(5), [6, 3]).act('attack:0', 'B').move(5, 0).dice(hit(5), hit(6)).act('attack:0', 'B');
    expect([t.left, lost(t, 'B'), x(t, 'B')]).toEqual([0, 19, 6]);
    t.end().round().start('A').say('yes', 'yes', 'yes').move(2, 0).end().round().start('A').say('yes', 'yes', 'yes').move(5, 0).dice(hit(5), [6, 2]).act('attack:0', 'B');
    expect([t.left, lost(t, 'B'), x(t, 'B')]).toEqual([0, 29, 8]);
  });
});

describe('tal.paladin.beacon-of-the-just', () => {
  const LH = `ability:${T('lay-on-hands')}#act.use`;
  const go = (c: Partial<Who> = {}, p: Partial<Who> = {}, rows = ['BA....C.']) => put(rows, { A: pal(['beacon-of-the-just', 'lay-on-hands'], { hp: 15, ...p }), B: hero({ hp: 15 }), C: hero({ hp: 10, ...c }) }).start('A').say('yes', 'yes', 'yes');
  it('tal.paladin.beacon-of-the-just (3003): at the end of an activation with healing, an ally at half HP within 6" regains 1d8 + SPI', () => {
    const t = go().dice([4, 1]).act(LH, 'B').say('Beacon of the Just').dice([8, 4]).end();
    expect([t.left, t.u('C').hp]).toEqual([0, 16]);
  });
  it('tal.paladin.beacon-of-the-just (3003): holy damage dealt lights it as well, and a Knocked Out ally is raised by it', () => {
    const t = put(['AD....C.'], { A: pal(['beacon-of-the-just', 'sanctified-weapon']), D: foe(), C: hero({ hp: 0, cond: { knockedOut: true } }) }).start('A').dice(hit(5)).act('attack:0', 'D').say('Beacon of the Just').dice([8, 4]).end();
    expect([t.left, t.u('C').hp]).toEqual([0, 6]);
  });
  it('tal.paladin.beacon-of-the-just (3003): not without holy damage or healing, not above half, and not beyond 6"', () => {
    const plain = put(['AD....C.'], { A: pal('beacon-of-the-just'), D: foe(), C: hero({ hp: 10 }) }).start('A').dice(hit(5)).act('attack:0', 'D').say('Beacon of the Just').end();
    expect([offered(plain, 'Beacon'), plain.u('C').hp]).toEqual([0, 10]);
    const well = go({ hp: 11 }).dice([4, 1]).act(LH, 'B').say('Beacon of the Just').end();
    expect([offered(well, 'Beacon'), well.u('C').hp]).toEqual([0, 11]);
    const far = go({}, {}, ['BA......C']).dice([4, 1]).act(LH, 'B').say('Beacon of the Just').end();
    expect([offered(far, 'Beacon'), far.u('C').hp]).toEqual([0, 10]);
  });
  it('tal.paladin.beacon-of-the-just (3003): healing somebody who has all their HP restores nothing', () => {
    const t = go({}, {}).set((s) => { s.units[1].hp = maxHp(s, s.units[1]); }).dice([4, 1]).act(LH, 'B').say('Beacon of the Just').end();
    expect(offered(t, 'Beacon')).toBe(0);
  });
  it('tal.paladin.beacon-of-the-just (3003): once a round, and an earlier activation does not light it', () => {
    const t = go({ hp: 1 }).dice([4, 1]).act(LH, 'B').say('Beacon of the Just').dice([8, 1]).end();
    expect(t.u('C').hp).toBe(4);
    t.start('A').dice([4, 1]).act(LH, 'B').say('Beacon of the Just').end();
    expect([t.left, t.u('C').hp]).toEqual([0, 4]);
    t.round().start('A').say('Beacon of the Just').end();
    expect(t.u('C').hp).toBe(4);
  });
});

describe('tal.paladin.avenging-step', () => {
  const go = (a: Partial<Who> = {}, rows = ['P...AB...']) => put(rows, { P: pal('avenging-step'), A: hero({ hp: 14, ...a }), B: foe() }).start('B').say('Avenging Step');
  it('tal.paladin.avenging-step (3004): when an enemy brings an ally to half their Max HP, Shift 3" toward them for 1 AP', () => {
    const t = by(go(), ...along(0, 3)).dice(hit(5)).act('attack:0', 'A');
    expect([t.u('A').hp, x(t, 'P'), t.u('P').ap]).toEqual([6, 3, 8]);
  });
  it('tal.paladin.avenging-step (3004): the bonus is on the next attack against them, of the primary type, and on no other', () => {
    const t = by(put(['......', '..P.AB', '......'], { P: pal('avenging-step'), A: hero({ hp: 14 }), B: foe() }), [3, 0], [4, 0]).start('B').say('Avenging Step').dice(hit(5)).act('attack:0', 'A').end();
    expect([t.u('P').ap, x(t, 'P')]).toEqual([8, 4]);
    t.start('P').dice(hit(5), [4, 3]).act('attack:0', 'B');
    expect([t.left, lost(t, 'B')]).toEqual([0, 11]);
    t.dice(hit(5), hit(6)).act('attack:0', 'B');
    expect([t.left, lost(t, 'B')]).toEqual([0, 19]);
  });
  it('tal.paladin.avenging-step (3004): an HP loss that an enemy causes reduces the ally as well', () => {
    const DRAIN = 'pow.arcane.arcane-bolt', b = caster();
    C.powers.delete(DRAIN);
    C.addPower(DRAIN, { id: DRAIN, target: [{ t: 'unit', who: 'enemy', range: 12 }], do: [{ op: 'lose', to: 't0', roll: '1d8' }] } as never);
    const t = by(put(['P...AB...'], { P: pal('avenging-step'), A: hero({ hp: 14 }), B: b }), ...along(0, 3)).start('B').say('Avenging Step').dice([20, 15], [8, 6]).act(`power:${DRAIN}`, 'A');
    expect([t.u('A').hp, x(t, 'P'), t.u('P').ap]).toEqual([8, 3, 8]);
  });
  it('tal.paladin.avenging-step (3004): no bonus when the enemy is not within melee distance after the Shift', () => {
    const t = by(put(['......', 'P...AB', '......'], { P: pal('avenging-step'), A: hero({ hp: 14 }), B: foe() }), [1, 1], [2, 1], [3, 1]).start('B').say('Avenging Step').dice(hit(5)).act('attack:0', 'A').end().start('P').move(4, 0).dice(hit(5)).act('attack:0', 'B');
    expect([t.left, lost(t, 'B')]).toEqual([0, 8]);
  });
  it('tal.paladin.avenging-step (3004): the bonus ends with the round', () => {
    const t = by(put(['......', '..P.AB', '......'], { P: pal('avenging-step'), A: hero({ hp: 14 }), B: foe() }), [3, 0], [4, 0]).start('B').say('Avenging Step').dice(hit(5)).act('attack:0', 'A').end().round().start('P').dice(hit(5)).act('attack:0', 'B');
    expect([t.left, lost(t, 'B')]).toEqual([0, 8]);
  });
  it('tal.paladin.avenging-step (3004): nothing is spent when the ally stays above half, or was at half already', () => {
    const above = go({ hp: 20 }).dice(hit(5)).act('attack:0', 'A');
    expect([above.u('A').hp, x(above, 'P'), above.u('P').ap]).toEqual([12, 0, 9]);
    const low = go({ hp: 10 }).dice(hit(5)).act('attack:0', 'A');
    expect([x(low, 'P'), low.u('P').ap]).toEqual([0, 9]);
  });
  it('tal.paladin.avenging-step (3004): the enemy must be within 6", and it works once a round', () => {
    const far = go({}, ['P.....AB.']).dice(hit(5)).act('attack:0', 'A');
    expect([x(far, 'P'), far.u('P').ap, offered(far, 'Avenging')]).toEqual([0, 9, 0]);
    const t = by(put(['......', 'P..AB.', '...C..'], { P: pal('avenging-step'), A: hero({ hp: 14 }), C: hero({ hp: 14 }), B: foe() }), [1, 1], [2, 1], [3, 0]).start('B').say('Avenging Step', 'Avenging Step').dice(hit(5)).act('attack:0', 'A');
    expect(t.u('P').ap).toBe(8);
    t.dice(hit(5), hit(6)).act('attack:0', 'C');
    expect([t.u('C').hp, t.u('P').ap]).toEqual([6, 8]);
  });
});
