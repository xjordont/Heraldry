// Which style suits a party. It reads the Heroes as they stand on the table: what they strike with, what they wear, and what their Powers and abilities do.
import { C } from '../engine/content.ts';
import { gear, speed } from '../engine/unit.ts';
import { NEGATIVE, type CondName, type Op, type Side, type State, type Unit } from '../engine/types.ts';
import { picker } from '../ai/random.ts';
import { look, mean, quick, type Look } from './look.ts';
import { STYLE_LIST, STYLES, type Roles, type Style, type Way } from './taste.ts';

/** What a program does, whatever it is called: does it heal, and does it hold an enemy back? */
function does(ops: readonly Op[], o: { heal: boolean; hold: boolean }): void {
  for (const x of ops) {
    if (x.op === 'heal' || x.op === 'raise') o.heal = true;
    if ((x.op === 'cond' && NEGATIVE.has(x.c as CondName)) || x.op === 'push' || x.op === 'pull' || x.op === 'zone' || x.op === 'terrain' || x.op === 'halt' || x.op === 'dispel') o.hold = true;
    for (const v of Object.values(x)) if (Array.isArray(v)) for (const y of v) { if (Array.isArray(y)) does(y.filter((z) => z && typeof z === 'object' && 'op' in z) as Op[], o); else if (y && typeof y === 'object') { if ('op' in y) does([y as Op], o); else if ('do' in y && Array.isArray((y as { do: unknown }).do)) does((y as { do: Op[] }).do, o); } }
  }
}
function rolesOf(l: Look, u: Unit): Roles {
  let melee = 0, ranged = 0, heal = 0, hold = 0;
  for (const a of l.arms(u)) { const n = mean(quick(a.ds, a.flat, 0, 0, [])) * a.sure; if (a.how === 'melee') melee = Math.max(melee, n); else if (a.range >= 8) ranged = Math.max(ranged, n); }
  const read = (ops: readonly Op[]): void => { const o = { heal: false, hold: false }; does(ops, o); heal += o.heal ? 1 : 0; hold += o.hold ? 1 : 0; };
  for (const p of u.powers) { const P = C.powers.get(p); if (P) read(P.spec.do); }
  for (const r of u.rules) for (const a of C.rules.get(r.r)?.acts ?? []) read(a.spec.do);
  const g = gear(l.s, u), k = (n: number): number => Math.max(0, Math.min(1, n));
  return { melee: k(melee / 9), ranged: k(ranged / 9), guard: k((l.mail(u) + (g.shield ? 2 : 0)) / 6), heal: k(heal / 2), control: k(hold / 2), speed: k((speed(l.s, u) - 8) / 6) };
}
/** What a party is good at: the average of its Heroes, each from 0 to 1. */
export function profile(s: State, side: Side): Roles {
  const l = look(s, side), hs = (s.parties[side === 1 ? 1 : 0]?.heroes ?? []).map((h) => rolesOf(l, s.units[h])), out: Roles = { melee: 0, ranged: 0, guard: 0, heal: 0, control: 0, speed: 0 };
  for (const r of hs) for (const k in out) out[k as keyof Roles] += r[k as keyof Roles] / Math.max(1, hs.length);
  return out;
}
/** How well a style suits these Heroes, from 0 to 1. */
export function fits(r: Roles, s: Style): number { const n = STYLES[s].needs; let a = 0, b = 0; for (const k in n) { const w = n[k as keyof Roles]!; a += w * r[k as keyof Roles]; b += w; } return a / Math.max(1, b); }
/**
 * Draws the hidden style of a rival at the start of a game: the better it suits the party, the likelier. Nearly one rival in three has a second one, which
 * has a third of the say, so that a style is no label that solves the rival. `wish`: the style that the party was built toward. Call it once, and keep it.
 */
export function wayFor(view: State, side: Side, seed: number, wish?: Style): Way {
  const pick = picker((seed ^ 0x3c6ef372) >>> 0 || 1), r = profile(view, side);
  pick(2); pick(2);
  const draw = (l: Style[]): Style => { const w = l.map((s) => Math.max(1, Math.round(1000 * fits(r, s) ** 2))); let n = pick(w.reduce((a, b) => a + b, 0)); for (let i = 0; i < l.length; i++) { n -= w[i]; if (n < 0) return l[i]; } return l[0]; };
  const first = wish ?? draw(STYLE_LIST);
  return pick(100) < 30 ? { first, second: draw(STYLE_LIST.filter((s) => s !== first)) } : { first };
}
