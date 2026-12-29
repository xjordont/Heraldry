// Making Heroes, Level gains, training, Hirelings, and party building (6.1 to 6.6, 6.10, 6.11, and 6.14 to 6.17).
// Expected values were worked out by hand from source/Heraldry_RC529.md. Numbers in comments are its lines.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { Unit } from '../../src/engine/types.ts';
import type { HeroRecord, HirelingRecord } from '../../src/engine/api.ts';
import { C, ready, table, type Table, type Who } from '../kit.ts';
import { begin } from '../../src/engine/index.ts';
import { cloneState } from '../../src/engine/clone.ts';
import { holdNo } from '../../src/engine/actors.ts';
import { ability, maxHp, maxLuck, maxNrg } from '../../src/engine/query.ts';
import { aplOf, emptyState, parties } from '../../src/engine/setup.ts';
import { clampPools, speed } from '../../src/engine/unit.ts';
import { printed } from '../../src/setup/heroes.ts';
import { answered, asks, BONUS, check, choose, draft, dress, dueRolls, equipNo, finish, gear, handsNo, isRare, itemName, missing, randomHero, RATKIN_MARK, retrace, roll, SAVANT, scoresOf, sheet, starting, stopsCasting, usesNrg, type Built, type Chance, type Draft, type Format } from '../../src/setup/create.ts';
import { apl, deployNo, dismiss, gainAsks, gainLevel, gainNo, granted, HIRELINGS_MAX, hire, hireList, hirelingLimit, hireNo, MAX_LEVEL, randomGain, train, trainingCost, trainLimit, trainNo, type Answers } from '../../src/setup/advance.ts';
import { bestLeader, buy, buyNo, callings, checkParty, covers, decider, leaderNo, lot, market, misfits, nameFor, PARTY_MAX, quickHero, quickParty, shop, STYLES, unknownNames, type Style } from '../../src/setup/party.ts';
import { readManuscript } from '../../extract/lib/source.ts';

const db = await ready();
const BOOK = readManuscript().lines;

/* ----------------------------------------------------------------- helpers */

/** A stream of numbers from a seed. */
const seeded = (seed: number): Chance => { let s = (seed * 2654435761 + 1) >>> 0; return (n) => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return Math.floor((s / 4294967296) * n); }; };
/** Dice as rolled at the table: the die and its face, in order. Another die, or one roll too many, fails the test. */
function dice(...l: [number, number][]): Chance & { left(): number } {
  let i = 0;
  const f = (n: number): number => { const x = l[i++]; if (!x) throw new Error(`Roll ${i}, a d${n}, is not expected`); if (x[0] !== n) throw new Error(`Roll ${i} is a d${n}, not a d${x[0]}`); return x[1] - 1; };
  return Object.assign(f, { left: () => l.length - i });
}
type Picks = Record<string, string | string[]>;
/** Answers every open question: as `set` says, and otherwise with the first options that are allowed. */
function fill(d: Draft, set: Picks = {}, f: Format = {}): Draft {
  for (let n = 0; n < 40; n++) {
    for (const x of dueRolls(d, f)) d = roll(db, d, x, seeded(1), f);
    const q = asks(db, d, f).find((x) => !answered(x) && !x.wait);
    if (!q) break;
    const w = set[q.id];
    d = choose(db, d, q.id, w === undefined ? q.options.filter((o) => !o.no).slice(0, q.need).map((o) => o.id) : w, f);
  }
  return d;
}
const build = (set: Picks, f: Format = {}): Built => finish(db, fill(draft('h1', 'Testwick'), set, f), f);
const hero = (set: Picks): HeroRecord => build(set).hero;
/** Answers one Level: as `set` says, and otherwise with the first options that are allowed. */
function gain(h: HeroRecord, set: Picks = {}): HeroRecord {
  const a: Answers = {};
  for (let n = 0; n < 20; n++) {
    const q = gainAsks(db, h, a).find((x) => (a[x.id] === undefined && set[x.id] !== undefined) || !answered(x));
    if (!q) break;
    a[q.id] = set[q.id] === undefined ? q.options.filter((o) => !o.no).slice(0, q.need).map((o) => o.id) : [set[q.id]].flat();
    if (gainAsks(db, h, a).find((x) => x.id === q.id && !answered(x))) throw new Error(q.title);
  }
  return gainLevel(db, h, a);
}
const to = (h: HeroRecord, lvl: number, set: Record<number, Picks> = {}): HeroRecord => { while (h.lvl < lvl) h = gain(h, set[h.lvl + 1]); return h; };
const codes = (h: HeroRecord, o = {}): string[] => check(db, h, o).map((f) => f.code);
const no = (f: () => unknown): string => { try { f(); } catch (e) { return (e as Error).message; } return ''; };
const optionNo = (d: Draft, ask: string, id: string, f: Format = {}): string | undefined => asks(db, d, f).find((x) => x.id === ask)!.options.find((x) => x.id === id)!.no;
const items = (h: Pick<HeroRecord, 'items'>): string[] => h.items.map((i) => `${i.q} ${itemName(db, i)}`);
const last = (id: string): string => id.slice(id.lastIndexOf('.') + 1);
/** A combatant of the engine made from a record. */
const unit = (h: HeroRecord): [Table, Unit] => { const t = table({ rows: ['A'], who: { A: { rec: { ...h, fixed: undefined } } } }); return [t, t.u('A')]; };
const lead = (t: Table, ...who: string[]): Table => t.set((s) => { for (const k of who) { const u = s.units[t.id(k)]; u.leader = true; s.parties[u.side]!.leader = u.id; } });
/** Plays from the start of Round 1. */
function play(t: Table): Table {
  const s = cloneState(t.s);
  s.stack = []; s.ask = null; s.round = 0;
  const x = begin(s);
  t.s = x.state; t.last = x.events; t.ev.push(...x.events);
  (t as unknown as { settle(): void }).settle();
  return t;
}
const totals = (t: Table): number[] => t.evs('initiative')[0].rolls.map((x: { total: number }) => x.total);
const foe = (o: Partial<Who> = {}): Who => ({ plain: [0, 0, 0, 0], side: 1, ...o });

const ELF_RANGER: Picks = { anc: 'anc.elf', bg: 'bg.scout', cls: 'cls.ranger', pkg: 'pkg.ranger.a', general: 'gen.keen-shot', talent: 'tal.ranger.hunters-mark', powers: ['pow.druidic.regrowth', 'pow.druidic.entangling-roots'] };
const HUMAN_FIGHTER: Picks = { anc: 'anc.human', bg: 'bg.soldier', cls: 'cls.fighter', 'anc.human.versatile': 'STR', pkg: 'pkg.fighter.a', general: 'gen.shield-master', talent: 'tal.fighter.shield-drill' };
const GNOME_WIZARD: Picks = { anc: 'anc.gnome', bg: 'bg.scholar', cls: 'cls.wizard', pkg: 'pkg.wizard.a', general: 'gen.knowledge', talent: 'tal.wizard.dimensional-step' };

/* ==================================================================== 6, 6.1 */

describe('6 and 6.1: the party', () => {
  it('rule.6 (1998): creation is chosen, not random, and a small band of such Heroes takes the field', () => {
    // 2002: ancestry, background, class, and package are chosen. Nothing is rolled, and nobody gets a bonus for a roll.
    const b = build(ELF_RANGER);
    expect(b.draft.dice).toEqual({});
    expect(b.hero).toMatchObject({ anc: 'anc.elf', bg: 'bg.scout', cls: 'cls.ranger', lvl: 1 });
    expect(check(db, b.hero, { fresh: true })).toEqual([]);
    // 2000: "each side fields a small band", which 2012 puts at 1 to 4 Heroes.
    expect(checkParty(db, [b.hero], 0, { fresh: true })).toEqual([]);
  });
  it('rule.6-1 (2008): a side has 1 to 4 Heroes, and in matched play both sides have the same number at the agreed Level', () => {
    const l = quickParty(db, seeded(3), { size: 4, lvl: 1 }).heroes, no = (h: HeroRecord[], o = {}): string[] => checkParty(db, h, 0, o).map((x) => x.code);
    // 2010: a standard campaign begins with 4 Level 1 Heroes. 2010 and 2012: other games allow 1 to 4.
    for (const n of [1, 2, 3, 4]) expect(no(l.slice(0, n))).toEqual([]);
    expect(l.map((h) => h.lvl)).toEqual([1, 1, 1, 1]);
    expect(no([])).toContain('size');
    expect(no([...l, { ...hero(ELF_RANGER), id: 'fifth' }])).toEqual(['size']);
    expect(PARTY_MAX).toBe(4);
    expect(no(l.slice(0, 3), { other: l })).toEqual(['size']);
    expect(no(l, { other: l.map((h) => to(h, 2)) })).toEqual(['level', 'level', 'level', 'level']);
    const twin = hero(ELF_RANGER);
    expect(no([twin, twin])).toEqual(['twice']);
  });
  it('rule.6-1.party-leader (2016): one Hero is nominated, keeps the part for the whole adventure, and is replaced only after a Fate', () => {
    const l = [{ id: 'a' }, { id: 'b' }, { id: 'p', entry: 'hire.porter' }];
    // 2016: one Hero has to be nominated.
    expect(checkParty(db, [hero(ELF_RANGER)], -1).map((x) => x.code)).toEqual(['leader']);
    expect(leaderNo(l, 'a')).toBe(null);
    // 2028: never a Hireling. 2024: no voluntary change, not even for another Hero.
    expect(leaderNo(l, 'p')).toBe('A Hireling cannot be Party Leader.');
    expect(leaderNo(l, 'b', { id: 'a' })).toBe('Party Leader status cannot be changed voluntarily.');
    expect(leaderNo(l, 'a', { id: 'a' })).toBe(null);
    // 2024: Die, Retire, and Triumph each ask for another one from the remaining Heroes of the Roster.
    for (const fate of ['die', 'retire', 'triumph'] as const) { expect(leaderNo(l, 'b', { id: 'a', fate })).toBe(null); expect(leaderNo(l, 'a', { id: 'a', fate })).toMatch(/nominate another/); expect(leaderNo(l, 'p', { id: 'a', fate })).toMatch(/Hireling/); }
    expect(leaderNo(l, 'x')).toMatch(/Roster/);
    // 2024 and 2026: off the battlefield, the Leader stays the Leader, and another Hero there gives INT and SPI: 10 + 3 against 12.
    const t = lead(table({ mode: 'pvpve', rows: ['CDH...B'], who: { L: { plain: [0, 0, 5, 0] }, C: { plain: [0, 0, 1, 0] }, D: { plain: [0, 0, 2, 1] }, H: { hire: 'hire.squire' }, B: foe() } }), 'L', 'B').say('D').dice([20, 10], [20, 12]);
    play(t);
    expect(t.asked.find((x) => x.side === 0 && x.point === 'units')?.options.map((o) => o.u)).toEqual([t.id('C'), t.id('D')]);
    expect(totals(t)).toEqual([13, 12]);
    expect(t.s.parties[0]!.leader).toBe(t.id('L'));
    expect(t.u('L').leader).toBe(true);
    expect(t.u('D').leader).toBeFalsy();
  });
  it('rule.6-1.initiative (2020): the INT and SPI of the Party Leader are added to the Initiative roll of the side', () => {
    // Gnome Wizard, Scholar: INT 2 + 3 + 1 = 6, SPI 0. Elf Ranger, Scout: INT 1, SPI 1. Human Fighter, Soldier: INT 0, SPI -1.
    const a = hero(GNOME_WIZARD), b = { ...hero(ELF_RANGER), id: 'h2' }, c = { ...hero(HUMAN_FIGHTER), id: 'h3' };
    expect([a, b, c].map((h) => sheet(db, h).init)).toEqual([6, 2, -1]);
    expect(bestLeader(db, [c, b, a])).toBe(2);
    expect(bestLeader(db, [b, c])).toBe(0);
    // The Fighter leads side 0 although the Wizard is there: 11 - 1 = 10. The Ranger leads side 1: 7 + 2 = 9.
    const t = table({ mode: 'pvpve', rows: ['AB...C'], who: { A: { rec: c }, B: { rec: a }, C: { side: 1, rec: b } } });
    play(lead(t, 'A', 'C').dice([20, 11], [20, 7]));
    expect(totals(t)).toEqual([10, 9]);
    expect(t.evs('initiative')[0].winner).toBe(0);
  });
  it('rule.6-1.shared-control-decisions (2022): each player decides for their own combatants, and the player of the Party Leader for the side', () => {
    const t = lead(table({ mode: 'pvpve', rows: ['AB...C'], who: { A: { plain: [0, 0, 0, 0] }, B: { plain: [0, 0, 0, 0] }, C: foe() } }), 'A', 'C').dice([20, 12], [20, 2]);
    t.stop = true;
    play(t);
    // Two players share side 0: Ann has A, who is the Party Leader, and Ben has B.
    const control = { [t.id('A')]: 'Ann', [t.id('B')]: 'Ben' }, who = (standIn?: string): string | null => decider(t.ask!, control, t.id('A'), standIn);
    // What the side chooses as a whole: who goes first, and the order of its activations.
    expect(t.ask!.point).toBe('initiative.order');
    expect(who()).toBe('Ann');
    t.answer('0');
    expect(t.ask!.point).toBe('activate');
    expect(who()).toBe('Ann');
    // B acts. That is for Ben, and Ann cannot override it.
    t.answer(String(t.id('B')));
    expect([t.ask!.point, t.ask!.u]).toEqual(['act', t.id('B')]);
    expect(who()).toBe('Ben');
    // 2026: Ann is not there, and the others nominated Ben in her place.
    expect(decider({ u: -1 }, { [t.id('B')]: 'Ben' }, t.id('A'), 'Ben')).toBe('Ben');
    expect(decider({ u: -1 }, { [t.id('B')]: 'Ben' }, t.id('A'))).toBe(null);
  });
});

/* ================================================================ 6.2 to 6.4 */

describe('6.2 to 6.4: a Hero step by step', () => {
  it('rule.6-2 (2032): ten steps in their order, with the final scores, the starting Max HP, and full resources', () => {
    // Steps 2 to 6 are questions. They come in the order ancestry, background, class, traits, Powers, Talents, and package.
    let d = draft('h1', 'Testwick');
    expect(asks(db, d).map((x) => x.id)).toEqual(['anc', 'bg', 'cls', 'powers', 'general', 'talent', 'pkg']);
    expect(asks(db, d).filter((x) => x.wait).map((x) => x.id)).toEqual(['powers', 'general', 'talent', 'pkg']);
    expect(no(() => choose(db, d, 'talent', 'tal.ranger.hunters-mark'))).toBe('Choose a class first.');
    d = choose(db, choose(db, choose(db, d, 'anc', 'anc.human'), 'bg', 'bg.shepherd'), 'cls', 'cls.cleric');
    const l = asks(db, d);
    expect(l.map((x) => x.id)).toEqual(['anc', 'bg', 'cls', 'anc.human.versatile', 'powers', 'general', 'talent', 'pkg']);
    expect(l.map((x) => x.step)).toEqual([2, 2, 2, 3, 4, 5, 5, 6]);
    expect(no(() => finish(db, d))).toMatch(/choose the ability score that gains \+1.*Choose 3 Tier 1 Powers.*Choose a General Talent.*Choose a Novice Class Talent.*Choose a starting package/);
    // 2047: Human 0/0/0/0, trait +1 SPI, Shepherd +1 SPI, Cleric 0/-1/-1/+3. SPI is 5.
    d = choose(db, d, 'anc.human.versatile', 'SPI');
    expect(scoresOf(db, d)).toEqual([0, -1, -1, 5]);
    // 2047 again: Elf -1/1/1/0, Scout +1 DEX, Ranger 0/1/0/1.
    const b = build(ELF_RANGER), h = b.hero;
    expect(h.ab).toEqual([-1, 3, 1, 1]);
    // 2051: Elf 7 + Ranger 5. Speed 6" but a Leather Coat allows 7". NRG 1 + 2 x 1. Luck 1. Initiative 1 + 1.
    expect(sheet(db, h)).toMatchObject({ hp: 12, spd: 6, nrg: 3, luck: 1, init: 2, sz: 'M' });
    // Step 8: the three Tier 0 Rituals of the Ranger, two of Tier 1, two Talents, and the equipment of package and background.
    expect(h.powers.map((p) => db.powers.get(p).tier)).toEqual([0, 0, 0, 1, 1]);
    expect(h.talents).toEqual(['gen.keen-shot', 'tal.ranger.hunters-mark']);
    // The Shortbow of the package and that of the Scout are two of a kind.
    expect(items({ items: starting(db, b.draft) })).toEqual(['1 Shortbow', '1 Elven Dagger', '1 Leather Coat', '1 Shortbow']);
    expect(h.items.find((i) => i.slot === 'both')?.e).toBe('wpn.shortbow');
    expect(h.items.find((i) => i.slot === 'chest')?.e).toBe('arm.leather-coat');
    // Step 9: the coins are for the Treasury: Ranger A gives none, and the Scout 1c.
    expect([b.coins, b.storage]).toEqual([1, []]);
    // Step 10: current values begin at the maximum.
    const [t, u] = unit(h);
    expect([u.hp, u.nrg, u.luck]).toEqual([maxHp(t.s, u), maxNrg(t.s, u), maxLuck(t.s, u)]);
    expect([u.hp, u.nrg, u.luck]).toEqual([12, 3, 1]);
  });
  it('rule.6-2 (2032): an answer that later answers do not allow is refused with the reason, and answers that no longer fit are dropped', () => {
    let d = fill(draft('h1', 'Testwick'), HUMAN_FIGHTER);
    expect(missing(db, d)).toEqual([]);
    expect(missing(db, { ...d, name: '  ' })).toEqual(['Give the Hero a name.']);
    expect(no(() => choose(db, d, 'anc', 'anc.troll'))).toMatch(/not an option/);
    expect(no(() => choose(db, d, 'general', ['gen.fleet', 'gen.crusher']))).toBe('Choose 1 at most.');
    expect(no(() => choose(db, d, 'talent', 'tal.rogue.backstab'))).toMatch(/not an option/);
    expect(no(() => choose(db, d, 'powers', []))).toMatch(/no question/);
    // Another class takes away its Talent, its package, and a General Talent of a list that the class cannot use.
    d = choose(db, d, 'cls', 'cls.wizard');
    expect(Object.keys(d.a).sort()).toEqual(['anc', 'anc.human.versatile', 'bg', 'cls']);
    expect(missing(db, d)).toHaveLength(4);
    // Another ancestry takes away the choice of its trait.
    expect(Object.keys(choose(db, d, 'anc', 'anc.elf').a).sort()).toEqual(['anc', 'bg', 'cls']);
  });
  it('rule.6-3.equipment-eligibility (2059): there are no proficiencies, only score requirements, and Small Heroes cannot use Heavy equipment', () => {
    const who = (anc: string, ab: [number, number, number, number]) => ({ anc, ab }), it = (e: string) => ({ e, q: 1 });
    // 3653: a Longsword asks for STR 3. 3652: a Scimitar for STR 2 and DEX 3. Class has no part in it.
    expect(equipNo(db, who('anc.elf', [3, 0, 0, 0]), it('wpn.longsword'))).toBe(null);
    expect(equipNo(db, who('anc.elf', [2, 0, 0, 0]), it('wpn.longsword'))).toBe('The Longsword needs STR 3, and this Hero has STR 2.');
    expect(equipNo(db, who('anc.elf', [2, 2, 0, 0]), it('wpn.scimitar'))).toBe('The Scimitar needs DEX 3, and this Hero has DEX 2.');
    expect(equipNo(db, who('anc.elf', [1, 0, 0, 0]), it('arm.ring-shirt'))).toMatch(/STR 2/);
    // 2061: Small Heroes and Heavy weapons, whatever the STR.
    const heavy = db.weapons.all.filter((w) => gear(db).weapon(it(w.id))?.traits.includes('heavy'));
    expect(heavy.length).toBeGreaterThan(3);
    for (const w of heavy) { expect(equipNo(db, who('anc.gnome', [9, 9, 0, 0]), it(w.id))).toMatch(/is Heavy, and a Small Hero/); expect(equipNo(db, who('anc.orc', [9, 9, 0, 0]), it(w.id))).toBe(null); }
    // 2061: it may be carried all the same. Equipped, it breaks a rule.
    const h = hero(ELF_RANGER), sword = (slot?: 'main') => ({ ...h, items: [...h.items.map((i) => ({ ...i, ...(i.slot === 'both' ? { slot: undefined } : {}) })), { e: 'wpn.longsword', q: 1, ...(slot ? { slot } : {}) }] });
    expect(codes(sword())).toEqual([]);
    expect(check(db, sword('main'))).toEqual([{ code: 'equip', line: 2061, text: 'The Longsword needs STR 3, and this Hero has STR -1.' }]);
  });
  it('rule.6-3.equipment-eligibility (2059): a chosen package must be legal, a rolled one is kept, and what cannot be equipped goes to Storage', () => {
    // Elf Paladin, Scholar: STR -1 + 1 = 0. 2972: Package A has a Mace (STR 1) and a Ring Shirt (STR 2). C has a Quarterstaff, a Targe, and a Gambeson.
    const set: Picks = { anc: 'anc.elf', bg: 'bg.scholar', cls: 'cls.paladin' }, d = [...Object.entries(set)].reduce((x, [k, v]) => choose(db, x, k, v), draft('h1', 'Testwick'));
    expect(scoresOf(db, d)).toEqual([0, 0, 2, 1]);
    expect(optionNo(d, 'pkg', 'pkg.paladin.a')).toBe('The Mace needs STR 1, and this Hero has STR 0. A chosen package must hold only weapons, armour, and shields that the Hero can equip.');
    expect(optionNo(d, 'pkg', 'pkg.paladin.b')).toMatch(/Longsword needs STR 3/);
    expect(optionNo(d, 'pkg', 'pkg.paladin.c')).toBe(undefined);
    expect(no(() => choose(db, d, 'pkg', 'pkg.paladin.a'))).toMatch(/Mace/);
    // 2063: a rolled package is not rolled again. The Mace and the Ring Shirt go to Storage, and the Targe is used.
    const r = finish(db, fill(roll(db, d, 'pkg', dice([6, 1]))));
    expect(r.draft.a.pkg).toEqual(['pkg.paladin.a']);
    expect(items({ items: r.storage })).toEqual(['1 Mace', '1 Ring Shirt']);
    expect(items(r.hero).sort()).toEqual(['1 Quarterstaff', '1 Targe']);
    expect(check(db, r.hero, { fresh: true })).toEqual([]);
    // 2063: any other starting item, such as the Scimitar of a Nomad (STR 2 and DEX 3), begins in Storage without a word against the package.
    const n = build({ anc: 'anc.elf', bg: 'bg.nomad', cls: 'cls.wizard', pkg: 'pkg.wizard.a' });
    expect(items({ items: n.storage })).toEqual(['1 Scimitar']);
    // Bandages, coins, and other things without a requirement are never in the way.
    expect(items(n.hero)).toEqual(['1 Quarterstaff', '1 Bandages', '1 Magnifying Glass']);
  });
  it('rule.6-3.equipment-eligibility (2063): every ancestry, background, and class leaves at least one package to choose', () => {
    const shut: string[] = [];
    let closed = 0;
    for (const a of db.ancestries.all) for (const b of db.backgrounds.all) for (const k of db.classes.all) {
      const d: Draft = { id: 'x', name: 'X', a: { anc: [a.id], bg: [b.id], cls: [k.id] }, dice: {} }, o = asks(db, d).find((x) => x.id === 'pkg')!.options;
      if (o.every((x) => x.no)) shut.push(`${a.name} ${b.name} ${k.name}`);
      closed += o.filter((x) => x.no).length;
    }
    expect(shut).toEqual([]);
    expect(closed).toBeGreaterThan(1000);
  });
  it('rule.6-3.starting-state (2067): a new Hero is of Level 1 with 0 Wounds', () => {
    const h = hero(ELF_RANGER);
    expect(h).toMatchObject({ lvl: 1, wounds: 0, injuries: [] });
    expect(codes({ ...h, wounds: 1 }, { fresh: true })).toEqual(['wounds']);
    expect(codes({ ...h, injuries: [3] }, { fresh: true })).toEqual(['injuries']);
    // After a battle both are ordinary.
    expect(codes({ ...h, wounds: 2, injuries: [3] })).toEqual([]);
    expect(codes({ ...h, lvl: 0 })).toEqual(['level']);
    expect(codes({ ...h, lvl: 11 })).toEqual(['level']);
  });
  it('rule.6-4 (2071): Initiative Bonus is INT + SPI, and Base Max NRG is Level + twice the Primary Casting Score, never below 0', () => {
    // Every line of the record.
    const h = hero(GNOME_WIZARD);
    expect(Object.keys(h).sort()).toEqual(['ab', 'anc', 'bg', 'cls', 'hpMax', 'id', 'injuries', 'items', 'luckMax', 'lvl', 'name', 'nrgMax', 'powers', 'talents', 'wounds']);
    // Gnome Wizard, Scholar: INT 6, SPI 0. NRG 1 + 12. HP 7 + 2. Speed 5", and no armour. Size S.
    expect(sheet(db, h)).toEqual({ hp: 9, nrg: 13, luck: 1, spd: 5, sz: 'S', init: 6, ab: [-2, -1, 6, 0], cast: 'INT' });
    // Level 7 with INT 6: 7 + 12, and 4 more of the Automatic Ability (2737).
    expect(sheet(db, { ...h, lvl: 7 }).nrg).toBe(23);
    // Dwarf Trickster, Pauper: INT 0 + 1 is 1, so 3. Orc Trickster: INT -2 + 1 = -1, and 1 - 2 is less than 0.
    expect(sheet(db, hero({ anc: 'anc.dwarf', bg: 'bg.pauper', cls: 'cls.trickster' })).nrg).toBe(3);
    const o = hero({ anc: 'anc.orc', bg: 'bg.pauper', cls: 'cls.trickster' });
    expect(o.ab[2]).toBe(-1);
    expect(sheet(db, o).nrg).toBe(0);
    // Martial classes have 0, whatever their scores and Level. The Apprentice gives them no NRG either (2506).
    for (const k of ['cls.fighter', 'cls.rogue', 'cls.berserker', 'cls.assassin']) expect(sheet(db, { ...hero({ anc: 'anc.gnome', bg: 'bg.apprentice', cls: k }), lvl: 9 }).nrg).toBe(0);
    expect(sheet(db, hero({ anc: 'anc.gnome', bg: 'bg.apprentice', cls: 'cls.wizard', pkg: 'pkg.wizard.a', general: 'gen.knowledge', talent: 'tal.wizard.dimensional-step' })).nrg).toBe(15);
    // 2096: Max HP never falls below 1.
    expect(sheet(db, { ...h, hpMax: -4 }).hp).toBe(1);
  });
  it('rule.6-4 (2094): a lower maximum lowers the current value, and a higher one restores nothing', () => {
    const h = hero(GNOME_WIZARD), [t] = unit(h);
    t.set((s) => { const u = s.units[t.id('A')]; u.hp = 9; u.nrg = 13; u.luck = 1; });
    t.run((g) => { const u = g.s.units[t.id('A')]; u.hpMax -= 3; u.nrgMax -= 5; u.luckMax -= 1; clampPools(g, u); });
    expect([t.u('A').hp, t.u('A').nrg, t.u('A').luck]).toEqual([6, 8, 0]);
    expect([maxHp(t.s, t.u('A')), maxNrg(t.s, t.u('A')), maxLuck(t.s, t.u('A'))]).toEqual([6, 8, 0]);
    // A Level raises the maximums. The current HP on the record stays where it was.
    const up = gain({ ...h, hp: 4 }, { scores: ['INT', 'SPI'] });
    expect([up.hp, up.hpMax]).toEqual([4, 11]);
    expect(sheet(db, up).nrg).toBe(2 + 2 * 7);
  });
});

/* ======================================================================= 6.5 */

/** The lists of 6.12 from top to bottom (2619 to 2667). */
const LISTS: Record<string, string[]> = {
  STR: ['Bulwark', 'Crusher', 'Firm Stance', 'Vicious', 'Shield Master', 'Counter Attack', 'Heavy Strike', 'Headlong Rush', 'Topple', 'Weapon Specialist'],
  DEX: ['Acrobatic', 'Fleet', 'Keen Shot', 'Finesse Strike', 'Skirmisher', 'Tumble', 'Camouflage', 'Marksman', 'Dodge Roll', 'Surprise Attack'],
  INT: ['Observant', 'Field Scholar', 'Tutelage', 'Tactician', 'Knowledge', 'Savvy', 'Explorer', 'Combat Assessment', 'Sharp Mind', 'Channel Energy'],
  SPI: ['Conviction', 'Courageous', 'Guiding Presence', 'Inner Light', 'Indomitable Spirit', 'Resist Power', 'Stoicism', 'Intercessor', 'Inspiration', 'Beast Keeper'],
};
const HALFLING: Picks = { anc: 'anc.halfling', bg: 'bg.soldier', cls: 'cls.fighter', pkg: 'pkg.fighter.c', general: 'gen.crusher', talent: 'tal.fighter.no-escape' };
/** The same answers, with the given categories rolled. */
function rolled(set: Picks, what: string[], pick: Chance, f: Format & { die?: number } = {}): Built {
  let d = draft('h1', 'Testwick');
  for (const k of ['anc', 'bg', 'cls', 'pkg'] as const) d = what.includes(k) ? roll(db, d, k, pick, f) : choose(db, d, k, set[k], f);
  if (set['cls.list'] && what.includes('cls') && !f.matched) d = roll(db, choose(db, d, 'cls.list', set['cls.list']), 'cls.talent', pick);
  return finish(db, fill(d, set, f), f);
}

describe('6.5: random creation and its bonuses', () => {
  const plain = build(HALFLING);
  it('rule.6-5 (2104): chosen creation is the default, and each category that is rolled grants its own bonus', () => {
    // Halfling Fighter, Soldier: STR -1 + 1 + 2, DEX 1 + 1, INT 0, SPI 1 - 1. HP 6 + 5. Luck 2. Fighter C has 4c and the Soldier 1c.
    expect([plain.hero.ab, plain.hero.hpMax, plain.hero.luckMax, plain.coins, plain.hero.talents.length]).toEqual([[2, 2, 0, 0], 11, 2, 5, 2]);
    const facts = (b: Built): unknown[] => [b.hero.ab, b.hero.luckMax, b.coins, b.hero.talents.length];
    // Ancestry alone: d10, 5 is a Halfling with +1 Luck.
    expect(facts(rolled(HALFLING, ['anc'], dice([10, 5])))).toEqual([[2, 2, 0, 0], 3, 5, 2]);
    // Background alone: d20, 4 is the Soldier, and d4, 1 is +1 STR.
    expect(facts(rolled(HALFLING, ['bg'], dice([20, 4], [4, 1])))).toEqual([[3, 2, 0, 0], 2, 5, 2]);
    // Class alone: 1 on any die is the Fighter, who gets one more Talent.
    expect(facts(rolled({ ...HALFLING, 'cls.list': 'STR' }, ['cls'], dice([6, 1], [10, 8]), { die: 6 }))).toEqual([[2, 2, 0, 0], 2, 5, 3]);
    // Package alone: d6, 5 is C, with +4c.
    expect(facts(rolled(HALFLING, ['pkg'], dice([6, 5])))).toEqual([[2, 2, 0, 0], 2, 9, 2]);
    // 2140: all four at once.
    const all = rolled({ ...HALFLING, 'cls.list': 'STR' }, ['anc', 'bg', 'cls', 'pkg'], dice([10, 6], [20, 4], [4, 1], [12, 1], [6, 6], [10, 8]));
    expect(facts(all)).toEqual([[3, 2, 0, 0], 3, 9, 3]);
    expect(all.hero.talents).toEqual(['gen.crusher', 'gen.headlong-rush', 'tal.fighter.no-escape']);
    for (const b of [plain, all]) expect(check(db, b.hero, { fresh: true })).toEqual([]);
    // Whoever chooses after all gives the bonus back.
    let d = roll(db, draft('h1', 'Testwick'), 'anc', dice([10, 5]));
    d = fill(choose(db, d, 'anc', 'anc.halfling'), HALFLING);
    expect(finish(db, d).hero.luckMax).toBe(2);
  });
  it('rule.6-5.random-ancestry-bonus (2117): only the roll gives the bonus of the table, and the choice gives none', () => {
    const set = (anc: string): Picks => ({ ...HALFLING, anc, pkg: 'pkg.fighter.c' });
    for (const [face, second, anc] of [[1, 9, 'anc.human'], [5, 0, 'anc.halfling'], [7, 0, 'anc.dwarf'], [8, 0, 'anc.elf']] as const) {
      const r = rolled(set(anc), ['anc'], dice([10, face], ...(second ? [[10, second] as [number, number]] : []))), c = build(set(anc));
      expect(r.hero.anc).toBe(anc);
      const made = (b: Built): string => JSON.stringify([b.hero.luckMax, items(b.hero).sort(), b.coins]);
      expect(made(r)).not.toBe(made(c));
      expect(c.hero.items.every((i) => !i.e.startsWith('trinket.') && !i.qual?.some((q) => /masterwork|elven/.test(q)))).toBe(true);
    }
  });
  it('rule.6-5.random-background-bonus (2121): 1d4 gives +1 to STR, DEX, INT, or SPI', () => {
    for (const [face, ab] of [[1, [3, 2, 0, 0]], [2, [2, 3, 0, 0]], [3, [2, 2, 1, 0]], [4, [2, 2, 0, 1]]] as const) {
      const b = rolled(HALFLING, ['bg'], dice([20, 4], [4, face]));
      expect(b.hero.ab).toEqual(ab);
      expect(check(db, b.hero, { fresh: true })).toEqual([]);
      // Matched play allows no such point (2142).
      expect(codes(b.hero, { matched: true })).toEqual(['ability.many']);
    }
    // 2063: the scores with the bonus decide what can be equipped. A Longsword asks for STR 3, and Demonborn 0, Nomad 1, and Paladin 1 make 2.
    const d = (y: number): Draft => choose(db, choose(db, roll(db, choose(db, draft('h1', 'T'), 'anc', 'anc.demonborn'), 'bg', dice([20, 2], [4, y])), 'cls', 'cls.paladin'), 'anc.demonborn.fiendish-legacy', asks(db, choose(db, draft('x'), 'anc', 'anc.demonborn')).find((x) => x.id === 'anc.demonborn.fiendish-legacy')!.options[0].id);
    expect(optionNo(d(1), 'pkg', 'pkg.paladin.b')).toBe(undefined);
    expect(optionNo(d(2), 'pkg', 'pkg.paladin.b')).toMatch(/Longsword needs STR 3/);
  });
  it('rule.6-5.random-class-bonus (2130): 1d10 on a list of choice, from any list, and again for a duplicate or for NRG that the Hero does not have', () => {
    const start = (cls: string, face: number): Draft => roll(db, choose(db, choose(db, draft('h1', 'T'), 'anc', 'anc.elf'), 'bg', 'bg.scholar'), 'cls', dice([12, face]), {});
    // Any of the four lists may be chosen, whatever the archetype, and the lists are counted from top to bottom.
    for (const [list, names] of Object.entries(LISTS)) names.forEach((name, i) => {
      const d = choose(db, start('cls.wizard', 4), 'cls.list', list);
      expect(db.talents.get(roll(db, d, 'cls.talent', dice([10, i + 1])).a['cls.talent'][0]).name).toBe(name);
    });
    // 2132: a Fighter rolls again for Channel Energy (10) and for Sharp Mind (9), and keeps Tactician (4) although INT is no Martial list.
    let d = roll(db, choose(db, start('cls.fighter', 1), 'cls.list', 'INT'), 'cls.talent', dice([10, 10], [10, 9], [10, 4]));
    expect(d.dice['cls.talent']).toEqual([10, 9, 4]);
    let b = finish(db, fill(d));
    expect(b.hero.talents.filter((t) => t.startsWith('gen.'))).toEqual(['gen.bulwark', 'gen.tactician']);
    expect(check(db, b.hero, { fresh: true })).toEqual([]);
    expect(codes(b.hero, { fresh: true, matched: true })).toEqual(expect.arrayContaining(['general.many', 'general.list']));
    // Resist Power (SPI 6) costs NRG as well.
    expect(roll(db, choose(db, start('cls.fighter', 1), 'cls.list', 'SPI'), 'cls.talent', dice([10, 6], [10, 7])).a['cls.talent']).toEqual(['gen.stoicism']);
    // A duplicate: the Fighter has Crusher (STR 2) already.
    d = choose(db, choose(db, start('cls.fighter', 1), 'cls.list', 'STR'), 'general', 'gen.crusher');
    d = roll(db, d, 'cls.talent', dice([10, 2], [10, 3]));
    expect(d.a['cls.talent']).toEqual(['gen.firm-stance']);
    // The other way round, the rolled Talent cannot be chosen again.
    expect(optionNo(roll(db, choose(db, start('cls.fighter', 1), 'cls.list', 'STR'), 'cls.talent', dice([10, 2])), 'general', 'gen.crusher')).toBe('This Hero has Crusher already.');
    // Another list, another roll. Weapon Specialist asks for its category all the same.
    d = roll(db, choose(db, d, 'cls.list', 'STR'), 'cls.talent', dice([10, 10]));
    expect(asks(db, d).map((x) => x.id)).toContain('gen.weapon-specialist');
    b = finish(db, fill(d, { 'gen.weapon-specialist': 'piercing' }));
    expect(b.hero.picks).toEqual({ 'gen.weapon-specialist': 'piercing' });
    // Until the list is chosen and the Talent rolled, the Hero is not finished.
    d = start('cls.fighter', 1);
    expect(missing(db, d)[0]).toMatch(/choose a General Talent list to roll on/);
    expect(dueRolls(choose(db, d, 'cls.list', 'DEX'))).toEqual(['cls.talent']);
  });
  it('rule.6-5.random-starting-package-bonus (2136): 1d6 gives package A, B, or C and +4c, and matched play ignores every bonus', () => {
    for (const k of db.classes.all) for (const [x, letter] of [[1, 'a'], [2, 'a'], [3, 'b'], [4, 'b'], [5, 'c'], [6, 'c']] as const) {
      const b = rolled({ anc: 'anc.human', bg: 'bg.farmer', cls: k.id }, ['pkg'], dice([6, x]));
      expect(b.draft.a.pkg).toEqual([`pkg.${last(k.id)}.${letter}`]);
      // 2138: +4c, on top of the coins of the package and 1c of the Farmer.
      expect(b.coins).toBe(db.packages.get(b.draft.a.pkg[0]).coins + 1 + 4);
    }
    expect(no(() => roll(db, draft('h'), 'pkg', dice([6, 1])))).toBe('Choose a class first.');
    // 2142: the tables may be used in matched play, but no bonus is rolled or given.
    const f = { matched: true }, set = { ...HALFLING, pkg: 'pkg.fighter.c' }, b = rolled(set, ['anc', 'bg', 'cls', 'pkg'], dice([10, 5], [20, 4], [12, 1], [6, 5]), f), c = build(set, f);
    expect(asks(db, b.draft, f).some((x) => x.id === 'cls.list')).toBe(false);
    expect({ ...b.hero }).toEqual({ ...c.hero });
    expect(b.coins).toBe(5);
    expect(check(db, b.hero, { fresh: true, matched: true })).toEqual([]);
    // A Dwarf gets no Masterwork, a Human no trinket, and a Gnome no special item.
    for (const x of [1, 7, 8, 9]) expect(rolled(set, ['anc'], dice([10, x]), f).hero.items.every((i) => !i.qual?.length && /^(wpn|arm|shd|gear)\./.test(i.e))).toBe(true);
    // With +1 Luck a Halfling is illegal there.
    expect(codes(rolled(set, ['anc'], dice([10, 5])).hero, f)).toEqual(['luck']);
  });
});

/* ================================================================= the tables */

describe('6.6, 6.10, and 6.11: the tables that creation rolls on', () => {
  const anc = (...l: [number, number][]): Draft => roll(db, draft('h1', 'Testwick'), 'anc', dice(...l));
  it('rule.6-6.random-ancestry-table (2148): 1 to 4 Human, 5 and 6 Halfling, 7 Dwarf, 8 Elf, 9 Gnome, and 10 a rare ancestry', () => {
    expect([1, 2, 3, 4, 5, 6, 7, 8].map((x) => last(anc([10, x], ...(x < 5 ? [[10, 1] as [number, number]] : [])).a.anc[0]))).toEqual(['human', 'human', 'human', 'human', 'halfling', 'halfling', 'dwarf', 'elf']);
    // Human: the trinket of 6.7. Holy Wafers come five at a time (2184), and the Simple Ring is worn at once (2185).
    const trinkets = ['Glyph of Resurrection', 'Immortal Candle', 'Awakening Bell', 'Telescoping Pole', 'Strange Slippers', 'Mysterious Key', 'Holy Wafer', 'A Simple Ring', "Demon's Horn", 'Heirloom Shortsword'];
    trinkets.forEach((name, i) => {
      const b = finish(db, fill(anc([10, 2], [10, i + 1]), { ...HUMAN_FIGHTER, anc: 'anc.human' })), it = b.hero.items.find((x) => x.e.startsWith('trinket.'))!;
      expect([itemName(db, it).replace(/ [x\u00d7]5$/, ''), it.q]).toEqual([name, i === 6 ? 5 : 1]);
      expect(!!it.slot).toBe(i === 7 || (i === 9 && it.slot === 'main'));
      expect(equipNo(db, { anc: 'anc.human', ab: [0, 0, 0, 0] }, it)).toBe(null);
      expect(check(db, b.hero, { fresh: true })).toEqual([]);
    });
    // Halfling: maximum Luck 2 + 1.
    expect(finish(db, fill(anc([10, 6]), HALFLING)).hero.luckMax).toBe(3);
  });
  it('rule.6-6.random-ancestry-table (2157): a rolled Dwarf makes one starting weapon, armour, or shield Masterwork, and a rolled Elf one weapon or metal armour Elven', () => {
    const opts = (d: Draft): string[] | undefined => asks(db, d).find((x) => x.id === 'anc.item')?.options.map((o) => o.name);
    // Dwarf Fighter A, Soldier: every weapon, the shield, and the armour. The choice comes after all starting items are known.
    let d = anc([10, 7]);
    expect(opts(d)).toBe(undefined);
    d = fill(choose(db, choose(db, d, 'bg', 'bg.soldier'), 'cls', 'cls.fighter'), { pkg: 'pkg.fighter.a', 'anc.item': '1:shd.targe', general: 'gen.crusher' });
    expect(opts(d)).toEqual(['Shortsword', 'Targe', 'Ring Shirt', 'Dagger', 'Spear']);
    let b = finish(db, d);
    expect(b.hero.items.find((i) => i.e === 'shd.targe')?.qual).toEqual(['qual.a.masterwork']);
    expect(b.hero.items.filter((i) => i.qual?.length)).toHaveLength(1);
    expect(check(db, b.hero, { fresh: true })).toEqual([]);
    // Elf Fighter A: no shield. The Ring Shirt is metal.
    d = fill(choose(db, choose(db, anc([10, 8]), 'bg', 'bg.soldier'), 'cls', 'cls.fighter'), { pkg: 'pkg.fighter.a', 'anc.item': '2:arm.ring-shirt', general: 'gen.crusher' });
    expect(opts(d)).toEqual(['Shortsword', 'Ring Shirt', 'Dagger', 'Spear']);
    expect(itemName(db, finish(db, d).hero.items.find((i) => i.e === 'arm.ring-shirt')!)).toBe('Elven Ring Shirt');
    // Elf Ranger A, Scout: the Elven Dagger has a quality already, and a Leather Coat is no metal. Of two Shortbows, one is made Elven.
    d = fill(choose(db, choose(db, anc([10, 8]), 'bg', 'bg.scout'), 'cls', 'cls.ranger'), { pkg: 'pkg.ranger.a', 'anc.item': '0:wpn.shortbow' });
    expect(opts(d)).toEqual(['Shortbow', 'Shortbow']);
    expect(items(finish(db, d).hero).sort()).toEqual(['1 Elven Dagger', '1 Elven Shortbow', '1 Leather Coat', '1 Shortbow']);
    // One of a stack of three Handaxes: the others stay as they were.
    d = fill(choose(db, choose(db, anc([10, 7]), 'bg', 'bg.pauper'), 'cls', 'cls.berserker'), { pkg: 'pkg.berserker.c', 'anc.item': '0:wpn.handaxe' });
    b = finish(db, d);
    expect(b.hero.items.filter((i) => i.e === 'wpn.handaxe').map((i) => [itemName(db, i), i.q]).sort()).toEqual(expect.arrayContaining([['Masterwork Handaxe', 1]]));
    expect(b.hero.items.filter((i) => i.e === 'wpn.handaxe').reduce((n, i) => n + i.q, 0)).toBe(3);
    // Owner, D-200: a quality on a set of Throwing Knives applies to every knife in it.
    const set = finish(db, fill(choose(db, choose(db, anc([10, 7]), 'bg', 'bg.pauper'), 'cls', 'cls.psion'), { pkg: 'pkg.psion.c', 'anc.item': '2:wpn.throwing-knives' })).hero.items.filter((i) => i.e === 'wpn.throwing-knives');
    expect(set.map((i) => [i.q, i.qual])).toEqual([[3, ['qual.w.masterwork']]]);
    // 2157: nothing is eligible, so 4c. A Dwarf Artisan with Wizard B has one weapon, which their own craft made Masterwork (2490): 1 + 1 + 4.
    d = fill(choose(db, choose(db, anc([10, 7]), 'bg', 'bg.artisan'), 'cls', 'cls.wizard'), { pkg: 'pkg.wizard.b' });
    expect(opts(d)).toBe(undefined);
    b = finish(db, d);
    expect([items(b.hero), b.coins]).toEqual([['1 Masterwork Quarterstaff', '2 Torch', '1 Hammer'], 6]);
  });
  it('rule.6-6.random-ancestry-table (2154): a rolled Gnome rolls twice for Tier 1 Special Items and keeps one', () => {
    let d = fill(choose(db, choose(db, anc([10, 9], [10, 1], [10, 3]), 'bg', 'bg.scholar'), 'cls', 'cls.wizard'), { pkg: 'pkg.wizard.a', 'anc.keep': 'itm.gravebell-gorget' });
    expect(asks(db, d).find((x) => x.id === 'anc.keep')?.options.map((o) => o.id)).toEqual(['itm.witchglass-lenses', 'itm.gravebell-gorget']);
    const b = finish(db, d);
    expect(b.hero.items.filter((i) => i.e.startsWith('itm.')).map((i) => i.e)).toEqual(['itm.gravebell-gorget']);
    expect(check(db, b.hero, { fresh: true })).toEqual([]);
    // The same result twice leaves nothing to choose from but that one.
    d = anc([10, 9], [10, 2], [10, 2]);
    expect(asks(db, d).find((x) => x.id === 'anc.keep')?.options.map((o) => o.id)).toEqual(['itm.deadhand-gauntlets']);
    expect(no(() => choose(db, d, 'anc.keep', 'itm.witchglass-lenses'))).toMatch(/not an option/);
  });
  it('rule.6-6.rare-ancestry-table (2161): a second d10 for Goblin, Orc, Ratkin, Deep Elf, Demonborn, and Drakeblood, each with a gift', () => {
    const who = ['goblin', 'goblin', 'orc', 'orc', 'ratkin', 'ratkin', 'deep-elf', 'deep-elf', 'demonborn', 'drakeblood'];
    who.forEach((x, i) => { const d = anc([10, 10], [10, i + 1]); expect([last(d.a.anc[0]), d.dice.anc]).toEqual([x, [10, i + 1]]); });
    const made = (face: number, set: Picks = {}): Built => finish(db, fill(choose(db, choose(db, anc([10, 10], [10, face]), 'bg', 'bg.pauper'), 'cls', 'cls.fighter'), { pkg: 'pkg.fighter.c', ...set })), base = (a: string): Built => build({ anc: a, bg: 'bg.pauper', cls: 'cls.fighter', pkg: 'pkg.fighter.c' });
    const extra = (face: number, a: string): string[] => { const l = items(base(a).hero); return items(made(face).hero).filter((x) => !l.includes(x)).sort(); };
    // 2163: Goblin Luck 2, the Pauper 1, and 1 for the roll.
    expect([base('anc.goblin').hero.luckMax, made(1).hero.luckMax]).toEqual([3, 4]);
    expect(extra(4, 'anc.orc')).toEqual(['1 Masterwork Handaxe', '1 Ring Shirt']);
    expect(extra(8, 'anc.deep-elf')).toEqual(['1 Masterwork Dagger', '5 Basic Venom']);
    expect(extra(9, 'anc.demonborn')).toEqual(["1 Demon's Horn"]);
    expect(extra(10, 'anc.drakeblood')).toEqual(['1 Hide Cuirass', '1 Masterwork Spear']);
    // 2165: the bite of a rolled Ratkin poisons. The engine finds the rule by its mark.
    expect([made(5).hero.marks, base('anc.ratkin').hero.marks]).toEqual([[RATKIN_MARK], undefined]);
    // The mark is the entry of the table itself, because a rule has to belong to a printed entry.
    expect(RATKIN_MARK).toBe('rule.6-6.rare-ancestry-table');
    expect(C.rules.has(RATKIN_MARK)).toBe(true);
    for (let x = 1; x <= 10; x++) expect(check(db, made(x).hero, { fresh: true })).toEqual([]);
    // 2211: a second rare ancestry is over the limit. The whole ancestry result is rolled again until it is legal, and it cannot be chosen.
    const f = { rare: true }, d = roll(db, draft('h2'), 'anc', dice([10, 10], [10, 3], [10, 10], [10, 9], [10, 5]), f);
    expect([d.a.anc, d.dice.anc]).toEqual([['anc.halfling'], [5]]);
    expect(asks(db, draft('h2'), f)[0].options.filter((o) => o.no).map((o) => o.name)).toEqual(['Goblin', 'Orc', 'Ratkin', 'Deep Elf', 'Demonborn', 'Drakeblood']);
    expect(no(() => choose(db, draft('h2'), 'anc', 'anc.orc', f))).toBe('Only one Hero of a party may have a rare ancestry.');
  });
  it('rule.6-10.random-background-table (2397): 1d20 for one of twenty backgrounds', () => {
    const l = ['Farmer', 'Nomad', 'Sailor', 'Soldier', 'Smuggler', 'Courier', 'Scout', 'Performer', 'Artisan', 'Scholar', 'Apprentice', 'Alchemist', 'Believer', 'Hermit', 'Cultist', 'Shepherd', 'Merchant', 'Noble', 'Pauper', 'Vagabond'];
    l.forEach((name, i) => { const d = roll(db, draft('h'), 'bg', dice([20, i + 1], [4, 1])); expect([db.backgrounds.get(d.a.bg[0]).name, d.dice]).toEqual([name, { bg: [i + 1], 'bg.bonus': [1] }]); });
    expect(db.backgrounds.all.map((b) => b.name).sort()).toEqual([...l].sort());
    // 2506: a Martial Apprentice chooses a tradition once and rolls 3 of its Tier 1 scrolls, duplicates allowed. Others get 2 NRG instead.
    let d = choose(db, choose(db, choose(db, draft('h', 'T'), 'anc', 'anc.dwarf'), 'bg', 'bg.apprentice'), 'cls', 'cls.fighter');
    d = choose(db, d, 'bg.apprentice', 'divine');
    expect(dueRolls(d)).toEqual(['scrolls']);
    const n = db.scrolls.all.filter((x) => x.tier === 1 && x.id.startsWith('scr.divine.')).length;
    d = roll(db, d, 'scrolls', dice([n, 2], [n, 2], [n, n]));
    const b = finish(db, fill(d, { pkg: 'pkg.fighter.a' })), s = b.hero.items.filter((i) => i.e.startsWith('scr.divine.t1.'));
    expect(s.map((i) => i.q).sort()).toEqual([1, 2]);
    expect(asks(db, choose(db, d, 'cls', 'cls.wizard')).some((x) => x.id === 'bg.apprentice')).toBe(false);
  });
  it('rule.6-11 (2582): the class is rolled on a d4, d6, d8, d10, or d12, whichever the player picks', () => {
    const l = ['Fighter', 'Rogue', 'Cleric', 'Wizard', 'Berserker', 'Ranger', 'Paladin', 'Druid', 'Psion', 'Sorcerer', 'Assassin', 'Trickster'];
    for (const die of [4, 6, 8, 10, 12]) expect(Array.from({ length: die }, (_, i) => db.classes.get(roll(db, draft('h'), 'cls', dice([die, i + 1]), { die }).a.cls[0]).name)).toEqual(l.slice(0, die));
    for (const die of [2, 5, 20]) expect(no(() => roll(db, draft('h'), 'cls', seeded(1), { die }))).toBe('Choose d4, d6, d8, d10, or d12 for the class.');
    expect(asks(db, draft('h')).find((x) => x.id === 'cls')?.dice).toEqual([4, 6, 8, 10, 12]);
  });
});

/* ============================================================== 6.14 and 6.15 */

describe('6.14 and 6.15: party Level and Hirelings', () => {
  it('rule.6-14 (3240): APL is the average Level of the Heroes of the Active Party, rounded down, and nobody else counts', () => {
    const l = (...n: number[]): { lvl: number }[] => n.map((lvl) => ({ lvl }));
    // 3242 to 3246: 1 + 2 + 2 + 2 = 7, and 7 / 4 = 1.75. 3 + 4 = 7, and 7 / 2 = 3.5.
    expect([apl(l(1, 2, 2, 2)), apl(l(3, 4)), apl(l(5)), apl(l(10, 1, 1)), apl(l(4, 4, 4, 4))]).toEqual([1, 3, 5, 4, 4]);
    expect(apl(l(1, 2, 2, 2))).toBe(aplOf([1, 2, 2, 2]));
    // 3248: a Hireling and a Summon change nothing. The engine reads Heroes alone: 3 and 4 make 3.
    const base = hero(ELF_RANGER), s = emptyState({ seed: 1, mode: 'pve', profile: 'core', scenario: 'test', size: 2 }, table({ rows: ['A'], who: { A: { plain: [0, 0, 0, 0] } } }).s.map);
    const hirelings: HirelingRecord[] = [1, 2, 3].map((n) => ({ id: `p${n}`, entry: 'hire.porter', name: `Porter ${n}` }));
    parties(s, { parties: [{ side: 0, name: 'Party', heroes: [{ ...to(base, 3), id: 'a' }, { ...to(base, 4), id: 'b' }], hirelings, leader: 0 }] });
    expect([s.units.length, s.apl]).toEqual([5, 3]);
    // 3240: the Town Phase goes on with the APL of the party that finished the adventure, whoever is swapped in. It is a number that `trainNo` is given.
    expect(trainLimit({ lvl: 1 }, 4)).toBe(4);
  });
  it('rule.6-15 (3252): Hirelings are hired by SPI and coin, 8 in the Stronghold, and by the number of Heroes in the field', () => {
    // 15570 to 15584 and 15623 to 15633: 15 Specialists and 11 Animal Companions, which are a subtype of Hireling (3256).
    const all = hireList(db), of = (id: string): unknown => { const x = all.find((y) => y.id === id)!; return [x.minSpi, x.cost, x.kind]; };
    expect([all.length, all.filter((x) => x.kind === 'companion').length]).toEqual([26, 11]);
    expect([of('hire.porter'), of('hire.squire'), of('hire.archer'), of('hire.priest'), of('pet.war-hound')]).toEqual([[2, 12, 'specialist'], [3, 32, 'specialist'], [4, 48, 'specialist'], [7, 96, 'specialist'], [3, 32, 'companion']]);
    // 15537: 1 TAP and the listed cost.
    const got = hire(db, 'hire.squire', 's1', [], { coins: 40, tap: 2 });
    expect(got).toEqual({ roster: [{ id: 's1', entry: 'hire.squire', name: 'Squire' }], coins: 8, tap: 1 });
    expect(hireNo(db, 'hire.squire', [], { coins: 31, tap: 1 })).toBe('Squire costs 32c, and the Treasury holds 31c.');
    expect(hireNo(db, 'hire.squire', [], { coins: 99, tap: 0 })).toBe('Recruiting a Hireling costs 1 TAP, and none is left.');
    // 15539: 8 in the roster, Animal Companions included. Dismissal makes room, and gives nothing back.
    const eight: HirelingRecord[] = Array.from({ length: 8 }, (_, i) => ({ id: `x${i}`, entry: i % 2 ? 'pet.war-hound' : 'hire.porter', name: `X${i}` }));
    expect(HIRELINGS_MAX).toBe(8);
    expect(hireNo(db, 'hire.porter', eight, { coins: 99, tap: 9 })).toMatch(/holds 8 Hirelings, Animal Companions included, and it is full/);
    expect(no(() => hire(db, 'hire.porter', 'y', eight, { coins: 99, tap: 9 }))).toMatch(/full/);
    expect(hireNo(db, 'hire.porter', dismiss(eight, 'x3'), { coins: 99, tap: 9 })).toBe(null);
    // 15549 to 15552: 4 Heroes take 4, one each. 3 take 3, one each. 2 take 4, two each. 1 takes 3.
    expect([4, 3, 2, 1].map((n) => hirelingLimit(db, n))).toEqual([{ max: 4, perHero: 1 }, { max: 3, perHero: 1 }, { max: 4, perHero: 2 }, { max: 3, perHero: 3 }]);
    const h = [5, 5, 3, 1].map((spi, i): HeroRecord => ({ ...hero(ELF_RANGER), id: `h${i}`, name: `Hero ${i}`, ab: [0, 0, 0, spi] })), n = (k: number, entry = 'hire.squire'): HirelingRecord[] => Array.from({ length: k }, (_, i) => ({ id: `s${i}`, entry, name: `S${i}` }));
    expect(deployNo(db, h.slice(0, 2), n(4), { s0: 'h0', s1: 'h0', s2: 'h1', s3: 'h1' })).toBe(null);
    expect(deployNo(db, h.slice(0, 2), n(4), { s0: 'h0', s1: 'h0', s2: 'h0', s3: 'h1' })).toBe('In a party of 2, one Hero commands 2 Hirelings at most, and Hero 0 has 3.');
    expect(deployNo(db, h.slice(0, 3), n(4), { s0: 'h0', s1: 'h1', s2: 'h2', s3: 'h0' })).toBe('A party of 3 may take 3 Hirelings, and this one takes 4.');
    expect(deployNo(db, h.slice(0, 1), n(3), { s0: 'h0', s1: 'h0', s2: 'h0' })).toBe(null);
    // 15558 and 15560: the SPI on the Hero sheet has to reach the Min SPI. The Squire asks for 3, and the Sellsword for 4.
    expect(deployNo(db, h, n(1), { s0: 'h3' })).toBe('S0 follows a Hero with SPI 3 or higher, and Hero 3 has SPI 1.');
    expect(deployNo(db, h, n(1), { s0: 'h2' })).toBe(null);
    expect(deployNo(db, h, n(1, 'hire.sellsword'), { s0: 'h2' })).toMatch(/SPI 4 or higher/);
    expect(deployNo(db, h, n(1), {})).toMatch(/needs a Hero of this party/);
    // 3265: no Levels.
    expect(trainNo(db, n(1)[0], 2, 5, { coins: 999, tap: 9 })).toBe('Hirelings do not gain Levels.');
  });
  it('rule.6-15 (3252): in battle a Hireling has 2 AP and a flat AV, is never the Party Leader, and flees when every Hero of its party is down', () => {
    const t = table({ rows: ['AB..HG'], who: { A: { plain: [0, 0, 0, 0], hp: 1 }, H: { hire: 'hire.squire' }, G: { hire: 'hire.guard' }, B: foe({ plain: [9, 0, 0, 0], rec: { items: [{ e: 'wpn.longsword', q: 1 }] } }) } }), h = t.u('H'), g = t.u('G');
    // 3263 and 3264: the Squire has 2 AP, 10 HP, and AV 1. The Guard has AV 2 and a Heater Shield (d8 AD) for Block. 3273: scores that are not printed are 0.
    expect([h.kind, h.apMax, h.hp, h.av]).toEqual(['hireling', 2, 10, 1]);
    expect([g.av, g.x?.shieldAd, h.x?.shieldAd]).toEqual([2, 8, undefined]);
    expect((['STR', 'DEX', 'INT', 'SPI'] as const).map((a) => ability(t.s, h, a))).toEqual([0, 0, 0, 0]);
    expect(t.s.parties[0]!.heroes).toEqual([t.id('A')]);
    // 3271: the last Hero falls. Both Hirelings leave with HP above 0, and nobody counts them as reduced to 0 HP.
    t.start('B').dice([10, 5, 'Longsword'], [20, 5]).act('attack:0', 'A');
    expect(t.u('A').hp).toBe(0);
    expect([t.u('H').at, t.u('H').hp, t.u('G').at, t.u('G').hp]).toEqual(['gone', 10, 'gone', 12]);
    expect(t.evs('note').filter((e) => e.k === 'flees').map((e) => [e.u, e.ent])).toEqual([[t.id('H'), 'rule.6-15'], [t.id('G'), 'rule.6-15']]);
    // With another Hero on their feet, nobody flees.
    const u = table({ rows: ['AB..HC'], who: { A: { plain: [0, 0, 0, 0], hp: 1 }, C: { plain: [0, 0, 0, 0] }, H: { hire: 'hire.squire' }, B: foe({ plain: [9, 0, 0, 0], rec: { items: [{ e: 'wpn.longsword', q: 1 }] } }) } });
    u.start('B').dice([10, 5, 'Longsword'], [20, 5]).act('attack:0', 'A');
    expect([u.u('A').hp, u.u('H').at]).toEqual([0, 'in']);
  });
});

/* ============================================================== 6.13 and 6.16 */

/** Starting HP Bonus and Max HP Gained per Level, by class (2750, 2787, 2824, 2861, 2898, 2936, 2974, 3012, 3050, 3088, 3127, 3182 and the lines after each). */
const HP: Record<string, [number, number]> = { fighter: [5, 3], berserker: [6, 2], rogue: [3, 2], assassin: [3, 2], ranger: [5, 2], cleric: [3, 2], paladin: [6, 3], wizard: [2, 2], psion: [3, 2], trickster: [3, 2], sorcerer: [3, 2], druid: [5, 2] };
/** Tier 1 Powers at Level 1, by class, and the Levels at which Tier 2 and Tier 3 open. */
const CASTS: Record<string, [number, number, number]> = { cleric: [3, 5, 9], wizard: [4, 5, 9], psion: [3, 5, 9], sorcerer: [3, 5, 9], druid: [3, 5, 9], ranger: [2, 7, 99], paladin: [2, 7, 99], trickster: [2, 7, 99] };
const COINS = [16, 24, 32, 40, 48, 56, 64, 72, 80];

describe('6.13 and 6.16: gaining Levels', () => {
  it('rule.6-16 (3279): Levels come only from training, from Level 1 to Level 10', () => {
    const h = to(hero(HUMAN_FIGHTER), 10);
    expect([hero(HUMAN_FIGHTER).lvl, h.lvl, MAX_LEVEL]).toEqual([1, 10, 10]);
    expect(gainAsks(db, h)).toEqual([]);
    expect(gainNo(db, h, {})).toBe('Testwick is of Level 10, the highest there is.');
    expect(no(() => gainLevel(db, h, {}))).toMatch(/highest/);
    // 3303: no Level above 10, not even with the coins for it.
    expect(trainNo(db, h, 11, 10, { coins: 999, tap: 9 })).toMatch(/highest/);
    expect(trainNo(db, to(h.lvl === 10 ? hero(HUMAN_FIGHTER) : h, 9), 11, 10, { coins: 999, tap: 9 })).toBe('No Hero can be trained above Level 10.');
  });
  it('rule.6-16.gaining-a-level (3285): every class at every Level: Max HP, Talents, scores, Automatic Abilities, and Powers', () => {
    for (const k of db.classes.all) {
      const id = last(k.id), [first, more] = HP[id], cast = CASTS[id];
      let h = hero({ anc: 'anc.human', bg: 'bg.farmer', cls: k.id, 'anc.human.versatile': 'STR' });
      const start = [...h.ab], count = (tier: string): number => h.talents.filter((t) => db.talents.get(t).cls && db.talents.get(t).tier === tier).length;
      for (let lvl = 1; lvl <= 10; lvl++) {
        if (lvl > 1) {
          const g = granted(db, h);
          // 2722: one Automatic Ability at Level 4 and one at Level 7. Nobody chooses it.
          expect([g.lvl, g.hp, g.abilities.length]).toEqual([lvl, more, lvl === 4 || lvl === 7 ? 1 : 0]);
          const asked = gainAsks(db, h).map((x) => [x.id, x.step, x.need]), want: unknown[] = [];
          // 2702 to 2711 for step 3, and 5382 with the class entries for step 4.
          if (lvl === 2 || lvl === 10) want.push(['scores', 3, 2]);
          if ([3, 5, 7, 9].includes(lvl)) want.push(['talent', 3, 1]);
          if ([4, 6, 8].includes(lvl)) want.push(['choice', 3, 1]);
          if (cast && [3, 5, 7, 9].includes(lvl)) want.push(['learn', 4, 1]);
          if (cast) want.push(['swap.out', 4, 1]);
          expect(asked).toEqual(want);
          h = gain(h, [4, 6, 8].includes(lvl) ? { choice: lvl === 6 ? 'scores' : 'general', scores: 'DEX' } : {});
        }
        // 3288: Human 8, and the class.
        expect(h.hpMax).toBe(8 + first + more * (lvl - 1));
        expect([count('novice'), count('adept'), count('master')]).toEqual([lvl >= 3 ? 2 : 1, lvl >= 7 ? 2 : lvl >= 5 ? 1 : 0, lvl >= 9 ? 1 : 0]);
        expect(h.talents.filter((t) => t.startsWith('gen.')).length).toBe(1 + (lvl >= 4 ? 1 : 0) + (lvl >= 8 ? 1 : 0));
        // Two points at Level 2, one here at Level 6, and two at Level 10.
        expect(h.ab.reduce((a, b) => a + b, 0) - start.reduce((a, b) => a + b, 0)).toBe((lvl >= 2 ? 2 : 0) + (lvl >= 6 ? 1 : 0) + (lvl >= 10 ? 2 : 0));
        expect(h.powers.length).toBe(cast ? 3 + cast[0] + [3, 5, 7, 9].filter((x) => x <= lvl).length + (h.talents.includes(SAVANT) ? 2 : 0) : 0);
        // 3291 and 2092: NRG is worked out again. 2737: 4 more for Casters from Level 7. 2736: a Hybrid's casting score is 1 higher from Level 7.
        const s = sheet(db, h), score = k.cast ? h.ab[['STR', 'DEX', 'INT', 'SPI'].indexOf(k.cast)] : 0;
        if (k.archetype === 'Martial') expect(s.nrg).toBe(0);
        else if (!h.talents.some((t) => BONUS[t]?.(lvl).nrg)) expect(s.nrg).toBe(k.archetype === 'Caster' ? Math.max(0, lvl + 2 * score) + (lvl >= 7 ? 4 : 0) : Math.max(0, lvl + 2 * (score + (lvl >= 7 ? 1 : 0))));
        expect(s.init).toBe(s.ab[2] + s.ab[3]);
        expect(check(db, h, { fresh: true })).toEqual([]);
      }
    }
  });
  it('rule.6-16.gaining-a-level (3285): what a Level refuses, in plain words', () => {
    let h = hero(HUMAN_FIGHTER);
    // 2703: two different scores.
    expect(gainNo(db, h, { scores: ['STR'] })).toBe('Choose 2 different ability scores that gain +1.');
    expect(gainNo(db, h, { scores: ['STR', 'STR'] })).toMatch(/only once/);
    expect(gainNo(db, h, { scores: ['STR', 'DEX'], talent: ['tal.fighter.no-escape'] })).toBe('Level 2 does not ask for "talent".');
    h = gain(h, { scores: ['STR', 'DEX'] });
    // Soldier +1, Fighter 2/1/0/-1, Human +1 STR, and the gain.
    expect(h.ab).toEqual([5, 2, 0, -1]);
    // 2713: at Level 3 a Novice Talent, of the own class, and not twice. Adept Talents wait for Level 5, and Master Talents for Level 9.
    expect(gainNo(db, h, { talent: ['tal.fighter.shield-drill'] })).toBe('This Hero has Shield Drill already.');
    expect(gainNo(db, h, { talent: ['tal.fighter.guard-break'] })).toMatch(/not an option/);
    expect(gainNo(db, h, { talent: ['tal.rogue.backstab'] })).toMatch(/not an option/);
    h = gain(h, { talent: 'tal.fighter.no-escape' });
    // 2705: at Level 4 a General Talent or +1, not both. 2609: STR and DEX lists for a Fighter. 2615: not twice.
    expect(gainNo(db, h, { choice: ['general'], general: ['gen.fleet'], scores: ['STR'] })).toBe('Level 4 does not ask for "scores".');
    expect(gainNo(db, h, { choice: ['general'], general: ['gen.shield-master'] })).toBe('This Hero has Shield Master already.');
    expect(gainNo(db, h, { choice: ['general'], general: ['gen.inner-light'] })).toBe('Martial classes choose from the STR and DEX lists, and Inner Light is on the SPI list.');
    expect(gainNo(db, h, { choice: ['general'], general: ['gen.weapon-specialist'] })).toMatch(/choose a category/);
    expect(gain(h, { choice: 'general', general: 'gen.weapon-specialist', 'gen.weapon-specialist': 'slashing' }).picks).toMatchObject({ 'gen.weapon-specialist': 'slashing' });
    // Talents that ask for another one: Death Mark for Marked for Death, Twin Hunt for Hunter's Mark, and Great Shape for Wild Shape.
    for (const [cls, talent, id, name] of [['cls.assassin', 'tal.assassin.poison-hand', 'tal.assassin.death-mark', 'Marked for Death'], ['cls.druid', 'tal.druid.thornwhip', 'tal.druid.great-shape', 'Wild Shape']]) {
      const x = to(hero({ anc: 'anc.elf', bg: 'bg.pauper', cls, talent }), 8, { 3: { talent: cls === 'cls.assassin' ? 'tal.assassin.vanish' : 'tal.druid.verdant-ward' } });
      expect(gainAsks(db, x).find((q) => q.id === 'talent')!.options.find((o) => o.id === id)?.no).toContain(`requires ${name}`);
    }
    // 2610 and 2611: a Caster chooses from INT and SPI, and a Hybrid from any list.
    expect(optionNo(fill(draft('w', 'W'), GNOME_WIZARD), 'general', 'gen.fleet')).toMatch(/Caster classes choose from the INT and SPI lists/);
    expect(asks(db, fill(draft('r', 'R'), ELF_RANGER)).find((x) => x.id === 'general')!.options.filter((o) => o.no)).toEqual([]);
    expect(optionNo(fill(draft('f', 'F'), HUMAN_FIGHTER), 'general', 'gen.sharp-mind')).toBeTruthy();
    expect(db.talents.all.filter((t) => !t.cls && usesNrg(t)).map((t) => t.name).sort()).toEqual(['Channel Energy', 'Resist Power', 'Sharp Mind']);
  });
  it('rule.6-16.gaining-a-level (3290): the Power of a new Level comes from an open tier, and one known Power may be replaced', () => {
    // A Wizard knows 3 Cantrips and 4 Spells of Tier 1, one more at Levels 3, 5, 7, and 9, and Tier 2 opens at Level 5 (5383, 5388).
    let h = hero({ ...GNOME_WIZARD, powers: ['pow.arcane.arcane-bolt', 'pow.arcane.burning-hands', 'pow.arcane.mage-armour', 'pow.arcane.phase-step'] });
    const at = (x: HeroRecord, a: Answers, id: string): string[] => gainAsks(db, x, a).find((q) => q.id === id)!.options.filter((o) => !o.no).map((o) => o.id), tiers = (l: string[]): number[] => [...new Set(l.map((p) => db.powers.get(p).tier))].sort();
    // 5384: only Tier 1 to 3 may be given up, and what takes its place belongs to the same tradition and an open tier.
    expect(at(h, {}, 'swap.out').sort()).toEqual(h.powers.filter((p) => db.powers.get(p).tier === 1).sort());
    const into = at(h, { 'swap.out': ['pow.arcane.arcane-bolt'] }, 'swap.in');
    expect(tiers(into)).toEqual([1]);
    expect(into.every((p) => p.startsWith('pow.arcane.') && !h.powers.includes(p))).toBe(true);
    expect(gainNo(db, h, { scores: ['INT', 'DEX'], 'swap.out': ['pow.arcane.arcane-bolt'] })).toBe('Choose the Power that takes its place.');
    const s = gainLevel(db, h, { scores: ['INT', 'DEX'], 'swap.out': ['pow.arcane.arcane-bolt'], 'swap.in': ['pow.arcane.arcane-snare'] });
    expect([s.powers.length, s.powers.includes('pow.arcane.arcane-bolt'), s.powers.includes('pow.arcane.arcane-snare')]).toEqual([7, false, true]);
    expect(check(db, s, { fresh: true })).toEqual([]);
    h = to(h, 4);
    expect(h.powers).toHaveLength(8);
    // Level 5 opens Tier 2 for the new Power and for the one that is replaced. One Power cannot be learned twice at once (5385).
    expect(tiers(at(h, {}, 'learn'))).toEqual([1, 2]);
    expect(gainNo(db, h, { talent: ['tal.wizard.quick-cast'], learn: ['pow.arcane.fireball'], 'swap.out': ['pow.arcane.phase-step'], 'swap.in': ['pow.arcane.fireball'] })).toBe('This Hero knows Fireball already.');
    // Two Powers of Tier 2 at Level 5 are the most. A Hero with three of them has broken a rule.
    const two = gainLevel(db, h, { talent: ['tal.wizard.quick-cast'], learn: ['pow.arcane.fireball'], 'swap.out': ['pow.arcane.phase-step'], 'swap.in': ['pow.arcane.haste'] });
    expect(check(db, two, { fresh: true })).toEqual([]);
    const low = two.powers.find((p) => db.powers.get(p).tier === 1)!, high = db.powers.all.find((p) => p.trad === 'arcane' && p.tier === 2 && !two.powers.includes(p.id))!.id;
    expect(codes({ ...two, powers: two.powers.map((p) => (p === low ? high : p)) }, { fresh: true })).toEqual(['power.tier']);
    // Hybrids reach Tier 2 at Level 7 and never Tier 3. Casters reach Tier 3 at Level 9.
    const r = to(hero(ELF_RANGER), 6), c = to(two, 8);
    expect([tiers(at(to(hero(ELF_RANGER), 4), {}, 'learn')), tiers(at(r, {}, 'learn')), tiers(at(to(r, 8), {}, 'learn')), tiers(at(c, {}, 'learn'))]).toEqual([[1], [1, 2], [1, 2], [1, 2, 3]]);
    // Spell Savant (3027): two more Spells, at whichever Level the Talent is taken.
    const v = gain(gain(hero(GNOME_WIZARD)), { talent: 'tal.wizard.spell-savant' });
    expect(v.powers).toHaveLength(3 + 4 + 2 + 1);
    expect(check(db, v, { fresh: true })).toEqual([]);
  });
  it('rule.6-16.train (3299): 1 TAP and the Training Cost give one Hero one Level', () => {
    const h = hero(HUMAN_FIGHTER), a: Answers = { scores: ['STR', 'DEX'] };
    // Level 1 to 2 costs 16c.
    const r = train(db, h, 2, 1, { coins: 20, tap: 3 }, [a]);
    expect([r.hero.lvl, r.coins, r.tap]).toEqual([2, 4, 2]);
    expect(trainNo(db, h, 2, 1, { coins: 15, tap: 3 })).toBe('The training costs 16c, and the Treasury holds 15c.');
    expect(trainNo(db, h, 2, 1, { coins: 16, tap: 0 })).toBe('Train costs 1 TAP, and none is left.');
    // 3301: not two Levels, unless the Hero is below the APL.
    expect(trainNo(db, h, 3, 1, { coins: 99, tap: 3 })).toMatch(/one Train action gives Testwick one Level/i);
    expect(trainNo(db, to(h, 4), 6, 4, { coins: 999, tap: 3 })).toMatch(/one Level/);
    expect(trainNo(db, h, 1, 3, { coins: 99, tap: 3 })).toBe('Testwick is of Level 1 already.');
    // A Hero at or above the APL still gains one.
    expect(trainNo(db, to(h, 4), 5, 2, { coins: 40, tap: 1 })).toBe(null);
    // 3285 asks for the choices of the Level too, and nothing is paid when one is missing.
    expect(no(() => train(db, h, 2, 1, { coins: 20, tap: 3 }, []))).toBe('Choose 2 different ability scores that gain +1.');
    expect(no(() => train(db, h, 3, 1, { coins: 99, tap: 3 }, [a, a]))).toMatch(/one Level/);
  });
  it('rule.6-16.catch-up-training (3309): a Hero below the APL of the Town Phase may gain several Levels up to it in one Train action, and pays for each', () => {
    const h = to(hero(HUMAN_FIGHTER), 2), l: Answers[] = [];
    let x = h;
    while (x.lvl < 5) { const a = randomGain(db, x, seeded(x.lvl)); l.push(a); x = gainLevel(db, x, a); }
    // Level 2 to 5 at APL 5: 24 + 32 + 40 = 96, and 1 TAP.
    expect(trainingCost(db, 2, 5)).toBe(96);
    const r = train(db, h, 5, 5, { coins: 100, tap: 1 }, l);
    expect([r.hero, r.coins, r.tap]).toEqual([x, 4, 0]);
    expect(trainNo(db, h, 5, 5, { coins: 95, tap: 1 })).toBe('The training costs 96c, and the Treasury holds 95c.');
    // Any number up to the APL, and not one above it. The APL stays what it was while the Hero climbs.
    for (const n of [3, 4, 5]) expect(trainNo(db, h, n, 5, { coins: 999, tap: 1 })).toBe(null);
    expect(trainNo(db, h, 6, 5, { coins: 999, tap: 1 })).toBe('Catch-Up Training goes up to the APL of this Town Phase, which is 5.');
    // At the APL there is nothing to catch up with. One below it is one Level.
    expect([trainLimit({ lvl: 5 }, 5), trainLimit({ lvl: 4 }, 5), trainLimit({ lvl: 7 }, 5), trainLimit({ lvl: 10 }, 10)]).toEqual([6, 5, 8, 10]);
  });
  it('rule.6-16.training-cost (3317): 16c for Level 2, and 8c more for each Level after it, up to 80c for Level 10', () => {
    expect(COINS.map((_, i) => trainingCost(db, i + 1, i + 2))).toEqual(COINS);
    // All nine together: 16 + 24 + 32 + 40 + 48 + 56 + 64 + 72 + 80.
    expect(trainingCost(db, 1, 10)).toBe(432);
    expect(trainingCost(db, 4, 4)).toBe(0);
  });
});

/* ====================================================================== 6.17 */

/** What a built Hero should own: starting items without those in Storage, a Club that costs nothing, and what was bought. */
const count = (l: readonly { e: string; q: number; qual?: readonly string[] }[]): Record<string, number> => { const out: Record<string, number> = {}; for (const i of l) { const k = itemName(db, i as never); out[k] = (out[k] ?? 0) + i.q; } return out; };
const priceOf = new Map(market(db).map((x) => [x.name, x]));

describe('6.17: party building for one-off play', () => {
  it('rule.6-17 (3331): equal numbers and Levels, free Level gains, pooled coins, no Hirelings, and one rare ancestry', () => {
    const o = { size: 4, lvl: 6 }, a = quickParty(db, seeded(11), o), b = quickParty(db, seeded(12), o), say = (l: HeroRecord[], x = {}): string[] => checkParty(db, l, 0, { fresh: true, ...x }).map((f) => f.code);
    // 3333 and 3334: as many Heroes as the other side, all at the agreed Level.
    expect(say(a.heroes, { other: b.heroes })).toEqual([]);
    expect(say(a.heroes.slice(1), { other: b.heroes })).toEqual(['size']);
    expect(say(a.heroes, { lvl: 5 })).toEqual(['level', 'level', 'level', 'level']);
    expect(a.heroes.map((h) => h.lvl)).toEqual([6, 6, 6, 6]);
    // 3335: Level 1 first, and then one gain for each Level, without a Training Cost: the pool holds starting coins alone.
    for (const m of a.made) { expect(m.gains).toHaveLength(5); expect(retrace(db, m, gainLevel)).toEqual([]); }
    expect(a.pool).toBe(a.made.reduce((n, m) => n + db.packages.get(m.draft.a.pkg[0]).coins + (db.backgrounds.get(m.hero.bg).coins ?? 0), 0));
    // 3336: spent at list price, and what is left is discarded. No Hero carries coins into the adventure.
    expect(a.bought.reduce((n, x) => n + x.price, 0) + a.left).toBe(a.pool);
    expect(a.made.every((m) => m.coins === 0)).toBe(true);
    // 3339: no Hirelings, unless the scenario allows them.
    expect(say(a.heroes, { hirelings: 1 })).toEqual(['hirelings']);
    expect(say(a.heroes, { hirelings: 1, hires: true })).toEqual([]);
    // 3341 and 2211: one rare ancestry at most. The draft of Basic Mode has no such limit (16630).
    const rare = [1, 2].map((n) => ({ ...hero({ anc: n > 1 ? 'anc.orc' : 'anc.goblin', bg: 'bg.pauper', cls: 'cls.fighter' }), id: `r${n}` }));
    expect(checkParty(db, rare, 0)).toEqual([{ code: 'rare', line: 2211, text: 'A party may have only one Hero with a rare ancestry, and this one has 2: Testwick, Testwick.' }]);
    expect(checkParty(db, rare, 0, { draft: true })).toEqual([]);
    // 3342 and 2142: no bonus of random creation in matched play.
    expect(say(a.heroes, { matched: true })).toEqual([]);
    expect(say([{ ...a.heroes[0], luckMax: a.heroes[0].luckMax + 1 }], { matched: true })).toEqual(['luck']);
    // 3337: after all choices, current HP, NRG, and Luck are the final maximums.
    for (const h of a.heroes) { const [t, u] = unit(h); expect([h.hp, u.hp, u.nrg, u.luck]).toEqual([undefined, maxHp(t.s, u), maxNrg(t.s, u), maxLuck(t.s, u)]); }
  });
  it('rule.6-17 (3336): only what Buy and Sell Goods normally has is for sale, at its list price', () => {
    const l = market(db), h = hero(ELF_RANGER);
    // 15482: Tier 1 and 2 consumables, mundane equipment, gear, and enhanced items below Rare. No named special items, and no trinkets.
    expect(new Set(l.map((x) => x.it.e.split('.')[0]))).toEqual(new Set(['wpn', 'arm', 'shd', 'pot', 'psn', 'scr', 'gear']));
    for (const x of l) { if (/^(pot|psn|scr)\./.test(x.it.e)) expect(x.tier).toBeLessThan(3); expect(x.price).toBeGreaterThanOrEqual(0); expect(x.it.qual?.some((q) => /enchanted-[345]/.test(q)) ?? false).toBe(false); }
    // 3653: a Longsword is 12c. 3720: a Leather Coat 1c. 3688: Throwing Knives come three at a time. 3639: a Club is free.
    const price = (e: string): unknown[] => { const x = lot(db, { e })!; return [x.price, x.it.q]; };
    expect([price('wpn.longsword'), price('arm.leather-coat'), price('wpn.throwing-knives')[1], price('wpn.club'), price('pot.t1.healing-potion')]).toEqual([[12, 1], [1, 1], 3, [0, 1], [1, 1]]);
    const r = buy(db, h, { e: 'wpn.longsword' }, 15);
    expect([r.coins, r.hero.items.find((i) => i.e === 'wpn.longsword')?.slot, h.items.some((i) => i.e === 'wpn.longsword')]).toEqual([3, undefined, false]);
    expect(buyNo(db, { e: 'wpn.longsword' }, 11)).toBe('Longsword costs 12c, and 11c are left.');
    expect(no(() => buy(db, h, { e: 'wpn.longsword' }, 11))).toMatch(/costs 12c/);
    for (const e of ['itm.gravebell-gorget', 'pot.t3.acid', 'pot.t5.acid', 'trinket.9']) expect(buyNo(db, { e }, 9999)).toBeTruthy();
    expect(buyNo(db, { e: 'wpn.longsword', qual: ['qual.w.enchanted-3'], plus: 3 }, 9999)).toBeTruthy();
  });
});

/* ========================================================== ready-made Heroes */

/** Heroes with fewer Powers on their profile than 6.13 gives at Level 1. Gildmirror, the other Trickster, has both. */
const FEW = ['Ashborn', 'Crowwick', 'Dawnwarden', 'Embervow', 'Furrowroot', 'Galefletch', 'Gnawthought', 'Graveglass', 'Hearthbell', 'Mossgrave', 'Oathscale', 'Starcinder', 'Stormcrook', 'Thornmere', 'Thoughtwake'];
describe('the check, held against the ready-made Heroes and the printed text', () => {
  const l = db.heroes.all.filter((h) => h.profile !== 'learn').map((h) => printed(db, h.id));
  it('appendix B: the 24 Heroes are legal as Basic Mode uses them, and they hang together', () => {
    expect(l).toHaveLength(24);
    for (const h of l) {
      const x = dress(db, h);
      expect([h.name, check(db, x, { basic: true, fresh: true }).map((f) => f.text)]).toEqual([h.name, []]);
      expect([h.name, misfits(db, x).filter((y) => !/cannot cast/.test(y))]).toEqual([h.name, []]);
    }
  });
  it('appendix B (16634): outside of Basic Mode the only differences are Powers that a profile leaves out, and one scroll that is only on a profile', () => {
    // "Powers listed on a Hero profile are that Hero's known Powers for Basic Mode."
    const few = l.filter((h) => codes(dress(db, h)).includes('power.few')).map((h) => h.name).sort();
    expect(few).toEqual(FEW);
    for (const h of l) {
      const f = check(db, dress(db, h), { fresh: true });
      for (const x of f) expect(['power.few', 'item.basic']).toContain(x.code);
      expect(f.filter((x) => x.code === 'item.basic').map((x) => x.text)).toEqual(h.name === 'Crowwick' ? ['The Scroll of Minor Illusion exists only on its Basic Mode profile.'] : []);
    }
  });
  it('names every broken rule of a Hero in a sentence with its line', () => {
    const h = hero(HUMAN_FIGHTER), w = hero(GNOME_WIZARD), bad = (x: Partial<HeroRecord>, of = h): string[] => codes({ ...of, ...x }), it = (e: string, slot?: string, qual?: string[]) => ({ e, q: 1, ...(slot ? { slot } : {}), ...(qual ? { qual } : {}) }) as HeroRecord['items'][number];
    expect(bad({})).toEqual([]);
    expect(bad({ name: ' ' })).toEqual(['name']);
    expect(bad({ anc: '', bg: '', cls: '' })).toEqual(['anc', 'bg', 'cls']);
    expect(bad({ ab: [4, 2, 0, -1] })).toEqual([]); // one point more is a Random Background Bonus
    expect(bad({ ab: [5, 2, 0, -1] })).toEqual(['ability.many']);
    expect(bad({ ab: [4, 1, -1, -1] })).toEqual(['ability']);
    expect(bad({ picks: {} })).toEqual(expect.arrayContaining(['pick']));
    expect(bad({ hpMax: 14 })).toEqual(['hp']);
    expect(bad({ luckMax: 3 })).toEqual(['luck']);
    expect(bad({ talents: ['gen.shield-master'] })).toEqual(['talent.few']);
    expect(bad({ talents: ['tal.fighter.shield-drill'] })).toEqual(['general.few']);
    expect(bad({ talents: ['gen.shield-master', 'tal.fighter.shield-drill', 'tal.fighter.no-escape'] })).toEqual(['talent.many']);
    expect(bad({ talents: ['gen.shield-master', 'tal.fighter.guard-break'] })).toEqual(['talent.few', 'talent.many']);
    expect(bad({ talents: ['gen.shield-master', 'tal.rogue.backstab'] })).toEqual(['talent.class', 'talent.few']);
    expect(bad({ talents: ['gen.shield-master', 'tal.fighter.shield-drill', 'gen.nonsense'] })).toEqual(['talent.unknown']);
    expect(bad({ talents: ['gen.shield-master', 'gen.channel-energy', 'tal.fighter.shield-drill'] })).toEqual(['talent.nrg']);
    expect(bad({ talents: ['gen.shield-master', 'gen.shield-master', 'tal.fighter.shield-drill'] })).toEqual(['talent.twice']);
    expect(bad({ talents: ['gen.fleet', 'gen.crusher', 'gen.vicious', 'tal.fighter.shield-drill'] })).toEqual(['general.many']);
    expect(bad({ talents: ['gen.inner-light', 'gen.stoicism', 'tal.fighter.shield-drill'] })).toEqual(['general.list']);
    expect(bad({ powers: ['pow.arcane.arcane-bolt'] })).toEqual(['power']);
    const one = w.powers.slice(0, -1);
    expect(bad({ powers: one }, w)).toEqual(['power.few']);
    expect(bad({ powers: [...one, one[one.length - 1]] }, w)).toEqual(['power.twice', 'power.few']);
    expect(bad({ powers: w.powers.slice(1) }, w)).toEqual(['power.tier0']);
    expect(bad({ powers: [...w.powers, 'pow.arcane.arcane-snare'] }, w)).toEqual(['power.many']);
    expect(bad({ powers: [...one, 'pow.arcane.fireball'] }, w)).toEqual(['power']);
    expect(bad({ powers: [...one, 'pow.divine.smite'] }, w)).toEqual(['power']);
    // 5386: what a tome or Transcribe Lore taught stands on top.
    const more1 = (p: string): string[] => codes({ ...w, powers: [...w.powers, p] }, { taught: [p] });
    expect(more1('pow.arcane.arcane-snare')).toEqual([]);
    // 15504 and 15501: the tier has to be open, and the tradition is their own. A Fighter has none.
    expect([more1('pow.arcane.fireball'), more1('pow.divine.smite'), more1('pow.arcane.no-such-thing')]).toEqual([['power'], ['power'], ['power']]);
    expect(codes({ ...h, powers: ['pow.arcane.arcane-bolt'] }, { taught: ['pow.arcane.arcane-bolt'] })).toEqual(['power']);
    // Equipment: 3396 hands, 3388 places, 3389 five Permanent Special Items, and 3738 one Item Quality.
    expect(bad({ items: [it('wpn.shortsword', 'main'), it('wpn.dagger', 'main')] })).toEqual(['hands']);
    expect(bad({ items: [it('shd.targe', 'main'), it('shd.buckler', 'off')] })).toEqual(['hands']);
    expect(bad({ items: [it('wpn.great-falchion', 'main')] })).toEqual(['hands']);
    expect(bad({ items: [it('arm.ring-shirt', 'chest'), it('arm.leather-coat', 'chest')] })).toEqual(['place']);
    expect(bad({ items: [it('arm.ring-shirt', 'head')] })).toEqual(['place']);
    expect(bad({ items: [it('wpn.dagger', 'main', ['qual.w.masterwork', 'qual.w.elven'])] })).toEqual(['item.qualities']);
    expect(bad({ items: [it('wpn.dagger', 'main', ['qual.a.masterwork'])] })).toEqual(['item.quality']);
    expect(bad({ items: [it('shd.targe', 'off', ['qual.a.enchanted-1'])] })).toEqual(['item.quality']);
    expect(bad({ items: [it('nothing.at-all')] })).toEqual(['item.unknown']);
    expect(bad({ items: [{ e: 'wpn.dagger', q: 0 }] })).toEqual(['item.count']);
    const worn = db.specialItems.all.filter((x) => gear(db).slotOf({ e: x.id, q: 1 }) === 'ring').slice(0, 2).map((x, i) => it(x.id, `ring${i + 1}`)), more = (['head', 'cloak', 'gloves', 'boots', 'belt', 'neck'] as const).flatMap((p) => { const x = db.specialItems.all.find((y) => gear(db).slotOf({ e: y.id, q: 1 }) === p); return x ? [it(x.id, p)] : []; });
    expect(worn.length + more.length).toBeGreaterThan(5);
    expect(bad({ ab: [9, 9, 9, 9], items: [...worn, ...more].slice(0, 5) })).toEqual(['ability.many']);
    expect(bad({ ab: [9, 9, 9, 9], items: [...worn, ...more] }).filter((x) => x === 'special')).toEqual(['special']);
    expect(handsNo(db, { ...h, items: [it('wpn.dagger')] }, { main: 0, off: 0 })).toBe('One item cannot be in both hands.');
    // Every fault is a sentence with a line of the book.
    for (const f of check(db, { ...h, ab: [9, 0, 0, 0], hpMax: 1, luckMax: 9, wounds: -1, talents: [], powers: ['x'], items: [it('wpn.great-falchion', 'main')] })) { expect(f.text).toMatch(/^[A-Z].*\.$/s); expect(f.line).toBeGreaterThan(1990); }
  });
  const INJURIES = BOOK.slice(1882, 1904).flatMap((l) => { const m = /^\| (\d+) \| (.*) \|$/.exec(l); return m ? [[`inj.${m[1]}`, m[2]]] : []; });
  it('the rules that change a maximum say what the arithmetic of the sheet does with them', () => {
    const say: Record<string, string> = {
      'bg.farmer': 'Gain +3 Max HP.', 'bg.courier': 'Gain +1" SPD.', 'bg.apprentice': 'increase their Max NRG by 2', 'gen.bulwark': 'While you are equipped with metal Chest armour as defined in 7.2, increase your Max HP by 4.', 'gen.inner-light': 'increase your Max HP by 3', 'gen.fleet': 'Increase your Speed by 2".',
      'tal.paladin.aura-of-courage': 'You and allies within 4" are Immune to Frightened and gain +1" Speed.', 'tal.rogue.impossible-fortune': 'Increase your maximum Luck by 3.', 'tal.wizard.arcane-reserve': 'Increase your Max NRG by 1 + your Level.', 'tal.sorcerer.living-conduit': 'Increase your Max HP and Max NRG by 4 each.', 'cls.caster.4-max-nrg': 'Gain +4 to your Max NRG.',
      // 2040, 2053, and 2092 name items as well. 4826, 4839, 4847, 4850, 4854, 4861, 4913, and 5014.
      'itm.cloak-of-eternity': 'Gain +1 AV and +4 Max HP.', 'itm.hanged-mans-knucklebone': 'Increase your maximum Luck by 1', 'itm.boots-of-the-infinite-gale': 'Increase your Speed by 4"', 'itm.belt-of-the-titans': '+1 STR;', 'itm.amulet-of-immortality': '+5 Max HP.', 'itm.charm-of-epic-luck': 'Increase maximum Luck by 2',
      'itm.the-hollow-crown': 'While wearing The Hollow Crown, you suffer -1 SPI.', 'itm.vanes-iron-cage': 'While holding the Cage, you suffer -2 SPI.',
      // The Lingering Injuries, 1827, 1830, 1837 to 1839, and 1843.
      'inj.3': '-4 Max HP.', 'inj.6': '-2" Speed (minimum 1")', 'inj.13': '-3 Max NRG (minimum 0)', 'inj.14': 'Max Speed 4"', 'inj.15': '-2 Max HP.', 'inj.19': '-1" Speed (minimum 1")',
    };
    expect(Object.keys(BONUS).sort()).toEqual(Object.keys(say).sort());
    const all = [...db.talents.all.map((t) => [t.id, t.effect]), ...db.classAbilities.all.map((t) => [t.id, t.effect]), ...db.ancestryTraits.all.map((t) => [t.id, t.effect ?? '']), ...db.backgrounds.all.map((b) => [b.id, b.rule ?? '']), ...db.specialItems.all.map((i) => [i.id, i.effect]), ...INJURIES].map(([id, x]) => [id, x.replace(/\*/g, '')]), text = new Map(all as [string, string][]);
    for (const [id, x] of Object.entries(say)) expect(text.get(id)).toContain(x);
    // And no other rule of creation raises a maximum for good.
    expect(all.filter(([id, x]) => /\b(increase|gain)\b[^.]*(Max HP|Max NRG|maximum Luck)/i.test(x) && !/(half|25% of) their Max HP/.test(x) && !BONUS[id]).map(([id]) => id)).toEqual([]);
  });
});

/* =================================================================== building */

describe('the automatic builder', () => {
  it('knows only names that the data has, and plays every class', () => {
    expect(unknownNames(db)).toEqual([]);
    expect(new Set(callings().map((c) => c.cls)).size).toBe(12);
    for (const k of db.classes.all) expect(callings(k.id).length).toBeGreaterThan(1);
  });
  it('builds 660 Heroes of every Level, class, ancestry, background, and style that pass the check and hang together', () => {
    const seen = new Set<string>(), bad: string[] = [], styles = [undefined, ...STYLES], bgs = db.backgrounds.all, ancs = db.ancestries.all, cls = db.classes.all;
    for (let i = 0; i < 660; i++) {
      const lvl = 1 + (i % 10), k = cls[i % 12], anc = ancs[i % 11].id, style = styles[i % 7], bg = i % 3 ? undefined : bgs[(i / 3) % 20].id;
      const m = quickHero(db, seeded(1000 + i), { id: `h${i}`, lvl, cls: k.id, anc, style, ...(bg ? { bg } : {}) }), h = m.hero, say = (x: string): void => { bad.push(`${i} ${m.calling} ${anc} ${lvl}: ${x}`); };
      for (const x of [`lvl ${h.lvl}`, h.cls, h.anc, h.bg, style ?? 'no style', m.calling]) seen.add(x);
      if (h.lvl !== lvl || h.cls !== k.id || h.anc !== anc || (bg && h.bg !== bg)) say('not what was asked for');
      for (const f of check(db, h, { fresh: true, matched: true })) say(f.text);
      for (const x of misfits(db, h)) say(x);
      for (const x of retrace(db, m, gainLevel)) say(`${x} does not come out the same from the answers`);
      // What `misfits` would say, looked at from outside. The score that the class lives by is high, and it rose with the Levels.
      const cast = k.cast ? ['STR', 'DEX', 'INT', 'SPI'].indexOf(k.cast) : -1, first = finish(db, m.draft).hero, use = h.items.filter((x) => x.slot), g = gear(db);
      const main = use.map((x) => g.weapon(x)).find((x) => !!x), hits = main ? (main.traits.includes('ranged') || main.traits.includes('finesse') ? h.ab[1] : h.ab[0]) : -9;
      if (!main) say('no weapon in hand');
      if (m.want.fights && hits < (lvl > 1 && Math.max(m.roles.melee, m.roles.ranged) > 2 ? 1 : 0)) say(`fights with ${main?.id} at ${hits}`);
      if (cast >= 0 && h.ab[cast] < 0) say(`casts at ${h.ab[cast]}`);
      if (lvl > 1 && Math.max(...h.ab.map((x, n) => x - first.ab[n])) < 1) say('no score was raised');
      if (lvl > 1 && k.archetype === 'Caster' && h.ab[cast] <= first.ab[cast]) say('the casting score did not rise');
      if (use.some((x) => stopsCasting(db, k.powers?.trad, x))) say('metal stops the casting');
      for (const x of use) if (equipNo(db, h, x)) say(`cannot equip ${x.e}`);
      if (h.talents.includes('gen.shield-master') && !use.some((x) => g.shield(x))) say('Shield Master without a shield');
      if (h.talents.includes('gen.heavy-strike') && !use.some((x) => x.slot === 'both')) say('Heavy Strike without a two-handed weapon');
      if (h.picks?.['gen.weapon-specialist'] === 'ranged' && !main?.traits.includes('ranged')) say('Weapon Specialist for another weapon');
      if (!use.some((x) => x.slot === 'chest') && h.items.some((x) => g.armour(x) && !equipNo(db, h, x) && !stopsCasting(db, k.powers?.trad, x)) && anc !== 'anc.deep-elf') say('armour that could be worn is carried');
      // The coins: nothing is spent twice, and everything that the Hero has was in the package, came with the background, or was bought at list price.
      const spent = m.bought.reduce((n, x) => n + x.price, 0), own = count(h.items), had = count([...starting(db, m.draft), ...m.bought.map((x) => priceOf.get(x.name)!.it)]);
      if (spent + m.coins !== m.purse || m.coins < 0) say(`${m.purse}c do not make ${spent}c spent and ${m.coins}c left`);
      for (const x of m.bought) if (priceOf.get(x.name)?.price !== x.price) say(`${x.name} for ${x.price}c`);
      for (const n in own) if (n !== 'Club' && !/^(Masterwork|Elven)/.test(n) && own[n] > (had[n] ?? 0)) say(`${own[n]} ${n}, and only ${had[n] ?? 0} were given or bought`);
      if (!/^[A-Z][a-z]+$/.test(h.name) || db.heroes.all.some((x) => x.name === h.name)) say(`the name ${h.name}`);
    }
    expect(bad).toEqual([]);
    for (const x of [...cls, ...ancs, ...bgs]) expect(seen).toContain(x.id);
    for (const x of STYLES) expect(seen).toContain(x);
    for (const c of callings()) expect(seen).toContain(c.id);
  }, 120_000);
  it('writes questions, refusals, faults, and wares in plain signs', () => {
    const bad = new Set<string>(), look = (x: unknown): void => { if (typeof x === 'string') { if (/[\u2013\u2014\u2018\u2019\u201c\u201d\u2026]|\*\*|undefined|NaN/.test(x)) bad.add(x); } else if (x && typeof x === 'object') Object.values(x).forEach(look); };
    for (let i = 0; i < 48; i++) {
      const m = quickHero(db, seeded(i), { lvl: 1 + (i % 9), cls: db.classes.all[i % 12].id });
      look([asks(db, m.draft), gainAsks(db, m.hero), check(db, { ...m.hero, talents: [], powers: ['a'], ab: [9, 9, 9, 9], hpMax: 1, luckMax: 9 })]);
    }
    look(market(db).map((x) => [x.name, buyNo(db, x.it, -1)]));
    expect([...bad]).toEqual([]);
  });
  it('gives the same Hero and the same party for the same dice', () => {
    const o = { lvl: 7, style: 'hexers' as const };
    expect(quickHero(db, seeded(5), o)).toEqual(quickHero(db, seeded(5), o));
    expect(quickParty(db, seeded(5), { size: 4, ...o, coins: 60 })).toEqual(quickParty(db, seeded(5), { size: 4, ...o, coins: 60 }));
    expect(quickHero(db, seeded(5), o).hero).not.toEqual(quickHero(db, seeded(6), o).hero);
  });
  it('builds parties of 1 to 4 that are legal, cover what a party needs, and spend their pool at list price', () => {
    const names = new Set<string>();
    let n = 0;
    for (const size of [1, 2, 3, 4]) for (const style of [undefined, ...STYLES]) for (const lvl of [1, 4, 7, 10]) {
      const coins = [0, 0, 25, 101][n % 4], p = quickParty(db, seeded(77 + n++), { size, lvl, style, coins });
      expect(checkParty(db, p.heroes, p.leader, { fresh: true, matched: true, size, lvl })).toEqual([]);
      expect(p.heroes.flatMap((h) => misfits(db, h))).toEqual([]);
      // Melee, ranged, protection, and healing or control. One or two Heroes cannot always do everything, and three or four can.
      const c = Object.values(covers(p.made)).filter(Boolean).length;
      expect(c).toBeGreaterThanOrEqual(size > 2 ? 4 : size + 1);
      expect(new Set(p.heroes.map((h) => h.cls)).size).toBe(size);
      expect(new Set(p.heroes.map((h) => h.name)).size).toBe(size);
      expect(p.heroes.filter((h) => isRare(db, h.anc)).length).toBeLessThanOrEqual(1);
      expect(sheet(db, p.heroes[p.leader]).init).toBe(Math.max(...p.heroes.map((h) => sheet(db, h).init)));
      expect(p.bought.reduce((a, x) => a + x.price, 0) + p.left).toBe(p.pool);
      expect(p.left).toBeGreaterThanOrEqual(0);
      for (const x of p.bought) expect([x.name, priceOf.get(x.name)?.price]).toEqual([x.name, x.price]);
      // Everybody who can have one carries a Healing Potion, as long as the pool lasts.
      if (p.pool >= size) expect(p.heroes.every((h) => h.items.some((i) => i.e === 'pot.t1.healing-potion'))).toBe(true);
      p.heroes.forEach((h) => names.add(h.name));
    }
    expect(names.size).toBeGreaterThan(200);
    // Styles that care little for protection: with these dice none of the first 24 mixes had any, so the builder has to go on looking.
    for (const [seed, size, lvl, style] of [[146, 3, 7, 'hexers'], [186, 3, 7, 'skirmishers'], [319, 3, 10, 'skirmishers'], [319, 4, 10, 'skirmishers'], [412, 3, 3, 'hexers']] as const) expect([seed, size, covers(quickParty(db, seeded(seed), { size, lvl, style }).made)]).toEqual([seed, size, { melee: true, ranged: true, guard: true, support: true }]);
    expect(no(() => quickParty(db, seeded(1), { size: 5, lvl: 1 }))).toMatch(/1 to 4/);
    expect(no(() => quickParty(db, seeded(1), { size: 0, lvl: 1 }))).toMatch(/1 to 4/);
    expect(no(() => quickHero(db, seeded(1), { lvl: 11 }))).toMatch(/Level 1 to 10/);
  }, 120_000);
  it('follows the wish: classes in their order, and nothing that is not wanted', () => {
    const p = quickParty(db, seeded(8), { size: 4, lvl: 3, cls: ['cls.druid', 'cls.fighter'], not: ['cls.wizard', 'cls.rogue', 'anc.human', 'bg.farmer', 'bg.soldier'] });
    expect(p.heroes.slice(0, 2).map((h) => h.cls)).toEqual(['cls.druid', 'cls.fighter']);
    for (let i = 0; i < 20; i++) {
      const q = quickParty(db, seeded(i), { size: 3, lvl: 1, not: ['cls.wizard', 'cls.rogue', 'cls.cleric', 'anc.human', 'bg.farmer', 'Hearthbell'] });
      for (const h of q.heroes) expect([h.cls, h.anc, h.bg, h.name].filter((x) => ['cls.wizard', 'cls.rogue', 'cls.cleric', 'anc.human', 'bg.farmer'].includes(x))).toEqual([]);
    }
    expect(quickHero(db, seeded(2), { lvl: 1, name: 'Ossa', calling: 'cleric.healer', anc: 'anc.dwarf' }).hero).toMatchObject({ name: 'Ossa', cls: 'cls.cleric', anc: 'anc.dwarf' });
  });
  it('makes each style play its own way', () => {
    // What a style looks for (brief, section 10) appears more often in its parties than in parties without one.
    const made = new Map([undefined, ...STYLES].map((style) => [style, Array.from({ length: 24 }, (_, i) => quickParty(db, seeded(500 + i), { size: 4, lvl: 5, style }))])), mean = (style: Style | undefined, f: (p: ReturnType<typeof quickParty>) => number): number => made.get(style)!.reduce((n, p) => n + f(p), 0) / 24;
    const sum = (k: 'melee' | 'ranged' | 'guard' | 'control' | 'speed') => (p: ReturnType<typeof quickParty>): number => p.made.reduce((a, m) => a + m.roles[k], 0);
    for (const [style, k] of [['coinhounds', 'speed'], ['wolf-pack', 'melee'], ['shieldwall', 'guard'], ['skirmishers', 'ranged'], ['carrion-crows', 'speed'], ['hexers', 'control']] as const) expect([style, mean(style, sum(k)) - mean(undefined, sum(k)) > 0.5]).toEqual([style, true]);
    const shields = (p: ReturnType<typeof quickParty>): number => p.heroes.filter((h) => h.items.some((i) => i.slot === 'off' && gear(db).shield(i))).length;
    expect(mean('shieldwall', shields)).toBeGreaterThan(mean('skirmishers', shields));
  }, 120_000);
  it('names people after their ancestry, in plain words, and never after somebody in the book', () => {
    const used = new Set(db.heroes.all.map((h) => h.name.toLowerCase())), seen = new Map<string, Set<string>>();
    for (const a of db.ancestries.all) {
      const l = new Set(Array.from({ length: 60 }, (_, i) => nameFor(db, a.id, seeded(i))));
      expect(l.size).toBeGreaterThan(40);
      for (const x of l) { expect(x).toMatch(/^[A-Z][a-z]{4,13}$/); expect(used.has(x.toLowerCase())).toBe(false); }
      seen.set(a.id, l);
    }
    expect([...seen.get('anc.elf')!].filter((x) => seen.get('anc.goblin')!.has(x))).toEqual([]);
    const l: string[] = [];
    for (let i = 0; i < 100; i++) l.push(nameFor(db, 'anc.dwarf', seeded(3), l));
    expect(new Set(l).size).toBe(100);
  });
  it('spends spare coins on equipment that helps, and then on useful consumables', () => {
    const poor = quickParty(db, seeded(21), { size: 4, lvl: 5 }), rich = quickParty(db, seeded(21), { size: 4, lvl: 5, coins: 200 }), use = (p: typeof poor): number => p.heroes.reduce((n, h) => n + h.items.filter((i) => /^(pot|psn|scr)\./.test(i.e)).reduce((a, i) => a + i.q, 0), 0);
    expect(rich.pool - poor.pool).toBeGreaterThan(150);
    expect(use(rich)).toBeGreaterThan(use(poor));
    expect(rich.heroes.flatMap((h) => h.items).filter((i) => i.slot && i.qual?.length).length).toBeGreaterThan(poor.heroes.flatMap((h) => h.items).filter((i) => i.slot && i.qual?.length).length);
    // Shopping again with nothing left buys nothing.
    expect(shop(db, rich.made, 0, seeded(1))).toEqual({ coins: 0, bought: [] });
  });
  it('random Heroes keep the rules as well, whatever is rolled', () => {
    for (let i = 0; i < 120; i++) {
      const matched = i % 4 === 0, pick = seeded(9000 + i), what = (['anc', 'bg', 'cls', 'pkg'] as const).filter((_, n) => (i >> n) & 1), f = { matched, rare: i % 5 === 0 }, b = randomHero(db, pick, { id: `r${i}`, name: 'Random', roll: what, die: [4, 6, 8, 10, 12][i % 5], ...f });
      let h = b.hero;
      expect([i, check(db, h, { ...f, fresh: true }).map((x) => x.text)]).toEqual([i, []]);
      if (f.rare) expect(isRare(db, h.anc)).toBe(false);
      while (h.lvl < 1 + (i % 10)) { const a = randomGain(db, h, pick); h = gainLevel(db, h, a); b.gains.push(a); }
      expect([i, check(db, h, { ...f, fresh: true }).map((x) => x.text)]).toEqual([i, []]);
      expect(retrace(db, { ...b, hero: h }, gainLevel, f)).toEqual([]);
    }
  }, 60_000);
});

/* ================================================================= the engine */

describe('the engine comes to the same numbers', () => {
  it('HP, NRG, Luck, Speed, and ability scores of built Heroes are those of the sheet', () => {
    // A rule whose content is not written yet cannot count in the engine, so its share is taken off. Nothing else may differ.
    let whole = 0;
    for (let i = 0; i < 120; i++) {
      const h = quickHero(db, seeded(300 + i), { id: `h${i}`, lvl: 1 + (i % 10), cls: db.classes.all[i % 12].id }).hero, k = db.classes.get(h.cls), s = sheet(db, h), [t, u] = unit(h);
      const own = [h.bg, ...h.talents, ...k.abilities.filter((x) => db.classAbilities.get(x).level <= h.lvl)].filter((x) => (BONUS[x] || x === 'cls.hybrid.1-primary-casting-score') && !C.rules.has(x)), off = { hp: 0, nrg: 0, luck: 0, spd: 0 };
      for (const x of own) { const b = BONUS[x]?.(h.lvl) ?? { nrg: 2 }; if (b.metal && !gear(db).armour(h.items.find((y) => y.slot === 'chest') ?? { e: 'x', q: 1 })?.metal) continue; off.hp += b.hp ?? 0; off.nrg += b.nrg ?? 0; off.luck += b.luck ?? 0; off.spd += b.spd ?? 0; }
      expect([h.cls, h.lvl, maxHp(t.s, u), maxNrg(t.s, u), maxLuck(t.s, u)]).toEqual([h.cls, h.lvl, s.hp - off.hp, k.archetype === 'Martial' ? 0 : s.nrg - off.nrg, s.luck - off.luck]);
      expect([u.hp, u.nrg, u.luck]).toEqual([maxHp(t.s, u), maxNrg(t.s, u), maxLuck(t.s, u)]);
      if (own.length) continue;
      whole++;
      // 2921: Ambusher gives +2" "During the first round of an adventure", which is no number of the sheet, so Speed is read in the second.
      t.set((x) => { x.round = 2; });
      expect([h.cls, speed(t.s, t.u('A')) / 2, u.sz]).toEqual([h.cls, s.spd, ['S', 'M', 'L', 'H'].indexOf(s.sz)]);
      expect((['STR', 'DEX', 'INT', 'SPI'] as const).map((a) => ability(t.s, u, a))).toEqual(s.ab);
    }
    expect(whole).toBeGreaterThan(30);
  });
  it('what the builder equips is what the engine holds', () => {
    for (let i = 0; i < 60; i++) {
      const h = quickHero(db, seeded(700 + i), { id: `h${i}`, lvl: 1 + (i % 10), cls: db.classes.all[i % 12].id, coins: (i % 3) * 40 }).hero, [, u] = unit(h);
      expect(u.items.map((x) => [x.e, x.slot])).toEqual(h.items.map((x) => [x.e, x.slot]));
      expect(u.weapons.map((x) => x.i).sort()).toEqual(h.items.flatMap((x, n) => (/^(main|off|both)$/.test(x.slot ?? '') && gear(db).weapon(x) ? [n] : [])));
    }
  });
});

/* ============================================ corrections after the first audit */

describe('items, requirements, and the bite of a Ratkin', () => {
  const man = (ab: [number, number, number, number], l: string[], o: Partial<HeroRecord> = {}): HeroRecord => ({ ...hero(HUMAN_FIGHTER), ab, items: l.map((e) => ({ e, q: 1 })), ...o });
  const on = (h: HeroRecord): string[] => h.items.filter((x) => x.slot).map((x) => x.e).sort();
  it('rule.6-4 (2092): an item counts only while it is equipped, and a requirement never counts the bonus of the item itself (3386)', () => {
    const h = man([8, 0, 0, 0], ['itm.belt-of-the-titans']), w = dress(db, h);
    expect([sheet(db, h).ab[0], sheet(db, w).ab[0]]).toEqual([8, 9]);
    // STR 7 and the Belt's own +1 do not make the 8 that it needs, not even for a Hero who has it on.
    const weak: HeroRecord = { ...w, ab: [7, 0, 0, 0] };
    expect(equipNo(db, weak, weak.items[0])).toMatch(/needs STR 8, and this Hero has STR 7/);
    expect(sheet(db, weak).ab[0]).toBe(7);
    // It helps with another item: Sirrach's Tooth needs STR 6 and DEX 1, and Sunforged Full Plate needs STR 8.
    expect(equipNo(db, { ...w, ab: [8, 0, 0, 0] }, { e: 'itm.sunforged-full-plate', q: 1 })).toBe(null);
  });
  it('rule.6-4 (2092): a Carrying Cost lowers the score of the sheet, and nobody is dressed in it at the price of what they wear', () => {
    // 4913: The Hollow Crown needs INT 7 and SPI 4, and takes 1 SPI. Saint's Chain of Glory needs STR 7 and SPI 4.
    const both = ['itm.the-hollow-crown', 'itm.saints-chain-of-glory'], poor = dress(db, man([8, 0, 7, 4], both)), rich = dress(db, man([8, 0, 7, 5], both));
    expect([on(poor), on(rich)]).toEqual([['itm.saints-chain-of-glory'], [...both].sort()]);
    expect(sheet(db, rich).ab).toEqual([8, 0, 7, 4]);
    expect(codes(rich)).not.toContain('equip');
  });
  it('rule.6-4 (2092): two items that raise Luck do not add up, and the highest counts (3389 and 7.4)', () => {
    const h = man([0, 0, 0, 8], ['itm.charm-of-epic-luck', 'itm.hanged-mans-knucklebone']), n = h.luckMax, one = h.items.map((x) => ({ ...x, slot: 'neck' as const }));
    expect(sheet(db, { ...h, items: one }).luck).toBe(n + 2);
  });
  it('rule.6-3.equipment-eligibility (2061): the engine reads a permanent +1 (2736), and no passing one, when a Paladin takes a weapon in hand', () => {
    // Cael's Vigil Blade needs STR 3 and SPI 3 (4937). 2736: "Gain +1 to your Primary Casting Score. This increase is permanent", from Level 7 (2729). It has its own rule now, so a Level 7 Paladin with SPI 2 meets SPI 3 without a stand-in.
    const id = 'fx.progression.plus-one';
    C.addRule(id, id, { name: 'Plus One', mods: [{ q: 'spi', v: 1 }] });
    const rec = (spi: number, marks: string[]): Partial<HeroRecord> => ({ items: [{ e: 'itm.caels-vigil-blade', q: 1 }], cls: 'cls.paladin', lvl: 7, ab: [3, 0, 0, spi], marks });
    const held = (spi: number, marks: string[], lvl = 7): number => table({ rows: ['A'], who: { A: { plain: [3, 0, 0, spi], rec: { ...rec(spi, marks), lvl } } } }).u('A').weapons.filter((w) => w.i === 0).length;
    expect([held(3, [], 6), held(2, [], 6), held(2, [id], 6), held(1, [id], 6)]).toEqual([1, 0, 1, 0]);
    expect([held(2, []), held(1, []), held(1, [id])]).toEqual([1, 0, 1]);
    // A bonus with an end, such as that of a potion, changes no requirement.
    const t = table({ rows: ['A'], who: { A: { plain: [3, 0, 0, 2], rec: { ...rec(2, []), lvl: 6 } } } });
    t.set((s) => { s.units[0].rules.push({ r: id, id: 9999, own: 0, until: { t: 'adventure' } }); });
    expect([ability(t.s, t.u('A'), 'SPI'), holdNo(t.s, t.u('A'), { main: 0 })]).toEqual([3, 'Needs SPI 3.']);
  });
  it('rule.6-6.rare-ancestry-table (2165): the bite poisons one enemy in a round, and another in the next', () => {
    const t = table({ rows: ['BAC'], who: { A: { plain: [0, 3, 0, 0], ap: 9, rec: { anc: 'anc.ratkin', marks: [RATKIN_MARK] } }, B: foe({ hp: 90 }), C: foe({ hp: 90 }) } });
    const bite = (who: string): void => { const n = t.u(who).hp; for (let i = 0; i < 6 && t.u(who).hp === n; i++) t.act('nat:anc.ratkin.teeth', who); expect(t.u(who).hp).toBeLessThan(n); }, sick = (): boolean[] => ['B', 'C'].map((x) => t.u(x).cond.some((c) => c.c === 'poisoned'));
    t.say('yes', 'yes').start('A'); bite('B'); // RC532 2228: "you may make that enemy Poisoned [d4]".
    expect([sick(), t.u('B').cond.find((c) => c.c === 'poisoned')?.d]).toEqual([[true, false], 4]);
    bite('C');
    expect(sick()).toEqual([true, false]);
    t.end().round().start('A'); t.set((s) => { s.units[t.id('A')].ap = 9; }); bite('C');
    expect(sick()[1]).toBe(true);
  });
  it('rule.6-17 (3336): no goblin has a name with a vulgar second meaning', () => {
    const l = Array.from({ length: 3000 }, (_, i) => nameFor(db, 'anc.goblin', seeded(i)));
    expect(new Set(l).size).toBeGreaterThan(100);
    expect(l.filter((x) => /snatch/i.test(x))).toEqual([]);
  });
});
