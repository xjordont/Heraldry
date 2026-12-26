// The auditor's tests of The Oasis Raiders (13817) and The Cinder Lord's Lost Brazier (13884).
import { beforeAll, describe, expect, it } from 'vitest';
import { load, scene, type Scene } from './kit.ts';
import { table, type Unit } from '../kit.ts';
import { speedOf } from '../../src/engine/move.ts';
import { cellsOf } from '../../src/engine/geom.ts';
import { openInjuries } from '../../src/campaign/journey-1.ts';

const S1 = 'scn.sun-drowned-1', S2 = 'scn.sun-drowned-2', CH = 'mon.raider-chieftain', GU = 'mon.flame-guardian', FX = 'fx.scn-sun-drowned-1';
beforeAll(async () => { await load('scn-sun-drowned-1'); });
const plain = { plain: [0, 0, 0, 0] as [number, number, number, number] };
const armed = (e: string, slot = 'both') => ({ ...plain, rec: { items: [{ e, q: 1, slot }] } });
const field = (rows: string[], who: Record<string, unknown>) => table({ rows, who } as never);
const cells = (t: Scene, u: Unit) => cellsOf(t.s.map.w, u.sq, u.sz);
const off = (t: Scene, u: Unit, k: string | number): number => Math.min(...cells(t, u).map((q) => t.gap(q, k)));
const fresh = (t: Scene, who: string, ap = 3) => t.set((s) => { const u = s.units[t.id(who)]; u.ap = ap; u.acted = false; });
const guards = (t: Scene) => t.s.units.filter((u) => u.key === GU);
const search = (t: Scene, who: string, key: string, d20 = 20): Scene => {
  t.put(who, key); fresh(t, who).start(who).dice([20, d20]).act(t.way(key)); t.free();
  if (t.s.ask?.point === 'square') t.answer(t.s.ask.options[0].id);
  return t.s.ask?.point === 'act' ? t.end() : t;
};
const carrying = (t: Scene, who = 'A1'): Scene => { for (const k of ['lc1', 'lc2', 'lc3']) search(t, who, k); return t.use(who, 'brazier').end(); };
const bind = (t: Scene, who: string, d20: number): Scene => { t.put(who, 'altar'); fresh(t, who).start(who).dice([20, d20], [8, 5]).act(t.way('altar')); return t.free(); };

describe('the Oasis Raiders, audited', () => {
  it('scn.sun-drowned-1 (13817): deployment within 6" of opposite long edges, the counts of terrain, and where the Groups stand', () => {
    for (let seed = 1; seed <= 8; seed++) for (const size of [1, 4]) {
      const t = scene(S1, { mode: 'pvpve', size, seed }), { w, h } = t.s.map, m = t.s.map, edge = (q: number) => Math.min(q % w, w - 1 - (q % w), Math.floor(q / w), h - 1 - Math.floor(q / w));
      expect([w, h]).toEqual([36, 36]);
      for (const z of ['A', 'B']) for (const q of m.zones[z]) expect(edge(q)).toBeLessThan(6);
      const f = (re: RegExp) => m.features.filter((x) => re.test(String(x.name ?? ''))).length;
      expect(f(/^Rocky Outcrop/)).toBeGreaterThanOrEqual(2); expect(f(/^Rocky Outcrop/)).toBeLessThanOrEqual(3);
      expect(t.s.objs.filter((o) => o.kind === 'chest')).toHaveLength(3);
      expect(t.s.global.filter((x) => x.r === `${S1}.heat-haze`)).toHaveLength(1);
      expect(t.j.def.exits!(t.s, t.u('A1'))).toBeNull();
    }
  });
  it('mon.raider-chieftain (13845): Level 3 at the least and 6 at the most, and halves round down', () => {
    // Size 3, APL 2: 5 x 3 x 5 / 2 = 37. Size 1, APL 5: 5 x 8 / 2 = 20, and Level 6.
    expect([scene(S1, { size: 3, lvl: 2 }).u('chieftain').hpMax, scene(S1, { size: 3, lvl: 2 }).u('chieftain').lvl]).toEqual([37, 3]);
    expect([scene(S1, { size: 1, lvl: 5 }).u('chieftain').hpMax, scene(S1, { size: 1, lvl: 5 }).u('chieftain').lvl]).toEqual([20, 6]);
  });
  it('mon.raider-chieftain.throwing-knives (13849): 6" is the limit of the range, and he comes closer first', () => {
    const t = field(['C...........A'], { C: { m: CH }, A: plain });
    t.dice([4, 2], [4, 3]).start('C');
    // 2 and 3, each 1 less through his own storm (13855).
    expect([t.u('A').hp, t.left]).toEqual([17, 0]);
    const far = field(['C......A'], { C: { m: CH }, A: plain });
    far.set((s) => { s.units[far.id('C')].spd = 0; }).dice().start('C');
    expect(far.u('A').hp).toBe(20);
  });
  it('mon.raider-chieftain.desert-scimitar (13848): AV reduces it, and APL 3 adds 1', () => {
    const t = field(['CA'], { C: { m: CH }, A: { ...plain, av: 2 } });
    t.set((s) => { s.apl = 3; }).dice([8, 6]).start('C');
    expect(t.u('A').hp).toBe(20 - (6 + 1 - 2));
  });
  it('mon.raider-chieftain.multi-attack (13854): the second knife stays with a Primary Target who has fallen (7673), at Disadvantage because they are Prone', () => {
    const t = field(['A.....C.....B'], { C: { m: CH }, A: { ...plain, hp: 1 }, B: plain });
    // An Injury of 5 leaves the first one down.
    t.set((s) => { s.units[t.id('C')].spd = 0; }).dice([4, 3], [20, 5], [4, 3], [4, 2]).start('C');
    expect([t.u('A').hp, t.u('B').hp, t.u('A').wounds, t.left]).toEqual([0, 20, 2, 0]);
  });
  it('mon.raider-chieftain.desert-tactics (13853): 6" counts, 7" does not, he has nothing from it himself, and two Chieftains give 1" together', () => {
    const t = field(['C.....W', '.......', 'D......', '......X'], { C: { m: CH }, D: { m: CH }, W: { m: 'mon.dire-wolf' }, X: { m: 'mon.dire-wolf' } });
    const sp = (w: string) => speedOf(t.s, t.u(w), 'walk') / 2, base = t.u('W').spd / 2;
    expect(sp('W')).toBe(base + 1);
    const one = field(['C......W'], { C: { m: CH }, W: { m: 'mon.dire-wolf' } });
    expect([speedOf(one.s, one.u('W'), 'walk') / 2, speedOf(one.s, one.u('C'), 'walk') / 2]).toEqual([base, 6]);
  });
  it('mon.raider-chieftain.sandstorm-dance (13855): a shot that crosses the storm is 1 less, one past it is whole, and the storm goes along with him', () => {
    const t = field(['A.....C.....B', '.............', '.............', '.............', '.............', 'D...........E'], { C: { m: CH }, A: armed('wpn.longbow'), B: { ...plain, side: 1 }, D: armed('wpn.longbow'), E: { ...plain, side: 1 } });
    t.set((s) => { s.units[t.id('C')].spd = 0; }).free().start('C').end();
    t.set((s) => { for (const w of ['A', 'B', 'D', 'E']) s.units[t.id(w)].hp = 20; });
    t.start('A').dice([8, 7], [8, 6]).act('attack:0', 'B').end();
    expect([t.u('B').hp, t.left]).toEqual([15, 0]);
    t.start('D').dice([8, 6]).act('attack:0', 'E').end();
    expect([t.u('E').hp, t.left]).toEqual([14, 0]);
    // Moved to the row of D and E.
    t.set((s) => { s.units[t.id('C')].sq = t.sq(6, 5); for (const w of ['B', 'E']) s.units[t.id(w)].hp = 20; for (const w of ['A', 'D']) { s.units[t.id(w)].ap = 3; s.units[t.id(w)].acted = false; } });
    t.start('D').dice([8, 6], [8, 7]).act('attack:0', 'E').end();
    expect([t.u('E').hp, t.left]).toEqual([15, 0]);
  });
  it('mon.raider-chieftain.sandstorm-dance (13855): a Large combatant half in the storm is hit past it, when the sight line is clear', () => {
    // C at (0,0): the storm reaches column 3. L covers columns 3 and 4, and the archer stands east of it.
    const t = field(['C..L.....A', '..........'], { C: { m: CH }, L: { m: GU }, A: armed('wpn.shortbow') });
    t.set((s) => { for (const w of ['C', 'L']) { s.units[t.id(w)].spd = 0; s.units[t.id(w)].av = 0; } }).free().start('C').end();
    const hp = t.u('L').hp;
    t.start('A').dice([6, 4]).act('attack:0', 'L');
    expect([hp - t.u('L').hp, t.left]).toEqual([4, 0]);
  });
  it('scn.sun-drowned-1.controlling-the-wellspring (13869): 2" counts and 3" does not, a Resting Monster contests, and a Hero who is down does not', () => {
    const t = scene(S1, { mode: 'pvpve' }).clear(), w = t.s.map.w, well = t.obj('well').sq, ctrl = () => Number(t.s.scen.well) - 1;
    t.set((s) => { s.units[t.id('chieftain')].at = 'reserve'; for (const x of ['A1', 'A2', 'B1', 'B2']) s.units[t.id(x)].at = 'reserve'; });
    const at = (who: string, q: number) => t.set((s) => { const u = s.units[t.id(who)]; u.at = 'in'; u.sq = q; });
    at('A1', well + 3); t.fire('roundEnd'); expect(ctrl()).toBe(-1);
    at('A1', well + 2); t.fire('roundEnd'); expect(ctrl()).toBe(0);
    at('B1', well - 2 * w); t.fire('roundEnd'); expect(ctrl()).toBe(-1);
    t.set((s) => { s.units[t.id('B1')].hp = 0; }).fire('roundEnd'); expect(ctrl()).toBe(0);
    at('chieftain', well - 2); t.set((s) => { s.groups[s.units[t.id('chieftain')].group - 1].awake = false; }).fire('roundEnd'); expect(ctrl()).toBe(-1);
  });
  it('scn.sun-drowned-1.heat-haze (13871): one lower die, and no more dice than two', () => {
    const t = field(['A............B'], { A: { ...armed('wpn.longbow'), rules: [`${S1}.heat-haze`] }, B: { ...plain, side: 1 } });
    t.start('A').dice([8, 3], [8, 5]).act('attack:0', 'B');
    expect([t.u('B').hp, t.left]).toEqual([17, 0]);
  });
  it('scn.sun-drowned-1 (13877): the Wellspring in Round 6 alone wins nothing, and the killing blow is paid', () => {
    const t = scene(S1, { mode: 'pvpve' }).clear().fell('chieftain', 'A1');
    while (t.s.round < 6) t.round();
    for (const x of ['A1', 'A2', 'B1', 'B2']) t.put(x, 'c1');
    t.put('B1', 'well').round();
    t.put('B1', 'c2').round();
    // 2 x 6 for the Chieftain, and 6 x 6 for the blow.
    expect(t.end_).toMatchObject({ winner: 0, coins: [48, 0] });
  });
});

describe('the Lost Brazier, audited', () => {
  it('scn.sun-drowned-2 (13904): impassable Loci, an Altar 1" high, and the Resting Groups where the text puts them', () => {
    for (let seed = 1; seed <= 8; seed++) for (const size of [1, 4]) {
      const t = scene(S2, { mode: 'pve', size, seed });
      for (const k of ['lc1', 'lc2', 'lc3']) expect(t.s.map.type[t.obj(k).sq]).toBe(2);
      for (const q of t.obj('altar').cells!) expect(t.s.map.elev[q]).toBeGreaterThan(0);
      const g = t.s.groups.filter((x) => x.x?.rnd)[0], near = ['lc1', 'lc2', 'lc3'].map((k) => Math.min(...g.units.map((i) => off(t, t.s.units[i], k))));
      expect(Math.min(...near)).toBeLessThanOrEqual(4);
    }
  });
  it('mon.flame-guardian (13912): Large, it flies 4", its Level is 2 to 5, and each pays its own CV', () => {
    const t = search(search(scene(S2, { mode: 'pvpve', size: 3, lvl: 1 }).clear(), 'A1', 'lc1'), 'A1', 'lc2'), [a, b] = guards(t);
    // 5 x 3 x 3 / 2 = 22.
    expect([a.hpMax, a.lvl, speedOf(t.s, a, 'fly') / 2]).toEqual([22, 2, 4]);
    t.ops('A1', [{ op: 'damage', to: '$x', roll: '99', type: 'psychic', ignoreAv: true }], { x: a.id });
    expect(t.coins(0)).toBe(6);
    t.ops('B1', [{ op: 'damage', to: '$x', roll: '99', type: 'psychic', ignoreAv: true }], { x: b.id });
    expect([t.coins(0), t.coins(1)]).toEqual([6, 6]);
  });
  it('mon.flame-guardian.fiery-lash (13915): Reach is 2"', () => {
    const at = (gap: number) => { const t = field(['G.' + '.'.repeat(gap - 1) + 'A', '..' + '.'.repeat(gap)], { G: { m: GU }, A: plain }); t.set((s) => { s.units[t.id('G')].spd = 0; delete (s.units[t.id('G')] as { mv?: unknown }).mv; }).free().start('G'); return t.evs('damage').filter((e) => e.ent === `${GU}.fiery-lash`).length; };
    expect(at(2)).toBe(1);
  });
  it('mon.flame-guardian.immune (13919): a Guardian does not burn another one', () => {
    const t = field(['G.H.A', '.....'], { G: { m: GU }, H: { m: GU }, A: plain }), hp = t.u('H').hp;
    t.free().start('G');
    expect(t.u('H').hp).toBe(hp);
  });
  it('mon.flame-guardian.cinder-burst (13920): the nearest alone draws it, and a Hero who is down beside them is burnt', () => {
    const t = field(['G....A#', '.....B.', '.......', '......D'], { G: { m: GU }, A: plain, B: { ...plain, hp: 0 }, D: plain });
    t.set((s) => { s.units[t.id('G')].spd = 0; }).free().start('G');
    const l = t.evs('damage').filter((e) => e.ent === `${GU}.cinder-burst`).map((e) => e.u);
    expect(l).toContain(t.id('A')); expect(l).toContain(t.id('B')); expect(l).not.toContain(t.id('D'));
  });
  it('mon.flame-guardian.cinder-burst (13920): AV does nothing against its fire', () => {
    const t = field(['G.......A', '.........'], { G: { m: GU }, A: { ...plain, av: 5 } });
    t.set((s) => { s.units[t.id('G')].spd = 0; }).dice([4, 1]).start('G');
    expect([t.u('A').hp, t.left]).toEqual([19, 0]);
  });
  it('mon.flame-guardian.bound-to-locus (13921): whole activations never take it past 6"', () => {
    const t = search(scene(S2, { size: 2 }).clear(), 'A1', 'lc1'), g = guards(t)[0];
    t.put('A1', 'c1').put('A2', 'c2');
    for (let i = 0; i < 3; i++) { t.set((s) => { s.units[g.id].acted = false; }).start(g.id); if (t.s.ask?.point === 'act') t.end(); expect(off(t, t.s.units[g.id], 'lc1')).toBeLessThanOrEqual(6); }
  });
  it('scn.sun-drowned-2.interacting-with-the-loci (13934): both parties share the count, and the Check is a search', () => {
    const t = scene(S2, { mode: 'pvpve' }).clear();
    search(t, 'A1', 'lc1'); search(t, 'B1', 'lc2');
    expect(guards(t)).toHaveLength(2);
    // Chalk and lenses that help to search help here: the Check says what it is about.
    t.put('A2', 'lc3'); fresh(t, 'A2').start('A2').act(t.way('lc3'));
    if (t.s.ask?.point === 'square') t.answer(t.s.ask.options[0].id);
    expect(t.no(t.way('lc1'))).not.toBeNull();
  });
  it('scn.sun-drowned-2.interacting-with-the-loci (13934): a magnifying glass gives Advantage on the search', () => {
    const t = scene(S2, { rec: { A1: { items: [{ e: 'gear.magnifying-glass', q: 1 }] } } } as never).clear();
    t.put('A1', 'lc1'); fresh(t, 'A1').start('A1').dice([20, 2], [20, 3]).act(t.way('lc1'));
    expect(t.left).toBe(0);
  });
  it('scn.sun-drowned-2.interacting-with-the-loci (13934): with no free square beside the Hero the Brazier still appears, as near as may be', () => {
    const t = scene(S2, { size: 4 }).clear();
    search(t, 'A1', 'lc1'); search(t, 'A1', 'lc2');
    t.put('A1', 'lc3');
    const w = t.s.map.w, sq = t.u('A1').sq;
    // Everything around the Hero but the Locus turns to stone.
    // A new map, or the engine goes on with the old ground.
    t.set((s) => { s.map = { ...s.map, type: s.map.type.slice() }; for (const d of [-w - 1, -w, -w + 1, -1, 1, w - 1, w, w + 1]) s.map.type[sq + d] = 2; });
    fresh(t, 'A1').start('A1').dice([20, 20]).act(t.way('lc3'));
    const o = t.s.objs.find((x) => x.key === 'brazier');
    expect(o && !o.gone).toBe(true);
    expect(t.gap(o!.sq, 'A1')).toBeLessThanOrEqual(3);
  });
  it('scn.sun-drowned-2.picking-up-the-lost-brazier (13936): a bearer who falls drops it, and an ally may take it up', () => {
    const t = scene(S2).clear(); carrying(t);
    expect(t.obj('brazier').held).toBe(t.id('A1'));
    t.fell('A1');
    expect(t.obj('brazier').held).toBe(-1);
    expect(t.obj('brazier').gone).toBeFalsy();
    t.use('A2', 'brazier');
    expect(t.obj('brazier').held).toBe(t.id('A2'));
  });
  it('scn.sun-drowned-2.using-the-brazier (13940): solo, the power is claimed and paid once, although the bearer stays', () => {
    const t = carrying(scene(S2, { size: 2 }).clear());
    bind(t, 'A1', 20);
    expect(t.coins()).toBe(48);
    if (t.s.ask?.point === 'act') t.end();
    t.put('A1', 'altar'); fresh(t, 'A1').start('A1');
    expect(t.no(t.way('altar'))).not.toBeNull();
    expect((t.s.scen.lasting as unknown[]).length).toBe(1);
  });
  it('scn.sun-drowned-2.using-the-brazier (13941): 2" from the bearer burns and 3" does not, and 2 AP are too few', () => {
    const t = carrying(scene(S2, { size: 3 }).clear());
    t.put('A1', 'altar');
    const w = t.s.map.w, a = t.u('A1').sq, two = [a - 2, a + 2, a - 2 * w, a + 2 * w], three = [a - 3, a + 3, a - 3 * w, a + 3 * w];
    t.set((s) => { for (const g of guards(t)) s.units[g.id].at = 'gone'; s.units[t.id('A2')].sq = two[0]; s.units[t.id('A3')].sq = three[1]; });
    fresh(t, 'A1', 2).start('A1'); expect(t.no(t.way('altar'))).toMatch(/AP/); t.end();
    const hp = ['A1', 'A2', 'A3'].map((x) => t.u(x).hp);
    fresh(t, 'A1').start('A1').dice([20, 1], [8, 6]).act(t.way('altar'));
    expect(['A1', 'A2', 'A3'].map((x, i) => hp[i] - t.u(x).hp)).toEqual([6, 6, 0]);
    expect(t.obj('brazier').held).toBe(t.id('A1'));
  });
  it("scn.sun-drowned-2.using-the-brazier (13940): the Boon is asked before the die, beats Disadvantage, and may be kept", () => {
    const t = table({ rows: ['A'], who: { A: { ...plain, rules: [`${FX}.boon`] } } });
    const roll = () => t.run((g) => g.push('check', { u: t.id('A'), ab: 'STR', kind: 'check', why: 'test', ent: 'act.interact', dis: ['test'] }));
    t.dice([20, 2], [20, 3]); roll();
    expect([t.evs('check').at(-1)!.ok, t.left]).toEqual([false, 0]);
    t.say("Spend the Cinder Lord's Boon", 'yes').dice(); roll();
    expect(t.evs('check').at(-1)).toMatchObject({ ok: true, nat: 20, crit: true });
  });
  it("scn.sun-drowned-2.using-the-brazier (13940): the Boon serves for an Injuries Roll too, and is then gone for Checks", () => {
    const t = scene(S2).clear();
    t.set((s) => { s.units[t.id('A1')].rules.push({ r: `${FX}.boon`, id: s.nextId++, own: t.id('A1') } as never); });
    t.say("Spend the Cinder Lord's Boon", 'yes').dice();
    t.run((g) => g.push('injury', { u: t.id('A1') }));
    expect(t.evs('injury').at(-1)).toMatchObject({ nat: 20, n: 20 });
    t.say("Spend the Cinder Lord's Boon", 'yes').dice([20, 5]);
    t.run((g) => g.push('check', { u: t.id('A1'), ab: 'STR', kind: 'check', why: 'test', ent: 'act.interact' }));
    expect([t.evs('check').at(-1)!.nat, t.left]).toEqual([5, 0]);
    // And the other way round: spent on a Check, it is gone for the Injuries Roll.
    const x = scene(S2).clear();
    x.set((s) => { s.units[x.id('A1')].rules.push({ r: `${FX}.boon`, id: s.nextId++, own: x.id('A1') } as never); });
    x.say("Spend the Cinder Lord's Boon", 'yes', "Spend the Cinder Lord's Boon", 'yes').dice([20, 5]);
    x.run((g) => g.push('check', { u: x.id('A1'), ab: 'STR', kind: 'check', why: 'test', ent: 'act.interact' }));
    x.run((g) => g.push('injury', { u: x.id('A1') }));
    expect([x.evs('check').at(-1)!.nat, x.evs('injury').at(-1)!.nat, x.left]).toEqual([20, 5, 0]);
  });
  it('scn.sun-drowned-2 (13945): a claim beats a rival with more Coins', () => {
    const t = carrying(scene(S2, { mode: 'pvpve' }).clear());
    t.ops('B1', [{ op: 'coins', n: 500, kind: 'loot' }]);
    bind(t, 'A1', 20);
    expect(t.end_).toMatchObject({ winner: 0 });
  });
});

describe('the corrections, checked by the closer', () => {
  /** A1 of a Brazier battle holds the token, and perhaps more. */
  const holder = (...more: string[]): Scene => { const t = scene(S2).clear(); return t.set((s) => { const id = t.id('A1'); for (const r of [`${FX}.boon`, ...more]) s.units[id].rules.push({ r, id: s.nextId++, own: id } as never); }) as Scene; };
  const spend = ["Spend the Cinder Lord's Boon"];
  const stones = (t: Scene, sq: number) => t.set((s) => { const w = s.map.w; s.map = { ...s.map, type: s.map.type.slice() }; for (const d of [-w - 1, -w, -w + 1, -1, 1, w - 1, w, w + 1]) s.map.type[sq + d] = 2; });

  it('mon.raider-chieftain.sandstorm-dance (13855): a Large combatant wholly in the storm has Cover and 1 less, a thrown weapon counts, and the next round nothing is left', () => {
    // L covers columns 1 and 2 of two rows, all within 3" of C, so every line ends in the storm.
    const t = field(['CL......A', '.........'], { C: { m: CH }, L: { m: GU }, A: armed('wpn.shortbow') });
    t.set((s) => { for (const w of ['C', 'L']) { s.units[t.id(w)].spd = 0; s.units[t.id(w)].av = 0; } }).free().start('C').end();
    let hp = t.u('L').hp;
    t.start('A').dice([6, 5], [6, 4]).act('attack:0', 'L').end();
    expect([hp - t.u('L').hp, t.left]).toEqual([3, 0]);
    t.free().round();
    hp = t.u('L').hp;
    t.start('A').dice([6, 4]).act('attack:0', 'L');
    expect([hp - t.u('L').hp, t.left]).toEqual([4, 0]);
    const k = field(['C..A'], { C: { m: CH }, A: armed('wpn.javelin', 'main') });
    k.set((s) => { s.units[k.id('C')].spd = 0; s.units[k.id('C')].av = 0; }).free().start('C').end();
    hp = k.u('C').hp;
    k.start('A').dice([6, 3], [6, 3]).act('attack:0:thrown', 'C');
    expect([hp - k.u('C').hp, k.left]).toEqual([2, 0]);
  });
  it('mon.raider-chieftain.sandstorm-dance (13855): once in the adventure, although he acts again in the same round', () => {
    const t = field(['C............A'], { C: { m: CH }, A: plain });
    t.set((s) => { s.units[t.id('C')].spd = 0; }).free().start('C').end();
    t.set((s) => { s.units[t.id('C')].acted = false; }).start('C').end();
    expect(t.s.zones.filter((z) => z.name === 'Sandstorm')).toHaveLength(1);
  });
  it('scn.sun-drowned-2.interacting-with-the-loci (13934): a Hero with a Reach weapon still places the Brazier adjacent, on a free square', () => {
    const t = scene(S2, { rec: { A1: { items: [{ e: 'wpn.spear', q: 1, slot: 'both' }] } } } as never).clear();
    search(t, 'A1', 'lc1'); search(t, 'A1', 'lc2');
    t.put('A1', 'lc3'); fresh(t, 'A1').start('A1').dice([20, 20]).act(t.way('lc3'));
    const ask = t.asked.filter((a) => a.title === 'Where does the Lost Brazier lie?');
    expect(ask).toHaveLength(1);
    expect(ask[0].options.length).toBeGreaterThan(1);
    for (const o of ask[0].options) { expect(t.gap(o.sq!, 'A1')).toBeLessThanOrEqual(1.5); expect(t.s.map.type[o.sq!]).not.toBe(2); expect(t.s.units.some((u) => u.at === 'in' && cells(t, u).includes(o.sq!))).toBe(false); }
    expect(ask[0].options.map((o) => o.sq)).toContain(t.obj('brazier').sq);
    expect(guards(t)).toHaveLength(2);
  });
  it('scn.sun-drowned-2.interacting-with-the-loci (13934): walled in by stone, the Brazier lies in the nearest legal space, not under the Hero, and once only', () => {
    const t = scene(S2, { size: 4 }).clear();
    search(t, 'A1', 'lc1'); search(t, 'A1', 'lc2');
    t.put('A1', 'lc3'); const sq = t.u('A1').sq; stones(t, sq);
    fresh(t, 'A1').start('A1').dice([20, 20]).act(t.way('lc3'));
    expect(t.u('A1').sq).toBe(sq);
    const l = t.s.objs.filter((o) => o.key === 'brazier');
    expect(l).toHaveLength(1);
    expect(l[0].sq).not.toBe(sq);
    expect(t.s.map.type[l[0].sq]).not.toBe(2);
    expect(t.gap(l[0].sq, 'A1')).toBeLessThanOrEqual(3);
    expect(t.no(t.way('lc3'))).not.toBeNull();
  });
  it('scn.sun-drowned-2.using-the-brazier (13941): with AP to spare there is no second attempt in the activation, and there is one in a later activation', () => {
    const t = carrying(scene(S2, { size: 2 }).clear());
    t.put('A1', 'altar'); t.set((s) => { for (const g of guards(t)) s.units[g.id].at = 'gone'; });
    fresh(t, 'A1', 6).start('A1').dice([20, 2], [8, 1]).act(t.way('altar'));
    expect(t.u('A1').ap).toBe(3);
    expect(t.no(t.way('altar'))).not.toBeNull();
    t.end(); fresh(t, 'A1').start('A1');
    expect(t.no(t.way('altar'))).toBeNull();
    t.dice([20, 20]).act(t.way('altar'));
    expect(t.s.scen.lasting).toMatchObject([{ side: 0, u: t.id('A1'), boon: `${FX}.boon` }]);
  });
  it('scn.sun-drowned-2.using-the-brazier (13940): after the claim no ally can bind the Brazier again', () => {
    const t = carrying(scene(S2, { size: 2 }).clear());
    bind(t, 'A1', 20); if (t.s.ask?.point === 'act') t.end();
    t.fell('A1'); t.use('A2', 'brazier').end();
    expect(t.obj('brazier').held).toBe(t.id('A2'));
    t.put('A2', 'altar'); fresh(t, 'A2').start('A2');
    expect(t.no(t.way('altar'))).not.toBeNull();
    expect(t.coins()).toBe(48);
  });
  it("scn.sun-drowned-2.using-the-brazier (13940): the Boon makes a Casting Check a Critical Cast", () => {
    const t = holder(); t.say(...spend).dice();
    t.run((g) => g.push('check', { u: t.id('A1'), ab: 'INT', kind: 'cast', why: 'test', ent: 'act.cast' }));
    expect(t.evs('check').at(-1)).toMatchObject({ ok: true, nat: 20, crit: true });
  });
  it("scn.sun-drowned-2.using-the-brazier (13940): declined at an Injuries Roll, the token is kept", () => {
    const t = holder(); t.say("Injuries Roll: Cinder", 'no').dice([20, 7]);
    t.run((g) => g.push('injury', { u: t.id('A1') }));
    expect([t.evs('injury').at(-1)!.nat, t.left]).toEqual([7, 0]);
    expect(Object.keys(t.u('A1').used).some((k) => k.includes('boon'))).toBe(false);
  });
  it("scn.sun-drowned-2.using-the-brazier (13940): a natural 20 of the Boon is not rolled again near an Aura of Misfortune (14594)", () => {
    const t = scene(S2).clear();
    t.set((s) => { const id = t.id('A1'); s.units[id].rules.push({ r: `${FX}.boon`, id: s.nextId++, own: id } as never); });
    t.ops('A1', [{ op: 'grant', to: 'self', until: 'adventure', rule: { name: 'Misfortune', mods: [{ q: 'rerollHigh', v: 18 }] } }]);
    t.say(...spend).dice();
    t.run((g) => g.push('injury', { u: t.id('A1') }));
    expect(t.evs('injury').at(-1)).toMatchObject({ nat: 20, n: 20 });
  });
  it("scn.sun-drowned-2.using-the-brazier (13940): the Boon comes before the die also for a Hero who holds a Luck Point for that roll (11384, 15313)", () => {
    openInjuries();
    for (const how of ['bell', 'shrine']) {
      const t = holder(...(how === 'shrine' ? ['jny.greenmark.5'] : []));
      if (how === 'bell') t.set((s) => { (s.units[t.id('A1')].x ??= {}).bellLuck = 1; });
      t.say(...spend).dice();
      t.ops('A2', [{ op: 'damage', to: '$x', roll: '99', type: 'psychic', ignoreAv: true }], { x: t.id('A1') });
      expect(t.evs('injury').at(-1), how).toMatchObject({ nat: 20, n: 20 });
      expect(t.asked.some((a) => a.title.includes("Cinder Lord's Boon")), how).toBe(true);
    }
  });
});

describe('sweep 3', () => {
  it('scn.sun-drowned-2.interacting-with-the-loci (13934), sweep 3: a failed search wakes nobody and leaves the Locus to be searched, and the player whose Hero finds the Brazier places it', () => {
    const t = scene(S2, { mode: 'pvpve' }).clear();
    search(t, 'A1', 'lc1', 1);
    expect(guards(t)).toHaveLength(0);
    search(t, 'A1', 'lc1'); expect(guards(t)).toHaveLength(1);
    search(t, 'A1', 'lc2'); expect(guards(t)).toHaveLength(2);
    search(t, 'B1', 'lc3', 1); expect(t.s.objs.some((o) => o.key === 'brazier')).toBe(false);
    search(t, 'B1', 'lc3');
    const ask = t.asked.filter((a) => a.title === 'Where does the Lost Brazier lie?');
    expect(ask.map((a) => a.u)).toEqual([t.id('B1')]);
    expect([guards(t).length, t.obj('brazier').held, t.gap('brazier', 'B1') <= 1.5]).toEqual([2, -1, true]);
  });
  it('scn.sun-drowned-2.interacting-with-the-loci (13934, 11037), sweep 3: with one free square beside the Hero it lies there, although others farther off are free', () => {
    const t = scene(S2, { size: 4 }).clear();
    search(t, 'A1', 'lc1'); search(t, 'A1', 'lc2');
    t.put('A1', 'lc3'); const sq = t.u('A1').sq, w = t.s.map.w, open = [1, -1, w, -w, w + 1, w - 1, -w + 1, -w - 1].map((d) => sq + d).find((q) => t.s.map.type[q] === 0 && t.s.units.every((u) => u.at !== 'in' || !cells(t, u).includes(q)) && t.s.objs.every((o) => o.sq !== q))!;
    t.set((s) => { s.map = { ...s.map, type: s.map.type.slice() }; for (const d of [-w - 1, -w, -w + 1, -1, 1, w - 1, w, w + 1]) if (sq + d !== open) s.map.type[sq + d] = 2; });
    fresh(t, 'A1').start('A1').dice([20, 20]).act(t.way('lc3')); if (t.s.ask?.point === 'square') t.answer(t.s.ask.options[0].id);
    expect(t.obj('brazier').sq).toBe(open);
  });
  it('scn.sun-drowned-2.using-the-brazier (13940, 13945), sweep 3: Party B claims the power, wins at once, and alone gets 48 Coins and the token', () => {
    const t = carrying(scene(S2, { mode: 'pvpve', size: 2 }).clear(), 'B1');
    t.ops('A1', [{ op: 'coins', n: '900' }]);
    bind(t, 'B1', 20);
    expect(t.end_).toMatchObject({ winner: 1 });
    expect(t.coins(1)).toBe(48);
    expect(t.s.scen.lasting).toMatchObject([{ side: 1, u: t.id('B1'), boon: `${FX}.boon` }]);
  });
  it('scn.sun-drowned-2.using-the-brazier (13941), sweep 3: the eruption burns rivals and Monsters as well, and nobody immune to fire', () => {
    const t = carrying(scene(S2, { mode: 'pvpve', size: 2 }).clear());
    t.put('A1', 'altar'); const w = t.s.map.w, a = t.u('A1').sq, g = guards(t)[0];
    t.set((s) => { for (const x of guards(t).slice(1)) s.units[x.id].at = 'gone'; s.units[t.id('B1')].sq = a + 2 * w; s.units[g.id].sq = a - 2 - 2 * w; for (const x of ['A1', 'B1']) s.units[t.id(x)].hp = 50; const b = s.units[t.id('B1')]; b.rules = b.rules.filter((r) => !r.r.startsWith('anc.')); });
    // Without the ancestry of B1, who is Resistant to fire.
    const hp = t.s.units[g.id].hp;
    fresh(t, 'A1').start('A1').dice([20, 1], [8, 7]).act(t.way('altar')); t.free();
    expect([50 - t.u('A1').hp, 50 - t.u('B1').hp, hp - t.s.units[g.id].hp]).toEqual([7, 7, 0]);
  });
});
