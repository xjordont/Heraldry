// How often the game asks about Reactions: bot games with three Heroes in the party, counted round by round. Since 2026-12-30 (the owner) every Reaction is
// asked about unless nothing could come of it, and Luck never is: the Luck button spends it on the last roll afterwards. Section 13 of the brief once wanted four
// prompts or fewer a round in the median, by standing orders, which are gone.
//
//   node tools/prompts.ts [--games 24] [--size 3] [--level 1] [--from 1] [--mode pve|pvpve|both] [--scenario scn.greenmark-1]
import { bindAdvice } from '../src/engine/advice.ts';
import { step } from '../src/engine/index.ts';
import { viewFor } from '../src/engine/view.ts';
import type { State } from '../src/engine/types.ts';
import { picker } from '../src/ai/random.ts';
import type { Db } from '../src/data/load.ts';
import { begin } from '../src/game/battle.ts';
import { adventures, makePlan } from '../src/game/plan.ts';
import { scripted } from '../src/rival/scripted.ts';
import { idle } from '../src/ui/orders.ts';
import { loadAll } from './load.ts';

export interface Count { scenario: string; mode: string; seed: number; /** Prompts in each round that was played, and questions that the orders answered. */ rounds: number[]; quiet: number; react: number; luck: number }
export function count(db: Db, o: { scenario: string; mode: 'pve' | 'pvpve'; seed: number; size?: number; level?: number }): Count {
  let s: State = begin(makePlan(db, { ...o, size: o.size ?? 3, variants: ['auto-setup'] })).state;
  const a = bindAdvice(() => viewFor(s, 0)), out: Count = { scenario: o.scenario, mode: o.mode, seed: o.seed, rounds: [], quiet: 0, react: 0, luck: 0 };
  for (let i = 0; i < 4000 && s.ask && !s.over; i++) {
    const q = s.ask;
    let d = null;
    if (s.round > 0) out.rounds[s.round - 1] ??= 0;
    if (q.side === 0 && s.round > 0 && (q.point === 'react' || q.point === 'luck')) {
      d = q.point === 'luck' || idle(q, a.react(q) as never) ? { n: q.n, pick: ['no'] } : null;
      if (d) out.quiet++; else { out.rounds[s.round - 1]++; out[q.point]++; }
    }
    s = step(s, d ?? scripted(s, q, picker(o.seed * 7919 + i))).state;
  }
  return out;
}
export const median = (l: readonly number[]): number => { const x = [...l].sort((a, b) => a - b), m = x.length >> 1; return !x.length ? 0 : x.length % 2 ? x[m] : (x[m - 1] + x[m]) / 2; };
export const share = (l: readonly number[], q: number): number => [...l].sort((a, b) => a - b)[Math.min(l.length - 1, Math.floor(l.length * q))] ?? 0;

if (import.meta.main) {
  const { db } = await loadAll(), arg = (k: string, d: string): string => { const i = process.argv.indexOf(`--${k}`); return i < 0 ? d : process.argv[i + 1]; };
  const games = Number(arg('games', '24')), from = Number(arg('from', '1')), mode = arg('mode', 'both'), one = arg('scenario', ''), all: Count[] = [];
  for (const m of (mode === 'both' ? ['pve', 'pvpve'] : [mode]) as ('pve' | 'pvpve')[]) {
    const l = adventures(db).filter((x) => (one ? x.id === one : x.sizes[1] >= 3 && x.id.startsWith('scn.')) && x.modes.includes(m)), mine: Count[] = [];
    for (let i = 0; i < games; i++) { const x = l[Math.floor((i * l.length) / games) % l.length]; mine.push(count(db, { scenario: x.id, mode: m, seed: from + i, size: Number(arg('size', '3')), level: x.id.startsWith('scn.basic') ? 1 : Number(arg('level', '1')) })); }
    const r = mine.flatMap((x) => x.rounds), n = (f: (x: Count) => number): number => mine.reduce((a, x) => a + f(x), 0);
    console.log(`${m}: ${games} games, ${r.length} rounds. Prompts a round: median ${median(r)}, 90% of rounds ${share(r, 0.9)} or fewer, most ${Math.max(...r)}. ${n((x) => x.react)} about Reactions, ${n((x) => x.luck)} about Luck, ${n((x) => x.quiet)} answered by the orders.`);
    all.push(...mine);
  }
  for (const x of [...all].sort((a, b) => median(b.rounds) - median(a.rounds)).slice(0, 6)) console.log(`  ${x.scenario} ${x.mode} seed ${x.seed}: ${x.rounds.join(' ')}`);
}
