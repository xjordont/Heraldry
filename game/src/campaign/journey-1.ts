// Journey Home, the Greenmark and the Ashlands (15309 to 15353): the results, and the battle rules that some of them bring along.
import { C } from '../engine/content.ts';
import { OPS as FRAMES, take, type G } from '../engine/core.ts';
import type { ECtx } from '../engine/expr.ts';
import { sum, touch } from '../engine/query.ts';
import type { EffectFile, Side, Unit } from '../engine/types.ts';
import { HOOKS, later } from './outcomes.ts';
import type { NextIn, Out } from './types.ts';

const next = (x: NextIn): Out => ({ o: 'next', x });
const one = (why: string): Out => ({ o: 'who', how: 'choose', why });
const RANDOM: Out = { o: 'who', how: 'random' };
/** This many Coins off the cost of one thing at a place, or of one action. */
const off = (n: number, at: string): Out => ({ o: 'town', m: { k: 'off', n, at: [at], uses: 1 } });
const BANDAGES: Out = { o: 'item', e: 'gear.bandages' }, ANTITOXIN: Out = { o: 'item', e: 'pot.t1.antitoxin' }, SCROLL: Out = { o: 'item', table: 'tier-1-scrolls' };

export const JOURNEYS_1: Record<string, Out[]> = {
  'jny.greenmark.1': [{ o: 'coins', n: -3 }],
  'jny.greenmark.2': [RANDOM, next({ k: 'hp', n: '1d8 + half' })],
  'jny.greenmark.3': [BANDAGES],
  'jny.greenmark.4': [one("Hunter's Path: who may deploy 2\" farther forward?"), next({ k: 'fact', key: 'forward', n: 2 })],
  'jny.greenmark.5': [one('Antlered Path Shrine: who finds the struck stones?'), next({ k: 'rule', r: 'jny.greenmark.5', v: { luck: 1 } })],
  'jny.greenmark.6': [{ o: 'choice', title: 'Broken Cart Track: the party loses time.', of: [{ label: 'Pay 3c', cost: 3 }, { label: 'The next Town Phase grants 3 TAP', do: [{ o: 'town', m: { k: 'tap', n: 3 } }] }] }],
  // "One purchase": goods that are bought, and not the advance of a recruit.
  'jny.greenmark.7': [off(2, 'town.buy-and-sell-goods')],
  'jny.greenmark.8': [one('Quiet Stream: who will ignore the first Bleeding, Burning, or Poisoned?'), next({ k: 'rule', r: 'jny.greenmark.8' })],
  'jny.greenmark.9': [{ o: 'coins', n: 1 }],
  'jny.greenmark.10': [],
  'jny.greenmark.11': [next({ k: 'fact', key: 'regroup', n: 1 })],
  'jny.greenmark.12': [{ o: 'buy', what: 'consumable', tiers: [1], pct: 75 }],
  'jny.greenmark.13': [one('Sacred Oak: who has Advantage on their first SPI Check?'), next({ k: 'rule', r: 'jny.greenmark.13' })],
  'jny.greenmark.14': [{ o: 'lose', what: 'mundane', from: 'carried', pay: 1 }],
  'jny.greenmark.15': [one('Dry Camp: who begins with 1 more Luck Point?'), next({ k: 'luck', n: 1 })],
  'jny.greenmark.16': [next({ k: 'global', r: 'camp.reveal' })],
  'jny.greenmark.17': [next({ k: 'rule', r: 'jny.greenmark.17', all: true })],
  'jny.greenmark.18': [next({ k: 'groups', n: 1 })],
  'jny.greenmark.19': [off(2, 'the-chapel')],
  'jny.greenmark.20': [{ o: 'coins', n: 1 }, BANDAGES],

  'jny.ashlands.1': [RANDOM, next({ k: 'hp', n: '1d6' })],
  'jny.ashlands.2': [RANDOM, next({ k: 'cond', c: 'weakened' })],
  'jny.ashlands.3': [{ o: 'coins', n: 2 }, next({ k: 'rule', r: 'jny.ashlands.3', all: true })],
  'jny.ashlands.4': [SCROLL],
  'jny.ashlands.5': [{ o: 'town', m: { k: 'tap', n: 3 } }],
  'jny.ashlands.6': [{ o: 'town', m: { k: 'sale', pct: 75, uses: 1 } }],
  'jny.ashlands.7': [ANTITOXIN, one('Ashen Courtyard: who has Advantage against the first curse?'), next({ k: 'rule', r: 'jny.ashlands.7' })],
  'jny.ashlands.8': [{ o: 'coins', n: -1 }],
  'jny.ashlands.9': [{ o: 'custom', fn: 'journey.map' }],
  'jny.ashlands.10': [],
  'jny.ashlands.11': [one('Broken Idol: who has +1 on their first INT Check?'), next({ k: 'rule', r: 'jny.ashlands.11' })],
  'jny.ashlands.12': [RANDOM, { o: 'check', ab: 'SPI', fail: [next({ k: 'cond', c: 'frightened' })] }],
  'jny.ashlands.13': [off(4, 'the-ironworks')],
  'jny.ashlands.14': [ANTITOXIN, { o: 'coins', n: 1 }],
  'jny.ashlands.15': [one('Old Pilgrim Road: who begins with 1 more Luck Point?'), next({ k: 'luck', n: 1 })],
  'jny.ashlands.16': [next({ k: 'weather', how: 'twice' })],
  'jny.ashlands.17': [{ o: 'choice', title: 'Looted Burial Niche: what does the party take?', of: [{ label: 'A random Tier 2 Special Item', do: [{ o: 'item', table: 'tier-2-special-items' }] }, { label: '4c', do: [{ o: 'coins', n: 4 }] }] }],
  'jny.ashlands.18': [RANDOM, next({ k: 'hp', n: '1d4' }), next({ k: 'cond', c: 'poisoned', d: 4, until: 'own' })],
  'jny.ashlands.19': [off(4, 'the-arcane-spire')],
  'jny.ashlands.20': [{ o: 'coins', n: 4 }, SCROLL],
};
/** A map of the ground ahead (15342): the Setup Roll-off against a rival, and otherwise one more Core Scenario to choose from. */
HOOKS['journey.map'] = (k, f) => { later(k, f.v.side as Side, { ent: f.v.ent, from: f.v.from, x: k.rival ? { k: 'rolloff', to: 'us' } : { k: 'scenario' } }); };

/* ---------------------------------------------------------- in the battle */

const SHRINE = 'jny.greenmark.5';
export const RULES_1: EffectFile = {
  batch: 'camp-journey-1', source: '15309-15353',
  rules: {
    // The point is lent for the one Check that it is good for, so that all the rules about Luck hold (2.10), and is taken back if nobody spends it.
    [SHRINE]: { on: [{ at: 'checkRolled', if: "ab == 'SPI'", do: [{ op: 'custom', fn: 'jny.lend' }] }, { at: 'checkPassed', do: [{ op: 'custom', fn: 'jny.back' }] }, { at: 'checkFailed', do: [{ op: 'custom', fn: 'jny.back' }] }] },
    'jny.greenmark.8': { on: [{ at: 'condGained', once: 'adventure', if: "cname == 'bleeding' || cname == 'burning' || cname == 'poisoned'", do: [{ op: 'custom', fn: 'jny.stream' }] }] },
    'jny.greenmark.13': { mods: [{ q: 'checkAdv', type: 'SPI', once: 'adventure' }] },
    'jny.greenmark.17': { mods: [{ q: 'custom', if: "e('k') == 'init' && round == 1", v: 1 }] },
    'jny.ashlands.3': { mods: [{ q: 'checkAdv', type: 'INT', once: 'party', if: "kind == 'interact' && (about('lock') || about('door'))" }] },
    'jny.ashlands.7': { mods: [{ q: 'checkAdv', once: 'adventure', if: "resists('cursed') || fn('camp.curse') > 0" }] },
    'jny.ashlands.11': { mods: [{ q: 'check', type: 'INT', v: 1, once: 'adventure' }] },
  },
};
type Op = (typeof FRAMES)[string];
const who = (g: G, f: { v: Record<string, any> }): Unit => g.s.units[(f.v.c as { self: number }).self];
const luck = (g: G, u: Unit, n: number): void => { u.luck += n; g.emit('luck', { u: u.id, was: u.luck - n, now: u.luck }); };
export const OPS_1: Record<string, Op> = {
  /** u.x.shrine: the first roll that the point is good for has come. u.x.lent: their Luck Points while they have it in hand. */
  'x:jny.lend'(g, f) {
    const u = who(g, f);
    g.pop();
    if (u.x?.shrine) return;
    luck(g, u, 1);
    Object.assign((u.x ??= {}), { shrine: 1, lent: u.luck });
  },
  'x:jny.back'(g, f) {
    const u = who(g, f), n = u.x?.lent;
    g.pop();
    if (n === undefined) return;
    delete u.x!.lent;
    if (u.luck >= Number(n)) luck(g, u, -1);
  },
  /** Ignored, and not ended: nobody becomes immune because of it. */
  'x:jny.stream'(g, f) {
    const u = who(g, f), c = (f.v.c as { e?: { c?: string } }).e?.c;
    g.pop();
    if (!u.cond.some((x) => x.c === c)) return;
    u.cond = u.cond.filter((x) => x.c !== c);
    touch(g.s);
    g.emit('cond.end', { u: u.id, c, why: 'Quiet Stream' });
    g.emit('note', { u: u.id, c, why: 'Quiet Stream', k: 'immune' });
  },
};
export const FNS_1: Record<string, (c: ECtx) => number> = {
  /** Does this Check, or what calls for it, come from something that its rule calls a curse? */
  'camp.curse': (c) => ((c.src?.v?.tags as string[] | undefined)?.includes('curse') || (typeof c.e?.ent === 'string' && C.rules.get(c.e.ent)?.spec.tags?.includes('curse')) ? 1 : 0),
};
let wrapped = false;
/** 15313 opens the Injuries Roll to one Luck Point. The engine asks nothing there, so the question comes around its own handler: roll, ask, and hand the die over. */
export function openInjuries(): void {
  if (wrapped) return;
  wrapped = true;
  const roll = FRAMES.injury;
  FRAMES.injury = (g, f) => {
    const u = g.s.units[f.v.u as number], why = 'Injuries Roll';
    if (f.step === 0) {
      if (u.x?.shrine || !u.rules.some((r) => r.r === SHRINE)) return roll(g, f);
      (u.x ??= {}).shrine = 1;
      f.v.nat = g.d(20, why);
      f.step = 1;
      const n = Math.max(1, Math.min(20, f.v.nat + sum(g.s, 'custom', u.id, { e: { k: 'injury' } }) + Number(u.x.injuryMod ?? 0)));
      return g.ask(u.side as 0 | 1, 'pick', u.id, `${u.name}, Injuries Roll: ${n}, ${C.name(`inj.${n}`)}.`, [{ id: 'yes', label: 'Spend the Luck Point of the shrine and reroll' }, { id: 'no', label: 'Keep it' }], { ent: SHRINE });
    }
    const a = take(f) as string[] | undefined, nat = a?.[0] === 'yes' ? g.d(20, `${why} (Luck)`) : (f.v.nat as number), own = g.d;
    let used = false;
    g.d = (...x: Parameters<G['d']>) => { if (used) return own.apply(g, x); used = true; return nat; };
    try { return roll(g, f); } finally { delete (g as { d?: unknown }).d; }
  };
}
