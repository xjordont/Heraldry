// What an adventure did to a party, sorted into the printed steps, from the ledger and the dice. It reads, and decides nothing.
import type { Campaign, CampEv, Entry } from '../campaign/index.ts';
import type { Told } from './campaign.ts';

type Of<T extends CampEv['t']> = Extract<CampEv, { t: T }>;
/** A Check says its dice itself, so the rolls that lead to it are not told twice. */
const once = (l: readonly Told[]): Told[] => l.filter((e, i) => !(e.t === 'roll' && e.d === 20 && (() => { const next = l.slice(i + 1).find((x) => x.t !== 'roll'); return next?.t === 'check' && next.why === e.why; })()));
const logs = (l: readonly Told[]): Entry[] => l.flatMap((e) => (e.t === 'log' ? [e.x] : []));
export interface Road { /** The d10, and the event it gave. */ event?: { r: number; ent: string }; climate?: number; scenario?: number[]; /** Everything else that was rolled or settled on the way. */ rest: Told[] }
/** The Expedition Phase: what was rolled for the ground, and what met the party. */
export function road(tale: readonly Told[]): Road {
  const end = tale.findIndex((e) => e.t === 'phase' && e.id === 'skirmish'), l = end < 0 ? tale : tale.slice(0, end), out: Road = { rest: [] };
  l.forEach((e, i) => {
    if (e.t === 'roll' && e.why === 'Climate') out.climate = e.r;
    else if (e.t === 'roll' && e.why === 'Core Scenario') (out.scenario ??= []).push(e.r);
    else if (e.t === 'roll' && e.why === 'Expedition Event') return;
    else if (e.t === 'result' && e.ent.startsWith('exp.')) out.event = { ent: e.ent, r: (l.slice(0, i).reverse().find((x) => x.t === 'roll' && x.why === 'Expedition Event') as Of<'roll'> | undefined)?.r ?? 0 };
    else if (e.t !== 'phase') out.rest.push(e);
  });
  out.rest = once(out.rest);
  return out;
}
export interface Home {
  /** Step 1: every Coin and every thing that was brought out. */
  coins: Entry[]; loot: Entry[];
  /** Step 2: Wounds, injuries, deaths, and Hirelings who are gone, with what was lost with them. */
  fallen: Entry[]; dead: Entry[]; lost: Entry[];
  /** What the scenario leaves for later. */
  later: Entry[];
  /** Step 3: the d20s of the Journey, its result, and what came of it, in order. */
  dice: number[]; journey?: string; way: Told[];
  /** Coins from the battle, and from all of the Aftermath. */
  sum: number; all: number;
}
/** The Aftermath, step by step (11.2.3). */
export function home(tale: readonly Told[]): Home {
  const from = tale.findIndex((e) => e.t === 'phase' && e.id === 'aftermath'), rest = from < 0 ? [] : tale.slice(from + 1), stop = rest.findIndex((e) => e.t === 'phase'), l = stop < 0 ? rest : rest.slice(0, stop);
  const cut = l.findIndex((e) => e.t === 'roll' && e.why === 'Journey Home'), first = logs(cut < 0 ? l : l.slice(0, cut)), way = cut < 0 ? [] : l.slice(cut), add = (x: Entry[]): number => x.reduce((n, e) => n + (e.k === 'coins' ? e.n ?? 0 : 0), 0);
  const gone = (e: Entry): boolean => e.k === 'item' && (e.n ?? 0) < 0, dead = first.filter((e) => e.k === 'death');
  return {
    coins: first.filter((e) => e.k === 'coins'), loot: first.filter((e) => e.k === 'item' && !gone(e)), dead, lost: first.filter(gone),
    fallen: first.filter((e) => e.k === 'wound' || e.k === 'injury' || e.k === 'slain'), later: first.filter((e) => e.k === 'mark' || e.k === 'next'),
    dice: way.flatMap((e) => (e.t === 'roll' && e.why === 'Journey Home' ? [e.r] : [])), journey: way.find((e): e is Extract<Told, { t: 'result' }> => e.t === 'result')?.ent,
    way: once(way.filter((e) => e.t !== 'result' && !(e.t === 'roll' && e.why === 'Journey Home'))), sum: add(first), all: add(logs(l)),
  };
}
/** What happened to one Hero, or everything, in the order of the campaign. */
export const linesOf = (c: Campaign, hero?: string): Entry[] => c.log.filter((e) => e.side === 0 && (!hero || e.hero === hero));
/** The ledger, one chapter for each adventure, with what the Treasury held after each line. */
export function ledger(c: Campaign): { adv: number; lines: { e: Entry; held: number }[] }[] {
  const out: { adv: number; lines: { e: Entry; held: number }[] }[] = [];
  let held = 0;
  for (const e of linesOf(c)) { if (e.k === 'coins') held += e.n ?? 0; let a = out[out.length - 1]; if (!a || a.adv !== e.adv) out.push((a = { adv: e.adv, lines: [] })); a.lines.push({ e, held }); }
  return out;
}
/** Everybody who died, whether or not they can still be brought back, in the order of their deaths. */
export const fallen = (c: Campaign) => [...c.parties[0].graves.map((x) => ({ ...x, gone: true })), ...c.parties[0].dead.map((x) => ({ ...x, gone: false }))];
