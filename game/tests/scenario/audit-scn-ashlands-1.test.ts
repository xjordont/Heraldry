// The auditor's tests of The Fallen Observatory (12474) and The Guardian's Test (12542). Every number is worked out from the manuscript.
import { beforeAll, describe, expect, it } from 'vitest';
import { load, scene, type Scene } from './kit.ts';
import { table, type Table, type Who } from '../kit.ts';
import { placeAt } from '../../src/engine/place.ts';
import { lightOf } from '../../src/engine/space.ts';
import { picker, useOf } from '../../src/ai/random.ts';
import { actions } from '../../src/engine/legal.ts';

const O = 'scn.ashlands-1', G = 'scn.ashlands-2', SEN = 'mon.observatory-sentinel', GUARD = 'mon.guardian-construct';
beforeAll(async () => { await load('scn-ashlands-1'); });

const plain: Who = { plain: [0, 0, 0, 0] };
const piece = (t: Scene, id: string): number[] => t.s.map.features.find((f) => f.id === id)!.cells;
const stand = (t: Scene, who: string, q: number): Scene => { t.put(who, q); expect(t.u(who).sq).toBe(q); return t; };
const fresh = (t: Scene, who: string, ap = 3): Scene => t.set((s) => { s.units[t.id(who)].ap = ap; s.units[t.id(who)].acted = false; });
const prone = (t: Table, who: string): boolean => t.u(who).cond.some((c) => c.c === 'prone');
const xy = (t: Table, q: number): [number, number] => [q % t.s.map.w, (q / t.s.map.w) | 0];
const guardian = (t: Scene): Scene => { (t as unknown as { names: Record<string, number> }).names.K = t.s.units.find((u) => u.key === GUARD)!.id; return t; };

describe('The Fallen Observatory', () => {
  it('scn.ashlands-1 (12494): 3 Unstable Floor sections inside the dome, 2" apart, and platforms 10" apart, on every layout', () => {
    for (let seed = 1; seed <= 8; seed++) {
      const t = scene(O, { seed }), dome = piece(t, 'dome');
      expect(dome).toHaveLength(36);
      for (const i of [1, 2, 3]) expect(piece(t, `u${i}`).every((q) => dome.includes(q))).toBe(true);
      for (const [a, b] of [[1, 2], [1, 3], [2, 3]]) expect(t.gap(`u${a}`, `u${b}`)).toBeGreaterThanOrEqual(2);
      expect(t.gap('p1', 'p2')).toBeGreaterThanOrEqual(10);
      // 12499: the Fragments are in alcoves outside the dome.
      for (const k of ['or1', 'or2', 'or3']) expect(dome).not.toContain(t.obj(k).sq);
    }
  });
  it('mon.observatory-sentinel.rotating-lens (12519): the choice names each platform by where it lies on this board', () => {
    for (let seed = 1; seed <= 8; seed++) {
      const t = scene(O, { mode: 'pvpve', seed }).clear(true).set((s) => { for (const u of s.units) if (u.key === SEN) u.at = 'in'; });
      t.say('p1').fire('monsterPhaseStart');
      const opts = t.asked.find((a) => /Observation Platform/.test(a.title))!.options;
      expect(opts).toHaveLength(2);
      for (const o of opts) {
        const [x, y] = xy(t, piece(t, o.id)[0]);
        expect(o.label).toBe(`The ${y < 18 ? 'north' : 'south'}-${x < 18 ? 'western' : 'eastern'} Observation Platform`);
      }
    }
  });
  it('mon.observatory-sentinel.rotating-lens (12519): a Knocked Out Hero beside the Sentinel does not Engage it (5.1), so the Lens strikes', () => {
    const t = scene(O, { mode: 'pvpve', size: 2 }).clear(true).set((s) => { for (const u of s.units) if (u.key === SEN) u.at = 'in'; });
    const q = piece(t, 'p1').find((c) => !t.s.objs.some((o) => o.sq === c))!;
    stand(t, 'A1', q); t.put('B1', t.u('sen').sq);
    t.set((s) => { const u = s.units[t.id('B1')]; u.hp = 0; u.cond.push({ c: 'knockedOut' } as never); });
    const hp = t.u('A1').hp;
    t.dice([6, 4]).say('p1').fire('monsterPhaseStart');
    expect([hp - t.u('A1').hp, t.left]).toEqual([4, 0]);
  });
  it('mon.observatory-sentinel.rotating-lens (12519): on every layout the log names the platform that it strikes, the two names differ, and only 1" around it suffers', () => {
    for (let seed = 1; seed <= 8; seed++) {
      const t = scene(O, { mode: 'pvpve', seed, size: 2 }).clear(true).set((s) => { for (const u of s.units) if (u.key === SEN) u.at = 'in'; });
      const w = t.s.map.w, name = (id: string): string => { const [x, y] = xy(t, piece(t, id)[0]); return `${y < 18 ? 'north' : 'south'}-${x < 18 ? 'western' : 'eastern'}`; };
      expect(name('p1')).not.toBe(name('p2'));
      const spots = (id: string, d: number): number[] => t.s.map.marks && [...Array(w * t.s.map.h).keys()].filter((q) => { const [x, y] = xy(t, q); return Math.min(...piece(t, id).map((c) => { const [a, b] = xy(t, c); return Math.max(Math.abs(a - x), Math.abs(b - y)); })) === d; });
      const at = (who: string, id: string, d: number): void => { for (const q of spots(id, d)) { t.put(who, q); if (t.u(who).sq === q && t.gap(who, 'sen') > 2) return; } throw new Error(`no room ${seed}`); };
      at('A1', 'p2', 1); at('B1', 'p2', 2); at('A2', 'p1', 1);
      const hp = (): number[] => ['A1', 'B1', 'A2'].map((k) => t.u(k).hp), was = hp();
      const said = (): string => (t.last as unknown as { t: string; k?: string; why?: string }[]).find((e) => e.t === 'note' && e.k === 'lens')!.why!;
      t.dice([6, 5]).say('p2').fire('monsterPhaseStart');
      expect(hp(), `seed ${seed}`).toEqual([was[0] - 5, was[1], was[2]]);
      expect(said()).toContain(name('p2'));
      t.dice([6, 2]).fire('monsterPhaseStart');
      expect(hp(), `seed ${seed}`).toEqual([was[0] - 5, was[1], was[2] - 2]);
      expect(said()).toContain(name('p1'));
    }
  });
  const floor = (): Scene => scene(O, { size: 2, rec: { A1: { items: [] }, A2: { items: [] } } }).clear(true);
  it('scn.ashlands-1.unstable-floors (12532): the first time in the round is for each Hero, not for each section', () => {
    const t = floor(), a = piece(t, 'u1')[0], b = piece(t, 'u2')[0];
    t.dice([6, 5]);
    for (const q of [a, b]) t.put('A1', q - 1).ops('A2', [{ op: 'push', to: '$x', d: 1, dir: 3 as never }], { x: t.id('A1') });
    expect(t.left).toBe(0);
    expect(prone(t, 'A1')).toBe(false);
  });
  it('scn.ashlands-1.unstable-floors (12532): passing over a section without ending there rolls nothing, and a teleport is no movement', () => {
    const t = floor(), c = piece(t, 'u1'), w = t.s.map.w, q = c[0];
    t.dice();
    t.put('A1', q - 1).ops('A2', [{ op: 'push', to: '$x', d: 3, dir: 3 as never }], { x: t.id('A1') });
    expect(c).not.toContain(t.u('A1').sq);
    expect(xy(t, t.u('A1').sq)[1]).toBe((q / w) | 0);
    t.ops('A2', [{ op: 'teleport', who: '$x', d: 40, to: '$p' as never }], { x: t.id('A1'), p: placeAt(q) });
    expect([t.u('A1').sq, t.left]).toEqual([q, 0]);
  });
  it('scn.ashlands-1.star-lens (12534): the light goes with the Lens to whoever carries it next', () => {
    const t = scene(O).clear(true).use('A1', 'lens');
    t.end().fell('A1');
    fresh(t, 'A2').use('A2', 'lens');
    expect([lightOf(t.s, t.u('A1')), lightOf(t.s, t.u('A2'))]).toEqual([0, 3]);
  });
});

describe("The Guardian's Test", () => {
  const gate = (mode: 'pve' | 'pvpve' = 'pvpve', x: object = {}): Scene => scene(G, { mode, size: 2, ...x }).clear(true);
  const trial = (t: Scene, who: string, key: string, ok = true): Scene => { fresh(t, who).put(who, key).start(who).dice([20, ok ? 20 : 1], [20, ok ? 20 : 1]).act(t.way(key)); t.free().end(); return t; };
  const away = (t: Scene): Scene => t.set((s) => { for (const u of s.units) if (u.key === GUARD) u.at = 'dead'; });
  it('scn.ashlands-2.opening-the-gateway (12608): the Sealed Gateway is the whole 4 to 6" wall section (12562), so its ends count as adjacent', () => {
    let long = 0;
    for (let seed = 1; seed <= 8; seed++) {
      const t = away(trial(trial(gate('pvpve', { seed }), 'A1', 'pe1'), 'A1', 'pe2'));
      const [x] = xy(t, t.s.map.marks.arch[0]), rows = piece(t, 'gate').map((q) => xy(t, q)[1]), top = Math.min(...rows), w = t.s.map.w;
      if (Math.max(...rows) - top === 5) long++;
      const dx = x ? -1 : 1;
      fresh(stand(t, 'A1', top * w + x + dx), 'A1').start('A1');
      expect(t.no(t.way('gateway')), `seed ${seed}`).toBeNull();
      t.end();
      fresh(stand(t, 'A1', top * w + x + 2 * dx), 'A1').start('A1');
      expect(t.no(t.way('gateway')), `seed ${seed}`).not.toBeNull();
    }
    expect(long).toBeGreaterThan(0);
  });
  it('scn.ashlands-2.opening-the-gateway (12608): exactly the squares on or adjacent to the wall section will do, diagonals too, and never the wrong side of the board', () => {
    for (let seed = 1; seed <= 4; seed++) {
      const t = away(trial(trial(gate('pvpve', { seed }), 'A1', 'pe1'), 'A1', 'pe2')), w = t.s.map.w, wall = piece(t, 'gate').map((q) => xy(t, q));
      const rows = wall.map(([, y]) => y), side = wall[0][0];
      let yes = 0, no = 0;
      for (let y = Math.min(...rows) - 2; y <= Math.max(...rows) + 2; y++) for (let d = 0; d <= 3; d++) {
        const x = side ? side - d : d, q = y * w + x;
        t.put('A1', q);
        if (t.u('A1').sq !== q) continue;
        const beside = wall.some(([a, b]) => Math.max(Math.abs(a - x), Math.abs(b - y)) <= 1);
        fresh(t, 'A1').start('A1');
        expect(t.no(t.way('gateway')) === null, `seed ${seed}: ${x}, ${y}`).toBe(beside);
        t.end();
        if (beside) yes++; else no++;
      }
      expect(yes).toBeGreaterThanOrEqual(6); expect(no).toBeGreaterThan(6);
    }
  });
  it('scn.ashlands-2 (12562): on every layout the Gateway is a 4 to 6" section of a long edge with Open Terrain in it, and the parties deploy on the two other, opposite edges (12593)', () => {
    for (let seed = 1; seed <= 8; seed++) {
      const t = gate('pvpve', { seed }), w = t.s.map.w, h = t.s.map.h, wall = piece(t, 'gate').map((q) => xy(t, q)), rows = wall.map(([, y]) => y), long = Math.max(...rows) - Math.min(...rows) + 1;
      expect([w, h]).toEqual([36, 36]);
      expect(long).toBeGreaterThanOrEqual(4); expect(long).toBeLessThanOrEqual(6);
      expect(new Set(wall.map(([x]) => x)).size).toBe(1);
      expect([0, w - 1]).toContain(wall[0][0]);
      const cells = t.cells('gateway');
      for (const q of [...piece(t, 'gate'), ...t.s.map.marks.arch]) expect(cells).toContain(q);
      // R-260: anybody can stand in the archway, also while the Gateway is closed, but nobody leaves through it.
      stand(t, 'A1', t.s.map.marks.arch[0]);
      fresh(t, 'A1').start('A1');
      expect(actions(t.s, t.id('A1')).some((b) => b.id === 'leave' && !b.no)).toBe(false);
      t.end();
      const t2 = gate('pvpve', { seed }), y = (k: string): number => xy(t2, t2.u(k).sq)[1], north = (k: string): boolean => y(k) < 6, south = (k: string): boolean => y(k) >= h - 6;
      expect((['A1', 'A2'].every(north) && ['B1', 'B2'].every(south)) || (['A1', 'A2'].every(south) && ['B1', 'B2'].every(north)), `seed ${seed}`).toBe(true);
    }
  });
  it('scn.ashlands-2.opening-the-gateway (12608): Blocking Terrain between them, so no LOS, lets the Hero begin within 6" of the Guardian', () => {
    const t = guardian(trial(trial(gate(), 'A1', 'pe1'), 'A1', 'pe2')), w = t.s.map.w, arch = t.s.map.marks.arch[0], dx = arch % w ? -1 : 1, q = arch + dx;
    fresh(stand(t, 'A1', q), 'A1'); stand(t, 'K', q + 4 * dx);
    t.start('A1');
    expect(t.no(t.way('gateway'))).not.toBeNull();
    t.end();
    for (const dy of [-2, -1, 0, 1, 2]) t.ops('', [{ op: 'terrain', at: '$p', type: 3, h: 6 }], { p: placeAt(q + 2 * dx + dy * w) });
    fresh(t, 'A1').start('A1');
    expect(t.no(t.way('gateway'))).toBeNull();
  });
  it("scn.ashlands-2.opening-the-gateway (12608): a rival's Trial Points do not open it, and 2 AP are not enough", () => {
    const t = away(trial(trial(gate(), 'A1', 'pe1'), 'A2', 'pe2'));
    fresh(t, 'B1').put('B1', 'gateway').start('B1');
    expect(t.no(t.way('gateway'))).not.toBeNull();
    t.end();
    fresh(t, 'A1', 2).put('A1', 'gateway').start('A1');
    expect(t.no(t.way('gateway'))).toMatch(/AP/);
  });
  it('mon.guardian-construct.awaken-protocol (12584): only the first success brings it: once defeated, it does not come back', () => {
    const t = trial(gate(), 'A1', 'pe1');
    away(t);
    trial(t, 'A2', 'pe2'); trial(t, 'B1', 'pe1');
    expect(t.s.units.filter((u) => u.key === GUARD)).toHaveLength(1);
    expect([t.j.tally('trial', 0), t.j.tally('trial', 1)]).toEqual([2, 1]);
  });
  it('mon.guardian-construct.awaken-protocol (12584): with somebody at the centre, it stands in the nearest legal space (11037)', () => {
    const t = gate(), mid = t.s.map.zones.mid[4];
    stand(t, 'B1', mid);
    trial(t, 'A1', 'pe1');
    const k = guardian(t).u('K');
    expect([k.at, t.gap(k.sq, mid)]).toEqual(['in', 1]);
  });
  it('mon.guardian-construct.target-priority (12574): whoever has really opened the Gateway comes before a nearer Hero of the same party', () => {
    const t = guardian(trial(trial(gate('pve'), 'A1', 'pe1'), 'A1', 'pe2')), mid = t.s.map.zones.mid[4], arch = t.s.map.marks.arch[0], dx = arch % t.s.map.w ? 1 : -1;
    stand(t, 'K', mid - 7 * dx);
    fresh(t, 'A1').put('A1', 'gateway').start('A1').act(t.way('gateway'));
    t.end();
    t.put('K', t.u('A1').sq - 4 * dx); t.put('A2', t.u('K').sq - 2 * dx);
    expect(t.gap('A2', t.u('K').sq)).toBeLessThan(t.gap('A1', t.u('K').sq));
    t.free().start('K');
    expect(t.u('K').mon!.primary).toBe(t.id('A1'));
  });
  it('scn.ashlands-2 (12590): an attack from outside at somebody in the Courtyard wakes Group 1', () => {
    const t = scene(G, { mode: 'pvpve' }), g = t.s.groups.find((x) => x.x?.court)!, [x, y] = xy(t, t.s.map.zones.mid[4]), w = t.s.map.w;
    expect(g.awake).toBeFalsy();
    stand(t, 'B1', (y - 7) * w + x); stand(t, 'A1', (y - 8) * w + x);
    t.free().start('A1').act('attack:0', 'B1');
    expect(t.s.groups[g.n - 1].awake).toBe(true);
  });
});

describe('Nullification Protocol', () => {
  const field = (rows: string[], who: Record<string, Who>): Table => table({ rows, apl: 4, who: { K: { m: GUARD }, ...who } });
  const cast = (foe: string, power: string): Table => {
    const t = field([`${foe}A.`, '..B'], { ...(foe === 'M' ? { M: { m: 'mon.dire-wolf' } } : {}), A: { plain: [0, 0, 0, 0] }, B: { plain: [0, 0, 3, 3], ap: 9, nrg: 9, rec: { powers: [power] } } });
    t.start('B').dice([20, 15]).act(`power:${power}`, 'A').end().free();
    return t;
  };
  for (const power of ['pow.druidic.bramble-ward', 'pow.psychic.pain-mirror'])
    it(`mon.guardian-construct.nullification-protocol (12583): what ${power} throws back at it does nothing to it`, () => {
      const t = cast('K', power), hp = t.u('K').hp, a = t.u('A').hp;
      expect(t.u('A').rules.length).toBeGreaterThan(0);
      t.start('K');
      expect(t.u('A').hp).toBeLessThan(a);
      expect(t.u('K').hp).toBe(hp);
      const u = cast('M', power);
      u.start('M');
      expect(u.u('M').hp).toBeLessThan(u.u('M').hpMax);
    });
  /** One Critical Hit with a named 1d12 hammer: 12, and the exploding d20 of Fatal. */
  const crit = (item: string, foe: string): Table => {
    const t = field([foe === 'K' ? 'AK.' : 'AM.K'], { ...(foe === 'M' ? { M: { m: 'mon.swamp-troll' } } : {}), A: { plain: [3, 0, 0, 0], rec: { items: [{ e: item, q: 1, slot: 'main' }] } } });
    return t.start('A').dice([12, 12], [20, 2]).act('attack:0', foe);
  };
  it("mon.guardian-construct.nullification-protocol (12583): a special weapon's own damage counts, and the effect it lays does not", () => {
    // Volcanic Greathammer: a Critical Hit lowers the target's AV by 1 for the adventure.
    const laid = (t: Table, foe: string): number => t.u(foe).rules.filter((r) => r.r.includes('volcanic')).length;
    const m = crit('itm.volcanic-greathammer', 'M'), k = crit('itm.volcanic-greathammer', 'K');
    expect([laid(m, 'M'), laid(k, 'K')]).toEqual([1, 0]);
    expect(k.u('K').hp).toBeLessThan(k.u('K').hpMax);
    expect(k.u('K').at).toBe('in');
  });
  it("mon.guardian-construct.nullification-protocol (12583): the AP loss of Mordain's Hammer does not shake it, nor does the hammer lay it Prone", () => {
    const m = crit('itm.mordains-hammer', 'M'), k = crit('itm.mordains-hammer', 'K');
    // 1559, of every blunt Critical Hit: "A Monster or target with no AP remaining becomes Prone instead." That is the damage type's, not the special item's,
    // so the Guardian falls all the same. The hammer's own Prone (4793) reaches the troll alone.
    const by = (t: Table, who: string): unknown => t.u(who).cond.find((c) => c.c === 'prone')?.ent;
    expect([by(m, 'M'), by(k, 'K')]).toEqual(['itm.mordains-hammer', 'rule.5-3']);
    expect([!!m.u('M').mon!.shaken, !!k.u('K').mon!.shaken]).toEqual([true, false]);
  });
  it('mon.guardian-construct.nullification-protocol (12583): the blunt rider of a plain War Maul (1559) fells it too, so nothing of the special item is in it', () => {
    const k = crit('wpn.war-maul', 'K');
    expect([prone(k, 'K'), k.u('K').hp < k.u('K').hpMax]).toEqual([true, true]);
  });
  const state = (t: Table, who: string): object => { const u = t.u(who); return { hp: u.hp, sq: u.sq, at: u.at, cond: u.cond.map((c) => c.c), rules: u.rules.map((r) => r.r), shaken: !!u.mon!.shaken, z: u.z }; };
  /** Damage, conditions, Pushes, granted rules, removal, and control, each by a single target or an area. */
  for (const power of ['pow.arcane.ice-ray', 'pow.arcane.force-push', 'pow.arcane.arcane-mark', 'pow.arcane.sleep', 'pow.druidic.monster-lure', 'pow.druidic.tanglefoot', 'pow.psychic.telekinetic-slam', 'pow.psychic.mind-control', 'pow.sorcery.hex-glare', 'scr.arcane.t2.scroll-of-hold-person', 'scr.arcane.t3.scroll-of-maze', 'scr.divine.t1.scroll-of-bane'])
    it(`mon.guardian-construct.nullification-protocol (12583): ${power} changes nothing on it, and something on another Monster`, () => {
      const after = (foe: 'K' | 'M'): boolean => {
        for (let seed = 1; seed <= 12; seed++) {
          const t = table({ rows: ['........', `..B${foe}....`, '........', '........'], apl: 4, seed, who: { ...(foe === 'K' ? { K: { m: GUARD } } : { M: { m: 'mon.swamp-troll' } }), B: { plain: [0, 0, 5, 5], lvl: 10, ap: 9, nrg: 30, rec: power.startsWith('scr.') ? { items: [{ e: power, q: 1 }] } : { powers: [power] } } } });
          t.start('B');
          const pick = picker(seed), b = actions(t.s, t.id('B')).find((x) => !x.no && (x.id === `power:${power}` || x.id.startsWith('item:')))!, was = JSON.stringify(state(t, foe));
          expect(b, power).toBeDefined();
          const act = useOf(t.s, t.id('B'), b, pick);
          if (!act) continue;
          t.decide({ n: t.s.ask!.n, act });
          if (JSON.stringify(state(t, foe)) !== was) return true;
        }
        return false;
      };
      expect([after('M'), after('K')]).toEqual([true, false]);
    });
  it('mon.guardian-construct.nullification-protocol (12583): an area resolves against every other target normally', () => {
    const t = field(['B.........', '.......KM.', '..........'], { M: { m: 'mon.swamp-troll' }, B: { plain: [0, 0, 5, 0], lvl: 10, ap: 9, nrg: 30, rec: { powers: ['pow.arcane.fireball'] } } });
    const k = state(t, 'K'), hp = t.u('M').hp;
    t.start('B').act('power:pow.arcane.fireball', { at: [7, 1] });
    expect(t.u('M').hp).toBeLessThan(hp);
    expect(state(t, 'K')).toEqual(k);
  });
  it('mon.guardian-construct.nullification-protocol (12583): Quicksand slows whoever begins there (a delayed part of the Power), but not the Guardian', () => {
    const slow = (foe: 'K' | 'M'): number => {
      const t = field(['B.........', '..........', `......${foe}...`, '..........', '..........'], { ...(foe === 'M' ? { M: { m: 'mon.swamp-troll' } } : {}), B: { plain: [0, 0, 0, 5], lvl: 10, ap: 9, nrg: 30, rec: { powers: ['pow.druidic.quicksand'] } } });
      t.start('B').dice([20, 15]).act('power:pow.druidic.quicksand', { at: [6, 2] }).end().free();
      expect(t.s.zones.some((z) => z.name === 'Quicksand')).toBe(true);
      const from = t.ev.length;
      t.start(foe);
      return t.ev.slice(from).filter((e) => JSON.stringify(e).includes('Quicksand Slow')).length;
    };
    expect(slow('M')).toBeGreaterThan(0);
    expect(slow('K')).toBe(0);
  });
  /** Reactions that the Guardian can set off (an attack, or a fall to 0 HP), and what they do to whoever set them off. */
  for (const [power, row, hp] of [['pow.psychic.synaptic-backlash', '..XA....', 20], ['pow.psychic.psychic-reversal', '..XA....', 20], ['pow.sorcery.spiteful-reprisal', '..XA....', 20], ['pow.sorcery.final-reprisal', '..XA....', 5], ['pow.druidic.roots-of-retaliation', '..XA....', 20]] as const)
    it(`mon.guardian-construct.nullification-protocol (12583): ${power}, a Reaction, does nothing to it`, () => {
      const hit = (foe: 'K' | 'M'): { used: boolean; felt: boolean } => {
        const out = { used: false, felt: false };
        for (let seed = 1; seed <= 6; seed++) {
          const t = table({ rows: ['........', row.replace('X', foe), '........'], apl: 4, seed, who: { [foe]: { m: foe === 'K' ? GUARD : 'mon.swamp-troll' }, A: { plain: [0, 0, 5, 5], hp, lvl: 10, ap: 9, nrg: 30, rec: { powers: [power] } } } });
          const max = t.u(foe).hp, id = t.id(foe);
          t.say(power, power).start(foe);
          if (t.asked.some((q) => q.options.some((o) => o.id.includes(power)))) out.used = true;
          if (t.u(foe).hp < max || (t.ev as unknown as { t: string; u?: number }[]).some((e) => ['damage', 'loss', 'cond', 'forced'].includes(e.t) && e.u === id)) out.felt = true;
        }
        return out;
      };
      expect([hit('M'), hit('K')]).toEqual([{ used: true, felt: true }, { used: true, felt: false }]);
    });
  for (const [item, k] of [['itm.gorgons-glaive', 'cond'], ['itm.serpents-fangs', 'cond'], ['itm.flametongue-shortsword', 'note'], ['itm.sirrachs-tooth', 'rule']] as const)
    it(`mon.guardian-construct.nullification-protocol (12583): ${item} wounds it as a weapon, and adds nothing of its own`, () => {
      const felt = (foe: 'K' | 'M'): [boolean, boolean] => {
        let hurt = false, more = false;
        for (let seed = 1; seed <= 40; seed++) {
          const t = table({ rows: [`A${foe}...`, '.....'], apl: 4, seed, who: { [foe]: { m: foe === 'K' ? GUARD : 'mon.swamp-troll', hp: 60 }, A: { plain: [5, 3, 3, 3], lvl: 10, ap: 9, nrg: 30, rec: { items: [{ e: item, q: 1, slot: 'main' }] } } } });
          t.say('yes').start('A').act('attack:0', foe);
          const mine = (t.ev as unknown as { t: string; u?: number; ent?: string }[]).filter((e) => e.u === t.id(foe) && e.ent === item);
          if (t.u(foe).hp < 60) hurt = true;
          if (mine.some((e) => e.t === k)) more = true;
        }
        return [hurt, more];
      };
      expect([felt('M'), felt('K')]).toEqual([[true, true], [true, false]]);
    });
});
