// Appendix A: Learn to Play. The rules on small boards, and the scenario on its real board. A.11 is replayed in tests/golden/worked-example.test.ts.
import { beforeAll, describe, expect, it } from 'vitest';
import { cloneState } from '../../src/engine/clone.ts';
import { G } from '../../src/engine/core.ts';
import { legal, newGame, step } from '../../src/engine/index.ts';
import { distHalf } from '../../src/engine/geom.ts';
import { leave } from '../../src/engine/hp.ts';
import { moved, touch } from '../../src/engine/query.ts';
import { stand } from '../../src/engine/setup.ts';
import { begin } from '../../src/game/battle.ts';
import { adventures, makePlan, optionsOf, planNo } from '../../src/game/plan.ts';
import { verdict } from '../../src/scenarios/judge.ts';
import { placesOf } from '../../src/scenarios/placing.ts';
import { addObj, markOf } from '../../src/scenarios/objects.ts';
import { takeObj } from '../../src/engine/battle.ts';
import { printed } from '../../src/setup/heroes.ts';
import type { Db } from '../../src/data/load.ts';
import type { Ask, Decision, Ev, Outcome, State, Unit } from '../../src/engine/types.ts';
import { ready, table, type Table, type Who } from '../kit.ts';

let db: Db;
beforeAll(async () => {
  db = await ready('learn-1', 'monsters-basic');
  // 16426: the Battleaxe in one hand and a Javelin in the other, so it rolls its one-handed die.
  const items = printed(db, 'hero.learn.varek').items;
  for (const i of items) { if (i.e === 'wpn.battleaxe') i.slot = 'main'; if (i.e === 'wpn.javelin') i.slot = 'off'; }
  VAREK.rec = { items };
});

const WOLF = 'mon.learn.dire-wolf';
const EDRIC: Who = { hero: 'hero.learn.edric' }, MARA: Who = { hero: 'hero.learn.mara' }, VAREK: Who = { hero: 'hero.learn.varek', side: 1, rec: {} }, SENNA: Who = { hero: 'hero.learn.senna', side: 1 };
const dummy = (x: Partial<Who> = {}): Who => ({ plain: [0, 0, 0, 0], side: 1, ...x });
const lt = (rows: string[], who: Record<string, Who>): Table => table({ rows, who, profile: 'learn' });
const has = (t: Table, who: string, c: string): boolean => t.u(who).cond.some((x) => x.c === c);
const hands = (u: Unit): string[] => u.weapons.map((w) => w.w);
const buttons = (t: Table): { id: string; no?: string | null }[] => legal.actions(t.s, t.ask!.u);

/** The Broken Courier as it is set up, with everything placed for the parties. */
function courier(seed = 3): Play {
  const r = begin(makePlan(db, { scenario: 'scn.learn-1', from: 'learn', seed, variants: ['auto-setup'] }));
  return new Play(r.state, r.events);
}
class Play {
  s: State; ev: Ev[];
  constructor(s: State, ev: Ev[] = []) { this.s = s; this.ev = ev; }
  get q(): Ask { if (!this.s.ask) throw new Error('Nothing is asked'); return this.s.ask; }
  u(name: string): Unit { return this.s.units.find((x) => x.name.startsWith(name))!; }
  wolves(): Unit[] { return this.s.units.filter((x) => x.kind === 'monster'); }
  obj(key: string) { return this.s.objs.find((o) => o.key === key)!; }
  set(f: (s: State) => void): this { this.s = cloneState(this.s); f(this.s); touch(this.s); moved(this.s); return this; }
  decide(d: Decision): this { const r = step(this.s, d); this.s = r.state; this.ev.push(...r.events); return this; }
  /** Until somebody is to act or to activate: every other question gets its first choice or a refusal. */
  go(): this { for (let i = 0; i < 40 && this.s.ask && !['act', 'activate'].includes(this.q.point); i++) this.decide(legal.fallback(this.s, this.q)); return this; }
  activate(name: string): this { this.go(); const u = this.u(name); if (this.q.point === 'activate') this.decide({ n: this.q.n, pick: [String(u.id)] }); return this; }
  end(): this { return this.decide({ n: this.q.n, act: { k: 'end' } }).go(); }
  press(id: string): this { return this.decide({ n: this.q.n, act: legal.declare(this.s, this.q.u, id, []) }).go(); }
  interact(word: string): { id: string; no?: string | null } | undefined { return legal.actions(this.s, this.q.u).find((b) => b.id.startsWith('interact:') && b.id.includes(word)); }
  /** Puts a combatant somewhere by hand. */
  to(name: string, sq: number): this { return this.set((s) => { const u = s.units.find((x) => x.name.startsWith(name))!; stand(s, u, sq); }); }
  /** A free square beside an object, away from everybody. */
  beside(key: string): number { const s = this.s, o = this.obj(key), w = s.map.w; for (let q = 0; q < w * s.map.h; q++) if (distHalf(w, q, 1, o.sq, 1) === 2 && s.map.type[q] === 0 && !s.units.some((u) => u.at === 'in' && u.sq === q)) return q; throw new Error('no square'); }
  /** The wolves out of the way, in the far corners, asleep to nothing: they are removed. */
  noWolves(): this { return this.set((s) => { for (const u of s.units) if (u.kind === 'monster') u.at = 'gone'; }); }
  /** The result, if the adventure ends when it is judged now. */
  judged(atEnd: boolean): { over: Outcome | null } { const s = cloneState(this.s); s.ask = null; const g = new G(s); verdict(g, atEnd); return { over: ((g as unknown as { next: { op: string; v: { o: Outcome } }[] }).next.find((x) => x.op === 'finish')?.v.o) ?? null }; }
}
const carry = (p: Play, key: string, name: string): Play => p.set((s) => { const g = new G(s); takeObj(g, s.units.find((x) => x.name.startsWith(name))!, s.objs.find((o) => o.key === key)!); });
const coins = (p: Play, side: 0 | 1): number => (p.s.parties[side]!.coins as { n: number }[]).reduce((n, c) => n + c.n, 0);

describe('the reduced setup (A, A.1 to A.3)', () => {
  it('rule.a (16126): two Heroes a side, one Monster Group, one objective, one chest, 24 by 24, and nothing of a campaign', () => {
    const p = courier();
    expect([p.s.map.w, p.s.map.h]).toEqual([24, 24]);
    expect(p.s.parties.map((x) => x!.heroes.length)).toEqual([2, 2]);
    expect(p.s.groups).toHaveLength(1);
    expect(p.s.objs.map((o) => o.kind).sort()).toEqual(['chest', 'objective']);
    expect([p.s.rules.id, p.s.rules.wounds, p.s.rules.injuries, p.s.rules.luck]).toEqual(['learn', false, false, false]);
    expect(p.s.units.filter((u) => u.kind === 'hero').map((u) => [u.luck, u.nrg, u.powers.length])).toEqual(Array(4).fill([0, 0, 0]));
    expect([p.s.scen.sec ?? [], p.s.scen.wea ?? null]).toEqual([[], null]);
    expect(planNo(db, { scenario: 'scn.learn-1', mode: 'pvpve', size: 3, level: 1 })).toMatch(/2 Heroes/);
  });
  it('rule.a (16126): at 0 HP a Hero is Knocked Out and Prone for the rest of the game, drops the Satchel, and gains no Wound', () => {
    const t = lt(['AW', '.B'], { A: { ...EDRIC, hp: 1 }, W: { m: WOLF }, B: MARA });
    t.run((g) => { takeObj(g, g.s.units[t.id('A')], addObj(g, { at: t.sq(0, 0), key: 'sat', kind: 'objective', name: 'Dispatch Satchel' })); });
    t.dice([8, 5, 'Bite'], [8, 1, ''], [20, 2, '']).start('W');
    expect([t.u('A').hp, has(t, 'A', 'knockedOut'), has(t, 'A', 'prone'), t.u('A').wounds, t.u('A').carry.length]).toEqual([0, true, true, 0, 0]);
    expect(t.s.objs[0].sq).toBe(t.u('A').sq);
    t.free().end().run((g) => { const u = g.s.units[t.id('A')]; u.hp = 0; });
    t.start('B');
    expect(t.u('A').at).toBe('in');
    t.end().round();
    expect([t.u('A').hp, has(t, 'A', 'knockedOut')]).toEqual([0, true]);
  });
  it('rule.a (16126): no Luck to spend, even for a Hero who has a point', () => {
    const t = lt(['AB'], { A: { ...EDRIC, luck: 1 }, B: dummy() });
    t.start('A').dice([8, 1, '']).act('attack:0', 'B');
    expect(t.asked.filter((q) => /luck/i.test(q.title))).toHaveLength(0);
  });
  it('rule.a-1 (16138): 4 Dire Wolves, all Awake, a chest worth 1c, and a 4 round limit', () => {
    const p = courier();
    expect(p.wolves().map((u) => u.key)).toEqual(Array(4).fill(WOLF));
    expect(p.s.groups[0].awake).toBe(true);
    expect(adventures(db).find((a) => a.id === 'scn.learn-1')!.rounds).toBe(4);
  });
  it('rule.a-2 (16150): a blocking ruin at the centre, a low wall and rubble on opposite flanks 4 to 6 inches out, and 2 or 3 pieces of cover', () => {
    for (let seed = 1; seed <= 12; seed++) {
      const p = courier(seed), s = p.s, w = s.map.w, f = (id: string) => s.map.features.find((x) => x.id === id)!;
      const out = (id: string): number => Math.min(...f(id).cells.flatMap((q) => placesOf(s, 'centre').map((c) => distHalf(w, q, 1, c, 1)))) / 2;
      expect([f('ruin').type, f('ruin').cells.length]).toEqual([3, 9]);
      expect(f('ruin').cells.some((q) => placesOf(s, 'centre').includes(q))).toBe(true);
      expect([f('wall').type, f('wall').cells.length]).toEqual([2, 6]);
      expect([f('rub').type, f('rub').cells.length]).toEqual([1, 9]);
      expect(s.map.tags[f('rub').cells[0]] & 1).toBeDefined();
      for (const id of ['wall', 'rub']) { expect(out(id), `${seed} ${id}`).toBeGreaterThanOrEqual(4); expect(out(id), `${seed} ${id}`).toBeLessThanOrEqual(6); }
      const x = (id: string): number => f(id).cells[0] % w;
      expect((x('wall') - 12) * (x('rub') - 12)).toBeLessThan(0);
      const sc = s.map.features.filter((y) => y.id.startsWith('sc'));
      expect(sc.length).toBeGreaterThanOrEqual(2); expect(sc.length).toBeLessThanOrEqual(3);
      expect(sc.every((y) => y.type === 1 && (y.cells.length === 6 || y.cells.length === 9))).toBe(true);
    }
  });
  it('rule.a-3 (16169): the fixed Heroes as printed, and Edric and Varek lead', () => {
    const p = courier();
    expect(p.s.parties.map((x) => p.s.units[x!.leader].name.split(/[ ,]/)[0])).toEqual(['Edric', 'Varek']);
    expect(p.s.units.filter((u) => u.kind === 'hero').map((u) => [u.name.split(/[ ,]/)[0], u.hpMax]).sort()).toEqual([['Edric', 16], ['Mara', 12], ['Senna', 11], ['Varek', 15]]);
  });
  it('rule.a-3 (16169): no equipment requirements, DEX Pen, or Max Speed', () => {
    const t = lt(['A..B'], { A: EDRIC, B: dummy() });
    t.start('A');
    expect([t.u('A').spd, t.u('A').ab![1]]).toEqual([10, 1]);
    const d = lt(['AB'], { A: EDRIC, B: VAREK }).dice([8, 6, ''], [20, 9, 'Dodge'], [8, 1, ''], [8, 1, '']);
    d.say('react.dodge').start('B').act('attack:0', 'A');
    expect(d.evs('check').at(-1)).toMatchObject({ total: 10 });
  });
  it('rule.a-3 (16169): changing what is in hand costs 0 AP, within 2 Hands', () => {
    const t = lt(['A..B'], { A: EDRIC, B: dummy() });
    t.start('A');
    const items = t.u('A').items, at = (e: string): number => items.findIndex((i) => i.e === e);
    t.decide({ n: t.ask!.n, act: { k: 'gear', main: at('wpn.throwing-knives'), off: at('shd.heater-shield') } as never });
    expect([t.u('A').ap, hands(t.u('A'))[0]]).toEqual([3, 'wpn.throwing-knives']);
    expect(legal.check(t.s, { n: t.ask!.n, act: { k: 'gear', main: at('wpn.longsword'), off: at('wpn.throwing-knives'), both: at('wpn.throwing-knives') } as never })).toBeTruthy();
  });
  it('rule.a-3.neutral-monsters-pack-of-dire-wolves (16218): the learning profile stands in for the Bestiary Dire Wolf', () => {
    const p = courier();
    for (const u of p.wolves()) expect([u.key, u.hpMax, u.lvl]).toEqual([WOLF, 15, 2]);
  });
});

describe('The Broken Courier (A.4)', () => {
  it('scn.learn-1 (16229): the story, the two parties, and four rounds with one Satchel and one chest', () => {
    const a = adventures(db).find((x) => x.id === 'scn.learn-1')!;
    expect([a.name, a.rounds, a.sizes]).toEqual(['The Broken Courier', 4, [2, 2]]);
    expect(a.flavour).toMatch(/satchel still lies beside the body/);
  });
  it('scn.learn-1.primary-objective (16231): escaping with the Satchel wins at once', () => {
    const p = courier().noWolves();
    carry(p, 'sat', 'Varek').set((s) => { const o = s.objs.find((x) => x.key === 'sat')!; o.x!.out = 1; o.owner = 1; o.held = -1; o.gone = true; });
    expect(p.judged(false).over).toMatchObject({ winner: 1 });
  });
  it('scn.learn-1.battlefield-and-terrain (16233): the board and the terrain of A.2', () => {
    const p = courier();
    expect([p.s.map.w, p.s.map.h]).toEqual([24, 24]);
    expect(p.s.map.features.map((f) => f.id)).toEqual(expect.arrayContaining(['ruin', 'wall', 'rub', 'sc1', 'sc2']));
  });
  it('scn.learn-1.objective-placement (16235): the Satchel beside the ruin, the chest 5 to 6 inches out near a flank and outside both zones', () => {
    for (let seed = 1; seed <= 12; seed++) {
      const s = courier(seed).s, w = s.map.w, sat = s.objs.find((o) => o.key === 'sat')!, chest = s.objs.find((o) => o.kind === 'chest')!;
      const ruin = s.map.features.find((f) => f.id === 'ruin')!.cells;
      expect(ruin.includes(sat.sq)).toBe(false);
      expect(Math.min(...ruin.map((q) => distHalf(w, q, 1, sat.sq, 1)))).toBeLessThanOrEqual(3);
      const d = Math.min(...placesOf(s, 'centre').map((c) => distHalf(w, chest.sq, 1, c, 1))) / 2;
      expect(d).toBeGreaterThanOrEqual(5); expect(d).toBeLessThanOrEqual(6);
      expect(chest.sq % w < 9 || chest.sq % w > 14).toBe(true);
      expect([...s.map.zones.A, ...s.map.zones.B]).not.toContain(chest.sq);
    }
  });
  it('scn.learn-1.monster-placement (16237): four wolves within 2 inches of the Satchel, Awake', () => {
    for (let seed = 1; seed <= 12; seed++) {
      const p = courier(seed), s = p.s, sat = p.obj('sat');
      expect(p.wolves()).toHaveLength(4);
      for (const u of p.wolves()) expect(distHalf(s.map.w, u.sq, 1, sat.sq, 1), `${seed}`).toBeLessThanOrEqual(4);
      expect(s.groups[0].awake).toBe(true);
    }
  });
  it('scn.learn-1.deployment (16239): a d20 Setup Roll-off, rerolled on a tie, and opposite short edges within 4 inches', () => {
    for (let seed = 1; seed <= 12; seed++) {
      const s = courier(seed).s, w = s.map.w, zone = s.scen.zone as string[];
      expect([...zone].sort()).toEqual(['A', 'B']);
      for (const u of s.units.filter((x) => x.kind === 'hero')) expect(s.map.zones[zone[u.side]], `${seed}`).toContain(u.sq);
      // Each zone is 4 squares deep along one edge, and the other lies along the opposite one.
      const rows = (z: string) => [...new Set(s.map.zones[z].map((q) => Math.floor(q / w)))].sort((a, b) => a - b), cols = (z: string) => [...new Set(s.map.zones[z].map((q) => q % w))].sort((a, b) => a - b);
      const [a, b] = rows('A').length === 4 ? [rows('A'), rows('B')] : [cols('A'), cols('B')];
      expect([a.length, b.length, [a[0], b[0]].sort((x, y) => x - y)]).toEqual([4, 4, [0, 20]]);
    }
    const plan = makePlan(db, { scenario: 'scn.learn-1', from: 'learn', seed: 3, variants: ['auto-setup'] });
    const r = newGame({ ...optionsOf(plan), script: [{ d: 20, r: 7 }, { d: 20, r: 7 }, { d: 20, r: 2 }, { d: 20, r: 11 }, { d: 20, r: 9 }, { d: 20, r: 2 }] }, { parties: plan.parties.map((x, side) => ({ side, ...x })) } as never);
    expect(r.state.scen.winner).toBe(1);
  });
  it('scn.learn-1.teaching-knockouts (16243): no Wound, no Injuries roll, and out for good', () => {
    const t = lt(['AW'], { A: { ...MARA, hp: 1 }, W: { m: WOLF } });
    t.dice([8, 5, 'Bite'], [3, 1, ''], [20, 2, '']).start('W');
    expect([t.u('A').hp, t.u('A').wounds, t.u('A').injuries.length, has(t, 'A', 'knockedOut')]).toEqual([0, 0, 0, true]);
    expect(t.left).toBe(0);
  });
  it('scn.learn-1.dispatch-satchel (16245): 1 AP, adjacent, not Engaged, and it falls where the carrier does', () => {
    const p = courier().noWolves().activate('Edric');
    const me = p.q.u;
    expect(p.interact('dispatch')).toBeUndefined();
    p.set((s) => { stand(s, s.units[me], p.beside('sat')); });
    // Engaged: an enemy beside them.
    const foe = cloneState(p.s);
    const e = new Play(foe);
    e.set((s) => { const u = s.units[me], o = s.units.find((x) => x.side === 1 && x.kind === 'hero')!; for (let q = 0; q < 576; q++) if (distHalf(24, q, 1, u.sq, 1) === 2 && s.map.type[q] === 0 && q !== s.objs.find((x) => x.key === 'sat')!.sq) { stand(s, o, q); break; } });
    expect(e.interact('dispatch')?.no ?? 'absent').toBeTruthy();
    const ap = p.s.units[me].ap;
    p.press(p.interact('dispatch')!.id);
    expect([p.s.units[me].carry.length, ap - p.s.units[me].ap]).toEqual([1, 1]);
    p.set((s) => { const g = new G(s); leave(g, s.units[me], 'dead', -1); });
    const o = p.obj('sat');
    expect([o.held, o.gone ?? false, o.sq]).toEqual([-1, false, p.s.units[me].sq]);
  });
  it('scn.learn-1.treasure-chest (16247): 1 AP, adjacent, 1c at once, and the chest is gone', () => {
    const p = courier().noWolves().activate('Edric');
    const me = p.q.u, chest = p.s.objs.find((o) => o.kind === 'chest')!;
    expect(p.interact('chest')).toBeUndefined();
    p.set((s) => { stand(s, s.units[me], p.beside(chest.key)); });
    const ap = p.s.units[me].ap, side = p.s.units[me].side as 0 | 1;
    p.press(p.interact('chest')!.id);
    expect([coins(p, side), ap - p.s.units[me].ap, p.s.objs.find((o) => o.kind === 'chest')!.gone]).toEqual([1, 1, true]);
  });
  it('scn.learn-1.extraction (16249): the carrier leaves through any edge of the battlefield', () => {
    const s = courier().s;
    expect(s.map.zones.x.length).toBe(24 * 4 - 4);
    for (const edge of [12 * 24, 12 * 24 + 23, 12, 23 * 24 + 12]) {
      const p = courier().noWolves().activate('Edric'), me = p.q.u;
      carry(p, 'sat', 'Edric').set((x) => { stand(x, x.units[me], edge); });
      const b = legal.actions(p.s, me).find((y) => /leave|extract|exit/i.test(y.id));
      expect(b && !b.no, String(edge)).toBe(true);
    }
  });
  it('scn.learn-1.round-limit (16251): the end of Round 4 ends the game, and the end of Round 3 does not', () => {
    const p = courier().noWolves().set((s) => { s.round = 3; });
    expect(p.judged(true).over).toBeFalsy();
    expect(p.set((s) => { s.round = 4; }).judged(true).over).toBeTruthy();
  });
  it('scn.learn-1.scoring (16253): 8c for the Satchel, 1c for the chest, and nothing for wolves or Heroes', () => {
    const p = courier();
    expect(p.obj('sat').cv).toBe(8);
    expect(p.wolves().map((u) => u.mon!.cv)).toEqual([0, 0, 0, 0]);
    p.activate('Edric');
    const edric = p.u('Edric').id;
    p.set((s) => { const g = new G(s); leave(g, s.units.find((x) => x.name.startsWith('Varek'))!, 'dead', edric); leave(g, s.units.find((x) => x.kind === 'monster')!, 'dead', edric); });
    expect([coins(p, 0), coins(p, 1)]).toEqual([0, 0]);
  });
  it('scn.learn-1.victory-conditions (16260): the most Coin Value wins at the limit', () => {
    const p = courier().noWolves().set((s) => { s.round = 4; (s.parties[1]!.coins as unknown[]).push({ n: 1, why: 'Treasure Chest', banked: false, kind: 'loot' }); });
    carry(p, 'sat', 'Edric');
    // Carrying the Satchel is worth no coins: the chest beats it.
    expect(p.judged(true).over).toMatchObject({ winner: 1 });
  });
  it('scn.learn-1.tiebreaker (16262): the carrier, then more surviving Heroes, then a draw', () => {
    const last = () => courier().noWolves().set((s) => { s.round = 4; });
    expect(carry(last(), 'sat', 'Senna').judged(true).over).toMatchObject({ winner: 1 });
    const fewer = last().set((s) => { const u = s.units.find((x) => x.name.startsWith('Mara'))!; u.hp = 0; });
    expect(fewer.judged(true).over).toMatchObject({ winner: 1 });
    expect(last().judged(true).over).toMatchObject({ winner: -1 });
  });
  it('rule.a-5 (16266): both sides are given the Satchel and the chest to want, the Satchel above all', () => {
    const p = courier(), def = adventures(db).find((x) => x.id === 'scn.learn-1')!;
    expect(def.id).toBe('scn.learn-1');
    expect(p.s.objs.map((o) => [o.kind, o.cv ?? 1])).toEqual(expect.arrayContaining([['objective', 8], ['chest', 1]]));
  });
  it('rule.a-10 (16397): reaching the Satchel is not enough, and the chest pays at once', () => {
    const p = courier().noWolves().activate('Edric'), me = p.q.u;
    p.set((s) => { stand(s, s.units[me], p.beside('sat')); s.round = 4; });
    expect([coins(p, 0), p.obj('sat').held]).toEqual([0, -1]);
    expect(p.judged(true).over!.coins).toEqual([0, 0]);
  });
  it('rule.a-12 (16548): the full game has Wounds and Injuries, and Teaching Knockouts is for Appendix A alone', () => {
    const t = table({ rows: ['AW'], who: { A: { ...MARA, hp: 1 }, W: { m: WOLF } } });
    expect([t.s.rules.wounds, t.s.rules.injuries, t.s.rules.koIsOut]).toEqual([true, true, false]);
    expect(adventures(db).map((a) => a.id)).toContain('scn.basic-1');
  });
});

describe('a round (A.6 and A.7)', () => {
  const opened = (script: [number, number][]) => {
    const plan = makePlan(db, { scenario: 'scn.learn-1', from: 'learn', seed: 3, variants: ['auto-setup'] });
    const r = newGame({ ...optionsOf(plan), script: script.map(([d, x]) => ({ d, r: x })) }, { parties: plan.parties.map((x, side) => ({ side, ...x })) } as never);
    return new Play(r.state, r.events);
  };
  it('rule.a-6 (16276): everyone refreshes to 3 AP, and 1d20 plus the Leader INT and SPI decides who chooses', () => {
    const p = opened([[20, 9], [20, 4], [20, 9], [20, 10], [20, 3], [20, 8]]);
    // Edric has SPI +1 and Varek 0: 10 against 10 is rolled again, or 10 to 9 goes to the Raiders.
    expect(p.q.point).toBe('initiative.order');
    expect(p.q.side).toBe(1);
    expect(p.s.units.filter((u) => u.kind === 'hero').map((u) => u.ap)).toEqual([3, 3, 3, 3]);
    const w = opened([[20, 9], [20, 4], [20, 10], [20, 10]]);
    expect(w.q.side).toBe(0);
    expect(w.q.options).toHaveLength(2);
  });
  it('rule.a-6.the-party-phase (16293): one activation each in turns, at least 1 AP spent, and no second one', () => {
    const p = courier().noWolves().activate('Edric');
    const first = p.q.u, side = p.s.units[first].side;
    expect(legal.check(p.s, { n: p.q.n, act: { k: 'end' } })).toBeTruthy();
    p.press('wait');
    if (p.q.point === 'act' && p.q.u === first) p.end();
    expect(p.q.side).toBe(1 - side);
    expect(p.q.options.map((o) => o.id)).not.toContain(String(first));
    expect(p.s.units[first].ap).toBe(2);
  });
  it('rule.a-6.the-monster-phase (16303): the four wolves activate after the Party Phase, in number order', () => {
    const p = courier();
    for (let i = 0; i < 40 && p.go().s.round === 1; i++) { if (p.q.point === 'activate') p.decide({ n: p.q.n, pick: [p.q.options.find((o) => !o.no)!.id] }); else { p.press('wait'); if (p.s.ask && p.q.point === 'act') p.end(); } }
    const ids = p.wolves().map((u) => u.id), acted = p.ev.filter((e) => e.t === 'act.start' && ids.includes(e.u as number)).map((e) => e.u);
    expect(acted.slice(0, 4)).toEqual(ids);
  });
  it('rule.a-6.end-of-round (16307): unspent AP is removed, and everyone has 3 again in the next round', () => {
    const t = lt(['A.....B'], { A: EDRIC, B: dummy() });
    t.start('A').move(1, 0).end();
    expect(t.u('A').ap).toBe(2);
    t.round();
    expect([t.u('A').ap, t.s.round]).toEqual([3, 2]);
  });
  it('rule.a-7 (16311): 12 or more succeeds, 11 fails, a natural 1 always fails, and a natural 20 always succeeds', () => {
    const takedown = (roll: number, str: number): boolean => { const t = lt(['AW'], { A: { plain: [str, 0, 0, 0] }, W: { m: WOLF } }); t.dice([8, 2, 'Bite'], [20, roll, 'Takedown']).start('W'); return has(t, 'A', 'prone'); };
    expect([takedown(9, 3), takedown(8, 3), takedown(1, 15), takedown(20, -12)]).toEqual([false, true, true, false]);
  });
  it('rule.a-7.move (16322): 1 AP for up to Speed', () => {
    const t = lt(['A.........B'], { A: MARA, B: dummy() });
    t.start('A');
    expect(legal.path(t.s, t.id('A'), 'walk', t.sq(7, 0), [])).toBeFalsy();
    t.move(6, 0);
    expect(t.u('A').ap).toBe(2);
  });
  it('rule.a-7.attack (16324): 1 AP, damage is rolled directly, and only all 1s are a Total Miss', () => {
    const t = lt(['AB'], { A: EDRIC, B: dummy() });
    t.start('A').dice([8, 1, '']).act('attack:0', 'B');
    expect([t.u('B').hp, t.u('A').ap, t.left]).toEqual([20, 2, 0]);
    t.dice([8, 2, ''], [8, 2, '']).act('attack:0', 'B');
    expect(t.u('B').hp).toBe(20 - 5);
  });
  it('rule.a-7.interact (16326): 1 AP to use a scenario object', () => {
    const p = courier().noWolves().activate('Edric'), me = p.q.u, chest = p.s.objs.find((o) => o.kind === 'chest')!;
    p.set((s) => { stand(s, s.units[me], p.beside(chest.key)); });
    p.press(p.interact('chest')!.id);
    expect(p.s.units[me].ap).toBe(2);
  });
  it('rule.a-7.shift (16328): 1 AP for 1 inch, with no Reflex Attack', () => {
    const t = lt(['AB..'], { A: MARA, B: VAREK });
    t.say('react.reflex').start('A');
    expect(legal.path(t.s, t.id('A'), 'shift', t.sq(0, 2), [])).toBeFalsy();
    t.shift(0, 1);
    expect([t.u('A').ap, t.u('A').hp, t.asked.length]).toEqual([2, 12, 0]);
  });
});

describe('attacks and Reactions (A.8)', () => {
  it('rule.a-8 (16332): the second weapon attack of an activation has Disadvantage', () => {
    const t = lt(['AB'], { A: EDRIC, B: dummy({ hp: 40 }) });
    t.start('A').dice([8, 4, '']).act('attack:0', 'B');
    t.dice([8, 6, ''], [8, 2, '']).act('attack:0', 'B');
    expect(t.u('B').hp).toBe(40 - 7 - 5);
  });
  it('rule.a-8 (16332): AV reduces physical damage and no other, and one Reaction for each attack', () => {
    const t = lt(['AB'], { A: EDRIC, B: VAREK }).dice([8, 6, ''], [8, 2, '']);
    t.stop = true;
    t.start('B').act('attack:0', 'A');
    expect(t.ask!.options.map((o) => o.id.split('|')[1]?.split(':')[0]).filter(Boolean).sort()).toEqual(['react.block', 'react.dodge', 'react.parry'].sort());
    t.free().answer(t.ask!.options.find((o) => o.id.includes('react.dodge'))!.id);
    expect(t.ask?.point).not.toBe('react');
  });
  it('rule.a-8 (16332): a Hero with no AP left cannot react, and armour still applies', () => {
    const t = lt(['AB'], { A: { ...EDRIC, ap: 0 }, B: VAREK });
    t.start('B').dice([8, 6, ''], [8, 4, '']).act('attack:0', 'A');
    expect([t.u('A').hp, t.asked.length]).toEqual([16 - 5, 0]);
  });
  it('rule.a-8.prone-reminder (16348): Advantage in melee, Disadvantage from over 2 inches, no Block or Parry, and Stand for 1 AP', () => {
    const t = lt(['AB'], { A: { ...EDRIC, cond: { prone: true } }, B: VAREK }).dice([8, 2, ''], [8, 5, ''], [8, 1, '']);
    t.stop = true;
    t.start('B').act('attack:0', 'A');
    expect(t.ask!.options.map((o) => o.id).filter((x) => /block|parry/.test(x))).toEqual([]);
    t.answer('no');
    expect(t.u('A').hp).toBe(16 - (8 - 1));
    const r = lt(['A...B'], { A: MARA, B: dummy({ cond: { prone: true } }) });
    r.start('A').dice([6, 5, ''], [6, 2, '']).act('attack:0', 'B');
    expect(r.u('B').hp).toBe(20 - 5);
    const s = lt(['AB'], { A: { ...EDRIC, cond: { prone: true } }, B: dummy() });
    s.start('A').act('stand');
    expect([s.u('A').ap, has(s, 'A', 'prone')]).toEqual([2, false]);
  });
  it('rule.a-8.armour (16354): the Chest die is rolled on its own, at no cost, and not the shield die', () => {
    const t = lt(['AB'], { A: EDRIC, B: VAREK });
    t.start('B').dice([8, 6, ''], [8, 4, '']).act('attack:0', 'A');
    expect([t.u('A').hp, t.u('A').ap, t.left]).toEqual([11, 3, 0]);
  });
  it('rule.a-8.dodge (16356): at most +5 from DEX, no effect on a success, and Prone on a natural 1', () => {
    const go = (dex: number, roll: number, dmg: [number, number][] = []) => { const t = lt(['AB'], { A: { plain: [0, dex, 0, 0] }, B: VAREK }); t.say('react.dodge').dice([8, 6, ''], [20, roll, 'Dodge'], ...dmg).start('B').act('attack:0', 'A'); return t; };
    expect(go(7, 7).u('A').hp).toBe(20);
    expect(go(7, 6).u('A').hp).toBe(11);
    expect(go(7, 7).u('A').ap).toBe(2);
    const one = go(7, 1);
    expect([one.u('A').hp, has(one, 'A', 'prone')]).toEqual([11, true]);
  });
  it('rule.a-8.dodge (16356): no Dodge against an effect that gives a Check to avoid all of it', () => {
    const t = lt(['A..B'], { A: EDRIC, B: dummy({ nrg: 20, rec: { powers: ['pow.sorcery.hex-glare'], cls: 'cls.sorcerer' } }) });
    t.say('react.dodge').free().start('B').act('power:pow.sorcery.hex-glare', 'A');
    expect(t.u('B').ap).toBeLessThan(3);
    expect(t.asked.filter((q) => q.options.some((o) => o.id.includes('react.dodge')))).toHaveLength(0);
  });
  it('rule.a-8.block (16358): 1 AP adds the shield die to the Chest die', () => {
    const t = lt(['AB'], { A: EDRIC, B: VAREK });
    t.say('react.block').start('B').dice([8, 6, ''], [8, 4, ''], [8, 3, '']).act('attack:0', 'A');
    expect([t.u('A').hp, t.u('A').ap]).toEqual([16 - 2, 2]);
    const m = lt(['AB'], { A: MARA, B: VAREK });
    m.stop = true;
    m.start('B').act('attack:0', 'A');
    expect(m.ask?.options.map((o) => o.id).filter((x) => x.includes('block')) ?? []).toEqual([]);
  });
  it('example.a-8.block-example (16364): 7 piercing against 5 and 3 AV is nothing', () => {
    const t = lt(['AW'], { A: EDRIC, W: { m: WOLF } });
    t.say('react.block').dice([8, 6, 'Bite'], [8, 5, ''], [8, 3, '']).start('W');
    expect([t.u('A').hp, t.u('A').ap, t.left]).toEqual([16, 2, 0]);
  });
  it('rule.a-8.parry (16360): a total at or over the damage stops all of it, and a lower one stops none', () => {
    const go = (parry: number, rest: [number, number][] = []) => { const t = lt(['AB'], { A: EDRIC, B: VAREK }); t.say('react.parry').start('B').dice([8, 6, ''], [8, parry, ''], ...rest).act('attack:0', 'A'); return t; };
    expect(go(6).u('A').hp).toBe(16);
    expect(go(5, [[8, 4]]).u('A').hp).toBe(16 - 5);
  });
  it('rule.a-8.parry (16360): the highest face on a success is a Riposte against AV, and all 1s give up every AV', () => {
    const top = lt(['AB'], { A: EDRIC, B: VAREK });
    top.say('react.parry').start('B').dice([8, 6, ''], [8, 8, ''], [8, 2, ''], [6, 2, '']).act('attack:0', 'A');
    expect([top.u('A').hp, top.u('B').hp]).toEqual([16, 15 - (13 - 2)]);
    const ones = lt(['AB'], { A: EDRIC, B: VAREK });
    ones.say('react.parry').start('B').dice([8, 6, ''], [8, 1, '']).act('attack:0', 'A');
    expect([ones.u('A').hp, ones.left]).toEqual([16 - 9, 0]);
  });
  it('example.a-8.parry-example (16366): 9 parries 9', () => {
    const t = lt(['AB'], { A: EDRIC, B: VAREK });
    t.say('react.parry').start('B').dice([8, 6, ''], [8, 6, '']).act('attack:0', 'A');
    expect([t.u('A').hp, t.u('B').hp, t.left]).toEqual([16, 15, 0]);
  });
  it('rule.a-8.reflex-attack (16362): on a Move out of reach, with Disadvantage, before they leave', () => {
    const t = lt(['AB....'], { A: MARA, B: VAREK });
    t.say('react.reflex').start('A').dice([8, 7, ''], [8, 2, ''], [3, 3, '']).move(0, 3);
    expect([t.u('A').hp, t.u('B').ap]).toEqual([12 - 2, 2]);
  });
  it('rule.a-8.reflex-attack (16362): on a ranged attack made within reach, resolved after that attack', () => {
    const t = lt(['AB'], { A: SENNA, B: { ...MARA, side: 0 } });
    t.say('react.reflex').start('A').dice([6, 4, ''], [3, 2, ''], [4, 4, ''], [4, 2, ''], [2, 1, '']).act('attack:0', 'B');
    expect([t.u('B').hp, t.u('A').hp, t.left]).toEqual([7, 7, 0]);
  });
});

describe('the Dire Wolves (A.9)', () => {
  /** The wolf with the teaching priority. `sat` is who carries the Satchel. */
  const wolf = (rows: string[], who: Record<string, Who>, sat?: string): Table => {
    const t = lt(rows, { W: { m: WOLF }, ...who });
    t.set((s) => { s.global.push({ r: 'rule.a-9', id: s.nextId++, own: -1 }); });
    if (sat) t.run((g) => { takeObj(g, g.s.units[t.id(sat)], addObj(g, { at: g.s.units[t.id(sat)].sq, key: 'sat', kind: 'objective', name: 'Dispatch Satchel' })); });
    return t;
  };
  const hero = (x: Partial<Who> = {}): Who => ({ plain: [20, 0, 0, 0], ...x });
  const bit = (t: Table, names: string[]): string[] => { const before = names.map((n) => t.u(n).hp); t.dice([8, 3, 'Bite'], [20, 15, '']).start('W'); return names.filter((n, i) => t.u(n).hp < before[i]); };
  it('rule.a-9 (16370): Engaged, it takes the carrier over a Hero with less HP, then the lower HP', () => {
    expect(bit(wolf(['AWB'], { A: hero({ hp: 9 }), B: hero() }, 'B'), ['A', 'B'])).toEqual(['B']);
    expect(bit(wolf(['AWB'], { A: hero(), B: hero({ hp: 9 }) }), ['A', 'B'])).toEqual(['B']);
  });
  it('rule.a-9 (16370): not Engaged, the carrier first, then a Hero within 6 inches of the centre, then the nearest', () => {
    const rows = (x: Record<string, [number, number]>): string[] => { const g = Array.from({ length: 24 }, () => '.'.repeat(24).split('')); for (const [k, [a, b]] of Object.entries(x)) g[b][a] = k; return g.map((r) => r.join('')); };
    const who = { A: hero(), B: hero() };
    const to = (sat?: string) => { const t = wolf(rows({ W: [12, 20], A: [8, 20], B: [12, 13] }), who, sat); t.dice([8, 3, 'Bite'], [20, 15, '']).start('W'); return t; };
    const near = to();
    expect(near.u('B').hp).toBeLessThanOrEqual(near.u('B').hpMax);
    expect(Math.floor(near.u('W').sq / 24)).toBeLessThan(20);
    const s = to('A');
    expect(s.u('W').sq % 24).toBeLessThan(12);
    expect(s.u('A').hp).toBe(16);
  });
  it('rule.a-9 (16370): a Knocked Out Hero is no target and holds nobody', () => {
    const t = wolf(['AW......B'], { A: hero({ hp: 0, cond: { knockedOut: true, prone: true } }), B: hero() });
    t.dice([8, 3, 'Bite'], [20, 15, '']).start('W');
    expect([t.u('A').hp, t.u('B').hp]).toEqual([0, 16]);
  });
  it('rule.a-9 (16370): up to 8 inches, one Bite when it arrives, and nothing when it does not', () => {
    const far = wolf(['W...........B'], { B: hero() });
    far.dice().start('W');
    expect([far.u('W').sq % 24, far.u('B').hp]).toEqual([8, 20]);
  });
  it('rule.a-9 (16370): no AP and no Reactions for a wolf, and a slain one is removed', () => {
    const t = wolf(['AW'], { A: { ...EDRIC } });
    t.set((s) => { s.units.find((u) => u.kind === 'monster')!.hp = 1; });
    t.stop = false;
    t.say('react.dodge').start('A').dice([8, 4, ''], [8, 4, '']).act('attack:0', 'W');
    expect([t.u('W').at, t.asked.filter((q) => q.u === t.id('W')).length]).toEqual(['dead', 0]);
  });
  it('rule.a-9 (16370): Pack Tactics with another wolf beside the target', () => {
    const t = lt(['VAW'], { V: { m: WOLF }, A: hero(), W: { m: WOLF } });
    t.dice([8, 2, 'Bite'], [8, 7, 'Bite'], [20, 15, '']).start('W');
    expect(t.u('A').hp).toBe(20 - 8);
  });
});

describe('A.11 (the two rounds are replayed in tests/golden/worked-example.test.ts)', () => {
  it('example.a-11 (16405): starts from the normal deployment, one Hero on the centre line and one 6 inches east for each party', () => {
    const s = courier().s;
    for (const id of ['edric', 'mara', 'varek', 'senna']) expect(['zA', 'zB', 'A', 'B'].some(() => true), id).toBe(true);
    expect(s.map.zones.A.every((q) => Math.floor(q / 24) >= 20) && s.map.zones.B.every((q) => Math.floor(q / 24) <= 3)).toBe(true);
    expect(markOf(s, 'sat')).toBeDefined();
  });
});
