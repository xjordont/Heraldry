// What a player would otherwise look up: the way out as a side of the map, the Secondary Objectives, the Pressure Clock, a price that a Journey lowers,
// a life that a sale can pay for, and a report that agrees with itself.
import { beforeAll, describe, expect, it } from 'vitest';
import type { Db } from '../../src/data/load.ts';
import type { Campaign } from '../../src/campaign/index.ts';
import { begin } from '../../src/game/battle.ts';
import { briefing, facts, hereOf, known } from '../../src/game/brief.ts';
import { CampaignSession, openKept, openRules, startCampaign } from '../../src/game/campaign.ts';
import { makePlan, type Plan } from '../../src/game/plan.ts';
import { ended, type Ending } from '../../src/game/quick.ts';
import { clockFact, peril, wayOut } from '../../src/game/ways.ts';
import { SCN } from '../../src/scenarios/index.ts';
import { crowd, plural } from '../../src/ui/log.ts';
import { ready } from '../kit.ts';

let db: Db;
beforeAll(async () => { db = await ready(); openRules(db); });
const plan = (scenario: string, mode: Plan['mode'], size = mode === 'pve' ? 3 : 4, seed = 7): Plan => makePlan(db, { from: 'skirmish', seed, scenario, mode, size, variants: ['auto-setup'] });
const core = (): string[] => [...SCN.scenarios.keys()].filter((x) => /^scn\.(?!basic|learn)/.test(x));

describe('the terms on the map', () => {
  it('name every Secondary Objective with what to do, what it pays, why it matters, and whose it is', () => {
    const all = (db.raw as unknown as { secondary: { id: string; climate: string }[] }).secondary;
    expect(all).toHaveLength(120);
    all.forEach((x, i) => {
      const mode = i % 2 ? 'pve' as const : 'pvpve' as const, base = plan(`scn.${x.climate}-1`, mode), p = { ...base, variants: [...base.variants, `sec:${x.id}`] }, s = begin(p).state, b = briefing(db, s, p, []), g = b.goals.find((y) => y.ent === x.id)!;
      if (process.env.SHOW) console.log(`${g.name}: ${g.text}`);
      expect(g.secondary, x.id).toBe(true);
      expect(g.text!.length, x.id).toBeGreaterThan(45);
      expect(g.text, x.id).toMatch(mode === 'pve' ? /Major Victory needs it|counts as completed/ : /Rolled by /);
      const f = b.facts!.find((y) => y.head === `Secondary Objective: ${g.name}`)!;
      expect(`${f.text}${g.text}`, x.id).not.toMatch(/× APL|if \*\*APL|undefined|NaN/);
    });
  });
  it('give the way out as a side of the map, wherever Heroes have to leave', () => {
    const says: Record<string, string> = {};
    for (const id of core()) { const p = plan(id, 'pve'), s = begin(p).state; says[id] = wayOut(s); const g = briefing(db, s, p, []).goals.filter((x) => /leaves? the battlefield|extracted$/.test(x.name) && /Hero/.test(x.name)); expect(g, id).toHaveLength(1); if (says[id]) expect(g[0].text).toBe(`By ${says[id]}.`); }
    expect(says['scn.undermarches-2']).toMatch(/^the north edge, at the top of the map \(row 1\)/);
    expect(says['scn.ashlands-6']).toBe('any edge of the map');
    expect(Object.entries(says).filter(([, v]) => !v).map(([k]) => k)).toEqual([]);
    expect(says['scn.ashlands-2']).toMatch(/^the Sealed Gateway at [A-Z]+\d+/);
    const p = plan('scn.undermarches-2', 'pve'), f = known(db, begin(p).state, facts(db, p.scenario, 'pve', hereOf(p)), hereOf(p));
    expect(f.find((x) => x.k === 'exits')!.text).toContain('On this map: **the north edge**, at the top of the map (row 1)');
    if (process.env.SHOW) console.log(says);
  });
  it('keep no count of a role that no party has in solo play', () => {
    const none: Record<string, RegExp> = { 'scn.greenmark-6': /stol|theft|poach/i, 'scn.ashlands-5': /stol|theft/i, 'scn.undermarches-5': /consecrat/i, 'scn.undermarches-6': /usurp/i, 'scn.sun-drowned-6': /jail|seal/i, 'scn.mire-3': /heist|stol/i, 'scn.mire-4': /corrupt/i, 'scn.mire-5': /usurp/i };
    for (const [id, no] of Object.entries(none)) { const p = plan(id, 'pve'), l = briefing(db, begin(p).state, p, []).goals.slice(1).filter((g) => !g.secondary).map((g) => g.name); if (process.env.SHOW) console.log(id, l); expect(l.filter((x) => no.test(x)), id).toEqual([]); }
  });
  it('leave out the role that solo play does not use, and one goal is not two', () => {
    const p = plan('scn.ashlands-6', 'pve'), b = briefing(db, begin(p).state, p, []); if (process.env.SHOW) console.log(JSON.stringify(b.goals, null, 1), JSON.stringify(b.facts, null, 1)); const l = b.goals.map((g) => g.name);
    expect(l).toContain('Binding Points Broken');
    expect(l).not.toContain('Binding Points Sealed');
    expect(l).not.toContain('Heroes extracted');
    expect(l).toContain('2 Heroes leave the battlefield');
  });
  it('say what the Pressure Clock does each round, and how to hold it back', () => {
    const l = (db.raw as unknown as { clocks: Parameters<typeof clockFact>[0][] }).clocks.map(clockFact);
    expect(l[0]).toMatch(/Dangerous Terrain/); expect(l[1]).toMatch(/Wake one \*\*Resting\*\* Monster Group chosen by \*\*Random Determination\*\*/); // RC531 14901 expect(l[3]).toMatch(/Increase the Pursuit value/);
    expect(l[2]).toMatch(/Advance the Pressure Ritual by \*\*1\*\*[\s\S]*your party loses[\s\S]*To hold it back:\*\* \*\*Interact \[2 AP\]/);
    const p = plan('scn.ashlands-6', 'pve'), s = begin(p).state;
    expect(briefing(db, s, p, []).clock!.text).toMatch(/adds 1 .* at 6 your party loses.* Interact \[2 AP\] beside the Pressure Ritual marker at [A-Z]+\d+/);
  });
  it('warn of a Crumbling Ledge, and of nothing on firm ground', () => {
    const s = begin(plan('scn.undermarches-2', 'pve')).state, u = s.parties[0]!.heroes[0], bad = [...s.map.feat].flatMap((f, q) => (f >= 0 && s.map.features[f].sem?.includes('crumbling-ledge') ? [q] : []));
    expect(bad.length).toBeGreaterThan(0);
    expect(peril(s, u, bad[0])).toMatch(/Crumbling Ledge\. .*DEX Check, and on a failure they fall into the Chasm/);
    expect(peril(s, u, s.units[u].sq)).toBeNull();
    const map = s.objs.find((o) => o.key === 'map')!; map.held = u; s.units[u].carry.push(map.id);
    expect(peril(s, u, bad[0])).toMatch(/the Survey Map is lost, which loses the adventure\.$/);
  });
});

describe('the report of a draw', () => {
  it('says why Coins that differ decide nothing', () => {
    const p = plan('scn.sun-drowned-3', 'pvpve'), s = begin(p).state, end = ended(s, { winner: -1, grade: 'draw', coins: [], rivals: { coins: 3 } });
    for (const u of end.units) if (u.kind === 'hero') u.at = 'in';
    const l = briefing(db, end, p, []).report!.lines.join(' ');
    // 12015: where the Victory Conditions name no winner, the most total Coin Value wins, and then the Tiebreaker decides.
    expect(l).toContain('they do not decide this scenario. The party that escapes with the most total Coin Value wins. No Hero of either party escaped, so their Coin Value decides. By that count both have 0c, and the tiebreaker finds them level');
    expect(l).not.toContain('Neither came out ahead');
  });
});

describe('more than one of a kind', () => {
  it('keeps the book\'s plurals', () => {
    expect(['Font of Light', 'Royal Sarcophagus', 'Binding Point: hinge (Unsealed)', 'Goblin'].map(plural)).toEqual(['Fonts of Light', 'Royal Sarcophagi', 'Binding Points: hinge (Unsealed)', 'Goblins']);
    expect(crowd(['Goblin 1', 'Goblin 2'])).toBe('2 Goblins');
  });
});

/** In Town after one adventure, with these changes to the books. */
function town(end: Ending, change: (c: Campaign) => void, seed = 11): CampaignSession {
  const s = startCampaign({ mode: 'solo', seed, name: 'Quiet Bell', size: 3 }, { db, id: 'camp-w', name: 'Quiet Bell', keep: () => {}, breath: async () => {} });
  s.deal();
  const until = (at: string): void => { for (let i = 0; i < 300 && s.place.value !== at; i++) if (s.place.value === 'home' && s.told) s.read(); else if (s.choose() === null) throw new Error(at); };
  until('brief');
  const b = s.fight(true); b.force({ state: ended(b.state, end), events: [], next: null }, { give: 0 }); s.finish(); until('town');
  const k = structuredClone(s.saved());
  change(k.c);
  // The question is asked again, so that its options know the new books.
  return openKept(k, { db, id: 'camp-w', name: 'Quiet Bell', keep: () => {}, breath: async () => {} });
}
const SHRINE = { ent: 'jny.undermarches.6', k: 'off' as const, n: 4, at: ['the-chapel', 'the-ironworks'], uses: 1 };

describe('the briefing of a campaign', () => {
  it('names the Secondary Objective and the squares of the battle that begins', () => {
    for (const auto of [true, false]) for (const seed of [3, 4, 6]) {
      const s = startCampaign({ mode: 'solo', seed, name: 'Quiet Bell', size: 3 }, { db, id: 'camp-w', name: 'Quiet Bell', keep: () => {}, breath: async () => {} });
      s.deal();
      for (let i = 0; i < 300 && s.place.value !== 'brief'; i++) if (s.place.value === 'home' && s.told) s.read(); else s.choose();
      const sees = (x: ReturnType<CampaignSession['board']>): unknown => [x!.scen.sec, x!.objs.map((o) => [o.key, o.sq]), wayOut(x!)], b = sees(s.board(auto));
      expect(sees(s.fight(auto).state)).toEqual(b);
    }
  });
});
describe('the Town', () => {
  it('shows the price that a Miner\'s Shrine leaves, and the usual round takes it', async () => {
    const s = town({ injuries: { 0: 7 }, wounds: { 1: 1 } }, (c) => { const p = c.parties[0]; p.coins = 1; p.mods = [SHRINE]; for (const m of p.heroes) m.hero.items = m.hero.items.filter((x) => x.slot); p.storage = []; p.goods = []; });
    const care = s.look(['town.cleanse-affliction']).state.ask!.options[0];
    expect(care.note).toBe("Normally 3c. With Miner's Shrine, 0c");
    expect(care.no).toBeUndefined();
    const all = s.look(['town.chirurgeons-care']).state.ask!.options.find((o) => /6c/.test(o.note!))!;
    expect(all.note).toBe("Normally 6c. With Miner's Shrine, 2c");
    const u = await s.usual([]);
    expect(u.lines.some((l) => l.act === 'town.cleanse-affliction' && l.coins === 0)).toBe(true);
    expect(s.run(u.steps)).toBeNull();
  });
  it('raises the Coins for a life by a sale, before it buys anything', async () => {
    const s = town({ wounds: { 0: 3 }, coins: [['The primary objective', 4]] }, (c) => { const p = c.parties[0]; p.coins = 4; p.mods = []; p.comps = []; p.storage = [{ e: 'shd.targe', q: 1 }, { e: 'shd.buckler', q: 1 }, { e: 'wpn.shortsword', q: 1 }, { e: 'wpn.greatsword', q: 1 }]; });
    expect(s.c.value.parties[0].dead).toHaveLength(1);
    const u = await s.usual([]);
    expect(u.lines.some((l) => l.act === 'town.resurrection'), JSON.stringify(u.lines.map((l) => [l.key, l.coins]))).toBe(true);
    expect(u.lines.find((l) => l.key.startsWith('sell:'))!.why).toMatch(/^The Chapel asks 8c to bring back /);
    expect(s.run(u.steps)).toBeNull();
    expect(s.c.value.parties[0].dead).toHaveLength(0);
  });
  it('sells armour that is worn for a life, and never the weapon in hand', async () => {
    const s = town({ wounds: { 0: 3 } }, (c) => { const p = c.parties[0]; p.coins = 4; p.mods = []; p.comps = []; p.goods = []; p.storage = []; for (const m of p.heroes) m.hero.items = [{ e: 'wpn.shortsword', q: 1, slot: 'main' }, { e: 'arm.mail-shirt', q: 1, slot: 'chest' }]; }), u = await s.usual([]);
    expect(u.lines.some((l) => l.act === 'town.resurrection'), JSON.stringify(u.lines.map((l) => [l.key, l.coins]))).toBe(true);
    expect(u.lines.filter((l) => l.key.startsWith('sell:')).every((l) => !/wpn/.test(l.key))).toBe(true);
    expect(s.run(u.steps)).toBeNull();
    expect(s.c.value.parties[0].dead).toHaveLength(0);
  });
  it('buys nobody two of a kind, so that what is bought is used', async () => {
    for (const [seed, coins] of [[37, 120], [43, 120], [100, 25]] as const) {
      const s = town({ coins: [['The primary objective', coins]], ...(coins === 25 ? { wounds: { 2: 3 } } : {}) }, () => {}, seed), u = await s.usual([]);
      expect(s.run(u.steps)).toBeNull();
      for (const l of u.lines) for (const e of l.entries) if (/^Bought/.test(e.why) && /^(wpn|arm|shd)\./.test(e.e ?? '')) expect(s.c.value.parties[0].heroes.some((m) => m.hero.items.some((i) => i.e === e.e && i.slot)), `${seed}: ${l.why}`).toBe(true);
    }
  });
  it('gives one reason for everybody who gets a Healing Potion', async () => {
    const s = town({ coins: [['The primary objective', 60]] }, (c) => { for (const m of c.parties[0].heroes) m.hero.items = m.hero.items.filter((x) => x.e !== 'pot.t1.healing-potion'); }), l = (await s.usual([])).lines.find((x) => /healing-potion/.test(x.key))!;
    for (const m of s.c.value.parties[0].heroes) expect(l.why).toContain(m.hero.name);
    expect(l.why).toMatch(/, and .* should not leave without a Healing Potion\.$/);
  });
});
