// The player's own Heroes: made step by step, dealt, rolled, kept, and taken into battles and campaigns.
import { beforeAll, describe, expect, it } from 'vitest';
import { picker } from '../../src/ai/random.ts';
import { loadDb, type Db } from '../../src/data/load.ts';
import type { HeroRecord } from '../../src/engine/api.ts';
import { begin } from '../../src/game/battle.ts';
import { openEngine } from '../../src/game/engine.ts';
import { alter, makePlan } from '../../src/game/plan.ts';
import * as R from '../../src/game/roster.ts';
import { asks, check, choose, draft, dueRolls, finish, missing, roll, sentence } from '../../src/setup/create.ts';
import { printed } from '../../src/setup/heroes.ts';
import { checkParty, quickHero } from '../../src/setup/party.ts';
import { decode, encode } from '../../src/save/codec.ts';
import { armsOf, arsenal, mean } from '../../src/ui/arms.ts';

let db: Db;
beforeAll(async () => { db = await loadDb(); expect(openEngine(db)).toEqual([]); });
/** Dice that fall as written: each entry is the face, and then low ones. */
const faces = (...l: number[]) => (n: number): number => { const x = l.shift(); return x === undefined ? 0 : Math.min(n, x) - 1; };
/** How many of each thing, and what is in which place. Two of a kind may lie in one stack or in two. */
const bag = (h: HeroRecord): string[] => { const n = new Map<string, number>(), id = (x: HeroRecord['items'][number]): string => `${x.e} ${x.qual?.join() ?? ''}`; for (const x of h.items) n.set(id(x), (n.get(id(x)) ?? 0) + x.q); return [...[...n].map(([k, q]) => `${q} ${k}`), ...h.items.filter((x) => x.slot).map((x) => `${x.slot}: ${id(x)}`)].sort(); };
const step = (m: R.Making, l: [string, string | string[]][]): R.Making => l.reduce((x, [q, a]) => R.answer(db, x, q, typeof a === 'string' ? [a] : a), m);
/** A Human Farmer Fighter with package A: STR 0 + 2 + 1 (Farmer) + 1 (Versatile) = 4, DEX 1, INT 0, SPI -1. HP 8 + 5 + 3 (Farmer) = 16. */
const farmer = (): R.Making => R.setName(step(R.start('t.1'), [['anc', 'anc.human'], ['bg', 'bg.farmer'], ['cls', 'cls.fighter'], ['anc.human.versatile', 'STR'], ['general', 'gen.shield-master'], ['talent', 'tal.fighter.shield-drill'], ['pkg', 'pkg.fighter.a']]), 'Hedgewright');

describe('one Hero', () => {
  it('is made step by step, and the numbers are those of 6.2 and 6.4', () => {
    const m = farmer(), v = R.view(db, m);
    expect(v.open).toEqual([]);
    expect(v.sheet!.ab).toEqual([4, 1, 0, -1]);
    expect([v.sheet!.hp, v.sheet!.nrg, v.sheet!.luck, v.sheet!.init]).toEqual([16, 0, 2, -1]);
    // Package A has no coins, and a Farmer has 1.
    expect([v.purse, v.coins]).toEqual([1, 1]);
    expect(R.faults(db, m)).toEqual([]);
    expect(R.whole(db, m)).toBe(true);
  });
  it('says what is open, and waits for a name', () => {
    expect(R.view(db, R.start('t.2')).hero).toBeNull();
    const m = R.setName(farmer(), ' ');
    expect(R.view(db, m).open).toEqual(['Give the Hero a name.']);
    expect(R.view(db, m).hero).not.toBeNull();
    expect(R.whole(db, m)).toBe(false);
  });
  it('names an open question as a sentence with one mark at its end', () => {
    expect(['Of which tradition?', 'Choose a class.', 'Choose a class'].map(sentence)).toEqual(['Of which tradition?', 'Choose a class.', 'Choose a class.']);
    let asked = 0, open = 0;
    for (const bg of db.backgrounds.all) for (const cls of ['cls.fighter', 'cls.wizard', 'cls.trickster']) {
      let d = draft('open'); for (const [q, a] of [['anc', 'anc.human'], ['bg', bg.id], ['cls', cls]] as const) if (asks(db, d).some((x) => x.id === q)) d = choose(db, d, q, [a]);
      asked += asks(db, d).filter((x) => /\?$/.test(x.title)).length;
      for (const x of missing(db, d)) { open++; expect(x).toMatch(/[^.?!][.?!]$/); expect(x).not.toMatch(/[.?!][.?!]/); }
    }
    expect(asked).toBeGreaterThan(0); expect(open).toBeGreaterThan(20);
  });
  it('spends no more than the starting coins', () => {
    const m = R.buyThing(db, farmer(), { e: 'pot.t1.healing-potion' });
    expect(R.view(db, m).coins).toBe(0);
    expect(() => R.buyThing(db, m, { e: 'wpn.mace' })).toThrow('Mace costs 2c, and 0c are left.');
    expect(R.view(db, R.giveBack(m, 'pot.t1.healing-potion||0')).coins).toBe(1);
    // Another class has another purse: what was bought goes back.
    expect(R.answer(db, m, 'cls', ['cls.rogue']).cart).toEqual([]);
  });
  it('holds and wears what the player says, and never what the Hero cannot', () => {
    const v = R.view(db, farmer()), slot = (h: HeroRecord, s: string): string | undefined => h.items.find((x) => x.slot === s)?.e;
    expect([slot(v.hero!, 'main'), slot(v.hero!, 'off'), slot(v.hero!, 'chest')]).toEqual(['wpn.shortsword', 'shd.targe', 'arm.ring-shirt']);
    const l = R.grips(db, v.hero!, {}), pair = l.find((g) => /Shortsword/.test(g.name) && /Dagger/.test(g.name))!;
    expect(l.filter((g) => g.on).length).toBe(1);
    const h = R.view(db, { ...farmer(), wear: { hands: pair.hands, chest: null } }).hero!;
    expect([slot(h, 'main'), slot(h, 'off')].sort()).toEqual(['wpn.dagger', 'wpn.shortsword']);
    expect(slot(h, 'chest')).toBeUndefined();
    // Somebody else's weapon in the save changes nothing.
    expect(R.view(db, { ...farmer(), wear: { hands: { both: 'wpn.greataxe||0' } } }).hero!.items.some((x) => x.e === 'wpn.greataxe')).toBe(false);
  });
  it('rises by the printed progression, and keeps only answers that still stand', () => {
    let m = R.setLevel(farmer(), 3);
    expect(R.view(db, m).open[0]).toMatch(/^Level 2: Choose 2 different ability scores/);
    m = R.answerLevel(db, m, 2, 'scores', ['STR', 'DEX']);
    expect(() => R.answerLevel(db, m, 3, 'talent', ['tal.fighter.shield-drill'])).toThrow('already');
    m = R.answerLevel(db, m, 3, 'talent', ['tal.fighter.no-escape']);
    // +3 Max HP for each Fighter Level.
    expect(R.view(db, m).sheet).toMatchObject({ hp: 22, ab: [5, 2, 0, -1] });
    // The Talent of Level 1 is changed to the one of Level 3: that one falls out, and the scores stay.
    const n = R.answer(db, m, 'talent', ['tal.fighter.no-escape']);
    expect(n.gains[0]).toEqual({ scores: ['STR', 'DEX'] });
    expect(R.view(db, n).open[0]).toMatch(/^Level 3:/);
    expect(R.answer(db, m, 'cls', ['cls.wizard']).gains).toEqual([]);
  });
  it('is the same Hero at a lower Level, and is raised the same way every time', () => {
    const m = R.answerLevel(db, R.setLevel(farmer(), 2), 2, 'scores', ['STR', 'SPI']);
    expect(R.view(db, m, { lvl: 1 }).sheet!.hp).toBe(16);
    const a = R.view(db, m, { lvl: 7 }).hero!, b = R.view(db, m, { lvl: 7 }).hero!;
    expect(a).toEqual(b);
    expect(a.lvl).toBe(7);
    expect(a.ab[3]).toBeGreaterThanOrEqual(0);
    expect(check(db, a, { fresh: true })).toEqual([]);
  });
});

describe('dice (6.5)', () => {
  it('2063: a package of the die that the Hero cannot equip breaks no advice, for any class, ancestry, and face, also after another one was taken', () => {
    let odd = 0;
    for (const c of db.classes.all) for (const a of db.ancestries.all) for (const x of [1, 3, 5]) {
      let m = R.chooseRest(db, step(R.start('t.9'), [['anc', a.id], ['bg', 'bg.noble'], ['cls', c.id]]), picker(x * 7 + 1), (q) => q.id !== 'pkg');
      m = R.rollFor(db, m, 'pkg', faces(x));
      const all = (): void => { for (const q of R.questions(db, m)) { const free = new Set(q.options.filter((o) => !o.no).map((o) => o.id)); for (const id of R.advise(db, m, q)) expect(free.has(id) || q.picked.includes(id), `${c.id} ${a.id} ${x}: ${q.id} ${id}`).toBe(true); } };
      all();
      const q = R.questions(db, m).find((y) => y.id === 'pkg')!, got = q.picked[0], other = q.options.find((o) => !o.no && o.id !== got);
      if (!R.advise(db, m, q).includes(got)) odd++;
      if (!other) continue;
      m = R.answer(db, m, 'pkg', [other.id]); all();
      m = R.answer(db, m, 'pkg', [got]); all();
      expect(R.questions(db, m).find((y) => y.id === 'pkg')!.picked).toEqual([got]);
    }
    expect(odd).toBeGreaterThan(5);
  }, 120_000);
  it('2110: each category is rolled once, and its bonus comes with it', () => {
    let m = R.rollFor(db, R.start('t.3'), 'anc', faces(5));
    expect(m.draft.a.anc).toEqual(['anc.halfling']);
    expect(R.bonuses(db, m)[0].text).toBe('Increase maximum **Luck** by **1**.');
    expect(() => R.rollFor(db, m, 'anc', faces(1))).toThrow('one roll is all');
    m = R.rollFor(db, m, 'bg', faces(1, 3));
    m = step(m, [['cls', 'cls.fighter']]);
    // Halfling INT 0 + Fighter 0 + the 1d4 of the Random Background Bonus.
    const w = R.chooseRest(db, R.setName(m, 'X'), faces());
    expect(R.view(db, w).sheet!.ab[2]).toBe(1);
    expect(R.view(db, w).sheet!.luck).toBe(3);
    // 2142: matched play ignores them, without another roll.
    expect(R.view(db, w, { matched: true }).sheet).toMatchObject({ luck: 2, ab: expect.arrayContaining([0]) });
    // Whoever chooses instead gives up the bonus, and may not roll again.
    const c = R.answer(db, m, 'anc', ['anc.halfling']);
    expect(R.bonuses(db, c).map((x) => x.what)).toEqual(['Random Background Bonus']);
    expect(R.rollNo(c, 'anc')).toMatch(/one roll/);
  });
  it('2130: a rolled class asks for a list, and rolls the Talent', () => {
    let m = R.rollFor(db, step(R.start('t.4'), [['anc', 'anc.elf'], ['bg', 'bg.noble']]), 'cls', faces(4), 4);
    expect(m.draft.a.cls).toEqual(['cls.wizard']);
    m = R.answer(db, m, 'cls.list', ['DEX']);
    expect(R.due(m)).toEqual(['cls.talent']);
    m = R.rollFor(db, m, 'cls.talent', faces(2));
    expect(m.draft.a['cls.talent']).toEqual(['gen.fleet']);
    expect(() => R.setMatched(m, true)).toThrow('stands');
  });
  it('a Hero by the dice alone is legal, with and without the bonuses', () => {
    for (let i = 1; i <= 24; i++) {
      const m = R.rollHero(db, picker(i * 77), `r.${i}`, 0, { lvl: 1 + (i % 10), matched: i % 3 === 0 }), v = R.view(db, m);
      expect([i, v.open, R.faults(db, m)]).toEqual([i, [], []]);
      expect(check(db, R.view(db, m, { matched: true }).hero!, { fresh: true, matched: true })).toEqual([]);
    }
  });
});

describe('Choose for me', () => {
  it('finishes a Hero of every class from nothing but the class, at Levels 1 and 9', () => {
    for (const k of db.classes.all) for (const lvl of [1, 9]) {
      const pick = picker(k.id.length * 31 + lvl);
      let m = R.answer(db, R.setLevel(R.start(`c.${k.id}`), lvl), 'cls', [k.id]);
      m = R.shopFor(db, R.giveName(db, R.chooseRest(db, m, pick), pick), pick);
      expect([k.id, R.view(db, m).open, R.faults(db, m)]).toEqual([k.id, [], []]);
      expect(m.draft.a.cls).toEqual([k.id]);
      expect(R.view(db, m).coins).toBeGreaterThanOrEqual(0);
    }
  });
  it('keeps what the player has chosen', () => {
    let m = step(R.start('c.1'), [['anc', 'anc.gnome'], ['bg', 'bg.hermit'], ['cls', 'cls.cleric'], ['powers', ['pow.divine.judgement']]]);
    m = R.chooseRest(db, m, picker(3));
    expect(m.draft.a.powers).toContain('pow.divine.judgement');
    expect(m.draft.a.powers.length).toBe(db.classes.get('cls.cleric').powers!.start);
  });
  it('suggests only what is legal', () => {
    const m = step(R.start('c.2'), [['anc', 'anc.human'], ['bg', 'bg.soldier'], ['cls', 'cls.fighter']]), q = R.questions(db, m).find((x) => x.id === 'general')!, l = R.advise(db, m, q);
    expect(l.length).toBeGreaterThan(2);
    expect(l.every((x) => q.options.some((o) => o.id === x && !o.no))).toBe(true);
  });
});

describe('dealt and ready-made Heroes', () => {
  it('are kept as the way they were made, and come out the same', () => {
    let n = 0;
    for (const k of db.classes.all) for (const lvl of [1, 4, 10]) {
      const x = quickHero(db, picker(++n * 13), { lvl, cls: k.id }), m = R.fromMade(db, x, x.hero.id, 0), h = R.view(db, m).hero!;
      expect(h).toMatchObject({ name: x.hero.name, anc: x.hero.anc, bg: x.hero.bg, cls: x.hero.cls, lvl, ab: x.hero.ab, hpMax: x.hero.hpMax, luckMax: x.hero.luckMax, talents: x.hero.talents, powers: x.hero.powers });
      expect([k.id, lvl, bag(h)]).toEqual([k.id, lvl, bag(x.hero)]);
    }
  });
  it('a copy of a printed Hero has its choices, and the same scores', () => {
    const l = R.readyMade(db);
    expect(l.length).toBe(24);
    for (const id of l) {
      const p = printed(db, id), m = R.likePrinted(db, id, 'own.x', 0), full = R.chooseRest(db, m, picker(5)), h = R.view(db, full).hero!;
      expect([id, m.draft.a.anc, m.draft.a.bg, m.draft.a.cls, h.ab]).toEqual([id, [p.anc], [p.bg], [p.cls], p.ab]);
      expect([id, h.talents]).toEqual([id, expect.arrayContaining(p.talents)]);
      expect([id, R.faults(db, full)]).toEqual([id, []]);
    }
  });
});

describe('parties (6.1, 6.17)', () => {
  const ids = (n: number): string => `own.${n}`;
  it('3336: a dealt party spends its pooled coins, and every Hero of it is legal alone', () => {
    for (let i = 1; i <= 8; i++) {
      const lvl = 1 + (i % 4), x = R.dealParty(db, picker(i * 9), 'Quiet Bell', ids, 0, { size: 1 + (i % 4), lvl }), r: R.Roster = { v: 1, heroes: x.heroes, parties: [x.party] };
      for (const m of x.heroes) { const v = R.view(db, m); expect([v.open, v.dropped, R.faults(db, m)]).toEqual([[], [], []]); }
      const v = R.partyView(db, r, x.party);
      expect(v.faults).toEqual([]);
      expect(v.left).toBeGreaterThanOrEqual(0);
      const t = R.takeParty(db, r, x.party);
      expect(checkParty(db, t.heroes, t.leader, { lvl, fresh: true })).toEqual([]);
      for (const h of t.heroes) expect(h.items.some((it) => it.slot)).toBe(true);
    }
  });
  it('goes into a battle at one Level, and the plan holds it', () => {
    const x = R.dealParty(db, picker(5), 'Quiet Bell', ids, 0, { size: 3, lvl: 1 }), raised = R.chooseRest(db, R.setLevel(x.heroes[0], 3), picker(2)), r: R.Roster = { v: 1, heroes: [raised, ...x.heroes.slice(1)], parties: [x.party] };
    const v = R.partyView(db, r, x.party);
    expect([v.lvl, v.members.map((y) => y.from)]).toEqual([3, [undefined, 1, 1]]);
    const t = R.takeParty(db, r, x.party, { matched: true }), p = makePlan(db, { seed: 4, mode: 'pvpve', size: 3, level: 3, parties: [t] });
    expect(p.parties[0].heroes.map((h) => h.name)).toEqual(t.heroes.map((h) => h.name));
    expect(begin(p).state.units.filter((u) => u.side === 0 && u.kind === 'hero').map((u) => u.lvl)).toEqual([3, 3, 3]);
    expect(alter(db, p, { party: R.takeParty(db, r, x.party, { lvl: 5, matched: true }), level: 5 }).parties[0].heroes.every((h) => h.lvl === 5)).toBe(true);
  });
  it('2211: takes one rare ancestry and no more, and four Heroes at most', () => {
    const own = ['anc.orc', 'anc.goblin', 'anc.human', 'anc.elf', 'anc.dwarf', 'anc.gnome'].map((a, i) => R.chooseRest(db, R.setName(R.answer(db, R.start(`p.${i}`), 'anc', [a]), `N${i}`), picker(i + 1))), r: R.Roster = { v: 1, heroes: own, parties: [] };
    expect(R.joinNo(db, r, ['p.0'], 'p.1')).toMatch(/Only one Hero of a party may have a rare ancestry, and N0 has one/);
    expect(R.joinNo(db, r, ['p.0'], 'p.2')).toBeNull();
    expect(R.joinNo(db, r, ['p.0', 'p.2', 'p.3', 'p.4'], 'p.5')).toMatch(/4 Heroes/);
    const p: R.OwnParty = { id: 'q', name: 'Q', heroes: ['p.0', 'p.1'], leader: null, cart: [], wear: {}, at: 0 };
    expect(() => R.takeParty(db, r, p)).toThrow('rare ancestry');
    expect(() => R.takeParty(db, r, { ...p, heroes: [] })).toThrow('no Heroes');
  });
  it('a portrait goes along into the battle', () => {
    const m = { ...R.likePrinted(db, 'hero.basic.ironscar', 'own.i', 0) }, full = R.chooseRest(db, m, picker(1)), h = R.view(db, full).hero!;
    expect(h.portrait).toBe('hero.basic.ironscar');
    const p = makePlan(db, { seed: 1, mode: 'pve', size: 1, level: 1, parties: [{ name: 'One', heroes: [h], leader: 0 }] });
    expect(begin(p).state.units.find((u) => u.name === h.name)!.x!.portrait).toBe('hero.basic.ironscar');
  });
});

describe('campaign (11.1.3, 11.1.6)', () => {
  it('15078: a Hero is created again by the moves of the campaign, at Level 1 and without outside dice', () => {
    for (let i = 1; i <= 16; i++) {
      const m = i % 2 ? R.rollHero(db, picker(i * 5), `k.${i}`, 0, { lvl: 1 + (i % 5) }) : R.dealHero(db, picker(i * 5), `k.${i}`, 0, { lvl: 1 + (i % 5) }), f = { matched: i % 4 < 2 };
      expect(R.campaignNo(db, m)).toBeNull();
      let d = draft('h1');
      for (const x of R.campaignMoves(db, m, d, f)) {
        if ('set' in x) d = choose(db, d, x.set, x.ids, f); else if ('roll' in x) { expect(x.roll).toBe('scrolls'); d = roll(db, d, x.roll, picker(9), f); } else if ('name' in x) d = { ...d, name: x.name };
      }
      expect(dueRolls(d, f)).toEqual([]);
      const h = finish(db, d, f).hero;
      expect(h).toMatchObject({ name: m.draft.name, anc: m.draft.a.anc[0], cls: m.draft.a.cls[0], lvl: 1 });
      expect(check(db, h, { fresh: true, matched: true })).toEqual([]);
      if (m.lvl > 1) expect(R.campaignNotes(m)[0]).toMatch(/Level 1/);
    }
    expect(R.campaignNo(db, R.chooseRest(db, R.setName(R.answer(db, R.start('k'), 'anc', ['anc.orc']), 'O'), picker(1)), { rare: true })).toMatch(/one Hero with a rare/);
  });
});

describe('keeping', () => {
  it('survives a save, and refuses what is not legal', () => {
    const x = R.dealParty(db, picker(8), 'Quiet Bell', (n) => `own.${n}`, 5, { size: 4, lvl: 2 }), r: R.Roster = { v: 1, heroes: x.heroes, parties: [x.party] }, back = R.readRoster(db, decode(encode(r)));
    expect(back).toEqual({ roster: r, bad: [] });
    const bent = structuredClone(r);
    bent.heroes[0].draft.a.general = ['gen.no-such']; bent.heroes[1].lvl = 99; (bent.heroes[2] as { cart: unknown }).cart = 'x';
    const y = R.readRoster(db, bent);
    expect(y.roster.heroes.map((m) => m.id)).toEqual(['own.3']);
    expect(y.roster.parties[0].heroes).toEqual(['own.3']);
    expect(y.bad.length).toBe(3);
    expect(R.readRoster(db, null).bad.length).toBe(1);
  });
  it('is added to a roster once, and never over somebody else', () => {
    const x = R.dealParty(db, picker(8), 'Quiet Bell', (n) => `own.${n}`, 5, { size: 2, lvl: 1 }), r: R.Roster = { v: 1, heroes: x.heroes, parties: [x.party] };
    let n = 0;
    const id = (): string => `new.${++n}`;
    expect(R.merge(r, r, id)).toEqual({ roster: r, heroes: 0, parties: 0 });
    const other = R.dealParty(db, picker(9), 'Hollow Oath', (k) => `own.${k}`, 5, { size: 2, lvl: 1 }), y = R.merge(r, { v: 1, heroes: other.heroes, parties: [other.party] }, id);
    expect([y.heroes, y.parties, y.roster.heroes.length, new Set(y.roster.heroes.map((m) => m.id)).size]).toEqual([2, 1, 4, 4]);
    expect(R.takeParty(db, y.roster, y.roster.parties[1]).heroes.map((h) => h.name)).toEqual(other.heroes.map((m) => m.draft.name));
    const c = R.copyHero(r, 'own.0', 'own.c', 6);
    expect(c.heroes[0].draft.name).toBe(`${x.heroes[0].draft.name} 2`);
    const d = R.dropHero(r, 'own.0');
    expect([d.heroes.length, d.parties[0].heroes, R.noteOf(d)]).toEqual([1, ['own.1'], '1 Hero, 1 party']);
    expect(R.pack(r, { party: x.party.id }).heroes.length).toBe(2);
  });
});

it('shows the averages of the engine for what is held, and for what could be bought', () => {
  let n = 0;
  for (const cls of db.classes.all) {
    const m = R.dealHero(db, picker(cls.name.length * 31), 'x', 1, { cls: cls.id }), h = R.view(db, m).hero!, held = h.items.find((x) => x.slot === 'both' || x.slot === 'main');
    const s = begin(makePlan(db, { seed: 1, mode: 'pve', size: 1, level: 1, variants: ['auto-setup'], parties: [{ name: 'One', heroes: [h], leader: 0 }] })).state, u = s.units[s.parties[0]!.heroes[0]], real = held && armsOf(s, u.id).filter((x) => x.i === h.items.indexOf(held));
    if (!held || !real?.length) continue;
    n++;
    const l = R.offers(db, h, R.bent(db, m)!.want, 99).filter((o) => o.worn && o.good.it.e.startsWith('wpn.')), of = arsenal(db, h, l.map((o) => o.good.it));
    expect(of(held, held.slot === 'both'), cls.name).toEqual(real);
    for (const o of l) expect(mean(of(o.good.it, !!o.both)), `${cls.name}, ${o.good.name}`).toBeGreaterThan(0);
  }
  expect(n).toBeGreaterThan(8);
});
