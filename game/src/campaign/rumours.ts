// What people at the Grand Hall say about the other party of a rival campaign: only the lines of the ledger that a campaign tells in public (`pub`), in the order in which they
// happened, and how far the other Stronghold has come. The campaign records of both parties are open (RC532 15568), as they stood before the Town Phase that is under way (D-4).
import type { Side } from '../engine/types.ts';
import { DB } from './core.ts';
import type { Campaign, Entry } from './types.ts';

export interface Rumour { text: string; /** What it is about, for a picture: 'standing' is no news. */ k: Entry['k'] | 'standing'; hero?: string; ent?: string }

const count = (n: number, one: string): string => `${['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten'][n] ?? n} ${one}${n === 1 ? '' : 's'}`;
/** One line of the ledger as a sentence, or null for what is no news. `n`: Components that stood with this one. */
function tell(e: Entry, party: string, n: number): string | null {
  const who = e.name ?? 'Somebody';
  switch (e.k) {
    case 'join': return `${who} has signed on with ${party}.`;
    case 'death': { const at = /^Died in (.+)$/.exec(e.why)?.[1]; return at ? `${who} of ${party} died in ${at}.` : `${who} of ${party} is dead. The cause: ${e.why}.`; }
    case 'grave': return `${who} of ${party} was never brought back.`;
    case 'raise': return `${who} of ${party} walks again. The Chapel has seen to it.`;
    case 'retire': return `${who} has left ${party} for a quieter life${/^Retires( at Level \d+)$/.exec(e.why)?.[1] ?? ''}.`;
    case 'slain': return `${who}, in the pay of ${party}, did not come home. ${e.why}.`;
    case 'comp': return `${who} of ${party} stands. ${n > 4 ? 'It was the fifth Component.' : `That makes ${n} of 5 Components.`}`;
    case 'mark': { const at = /^Assigned to (.+): /.exec(e.why)?.[1]; return at ? `${who}, once of ${party}, was seen at work there: in ${at}.` : /Legendary Veteran/.test(e.why) ? `They call ${who} of ${party} a Legendary Veteran now.` : null; }
    default: return null;
  }
}
/** What `me` hears at the Grand Hall: everything since the last visit, and then how the race stands. Nothing in a solo campaign. */
export function rumours(c: Campaign, me: Side): Rumour[] {
  const foe = c.parties[1 - me];
  if (c.mode !== 'rival' || !foe) return [];
  // D-4 (owner): what either party does in a Town Phase is revealed when that phase ends, to both at once.
  const told = (e: Entry): boolean => c.phase !== 'town' || e.adv < c.n || e.ph !== 'town';
  const all = c.log.filter((e) => e.side === foe.side && e.pub && told(e)), out: Rumour[] = [];
  const fresh = (e: Entry): boolean => e.adv > 0 && (e.adv === c.n || (e.adv === c.n - 1 && e.ph === 'town'));
  const known = new Set(all.filter((e) => e.k === 'join' || e.k === 'raise').map((e) => e.hero)), names = foe.heroes.filter((m) => known.has(m.hero.id)).map((m) => `${m.hero.name} (Level ${m.hero.lvl})`);
  let n = 0;
  for (const e of all) {
    if (e.k === 'comp') n++;
    const text = fresh(e) ? tell(e, foe.name, n) : null;
    if (text) out.push({ text, k: e.k, ...(e.hero ? { hero: e.hero } : {}), ...(e.ent ? { ent: e.ent } : {}) });
  }
  if (!out.length) out.push({ text: `Nobody has heard anything new about ${foe.name}.`, k: 'standing' });
  const heroes = all.reduce((x, e) => x + (e.k === 'join' || e.k === 'raise' ? 1 : e.k === 'death' || e.k === 'retire' ? -1 : 0), 0), next = DB.campaignTables.componentCost.find((x) => x.done === n || (x.orMore && n >= x.done))!.cost;
  out.push({ text: `${count(heroes, 'Hero').replace(/Heros$/, 'Heroes')} on the Roster of ${foe.name}${names.length ? `: ${names.join(', ')}` : ''}.`, k: 'standing' });
  out.push({ text: n > 4 ? `The Stronghold of ${foe.name} is complete.` : `${count(n, 'Component')} of the 5 in the Stronghold of ${foe.name}. The next would cost them ${next}c.`, k: 'standing' });
  const open = (c.phase === 'town' ? foe.x.shown : undefined) as { coins?: number; storage?: unknown[] } | undefined, kept = (open?.storage ?? foe.storage).length;
  out.push({ text: `${foe.name} holds ${open?.coins ?? foe.coins}c in its Treasury, and ${count(kept, 'item').toLowerCase()} in Storage.`, k: 'standing' });
  return out;
}
