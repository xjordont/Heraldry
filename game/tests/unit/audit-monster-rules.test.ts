// Audit of 9.1 to 9.7: the likeliest misreading of each entry, on whole activations.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { C } from '../../src/engine/content.ts';
import { D, setDb, type ActorProfile } from '../../src/engine/data.ts';
import { ctx } from '../../src/engine/flow.ts';
import { maxHp } from '../../src/engine/query.ts';
import type { AiNote, CondName, NatAttack, Op, RuleSpec } from '../../src/engine/types.ts';
import { addCond, gainAp, loseAp } from '../../src/engine/unit.ts';
import { define, load, scene } from '../scenario/kit.ts';
import { ready, table, type Table, type TableOpts, type Who } from '../kit.ts';

const NAT: Record<string, NatAttack> = {}, MON: Record<string, ActorProfile> = {};
const mon = (id: string, x: Partial<ActorProfile> = {}): void => { MON[`fx.mr.${id}`] = { id: `fx.mr.${id}`, name: id, kind: 'monster', hp: 40, av: 0, spd: 4, lvl: 3, cv: 3, sz: 1, ap: 2, ab: null, tags: ['living'], rules: [], nat: ['fx.mr.bite'], ...x } as ActorProfile; };
const rule = (id: string, r: RuleSpec): string => { const k = `fx.mr.${id}`; C.rules.delete(k); C.addRule(k, k, { name: id, ...r }); return k; };
const step = (id: string, do_: Op[]): NonNullable<ActorProfile['ai']>[number] => ({ id: rule(id, { acts: [{ id: 'step', cost: {}, do: do_ }] }), n: 1, name: id, ends: true });
const burn = (n: number, to = 'enemies(self, 12)'): Op => ({ op: 'damage', to, roll: String(n), type: 'psychic' });
const MAP = 'scn.greenmark-2', WOLF = 'mon.dire-wolf', VOID = 'mon.the-ancient-void-dragon';
let db: Awaited<ReturnType<typeof ready>>;
beforeAll(async () => {
  await load('scn-greenmark-1', 'monsters-basic'); db = await ready('scn-greenmark-1', 'monsters-basic');
  const was = D;
  NAT['fx.mr.bite'] = { id: 'fx.mr.bite', name: 'Bite', kind: 'melee', reach: 1, dmg: [{ roll: '1d8', type: 'slashing' }] } as NatAttack;
  mon('wolf'); mon('ghoul', { ai: [step('howl', [burn(1)])] });
  mon('tyrant', { boss: true, lvl: 10, cv: 200, hp: 0, f: { hp: '20 * scale' } });
  mon('roarer', { boss: true, lvl: 10, cv: 200, ai: [step('decree', [burn(2)])] });
  rule('spray', { acts: [{ id: 'use', cost: {}, target: [{ t: 'unit', who: 'enemy', range: 6 }], do: [{ op: 'damage', to: 'tgt', roll: '1d6', type: 'slashing' }] }] });
  mon('spitter', { nat: [], rules: ['fx.mr.spray'] });
  NAT['fx.mr.bow'] = { id: 'fx.mr.bow', name: 'Bow', kind: 'ranged', reach: 0, range: 8, dmg: [{ roll: '1d6', type: 'piercing' }] } as NatAttack;
  mon('archer', { nat: ['fx.mr.bow'] });
  setDb({ ...was, nat: (id) => NAT[id] ?? was.nat(id), profile: (id) => MON[id] ?? was.profile(id) });
});

const hero = (x: Partial<Who> = {}): Who => ({ plain: [0, 0, 0, 0], hp: 20, ...x });
const field = (rows: string[], m: Record<string, string | Who>, h: Record<string, Partial<Who>> = {}, o: Partial<TableOpts> = {}): Table => {
  const who: Record<string, Who> = {}, id = (k: string): string => (k.includes('.') ? k : `fx.mr.${k}`);
  for (const ch of new Set(rows.join('').replace(/[^A-Z]/g, ''))) { const k = m[ch]; who[ch] = k === undefined ? hero(h[ch]) : typeof k === 'string' ? { m: id(k) } : k.hire ? k : { ...k, m: id(k.m!) }; }
  return table({ rows, who, ...o });
};
let n = 0;
const ops = (t: Table, by: string, l: Op[], tgt = by): Table => { const k = `fx.mr.p${n++}`, u = t.id(by); C.addProg(`${k}#do`, k, l); return t.run((g) => { g.push('prog', { c: ctx({ self: u, tgt: t.id(tgt), by: u, own: u, ent: k, rec: 1 }), ps: [{ p: `${k}#do`, i: 0 }] }); }); };
const give = (t: Table, who: string, c: CondName, by = -1): Table => t.run((g) => { addCond(g, g.s.units[t.id(who)], c, { by }); });
const has = (t: Table, who: string, c: CondName): boolean => t.u(who).cond.some((x) => x.c === c);
const notes = (t: Table): AiNote[] => t.last.filter((e) => e.t === 'ai') as unknown as AiNote[];
const attacks = (t: Table): string[] => t.last.filter((e) => e.t === 'attack').map((e) => `${e.name}>${(e.tg as number[]).map((x) => t.u(x).name).join()}`);
const coins = (t: Table, side = 0): number => t.s.parties[side]!.coins.reduce((m, c) => m + c.n, 0);
const starts = (t: Table, who: string): number => t.evs('act.start').filter((e) => e.u === t.id(who)).length;
const phase = (t: Table): string[] => { t.run((g) => { g.push('phase.monster', {}); }); return t.last.filter((e) => e.t === 'act.start').map((e) => t.u(e.u!).name); };
const slay = (t: Table, by: string, who: string): Table => ops(t, by, [{ op: 'damage', to: 'tgt', roll: '200', type: 'psychic', ignoreAv: true }], who);


const t0 = (g: unknown): number => (g as { s: { units: { kind: string; id: number }[] } }).s.units.find((u) => u.kind === 'monster')!.id;
const RAW = (f: string): { id: string; name: string; role?: string; climate: string; text: string; ai?: { n: number }[] }[] => JSON.parse(readFileSync(join(import.meta.dirname, `../../data/generated/${f}.json`), 'utf8'));
const xy = (t: Table, who: string): [number, number] => [t.u(who).sq % t.s.map.w, Math.floor(t.u(who).sq / t.s.map.w)];
const hurtBy = (t: Table, who: string): number[] => t.last.filter((e) => e.t === 'damage' && e.u === t.id(who)).map((e) => e.n as number);

describe('audit: 9.1 to 9.4', () => {
  it('audit rule.9-1 (7582, 1560): a blunt Critical Hit has a specific result, so the Monster is Prone and not shaken', () => {
    const t = field(['AW'], { W: 'ghoul' }, { A: { ap: 3, rec: { items: [{ e: 'wpn.club', q: 1 }] } } }).start('A').dice([4, 4], [4, 2]).act('attack:0', 'W');
    expect([has(t, 'W', 'prone'), !!t.u('W').mon!.shaken]).toEqual([true, false]);
  });
  it('audit rule.9-1 (7582): two losses of AP are one penalty: the second attack roll of that activation is normal', () => {
    mon('biter', { multi: { id: 'fx.mr.biter.multi-attack', text: '', seq: [{ nat: 'fx.mr.bite', n: 2 }] } });
    const t = field(['AW'], { W: 'biter' }).run((g) => { const u = g.s.units[t0(g)]; loseAp(g, u, 1, 'x'); loseAp(g, u, 2, 'y'); });
    t.dice([8, 6], [8, 2], [8, 5]).start('W');
    expect([t.u('A').hp, t.left]).toEqual([13, 0]);
  });
  it('audit rule.9-2 (7590): generated Groups come from the tables of 9.8, begin Resting, and hold no Boss', () => {
    define(MAP, { finalGroups: 2, random: undefined } as never); const t = scene(MAP, { size: 2 });
    for (const g of t.s.groups) { expect(g.awake).toBe(false); for (const i of g.units) expect(D.profile(t.s.units[i].key!).boss ?? false).toBe(false); }
  });
  it('audit rule.9-3 (7609): with no valid target they go back toward the Guard Point, by their Speed', () => {
    const t = field(['W........', '#########', '.........', 'A'], { W: 'wolf' }).set((s) => { s.groups[0].guard = 8; }).start('W');
    expect([xy(t, 'W'), attacks(t)]).toEqual([[4, 0], []]);
  });
  it('audit rule.9-3.default-monster-allegiance (7612): another neutral Group beside them does not Engage them, and they walk through it to the Hero', () => {
    const t = field(['WX..A', '#####'], { W: 'wolf', X: { m: 'wolf', group: 2 } }).start('W');
    expect([xy(t, 'W'), attacks(t)]).toEqual([[3, 0], ['Bite>A']]);
  });
  it('audit rule.9-4 (7627): an Explosion 6" away wakes them, one at 7" does not, and neither does a quiet effect', () => {
    const boom = (id: string, x: object): string => rule(id, { acts: [{ id: 'go', cost: {}, ...x, target: [{ t: 'area', shape: { burst: 1 }, range: 1, hits: 'any' }], do: [{ op: 'damage', to: 'area', roll: '1', type: 'fire' }] }] });
    const loud = boom('boom', { tags: ['explosion'] }), quiet = boom('puff', {});
    const at = (row: string, r: string): boolean => { const t = field([row], { W: { m: 'wolf', asleep: true } }, { A: { rules: [r], hidden: true, ap: 3 } }).start('A').act(`ability:${r}#act.go`, { at: [0, 0] }); return t.s.groups[0].awake; };
    expect([at('A......W', loud), at('A..........W', loud), at('A......W', quiet)]).toEqual([true, false, false]);
  });
  it('audit rule.9-4 (7624): an enemy Summon that moves to within 6" wakes them too, behind a wall', () => {
    const t = field(['S....#...W', ...Array(11).fill('.....#')], { W: { m: 'wolf', asleep: true }, S: { m: 'mon.summon.dire-wolf', side: 0, ap: 2 } });
    t.start('S').move(3, 0); expect(t.s.groups[0].awake).toBe(true);
  });
});

describe('audit: 9.5', () => {
  it('audit rule.9-5 (7637): an AI Step that ends leaves the script: no bite at the Hero beside them', () => {
    expect(attacks(field(['AW'], { W: 'ghoul' }).start('W'))).toEqual([]);
  });
  it('audit rule.9-5.ai-terms-at-a-glance (7646): a Recharge ability begins available, stays spent on a low die, and returns on X', () => {
    const s = step('breath', [burn(3)]); mon('drake', { ai: [{ ...s, recharge: [5, 6] }], recharge: { [`${s.id}#act.step`]: [5, 6], [s.id]: [5, 6] } });
    const t = field(['A....W'], { W: { m: 'drake', spd: 0 } }).dice().start('W');
    expect(t.u('A').hp).toBe(17);
    t.round().dice([6, 4, 'Recharge']).start('W'); expect([t.u('A').hp, t.left]).toEqual([17, 0]);
    t.round().dice([6, 5, 'Recharge']).start('W'); expect([t.u('A').hp, t.left]).toEqual([14, 0]);
  });
  it('audit rule.9-5.core-ai-rules (7654): what a Monster hostile to all creates is hostile to all as well', () => {
    const t = field(['A..........W'], { W: { m: 'wolf', group: 1 } }).set((s) => { s.groups[0].hostileToAll = true; s.units[t0({ s })].side = 4 as never; });
    ops(t, 'W', [{ op: 'summon', key: WOLF, n: 1, at: 'self', within: 3, monster: true }]);
    const u = t.s.units.at(-1)!; expect([u.side, u.group]).toEqual([4, 1]);
  });
  it('audit rule.9-5.perception (7667): a printed target range of 15" extends the perception for that rule alone', () => {
    const r = rule('snipe', { acts: [{ id: 'step', cost: {}, target: [{ t: 'unit', who: 'enemy', range: 15 }], do: [{ op: 'damage', to: 'tgt', roll: '2', type: 'psychic' }] }] });
    mon('sniper', { ai: [{ id: r, n: 1, name: 'snipe', ends: true }] });
    const go = (d: number, m = 'sniper'): Table => field([`A${'.'.repeat(d - 1)}W`], { W: m }).start('W');
    expect([go(15).u('A').hp, go(16).u('A').hp, notes(go(15, 'wolf'))[0].prim ?? -1]).toEqual([18, 20, -1]);
  });
  it('audit rule.9-5.standard-monster-ai-script (7673): a Knocked Out Primary Target is approached and attacked', () => {
    const t = field(['A...W'], { W: 'wolf' }, { A: { hp: 0 } }).start('W');
    expect([xy(t, 'W'), attacks(t)]).toEqual([[1, 0], ['Bite>A']]);
  });
  it('audit rule.9-5.standard-monster-ai-script (7673): a ranged Monster goes only as far as the nearest firing position', () => {
    const t = field(['A..........W'], { W: 'archer' }).start('W');
    expect([xy(t, 'W'), attacks(t)]).toEqual([[8, 0], ['Bow>A']]);
  });
  it('audit rule.9-5.ai-step-abilities (7683): on d6 4+ fails on 3, the next step is tried, and a third is never evaluated', () => {
    const l = [step('one', [burn(1)]), step('two', [burn(2)]), step('three', [burn(5)])].map((x, i) => ({ ...x, n: i + 1, ...(i === 0 ? { gate: 4 } : {}) }));
    mon('caster', { ai: l });
    const go = (d: number): number => field(['A...W'], { W: 'caster' }).dice([6, d]).start('W').u('A').hp;
    expect([go(3), go(4)]).toEqual([18, 19]);
  });
  it('audit rule.9-5.target-priorities-and-tie-breakers (7691): among areas with as many enemies, the one with the fewest allies', () => {
    const r = rule('blast', { acts: [{ id: 'step', cost: {}, target: [{ t: 'area', shape: { burst: 1 }, range: 8, hits: 'any' }], do: [{ op: 'damage', to: 'area', roll: '2', type: 'psychic' }] }] });
    mon('mage', { ai: [{ id: r, n: 1, name: 'blast', ends: true }] });
    for (let seed = 1; seed < 6; seed++) { const t = field(['......W......', '', '', '', 'AX.........BY', 'XX.........', ''], { W: 'mage', X: 'wolf', Y: 'wolf' }, {}, { seed }).start('W'); expect(t.last.filter((e) => e.t === 'damage' && t.s.units[e.u!].kind === 'hero')).toHaveLength(1); expect(t.last.filter((e) => e.t === 'damage' && t.s.units[e.u!].kind === 'monster')).toHaveLength(0); }
  });
  it('audit rule.9-5.movement-priorities (7701): the mode that brings them closest: they fly 8" where 4" on foot would not do', () => {
    const t = field(['A........W'], { W: { m: 'wolf', rules: [{ r: 'sa.fly', v: { x: 8 } }] } }).start('W');
    expect([notes(t)[0].mode, attacks(t)]).toEqual(['fly', ['Bite>A']]);
  });
  it('audit rule.9-5.movement-priorities (7698): of two equally short ways, the one without Dangerous Terrain', () => {
    const t = field(['.....', 'W.x.A', '.....'], { W: 'wolf' }).start('W');
    expect([attacks(t), t.u('W').hp]).toEqual([['Bite>A'], 40]);
  });
  it('audit rule.9-5.blocked-route (7705): the nearest is out of reach, so another visible enemy in reach becomes the Primary Target, and one too far away does not', () => {
    const rows = (b: string): string[] => ['.iii.......', '.iAi.......', `.iii..${b}`, '...W.......'];
    const near = field(rows('.B...'), { W: 'wolf' }).start('W'); expect(attacks(near)).toEqual(['Bite>B']);
    const far = field(rows('........B'), { W: 'wolf' }).start('W'); expect(attacks(far)).toEqual([]);
  });
  it('audit rule.9-5.scenario-overrides (7717, 7644): a Target Priority without a valid target gives way to the normal ones', () => {
    const t = field(['A..WW...B', '...WW....'], { W: 'mon.great-forest-boar' }).start('W');
    expect(t.u(notes(t)[0].prim).name).toBe('A');
  });
});

describe('audit: 9.6 and 9.7', () => {
  it('audit rule.9-6 (7721, 7748, 8180): the Werewolf prints a shorter reminder, and the whole rule of 9.6 counts, the tag too', () => {
    const go = (qual?: string[]): number => { const t = field(['AW'], { W: { m: 'mon.werewolf', av: 0 } }, { A: { plain: [3, 3, 0, 0], ap: 3, rec: { items: [{ e: 'wpn.dagger', q: 1, ...(qual ? { qual } : {}) }] } } }), hp = t.u('W').hp; t.start('A').dice([4, 3]).act('attack:0', 'W'); return hp - t.u('W').hp; };
    // 3 + 3 = 6, halved; and Silvered adds 2 against a Lycanthrope (3626).
    expect([go(), go(['qual.w.silvered']), D.profile('mon.werewolf').tags.includes('lycanthrope')]).toEqual([3, 8, true]);
  });
  it('audit rule.9-6.interpreting-monster-special-abilities (7786): the start ability finds the Primary Target known and Prone gone', () => {
    mon('riser', { rules: [rule('rise', { on: [{ at: 'actStart', if: '!self.prone && self.primary >= 0', do: [burn(4, 'self.primary')] }] })] });
    const t = give(field(['A.......B..W'], { W: { m: 'riser', spd: 0 } }), 'W', 'prone').start('W');
    expect([hurtBy(t, 'A'), hurtBy(t, 'B')]).toEqual([[], [4]]);
  });
  it('audit rule.9-6.interpreting-monster-special-abilities (7790): their own movement by a Special Ability replaces the normal one', () => {
    mon('creeper', { rules: [rule('creep', { on: [{ at: 'actStart', do: [{ op: 'approach', to: 'self.primary', d: 1 } as Op] }] })] });
    const t = field(['A....W'], { W: 'creeper' }).start('W');
    expect([xy(t, 'W'), attacks(t)]).toEqual([[4, 0], []]);
  });
  it('audit rule.9-6.interpreting-monster-special-abilities (7787): an activation option takes the place of the attack, never both', () => {
    mon('two', { rules: ['fx.mr.spray'] });
    for (let seed = 1; seed < 9; seed++) { const t = field(['AW'], { W: 'two' }, {}, { seed }).start('W'); expect(attacks(t).length + (t.last.some((e) => e.t === 'attack') ? 0 : hurtBy(t, 'A').length)).toBe(1); }
  });
  const M = readFileSync(join(import.meta.dirname, '../../../source/Heraldry_RC529.md'), 'utf8').split('\n').slice(7796, 10157), heads = M.flatMap((l) => { const g = /^#{4,6} (.+?) \[(\w+)\]\s*$/.exec(l); return g ? [[g[1], g[2]]] : []; });
  it('audit rule.9-7 (7799): every printed entry of the bestiary is there, once, and nothing else', () => {
    expect(heads.length).toBeGreaterThan(100);
    expect(db.monsters.all.filter((m) => m.climate !== 'boss').map((m) => m.name).sort()).toEqual(heads.map((x) => x[0]).sort());
  });
  it('audit rule.9-7.monster-roles (7807): with the Role of its own heading', () => {
    expect(Object.fromEntries(db.monsters.all.filter((m) => m.climate !== 'boss').map((m) => [m.name, m.role]))).toEqual(Object.fromEntries(heads));
  });
  it('audit rule.9-7.reading-a-stat-line (7803): AV, SPD, LVL, CV, and Sz of the Bosses too', () => {
    for (const m of RAW('monsters').filter((x) => x.climate === 'boss')) {
      const l = m.text.split('\n'), i = l.findIndex((x) => /^\|\s*-/.test(x)), [hp, av, spd, lvl, cv, sz] = l[i + 1].split('|').slice(1, -1).map((x) => x.trim()), p = D.profile(m.id);
      expect([p.av, p.spd, p.lvl, p.cv, 'SMLH'[p.sz]], m.id).toEqual([Number(av), parseInt(spd, 10), Number(lvl), parseInt(cv, 10), sz]);
      const per = /(\d+)\s*[x×*]\s*\**Boss Scale/i.exec(hp); expect(per, hp).not.toBeNull();
      const t = table({ rows: ['A....WWW', '.....WWW', '.....WWW'], who: { A: hero(), W: { m: m.id } }, size: 3 }); expect(t.u('W').hp, m.id).toBe(3 * Number(per![1]) + Number(/^(\d+)\s*\+/.exec(hp)?.[1] ?? 0));
    }
  });
  it('audit rule.9-7.entry-structure (7825): a Monster that lists Multi-Attack makes it, and the order of its attacks is the printed one', () => {
    for (const m of RAW('monsters')) if (/^- \*\*Multi-Attack/m.test(m.text)) expect(D.profile(m.id).multi, m.id).toBeTruthy(); else expect(D.profile(m.id).multi, m.id).toBeFalsy();
  });
  it('audit rule.9-7.bosses (10171): a Hero whose Reaction triggered it does not trigger it again by activating later in the round', () => {
    const t = field(['BW......A'], { W: 'tyrant' }, { B: { ap: 1, hp: 90 }, A: { hp: 90 } }, { size: 2 }).say('react.dodge').start('A').end();
    expect(starts(t, 'W')).toBe(2);
    t.start('B').end(); expect(starts(t, 'W')).toBe(2);
  });
  it('audit rule.9-7.bosses (10169, R-05): a Hero Knocked Out in their own activation triggers it all the same', () => {
    const t = field(['AW', '', 'B'], { W: { m: 'roarer', rules: [{ r: 'sa.acid-blood', v: { n: 1, x: 4 } }] } }, { A: { hp: 1, ap: 3, plain: [3, 3, 0, 0], rec: { items: [{ e: 'wpn.dagger', q: 1 }] } }, B: { hp: 90 } }).start('A').act('attack:0', 'W');
    expect([t.u('A').hp, starts(t, 'W')]).toEqual([0, 1]);
  });
  it('audit rule.9-7.bosses (10165): Speed 0" by an enemy is replaced by the penalty, and the Boss walks and bites', () => {
    const t = ops(field(['A...W'], { W: 'roarer' }), 'A', [{ op: 'grant', to: 'tgt', until: 'nextRoundEnd', rule: { name: 'Rooted', mods: [{ q: 'speedMax', v: 0 }] } }], 'W').dice([8, 7, 'Bite'], [8, 2, 'Bite']).start('W');
    expect([xy(t, 'W'), t.u('A').hp]).toEqual([[1, 0], 18]);
  });
  it('audit rule.9-7.bosses (10164): in competitive play the starting Heroes of both parties count: 2 and 2 are a Boss Scale of 4', () => {
    const t = field(['A...W', 'B', 'C', 'E'], { W: 'tyrant' }, { C: { side: 1 }, E: { side: 1 } }, { size: 2, mode: 'pvpve' });
    expect(maxHp(t.s, t.u('W'))).toBe(80);
  });
  // The closer: 10163 as the engine has it now, and the clauses that had no test.
  const banner = (t: Table, by: string, hostile: 'party' | 'parties'): Table['s']['units'][number] => { const had = t.s.units.length; ops(t, by, [{ op: 'arrive', key: 'lord', units: [{ m: 'fx.mr.tyrant' }], at: 'self', within: 6, hostile }]); return t.s.units[had]; };
  it('audit rule.9-7.bosses (10163): uneven parties, a Hireling, and a Summon: 3 and 1 starting Heroes are 4, and a death later changes nothing', () => {
    const t = field(['A.....W', 'B', 'C', 'E', 'H'], { W: 'tyrant', H: { hire: 'hire.torchbearer' } }, { E: { side: 1 } }, { size: 3, mode: 'pvpve' });
    ops(t, 'A', [{ op: 'summon', key: 'mon.summon.dire-wolf', n: 1, at: 'self', within: 3, act: false }]);
    expect([maxHp(t.s, t.u('W')), t.u('W').hp]).toEqual([80, 80]);
    slay(t, 'W', 'E').round(); expect(maxHp(t.s, t.u('W'))).toBe(80);
  });
  it('audit rule.9-7.bosses (10163): a Boss placed after a Hero fell still counts the starting Heroes, and one that is hostile to a single party counts that party', () => {
    const go = (hostile: 'party' | 'parties', by = 'A'): number => { const t = field(['A.......', 'B', 'C', 'E'], {}, { E: { side: 1 } }, { size: 3, mode: 'pvpve' }); slay(t, 'E', 'B'); return maxHp(t.s, banner(t, by, hostile)); };
    expect([go('parties'), go('party'), go('party', 'E')]).toEqual([80, 60, 20]);
  });
  it('audit rule.9-7.bosses (10163): solo and cooperative play go by the starting Party Size, never less than 1', () => {
    const solo = field(['A...W', 'H'], { W: 'tyrant', H: { hire: 'hire.torchbearer' } }, {}, { size: 1 }), none = field(['A...W'], { W: 'tyrant' }, {}, { size: 0 as never });
    expect([maxHp(solo.s, solo.u('W')), maxHp(none.s, none.u('W'))]).toEqual([20, 20]);
  });
  it('audit rule.9-7.bosses (10169, 10173): in competitive play the Heroes of both parties trigger it, once each in a round, and a Hireling does not', () => {
    const big = { hp: 300 }, t = field(['A......W', '', 'C', '', 'H'], { W: 'roarer', H: { hire: 'hire.torchbearer' } }, { A: big, C: { ...big, side: 1 } }, { size: 1, mode: 'pvpve' });
    const l: number[] = []; for (const k of ['A', 'H', 'C', 'A', 'C']) { t.start(k).end(); l.push(starts(t, 'W')); }
    expect(l).toEqual([1, 1, 2, 2, 2]);
  });
  it('audit rule.9-7.bosses (10169): a Hero to whom the Boss is not hostile does not trigger it', () => {
    const t = field(['A..........', '', '', '', 'E'], {}, { A: { hp: 300 }, E: { side: 1, hp: 300 } }, { size: 1, mode: 'pvpve' }), w = banner(t, 'A', 'party').id;
    const acts = (): number => t.evs('act.start').filter((e) => e.u === w).length;
    t.start('E').end(); expect(acts()).toBe(0); t.start('A').end(); expect(acts()).toBe(1);
  });
  it('audit rule.9-7.bosses (10171): Reactions outside any activation: the Boss waits until the whole effect is over, then acts once for each Hero', () => {
    const chant = rule('volley', { on: [{ at: 'monsterPhaseStart', do: [{ op: 'each', of: 'heroes()', do: [{ op: 'attack', who: 'self', at: 'tgt', free: true }] }] }] });
    const t = field(['AXB', '', '', '......W'], { W: 'roarer', X: { m: 'wolf', rules: [chant] } }, { A: { ap: 1, hp: 90 }, B: { ap: 1, hp: 90 } }).say('react.dodge', 'react.dodge');
    phase(t);
    const k = t.last.filter((e) => e.t === 'attack' || e.t === 'act.start').map((e) => `${e.t}:${t.u(e.u!).name}`);
    expect([t.u('A').ap, t.u('B').ap, starts(t, 'W')], k.join()).toEqual([0, 0, 2]);
    expect(k.slice(0, 2), k.join()).toEqual(['attack:X', 'attack:X']);
  });
  it('audit rule.9-7.bosses (10175): what stands at the start of the activation, and the AI Step, only in the first activation of each round', () => {
    mon('drummer', { boss: true, nat: [], rules: [rule('drum', { on: [{ at: 'actStart', do: [burn(1, 'heroes()')] }] })], ai: [{ ...step('boom', [burn(5, 'heroes()')]) }] });
    const t = field(['A......W', '', 'B'], { W: 'drummer' }, { A: { hp: 90 }, B: { hp: 90 } });
    t.start('A').end(); expect(t.u('B').hp).toBe(84); t.start('B').end(); expect([t.u('B').hp, starts(t, 'W')]).toEqual([84, 2]);
    t.round().start('A').end(); expect(t.u('B').hp).toBe(78);
  });
  it('audit rule.9-7.bosses (10177): a trigger during which a rule keeps the Boss from activating is lost, and not made up for', () => {
    mon('sleeper', { boss: true, nat: [], rules: [rule('bound', { mods: [{ q: 'noAct', if: '!self.weakened' }], on: [{ at: 'actStart', do: [burn(1, 'heroes()')] }] })], ai: [step('wail', [burn(5, 'heroes()')])] });
    const t = field(['A......W', '', 'B'], { W: 'sleeper' }, { A: { hp: 90 }, B: { hp: 90 } });
    t.start('A').end(); expect([t.u('B').hp, starts(t, 'W')]).toEqual([90, 0]);
    // Free again in the same round: this is their first activation of the round, so everything of its start and the AI Step resolve, once.
    give(t, 'W', 'weakened').start('B').end(); expect([t.u('B').hp, starts(t, 'W')]).toEqual([84, 1]);
  });
  it('audit rule.9-7.bosses (10165): an enemy cannot banish, steer, hold back, or stop the Boss: each of these is the penalty instead', () => {
    const g = (mods: RuleSpec['mods']): Op => ({ op: 'grant', to: 'tgt', until: 'nextRoundEnd', rule: { name: 'Held', mods } });
    const all: Op[] = [{ op: 'remove', who: 'tgt', how: 'banished', until: 'nextRoundEnd' } as Op, { op: 'endAct', who: 'tgt', skip: true } as Op, g([{ q: 'noAttack' }]), g([{ q: 'noAct' }]), g([{ q: 'steer', v: 'targets' }]), g([{ q: 'priority', v: 'never' }])];
    for (const o of all) {
      const t = ops(field(['AW'], { W: 'roarer' }, { A: { hp: 60 } }), 'A', [o], 'W');
      expect([t.u('W').at, !!t.u('W').mon!.shaken], JSON.stringify(o)).toEqual([field(['AW'], { W: 'roarer' }).u('W').at, true]);
      t.dice([8, 7, 'Bite'], [8, 3, 'Bite']).start('W'); expect(t.u('A').hp, JSON.stringify(o)).toBe(57);
    }
  });
});

describe('sweep 2: Relentless Assault', () => {
  it('sweep rule.9-7.bosses (10171): a Reaction that leaves 1 AP triggers nothing, and neither does AP that an effect takes away', () => {
    const t = field(['BW......A'], { W: 'tyrant' }, { B: { ap: 2, hp: 90 }, A: { hp: 90 } }, { size: 2 }).say('react.dodge').start('A').end();
    expect([t.u('B').ap, starts(t, 'W')]).toEqual([1, 1]);
    t.start('B').end(); expect(starts(t, 'W')).toBe(2);
    const u = ops(field(['B.......W', '', '', 'A'], { W: 'tyrant' }, { B: { ap: 1, hp: 90 }, A: { hp: 90 } }, { size: 2 }), 'W', [{ op: 'ap', to: 'tgt', n: -1 }], 'B').start('A').end();
    expect([u.u('B').ap, starts(u, 'W')]).toEqual([0, 1]);
  });
});
