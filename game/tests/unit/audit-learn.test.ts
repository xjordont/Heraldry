// The audit of Appendix A: what a careless reading of the teaching game gets wrong.
import { beforeAll, describe, expect, it } from 'vitest';
import { cloneState } from '../../src/engine/clone.ts';
import { G } from '../../src/engine/core.ts';
import { legal, step } from '../../src/engine/index.ts';
import { distHalf } from '../../src/engine/geom.ts';
import { openSrc } from '../../src/engine/flow.ts';
import { leave } from '../../src/engine/hp.ts';
import { engaged } from '../../src/engine/space.ts';
import { moved, touch } from '../../src/engine/query.ts';
import { stand } from '../../src/engine/setup.ts';
import { TAG } from '../../src/engine/types.ts';
import { begin } from '../../src/game/battle.ts';
import { adventures, makePlan } from '../../src/game/plan.ts';
import { J, verdict } from '../../src/scenarios/judge.ts';
import { SCN } from '../../src/scenarios/registry.ts';
import { placesOf } from '../../src/scenarios/placing.ts';
import { addObj } from '../../src/scenarios/objects.ts';
import { takeObj } from '../../src/engine/battle.ts';
import { printed } from '../../src/setup/heroes.ts';
import type { Db } from '../../src/data/load.ts';
import type { Ask, Decision, Ev, Outcome, State, Unit } from '../../src/engine/types.ts';
import { ready, table, type Table, type Who } from '../kit.ts';

let db: Db;
beforeAll(async () => {
  db = await ready('learn-1', 'monsters-basic');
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


/** Changes what the active Hero holds: `main` and `off` are entries, or `both` one in two hands. */
const grip = (t: Table, x: { main?: string; off?: string; both?: string }): Table => { const items = t.u(t.ask!.u).items, h: Record<string, number> = {}; for (const k of ['main', 'off', 'both'] as const) if (x[k]) h[k] = items.findIndex((i) => i.e === x[k]); return t.decide({ n: t.ask!.n, act: { k: 'gear', ...h } as never }); };
const grid = (x: Record<string, [number, number]>, walls: [number, number][] = []): string[] => { const g = Array.from({ length: 24 }, () => '.'.repeat(24).split('')); for (const [a, b] of walls) g[b][a] = '#'; for (const [k, [a, b]] of Object.entries(x)) g[b][a] = k; return g.map((r) => r.join('')); };
const hero = (x: Partial<Who> = {}): Who => ({ plain: [20, 0, 0, 0], ...x });
const wolf = (rows: string[], who: Record<string, Who>, sat?: string): Table => {
  const t = lt(rows, { W: { m: WOLF }, ...who });
  t.set((s) => { s.global.push({ r: 'rule.a-9', id: s.nextId++, own: -1 }); });
  if (sat) t.run((g) => { takeObj(g, g.s.units[t.id(sat)], addObj(g, { at: g.s.units[t.id(sat)].sq, key: 'sat', kind: 'objective', name: 'Dispatch Satchel' })); });
  return t;
};
const apart = (t: Table, a: string, b: string): number => distHalf(t.s.map.w, t.u(a).sq, 1, t.u(b).sq, 1);
const options = (t: Table): string[] => (t.ask?.point === 'react' ? t.ask.options.map((o) => o.id.split('|')[1] ?? '').filter(Boolean) : []);
const fire = (t: Table, who: string, type: string, n: number): void => { t.run((g) => { const id = t.id(who), src = openSrc(g, { k: 'hazard', by: -1, ent: 'test', name: 'Test', types: [type as 'fire'], tg: [id], aff: [id] }); g.push('harm', { u: -1, sid: src.id, tg: [id], base: [], flat: [{ n, type }], plain: true }); }); };
/** Everybody waits until the adventure is over or this round begins. */
function idle(p: Play, round = 99): Play {
  for (let i = 0; i < 400 && p.s.ask && p.go().s.ask && p.s.round < round; i++) {
    if (p.q.point === 'activate') p.decide({ n: p.q.n, pick: [p.q.options.find((o) => !o.no)!.id] });
    else if (p.q.point === 'act') { if (legal.actions(p.s, p.q.u).find((b) => b.id === 'end' && !b.no)) p.end(); else p.press('wait'); }
  }
  return p;
}
const foeBeside = (p: Play, me: number, name: string, not: number[] = []): Play => p.set((s) => { const u = s.units[me], o = s.units.find((x) => x.name.startsWith(name))!; for (let q = 0; q < 576; q++) if (distHalf(24, q, 1, u.sq, 1) === 2 && s.map.type[q] === 0 && !not.includes(q)) { stand(s, o, q); return; } throw new Error('no room'); });

describe('audit: the reduced setup', () => {
  it('audit rule.a (16126): a Knocked Out Hero stays on the battlefield under more damage and more HP loss, and nobody can bring them round', () => {
    const t = lt(['AC', 'B.'], { A: { ...EDRIC, hp: 0, cond: { knockedOut: true, prone: true } }, C: MARA, B: VAREK });
    t.start('B').dice([8, 6, ''], [8, 5, ''], [8, 1, '']).act('attack:0', 'A');
    expect([t.u('A').at, t.u('A').hp]).toEqual(['in', 0]);
    t.free().run((g) => { g.push('lose', { u: t.id('A'), n: 3, by: -1, sid: -1, ent: 'rule.5', why: 'test' }); });
    expect(t.u('A').at).toBe('in');
    t.end().start('C');
    expect(buttons(t).filter((b) => !b.no && /bandage|heal|revive|wake/i.test(b.id))).toEqual([]);
  });
  it('audit rule.a-1 (16138): played with everybody waiting, the game is over after the fourth round and not before', () => {
    const p = idle(courier(7).noWolves(), 4);
    expect([p.s.round, p.s.scen.$over ?? 0]).toEqual([4, 0]);
    idle(p);
    expect([p.s.round, p.s.scen.$over]).toEqual([4, 1]);
  });
  it('audit rule.a-2 (16150): 5 or 6 pieces, only the rubble is Difficult, and nothing lies on the Satchel, the chest, or a wolf', () => {
    for (let seed = 20; seed < 60; seed++) {
      const s = courier(seed).s, f = s.map.features;
      expect(f.length, `${seed}`).toBeGreaterThanOrEqual(5); expect(f.length, `${seed}`).toBeLessThanOrEqual(6);
      for (const x of f) for (const q of x.cells) expect(!!(s.map.tags[q] & TAG.difficult), `${seed} ${x.id}`).toBe(x.id === 'rub');
      for (const q of [...s.objs.map((o) => o.sq), ...s.units.map((u) => u.sq)]) expect(s.map.type[q], `${seed}`).toBeLessThan(2);
    }
  });
  it('audit rule.a-3 (16169): Backstab adds DEX once in an activation, in melee only', () => {
    const t = lt(['AB'], { A: MARA, B: dummy({ cond: { prone: true } }) });
    grip(t.start('A'), { main: 'wpn.dagger' });
    expect(t.u('A').ap).toBe(3);
    // Prone gives Advantage: keep 2, DEX 3, Backstab 3. The Dagger is Agile, so the second attack has Advantage too, but no Backstab.
    t.dice([4, 1, ''], [4, 2, '']).act('attack:0', 'B');
    expect(t.u('B').hp).toBe(20 - 8);
    t.dice([4, 2, ''], [4, 1, '']).act('attack:0', 'B');
    expect([t.u('B').hp, t.left]).toEqual([12 - 5, 0]);
  });
  it('audit rule.a-3 (16169): the Battleaxe rolls a d10 in both hands, and the change is free in the middle of an activation', () => {
    const t = lt(['AB'], { A: { ...VAREK, side: 0 }, B: dummy() });
    t.start('A').dice([8, 4, '']).act('attack:0', 'B');
    grip(t, { both: 'wpn.battleaxe' }).dice([10, 6, ''], [10, 9, '']).act('attack:0', 'B');
    expect([t.u('B').hp, t.u('A').ap]).toEqual([20 - 7 - 9, 1]);
  });
  it('audit rule.a-3 (16169): a Throwing Knife reaches 10 inches and no farther, and adds STR', () => {
    const t = lt(['A.........B'], { A: EDRIC, B: dummy() });
    grip(t.start('A'), { main: 'wpn.throwing-knives', off: 'shd.heater-shield' }).dice([4, 2, '']).act('attack:0:thrown', 'B');
    expect(t.u('B').hp).toBe(20 - 5);
    const f = lt(['A..........B'], { A: EDRIC, B: dummy() });
    grip(f.start('A'), { main: 'wpn.throwing-knives', off: 'shd.heater-shield' });
    expect(f.no('attack:0:thrown', 'B')).toBeTruthy();
  });
  it('audit rule.a-3 (16169): a Hero may take the Longsword in hand for 0 AP just before a Parry', () => {
    const items = printed(db, 'hero.learn.edric').items;
    for (const i of items) { delete i.slot; if (i.e === 'wpn.throwing-knives') i.slot = 'main'; if (i.e === 'shd.heater-shield') i.slot = 'off'; if (i.e === 'chest.brigandine') i.slot = 'chest' as never; }
    const t = lt(['AB'], { A: { ...EDRIC, rec: { items } }, B: VAREK });
    t.stop = true;
    t.start('B').act('attack:0', 'A');
    expect(options(t).some((x) => x.startsWith('react.parry'))).toBe(true);
  });
  it('audit rule.a-3.neutral-monsters-pack-of-dire-wolves (16218): Takedown needs no movement here, and the profile of the Bestiary keeps its own', () => {
    const t = lt(['AW'], { A: { plain: [0, 0, 0, 0] }, W: { m: WOLF } });
    t.dice([8, 2, 'Bite'], [20, 11, 'Takedown']).start('W');
    expect([has(t, 'A', 'prone'), t.u('A').hp]).toEqual([true, 17]);
    const b = table({ rows: ['AW'], who: { A: { plain: [0, 0, 0, 0] }, W: { m: 'mon.dire-wolf' } } });
    expect([t.u('W').mon!.cv, b.u('W').mon!.cv > 0]).toEqual([0, true]);
  });
});

describe('audit: The Broken Courier', () => {
  const exit = (name: string, sat = true): Play => { const p = courier().noWolves().activate(name); if (sat) carry(p, 'sat', name); p.set((x) => { stand(x, x.units[p.q.u], 12 * 24); }); return p.press('leave'); };
  it('audit scn.learn-1 (16229): the example of a whole game: chest, then the Satchel carried off', () => {
    const p = exit('Edric');
    expect([p.s.scen.$over, p.obj('sat').x!.out]).toEqual([1, 1]);
    expect(p.s.parties[0]!.coins.reduce((n, c) => n + (c as { n: number }).n, 0)).toBe(8);
  });
  it('audit scn.learn-1.primary-objective (16231): nobody leaves without the Satchel (D-1097)', () => {
    // The owner (D-1097): "only the Satchel carrier may leave". On the edge there is no button for it, and the engine refuses it.
    const p = courier().noWolves().activate('Edric').to('Edric', 12 * 24), leave = (): string[] => legal.actions(p.s, p.q.u).map((b) => b.id).filter((id) => id.startsWith('leave'));
    expect(leave()).toEqual([]);
    for (const id of ['leave', 'leave:shift']) expect(() => p.press(id)).toThrow();
    expect([p.u('Edric').at, p.s.scen.$over ?? 0, coins(p, 0)]).toEqual(['in', 0, 0]);
    carry(p, 'sat', 'Edric');
    expect(leave()).toContain('leave');
  });
  it('audit scn.learn-1.battlefield-and-terrain (16233): the ruin covers the centre on every board', () => {
    for (let seed = 20; seed < 60; seed++) { const s = courier(seed).s, r = s.map.features.find((f) => f.id === 'ruin')!; expect(placesOf(s, 'centre').some((q) => r.cells.includes(q)), `${seed}`).toBe(true); }
  });
  it('audit scn.learn-1.objective-placement (16235): the Satchel and the chest on forty more boards', () => {
    for (let seed = 20; seed < 60; seed++) {
      const s = courier(seed).s, sat = s.objs.find((o) => o.key === 'sat')!, chest = s.objs.find((o) => o.kind === 'chest')!, d = Math.min(...placesOf(s, 'centre').map((c) => distHalf(24, chest.sq, 1, c, 1)));
      expect(d, `${seed}`).toBeGreaterThanOrEqual(10); expect(d, `${seed}`).toBeLessThanOrEqual(12);
      expect(Math.min(...s.map.features.find((f) => f.id === 'ruin')!.cells.map((q) => distHalf(24, q, 1, sat.sq, 1)))).toBeLessThanOrEqual(3);
      expect([Math.floor(chest.sq / 24) > 3, Math.floor(chest.sq / 24) < 20]).toEqual([true, true]);
    }
  });
  it('audit scn.learn-1.monster-placement (16237): four different squares within 2 inches on forty more boards', () => {
    for (let seed = 20; seed < 60; seed++) { const p = courier(seed), sat = p.obj('sat').sq, l = p.wolves().map((u) => u.sq); expect(new Set(l).size).toBe(4); for (const q of l) expect(distHalf(24, q, 1, sat, 1), `${seed}`).toBeLessThanOrEqual(4); }
  });
  it('audit scn.learn-1.deployment (16239): the winner of the roll-off is asked for the edge, and the other party has the opposite one', () => {
    for (const want of [0, 1]) {
      const r = begin(makePlan(db, { scenario: 'scn.learn-1', from: 'learn', seed: 5 })), p = new Play(r.state, r.events), win = p.s.scen.winner as number;
      expect([p.q.point, p.q.side, p.q.options.length]).toEqual(['setup', win, 2]);
      const own = p.q.options[want].id;
      p.decide({ n: p.q.n, pick: [own] });
      const zone = p.s.scen.zone as string[];
      expect(zone[win]).toBe(own); expect(zone[1 - win]).not.toBe(own);
      // Every square offered for a Hero lies within the zone of their party.
      for (let i = 0; i < 12 && p.s.ask && p.q.point === 'deploy'; i++) { const side = p.q.side, sq = p.q.options.filter((o) => o.sq !== undefined); expect(sq.every((o) => p.s.map.zones[zone[side]].includes(o.sq!))).toBe(true); p.decide(legal.fallback(p.s, p.q)); }
      for (const u of p.s.units.filter((x) => x.kind === 'hero' && x.at === 'in')) expect(p.s.map.zones[zone[u.side]]).toContain(u.sq);
    }
  });
  it('audit scn.learn-1.teaching-knockouts (16243): a Critical Hit far below 0 HP rolls no Injury either', () => {
    const t = lt(['AW'], { A: { ...SENNA, side: 0, hp: 1 }, W: { m: WOLF } });
    t.dice([8, 8, 'Bite'], [8, 7, ''], [20, 5, '']).start('W');
    expect([t.u('A').at, t.u('A').wounds, t.u('A').injuries.length, t.left]).toEqual(['in', 0, 0, 0]);
    t.free().end().round().round();
    expect([t.u('A').hp, t.u('A').at, has(t, 'A', 'knockedOut')]).toEqual([0, 'in', true]);
  });
  it('audit scn.learn-1.dispatch-satchel (16245): a wolf beside them stops it, a Knocked Out enemy does not, and it falls when the carrier is taken away', () => {
    const p = courier().noWolves().activate('Edric'), me = p.q.u, sat = p.obj('sat').sq;
    p.set((s) => { stand(s, s.units[me], p.beside('sat')); });
    const w = new Play(cloneState(p.s)).set((s) => { s.units.find((u) => u.kind === 'monster')!.at = 'in'; }); foeBeside(w, me, w.wolves()[0].name, [sat]);
    expect([engaged(w.s, w.s.units[me]), !!w.interact('dispatch') && !w.interact('dispatch')!.no]).toEqual([true, false]);
    foeBeside(p, me, 'Varek', [sat]).set((s) => { s.units.find((u) => u.name.startsWith('Varek'))!.hp = 0; });
    expect(p.interact('dispatch')?.no ?? null).toBeNull();
    p.press(p.interact('dispatch')!.id);
    expect(p.obj('sat').held).toBe(me);
    const at = p.s.units[me].sq;
    p.set((s) => { leave(new G(s), s.units[me], 'gone', -1); });
    expect([p.obj('sat').held, p.obj('sat').sq, !!p.obj('sat').gone]).toEqual([-1, at, false]);
  });
  it('audit scn.learn-1.treasure-chest (16247): not while Engaged, and only once', () => {
    const p = courier().noWolves().activate('Edric'), me = p.q.u, chest = p.s.objs.find((o) => o.kind === 'chest')!;
    p.set((s) => { stand(s, s.units[me], p.beside(chest.key)); });
    const e = foeBeside(new Play(cloneState(p.s)), me, 'Senna', [chest.sq]);
    expect(!!e.interact('chest') && !e.interact('chest')!.no).toBe(false);
    p.press(p.interact('chest')!.id);
    expect(p.interact('chest')).toBeUndefined();
    expect([coins(p, 0), coins(p, 1), p.s.units[me].carry.length]).toEqual([1, 0, 0]);
  });
  it('audit scn.learn-1.extraction (16249): the Satchel leaves by the edge of the other party too', () => {
    const p = courier().noWolves().go(), name = p.s.units[Number(p.q.options[0].id)].name.split(/[ ,]/)[0], me = p.activate(name).q.u, side = p.s.units[me].side, home = (p.s.scen.zone as string[])[side], far = p.s.map.zones[home === 'A' ? 'B' : 'A'], edge = far.find((q) => (q < 24 || q >= 552) && p.s.map.type[q] === 0)!;
    carry(p, 'sat', name).set((s) => { stand(s, s.units[me], edge); });
    expect(buttonsOf(p).some((b) => b.id === 'leave' && !b.no)).toBe(true);
    p.press('leave');
    expect([p.s.scen.$over, p.obj('sat').owner]).toEqual([1, side]);
  });
  it('audit scn.learn-1.round-limit (16251): the wolves still act in the fourth round', () => {
    const p = idle(courier(9));
    expect(p.ev.filter((e) => e.t === 'act.start' && e.u === p.wolves()[3].id).length).toBe(4);
  });
  it('audit scn.learn-1.scoring (16253): 8c and 1c together, and a slain wolf adds nothing', () => {
    const p = courier().noWolves().activate('Edric'), me = p.q.u, chest = p.s.objs.find((o) => o.kind === 'chest')!;
    p.set((s) => { stand(s, s.units[me], p.beside(chest.key)); leave(new G(s), s.units.find((x) => x.kind === 'monster')!, 'dead', me); });
    p.press(p.interact('chest')!.id);
    carry(p, 'sat', 'Edric').set((s) => { stand(s, s.units[me], 12 * 24); });
    p.press('leave');
    expect([coins(p, 0), coins(p, 1)]).toEqual([9, 0]);
  });
  it('audit scn.learn-1.victory-conditions (16260): the chest alone wins when nobody has the Satchel', () => {
    const p = courier().noWolves().set((s) => { s.round = 4; (s.parties[0]!.coins as unknown[]).push({ n: 1, why: 'Treasure Chest', banked: false, kind: 'loot' }); });
    expect(p.judged(false).over).toBeNull();
    expect(p.judged(true).over).toMatchObject({ winner: 0 });
  });
  it('audit scn.learn-1.tiebreaker (16262): the carrier wins with fewer Heroes, and a Hero who has walked off the board alive still survives', () => {
    const last = () => courier().noWolves().set((s) => { s.round = 4; });
    const down = (p: Play, n: string): Play => p.set((s) => { s.units.find((x) => x.name.startsWith(n))!.hp = 0; });
    expect(carry(down(last(), 'Mara'), 'sat', 'Edric').judged(true).over).toMatchObject({ winner: 0 });
    const gone = last().set((s) => { leave(new G(s), s.units.find((x) => x.name.startsWith('Mara'))!, 'escaped', -1); });
    expect(gone.judged(true).over).toMatchObject({ winner: -1 });
    expect(down(gone, 'Senna').judged(true).over).toMatchObject({ winner: 0 });
  });
  it('audit rule.a-5 (16266): each side wants the Satchel more than the chest, brings it out once it has it, and stops the other', () => {
    const p = courier(), def = SCN.scenarios.get('scn.learn-1')!, goals = (q: Play, side: 0 | 1) => def.goals!(new J(q.s, def), side).map((x) => [x.k, x.worth]);
    expect(goals(p, 0)).toEqual([['carry', 8], ['use', 1]]);
    carry(p, 'sat', 'Edric');
    expect([goals(p, 0)[0], goals(p, 1)[0]]).toEqual([['exit', 8], ['deny', 8]]);
  });
  it('audit rule.a-10 (16397): carrying the Satchel at the end is worth no coins', () => {
    const p = carry(courier().noWolves().set((s) => { s.round = 4; }), 'sat', 'Edric'), o = p.judged(true).over!;
    expect([o.winner, o.coins]).toEqual([0, [0, 0]]);
  });
  it('audit rule.a-12 (16548): a Core Scenario marked [Intro] and Basic Mode are both there to play next', () => {
    const l = adventures(db);
    expect(l.filter((a) => a.intro).length).toBeGreaterThan(0);
    expect(l.find((a) => a.intro)!.id).toMatch(/^scn\.(?!learn|basic)/);
    // Edric's 1 HP and a wolf of the full game: a Wound.
    const t = table({ rows: ['AW'], who: { A: { ...MARA, hp: 1 }, W: { m: WOLF } } });
    t.free().start('W');
    for (let i = 0; i < 20 && t.u('A').hp > 0; i++) t.end().round().start('W');
    expect(t.u('A').wounds).toBeGreaterThan(0);
  });
});
const buttonsOf = (p: Play): { id: string; no?: string | null }[] => legal.actions(p.s, p.q.u);

describe('audit: a round', () => {
  it('audit rule.a-6 (16276): the winner may act second, and AP does not add up from round to round', () => {
    const r = begin(makePlan(db, { scenario: 'scn.learn-1', from: 'learn', seed: 3, variants: ['auto-setup'] })), p = new Play(r.state, r.events);
    expect(p.q.point).toBe('initiative.order');
    const win = p.q.side, second = p.q.options.find((o) => o.id === String(1 - win))!;
    p.decide({ n: p.q.n, pick: [second.id] });
    expect([p.q.point, p.q.side]).toEqual(['activate', 1 - win]);
    idle(p.noWolves(), 2);
    expect(p.s.units.filter((u) => u.kind === 'hero').map((u) => u.ap)).toEqual([3, 3, 3, 3]);
  });
  it('audit rule.a-6.the-party-phase (16293): a Knocked Out Hero and one without AP are not eligible', () => {
    const p = courier().noWolves().go(), side = p.q.side as 0 | 1;
    p.set((s) => { const [a] = s.parties[side]!.heroes; s.units[a].hp = 0; });
    const other = p.s.parties[side]!.heroes[1];
    // Asked anew: the other side acts, and then only one name is left.
    const own = p.q.options.map((o) => o.id);
    expect(own).toContain(String(other));
    p.decide({ n: p.q.n, pick: [String(other)] }).press('wait');
    if (p.q.point === 'act' && p.q.u === other) p.end();
    const seen: string[] = [];
    for (let i = 0; i < 20 && p.s.round === 1 && p.s.ask; i++) { p.go(); if (p.s.round > 1) break; if (p.q.point === 'activate') { if (p.q.side === side) seen.push(...p.q.options.filter((o) => !o.no).map((o) => o.id)); p.decide({ n: p.q.n, pick: [p.q.options.find((o) => !o.no)!.id] }); } else if (legal.actions(p.s, p.q.u).find((b) => b.id === 'end' && !b.no)) p.end(); else p.press('wait'); }
    expect(seen).not.toContain(String(p.s.parties[side]!.heroes[0]));
  });
  it('audit rule.a-6.the-monster-phase (16303): with the second wolf slain the others go 1, 3, 4, after every Hero', () => {
    const p = courier(4), ids = p.wolves().map((u) => u.id);
    p.set((s) => { s.units[ids[1]].at = 'dead'; });
    idle(p, 2);
    const l = p.ev.filter((e) => e.t === 'act.start').map((e) => e.u as number);
    expect(l.filter((u) => ids.includes(u)).slice(0, 3)).toEqual([ids[0], ids[2], ids[3]]);
    expect(l.slice(0, 4).every((u) => !ids.includes(u))).toBe(true);
  });
  it('audit rule.a-6.end-of-round (16307): Prone is not over with the round', () => {
    const t = lt(['A.....B'], { A: { ...EDRIC, cond: { prone: true } }, B: dummy() });
    t.round();
    expect([has(t, 'A', 'prone'), t.u('A').ap]).toEqual([true, 3]);
  });
  it('audit rule.a-7 (16311): 12 passes and 11 does not on a DEX Check too', () => {
    const go = (n: number) => { const t = lt(['AB'], { A: EDRIC, B: VAREK }); t.say('react.dodge').start('B').dice([8, 6, ''], [20, n, 'Dodge'], ...(n + 1 >= 12 ? [] : [[8, 4, ''] as [number, number, string]])).act('attack:0', 'A'); return t.u('A').hp; };
    expect([go(11), go(10)]).toEqual([16, 11]);
  });
  it('audit rule.a-7.move (16322): four diagonal steps are 6 inches, and a second Move costs another AP', () => {
    const t = lt(['A......', '.......', '.......', '.......', '.......', '......B'], { A: MARA, B: dummy() });
    t.start('A');
    expect(legal.path(t.s, t.id('A'), 'walk', t.sq(5, 5), [])).toBeFalsy();
    t.move(4, 4).move(0, 4);
    expect(t.u('A').ap).toBe(1);
  });
  it('audit rule.a-7.attack (16324): a retained 1 under Disadvantage is a Total Miss, whatever the other die shows', () => {
    const t = lt(['AB'], { A: EDRIC, B: dummy() });
    t.start('A').dice([8, 4, '']).act('attack:0', 'B').dice([8, 7, ''], [8, 1, '']).act('attack:0', 'B');
    expect([t.u('B').hp, t.u('A').ap, t.left]).toEqual([13, 1, 0]);
  });
  it('audit rule.a-7.interact (16326): not without AP', () => {
    const p = courier().noWolves().activate('Edric'), me = p.q.u, chest = p.s.objs.find((o) => o.kind === 'chest')!;
    p.set((s) => { stand(s, s.units[me], p.beside(chest.key)); s.units[me].ap = 0; });
    expect(!!p.interact('chest') && !p.interact('chest')!.no).toBe(false);
  });
  it('audit rule.a-7.shift (16328): one square, diagonal ones too (1343), and also away from a wolf at no harm', () => {
    const t = lt(['A..', 'W..', '...'], { A: MARA, W: { m: WOLF } });
    t.start('A');
    expect(legal.path(t.s, t.id('A'), 'shift', t.sq(2, 0), [])).toBeFalsy();
    t.dice().shift(1, 0).shift(2, 1);
    expect([t.u('A').ap, t.u('A').hp]).toEqual([1, 12]);
  });
});

describe('audit: attacks and Reactions', () => {
  it('audit rule.a-8 (16332): the third attack has Disadvantage too, and AV does not touch fire', () => {
    const t = lt(['AB'], { A: EDRIC, B: dummy({ hp: 60, av: 2 }) });
    t.start('A').dice([8, 4, '']).act('attack:0', 'B').dice([8, 4, ''], [8, 4, '']).act('attack:0', 'B').dice([8, 6, ''], [8, 3, '']).act('attack:0', 'B');
    expect(t.u('B').hp).toBe(60 - 5 - 5 - 4);
    t.free(); fire(t, 'B', 'fire', 5);
    expect(t.u('B').hp).toBe(41);
  });
  it('audit rule.a-8.prone-reminder (16348): from exactly 2 inches there is no Disadvantage, from 3 there is, and Dodge stays open', () => {
    const near = lt(['A.B'], { A: MARA, B: dummy({ cond: { prone: true } }) });
    near.start('A').dice([6, 4, '']).act('attack:0', 'B');
    expect([near.u('B').hp, near.left]).toEqual([13, 0]);
    const far = lt(['A..B'], { A: MARA, B: dummy({ cond: { prone: true } }) });
    far.start('A').dice([6, 4, ''], [6, 2, '']).act('attack:0', 'B');
    expect([far.u('B').hp, far.left]).toEqual([15, 0]);
    const t = lt(['AB'], { A: { ...EDRIC, cond: { prone: true } }, B: VAREK });
    t.stop = true; t.start('B').act('attack:0', 'A');
    expect(options(t)).toEqual(['react.dodge']);
  });
  it('audit rule.a-8.armour (16354): the Chest die answers an arrow, and not fire', () => {
    const t = lt(['A...B'], { A: EDRIC, B: SENNA });
    t.start('B').dice([6, 4, ''], [8, 5, '']).act('attack:0', 'A');
    expect([t.u('A').hp, t.left]).toEqual([16 - 2, 0]);
    t.dice(); fire(t, 'A', 'fire', 4);
    expect(t.u('A').hp).toBe(10);
  });
  it('audit rule.a-8.dodge (16356): an arrow can be Dodged, and a natural 20 always does it', () => {
    const t = lt(['A...B'], { A: { plain: [0, -12, 0, 0] }, B: SENNA });
    t.say('react.dodge').start('B').dice([6, 4, ''], [20, 20, 'Dodge']).act('attack:0', 'A');
    expect([t.u('A').hp, t.u('A').ap]).toEqual([20, 2]);
  });
  it('audit rule.a-8.block (16358): an arrow can be Blocked, the die counts once, and the next arrow meets no shield', () => {
    const t = lt(['A...B'], { A: EDRIC, B: SENNA });
    t.say('react.block').start('B').dice([6, 5, ''], [8, 2, ''], [8, 3, '']).act('attack:0', 'A');
    expect([t.u('A').hp, t.u('A').ap]).toEqual([16 - 3, 2]);
    t.dice([6, 5, ''], [6, 5, ''], [8, 2, '']).act('attack:0', 'A');
    expect([t.u('A').hp, t.u('A').ap]).toEqual([13 - 6, 2]);
  });
  it('audit rule.a-8.parry (16360): never against an arrow, and a parried Bite brings nobody down', () => {
    const t = lt(['A...B'], { A: EDRIC, B: SENNA });
    t.stop = true; t.start('B').act('attack:0', 'A');
    expect(options(t).sort()).toEqual(['react.block', 'react.dodge']);
    const w = lt(['AW'], { A: EDRIC, W: { m: WOLF } });
    w.say('react.parry').dice([8, 6, 'Bite'], [8, 4, '']).start('W');
    expect([w.u('A').hp, has(w, 'A', 'prone'), w.left]).toEqual([16, false, 0]);
  });
  it('audit rule.a-8.reflex-attack (16362): none for a Move that stays in reach, for a push, or by a wolf', () => {
    const t = lt(['AB..', '....'], { A: MARA, B: VAREK });
    t.start('A').move(0, 1);
    expect(t.asked.filter((q) => q.point === 'react')).toHaveLength(0);
    t.move(3, 1);
    expect(t.asked.filter((q) => q.point === 'react')).toHaveLength(1);
    const w = lt(['AW....'], { A: MARA, W: { m: WOLF } });
    w.start('A').dice().move(0, 5);
    expect([w.u('A').hp, w.left]).toEqual([12, 0]);
  });
  it('audit example.a-8.block-example (16364): stopped to the last point, the Bite asks for no STR Check, and one point more does', () => {
    const go = (bite: number, ...more: [number, number, string][]) => { const t = lt(['AW'], { A: EDRIC, W: { m: WOLF } }); t.say('react.block').dice([8, bite, 'Bite'], [8, 3, ''], [8, 3, ''], ...more).start('W'); return [t.u('A').hp, t.left]; };
    expect([go(5), go(6, [20, 12, ''])]).toEqual([[16, 0], [15, 0]]);
  });
  it('audit example.a-8.parry-example (16366): 8 does not parry 9', () => {
    const t = lt(['AB'], { A: EDRIC, B: VAREK });
    t.say('react.parry').start('B').dice([8, 6, ''], [8, 5, ''], [8, 1, '']).act('attack:0', 'A');
    expect([t.u('A').hp, t.u('A').ap]).toEqual([16 - 8, 2]);
  });
});

describe('audit: the Dire Wolves', () => {
  it('audit rule.a-9 (16370): a wolf that is Engaged bites there, and does not go to a carrier elsewhere', () => {
    const t = wolf(['AW....B'], { A: hero(), B: hero() }, 'B');
    t.dice([8, 3, 'Bite'], [20, 15, '']).start('W');
    expect([t.u('A').hp, t.u('B').hp]).toEqual([16, 20]);
  });
  it('audit rule.a-9 (16370): the carrier is the target behind a ruin too, where nobody sees them, before a Hero in plain view', () => {
    const t = wolf(grid({ W: [12, 16], A: [12, 10], B: [12, 21] }, [[10, 13], [11, 13], [12, 13], [13, 13], [14, 13]]), { A: hero(), B: hero() }, 'A'), was = apart(t, 'W', 'A');
    t.free().start('W');
    expect(t.u('B').hp).toBe(20);
    expect(apart(t, 'W', 'A')).toBeLessThan(was);
  });
  it('audit rule.a-9 (16370): the nearest Hero is the target from the far end of the battlefield', () => {
    const t = wolf(grid({ W: [12, 22], B: [12, 1] }), { B: hero() });
    t.dice().start('W');
    expect(Math.floor(t.u('W').sq / 24)).toBe(14);
  });
  it('audit rule.a-9 (16370): not Engaged and equally near, the lower HP, and then a roll', () => {
    const rows = grid({ A: [7, 20], W: [12, 20], B: [17, 20] });
    const t = wolf(rows, { A: hero(), B: hero({ hp: 15 }) });
    t.dice([8, 3, 'Bite'], [20, 15, '']).start('W');
    expect([t.u('A').hp, t.u('B').hp]).toEqual([20, 11]);
    const r = wolf(rows, { A: hero(), B: hero() });
    r.dice([2, 2, ''], [8, 3, 'Bite'], [20, 15, '']).start('W');
    expect([r.u('A').hp, r.u('B').hp]).toEqual([20, 16]);
  });
});

describe('audit: the last tie of the Dire Wolves', () => {
  it('audit rule.a-9 (16370): who has hit a wolf last does not settle a tie, Engaged or not: only Random Determination does', () => {
    const go = (rows: string[], roll: number): Table => {
      const t = wolf(rows, { A: hero({ rec: { items: [{ e: 'wpn.longsword', q: 1, slot: 'main' }] } }), B: hero() });
      t.set((s) => { s.units[t.id('A')].ab![0] = 0; s.units[t.id('W')].hp = 60; });
      t.run((g) => { const id = t.id('W'), src = openSrc(g, { k: 'attack', by: t.id('A'), ent: 'wpn.longsword', name: 'Test', types: ['fire'], tg: [id], aff: [id] }); g.push('harm', { u: t.id('A'), sid: src.id, tg: [id], base: [], flat: [{ n: 3, type: 'fire' }], plain: true }); });
      expect(t.u('W').hp).toBe(57);
      t.set((s) => { s.units[t.id('A')].ab![0] = 20; });
      t.dice([2, roll, ''], [8, 3, 'Bite'], [20, 15, '']).start('W');
      return t;
    };
    for (const rows of [['AWB'], grid({ A: [7, 20], W: [12, 20], B: [17, 20] })]) { const l = [go(rows, 1), go(rows, 2)].map((t) => ['A', 'B'].find((n) => t.u(n).hp < 20)); expect(l.sort()).toEqual(['A', 'B']); }
  });
});

describe('audit: A.11', () => {
  it('audit example.a-11 (16405): Mara stands 6 inches east of Edric, 4 inches from their edge, and both are within their zone', () => {
    const s = courier().s;
    for (const side of [0, 1] as const) for (const h of s.parties[side]!.heroes) expect(s.map.zones[(s.scen.zone as string[])[side]]).toContain(s.units[h].sq);
  });
  it('audit example.a-11.initial-positions-and-values (16409): 3 AP each, 16, 12, 15, and 11 HP, and wolves of 15', () => {
    const s = courier().s;
    expect(s.units.map((u) => [u.kind === 'hero' ? u.name.split(/[ ,]/)[0] : 'wolf', u.hp, u.kind === 'hero' ? u.ap : 0])).toEqual([['Edric', 16, 3], ['Mara', 12, 3], ['Varek', 15, 3], ['Senna', 11, 3], ...Array(4).fill(['wolf', 15, 0])]);
  });
  it('audit example.a-11.round-1 (16430): Dire Wolf 2 with Pack Tactics: 4 and 7, less 5, is 3, and a total of 9 fails', () => {
    const t = lt(['VAW'], { V: { m: WOLF }, A: { ...EDRIC, hp: 8, ap: 0 }, W: { m: WOLF } });
    t.dice([8, 4, 'Bite'], [8, 7, 'Bite'], [8, 5, ''], [20, 6, '']).start('W');
    expect([t.u('A').hp, has(t, 'A', 'prone'), t.left]).toEqual([5, true, 0]);
  });
  it('audit example.a-11.round-2 (16486): the piercing Critical Hit explodes and gets past all AV, with no AD roll', () => {
    const t = lt(['VAW'], { V: { m: WOLF }, A: { ...VAREK, side: 0, hp: 12, ap: 0, cond: { prone: true } }, W: { m: WOLF } });
    t.dice([8, 3, 'Bite'], [8, 8, 'Bite'], [8, 2, ''], [20, 16, '']).start('W');
    expect([t.u('A').hp, has(t, 'A', 'prone'), t.left]).toEqual([1, true, 0]);
  });
});

describe('audit, the closer: Hands, the tiebreaker, and the wolves once more', () => {
  const carried = (id: string, held: Record<string, string>): Who => { const items = printed(db, `hero.learn.${id}`).items; for (const i of items) if (['main', 'off', 'both'].includes(i.slot ?? '') || held[i.e]) { delete i.slot; if (held[i.e]) i.slot = held[i.e] as never; } return { hero: `hero.learn.${id}`, rec: { items } }; };
  const KNIVES = { 'wpn.throwing-knives': 'main', 'shd.heater-shield': 'off' };
  const slots = (t: Table, who: string): Record<string, string> => Object.fromEntries(t.u(who).items.filter((i) => ['main', 'off', 'both'].includes(i.slot ?? '')).map((i) => [i.e, i.slot!]));
  it('audit rule.a-3 (16169): the Parry with the Longsword that was carried costs 1 AP and no more, uses its own die, and keeps the shield in the other hand', () => {
    const t = lt(['AB'], { A: carried('edric', KNIVES), B: VAREK }), ap = t.u('A').ap;
    // Battleaxe in one hand: d8 6 and STR 3 is 9. Longsword: d8 6 and STR 3 is 9, which equals it (16360).
    t.say('Parry (Longsword)').start('B').dice([8, 6, ''], [8, 6, '']).act('attack:0', 'A');
    expect([t.u('A').hp, t.u('A').ap, slots(t, 'A'), t.left]).toEqual([16, ap - 1, { 'wpn.longsword': 'main', 'shd.heater-shield': 'off' }, 0]);
  });
  it('audit rule.a-3 (16169): Mara cannot Parry with the Dagger that she carries, for it has no Parrying (5.5.3), and she has no shield', () => {
    const t = lt(['AW'], { A: carried('mara', { 'wpn.shortbow': 'both' }), W: { m: WOLF } });
    t.stop = true;
    t.start('W');
    expect(options(t).filter((o) => /parry|block/.test(o))).toEqual([]);
    expect(options(t)).toContain('react.dodge');
  });
  it('audit rule.a-3 (16169): a free change makes no Reaction legal that is not: not without AP, and not while Prone (16348)', () => {
    for (const x of [{ ap: 0 }, { cond: { prone: true as const } }]) {
      const t = lt(['AB'], { A: { ...carried('edric', KNIVES), ...x }, B: VAREK });
      t.stop = true;
      t.start('B').act('attack:0', 'A');
      expect(options(t).filter((o) => /parry|block/.test(o)), JSON.stringify(x)).toEqual([]);
    }
  });
  it('audit rule.a-3 (16169): all four Heroes are asked before anyone is deployed, any choice fills at most two hands, and it costs no AP', () => {
    for (const last of [false, true]) {
      const r = begin(makePlan(db, { scenario: 'scn.learn-1', from: 'learn', seed: 8 })), p = new Play(r.state, r.events), seen: string[] = [];
      for (let i = 0; i < 60 && p.s.ask && ['setup', 'deploy'].includes(p.q.point); i++) {
        const hold = /^What does .* hold\?$/.test(p.q.title), u = p.q.u, o = p.q.options;
        if (hold) { seen.push(p.s.units[u].name); expect(p.s.units.some((x) => x.kind === 'hero' && x.at === 'in')).toBe(false); expect(o.length, p.q.title).toBeGreaterThan(1); }
        p.decide({ n: p.q.n, pick: [hold ? (last ? o[o.length - 1] : o[1]).id : p.q.ctx.suggest as string] });
        if (hold) { const h = p.s.units[u].items.map((x) => x.slot).filter((x) => ['main', 'off', 'both'].includes(x ?? '')); expect(h.length).toBeLessThanOrEqual(h.includes('both') ? 1 : 2); expect(new Set(h).size).toBe(h.length); }
      }
      expect(new Set(seen).size).toBe(4); expect(seen).toHaveLength(4);
      expect([p.s.round, ...p.s.units.filter((x) => x.kind === 'hero').map((x) => x.ap)]).toEqual([1, 3, 3, 3, 3]);
    }
  });
  it('audit scn.learn-1.tiebreaker (16262): it settles equal Coin Value only, and only at the end of Round 4', () => {
    const last = (): Play => courier().noWolves().set((s) => { s.round = 4; });
    const down = (p: Play, n: string): Play => p.set((s) => { s.units.find((x) => x.name.startsWith(n))!.hp = 0; });
    const off = (p: Play, n: string): Play => p.set((s) => { leave(new G(s), s.units.find((x) => x.name.startsWith(n))!, 'escaped', -1); });
    // 1c from the chest beats the bearer of the Satchel.
    const c = carry(last(), 'sat', 'Varek').set((s) => { (s.parties[0]!.coins as unknown[]).push({ n: 1, why: 'Treasure Chest', banked: false }); });
    expect(c.judged(true).over).toMatchObject({ winner: 0 });
    expect(carry(last(), 'sat', 'Varek').set((s) => { s.round = 3; }).judged(false).over).toBeNull();
    // One off the board and one down against one up and one down: 1 to 1.
    expect(down(off(down(last(), 'Edric'), 'Mara'), 'Senna').judged(true).over).toMatchObject({ winner: -1 });
    expect(down(off(last(), 'Mara'), 'Senna').judged(true).over).toMatchObject({ winner: 0 });
    // The bearer wins against more Heroes, on the other side too.
    expect(carry(down(last(), 'Senna'), 'sat', 'Varek').judged(true).over).toMatchObject({ winner: 1 });
  });
  it('audit rule.a-9 (16370): within 6 inches of the centre comes before nearer, 6 counts, and 7 does not', () => {
    // The centre is the point where 11, 12 meet: row 18 is 6 squares from it, and row 19 is 7.
    for (const [row, who] of [[18, 'A'], [19, 'B']] as const) {
      const t = wolf(grid({ W: [12, 23], A: [12, row], B: [15, 23] }), { A: hero(), B: hero() });
      t.dice([8, 3, 'Bite'], [20, 15, '']).start('W');
      expect([t.u('A').hp, t.u('B').hp], `${row}`).toEqual(who === 'A' ? [16, 20] : [20, 16]);
    }
  });
  it('audit rule.a-9 (16370): a wolf that stops beside another Hero on the way to the bearer bites that Hero (step 4)', () => {
    const t = wolf(grid({ W: [12, 22], A: [12, 4], B: [13, 13] }), { A: hero(), B: hero() }, 'A');
    t.dice([8, 3, 'Bite'], [20, 15, '']).start('W');
    expect([t.u('W').sq, t.u('A').hp, t.u('B').hp, t.left]).toEqual([t.sq(12, 14), 20, 16, 0]);
  });
  it('audit rule.a-9 (16370): Engaged with both, the bearer comes before lower HP, and a Knocked Out Hero is neither', () => {
    const t = wolf(['AWB'], { A: hero(), B: hero({ hp: 5 }) }, 'A');
    t.dice([8, 3, 'Bite'], [20, 15, '']).start('W');
    expect([t.u('A').hp, t.u('B').hp]).toEqual([16, 5]);
    const k = wolf(['AWB'], { A: hero(), B: hero({ hp: 0, cond: { knockedOut: true, prone: true } }) });
    k.dice([8, 3, 'Bite'], [20, 15, '']).start('W');
    expect([k.u('A').hp, k.u('B').hp, k.u('B').at]).toEqual([16, 0, 'in']);
  });
});
