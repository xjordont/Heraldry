// RC531 audit, job 05: the changed clauses of adventure-2, sec-sun-drowned, potion-3, and the Ice Wyrm. Numbers in names are RC531 lines.
// Expected values are worked out by hand from source/Heraldry_RC531.md.
import { beforeAll, describe, expect, it } from 'vitest';
import { C, ready, table, type Table, type TableOpts, type Who } from '../kit.ts';
import { define, load, scene, type Scene, type SceneOpts } from '../scenario/kit.ts';
import { secondaryDone } from '../../src/scenarios/judge.ts';
import { G2 } from '../../src/engine/space.ts';
import { TAG } from '../../src/engine/types.ts';
import { planNo } from '../../src/game/plan.ts';
import { markSpots } from '../../src/scenarios/placing.ts';
import { checkParty, quickParty } from '../../src/setup/party.ts';

const FULL = 'fx.audit-rc531-05.full';
let db: Awaited<ReturnType<typeof ready>>;
beforeAll(async () => {
  await load('scn-greenmark-1', 'scn-pale-city-2', 'scn-undermarches-2', 'scn-sun-drowned-3', 'sec-sun-drowned', 'potion-3', 'arcane-1', 'arcane-2');
  db = await ready();
  if (!C.rules.has(FULL)) C.addRule(FULL, FULL, { name: 'Full', mods: [{ q: 'nrgMax', v: 9 }] });
});

/* ------------------------------------------------------------- adventure-2 */

const M = 'scn.greenmark-2', WOLF = 'mon.dire-wolf';
const made = (def: Parameters<typeof define>[1], o: SceneOpts = {}, all = true): Scene => { define(M, def); return scene(M, { size: 2, ...o }).clear(all) as Scene; };
const idol = { at: 's1', kind: 'objective', key: 'idol', name: 'Idol', carry: true, cv: '5 * coin', primary: true } as const;
const tick = (t: Scene, r: number): Scene => t.set((s) => { s.round = r; }).fire('roundEnd').judge() as Scene;
const BURIED = 'The Collapse has buried every Primary Objective that was left.';
const why = (t: Scene, k: string): string[] => t.evs(k).map((e) => String((e as unknown as { why: string }).why));

describe('adventure-2', () => {
  it('rule.10-5-7 (14896): a clock checks its fail threshold only when it advances: the Idol dropped under a collapse marker loses nothing until the next advance', () => {
    const t = made({ rounds: 20, clock: 'clock.collapse' as never, objects: () => [idol] });
    tick(t, 4);
    const c = (t.s.zones.find((z) => z.r === 'fx.clock.rubble')!.v as { at: number }).at;
    t.set((s) => { s.phase = 'party'; s.round = 5; const o = s.objs.find((x) => x.key === 'idol')!; o.sq = c; delete o.cells; }).judge();
    expect(t.end_).toBeNull();
    tick(t, 5);
    expect(t.end_).toMatchObject({ grade: 'catastrophe', why: BURIED });
  });
  it('rule.10-5-7 (14911): a carried Primary Objective is no Primary Objective marker, so the next collapse marker goes in a Random Direction and nothing is buried', () => {
    const t = made({ rounds: 20, clock: 'clock.collapse' as never, objects: () => [idol] });
    tick(t, 4);
    t.set((s) => { s.phase = 'party'; s.objs.find((x) => x.key === 'idol')!.held = t.id('A1'); });
    tick(t, 5);
    expect([why(t, 'roll').filter((x) => x === 'Collapse: Random Direction').length > 0, why(t, 'rd').includes('Collapse: which marker and objective'), t.end_]).toEqual([true, false, null]);
    expect(t.s.zones.filter((z) => z.r === 'fx.clock.rubble')).toHaveLength(2);
  });
  it('rule.10-5-7 (14903): Swarm wakes one of two Resting Groups by Random Determination', () => {
    const t = made({ rounds: 20, clock: 'clock.swarm' as never, groups: () => [{ name: 'One', units: [{ m: WOLF, at: 's1', key: 'w1' }] }, { name: 'Two', units: [{ m: WOLF, at: 's2', key: 'w2' }] }] as never }, {}, false);
    const g = (k: string): boolean => t.s.groups[t.u(k).group - 1].awake;
    expect([g('w1'), g('w2')]).toEqual([false, false]);
    tick(t, 3);
    expect(why(t, 'rd')).toContain('Swarm: which Resting Group wakes');
    expect([g('w1'), g('w2')].filter(Boolean)).toHaveLength(1);
  });
  it('rule.10-5-7 (14903): with no Resting Group left, the Awake Group nearest to an allied Hero gains the Swarm bonus, and no other', () => {
    const t = made({ rounds: 20, clock: 'clock.swarm' as never, groups: () => [{ name: 'One', awake: true, units: [{ m: WOLF, at: 's1', key: 'w1' }] }, { name: 'Two', awake: true, units: [{ m: WOLF, at: 's2', key: 'w2' }] }] as never }, {}, false);
    t.put('A1', 'w2').put('A2', 'w2');
    tick(t, 3);
    expect(t.s.scen.swarmed).toEqual([t.u('w2').group]);
  });
  it('rule.10-6-4 (15040): the Magistrate and the Restless Spirits, a Group that a repeated rule fills during play, reserve one Group each, so 8 Heroes get 4 random Groups', () => {
    const t = scene('scn.pale-city-3', { mode: 'pvpve', size: 4 });
    expect(t.s.groups.filter((g) => g.x?.rnd)).toHaveLength(4);
  });
  it('rule.10-5-1 (14816): a one-off solo adventure above Level 1 is built with 6.17, with free Level gains and without Hirelings', () => {
    expect(planNo(db, { scenario: 'scn.greenmark-1', mode: 'pve', size: 3, level: 3 })).toBeNull();
    let n = 7;
    const a = quickParty(db, (k: number) => { n = (n * 1103515245 + 12345) % 2147483648; return n % k; }, { size: 3, lvl: 3 });
    expect(a.heroes.map((h) => h.lvl)).toEqual([3, 3, 3]);
    expect(checkParty(db, a.heroes, 0, { fresh: true, lvl: 3, hirelings: 1 }).map((f) => f.code)).toEqual(['hirelings']);
  });
  it('rule.10-5-2 (14834): in solo play the party\'s own zone is the only deployment zone, so a Group may stand in the other one, and in competitive play it may not', () => {
    const inA = (mode: 'pve' | 'pvpve'): [number, number] => { const s = scene('scn.pale-city-1', { mode, size: 2 }).s, a = new Set(s.map.zones.A); return [(s.scen.zones as string[]).length, markSpots(s, 'g1').filter((q) => a.has(q)).length]; };
    const [solo, rival] = [inA('pve'), inA('pvpve')];
    expect([solo[0], solo[1] > 0, rival]).toEqual([1, true, [2, 0]]);
  });
  it('rule.10-5-5 (14883): in solo play the allied side makes the rolls given to the loser of the Setup Roll-off: the Aftershock still rolls for each Beam', () => {
    const t = scene('scn.undermarches-3', { mode: 'pve', size: 2 }).clear(true);
    const beams = (): number => t.j.def.judge.progress!(t.j).find((x) => x.label === 'Unstable Support Beams standing')!.n, n = beams();
    t.say('sq:');
    t.round().round();
    // One d6 for each Beam that stands, and each that shows 1 to 3 falls (13217 of RC531).
    const l = t.evs('roll').filter((e) => /Unstable Support Beam collapse/.test(String((e as unknown as { why: string }).why))) as unknown as { r: number; side?: number }[];
    expect([l.length, n - beams(), l.every((e) => e.side === undefined || e.side === 0)]).toEqual([n, l.filter((e) => e.r <= 3).length, true]);
  });
});

/* --------------------------------------------------------- sec-sun-drowned */

const SD = (k: string): string => `sec.sun-drowned.${k}`, FX = (k: string): string => `fx.sec-sun-drowned.${k}`;
const OASIS = SD('shimmering-oasis-contested'), CARAVAN = SD('lost-caravans-secure-strongbox'), VULTURE = SD('vultures-eye-on-the-fallen'), MAP = SD('treasure-map-piece-desert-ruin');
const go = (sec: string, o: SceneOpts = {}): Scene => scene('scn.greenmark-1', { size: 2, sec, ...o }).clear(true);
const paid = (t: Scene, id: string, side: 0 | 1 = 0): number => ((t.s.parties[side]?.coins ?? []) as { n: number; ent?: string }[]).filter((c) => c.ent === id).reduce((n, c) => n + c.n, 0);
const exactly = (t: Scene, who: string, q: number): Scene => t.set((s) => { const u = s.units[t.id(who)]; u.sq = q; u.at = 'in'; });
/** Is the expression true of somebody? Read through a condition that it would give, and taken away again. */
const fact = (t: Scene, who: string, expr: string): boolean => {
  const clean = (): void => { t.set((s) => { const u = s.units[t.id(who)]; u.cond = u.cond.filter((c) => c.c !== 'weakened'); }); };
  clean(); t.ops(who, [{ op: 'cond', to: 'self', c: 'weakened', if: expr }]); const r = t.u(who).cond.some((c) => c.c === 'weakened'); clean(); return r;
};
/** A feature of one square under somebody, with these words. */
const ground = (t: Scene, who: string, sem: string): Scene => t.set((s) => {
  const q = s.units[t.id(who)].sq, feat = Int16Array.from(s.map.feat);
  feat[q] = s.map.features.length;
  s.map = { ...s.map, feat, features: [...s.map.features, { id: `zz-${sem}`, name: sem, cells: [q], sem: [sem] } as never] };
});

describe('sec-sun-drowned', () => {
  it('rule.10-5-10 (14952): an entry that prints no reward is completed automatically, and one that prints a reward is not before one is gained', () => {
    expect([secondaryDone(go(VULTURE).s, VULTURE), secondaryDone(go(OASIS).s, OASIS)]).toEqual([true, false]);
  });
  it('sec.sun-drowned.shimmering-oasis-contested (11795): the Oasis is Shallow Water', () => {
    const t = go(OASIS), g = G2(t.s), cs = t.obj('oasis').cells!;
    expect(cs).toHaveLength(4);
    expect(cs.every((q) => (g.tags[q] & TAG.shallow) !== 0)).toBe(true);
  });
  it('sec.sun-drowned.lost-caravans-secure-strongbox (11824): the Hide distance of 0" lasts until the end of the round, and dune terrain counts as sand', () => {
    const t = go(CARAVAN);
    t.ops('A1', [{ op: 'grant', to: 'self', until: 'adventure', rule: FX('desert-veil') }]);
    exactly(t, 'A1', t.cells('centre')[0]);
    ground(t, 'A1', 'dune');
    expect(fact(t, 'A1', 'self.hideDist == 2')).toBe(true);
    t.start('A1').act(`ability:${FX('desert-veil')}#act.hide`);
    expect(fact(t, 'A1', 'self.hideDist == 0')).toBe(true);
    t.end().round();
    expect(fact(t, 'A1', 'self.hideDist == 2')).toBe(true);
  });
  it('sec.sun-drowned.vultures-eye-on-the-fallen (11849): a fallen Hero who leaves the battlefield takes the marker off with no effect', () => {
    const t = go(VULTURE, { mode: 'pvpve' });
    t.dice([20, 5]).put('B1', 'centre').fell('B1').free();
    expect(t.u('B1').rules.some((r) => r.r === FX('flock'))).toBe(true);
    t.set((s) => { s.units[t.id('B1')].at = 'escaped'; });
    t.fire('partyPhaseStart').fire('partyPhaseEnd').fire('partyPhaseStart').fire('partyPhaseEnd');
    expect([paid(t, VULTURE, 0), paid(t, VULTURE, 1)]).toEqual([0, 0]);
  });
  it('sec.sun-drowned.treasure-map-piece-desert-ruin (11893): opening the Chest gains 5 x the unit, and the Map Piece is a token, no item in an equipment location', () => {
    const t = go(MAP, { mode: 'pvpve' }), key = (t.s.scen as { sdMapChest: string }).sdMapChest;
    t.put('B1', key).start('B1');
    t.act(t.way(key, 'open'));
    expect([paid(t, MAP, 1), t.u('B1').items.filter((x) => /map/i.test(x.e)).length]).toEqual([30, 0]);
  });
});

/* ------------------------------------------------------------------ potions */

const bag = (items: string[]) => items.map((e) => ({ e, q: 1 }));
const hero = (items: string[] = [], x: Partial<Who> = {}): Who => ({ plain: [3, 3, 0, 0], rec: { items: bag(items) }, ap: 9, luck: 0, ...x });
const foe = (): Who => hero([], { side: 1, hp: 40 });
const mage = (powers: string[], items: string[]): Who => ({ plain: [0, 0, 2, 0], ap: 9, nrg: 9, luck: 0, rules: [FULL], rec: { items: bag(items), powers: powers.map((p) => `pow.arcane.${p}`), lvl: 5 } });
const open = (rows: string[], a: Who, o: Partial<TableOpts> = {}): Table => table({ rows, who: { A: a, B: foe() }, ...o }).set((s) => { for (const u of s.units) delete u.x?.martial; }).start('A');
const pick = (t: Table, part: string): Table => t.answer(t.ask!.options!.find((o) => o.label.includes(part))!.id);

describe('potions', () => {
  it('pot.t5.potion-of-recall (4364): the [1 AP] Power must be a non-Reaction one, so Spell Shield is not offered', () => {
    const t = open(['A...B...'], mage(['arcane-dart', 'spell-shield'], ['pot.t5.potion-of-recall']));
    t.move(0, 1).move(0, 0);
    t.stop = true;
    t.act('item:0');
    if (t.ask!.point !== 'square') pick(t, 'occupied');
    t.answer(String(t.sq(0, 1)));
    pick(t, 'Cast one');
    const asked = JSON.stringify(t.ask);
    expect([asked.includes('pow.arcane.arcane-dart'), asked.includes('pow.arcane.spell-shield')]).toEqual([true, false]);
  });
  it('pot.t5.potion-of-truesight (4376): a target in the open that would be neither Hidden, Invisible, nor in Cover gives no Advantage', () => {
    const t = open(['A......B'], hero(['pot.t5.potion-of-truesight', 'wpn.longbow']));
    t.act('item:0').act('attack:0', 'B');
    expect((t.evs('damage.roll').at(-1) as unknown as { adv: string[] }).adv).not.toContain('Potion of Truesight');
  });
});
