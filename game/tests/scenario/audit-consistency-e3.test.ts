// The audit of consistency-d3: the markers of traps as hazards (1405, 7698, R-331), and the traps themselves. Every expected result comes from the text.
import { beforeAll, describe, expect, it } from 'vitest';
import { load, scene, type Scene } from './kit.ts';
import { ready } from '../kit.ts';
import { jumpFail } from '../../src/engine/path.ts';
import { moverOf } from '../../src/engine/move.ts';
import { placeAt } from '../../src/engine/place.ts';
import { grid } from '../../src/engine/geom.ts';
import { G2, occFor } from '../../src/engine/space.ts';

beforeAll(async () => { await load(); await ready('monsters-basic'); });
const bare = { A1: { items: [], talents: [] }, A2: { items: [], talents: [] } };
const sit = (t: Scene, q: number, id = t.id('A1')): Scene => t.set((s) => { Object.assign(s.units[id], { sq: q, at: 'in', z: grid(s).elev[q] }); });
/** One marker alone on a flat board, at the square that is returned, and everybody far away from it. */
const trap = (id: string, key: string, mode: 'pve' | 'pvpve' = 'pve'): [Scene, number, number] => {
  const sec = id.startsWith('sec'), t = scene(sec ? `scn.${id.split('.')[1]}-1` : id, { size: 2, lvl: 1, mode, sec: sec ? id : 'none', rec: bare }).clear(true) as Scene, w = t.s.map.w, q = 18 * w + 18, o = t.obj(key);
  t.set((s) => { s.map = { ...s.map, type: s.map.type.map(() => 0), tags: s.map.tags.map(() => 0), elev: s.map.elev.map(() => 0), feat: s.map.feat.map(() => -1) }; s.patches = []; s.zones = s.zones.filter((z) => z.v?.at !== undefined); s.terrKey = 'e3';
    for (const u of s.units) if (u.kind === 'hero') { u.sq = u.side ? 5 : 0; u.hp = u.hpMax = 60; } s.units[t.id('A2')].sq = 3; for (const x of s.objs) if (x.id !== o.id) x.gone = true; const y = s.objs[o.id]; y.sq = q; if (y.cells) y.cells = [q - w, q, q + w]; if (key === 'formation') Object.assign(s.scen.sites as object, { formation: [q], line: [q - 1, q, q + 1], patch: [q, q + 1] }); });
  return [t, q, o.id];
};
const beast = (t: Scene, q: number, m = 'mon.dire-wolf'): number => { t.ops('', [{ op: 'arrive', key: 'e3', units: [{ m }], at: '$q', awake: true } as never], { q: placeAt(q) }); const u = t.s.units.at(-1)!; sit(t, q, u.id); return u.id; };
const hurt = (t: Scene, id: number): number => t.evs('damage').filter((e) => (e as unknown as { u: number }).u === id).length;
const end = (t: Scene, q: number, far: number, id = t.id('A1')): number => { sit(t, q - far, id); const u = t.s.units[id]; return jumpFail(G2(t.s), occFor(t.s, u), moverOf(t.s, u, 'walk'), q - far, q + far).sq - q; };
const LOG = 'sec.undermarches.ancient-cave-hazard-swinging-log', LODE = 'sec.undermarches.the-lodestone-anomaly', BELL = 'sec.ashlands.the-bell-beneath';
const BITES = 'sec.mire.glyph-of-a-thousand-bites', PLATE = 'sec.sun-drowned.ancient-tomb-entrance-hazard', SUN = 'sec.sun-drowned.glyph-of-the-burning-sun', ZERO = 'sec.pale-city.glyph-of-absolute-zero', RUNE = 'sec.pale-city.icy-rune-hazard', ICE = 'sec.pale-city.precarious-icicle-formation';

describe('traps that a failed Jump and a Monster should heed (1405, 7698, R-331)', () => {
  it('e3 rule.4-4-9 (1405, 11486, 11492): a failed Jump over the Tension Wire of the "Ancient Cave Hazard" ends before it, and does not swing the log', () => {
    const [t, q] = trap(LOG, 'wire'); sit(t, q - 1); t.dice([20, 2], [20, 2], [20, 2], [6, 1], [6, 1]).run((g) => { g.push('move', { u: t.id('A1'), mode: 'walk', path: [[q + 1, 'j']], max: 48, move: 1 } as never); });
    expect([t.u('A1').sq - q, hurt(t, t.id('A1'))]).toEqual([-1, 0]);
  });
  it('e3 rule.9-5.movement-priorities (7698, 11492): the squares of the Tension Wire are a hazard to a Monster, which it harms as it does anybody', () => {
    const [t, q] = trap(LOG, 'wire'), id = beast(t, q - 6); expect(moverOf(t.s, t.s.units[id], 'walk').hot).toContain(q);
  });
  it('e3 rule.4-4-9 (1405, 11383): a failed Jump into the 3" of the Buried Bell, which tests whoever enters, ends before it, as at the Mushroom Ring', () => {
    const [t, q] = trap(BELL, 'bell'); expect(end(t, q, 5)).toBe(-4);
  });
  it('e3 rule.4-4-9, rule.9-5.movement-priorities (1405, 7698, 11531): the squares beside the Lodestone, which Immobilize whoever comes, are a hazard to both', () => {
    const [t, q] = trap(LODE, 'lodestone'), w = t.s.map.w, id = beast(t, q - 8); expect([end(t, q + w, 4), moverOf(t.s, t.s.units[id], 'walk').hot.includes(q + w)]).toEqual([-2, true]);
  });
});

describe('the eight markers', () => {
  /** The dice of each trap for one combatant alone in it, who fails its Check. */
  const DICE: Record<string, [number, number][]> = { [PLATE]: [[20, 2], [10, 5]], [RUNE]: [[20, 2], [6, 3]], [ZERO]: [[20, 2], [6, 3], [6, 3]], [ICE]: [[20, 2], [10, 5]], [SUN]: [[20, 2], [10, 5]], [BITES]: [[8, 3]] };
  it('e3 rule.4-4-9: played out, a failed Jump onto the ground of each of them springs nothing, and a passed one does', () => {
    for (const [sec, key, r] of [[PLATE, 'plate', 0], [RUNE, 'rune1', 0], [ZERO, 'glyph', 0], [ICE, 'formation', 0], [SUN, 'glyph', 1], [BITES, 'glyph', 1]] as const) for (const pass of [false, true]) {
      const [t, q] = trap(sec, key), id = t.id('A1'); sit(t, q - r - 2); t.dice([20, pass ? 20 : 2], ...(pass ? DICE[sec] : [])).run((g) => { g.push('move', { u: id, mode: 'walk', path: [[q - r, 'j']], max: 48, move: 1 } as never); });
      expect([sec, pass, t.u('A1').sq - q, hurt(t, id)]).toEqual([sec, pass, 0 - r - (pass ? 0 : 1), pass ? 1 : 0]);
    }
  });
  for (const [sec, key, line] of [[PLATE, 'plate', 11710], [RUNE, 'rune1', 11582], [ZERO, 'glyph', 11665]] as const) it(`e3 ${sec} (${line}, 1325, R-327): a flight that lands on it moves onto it, and one that passes above does not`, () => {
    for (const over of [3, 0]) {
      const [t, q] = trap(sec, key), id = t.id('A1'); sit(t, q - 3); t.dice(...(over ? [] : DICE[sec])).run((g) => { g.push('move', { u: id, mode: 'fly', path: Array.from({ length: 3 + over }, (_, i) => [q - 2 + i, 'f']), max: 48, move: 1 } as never); });
      expect([over, t.u('A1').sq - q, hurt(t, id)]).toEqual([over, over, over ? 0 : 1]);
    }
  });
  it('e3 (4658): a 10-foot Pole finds no fault with the markers that have a hazard rule and no trigger of their own', () => {
    for (const [sec, key] of [[RUNE, 'rune1'], [ZERO, 'glyph'], [ICE, 'formation'], [PLATE, 'plate']] as const) { const [t, q] = trap(sec, key); sit(t, q - 2); t.dice([20, 2], [20, 2], [10, 5], [6, 3], [6, 3]).ops('A1', [{ op: 'spring', at: '$q', r: 2 } as never], { q: placeAt(q) }); expect([sec, hurt(t, t.id('A1'))]).toEqual([sec, 0]); }
  });
  it('e3 rule.9-5.movement-priorities (7697, 7698): a Monster goes round each marker for no more movement, and still over it where the way round is longer', () => {
    for (const [sec, key] of [[PLATE, 'plate'], [ZERO, 'glyph'], [ICE, 'formation'], [SUN, 'glyph']] as const) for (const shut of [false, true]) {
      const [t, q] = trap(sec, key), w = t.s.map.w, id = beast(t, q - 4); t.set((s) => { s.units[t.id('A2')].at = 'gone'; if (shut) { s.map = { ...s.map, type: s.map.type.map((_, i) => (i % w === q % w && i !== q ? 2 : 0)) }; s.terrKey = 'e3s'; } }); sit(t, q + 4 + 2 * w);
      t.run((g) => { g.s.phase = 'monster'; g.push('activation', { u: id }); });
      const l = t.evs('step').filter((e) => (e as unknown as { u: number }).u === id).map((e) => (e as unknown as { sq: number }).sq); expect([sec, shut, l.length > 3 || l.includes(q), l.includes(q)]).toEqual([sec, shut, true, shut || sec === SUN]); // 11783 is sprung within 1", which a diagonal step past it is too (2.6, owner)
    }
  });
  it('e3 rule.9-5.movement-priorities (7698, 11906): a flying Monster keeps away from ground that harms in the air above it too, where another way is as short', () => {
    const [t, q] = trap(BITES, 'glyph'), w = t.s.map.w, id = beast(t, q - 5, 'mon.harpy'); t.set((s) => { s.units[t.id('A2')].at = 'gone'; }); sit(t, q + 3 + 3 * w); t.run((g) => { g.s.phase = 'monster'; g.push('activation', { u: id }); });
    const l = t.evs('step').filter((e) => (e as unknown as { u: number }).u === id); expect([l.length > 3, !!t.s.objs.find((o) => o.key === 'glyph')!.gone]).toEqual([true, false]);
  });
});

describe('a Monster succeeds on the Check of "a hazard marker that a scenario or Secondary Objective places" (529)', () => {
  /** A Wolf walks 3" onto the marker. How much it lost, and its conditions. */
  const walk = (sec: string, key: string, dice: [number, number][]): [number, string[]] => {
    const [t, q] = trap(sec, key), id = beast(t, q - 3); t.set((s) => { s.units[id].hp = s.units[id].hpMax = 40; s.units[id].av = 0; }).dice(...dice).run((g) => { g.push('move', { u: id, mode: 'walk', path: [[q - 2, 'w'], [q - 1, 'w'], [q, 'w']], max: 48, move: 1 } as never); });
    return [40 - t.s.units[id].hp, t.s.units[id].cond.map((x) => x.c)];
  };
  it('e3 sec.sun-drowned.ancient-tomb-entrance-hazard (11710, 529): a Monster on the plate passes, and suffers nothing', () => { expect(walk(PLATE, 'plate', [])).toEqual([0, []]); });
  it('e3 sec.pale-city.glyph-of-absolute-zero (11665, 529): a Monster in the burst passes, and suffers nothing', () => { expect(walk(ZERO, 'glyph', [[6, 3], [6, 3]])).toEqual([0, []]); });
  it('e3 sec.sun-drowned.glyph-of-the-burning-sun (11783, 529): a Monster in the burst passes, and suffers nothing', () => { expect(walk(SUN, 'glyph', [])).toEqual([0, []]); });
  it('e3 sec.pale-city.precarious-icicle-formation (11563, 529): a Monster under the icicles passes, for half the damage and no Slowed', () => { expect(walk(ICE, 'formation', [[10, 8]])).toEqual([4, []]); });
  it('e3 sec.mire.marsh-gas-seep-and-ignition (11911, 529): a Monster beside a Gas Seep that is lit passes, for half the damage', () => {
    const [t, q] = trap('sec.mire.marsh-gas-seep-and-ignition', 'seep1'), id = beast(t, q + 1); t.set((s) => { s.units[id].hp = s.units[id].hpMax = 40; s.units[id].av = 0; const o = s.objs.find((x) => x.key === 'seep1')!; for (const b of o.body ?? []) Object.assign(s.units[b], { sq: q, z: 0 }); });
    t.dice([8, 6]).ops('A1', [{ op: 'damage', to: '$x', roll: '5', type: 'fire', ignoreAv: true } as never], { x: t.obj('seep1').body![0] }); expect(40 - t.s.units[id].hp).toBe(3);
  });
  it('e3 sec.pale-city.icy-rune-hazard (11582, 529): a Monster within 1" of the Hero who springs the rune passes, for half the damage', () => {
    const [t, q] = trap(RUNE, 'rune1'), id = beast(t, q + 1); sit(t, q - 1); t.set((s) => { s.units[id].hp = s.units[id].hpMax = 40; s.units[id].av = 0; }).dice([20, 2], [6, 6]).run((g) => { g.push('move', { u: t.id('A1'), mode: 'walk', path: [[q, 'w']], max: 48, move: 1 } as never); });
    expect(40 - t.s.units[id].hp).toBe(3);
  });
  it('e3 (12691, 12731, 529): the same at a Dust Hazard marker of The Buried Archive', () => {
    const t = scene('scn.ashlands-4', { size: 2, lvl: 1, sec: 'none', rec: bare }).clear(true) as Scene, z = t.s.zones.find((x) => x.name === 'Dust Hazard')!, id = beast(t, 0), q = z.cells.find((c) => !t.s.map.type[c] && !t.s.map.type[c + 1] && t.s.map.elev[c] === t.s.map.elev[c + 1])!; t.set((s) => { s.units[id].hp = s.units[id].hpMax = 40; }).stepIn(id, q); // R-207 (owner): an own Shift
    expect([t.s.units[id].sq, t.s.zones.some((x) => x.id === z.id), 40 - t.s.units[id].hp, t.s.units[id].cond.map((x) => x.c)]).toEqual([q, false, 0, []]);
  });
});
