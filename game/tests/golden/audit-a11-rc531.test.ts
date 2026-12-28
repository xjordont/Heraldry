// RC531 second audit of A.11 (16513 to 16654): the positions, adjacency, initiative, and AP that tests/golden/worked-example.test.ts
// does not assert, on the same board and with the same printed rolls. The harness below is a copy of that file's.
//
// The example is told in inches on an open table. On 1" squares the positions stand on the nearest legal squares (16534). RC531 puts
// Dire Wolves 1, 2, and 4 within 2" of the Satchel to its south, east, and north, and Dire Wolf 3 within 2" west of the ruin (16529 to 16532).
// No 1" board keeps that and also lets Edric pick up the Satchel unengaged (16355) on the ruin's east side and Varek engage Edric
// with two Moves: Varek falls 1" short. So the Satchel lies at the north end of the ruin's west face, Edric (on the centre line's west square)
// comes up the west side, and every printed roll, HP, and AP holds. What differs from the text: Wolf 3 is not behind the ruin from Edric's
// approach (16531); Wolf 2 ends adjacent to Edric but not to Wolf 1 in Round 1 (16582), and to Varek but not to Wolf 1 in Round 2 (16642),
// though Pack Tactics still applies both times; and Dire Wolves 3 and 4 are held still, because open squares remain beside Edric (16534, 16584, 16586, 16644, 16646).
import { beforeAll, describe, expect, it } from 'vitest';
import { board, legal, ready } from '../kit.ts';
import { cloneState } from '../../src/engine/clone.ts';
import { newGame, step } from '../../src/engine/index.ts';
import { touch } from '../../src/engine/query.ts';
import { printed } from '../../src/setup/heroes.ts';
import type { Db } from '../../src/data/load.ts';
import type { ActionDecl, Ask, Decision, Ev, MapData, ScriptRoll, State, Unit } from '../../src/engine/types.ts';

let db: Db;
beforeAll(async () => { db = await ready('learn-1', 'monsters-basic'); });
const W = 24, sq = (x: number, y: number): number => y * W + x;

function map(): MapData {
  const rows = Array.from({ length: 24 }, () => '.'.repeat(24).split(''));
  for (let y = 11; y < 14; y++) for (let x = 11; x < 14; x++) rows[y][x] = '#';
  const m = board(rows.map((r) => r.join(''))), all = Array.from({ length: W * W }, (_, i) => i);
  m.marks = { sat: [sq(10, 11)], chest: [sq(17, 12)], w1: [sq(10, 13)], w2: [sq(11, 10)], w3: [sq(10, 14)], w4: [sq(10, 9)] };
  m.zones = { A: all.filter((q) => q >= 20 * W), B: all.filter((q) => q < 4 * W), x: all.filter((q) => { const x = q % W, y = (q / W) | 0; return !x || !y || x === 23 || y === 23; }) };
  return m;
}

class Play {
  s: State;
  ev: Ev[] = [];
  constructor(script: [number, number][]) {
    const team = (side: 0 | 1, name: string, ...ids: string[]) => ({ side, name, leader: 0, heroes: ids.map((x) => {
      const r = printed(db, `hero.learn.${x}`);
      // 16426: Varek holds the Battleaxe in one hand and a Javelin in the other.
      if (x === 'varek') for (const i of r.items) { if (i.e === 'wpn.battleaxe') i.slot = 'main'; if (i.e === 'wpn.javelin') i.slot = 'off'; }
      return r;
    }) });
    const r = newGame({ seed: 1, mode: 'pvpve', profile: 'learn', scenario: 'scn.learn-1', size: 2, script: script.map(([d, x]): ScriptRoll => ({ d, r: x })) } as never, { map: map(), parties: [team(0, 'Road Wardens', 'edric', 'mara'), team(1, 'Black Briar Raiders', 'varek', 'senna')] } as never);
    this.s = r.state; this.ev = r.events;
  }
  get q(): Ask { if (!this.s.ask) throw new Error('Nothing is asked'); return this.s.ask; }
  u(name: string): Unit { return this.s.units.find((x) => x.name === name || x.name.startsWith(`${name},`) || x.name.startsWith(`${name} `))!; }
  decide(d: Decision): this { const r = step(this.s, d); this.s = r.state; this.ev.push(...r.events); return this; }
  /** Answers by id, label, or square. */
  pick(what: string | number): this {
    const q = this.q, o = q.options.find((x) => (typeof what === 'number' ? x.sq === what || x.id === String(what) : x.id === what || x.label.toLowerCase().includes(what.toLowerCase())));
    if (!o) throw new Error(`"${what}" is not among ${JSON.stringify(q.options.map((x) => [x.id, x.label]))} of "${q.title}"`);
    return this.decide({ n: q.n, pick: [o.id] });
  }
  act(a: ActionDecl): this { return this.decide({ n: this.q.n, act: a }); }
  press(button: string, ...on: (string | number)[]): this { return this.act(legal.declare(this.s, this.q.u, button, on.map((x) => (typeof x === 'string' ? { u: [this.u(x).id] } : { sq: [x] })))); }
  move(x: number, y: number): this { const p = legal.path(this.s, this.q.u, 'walk', sq(x, y), []); if (!p) throw new Error(`No legal move to ${x}, ${y}`); return this.act({ k: 'move', mode: 'walk', path: p.path }); }
  end(): this { return this.act({ k: 'end' }); }
  /** Ends this combatant's activation, unless it has ended on its own because no AP was left. */
  done(who: string): this { return this.s.ask?.point === 'act' && this.q.u === this.u(who).id ? this.end() : this; }
  /** Declines every Reaction until an action or an activation is asked for. */
  calm(): this { for (let i = 0; i < 20 && this.s.ask && this.q.point === 'react'; i++) this.decide(legal.fallback(this.s, this.q)); return this; }
  get left(): number { return this.s.opts.script!.length - this.s.scriptAt; }
}

/** Everything the example rolls, in the order of the text. */
const SETUP: [number, number][] = [[20, 15], [20, 4]];
const ROUND1: [number, number][] = [
  [20, 13], [20, 10],
  [8, 6], [8, 4], // Varek hits Edric for 9, AD 4
  [6, 4], // Mara hits Dire Wolf 3 for 7
  [6, 5], [20, 11], // Senna shoots at Mara, who dodges
  [8, 5], [8, 3], [20, 9], // Dire Wolf 1
  [8, 4], [8, 7], [8, 5], [20, 6], // Dire Wolf 2 with Pack Tactics
];
const ROUND2: [number, number][] = [
  [20, 8], [20, 15],
  [8, 4], [8, 5], [8, 6], // Varek against the Prone Edric
  [8, 4], [8, 3], // Varek again: Advantage and Disadvantage cancel
  [6, 4], [3, 2], // Senna shoots at Mara
  [4, 4], [4, 2], [2, 1], // Mara's Reflex Attack
  [8, 6], [20, 7], [6, 4], [20, 5], // Dire Wolf 1 bites Varek
  [8, 3], [8, 8], [8, 2], [20, 16], // Dire Wolf 2: a Critical Hit
];
const line = (p: Play, n: string): [number, number] => [p.u(n).hp, p.u(n).ap];

function opening(...rolls: [number, number][]): Play {
  const p = new Play([...SETUP, ...rolls]);
  // Party A has won the Setup Roll-off, and takes the south short edge.
  while (p.q.point !== 'deploy' && p.q.point !== 'initiative.order') p.pick(p.q.options.find((o) => /south/i.test(o.label))?.label ?? p.q.options[0].id);
  const at: Record<string, number> = { Edric: sq(11, 20), Mara: sq(18, 20), Varek: sq(12, 3), Senna: sq(18, 3) };
  for (let i = 0; i < 12 && p.q.point !== 'initiative.order'; i++) {
    const q = p.q, who = Object.keys(at).find((n) => q.u >= 0 && p.u(n).id === q.u);
    if (who) p.pick(at[who]); else p.decide(legal.fallback(p.s, q));
  }
  return p;
}
/** Dire Wolves 3 and 4 find no way to anyone (16584, 16586, 16644, and 16646). */
function held(p: Play): Play {
  p.s = cloneState(p.s);
  for (const u of p.s.units.filter((x) => x.kind === 'monster').slice(2)) u.spd = 0;
  touch(p.s);
  return p;
}
const wolf = (p: Play, n: number): Unit => p.s.units.filter((x) => x.kind === 'monster')[n - 1];
const choose = (p: Play, who: string): Play => (p.q.point === 'activate' ? p.pick(String(p.u(who).id)) : p);

function round1(p: Play): Play {
  held(p);
  p.pick('Road Wardens');
  choose(p, 'Edric').move(9, 16).calm().move(9, 11).calm();
  p.press(legal.actions(p.s, p.q.u).find((b) => b.id.startsWith('interact:'))!.id).calm();
  p.done('Edric');
  choose(p, 'Varek').move(10, 7).calm().move(8, 11).calm().press('attack:0', 'Edric').calm();
  p.done('Varek');
  choose(p, 'Mara').move(14, 17).calm();
  p.act(legal.declare(p.s, p.q.u, 'attack:0', [{ u: [wolf(p, 3).id] }])).calm();
  p.end();
  choose(p, 'Senna').move(20, 8).calm().press('attack:0', 'Mara');
  return p;
}


const at = (u: Unit): [number, number] => [u.sq % W, (u.sq / W) | 0];
const beside = (a: Unit, b: Unit): boolean => Math.max(Math.abs(a.sq % W - b.sq % W), Math.abs(((a.sq / W) | 0) - ((b.sq / W) | 0))) <= 1;
const near = (p: Play, who: Unit): string[] => p.s.units.filter((u) => u !== who && u.at === 'in' && beside(u, who)).map((u) => u.name.split(',')[0]).sort();
const inits = (p: Play): [number, number, number][] => p.ev.filter((e) => e.t === 'initiative').map((e) => (e as never as { rolls: { side: number; r: number; total: number }[] }).rolls.map((x) => [x.side, x.r, x.total] as [number, number, number])).flat();

describe('audit A.11 (RC531)', () => {
  it('audit example.a-11.initial-positions-and-values (16523 to 16532): the Satchel at the north end of the ruin\'s west face, the Chest 5" east of centre, and each Dire Wolf where its row puts it', () => {
    const p = held(opening(...ROUND1));
    const o = (k: string): [number, number] => { const x = p.s.objs.find((y) => y.key === k)!; return [x.sq % W, (x.sq / W) | 0]; };
    // The ruin fills x 11 to 13 and y 11 to 13; the centre point is the corner of (11, 11) and (12, 12).
    expect([o('sat'), o('chest')]).toEqual([[10, 11], [17, 12]]);
    expect([1, 2, 3, 4].map((n) => at(wolf(p, n)))).toEqual([[10, 13], [11, 10], [10, 14], [10, 9]]);
    // Edric on the square just west of the centre line, Varek just east of it (16534).
    expect([at(p.u('Edric'))[0], at(p.u('Varek'))[0]]).toEqual([11, 12]);
  });
  it('audit example.a-11.round-1 (16540 to 16592): initiative 14 against 10, AP after the Party Phase, and who stands beside Edric at the end', () => {
    const p = round1(opening(...ROUND1, ...ROUND2.slice(0, 2)));
    expect(inits(p)).toEqual([[0, 13, 14], [1, 10, 10]]);
    // Edric picked the Satchel up from a square where nothing engaged them, and Varek engaged them with two Moves.
    expect([at(p.u('Edric')), near(p, p.u('Edric'))]).toEqual([[9, 11], ['Varek']]);
    p.pick('dodge');
    // State after the Party Phase: Edric, Mara, and Varek 0 AP, Senna 1 AP.
    expect(['Edric', 'Mara', 'Varek', 'Senna'].map((n) => p.u(n).ap)).toEqual([0, 0, 0, 1]);
    p.done('Senna');
    // Dire Wolf 1 stepped into Engagement, and Dire Wolf 2 ended adjacent to Edric; Wolves 3 and 4 never moved.
    expect([1, 2, 3, 4].map((n) => at(wolf(p, n)))).toEqual([[10, 12], [10, 10], [10, 14], [10, 9]]);
    expect(near(p, p.u('Edric'))).toEqual(['Dire Wolf', 'Dire Wolf 2', 'Varek']);
    // Round 2 has begun: every Hero refreshed to 3 AP.
    expect(['Edric', 'Mara', 'Varek', 'Senna'].map((n) => p.u(n).ap)).toEqual([3, 3, 3, 3]);
  });
  it('audit example.a-11.round-2 (16596 to 16654): initiative 15 against 9, the Chest gone, Senna beside Mara, and both Dire Wolves beside Varek', () => {
    const p = round1(opening(...ROUND1, ...ROUND2, [20, 10], [20, 9]));
    p.pick('dodge'); p.done('Senna');
    expect(inits(p).slice(2)).toEqual([[0, 8, 9], [1, 15, 15]]);
    p.pick('Black Briar');
    choose(p, 'Varek').press('attack:0', 'Edric').calm().press('attack:0', 'Edric').calm();
    // Edric chose to spend no AP on the first blow.
    expect(['Edric', 'Mara', 'Varek', 'Senna'].map((n) => p.u(n).ap)).toEqual([3, 3, 1, 3]);
    p.end();
    choose(p, 'Mara').move(18, 13).calm();
    p.press(legal.actions(p.s, p.q.u).find((b) => b.id.startsWith('interact:') && !b.no)!.id).calm();
    expect(p.s.objs.some((o) => o.key === 'chest' && !o.gone)).toBe(false);
    p.end();
    choose(p, 'Senna').move(18, 12).calm();
    expect(beside(p.u('Senna'), p.u('Mara'))).toBe(true);
    p.press('attack:0', 'Mara').pick('reflex');
    p.calm();
    p.done('Senna');
    // The Monster Phase: Dire Wolf 1 has stepped beside Varek, south of the dropped Satchel, and Varek may Dodge.
    expect([at(wolf(p, 1)), beside(wolf(p, 1), p.u('Varek')), p.s.objs.find((o) => o.key === 'sat')!.sq === p.u('Edric').sq]).toEqual([[9, 12], true, true]);
    p.pick('dodge');
    p.calm();
    // State after the Monster Phase: Varek Engaged by Dire Wolves 1 and 2, and Wolves 3 and 4 still where they began.
    expect([1, 2, 3, 4].map((n) => at(wolf(p, n)))).toEqual([[9, 12], [9, 10], [10, 14], [10, 9]]);
    expect(near(p, p.u('Varek'))).toEqual(['Dire Wolf', 'Dire Wolf 2', 'Edric']);
  });
});
