// Sets the table for a puzzle: a real battle of the first scenario of the book in the middle of a round, on a small board, with the real order of
// play around it. The party of side 0 leaves by the left edge (x = 0), and the other by the right edge.
import { cloneState } from '../../src/engine/clone.ts';
import { G, OPS } from '../../src/engine/core.ts';
import { listens } from '../../src/engine/flow.ts';
import { takeObj } from '../../src/engine/battle.ts';
import { advance } from '../../src/engine/index.ts';
import { moved, touch } from '../../src/engine/query.ts';
import type { Decision, Side, State } from '../../src/engine/types.ts';
import { addObj } from '../../src/scenarios/objects.ts';
import { table, type On, type Roll, type Table, type Who } from '../kit.ts';

export interface Puzzle {
  name: string;
  /** Columns are inches from the left. '#' is a wall. Letters are combatants, and digits are treasures. */
  rows: string[];
  who: Record<string, Who & { acted?: boolean }>;
  round: number;
  /** Coins that each party has. */
  coins: [number, number];
  /** Treasures by their digit: name, Coin Value, and who carries them. */
  loot?: Record<string, { name: string; cv: number; held?: string }>;
  /** Who is asked: the Hero to move, or whoever answers after `first`. */
  ask: string;
  /** What somebody else does first, with its dice, so that a Reaction or Luck is asked about. */
  first?: { who: string; act: string; on?: On; dice?: Roll[]; until: 'react' | 'luck' };
  /** The right answer: an action, or an option. `not` lists wrong ones instead. */
  want: { k?: string | string[]; t?: string; o?: string; exit?: true; /** Ends no farther than this from the left edge, or at least as far from somebody. */ x?: [number, number]; far?: [string, number]; /** Ends at most as far from somebody. */ near?: [string, number]; pick?: string; no?: string };
}
export interface Staged { t: Table; s: State }
export function stage(p: Puzzle): Staged {
  const rows = p.rows.map((r) => r.replace(/[0-9]/g, '.')), t = table({ rows, who: p.who, profile: 'basic', mode: 'pvpve', size: Object.values(p.who).filter((w) => !w.m && !w.side).length, round: p.round });
  t.set((s) => {
    const { w, h } = s.map, edge = (x: number): number[] => Array.from({ length: h }, (_, y) => y * w + x);
    s.map = { ...s.map, zones: { ...s.map.zones, A: edge(0), B: edge(w - 1), xa: edge(0), xb: edge(w - 1) } };
    s.opts = { ...s.opts, scenario: 'scn.basic-1' };
    s.scen.zone = ['A', 'B'];
    for (const [k, x] of Object.entries(p.who)) { const u = s.units[t.id(k)]; if (u.kind !== 'monster') { u.acted = !!x.acted; if (u.acted && x.ap === undefined) u.ap = 0; } }
    for (const side of [0, 1] as const) if (p.coins[side]) s.parties[side]!.coins.push({ n: p.coins[side], why: 'Monsters', banked: false, kind: 'cv' } as never);
  });
  t.run((g) => {
    for (const [d, o] of Object.entries(p.loot ?? {})) {
      const y = p.rows.findIndex((r) => r.includes(d)), sq = o.held ? g.s.units[t.id(o.held)].sq : y * g.s.map.w + p.rows[y].indexOf(d);
      const x = addObj(g, { at: sq, key: o.name === 'Strongbox' ? 'sb' : `s${d}`, kind: 'objective', name: o.name, carry: 'scn.basic-1.interact#act.take', cv: String(o.cv), x: { here: 1, ...(o.name === 'Strongbox' ? { strongbox: 1 } : {}) } });
      if (o.held) takeObj(g, g.s.units[t.id(o.held)], x);
    }
  });
  const s = cloneState(t.s), go = p.first?.who ?? p.ask, u = s.units[t.id(go)];
  s.ask = null; s.phase = 'party'; s.turn = u.side as Side; s.init = u.side as Side;
  s.stack = [{ op: 'battle', step: 6, v: {} }, { op: 'phase.party', step: 3, v: {} }, { op: 'activation', step: 0, v: { u: u.id } }];
  touch(s); moved(s);
  run(s);
  if (p.first) {
    t.s = s;
    if (p.first.dice) t.dice(...p.first.dice);
    const x = cloneState(t.s), a = t.decl(p.first.act, p.first.on === undefined ? [] : [p.first.on]);
    advance(x, { n: x.ask!.n, act: a });
    for (let i = 0; i < 8 && x.ask && x.ask.point !== p.first.until; i++) advance(x, x.ask.options.some((o) => o.id === 'no') ? { n: x.ask.n, pick: ['no'] } : { n: x.ask.n, pick: [x.ask.options[0].id] });
    if (x.ask?.point !== p.first.until) throw new Error(`${p.name}: nobody is asked about ${p.first.until}, but "${x.ask?.title}"`);
    delete x.opts.script;
    return { t, s: x };
  }
  return { t, s };
}
function run(s: State): void {
  const g = new G(s); g.listens = (h) => listens(s, h);
  while (!s.ask && !s.over) { const f = s.stack[s.stack.length - 1]; OPS[f.op](g, f); }
}
/** Why an answer is wrong, or null. */
export function wrong(p: Puzzle, { t, s }: Staged, d: Decision): string | null {
  const { want: w } = p, a = d.act, said = JSON.stringify(d.act ?? d.pick), u = s.units[t.id(p.ask)], W = s.map.w;
  if (w.pick !== undefined) return d.pick?.[0]?.includes(w.pick) ? null : `it picks ${said}`;
  if (w.no !== undefined) return d.pick?.[0]?.includes(w.no) ? `it picks ${said}` : null;
  if (!a) return `it picks ${said}`;
  if (w.k && !(Array.isArray(w.k) ? w.k : [w.k]).includes(a.k)) return `it does ${said}`;
  if (w.t && !(('t' in a && [a.t].flat().includes(t.id(w.t))) || ('sel' in a && a.sel?.some((x) => x.u?.includes(t.id(w.t!)))))) return `it does ${said}`;
  if (w.exit && !('exit' in a && a.exit !== undefined)) return `it does ${said}`;
  if (w.o && !(a.k === 'interact' && s.objs[a.o].name === w.o)) return `it does ${said}`;
  const to = a.k === 'move' || a.k === 'shift' ? a.path[a.path.length - 1]?.[0] ?? u.sq : u.sq;
  if (w.x && (to % W < w.x[0] || to % W > w.x[1])) return `it ends at column ${to % W}: ${said}`;
  if (w.far) { const f = s.units[t.id(w.far[0])].sq, n = Math.max(Math.abs((f % W) - (to % W)), Math.abs(Math.floor(f / W) - Math.floor(to / W))); if (n < w.far[1]) return `it ends ${n} squares from ${w.far[0]}: ${said}`; }
  if (w.near) { const f = s.units[t.id(w.near[0])].sq, n = Math.max(Math.abs((f % W) - (to % W)), Math.abs(Math.floor(f / W) - Math.floor(to / W))); if (n > w.near[1]) return `it ends ${n} squares from ${w.near[0]}: ${said}`; }
  return null;
}
