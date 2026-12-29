// The audit of the Sorcerer and the Druid (3123 to 3236). Every expected number is worked out from the manuscript; numbers in comments are its lines.
import { beforeAll, describe, expect, it } from 'vitest';
import { C, legal, ready, table, type Table, type Who } from '../kit.ts';
import { preview } from '../../src/engine/preview.ts';
import { flag, sum } from '../../src/engine/query.ts';
import { hideDistance, speed } from '../../src/engine/unit.ts';
import type { Op, PowerSpec, RuleSpec, TargetSpec } from '../../src/engine/types.ts';
import { answered, asks, choose, draft, dueRolls, finish, roll, type Draft } from '../../src/setup/create.ts';
import { gainAsks } from '../../src/setup/advance.ts';

const ID = 'fx.audit-class-6.';
const rule = (name: string, spec: RuleSpec): string => { if (!C.rules.has(ID + name)) C.addRule(ID + name, ID + name, { name, ...spec }); return ID + name; };
const power = (id: string, spec: Omit<PowerSpec, 'id'>): void => { C.powers.delete(id); C.addPower(id, { id, ...spec }); };
const kit = (name: string, target: TargetSpec[] | undefined, ...ops: unknown[]): string => rule(name, { acts: [{ id: 'go', name, cost: {}, ...(target ? { target } : {}), do: ops as Op[] }] });
const go = (name: string): string => `ability:${ID}${name}#act.go`;
const act = (ent: string, a: string): string => `ability:${ent}#act.${a}`;
const FOE: TargetSpec[] = [{ t: 'unit', who: 'enemy', range: 24 }];
const AREA: TargetSpec[] = [{ t: 'area', shape: { rect: [3, 1] }, range: 24 }];
const dmg = (type: string, die = '1d6', to = 'tgt'): Op => ({ op: 'damage', to, roll: die, type } as Op);

/** Sorceries: Tier 1 (Blood Price 1), Tier 2 (Blood Price 2), an area, one with a roll for each of two targets, one of 2d8, and one that lays a zone. */
const BOLT = 'pow.sorcery.chaos-bolt', BIG = 'pow.sorcery.volatile-fireball', BURST = 'pow.sorcery.shardburst', PAIR = 'pow.sorcery.crackling-jolt', TIER0 = 'pow.sorcery.ember-pulse';
const ARCANE = 'pow.arcane.arcane-bolt';
/** Rituals: Tier 1, a roll for each of two targets, a heal for each of two, no damage, and a zone that hurts. */
const LASH = 'pow.druidic.thorn-lash', TWO = 'pow.druidic.thorn-burst', HEAL = 'pow.druidic.renewal', SHOT = 'pow.druidic.thorn-shot', SPIKES = 'pow.druidic.spike-growth';

const powers = (): void => {
  const pair: TargetSpec[] = [FOE[0], { ...FOE[0], distinct: true }];
  power(BOLT, { target: FOE, do: [dmg('fire')] });
  power(BIG, { target: FOE, do: [dmg('fire', '2d8')] });
  power(TIER0, { target: FOE, do: [dmg('fire')] });
  power(BURST, { target: AREA, do: [dmg('slashing', '1d6', 'area')] });
  power(PAIR, { target: pair, do: [dmg('lightning', '1d6', 't0'), dmg('lightning', '1d6', 't1')] });
  power(ARCANE, { target: pair, do: [dmg('arcane', '1d6', 't0'), dmg('arcane', '1d6', 't0')] });
  power(LASH, { target: FOE, do: [dmg('piercing')] });
  power(SHOT, { target: FOE, do: [dmg('piercing')] });
  power(TWO, { target: pair, do: [dmg('piercing', '1d6', 't0'), dmg('piercing', '1d6', 't1')] });
  power(HEAL, { target: [{ t: 'unit', who: 'allyOrSelf', range: 12 }, { t: 'unit', who: 'allyOrSelf', range: 12 }], do: [{ op: 'heal', to: 't0', roll: '1d4' }, { op: 'heal', to: 't1', roll: '1d4' }] });
  power(SPIKES, { target: [{ t: 'area', shape: { rect: [3, 3] }, range: 12 }], do: [{ op: 'zone', at: 'area', until: 'adventure', name: 'Spikes', rule: { name: 'Spikes', on: [{ at: 'actStart', who: 'enemy', do: [dmg('piercing', '1d4')] }] } }] });
};
beforeAll(async () => { await ready('class-6', 'druidic-1'); powers(); rule('full', { mods: [{ q: 'nrgMax', v: 9 }] }); });

const mage = (talents: string[], known: string[], x: Partial<Who> = {}, lvl = 9): Who => ({ plain: [0, 0, 0, 0], ap: 9, nrg: 9, lvl, ...x, rules: [rule('full', {}), ...(x.rules ?? [])], rec: { talents, powers: known, ...x.rec } });
const foe = (x: Partial<Who> = {}): Who => ({ plain: [0, 0, 0, 0], side: 1, hp: 60, ap: 0, ...x });
const pal = (x: Partial<Who> = {}): Who => ({ plain: [0, 0, 0, 0], ...x });
const put = (rows: string[], who: Record<string, Who>): Table => table({ rows, who }).set((s) => { for (const u of s.units) delete u.x?.martial; });
const lost = (t: Table, who: string): number => 20 - t.u(who).hp;
const hurt = (t: Table, who: string): number => 60 - t.u(who).hp;
const has = (t: Table, who: string, c: string): boolean => t.u(who).cond.some((x) => x.c === c);
const avOf = (t: Table, who: string): number => t.u(who).av + sum(t.s, 'av', t.id(who));
const offered = (t: Table, label: string): number => t.asked.filter((q) => q.title.includes(label) || q.options.some((o) => o.label.includes(label))).length;
const buttons = (t: Table): string[] => legal.actions(t.s, t.id('A')).filter((a) => !a.no).map((a) => a.id);
const OK: [number, number] = [20, 15], FAIL: [number, number] = [20, 5];
/** A loss of HP that an ordinary rule would soften. */
const soft = (): string => rule('soft', { mods: [{ q: 'reduceLoss', v: 1 }] });
const T = (x: string): string => `tal.sorcerer.${x}`, D = (x: string): string => `tal.druid.${x}`;

/* ======================================================= the classes */

const seeded = () => { let s = 2654435762 >>> 0; return (n: number): number => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return Math.floor((s / 4294967296) * n); }; };
async function made(set: Record<string, string>) {
  const db = await ready('class-6');
  let d: Draft = draft('h1', 'Testwick');
  for (let n = 0; n < 40; n++) {
    for (const x of dueRolls(d, {})) d = roll(db, d, x, seeded(), {});
    const q = asks(db, d, {}).find((x) => !answered(x) && !x.wait);
    if (!q) break;
    d = choose(db, d, q.id, set[q.id] ?? q.options.filter((o) => !o.no).slice(0, q.need).map((o) => o.id), {});
  }
  return { db, hero: finish(db, d, {}).hero };
}
const HUMAN = { anc: 'anc.human', bg: 'bg.farmer', 'anc.human.versatile': 'STR' };

describe('the classes', () => {
  it.each([
    ['cls.sorcerer (3123): only Tier 1 to 3 Sorceries are learned, and Tier 2 opens at Level 5, not at 3 or 4', 'cls.sorcerer', 'sorcery'],
    ['cls.druid (3178): only Tier 1 to 3 Druidic Rituals are learned, and Tier 2 opens at Level 5, not at 3 or 4', 'cls.druid', 'druidic'],
  ])('%s', async (_n, cls, trad) => {
    const { db, hero } = await made({ ...HUMAN, cls });
    const open = (lvl: number): number[] => { const o = gainAsks(db, { ...hero, lvl }).find((q) => q.id === 'learn')?.options.filter((x) => !x.no).map((x) => db.powers.get(x.id)) ?? []; expect(o.every((p) => p.trad === trad)).toBe(true); return [...new Set(o.map((p) => p.tier))].sort(); };
    // `lvl` is the Level before the one that is gained (3131, 3186).
    expect([open(1), open(2), open(3), open(4), open(6), open(8)]).toEqual([[], [1], [], [1, 2], [1, 2], [1, 2, 3]]);
  });
  it('cls.sorcerer.tier-0-sorceries (3130) and cls.druid.tier-0-druidic-minor-rituals (3185): the three are those of the class in 8.5 and 8.6, and not those of the Ranger (6737)', async () => {
    const a = await made({ ...HUMAN, cls: 'cls.sorcerer' }), b = await made({ ...HUMAN, cls: 'cls.druid' });
    const zero = (x: Awaited<ReturnType<typeof made>>): string[] => x.hero.powers.map((p) => x.db.powers.get(p)).filter((p) => p.tier === 0).map((p) => p.name).sort();
    expect([zero(a), zero(b)]).toEqual([['Blood Flicker', 'Ember Pulse', 'Hex Glare'], ['Pebble Ward', 'Verdant Touch', 'Vine Lash']]);
    expect(zero(a)).toHaveLength(3);
    expect(zero(b)).toHaveLength(3);
  });
  it('cls.sorcerer.starting-sorceries (3131) and cls.druid.starting-druidic-rituals (3186): the first 3 are of Tier 1 and of the tradition', async () => {
    const db = await ready('class-6');
    for (const [cls, trad] of [['cls.sorcerer', 'sorcery'], ['cls.druid', 'druidic']]) {
      let d: Draft = draft('h1', 'Testwick');
      const seen: string[][] = [];
      for (let n = 0; n < 40; n++) {
        for (const x of dueRolls(d, {})) d = roll(db, d, x, seeded(), {});
        const q = asks(db, d, {}).find((x) => !answered(x) && !x.wait);
        if (!q) break;
        if (q.options.length && q.options.every((o) => o.id.startsWith('pow.'))) seen.push([String(q.need), ...new Set(q.options.filter((o) => !o.no).map((o) => { const p = db.powers.get(o.id); return `${p.trad}${p.tier}`; }))]);
        d = choose(db, d, q.id, (({ ...HUMAN, cls }) as Record<string, string>)[q.id] ?? q.options.filter((o) => !o.no).slice(0, q.need).map((o) => o.id), {});
      }
      expect(seen).toEqual([['3', `${trad}1`]]);
    }
  });
  it('pkg.sorcerer.a (3135), pkg.sorcerer.b (3136), pkg.sorcerer.c (3137), pkg.druid.a (3190), pkg.druid.b (3191), pkg.druid.c (3192): the Hero gets that one package, in full, once', async () => {
    const bag = async (cls: string, pkg: string, x = {}): Promise<Record<string, number>> => { const { hero } = await made({ ...HUMAN, ...x, cls, pkg }); const r: Record<string, number> = {}; for (const i of hero.items) r[i.e] = (r[i.e] ?? 0) + i.q; return r; };
    const diff = (a: Record<string, number>, b: Record<string, number>): Record<string, number> => Object.fromEntries([...new Set([...Object.keys(a), ...Object.keys(b)])].map((k) => [k, (a[k] ?? 0) - (b[k] ?? 0)] as const).filter(([, n]) => n));
    const [a, b, c] = [await bag('cls.sorcerer', 'pkg.sorcerer.a'), await bag('cls.sorcerer', 'pkg.sorcerer.b'), await bag('cls.sorcerer', 'pkg.sorcerer.c')];
    expect(diff(a, c)).toEqual({ 'wpn.quarterstaff': 1, 'wpn.sling': -1 });
    expect(diff(b, c)).toEqual({ 'wpn.dagger': 1, 'arm.gambeson': 1, 'wpn.sling': -1 });
    const elf = { anc: 'anc.elf' };
    const [x, y, z] = [await bag('cls.druid', 'pkg.druid.a', elf), await bag('cls.druid', 'pkg.druid.b', elf), await bag('cls.druid', 'pkg.druid.c', elf)];
    expect(diff(y, x)).toEqual({ 'wpn.club': 1, 'shd.wooden-shield': 1, 'gear.bandages': 2, 'wpn.quarterstaff': -1 });
    expect(diff(z, x)).toEqual({ 'wpn.sling': 1, 'wpn.sickle': 1, 'wpn.quarterstaff': -1 });
    // The Druid's first package holds no Bandages, and each of the Sorcerer's holds one.
    expect(diff(a, { ...x, 'arm.leather-coat': (x['arm.leather-coat'] ?? 0) - 1 })['gear.bandages']).toBe(1);
  });
});

/* ======================================================= Sorcerer */

/** The same board, with a "yes" ready for every question that says "may". */
const glad: typeof put = (...x) => put(...x).say(...Array<string>(9).fill('yes'));
describe('Sorcerer Talents', () => {
  it('tal.sorcerer.blood-surge (3141): the added damage meets AV, the loss is not reduced, and it may cost the last HP', () => {
    const t = put(['A...B...'], { A: mage([T('blood-surge')], [BURST], { hp: 5, rules: [soft()] }), B: foe({ av: 4 }) }).start('A').say('yes', '5 HP').dice(OK, [6, 3], [20, 5]);
    t.act(`power:${BURST}`, { at: [4, 0] });
    // Before mitigation: 3 slashing and 5 more, less AV 4.
    expect([t.u('A').hp, hurt(t, 'B')]).toEqual([0, 4]);
  });
  it('3141: again in the next round, and the HP it takes is no Blood Price', () => {
    const t = put(['A.B.....'], { A: mage([T('blood-surge'), T('channel-vitality'), T('blood-vortex'), T('warp-step')], [BOLT]), B: foe() }).start('A').say('yes', '2 HP').dice(OK, [6, 3]);
    t.act(`power:${BOLT}`, 'B');
    expect([lost(t, 'A'), hurt(t, 'B'), t.u('A').nrg, offered(t, 'Warp Step')]).toEqual([2, 5, 8, 0]);
    t.end().round().set((s) => { s.units[0].ap = 9; }).start('A').say('yes', '1 HP').dice(OK, [6, 3]).act(`power:${BOLT}`, 'B');
    expect([lost(t, 'A'), hurt(t, 'B')]).toEqual([3, 9]);
  });
  it('tal.sorcerer.channel-vitality (3142), 3143, 3150, 3151, 3156, 3157: a Blood Price that Infernal Grace takes to 0 is no loss of HP, and sets nothing off', () => {
    const all = ['channel-vitality', 'infernal-grace', 'blood-vortex', 'warp-step', 'living-conduit', 'searing-blood'].map(T);
    const t = put(['A.B.....'], { A: mage(all, [BIG, BOLT]), B: foe() }).start('A').say('yes', 'Searing Blood').dice(FAIL, [8, 2], [8, 3]);
    t.act(`power:${BIG}`, 'B');
    // Living Conduit: 24 HP in place of 20.
    expect([lost(t, 'A') + 4, hurt(t, 'B'), t.u('A').nrg, t.evs('cast').length, offered(t, 'Warp Step'), offered(t, 'Searing Blood')]).toEqual([0, 5, 6, 1, 0, 0]);
  });
  // RC532 3206: "you may reduce that HP loss by 2, minimum 0".
  it('tal.sorcerer.infernal-grace (3143): a success does not use it up', () => {
    const t = glad(['A...B...'], { A: mage([T('infernal-grace')], [BOLT]), B: foe() }).start('A').dice(OK, [6, 2], FAIL, [6, 2], FAIL, [6, 2]);
    for (let i = 0; i < 2; i++) t.act(`power:${BOLT}`, 'B');
    expect(lost(t, 'A')).toBe(0);
    t.act(`power:${BOLT}`, 'B');
    expect(lost(t, 'A')).toBe(1);
  });
  it('tal.sorcerer.burning-soul (3144): each combatant gets it once, also when the Sorcery rolls for each of them (R-77)', () => {
    const t = put(['A...B...', '....C...'], { A: mage([T('burning-soul')], [PAIR]), B: foe(), C: foe() }).start('A').dice(OK, [6, 3], [6, 2]);
    t.act(`power:${PAIR}`, 'B', 'C');
    expect([hurt(t, 'B'), hurt(t, 'C')]).toEqual([3 + 1, 2 + 1]);
  });
  it('3144: two Light weapons together are one attack, and give 1 (R-77)', () => {
    const t = put(['AB......'], { A: mage([T('burning-soul')], [], { rec: { items: [{ e: 'wpn.dagger', q: 1, slot: 'main' }, { e: 'wpn.dagger', q: 1, slot: 'off' }] } }), B: foe() }).start('A').free();
    t.act('attack:0+1', 'B');
    const fire = t.evs('damage.roll').flatMap((e) => e.by as unknown as [string, number][]).filter(([k]) => k === 'fire').reduce((m, [, n]) => m + n, 0);
    expect(fire).toBe(1);
  });
  it('tal.sorcerer.infernal-familiar (3148): each Sorcerer may have one, and it wants the full cost', () => {
    const CALL = act(T('infernal-familiar'), 'call'), who = (): Who => mage([T('infernal-familiar')], []);
    const t = put(['A.......', 'C......B'], { A: who(), C: who(), B: foe() }).start('A').act(CALL, [2, 0]).end().start('C');
    expect(t.no(CALL, [2, 1])).toBeNull();
    t.set((s) => { s.units[t.id('C')].nrg = 1; });
    expect(t.no(CALL, [2, 1])).toMatch(/NRG/);
    t.set((s) => { s.units[t.id('C')].nrg = 2; s.units[t.id('C')].ap = 1; });
    expect(t.no(CALL, [2, 1])).toMatch(/AP/);
  });
  it('tal.sorcerer.volatile-gift (3149): a d8 for a Sorcery of 2d8, and one die for a zone however often it hurts', () => {
    const t = put(['A...B...'], { A: mage([T('volatile-gift')], [BIG]), B: foe() }).start('A').dice(OK, [8, 8], [8, 1], [8, 2], [8, 8]);
    t.act(`power:${BIG}`, 'B');
    expect([hurt(t, 'B'), t.left]).toEqual([8 + 1 + 2 + 8, 0]);
  });
  it('tal.sorcerer.blood-vortex (3150): the near edge of a Large enemy counts, the loss is not reduced, and the last HP of the Sorcerer sets nothing off (R-285, owner)', () => {
    const t = put(['A..W....', '........', '........', '........', 'B.......'], { A: mage([T('blood-vortex')], [BOLT], { hp: 1 }), W: { m: 'mon.ogre', hp: 30, av: 0, rules: [soft()] }, B: foe() }).start('A').dice(FAIL, [20, 5], [6, 2]);
    t.act(`power:${BOLT}`, 'B');
    expect([t.u('A').hp, 30 - t.u('W').hp, hurt(t, 'B')]).toEqual([0, 0, 2]);
  });
  it('tal.sorcerer.warp-step (3151): only to a free square in sight', () => {
    const t = put(['...#..', '.A.#.B', '.C....'], { A: mage([T('warp-step')], [BOLT]), B: foe(), C: pal() });
    t.set((s) => { s.units[t.id('A')].sq = t.sq(2, 1); }).start('A').say('yes').dice(FAIL, [6, 2]);
    power(BOLT, { target: [{ ...FOE[0], los: false }], do: [dmg('fire')] });
    t.act(`power:${BOLT}`, 'B');
    powers();
    const q = t.asked.filter((x) => x.point === 'square').at(-1)!, sq = q.options.map((o) => Number(o.id));
    expect(sq).toContain(t.sq(2, 0));
    // The wall, whoever stands there, and what the wall hides.
    for (const p of [[3, 0], [3, 1], [1, 2], [4, 1], [4, 0]]) expect(sq).not.toContain(t.sq(p[0], p[1]));
  });
  it('tal.sorcerer.cataclysmic-pulse (3155): measured from the space of a Large enemy, once for each, and the chosen one is spared', () => {
    const t = put(['A...W......', '........B..', '.........C.'], { A: mage([T('cataclysmic-pulse')], [BOLT]), W: { m: 'mon.ogre', hp: 40, av: 0 }, B: foe(), C: foe() }).start('A').say('yes', 'yes', 'yes').dice(FAIL, [6, 3], [6, 5]);
    // W stands on columns 4 and 5 and rows 0 and 1: B is 3" from it, and C is more. The failed Check does not keep a Sorcery from damaging.
    t.act(`power:${BOLT}`, 'W');
    expect([40 - t.u('W').hp, hurt(t, 'B'), hurt(t, 'C'), t.left]).toEqual([3, 5, 0, 0]);
  });
  it('3155: of two whom an area has damaged one is chosen, and the other suffers the Pulse', () => {
    const t = put(['A...BC..'], { A: mage([T('cataclysmic-pulse')], [BURST]), B: foe(), C: foe() }).start('A').say('yes', 'yes', 'yes').say('C').dice(OK, [6, 3], [6, 4]);
    t.act(`power:${BURST}`, { at: [5, 0] });
    expect([hurt(t, 'B'), hurt(t, 'C'), t.left]).toEqual([3 + 4, 3, 0]);
  });
  it('tal.sorcerer.living-conduit (3156): Blood Surge and Blood Price in one casting give 1 NRG', () => {
    const t = put(['A...B...'], { A: mage([T('living-conduit'), T('blood-surge')], [BOLT]), B: foe() }).start('A').say('yes', '3 HP').dice(FAIL, [6, 2]);
    t.act(`power:${BOLT}`, 'B');
    expect([24 - t.u('A').hp, t.u('A').nrg]).toEqual([4, 9 - 1 + 1]);
  });
  it('tal.sorcerer.searing-blood (3157): 3 more to each target of an area, Tier 0 too, and never without the NRG', () => {
    // A Tier 0 Sorcery that strikes every enemy with one roll.
    power(TIER0, { do: [dmg('fire', '1d6', 'enemies(self, 24)')] });
    const t = put(['A...BC..'], { A: mage([T('searing-blood')], [BOLT, TIER0]), B: foe(), C: foe() }).start('A').say('Searing Blood', 'Ember Pulse').dice(FAIL, OK, [6, 2], [6, 1]);
    t.act(`power:${BOLT}`, 'B');
    powers();
    expect([t.evs('cast').length, hurt(t, 'B'), hurt(t, 'C'), t.left]).toEqual([2, 2 + 3 + 1, 2 + 3, 0]);
    const poor = put(['A...B...'], { A: mage([T('searing-blood')], [BOLT], { nrg: 1 }), B: foe() }).start('A').say('Searing Blood').dice(FAIL, [6, 1]);
    poor.act(`power:${BOLT}`, 'B');
    expect([poor.evs('cast').length, poor.u('A').nrg]).toEqual([1, 0]);
  });
});

/* ======================================================= Druid */

const WS = D('wild-shape'), GS = D('great-shape');
const LONG = { e: 'wpn.longsword', q: 1, slot: 'main' as const };
const druid = (lvl = 1, talents: string[] = [WS], x: Partial<Who> = {}, pick?: string): Who => ({ plain: [1, 2, 0, 3], ap: 9, nrg: 9, lvl, ...x, rules: [rule('full', {}), ...(x.rules ?? [])], rec: { talents: pick ? [...talents, GS] : talents, items: [LONG], ...(pick ? { picks: { [GS]: pick } } : {}), ...x.rec } });
const shape = (t: Table, id: string): Table => t.act(act(WS, id));
const nat = (id: string, n: string): string => `nat:${WS}.${id}.${n}`;

describe('Druid Talents', () => {
  it('tal.druid.wild-shape (3196): a Ritual that failed was cast, a Sorcery is none, and a form that ended in the activation of an enemy stops nothing', () => {
    const t = put(['A...B...'], { A: mage([WS], [LASH, BOLT]), B: foe() }).start('A').dice(OK, [6, 1], FAIL);
    t.act(`power:${BOLT}`, 'B');
    expect(t.no(act(WS, 'wolf'))).toBeNull();
    t.act(`power:${LASH}`, 'B');
    expect(t.no(act(WS, 'wolf'))).toBeTruthy();
    t.end().start('A').act(act(WS, 'wolf')).end().start('B').dice([20, 10]).run((g) => { g.push('lose', { u: t.id('A'), n: 99, by: -1, sid: -1, ent: 'rule.5' }); });
    expect(t.u('A').form).toBeUndefined();
    t.end().set((s) => { const u = s.units[t.id('A')]; u.hp = 9; u.cond = []; }).start('A');
    expect(t.no(act(WS, 'wolf'))).toBeNull();
  });
  it('tal.druid.verdant-ward (3197): one pool of 8 for all that a Power deals, for that ally alone', () => {
    const t = put(['A.C..B', '..D...'], { A: mage([D('verdant-ward')], []), C: pal(), D: pal(), B: foe({ ap: 9, nrg: 9, rec: { powers: [ARCANE] } }) }).start('B').say('Verdant Ward').dice(OK, [6, 5], [6, 5]);
    t.act(`power:${ARCANE}`, 'C', 'D');
    // 5 and 5 less 8 (1439).
    expect([lost(t, 'C'), t.u('A').ap]).toEqual([2, 7]);
  });
  it('tal.druid.thornwhip (3198): AV reduces it, somebody whom it fells is not Pulled, and a Pull ends beside the Druid', () => {
    const LASH_IT = act(D('thornwhip'), 'lash'), who = { ...mage([D('thornwhip')], []), plain: [0, 0, 0, 3] as [number, number, number, number] };
    const t = put(['A.B.....'], { A: who, B: foe({ av: 2 }) }).start('A').say('yes').dice([6, 4]);
    t.act(LASH_IT, 'B');
    expect([hurt(t, 'B'), t.u('B').sq]).toEqual([4 + 3 - 2, t.sq(1, 0)]);
    const k = put(['A....B..'], { A: who, B: { m: 'mon.goblin', hp: 1 } }).start('A').dice([6, 4]);
    k.act(LASH_IT, 'B');
    expect([k.u('B').at === 'in', offered(k, 'Pull')]).toEqual([false, 0]);
  });
  it("tal.druid.natures-recovery (3199): each target gets 3 more, also when the Ritual rolls for each of them (R-77)", () => {
    const t = put(['AC....B.'], { A: mage([D('natures-recovery')], [HEAL], { hp: 1 }), C: pal({ hp: 1 }), B: foe() }).start('A').dice(OK, [4, 2], [4, 1]);
    t.act(`power:${HEAL}`, 'A', 'C');
    expect([t.u('A').hp, t.u('C').hp]).toEqual([1 + 2 + 3, 1 + 1 + 3]);
  });
  it('tal.druid.stormcaller (3203): a second casting that fails does not give the zone of the first another die', () => {
    const t = put(['A...B...'], { A: mage([D('stormcaller')], [SPIKES]), B: foe() }).set((s) => { s.units[0].nrg = 18; }).start('A').dice(OK);
    t.act(`power:${SPIKES}`, { at: [4, 0] }).dice([4, 2], [8, 5]).end().start('B');
    expect([hurt(t, 'B'), t.left]).toEqual([7, 0]);
    t.end().round().set((s) => { s.units[0].ap = 9; }).start('A').dice(FAIL).act(`power:${SPIKES}`, { at: [4, 0] }).dice([4, 2]).end().start('B');
    expect([hurt(t, 'B'), t.left]).toEqual([9, 0]);
  });
  it('tal.druid.packspeaker (3204): an Animal Companion of the Druid too, and no Hireling (R-85)', () => {
    const run = (kind: 'hireling' | 'companion', mine: boolean): number => {
      const t = put(['A.HB'], { A: mage([D('packspeaker')], []), H: { hire: 'hire.sellsword' }, B: foe() }).set((s) => { const u = s.units[1]; u.kind = kind; u.x = mine ? { ...u.x, own: s.units[0].id } : {}; });
      return speed(t.s, t.u('H')) - t.u('H').spd;
    };
    expect(run('companion', true) - run('companion', false)).toBe(2);
    expect(run('hireling', true)).toBe(run('hireling', false));
  });
  it('tal.druid.barkskin (3205): twice is still 1 AV and 5 Temporary HP', () => {
    const t = put(['A......B'], { A: mage([D('barkskin')], []), B: foe() }).start('A').act(act(D('barkskin'), 'bark')).act(act(D('barkskin'), 'bark'));
    expect([avOf(t, 'A'), t.u('A').thp]).toEqual([1, 5]);
  });
  it('tal.druid.rootsnare (3206): not through a wall, and a Monster stands still until the round ends', () => {
    const SNARE = act(D('rootsnare'), 'snare');
    const t = put(['A.#.B', '.....', 'W....'], { A: mage([D('rootsnare')], []), B: foe(), W: { m: 'mon.goblin', hp: 30 } }).start('A');
    expect(t.no(SNARE, 'B')).toBeTruthy();
    t.act(SNARE, 'W');
    expect(has(t, 'W', 'immobilized')).toBe(true);
    const at = t.u('W').sq;
    t.end().free().start('W');
    expect(t.u('W').sq).toBe(at);
  });
  it('tal.druid.great-shape (3210): the AV is there in a Novice Form too, and goes with it', () => {
    const t = put(['.....', '.A...', '....B'], { A: druid(9, [WS], {}, 'bear'), B: foe() }).start('A');
    shape(t, 'wolf');
    expect(avOf(t, 'A')).toBe(1 + 1);
    t.act(act(WS, 'end'));
    expect(avOf(t, 'A')).toBe(0);
  });
  it('tal.druid.wrath-of-the-wild (3211): each combatant gets 3 more, also when the Ritual rolls for each of them (R-77)', () => {
    const t = put(['A...B...', '....C...'], { A: mage([D('wrath-of-the-wild')], [TWO]), B: foe(), C: foe() }).start('A').dice(OK, [6, 3], [6, 2]);
    t.act(`power:${TWO}`, 'B', 'C');
    expect([hurt(t, 'B'), hurt(t, 'C')]).toEqual([3 + 3, 2 + 3]);
  });
  it('tal.druid.circle-renewal (3212): not offered without the 3 NRG or the AP, once for each casting, and at exactly 6"', () => {
    const who = (x: Partial<Who>): Record<string, Who> => ({ A: mage([D('circle-renewal')], [SHOT], x), C: pal(), D: pal(), B: foe() });
    const rows = ['A........B', '......C...', '.......D..'];
    const t = put(rows, who({ nrg: 3 })).start('A').say('yes').dice(OK, [6, 2]);
    t.act(`power:${SHOT}`, 'B');
    expect([t.u('C').thp, t.u('A').nrg, offered(t, 'Circle Renewal')]).toEqual([0, 2, 0]);
    // C is 6 squares across and 1 down: 6.5". D is farther. Move the Druid one square, and C is within 6".
    const near = put(rows, who({})).set((s) => { s.units[0].sq = 1; }).start('A').say('yes').dice(OK, [6, 2]);
    near.act(`power:${SHOT}`, 'B');
    expect([near.u('C').thp, near.u('D').thp]).toEqual([5, 0]);
  });
});

describe('the Wild Shape Rules and the forms', () => {
  const SHIELD = { e: 'shd.wooden-shield', q: 1, slot: 'off' as const };
  it('rule.6-13.wild-shape-forms (3216): shield AV and weapon Talents rest, and nothing in the hands or the bag can be used', () => {
    const bag = [LONG, SHIELD, { e: 'pot.healing-potion', q: 1 }, { e: 'gear.bandages', q: 1 }];
    const t = put(['AB......', '..C.....'], { A: druid(1, [WS, T('burning-soul')], { rec: { items: bag } }), B: foe(), C: pal() }).start('A');
    shape(t, 'boar');
    expect([avOf(t, 'A') + sum(t.s, 'shieldAv', t.id('A')), flag(t.s, 'canParry', t.id('A'))]).toEqual([2, false]);
    // Burning Soul is for weapon attacks: 4 + SPI 3.
    t.dice([6, 4]).act(nat('boar', 'tusks'), 'B');
    expect(hurt(t, 'B')).toBe(7);
    expect(buttons(t).filter((b) => /^(attack|power|item|trip:|reload|bandage|gear)/.test(b) && !/^trip:-/.test(b))).toEqual([]);
    expect(buttons(t)).toContain('push');
  });
  it('3220: a Reaction Power is no Reaction in a form', () => {
    const REFLEX = 'pow.druidic.primal-reflex';
    const asked = (form: boolean): number => {
      const t = put(['AB......'], { A: druid(5, [WS], { rec: { powers: [REFLEX], items: [] } }), B: foe({ ap: 3, rec: { items: [LONG] } }) }).start('A');
      if (form) shape(t, 'wolf');
      t.end().start('B').free().act('attack:0', 'A');
      return offered(t, 'Primal Reflex') ? 1 : 0;
    };
    expect([asked(false), asked(true)]).toEqual([1, 0]);
  });
  it('3218: a natural attack counts for Multiple Attacks, and a Bow cannot be reloaded by a paw', () => {
    const t = put(['AB......'], { A: druid(1, [WS], { rec: { items: [{ e: 'wpn.light-crossbow', q: 1, slot: 'both' as const }] } }), B: foe() }).set((s) => { for (const w of s.units[0].weapons as { loaded?: boolean }[]) w.loaded = false; }).start('A');
    shape(t, 'wolf');
    expect(buttons(t).filter((b) => b.startsWith('reload'))).toEqual([]);
    const ap = (): number => t.u('A').ap;
    const a = ap(); t.free().act(nat('wolf', 'bite'), 'B'); const b = ap(); t.act(nat('wolf', 'bite'), 'B');
    expect([a - b, b - ap()]).toEqual([1, 1]);
  });
  it('tal.druid.wild-shape.wolf (3230): the Druid is no ally of their own, a Hireling is one, and the 2 are piercing', () => {
    const t = put(['AB', '.H'], { A: druid(), H: { hire: 'hire.porter' }, B: foe() }).start('A');
    shape(t, 'wolf').dice([6, 4]).act(nat('wolf', 'bite'), 'B');
    expect([hurt(t, 'B'), t.evs('damage').at(-1)!.parts.every((p: { type: string }) => p.type === 'piercing')]).toEqual([9, true]);
  });
  it('tal.druid.wild-shape.boar (3231): no Push when AV stops it all, none after a crooked way, and one along a diagonal', () => {
    const av = put(['A...B...'], { A: druid(), B: foe({ av: 20 }) }).start('A');
    shape(av, 'boar').move(3, 0).dice([6, 4]).act(nat('boar', 'tusks'), 'B');
    expect(av.u('B').sq).toBe(av.sq(4, 0));
    const bent = put(['....', 'A.B.', '....'], { A: druid(), B: foe() }).start('A');
    shape(bent, 'boar').move(3, 1, [1, 0], [2, 0]).dice([6, 4]).act(nat('boar', 'tusks'), 'B');
    expect(bent.u('B').sq).toBe(bent.sq(2, 1));
    const diag = put(['A.....', '......', '......', '...B..', '......'], { A: druid(), B: foe() }).start('A');
    // Two diagonal steps are 3" (1.5" each).
    shape(diag, 'boar').move(2, 2).dice([6, 4]).act(nat('boar', 'tusks'), 'B');
    expect([diag.sq(3, 4), diag.sq(4, 3), diag.sq(4, 4)]).toContain(diag.u('B').sq);
  });
  it('tal.druid.wild-shape.great-eagle (3232): the Talons are 1d4 slashing, and it flies 10"', () => {
    const t = put(['......', 'B.....', '......', '..A...', '......'], { A: druid(), B: foe() }).start('A');
    shape(t, 'great-eagle');
    // A Large body beside B, wherever the 2" square has come to lie.
    t.set((s) => { s.units[t.id('A')].sq = t.sq(1, 1); }).dice([4, 3]).act(nat('great-eagle', 'talons'), 'B');
    expect([hurt(t, 'B'), speed(t.s, t.u('A'), 'fly')]).toEqual([3 + 3, 20]);
  });
  it('tal.druid.wild-shape.lynx (3233): the Claws are 1d4 slashing, and without the form the Hide distance in Cover is not 0"', () => {
    const t = put(['A.B', 'c..'], { A: druid(), B: foe() }).start('A');
    expect(hideDistance(t.s, t.u('A'), t.u('B'))).toBeGreaterThan(0);
    shape(t, 'lynx').move(1, 0).dice([4, 2]).act(nat('lynx', 'claws'), 'B');
    expect(hurt(t, 'B')).toBe(2 + 3);
  });
  it('tal.druid.wild-shape.bear (3234): a Monster falls Prone without a roll, nobody checks when nothing is damaged, and not even an ally moves a Bear', () => {
    const drag = kit('drag', [{ t: 'unit', who: 'any', range: 24 }], { op: 'pull', to: 'tgt', d: 2 });
    const t = put(['AW....', '......', '....C.'], { A: druid(9, [WS], {}, 'bear'), W: { m: 'mon.goblin', hp: 40, av: 0 }, C: pal({ rules: [drag] }) }).start('A');
    shape(t, 'bear').dice([8, 3], [8, 2]).act(nat('bear', 'maul'), 'W');
    expect([has(t, 'W', 'prone'), t.left]).toEqual([true, 0]);
    t.end().free().start('C').act(go('drag'), 'A');
    expect(t.u('A').sq).toBe(t.sq(0, 0));
    const n = put(['AB....'], { A: druid(9, [WS], {}, 'bear'), B: foe({ av: 30 }) }).start('A');
    shape(n, 'bear').dice([8, 3], [8, 2]).act(nat('bear', 'maul'), 'B');
    expect([has(n, 'B', 'prone'), n.left]).toEqual([false, 0]);
  });
  it('tal.druid.wild-shape.stag (3235): the charge serves for a second Antlers attack, and AV that stops it all stops the Push', () => {
    const t = put(['A....B....'], { A: druid(9, [WS], {}, 'stag'), B: foe({ av: 30 }) }).start('A');
    shape(t, 'stag').move(4, 0).dice([8, 3], [8, 2], [8, 4]).act(nat('stag', 'antlers'), 'B');
    expect([t.left, t.u('B').sq]).toEqual([0, t.sq(5, 0)]);
    t.set((s) => { s.units[1].av = 0; }).dice([8, 3], [8, 2], [8, 4], [8, 8]).act(nat('stag', 'antlers'), 'B');
    // Multiple Attacks: Disadvantage, so the 8 is dropped.
    expect([hurt(t, 'B'), t.u('B').sq]).toEqual([12, t.sq(7, 0)]);
  });
  it('tal.druid.wild-shape.lion (3236): no Shift when nobody falls, and none when it is declined', () => {
    const t = put(['AB....'], { A: druid(9, [WS], {}, 'lion'), B: foe() }).start('A');
    shape(t, 'lion').dice([8, 2], [8, 3], [8, 4]).act(nat('lion', 'pounce'), 'B');
    expect(t.asked.filter((q) => q.domain === 'path')).toHaveLength(0);
    const k = put(['AB....'], { A: druid(9, [WS], {}, 'lion'), B: foe({ hp: 1 }) }).start('A');
    shape(k, 'lion').dice([8, 2], [8, 3], [8, 4], [20, 10]).act(nat('lion', 'pounce'), 'B');
    // A Hero at 0 HP has been reduced to 0 HP too.
    expect([k.evs('damage').length, k.asked.filter((q) => q.domain === 'path').length, k.u('A').sq]).toEqual([1, 1, k.sq(0, 0)]);
  });
});

/* ======================================================= the second audit */

describe('the corrections, once more', () => {
  const CHAIN = [{ ...FOE[0] }, { t: 'unit', who: 'enemy', range: 24, n: 2, upTo: true, distinct: true } as TargetSpec];
  /** Chain Shock (6495): a roll for the first target, and one that the others share. */
  const chain = (id: string, type: string): void => power(id, { target: CHAIN, do: [dmg(type, '1d6', 't0'), dmg(type, '1d6', 't1')] });
  const thorns = (hit: Op[] = []): Omit<PowerSpec, 'id'> => ({ target: [{ t: 'area', shape: { rect: [3, 3] }, range: 12 }], do: [...hit, { op: 'zone', at: 'area', until: 'adventure', name: 'Embers', rule: { name: 'Embers', on: [{ at: 'actStart', who: 'enemy', do: [dmg('fire', '1d4')] }] } }] });
  const again = (t: Table): Table => t.set((s) => { s.units[0].ap = 9; s.units[0].nrg = 18; });

  it('closer 3144: a second roll that two targets share gives each of them 1, and the next Sorcery gives it anew', () => {
    chain(PAIR, 'lightning');
    const t = put(['A...B...', '....C...', '........', '........', 'D.......'], { A: mage([T('burning-soul')], [PAIR, BOLT]), B: foe(), C: foe(), D: foe() }).start('A').dice(OK, [6, 3], [6, 2], OK, [6, 4]);
    t.act(`power:${PAIR}`, 'B', ['C', 'D']).act(`power:${BOLT}`, 'B');
    powers();
    expect([hurt(t, 'B'), hurt(t, 'C'), hurt(t, 'D')]).toEqual([3 + 1 + 4 + 1, 2 + 1, 2 + 1]);
  });
  it('closer 3144: a thrown weapon and a Sorcery that burns the ground have it', () => {
    power(BURST, thorns());
    const t = put(['A...B...'], { A: mage([T('burning-soul')], [BURST], { rec: { items: [{ e: 'wpn.handaxe', q: 1, slot: 'main' }] } }), B: foe() }).start('A').dice(OK);
    t.act(`power:${BURST}`, { at: [4, 0] }).dice([4, 2]).end().start('B');
    expect(hurt(t, 'B')).toBe(2 + 1);
    t.end().start('A').free().act('attack:0:thrown', 'B');
    powers();
    const fire = t.evs('damage.roll').at(-1)!.by as unknown as [string, number][];
    expect(fire.filter(([k]) => k === 'fire')).toEqual([['fire', 1]]);
  });
  it('closer 3211: the second roll is shared by two, Tier 0 gives nothing, a Sorcery gives nothing, and the next casting gives it anew', () => {
    chain(TWO, 'piercing');
    const t = put(['A...B...', '....C...', '........', '........', 'D.......'], { A: mage([D('wrath-of-the-wild')], [TWO, SHOT, BOLT]), B: foe(), C: foe(), D: foe() }).set((s) => { s.units[0].nrg = 18; s.units[0].ap = 12; }).start('A').dice(OK, [6, 3], [6, 2], OK, [6, 1], OK, [6, 1], OK, [6, 4], [6, 2]);
    t.act(`power:${TWO}`, 'B', ['C', 'D']);
    expect([hurt(t, 'B'), hurt(t, 'C'), hurt(t, 'D')]).toEqual([3 + 3, 2 + 3, 2 + 3]);
    t.act(`power:${SHOT}`, 'B').act(`power:${BOLT}`, 'B');
    expect(hurt(t, 'B')).toBe(6 + 1 + 1);
    t.act(`power:${TWO}`, 'B', ['C']);
    powers();
    expect([hurt(t, 'B'), hurt(t, 'C'), hurt(t, 'D')]).toEqual([8 + 4 + 3, 5 + 2 + 3, 5]);
  });
  it('closer 3199: A, C, and A again get 3 each and no more, the next casting gives it anew, and the Ritual of another Druid does not', () => {
    power(HEAL, { target: [{ t: 'unit', who: 'allyOrSelf', range: 12 }, { t: 'unit', who: 'allyOrSelf', range: 12 }], do: [{ op: 'heal', to: 't0', roll: '1d4' }, { op: 'heal', to: 't1', roll: '1d4' }, { op: 'heal', to: 't0', roll: '1d4' }] });
    const t = put(['AC....B.'], { A: mage([D('natures-recovery')], [HEAL], { hp: 1 }), C: mage([], [HEAL], { hp: 1 }), B: foe() }).start('A').dice(OK, [4, 1], [4, 2], [4, 1]);
    t.act(`power:${HEAL}`, 'A', 'C');
    expect([t.u('A').hp, t.u('C').hp]).toEqual([1 + 1 + 3 + 1, 1 + 2 + 3]);
    t.dice(OK, [4, 1], [4, 1], [4, 1]).act(`power:${HEAL}`, 'C', 'A');
    expect([t.u('A').hp, t.u('C').hp]).toEqual([6 + 1 + 3, 6 + 1 + 3 + 1]);
    t.end().start('C').dice(OK, [4, 1], [4, 1], [4, 1]).act(`power:${HEAL}`, 'C', 'A');
    powers();
    expect([t.u('A').hp, t.u('C').hp]).toEqual([11, 13]);
  });
  it('closer 3203: two zones of the same Ritual have a die each, and the first does not take that of the second', () => {
    const t = again(put(['A...B....C..'], { A: mage([D('stormcaller')], [SPIKES]), B: foe(), C: foe() })).start('A').dice(OK);
    t.act(`power:${SPIKES}`, { at: [4, 0] }).dice([4, 2], [8, 5]).end().start('B');
    expect([hurt(t, 'B'), t.left]).toEqual([2 + 5, 0]);
    again(t.end()).start('A').dice(OK).act(`power:${SPIKES}`, { at: [9, 0] }).dice([4, 1]).end().start('B');
    expect([hurt(t, 'B'), t.left]).toEqual([7 + 1, 0]);
    t.dice([4, 3], [8, 6]).end().start('C');
    expect([hurt(t, 'C'), t.left]).toEqual([3 + 6, 0]);
    t.dice([4, 3]).end().start('C');
    expect([hurt(t, 'C'), t.left]).toEqual([9 + 3, 0]);
  });
  it('closer 3203: both castings before either zone hurts, and each still gives its own die', () => {
    const t = again(put(['A...B....C..'], { A: mage([D('stormcaller')], [SPIKES]), B: foe(), C: foe() })).start('A').dice(OK, OK);
    t.act(`power:${SPIKES}`, { at: [4, 0] }).act(`power:${SPIKES}`, { at: [9, 0] }).dice([4, 2], [8, 5]).end().start('B');
    t.dice([4, 3], [8, 6]).end().start('C');
    expect([hurt(t, 'B'), hurt(t, 'C'), t.left]).toEqual([7, 9, 0]);
  });
  it('closer 3149: a Critical Hit in each of two zones of a Sorcery gives a die each, once, and a casting that gave it leaves none for its zone', () => {
    power(BURST, thorns());
    const t = again(put(['A...B....C..'], { A: mage([T('volatile-gift')], [BURST]), B: foe(), C: foe() })).start('A').dice(OK, OK);
    t.act(`power:${BURST}`, { at: [4, 0] }).act(`power:${BURST}`, { at: [9, 0] }).dice([4, 4], [4, 1], [4, 2]).end().start('B');
    expect([hurt(t, 'B'), t.left]).toEqual([4 + 1 + 2, 0]);
    t.dice([4, 4], [4, 1]).end().start('B');
    expect([hurt(t, 'B'), t.left]).toEqual([7 + 5, 0]);
    t.dice([4, 4], [4, 1], [4, 3]).end().start('C');
    expect([hurt(t, 'C'), t.left]).toEqual([4 + 1 + 3, 0]);
    power(BURST, thorns([dmg('fire', '1d6', 'area')]));
    const k = again(put(['A...B...'], { A: mage([T('volatile-gift')], [BURST]), B: foe() })).start('A').dice(OK, [6, 6], [6, 1], [6, 2]);
    k.act(`power:${BURST}`, { at: [4, 0] }).dice([4, 4], [4, 1]).end().start('B');
    powers();
    expect([hurt(k, 'B'), k.left]).toEqual([9 + 5, 0]);
  });
  it('closer 3220: a scroll that is a Reaction rests in a form and is back after it, while the Reaction of a Talent stays', () => {
    const SCROLL = 'scr.arcane.t1.scroll-of-shield';
    const run = (form: boolean, back = false): [number, number] => {
      const t = put(['AB......', 'C.......'], { A: druid(5, [WS, D('verdant-ward')], { rec: { items: [{ e: SCROLL, q: 1 }] } }), C: pal(), B: foe({ ap: 9, rec: { items: [LONG] } }) }).start('A');
      if (form) shape(t, 'wolf');
      if (back) t.act(act(WS, 'end'));
      t.end().start('B').free().act('attack:0', 'A').act('attack:0', 'C');
      return [offered(t, 'Scroll of Shield') ? 1 : 0, offered(t, 'Verdant Ward') ? 1 : 0];
    };
    expect([run(false), run(true), run(true, true)]).toEqual([[1, 1], [0, 1], [1, 1]]);
  });
});

describe('the sweep: rows that were corrected, audited by somebody else', () => {
  it('tal.sorcerer.volatile-gift (3149): only the roll that scored the Critical Hit counts, so an enemy of the other roll is no choice, and each casting has its own', () => {
    const t = put(['A...B...', '........', '........', '....C...'], { A: mage([T('volatile-gift')], [PAIR]), B: foe(), C: foe() }).start('A');
    // B: 2. C: 6, exploding for 3, and the bonus die, whose 6 does not explode.
    for (const n of [1, 2]) {
      t.dice(OK, [6, 2], [6, 6], [6, 3], [6, 6]).act(`power:${PAIR}`, 'B', 'C');
      expect([n, hurt(t, 'B'), hurt(t, 'C'), t.left]).toEqual([n, 2 * n, 15 * n, 0]);
    }
    // Critical Hits in both rolls, and one die for the casting.
    t.dice(OK, [6, 6], [6, 1], [6, 2], [6, 6], [6, 1]).act(`power:${PAIR}`, 'B', 'C');
    expect([hurt(t, 'B') - 4, hurt(t, 'C') - 30, t.left]).toEqual([9, 7, 0]);
  });
  it('tal.sorcerer.blood-surge (3141): "affected by that roll": when the Sorcery rolls for a second enemy, the first is no choice any more', () => {
    const t = put(['A...B...', '........', '........', '....C...'], { A: mage([T('blood-surge')], [PAIR]), B: foe(), C: foe() }).start('A').say('no', 'yes', '3 HP');
    t.dice(OK, [6, 2], [6, 4]).act(`power:${PAIR}`, 'B', 'C');
    expect([hurt(t, 'B'), hurt(t, 'C'), t.left]).toEqual([2, 4 + 3, 0]);
    expect(t.asked.filter((q) => /which enemy/.test(q.title))).toEqual([]);
  });
  it('tal.sorcerer.blood-vortex (3150): a preview promises the exact chance, Disadvantage against a Monster of a higher Level included, and does not round it', () => {
    const p = power('pow.sorcery.hex-glare', { target: [{ t: 'unit', who: 'enemy', range: 8 }], do: [{ op: 'check', who: 't0', ab: 'SPI', fail: [{ op: 'cond', to: 'tgt', c: 'blinded' }] }] });
    const t = put(['A.W..', '.....'], { A: mage([T('blood-vortex')], [p ?? 'pow.sorcery.hex-glare'], { plain: [0, 0, 0, 3] }, 1), W: { m: 'mon.ogre' } }).start('A');
    // SPI 3 passes from a 9 on, 12 in 20, and twice so with Disadvantage: 1 HP in 1 - 0.36 of the castings.
    expect(preview(t.s, t.id('A'), t.decl('power:pow.sorcery.hex-glare', ['W'])).odds[0].avg).toBeCloseTo(0.64, 9);
  });
  it('tal.druid.stormcaller (3203): an ally in the area is no choice, the die has the type of the Ritual, and the next casting has another', () => {
    power(SHOT, { target: [{ ...AREA[0], hits: 'any' } as TargetSpec], do: [dmg('piercing', '1d6', 'area')] });
    const go = (rules: string[]): Table => put(['A...CB..'], { A: mage([D('stormcaller')], [SHOT]), B: foe({ rules }), C: pal() }).start('A').dice(OK, [6, 3], [8, 5]).act(`power:${SHOT}`, { at: [5, 0] });
    const t = go([]);
    expect(offered(t, 'Stormcaller')).toBe(0);
    expect([hurt(t, 'B'), lost(t, 'C'), t.left]).toEqual([3 + 5, 3, 0]);
    t.dice(OK, [6, 1], [8, 2]).act(`power:${SHOT}`, { at: [5, 0] });
    expect([hurt(t, 'B'), lost(t, 'C'), t.left]).toEqual([8 + 3, 4, 0]);
    const proof = go([rule('no-piercing', { mods: [{ q: 'immune', v: 'piercing' }] })]);
    powers();
    expect([hurt(proof, 'B'), lost(proof, 'C')]).toEqual([0, 3]);
  });
});

describe('the second sweep', () => {
  it('tal.sorcerer.blood-surge (3141): of an area only those of that roll may be chosen, the other gets nothing more, 5 HP are the most at Level 9, and it is over for the round', () => {
    const t = put(['A...BC..', '........', '.......D'], { A: mage([T('blood-surge')], [BURST]), B: foe(), C: foe(), D: foe() }), was = t.u('A').hp;
    t.start('A').say('yes', String(t.id('C')), '5 HP').dice(OK, [6, 3]).act(`power:${BURST}`, { at: [4, 0] });
    const q = t.asked.find((x) => /which enemy/.test(x.title));
    expect(q === undefined || !q.options.some((o) => o.id === String(t.id('D')))).toBe(true);
    expect([hurt(t, 'B') + hurt(t, 'C'), Math.abs(hurt(t, 'B') - hurt(t, 'C')), hurt(t, 'D'), was - t.u('A').hp]).toEqual([11, 5, 0, 5]);
    expect(t.asked.some((x) => x.options.some((o) => /6 HP/.test(o.label)))).toBe(false);
    const n = t.asked.length;
    t.say('yes').dice(OK, [6, 2]).act(`power:${BURST}`, { at: [4, 0] });
    expect(t.asked.slice(n).some((x) => /Blood Surge/.test(x.title))).toBe(false);
    expect(hurt(t, 'B') + hurt(t, 'C')).toBe(15);
  });
  it('tal.sorcerer.volatile-gift (3149): of two enemies in an area one alone has the die', () => {
    const t = put(['A...BC..'], { A: mage([T('volatile-gift')], [BURST]), B: foe(), C: foe() }).start('A').dice(OK, [6, 6], [6, 1], [6, 4]);
    t.act(`power:${BURST}`, { at: [4, 0] });
    expect([hurt(t, 'B') + hurt(t, 'C'), Math.abs(hurt(t, 'B') - hurt(t, 'C')), t.left]).toEqual([7 + 7 + 4, 4, 0]);
  });
});

describe('sweep 2: the flat bonus of a zone (R-77)', () => {
  const zone = (type: string): Op => ({ op: 'zone', at: 'area', until: 'adventure', name: 'Ground', rule: { name: 'Ground', on: [{ at: 'actStart', who: 'enemy', do: [dmg(type, '1d4')] }] } } as Op);
  const FIELD: TargetSpec[] = [{ t: 'area', shape: { rect: [3, 3] }, range: 12 }];
  const go2 = (talent: string, id: string, n: number, type: string): void => {
    power(id, { target: FIELD, do: [zone(type)] });
    const t = put(['A...B...', '....C...'], { A: mage([talent], [id]), B: foe(), C: foe() }).set((s) => { s.units[0].nrg = 18; }).start('A').dice(OK).act(`power:${id}`, { at: [4, 0] });
    t.dice([4, 2]).end().start('B'); expect(hurt(t, 'B')).toBe(2 + n);
    t.dice([4, 1]).end().start('C'); expect(hurt(t, 'C')).toBe(1 + n);
    // The same casting, a round later: nothing more for B. A new casting gives it anew.
    t.end().round().dice([4, 2]).start('B'); expect(hurt(t, 'B')).toBe(4 + n);
    t.end().start('A').dice(OK).act(`power:${id}`, { at: [4, 0] }).free().end().start('B');
    expect(hurt(t, 'B')).toBeGreaterThanOrEqual(4 + 2 * n + 1);
    // Who was hurt by the casting itself has had it.
    power(id, { target: FIELD, do: [dmg(type, '1d4', 'area'), zone(type)] });
    const u = put(['A...B...'], { A: mage([talent], [id]), B: foe() }).start('A').dice(OK, [4, 2]).act(`power:${id}`, { at: [4, 0] });
    expect(hurt(u, 'B')).toBe(2 + n);
    u.dice([4, 1]).end().start('B'); expect([hurt(u, 'B'), u.left]).toEqual([3 + n, 0]);
    powers();
  };
  it('sweep tal.druid.wrath-of-the-wild (3211): 3 once for each casting and combatant, also when its zone hurts them again', () => { go2(D('wrath-of-the-wild'), SPIKES, 3, 'piercing'); });
  it('sweep tal.sorcerer.burning-soul (3144): 1 once for each casting and combatant, also when its zone hurts them again', () => { go2(T('burning-soul'), BURST, 1, 'slashing'); });
});

describe('sweep 3: Burning Soul and Wrath of the Wild', () => {
  const FIELD: TargetSpec[] = [{ t: 'area', shape: { rect: [3, 3] }, range: 12 }];
  const twice = (talent: string, id: string, n: number, type: string): void => {
    power(id, { target: FIELD, do: [{ op: 'zone', at: 'area', until: 'adventure', name: 'Ground', rule: { name: 'Ground', stack: true, on: [{ at: 'actStart', who: 'enemy', do: [dmg(type, '1d4')] }] } } as Op] });
    const t = put(['A...B...', 'D.......'], { A: mage([talent], [id]), D: mage([], [id]), B: foe() }).set((s) => { for (const u of s.units) u.nrg = 18; });
    t.start('A').dice(OK, OK).act(`power:${id}`, { at: [4, 0] }).act(`power:${id}`, { at: [4, 0] }).dice([4, 2], [4, 1]).end().start('B');
    expect([hurt(t, 'B'), t.left]).toEqual([2 + n + 1 + n, 0]);
    t.end().round().dice([4, 2], [4, 1]).start('B');
    expect([hurt(t, 'B'), t.left]).toEqual([6 + 2 * n, 0]);
    // The ground of somebody without the Talent gives nothing.
    const u = put(['A...B...', 'D.......'], { A: mage([talent], [id]), D: mage([], [id]), B: foe() }).start('D').dice(OK).act(`power:${id}`, { at: [4, 0] }).dice([4, 2]).end().start('B');
    expect(hurt(u, 'B')).toBe(2);
    powers();
  };
  it('sweep 3 tal.sorcerer.burning-soul (3144): two castings of one Sorcery that lie in the same place each give 1 once', () => { twice(T('burning-soul'), BURST, 1, 'slashing'); });
  it('sweep 3 tal.druid.wrath-of-the-wild (3211): two castings of one Ritual that lie in the same place each give 3 once', () => { twice(D('wrath-of-the-wild'), SPIKES, 3, 'piercing'); });
});
