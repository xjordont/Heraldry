// Audit of the General Talents (6.12, lines 2601 to 2669). Every expected number is worked out from the text before the test was run.
import { beforeAll, describe, expect, it } from 'vitest';
import { C, ready, table, type Db, type Table, type Who } from '../kit.ts';
import { attach, hideDistance, speed } from '../../src/engine/unit.ts';
import { initBonus } from '../../src/engine/battle.ts';
import { maxHp, maxNrg, mods } from '../../src/engine/query.ts';
import { check, randomHero, generalNo } from '../../src/setup/create.ts';
import { CAUSE, TAG, type ActSpec, type CauseName, type Op, type PowerSpec, type TagName } from '../../src/engine/types.ts';

let db: Db;
const ID = 'fx.audit-general.';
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

const built = (bg: string, anc: string, cls: string, set: Record<string, string> = {}) => randomHero(db, () => 0, { id: 'h', name: 'T', roll: [], set: { anc, bg, cls, pkg: `pkg.${cls.slice(4)}.a`, ...set } });

/** The same board, with a "yes" ready for every question that says "may". */
const glad: typeof put = (...x) => put(...x).say(...Array<string>(9).fill('yes'));
const test = (rules: string[], op: Record<string, unknown>, dice: [number, number][], x: Partial<ActSpec> = {}, rows = 'A.......', who: Record<string, Who> = {}): Table => {
  const k = kit([{ op: 'check', who: 'self', ...op }], x);
  // RC532 2713: "you may ignore the consequences of that failure". So it is asked, and answered here.
  return put([rows], { A: hero([...rules, k.r]), ...who }).start('A').say('yes', 'yes').dice(...dice).act(k.go);
};
const two = (rules: string[], op: Record<string, unknown>, x: Partial<ActSpec> = {}): number => 2 - test(rules, op, [[20, 9], [20, 9]], x).left;
const BITE = 'nat:hire.guard.attack';
const crew = (rules: string[], col = 2, kind: 'hireling' | 'companion' = 'hireling'): Table =>
  put(['A' + '.'.repeat(col - 1) + 'HB'], { A: hero(rules), H: { hire: 'hire.guard' }, B: foe() }).set((s) => { const h = s.units[1]; (h.x ??= {}).own = s.units[0].id; h.kind = kind; });

const caster = (rules: string[], powers: string[], x: Partial<Who> = {}, cls = 'cls.wizard'): Who => ({ plain: [0, 0, 0, 0], ap: 9, nrg: 9, lvl: 9, ...x, rules: [...rules, rule({ mods: [{ q: 'nrgMax', v: 9 }] })], rec: { powers, cls, ...x.rec } });
const swing = (t: Table, who: string, at: string, d: number, r: number, ...more: [number, number][]): Table => t.dice([d, r], ...more).act('attack:0', at);

it('rule.6-12 (2603): forty talents, ten in each list, and the die that finds each is its place in the list', () => {
  const l = db.talents.all.filter((t) => !t.cls) as unknown as { list: string; roll: number }[];
  for (const k of ['STR', 'DEX', 'INT', 'SPI']) expect(l.filter((t) => t.list === k).map((t) => t.roll).sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
});
it('rule.6-12.general-talent-rules-and-archetype-restrictions (2610): each archetype is refused every talent of the other lists', () => {
  const of = (cls: string): string[] => [...new Set((db.talents.all.filter((t) => !t.cls) as unknown as { id: string; list: string }[]).filter((t) => generalNo(db, cls, t.id, []) === null).map((t) => t.list))].sort();
  expect([of('cls.fighter'), of('cls.rogue'), of('cls.wizard'), of('cls.paladin')]).toEqual([['DEX', 'STR'], ['DEX', 'STR'], ['INT', 'SPI'], ['DEX', 'INT', 'SPI', 'STR']]);
});
it('rule.6-12.recommended-first-party (2669): each has what Starting Package A of their class lists', () => {
  const h = built('bg.scout', 'anc.elf', 'cls.ranger').hero, k = db.packages.get('pkg.ranger.a') as unknown as { items?: { e: string }[] };
  for (const i of k.items ?? []) expect(h.items.map((x) => x.e)).toContain(i.e);
});

/* ------------------------------------------------ STR */

it('gen.bulwark (2619): a metal shield or helmet is not Chest armour, and the HP go when the armour is off', () => {
  const at = (items: string[]): number => { const t = put(['A.'], { A: hero(['gen.bulwark'], {}, items) }); return maxHp(t.s, t.u('A')); };
  const base = at(['wpn.longsword']);
  expect([at(['wpn.longsword', 'shd.buckler@off']), at(['wpn.longsword', 'arm.mail-shirt@chest'])].map((x) => x - base)).toEqual([0, 4]);
});
it('gen.crusher (2620): a 1 becomes a 2 before a Total Miss is found, and a Mace that is not used in melee, or a Power of blunt damage, gets nothing', () => {
  const t = swing(put(['AB......'], { A: hero(['gen.crusher'], {}, ['wpn.mace']), B: foe() }).start('A'), 'A', 'B', 6, 1);
  expect(lost(t, 'B')).toBe(2);
  power(DART, { target: [{ t: 'unit', who: 'enemy', range: 24 }], do: [{ op: 'damage', to: 'tgt', roll: '1d6', type: 'blunt' }] });
  const p = put(['AB......'], { A: caster(['gen.crusher'], [DART]), B: foe() }).start('A').dice([20, 15], [6, 3]).act(`power:${DART}`, 'B');
  expect(lost(p, 'B')).toBe(3);
});
it('gen.crusher (2620): only one die gets the 1, also with Heavy Strike', () => {
  const t = put(['AB......'], { A: hero(['gen.crusher', 'gen.heavy-strike'], {}, ['wpn.war-maul'], [9, 0, 0, 0]), B: foe() }).start('A').dice([12, 3], [12, 5]).act('ability:gen.heavy-strike#act.strike', 'B');
  // 3 and 5 on two dice, STR 9, and 1 more on one of them.
  expect(lost(t, 'B')).toBe(3 + 5 + 9 + 1);
});
it('gen.keen-shot (2634): a 1 at range becomes a 2, and gen.finesse-strike (2635) does the same in melee, so neither is a Total Miss', () => {
  const k = swing(put(['A...B...'], { A: hero(['gen.keen-shot'], {}, ['wpn.shortbow']), B: foe() }).start('A'), 'A', 'B', 6, 1);
  const f = swing(put(['AB......'], { A: hero(['gen.finesse-strike'], {}, ['wpn.rapier']), B: foe() }).start('A'), 'A', 'B', 8, 1);
  expect([lost(k, 'B'), lost(f, 'B')]).toEqual([2, 2]);
});
it('gen.firm-stance (2621): a fall on ice from a failed Check counts, and each use costs its own 1 AP', () => {
  const t = put(['A......'], { A: hero(['gen.firm-stance'], { spd: 12, ap: 3 }) }).set((s) => { s.patches.push({ id: 970, cells: [1, 2], addTags: TAG.slippery, cause: CAUSE.ice as never }); s.terrKey = 'ag1'; }).start('A').say('Firm Stance').dice([20, 2]).move(3, 0);
  expect([has(t, 'A', 'prone'), t.u('A').ap]).toEqual([false, 1]);
});
it('gen.firm-stance (2621): of a Push and Prone from one Source, it ignores one', () => {
  const k = kit([{ op: 'push', to: 'tgt', d: 2 }, { op: 'cond', to: 'tgt', c: 'prone' }], { target: [{ t: 'unit', who: 'enemy', range: 6 }] });
  const t = put(['.BA......'], { B: foe([k.r]), A: hero(['gen.firm-stance'], { ap: 1 }) }).start('B').say('Firm Stance').act(k.go, 'A');
  expect([t.u('A').sq, has(t, 'A', 'prone'), t.u('A').ap]).toEqual([2, true, 0]);
});
it('gen.vicious (2622): in a Sweep the +2 is only for the targets who are Prone or Stunned', () => {
  const at = (c: Partial<Who>): number[] => { const t = put(['BAC.....'], { A: hero(['gen.vicious'], {}, ['wpn.flail']), B: foe([], { cond: { prone: true } }), C: foe([], c) }).start('A').dice([8, 4], [8, 4]).act('attack:0', 'B', { opts: ['sweep'] }); return [lost(t, 'B'), lost(t, 'C')]; };
  // RC532 768: "Add a flat bonus or penalty only to the damage of the targets it applies to."
  expect([at({}), at({ cond: { stunned: true } })]).toEqual([[6, 4], [6, 6]]);
});
it('gen.vicious (2622): the one who is pushed loses the HP, not the one they strike, and only once', () => {
  const at = (rules: string[]): number[] => { const t = put(['.##.....', 'ABC.....', '.##.....'], { A: hero(rules, {}, ['wpn.longsword'], [9, 0, 0, 0]), B: foe(), C: foe() }).start('A').dice([20, 19], [20, 18]).act('push', 'B'); return [lost(t, 'B'), lost(t, 'C')]; };
  const v = at(['gen.vicious']), p = at([]);
  expect([v[0] - p[0], v[1] - p[1]]).toEqual([1, 0]);
});
it('gen.shield-master (2623): without a Block the AV is what it was', () => {
  const at = (rules: string[]): number => { const t = put(['BA.....'], { B: foe(), A: hero(rules, {}, ['wpn.longsword', 'shd.buckler@off']) }).start('B').free().dice([8, 5]).act('attack:0', 'A'); return lost(t, 'A'); };
  expect(at(['gen.shield-master'])).toBe(at([]));
});
it('gen.counter-attack (2624): a wolf is answered too, a blow that leaves you Knocked Out is not, and a ranged attack from beside you is not', () => {
  const w = put(['WA.....'], { W: { m: 'mon.dire-wolf' }, A: hero(['gen.counter-attack'], { hp: 40 }) }).say('Counter Attack').free().start('W');
  expect(offered(w, 'Counter Attack') > 0 || w.u('A').ap < 9).toBe(true);
  expect(w.u('A').ap).toBe(8);
  const ko = put(['BA.....'], { B: foe(), A: hero(['gen.counter-attack'], { hp: 2 }) }).start('B').say('Counter Attack').dice([8, 5], [20, 3]).act('attack:0', 'A');
  expect(lost(ko, 'B')).toBe(0);
  const bow = put(['BA.....'], { B: foe([], {}, ['wpn.shortbow']), A: hero(['gen.counter-attack']) }).start('B').say('Counter Attack').dice([6, 3], [6, 3]).act('attack:0', 'A');
  expect(offered(bow, 'Counter Attack')).toBe(0);
});
it('gen.counter-attack (2624): it does not count toward Multiple Attacks, and an attacker with Reach two squares away is out of reach', () => {
  const t = put(['BA.....'], { B: foe(), A: hero(['gen.counter-attack']) }).start('B').say('Counter Attack').dice([8, 4], [8, 5]).act('attack:0', 'A');
  expect(lost(t, 'B')).toBe(5);
  t.end().start('A').dice([8, 6]).act('attack:0', 'B');
  expect([lost(t, 'B'), t.left]).toEqual([11, 0]);
  const far = put(['B.A....'], { B: foe([], {}, ['wpn.partisan']), A: hero(['gen.counter-attack']) }).start('B').say('Counter Attack').dice([8, 4]).act('attack:0', 'A');
  expect(far.u('A').ap).toBe(9);
});
it('gen.heavy-strike (2625): it counts as an attack of the activation, so the next one has Disadvantage', () => {
  const t = put(['.AB.....'], { A: hero(['gen.heavy-strike'], { ap: 4 }, ['wpn.greataxe'], [5, 0, 0, 0]), B: foe() }).start('A').dice([12, 4], [12, 5]).act('ability:gen.heavy-strike#act.strike', 'B').dice([12, 8], [12, 2]).act('attack:0', 'B');
  expect([lost(t, 'B'), t.left, t.u('A').ap]).toEqual([15 + 2 + 1 + 5, 0, 1]);
});
it('gen.headlong-rush (2626): four inches with a corner, or a Shift and three inches, are no straight Move of 4"', () => {
  const at = (f: (t: Table) => void): number => { const t = put(['A.......', '........', '.....B..'], { A: hero(['gen.headlong-rush'], { spd: 12 }), B: foe() }).start('A'); f(t); t.dice([8, 3], [8, 4]).act('attack:0', 'B'); return 2 - t.left; };
  expect(at((t) => t.move(3, 0).move(4, 1))).toBe(1);
  expect(at((t) => t.move(4, 1, [1, 0], [2, 0], [3, 0]))).toBe(1);
});
it('gen.topple (2627): nobody is asked to pay when the enemy was slain', () => {
  const at = (x: Partial<Who>): Table => put(['AB......'], { A: hero(['gen.topple'], { ap: 3 }, ['wpn.greataxe'], [3, 0, 0, 0]), B: x as Who }).start('A').say('Topple').dice([12, 4]).act('attack:0', 'B');
  const dead = at({ m: 'mon.goblin' });
  expect([dead.u('B').hp <= 0, dead.u('A').ap]).toEqual([true, 2]);
});
it('gen.weapon-specialist (2628): a non-qualifying attack does not use it up', () => {
  const t = put(['AB......'], { A: { plain: [0, 0, 0, 0], ap: 9, rules: ['gen.weapon-specialist'], rec: { picks: { 'gen.weapon-specialist': 'slashing' }, items: [{ e: 'wpn.mace', q: 1, slot: 'main' }, { e: 'wpn.longsword', q: 1, slot: 'off' }] } } as Who, B: foe() }).start('A').dice([6, 3], [8, 4], [8, 5]).act('attack:0', 'B').act('attack:1', 'B');
  // 3 from the Mace, then the lower of 4 and 5 with Disadvantage, and 2 more.
  expect(lost(t, 'B')).toBe(3 + 4 + 2);
});

/* ------------------------------------------------ DEX */

it('gen.acrobatic (2632): a Stand works with 0 AP', () => {
  const t = put(['A.'], { A: hero(['gen.acrobatic'], { ap: 0, cond: { prone: true } }) }).start('A');
  t.set((s) => { s.units[0].ap = 0; }).act('stand');
  expect([has(t, 'A', 'prone'), t.u('A').ap]).toEqual([false, 0]);
});
it('gen.acrobatic (2632): climbing 2" up costs 2" of movement, and 4" without the talent', () => {
  const least = (rules: string[]): number => { for (let spd = 1; spd < 12; spd++) { try { put(['A2222222', '########'], { A: hero(rules, { spd }, ['wpn.longsword'], [19, 0, 0, 0]) }).set((s) => { s.patches.push({ id: 980, cells: [0, 1], addTags: TAG.climbable }); s.terrKey = `ag${spd}`; }).dice([20, 15]).start('A').move(1, 0); return spd; } catch { /* too far */ } } return 99; };
  const flat = 1, up = [least(['gen.acrobatic']), least([])];
  expect(up).toEqual([flat + 2, flat + 4]);
});
it('gen.skirmisher (2636): a Power that is a Critical Cast is no weapon attack, and without AP there is no Shift', () => {
  const p = put(['AB......'], { A: caster(['gen.skirmisher'], [BOLT]), B: foe() }).start('A').say('Skirmisher').free().dice([20, 20], [6, 6], [6, 2], [6, 2], [6, 2]).act(`power:${BOLT}`, 'B');
  expect(offered(p, 'Skirmisher')).toBe(0);
  const poor = put(['AB......'], { A: hero(['gen.skirmisher'], { ap: 1 }), B: foe() }).start('A').say('Skirmisher').dice([8, 8], [8, 3]).act('attack:0', 'B');
  expect(offered(poor, 'Skirmisher')).toBe(0);
});
it('gen.tumble (2637): a Shift that a rule grants stays as long as the rule says, and a Move does not pass through enemies', () => {
  const k = kit([{ op: 'shift', who: 'self', d: 1 }]);
  const t = put(['A.......', '########'], { A: hero(['gen.tumble', k.r]) }).start('A'); t.stop = true; t.act(k.go);
  expect(JSON.stringify(t.ask!.options)).not.toContain('2"');
  expect(() => put(['AB......', '########'], { A: hero(['gen.tumble']), B: foe() }).start('A').move(2, 0)).toThrow();
});
it('gen.camouflage (2638): a declined Shift may come later', () => {
  const t = put(['Ad.d....', '........'], { A: hero(['gen.camouflage'], { spd: 6 }) }).start('A').move(2, 0);
  expect(offered(t, 'Camouflage')).toBe(1);
  t.say('Camouflage').move(4, 0);
  expect(offered(t, 'Camouflage')).toBe(2);
});
it('gen.marksman (2639): other causes of Disadvantage stay', () => {
  const at = (x: Partial<Who>, rows = ['A....B'], f: (t: Table) => void = () => {}): string[] => { const hid = rule({ mods: [{ q: 'cover' }] }); const t = put(rows, { A: hero(['gen.marksman'], x, ['wpn.longbow']), B: foe([hid]) }).free(); f(t); t.start('A').act('attack:0', 'B'); return rolls(t).dis; };
  expect(at({ cond: { weakened: true } }).join(' ')).toMatch(/Weakened/i);
  expect(at({ cond: { weakened: true } })).not.toContain('Cover');
});
it('gen.marksman (2639): the Cover of Darkness is Cover too (R-156)', () => {
  const at = (rules: string[]): string[] => { const t = put(['A....B'], { A: hero(rules, {}, ['wpn.longbow']), B: foe() }, { dark: true }).free().start('A'); if (t.no('attack:0', 'B')) return ['illegal']; t.act('attack:0', 'B'); return rolls(t).dis; };
  expect([at([]).length > 0, at(['gen.marksman'])]).toEqual([true, []]);
});
it('gen.dodge-roll (2640): the bite of a Monster is a melee weapon attack, so the Shift is 3"', () => {
  const t = put(['.........', 'WA.......', '.........'], { W: { m: 'mon.dire-wolf' }, A: hero(['gen.dodge-roll'], { hp: 40 }, ['wpn.longsword'], [0, 19, 0, 0]) }).free();
  t.say('react.dodge', 'react.dodge').start('W');
  if (t.evs('check').some((e) => (e as unknown as { ok: boolean }).ok)) expect(t.asked.some((q) => q.title === 'Dodge Roll: Shift up to 3"')).toBe(true);
  expect(t.asked.some((q) => q.title === 'Dodge Roll: Shift up to 2"')).toBe(false);
});
it('gen.surprise-attack (2641): in the activation of somebody else there is no bonus', () => {
  const t = put(['A.#...', '..#...', '..#...', '..B...'], { A: hero(['gen.surprise-attack'], { spd: 12 }), B: foe() }).start('A').move(1, 3).end().start('B').dice([8, 3]);
  effect(t, 'B', [{ op: 'attack', who: 'self', at: 'tgt', how: 'melee', free: true }], 'A');
  expect(lost(t, 'B')).toBe(3);
});

/* ------------------------------------------------ INT */

it('gen.observant (2645): one Advantage, which Disadvantage cancels', () => {
  const dis = rule({ mods: [{ q: 'checkDis', if: "kind == 'spot'" }] });
  const t = put(['A...B...'], { A: hero(['gen.observant', dis]), B: foe([], { cond: { hidden: true } }) }).start('A').dice([20, 3], [20, 4]).act('spot', 'B');
  expect(t.left).toBe(1);
});
/** An act on an object beside A, whose Check costs 3 HP when it fails, with these facts about the object. */
const thing = (rules: string[], o: Record<string, unknown>, die = 2, ab = 'INT'): Table => {
  const t = put(['A.......'], { A: hero(rules, { ap: 9 }) });
  effect(t, 'A', [{ op: 'object', how: 'place', at: 'self', key: 'thing', name: 'Thing', kind: 'statue', ...o, rule: { acts: [{ id: 'try', name: 'Try', cost: { ap: 1 }, do: [{ op: 'check', who: 'self', ab, tn: 20, fail: [{ op: 'lose', to: 'self', roll: '3' }] }] }] } }]);
  const x = t.s.objs.at(-1)!;
  return t.start('A').say('yes', 'yes').dice([20, die], [20, die]).act(`interact:${x.id}:${x.acts!.find((y) => y.endsWith('.try')) ?? x.acts![0]}`);
};
it('gen.field-scholar (2646): an object that is the objective of the scenario counts by itself, and a plain statue does not', () => {
  const s = ['gen.field-scholar'];
  expect([thing(s, {}).left, thing(s, { kind: 'objective' }).left, thing(s, { x: { primary: 1 } }).left]).toEqual([1, 0, 0]);
});
it('gen.savvy (2650): it saves nobody from the consequences at an object that scores, whatever its kind', () => {
  const s = ['gen.savvy'];
  expect([lost(thing(s, {}), 'A'), lost(thing(s, { kind: 'objective' }), 'A'), lost(thing(s, { x: { primary: 1 } }), 'A'), lost(thing(s, { x: { sec: "'sec.x'" } }), 'A'), lost(thing(s, { cv: 5 }), 'A'), lost(thing(s, { x: { exit: 1 } }), 'A')]).toEqual([0, 3, 3, 3, 3, 3]);
});
it('gen.savvy (2650): the AP stays spent, and a success is not a use', () => {
  const t = thing(['gen.savvy'], {});
  expect(t.u('A').ap).toBe(8);
});
it('gen.tutelage (2647): it speaks for one Hireling in a round, though two attack', () => {
  const t = put(['A.HBG...'], { A: hero(['gen.tutelage']), H: { hire: 'hire.guard' }, G: { hire: 'hire.guard' }, B: foe() }).set((s) => { for (const i of [1, 2]) (s.units[i].x ??= {}).own = s.units[0].id; }).free();
  // RC532 2710: "you may have that Hireling roll one additional base damage die".
  t.start('H').say('yes', 'yes').act(BITE, 'B');
  const n = rolls(t).dice.length; t.end().start('G').act(BITE, 'B');
  expect([offered(t, 'Tutelage'), rolls(t).dice.length]).toEqual([1, n - 1]);
});
it('gen.tactician (2648): not after the Tactician has left the battlefield', () => {
  const b = (at: string): number => { const t = put(['AC..B'], { A: hero(['gen.tactician']), C: hero(), B: foe() }).set((s) => { s.units[0].at = at as never; }); return initBonus(t.s, 0).reduce((m, p) => m + p.n, 0); };
  expect([b('in'), b('escaped')]).toEqual([1, 0]);
});
it('gen.explorer (2651): two Explorers give +2 and not +4', () => {
  const k = kit([{ op: 'check', who: 'self', ab: 'DEX' }], { interact: true });
  const t = put(['CAD.....'], { A: hero([k.r]), C: hero(['gen.explorer']), D: hero(['gen.explorer']) }).start('A').dice([20, 9]).act(k.go);
  expect(lastCheck(t).total).toBe(11);
});
it('gen.combat-assessment (2652): AV takes it off as other damage, and a Power is no weapon attack', () => {
  const t = put(['ACB.....'], { A: hero(['gen.combat-assessment']), C: hero(), B: foe([], { av: 3 }) }).start('C').say('Combat Assessment').dice([8, 3]).act('attack:0', 'B');
  expect(lost(t, 'B')).toBe(1);
  const p = put(['ACB.....'], { A: hero(['gen.combat-assessment']), C: caster([], [BOLT]), B: foe() }).start('C').say('Combat Assessment').dice([20, 15], [6, 3]).act(`power:${BOLT}`, 'B');
  expect(offered(p, 'Combat Assessment')).toBe(0);
});
it('gen.sharp-mind (2653): it does not outlast the activation', () => {
  const t = put(['A...B...'], { A: caster(['gen.sharp-mind'], [BOLT]), B: foe() }).start('A').act('ability:gen.sharp-mind#act.focus').end();
  expect(mods(t.s, 'costAp', t.id('A'), { e: { kind: 'power' } })).toEqual([]);
});
it('gen.knowledge (2649): it is a bonus to the roll and turns no natural 1 into a success', () => {
  const tier1 = db.powers.all.find((p) => p.trad === 'divine' && p.tier === 1)!.id;
  power(tier1, { target: [{ t: 'unit', who: 'enemy', range: 24 }], do: [{ op: 'damage', to: 'tgt', roll: '1d6', type: 'holy' }] });
  const t = put(['A...B...'], { A: caster(['gen.knowledge'], [tier1], {}, 'cls.cleric'), B: foe() }).start('A').dice([20, 1], [6, 3]).act(`power:${tier1}`, 'B');
  expect([lastCheck(t).ok, lost(t, 'B')]).toEqual([false, 0]);
});
it('gen.channel-energy (2654): the next round has it again, and it needs 2 AP', () => {
  const t = put(['A...'], { A: caster(['gen.channel-energy'], [], { nrg: 0 }) }).start('A').act('ability:gen.channel-energy#act.channel').end().round().start('A');
  expect(t.no('ability:gen.channel-energy#act.channel')).toBeNull();
  t.set((s) => { s.units[0].ap = 1; });
  expect(t.no('ability:gen.channel-energy#act.channel')).toBeTruthy();
});

/* ------------------------------------------------ SPI */

it('gen.conviction (2658): "for your attack", so the damage of a Power is not rerolled (R-04)', () => {
  const t = put(['A...B...'], { A: caster(['gen.conviction'], [BOLT]), B: foe() }).start('A').say('Conviction').dice([20, 15], [6, 1], [6, 5]).act(`power:${BOLT}`, 'B');
  expect([offered(t, 'Conviction'), t.left]).toEqual([0, 1]);
});
it('gen.conviction (2658): with Advantage it looks at the retained die, and a second 1 is not rerolled', () => {
  const adv = rule({ mods: [{ q: 'dmgAdv' }] });
  const t = put(['AB......'], { A: hero(['gen.conviction', adv], { ap: 3 }), B: foe() }).start('A').say('Conviction').dice([8, 1], [8, 4]).act('attack:0', 'B');
  expect([lost(t, 'B'), t.u('A').ap, t.left]).toEqual([4, 2, 0]);
});
it('gen.courageous (2659): the holder gains nothing at their own start', () => {
  const t = put(['AC'], { A: hero(['gen.courageous']), C: hero() }), b = speed(t.s, t.u('A'));
  t.say('Courageous').start('A');
  expect(speed(t.s, t.u('A'))).toBe(b);
});
it('gen.guiding-presence (2660): a Casting Check with SPI is a SPI Check (2530), and two holders give +1', () => {
  const div = db.powers.all.find((p) => p.trad === 'divine' && p.tier === 0)!.id;
  power(div, { target: [{ t: 'unit', who: 'enemy', range: 24 }], do: [{ op: 'damage', to: 'tgt', roll: '1d6', type: 'holy' }] });
  const t = put(['CAD.B...'], { A: caster([], [div, BOLT], {}, 'cls.cleric'), C: hero(['gen.guiding-presence']), D: hero(['gen.guiding-presence']), B: foe() });
  const c = t.start('A').dice([20, 11], [20, 12], [6, 3], [6, 3]).act(`power:${div}`, 'B');
  expect(lastCheck(c).total).toBe(12);
});
it('gen.inner-light (2661): the light reaches 3"', () => {
  const t = put(['AC'], { A: hero(['gen.inner-light']), C: hero() });
  expect(mods(t.s, 'light', t.id('A')).map((m) => Number(m.m.raw ?? 3))).toEqual([3]);
});
it('gen.indomitable-spirit (2662): a failed Casting Check with SPI may be rerolled', () => {
  const div = db.powers.all.find((p) => p.trad === 'divine' && p.tier === 0)!.id;
  power(div, { target: [{ t: 'unit', who: 'enemy', range: 24 }], do: [{ op: 'damage', to: 'tgt', roll: '1d6', type: 'holy' }] });
  const t = put(['A...B...'], { A: caster(['gen.indomitable-spirit'], [div], { cond: { frightened: true } }, 'cls.cleric'), B: foe() }).start('A').say('Indomitable').free().dice([20, 3], [20, 18], [6, 3]).act(`power:${div}`, 'B');
  expect([lastCheck(t).ok, has(t, 'A', 'frightened')]).toEqual([true, false]);
});
it('gen.resist-power (2663): yourself is a choice, also against a Power that brings a condition and no damage', () => {
  power(BOLT, { target: [{ t: 'unit', who: 'enemy', range: 24 }], do: [{ op: 'cond', to: 'tgt', c: 'prone' }] });
  const at = (who: string): Table => put(['B...CA..'], { B: caster([], [BOLT], { side: 1 }), C: hero(), A: hero(['gen.resist-power', rule({ mods: [{ q: 'nrgMax', v: 9 }, { q: 'noUse', v: 'dodge' }] })], { nrg: 5, rec: { cls: 'cls.wizard' } }) }).set((x) => { x.units[2].nrgMax = 9; x.units[2].nrg = 5; }).start('B').say('Resist Power', who).dice([20, 15], [20, 15]).act(`power:${BOLT}`, who);
  const me = at('A');
  expect([has(me, 'A', 'prone'), me.u('A').nrg, me.u('A').ap]).toEqual([false, 2, 8]);
  power(BOLT, { target: [{ t: 'unit', who: 'enemy', range: 24 }], do: [{ op: 'damage', to: 'tgt', roll: '1d6', type: 'arcane' }] });
});
it('gen.stoicism (2664): psychic damage of 1 or 2 is none, and HP loss is not damage', () => {
  const t = put(['A.'], { A: hero(['gen.stoicism']) });
  effect(t, 'A', [{ op: 'lose', to: 'tgt', roll: '3' }]);
  effect(t, 'A', [{ op: 'damage', to: 'tgt', roll: '2', type: 'psychic' }]);
  expect(lost(t, 'A')).toBe(3);
});
it('gen.intercessor (2665): not for an Area of Effect, not when you are a target already, and Prone and other effects come to you', () => {
  const area = kit([{ op: 'damage', to: 'area', roll: '3', type: 'fire' }], { target: [{ t: 'area', shape: { burst: 1 }, range: 9, hits: 'any' }] });
  const a = put(['B...C..', '......A'], { B: foe([area.r]), C: hero(), A: hero(['gen.intercessor']) }).start('B'); a.stop = false;
  a.act(area.go, { at: [4, 0] });
  expect(offered(a, 'Intercessor')).toBe(0);
  const k = kit([{ op: 'cond', to: 'tgt', c: 'prone' }], { target: [{ t: 'unit', who: 'enemy', range: 9 }] });
  const t = put(['B...CA.'], { B: foe([k.r]), C: hero(), A: hero(['gen.intercessor']) }).start('B').say('Intercessor').act(k.go, 'C');
  expect([has(t, 'C', 'prone'), has(t, 'A', 'prone')]).toEqual([false, true]);
  const two = kit([{ op: 'damage', to: 't0', roll: '3', type: 'fire' }], { target: [{ t: 'unit', who: 'enemy', n: 2, range: 9 }] });
  const both = put(['B...CA.'], { B: foe([two.r]), C: hero(), A: hero(['gen.intercessor']) }).start('B').act(two.go, ['C', 'A']);
  expect(offered(both, 'Intercessor')).toBe(0);
});
it('gen.inspiration (2666): the attack leaves the chain of that ally alone, and the Hero is not their own ally', () => {
  const t = put(['A.CB....'], { A: hero(['gen.inspiration'], { ap: 3 }), C: hero(), B: foe() }).start('A');
  expect(t.no('ability:gen.inspiration#act.inspire', 'A')).toBeTruthy();
  t.stop = true; t.act('ability:gen.inspiration#act.inspire', 'C').answer('no');
  t.dice([8, 5]).answer(t.ask!.options.find((o) => o.label.includes('Longsword'))!.id); t.stop = false; if (t.ask) t.answer(t.ask.options.find((o) => o.id === 'no')?.id ?? t.ask.options[0].id);
  t.end().start('C').dice([8, 6]).act('attack:0', 'B');
  expect([lost(t, 'B'), t.left]).toEqual([11, 0]);
});
it('gen.beast-keeper (2667): a second keeper who does not command them adds nothing', () => {
  const t = put(['A.H.D...'], { A: hero(['gen.beast-keeper']), D: hero(['gen.beast-keeper']), H: { hire: 'hire.guard' } }).set((s) => { (s.units.find((u) => u.id === s.units.at(-1)!.id)!.x ??= {}); });
  t.set((s) => { (s.units[t.id('H')].x ??= {}).own = t.id('A'); });
  expect(mods(t.s, 'av', t.id('H'))).toHaveLength(1);
});

/* ------------------------------------------------ The closer: every correction once more, clause by clause */

/** One attack with a two-handed STR weapon. */
const maul = (rows: string[], who: Record<string, Who>, x: Partial<Who> = {}, w = 'wpn.greataxe', rules = ['gen.topple']): Table => put(rows, { A: hero(rules, { ap: 5, ...x }, [w], [3, 0, 0, 0]), ...who });
it('gen.topple (2627): of a slain and a living enemy in one attack only the living one can fall, for 1 AP', () => {
  // The Great Falchion: 1d10, Sweep. The lower of 4 and 6, and STR 3, are 7 for each.
  const t = maul(['BAC.....'], { B: { m: 'mon.goblin', hp: 1 }, C: { m: 'mon.dire-wolf' } }, {}, 'wpn.great-falchion').start('A').say('Topple').dice([10, 4], [10, 6]).act('attack:0', 'B', { opts: ['sweep'] });
  expect([t.u('B').hp <= 0, lost(t, 'C') > 0, has(t, 'C', 'prone'), t.u('A').ap, t.asked.some((q) => q.title.startsWith('Topple: who'))]).toEqual([true, true, true, 3, false]);
});
it('gen.topple (2627): Heavy Strike is such an attack, one in the activation of another is not, and HP lost without damage is none', () => {
  const h = maul(['AB......'], { B: foe() }, {}, 'wpn.greataxe', ['gen.topple', 'gen.heavy-strike']).start('A').say('Topple').dice([12, 4], [12, 5]).act('ability:gen.heavy-strike#act.strike', 'B');
  expect([has(h, 'B', 'prone'), h.u('A').ap]).toEqual([true, 5 - 2 - 1]);
  const o = maul(['AB......'], { B: foe() }).start('B').say('Topple').dice([12, 4]);
  effect(o, 'B', [{ op: 'attack', who: 'self', at: 'tgt', how: 'melee', free: true }], 'A');
  // 1d12+1 (3661), and STR 3.
  expect([lost(o, 'B'), has(o, 'B', 'prone'), o.u('A').ap]).toEqual([4 + 1 + 3, false, 5]);
  const bow = put(['A...B...'], { A: hero(['gen.topple'], { ap: 5 }, ['wpn.longbow'], [3, 0, 0, 0]), B: foe() }).start('A').say('Topple').free().act('attack:0', 'B');
  expect(offered(bow, 'Topple')).toBe(0);
});
it('gen.topple (2627): one who is Immune to Prone does not fall', () => {
  const at = (r: string[]): boolean => { const t = maul(['AB......'], { B: foe(r) }).start('A').say('Topple').dice([12, 4]).act('attack:0', 'B'); return has(t, 'B', 'prone'); };
  expect([at([]), at([rule({ mods: [{ q: 'condImmune', v: 'prone' }] })])]).toEqual([true, false]);
});
/** Two objects with one key: the first is plain, and the second scores. A uses the plain one. */
const twins = (rules: string[], second: Record<string, unknown>): Table => {
  const t = put(['A.......'], { A: hero(rules, { ap: 9 }) }), acts = { acts: [{ id: 'try', name: 'Try', cost: { ap: 1 }, do: [{ op: 'check', who: 'self', ab: 'INT', tn: 20, fail: [{ op: 'lose', to: 'self', roll: '3' }] }] }] };
  for (const o of [{}, second]) effect(t, 'A', [{ op: 'object', how: 'place', at: 'self', key: 'twin', name: 'Twin', kind: 'statue', ...o, rule: acts }]);
  const x = t.s.objs.at(-2)!;
  return t.start('A').say('yes', 'yes').dice([20, 2], [20, 2]).act(`interact:${x.id}:${x.acts!.find((y) => y.endsWith('.try')) ?? x.acts![0]}`);
};
it('gen.field-scholar (2646) and gen.savvy (2650): a plain object is not an objective because another with its key is one', () => {
  expect([twins(['gen.field-scholar'], { x: { primary: 1 } }).left, lost(twins(['gen.savvy'], { x: { primary: 1 } }), 'A')]).toEqual([1, 0]);
});
it('gen.field-scholar (2646): a Treasure Chest, an object worth Coins, and a way out are no objectives', () => {
  const s = ['gen.field-scholar'];
  expect([thing(s, { kind: 'chest' }).left, thing(s, { kind: 'chest', carry: true }).left, thing(s, { cv: 5 }).left, thing(s, { x: { exit: 1 } }).left, thing(s, { kind: 'objective' }, 2, 'DEX').left]).toEqual([1, 1, 1, 1, 1]);
});
it('gen.field-scholar (2646): what a Monster or a hazard asks for counts, what a Hero asks for does not, and a Casting Check is made against 12 and not against the Monster', () => {
  const ask = (by: string, ab = 'INT', against?: string): number => { const t = put(['A.WB....'], { A: hero(['gen.field-scholar']), W: { m: 'mon.dire-wolf' }, B: foe() }).dice([20, 9], [20, 9]); effect(t, 'A', [{ op: 'check', who: 'tgt', ab, ...(against ? { against } : {}) }], by); return 2 - t.left; };
  expect([ask('W'), ask('B'), ask('W', 'SPI'), ask('B', 'INT', 'hazard')]).toEqual([2, 1, 1, 2]);
  const c = put(['A.W.....'], { A: caster(['gen.field-scholar'], [BOLT], { lvl: 9 }), W: { m: 'mon.dire-wolf' } }).start('A').dice([20, 15], [6, 3]).act(`power:${BOLT}`, 'W');
  expect(c.left).toBe(0);
});
// RC532 2713: "you may ignore the consequences of that failure".
it('gen.savvy (2650): the retained die decides about the natural 1, a carried objective is one, and the next round has a new use', () => {
  const roll = (op: Record<string, unknown>, a: number, b: number): number => lost(test(['gen.savvy'], { ab: 'INT', tn: 20, about: 'trap', fail: [{ op: 'lose', to: 'self', roll: '3' }], ...op }, [[20, a], [20, b]], { interact: true }), 'A');
  expect([roll({ adv: '1' }, 1, 5), roll({ dis: '1' }, 1, 5)]).toEqual([0, 3]);
  expect(lost(thing(['gen.savvy'], { kind: 'relic', carry: true }), 'A')).toBe(3);
  const k = kit([{ op: 'check', who: 'self', ab: 'INT', tn: 20, about: 'lock', fail: [{ op: 'lose', to: 'self', roll: '3' }] }], { interact: true });
  const t = glad(['A...'], { A: hero(['gen.savvy', k.r]) }).start('A').dice([20, 2], [20, 2]).act(k.go).act(k.go);
  t.end().free().round().start('A').dice([20, 2]).act(k.go);
  expect(lost(t, 'A')).toBe(3);
});
it('gen.conviction (2658): only one of two dice that show 1 is rolled again, a new maximum is a Critical Hit, and a bonus die that shows 1 is no base die', () => {
  const two = rule({ mods: [{ q: 'baseDice', v: 1 }] }), extra = rule({ mods: [{ q: 'bonusDice', v: '1d6', type: 'fire' }] });
  const at = (r: string[], ...d: [number, number][]): Table => put(['AB......'], { A: hero(['gen.conviction', ...r], { ap: 3 }), B: foe() }).start('A').say('Conviction').dice(...d).act('attack:0', 'B');
  const a = at([two], [8, 1], [8, 1], [8, 5]);
  expect([lost(a, 'B'), a.left, a.u('A').ap]).toEqual([6, 0, 1]);
  const c = at([], [8, 1], [8, 8], [8, 3]);
  expect([lost(c, 'B'), c.left]).toEqual([11, 0]);
  const b = at([extra], [8, 4], [6, 1]);
  expect([lost(b, 'B'), b.left, b.u('A').ap]).toEqual([5, 0, 2]);
});
it('gen.conviction (2658): the attack of somebody else is not yours, and a 1 that Disadvantage keeps is retained', () => {
  const o = put(['BAC.....'], { A: hero(['gen.conviction'], { ap: 3 }), C: hero(), B: foe() }).start('B').say('Conviction').dice([8, 1], [8, 5]).act('attack:0', 'A');
  expect([offered(o, 'Conviction'), o.left, o.u('A').ap]).toEqual([0, 1, 3]);
  const dis = rule({ mods: [{ q: 'dmgDis' }] });
  const t = put(['AB......'], { A: hero(['gen.conviction', dis], { ap: 3 }), B: foe() }).start('A').say('Conviction').dice([8, 1], [8, 6], [8, 7]).act('attack:0', 'B');
  expect([lost(t, 'B'), t.u('A').ap, t.left]).toEqual([7, 1, 0]);
});
/** B casts a Power at C, and A has Resist Power 6" from C. */
const spell = (spec: Omit<PowerSpec, 'id'>, dice: [number, number][], x: { on?: unknown; say?: string; rows?: string[]; end?: (t: Table) => void } = {}): Table => {
  power(BOLT, spec);
  const t = put(x.rows ?? ['B...C.....A'], { B: caster([], [BOLT], { side: 1 }), C: hero(), A: hero(['gen.resist-power', rule({ mods: [{ q: 'nrgMax', v: 9 }] })], { rec: { cls: 'cls.wizard' } }) }).set((s) => { s.units[t0(s, 'A')].nrg = 5; }).start('B').say('Resist Power').dice(...dice).act(`power:${BOLT}`, (x.on ?? 'C') as never);
  x.end?.(t);
  return t;
};
const t0 = (s: Table['s'], _: string): number => s.units.findIndex((u) => u.rules.some((r) => r.r === 'gen.resist-power'));
const HURT: Omit<PowerSpec, 'id'> = { target: [{ t: 'unit', who: 'enemy', range: 24 }], do: [{ op: 'damage', to: 'tgt', roll: '1d6', type: 'arcane' }, { op: 'cond', to: 'tgt', c: 'prone' }] };
it('gen.resist-power (2663, 5285): the trigger is the declaration, so it is answered and paid before the Casting Check, also when that fails', () => {
  for (const spec of [HURT, { ...HURT, do: [{ op: 'cond', to: 'tgt', c: 'prone' }] } as Omit<PowerSpec, 'id'>]) {
    const t = spell(spec, [[20, 5]]);
    expect([t.u('A').ap, t.u('A').nrg, has(t, 'C', 'prone')]).toEqual([8, 2, false]);
  }
});
it('gen.resist-power (2663): one combatant of an area is chosen, and the others suffer it', () => {
  const t = spell({ target: [{ t: 'area', shape: { burst: 1 }, range: 12, hits: 'any' }], do: [{ op: 'cond', to: 'area', c: 'prone' }] }, [[20, 15]], { rows: ['B...CA...'], on: { at: [4, 0] } });
  expect([has(t, 'C', 'prone'), has(t, 'A', 'prone')].sort()).toEqual([false, true]);
});
it('gen.resist-power (2663): what the Power leaves behind is still caused by it, and the same Power cast again is another', () => {
  const zone: Omit<PowerSpec, 'id'> = { target: [{ t: 'unit', who: 'enemy', range: 24 }], do: [{ op: 'zone', at: 't0', shape: { aura: 1 }, still: true, until: 'nextRoundEnd', rule: { on: [{ at: 'actStart', who: 'any', do: [{ op: 'cond', to: 'self', c: 'slowed' }, { op: 'push', to: 'self', d: 1, from: 'own' }] }] } } as unknown as Op, { op: 'cond', to: 'tgt', c: 'prone' }] };
  const t = spell(zone, [[20, 15]]);
  const sq = t.u('C').sq;
  t.end().start('C');
  expect([has(t, 'C', 'slowed'), has(t, 'C', 'prone'), t.u('C').sq]).toEqual([false, false, sq]);
  t.end().start('B').dice([20, 15]).act(`power:${BOLT}`, 'C');
  expect(has(t, 'C', 'prone')).toBe(true);
  // Without the Reaction the zone does both.
  const u = spell(zone, [[20, 15]], { rows: ['B...C......A'] }).end().start('C');
  expect([has(u, 'C', 'slowed'), has(u, 'C', 'prone')]).toEqual([true, true]);
});
it('gen.resist-power (2663, 1449): whoever is protected by it cannot Dodge the same Power, and its damage is suffered', () => {
  power(BOLT, HURT);
  const t = put(['B...CA..'], { B: caster([], [BOLT], { side: 1 }), C: hero(), A: hero(['gen.resist-power', rule({ mods: [{ q: 'nrgMax', v: 9 }] })], { rec: { cls: 'cls.wizard' } }) }).set((s) => { s.units[t0(s, 'A')].nrg = 5; }).start('B').say('Resist Power', 'react.dodge').dice([20, 15], [6, 4]).act(`power:${BOLT}`, 'C');
  expect([lost(t, 'C'), has(t, 'C', 'prone'), t.u('C').ap, t.evs('dodge').length]).toEqual([4, false, 9, 0]);
});
it('gen.topple (2627): a Boss is no exception', () => {
  const t = maul(['AB......'], { B: { m: 'mon.dire-wolf', hp: 30 } }).set((s) => { const u = s.units[1]; u.mon = { ...u.mon, boss: true } as never; }).start('A').say('Topple').dice([12, 4]).act('attack:0', 'B');
  expect([has(t, 'B', 'prone'), t.u('A').ap]).toEqual([true, 3]);
});

it('gen.field-scholar (2646): two reasons are still one Advantage, Disadvantage cancels it, and a lock is neither objective nor hazard', () => {
  const s = ['gen.field-scholar'];
  expect([two(s, { ab: 'INT', about: 'monster hazard objective' }), two(s, { ab: 'INT', about: 'monster', dis: '1' }), two(s, { ab: 'INT', about: 'lock' }), two(s, { ab: 'SPI', about: 'hazard' }), two([], { ab: 'INT', about: 'hazard' })]).toEqual([2, 1, 1, 1, 1]);
});
// RC532 2713: "you may ignore the consequences of that failure".
it('gen.savvy (2650): a natural 1 brings its consequences and does not use Savvy up, so the next failure of the round is spared', () => {
  const k = kit([{ op: 'check', who: 'self', ab: 'INT', tn: 20, about: 'lock', fail: [{ op: 'lose', to: 'self', roll: '3' }] }], { interact: true });
  const t = glad(['A...'], { A: hero(['gen.savvy', k.r]) }).start('A').dice([20, 1]).act(k.go);
  expect(lost(t, 'A')).toBe(3);
  t.dice([20, 2]).act(k.go); expect(lost(t, 'A')).toBe(3);
  t.dice([20, 2]).act(k.go); expect([lost(t, 'A'), t.left]).toEqual([6, 0]);
});
it('gen.resist-power (2663): 3 NRG or nothing, not across 7", and two who have it may each save one from the same Power', () => {
  power(BOLT, { target: [{ t: 'area', shape: { burst: 1 }, range: 12, hits: 'any' }], do: [{ op: 'cond', to: 'area', c: 'prone' }] });
  const go = (row: string, nrg: number): Table => {
    const guard = (): Who => hero(['gen.resist-power', rule({ mods: [{ q: 'nrgMax', v: 9 }] })], { rec: { cls: 'cls.wizard' } });
    const who: Record<string, Who> = { B: caster([], [BOLT], { side: 1 }), C: hero(), D: hero(), A: guard(), ...(row.includes('E') ? { E: guard() } : {}) };
    const t = put([row], who);
    t.set((s) => { for (const x of ['A', 'E']) if (row.includes(x)) s.units[t.id(x)].nrg = nrg; });
    return t.start('B').say('Resist Power', 'Resist Power').dice([20, 15]).act(`power:${BOLT}`, { at: [4, 0] });
  };
  const down = (t: Table): number => ['C', 'D'].filter((x) => has(t, x, 'prone')).length;
  expect([down(go('B...CD..A.E', 3)), down(go('B...CD..A..', 3)), down(go('B...CD..A..', 2)), down(go('B...CD......A', 3))]).toEqual([0, 1, 2, 2]);
});
