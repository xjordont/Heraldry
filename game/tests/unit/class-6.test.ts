// Sorcerer and Druid (3123 to 3236). Expected values were worked out by hand from the manuscript; numbers in comments are its lines.
import { beforeAll, describe, expect, it } from 'vitest';
import { C, legal, ready, table, type Table, type Who } from '../kit.ts';
import { maxHp, maxNrg, ability, flag, sum } from '../../src/engine/query.ts';
import { abilityMod, hideDistance, speed } from '../../src/engine/unit.ts';
import type { Op, PowerSpec, RuleSpec, TargetSpec } from '../../src/engine/types.ts';
import type { HeroRecord } from '../../src/engine/api.ts';
import { answered, asks, choose, draft, dueRolls, finish, roll, type Draft } from '../../src/setup/create.ts';
import { gainAsks, gainLevel, type Answers } from '../../src/setup/advance.ts';

const ID = 'fx.class-6-test.';
const rule = (name: string, spec: RuleSpec): string => { if (!C.rules.has(ID + name)) C.addRule(ID + name, ID + name, { name, ...spec }); return ID + name; };
const power = (id: string, spec: Omit<PowerSpec, 'id'>): void => { C.powers.delete(id); C.addPower(id, { id, ...spec }); };
const kit = (name: string, target: TargetSpec[] | undefined, ...ops: unknown[]): string => rule(name, { acts: [{ id: 'go', name, cost: {}, ...(target ? { target } : {}), do: ops as Op[] }] });
const go = (name: string): string => `ability:${ID}${name}#act.go`;
const act = (ent: string, a: string): string => `ability:${ent}#act.${a}`;
const FOE: TargetSpec[] = [{ t: 'unit', who: 'enemy', range: 24 }];
const AREA: TargetSpec[] = [{ t: 'area', shape: { rect: [3, 1] }, range: 24 }];
const dmg = (type: string, die = '1d6', to = 'tgt'): Op => ({ op: 'damage', to, roll: die, type } as Op);

/** Sorcery of Tier 1 (Blood Price 1), Tier 2 (Blood Price 2), Tier 0, one with two rolls, and one with an area. */
const BOLT = 'pow.sorcery.chaos-bolt', BIG = 'pow.sorcery.volatile-fireball', TIER0 = 'pow.sorcery.ember-pulse', TWICE = 'pow.sorcery.crackling-jolt', BURST = 'pow.sorcery.shardburst';
const ARCANE = 'pow.arcane.arcane-bolt';
/** Rituals: Tier 1, Tier 0, area, heal, heal of two, heal twice, no damage, 1 NRG, and a zone that hurts. */
const LASH = 'pow.druidic.thorn-lash', SHOT = 'pow.druidic.thorn-shot', VOLLEY = 'pow.druidic.thorn-burst', HEAL = 'pow.druidic.regrowth', HEAL2 = 'pow.druidic.renewal', HEALS = 'pow.druidic.greater-renewal', HUSH = 'pow.druidic.ironbark', RIVER = 'pow.druidic.river-surge', SPIKES = 'pow.druidic.spike-growth';

beforeAll(async () => {
  await ready('class-6');
  power(BOLT, { target: FOE, do: [dmg('fire')] });
  power(BIG, { target: FOE, do: [dmg('fire', '2d6')] });
  power(TIER0, { target: FOE, do: [dmg('fire')] });
  power(TWICE, { target: FOE, do: [dmg('lightning'), dmg('lightning')] });
  power(BURST, { target: AREA, do: [dmg('slashing', '1d6', 'area')] });
  power(ARCANE, { target: FOE, do: [dmg('arcane')] });
  power(LASH, { target: FOE, do: [dmg('piercing')] });
  power(SHOT, { target: FOE, do: [dmg('piercing')] });
  power(VOLLEY, { target: AREA, do: [dmg('piercing', '1d6', 'area')] });
  power(HEAL, { target: [{ t: 'unit', who: 'allyOrSelf', range: 12 }], do: [{ op: 'heal', to: 'tgt', roll: '1d4' }] });
  power(HEAL2, { target: [{ t: 'unit', who: 'allyOrSelf', range: 12, n: 2, upTo: true }], do: [{ op: 'heal', to: 't0', roll: '1d4' }] });
  power(HEALS, { target: [{ t: 'unit', who: 'allyOrSelf', range: 12 }], do: [{ op: 'heal', to: 'tgt', roll: '1d4' }, { op: 'heal', to: 'tgt', roll: '1d4' }] });
  power(HUSH, { target: [{ t: 'self' }], do: [{ op: 'thp', to: 'self', n: 1 }] });
  power(RIVER, { target: FOE, do: [dmg('blunt')] });
  power(SPIKES, { target: [{ t: 'area', shape: { rect: [3, 3] }, range: 12 }], do: [{ op: 'zone', at: 'area', until: 'adventure', name: 'Spikes', rule: { name: 'Spikes', on: [{ at: 'actStart', who: 'enemy', do: [dmg('piercing', '1d4')] }] } }] });
  rule('full', { mods: [{ q: 'nrgMax', v: 9 }] });
});

/** 9 AP, 9 NRG, no ability scores, and the Talents. */
const mage = (talents: string[], powers: string[], x: Partial<Who> = {}, lvl = 9): Who => ({ plain: [0, 0, 0, 0], ap: 9, nrg: 9, lvl, ...x, rules: [rule('full', {}), ...(x.rules ?? [])], rec: { talents, powers, ...x.rec } });
const foe = (x: Partial<Who> = {}): Who => ({ plain: [0, 0, 0, 0], side: 1, hp: 60, ...x });
const pal = (x: Partial<Who> = {}): Who => ({ plain: [0, 0, 0, 0], ...x });
const put = (rows: string[], who: Record<string, Who>): Table => table({ rows, who }).set((s) => { for (const u of s.units) delete u.x?.martial; });
const avOf = (t: Table, who: string): number => t.u(who).av + sum(t.s, 'av', t.id(who));
const has = (t: Table, who: string, c: string): boolean => t.u(who).cond.some((x) => x.c === c);
const lost = (t: Table, who: string): number => t.u(who).hpMax - t.u(who).hp;
/** A Casting Check that passes, and one that fails without a natural 1. */
const OK: [number, number] = [20, 15], FAIL: [number, number] = [20, 5];
const cast = (t: Table, p: string, ...on: string[]): Table => t.act(`power:${p}`, ...on);
const asked = (t: Table, title: string): number => t.asked.filter((q) => q.title.includes(title) || q.options.some((o) => o.label.includes(title))).length;
const reacted = (t: Table, name: string): number => t.asked.filter((q) => q.point === 'react' && q.options.some((o) => o.label === name)).length;

/* ======================================================= the classes and their packages */

const seeded = (seed: number) => { let s = (seed * 2654435761 + 1) >>> 0; return (n: number): number => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return Math.floor((s / 4294967296) * n); }; };
type Picks = Record<string, string | string[]>;
async function made(set: Picks) {
  const db = await ready('class-6');
  let d: Draft = draft('h1', 'Testwick');
  for (let n = 0; n < 40; n++) {
    for (const x of dueRolls(d, {})) d = roll(db, d, x, seeded(1), {});
    const q = asks(db, d, {}).find((x) => !answered(x) && !x.wait);
    if (!q) break;
    d = choose(db, d, q.id, set[q.id] ?? q.options.filter((o) => !o.no).slice(0, q.need).map((o) => o.id), {});
  }
  const up = (h: HeroRecord): HeroRecord => { const a: Answers = {}; for (let n = 0; n < 20; n++) { const q = gainAsks(db, h, a).find((x) => !answered(x)); if (!q) break; a[q.id] = q.options.filter((o) => !o.no).slice(0, q.need).map((o) => o.id); } return gainLevel(db, h, a); };
  return { db, hero: finish(db, d, {}).hero, up };
}
const HUMAN: Picks = { anc: 'anc.human', bg: 'bg.farmer', 'anc.human.versatile': 'STR' };

describe('the Sorcerer and the Druid as the book makes them (3123, 3178)', () => {
  it.each([
    // 3126 to 3129 and 3181 to 3184: modifiers, Starting HP Bonus, HP per Level, casting score.
    ['cls.sorcerer (3123): modifiers, HP, and SPI', 'cls.sorcerer', [-1, 0, 0, 2], 3],
    ['cls.druid (3178): modifiers, HP, and SPI', 'cls.druid', [-1, 0, -1, 3], 5],
  ])('%s', async (_n, cls, mods, hp) => {
    const { db, hero, up } = await made({ ...HUMAN, cls });
    // Human gives +1 STR here, and Farmer +1 STR (6.10).
    expect(hero.ab).toEqual([mods[0] + 2, mods[1], mods[2], mods[3]]);
    expect(hero.hpMax).toBe(8 + hp);
    expect(up(hero).hpMax).toBe(8 + hp + 2);
    expect(db.classes.get(cls)).toMatchObject({ archetype: 'Caster', cast: 'SPI', nrg: true });
  });
  it.each([
    ['cls.sorcerer.tier-0-sorceries (3130): three Tier 0 Sorceries, over and above', 'cls.sorcerer', 'sorcery'],
    ['cls.druid.tier-0-druidic-minor-rituals (3185): three Tier 0 Minor Rituals, over and above', 'cls.druid', 'druidic'],
  ])('%s', async (_n, cls, trad) => {
    const { db, hero } = await made({ ...HUMAN, cls });
    const tiers = hero.powers.map((p) => db.powers.get(p)).filter((p) => p.trad === trad).map((p) => p.tier);
    expect([tiers.filter((t) => t === 0).length, tiers.filter((t) => t === 1).length, hero.powers.length]).toEqual([3, 3, 6]);
  });
  it.each([
    ['cls.sorcerer.starting-sorceries (3131): Tier 2 at 5, Tier 3 at 9, and one more at 3, 5, 7, and 9', 'cls.sorcerer'],
    ['cls.druid.starting-druidic-rituals (3186): Tier 2 at 5, Tier 3 at 9, and one more at 3, 5, 7, and 9', 'cls.druid'],
  ])('%s', async (_n, cls) => {
    const x = await made({ ...HUMAN, cls });
    let h = x.hero;
    const known: number[] = [], top: number[] = [];
    for (let lvl = 1; lvl <= 9; lvl++) {
      if (lvl > 1) h = x.up(h);
      known.push(h.powers.length);
      const open = gainAsks(x.db, h).find((q) => q.id === 'learn')?.options.filter((o) => !o.no).map((o) => x.db.powers.get(o.id).tier) ?? [];
      if (open.length) top.push(Math.max(...open));
    }
    expect(known).toEqual([6, 6, 7, 7, 8, 8, 9, 9, 10]);
    // What may be learned at Levels 3, 5, 7, and 9 (asked when the Hero is one Level short).
    expect(top).toEqual([1, 2, 2, 3]);
  });
  it.each([
    ['pkg.sorcerer.a (3135): Quarterstaff and Bandages', 'cls.sorcerer', 'pkg.sorcerer.a', ['wpn.quarterstaff', 'gear.bandages']],
    ['pkg.sorcerer.b (3136): Dagger, Gambeson, and Bandages', 'cls.sorcerer', 'pkg.sorcerer.b', ['wpn.dagger', 'arm.gambeson', 'gear.bandages']],
    ['pkg.sorcerer.c (3137): Sling and Bandages', 'cls.sorcerer', 'pkg.sorcerer.c', ['wpn.sling', 'gear.bandages']],
    ['pkg.druid.a (3190): Quarterstaff and Leather Coat', 'cls.druid', 'pkg.druid.a', ['wpn.quarterstaff', 'arm.leather-coat']],
    ['pkg.druid.b (3191): Club, Wooden Shield, Leather Coat, and 2 Bandages', 'cls.druid', 'pkg.druid.b', ['wpn.club', 'shd.wooden-shield', 'arm.leather-coat', 'gear.bandages', 'gear.bandages']],
    ['pkg.druid.c (3192): Sling, Elven Sickle, and Leather Coat', 'cls.druid', 'pkg.druid.c', ['wpn.sling', 'wpn.sickle', 'arm.leather-coat']],
  ])('%s', async (_n, cls, pkg, want) => {
    // An Elf has the DEX 1 that an Elven Sickle asks for.
    const set = { ...(pkg === 'pkg.druid.c' ? { anc: 'anc.elf', bg: 'bg.farmer' } : HUMAN), cls, pkg };
    const { db, hero } = await made(set), bare = (i: HeroRecord['items']): string[] => i.flatMap((x) => Array<string>(x.q).fill(x.e));
    expect(db.packages.get(pkg).items.flatMap((x) => Array<string>(x.q).fill(x.e))).toEqual(want);
    // The Farmer brings goods of their own.
    for (const e of new Set(want)) expect(bare(hero.items).filter((x) => x === e).length).toBeGreaterThanOrEqual(want.filter((x) => x === e).length);
    if (pkg === 'pkg.druid.c') expect(hero.items[1].qual).toEqual(['qual.w.elven']);
  });
});

/* ======================================================= Sorcerer Talents */

describe('Blood Surge (3141)', () => {
  const T = 'tal.sorcerer.blood-surge';
  it('tal.sorcerer.blood-surge (3141): lose up to 5 HP and add as much to one enemy, once per round', () => {
    const t = put(['A...B...'], { A: mage([T], [BOLT], { av: 9 }), B: foe() }).start('A').say('yes', '5 HP').dice(OK, [6, 3]);
    cast(t, BOLT, 'B');
    expect([lost(t, 'A'), 60 - t.u('B').hp]).toEqual([5, 3 + 5]);
    // Once per round: nobody asks again.
    t.dice(OK, [6, 3]);
    cast(t, BOLT, 'B');
    expect([lost(t, 'A'), 60 - t.u('B').hp, asked(t, 'how much HP')]).toEqual([5, 11, 1]);
  });
  it('3141: no more than the current Level, and declining keeps it for later', () => {
    const t = put(['A...B...'], { A: mage([T], [BOLT], {}, 3), B: foe() }).start('A').dice(OK, [6, 3]);
    cast(t, BOLT, 'B');
    expect([lost(t, 'A'), 60 - t.u('B').hp]).toEqual([0, 3]);
    t.say('yes', '3 HP').dice(OK, [6, 3]);
    cast(t, BOLT, 'B');
    expect([lost(t, 'A'), 60 - t.u('B').hp]).toEqual([3, 9]);
    expect(t.asked.filter((q) => q.title.includes('how much HP')).at(-1)!.options.map((o) => o.label)).toEqual(['1 HP', '2 HP', '3 HP']);
  });
  it('3141: only the chosen enemy gets it', () => {
    const t = put(['A...BC..'], { A: mage([T], [BURST]), B: foe({ ap: 0 }), C: foe({ ap: 0 }) }).start('A').say('yes', 'C', '2 HP').dice(OK, [6, 3]);
    t.act(`power:${BURST}`, { at: [5, 0] });
    expect([60 - t.u('B').hp, 60 - t.u('C').hp, lost(t, 'A')]).toEqual([3, 5, 2]);
  });
  it('3141: one whose Dodge has succeeded cannot be chosen, and one whose Dodge is not rolled yet can (R-84)', () => {
    // The second damage roll of this Power comes after B has dodged the first.
    power(BURST, { target: AREA, do: [dmg('slashing', '1d6', 'area'), dmg('slashing', '1d6', 'area')] });
    const d = put(['A...BC..'], { A: mage([T, 'tal.sorcerer.volatile-gift'], [BURST]), B: foe({ ap: 3 }), C: foe({ ap: 0 }) }).start('A').say('react.dodge').dice(OK, [6, 3], [20, 20], [6, 6], [6, 1], [6, 4]);
    d.act(`power:${BURST}`, { at: [5, 0] });
    expect([60 - d.u('B').hp, 60 - d.u('C').hp, d.left]).toEqual([0, 3 + 7 + 4, 0]);
    expect(d.asked.filter((q) => q.title.includes('which enemy'))).toEqual([]);
    power(BURST, { target: AREA, do: [dmg('slashing', '1d6', 'area')] });
    const e = put(['A...BC..'], { A: mage([T], [BURST]), B: foe({ ap: 3 }), C: foe({ ap: 0 }) }).start('A').say('react.dodge', 'yes', 'C', '2 HP').dice(OK, [6, 3], [20, 20]);
    e.act(`power:${BURST}`, { at: [5, 0] });
    expect(e.asked.find((q) => q.title.includes('which enemy'))!.options.map((o) => o.label)).toEqual(['B', 'C']);
    expect([60 - e.u('B').hp, 60 - e.u('C').hp]).toEqual([0, 5]);
  });
  it('3141: not for an Arcane Spell, and with Burning Soul the added damage may be fire', () => {
    const t = put(['A...B...'], { A: mage([T], [ARCANE]), B: foe() }).start('A').say('yes', '5 HP').dice(OK, [6, 3]);
    cast(t, ARCANE, 'B');
    expect([lost(t, 'A'), asked(t, 'Blood Surge')]).toEqual([0, 0]);
    const f = put(['A...W...'], { A: mage([T, 'tal.sorcerer.burning-soul'], [BURST]), W: { m: 'mon.dire-wolf', hp: 30, av: 0 } }).start('A').say('yes', '5 HP', 'Fire').dice(OK, [6, 3]);
    f.act(`power:${BURST}`, { at: [4, 0] });
    // 3 slashing, 1 fire of Burning Soul, and 5 more as fire.
    expect(30 - f.u('W').hp).toBe(9);
    expect(f.asked.some((q) => q.title.includes('which damage type'))).toBe(true);
  });
});

/** The same board, with a "yes" ready for every question that says "may". */
const glad: typeof put = (...x) => put(...x).say(...Array<string>(9).fill('yes'));
describe('Blood Price Talents (3142, 3143, 3150, 3151, 3156)', () => {
  it('tal.sorcerer.channel-vitality (3142): 1 NRG back when Blood Price takes 2 or more HP', () => {
    const t = put(['A...B...'], { A: mage(['tal.sorcerer.channel-vitality'], [BIG, BOLT]), B: foe() }).start('A').dice(FAIL, [6, 2], [6, 2]);
    cast(t, BIG, 'B');
    expect([lost(t, 'A'), t.u('A').nrg]).toEqual([2, 9 - 3 + 1]);
    t.dice(FAIL, [6, 2]);
    cast(t, BOLT, 'B');
    expect([lost(t, 'A'), t.u('A').nrg]).toEqual([3, 7 - 1]);
    t.dice(OK, [6, 2], [6, 2]);
    cast(t, BIG, 'B');
    expect(t.u('A').nrg).toBe(6 - 3);
  });
  // RC532 3206: "you may reduce that HP loss by 2, minimum 0".
  it('tal.sorcerer.infernal-grace (3143): 2 less Blood Price, never below 0, once per round, and only when the Check fails', () => {
    const t = glad(['A...B...'], { A: mage(['tal.sorcerer.infernal-grace'], [BIG, BOLT]), B: foe() }).set((x) => { x.units[0].nrg = 18; }).start('A').dice(FAIL, [6, 2]);
    cast(t, BOLT, 'B');
    expect(lost(t, 'A')).toBe(0);
    t.dice(FAIL, [6, 2], [6, 2]);
    cast(t, BIG, 'B');
    expect(lost(t, 'A')).toBe(2);
    t.end().round().set((x) => { x.units[0].ap = 9; }).start('A').dice(OK, [6, 2], [6, 2], FAIL, [6, 2], [6, 2]);
    cast(t, BIG, 'B');
    cast(t, BIG, 'B');
    expect(lost(t, 'A')).toBe(2);
  });
  it('tal.sorcerer.blood-vortex (3150): each enemy within 3" loses 1 HP, past any AV', () => {
    const t = put(['.....', 'DA..B', '....C'], { A: mage(['tal.sorcerer.blood-vortex'], [BOLT]), B: foe({ av: 5 }), C: foe(), D: pal() }).start('A').dice(FAIL, [6, 2]);
    // B is 3" away, C more, and D is an ally.
    cast(t, BOLT, 'C');
    expect([60 - t.u('B').hp, 60 - t.u('C').hp, lost(t, 'D'), lost(t, 'A')]).toEqual([1, 2, 0, 1]);
    t.dice(OK, [6, 2]);
    cast(t, BOLT, 'C');
    expect(60 - t.u('B').hp).toBe(1);
  });
  it('tal.sorcerer.warp-step (3151): after Blood Price, teleport up to 2", once per round, and only if wanted', () => {
    const rows = ['.....B', '......', '......', 'A.....'];
    const t = put(rows, { A: mage(['tal.sorcerer.warp-step'], [BOLT]), B: foe() }).start('A').dice(FAIL, [6, 2]);
    cast(t, BOLT, 'B');
    expect(t.u('A').sq).toBe(t.sq(0, 3));
    t.say('yes', String(t.sq(2, 3))).dice(FAIL, [6, 2]);
    cast(t, BOLT, 'B');
    expect(t.u('A').sq).toBe(t.sq(2, 3));
    const q = t.asked.filter((x) => x.point === 'square').at(-1)!;
    const w = t.s.map.w, far = q.options.filter((o) => o.id !== 'no').map((o) => { const dx = Math.abs(Number(o.id) % w), dy = Math.abs(Math.floor(Number(o.id) / w) - 3); return Math.max(dx, dy) + Math.min(dx, dy) / 2; });
    expect(far.length).toBeGreaterThan(3);
    expect(Math.max(...far)).toBe(2);
    t.say('yes', String(t.sq(0, 3))).dice(FAIL, [6, 2]);
    cast(t, BOLT, 'B');
    expect(t.u('A').sq).toBe(t.sq(2, 3));
  });
  it('tal.sorcerer.living-conduit (3156): 4 more Max HP and Max NRG, and 1 NRG once per round from Blood Price or Blood Surge', () => {
    const t = put(['A...B...'], { A: mage(['tal.sorcerer.living-conduit', 'tal.sorcerer.blood-surge'], [BOLT]), B: foe() });
    const u = t.u('A'), plain = put(['A'], { A: mage([], []) });
    expect([maxHp(t.s, u) - maxHp(plain.s, plain.u('A')), maxNrg(t.s, u) - maxNrg(plain.s, plain.u('A'))]).toEqual([4, 4]);
    t.start('A').dice(FAIL, [6, 2], FAIL, [6, 2]);
    cast(t, BOLT, 'B');
    cast(t, BOLT, 'B');
    expect(t.u('A').nrg).toBe(9 - 1 - 1 + 1);
    t.end().round().start('A').say('yes', '1 HP').dice(OK, [6, 2]);
    cast(t, BOLT, 'B');
    expect(t.u('A').nrg).toBe(8 - 1 + 1);
  });
  it('3156: other loss of HP gives no NRG', () => {
    const drain = kit('drain', undefined, { op: 'lose', to: 'self', roll: '2' });
    const t = put(['A...B...'], { A: mage(['tal.sorcerer.living-conduit', 'tal.sorcerer.channel-vitality'], [], { rules: [drain] }), B: foe() }).start('A').act(go('drain'));
    expect(t.u('A').nrg).toBe(9);
  });
});

describe('Burning Soul (3144)', () => {
  const T = 'tal.sorcerer.burning-soul';
  const armed = (x: Partial<Who> = {}): Who => mage([T], [BOLT, TWICE, BURST, ARCANE], { rec: { items: [{ e: 'wpn.quarterstaff', q: 1, slot: 'both' }] }, ...x });
  it('tal.sorcerer.burning-soul (3144): 1 more fire damage on weapon attacks and damaging Sorceries', () => {
    const t = put(['AB......'], { A: armed(), B: foe() }).start('A').dice([6, 5]);
    t.act('attack:0', 'B');
    expect(60 - t.u('B').hp).toBe(5 + 1);
    t.dice(OK, [6, 3]);
    cast(t, BOLT, 'B');
    expect(60 - t.u('B').hp).toBe(6 + 3 + 1);
    t.dice(OK, [6, 3]);
    cast(t, ARCANE, 'B');
    expect(60 - t.u('B').hp).toBe(10 + 3);
  });
  it('3144: once for a Sorcery and each combatant, not once for each roll (R-77)', () => {
    const t = put(['A...B...'], { A: armed(), B: foe() }).start('A').dice(OK, [6, 3], [6, 3]);
    cast(t, TWICE, 'B');
    expect(60 - t.u('B').hp).toBe(3 + 3 + 1);
    const a = put(['A...BC..'], { A: armed(), B: foe(), C: foe() }).start('A').dice(OK, [6, 3]);
    a.act(`power:${BURST}`, { at: [5, 0] });
    expect([60 - a.u('B').hp, 60 - a.u('C').hp]).toEqual([4, 4]);
  });
  it('3144: the added damage is fire', () => {
    const t = put(['AW......'], { A: armed(), W: { m: 'mon.dire-wolf', hp: 30, av: 0, rules: [rule('cool', { mods: [{ q: 'immune', v: 'fire' }] })] } }).start('A').dice([6, 5]);
    t.act('attack:0', 'W');
    expect(30 - t.u('W').hp).toBe(5);
  });
});

describe('Infernal Familiar (3148)', () => {
  const T = 'tal.sorcerer.infernal-familiar', CALL = act(T, 'call');
  const imps = (t: Table) => t.s.units.filter((u) => u.key === 'mon.summon.infernal-imp' && u.at === 'in');
  it('tal.sorcerer.infernal-familiar (3148): 2 AP and 2 NRG, within 6", and it does not act this round', () => {
    const t = put(['A.......', '.......B'], { A: mage([T], []), B: foe() }).start('A');
    expect(t.no(CALL, [7, 0])).toBeTruthy();
    expect(t.no(CALL, [0, 0])).toBeTruthy();
    t.act(CALL, [6, 0]);
    expect([t.u('A').ap, t.u('A').nrg]).toEqual([7, 7]);
    expect(imps(t)).toHaveLength(1);
    expect(imps(t)[0]).toMatchObject({ kind: 'summon', side: 0, hp: 10, av: 1, sz: 0, sq: t.sq(6, 0), acted: true });
    t.end();
    expect(t.s.active).not.toBe(imps(t)[0].id);
    t.round();
    expect(imps(t)[0].acted).toBe(false);
  });
  it('3148: only in LOS', () => {
    const t = put(['A.#.....', '###....B'], { A: mage([T], []), B: foe() }).start('A');
    expect(t.no(CALL, [3, 0])).toBeTruthy();
    expect(t.no(CALL, [1, 0])).toBeNull();
  });
  it('3148: only one of this Talent, another again when it is gone, and an Imp of another source does not count', () => {
    const horn = kit('horn', undefined, { op: 'summon', key: 'mon.summon.infernal-imp', at: 'near' });
    const t = put(['A.......', '.......B'], { A: mage([T], [], { rules: [horn] }), B: foe() }).start('A').act(go('horn'));
    expect(t.no(CALL, [3, 0])).toBeNull();
    t.act(CALL, [3, 0]);
    expect(imps(t)).toHaveLength(2);
    expect(t.no(CALL, [4, 0])).toBeTruthy();
    const mine = imps(t).find((u) => u.sq === t.sq(3, 0))!;
    t.run((g) => { g.push('lose', { u: mine.id, n: 10, by: -1, sid: -1, ent: 'rule.5' }); });
    expect(t.no(CALL, [4, 0])).toBeNull();
  });
});

describe('Volatile Gift (3149)', () => {
  const T = 'tal.sorcerer.volatile-gift';
  it('tal.sorcerer.volatile-gift (3149): on a Critical Hit, one die more like the first, and it cannot explode', () => {
    const t = put(['A...B...'], { A: mage([T], [BOLT, ARCANE]), B: foe() }).start('A').dice(OK, [6, 6], [6, 2], [6, 6]);
    cast(t, BOLT, 'B');
    expect([60 - t.u('B').hp, t.left]).toEqual([6 + 2 + 6, 0]);
    t.dice(OK, [6, 5]);
    cast(t, BOLT, 'B');
    expect([60 - t.u('B').hp, t.left]).toEqual([14 + 5, 0]);
    // Not a Sorcery.
    t.dice(OK, [6, 6], [6, 2]);
    cast(t, ARCANE, 'B');
    expect([60 - t.u('B').hp, t.left]).toEqual([19 + 8, 0]);
  });
  it('3149: once for each Sorcery cast, to the chosen enemy only', () => {
    const t = put(['A...B...'], { A: mage([T], [TWICE]), B: foe() }).start('A').dice(OK, [6, 6], [6, 1], [6, 2], [6, 6], [6, 1]);
    cast(t, TWICE, 'B');
    expect([60 - t.u('B').hp, t.left]).toEqual([(6 + 1 + 2) + (6 + 1), 0]);
    const a = put(['A...BC..'], { A: mage([T], [BURST]), B: foe({ ap: 0 }), C: foe({ ap: 0 }) }).start('A').say('C').dice(OK, [6, 6], [6, 2], [6, 4]);
    a.act(`power:${BURST}`, { at: [5, 0] });
    expect([60 - a.u('B').hp, 60 - a.u('C').hp, a.left]).toEqual([8, 12, 0]);
  });
});

describe('Cataclysmic Pulse (3155)', () => {
  const T = 'tal.sorcerer.cataclysmic-pulse';
  const who = (): Record<string, Who> => ({ A: mage([T], [BOLT, ARCANE]), B: foe(), C: foe(), D: foe(), E: pal() });
  const rows = ['A...BE......', '....C.......', '...........D'];
  it('tal.sorcerer.cataclysmic-pulse (3155): 1d6 fire to each other enemy within 3" of one damaged enemy, once in each activation', () => {
    const t = put(rows, who()).start('A').say('yes', 'yes', 'yes').dice(OK, [6, 3], [6, 4]);
    cast(t, BOLT, 'B');
    expect([60 - t.u('B').hp, 60 - t.u('C').hp, 60 - t.u('D').hp, lost(t, 'E'), t.left]).toEqual([3, 4, 0, 0, 0]);
    t.dice(OK, [6, 3]);
    cast(t, BOLT, 'B');
    expect([60 - t.u('C').hp, t.left]).toEqual([4, 0]);
    t.end().start('A').say('yes', 'yes', 'yes').dice(OK, [6, 3], [6, 2]);
    cast(t, BOLT, 'B');
    expect(60 - t.u('C').hp).toBe(6);
  });
  it('3155: not for an Arcane Spell, nor when nothing is damaged, and around a target that fell', () => {
    const t = put(rows, who()).start('A').say('yes', 'yes', 'yes').dice(OK, [6, 3]);
    cast(t, ARCANE, 'B');
    expect([60 - t.u('C').hp, t.left]).toEqual([0, 0]);
    const cool = rule('cool', { mods: [{ q: 'immune', v: 'fire' }] });
    const no = put(rows, { ...who(), B: foe({ rules: [cool] }) }).start('A').say('yes', 'yes', 'yes').dice(OK, [6, 3]);
    cast(no, BOLT, 'B');
    expect([60 - no.u('C').hp, no.left]).toEqual([0, 0]);
    const k = put(rows, { ...who(), B: { m: 'mon.goblin', hp: 2 } }).start('A').say('yes', 'yes', 'yes').dice(OK, [6, 3], [6, 4]);
    cast(k, BOLT, 'B');
    expect([k.u('B').at === 'in', 60 - k.u('C').hp, k.left]).toEqual([false, 4, 0]);
  });
});

describe('Searing Blood (3157)', () => {
  const T = 'tal.sorcerer.searing-blood';
  it('tal.sorcerer.searing-blood (3157): on Blood Price, a Tier 0 or 1 Sorcery for 0 AP and its NRG, with 3 more on each damage total, and never by itself', () => {
    const t = put(['A...B...'], { A: mage([T], [BOLT, BIG, TWICE]), B: foe() }).start('A').say('Searing Blood', 'Crackling Jolt');
    t.dice(FAIL, FAIL, [6, 2], [6, 4], [6, 1]);
    cast(t, BOLT, 'B');
    expect(t.evs('cast').map((e) => [e.ent, e.ap, e.nrg])).toEqual([[BOLT, 2, 1], [TWICE, 0, 2]]);
    // 1 AP for the Reaction. Blood Price for both.
    expect([t.u('A').ap, t.u('A').nrg, lost(t, 'A')]).toEqual([9 - 2 - 1, 9 - 1 - 2, 2]);
    expect(60 - t.u('B').hp).toBe((2 + 3) + (4 + 3) + 1);
    expect(reacted(t, 'Searing Blood')).toBe(1);
  });
  it('3157: no Tier 2 Sorcery, and nothing on a success', () => {
    const t = put(['A...B...'], { A: mage([T], [BIG]), B: foe() }).start('A').say('Searing Blood').dice(FAIL, [6, 2], [6, 2]);
    cast(t, BIG, 'B');
    expect([t.evs('cast').length, t.u('A').ap]).toEqual([1, 7]);
    const ok = put(['A...B...'], { A: mage([T], [BOLT]), B: foe() }).start('A').say('Searing Blood').dice(OK, [6, 2]);
    cast(ok, BOLT, 'B');
    expect([ok.evs('cast').length, asked(ok, 'Searing Blood')]).toEqual([1, 0]);
  });
});

/* ======================================================= Druid Talents */

const WS = 'tal.druid.wild-shape', GS = 'tal.druid.great-shape';
/** STR +1, DEX +2, INT +0, SPI +3, chain mail, and a longsword. */
const druid = (lvl = 1, talents: string[] = [WS], powers: string[] = [], x: Partial<Who> = {}, picks?: Record<string, string>): Who => ({
  plain: [1, 2, 0, 3], ap: 9, nrg: 9, lvl, ...x, rules: [rule('full', {}), ...(x.rules ?? [])],
  rec: { talents, powers, items: [{ e: 'arm.ring-shirt', q: 1, slot: 'chest' }, { e: 'wpn.longsword', q: 1, slot: 'main' }, { e: 'gear.bandages', q: 1 }], ...(picks ? { picks } : {}) },
});
const form = (t: Table): number[] => { const u = t.u('A'); return [u.spd / 2, u.sz, u.av]; };
const shape = (t: Table, id: string): Table => t.act(act(WS, id));
const buttons = (t: Table): string[] => legal.actions(t.s, t.id('A')).filter((a) => !a.no).map((a) => a.id);
const nat = (id: string, n: string): string => `nat:${WS}.${id}.${n}`;

describe('Wild Shape (3196)', () => {
  it('tal.druid.wild-shape (3196): 0 AP, and it lasts to the end of the next activation', () => {
    const t = put(['AB......'], { A: druid(), B: foe() }).start('A');
    const was = form(t);
    shape(t, 'wolf');
    expect([t.u('A').ap, form(t), t.u('A').form!.ent]).toEqual([9, [7, 1, 1], WS]);
    t.end();
    expect(form(t)).toEqual([7, 1, 1]);
    t.start('A');
    expect(t.no(act(WS, 'boar'))).toBeTruthy();
    t.end();
    expect([t.u('A').form, form(t)]).toEqual([undefined, was]);
  });
  it('3196: ended as a 0 AP action, and not again in the same activation', () => {
    const t = put(['AB......'], { A: druid(), B: foe() }).start('A');
    shape(t, 'boar').act(act(WS, 'end'));
    expect([t.u('A').form, t.u('A').ap]).toEqual([undefined, 9]);
    expect(t.no(act(WS, 'wolf'))).toBeTruthy();
    t.end().start('A');
    expect(t.no(act(WS, 'wolf'))).toBeNull();
  });
  it('3196: it ends at 0 HP', () => {
    const t = put(['AB......'], { A: druid(), B: foe() }).start('A');
    shape(t, 'wolf').run((g) => { g.push('lose', { u: t.id('A'), n: 99, by: -1, sid: -1, ent: 'rule.5' }); });
    expect([t.u('A').hp, t.u('A').form]).toEqual([0, undefined]);
  });
  it('3196: not after a Ritual of Tier 1 or higher in the same activation; a Tier 0 Ritual does not count', () => {
    const t = put(['A...B...'], { A: mage([WS], [LASH, SHOT]), B: foe() }).start('A').dice(OK, [6, 1]);
    cast(t, SHOT, 'B');
    expect(t.no(act(WS, 'wolf'))).toBeNull();
    t.dice(OK, [6, 1]);
    cast(t, LASH, 'B');
    expect(t.no(act(WS, 'wolf'))).toBeTruthy();
    t.end().start('A');
    expect(t.no(act(WS, 'wolf'))).toBeNull();
  });
  it('3196: the four Novice Forms, and no Apex Form without Great Shape', () => {
    const t = put(['.....', '.A...', '.....', '....B'], { A: druid(9), B: foe() }).start('A');
    const forms = buttons(t).filter((b) => b.startsWith(`ability:${WS}#`)).map((b) => b.split('#act.')[1]);
    expect(forms).toEqual(['wolf', 'boar', 'great-eagle', 'lynx']);
  });
});

describe('the Wild Shape Rules (3216)', () => {
  const R = () => put(['AB......'], { A: druid(1, [WS], [LASH]), B: foe() }).start('A');
  it('rule.6-13.wild-shape-forms (3216): the body is the form, and armour, weapons, hands, and Powers are out', () => {
    const t = R();
    // Chain mail holds DEX down and Speed, until it is suspended.
    const dex = abilityMod(t.s, t.u('A'), 'DEX');
    shape(t, 'wolf');
    expect(form(t)).toEqual([7, 1, 1]);
    expect([dex < 2, abilityMod(t.s, t.u('A'), 'DEX'), ability(t.s, t.u('A'), 'STR')]).toEqual([true, 2, 1]);
    expect(buttons(t).filter((b) => /^(attack|nat|power):/.test(b))).toEqual([nat('wolf', 'bite')]);
    expect(t.no(`power:${LASH}`, 'B')).toBeTruthy();
    expect(t.no('bandage', 'A')).toBeTruthy();
    // Armour and weapon stay with them.
    expect(t.u('A').items.map((i) => i.slot)).toEqual(['chest', 'main', undefined]);
  });
  it('3218: the higher of STR or SPI, 1 base die to Level 3 and 2 from Level 4', () => {
    for (const [lvl, dice, sum] of [[3, [[6, 4]], 4 + 3], [4, [[6, 4], [6, 2]], 6 + 3]] as const) {
      const t = put(['AB......'], { A: druid(lvl), B: foe() }).start('A');
      shape(t, 'wolf').dice(...dice.map((d) => [...d] as [number, number])).act(nat('wolf', 'bite'), 'B');
      expect([60 - t.u('B').hp, t.left]).toEqual([sum, 0]);
    }
  });
  it('3217: a Reflex Attack is made with the natural attack, and Hide may be taken as usual', () => {
    const t = put(['AB......'], { A: druid(), B: foe() }).start('A');
    shape(t, 'wolf').end().start('B').say('react.reflex').dice([6, 4], [6, 5]);
    t.move(4, 0);
    expect(t.asked.some((q) => q.point === 'react' && q.options.some((o) => o.id.includes('react.reflex')))).toBe(true);
    const h = put(['AB......'], { A: druid(), B: foe() }).start('A');
    shape(h, 'wolf');
    expect(h.no('hide') ?? '').not.toContain('Wild Shape');
  });
  it('3217: no Block and no Parry, while a Dodge is still offered', () => {
    const hit = (first: boolean): string[] => {
      const who: Record<string, Who> = { A: { ...druid(), rec: { talents: [WS], items: [{ e: 'wpn.longsword', q: 1, slot: 'main' }, { e: 'shd.wooden-shield', q: 1, slot: 'off' }] } }, B: foe({ rec: { items: [{ e: 'wpn.longsword', q: 1, slot: 'main' }] } }) };
      const t = put(['AB......'], who).start('A');
      if (first) shape(t, 'wolf');
      t.end().start('B').act('attack:0', 'A');
      return t.asked.filter((q) => q.point === 'react').flatMap((q) => q.options.map((o) => o.id.split(':')[0]));
    };
    const worn = hit(false).join(' '), wolf = hit(true).join(' ');
    expect(worn).toMatch(/block|parry/);
    expect(wolf).not.toMatch(/block|parry/);
    expect(wolf).toMatch(/dodge/);
  });
});

describe('Verdant Ward (3197)', () => {
  const T = 'tal.druid.verdant-ward';
  const who = (): Record<string, Who> => ({ A: mage([T], []), C: pal(), B: foe({ ap: 9, nrg: 9, rec: { items: [{ e: 'wpn.longsword', q: 1, slot: 'both' }] } }) });
  const caster = (): Record<string, Who> => ({ ...who(), B: foe({ ap: 9, nrg: 9, rec: { powers: [ARCANE, BURST] } }) });
  it('tal.druid.verdant-ward (3197): 8 less damage to an ally within 12" who is attacked, for 2 AP', () => {
    const t = put(['A...........CB'], who()).start('B').say('Verdant Ward').dice([10, 9]);
    t.act('attack:0', 'C');
    expect([lost(t, 'C'), t.u('A').ap]).toEqual([1, 7]);
    const far = put(['A............CB'], who()).start('B').say('Verdant Ward').dice([10, 9]);
    far.act('attack:0', 'C');
    expect([lost(far, 'C'), far.u('A').ap]).toEqual([9, 9]);
  });
  it('3197: a harmful Power that chooses them too', () => {
    const t = put(['A.........C..B'], caster()).start('B').say('Verdant Ward').dice(OK, [6, 5]);
    t.act(`power:${ARCANE}`, 'C');
    expect([lost(t, 'C'), t.u('A').ap]).toEqual([0, 7]);
  });
  it('3197: not for themselves, not for an area (R-83), and not against their own ally who is not chosen', () => {
    const self = put(['AB'], { A: mage([T], []), B: who().B }).start('B').say('Verdant Ward').dice([10, 9]);
    self.act('attack:0', 'A');
    expect([lost(self, 'A'), self.u('A').ap]).toEqual([9, 9]);
    const area = put(['A.........C..B'], caster()).start('B').say('Verdant Ward').dice(OK, [6, 5]);
    area.act(`power:${BURST}`, { at: [10, 0] });
    expect([lost(area, 'C'), area.u('A').ap]).toEqual([5, 9]);
  });
});

describe('Thornwhip (3198)', () => {
  const T = 'tal.druid.thornwhip', LASH_IT = act(T, 'lash');
  const who = (): Record<string, Who> => ({ A: { ...mage([T], []), plain: [0, 0, 0, 3] }, B: foe(), C: foe() });
  it('tal.druid.thornwhip (3198): 1d6 + SPI piercing within 8", and a Pull of 2", once in each activation', () => {
    const t = put(['A....B.......C'], who()).start('A').say('yes').dice([6, 4]);
    expect(t.no(LASH_IT, 'C')).toBeTruthy();
    t.act(LASH_IT, 'B');
    expect([60 - t.u('B').hp, t.u('B').sq, t.u('A').ap, t.u('A').nrg]).toEqual([7, t.sq(3, 0), 8, 8]);
    expect(t.no(LASH_IT, 'B')).toBeTruthy();
    t.end().start('A').dice([6, 1]);
    t.act(LASH_IT, 'B');
    // The Pull was declined this time.
    expect([60 - t.u('B').hp, t.u('B').sq]).toEqual([11, t.sq(3, 0)]);
  });
  it('3198: needs LOS, and an enemy', () => {
    const t = put(['A.#..B'], who()).start('A');
    expect(t.no(LASH_IT, 'B')).toBeTruthy();
    expect(t.no(LASH_IT, 'A')).toBeTruthy();
  });
});

describe("Nature's Recovery (3199)", () => {
  const T = 'tal.druid.natures-recovery';
  const who = (): Record<string, Who> => ({ A: mage([T], [HEAL, HEAL2, HEALS], { hp: 1 }), C: pal({ hp: 1 }), B: foe() });
  it("tal.druid.natures-recovery (3199): each target of a healing Ritual regains 3 more, the Druid too (R-75)", () => {
    const t = put(['AC....B'], who()).start('A').dice(OK, [4, 2]);
    t.act(`power:${HEAL2}`, ['A', 'C']);
    expect([t.u('A').hp, t.u('C').hp]).toEqual([1 + 2 + 3, 1 + 2 + 3]);
    t.dice(OK, [4, 2]);
    cast(t, HEAL, 'C');
    expect(t.u('C').hp).toBe(6 + 2 + 3);
  });
  it('3199: 3 once for a casting and each target, not once for each roll (R-77), and not for what is no Ritual', () => {
    const salve = kit('salve', undefined, { op: 'heal', to: 'self', roll: '1d4' });
    const t = put(['AC....B'], { ...who(), A: mage([T], [HEALS], { hp: 1, rules: [salve] }) }).start('A').dice(OK, [4, 2], [4, 2]);
    cast(t, HEALS, 'C');
    expect(t.u('C').hp).toBe(1 + 2 + 2 + 3);
    t.dice([4, 2]).act(go('salve'));
    expect(t.u('A').hp).toBe(3);
  });
});

describe('Stormcaller (3203)', () => {
  const T = 'tal.druid.stormcaller';
  it('tal.druid.stormcaller (3203): 1d8 more to one enemy of a damaging Ritual, once for each casting', () => {
    const t = put(['A...B...'], { A: mage([T], [LASH, ARCANE]), B: foe() }).start('A').dice(OK, [6, 3], [8, 8]);
    cast(t, LASH, 'B');
    expect([60 - t.u('B').hp, t.left]).toEqual([3 + 8, 0]);
    t.dice(OK, [6, 3], [8, 2]);
    cast(t, LASH, 'B');
    expect([60 - t.u('B').hp, t.left]).toEqual([11 + 5, 0]);
    t.dice(OK, [6, 3]);
    cast(t, ARCANE, 'B');
    expect([60 - t.u('B').hp, t.left]).toEqual([19, 0]);
  });
  it('3203: a Ritual that hurts again and again gets the die once for the casting', () => {
    const t = put(['A...B...'], { A: mage([T], [SPIKES]), B: foe() }).start('A').dice(OK);
    t.act(`power:${SPIKES}`, { at: [4, 0] }).dice([4, 2], [8, 5]).end().start('B');
    expect([60 - t.u('B').hp, t.left]).toEqual([2 + 5, 0]);
    // The next round the zone hurts again, and no d8 is rolled.
    t.dice([4, 2]).end().round().start('B');
    expect([60 - t.u('B').hp, t.left]).toEqual([2 + 5 + 2, 0]);
    // Cast again, and the die is due again.
    const given = (): number => t.evs('note').filter((e) => e.k === 'extra').length;
    expect(given()).toBe(1);
    t.free().end().round().start('A').dice(OK).act(`power:${SPIKES}`, { at: [4, 0] }).free().end().start('B');
    expect(given()).toBe(2);
  });
  it('3203: only the chosen enemy of an area', () => {
    const t = put(['A...BC..'], { A: mage([T], [VOLLEY]), B: foe({ ap: 0 }), C: foe({ ap: 0 }) }).start('A').say('C').dice(OK, [6, 3], [8, 4]);
    t.act(`power:${VOLLEY}`, { at: [5, 0] });
    expect([60 - t.u('B').hp, 60 - t.u('C').hp]).toEqual([3, 7]);
  });
});

describe('Packspeaker (3204)', () => {
  const T = 'tal.druid.packspeaker';
  const caller = (): string => kit('call', [{ t: 'square', range: 24 }], { op: 'summon', key: 'mon.summon.dire-wolf', at: 't0', range: 24 });
  it('tal.druid.packspeaker (3204): their Summon within 6" deals 2 more with attacks and gains 1" Speed', () => {
    const call = caller();
    for (const [x, extra] of [[6, 2], [7, 0]] as const) {
      const t = put(['A...........'], { A: mage([T], [], { rules: [call] }) });
      t.run((g) => { g.s.units[t.id('A')].hp = 20; }).start('A').act(go('call'), [x, 0]);
      const wolf = t.s.units.at(-1)!;
      expect(speed(t.s, wolf) / 2).toBe(8 + (extra ? 1 : 0));
    }
  });
  it('3204: the damage of its attack, and nothing for a Summon of somebody else or a Monster', () => {
    const call = caller();
    const run = (a: string[], maker: 'A' | 'C', n: number): number => {
      const t = put(['A.....B.....', 'C...........'], { A: mage(a, [], { rules: [call] }), C: mage([], [], { rules: [call] }), B: foe() });
      t.start(maker).act(go('call'), [5, 0]).end();
      const wolf = t.s.units.at(-1)!;
      t.start(wolf.id).dice([8, 5]).act(`nat:mon.summon.dire-wolf.bite`, 'B');
      expect(t.left).toBe(0);
      return 60 - t.u('B').hp - n;
    };
    expect(run([T], 'A', 5)).toBe(2);
    expect(run([], 'A', 5)).toBe(0);
    expect(run([T], 'C', 5)).toBe(0);
    const m = put(['AW'], { A: mage([T], []), W: { m: 'mon.dire-wolf' } });
    expect(speed(m.s, m.u('W'))).toBe(m.u('W').spd);
  });
});

describe('Barkskin (3205) and Rootsnare (3206)', () => {
  it('tal.druid.barkskin (3205): 1 AP for 1 AV and 5 Temporary HP until the round ends', () => {
    const T = 'tal.druid.barkskin';
    const t = put(['AB......'], { A: mage([T], []), B: foe() }).start('A').act(act(T, 'bark'));
    const av = (): number => avOf(t, 'A');
    expect([av(), t.u('A').thp, t.u('A').ap]).toEqual([1, 5, 8]);
    t.end().round();
    expect([av(), t.u('A').thp]).toEqual([0, 0]);
  });
  it('3205: not in Wild Shape', () => {
    const T = 'tal.druid.barkskin';
    const t = put(['AB......'], { A: druid(5, [WS, T]), B: foe() }).start('A');
    expect(t.no(act(T, 'bark'))).toBeNull();
    shape(t, 'wolf');
    expect(t.no(act(T, 'bark'))).toBeTruthy();
  });
  it('tal.druid.rootsnare (3206): Immobilized until the round ends, within 8"', () => {
    const T = 'tal.druid.rootsnare', SNARE = act(T, 'snare');
    const t = put(['A.......B.C'], { A: mage([T], []), B: foe(), C: foe() }).start('A');
    expect(t.no(SNARE, 'C')).toBeTruthy();
    t.act(SNARE, 'B');
    expect([has(t, 'B', 'immobilized'), t.u('A').ap, t.u('A').nrg]).toEqual([true, 8, 8]);
    t.end().start('B');
    expect(t.no('shift', [7, 0])).toBeTruthy();
    t.end().round();
    expect(has(t, 'B', 'immobilized')).toBe(false);
  });
  it('3206: a Boss is shaken instead (10165)', () => {
    const T = 'tal.druid.rootsnare';
    const t = put(['A...W'], { A: mage([T], []), W: { m: 'mon.dire-wolf' } });
    t.set((s) => { s.units[t.id('W')].mon!.boss = true; }).start('A').act(act(T, 'snare'), 'W');
    expect([has(t, 'W', 'immobilized'), t.u('W').mon!.shaken]).toEqual([false, true]);
  });
});

describe('Great Shape (3210)', () => {
  const great = (pick: string): Table => put(['.....', '.A...', '.....', '....B'], { A: druid(9, [WS, GS], [], {}, { [GS]: pick }), B: foe() }).start('A');
  it('tal.druid.great-shape (3210): 1 more AV in a Wild Shape, and the one Apex Form chosen', () => {
    for (const [pick, av] of [['bear', 3], ['stag', 2], ['lion', 2]] as const) {
      const t = great(pick);
      const forms = buttons(t).filter((b) => b.startsWith(`ability:${WS}#`)).map((b) => b.split('#act.')[1]);
      expect(forms).toEqual(['wolf', 'boar', 'great-eagle', 'lynx', pick]);
      shape(t, pick);
      expect(avOf(t, 'A')).toBe(av + 1);
    }
  });
  it('3210: no AV outside a form', () => {
    const t = put(['AB'], { A: mage([WS, GS], []), B: foe() });
    expect(avOf(t, 'A')).toBe(0);
  });
});

describe('Wrath of the Wild (3211)', () => {
  const T = 'tal.druid.wrath-of-the-wild';
  it('tal.druid.wrath-of-the-wild (3211): 1 less NRG, to a minimum of 1, and 3 more damage, for damaging Rituals of Tier 1 or higher', () => {
    const t = put(['A...B...'], { A: mage([T], [LASH, RIVER, SHOT, HUSH]), B: foe() }).start('A').dice(OK, [6, 2]);
    cast(t, LASH, 'B');
    expect([t.u('A').nrg, 60 - t.u('B').hp]).toEqual([9 - 1, 2 + 3]);
    t.dice(OK, [6, 2]);
    cast(t, RIVER, 'B');
    expect([t.u('A').nrg, 60 - t.u('B').hp]).toEqual([7, 10]);
    t.dice(OK, [6, 2]);
    cast(t, SHOT, 'B');
    expect([t.u('A').nrg, 60 - t.u('B').hp]).toEqual([6, 12]);
    t.dice(OK);
    cast(t, HUSH);
    expect(t.u('A').nrg).toBe(5);
  });
  it('3211: once for each casting and combatant (R-77)', () => {
    const t = put(['A...BC..'], { A: mage([T], [VOLLEY]), B: foe(), C: foe() }).start('A').dice(OK, [6, 3]);
    t.act(`power:${VOLLEY}`, { at: [5, 0] });
    expect([60 - t.u('B').hp, 60 - t.u('C').hp]).toEqual([6, 6]);
  });
});

describe('Circle Renewal (3212)', () => {
  const T = 'tal.druid.circle-renewal';
  const who = (): Record<string, Who> => ({ A: mage([T], [LASH, SHOT, ARCANE]), C: pal(), D: pal(), B: foe({ ap: 0 }) });
  // Nobody stands between the Druid and B, so that no Cover is in the way.
  const rows = ['A........B....', '.....C.D......'];
  it('tal.druid.circle-renewal (3212): right after a Ritual that succeeds, the Druid and allies within 6" get 5 Temporary HP (R-65, R-76)', () => {
    const t = put(rows, who()).start('A').say('yes').dice(OK, [6, 2]);
    cast(t, LASH, 'B');
    // RC532 3275: "You and all allied combatants within 6" of you gain Temporary HP = 5".
    expect([t.u('C').thp, t.u('D').thp, t.u('A').thp, t.u('A').ap, t.u('A').nrg]).toEqual([5, 0, 5, 9 - 2 - 1, 9 - 2 - 3]);
    t.end().round();
    expect(t.u('C').thp).toBe(0);
  });
  it('3212: not after a failed Ritual or another Power, and it may be declined', () => {
    const t = put(rows, who()).start('A').say('yes').dice(FAIL, OK, [6, 2]);
    cast(t, SHOT, 'B');
    cast(t, ARCANE, 'B');
    expect([t.u('C').thp, asked(t, 'Circle Renewal')]).toEqual([0, 0]);
    const no = put(rows, who()).start('A').dice(OK, [6, 2]);
    cast(no, SHOT, 'B');
    expect([no.u('C').thp, asked(no, 'Circle Renewal'), no.u('A').nrg]).toEqual([0, 1, 9 - 1]);
  });
});

/* ======================================================= the Wild Shape Forms */

describe('Wolf, Boar, Great Eagle, and Lynx (3230 to 3233)', () => {
  it('tal.druid.wild-shape.wolf (3230): 2 more piercing damage against an enemy adjacent to an ally', () => {
    for (const [rows, extra] of [[['AB', '.C'], 2], [['AB.C'], 0]] as const) {
      const t = put([...rows], { A: druid(), C: pal(), B: foe() }).start('A');
      expect(form(shape(t, 'wolf'))).toEqual([7, 1, 1]);
      t.dice([6, 4]).act(nat('wolf', 'bite'), 'B');
      expect(60 - t.u('B').hp).toBe(4 + 3 + extra);
    }
  });
  it('tal.druid.wild-shape.wolf (3230): an ally who is Knocked Out does not count (owner, D-331)', () => {
    const t = put(['AB', '.C'], { A: druid(), C: pal({ hp: 0, cond: { knockedOut: true } }), B: foe() }).start('A');
    shape(t, 'wolf').dice([6, 4]).act(nat('wolf', 'bite'), 'B');
    expect(60 - t.u('B').hp).toBe(4 + 3);
  });
  it('tal.druid.wild-shape.great-eagle (3232, 633): a form without room for it cannot be declared (owner, D-30)', () => {
    const go = (rows: string[]): string | null => put(rows, { A: druid(), B: foe() }).start('A').no(act(WS, 'great-eagle'));
    expect([go(['A...B', '.....']), go(['###..', '#A#.B', '###..'])]).toEqual([null, expect.any(String)]);
  });
  it('tal.druid.wild-shape.boar (3231): after a Move of 3" straight at them, the Tusks Push 1"', () => {
    for (const [from, pushed] of [[0, true], [1, false]] as const) {
      const rows = ['.......', '.......'];
      rows[0] = `${'.'.repeat(from)}A${'.'.repeat(3 - from)}B..`;
      const t = put(rows, { A: druid(), B: foe() }).start('A');
      expect(form(shape(t, 'boar'))).toEqual([6, 1, 2]);
      t.move(3, 0).dice([6, 4]).act(nat('boar', 'tusks'), 'B');
      expect(t.u('B').sq).toBe(t.sq(pushed ? 5 : 4, 0));
    }
  });
  it('3231: movement of 3" that is not the Move action gives no Push', () => {
    const dash = kit('dash', FOE, { op: 'shift', who: 'self', d: 3, toward: 'tgt', straight: true, must: true });
    const t = put(['A...B..'], { A: druid(1, [WS], [], { rules: [dash] }), B: foe() }).start('A');
    shape(t, 'boar').act(go('dash'), 'B');
    expect(t.u('A').sq).toBe(t.sq(3, 0));
    t.dice([6, 4]).act(nat('boar', 'tusks'), 'B');
    expect(t.u('B').sq).toBe(t.sq(4, 0));
  });
  // RC532 3295: "When you Move using Fly, you ignore ground terrain and may pass over other combatants (4.4.2)." It no longer says that terrain gives no Cover.
  it('tal.druid.wild-shape.great-eagle (3232): Large, Fly (10"), over ground terrain and over combatants, and terrain gives Cover as it always does', () => {
    const t = put(['......', '.A....', '......', '.....B'], { A: druid(), B: foe() }).start('A');
    expect(form(shape(t, 'great-eagle'))).toEqual([5, 2, 1]);
    const open = (from = 'terrain'): boolean => flag(t.s, 'noCover', t.id('A'), { by: t.id('B'), tgt: t.id('B'), e: { from } });
    t.decide({ n: t.s.ask!.n, act: { k: 'move', mode: 'fly', path: legal.path(t.s, t.u('A').id, 'fly', t.sq(3, 0))!.path } });
    expect([open(), open('unit')]).toEqual([false, false]);
    // Rough ground costs nothing extra, and a Medium enemy is no obstacle on the way.
    const o = put(['..~.......', 'A.~B......', '..~.......', '..~.......'], { A: druid(), B: foe() }).start('A');
    shape(o, 'great-eagle');
    expect(legal.path(o.s, o.u('A').id, 'fly', o.sq(5, 1))).not.toBeNull();
  });  it('tal.druid.wild-shape.lynx (3233): Small, Difficult and Slippery Terrain cost and ask nothing, and it hides at any distance in Cover', () => {
    const t = put(['Addd...B'], { A: druid(), B: foe() }).start('A');
    expect(form(shape(t, 'lynx'))).toEqual([7, 0, 1]);
    t.dice();
    t.move(3, 0);
    expect([t.u('A').sq, t.u('A').ap, t.left]).toEqual([t.sq(3, 0), 8, 0]);
    const ice = put(['Assss..B'], { A: druid(), B: foe() }).start('A');
    shape(ice, 'lynx').dice();
    ice.move(4, 0);
    expect(ice.u('A').sq).toBe(ice.sq(4, 0));
    const h = (rows: string[]): number => { const x = put(rows, { A: druid(), B: foe() }).start('A'); shape(x, 'lynx'); x.move(1, 0); return hideDistance(x.s, x.u('A'), x.u('B')); };
    expect([h(['Ac...B']), h(['A....B'])]).toEqual([0, 2]);
  });
});

describe('Bear, Stag, and Lion (3234 to 3236)', () => {
  const great = (pick: string, rows: string[], who: Record<string, Who> = {}): Table => {
    const t = put(rows, { A: druid(9, [WS, GS], [], {}, { [GS]: pick }), B: foe({ ap: 9 }), ...who }).start('A');
    return shape(t, pick);
  };
  it('tal.druid.wild-shape.bear (3234): a STR Check or Prone when the Maul damages, and no forced movement', () => {
    const t = great('bear', ['AB....']);
    expect([form(t), avOf(t, 'A')]).toEqual([[5, 1, 3], 4]);
    t.dice([8, 3], [8, 2], [20, 2]).act(nat('bear', 'maul'), 'B');
    expect([has(t, 'B', 'prone'), t.left]).toEqual([true, 0]);
    // Forced movement does nothing to a Bear.
    t.end().start('B').dice([20, 18], [20, 2]);
    t.act('push', 'A');
    expect(t.u('A').sq).toBe(t.sq(0, 0));
    t.end().set((s) => { s.units[t.id('B')].cond = []; }).start('A').dice([8, 3], [8, 2], [20, 18]).act(nat('bear', 'maul'), 'B');
    expect([has(t, 'B', 'prone'), t.left]).toEqual([false, 0]);
  });
  it('tal.druid.wild-shape.stag (3235): after 4" straight, one more base die and a Push of 2"', () => {
    const t = great('stag', ['A....B....']);
    expect([form(t), avOf(t, 'A')]).toEqual([[8, 1, 2], 3]);
    t.move(4, 0).dice([8, 3], [8, 2], [8, 4]).act(nat('stag', 'antlers'), 'B');
    expect([60 - t.u('B').hp, t.u('B').sq, t.left]).toEqual([3 + 2 + 4 + 3, t.sq(7, 0), 0]);
    const short = great('stag', ['.A...B....']);
    short.move(4, 0).dice([8, 3], [8, 2]).act(nat('stag', 'antlers'), 'B');
    expect([60 - short.u('B').hp, short.u('B').sq, short.left]).toEqual([3 + 2 + 3, short.sq(5, 0), 0]);
  });
  it('tal.druid.wild-shape.lion (3236): the first Pounce of each activation has Advantage, and a kill gives a Shift of 2"', () => {
    const t = great('lion', ['AB....']);
    expect([form(t), avOf(t, 'A')]).toEqual([[7, 1, 2], 3]);
    // Level 9: 2 base dice, and with Advantage one more, of which the lowest is dropped.
    t.dice([8, 2], [8, 3], [8, 4]).act(nat('lion', 'pounce'), 'B');
    expect([60 - t.u('B').hp, t.left]).toEqual([3 + 4 + 3, 0]);
    t.dice([8, 3], [8, 2], [8, 7]).act(nat('lion', 'pounce'), 'B');
    expect([60 - t.u('B').hp, t.left]).toEqual([10 + 3 + 2 + 3, 0]);
    t.end().start('A').dice([8, 2], [8, 3], [8, 4]).act(nat('lion', 'pounce'), 'B');
    expect([60 - t.u('B').hp, t.left]).toEqual([18 + 3 + 4 + 3, 0]);
    const k = great('lion', ['AB....'], { B: { m: 'mon.goblin', hp: 1 }, C: foe() });
    k.stop = true;
    k.dice([8, 2], [8, 3], [8, 4]).act(nat('lion', 'pounce'), 'B');
    expect(k.ask).toMatchObject({ domain: 'path', ctx: { mode: 'shift', max: 4 } });
    k.decide({ n: k.ask!.n, act: { k: 'shift', path: [[k.sq(1, 0), 'w'], [k.sq(2, 0), 'w']] } });
    expect([k.u('B').at === 'in', k.u('A').sq]).toEqual([false, k.sq(2, 0)]);
  });
  it('3236: a Pounce made as a Reaction in an enemy activation is not the first again (owner, D-333)', () => {
    const t = great('lion', ['AB......']);
    t.dice([8, 2], [8, 3], [8, 4]).act(nat('lion', 'pounce'), 'B').end().start('B').say('react.reflex').dice([8, 2], [8, 3], [8, 4]);
    t.move(4, 0);
    // The limit is renewed only by the Druid's own activation, so that the Disadvantage of a Reflex Attack (561) stands alone.
    const r = t.evs('damage.roll').at(-1)!;
    expect([r.adv, r.dis, t.u('B').hp, t.left]).toEqual([[], ['Reflex Attack'], 60 - 10 - 8, 0]);
  });
});
