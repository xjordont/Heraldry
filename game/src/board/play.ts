// Events into a score: what moves, strikes, and speaks at which moment. Pure, so that a test can check the pace.
// Each attack takes less than a second, blows follow one another, and Monsters that only walk do so together.
import type { CondInst, CondName, DmgType, Ev, Sq, State, Uid, Unit } from '../engine/types.ts';
import { SIDE_OF, WORD } from './pieces.ts';
import type { Pt } from './pen.ts';
import type { Sound, Speed } from './types.ts';

export interface Die { d: number; r: number; /** Not kept, or replaced. */ off: boolean; /** Came from an explosion. */ more: boolean }
interface Span { t0: number; t1: number }
/** Left or right of the piece, because the other side of the blow stands where the words or the dice would go. */
export type Aside = -1 | 0 | 1;
export type Cue = Span & (
  | { k: 'move'; u: Uid; way: Pt[]; z: [number, number]; how: 'walk' | 'slide' | 'leap' | 'fall' }
  | { k: 'strike'; u: Uid; tg: Uid; hit: number; shape: 'slash' | 'thrust' | 'crush' | 'shot' | 'spell'; n: number }
  | { k: 'hit'; u: Uid; n: number; type: DmgType; crit: boolean; /** Others are hurt at the same moment. */ many: boolean }
  | { k: 'word'; u: Uid; at: Pt | null; text: string; loud: boolean; row: number; side: Aside }
  | { k: 'dice'; u: Uid; dice: Die[]; bone: boolean; note: string; land: number; side: Aside }
  | { k: 'ring'; u: Uid; at: Pt; r: number; in: boolean }
  | { k: 'burst'; cells: Sq[]; hit: number }
  | { k: 'splash'; at: Pt; r: number; seed: number }
  | { k: 'fade'; u: Uid; out: boolean }
  | { k: 'look'; cells: Sq[]; /** Several walk at once, and all of them are to be seen as far as that goes. */ crowd?: true }
  | { k: 'banner'; text: string });
export type CueKind = Cue['k'];

/** What the board shows of the state after a moment. */
export type Change = { t: number } & (
  | { c: 'unit'; u: Uid; set: Partial<Pick<Unit, 'sq' | 'z' | 'hp' | 'thp' | 'acted' | 'acting' | 'cond' | 'carry' | 'at'>> }
  | { c: 'cond'; u: Uid; on?: CondInst; off?: CondName }
  | { c: 'add'; unit: Unit }
  | { c: 'awake'; g: number }
  | { c: 'round' }
  /** Zones, terrain, and objects as they are in the state after the events. */
  | { c: 'world' });
export interface Score { cues: Cue[]; changes: Change[]; /** When each event counts as shown. Never goes back. */ marks: number[]; sounds: { t: number; s: Sound }[]; length: number; /** How long a moment is: 1 at the normal speed, and less where a long Monster Phase is drawn together. */ pace: number; /** From when to when the Monster Phase plays in it. */ phase: [number, number] | null }

/** The most time that all walking of one combatant takes. */
export const WALK_MAX = 700;
const STEP = 95, BLOW = 300, NEXT = 860, REST = 560, STAGGER = 110, /** Time to read a blow before the camera goes elsewhere. */ LINGER = 260;
/** Time that a Monster Phase may take for each Monster that acts, and never more in all. */
export const PHASE_EACH = 1500, PHASE_ALL = 18500;
/** Of that, what is kept for each Monster that has still to act. */
const KEPT = 900;
export const PACE: Record<Speed, number> = { normal: 1, fast: 0.4, instant: 0 };

const LOUD: ReadonlySet<string> = new Set(['attack', 'cast', 'damage', 'hploss', 'heal', 'forced', 'fall', 'cond', 'react', 'summon', 'teleport', 'ko', 'death', 'zone', 'terrain', 'interact', 'wake', 'backlash']);
/** What a blow or a Power comes to. */
const ENDS: ReadonlySet<string> = new Set(['totalmiss', 'crit', 'dodge', 'block', 'parry', 'riposte', 'hploss', 'heal', 'cond', 'ko', 'cast.result']);
/** What a rule does to somebody without a blow. */
const MANY = 4, ALONE: ReadonlySet<string> = new Set(['check', 'hploss', 'heal', 'ko', 'death']);
const list = (x: unknown): number[] => (Array.isArray(x) ? (x.filter((v) => typeof v === 'number') as number[]) : typeof x === 'number' ? [x] : []);
const str = (x: unknown): string => (typeof x === 'string' ? x : '');
const shapeFor = (ev: Ev): 'slash' | 'thrust' | 'crush' | 'shot' => { const t = Array.isArray(ev.types) ? str(ev.types[0]) : str(ev.type); return ev.how === 'ranged' || ev.how === 'thrown' ? 'shot' : t === 'piercing' ? 'thrust' : t === 'blunt' ? 'crush' : 'slash'; };
const kept = (dice: readonly Die[]): number => dice.reduce((n, x) => n + (x.off ? 0 : x.r), 0);
/** What stands after the dice, so that the sum is right for the eye: "+ 3 = 17". */
export function sumOf(shown: number, total: number, many: boolean): string { const more = total - shown; return more ? `${more > 0 ? '+' : '-'} ${Math.abs(more)} = ${total}` : many ? `= ${total}` : ''; }
/** Dice of an event, whether it carries them as {d, r}, as rolls, or in a list. */
function diceOf(ev: Ev): Die[] {
  const raw: any[] = Array.isArray(ev.dice) ? ev.dice : Array.isArray(ev.rolls) ? ev.rolls : ev.d ? [{ d: 20, r: Array.isArray(ev.d) ? ev.d[0] : ev.nat ?? ev.r }] : [], out: Die[] = [];
  for (const x of raw) if (x && typeof x === 'object' && typeof x.d === 'number' && typeof x.r === 'number') out.push({ d: x.d, r: x.r, off: x.kept === false, more: x.k === 'explode' }); else if (typeof x === 'number') out.push({ d: 20, r: x, off: false, more: false });
  return out;
}

export interface PlayInput {
  speed: Speed; reduced?: boolean; after?: State;
  /** Inside a Monster Phase: how long it has played already, at the normal speed. A question cuts the phase into several batches, and all of them together keep to its time. */
  spent?: number;
}

export function choreograph(events: readonly Ev[], view: State, o: PlayInput): Score {
  const w = view.map.w, cues: Cue[] = [], changes: Change[] = [], marks: number[] = [], sounds: Score['sounds'] = [], quick = o.speed === 'instant', calm = !!o.reduced;
  const at = new Map<Uid, { sq: Sq; z: number; n: number; side: number }>(); for (const u of view.units) if (u.at === 'in') at.set(u.id, { sq: u.sq, z: u.z, n: SIDE_OF[u.sz], side: u.side });
  const mid = (sq: Sq, n: number): Pt => [(sq % w) + n / 2, ((sq / w) | 0) + n / 2];
  const cellsOf = (u: Uid | undefined): Sq[] => { const a = u === undefined ? undefined : at.get(u); return a && a.sq >= 0 ? (a.n > 1 ? [a.sq, a.sq + (a.n - 1) * (w + 1)] : [a.sq]) : []; };
  const later = new Map<Uid, Unit>((o.after?.units ?? []).map((u) => [u.id, u]));

  // Which activations are quiet: nothing in them but walking, and what the walker becomes on the way (Hidden, Slowed).
  const loud = new Array<boolean>(events.length).fill(true);
  for (let i = 0; i < events.length; i++) {
    if (events[i].t !== 'act.start') continue; let j = i, noisy = false; for (; j < events.length; j++) { if (LOUD.has(events[j].t) && !(events[j].t === 'cond' && events[j].u === events[i].u)) noisy = true; if (events[j].t === 'act.end' || (j > i && events[j].t === 'act.start')) break; }
    const u = events[i].u; if (!noisy && u !== undefined && at.get(u)?.side === 2) for (let k = i; k <= Math.min(j, events.length - 1); k++) loud[k] = false;
  }

  let t = 0;          // where the present activation has got to
  let gate = 0;       // when the next quiet walk may start
  let blow = 0;       // when the next blow may start
  let land = 0;       // when the present blow lands
  let high = 0;       // when all that has been set down is over
  let quiet = false, shown = 0, struck = -1, victim = -1, row = 0, monsters = 0, phase0 = -1, phase1 = -1, lone = -1, together = false, beat = 0, acting = view.units.some((x) => x.acting);
  const busy = new Map<Uid, number>(), rows = new Map<Uid, number[]>();
  const add = (c: Cue): void => { cues.push(c); if (c.t1 > high) high = c.t1; }, set = (c: Change): void => { changes.push(c); }, sound = (s: Sound, when: number): void => { sounds.push({ t: when, s }); };
  /** Words go over a piece and dice under it, unless the one it fights stands there. */
  const beside = (u: Uid, over: boolean): Aside => {
    const e = events[struck], a = at.get(u); if (!e || !a || struck < 0) return 0; const [x, y] = mid(a.sq, a.n);
    for (const o of e.u === u ? list(e.tg) : list(e.tg).includes(u) ? [e.u ?? -1] : []) { const b = o === u ? undefined : at.get(o); if (!b) continue; const [X, Y] = mid(b.sq, b.n), gap = (over ? y - Y : Y - y) - (a.n + b.n) / 2; if (gap > -0.6 && gap < 1.2 && Math.abs(X - x) < (a.n + b.n) / 2 + 0.6) return X > x ? -1 : 1; }
    return 0;
  };
  /** Words over one piece stack up instead of covering each other. */
  const say = (u: Uid, text: string, when: number, big = false, where: Pt | null = null): void => { const r = rows.get(u) ?? [], long = big ? 900 : 760, free = r.findIndex((e) => e <= when), n = free < 0 ? r.length : free; r[n] = when + long * 0.9; rows.set(u, r); add({ k: 'word', u, at: where, text, loud: big, row: n, side: where ? 0 : beside(u, true), t0: when, t1: when + long }); };
  const look = (cells: Sq[], when: number, crowd = false): void => { if (cells.length) add({ k: 'look', cells, ...(crowd ? { crowd } : {}), t0: Math.max(0, when), t1: Math.max(0, when) }); };
  /** What was said of the last blow leaves the map as soon as the next thing begins, so that the line under the map and the map speak of the same. */
  const clear = (when: number): void => { for (const c of cues) if ((c.k === 'word' || c.k === 'dice' || c.k === 'hit') && c.t0 < when && c.t1 > when) c.t1 = when; for (const r of rows.values()) r.forEach((e, n) => { if (e > when) r[n] = when; }); };
  const place = (u: Uid, sq: Sq, z: number | undefined, when: number): void => { const a = at.get(u); if (a) { a.sq = sq; if (z !== undefined) a.z = z; } set({ c: 'unit', u, set: z === undefined ? { sq } : { sq, z }, t: when }); };

  /** How a blow ended has time to be read, also where a question has cut it off from the blow itself and it comes in a batch of its own. */
  const read = (when: number): void => { blow = Math.max(blow, when + NEXT - BLOW); };
  /** What befalls somebody between the activations, such as a Check at the end of the round, is shown where they stand, and one after another. */
  // What befalls many at once, such as The Quake, is one event: the Heroes among them are shown together, and nobody waits for a tour of the map.
  const alone = (u: Uid, i: number): void => {
    if (acting || together || !at.has(u)) return;
    if (lone < 0) { const all = new Set<Uid>(); for (let j = i; j < events.length && events[j].t !== 'phase' && events[j].t !== 'act.start'; j++) if (ALONE.has(events[j].t) && at.has(events[j].u ?? -1)) all.add(events[j].u!); if (all.size > MANY) { together = true; beat = 2000 / all.size; t = Math.max(t, blow); clear(t); const ours = [...all].filter((x) => at.get(x)!.side !== 2); look((ours.length ? ours : [...all]).flatMap(cellsOf), t, true); return; } }
    if (u !== lone) { t = Math.max(t, blow, lone >= 0 ? shown + LINGER : 0); clear(t); look(cellsOf(u), t); lone = u; }
  };
  for (let i = 0; i < events.length; i++) {
    const ev = events[i], u = ev.u ?? -1, me = at.get(u); let when = t;
    if (ev.t === 'phase') { acting = false; struck = -1; lone = -1; together = false; } else if (ev.t === 'act.start') acting = true; else if (ALONE.has(ev.t)) alone(u, i);
    switch (ev.t) {
      case 'round.start': t = Math.max(t, high); when = t; set({ c: 'round', t }); if (ev.r !== undefined) { add({ k: 'banner', text: `Round ${ev.r}`, t0: t, t1: t + 800 }); sound('round', t); t += 520; } gate = blow = t; break;
      case 'phase': if (ev.k !== 'monster' && (o.spent !== undefined || phase0 >= 0) && phase1 < 0) phase1 = Math.max(t, high); if (ev.k === 'monster') { t = Math.max(t, high); when = t; phase0 = t; phase1 = -1; add({ k: 'banner', text: 'Monster Phase', t0: t, t1: t + 700 }); t += 420; gate = blow = t; } else if (ev.k === 'party') { t = Math.max(t, high); when = t; add({ k: 'banner', text: 'Party Phase', t0: t, t1: t + 700 }); t += 420; gate = blow = t; } break;
      case 'act.start': {
        if (loud[i]) { t = Math.max(t, blow, busy.get(u) ?? 0); if (me && me.side !== 2) { t = Math.max(t, blow ? blow + LINGER : 0); look(cellsOf(u), t); } quiet = false; }
        else {
          // The first of several who only walk waits until the last blow has been read. The others follow close behind.
          if (!quiet) { gate = Math.max(gate, blow, shown > 0 ? shown + LINGER : 0); const all: Sq[] = []; for (let j = i, on = false; j < events.length; j++) { const e = events[j]; if (e.t === 'act.start') { if (loud[j]) break; on = true; if (e.u !== undefined) all.push(...cellsOf(e.u)); } else if (on && e.t === 'step') all.push(e.sq); } look(all, gate, true); quiet = true; }
          t = Math.max(gate, busy.get(u) ?? 0); gate = t + STAGGER;
        }
        clear(t);
        if (me?.side === 2) monsters++;
        when = t; set({ c: 'unit', u, set: { acting: true }, t }); break;
      }
      case 'act.end': when = Math.max(t, loud[i] ? land : busy.get(u) ?? 0); if (!loud[i]) blow = Math.max(blow, when + LINGER); set({ c: 'unit', u, set: { acting: false, acted: true }, t: when }); acting = false; lone = -1; together = false; break;
      case 'move.start': {
        // The steps up to the end of the move make one walk.
        const from = me; if (!from) break; const way: Pt[] = [mid(from.sq, from.n)], steps: { sq: Sq; z: number; i: number }[] = []; let how: 'walk' | 'leap' = 'walk';
        for (let j = i + 1; j < events.length; j++) { const e = events[j]; if (e.t === 'step' && e.u === u) { steps.push({ sq: e.sq, z: e.z ?? from.z, i: j }); way.push(mid(e.sq, from.n)); if (e.how === 'j' || e.how === 'f') how = 'leap'; } else if (e.t === 'move.end' && e.u === u) break; else if (LOUD.has(e.t)) break; }
        t = Math.max(t, busy.get(u) ?? 0); if (loud[i] && from.side === 2 && blow > t) { t = blow; clear(t); } when = t; if (!steps.length) break;
        const each = Math.min(STEP, WALK_MAX / steps.length), end = calm ? t + 120 : t + each * steps.length, z1 = steps[steps.length - 1].z;
        if (from.side !== 2 || loud[i]) look([...cellsOf(u), steps[steps.length - 1].sq], t);
        if (!calm) add({ k: 'move', u, way, z: [from.z, z1], how, t0: t, t1: end });
        // Squares change as the piece passes, so that a stopped walk stands where it stopped.
        steps.forEach((s, n) => { place(u, s.sq, s.z, calm ? t + 60 : t + each * (n + 1)); if (n % 2 === 0) sound('step', t + each * n); }); busy.set(u, end); high = Math.max(high, end);
        for (let j = i; j <= steps[steps.length - 1].i; j++) if (j > i) marks[j] = t + (calm ? 60 : each * (steps.findIndex((s) => s.i >= j) + 1));
        t = end; break;
      }
      case 'step': if (marks[i] === undefined) { when = t; if (me) { if (!calm) add({ k: 'move', u, way: [mid(me.sq, me.n), mid(ev.sq, me.n)], z: [me.z, ev.z ?? me.z], how: 'walk', t0: t, t1: t + STEP }); place(u, ev.sq, ev.z, t + (calm ? 0 : STEP)); t += calm ? 40 : STEP; busy.set(u, t); high = Math.max(high, t); } } else when = marks[i]; break;
      case 'move.end': when = Math.max(t, busy.get(u) ?? 0); if (typeof ev.sq === 'number' && me && me.sq !== ev.sq) place(u, ev.sq, ev.z, when); break;
      case 'attack': case 'cast': {
        const spell = ev.t === 'cast', tg = list(ev.tg).filter((x) => at.has(x)), cells = list(ev.cells), fresh = tg.length > 0 && tg[0] !== victim, start = Math.max(t, blow && fresh && me?.side !== 2 ? blow + LINGER / 2 : blow, busy.get(u) ?? 0); clear(start); struck = i; victim = tg[0] ?? victim; row = 0;
        when = start; t = start; land = start + (spell ? BLOW + 160 : BLOW); blow = start + (spell ? NEXT + 160 : NEXT);
        look([...cellsOf(u), ...tg.flatMap((x) => cellsOf(x)), ...(cells.length ? [Math.min(...cells), Math.max(...cells)] : [])], start - 160);
        if (spell) { say(u, str(ev.name) || 'Casting', start, true); if (me && !calm) add({ k: 'ring', u, at: mid(me.sq, me.n), r: me.n / 2 + 0.7, in: true, t0: start, t1: land }); sound('spell', start); } else { if (ev.reflex) say(u, 'Reflex Attack', start); sound(shapeFor(ev) === 'shot' ? 'shot' : 'swing', start + 120); }
        if (cells.length) add({ k: 'burst', cells, hit: land, t0: start + 60, t1: land + 420 });
        tg.forEach((x, n) => { if (x !== u) add({ k: 'strike', u, tg: x, hit: land, shape: spell ? 'spell' : shapeFor(ev), n: n + (Number(ev.nth) || 0), t0: start, t1: land + 260 }); }); high = Math.max(high, land + REST); break;
      }
      case 'react': {
        // Dodge, Block, and Parry say how they went a moment later, so their name alone would only stand in the way.
        when = Math.max(t, land - 160); const told = events.slice(i + 1, i + 9).some((e) => e.u === u && e.t === str(ev.name).toLowerCase()); if (!told) say(u, str(ev.name) || 'Reaction', when); land = Math.max(land, when + 240); blow = Math.max(blow, land + NEXT - BLOW); break;
      }
      case 'check': case 'roll': {
        const dice = diceOf(ev); if (!dice.length || u < 0 || ev.t === 'roll') { when = Math.max(t, land - BLOW); break; }
        const inBlow = struck >= 0 && land >= t; when = inBlow ? Math.max(t, land - 240) : t; land = inBlow ? Math.max(land, when + 240) : land; if (inBlow) blow = Math.max(blow, land + NEXT - BLOW);
        const total = ev.total ?? ev.nat; add({ k: 'dice', u, dice, bone: true, note: total === undefined ? '' : sumOf(typeof ev.nat === 'number' ? ev.nat : kept(dice), Number(total), false), land: when + 200, side: beside(u, false), t0: when, t1: when + 900 }); sound('dice', when);
        const sv = /dodge|parry|cast/i.test(str(ev.kind)) ? null : ev.ok === true ? 'Passed' : ev.ok === false ? 'Failed' : null; if (sv) say(u, sv, when + 240); if (!inBlow) { t = when + (together ? Math.min(420, beat) : 420); high = Math.max(high, t); } break;
      }
      case 'damage.roll': { const x = list(ev.tg)[0] ?? list(events[Math.max(0, struck)]?.tg)[0] ?? u, dice = diceOf(ev); when = Math.max(t, land - 200); if (dice.length && ev.by === undefined) { add({ k: 'dice', u: x, dice, bone: false, note: ev.total === undefined ? '' : sumOf(kept(dice), Number(ev.total), dice.length > 1), land, side: beside(x, false), t0: when, t1: land + 560 }); sound('dice', when); } break; }
      case 'totalmiss': when = land; for (const x of list(ev.tg).slice(0, 1)) say(x, 'Total Miss', land, true); break;
      case 'crit': when = land; for (const x of list(ev.tg).slice(0, 1)) say(x, 'Critical Hit', land, true); sound('crit', land); break;
      case 'dodge': when = Math.max(t, land); say(u, ev.ok ? 'Dodged' : 'Dodge fails', land - 40, !!ev.ok); break;
      case 'block': when = land; say(u, 'Blocked', land - 40, true); sound('block', land); break;
      case 'parry': when = land; say(u, ev.ok ? 'Parried' : 'Parry fails', land - 40, !!ev.ok); if (ev.ok) sound('block', land); break;
      case 'riposte': when = land; say(u, 'Riposte', land + 60, true); break;
      case 'hploss': {
        const n = Number(ev.n) || 0; when = struck >= 0 ? Math.max(t, land + Math.min(4, row++) * 45) : t; const src = events[struck], crit = struck >= 0 && events.slice(struck, i).some((e) => e.t === 'crit' && (!list(e.tg).length || list(e.tg).includes(u)));
        if (n > 0) { add({ k: 'hit', u, n, many: list(events[struck]?.tg).length > 1, type: (str(ev.type) || str(ev.kind) || (Array.isArray(src?.types) ? str(src.types[0]) : 'slashing')) as DmgType, crit, t0: when, t1: when + 860 }); sound('hit', when); if (me && !calm) add({ k: 'splash', at: mid(me.sq, me.n), r: (me.n / 2) * (list(events[struck]?.tg).length > 1 ? 0.75 : 1), seed: i * 7 + u, t0: when, t1: when + 520 }); }
        if (typeof ev.now === 'number') set({ c: 'unit', u, set: { hp: ev.now }, t: when }); if (struck < 0) t = when + (together ? Math.min(200, beat) : acting ? 200 : 420); high = Math.max(high, when + REST); break;
      }
      case 'damage': when = Math.max(t, land); if (ev.n === 0 && u >= 0) say(u, 'No damage', land); break;
      case 'heal': { const n = (Number(ev.now) || 0) - (Number(ev.was) || 0) || Number(ev.n) || 0; when = Math.max(t, land); if (n > 0) say(u, `+${n} HP`, when, true); if (typeof ev.now === 'number') set({ c: 'unit', u, set: { hp: ev.now }, t: when }); sound('heal', when); high = Math.max(high, when + 300); break; }
      case 'thp': when = Math.max(t, land); if (typeof ev.now === 'number') { set({ c: 'unit', u, set: { thp: ev.now }, t: when }); if (ev.now > (ev.was ?? 0)) say(u, `+${ev.now - (ev.was ?? 0)} Temporary HP`, when); } break;
      case 'cond': when = Math.max(t, land) + 120; set({ c: 'cond', u, on: { c: ev.c, by: ev.by ?? -1, ...(ev.d ? { d: ev.d } : {}) }, t: when }); if (WORD[ev.c as CondName] && ev.c !== 'knockedOut') say(u, WORD[ev.c as CondName], when); high = Math.max(high, when + 300); break;
      case 'cond.end': when = Math.max(t, land); set({ c: 'cond', u, off: ev.c, t: when }); break;
      case 'ko': when = Math.max(t, land) + 80; set({ c: 'cond', u, on: { c: 'knockedOut', by: ev.by ?? -1 }, t: when }); say(u, 'Knocked Out', when, true); sound('ko', when); high = Math.max(high, when + 420); break;
      case 'death': case 'defeat': case 'remove': {
        if (!me) { when = Math.max(t, land); break; }
        when = Math.max(t, land) + 100; if (ev.t === 'death' || ev.t === 'defeat') sound('death', when); if (!calm) add({ k: 'splash', at: mid(me.sq, me.n), r: me.n / 2 + 0.35, seed: i * 13 + u, t0: when, t1: when + 640 });
        add({ k: 'fade', u, out: true, t0: when, t1: when + (calm ? 1 : 340) }); set({ c: 'unit', u, set: { at: 'gone' }, t: when + (calm ? 1 : 340) }); at.delete(u); break;
      }
      case 'forced': case 'collision': case 'fall': {
        when = Math.max(t, land) + (ev.t === 'forced' ? 60 : 0); if (!me) break;
        if (ev.t === 'collision') { say(u, 'Collision', when, true); sound('hit', when); high = Math.max(high, when + 200); break; }
        const path = ev.t === 'fall' ? [ev.sq ?? me.sq] : list(ev.path).length ? list(ev.path).filter((s) => s !== me.sq) : ev.sq !== undefined && ev.sq !== me.sq ? [ev.sq as Sq] : [], z1 = ev.t === 'fall' ? Number(ev.to ?? 0) : ev.z ?? me.z, end = when + (calm ? 60 : ev.t === 'fall' ? 260 : Math.min(420, 70 * path.length));
        if (ev.t === 'fall') { say(u, `Falls ${Math.abs(Number(ev.from ?? me.z) - z1)}"`, when, true); sound('hit', end); }
        if (path.length) { if (!calm) add({ k: 'move', u, way: [mid(me.sq, me.n), ...path.map((s) => mid(s, me.n))], z: [me.z, z1], how: ev.t === 'fall' ? 'fall' : 'slide', t0: when, t1: end }); place(u, path[path.length - 1], z1, end); sound('slide', when); } busy.set(u, end); t = Math.max(t, end); land = Math.max(land, end); high = Math.max(high, end); break;
      }
      case 'teleport': case 'place': {
        when = Math.max(t, land); if (typeof ev.sq !== 'number') break; const unit = later.get(u); if (!me && unit) { at.set(u, { sq: ev.sq, z: ev.z ?? 0, n: SIDE_OF[unit.sz], side: unit.side }); set({ c: 'add', unit: { ...unit, sq: ev.sq }, t: when }); add({ k: 'fade', u, out: false, t0: when, t1: when + 220 }); break; } if (!me) break;
        if (!calm && ev.t === 'teleport') { add({ k: 'ring', u, at: mid(me.sq, me.n), r: me.n / 2 + 0.5, in: true, t0: when, t1: when + 260 }); add({ k: 'ring', u, at: mid(ev.sq, me.n), r: me.n / 2 + 0.6, in: false, t0: when + 200, t1: when + 560 }); }
        place(u, ev.sq, ev.z, when + (calm || ev.t === 'place' ? 0 : 200)); t = Math.max(t, when + (ev.t === 'place' ? 0 : 260)); high = Math.max(high, t); break;
      }
      case 'summon': { when = Math.max(t, land); const unit = later.get(u); if (unit) { const sq = typeof ev.sq === 'number' ? ev.sq : unit.sq, n = SIDE_OF[unit.sz]; at.set(u, { sq, z: unit.z, n, side: unit.side }); set({ c: 'add', unit: { ...unit, sq }, t: when }); add({ k: 'fade', u, out: false, t0: when, t1: when + 260 }); if (!calm) add({ k: 'ring', u, at: mid(sq, n), r: n / 2 + 0.7, in: false, t0: when, t1: when + 480 }); say(u, unit.name, when); sound('summon', when); look([sq], when - 100); t = Math.max(t, when + 260); high = Math.max(high, t); } break; }
      case 'wake': { when = Math.max(t, land); set({ c: 'awake', g: Number(ev.g), t: when }); const us = list(ev.units).filter((x) => at.has(x)); us.forEach((x, n) => { const a = at.get(x)!; if (!calm) add({ k: 'ring', u: x, at: mid(a.sq, a.n), r: a.n / 2 + 0.75, in: false, t0: when + n * 30, t1: when + 420 + n * 30 }); if (n === us.length >> 1) say(x, 'Awake', when, true); }); look(us.flatMap((x) => cellsOf(x)), when); if (us.length) { sound('wake', when); t = when + 360; blow = Math.max(blow, t); gate = Math.max(gate, t); high = Math.max(high, t); } break; }
      case 'cast.result': when = Math.max(t, land - 120); if (ev.fumble) say(u, 'Critical Failure', when, true); else if (ev.crit) say(u, 'Critical Cast', when, true); else if (ev.ok === false && !ev.cancelled) say(u, 'Failed Casting Check', when, true); break;
      case 'backlash': when = Math.max(t, land); say(u, 'Backlash', when, true); break;
      case 'zone': case 'zone.end': case 'terrain': case 'pickup': case 'drop': case 'interact': {
        when = Math.max(t, land); if (o.after) set({ c: 'world', t: when });
        const x = o.after?.units.find((q) => q.id === u); if ((ev.t === 'pickup' || ev.t === 'drop') && x) set({ c: 'unit', u, set: { carry: x.carry }, t: when }); if (ev.t === 'pickup' && ev.name) say(u, str(ev.name), when); if (ev.t !== 'zone.end') high = Math.max(high, when + 240); break;
      }
      default: when = Math.max(shown, t);
    }
    if (ENDS.has(ev.t) && loud[i]) read(when);
    marks[i] = shown = Math.max(shown, marks[i] ?? when);
  }
  // A whole Monster Phase keeps to its time: everything in it moves closer together, and nothing before or after it does.
  const inside = o.spent !== undefined || phase0 >= 0, a0 = Math.max(0, phase0), a1 = Math.max(a0, phase1 < 0 ? Infinity : phase1), whole = Math.max(high, shown, blow > 0 ? land + 300 : 0), run = Math.min(a1, high) - a0;
  let f = 1; const limit = Math.min(PHASE_ALL, Math.max(2500, monsters * PHASE_EACH)); if (monsters > 2 && run > limit) f = Math.max(0.35, limit / run);
  if (o.spent !== undefined) {
    // Of the time that is left, enough is kept back for each Monster that has still to act, and this batch may take the rest. One whose activation a question cuts in two counts half in each batch.
    const fresh = phase0 >= 0, woken = new Set(events.filter((e) => e.t === 'wake').map((e) => Number(e.g))), theirs = view.units.filter((x) => x.side === 2 && x.at === 'in' && (x.group === undefined || woken.has(x.group) || view.groups.find((g) => g.n === x.group)?.awake !== false)), mine = (e: Ev): boolean => theirs.some((x) => x.id === e.u);
    const share = Math.max(0.1, (events.filter((e) => e.t === 'act.start' && mine(e)).length + events.filter((e) => e.t === 'act.end' && mine(e)).length) / 2), left = Math.max(share, theirs.filter((x) => fresh || !x.acted).length - (!fresh && theirs.some((x) => x.acting) ? 0.5 : 0));
    const all = Math.min(a1, whole) - a0, may = Math.max(0, PHASE_ALL - o.spent), mayTake = phase1 >= 0 ? may : Math.max((may * share) / left, may - (left - share) * KEPT); if (all > mayTake) f = Math.min(f, Math.max(0.2, mayTake / all));
  }
  const k = quick ? 0 : PACE[o.speed], at1 = (x: number): number => k * (!inside || x <= a0 ? x : x <= a1 ? a0 + (x - a0) * f : a0 + (a1 - a0) * f + x - a1);
  for (const c of cues) { c.t0 = at1(c.t0); c.t1 = at1(c.t1); if ('hit' in c && typeof c.hit === 'number') c.hit = at1(c.hit); if (c.k === 'dice') c.land = at1(c.land); }
  for (const c of changes) c.t = at1(c.t); for (const s of sounds) s.t = at1(s.t);
  const byTime = changes.map((c, i) => [c, i] as const).sort((a, b) => a[0].t - b[0].t || a[1] - b[1]).map(([c]) => c);
  return { cues: quick ? [] : cues.sort((a, b) => a.t0 - b.t0), changes: byTime, marks: marks.map(at1), sounds: quick ? [] : sounds.sort((a, b) => a.t - b.t), length: at1(whole), pace: k * f, phase: inside ? [at1(a0), at1(Math.min(a1, whole))] : null };
}
