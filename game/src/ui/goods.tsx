// What one thing for sale would do for one Hero: the change when it suits them, and the true reason when it does not.
import { gear, stopsCasting } from '../setup/create.ts';
import { gist, outfit, type Gist, type Offer } from '../game/roster.ts';
import { itemId, type Finished } from '../scenarios/data.ts';
import type { Db } from '../data/load.ts';
import type { HeroRecord } from '../engine/api.ts';
import type { ItemInst } from '../engine/types.ts';
import type { Want } from '../setup/create.ts';
import { mean, type Arm } from './arms.ts';
import { entry, nameOf, textOf } from './book.ts';
import { Rich } from './rich.tsx';

const one = (n: number): string => (Number.isInteger(n) ? `${n}` : n.toFixed(1)), tenth = (n: number): number => Math.round(n * 10) / 10;
/** Said once beside every average, so that nobody reckons 1d6 + 2 as 5.5 and wonders. */
export const AVERAGE = 'Average damage counts exploding dice, Total Misses, and every Talent and ability that always applies.';
export function changes(o: { was: Gist; then: Gist }, dmg: [number, number] | null): string {
  const a = o.was, b = o.then, l: string[] = [], put = (k: string, x: number, y: number, unit = ''): void => { if (Math.abs(x - y) >= 0.05) l.push(`${k} ${one(y)}${unit}, now ${one(x)}${unit}`); };
  if (dmg) put('Average damage', tenth(dmg[0]), tenth(dmg[1])); put('AV', a.av, b.av); put('Block', a.shield, b.shield); put('Speed', a.spd, b.spd, '"'); put('DEX Pen', a.dex, b.dex); put('Max HP', a.hp, b.hp);
  return l.length ? `${l.join('. ')}.` : '';
}
/** `of`: what weapons do in the hands of this Hero (arms.ts). `now`: the average of what is in hand. */
export function tells(d: Db, h: HeroRecord, want: Want, o: Offer, of: (it: ItemInst, both: boolean) => Arm[], now: number): string {
  const it = o.good.it, key = itemId(it as Finished), g = gear(d), w = it.e.startsWith('wpn.') ? g.weapon(it) : null;
  if (o.unfit) return o.unfit;
  if (!/^(wpn|arm|shd)\./.test(it.e)) return '';
  if (o.worn) return changes(o, w ? [now, mean(of(it, !!o.both))] : null) || 'Nothing changes.';
  if (h.items.some((x) => itemId(x as Finished) === key)) return 'This Hero has one already.';
  const stops = stopsCasting(d, d.classes.find(h.cls)?.powers?.trad, it), carried = 'It would be carried, until you change what is in hand.', say = (l: string, rest: string): string => [l, stops ? 'Its metal stops the casting of this Hero.' : rest].filter(Boolean).join(' ');
  if (w) { const x = tenth(mean(of(it, w.hands === 2))), y = tenth(now); return say(x ? `Average damage ${one(x)}, now ${one(y)}.` : '', x > y ? carried : 'No better than what is in use.'); }
  const s = g.shield(it);
  if (s) { const x = (s.ad ? (s.ad + 1) / 2 : 0) + s.adFlat + s.av; return say(`Block ${one(x)}, now ${one(o.was.shield)}.`, x > o.was.shield ? carried : 'No better than what is in use.'); }
  const then = gist(d, outfit(d, { ...h, items: [...h.items.map((x) => ({ ...x })), structuredClone(it)] }, want, { chest: key }));
  return say(changes({ was: o.was, then }, null), 'No better, all in all, than what is in use.');
}
/** The words of a printed table row beside its name. */
const cell = (id: string): string => textOf(entry(id)?.e).split('|')[2]?.trim() ?? '';
/** What its Item Quality does, in the words of 7.11, where the thing is sold. */
export function Quality({ it }: { it: ItemInst }) {
  const l = (it.qual ?? []).map((q) => {
    const e = entry(q)?.e as { chest?: string; shield?: string; grantsTrait?: string } | undefined, t = (it.e.startsWith('shd.') ? e?.shield : it.e.startsWith('arm.') ? e?.chest : undefined) ?? (e?.grantsTrait ? cell(e.grantsTrait) : ''), row = cell(q);
    // The sentence about a shield says nothing about a coat.
    return { q, t: (t || row).replace(it.e.startsWith('arm.') ? / A flat-AV shield [^.]*\./ : /$^/, '') };
  }).filter((x) => x.t);
  return l.length ? <p class="quality">{l.map((x) => <span key={x.q}><b>{nameOf(x.q)}.</b> <Rich text={x.t} /> </span>)}</p> : null;
}
