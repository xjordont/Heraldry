// The oracle: what odds.ts, preview.ts, and advice.react promise, against 4,000 runs of the engine for each case. HS_SEED draws other cases.
// The cases are always drawn all together and in one order, so that each file `odds-oracle*.test.ts` plays its part of the same ones.
import { expect } from 'vitest';
import { C, legal, ready, table, type Ev, type Table } from '../kit.ts';
import { advice } from '../../src/engine/advice.ts';
import { picker } from '../../src/ai/random.ts';
import { cloneState } from '../../src/engine/clone.ts';
import { G, run } from '../../src/engine/core.ts';
import { listens } from '../../src/engine/flow.ts';
import { preview } from '../../src/engine/preview.ts';
import { attacksOf } from '../../src/engine/unit.ts';
import { makeRng } from '../../src/engine/rng.ts';
import { viewFor } from '../../src/engine/view.ts';
import type { ActionDecl, Ask, CondName, Decision, State } from '../../src/engine/types.ts';

type One = Record<string, unknown>;
type Promised = { ko: number; avg: number; none?: number; check?: number };
const put = (rows: string[], who: Record<string, One>): Table => table({ rows, who } as never);
/** An attack with the first natural attack of a Monster, or the first weapon of anybody else, up to the first question about it. */
const strike = (t: Table, by: string, at: string | string[], x: One = {}): Ask => {
  t.stop = true;
  t.run((g) => { const u = g.s.units[t.id(by)]; if (u.mon) u.acting = true; const nat = u.weapons.length ? undefined : attacksOf(g.s, u).find((a) => a.nat)?.nat; g.push('attack', { u: u.id, w: nat ? -1 : 0, ...(nat ? { nat } : {}), how: 'melee', t: [at].flat().map((y) => t.id(y)), ...x }); });
  return t.ask!;
};

/** What costs nothing and may keep its holder on their feet is always wanted, and the preview counts it (Pauper and Deathless Rage, RC532). */
const KEEPS = /^Pauper|Deathless Rage/;
const RUNS = 4000;
interface Played { n: number; ko: number; none: number; avg: number; sd: number; pass: number; runs: number }
/** Plays one decision again and again, with no other Reaction and no Luck, and measures what `u` suffers. A Power counts only when it takes effect. */
function played(s: State, d: Decision, u: number, from = 1, runs = RUNS): Played {
  let n = 0, ko = 0, none = 0, sum = 0, sq = 0, pass = 0;
  /** An answer that has been found legal before. */
  const go = (c: State, x: Decision): Ev[] => { c.stack[c.stack.length - 1].v.$ = x.act ?? x.pick ?? null; c.ask = null; c.turnNo++; const g = new G(c); g.listens = (h) => listens(c, h); run(g); return g.ev; };
  for (let i = from; i < from + runs; i++) {
    const c = cloneState(s); c.rng = makeRng(Math.imul(i, 0x9e3779b1) >>> 0);
    const ev = go(c, d);
    for (let k = 0; k < 20 && c.ask && c.ask.point !== 'act' && c.ask.title !== 'idle'; k++) ev.push(...go(c, c.ask.options.some((o) => o.id === 'no') ? { n: c.ask.n, pick: [KEEPS.test(c.ask.title) ? 'yes' : 'no'] } : better(c)));
    let hurt = 0, down = false, took = true, ok = true;
    for (const e of ev) {
      if (e.t === 'cast.result') { took = !!e.ok; ok = !!(e.checked ?? e.ok); }
      if (e.u !== u) continue;
      if (e.t === 'damage') hurt += Number(e.n);
      // An Injury may give some HP back at once, so that the HP at the end tell nothing.
      if (e.t === 'hploss') { if (e.kind === 'loss') hurt += Number(e.asked); if (Number(e.now) <= 0) down = true; }
    }
    if (ok) pass++;
    if (!took) continue;
    n++; sum += hurt; sq += hurt * hurt; if (down) ko++; if (!hurt) none++;
  }
  return { n, ko: ko / n, none: none / n, avg: sum / n, sd: Math.sqrt(Math.max(0, sq / n - (sum / n) ** 2)), pass: pass / runs, runs };
}
/** Of two Light weapons the higher roll counts. */
const better = (c: State): Decision => {
  const q = c.ask!, f = c.stack[c.stack.length - 1], l = f.op === 'attack' ? (f.v.rolls as { r: { total: number } }[] | undefined) : undefined;
  return l?.length === 2 && q.options.length === 2 ? { n: q.n, pick: [q.options[l[1].r.total > l[0].r.total ? 1 : 0].id] } : legal.fallback(c, q);
};
/** What is more than four standard errors away. A chance of nearly nothing may still turn up four times. */
function differs(o: { ko: number; avg: number; none?: number; check?: number }, g: Played): string[] {
  const out: string[] = [], se = (p: number, n: number): number => Math.sqrt(Math.max(p * (1 - p), 1 / n) / n);
  const near = (k: string, want: number, got: number, e: number): void => { if (Math.abs(want - got) > 4 * e) out.push(`${k} ${want.toFixed(3)}, but played ${got.toFixed(3)}, ${Math.abs((want - got) / e).toFixed(1)} standard errors away`); };
  near('ko', o.ko, g.ko, se(o.ko, g.n)); near('avg', o.avg, g.avg, Math.max(g.sd, 1 / Math.sqrt(g.n)) / Math.sqrt(g.n));
  if (o.none !== undefined) near('none', o.none, g.none, se(o.none, g.n));
  if (o.check !== undefined) near('check', o.check, g.pass, se(o.check, g.runs));
  return out;
}
/** Among hundreds of comparisons one strays by chance now and then. So a difference is played again with other dice and ten times as many runs, which shows errors a third as large. */
function odd(o: { ko: number; avg: number; none?: number; check?: number }, s: State, d: Decision, u: number): string[] {
  if (!differs(o, played(s, d, u)).length) return [];
  const g = played(s, d, u, RUNS + 1, 10 * RUNS), bad = differs(o, g);
  console.log(`played again: avg ${o.avg.toFixed(3)} promised, ${g.avg.toFixed(3)} played; ko ${o.ko.toFixed(4)} promised, ${g.ko.toFixed(4)} played: ${bad.length ? 'an error' : 'chance'}`);
  return bad;
}

/** One decision, what is promised about it for `u`, and the state in which it is made. */
interface Case { name: string; o: Promised; s: State; d: Decision; u: number }
/** Every case, for attacks and Powers first, and then for Reactions. */
export async function cases(): Promise<{ attacks: Case[]; reactions: Case[] }> {
  const db = await ready('monsters-basic'), attacks: Case[] = [], reactions: Case[] = [];
  const heroIds = (): string[] => db.heroes.all.filter((h) => h.id.startsWith('hero.basic.')).map((h) => h.id);
  const pick = picker(Number(process.env.HS_SEED ?? 1)), one = <X>(l: readonly X[]): X => l[pick(l.length)], ailing: CondName[] = ['prone', 'stunned', 'weakened', 'blinded', 'immobilized', 'slowed', 'cursed', 'frightened', 'poisoned', 'burning'];
  const state = (): One => ({ ...(pick(3) ? {} : { cond: { [one(ailing)]: 2 } }), ...(pick(4) ? {} : { thp: 1 + pick(4) }) });
  const monsters = (): string[] => [...C.names.keys()].filter((k) => /^mon\.basic\.[a-z-]+$/.test(k)), foe = (): One => (pick(2) ? { hero: one(heroIds()), side: 1 } : { m: one(monsters()) });
  const who = (t: Table, ...l: unknown[]): string => t.s.units.map((u, i) => `${l[i]} (${u.hp} HP${u.thp ? ` + ${u.thp}` : ''}${u.cond.map((c) => `, ${c.c}`).join('')})`).join(' against ');
  const heroes = heroIds();
  let n = 0;
  for (let i = 0; n < 110 && i < 500; i++) {
    const h = heroes[i % heroes.length], rows = ['..............', pick(3) ? '.AB...........' : '.A......B.....', '..............', '..............'];
    const by = foe(), t = put(rows, { A: { hero: h, nrg: 9, ...(pick(5) ? {} : { hidden: true }), ...state() }, B: { ...by, ...state(), ...(pick(2) ? { hp: 3 + pick(8) } : {}) } }).start('A'), s = t.s, A = t.id('A'), B = t.id('B'), all: { b: string; act: ActionDecl; o: ReturnType<typeof preview> }[] = [];
    for (const b of legal.actions(s, A)) for (const opts of b.no || !/^(attack|power):/.test(b.id) ? [] : [undefined, ...(b.opts ?? []).filter((o) => !o.no && o.id !== 'sweep').map((o) => [o.id])]) {
      const a = t.u('A').sq, z = t.u('B').sq;
      for (const sel of [{ u: [B] }, { at: a, dir: z }, { at: z, dir: z + 1 }]) {
        const act = legal.declare(s, A, b.id, [sel], opts);
        if (legal.check(s, { n: s.ask!.n, act })) continue;
        const o = preview(s, A, act);
        if (o.odds.some((x) => x.u === B && x.avg > 0)) { all.push({ b: `${b.id}${opts ? ` with ${opts}` : ''}`, act, o }); break; }
      }
    }
    for (let k = 0; k < 3 && all.length; k++) {
      const x = all.splice(pick(all.length), 1)[0], o = x.o.odds.find((y) => y.u === B)!;
      n++;
      attacks.push({ name: `${who(t, h, by.hero ?? by.m)}, ${x.b}`, o: { ko: o.ko, avg: o.avg, none: o.none, ...(x.o.check !== undefined ? { check: x.o.check } : {}) }, s, d: { n: s.ask!.n, act: x.act }, u: B });
    }
  }
  for (const h of heroIds()) for (const by of [{ m: one(monsters()) }, { hero: one(heroIds()), side: 1 }]) {
    const t = put(['....', '.AB.', '....', '....'], { A: { hero: h, hp: 4 + pick(10), ...state() }, B: { ...by, ...state() } }), q = strike(t, 'B', 'A'), A = t.id('A');
    if (q.point !== 'react') continue;
    const o = advice.react(viewFor(t.s, 0), q)!;
    for (const x of [{ id: 'no', ko: o.ko, avg: o.avg }, ...o.options]) reactions.push({ name: `${who(t, h, 'hero' in by ? by.hero : by.m)}, ${x.id}`, o: x, s: t.s, d: { n: q.n, pick: [x.id] }, u: A });
  }
  return { attacks, reactions };
}
/** Plays part `i` of `of` of these cases. */
export function hold(what: string, l: Case[], i = 0, of = 1): void {
  const mine = l.filter((_, k) => k % of === i), bad = mine.flatMap((x) => odd(x.o, x.s, x.d, x.u).map((y) => `${x.name}: ${y}`));
  console.log(`${what}${of > 1 ? `, part ${i + 1} of ${of}` : ''}: ${mine.length} cases with ${RUNS} runs each, ${bad.length} of them differ`);
  expect(bad).toEqual([]);
}
