// The Crystal Harvest (12926) and The Chasm Crossing (12992), with their Monsters. Expected values are from the manuscript.
import { beforeAll, describe, expect, it } from 'vitest';
import { everySize, load, scene, type Scene } from './kit.ts';
import { distHalf, fits, inPit } from '../../src/engine/geom.ts';
import { flag, mods } from '../../src/engine/query.ts';
import { G2, lightOf, view } from '../../src/engine/space.ts';

const H = 'scn.undermarches-1', C = 'scn.undermarches-2', L = 'mon.alpha-crystal-lurker', ST = 'mon.chasm-stalker';
beforeAll(async () => { await load('scn-undermarches-1'); });

const has = (t: Scene, who: string, c: string): boolean => t.u(who).cond.some((x) => x.c === c);
const xy = (t: Scene, q: number): [number, number] => [q % t.s.map.w, (q / t.s.map.w) | 0];
const at = (t: Scene, x: number, y: number): number => y * t.s.map.w + x;
/** Stands somebody exactly there. */
const stand = (t: Scene, who: string | number, x: number, y: number): Scene => t.set((s) => { const u = s.units[t.id(who)]; u.sq = at(t, x, y); u.at = 'in'; u.z = 0; });
/** A free square beside another, orthogonally, on the same ground. */
const beside = (t: Scene, q: number, skip: number[] = []): [number, number] => {
  const [x, y] = xy(t, q), g = G2(t.s);
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const p = at(t, x + dx, y + dy); if (g.type[p] < 2 && !skip.includes(p) && !t.s.units.some((u) => u.at === 'in' && u.sq === p)) return [x + dx, y + dy]; }
  throw new Error('no room');
};
const cluster = (t: Scene, i = 0) => t.s.objs.filter((o) => o.kind === 'cluster')[i];
/** Harvests a Node with a passed INT Check and no cave-in. */
const harvest = (t: Scene, who: string, key: string, d6 = 4): Scene => { const two = t.u(who).rules.some((r) => r.r === 'bg.scholar'); t.dice([20, 19], ...(two ? [[20, 19] as [number, number]] : []), [6, d6]); t.use(who, key, 'harvest'); t.free(); if (t.s.ask?.point === 'act') t.end(); return t; };
const fresh = (t: Scene, who: string): Scene => t.set((s) => { const u = s.units[t.id(who)]; u.ap = u.apMax; u.acted = false; });
/** Puts two squares of open ground far from everything, for a duel. */
const arena = (t: Scene): [number, number][] => t.s.map.features.find((f) => f.id === 'mc1')!.cells.filter((q) => G2(t.s).type[q] === 0).map((q) => xy(t, q));
/** The west end of a clear stretch of open ground, 9 squares long and 7 wide, on the far side of the Chasm or anywhere. */
const clearing = (t: Scene): [number, number] => { const g = G2(t.s); for (let y = 6; y < 33; y++) for (let x = 2; x < 26; x++) { let ok = true; for (let dy = -6; dy <= 1; dy++) for (let dx = -1; dx <= 8; dx++) { const q = at(t, x + dx, y + dy); if (g.type[q] !== 0 || inPit(g, q, 1) || t.s.units.some((u) => u.at === 'in' && u.sq === q)) ok = false; } if (ok) return [x, y]; } throw new Error('no clearing'); };

describe('scn.undermarches-1: the board', () => {
  for (const [mode, size] of [['pve', 1], ['pve', 2], ['pve', 3], ['pve', 4], ['pvpve', 1], ['pvpve', 4]] as const)
    it(`scn.undermarches-1 (12926): laid out for ${size} a side, ${mode}`, () => {
      for (let seed = 1; seed <= 4; seed++) {
        const t = scene(H, { mode, size, seed });
        const n = t.s.objs.filter((o) => o.kind === 'node');
        // 12938, 10.6.9: 5 Nodes, scaled by the party in solo play; the central one first, then the Main Caverns.
        expect(n.length).toBe(mode === 'pve' ? Math.ceil((5 * size) / 4) : 5);
        expect(n[0].key).toBe('n0');
        expect(['n1', 'n2']).toContain(n[1].key);
        expect(t.s.objs.filter((o) => o.kind === 'chest').map((o) => o.x?.mode)).toEqual(['dis', 'dis']);
        // 12946: a dark cavern with 2 or 3 patches that shine 2".
        const fu = t.s.objs.filter((o) => o.name === 'Glowing Fungi Patch');
        expect([2, 3]).toContain(fu.length);
        expect(fu.map((o) => o.x?.light)).toEqual(fu.map(() => 2));
        expect(t.s.map.dark).toBe(true);
        // 12968: Awake, within 1" of the central Node.
        expect(t.gap('lurker', 'n0')).toBeLessThanOrEqual(1.5);
        expect(t.s.groups[t.u('lurker').group - 1].awake).toBe(true);
        // 12972 to 12974.
        const rnd = t.s.groups.filter((g) => g.x?.rnd);
        // RC531 13076: "Place within 4\" of one Crystal Node (not the central one)", measured from the nearest square of a Large Monster too.
        const first = t.s.units[rnd[0].units[0]];
        expect(Math.min(...n.slice(1).map((o) => distHalf(t.s.map.w, first.sq, first.sz, o.sq, 1) / 2))).toBeLessThanOrEqual(4);
        expect(rnd.slice(0, 2).map((g) => g.awake)).toEqual([false, false].slice(0, rnd.length));
        if (rnd.length > 2) { expect([rnd[2].x?.round, t.s.units[rnd[2].units[0]]?.at ?? 'reserve']).toEqual([3, expect.not.stringMatching(/^in$/)]); t.clear(); }
        // 12976: opposite corners.
        for (const u of t.j.heroes(0)) expect(t.s.map.zones[t.s.scen.zone ? (t.s.scen.zone as string[])[0] : 'A']).toContain(u.sq);
        if (mode === 'pvpve') for (const a of t.j.heroes(0)) for (const b of t.j.heroes(1)) expect(t.gap(a.sq, b.sq)).toBeGreaterThan(20);
      }
    });
  it('scn.undermarches-1 (12926): the Collapse is the Pressure Clock of solo play, and Round 8 is the last', () => {
    expect(scene(H).s.scen.clock).toBe('clock.collapse');
    expect(scene(H).j.def.rounds).toBe(8);
  });
});

describe('mon.alpha-crystal-lurker', () => {
  it('mon.alpha-crystal-lurker (12950): HP 5 x Party Size x (3 + APL) / 2, AV 2 + APL/3, Level APL within 3 to 6, CV 2 x (2 + 4 x APL), Speed 5 with Climb 5', () => {
    const a = scene(H, { size: 2, lvl: 3 }).u('lurker'), b = scene(H, { size: 2, lvl: 1 }).u('lurker');
    expect([a.hp, a.av, a.lvl, a.spd]).toEqual([30, 3, 3, 10]);
    expect(a.rules.map((r) => r.r)).toContain('mon.alpha-crystal-lurker.move');
    expect([b.hp, b.av, b.lvl]).toEqual([20, 2, 3]);
  });
  it('mon.alpha-crystal-lurker.target-priority (12958): a Hero who carries a Cluster, or who was harvesting, before a weaker one', () => {
    for (const how of ['carry', 'try'] as const) {
      const t = scene(H, { size: 2, lvl: 3, rec: { A1: { items: [] }, A2: { items: [] } } }).clear();
      if (how === 'carry') harvest(t, 'A1', 'n0');
      else { t.dice([20, 1], [20, 1]); t.use('A1', 'n0', 'harvest'); t.free().end(); }
      const l = beside(t, t.u('lurker').sq), m = beside(t, t.u('lurker').sq, [at(t, ...l)]);
      stand(t, 'A1', ...l); stand(t, 'A2', ...m);
      t.set((s) => { s.units[t.id('A2')].hp = 3; s.units[t.id('A1')].hp = 12; });
      t.start('lurker');
      expect(t.last.filter((e) => e.t === 'ai').map((e) => [e.prim, e.why])).toContainEqual([t.id('A1'), 'priority']);
    }
  });
  it('mon.alpha-crystal-lurker.crystal-shard-claws (12961): 1d8 + APL/2 piercing', () => {
    const t = scene(H, { size: 1, lvl: 4, rec: { A1: { items: [] } } }).clear();
    t.set((s) => { s.units[t.id('A1')].hp = 40; s.units[t.id('A1')].av = 0; });
    stand(t, 'A1', ...beside(t, t.u('lurker').sq));
    t.dice([20, 20, 'SPI'], [8, 5]);
    const n = t.ev.length;
    t.start('lurker');
    const d = t.ev.slice(n).filter((e) => e.t === 'damage');
    expect(d.map((e) => [e.n, e.types ?? e.type])).toEqual([[7, 'piercing']]);
  });
  it('mon.alpha-crystal-lurker.crystal-camouflage (12965): beside a Node, attacks against them roll their damage with Disadvantage; away from every Node they do not', () => {
    const t = scene(H, { size: 2 }).clear();
    const dis = (): boolean => flag(t.s, 'defDis', t.id('lurker'), { by: t.id('A1'), src: { k: 'attack', ent: 'act.attack', by: t.id('A1'), tg: [t.id('lurker')], aff: [] } as never });
    expect(dis()).toBe(true);
    const far = arena(t).find(([x, y]) => t.s.objs.filter((o) => o.kind === 'node').every((o) => distHalf(t.s.map.w, at(t, x, y), 1, o.sq, 1) > 8))!;
    stand(t, 'lurker', ...far);
    expect(dis()).toBe(false);
  });
  it('mon.alpha-crystal-lurker.crystal-camouflage (12965): a Hero who attacks them beside a Node rolls the damage with Disadvantage, and so beside a crystal feature', () => {
    for (const where of ['node', 'open', 'crystal'] as const) {
      const t = scene(H, { size: 2, rec: { A1: { items: [{ e: 'wpn.longsword', q: 1, slot: 'main' as const }, { e: 'gear.torch', q: 1, slot: 'off' as const }] } } }).clear();
      if (where !== 'node') t.set((s) => { for (const o of s.objs) if (o.kind === 'node') o.sq = 0; });
      // A feature of crystal under their feet stands for the "crystal terrain feature" that this map does not have.
      if (where === 'crystal') t.set((s) => { const q = s.units[t.id('lurker')].sq; s.map = { ...s.map, features: s.map.features.map((f) => (f.cells.includes(q) ? { ...f, sem: [...(f.sem ?? []), 'crystal'] } : f)) }; });
      stand(t, 'A1', ...beside(t, t.u('lurker').sq));
      t.free().start('A1').act('attack:0', 'lurker');
      const r = t.evs('damage.roll').at(-1);
      // A miss by Dodge is not possible: no Reaction was lined up for them.
      expect(JSON.stringify(r!.dis).includes('Crystal Camouflage'), where).toBe(where !== 'open');
    }
  });
  it('mon.alpha-crystal-lurker.resonating-hum (12966): only the next damage roll is spoiled, not the one after it', () => {
    const t = scene(H, { size: 2, rec: { A1: { items: [{ e: 'wpn.longsword', q: 1, slot: 'main' as const }, { e: 'gear.torch', q: 1, slot: 'off' as const }] }, A2: { items: [] } } }).clear();
    stand(t, 'A1', ...beside(t, t.u('lurker').sq));
    t.set((s) => { for (const o of s.objs) if (o.kind === 'node') o.sq = 0; for (const h of ['A1', 'A2']) s.units[t.id(h)].av = 9; });
    t.dice([20, 1, 'SPI'], [8, 2]);
    try { t.start('lurker'); } catch { /* the script ends after the Hum */ }
    t.free();
    const spoiled: boolean[] = [];
    for (let i = 0; i < 2; i++) {
      if (t.s.ask?.point === 'act') t.end();
      fresh(t, 'A1'); t.set((s) => { s.units[t.id('A1')].hp = 10; s.units[t.id('lurker')].hp = 30; });
      t.start('A1').act('attack:0', 'lurker');
      spoiled.push(JSON.stringify(t.evs('damage.roll').at(-1)!.dis).includes('Resonating Hum'));
    }
    expect(spoiled).toEqual([true, false]);
  });
  it('mon.alpha-crystal-lurker.resonating-hum (12966): each enemy within 4" makes a SPI Check; a failure spoils the next damage roll and the next Casting Check, one of each; then it must recharge 5-6', () => {
    const t = scene(H, { size: 3, rec: { A1: { items: [] }, A2: { items: [] }, A3: { items: [] } } }).clear(), [x, y] = xy(t, t.u('lurker').sq);
    stand(t, 'A1', ...beside(t, t.u('lurker').sq));
    // Along the corridor: solid rock stops the Hum (RC532 772).
    stand(t, 'A2', x + 4, y); stand(t, 'A3', x + 5, y);
    t.set((s) => { for (const h of ['A1', 'A2', 'A3']) { s.units[t.id(h)].hp = 40; s.units[t.id(h)].av = 9; } });
    t.dice([20, 1, 'SPI'], [20, 1, 'SPI'], [8, 2]);
    t.start('lurker');
    const rules = (w: string): number => t.evs('rule').filter((e) => e.u === t.id(w) && String(e.name).startsWith('Resonating Hum')).length;
    expect([rules('A1'), rules('A2'), rules('A3')]).toEqual([2, 2, 0]);
    expect(mods(t.s, 'dmgDis', t.id('A1')).length).toBe(1);
    expect(mods(t.s, 'castDis', t.id('A1')).length).toBe(1);
    // Recharge: a 4 does not restore it.
    t.free(); t.dice([6, 4, 'Recharge']);
    const n = t.ev.filter((e) => e.t === 'check').length;
    t.say(); fresh(t, 'lurker');
    try { t.start('lurker'); } catch { /* the script ends at the attack */ }
    expect(t.ev.filter((e) => e.t === 'check').length).toBe(n);
  });
});

describe('scn.undermarches-1: its rules', () => {
  it('scn.undermarches-1.ambient-darkness (12980): without a Light Source nobody sees beyond 2", even into light; with a torch they do', () => {
    for (const torch of [false, true]) {
      const rec = Object.fromEntries(['A1', 'A2', 'B1', 'B2'].map((h) => [h, { items: torch ? [{ e: 'gear.torch', q: 1, slot: 'off' as const }] : [] }]));
      let seen = false;
      for (let seed = 1; seed <= 6 && !seen; seed++) {
        const t = scene(H, { mode: 'pvpve', size: 2, seed, rec }).clear(true);
        // Somebody without Darkvision.
        const who = ['A1', 'A2', 'B1', 'B2'].find((h) => !mods(t.s, 'darkvision', t.id(h)).length);
        if (!who) continue;
        seen = true;
        const other = who === 'A1' ? 'A2' : 'A1';
        const cells = arena(t), [x, y] = cells.find(([x, y]) => [1, 2, 3, 4].every((d) => cells.some(([a, b]) => b === y && a - x === d)))!;
        stand(t, who, x, y); stand(t, other, x + 2, y);
        expect(view(t.s, t.u(who), t.u(other)), JSON.stringify([seed, who, t.u(who).cond])).toMatchObject({ ok: true });
        stand(t, other, x + 4, y);
        expect(lightOf(t.s, t.u(who)) > 0).toBe(torch);
        expect(view(t.s, t.u(who), t.u(other)).ok).toBe(torch);
      }
      expect(seen).toBe(true);
    }
  });
  it('scn.undermarches-1.harvesting-crystals (12982): Interact 2 AP and an INT Check; a Cluster worth 2 x (2 + 4 x APL), and the Node is gone', () => {
    const t = scene(H, { size: 2, lvl: 3 }).clear();
    t.put('A1', 'n0').start('A1');
    const ap = t.u('A1').ap;
    t.dice([20, 2]); t.use('A1', 'n0', 'harvest');
    expect([ap - t.u('A1').ap, t.u('A1').carry.length, t.obj('n0').gone ?? false]).toEqual([2, 0, false]);
    t.free().end(); fresh(t, 'A1');
    harvest(t, 'A1', 'n0');
    expect([t.u('A1').carry.length, cluster(t).cv, !!t.obj('n0').gone]).toEqual([1, 28, true]);
    expect(t.j.def.judge.progress!(t.j)[0]).toMatchObject({ n: 1, of: 3 });
    fresh(t, 'A2').put('A2', 'c1').start('A2');
    t.set((s) => { s.units[t.id('A2')].sq = t.obj('n0').sq; });
    expect(t.no(`interact:${t.obj('n0').id}:${H}.harvesting-crystals#act.harvest`)).toBeTruthy();
  });
  it('scn.undermarches-1.unstable-formations (12984): on a 1 the harvester and all within 1" make DEX Checks or take 1d8 blunt, one roll for all (R-267); farther away nobody, and on a 2 nothing', () => {
    for (const d6 of [1, 2]) {
      const t = scene(H, { size: 3, rec: { A1: { items: [] }, A2: { items: [] }, A3: { items: [] } } }).clear();
      t.put('A1', 'n0');
      const q = t.u('A1').sq, [x, y] = xy(t, q);
      stand(t, 'A2', ...beside(t, q, [t.u('lurker').sq]));
      stand(t, 'A3', x, y - 3); stand(t, 'lurker', x, y + 4);
      fresh(t, 'A1').start('A1');
      const two = t.u('A1').rules.some((r) => r.r === 'bg.scholar'), int = two ? [[20, 20], [20, 20]] as [number, number][] : [[20, 20]] as [number, number][];
      if (d6 === 1) t.dice(...int, [6, 1], [20, 1, 'DEX'], [20, 1, 'DEX'], [8, 7]);
      else t.dice(...int, [6, 2]);
      const was = ['A1', 'A2', 'A3'].map((h) => t.u(h).hp);
      t.act(t.way('n0', 'harvest'));
      expect(t.left).toBe(0);
      const lost = ['A1', 'A2', 'A3'].map((h, i) => was[i] - t.u(h).hp);
      // The dice as rolled, before anybody's AV.
      expect(t.evs('damage').map((e) => [e.raw, e.type]).sort()).toEqual(d6 === 1 ? [[7, 'blunt'], [7, 'blunt']] : []);
      expect(lost[2]).toBe(0);
      expect(t.asked.filter((a) => a.point === 'react')).toEqual([]);
    }
  });
  it('scn.undermarches-1 (12942): solo victory with half of the Clusters, rounded up, and half the party out', () => {
    const t = scene(H, { size: 2 }).clear();
    harvest(t, 'A1', 'n0');
    t.leave('A1');
    // 3 Nodes: 2 Clusters are needed, and 1 is not enough.
    expect(t.end_).toBeNull();
    harvest(t, 'A2', t.s.objs.filter((o) => o.kind === 'node')[1].key!);
    t.leave('A2');
    expect(t.end_).toMatchObject({ winner: 0, grade: 'major' });
  });
  it('scn.undermarches-1 (12942): solo play is lost when Round 8 ends without them', () => {
    expect(scene(H, { size: 2 }).clear(true).until(9).end_).toMatchObject({ grade: 'catastrophe' });
  });
  it('scn.undermarches-1 (12988): all Clusters secured and one party gone ends it; the higher Coin Value of extracted Clusters wins', () => {
    const t = scene(H, { mode: 'pvpve', size: 1, lvl: 1 }).clear(true);
    const keys = t.s.objs.filter((o) => o.kind === 'node').map((o) => o.key!);
    for (const k of keys.slice(0, 2)) { harvest(t, 'B1', k); fresh(t, 'B1'); }
    // Coins of other kinds do not beat Clusters.
    t.ops('A1', [{ op: 'coins', n: 100 }]);
    for (const k of keys.slice(2)) { harvest(t, 'A1', k); fresh(t, 'A1'); }
    t.set((s) => { for (const u of s.units) if (u.kind === 'hero') u.hp = 30; });
    // A has 3 Clusters (36 Coins), B has 2 (24).
    t.leave('A1');
    expect(t.end_).toMatchObject({ winner: 0, grade: 'win' });
  });
  it('scn.undermarches-1 (12988): it goes on while a Node is unharvested', () => {
    const t = scene(H, { mode: 'pvpve', size: 1 }).clear(true);
    harvest(t, 'A1', 'n0'); t.leave('A1');
    expect(t.end_).toBeNull();
    t.until(9);
    expect(t.end_).toMatchObject({ winner: 0 });
  });
  it('scn.undermarches-1 (12990): equal Clusters go to the most total Coins, and equal Coins are a draw', () => {
    const go = (a: number, b: number): Scene => scene(H, { mode: 'pvpve', size: 1 }).clear(true).ops('A1', [{ op: 'coins', n: a }]).ops('B1', [{ op: 'coins', n: b }]).until(9);
    expect(go(2, 3).end_).toMatchObject({ winner: 1 });
    expect(go(4, 4).end_).toMatchObject({ winner: -1, grade: 'draw' });
  });
  it('scn.undermarches-1 (12988): all Heroes defeated ends it', () => {
    expect(scene(H, { mode: 'pvpve', size: 1 }).clear(true).fell('A1').fell('B1').judge().end_).not.toBeNull();
    expect(scene(H, { size: 1 }).clear(true).fell('A1').judge().until(9).end_).toMatchObject({ grade: 'catastrophe' });
  });
  everySize(H);
});

/* ------------------------------------------------------------- The Chasm */

const ledges = (t: Scene, weak?: boolean) => t.s.map.features.filter((f) => f.sem?.includes('ledge') && (weak === undefined || f.sem.includes('crumbling-ledge') === weak));
const chasmAt = (t: Scene, q: number): boolean => inPit(G2(t.s), q, 1);
const mapObj = (t: Scene) => t.obj('map');
/** A ledge square with the Chasm on one side. */
const onEdge = (t: Scene, weak?: boolean): [number, number] => { for (const f of ledges(t, weak)) for (const q of f.cells) if (chasmAt(t, q - 1) || chasmAt(t, q + 1)) return xy(t, q); throw new Error('no ledge'); };
const noStalkers = (t: Scene): Scene => t.set((s) => { for (const u of s.units) if (u.key === ST) u.at = 'gone'; });
const bare = (o: Parameters<typeof scene>[1] = {}): Scene => noStalkers(scene(C, o)).clear();
const reduceTo = (t: Scene, who: string, hp: number): Scene => t.set((s) => { s.units[t.id(who)].hp = hp; });

describe('scn.undermarches-2: the board and the Stalkers', () => {
  for (const [mode, size] of [['pve', 1], ['pve', 4], ['pvpve', 1], ['pvpve', 4]] as const)
    it(`scn.undermarches-2 (12992): laid out for ${size} a side, ${mode}`, () => {
      for (let seed = 1; seed <= 4; seed++) {
        const t = scene(C, { mode, size, seed });
        // 13012: an 8" Chasm with 3 or 4 Ledges, 1 or 2 of them Crumbling.
        expect([3, 4]).toContain(ledges(t).length);
        expect([1, 2]).toContain(ledges(t, true).length);
        // 13016.
        expect(t.s.objs.filter((o) => o.kind === 'chest').length).toBe(3);
        expect(mapObj(t).cv).toBe(8 * (2 + 4 * t.s.apl));
        // 13044: within 8" of the start edge, and opponents more than 6" apart.
        for (const u of t.s.units.filter((x) => x.kind === 'hero')) { expect(t.s.map.zones.s).toContain(u.sq); }
        if (mode === 'pvpve') for (const a of t.j.heroes(0)) for (const b of t.j.heroes(1)) expect(t.gap(a.sq, b.sq)).toBeGreaterThan(6);
        // 13042.
        const g = t.s.groups.filter((x) => x.x?.rnd);
        expect(g[0].awake).toBe(false);
        expect(t.gap(t.s.units[g[0].units[0]].sq, 'stone')).toBeLessThanOrEqual(6);
      }
    });
  it('mon.chasm-stalker (13018): two, HP 5 x Party Size x (2 + APL) / 2, AV 1 + APL/4, Level APL within 2 to 4, Speed 5', () => {
    for (const [lvl, hp, av, ml] of [[1, 15, 1, 2], [5, 35, 2, 4]] as const) {
      const l = scene(C, { size: 2, lvl }).s.units.filter((u) => u.key === ST);
      expect(l.map((u) => [u.hp, u.av, u.lvl, u.spd])).toEqual([[hp, av, ml, 10], [hp, av, ml, 10]]);
    }
  });
  it('mon.chasm-stalker.lurker (13035) and Boss Deployment (13038): off the board until a Hero has LOS to their marker, then Awake at that place', () => {
    const t = scene(C, { size: 2 });
    const l = t.s.units.filter((u) => u.key === ST);
    for (const u of l) {
      const i = u.x?.key === 'stalker1' ? 'w1' : 'w2';
      if (u.at === 'in') expect(t.s.objs.find((o) => o.key === i)!.gone).toBe(true);
      else expect([u.at, t.s.objs.find((o) => o.key === i)!.gone ?? false]).toEqual(['reserve', false]);
      expect(t.s.groups[u.group - 1].awake).toBe(true);
    }
    // In the open, a marker is in sight at once.
    expect(l.some((u) => u.at === 'in')).toBe(true);
    for (const u of l.filter((x) => x.at === 'in')) expect(t.gap(u.sq, u.x!.key === 'stalker1' ? t.s.map.marks.w1[0] : t.s.map.marks.w2[0])).toBeLessThanOrEqual(1);
  });
  it('mon.chasm-stalker.tenacious (13036): Immune to Frightened', () => {
    const t = scene(C);
    t.ops('A1', [{ op: 'cond', to: '$x', c: 'frightened' }], { x: t.id('stalker1') });
    expect(has(t, 'stalker1', 'frightened')).toBe(false);
  });
  it('mon.chasm-stalker.target-priority (13026): the Map bearer first, then a Hero on a Ledge', () => {
    for (const carried of [true, false]) {
      const t = scene(C, { size: 3 }).clear();
      t.set((s) => { for (const u of s.units) if (u.key === ST && u.x?.key === 'stalker2') u.at = 'gone'; });
      const [x, y] = onEdge(t, false);
      stand(t, 'A2', x, y); stand(t, 'stalker1', x, y - 6); stand(t, 'A1', x - 3, y - 6); stand(t, 'A3', x + 1, y - 6);
      if (carried) t.set((s) => { const o = s.objs.find((q) => q.key === 'map')!; o.held = t.id('A1'); o.sq = -1; s.units[t.id('A1')].carry = [o.id]; });
      t.free().start('stalker1');
      expect(t.last.filter((e) => e.t === 'ai').map((e) => e.prim)).toContain(t.id(carried ? 'A1' : 'A2'));
    }
  });
  it('mon.chasm-stalker.entangling-spittle (13028): the nearest visible enemy within 6" is Immobilized, and the activation ends; not when the nearest is so already', () => {
    for (const held of [false, true]) {
      const t = scene(C, { size: 2 }).clear();
      t.set((s) => { for (const u of s.units) if (u.key === ST && u.x?.key === 'stalker2') u.at = 'gone'; });
      const [x, y] = clearing(t);
      stand(t, 'stalker1', x, y); stand(t, 'A1', x + 3, y); stand(t, 'A2', x, y - 5);
      if (held) t.ops('', [{ op: 'cond', to: '$x', c: 'immobilized' }], { x: t.id('A1') });
      t.free().start('stalker1');
      expect([has(t, 'A1', 'immobilized'), has(t, 'A2', 'immobilized')]).toEqual([true, false]);
      if (!held) expect(t.evs('damage').length).toBe(0);
    }
  });
  it('mon.chasm-stalker.clinging-claws (13031): 1d6 + APL/2 slashing, and on a Ledge a hit that damages Slides the target 1" off the side into the Chasm', () => {
    const t = scene(C, { size: 2, lvl: 4 }).clear();
    t.set((s) => { for (const u of s.units) if (u.key === ST && u.x?.key === 'stalker2') u.at = 'gone'; });
    const [x, y] = onEdge(t, false);
    stand(t, 'A1', x, y); reduceTo(t, 'A1', 30); t.set((s) => { s.units[t.id('A1')].av = 0; });
    stand(t, 'A2', 2, 2);
    stand(t, 'stalker1', x, y - 1);
    // The ledge square above is the attacker's, whatever is there.
    t.set((s) => { s.units[t.id('stalker1')].used['turn:recharge'] = 1; });
    t.ops('', [{ op: 'cond', to: '$x', c: 'immobilized' }], { x: t.id('A1') });
    t.free().start('stalker1');
    const d = t.evs('damage').find((e) => e.u === t.id('A1'))!;
    expect(Number(d.n)).toBeGreaterThanOrEqual(3);
    expect(Number(d.n)).toBeLessThanOrEqual(8);
    expect(t.u('A1').at).toBe('gone');
    expect(t.u('A1').wounds).toBe(1);
  });
  it('mon.chasm-stalker.clinging-claws (13031): off a Ledge there is no Slide', () => {
    const t = scene(C, { size: 2 }).clear();
    const [x, y] = clearing(t);
    stand(t, 'A1', x, y); stand(t, 'stalker1', x, y - 1); reduceTo(t, 'A1', 30);
    t.ops('', [{ op: 'cond', to: '$x', c: 'immobilized' }], { x: t.id('A1') });
    t.free().start('stalker1');
    expect([t.u('A1').sq, t.u('A1').at, t.evs('forced').length]).toEqual([at(t, x, y), 'in', 0]);
  });
});

describe('scn.undermarches-2: the Survey Map', () => {
  it('scn.undermarches-2.picking-up-the-survey-map (13048): Interact 1 AP; 1" slower while carried; it drops where its bearer fell', () => {
    const t = bare({ size: 2 });
    const spd = t.u('A1').spd;
    t.put('A1', 'map').start('A1');
    const ap = t.u('A1').ap;
    t.act(t.way('map', 'take'));
    expect([ap - t.u('A1').ap, t.u('A1').carry.length]).toEqual([1, 1]);
    expect(mods(t.s, 'speed', t.id('A1')).map((m) => m.m.raw)).toContain(-1);
    void spd;
    t.end(); stand(t, 'A1', 5, 11);
    t.fell('A1');
    expect([mapObj(t).held, mapObj(t).sq]).toEqual([-1, at(t, 5, 11)]);
  });
  it('scn.undermarches-2 (13058): the first party to put the Map beside the Stone wins at once and gains 8 x (2 + 4 x APL)', () => {
    for (const how of ['stone', 'put down'] as const) {
      const t = bare({ mode: 'pvpve', size: 1, lvl: 3 });
      t.ops('A1', [{ op: 'coins', n: 500 }]);
      t.put('B1', 'map').start('B1'); t.act(t.way('map', 'take')); t.end(); fresh(t, 'B1');
      const stone = t.obj('stone').sq, [x, y] = xy(t, stone);
      stand(t, 'B1', x + 1, y); t.start('B1');
      if (how === 'stone') t.act(t.way('stone', 'deliver'));
      else t.act('ability:core.bearer#act.place');
      expect(t.end_).toMatchObject({ winner: 1, grade: 'win' });
      expect(t.coins(1)).toBe(8 * 14);
    }
  });
  it('scn.undermarches-2 (13058): put down 2" from the Stone, it is not delivered', () => {
    const t = bare({ mode: 'pvpve', size: 1 });
    t.put('B1', 'map').start('B1'); t.act(t.way('map', 'take')); t.end(); fresh(t, 'B1');
    const [x, y] = xy(t, t.obj('stone').sq);
    stand(t, 'B1', x + 2, y); t.start('B1');
    expect(t.no(t.way('stone', 'deliver'))).toBeTruthy();
    t.act('ability:core.bearer#act.place');
    expect(t.end_).toBeNull();
  });
  it('scn.undermarches-2 (13058): not delivered by the end of Round 8, the most Coins from Chests and Monster CV win, then the most CV (13060)', () => {
    const go = (a: [number, string], b: [number, string]): Scene => bare({ mode: 'pvpve', size: 1 }).ops('A1', [{ op: 'coins', n: a[0], kind: a[1] as never }]).ops('B1', [{ op: 'coins', n: b[0], kind: b[1] as never }]).until(9);
    expect(go([3, 'loot'], [4, 'cv']).end_).toMatchObject({ winner: 1 });
    // Other Coins do not count here, and equal totals go to the CV.
    expect(go([50, 'other'], [1, 'loot']).end_).toMatchObject({ winner: 1 });
    expect(go([5, 'cv'], [5, 'loot']).end_).toMatchObject({ winner: 0 });
    expect(go([5, 'loot'], [5, 'loot']).end_).toMatchObject({ winner: -1 });
  });
  it('scn.undermarches-2 (13056): no way off in competitive play', () => {
    const t = bare({ mode: 'pvpve', size: 1 });
    expect(t.j.def.exits!(t.s, t.u('A1'))).toBeNull();
  });
  it('scn.undermarches-2 (13008): solo victory by carrying the Map off the delivery edge with half the party', () => {
    const t = bare({ size: 2 });
    t.put('A1', 'map').start('A1'); t.act(t.way('map', 'take')); t.end(); fresh(t, 'A1');
    // The edge beyond the Stone, not the one that the party came from.
    const x = t.j.def.exits!(t.s, t.u('A1'))!;
    expect(x.every((q) => t.gap(q, 'stone') < t.gap(q, t.s.map.zones.s[0]) + 40)).toBe(true);
    expect(x.some((q) => t.s.map.zones.s.includes(q))).toBe(false);
    t.leave('A1');
    expect(t.end_).toMatchObject({ winner: 0 });
  });
  it('scn.undermarches-2 (13008): solo play is lost when Round 8 ends without it', () => {
    expect(scene(C, { size: 2 }).clear(true).until(9).end_).toMatchObject({ grade: 'catastrophe' });
  });
});

describe('scn.undermarches-2: what the rival wants', () => {
  it('scn.undermarches-2 (12996): first the Map, then the Stone for whoever carries it, and the other party to stop them', () => {
    const t = bare({ mode: 'pvpve', size: 1 });
    const first = (side: 0 | 1) => t.j.def.goals!(t.j, side)[0];
    expect([first(0).k, first(1).k]).toEqual(['carry', 'carry']);
    t.put('A1', 'map').start('A1'); t.act(t.way('map', 'take'));
    expect(first(0)).toMatchObject({ k: 'use', obj: t.obj('stone').id, who: t.id('A1') });
    expect(first(1)).toMatchObject({ k: 'deny', u: t.id('A1') });
  });
  it('scn.undermarches-1 (12930): harvest what stands, carry what lies, and take out what is held', () => {
    const t = scene(H, { size: 1 }).clear();
    const kinds = (): string[] => t.j.def.goals!(t.j, 0).map((g) => g.k);
    expect(kinds().filter((k) => k === 'use').length).toBe(4);
    harvest(t, 'A1', 'n0');
    expect(t.j.def.goals!(t.j, 0)).toContainEqual(expect.objectContaining({ k: 'exit', who: t.id('A1') }));
  });
});

describe('scn.undermarches-2: the Chasm', () => {
  const shove = (t: Scene, who: string): Scene => { const [x] = xy(t, t.u(who).sq); return t.ops('', [{ op: 'push', to: '$x', d: 1, dir: chasmAt(t, t.u(who).sq + 1) ? '3' : '7' }], { x: t.id(who), at: x }); };
  it('scn.undermarches-2.chasm-fall (13052): forced into the Chasm, a Hero goes to 0 HP with a Wound and is removed; the Map is lost, gear stays', () => {
    const t = bare({ size: 2 });
    t.put('A1', 'map').start('A1'); t.act(t.way('map', 'take')); t.end();
    stand(t, 'A1', ...onEdge(t)); reduceTo(t, 'A1', 12);
    const items = t.u('A1').items.length;
    t.dice([20, 20]); shove(t, 'A1'); t.free();
    expect([t.u('A1').at, t.u('A1').wounds, t.u('A1').carry.length, t.u('A1').items.length, !!mapObj(t).gone]).toEqual(['gone', 1, 0, items, true]);
    // Solo play: the Map is lost.
    expect(t.judge().end_).toMatchObject({ grade: 'catastrophe' });
    // The log and the report say what happened, and to whom.
    const who = t.u('A1').name;
    expect(t.evs('note').some((e) => e.text === `${who} falls into the Chasm, and the Survey Map is lost with them.`)).toBe(true);
    expect(JSON.stringify(t.judge().end_)).toContain(`${who} fell into the Chasm with it.`);
  });
  it('scn.undermarches-2.chasm-fall (13052): in competitive play the adventure goes on when the Map is lost, until Round 8', () => {
    const t = bare({ mode: 'pvpve', size: 2 });
    t.put('A1', 'map').start('A1'); t.act(t.way('map', 'take')); t.end();
    stand(t, 'A1', ...onEdge(t)); shove(t, 'A1');
    expect([!!mapObj(t).gone, t.end_]).toEqual([true, null]);
  });
  it('scn.undermarches-2.chasm-fall (13052): a Monster without a Climb Speed is slain, and whoever pushed takes its CV', () => {
    const t = bare({ size: 1 });
    t.ops('', [{ op: 'arrive', units: [{ m: 'mon.goblin' }], at: 'obj:map', key: 'g', cv: true }]);
    const g = t.s.units.find((u) => u.key === 'mon.goblin')!;
    stand(t, g.id, ...onEdge(t));
    const q = t.u(g.id).sq;
    t.ops('A1', [{ op: 'push', to: '$x', d: 1, dir: chasmAt(t, q + 1) ? '3' : '7' }], { x: g.id });
    expect([t.u(g.id).at, t.coins(0) > 0]).toEqual(['dead', true]);
  });
  it('scn.undermarches-2.chasm-fall (13054): a Hero with a Climb Speed pays 1 AP and lies Prone on a Ledge; without the AP they fall', () => {
    for (const ap of [1, 0]) {
      const t = bare({ size: 2 });
      stand(t, 'A1', ...onEdge(t)); reduceTo(t, 'A1', 12);
      t.ops('', [{ op: 'grant', to: '$x', until: 'adventure', rule: { name: 'Climbing', mods: [{ q: 'climb', v: 5 }] } }], { x: t.id('A1') });
      t.set((s) => { s.units[t.id('A1')].ap = ap; });
      t.say('yes'); shove(t, 'A1');
      if (ap) {
        expect([t.u('A1').at, t.u('A1').ap, has(t, 'A1', 'prone'), t.u('A1').hp]).toEqual(['in', 0, true, 12]);
        expect(ledges(t).some((f) => f.cells.includes(t.u('A1').sq))).toBe(true);
      } else expect(t.u('A1').at).toBe('gone');
    }
  });
  it('scn.undermarches-2.chasm-fall (13054): a Monster with a Climb Speed is put Prone on a Ledge', () => {
    const t = bare({ size: 1 });
    t.set((s) => { for (const u of s.units) if (u.key === ST) u.at = 'in'; });
    stand(t, 'stalker1', ...onEdge(t)); stand(t, 'stalker2', 1, 1);
    const hp = t.u('stalker1').hp;
    shove(t, 'stalker1');
    expect([t.u('stalker1').at, t.u('stalker1').hp, has(t, 'stalker1', 'prone')]).toEqual(['in', hp, true]);
    expect(ledges(t).some((f) => f.cells.includes(t.u('stalker1').sq))).toBe(true);
  });
  it('scn.undermarches-2.chasm-fall (13054): a Monster that catches itself loses the rest of its activation', () => {
    const t = bare({ size: 1 });
    t.set((s) => { for (const u of s.units) if (u.key === ST) u.at = u.x?.key === 'stalker1' ? 'in' : 'gone'; });
    const [x, y] = onEdge(t, false), dir = chasmAt(t, at(t, x, y) + 1) ? '3' : '7';
    stand(t, 'stalker1', x, y); stand(t, 'A1', x, y - 1); reduceTo(t, 'A1', 30);
    // Pushed off the side as their activation starts: the script would attack the Hero beside them.
    t.ops('', [{ op: 'grant', to: '$x', until: 'adventure', rule: { name: 'Shoved', on: [{ at: 'actStart', do: [{ op: 'push', to: 'self', d: 1, dir }] }] } }], { x: t.id('stalker1') });
    t.free().start('stalker1');
    expect([t.u('stalker1').at, has(t, 'stalker1', 'prone'), t.evs('attack').length, t.u('A1').hp]).toEqual(['in', true, 0, 30]);
  });
  it('scn.undermarches-2 (13012): nobody stands on a Ledge with only a part of their space', () => {
    const t = bare({ size: 1 });
    const [x, y] = onEdge(t, false);
    expect([fits(G2(t.s), at(t, x, y), 1), fits(G2(t.s), at(t, x, y), 2), fits(G2(t.s), at(t, x - 1, y), 2)]).toEqual([true, false, false]);
  });
  it('scn.undermarches-2.chasm-fall (13012): only a Hero makes the Check for a Crumbling Ledge', () => {
    const t = bare({ size: 1 });
    t.set((s) => { for (const u of s.units) if (u.key === ST) u.at = u.x?.key === 'stalker1' ? 'in' : 'gone'; });
    stand(t, 'stalker1', ...onEdge(t, true)); stand(t, 'A1', 2, 2);
    t.free().start('stalker1');
    expect(t.evs('check').filter((e) => e.why === 'Chasm Fall')).toEqual([]);
  });
  it('scn.undermarches-2.chasm-fall (13012): a Hero who ends an activation on a Crumbling Ledge makes a DEX Check or falls; on a sound Ledge there is none', () => {
    for (const [weak, die, gone] of [[true, 1, true], [true, 20, false], [false, 1, false]] as const) {
      const t = bare({ size: 2 });
      stand(t, 'A1', ...onEdge(t, weak)); reduceTo(t, 'A1', 12);
      fresh(t, 'A1').start('A1');
      t.dice([20, die], [20, 20]); t.end();
      expect(t.u('A1').at === 'gone').toBe(gone);
      if (!weak) expect(t.left).toBe(2);
    }
  });
  it('scn.undermarches-2.jumping-the-gaps (13050): a failed Jump leaves them Prone before the gap, with no Chasm Fall', () => {
    const t = bare({ size: 1 });
    // The nearest Ledge lies beyond a gap of 1" or 2" from the rim.
    const first = ledges(t).flatMap((f) => f.cells).map((q) => xy(t, q)).sort((a, b) => a[1] - b[1])[0];
    const [x, y] = [first[0], 13];
    stand(t, 'A1', x, y);
    expect(chasmAt(t, at(t, x, y + 1))).toBe(true);
    reduceTo(t, 'A1', 12);
    t.start('A1'); t.dice([20, 1]);
    t.move(first[0], first[1]);
    expect([t.u('A1').at, has(t, 'A1', 'prone'), t.u('A1').sq, t.u('A1').hp]).toEqual(['in', true, at(t, x, y), 12]);
  });
  everySize(C);
});

it('scn.undermarches-1 (12942): once enough Clusters are out, the Nodes that are left are no open step', () => {
  const t = scene(H, { size: 4 }).clear(), row = () => t.j.def.judge.progress!(t.j)[0], keys = t.s.objs.filter((o) => o.kind === 'node').map((o) => o.key!), need = Math.ceil(keys.length / 2);
  expect(row()).toEqual({ label: 'Crystal Nodes harvested', n: 0, of: keys.length });
  for (let i = 0; i < need; i++) {
    harvest(t, `A${i + 1}`, keys[i]);
    expect(row()).toEqual({ label: 'Crystal Nodes harvested', n: i + 1, of: keys.length });
    t.leave(`A${i + 1}`);
  }
  expect(t.end_).toMatchObject({ winner: 0 });
  expect(row()).toEqual({ label: 'Crystal Nodes harvested', n: need });
});
