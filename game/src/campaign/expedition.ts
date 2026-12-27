// Phase 1 (11.2.1): who goes, where to, and what happens on the road.
import { next32 } from '../engine/rng.ts';
import type { Climate, Side } from '../engine/types.ts';
import { apl, deployNo, hirelingLimit } from '../setup/advance.ts';
import { DB, defOps, K, WAIT } from './core.ts';
import type { NextIn, Out, Party } from './types.ts';

/** In the order of the d6 (11125). */
export const CLIMATES: readonly [Climate, string][] = [['greenmark', 'Greenmark'], ['ashlands', 'Ashlands'], ['undermarches', 'Undermarches'], ['pale-city', 'Pale City'], ['sun-drowned', 'Sun-Drowned'], ['mire', 'The Mire']];
/** 11.5.1: with this many permanent deaths a solo campaign is lost. */
const DEATHS = 4;

/** The ten Expedition events (15258 to 15267). */
export const EVENTS: Record<string, Out[]> = {
  'exp.1': [{ o: 'next', x: { k: 'rule', r: 'exp.1', all: true } }],
  'exp.2': [{ o: 'next', x: { k: 'weather', how: 'one' } }],
  'exp.3': [{ o: 'who', how: 'choose', why: 'Treacherous Path: who begins with 1d4 HP lost?' }, { o: 'next', x: { k: 'hp', n: '1d4' } }],
  'exp.4': [{ o: 'next', x: { k: 'rolloff', to: 'them' } }],
  'exp.5': [],
  'exp.6': [{ o: 'buy', what: 'consumable', tiers: [1, 2], pct: 50, noSale: true, hero: true }],
  'exp.7': [{ o: 'who', how: 'choose', why: 'A Moment of Rest: who begins with 1 more Luck Point?' }, { o: 'next', x: { k: 'luck', n: 1 } }],
  'exp.8': [{ o: 'next', x: { k: 'fact', key: 'shift', n: 1 } }],
  'exp.9': [{ o: 'next', x: { k: 'global', r: 'exp.9' } }],
  'exp.10': [{ o: 'next', x: { k: 'fact', key: 'outside', n: 2 } }],
};
/** Everything of one kind that waits for this adventure. */
const waiting = <T extends NextIn['k']>(p: Party, k: T): Extract<NextIn, { k: T }>[] => p.next.map((x) => x.x).filter((x): x is Extract<NextIn, { k: T }> => x.k === k);
/** Heroes that each side can field: the same number on both (14877). */
const most = (k: K): number => Math.min(4, ...k.c.parties.map((p) => p.heroes.length), ...(k.rival ? [k.c.size] : []));

defOps({
  /** The next adventure begins: records of the dead are discarded (15167), and everyone is at full strength again (15121). */
  begin(k) {
    const c = k.c;
    c.n++;
    c.adv = { n: c.n, seed: next32(c.rng, 'setup') >>> 0, climate: '', scenario: '', apl: [], size: 0 };
    for (const p of c.parties) {
      for (const d of p.dead) k.log(p.side, { k: 'grave', hero: d.m.hero.id, name: d.m.hero.name, why: `Never returned: ${d.why}`, ent: 'rule.11-1-5.die', pub: 1 });
      p.graves.push(...p.dead); p.dead = [];
      for (const m of p.heroes) delete m.now;
    }
    if (!k.rival && c.parties[0].graves.length >= DEATHS) return k.end([], `${DEATHS} Heroes are dead for good.`, 'rule.11-5-1');
    // 14877 to 14884: a side that has nobody left to field has lost.
    const alive = c.parties.filter((p) => p.heroes.length);
    if (alive.length < c.parties.length) return k.end(alive.map((p) => p.side), alive.length ? `${c.parties.find((p) => !p.heroes.length)!.name} has no Heroes left.` : 'Nobody is left.', k.rival ? 'rule.10-6-1.competitive-pvpve-play' : 'rule.11-5-1');
  },
  /** The Active Party (11.1.2). */
  party(k, f) {
    const p = k.party(f.v.side), n = most(k);
    const a = k.ask(f, 'who', { side: p.side, at: 'party', title: 'Who goes on this adventure?', ent: 'rule.11-1-2', options: k.heroes(p.heroes), min: k.rival ? n : 1, max: n });
    if (!a) return WAIT;
    p.active = p.heroes.map((m) => m.hero.id).filter((id) => a.includes(id));
    k.c.adv!.size = a.length;
    k.c.adv!.apl[p.side] = apl(k.crew(p.side).map((m) => m.hero));
  },
  /** Active Hirelings, each under one Hero (15543). */
  hirelings(k, f) {
    const p = k.party(f.v.side), crew = k.crew(p.side).map((m) => m.hero), lim = hirelingLimit(DB, crew.length).max, to: Record<string, string> = {};
    for (const x of p.hirelings) {
      const took = p.hirelings.filter((y) => to[y.id]), full = took.length >= lim;
      const why = (id: string): string | null => (full ? `A party of ${crew.length} may take ${lim} Hirelings.` : deployNo(DB, crew, [...took, x], { ...to, [x.id]: id }));
      if (!crew.some((h) => !why(h.id))) continue;
      const a = k.one(f, x.id, { side: p.side, at: 'hireling', title: `Who commands ${x.name}?`, ent: x.entry, options: [{ id: 'none', label: `${x.name} stays at the Stronghold` }, ...crew.map((h) => { const no = why(h.id); return { id: h.id, label: h.name, ...(no ? { no } : {}) }; })] });
      if (!a) return WAIT;
      if (a !== 'none') to[x.id] = a;
    }
    p.command = to;
  },
  /** Things that somebody has to carry: one of a kind for each Hero (14007). Whatever has a rule of its own stays with its bearer as long as they come along (D-771). */
  goods(k, f) {
    const p = k.party(f.v.side), crew = k.crew(p.side), l = p.goods.filter((g) => g.luck || g.r);
    if (k.first(f, 'clear')) for (const g of l) if (!g.r || !crew.some((m) => m.hero.id === g.hero)) delete g.hero;
    for (const g of l) {
      if (g.r && g.hero) continue;
      if (crew.every((m) => l.some((y) => y !== g && y.ent === g.ent && y.hero === m.hero.id))) continue;
      const a = k.one(f, g.id, { side: p.side, at: 'goods', title: `Who carries the ${g.name}?`, ent: g.ent, options: [...k.heroes(crew, (m) => (l.some((y) => y !== g && y.ent === g.ent && y.hero === m.hero.id) ? `No Hero carries more than 1 ${g.name}.` : null)), { id: 'none', label: 'Nobody' }] });
      if (!a) return WAIT;
      if (a !== 'none') g.hero = a; else delete g.hero;
    }
  },
  /** Climate and Core Scenario (10.1.1, 14723). */
  ground(k, f) {
    const c = k.c, v = c.adv!;
    if (v.finale) return;
    const pick = k.rival ? 'roll' : k.one(f, 'climate', { side: 0, at: 'climate', title: 'Which Climate does the expedition go to?', ent: 'rule.10-1-1', options: [...CLIMATES.map(([id, label]) => ({ id, label })), { id: 'roll', label: 'Roll for it' }] });
    if (!pick) return WAIT;
    const at = pick === 'roll' ? CLIMATES[k.roll(f, 'climate', 6, 'Climate', 'rule.10-1-1') - 1][0] : (pick as Climate), roll = (key: string): string => `scn.${at}-${k.roll(f, key, 6, 'Core Scenario', 'rule.10-1-1')}`;
    let id = roll('scenario');
    // 15815: not the same Core Scenario twice in a row, if one more roll can help it. For solo and cooperative play.
    if (!k.rival && id === c.past[c.past.length - 1]?.scenario) id = roll('again');
    const more = k.rival ? [] : c.parties.flatMap((p) => waiting(p, 'scenario')).map((_, i) => roll(`more${i}`));
    const l = [...new Set([id, ...more])];
    if (l.length > 1) { const a = k.one(f, 'which', { side: 0, at: 'scenario', title: 'Which Core Scenario do you play?', ent: 'town.map-room', options: l.map((x) => ({ id: x, label: DB.scenarios.get(x).name, ent: x })) }); if (!a) return WAIT; id = a; }
    v.climate = at; v.scenario = id;
  },
  /** One roll on the Expedition Event Table for each party. */
  event(k, f) {
    const n = k.roll(f, 'd', 10, 'Expedition Event', 'rule.11-2-1'), ent = `exp.${n}`;
    if (k.first(f, 'say')) k.ev.push({ t: 'result', side: f.v.side, ent });
    // 14762 to 14777: without an opposing party there is nobody who could win the Setup Roll-off.
    if (n === 4 && !k.rival) return;
    if (!k.outs(f, 'do', EVENTS[ent], ent, 'event')) return WAIT;
  },
  /** The Weather, where something from the campaign changes the roll. Otherwise the battle rolls it. */
  weather(k, f) {
    const v = k.c.adv!, l = DB.weather.all.filter((w) => w.climate === v.climate), how = k.c.parties.flatMap((p) => waiting(p, 'weather').map((x) => ({ how: x.how, side: p.side }))), row = (r: number): string => l.find((w) => r >= w.roll[0] && r <= w.roll[1])!.id;
    if (!how.length || !l.length || k.c.variants.includes('matched')) return;
    if (how.some((x) => x.how === 'one')) { v.weather = row(1); return; }
    const d = (key: string): string => row(k.roll(f, key, 6, 'Weather', 'rule.10-5-2')), ask = (key: string, side: Side, title: string, of: [string, string][]): string | null => k.one(f, key, { side, at: 'weather', title, options: of.map(([id, label]) => ({ id, label })) });
    const twice = how.find((x) => x.how === 'twice');
    let w = d('w');
    if (twice) { const two = d('w2'), a = two === w ? w : ask('two', twice.side, 'Which Weather?', [[w, k.name(w)], [two, k.name(two)]]); if (!a) return WAIT; w = a; }
    for (const [i, x] of how.filter((y) => y.how === 'again').entries()) { const a = ask(`again${i}`, x.side, `The Weather is ${k.name(w)}. Roll again?`, [['yes', 'Roll again'], ['no', 'Keep it']]); if (!a) return WAIT; if (a === 'yes') w = d(`again${i}`); }
    v.weather = w;
  },
});
/** What the setup sequence reads: who wins the Setup Roll-off without a roll. Two automatic wins cancel each other (11078). */
export function rolloff(parties: readonly Party[]): Side | -1 {
  const wins = parties.flatMap((p) => waiting(p, 'rolloff').map((x) => (x.to === 'us' ? p.side : ((1 - p.side) as Side))));
  return parties.length < 2 || !wins.length || new Set(wins).size > 1 ? -1 : wins[0];
}
