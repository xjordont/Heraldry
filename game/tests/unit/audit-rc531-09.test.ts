// RC531 audit, job 09: what RC530 and RC531 changed in 8.2 casting, the Mire's Secondary Objectives, the Triumph Finale, the Ice Wyrm's Hoard, Time Break, the Gnoll, and 7.6 Treasure.
import { beforeAll, describe, expect, it } from 'vitest';
import { openCampaign } from '../../src/campaign/index.ts';
import { heroes } from '../../src/campaign/bench.ts';
import { G, run } from '../../src/engine/core.ts';
import { ctx } from '../../src/engine/flow.ts';
import { grid } from '../../src/engine/geom.ts';
import { newGame, SETUP, step } from '../../src/engine/index.ts';
import { stand } from '../../src/engine/setup.ts';
import { TAG, type MapData, type Op, type State, type Unit } from '../../src/engine/types.ts';
import { T } from '../../src/scenarios/data.ts';
import { treasureRoll, type Haul } from '../../src/scenarios/treasure.ts';
import { load, scene, type Scene } from '../scenario/kit.ts';
import { C, legal, ready, table, Table, type Roll, type Who } from '../kit.ts';

const FULL = 'fx.j09.full';
beforeAll(async () => {
  openCampaign(await ready());
  await load('scn-mire-1', 'sec-mire', 'scn-pale-city-3', 'arcane-3', 'monsters-10');
  C.addRule(FULL, FULL, { name: 'Full', mods: [{ q: 'nrgMax', v: 9 }] });
});

/* ------------------------------------------------------------------ Powers */

describe('8.2 and Powers', () => {
  // RC531 5882: "Spend these AP before your other AP; any of them left unspent are lost at the end of your current activation."
  it('pow.arcane.time-break (5882): the 2 AP gained are spent first, so a Move after it leaves the own AP for later, and only the rest of the 2 is lost', () => {
    const mage: Who = { plain: [0, 0, 2, 0], ap: 2, nrg: 9, hp: 40, luck: 0, rules: [FULL], rec: { powers: ['pow.arcane.time-break'], lvl: 5 } };
    const t = table({ rows: ['A.....B'], who: { A: mage, B: { plain: [0, 0, 0, 0], side: 1, hp: 40 } } }).start('A').dice([20, 15]).act('power:pow.arcane.time-break');
    // 2 AP less 1 for the cast, and 2 gained: 1 of the own and 2 of the Power.
    expect(t.u('A').ap).toBe(3);
    t.move(2, 0);
    // The Move took 1 of the Power's AP. At the end the other 1 of them is lost, and the own 1 stays.
    expect(t.u('A').ap).toBe(2);
    t.end();
    expect(t.u('A').ap).toBe(1);
  });
});

describe('9.6 the Gnoll', () => {
  // RC531 9545: "they immediately Shift 3" toward the nearest enemy above 0 HP".
  it('mon.gnoll.rampage (9545): with a Knocked Out Hero beside them and a standing one 8" off, they Shift 3" toward the standing one', () => {
    const t = table({ rows: ['AW......B'], who: { A: { plain: [0, 0, 0, 0], hp: 1 }, W: { m: 'mon.gnoll' }, B: { plain: [0, 0, 0, 0], hp: 40 } } });
    t.dice([6, 4, 'Spear'], [20, 10, 'Injuries']).start('W');
    expect(t.evs('ko')).toHaveLength(1);
    expect(t.u('W').sq % t.s.map.w).toBe(4);
  });
  it('mon.gnoll.rampage (9545): with only a Knocked Out enemy left on the board there is no Shift', () => {
    const t = table({ rows: ['AW.......', '.........', 'C........'], who: { A: { plain: [0, 0, 0, 0], hp: 1 }, W: { m: 'mon.gnoll' }, C: { plain: [0, 0, 0, 0], hp: 0 } } });
    t.dice([6, 4, 'Spear'], [20, 10, 'Injuries']).start('W');
    expect(t.u('W').sq % t.s.map.w).toBe(1);
  });
});

/* ------------------------------------------------------------------ Treasure */

describe('7.6 Treasure', () => {
  const W5 = 'tier-5-legendary-artifact-weapons', A5 = 'tier-5-legendary-artifacts';
  const faceOf = (name: string): number => { const l = T.treasure.filter((r) => r.tier === 5 && String(r.result).includes(`**${name}**`)); return l[l.length - 1].roll[0]; };
  const rd = (n: number): number => [2, 3, 4, 6, 8, 10, 12, 20, 100].find((d) => d >= n)!;
  const face = (id: string, e: string): Roll => {
    const t = T.tables.get(id)!, l = t.entries as { roll?: [number, number]; item: { e: string } }[], i = l.findIndex((x) => x.item.e === e);
    return [t.die || rd(l.length), l[i].roll?.[0] ?? i + 1];
  };
  const bench = (items: string[]): Table => table({ rows: ['A...'], apl: 9, size: 1, who: { A: { plain: [1, 1, 1, 1], rec: { items: items.map((e) => ({ e, q: 1 })) } } } });
  const roll = (t: Table, dice: Roll[], mode: 'normal' | 'adv' = 'normal'): Haul => {
    let h: Haul | null = null;
    t.dice(...dice).run((g) => { h = treasureRoll(g, 0, 5, mode); });
    expect(t.left).toBe(0);
    return h!;
  };
  // RC531 3545: "If the reroll grants any Legendary Artifact that party already controls, gain the coins listed by that result and half that artifact's list price instead."
  it('rule.7-6-2 (3545): a reroll that gives another artifact the party controls gives the 55c of that result and half its price of 128c, 64c', () => {
    const t = bench(['itm.whisper', 'itm.charm-of-epic-luck']);
    expect(roll(t, [[100, faceOf('Tier 5 Legendary Artifact Weapons')], face(W5, 'itm.whisper'), [100, faceOf('Tier 5 Legendary Artifacts')], face(A5, 'itm.charm-of-epic-luck')])).toEqual({ coins: 55 + 64, items: [] });
  });
  // RC531 3547: "A reroll repeats the whole 1d100 with the same Advantage or Disadvantage, and a Treasure roll is rerolled no more than once."
  it('rule.7-6-2 (3547): a roll with Advantage is rerolled with Advantage, two d100 again, and the higher, 6, gives 44c and a Potion of Superior Healing', () => {
    const t = bench(['itm.whisper']), r = faceOf('Tier 5 Legendary Artifact Weapons');
    const h = roll(t, [[100, 1], [100, r], face(W5, 'itm.whisper'), [100, 3], [100, 6]], 'adv');
    expect(h.coins).toBe(44);
    expect(h.items.map((x) => x.e)).toEqual(['pot.t3.potion-of-superior-healing']);
  });
  it('rule.7-6-2 (3547): no more than once, also where the first roll broke the one-artifact limit and the reroll gives an artifact the party controls', () => {
    const t = bench(['itm.whisper']), r = faceOf('Tier 5 Legendary Artifact Weapons');
    t.set((s) => { s.parties[0]!.x.artifact = 1; });
    // The first result would be a second artifact of the adventure: rolled again once. The reroll is an artifact too: its 62c, and the Tier 4 Special table, with no third d100.
    const h = roll(t, [[100, r], [100, r], [T.tables.get('tier-4-special-weapons')!.die || rd(T.tables.get('tier-4-special-weapons')!.entries.length), 1]]);
    expect(h.coins).toBe(62);
    expect(h.items).toHaveLength(1);
  });
});

/* ------------------------------------------------------------------ the Mire */

describe('the Mire', () => {
  const LILY = 'sec.mire.territorial-lizardfolk-warrior';
  const go = (sec: string): Scene => {
    const bare = { items: [], talents: [] };
    const t = scene('scn.mire-1', { size: 2, sec, rec: { A1: bare, A2: bare, B1: bare, B2: bare } });
    return t.free().set((s) => {
      for (const g of s.groups) if (g.x?.sec !== sec) for (const i of g.units) s.units[i].at = 'gone';
      s.zones = s.zones.filter((z) => z.name !== 'Murky Water'); s.global = s.global.filter((r) => !/scn/.test(r.r));
      s.patches.push({ id: 999, cells: Array.from({ length: s.map.w * s.map.h }, (_, i) => i), name: 'Dry', type: 0, clearTags: TAG.shallow | TAG.deep | TAG.difficult, addTags: 0, elev: 0 } as never); s.terrKey = 'dry';
      for (const u of s.units) if (u.kind === 'hero') { u.hp = 60; u.hpMax = 60; u.av = 0; }
    });
  };
  // RC531 11993: "The Lizardfolk Warrior immediately makes one listed attack, if able, against any combatant that enters the lily pad patch."
  it('sec.mire.territorial-lizardfolk-warrior (11993): whoever enters the patch draws exactly one listed attack of the Warrior, who does not move for it', () => {
    const t = go(LILY), w = t.s.units.find((u) => u.key === 'mon.lizardfolk-warrior' && u.at === 'in')!, l = (t.s.scen as unknown as Record<string, number[]>).lily;
    const g = grid(t.s), taken = (q: number): boolean => t.s.units.some((u) => u.at === 'in' && t.cells(u.name).includes(q));
    const edge = Array.from({ length: t.s.map.w * t.s.map.h }, (_, q) => q).find((q) => g.type[q] === 0 && !l.includes(q) && !taken(q) && l.some((k) => t.gap(k, q) === 1 && !taken(k)))!;
    const to = l.find((k) => t.gap(k, edge) === 1 && !taken(k))!, was = w.sq, w_ = t.s.map.w;
    const n = (): number => t.evs('attack').filter((e) => (e as unknown as { u: number; reflex?: boolean }).u === w.id && !(e as unknown as { reflex?: boolean }).reflex).length;
    t.put('A2', Array.from({ length: t.s.map.w * t.s.map.h }, (_, q) => q).find((q) => g.type[q] === 0 && !taken(q) && t.gap(q, to) > 9)!).put('A1', edge).start('A1');
    const before = n();
    t.move(to % w_, (to / w_) | 0);
    expect(n() - before).toBe(1);
    expect(t.s.units[w.id].sq).toBe(was);
  });
});

/* ------------------------------------------------------------------ the Ice Wyrm's Hoard */

describe("the Ice Wyrm's Hoard", () => {
  // RC531 13837: "If that damage is tied, neither party gains this reward."
  it('scn.pale-city-5 (13837): equal damage to the Wyrm from both parties gives neither the 3 x 6 Coins; one more point gives them to that party', () => {
    const end = (b: number): unknown => {
      const t = scene('scn.pale-city-5', { mode: 'pvpve' }).clear();
      t.set((s) => { const u = s.units.find((x) => x.key === 'wyrm' || x.x?.key === 'wyrm' || x.name.includes('Wyrm'))!; u.hp = 40; u.thp = 0; u.av = 0; });
      t.hurt('wyrm', 'B1', b).hurt('wyrm', 'A1', 40 - b);
      return t.until(9).end_;
    };
    // The Wyrm's CV is 4 x 6 for A, who defeats it. B dealt as much as A: nothing more for either.
    expect(end(20)).toMatchObject({ winner: 0, coins: [24, 0] });
    expect(end(21)).toMatchObject({ coins: [24, 18] });
  });
});

/* ------------------------------------------------------------------ the Triumph Finale */

describe('the Triumph Finale', () => {
  const W = 36;
  const bare = (m: MapData): MapData => {
    m.type.fill(0); m.elev.fill(0); m.tags.fill(0); m.feat.fill(-1); m.features = []; m.dark = false;
    const l = Array.from({ length: W * W }, (_, q) => q);
    m.zones = { edgeN: l.filter((q) => q < 3 * W), edgeS: l.filter((q) => q >= 33 * W), edgeW: l.filter((q) => q % W < 3), edgeE: l.filter((q) => q % W > 32) };
    return m;
  };
  const fin = (slug: string, south: 'S' | 'E', n: number): Table => {
    const was = SETUP.map;
    let s: State;
    try {
      SETUP.map = (a, b) => bare(was(a, b));
      let r = newGame({ seed: 3, mode: 'pve', profile: 'core', scenario: `tobj.${slug}`, size: n as 1, weather: 'none', variants: ['ground:scn.greenmark-1', 'boss:mon.the-last-colossus', 'sec:none'] }, { parties: [{ side: 0, name: 'Party', heroes: heroes(...[9, 9, 9, 9].slice(0, n)), leader: 0 }] });
      for (let i = 0; i < 300 && r.state.ask && !(r.state.phase === 'party' && r.state.round === 1); i++) {
        const q = r.state.ask, e = q.options.find((x) => x.id === `edge${south}`);
        r = step(r.state, e ? { n: q.n, pick: [e.id] } : legal.fallback(r.state, q)!);
      }
      s = r.state;
    } finally { SETUP.map = was; }
    s.stack = [{ op: 'test:idle', step: 0, v: {} }] as never; s.ask = null; s.active = -1;
    for (const u of s.units) { u.acting = false; u.ap = u.apMax; }
    run(new G(s));
    return new Table(s, Object.fromEntries(s.parties[0]!.heroes.map((id, i) => ['ABCD'[i], id])));
  };
  const objs = (t: Table, k: string) => t.s.objs.filter((o) => o.kind === k && !o.gone);
  let made = 0;
  const burn = (t: Table, u: Unit, n: number): Table => {
    const ent = `fx.j09.p${made++}`, by = t.id('A');
    C.addProg(`${ent}#do`, ent, [{ op: 'damage', to: 't0', roll: String(n), type: 'fire', noDodge: true, ignoreAv: true }] as Op[]);
    return t.run((g) => g.push('prog', { c: ctx({ self: by, tgt: u.id, by, own: by, ent, sel: [{ u: [u.id] }] }), ps: [{ p: `${ent}#do`, i: 0 }] }));
  };
  // RC531 16040: "Place sealed Chests along the line halfway between the deployment edges."
  it('tobj.the-artifact-extraction (16040): with the East edge as South, the Chests stand on the line halfway between East and West, not across the board', () => {
    for (const n of [1, 3]) {
      const l = objs(fin('the-artifact-extraction', 'E', n), 'chest');
      expect(l).toHaveLength(n + 1);
      for (const o of l) expect(Math.abs((o.sq % W) - 18), `${n}`).toBeLessThanOrEqual(3);
      // And spread along that line, North to South of the map.
      expect(new Set(l.map((o) => (o.sq / W) | 0)).size).toBe(n + 1);
    }
  });
  // RC531 15981: "In a Triumph Objective's Victory line, "then" orders only the extraction; the other requirements may be completed in any order."
  it('rule.11-5-4.triumph-success-and-failure (15981): the Boss slain before the Gates fall counts, and the North edge opens once the last Gate is down', () => {
    const t = fin('collapse-the-portal', 'S', 2), b = t.s.units.find((u) => u.x?.key === 'boss')!;
    t.set((s) => { for (const u of s.units) if (u.kind === 'monster' && u.id !== b.id && !u.x?.obj && u.at === 'in' && u.group > 0 && !objs(t, 'gate').some((o) => o.body?.includes(u.id))) u.at = 'gone'; });
    t.set((s) => { s.units[b.id].hp = 1; s.units[b.id].thp = 0; });
    burn(t, b, 99);
    expect(t.s.units[b.id].hp).toBeLessThanOrEqual(0);
    t.set((s) => { stand(s, s.units[t.id('A')], 0 * W + 10); }).start('A');
    expect(t.no('leave', [10, 0])).not.toBeNull();
    t.end();
    for (const o of objs(t, 'gate')) burn(t, t.s.units[o.body![0]], 99);
    expect(objs(t, 'gate')).toHaveLength(0);
    t.set((s) => { s.units[t.id('A')].ap = s.units[t.id('A')].apMax; }).start('A');
    expect(t.no('leave', [10, 0])).toBeNull();
  });
});
