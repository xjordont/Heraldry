// General Talents (6.12, lines 2601 to 2669). Expected numbers are worked out by hand from the text of the entries.
import { beforeAll, describe, expect, it } from 'vitest';
import { C, legal, ready, table, type Db, type Table, type Who } from '../kit.ts';
import { attach, hideDistance, speed } from '../../src/engine/unit.ts';
import { initBonus } from '../../src/engine/battle.ts';
import { maxHp, maxNrg, mods } from '../../src/engine/query.ts';
import { check, randomHero, generalNo } from '../../src/setup/create.ts';
import { CAUSE, TAG, type ActSpec, type CauseName, type Op, type PowerSpec, type TagName } from '../../src/engine/types.ts';

let db: Db;
const ID = 'fx.test-general.';
let n = 0;
const BOLT = 'pow.arcane.arcane-bolt', DART = 'pow.arcane.arcane-dart', HEAVYPOW = 'pow.arcane.fireball';
const power = (id: string, spec: Omit<PowerSpec, 'id'>): void => { C.powers.delete(id); C.addPower(id, { id, ...spec }); };
beforeAll(async () => {
  db = await ready('general');
  power(BOLT, { target: [{ t: 'unit', who: 'enemy', range: 24 }], do: [{ op: 'damage', to: 'tgt', roll: '1d6', type: 'arcane' }] });
});
const rule = (spec: object): string => { const r = `${ID}r${n++}`; C.addRule(r, r, { name: `T${n}`, ...spec } as never); return r; };
/** A button that runs these ops. */
const kit = (ops: unknown[], x: Partial<ActSpec> = {}): { r: string; go: string } => { const r = `${ID}k${n++}`; C.addRule(r, r, { name: 'Kit', acts: [{ id: 'go', name: 'Kit', cost: {}, ...x, do: ops as Op[] }] }); return { r, go: `ability:${r}#act.go` }; };
type Ab = [number, number, number, number];
const hands = (items: string[]): { e: string; q: number; slot?: string }[] => items.map((e, i) => {
  const [id, slot] = e.split('@');
  return { e: id, q: 1, ...(slot ? { slot } : i === 0 ? { slot: db.weapons.find(id)?.hands === 2 ? 'both' : 'main' } : {}) };
});
const hero = (rules: string[] = [], x: Partial<Who> = {}, items: string[] = ['wpn.longsword'], ab: Ab = [0, 0, 0, 0]): Who => ({ plain: ab, ap: 9, ...x, rules, rec: { items: hands(items) as never, ...x.rec } });
const foe = (rules: string[] = [], x: Partial<Who> = {}, items: string[] = ['wpn.longsword']): Who => ({ plain: [0, 0, 0, 0], side: 1, hp: 60, ap: 9, ...x, rules, rec: { items: hands(items) as never, ...x.rec } });
const put = (rows: string[], who: Record<string, Who>, x: object = {}): Table => table({ rows, who, ...x } as never).set((s) => { for (const u of s.units) delete u.x?.martial; });
const lost = (t: Table, who: string): number => t.u(who).hpMax - t.u(who).hp;
const has = (t: Table, who: string, c: string): boolean => t.u(who).cond.some((x) => x.c === c);
const effect = (t: Table, who: string, ops: unknown[], by = who): Table => { const ent = `${ID}p${n++}`; C.addProg(`${ent}#do`, ent, ops as Op[]); const u = t.id(who), b = t.id(by); return t.run((g) => g.push('prog', { c: { self: b, tgt: u, by: b, own: b, ent, names: {} }, ps: [{ p: `${ent}#do`, i: 0 }] })); };
const rolls = (t: Table): { dis: string[]; dice: { r: number }[] } => t.evs('damage.roll').at(-1) as never;
const lastCheck = (t: Table): { adv: string[]; ok: boolean; total: number; d: number[] } => t.evs('check').at(-1) as never;
const offered = (t: Table, label: string): number => t.asked.filter((x) => x.options.some((o) => o.label.startsWith(label))).length;

/* ------------------------------------------------ the list and its rules */

const built = (bg: string, anc: string, cls: string, set: Record<string, string> = {}) => randomHero(db, () => 0, { id: 'h', name: 'T', roll: [], set: { anc, bg, cls, pkg: `pkg.${cls.slice(4)}.a`, ...set } });

it('rule.6-12 (2603): General Talents are open to every Hero, and the Random Class Bonus and other grants use them', () => {
  const l = db.talents.all.filter((t) => !t.cls);
  expect(l.length).toBe(40);
  for (const cls of ['cls.fighter', 'cls.wizard', 'cls.cleric']) expect(check(db, built('bg.soldier', 'anc.human', cls).hero, { fresh: true })).toEqual([]);
});
it('rule.6-12.general-talent-rules-and-archetype-restrictions (2610): Martial from STR or DEX, Caster from INT or SPI, Hybrid from any, with no score asked', () => {
  const ok = (cls: string, id: string): boolean => generalNo(db, cls, id, []) === null;
  expect([ok('cls.fighter', 'gen.fleet'), ok('cls.fighter', 'gen.observant'), ok('cls.wizard', 'gen.observant'), ok('cls.wizard', 'gen.bulwark'), ok('cls.paladin', 'gen.bulwark'), ok('cls.paladin', 'gen.observant')]).toEqual([true, false, true, false, true, true]);
});
it('rule.6-12.general-talent-rules-and-archetype-restrictions (2616): not the same one twice, and no NRG cost without an NRG pool', () => {
  expect(generalNo(db, 'cls.fighter', 'gen.fleet', ['gen.fleet'])).not.toBeNull();
  expect(generalNo(db, 'cls.paladin', 'gen.sharp-mind', [])).toBeNull();
  expect(generalNo(db, 'cls.fighter', 'gen.resist-power', [])).not.toBeNull();
});
it('rule.6-12.recommended-first-party (2669): the four recommended Heroes can be made with Starting Package A, and are legal', () => {
  for (const [anc, cls, bg] of [['human', 'fighter', 'soldier'], ['elf', 'ranger', 'scout'], ['dwarf', 'cleric', 'soldier'], ['halfling', 'rogue', 'smuggler']]) {
    const h = built(`bg.${bg}`, `anc.${anc}`, `cls.${cls}`).hero;
    expect([h.anc, h.cls, h.bg, check(db, h, { fresh: true })]).toEqual([`anc.${anc}`, `cls.${cls}`, `bg.${bg}`, []]);
  }
});

/* ------------------------------------------------ STR */

it('gen.bulwark (2619): 4 more Max HP with metal Chest armour, and not without or with leather', () => {
  const hp = (items: string[]): number => { const t = put(['A.'], { A: hero(['gen.bulwark'], {}, items) }); return maxHp(t.s, t.u('A')); };
  const metal = 'arm.mail-shirt', soft = 'arm.leather-coat';
  expect([hp(['wpn.longsword', `${metal}@chest`]) - hp(['wpn.longsword']), hp(['wpn.longsword', `${soft}@chest`]) - hp(['wpn.longsword']), hp(['wpn.longsword', metal]) - hp(['wpn.longsword'])]).toEqual([4, 0, 0]);
});
const bumped = (r: string, weapon: string, sides: number, die: number, range = false, more: string[] = []): number => {
  const t = put([range ? 'A...B...' : 'AB......'], { A: hero([r, ...more], {}, [weapon]), B: foe() }).start('A').dice([sides, die], ...(die === sides - 1 ? [[sides, 2] as [number, number]] : []), [sides, 3], [sides, 3]).act('attack:0', 'B');
  return lost(t, 'B');
};
it('gen.crusher (2620): +1 on one die of a melee blunt attack, a die that reaches its maximum is a Critical Hit that explodes', () => {
  expect(bumped('gen.crusher', 'wpn.mace', 6, 3)).toBe(4);
  // 5 + 1 = 6, the maximum: it explodes for another 2.
  expect(bumped('gen.crusher', 'wpn.mace', 6, 5)).toBe(8);
  // A lone 1 is no Total Miss after the +1.
  expect(bumped('gen.crusher', 'wpn.mace', 6, 1)).toBe(2);
});
it('gen.crusher (2620): nothing for slashing', () => {
  expect(bumped('gen.crusher', 'wpn.longsword', 8, 3)).toBe(3);
});
it('gen.keen-shot (2634): +1 on a die of a ranged piercing attack, thrown too, and not in melee', () => {
  expect(bumped('gen.keen-shot', 'wpn.shortbow', 6, 3, true)).toBe(4);
  expect(bumped('gen.keen-shot', 'wpn.dagger', 4, 2)).toBe(2);
  const t = put(['A...B...'], { A: hero(['gen.keen-shot'], {}, ['wpn.throwing-knives']), B: foe() }).start('A').dice([4, 2]).act('attack:0:thrown', 'B');
  expect(lost(t, 'B')).toBe(3);
});
it('gen.finesse-strike (2635): +1 on a die with a Finesse weapon in melee only', () => {
  expect(bumped('gen.finesse-strike', 'wpn.dagger', 4, 2)).toBe(3);
  expect(bumped('gen.finesse-strike', 'wpn.longsword', 8, 3)).toBe(3);
  expect(bumped('gen.finesse-strike', 'wpn.shortbow', 6, 3, true)).toBe(3);
});

const gust = (ops: unknown[], by = 'B'): { t: Table } => {
  const k = kit(ops, { target: [{ t: 'unit', who: 'enemy', range: 6 }] });
  const t = put(['.BA......'], { B: foe([k.r], { side: 1 }), A: hero(['gen.firm-stance']) }).start(by).say('Firm Stance').act(k.go, 'A');
  return { t };
};
it('gen.firm-stance (2621): ignores forced movement or Prone from a rule, for 1 AP, and only that', () => {
  const push = gust([{ op: 'push', to: 'tgt', d: 2 }]).t;
  expect([push.u('A').sq, push.u('A').ap]).toEqual([2, 8]);
  const trip = gust([{ op: 'cond', to: 'tgt', c: 'prone' }]).t;
  expect([has(trip, 'A', 'prone'), trip.u('A').ap]).toEqual([false, 8]);
  const both = gust([{ op: 'damage', to: 'tgt', roll: '3', type: 'blunt' }, { op: 'push', to: 'tgt', d: 2 }]).t;
  expect([both.u('A').sq, lost(both, 'A')]).toEqual([2, 3]);
  expect(gust([{ op: 'damage', to: 'tgt', roll: '3', type: 'fire' }]).t.u('A').ap).toBe(9);
});
it('gen.firm-stance (2621): not against the universal Push and Trip', () => {
  for (const how of ['push', 'trip:0']) {
    const t = put(['.BA....'], { B: foe([], { plain: [9, 0, 0, 0] }, ['wpn.quarterstaff']), A: hero(['gen.firm-stance']) }).start('B').say('Firm Stance').dice([20, 19], [20, 18], [20, 2]).act(how, 'A');
    expect([how, offered(t, 'Firm Stance'), t.u('A').sq !== 2 || has(t, 'A', 'prone')]).toEqual([how, 0, true]);
  }
});

it('gen.vicious (2622): +2 melee weapon damage against Prone or Stunned, not against others, and not at range', () => {
  const at = (c: string | null, ranged = false): number => {
    const t = put([ranged ? 'A...B...' : 'AB......'], { A: hero(['gen.vicious'], {}, [ranged ? 'wpn.shortbow' : 'wpn.longsword']), B: foe([], c ? { cond: { [c]: true } } : {}) }).start('A').dice([ranged ? 6 : 8, 3], [ranged ? 6 : 8, 3]).act('attack:0', 'B');
    return lost(t, 'B');
  };
  expect([at('prone'), at('stunned'), at(null)]).toEqual([5, 5, 3]);
});
const WALL = ['.##...', 'AB#...', '.##...'];
it('gen.vicious (2622): 1 HP when your Push ends in a Collision, by any Push that you cause (R-153)', () => {
  const t = put(WALL, { A: hero(['gen.vicious'], {}, ['wpn.longsword'], [9, 0, 0, 0]), B: foe() }).start('A').dice([20, 19], [20, 18]).act('push', 'B');
  const plain = put(WALL, { A: hero([], {}, ['wpn.longsword'], [9, 0, 0, 0]), B: foe() }).start('A').dice([20, 19], [20, 18]).act('push', 'B');
  expect(lost(t, 'B') - lost(plain, 'B')).toBe(1);
  const k = kit([{ op: 'push', to: 'tgt', d: 2 }], { target: [{ t: 'unit', who: 'enemy', range: 6 }] });
  const other = put(WALL, { A: hero(['gen.vicious', k.r]), B: foe() }).start('A').act(k.go, 'B');
  const base = put(WALL, { A: hero([k.r]), B: foe() }).start('A').act(k.go, 'B');
  expect(lost(other, 'B') - lost(base, 'B')).toBe(1);
});

it('gen.shield-master (2623): your Block gains +1 AV with a shield', () => {
  const blocked = (rules: string[]): number => {
    const t = put(['BA.....'], { B: foe(), A: hero(rules, {}, ['wpn.longsword', 'shd.buckler@off']) }).start('B').say('react.block').free().act('attack:0', 'A');
    return (t.evs('av').at(-1) as unknown as { full: number }).full;
  };
  expect(blocked(['gen.shield-master']) - blocked([])).toBe(1);
  const bare = put(['BA.'], { B: foe(), A: hero(['gen.shield-master']) });
  expect(mods(bare.s, 'shieldAv', bare.id('A'))).toHaveLength(0);
});

const counter = (x: { die?: number; av?: number; rows?: string; items?: string[] } = {}): Table =>
  put([x.rows ?? 'BA.....'], { B: foe([], x.av ? {} : {}, x.items ?? ['wpn.longsword', 'shd.buckler@off']), A: hero(['gen.counter-attack'], { av: x.av ?? 0 }) }).start('B').say('Counter Attack').dice([8, x.die ?? 4], [8, 5], [8, 5]).act('attack:0', 'A');
it('gen.counter-attack (2624): after an attack that damaged you, one melee attack back, which cannot be Blocked, for 1 AP', () => {
  const t = counter();
  expect([lost(t, 'A'), lost(t, 'B'), t.u('A').ap, offered(t, 'Block')]).toEqual([4, 5, 8, 0]);
});
it('gen.counter-attack (2624): no attack when the blow did no damage, and the AP and the round are kept (R-154, owner)', () => {
  const t = counter({ av: 20 });
  expect([lost(t, 'B'), t.u('A').ap]).toEqual([0, 9]);
  t.say('Counter Attack').dice([8, 4], [8, 4]).act('attack:0', 'A');
  expect(t.u('A').ap).toBe(9);
});
it('gen.counter-attack (2624): once per round, and not beyond your melee distance', () => {
  const t = counter();
  t.say('Counter Attack').dice([8, 4], [8, 4]).act('attack:0', 'A');
  expect([lost(t, 'B'), t.u('A').ap]).toEqual([5, 8]);
  const far = put(['B...A..'], { B: foe([], {}, ['wpn.shortbow']), A: hero(['gen.counter-attack']) }).start('B').say('Counter Attack').dice([6, 3]).act('attack:0', 'A');
  expect(far.u('A').ap).toBe(9);
});

const STRIKE = 'ability:gen.heavy-strike#act.strike';
const heavy = (w: string, row = '.AB.....'): Table => put([row], { A: hero(['gen.heavy-strike'], { ap: 3 }, [w], [5, 0, 0, 0]), B: foe() }).start('A');
it('gen.heavy-strike (2625): 2 AP for an attack with one more base die', () => {
  const t = heavy('wpn.greataxe').dice([12, 4], [12, 5]).act(STRIKE, 'B');
  // The Greataxe is 1d12+1, and STR is 5.
  expect([lost(t, 'B'), t.u('A').ap]).toEqual([4 + 5 + 1 + 5, 1]);
});
it('gen.heavy-strike (2625): only with a two-handed weapon that uses STR, so no Versatile Longsword and no bow', () => {
  expect(heavy('wpn.longsword').no(STRIKE, 'B')).toBeTruthy();
  expect(heavy('wpn.longbow', '.A...B..').no(STRIKE, 'B')).toBeTruthy();
});

const run = (cols: number, x: { move?: boolean; rules?: string[] } = {}): { t: Table; dice: number } => {
  const row = 'A' + '.'.repeat(cols) + 'B';
  const t = put([row, '.'.repeat(row.length)], { A: hero(x.rules ?? ['gen.headlong-rush'], { spd: 12 }), B: foe() }).start('A').say('yes', 'yes', 'yes');
  if (cols) t.move(cols, 0);
  t.dice([8, 3], [8, 4], [8, 2], [8, 2]).act('attack:0', 'B');
  return { t, dice: 4 - t.left };
};
it('gen.headlong-rush (2626): one more base die after a straight Move of 4" toward the target, not after 3"', () => {
  expect([run(4).dice, lost(run(4).t, 'B'), run(3).dice]).toEqual([2, 7, 1]);
});
it('gen.headlong-rush (2626): once during each activation', () => {
  const x = run(4);
  x.t.act('attack:0', 'B');
  // Of four dice, the second attack rolls one die and one for Multiple Attacks, and no more of them.
  expect([x.dice, x.t.left]).toEqual([2, 0]);
});

const top = (w: string, x: { ap?: number; say?: boolean; av?: number } = {}): Table => {
  const t = put(['AB......'], { A: hero(['gen.topple'], { ap: x.ap ?? 3 }, [w], [3, 0, 0, 0]), B: foe([], { av: x.av ?? 0 }) }).start('A');
  if (x.say !== false) t.say('Topple');
  return t.dice([12, 4], [12, 5]).act('attack:0', 'B');
};
it('gen.topple (2627): after a damaging two-handed STR attack, 1 AP makes that enemy Prone, if you wish', () => {
  const t = top('wpn.greataxe');
  expect([has(t, 'B', 'prone'), t.u('A').ap]).toEqual([true, 1]);
  const no = top('wpn.greataxe', { say: false });
  expect([has(no, 'B', 'prone'), no.u('A').ap]).toEqual([false, 2]);
});
it('gen.topple (2627): not without damage, without AP, or with a Versatile weapon', () => {
  expect(has(top('wpn.greataxe', { av: 30 }), 'B', 'prone')).toBe(false);
  expect(has(top('wpn.greataxe', { ap: 1 }), 'B', 'prone')).toBe(false);
  const t = put(['AB......'], { A: hero(['gen.topple']), B: foe() }).start('A').say('Topple').dice([8, 5]).act('attack:0', 'B');
  expect(offered(t, 'Topple')).toBe(0);
});

const spec = (pick: string, w: string, range = false): Table =>
  put([range ? 'A...B...' : 'AB......'], { A: hero(['gen.weapon-specialist'], { rec: { picks: { 'gen.weapon-specialist': pick } } }, [w]), B: foe() }).start('A');
const hit = (t: Table, sides: number, die = 3, mode = 'attack:0'): number => { const before = lost(t, 'B'); t.free().dice([sides, die], [sides, die]).act(mode, 'B'); return lost(t, 'B') - before; };
it('gen.weapon-specialist (2628): +2 on the first qualifying attack of each activation', () => {
  const t = spec('slashing', 'wpn.longsword');
  expect([hit(t, 8), hit(t, 8)]).toEqual([5, 3]);
  t.end().round().start('A');
  expect(hit(t, 8)).toBe(5);
});
it('gen.weapon-specialist (2628): each category takes only its own attacks', () => {
  expect([hit(spec('blunt', 'wpn.longsword'), 8), hit(spec('blunt', 'wpn.mace'), 6), hit(spec('piercing', 'wpn.dagger'), 4)]).toEqual([3, 5, 5]);
  expect([hit(spec('thrown', 'wpn.throwing-knives'), 4, 2), hit(spec('thrown', 'wpn.throwing-knives', true), 4, 2, 'attack:0:thrown'), hit(spec('thrown', 'wpn.dagger'), 4, 2)]).toEqual([4, 4, 2]);
  expect([hit(spec('ranged', 'wpn.shortbow', true), 6), hit(spec('ranged', 'wpn.longsword'), 8), hit(spec('slashing', 'wpn.shortbow', true), 6)]).toEqual([5, 3, 3]);
});
it('gen.weapon-specialist (2628): for a pair of Light weapons, each roll qualifies by its own weapon (R-155)', () => {
  const pair = (pick: string): number[] => {
    const t = put(['AB......'], { A: hero(['gen.weapon-specialist'], { rec: { picks: { 'gen.weapon-specialist': pick } } }, ['wpn.dagger', 'wpn.shortsword@off']), B: foe() }).start('A').dice([4, 2], [6, 3]).act('attack:0+1', 'B');
    return (t.evs('damage.roll') as unknown as { total: number }[]).map((r) => r.total);
  };
  // Dagger (piercing) shows 2 and Shortsword (slashing) 3. One of the two totals is then kept (3590).
  expect([pair('piercing'), pair('slashing'), pair('blunt')]).toEqual([[4, 3], [2, 5], [2, 3]]);
});
it('gen.weapon-specialist (2628): a Total Miss uses it up (R-155), and an attack outside your activation gets nothing', () => {
  const t = spec('slashing', 'wpn.longsword');
  expect([hit(t, 8, 1), hit(t, 8)]).toEqual([0, 3]);
  const off = spec('slashing', 'wpn.longsword');
  off.end().start('B').dice([8, 3]);
  effect(off, 'B', [{ op: 'attack', who: 'self', at: 'tgt', how: 'melee', free: true }], 'A');
  expect([off.left, lost(off, 'B')]).toEqual([0, 3]);
});

/* ------------------------------------------------ DEX */

it('gen.acrobatic (2632): Immune to Immobilized, climbs at 1" per 1", and Stands for 0 AP', () => {
  const t = put(['A.'], { A: hero(['gen.acrobatic']) });
  effect(t, 'A', [{ op: 'cond', to: 'tgt', c: 'immobilized' }]);
  expect(has(t, 'A', 'immobilized')).toBe(false);
  const up = put(['A.'], { A: hero(['gen.acrobatic'], { ap: 1, cond: { prone: true } }) }).start('A').act('stand');
  expect([up.u('A').ap, has(up, 'A', 'prone')]).toEqual([1, false]);
  expect(mods(t.s, 'climbFree', t.id('A')).map((m) => m.m.raw)).toEqual(['cheap']);
});
it('gen.fleet (2633): Speed is 2" more', () => {
  const t = put(['AC'], { A: hero(['gen.fleet']), C: hero() });
  expect(speed(t.s, t.u('A')) - speed(t.s, t.u('C'))).toBe(4);
});
it('gen.skirmisher (2636): after your weapon attack is a Critical Hit, Shift 2" for 1 AP', () => {
  const t = put(['AB......', '........'], { A: hero(['gen.skirmisher'], { ap: 3 }), B: foe() }).start('A').say('Skirmisher').dice([8, 8], [8, 3]).act('attack:0', 'B');
  expect([t.u('A').ap, offered(t, 'Skirmisher') > 0, t.asked.some((q) => q.title === 'Skirmisher: Shift up to 2"')]).toEqual([1, true, true]);
});
it('gen.skirmisher (2636): an attack that is no Critical Hit costs nothing', () => {
  const t = put(['AB......', '........'], { A: hero(['gen.skirmisher'], { ap: 3 }), B: foe() }).start('A').say('Skirmisher').dice([8, 4]).act('attack:0', 'B');
  expect(t.u('A').ap).toBe(2);
});
it('gen.tumble (2637): the Shift action goes 2" and through an enemy, but does not end in their space', () => {
  const at = (rules: string[], rows = 'A.......'): Table => put([rows, '########'], { A: hero(rules), ...(rows.includes('B') ? { B: foe() } : {}) }).start('A');
  expect(at(['gen.tumble']).shift(2, 0).u('A').sq).toBe(2);
  expect(() => at([]).shift(2, 0)).toThrow();
  expect(at(['gen.tumble'], 'AB......').shift(2, 0).u('A').sq).toBe(2);
  expect(() => at(['gen.tumble'], 'AB......').shift(1, 0)).toThrow();
});
it('gen.camouflage (2638): Hide distance 0" in Cover Terrain or Difficult Terrain', () => {
  const of = (tags: object, rules = ['gen.camouflage']): number => { const t = put(['A....B'], { A: hero(rules), B: foe() }).set((s) => { s.patches.push({ id: 960, cells: [0], ...tags } as never); s.terrKey = `tg${n++}`; }); return hideDistance(t.s, t.u('A'), t.u('B')); };
  expect([of({ type: 1 }), of({ addTags: TAG.difficult }), of({}), of({ type: 1 }, [])]).toEqual([0, 0, 2, 2]);
});
it('gen.camouflage (2638): once per activation, Shift 1" after a Move through Cover or Difficult Terrain', () => {
  const walk = (row: string): Table => put([row, '........'], { A: hero(['gen.camouflage'], { spd: 12 }), }).start('A').say('Camouflage', 'Camouflage').move(2, 0);
  const t = walk('Ad......');
  expect(offered(t, 'Camouflage')).toBe(1);
  // Back through the same Difficult Terrain: no second Shift in this activation.
  t.say('Camouflage').move(0, 0);
  expect([offered(t, 'Camouflage'), t.u('A').sq]).toEqual([1, 0]);
  expect(offered(walk('A.......'), 'Camouflage')).toBe(0);
  const shift = put(['Ac......'], { A: hero(['gen.camouflage']) }).start('A').shift(1, 0);
  expect(offered(shift, 'Camouflage')).toBe(0);
});
it('gen.marksman (2639): no Disadvantage from Cover within 12", for ranged weapon attacks, and farther it stays', () => {
  const hid = rule({ mods: [{ q: 'cover' }] });
  const at = (col: number, rules = ['gen.marksman']): string[] => { const t = put(['A' + '.'.repeat(col - 1) + 'B'], { A: hero(rules, {}, ['wpn.longbow']), B: foe([hid]) }).free().start('A').act('attack:0', 'B'); return rolls(t).dis; };
  expect([at(5), at(12), at(13), at(5, [])]).toEqual([[], [], ['Cover'], ['Cover']]);
});
const dodge = (w: string, row: string, die: number): Table => {
  const t = put(['.........', '.........', row, '.........', '.........'], { B: foe([], {}, [w]), A: hero(['gen.dodge-roll'], {}, ['wpn.longsword'], [0, 9, 0, 0]) }).start('B');
  t.stop = true;
  t.dice([die, 4], [20, 19]).act('attack:0', 'A');
  return t.answer(t.ask!.options.find((o) => o.label === 'Dodge')!.id);
};
it('gen.dodge-roll (2640): after a successful Dodge, Shift 2", or 3" when it was a melee weapon attack', () => {
  expect([dodge('wpn.longsword', 'BA.......', 8).ask?.title, dodge('wpn.shortbow', 'B...A....', 6).ask?.title]).toEqual(['Dodge Roll: Shift up to 3"', 'Dodge Roll: Shift up to 2"']);
});
it('gen.dodge-roll (2640): nothing after a Dodge that fails', () => {
  const t = put(['BA.......'], { B: foe(), A: hero(['gen.dodge-roll']) }).start('B').say('react.dodge').dice([8, 4], [20, 2]).act('attack:0', 'A');
  expect([offered(t, 'Stay'), lost(t, 'A')]).toEqual([0, 4]);
});

const amb = (rows: string[], rules = ['gen.surprise-attack']): Table => put(rows, { A: hero(rules, { spd: 12 }), B: foe() }).start('A');
it('gen.surprise-attack (2641): +2 against an enemy who had no LOS to you when your activation began, on every such attack', () => {
  const t = amb(['A.#...', '..#...', '..#...', '..B...']);
  expect(t.u('B').rules.some((r) => r.r === 'fx.general.saw')).toBe(false);
  t.move(1, 3).dice([8, 3], [8, 3], [8, 3]).act('attack:0', 'B');
  expect(lost(t, 'B')).toBe(5);
  t.act('attack:0', 'B');
  expect(lost(t, 'B')).toBe(10);
});
it('gen.surprise-attack (2641): nothing against an enemy who saw you, and it is judged anew each activation', () => {
  const t = amb(['AB....']).dice([8, 3]).act('attack:0', 'B');
  expect(lost(t, 'B')).toBe(3);
  expect(t.u('B').rules.some((r) => r.r === 'fx.general.saw')).toBe(true);
  t.end();
  expect(t.u('B').rules.some((r) => r.r === 'fx.general.saw')).toBe(false);
});

/* ------------------------------------------------ INT */

/** The same board, with a "yes" ready for every question that says "may". */
const glad: typeof put = (...x) => put(...x).say(...Array<string>(9).fill('yes'));
const test = (rules: string[], op: Record<string, unknown>, dice: [number, number][], x: Partial<ActSpec> = {}, rows = 'A.......', who: Record<string, Who> = {}): Table => {
  const k = kit([{ op: 'check', who: 'self', ...op }], x);
  // RC532 2713: "you may ignore the consequences of that failure". So it is asked, and answered here.
  return put([rows], { A: hero([...rules, k.r]), ...who }).start('A').say('yes', 'yes').dice(...dice).act(k.go);
};
const two = (rules: string[], op: Record<string, unknown>, x: Partial<ActSpec> = {}): number => 2 - test(rules, op, [[20, 9], [20, 9]], x).left;
it('gen.observant (2645): Spot Checks have Advantage, and nothing else does', () => {
  const t = put(['A...B...'], { A: hero(['gen.observant']), B: foe([], { cond: { hidden: true } }) }).start('A').dice([20, 3], [20, 4]).act('spot', 'B');
  expect(t.left).toBe(0);
  expect(two(['gen.observant'], { ab: 'INT' })).toBe(1);
  // Knowing where they stand (R-26) does not end Hidden or make them a legal target.
  const far = put(['A..B'], { A: hero(['gen.observant'], {}, ['wpn.shortbow']), B: foe() }).start('A');
  far.u('B').cond.push({ c: 'hidden', by: -1 });
  expect(far.no('attack:0', 'B')).toMatch(/Hidden/);
});
it('gen.field-scholar (2646): Advantage on INT Checks about objectives, Monsters, and hazards, and no others', () => {
  const s = ['gen.field-scholar'];
  expect([two(s, { ab: 'INT', about: 'objective' }), two(s, { ab: 'INT', about: 'monster' }), two(s, { ab: 'INT', about: 'hazard' })]).toEqual([2, 2, 2]);
  expect([two(s, { ab: 'INT' }), two(s, { ab: 'DEX', about: 'hazard' }), two(s, { ab: 'INT', about: 'lock' })]).toEqual([1, 1, 1]);
});

const BITE = 'nat:hire.guard.attack';
const crew = (rules: string[], col = 2, kind: 'hireling' | 'companion' = 'hireling'): Table =>
  put(['A' + '.'.repeat(col - 1) + 'HB'], { A: hero(rules), H: { hire: 'hire.guard' }, B: foe() }).set((s) => { const h = s.units[1]; (h.x ??= {}).own = s.units[0].id; h.kind = kind; });
it('gen.tutelage (2647): once per round, one more base die for your Hireling within 6", for the attack that you choose', () => {
  // RC532 2710: "you may have that Hireling roll one additional base damage die".
  const t = crew(['gen.tutelage']).start('H');
  const one = put(['.HB'], { H: { hire: 'hire.guard' }, B: foe() }).start('H').free().act(BITE, 'B');
  const base = rolls(one).dice.length;
  t.free().say('yes').act(BITE, 'B');
  expect([rolls(t).dice.length, offered(t, 'Tutelage')]).toEqual([base + 1, 1]);
  // The second attack of the activation has Disadvantage: of its dice only one is kept.
  t.act(BITE, 'B');
  expect((rolls(t).dice as unknown as { kept: boolean }[]).filter((d) => d.kept).length).toBe(base);
});
it('gen.tutelage (2647): not beyond 6", not for a Hireling of somebody else, and a companion is one (3256)', () => {
  // RC532 2710: "you may have that Hireling roll one additional base damage die". Where it does not hold, nothing asks.
  const base = rolls(put(['.HB'], { H: { hire: 'hire.guard' }, B: foe() }).start('H').free().act(BITE, 'B')).dice.length;
  const far = crew(['gen.tutelage'], 7).start('H').say('yes').free().act(BITE, 'B');
  expect(rolls(far).dice.length).toBe(base);
  expect(rolls(crew(['gen.tutelage'], 2, 'companion').start('H').say('yes').free().act(BITE, 'B')).dice.length).toBe(base + 1);
  const other = crew(['gen.tutelage']).set((s) => { s.units[1].x = {}; }).start('H').say('yes').free().act(BITE, 'B');
  expect(rolls(other).dice.length).toBe(base);
});
it('gen.tactician (2648): +1 on Initiative for the party, once however many have it, and not for the others', () => {
  const b = (a: string[], c: string[], side: 0 | 1 = 0): number => initBonus(put(['AC..B'], { A: hero(a), C: hero(c, { side: 0 }), B: foe() }).s, side).reduce((m, p) => m + p.n, 0);
  expect([b([], []), b(['gen.tactician'], []), b(['gen.tactician'], ['gen.tactician']), b(['gen.tactician'], [], 1)]).toEqual([0, 1, 1, 0]);
});
it('gen.knowledge (2649): +2 on Casting Checks for Tier 0 and Tier 1 Powers only', () => {
  const total = (p: string, rules: string[]): number => {
    const t = put(['A...B...'], { A: { plain: [0, 0, 0, 0], ap: 9, nrg: 9, lvl: 9, rules: [...rules, rule({ mods: [{ q: 'nrgMax', v: 9 }] })], rec: { powers: [p], cls: 'cls.wizard' } }, B: foe() }).start('A').dice([20, 10], [6, 3]).act(`power:${p}`, 'B');
    return lastCheck(t).total;
  };
  const by = (tier: number): string => db.powers.all.find((p) => p.trad === 'arcane' && p.tier === tier)!.id;
  for (const tier of [0, 1, 2]) power(by(tier), { target: [{ t: 'unit', who: 'enemy', range: 24 }], do: [{ op: 'damage', to: 'tgt', roll: '1d6', type: 'arcane' }] });
  expect([0, 1, 2].map((k) => total(by(k), ['gen.knowledge']) - total(by(k), []))).toEqual([2, 2, 0]);
});

const trapped = (rules: string[], about: string, die: number, rows = 'A.......'): Table =>
  test(rules, { ab: 'INT', tn: 20, about, fail: [{ op: 'lose', to: 'self', roll: '3' }] }, [[20, die]], { interact: true }, rows);
it('gen.savvy (2650): a failed Interact Check brings nothing, unless the die was a natural 1', () => {
  const s = ['gen.savvy'];
  expect([lost(trapped(s, 'trap', 2), 'A'), lost(trapped(s, 'lock', 2), 'A'), lost(trapped(s, 'trap', 1), 'A'), lost(trapped([], 'trap', 2), 'A')]).toEqual([0, 0, 3, 3]);
});
// RC532 2713: "you may ignore the consequences of that failure".
it('gen.savvy (2650): once per round, never an objective or a Treasure Chest, and not outside an Interact', () => {
  const s = ['gen.savvy'];
  expect([lost(trapped(s, 'objective', 2), 'A'), lost(trapped(s, 'chest', 2), 'A')]).toEqual([3, 3]);
  expect(lost(test(s, { ab: 'DEX', tn: 20, fail: [{ op: 'lose', to: 'self', roll: '3' }] }, [[20, 2]]), 'A')).toBe(3);
  const k = kit([{ op: 'check', who: 'self', ab: 'INT', tn: 20, about: 'trap', fail: [{ op: 'lose', to: 'self', roll: '3' }] }], { interact: true });
  const t = glad(['A...'], { A: hero([...s, k.r]) }).start('A').dice([20, 2], [20, 2]).act(k.go).act(k.go);
  expect(lost(t, 'A')).toBe(3);
});
it('gen.explorer (2651): allies within 6" gain +2 on Interact Checks, not yourself, not farther, not other Checks', () => {
  const total = (col: number, x: Partial<ActSpec> = { interact: true }): number => lastCheck(test([], { ab: 'INT' }, [[20, 9]], x, 'A' + '.'.repeat(col - 1) + 'C', { C: hero(['gen.explorer']) })).total;
  expect([total(6), total(7), total(3, {})]).toEqual([11, 9, 9]);
  expect(lastCheck(test(['gen.explorer'], { ab: 'INT' }, [[20, 9]], { interact: true })).total).toBe(9);
});

const assess = (rows: string[], say = true): Table => {
  const t = put(rows, { A: hero(['gen.combat-assessment']), C: hero(), B: foe() }).start('C');
  if (say) t.say('Combat Assessment');
  return t.dice([8, 3], [8, 3], [8, 3]).act('attack:0', 'B');
};
it('gen.combat-assessment (2652): once per round, 1 more damage for an ally within 6" and in LOS, for the attack that you choose', () => {
  // RC532 2715: "you may add 1 damage of that attack's primary damage type to that attack before mitigation".
  const t = assess(['ACB.....']);
  expect(lost(t, 'B')).toBe(4);
  t.act('attack:0', 'B');
  expect(lost(t, 'B')).toBe(7);
});
it('gen.combat-assessment (2652): not beyond 6", not out of LOS, not for yourself', () => {
  expect(lost(assess(['A......CB']), 'B')).toBe(3);
  expect(lost(assess(['A#CB', '....']), 'B')).toBe(3);
  const self = put(['AB'], { A: hero(['gen.combat-assessment']), B: foe() }).start('A').say('Combat Assessment').dice([8, 3]).act('attack:0', 'B');
  expect(offered(self, 'Combat Assessment')).toBe(0);
});

const mind = (x: { nrg?: number; cost?: number } = {}): Table => put(['A...B...'], { A: { plain: [0, 0, 0, 0], ap: 3, nrg: x.nrg ?? 9, lvl: 9, rules: ['gen.sharp-mind', rule({ mods: [{ q: 'nrgMax', v: 9 }] })], rec: { powers: [BOLT, HEAVYPOW], cls: 'cls.wizard' } }, B: foe() }).start('A');
const FOCUS = 'ability:gen.sharp-mind#act.focus';
it('gen.sharp-mind (2653): for 1 NRG, the next Power of this activation costs 1 less AP, once per activation', () => {
  power(HEAVYPOW, { target: [{ t: 'unit', who: 'enemy', range: 24 }], do: [{ op: 'damage', to: 'tgt', roll: '1d6', type: 'fire' }] });
  const base = mind().dice([20, 15], [6, 3]).act(`power:${HEAVYPOW}`, 'B'), ap = 3 - base.u('A').ap;
  const t = mind().act(FOCUS);
  expect([t.u('A').ap, t.u('A').nrg]).toEqual([3, mind().u('A').nrg - 1]);
  t.dice([20, 15], [6, 3]).act(`power:${HEAVYPOW}`, 'B');
  expect(3 - t.u('A').ap).toBe(Math.max(1, ap - 1));
  expect(t.no(FOCUS)).toBeTruthy();
});
it('gen.sharp-mind (2653): the discount is gone after the next Power, even one of 1 AP (R-161), and never below 1 AP', () => {
  const t = mind().act(FOCUS).dice([20, 15], [6, 3]).act(`power:${BOLT}`, 'B');
  expect(t.u('A').ap).toBe(2);
  expect(mods(t.s, 'costAp', t.id('A'), { e: { kind: 'power' } })).toEqual([]);
});
it('gen.channel-energy (2654): 2 AP restores 2 NRG up to Max NRG, once per round', () => {
  const at = (less: number): Table => put(['A.'], { A: { plain: [0, 0, 0, 0], ap: 9, rules: ['gen.channel-energy', rule({ mods: [{ q: 'nrgMax', v: 9 }] })], rec: { cls: 'cls.wizard' } } }).set((s) => { s.units[0].nrgMax = 9 - maxNrg(s, s.units[0]) + s.units[0].nrgMax; s.units[0].nrg = 9 - less; }).start('A').act('ability:gen.channel-energy#act.channel');
  expect([at(5).u('A').nrg, at(1).u('A').nrg, at(5).u('A').ap]).toEqual([6, 9, 7]);
  const t = at(5);
  expect(t.no('ability:gen.channel-energy#act.channel')).toBeTruthy();
});

/* ------------------------------------------------ SPI */

it('gen.conviction (2658): for 1 AP, a base damage die that shows 1 is rolled again, and the new result is used', () => {
  const t = put(['AB......'], { A: hero(['gen.conviction'], { ap: 3 }), B: foe() }).start('A').say('Conviction').dice([8, 1], [8, 5]).act('attack:0', 'B');
  expect([lost(t, 'B'), t.u('A').ap, t.left]).toEqual([5, 1, 0]);
  const again = put(['AB......'], { A: hero(['gen.conviction'], { ap: 3 }), B: foe() }).start('A').say('Conviction').dice([8, 1], [8, 1]).act('attack:0', 'B');
  expect([lost(again, 'B'), again.left]).toEqual([0, 0]);
});
it('gen.conviction (2658): without a 1 nothing is paid', () => {
  const t = put(['AB......'], { A: hero(['gen.conviction'], { ap: 3 }), B: foe() }).start('A').say('Conviction').dice([8, 4]).act('attack:0', 'B');
  expect([lost(t, 'B'), t.u('A').ap]).toEqual([4, 2]);
});
it('gen.courageous (2659): Immune to Frightened', () => {
  const t = put(['A.'], { A: hero(['gen.courageous']) });
  effect(t, 'A', [{ op: 'cond', to: 'tgt', c: 'frightened' }]);
  expect(has(t, 'A', 'frightened')).toBe(false);
});
it('gen.courageous (2659): once per round, +1" for that activation to an ally who starts within 6", the one that you choose', () => {
  // RC532 2722: "you may give that ally +1" Speed during that activation".
  const at = (col: number, say = true): Table => { const t = put(['A' + '.'.repeat(col - 1) + 'CD'], { A: hero(['gen.courageous']), C: hero(), D: hero() }); if (say) t.say('Courageous'); return t.start('C'); };
  const base = speed(at(7).s, at(7).u('C'));
  const t = at(3);
  expect(speed(t.s, t.u('C')) - base).toBe(2);
  t.end();
  expect(speed(t.s, t.u('C'))).toBe(base);
  t.start('D');
  expect(speed(t.s, t.u('D'))).toBe(base);
  expect([speed(at(6).s, at(6).u('C')) - base, speed(at(3, false).s, at(3, false).u('C')) - base]).toEqual([2, 0]);
});
it('gen.guiding-presence (2660): allies within 6" gain +1 on SPI Checks, not yourself, not farther, not other abilities', () => {
  const total = (col: number, ab = 'SPI'): number => lastCheck(test([], { ab }, [[20, 9]], {}, 'A' + '.'.repeat(col - 1) + 'C', { C: hero(['gen.guiding-presence']) })).total;
  expect([total(6), total(7), total(3, 'INT')]).toEqual([10, 9, 9]);
  expect(lastCheck(test(['gen.guiding-presence'], { ab: 'SPI' }, [[20, 9]])).total).toBe(9);
});
it('gen.inner-light (2661): a Light of Aura 3", and 3 more Max HP', () => {
  const t = put(['AC'], { A: hero(['gen.inner-light']), C: hero() });
  expect(maxHp(t.s, t.u('A')) - maxHp(t.s, t.u('C'))).toBe(3);
  expect(mods(t.s, 'light', t.id('A')).length).toBe(1);
});
const spirit = (dice: [number, number][], x: { say?: boolean; ab?: string; afraid?: boolean } = {}): Table => {
  const k = kit([{ op: 'check', who: 'self', ab: x.ab ?? 'SPI' }]);
  const t = put(['A.......'], { A: hero(['gen.indomitable-spirit', k.r], x.afraid ? { cond: { frightened: true } } : {}) }).start('A');
  if (x.say !== false) t.say('Indomitable', 'Indomitable');
  return t.dice(...dice).act(k.go);
};
it('gen.indomitable-spirit (2662): a failed SPI Check may be rerolled, and a success ends Frightened', () => {
  const t = spirit([[20, 2], [20, 18]], { afraid: true });
  expect([t.left, lastCheck(t).ok, has(t, 'A', 'frightened')]).toEqual([0, true, false]);
  const bad = spirit([[20, 2], [20, 3]], { afraid: true });
  expect([bad.left, lastCheck(bad).ok, has(bad, 'A', 'frightened')]).toEqual([0, false, true]);
});
it('gen.indomitable-spirit (2662): a choice, once per round, only SPI, and a later success without it keeps Frightened', () => {
  expect(spirit([[20, 2]], { say: false }).left).toBe(0);
  expect(offered(spirit([[20, 2]], { ab: 'INT' }), 'Indomitable')).toBe(0);
  expect(offered(spirit([[20, 18]]), 'Indomitable')).toBe(0);
  const t = spirit([[20, 2], [20, 3]], { afraid: true });
  const k = kit([{ op: 'check', who: 'self', ab: 'SPI' }]);
  t.set((s) => { s.units[0].rules.push({ r: k.r, id: s.nextId++, own: -1 }); }).dice([20, 18]).act(k.go);
  expect(has(t, 'A', 'frightened')).toBe(true);
});

const resisted = (op: Record<string, unknown>, x: { col?: number; who?: string; say?: boolean } = {}): Table => {
  power(BOLT, { target: [{ t: 'unit', who: 'enemy', range: 24 }], do: [{ op: 'damage', to: 'tgt', roll: '1d6', type: 'arcane' }, op as Op] });
  const col = x.col ?? 6;
  const t = put(['B...C' + '.'.repeat(col - 1) + 'A'], { B: { plain: [0, 0, 0, 0], side: 1, ap: 9, nrg: 9, lvl: 9, rules: [rule({ mods: [{ q: 'nrgMax', v: 9 }] })], rec: { powers: [BOLT], cls: 'cls.wizard' } }, C: hero(), A: hero(['gen.resist-power'], { nrg: 5, rec: { cls: 'cls.wizard' } }, ['wpn.longsword']) }, {}).set((s) => { s.units[2].nrgMax = 9; s.units[2].nrg = 5; });
  t.start('B');
  if (x.say !== false) t.say('Resist Power', x.who ?? 'C');
  return t.dice([20, 15], [6, 4]).act(`power:${BOLT}`, x.who ?? 'C');
};
it('gen.resist-power (2663): the chosen one ignores conditions and forced movement of the Power, and takes its damage', () => {
  const t = resisted({ op: 'cond', to: 'tgt', c: 'prone' });
  expect([has(t, 'C', 'prone'), lost(t, 'C'), t.u('A').ap, t.u('A').nrg]).toEqual([false, 4, 8, 2]);
  const push = resisted({ op: 'push', to: 'tgt', d: 2 });
  expect([push.u('C').sq, lost(push, 'C')]).toEqual([4, 4]);
});
it('gen.resist-power (2663): only within 6", and only a Power that could impose a condition or forced movement', () => {
  expect(offered(resisted({ op: 'cond', to: 'tgt', c: 'prone' }, { col: 7, say: false }), 'Resist Power')).toBe(0);
  expect(offered(resisted({ op: 'note', text: 'x' }, { say: false }), 'Resist Power')).toBe(0);
});
it('gen.stoicism (2664): Advantage against Frightened, to resist or remove it', () => {
  const c = (op: object): number => two(['gen.stoicism'], { ab: 'SPI', ...op });
  expect([c({ fail: [{ op: 'cond', to: 'self', c: 'frightened' }] }), c({ pass: [{ op: 'uncond', to: 'self', c: 'frightened' }] }), c({ fail: [{ op: 'cond', to: 'self', c: 'prone' }] })]).toEqual([2, 2, 1]);
});
it('gen.stoicism (2664): the first psychic damage of a round is 2 less, and no other type', () => {
  const t = put(['A.'], { A: hero(['gen.stoicism']) });
  const hurt = (type: string): number => { const before = lost(t, 'A'); effect(t, 'A', [{ op: 'damage', to: 'tgt', roll: '5', type }]); return lost(t, 'A') - before; };
  expect([hurt('fire'), hurt('psychic'), hurt('psychic')]).toEqual([5, 3, 5]);
  t.round();
  expect(hurt('psychic')).toBe(3);
});
const stand = (rows: string[], say = true): Table => {
  const t = put(rows, { B: foe([], {}, ['wpn.shortbow']), C: hero(), A: hero(['gen.intercessor']) }).start('B');
  if (say) t.say('Intercessor');
  return t.dice([6, 5]).act('attack:0', 'C');
};
it('gen.intercessor (2665): take the attack of an ally within 2" instead, for 2 less damage', () => {
  const t = stand(['B...C.', '.....A']);
  expect([lost(t, 'C'), lost(t, 'A'), t.u('A').ap]).toEqual([0, 3, 8]);
});
it('gen.intercessor (2665): not beyond 2", nor for an attacker that you cannot see', () => {
  expect(offered(stand(['B...C..A']), 'Intercessor')).toBe(0);
  expect(offered(stand(['B...C.', '.###..', '...A..']), 'Intercessor')).toBe(0);
});
const inspire = (): Table => {
  const t = put(['A.C.B...', '........'], { A: hero(['gen.inspiration'], { ap: 3 }), C: hero([], { ap: 0 }), B: foe() }).start('A');
  t.stop = true;
  return t.act('ability:gen.inspiration#act.inspire', 'C');
};
it('gen.inspiration (2666): an ally within 6" may Shift 2" and then make a melee weapon attack for 0 AP', () => {
  const t = inspire();
  expect([t.ask?.title, t.u('A').ap]).toEqual(['Inspiration: Shift up to 2"', 1]);
  const still = put(['A.CB....'], { A: hero(['gen.inspiration'], { ap: 3 }), C: hero([], { ap: 0 }), B: foe() }).start('A');
  still.stop = true;
  still.act('ability:gen.inspiration#act.inspire', 'C').answer('no');
  const swing = still.ask!.options.find((o) => o.label.includes('Longsword'))!;
  still.dice([8, 5]).answer(swing.id);
  still.stop = false;
  still.answer('no');
  expect([lost(still, 'B'), still.u('C').ap, still.u('A').ap]).toEqual([5, 0, 1]);
});
it('gen.inspiration (2666): both are a choice, and an ally beyond 6" cannot be chosen', () => {
  const t = put(['A.CB....'], { A: hero(['gen.inspiration'], { ap: 3 }), C: hero([], { ap: 0 }), B: foe() }).start('A');
  t.stop = true;
  t.act('ability:gen.inspiration#act.inspire', 'C').answer('no').answer('no');
  expect([lost(t, 'B'), t.u('C').sq]).toEqual([0, 2]);
  expect(put(['A......C'], { A: hero(['gen.inspiration']), C: hero() }).start('A').no('ability:gen.inspiration#act.inspire', 'C')).toBeTruthy();
});
it('gen.beast-keeper (2667): your Hirelings and Animal Companions have +1 AV within 6", nobody else', () => {
  const av = (col: number, kind: 'hireling' | 'companion', mine = true): number => {
    const t = put(['A' + '.'.repeat(col - 1) + 'H'], { A: hero(['gen.beast-keeper']), H: { hire: 'hire.guard' } }).set((s) => { const h = s.units[1]; h.kind = kind; h.x = mine ? { own: s.units[0].id } : {}; });
    return mods(t.s, 'av', t.id('H')).reduce((m, x) => m + Number(x.m.v ? 1 : 0), 0);
  };
  expect([av(6, 'hireling'), av(6, 'companion'), av(7, 'hireling'), av(3, 'hireling', false)]).toEqual([1, 1, 0, 0]);
  const me = put(['A'], { A: hero(['gen.beast-keeper']) });
  expect(mods(me.s, 'av', me.id('A'))).toEqual([]);
});
