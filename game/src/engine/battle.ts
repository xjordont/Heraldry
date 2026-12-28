// The round: Initiative, the two phases, activations, universal actions, and what follows when someone leaves play (chapters 3 and 4).
import { defOps, take, type G } from './core.ts';
import { C } from './content.ts';
import { dropItem, hold, keeps, type Hands } from './actors.ts';
import { ASSAULT, offend, anyReact, closeSrc, costOf, useItems, ctx, ectx, openSrc, type CheckResult, type Ctx } from './flow.ts';
import { LEAVE, defeat, die, leave } from './hp.ts';
import { atkOpts, LOST, targetNo, tripSrc, unhide } from './attack.ts';
import { actCtx, actPath, castCtx, holderOf, settleNames, specsOf } from './cast.ts';
import { HIDE } from './ops.ts';
import { AUTO } from './target.ts';
import { arrive, settle, speedOf, stir, wakeCheck, wakeGroup, type Mode } from './move.ts';
import { bandsFlat, canPlace, emptyOcc, nearestPlaces, sunk } from './geom.ts';
import { did, isGoal, mayCarry, unbody, unlay, unled, useCaps, useOne } from './object.ts';
import { G2, adj, besideObj, dist, occ, on, view } from './space.ts';
import { ability, allied, amount, best, calm, curbedBy, flag, hasCond, mods, moved, paid, price, spurns, sum, tidy, touch, type Applied, type Part } from './query.ts';
import { addCond, attach, cond, detach, endCond, endZone, expire, felled, firedNat, freeAp, gainAp, heal, helpless, human, isEnemy, keepPoison, shake, sideOrder, spendAp, spendNrg, steered, touchUsed } from './unit.ts';
import type { ActionDecl, Choice, GroupState, Json, Obj, Outcome, PartyState, Sel, Side, Sq, State, TargetSpec, Uid, Unit, Window } from './types.ts';

/* ------------------------------------------------------------------- facts */

export const fielded = (u: Unit): boolean => u.at === 'in' || u.at === 'swallowed';
export const party = (s: State, side: Side): PartyState | null => s.parties[side] ?? null;
/** The Party Leader, or whoever takes that part while the Leader is off the board (3.2). */
export const leaderOf = (s: State, side: Side): Unit | null => { const p = party(s, side); return p && p.leader >= 0 && on(s.units[p.leader]) ? s.units[p.leader] : null; };
export const apMaxOf = (s: State, u: Unit): number => (u.apMax <= 0 ? 0 : Math.max(0, u.apMax + sum(s, 'apMax', u.id)));
/** 3.3: may this combatant be chosen to activate? */
export function eligible(s: State, u: Unit): boolean {
  if (!fielded(u) || u.kind === 'monster' || u.acted || u.acting || u.hp <= 0) return false;
  return u.ap >= 1 || hasCond(u, 'stunned') || hasCond(u, 'sleeping');
}
export const hostile = (s: State, u: Unit): Unit[] => s.units.filter((x) => x.at === 'in' && x.hp > 0 && isEnemy(s, u, x));
/** Somebody else chooses the targets of what `u` has declared (7443). True: they are being asked, and `redone` takes their answer. */
function retarget(g: G, f: { step: number; v: Record<string, any> }, u: Unit): boolean {
  const s = g.s, k = steered(s, u, 'targets'), a = f.v.a as ActionDecl;
  if (!k) return false;
  const by = s.units[k.en.own], title = `${u.name}: choose their target`;
  if (a.k === 'attack') {
    if (a.sweep) return false;
    const l = s.units.filter((t) => !targetNo(s, u, t, { ...a, t: [t.id] }) && apFor(s, u, 'attack', { tgt: t.id }) <= freeAp(u));
    if (l.length < 2) return false;
    f.step = 5;
    g.ask(by.side, 'units', u.id, title, l.map((t): Choice => ({ id: String(t.id), label: t.name, u: t.id })), { ent: C.rules.get(k.en.r.path)?.ent });
    return true;
  }
  let specs: TargetSpec[] = [], c: Ctx;
  if (a.k === 'power') { specs = specsOf(C.powers.get(a.p)!.spec, a.emp ?? -1); c = settleNames(s, castCtx(a.p, u, a.emp ?? -1, a.opts)); }
  else if (a.k === 'ability') { const x = C.acts.get(actPath(a.r))!; specs = x.spec.target ?? []; c = actCtx(s, u, x, a.opts, undefined, holderOf(a.r)); } else return false;
  if (!specs.some((t) => t.t !== 'self' && t.t !== 'item')) return false;
  f.step = 5;
  g.push('sel', { u: u.id, specs, c, title, ask: by.id, ent: C.rules.get(k.en.r.path)?.ent });
  return true;
}
function redone(s: State, u: Unit, f: { v: Record<string, any> }, x: string[] | Sel[] | null): void {
  const a = f.v.a as ActionDecl;
  if (!x) return;
  if (a.k === 'attack') { const t = x.map(Number), can = atkOpts(s, u, { ...a, t }).map((o) => o.id); f.v.a = { ...a, t, ...(a.opts ? { opts: a.opts.filter((o) => o.startsWith('type:') || o.startsWith('coat:') || can.includes(o)) } : {}) }; } else f.v.a = { ...a, sel: x };
}

/** 1195: a universal action that a rule makes free is a 0 AP action, once in each activation. */
export const freeOnce = (u: Unit, kind: string, ap: number): string | null => (ap <= 0 && u.used[`act:free:${kind}`] ? 'Once each activation.' : null);
/** AP for a universal action after every rule that changes it. */
export function apFor(s: State, u: Unit, kind: string, x: { base?: number; ent?: string; tgt?: Uid } = {}, used?: Applied[]): number {
  const ap = (kind === 'stand' ? best(s, 'standCost', u.id, 'min', {}, used) : null) ?? x.base ?? 1;
  return price(s, 'costAp', u.id, ap, 0, { tgt: x.tgt, e: { kind, ent: x.ent ?? `act.${kind}`, ap } }, used);
}

/** What a declared action was, for the hook `actionDone`: waking, bandages, and changing gear are Interacts too. Null for what is no action. */
function doneAs(s: State, u: Unit, a: ActionDecl): Record<string, unknown> | null {
  switch (a.k) {
    case 'drop': return null;
    case 'wake': case 'bandage': case 'gear': return { kind: 'interact', ent: 'act.interact' };
    case 'interact': return { kind: 'interact', ent: C.acts.get(a.how)?.ent };
    case 'power': return { kind: 'power', ent: a.p };
    case 'ability': { const x = C.acts.get(a.r.split('@')[0]); return { kind: x?.spec.interact ? 'interact' : 'ability', ent: x?.ent }; }
    case 'scroll': case 'item': return { kind: a.k === 'item' && C.uses.get(u.items[a.i]?.e)?.spec.interact ? 'interact' : a.k, ent: u.items[a.i]?.e };
    case 'attack': case 'trip': return { kind: a.k, ent: `act.${a.k}`, with: a.w };
    default: return { kind: a.k, ent: `act.${a.k}` };
  }
}
/** Set by legal.ts: why this Push or Trip cannot have that target. */
export const SHOVE: { no: (s: State, u: Unit, a: Extract<ActionDecl, { k: 'push' | 'trip' }>, t: Unit) => string | null } = { no: () => null };
/** The Check of a Trip is made with the weapon, or with bare hands at -1. */
export const tripFacts = (w: number): Record<string, unknown> => ({ with: w, weapon: w >= 0 ? 1 : 0 });
/** The Check that treats a Severed Artery (1826). */
export const BANDAGE = { ab: 'INT' as const, e: { about: ['wound'] } };
/** Successful Bandages: Bleeding ends (1862, 4648), and a Severed Artery no longer kills (1826). */
function bandaged(g: G, t: Unit, by: Uid): void {
  if (!spurns(g.s, t.id, by, 'cond')) endCond(g, t, 'bleeding', { why: 'Bandages', explicit: true, by });
  if (t.x?.artery) { delete t.x.artery; g.emit('note', { k: 'artery', u: t.id, by }); }
}

/* -------------------------------------------------- what other modules add */

/** Set by legal.ts: is there an action that costs nothing, and what is the most that is still possible: an action that costs AP, only free ones, or none? */
export const MENU: { free: (g: G, u: Unit) => boolean; left: (g: G, u: Unit) => 'paid' | 'free' | 'none' } = { free: () => false, left: () => 'paid' };
/** Set by src/monsters: what a Monster does before their start-of-activation abilities (7786, 1960): Prone ends, spent Recharge abilities roll, and the Primary Target is chosen. */
export const MON: { start: (g: G, u: Unit, later: boolean) => void } = { start: () => {} };
/**
 * Set by the scenario module: scoring and round limits (3.5, step 4), the result when a party is finished, and the look at the objective after
 * every action and every activation.
 */
export const JUDGE: { round: (g: G) => void; /** `gone`: somebody has left the battlefield, and is not only down. */ fallen: (g: G, gone: boolean) => void; check: (g: G) => void } = { round: () => {}, fallen: (g, gone) => { if (gone) fallen(g); }, check: () => {} };

/* ---------------------------------------------------------- Relentless Assault */

interface Assault { q: Uid[]; done: Uid[]; /** Bosses who have already answered the first trigger in `q`: every end of an activation opens a new queue. */ now?: Uid[] }
const boss = (s: State): Unit[] => s.units.filter((u) => u.mon?.boss && on(u) && !u.still);
const ra = (s: State): Assault => (s.scen.$ra ??= { q: [], done: [] } as any) as unknown as Assault;
ASSAULT.check = (g, u) => {
  const s = g.s;
  if (u.kind !== 'hero' || !boss(s).some((b) => isEnemy(s, b, u))) return;
  const a = ra(s);
  if (a.done.includes(u.id)) return;
  a.done.push(u.id); a.q.push(u.id);
};
/** Summons that activate as soon as this combatant's activation has ended (-1: nobody's). */
interface Soon { u: Uid; w: Uid; /** In which activation of theirs. */ n: number }
const nowList = (s: State): Soon[] => (s.scen.$now ??= []) as unknown as Soon[];
/** 5342: a Summon's activation right after that of its caster, or after the current one if the caster is not the one who acts. */
export const soon = (s: State, u: Uid): void => { const by = Number(s.units[u].x?.own ?? -1), w = by >= 0 && s.units[by].acting ? by : s.active; nowList(s).push({ u, w, n: s.units[w]?.acts ?? 0 }); };

/* ------------------------------------------------------------- leaving play */

/** The nearest square to `at` where an object can lie: no terrain that stops everyone, and no other object. Combatants do not matter (11027). */
export function freeNear(s: State, at: Sq, but?: Obj): Sq {
  const g = G2(s), taken = new Set(s.objs.filter((o) => o !== but && !o.gone && o.held < 0 && o.sq >= 0).map((o) => o.sq)), none = emptyOcc(g.w, g.h);
  if (canPlace(g, none, at, 1) && !taken.has(at)) return at;
  return nearestPlaces(g, none, 1, { sq: at, sz: 1 }, { ok: (q) => !taken.has(q) })[0] ?? at;
}
/** Set by src/scenarios/objects.ts: loot that somebody has taken up or put down, and an unbanked item that is picked up from the ground again (R-54). */
export const FOUND: { up: (g: G, u: Unit, o: Obj) => void; down: (g: G, u: Unit, o: Obj) => void } = { up: () => {}, down: () => {} };
export function dropObj(g: G, u: Unit, o: Obj, sq: Sq = u.kind === 'summon' || o.x?.here || o.kind === 'item' ? u.sq : freeNear(g.s, u.sq, o)): void {
  FOUND.down(g, u, o);
  o.held = -1; o.sq = sq; o.z = u.z;
  if (u.side < 2) o.owner = u.side;
  u.carry = u.carry.filter((x) => x !== o.id);
  touch(g.s); moved(g.s);
  g.emit('drop', { u: u.id, obj: o.id, sq, name: o.name });
  g.fire('dropped', { u: u.id, e: { obj: o.id, kind: o.kind } });
}
export function takeObj(g: G, u: Unit, o: Obj): void {
  // 2.5.1: an allied Summon drops at once, in its space, what no rule lets it carry. It has not picked it up.
  const no = u.kind === 'summon' && u.side !== 2 && !mayCarry(g.s, u);
  o.held = u.id; o.sq = -1; delete o.z;
  u.carry.push(o.id);
  if (no) return dropObj(g, u, o);
  // What it was as terrain goes with it (4167).
  unlay(g, o); unbody(g.s, o);
  touch(g.s); moved(g.s);
  FOUND.up(g, u, o);
  g.emit('pickup', { u: u.id, obj: o.id, name: o.name });
  g.fire('pickedUp', { u: u.id, e: { obj: o.id, kind: o.kind } });
}
LEAVE.gone = (g, u, how, by) => {
  const s = g.s;
  if (how !== 'escaped') for (const id of [...u.carry]) { const o = s.objs.find((x) => x.id === id); if (o) dropObj(g, u, o); }
  for (const z of [...s.zones]) if (z.on === u.id) endZone(g, z, 'its bearer is gone');
  for (const x of s.units) if (x.at === 'swallowed' && x.by === u.id) g.then('back', { u: x.id, sq: u.sq, sz: u.sz });
  moved(s);
  g.fire('removed', { u: u.id, by, e: { how, kind: u.kind } });
  s.scen.$fell = 2;
};
LEAVE.down = (g, u) => {
  // 12371: whoever they led stops following them.
  for (const x of g.s.units) if (x.x?.with === u.id) unled(g, x);
  for (const id of [...u.carry]) { const o = g.s.objs.find((x) => x.id === id); if (o && !o.x?.stuck) dropObj(g, u, o); }
  g.s.scen.$fell ??= 1;
};
/** 7625: a Resting Group that suffers damage wakes, unless nobody of it is left. HP loss is not damage (5.4.1). */
LEAVE.harmed = (g, u, by, why = 'damaged') => { if (u.group > 0 && why === 'damaged' && g.s.groups[u.group - 1]?.mild) offend(g, by, g.s.groups[u.group - 1]); if (u.group > 0 && g.s.groups[u.group - 1]?.units.some((i) => g.s.units[i].at !== 'dead' && g.s.units[i].at !== 'gone')) { if (why === 'damaged') stir(g, u, why, by); else wakeGroup(g, u.group, why, by); } };
/** Whether someone's fall decides the adventure is asked once the action that felled them is over, and never in the middle of it. */
function settled(g: G): boolean {
  if (!g.s.scen.$fell) return true;
  const gone = g.s.scen.$fell === 2;
  delete g.s.scen.$fell;
  g.push('fallen', { gone });
  return false;
}
LOST.item = (g, u, i) => dropItem(g.s, u, i);

const standing = (s: State, side: Side): Unit[] => s.units.filter((u) => u.kind === 'hero' && u.side === side && u.hp > 0 && (fielded(u) || u.at === 'banished' || u.at === 'reserve'));
/** 10.5.10, and the same moment in competitive play: every Hero of a party is Defeated, whatever might still have got one of them up (R-44). */
export function fallen(g: G): void {
  const s = g.s;
  const out = [0, 1].map((side) => { const p = party(s, side as Side); return !!p && !standing(s, side as Side).length && !p.heroes.some((h) => s.units[h].at === 'escaped'); });
  if (s.opts.mode === 'pve') { if (out[0]) conclude(g, { winner: -1, grade: 'catastrophe', why: 'Every Hero has fallen.', coins: [0, 0] }); return; }
  if (out[0] && out[1]) conclude(g, { winner: -1, grade: 'draw', why: 'Both parties have fallen.', coins: [0, 0] });
  else if (out[0] || out[1]) conclude(g, { winner: out[0] ? 1 : 0, grade: 'win', why: 'The other party has fallen.', coins: [0, 0] });
}
/** Ends the adventure. */
export function conclude(g: G, o: Outcome): void { if (!g.s.scen.$over) { g.s.scen.$over = 1; g.then('finish', { o }); } }

/* ------------------------------------------------------------- activations */

/** A window for rules that answer the start or the end of an activation. */
function moment(g: G, u: Unit, w: Window): number | null {
  if (!anyReact(g.s, w)) return null;
  const src = openSrc(g, { k: 'rule', by: u.id, ent: 'rule.3-6', name: w === 'actStart' ? 'Activation starts' : 'Activation ends', harmful: false, damaging: false, tg: [u.id], aff: [u.id] });
  g.push('window', { sid: src.id, w, mover: u.id, e: { mover: u.id } });
  return src.id;
}
const away = (u: Unit): boolean => !(fielded(u) || u.at === 'burrowed') || u.hp <= 0;
/** What belongs to one activation of a combatant, set aside while they take another one inside it (1071, 7519). `n` is its number. */
interface Outer { n: number; chain: number; spent: number; used: [string, number][]; x: Record<string, unknown> }
const WITHIN = ['cut', 'moved', 'line', 'ldir', 'trail', 'acts', 'outer'] as const;
const usedIn = (u: Unit, kind: string): [string, number][] => Object.entries(u.used).filter(([k]) => k.startsWith(kind));
const forget = (u: Unit, kind: string): void => { for (const k in u.used) if (k.startsWith(kind)) delete u.used[k]; };
/** No more actions in this activation. */
const over = (u: Unit): boolean => !!u.x?.cut || away(u);
/** Not even its end resolves (1776). */
const ended = (u: Unit): boolean => felled(u) || away(u);
/**
 * What the rules of a side add to its Initiative roll besides INT and SPI, in both modes: those of its combatants on the battlefield, and
 * those of the whole battle, which can ask with e('side') whose roll it is. A name counts once, whoever has it (500, 2648, 14751).
 */
export function initBonus(s: State, side: Side): Part[] {
  const q = { e: { k: 'init', side } }, l = s.units.filter((u) => u.side === side && on(u)), by = new Map<string, Applied>();
  for (const a of l.length ? l.flatMap((u) => mods(s, 'custom', u.id, q)) : mods(s, 'custom', -1, q)) {
    const r = a.en.r, k = `${r.key}|${r.mods.custom!.indexOf(a.m)}${r.spec.stack ? `|${a.en.u}|${a.en.inst?.id ?? ''}` : ''}`, b = by.get(k);
    if (!b || Math.abs(amount(a)) > Math.abs(amount(b))) by.set(k, a);
  }
  return [...by.values()].map((a): Part => ({ n: amount(a), why: a.en.r.name, ent: a.en.r.ent })).filter((p) => p.n);
}
const total = (l: Part[]): number => l.reduce((m, p) => m + p.n, 0);
/** What else rules say of a side's Initiative, as custom questions: Advantage (11418), a second roll to choose from (15420), and in PvE no roll at all, with the Party Phase first (15838). */
function initHas(s: State, side: Side, k: 'initAdv' | 'initTwice' | 'initSkip'): boolean {
  const l = s.units.filter((u) => u.side === side && on(u)).map((u) => u.id);
  return (l.length ? l : [-1]).some((u) => mods(s, 'custom', u, { e: { k, side } }).length > 0);
}
/** "Advantage on its next Initiative roll" (11418) is used up by that roll. */
function initDone(g: G, side: Side): void {
  if (!C.limited.has('custom')) return;
  for (const k of ['initAdv', 'initTwice', 'initSkip']) for (const u of [-1, ...g.s.units.filter((x) => x.side === side && on(x)).map((x) => x.id)]) tidy(g, u, ['custom'], { e: { k, side } });
}
/** The dice of one Initiative roll, or of the two that a side may choose from. The highest die of each counts. */
const initDice = (g: G, side: Side, why: string): number[][] => Array.from({ length: initHas(g.s, side, 'initTwice') ? 2 : 1 }, () => Array.from({ length: initHas(g.s, side, 'initAdv') ? 2 : 1 }, () => g.d(20, why)));

HIDE.now = (g, u) => { const ok = addCond(g, u, 'hidden', { by: u.id, ent: 'act.hide' }); g.fire('actionDone', { u: u.id, e: { kind: 'hide', ent: 'act.hide', ok: ok ? 1 : 0 } }); };
defOps({
  /** What Bandages do to `tgt` after a successful Check, as an op for the program of an item. */
  'x:bandaged'(g, f) { const c = f.v.c as Ctx; g.drop(); if (c.tgt >= 0) bandaged(g, g.s.units[c.tgt], c.own); },
  battle(g, f) {
    const s = g.s;
    if (!settled(g)) return;
    switch (f.step) {
      case 0: f.step = 1; s.phase = 'initiative'; g.emit('game.start', { mode: s.opts.mode, scenario: s.opts.scenario }); g.fire('battleStart', { u: -1 }); return;
      case 1: {
        take(f);
        f.step = 2;
        s.initPrev = s.round > 0 ? s.init : -1;
        s.round++;
        s.phase = 'initiative';
        s.active = -1;
        s.scen.$ra = { q: [], done: [] };
        s.scen.$now = [];
        for (const p of s.parties) if (p) p.passed = false;
        for (const gr of s.groups) gr.acted = false;
        const ap: Record<number, number> = {};
        for (const u of s.units) {
          u.acted = false; delete u.apBonus; u.apHeld = 0; u.nrgHeld = 0; if (u.x) delete u.x.moved;
          // Every space occupied this round (4291).
          if (u.side !== 2 && u.sq >= 0) (u.x ??= {}).been = [u.sq];
          if (u.mon) u.mon.bossActs = 0;
          for (const k in u.used) if (k.startsWith('round:')) delete u.used[k];
          if (fielded(u)) ap[u.id] = u.ap = apMaxOf(s, u);
        }
        touch(s);
        g.emit('round.start', { r: s.round, ap });
        g.push('initiative', {});
        return;
      }
      case 2: {
        take(f);
        f.step = 3;
        expire(g, { t: 'roundStart', r: s.round });
        return;
      }
      case 3: f.step = 4; g.fire('roundStart', { u: -1 }); return;
      case 4: f.step = 5; g.push('queue', {}); return;
      case 5: f.step = 6; g.push(s.monstersFirst ? 'phase.monster' : 'phase.party', {}); return;
      case 6: take(f); f.step = 7; g.push(s.monstersFirst ? 'phase.party' : 'phase.monster', {}); return;
      case 7: take(f); f.step = 8; s.phase = 'end'; s.active = -1; g.emit('phase', { k: 'end' }); g.fire('roundEnd', { u: -1 }); return;
      case 8: {
        f.step = 9;
        // Wherever they are, in the belly of a Monster too (1826, 14440).
        for (const u of s.units) if (u.at !== 'dead' && u.at !== 'gone' && u.hp <= 0 && Number(u.x?.artery ?? 1e9) <= s.round) die(g, u, 'has bled out from a Severed Artery');
        return;
      }
      case 9: {
        f.step = 10;
        expire(g, { t: 'roundEnd', r: s.round });
        for (const u of s.units) if (u.thp > 0) { g.emit('thp', { u: u.id, was: u.thp, now: 0, why: 'the round ends' }); u.thp = 0; }
        return;
      }
      case 10: f.step = 11; g.push('queue', {}); return;
      case 11: {
        f.step = 12;
        for (const u of s.units) { u.ap = 0; u.apHeld = 0; }
        g.emit('round.end', { r: s.round });
        JUDGE.round(g);
        return;
      }
      default: take(f); f.step = 1; return;
    }
  },

  /** 3.2, and 10.5.4 in solo and cooperative play. */
  initiative(g, f) {
    const s = g.s, v = f.v;
    if (s.opts.mode === 'pve') {
      s.init = 0;
      s.turn = 0;
      if (f.step === 0 && initHas(s, 0, 'initSkip')) { s.monstersFirst = false; initDone(g, 0); g.emit('note', { k: 'first', side: 0 }); return g.drop(); }
      const parts = initBonus(s, 0), n = total(parts);
      if (f.step === 0) {
        f.step = 1;
        const d = v.d = initDice(g, 0, 'Initiative'), l: number[] = d.map((x: number[]) => Math.max(...x));
        v.r = Math.max(...l);
        // Either phase order can be the preferred one, so the party says which roll it keeps.
        if (l.some((x) => x + n < 12) && l.some((x) => x + n >= 12)) return g.ask(0, 'pick', party(s, 0)?.leader ?? -1, 'Which Initiative roll do you keep?', l.map((x, i): Choice => ({ id: String(i), label: `1d20 = ${x}: ${x + n < 12 ? 'the Monsters act first' : 'your party acts first'}` })), { ent: 'rule.10-5-4' });
      }
      const kept = take(f);
      if (Array.isArray(kept)) v.r = Math.max(...v.d[Number(kept[0])]);
      const r = v.r as number;
      s.monstersFirst = r + n < 12;
      initDone(g, 0);
      g.emit('initiative', { mode: 'pve', r, d: v.d.flat(), n, parts, total: r + n, need: 12, first: s.monstersFirst ? 'monster' : 'party', ent: 'rule.10-5-4' });
      return g.drop();
    }
    s.monstersFirst = !!s.scen.$monstersFirst;
    const sides: Side[] = [0, 1];
    if (f.step < 2) {
      if (f.step === 1) { v.who[v.i] = Number((take(f) as string[])[0]); v.i++; f.step = 0; }
      v.who ??= []; v.i ??= 0;
      while (v.i < 2) {
        const side = sides[v.i], l = leaderOf(s, side);
        if (l) { v.who[v.i++] = l.id; continue; }
        const hs = s.units.filter((u) => u.kind === 'hero' && u.side === side && on(u));
        if (hs.length <= 1) { v.who[v.i++] = hs[0]?.id ?? -1; continue; }
        f.step = 1;
        return g.ask(side, 'units', -1, 'Who rolls Initiative while the Party Leader is away?', hs.map((u): Choice => ({ id: String(u.id), label: `${u.name} (INT + SPI: ${ability(s, u, 'INT') + ability(s, u, 'SPI')})`, u: u.id })), { ent: 'rule.3-2' });
      }
      const rolls = v.who.map((w: Uid, i: number) => { const u = w >= 0 ? s.units[w] : null, d = initDice(g, sides[i], `Initiative, ${party(s, sides[i])?.name ?? `side ${i + 1}`}`).flat(), r = Math.max(...d), parts = [...(u ? (['INT', 'SPI'] as const).map((k): Part => ({ n: ability(s, u, k), why: k, ent: '' })) : []), ...initBonus(s, sides[i])], n = total(parts); return { u: w, side: sides[i], r, d, n, parts, total: r + n }; });
      let win = rolls[0].total === rolls[1].total ? -1 : rolls[0].total > rolls[1].total ? 0 : 1, why = '';
      if (win < 0 && v.who[0] >= 0 && v.who[1] >= 0) { const a = ability(s, s.units[v.who[0]], 'DEX'), b = ability(s, s.units[v.who[1]], 'DEX'); if (a !== b) { win = a > b ? 0 : 1; why = 'higher DEX'; } }
      if (win < 0 && s.initPrev !== -1) { win = s.initPrev; why = 'won it last round'; }
      g.emit('initiative', { mode: 'pvpve', rolls, winner: win, why, ent: 'rule.3-2' });
      if (win < 0) { f.step = 0; return; }
      for (const x of sides) initDone(g, x);
      s.init = win as Side;
      f.step = 2;
      return g.ask(s.init, 'initiative.order', -1, 'You win Initiative. Which party activates first?', sides.map((x): Choice => ({ id: String(x), label: party(s, x)?.name ?? `Side ${x + 1}` })), { ent: 'rule.3-2' });
    }
    s.turn = Number((take(f) as string[])[0]) as Side;
    g.emit('note', { k: 'first', side: s.turn });
    g.drop();
  },

  /** 3.3: sides alternate, one combatant at a time, until all have Passed. */
  'phase.party'(g, f) {
    const s = g.s;
    switch (f.step) {
      case 0: f.step = 1; s.phase = 'party'; g.emit('phase', { k: 'party', first: s.turn }); g.fire('partyPhaseStart', { u: -1 }); return;
      case 1: {
        take(f);
        const ps = s.parties.filter((p): p is PartyState => !!p && !p.passed);
        if (!ps.length) { f.step = 4; return; }
        const p = ps.find((x) => x.side === s.turn) ?? ps[0];
        s.turn = p.side;
        const l = s.units.filter((u) => u.side === p.side && eligible(s, u));
        if (!l.length) { p.passed = true; g.emit('pass', { side: p.side }); s.turn = (1 - p.side) as Side; return; }
        f.step = 2;
        if (l.length === 1) { f.v.$ = [String(l[0].id)]; return; }
        return g.ask(p.side, 'activate', -1, 'Choose who activates', l.map((u): Choice => ({ id: String(u.id), label: u.name, u: u.id })), { ent: 'rule.3-3-1' });
      }
      case 2: { const u = Number((take(f) as string[])[0]); f.step = 3; g.push('activation', { u }); return; }
      case 3: take(f); f.step = 1; s.turn = (s.parties.length > 1 && s.parties[1] ? 1 - s.turn : s.turn) as Side; return;
      case 4: f.step = 5; g.fire('partyPhaseEnd', { u: -1 }); return;
      default: return g.pop();
    }
  },

  /** 3.4: Awake groups in ascending order, their Monsters in random order. */
  'phase.monster'(g, f) {
    const s = g.s, v = f.v;
    switch (f.step) {
      case 0: f.step = 1; s.phase = 'monster'; s.active = -1; g.emit('phase', { k: 'monster' }); g.fire('monsterPhaseStart', { u: -1 }); return;
      case 1: f.step = 2; wakeCheck(g); return;
      case 2: {
        take(f);
        const gr = s.groups.find((x) => x.awake && !x.acted && ready(s, x).length > 0);
        if (!gr) { f.step = 4; return; }
        v.n = gr.n; f.step = 3;
        g.emit('note', { k: 'group', n: gr.n, name: gr.name });
        return;
      }
      case 3: {
        take(f);
        const gr = s.groups[v.n - 1], l = ready(s, gr);
        if (!l.length) { gr.acted = true; f.step = 2; return; }
        // 16376: the wolves of the teaching game go in number order.
        const u = s.rules.monsterAi === 'learn' ? l[0] : l[g.rd(l.length, `Group ${gr.n}: who activates next`, l.map((x) => x.name))];
        g.push('activation', { u: u.id });
        return;
      }
      case 4: f.step = 5; g.fire('monsterPhaseEnd', { u: -1 }); return;
      default: return g.pop();
    }
  },

  /** One activation of anyone (3.3.1, 3.4.3). v: { u, extra?, assault? }. */
  activation(g, f) {
    const s = g.s, v = f.v, u = s.units[v.u];
    if (!settled(g)) return;
    switch (f.step) {
      case 0: {
        if (away(u)) return g.pop(0);
        // An activation of the same combatant inside this one, or of somebody else: the first goes on after it with all of its limits.
        if (u.acting) { v.outer = { n: u.acts, chain: u.chain, spent: u.spentAp, used: usedIn(u, 'act:'), x: Object.fromEntries(WITHIN.filter((k) => u.x?.[k] !== undefined).map((k) => [k, u.x![k]])) } satisfies Outer; (u.x ??= {}).outer = u.acts; }
        if (s.active >= 0) v.turns = s.units.flatMap((y) => usedIn(y, 'turn:').map(([k, n]) => [y.id, k, n]));
        if (u.x) { delete u.x.cut; delete u.x.moved; delete u.x.line; delete u.x.trail; delete u.x.acts; }
        v.was = s.active;
        s.active = u.id;
        u.acting = true; u.acts++; u.chain = 0; u.spentAp = 0;
        forget(u, 'act:');
        for (const y of s.units) forget(y, 'turn:');
        let back = false;
        for (const w of u.weapons) if (w.out) { delete w.out; back = true; }
        for (const it of u.items) if (it.out) { delete it.out; back = true; }
        if (u.mon) { u.mon.shakenNow = !!u.mon.shaken; if (u.mon.shaken && !u.mon.boss) u.mon.shakenRoll = true; u.mon.shaken = false; v.later = u.mon.boss && (u.mon.bossActs ?? 0) > 0 ? 1 : 0; u.mon.bossActs = (u.mon.bossActs ?? 0) + 1; }
        // 10258, D-718: an enemy zone or Aura that would restrict the Boss gives this activation the penalty instead.
        if (u.mon?.boss) { const why = curbedBy(s, u); if (why) { shake(g, u, why); u.mon.shaken = false; } }
        touch(s);
        g.emit('act.start', { u: u.id, ap: u.ap, extra: !!v.extra, assault: v.assault, later: !!v.later, returns: back });
        if (u.x?.surge) { delete u.x.surge; gainAp(g, u, 1, 'Adrenaline Surge'); }
        f.step = 1;
        expire(g, { t: 'actStart', u: u.id, n: u.acts });
        return;
      }
      case 1: f.step = 2; if (u.kind === 'monster') MON.start(g, u, !!v.later); g.fire('actStart', { u: u.id, e: { later: v.later ?? 0 } }); return;
      case 2: { f.step = 3; if (over(u)) return; const id = moment(g, u, 'actStart'); if (id !== null) v.sid = id; return; }
      case 3: {
        take(f);
        if (v.sid !== undefined) { const x = g.srcOpt(v.sid); if (x) closeSrc(g, x); delete v.sid; }
        f.step = 4;
        if (u.kind !== 'monster') return;
        f.step = 6;
        if (over(u)) return;
        if (hasCond(u, 'prone')) endCond(g, u, 'prone', { why: 'gets up' });
        if (helpless(s, u)) { g.emit('note', { k: 'helpless', u: u.id }); return; }
        g.push('ai', { u: u.id, later: v.later ?? 0 });
        return;
      }
      case 4: {
        // The combatant's own actions, one after the other.
        take(f);
        JUDGE.check(g);
        if (s.scen.$over) return;
        if (over(u) || helpless(s, u)) { f.step = 6; return; }
        // 3.3.1: whoever can perform no action goes on to the end. At least 1 AP must be spent only while an action that costs AP is possible.
        const left = MENU.left(g, u);
        if (left === 'none') { f.step = 6; return; }
        f.step = 5;
        return g.ask(u.side, 'act', u.id, u.name, [], { domain: 'act', ent: 'rule.4-2', ctx: { end: u.spentAp > 0 || left !== 'paid' } });
      }
      case 5: {
        const a = take(f) as ActionDecl;
        if (!a || Array.isArray(a) || a.k === 'end') { f.step = 6; return; }
        f.step = 4;
        g.push('do', { u: u.id, a });
        return;
      }
      case 6: {
        take(f);
        f.step = 7;
        v.cut = ended(u) ? 1 : 0;
        if (v.cut) keepPoison(u); else g.fire('actEnd', { u: u.id, e: { later: v.later ?? 0 } });
        return;
      }
      case 7: { f.step = 8; if (ended(u)) return; const id = moment(g, u, 'actEnd'); if (id !== null) v.sid = id; return; }
      case 8: {
        take(f);
        if (v.sid !== undefined) { const x = g.srcOpt(v.sid); if (x) closeSrc(g, x); }
        f.step = 9;
        expire(g, { t: 'actEnd', u: u.id, n: u.acts }, (v.outer as Outer | undefined)?.n);
        return;
      }
      case 9: {
        f.step = 10;
        const o = v.outer as Outer | undefined;
        u.acting = !!o;
        // Also after an activation that a rule granted (1078, 7519): there is no second one this round.
        u.acted = true;
        if (u.mon) { if (u.mon.shakenNow && !u.mon.shaken) u.mon.shakenRoll = false; u.mon.shakenNow = false; }
        if (o) {
          // Back in the one around it, unless a fall has ended them both (1076).
          const x = (u.x ??= {}), fell = x.cut === 1;
          for (const k of WITHIN) delete x[k];
          Object.assign(x, o.x);
          if (fell) x.cut = 1;
          u.chain = o.chain; u.spentAp = o.spent;
          forget(u, 'act:');
          for (const [k, n] of o.used) u.used[k] = n;
          for (const y of nowList(s)) if (y.w === u.id && y.n > o.n) y.w = -1;
        } else if (u.x) delete u.x.cut;
        if (v.turns) { for (const y of s.units) forget(y, 'turn:'); for (const [i, k, n] of v.turns as [Uid, string, number][]) s.units[i].used[k] = n; }
        s.active = v.was;
        g.emit('act.end', { u: u.id, ap: u.ap });
        g.push('unseen', {});
        return;
      }
      case 10: {
        take(f);
        f.step = 11;
        JUDGE.check(g);
        if (s.scen.$over) return;
        if (u.kind === 'hero' && s.phase === 'party' && u.at !== 'reserve') ASSAULT.check(g, u);
        g.push('queue', { h: u.id });
        return;
      }
      default: take(f); return g.pop(1);
    }
  },

  /** 1809: which item stays in hand when a lingering injury does not allow all of them. v: { u }. */
  stow(g, f) {
    const s = g.s, u = s.units[f.v.u];
    if (f.step === 1) { hold(g, s, u, { main: Number((take(f) as string[])[0]) }); return g.drop(); }
    const l = keeps(s, u);
    if (!l) return g.drop();
    if (l.length < 2) { hold(g, s, u, l.length ? { main: l[0] } : {}); return g.drop(); }
    f.step = 1;
    return g.ask(u.side as Side, 'pick', u.id, `${u.name} can no longer hold all of this: what stays in hand?`, l.map((i): Choice => ({ id: String(i), label: C.title(u.items[i]) })), { ent: 'rule.5-8-1', ctx: { u: u.id } });
  },

  /** What waits for the end of an activation or an effect: Summons just created, then a Boss's Relentless Assault. Inside another activation, only the Assault upon the Hero `h` whose own has just ended (10171). v: { h? }. */
  queue(g, f) {
    const s = g.s, pick = take(f), now = nowList(s).filter((x) => { const u = s.units[x.u]; return on(u) && !u.acted && u.hp > 0 && !party(s, u.side)?.passed; }), l = now.filter((x) => x.w < 0 || !s.units[x.w].acting).map((x) => s.units[x.u]);
    s.scen.$now = now as any;
    if (l.length) {
      // The controller of several chooses their order (5342), and sides take turns by 3.6.
      const side = sideOrder(s).find((x) => l.some((u) => u.side === x))!, us = l.filter((u) => u.side === side), u = us.length === 1 ? us[0] : Array.isArray(pick) ? us.find((x) => x.id === Number(pick[0])) : undefined;
      if (!u) return g.ask(side, 'activate', -1, 'Choose which Summon activates first', us.map((x): Choice => ({ id: String(x.id), label: x.name, u: x.id })), { ent: 'rule.8-2' });
      s.scen.$now = now.filter((x) => x.u !== u.id) as any;
      g.push('activation', { u: u.id });
      return;
    }
    const a = ra(s);
    if (s.active >= 0) {
      // A Boss who is in the middle of an activation answers when that one has ended.
      if (f.v.h === undefined || !a.q.includes(f.v.h) || boss(s).some((x) => x.acting)) return g.drop();
      const h = s.units[f.v.h], done = (f.v.now ??= []) as Uid[], b = boss(s).find((x) => !done.includes(x.id) && isEnemy(s, x, h) && s.groups[x.group - 1]?.awake !== false);
      if (!b) { a.q = a.q.filter((x) => x !== h.id); return g.drop(); }
      done.push(b.id);
      if (flag(s, 'noAct', b.id)) { g.emit('note', { k: 'helpless', u: b.id }); return; }
      g.push('activation', { u: b.id, assault: h.id });
      return;
    }
    while (a.q.length) {
      const h = s.units[a.q[0]], done = (a.now ??= []);
      const b = boss(s).find((x) => !done.includes(x.id) && isEnemy(s, x, h) && s.groups[x.group - 1]?.awake !== false);
      if (!b) { a.q.shift(); a.now = []; continue; }
      done.push(b.id);
      if (boss(s).length === 1) { a.q.shift(); a.now = []; }
      // 10177: a rule that keeps the Boss from activating costs them this trigger, and they do not act later for it.
      if (flag(s, 'noAct', b.id)) { g.emit('note', { k: 'helpless', u: b.id }); continue; }
      g.push('activation', { u: b.id, assault: h.id });
      return;
    }
    g.drop();
  },

  /** One declared action (4.2). Legality is settled before it gets here. */
  do(g, f) {
    const s = g.s, u = s.units[f.v.u];
    if (f.step === 5) { redone(s, u, f, take(f)); f.step = 0; } else if (f.step === 0 && retarget(g, f, u)) return;
    const a = f.v.a as ActionDecl;
    const pay = (kind: string, x: Parameters<typeof apFor>[3] & { name: string } & Record<string, unknown>): void => {
      const used: Applied[] = [], n = apFor(s, u, kind, x, used);
      paid(g, u, used);
      g.emit('action', { u: u.id, k: kind, name: x.name, ap: n, tg: x.tgt !== undefined ? [x.tgt] : [], ent: x.ent ?? `act.${kind}` });
      spendAp(g, u, n, x.name, kind);
      if (n <= 0) touchUsed(u, `act:free:${kind}`);
    };
    // What answers a finished action comes before the board is looked over for who is no longer Hidden.
    const done = (ok = true): void => { const k = doneAs(s, u, a); if (k && u.at === 'in' && u.hp > 0) g.fire('actionDone', { u: u.id, tgt: (a as { t?: Uid | Uid[] }).t === undefined ? undefined : [(a as { t: Uid | Uid[] }).t].flat()[0], e: { ...k, ok: ok ? 1 : 0 } }); };
    const hush = (ok = true): void => { done(ok); f.step = 91; g.push('unseen', {}); };
    if (f.step === 0) {
      f.step = 80;
      switch (a.k) {
        case 'move': pay('move', { name: 'Move' }); if (steered(s, u, 'path')) return g.push('walk', { u: u.id, mode: a.mode, d: speedOf(s, u, a.mode as Mode), move: 1, act: 1, must: 1, by: -1, ...(a.exit ? {} : { fall: a.path }) }); g.push('move', { u: u.id, mode: a.mode, path: a.path, max: speedOf(s, u, a.mode as Mode), move: 1, act: 1, ...(a.exit ? { exit: a.exit } : {}) }); return;
        case 'shift': pay('shift', { name: 'Shift' }); if (steered(s, u, 'path')) return g.push('walk', { u: u.id, mode: 'shift', d: speedOf(s, u, 'shift'), act: 1, must: 1, by: -1, ...(a.exit ? {} : { fall: a.path }) }); g.push('move', { u: u.id, mode: 'shift', path: a.path, max: speedOf(s, u, 'shift'), act: 1, ...(a.exit ? { exit: a.exit } : {}) }); return;
        case 'attack': { const { k: _k, ...d } = a; void _k; pay('attack', { name: 'Attack', tgt: a.t[0] }); f.step = 90; g.push('attack', { u: u.id, ...d }); return; }
        case 'power': f.step = 90; g.push('cast', { u: u.id, p: a.p, sel: a.sel, ...(a.by !== undefined ? { by: a.by } : {}), ...(a.emp !== undefined ? { emp: a.emp } : {}), ...(a.opts ? { opts: a.opts } : {}) }); return;
        case 'scroll': f.step = 90; g.push('cast', { u: u.id, p: u.items[a.i].e, item: a.i, sel: a.sel, ...(a.opts ? { opts: a.opts } : {}) }); return;
        case 'item': f.step = 90; g.push('ability', { u: u.id, r: C.uses.get(u.items[a.i].e)!.path, item: a.i, sel: a.sel, ...(a.opts ? { opts: a.opts } : {}) }); return;
        case 'ability': f.step = 90; g.push('ability', { u: u.id, r: a.r, sel: a.sel, ...(a.opts ? { opts: a.opts } : {}) }); return;
        case 'push': case 'trip': pay(a.k, { name: a.k === 'push' ? 'Push' : 'Trip', tgt: a.t }); f.step = 9; f.v.told = []; return;
        case 'stand': pay('stand', { name: 'Stand' }); endCond(g, u, 'prone', { why: 'Stands' }); return;
        case 'hide': pay('hide', { name: 'Hide' }); f.step = 81; addCond(g, u, 'hidden', { by: u.id, ent: 'act.hide' }); return;
        case 'wait': pay('wait', { name: 'Wait' }); return;
        case 'douse': pay('douse', { name: 'Put out the flames' }); endCond(g, u, 'burning', { why: 'put out', explicit: true }); return;
        case 'spot': pay('spot', { name: 'Spot', tgt: a.t }); f.step = 30; g.push('check', { u: u.id, ab: ['INT', 'SPI'], kind: 'spot', why: 'Spot', ent: 'act.spot', sight: true, vs: a.t }); return;
        case 'reload': { pay('reload', { name: 'Reload' }); if (a.w < 0) { const n = u.nat[-1 - a.w]; (u.x ??= {}).fired = firedNat(u).filter((x) => x !== n); g.emit('item', { u: u.id, k: 'reloaded', e: n }); return; } const w = u.weapons[a.w]; w.spent = false; const it = u.items[w.i]; if (it) delete it.spent; touch(s); g.emit('item', { u: u.id, k: 'reloaded', e: w.w }); return; }
        case 'wake': pay('interact', { name: 'Wake an ally', tgt: a.t }); endCond(g, s.units[a.t], 'sleeping', { why: 'woken', explicit: true, by: u.id }); return;
        case 'bandage': { const cut = !!s.units[a.t].x?.artery; pay('interact', { name: cut ? 'Treat a Severed Artery' : 'Stop the Bleeding', tgt: a.t }); const it = u.items[a.i]; if (it.e === 'gear.bandages') { it.q--; touch(s); } g.emit('item', { u: u.id, k: 'used', e: it.e, n: 1 }); f.step = 40; g.push('check', { u: u.id, kind: 'interact', why: 'Bandages', ent: cut ? 'inj.2' : 'cond.bleeding', vs: a.t, ...BANDAGE }); return; }
        case 'gear': { const h: Hands = { main: a.main, off: a.off, both: a.both }; if (!s.rules.freeGear) pay('interact', { name: 'Change what you hold' }); hold(g, s, u, h); return; }
        case 'drop': {
          const it = u.items[a.i];
          const o: Obj = { id: s.objs.length, kind: 'item', key: it.e, name: C.title(it), sq: u.sq, z: u.z, held: -1, ...(u.side < 2 ? { owner: u.side } : {}), acts: ['core.take-item#act.take'], x: { item: { ...it, slot: undefined, q: 1 } as any, pass: true } };
          g.emit('action', { u: u.id, k: 'drop', name: 'Drop', ap: 0 });
          it.q--; if (it.q <= 0 || it.slot) dropItem(s, u, a.i);
          s.objs.push(o); moved(s);
          g.emit('drop', { u: u.id, obj: o.id, sq: o.sq, name: o.name });
          return;
        }
        case 'interact': f.step = 90; g.push('interact', { u: u.id, o: a.o, how: a.how, sel: a.sel ?? [] }); return;
        default: throw new Error(`Unknown action ${(a as { k: string }).k}`);
      }
    }
    switch (f.step) {
      // Whoever is chosen for a Push or a Trip hears it before the Check, and so does whoever takes their place (op `divert`).
      case 9: {
        take(f);
        const b = a as Extract<ActionDecl, { k: 'push' | 'trip' }>, told = f.v.told as Uid[];
        if (b.t < 0) return hush(false);
        if (g.listens('aimed') && !told.includes(b.t)) { told.push(b.t); g.fire('aimed', { u: b.t, by: u.id, tgt: u.id, e: { kind: b.k } }); return; }
        delete f.v.told;
        if (b.k === 'push') { f.step = 10; g.push('check', { u: u.id, ab: 'STR', kind: 'push', why: 'Push', ent: 'rule.5-6-1', vs: b.t, dis: ['Push'] }); return; }
        f.step = 20; g.push('check', { u: u.id, ab: b.ab, kind: 'trip', why: 'Trip', ent: 'rule.5-6-2', vs: b.t, dis: ['Trip'], e: tripFacts(b.w) }); return;
      }
      case 10: { const r = take(f) as CheckResult, t = (a as { t: Uid }).t; f.step = 11; f.v.ok = r.ok; if (r.ok && on(s.units[t])) g.push('forced', { u: t, k: 'push', d: 2, from: u.id, by: u.id, sid: -1, ent: 'act.push' }); return; }
      case 11: case 21: take(f); unhide(g, u, null, f.step === 11 ? 'push' : 'trip'); return hush(!!f.v.ok);
      case 20: { const r = take(f) as CheckResult, t = s.units[(a as { t: Uid }).t]; f.step = 21; f.v.ok = r.ok; if (r.ok && on(t)) addCond(g, t, 'prone', { by: u.id, ent: 'act.trip', src: tripSrc(s, u, (a as { w: number }).w) }); return; }
      case 30: { const r = take(f) as CheckResult, t = s.units[(a as { t: Uid }).t]; if (r.ok) endCond(g, t, 'hidden', { why: 'Spotted', explicit: true, by: u.id }); return hush(r.ok); }
      case 40: { const r = take(f) as CheckResult, t = s.units[(a as { t: Uid }).t]; if (r.ok) bandaged(g, t, u.id); return hush(r.ok); }
      case 80: take(f); return hush();
      case 81: return hush(hasCond(u, 'hidden'));
      case 90: { const r = take(f) as { ok?: boolean } | null | undefined; f.step = 91; return done(!r || typeof r !== 'object' || r.ok !== false); }
      default: take(f); return g.pop(1);
    }
  },

  /** The op `divert` against a Push or a Trip: whoever declared it chooses another target for it, or it is lost (11342). v: { t, kind, ent }. */
  turned(g, f) {
    const s = g.s, d = s.stack.findLast((x) => x.op === 'do' && (x.v.a as ActionDecl).k === f.v.kind), a = d?.v.a as Extract<ActionDecl, { k: 'push' | 'trip' }> | undefined;
    if (!d || !a || a.t !== f.v.t) return g.drop();
    const u = s.units[d.v.u], no = ((d.v.no ??= []) as Uid[]);
    if (f.step === 0) {
      no.push(a.t);
      g.emit('note', { k: 'rejected', u: a.t, ent: f.v.ent });
      const l = s.units.filter((x) => !no.includes(x.id) && !(d.v.told as Uid[]).includes(x.id) && !SHOVE.no(s, u, a, x)).map((x) => x.id);
      if (!l.length) { d.v.a = { ...a, t: -1 }; return g.drop(); }
      f.step = 1;
      const title = `${a.k === 'push' ? 'Push' : 'Trip'}: choose another target`, foes = l.filter((x) => isEnemy(s, u, s.units[x]));
      if (human(u.side)) return g.ask(u.side, 'units', u.id, title, [...foes, ...l.filter((x) => !foes.includes(x))].map((t): Choice => ({ id: String(t), label: s.units[t].name, u: t })), { ent: `act.${a.k}` });
      f.v.$ = AUTO.units(g, u, foes.length ? foes : l, 1, title).map(String);
      return;
    }
    const to = Number((take(f) as string[])[0]);
    d.v.a = { ...a, t: to };
    g.emit('note', { k: 'redirect', u: u.id, to });
    g.drop();
  },

  /** 4.3.1: a battlefield object, by one of the ways it offers. v: { u, o, how, sel }. */
  interact(g, f) {
    const s = g.s, v = f.v, u = s.units[v.u], o = s.objs.find((x) => x.id === v.o)!, act = C.acts.get(v.how);
    if (!act) throw new Error(`No way to use an object called ${v.how}`);
    if (f.step === 0) {
      const c = ctx({ self: u.id, tgt: u.id, by: u.id, own: o.own ?? u.id, ent: act.ent, sel: v.sel, ...(o.v ? { v: o.v } : {}), names: { ...v.names, obj: o.id, okind: o.kind, okey: o.key } });
      const used: Applied[] = [], k = v.free ? { ap: 0, nrg: 0, hp: 0, luck: 0 } : costOf(g, u, { ap: 1, ...act.spec.cost }, c, 'interact', used, act.prog);
      paid(g, u, used);
      g.emit('interact', { u: u.id, obj: o.id, how: v.how, name: act.name, ap: k.ap, ent: act.ent });
      spendAp(g, u, k.ap, act.name, 'interact');
      useItems(g, u, 'items' in k ? k.items : []);
      spendNrg(g, u, k.nrg, act.name);
      useOne(g, u, act, ectx(g, c));
      useCaps(s, act.spec.caps, act.path, u.id, o.id);
      for (const k of new Set([act.spec.id, o.key, o.kind])) if (k) did(s, k, u.id);
      if (act.spec.cost.ap === 0) touchUsed(u, `act:free:${act.path}@o${o.id}`);
      f.step = 1;
      if (k.hp) { f.step = 4; v.c = c; g.push('lose', { u: u.id, n: k.hp, self: 1, sid: -1, why: act.name, ent: act.ent }); return; }
      g.push('prog', { c, ps: [{ p: act.prog, i: 0 }] });
      return;
    }
    if (f.step === 4) { take(f); f.step = 1; g.push('prog', { c: v.c, ps: [{ p: act.prog, i: 0 }] }); return; }
    if (f.step === 1) { take(f); f.step = 2; g.fire('interacted', { u: u.id, e: { obj: o.id, kind: o.kind, how: v.how } }); return; }
    if (f.step === 2) { f.step = 3; g.push('unseen', {}); return; }
    take(f);
    g.pop(1);
  },

  /** Takes a combatant off the board by a rule. v: { u, how, by, ent?, rule? }. */
  gone(g, f) {
    const s = g.s, u = s.units[f.v.u], how = f.v.how as string, by = (f.v.by ?? -1) as Uid;
    g.drop();
    if (u.at === 'dead' || u.at === 'gone') return;
    if (how === 'swallowed' || how === 'burrowed') { if (u.at === 'in' && (u.hp > 0 || u.kind === 'hero')) vanish(g, u, how, by, f.v.ent ?? '', f.v.rule ?? null); return; }
    if (how === 'dead' && u.kind === 'hero') return die(g, u, f.v.why ?? 'is slain');
    if (how === 'defeated' || how === 'dead') { u.hp = 0; if (u.kind === 'hero') return die(g, u, 'is slain'); return defeat(g, u, by, -1); }
    leave(g, u, how === 'escaped' ? 'escaped' : 'gone', by);
  },

  /** Brings someone back to the board: after a banishment, out of a Monster, or from under the ground. v: { u, sq?, sz? }, as near as they can be to that place: where they were, or beside who swallowed them. */
  back(g, f) {
    const pick = take(f) as string[] | undefined, s = g.s, u = s.units[f.v.u], host = f.v.sq === undefined && u.at === 'swallowed' && u.by !== undefined ? s.units[u.by] : undefined, sq = (f.v.sq ?? host?.sq ?? u.fromSq ?? u.sq) as Sq;
    if (u.at !== 'banished' && u.at !== 'swallowed' && u.at !== 'burrowed') return g.drop();
    // 7766: beside the Monster that swallowed them, and never where it stands or has just stood.
    const gr = G2(s), m = u.at === 'swallowed' ? s.units[u.by ?? -1] : undefined, sz = f.v.sz ?? host?.sz ?? u.sz;
    // Whoever was on the floor of a pit may come back to it, as may whoever comes out of a Monster there.
    const pit = f.v.sq === undefined && sunk(gr, sq, sz, host?.z ?? u.z);
    const l = nearestPlaces(gr, occ(s), u.sz, { sq, sz }, m ? { pit, by: 'space', ok: (q) => bandsFlat(gr.w, q, u.sz, m.sq, m.sz) > 0 } : { pit });
    if (l.length > 1 && !pick) return settle(g, u, l);
    g.drop();
    if (!l.length) return;
    const was = u.at;
    u.at = 'in'; delete u.by; delete u.fromSq; if (u.x) delete u.x.back;
    const held = u.x?.held;
    if (held !== undefined) { delete u.x!.held; detach(g, u, (r) => r.id === held, 'is free'); }
    if (was === 'swallowed') { detach(g, u, (r) => r.r === 'core.swallowed', 'is free'); addCond(g, u, 'prone', { by: -1, ent: 'sa.swallow-whole' }); }
    putAt(g, u, pick ? Number(pick[0]) : l[0], was);
  },

  /** After someone fell or left: Hirelings without a Hero flee (6.15), and a party may be finished. */
  fallen(g, f) {
    const s = g.s, v = f.v;
    g.drop();
    if (s.scen.$over) return;
    for (const side of [0, 1] as Side[]) {
      const p = party(s, side);
      if (!p || !p.heroes.length || p.heroes.some((h) => { const u = s.units[h]; return u.hp > 0 && u.at !== 'dead' && u.at !== 'gone'; })) continue;
      const l = s.units.filter((u) => u.side === side && (u.kind === 'hireling' || u.kind === 'companion') && fielded(u));
      for (const u of l) { g.emit('note', { k: 'flees', u: u.id, ent: 'rule.6-15' }); u.at = 'gone'; for (const id of [...u.carry]) { const o = s.objs.find((x) => x.id === id); if (o) dropObj(g, u, o); } g.emit('remove', { u: u.id, how: 'flees', sq: u.sq }); moved(s); touch(s); }
    }
    JUDGE.fallen(g, !!v.gone);
  },

  /** The end of the adventure. */
  finish(g, f) {
    const s = g.s;
    const o = f.v.o as Outcome;
    if (f.step === 0) { f.step = 1; f.v.n = s.parties.map((p) => p?.coins.length ?? 0); g.fire('battleEnd', { u: -1, e: { winner: o.winner, grade: o.grade } }); return; }
    if (f.step === 1) {
      f.step = 2;
      // Perforated Bowel (1827). It also takes a Hero who has left the battlefield, and leaves what they brought out where it is.
      for (const u of s.units) if (u.x?.bowel && u.at !== 'dead') {
        const why = 'dies of a Perforated Bowel';
        if (on(u)) die(g, u, why); else { g.emit('death', { u: u.id, why, sq: -1 }); u.hp = 0; u.at = 'dead'; touch(s); }
      }
      return;
    }
    // 2.5.1: allied Summons leave at the end of the adventure. Nothing follows from it any more.
    for (const u of s.units) if (u.kind === 'summon' && u.side !== 2 && u.at !== 'dead' && u.at !== 'gone') { const was = u.at; u.at = 'gone'; if (was === 'in') g.emit('remove', { u: u.id, how: 'gone', sq: u.sq }); touch(s); moved(s); }
    // What a rule paid just now goes to the Treasury as it is (2562): the accounts of the adventure were settled before.
    const books = (o.detail as { accounts?: ({ coins: number; lines: Json[] } | null)[] } | undefined)?.accounts;
    s.parties.forEach((p, i) => { for (const c of p?.coins.slice(f.v.n[i]) ?? []) { c.banked = true; o.coins[i as 0] += c.n; const b = books?.[i]; if (b) { b.coins += c.n; b.lines.push({ why: c.why, n: c.n, ...(c.kind ? { kind: c.kind } : {}), ...(c.ent ? { ent: c.ent } : {}), kept: true }); } } });
    const takes = s.units.filter((u) => u.kind === 'hero' && u.at !== 'dead').flatMap((u) => u.rules.filter((r) => r.until?.t === 'lasting' && !u.rules.some((x) => x.r === r.r && !x.until)).map((r) => ({ u: u.id, rule: r.r, ...(r.v ? { v: { ...r.v } } : {}) })));
    if (takes.length) o.detail = { ...(o.detail as object | undefined), lasting: takes } as unknown as Json;
    s.over = o;
    s.phase = 'over';
    g.emit('game.over', { ...s.over });
  },
});

/** Monsters of a group that have not activated this round. A Boss waits for Relentless Assault (10169). */
const ready = (s: State, gr: GroupState): Unit[] => gr.units.map((i) => s.units[i]).filter((u) => (u.x?.riled || !calm(gr)) && u.side === 2 && (u.at === 'in' || u.at === 'burrowed') && !u.acted && !u.still && u.hp > 0 && (!u.mon?.boss || !!u.x?.phased));

/** Takes somebody off the board who comes back (frame `back`): inside a Monster, which holds them by `rule` for as long, or under the ground. */
function vanish(g: G, u: Unit, how: 'swallowed' | 'burrowed', by: Uid, ent: string, rule: { r: string; v?: Record<string, number> } | null): void {
  const s = g.s;
  u.fromSq = u.sq; u.at = how;
  if (u.thp > 0) { g.emit('thp', { u: u.id, was: u.thp, now: 0, why: 'leaves the battlefield' }); u.thp = 0; }
  if (how === 'swallowed') { u.by = by; for (const id of [...u.carry]) { const o = s.objs.find((x) => x.id === id); if (o && isGoal(o)) dropObj(g, u, o); } endCond(g, u, 'hidden', { why: 'swallowed' }); }
  // The escape that 7766 prints, unless the Monster gives a rule of its own for it.
  if (how === 'swallowed' && !(rule && C.rules.get(rule.r)?.acts.some((a) => a.spec.id === 'escape'))) attach(g, u, 'core.swallowed', by, { t: 'adventure' });
  if (rule) (u.x ??= {}).held = attach(g, u, rule.r, by, { t: 'adventure' }, rule.v).id;
  moved(s); touch(s);
  g.emit('remove', { u: u.id, how, sq: u.sq, by, ent });
}
/** Puts a combatant on a square by a rule. With `later`, what arriving there does to them waits for `landed`. */
export function putAt(g: G, u: Unit, sq: Sq, how: string, later = false): void {
  const s = g.s, gr = G2(s);
  u.at = 'in'; u.sq = sq;
  let z = -99;
  for (let dy = 0, n = u.sz < 2 ? 1 : u.sz; dy < n; dy++) for (let dx = 0; dx < n; dx++) z = Math.max(z, gr.elev[sq + dy * s.map.w + dx]);
  u.z = z;
  moved(s); touch(s);
  g.emit('place', { u: u.id, sq, z, how });
  if (!later) landed(g, u, how);
}
export function landed(g: G, u: Unit, how: string): void { arrive(g, u); g.fire('placed', { u: u.id, e: { kind: how } }); }
/** Healing outside any Source: potions between rounds, scenario rules. */
export { heal };

/* ----------------------------------------------- legality of plain actions */

/** Combatants that the acting combatant may reach with an ordinary helping or hostile action. */
export const near = (s: State, u: Unit, t: Unit): boolean => adj(s, u, t);
export const seen = (s: State, u: Unit, t: Unit, max?: number): boolean => view(s, u, t, max).ok;
export { allied, cond };
