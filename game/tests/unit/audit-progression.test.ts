// An audit of making Heroes, Level gains, training, Hirelings, and party building (6.1 to 6.6, 6.10, 6.11, and 6.14 to 6.17).
// Every expected value was read from source/Heraldry_RC529.md, whose tables are read here directly. Numbers in brackets are its lines.
// A test that fails here is a finding: see the note of its entry in data/ledger/status/progression.json.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { HeroRecord, HirelingRecord } from '../../src/engine/api.ts';
import type { ItemInst } from '../../src/engine/types.ts';
import { C, legal, ready, table, type Table, type Who } from '../kit.ts';
import { begin } from '../../src/engine/index.ts';
import { cloneState } from '../../src/engine/clone.ts';
import { holdNo } from '../../src/engine/actors.ts';
import { mayBlock } from '../../src/engine/flow.ts';
import { mayCarry } from '../../src/engine/object.ts';
import { ability, maxHp } from '../../src/engine/query.ts';
import { aplOf, emptyState, parties } from '../../src/engine/setup.ts';
import { clampPools } from '../../src/engine/unit.ts';
import { answered, asks, check, choose, draft, dress, dueRolls, equipNo, finish, itemName, listsOf, powerNo, powerOptions, randomHero, RATKIN_MARK, roll, scoresNow, sheet, talentNo, talentPicks, tierAt, usesNrg, type Built, type Chance, type Draft, type Format } from '../../src/setup/create.ts';
import { apl, deployNo, dismiss, gainAsks, gainLevel, gainNo, hire, hireList, hireNo, randomGain, train, trainingCost, trainLimit, trainNo } from '../../src/setup/advance.ts';
import { buyNo, checkParty, decider, leaderNo, market, misfits, quickHero, quickParty, STYLES } from '../../src/setup/party.ts';
import { readManuscript } from '../../extract/lib/source.ts';

const db = await ready();

/* ---------------------------------------------------------------- the book */

const BOOK = readManuscript().lines;
const bare = (s: string): string => s.replace(/\*\*/g, '').trim();
/** The rows of a printed table, by the lines of its first and last row. */
const rows = (from: number, to: number): string[][] => BOOK.slice(from - 1, to).map((l) => l.split('|').slice(1, -1).map(bare));
/** The names of a printed list of Talents, from top to bottom. */
const names = (from: number, to: number): string[] => BOOK.slice(from - 1, to).map((l) => /^- \*\*([^[:*]+)/.exec(l)![1].trim());
/** The faces of '1–4' or '7'. */
const faces = (s: string): number[] => { const [a, b = a] = s.split('–').map(Number); return Array.from({ length: b - a + 1 }, (_, i) => a + i); };

/** The first row of the Human Trinket Table (6.7). */
const TRINKETS = BOOK.findIndex((l) => l.startsWith('| 1 | **Glyph of Resurrection**')) + 1;
/* From the statlines of 6.9 (2213 to 2394): base scores with the traits that change them, HP, and Luck. */
const ANC: Record<string, [number[], number, number]> = {
  human: [[0, 0, 0, 0], 8, 2], halfling: [[-1, 1, 0, 1], 6, 2], dwarf: [[1, -1, 0, 1], 10, 1], elf: [[-1, 1, 1, 0], 7, 1], gnome: [[-1, 0, 2, 0], 7, 1], goblin: [[-1, 2, 0, -1], 6, 2],
  orc: [[2, 0, -2, 0], 10, 1], ratkin: [[-1, 2, 0, -1], 6, 1], 'deep-elf': [[0, 1, 1, -1], 7, 1], demonborn: [[0, 0, 1, 1], 8, 0], drakeblood: [[1, 0, 0, 1], 8, 1],
};
/* From the class entries of 6.13: Class Modifiers, Starting HP Bonus, Max HP Gained per Level, casting score, and Tier 1 Powers at Level 1. */
const CLS: Record<string, [number[], number, number, number, number]> = {
  fighter: [[2, 1, 0, -1], 5, 3, -1, 0], berserker: [[1, 1, -1, 0], 6, 2, -1, 0], rogue: [[0, 2, 1, 0], 3, 2, -1, 0], assassin: [[-1, 1, 1, 0], 3, 2, -1, 0], ranger: [[0, 1, 0, 1], 5, 2, 3, 2], cleric: [[0, -1, -1, 3], 3, 2, 3, 3],
  paladin: [[1, -1, 0, 1], 6, 3, 3, 2], wizard: [[-1, -1, 3, 0], 2, 2, 2, 4], psion: [[-1, 0, 2, 0], 3, 2, 2, 3], trickster: [[-1, 2, 1, 0], 3, 2, 2, 2], sorcerer: [[-1, 0, 0, 2], 3, 2, 3, 3], druid: [[-1, 0, -1, 3], 5, 2, 3, 3],
};
/* From the backgrounds of 6.10 (2420 to 2579): the score that gains +1 (4 is maximum Luck), and Starting Coins. */
const BG: Record<string, [number, number]> = {
  farmer: [0, 1], nomad: [0, 1], sailor: [0, 1], soldier: [0, 1], smuggler: [1, 1], courier: [1, 1], scout: [1, 1], performer: [1, 1], artisan: [2, 1], scholar: [2, 1],
  apprentice: [2, 1], alchemist: [2, 1], believer: [3, 1], hermit: [3, 0], cultist: [3, 1], shepherd: [3, 1], merchant: [4, 1], noble: [4, 0], pauper: [4, 0], vagabond: [4, 1],
};
const HYBRID = ['ranger', 'paladin', 'trickster'], MARTIAL = ['fighter', 'berserker', 'rogue', 'assassin'];
const AB = ['STR', 'DEX', 'INT', 'SPI'] as const;

/* ----------------------------------------------------------------- helpers */

const tail = (id: string): string => id.slice(id.lastIndexOf('.') + 1);
/** Mulberry32: another stream than the one of the author's tests. */
const seeded = (seed: number): Chance => {
  let a = (seed * 104729 + 71) >>> 0;
  return (n) => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return Math.floor((((t ^ (t >>> 14)) >>> 0) / 4294967296) * n); };
};
/** Dice at the table: the die and the face, in order. Any other die, or one too many, fails. */
function dice(...l: [number, number][]): Chance & { left(): number } {
  let i = 0;
  const f = (n: number): number => { const x = l[i++]; if (!x || x[0] !== n) throw new Error(`Roll ${i} is a d${n}, and ${x ? `d${x[0]}` : 'nothing'} was expected`); return x[1] - 1; };
  return Object.assign(f, { left: () => l.length - i });
}
const NEVER: Chance = () => { throw new Error('Nobody may roll here'); };
type Set = Record<string, string | string[]>;
/** Answers what is open: as `set` says, and otherwise with the first options that are allowed, or at random. */
function fill(d: Draft, set: Set = {}, f: Format = {}, pick?: Chance): Draft {
  for (let n = 0; n < 60; n++) {
    const due = dueRolls(d, f);
    if (due.length) { d = roll(db, d, due[0], pick ?? seeded(3), f); continue; }
    const q = asks(db, d, f).find((x) => !answered(x) && !x.wait);
    if (!q) break;
    const w = set[q.id], free = q.options.filter((o) => !o.no).map((o) => o.id), l: string[] = [];
    while (w === undefined && l.length < q.need && free.length) l.push(free.splice(pick ? pick(free.length) : 0, 1)[0]);
    d = choose(db, d, q.id, w ?? l, f);
  }
  return d;
}
const make = (set: Set, f: Format = {}): Built => finish(db, fill(draft('h', 'Quillon'), set, f), f);
const count = (l: readonly ItemInst[]): Record<string, number> => { const m: Record<string, number> = {}; for (const i of l) m[itemName(db, i)] = (m[itemName(db, i)] ?? 0) + i.q; return m; };
const all = (b: Built): Record<string, number> => count([...b.hero.items, ...b.storage]);
const no = (f: () => unknown): string => { try { f(); } catch (e) { return (e as Error).message; } return ''; };
const codes = (h: HeroRecord, o = {}): string[] => check(db, h, o).map((f) => f.code);
const plainRec = (h: HeroRecord): HeroRecord => ({ ...h, fixed: undefined });
const lead = (t: Table, ...who: string[]): Table => t.set((s) => { for (const k of who) { const u = s.units[t.id(k)]; u.leader = true; s.parties[u.side]!.leader = u.id; } });
/** Plays from the start of a round, so that Initiative is rolled. */
function play(t: Table): Table {
  const s = cloneState(t.s);
  s.stack = []; s.ask = null; s.round = 0;
  const x = begin(s);
  t.s = x.state; t.last = x.events; t.ev.push(...x.events);
  (t as unknown as { settle(): void }).settle();
  return t;
}
const totals = (t: Table): number[] => t.evs('initiative')[0].rolls.map((x: { total: number }) => x.total);
const rival = (o: Partial<Who> = {}): Who => ({ plain: [0, 0, 0, 0], side: 1, ...o });
const FIGHTER: Set = { anc: 'anc.human', bg: 'bg.farmer', cls: 'cls.fighter', 'anc.human.versatile': 'DEX', pkg: 'pkg.fighter.c', general: 'gen.vicious', talent: db.talents.all.find((t) => t.cls === 'cls.fighter' && t.tier === 'novice')!.id };

/* ==================================================================== 6 and 6.1 */

describe('6 and 6.1: the party', () => {
  it('rule.6 (2004): chosen creation rolls nothing, gives no bonus, and asks for ancestry, background, class, and package in that order', () => {
    const order = asks(db, draft('h', 'Quillon')).map((x) => x.id);
    expect(['anc', 'bg', 'cls', 'pkg'].map((x) => order.indexOf(x))).toEqual([...['anc', 'bg', 'cls', 'pkg'].map((x) => order.indexOf(x))].sort((a, b) => a - b));
    let d = draft('h', 'Quillon');
    for (const k of ['anc', 'bg', 'cls', 'anc.human.versatile', 'general', 'talent', 'pkg']) d = choose(db, d, k, FIGHTER[k]);
    expect([Object.keys(d.dice), dueRolls(d)]).toEqual([[], []]);
    const b = finish(db, d);
    // A Human Farmer and Fighter: 0 + 1 + 2, 0 + 1 (Versatile) + 1, 0, and -1. HP 8 + 5, Luck 2, and no trinket. Package C has 4c and the Farmer 1c.
    expect([b.hero.ab, b.hero.hpMax, b.hero.luckMax, b.coins]).toEqual([[3, 2, 0, -1], 13, 2, 5]);
    expect(all(b)).toEqual({ 'Main-Gauche': 1, 'Leather Coat': 1, "Healer's Kit": 1, Bandages: 2, Rope: 1, Sickle: 1 });
  });
  it('rule.6-1 (2010): 1 to 4 Heroes on a side, and matched play compares the number and the Level with the other side', () => {
    const l = [1, 2, 3, 4, 5].map((n) => ({ ...make(FIGHTER).hero, id: `h${n}`, name: `Quillon${n}` })), code = (n: number, o = {}): string[] => checkParty(db, l.slice(0, n), 0, o).map((f) => f.code);
    expect([code(1), code(2), code(3), code(4)]).toEqual([[], [], [], []]);
    expect([code(0), code(5)].map((x) => x.includes('size'))).toEqual([true, true]);
    // Matched: the same number of Heroes at the agreed Level.
    expect(code(3, { other: l.slice(0, 4) })).toContain('size');
    expect(code(4, { other: l.slice(0, 4) })).toEqual([]);
    const up = gainLevel(db, l[0], randomGain(db, l[0], seeded(1)));
    expect(checkParty(db, [up, l[1]], 0, { other: l.slice(2, 4) }).map((f) => f.code)).toContain('level');
    expect(checkParty(db, [up, l[1]], 0, { size: 2, lvl: 2 }).map((f) => f.text).join()).toMatch(/Quillon2 is of Level 1/);
  });
  it('rule.6-1.party-leader (2024): a Leader who is down but on the battlefield still leads, one who left keeps the title, and only a Fate opens the place', () => {
    const roster = [{ id: 'a' }, { id: 'bench' }, { id: 'pet', entry: 'pet.hawk' }];
    expect([leaderNo(roster, 'bench', { id: 'a' }) !== null, leaderNo(roster, 'bench', { id: 'a', fate: 'retire' }), leaderNo(roster, 'pet', { id: 'a', fate: 'die' }) !== null, leaderNo(roster, 'pet') !== null]).toEqual([true, null, true, true]);
    // The Leader L is Knocked Out in the first row: INT 3 + SPI 1 count, and nobody is asked.
    const who = { L: { plain: [0, 0, 3, 1] as [number, number, number, number] }, C: { plain: [0, 0, 9, 9] as [number, number, number, number] }, B: rival() };
    const down = lead(table({ mode: 'pvpve', rows: ['LC...B'], who }), 'L', 'B').set((s) => { s.units[0].hp = 0; }).dice([20, 10], [20, 3]);
    play(down);
    expect(totals(down)).toEqual([14, 3]);
    // Off the battlefield with one Hero left: that Hero gives the modifiers without a question. With none left, 1d20 alone (1029), and a Hireling is no substitute (2028).
    const one = lead(table({ mode: 'pvpve', rows: ['C....B'], who }), 'L', 'B').dice([20, 10], [20, 3]);
    play(one);
    expect([totals(one), one.s.parties[0]!.leader === one.id('L'), one.asked.some((x) => /Party Leader/.test(x.title))]).toEqual([[28, 3], true, false]);
    const none = lead(table({ mode: 'pvpve', rows: ['H....B'], who: { L: who.L, H: { hire: 'hire.squire' }, B: rival() } }), 'L', 'B').dice([20, 10], [20, 3]);
    none.s.units[0].at = 'reserve';
    play(none);
    expect(totals(none)).toEqual([10, 3]);
  });
  it('rule.6-1.initiative (2020): INT and SPI are both added, a negative sum is taken away, and a solo party adds neither', () => {
    const t = lead(table({ mode: 'pvpve', rows: ['A....B'], who: { A: { plain: [5, 5, -2, -1] }, B: rival({ plain: [0, 0, 4, -1] }) } }), 'A', 'B').dice([20, 12], [20, 5]);
    play(t);
    expect(totals(t)).toEqual([9, 8]);
    // 1027: solo and cooperative play use 10.5.4 instead: 1d20 against 12, without the Leader's scores.
    const solo = lead(table({ mode: 'pve', rows: ['A....M'], who: { A: { plain: [0, 0, -5, -5] }, M: { m: db.monsters.all[0].id } } }), 'A').dice([20, 12]);
    play(solo);
    expect([solo.evs('initiative')[0].total, solo.evs('initiative')[0].first]).toEqual([12, 'party']);
  });
  it('rule.6-1.shared-control-decisions (2022): nobody overrides the player of a combatant, and a stand-in answers only for the side', () => {
    const control = { 1: 'Ann', 2: 'Ben', 3: 'Cam' };
    // The Leader is 1, whose player is Ann, wherever the Leader stands (2024, 2026).
    expect([decider({ u: -1 }, control, 1), decider({ u: 1 }, control, 1), decider({ u: 2 }, control, 1), decider({ u: 3 }, control, 1)]).toEqual(['Ann', 'Ann', 'Ben', 'Cam']);
    // 2026: the Leader's player takes no part, and Ben stands in. Cam still decides for 3.
    const rest = { 2: 'Ben', 3: 'Cam' };
    expect([decider({ u: -1 }, rest, 1, 'Ben'), decider({ u: 1 }, rest, 1, 'Ben'), decider({ u: 3 }, rest, 1, 'Ben')]).toEqual(['Ben', 'Ben', 'Cam']);
  });
});

/* ================================================================== 6.2 to 6.5 */

/** Plays with a draft at random: rolls, answers, and changes of mind, and then finishes it. */
function wander(i: number): { b: Built; d: Draft; f: Format } {
  const p = seeded(i), f: Format & { die?: number } = { ...(p(4) ? {} : { matched: true }), ...(p(4) ? {} : { rare: true }) };
  let d = draft('h', 'Quillon');
  for (let n = 0; n < 30; n++) {
    if (p(4) === 0) { const w = (['anc', 'bg', 'cls', 'pkg'] as const)[p(4)]; if (w !== 'pkg' || d.a.cls) d = roll(db, d, w, p, { ...f, die: [4, 6, 8, 10, 12][p(5)] }); continue; }
    const l = asks(db, d, f).filter((x) => !x.wait), q = l[p(l.length)], free = q.options.filter((o) => !o.no).map((o) => o.id), ids: string[] = [];
    while (ids.length < q.need && free.length) ids.push(free.splice(p(free.length), 1)[0]);
    // A rolled package may be one that nobody could choose (2063): then the choice is refused, and the roll stays.
    if (ids.length) try { d = choose(db, d, q.id, ids, f); } catch (e) { if (q.id !== 'pkg' || !d.dice.pkg) throw e; }
  }
  d = fill(d, {}, f, p);
  return { b: finish(db, d, f), d, f };
}

describe('6.2 to 6.5: making a Hero', () => {
  it('rule.6-2 (2032): 400 drafts with changes of mind come out with the scores, HP, Luck, coins, and Talents of the printed statlines', () => {
    for (let i = 0; i < 400; i++) {
      const { b, d, f } = wander(i), h = b.hero, a = tail(h.anc), c = tail(h.cls), g = tail(h.bg), rolled = (k: string): boolean => !!d.dice[k] && !f.matched;
      const ab = ANC[a][0].map((x, j) => x + CLS[c][0][j]);
      if (BG[g][0] < 4) ab[BG[g][0]]++;
      if (a === 'human') ab[AB.indexOf(d.a['anc.human.versatile'][0] as 'STR')]++;
      if (rolled('bg')) ab[d.dice['bg.bonus'][0] - 1]++;
      const pkg = db.packages.get(d.a.pkg[0]), coins = pkg.coins + BG[g][1] + (rolled('pkg') ? 4 : 0), spare = b.coins === coins + 4;
      expect([i, h.ab, h.hpMax, h.luckMax]).toEqual([i, ab, ANC[a][1] + CLS[c][1], ANC[a][2] + (BG[g][0] === 4 ? 1 : 0) + (rolled('anc') && (a === 'halfling' || a === 'goblin') ? 1 : 0)]);
      // 2157: 4c instead of the quality only when nothing could have it.
      if (!spare) expect([i, b.coins]).toEqual([i, coins]);
      else expect([i, rolled('anc') && (a === 'dwarf' || a === 'elf'), [...h.items, ...b.storage].filter((x) => /^(wpn|arm|shd)\./.test(x.e) && !x.qual && (a === 'dwarf' || x.e.startsWith('wpn.')))]).toEqual([i, true, []]);
      expect([i, h.talents.length, new Set(h.talents).size]).toEqual([i, rolled('cls') ? 3 : 2, rolled('cls') ? 3 : 2]);
      expect([i, h.powers.filter((p) => db.powers.get(p).tier > 0 && db.powers.get(p).trad === db.classes.get(h.cls).powers?.trad).length]).toEqual([i, CLS[c][4] + (h.talents.includes('tal.wizard.spell-savant') ? 2 : 0)]);
      // Nothing that cannot be used is carried, and nothing that can be used is in Storage (2063).
      expect([i, b.storage.filter((x) => !equipNo(db, h, x)), h.items.filter((x) => /^(wpn|arm|shd)\./.test(x.e) && equipNo(db, h, x))]).toEqual([i, [], []]);
      expect([i, check(db, h, { ...f, fresh: true })]).toEqual([i, []]);
    }
  });
  it('rule.6-2 (2040): the maximums include the modifier of an item: a rolled Gnome who wears the Knucklebone of the Hanged Man has 1 more Luck', () => {
    // The Tier 1 Special Items (4839) are the Random Ancestry Bonus of the Gnome (2154), so this Hero exists from the first minute. Gnome 9, then 8 twice: "Increase your maximum Luck by 1".
    const d = roll(db, draft('h', 'Quillon'), 'anc', dice([10, 9], [10, 8], [10, 8])), h = finish(db, fill(d, { bg: 'bg.scholar', cls: 'cls.wizard' })).hero;
    expect(h.items.find((x) => x.e === 'itm.hanged-mans-knucklebone')?.slot).toBeTruthy();
    expect(sheet(db, h).luck).toBe(2);
  });
  it('rule.6-2 (2040): what the screens say about classes is written as people write it', () => {
    const l = [powerNo(db, 'cls.assassin', 1, 'pow.arcane.fireball', []), talentNo(db, 'cls.assassin', db.talents.all.find((t) => t.cls === 'cls.rogue')!.id, 'novice', [])];
    for (const h of [{ ...make(FIGHTER).hero, cls: 'cls.assassin', powers: ['pow.arcane.fireball'] }]) l.push(...check(db, h).map((f) => f.text));
    expect(l.filter((x) => /\ba [AEIO]/i.test(x ?? ''))).toEqual([]);
  });
  it('rule.6-3.equipment-eligibility (2061): the exact requirement is enough, one less is not, and a Small Hero never equips Heavy equipment', () => {
    // 3630 to 3800: every weapon, shield, and armour of the book, against Heroes who just meet it, or miss it by one.
    let seen = 0;
    for (const x of [...db.weapons.all.filter((w) => w.id !== 'wpn.unarmed-combat'), ...db.shields.all, ...db.armours.all]) {
      const need = AB.map((a) => (x.req as Partial<Record<string, number>>)[a] ?? -9) as [number, number, number, number], it = { e: x.id, q: 1 };
      const heavy = ((x as { traits?: readonly { t: string }[] }).traits ?? []).some((t) => t.t === 'heavy');
      expect([x.id, equipNo(db, { anc: 'anc.human', ab: need }, it)]).toEqual([x.id, null]);
      expect([x.id, equipNo(db, { anc: 'anc.gnome', ab: need }, it) !== null]).toEqual([x.id, heavy]);
      for (const i of [0, 1, 2, 3]) if (need[i] > -9) { const less = [...need] as typeof need; less[i]--; seen++; expect([x.id, equipNo(db, { anc: 'anc.human', ab: less }, it) !== null]).toEqual([x.id, true]); }
    }
    expect(seen).toBeGreaterThan(60);
    // 2063: a rolled package is not rolled again. A Goblin Fighter (STR -1 + 2 = 1) with package B keeps the Great Falchion in Storage.
    const d = roll(db, choose(db, choose(db, choose(db, draft('h', 'Quillon'), 'anc', 'anc.goblin'), 'bg', 'bg.scholar'), 'cls', 'cls.fighter'), 'pkg', dice([6, 3])), b = finish(db, fill(d));
    expect(b.storage.map((x) => itemName(db, x))).toContain('Great Falchion');
    expect(b.hero.items.some((x) => /falchion/.test(x.e))).toBe(false);
  });
  it('rule.6-3.equipment-eligibility (2061): the +1 Primary Casting Score of a Hybrid at Level 7 counts for requirements, as it is permanent (2736)', () => {
    for (const [cls, item, i] of [['paladin', 'itm.kests-iron-reliquary', 3], ['trickster', 'itm.vanes-annotated-grimoire', 2]] as const) {
      const h: HeroRecord = { ...quickHero(db, seeded(3), { lvl: 7, cls: `cls.${cls}`, anc: 'anc.human' }).hero }, n = (db.specialItems.get(item).req as Record<string, number>)[AB[i]];
      h.ab = [...h.ab]; h.ab[i] = n - 1;
      // The sheet shows the score that the item asks for, and the Hero is still refused.
      expect([cls, sheet(db, h).ab[i], equipNo(db, h, { e: item, q: 1 })]).toEqual([cls, n, null]);
    }
  });
  it('rule.6-3.equipment-eligibility (2063): after a roll, the list of packages still says which ones nobody could choose', () => {
    // A Goblin Scholar and Fighter has STR 1. Package A needs STR 2 for the Shortsword.
    const at = choose(db, choose(db, choose(db, draft('h', 'Quillon'), 'anc', 'anc.goblin'), 'bg', 'bg.scholar'), 'cls', 'cls.fighter'), d = roll(db, at, 'pkg', dice([6, 5])), a = asks(db, d).find((x) => x.id === 'pkg')!.options.find((o) => o.id === 'pkg.fighter.a')!;
    expect(no(() => choose(db, d, 'pkg', 'pkg.fighter.a'))).toMatch(/needs STR 2/);
    expect(a.no).toMatch(/needs STR 2/);
  });
  it('rule.6-3.starting-state (2067): 80 rolled Heroes are of Level 1 with 0 Wounds and full HP on the battlefield, and the check of a new Hero finds a Wound', () => {
    for (let i = 0; i < 80; i++) {
      const h = randomHero(db, seeded(500 + i), { id: 'h', name: 'Quillon' }).hero, t = table({ rows: ['A'], who: { A: { rec: plainRec(h) } } }), u = t.u('A');
      expect([i, h.lvl, h.wounds, h.injuries, u.wounds, u.hp === maxHp(t.s, u)]).toEqual([i, 1, 0, [], 0, true]);
    }
    const h = make(FIGHTER).hero;
    expect([codes({ ...h, wounds: 1 }, { fresh: true }).length, codes({ ...h, lvl: 2, hpMax: h.hpMax + 3 }, { fresh: true }).length].every((n) => n > 0)).toBe(true);
  });
  it('rule.6-4 (2091): Initiative Bonus is INT + SPI, and Max NRG is Level + twice the casting score, at least 0, with the modifiers of the background, the Talents, and Level 7', () => {
    for (let i = 0; i < 240; i++) {
      const lvl = 1 + (i % 10), c = Object.keys(CLS)[i % 12], h = quickHero(db, seeded(900 + i), { lvl, cls: `cls.${c}`, save: true }).hero, s = sheet(db, h), ab = [...h.ab], cast = CLS[c][3];
      if (HYBRID.includes(c) && lvl >= 7) ab[cast]++;
      let nrg = cast < 0 ? 0 : Math.max(0, lvl + 2 * ab[cast]);
      if (cast >= 0) nrg += (h.bg === 'bg.apprentice' ? 2 : 0) + (h.talents.includes('tal.wizard.arcane-reserve') ? 1 + lvl : 0) + (h.talents.includes('tal.sorcerer.living-conduit') ? 4 : 0) + (cast >= 0 && !HYBRID.includes(c) && lvl >= 7 ? 4 : 0);
      expect([i, h.cls, s.ab, s.init, s.nrg]).toEqual([i, `cls.${c}`, ab, ab[2] + ab[3], nrg]);
    }
    // 2092: never below 0, and an Apprentice adds 2 to that 0. A Martial Hero has none (2717).
    const low: HeroRecord = { ...make({ anc: 'anc.goblin', bg: 'bg.apprentice', cls: 'cls.cleric' }).hero, ab: [0, 0, 0, -3] };
    expect([sheet(db, low).nrg, sheet(db, { ...low, cls: 'cls.fighter' }).nrg]).toEqual([2, 0]);
    // 2094 and 2096: a lower maximum takes the current value down, and Max HP is at least 1.
    const t = table({ rows: ['A'], who: { A: { plain: [0, 0, 0, 0], hp: 9 } } });
    t.run((g) => { const u = g.s.units[0]; u.hpMax = 6; clampPools(g, u); });
    expect(t.u('A').hp).toBe(6);
    t.run((g) => { const u = g.s.units[0]; u.hpMax = 8; clampPools(g, u); });
    expect(t.u('A').hp).toBe(6);
    expect(sheet(db, { ...make(FIGHTER).hero, hpMax: -4 }).hp).toBe(1);
  });
  it('rule.6-4 (2092): permanent items change the derived values of the sheet: Speed, Max HP, STR, and maximum Luck', () => {
    const h: HeroRecord = { ...quickHero(db, seeded(8), { lvl: 10, cls: 'cls.fighter', anc: 'anc.human' }).hero, ab: [10, 10, 10, 10], items: [] }, s = sheet(db, h);
    const w = (e: string): ReturnType<typeof sheet> => sheet(db, dress(db, { ...h, items: [{ e, q: 1 }] }));
    // 4826, 4847, 4850, 4854, and 4861.
    expect({ cloak: w('itm.cloak-of-eternity').hp - s.hp, boots: w('itm.boots-of-the-infinite-gale').spd - s.spd, belt: w('itm.belt-of-the-titans').ab[0] - s.ab[0], amulet: w('itm.amulet-of-immortality').hp - s.hp, charm: w('itm.charm-of-epic-luck').luck - s.luck })
      .toEqual({ cloak: 4, boots: 4, belt: 1, amulet: 5, charm: 2 });
  });
  it('rule.6-5 (2106): each category can be rolled by itself, and only that category gives a bonus', () => {
    const base: Set = { ...FIGHTER, anc: 'anc.halfling', cls: 'cls.rogue', talent: db.talents.all.find((t) => t.cls === 'cls.rogue' && t.tier === 'novice')!.id, general: 'gen.fleet', pkg: 'pkg.rogue.b' }, plain = make(base).hero, coins = make(base).coins;
    const rolled = (what: 'anc' | 'bg' | 'cls' | 'pkg', d: Chance): Built => { let x = draft('h', 'Quillon'); if (what === 'pkg') x = choose(db, x, 'cls', 'cls.rogue'); return finish(db, fill(roll(db, x, what, d), { ...base, 'cls.list': 'SPI' })); };
    const diff = (b: Built): unknown[] => [b.hero.ab.map((x, i) => x - plain.ab[i]), b.hero.luckMax - plain.luckMax, b.hero.talents.length - plain.talents.length, b.coins - coins, b.hero.hpMax - plain.hpMax];
    expect(diff(rolled('anc', dice([10, 6])))).toEqual([[0, 0, 0, 0], 1, 0, 0, 0]);
    expect(diff(rolled('bg', dice([20, 1], [4, 4])))).toEqual([[0, 0, 0, 1], 0, 0, 0, 0]);
    expect(diff(rolled('cls', dice([12, 2])))).toEqual([[0, 0, 0, 0], 0, 1, 0, 0]);
    expect(diff(rolled('pkg', dice([6, 4])))).toEqual([[0, 0, 0, 0], 0, 0, 4, 0]);
  });
  it('rule.6-5.random-ancestry-bonus (2117): a Hero who chooses the same ancestry after a roll loses the bonus', () => {
    for (const [r, anc] of [[[[10, 5]], 'anc.halfling'], [[[10, 1], [10, 3]], 'anc.human'], [[[10, 10], [10, 9]], 'anc.demonborn'], [[[10, 9], [10, 2], [10, 3]], 'anc.gnome']] as [[number, number][], string][]) {
      const set: Set = { anc, bg: 'bg.farmer', cls: 'cls.cleric' }, d = roll(db, draft('h', 'Quillon'), 'anc', dice(...r)), got = finish(db, fill(d, set)), chosen = finish(db, fill(choose(db, d, 'anc', anc), set)), plain = make(set);
      expect(got.hero.anc).toBe(anc);
      expect([anc, chosen.hero.luckMax, all(chosen)]).toEqual([anc, plain.hero.luckMax, all(plain)]);
      expect([anc, got.hero.luckMax !== plain.hero.luckMax || Object.keys(all(got)).length > Object.keys(all(plain)).length]).toEqual([anc, true]);
    }
  });
  it('rule.6-5.random-background-bonus (2121): 1 STR, 2 DEX, 3 INT, 4 SPI, on top of the bonus of the background, and matched play does not roll it', () => {
    const base = make({ ...FIGHTER, bg: 'bg.farmer' }).hero.ab;
    for (const x of [1, 2, 3, 4]) {
      expect(bare(BOOK[2185 + x - 1])).toBe(`- ${x}: ${AB[x - 1]}`);
      const h = finish(db, fill(roll(db, draft('h', 'Quillon'), 'bg', dice([20, 1], [4, x])), FIGHTER)).hero;
      expect([x, h.bg, h.ab.map((v, i) => v - base[i])]).toEqual([x, 'bg.farmer', [1, 2, 3, 4].map((y) => (y === x ? 1 : 0))]);
    }
    const f = { matched: true };
    expect(finish(db, fill(roll(db, draft('h', 'Quillon'), 'bg', dice([20, 1]), f), FIGHTER, f), f).hero.ab).toEqual(base);
  });
  it('rule.6-5.random-class-bonus (2130): the d10 counts each printed list from the top, any archetype may gain it, and a duplicate or NRG without a pool is rolled again', () => {
    const LISTS: [string, number, number][] = [['STR', 2682, 2691], ['DEX', 2695, 2704], ['INT', 2708, 2717], ['SPI', 2721, 2730]];
    // The Fighter has no NRG pool: Sharp Mind, Channel Energy (2653, 2654), and Resist Power (2663).
    const NRG = ['Sharp Mind', 'Channel Energy', 'Resist Power'];
    for (const [cls, face] of [['cls.fighter', 1], ['cls.cleric', 3]] as const) for (const [list, a, b] of LISTS) names(a, b).forEach((name, i) => {
      let d = choose(db, roll(db, draft('h', 'Quillon'), 'cls', dice([4, face]), { die: 4 }), 'cls.list', list);
      const again = cls === 'cls.fighter' && NRG.includes(name), other = names(a, b).findIndex((x) => !NRG.includes(x)), r = again ? dice([10, i + 1], [10, other + 1]) : dice([10, i + 1]);
      d = roll(db, d, 'cls.talent', r);
      expect([cls, list, i + 1, db.talents.get(d.a['cls.talent'][0]).name, r.left()]).toEqual([cls, list, i + 1, again ? names(a, b)[other] : name, 0]);
      // 2615: the General Talent of Level 1 cannot be the same one.
      if (listsOf(db.classes.get(cls)).includes(list as 'STR')) expect(asks(db, d).find((x) => x.id === 'general')!.options.find((o) => o.id === d.a['cls.talent'][0])!.no).toMatch(/already/);
    });
    // The other order: Fleet was chosen, and the 2 on the DEX list is Fleet again.
    let d = choose(db, roll(db, draft('h', 'Quillon'), 'cls', dice([12, 1])), 'general', 'gen.fleet');
    d = roll(db, choose(db, d, 'cls.list', 'DEX'), 'cls.talent', dice([10, 2], [10, 2], [10, 1]));
    expect(d.a['cls.talent']).toEqual(['gen.acrobatic']);
  });
  it('rule.6-5.random-starting-package-bonus (2136): 1 and 2 are A, 3 and 4 are B, 5 and 6 are C, with 4c more, and matched play takes the table without the coins', () => {
    for (const c of Object.keys(CLS)) for (const x of [1, 2, 3, 4, 5, 6]) {
      const at = choose(db, choose(db, choose(db, draft('h', 'Quillon'), 'anc', 'anc.human'), 'bg', 'bg.farmer'), 'cls', `cls.${c}`), id = `pkg.${c}.${'aabbcc'[x - 1]}`;
      const d = roll(db, at, 'pkg', dice([6, x])), m = roll(db, at, 'pkg', dice([6, x]), { matched: true }), coins = db.packages.get(id).coins + 1;
      expect([c, x, d.a.pkg, finish(db, fill(d)).coins, m.a.pkg, finish(db, fill(m, {}, { matched: true }), { matched: true }).coins]).toEqual([c, x, [id], coins + 4, [id], coins]);
    }
    // 2142: all four rolled together in matched play give no bonus at all, and roll no bonus die.
    const f = { matched: true };
    let d = roll(db, draft('h', 'Quillon'), 'anc', dice([10, 1]), f);
    d = roll(db, roll(db, roll(db, d, 'bg', dice([20, 20]), f), 'cls', dice([12, 1]), f), 'pkg', dice([6, 1]), f);
    const b = finish(db, fill(d, {}, f), f), plain = make({ anc: d.a.anc, bg: d.a.bg, cls: d.a.cls, pkg: d.a.pkg });
    expect([b.hero.ab, b.hero.luckMax, b.hero.talents.length, b.coins, all(b)]).toEqual([plain.hero.ab, plain.hero.luckMax, 2, plain.coins, all(plain)]);
  });
});

/* =================================================================== the tables */

describe('6.6, 6.10, and 6.11: the random tables', () => {
  it('rule.6-6.random-ancestry-table (2148): every face of the printed table, the ten Human Trinkets, the two rolls of the Gnome, and the item of the Dwarf and the Elf', () => {
    for (const [d10, name] of rows(2213, 2217)) for (const x of faces(d10)) {
      const r = roll(db, draft('h', 'Quillon'), 'anc', dice([10, x], ...(name === 'Human' ? [[10, 4]] : name === 'Gnome' ? [[10, 1], [10, 10]] : []) as [number, number][]));
      expect([x, db.ancestries.get(r.a.anc[0]).name]).toEqual([x, name]);
    }
    // 2150 and the table of 6.7: ten Human Trinkets, five Holy Wafers among them.
    for (const [n, name] of rows(TRINKETS, TRINKETS + 9)) {
      const [x, q = '1'] = name.split(' ×'), b = finish(db, fill(roll(db, draft('h', 'Quillon'), 'anc', dice([10, 2], [10, Number(n)])), FIGHTER)), plain = make(FIGHTER), more = all(b);
      for (const k in all(plain)) if (!(more[k] -= all(plain)[k])) delete more[k];
      expect([n, more]).toEqual([n, { [x]: Number(q) }]);
    }
    // 2154: two rolls on Tier 1 Special Items (4832 to 4841), and one of the two is kept.
    for (const [n, name] of rows(4904, 4913)) {
      const other = (Number(n) % 10) + 1, d = roll(db, draft('h', 'Quillon'), 'anc', dice([10, 9], [10, other], [10, Number(n)])), q = asks(db, d).find((x) => x.id === 'anc.keep')!, o = q.options.find((x) => x.name === name)!;
      const b = finish(db, fill(d, { bg: 'bg.farmer', cls: 'cls.cleric', 'anc.keep': o.id }));
      expect([n, q.options.length, [...b.hero.items, ...b.storage].filter((x) => x.e.startsWith('itm.')).map((x) => itemName(db, x))]).toEqual([n, 2, [name]]);
    }
    // 2157: the Dwarf takes one mundane weapon, armour, or shield, and the Elf no leather. Paladin A: Mace, Targe, and Ring Shirt.
    const opts = (face: number): string[] => {
      let d = roll(db, draft('h', 'Quillon'), 'anc', dice([10, face]));
      d = roll(db, choose(db, choose(db, d, 'bg', 'bg.farmer'), 'cls', 'cls.paladin'), 'pkg', dice([6, 1]));
      return asks(db, d).find((x) => x.id === 'anc.item')!.options.map((o) => o.name).sort();
    };
    expect(opts(7)).toEqual(['Mace', 'Ring Shirt', 'Sickle', 'Targe']);
    expect(opts(8)).toEqual(['Mace', 'Ring Shirt', 'Sickle']);
  });
  it('rule.6-6.rare-ancestry-table (2161): every face of the printed table, with its gift, and a second rare Hero is rolled again', () => {
    const GIFT: Record<string, Record<string, number>> = { Orc: { 'Masterwork Handaxe': 1, 'Ring Shirt': 1 }, 'Deep Elf': { 'Masterwork Dagger': 1, 'Basic Venom': 5 }, Demonborn: { "Demon's Horn": 1 }, Drakeblood: { 'Masterwork Spear': 1, 'Hide Cuirass': 1 }, Goblin: {}, Ratkin: {} };
    for (const [d10, name] of rows(2226, 2231)) for (const x of faces(d10)) {
      const set: Set = { bg: 'bg.hermit', cls: 'cls.sorcerer', pkg: 'pkg.sorcerer.c' }, d = roll(db, draft('h', 'Quillon'), 'anc', dice([10, 10], [10, x])), b = finish(db, fill(d, set)), plain = make({ ...set, anc: d.a.anc }), more: Record<string, number> = {};
      const a = all(b), p = all(plain);
      for (const k in a) if (a[k] !== p[k]) more[k] = a[k] - (p[k] ?? 0);
      expect([x, db.ancestries.get(b.hero.anc).name, more, b.hero.luckMax - plain.hero.luckMax]).toEqual([x, name, GIFT[name], name === 'Goblin' ? 1 : 0]);
    }
    // 2211: "reroll that ancestry result until it is legal".
    expect(roll(db, draft('h', 'Quillon'), 'anc', dice([10, 10], [10, 1], [10, 10], [10, 10], [10, 7]), { rare: true }).a.anc).toEqual(['anc.dwarf']);
  });
  it('rule.6-6.rare-ancestry-table (2165): the Teeth of a rolled Ratkin give Poisoned [d4] once per round, and those of a chosen one do not', () => {
    const base = (rolled: boolean): HeroRecord => plainRec(rolled ? finish(db, fill(roll(db, draft('h', 'Quillon'), 'anc', dice([10, 10], [10, 5])), { cls: 'cls.fighter' })).hero : make({ anc: 'anc.ratkin', cls: 'cls.fighter' }).hero);
    // RC532 2228: "you may make that enemy Poisoned [d4]".
    const bite = (rec: HeroRecord): unknown => {
      const t = table({ rows: ['AB'], who: { A: { rec, ap: 9 }, B: rival({ plain: [9, -9, 0, -9], hp: 90 }) } }).say('yes').start('A'), id = legal.actions(t.s, t.id('A')).find((x) => x.label === 'Teeth')!.id;
      for (let i = 0; i < 6 && t.u('B').hp === 90; i++) t.act(id, 'B');
      expect(t.u('B').hp).toBeLessThan(90);
      return t.u('B').cond.find((x) => x.c === 'poisoned')?.d;
    };
    expect(bite(base(false))).toBe(undefined);
    expect(C.rules.has(RATKIN_MARK)).toBe(true);
    expect(bite(base(true))).toBe(4);
  });
  it('rule.6-6.rare-ancestry-table (2165): the bite of a rolled Ratkin is refused on any other ancestry, and in matched play (2142)', () => {
    const r = make({ anc: 'anc.ratkin', cls: 'cls.fighter' }, { matched: true }).hero, h = make(FIGHTER).hero;
    expect(codes(r, { matched: true })).toEqual([]);
    expect([codes({ ...h, marks: [RATKIN_MARK] }).length > 0, codes({ ...r, marks: [RATKIN_MARK] }, { matched: true }).length > 0]).toEqual([true, true]);
  });
  it('rule.6-10.random-background-table (2397): the twenty faces of the d20', () => {
    const l = rows(2462, 2481);
    expect(l.length).toBe(20);
    for (const [n, name] of l) expect([n, db.backgrounds.get(roll(db, draft('h', 'Quillon'), 'bg', dice([20, Number(n)], [4, 1])).a.bg[0]).name]).toEqual([n, name]);
  });
  it('rule.6-11 (2582): the twelve printed classes, each on every die that can show it, and no other die', () => {
    const l = rows(2649, 2660);
    expect(l.length).toBe(12);
    for (const die of [4, 6, 8, 10, 12]) for (const [n, name] of l) if (Number(n) <= die) expect([die, n, db.classes.get(roll(db, draft('h', 'Quillon'), 'cls', dice([die, Number(n)]), { die }).a.cls[0]).name]).toEqual([die, n, name]);
    for (const die of [3, 20, 100]) expect(no(() => roll(db, draft('h', 'Quillon'), 'cls', seeded(1), { die }))).toMatch(/d4, d6, d8, d10, or d12/);
  });
});

/* =============================================================== 6.14 and 6.15 */

describe('6.14 and 6.15: APL and Hirelings', () => {
  it('rule.6-14 (3240): the sum by the number of Heroes, rounded down once at the end, and a Hireling on the field changes nothing', () => {
    expect([[1, 2], [3, 4, 4, 4], [10, 10, 10, 9], [1, 1, 1, 10], [7]].map((l) => apl(l.map((lvl) => ({ lvl }))))).toEqual([1, 3, 9, 3, 7]);
    const h = make(FIGHTER).hero, at = (lvl: number, id: string): HeroRecord => ({ ...plainRec(h), id, lvl }), s = emptyState({ seed: 1, mode: 'pve', profile: 'core', scenario: 'test', size: 2 }, table({ rows: ['.'], who: {} }).s.map);
    parties(s, { parties: [{ side: 0, name: 'Party', heroes: [at(5, 'a'), at(4, 'b')], hirelings: [{ id: 'x', entry: 'hire.squire', name: 'Pell' }, { id: 'y', entry: 'pet.hawk', name: 'Kes' }], leader: 0 }] } as never);
    expect([s.apl, aplOf([5, 4]), s.units.filter((u) => u.side === 0).length]).toEqual([4, 4, 4]);
  });
  it('rule.6-15 (3260): every Hireling of the book: cost, Min SPI, 2 AP, HP, AV, scores of 0, and only the attacks that are printed', () => {
    const list = hireList(db), print = rows(15679, 15693);
    expect(list.length).toBeGreaterThan(print.length);
    for (const [name, spi, cost, spd, , hp, av, attack, text] of print) {
      const x = list.find((y) => y.name === name)!, t = table({ rows: ['HB'], who: { H: { hire: x.id }, B: rival({ hp: 60 }), A: { plain: [0, 0, 0, 0] } } }), u = t.u('H');
      expect([name, x.minSpi, `${x.cost}c`]).toEqual([name, Number(spi), cost]);
      expect([name, u.apMax, u.hp, u.av, u.spd / 2, AB.map((a) => ability(t.s, u, a)), u.luck, u.nrg]).toEqual([name, 2, Number(hp), Number(av), parseInt(spd, 10), [0, 0, 0, 0], 0, 0]);
      t.start('H');
      // 3275: no unarmed attack for those who have "None". 3264: Block only with the AD of a printed shield. 3268: only the Porter carries.
      expect([name, legal.actions(t.s, u.id).filter((b) => /^(attack|nat|dual)/.test(b.id)).map((b) => b.label)]).toEqual([name, attack === 'None' ? [] : [attack.slice(0, attack.indexOf(':'))]]);
      expect([name, mayBlock(t.s, u)]).toEqual([name, /Gain d\d+ AD/.test(text)]);
      if (name !== 'Porter') expect([name, mayCarry(t.s, u)]).toEqual([name, false]);
    }
    // 3274: the listed damage is complete. The Mauler: 1d10 + 2, against someone without armour.
    const m = table({ rows: ['HB'], who: { H: { hire: 'hire.mauler' }, B: rival({ hp: 30 }), A: { plain: [0, 0, 0, 0] } } }).start('H').dice([10, 5]);
    m.act(legal.actions(m.s, m.id('H')).find((b) => b.label === 'War Maul')!.id, 'B');
    expect(m.u('B').hp).toBe(23);
    // 3264: the Guard has AV 2 always, and d8 AD from the Heater Shield with Block: 9 + 3 - 2 - 4 = 6 of 12 HP.
    const g = table({ rows: ['HB'], who: { H: { hire: 'hire.guard' }, B: rival({ plain: [3, 0, 0, 0], rec: { items: [{ e: 'wpn.longsword', q: 1 }] } }), A: { plain: [0, 0, 0, 0] } } }).say('react.block').start('B').dice([10, 9], [8, 4]);
    g.act('attack:0', 'H');
    expect([g.u('H').hp, g.left]).toEqual([6, 0]);
  });
  it('rule.6-15 (3270): a Hireling at 0 HP leaves play and gives 0 CV, and the hiring rules hold for companions as well', () => {
    const t = table({ rows: ['HB'], who: { H: { hire: 'hire.squire', hp: 1 }, B: rival({ plain: [9, 0, 0, 0], rec: { items: [{ e: 'wpn.longsword', q: 1 }] } }), A: { plain: [0, 0, 0, 0] } } });
    t.start('B').dice([10, 6]).act('attack:0', 'H');
    expect([['dead', 'gone'].includes(t.u('H').at), t.evs('defeat').map((e) => e.cv ?? 0)]).toEqual([true, [0]]);
    // 15539: 8 in the Stronghold, companions included. 15537: 1 TAP and the cost. No refund.
    const eight = Array.from({ length: 8 }, (_, i): HirelingRecord => ({ id: `x${i}`, entry: i % 2 ? 'pet.hawk' : 'hire.porter', name: 'Pell' })), purse = { coins: 100, tap: 1 };
    expect([hireNo(db, 'pet.hawk', eight, purse) !== null, hireNo(db, 'pet.hawk', dismiss(eight, 'x0'), purse), hireNo(db, 'pet.hawk', [], { coins: 31, tap: 1 }) !== null, hireNo(db, 'pet.hawk', [], { coins: 100, tap: 0 }) !== null]).toEqual([true, null, true, true]);
    expect((({ coins, tap }) => [coins, tap])(hire(db, 'pet.hawk', 'n', [], purse))).toEqual([68, 0]);
    // 15549 to 15552: heroes, maximum, and per Hero. 15558: the printed SPI of the Hero, 15560.
    const h = make(FIGHTER).hero, party = (n: number): HeroRecord[] => Array.from({ length: n }, (_, i) => ({ ...h, id: `h${i}`, ab: [0, 0, 0, 9] as [number, number, number, number] }));
    for (const [n, max, per] of rows(15658, 15661).map((r) => r.map((x) => parseInt(x, 10)))) {
      const l = eight.slice(0, max), to = Object.fromEntries(l.map((x, i) => [x.id, `h${Math.floor(i / per)}`]));
      expect([n, deployNo(db, party(n), l, to), deployNo(db, party(n), eight.slice(0, max + 1), { ...to, [`x${max}`]: 'h0' }) !== null, per * n > max || n === 1 ? true : deployNo(db, party(n), eight.slice(0, per + 1), Object.fromEntries(eight.slice(0, per + 1).map((x) => [x.id, 'h0']))) !== null]).toEqual([n, null, true, true]);
    }
    expect(deployNo(db, [{ ...h, ab: [9, 9, 9, 3] }], [{ id: 'x', entry: 'pet.hawk', name: 'Kes' }], { x: h.id })).toMatch(/SPI 4/);
  });
});

/* ======================================================================= 6.16 */

describe('6.16: advancement', () => {
  it('rule.6-16 (3279): a new Hero has no Level to gain by itself, and Level 10 is the end for every class', () => {
    for (const c of Object.keys(CLS)) {
      const h = quickHero(db, seeded(40), { lvl: 10, cls: `cls.${c}` }).hero;
      expect([c, gainAsks(db, h), no(() => gainLevel(db, h, {})) !== '', trainNo(db, h, 11, 10, { coins: 9999, tap: 9 }) !== null]).toEqual([c, [], true, true]);
      expect(codes({ ...h, lvl: 11, hpMax: h.hpMax + CLS[c][2] }).length).toBeGreaterThan(0);
    }
  });
  it('rule.6-16.gaining-a-level (3285): 72 Heroes from Level 1 to 10 at random, counted again at every Level from 2702 to 2711 and the class entries', () => {
    for (let i = 0; i < 72; i++) {
      const p = seeded(3000 + i), c = Object.keys(CLS)[i % 12];
      let h = quickHero(db, p, { lvl: 1, cls: `cls.${c}`, save: true }).hero, plus = 0, general = 1;
      const from = h.hpMax, sum = h.ab.reduce((a, b) => a + b, 0), own = (x: HeroRecord): string[] => x.powers.filter((q) => db.powers.get(q).tier > 0 && db.powers.get(q).trad === db.classes.get(x.cls).powers?.trad), start = own(h).length;
      h = { ...h, hp: 1 };
      while (h.lvl < 10) {
        const a = randomGain(db, h, p), was = h, lvl = h.lvl + 1;
        if (p(2) && was.powers.length && gainAsks(db, h, a).some((x) => x.id === 'swap.out' && x.options.length)) {
          // 5384: one known Power of Tier 1 to 3 for another of an open tier, at any Level gained.
          a['swap.out'] = [own(h)[p(own(h).length)]];
          const o = gainAsks(db, h, a).find((x) => x.id === 'swap.in')!.options.filter((x) => !x.no);
          if (o.length) a['swap.in'] = [o[p(o.length)].id]; else delete a['swap.out'];
        }
        h = gainLevel(db, h, a);
        plus += { 2: 2, 10: 2 }[lvl] ?? 0;
        if ([4, 6, 8].includes(lvl)) { if (h.ab.join() === was.ab.join()) general++; else plus++; }
        if ([2, 10].includes(lvl)) expect(h.ab.map((x, j) => x - was.ab[j]).sort()).toEqual([0, 0, 1, 1]);
        const cls = (tier: string): number => h.talents.filter((t) => db.talents.get(t).cls && db.talents.get(t).tier === tier).length, savant = h.talents.includes('tal.wizard.spell-savant') ? 2 : 0;
        expect([i, lvl, h.lvl, h.hpMax, h.hp, h.ab.reduce((x, y) => x + y, 0)]).toEqual([i, lvl, lvl, from + CLS[c][2] * (lvl - 1), 1, sum + plus]);
        expect([i, lvl, cls('novice'), cls('adept'), cls('master'), h.talents.filter((t) => !db.talents.get(t).cls).length]).toEqual([i, lvl, lvl >= 3 ? 2 : 1, lvl >= 7 ? 2 : lvl >= 5 ? 1 : 0, lvl >= 9 ? 1 : 0, general]);
        // 2937 and the like: one more Power at Levels 3, 5, 7, and 9, two at once with Spell Savant, and none twice (5385).
        if (CLS[c][4]) expect([i, lvl, own(h).length, new Set(h.powers).size]).toEqual([i, lvl, start + [3, 5, 7, 9].filter((x) => x <= lvl).length + (savant && !(start > CLS[c][4]) ? 2 : 0), h.powers.length]);
        else expect(own(h)).toEqual([]);
        const top = HYBRID.includes(c) ? (lvl >= 7 ? 2 : 1) : lvl >= 9 ? 3 : lvl >= 5 ? 2 : 1;
        if (CLS[c][4]) expect([i, lvl, tierAt(db.classes.get(h.cls), lvl), Math.max(...own(h).map((q) => db.powers.get(q).tier)) <= top]).toEqual([i, lvl, top, true]);
        expect([i, lvl, check(db, { ...h, hp: undefined })]).toEqual([i, lvl, []]);
      }
    }
  });
  it('rule.6-16.gaining-a-level (3287): a finished Hero who was tampered with in any one way fails the check', () => {
    const o = { fresh: true, matched: true };
    for (let i = 0; i < 120; i++) {
      const p = seeded(9000 + i), lvl = 1 + (i % 10), c = `cls.${Object.keys(CLS)[i % 12]}`, h = quickHero(db, p, { lvl, cls: c, matched: true }).hero, k = db.classes.get(c), lists = listsOf(k);
      expect([i, codes(h, o)]).toEqual([i, []]);
      const bad = (what: string, f: (x: HeroRecord) => void): void => { const x = structuredClone(h); f(x); expect([i, c, lvl, what, codes(x, o).length > 0]).toEqual([i, c, lvl, what, true]); };
      const spare = db.talents.all.filter((t) => !t.cls && lists.includes(t.list!) && !h.talents.includes(t.id) && !talentPicks(db, t.id) && !(usesNrg(t) && !k.nrg)), other = db.talents.all.filter((t) => t.cls && t.cls !== c);
      if (lvl < 10) bad('one Level more', (x) => { x.lvl++; x.hpMax += k.hpLevel; });
      if (lvl > 1) bad('one Level less', (x) => { x.lvl--; x.hpMax -= k.hpLevel; });
      bad('without a Talent', (x) => { x.talents.splice(p(x.talents.length), 1); });
      bad('one General Talent too many', (x) => { x.talents.push(spare[p(spare.length)].id); });
      bad('the Talent of another class', (x) => { x.talents[x.talents.findIndex((t) => t.startsWith('tal.'))] = other[p(other.length)].id; });
      bad('Max HP', (x) => { x.hpMax += p(2) ? 1 : -1; });
      bad('Luck', (x) => { x.luckMax++; });
      bad('a score', (x) => { x.ab[p(4)] += p(2) ? 1 : -1; });
      if (k.powers) {
        const own = h.powers.filter((q) => db.powers.get(q).tier > 0 && db.powers.get(q).trad === k.powers!.trad), more = db.powers.all.filter((q) => q.trad === k.powers!.trad && q.tier === 1 && !h.powers.includes(q.id)), high = db.powers.all.filter((q) => q.trad === k.powers!.trad && q.tier === tierAt(k, lvl) + 1);
        bad('a Power less', (x) => { x.powers = x.powers.filter((q) => q !== own[0]); });
        bad('a Power more', (x) => { x.powers.push(more[p(more.length)].id); });
        if (high.length) bad('a Power of a closed tier', (x) => { x.powers[x.powers.indexOf(own[0])] = high[p(high.length)].id; });
      }
    }
    // 3289: the two +1 of Level 2 go to different scores, and a Level cannot be taken without its choices.
    const h = make(FIGHTER).hero;
    expect([gainNo(db, h, {}), gainNo(db, h, { scores: ['STR', 'STR'] }), gainNo(db, h, { scores: ['STR'] }), gainNo(db, h, { scores: ['STR', 'SPI'] })].map((x) => x === null)).toEqual([false, false, false, true]);
    // 5383: at Level 5 a Wizard may take Tier 1 or Tier 2, and no Tier 3.
    const l = powerOptions(db, 'cls.wizard', 5, []), of = (tier: number): boolean[] => [...new Set(l.filter((x) => db.powers.get(x.id).tier === tier).map((x) => !x.no))];
    expect([of(1), of(2), of(3).includes(true)]).toEqual([[true], [true], false]);
  });
  it('rule.6-16.train (3299): 1 TAP and the cost of one Level, no second Level without Catch-Up Training, and a refused action takes nothing', () => {
    const h = make(FIGHTER).hero, up = { scores: ['STR', 'DEX'] }, purse = { coins: 20, tap: 2 };
    const r = train(db, h, 2, 1, purse, [up]);
    expect([r.hero.lvl, r.hero.hpMax - h.hpMax, r.coins, r.tap, h.lvl]).toEqual([2, 3, 4, 1, 1]);
    // The Town Phase APL is 1 or 2: no Level 3 in one action.
    expect([trainNo(db, h, 3, 1, { coins: 999, tap: 9 }) !== null, trainNo(db, h, 3, 2, { coins: 999, tap: 9 }) !== null, trainNo(db, h, 2, 1, { coins: 15, tap: 9 }) !== null, trainNo(db, h, 2, 1, { coins: 16, tap: 0 }) !== null, trainNo(db, h, 2, 1, { coins: 16, tap: 1 })]).toEqual([true, true, true, true, null]);
    // 3305: Hirelings gain no Levels. A Level with a wrong answer costs nothing.
    expect(trainNo(db, { id: 'x', entry: 'hire.squire', name: 'Pell' }, 2, 5, { coins: 999, tap: 9 })).not.toBe(null);
    expect([no(() => train(db, h, 2, 1, purse, [{ scores: ['STR'] }])) !== '', purse]).toEqual([true, { coins: 20, tap: 2 }]);
  });
  it('rule.6-16.catch-up-training (3309): any number of Levels up to the APL of the Town Phase, each paid and each answered, and one Level for everyone else', () => {
    const p = seeded(77), h = gainLevel(db, make(FIGHTER).hero, { scores: ['STR', 'DEX'] }), steps: Record<string, string[]>[] = [];
    let x = h;
    while (x.lvl < 5) { const a = randomGain(db, x, p); steps.push(a); x = gainLevel(db, x, a); }
    expect([1, 2, 3, 5, 9].map((n) => trainLimit(h, n))).toEqual([3, 3, 3, 5, 9]);
    // From 2 to 5 with APL 5: 24 + 32 + 40, 1 TAP, and the Hero of three single gains.
    const r = train(db, h, 5, 5, { coins: 100, tap: 1 }, steps);
    expect([r.coins, r.tap, r.hero]).toEqual([4, 0, x]);
    expect([trainNo(db, h, 5, 5, { coins: 95, tap: 1 }) !== null, trainNo(db, h, 6, 5, { coins: 999, tap: 1 }) !== null, trainNo(db, h, 4, 5, { coins: 56, tap: 1 }), no(() => train(db, h, 5, 5, { coins: 100, tap: 1 }, steps.slice(0, 2))) !== '']).toEqual([true, true, null, true]);
    // At the APL, or above it, there is no catching up. 3313: the APL is the number of the Town Phase, not of the Hero who grows.
    expect([trainNo(db, x, 7, 5, { coins: 999, tap: 1 }) !== null, trainNo(db, x, 6, 5, { coins: 48, tap: 1 }), trainNo(db, x, 6, 1, { coins: 48, tap: 1 })]).toEqual([true, null, null]);
  });
  it('rule.6-16.training-cost (3317): the nine printed rows, and the sum of several of them', () => {
    const l = rows(3382, 3390).map((r) => r.map((x) => parseInt(x, 10)));
    expect(l.length).toBe(9);
    for (const [a, b, c] of l) expect([a, b, trainingCost(db, a, b)]).toEqual([a, b, c]);
    for (const [a] of l) for (const [, b] of l) if (b > a) expect(trainingCost(db, a, b)).toBe(l.filter((r) => r[0] >= a && r[1] <= b).reduce((s, r) => s + r[2], 0));
    expect(trainingCost(db, 1, 10)).toBe(432);
  });
});

/* ======================================================================= 6.17 */

describe('6.17: matched one-off play', () => {
  it('rule.6-17 (3331): 80 built parties of every size, Level, and style keep every rule, and every coin of the pool is spent at list price or left over', () => {
    const price = new Map(market(db).map((x) => [x.name, x.price])), list = STYLES.map((x) => (x as unknown as { id?: string }).id ?? x) as never[];
    for (let i = 0; i < 80; i++) {
      const p = seeded(6000 + i), lvl = 1 + (i % 10), size = 1 + p(4), coins = i % 3 ? undefined : p(80) * size, q = quickParty(db, p, { size, lvl, id: 'z', style: list[i % list.length], ...(coins === undefined ? {} : { coins }) });
      expect([i, checkParty(db, q.heroes, q.leader, { size, lvl, matched: true })]).toEqual([i, []]);
      expect([i, q.heroes.flatMap((h) => misfits(db, h))]).toEqual([i, []]);
      // 3336: the pool is the Starting Coins of all, without the bonus of a roll, and what the format adds.
      const pool = q.made.reduce((s, m) => s + db.packages.get(m.draft.a.pkg[0]).coins + BG[tail(m.hero.bg)][1], coins ?? 0);
      expect([i, q.pool, q.left + q.bought.reduce((s, x) => s + x.price, 0)]).toEqual([i, pool, pool]);
      expect([i, q.bought.filter((x) => price.get(x.name) !== x.price), q.left >= 0]).toEqual([i, [], true]);
      expect(new Set(q.heroes.map((h) => h.name)).size).toBe(size);
    }
  });
  it('rule.6-17 (3336): the shop has mundane goods, Tier 1 and 2 consumables, and enhanced items below Rare, and nothing that needs a commission or a purse too small', () => {
    const l = market(db);
    expect(l.filter((x) => x.it.e.startsWith('itm.') || x.it.e.startsWith('trinket.') || (x.it.plus ?? 0) >= 3 || (!x.it.qual && /\.t[345]\./.test(x.it.e))).map((x) => x.name)).toEqual([]);
    const at = (e: string, more = {}): string | null => buyNo(db, { e, q: 1, ...more } as never, 9999);
    expect([at('wpn.longsword'), at('pot.t1.healing-potion'), at('gear.rope')]).toEqual([null, null, null]);
    expect([at('itm.hanged-mans-knucklebone'), at('trinket.1')].map((x) => x !== null)).toEqual([true, true]);
    const mace = l.find((x) => x.name === 'Mace')!;
    expect([mace.price, buyNo(db, mace.it as never, 1) !== null, buyNo(db, mace.it as never, 2)]).toEqual([2, true, null]);
    // 3339 and 3341.
    const h = make(FIGHTER).hero, orc = (id: string): HeroRecord => ({ ...make({ anc: 'anc.orc', cls: 'cls.fighter' }).hero, id });
    expect([checkParty(db, [h], 0, { hirelings: 1, matched: true } as never).map((f) => f.code), checkParty(db, [orc('a'), orc('b')], 0, { matched: true }).map((f) => f.code)]).toEqual([['hirelings'], ['rare']]);
  });
  it('rule.6-17 (3336): a Hero is dressed with 5 Permanent Special Items at most, a named weapon and shield included (3389)', () => {
    const h: HeroRecord = { ...quickHero(db, seeded(1), { lvl: 10, cls: 'cls.fighter', anc: 'anc.human' }).hero, ab: [10, 10, 10, 10] };
    const items = ['itm.witchglass-lenses', 'itm.deadhand-gauntlets', 'itm.gravebell-gorget', 'itm.grave-step-anklets', 'itm.pilgrims-quilted-coat', 'itm.surestrike-sword', 'itm.vanguards-targe'].map((e) => ({ e, q: 1 })), d = dress(db, { ...h, items }, { hold: 'shield', fights: true });
    expect(d.items.filter((x) => x.slot && x.e.startsWith('itm.')).length).toBeLessThanOrEqual(5);
    expect(codes(d)).not.toContain('special');
  });
});

/* ==================================== the second audit, of what was corrected */

describe('the second audit: items, requirements, injuries, and gifts', () => {
  const NONE = { hp: 0, nrg: 0, luck: 0, spd: 0, STR: 0, DEX: 0, INT: 0, SPI: 0 };
  /** A Human Wizard of Level 7 with every score at 9, who has nothing on. */
  const bareHero = (o: Partial<HeroRecord> = {}): HeroRecord => ({ ...quickHero(db, seeded(11), { lvl: 7, cls: 'cls.wizard', anc: 'anc.human' }).hero, ab: [9, 9, 9, 9], items: [], talents: [], bg: 'bg.scholar', injuries: [], ...o });
  const nums = (h: HeroRecord): Record<string, number> => { const s = sheet(db, h); return { hp: s.hp, nrg: s.nrg, luck: s.luck, spd: s.spd, STR: s.ab[0], DEX: s.ab[1], INT: s.ab[2], SPI: s.ab[3] }; };
  const less = (a: Record<string, number>, b: Record<string, number>): Record<string, number> => Object.fromEntries(Object.keys(a).map((k) => [k, a[k] - b[k]]));

  it('rule.6-2 (2053): every permanent item of 7.17 changes the sheet by what its printed text says, and by nothing else', () => {
    const base = nums(bareHero()), seen: string[] = [];
    for (const x of db.specialItems.all.filter((y) => !y.consumable && y.slot !== 'hands' && y.slot !== 'chest')) {
      // A sentence with a condition, a cost, or a limit gives nothing for good.
      const text = (x.effect ?? '').replace(/\*\*/g, ''), want = { ...NONE };
      const m = (r: RegExp): number => Number(r.exec(text)?.[1] ?? 0);
      want.hp = m(/\+(\d+) Max HP/); want.luck = m(/[Ii]ncrease (?:your )?maximum Luck by (\d+)/); want.spd = m(/^Increase your Speed by (\d+)"/); want.STR = m(/^\+(\d+) STR;/); want.SPI = m(/you suffer (-\d+) SPI/);
      const h = dress(db, bareHero({ items: [{ e: x.id, q: 1 }] }));
      expect([x.id, h.items.some((i) => i.slot)]).toEqual([x.id, true]);
      if (Object.values(want).some((n) => n)) seen.push(x.id);
      // Max NRG follows the Primary Casting Score of the Wizard, INT, which none of them changes.
      expect([x.id, less(nums(h), base)]).toEqual([x.id, want]);
    }
    expect(seen.length).toBe(7);
  });
  it('rule.6-2 (2041): a Hero who begins with an item that raises Luck begins with full Luck in battle too', () => {
    // Gnome 9, then 8 on Tier 1 (4839). Gnome Luck 1, and 1 more.
    const h = finish(db, fill(roll(db, draft('h', 'Quillon'), 'anc', dice([10, 9], [10, 8], [10, 8])), { bg: 'bg.scholar', cls: 'cls.wizard' })).hero, s = sheet(db, h);
    expect([s.luck, h.luckMax, codes(h, { fresh: true })]).toEqual([2, 1, []]);
    // In Storage or in the pack it does nothing.
    expect(sheet(db, { ...h, items: h.items.map(({ slot: _, ...x }) => x) }).luck).toBe(1);
  });
  it('rule.6-3.equipment-eligibility (2061): the +1 of a Hybrid comes at Level 7, to the casting score only, and in battle as on the sheet', () => {
    // 4937: STR 3 and SPI 3. 5003: INT 8, both hands.
    const held = (cls: string, lvl: number, ab: [number, number, number, number], e: string): boolean[] => {
      const rec = bareHero({ cls: `cls.${cls}`, lvl, ab, items: [{ e, q: 1 }] }), u = table({ rows: ['A'], who: { A: { rec } } });
      return [equipNo(db, rec, rec.items[0]) === null, [{ main: 0 }, { both: 0 }].some((x) => holdNo(u.s, u.u('A'), x) === null)];
    };
    const V = 'itm.caels-vigil-blade';
    expect([held('paladin', 6, [3, 0, 0, 2], V), held('paladin', 7, [3, 0, 0, 2], V), held('ranger', 7, [3, 0, 0, 2], V), held('trickster', 7, [3, 0, 0, 2], V), held('cleric', 7, [3, 0, 0, 2], V), held('paladin', 7, [2, 0, 0, 2], V)])
      .toEqual([[false, false], [true, true], [true, true], [false, false], [false, false], [false, false]]);
    expect([held('trickster', 7, [0, 0, 7, 0], 'itm.vanes-iron-cage'), held('trickster', 6, [0, 0, 7, 0], 'itm.vanes-iron-cage')]).toEqual([[true, true], [false, false]]);
  });
  it('rule.6-3.equipment-eligibility (2061): in battle, held things that are no weapon and worn things that are no armour ask for their scores as well (3386)', () => {
    let seen = 0;
    for (const x of db.specialItems.all.filter((y) => !y.consumable)) for (const [i, a] of AB.entries()) {
      // 3622: an Elven weapon asks for 1 DEX less, so the Elven Bow (a Longbow, DEX 3) asks for 2.
      const n = (x.req as Partial<Record<string, number>>)[a]! - (a === 'DEX' && /\*\*Elven\*\*/.test(BOOK[x.lines[0] - 1]) ? 1 : 0);
      if (!(n > -9)) continue;
      const fits = (v: number): boolean[] => {
        const ab: [number, number, number, number] = [9, 9, 9, 9]; ab[i] = v;
        const rec = bareHero({ cls: 'cls.fighter', ab, items: [{ e: x.id, q: 1 }] }), t = table({ rows: ['A'], who: { A: { rec } } }), u = t.u('A');
        return [equipNo(db, rec, rec.items[0]) === null, x.slot === 'hands' ? [{ main: 0 }, { both: 0 }].some((h) => holdNo(t.s, u, h) === null) : !!u.items[0].slot];
      };
      seen++;
      expect([x.id, a, fits(n), fits(n - 1)]).toEqual([x.id, a, [true, true], [false, false]]);
    }
    expect(seen).toBeGreaterThan(100);
  });
  it('rule.6-3.equipment-eligibility (2061): what fills both hands (5005) is never held in one, and leaves none for a shield', () => {
    const t = table({ rows: ['A'], who: { A: { rec: bareHero({ items: [{ e: 'itm.vanes-iron-cage', q: 1 }, { e: 'shd.buckler', q: 1 }] }) } } }), u = t.u('A');
    expect([holdNo(t.s, u, { both: 0 }), holdNo(t.s, u, { main: 0 }) !== null, holdNo(t.s, u, { main: 0, off: 1 }) !== null]).toEqual([null, true, true]);
    // A Chime (3396) uses one hand.
    const c = table({ rows: ['A'], who: { A: { rec: bareHero({ items: [{ e: 'itm.chime-of-the-quiet-hour', q: 1 }, { e: 'shd.buckler', q: 1 }] }) } } });
    expect([holdNo(c.s, c.u('A'), { main: 0, off: 1 }), holdNo(c.s, c.u('A'), { both: 0 }) !== null]).toEqual([null, true]);
  });
  it('rule.6-4 (2091): each lingering injury changes the sheet as its row says (1827 to 1843), with the printed minimums, and none gives a Martial Hero NRG', () => {
    const b = bareHero(), base = nums(b), want: Record<number, Record<string, number>> = { 3: { hp: -4 }, 6: { spd: -2 }, 13: { nrg: -3 }, 14: { spd: 4 - base.spd }, 15: { hp: -2 }, 19: { spd: -1 } };
    expect(base.spd).toBe(5);
    for (let n = 3; n <= 19; n++) expect([n, less(nums({ ...b, injuries: [n] }), base)]).toEqual([n, { ...NONE, ...want[n] }]);
    // "minimum 0", "minimum 1"", and a Max HP that "cannot fall below 1" (2096).
    const low = bareHero({ lvl: 1, ab: [0, 0, 0, 0], hpMax: 5, injuries: [3, 6, 13, 15, 19], fixed: { spd: 3 } } as Partial<HeroRecord>);
    expect([nums(low).hp, nums(low).nrg, nums(low).spd]).toEqual([1, 0, 1]);
    // 2092: a Martial class always has Max NRG 0, whatever its scores are.
    expect(nums(bareHero({ cls: 'cls.fighter', bg: 'bg.apprentice' })).nrg).toBe(0);
  });
  it('rule.6-4 (2092): a permanent item and an injury work on the sheet together, and Max Speed is the last word', () => {
    const boots = dress(db, bareHero({ items: [{ e: 'itm.boots-of-the-infinite-gale', q: 1 }] })), s0 = nums(bareHero()).spd;
    expect([nums(boots).spd, nums({ ...boots, injuries: [6] }).spd, nums({ ...boots, injuries: [14] }).spd]).toEqual([s0 + 4, s0 + 2, 4]);
    // 7.4: Cloak +4 and Amulet +5 modify the same statistic, so only the 5 counts, and the 4 lost with a bowel come off.
    const two = dress(db, bareHero({ items: [{ e: 'itm.cloak-of-eternity', q: 1 }, { e: 'itm.amulet-of-immortality', q: 1 }] })), hp = nums(bareHero()).hp;
    expect([nums(two).hp, nums({ ...two, injuries: [3] }).hp]).toEqual([hp + 5, hp + 1]);
  });
  it('rule.6-6.rare-ancestry-table (2165): only an enemy, only Teeth, only damage, and once per round for each Ratkin', () => {
    const rat = { anc: 'anc.ratkin', marks: [RATKIN_MARK] }, sick = (t: Table, x: string): boolean => t.u(x).cond.some((c) => c.c === 'poisoned');
    const until = (t: Table, id: string, x: string): Table => { const n = t.u(x).hp; for (let i = 0; i < 8 && t.u(x).hp === n; i++) t.act(id, x); expect(t.u(x).hp).toBeLessThan(n); return t; };
    // A weapon in the same hands poisons nobody, and leaves the bite of the round to come.
    const t = table({ rows: ['ABD'], who: { A: { plain: [0, 3, 0, 0], ap: 20, rec: { ...rat, items: [{ e: 'wpn.dagger', q: 1 }] } }, B: rival({ hp: 200 }), D: { plain: [0, 3, 0, 0], ap: 20, rec: rat } } }).say('yes', 'yes').start('A'); // RC532 2228: "you may make that enemy Poisoned [d4]".
    until(t, 'attack:0', 'B');
    expect(sick(t, 'B')).toBe(false);
    until(t, 'nat:anc.ratkin.teeth', 'B');
    expect(sick(t, 'B')).toBe(true);
    // The other Ratkin has a bite of their own in the same round.
    t.end(); t.set((s) => { s.units[t.id('B')].cond = []; }).start('D'); until(t, 'nat:anc.ratkin.teeth', 'B');
    expect(sick(t, 'B')).toBe(true);
    // 7731: a Construct is Immune to Poisoned [dX], and takes the bite without it. Another Monster is not.
    for (const [tag, hurt] of [['construct', false], ['beast', true]] as const) {
      const m = db.monsters.all.find((x) => x.sz <= 1 && Number(x.av) < 3 && JSON.stringify(x.tags).toLowerCase().includes(tag))!;
      const u = table({ rows: ['AW'], who: { A: { plain: [0, 9, 0, 0], ap: 20, rec: rat }, W: { m: m.id, hp: 90 } } }).say('yes').start('A');
      until(u, 'nat:anc.ratkin.teeth', 'W');
      expect([m.id, sick(u, 'W')]).toEqual([m.id, hurt]);
    }
  });
  it('rule.6-17 (3336): whatever twelve named items a Hero of Level 10 owns, they are dressed legally, with 5 Permanent Special Items at most (3389)', () => {
    const l = db.specialItems.all.filter((x) => !x.consumable).map((x) => x.id), r = seeded(41);
    let five = 0;
    for (let i = 0; i < 150; i++) {
      const items = Array.from({ length: 12 }, () => ({ e: l[r(l.length)], q: 1 + r(2) })), cls = db.classes.all[i % 12].id;
      const h = { ...quickHero(db, seeded(i), { lvl: 10, cls, anc: i % 2 ? 'anc.human' : 'anc.goblin' }).hero, ab: [4 + r(6), 4 + r(6), 4 + r(6), 4 + r(6)] as [number, number, number, number], items }, d = dress(db, h, { fights: i % 3 > 0 });
      const n = d.items.filter((x) => x.slot && x.e.startsWith('itm.')).length;
      if (n === 5) five++;
      expect([i, n <= 5, codes(d).filter((c) => ['equip', 'hands', 'place', 'special'].includes(c))]).toEqual([i, true, []]);
      expect(d.items.reduce((s, x) => s + x.q, 0)).toBe(items.reduce((s, x) => s + x.q, 0));
    }
    expect(five).toBeGreaterThan(10);
  });
});

describe('the sweep: rows that were corrected, audited by somebody else', () => {
  it('rule.6-3.equipment-eligibility (2061, 3386): what another item gives counts for a requirement, and what the item itself gives never does', () => {
    // The Belt of the Titans (4850) asks for STR 8 and gives +1 STR.
    const belt = 'itm.belt-of-the-titans', h = (str: number, worn: boolean) => ({ ...quickHero(db, seeded(11), { lvl: 7, cls: 'cls.wizard', anc: 'anc.human' }).hero, bg: 'bg.scholar', talents: [], items: worn ? [{ e: belt, q: 1, slot: 'waist' }] : [], ab: [str, 5, 5, 5] }) as unknown as HeroRecord;
    const nine = [...db.weapons.all, ...db.armours.all, ...db.shields.all].filter((x) => ((x.req as Record<string, number>).STR ?? 0) > 1);
    expect([equipNo(db, h(7, false), { e: belt, q: 1 }) !== null, equipNo(db, h(7, true), { e: belt, q: 1 }) !== null, equipNo(db, h(8, false), { e: belt, q: 1 })]).toEqual([true, true, null]);
    expect(scoresNow(db, h(8, true))[0]).toBe(9);
    // A belt that is worn without its scores gives nothing.
    for (const x of nine) { const need = (x.req as Record<string, number>).STR; if (need < 9) expect([x.id, equipNo(db, h(need - 1, true), { e: x.id, q: 1 }) !== null]).toEqual([x.id, true]); }
  });
});
