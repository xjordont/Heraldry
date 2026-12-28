// The Bandit's Toll (12159) and The Spider's Silk Route (12236). Every expected number is worked out from the manuscript.
import { beforeAll, describe, expect, it } from 'vitest';
import { everySize, load, scene, type Scene } from './kit.ts';
import { C, legal, table, type Table } from '../kit.ts';
import { sum } from '../../src/engine/query.ts';
import { priority } from '../../src/monsters/target.ts';
import type { Goal } from '../../src/scenarios/types.ts';

const S3 = 'scn.greenmark-3', S4 = 'scn.greenmark-4', CAP = 'mon.toll-captain', BROOD = 'mon.broodmother-spider';
const WEBBED = 'fx.scn-greenmark-2.webbed';
beforeAll(async () => { await load('scn-greenmark-2'); if (!C.rules.has('fx.gm2.root')) C.addRule('fx.gm2.root', 'fx.gm2.root', { name: 'Rooted', mods: [{ q: 'noMove' }] }); if (!C.rules.has('fx.gm2.sure')) C.addRule('fx.gm2.sure', 'fx.gm2.sure', { name: 'Sure Strike', mods: [{ q: 'barRx', v: 'parry' }] }); });

const plain = { plain: [0, 0, 0, 0] as [number, number, number, number] };
const sword = { plain: [0, 0, 0, 0], rec: { items: [{ e: 'wpn.longsword', q: 1, slot: 'main' }] } };
const bow = { plain: [0, 0, 0, 0], rec: { items: [{ e: 'wpn.shortbow', q: 1, slot: 'both' }] } };
const field = (rows: string[], who: Record<string, unknown>, apl = 1): Table => { const t = table({ rows, who } as never); return t.set((s) => { s.apl = apl; }); };
const xy = (t: Table, q: number): [number, number] => [q % t.s.map.w, Math.floor(q / t.s.map.w)];
const has = (t: Table, who: string, c: string): boolean => t.u(who).cond.some((x) => x.c === c);
const captain = (t: Scene): number => t.id('captain');
const hpTo = (t: Table, who: string | number, hp: number): void => { t.set((s) => { s.units[typeof who === 'number' ? who : t.id(who)].hp = hp; }); };

/* ---------------------------------------------------------------- Scenario 3 */

describe('scn.greenmark-3: the board', () => {
  // 10.6.9: solo 3 x Party Size / 4 rounded up, competitive the printed 3.
  for (const [mode, size, n] of [['pve', 1, 1], ['pve', 2, 2], ['pve', 3, 3], ['pve', 4, 3], ['pvpve', 1, 3], ['pvpve', 2, 3], ['pvpve', 4, 3]] as const)
    it(`scn.greenmark-3 (12181): ${n} Stolen Wagons for ${size} a side, ${mode}, with 1 Treasure roll each`, () => {
      const t = scene(S3, { mode, size }), w = t.j.objs('chest');
      expect(w).toHaveLength(n);
      expect(w.every((o) => o.x?.n === 1 && o.x?.wagon && !o.cv)).toBe(true);
      const keys = w.map((o) => o.key).sort();
      expect(keys).toContain('w2');
      if (n === 1) expect(keys).toEqual(['w2']);
      if (n === 3) expect(keys).toEqual(['w1', 'w2', 'w3']);
      // 12186-12188: on the Trail, 8" from a short edge, and Wagon 2 beside the Barricade.
      const trail = t.s.map.features.find((f) => f.id === 'trail')!.cells;
      for (const o of w) expect(trail).toContain(o.sq);
      // RC531 12291, 12293: "8" from one short battlefield edge" and "8" from the opposite short battlefield edge": the board may be turned either way.
      const y1 = w.find((o) => o.key === 'w1') ? xy(t, w.find((o) => o.key === 'w1')!.sq)[1] : null;
      for (const o of w) if (o.key === 'w1') expect([8, 35 - 8]).toContain(xy(t, o.sq)[1]); else if (o.key === 'w3') expect(xy(t, o.sq)[1]).toBe(y1 === null ? xy(t, o.sq)[1] : 35 - y1); else expect(Math.min(...t.cells('barricade').map((q) => t.gap(q, o.sq)))).toBe(1);
      for (const o of w) if (o.key === 'w3') expect([8, 35 - 8]).toContain(xy(t, o.sq)[1]);
      // 12217: at least two Heroes, or the only one, start on the Trail.
      for (const side of t.j.sides()) expect(t.j.heroes(side).filter((h) => trail.includes(h.sq)).length).toBeGreaterThanOrEqual(Math.min(2, size));
      expect(t.s.scen.clock).toBe(mode === 'pve' ? 'clock.pursuit' : undefined);
    });
  it(`scn.greenmark-3 (12181): with 2 Wagons, chance picks Wagon 1 or Wagon 3`, () => {
    const seen = new Set<string>();
    for (let seed = 1; seed <= 12; seed++) seen.add(scene(S3, { size: 2, seed }).j.objs('chest').map((o) => o.key).sort().join());
    expect([...seen].sort()).toEqual(['w1,w2', 'w2,w3']);
  });
  it(`scn.greenmark-3 (12213): two Resting Bandit groups of APL/2 rounded up by the Wagons, off the Trail, and a third group far from them`, () => {
    for (const [lvl, n] of [[1, 1], [2, 1], [3, 2], [5, 3]]) {
      const t = scene(S3, { size: 4, lvl }), g = t.s.groups.filter((x) => x.x?.rnd);
      for (const k of [0, 1]) expect(g[k].units.map((i) => t.s.units[i].key)).toEqual(Array(n).fill('mon.bandit'));
      expect(g.every((x) => !x.awake)).toBe(true);
    }
    const t = scene(S3, { size: 4 }), g = t.s.groups.filter((x) => x.x?.rnd), trail = t.s.map.features.find((f) => f.id === 'trail')!.cells;
    for (const [k, w] of [[0, 'w1'], [1, 'w3']] as const) for (const i of g[k].units) { expect(t.gap(t.s.units[i].sq, w)).toBeLessThanOrEqual(3); expect(trail).not.toContain(t.s.units[i].sq); }
  });
  it(`mon.toll-captain (12197): HP, AV, LVL, CV, and Speed follow Party Size and APL, and the Captain starts Awake within 1" of Wagon 2`, () => {
    // (5 x size x (3 + APL)) / 2, 2 + APL/3, APL between 2 and 6, 2 x (2 + 4 x APL).
    const of = (size: number, lvl: number) => { const u = scene(S3, { size, lvl }).u('captain'); return [u.hpMax, u.av, u.lvl, u.mon!.cv, u.spd / 2]; };
    expect(of(1, 1)).toEqual([10, 2, 2, 12, 5]);
    expect(of(4, 1)).toEqual([40, 2, 2, 12, 5]);
    expect(of(3, 3)).toEqual([45, 3, 3, 28, 5]);
    expect(of(2, 9)).toEqual([60, 5, 6, 76, 5]);
    const t = scene(S3, { size: 4 });
    expect(t.gap('captain', 'w2')).toBeLessThanOrEqual(1);
    expect(t.s.groups[t.u('captain').group - 1].awake).toBe(true);
  });
});

describe('the Toll Captain', () => {
  it(`mon.toll-captain.scimitar (12200): 1d8 + APL/2 slashing`, () => {
    const t = field(['CA'], { C: { m: CAP }, A: { plain: [0, 0, 0, 0], hp: 20 } }, 4);
    t.dice([8, 3, 'Scimitar']).start('C');
    expect(t.u('A').hp).toBe(20 - 3 - 2);
  });
  it(`mon.toll-captain.shortbow (12201): 1d6 + APL/2 piercing, at 12"`, () => {
    const t = field(['C..........A'], { C: { m: CAP, spd: 0 }, A: { plain: [0, 0, 0, 0], hp: 20 } }, 2);
    t.set((s) => { s.units[t.id('C')].rules.push({ r: 'fx.gm2.root', id: s.nextId++, own: -1 }); }).dice([6, 4]).start('C');
    expect(t.u('A').hp).toBe(20 - 4 - 1);
  });
  const hit = (apl: number, parry: [number, number][], rows = ['AC'], a: object = sword): [number, Table] => {
    const t = field(rows, { C: { m: CAP, hp: 40 }, A: a }, apl);
    t.start('A').dice([(a as typeof bow).rec.items[0].e === 'wpn.shortbow' ? 6 : 8, 5], ...parry).act('attack:0', 'C');
    return [40 - t.u('C').hp, t];
  };
  it(`mon.toll-captain.parry (12206): a parry total that equals the damage stops it all, at no AP and with no Riposte`, () => {
    const [d, t] = hit(1, [[8, 5]]);
    expect([d, t.left, t.u('A').hp]).toEqual([0, 0, 20]);
    expect(t.evs('parry')).toHaveLength(1);
    expect(t.evs('riposte')).toHaveLength(0);
  });
  it(`mon.toll-captain.parry (12206): APL/2 is added, and a lower total leaves the attack to AV`, () => {
    // AV 2 at APL 1: 5 - 2.
    expect(hit(1, [[8, 4]])[0]).toBe(3);
    // APL 3: +1, so a 4 is enough against 5.
    expect(hit(3, [[8, 4]])[0]).toBe(0);
  });
  it(`mon.toll-captain.parry (12206): a die at its maximum explodes, and still brings no Riposte`, () => {
    const [d, t] = hit(1, [[8, 8], [8, 2]]);
    expect([d, t.u('A').hp, t.left, t.evs('riposte').length]).toEqual([0, 20, 0, 0]);
  });
  it(`mon.toll-captain.parry (12206): a natural 1 fails, and the attack ignores AV`, () => {
    expect(hit(1, [[8, 1]])[0]).toBe(5);
  });
  it(`mon.toll-captain.parry (12206): each melee attack is parried, the second as the first`, () => {
    const t = field(['AC'], { C: { m: CAP, hp: 40 }, A: sword }, 1);
    t.start('A').dice([8, 5], [8, 6], [8, 5], [8, 5], [8, 6]).act('attack:0', 'C').act('attack:0', 'C');
    expect([t.u('C').hp, t.left]).toEqual([40, 0]);
  });
  it(`mon.toll-captain.parry (12206): no parry against a ranged attack, and none while Prone`, () => {
    expect(hit(1, [], ['A.....C'], bow)[0]).toBe(3);
    const t = field(['AC'], { C: { m: CAP, hp: 40, cond: { prone: true } }, A: sword }, 1);
    t.start('A').dice([8, 5], [8, 2]).act('attack:0', 'C');
    expect(t.evs('parry')).toHaveLength(0);
  });
  const raid = (who: Record<string, unknown>, rows: string[]): Table => field(rows, { C: { m: CAP }, A: { plain: [0, 0, 0, 0], hp: 60 }, ...who });
  it(`mon.toll-captain.command-raiders (12205): a Bandit within 6" attacks first, with Disadvantage on the base dice, and then the Captain goes on`, () => {
    const t = raid({ B: { m: 'mon.bandit' } }, ['C....', '....B', '....A']);
    t.start('C');
    const hurt = t.evs('damage').filter((e) => e.u === t.id('A'));
    expect(hurt.length).toBeGreaterThanOrEqual(1);
    expect(t.evs('attack')[0].by ?? t.evs('attack')[0].u).toBe(t.id('B'));
    // The lower of two d6, plus 3.
    const u = field(['C....', '....B', '....A'], { C: { m: CAP }, A: { plain: [0, 0, 0, 0], hp: 60 }, B: { m: 'mon.bandit' } });
    u.dice([2, 1], [6, 6], [6, 2], [6, 1], [6, 1]).start('C');
    expect(u.evs('damage').filter((e) => e.u === u.id('A'))[0]).toMatchObject({ n: 2 + 3 });
  });
  it(`mon.toll-captain.command-raiders (12205): an ally Shifts 1" toward a foe when not Engaged`, () => {
    const t = raid({ B: { m: 'mon.bandit' } }, ['C..B.A']);
    const from = t.u('B').sq;
    t.start('C');
    expect(t.u('B').sq).toBe(from + 1);
  });
  it(`mon.toll-captain.command-raiders (12205): not a Bandit beyond 6", or another kind, but a Resting one (D-869), who stays Resting`, () => {
    for (const [rows, who] of [
      [['C......B', '.......A'], { B: { m: 'mon.bandit' } }],
      [['C..B', '...A'], { B: { m: 'mon.goblin' } }],
    ] as const) {
      const t = raid(who, [...rows]);
      t.start('C');
      expect(t.evs('attack').filter((e) => (e.by ?? e.u) === t.id('B'))).toHaveLength(0);
    }
  });

  /** The Captain beside Wagon 2 with A1 Engaged, and `hp` of 20 (size 2, APL 1). */
  const hostage = (hp: number): Scene => {
    const t = scene(S3, { size: 2 }).clear();
    const w = t.s.map.w, c = t.obj('w2').sq;
    t.put('captain', c + 1).put('A1', c + 1 + 1).put('A2', 0);
    expect([t.u('captain').sq, t.u('captain').hpMax, w]).toEqual([c + 1, 20, 36]);
    hpTo(t, 'captain', hp + 1);
    return t.hurt('captain', 'A1', 1);
  };
  const av = (t: Scene): number => sum(t.s, 'av', captain(t));
  it(`mon.toll-captain.take-hostage (12207): at 25% of HP, Engaged, and within 1" of a Wagon, it is taken: no looting, and +1 AV`, () => {
    const t = hostage(5);
    expect(av(t)).toBe(1);
    t.start('A2').set((s) => { s.units[t.id('A2')].ap = 3; }).end().put('A2', t.obj('w2').sq - 1).start('A2');
    expect(t.no(t.way('w2'))).toBeTruthy();
    // Another Wagon can still be looted.
    expect(av(hostage(6))).toBe(0);
  });
  it(`mon.toll-captain.take-hostage (12207): it ends above 25%, or more than 1" from the Wagon`, () => {
    const t = hostage(5);
    hpTo(t, 'captain', 6);
    expect(av(t)).toBe(0);
    const u = hostage(5);
    u.put('captain', u.obj('w2').sq + 3).ops('captain', [{ op: 'damage', to: 'self', roll: '0', type: 'psychic' }]);
    expect(av(u)).toBe(0);
    u.put('A2', u.obj('w2').sq - 1).start('A2');
    expect(u.no(u.way('w2'))).toBeNull();
  });
  it(`mon.toll-captain.take-hostage (12207): a Hero who walks up makes it, and it stays when they leave`, () => {
    const t = scene(S3, { size: 2 }).clear(), w = t.s.map.w;
    t.put('captain', t.obj('w2').sq + 1).put('A1', t.obj('w2').sq + 1 + 3);
    hpTo(t, 'captain', 5);
    expect(av(t)).toBe(0);
    const q = t.u('captain').sq;
    act(t, 'A1');
    t.start('A1').move((q + 1) % w, Math.floor(q / w)).end();
    expect(av(t)).toBe(1);
    t.put('A1', 0);
    expect(av(t)).toBe(1);
  });
  it(`mon.toll-captain.parry (12206): an attack that cannot be Parried is not`, () => {
    const t = field(['AC'], { C: { m: CAP, hp: 40 }, A: { ...sword, rules: ['fx.gm2.sure'] } }, 1);
    t.start('A').dice([8, 5]).act('attack:0', 'C');
    expect([40 - t.u('C').hp, t.evs('parry').length]).toEqual([3, 0]);
  });
  it(`mon.toll-captain.take-hostage (12207): no Hero Engaged, no hostage`, () => {
    const t = scene(S3, { size: 2 }).clear().put('A1', 0).put('A2', 1);
    t.put('captain', t.obj('w2').sq + 1);
    hpTo(t, 'captain', 4);
    t.hurt('captain', 'A1', 1);
    expect(av(t)).toBe(0);
  });
});

describe('scn.greenmark-3: the Barricade, the Wagons, and the reinforcements', () => {
  const bar = (t: Scene, k = 1) => t.obj(`barricade${k}`);
  it(`scn.greenmark-3.the-barricade (12221): each 1" section has 15 HP and AV 2, and one at 0 HP is removed`, () => {
    const t = scene(S3, { size: 4 }).clear(true), b = bar(t), q = b.sq, u = t.s.units[b.body![0]];
    expect([u.hp, u.av, t.s.map.type[q]]).toEqual([15, 2, 2]);
    expect(t.j.objs('barricade').length).toBeGreaterThanOrEqual(2);
    t.ops('A1', [{ op: 'damage', to: '$x', roll: '16', type: 'slashing' }], { x: u.id });
    expect(t.s.units[u.id].hp).toBe(15 - (16 - 2));
    expect(bar(t).gone).toBeFalsy();
    t.ops('A1', [{ op: 'damage', to: '$x', roll: '3', type: 'slashing' }], { x: u.id });
    expect(bar(t).gone).toBe(true);
    t.put('A1', q);
    expect(t.u('A1').sq).toBe(q);
    expect(bar(t, 2).gone).toBeFalsy();
  });
  it(`scn.greenmark-3.the-barricade (12221): it is Impassable, and can be Climbed over with a STR Check`, () => {
    const t = scene(S3, { size: 4 }).clear(true), q = bar(t).sq, w = t.s.map.w;
    t.put('A1', q + w).set((s) => { const row = Math.floor(q / w) * w, cells = Array.from({ length: w }, (_, x) => row + x).filter((c) => !t.cells('barricade').includes(c)); s.patches.push({ id: 9999, cells, type: 3 } as never); s.terrKey = 'gm2-wall'; });
    t.start('A1');
    expect(t.u('A1').sq).toBe(q + w);
    // 1" up: 2" of movement on top of the 2" across, in half inches.
    const p = legal.pathInfo(t.s, t.u('A1'), 'walk', [[q - w, 'c']])!;
    expect([p.cost, p.risks]).toEqual([8, ['STR Check to Climb']]);
    expect(legal.path(t.s, t.id('A1'), 'walk', q, [])).toBeNull();
  });
  it(`scn.greenmark-3.looting-wagons (12225): 1 AP beside it gives its Treasure roll at once, and the Wagon is spent`, () => {
    const t = scene(S3, { size: 2 }).clear();
    t.put('A1', 'w2').start('A1');
    const ap = t.u('A1').ap;
    t.use('A1', 'w2', 'loot');
    expect([ap - t.u('A1').ap, t.obj('w2').gone, t.j.tally('wagons'), t.j.tally('wagons', 0)]).toEqual([1, true, 1, 1]);
    expect(t.coins() > 0 || t.u('A1').items.length > 0).toBe(true);
  });
  const third = (o: { lvl?: number; mode?: 'pve' | 'pvpve'; hp?: (max: number) => number; at?: [number, number]; say?: string } = {}): Scene => {
    const t = scene(S3, { size: 4, lvl: o.lvl, mode: o.mode }).clear();
    const at = o.at ?? [32, 20];
    t.put('captain', at[1] * 36 + at[0]);
    if (o.hp) hpTo(t, 'captain', o.hp(t.u('captain').hpMax));
    if (o.say) t.say(o.say);
    return t.until(4);
  };
  const came = (t: Scene) => t.s.units.filter((u) => u.kind === 'monster' && u.key === 'mon.bandit' && u.at === 'in' && t.s.groups[u.group - 1].x?.sent === 'toll-bandits');
  it(`scn.greenmark-3.bandit-reinforcements (12223): after Round 3, APL/2 Bandits come Awake, touching the edge closest to the Captain`, () => {
    for (const [lvl, n] of [[1, 1], [3, 2], [5, 3]]) {
      const l = came(third({ lvl }));
      expect(l).toHaveLength(n);
      for (const u of l) expect(u.sq % 36).toBe(35);
    }
    const t = third(), u = came(t)[0];
    expect(t.s.groups[u.group - 1].awake).toBe(true);
    expect(Math.abs(Math.floor(u.sq / 36) - 18)).toBeLessThanOrEqual(1);
    for (const x of came(third({ lvl: 5, at: [16, 1] }))) expect(Math.floor(x.sq / 36)).toBe(0);
    // Once only.
    expect(came(t.until(6))).toHaveLength(1);
  });
  it(`scn.greenmark-3.bandit-reinforcements (12223): none at half HP or less, or once the Captain is dead`, () => {
    expect(came(third({ hp: (max) => max / 2 }))).toHaveLength(0);
    expect(came(third({ hp: (max) => max / 2 + 1 }))).toHaveLength(1);
    const t = scene(S3, { size: 4 }).clear().fell('captain', 'A1').until(4);
    expect(came(t)).toHaveLength(0);
  });
  it(`scn.greenmark-3.bandit-reinforcements (12223): between equal edges the loser of the Setup Roll-off chooses`, () => {
    const t = third({ mode: 'pvpve', at: [3, 3], say: 'West edge' });
    expect(t.asked.some((a) => a.title === 'By which edge do the Bandits come?' && a.side === 1 - Number(t.s.scen.winner))).toBe(true);
    for (const u of came(t)) expect(u.sq % 36).toBe(0);
  });
});

describe('scn.greenmark-3: the endings', () => {
  const loot = (t: Scene, who: string, key: string): Scene => { if (t.s.ask?.point === 'act') t.end(); t.set((s) => { const u = s.units[t.id(who)]; u.ap = 3; u.acted = false; }).use(who, key, 'loot'); return t.end(); };
  const bonus = (t: Scene, side: 0 | 1): number => (((t.end_!.detail as never as { accounts: { lines: { why: string; n: number }[] }[] }).accounts[side].lines.find((l) => l.why === 'Trade Route bonus'))?.n ?? 0);
  it(`scn.greenmark-3 (12229): it ends when the Captain is defeated and half the Wagons, rounded up, are looted by both parties together`, () => {
    const t = scene(S3, { mode: 'pvpve', size: 2 }).clear().fell('captain', 'A1');
    loot(t, 'A1', 'w1');
    expect(t.end_).toBeNull();
    loot(t, 'B1', 'w2');
    expect(t.end_).toMatchObject({ why: 'The Toll Captain is defeated, and enough Stolen Wagons are looted.' });
    // Nobody looted 2 alone, so nobody has the bonus.
    expect([bonus(t, 0), bonus(t, 1)]).toEqual([0, 0]);
  });
  it(`scn.greenmark-3 (12232): the party that defeated the Captain and looted 2 of 3 Wagons itself adds 3 x (2 + 4 x APL)`, () => {
    const t = scene(S3, { mode: 'pvpve', size: 2 }).clear();
    loot(t, 'A1', 'w1'); loot(t, 'A1', 'w3');
    t.fell('captain', 'A2').judge();
    expect([bonus(t, 0), bonus(t, 1)]).toEqual([18, 0]);
    expect(t.end_!.winner).toBe(0);
    // With the Captain defeated by the other party, the looter has none.
    const u = scene(S3, { mode: 'pvpve', size: 2 }).clear();
    loot(u, 'A1', 'w1'); loot(u, 'A1', 'w3');
    u.fell('captain', 'B1').judge();
    expect([bonus(u, 0), bonus(u, 1)]).toEqual([0, 0]);
  });
  it(`scn.greenmark-3 (12234): equal totals go to the party that dealt the killing blow, and with none it is a draw`, () => {
    // The Captain's CV is 12 at APL 1.
    const t = scene(S3, { mode: 'pvpve', size: 2 }).clear().fell('captain', 'B1').ops('A1', [{ op: 'coins', n: 12, kind: 'loot' }]).until(9);
    expect(t.end_).toMatchObject({ winner: 1, coins: [12, 12], why: 'Round 8 is over.' });
    expect(scene(S3, { mode: 'pvpve' }).clear().until(9).end_).toMatchObject({ winner: -1, grade: 'draw' });
    expect(scene(S3, { mode: 'pvpve' }).clear().ops('B1', [{ op: 'coins', n: 1, kind: 'loot' }]).until(9).end_).toMatchObject({ winner: 1, grade: 'win' });
  });
  it(`scn.greenmark-3 (12227): no escape in competitive play, and any edge in solo play`, () => {
    expect(() => scene(S3, { mode: 'pvpve' }).clear().leave('A1')).toThrow(/no way out/);
    expect(scene(S3).clear().leave('A1').end_).toBeNull();
  });
  it(`scn.greenmark-3 (12175): solo victory needs the Captain, half the Wagons placed, and half the party out`, () => {
    // 4 Heroes: 3 Wagons, 2 to loot, 2 to get out.
    const t = scene(S3, { size: 4 }).clear().fell('captain', 'A1');
    loot(t, 'A1', 'w1'); loot(t, 'A2', 'w2');
    expect(t.end_).toBeNull();
    t.leave('A1');
    expect(t.end_).toBeNull();
    t.leave('A2');
    expect(t.end_).toMatchObject({ winner: 0, grade: 'major' });
    expect(bonus(t, 0)).toBe(18);
    // 1 Hero: 1 Wagon, looted.
    const u = scene(S3, { size: 1 }).clear().fell('captain', 'A1');
    loot(u, 'A1', 'w2');
    expect(u.leave('A1').end_).toMatchObject({ grade: 'major' });
  });
  it(`scn.greenmark-3 (12175): solo is lost after Round 8, and leaving without the objective is a Withdrawal`, () => {
    expect(scene(S3).clear().until(9).end_).toMatchObject({ grade: 'catastrophe' });
    expect(scene(S3).clear().leave('A1').leave('A2').end_).toMatchObject({ grade: 'withdrawal' });
    expect(scene(S3).clear().fell('captain', 'A1').leave('A1').leave('A2').end_).toMatchObject({ grade: 'withdrawal' });
  });
  it(`scn.greenmark-3 (12163): the goals and the panel follow the Captain and the Wagons`, () => {
    const t = scene(S3, { mode: 'pvpve' }).clear(), goals = (): Goal[] => t.j.def.goals!(t.j, 0);
    expect(goals().map((g) => g.k).sort()).toEqual(['kill', 'use', 'use', 'use']);
    loot(t, 'A1', 'w1');
    t.fell('captain', 'A2');
    expect(goals().map((g) => g.k)).toEqual(['use', 'use']);
    expect(t.j.def.judge.progress!(t.j).slice(0, 2)).toEqual([{ label: 'The Toll Captain is defeated', n: 1, of: 1 }, { label: 'Stolen Wagons looted', n: 1, of: 2 }]);
  });
  everySize(S3);
});

/* ---------------------------------------------------------------- Scenario 4 */

const quiet = (o: object = {}): Scene => scene(S4, o).clear(true);
/** A square of the central section, which holds Bundle 1. */
const webs = (t: Scene) => t.s.zones.filter((z) => z.name === 'Webbed Section');
const act = (t: Table, who: string): void => { t.set((s) => { const u = s.units[t.id(who)]; u.ap = 3; u.acted = false; }); };

describe('scn.greenmark-4: the board', () => {
  for (const [mode, size, n] of [['pve', 1, 1], ['pve', 2, 2], ['pve', 3, 3], ['pve', 4, 3], ['pvpve', 1, 3], ['pvpve', 4, 3]] as const)
    it(`scn.greenmark-4 (12258): ${n} Silk Bundles for ${size} a side, ${mode}, each in its own Webbed Section, and 2 Chests with Disadvantage`, () => {
      const t = scene(S4, { mode, size }), b = t.j.objs('silk');
      expect(b).toHaveLength(n);
      const home = b.map((o) => webs(t).findIndex((z) => z.cells.includes(o.sq)));
      expect(new Set(home).size).toBe(n);
      expect(home).not.toContain(-1);
      for (const x of b) for (const y of b) if (x !== y) expect(t.gap(x.sq, y.sq)).toBeGreaterThanOrEqual(4);
      const c = t.j.objs('chest');
      expect(c.map((o) => [o.x?.n, o.x?.mode])).toEqual([[1, 'dis'], [1, 'dis']]);
      for (const o of c) { const [x, y] = xy(t, o.sq); expect(Math.min(x, y, 35 - x, 35 - y)).toBeGreaterThanOrEqual(8); }
      expect(webs(t).length).toBeGreaterThanOrEqual(5);
      expect(webs(t).length).toBeLessThanOrEqual(7);
    });
  it(`scn.greenmark-4 (12279): the Broodmother and 2 Tarantulas within 2" are Awake, and 2 more rest in a web`, () => {
    const t = scene(S4, { size: 4 });
    expect(t.gap('brood', 'b1')).toBeLessThanOrEqual(1);
    const boss = t.s.groups[t.u('brood').group - 1], rest = t.s.groups[t.u('brood').group];
    expect([boss.awake, boss.units.length, rest.awake, rest.units.length]).toEqual([true, 3, false, 2]);
    for (const k of ['escort1', 'escort2']) expect(t.gap(k, 'brood')).toBeLessThanOrEqual(2);
    for (const i of rest.units) expect(webs(t).some((z) => z.cells.includes(t.s.units[i].sq))).toBe(true);
    const g1 = t.s.groups.filter((x) => x.x?.rnd);
    expect(g1.every((x) => !x.awake)).toBe(true);
  });
  it(`scn.greenmark-4 (12279): with one Bundle the resting pair is in the section farthest from the central one`, () => {
    const t = scene(S4, { size: 1 }), rest = t.s.groups[t.u('brood').group];
    const far = Math.max(...webs(t).flatMap((z) => z.cells).map((q) => t.gap(q, 'b1')));
    const home = webs(t).find((z) => z.cells.some((q) => t.gap(q, 'b1') === far))!;
    for (const i of rest.units) expect(Math.min(...home.cells.map((q) => t.gap(t.s.units[i].sq, q)))).toBeLessThanOrEqual(1);
  });
  it(`mon.broodmother-spider (12264): HP, AV, LVL, CV, Speed, and Size follow Party Size and APL`, () => {
    // (5 x size x (5 + APL)) / 2, 2 + APL/3, APL + 2 between 4 and 8, 3 x (2 + 4 x APL), 6" and Climb 6", Large.
    const of = (size: number, lvl: number) => { const u = scene(S4, { size, lvl }).u('brood'); return [u.hpMax, u.av, u.lvl, u.mon!.cv, u.spd / 2, u.sz]; };
    expect(of(1, 1)).toEqual([15, 2, 4, 18, 6, 2]);
    expect(of(4, 1)).toEqual([60, 2, 4, 18, 6, 2]);
    expect(of(2, 3)).toEqual([40, 3, 5, 42, 6, 2]);
    expect(of(3, 9)).toEqual([105, 5, 8, 114, 6, 2]);
  });
});

describe('the Broodmother', () => {
  const den = (who: Record<string, unknown>, rows: string[]): Table => field(rows, { M: { m: BROOD }, ...who });
  const hero = { plain: [0, 0, 0, 0], hp: 40 };
  it(`mon.broodmother-spider.venomous-fangs (12271): 1d10 + APL/2 piercing`, () => {
    const t = den({ A: { ...hero, cond: { immobilized: true } } }, ['MA', '..']);
    t.set((s) => { s.apl = 4; }).dice([10, 6, 'Fangs'], [20, 20]).start('M');
    expect(t.u('A').hp).toBe(40 - 6 - 2);
  });
  it(`mon.broodmother-spider.potent-poison (12275): damage asks a STR Check, and a failure is Poisoned [d6]`, () => {
    const go = (die: number) => { const t = den({ A: { ...hero, cond: { immobilized: true } } }, ['MA', '..']); t.dice([10, 6], [20, die]).start('M'); return t.u('A').cond.find((c) => c.c === 'poisoned'); };
    expect(go(2)).toMatchObject({ d: 6 });
    expect(go(19)).toBeUndefined();
  });
  it(`mon.broodmother-spider.web-barrage (12276): a Primary Target within 8" and everybody within 2" of them are Immobilized, with no Check, and the area is webbed`, () => {
    const t = den({ A: hero, B: hero, C: hero }, ['M......A.B...C', '..............']);
    t.set((s) => { s.units[t.id('M')].mon!.lastHit = t.id('A'); });
    t.free().start('M');
    expect([has(t, 'A', 'immobilized'), has(t, 'B', 'immobilized'), has(t, 'C', 'immobilized'), has(t, 'M', 'immobilized')]).toEqual([true, true, false, false]);
    expect(t.evs('check').filter((e) => e.ab === 'DEX')).toHaveLength(0);
    const z = t.s.zones.filter((x) => x.name === 'Webbed Section');
    expect(z).toHaveLength(1);
    expect(z[0].cells).toContain(t.u('A').sq);
    expect(z[0].cells).not.toContain(t.u('C').sq);
  });
  it(`mon.broodmother-spider.web-barrage (12276): none beyond 8", nor on a target that is Immobilized already`, () => {
    for (const [rows, x] of [[['M..........A', '............'], {}], [['M....A', '......'], { cond: { immobilized: true } }]] as const) {
      const t = den({ A: { ...hero, ...x } }, [...rows]);
      t.free().start('M');
      expect(t.s.zones.filter((z) => z.name === 'Webbed Section')).toHaveLength(0);
    }
  });
  it(`mon.broodmother-spider.web-barrage (12276): at 8" exactly, and not at 9"`, () => {
    for (const [rows, n] of [[['M........A..', '............'], 1], [['M.........A.', '............'], 0]] as const) {
      const t = den({ A: hero }, [...rows]);
      t.set((s) => { s.units[t.id('A')].cond = []; }).free().start('M');
      expect([rows[0].length, t.s.zones.filter((z) => z.name === 'Webbed Section').length]).toEqual([12, n]);
    }
  });
  it(`mon.broodmother-spider.web-barrage (12276): the area is a Webbed Section: it asks a DEX Check of who comes in later, and fire clears it`, () => {
    const t = den({ A: hero, B: hero }, ['M.....A........B', '................']);
    t.set((s) => { s.units[t.id('M')].mon!.lastHit = t.id('A'); });
    t.free().start('M').end();
    const z = t.s.zones.find((x) => x.name === 'Webbed Section')!, w = t.s.map.w, edge = Math.max(...z.cells.filter((c) => c < w));
    t.set((s) => { for (const u of s.units) u.cond = []; const b = s.units[t.id('B')]; b.sq = edge + 1; b.ap = 3; b.acted = false; });
    t.start('B').dice([20, 1]).move(edge % w, 0);
    expect([has(t, 'B', 'immobilized'), t.left]).toEqual([true, 0]);
    t.dice([4, 2], [4, 2], [4, 2], [4, 2]).run((g) => g.push('dmg', { u: t.id('B'), sid: -1, by: -1, r: { by: [['fire', 1]], crit: false }, plain: true } as never));
    expect(t.s.zones.filter((x) => x.name === 'Webbed Section')).toHaveLength(0);
  });
  it(`mon.broodmother-spider.web-walker (12277): the webs that she lays cost her nothing, and cost others double`, () => {
    const t = den({ A: hero }, ['M........A....', '..............']);
    t.set((s) => { s.units[t.id('M')].mon!.lastHit = t.id('A'); });
    t.free().start('M');
    const z = t.s.zones.find((x) => x.name === 'Webbed Section')!, left = Math.min(...z.cells.map((c) => c % t.s.map.w));
    const cost = (who: string, x: number, step: number): number => {
      t.set((s) => { for (const u of s.units) { u.cond = []; u.sq = u.id === t.id('A') ? t.s.map.w - 1 : 0; } s.units[t.id(who)].sq = x; if (who === 'M') s.units[t.id('A')].sq = t.s.map.w - 1; else s.units[t.id('M')].sq = 0; s.units[t.id(who)].ap = 3; s.units[t.id(who)].acted = false; });
      return legal.pathInfo(t.s, t.u(who), 'walk', [[x + step, 'w']])!.cost;
    };
    // The Broodmother is 2 squares wide: her front enters the webs. A Hero pays 2" for the square, and she pays 1".
    expect(cost('A', left - 1, 1)).toBe(4);
    expect(cost('M', left - 2, 1)).toBe(2);
  });
  it(`mon.broodmother-spider.target-priority (12268): a Hero who is harvesting, or attacking an accompanying Tarantula, is preferred`, () => {
    const pref = (t: Scene, who: string): number => priority(t.s, t.u('brood'), t.u(who))!;
    const t = quiet({ size: 2 });
    const u = scene(S4, { size: 2 }).clear();
    expect([pref(t, 'A1'), pref(t, 'A2')]).toEqual([0, 0]);
    t.put('A2', 'b2').start('A2').free().use('A2', 'b2', 'harvest').end();
    expect([pref(t, 'A1'), pref(t, 'A2')]).toEqual([0, 1]);
    u.put('escort1', u.u('A2').sq + 1); act(u, 'A2'); u.start('A2').act('attack:0', 'escort1').end();
    expect([pref(u, 'A1'), pref(u, 'A2')]).toEqual([0, 1]);
    // A resting Tarantula elsewhere does not count.
    const v = scene(S4, { size: 2 }).clear(), other = v.s.units.find((x) => x.key === 'mon.giant-tarantula' && !x.x?.key && x.at === 'in')!;
    v.put('A2', other.sq + 1); act(v, 'A2'); v.start('A2').act('attack:0', other.id).end();
    expect(pref(v, 'A2')).toBe(0);
  });
  it(`mon.broodmother-spider.target-priority (12268): the preferred Hero is taken before a nearer one`, () => {
    const t = den({ A: hero, B: hero }, ['M.A..B......', '............']);
    t.set((s) => { (s.scen as Record<string, unknown>).$did = { silk: [[t.id('B'), s.round]] }; s.units[t.id('B')].acted = true; });
    t.free().start('M');
    expect(t.u('M').mon!.primary).toBe(t.id('B'));
  });
});

describe('scn.greenmark-4: the webs', () => {
  /** A1 two squares north of the central section, ready to walk in. */
  const beside = (size = 2) => {
    const t = quiet({ size }), z = webs(t).find((x) => x.cells.includes(t.obj('b1').sq))!, top = Math.min(...z.cells), w = t.s.map.w;
    t.put('A1', top - w);
    return { t, z, into: top, w };
  };
  it(`scn.greenmark-4.webbed-sections-movement-penalty (12289): entering asks a DEX Check, and a failure is Immobilized`, () => {
    for (const [die, stuck] of [[2, true], [19, false]] as const) {
      const { t, into, w } = beside();
      t.start('A1').dice([20, die]).move(into % w, Math.floor(into / w));
      expect([has(t, 'A1', 'immobilized'), t.left]).toEqual([stuck, 0]);
    }
  });
  it(`scn.greenmark-4.webbed-sections-movement-penalty (12289): a failure stops the movement there`, () => {
    const { t, into, w } = beside();
    t.start('A1').dice([20, 2]);
    t.move(into % w, Math.floor(into / w) + 1);
    expect(t.u('A1').sq).toBe(into);
  });
  it(`scn.greenmark-4.webbed-sections-movement-penalty (12289): ending an activation in one asks again`, () => {
    const { t, into } = beside();
    t.put('A1', into).start('A1').dice([20, 2]).end();
    expect([has(t, 'A1', 'immobilized'), t.left]).toEqual([true, 0]);
  });
  it(`scn.greenmark-4.webbed-sections-movement-penalty (12289): a Monster succeeds on it without rolling (529), and the Broodmother is not asked`, () => {
    const t = scene(S4, { size: 4 }), q = t.obj('b1').sq;
    t.put('brood', q);
    t.dice().start('brood').end().put('escort1', q).start('escort1').end();
    expect([has(t, 'brood', 'immobilized'), has(t, 'escort1', 'immobilized')]).toEqual([false, false]);
  });
  const stuck = () => {
    const x = beside();
    x.t.put('A1', x.into).start('A1').dice([20, 2]).end().free();
    return x;
  };
  it(`scn.greenmark-4.webbed-sections-movement-penalty (12289): the one caught cuts free for 1 AP with a STR or DEX Check, and ends outside that section`, () => {
    const { t, z } = stuck();
    act(t, 'A1');
    t.start('A1');
    const ap = t.u('A1').ap, btn = `ability:${WEBBED}#act.free`;
    t.say('STR').dice([20, 1]).act(btn, 'A1');
    expect([has(t, 'A1', 'immobilized'), ap - t.u('A1').ap]).toEqual([true, 1]);
    t.free().say('STR').act(btn, 'A1');
    for (let i = 0; i < 40 && has(t, 'A1', 'immobilized'); i++) { act(t, 'A1'); t.say('STR').act(btn, 'A1'); }
    expect(has(t, 'A1', 'immobilized')).toBe(false);
    expect(z.cells).not.toContain(t.u('A1').sq);
    expect(t.no(btn, 'A1')).toBeTruthy();
  });
  it(`scn.greenmark-4.webbed-sections-movement-penalty (12289): an adjacent ally can cut them free, and one far off cannot`, () => {
    const { t, z, w } = stuck();
    t.put('A2', t.u('A1').sq - w);
    act(t, 'A2');
    t.start('A2');
    for (let i = 0; i < 40 && has(t, 'A1', 'immobilized'); i++) { act(t, 'A2'); t.say('STR').act(`ability:${WEBBED}#act.free@${t.id('A1')}`, 'A1'); }
    expect(has(t, 'A1', 'immobilized')).toBe(false);
    expect(z.cells).not.toContain(t.u('A1').sq);
    const u = stuck();
    u.t.put('A2', 0);
    act(u.t, 'A2');
    u.t.start('A2');
    expect(u.t.no(`ability:${WEBBED}#act.free@${u.t.id('A1')}`, 'A1')).toBeTruthy();
  });
  it(`scn.greenmark-4.flammable-webs (12299): fire damage clears the section, and those inside take 1d4 fire`, () => {
    const t = quiet({ size: 2 }), z = webs(t).find((x) => x.cells.includes(t.obj('b1').sq))!, n = webs(t).length;
    t.put('A1', z.cells[0]).put('A2', z.cells[z.cells.length - 1]);
    const hp = [t.u('A1').hp, t.u('A2').hp];
    t.dice([4, 3], [4, 2]).ops('A1', [{ op: 'damage', to: 'self', roll: '2', type: 'fire' }]);
    expect(webs(t)).toHaveLength(n - 1);
    expect(t.s.zones.some((x) => x.id === z.id)).toBe(false);
    // The marker is removed: the ground there burns no more, and is still the floor of the Ravine.
    const q = z.cells[0];
    expect(t.s.patches.some((x) => x.cells.includes(q) && x.raze)).toBe(true);
    expect([hp[0] - t.u('A1').hp, hp[1] - t.u('A2').hp].map((d) => d > 0)).toEqual([true, true]);
    expect(t.left).toBe(0);
  });
  it(`scn.greenmark-4.flammable-webs (12299): damage of another type leaves the section`, () => {
    const t = quiet({ size: 2 }), z = webs(t)[webs(t).length - 1], n = webs(t).length, q = z.cells[0];
    t.put('A1', 0);
    t.put('A1', q).ops('A1', [{ op: 'damage', to: 'self', roll: '1', type: 'ice' }]);
    expect(webs(t)).toHaveLength(n);
  });
});

describe('scn.greenmark-4: the Silk', () => {
  const harvest = (die: number): Scene => {
    const t = quiet({ size: 2 }).put('A1', 'b2');
    t.start('A1').dice([20, die]);
    const ap = t.u('A1').ap;
    t.use('A1', 'b2', 'harvest');
    expect(ap - t.u('A1').ap).toBe(2);
    return t;
  };
  it(`scn.greenmark-4.harvesting-silk (12293): a passed INT Check collects it, worth 3 x (2 + 4 x APL)`, () => {
    const t = harvest(19);
    expect([t.obj('b2').held, t.obj('b2').cv]).toEqual([t.id('A1'), 18]);
  });
  it(`scn.greenmark-4.harvesting-silk (12294): a failure damages it, worth 2 x (2 + 4 x APL), and it is carried`, () => {
    const t = harvest(5);
    expect([t.obj('b2').held, t.obj('b2').cv]).toEqual([t.id('A1'), 12]);
  });
  it(`scn.greenmark-4.harvesting-silk (12295): a natural 1 ruins it`, () => {
    const t = harvest(1);
    expect([t.obj('b2').gone, t.u('A1').carry.length]).toEqual([true, 0]);
  });
  it(`scn.greenmark-4.ruined-bundles (12297): a ruined Bundle is neither carried nor claimed`, () => {
    const t = harvest(1);
    t.dice([20, 20]);
    expect(t.j.extracted('silk', 0)).toHaveLength(0);
    t.leave('A1');
    expect(t.j.extracted('silk', 0)).toHaveLength(0);
    expect(t.coins()).toBe(0);
  });
  it(`scn.greenmark-4.harvesting-silk (12291): a dropped Bundle is picked up as any carried objective is, and keeps its worth`, () => {
    const t = harvest(5);
    t.dice([20, 20]).end().free().fell('A1');
    expect(t.obj('b2').held).toBe(-1);
    t.put('A2', 'b2').start('A2').act(`interact:${t.obj('b2').id}:core.carry#act.take`);
    expect([t.obj('b2').held, t.obj('b2').cv]).toEqual([t.id('A2'), 12]);
  });
});

describe('scn.greenmark-4: the endings', () => {
  const take = (t: Scene, who: string, key: string, die = 19): Scene => { if (t.s.ask?.point === 'act') t.end(); act(t, who); t.put(who, key).start(who).dice([20, die], [20, die]).use(who, key, 'harvest'); return t.dice([20, 20]).end().free(); };
  it(`scn.greenmark-4 (12303): the party with the most Coin Value in Silk wins when every Bundle is out or ruined, whatever else it holds`, () => {
    const t = quiet({ mode: 'pvpve', size: 2 }).ops('A1', [{ op: 'coins', n: 500, kind: 'loot' }]);
    take(t, 'A1', 'b1', 5); take(t, 'B1', 'b2'); take(t, 'B2', 'b3', 1);
    t.leave('A1');
    expect(t.end_).toBeNull();
    t.leave('B1');
    expect(t.end_).toMatchObject({ winner: 1, why: 'Every Silk Bundle has been escaped with or ruined.' });
  });
  it(`scn.greenmark-4 (12303): it ends when all surviving Heroes of a party have escaped`, () => {
    const t = quiet({ mode: 'pvpve', size: 2 });
    take(t, 'A1', 'b1');
    t.leave('A1');
    expect(t.end_).toBeNull();
    // R-59: Knocked Out, A2 still lives.
    t.fell('A2').judge();
    expect(t.end_).toBeNull();
    t.set((s) => { s.units[t.id('A2')].at = 'dead'; }).judge();
    expect(t.end_).toMatchObject({ winner: 0, why: 'Every surviving Hero of a party has escaped.' });
  });
  it(`scn.greenmark-4 (12303): the killer of the Broodmother gains 2 x (2 + 4 x APL), which breaks a tie in Silk but does not count as Silk`, () => {
    const t = scene(S4, { mode: 'pvpve', size: 2 }).clear().fell('brood', 'B1');
    take(t, 'A1', 'b1'); t.leave('A1'); t.fell('A2').set((s) => { s.units[t.id('A2')].at = 'dead'; }).judge();
    expect(t.end_).toMatchObject({ winner: 0 });
    // CV 18 and the reward of 12.
    expect(t.end_!.coins[1]).toBe(30);
    const u = scene(S4, { mode: 'pvpve', size: 2 }).clear().fell('brood', 'B1').until(9);
    expect(u.end_).toMatchObject({ winner: 1, why: 'Round 8 is over.' });
  });
  it(`scn.greenmark-4 (12305): with equal Silk the most total Coins wins, and nothing at all is a draw`, () => {
    expect(quiet({ mode: 'pvpve' }).ops('A1', [{ op: 'coins', n: 1, kind: 'loot' }]).until(9).end_).toMatchObject({ winner: 0, grade: 'win' });
    expect(quiet({ mode: 'pvpve' }).until(9).end_).toMatchObject({ winner: -1, grade: 'draw' });
  });
  it(`scn.greenmark-4 (12252): solo victory is half the Bundles out, rounded up, and half the party`, () => {
    // 4 Heroes: 3 Bundles, so 2.
    const t = quiet({ size: 4 });
    take(t, 'A1', 'b1'); take(t, 'A2', 'b2', 5);
    t.leave('A1');
    expect(t.end_).toBeNull();
    t.leave('A2');
    expect(t.end_).toMatchObject({ winner: 0, grade: 'major', coins: [30, 0] });
  });
  it(`scn.greenmark-4 (12252): solo is lost when too few Bundles are left, after Round 8, or as a Withdrawal`, () => {
    const t = quiet({ size: 4 });
    take(t, 'A1', 'b1', 1);
    expect(t.end_).toBeNull();
    take(t, 'A2', 'b2', 1);
    expect(t.end_).toMatchObject({ grade: 'catastrophe', why: 'Too few Spider Silk Bundles are left.' });
    expect(quiet().until(9).end_).toMatchObject({ grade: 'catastrophe' });
    expect(quiet().leave('A1').leave('A2').end_).toMatchObject({ grade: 'withdrawal' });
  });
  it(`scn.greenmark-4 (12240): the goals go from harvest to extraction, and to stopping the bearer`, () => {
    const t = quiet({ mode: 'pvpve', size: 2 }), goals = (side: 0 | 1): Goal[] => t.j.def.goals!(t.j, side);
    expect(goals(0).filter((g) => g.k === 'use' && g.worth === 18)).toHaveLength(3);
    take(t, 'A1', 'b1');
    expect(goals(0)).toContainEqual({ k: 'exit', who: t.id('A1'), worth: 18 });
    expect(goals(1)).toContainEqual({ k: 'deny', obj: t.obj('b1').id, u: t.id('A1'), worth: 18 });
  });
  everySize(S4);
});
