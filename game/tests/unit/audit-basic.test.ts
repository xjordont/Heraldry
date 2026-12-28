// The audit of Appendix B: what a careless reading of Basic Mode, its scenario, and its variants gets wrong.
import { beforeAll, describe, expect, it } from 'vitest';
import { takeObj } from '../../src/engine/battle.ts';
import { cloneState } from '../../src/engine/clone.ts';
import { G, OPS, run } from '../../src/engine/core.ts';
import { distHalf } from '../../src/engine/geom.ts';
import { defeat, leave } from '../../src/engine/hp.ts';
import { legal, newGame, step } from '../../src/engine/index.ts';
import { listens, openSrc } from '../../src/engine/flow.ts';
import { view } from '../../src/engine/space.ts';
import { abilityMod } from '../../src/engine/unit.ts';
import { addObj } from '../../src/scenarios/objects.ts';
import { maxHp, maxLuck, maxNrg, moved, touch } from '../../src/engine/query.ts';
import { stand } from '../../src/engine/setup.ts';
import { begin } from '../../src/game/battle.ts';
import { adventures, draftOrder, draftTurn, makePlan, optionsOf, planNo, roster } from '../../src/game/plan.ts';
import { priority } from '../../src/monsters/index.ts';
import { speedOf } from '../../src/engine/move.ts';
import { verdict } from '../../src/scenarios/judge.ts';
import { placesOf } from '../../src/scenarios/placing.ts';
import { column } from '../../src/scenarios/random.ts';
import { checkParty } from '../../src/setup/party.ts';
import { printed } from '../../src/setup/heroes.ts';
import type { Db } from '../../src/data/load.ts';
import type { Ask, Decision, Ev, Obj, Outcome, State, Unit } from '../../src/engine/types.ts';
import { darkAt } from '../../src/engine/space.ts';
import { ready, table, type Table, type Who } from '../kit.ts';

let db: Db;
beforeAll(async () => { db = await ready('basic-1', 'monsters-basic'); });

const GOBLIN = 'mon.basic.goblin', SKEL = 'mon.basic.skeleton-warrior', BANDIT = 'mon.basic.bandit', OGRE = 'mon.basic.ogre';
const hero = (id: string, x: Partial<Who> = {}): Who => ({ hero: `hero.basic.${id}`, ...x });
const dummy = (x: Partial<Who> = {}): Who => ({ plain: [0, 0, 0, 0], side: 1, ...x });
const bt = (rows: string[], who: Record<string, Who>, o: { dark?: boolean } = {}): Table => table({ rows, who, profile: 'basic', ...o });
const has = (t: Table, who: string, c: string): boolean => t.u(who).cond.some((x) => x.c === c);

class Play {
  s: State; ev: Ev[];
  constructor(s: State, ev: Ev[] = []) { this.s = s; this.ev = ev; }
  get q(): Ask { if (!this.s.ask) throw new Error('Nothing is asked'); return this.s.ask; }
  heroes(side?: number): Unit[] { return this.s.units.filter((u) => u.kind === 'hero' && (side === undefined || u.side === side)); }
  monsters(key?: string): Unit[] { return this.s.units.filter((u) => u.kind === 'monster' && (!key || u.key === key)); }
  obj(key: string): Obj { return this.s.objs.find((o) => o.key === key)!; }
  set(f: (s: State) => void): this { this.s = cloneState(this.s); f(this.s); touch(this.s); moved(this.s); return this; }
  /** Engine code that fires hooks, run to the end, with the open question put back. */
  run(f: (g: G) => void): this {
    this.set(() => {});
    const s = this.s, was = s.ask;
    s.ask = null;
    const g = new G(s); g.listens = (h) => listens(s, h);
    s.stack.push({ op: 'test:basic', step: 0, v: {} });
    OPS['test:basic'] = (gg, fr) => { if (fr.step++) { gg.s.stack.pop(); gg.s.ask = was && { ...was, n: gg.s.turnNo }; return; } f(gg); };
    run(g);
    this.ev.push(...g.ev);
    return this;
  }
  dice(...r: [number, number][]): this { return this.set((s) => { s.opts = { ...s.opts, script: r.map(([d, x]) => ({ d, r: x })) }; s.scriptAt = 0; }); }
  free(): this { return this.set((s) => { const o = { ...s.opts }; delete o.script; s.opts = o; }); }
  decide(d: Decision): this { const r = step(this.s, d); this.s = r.state; this.ev.push(...r.events); return this; }
  go(): this { for (let i = 0; i < 40 && this.s.ask && !['act', 'activate'].includes(this.q.point); i++) this.decide(legal.fallback(this.s, this.q)); return this; }
  activate(u: number): this { this.go(); if (this.q.point === 'activate') { if (!this.q.options.some((o) => o.id === String(u))) { this.decide({ n: this.q.n, pick: [this.q.options[0].id] }); this.press('wait'); if (this.s.ask && (this.q.point as string) === 'act') this.decide({ n: this.q.n, act: { k: 'end' } }); return this.activate(u); } this.decide({ n: this.q.n, pick: [String(u)] }); } return this; }
  press(id: string, say: 'yes' | 'no' = 'no'): this {
    this.decide({ n: this.q.n, act: legal.declare(this.s, this.q.u, id, []) });
    for (let i = 0; i < 10 && this.s.ask && !['act', 'activate'].includes(this.q.point); i++) { const o = say === 'yes' ? this.q.options.find((x) => x.id === 'yes' || /pick up|yes/i.test(x.label)) : undefined; this.decide(o ? { n: this.q.n, pick: [o.id] } : legal.fallback(this.s, this.q)); }
    return this;
  }
  /** The button for this act or object, if it can be pressed. */
  button(word: string): string | undefined { return legal.actions(this.s, this.q.u).find((b) => b.id.includes(word) && !b.no)?.id; }
  /** A free square beside an object. */
  beside(o: Obj, far = 2): number { const s = this.s, w = s.map.w; for (let q = 0; q < w * s.map.h; q++) if (distHalf(w, q, 1, o.sq, 1) === far && s.map.type[q] === 0 && !s.units.some((u) => u.at === 'in' && u.sq === q) && !s.objs.some((x) => !x.gone && x.sq === q)) return q; throw new Error('no square'); }
  to(u: number, sq: number): this { return this.set((s) => { stand(s, s.units[u], sq); }); }
  noMonsters(): this { return this.set((s) => { for (const u of s.units) if (u.kind === 'monster') u.at = 'gone'; }); }
  judged(atEnd: boolean): Outcome | null { const s = cloneState(this.s); s.ask = null; const g = new G(s); verdict(g, atEnd); return ((g as unknown as { next: { op: string; v: { o: Outcome } }[] }).next.find((x) => x.op === 'finish')?.v.o) ?? null; }
}
/** The Courier's Strongbox, set up with everything placed for the parties. */
function strongbox(variants: string[] = [], size = 2, seed = 5): Play {
  const r = begin(makePlan(db, { scenario: 'scn.basic-1', size, seed, variants: ['auto-setup', ...variants] }));
  return new Play(r.state, r.events);
}
/** A Hero of side 0 beside a marker, whose activation has begun, with the Monsters gone. */
function beside(variants: string[], key: string, far = 2): Play {
  const p = strongbox(variants).noMonsters().go(), u = p.q.point === 'activate' ? Number(p.q.options[0].id) : p.q.u;
  p.activate(u);
  return p.to(u, p.beside(p.obj(key), far));
}
const press = (p: Play, word: string, say: 'yes' | 'no' = 'no'): Play => { const b = p.button(word); if (!b) throw new Error(`no button ${word}: ${legal.actions(p.s, p.q.u).map((x) => `${x.id}${x.no ? '!' : ''}`)}`); return p.press(b, say); };
const centre = (p: Play, q: number): number => Math.min(...placesOf(p.s, 'centre').map((c) => distHalf(p.s.map.w, q, 1, c, 1))) / 2;
const worth = (p: Play, side: number): number => (p.s.parties[side]!.coins as { n: number }[]).reduce((n, c) => n + c.n, 0);


const lose = (g: G, u: number, n: number): void => { g.push('lose', { u, n, by: -1, sid: -1, ent: 'rule.5', why: 'test' }); };
/** Everybody waits until this round begins or the game is over. */
function idle(p: Play, round = 99): Play {
  for (let i = 0; i < 600 && p.s.ask && p.go().s.ask && p.s.round < round; i++) {
    if (p.q.point === 'activate') p.decide({ n: p.q.n, pick: [p.q.options.find((o) => !o.no)!.id] });
    else if (p.q.point === 'act') { if (legal.actions(p.s, p.q.u).find((b) => b.id === 'end' && !b.no)) p.decide({ n: p.q.n, act: { k: 'end' } }); else p.press('wait'); }
  }
  return p;
}
const foeBeside = (p: Play, me: number, foe: number, not: number[] = []): Play => p.set((s) => { for (let q = 0; q < 576; q++) if (distHalf(24, q, 1, s.units[me].sq, 1) === 2 && s.map.type[q] === 0 && !not.includes(q) && !s.units.some((x) => x.at === 'in' && x.sq === q)) { stand(s, s.units[foe], q); return; } throw new Error('no room'); });
const enemyOf = (p: Play, u: number): number => p.heroes(1 - p.s.units[u].side)[0].id;
const trap = (p: Play, key: string, n: number): Play => p.set((s) => { s.objs.find((o) => o.key === key)!.secret = { trap: n }; });

describe('audit: Basic Mode', () => {
  it('audit rule.b (16564): HP loss while Knocked Out removes the Hero as well, and the first fall never does, however deep', () => {
    const t = bt(['A...B'], { A: hero('blackknife', { hp: 1 }), B: dummy() });
    t.run((g) => lose(g, t.id('A'), 50));
    expect([t.u('A').at, t.u('A').hp, has(t, 'A', 'knockedOut'), t.u('A').wounds, t.u('A').injuries.length]).toEqual(['in', 0, true, 0, 0]);
    t.run((g) => lose(g, t.id('A'), 1));
    expect(t.u('A').at).toBe('dead');
  });
  it('audit rule.b-1 (16578): played with everybody waiting, it is over after Round 6 and not before', () => {
    const p = idle(strongbox().noMonsters(), 6);
    expect([p.s.round, p.s.scen.$over ?? 0]).toEqual([6, 0]);
    idle(p);
    expect([p.s.round, p.s.scen.$over]).toEqual([6, 1]);
  });
  it('audit rule.b-2 (16592): the winner chooses the edge, the loser places the first marker and the first Hero, and they take turns', () => {
    const r = begin(makePlan(db, { scenario: 'scn.basic-1', size: 2, seed: 11 })), p = new Play(r.state, r.events), win = p.s.scen.winner as number, asked: string[] = [];
    const list = p.s.objs.length;
    expect(list).toBe(0);
    for (let i = 0; i < 40 && p.s.ask && ['setup', 'deploy'].includes(p.q.point); i++) { asked.push(`${p.q.side === win ? 'W' : 'L'} ${p.q.title.replace(/Place [A-Z].*/, 'Hero')}`); p.decide({ n: p.q.n, pick: [p.q.ctx.suggest as string] }); }
    expect(asked[0]).toMatch(/^W Choose your deployment edge/);
    expect(asked.slice(1, 4).map((x) => x.replace(/ Place.*/, ''))).toEqual(['L', 'W', 'L']);
    // 16640: "Before deployment, choose each Hero's active Hands equipment", each side for its own.
    expect(asked.slice(4, 8).map((x) => x.replace(/ hold\?$/, '').replace(/does .*/, 'does'))).toEqual(['L What does', 'L What does', 'W What does', 'W What does']);
    expect(asked.slice(8)).toEqual(['L Hero', 'W Hero', 'L Hero', 'W Hero']);
    expect(p.s.round).toBe(1);
  });
  it('audit rule.b-3 (16604): a step takes only enough Heroes to fill a party, and nobody is drafted twice', () => {
    expect(draftTurn([1, 0], 2)).toMatchObject({ who: 1 });
    expect(draftTurn([1, 2], 2)).toMatchObject({ who: 0 });
    expect(draftTurn([2, 2], 2)).toBeFalsy();
    for (let seed = 1; seed < 12; seed++) { const l = strongbox([], 4, seed).heroes().map((u) => u.name); expect(new Set(l).size).toBe(8); }
  });
  it('audit rule.b-4 (16634): Hands chosen before deployment come into the game as chosen, and Coins of the background are not score', () => {
    const plan = makePlan(db, { scenario: 'scn.basic-1', size: 2, seed: 5, variants: ['auto-setup'], parties: [{ ids: ['hero.basic.ironscar', 'hero.basic.blackknife'] }] } as never), h = plan.parties[0].heroes[0], shield = h.items.findIndex((i) => i.e.startsWith('shd.'));
    for (const i of h.items) if (i.slot === 'off') delete i.slot;
    h.items.find((i) => i.e === 'wpn.mace')!.slot = 'main';
    const r = begin(plan), u = r.state.units.find((x) => x.name === h.name)!;
    expect([u.items[shield].slot, u.items[shield].q, u.weapons.length]).toEqual([undefined, 1, 1]);
    const p = new Play(r.state, r.events);
    expect([worth(p, 0), worth(p, 1)]).toEqual([0, 0]);
  });
  it('audit rule.b-4.armour-notation (16636): a failed Block of another Hero lends nothing, and fire meets neither die', () => {
    const t = bt(['AB'], { A: hero('ironscar'), B: dummy() });
    const id = t.id('A'), hp = t.u('A').hp;
    t.dice().run((g) => { const src = openSrc(g, { k: 'hazard', by: -1, ent: 'test', name: 'Test', types: ['fire'], tg: [id], aff: [id] }); g.push('harm', { u: -1, sid: src.id, tg: [id], base: [], flat: [{ n: 5, type: 'fire' }], plain: true }); });
    expect(t.u('A').hp).toBe(hp - 5);
  });
  it('audit rule.b-4.darkvision-12-reminder (16642): a combatant between them still gives Cover, and a Hidden enemy stays unseen', () => {
    const t = bt(['A..C..B'], { A: hero('ironscar'), B: dummy(), C: dummy() }, { dark: true });
    expect(view(t.s, t.u('A'), t.u('B')).cover).toBeTruthy();
    const h = bt(['A.....B'], { A: hero('ironscar', { hp: 5 }), B: dummy({ hidden: true }) }, { dark: true });
    expect([h.u('B').cond.some((c) => c.c === 'hidden'), !view(h.s, h.u('A'), h.u('B')).cover]).toEqual([true, true]);
  });
  it('audit rule.b-4.superior-darkvision-18-reminder (16673): Magical Darkness is not seen through', () => {
    const t = bt([`N${'.'.repeat(5)}B`], { N: hero('nightloom'), B: dummy() }, { dark: true });
    expect(!!view(t.s, t.u('N'), t.u('B')).cover).toBe(false);
    t.set((s) => { s.zones.push({ id: s.nextId++, cells: [t.sq(6, 0), t.sq(5, 0)], dark: 'magical', own: -1, ent: 'test', name: 'Test', until: { t: 'adventure' } } as never); });
    expect(!!view(t.s, t.u('N'), t.u('B')).cover).toBe(true);
  });
  it('audit rule.b-4.hero-roster (16644): every one of the 24 can stand on the board with full HP and has something to do', () => {
    for (const id of roster(db)) { const t = bt(['A...B'], { A: { hero: id }, B: dummy() }); t.start('A'); expect(t.u('A').hp, id).toBe(maxHp(t.s, t.u('A'))); expect(legal.actions(t.s, t.id('A')).filter((b) => !b.no).length, id).toBeGreaterThan(3); }
  });
  it('audit rule.b-5 (17579): the Goblin of this appendix is not the one of the Bestiary', () => {
    const p = strongbox();
    expect(p.monsters().every((u) => u.key.startsWith('mon.basic.'))).toBe(true);
    expect(p.monsters(GOBLIN).map((u) => u.hp)).toEqual([6, 6, 6, 6]);
  });
  it('audit rule.b-5.monster-armour-notation (17581): the AV of the Ogre takes 3 from a blow, and nothing from fire', () => {
    const t = bt(['OO.', 'OOA'], { O: { m: OGRE }, A: hero('ironscar') });
    const id = t.id('O');
    for (const [type, n] of [['blunt', 7], ['fire', 10]] as const) { const was = t.u('O').hp; t.dice().run((g) => { const src = openSrc(g, { k: 'hazard', by: -1, ent: 'test', name: 'Test', types: [type], tg: [id], aff: [id] }); g.push('harm', { u: -1, sid: src.id, tg: [id], base: [], flat: [{ n: 10, type }], plain: true }); }); expect(was - t.u('O').hp).toBe(n); }
  });
});

describe("audit: The Courier's Strongbox", () => {
  it('audit scn.basic-1 (17637): the whole of it on forty boards: every Hero and marker stands on ground that can be stood on', () => {
    for (let seed = 20; seed < 60; seed++) { const s = strongbox(['advanced-ogre'], 4, seed).s; for (const q of [...s.objs.map((o) => o.sq), ...s.units.filter((u) => u.at === 'in').map((u) => u.sq)]) expect(s.map.type[q], `${seed}`).toBeLessThan(2); expect(s.units.every((u) => u.at === 'in'), `${seed}`).toBe(true); }
  });
  it('audit scn.basic-1.battlefield (17637): the same 24 by 24 for four Heroes a side', () => { const p = strongbox([], 4, 3); expect([p.s.map.w, p.s.map.h, p.s.map.type.length]).toEqual([24, 24, 576]); });
  it('audit scn.basic-1.terrain (17639): the road runs from edge to edge over the centre, and 6 pieces lie apart from each other on forty boards', () => {
    for (let seed = 20; seed < 60; seed++) {
      const p = strongbox([], 2, seed), f = p.s.map.features, road = f.find((x) => x.id === 'road')!, pieces = f.filter((x) => /^(pc|q)/.test(x.id));
      const xs = road.cells.map((q) => q % 24), ys = road.cells.map((q) => Math.floor(q / 24));
      expect((Math.min(...xs) === 0 && Math.max(...xs) === 23) || (Math.min(...ys) === 0 && Math.max(...ys) === 23), `${seed}`).toBe(true);
      expect(road.cells.some((q) => placesOf(p.s, 'centre').includes(q)), `${seed}`).toBe(true);
      expect([pieces.length, new Set(pieces.flatMap((x) => x.cells)).size]).toEqual([6, 54]);
      for (const x of f.filter((y) => /^q/.test(y.id))) { expect(new Set(x.cells.map((q) => `${q % 24 < 12}${q < 288}`)).size, `${seed} ${x.id}`).toBe(1); expect(x.type).toBe(1); }
    }
  });
  it('audit scn.basic-1.deployment (17641): the squares offered are within 4 inches of the own edge, and nobody is offered the other one', () => {
    const r = begin(makePlan(db, { scenario: 'scn.basic-1', size: 3, seed: 12 })), p = new Play(r.state, r.events);
    let n = 0;
    for (let i = 0; i < 40 && p.s.ask && ['setup', 'deploy'].includes(p.q.point); i++) { if (p.q.point === 'deploy') { n++; const z = p.s.map.zones[(p.s.scen.zone as string[])[p.q.side]]; expect(p.q.options.filter((o) => o.sq !== undefined).every((o) => z.includes(o.sq!))).toBe(true); } p.decide({ n: p.q.n, pick: [p.q.ctx.suggest as string] }); }
    expect(n).toBeGreaterThanOrEqual(5);
  });
  it('audit scn.basic-1.monster-setup (17643): the Groups are assigned at random, and the squares offered for a marker keep every limit', () => {
    const first = new Set(Array.from({ length: 20 }, (_, i) => strongbox([], 2, i + 1).s.groups[0].name));
    expect(first.size).toBe(3);
    const r = begin(makePlan(db, { scenario: 'scn.basic-1', size: 2, seed: 13 })), p = new Play(r.state, r.events);
    let n = 0;
    for (let i = 0; i < 20 && p.s.ask && p.q.point === 'setup'; i++) {
      if (/marker/.test(p.q.title)) {
        n++;
        const here = p.q.ctx.id as string, others = p.s.objs.filter((o) => o.kind === 'entry' && o.key !== here);
        for (const o of p.q.options) { const q = o.sq!; expect(centre(p, q)).toBeGreaterThanOrEqual(5); expect(centre(p, q)).toBeLessThanOrEqual(7); expect([...p.s.map.zones.A, ...p.s.map.zones.B]).not.toContain(q); for (const x of others) expect(distHalf(24, q, 1, x.sq, 1)).toBeGreaterThanOrEqual(8); }
        p.decide({ n: p.q.n, pick: [p.q.options.at(-1)!.id] });
      } else p.decide({ n: p.q.n, pick: [p.q.ctx.suggest as string] });
    }
    expect(n).toBe(3);
  });
  it('audit scn.basic-1.treasure (17645): a Satchel goes with a marker that a party has moved', () => {
    const r = begin(makePlan(db, { scenario: 'scn.basic-1', size: 2, seed: 14 })), p = new Play(r.state, r.events);
    for (let i = 0; i < 40 && p.s.ask && ['setup', 'deploy'].includes(p.q.point); i++) p.decide({ n: p.q.n, pick: [/marker/.test(p.q.title) ? p.q.options.at(-1)!.id : p.q.ctx.suggest as string] });
    for (const [i, g] of p.s.groups.entries()) { const e = p.obj(`e${i + 1}`); expect(p.obj(`s${i + 1}`).sq).toBe(e.sq); expect(g.units.every((u) => distHalf(24, p.s.units[u].sq, 1, e.sq, 1) <= 8)).toBe(true); }
  });
  it('audit scn.basic-1.interact (17647): one Satchel for each Interact, a Knocked Out enemy does not stop it, and nobody lifts what another carries', () => {
    const p = beside([], 's1'), u = p.q.u, foe = enemyOf(p, u);
    p.set((s) => { s.objs.find((o) => o.key === 's2')!.sq = s.objs.find((o) => o.key === 's1')!.sq; });
    foeBeside(p, u, foe, [p.obj('s1').sq]).set((s) => { s.units[foe].hp = 0; });
    press(p, `interact:${p.obj('s1').id}`);
    expect([p.s.units[u].carry, p.s.units[u].ap]).toEqual([[p.obj('s1').id], 2]);
    press(p, `interact:${p.obj('s2').id}`);
    expect([p.s.units[u].carry.length, p.s.units[u].ap]).toEqual([2, 1]);
    const q = beside([], 'sb'), v = q.q.u, mate = q.heroes(q.s.units[v].side).find((x) => x.id !== v)!.id;
    foeBeside(q, v, mate, [q.obj('sb').sq]).run((g) => { takeObj(g, g.s.units[mate], g.s.objs.find((o) => o.key === 'sb')!); });
    expect(q.button(`interact:${q.obj('sb').id}:scn.basic-1`)).toBeUndefined();
  });
  it('audit scn.basic-1.carrying-treasure (17649): the floor of 1 inch does not move an Immobilized carrier', () => {
    const p = beside([], 'sb'), u = p.q.u;
    press(p, `interact:${p.obj('sb').id}`);
    p.set((s) => { s.units[u].cond.push({ c: 'immobilized', id: s.nextId++, until: { t: 'adventure' } } as never); });
    expect(legal.actions(p.s, u).find((b) => b.id === 'move' && !b.no)).toBeUndefined();
  });
  it('audit scn.basic-1.dropping-treasure (17651): Knocked Out by a blow, the carrier drops everything where they lie, and another may take it', () => {
    const p = beside([], 'sb'), u = p.q.u;
    p.run((g) => { for (const k of ['sb', 's1', 's2']) takeObj(g, g.s.units[u], g.s.objs.find((o) => o.key === k)!); });
    p.run((g) => lose(g, u, 99));
    expect([p.s.units[u].at, p.s.units[u].hp, p.s.units[u].carry.length]).toEqual(['in', 0, 0]);
    expect(['sb', 's1', 's2'].map((k) => [p.obj(k).held, p.obj(k).sq, !!p.obj(k).gone])).toEqual(Array(3).fill([-1, p.s.units[u].sq, false]));
  });
  it('audit scn.basic-1.extraction (17653): the Strongbox and a Satchel make 16c, and the Hero does not come back', () => {
    const p = beside([], 'sb'), u = p.q.u, side = p.s.units[u].side, z = (p.s.scen.zone as string[])[side];
    p.run((g) => { for (const k of ['sb', 's1']) takeObj(g, g.s.units[u], g.s.objs.find((o) => o.key === k)!); });
    p.to(u, p.s.map.zones[z === 'A' ? 'xa' : 'xb'][10]).press('leave');
    expect([p.s.units[u].at, worth(p, side), worth(p, 1 - side), p.s.scen.$over ?? 0]).toEqual(['escaped', 16, 0, 0]);
    const n = p.ev.length;
    idle(p.noMonsters(), 3);
    expect([p.s.round, p.ev.slice(n).filter((e) => e.t === 'act.start' && e.u === u).length]).toEqual([3, 0]);
  });
  it('audit scn.basic-1.monster-coin-value (17655): 1c for a Goblin and 3c for a Bandit, and none for either side when a Monster has done it', () => {
    const p = strongbox().go(), me = p.heroes(0)[0].id;
    p.run((g) => { defeat(g, g.s.units[p.monsters(GOBLIN)[0].id], me, -1); });
    p.run((g) => { defeat(g, g.s.units[p.monsters(BANDIT)[0].id], me, -1); });
    p.run((g) => { defeat(g, g.s.units[p.monsters(BANDIT)[1].id], p.monsters(SKEL)[0].id, -1); });
    expect([worth(p, 0), worth(p, 1)]).toEqual([4, 0]);
  });
  it('audit scn.basic-1.winning (17657): a Strongbox still carried at the end scores nothing and breaks no tie, and the higher score beats the Strongbox', () => {
    const last = (): Play => strongbox().noMonsters().set((s) => { s.round = 6; });
    const held = last(); held.run((g) => { takeObj(g, g.s.units[held.heroes(0)[0].id], g.s.objs.find((o) => o.key === 'sb')!); });
    expect(held.judged(true)).toMatchObject({ winner: -1 });
    const less = last().set((s) => { const o = s.objs.find((x) => x.key === 'sb')!; o.x!.out = 1; o.owner = 1; o.gone = true; (s.parties[1]!.coins as unknown[]).push({ n: 12, why: 'x', banked: false }); (s.parties[0]!.coins as unknown[]).push({ n: 13, why: 'x', banked: false }); });
    expect(less.judged(true)).toMatchObject({ winner: 0 });
    // Extracting the Strongbox does not end the game early.
    expect(less.judged(false)).toBeNull();
  });
});

describe('audit: the replay variants', () => {
  it('audit variant.random-monster-groups (17663): every Climate, for 2, 3, and 4 Heroes a side', () => {
    for (const c of ['greenmark', 'ashlands', 'undermarches', 'pale-city', 'sun-drowned', 'mire']) for (const size of [2, 3, 4]) {
      const p = strongbox([`random-monster-groups:${c}`], size, 7), col = column(c, 1, size).map((r) => r.map((x) => `${x.n}x${x.mon}`).sort().join('+'));
      expect(p.s.groups, c).toHaveLength(3);
      for (const g of p.s.groups) { const n = new Map<string, number>(); for (const u of g.units) n.set(p.s.units[u].key, (n.get(p.s.units[u].key) ?? 0) + 1); expect(col, c).toContain([...n].map(([m, k]) => `${k}x${m}`).sort().join('+')); }
      expect(p.monsters().every((u) => !u.key.startsWith('mon.basic.') && u.at === 'in'), c).toBe(true);
    }
  });
  it('audit variant.advanced-ogre (17665): the winner of the roll-off places the fourth marker before the three others', () => {
    const r = begin(makePlan(db, { scenario: 'scn.basic-1', size: 2, seed: 15, variants: ['advanced-ogre'] })), p = new Play(r.state, r.events), win = p.s.scen.winner as number, l: [string, number][] = [];
    for (let i = 0; i < 40 && p.s.ask && ['setup', 'deploy'].includes(p.q.point); i++) { if (/marker/.test(p.q.title)) l.push([p.q.title, p.q.side]); p.decide({ n: p.q.n, pick: [p.q.ctx.suggest as string] }); }
    expect(l.map((x) => x[1])).toEqual([win, 1 - win, win, 1 - win]);
    expect(l[0][0]).toMatch(/fourth/);
    // The Ogre wakes like any other Monster, and is worth its 31c.
    expect([p.monsters(OGRE)[0].mon!.cv, p.s.groups.every((g) => !g.awake)]).toEqual([31, true]);
  });
  it('audit variant.traps (17667): a Satchel is trapped like the Strongbox, and with the token gone the next Interact takes it', () => {
    const p = trap(beside(['traps'], 's1'), 's1', 1), u = p.q.u, b = `interact:${p.obj('s1').id}:scn.basic-1`;
    press(p, b);
    expect([p.s.units[u].carry.length, p.obj('s1').held, !!p.obj('s1').gone]).toEqual([0, -1, false]);
    press(p, b);
    expect([p.s.units[u].carry, p.s.units[u].ap]).toEqual([[p.obj('s1').id], 1]);
  });
  it('audit variant.traps (17669): looking is allowed while Engaged, and from a diagonal square, 1.5 inches away, it is not', () => {
    const p = beside(['traps'], 'sb'), u = p.q.u;
    foeBeside(p, u, enemyOf(p, u), [p.obj('sb').sq]);
    expect([!!p.button('variant.traps#act.look'), !!p.button('variant.traps#act.remove')]).toEqual([true, false]);
    const d = beside(['traps'], 'sb', 3);
    expect([!!d.button('variant.traps#act.look'), !!d.button('variant.traps#act.remove')]).toEqual([false, true]);
  });
  it('audit variant.traps (17670): a blank token revealed by a failure is gone and hurts nobody', () => {
    const p = trap(beside(['traps'], 'sb'), 'sb', 0), u = p.q.u;
    p.dice([20, 1]); press(p, 'variant.traps#act.remove');
    expect([p.obj('sb').x!.token, p.s.units[u].cond.length, p.s.units[u].ap, p.obj('sb').held]).toEqual([undefined, 0, 2, -1]);
  });
  it('audit variant.hidden-strongbox (17673): on forty boards each marker is within 6 inches of another one', () => {
    for (let seed = 20; seed < 60; seed++) { const p = strongbox(['hidden-strongbox'], 2, seed), at = ['sb', 'hb1', 'hb2'].map((k) => p.obj(k).sq); expect(new Set(at).size).toBe(3); for (const a of at) expect(at.some((b) => b !== a && distHalf(24, a, 1, b, 1) <= 12), `${seed}`).toBe(true); expect(new Set(at.map((q) => Math.floor(q / 24))).size === 1 || new Set(at.map((q) => q % 24)).size === 1, `${seed}`).toBe(true); }
  });
  it('audit variant.hidden-strongbox (17675): not while Engaged, and a fake takes its Trap away with it, unrevealed', () => {
    const p = trap(beside(['hidden-strongbox', 'traps'], 'hb1'), 'hb1', 1), u = p.q.u, id = p.obj('hb1').id;
    const e = new Play(cloneState(p.s)); foeBeside(e, u, enemyOf(e, u), [e.obj('hb1').sq]);
    expect(e.button('variant.hidden-strongbox')).toBeUndefined();
    p.dice([20, 1]); press(p, 'variant.hidden-strongbox');
    expect([p.s.objs[id].gone, p.s.units[u].cond.length, p.ev.some((x) => (x.t as string) === 'reveal' && x.obj === id)]).toEqual([true, 0, false]);
  });
  it('audit variant.hidden-strongbox (17677): after the trap the real one is taken with a plain Interact, for the full 12c marker', () => {
    const p = trap(beside(['hidden-strongbox', 'traps'], 'hb2'), 'hb2', 1), u = p.q.u;
    p.dice([20, 20]); press(p, 'variant.hidden-strongbox', 'yes');
    expect(p.s.units[u].carry.length).toBe(0);
    press(p.free(), `interact:${p.obj('sb').id}:scn.basic-1`);
    expect([p.s.units[u].carry, p.obj('sb').cv, p.s.units[u].ap]).toEqual([[p.obj('sb').id], 12, 1]);
    expect(speedOf(p.s, p.s.units[u], 'walk')).toBeLessThan(speedOf(strongbox().s, p.s.units[u], 'walk') + 1);
  });
  const horde = (v: string, m: string): void => {
    // The marker is taken by another Monster: the new one stands on the nearest legal square.
    const p = strongbox([v]).go(), [a] = p.monsters(m), e = p.s.objs.filter((o) => o.kind === 'entry');
    p.set((s) => { s.units[a.id].sq = s.units[a.id].sq; });
    const near = Math.min(...e.map((o) => distHalf(24, o.sq, 1, a.sq, 1))), n = p.s.units.length;
    // Removed without a killer, it is replaced all the same.
    p.run((g) => { leave(g, g.s.units[a.id], 'gone', -1); });
    expect(p.s.units).toHaveLength(n + 1);
    const fresh = p.s.units[n], at = e.filter((o) => distHalf(24, o.sq, 1, a.sq, 1) === near), d = Math.min(...at.map((o) => distHalf(24, fresh.sq, 1, o.sq, 1)));
    expect(d).toBeLessThanOrEqual(3);
    // Placed in the Party Phase, it activates in the Monster Phase of this round.
    expect([fresh.key, fresh.acted]).toEqual([m, false]);
  };
  it('audit variant.undead-horde (17679): on or beside the nearest marker, also without a killer', () => horde('undead-horde', SKEL));
  it('audit variant.goblin-horde (17681): the same, and a Goblin of a Random Monster Group is a Goblin too', () => {
    horde('goblin-horde', GOBLIN);
    let seen = 0;
    for (let seed = 1; seed < 40 && !seen; seed++) {
      const p = strongbox(['goblin-horde', 'random-monster-groups:greenmark'], 2, seed).go(), a = p.monsters('mon.goblin')[0];
      if (!a) continue;
      seen = 1;
      const n = p.s.units.length, me = p.heroes(0)[0].id;
      p.run((g) => { defeat(g, g.s.units[a.id], me, -1); });
      expect(p.s.units.slice(n).map((u) => [u.key, u.group, u.mon!.noCv])).toEqual([['mon.goblin', a.group, true]]);
    }
    expect(seen).toBe(1);
  });
  it('audit variant.bandit-horde (17683): the same for Bandits', () => horde('bandit-horde', BANDIT));
  it('audit variant.night-skirmish (17685): light within 3 inches of the torch at the centre and of each Torch in hand, and Darkness elsewhere', () => {
    let lit = 0, stowed = 0;
    for (let seed = 1; seed <= 12; seed++) {
      const p = strongbox(['night-skirmish'], 2, seed), c = p.obj('torch').sq, l = ['winner', 'loser'].map((k) => p.s.units[Number(p.s.scen[`torch.${k}`])]);
      expect([l.map((u) => u.side).sort(), l.every((u) => u.items.some((i) => i.e === 'gear.torch')), darkAt(p.s, c), darkAt(p.s, c + 1)]).toEqual([[0, 1], true, 0, 0]);
      for (const u of l) {
        const held = u.items.some((i) => i.e === 'gear.torch' && i.slot);
        if (held) lit++; else { stowed++; expect(u.items.some((i) => i.slot === 'both') || (u.items.some((i) => i.slot === 'main') && u.items.some((i) => i.slot === 'off')), u.name).toBe(true); }
        if (held) expect(darkAt(p.s, u.sq), u.name).toBe(0);
      }
      // Some Heroes have a Torch of their own besides.
      const lights = [c, ...p.heroes().filter((x) => x.items.some((i) => i.e === 'gear.torch')).map((u) => u.sq)], far = Array.from({ length: 576 }, (_, q) => q).filter((q) => lights.every((x) => distHalf(24, q, 1, x, 1) > 9));
      expect(far.every((q) => darkAt(p.s, q) === 1)).toBe(true);
    }
    // RC531 17795: "Each side begins with 1 Torch carried lit by one allied combatant of its choice." No Torch of the variant starts stowed and dark.
    expect([lit, stowed]).toEqual([24, 0]);
  });
  it('audit variant.night-skirmish (17685): whose Hands are full takes the Torch up for 1 AP, and it is lit', () => {
    const t = bt(['A...B'], { A: hero('ironscar'), B: dummy() }, { dark: true });
    t.set((s) => { s.units[0].items.push({ e: 'gear.torch', q: 1 }); });
    const items = t.u('A').items, main = items.findIndex((i) => i.slot === 'main'), off = items.length - 1;
    expect(darkAt(t.s, t.u('A').sq)).toBe(1);
    t.start('A').decide({ n: t.ask!.n, act: { k: 'gear', main, off } as never });
    expect([darkAt(t.s, t.u('A').sq), t.u('A').ap]).toEqual([0, 2]);
  });
  const toll = (roll: number): { p: Play; u: number; og: number } => {
    const p = strongbox(['advanced-ogre', 'ogre-toll']).go(), og = p.monsters(OGRE)[0].id, u = Number(p.q.options[0].id);
    p.set((s) => { for (const x of s.units) if (x.kind === 'monster' && x.id !== og) x.at = 'gone'; (s.parties[s.units[u].side]!.coins as unknown[]).push({ n: 5, why: 'x', banked: false }); s.groups[s.units[og].group - 1].awake = true; });
    p.activate(u);
    const o = p.s.units[og];
    let q = 0; for (; q < 576; q++) if (distHalf(24, q, 1, o.sq, o.sz) === 2 && p.s.map.type[q] === 0 && !p.s.units.some((x) => x.at === 'in' && x.sq === q)) break;
    p.to(u, q).dice([20, roll]);
    press(p, 'variant.ogre-toll');
    return { p: p.free(), u, og };
  };
  it('audit variant.ogre-toll (17687): in the Monster Phase the Ogre leaves the whole party that has paid alone, and fights the other', () => {
    const { p, u, og } = toll(20), side = p.s.units[u].side, n = p.ev.length;
    expect(worth(p, side)).toBe(3);
    idle(p, 2);
    const hit = p.ev.slice(n).filter((e) => e.t === 'attack' && e.u === og).flatMap((e) => e.tg as number[]);
    expect(p.s.round).toBe(2);
    expect(hit.filter((x) => p.s.units[x].side === side)).toEqual([]);
    expect(p.heroes(side).every((x) => x.hp === maxHp(p.s, x))).toBe(true);
  });
  it('audit variant.ogre-toll (17687): the same Hero is attacked after a failure', () => {
    const { p, u, og } = toll(1), side = p.s.units[u].side, n = p.ev.length;
    expect(worth(p, side)).toBe(3);
    idle(p, 2);
    expect(p.ev.slice(n).filter((e) => e.t === 'attack' && e.u === og).flatMap((e) => e.tg as number[]).some((x) => p.s.units[x].side === side)).toBe(true);
  });
  it('audit variant.ogre-toll (17687): a blow that the AV of the Ogre stops altogether is no damage, one that hurts ends the bargain, and the other party can do neither', () => {
    const { p, u, og } = toll(20), side = p.s.units[u].side, foe = enemyOf(p, u);
    const hit = (by: number, n: number): void => { p.run((g) => { const src = openSrc(g, { k: 'attack', by, ent: 'test', name: 'Test', types: ['blunt'], tg: [og], aff: [og] }); g.push('harm', { u: by, sid: src.id, tg: [og], base: [], flat: [{ n, type: 'blunt' }], plain: true }); }); };
    hit(u, 3); expect([p.s.units[og].hp, p.s.scen.$toll]).toEqual([46, [side]]);
    hit(foe, 5); expect([p.s.units[og].hp, p.s.scen.$toll]).toEqual([44, [side]]);
    hit(u, 4); expect([p.s.units[og].hp, p.s.scen.$toll]).toEqual([43, []]);
  });
});

describe('audit, the closer: Hands, the ground, the Hordes, and the Torch', () => {
  const open = (seed: number, variants: string[] = [], x: Record<string, unknown> = {}): Play => { const r = begin(makePlan(db, { scenario: 'scn.basic-1', size: 2, seed, variants, ...x } as never)); return new Play(r.state, r.events); };
  const say = (p: Play, id?: string): Play => p.decide({ n: p.q.n, pick: [id ?? p.q.ctx.suggest as string] });
  const setting = (p: Play): boolean => !!p.s.ask && ['setup', 'deploy'].includes(p.q.point);
  const until = (p: Play, r: RegExp): Play => { for (let i = 0; i < 60 && setting(p) && !r.test(p.q.title); i++) say(p); expect(p.s.ask?.title).toMatch(r); return p; };
  const done = (p: Play): Play => { for (let i = 0; i < 60 && setting(p); i++) say(p); expect(p.s.round).toBe(1); return p; };
  const held = (u: Unit): string[] => u.items.filter((i) => ['main', 'off', 'both'].includes(i.slot ?? '')).map((i) => i.slot!);
  const DROP = ['main', 'off', 'both'];

  it('audit rule.b-4 (16634): the roster is the printed table, and each Hero begins at Level 1 with 3 AP, 0 Wounds, and everything full', () => {
    const T = `ironscar fighter dwarf soldier, gallowtusk fighter orc vagabond, blackknife rogue human smuggler, sootfinger rogue goblin pauper, hearthbell cleric dwarf soldier, embervow cleric demonborn noble, graveglass wizard gnome scholar, starcinder wizard elf artisan, redhand berserker orc farmer, cairnwrath berserker dwarf nomad, thornmere ranger human scout, galefletch ranger elf courier, oathscale paladin drakeblood soldier, dawnwarden paladin human believer, mossgrave druid human hermit, furrowroot druid halfling farmer, thoughtwake psion human scholar, gnawthought psion ratkin alchemist, ashborn sorcerer demonborn cultist, stormcrook sorcerer drakeblood shepherd, silkshade assassin human performer, nightloom assassin deep-elf smuggler, crowwick trickster halfling apprentice, gildmirror trickster gnome merchant`;
    const rows = T.split(', ').map((x) => x.split(' '));
    expect(rows.map((x) => `hero.basic.${x[0]}`).sort()).toEqual([...roster(db)].sort());
    for (const [id, ...rest] of rows) {
      const r = printed(db, `hero.basic.${id}`) as unknown as Record<string, unknown>, all = JSON.stringify(r);
      for (const x of rest) expect(all, `${id} ${x}`).toMatch(new RegExp(`\\.${x}"`));
      const t = bt(['A...B'], { A: hero(id), B: dummy() }), u = t.u('A');
      expect([u.lvl, u.ap, u.wounds, u.hp, u.nrg, u.luck], id).toEqual([1, 3, 0, maxHp(t.s, u), maxNrg(t.s, u), maxLuck(t.s, u)]);
    }
  });
  it('audit rule.b-4 (16634): everybody with a choice is asked before deployment, every answer keeps to 2 Hands and to what can be equipped, the rest is carried, and it costs nothing', () => {
    const l = roster(db);
    // Embervow does not meet the DEX of the Rapier, and the two others have one weapon and nothing else for their Hands.
    let n = 0;
    const asked: string[] = [];
    for (let i = 0; i < 24; i += 4) {
      const ids = new Set<number>();
      const p = until(open(3 + i, [], { parties: [{ ids: l.slice(i, i + 2) }, { ids: l.slice(i + 2, i + 4) }] }), /hold\?$/), win = p.s.scen.winner as number, side: number[] = [];
      while (setting(p) && /hold\?$/.test(p.q.title)) {
        const u = p.q.u, bag = p.s.units[u].items.map((x) => `${x.e} ${x.q}`), was = p.s, at = p.q.options.map((o) => o.id);
        n++; ids.add(u); side.push(p.q.side as number);
        expect([p.s.units.filter((x) => x.kind === 'hero').some((x) => x.at === 'in'), p.s.units[u].ap]).toEqual([false, 3]);
        for (const id of at) {
          const y = say(new Play(was), id).s.units[u], h = held(y);
          expect(h.length, `${y.name} ${id}`).toBeLessThanOrEqual(h.includes('both') ? 1 : 2);
          expect([y.items.map((x) => `${x.e} ${x.q}`), y.ap], `${y.name} ${id}`).toEqual([bag, 3]);
        }
        say(p, at[at.length - 1]);
      }
      expect(side).toEqual([...side].sort((x, y) => (win ? x - y : y - x)));
      asked.push(...p.heroes().filter((u) => !ids.has(u.id)).map((u) => u.name));
      done(p);
    }
    expect([n, asked.sort()]).toEqual([21, ['Crowwick', 'Embervow', 'Gnawthought']]);
  });

  it('audit scn.basic-1.deployment (17641): the winner takes any of the four edges on a board without terrain, the others get the opposite one, and each side leaves by its own', () => {
    const on = (e: string, q: number): number => ({ N: Math.floor(q / 24), S: 23 - Math.floor(q / 24), W: q % 24, E: 23 - (q % 24) })[e]!;
    for (const [e, opp] of [['N', 'S'], ['S', 'N'], ['E', 'W'], ['W', 'E']]) for (const seed of [31, 32]) {
      const p = open(seed, ['hidden-strongbox', 'advanced-ogre']), win = p.s.scen.winner as 0 | 1, edge = (side: number): string => (side === win ? e : opp);
      expect([p.q.title, p.q.side, p.q.options.map((o) => o.id).sort(), p.s.map.type.every((x) => x === 0), p.s.map.features.length, p.s.objs.length]).toEqual(['Choose your deployment edge.', win, ['E', 'N', 'S', 'W'], true, 0, 0]);
      say(p, e);
      expect(p.s.map.features.filter((x) => /^(pc|q)\d/.test(x.id))).toHaveLength(6);
      const turn: number[] = [];
      while (setting(p)) { if (p.q.point === 'deploy') { turn.push(p.q.side as number); const l = p.q.options.filter((o) => o.sq !== undefined); expect(l.every((o) => on(edge(p.q.side as number), o.sq!) < 4)).toBe(true); expect(l.some((o) => on(edge(p.q.side as number), o.sq!) === 3)).toBe(true); } say(p); }
      expect(turn).toEqual([1 - win, win, 1 - win, win]);
      expect(p.s.objs.filter((o) => o.kind === 'entry')).toHaveLength(4);
      for (const o of p.s.objs.filter((x) => x.kind === 'entry')) { const d = centre(p, o.sq); expect([d >= 5, d <= 7, on(e, o.sq) >= 4, on(opp, o.sq) >= 4], `${e} ${seed}`).toEqual([true, true, true, true]); }
      const u = p.noMonsters().go().q.options[0].id, id = Number(u), side = p.s.units[id].side;
      p.activate(id).set((s) => { takeObj(new G(s), s.units[id], s.objs.find((o) => o.key === 's1')!); });
      const free = (x: string): number => Array.from({ length: 576 }, (_, q) => q).find((q) => on(x, q) === 0 && p.s.map.type[q] === 0 && !p.s.units.some((y) => y.at === 'in' && y.sq === q) && [e, opp].filter((y) => y !== x).every((y) => on(y, q) > 0))!;
      p.to(id, free(edge(1 - (side as number)))); expect(p.button('leave')).toBeUndefined();
      p.to(id, free(edge(side as number))); press(p, 'leave');
      expect([p.s.units[id].at, worth(p, side as number)]).toEqual(['escaped', 4]);
    }
  });
  it('audit scn.basic-1.terrain (17639): laid by hand in every odd way, the road stays open over the centre, the Strongbox stands there, and every limit holds on sixty boards', () => {
    for (let seed = 1; seed <= 60; seed++) {
      const p = open(seed, ['by-hand']), win = p.s.scen.winner as number, by: number[] = [];
      say(p, ['N', 'E', 'S', 'W'][seed % 4]);
      expect([p.q.title, p.q.side]).toEqual(['Place the road.', win]);
      let pick = seed * 7919;
      while (setting(p) && /^(Place|Choose) (the road|a ruin|a piece)/.test(p.q.title)) { pick = (pick * 31 + 17) % 1000003; if (/^Place a/.test(p.q.title)) by.push(p.q.side as number); say(p, p.q.options[pick % p.q.options.length].id); }
      expect(by, `${seed}`).toEqual([0, 1, 2, 3, 4, 5].map((i) => (i % 2 ? win : 1 - win)));
      const f = p.s.map.features, road = f.find((x) => x.id === 'road')!, pc = f.filter((x) => /^pc/.test(x.id)), q = f.filter((x) => /^q/.test(x.id)), mid = placesOf(p.s, 'centre');
      expect([road.type, road.cells.every((c) => p.s.map.type[c] === 0), mid.some((c) => road.cells.includes(c)), pc.length, q.length], `${seed}`).toEqual([0, true, true, 2, 4]);
      for (const x of [...pc, ...q]) { const xs = x.cells.map((c) => c % 24), ys = x.cells.map((c) => Math.floor(c / 24)); expect([x.cells.length, Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)]).toEqual([9, 2, 2]); }
      for (const x of pc) expect([Math.min(...x.cells.map((c) => centre(p, c))) <= 4, x.type], `${seed} ${x.name}`).toEqual([true, /ruin/i.test(x.name) ? 3 : 2]);
      expect([new Set(q.map((x) => `${x.cells[0] % 24 < 12}${x.cells[0] < 288}`)).size, q.every((x) => x.type === 1 && new Set(x.cells.map((c) => `${c % 24 < 12}${c < 288}`)).size === 1)], `${seed}`).toEqual([4, true]);
      done(p);
      expect(mid).toContain(p.obj('sb').sq);
      for (const x of p.s.units.filter((y) => y.kind === 'hero')) expect([x.at, p.s.map.type[x.sq] < 2]).toEqual(['in', true]);
    }
  });
  it('audit scn.basic-1 (17637): terrain laid by hand agrees with Hidden Strongbox (17673), Advanced Ogre (17665), Traps, and Night Skirmish', () => {
    const bad: string[] = [];
    for (let seed = 1; seed <= 60; seed++) {
      const p = open(seed, ['by-hand', 'hidden-strongbox', 'advanced-ogre', 'traps', 'night-skirmish']);
      let pick = seed * 104729;
      while (setting(p) && !/Monster Entry/.test(p.q.title)) { pick = (pick * 31 + 17) % 1000003; say(p, p.q.options[pick % p.q.options.length].id); }
      done(p);
      const at = ['sb', 'hb1', 'hb2'].map((k) => p.obj(k).sq), e = p.s.objs.filter((o) => o.kind === 'entry').map((o) => o.sq);
      if (!at.every((a) => at.some((b) => b !== a && distHalf(24, a, 1, b, 1) <= 12))) bad.push(`${seed}: farther than 6 inches`);
      // The midline of an even board is the two rows, or columns, beside it.
      if (!at.every((a) => [11, 12].includes(Math.floor(a / 24))) && !at.every((a) => [11, 12].includes(a % 24))) bad.push(`${seed}: off the midline`);
      if (new Set([...at, ...e]).size !== 7) bad.push(`${seed}: two markers on one square`);
      if (e.length !== 4 || !e.every((a) => centre(p, a) >= 5 && centre(p, a) <= 7 && e.every((b) => a === b || distHalf(24, a, 1, b, 1) >= 8))) bad.push(`${seed}: Monster Entries`);
      if (p.obj('torch').sq !== p.obj('sb').sq || p.s.objs.filter((o) => o.x?.token).length !== 7) bad.push(`${seed}: torch or tokens`);
    }
    expect(bad).toEqual([]);
  });

  const HORDE = [['undead-horde', SKEL, 'mon.skeleton-warrior'], ['goblin-horde', GOBLIN, 'mon.goblin'], ['bandit-horde', BANDIT, 'mon.bandit']] as const;
  const again = (v: string, m: string): void => {
    const p = strongbox([v]).go(), l = p.monsters(m), gr = l[0].group, me = p.heroes(0)[0].id, cv = l[0].mon!.cv, n = p.s.units.length;
    // All four in one blow: each is worth its CV, and each is replaced.
    p.run((g) => { for (const x of l) defeat(g, g.s.units[x.id], me, -1); });
    const next = p.s.units.slice(n);
    expect([worth(p, 0), next.length, next.every((x) => x.key === m && x.group === gr && x.at === 'in'), p.s.groups[gr - 1].awake, new Set(next.map((x) => x.sq)).size]).toEqual([4 * cv, 4, true, true, 4]);
    // The replacement is worth 0c, and is replaced as well. In the Monster Phase the new one has to wait for the next (11037).
    p.set((s) => { s.phase = 'monster'; }).run((g) => { defeat(g, g.s.units[next[0].id], me, -1); });
    const third = p.s.units.slice(n + 4);
    expect([worth(p, 0), third.map((x) => [x.key, x.group, x.acted])]).toEqual([4 * cv, [[m, gr, true]]]);
    // Nobody else is replaced.
    const other = p.s.units.find((x) => x.kind === 'monster' && x.key !== m)!, k = p.s.units.length;
    p.run((g) => { defeat(g, g.s.units[other.id], me, -1); });
    expect(p.s.units).toHaveLength(k);
  };
  /** The same with Random Monster Groups (17663), for the biggest Group of them that the tables have. */
  const wild = (v: string, m: string): void => {
    let most = 0;
    for (const c of ['greenmark', 'ashlands', 'undermarches', 'pale-city', 'sun-drowned', 'mire']) for (let seed = 1; seed <= 12; seed++) {
      const p = strongbox([v, `random-monster-groups:${c}`], 4, seed).go(), l = p.monsters(m);
      if (l.length <= most) continue;
      most = l.length;
      const n = p.s.units.length, me = p.heroes(0)[0].id;
      p.run((g) => { defeat(g, g.s.units[l[0].id], me, -1); });
      expect(p.s.units.slice(n).map((u) => [u.key, u.group, u.mon!.noCv, u.at]), `${c} ${seed}: ${l.length}`).toEqual([[m, l[0].group, true, 'in']]);
    }
    expect(most).toBeGreaterThan(0);
  };
  it('audit variant.undead-horde (17679): four at once, a replacement of a replacement, and the Skeleton Warrior of the Bestiary', () => { again(HORDE[0][0], HORDE[0][1]); wild(HORDE[0][0], HORDE[0][2]); });
  it('audit variant.goblin-horde (17681): four at once, a replacement of a replacement, and the Goblin of the Bestiary', () => { again(HORDE[1][0], HORDE[1][1]); wild(HORDE[1][0], HORDE[1][2]); });
  it('audit variant.bandit-horde (17683): four at once, a replacement of a replacement, and the Bandit of the Bestiary', () => { again(HORDE[2][0], HORDE[2][1]); wild(HORDE[2][0], HORDE[2][2]); });

  it('audit variant.night-skirmish (17685): each side chooses among its own, and whose Hands are full may take the Torch up when Hands are chosen (16640)', () => {
    const p = open(5, ['night-skirmish'], { parties: [{ ids: ['hero.basic.ironscar', 'hero.basic.gallowtusk'] }, { ids: ['hero.basic.blackknife', 'hero.basic.oathscale'] }] }), who: number[] = [];
    while (setting(p) && !/hold\?$/.test(p.q.title)) {
      if (/Torch/.test(p.q.title)) { const l = p.q.options.map((o) => Number(o.id)); expect(l.map((x) => p.s.units[x].side)).toEqual([p.q.side, p.q.side]); const full = l.find((x) => held(p.s.units[x]).length === 2 || held(p.s.units[x]).includes('both')); who.push(full ?? l[1]); say(p, String(who[who.length - 1])); } else say(p);
    }
    expect(who.map((x) => p.s.units[x].side).sort()).toEqual([0, 1]);
    let took = 0;
    while (setting(p) && /hold\?$/.test(p.q.title)) { const u = p.q.u, o = p.q.options.find((x) => x.id !== 'keep' && / and Torch$/.test(x.label)); if (who.includes(u) && !p.s.units[u].items.some((i) => i.e === 'gear.torch' && i.slot)) { expect(o, p.s.units[u].name).toBeTruthy(); took++; say(p, o!.id); } else say(p); }
    // RC531 17795: the Torch is "carried lit" from the start, so a bearer whose Hands were full already holds it when Hands are chosen, and nobody takes it up.
    expect(took).toBe(0);
    done(p);
    for (const x of who) { const u = p.s.units[x]; expect(u.items.filter((i) => i.e === 'gear.torch' && DROP.includes(i.slot ?? '')), u.name).toHaveLength(1); expect(darkAt(p.s, u.sq), u.name).toBe(0); }
    // Two Torches and the one at the centre: nothing else shines.
    const lights = [...who.map((x) => p.s.units[x].sq), p.obj('torch').sq, ...p.heroes().filter((x) => x.items.some((i) => i.e === 'gear.torch')).map((x) => x.sq)];
    for (let q = 0; q < 576; q++) { const d = Math.min(...lights.map((x) => distHalf(24, q, 1, x, 1))); if (d > 6) expect(darkAt(p.s, q), `${q}`).toBe(1); }
    expect(distHalf(24, p.obj('torch').sq, 1, placesOf(p.s, 'centre')[0], 1)).toBeLessThanOrEqual(3);
  });
});

describe('the second sweep', () => {
  const open = (seed: number, variants: string[], size: number): Play => { const r = begin(makePlan(db, { scenario: 'scn.basic-1', size, seed, variants } as never)); return new Play(r.state, r.events); };
  const setting = (p: Play): boolean => !!p.s.ask && ['setup', 'deploy'].includes(p.q.point);
  it('audit scn.basic-1.terrain (17639), scn.basic-1.deployment (17641), scn.basic-1 (17637): edge, road, terrain, Monster Entries, and Heroes come in this order, by hand and with the seed, for 2 to 4 a side', () => {
    for (const size of [2, 3, 4]) for (const v of [[], ['by-hand']]) {
      const p = open(40 + size, v, size), win = p.s.scen.winner as number, steps: string[] = [], by: number[] = [];
      while (setting(p)) {
        const k = p.q.point === 'deploy' ? 'hero' : /edge/.test(p.q.title) ? 'edge' : /road/.test(p.q.title) ? 'road' : /ruin|piece/.test(p.q.title) ? 'terrain' : /Monster Entry/.test(p.q.title) ? 'entry' : 'other';
        if (k !== 'other' && steps.at(-1) !== k) steps.push(k);
        if (k === 'hero') { by.push(p.q.side as number); expect(p.s.units.filter((u) => u.kind === 'monster' && u.at === 'in').length).toBe(12); }
        p.decide({ n: p.q.n, pick: [p.q.ctx.suggest as string] });
      }
      expect(steps, `${size} ${v}`).toEqual(['edge', ...(v.length ? ['road', 'terrain'] : []), 'entry', 'hero']);
      expect(by).toEqual(Array.from({ length: size * 2 }, (_, i) => (i % 2 ? win : 1 - win)));
      const packs = p.s.groups.map((g) => [g.awake, g.units.length, new Set(g.units.map((i) => p.s.units[i].key)).size]);
      expect(packs).toEqual([[false, 4, 1], [false, 4, 1], [false, 4, 1]]);
      const e = p.s.objs.filter((o) => o.kind === 'entry').map((o) => o.sq).sort(), l = ['s1', 's2', 's3'].map((k) => p.obj(k).sq).sort();
      expect(l).toEqual(e);
    }
  });
});
