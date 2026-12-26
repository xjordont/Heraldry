// What the second independent reader of the Hero builder found: rolls that were lost for good, coins that did not add up, the worse weapon in hand, and sums left to the player.
import { beforeAll, describe, expect, it } from 'vitest';
import { picker } from '../../src/ai/random.ts';
import { loadDb, type Db } from '../../src/data/load.ts';
import { openEngine } from '../../src/game/engine.ts';
import * as R from '../../src/game/roster.ts';
import { holds } from '../../src/setup/create.ts';
import { arsenal } from '../../src/ui/arms.ts';
import { filled, whoOf } from '../../src/ui/reckon.ts';

let db: Db;
beforeAll(async () => { db = await loadDb(); expect(openEngine(db)).toEqual([]); });
const faces = (...l: number[]) => (n: number): number => { const x = l.shift(); return x === undefined ? 0 : Math.min(n, x) - 1; };
const step = (m: R.Making, l: [string, string][]): R.Making => l.reduce((x, [q, a]) => R.answer(db, x, q, [a]), m);
const whats = (m: R.Making): string[] => R.bonuses(db, m).map((b) => b.what);

describe('a roll that was left', () => {
  it('ancestry: comes back with its bonus and its item, however many choices lie between (2110)', () => {
    let m: R.Making | null = null;
    for (let i = 0; i < 400 && !m; i++) { const x = R.rollFor(db, R.start('t'), 'anc', picker(i)); if (x.draft.a.anc[0] === 'anc.demonborn') m = x; }
    const was = m!, dice = was.draft.dice.anc;
    expect(R.bonuses(db, was)[0].text).toContain("Demon's Horn");
    const off = step(was, [['anc', 'anc.human'], ['bg', 'bg.farmer'], ['anc', 'anc.orc']]);
    expect(whats(off)).toEqual([]);
    expect(R.leftRoll(db, off, 'anc')).toBe('anc.demonborn');
    const back = R.answer(db, off, 'anc', ['anc.demonborn']);
    expect(whats(back)).toEqual(['Random Ancestry Bonus']);
    expect(back.draft.dice.anc).toEqual(dice);
    // It is one roll still.
    expect(() => R.rollFor(db, off, 'anc', faces(1))).toThrow(/one roll/);
  });
  it('class: the list and the rolled Talent come back, and no second list can be rolled on (2130)', () => {
    let m = R.rollFor(db, step(R.start('t'), [['anc', 'anc.orc'], ['bg', 'bg.farmer']]), 'cls', faces(1), 12);
    const cls = m.draft.a.cls[0];
    m = R.rollFor(db, R.answer(db, m, 'cls.list', ['STR']), 'cls.talent', faces(1));
    const won = m.draft.a['cls.talent'][0];
    expect(() => R.answer(db, m, 'cls.list', ['DEX'])).toThrow(/one roll/);
    const other = db.classes.all.find((c) => c.id !== cls)!.id, off = R.answer(db, m, 'cls', [other]);
    expect(whats(off)).toEqual([]);
    expect(R.answer(db, off, 'cls', [cls]).draft.a['cls.talent']).toEqual([won]);
  });
  it('package: its 4 coins come back, also where the Hero cannot equip what is in it (2063)', () => {
    // A Gnome Sorcerer has too little STR for much. Every package of every class is rolled once.
    let hard = 0;
    for (const c of db.classes.all) for (const die of [1, 3, 5]) {
      const m = R.rollFor(db, step(R.start('t'), [['anc', 'anc.gnome'], ['bg', 'bg.apprentice'], ['cls', c.id]]), 'pkg', faces(die)), id = m.draft.a.pkg[0];
      const free = R.questions(db, m).find((q) => q.id === 'pkg')!.options.find((o) => o.id !== id && !o.no);
      if (!free) continue;
      const off = R.answer(db, m, 'pkg', [free.id]);
      if (R.questions(db, { ...off, fell: {} }).find((q) => q.id === 'pkg')!.options.find((o) => o.id === id)!.no) hard++;
      expect(whats(off)).toEqual([]);
      expect(whats(R.answer(db, off, 'pkg', [id])), id).toEqual(['Random Starting Package Bonus']);
    }
    expect(hard).toBeGreaterThan(0);
  });
  it('scrolls: another tradition after the roll is refused with the reason, and the first one still has them (2506)', () => {
    let m = step(R.start('t'), [['anc', 'anc.human'], ['bg', 'bg.apprentice'], ['cls', 'cls.fighter'], ['bg.apprentice', 'arcane']]);
    m = R.rollFor(db, m, 'scrolls', faces(1, 2, 3));
    expect(() => R.answer(db, m, 'bg.apprentice', ['divine'])).toThrow(/one roll/);
    const off = step(m, [['bg', 'bg.farmer'], ['bg', 'bg.apprentice']]);
    expect(off.draft.a.scrolls).toBeUndefined();
    expect(R.answer(db, off, 'bg.apprentice', ['arcane']).draft.a.scrolls).toEqual(m.draft.a.scrolls);
  });
  it('is kept with the Hero in the roster', () => {
    const h = R.rollHero(db, picker(5), 'own.a', 0), other = h.draft.a.bg[0] === 'bg.farmer' ? 'bg.sailor' : 'bg.farmer', bg = db.backgrounds.has(other) ? other : db.backgrounds.all.find((b) => b.id !== h.draft.a.bg[0])!.id;
    const off = R.chooseRest(db, R.answer(db, h, 'bg', [bg]), picker(6)), r = R.readRoster(db, JSON.parse(JSON.stringify({ v: 1, heroes: [off], parties: [] })));
    expect(r.bad).toEqual([]);
    expect(whats(R.answer(db, r.roster.heroes[0], 'bg', h.draft.a.bg))).toContain('Random Background Bonus');
    expect(R.readRoster(db, { v: 1, heroes: [{ ...off, fell: { bg: 3 } }], parties: [] }).bad).toHaveLength(1);
  });
});
describe('numbers that add up', () => {
  it('a party tells where every coin went (3336)', () => {
    for (let i = 0; i < 12; i++) {
      const heroes = [0, 1, 2].map((n) => R.dealHero(db, picker(i * 9 + n), `h${n}`, 0)), r: R.Roster = { v: 1, heroes, parties: [] }, p: R.OwnParty = { id: 'p', name: 'P', heroes: heroes.map((h) => h.id), leader: null, cart: [{ to: 'h1', it: { e: 'gear.bandages' } }], wear: {}, at: 0 };
      const v = R.partyView(db, r, p), l = v.members.flatMap((x) => x.v.spent);
      expect(v.pool - l.reduce((n, x) => n + x.price, 0)).toBe(v.left);
      expect(v.members[0].v.spent.filter((x) => x.pool)).toEqual([]);
      expect(v.members.every((x) => x.v.spent.filter((y) => !y.pool).length === x.m.cart.length)).toBe(true);
    }
  });
  it('a Longsword in both hands goes before a Quarterstaff, for whoever fights with both (3653, 3679)', () => {
    const h = { anc: 'anc.orc', cls: 'cls.paladin', ab: [4, 0, 0, 2] as [number, number, number, number], items: [{ e: 'wpn.quarterstaff', q: 1 }, { e: 'wpn.longsword', q: 1 }] };
    // 1d10 against 1d6, with the same STR.
    expect(holds(db, h as never, { fights: true, hold: 'two' })[0].x).toEqual({ both: 1 });
  });
  it('the second die of Martial Supremacy stands in the damage line from Level 4 (2732)', () => {
    const at = (lvl: number): ReturnType<ReturnType<typeof arsenal>>[0] => { const h = R.view(db, R.dealHero(db, picker(3), 'x', 0, { cls: 'cls.fighter', lvl })).hero!, it = { e: 'wpn.dagger', q: 1 }; return arsenal(db, h, [it])(it, false)[0]; };
    expect(at(1).dice).toMatch(/^1d4/);
    expect(at(4).dice).toMatch(/^2d4/);
    expect(at(4).by).toContain('Martial Supremacy');
  });
  it('Powers and Talents have the scores of the Hero in them, and Checks keep their names', () => {
    const who = { ab: [-1, 2, 0, 3], more: true };
    expect(filled('The target regains **1d10 + SPI HP**.', who, 1)).toBe('The target regains **1d10 + 3 HP**.');
    expect(filled('Deal **1d6 + INT arcane damage**.', who, 1)).toBe('Deal **1d6 arcane damage**.');
    expect(filled('**1d6 + STR**', who)).toBe('**1d6 - 1**');
    expect(filled('by **2 × SPI**, to', who)).toBe('by **6**, to');
    expect(filled('damage equal to your **DEX**, using', who)).toBe('damage equal to your **DEX** (+2), using');
    expect(filled('Target must pass a **SPI Check**.', who)).toBe('Target must pass a **SPI Check**.');
    // Caster Supremacy: one more die for a damaging Tier 0 Power, and for no other (2735).
    expect(filled('Deal **1d4 fire damage**.', who, 0)).toBe('Deal **2d4 fire damage**.');
    expect(filled('Deal **1d4 fire damage**.', who, 1)).toBe('Deal **1d4 fire damage**.');
    expect(filled('gains **Temporary HP** = 2', who, 0)).toBe('gains **Temporary HP** = 2');
    expect(filled('**1d6 + INT**', undefined)).toBe('**1d6 + INT**');
    const of = (cls: string, lvl: number): boolean => !!whoOf(db, R.view(db, R.dealHero(db, picker(3), 'x', 0, { cls, lvl })).hero!).more;
    expect([of('cls.wizard', 3), of('cls.wizard', 4), of('cls.paladin', 4), of('cls.fighter', 10)]).toEqual([false, true, false, false]);
    // No sum is left in any Power.
    for (const p of db.powers.all) for (const t of [p.effect ?? '', ...(p.empower ?? []).map((e) => e.text)]) expect(filled(t, who, p.tier), p.id).not.toMatch(/\d \+ (STR|DEX|INT|SPI)|× (STR|DEX|INT|SPI)/);
  });
});
