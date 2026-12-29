// Universal Special Abilities, first half (7721 to 7748): each on a bare Monster, and on a Monster of the Bestiary that lists it.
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
import { legal, ready, table, type Table, type TableOpts, type Who } from '../kit.ts';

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

beforeAll(async () => { await ready('universal-1', 'monsters-basic'); nat('Bite'); mon('wolf'); mon('spitter', { nat: [], rules: [rule('acid spit', acidSpit('2d6', 8))] }); mon('both', { rules: ['fx.un.acid spit'] }); lend(); });

describe('acid', () => {
  const blood = (h: Partial<Who>, row = 'AW', x: Partial<Who> = {}): Table => field([row], { W: { m: 'wolf', rules: [{ r: 'sa.acid-blood', v: { n: 1, x: 4 } }], ...x } }, { A: h }).start('A');
  it('sa.acid-blood (7721): a melee weapon attack that costs HP costs the attacker 1d4 acid, after the attack', () => {
    const t = blood(armed('wpn.dagger')).dice([4, 2, 'Dagger'], [4, 3, 'Acid Blood']).act('attack:0', 'W');
    expect([t.u('W').hp, t.u('A').hp, t.evs('damage').at(-1)!.type]).toEqual([35, 37, 'acid']);
  });
  it('sa.acid-blood (7721): each attack anew, but not the one that defeats them (D-635)', () => {
    const t = blood(armed('wpn.dagger'), 'AW', { hp: 8 }).dice([4, 2, 'Dagger'], [4, 1, 'Acid']).act('attack:0', 'W');
    t.dice([4, 2, 'Dagger']).act('attack:0', 'W');
    expect([t.u('W').at, t.u('A').hp]).toEqual(['dead', 39]);
  });
  it('sa.acid-blood (7721): nothing for a shot, for a blow that AV stops, or for damage that is no attack', () => {
    const shot = blood(armed('wpn.shortbow'), 'A....W').free().act('attack:0', 'W'), stopped = blood(armed('wpn.dagger'), 'AW', { av: 30 }).free().act('attack:0', 'W'), other = blood({});
    expect(shot.u('W').hp).toBeLessThan(40);
    hurt(other, 'W', 'fire');
    expect([shot.u('A').hp, stopped.u('A').hp, other.u('A').hp]).toEqual([40, 40, 40]);
  });
  it('sa.acid-blood (8768): the Gloomspore Jelly has it with its printed 1d4', () => { expect(field(['A....W'], { W: 'mon.gloomspore-jelly' }).u('W').rules.find((r) => r.r === 'sa.acid-blood')?.v).toMatchObject({ n: 1, x: 4 }); });
  it('sa.acid-spit (7722): 2d6 acid at 8", past AV, with a Dodge and without Block or Parry', () => {
    const t = field(['A.......W'], { W: 'spitter' }, { A: { av: 5 } }).dice([6, 2], [6, 5]).start('W');
    expect([t.u('A').hp, attacks(t), t.left]).toEqual([33, [], 0]);
    expect(offered(field(['A..W'], { W: 'spitter' }, { A: { ap: 3, rec: { items: [{ e: 'wpn.longsword', q: 1 }, { e: 'shd.shield', q: 1 }] } } }), 'W')).toBe('dodge');
  });
  it('sa.acid-spit (7722, 7787): beside an enemy it does not replace a legal normal attack (R-06)', () => {
    // RC532: "If the Monster's normal attack is also legal this activation, the Monster uses the normal attack."
    const l = Array.from({ length: 20 }, (_, i) => field(['AW'], { W: 'both' }, {}, { seed: i + 1 }).start('W')), bit = l.filter((t) => attacks(t).length === 1).length, spat = l.filter((t) => t.last.some((e) => e.t === 'damage' && e.type === 'acid')).length;
    expect([bit, spat]).toEqual([20, 0]);
  });
});

describe('ground and water', () => {
  it('sa.amphibious (7723): Shallow and Deep Water cost nothing more, and other Difficult Terrain does', () => {
    const go = (row: string, r?: string): number | null => way(field(lane(row), { W: r ? with_(r) : 'wolf' }), 'W', 'walk', 4);
    expect([go('W~==.', 'sa.amphibious'), go('W~~..', 'sa.amphibious'), go('W~==.'), go('Wdd..', 'sa.amphibious')]).toEqual([4, 4, null, null]);
  });
  it('sa.amphibious (7723): no Disadvantage on attacks, STR Checks, and DEX Checks while swimming, and INT was never touched', () => {
    const bite = (r?: string): boolean => { const t = put(field([...lane('.=A..W')], { W: r ? with_(r) : 'wolf' }), 'W', 1); return rolled(t.start('W')).dis; };
    expect([bite(), bite('sa.amphibious')]).toEqual([true, false]);
    const check = (ab: 'STR' | 'DEX', r: Rules): number => { const t = put(field(lane('.=...A'), {}, { A: { rules: r } }), 'A', 1); ops(t, 'A', [{ op: 'check', who: 'self', ab, fail: [] }]); return t.last.filter((e) => e.t === 'roll' || e.t === 'check').flatMap((e) => (e.dice as unknown[] | undefined) ?? []).length + (t.last.find((e) => e.t === 'check')!.dis as string[] | undefined ?? []).length; };
    for (const ab of ['STR', 'DEX'] as const) expect(check(ab, [])).toBeGreaterThan(check(ab, ['sa.amphibious']));
  });
  it('sa.brachiation (7727): Difficult Terrain costs nothing more, and a Climb of 2" costs 2", not 4"', () => {
    expect([way(field(lane('Wdd..'), { W: with_('sa.brachiation') }), 'W', 'walk', 3), way(field(lane('Wdd..'), { W: 'wolf' }, {}), 'W', 'walk', 2)]).toEqual([3, 4]);
    const up = (r?: string): number | null => { const t = field(lane('W2..'), { W: r ? with_(r, undefined, { spd: 8 }) : { m: 'wolf', spd: 8 } }); tag(t, TAG.climbable, [1, 1]); return way(t, 'W', 'walk', 1); };
    expect(up()! - up('sa.brachiation')!).toBe(2);
  });
  it('sa.burrow (7728): under an enemy at the listed Speed, but not through water or worked stone, and they come up in a legal place', () => {
    const go = (row: string, x: number, r = with_('sa.burrow', 3)): number | null => way(field(lane(row), { W: r }), 'W', 'burrow', x);
    expect([go('W.A..', 3), go('W.A...', 4), go('W.A..', 2), go('W.=.', 3), go('W.#..', 3), go('W.A..', 3, { m: 'wolf' })]).toEqual([3, null, null, null, null, null]);
    expect(way(field(lane('W.A..'), { W: with_('sa.burrow', 3) }), 'W', 'walk', 3)).toBeNull();
  });
  it('sa.burrow (7728, 7701): in their activation they burrow when that brings them closer than their feet do', () => {
    const t = field(lane('W.....A'), { W: with_('sa.burrow', 6, { spd: 2 }) }).start('W');
    expect([notes(t)[0].mode, at(t, 'W'), attacks(t)]).toEqual(['burrow', [5, 1], ['Bite>A']]);
  });
  it('sa.climb (7730): up a surface without handholds, where others cannot, without a Check and at full Speed', () => {
    const go = (w: Who): number | null => way(field(lane('W3..'), { W: w }), 'W', 'walk', 1);
    expect([go({ m: 'wolf', spd: 8 }), go(with_('sa.climb', 4)), go(with_('sa.climb', 3, { spd: 3 }))]).toEqual([null, 4, null]);
    const t = field(lane('A3..'), {}, { A: { ap: 2, rules: [{ r: 'sa.climb', v: { x: 5 } }] } }).dice().start('A').move(1, 1);
    expect(at(t, 'A')).toEqual([1, 1]);
  });
  it('sa.climb (7730): every listed Climb Speed is that of the stat line', () => { for (const id of ['blood-ape', 'vaultfang', 'giant-centipede', 'giant-black-widow', 'gloomspore-jelly', 'vrymk', 'cryptstrangler', 'elder-vrymk', 'the-broodmother-prime']) { const q = D.profile(`mon.${id}`); expect(q.rules.map((r) => (typeof r === 'string' ? null : r)).find((r) => r?.r === 'sa.climb')?.v?.x, id).toBe(q.spd); } });
  it('sa.earth-glide (7733): through natural stone, not through worked stone, and never ending inside', () => {
    const go = (natural: boolean, x: number, r?: string): number | null => { const t = field(lane('W.#..'), { W: r ? with_(r) : 'wolf' }); if (natural) tag(t, TAG.natural, [2, 1]); return way(t, 'W', 'burrow', x); };
    expect([go(true, 3, 'sa.earth-glide'), go(false, 3, 'sa.earth-glide'), go(true, 2, 'sa.earth-glide'), go(true, 3)]).toEqual([3, null, null, null]);
  });
  it('sa.earth-glide (7733): in their activation they come through the rock to an enemy whom they see over it, at their own Speed', () => {
    const go = (r?: string): Table => { const t = field(['###i####', 'W..i...A', '###i####'], { W: r ? with_(r, undefined, { spd: 6 }) : { m: 'wolf', spd: 6 } }); tag(t, TAG.natural, [3, 1]); return t.start('W'); };
    expect([notes(go('sa.earth-glide'))[0].mode, at(go('sa.earth-glide'), 'W'), attacks(go('sa.earth-glide')), attacks(go())]).toEqual(['burrow', [6, 1], ['Bite>A'], []]);
    expect(field(['A.....WWW', '......WWW', '......WWW'], { W: 'mon.stone-sentinel' }).u('W').rules.map((r) => r.r)).toContain('sa.earth-glide');
  });
  it('sa.ethereal-etherealness (7735): through a wall 1" thick and its rubble, not through 2", and not ending in it', () => {
    const go = (row: string, x: number, r?: string): number | null => way(field(lane(row), { W: r ? with_(r) : 'wolf' }), 'W', 'walk', x), E = 'sa.ethereal-etherealness';
    expect([go('W#...', 2, E), go('W##..', 3, E), go('W#...', 1, E), go('W#...', 2)]).toEqual([2, null, null, null]);
  });
  it('sa.incorporeal (7745): through any wall and through other models, never ending in one', () => {
    const go = (row: string, x: number, r?: string): number | null => way(field(lane(row), { W: r ? with_(r) : 'wolf' }), 'W', 'walk', x), I = 'sa.incorporeal';
    expect([go('W##.A', 3, I), go('W.A.', 3, I), go('W.A.', 2, I), go('W##..', 2, I), go('W.A.', 3)]).toEqual([3, 3, null, null, null]);
  });
  it('sa.incorporeal (7745): in their activation they come through the wall to whom they see', () => {
    const t = field(['W.i.A', '..i..', '..i..', ...Array(9).fill('..i')], { W: with_('sa.incorporeal') }).start('W');
    expect([at(t, 'W'), attacks(t)]).toEqual([[3, 0], ['Bite>A']]);
  });
  it('sa.incorporeal (7745): half of non-magical weapon damage, and all of a magical weapon and of a Power', () => {
    const hit = (qual?: string[]): number => { const t = field(['AW'], { W: with_('sa.incorporeal') }, { A: armed('wpn.dagger', {}, qual) }).start('A').dice([4, 2]).act('attack:0', 'W'); return 40 - t.u('W').hp; };
    // 2 + 3, and with a +1 weapon 1 more.
    expect([hit(), hit(['qual.w.enchanted-1'])]).toEqual([2, 6]);
    expect(hurt(field(['A..W'], { W: with_('sa.incorporeal') }), 'W', 'slashing')).toBe(9);
  });
});

describe('auras of fear and harm', () => {
  const L: Op[] = [{ op: 'damage', to: 'it', roll: '2', type: 'fire' }];
  const heat = (): string => rule('Heat', { aura: aura(3, L) });
  it('sa.aura (7724): an enemy who enters, and one who begins an activation within it, and nobody 4" away', () => {
    const t = field(['A.....W'], { W: { m: 'wolf', rules: [heat()] } }).start('A');
    expect(t.u('A').hp).toBe(40);
    t.move(2, 0); expect(t.u('A').hp).toBe(40);
    t.move(3, 0); expect(t.u('A').hp).toBe(38);
    // Inside already, a step is no entering.
    t.move(4, 0); expect(t.u('A').hp).toBe(38);
    t.end().start('A'); expect(t.u('A').hp).toBe(36);
  });
  it('sa.aura (7724): a Push into it is entering, and allies of the Monster are spared', () => {
    const t = field(['.A...W.X'], { W: { m: 'wolf', rules: [heat()] }, X: 'wolf' });
    ops(t, 'W', [{ op: 'pull', to: 'tgt', d: 2 }], 'A');
    expect([at(t, 'A'), t.u('A').hp]).toEqual([[3, 0], 38]);
    expect(t.start('X').u('X').hp).toBe(40);
  });
  it('sa.aura (R-169): when the Aura moves over somebody, that is not entering', () => {
    const t = field(['A.......W'], { W: { m: 'wolf', nat: undefined, rules: [heat()], spd: 5 } as Who }).start('W');
    expect([at(t, 'W'), t.last.filter((e) => e.t === 'damage' && e.type === 'fire').length]).toEqual([[3, 0], 0]);
  });
  it('sa.frightful-presence (7741): SPI or Frightened at 6", nothing at 7", and no Check for a Monster', () => {
    const go = (row: string, die: number, x: Partial<Who> = {}): [boolean, number] => { const t = field([row], { W: with_('sa.frightful-presence', 6) }, { A: x }); if (die) t.dice([20, die, 'Frightful Presence']); else t.dice(); t.start('A'); return [has(t, 'A', 'frightened'), t.left]; };
    expect([go('A.....W', 3), go('A.....W', 18), go('A......W', 0)]).toEqual([[true, 0], [false, 0], [false, 0]]);
    const t = field(['X..W'], { W: with_('sa.frightful-presence', 6), X: { m: 'wolf', group: 2 } }).set((s) => { s.groups[1].hostileToAll = true; }).start('X');
    expect([has(t, 'X', 'frightened'), t.last.filter((e) => e.t === 'check').length]).toEqual([false, 0]);
  });
  it('sa.frightful-presence (8204): the Green Dragon has it at 6"', () => { expect(field(['A....WWW', '.....WWW', '.....WWW'], { W: 'mon.green-dragon' }).u('W').rules.find((r) => r.r === 'sa.frightful-presence')?.v).toMatchObject({ x: 6 }); });
});

describe('senses', () => {
  const look = (row: string, r: Who | string, h: Partial<Who> = {}, dark = false): [boolean, boolean, boolean] => see(field([row], { W: r }, { A: h }, { dark }));
  const S = with_('sa.blindsight', 9);
  it('sa.blindsight (7726): 9" and not 10": Darkness, Cover Terrain between, Hidden, Invisible, and Blinded', () => {
    expect([look('A........W', S, {}, true)[1], look('A.........W', S, {}, true)[1]]).toEqual([false, true]);
    expect([look('A..cc...W', S)[0], look('A..cc...W', 'wolf')[0], look('A..cc......W', S)[0]]).toEqual([true, false, false]);
    for (const c of ['invisible', 'hidden'] as const) expect([look('A........W', S, { cond: { [c]: true } })[2], look('A.........W', S, { cond: { [c]: true } })[2]], c).toEqual(c === 'invisible' ? [true, false] : [true, look('A.........W', S, { cond: { hidden: true } })[2]]);
    expect([look('A........W', { ...S, cond: { blinded: true } })[0], look('A.........W', { ...S, cond: { blinded: true } })[0]]).toEqual([true, false]);
  });
  it('sa.blindsight (7726): physical terrain still gives Cover, and Blocking Terrain still blocks LOS', () => {
    expect([look('A..i..W', S)[1], look('A..#..W', S)[0]]).toEqual([true, false]);
  });
  it('sa.blindsight (7726): in their activation they attack an Invisible enemy, whom others do not find', () => {
    const go = (w: Who | string): string[] => attacks(field(['A...W'], { W: w }, { A: { cond: { invisible: true } } }).start('W'));
    expect([go(S), go('wolf')]).toEqual([['Bite>A'], []]);
  });
  it('sa.echolocation (7734): the same, but not while Silenced', () => {
    const E = with_('sa.echolocation', 9), inv: Partial<Who> = { cond: { invisible: true } };
    expect([look('A........W', E, inv)[2], look('A.........W', E, inv)[2], look('A........W', { ...E, cond: { silenced: true } }, inv)[2]]).toEqual([true, false, false]);
  });
  it('sa.darkvision (7732): no Cover from Darkness at 9", Cover at 10", from Magical Darkness, and from terrain, and Hidden stays Hidden', () => {
    const N = with_('sa.darkvision', 9);
    expect([look('A........W', 'wolf', {}, true)[1], look('A........W', N, {}, true)[1], look('A.........W', N, {}, true)[1], look('A..i.....W', N, {}, true)[1]]).toEqual([true, false, true, true]);
    const t = field(['A........W'], { W: N }, {}, { dark: true }).set((s) => { s.zones.push({ id: s.nextId++, name: 'Murk', cells: [0], own: -1, dark: 'magical' } as never); });
    expect(see(t)[1]).toBe(true);
    expect(look('A........W', N, { cond: { invisible: true } }, true)[2]).toBe(false);
  });
  it('sa.light-aversion (7747, R-170): Disadvantage in Light, and none in Darkness', () => {
    const go = (dark: boolean, r = 'sa.light-aversion'): [number, boolean] => { const x = rolled(field(['AW'], { W: with_(r) }, {}, { dark }).start('W')); return [x.n, x.dis]; };
    expect([go(false), go(true)]).toEqual([[2, true], [1, false]]);
  });
  it('sa.light-aversion (7747): a Torch in the Darkness is Light, and only where the Monster stands', () => {
    const go = (lit: number[]): boolean => { const t = field(['AW'], { W: with_('sa.light-aversion') }, {}, { dark: true }).set((s) => { s.zones.push({ id: s.nextId++, name: 'Lamp', cells: lit, own: -1, light: true } as never); }); return rolled(t.start('W')).dis; };
    expect([go([0]), go([1])]).toEqual([false, true]);
  });
});

describe('hide, blood, and tags', () => {
  it('sa.construct (7731): Immune to five conditions, and to no other', () => { expect(takes(field(['A...W'], { W: with_('sa.construct') }), 'W', NEG)).toEqual(['slowed', 'stunned', 'silenced']); });
  it('sa.construct (8412): the Stone Sentinel is one, and has the tag', () => { const u = field(['A...WWW', '....WWW', '....WWW'], { W: 'mon.stone-sentinel' }).u('W'); expect([u.tags.includes('construct'), u.rules.some((r) => r.r === 'sa.construct')]).toEqual([true, true]); });
  it('sa.fearless (7737): Immune to Frightened alone', () => { expect(takes(field(['A...W'], { W: with_('sa.fearless') }), 'W', NEG)).toEqual(NEG.filter((c) => c !== 'frightened')); });
  it('sa.fiend (7739): Immune to Poisoned and Frightened, half of fire damage, rounded down, and all of poison damage', () => {
    const t = field(['A...W'], { W: with_('sa.fiend') });
    expect(takes(t, 'W', ['poisoned', 'frightened', 'weakened', 'bleeding'])).toEqual(['weakened', 'bleeding']);
    expect([hurt(t, 'W', 'fire'), hurt(t, 'W', 'poison'), hurt(t, 'W', 'holy')]).toEqual([4, 9, 9]);
  });
  it('sa.beast (7725): the tag, for rules that name Beasts, and nothing else', () => {
    const t = field(['A...W..X'], { W: 'mon.giant-tarantula', X: 'wolf' });
    ops(t, 'A', [{ op: 'damage', to: 'enemies(self, 12, los, it.beast)', roll: '3', type: 'psychic' }]);
    expect([t.u('W').hp, t.u('X').hp]).toEqual([6, 40]);
    expect(takes(t, 'W', NEG)).toEqual([...NEG]);
  });
  it('sa.evasive (7736): Disadvantage for melee attacks against them, and none for ranged ones', () => {
    const go = (e: string, row: string): [number, boolean] => { const x = rolled(field([row], { W: with_('sa.evasive') }, { A: armed(e) }).start('A').act('attack:0', 'W')); return [x.n, x.dis]; };
    expect([go('wpn.dagger', 'AW'), go('wpn.shortbow', 'A.....W')]).toEqual([[2, true], [1, false]]);
  });
  it('sa.immune (7744): no damage of the type, no listed condition, no Poisoned for those Immune to poison, and everything else', () => {
    const g = field(['A...W'], { W: 'mon.ashen-revenant' }), f = field(['A...W'], { W: 'mon.fire-elemental' });
    expect([hurt(g, 'W', 'poison'), hurt(g, 'W', 'psychic') > 0, takes(g, 'W', ['silenced'])]).toEqual([0, true, []]);
    expect([hurt(f, 'W', 'fire'), hurt(f, 'W', 'poison'), takes(f, 'W', ['bleeding', 'sleeping', 'poisoned', 'weakened'])]).toEqual([0, 0, ['weakened']]);
  });
  it('sa.lycanthrope (7748): half of non-magical weapon damage, all of silvered and magical weapons, and all of what is no weapon', () => {
    const go = (qual?: string[]): number => { const t = field(['AW'], { W: with_('sa.lycanthrope') }, { A: armed('wpn.dagger', {}, qual) }).start('A').dice([4, 2]); t.act('attack:0', 'W'); return 40 - t.u('W').hp; };
    expect([go(), go(['qual.w.silvered'])]).toEqual([2, 5]);
    expect(hurt(field(['A..W'], { W: with_('sa.lycanthrope') }), 'W', 'slashing')).toBe(9);
  });
  it('sa.lycanthrope (7748): the holy part of a non-magical weapon attack is not halved', () => {
    const oil = rule('Blessed edge', { mods: [{ q: 'dmg', v: 4, type: 'holy', if: 'atk.attack' }] });
    const t = field(['AW'], { W: with_('sa.lycanthrope') }, { A: armed('wpn.dagger', { rules: [oil] }) }).start('A').dice([4, 3]).act('attack:0', 'W');
    expect(40 - t.u('W').hp).toBe(3 + 4);
    expect(field(['A...W'], { W: 'mon.werewolf' }).u('W').tags).toContain('lycanthrope');
  });
});
