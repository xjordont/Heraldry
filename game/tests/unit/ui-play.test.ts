// The player's choices, driven as taps would drive them: over the invented session, then over the real engine.
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { randomAnswer } from '../../src/ai/random.ts';
import { loadDb, type Db } from '../../src/data/load.ts';
import { distHalf } from '../../src/engine/geom.ts';
import { EXITS } from '../../src/engine/move.ts';
import { lit, newBattle, type Battle } from '../../src/game/battle.ts';
import { advice } from '../../src/engine/advice.ts';
import { viewFor } from '../../src/engine/view.ts';
import { exits } from '../../src/game/ground.ts';
import { makePlan, type Wish } from '../../src/game/plan.ts';
import { chance } from '../../src/game/rival.ts';
import { suggested } from '../../src/scenarios/index.ts';
import { engine } from '../../src/engine/index.ts';
import type { Ask, State } from '../../src/engine/types.ts';
import { setDb } from '../../src/ui/book.ts';
import { fakeSession, SCENES } from '../../src/ui/fake.ts';
import { localSession } from '../../src/ui/local.ts';
import { autoLuck, autoReact, idle, ORDERS, say, type ReactOdds } from '../../src/ui/orders.ts';
import { Play } from '../../src/ui/play.ts';
import type { Session } from '../../src/ui/session.ts';
import { hpOf, hurts } from '../../src/ui/stage.ts';
import { Table } from '../../src/ui/table.ts';
import { shareWords } from '../../src/ui/reckon.ts';
import { handled } from '../../src/ui/acts.ts';
import { addObj } from '../../src/scenarios/objects.ts';
import { heading } from '../../src/ui/log.ts';
import * as legal from '../../src/engine/legal.ts';
import { D } from '../../src/engine/data.ts';
import { itemName } from '../../src/setup/create.ts';
import { ready, table, type Table as Kit } from '../kit.ts';

let db: Db;
beforeAll(async () => { setDb(await ready()); db = await loadDb(); });
const wait = (ms = 0): Promise<void> => new Promise((ok) => { setTimeout(ok, ms); });
const seat = (s: Session): Play => { const p = new Play(s); p.arrive(s.ask.peek()); return p; };
const button = (p: Play, id: string): void => { const b = p.buttons.value.find((x) => x.id === id); if (!b) throw new Error(`No button ${id}: ${p.buttons.value.map((x) => x.id)}`); p.press(b); };
/** The real engine behind the same session that the lead will use. */
const real = (t: Kit): Session & { readonly state: State } => localSession(engine, { id: 't', title: 'Test', first: { state: t.s, events: [], next: t.s.ask }, others: (s, a) => engine.fallback(s, a), brief: () => ({ name: 'Test', rounds: 5, goals: [] }) });

describe('choices over the invented session', () => {
  it('moves by two taps on a square, and nudges between them', () => {
    const s = fakeSession('act'), p = seat(s), from = s.view.value.units[0].sq;
    p.square(from + 3);
    expect(p.plan.value).toMatchObject({ no: null, act: { k: 'move' } });
    p.nudge(1, 0);
    expect(p.to.value).toBe(from + 4);
    for (let i = 0; i < 12 && !p.said.value; i++) p.nudge(0, 1);
    expect(p.said.value).toBe('That square is out of reach.');
    p.square(from + 4);
    expect(s.view.value.units[0].sq).toBe(from + 4);
  });
  it('steps back one choice at a time, and leaves nothing chosen', () => {
    const p = seat(fakeSession('caster'));
    button(p, p.buttons.value.find((b) => b.label === 'Burning Hands')!.id);
    expect(p.need.value?.k).toBe('dir');
    p.turn();
    const d = p.part.value.dir;
    p.turn();
    expect(p.part.value.dir).not.toBe(d);
    expect(p.marks.value.area!.length).toBeGreaterThan(2);
    while (p.back());
    expect([p.button.value, p.sels.value, p.part.value]).toEqual([null, [], {}]);
  });
  it('marks one square on each side for a cone, and none once it faces somewhere', () => {
    const p = seat(fakeSession('caster'));
    button(p, p.buttons.value.find((b) => b.label === 'Burning Hands')!.id);
    const m = p.marks.value.squares!;
    expect(m.length).toBeGreaterThan(0);
    expect(m.length).toBeLessThanOrEqual(8);
    p.turn();
    expect(p.marks.value.squares).toBeUndefined();
  });
  it('says why a button does not work, in the words that came with it', () => {
    const p = seat(fakeSession('act')), b = p.buttons.value.find((x) => x.no)!;
    p.press(b);
    expect([p.said.value, p.button.value]).toEqual([b.no, null]);
  });
  it('opens every scene with something to decide', () => { for (const k in SCENES) { const s = fakeSession(k); expect(k === 'over' ? !!s.view.value.over : !!s.ask.value, k).toBe(true); } });
  it('opens the card of someone it cannot get to, and says so', () => { const p = seat(fakeSession('act')); p.unit(8); expect([p.shown.value, p.said.value]).toEqual([8, 'Forest Troll is 9" away. The range is 1".']); });
  it('names who, what, and whom when something is in the way, and what to do about it', () => {
    const s = fakeSession('act'), q = s.q; (s as { q: typeof q }).q = { ...q, actions: (u) => q.actions(u), targets: (u, b, x, o) => { const t = q.targets(u, b, x, o); return { ...t, units: t.units.map((y) => (y.u === 8 ? { ...y, no: 'Blocking Terrain is in the way.' } : y)) }; }, approach: () => null };
    const p = seat(s); p.unit(8);
    expect(p.said.value).toMatch(/^Ironscar cannot attack Forest Troll from here, nor after one Move\. \S.*: Blocking Terrain is in the way\. Move to where the way to them is clear, or choose another enemy\.$/);
  });
  it('walks up to someone out of reach, and attacks after the Move', () => {
    const s = fakeSession('act'), p = seat(s);
    s.submit({ n: s.ask.value!.n, act: { k: 'move', mode: 'walk', path: s.q.path(0, 'walk', s.view.value.units[0].sq - 2)!.path } });
    p.arrive(s.ask.value);
    p.unit(5);
    expect(p.far.value).toMatchObject({ u: 5, a: { ap: 2 } });
    expect(p.plan.value?.act.k).toBe('move');
    p.confirm();
    p.arrive(s.ask.value);
    expect(s.view.value.units[0].ap).toBe(0);
  });
});

describe('choices over the real engine', () => {
  const kit = (): Kit => table({ rows: ['............', '.A...W......', '............', '....X.......', '..B.........'], who: { A: { hero: 'hero.basic.ironscar' }, B: { hero: 'hero.basic.starcinder' }, W: { m: 'mon.dire-wolf', name: 'Dire Wolf 1' }, X: { m: 'mon.goblin', name: 'Goblin 1' } } });
  it('taps a far enemy: goes there and attacks', () => {
    const t = kit().start('A'), s = real(t), p = seat(s), w = t.id('W'), hp = t.u('W').hp;
    p.unit(w);
    expect(p.far.value).not.toBeNull();
    expect(p.plan.value?.no).toBeNull();
    p.confirm();
    p.arrive(s.ask.value);
    // A Total Miss is possible, but the attack must have been made: 2 AP are gone.
    expect(s.view.value.units[t.id('A')].ap).toBe(1);
    expect(s.view.value.units[w].hp).toBeLessThanOrEqual(hp);
  });
  it('undoes a Move, and never a roll', () => {
    const t = kit().start('A'), s = real(t), p = seat(s), a = t.id('A'), from = t.u('A').sq;
    p.square(from + 2); p.square(from + 2);
    expect(s.view.value.units[a].sq).toBe(from + 2);
    expect(s.canUndo.value).toBe(true);
    s.undo();
    expect(s.view.value.units[a]).toMatchObject({ sq: from, ap: 3 });
    p.arrive(s.ask.value);
    p.unit(t.id('W')); p.confirm(); p.arrive(s.ask.value);
    expect(s.canUndo.value).toBe(false);
  });
  it('offers for every button only answers that the engine takes', () => {
    for (const who of ['A', 'B']) {
      const t = kit().start(who), s = real(t), n = s.ask.value!;
      for (const b of s.q.actions(n.u)) {
        if (b.no) { expect(b.no.length).toBeGreaterThan(3); continue; }
        const p = seat(s);
        if (b.id === 'end' || !b.need.length) continue;
        p.press(b);
        for (let i = 0; i < 6 && p.need.value && p.button.value; i++) {
          const k = p.need.value, x = p.targets.value!;
          if (k.k === 'unit' && !p.part.value.u) { const u = x.units.find((y) => !y.no); if (!u) break; p.unit(u.u); } else if (k.k === 'object' && !p.part.value.o) { if (!x.objects.length) break; p.object(x.objects[0]); } else if (k.k === 'pick' || k.k === 'item') { const o = x.picks.find((y) => !y.no); if (!o) break; if (!p.filled.value) p.pickOne(o.id); } else if (k.k === 'path') { const q = [...p.reach.value!.cost.keys()].find((y) => p.reach.value!.cost[y] > 0); if (q === undefined) break; if (p.to.value < 0) p.square(q); } else if (!p.filled.value) { if (!x.squares.length) break; p.square(x.squares[0]); }
          if (p.more.value) p.confirm(); else break;
        }
        if (p.plan.value) expect([b.id, p.plan.value.no]).toEqual([b.id, null]);
      }
    }
  });
});

describe('a whole table without a board', () => {
  it('shows events, logs them, and takes the log back on undo', async () => {
    const s = fakeSession('act'), t = new Table(s);
    await wait(20);
    expect(t.play.ask.value?.point).toBe('act');
    const before = t.text(), from = s.view.value.units[0].sq;
    t.play.square(from + 2); t.play.square(from + 2);
    await wait(20);
    expect(t.text()).toContain('Ironscar moves');
    t.undo();
    await wait(20);
    expect(t.text()).toBe(before);
    expect(t.stage.shown.value.units[0].sq).toBe(from);
    t.destroy();
  });
  it('names what a Monster Phase did to each Hero', async () => {
    const s = fakeSession('act'), t = new Table(s);
    await wait(20);
    for (let i = 0; i < 30 && s.view.value.round === 2; i++) { const a = s.ask.value!; expect(t.decide(a.point === 'act' ? { n: a.n, act: a.ctx.end ? { k: 'end' } : { k: 'wait' } } : s.q.fallback(a))).toBeNull(); await wait(10); }
    await wait(60);
    expect(t.hurt.value.length).toBeGreaterThan(0);
    expect(t.hurt.value[0].text).toMatch(/attack/);
    t.destroy();
  });
  it('counts attacks, HP, and conditions', () => {
    const s = fakeSession('act').view.value;
    expect(hurts([{ t: 'attack', u: 5, tg: [0], src: 3 }, { t: 'hploss', u: 0, n: 5, was: 14, now: 9, src: 3 }, { t: 'cond', u: 0, c: 'prone', src: 3 }], s)).toMatchObject([{ u: 0, text: '1 attack, -5 HP, Prone', from: 0, to: 2 }]);
  });
});

describe('a real battle on the table', () => {
  const fight = (w: Wish): Battle => newBattle(makePlan(db, w), { db, id: 'b' });
  /** Answers for the player through the table, until `stop`. */
  async function run(b: Battle, t: Table, stop: () => boolean, seed = 7): Promise<void> {
    for (let i = 0; i < 6000 && !stop() && !b.view.peek().over; i++) {
      const a = b.ask.peek();
      if (!a) { await wait(); continue; }
      const own = suggested(a);
      expect(t.decide(own ? { n: a.n, pick: own } : randomAnswer(b.view.peek(), a, chance(seed, a.n)))).toBeNull();
      if (i % 20 === 0) await wait();
    }
    await wait(60);
  }
  /** The first of ours, moved to a square of the way out, with the question that lets them act. */
  function atTheEdge(): { s: Session & { readonly state: State }; u: number; sq: number } {
    const b = fight({ scenario: 'scn.basic-1', seed: 55, size: 2, variants: ['auto-setup'] });
    let st = b.state;
    for (let i = 0; i < 60 && !(st.ask?.point === 'act' && st.ask.side === 0); i++) st = engine.step(st, st.ask!.point === 'activate' ? { n: st.ask!.n, pick: [st.ask!.options.find((o) => o.id !== 'no' && !o.no)!.id] } : engine.fallback(st, st.ask!)).state;
    st = structuredClone(st);
    const u = st.ask!.u, cells = EXITS.of(st, st.units[u])!.cells, sq = cells.find((q) => !st.units.some((x) => x.at === 'in' && x.sq === q) && st.map.type[q] === 0)!;
    st.units[u].sq = sq; st.units[u].z = st.map.elev[sq];
    return { s: localSession(engine, { id: 't', title: 'Test', first: { state: st, events: [], next: st.ask }, others: (v, a) => engine.fallback(v, a), brief: () => ({ name: 'Test', rounds: 6, goals: [] }) }), u, sq };
  }
  it('lets a Hero leave the battlefield, after a word about it', () => {
    const { s, u, sq } = atTheEdge(), p = seat(s);
    button(p, 'leave');
    expect([p.to.value, p.leaving.value, p.plan.value?.no]).toEqual([sq, true, null]);
    expect(p.plan.value!.act).toMatchObject({ k: 'move', path: [], exit: expect.any(String) });
    expect(p.marks.value.squares).toContain(sq);
    p.confirm();
    expect(s.view.value.units[u].at).toBe('escaped');
  });
  it('offers to go on over the edge from a Move that ends there, and refuses other squares', () => {
    const { s, u, sq } = atTheEdge(), p = seat(s), w = s.view.value.map.w, reach = p.reach.value!, cells = EXITS.of(s.view.value, s.view.value.units[u])!.cells;
    const to = cells.find((q) => q !== sq && reach.cost[q] > 0 && s.q.targets(u, 'leave', [], []).squares.includes(q))!, inner = [...reach.cost.keys()].find((q) => reach.cost[q] > 0 && !cells.includes(q) && q % w > 1)!;
    p.square(to);
    expect(p.off.value?.id).toBe('leave');
    p.leaveHere();
    p.square(inner);
    expect(p.said.value).toMatch(/marked squares/);
    p.back();
    expect(p.to.value).toBe(to);
    p.confirm();
    expect(s.view.value.units[u].at).toBe('escaped');
  });
  it('goes on where it stood when another page comes between, with the whole log', async () => {
    const b = fight({ scenario: 'scn.learn-1', seed: 4 }), t = new Table(b);
    await run(b, t, () => b.ask.peek()?.point === 'act' && b.view.peek().round > 1);
    const text = t.text(), a = b.ask.peek();
    t.destroy();
    const again = new Table(b);
    await wait(30);
    expect(again.play.ask.value).toBe(a);
    expect(again.text()).toBe(text);
    expect(text.length).toBeGreaterThan(400);
    again.destroy();
  });
  it('knows who comes later, and stops for none of them (17679)', async () => {
    const bad = vi.spyOn(console, 'error').mockImplementation(() => {}), b = fight({ scenario: 'scn.basic-1', seed: 303, size: 4, variants: ['auto-setup', 'goblin-horde', 'undead-horde', 'bandit-horde'] }), t = new Table(b), n = b.view.peek().units.length;
    await run(b, t, () => b.view.peek().units.length > n + 2);
    expect(b.view.peek().units.length).toBeGreaterThan(n);
    expect(t.stage.shown.value.units.length).toBe(b.view.peek().units.length);
    expect(t.text()).not.toMatch(/Someone|undefined/);
    expect(bad.mock.calls).toEqual([]);
    bad.mockRestore(); t.destroy();
  }, 60_000);
  it('counts the most HP with what traits and gear add', () => {
    const b = fight({ scenario: 'scn.basic-1', seed: 5, size: 4, parties: [{ ids: ['hero.basic.ironscar', 'hero.basic.hearthbell', 'hero.basic.furrowroot', 'hero.basic.redhand'] }] }), s = b.view.peek();
    for (const u of s.units.filter((x) => x.side === 0)) expect([u.name, hpOf(s, u)]).toEqual([u.name, u.hp]);
  });
});

describe('one question where the rules ask two', () => {
  /** Plays on until a question with a path stands there, asked together with the yes or no before it. */
  const until = async (): Promise<{ b: Battle; p: Play }> => {
    for (let seed = 1; seed < 12; seed++) {
      const b = newBattle(makePlan(db, { scenario: 'scn.basic-1', seed, size: 4, variants: ['auto-setup'], parties: [{ ids: ['hero.basic.starcinder', 'hero.basic.gallowtusk', 'hero.basic.oathscale', 'hero.basic.ironscar'] }] }), { db, id: 'b' });
      for (let i = 0; i < 400 && !b.view.peek().over; i++) {
        const a = b.ask.peek();
        if (!a) { await wait(); continue; }
        const p = seat(b);
        // The one that leads toward somebody: its refusal names them.
        if (p.ahead.value && p.ask.value?.domain === 'path' && Number(p.ask.value.ctx.toward ?? -1) >= 0) return { b, p };
        const own = suggested(a);
        if (b.submit(own ? { n: a.n, pick: own } : randomAnswer(b.view.peek(), a, chance(seed, a.n), 0.2)) !== null) break;
      }
    }
    throw new Error('Nobody was asked for a path.');
  };
  it('marks only squares that the rule allows, says why another is not, and sends both answers', async () => {
    const { b, p } = await until(), a = p.ask.value!, max = Number(a.ctx.max), l = [...p.reach.value!.cost.entries()].filter(([, c]) => c > 0), w = b.view.peek().map.w, from = b.view.peek().units[a.u].sq;
    expect(a.title).toContain(p.ahead.value!.title);
    expect(a.options[0]).toEqual({ id: 'no', label: 'No' });
    expect(l.length).toBeGreaterThan(0);
    expect(Math.max(...l.map(([, c]) => c))).toBeLessThanOrEqual(max);
    // `max` counts half inches: two of them to a square.
    for (const [q] of l) expect(Math.max(Math.abs((q % w) - (from % w)), Math.abs(Math.floor(q / w) - Math.floor(from / w))) * 2).toBeLessThanOrEqual(max);
    const off = from % w > w / 2 ? from - 9 : from + 9;
    expect(p.square(off)).toBe(false);
    expect(p.said.value).toBe(`That square is not legal here. Choose a marked square, up to ${max / 2}" away and nearer to ${b.view.peek().units[Number(a.ctx.toward)].name}.`);
    p.square(l[0][0]);
    expect(p.path.value).not.toBeNull();
    p.confirm();
    expect(b.ask.peek()?.n).not.toBe(a.n);
    p.arrive(b.ask.peek());
    expect(b.view.peek().units[a.u].sq).toBe(l[0][0]);
  }, 60_000);
});

describe('whoever carries the prize', () => {
  it('sees where the way out is, and finds the button for it, with what is missing', () => {
    let st = newBattle(makePlan(db, { scenario: 'scn.learn-1', seed: 4 }), { db, id: 'b' }).state;
    for (let i = 0; i < 80 && !(st.ask?.point === 'act' && st.ask.side === 0); i++) { const own = suggested(st.ask!); st = engine.step(st, own ? { n: st.ask!.n, pick: own } : engine.fallback(st, st.ask!)).state; }
    st = structuredClone(st);
    const u = st.ask!.u, me = st.units[u], w = st.map.w, i = st.objs.findIndex((o) => o.name === 'Dispatch Satchel');
    // D-1097 (owner): only whoever carries the Satchel has a way out.
    expect(EXITS.of(st, me)).toBeNull();
    st.objs[i].held = u; me.carry = [i];
    const out = EXITS.of(st, me)!.cells, far = (q: number): number => Math.min(...out.map((c) => Math.max(Math.abs((c % w) - (q % w)), Math.abs(Math.floor(c / w) - Math.floor(q / w)))));
    me.sq = [...Array(w * st.map.h).keys()].filter((q) => !st.units.some((x) => x.at === 'in' && x.sq === q) && st.map.type[q] === 0).sort((a, b) => far(b) - far(a))[0];
    const now = { ...real({ s: st } as Kit) }, p = seat({ ...now, q: { ...now.q, exits: (id) => exits(st, id) } } as Session);
    expect(p.marks.value.exits?.[0]).toMatchObject({ label: 'The way out', cells: out });
    expect(p.buttons.value.find((x) => x.id === 'leave')?.no).toBe('The way out is too far for one Move.');
  });
});

describe('a thing on the ground', () => {
  it('is picked up by a tap on whoever lies on it, and says who keeps a Hero from it (16245, 16247)', () => {
    let st = newBattle(makePlan(db, { scenario: 'scn.learn-1', seed: 4 }), { db, id: 'b' }).state;
    for (let i = 0; i < 120 && !(st.ask?.point === 'act' && st.ask.side === 0); i++) { const own = suggested(st.ask!); st = engine.step(st, own ? { n: st.ask!.n, pick: own } : engine.fallback(st, st.ask!)).state; }
    st = structuredClone(st);
    const me = st.units[st.ask!.u], w = st.map.w, o = st.objs.find((x) => x.name === 'Dispatch Satchel')!, near = [...Array(w * st.map.h).keys()].filter((q) => st.map.type[q] === 0 && q !== o.sq && Math.max(Math.abs((q % w) - (o.sq % w)), Math.abs(Math.floor(q / w) - Math.floor(o.sq / w))) === 1);
    expect(near.length).toBeGreaterThan(1);
    const [foe, ...rest] = st.units.filter((x) => x.side !== me.side);
    for (const [k, x] of [foe, ...rest].entries()) { x.sq = k; if (x.hp > 0) x.at = 'in'; }
    me.sq = near[0]; foe.sq = o.sq; foe.hp = 0; foe.cond = [{ c: 'prone', by: -1 }] as never;
    const p = seat(real({ s: st } as Kit));
    p.square(o.sq);
    expect(p.plan.value).toMatchObject({ no: null, act: { k: 'interact' } });
    const up = structuredClone(st), him = up.units[foe.id];
    him.hp = 5; him.cond = []; him.sq = near[1];
    if (Math.max(Math.abs((near[0] % w) - (near[1] % w)), Math.abs(Math.floor(near[0] / w) - Math.floor(near[1] / w))) !== 1) throw new Error('The two squares do not touch');
    const q = seat(real({ s: up } as Kit));
    q.square(o.sq);
    expect(q.said.value).toBe(`Dispatch Satchel: Not while you are Engaged with ${him.name}.`);
  });
});

describe('standing orders', () => {
  const ask = { n: 7, side: 0, point: 'react', u: 0, title: 'Bite', options: [{ id: 'd', label: 'Dodge' }, { id: 'b', label: 'Block' }, { id: 'no', label: 'No Reaction' }], ctx: {} } as never;
  const odds = (ko: number, avg: number): ReactOdds => ({ u: 0, ko, avg, ap: 2, options: [{ id: 'd', ko: ko / 2, avg: avg / 2, ap: 1 }, { id: 'b', ko: 0, avg: avg / 3, ap: 1 }] });
  it('declines small things, asks about grave ones, and never guesses', () => {
    expect(autoReact(ORDERS.react, ask, odds(0, 2))).toEqual({ n: 7, pick: ['no'] });
    expect(autoReact(ORDERS.react, ask, odds(0.2, 2))).toBeNull();
    expect(autoReact(ORDERS.react, ask, null)).toBeNull();
    expect(autoReact({ mode: 'ask', ko: 0, dmg: 0 }, ask, odds(0, 0))).toBeNull();
  });
  it('acts for the player only when told to', () => {
    expect(autoReact({ mode: 'auto', ko: 0.1, dmg: 3, name: 'best' }, ask, odds(0.3, 6))).toEqual({ n: 7, pick: ['b'] });
    expect(autoReact({ mode: 'auto', ko: 0.1, dmg: 3, name: 'Dodge' }, ask, odds(0.3, 6))).toEqual({ n: 7, pick: ['d'] });
    expect(autoReact({ mode: 'auto', ko: 0.1, dmg: 3, name: 'Parry' }, ask, odds(0.3, 6))).toBeNull();
    expect(autoLuck({ mode: 'never' }, ask, null)).toEqual({ n: 7, pick: ['no'] });
    expect(autoLuck({ mode: 'useful' }, ask, { better: 0.6, matters: true })).toBeNull();
  });
  it('does not stop for a strike back that cannot do damage, whatever the orders say', () => {
    const q = { ...(ask as object), options: [{ id: 'r', label: 'Reflex Attack' }, { id: 'no', label: 'No Reaction' }] } as never, x = (idle?: true): ReactOdds => ({ u: -1, ko: 0, avg: 0, ap: 2, vague: true, options: [{ id: 'r', ko: 0, avg: 0, ap: 1, ...(idle ? { idle } : {}) }] });
    expect(autoReact({ mode: 'ask', ko: 0, dmg: 0 }, q, x(true))).toEqual({ n: 7, pick: ['no'] });
    expect(autoReact({ mode: 'ask', ko: 0, dmg: 0 }, q, x())).toBeNull();
    expect(idle(ask, odds(0.3, 6))).toBe(false);
  });
  it('says itself in plain words', () => { expect(say(ORDERS)).toBe('Ask about Reactions at 15% to be Knocked Out, or 5 damage on average. Ask about Luck when it matters.'); });
});

describe('what a question says about chances', () => {
  const board = (hp: number, x: object = {}): Kit => table({ rows: ['AM..', '....'], profile: 'basic', who: { A: { hero: 'hero.basic.blackknife', hp, luck: 1, ...x }, M: { m: 'mon.basic.ogre' } } } as never);
  const hit = (t: Kit, ...d: [number, number][]): Kit => { t.stop = true; t.dice(...d); t.run((g) => { const u = g.s.units[t.id('M')]; u.acting = true; g.push('attack', { u: u.id, w: u.weapons.length ? 0 : -1, ...(u.weapons.length ? {} : { nat: u.nat[0] }), how: 'melee', t: [t.id('A')] }); }); return t; };
  const to = (t: Kit, point: string, first?: string): Kit => { for (let i = 0; i < 6 && t.ask!.point !== point; i++) t.answer((first && t.ask!.options.find((o) => o.id.includes(first))?.id) || 'no'); return t; };
  it('a new damage roll counts a Dodge that has been declared (4.5)', () => {
    const bare = to(hit(board(8), [12, 9]), 'luck'), dodge = to(hit(board(8), [12, 9]), 'luck', 'dodge'), of = (t: Kit) => advice.luck(viewFor(t.s, 0), t.ask!)!;
    expect(bare.ask!.ctx.k).toBe('damage'); expect(dodge.ask!.ctx.k).toBe('damage');
    // DEX +3 against 12: a 9 or more turns the blow aside, so a fall is only 0.4 times as likely, with either roll.
    expect(1 - of(dodge).face!.saves).toBeCloseTo((1 - of(bare).face!.saves) * 0.4, 6);
    expect(of(dodge).face!.ko).toBeCloseTo(of(bare).face!.ko * 0.4, 6);
  });
  it('a Parry says what its dice can do besides turning the blow aside (1689 to 1700)', () => {
    const t = to(hit(board(8, { hero: 'hero.basic.ironscar' }), [12, 9]), 'react'), o = advice.react(viewFor(t.s, 0), t.ask!)!.options.find((x) => x.id.includes('parry'))!;
    expect(o.note).toBe('A roll of a natural 1 fails, and the attack then ignores all AV. A success with a natural 6 strikes back for the whole parry total.');
  });
  it('a failed Jump or Climb is Prone and the end of the Move, and not nothing (1395, 1405)', () => {
    for (const [kind, where] of [['jump', 'before the gap, or before the landing point'], ['climb', 'at the foot of the climb']] as const) {
      const t = board(8); t.stop = true; t.dice([20, 2]);
      t.run((g) => g.push('check', { u: t.id('A'), ab: 'DEX', kind, why: kind === 'jump' ? 'Jump' : 'Climb', ent: `act.${kind}`, against: kind, e: { n: 1 } }));
      expect(t.ask!.point).toBe('luck');
      expect(advice.luck(viewFor(t.s, 0), t.ask!)!.stake).toBe(`Failing means that A falls Prone ${where}, and the Move ends there. Melee attacks against them have Advantage, they can neither Block nor Parry, and to Stand costs 1 AP.`);
    }
  });
  it('a Move and then an attack says what the attack itself would say: a second one has Disadvantage', () => {
    const t = table({ rows: ['AM...N', '......'], profile: 'basic', who: { A: { hero: 'hero.basic.ironscar' }, M: { m: 'mon.basic.ogre' }, N: { m: 'mon.basic.bandit' } } } as never).start('A');
    t.set((s) => { s.units[t.id('A')].chain = 1; s.units[t.id('A')].ap = 2; s.units[t.id('M')].sq = t.sq(0, 1); });
    const x = advice.approach(viewFor(t.s, 0), t.id('A'), t.id('N'));
    expect(x?.notes ?? []).toContain('Multiple Attacks: Disadvantage.');
  });
  it('less damage means less damage, however little is needed', () => {
    // At 1 HP any blow is the end, and yet most rolls are lower than an 11.
    const l = advice.luck(viewFor(to(hit(board(1), [12, 11]), 'luck').s, 0), to(hit(board(1), [12, 11]), 'luck').ask!)!;
    expect(l.better).toBeLessThan(0.2); expect(l.other!).toBeGreaterThan(0.75);
  });
  it('at 0 HP the chance is that of any damage at all, which removes them in Basic Mode (16570)', () => {
    const t = to(hit(board(0, { cond: { knockedOut: true, prone: true } }), [12, 5], [12, 4]), 'luck'), l = advice.luck(viewFor(t.s, 0), t.ask!)!;
    expect(l.face!.ko).toBeCloseTo(1, 6); expect(1 - l.face!.saves).toBeGreaterThan(0.8); expect(l.matters).toBe(true);
  });
  it('an ability that only sets off an attack shows the chances of that attack (Spiteful Hex, 8013)', () => {
    let seen: ReturnType<typeof advice.react> = null, q: Ask | null = null;
    for (let seed = 1; seed < 60 && !seen; seed++) {
      const b = newBattle(makePlan(db, { scenario: 'scn.greenmark-1', mode: 'pve', size: 3, seed: 13 }), { db, id: 'b' });
      for (let i = 0; i < 500 && !b.view.peek().over && !seen; i++) {
        const a = b.ask.peek(); if (!a) break;
        if (a.point === 'react') { const x = advice.react(b.view.peek(), a); if (x?.follows) { seen = x; q = a; break; } }
        const own = suggested(a); if (b.submit(own ? { n: a.n, pick: own } : randomAnswer(b.view.peek(), a, chance(seed, a.n), 0.2)) !== null) break;
      }
    }
    expect(seen).toMatchObject({ follows: 'Hex Bolt', vague: true });
    expect(seen!.avg).toBeGreaterThan(1);
    const d = seen!.options.find((o) => o.id.includes('dodge'))!;
    expect(d.avg).toBeCloseTo(seen!.avg * (1 - d.works!), 6); expect(d.ko).toBeCloseTo(seen!.ko * (1 - d.works!), 6); expect(q!.side).toBe(0);
  }, 120_000);
});
describe('an edge to start from', () => {
  it('is a whole zone on the map, and a tap anywhere in it chooses it', async () => {
    for (let seed = 1; seed < 9; seed++) { const b = newBattle(makePlan(db, { scenario: 'scn.basic-1', seed, size: 2, variants: [] }), { db, id: 'b' });
    for (let i = 0; i < 60; i++) {
      const a = b.ask.peek(); if (!a) { await wait(); continue; }
      if (a.point === 'deploy' || a.point === 'act') break;
      if (/^Choose your deployment edge/.test(a.title)) {
        const p = seat(b), o = a.options[0], z = b.view.peek().map.zones[o.id];
        expect(z.length).toBeGreaterThan(20);
        expect(p.marks.value.squares).toBeUndefined();
        expect(p.marks.value.deploy!.both!.length).toBeGreaterThan(z.length);
        expect(p.square(z.find((q) => a.options.filter((x) => b.view.peek().map.zones[x.id].includes(q)).length === 1)!)).toBe(true);
        expect(p.chosen.value).toEqual([o.id]);
        expect(p.marks.value.deploy).toEqual({ yours: z });
        return;
      }
      if (b.submit(randomAnswer(b.view.peek(), a, chance(seed, a.n), 0.2)) !== null) break;
    } }
    throw new Error('Nobody was asked for an edge.');
  });
});
describe('what the interface says no to', () => {
  it('says how far an illegal square is, and what stands on it', () => {
    const p = seat(fakeSession('caster')), b = p.buttons.value.find((x) => x.need.some((n) => n.k === 'area' || n.k === 'square') && !x.no);
    if (!b) return;
    p.press(b); const t = p.targets.value!, w = p.view.map.w, far = [0, w - 1, w * (p.view.map.h - 1), w * p.view.map.h - 1].find((q) => !t.squares.includes(q));
    if (far === undefined) return;
    expect(p.square(far)).toBe(false); expect(p.said.value).toMatch(/out of range|Blocking Terrain|cannot be chosen/);
    // A diagonal counts 1 and a half (2.6), so a square is never called nearer than the engine measures it.
    const u = p.view.units[p.ask.value!.u], n = /it is ([\d.]+)" away/.exec(p.said.value ?? '')?.[1];
    if (n) expect(Number(n) * 2).toBe(distHalf(w, u.sq, u.sz, far, 1));
  });
  it('gives the Torch to a Hero with a free Hand (17665)', () => {
    const a = { options: [{ id: '1', label: 'Edric (no free Hand: the Torch starts stowed and unlit)' }, { id: '2', label: 'Mara' }] } as Ask;
    expect([lit(a, ['1']), lit(a, ['2']), lit({ ...a, options: [a.options[0]] }, ['1'])]).toEqual([['2'], ['2'], ['1']]);
  });
});

describe('questions that buy nothing', () => {
  it('says what a Sorcery costs when its Check fails, and asks by itself only where that is much (5241, 5300)', () => {
    const at = (hp: number, side: 0 | 1): { stake?: string; matters: boolean; auto: unknown } => {
      const t = table({ rows: ['A.B.', '....'], who: { A: { hero: 'hero.basic.blackknife', name: 'Wren', hp, luck: side ? 0 : 1, side, rec: { powers: ['pow.sorcery.ember-pulse'], nrgMax: 9, cls: 'cls.sorcerer' }, nrg: 9 }, B: { hero: 'hero.basic.ironscar', side: side ? 0 : 1, luck: side ? 1 : 0 } } } as never);
      t.stop = true; t.dice([20, side ? 14 : 5]); t.run((g) => { g.push('cast', { u: t.id('A'), p: 'pow.sorcery.ember-pulse', sel: [{ u: [t.id('B')] }] }); });
      for (let i = 0; i < 6 && t.ask!.point !== 'luck'; i++) t.answer('no');
      const o = advice.luck(viewFor(t.s, t.ask!.side), t.ask!)!; return { stake: o.stake, matters: o.matters, auto: autoLuck(ORDERS.luck, t.ask!, o) };
    };
    const own = at(20, 0), low = at(1, 0);
    expect(own.stake).toMatch(/^Ember Pulse takes effect in any case\. Failing means a Blood Price of \d+ HP for Wren, who has 20 HP\.$/); expect(own.matters).toBe(false); expect(own.auto).toMatchObject({ pick: ['no'] });
    expect(low.matters).toBe(true);
  });
  it('asks nobody who acts first once no rival is left', () => {
    const s = fakeSession('first'), v = s.view.peek(), t = new Table({ ...s, view: { ...s.view, value: v, peek: () => ({ ...v, units: v.units.map((u) => (u.side === 1 ? { ...u, at: 'escaped' as const } : u)) }) } } as never);
    const u = new Table(s); expect([u.lone.value, t.lone.value]).toEqual([false, true]); u.destroy(); t.destroy();
  });
});

describe('a Power with several damage instances (5513)', () => {
  const mage = (power: string) => ({ hero: 'hero.basic.graveglass', nrg: 9, rec: { powers: [power] } }), foe = { hero: 'hero.basic.ironscar', side: 1, luck: 0 };
  const salvo = (rows: string[], who: string[]): { t: Kit; s: ReturnType<typeof real>; p: Play; id: (n: string) => number } => {
    const t = table({ rows, who: { A: mage('pow.arcane.arcane-salvo'), ...Object.fromEntries(who.map((x) => [x, foe])) } } as never).start('A'), s = real(t), p = seat(s);
    button(p, p.buttons.value.find((b) => /arcane-salvo/.test(b.id))!.id);
    return { t, s, p, id: (n) => t.u(n).id };
  };
  it('says after each tap who has been named, and how many there have to be', () => {
    const { p, id } = salvo(['A...B...', '....C...'], ['B', 'C']);
    expect(p.tally.value).toEqual({ who: [], of: 3, twice: true });
    p.unit(id('B')); expect(p.tally.value).toEqual({ who: [id('B')], of: 3, twice: true });
    p.unit(id('B')); expect(p.tally.value!.who).toEqual([id('B'), id('B')]); expect(p.plan.value).toBeNull();
    p.unit(id('C')); expect(p.tally.value!.who).toEqual([id('B'), id('B'), id('C')]); expect(p.plan.value?.no).toBeNull();
  });
  it('takes one name away with each step back, and then the Power itself', () => {
    const { p, id } = salvo(['A...B...', '....C...'], ['B', 'C']);
    for (const x of ['B', 'C', 'B']) p.unit(id(x));
    for (const n of [2, 1, 0]) { expect(p.back()).toBe(true); expect(p.tally.value!.who.length).toBe(n); }
    p.back(); expect(p.button.value).toBeNull();
  });
  it('counts four of them once it is Empowered', () => {
    const { p, id } = salvo(['A...B...', '....C...'], ['B', 'C']); p.option('emp:0'); expect(p.tally.value!.of).toBe(4);
    for (const x of ['B', 'C', 'B']) p.unit(id(x)); expect(p.plan.value).toBeNull(); p.unit(id('C')); expect(p.plan.value?.no).toBeNull();
  });
  it('has no count for a Power with one target', () => {
    const t = table({ rows: ['A...B...'], who: { A: mage('pow.arcane.arcane-bolt'), B: foe } } as never).start('A'), p = seat(real(t));
    button(p, p.buttons.value.find((b) => /arcane-bolt/.test(b.id))!.id); expect(p.tally.value).toBeNull();
  });
  it('shares the points out in few and short answers, and keeps every way at hand', () => {
    const ways = (names: string[], n: number): Ask['options'] => { const l: Ask['options'] = []; for (let a = n; a >= 0; a--) for (let b = n - a; b >= 0; b--) l.push({ id: `${a},${b},${n - a - b}`, label: [a, b, n - a - b].map((k, i) => `${names[i]} +${k}`).join(', ') }); return l; };
    const ask = (names: string[], n: number): Ask => ({ n: 1, side: 0, point: 'pick', u: 0, title: `Arcane Salvo: share out ${n}`, options: ways(names, n), ctx: {} }) as unknown as Ask;
    const one = shareWords(ask(['Redhand', 'Redhand', 'Redhand'], 6))!; expect([one.n, one.of, one.all.length, one.l.length]).toEqual([6, 3, 28, 7]);
    expect(one.l.map((o) => o.label)).toContain('Redhand +3, +2, +1'); expect(one.l.map((o) => o.label)).not.toContain('Redhand +1, +2, +3'); expect(one.all.map((o) => o.label)).toContain('Redhand +1, +2, +3');
    // Three enemies: every way is another one.
    expect(shareWords(ask(['A 1', 'B', 'C'], 2))!.l.length).toBe(6); expect(shareWords(ask(['Skeleton Warrior 4', 'Bandit', 'Skeleton Warrior 4'], 1))!.l.map((o) => o.label)).toEqual(['Skeleton Warrior 4 +1, Bandit +0, Skeleton Warrior 4 +0', 'Skeleton Warrior 4 +0, Bandit +1, Skeleton Warrior 4 +0']);
    expect(heading(ask(['A', 'A', 'A'], 6), {} as State)).toBe('Arcane Salvo: share out 6 points'); expect(shareWords({ ...ask(['A', 'A', 'A'], 6), title: 'Another question' })).toBeNull();
  });
});

describe('undo', () => {
  it('goes past an answer that the settings gave, for that question would only answer itself again', () => {
    const s = real(table({ rows: ['A......B'], who: { A: {}, B: { side: 1 } } } as never).start('A')), a = s.ask.peek()!, was = s.view.peek().turnNo;
    expect(s.submit(engine.fallback(s.state, a), true)).toBeNull();
    expect(s.canUndo.value).toBe(false);
    expect(s.view.peek().turnNo).toBeGreaterThan(was);
  });
  it('changes something whenever it can be pressed, and says why when it cannot', async () => {
    let undone = 0, refused = 0; const tried = new Set<string>();
    for (const seed of [5, 9]) {
      const b = newBattle(makePlan(db, { seed, scenario: 'scn.basic-1', size: 2, variants: ['auto-setup'] }), { db, id: `u${seed}`, rival: { decide: async (v, a) => engine.fallback(v, a) } }), t = new Table(b);
      for (let i = 0; i < 400 && b.view.peek().round < 3 && !b.view.peek().over; i++) {
        t.stage.skip(); await wait(1);
        const a = t.play.ask.peek(); if (!a || t.stage.playing.peek() || b.ask.peek() !== a) continue;
        if (b.canUndo.peek() && !tried.has(`${seed},${a.n}`)) { tried.add(`${seed},${a.n}`); const n = b.moves.length, q = a.n; t.undo(); for (let k = 0; k < 6; k++) { t.stage.skip(); await wait(1); } expect([b.moves.length < n, t.play.ask.peek()?.n === q], a.title).toEqual([true, false]); undone++; }
        else if (!b.canUndo.peek() && a.point === 'act') { t.undo(); expect(t.play.said.peek()).toMatch(/to undo/); t.play.said.value = null; refused++; }
        const now = b.ask.peek(); if (now && t.play.ask.peek()?.n === now.n) t.decide(randomAnswer(b.view.peek(), now, chance(seed, now.n)));
      }
      t.destroy();
    }
    expect(undone).toBeGreaterThan(2); expect(refused).toBeGreaterThan(2);
  }, 60_000);
});
describe('Mage Hand', () => {
  const HAND = 'pow.arcane.mage-hand', mage = (power: string) => ({ hero: 'hero.basic.graveglass', nrg: 9, rec: { powers: [power] } }), offers = (put: (g: Parameters<typeof addObj>[0], sq: number) => void): { p: Play; s: Session } => { const t = table({ rows: ['A.......'], who: { A: mage(HAND) } } as never); t.run((g) => put(g, t.sq(3, 0))); const s = real(t.start('A')), p = seat(s); p.press(p.buttons.value.find((b) => /mage-hand/.test(b.id))!); return { p, s }; };
  it('does not offer a marker that only shows a place, such as a Monster Entry', () => {
    const { p } = offers((g, at) => { addObj(g, { at, kind: 'entry', name: 'Monster Entry', x: { pass: true } }); });
    expect(p.targets.value?.objects ?? []).toEqual([]); expect(p.said.value ?? p.buttons.value.find((b) => /mage-hand/.test(b.id))!.no).toBeTruthy();
  });
  it('says what it would do to the thing that is chosen', () => {
    const { p, s } = offers((g, at) => { addObj(g, { at, kind: 'loot', name: 'Crate', key: 'crate', carry: true }); });
    expect(p.part.value.o).toEqual([0]); expect(handled(s.view.peek(), HAND, 0)).toMatch(/lifts the Crate, and sets it down/);
    const t = offers((g, at) => { addObj(g, { at, kind: 'loot', name: 'Satchel', key: 'sat', carry: true, cv: '4' }); });
    expect(handled(t.s.view.peek(), HAND, 0)).toMatch(/^Nothing would happen: the Satchel is an objective/); expect(handled(t.s.view.peek(), 'pow.arcane.ice-ray', 0)).toBeNull();
  });
});
describe('the end of a Monster Phase', () => {
  const s = fakeSession('act').view.value, blow = { t: 'attack', u: 5, tg: [0], src: 3 }, loss = { t: 'hploss', u: 0, n: 9, was: 9, now: 0, src: 3 }, all = [blow, loss, { t: 'cond', u: 0, c: 'slowed' }, { t: 'ko', u: 0 }, { t: 'cond', u: 0, c: 'prone' }];
  it('puts a death first and leaves out the states that no longer matter', () => {
    const [h] = hurts([...all, { t: 'death', u: 0 }] as never, { ...s, rules: { ...s.rules, wounds: true } }); expect(h).toMatchObject({ end: 'dies', text: '1 attack, -9 HP' });
    expect(hurts([...all, { t: 'death', u: 0 }] as never, { ...s, rules: { ...s.rules, wounds: false } })[0].end).toBe('is removed from the game');
  });
  it('says Knocked Out before the rest, and not Prone as well', () => { const [h] = hurts(all as never, s); expect(h.end).toBeUndefined(); expect(h.text).toBe('1 attack, -9 HP, Knocked Out, Slowed'); });
});

describe('an item has one name', () => {
  it('and its qualities belong to it in battle as well as in Town', () => {
    let seen = 0;
    for (let seed = 1; seed < 40; seed++) {
      const s = newBattle(makePlan(db, { seed, scenario: 'scn.greenmark-1', mode: 'pvpve', size: 4, level: 5 }), { db, id: `names${seed}` }).state;
      for (const u of s.units) for (const it of u.items) {
        if (!it.qual?.length || !it.slot || !/^(main|off|both)$/.test(it.slot)) continue;
        const name = itemName(db, it), i = u.items.indexOf(it), w = u.weapons.findIndex((x) => x.i === i); expect(name).toMatch(/ /); seen++;
        expect(legal.targets(s, u.id, 'drop').picks.find((p) => p.id === String(i))?.label).toBe(name);
        if (w >= 0) expect(legal.attackWays(s, u).filter((x) => x.d.w === w && x.d.w2 === undefined).map((x) => x.label.replace(' (thrown)', ''))).toContain(name);
      }
    }
    expect(seen).toBeGreaterThan(20);
  });
  it('also a shield and armour, wherever a rule speaks of them', () => {
    expect(D.shield({ e: 'shd.heater-shield', q: 1, qual: ['qual.a.adamantine'] } as never)!.name).toBe('Adamantine Heater Shield');
    expect(D.armour({ e: 'arm.mail-shirt', q: 1 } as never)!.name).toBe('Mail Shirt');
  });
});
