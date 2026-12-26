// An independent check of The Cursed Colossus of the Waste (14079) and The Cinder Lord's Obsidian Prison (14156). Expected values are worked out from the manuscript.
import { beforeAll, describe, expect, it } from 'vitest';
import { load, scene, type Scene, type SceneOpts } from './kit.ts';
import { C, legal, table, type Table } from '../kit.ts';
import { ctx } from '../../src/engine/flow.ts';
import { placeAt } from '../../src/engine/place.ts';

const C5 = 'scn.sun-drowned-5', C6 = 'scn.sun-drowned-6', COL = 'mon.cursed-colossus', LORD = 'mon.bound-cinder-lord', MEPH = 'mon.flame-mephit';
beforeAll(async () => {
  await load('scn-sun-drowned-3');
  C.addRule('fx.audsd3.ghost', 'fx.audsd3.ghost', { name: 'Ghost Step', mods: [{ q: 'moveThrough', v: 'all' }] });
  C.addRule('fx.audsd3.climber', 'fx.audsd3.climber', { name: 'Spider Hands', mods: [{ q: 'climb', v: 4 }] });
  C.addRule('fx.audsd3.wings', 'fx.audsd3.wings', { name: 'Wings', mods: [{ q: 'fly', v: 10 }] });
  C.addRule('fx.audsd3.cold', 'fx.audsd3.cold', { name: 'Cold Blood', mods: [{ q: 'immune', v: 'fire' }] });
});
const SWORD = { A1: { items: [{ e: 'wpn.longsword', q: 1 }] } };
const five = (o: SceneOpts = {}): Scene => scene(C5, { size: 2, rec: SWORD, ...o }).clear();
const six = (o: SceneOpts = {}): Scene => scene(C6, { size: 2, ...o }).clear();
const part = (t: Scene, p: string): number[] => t.s.map.features.find((f) => f.id === p)!.cells;
const body = (t: Scene, q: number): any => t.obj('statue').body!.find((i) => t.s.units[i].sq === q);
const wake = (t: Scene): Scene => t.hurt(body(t, part(t, 'coll')[0]), 'A1', 15);
const conds = (t: Table, who: string): string[] => t.u(who).cond.map((c) => c.c);
const stand = (t: Scene, who: string, q: number, z = 0): Scene => { t.set((s) => { const u = s.units[t.id(who)]; u.sq = q; u.z = z; }); return t; };
const give = (t: Table, who: string, r: string): void => { t.set((s) => { s.units[t.id(who)].rules.push({ r, id: s.nextId++, own: -1 } as never); }); };
let n = 0;
const hit = (t: Table, who: string, type: string, amount: number): void => {
  const k = `fx.audsd3.p${n++}`;
  C.addProg(`${k}#do`, k, [{ op: 'damage', to: '$x', roll: String(amount), type: type as never }]);
  t.run((g) => g.push('prog', { c: ctx({ self: -1, tgt: -1, by: -1, own: -1, ent: k, names: { x: t.id(who) } as never }), ps: [{ p: `${k}#do`, i: 0 }] }));
};
const used = (t: Table): number => (t.evs('av').at(-1) as unknown as { used: number }).used;
const NONE = { plain: [0, 0, 0, 0] as [number, number, number, number], hp: 60 };

describe('audit: the Colossus', () => {
  it('audit mon.cursed-colossus (14109): HP is halved last and rounds down, and LVL stops at 10', () => {
    const of = (size: number, lvl: number) => { const u = scene(C5, { size, lvl }).u('colossus'); return [u.hpMax, u.av, u.lvl, u.mon!.cv]; };
    // 5 x 1 x (5 + 2) / 2 = 17.5, 4 + 1, 2 + 3 is less than 6, and 4 x 10.
    expect(of(1, 2)).toEqual([17, 5, 6, 40]);
    // 5 x 3 x (5 + 8) / 2 = 97.5, 4 + 4, 11 is more than 10, and 4 x 34.
    expect(of(3, 8)).toEqual([97, 8, 10, 136]);
  });
  it('audit scn.sun-drowned-5.colossus-elevation (14101): the chest cavity at 3" is out of reach from the ground in front of it and from a leg, and in reach from the shoulders', () => {
    const go = (q: (t: Scene) => number, z: number) => { const t = five(); stand(t, 'A1', q(t), z).start('A1'); return t.no(t.way('heart')); };
    const beside = (t: Scene, ids: string[]): number => {
      const w = t.s.map.w, all = ['colb', 'cols', 'colc', 'coll'].flatMap((p) => part(t, p)), l = part(t, 'colc').flatMap((q) => [q - 1, q + 1, q - w, q + w]);
      return l.find((q) => (ids.length ? ids.some((p) => part(t, p).includes(q)) : !all.includes(q)))!;
    };
    expect(go((t) => beside(t, []), 0)).not.toBeNull();
    expect(go((t) => beside(t, ['cols']), 3)).toBeNull();
  });
  it('audit mon.cursed-colossus.glowing-rune-weakness (14125): the marker stays on the side of the back when the statue rises, whichever way the board is turned', () => {
    const sides = new Set<string>();
    for (let seed = 1; seed <= 8; seed++) {
      const t = five({ seed }), w = t.s.map.w, mean = (l: number[], f: (q: number) => number) => l.reduce((a, q) => a + f(q), 0) / l.length;
      const b = part(t, 'colb'), c = part(t, 'colc'), dx = mean(b, (q) => q % w) - mean(c, (q) => q % w), dy = mean(b, (q) => Math.floor(q / w)) - mean(c, (q) => Math.floor(q / w));
      const want = Math.abs(dx) > Math.abs(dy) ? [Math.sign(dx), 0] : [0, Math.sign(dy)];
      wake(t);
      const u = t.u('colossus').sq + w + 1, r = t.obj('rune').sq;
      expect([(r % w) - (u % w), Math.floor(r / w) - Math.floor(u / w)], `seed ${seed}`).toEqual(want);
      sides.add(want.join());
    }
    expect(sides.size).toBeGreaterThan(1);
  });
  it('audit mon.cursed-colossus.glowing-rune-weakness (14125): awake, its AV counts from the far side and not from beside the marker', () => {
    const go = (near: boolean): number => {
      const t = wake(five()), w = t.s.map.w, mid = t.u('colossus').sq + w + 1, d = t.obj('rune').sq - mid;
      stand(t, 'A1', mid + (near ? 2 : -2) * d).dice([10, 5]).start('A1').act('attack:0', 'colossus');
      return used(t);
    };
    expect([go(true), go(false)]).toEqual([0, 4]);
  });
  it('audit mon.cursed-colossus.glowing-rune-weakness (14125): from the shoulders of the inert statue, away from the marker, the AV counts for nothing', () => {
    const t = five(), cs = part(t, 'cols').filter((q) => t.gap('rune', q) > 1.5), w = t.s.map.w;
    const q = cs.find((x) => cs.includes(x + w))!;
    stand(t, 'A1', q, 3).dice([10, 5]).start('A1').act('attack:0', body(t, q + w));
    expect(used(t)).toBe(0);
  });
  it('audit mon.cursed-colossus.awaken-protocol (14154): a blow that defeats the statue outright counts once for the Tiebreaker, and pays its CV', () => {
    const t = five({ size: 1 });
    t.hurt(body(t, part(t, 'coll')[0]), 'A1', 40);
    expect([t.j.dealt(0, 'colossus'), t.coins(0)]).toEqual([15, 24]);
  });
  it('audit mon.cursed-colossus.awaken-protocol (14126): damage from several hands and to several parts adds up to the 15', () => {
    const t = five({ mode: 'pvpve' });
    t.hurt(body(t, part(t, 'coll')[0]), 'A1', 7).hurt(body(t, part(t, 'cols')[0]), 'B1', 7);
    expect(t.u('colossus').still).toBe(1);
    t.hurt(body(t, part(t, 'colb')[0]), 'B1', 1);
    expect([t.u('colossus').still, t.j.dealt(0, 'colossus'), t.j.dealt(1, 'colossus')]).toEqual([undefined, 7, 8]);
  });
  it('audit mon.cursed-colossus.awaken-protocol (14126): an area of damage reaches the inert statue, and hurts it once', () => {
    const t = five(), q = part(t, 'cols')[4];
    t.ops('A1', [{ op: 'area', at: '$q', shape: { burst: 2 }, hits: 'any' }, { op: 'damage', to: 'area', roll: '3', type: 'fire' }], { q: placeAt(q) });
    expect(t.u('colossus').hp).toBe(27);
  });
  it('audit mon.cursed-colossus.awaken-protocol (7730): whoever has a Climb Speed makes no Check', () => {
    const t = wake(five());
    t.ops('', [{ op: 'cond', to: '$x', c: 'prone' }], { x: t.id('colossus') });
    stand(t, 'A1', t.u('colossus').sq - 1);
    give(t, 'A1', 'fx.audsd3.climber');
    t.dice().start('A1').act(`ability:${COL}.awaken-protocol#act.climb@${t.id('colossus')}`);
    expect(t.u('A1').x?.aloft).toBe(1);
  });
  it('audit scn.sun-drowned-5.retrieving-the-heartstone (14128): once it has been picked up, a dropped Heartstone is an ordinary carried objective', () => {
    const t = five(), q = part(t, 'colc')[0];
    stand(t, 'A1', q, 3).start('A1').act(t.way('heart')).end();
    t.fell('A1');
    const o = t.obj('heart');
    expect(o.held).toBe(-1);
    t.put('A2', 'heart').start('A2');
    const ap = t.u('A2').ap;
    t.act(t.way('heart'));
    expect([ap - t.u('A2').ap, t.u('A2').carry]).toEqual([1, [o.id]]);
  });
  it('audit scn.sun-drowned-5.curse-of-binding (14145): a Hero who is Hidden or Knocked Out can be the one', () => {
    const count = (t: Scene) => t.s.units.filter((u) => u.key === 'mon.skeleton-warrior' && t.s.groups[u.group - 1].name === 'Skeletons of the Curse').length;
    const t = five({ size: 1 });
    t.set((s) => { s.scen.heart = 1; });
    t.ops('', [{ op: 'cond', to: '$x', c: 'invisible' }, { op: 'cond', to: '$x', c: 'hidden' }], { x: t.id('A1') });
    t.fire('monsterPhaseStart');
    expect(count(t)).toBeGreaterThan(0);
    const k = five();
    k.set((s) => { s.scen.heart = 1; }).fell('A1').fell('A2').fire('monsterPhaseStart');
    expect(count(k)).toBeGreaterThan(0);
  });
  it('audit scn.sun-drowned-5.scenario-minions (14141): the scenario says so to the setup', () => {
    expect([five().j.def.minionSwarm, six().j.def.minionSwarm]).toEqual([true, undefined]);
  });
  it('audit mon.cursed-colossus.target-priority (14113): a bearer who is no valid target does not count', () => {
    const t = wake(five()), w = t.s.map.w;
    t.put('A1', 14 * w + 16).put('A2', 22 * w + 16);
    t.set((s) => { const o = s.objs.find((x) => x.key === 'heart')!; delete o.cells; o.held = t.id('A2'); s.units[t.id('A2')].carry.push(o.id); s.scen.heart = 1; });
    t.ops('', [{ op: 'cond', to: '$x', c: 'invisible' }], { x: t.id('A2') });
    t.start('colossus');
    expect(t.u('colossus').mon!.primary).toBe(t.id('A1'));
  });
  const arena = (gap: number, who: Record<string, unknown> = {}, extra = '') => table({ rows: [`C..${'.'.repeat(gap)}A${extra}`, '...', '...'].map((r) => r.padEnd(3 + gap + 1 + extra.length, '.')), who: { C: { m: COL }, A: NONE, ...who } } as never);
  it('audit mon.cursed-colossus.falling-rubble (14115): at 8" and not at 9", and at 3" and not at 2"', () => {
    // `gap` empty squares between them: the distance is one more.
    const go = (gap: number) => { const t = arena(gap); t.start('C'); return conds(t, 'A').includes('prone'); };
    expect([go(1), go(2), go(7), go(8)]).toEqual([false, true, true, false]);
  });
  it('audit mon.cursed-colossus.falling-rubble (14115): every combatant within 2" of the target, a Monster too, and nobody at 3"', () => {
    const t = arena(4, { M: { m: MEPH, group: 2 }, B: NONE }, '.MB');
    t.start('C');
    expect([conds(t, 'A'), conds(t, 'M'), conds(t, 'B')].map((l) => l.includes('prone'))).toEqual([true, true, false]);
  });
  it('audit mon.cursed-colossus.crushing-fist (14118): the APL of the scenario is added', () => {
    const t = arena(1);
    t.set((s) => { s.apl = 6; });
    t.dice([12, 7]).start('C');
    expect(60 - t.u('A').hp).toBe(7 + 6);
  });
  it('audit mon.cursed-colossus.construct (14122): what 9.6 says of a Construct holds: it cannot be Poisoned', () => {
    const t = arena(3);
    t.run((g) => g.push('prog', { c: ctx({ self: -1, tgt: -1, by: -1, own: -1, ent: 'x', names: { x: t.id('C') } as never }), ps: [{ p: (C.addProg('fx.audsd3.psn#do', 'fx.audsd3.psn', [{ op: 'cond', to: '$x', c: 'poisoned', d: 4 }]), 'fx.audsd3.psn#do'), i: 0 }] }));
    expect(conds(t, 'C')).not.toContain('poisoned');
  });
  it('audit mon.cursed-colossus.siege-monster (14123): no double damage to a combatant', () => {
    const t = wake(five()), hp = t.u('A1').hp;
    t.hurt('A1', 'colossus', 3);
    expect(hp - t.u('A1').hp).toBe(3);
  });
  it('audit mon.cursed-colossus.cursed (14124): still Cursed after rounds have ended and all negative conditions are taken away', () => {
    const t = wake(five()).round().round();
    expect(conds(t, 'colossus')).toContain('cursed');
    t.ops('', [{ op: 'uncond', to: '$x', c: 'negative' }], { x: t.id('colossus') });
    expect(conds(t, 'colossus').filter((c) => c === 'cursed')).toHaveLength(1);
  });
});

const stone = (t: Scene, k: string): any => t.obj(k).body![0];
const lord = (t: Scene) => t.s.units.find((u) => u.key === LORD)!;
const lib = (t: Scene): 'A' | 'B' => ((t.s.scen.roles as string[])[0] === 'Liberators' ? 'A' : 'B');
const jail = (t: Scene): 'A' | 'B' => (lib(t) === 'A' ? 'B' : 'A');
const freed = (t: Scene): Scene => t.hurt(stone(t, 'gs1'), `${lib(t)}1`, 99).hurt(stone(t, 'gs2'), `${lib(t)}1`, 99);
const enmity = (t: Scene) => { const g = t.s.groups[lord(t).group - 1]; return [g.hostileToAll ?? false, g.mild ?? null]; };

describe('audit: the prison', () => {
  it('audit scn.sun-drowned-6.glyphic-stones (14173): with one Stone, that one is the majority', () => {
    const t = six({ size: 1 });
    t.hurt(stone(t, 'gs1'), 'A1', 99);
    expect(lord(t)).toBeDefined();
  });
  it('audit scn.sun-drowned-6.glyphic-stones (14220): its AV 2 counts against a blade', () => {
    const t = six({ rec: SWORD });
    t.put('A1', 'gs1').dice([10, 5]).start('A1').act('attack:0', stone(t, 'gs1'));
    expect(used(t)).toBe(2);
  });
  it('audit scn.sun-drowned-6.reinforce (14222): an undamaged Stone goes to 17 of 17, and a second Hero cannot do it again', () => {
    const t = six({ mode: 'pvpve' }), j = jail(t);
    t.put(`${j}1`, 'gs1').put(`${j}2`, 'gs1').dice([20, 20]).start(`${j}1`).act(t.way('gs1', 'reinforce')).end().free();
    expect([t.s.units[stone(t, 'gs1')].hp, t.s.units[stone(t, 'gs1')].hpMax]).toEqual([17, 17]);
    t.start(`${j}2`);
    expect(t.no(t.way('gs1', 'reinforce'))).not.toBeNull();
  });
  it('audit scn.sun-drowned-6.maintain-a-reinforced-stone (14224): the Liberators cannot, and it may be done again', () => {
    const t = six({ mode: 'pvpve' }), j = `${jail(t)}1`, l = `${lib(t)}1`;
    t.set((s) => { t.obj('gs1').x = { ...t.obj('gs1').x, reinforced: 1 }; s.units[stone(t, 'gs1')].hp = 2; });
    t.put(l, 'gs1').start(l);
    expect(t.no(t.way('gs1', 'maintain'))).not.toBeNull();
    t.end().put(j, 'gs1').start(j).act(t.way('gs1', 'maintain')).act(t.way('gs1', 'maintain'));
    expect(t.s.units[stone(t, 'gs1')].hp).toBe(8);
  });
  it('audit scn.sun-drowned-6.shatter (14226): its square is open ground afterwards', () => {
    const t = six(), q = t.obj('gs1').sq;
    t.hurt(stone(t, 'gs1'), 'A1', 99);
    t.put('A1', q);
    expect(t.u('A1').sq).toBe(q);
  });
  it('audit scn.sun-drowned-6.dais-energy (14230): not for whoever is Immune, nor when somebody else ends an activation', () => {
    const t = six(), q = part(t, 'dais')[0];
    stand(t, 'A1', q, 2);
    give(t, 'A1', 'fx.audsd3.cold');
    t.dice().start('A1').end();
    const u = six();
    stand(u, 'A1', q, 2);
    u.dice().start('A2').end();
    expect([...t.evs('damage'), ...u.evs('damage')]).toHaveLength(0);
  });
  it("audit scn.sun-drowned-6.cinder-lords-release (14228): until they are attacked they are nobody's enemy, and what strikes enemies leaves the Boon open", () => {
    const t = freed(six());
    t.ops('A1', [{ op: 'damage', to: 'enemies(self, 99)', roll: '3', type: 'psychic' }]);
    expect([t.s.scen.forfeit, lord(t).hp]).toEqual([undefined, 35]);
    t.start(lord(t).id);
    expect(t.s.scen.boon).toBe(1);
    const p = freed(six({ mode: 'pvpve' }));
    for (const w of ['A1', 'B1']) p.ops(w, [{ op: 'damage', to: 'enemies(self, 99)', roll: '1', type: 'psychic', if: `tgt.key == '${LORD}'` }]);
    expect(lord(p).hp).toBe(lord(p).hpMax);
  });
  it('audit scn.sun-drowned-6.cinder-lords-release (14228): a real attack by a Liberator is legal, and forfeits it even when it deals nothing', () => {
    const t = freed(six({ mode: 'pvpve', rec: { ...SWORD, B1: SWORD.A1 } })), u = lord(t), who = `${lib(t)}1`;
    t.set((s) => { s.units[u.id].av = 40; });
    stand(t, who, u.sq - 1, 2).start(who).act('attack:0', u.id);
    expect([t.s.scen.forfeit, enmity(t)]).toEqual([1, [true, null]]);
    t.end().start(lord(t).id);
    expect(t.s.scen.boon).toBeUndefined();
  });
  it("audit scn.sun-drowned-6.cinder-lords-release (R-244): a Summon of the Liberators makes them hostile to all but the Liberators' Heroes, and the Boon stays open", () => {
    const t = freed(six({ mode: 'pvpve' })), b = lib(t), side = b === 'A' ? 0 : 1;
    t.ops(`${b}1`, [{ op: 'summon', key: 'mon.summon.rift-hound', at: 'self', within: 3, act: false }]);
    const pet = t.s.units.find((u) => u.kind === 'summon')!, u = lord(t);
    t.set((s) => { s.units[pet.id].sq = u.sq - 1; s.units[pet.id].z = 2; });
    t.start(pet.id).act(`nat:${pet.nat[0]}`, u.id).end();
    expect([t.s.scen.forfeit, enmity(t)]).toEqual([undefined, [true, side ? ['', 'heroes'] : ['heroes', '']]]);
    t.start(lord(t).id);
    expect(t.s.scen.boon).toBe(side + 1);
  });
  it('audit scn.sun-drowned-6.cinder-lords-release (14228): attacked by the Jailers first and by a Liberator afterwards, it is forfeited all the same', () => {
    const t = freed(six({ mode: 'pvpve' }));
    t.hurt(lord(t).id as never, `${jail(t)}1`, 1).hurt(lord(t).id as never, `${lib(t)}1`, 1);
    expect([t.s.scen.forfeit, enmity(t)]).toEqual([1, [true, null]]);
  });
  it('audit scn.sun-drowned-6.cinder-lords-release (14228): forfeited, they cannot attack until the end of the next round, and do so after it', () => {
    const t = freed(six({ mode: 'pvpve' }));
    t.hurt(lord(t).id as never, `${lib(t)}1`, 1);
    stand(t, 'A1', lord(t).sq - 1, 2);
    // One enemy alone brings no Cinder Wall.
    t.clear(true).set((s) => { for (const u of s.units) if (u.key === LORD) u.at = 'in'; });
    for (const w of ['A2', 'B1', 'B2']) t.put(w, 0);
    const attacks = () => t.evs('attack').length;
    t.start(lord(t).id).end().round().start(lord(t).id).end();
    expect(attacks()).toBe(0);
    t.round();
    stand(t, 'A1', lord(t).sq - 1, 2);
    t.start(lord(t).id);
    expect(attacks()).toBeGreaterThan(0);
  });
  it('audit scn.sun-drowned-6.cinder-lords-release (14238): a Cinder Lord who never became hostile pays no CV', () => {
    const t = freed(six());
    t.start(lord(t).id).end().hurt(lord(t).id as never, 'A1', 999);
    expect([t.s.scen.boon, t.coins(0)]).toEqual([1, 0]);
  });
  it('audit scn.sun-drowned-6.cinder-lords-release (14228): the Boon is good for one roll', () => {
    const t = table({ rows: ['A'], who: { A: { plain: [0, 0, 0, 0], rules: ['fx.scn-sun-drowned-3.boon'] } } });
    const roll = () => { t.run((g) => g.push('check', { u: t.id('A'), ab: 'STR', kind: 'check', why: 'test', ent: 'act.interact' })); return (t.evs('check').at(-1) as unknown as { ok: boolean }).ok; };
    t.say("Spend the Cinder Lord's Boon", 'yes', 'yes').dice([20, 2], [20, 2]);
    expect([roll(), roll()]).toEqual([true, false]);
  });
});

describe('audit: the Cinder Lord and the Mephits', () => {
  it('audit mon.bound-cinder-lord (14189): Party Size 4 and APL 6', () => {
    const t = scene(C6, { size: 4, lvl: 6 }).clear(), u = lord(freed(t));
    // 5 x 4 x 12 / 2, 3 + 3, 10, and 3 x 26.
    expect([u.hpMax, u.av, u.lvl, u.mon!.cv]).toEqual([120, 6, 10, 78]);
  });
  const arena = (rows: string[], who: Record<string, unknown> = { A: NONE }) => table({ rows, who: { L: { m: LORD }, ...who } } as never);
  const wide = (r: string) => [r, ...Array(7).fill('.'.repeat(r.length))] as string[];
  const wall = (t: Table) => t.s.zones.find((z) => z.name === 'Cinder Wall');
  it('audit mon.bound-cinder-lord.cinder-wall (14193): the second enemy has to be within 8" too, and no wall is there for one', () => {
    const at = (r: string) => { const t = arena(wide(r), { A: NONE, B: NONE }); t.start('L'); const l = wall(t)?.cells, w = t.s.map.w; return l && Math.max(...[(q: number) => q % w, (q: number) => Math.floor(q / w)].map((f) => Math.max(...l.map(f)) - Math.min(...l.map(f)) + 1)); };
    // The Large space covers columns 0 and 1: column 9 is 8" away, and column 10 is 9".
    expect([at('L.....A..B..')! <= 7, at('L.....A...B.')]).toEqual([true, undefined]);
  });
  it('audit mon.bound-cinder-lord.cinder-wall (14193): movement through impassable terrain crosses it and takes 1d8 fire once, and a flier who walks does not', () => {
    const go = (r: string) => {
      const t = arena(wide('L.....A.....').map((x, i) => (i === 1 ? '......B.....' : x)), { A: NONE, B: NONE });
      t.start('L').end();
      const w = t.s.map.w, z = wall(t)!, q = z.cells.find((c) => c % w > 0 && c % w < w - 1 && !z.cells.includes(c - 1) && !z.cells.includes(c + 1) && !t.s.units.some((u) => [c - 1, c, c + 1].includes(u.sq)))!;
      stand(t as never, 'A', q - 1);
      give(t, 'A', r);
      const p = legal.path(t.s, t.id('A'), 'walk', q + 1)?.path ?? [];
      return { t, q, p };
    };
    const g = go('fx.audsd3.ghost');
    expect(g.p.map((x: any) => x[0])).toContain(g.q);
    const f = go('fx.audsd3.wings');
    expect(f.p.map((x: any) => x[0])).not.toContain(f.q);
    g.t.dice([8, 4]).start('A');
    const hp = g.t.u('A').hp;
    g.t.decide({ n: g.t.ask!.n, act: { k: 'move', mode: 'walk', path: g.p } });
    expect([hp - g.t.u('A').hp, g.t.left]).toEqual([4, 0]);
  });
  it('audit mon.bound-cinder-lord.cinder-wall (14193): whoever stands on the line stays there unhurt, may leave without the damage, and cannot come back', () => {
    const rows = wide('L.....A.....').map((x, i) => (i === 1 ? '......B.....' : x)), t = arena(rows, { A: NONE, B: NONE });
    const was = [t.u('A').sq, t.u('B').sq];
    t.start('L').end();
    const z = wall(t)!, on = ['A', 'B'].filter((k) => z.cells.includes(t.u(k).sq));
    expect([t.u('A').sq, t.u('B').sq]).toEqual(was);
    expect(on.length).toBeGreaterThan(0);
    const w = t.s.map.w, who = on[0], from = t.u(who).sq;
    t.dice().start(who);
    const out = [from + 1, from - 1, from + w, from + w + 1, from + w - 1].find((q) => !z.cells.includes(q) && t.no('move', [q % w, Math.floor(q / w)]) === null)!;
    t.move(out % w, Math.floor(out / w));
    expect([t.u(who).sq, t.u(who).hp]).toEqual([out, 60]);
    expect(t.no('move', [from % w, Math.floor(from / w)])).not.toBeNull();
    t.end().round();
    expect(t.s.patches).toHaveLength(0);
  });
  it('audit mon.bound-cinder-lord.cinder-volley (14194): at 10" and not at 11", for no more than three attacks', () => {
    const go = (gap: number) => { const t = arena([`L.${'.'.repeat(gap)}A..`, '.'.repeat(gap + 5)]); t.start('L'); return t.evs('attack').length; };
    // From 11" they fly up to the enemy, and use the two Scimitars.
    expect([go(9), go(10)]).toEqual([3, 2]);
  });
  it('audit mon.bound-cinder-lord.cinder-volley (14194): the attack is known before any Cinder Lord has acted', async () => {
    const { D } = await import('../../src/engine/data.ts');
    await load('scn-sun-drowned-3');
    // 14194: "Each attack deals **1d6 + 1 fire damage**", as the data now writes it.
    expect(D.nat(`${LORD}.cinder-volley`)).toMatchObject({ kind: 'ranged', range: 10, dmg: [{ roll: '1d6 + 1', type: 'fire' }] });
  });
  it('audit mon.bound-cinder-lord.scimitar-of-cinders (14197): APL 5 adds 2', () => {
    const t = arena(['L.A']);
    t.set((s) => { s.apl = 5; });
    t.dice([10, 5], [6, 2], [10, 5], [6, 2]).start('L');
    expect(60 - t.u('A').hp).toBe(2 * (5 + 2 + 2));
  });
  it('audit mon.bound-cinder-lord.multi-attack (14204): both at the Engaged enemy, and never three', () => {
    const t = arena(['L.A']);
    t.start('L');
    expect(t.evs('attack')).toHaveLength(2);
  });
  it('audit mon.bound-cinder-lord.immune (14201): fire does nothing, and lightning does', () => {
    const t = arena(['L...A']), hp = t.u('L').hp;
    hit(t, 'L', 'fire', 9);
    expect(t.u('L').hp).toBe(hp);
    hit(t, 'L', 'lightning', 4);
    expect(hp - t.u('L').hp).toBe(4);
  });
  it('audit mon.bound-cinder-lord.vulnerable (14202): 6 ice is 12, for AV does not count against it', () => {
    const t = arena(['L...A']), hp = t.u('L').hp;
    hit(t, 'L', 'ice', 6);
    expect(hp - t.u('L').hp).toBe(12);
  });
  it('audit mon.bound-cinder-lord.cinder-haste (14203): unused, it does not trigger again in the next activation, which may then hold a Volley with the additional die', () => {
    const t = arena([`L${'.'.repeat(24)}A`, '.'.repeat(26)]);
    t.set((s) => { const u = s.units[t.id('L')]; u.hp = 5; u.spd = 0; });
    t.start('L').end().round();
    expect(t.evs('attack')).toHaveLength(0);
    t.set((s) => { s.units[t.id('A')].sq = 6; });
    t.dice([6, 1], [6, 2], [6, 2], [6, 2]).start('L');
    // (1 + 2 + 1) + (2 + 1) + (2 + 1), with a retained 1 that is no Total Miss beside a 2.
    expect([t.evs('attack').length, 60 - t.u('A').hp, t.left]).toEqual([3, 10, 0]);
  });
  it('audit mon.bound-cinder-lord.wish (14205): it adds nothing to a fight', () => {
    const t = arena(['L...A']);
    expect(t.u('L').rules.filter((r) => String((r as { r?: string }).r ?? r).endsWith('.wish'))).toHaveLength(1);
    expect(C.rules.get(`${LORD}.wish`)!.spec.on ?? []).toHaveLength(0);
  });
  it('audit mon.flame-mephit.death-burst (14209): a diagonal neighbour is farther than 1", another Mephit is immune, and it bursts once', () => {
    const t = table({ rows: ['.FA', 'B..', '.G.'], who: { F: { m: MEPH }, G: { m: MEPH }, A: NONE, B: NONE } } as never);
    t.dice([4, 4]);
    hit(t, 'F', 'psychic', 20);
    expect([60 - t.u('A').hp, 60 - t.u('B').hp, t.u('G').hp, t.left]).toEqual([4, 0, 8, 0]);
  });
  it('audit mon.flame-mephit (14209): flies 6", and is worth its CV of 2', () => {
    const t = six(), f = t.s.units.find((u) => u.key === MEPH)!;
    t.hurt(f.id as never, 'A1', 99);
    expect(t.coins(0)).toBe(2);
    expect(C.rules.get(`${MEPH}.move`)!.spec.mods).toEqual([{ q: 'fly', v: 6 }]);
  });
  it('audit mon.flame-mephit.vulnerable (14209): 3 ice is 6; audit mon.flame-mephit.immune: 9 fire is none; audit mon.flame-mephit.small: Size S', () => {
    const t = table({ rows: ['F..A'], who: { F: { m: MEPH }, A: NONE } } as never);
    hit(t, 'F', 'fire', 9); hit(t, 'F', 'ice', 3);
    expect([t.u('F').hp, t.u('F').sz]).toEqual([2, 0]);
  });
  it('audit mon.flame-mephit.cinder-claws (14209): one attack for each activation, and fire', () => {
    const t = table({ rows: ['F.A'], who: { F: { m: MEPH }, A: NONE } } as never);
    give(t, 'A', 'fx.audsd3.cold');
    t.start('F');
    expect([t.evs('attack').length, t.u('A').hp]).toEqual([1, 60]);
  });
});
