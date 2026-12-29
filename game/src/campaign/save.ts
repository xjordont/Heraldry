// Campaigns from earlier versions, and what one party may see of a campaign. src/save/ keeps the blobs.
import { copyData } from '../engine/clone.ts';
import { makeRng } from '../engine/rng.ts';
import type { Json, Side } from '../engine/types.ts';
import type { Campaign } from './types.ts';
import { VERSION } from './types.ts';

/** From version n to version n + 1, on a copy. */
export const STEPS: Record<number, (c: any) => any> = {};
/** Opens a saved campaign of any version, or says in one sentence why it cannot. */
export function migrate(old: unknown, to = VERSION): Campaign {
  const x = old as { v?: unknown; parties?: unknown; stack?: unknown; rng?: unknown } | null;
  if (!x || typeof x !== 'object' || Array.isArray(x) || !Number.isInteger(x.v) || !Array.isArray(x.parties) || !Array.isArray(x.stack) || !x.rng) throw new Error('This is not a campaign, or it is damaged.');
  if ((x.v as number) > to) throw new Error('This campaign was saved by a newer version of the game. Update the game to open it.');
  let c = copyData(x) as { v: number };
  while (c.v < to) { const step = STEPS[c.v]; if (!step) throw new Error(`This campaign was saved by version ${c.v} of the campaign rules, which this game can no longer read.`); c = { ...step(c), v: c.v + 1 }; }
  return c as unknown as Campaign;
}
/** What a party may know: not the dice to come, and of a rival its campaign records, but neither its plans nor what it does in a Town Phase before that ends. */
export function viewOf(c: Campaign, side: Side): Campaign {
  const x = copyData(c);
  x.rng = makeRng(0); x.seed = 0; x.stack = []; delete x.script;
  if (x.adv) x.adv.seed = 0;
  if (x.ask && x.ask.side !== side) x.ask = { ...x.ask, title: '', options: [], ...(x.ask.draft ? { draft: undefined } : {}) };
  // 15568: "Each party's campaign records are open information. A party need not announce its plans or its pending commission until the Town Phase ends."
  for (const p of x.parties) if (p.side !== side) {
    let order = p.x.commission ?? null;
    if (x.phase === 'town' && p.x.shown) { const { order: was, ...open } = p.x.shown as Record<string, Json>; Object.assign(p, open); order = was ?? null; }
    p.next = []; p.mods = []; p.boons = []; p.x = order ? { commission: order } : {}; delete p.town; delete p.style;
  }
  x.log = x.log.filter((e) => e.side === side || e.pub);
  return x;
}
