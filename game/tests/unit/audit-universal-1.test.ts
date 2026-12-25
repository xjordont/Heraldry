// Audit: the likeliest misreading of each ability.
import { beforeAll, describe, expect, it } from 'vitest';
import { C } from '../../src/engine/content.ts';
import { D, setDb, type ActorProfile } from '../../src/engine/data.ts';
import { ctx } from '../../src/engine/flow.ts';
import { terrKeyOf } from '../../src/engine/geom.ts';
import { unseen, view } from '../../src/engine/space.ts';
import { stand } from '../../src/engine/setup.ts';
import { TAG } from '../../src/engine/types.ts';
import type { AiNote, CondName, DmgType, NatAttack, Op, RuleSpec } from '../../src/engine/types.ts';
import { addCond } from '../../src/engine/unit.ts';
import { legal, ready, type Db, table, type Table, type TableOpts, type Who } from '../kit.ts';

const NAT: Record<string, NatAttack> = {}, MON: Record<string, ActorProfile> = {};
/** A bare Monster with a Bite of 1d8, 40 HP, and Speed 4", so that nothing but the ability counts. */
const mon = (id: string, x: Partial<ActorProfile> = {}): void => { MON[`fx.un.${id}`] = { id: `fx.un.${id}`, name: id, kind: 'monster', hp: 40, av: 0, spd: 4, lvl: 3, cv: 3, sz: 1, ap: 2, ab: null, tags: ['living'], rules: [], nat: ['fx.un.bite'], ...x } as ActorProfile; };
const nat = (id: string, x: Partial<NatAttack> = {}): void => { NAT[`fx.un.${id.toLowerCase()}`] = { id: `fx.un.${id.toLowerCase()}`, name: id, kind: x.range ? 'ranged' : 'melee', reach: x.range ? 0 : 1, dmg: [{ roll: '1d8', type: 'piercing' }], ...x } as NatAttack; };
const rule = (id: string, r: RuleSpec): string => { const k = `fx.un.${id}`; C.rules.delete(k); C.addRule(k, k, { name: id, ...r }); return k; };
type Rules = NonNullable<Who['rules']>;
/** The bare Monster with these abilities: `with_('sa.fearless')`, `with_('sa.burrow', 3)`. */
const with_ = (r: string, x?: number, more: Partial<Who> = {}): Who => ({ m: 'wolf', rules: [x === undefined ? r : { r, v: { x } }] as Rules, ...more });
const hero = (x: Partial<Who> = {}): Who => ({ plain: [0, 0, 0, 0], hp: 40, ...x });
const armed = (e: string, x: Partial<Who> = {}, qual?: string[]): Partial<Who> => ({ ap: 3, plain: [3, 3, 0, 0], rec: { items: [{ e, q: 1, ...(qual ? { qual } : {}) }] }, ...x });
const field = (rows: string[], m: Record<string, string | Who> = {}, h: Record<string, Partial<Who>> = {}, o: Partial<TableOpts> = {}): Table => {
  const who: Record<string, Who> = {}, id = (k: string): string => (k.includes('.') ? k : `fx.un.${k}`);
  for (const ch of new Set(rows.join('').replace(/[^A-Z]/g, ''))) { const k = m[ch]; who[ch] = k === undefined ? hero(h[ch]) : typeof k === 'string' ? { m: id(k) } : { ...k, m: id(k.m!) }; }
  return table({ rows, who, ...o });
};
/** One row between walls, so that there is no way round. */
const lane = (row: string): string[] => ['#'.repeat(24), row.padEnd(24, '#'), '#'.repeat(24)];
let n = 0;
const ops = (t: Table, by: string, l: Op[], tgt = by): Table => { const k = `fx.un.p${n++}`, u = t.id(by); C.addProg(`${k}#do`, k, l); return t.run((g) => { g.push('prog', { c: ctx({ self: u, tgt: t.id(tgt), by: u, own: u, ent: k, rec: 1 }), ps: [{ p: `${k}#do`, i: 0 }] }); }); };
/** What so much damage of a type, from no attack, takes from somebody without AV. */
const hurt = (t: Table, who: string, type: DmgType, k = 9): number => { const was = t.u(who).hp; const x = ops(t, 'A', [{ op: 'damage', to: 'tgt', roll: String(k), type, ignoreAv: true }], who); return was - x.u(who).hp; };
const has = (t: Table, who: string, c: CondName): boolean => t.u(who).cond.some((x) => x.c === c);
const takes = (t: Table, who: string, l: readonly CondName[]): CondName[] => l.filter((c) => { t.run((g) => { addCond(g, g.s.units[t.id(who)], c, c === 'poisoned' ? { d: 4 } : {}); }); return has(t, who, c); });
const notes = (t: Table): AiNote[] => t.last.filter((e) => e.t === 'ai') as unknown as AiNote[];
const attacks = (t: Table): string[] => t.last.filter((e) => e.t === 'attack' && !e.reflex).map((e) => `${e.name}>${(e.tg as number[]).map((x) => t.u(x).name).join()}`);
/** How many base dice the last damage roll had: 2 with Advantage or Disadvantage. */
const rolled = (t: Table): { n: number; dis: boolean; adv: boolean } => { const e = t.evs('damage.roll').at(-1) as unknown as { dice: { k: string }[]; dis?: string[]; adv?: string[] }; return { n: e.dice.filter((d) => d.k === 'base').length, dis: !!e.dis?.length, adv: !!e.adv?.length }; };
const at = (t: Table, who: string): [number, number] => { const u = t.u(who); return [u.sq % t.s.map.w, Math.floor(u.sq / t.s.map.w)]; };
/** The cost in inches of the cheapest legal way to a square, or null. */
const way = (t: Table, who: string, mode: 'walk' | 'burrow' | 'swim' | 'fly', x: number, y = 1): number | null => { const p = legal.path(t.s, t.id(who), mode as 'walk', t.sq(x, y)) as { cost: number } | null; return p ? p.cost / 2 : null; };
const put = (t: Table, who: string, x: number, y = 1): Table => t.set((s) => { stand(s, s.units[t.id(who)], t.sq(x, y)); });
/** LOS, Cover, and whether they are seen in spite of Hidden and Invisible. */
const see = (t: Table, a = 'W', b = 'A'): [boolean, boolean, boolean] => { const v = view(t.s, t.u(a), t.u(b)); return [v.ok, v.cover, unseen(t.s, t.u(a), t.u(b)) === null]; };
/** Gives squares a terrain tag. */
const tag = (t: Table, k: number, ...l: [number, number][]): Table => t.set((s) => { s.patches.push({ id: s.nextId++, cells: l.map(([x, y]) => t.sq(x, y)), addTags: k } as never); s.terrKey = terrKeyOf(s); });
const NEG = ['poisoned', 'bleeding', 'frightened', 'weakened', 'sleeping', 'slowed', 'stunned', 'silenced'] as const;
const PLAIN = 'fx.un.wolf';
/** The reactions that are offered while a Monster acts. */
const offered = (t: Table, who: string): string => { t.stop = true; t.start(who); const l: string[] = []; for (let i = 0; i < 8 && t.ask && t.ask.title !== 'idle'; i++) { l.push(...t.ask.options.map((o) => o.id)); t.answer((t.ask.options.find((o) => /no|pass|decline/i.test(o.id)) ?? t.ask.options.at(-1)!).id); } return ['dodge', 'block', 'parry'].filter((k) => l.some((x) => x.includes(k))).join(); };
const lend = (): void => { const was = D; setDb({ ...was, nat: (id) => NAT[id] ?? was.nat(id), profile: (id) => MON[id] ?? was.profile(id) }); };
import { acidSpit, aura } from '../../data/effects/universal-1.ts';

let db: Db;
beforeAll(async () => { db = await ready('universal-1', 'monsters-basic'); nat('Bite'); nat('Net', { range: 12, dmg: [{ roll: '1d4', type: 'blunt' }] }); mon('wolf'); mon('archer', { nat: ['fx.un.net'] }); mon('both', { rules: [rule('acid spit', acidSpit('2d6', 8))] }); lend(); });

const stab = (r: Rules, x: Partial<Who> = {}, h: Partial<Who> = {}, qual?: string[]): Table => field(['AW'], { W: { m: 'wolf', rules: r, ...x } }, { A: armed('wpn.dagger', h, qual) }).start('A');
const go = (row: string, r: string | null, x: number, v?: number, mode: 'walk' | 'burrow' = 'walk', more: Partial<Who> = {}): number | null => way(field(lane(row), { W: r ? with_(r, v, more) : { m: 'wolf', ...more } }), 'W', mode, x);

describe('audit: universal abilities, first half', () => {
  it('audit sa.acid-blood (7721): Temporary HP that take the whole blow leave no HP damage, and so no acid', () => {
    const t = stab([{ r: 'sa.acid-blood', v: { n: 1, x: 4 } }], { thp: 10 }).dice([4, 2]).act('attack:0', 'W');
    expect([t.u('W').hp, t.u('A').hp, t.left]).toEqual([40, 40, 0]);
  });
  it('audit sa.acid-spit (7722): not at 9", and a Dodge that succeeds avoids it', () => {
    const far = field(['A........W'], { W: { m: 'both', spd: 0 } }).start('W'); expect(far.u('A').hp).toBe(40);
    const t = field(['A.......W'], { W: { m: 'both', spd: 0 } }, { A: { ap: 1 } }).say('react.dodge').dice([6, 5], [6, 5], [20, 19]).start('W');
    expect([t.u('A').hp, t.left]).toEqual([40, 0]);
  });
  it('audit sa.amphibious (7723): in their activation they cross 3" of Deep Water and bite out of it without Disadvantage, which others cannot', () => {
    const f = (w: Who | string): Table => field(lane('W===A'), { W: w }).start('W'), t = f(with_('sa.amphibious'));
    expect([at(t, 'W'), attacks(t), rolled(t).dis, attacks(f('wolf'))]).toEqual([[3, 1], ['Bite>A'], false, []]);
  });
  it('audit sa.aura (7724): whoever leaves it and comes back enters again, and their step inside costs nothing', () => {
    const t = field(['.A....W'], { W: { m: 'wolf', rules: [rule('Heat', { aura: aura(3, [{ op: 'damage', to: 'it', roll: '2', type: 'fire' }]) })] } }, { A: { ap: 5 } }).start('A').move(3, 0);
    expect(t.u('A').hp).toBe(38);
    t.move(2, 0).move(3, 0); expect(t.u('A').hp).toBe(36);
  });
  it('audit sa.beast (7725), sa.construct (7731), sa.fiend (7739), sa.lycanthrope (7748): each Monster that lists the ability has the tag', () => {
    for (const k of ['beast', 'construct', 'fiend', 'lycanthrope']) { let c = 0; for (const id of db.monsters.all.map((m) => m.id)) { const p = D.profile(id), has_ = p.rules.some((r) => (typeof r === 'string' ? r : r.r) === `sa.${k}`); if (has_) { c++; expect(p.tags, id).toContain(k); } } expect(c, k).toBeGreaterThan(0); }
  });
  it('audit sa.blindsight (7726): a Blinded Monster with it bites without the Disadvantage of Blinded', () => {
    const f = (r: Rules): boolean => rolled(field(['AW'], { W: { m: 'wolf', rules: r, cond: { blinded: true } } }).start('W')).dis;
    expect([f([]), f([{ r: 'sa.blindsight', v: { x: 9 } }])]).toEqual([true, false]);
  });
  it('audit sa.blindsight (7726): it sees through Magical Darkness as well', () => {
    const t = field(['A......W'], { W: with_('sa.blindsight', 9) }, {}, { dark: true }).set((s) => { s.zones.push({ id: s.nextId++, name: 'Murk', cells: [0], own: -1, dark: 'magical' } as never); });
    expect(see(t)).toEqual([true, false, true]);
  });
  it('audit sa.brachiation (7727): no permission for a surface that nobody can climb, unlike Climb', () => { expect([go('W3..', 'sa.brachiation', 1, undefined, 'walk', { spd: 9 }), go('W3..', 'sa.climb', 1, 9, 'walk', { spd: 9 })]).toEqual([null, 4]); });
  it('audit sa.burrow (7728): Difficult Terrain costs them its price, since nothing says that they ignore it (7795), and they go under no house floor, and not into an enemy', () => {
    expect([go('Wdd..', 'sa.burrow', 3, 4, 'burrow'), go('Wdd..', 'sa.burrow', 3, 5, 'burrow'), go('W.A', 'sa.burrow', 2, 3, 'burrow')]).toEqual([null, 5, null]);
    const t = tag(field(lane('W....'), { W: with_('sa.burrow', 4) }), TAG.indoors, [2, 1]); expect(way(t, 'W', 'burrow', 3)).toBeNull();
  });
  it('audit sa.climb (7730): it is no licence for Difficult Terrain', () => { expect([go('Wdd..', 'sa.climb', 2, 4), go('Wdd..', 'sa.climb', 3, 4)]).toEqual([4, null]); });
  it('audit sa.construct (7731): Immune to the condition Poisoned, not to poison damage, and Prone all the same', () => {
    const t = field(['A...W'], { W: with_('sa.construct') }); expect([hurt(t, 'W', 'poison'), takes(t, 'W', ['prone'])]).toEqual([9, ['prone']]);
  });
  it('audit sa.darkvision (7732): the visual penalty of Blinded is no Darkness, and the Monster gives no Light', () => {
    const t = field(['A.....W'], { W: with_('sa.darkvision', 9, { cond: { blinded: true } }) }, {}, { dark: true });
    expect([see(t)[0], see(t, 'A', 'W')[1]]).toEqual([false, true]);
  });
  it('audit sa.earth-glide (7733): as if using Burrow: under an enemy, and never through water', () => { expect([go('W.A.', 'sa.earth-glide', 3, undefined, 'burrow'), go('W.=.', 'sa.earth-glide', 3, undefined, 'burrow')]).toEqual([3, null]); });
  it('audit sa.echolocation (7734): it comes back when Silenced ends, and never sees through Blocking Terrain', () => {
    const t = field(['A...W'], { W: with_('sa.echolocation', 9, { cond: { silenced: true } }) }, { A: { cond: { invisible: true } } }); expect(see(t)[2]).toBe(false);
    t.set((s) => { for (const u of s.units) u.cond = u.cond.filter((c) => c.c !== 'silenced'); }); expect(see(t)[2]).toBe(true);
    expect(see(field(['A.#.W', '..#..'], { W: with_('sa.echolocation', 9) }))[0]).toBe(false);
  });
  it('audit sa.ethereal-etherealness (7735): solid objects only: an enemy is still in the way', () => { const t = field([...lane('W.A.'), '#'.repeat(24)], { W: with_('sa.ethereal-etherealness') }); expect(way(t, 'W', 'walk', 3)).toBeNull(); });
  it('audit sa.evasive (7736, 5.3): Advantage against a Prone one and this Disadvantage cancel: one die', () => {
    const t = stab(['sa.evasive'], { cond: { prone: true } }).dice([4, 2]).act('attack:0', 'W'); expect([40 - t.u('W').hp, t.left]).toEqual([5, 0]);
  });
  it('audit sa.fearless (7737): the rest of an effect that frightens still works', () => {
    const t = ops(field(['A...W'], { W: with_('sa.fearless') }), 'A', [{ op: 'damage', to: 'tgt', roll: '3', type: 'psychic' }, { op: 'cond', to: 'tgt', c: 'frightened' }], 'W');
    expect([t.u('W').hp, has(t, 'W', 'frightened')]).toEqual([37, false]);
  });
  it('audit sa.fiend (7739, 1637): two Resistances to fire do not stack, and 1 fire is nothing', () => {
    const t = field(['A...W'], { W: { m: 'wolf', rules: ['sa.fiend', rule('salve', { mods: [{ q: 'resist', v: 'fire' }] })] } }); expect([hurt(t, 'W', 'fire', 8), hurt(t, 'W', 'fire', 1)]).toEqual([4, 0]);
  });
  it('audit sa.frightful-presence (7741): a Summon is no Monster and rolls, and who is Frightened may not come closer to this very Monster', () => {
    const w = with_('sa.frightful-presence', 6), s = field(['S...W', 'A'], { W: w, S: { m: 'mon.summon.dire-wolf', side: 0 } }).start('S');
    expect(s.last.filter((e) => e.t === 'check')).toHaveLength(1);
    const t = field(['W....A......'], { W: w }, { A: { ap: 2 } }).dice([20, 2]).start('A'); expect(has(t, 'A', 'frightened')).toBe(true); expect(() => t.move(4, 0)).toThrow(); t.move(6, 0); expect(at(t, 'A')).toEqual([6, 0]);
  });
  it('audit sa.immune (7744): of a blow of two types, only the one they are Immune to is lost', () => {
    const flame = rule('Flame', { mods: [{ q: 'dmg', v: 4, type: 'fire', if: 'atk.attack' }] });
    const t = field(['AWW', '.WW'], { W: { m: 'mon.fire-elemental', av: 0 } }, { A: armed('wpn.dagger', { rules: [flame] }, ['qual.w.enchanted-1']) }), hp = t.u('W').hp;
    // The d6 is its Fire Form, against the attacker (9581).
    const own = t.u('A').hp;
    t.start('A').dice([4, 2], [6, 3]).act('attack:0', 'W'); expect([hp - t.u('W').hp, own - t.u('A').hp]).toEqual([6, 3]);
  });
  it('audit sa.incorporeal (7745, 5.1.1): halved after the AV: 5 less 2 is 3, and half of it 1', () => {
    const t = stab(['sa.incorporeal'], { av: 2 }).dice([4, 2]).act('attack:0', 'W'); expect(40 - t.u('W').hp).toBe(1);
  });
  it('audit sa.incorporeal (7745): in their activation through a friend in a narrow passage, to the Hero behind', () => {
    const t = field(lane('WX#A.'), { W: with_('sa.incorporeal', undefined, { spd: 6 }), X: 'wolf' }); expect(way(t, 'W', 'walk', 4)).toBe(4);
  });
  it('audit sa.light-aversion (7747): a ranged attack in Light has the Disadvantage as well', () => {
    expect(rolled(field(['A.....W'], { W: { m: 'archer', rules: ['sa.light-aversion'] } }).start('W')).dis).toBe(true);
  });
  it('audit sa.lycanthrope (7748): a magical weapon that is not silver does full damage', () => {
    const t = stab(['sa.lycanthrope'], {}, {}, ['qual.w.enchanted-1']).dice([4, 2]).act('attack:0', 'W'); expect(40 - t.u('W').hp).toBe(6);
  });
});
