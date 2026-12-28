// Universal Special Abilities, second half (7749 to 7777): each on a bare Monster, and on a Monster of the Bestiary that lists it.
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
import { onHit, rend, smothers, swallow, trample, web } from '../../data/effects/universal-2.ts';

beforeAll(async () => {
  await ready('universal-2', 'monsters-basic');
  nat('Bite'); nat('Claw', { dmg: [{ roll: '1d6', type: 'slashing' }] }); nat('Net', { range: 8, dmg: [{ roll: '1d4', type: 'blunt' }] });
  mon('wolf');
  mon('twice', { nat: ['fx.un.bite', 'fx.un.claw'], multi: { id: 'fx.un.twice.multi-attack', text: '', seq: [{ nat: 'fx.un.bite', n: 1 }, { nat: 'fx.un.claw', n: 2 }] } });
  mon('archer', { nat: ['fx.un.net'] });
  lend();
});
const CLUB = 'wpn.club';

describe('attacks of the Monster', () => {
  it('sa.multi-attack (7749): each attack is a Source of its own: a Dodge of the first leaves the second and the third', () => {
    const u = field(['AW'], { W: 'twice' }, { A: { ap: 1 } }).say('react.dodge').dice([8, 5, 'Bite'], [20, 18], [6, 2, 'Claw'], [6, 3, 'Claw']).start('W');
    expect([attacks(u), u.u('A').hp, new Set(u.last.filter((e) => e.t === 'attack').map((e) => e.src)).size]).toEqual([['Bite>A', 'Claw>A', 'Claw>A'], 35, 3]);
  });
  it('sa.multi-attack (7749): when the first target is gone, the others go to the next, or are skipped without one', () => {
    const t = field(['SWB'], { W: 'twice', S: { m: 'mon.summon.dire-wolf', side: 0, hp: 1 } }).start('W');
    expect(attacks(t)).toEqual(['Bite>S', 'Claw>B', 'Claw>B']);
    expect(attacks(field(['SW'], { W: 'twice', S: { m: 'mon.summon.dire-wolf', side: 0, hp: 1 } }).start('W'))).toEqual(['Bite>S']);
  });
  it('sa.poison (7754): the listed attack applies it when it damages, and no other attack and no harmless one does', () => {
    const p = rule('poison', onHit([{ op: 'cond', to: 'tgt', c: 'poisoned', d: 6 }], 'fx.un.claw'));
    const go = (m: string, av = 0): number | undefined => field(['AW'], { W: { m, rules: [p] } }, { A: { av } }).start('W').u('A').cond.find((c) => c.c === 'poisoned')?.d;
    expect([go('twice'), go('wolf'), go('twice', 30)]).toEqual([6, undefined, undefined]);
  });
  it('sa.reach (7756): melee attacks on a Knocked Out target at 3", none at 4", on any other only when Engaged (Q10), and shots are as they were', () => {
    const go = (x: number, row: string, m = 'wolf', a: Partial<Who> = { hp: 0, cond: { knockedOut: true, prone: true } }): [string[], [number, number]] => { const t = field([row], { W: { m, spd: 0, rules: [{ r: 'sa.reach', v: { x } }] } }, { A: a }).start('W'); return [attacks(t), at(t, 'W')]; };
    expect([go(3, 'A..W')[0], go(3, 'A...W')[0], go(3, 'A........W', 'archer')[0]]).toEqual([['Bite>A'], [], []]);
    // RC531 7758 (Q10 revised): a standing target already within Reach is attacked when no legal route makes the Monster Engaged with them this activation, as with Speed 0 here.
    expect([go(3, 'AW', 'wolf', {})[0], go(3, 'A..W', 'wolf', {})[0]]).toEqual([['Bite>A'], ['Bite>A']]);
    const end = (a?: Partial<Who>): unknown => { const t = field(['A....W'], { W: with_('sa.reach', 3) }, a ? { A: a } : {}).start('W'); return [at(t, 'W'), attacks(t)]; };
    expect([end(), end({ hp: 0, cond: { knockedOut: true, prone: true } })]).toEqual([[[1, 0], ['Bite>A']], [[3, 0], ['Bite>A']]]);
  });
  it('sa.rend (7758): two attacks that damage one target in one activation, once, and not one attack at each of two', () => {
    const r = rule('rend', rend([{ op: 'damage', to: 'tgt', roll: '5', type: 'psychic' }]));
    const extra = (rows: string[], h: Record<string, Partial<Who>> = {}): number => field(rows, { W: { m: 'twice', rules: [r] } }, h).start('W').last.filter((e) => e.t === 'damage' && e.type === 'psychic').length;
    expect([extra(['AW']), extra(['AW'], { A: { av: 30 } })]).toEqual([1, 0]);
    // The Bite fells nobody here, and in the next round the count begins again.
    const t = field(['AW'], { W: { m: 'wolf', rules: [r] } }).start('W').round().start('W');
    expect(t.evs('damage').filter((e) => e.type === 'psychic')).toHaveLength(0);
  });
  it('sa.venom (7774): STR or Poisoned [d4], for a melee attack that damages, and not for a ranged one', () => {
    const go = (m: string, row: string, x: Partial<Who> = {}, die = 3): number | undefined => { const t = field([row], { W: { m, rules: ['sa.venom'] } }, { A: x }); if (die) t.dice([8, 4, 'Bite'], [20, die, 'Venom']); return t.start('W').u('A').cond.find((c) => c.c === 'poisoned')?.d; };
    expect([go('wolf', 'AW'), go('wolf', 'AW', {}, 17), go('wolf', 'AW', { av: 30 }, 0), go('archer', 'A...W', {}, 0)]).toEqual([4, undefined, undefined, undefined]);
  });
  it('sa.venom (7845): a Giant Tarantula walks up, bites, and poisons', () => {
    const t = field(['A.....W'], { W: 'mon.giant-tarantula' }).dice([6, 4, 'Bite'], [20, 2, 'Venom']).start('W');
    expect([attacks(t), t.u('A').hp, has(t, 'A', 'poisoned')]).toEqual([['Bite>A'], 34, true]);
  });
  it('sa.web (7777): Immobilized beyond the next activation and the round, until the Check of the rule succeeds', () => {
    const w = rule('web', web('fx.un.net', ['STR', 'DEX'], 1)), t = field(['A......W'], { W: { m: 'archer', rules: [w] } }).start('W');
    expect(has(t, 'A', 'immobilized')).toBe(true);
    t.round().start('A').end().round();
    expect(has(t, 'A', 'immobilized')).toBe(true);
    t.start('A').dice([20, 2], [20, 19]);
    const b = legal.actions(t.s, t.id('A')).find((x) => x.id.includes('escape'))!.id;
    t.act(b); expect(has(t, 'A', 'immobilized')).toBe(true);
    t.act(b); expect([has(t, 'A', 'immobilized'), t.left]).toEqual([false, 0]);
    expect(legal.actions(t.s, t.id('A')).some((x) => x.id.includes('escape') && !x.no)).toBe(false);
  });
  it('sa.web (7777): no damage, no Web', () => {
    const w = rule('web2', web('fx.un.net', ['STR', 'DEX'], 1));
    expect(has(field(['A......W'], { W: { m: 'archer', rules: [w] } }, { A: { av: 30 } }).start('W'), 'A', 'immobilized')).toBe(false);
  });
  it('sa.trample (7770): each enemy whose space they pass through suffers it once, whoever stands beside the way does not, and allies are spared', () => {
    const r = rule('trample', { on: [{ at: 'actStart', do: trample('self.primary', [{ op: 'damage', to: 'tgt', roll: '3', type: 'blunt' }]) }] }), lure = rule('lure', { mods: [{ q: 'priority', v: 1 }] });
    const t = field(['....C....', 'W..B.X..A'], { W: { m: 'wolf', spd: 7, rules: [r] }, X: 'wolf' }, { A: { rules: [lure] } });
    t.start('W');
    const lost = (k: string): number => t.last.filter((e) => e.t === 'damage' && e.u === t.id(k) && e.type === 'blunt').length;
    expect([lost('B'), lost('C'), lost('X'), lost('A'), at(t, 'W')]).toEqual([1, 0, 0, 0, [7, 1]]);
  });
});

describe('tags and immunities', () => {
  it('sa.ooze (7751): Immune to three conditions, and Difficult Terrain costs nothing more', () => {
    expect(takes(field(['A...W'], { W: with_('sa.ooze') }), 'W', NEG)).toEqual(['weakened', 'sleeping', 'slowed', 'stunned', 'silenced']);
    expect([way(field(lane('Wdd..'), { W: with_('sa.ooze') }), 'W', 'walk', 4), way(field(lane('Wdd..'), { W: 'wolf' }), 'W', 'walk', 4)]).toEqual([4, null]);
  });
  it('sa.plant (7753): Immune to Poisoned and Bleeding, not to poison damage, and the tag for rules that name Plants', () => {
    const t = field(['A...W'], { W: with_('sa.plant') });
    expect([takes(t, 'W', ['poisoned', 'bleeding', 'frightened', 'sleeping']), hurt(t, 'W', 'poison')]).toEqual([['frightened', 'sleeping'], 9]);
    const b = field(['A...W..X'], { W: 'mon.briarling', X: 'wolf' }), hp = b.u('W').hp;
    ops(b, 'A', [{ op: 'damage', to: "enemies(self, 12, los, it.tag('plant'))", roll: '1', type: 'psychic' }]);
    expect([hp - b.u('W').hp, b.u('X').hp]).toEqual([1, 40]);
  });
  it('sa.tireless (7769): neither Slowed nor Stunned, and everything else', () => { expect(takes(field(['A...W'], { W: with_('sa.tireless') }), 'W', NEG)).toEqual(NEG.filter((c) => c !== 'slowed' && c !== 'stunned')); });
  it('sa.resistant (7759): half of the listed type, rounded down, and all of others', () => {
    const t = field(['A...WWW', '....WWW', '....WWW'], { W: 'mon.demon' });
    expect([hurt(t, 'W', 'necrotic', 9), hurt(t, 'W', 'psychic', 9), hurt(t, 'W', 'necrotic', 1)]).toEqual([4, 9, 0]);
  });
  it('sa.resistant (9547): "non-magical weapon damage": half of a plain Dagger, and all of an enchanted one', () => {
    const go = (qual?: string[]): number => { const t = field(['A.', 'WW', 'WW'], { W: 'mon.wind-elemental' }, { A: armed('wpn.dagger', {}, qual) }).set((s) => { for (const u of s.units) u.av = 0; }), hp = t.u('W').hp; t.start('A').dice([4, 2]).act('attack:0', 'W'); return hp - t.u('W').hp; };
    expect([go(), go(['qual.w.enchanted-1'])]).toEqual([2, 6]);
  });
  it('sa.vulnerable (7775): doubled after mitigation: 9 fire is 18, and blunt damage meets the AV first', () => {
    const t = field(['A...WW', '....WW'], { W: 'mon.forest-troll' }).set((s) => { for (const u of s.units) if (u.name === 'W') { u.hp = 60; u.hpMax = 60; } });
    expect([hurt(t, 'W', 'fire'), hurt(t, 'W', 'holy')]).toEqual([18, 9]);
    const b = field(['A...W'], { W: 'mon.frozen-skeleton' }).set((s) => { for (const u of s.units) if (u.name === 'W') { u.av = 2; u.hp = 60; u.hpMax = 60; } });
    ops(b, 'A', [{ op: 'damage', to: 'tgt', roll: '9', type: 'blunt' }], 'W');
    expect(60 - b.u('W').hp).toBe(14);
  });
  it('sa.stalwart (7762): a melee Critical Hit has no rider, and its die explodes; a ranged one has its rider', () => {
    const go = (r: Rules): [boolean, number] => { const t = field(['AW'], { W: { m: 'wolf', rules: r } }, { A: armed('wpn.shortsword') }).start('A').dice([6, 6], [6, 2]).act('attack:0', 'W'); return [has(t, 'W', 'bleeding'), 40 - t.u('W').hp]; };
    // Slashing: 6 + 2 + 3, and Bleeding (1561).
    expect([go([]), go(['sa.stalwart'])]).toEqual([[true, 11], [false, 11]]);
    // Piercing: a Critical Hit ignores the AV of 4 (1559).
    const shot = (r: Rules, e: string, row: string, d: number): number => { const t = field([row], { W: { m: 'wolf', av: 4, rules: r } }, { A: armed(e) }).start('A').dice([d, d], [d, 2]).act('attack:0', 'W'); return 40 - t.u('W').hp; };
    expect([shot(['sa.stalwart'], 'wpn.shortbow', 'A....W', 6), shot(['sa.stalwart'], 'wpn.dagger', 'AW', 4), shot([], 'wpn.dagger', 'AW', 4)]).toEqual([11, 5, 9]);
  });
  it('sa.siege-monster (7760): double damage to an object that has HP, and to nobody else', () => {
    const go = (r: Rules): number => { const t = field(['W..A'], { W: { m: 'wolf', rules: r } }); ops(t, 'W', [{ op: 'object', how: 'place', at: 'self', key: 'gate', kind: 'effigy', name: 'Gate', hp: 40 } as Op]); const o = t.s.units.find((u) => u.kind === 'thing')!; ops(t, 'W', [{ op: 'damage', to: 'tgt', roll: '7', type: 'blunt' }], o.name); return 40 - t.s.units[o.id].hp; };
    expect([go([]), go(['sa.siege-monster'])]).toEqual([7, 14]);
    const t = field(['AW'], { W: with_('sa.siege-monster') }).dice([8, 5, 'Bite']).start('W');
    expect(t.u('A').hp).toBe(35);
  });
  it('sa.unyielding-form (7773, R-167): no Push, no Pull, and never Prone, but a Slide moves them', () => {
    const go = (l: Op[]): [number, boolean] => { const t = ops(field(['A..W....'], { W: with_('sa.unyielding-form') }), 'A', l, 'W'); return [at(t, 'W')[0], has(t, 'W', 'prone')]; };
    expect([go([{ op: 'push', to: 'tgt', d: 2 }]), go([{ op: 'pull', to: 'tgt', d: 2 }]), go([{ op: 'cond', to: 'tgt', c: 'prone' }])]).toEqual([[3, false], [3, false], [3, false]]);
    expect(go([{ op: 'slide', to: 'tgt', d: 2, from: 'self' }])[0]).toBe(5);
  });
});

describe('the Monster Phase', () => {
  const start = (t: Table): Table => t.set((s) => { s.phase = 'monster'; }).run((g) => { g.fire('monsterPhaseStart', { u: -1 }); });
  it('sa.regenerate (7757): X HP at the start of the Monster Phase, up to the Max HP, and at no other time', () => {
    const t = field(['A..W'], { W: with_('sa.regenerate', 5, { hp: 20 }) });
    t.round(); expect(t.u('W').hp).toBe(20);
    expect(start(t).u('W').hp).toBe(25);
    t.set((s) => { s.units[1].hp = 38; }); expect(start(t).u('W').hp).toBe(40);
  });
  it('sa.regenerate (8160): fire or acid since the end of their last activation prevents it, and other damage does not', () => {
    const r = rule('smother', smothers('fire acid'));
    const go = (type: DmgType, late = false): number => { const t = field(['A...........W'], { W: with_('sa.regenerate', 5, { spd: 0, rules: [{ r: 'sa.regenerate', v: { x: 5 } }, r] }) }); hurt(t, 'W', type); if (late) t.start('W').round(); return start(t).u('W').hp; };
    expect([go('fire'), go('acid'), go('ice'), go('fire', true)]).toEqual([31, 31, 36, 36]);
  });
  it('sa.regenerate (8160): the Forest Troll has 5', () => { expect(D.profile('mon.forest-troll').rules).toContainEqual({ r: 'sa.regenerate', v: { x: 5 } }); });
});

describe('movement and sight', () => {
  it('sa.standing-leap (7763): over a pit of 2" for 1" each, and one longer than X" costs 2" each', () => {
    const go = (row: string, x: number, r?: number): number | null => way(field(lane(row), { W: r ? with_('sa.standing-leap', r, { spd: 6 }) : { m: 'wolf', spd: 6 } }), 'W', 'walk', x);
    expect([go('Woo..', 3), go('Woo..', 3, 6), go('Woo..', 3, 2), go('Woooo..', 5, 5)]).toEqual([6, 3, 6, 5]);
  });
  it('sa.standing-leap (7763): no DEX Check, for a Hero who has it from somewhere else', () => {
    const t = field(lane('Aoo..'), {}, { A: { ap: 2, rules: [{ r: 'sa.standing-leap', v: { x: 6 } }] } }).dice().start('A').move(3, 1);
    expect(at(t, 'A')).toEqual([3, 1]);
  });
  it('sa.superior-darkvision (7765): 9" in Darkness and in Magical Darkness, and not 10"', () => {
    const go = (row: string, r: string, magic: boolean): boolean => { const t = field([row], { W: with_(r, 9) }, {}, { dark: true }); if (magic) t.set((s) => { s.zones.push({ id: s.nextId++, name: 'Murk', cells: [0], own: -1, dark: 'magical' } as never); }); return see(t)[1]; };
    const N = 'A........W', F = 'A.........W', S = 'sa.superior-darkvision';
    expect([go(N, S, false), go(N, S, true), go(F, S, false), go(F, S, true), go(N, 'sa.darkvision', true)]).toEqual([false, false, true, true, true]);
  });
  it('sa.superior-darkvision (7765): neither Hidden nor Invisible is seen through', () => { expect(see(field(['A..W'], { W: with_('sa.superior-darkvision', 9) }, { A: { cond: { invisible: true } } }, { dark: true }))[2]).toBe(false); });
  it('sa.swim (7767): Shallow and Deep Water at the listed Speed, without the cost, and only in water', () => {
    const go = (mode: 'walk' | 'swim', x: number, r?: number): number | null => { const t = put(field(lane('.====~~.W'), { W: r ? with_('sa.swim', r, { spd: 2 }) : { m: 'wolf', spd: 2 } }), 'W', 1); return way(t, 'W', mode, x); };
    expect([go('swim', 6, 6), go('swim', 6, 4), go('walk', 3, 6), go('walk', 3)]).toEqual([5, null, 2, null]);
  });
  it('sa.swim (7767): no Disadvantage on attacks in the water, and they swim to their enemy', () => {
    const go = (r?: number): Table => put(field(lane('A======W'), { W: r ? with_('sa.swim', r, { spd: 2 }) : { m: 'wolf', spd: 2 } }), 'W', 5).start('W');
    const t = go(6);
    expect([notes(t)[0].mode, attacks(t), rolled(t).dis, attacks(go())]).toEqual(['swim', ['Bite>A'], false, []]);
    const near = put(field(lane('A=.....W'), { W: 'wolf' }), 'W', 1).start('W');
    expect(rolled(near).dis).toBe(true);
  });
  it('sa.tremorsense (7771): an Invisible enemy on the ground at 9" is visible, at 10" and in the air not, and a wall does not matter', () => {
    const T = with_('sa.tremorsense', 9), go = (row: string, z = 0, w: Who | string = T): boolean => { const t = field([row, '...'], { W: w }, { A: { cond: { invisible: true } } }).set((s) => { s.units[0].z = z; }).start('W'); return notes(t)[0].prim === t.id('A'); };
    expect([go('A........W'), go('A.........W'), go('A........W', 4), go('A........W', 0, 'wolf')]).toEqual([true, false, false, false]);
    const wall = field(['A..#.W', ...Array(5).fill('...#')], { W: T }).start('W');
    expect(notes(wall)[0].prim).toBe(wall.id('A'));
  });
  it('sa.wallcrawler (7776): 3" up a wall without handholds costs 3", without a Check', () => {
    const go = (w: Who): number | null => way(field(lane('W3..'), { W: w }), 'W', 'walk', 1);
    expect([go(with_('sa.wallcrawler')), go({ m: 'wolf', spd: 12 }), go(with_('sa.wallcrawler', undefined, { spd: 3 }))]).toEqual([4, null, null]);
    expect(at(field(lane('A3..'), {}, { A: { ap: 2, rules: ['sa.wallcrawler'] } }).dice().start('A').move(1, 1), 'A')).toEqual([1, 1]);
  });
  it('sa.wallcrawler (7844): a Giant Tarantula climbs to an archer on a roof', () => {
    const go = (m: string): Table => put(field(['W.3', '..3', '..3', 'A..'], { W: { m, spd: 6 } }), 'A', 2, 0).start('W');
    const t = go('mon.giant-tarantula');
    expect([at(t, 'W'), t.u('W').z, attacks(t)]).toEqual([[2, 1], 3, ['Bite>A']]);
    expect(attacks(go('wolf'))).toEqual([]);
  });
});

describe('sa.swallow-whole', () => {
  const S = (roll?: string): string => rule(`gulp${roll ?? ''}`, onHit([swallow(roll)], 'fx.un.bite'));
  const gulp = (roll: string | undefined = '2d6', x: Partial<Who> = {}, rows = ['.AW....B']): Table => field(rows, { W: { m: 'wolf', rules: [S(roll)] } }, { A: { ap: 3, ...x } }).start('W');
  it('sa.swallow-whole (7766): gone from the board, marked, and unable to do anything but escape', () => {
    const t = gulp();
    expect([t.u('A').at, t.u('A').by]).toEqual(['swallowed', t.id('W')]);
    t.start('A');
    const l = legal.actions(t.s, t.id('A')).filter((x) => !x.no).map((x) => x.id).filter((x) => x !== 'end' && x !== 'wait');
    expect(l).toHaveLength(1);
    expect(l[0]).toMatch(/escape/);
    // Nobody outside can aim at them.
    t.end().start('B');
    expect(legal.actions(t.s, t.id('B')).some((x) => !x.no && x.id.startsWith('attack'))).toBe(false);
  });
  it('sa.swallow-whole (7766): the listed damage at the end of each round, and none where the entry lists none', () => {
    const t = gulp(), was = t.u('A').hp;
    t.dice([6, 2], [6, 3]).round(); expect(t.u('A').hp).toBe(was - 5);
    t.dice([6, 1], [6, 1]).round(); expect(t.u('A').hp).toBe(was - 7);
    const u = gulp(''), hp = u.u('A').hp; expect(u.u('A').at).toBe('swallowed');
    expect(u.round().u('A').hp).toBe(hp);
  });
  it('sa.swallow-whole (7766): 1 AP and a STR or DEX Check: a failure leaves them inside, and a success puts them Prone beside the Monster', () => {
    const t = gulp().start('A'), ap = t.u('A').ap, b = legal.actions(t.s, t.id('A')).find((x) => x.id.includes('escape'))!.id;
    t.dice([20, 3]).act(b); expect([t.u('A').at, ap - t.u('A').ap]).toEqual(['swallowed', 1]);
    t.free();
    for (let i = 0; i < 30 && t.u('A').at === 'swallowed'; i++) { t.set((s) => { s.units[t.id('A')].ap = 3; }); t.act(b); }
    expect([t.u('A').at, has(t, 'A', 'prone'), Math.abs(at(t, 'A')[0] - 2) <= 1 && at(t, 'A')[1] <= 1]).toEqual(['in', true, true]);
  });
  it('sa.swallow-whole (7766): the Monster at 0 HP frees everybody inside, Prone', () => {
    const t = gulp(); ops(t, 'B', [{ op: 'damage', to: 'tgt', roll: '99', type: 'psychic' }], 'W');
    expect([t.u('W').at, t.u('A').at, has(t, 'A', 'prone')]).toEqual(['dead', 'in', true]);
  });
  it('sa.swallow-whole (7766): a bite that deals nothing swallows nobody', () => { expect(gulp('2d6', { av: 30 }).u('A').at).toBe('in'); });
});
