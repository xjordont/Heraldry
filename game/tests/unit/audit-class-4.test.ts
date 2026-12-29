// The audit of the Paladin (2970 to 3004). Every expected number is worked out from the text before the first run.
import { beforeAll, describe, expect, it } from 'vitest';
import { C, ready, table, type Db, type Table, type Who } from '../kit.ts';
import { addCond, speed } from '../../src/engine/unit.ts';
import { maxHp } from '../../src/engine/query.ts';
import { answered, asks, choose, draft, dueRolls, finish, roll, type Draft } from '../../src/setup/create.ts';
import { gainAsks, gainLevel, type Answers } from '../../src/setup/advance.ts';
import type { HeroRecord } from '../../src/engine/api.ts';

let db: Db;
beforeAll(async () => {
  db = await ready('class-4', 'class-5');
  C.addRule('fx.test.holyproof', 'fx.test.holyproof', { name: 'Holyproof', mods: [{ q: 'immune', v: 'holy' }] });
});

function fill(d: Draft, set: Record<string, string | string[]>, seen?: (q: ReturnType<typeof asks>[number]) => void): Draft {
  for (let n = 0; n < 40; n++) {
    for (const r of dueRolls(d)) d = roll(db, d, r, (k) => Math.floor(k / 2));
    const q = asks(db, d).find((a) => !answered(a) && !a.wait);
    if (!q) break;
    seen?.(q);
    d = choose(db, d, q.id, set[q.id] ?? q.options.filter((o) => !o.no).slice(0, q.need).map((o) => o.id));
  }
  return d;
}
const pick = (cls: string, pkg: string) => ({ anc: 'anc.human', bg: 'bg.soldier', cls, 'anc.human.versatile': 'STR', pkg });
const made = (pkg: string, cls = 'cls.paladin') => finish(db, fill(draft('h1', 'Testwick'), pick(cls, pkg)));
/** One Level more, and the Powers that could have been learned with it. */
function gain(h: HeroRecord): { h: HeroRecord; could: string[] } {
  const a: Answers = {}, could: string[] = [];
  for (let n = 0; n < 20; n++) {
    const q = gainAsks(db, h, a).find((x) => !answered(x));
    if (!q) break;
    if (q.id === 'learn') could.push(...q.options.filter((o) => !o.no).map((o) => o.id));
    a[q.id] = q.options.filter((o) => !o.no).slice(0, q.need).map((o) => o.id);
  }
  return { h: gainLevel(db, h, a), could };
}

describe('the class', () => {
  it('cls.paladin (2970): with everything else the same, a Paladin differs from a Wizard by the two rows of modifiers', () => {
    // Paladin +1 -1 0 +1, Wizard -1 -1 +3 0.
    const p = made('pkg.paladin.a').hero, w = made('pkg.wizard.a', 'cls.wizard').hero;
    expect(p.ab.map((n, i) => n - w.ab[i])).toEqual([2, 0, -3, 1]);
    expect(p.hpMax - w.hpMax).toBe(4);
  });
  it('cls.paladin.tier-0-orisons (2977): no Tier 0 Orison is ever offered as a known Prayer, and none is lost later', () => {
    const seen: string[] = [];
    fill(draft('h1', 'Testwick'), pick('cls.paladin', 'pkg.paladin.a'), (q) => { if (q.id === 'powers') seen.push(...q.options.filter((o) => !o.no).map((o) => o.id)); });
    expect(seen.length).toBeGreaterThan(2);
    expect(seen.every((p) => db.powers.get(p).trad === 'divine' && db.powers.get(p).tier === 1)).toBe(true);
    let h = made('pkg.paladin.a').hero;
    while (h.lvl < 9) h = gain(h).h;
    expect(h.powers.filter((p) => db.powers.get(p).tier === 0)).toHaveLength(3);
  });
  it('cls.paladin.starting-divine-prayers (2978): Level 5 offers Tier 1 alone, and Levels 7 and 9 Tier 2 as well, but never Tier 3', () => {
    let h = made('pkg.paladin.a').hero;
    const at: Record<number, number[]> = {};
    while (h.lvl < 9) { const g = gain(h); h = g.h; if (g.could.length) at[h.lvl] = [...new Set(g.could.map((p) => db.powers.get(p).tier))].sort(); expect(g.could.every((p) => db.powers.get(p).trad === 'divine')).toBe(true); }
    expect(at).toEqual({ 3: [1], 5: [1], 7: [1, 2], 9: [1, 2] });
  });
  const all = (b: ReturnType<typeof made>): string[] => [...b.hero.items, ...b.storage].flatMap((i) => Array<string>(i.q).fill(i.e));
  const only = (letter: string, id: string): number => all(made(`pkg.paladin.${letter}`)).filter((e) => e === id).length;
  it('pkg.paladin.a (2982): one of each, and nothing of the other two packages', () => {
    expect(['wpn.mace', 'shd.targe', 'arm.ring-shirt', 'wpn.longsword', 'arm.gambeson', 'gear.holy-water'].map((e) => only('a', e))).toEqual([1, 1, 1, 0, 0, 0]);
  });
  it('pkg.paladin.b (2983): no shield and no 3c', () => {
    expect(['wpn.longsword', 'arm.ring-shirt', 'gear.healers-kit', 'shd.targe'].map((e) => only('b', e))).toEqual([1, 1, 1, 0]);
    expect(made('pkg.paladin.b').coins).toBe(made('pkg.paladin.a').coins);
  });
  it('pkg.paladin.c (2984): 3c more than the packages without Coins', () => {
    expect(made('pkg.paladin.c').coins - made('pkg.paladin.a').coins).toBe(3);
    expect(['gear.holy-water', 'gear.bandages', 'arm.ring-shirt'].map((e) => only('c', e))).toEqual([1, 1, 0]);
  });
});

/* ------------------------------------------------------------ the talents */

const T = (name: string): string => `tal.paladin.${name}`;
const items = (...l: string[]) => l.map((e) => ({ e, q: 1 }));
const pal = (talent: string | string[], x: Partial<Who> = {}): Who => ({ plain: [3, 0, 0, 2], ap: 9, nrg: 9, ...x, rec: { cls: 'cls.paladin', nrgMax: 9, talents: [talent].flat().map(T), items: items('wpn.longsword'), ...x.rec } });
const hero = (x: Partial<Who> = {}): Who => ({ plain: [3, 0, 0, 0], ap: 9, ...x, rec: { items: items('wpn.longsword'), ...x.rec } });
const foe = (x: Partial<Who> = {}): Who => ({ side: 1, hp: 60, ...hero(x) });
const put = (rows: string[], who: Record<string, Who>): Table => table({ rows, who }).set((s) => { for (const u of s.units) delete u.x?.martial; });
const lost = (t: Table, who: string): number => maxHp(t.s, t.u(who)) - t.u(who).hp;
const offered = (t: Table, name: string): number => t.asked.filter((a) => JSON.stringify(a.options).includes(name)).length;
const col = (t: Table, who: string): number => t.u(who).sq % t.s.map.w;
const hit = (n: number): [number, number] => [10, n];
const BLAST = 'pow.arcane.fireball', BLINK = 'ability:tal.wizard.dimensional-step#act.blink';
/** An enemy with a harmful Aura 3" round them: 1d8 fire damage to each enemy, one roll. */
function blaster(x: Partial<Who> = {}): Who {
  C.powers.delete(BLAST);
  C.addPower(BLAST, { id: BLAST, target: [{ t: 'area', shape: { aura: 3 }, hits: 'enemy' }], do: [{ op: 'damage', to: 'area', roll: '1d8', type: 'fire' }] } as never);
  return { plain: [0, 0, 3, 0], side: 1, hp: 60, ap: 9, nrg: 9, ...x, rec: { powers: [BLAST], cls: 'cls.wizard', nrgMax: 9 } };
}
/** The squares for the next movement that a rule grants. */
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

describe('tal.paladin.lay-on-hands', () => {
  const L = `ability:${T('lay-on-hands')}#act.use`;
  it('tal.paladin.lay-on-hands (2988): no limit but the cost, never above Max HP, and not without NRG', () => {
    const t = put(['AB'], { A: pal('lay-on-hands', { nrg: 2 }), B: hero({ hp: 13 }) }).start('A').dice([4, 3], [4, 4]).act(L, 'B').act(L, 'B');
    expect([t.left, t.u('B').hp, t.u('A').ap, t.u('A').nrg]).toEqual([0, 20, 7, 0]);
    expect(t.no(L, 'B')).toMatch(/NRG/);
  });
});

describe('tal.paladin.oath-of-protection', () => {
  it('tal.paladin.oath-of-protection (2989): against an area, only the 1 ally who was chosen has the reduction', () => {
    const t = put(['A.B.Z', '.....', '....P'], { A: hero(), B: blaster(), Z: hero(), P: pal('oath-of-protection') }).start('B').say('oath|2').dice([20, 15], [8, 7], [4, 2]).act(`power:${BLAST}`);
    // 7 to everybody. Z has 2 + 2 off. The Paladin stands 2.5" away and suffers it too.
    expect([t.left, lost(t, 'A'), lost(t, 'Z'), lost(t, 'P'), t.u('P').ap]).toEqual([0, 7, 3, 7, 8]);
  });
  it('tal.paladin.oath-of-protection (2989): a harmful Power that deals no damage is no trigger', () => {
    const b = blaster();
    C.powers.delete(BLAST);
    C.addPower(BLAST, { id: BLAST, target: [{ t: 'unit', who: 'enemy', range: 12 }], do: [{ op: 'cond', to: 't0', c: 'slowed' }] } as never);
    const t = put(['B.AP'], { A: hero(), B: b, P: pal('oath-of-protection') }).start('B').say('Oath of Protection').dice([20, 15]).act(`power:${BLAST}`, 'A');
    expect([offered(t, 'Oath'), t.u('P').ap]).toEqual([0, 9]);
  });
});

describe('tal.paladin.divine-challenge', () => {
  const D = `ability:${T('divine-challenge')}#act.challenge`;
  it('tal.paladin.divine-challenge (2990): "up to" your Speed is 0" too, and a teleport may not lead farther away, but may stay adjacent', () => {
    const t = put(['.....', '.AB..', '.....'], { A: pal('divine-challenge'), B: foe({ nrg: 5, rec: { cls: 'cls.wizard', nrgMax: 5, talents: ['tal.wizard.dimensional-step'] } }) }).start('A').act(D, 'B');
    expect(col(t, 'A')).toBe(1);
    t.end().start('B');
    expect(t.no(BLINK, [4, 1])).toBeTruthy();
    expect(t.no(BLINK, [0, 1])).toBeNull();
  });
  it('tal.paladin.divine-challenge (2990): a Hidden enemy is not visible', () => {
    const t = put(['A....B'], { A: pal('divine-challenge'), B: foe({ cond: { hidden: true } }) }).start('A');
    expect(t.no(D, 'B')).toBeTruthy();
  });
  it('tal.paladin.divine-challenge (2990): forced movement is not voluntary, so the enemy can still be pushed away', () => {
    C.powers.delete(BLAST);
    C.addPower(BLAST, { id: BLAST, target: [{ t: 'unit', who: 'enemy', range: 12 }], do: [{ op: 'push', to: 't0', d: 2, from: 'self' }] } as never);
    const t = put(['AB.....'], { A: pal('divine-challenge', { rec: { cls: 'cls.paladin', nrgMax: 9, powers: [BLAST], items: [] } }), B: foe() }).start('A').act(D, 'B').dice([20, 19], [20, 19]).act(`power:${BLAST}`, 'B');
    expect(col(t, 'B')).toBe(3);
  });
});

describe('tal.paladin.sanctified-weapon', () => {
  it('tal.paladin.sanctified-weapon (2991): the 3 is holy damage, so an enemy Immune to holy suffers the rest alone', () => {
    const t = put(['AB'], { A: pal('sanctified-weapon'), B: foe({ rules: ['fx.test.holyproof'] }) }).start('A').dice(hit(5)).act('attack:0', 'B');
    expect(lost(t, 'B')).toBe(8);
  });
  it('tal.paladin.sanctified-weapon (2991): a Sweep is one attack, and each enemy in it suffers the 3', () => {
    const t = put(['..B.....', '.A......', '..C.....'], { A: pal('sanctified-weapon', { plain: [3, 1, 0, 2], rec: { items: items('wpn.glaive') } }), B: foe(), C: foe() }).start('A').dice(hit(5), hit(5)).free().act('attack:0', 'B', { opts: ['sweep'] });
    const a = lost(t, 'B'), b = lost(t, 'C');
    expect([a >= 7, a]).toEqual([true, b]);
  });
  it('tal.paladin.sanctified-weapon (2991): a handaxe that is thrown first is no melee attack, and does not use it up', () => {
    const t = put(['A...B...'], { A: pal('sanctified-weapon', { spd: 6, rec: { items: [{ e: 'wpn.handaxe', q: 1, slot: 'main' }, { e: 'wpn.handaxe', q: 1, slot: 'off' }] } }), B: foe() }).start('A').dice([6, 2]).act('attack:0:thrown', 'B');
    expect(lost(t, 'B')).toBe(5);
    // The second attack has Disadvantage: 2 + 3 STR + 3 holy.
    t.move(3, 0).dice([6, 2], [6, 4]).act('attack:1', 'B');
    expect([t.left, lost(t, 'B')]).toEqual([0, 13]);
  });
});

describe('tal.paladin.aura-of-courage', () => {
  it('tal.paladin.aura-of-courage (2995): two Paladins give one ally +1", not +2"', () => {
    const t = put(['PAQ.......'], { P: pal('aura-of-courage', { spd: 6 }), Q: pal('aura-of-courage', { spd: 6 }), A: hero({ spd: 6 }) });
    expect([speed(t.s, t.u('A')) / 2, speed(t.s, t.u('P')) / 2]).toEqual([7, 7]);
    const far = put(['P.....A...'], { P: pal('aura-of-courage', { spd: 6 }), A: hero({ spd: 6 }) });
    expect(speed(far.s, far.u('A')) / 2).toBe(6);
  });
  it('tal.paladin.aura-of-courage (2995): only Frightened: an ally in the Aura can still be Slowed', () => {
    const t = put(['PA'], { P: pal('aura-of-courage'), A: hero() }).run((g) => addCond(g, g.s.units[1], 'slowed', {}));
    expect(t.u('A').cond.some((c) => c.c === 'slowed')).toBe(true);
  });
});

describe('tal.paladin.holy-retribution', () => {
  it('tal.paladin.holy-retribution (2996): an area that includes the Paladin is answered, and a second one in the same round again', () => {
    const t = put(['PB'], { P: pal('holy-retribution'), B: blaster() }).start('B').say('Holy Retribution', 'Holy Retribution').dice([20, 15], [8, 5], [4, 1]).act(`power:${BLAST}`);
    expect([t.left, lost(t, 'P'), lost(t, 'B')]).toEqual([0, 5, 3]);
    t.set((s) => { s.units[t.id('B')].nrg = 9; }).dice([20, 15], [8, 5], [4, 2]).act(`power:${BLAST}`);
    expect([t.left, lost(t, 'P'), lost(t, 'B'), t.u('P').ap, t.u('P').nrg]).toEqual([0, 10, 7, 7, 7]);
  });
  it('tal.paladin.holy-retribution (2996): the attack of an adjacent Monster is answered as well', () => {
    const t = put(['PW'], { P: pal('holy-retribution'), W: { m: 'mon.dire-wolf' } }).say('Holy Retribution').free().start('W');
    const hurt = lost(t, 'P') > 0;
    expect([offered(t, 'Retribution'), lost(t, 'W') >= 3]).toEqual([1, hurt]);
  });
});

describe('tal.paladin.shield-of-faith', () => {
  it('tal.paladin.shield-of-faith (2997): of two targets of one Sweep, only the chosen one is protected', () => {
    const t = put(['..A.....', '.B......', '..Z.....'], { A: hero(), Z: pal('shield-of-faith'), B: foe({ plain: [3, 1, 0, 0], rec: { items: items('wpn.glaive') } }) }).start('B').say('Shield of Faith', 'Z').dice(hit(9), hit(9), [8, 4]).act('attack:0', 'A', { opts: ['sweep'] });
    // 9 + 3 = 12, and 4 + 2 off for the Paladin.
    expect([lost(t, 'A') - lost(t, 'Z'), t.u('Z').nrg]).toEqual([6, 7]);
  });
});

describe('tal.paladin.zealous-smite', () => {
  it('tal.paladin.zealous-smite (2998): one 1d4 for the whole attack, and holy, so that Immune to holy stops it', () => {
    const t = put(['AB'], { A: pal('zealous-smite'), B: foe({ rules: ['fx.test.holyproof'] }) }).start('A').say('Zealous Smite').dice(hit(5), [4, 4]).act('attack:0', 'B');
    expect(lost(t, 'B')).toBe(8);
    const s = put(['..B.....', '.A......', '..C.....'], { A: pal('zealous-smite', { plain: [3, 1, 0, 2], rec: { items: items('wpn.glaive') } }), B: foe(), C: foe() }).start('A').say('Zealous Smite').dice(hit(5), hit(5), [4, 3]).act('attack:0', 'B', { opts: ['sweep'] });
    expect([s.left, lost(s, 'B'), lost(s, 'C')]).toEqual([0, 11, 11]);
  });
  it('tal.paladin.zealous-smite (2998): before mitigation, so AV counts against the whole', () => {
    const t = put(['AB'], { A: pal('zealous-smite'), B: foe({ av: 2 }) }).start('A').say('Zealous Smite').dice(hit(2), [4, 4]).act('attack:0', 'B');
    // 2 + 3 = 5 slashing less 2 AV = 3, and 4 holy, which no AV stops.
    expect(lost(t, 'B')).toBe(7);
  });
});

describe("tal.paladin.crusaders-charge", () => {
  it("tal.paladin.crusaders-charge (3002): a zigzag of 4.5\" is no straight line", () => {
    const t = put(['...B.', 'A....'], { A: pal('crusaders-charge', { spd: 6 }), B: foe() }).start('A').say('yes', 'yes', 'yes').move(2, 1, [1, 0]).dice(hit(5)).act('attack:0', 'B');
    expect([t.left, lost(t, 'B'), col(t, 'B')]).toEqual([0, 8, 3]);
  });
  it("tal.paladin.crusaders-charge (3002): an enemy Immune to holy is damaged by the weapon, and pushed", () => {
    const t = put(['A...B....'], { A: pal('crusaders-charge', { spd: 6 }), B: foe({ rules: ['fx.test.holyproof'] }) }).start('A').say('yes', 'yes', 'yes').move(3, 0).dice(hit(5), [6, 6]).act('attack:0', 'B');
    expect([t.left, lost(t, 'B'), col(t, 'B')]).toEqual([0, 8, 6]);
  });
  it("tal.paladin.crusaders-charge (3002): in a Sweep it is the enemy charged at who counts, also when another one is named first", () => {
    // B stands at the end of the run, and C beside its way. 5 + 3, and 4 holy for each: one roll for the attack.
    const go = (first: string): Table => put(['..C......', 'A...B....', '.........'], { A: pal('crusaders-charge', { spd: 6, plain: [3, 1, 0, 2], rec: { items: items('wpn.glaive') } }), B: foe(), C: foe() }).start('A').say('yes', 'yes', 'yes').move(3, 1).dice(hit(5), hit(5), [6, 4]).act('attack:0', first, { opts: ['sweep'] });
    for (const t of [go('B'), go('C')]) expect([t.left, lost(t, 'B'), lost(t, 'C'), col(t, 'B'), col(t, 'C')]).toEqual([0, 12, 12, 6, 2]);
  });
});

describe('tal.paladin.beacon-of-the-just', () => {
  const go = (talents: string[], b: Partial<Who> = {}) => put(['AB...C'], { A: pal(['beacon-of-the-just', ...talents]), B: foe(b), C: hero({ hp: 4 }) }).start('A').say('yes', 'yes', 'yes');
  it('tal.paladin.beacon-of-the-just (3003): the holy die of Zealous Smite lights it', () => {
    const t = go(['zealous-smite']).say('Zealous Smite').dice(hit(5), [4, 1]).act('attack:0', 'B').say('Beacon of the Just').dice([8, 5]).end();
    expect([t.left, t.u('C').hp]).toEqual([0, 11]);
  });
  it('tal.paladin.beacon-of-the-just (3003): holy damage that the enemy is Immune to was not dealt', () => {
    const t = go(['sanctified-weapon'], { rules: ['fx.test.holyproof'] }).dice(hit(5)).act('attack:0', 'B').say('Beacon of the Just').free().end();
    expect([lost(t, 'B'), offered(t, 'Beacon'), t.u('C').hp]).toEqual([8, 0, 4]);
  });
  it('tal.paladin.beacon-of-the-just (3003): the Paladin is not their own ally', () => {
    const t = put(['A'], { A: pal(['beacon-of-the-just', 'lay-on-hands'], { hp: 3 }) }).start('A').dice([4, 1]).act(`ability:${T('lay-on-hands')}#act.use`, 'A').say('Beacon of the Just').end();
    expect([offered(t, 'Beacon'), t.u('A').hp]).toEqual([0, 6]);
  });
});

describe('tal.paladin.avenging-step', () => {
  const S = 'Avenging Step';
  it('tal.paladin.avenging-step (3004): exactly half counts, and a commitment that came to nothing leaves the use of the round', () => {
    const t = put(['P..AB.'], { P: pal('avenging-step'), A: hero({ hp: 18 }), B: foe() }).start('B').say(S).dice(hit(2)).act('attack:0', 'A');
    // 18 - 5 = 13 is above half of 20.
    expect([t.u('A').hp, t.u('P').ap]).toEqual([13, 9]);
    t.set((s) => { s.units[t.id('A')].hp = 15; });
    by(t, [1, 0], [2, 0]).say(S).dice(hit(2), hit(4)).act('attack:0', 'A');
    expect([t.left, t.u('A').hp, t.u('P').ap, col(t, 'P')]).toEqual([0, 10, 8, 2]);
  });
  it('tal.paladin.avenging-step (3004): an ally who falls to 0 HP was reduced to half or less', () => {
    const t = by(put(['P..AB.'], { P: pal('avenging-step'), A: hero({ hp: 14, rec: { luckMax: 0 } }), B: foe({ plain: [9, 0, 0, 0] }) }), [1, 0], [2, 0]).start('B').say(S).dice(hit(9)).free().act('attack:0', 'A');
    // The Injuries Table may bring the ally back at 1 HP afterwards.
    expect([t.u('A').hp <= 1, t.u('P').ap, col(t, 'P')]).toEqual([true, 8, 2]);
  });
  it('tal.paladin.avenging-step (3004): an attack against somebody else neither has the 1d4 nor uses it up', () => {
    const t = by(put(['...D..', 'P..BA.', '......'], { P: pal('avenging-step'), A: hero({ hp: 14 }), B: foe(), D: foe() }), [1, 1], [2, 1]).start('B').say(S).dice(hit(5)).act('attack:0', 'A').end().start('P');
    t.dice(hit(5)).act('attack:0', 'D').dice(hit(5), hit(6), [4, 4]).act('attack:0', 'B');
    expect([t.left, lost(t, 'D'), lost(t, 'B')]).toEqual([0, 8, 12]);
  });
});

describe("the closer: tal.paladin.crusaders-charge", () => {
  const gl = { spd: 6, plain: [3, 1, 0, 2] as [number, number, number, number], rec: { items: items('wpn.glaive') } };
  it("tal.paladin.crusaders-charge (3002): two diagonal squares are exactly 3\"", () => {
    const t = by(put(['A.....', '......', '......', '...B..', '......', '......'], { A: pal('crusaders-charge', { spd: 6 }), B: foe() }), [1, 1], [2, 2]).start('A').say('yes', 'yes', 'yes').move(2, 2).dice(hit(5), [6, 4]).act('attack:0', 'B');
    expect([t.left, lost(t, 'B'), t.u('B').sq !== t.sq(3, 3)]).toEqual([0, 12, true]);
  });
  it('tal.paladin.crusaders-charge (3002): an attack on somebody else has nothing of it, and leaves it for the enemy charged at', () => {
    // From (2, 0) to (3, 0) the Paladin goes away from C, so that is a run of 2" toward C.
    const t = put(['A...B....', '..C......'], { A: pal('crusaders-charge', { spd: 6 }), B: foe(), C: foe() }).start('A').say('yes', 'yes', 'yes').move(3, 0).dice(hit(5)).act('attack:0', 'C');
    expect([t.left, lost(t, 'C'), col(t, 'C')]).toEqual([0, 8, 2]);
    t.dice(hit(5), hit(6), [6, 4]).act('attack:0', 'B');
    // The second attack has Disadvantage: 5 + 3, and 4 holy.
    expect([t.left, lost(t, 'B'), col(t, 'B')]).toEqual([0, 12, 6]);
  });
  it('tal.paladin.crusaders-charge (3002): in a Sweep, an enemy who was not charged at is not pushed, though the enemy charged at suffers nothing', () => {
    C.addRule('fx.test.allproof', 'fx.test.allproof', { name: 'Allproof', mods: [{ q: 'immune', v: 'all' }] });
    const t = put(['..C......', 'A...B....', '.........'], { A: pal('crusaders-charge', gl), B: foe({ rules: ['fx.test.allproof'] }), C: foe() }).start('A').say('yes', 'yes', 'yes').move(3, 1).dice(hit(5), hit(5), [6, 4]).act('attack:0', 'C', { opts: ['sweep'] });
    expect([t.left, lost(t, 'B'), lost(t, 'C'), col(t, 'B'), col(t, 'C')]).toEqual([0, 0, 12, 4, 2]);
  });
  it('tal.paladin.crusaders-charge (3002): a Sweep that leaves out the enemy charged at has nothing of it', () => {
    const t = put(['A...B....', '..C......', '..D......'], { A: pal('crusaders-charge', gl), B: foe(), C: foe() , D: foe() }).start('A').say('yes', 'yes', 'yes').move(3, 0).dice(hit(5)).act('attack:0', 'C');
    expect([t.left, lost(t, 'C'), lost(t, 'B'), col(t, 'C')]).toEqual([0, 8, 0, 2]);
  });
  it('tal.paladin.crusaders-charge (3002): both of a Sweep who were charged at are pushed, and the next attack has nothing', () => {
    // B and C stand side by side at the end of the run: (0, 0) to (3, 0) brings the Paladin nearer to both.
    const t = put(['A...B....', '....C....'], { A: pal('crusaders-charge', gl), B: foe(), C: foe() }).start('A').say('yes', 'yes', 'yes').move(3, 0).dice(hit(5), hit(5), [6, 4]).act('attack:0', 'C', { opts: ['sweep'] });
    expect([t.left, lost(t, 'B'), lost(t, 'C'), t.evs('damage').length]).toEqual([0, 12, 12, 2]);
    expect([col(t, 'B'), t.u('C').sq !== t.sq(4, 1)]).toEqual([6, true]);
  });
  it('tal.paladin.crusaders-charge (3002): a thrown weapon makes no melee attack', () => {
    const t = put(['A......B...'], { A: pal('crusaders-charge', { spd: 6, rec: { items: items('wpn.handaxe') } }), B: foe() }).start('A').say('yes', 'yes', 'yes').move(3, 0).dice([6, 2]).act('attack:0:thrown', 'B');
    expect([t.left, col(t, 'B')]).toEqual([0, 7]);
  });
  it('tal.paladin.crusaders-charge (3002): an enemy defeated by it leaves without a Push, and a Reflex Attack in another activation has nothing of it', () => {
    const t = put(['A...B....'], { A: pal('crusaders-charge', { spd: 6, ap: 9 }), B: { m: 'mon.goblin', hp: 1 } }).start('A').say('yes', 'yes', 'yes').move(3, 0).dice(hit(5), [6, 4]).act('attack:0', 'B');
    expect([t.left, t.evs('forced').length]).toEqual([0, 0]);
    const r = by(put(['A...B....'], { A: pal('crusaders-charge', { spd: 6 }), B: foe() }), [1, 0], [2, 0], [3, 0]).start('A').say('yes', 'yes', 'yes').move(3, 0).end().start('B').say('react.reflex').dice(hit(5), hit(5)).move(6, 0);
    expect([lost(r, 'B'), col(r, 'B')]).toEqual([8, 6]);
  });
});
