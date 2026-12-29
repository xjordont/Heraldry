// When an adventure ends, and what each party takes home (10, 10.4, 10.5.9 to 10.5.11).
import { JUDGE, conclude, party } from '../engine/battle.ts';
import { cloneState } from '../engine/clone.ts';
import { G } from '../engine/core.ts';
import { EXITS } from '../engine/move.ts';
import { controls, tallied } from '../engine/object.ts';
import { entries, flag } from '../engine/query.ts';
import { cells, on } from '../engine/space.ts';
import { canHeal } from '../engine/unit.ts';
import type { Json, Obj, Op, Outcome, Side, Sq, State, Uid, Unit } from '../engine/types.ts';
import { credit, obj, objs, tallyLoot, whereIs } from './objects.ts';
import { DEF, SCN } from './registry.ts';
import { priceOf } from './treasure.ts';
import type { Coin, ScenarioDef } from './types.ts';

const SIDES: Side[] = [0, 1];
/** 10.6.10: "at least half", from the starting size. */
export const half = (n: number): number => Math.max(1, Math.ceil(n / 2));

/** Everything that a scenario's conditions look at. Made afresh for every look. */
export class J {
  s: State; def: ScenarioDef; pve: boolean; g: G | null;
  /** The round is over: only true for the check at its end. */
  roundOver: boolean;
  constructor(s: State, def: ScenarioDef, roundOver = false, g: G | null = null) { this.g = g; this.s = s; this.def = def; this.pve = s.opts.mode === 'pve'; this.roundOver = roundOver; }
  get round(): number { return this.s.round; }
  /** The last round is over. */
  get last(): boolean { return this.roundOver && this.s.round >= this.def.rounds; }
  get size(): number { return this.s.opts.size; }
  /** Heroes that must be extracted in solo and cooperative play. */
  get need(): number { return this.def.judge.out === 'one' ? 1 : half(party(this.s, 0)!.heroes.length); }

  sides(): Side[] { return SIDES.filter((x) => !!party(this.s, x)); }
  heroes(side: Side): Unit[] { return party(this.s, side)?.heroes.map((h) => this.s.units[h]) ?? []; }
  /** Heroes who are neither Defeated nor gone from the battlefield. */
  left(side: Side): Unit[] { return this.heroes(side).filter((u) => u.hp > 0 && (on(u) || u.at === 'swallowed' || u.at === 'banished' || u.at === 'burrowed' || u.at === 'reserve')); }
  escaped(side: Side): Unit[] { return this.heroes(side).filter((u) => u.at === 'escaped'); }
  /** Heroes who left by the scenario's own route, or over any edge where it provides none (14820, R-58). */
  out(side: Side): Unit[] { return this.escaped(side).filter((u) => u.x?.out === 'core' || u.x?.out === 'withdraw'); }
  /** Every Hero of the party is Defeated or has escaped (11019). Somebody who might still get one of them up changes nothing (R-44). */
  gone(side: Side): boolean { return this.left(side).length === 0; }
  /** "All surviving Heroes of the party have escaped": at least one of them has, and none who lives is left, Knocked Out or not (R-59). */
  fled(side: Side): boolean { return this.escaped(side).length > 0 && this.heroes(side).every((u) => u.at === 'escaped' || u.at === 'dead' || u.at === 'gone'); }
  anyFled(): boolean { return this.sides().some((x) => this.fled(x)); }
  role(side: Side): string { return String((this.s.scen.roles as string[] | undefined)?.[side] ?? ''); }
  /** The parties that have this role. */
  of(role: string): Side[] { return this.sides().filter((x) => this.role(x) === role); }

  obj(key: string): Obj | undefined { return obj(this.s, key); }
  objs(kind: string): Obj[] { return objs(this.s, kind); }
  at(o: Obj): Sq { return whereIs(this.s, o); }
  /** Who extracted this object, or -1. */
  took(key: string): Side | -1 { const o = this.obj(key); return o?.x?.out ? (o.owner as Side) : -1; }
  /** The Hero who carries it, or null. */
  bearer(key: string): Unit | null { const o = this.obj(key); return o && !o.gone && o.held >= 0 ? this.s.units[o.held] : null; }
  /** Objects of a kind that a party extracted. */
  extracted(kind: string, side: Side): Obj[] { return this.objs(kind).filter((o) => o.x?.out && o.owner === side); }
  /** It is out of play, and nobody extracted it. */
  lostObj(key: string): boolean { const o = this.obj(key); return !o || (!!o.gone && !o.x?.out); }

  /** Monsters with this profile, or this name in the scenario. */
  foes(key: string): Unit[] { return this.s.units.filter((u) => u.kind === 'monster' && (u.key === key || u.x?.key === key)); }
  /** Every Monster of the kind has fallen. */
  slain(key: string): boolean { const l = this.foes(key); return l.length > 0 && l.every((u) => u.at === 'dead'); }
  /** The party that defeated it, or -1. */
  killer(key: string): Side | -1 { const u = this.foes(key).find((x) => x.at === 'dead'); return u ? ((this.s.scen.$kills as Record<string, Side> | undefined)?.[u.id] ?? -1) : -1; }
  /** Total HP that a party took from one combatant. */
  dealt(side: Side, key: string): number { let n = 0; const ids = new Set<Uid>(this.foes(key).map((u) => u.id)); for (const k in this.s.damage) { const [by, to] = k.split('>').map(Number); if (ids.has(to) && this.s.units[by]?.side === side) n += this.s.damage[k]; } return n; }
  /** The party that led this NPC off the battlefield, or -1. */
  saved(key: string): Side | -1 { const u = this.s.units.find((x) => x.kind === 'npc' && (x.x?.key === key || x.key === key) && x.x?.saved); return u ? ((Number(u.x!.saved) - 1) as Side) : -1; }
  /** 2 + (4 x APL). */
  get coin(): number { return 2 + 4 * this.s.apl; }
  /** For `pay` and `prize` alone: Coins to a party. A Costly Victory cuts them with the rest (14851). */
  pay(side: Side, n: number, why: string, kind: Coin['kind'] = 'primary'): void { if (this.g) credit(this.g, side, { n, why, kind, ent: this.s.opts.scenario }); }
  /** What the op `tally` has counted under this key: for one party, or for everybody. */
  tally(key: string, side?: Side): number { return tallied(this.s, key, side === undefined ? '' : 'party', { u: -1, side: side ?? -1, obj: -1 }); }
  /** The only party with Heroes who may contest within so many inches of an object of this key or kind, while no Monster is (13869), or -1. */
  holds(key: string, inches: number): Side | -1 { return controls(this.s, key, inches) as Side | -1; }
  /** A number in `s.scen`: a clock, or what a handler of the scenario keeps. */
  n(key: string): number { return Number(this.s.scen[key] ?? 0); }
  /** Coin Value of a party so far: coins and list prices, of these kinds only if any are named. */
  worth(side: Side, ...kinds: string[]): number { return account(this.s, side, kinds); }
  /**
   * "The party that escapes with the most ... wins": what this party compares, and 0 without a Hero who escaped. A tie, one at 0 too, names no winner, so the
   * total Coin Value decides (12015, R-332), and then the printed Tiebreaker.
   */
  escapedWith(side: Side, mine = this.worth(side)): number { this.escapes = true; return this.escaped(side).length ? mine : 0; }
  /** Set by `escapedWith`: these Victory Conditions name no winner for a tie. */
  escapes = false;
  /** Total HP left to a party. */
  hp(side: Side): number { return this.heroes(side).reduce((n, u) => n + (on(u) || u.at === 'escaped' ? Math.max(0, u.hp) : 0), 0); }
}
export const account = (s: State, side: Side, kinds: string[] = []): number => ((party(s, side)?.coins ?? []) as Coin[]).reduce((n, c) => n + (!kinds.length || kinds.includes(c.kind ?? 'other') ? c.n + (c.worth ?? 0) : 0), 0);
const pays = (c: Coin): number => c.n;

/* ------------------------------------------------------------- the reckoning */

/** Which Secondary Objectives has the party completed? One is when the party first gains any of its Reward (14841). */
export function secondaryDone(s: State, id: string): boolean {
  if ((s.scen.$sec as Record<string, Json> | undefined)?.[id] !== undefined || SCN.secondaries.get(id)?.hazard) return true;
  return s.parties.some((p) => ((p?.coins ?? []) as Coin[]).some((c) => c.ent === id));
}
/** The same once `winner` has won: a Reward that only the end decides (`SecondaryDef.late`) is paid after the grade, and counts for it. */
export const completed = (s: State, id: string, winner: Side | -1): boolean => secondaryDone(s, id) || (winner >= 0 && !!SCN.secondaries.get(id)?.late?.(new J(s, DEF.of(s)!, true), winner as Side));
export interface Line { why: string; n: number; worth?: number; items?: Coin['items']; kind?: string; ent?: string; kept: boolean; /** Banked during play, so that a Costly Victory does not cut it (Q20). */ safe?: boolean }
/** 10.5.11: what is banked, line by line. */
function settle(s: State, side: Side, keep: (c: Coin) => boolean, part = 1): { coins: number; items: NonNullable<Coin['items']>; lines: Line[]; cut: number } {
  const lines: Line[] = [], items: NonNullable<Coin['items']> = [];
  let n = 0, safe = 0;
  for (const c of (party(s, side)?.coins ?? []) as Coin[]) {
    // "These coin rewards" (14851, Q20): what was banked at once is not among them.
    if (c.banked) safe += pays(c);
    const kept = c.banked || keep(c), was = !!c.banked;
    c.banked = kept;
    if (kept) { n += pays(c); items.push(...(c.items ?? []).map((x) => ({ ...x }))); }
    lines.push({ why: c.why, n: c.n, ...(c.worth ? { worth: c.worth } : {}), ...(c.items ? { items: c.items } : {}), ...(c.kind ? { kind: c.kind } : {}), ...(c.ent ? { ent: c.ent } : {}), ...(was ? { safe: true } : {}), kept });
  }
  const all = part === 1 ? n : safe + Math.floor((n - safe) * part);
  return { coins: all, items, lines, cut: n - all };
}
const OUT = ['loot', 'objective'];
/** What named the winner: the objective, the scenario's own count (which is `count`, as it was compared), or the Tiebreaker. */
export type How = 'objective' | 'count' | 'tie';
/** Writes the result: grade, why, and each party's account. */
export function finishWith(g: G, winner: Side | -1, grade: string, why: string, how: { by?: How; count?: number[] } = {}): void {
  const s = g.s;
  if (s.scen.$over) return;
  tallyLoot(s);
  const pve = s.opts.mode === 'pve';
  const acc = SIDES.map((x) => {
    if (!party(s, x)) return null;
    if (!pve) return settle(s, x, () => grade !== 'conceded' || x === winner);
    return settle(s, x, (c) => (grade === 'major' || grade === 'costly' ? true : grade === 'withdrawal' ? OUT.includes(c.kind ?? '') : false), grade === 'costly' ? 3 / 4 : 1);
  });
  const o: Outcome = { winner, grade, why, coins: [acc[0]?.coins ?? 0, acc[1]?.coins ?? 0], detail: { accounts: acc as unknown as Json, secondaries: ((s.scen.sec ?? []) as string[]).map((id) => ({ id, done: completed(s, id, winner) })) as unknown as Json, round: s.round, ...how } };
  conclude(g, o);
}
/** 14818: whoever stands in a legal extraction zone at the moment the scenario ends is extracted, with what they carry. */
function evacuate(g: G): void {
  const s = g.s;
  for (const h of party(s, 0)!.heroes) {
    const u = s.units[h], x = on(u) && u.hp > 0 ? EXITS.of(s, u) : null, free = x?.kind === 'core' ? x.free ?? (x.cost === 0 ? x.cells : []) : [];
    if (x && free.length && cells(s, u).some((q) => free.includes(q))) EXITS.go(g, u, x.kind);
  }
}
/** The whole look at the adventure: does it end now, and how? */
/** An act whose program gives HP to somebody else. */
const heals = (l: unknown): boolean => Array.isArray(l) ? l.some(heals) : !!l && typeof l === 'object' && (((l as Op).op === 'heal' && (l as { to?: unknown }).to !== 'self') || Object.values(l).some(heals));
/**
 * 11111, 14935, 14939: in solo and cooperative play, the Heroes are not all defeated "while an ally still on the battlefield can revive one of them".
 * The strictest reading: a combatant of the party who is up, with an act of their own that restores HP to somebody else, and a Knocked Out Hero on the battlefield who can regain HP (1937).
 */
export const canRevive = (s: State, side: Side): boolean => s.units.some((h) => h.kind === 'hero' && h.side === side && on(h) && h.hp <= 0 && canHeal(s, h) === null)
  && s.units.some((u) => u.side === side && u.kind !== 'thing' && u.kind !== 'monster' && on(u) && u.hp > 0 && !u.x?.inert && entries(s, u.id).some((e) => e.r.acts.some((a) => heals(a.spec.do))));
export function verdict(g: G, atEnd: boolean): void {
  const s = g.s, def = DEF.of(s);
  if (!def || s.scen.$over || s.phase === 'setup' || !s.parties[0]) return;
  tallyLoot(s);
  const j = new J(s, def, atEnd, g), fail = s.scen.$fail as string | undefined;
  if (j.pve) {
    if (fail) return finishWith(g, -1, 'catastrophe', fail);
    if (j.last) evacuate(g);
    const done = def.judge.done(j), out = j.out(0).length;
    if (done && out >= j.need) {
      evacuate(g); def.judge.pay?.(j); def.judge.prize?.(j, 0); s.scen.$paid = 1; const all = ((s.scen.sec ?? []) as string[]).every((id) => completed(s, id, 0)); return finishWith(g, 0, all ? 'major' : 'costly', all ? 'The objective is complete, and so is every Secondary Objective.' : 'The objective is complete, and a Secondary Objective is not.'); }
    // Once the last round is over nobody revives anybody any more.
    if (j.left(0).length === 0 && (j.last || !canRevive(s, 0))) {
      // D-1140 (owner): in the Triumph Finale this is a Defeat (15868); RC532: "The party also loses if no Hero remains on the battlefield before it has won." (15980)
      if (j.escaped(0).length > 0 && def.id.startsWith('tobj.')) return finishWith(g, -1, 'catastrophe', 'No Hero remains on the battlefield, and the party has not won.');
      if (j.escaped(0).length > 0) return finishWith(g, -1, 'withdrawal', done ? 'Too few Heroes left by the scenario\'s own route.' : 'Every Hero who still stood has left the battlefield.');
      // 14833, R-44: every allied Hero is Defeated.
      return finishWith(g, -1, 'catastrophe', 'Every Hero has fallen.');
    }
    const lost = done ? null : def.judge.lost?.(j) ?? null;
    if (lost) return finishWith(g, -1, 'catastrophe', lost);
    // Too few Heroes left to meet the extraction requirement is no defeat: it is looked at when the adventure would be won, or ends (15015).
    if (j.last) return finishWith(g, -1, 'catastrophe', `Round ${def.rounds} is over, and ${done ? 'too few Heroes have been extracted' : 'the objective is not complete'}.`);
    return;
  }
  const why = def.judge.ends?.(j) ?? (j.sides().every((x) => j.gone(x)) ? 'No Hero is left on the battlefield.' : j.last ? `Round ${def.rounds} is over.` : null);
  if (why === null) return;
  def.judge.pay?.(j);
  const w = def.judge.winner?.(j) ?? null;
  // What the winner gains comes after the comparison that made them the winner.
  const won = (x: Side | -1, by: How, count?: number[]): void => { def.judge.prize?.(j, x); finishWith(g, x, x < 0 ? 'draw' : 'win', why, { by, ...(count ? { count } : {}) }); };
  if (w === 0 || w === 1) return won(w, 'objective');
  const total = SIDES.map((x) => (party(s, x) ? def.judge.total?.(j, x) ?? j.worth(x) : -1));
  if (total[0] !== total[1]) return won(total[0] > total[1] ? 0 : 1, 'count', total);
  if (j.escapes) { const all = SIDES.map((x) => (party(s, x) ? j.worth(x) : -1)); if (all[0] !== all[1]) return won(all[0] > all[1] ? 0 : 1, 'count', all); }
  const t = SIDES.map((x) => (party(s, x) ? def.judge.tie(j, x) : -1));
  won(t[0] === t[1] ? -1 : t[0] > t[1] ? 0 : 1, 'tie', total);
}
const plain = JUDGE.fallen;
JUDGE.check = (g) => verdict(g, false);
JUDGE.fallen = (g, gone) => { if (DEF.of(g.s)) verdict(g, false); else plain(g, gone); };
JUDGE.round = (g) => verdict(g, true);
/** What a scenario's progress panel shows. */
export function progress(s: State): { label: string; n: number; of?: number; side?: Side }[] {
  const def = DEF.of(s);
  return def?.judge.progress?.(new J(s, def)) ?? [];
}
/** What would happen if this Hero left now, by the way that is open to them where they stand: for the warning on the button. It is tried on a copy. */
export function leavingEnds(s: State, u: Uid): string | null {
  const def = DEF.of(s);
  if (!def || s.opts.mode !== 'pve') return null;
  // Only the scenario's own route counts for the extraction (12558), and what they carry can be what the objective still lacks.
  const g = new G(cloneState(s)), x = EXITS.of(g.s, g.s.units[u]);
  if (x) EXITS.go(g, g.s.units[u], x.kind);
  const j = new J(g.s, def), rest = j.left(0).filter((y) => y.id !== u), won = !!x && def.judge.done(j) && j.out(0).length >= j.need;
  if (!rest.length && canRevive(g.s, 0)) return null;
  if (!rest.length) return won ? null : def.id.startsWith('tobj.') ? 'Nobody else is left, so the campaign ends in defeat.' : 'The adventure ends as a Withdrawal.';
  return won ? 'The adventure ends with your victory. Whatever the others still carry is lost.' : null;
}
/** Is there a way out of the battlefield now, for any Hero who gets to it? A route that opens later is none yet (14820, R-58). */
export function wayOpen(s: State): boolean {
  const up = s.units.filter((u) => u.kind === 'hero' && u.side === 0 && u.hp > 0 && on(u));
  return up.some((u) => EXITS.of(s, u)) || up.some((u) => s.map.type.some((_, q) => EXITS.of(s, { ...u, sq: q })));
}
/** Once it is over: did this party win by doing what its objective asks, and not by Coins alone? */
export function objectiveMet(s: State, side: Side): boolean {
  const def = DEF.of(s), o = s.over;
  if (!def || !o || o.winner !== side) return false;
  if (s.opts.mode === 'pve') return true;
  return o.grade !== 'conceded' && (def.judge.met?.(new J(s, def), side) ?? (!def.judge.winner || (o.detail as { by?: How } | undefined)?.by === 'objective'));
}
/** What decided between two parties, by this scenario's own count: what it compares, and then its Tiebreaker. For the report. */
export function reckoned(s: State): { total: number[]; tie: number[] } | null {
  const def = DEF.of(s);
  if (!def) return null;
  const j = new J(s, def);
  return { total: SIDES.map((x) => def.judge.total?.(j, x) ?? j.worth(x)), tie: SIDES.map((x) => def.judge.tie(j, x)) };
}
