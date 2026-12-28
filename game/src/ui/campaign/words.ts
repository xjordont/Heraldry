// The words of the campaign's screens: a line of the ledger as a sentence, an errand as something still to be done, and an entry of the book with only the
// sentences that hold for this way of playing.
import type { Campaign, Entry } from '../../campaign/index.ts';
import type { Errand } from '../../game/town.ts';
import { nameOf } from '../book.ts';

const CONTRACT = 'town.accept-contract', MAPS = 'town.map-room';
const many = (n: number, one: string): string => `${n} ${n === 1 ? one : `${one}s`}`, list = (l: string[]): string => (l.length < 3 ? l.join(' and ') : `${l.slice(0, -1).join(', ')}, and ${l.at(-1)}`);
/** For the middle of a sentence. A name of the book keeps its capital: 'Holy Water: Sunken Reliquary'. */
const low = (t: string, ent?: string): string => (ent && nameOf(ent) === t ? t : t.charAt(0).toLowerCase() + t.slice(1));
/** 15531 prints one sentence for each way of playing. Only one of them is true here. */
export function suits(id: string | undefined, text: string, solo: boolean): string { return id !== MAPS ? text : text.replace(solo ? /In competitive play, [^.]*\.\s*/ : /In solo or cooperative play, [^.]*\.\s*/, '').replace(/^In (?:competitive|solo or cooperative) play, (.)/, (_, x: string) => x.toUpperCase()); }
/** Kept for the books of the campaign, and not worth a line on a page: something else says it. */
export const silent = (e: Entry): boolean => (e.k === 'next' && e.ent === CONTRACT) || (e.k === 'mark' && e.name === 'Vault Reserve');
/** What a line of the ledger says, without its number. */
export function lineText(e: Entry): string {
  const who = e.name ?? '', n = e.n ?? 0;
  if (e.k === 'mark' && e.ent === CONTRACT) return /^A side contract/.test(e.why) ? 'A side contract is agreed for the next adventure' : /^The term/.test(e.why) ? `The side contract is a ${who}` : /not completed/.test(e.why) ? `The side contract, a ${who}, was not completed. It pays nothing` : /^Void: /.test(e.why) ? 'The side contract is void: there is none in the Triumph Finale' : 'The side contract is cancelled: no term can be met in this adventure';
  if (e.k === 'mark' && who === 'Vault Reserve') return `The Vault Reserve pays ${Math.abs(n)}c: ${e.why.replace(/: \d+c from the Vault Reserve$/, '')}`;
  switch (e.k) {
    case 'coins': return e.why;
    case 'item': return `${Math.abs(e.n ?? 1) > 1 ? `${Math.abs(e.n!)} × ` : ''}${who}: ${low(e.why, e.ent)}`;
    case 'wound': return n > 0 ? `${who}: ${many(n, 'Wound')}. ${e.why}` : `${who}: ${many(-n, 'Wound')} healed. ${e.why}`;
    case 'injury': { const x = nameOf(`inj.${Math.abs(n)}`); return n < 0 ? `${who} is healed of ${x}` : `${who}: ${x}. ${e.why}`; }
    case 'level': case 'death': case 'raise': return `${who} ${/^Returned/.test(e.why) ? `is ${low(e.why, e.ent)}` : low(e.why, e.ent)}`;
    case 'grave': return `${who} is lost for good. ${e.why.replace(/^Never returned: /, '')}`;
    case 'next': case 'mark': return /^For /.test(e.why) ? `${who}, ${low(e.why, e.ent)}` : /^Removed: /.test(e.why) ? `${who} is free of ${e.why.slice(9)}` : /^Learns /.test(e.why) ? `${who} ${low(e.why, e.ent)}` : `${who}: ${low(e.why, e.ent)}`;
    case 'retire': case 'join': case 'fate': return `${who}: ${low(e.why, e.ent)}`;
    default: return who ? `${who}: ${low(e.why, e.ent)}` : e.why;
  }
}
/** What an errand of the usual round would do, as something to be done: 'Treat a Wound of Larchfall'. */
export function todo(x: Errand): string {
  const l = x.entries.filter((e) => !silent(e) && e.k !== 'coins'), one = l[0], who = l.find((e) => e.hero)?.name ?? one?.name ?? '', names = (f: (e: Entry) => string): string => list([...new Set(l.map(f))]);
  switch (x.act) {
    case CONTRACT: return 'Accept a side contract';
    case MAPS: return 'Study the maps in the Map Room';
    case 'town.chirurgeons-care': { const n = l.reduce((k, e) => k - (e.k === 'wound' ? e.n ?? 0 : 0), 0); return `Treat ${n > 1 ? `${n} Wounds` : 'a Wound'} of ${who}`; }
    case 'town.cleanse-affliction': return `Heal ${who} of ${names((e) => (e.k === 'injury' ? nameOf(`inj.${Math.abs(e.n ?? 0)}`) : e.why.replace(/^Removed: /, '')))}`;
    case 'town.quiet-the-bells': return `Quiet the Bells for ${who}`;
    case 'town.resurrection': return `Bring back ${who}`;
    case 'town.train': return `Train ${who} to ${l.filter((e) => e.k === 'level').at(-1)?.why.replace(/^Reaches /, '') ?? 'the next Level'}`;
    case 'town.research-power': return `Teach ${who} ${names((e) => e.why.replace(/^Learns /, ''))}`;
    case 'town.transcribe-lore': return `Let ${who} exchange a Power: ${names((e) => e.why.replace(/^Learns /, ''))}`;
    case 'town.retrain': return `Retrain ${who}: ${names((e) => e.why)}`;
    case 'town.scribe-scroll': return `Write down ${names((e) => e.name ?? '')}`;
    case 'town.masterwork-upgrade': return `Upgrade to ${names((e) => e.name ?? '')}`;
    case 'town.commission-rare-item': return `Commission ${names((e) => e.name ?? '')}`;
    case 'hire': return `Hire ${names((e) => e.name ?? '')}`;
  }
  if (one?.k === 'comp') return `Build ${one.name}`;
  if (x.key === 'gear') return 'Hand out the equipment';
  const by = new Map<string, number>();
  for (const e of l) if (e.k === 'item') { const t = `${/^Bought/.test(e.why) ? 'Buy' : /^Sold/.test(e.why) ? 'Sell' : /commission/.test(e.why) ? 'Collect' : 'Take'}|${e.name}`; by.set(t, (by.get(t) ?? 0) + Math.abs(e.n ?? 1)); }
  return [...by].map(([t, n]) => { const [a, b] = t.split('|'); return `${a} ${n > 1 ? `${n} × ` : ''}${b}`; }).join('. ') || l.map((e) => lineText(e)).join('. ') || nameOf(x.act, 'Town');
}
/** Coins that the Vault Reserve pays in these lines (15664). */
export const vaulted = (l: readonly Entry[]): number => l.reduce((n, e) => n - (e.k === 'mark' && e.name === 'Vault Reserve' ? e.n ?? 0 : 0), 0);
/** The first sentence of the last page: how the campaign came to its end. */
export function ending(c: Campaign): string {
  const o = c.over!, mine = o.winners.includes(0), shared = mine && o.winners.length > 1, p = c.parties[0], rival = c.parties[1];
  return shared ? `${p.name} and ${rival!.name} finished their Strongholds in the same Town Phase.` : mine ? `The Stronghold of ${p.name} stands.` : o.winners.includes(1) ? `${rival!.name} have finished their Stronghold first.` : c.adv?.finale ? `${p.name} have lost the Triumph Finale.` : p.graves.length + p.dead.length >= 4 ? `${p.name} have buried too many.` : `${p.name} have nobody left to send.`;
}
