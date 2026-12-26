// What stands between a party and something it cannot pay for: the Coins that are short, what could be sold to raise them, and what a Journey takes off a price.
import type { Campaign, Gear } from '../../campaign/index.ts';
import { raisable } from '../../campaign/town.ts';
import { db, nameOf } from '../book.ts';
import { Btn } from '../kit.tsx';
import { list } from '../log.ts';
import { Money, to } from './parts.tsx';

/** What a sale would bring: of what nobody has in use, and of everything. Finds count with it. */
export const worthOf = (c: Campaign): { idle: number; all: number } => { const p = c.parties[0], l = [p.storage, ...p.heroes.map((m) => m.hero.items as Gear[])].flat(), finds = p.goods.reduce((n, g) => n + g.n, 0); return { idle: finds + raisable(l.filter((x) => !x.slot)), all: finds + raisable(l) }; };
/** "Dunefang costs 8c, 4c more than the party has. What nobody has in use would sell for 5c." Empty when a sale could not help. */
export function short(c: Campaign, name: string, price: number): string {
  const p = c.parties[0], has = p.coins + (p.town?.reserve ?? 0), miss = price - has, w = worthOf(c);
  if (miss <= 0) return '';
  const says = `${name} costs ${price}c, and the party has ${has}c.`;
  return w.idle >= miss ? `${says} What nobody has in use would sell for ${w.idle}c, which is enough.` : w.all >= miss ? `${says} Selling could raise it, if somebody gives up what they have in use.` : `${says} Even if everything were sold, it would not be enough.`;
}
/** Under someone who cannot be brought back for want of Coins: how to raise them. */
export function Raise({ c, name, price }: { c: Campaign; name: string; price: number }) {
  const t = short(c, name, price);
  return t ? <div class="raise-coins"><p class="why"><Money t={t} /></p>{!/Even if/.test(t) && <Btn onClick={() => to('go/shop/sell')}>Sell something</Btn>}</div> : null;
}
/** What a Journey still takes off a price at this place, so that a lower price does not look like a mistake. */
export function Cheaper({ c, slug }: { c: Campaign; slug: string }) {
  const book = db.value!, acts = book.campaignTables.locations.find((x) => x.slug === slug)?.actions ?? [], here = (at: string[]): boolean => at.includes(slug) || at.some((x) => acts.includes(x));
  const l = c.parties[0].mods.flatMap((m) => (m.uses !== 0 && (m.k === 'off' || m.k === 'free') && here(m.at) ? [{ m, of: m.at.filter((x) => acts.includes(x)).map((x) => nameOf(x)), who: c.parties[0].heroes.find((y) => y.hero.id === m.hero)?.hero.name }] : []));
  return <>{l.map(({ m, of, who }, i) => <p key={i} class="cheaper"><b>{nameOf(m.ent)}:</b> <Money t={`${m.uses === 1 || m.uses === undefined ? 'one' : `${m.uses}`} ${of.length ? list(of, 'or') : 'paid service here'}${who ? ` for ${who}` : ''} costs ${m.k === 'off' ? `${m.n}c less, and never less than 0c` : 'no TAP'}. The prices below count it.`} /></p>)}</>;
}
