// The audit of chapter 1 and of 2.1 to 2.7 of the rulebook, lines 405 to 757: what an ordinary test of these rules misses.
// Every expected result was worked out by hand from source/Heraldry_RC529.md. Numbers in brackets are its lines.
//
// The people. A `plain` Hero has 20 HP, no armour, Speed 5", and 3 AP. A longsword held alone is used in two hands (3598): 1d10 slashing + STR.
// The Dire Wolf (7930): 15 HP, AV 1, LVL 2, 1d8 + 2 piercing. The Goblin (7849): Small, 6 HP, AV 0, LVL 1. The Ogre (8111): Large, 46 HP, AV 3,
// LVL 6, 1d12 + 2 blunt. The Dire Bear (8043): Large, 33 HP, AV 2, LVL 4. The Demon (9712): Huge. Summons: a Dire Wolf (6844) has 7 HP, and a Treant (7054) is Huge.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Camp } from '../../src/campaign/bench.ts';
import { battleOf, check as campCheck, JOURNEYS, openCampaign, PERKS, report, type Campaign } from '../../src/campaign/index.ts';
import { G, run } from '../../src/engine/core.ts';
import { D } from '../../src/engine/data.ts';
import { ctx } from '../../src/engine/flow.ts';
import { areaCells, cellsOf, grid } from '../../src/engine/geom.ts';
import { newGame, step } from '../../src/engine/index.ts';
import { EXITS } from '../../src/engine/move.ts';
import { SPACE, sum } from '../../src/engine/query.ts';
import { rollNumber } from '../../src/engine/roll.ts';
import { rdDie } from '../../src/engine/rng.ts';
import { stand } from '../../src/engine/setup.ts';
import { auraReaches, dist, view } from '../../src/engine/space.ts';
import type { EffectFile, Ev, Op, State, TargetSpec, Zone } from '../../src/engine/types.ts';
import { speed } from '../../src/engine/unit.ts';
import { concede } from '../../src/scenarios/index.ts';
import { C, invariants, legal, ready, table, Table, type TableOpts, type Who } from '../kit.ts';

/* ---------------------------------------------------------------- fixtures */

const F = 'fx.audit-rules-1.';
const ab = (id: string, rule = 'kit'): string => `ability:${F}${rule}#act.${id}`;
const act = (id: string, target: TargetSpec[] | undefined, ...ops: unknown[]) => ({ id, name: id, cost: { ap: 1 }, ...(target ? { target } : {}), do: ops as Op[] });
const foe = (range: number, more: Partial<TargetSpec> = {}): TargetSpec[] => [{ t: 'unit', who: 'enemy', range, ...more } as TargetSpec];
const any = (range: number, more: Partial<TargetSpec> = {}): TargetSpec[] => [{ t: 'unit', who: 'any', range, ...more } as TargetSpec];
const burn = { op: 'damage', to: 't0', roll: '1d8', type: 'fire' };
const loss = (n: number, to = 'self'): Op => ({ op: 'lose', to, roll: String(n) }) as unknown as Op;
const FIX = {
  batch: 'audit-rules-1.fixture', source: '405-757',
  rules: {
    [`${F}kit`]: { name: 'Audit Kit', acts: [
      act('bolt', foe(12), burn),
      act('push', any(12), { op: 'push', to: 't0', d: 2 }), act('drain', foe(12), { op: 'ap', to: 't0', n: -9 }),
      act('sic', [{ t: 'unit', who: 'enemy', range: 24, los: false }, { t: 'unit', who: 'allyOrSelf', range: 24, los: false }] as TargetSpec[], { op: 'attack', who: 't0', at: 't1' }),
      act('force', any(12), { op: 'check', who: 't0', ab: 'SPI', pass: [{ op: 'thp', to: 't0', n: 7 }], fail: [{ op: 'cond', to: 't0', c: 'weakened' }], fumble: [{ op: 'cond', to: 't0', c: 'prone' }] }),
      act('strong', undefined, { op: 'check', who: 'self', ab: 'STR', pass: [{ op: 'thp', to: 'self', n: 5 }], fail: [{ op: 'thp', to: 'self', n: 2 }] }),
      act('burst2', [{ t: 'area', shape: { burst: 2 }, range: 12, hits: 'any' }] as TargetSpec[], { op: 'damage', to: 'area', roll: '1d8', type: 'fire' }),
      act('aura2', [{ t: 'area', shape: { aura: 2 }, hits: 'any' }] as TargetSpec[], { op: 'damage', to: 'area', roll: '1d8', type: 'fire' }),
      act('beam', [{ t: 'area', shape: { line: ['range', 1] }, range: 5, hits: 'enemy' }] as unknown as TargetSpec[], { op: 'damage', to: 'area', roll: '1d8', type: 'fire' }),
      act('roar', undefined, loss(1, 'enemies(self, 5, los)')), act('howl', undefined, { op: 'damage', to: 'enemies(self, 5)', roll: '3', type: 'fire' }),
      act('djinn', undefined, { op: 'summon', key: 'mon.summon.void-djinn', range: 6 }),
      act('touch', [{ t: 'object', range: 3 }] as unknown as TargetSpec[], { op: 'thp', to: 'self', n: 1 }),
      act('pull', [{ t: 'object', range: 5 }] as unknown as TargetSpec[], { op: 'thp', to: 'self', n: 1 }),
      act('wolf', undefined, { op: 'summon', key: 'mon.summon.dire-wolf', at: 'near' }),
      act('wolves', undefined, { op: 'summon', key: 'mon.summon.dire-wolf', at: 'near', n: 2 }),
      act('grow', undefined, { op: 'grant', to: 'self', rule: { name: 'Audit Growth', mods: [{ q: 'size', v: 1 }] }, until: 'roundEnd' }),
      // The closing audit: a second growth of another name that lasts, a help for every ally, an edge for one weapon in hand, and areas of fixed shapes.
      act('swell', undefined, { op: 'grant', to: 'self', rule: { name: 'Audit Swelling', mods: [{ q: 'size', v: 1 }] }, until: 'adventure' }),
      act('bless', undefined, { op: 'heal', to: 'allies(self, 5)', roll: '4' }),
      act('edge', [{ t: 'item', if: "n('held') == 1", label: 'Choose the weapon' }] as unknown as TargetSpec[], { op: 'grant', to: 'self', weapon: 't0', rule: { name: 'Audit Edge', mods: [{ q: 'dmg', v: 2 }] }, until: 'roundEnd' }),
      act('mud', [{ t: 'area', shape: { burst: 1 }, range: 12 }] as unknown as TargetSpec[], { op: 'zone', at: 'area', rule: { name: 'Audit Mud' }, terrain: { tags: ['difficult'] }, until: 'roundEnd' }),
      act('ray', [{ t: 'area', shape: { line: [4, 1] }, hits: 'any' }] as unknown as TargetSpec[], { op: 'damage', to: 'area', roll: '1d8', type: 'fire' }),
      act('fan', [{ t: 'area', shape: { cone: 4 }, hits: 'any' }] as unknown as TargetSpec[], { op: 'damage', to: 'area', roll: '1d8', type: 'fire' }),
    ] },
    // What a Reaction does to a mover, or beside one.
    [`${F}snare`]: { name: 'Audit Snare', on: [{ at: 'attackDamaged', do: [{ op: 'cond', to: 'tgt', c: 'immobilized' }] }] },
    [`${F}slow`]: { name: 'Audit Frost', on: [{ at: 'attackDamaged', do: [{ op: 'cond', to: 'tgt', c: 'slowed' }] }] },
    [`${F}wall`]: { name: 'Audit Wall', on: [{ at: 'attackDone', do: [{ op: 'zone', at: 'self', still: true, shape: { aura: 3 }, rule: { name: 'Audit Rubble' }, terrain: { tags: ['difficult'] } }] }] },
    // Numbers.
    [`${F}dmg3`]: { name: 'Audit Might', mods: [{ q: 'dmg', v: 3 }] },
    [`${F}adv`]: { name: 'Audit Favour', mods: [{ q: 'dmgAdv' }, { q: 'checkAdv' }] }, [`${F}dis`]: { name: 'Audit Malice', mods: [{ q: 'dmgDis' }] },
    [`${F}str4`]: { name: 'Audit Strength', mods: [{ q: 'str', v: 4 }, { q: 'spi', v: 4 }] },
    [`${F}weak9`]: { name: 'Audit Feebleness', mods: [{ q: 'dmg', v: -9 }] },
    [`${F}reacts`]: { name: 'Audit Drill', mods: [{ q: 'canReact' }] }, [`${F}noReact`]: { name: 'Audit Daze', mods: [{ q: 'noReact' }] },
    [`${F}range2`]: { name: 'Audit Lens', mods: [{ q: 'range', v: 2 }] },
    // Two instances of one effect, each of them stronger in one number.
    [`${F}mixA`]: { name: 'Audit Mix', mods: [{ q: 'dmg', v: 2 }, { q: 'av', v: 3 }] }, [`${F}mixB`]: { name: 'Audit Mix', mods: [{ q: 'dmg', v: 3 }, { q: 'av', v: 1 }] },
    // Auras and grounds that do something each round, and Auras that change a number.
    [`${F}field`]: { name: 'Audit Field', aura: [{ r: 3, who: 'ally', mods: [{ q: 'dmg', v: 1 }] }] }, [`${F}field3`]: { name: 'Audit Field', aura: [{ r: 3, who: 'ally', mods: [{ q: 'dmg', v: 3 }] }] },
    // "You and your allies within 3"": the holder's own part, and the part of the others.
    [`${F}pride`]: { name: 'Audit Pride', mods: [{ q: 'dmg', v: 1 }], aura: [{ r: 3, who: 'ally', mods: [{ q: 'dmg', v: 1 }] }] },
    [`${F}storm`]: { name: 'Audit Storm', aura: [{ r: 3, who: 'enemy', on: [{ at: 'roundEnd', do: [loss(2, 'it')] }] }] },
    [`${F}dread`]: { name: 'Audit Dread', on: [{ at: 'actStart', who: 'enemy', within: '4', do: [{ op: 'check', who: 'it', ab: 'SPI', fail: [{ op: 'cond', to: 'it', c: 'frightened' }] }] }] },
    // The same name with another number, one for its holder and the allies alike, one that only its holder gets something from, and one with a limit.
    [`${F}storm3`]: { name: 'Audit Storm', aura: [{ r: 3, who: 'enemy', on: [{ at: 'roundEnd', do: [loss(3, 'it')] }] }] },
    [`${F}squall`]: { name: 'Audit Squall', aura: [{ r: 3, who: 'enemy', on: [{ at: 'roundEnd', do: [loss(1, 'it')] }] }] },
    [`${F}camp`]: { name: 'Audit Camp', on: [{ at: 'roundEnd', do: [loss(2)] }], aura: [{ r: 3, who: 'ally', on: [{ at: 'roundEnd', do: [loss(2, 'it')] }] }] },
    [`${F}feast`]: { name: 'Audit Feast', on: [{ at: 'actStart', who: 'enemy', within: '4', do: [{ op: 'thp', to: 'self', n: 3 }] }] },
    [`${F}chill`]: { name: 'Audit Chill', on: [{ at: 'enters', once: 'round', do: [loss(2)] }] },
    [`${F}pool`]: { name: 'Audit Pool', on: [{ at: 'roundEnd', do: [loss(2)] }] },
    [`${F}brand`]: { name: 'Audit Brand', on: [{ at: 'placed', do: [loss(2)] }, { at: 'enters', do: [loss(2)] }] },
    // The closing audit: what a Reaction does to the way, ground that makes Slowed, a haste that ends with the first damage, and the right to pull a lever.
    [`${F}bar`]: { name: 'Audit Bar', on: [{ at: 'attackDone', do: [{ op: 'zone', at: 'map', where: 'dist($sq, self) <= 3 && dist($sq, self) > 0 && dist($sq, tgt) > 0', rule: { name: 'Audit Bars' }, terrain: { type: 2 } }] }] },
    [`${F}mire`]: { name: 'Audit Mire', on: [{ at: 'enters', do: [{ op: 'cond', to: 'self', c: 'slowed' }] }] },
    [`${F}haste`]: { name: 'Audit Haste', mods: [{ q: 'speed', v: 4 }], on: [{ at: 'damaged', do: [{ op: 'revoke', to: 'self', rule: `${F}haste` }] }] },
    [`${F}lever`]: { name: 'Audit Lever', acts: [act('pull', undefined, { op: 'thp', to: 'self', n: 1 })] }, [`${F}eyes`]: { name: 'Audit Eyes', mods: [{ q: 'darkvision', v: 12 }] },
    [`${F}hands`]: { name: 'Audit Hands', mods: [{ q: 'custom', if: "e('k') == 'may:interact'" }] },
  },
  powers: {
    [`${F}plain`]: { id: `${F}plain`, target: foe(12), do: [burn] },
    // The caster alone makes the Check.
    [`${F}own`]: { id: `${F}own`, target: foe(12), do: [burn, { op: 'check', who: 'self', ab: 'INT', fail: [{ op: 'cond', to: 'self', c: 'weakened' }] }] },
    // A Terrain Check, and a Check that comes with the Empower option.
    [`${F}wall`]: { id: `${F}wall`, target: foe(12), do: [burn, { op: 'check', who: 't0', ab: 'DEX', terrain: true, fail: [{ op: 'cond', to: 't0', c: 'prone' }] }] },
    [`${F}emp`]: { id: `${F}emp`, target: foe(12), do: [burn], emp: [{ nrg: 1, do: [{ op: 'check', who: 't0', ab: 'SPI', fail: [{ op: 'cond', to: 't0', c: 'weakened' }] }] }] },
    [`${F}hex`]: { id: `${F}hex`, target: foe(12), do: [{ op: 'check', who: 't0', ab: 'SPI', fail: [{ op: 'cond', to: 't0', c: 'weakened' }] }] },
    [`${F}hexes`]: { id: `${F}hexes`, target: foe(12, { n: 2 } as Partial<TargetSpec>), do: [{ op: 'check', who: 'all', ab: 'SPI', fail: [{ op: 'cond', to: 'it', c: 'weakened' }] }] },
  },
} as unknown as EffectFile;

beforeAll(async () => {
  await ready();
  if (C.rules.has(`${F}kit`)) return;
  const n = C.problems.length;
  C.load(FIX);
  expect(C.problems.slice(n)).toEqual([]);
  // The Powers of the fixture: Arcane, Tier 1, 1 AP, and 1 NRG.
  const printed = D.power;
  D.power = (id) => (id.startsWith(F) ? { id, name: id, trad: 'arcane', tier: 1, ap: 1, nrg: 1, blood: 0, reaction: false } : printed(id));
});

const item = (e: string) => [{ e, q: 1 }], sword = item('wpn.longsword'), bow = item('wpn.shortbow'), glaive = item('wpn.glaive');
/** A Hero with STR 3, DEX 2, INT 0, and SPI 0, the fixture's abilities, these items, and these rules of the fixture. */
const H = (items = sword, rules: string[] = [], more: Partial<Who> = {}): Who => ({ plain: [3, 2, 0, 0], ...more, rec: { items, ...more.rec }, rules: [`${F}kit`, ...rules.map((r) => F + r)] });
const rival = (items = sword, rules: string[] = [], more: Partial<Who> = {}): Who => H(items, rules, { side: 1, ...more });
const wolf = (more: Partial<Who> = {}): Who => ({ m: 'mon.dire-wolf', ...more });
const gob = (more: Partial<Who> = {}): Who => ({ m: 'mon.goblin', ...more });
const pet = (m: string, more: Partial<Who> = {}): Who => ({ m: `mon.summon.${m}`, side: 0, ...more });
const T = (rows: string[], who: Record<string, Who>, more: Partial<TableOpts> = {}): Table => table({ rows, who, ...more });
/** Puts someone on any square before the action starts: the letters of a board always stand on open ground, and mark a top left square. */
const put = (t: Table, who: string, x: number, y: number): Table => t.set((s) => { stand(s, s.units[t.id(who)], t.sq(x, y)); });
const xy = (t: Table, who: string): [number, number] => [t.u(who).sq % t.s.map.w, Math.floor(t.u(who).sq / t.s.map.w)];
const lastRoll = (t: Table): Ev => t.evs('damage.roll').at(-1)!;
/** Lays a zone with a rule of the fixture on these squares, made by this side or by nobody. */
const zone = (t: Table, rule: string, cells: [number, number][], more: Partial<Zone> = {}): Table => t.set((s) => { s.zones.push({ id: s.nextId++, r: rule && F + rule, own: -1, side: -1, name: rule || 'Gloom', cells: cells.map(([x, y]) => t.sq(x, y)), until: { t: 'roundEnd', r: 9 }, ...more } as unknown as Zone); });
const coins = (t: Table, side: 0 | 1): number => (t.s.parties[side]?.coins ?? []).reduce((n, c) => n + c.n, 0);
const reactors = (t: Table): number[] => [...new Set(t.asked.filter((q) => q.point === 'react').flatMap((q) => q.options.flatMap((o) => (o.u === undefined ? [] : [o.u]))))];
const generated = (f: string): any => JSON.parse(readFileSync(join(import.meta.dirname, '../../data/generated', f), 'utf8'));

/* -------------------------------------------------------- 1.4 to 2 (405 to 443) */

describe('Audit of chapter 1 (405 to 443)', () => {
  it('rule.1-4 (407): every battle map has 36 by 36 squares, and only the two teaching battles have 24 by 24 (16130, 16580, 17637)', () => {
    const maps = generated('maps.json') as { id: string; w: number; h: number }[];
    expect(maps.filter((m) => m.w !== 36 || m.h !== 36).map((m) => [m.id, m.w, m.h])).toEqual([['learn-1', 24, 24], ['basic-1', 24, 24]]);
    expect(maps.length).toBeGreaterThan(30);
  });
  it('rule.1-5 (421, 590, R-323): a party earns the coins of a Monster that its Hireling defeats, and none for what its Summon defeats', () => {
    // The Goblin is worth 1c (7855). The Bite of the Summon is 1d8 (6844): a 3 is enough for 1 HP. The Sellsword's Shortsword is 1d6 (15583).
    const s = T(['SG', 'A.'], { A: H(), S: pet('dire-wolf'), G: gob({ hp: 1 }) }).start('S').free();
    const nat = s.u('S').nat[0];
    s.dice([8, 3]).act(`nat:${nat}`, 'G');
    expect([s.u('G').hp, coins(s, 0)]).toEqual([0, 0]);
    const h = T(['SG', 'A.'], { A: H(), S: { hire: 'hire.sellsword' }, G: gob({ hp: 1 }) }).start('S').free();
    h.dice([6, 3]).act(`nat:${h.u('S').nat[0]}`, 'G');
    expect([h.u('G').hp, coins(h, 0)]).toEqual([0, 1]);
  });
  it('rule.1-5 (421): the party whose effect defeats a Monster earns its coins, whoever is active, and nobody earns them for ground that nobody controls', () => {
    // At the end of the round the ground takes 2 HP from a Goblin that has 1 (7564, 17915).
    const go = (own: -1 | 0 | 1): number[] => { const t = zone(T(['A..G', 'B...'], { A: H(), B: rival(), G: gob({ hp: 1 }) }), 'pool', [[3, 0]], { own: own as number, side: own } as Partial<Zone>).round(); expect(t.u('G').hp).toBe(0); return [coins(t, 0), coins(t, 1)]; };
    expect(go(1)).toEqual([0, 1]);
    expect(go(0)).toEqual([1, 0]);
    expect(go(-1)).toEqual([0, 0]);
  });
  it('rule.1-6 (437): between a rule that allows Reactions and one of the same kind that forbids them, the more restrictive one is used', () => {
    const go = (rules: string[]): boolean => { const t = T(['A.SW'], { A: H(), S: pet('dire-wolf', { rules: rules.map((r) => F + r) }), W: wolf() }).start('A').free().act(ab('sic'), 'W', 'S'); return reactors(t).includes(t.id('S')); };
    expect(go(['reacts'])).toBe(true);
    expect(go(['reacts', 'noReact'])).toBe(false);
    expect(go(['noReact', 'reacts'])).toBe(false);
  });
  it('rule.2 (443): a Check has the number 12 for a Hireling and a Summon too, in every mode of play', () => {
    // Both have no listed SPI, so +0 (508): 11 fails and 12 passes.
    for (const mode of ['pve', 'pvpve'] as const) for (const who of [{ hire: 'hire.sellsword' }, pet('dire-wolf')] as Who[]) for (const [d, ok] of [[11, false], [12, true]] as const) {
      const t = T(['A.S'], { A: H(), S: who }, { mode }).start('A').dice([20, d]).act(ab('force'), 'S');
      expect([t.u('S').thp === 7, !!t.u('S').cond.some((c) => c.c === 'weakened')]).toEqual([ok, !ok]);
    }
  });
});

/* -------------------------------------------------------- 2.1 to 2.1.2 (447 to 502) */

describe('Audit of core terms and same-named effects (447 to 502)', () => {
  it('rule.2-1 (447): sides: a rival Hero, Hireling, and Summon are enemies, two Monsters are allies, and a Knocked Out Hero is still an ally', () => {
    // 461: "any combatant not on your side, including opposing party combatants and Monsters".
    const t = T(['A.B.C.D', 'E.F.G..'], { A: H(), B: rival(), C: pet('dire-wolf', { side: 1 }), D: { hire: 'hire.sellsword', side: 1 }, E: wolf(), F: gob(), G: pet('dire-wolf') }).start('A');
    for (const x of ['B', 'C', 'D', 'E', 'F']) expect([x, t.no(ab('bolt'), x)]).toEqual([x, null]);
    expect(t.no(ab('bolt'), 'G')).not.toBeNull();
    // A Monster's ally: the other Wolf of its group gives Pack Tactics, and the party's Summon Wolf does not (7932).
    const pack = (b: Who): number => { const p = T(['A..', 'WX.'], { A: H([]), W: wolf(), X: b }).start('A').free(); p.act(ab('sic'), 'W', 'A'); return lastRoll(p).adv.length; };
    expect([pack(wolf()), pack(pet('dire-wolf'))]).toEqual([1, 0]);
  });
  it('rule.2-1 (447): a Knocked Out Hero of the other side is still an enemy: what every enemy within 5" suffers, that Hero suffers too', () => {
    // 461 and 1791: a Knocked Out Hero who suffers 1 damage marks a Wound. An area that hits enemies does the same.
    const go = (what: string, ...on: unknown[]): number => { const t = T(['A..B....'], { A: H([]), B: rival([]) }).set((s) => { s.units[1].hp = 0; s.units[1].wounds = 1; }).start('A').free(); t.act(ab(what), ...(on as [])); return t.u('B').wounds; };
    expect(go('burst2', { at: [3, 0] })).toBe(2);
    expect(go('howl')).toBe(2);
  });
  it('rule.2-1 (447): every printed Monster, Summon, and special profile with the Undead, Construct, or Fiend ability has the tag, and nobody else is one', () => {
    // 457 and 459: living is anyone without the Undead or Construct ability, and the Fiend ability grants the tag.
    const wrong: string[] = [];
    for (const m of [...generated('monsters.json'), ...generated('summons.json')] as { id: string; abilities?: { name: string; sa?: string }[] }[]) {
      const p = D.profile(m.id), has = new Set((m.abilities ?? []).map((a) => (a.sa ?? '').replace('sa.', '')));
      for (const k of ['undead', 'construct', 'fiend']) if (has.has(k) !== p.tags.includes(k)) wrong.push(`${m.id} ${k}`);
    }
    expect(wrong).toEqual([]);
  });
  it('rule.2-1 (447): two Large combatants are adjacent by the corners of their footprints, and not with more than 1" of height between them', () => {
    // 469: the squares (2, 1) and (3, 2) neighbour each other diagonally.
    const t = put(T(['O.......', '........', '........', '........', '........'], { O: { m: 'mon.ogre' }, X: { m: 'mon.dire-bear' }, A: H() }), 'O', 1, 0);
    put(put(t, 'X', 3, 2), 'A', 10, 5);
    const near = (): boolean => { const o = t.u('O'), x = t.u('X'); return cellsOf(t.s.map.w, o.sq, o.sz).some((a) => cellsOf(t.s.map.w, x.sq, x.sz).some((b) => Math.abs((a % 24) - (b % 24)) <= 1 && Math.abs(Math.floor(a / 24) - Math.floor(b / 24)) <= 1)); };
    expect(near()).toBe(true);
    const adj = (z: number): boolean => { const p = put(T(['A..', '...', '..#'], { A: H(), O: { m: 'mon.ogre' } }), 'O', 1, 1).set((s) => { s.units[1].z = z; }).start('A'); return p.no('attack:0', 'O') === null; };
    expect([adj(1), adj(2)]).toEqual([true, false]);
  });
  it('rule.2-1-1 (483): the one HP value of every printed profile is both current and maximum HP', () => {
    for (const m of [...generated('monsters.json'), ...generated('summons.json')] as { id: string; hp: number }[]) {
      if (typeof m.hp !== 'number') continue;
      const t = T(['Z...'], { Z: { m: m.id, side: m.id.includes('.summon.') ? 0 : 2 }, A: H() }), u = t.u('Z');
      expect([m.id, u.hp, u.hpMax]).toEqual([m.id, m.hp, m.hp]);
    }
  });
  const swing = (t: Table): number => { const hp = t.u('W').hp; return hp - t.start('A').dice([10, 5]).act('attack:0', 'W').u('W').hp; };
  it('rule.2-1-2 (500): when the holder of the stronger of two same-named Auras leaves play, the weaker Aura goes on', () => {
    // 5 + 3 - 1 = 7, and +3 or +1 from the one Aura that applies.
    const t = T(['AW..', 'BC..'], { A: H(), W: wolf(), B: H([], ['field']), C: H([], ['field3']) });
    expect(swing(t)).toBe(10);
    const k = T(['AW..', 'BC..'], { A: H(), W: wolf(), B: H([], ['field']), C: H([], ['field3']) }).set((s) => { s.units[3].hp = 0; s.units[3].at = 'dead'; });
    expect(swing(k)).toBe(8);
  });
  it('rule.2-1-2 (500): what a Hero has from their own rule and from the same-named Aura of an ally counts once', () => {
    // 5 + 3 - 1 = 7, and 1 more: 8, for a Hero with the rule, without it beside its holder, and with it beside another holder.
    const go = (a: string[], b: string[]): number => swing(T(['AW..', 'B...'], { A: H(sword, a), W: wolf(), B: H([], b) }));
    expect([go([], []), go(['pride'], []), go([], ['pride']), go(['pride'], ['pride'])]).toEqual([7, 8, 8, 8]);
  });
  it('rule.2-1-2 (500): what a combatant has from the ground and from an ongoing effect of the same name counts once', () => {
    const t = zone(T(['AW..'], { A: H(sword, ['dmg3']), W: wolf() }), 'dmg3', [[0, 0]]);
    expect(swing(t)).toBe(10);
  });
  it('rule.2-1-2 (500): two same-named Auras of different holders do their effect once at the end of the round', () => {
    // The Hero stands within 3" of both Wolves: "Apply only one instance at a time", so 2 HP and not 4.
    const at = (rules: string[][]): number => T(['A.W', '..X'], { A: H(), W: wolf({ rules: rules[0].map((r) => F + r) }), X: wolf({ rules: rules[1].map((r) => F + r) }) }).round().u('A').hp;
    expect(at([['storm'], []])).toBe(18);
    expect(at([['storm'], ['storm']])).toBe(18);
  });
  it('rule.2-1-2 (500): two same-named grounds under one combatant do their effect once at the end of the round', () => {
    const at = (n: number): number => { const t = T(['A..W'], { A: H(), W: wolf() }); for (let i = 0; i < n; i++) zone(t, 'pool', [[0, 0]]); return t.round().u('A').hp; };
    expect(at(1)).toBe(18);
    expect(at(2)).toBe(18);
  });
  it('rule.2-1-2 (500): who starts an activation within the same Terror Aura of two Monsters makes one Check', () => {
    // 7768 and 9725: the start of the activation calls for a SPI Check. Two Auras with one name are one effect for this Hero.
    const checks = (n: number): number => { const t = T(['A.W', '..X'], { A: H(), W: wolf({ rules: [`${F}dread`] }), X: wolf({ rules: n > 1 ? [`${F}dread`] : [] }) }).free().start('A'); return t.evs('check').filter((e) => e.u === t.id('A')).length; };
    expect(checks(1)).toBe(1);
    expect(checks(2)).toBe(1);
  });
  it('rule.2-1-2 (500): of two same-named Auras that do something, the stronger one works, and one of another name works beside it', () => {
    // 2 or 3 HP: "Apply the instance with the strongest numerical effect", whichever of the two holders has it. Audit Squall takes 1 HP more.
    const at = (w: string[], x: string[]): number => T(['A.W', '..X'], { A: H(), W: wolf({ rules: w.map((r) => F + r) }), X: wolf({ rules: x.map((r) => F + r) }) }).round().u('A').hp;
    expect([at(['storm'], ['storm3']), at(['storm3'], ['storm']), at(['storm'], ['squall'])]).toEqual([17, 17, 17]);
  });
  it('rule.2-1-2 (500): "on the same combatant": the same two Auras do their effect once to each of two Heroes', () => {
    const t = T(['AW.', 'BX.'], { A: H(), B: H(), W: wolf({ rules: [`${F}storm`] }), X: wolf({ rules: [`${F}storm`] }) }).round();
    expect([t.u('A').hp, t.u('B').hp]).toEqual([18, 18]);
  });
  it('rule.2-1-2 (500): what a Hero has from their own rule and from the same-named Aura of an ally happens once at the end of the round', () => {
    const at = (a: string[], b: string[]): number => T(['AB..', '...W'], { A: H([], a), B: H([], b), W: wolf() }).round().u('A').hp;
    expect([at([], []), at(['camp'], []), at([], ['camp']), at(['camp'], ['camp'])]).toEqual([20, 18, 18, 18]);
  });
  it('rule.2-1-2 (500): an ability that does something for its own holder is an effect on that holder: each of two does it', () => {
    const t = T(['A.W', '..X'], { A: H(), W: wolf({ rules: [`${F}feast`] }), X: wolf({ rules: [`${F}feast`] }) }).free().start('A');
    expect([t.u('W').thp, t.u('X').thp]).toEqual([3, 3]);
  });
  it('rule.2-1-2 (500): of two same-named grounds under one combatant, the one that is spent does not make room for the other', () => {
    // "Apply only one instance at a time": 2 HP once in the round, although each of the two grounds has a use of its own.
    const go = (n: number): number => { let t = T(['.A...W'], { A: H(), W: wolf() }); for (let i = 0; i < n; i++) t = zone(t, 'chill', [[0, 0]]); return t.start('A').move(0, 0).move(1, 0).move(0, 0).u('A').hp; };
    expect([go(1), go(2)]).toEqual([18, 18]);
  });
  it('rule.2-1-2 (500): of two same-named grounds with several numbers, one instance applies as a whole, and not the best of each', () => {
    // One gives +2 damage and 3 AV, the other +3 damage and 1 AV. A Hero on both deals 5 + 3 - 1 = 7, and 2 or 3 more. With +3 damage it has 1 AV.
    const t = zone(zone(T(['AW..'], { A: H(), W: wolf() }), 'mixA', [[0, 0]]), 'mixB', [[0, 0]]);
    const av = sum(t.s, 'av', t.id('A')), dmg = sum(t.s, 'dmg', t.id('A'));
    expect([[2, 3], [3, 1]]).toContainEqual([dmg, av]);
  });
  it('rule.2-1-2 (500): two instances of one effect that a combatant holds are compared as a whole too', () => {
    const t = T(['AW..'], { A: H(sword, ['mixA', 'mixB']), W: wolf() });
    expect([[2, 3], [3, 1]]).toContainEqual([sum(t.s, 'dmg', 0), sum(t.s, 'av', 0)]);
  });
  it('rule.2-1-2 (500): printed abilities with one name on two profiles are one effect', () => {
    // Umbral Veil stands on the Deep Elf Priest and on the Outpost Commander, Guardian Stance and Shield Wall on two profiles each: the same name, so the same key.
    const named = new Map<string, Set<string>>();
    for (const [path, r] of C.rules) if (/^mon\./.test(path) && r.aura.length) { const k = r.spec.name ?? r.name; named.set(k, (named.get(k) ?? new Set()).add(r.key)); }
    expect([...named].filter(([, keys]) => keys.size > 1).map(([k, keys]) => [k, [...keys]])).toEqual([]);
  });
  it('rule.2-1-2.bookkeeping-aid (502): the record of who made an effect outlives its maker: it ends at its own time, and not when the maker falls', () => {
    const t = T(['A.B'], { A: H([]), B: rival([]) }).start('A').act(ab('grow')).set((s) => { s.units[0].hp = 1; });
    expect(t.u('A').sz).toBe(2);
    t.end();
    expect(t.round().u('A').sz).toBe(1);
  });
});

/* -------------------------------------------------------- 2.2 and 2.3 (506 to 529) */

describe('Audit of scores and Checks (506 to 529)', () => {
  it('rule.2-2 (506): a rule that adds STR or SPI gives a Monster no score: no more damage, and no Check', () => {
    // 508: "Monsters never have or use ability scores." Bite of the Dire Wolf: 1d8 (5) + 2 = 7.
    const t = T(['AW..'], { A: H([]), W: wolf({ rules: [`${F}str4`] }) }).start('A').dice([8, 5]).act(ab('sic'), 'W', 'A');
    expect(t.u('A').hp).toBe(13);
    const c = T(['A.W.'], { A: H([]), W: wolf({ rules: [`${F}str4`] }) }).start('A').dice().act(ab('force'), 'W');
    expect(c.u('W').cond.map((x) => x.c)).toEqual(['weakened']);
  });
  it('rule.2-2 (506): a listed score of a Summon is used: the Infernal Imp has SPI +1 (16071)', () => {
    // 11 + 1 = 12 passes, and 10 + 1 fails.
    const go = (d: number): number => T(['A.S.'], { A: H([]), S: pet('infernal-imp') }).start('A').dice([20, d]).act(ab('force'), 'S').u('S').thp;
    expect([go(11), go(10)]).toEqual([7, 0]);
  });
  it('rule.2-3 (519): a natural 20 succeeds and a natural 1 fails on the retained die of a Check with Advantage', () => {
    // STR 3 with a natural 1 and an 8: the 8 is kept, 11 in all, a plain failure. With -9 a kept natural 20 still passes.
    const go = (st: number, a: number, b: number): number => T(['A.W'], { A: H([], ['adv'], { plain: [st, 0, 0, 0] }), W: wolf() }).start('A').dice([20, a], [20, b]).act(ab('strong')).u('A').thp;
    expect([go(3, 1, 8), go(3, 1, 9), go(-9, 20, 2), go(3, 1, 1)]).toEqual([2, 5, 5, 2]);
  });
  const cast = (p: string, lvl: number, opts: string[] = [], on: string | string[] = 'W', who: Partial<Who> = {}): string[] => {
    const t = T(['A...W...', '........', '........', '....V...'], { A: H([], [], { nrg: 5, rec: { powers: [F + p] } }), W: wolf({ lvl, ...who }), V: wolf() }).start('A').free();
    t.act(`power:${F}${p}`, on as never, ...(opts.length ? [{ opts }] : []));
    return t.evs('check').find((e) => e.kind === 'cast')!.dis;
  };
  it('rule.2-3 (519): only a LVL higher than the Level of the caster gives Disadvantage on the Casting Check, and one of several targets is enough', () => {
    expect([cast('hex', 1).length, cast('hex', 2).length]).toEqual([0, 1]);
    // The second target alone has the higher LVL: LVL 1 and LVL 2.
    expect(cast('hexes', 1, [], ['W', 'V'])).toEqual(['Monster of a higher Level']);
    expect(cast('plain', 9)).toEqual([]);
  });
  it('rule.2-3 (519): a Power whose Check is made by the caster asks no Check of the Monster, and has no Disadvantage', () => {
    expect(cast('own', 5)).toEqual([]);
  });
  it('rule.2-3 (519): a Terrain Check is no such Check: a Monster succeeds on it, and the Casting Check has no Disadvantage', () => {
    // 529 names it the one exception to 527.
    expect(cast('wall', 5)).toEqual([]);
  });
  it('rule.2-3 (519): the Check of an Empower option counts when the option is chosen, and only then', () => {
    // 5802: Disintegrate asks for a SPI Check only with [Empower 1 NRG].
    expect(cast('emp', 5)).toEqual([]);
    expect(cast('emp', 5, ['emp:0']).length).toBe(1);
  });
});

/* -------------------------------------------------------- 2.4 and 2.4.1 (533 to 566) */

describe('Audit of Advantage and Disadvantage (533 to 566)', () => {
  it('rule.2-4 (533): a roll that is not a damage roll, with two die types, adds one die, and of the type with the most sides', () => {
    // 541: "If it does not, use the highest-sided die type in the roll." 2d6 + 1d4 with Advantage: 3d6 (2, 5, 4) without the 2, and one d4 (3): 12.
    let n = 0;
    const t = T(['A..'], { A: H() }).dice([6, 2], [6, 5], [6, 4], [4, 3]);
    t.run((g) => { n = rollNumber(g, '2d6+1d4', 'audit', {} as never, {}, { adv: true }); });
    expect([n, t.left]).toEqual([12, 0]);
  });
  it('rule.2-4 (533): Disadvantage on 2d8 + 1d6 rolls one more d8, drops the highest d8, and rolls the d6 once, also when a d8 is lower than the d6', () => {
    // The Greataxe of the Frost Giant: 2d8 slashing + 1d6 ice (9336). The d2 chooses between its two attacks. Weakened: 2 and 5 stay, 6 goes, and 3 is added: 10.
    const t = put(T(['A.......'], { A: H(sword, [], { hp: 40 }), F: { m: 'mon.frost-giant', cond: { weakened: true } } }), 'F', 1, 0).start('A').dice([2, 1], [8, 2], [8, 5], [6, 3], [8, 6]).act(ab('sic'), 'F', 'A');
    expect([t.left, t.u('A').hp]).toEqual([0, 30]);
  });
  /** What a Sweep of A with a glaive at these targets, 2 squares away at most, is rolled with. */
  const sweep = (t: Table, ...on: string[]): Ev => { t.start('A').free().act('attack:0', on, { opts: ['sweep'] }); return lastRoll(t); };
  it('rule.2-4-1 (547): a Sweep at two targets that are both Prone has the Advantage of each, which cancels its Disadvantage', () => {
    // 553: a melee attack against a Prone target has Advantage. 3595: a Sweep has Disadvantage. 543: both cancel. R-16: what holds for every target counts.
    const go = (a: boolean, b: boolean): Ev => sweep(T(['A.W', '..X'], { A: H(glaive), W: wolf({ cond: a ? { prone: true } : {} }), X: wolf({ cond: b ? { prone: true } : {} }) }), 'W', 'X');
    expect(go(false, false).adv).toEqual([]);
    expect(go(true, false).adv).toEqual([]);
    expect(go(true, true).adv).toEqual(['Prone target']);
  });
  it('rule.2-4-1 (547): a Sweep from higher ground than every target has Advantage, and from higher ground than one of them has none', () => {
    // 551, and R-16. A stands 2" above W, and X stands as high as A.
    const go = (both: boolean): string[] => sweep(T(['2.W', both ? '...' : '..2'], { A: H(glaive), W: wolf(), X: wolf() }).set((s) => { const w = s.map.w; for (const [i, q] of [[0, 0], [1, 2], [2, w + 2]] as const) stand(s, s.units[i], q); }), 'W', 'X').adv;
    expect(go(false)).toEqual([]);
    expect(go(true)).toEqual(['higher elevation']);
  });
  it('rule.2-4-1 (547): the distance to a Large Prone target is measured to its nearest square: at 2" a shot is normal, and at 2.5" it has Disadvantage', () => {
    const go = (x: number, y: number): number => { const t = put(T(['A', '.'], { A: H(bow), O: { m: 'mon.ogre', cond: { prone: true } } }), 'O', x, y).start('A').free().act('attack:0', 'O'); return lastRoll(t).dis.length; };
    // Nearest squares: (2, 0) at 2", (2, 1) at 1.5" + 1" = 2.5".
    expect([go(2, 0), go(2, 1)]).toEqual([0, 1]);
  });
  it('rule.2-4-1 (547): an attack that a Reaction makes does not count toward the second attack of an activation', () => {
    // 1758: a Reflex Attack is outside the chain. The Hero's own activation then starts with a normal attack.
    const t = T(['BW'], { B: H(sword), W: wolf({ hp: 90 }) }).start('B').free();
    const modes = [0, 1, 2].map(() => lastRoll(t.act('attack:0', 'W')).dis);
    expect(modes).toEqual([[], ['Multiple Attacks'], ['Multiple Attacks']]);
  });
  it('rule.2-4-1 (547): an Invisible target two squares away is not adjacent: a weapon with Reach cannot choose it', () => {
    const t = T(['A.W'], { A: H(glaive), W: wolf({ cond: { invisible: true } }) }).start('A');
    expect(t.no('attack:0', 'W')).not.toBeNull();
    const n = T(['AW'], { A: H(glaive), W: wolf({ cond: { invisible: true } }) }).start('A').free().act('attack:0', 'W');
    expect(lastRoll(n).dis).toEqual(['Invisible target']);
  });
  it('rule.2-4-1 (547): Cover gives Disadvantage to the ranged attack of a Monster, a Hireling, and a Summon too', () => {
    // An Impassable square in between (844). The Goblin's Short Sling, the Archer's Shortbow, and the Infernal Bolt.
    // "Steady Shot: The first ranged attack this Hireling resolves each round ignores Cover" (15575): so the Archer's first shot has none, and the second has.
    const go = (row: string, nth = 1): number[] => [gob(), { hire: 'hire.archer', side: 0 } as Who, pet('infernal-imp')].map((who) => {
      const m = who.m === 'mon.goblin', t = T([row], { S: who, W: m ? H([]) : wolf(), ...(m ? {} : { A: H([]) }) });
      if (!m) put(t, 'A', 20, 11);
      if (m) t.start('W').free().act(ab('sic'), 'S', 'W'); else { t.start('S').free(); for (let i = who.hire ? nth : 1; i > 0; i--) t.act(`nat:${t.u('S').nat.find((n) => /bolt/.test(n)) ?? t.u('S').nat[0]}`, 'W'); }
      return lastRoll(t).dis.filter((d: string) => d === 'Cover').length;
    });
    expect(go('S...W')).toEqual([0, 0, 0]);
    expect(go('S.i.W')).toEqual([1, 0, 1]);
    expect(go('S.i.W', 2)).toEqual([1, 1, 1]);
  });
  it('rule.2-4-1 (547): several sources of one side and one of the other cancel to a normal roll of one die', () => {
    // Weakened and Blinded, against one Prone target: normal, 1d10 (5) + 3 - 1 = 7.
    const t = T(['AW'], { A: H(sword, [], { cond: { weakened: true, blinded: true } }), W: wolf({ cond: { prone: true } }) }).start('A').dice([10, 5]).act('attack:0', 'W');
    expect([t.u('W').hp, t.left]).toEqual([8, 0]);
  });
});

/* -------------------------------------------------------- 2.5 and 2.5.1 (570 to 592) */

describe('Audit of Action Points and Summons (570 to 592)', () => {
  it('rule.2-5 (570): losing more AP than one has leaves 0, and a Monster has no AP to lose', () => {
    const t = T(['A.B.W'], { A: H([]), B: rival([]), W: wolf() }).start('A').free().act(ab('drain'), 'B').act(ab('drain'), 'W');
    expect([t.u('B').ap, t.u('W').ap]).toEqual([0, 0]);
    expect([t.round().u('B').ap, t.u('W').ap]).toEqual([3, 0]);
  });
  it('rule.2-5 (570): every Summon has 2 AP, which is what a Summon without listed AP has, and the Infernal Imp lists 2 (16063)', () => {
    for (const m of generated('summons.json') as { id: string }[]) expect([m.id, T(['S...'], { S: { m: m.id, side: 0 }, A: H() }).round().u('S').ap]).toEqual([m.id, 2]);
  });
  it('rule.2-5-1 (578): two Summons made at once beside one that is already there: one choice, and 2 stay', () => {
    const t = T(['A......', 'S......'], { A: H(), S: pet('sprite') }).start('A');
    t.say('S').act(ab('wolves'));
    expect(t.asked.filter((q) => q.ent === 'rule.2-5-1').length).toBe(1);
    expect(t.s.units.filter((u) => u.kind === 'summon' && u.at === 'in').map((u) => u.key)).toEqual(['mon.summon.dire-wolf', 'mon.summon.dire-wolf']);
  });
  it('rule.2-5-1 (578): with 2 in play and two more made at once, each of them calls for a choice, and 2 stay', () => {
    const t = T(['A......', 'S......', 'Z......'], { A: H(), S: pet('sprite'), Z: pet('sprite') }).start('A').act(ab('wolves'));
    expect(t.asked.filter((q) => q.ent === 'rule.2-5-1').map((q) => q.options.length)).toEqual([3, 3]);
    expect(t.s.units.filter((u) => u.kind === 'summon' && u.at === 'in').length).toBe(2);
  });
  it('rule.2-5-1 (578): the choice comes at once, before anything else happens to the new Summon', () => {
    // 582: "create the Summon, then immediately choose one". The ground does 2 damage to whoever is placed on it. Here the player gives up the new one.
    const t = zone(T(['A......', 'S......', 'Z......'], { A: H(), S: pet('sprite'), Z: pet('sprite') }), 'brand', [[1, 0], [2, 0], [1, 1], [1, 2], [2, 1], [2, 2]]).start('A').say('Dire Wolf').act(ab('wolf'));
    const x = t.s.units.at(-1)!, lost = t.ev.findIndex((e) => (e.t === 'hploss' || e.t === 'damage') && e.u === x.id), choice = t.ev.findIndex((e) => e.t === 'note' && e.k === 'dispelled');
    expect([x.key, x.at, choice >= 0]).toEqual(['mon.summon.dire-wolf', 'gone', true]);
    expect([lost, x.hp]).toEqual([-1, 7]);
  });
  it('rule.2-5-1 (578): a Summon stays in play, with its AP, when the one who made it is Knocked Out', () => {
    // 586 names the only ends of a Summon.
    const t = T(['AB.....'], { A: H([], [], { hp: 1 }), B: rival(sword) }).start('A').act(ab('wolf')).end();
    const x = t.s.units.at(-1)!;
    expect([x.key, x.at]).toEqual(['mon.summon.dire-wolf', 'in']);
    // A 5 on the Injuries Table leaves the Hero Knocked Out (1825).
    t.start('B').dice([10, 5], [20, 5]).act('attack:0', 'A');
    expect([t.u('A').hp, t.u(x.id).at, t.round().u(x.id).ap]).toEqual([0, 'in', 2]);
  });
  it('rule.2-5-1 (578): the allied Summons of both parties leave the board when the adventure ends', () => {
    // 586 and 590.
    const t = T(['A.S.B.Z'], { A: H(), S: pet('dire-wolf'), B: rival(), Z: pet('dire-wolf', { side: 1 }) }).run((g) => { g.push('finish', { o: { winner: 0, why: 'audit' } }); });
    expect([t.u('S').at, t.u('Z').at]).toEqual(['gone', 'gone']);
  });
});

/* -------------------------------------------------------- 2.6 (596 to 652) */

describe('Audit of measurement and size (596 to 633)', () => {
  it('rule.2-6 (596): of the squares of a Large target, one that is out of the Darkness and in range decides, as with Cover Terrain', () => {
    // 608 and 806. The near column of the Ogre is dark, or Cover Terrain. The far one, (5, 0), is lit, open, 5" away, and in sight.
    const dark = zone(T(['A...O...'], { A: H(bow), O: { m: 'mon.ogre' } }), '', [[4, 0], [4, 1]], { dark: 'normal' });
    const v = view(dark.s, dark.u('A'), dark.u('O'), 24);
    expect([v.ok, v.cover]).toEqual([true, false]);
    // With both columns dark there is no such square.
    const full = zone(T(['A...O...'], { A: H(bow), O: { m: 'mon.ogre' } }), '', [[4, 0], [4, 1], [5, 0], [5, 1]], { dark: 'normal' });
    expect(view(full.s, full.u('A'), full.u('O'), 24).cover).toBe(true);
    // And with a range of 4" only the dark column can be chosen.
    expect(view(dark.s, dark.u('A'), dark.u('O'), 8)).toMatchObject({ ok: true, cover: true });
  });
  it('rule.2-6 (596): between two Large combatants the closest squares count, and height adds nothing', () => {
    // The Ogre on (0, 0) to (1, 1), the Bear on (5, 3) to (6, 4): 4 columns and 2 rows apart, 2 diagonal and 2 straight squares: 3" + 2" = 5".
    const t = put(put(T(['..', '..'], { O: { m: 'mon.ogre' }, X: { m: 'mon.dire-bear' }, A: H() }), 'O', 0, 0), 'X', 5, 3);
    expect(dist(t.s, t.u('O'), t.u('X'))).toBe(10);
    expect(dist(t.s, t.u('X'), t.u('O'))).toBe(10);
  });
  it('rule.2-6 (596): an ability with a range in LOS finds one pair of squares that is both in range and in sight', () => {
    // A Treant on (0, 0) to (2, 2), and a wall on (3, 0). The Wolf on (7, 0) is 5" from (2, 0), which the wall blinds.
    // From (2, 1) the line stays in row 1 as it passes the wall, and 1 diagonal and 4 straight squares are 5.5".
    const t = put(put(T(['...#....', '........', '........'], { S: pet('treant'), W: wolf() }), 'S', 0, 0), 'W', 7, 0);
    expect(dist(t.s, t.u('S'), t.u('W'))).toBe(10);
    expect(view(t.s, t.u('S'), t.u('W'), 10).ok).toBe(false);
    expect(view(t.s, t.u('S'), t.u('W'), 11)).toMatchObject({ ok: true, dist: 11 });
  });
  it('rule.2-6 (596): "each enemy within 5" and LOS" of a Huge combatant asks for one pair of squares too', () => {
    // The same board: no pair is both within 5" and unblocked (608). At 5" without the wall the Wolf loses 1 HP.
    const go = (wall: string): number => { const t = put(put(T([`...${wall}....`, '........', '........'], { S: pet('treant', { rules: [`${F}kit`] }), W: wolf() }), 'S', 0, 0), 'W', 7, 0).start('S').act(ab('roar')); return t.u('W').hp; };
    expect([go('.'), go('#')]).toEqual([14, 15]);
  });
  it('rule.2-6 (596): the distance to an object that fills several squares is measured to the nearest of them', () => {
    // 608. The object lies on (5, 0) to (7, 0), and the Hero on (10, 0) is 3" from (7, 0).
    const t = put(T(['A.......'], { A: H([]) }), 'A', 10, 0).set((s) => { s.objs.push({ id: s.nextId++, kind: 'marker', key: 'audit', name: 'Audit Altar', sq: 5, cells: [5, 6, 7], held: -1 } as never); }).start('A');
    const o = t.s.objs.at(-1)!.id;
    expect(t.no(ab('touch'), { o: [o] })).toBeNull();
  });
  it('rule.2-6 (596): an object 5" away is in range of a Huge combatant only if the same pair of squares has a clear line', () => {
    // 608. The Treant on (0, 0) to (2, 2) and the altar on (7, 0): (2, 0) is 5" away and the wall on (3, 0) blinds it, and from (2, 1) it is 5.5".
    const go = (wall: string): (string | boolean | null)[] => {
      const t = put(T([`...${wall}....`, '........', '........'], { S: pet('treant', { rules: [`${F}kit`] }) }), 'S', 0, 0).set((s) => { s.objs.push({ id: s.nextId++, kind: 'marker', key: 'audit', name: 'Audit Altar', sq: 7, held: -1 } as never); }).start('S');
      const o = t.s.objs.at(-1)!.id;
      return [t.no(ab('pull'), { o: [o] }) === null, SPACE.nearObj(t.s, o, t.u('S'), 5, true), SPACE.nearObj(t.s, o, t.u('S'), 5, false)];
    };
    expect([go('.'), go('#')]).toEqual([[true, true, true], [false, false, true]]);
  });
  it('rule.2-6 (596): a Large Summon is placed where one of its squares is both within 6" and in LOS', () => {
    // 5340 and 608. The wall on (5, 0) hides (6, 0), which is 6" away. (6, 1) is in sight, and 6.5" away. So the Djinn cannot stand on (6, 0) to (7, 1).
    const t = T(['A....#..', '........'], { A: H([]) }).start('A');
    t.stop = true;
    const l = t.act(ab('djinn')).ask!.options.map((o) => o.sq);
    expect(l).toContain(t.sq(5, 1));
    expect(l).not.toContain(t.sq(6, 0));
  });
  it('rule.2-6.universal-rounding (612): the half of a half is rounded down each time, and the half inches of a move stay', () => {
    // Speed 5" Slowed is 2.5, so 2" (1980): one diagonal is 1.5", and the last 0.5" is not enough for another square.
    const t = T(['A...'], { A: H(sword, [], { cond: { slowed: true } }) }).start('A');
    expect(speed(t.s, t.u('A'))).toBe(4);
    expect(xy(t.move(1, 1), 'A')).toEqual([1, 1]);
    expect(() => T(['A...'], { A: H(sword, [], { cond: { slowed: true } }) }).start('A').move(2, 1)).toThrow();
  });
  it('rule.2-6.minimum-values (614): a damage roll with a large penalty deals 0, and heals nobody', () => {
    // 5 + 3 - 9 is below 0.
    const t = T(['AW'], { A: H(sword, ['weak9']), W: wolf({ hp: 10 }) }).start('A').dice([10, 5]).act('attack:0', 'W');
    expect(t.u('W').hp).toBe(10);
  });
  it('rule.2-6.size-and-footprints (618): Size gives no resistance to forced movement: a Large Monster without Heavy is pushed 2"', () => {
    const t = put(T(['A.......'], { A: H(), X: { m: 'mon.dire-bear' } }), 'X', 1, 0).start('A').free().act(ab('push'), 'X');
    expect(xy(t, 'X')).toEqual([3, 0]);
    // The Ogre is Heavy: "Immune to forced movement" (7742, 8124), another rule that says so.
    const o = put(T(['A.......'], { A: H(), X: { m: 'mon.ogre' } }), 'X', 1, 0).start('A').free().act(ab('push'), 'X');
    expect(xy(o, 'X')).toEqual([1, 0]);
  });
  it('rule.2-6.size-and-footprints (618): a Huge combatant needs 3 by 3 squares: a gap of 2 squares stops it', () => {
    const rows = ['....#...', '........', '........', '....#...'];
    // The gap between the walls is rows 1 and 2. A third free row lets it pass.
    const go = (r: string[]): boolean => { const t = put(T(r, { S: pet('treant', { spd: 12 }), A: H() }), 'S', 0, r === rows ? 0 : 1).set((s) => { stand(s, s.units[1], t0(s, 20, 11)); }).start('S'); try { t.move(5, 1); return true; } catch { return false; } };
    const t0 = (s: State, x: number, y: number): number => y * s.map.w + x;
    const solid = Array.from({ length: 12 }, (_, y) => (y === 1 || y === 2 ? '........' : '....#...')), open = Array.from({ length: 12 }, (_, y) => (y >= 1 && y <= 3 ? '........' : '....#...'));
    expect([go(solid), go(open)]).toEqual([false, true]);
  });
  it('rule.2-6.small (631): a Small combatant moves through a Huge enemy and a Medium one does not, and nobody is pushed through a Large one', () => {
    // The Frost Giant is Huge, on (1, 0) to (3, 2). The Cinder Imp has Speed 8": (4, 0) is 4" away through it, and nobody ends on it.
    const t = put(T(['S.......'], { S: pet('cinder-imp'), X: { m: 'mon.frost-giant' } }), 'X', 1, 0).start('S').free();
    for (const x of [1, 2, 3]) expect(() => t.move(x, 0)).toThrow();
    expect(xy(t.move(4, 0), 'S')).toEqual([4, 0]);
    // The Rift Hound is Medium (6596) and faster, and cannot do it: around the Giant it is 3" down and 4" across.
    const m = put(T(['S.......', '#.......'], { S: pet('rift-hound'), X: { m: 'mon.frost-giant' } }), 'X', 1, 0).start('S').free();
    expect(() => m.move(4, 0)).toThrow();
    // Forced movement is not voluntary (631): the Goblin between a wall and the Ogre stays where it is.
    const p = put(T(['A.G.....', '###.....'], { A: H(), G: gob(), X: { m: 'mon.ogre' } }), 'X', 3, 0).start('A').free().act(ab('push'), 'G');
    expect(xy(p, 'G')).toEqual([2, 0]);
  });
  it('rule.2-6.changing-size (633): a Hero who grew keeps the new Size when Knocked Out, and is Medium again when the effect ends', () => {
    const t = T(['A..B...'], { A: H([]), B: rival([]) }).start('A').act(ab('grow')).end().set((s) => { s.units[0].hp = 0; });
    expect(t.u('A').sz).toBe(2);
    const r = t.round();
    expect([r.u('A').sz, invariants(r.s)]).toEqual([1, []]);
  });
  it('rule.2-6.changing-size (633): at the corner of the board only the one nearest footprint that fits can be chosen', () => {
    // Four footprints of 2 by 2 hold (0, 0), and three of them leave the board.
    const t = T(['A.......'], { A: H([]) }).start('A').act(ab('grow'));
    expect([xy(t, 'A'), t.u('A').sz]).toEqual([[0, 0], 2]);
  });
});


describe('Audit of declared movement, dice, and random choice (637 to 664)', () => {
  /** A walks along row 0, and leaves the reach of B, on (1, 1), after column 2. B's Reflex Attack hits. */
  const run = (rules: string[], to = 8, more: Partial<Who> = {}): Table => T(['A.........', '.B........'], { A: H(sword, [], { spd: 8, hp: 60, ...more }), B: rival(sword, rules) }).start('A').say('react.reflex').free().move(to, 0);
  it('rule.2-6-1 (637): a Reaction that makes the rest of the path too long ends the movement at the point of the trigger', () => {
    // 650. A has Speed 8" and has gone 2". The rubble of B covers the squares within 3": of row 0, columns 0 to 3 (736). Column 3 now costs 2", so that column 8 is 2 + 2 + 5 = 9" away.
    const t = run(['wall']);
    expect(t.evs('attack').length).toBe(1);
    expect([xy(t, 'A'), t.u('A').ap]).toEqual([[2, 0], 2]);
    // To column 7 it is 8": the path is still legal, and the movement continues.
    expect(xy(run(['wall'], 7), 'A')).toEqual([7, 0]);
  });
  it('rule.2-6-1 (637): a Reaction that halves the Speed of the mover leaves a path that is longer than their Speed, and ends the movement', () => {
    // 650, 1980, and 1313: a Move goes up to the Speed. Slowed, the Speed is 4", and 2" are gone: column 8 is out of reach.
    expect(xy(run(['slow']), 'A')).toEqual([2, 0]);
    // To column 4 the path stays within 4".
    expect(xy(run(['slow'], 4), 'A')).toEqual([4, 0]);
  });
  it('rule.2-6-1 (637): a Small mover who is stopped inside the space of a Large enemy is in no illegal state afterwards', () => {
    // 631 and 650. The Cinder Imp starts on (0, 0) and passes an Ogre on (2, 0) to (3, 1). B, on (1, 1), has it in reach until it leaves column 2, inside the Ogre's space, and makes it Immobilized.
    const t = put(T(['S.........', '.B........'], { S: pet('cinder-imp', { hp: 60 }), B: rival(sword, ['snare']), X: { m: 'mon.ogre' } }), 'X', 2, 0).start('S').say('react.reflex').free().move(5, 0);
    expect(t.evs('attack').length).toBe(1);
    expect(t.u('S').cond.some((c) => c.c === 'immobilized')).toBe(true);
    expect(invariants(t.s)).toEqual([]);
  });
  it('rule.2-6-1 (637): every one of the destination squares of a Large mover is checked: a path whose last position overlaps a wall by one square is refused', () => {
    const t = put(T(['.....', '...#.'], { S: pet('void-djinn'), A: H() }), 'A', 10, 5);
    put(t, 'S', 0, 0).start('S');
    expect(() => t.move(2, 0)).toThrow();
    expect(xy(t.move(1, 0), 'S')).toEqual([1, 0]);
  });
  it('rule.2-6-2 (656): every die in the generated data is one of the nine that the game uses', () => {
    const dice = new Set([2, 3, 4, 6, 8, 10, 12, 20, 100]), wrong: string[] = [];
    for (const f of readdirSync(join(import.meta.dirname, '../../data/generated')).filter((x) => x !== 'maps.json')) for (const m of JSON.stringify(generated(f)).matchAll(/(?<![0-9a-f])(\d{0,2})d(\d+)(?![0-9a-f])/g)) if (!dice.has(Number(m[2]))) wrong.push(`${f}: ${m[0]}`);
    expect(wrong).toEqual([]);
  });
  it('rule.2-6-3 (664): only the eligible options are numbered: the die belongs to their number, and not to the number of combatants', () => {
    // A Monster at the same distance from 3 Heroes chooses by a d3, and with one of them Knocked Out by a d2 (9.5, 664).
    expect([1, 2, 3, 4, 5].map((n) => (n < 2 ? 0 : rdDie(n)))).toEqual([0, 2, 3, 4, 6]);
    const draw = (n: number, ...d: [number, number][]): number => { let r = -1; const t = T(['A'], { A: H() }).dice(...d); t.run((g) => { r = g.rd(n, 'audit'); }); expect(t.left).toBe(0); return r; };
    // The last option can be drawn, and the first number above the options is rolled again.
    expect([draw(2, [2, 2]), draw(3, [3, 3]), draw(7, [8, 8], [8, 7]), draw(13, [20, 14], [20, 13]), draw(21, [100, 22], [100, 21])]).toEqual([1, 2, 6, 12, 20]);
  });
  it('rule.2-6-3 (664): with 101 options, three d10 are read as digits, a 10 as 0, and 0 and anything above 101 is rolled again', () => {
    const draw = (...d: number[]): number => { let r = -1; const t = T(['A'], { A: H() }).dice(...d.map((x): [number, number] => [10, x])); t.run((g) => { r = g.rd(101, 'audit'); }); expect(t.left).toBe(0); return r; };
    // 0-0-0 again, 1-0-2 again, 1-0-1 is the last option. 0-0-1 is the first.
    expect([draw(10, 10, 10, 1, 10, 2, 1, 10, 1), draw(10, 10, 1)]).toEqual([100, 0]);
  });
});

/* -------------------------------------------------------- 2.7 (668 to 752) */

/** 2.7.2 and 2.8.4 on flat ground, written again from the text with whole numbers: coordinates are doubled, so that centres are odd and corners even. */
const BOOK = {
  /** Does the line between the centres of two squares cross the interior of square q, or, with `touch`, its edge or a corner of it? */
  meets(w: number, a: number, b: number, q: number, touch: boolean): boolean {
    const [px, py, qx, qy] = [2 * (a % w) + 1, 2 * Math.floor(a / w) + 1, 2 * (b % w) + 1, 2 * Math.floor(b / w) + 1], x = 2 * (q % w), y = 2 * Math.floor(q / w), e = touch ? 0 : 1;
    // With whole numbers, "strictly inside" is "at least one step inside".
    if (Math.max(px, qx) < x + e || Math.min(px, qx) > x + 2 - e || Math.max(py, qy) < y + e || Math.min(py, qy) > y + 2 - e) return false;
    const c = [[x, y], [x + 2, y], [x, y + 2], [x + 2, y + 2]].map(([cx, cy]) => Math.sign((qx - px) * (cy - py) - (qy - py) * (cx - px)));
    return touch ? c.includes(0) || (c.includes(1) && c.includes(-1)) : c.includes(1) && c.includes(-1);
  },
  /** Blocked by Blocking Terrain: its interior (692), or a corner that 2 squares of it share (694). */
  walled(s: State, a: number, b: number): boolean {
    const { w, h, type } = s.map, hit: number[] = [];
    for (let q = 0; q < w * h; q++) if (type[q] === 3) { if (BOOK.meets(w, a, b, q, false)) return true; if (BOOK.meets(w, a, b, q, true)) hit.push(q); }
    const [px, py, qx, qy] = [2 * (a % w) + 1, 2 * Math.floor(a / w) + 1, 2 * (b % w) + 1, 2 * Math.floor(b / w) + 1];
    const count = new Map<string, number>();
    for (const q of hit) for (const [i, j] of [[0, 0], [1, 0], [0, 1], [1, 1]]) { const cx = 2 * ((q % w) + i), cy = 2 * (Math.floor(q / w) + j); if ((qx - px) * (cy - py) === (qy - py) * (cx - px)) count.set(`${cx},${cy}`, (count.get(`${cx},${cy}`) ?? 0) + 1); }
    return [...count.values()].some((n) => n >= 2);
  },
  /** LOS and Cover of one pair (690 to 700, 795 to 806), and its distance in half inches (604). Null without LOS. */
  pair(s: State, a: number, b: number, own: number[], adjacent: boolean): { cover: boolean; dist: number } | null {
    const { w, h, type } = s.map;
    if (BOOK.walled(s, a, b)) return null;
    let cover = !adjacent && type[b] === 1;
    for (let q = 0; q < w * h; q++) if (type[q] !== 0 && !own.includes(q)) { if (type[q] === 1 && BOOK.meets(w, a, b, q, false)) return null; if (BOOK.meets(w, a, b, q, true)) cover = true; }
    const dx = Math.abs((a % w) - (b % w)), dy = Math.abs(Math.floor(a / w) - Math.floor(b / w));
    return { cover, dist: 2 * Math.max(dx, dy) + Math.min(dx, dy) };
  },
  /** 608: of the pairs that are in range and in sight, the least Cover, then the shortest range. */
  best(s: State, A: number[], B: number[], max: number): { cover: boolean; dist: number } | null {
    const w = s.map.w, adjacent = A.some((a) => B.some((b) => Math.abs((a % w) - (b % w)) <= 1 && Math.abs(Math.floor(a / w) - Math.floor(b / w)) <= 1));
    const l = A.flatMap((a) => B.map((b) => BOOK.pair(s, a, b, [...A, ...B], adjacent))).filter((p) => p !== null && p.dist <= max) as { cover: boolean; dist: number }[];
    return l.sort((p, q) => Number(p.cover) - Number(q.cover) || p.dist - q.dist)[0] ?? null;
  },
};
/** Small numbers in a fixed order, so that every run draws the same boards. */
const dice = (seed: number) => (n: number): number => { seed = (Math.imul(seed, 1103515245) + 12345) >>> 0; return (seed >>> 8) % n; };
const NAMES = ['mon.dire-wolf', 'mon.ogre', 'mon.frost-giant'];

describe('Audit of Line of Sight and areas (668 to 752)', () => {
  it('rule.2-7-1 (672): on 1,500 random boards, Medium, Large, and Huge combatants see each other as 2.6, 2.7.2, and 2.8.4 say, with range, LOS, and Cover from one pair', () => {
    const r = dice(7), wrong: string[] = [], seen = { blocked: 0, cover: 0, clear: 0 };
    for (let i = 0; i < 1500 && wrong.length < 3; i++) {
      const rows = Array.from({ length: 12 }, () => Array.from({ length: 12 }, () => '..........#ci'[r(13)]).join(''));
      const at = (sz: number): [number, number] => [r(12 - sz), r(12 - sz)], n = [r(3), r(3)], p = n.map((k) => at(k + 1));
      // Nobody stands on Blocking or Impassable Terrain. Cover Terrain may be under them.
      const grid2 = rows.map((x) => [...x]);
      p.forEach(([x, y], k) => { for (let j = 0; j <= n[k]; j++) for (let l = 0; l <= n[k]; l++) if (grid2[y + j][x + l] !== 'c') grid2[y + j][x + l] = '.'; });
      const t = T(grid2.map((x) => x.join('')), { A: { m: NAMES[n[0]] }, B: { m: NAMES[n[1]] } });
      put(put(t, 'A', ...p[0]), 'B', ...p[1]);
      const [a, b] = [t.u('A'), t.u('B')], w = t.s.map.w, A = cellsOf(w, a.sq, a.sz), B = cellsOf(w, b.sq, b.sz);
      if (A.some((q) => B.includes(q))) continue;
      const max = [6, 11, 999][r(3)], book = BOOK.best(t.s, A, B, max), v = view(t.s, a, b, max);
      seen[!book ? 'blocked' : book.cover ? 'cover' : 'clear']++;
      if (v.ok !== !!book || (book && (v.cover !== book.cover || v.dist !== book.dist))) wrong.push(JSON.stringify({ rows: grid2.map((x) => x.join('')), p, n, max, book, v }));
    }
    expect(Math.min(seen.blocked, seen.cover, seen.clear)).toBeGreaterThan(100);
    expect(wrong).toEqual([]);
  });
  it.each([['flat', '........#ci'], ['with levels, walls, pits, and stairs', '.......#ci12wh1o3/']])('rule.2-7-1 (672): LOS is mutual on 600 random boards, whatever the sizes: %s', (_, set) => {
    const r = dice(99);
    for (let i = 0; i < 600; i++) {
      const n = [r(3), r(3)], t = T(Array.from({ length: 12 }, () => Array.from({ length: 12 }, () => set[r(set.length)]).join('')), { A: { m: NAMES[n[0]] }, B: { m: NAMES[n[1]] } });
      put(put(t, 'A', r(5), r(5)), 'B', 6 + r(4), 6 + r(4));
      expect(view(t.s, t.u('A'), t.u('B')).ok).toBe(view(t.s, t.u('B'), t.u('A')).ok);
    }
  });
  it('rule.2-7 (668): a Summon and a Monster need LOS for a ranged attack as a Hero does', () => {
    // The Infernal Bolt has a range of 8" (16074). A wall stands between.
    const go = (row: string): boolean => { const t = T([row], { S: pet('infernal-imp'), W: wolf() }).start('S'), nat = t.u('S').nat.find((n) => /bolt/.test(n))!; return t.no(`nat:${nat}`, 'W') === null; };
    expect([go('S...W'), go('S.#.W')]).toEqual([true, false]);
  });
  it('rule.2-7-2 (690): a limit on LOS counts for each pair of squares: a Large target is in sight when its nearest square is within it', () => {
    // Blinded: no LOS beyond 2" (1868). The nearest square of the Ogre is 2" away on (2, 0), and 3" on (3, 0).
    const go = (x: number): boolean => { const t = put(T(['A.....'], { A: H(sword, [], { cond: { blinded: true } }), O: { m: 'mon.ogre' } }), 'O', x, 0); return view(t.s, t.u('A'), t.u('O')).ok; };
    expect([go(2), go(3)]).toEqual([true, false]);
  });
  it('rule.2-7-3 (706): on random boards, cones and lines in every direction, bursts, and Auras cover the squares that the table lists', () => {
    // 731 to 737 and 739, written again with whole numbers. (vx, vy) is the centreline, (x, y) the square, both from the origin.
    const r = dice(41), wrong: string[] = [];
    for (let i = 0; i < 300 && wrong.length < 3; i++) {
      const t = T(Array.from({ length: 12 }, () => Array.from({ length: 24 }, () => '..............#ci'[r(17)]).join('')), { A: { m: 'mon.dire-wolf' } }), s = t.s, w = s.map.w, at = t.sq(6 + r(12), 3 + r(6));
      if (s.map.type[at] === 3) continue;
      const [vx, vy] = [r(9) - 4, r(7) - 3], n = 1 + r(6), wide = 1 + r(3);
      const want = (inside: (x: number, y: number) => boolean): number[] => { const l: number[] = []; for (let q = 0; q < s.map.w * s.map.h; q++) { const x = (q % w) - (at % w), y = Math.floor(q / w) - Math.floor(at / w); if (inside(x, y) && (q === at || !BOOK.walled(s, at, q)) && s.map.type[q] !== 9) l.push(q); } return l; };
      const check = (name: string, shape: Parameters<typeof areaCells>[1], inside: (x: number, y: number) => boolean, dir?: number): void => {
        const got = areaCells(grid(s), shape, { at, ...(dir === undefined ? {} : { dir }) } as never).filter((q) => s.map.type[q] !== 3), book = want(inside).filter((q) => s.map.type[q] !== 3);
        if (JSON.stringify(got) !== JSON.stringify(book)) wrong.push(`${name} ${JSON.stringify({ n, wide, vx, vy, got, book })}`);
      };
      check('burst', { burst: n }, (x, y) => x * x + y * y <= n * n);
      check('aura', { aura: n }, (x, y) => x * x + y * y <= n * n);
      if (!vx && !vy) continue;
      const vv = vx * vx + vy * vy, along = (x: number, y: number): number => x * vx + y * vy, off = (x: number, y: number): number => Math.abs(x * vy - y * vx), dir = at + vy * w + vx;
      check('cone', { cone: n }, (x, y) => along(x, y) >= 0 && along(x, y) ** 2 <= n * n * vv && 2 * off(x, y) <= along(x, y), dir);
      check('line', { line: [n, wide] }, (x, y) => along(x, y) >= 0 && along(x, y) ** 2 <= n * n * vv && 4 * off(x, y) ** 2 <= wide * wide * vv, dir);
    }
    expect(wrong).toEqual([]);
  });
  it('rule.2-7-3 (706): an Aura covers the same squares for a rule that works in it and for an effect that is laid on it, also around a Large source beside a wall', () => {
    // 739 as the owner has it (D-24): "only if at least one source square is within the distance and has an unblocked sight line to it". The same square has to do both.
    const r = dice(5), wrong: string[] = [];
    let seen = 0;
    for (let i = 0; i < 60; i++) {
      const n = r(3), rows = Array.from({ length: 12 }, () => Array.from({ length: 24 }, () => '.........#'[r(10)])), [ax, ay] = [4 + r(4), 4 + r(4)];
      // 846: "a combatant cannot end movement overlapping it", so there is no Blocking Terrain under the source.
      for (let j = 0; j <= n; j++) for (let l = 0; l <= n; l++) rows[ay + j][ax + l] = '.';
      const t = put(T(rows.map((x) => x.join('')), { A: { m: NAMES[n] }, B: wolf() }), 'A', ax, ay), s = t.s, w = s.map.w, a = t.u('A'), src = cellsOf(w, a.sq, a.sz), laid = new Set(areaCells(grid(s), { aura: 3 }, { at: a.sq, self: { sq: a.sq, sz: a.sz } } as never));
      for (let q = 0; q < w * s.map.h; q++) {
        if (src.includes(q) || s.map.type[q] === 3) continue;
        const [x, y] = [q % w, Math.floor(q / w)], near = src.filter((p) => ((p % w) - x) ** 2 + (Math.floor(p / w) - y) ** 2 <= 9);
        if (!near.length) continue;
        const open = near.some((p) => !BOOK.walled(s, p, q)), rule = auraReaches(s, a, { ...t.u('B'), sq: q, at: 'in' }, 3);
        seen++;
        if (laid.has(q) !== open || rule !== open) wrong.push(JSON.stringify({ size: n + 1, at: xy(t, 'A'), square: [x, y], open, laid: laid.has(q), rule }));
      }
    }
    expect(seen).toBeGreaterThan(1000);
    expect(wrong.slice(0, 3)).toEqual([]);
  });
  it('rule.2-7-3 (706): a line that lists a width and no length is as long as the Range of its effect, and longer with a bonus to the Range', () => {
    // 718. Range 5": columns 1 to 5. With +2" also columns 6 and 7. The user is not affected.
    const go = (rules: string[]): number[] => { const t = T(['A...X.WZ'], { A: H([], rules), X: wolf(), W: wolf(), Z: wolf() }).start('A').free().act(ab('beam'), { at: [0, 0], dir: 1 }); return ['X', 'W', 'Z'].map((n) => Number(t.u(n).hp < 15)); };
    expect(go([])).toEqual([1, 0, 0]);
    expect(go(['range2'])).toEqual([1, 1, 1]);
  });
  it('rule.2-7-3 (706): an Aura includes its own source: an effect on every combatant in it affects the one in the middle', () => {
    // 735: "Include every source square." The Wolf 2 columns and 1 row away is 2.24" from the Hero in a straight line, outside of 2".
    const t = T(['A.W.', '..X.'], { A: H([]), W: wolf(), X: wolf() }).start('A').free().act(ab('aura2'));
    expect([t.u('A').hp < 20, t.u('W').hp < 15, t.u('X').hp < 15]).toEqual([true, true, false]);
  });
  it('rule.2-7-3 (706): a Huge combatant with one square in the area is affected, once, and by the one roll that everybody shares', () => {
    // The burst of 2" on (4, 0) reaches (6, 0), the first square of a rival Treant (12 HP), and the Goblin beside the centre. Fire ignores AV.
    const t = put(T(['A..G....'], { A: H([]), G: gob({ hp: 20 }), X: pet('treant', { side: 1 }) }), 'X', 6, 0).start('A').dice([8, 5]).act(ab('burst2'), { at: [4, 0] });
    expect([t.left, t.u('G').hp, t.u('X').hp]).toEqual([0, 15, 7]);
  });
});

/* ---------------------------------------------- the closing audit: 447 to 752 */

describe('Closing audit of core terms, same-named effects, and rolls (447 to 543)', () => {
  /** A lever that anybody beside it can pull, on square (x, y). */
  const lever = (t: Table, x: number, y: number): Table => t.set((s) => { s.objs.push({ id: s.nextId++, kind: 'marker', key: 'audit.lever', name: 'Audit Lever', sq: t.sq(x, y), held: -1, acts: [`${F}lever#act.pull`] } as never); });
  const pull = (t: Table): boolean => { const b = `interact:${t.s.objs.at(-1)!.id}:${F}lever#act.pull`; return legal.actions(t.s, t.s.ask!.u).some((a) => a.id === b && !a.no); };
  it('rule.2-1 (447): a marker is adjacent up to 1" of height away, and not 2" above', () => {
    // 469: "horizontal distance and vertical separation [...] each 1" or less", for a marker as for a combatant.
    const go = (row: string): boolean => pull(lever(T([row], { A: H() }), 1, 0).start('A'));
    expect([go('A.'), go('A1'), go('A2')]).toEqual([true, true, false]);
  });
  it('rule.2-1 (447): a combatant who grows is adjacent to what touches the new footprint, by its corner too', () => {
    // 471: the space is the footprint. From (0, 0) the lever on (2, 2) is 2 squares away, and from (0, 0) to (1, 1) it is one diagonal square away.
    const t = lever(T(['A....', '.....', '.....'], { A: H([]) }), 2, 2).start('A');
    expect(pull(t)).toBe(false);
    t.act(ab('grow'));
    expect([xy(t, 'A'), t.u('A').sz, pull(t)]).toEqual([[0, 0], 2, true]);
  });
  it('rule.2-1 (447): an Invisible enemy in LOS is not visible either: nobody shoots at it from afar, and a Monster does not choose it', () => {
    // 479: "no other rule prevents you from seeing it". 7665: "not chosen as a Primary Target". The Wolf goes to the Hero 7" away, past the nearer one.
    const t = T(['A...W'], { A: H(bow), W: wolf({ cond: { invisible: true } }) }).start('A');
    expect([view(t.s, t.u('A'), t.u('W')).ok, t.no('attack:0', 'W') === null]).toEqual([true, false]);
    const m = T(['W......A', '........', '........', '...B....'], { W: wolf(), A: H([]), B: H([], [], { cond: { invisible: true } }) }).free().start('W');
    expect(m.evs('attack').map((e) => e.tg)).toEqual([[m.id('A')]]);
  });
  it('rule.2-1 (447): "each ally within 5"" holds a Knocked Out ally, a Hireling, and a Summon, and not the user, a rival, or a Monster', () => {
    // 461 with 1791: a Knocked Out Hero is a combatant of that side still, and HP bring them back.
    const t = T(['A.B.C.D', 'E.F....'], { A: H([], [], { hp: 9 }), B: H(), C: { hire: 'hire.sellsword', hp: 1 }, D: pet('dire-wolf', { hp: 1 }), E: rival([], [], { hp: 9 }), F: wolf({ hp: 9 }) }).set((s) => { s.units[1].hp = 0; }).start('A').free();
    // D stands 6" away, one more than 5". Moved to 5" it counts.
    put(t, 'D', 5, 0).act(ab('bless'));
    expect(['A', 'B', 'C', 'D', 'E', 'F'].map((n) => t.u(n).hp)).toEqual([9, 4, 5, 5, 9, 9]);
  });
  it('rule.2-1-2 (500): "on the same item": one effect on two weapons works on each, and twice on one weapon it counts once', () => {
    // Beside the dice, against AV 1: the Dagger adds DEX 2 (Finesse, 3645), and the Shortsword STR 3. The edge adds 2.
    const two = [{ e: 'wpn.dagger', q: 1 }, { e: 'wpn.shortsword', q: 1 }];
    const hit = (edges: number[], at: number): number => {
      const t = T(['AW'], { A: H(two as never, [], { ap: 9 }), W: wolf({ hp: 40 }) }).start('A');
      for (const i of edges) t.act(ab('edge'), { o: [i] });
      t.free().act(`attack:${at}`, 'W');
      const e = lastRoll(t);
      return 40 - t.u('W').hp - (e.dice as { r: number }[]).reduce((n, d) => n + d.r, 0);
    };
    expect([hit([], 0), hit([0], 0), hit([1], 0), hit([0, 0], 0), hit([0, 1], 0), hit([0, 1], 1)]).toEqual([1, 3, 1, 3, 3, 4]);
  });
  it('rule.2-1-2 (500): of two same-named Auras that do something each round, the weaker one goes on when the holder of the stronger falls', () => {
    // 3 HP in the first round, then 2.
    const t = T(['A.W', '..X'], { A: H(), W: wolf({ rules: [`${F}storm`] }), X: wolf({ rules: [`${F}storm3`] }) }).round();
    expect(t.u('A').hp).toBe(17);
    expect(t.set((s) => { s.units[2].hp = 0; s.units[2].at = 'dead'; }).round().u('A').hp).toBe(15);
  });
  it('rule.2-1-2 (500): two same-named difficult areas on one square cost what one of them costs', () => {
    // A square of Difficult Terrain costs 2" (18071). The mud on (1, 0), (0, 1), (1, 1), (2, 1), and (1, 2): (4, 0) costs 1" more than its 4", and (5, 0) is out of reach.
    const go = (n: number, x: number): boolean => { const t = T(['A......'], { A: H() }).start('A'); for (let i = 0; i < n; i++) t.act(ab('mud'), { at: [1, 1] }); try { t.move(x, 0); return true; } catch { return false; } };
    expect([go(0, 5), go(1, 4), go(1, 5), go(2, 4), go(2, 5)]).toEqual([true, true, false, true, false]);
  });
  const swing = (rules: string[], ...d: [number, number][]): Table => { const t = T(['AW..'], { A: H(sword, rules), W: wolf() }).start('A').dice(...d).act('attack:0', 'W'); expect(t.left).toBe(0); return t; };
  it('rule.2-4 (533): with two equal highest or lowest dice only one of them is ignored', () => {
    // Disadvantage with 10 and 10 keeps one 10, which is a Critical Hit: 10, one explosion (4), + 3 - 1 = 16, and the Wolf has 15.
    expect(swing(['dis'], [10, 10], [10, 10], [10, 4]).u('W').hp).toBe(0);
    // Disadvantage with 1 and 1 keeps a 1: a Total Miss. 5 and 5: 5 + 3 - 1 = 7 with either.
    expect(swing(['dis'], [10, 1], [10, 1]).u('W').hp).toBe(15);
    expect([swing(['adv'], [10, 5], [10, 5]).u('W').hp, swing(['dis'], [10, 5], [10, 5]).u('W').hp]).toEqual([8, 8]);
  });
  it('rule.2-4 (533): the dice of a Monster and of a Summon are doubled in the same way: Advantage on 1d8 + 2 keeps the higher d8', () => {
    // The Bite of the Dire Wolf (7932) at a Prone Hero (553) without armour: 3 and 6, so 6 + 2 = 8. Against one who is not Prone, 3 + 2 = 5.
    const go = (prone: boolean, ...d: [number, number][]): number => { const t = T(['AW..'], { A: H([], [], { ...(prone ? { cond: { prone: true } } : {}) }), W: wolf() }).start('A').dice(...d).act(ab('sic'), 'W', 'A'); expect(t.left).toBe(0); return t.u('A').hp; };
    expect([go(true, [8, 3], [8, 6]), go(false, [8, 3])]).toEqual([12, 15]);
  });
});

describe('Closing audit of Summon limits (578 to 592)', () => {
  const inPlay = (t: Table, side: number): number => t.s.units.filter((u) => u.kind === 'summon' && u.at === 'in' && u.side === side).length;
  it("rule.2-5-1 (578): each party has its own limit of 2: with 2 in play on each side, a third for one party costs that party's own choice", () => {
    const t = T(['A......', 'S.Z....', 'B......', 'X.Y....'], { A: H(), S: pet('sprite'), Z: pet('sprite'), B: rival(), X: pet('sprite', { side: 1 }), Y: pet('sprite', { side: 1 }) }).start('B').act(ab('wolf'));
    const q = t.asked.filter((x) => x.ent === 'rule.2-5-1');
    expect(q.map((x) => [x.side, x.options.length])).toEqual([[1, 3]]);
    expect([inPlay(t, 0), inPlay(t, 1)]).toEqual([2, 2]);
  });
  it('rule.2-5-1 (578): a Summon whose HP reach 0 makes room for another, and nobody is asked', () => {
    const t = T(['A......', 'S.Z....', '.W.....'], { A: H(), S: pet('sprite', { hp: 1 }), Z: pet('sprite'), W: wolf() }).start('A').free().act(ab('sic'), 'W', 'S');
    // The Bite is 1d8 + 2, and a Sprite with 1 HP falls unless it is a Total Miss.
    expect([t.u('S').hp, t.u('S').at === 'in']).toEqual([0, false]);
    t.act(ab('wolf'));
    expect([t.asked.filter((x) => x.ent === 'rule.2-5-1').length, inPlay(t, 0)]).toEqual([0, 2]);
  });
  it('rule.2-5-1 (578): a rule that explicitly says so lets a Summon Interact', () => {
    // 590: "Unless a rule explicitly says otherwise".
    const go = (rules: string[]): boolean => { const t = T(['S...', 'A...'], { S: pet('dire-wolf', { rules: rules.map((r) => F + r) }), A: H() }).set((s) => { s.objs.push({ id: s.nextId++, kind: 'marker', key: 'audit.lever', name: 'Audit Lever', sq: 1, held: -1, acts: [`${F}lever#act.pull`] } as never); }).start('S'); const b = `interact:${t.s.objs[0].id}:${F}lever#act.pull`; return legal.actions(t.s, t.id('S')).some((a) => a.id === b && !a.no); };
    expect([go([]), go(['hands'])]).toEqual([false, true]);
  });
  it('rule.2-5-1 (578): a Summon on an exit has none, where the Hero of the same party who carries the Satchel leaves the battlefield', () => {
    // 590: it "cannot satisfy extraction requirements". D-1097 (owner): in the first lesson only the bearer of the Satchel may leave, so a Hero without it has no exit either.
    const go = (who?: 'A' | 'S'): boolean[] => { const t = T(['AS..', '....'], { A: H(), S: pet('dire-wolf') }).set((s) => { s.opts.scenario = 'scn.learn-1'; s.map.zones.x = [0, 1]; if (who) { const u = s.units.find((x) => x.name === who)!; s.objs.push({ id: s.nextId++, kind: 'objective', key: 'sat', name: 'Dispatch Satchel', sq: -1, held: u.id } as never); u.carry = [s.objs.length - 1]; } }).start('A'); return [EXITS.of(t.s, t.u('A')) !== null, EXITS.of(t.s, t.u('S')) !== null]; };
    expect([go(), go('A'), go('S')]).toEqual([[false, false], [true, false], [false, false]]);
  });
});

describe('Closing audit of size, movement, and areas (596 to 752)', () => {
  it('rule.2-6 (596): Darkvision within 12" goes by the closest square of the target, and Darkness beyond it gives Cover', () => {
    // 2195: "against a combatant [...] within 12" of this Hero", and 608: for that distance, the closest occupied squares. The Ogre fills two columns.
    const go = (x: number): boolean => { const t = zone(put(T(['A'], { A: H(bow, ['eyes']), O: { m: 'mon.ogre' } }), 'O', x, 0), '', [[12, 0], [12, 1], [13, 0], [13, 1], [14, 0], [14, 1]], { dark: 'normal' }); return view(t.s, t.u('A'), t.u('O')).cover; };
    expect([go(12), go(13)]).toEqual([false, true]);
  });
  it('rule.2-6.size-and-footprints (618): a Huge combatant without Reach attacks what is adjacent to its footprint, and nothing 2 squares away', () => {
    // The Treant on (0, 0) to (2, 2). The Wolf on (3, 3) touches its corner, on (4, 1) it does not.
    const go = (x: number, y: number): boolean => { const t = put(put(T(['.'], { S: pet('treant'), W: wolf() }), 'S', 0, 0), 'W', x, y).start('S'); return t.no(`nat:${t.u('S').nat[0]}`, 'W') === null; };
    expect([go(3, 3), go(4, 1), go(1, 4)]).toEqual([true, false, false]);
  });
  it('rule.2-6.size-and-footprints (618): every Monster and Summon stands on the footprint of the Size that the rulebook prints for them', () => {
    // Read here from the source: the column Sz of the table under a Monster's heading, and "**Sz H**" or "**Sz:** S" in the lines of a Summon.
    // The generated data now carries RC531 line numbers, so the text is read from RC531 (RC531 audit, job 08).
    const text = readFileSync(join(import.meta.dirname, '../../../source/Heraldry_RC531.md'), 'utf8').split('\n'), wrong: string[] = [], seen: Record<string, number> = {};
    const check = (id: string, letter: string): void => { const p = D.profile(id), n = 'SMLH'.indexOf(letter); seen[letter] = (seen[letter] ?? 0) + 1; if (p.sz !== n || cellsOf(24, 0, p.sz).length !== [1, 1, 4, 9][n]) wrong.push(`${id} ${letter}`); };
    for (const m of generated('monsters.json') as { id: string; lines: [number, number] }[]) {
      const from = text.slice(m.lines[0] - 1, m.lines[1]), h = from.findIndex((l) => /^\|.*\| Sz \|/.test(l));
      if (h >= 0) check(m.id, from[h + 2].split('|').map((x) => x.trim())[from[h].split('|').map((x) => x.trim()).indexOf('Sz')]);
    }
    for (const m of generated('summons.json') as { id: string; lines: [number, number] }[]) { const l = text.slice(m.lines[0] - 1, m.lines[1]).find((x) => /\*\*Sz(?: [SMLH]\*\*|:\*\* [SMLH]$)/.test(x)); if (l) check(m.id, /\*\*Sz(?: |:\*\* )([SMLH])/.exec(l)![1]); }
    expect(wrong).toEqual([]);
    expect(Object.values(seen).reduce((a, b) => a + b, 0)).toBe(135 + 12);
    expect(Object.keys(seen).sort()).toEqual(['H', 'L', 'M', 'S']);
  });
  it('rule.2-6.changing-size (633): from Large to Huge four footprints are equally near, and the controller chooses among those that fit', () => {
    // The Hero on (4, 4) becomes Large on (4, 4) to (5, 5). The centre of a Huge footprint is half a square off on each axis: corners (3, 3), (4, 3), (3, 4), and (4, 4).
    const go = (wall: boolean): number[] => {
      const t = T(['', '', '', wall ? '...#' : '', '....A'], { A: H([]) }).start('A').say(`${4 * 24 + 4}`).act(ab('grow'));
      expect([xy(t, 'A'), t.u('A').sz]).toEqual([[4, 4], 2]);
      t.stop = true;
      return t.act(ab('swell')).ask!.options.map((o) => o.sq!).sort((a, b) => a - b);
    };
    const at = (x: number, y: number): number => y * 24 + x;
    expect(go(false)).toEqual([at(3, 3), at(4, 3), at(3, 4), at(4, 4)]);
    // A wall on (3, 3) is in one of the four.
    expect(go(true)).toEqual([at(4, 3), at(3, 4), at(4, 4)]);
  });
  it('rule.2-6.changing-size (633): when one of two growths ends, the other stays, and the new footprint is one of the nearest to the old centre', () => {
    const t = T(['', '', '', '', '....A'], { A: H([]) }).start('A').act(ab('grow')).act(ab('swell'));
    expect(t.u('A').sz).toBe(3);
    const [x, y] = xy(t, 'A');
    t.end().round();
    // "Audit Growth" ends with the round. Huge on (x, y): its centre is that of the square (x + 1, y + 1), and the Large footprints that hold it are the nearest.
    expect(t.u('A').sz).toBe(2);
    expect([[x, y], [x + 1, y], [x, y + 1], [x + 1, y + 1]]).toContainEqual(xy(t, 'A'));
    expect(invariants(t.s)).toEqual([]);
  });
  it('rule.2-6.changing-size (633): two growths of one name are one effect, so a second one changes nothing', () => {
    // 500.
    const t = T(['', '', '', '', '....A'], { A: H([]) }).start('A').act(ab('grow')).act(ab('grow'));
    expect(t.u('A').sz).toBe(2);
    expect(t.end().round().u('A').sz).toBe(1);
  });
  it('rule.2-6.changing-size (633): on 150 random boards, a Hero who grows twice stands on one of the nearest free footprints, or does not grow, and shrinks back inside them', () => {
    // Worked out here from the text: doubled coordinates, so that the centre of a footprint of n squares from x is 2x + n. The map edge, walls, Impassable Terrain, and other combatants rule a footprint out.
    const r = dice(23), seen = { no: 0, some: 0, all: 0 };
    for (let i = 0; i < 150; i++) {
      const rows = Array.from({ length: 12 }, () => Array.from({ length: 24 }, () => '..............#i'[r(16)])), [ax, ay] = [r(12), r(12)], [wx, wy] = [r(12), r(12)];
      if (ax === wx && ay === wy) continue;
      rows[ay][ax] = rows[wy][wx] = '.';
      const t = put(put(T(rows.map((x) => x.join('')), { A: H([]), W: wolf() }), 'A', ax, ay), 'W', wx, wy).start('A').free();
      const step = (n: number, m: number, press: () => void): void => {
        const [x, y] = xy(t, 'A'), all: { x: number; y: number; d: number }[] = [];
        for (let b = -3; b < 13; b++) for (let a = -3; a < 25; a++) all.push({ x: a, y: b, d: (2 * a + m - 2 * x - n) ** 2 + (2 * b + m - 2 * y - n) ** 2 });
        const near = all.filter((p) => p.d === Math.min(...all.map((q) => q.d))), free = near.filter((p) => { for (let b = p.y; b < p.y + m; b++) for (let a = p.x; a < p.x + m; a++) if (a < 0 || b < 0 || a >= 24 || b >= 12 || rows[b][a] !== '.' || (a === wx && b === wy)) return false; return true; });
        press();
        const now = xy(t, 'A');
        seen[!free.length ? 'no' : free.length < near.length ? 'some' : 'all']++;
        if (!free.length) expect([now, t.u('A').sz]).toEqual([[x, y], n === 1 ? 1 : 2]);
        else { expect(t.u('A').sz).toBe(m === 2 ? 2 : 3); expect(free.map((p) => [p.x, p.y])).toContainEqual(now); }
        expect([xy(t, 'W'), invariants(t.s)]).toEqual([[wx, wy], []]);
      };
      step(1, 2, () => { t.act(ab('grow')); });
      if (t.u('A').sz === 2) step(2, 3, () => { t.act(ab('swell')); });
      const was = xy(t, 'A'), n = [1, 1, 2, 3][t.u('A').sz], back = n === 3 ? 2 : 1;
      t.end().round();
      // "Audit Growth" is over. What is left is inside the space that the Hero had.
      const [x, y] = xy(t, 'A');
      expect(t.u('A').sz).toBe(back);
      expect(x >= was[0] && y >= was[1] && x + back <= was[0] + n && y + back <= was[1] + n).toBe(true);
    }
    expect(Math.min(seen.no, seen.some, seen.all)).toBeGreaterThan(5);
  });
  /** A walks along row 0 and leaves the reach of B, on (1, 1), after column 2. B's Reflex Attack hits. */
  const run = (mine: string[], rules: string[], to: number, spd: number): Table => T(['A.........', '.B........'], { A: H(sword, mine, { spd, hp: 60 }), B: rival(sword, rules) }).start('A').say('react.reflex').free().move(to, 0);
  it('rule.2-6-1 (637): a Reaction that closes the way ends the movement at the point of the trigger, and no AP comes back', () => {
    // 650: the free squares within 3" of B become Impassable Terrain, column 3 of row 0 among them (2.5" away).
    const t = run([], ['bar'], 8, 8);
    expect([t.evs('attack').length, xy(t, 'A'), t.u('A').ap]).toEqual([1, [2, 0], 2]);
  });
  it('rule.2-6-1 (637): a bonus to Speed that the damage of a Reaction ends no longer carries the mover', () => {
    // 650 and 1313. Speed 4" and 4" more: column 8 is in reach until the hit ends the haste. 2" are gone, and column 8 is beyond 4". Column 4 is not.
    expect(xy(run(['haste'], [], 8, 4), 'A')).toEqual([2, 0]);
    expect(xy(run(['haste'], [], 4, 4), 'A')).toEqual([4, 0]);
  });
  it('rule.2-6-1 (637): an effect of the ground that halves the Speed ends the movement on the square where it happens', () => {
    // "After each Reaction or other effect that interrupts movement". Speed 8" becomes 4" (1980) on column 3.
    const go = (x: number): [number, number] => xy(zone(T(['A.........'], { A: H([], [], { spd: 8 }) }), 'mire', [[3, 0], [3, 1], [3, 2], [3, 3], [3, 4], [3, 5], [3, 6]]).start('A').free().move(x, 0), 'A');
    expect([go(8), go(4)]).toEqual([[3, 0], [4, 0]]);
  });
  it('rule.2-6-1 (637): the normal movement of a Monster goes by the same rule: ground that halves its Speed stops it there, and it does not reach its target', () => {
    // The Wolf has Speed 8" (7936), and A is on (9, 0), with walls under the row. Slowed on column 4, it has a Speed of 4" (1980), and all of it is gone (650).
    const go = (mire: boolean): [number, number][] => { const t = T(['W........A', '##########'], { A: H([]), W: wolf() }); if (mire) zone(t, 'mire', [[4, 0]]); t.free().start('W'); return [xy(t, 'W'), [t.evs('attack').length, t.u('W').cond.length]]; };
    expect(go(false)).toEqual([[8, 0], [1, 0]]);
    expect(go(true)[0]).toEqual([4, 0]);
    expect(go(true)[1][0]).toBe(0);
  });
  it('rule.2-7-3 (706): a line and a cone of a Large combatant that cross its own space leave it out', () => {
    // 714: "does not affect the combatant it originates from". The Djinn on (0, 0) to (1, 1), from its square (0, 0) to the right: 4" reaches column 4.
    for (const what of ['ray', 'fan']) {
      const t = put(put(put(T(['.'], { S: pet('void-djinn', { rules: [`${F}kit`] }), W: wolf(), X: wolf(), A: H() }), 'S', 0, 0), 'W', 4, 0), 'X', 5, 0);
      put(t, 'A', 20, 10).start('S').free().act(ab(what), { at: [0, 0], dir: 1 });
      expect([what, t.u('S').hp === t.u('S').hpMax, t.u('W').hp < 15, t.u('X').hp]).toEqual([what, true, true, 15]);
    }
  });
  it('rule.2-7-3 (706): from another square of a Large source the same line reaches one square further', () => {
    // 726: "choose one legal occupied square". From (1, 0) the 4" end on column 5.
    const t = put(put(T(['.'], { S: pet('void-djinn', { rules: [`${F}kit`] }), X: wolf(), A: H() }), 'S', 0, 0), 'X', 5, 0);
    put(t, 'A', 20, 10).start('S').free();
    expect(t.no(ab('ray'), { at: [2, 0], dir: 3 })).not.toBeNull();
    expect(t.act(ab('ray'), { at: [1, 0], dir: 2 }).u('X').hp).toBeLessThan(15);
  });
});

/* ------------------------------------------------------- 1.5.1 (425 to 433) */

describe('Audit of the goal of a campaign and the three Fates (425 to 433)', () => {
  const was = { j: { ...JOURNEYS }, p: { ...PERKS } }, comps: string[] = [];
  // What a Journey or a Component does by itself belongs to its own entry: here each of them does nothing if nobody has written it yet.
  beforeAll(async () => {
    const db = await ready();
    expect(openCampaign(db)).toEqual([]);
    comps.push(...db.components.all.map((x) => x.id));
    for (const x of db.journeys.all) JOURNEYS[x.id] ??= [];
    for (const x of [...db.components.all, ...db.veterans.all]) PERKS[x.id] ??= {};
  });
  afterAll(() => { for (const [o, w] of [[JOURNEYS, was.j], [PERKS, was.p]] as [Record<string, unknown>, Record<string, unknown>][]) { for (const k in o) delete o[k]; Object.assign(o, w); } });
  const fates = (t: Camp): (string | undefined)[] => t.c.log.filter((e) => e.k === 'fate').map((e) => e.hero);
  /** After a Town Phase of both parties, with these Components for the first of them, and what its player does in Town. */
  const rivals = (mine: string[], theirs: string[], lvl = [1, 1, 1, 1], f: (c: Campaign) => void = () => {}, ...say: Parameters<Camp['say']>): Camp => Camp.at('rival', lvl, (c) => { c.parties[0].comps = mine; c.parties[1].comps = theirs; f(c); }).to('town.act', 0).say(...say, 'end').to('town.act', 1).say('end');
  it('rule.1-5-1 (425): five different Components bring Triumph to a party in a competitive campaign, and four with one of them twice do not', () => {
    // 427: "completes any 5 different Stronghold Components".
    expect(rivals(comps.slice(0, 4), []).c.over).toBeNull();
    expect(rivals([...comps.slice(0, 4), comps[0]], []).c.over).toBeNull();
    // Any five: the last five of the list as well as the first.
    expect(rivals(comps.slice(0, 5), comps.slice(0, 4)).c.over).toMatchObject({ winners: [0] });
    expect(rivals(comps.slice(0, 4), comps.slice(-5)).c.over).toMatchObject({ winners: [1] });
  });
  it('rule.1-5-1 (425): in a solo campaign the Components alone are no Triumph', () => {
    // 427: there it takes the Triumph Finale.
    const t = Camp.at('solo', [1, 1, 1], (c) => { c.parties[0].comps = comps.slice(0, 6); }).to('town.act').say('end');
    expect([t.c.over, t.c.n]).toEqual([null, 2]);
  });
  it('rule.1-5-1 (425): a solo party that wins the Triumph Finale achieves Triumph, one that loses it does not, and only living Heroes of the Roster share in it', () => {
    // 427 and 433. The Finale itself, with its rolled objective and extraction, is 11.5.4: here only what follows from its result.
    const go = (winner: 0 | -1): Camp => Camp.at('solo', [9, 9, 9], (c) => { c.parties[0].comps = comps.slice(0, 5); }).go('h1', 'h2', 'h3').to('battle').set((c) => { c.adv!.finale = {}; }).win((u) => { u('h2').at = 'dead'; }, { winner });
    expect([go(0).c.over!.winners, fates(go(0))]).toEqual([[0], ['h1', 'h3']]);
    expect([go(-1).c.over!.winners, fates(go(-1))]).toEqual([[], []]);
  });
  it('rule.1-5-1 (427): the Finale that the campaign rolled, played: neither the objective alone nor the way out alone is Triumph, and both together are', () => {
    // 427: "completes the rolled objective and extraction requirement". The Arcane Anchors (15885): two Pillars for two Heroes, then the Boss, and
    // then half the party, one Hero, leaves by the North edge. Nobody leaves before that (14820, R-58).
    const t = Camp.at('solo', [9, 9], (c) => { c.parties[0].comps = comps.slice(0, 5); }).go('h1', 'h2').say('yes')
      .dice([20, 3, 'Triumph Boss'], [10, 1, 'Triumph Objective']).say('greenmark', 'scn.greenmark-1').to('battle');
    const b = battleOf(t.c);
    expect([t.left, b.opts.scenario]).toEqual([0, 'tobj.the-arcane-anchors']);
    let r = newGame(b.opts, b.setup);
    for (let i = 0; i < 400 && r.state.ask && !(r.state.phase === 'party' && r.state.round === 1); i++) {
      const q = r.state.ask, e = q.options.find((x) => x.id === 'edgeS');
      r = step(r.state, e ? { n: q.n, pick: [e.id] } : legal.fallback(r.state, q)!);
    }
    const s = r.state, W = s.map.w, id = (k: string): number => s.units.find((u) => u.key === `hero:${k}`)!.id;
    s.stack = [{ op: 'test:idle', step: 0, v: {} }] as never; s.ask = null; s.active = -1;
    for (const u of s.units) { u.acting = false; u.ap = u.apMax; if (u.side === 2 && !u.mon?.boss && u.kind !== 'thing' && u.at === 'in') u.at = 'gone'; }
    run(new G(s));
    const start = (): Table => { const x = new Table(structuredClone(s), { A: id('h1'), B: id('h2') }); x.ev = []; x.last = []; return x; };
    const north = s.map.type.findIndex((ty, q) => q < W && ty === 0 && q > 2);
    const leave = (x: Table, who: string): void => { x.set((y) => { stand(y, y.units[x.id(who)], north); }); x.start(who).act('leave', [north % W, 0]); };
    let made = 0;
    const slay = (x: Table, u: number): void => {
      const ent = `${F}finale${made++}`;
      C.addProg(`${ent}#do`, ent, [{ op: 'damage', to: 't0', roll: '9', type: 'fire', noDodge: true }] as Op[]);
      x.set((y) => { y.units[u].hp = 1; y.units[u].thp = 0; });
      x.run((g) => g.push('prog', { c: ctx({ self: x.id('A'), tgt: u, by: x.id('A'), own: x.id('A'), ent, sel: [{ u: [u] }] as never }), ps: [{ p: `${ent}#do`, i: 0 }] }));
    };
    const bodies = s.objs.filter((o) => o.kind === 'pillar').map((o) => o.body![0]), boss = s.units.find((u) => u.mon?.boss)!.id;
    expect(bodies).toHaveLength(2);
    const back = (x: Table): Camp => { const c = new Camp(structuredClone(t.c)); return c.took(report(c.c, x.s)); };
    // The way out alone: it is not open before the objective is done (14820, R-58), and to give up is no Triumph.
    const fled = start(); expect(() => leave(fled, 'A')).toThrow();
    fled.s = start().s; fled.s = concede(fled.s, 0).state;
    expect([fled.s.over?.winner, back(fled).c.over!.winners, fates(back(fled))]).toEqual([-1, [], []]);
    // The objective alone, and then a concession.
    const done = start(); for (const u of [...bodies, boss]) slay(done, u);
    expect([done.s.units[boss].hp, done.s.over]).toEqual([0, null]);
    done.s = concede(done.s, 0).state;
    expect([done.s.over?.winner, back(done).c.over!.winners]).toEqual([-1, []]);
    // Both.
    const won = start(); for (const u of [...bodies, boss]) slay(won, u);
    leave(won, 'A');
    expect([won.s.over?.winner, back(won).c.over!.winners, fates(back(won))]).toEqual([0, [0], ['h1', 'h2']]);
  });
  it('rule.1-5-1 (425): a dead Hero can come back until the next adventure begins, and is then gone for good', () => {
    // 431. The Roster of three loses one. In Town the record still stands, after it nothing brings the Hero back.
    const town = Camp.at('solo', [1, 1, 1]).go('h1', 'h2', 'h3').to('battle').win((u) => { u('h3').at = 'dead'; u('h3').wounds = 3; }).to('town.act');
    expect(town.p().heroes.map((m) => m.hero.id)).toEqual(['h1', 'h2']);
    const back = new Camp(town.c).run((k) => { expect(k.raiseNo(0, 'h3')).toBeNull(); k.raise(0, 'h3', 'rule.11-1-5.die'); }).say('end');
    expect([back.c.n, back.p().heroes.map((m) => m.hero.id)]).toEqual([2, ['h1', 'h2', 'h3']]);
    const gone = new Camp(town.c).say('end');
    expect([gone.c.n, gone.p().heroes.map((m) => m.hero.id)]).toEqual([2, ['h1', 'h2']]);
    gone.run((k) => { expect(k.raiseNo(0, 'h3')).toMatch(/no death record/); });
  });
  it('rule.1-5-1 (425): retiring is for the Town Phase: the Hero leaves for good, the items go to Storage, the payout to the Treasury, and only Level 10 makes a Legendary Veteran', () => {
    // 432, with the payouts of 15191: 216c at Level 10, and 176c at Level 9.
    const at = (lvl: number): Camp => Camp.at('solo', [lvl, 1, 1], (c) => { c.parties[0].heroes[0].hero.items = [{ e: 'wpn.longsword', q: 1, slot: 'main' }, { e: 'pot.t1.acid', q: 2 }]; });
    const order = { order: 'retire', hero: 'h1' } as const;
    expect(campCheck(at(10).to('battle').c, order as never)).not.toBeNull();
    const go = (lvl: number): Camp => { const t = at(lvl).to('town.act'), had = t.p().coins; t.say(order as never); expect(t.p().coins - had).toBe(lvl === 10 ? 216 : 176); return t; };
    const old = go(10), young = go(9);
    expect(old.p().storage.map((x) => [x.e, x.q])).toEqual([['wpn.longsword', 1], ['pot.t1.acid', 2]]);
    expect([old.p().vets.map((v) => v.id), young.p().vets]).toEqual([['h1'], []]);
    // Nobody fields them again.
    for (const t of [old, young]) { t.say('end'); expect(t.p().heroes.map((m) => m.hero.id)).toEqual(['h2', 'h3']); expect(t.p().active).not.toContain('h1'); }
  });
  it('rule.1-5-1 (425): the Bench shares in Triumph, and a Hero who retired or died in the same round of the campaign does not', () => {
    // 433: "A Hero who remains on the Roster when their party achieves Triumph". Six Heroes: h5 and h6 stay at home, h2 retires, and h3 falls in the battle.
    const t = Camp.at('rival', [1, 1, 1, 1, 1, 1], (c) => { c.parties[0].comps = comps.slice(0, 5); }).to('party', 0).say(['h1', 'h2', 'h3', 'h4']).to('battle').win((u) => { u('h3').at = 'dead'; u('h3').wounds = 3; }).to('town.act', 0).say({ order: 'retire', hero: 'h2' } as never, 'end').to('town.act', 1).say('end');
    expect(t.c.over).toMatchObject({ winners: [0] });
    expect(fates(t)).toEqual(['h1', 'h4', 'h5', 'h6']);
  });
});
