// The player's choices, driven as taps would drive them: over the invented session, then over the real engine.
import { beforeAll, describe, expect, it } from 'vitest';
import { engine } from '../../src/engine/index.ts';
import type { State } from '../../src/engine/types.ts';
import { setDb } from '../../src/ui/book.ts';
import { fakeSession, SCENES } from '../../src/ui/fake.ts';
import { localSession } from '../../src/ui/local.ts';
import { autoLuck, autoReact, ORDERS, say, type ReactOdds } from '../../src/ui/orders.ts';
import { Play } from '../../src/ui/play.ts';
import type { Session } from '../../src/ui/session.ts';
import { hurts } from '../../src/ui/stage.ts';
import { Table } from '../../src/ui/table.ts';
import { ready, table, type Table as Kit } from '../kit.ts';

beforeAll(async () => { setDb(await ready()); });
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
  it('says why a button does not work, in the words that came with it', () => {
    const p = seat(fakeSession('act')), b = p.buttons.value.find((x) => x.no)!;
    p.press(b);
    expect([p.said.value, p.button.value]).toEqual([b.no, null]);
  });
  it('opens every scene with something to decide', () => { for (const k in SCENES) { const s = fakeSession(k); expect(k === 'over' ? !!s.view.value.over : !!s.ask.value, k).toBe(true); } });
  it('opens the card of someone it cannot get to, and says so', () => { const p = seat(fakeSession('act')); p.unit(8); expect([p.shown.value, p.said.value]).toEqual([8, 'Forest Troll is 9" away. The range is 1".']); });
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
  it('says itself in plain words', () => { expect(say(ORDERS)).toBe('Ask about Reactions at 15% to be Knocked Out, or 5 damage on average. Ask about Luck when it matters.'); });
});
