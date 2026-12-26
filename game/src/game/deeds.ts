// What is worth telling after a battle, gathered from the events as they happen, in a list of plain data that the save keeps.
import { C } from '../engine/content.ts';
import type { Ev, Side, State, Uid } from '../engine/types.ts';

export interface Deed {
  /** The decision after which it stood, for undo. */
  n: number;
  /** Round. */
  r: number;
  k: 'fell' | 'slew' | 'took' | 'lost' | 'left' | 'opened' | 'woke' | 'died' | 'coins' | 'pass';
  side: Side;
  u?: Uid;
  /** What it was done with, or to. */
  name?: string;
  by?: Uid;
  c?: number;
  /** What felled them, where nobody did: the Weather, a hazard, or a condition. */
  of?: string;
}
/** The deeds in these events. `s` is the state after them. */
export function deedsOf(evs: readonly Ev[], s: State, n: number): Deed[] {
  const what = new Map<Uid, string>(), out: Deed[] = [], side = (u: Uid | undefined): Side => (u !== undefined && u >= 0 ? s.units[u]?.side ?? 2 : 2);
  let r = s.round;
  // Events of an earlier round come first: count back from the rounds that begin in this batch.
  r -= evs.filter((e) => e.t === 'round.start').length;
  for (const e of evs) switch (e.t) {
    case 'round.start': r = e.r; break;
    case 'damage': case 'hploss': { const of = (typeof e.name === 'string' && e.name) || (e.ent ? C.name(String(e.ent)) : '') || s.srcs.find((x) => x.id === e.src)?.name || (e.t === 'hploss' ? what.get(e.u!) : ''); if (of) what.set(e.u!, of); else what.delete(e.u!); break; }
    case 'ko': out.push({ n, r, k: 'fell', side: side(e.u), u: e.u, by: e.by, ...(!(e.by! >= 0) && what.get(e.u!) ? { of: what.get(e.u!) } : {}) }); break;
    case 'death': out.push({ n, r, k: 'died', side: side(e.u), u: e.u, by: e.by }); break;
    case 'defeat': if (s.units[e.u!]?.kind === 'monster') out.push({ n, r, k: 'slew', side: side(e.by), u: e.u, by: e.by, name: s.units[e.u!].name, c: e.cv }); break;
    case 'pickup': out.push({ n, r, k: 'took', side: side(e.u), u: e.u, name: e.name }); break;
    case 'drop': out.push({ n, r, k: 'lost', side: side(e.u), u: e.u, name: e.name }); break;
    case 'extract': out.push({ n, r, k: 'left', side: side(e.u), u: e.u, name: ((e.objs ?? []) as number[]).map((o) => s.objs[o]?.name).filter(Boolean).join(' and ') || undefined }); break;
    case 'coins': if (e.n > 0) out.push({ n, r, k: 'coins', side: e.side as Side, u: e.u, name: e.why, c: e.n }); break;
    case 'wake': out.push({ n, r, k: 'woke', side: 2, name: s.groups.find((g) => g.n === e.g)?.name }); break;
    default:
  }
  return out;
}
