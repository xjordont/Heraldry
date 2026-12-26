// What one thing for sale would do for one Hero: the change when it suits them, and the true reason when it does not.
import { gear, itemName, stopsCasting } from '../setup/create.ts';
import { gist, outfit, type Gist, type Offer } from '../game/roster.ts';
import { itemId, type Finished } from '../scenarios/data.ts';
import type { Db } from '../data/load.ts';
import type { HeroRecord } from '../engine/api.ts';
import type { ItemInst } from '../engine/types.ts';
import type { Want } from '../setup/create.ts';
import { mean, type Arm } from './arms.ts';
import { entry, nameOf, textOf } from './book.ts';
import { Rich } from './rich.tsx';
import type { Side } from './versus.tsx';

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
/** One thing for sale as a column of the comparison: what it costs, and what this Hero would have with it. */
export function sideOf(d: Db, h: HeroRecord, want: Want, o: Offer, of: (it: ItemInst, both: boolean) => Arm[], id: string, take?: Side['take']): Side {
  const it = o.good.it, g = gear(d), w = it.e.startsWith('wpn.') ? g.weapon(it) : null, s = g.shield(it), a = g.armour(it), e = entry(it.e)?.e, arms = w ? of(it, w.hands === 2) : [], far = Math.max(0, ...arms.map((x) => x.range)), row = textOf(e).split(/(?<!\\)\|/).slice(1, -1).map((x) => x.trim()).at(-1) ?? '';
  const then = a ? gist(d, outfit(d, { ...h, items: [...h.items.map((x) => ({ ...x })), structuredClone(it)] }, want, { chest: itemId(it as Finished) })) : o.worn ? o.then : null, block = s ? (s.ad ? (s.ad + 1) / 2 : 0) + s.adFlat + s.av : 0;
  return { id, name: o.good.name, ent: it.e, ...(take ? { take } : {}), cells: [
    ['Price', `${o.good.price}c`], ['For this Hero', o.unfit ?? ''],
    ...(w ? [['Average damage', arms.length ? one(tenth(mean(arms))) : ''], ['Damage', [...new Set(arms.map((x) => x.dice))].join(', ')], ['Hands', w.hands ? `${w.hands}` : ''], ['Range', far > 4 ? `${far / 2}"` : 'Melee']] as [string, string][] : []),
    ...(a || s ? [['AV', a && then ? one(then.av) : ''], ['Block', s ? one(block) : ''], ['Speed', then ? `${one(then.spd)}"` : ''], ['DEX Pen', then?.dex ? one(then.dex) : '']] as [string, string][] : []),
    ['Traits', row && row !== '-' && (w || a || s) ? <Rich text={row} /> : ''], ['Quality', it.qual?.length ? <Quality it={it} /> : ''], ['Effect', e?.effect ? <Rich text={e.effect as string} /> : ''],
  ] };
}
/** What is in hand or worn now, for the same comparison. */
export function sideNow(d: Db, h: HeroRecord, of: (it: ItemInst, both: boolean) => Arm[], kind: string): Side | undefined {
  const g = gear(d), it = kind === 'wpn' ? h.items.find((x) => x.slot === 'both' || (x.slot === 'main' && g.weapon(x))) : kind === 'arm' ? h.items.find((x) => x.slot === 'chest') : kind === 'shd' ? h.items.find((x) => x.slot && g.shield(x)) : undefined;
  if (!it) return undefined;
  const x = sideOf(d, h, {}, { good: { it, name: itemName(d, it), price: 0 }, key: '', was: gist(d, h), then: gist(d, h), worn: true, v: 0 } as Offer, of, 'now');
  return { ...x, cells: x.cells.map(([n, v]) => [n, n === 'Price' ? 'Owned' : n === 'AV' ? one(gist(d, h).av) : n === 'Speed' ? `${one(gist(d, h).spd)}"` : v]) };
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
