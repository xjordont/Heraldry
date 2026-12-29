// Journey Home from the Sun-Drowned (15409 to 15428) and the Mire (15434 to 15453): the lists, what the vocabulary cannot say, and their battle rules.
import { G2 } from '../engine/space.ts';
import { TAG, type EffectFile, type RuleSpec, type Side, type State } from '../engine/types.ts';
import { setTables } from '../scenarios/data.ts';
import { wares } from '../scenarios/treasure.ts';
import { itemName } from '../setup/create.ts';
import { DB, WAIT } from './core.ts';
import { enrol, rosterNo } from './crew.ts';
import { cut, HOOKS, isConsumable } from './outcomes.ts';
import type { Out } from './types.ts';

const RANDOM: Out = { o: 'who', how: 'random' }, CHOSEN: Out = { o: 'who', how: 'choose' };
const HURT: Out = { o: 'next', x: { k: 'hp', n: '1d4' } };
const poisoned = (d: number): Out => ({ o: 'next', x: { k: 'cond', c: 'poisoned', d, until: 'own' } });
const WEAK: Out[] = [RANDOM, { o: 'next', x: { k: 'cond', c: 'weakened' } }];
const rule = (r: string): Out => ({ o: 'next', x: { k: 'rule', r } }), party = (r: string): Out => ({ o: 'next', x: { k: 'rule', r, all: true } });
const off = (...at: string[]): Out => ({ o: 'town', m: { k: 'off', n: 4, at, uses: 1 } });
const coins = (n: number): Out => ({ o: 'coins', n }), item = (e: string): Out => ({ o: 'item', e }), SCROLL: Out = { o: 'item', table: 'tier-1-scrolls' };
const SLOW: Out[] = [{ o: 'town', m: { k: 'tap', n: 3 } }];
const GROUP: Out[] = [{ o: 'next', x: { k: 'groups', n: 1 } }];
/** `n` inches, for up to `v` Heroes, who are chosen while deploying, as in 15375. */
const FORWARD: Out[] = [{ o: 'next', x: { k: 'fact', key: 'forward', n: 2, v: 2 } }];

export const JOURNEYS_3: Record<string, Out[]> = {
  'jny.sun-drowned.1': SLOW,
  'jny.sun-drowned.2': [RANDOM, HURT, { o: 'next', x: { k: 'luck', n: -1 } }],
  'jny.sun-drowned.3': [{ o: 'custom', fn: 'camp.caravan' }],
  'jny.sun-drowned.4': [coins(2)],
  'jny.sun-drowned.5': [CHOSEN, rule('jny.sun-drowned.5')],
  'jny.sun-drowned.6': GROUP,
  'jny.sun-drowned.7': FORWARD,
  'jny.sun-drowned.8': [coins(-1)],
  'jny.sun-drowned.9': [RANDOM, { o: 'check', ab: 'STR', fail: [HURT, poisoned(4)] }],
  'jny.sun-drowned.10': [],
  'jny.sun-drowned.11': [off('the-chapel', 'the-arcane-spire')],
  'jny.sun-drowned.12': [party('jny.sun-drowned.12')],
  'jny.sun-drowned.13': [item('psn.t1.basic-venom'), coins(1)],
  // The same words as Shattered Bridge (15376).
  'jny.sun-drowned.14': [{ o: 'custom', fn: 'j2.bridge' }],
  'jny.sun-drowned.15': WEAK,
  'jny.sun-drowned.16': [{ o: 'next', x: { k: 'weather', how: 'again' } }],
  'jny.sun-drowned.17': [coins(3)],
  'jny.sun-drowned.18': [item('gear.holy-water'), CHOSEN, rule('jny.sun-drowned.18')],
  'jny.sun-drowned.19': [off('the-ironworks')],
  'jny.sun-drowned.20': [coins(5), SCROLL],

  'jny.mire.1': [RANDOM, HURT, poisoned(6)],
  'jny.mire.2': SLOW,
  'jny.mire.3': [item('pot.t1.antitoxin'), CHOSEN, rule('jny.mire.3')],
  'jny.mire.4': [coins(2), CHOSEN, rule('jny.mire.4')],
  // Each half counts in its own mode only: nobody can win a roll-off alone (`rolloff`), and only a solo party chooses its ground (`ground`).
  'jny.mire.5': [{ o: 'next', x: { k: 'rolloff', to: 'us' } }, { o: 'next', x: { k: 'scenario' } }],
  'jny.mire.6': WEAK,
  'jny.mire.7': [{ o: 'lose', what: 'consumable', from: 'storage', none: [coins(-1)] }],
  'jny.mire.8': [CHOSEN, { o: 'next', x: { k: 'luck', n: 1 } }],
  'jny.mire.9': [item('pot.t1.antitoxin'), item('pot.t1.healing-potion')],
  'jny.mire.10': [],
  'jny.mire.11': GROUP,
  'jny.mire.12': [CHOSEN, rule('jny.mire.12')],
  // The Wound first: whoever dies of it has nothing left to be cured.
  'jny.mire.13': [RANDOM, { o: 'check', ab: 'STR', fail: [{ o: 'wound' }, { o: 'town', m: { k: 'free', at: ['town.chirurgeons-care'], uses: 1, that: true } }] }],
  'jny.mire.14': [{ o: 'buy', what: 'potion', tiers: [1, 2], pct: 50, noSale: true }],
  'jny.mire.15': [item('gear.holy-water'), coins(1)],
  'jny.mire.16': FORWARD,
  'jny.mire.17': [party('jny.mire.17')],
  'jny.mire.18': [off('the-chapel'), RANDOM, { o: 'check', ab: 'SPI', fail: [{ o: 'next', x: { k: 'cond', c: 'frightened' } }] }],
  /** The fact `ferry`: the party may ignore the first `n` reinforcement events. */
  'jny.mire.19': [{ o: 'next', x: { k: 'fact', key: 'ferry', n: 1 } }],
  'jny.mire.20': [coins(4), SCROLL],
};

/* ---------------------------------------------------------------- the hooks */

const MULE = 'pet.pack-mule';
Object.assign(HOOKS, {
  /** 15411: one Tier 1 consumable or one Pack Mule at half its price, or nothing. */
  'camp.caravan'(k, f) {
    setTables(DB.raw as never);
    const side = f.v.side as Side, ent = f.v.ent as string, p = k.party(side), dear = (n: number): string | null => (n > p.coins ? `It costs ${n}c, and the Treasury holds ${p.coins}c.` : null);
    const l = wares(k.apl(side)).filter((w) => w.price !== null && w.tier === 1 && isConsumable(w.item.e)), mule = cut(DB.companions.get(MULE).cost, 50);
    const no = rosterNo(p) ?? dear(mule);
    const a = k.one(f, 'what', { side, at: 'outcome.buy', title: `${k.name(ent)}: buy one Tier 1 consumable or a Pack Mule at 50% of its price.`, ent, options: [
      { id: MULE, label: k.name(MULE), ent: MULE, note: `${mule}c`, ...(no ? { no } : {}) },
      ...l.map((w) => { const n = cut(w.price!, 50), y = dear(n); return { id: w.item.e, label: itemName(DB, w.item), ent: w.item.e, note: `${n}c`, ...(y ? { no: y } : {}) }; }),
      { id: 'none', label: 'Buy nothing' },
    ] });
    if (!a) return WAIT;
    if (a === 'none') return;
    if (a === MULE) {
      k.pay(side, mule, `${k.name(ent)}: ${k.name(MULE)}`, ent);
      enrol(k, side, MULE, k.name(ent), ent);
      return;
    }
    const w = l.find((y) => y.item.e === a)!;
    k.pay(side, cut(w.price!, 50), `${k.name(ent)}: ${itemName(DB, w.item)}`, ent);
    k.give(side, { ...w.item, q: 1, noSale: 1 }, k.name(ent), ent);
  },
} satisfies typeof HOOKS);

/* --------------------------------------------------------- rules in battle */

/** Is there water on the way of the step that this combatant is trying, a Jump from here to there? */
const ford = (c: { s: State; self: number }): number => {
  const u = c.s.units[c.self], f = c.s.stack.findLast((x) => x.op === 'move' && x.v.u === c.self), to = (f?.v.path as [number, string][] | undefined)?.[Number(f!.v.i)]?.[0];
  if (to === undefined) return 0;
  const g = G2(c.s), x0 = u.sq % g.w, y0 = Math.floor(u.sq / g.w), dx = (to % g.w) - x0, dy = Math.floor(to / g.w) - y0, n = Math.max(Math.abs(dx), Math.abs(dy));
  for (let i = 0; i <= n; i++) {
    const at = (d: number): number => (n ? Math.floor((2 * d * i + n) / (2 * n)) : 0), sq = (y0 + at(dy)) * g.w + x0 + at(dx);
    for (let a = 0; a < u.sz; a++) for (let b = 0; b < u.sz; b++) if (g.tags[sq + a * g.w + b] & (TAG.shallow | TAG.deep)) return 1;
  }
  return 0;
};
/** Do they stand in the flooded tunnel of Flooded Section with Hidden Current (11641), whose water is no Terrain Tag? */
const flooded = (c: { s: State; self: number }): number => {
  const l = c.s.scen.flood as unknown as number[] | undefined, u = c.s.units[c.self], w = c.s.map.w;
  return l?.some((q) => { const x = (q % w) - (u.sq % w), y = Math.floor(q / w) - Math.floor(u.sq / w); return x >= 0 && y >= 0 && x < u.sz && y < u.sz; }) ? 1 : 0;
};
/** The first of these conditions in the adventure does not take hold. */
const ignores = (...c: string[]): RuleSpec['mods'] => [{ q: 'condSkip', once: 'adventure', if: c.map((x) => `e('c') == '${x}'`).join(' || ') }];
export const FNS_3 = { 'camp.ford': ford, 'camp.flooded': flooded };
export const RULES_3: EffectFile = {
  batch: 'camp-journey-3', source: '15405-15453',
  rules: {
    'jny.sun-drowned.5': { name: 'Hidden Oasis', mods: ignores('poisoned', 'burning') },
    'jny.sun-drowned.12': { name: 'Mirage Route', mods: [{ q: 'custom', if: "e('k') == 'initTwice' && round == 1" }] },
    'jny.sun-drowned.18': { name: 'Desert Pilgrims', mods: ignores('frightened') },
    'jny.mire.3': { name: 'Leechwater Pool', mods: ignores('poisoned', 'bleeding') },
    'jny.mire.4': { name: 'Salttide Tribute Coins', mods: [{ q: 'checkAdv', once: 'adventure', if: "(e('ab') == 'DEX' || e('ab') == 'STR') && (((e('kind') == 'terrain' || e('kind') == 'slip') && (terrain(self, 'water') || fn('camp.flooded') > 0)) || (e('kind') == 'jump' && fn('camp.ford') > 0))" }] },
    'jny.mire.12': { name: 'Fen Lanterns', mods: [{ q: 'checkAdv', once: 'adventure', if: "e('ab') == 'INT' || e('ab') == 'SPI'" }] },
    'jny.mire.17': { name: 'Fen Charm', mods: [{ q: 'custom', if: "e('k') == 'init' && round == 1", v: 1 }] },
  },
};
