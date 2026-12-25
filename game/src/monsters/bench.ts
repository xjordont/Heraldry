// node src/monsters/bench.ts: what the Monster AI may cost. One full activation takes at most 1 ms on average, and the threat view at most 4 ms with
// 32 combatants on the board. It exits with 1 when either takes longer than that.
import { cloneState } from '../engine/clone.ts';
import { G, run } from '../engine/core.ts';
import { dist } from '../engine/space.ts';
import type { State } from '../engine/types.ts';
import { ready, table, type Who } from '../../tests/kit.ts';
import { picker } from '../ai/random.ts';
import { threat } from './index.ts';

const db = await ready('monsters-basic');
const heroes = db.heroes.all.filter((h) => h.profile !== 'learn').map((h) => h.id);
const mine = ['mon.basic.goblin', 'mon.basic.skeleton-warrior', 'mon.basic.bandit', 'mon.basic.ogre', 'mon.learn.dire-wolf', 'mon.satyr-reveler', 'mon.gorebeak-bear', 'mon.gargoyle', 'mon.ice-wyrm'];
const every = db.monsters.all.filter((m) => m.climate !== 'boss').map((m) => m.id);

/** 8 Heroes and 24 Monsters on 36 by 36 squares, a third of them close together. */
function battle(seed: number, kinds: string[]): State {
  const pick = picker(seed), any = <T>(l: readonly T[]): T => l[pick(l.length)], n = 36;
  const rows = Array.from({ length: n }, () => Array.from({ length: n }, () => '.nd1~sw2#cx'[pick(45)] ?? '.')), taken = new Set<number>(), who: Record<string, Who> = {};
  const spot = (side: number, near: boolean): [number, number] => {
    for (;;) {
      const x = near ? 12 + pick(12) : pick(n - side), y = near ? 12 + pick(12) : pick(n - side), c: number[] = [];
      for (let b = 0; b < side; b++) for (let a = 0; a < side; a++) c.push((y + b) * n + x + a);
      if (c.some((q) => taken.has(q))) continue;
      for (const q of c) { taken.add(q); rows[(q / n) | 0][q % n] = '.'; }
      return [x, y];
    }
  };
  for (let i = 0; i < 32; i++) {
    const w: Who = i < 8 ? { hero: any(heroes), side: (i % 2) as 0 | 1 } : { m: any(kinds), group: 1 + (i % 6) };
    // Capitals, and Greek ones after them.
    const k = String.fromCharCode(i < 26 ? 65 + i : 0x391 + i - 26), [x, y] = spot(i < 8 ? 1 : 3, i % 3 === 0);
    rows[y][x] = k; who[k] = w;
  }
  return table({ rows: rows.map((r) => r.join('')), who, seed, apl: 4, round: 2 }).s;
}
const us = (f: () => void): number => { const a = process.hrtime.bigint(); f(); return Number(process.hrtime.bigint() - a) / 1000; };
/** Times of each question, asked several times. The least of them is what it costs when no other program has the processor. */
class Times {
  all: number[] = [];
  least = new Map<string, number>();
  put(k: string, d: number): void { this.all.push(d); this.least.set(k, Math.min(this.least.get(k) ?? Infinity, d)); }
}
const mean = (l: number[]): string => (l.reduce((a, b) => a + b, 0) / l.length / 1000).toFixed(2);
const say = (name: string, t: Times, most: number): boolean => {
  const l = [...t.least.values()].sort((a, b) => a - b), ok = Number(mean(l)) <= most;
  console.log(`${name}: ${mean(l)} ms on average, ${(l[l.length >> 1] / 1000).toFixed(2)} median, ${(l[l.length - 1] / 1000).toFixed(2)} at most (${l.length} cases; ${mean(t.all)} with whatever else ran). Limit ${most}: ${ok ? 'met' : 'NOT MET'}.`);
  return ok;
};
let ok = true;
for (const [name, kinds] of [['the model batch', mine], ['every climate', every]] as const) {
  const one = new Times(), view = new Times(), move = new Times();
  const ss = Array.from({ length: 24 }, (_, i) => battle(i + 1, [...kinds]));
  // The first rounds warm up.
  for (let rep = 0; rep < 14; rep++) ss.forEach((s, n) => {
    const warm = rep > 3;
    for (const u of s.units) if (u.kind === 'monster') {
      const c = cloneState(s), g = new G(c);
      c.ask = null;
      // Nobody can react, so that the activation runs to its end without a question.
      for (const x of c.units) if (x.side < 2) { x.ap = 0; x.acted = true; }
      g.push('activation', { u: u.id });
      const d = us(() => { run(g); });
      if (warm) one.put(`${n}.${u.id}`, d);
    }
    // A threat view after a step of one Hero, as the preview of a move asks for it.
    const h = s.units[n % 8], free = [1, -1, s.map.w, -s.map.w].map((k) => h.sq + k).filter((q) => q >= 0 && q < s.map.w * s.map.h && !s.units.some((x) => dist(s, { ...h, sq: q }, x) === 0 && x.id !== h.id));
    const a = us(() => { threat(s); }), b = us(() => { threat(s, { u: h.id, sq: free[0] ?? h.sq }); });
    if (warm) { view.put(`${n}`, a); move.put(`${n}`, b); }
  });
  console.log(`-- ${name}`);
  ok = say('one activation', one, 1) && ok;
  ok = say('threat view', view, 4) && ok;
  ok = say('threat view with a previewed move', move, 4) && ok;
}
if (!ok) process.exitCode = 1;
