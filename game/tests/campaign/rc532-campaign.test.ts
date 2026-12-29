// What RC532 changed in the campaign: enhanced goods, open records, the Apothecary, and the Charge of the Boar and the Lion. Every expected value comes from the quoted sentence.
import { beforeAll, describe, expect, it } from 'vitest';
import type { Db } from '../../src/data/load.ts';
import { Camp, heroes } from '../../src/campaign/bench.ts';
import { battleOf, JOURNEYS, openCampaign, viewOf, type Campaign, type Roll } from '../../src/campaign/index.ts';
import { rumours } from '../../src/campaign/rumours.ts';
import { stock } from '../../src/campaign/town.ts';
import { newGame, SETUP } from '../../src/engine/index.ts';
import { wound } from '../../src/engine/hp.ts';
import { stand } from '../../src/engine/setup.ts';
import type { State } from '../../src/engine/types.ts';
import { board, ready, table, Table } from '../kit.ts';

let db: Db;
beforeAll(async () => { db = await ready(); expect(openCampaign(db)).toEqual([]); for (const j of db.journeys.all) JOURNEYS[j.id] ??= []; });
type Party = Campaign['parties'][0];
const home = (n = 10): Roll => [20, n, 'Journey'];

describe('enhanced items in the Town (15591, 15592)', () => {
  it('town.buy-and-sell-goods (15591): the market sells from the Tier 1 and Tier 2 Enhanced tables, and Tier 3 is a commission at list price', () => {
    // "Every other enhanced item, and every permanent special item, requires Commission Rare Item."
    const l = stock(1).filter((x) => !!x.item.qual?.length);
    for (const x of l.filter((y) => y.tier <= 2)) expect([x.item, x.how, x.cost]).toEqual([x.item, 'market', x.price]);
    for (const x of l.filter((y) => y.tier === 3)) expect([x.item, x.how, x.cost]).toEqual([x.item, 'commission', x.price]);
    expect([l.some((x) => x.tier <= 2), l.some((x) => x.tier === 3)]).toEqual([true, true]);
  });
  it('town.commission-rare-item (15592): one from a Tier 4 table only at APL 7+, at 25% more, and none from a Tier 5 table', () => {
    // "or one item from a Tier 4 Enhanced table only if the party's current APL is 7+; that item's purchase price increases by 25%"
    const four = (apl: number) => stock(apl).filter((x) => !!x.item.qual?.length && x.tier === 4);
    expect(four(6).filter((x) => x.how)).toEqual([]);
    expect(four(7).length).toBeGreaterThan(0);
    for (const x of four(7)) expect([x.item, x.how, x.cost]).toEqual([x.item, 'commission', Math.floor((x.price! * 5) / 4)]);
    expect(stock(9).filter((x) => !!x.item.qual?.length && x.tier === 5 && x.how)).toEqual([]);
  });
});

describe('open records (15568)', () => {
  it('rule.11-2-4 (15568): the rival sees the Treasury and Storage as they were until the Town Phase ends, and then as they are; plans stay hidden', () => {
    // "Each party's campaign records are open information. A party need not announce its plans or its pending commission until the Town Phase ends."
    const t = Camp.at('rival', [1, 1], undefined, [6, 1], [6, 1], [10, 5], [10, 5]).dice(home(), home()).win(), was = t.c.parties[0].coins;
    expect([t.q.at, t.q.side]).toEqual(['town.act', 0]);
    t.set((c) => { const p = c.parties[0]; p.coins = was + 7; p.storage = [{ e: 'wpn.dagger', q: 1 }]; p.mods = [{ k: 'secret' }] as never; });
    const seen = (side: 0 | 1) => { const p = viewOf(t.c, side).parties[0]; return [p.coins, p.storage.length, p.mods.length]; };
    expect([seen(1), seen(0)]).toEqual([[was, 0, 0], [was + 7, 1, 1]]);
    expect(rumours(t.c, 1).map((r) => r.text).join(' ')).toContain(`holds ${was}c in its Treasury, and no items in Storage.`);
    t.say('end'); t.free().say('end');
    expect(t.c.phase).not.toBe('town');
    expect(seen(1)).toEqual([was + 7, 1, 0]);
    expect(rumours(t.c, 1).map((r) => r.text).join(' ')).toContain(`holds ${was + 7}c in its Treasury, and one item in Storage.`);
  });
});

describe('the Apothecary (15813)', () => {
  const rest = (s: State): State => { s.stack = [{ op: 'test:idle', step: 0, v: {} }]; s.ask = { ...s.ask!, point: 'pick', title: 'idle', options: [{ id: 'idle', label: 'idle' }] } as never; return s; };
  const arena = (f: (p: Party) => void): Table => {
    const c = Camp.at('solo', [1, 1], (x) => f(x.parties[0])).dice([6, 1, 'Core Scenario'], [10, 5, 'Event']).say(heroes(1, 1).map((h) => h.id)).say('greenmark').c, b = battleOf(c), was = SETUP.build;
    try { SETUP.build = (s) => { s.units.forEach((u, i) => stand(s, u, i)); }; return new Table(rest(newGame({ ...b.opts, scenario: 'test' }, { ...b.setup, map: board(['AB......']) }).state), { A: 0, B: 1 }); } finally { SETUP.build = was; }
  };
  it('comp.the-apothecary (15813): "you may ignore that Wound": a party that declines keeps it for a later Wound', () => {
    const t = arena((p) => { p.comps = ['comp.the-apothecary']; }), hit = (): void => { t.run((g) => { wound(g, g.s.units[0], 1); }); };
    hit();
    expect(t.s.units[0].wounds).toBe(1);
    t.say('Ignore this Wound'); hit();
    expect(t.s.units[0].wounds).toBe(1);
    hit();
    expect(t.s.units[0].wounds).toBe(2);
  });
});

describe('Charge (15735, 15742)', () => {
  const foe = { plain: [0, 0, 0, 0] as [number, number, number, number], side: 1 as const, hp: 60 };
  it('pet.wild-boar (15735), pet.lion (15742): each attack after the 4" in the same activation deals 3 more damage', () => {
    // "If the Boar moved at least 4" in a straight line before this attack during the same activation, the attack deals an additional 3 damage."
    for (const [e, dice] of [['pet.wild-boar', [[8, 5]]], ['pet.lion', [[6, 2], [6, 3]]]] as [string, [number, number][]][]) {
      const lost = (run: boolean): number[] => {
        const t = table({ rows: [run ? 'H....B..' : '....HB..'], who: { H: { hire: e, ap: 4 }, B: foe } }).start('H');
        if (run) t.move(4, 0);
        // The second attack rolls its base damage dice with Disadvantage: one die more. The Pounce of the Lion asks for a STR Check.
        return [0, 1].map((i) => { const was = t.u('B').hp; t.dice(...dice, ...(i ? [dice.at(-1)!] : []), ...(run && e === 'pet.lion' ? [[20, 20] as [number, number]] : [])).act(`nat:${e}.attack`, 'B'); t.free(); return was - t.u('B').hp; });
      };
      expect(lost(true), e).toEqual(lost(false).map((n) => n + 3));
    }
  });
});
