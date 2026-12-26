// The terms of a battle as one party reads them: sums worked out, counts scaled as the scenarios scale them, and everybody by name.
import { beforeAll, describe, expect, it } from 'vitest';
import type { Db } from '../../src/data/load.ts';
import { aim, briefing, dutiesOf, facts, hereOf } from '../../src/game/brief.ts';
import { begin } from '../../src/game/battle.ts';
import { diedIn, openRules, startCampaign } from '../../src/game/campaign.ts';
import { makePlan, type Plan } from '../../src/game/plan.ts';
import { ended } from '../../src/game/quick.ts';
import { COUNTED, placed, plainly, rolesIn, type Here } from '../../src/game/terms.ts';
import { SCN } from '../../src/scenarios/index.ts';
import { ready } from '../kit.ts';

let db: Db;
beforeAll(async () => { db = await ready(); openRules(db); });
const plan = (scenario: string, mode: Plan['mode'], size: number, seed = 7): Plan => makePlan(db, { from: 'skirmish', seed, scenario, mode, size, variants: ['auto-setup'] });
const core = (): string[] => [...SCN.scenarios.keys()].filter((x) => /^scn\.(?!basic|learn)/.test(x));

describe('the terms of a battle', () => {
  it('leave no sum, no scaling, and no nameless party to the player', () => {
    for (const id of core()) for (const mode of ['pve', 'pvpve'] as const) for (const size of mode === 'pve' ? [1, 2, 3, 4] : [4]) for (const known of mode === 'pve' ? [0] : [0, 1, 2]) {
      const at: Here = { mode, size, apl: 1, names: ['A', 'B'] }, r = rolesIn(id, at);
      if (known) { if (!r) continue; at.roles = known === 1 ? r.names : [...r.names].reverse(); }
      const text = [...facts(db, id, mode, at).map((f) => f.text), aim(db, id, mode, at), ...dutiesOf(db, id, at).map((x) => x.text)].join('\n');
      expect(text, `${id} ${mode} ${size}`).not.toMatch(/APL|after scaling|rounded up|10\.6\.|Party [AB]\b|half the party|objective is not used|scenario-specific|undefined|NaN|a your|a the /);
      if (mode === 'pve') expect(text, id).not.toMatch(/competitive/i); else expect(text, id).not.toMatch(/solo/i);
    }
  });
  it('count as many markers as the scenario places', () => {
    const word: Record<string, RegExp> = { 'scn.undermarches-1': /^Crystal Node$/, 'scn.undermarches-3': /^Gemstone Vein$/, 'scn.pale-city-3': /Heirloom/ };
    for (const id of Object.keys(COUNTED)) {
      const x = COUNTED[id];
      if (x.fixed) continue;
      for (const [mode, size] of [['pve', 1], ['pve', 2], ['pve', 3], ['pve', 4], ['pvpve', 4]] as const) {
        const s = begin(plan(id, mode, size)).state, n = id === 'scn.pale-city-3' ? Number(s.scen.heirlooms) : s.objs.filter((o) => (word[id] ?? new RegExp(`^${x.one}`)).test(o.name)).length;
        expect(n, `${id} ${mode} ${size}: ${[...new Set(s.objs.map((o) => o.name))].join(', ')}`).toBe(placed(id, { mode, size, apl: 1 }));
      }
    }
  });
  it('work out the coins and the halves', () => {
    const at: Here = { mode: 'pve', size: 3, apl: 2 };
    expect(plainly('Gain 8 × (2 + (4 × APL)) Coins.', 'scn.sun-drowned-6', at)).toBe('Gain 80 Coins.');
    expect(aim(db, 'scn.sun-drowned-6', 'pve', at)).toMatch(/^Shatter at least 2 of the 3 Glyphic Stones, .*extract at least 2 of your 3 Heroes through any battlefield edge\.$/);
    expect(aim(db, 'scn.sun-drowned-6', 'pve', { ...at, size: 1 })).toMatch(/^Shatter the Glyphic Stone, .*extract your Hero/);
  });
});

describe('a scenario with two roles', () => {
  it('says which role is whose, before and after the die, and whose each count is', () => {
    for (const id of core().filter((x) => SCN.scenarios.get(x)!.roles)) {
      const p = plan(id, 'pvpve', 4), s = begin(p).state, roles = s.scen.roles as string[], before = hereOf(p);
      expect(roles, id).toHaveLength(2);
      expect(dutiesOf(db, id, before), id).toHaveLength(2);
      for (const r of SCN.scenarios.get(id)!.roles!.names) expect(aim(db, id, 'pvpve', before)).toContain(r);
      const b = briefing(db, s, p, []);
      expect(b.goals[0].name, id).toBe(`Your role: ${roles[0]}`);
      expect(b.goals[0].text!.length, id).toBeGreaterThan(15);
      expect(b.goals.some((g) => g.name.endsWith(`: ${roles[1]}`) && g.side === 1 && !!g.text), id).toBe(true);
    }
  });
});

describe('a campaign', () => {
  it('tells what a side contract demands and pays, and keeps the round of each death', () => {
    const s = startCampaign({ mode: 'solo', seed: 21, name: 'Quiet Bell', size: 3 }, { db, id: 'camp-c', name: 'Quiet Bell', keep: () => {}, breath: async () => {} });
    s.deal();
    const until = (at: string): void => { for (let i = 0; i < 300 && s.place.value !== at; i++) if (s.place.value === 'home' && s.told) s.read(); else if (s.choose() === null) throw new Error(at); expect(s.place.value).toBe(at); };
    until('brief');
    let b = s.fight(true);
    b.force({ state: ended(b.state, { coins: [['The primary objective', 60]] }), events: [], next: null }, { give: 0 });
    expect(s.finish()).toBeNull();
    until('town');
    expect(s.run(['town.accept-contract'])).toBeNull();
    expect(s.say('end')).toBeNull();
    until('brief');
    b = s.fight(true);
    const deal = b.plan.camp!.contract!, goal = b.brief.value.goals.find((g) => g.name.startsWith('Side contract'))!;
    expect(deal.pay).toBe(5 * s.c.value.adv!.apl[0]);
    expect(goal.name).toBe(`Side contract: ${deal.name}`);
    expect(goal.text).toContain(`It pays ${deal.pay}c.`);
    expect(b.brief.value.facts!.some((f) => f.head === goal.name)).toBe(true);
  });
  it('knows the round of a death from what happened, and not from the end of the battle', () => {
    const s = begin(plan('scn.greenmark-1', 'pve', 3)).state, [a, b] = s.parties[0]!.heroes, id = (u: number): string => s.units[u].key.slice(5), deed = (k: 'fell' | 'died', r: number, u: number) => ({ n: 0, r, k, side: 0 as const, u });
    s.round = 8;
    expect(diedIn(s, [deed('fell', 2, a), deed('fell', 3, a), deed('died', 3, a), deed('fell', 4, b), deed('died', 5, b)])).toEqual({ [id(a)]: 3, [id(b)]: 5 });
  });
});
