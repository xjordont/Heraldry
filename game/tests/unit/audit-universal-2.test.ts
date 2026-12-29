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
import { onHit, rend, smothers, swallow, trample, web } from '../../data/effects/universal-2.ts';

let db: Db;
beforeAll(async () => {
  db = await ready('universal-2', 'monsters-basic');
  nat('Bite'); nat('Claw', { dmg: [{ roll: '1d6', type: 'slashing' }] }); nat('Net', { range: 8, dmg: [{ roll: '1d4', type: 'blunt' }] });
  mon('wolf'); mon('archer', { nat: ['fx.un.net'] });
  mon('twice', { nat: ['fx.un.bite', 'fx.un.claw'], multi: { id: 'fx.un.twice.multi-attack', text: '', seq: [{ nat: 'fx.un.bite', n: 1 }, { nat: 'fx.un.claw', n: 2 }] } });
  lend();
});

const go = (row: string, r: string | null, x: number, v?: number, more: Partial<Who> = {}): number | null => way(field(lane(row), { W: r ? with_(r, v, more) : { m: 'wolf', ...more } }), 'W', 'walk', x);
const swing = (e: string, r: Rules, dice: [number, number][], x: Partial<Who> = {}): Table => field(['AW'], { W: { m: 'wolf', rules: r, ...x } }, { A: armed(e) }).start('A').dice(...dice).act('attack:0', 'W');

describe('audit: universal abilities, second half', () => {
  it('audit sa.multi-attack (7749): each attack is a trigger of its own: two Dodges in one activation, for 1 AP each', () => {
    const t = field(['AW'], { W: 'twice' }, { A: { ap: 2 } }).say('react.dodge', 'react.dodge').dice([8, 5], [20, 18], [6, 2], [20, 18], [6, 3]).start('W');
    expect([t.u('A').hp, t.u('A').ap, t.left]).toEqual([37, 0, 0]);
  });
  it('audit sa.ooze (7751): poison damage hurts it, and Impassable Terrain stops it', () => { expect([hurt(field(['A...W'], { W: with_('sa.ooze') }), 'W', 'poison'), go('W#..', 'sa.ooze', 2)]).toEqual([9, null]); });
  it('audit sa.plant (7753): each Monster that lists it has the tag', () => {
    const l = db.monsters.all.filter((m) => m.abilities.some((a) => a.sa === 'sa.plant')); expect(l.length).toBeGreaterThan(0); for (const m of l) expect(D.profile(m.id).tags, m.id).toContain('plant');
  });
  it('audit sa.poison (7754): an attack that was Dodged applies nothing', () => {
    const p = rule('sting', onHit([{ op: 'cond', to: 'tgt', c: 'poisoned', d: 6 }]));
    expect(has(field(['AW'], { W: { m: 'wolf', rules: [p] } }, { A: { ap: 1 } }).say('react.dodge').dice([8, 5], [20, 19]).start('W'), 'A', 'poisoned')).toBe(false);
  });
  it('audit sa.reach (7756, 1484): Reach goes by square bands: 2 squares of diagonal are within Reach 2, and 3 are not, and a target within it is attacked without being Engaged (Q10, RC532)', () => {
    const f = (rows: string[], a: Partial<Who> = { hp: 0, cond: { knockedOut: true, prone: true } }): string[] => attacks(field(rows, { W: { m: 'wolf', spd: 0, rules: [{ r: 'sa.reach', v: { x: 2 } }] } }, { A: a }).start('W'));
    expect([f(['A.W']), f(['A..', '...', '..W']), f(['A...', '', '...W'])]).toEqual([['Bite>A'], ['Bite>A'], []]);
    // RC531 7758 (Q10 revised): "The same applies when a standing **Primary Target** is already within that melee distance and no legal route lets the **Monster** become **Engaged** with them this activation." This Monster has Speed 0, so no route does.
    expect([f(['AW'], {}), f(['A.W'], {}), f(['A..', '...', '..W'], {})]).toEqual([['Bite>A'], ['Bite>A'], ['Bite>A']]);
    // With a route open too, it attacks from where its attack reaches. RC532 9.4: "They then attack, even if they are not Engaged."
    const t = field(['A.W'], { W: { m: 'wolf', rules: [{ r: 'sa.reach', v: { x: 2 } }] } }).start('W');
    expect([attacks(t), t.u('W').sq - t.u('A').sq]).toEqual([['Bite>A'], 2]);
  });
  it('audit sa.regenerate (7757, 8160): fire during their own last activation came before its end, and fire that did nothing does not stop it', () => {
    const r = rule('smother', smothers('fire acid')), burnt = rule('ember', { on: [{ at: 'actStart', do: [{ op: 'damage', to: 'self', roll: '9', type: 'fire' }] }] });
    const phase = (t: Table): number => t.set((s) => { s.phase = 'monster'; }).run((g) => { g.fire('monsterPhaseStart', { u: -1 }); }).u('W').hp;
    const R = { r: 'sa.regenerate', v: { x: 5 } };
    const t = field(['A...........W'], { W: { m: 'wolf', spd: 0, rules: [R, r, burnt] } }).start('W'); expect(t.u('W').hp).toBe(31); expect(phase(t.round())).toBe(36);
    const none = field(['A...........W'], { W: { m: 'wolf', hp: 20, rules: [R, r] } }); hurt(none, 'W', 'fire', 0); expect(phase(none)).toBe(25);
  });
  it('audit sa.rend (7758): the first attack Dodged, the two others damage: that is two, and one of three is not', () => {
    const r = rule('rend', rend([{ op: 'damage', to: 'tgt', roll: '5', type: 'psychic' }]));
    const f = (k: number): number => { const t = field(['AW'], { W: { m: 'twice', rules: [r] } }, { A: { ap: k } }).say(...Array(k).fill('react.dodge')).dice([8, 5], [20, 18], [6, 2], ...(k > 1 ? [[20, 18] as [number, number]] : []), [6, 3]).start('W'); return t.last.filter((e) => e.t === 'damage' && e.type === 'psychic').length; };
    expect([f(1), f(2)]).toEqual([1, 0]);
  });
  it('audit sa.resistant (7759, 1637): twice Resistant to one type is still half', () => {
    const t = field(['A...WWW', '....WWW', '....WWW'], { W: { m: 'mon.demon', rules: [rule('ward', { mods: [{ q: 'resist', v: 'necrotic' }] })] } }); expect(hurt(t, 'W', 'necrotic', 9)).toBe(4);
  });
  it('audit sa.siege-monster (7760): their own damage alone is doubled, not that of an ally beside them', () => {
    const t = field(['W..A', 'X'], { W: with_('sa.siege-monster'), X: 'wolf' }); ops(t, 'W', [{ op: 'object', how: 'place', at: 'self', key: 'gate', kind: 'effigy', name: 'Gate', hp: 40 } as Op]);
    ops(t, 'X', [{ op: 'damage', to: 'tgt', roll: '7', type: 'blunt' }], 'Gate'); expect(t.s.units.find((u) => u.kind === 'thing')!.hp).toBe(33);
  });
  it('audit sa.stalwart (7762, 1560): a blunt Critical Hit neither halves the AV nor makes them Prone, and still explodes', () => {
    const f = (r: Rules): [number, boolean] => { const t = swing('wpn.club', r, [[4, 4], [4, 2]], { av: 4 }); return [40 - t.u('W').hp, has(t, 'W', 'prone')]; };
    // 4 + 2 + 3 = 9, less AV 4, or half of it.
    expect([f([]), f(['sa.stalwart'])]).toEqual([[7, true], [5, false]]);
  });
  it('audit sa.standing-leap (7763): two Jumps of 2" in one movement are both within X', () => { expect([go('Wo.o.', 'sa.standing-leap', 4, 2), go('Wo.o.', null, 4, undefined, { spd: 8 })]).toEqual([4, 8]); });
  it('audit sa.superior-darkvision (7765): Blinded blinds them like everybody else', () => { expect(see(field(['A.....W'], { W: with_('sa.superior-darkvision', 9, { cond: { blinded: true } }) }, {}, { dark: true }))[0]).toBe(false); });
  it('audit sa.swallow-whole (7766): a Monster that leaves play without falling to 0 HP lets them out as well, Prone', () => {
    const g = rule('gulp', onHit([swallow('2d6')], 'fx.un.bite')), t = field(['.AW....B'], { W: { m: 'wolf', rules: [g] } }).start('W'); expect(t.u('A').at).toBe('swallowed');
    ops(t, 'B', [{ op: 'remove', who: 'tgt', how: 'gone' }], 'W'); expect([t.u('A').at, has(t, 'A', 'prone')]).toEqual(['in', true]);
  });
  it('audit sa.swallow-whole (7766): whoever escapes suffers nothing at the end of the round', () => {
    const g = rule('gulp', onHit([swallow('2d6')], 'fx.un.bite')), t = field(['.AW'], { W: { m: 'wolf', rules: [g] } }, { A: { ap: 3 } }).start('W').start('A');
    for (let i = 0; i < 40 && t.u('A').at === 'swallowed'; i++) t.set((s) => { s.units[t.id('A')].ap = 3; }).act(legal.actions(t.s, t.id('A')).find((x) => x.id.includes('escape'))!.id); const hp = t.u('A').hp; expect(t.u('A').at).toBe('in');
    t.end().dice().round(); expect(t.u('A').hp).toBe(hp);
  });
  it('audit sa.swim (7767): no Disadvantage on a STR Check in Deep Water, and none of its help on land', () => {
    const dis = (r: Rules): number => { const t = put(field(lane('.=...A'), {}, { A: { rules: r } }), 'A', 1); ops(t, 'A', [{ op: 'check', who: 'self', ab: 'STR', fail: [] }]); return (t.last.find((e) => e.t === 'check')!.dis as string[] | undefined ?? []).length; };
    expect([dis([]) > 0, dis([{ r: 'sa.swim', v: { x: 4 } }]), go('Wdd..', 'sa.swim', 3, 6)]).toEqual([true, 0, null]);
  });
  it('audit sa.tireless (7769): neither from a Critical Hit nor from anything else, and a loss of AP still shakes them', () => {
    const t = field(['A...W'], { W: with_('sa.tireless') }); ops(t, 'A', [{ op: 'cond', to: 'tgt', c: 'stunned' }, { op: 'cond', to: 'tgt', c: 'slowed' }, { op: 'ap', to: 'tgt', n: -1 }], 'W'); expect([takes(t, 'W', ['stunned', 'slowed']), !!t.u('W').mon!.shaken]).toEqual([[], true]);
  });
  it('audit sa.trample (7770): two enemies in one line, each once', () => {
    const r = rule('trample', { on: [{ at: 'actStart', do: trample('self.primary', [{ op: 'damage', to: 'tgt', roll: '3', type: 'blunt' }]) }] }), lure = rule('lure', { mods: [{ q: 'priority', v: 1 }] });
    const t = field(['W.B.C..A'], { W: { m: 'wolf', spd: 6, rules: [r] } }, { A: { rules: [lure] } }).start('W');
    expect(['B', 'C', 'A'].map((k) => t.last.filter((e) => e.t === 'damage' && e.u === t.id(k) && e.type === 'blunt').length)).toEqual([1, 1, 0]);
  });
  it('audit sa.tremorsense (7771): a Hidden enemy on the same ground is visible, and one who swims is not on it', () => {
    const f = (row: string, h: Partial<Who>, x?: number): boolean => { let t = field(lane(row), { W: with_('sa.tremorsense', 9) }, { A: h }); if (x !== undefined) t = put(t, 'A', x); return notes(t.start('W'))[0].prim === t.id('A'); };
    expect([f('A.c..W', { hidden: true }), f('A=...W', { cond: { invisible: true } }), f('A=...W', { cond: { invisible: true } }, 1)]).toEqual([true, true, false]);
  });
  it('audit sa.unyielding-form (7773, 1967): Sleeping without falling Prone', () => { const t = field(['A...W'], { W: with_('sa.unyielding-form') }); expect([takes(t, 'W', ['sleeping']), has(t, 'W', 'prone')]).toEqual([['sleeping'], false]); });
  it('audit sa.venom (7774): each bite is a Check of its own', () => {
    const t = field(['AW'], { W: { m: 'twice', rules: ['sa.venom'] } }).dice([8, 4], [20, 18], [6, 2], [20, 18], [6, 2], [20, 3]).start('W'); expect([has(t, 'A', 'poisoned'), t.left]).toEqual([true, 0]);
  });
  it('audit sa.vulnerable (7775, 1637): twice Vulnerable is still double', () => {
    const t = field(['A...WW', '....WW'], { W: { m: 'mon.forest-troll', hp: 45, rules: [rule('oil', { mods: [{ q: 'vulnerable', v: 'fire' }] })] } }); expect(hurt(t, 'W', 'fire', 5)).toBe(10);
  });
  it('audit sa.wallcrawler (7776): on the ground they fall Prone like others, and Difficult Terrain costs its price', () => {
    expect([takes(field(['A...W'], { W: with_('sa.wallcrawler') }), 'W', ['prone']), go('Wdd..', 'sa.wallcrawler', 2), go('Wdd..', 'sa.wallcrawler', 3)]).toEqual([['prone'], 4, null]);
  });
  it('audit sa.web (7777): once they have escaped, the Web is gone, and it is no way out of another Immobilized', () => {
    const w = rule('net', web('fx.un.net', ['STR', 'DEX'], 1)), t = field(['A......W'], { W: { m: 'archer', rules: [w] } }).start('W').start('A');
    const out = (): string | undefined => legal.actions(t.s, t.id('A')).find((x) => x.id.includes('escape') && !x.no)?.id;
    t.dice([20, 19]).act(out()!); expect(has(t, 'A', 'immobilized')).toBe(false);
    t.run((g) => { addCond(g, g.s.units[t.id('A')], 'immobilized', {}); }); expect([has(t, 'A', 'immobilized'), out()]).toEqual([true, undefined]);
  });
  // The closer: the correction of the Web, from every side.
  const net = (ap = 1): string => rule('net', web('fx.un.net', ['STR', 'DEX'], ap));
  const way = (t: Table): string[] => legal.actions(t.s, t.id('A')).filter((x) => x.id.includes('escape') && !x.no).map((x) => x.id);
  const root = (t: Table): Table => t.run((g) => { addCond(g, g.s.units[t.id('A')], 'immobilized', {}); });
  it('audit sa.web (7777): a target who was immune when it struck has no Web, and no way out of a later Immobilized', () => {
    const t = field(['A......W'], { W: { m: 'archer', rules: [net()] } });
    ops(t, 'A', [{ op: 'grant', to: 'self', until: 'roundEnd', rule: { name: 'Powder', mods: [{ q: 'condImmune', v: 'immobilized' }] } }]).start('W');
    expect(has(t, 'A', 'immobilized')).toBe(false);
    t.round(); root(t).start('A'); expect([has(t, 'A', 'immobilized'), way(t)]).toEqual([true, []]);
  });
  it('audit sa.web (7777): already Immobilized by something short, before or after: the Web outlasts it', () => {
    for (const first of [true, false]) {
      const t = field(['A......W'], { W: { m: 'archer', rules: [net()] } }); if (first) root(t); t.start('W'); if (!first) root(t);
      t.start('A').end().round().start('A').end().round(); expect(has(t, 'A', 'immobilized'), String(first)).toBe(true);
      t.start('A'); expect(way(t)).toHaveLength(1);
    }
  });
  it('audit sa.web (7777): two Webs are one Immobilized, and one success ends both', () => {
    const w = net(), t = field(['A......W', '.......X'], { W: { m: 'archer', rules: [w] }, X: { m: 'archer', rules: [w] } }).start('W').start('X').start('A');
    expect(way(t)).toHaveLength(1);
    t.dice([20, 19]).act(way(t)[0]); expect(has(t, 'A', 'immobilized')).toBe(false);
    root(t); expect(way(t)).toEqual([]);
  });
  it('audit sa.web (7777): the escape costs the AP that the rule states, a failure leaves them caught, and another remedy ends the Web too', () => {
    const t = field(['A......W'], { W: { m: 'archer', rules: [net(2)] } }, { A: { ap: 3 } }).start('W').start('A');
    t.dice([20, 1]).act(way(t)[0]); expect([t.u('A').ap, has(t, 'A', 'immobilized'), way(t)]).toEqual([1, true, []]);
    ops(t, 'A', [{ op: 'uncond', to: 'self', c: 'immobilized' }]); root(t).end().round().start('A');
    expect([has(t, 'A', 'immobilized'), way(t)]).toEqual([true, []]);
  });
});

describe('sweep 2: Web', () => {
  it('sweep sa.web (7777, 10165): a Boss is shaken in place of Immobilized, and has no Web', () => {
    mon('lord', { boss: true, lvl: 10 });
    const t = field(['B......W'], { W: { m: 'archer', rules: [rule('net', web('fx.un.net', ['STR', 'DEX'], 1))] }, B: { m: 'lord', side: 0 } }).start('W');
    expect([has(t, 'B', 'immobilized'), !!t.u('B').mon!.shaken, t.u('B').rules.some((r) => C.rules.get(r.r)?.name === 'Web')]).toEqual([false, true, false]);
  });
});
