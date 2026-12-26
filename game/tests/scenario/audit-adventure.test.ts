// Independent audit of the adventure layer (10 to 10.3, 10.4 to 10.6). Every expected result is worked out from the printed text; the numbers in brackets are lines of the book.
import { beforeAll, describe, expect, it } from 'vitest';
import { begun, define, load, ready, scene, type Scene, type SceneOpts } from './kit.ts';
import { C } from '../kit.ts';
import type { Db } from '../../src/data/load.ts';
import { EXITS } from '../../src/engine/move.ts';
import { distHalf, terrKeyOf } from '../../src/engine/geom.ts';
import { sum } from '../../src/engine/query.ts';
import type { Op, RuleSpec } from '../../src/engine/types.ts';
import * as E from '../../src/engine/index.ts';
import { briefing } from '../../src/game/brief.ts';
import { makePlan } from '../../src/game/plan.ts';
import { chooseGround } from '../../src/scenarios/choose.ts';
import { tierOf } from '../../src/scenarios/treasure.ts';
import { arriveGroup, beaten, groupsOn, reinforce, type Reinforce } from '../../src/scenarios/arrivals.ts';
import { T } from '../../src/scenarios/data.ts';
import { SCN } from '../../src/scenarios/registry.ts';
import { generate } from '../../src/setup/mapgen.ts';

const S = 'scn.greenmark-1', M = 'scn.greenmark-2', WOLF = 'mon.dire-wolf', ZOMBIE = 'mon.zombie', CHIME = 'sec.greenmark.wind-chime-warning-system', BLOOM = 'sec.greenmark.sunpetal-bloom';
let real: ReturnType<typeof SCN.scenarios.get>, db: Db, k = 0;
beforeAll(async () => { await load('scn-greenmark-1', 'sec-greenmark', 'weather-1', 'gear'); db = await ready('scn-greenmark-1', 'sec-greenmark', 'weather-1', 'gear'); real = SCN.scenarios.get(S); });
const made = (def: Parameters<typeof define>[1], o: SceneOpts = {}, specs: Record<string, RuleSpec> = {}): Scene => { define(M, def, specs); return scene(M, o); };
const printedOne = (o: SceneOpts = {}): Scene => { SCN.scenarios.set(S, real!); return scene(S, o); };
const rule = (r: RuleSpec): string => { const id = `fx.auditadv.r${k++}`; C.addRule(id, id, { name: id, ...r }); return id; };
const ops = (...l: object[]): Op[] => l as Op[];
const idol = { at: 's1', kind: 'objective', key: 'idol', name: 'Idol', carry: true, cv: '5 * coin', primary: true } as const;
const again = (t: Scene, who: string): Scene => t.set((s) => { const u = s.units[t.id(who)]; u.ap = 3; u.acted = false; });
const send = (t: Scene, d: Partial<Reinforce> & { key: string }, sq: number): Scene => t.run((g) => { reinforce(g, { units: [{ m: WOLF, n: 1 }], sq, ...d }); });
/** Blocks every square within r of a place but those in `free`. */
const block = (t: Scene, at: number, r: number, free: number[] | null): Scene => t.set((s) => { const w = s.map.w, cells = [...s.map.type.keys()].filter((q) => Math.max(Math.abs((q % w) - (at % w)), Math.abs(((q / w) | 0) - ((at / w) | 0))) <= r && !free?.includes(q)); s.patches = s.patches.filter((p) => p.name !== 'audit'); if (free) s.patches.push({ id: s.nextId++, cells, name: 'audit', type: 3 }); s.terrKey = terrKeyOf(s); });
/** A square with open ground for 4" on every side. */
const plain = (t: Scene): number => { const w = t.s.map.w; return [...t.s.map.type.keys()].find((q) => q % w > 5 && q % w < w - 6 && q > 6 * w && q < 29 * w && [...Array(81).keys()].every((i) => t.s.map.type[q + (i % 9) - 4 + (((i / 9) | 0) - 4) * w] === 0))!; };
const wolves = (t: Scene): number => t.s.units.filter((u) => u.key === WOLF && u.at === 'in').length;

describe('10: the general rules', () => {
  it('audit rule.10.defeated-heroes (11019): one Hero dead, one Knocked Out, and one gone leave no Hero, and a Hero still standing does', () => {
    const t = made({}, { mode: 'pvpve', size: 3 }).leave('B1').fell('B2');
    expect(t.j.gone(1)).toBe(false);
    t.fell('B3').set((s) => { s.units[t.id('B3')].at = 'dead'; });
    expect([t.j.gone(1), t.j.fled(1), t.j.gone(0), t.end_]).toEqual([true, false, false, null]);
    // R-59: one who is Knocked Out is a living Hero who remains on the battlefield.
    t.set((s) => { s.units[t.id('B2')].at = 'dead'; });
    expect(t.j.fled(1)).toBe(true);
  });
  it('audit rule.10.party-decisions (11021): four Heroes make one Weather roll, one Pressure Clock roll, and one Secondary Objective', () => {
    const t = made({ clock: undefined }, { size: 4, sec: [], wea: 'roll' }), n = (why: RegExp): number => t.laid.filter((e) => e.t === 'roll' && why.test(String(e.why))).length;
    expect([n(/^Weather$/), n(/^Pressure Clock$/), n(/^Secondary Objective for/)]).toEqual([1, 1, 1]);
  });
  it('audit rule.10.carried-objectives (11023): 0 HP drops it beside the bearer, a rival is no one to give it to, and a second objective is carried as well', () => {
    const t = made({ objects: () => [idol, { ...idol, at: 's2', key: 'two', name: 'Second Idol' }] }, { mode: 'pvpve' }).use('A1', 'idol').end();
    again(t, 'A1').use('A1', 'two');
    expect(t.u('A1').carry).toHaveLength(2);
    t.end().put('B1', 'A1');
    again(t, 'A1').start('A1');
    expect(t.no('ability:core.bearer#act.give', 'B1')).toBeTruthy();
    const at = t.u('A1').sq;
    t.end().fell('A1', 'B1');
    expect([t.obj('idol').held, t.obj('two').held]).toEqual([-1, -1]);
    expect(Math.max(t.gap('idol', at), t.gap('two', at))).toBeLessThanOrEqual(1.5);
  });
  it('audit rule.10.contesting-objectives (11025): who cannot contest does not hold it, does not keep the other party from it, and may still put down or extract what they carry', () => {
    const no = rule({ mods: [{ q: 'noContest' }] }), t = made({ objects: () => [idol] }, { mode: 'pvpve' });
    t.use('A1', 'idol').end().ops('A1', ops({ op: 'grant', to: 'self', rule: no, until: 'adventure' })).leave('A1');
    expect(t.j.took('idol')).toBe(0);
    const u = made({ objects: () => [idol] }, { mode: 'pvpve' }).put('A2', 0).put('B2', 1).put('A1', 'idol').put('B1', 'idol');
    expect(u.j.holds('idol', 2)).toBe(-1);
    u.ops('A1', ops({ op: 'grant', to: 'self', rule: no, until: 'adventure' }));
    expect(u.j.holds('idol', 2)).toBe(1);
  });
  it('audit rule.10.secondary-objective-extraction (11027): where the scenario has an exit of its own there is no fallback, whatever is carried', () => {
    const rose = { at: 's2', kind: 'token', key: 'rose', name: 'Rose', carry: true, cv: 'coin', x: { sec: BLOOM } };
    const t = made({ exits: (s) => s.map.zones.A, objects: () => [rose] }, { mode: 'pvpve' }).use('A1', 'rose');
    expect(EXITS.of(t.s, t.u('A1'))).toMatchObject({ kind: 'core', cells: t.s.map.zones.A });
  });
  it('audit rule.10.secondary-objective-extraction (11027), rule.10-5-9 (14820): somebody of the scenario who is led out by a fallback edge does not satisfy the scenario', () => {
    const t = made({ exits: undefined, ready: (a) => { a.npc('mon.lost-child', 's1', { key: 'child', worth: 30 }); }, judge: { out: 'one', done: (j) => j.saved('child') === 0 } });
    t.put('A1', 'child').set((s) => { s.units[t.id('child')].x!.with = t.id('A1'); }).leave('A1');
    expect([t.u('A1').at, t.j.saved('child'), t.coins()]).toEqual(['escaped', -1, 0]);
  });
  it('audit rule.10.secondary-objective-extraction (11027), rule.10-5-9 (14820): somebody of the scenario stays behind at a fallback edge, and somebody of a Secondary Objective is saved there', () => {
    const t = made({ exits: undefined, ready: (a) => { a.npc('mon.lost-child', 's1', { key: 'child', worth: 30 }); a.npc('mon.lost-child', 's2', { key: 'other', name: 'Other Child', worth: 7, sec: BLOOM }); } });
    t.put('A1', 'child').put('other', 'A1').set((s) => { for (const k of ['child', 'other']) s.units[t.id(k)].x!.with = t.id('A1'); }).leave('A1');
    expect([t.u('child').at, t.u('other').at, t.j.saved('child'), t.j.saved('other'), t.coins()]).toEqual(['in', 'escaped', -1, 0, 7]);
  });
  it('audit rule.10.escorted-npcs (11029): an NPC that cannot keep up holds the Hero back, and it does not go through a wall', () => {
    const t = made({ exits: undefined, ready: (a) => { a.npc('mon.lost-child', 's1', { key: 'child' }); } }, { size: 1 }), at = plain(t), w = t.s.map.w;
    t.put('child', at).put('A1', at + 1).set((s) => { s.units[t.id('child')].x!.with = t.id('A1'); }).start('A1');
    expect(EXITS.heldNo(t.s, t.u('A1'), at + 4)).toBeNull();
    // Walled in on every side but that of the Hero, who stands in the gap.
    t.end(); block(t, at, 1, [at, at + 1]);
    expect(EXITS.heldNo(t.s, t.u('A1'), at + 3 * w)).toMatch(/cannot follow/);
  });
  it('audit rule.10.scenario-specific-monster-groups-at-setup (11033): the guards of a Secondary Objective come after those of the scenario, and numbers have no gap', () => {
    const t = made({ finalGroups: 2, random: [{ at: 'g1' }, { at: 'g2', wait: true }], groups: () => [{ name: 'Pack', units: [{ m: WOLF, at: 's1' }] }] });
    expect(t.s.groups.map((g) => [g.n, !!g.x?.rnd])).toEqual([[1, true], [2, true], [3, false]]);
  });
  it('audit rule.10.monsters-placed-after-setup (11035): Awake, with the place of arrival as Guard Point, numbered next, and no activation in the phase that is going on', () => {
    const t = made({ groups: () => [{ name: 'Lone', units: [{ m: WOLF, at: 'g1' }] }] }), at = plain(t);
    t.fire('monsterPhaseStart'); send(t, { key: 'a' }, at);
    t.set((s) => { s.phase = 'party'; }); send(t, { key: 'b' }, at); send(t, { key: 'c', awake: false }, at);
    const g = t.s.groups;
    expect(g.map((x) => [x.n, x.awake])).toEqual([[1, false], [2, true], [3, true], [4, false]]);
    expect(g[1].guard).toBe(at);
    expect([t.s.units[g[1].units[0]].acted, t.s.units[g[2].units[0]].acted]).toEqual([true, false]);
    // "unless the placing rule explicitly says otherwise".
    t.set((s) => { s.phase = 'monster'; s.round++; }); send(t, { key: 'd', ready: true }, at);
    expect(t.s.units[t.s.groups[4].units[0]].acted).toBe(false);
  });
  it('audit rule.10.monsters-placed-after-setup (11035): a Monster of the scenario keeps its printed CV, a bestiary Monster has none, and a random Group that comes later has its own', () => {
    const t = made({ finalGroups: 1, random: [{ at: 'g1', wait: true, fixed: () => [{ mon: WOLF, n: 1 }] }] }, { lvl: 3 }), at = plain(t);
    send(t, { key: 'toll', units: [{ m: 'mon.toll-captain', n: 1 }] }, at); send(t, { key: 'wolf' }, at);
    t.run((g) => { arriveGroup(g, 1, at); });
    const cv = (n: number): number => { const was = t.coins(), u = t.s.units[t.s.groups[n - 1].units[0]]; t.ops('A1', ops({ op: 'damage', to: '$x', roll: '999', type: 'psychic', ignoreAv: true }), { x: u.id }); return t.coins() - was; };
    // 12193: the Toll Captain is worth 2 x 14.
    expect([cv(2), cv(3)]).toEqual([28, 0]);
    expect(cv(1)).toBeGreaterThan(0);
  });
  it('audit rule.10.monsters-placed-after-setup (11035): a random Group that is deployed later is no reinforcement event, so two others may still resolve in that phase', () => {
    const t = made({ finalGroups: 1, random: [{ at: 'g1', wait: true, fixed: () => [{ mon: WOLF, n: 1 }] }] }).fire('monsterPhaseStart'), at = plain(t);
    t.run((g) => { arriveGroup(g, 1, at); }); send(t, { key: 'a' }, at); send(t, { key: 'b' }, at); send(t, { key: 'c' }, at);
    expect(groupsOn(t.s)).toBe(3);
  });
  it('audit rule.10 (11037, R-322): room at exactly 3" is near enough, and at 4" is not', () => {
    for (const [d, n] of [[3, 1], [4, 0]]) { const t = made({}, { size: 1 }).put('A1', 0), at = plain(t); block(t, at, 5, [at + d]); send(t, { key: 'x' }, at); expect([d, wolves(t)]).toEqual([d, n]); }
  });
  it('audit rule.10 (11037, 7600): the Monsters of one event stand within 3" of its point, and whoever has no room there waits', () => {
    for (const [d, n] of [[3, 2], [4, 1]]) { const t = made({}, { size: 1 }).put('A1', 0), at = plain(t); block(t, at, 4, [at, at + d]); send(t, { key: 'x', units: [{ m: WOLF, n: 2 }] }, at); expect([d, wolves(t)]).toEqual([d, n]); }
  });
  it('audit rule.10 (11037, 7600): of a random Group that comes later, whoever has no room near its point is not put down 7" away', () => {
    const t = made({ finalGroups: 1, random: [{ at: 'g1', wait: true, fixed: () => [{ mon: WOLF, n: 2 }] }] }, { size: 1 }).put('A1', 0), at = plain(t);
    block(t, at, 6, [at]).run((g) => { arriveGroup(g, 1, at); });
    expect(t.s.units.filter((u) => u.key === WOLF && u.at === 'in').map((u) => t.gap(u.sq, at) <= 3)).toEqual([true]);
  });
  it('audit rule.10 (11037, 7600): whoever of a random Group had no room comes at the end of the next Monster Phase, or never', () => {
    for (const [free, n] of [[true, 2], [false, 1]] as const) {
      const t = made({ finalGroups: 1, random: [{ at: 'g1', wait: true, fixed: () => [{ mon: WOLF, n: 2 }] }] }, { size: 1 }).put('A1', 0), at = plain(t);
      block(t, at, 6, [at]).fire('monsterPhaseStart').run((g) => { arriveGroup(g, 1, at); });
      expect([wolves(t), t.s.units.filter((u) => u.key === WOLF && u.at === 'reserve').length]).toEqual([1, 1]);
      if (free) block(t, at, 6, null);
      t.set((s) => { s.round++; }).fire('monsterPhaseEnd');
      expect([free, wolves(t), t.s.units.some((u) => u.key === WOLF && u.at === 'reserve'), (t.s.scen.$late as unknown[]).length]).toEqual([free, n, false, 0]);
      expect(t.s.units.filter((u) => u.key === WOLF && u.at === 'in').every((u) => t.gap(u.sq, at) <= 3)).toBe(true);
    }
  });
  it('audit rule.10.defeated-monster-groups (11039): a Group is not defeated while one of its Monsters waits to join it', () => {
    const t = made({}, { size: 1 }).put('A1', 0), at = plain(t);
    block(t, at, 4, [at]); send(t, { key: 'x', units: [{ m: WOLF, n: 2 }] }, at);
    expect([wolves(t), beaten(t.s, 1)]).toEqual([1, false]);
    t.ops('', ops({ op: 'lose', to: '$x', roll: '999', sure: true }), { x: t.s.groups[0].units[0] });
    expect(wolves(t)).toBe(0);
    expect(beaten(t.s, 1)).toBe(false);
  });
  it('audit rule.10.defeated-monster-groups (11039): a Group whose delayed placement has failed for good waits no longer', () => {
    const t = made({ finalGroups: 1, random: [{ at: 'g1', wait: true, fixed: () => [{ mon: WOLF, n: 1 }] }] }, { size: 1 }).put('A1', 0), at = plain(t);
    block(t, at, 4, []).fire('monsterPhaseStart').run((g) => { arriveGroup(g, 1, at); }).set((s) => { s.round++; }).fire('monsterPhaseEnd');
    expect((t.s.scen.$late as unknown[]).length).toBe(0);
    expect(beaten(t.s, 1)).toBe(true);
  });
  it('audit rule.10.scenario-reward-items (11031): two different rewards are held at once beside full hands, and none is worth Coins', () => {
    const a = rule({ mods: [{ q: 'av', v: 1 }] }), b = rule({ mods: [{ q: 'av', v: 1 }] }), t = made({}), was = sum(t.s, 'av', 0);
    t.ops('A1', ops({ op: 'grant', to: 'self', rule: a, until: 'adventure' }, { op: 'grant', to: 'self', rule: b, until: 'adventure' })).end; t.round();
    expect([sum(t.s, 'av', 0) - was, t.coins()]).toEqual([2, 0]);
  });
});

describe('10.1 to 10.3: preparation', () => {
  it('audit rule.10-1.setup-roll-off (11078): an automatic win needs no roll, and in solo play the party makes the winner\'s choice', () => {
    for (const side of [0, 1]) { const t = made({}, { mode: 'pvpve', carried: { rolloff: side } }); expect([t.s.scen.winner, t.laid.filter((e) => e.t === 'roll' && /^Setup Roll-off/.test(String(e.why))).length]).toEqual([side, 0]); }
    expect(made({}).s.scen.winner).toBe(0);
  });
  it('audit rule.10-1.asymmetric-role-assignment (11082): over many seeds the winner of the Roll-off gets either role', () => {
    const got = new Set<string>();
    for (let seed = 1; seed <= 10; seed++) { const t = made({ roles: { how: 'd2', names: ['Sealers', 'Openers'], pve: 'Sealers' } }, { mode: 'pvpve', seed }); got.add((t.s.scen.roles as string[])[Number(t.s.scen.winner)]); expect(new Set(t.s.scen.roles as string[]).size).toBe(2); }
    expect(got.size).toBe(2);
  });
  it('audit rule.10-1.random-direction (11086): another combatant stops it on the last legal square', () => {
    const t = made({}, { size: 2 }), at = plain(t);
    t.put('A1', at).put('A2', at + 3).dice([8, 3]).ops('', ops({ op: 'slide', to: '$x', d: 4, dir: 'random' }), { x: t.id('A1') });
    expect(t.u('A1').sq).toBe(at + 2);
  });
  it('audit rule.10-1.battlefield-edges (11101): on every board the short edges are north and south, also where it is square', () => {
    for (const m of T.maps.values()) expect((m as { w: number; h: number }).w).toBeLessThanOrEqual((m as { w: number; h: number }).h);
  });
  it('audit rule.10-1.preparation-steps (11105): the loser places the first Hero, and then the parties alternate', () => {
    for (let seed = 1; seed <= 4; seed++) {
      const t = made({}, { mode: 'pvpve', size: 3, seed }), l = t.laid.filter((e) => e.t === 'place' && e.how === 'deploy').map((e) => t.s.units[Number(e.u)].side), first = 1 - Number(t.s.scen.winner);
      expect(l).toEqual([0, 1, 2, 3, 4, 5].map((i) => (i % 2 ? 1 - first : first)));
    }
  });
  it('audit rule.10-1.competitive-matched-play-variant (11167): Luck for the lower APL, random Groups, and scaling stay as they are', () => {
    const t = made({ finalGroups: undefined, random: [{ at: 'g1' }] }, { mode: 'pvpve', size: 2, lvl: [1, 2], variants: ['matched'], sec: [], wea: 'roll' }), u = made({}, { mode: 'pvpve', size: 2, lvl: [1, 1] });
    expect([t.u('A1').luck - u.u('A1').luck, t.s.groups.filter((g) => g.x?.rnd).length, t.s.units[0].apMax]).toEqual([1, 4, 3]);
  });
  it('audit rule.10-5 (14699), rule.10-1.competitive-matched-play-variant (11167), rule.10-1.secondary-objective-draft-variant (11175): solo play has one mode, so that the variants of competitive play change nothing there', () => {
    for (const v of ['matched', 'draft']) { const n = (l: string[]): unknown[] => { const t = made({}, { sec: [], wea: 'roll', variants: l }); return [t.s.scen.sec, t.s.scen.wea]; }; expect(n([v]), v).toEqual(n([])); }
  });
  it('audit rule.10-1.secondary-objective-draft-variant (11175): each party is offered two of its own, and no number comes twice', () => {
    for (let seed = 1; seed <= 6; seed++) {
      const t = made({}, { mode: 'pvpve', sec: [], variants: ['draft'], seed }), r = t.laid.filter((e) => e.t === 'roll' && /^Secondary Objective for/.test(String(e.why))), l = T.secondary.get('greenmark')!, kept = (t.s.scen.sec as string[]).map((id) => l.findIndex((x) => x.id === id) + 1);
      const seen: number[] = []; for (const e of r) if (!seen.includes(Number(e.r))) seen.push(Number(e.r));
      expect(seen).toHaveLength(4);
      expect([seen.slice(0, 2).includes(kept[0]), seen.slice(2).includes(kept[1])]).toEqual([true, true]);
    }
  });
  it('audit rule.10-2.generating-secondary-objectives (11181): the winner places first, turn about, and nothing on a deployment zone or an objective', () => {
    for (const id of ['sec.audit.one', 'sec.audit.two']) SCN.secondaries.set(id, { id, place: [1, 2].map((i) => ({ key: `m${i}`, what: 'a Marker', spot: {}, obj: { kind: 'marker', name: 'Marker' } })) });
    for (let seed = 1; seed <= 6; seed++) {
      const t = made({ objects: () => [idol] }, { mode: 'pvpve', sec: ['sec.audit.one', 'sec.audit.two'], seed });
      const l = t.s.objs.filter((o) => o.x?.sec), first = l[0].x!.sec;
      expect(first).toBe(['sec.audit.one', 'sec.audit.two'][Number(t.s.scen.winner)]);
      expect(l.map((o) => o.x!.sec)).toEqual([first, l[1].x!.sec, first, l[1].x!.sec]);
      for (const o of l) { for (const z of t.s.scen.zones as string[]) expect(t.s.map.zones[z]).not.toContain(o.sq); expect(o.sq).not.toBe(t.obj('idol').sq); }
    }
    for (const id of ['sec.audit.one', 'sec.audit.two']) SCN.secondaries.delete(id);
  });
  it('audit rule.10-2.reward-claims (11193): a limit for each party and round is open again in the next round, and once for all is not', () => {
    const t = made({}), pay = (key: string, per?: string): Op[] => ops({ op: 'claim', key, ...(per ? { per } : {}), do: [{ op: 'coins', n: 3 }] });
    t.ops('A1', pay('r', 'round')).ops('A1', pay('r', 'round')).ops('A1', pay('o'));
    expect(t.coins()).toBe(6);
    t.until(2).ops('A1', pay('r', 'round')).ops('A1', pay('o'));
    expect(t.coins()).toBe(9);
  });
  it('audit rule.10-2 (11183), rule.10-2.resolving-interactions (11189): from 2" away nobody interacts, and the refusal costs nothing', () => {
    const t = printedOne({ sec: CHIME }).clear(true), q = t.obj('chime1').sq, w = t.s.map.w, two = [...t.s.map.type.keys()].find((x) => t.gap(x, q) === 2 && t.s.map.type[x] === 0 && Math.max(Math.abs((x % w) - (q % w)), Math.abs(((x / w) | 0) - ((q / w) | 0))) === 2)!;
    t.set((s) => { s.units[0].sq = two; }).start('A1');
    expect([t.no(t.way('chime1', 'silence')) !== null, t.u('A1').ap]).toEqual([true, 3]);
  });
  it('audit rule.10-2.interaction-template (11185): Success and Failure do not both happen, and what costs 2 AP takes 2', () => {
    const own = rule({ acts: [{ id: 'try', name: 'Try', cost: { ap: 2 }, do: ops({ op: 'check', who: 'self', ab: 'INT', pass: [{ op: 'coins', n: 5 }], fail: [{ op: 'coins', n: 1 }] }) }] });
    for (const [d, n] of [[20, 5], [1, 1]]) { const t = made({ objects: () => [{ at: 's1', kind: 'rune', key: 'rune', name: 'Rune', acts: [`${own}#act.try`] }] }).put('A1', 'rune').start('A1').dice([20, d]).act(`interact:0:${own}#act.try`).free(); expect([t.coins(), t.u('A1').ap]).toEqual([n, 1]); }
  });
  it('audit rule.10-2.secondary-objective-reward-bands (11187): the Scenario APL counts for both parties, not their own', () => {
    // APLs 1 and 4: 2, so that a routine reward is 2 x 10.
    const t = made({}, { mode: 'pvpve', lvl: [1, 4] }).ops('A1', ops({ op: 'coins', n: '2 * coin' })).ops('B1', ops({ op: 'coins', n: '2 * coin' }));
    expect([t.coins(0), t.coins(1)]).toEqual([20, 20]);
  });
  it('audit rule.10-3 (11931): every Weather Table has one result for each face of the d6, and a battle starts in Light unless a result says otherwise', () => {
    for (const [c, l] of T.weather) expect([1, 2, 3, 4, 5, 6].map((r) => l.filter((x) => r >= x.roll[0] && r <= x.roll[1]).length), c).toEqual([1, 1, 1, 1, 1, 1]);
    const t = made({});
    expect(t.s.zones.filter((z) => (z as { dark?: unknown }).dark)).toEqual([]);
  });
});

describe('10.5: the Pressure Clocks', () => {
  const clock = (id: string, def: Parameters<typeof define>[1] = {}, o: SceneOpts = {}): Scene => made({ rounds: 20, ...def, clock: id as never }, o);
  const marks = (t: Scene): number[] => t.s.zones.filter((z) => z.r === 'fx.clock.rubble').map((z) => z.v!.at as number);
  const tick = (t: Scene, r: number): Scene => t.set((s) => { s.round = r; }).fire('roundEnd').judge();
  it('audit clock.collapse (14793): each new marker touches an old one and lies as near to the objective as any beside it, and all of a 3" Aura is Dangerous', () => {
    const t = clock('clock.collapse', { objects: () => [idol] }), w = t.s.map.w, h = t.s.map.h;
    for (let r = 4; r <= 7 && !t.end_; r++) {
      const was = marks(t); tick(t, r); const now = marks(t), n = now.at(-1)!;
      expect(now).toHaveLength(was.length + 1);
      if (!was.length) { expect(n).toBe((h >> 1) * w + (w >> 1)); continue; }
      const near = Math.min(...was.map((a) => t.gap(a, 'idol'))), side = was.filter((a) => t.gap(a, 'idol') === near).filter((a) => Math.max(Math.abs((a % w) - (n % w)), Math.abs(((a / w) | 0) - ((n / w) | 0))) === 1);
      expect(side.length).toBeGreaterThan(0);
      expect(t.gap(n, 'idol')).toBeLessThan(near);
    }
    const z = t.s.zones.find((x) => x.r === 'fx.clock.rubble')!, at = z.v!.at as number;
    expect([...t.s.map.type.keys()].filter((q) => t.gap(q, at) <= 3).every((q) => z.cells.includes(q))).toBe(true);
    expect(z.cells.every((q) => t.gap(q, at) <= 3)).toBe(true);
  });
  it('audit clock.collapse (14793): 1d6 blunt damage once for a movement through it, and none for a Hero who stood there when it fell', () => {
    const t = clock('clock.collapse', {}, { size: 1 }), at = t.cells('centre')[0], w = t.s.map.w;
    t.put('A1', at).set((s) => { s.units[0].hp = s.units[0].hpMax = 60; });
    tick(t, 4);
    expect(t.u('A1').hp).toBe(60);
    const z = t.s.zones.find((x) => x.r === 'fx.clock.rubble')!, out = [...t.s.map.type.keys()].find((q) => t.gap(q, at) > 3 && t.gap(q, at) <= 4.5 && t.s.map.type[q] === 0 && !z.cells.includes(q) && z.cells.some((c) => t.gap(c, q) === 1 && t.s.map.type[c] === 0))!, inn = z.cells.find((c) => t.gap(c, out) === 1 && t.s.map.type[c] === 0)!;
    t.set((s) => { s.phase = 'party'; }).put('A1', out); again(t, 'A1').start('A1').free().move(inn % w, (inn / w) | 0);
    // The Hero's own AV may take some of it, for it is blunt and not HP loss.
    const l = t.evs('damage.roll') as unknown as { dice: { d: number }[]; by: [string, number][] }[];
    expect([l.length, l[0].dice.map((x) => x.d), l[0].by[0][0]]).toEqual([1, [6], 'blunt']);
  });
  it('audit clock.collapse (14793, 14806): one objective outside is enough to go on, and one that is carried does not count', () => {
    const t = clock('clock.collapse', { objects: () => [idol, { ...idol, at: 's2', key: 'two' }] }), mid = t.cells('centre')[0];
    t.set((s) => { s.objs[0].sq = mid + 1; s.objs[1].sq = 0; });
    expect(tick(t, 4).end_).toBeNull();
    t.set((s) => { const o = s.objs[1]; o.held = t.id('A2'); s.units[t.id('A2')].carry.push(o.id); });
    expect(tick(t, 5).end_).toMatchObject({ grade: 'catastrophe' });
  });
  it('audit clock.swarm (14794): the bonus is for the first attack of the whole Group, of that attack\'s own type, and is there again in the next round', () => {
    const t = clock('clock.swarm', { groups: () => [{ name: 'W', awake: true, units: [{ m: WOLF, at: 's1', key: 'w1' }, { m: WOLF, at: 's1', key: 'w2' }] }] }).set((s) => { s.units[0].hp = s.units[0].hpMax = 200; });
    tick(t, 3);
    expect(t.s.scen.swarmed).toEqual([1]);
    t.set((s) => { s.phase = 'monster'; }).put('A2', 0).put('A1', 'w1').put('w2', 'A1');
    const extra = (): number => (t.evs('damage.roll') as unknown as { flat: { n: number; why?: string }[] }[]).reduce((n, e) => n + e.flat.filter((x) => x.why === 'Swarm').reduce((m, x) => m + x.n, 0), 0), rolled = (): number => t.evs('damage.roll').length;
    const hits = (who: string): void => { for (let i = 0; i < 12; i++) { const n = rolled(); t.set((s) => { s.units[t.id(who)].acted = false; s.units[t.id(who)].ap = 3; }).start(who); if (t.s.ask?.point === 'act') t.end(); if (rolled() > n) return; } throw new Error('never hit'); };
    hits('w1'); expect(extra()).toBe(1);
    hits('w2'); expect(extra()).toBe(1);
    t.round().set((s) => { s.phase = 'monster'; }); hits('w2'); expect(extra()).toBe(2);
  });
  it('audit clock.swarm (14794): with a Resting Group left at the end of Round 8, or with the objective complete, nobody loses', () => {
    const g = () => [1, 2, 3].map((i) => ({ name: `G${i}`, units: [{ m: WOLF, at: `g${i}`, key: `w${i}` }] }));
    expect(tick(clock('clock.swarm', { groups: g }), 8).end_).toBeNull();
    const t = clock('clock.swarm', { groups: () => [{ ...g()[0], awake: true }], judge: { done: () => true } });
    expect(tick(t, 8).end_).toBeNull();
    expect(tick(clock('clock.swarm', { groups: () => [{ ...g()[0], awake: true }] }), 8).end_).toMatchObject({ grade: 'catastrophe' });
  });
  it('audit clock.ritual (14795, 14804): not below 0, by a Hero who may not contest too, a failed Check changes nothing, and the marker blocks no way', () => {
    const t = clock('clock.ritual'), no = rule({ mods: [{ q: 'noContest' }] }), at = t.obj('pressure-ritual').sq;
    t.ops('A1', ops({ op: 'grant', to: 'self', rule: no, until: 'adventure' }));
    t.put('A1', at + 1).start('A1').say('SPI').dice([20, 20]).act(t.way('pressure-ritual')).free();
    expect([t.j.n('ritual'), t.u('A1').ap]).toEqual([0, 1]);
    tick(t.end(), 1); again(t, 'A1').start('A1').say('INT').dice([20, 1]).act(t.way('pressure-ritual')).free();
    expect(t.j.n('ritual')).toBe(1);
    t.end().put('A2', at);
    expect([t.u('A2').sq, t.obj('pressure-ritual').x?.primary ?? 0, (t.obj('pressure-ritual').acts ?? []).length]).toEqual([at, 0, 1]);
  });
  it('audit clock.pursuit (14796): each enemy has its own first attack, and a Hero who is out keeps the end of Round 8 from being a loss', () => {
    const t = clock('clock.pursuit', { groups: () => [{ name: 'W', awake: true, units: [{ m: WOLF, at: 's1', key: 'w1' }, { m: WOLF, at: 's1', key: 'w2' }] }] }, { size: 3 }).set((s) => { s.units[0].hp = s.units[0].hpMax = 200; });
    for (const r of [1, 2, 3]) tick(t, r);
    expect(t.j.n('pursuit')).toBe(0);
    tick(t, 4); expect(t.j.n('pursuit')).toBe(1);
    t.set((s) => { s.phase = 'monster'; }).put('A2', 0).put('A3', 2).put('A1', 'w1').put('w2', 'A1');
    const extra = (): number => (t.evs('damage.roll') as unknown as { flat: { n: number; why?: string }[] }[]).filter((e) => e.flat.some((x) => x.why === 'Pursuit' && x.n === 1)).length;
    for (const w of ['w1', 'w2']) for (let i = 0; i < 12; i++) { const n = t.evs('damage.roll').length; t.set((s) => { s.units[t.id(w)].acted = false; }).start(w); if (t.evs('damage.roll').length > n) break; }
    expect(extra()).toBe(2);
    t.leave('A2');
    expect(tick(t, 8).end_).toBeNull();
  });
  it('audit rule.10-5-7 (14789): an assigned clock is not rolled for', () => {
    for (let seed = 1; seed <= 4; seed++) { const t = made({ clock: 'clock.ritual' }, { seed }); expect([t.s.scen.clock, t.laid.some((e) => e.t === 'roll' && e.why === 'Pressure Clock')]).toEqual(['clock.ritual', false]); }
  });
});

describe('10.5: solo and cooperative play', () => {
  it('audit rule.10-5-4 (14751): the INT and SPI of the leader do not count, and what else the party has does', () => {
    define(M, {});
    const leader = { STR: 0, DEX: 0, INT: 5, CHA: 5, SPI: 5 };
    for (let seed = 1; seed <= 4; seed++) { const e = begun(M, { seed, rec: { A1: { base: leader } as never } }).events.find((x) => x.t === 'initiative') as unknown as { r: number; total: number }; expect(e.total).toBe(e.r); }
  });
  it('audit rule.10-5-8 (14812): an event that fails does not use up one of the two, and the third fails even where it would join a Group', () => {
    const t = made({}).fire('monsterPhaseStart'), at = plain(t);
    send(t, { key: 'a' }, at); send(t, { key: 'b' }, at); send(t, { key: 'a' }, at);
    expect(wolves(t)).toBe(2);
    const u = made({}).put('A1', 0).fire('monsterPhaseStart');
    block(u, at, 4, []); send(u, { key: 'x' }, at); block(u, at, 4, null); send(u, { key: 'a' }, at); send(u, { key: 'b' }, at); send(u, { key: 'c' }, at);
    expect(wolves(u)).toBe(2);
  });
  it('audit rule.10-5-9 (14818): Knocked Out in the zone is not extracted, and over an edge, where there is no route at all, the objective stays behind while treasure goes along', () => {
    const def = { rounds: 2, exits: () => null, objects: () => [idol, { at: 's2', kind: 'portal', key: 'gate', name: 'Portal', x: { exit: 1, pass: true } }], judge: { out: 'one' as const, done: () => true } };
    const t = made(def); t.put('A1', 'gate').set((s) => { s.units[0].sq = t.obj('gate').sq; }).fell('A1').until(3);
    expect([t.u('A1').at === 'escaped', t.end_!.grade]).toEqual([false, 'catastrophe']);
    // R-58: the edge is a legal extraction edge then.
    const u = made({ exits: undefined, objects: () => [idol, { at: 's2', kind: 'loot', key: 'sack', name: 'Sack', carry: true, x: { coins: 7 } }], judge: { out: 'one' } });
    u.use('A1', 'idol').end(); again(u, 'A1').use('A1', 'sack').leave('A1');
    expect([u.j.took('idol'), u.obj('idol').held, u.j.took('sack'), u.coins(), u.j.out(0).length]).toEqual([-1, -1, 0, 7, 1]);
  });
  it('audit rule.10-5-9 (14818): empty-handed by the scenario\'s own route is extracted, and the last survivor has to leave too', () => {
    const t = made({ judge: { out: 'one', done: () => true } }, { size: 2 }).fell('A2');
    expect(t.judge().end_).toBeNull();
    expect(t.leave('A1').end_).toMatchObject({ winner: 0, grade: 'major' });
  });
  it('audit rule.10-5-10 (14829): a fail condition that is met goes before the Withdrawal, and nobody out is a Catastrophe', () => {
    const t = made({}, { size: 2 }).fell('A2').set((s) => { s.units[0].at = 'escaped'; s.units[0].x = { ...s.units[0].x, out: 'core' }; s.scen.$fail = 'Lost.'; }).judge();
    expect(t.end_!.grade).toBe('catastrophe');
    expect(made({}, { size: 2 }).fell('A2').leave('A1').end_).toMatchObject({ grade: 'withdrawal', winner: -1 });
    const u = made({}, { size: 1 }).fell('A1');
    if (!u.end_) u.set((s) => { s.units[0].at = 'dead'; }).judge();
    expect(u.end_).toMatchObject({ grade: 'catastrophe' });
  });
  it('audit rule.10-5-10 (14840): one Secondary Objective left undone makes it costly, and one that is claimed makes it major', () => {
    for (const [done, grade] of [[false, 'costly'], [true, 'major']] as const) { const t = made({ judge: { out: 'one', done: () => true } }, { sec: CHIME }); if (done) t.set((s) => { (s.parties[0]!.coins as unknown[]).push({ n: 6, why: 'Chimes', banked: false, kind: 'secondary', ent: CHIME }); }); expect(t.leave('A1').end_!.grade).toBe(grade); }
  });
  it('audit rule.10-5-11 (14850): 3/4 of the whole sum and not of each part, rounded down', () => {
    const t = made({ judge: { out: 'one', done: () => true } }, { sec: CHIME }).ops('A1', ops({ op: 'coins', n: 3, kind: 'primary' }, { op: 'coins', n: 3, kind: 'primary' }, { op: 'coins', n: 5, kind: 'primary' })).leave('A1');
    // 11 x 3/4 = 8.25. Part by part it would be 2 + 2 + 3.
    expect(t.end_!.coins[0]).toBe(8);
  });
  it('audit rule.10-6-10 (15015), rule.10-5-10 (14831): too few Heroes left is no defeat during play, and the last may still withdraw with what they carry', () => {
    const t = made({ objects: () => [idol], judge: { out: 'half', done: () => true } }, { size: 3 });
    for (const x of ['A2', 'A3']) t.fell(x).set((s) => { s.units[t.id(x)].at = 'dead'; });
    expect(t.judge().end_).toBeNull();
    expect(t.use('A1', 'idol').leave('A1').end_).toMatchObject({ grade: 'withdrawal', coins: [30, 0] });
  });
  it('audit rule.10-6-10 (15006): before the objective is done, too few Heroes are no defeat', () => {
    const t = made({}, { size: 4 }); for (const x of ['A2', 'A3', 'A4']) t.fell(x).set((s) => { s.units[t.id(x)].at = 'dead'; });
    expect([t.judge().end_, t.j.need]).toEqual([null, 2]);
  });
  it('audit rule.10-5-5 (14773): a party of three that is one short at the round limit has lost, though the objective is complete', () => {
    const t = made({ rounds: 3, judge: { out: 'half', done: () => true } }, { size: 3 }).leave('A1');
    expect(t.until(3).end_).toBeNull();
    expect(t.until(4).end_).toMatchObject({ grade: 'catastrophe' });
  });
  it('audit rule.10-5-6 (14781), rule.10-5-2 (14720): three Heroes at APL 2, as in the example: 4 Groups, all Resting, before the first Hero', () => {
    const t = made({ finalGroups: undefined, random: [{ at: 'g1' }, { at: 'g2' }, { at: 'g3' }, { at: 'g4' }] }, { size: 3, lvl: 2, sec: [], wea: 'roll' });
    expect([t.s.apl, t.s.groups.length, t.s.groups.some((g) => g.awake), (t.s.scen.sec as string[]).length]).toEqual([2, 4, false, 1]);
  });
});

describe('10.4 and 10.6: scaling', () => {
  it('audit rule.10-4 (12015): items count at their list price in the comparison, and a tie goes to the printed Tiebreaker alone', () => {
    const t = made({ rounds: 2, judge: { winner: () => null, tie: (_, x) => (x ? 0 : 1) } }, { mode: 'pvpve' }).set((s) => { for (const [i, c] of [[0, { n: 0, worth: 8 }], [1, { n: 8 }]] as const) (s.parties[i]!.coins as unknown[]).push({ why: 'x', banked: false, kind: 'loot', ...c }); });
    expect(t.until(3).end_).toMatchObject({ winner: 0, grade: 'win' });
  });
  it('audit rule.10-6-3.lower-apl-party-bonus (14910): the difference of two whole APLs, for the second party as well, and nobody gains it when they are equal', () => {
    const base = made({}, { mode: 'pvpve', lvl: [1, 1] }), t = made({}, { mode: 'pvpve', lvl: [3, 1] });
    expect([t.u('B1').luck - base.u('B1').luck, t.u('B2').luck - base.u('B2').luck, t.u('A1').luck - made({}, { mode: 'pvpve', lvl: [3, 3] }).u('A1').luck]).toEqual([2, 2, 0]);
    expect(made({}, { mode: 'pvpve', lvl: [3, 3] }).laid.some((e) => e.t === 'note' && e.k === 'lowerApl')).toBe(false);
  });
  it('audit rule.10-6-3.scenario-apl-in-competitive-pvpve (14916), solo-and-co-op-apl (14902), competitive-pvpve-apl (14906): 4 and 5 make 4, and in solo play the party\'s own', () => {
    expect([made({}, { mode: 'pvpve', lvl: [4, 5] }).s.apl, made({}, { mode: 'pvpve', lvl: [10, 1] }).s.apl, made({}, { lvl: 4, size: 3 }).s.apl]).toEqual([4, 5, 4]);
  });
  it('audit rule.10-6-4.maximum-group-cap (14951): with all six reserved there is no random Group', () => {
    const t = made({ finalGroups: undefined, reserve: 4, groups: () => [1, 2].map((i) => ({ name: `G${i}`, units: [{ m: WOLF, at: `s${i}` }] })), random: [{ at: 'g1' }] }, { mode: 'pvpve', size: 4, variants: ['groups:1'] });
    expect(t.s.groups.filter((g) => g.x?.rnd)).toHaveLength(0);
  });
  it('audit rule.10-6-4 (14924): several Monsters under one heading reserve one Group', () => {
    const t = made({ finalGroups: undefined, groups: () => [{ name: 'Pack', units: [1, 2, 3].map(() => ({ m: WOLF, at: 's1' })) }], random: [{ at: 'g1' }] }, { mode: 'pvpve', size: 4 });
    expect([t.s.groups.filter((g) => g.x?.rnd).length, t.s.groups.length]).toEqual([5, 6]);
  });
  it('audit rule.10-6-5 (14955): on all boards a repeated instruction puts its Group more than 6" from every other random Group', () => {
    const near: string[] = [];
    for (const m of T.maps.values()) for (const seed of [1, 2]) {
      const r = generate(m as never, seed, { size: 4, mode: 'pvpve' } as never), g = Object.entries(r.map.marks as Record<string, number[]>).filter(([n]) => /^g\d+$/.test(n)), w = r.map.w;
      for (const id of (r.report as { extra: string[] }).extra) for (const [n, c] of g) if (n !== id) { const a = r.map.marks[id][0], d = Math.min(...c.map((b: number) => distHalf(w, a, 1, b, 1))) / 2; if (d <= 6) near.push(`${m.id} seed ${seed}: ${id} and ${n}, ${d}`); }
    }
    expect(near).toEqual([]);
  });
  it('audit rule.10-6-5 (14955): what is special about a numbered Group is not repeated', () => {
    const t = made({ finalGroups: 3, random: [{ at: 'g1', awake: true, round: 3 }] });
    expect(t.s.groups.map((g) => [g.awake, !!g.x?.wait])).toEqual([[false, true], [false, false], [false, false]]);
  });
  it('audit rule.10-6-7 (14969): the Boar of a Boss Deployment is no Boss under 9.7, for its entry does not say so', () => {
    const t = printedOne();
    expect((t.u('boar').mon as { role?: string }).role === 'Boss' || (t.u('boar').mon as { boss?: unknown }).boss === true).toBe(false);
  });
  it('audit rule.10-6-8 (14973): one Minion more for four Heroes, also in a reinforcement, none for three, and none for an Elite or without the keyword', () => {
    const elite = [...T.roles].find(([m, r]) => r === 'Elite' && m.startsWith('mon.'))![0];
    const n = (m: string, size: number, minionSwarm: boolean): [number, number] => { const t = made({ minionSwarm, groups: (a) => [{ name: 'G', units: a.monsters(m, 2, 's1') }] }, { size }); const first = t.s.units.filter((u) => u.key === m).length; send(t, { key: 'z', units: [{ m, n: 2 }] }, plain(t)); return [first, t.s.units.filter((u) => u.key === m).length - first]; };
    expect([n(ZOMBIE, 4, true), n(ZOMBIE, 3, true), n(ZOMBIE, 4, false), n(elite, 4, true)]).toEqual([[3, 3], [2, 2], [2, 2], [2, 2]]);
  });
  it('audit rule.10-6-9.solo-and-co-op-objective-scaling (14988): the printed number for four Heroes, and never none', () => {
    const n = (size: number, printed: number): number => { let got = 0; made({ prepare: (a) => { got = a.scaled(printed); } }, { size }); return got; };
    expect([n(1, 1), n(1, 4), n(3, 6), n(2, 7), n(4, 7)]).toEqual([1, 1, 5, 4, 7]);
  });
});

describe('what the engine author finished: reinforcements', () => {
  it('audit jny.mire.19 (15452, 11037): an event that a seventh Group would need fails, so that nobody is asked and the ferry is kept', () => {
    const t = made({ groups: () => [1, 2, 3, 4, 5, 6].map((i) => ({ name: `G${i}`, units: [{ m: WOLF, at: i < 4 ? `s${i}` : `g${i - 3}`, key: `w${i}` }] })) }, { mode: 'pvpve', carried: { ferry: [{ side: 0, n: 1, ent: 'jny.mire.19' }] } });
    const asks = (): number => t.asked.filter((q) => /ignore these reinforcements/.test(q.title)).length, go = (): Scene => t.ops('', ops({ op: 'arrive', units: [{ m: WOLF }], at: 'edge:random', key: 'z' }));
    go();
    expect([groupsOn(t.s), asks(), t.s.scen.$ferry ?? 0]).toEqual([6, 0, 0]);
    t.fell('w1', 'A1').say('yes'); go();
    expect([groupsOn(t.s), asks(), t.s.scen.$ferry]).toEqual([5, 1, 1]);
    go();
    expect([groupsOn(t.s), asks()]).toEqual([6, 1]);
  });
});

describe('what the sections announce', () => {
  const place = (t: Scene, f: (e: Record<string, unknown>) => boolean): number => t.laid.findIndex((e) => f(e as never));
  it('audit rule.10 (11017): neutral Monsters belong to neither party, in either mode, and a duel has no Pressure Clock in its place', () => {
    const t = made({ finalGroups: 2, random: [{ at: 'g1' }] }, { mode: 'pvpve' });
    expect([t.s.units.filter((u) => u.kind === 'monster').every((u) => u.side === 2), t.s.scen.clock]).toEqual([true, undefined]);
  });
  it('audit rule.10.reading-a-scenario-before-setup (11047): the tracker follows the state and not the other way about', () => {
    define(M, { clock: 'clock.ritual' }); const t = made({ clock: 'clock.ritual' }).until(4), p = makePlan(db, { scenario: M, mode: 'pve' }), was = JSON.stringify(t.s), b = briefing(db, t.s, p, []);
    expect([b.clock?.now, b.clock?.of, JSON.stringify(t.s) === was]).toEqual([3, 6, true]);
  });
  it('audit rule.10.scenario-scaling-field-reference (11049): the 36 entries name one of the four clocks each, and what is defined keeps the printed last round', () => {
    const l = (db.raw as unknown as { scenarios: { id: string; blocks: { label: string; text: string }[] }[] }).scenarios, text = (id: string, k: string): string => l.find((x) => x.id === id)?.blocks.find((b) => b.label === k)?.text ?? '';
    for (const x of l) expect(text(x.id, 'Pressure Clock'), x.id).toMatch(/Collapse|Swarm|Ritual|Pursuit/);
    SCN.scenarios.set(S, real!);
    for (const [id, d] of SCN.scenarios) if (id !== M && l.some((x) => x.id === id)) expect(l.find((x) => x.id === id)!.blocks.map((b) => b.text).join(' ').replaceAll('*', ''), id).toMatch(new RegExp(`Round ${d.rounds}\\b|\\b${d.rounds} rounds`));
  });
  it('audit rule.10-1 (11074), rule.10-1.preparation-steps (11112): what the scenario places stands before what the parties place, and both before the Monsters, who each have a Guard Point', () => {
    const t = printedOne({ mode: 'pvpve', sec: CHIME }), chest = place(t, (e) => e.t === 'place' && e.kind === 'chest'), chime = place(t, (e) => e.t === 'place' && e.kind === 'chime'), mon = place(t, (e) => e.t === 'place' && e.how === 'setup');
    expect(chest >= 0 && chest < chime && chime < mon).toBe(true);
    expect(t.s.groups.every((g) => Number.isInteger(g.guard) && g.guard >= 0)).toBe(true);
  });
  it('audit rule.10-1-1 (11122): the 36 pairs of rolls give the 36 scenarios, and the second die is that of the Scenario Roll', () => {
    const got = new Set<string>();
    for (let c = 1; c <= 6; c++) for (let r = 1; r <= 6; r++) { const l = [c, r], x = chooseGround((d) => { expect(d).toBe(6); return l.shift()!; }); expect(x.scenario).toMatch(new RegExp(`-${r}$`)); got.add(x.scenario); }
    expect(got.size).toBe(36);
  });
  it('audit rule.10-3.climate-3-undermarches-cavern-conditions-table (11963): one Condition for both parties, and matched play rolls none', () => {
    const CAVE = 'scn.undermarches-1', was = SCN.scenarios.get(CAVE); define(CAVE, {});
    const n = (variants: string[]): [number, boolean] => { const t = scene(CAVE, { mode: 'pvpve', wea: 'roll', variants }); return [t.laid.filter((e) => e.t === 'roll' && e.why === 'Weather').length, /^wea\.undermarches\./.test(String(t.s.scen.wea))]; };
    expect([n([]), n(['matched'])]).toEqual([[1, true], [0, false]]);
    if (was) SCN.scenarios.set(CAVE, was); else SCN.scenarios.delete(CAVE);
  });
  it('audit rule.10-5-1 (14705), rule.10-6-1.solo-and-cooperative-play (14873): all Heroes are of one side, and nobody comes with them', () => {
    for (const size of [1, 2, 3, 4]) { const t = made({}, { size }); expect([t.s.units.map((u) => [u.kind, u.side]), t.s.parties[1]]).toEqual([Array(size).fill(['hero', 0]), null]); }
  });
  it('audit rule.10-5-3 (14738): in two rounds each Hero activates once a round, one after the other with no Monster between them', () => {
    for (let seed = 1; seed <= 4; seed++) {
      define(M, { groups: () => [{ name: 'W', awake: true, units: [{ m: WOLF, at: 's1', key: 'w' }] }] });
      let s = begun(M, { size: 3, seed }).state; const l: [number, string, number][] = [];
      for (let i = 0; i < 400 && s.round < 3 && !s.over; i++) { const q = s.ask!; if (q.point === 'act' && s.units[q.u].kind === 'hero' && l.at(-1)?.[2] !== q.u) l.push([s.round, s.phase, q.u]); s = E.step(s, E.legal.fallback(s, q)!).state; }
      for (const r of [1, 2]) { const x = l.filter((y) => y[0] === r); expect(x.every((y) => y[1] === 'party')).toBe(true); expect(new Set(x.map((y) => y[2])).size).toBe(x.length); }
      expect(l.filter((y) => y[0] === 1)).toHaveLength(3);
    }
  });
  it('audit rule.10-6 (14861), rule.10-6-6 (14961): two Heroes are three Groups, as one party or as two, all Resting and all before the first Hero of either party', () => {
    for (const o of [{ size: 2 }, { size: 1, mode: 'pvpve' as const }]) {
      const t = made({ finalGroups: undefined, random: [{ at: 'g1' }, { at: 'g2' }, { at: 'g3' }] }, o), last = t.laid.map((e) => e.t === 'note' && e.k === 'groupMade').lastIndexOf(true);
      expect([t.s.groups.length, t.s.groups.some((g) => g.awake), last < place(t, (e) => e.t === 'place' && e.how === 'deploy')]).toEqual([3, false, true]);
    }
  });
  it('audit rule.10-6-1.competitive-pvpve-play (14877): the first party may not be the smaller one either', () => {
    const ids = (db.raw as unknown as { heroes: { id: string }[] }).heroes.map((h) => h.id).filter((h) => h.startsWith('hero.basic.'));
    SCN.scenarios.set(S, real!);
    expect(() => makePlan(db, { scenario: S, mode: 'pvpve', size: 2, parties: [{ ids: ids.slice(0, 1) }, { ids: ids.slice(1, 3) }] } as never)).toThrow(/2 Heroes/);
  });
  it('audit rule.10-6-1.hirelings-and-summons (14888), rule.10-5-10 (14834): a Summon that is left is no Hero, so that the adventure is lost', () => {
    const t = made({}, { size: 1 }).ops('A1', ops({ op: 'summon', key: 'mon.summon.infernal-imp', at: 'self', within: 3 }));
    expect(t.s.units.filter((u) => u.kind === 'summon' && u.at === 'in')).toHaveLength(1);
    t.fell('A1'); if (!t.end_) t.set((s) => { s.units[0].at = 'dead'; }).judge();
    expect(t.end_).toMatchObject({ winner: -1, grade: 'catastrophe' });
  });
  it('audit rule.10-6-2 (14892): 3 AP for every Hero of every size in both modes, also in the second round, whatever was left', () => {
    for (const mode of ['pve', 'pvpve'] as const) for (const size of [1, 2, 3, 4]) { const t = made({}, { mode, size }); t.round(); expect(t.s.units.filter((u) => u.kind === 'hero').map((u) => [u.apMax, u.ap])).toEqual(Array(mode === 'pve' ? size : 2 * size).fill([3, 3])); }
  });
  it('audit rule.10-6-3 (14898): with parties of APL 1 and 4 the Scenario APL of 2 sets the Coins and the treasure, for both', () => {
    const t = made({}, { mode: 'pvpve', lvl: [1, 4] });
    expect([t.j.coin, tierOf(t.s.apl)]).toEqual([10, 1]);
  });
  it('audit rule.10-6-4.scenario-specific-monster-coin-value (14938): the scale follows the APL of the adventure', () => {
    const cv = (m: string, lvl: number): number => { const t = made({ groups: () => [{ name: 'X', awake: true, units: [{ m, at: 's1', key: 'x' }] }] }, { lvl }); t.fell('x', 'A1'); return t.coins(); };
    // The Warden is of the LVL of the APL: once 6 Coins at APL 1, and once 26 at APL 6.
    expect([cv('mon.antlered-warden', 1), cv('mon.antlered-warden', 6)]).toEqual([6, 26]);
  });
  it('audit rule.10-6-9 (14984), competitive-pvpve-objective-scaling (14996), scope-of-objective-scaling (15000): one Hero a side has every printed marker, and optional chests are never scaled', () => {
    const def: Parameters<typeof define>[1] = { objects: (a) => a.scaledMarks('s').map((at) => ({ at, kind: 'stone', name: 'Standing Stone', primary: true })) }, n = (o: SceneOpts): number => made(def, o).j.objs('stone').length;
    expect(n({ mode: 'pvpve', size: 1 })).toBe(n({ size: 4 }));
    expect(n({ size: 3 })).toBe(Math.ceil((n({ size: 4 }) * 3) / 4));
    for (const mode of ['pve', 'pvpve'] as const) for (const size of [1, 4]) expect(printedOne({ mode, size }).j.objs('chest')).toHaveLength(3);
  });
});

describe('the second sweep', () => {
  const late = { finalGroups: 1, random: [{ at: 'g1', wait: true, fixed: () => [{ mon: WOLF, n: 2 }] }] };
  const slay = (t: Scene): Scene => t.ops('', t.s.units.filter((u) => u.key === WOLF && u.at === 'in').map((u) => ({ op: 'lose', to: `$x${u.id}`, roll: '999', sure: true })) as unknown as Op[], Object.fromEntries(t.s.units.filter((u) => u.key === WOLF && u.at === 'in').map((u) => [`x${u.id}`, u.id])));
  it('audit rule.10-1.competitive-matched-play-variant (11169), rule.10-1.secondary-objective-draft-variant (11175): together they are one or the other: one shared objective, the first of the list, and no Weather', () => {
    for (const seed of [1, 2, 3]) {
      const t = made({}, { mode: 'pvpve', sec: [], wea: 'roll', variants: ['matched', 'draft'], seed });
      expect([t.s.scen.sec, t.laid.filter((e) => e.t === 'roll' && /Weather|Secondary/.test(String(e.why))).length]).toEqual([[T.secondary.get('greenmark')![0].id], 0]);
      const d = made({}, { mode: 'pvpve', sec: [], wea: 'roll', variants: ['draft'], seed });
      expect([new Set(d.s.scen.sec as string[]).size, d.laid.filter((e) => e.t === 'roll' && e.why === 'Weather').length]).toEqual([2, 1]);
    }
  });
  it('audit rule.10-5 (14699): a whole setup in solo play is the same, roll for roll, with the variants of competitive play and without', () => {
    const f = (variants: string[]): string => JSON.stringify(begun(S, { size: 3, sec: [], wea: 'roll', seed: 4, variants }).events);
    SCN.scenarios.set(S, real!);
    expect(f(['matched', 'draft'])).toBe(f([]));
  });
  it('audit rule.10.defeated-monster-groups (11039): the Group that waits is defeated only when the last of it has come and fallen, and it holds up no other Group', () => {
    const t = made(late, { size: 1 }).put('A1', 0), at = plain(t);
    send(t, { key: 'other', units: [{ m: ZOMBIE, n: 1 }] }, 30 * t.s.map.w + 1);
    block(t, at, 6, [at]).fire('monsterPhaseStart').run((g) => { arriveGroup(g, 1, at); });
    slay(t); expect([wolves(t), beaten(t.s, 1)]).toEqual([0, false]);
    t.ops('', ops({ op: 'lose', to: '$x', roll: '999', sure: true }), { x: t.s.units.find((u) => u.key === ZOMBIE)!.id });
    expect(beaten(t.s, 2)).toBe(true);
    block(t, at, 6, null).set((s) => { s.round++; }).fire('monsterPhaseEnd');
    expect([wolves(t), beaten(t.s, 1)]).toEqual([1, false]);
    slay(t); expect(beaten(t.s, 1)).toBe(true);
  });
  // The second try of arriveGroup() asks for room within 2" again, although the first of the Group stands already.
  it('audit rule.10 (11037, 7600): whoever waits for room comes to a place 3" from the point as well, for the first of the Group stands already', () => {
    const t = made(late, { size: 1 }).put('A1', 0), at = plain(t);
    block(t, at, 6, [at]).fire('monsterPhaseStart').run((g) => { arriveGroup(g, 1, at); });
    expect(wolves(t)).toBe(1);
    block(t, at, 6, null); block(t, at, 6, [at, at + 3]).set((s) => { s.round++; }).fire('monsterPhaseEnd');
    expect(wolves(t)).toBe(2);
  });
  it('audit rule.10 (11037): the rest of a Group makes no seventh, and with none of it standing it does', () => {
    for (const [alive, n] of [[true, 2], [false, 0]] as const) {
      const t = made(late, { size: 1 }).put('A1', 0), at = plain(t), w = t.s.map.w;
      block(t, at, 6, [at]).fire('monsterPhaseStart').run((g) => { arriveGroup(g, 1, at); });
      if (!alive) slay(t);
      t.set((x) => { x.phase = 'party'; });
      for (let i = 0; i < 6 - (alive ? 1 : 0); i++) send(t, { key: `k${i}`, units: [{ m: ZOMBIE, n: 1 }] }, 34 * w + 1 + i * 5);
      expect(groupsOn(t.s)).toBe(6);
      block(t, at, 6, null).set((s) => { s.round++; }).fire('monsterPhaseEnd');
      expect([alive, wolves(t), beaten(t.s, 1)]).toEqual([alive, n, !alive]);
    }
  });
  it('audit rule.10.secondary-objective-extraction (11027): in competitive play the fallback edge takes the Secondary Objective out, and the Core objective and the NPC of the Core Scenario stay near it', () => {
    const t = made({ exits: () => null, objects: () => [idol, { at: 's2', kind: 'token', key: 'rose', name: 'Rose', carry: true, cv: '6', x: { sec: BLOOM } }], ready: (a) => { a.npc('mon.lost-child', 's3', { key: 'child', worth: 30 }); } }, { mode: 'pvpve' });
    t.use('A1', 'idol').end();
    expect(EXITS.of(t.s, t.u('A1'))).toBeNull();
    again(t, 'A1').use('A1', 'rose').end().put('child', 'A1').set((s) => { s.units[t.id('child')].x!.with = t.id('A1'); });
    again(t, 'A1').leave('A1');
    expect([t.u('A1').at, t.obj('rose').owner, t.obj('idol').held, t.obj('idol').gone ?? false, t.u('child').at, t.coins(0)]).toEqual(['escaped', 0, -1, false, 'in', 6]);
    // Somebody else may lead the child on.
    expect(t.u('child').x!.with).toBeUndefined();
  });
  it('audit rule.10-5-9 (14823): an NPC who is saved is no Hero toward the number that must extract', () => {
    const t = made({ ready: (a) => { a.npc('mon.lost-child', 's1', { key: 'child', worth: 30 }); }, judge: { out: 'half', done: (j) => j.saved('child') === 0 } }, { size: 3 });
    t.put('A1', 'child').set((s) => { s.units[t.id('child')].x!.with = t.id('A1'); }).leave('A1');
    expect([t.u('child').at, t.j.saved('child'), t.j.out(0).length, t.end_]).toEqual(['escaped', 0, 1, null]);
    expect(t.leave('A2').end_).toMatchObject({ winner: 0 });
  });
  it('audit rule.10-6-10 (15006): the number comes from the party at the start: 1, 1, 2, and 2, also when two of four are dead', () => {
    expect([1, 2, 3, 4].map((size) => made({}, { size }).j.need)).toEqual([1, 1, 2, 2]);
    const t = made({ judge: { out: 'half', done: () => true } }, { size: 4 });
    for (const x of ['A3', 'A4']) t.fell(x).set((s) => { s.units[t.id(x)].at = 'dead'; });
    expect([t.judge().end_, t.j.need]).toEqual([null, 2]);
    expect(t.leave('A1').end_).toBeNull();
    expect(t.leave('A2').end_).toMatchObject({ winner: 0 });
  });
  it('audit rule.10-5-10 (14829, R-55): the objective is done, one of three is out, and the others are dead: no victory, and what was carried out is kept', () => {
    const t = made({ judge: { out: 'half', done: () => true } }, { size: 3 }).leave('A1');
    expect(t.end_).toBeNull();
    t.fell('A2').set((s) => { s.units[t.id('A2')].at = 'dead'; }).judge();
    expect(t.end_).toBeNull();
    t.fell('A3').set((s) => { s.units[t.id('A3')].at = 'dead'; }).judge();
    expect(t.end_).toMatchObject({ winner: -1, grade: 'withdrawal' });
  });
  it('audit rule.10-5-5 (14775): what a rule gives to the winner of the Setup Roll-off, or takes for the party, still reaches the party in solo play', () => {
    const give = (side: string): number => made({}).ops('', ops({ op: 'party', side, do: [{ op: 'coins', n: 9 }] })).coins(0);
    expect([give('winner'), give('loser')]).toEqual([9, 0]);
  });
});

/* Sweep 3, auditor b1. */
describe('sweep 3: placement (11037)', () => {
  const mixed = { finalGroups: 1, random: [{ at: 'g1', wait: true, fixed: () => [{ mon: 'mon.dire-bear', n: 1 }, { mon: WOLF, n: 1 }] }] };
  const bears = (t: Scene): number => t.s.units.filter((u) => u.key === 'mon.dire-bear' && u.at === 'in').length;
  it('sweep3 rule.10 (11037): "delay that placement": a Large Monster without room does not hold back a smaller one of its Group that has a legal space', () => {
    const t = made(mixed, { size: 1 }).put('A1', 0), at = plain(t);
    block(t, at, 6, [at]).fire('monsterPhaseStart').run((g) => { arriveGroup(g, 1, at); });
    expect([bears(t), wolves(t)]).toEqual([0, 1]);
    block(t, at, 6, null).set((s) => { s.round++; }).fire('monsterPhaseEnd');
    expect([bears(t), wolves(t)]).toEqual([1, 1]);
  });
  it('sweep3 rule.10 (11037): the same for Monsters that an event sends', () => {
    const t = made({}, { size: 1 }).put('A1', 0), at = plain(t);
    block(t, at, 6, [at]).fire('monsterPhaseStart'); send(t, { key: 'x', units: [{ m: 'mon.dire-bear', n: 1 }, { m: WOLF, n: 1 }] }, at);
    expect([bears(t), wolves(t)]).toEqual([0, 1]);
    block(t, at, 6, null).set((s) => { s.round++; }).fire('monsterPhaseEnd');
    expect([bears(t), wolves(t), t.s.groups.length]).toEqual([1, 1, 1]);
  });
  it('sweep3 rule.10 (11037): at the later point a smaller Monster comes although the Large one of its Group never finds room', () => {
    const t = made(mixed, { size: 1 }).put('A1', 0), at = plain(t);
    block(t, at, 6, []).fire('monsterPhaseStart').run((g) => { arriveGroup(g, 1, at); });
    expect(bears(t) + wolves(t)).toBe(0);
    block(t, at, 6, null); block(t, at, 6, [at]).set((s) => { s.round++; }).fire('monsterPhaseEnd');
    expect([bears(t), wolves(t), t.s.units.some((u) => u.at === 'reserve'), (t.s.scen.$late as unknown[]).length]).toEqual([0, 1, false, 0]);
  });
  it('sweep3 rule.10 (11037, 7600): of two Monsters that an event sends, the one that waited may come to a place 3" from the point, for its Group stands already', () => {
    const t = made({}, { size: 1 }).put('A1', 0), at = plain(t);
    block(t, at, 6, [at]).fire('monsterPhaseStart'); send(t, { key: 'x', units: [{ m: WOLF, n: 2 }] }, at);
    expect(wolves(t)).toBe(1);
    block(t, at, 6, null); block(t, at, 6, [at, at + 3]).set((s) => { s.round++; }).fire('monsterPhaseEnd');
    expect(wolves(t)).toBe(2);
  });
  it('sweep3 rule.10 (11037, R-322): a Monster to be placed "adjacent" with no adjacent room takes the nearest legal space within 3", and at 4" waits', () => {
    for (const [d, n] of [[3, 1], [4, 0]]) { const t = made({}, { size: 1 }).put('A1', 0), at = plain(t); block(t, at, 5, [at + d]); send(t, { key: 'x', beside: { sz: 1, z: 0 } }, at); expect([d, wolves(t)]).toEqual([d, n]); }
  });
  it('sweep3b rule.10 (11037): "within 3 inches" of a point has a legal space at 3", so nobody waits, and at 4" the Monster does', () => {
    for (const [d, n] of [[3, 1], [4, 0]]) { const t = made({}, { size: 1 }).put('A1', 0), at = plain(t); block(t, at, 6, [at + d]); send(t, { key: 'x', within: 3 }, at); expect([d, wolves(t), ((t.s.scen.$late ?? []) as unknown[]).length]).toEqual([d, n, 1 - n]); }
  });
  it('sweep3b rule.10 (11037, R-322): "within 1 inch" of a point without room takes the nearest legal space within 3" at once, and at 4" waits', () => {
    for (const within of [0, 1, 1.5]) for (const [d, n] of [[3, 1], [4, 0]]) { const t = made({}, { size: 1 }).put('A1', 0), at = plain(t); block(t, at, 6, [at + d]); send(t, { key: 'x', within }, at); expect([within, d, wolves(t)]).toEqual([within, d, n]); }
  });
  it('sweep3b rule.10 (11037, R-322): the 3" beside a Large combatant count from its nearest square on every side alike', () => {
    for (const [d, n] of [[-3, 1], [-4, 0], [4, 1], [5, 0]]) for (const row of [0, 1]) {
      const t = made({}, { size: 1 }).put('A1', 0), at = plain(t), w = t.s.map.w, q = row ? at + d * w : at + d; block(t, at, 7, [q]); send(t, { key: 'x', beside: { sz: 2, z: 0 } }, at);
      expect([d, row, t.s.units.filter((u) => u.key === WOLF && u.at === 'in').map((u) => u.sq)]).toEqual([d, row, n ? [q] : []]);
    }
  });
});

/* Sweep 3, auditor b3. */
describe('sweep 3: placement once more (11037)', () => {
  const at_ = (t: Scene, m = WOLF): number[] => t.s.units.filter((u) => u.key === m && u.at === 'in').map((u) => u.sq);
  const waits = (t: Scene): number => ((t.s.scen.$late ?? []) as unknown[]).length;
  it('sweep3c rule.10 (11037): of two Monsters "within 1 inch" one takes the space at 1" and the other the one at 2" at once, and a third waits for the end of the next Monster Phase', () => {
    for (const mode of ['pve', 'pvpve'] as const) { const t = made({}, { size: 1, mode }).put('A1', 0), at = plain(t);
    block(t, at, 6, [at + 1, at - 2, at + 4]).fire('monsterPhaseStart'); send(t, { key: 'x', within: 1, units: [{ m: WOLF, n: 3 }] }, at);
    expect([at_(t), waits(t)]).toEqual([[at + 1, at - 2], 1]);
    // The Monster Phase that is going on is not the next one.
    block(t, at, 6, null).fire('monsterPhaseEnd'); expect([wolves(t), waits(t)]).toEqual([2, 1]);
    t.set((s) => { s.round++; }).fire('monsterPhaseEnd');
    expect([wolves(t), waits(t), t.gap(at_(t)[2], at) <= 1]).toEqual([3, 0, true]); }
  });
  it('sweep3c rule.10 (11037): "within 3 inches" at the later point too: a space at 3" is taken, one at 4" is not, and then the placement has failed for good', () => {
    for (const [d, n] of [[3, 1], [4, 0]]) {
      const t = made({}, { size: 1 }).put('A1', 0), at = plain(t);
      block(t, at, 6, []).fire('monsterPhaseStart'); send(t, { key: 'x', within: 3 }, at); expect([wolves(t), waits(t)]).toEqual([0, 1]);
      block(t, at, 6, null); block(t, at, 6, [at + d]).set((s) => { s.round++; }).fire('monsterPhaseEnd'); expect([d, wolves(t), waits(t)]).toEqual([d, n, 0]);
      block(t, at, 6, null).set((s) => { s.round++; }).fire('monsterPhaseEnd'); expect([d, wolves(t)]).toEqual([d, n]);
    }
  });
  it('sweep3c rule.10 (11037, R-322): a Large Monster is near by its nearest square: 3" to the left of the point its corner is 4" away', () => {
    for (const [d, n] of [[-4, 1], [-5, 0], [3, 1], [4, 0]]) {
      const t = made({}, { size: 1 }).put('A1', 0), at = plain(t), w = t.s.map.w, q = at + d;
      block(t, at, 7, [q, q + 1, q + w, q + w + 1]); send(t, { key: 'x', within: 1, units: [{ m: 'mon.dire-bear', n: 1 }] }, at);
      expect([d, at_(t, 'mon.dire-bear')]).toEqual([d, n ? [q] : []]);
    }
  });
  it('sweep3c rule.10 (11037): a Monster that waited makes no seventh Group either, and one that joins a Group on the battlefield still comes', () => {
    for (const [first, n] of [[false, 0], [true, 1]] as const) {
      const t = made({}, { size: 1 }).put('A1', 0), at = plain(t);
      if (first) send(t, { key: 'x', units: [{ m: ZOMBIE, n: 1 }] }, at);
      for (let i = first ? 1 : 0; i < 5; i++) send(t, { key: `k${i}`, units: [{ m: ZOMBIE, n: 1 }] }, 40 + 3 * i);
      expect(groupsOn(t.s)).toBe(5);
      block(t, at, 6, [at]).fire('monsterPhaseStart'); if (!first) t.put('A1', at); send(t, { key: 'x' }, at);
      expect([first, wolves(t), waits(t)]).toEqual([first, 0, 1]);
      t.set((s) => { s.phase = 'party'; }); send(t, { key: 'six', units: [{ m: ZOMBIE, n: 1 }] }, 60); expect(groupsOn(t.s)).toBe(6);
      block(t, at, 6, null).set((s) => { s.round++; s.phase = 'monster'; }).fire('monsterPhaseEnd');
      expect([first, wolves(t), groupsOn(t.s), waits(t)]).toEqual([first, n, 6, 0]);
    }
  });
});
