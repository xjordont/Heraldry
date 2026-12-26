// An independent check of The Cursed Colossus of the Waste (14079) and The Cinder Lord's Obsidian Prison (14156). Expected values are worked out from the manuscript.
import { beforeAll, describe, expect, it } from 'vitest';
import { load, scene, type Scene, type SceneOpts } from './kit.ts';
import { C, legal, table, type Table } from '../kit.ts';
import { OPS } from '../../src/engine/core.ts';
import { ctx } from '../../src/engine/flow.ts';
import { placeAt } from '../../src/engine/place.ts';
import { openCampaign } from '../../src/campaign/index.ts';
import { Camp, heroes } from '../../src/campaign/bench.ts';
import { ready } from '../kit.ts';

const C5 = 'scn.sun-drowned-5', C6 = 'scn.sun-drowned-6', COL = 'mon.cursed-colossus', LORD = 'mon.bound-cinder-lord', MEPH = 'mon.flame-mephit';
beforeAll(async () => {
  await load('scn-sun-drowned-3');
  C.addRule('fx.audsd3.ghost', 'fx.audsd3.ghost', { name: 'Ghost Step', mods: [{ q: 'moveThrough', v: 'all' }] });
  C.addRule('fx.audsd3.climber', 'fx.audsd3.climber', { name: 'Spider Hands', mods: [{ q: 'climb', v: 4 }] });
  C.addRule('fx.audsd3.wings', 'fx.audsd3.wings', { name: 'Wings', mods: [{ q: 'fly', v: 10 }] });
  C.addRule('fx.audsd3.kit', 'fx.audsd3.kit', { name: 'Kit', mods: [{ q: 'checkAdv', if: "ab == 'STR' && kind == 'climb'" }] });
  C.addRule('fx.audsd3.nohands', 'fx.audsd3.nohands', { name: 'No Hands', mods: [{ q: 'noClimb' }] });
  C.addRule('fx.audsd3.cold', 'fx.audsd3.cold', { name: 'Cold Blood', mods: [{ q: 'immune', v: 'fire' }] });
});
/** A1 on the ground beside the awake Colossus, which is Prone, with the squares of its other sides free. */
const prone = (o: SceneOpts = {}): Scene => {
  const t = wake(five(o));
  t.ops('', [{ op: 'cond', to: '$x', c: 'prone' }], { x: t.id('colossus') });
  return stand(t, 'A1', t.u('colossus').sq - 1);
};
const CLIMB = (t: Scene): string => `ability:${COL}.awaken-protocol#act.climb@${t.id('colossus')}`;
const LIFT = (t: Scene): string => `ability:${COL}.awaken-protocol#act.take@${t.id('colossus')}`;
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
    expect(t.u('A1').x?.on).toMatchObject({ u: t.id('colossus') });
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

describe('closing audit', () => {
  const inside = (t: Scene, who: string): boolean => { const c = t.u('colossus'), w = t.s.map.w, d = t.u(who).sq - c.sq; return [0, 1, 2].some((y) => [0, 1, 2].some((x) => d === y * w + x)); };
  const climbed = (o: SceneOpts = {}): Scene => { const t = prone(o); give(t, 'A1', 'fx.audsd3.climber'); return t.start('A1').act(CLIMB(t)); };
  it('close mon.cursed-colossus.awaken-protocol (14126): whoever has climbed stands on its body, 2" up, and is adjacent to it and to nobody on the ground', () => {
    const t = climbed(), w = t.s.map.w;
    expect([inside(t, 'A1'), t.u('A1').z]).toEqual([true, 2]);
    // The square that they left is free for another, who can climb as well.
    stand(t, 'A2', t.u('colossus').sq - 1);
    give(t, 'A2', 'fx.audsd3.climber');
    t.end().start('A2').act(CLIMB(t));
    expect([inside(t, 'A2'), t.u('A2').sq === t.u('A1').sq, t.u('A2').sq % w >= 0]).toEqual([true, false, true]);
  });
  it('close mon.cursed-colossus.awaken-protocol (1303): 2" up are 4" of movement, too far for a Speed of 3", and with a Climb Speed they are 2"', () => {
    const go = (spd: number, r?: string): string | null => { const t = prone(); t.set((s) => { s.units[t.id('A1')].spd = spd * 2; s.units[t.id('A1')].items = []; }); if (r) give(t, 'A1', r); t.start('A1'); return t.no(CLIMB(t)); };
    expect(go(4)).toBeNull();
    expect(go(3)).not.toBeNull();
    expect(go(3, 'fx.audsd3.climber')).toBeNull();
  });
  it('close mon.cursed-colossus.awaken-protocol (1303, 1317): the Check is a Climb Check, and neither a Prone Hero nor one whom a rule keeps from climbing can try', () => {
    const t = prone();
    give(t, 'A1', 'fx.audsd3.kit');
    t.dice([20, 1], [20, 19]).start('A1').act(CLIMB(t));
    expect([!!t.u('A1').x?.on, t.left]).toEqual([true, 0]);
    const p = prone();
    p.ops('', [{ op: 'cond', to: '$x', c: 'prone' }], { x: p.id('A1') });
    p.start('A1');
    expect(p.no(CLIMB(p))).not.toBeNull();
    const q = prone();
    give(q, 'A1', 'fx.audsd3.nohands');
    q.start('A1');
    expect(q.no(CLIMB(q))).not.toBeNull();
  });
  it('close mon.cursed-colossus.awaken-protocol (1303): the Climb leaves the melee distance of another enemy, who may answer it, and a failed one does not', () => {
    const go = (die: number): number => {
      const t = prone({ mode: 'pvpve', rec: { ...SWORD, B1: SWORD.A1 } }), w = t.s.map.w;
      stand(t, 'B1', t.u('A1').sq - 1);
      t.say('react.reflex-attack').dice([20, die], ...(die > 10 ? [[10, 3], [10, 3]] as [number, number][] : [])).start('A1').act(CLIMB(t));
      expect(w).toBeGreaterThan(0);
      return t.evs('attack').length;
    };
    expect([go(20), go(1)]).toEqual([1, 0]);
  });
  it('close mon.cursed-colossus.awaken-protocol (14128): when it is no longer Prone, all on it land outside its space, fall 2", lose 1 HP, and are Prone', () => {
    const t = climbed(), hp = t.u('A1').hp;
    t.end().ops('', [{ op: 'uncond', to: '$x', c: 'prone' }], { x: t.id('colossus') });
    // 4.4.10: 1 HP for each full 1" beyond the first.
    expect([inside(t, 'A1'), t.u('A1').z, t.u('A1').x?.on, hp - t.u('A1').hp, conds(t, 'A1')]).toEqual([false, 0, undefined, 1, ['prone']]);
  });
  it('close mon.cursed-colossus.awaken-protocol (14128): Prone and Slowed, it keeps them when only the Slowed ends', () => {
    const t = climbed().end();
    t.ops('', [{ op: 'cond', to: '$x', c: 'slowed' }, { op: 'uncond', to: '$x', c: 'slowed' }], { x: t.id('colossus') });
    expect([inside(t, 'A1'), t.evs('fall').length]).toEqual([true, 0]);
  });
  it('close mon.cursed-colossus.awaken-protocol (14128): at the start of its activation it stands up, and they are down before it acts', () => {
    const t = climbed().end();
    t.start('colossus');
    const all = t.ev.map((e) => e.t), fall = all.indexOf('fall'), hit = all.lastIndexOf('attack');
    expect(fall).toBeGreaterThan(-1);
    expect(hit === -1 || hit > fall).toBe(true);
    expect(t.u('A1').x?.on).toBeUndefined();
  });
  it('close mon.cursed-colossus.awaken-protocol (14128): a Knocked Out Hero on it is put down as well, and a defeated Colossus leaves the Heartstone on the ground beside nobody', () => {
    const t = climbed().end();
    t.ops('', [{ op: 'lose', to: '$x', roll: '999', sure: true }], { x: t.id('A1') });
    expect(t.u('A1').x?.on).toBeDefined();
    t.hurt('colossus', 'A2', 999);
    const heart = t.obj('heart');
    expect([t.u('colossus').at, t.u('A1').x?.on, t.u('A1').z, heart.held, !!heart.gone]).toEqual(['dead', undefined, 0, -1, false]);
  });
  it('close mon.cursed-colossus.awaken-protocol (14126): a Hero pushed off it falls to the ground', () => {
    const t = climbed().end();
    t.ops('colossus', [{ op: 'push', to: '$x', d: 5, dir: '7' }], { x: t.id('A1') });
    // 4.4.10: from 2", and so 1 HP.
    expect([inside(t, 'A1'), t.u('A1').x?.on, t.u('A1').z, conds(t, 'A1').includes('prone'), t.evs('fall').length]).toEqual([false, undefined, 0, true, 1]);
  });
  it('close mon.cursed-colossus.awaken-protocol (14126): the chest cavity is robbed from on top alone, once, and then its rules are those of a carried objective', () => {
    const t = prone().start('A1');
    expect(t.no(LIFT(t))).not.toBeNull();
    const c = climbed();
    c.act(LIFT(c));
    expect(c.u('A1').carry).toEqual([c.obj('heart').id]);
    c.end();
    stand(c, 'A2', c.u('colossus').sq - 1); give(c, 'A2', 'fx.audsd3.climber');
    c.start('A2').act(CLIMB(c));
    expect(c.no(LIFT(c))).not.toBeNull();
  });
  it('close mon.cursed-colossus.awaken-protocol (14126): areas over the middle and over one leg hurt the statue once each, and one for allies alone does not', () => {
    const go = (q: (t: Scene) => number, hits: 'any' | 'ally'): number => { const t = five(); t.ops('A1', [{ op: 'area', at: '$q', shape: { burst: 2 }, hits }, { op: 'damage', to: 'area', roll: '3', type: 'fire' }], { q: placeAt(q(t)) }); return t.u('colossus').hp; };
    // 30 HP at Party Size 2 and APL 1.
    expect([go((t) => t.u('colossus').sq + t.s.map.w + 1, 'any'), go((t) => part(t, 'coll')[0], 'any'), go((t) => part(t, 'coll')[0], 'ally')]).toEqual([27, 27, 30]);
  });
  it('close mon.cursed-colossus.awaken-protocol (14126): an area whose damage reaches 15 wakes it', () => {
    const t = five();
    t.ops('A1', [{ op: 'area', at: '$q', shape: { burst: 2 }, hits: 'any' }, { op: 'damage', to: 'area', roll: '15', type: 'fire' }], { q: placeAt(part(t, 'cols')[0]) });
    expect([t.u('colossus').still, t.u('colossus').hp, t.j.dealt(0, 'colossus')]).toEqual([undefined, 15, 15]);
  });
  it('close mon.cursed-colossus.glowing-rune-weakness (14125): the marker moves with it, and a Hero beside the place where it was has to beat the AV again', () => {
    const t = wake(five()), w = t.s.map.w, was = t.obj('rune').sq, d = was - (t.u('colossus').sq + w + 1);
    t.run((g) => g.push('place', { u: t.id('colossus'), sq: t.u('colossus').sq + 5, by: -1, k: 'teleport' }));
    expect(t.obj('rune').sq).toBe(t.u('colossus').sq + w + 1 + d);
  });
  it('close mon.cursed-colossus.glowing-rune-weakness (14125): a Hero alone, for a Monster beside the marker meets the AV', () => {
    const t = wake(five()), w = t.s.map.w, mid = t.u('colossus').sq + w + 1, d = t.obj('rune').sq - mid;
    t.ops('', [{ op: 'arrive', units: [{ m: 'mon.skeleton-warrior' }], at: '$x', hostile: 'all' }], { x: t.id('A1') });
    const m = t.s.units.find((u) => u.key === 'mon.skeleton-warrior' && u.at === 'in')!;
    t.set((s) => { s.units[m.id].sq = mid + 2 * d; });
    C.addProg('fx.audsd3.hew#do', 'fx.audsd3.hew', [{ op: 'attack', who: 'self', at: 'tgt' }]);
    t.run((g) => g.push('prog', { c: ctx({ self: m.id, tgt: t.id('colossus'), by: m.id, own: m.id, ent: 'fx.audsd3.hew' }), ps: [{ p: 'fx.audsd3.hew#do', i: 0 }] }));
    expect(used(t)).toBeGreaterThan(0);
  });
  it('close mon.cursed-colossus.glowing-rune-weakness (14125): it moves with it at every step of a move, so a Reflex Attack in the middle of one finds it there', () => {
    const t = wake(five()), off = t.obj('rune').sq - t.u('colossus').sq, c = t.id('colossus'), at: number[] = [];
    C.addRule('fx.audsd3.spy', 'fx.audsd3.spy', { name: 'Spy', on: [{ at: 'moveStep', do: [{ op: 'custom', fn: 'audsd3Spy' }] }] });
    (OPS as unknown as Record<string, unknown>)['x:audsd3Spy'] = (g: { s: typeof t.s; pop: () => void }) => { at.push(g.s.objs.find((o) => o.key === 'rune')!.sq - g.s.units[c].sq); return g.pop(); };
    give(t, 'colossus', 'fx.audsd3.spy');
    const q = t.u('colossus').sq;
    t.run((g) => g.push('move', { u: c, mode: 'walk', path: [[q + 1, 'w'], [q + 2, 'w']], max: 10 }));
    // During the second step it is never two steps behind.
    expect([t.u('colossus').sq - q, at.length, Math.abs(at[1] - off) <= 1]).toEqual([2, 2, true]);
    expect(t.obj('rune').sq - t.u('colossus').sq).toBe(off);
  });
  it('close scn.sun-drowned-5 (14154): what is dealt to it awake counts too, beside what was dealt to the statue', () => {
    const t = five({ mode: 'pvpve' });
    wake(t).hurt('colossus', 'B1', 6);
    expect([t.j.dealt(0, 'colossus'), t.j.dealt(1, 'colossus')]).toEqual([15, 6]);
    // A blow of more than the HP left counts for no more than there was.
    const u = five({ mode: 'pvpve' });
    u.hurt(body(u, part(u, 'coll')[0]), 'B1', 7).hurt(body(u, part(u, 'cols')[0]), 'A1', 99);
    expect([u.j.dealt(0, 'colossus'), u.j.dealt(1, 'colossus'), u.u('colossus').at]).toEqual([23, 7, 'dead']);
  });
  it('close scn.sun-drowned-5 (14147): the bearer leaves with the Heartstone by any edge', () => {
    const t = five({ mode: 'pvpve' });
    t.set((s) => { const o = s.objs.find((x) => x.key === 'heart')!; delete o.cells; o.held = t.id('A1'); s.units[t.id('A1')].carry.push(o.id); s.scen.heart = 1; });
    const { w, h } = t.s.map, exits = t.j.def.exits!(t.s, t.u('A1'))!;
    expect([exits.some((q) => q < w), exits.some((q) => q >= w * (h - 1)), exits.some((q) => q % w === 0), exits.some((q) => q % w === w - 1)]).toEqual([true, true, true, true]);
    expect(t.j.def.exits!(t.s, t.u('B1'))).toBeNull();
  });
  it('close scn.sun-drowned-5 (14137); close scn.sun-drowned-6 (14216): the parties deploy at opposite edges, no more than 6" from them', () => {
    for (const t of [five({ mode: 'pvpve' }), six({ mode: 'pvpve' })]) {
      const { w, h } = t.s.map, far = (l: number[], f: (q: number) => number) => Math.max(...l.map(f)), A = t.s.map.zones.A, B = t.s.map.zones.B;
      const edges = [(q: number) => Math.floor(q / w), (q: number) => h - 1 - Math.floor(q / w), (q: number) => q % w, (q: number) => w - 1 - (q % w)];
      const a = edges.findIndex((f) => far(A, f) < 6), b = edges.findIndex((f) => far(B, f) < 6);
      expect([a >= 0, b, [w, h]]).toEqual([true, a ^ 1, [36, 36]]);
    }
  });
  it('close scn.sun-drowned-6 (14183, 14209): 2 Chests with one ordinary roll each, and two Mephits, Awake, while no Cinder Lord is there', () => {
    const t = six();
    expect(t.s.objs.filter((o) => o.kind === 'chest').map((o) => [o.x?.n ?? 1, o.x?.mode ?? 'normal'])).toEqual([[1, 'normal'], [1, 'normal']]);
    const m = t.s.units.filter((u) => u.key === MEPH);
    expect([m.length, m.every((u) => t.s.groups[u.group - 1].awake), lord(t)]).toEqual([2, true, undefined]);
  });
  it('close scn.sun-drowned-6 (14238): a hostile Cinder Lord who has granted the Boon and is then defeated still pays', () => {
    const t = freed(six()), side = 0;
    // A Monster's blow makes them hostile, and the Boon stays open.
    const m = t.s.units.find((u) => u.key === MEPH)!;
    t.hurt(lord(t).id as never, m.id as never, 1).start(lord(t).id).end();
    expect(t.s.scen.boon).toBe(1);
    const was = t.coins(side);
    t.hurt(lord(t).id as never, 'A1', 999);
    // 3 x (2 + 4 x 1).
    expect(t.coins(side) - was).toBe(18);
  });
  it('close scn.sun-drowned-6 (14234): intact Stones in the minority do not hold the prison, although each of them is Reinforced', () => {
    const t = six({ mode: 'pvpve' }), b = `${jail(t)}1`;
    const n = t.s.objs.filter((o) => o.kind === 'stone').length;
    expect(n).toBeGreaterThanOrEqual(3);
    t.set((s) => { for (const o of s.objs) if (o.kind === 'stone') o.x = { ...o.x, reinforced: 1 }; });
    for (let i = 1; i <= Math.floor(n / 2) + 1; i++) t.hurt(stone(t, `gs${i}`), b, 99);
    t.set((s) => { s.units[lord(t).id].at = 'gone'; }).until(5);
    expect(t.end_).toBeNull();
  });
  it('close scn.sun-drowned-6.cinder-lords-release (14228): an attack that is wholly blocked by the other side still makes them hostile, and their next activation grants the Boon and goes on', () => {
    const t = freed(six({ mode: 'pvpve', rec: { A1: SWORD.A1, B1: SWORD.A1 } })), u = lord(t), who = `${jail(t)}1`;
    t.set((s) => { s.units[u.id].av = 40; });
    stand(t, who, u.sq - 1, 2).start(who).act('attack:0', u.id).end();
    const side = lib(t) === 'B' ? 1 : 0;
    expect([t.s.scen.forfeit, t.s.scen.stirred, enmity(t)]).toEqual([undefined, 1, [true, side ? ['', 'heroes'] : ['heroes', '']]]);
    t.start(lord(t).id);
    expect(t.s.scen.boon).toBe(side + 1);
  });
  it('close scn.sun-drowned-6.cinder-lords-release (14228): defeated before their next activation, they grant nothing', () => {
    const t = freed(six({ mode: 'pvpve' }));
    t.hurt(lord(t).id as never, `${jail(t)}1`, 999);
    expect([lord(t).at, t.s.scen.boon]).toEqual(['dead', undefined]);
    // 18 Coins of CV for the party that struck the blow.
    expect(t.coins(jail(t) === 'A' ? 0 : 1)).toBeGreaterThanOrEqual(18);
  });
  it('close scn.sun-drowned-6.cinder-lords-release (14228): after the Boon a Hero of the Liberators may attack them, and nothing is forfeited', () => {
    const t = freed(six());
    t.start(lord(t).id).end().hurt(lord(t).id as never, 'A1', 1);
    expect([t.s.scen.boon, t.s.scen.forfeit]).toEqual([1, undefined]);
  });

  const field = (r: Record<number, string>, who: Record<string, unknown>) => table({ rows: Array.from({ length: 9 }, (_, i) => r[i] ?? '.'.repeat(14)), who: { L: { m: LORD }, ...who } } as never);
  const fire = (t: Table) => t.s.zones.find((z) => z.name === 'Cinder Wall')!;
  it('close mon.bound-cinder-lord.cinder-wall (14193): the line is 6" long, covers both enemies, and is closed to its maker', () => {
    const t = field({ 0: 'L.....A.......', 1: '......B.......' }, { A: NONE, B: NONE });
    t.start('L');
    const z = fire(t), w = t.s.map.w;
    expect(z.cells).toHaveLength(6);
    expect([z.cells.includes(t.u('A').sq), z.cells.includes(t.u('B').sq), t.evs('attack').length]).toEqual([true, true, 0]);
    const free = z.cells.filter((q) => q !== t.u('A').sq && q !== t.u('B').sq);
    expect(t.s.patches.flatMap((p) => p.cells).sort()).toEqual([...free].sort());
    expect(t.s.patches.every((p) => p.type === 2)).toBe(true);
    // R-243: the Cinder Lord gets no exception.
    t.end().start('L', {});
    const p = legal.path(t.s, t.id('L'), 'walk', free.find((q) => q % w < w - 1)!)?.path ?? [];
    expect(p).toEqual([]);
  });
  it('close mon.bound-cinder-lord.cinder-wall (14193): it does not block LOS', () => {
    const t = field({ 0: 'L.....A.......', 1: '......B.......' }, { A: NONE, B: NONE });
    t.start('L').end();
    const z = fire(t), w = t.s.map.w, q = z.cells.find((c) => c % w > 0 && c % w < 13 && !z.cells.includes(c - 1) && !t.s.units.some((u) => [c - 1, c, c + 1].includes(u.sq)))!;
    stand(t as never, 'A', q - 1); stand(t as never, 'B', q + 1);
    C.addProg('fx.audsd3.see#do', 'fx.audsd3.see', [{ op: 'lose', to: '$x', roll: '1', if: 'los(self, tgt)' }]);
    t.run((g) => g.push('prog', { c: ctx({ self: t.id('A'), tgt: t.id('B'), by: t.id('A'), own: t.id('A'), ent: 'fx.audsd3.see', names: { x: t.id('B') } as never }), ps: [{ p: 'fx.audsd3.see#do', i: 0 }] }));
    expect(t.u('B').hp).toBe(59);
  });
  it('close mon.bound-cinder-lord.cinder-wall (14193): a second crossing in the round is free of damage, and another combatant takes their own', () => {
    const t = field({ 0: 'L.....A.......', 1: '......B.......' }, { A: NONE, B: NONE });
    t.start('L').end();
    const z = fire(t), w = t.s.map.w, q = z.cells.find((c) => c % w > 0 && c % w < w - 1 && !z.cells.includes(c - 1) && !t.s.units.some((u) => [c - 1, c, c + 1].includes(u.sq)))!;
    const cross = (who: string, from: number, to: number) => { stand(t as never, who, from); t.start(who); const p = legal.path(t.s, t.id(who), 'walk', to)!.path; t.decide({ n: t.ask!.n, act: { k: 'move', mode: 'walk', path: p } }).end(); };
    give(t, 'A', 'fx.audsd3.ghost'); give(t, 'B', 'fx.audsd3.ghost');
    t.dice([8, 4], [8, 6]);
    cross('A', q - 1, q + 1);
    t.set((s) => { s.units[t.id('A')].ap = 3; });
    cross('A', q + 1, q - 1);
    t.set((s) => { s.units[t.id('A')].sq = 13; });
    cross('B', q - 1, q + 1);
    expect([60 - t.u('A').hp, 60 - t.u('B').hp, t.left]).toEqual([4, 6, 0]);
  });
  it('close mon.bound-cinder-lord.cinder-volley (14194): not in the activation in which Cinder Haste triggers, although nobody is Engaged', () => {
    const t = table({ rows: ['L.........A...', '..............'], who: { L: { m: LORD }, A: NONE } } as never);
    t.set((s) => { const u = s.units[t.id('L')]; u.hp = Math.floor(u.hpMax / 2); });
    t.start('L');
    expect(t.evs('attack').some((e) => JSON.stringify(e).includes('cinder-volley'))).toBe(false);
  });
  it('close mon.bound-cinder-lord.cinder-volley (14194): against an enemy who is out of sight there is none', () => {
    const t = table({ rows: ['L..#...A......', '...#..........', '...#..........', '...#..........'], who: { L: { m: LORD }, A: NONE } } as never);
    t.start('L');
    expect(t.evs('attack').some((e) => JSON.stringify(e).includes('cinder-volley'))).toBe(false);
  });
});

describe('sweep 3', () => {
  const on5 = (t: Scene, who: string): boolean => !!t.u(who).x?.on;
  const under = (...cs: string[]): Scene => { const t = wake(five()); t.ops('', cs.map((c) => ({ op: 'cond', to: '$x', c })) as never, { x: t.id('colossus') }); stand(t, 'A1', t.u('colossus').sq - 1); give(t, 'A1', 'fx.audsd3.climber'); return t; };
  it('mon.cursed-colossus.awaken-protocol (14126), sweep 3: Immobilized or Stunned serves as well as Prone, Weakened does not, and one of two is enough to stay on it', () => {
    for (const c of ['immobilized', 'stunned']) { const t = under(c).start('A1').act(CLIMB(under(c))); expect(on5(t, 'A1'), c).toBe(true); }
    const no = under('weakened').start('A1'); expect(no.no(CLIMB(no))).not.toBeNull();
    const t = under('prone', 'immobilized'); t.start('A1').act(CLIMB(t)).end();
    const drop = (c: string) => t.ops('', [{ op: 'uncond', to: '$x', c: c as never }], { x: t.id('colossus') });
    drop('prone'); expect(on5(t, 'A1')).toBe(true);
    drop('immobilized'); expect([on5(t, 'A1'), t.u('A1').z, t.evs('fall').length]).toEqual([false, 0, 1]);
  });
  it('mon.cursed-colossus.awaken-protocol (14126), sweep 3: inert it neither acts nor is chosen by the clock of its Group, and blows that its AV takes away wake nobody', () => {
    const t = five(), q = part(t, 'coll')[0];
    for (let i = 0; i < 4; i++) t.ops('A1', [{ op: 'damage', to: '$x', roll: '4', type: 'blunt' }], { x: body(t, q) });
    // AV 4 at APL 1.
    expect([t.u('colossus').still, t.u('colossus').hp]).toEqual([1, 30]);
    t.free().fire('monsterPhaseStart');
    expect(t.evs('attack')).toHaveLength(0);
  });
  it('mon.cursed-colossus.glowing-rune-weakness (14125), sweep 3: from on top of the fallen Colossus the AV counts for nothing on the side away from the marker', () => {
    const t = wake(five()); t.ops('', [{ op: 'cond', to: '$x', c: 'prone' }], { x: t.id('colossus') });
    const w = t.s.map.w, mid = t.u('colossus').sq + w + 1, d = t.obj('rune').sq - mid;
    stand(t, 'A1', mid - 2 * d); give(t, 'A1', 'fx.audsd3.climber');
    t.start('A1').act(CLIMB(t)); t.set((s) => { s.units[t.id('A1')].sq = mid - d; s.units[t.id('A1')].ap = 3; });
    expect(t.gap('rune', 'A1')).toBeGreaterThan(1);
    t.free().act('attack:0', 'colossus');
    expect(used(t)).toBe(0);
  });
  it("scn.sun-drowned-6.cinder-lords-release (14228, 1781), sweep 3: the token serves for an Injuries Roll too, and is then gone for Checks", () => {
    const t = six(), id = t.id('A1'), roll = () => t.run((g) => g.push('check', { u: id, ab: 'STR', kind: 'check', why: 'test', ent: 'act.interact' }));
    t.set((s) => { s.units[id].rules.push({ r: 'fx.scn-sun-drowned-3.boon', id: s.nextId++, own: id } as never); });
    t.say("Spend the Cinder Lord's Boon").dice().hurt('A1', 'A2', 999);
    expect(t.evs('injury').at(-1)).toMatchObject({ nat: 20, n: 20 });
    t.set((s) => { s.units[id].hp = 9; }).say("Spend the Cinder Lord's Boon", 'yes').dice([20, 5]); roll();
    expect([t.evs('check').at(-1)!.nat, t.left]).toEqual([5, 0]);
  });
});

describe("sweep 3, the second look at the Cinder Lord's Boon", () => {
  const ID = 'scn.sun-drowned-6.cinder-lords-release', OWN = 'fx.scn-sun-drowned-3.boon', TWIN = 'fx.scn-sun-drowned-1.boon', SPEND = "Spend the Cinder Lord's Boon";
  const holder = (...r: string[]): Scene => { const t = six(); for (const x of r) give(t, 'A1', x); return t; };
  const check = (t: Table, x: object = {}): void => { t.run((g) => g.push('check', { u: t.id('A1'), ab: 'STR', kind: 'check', why: 'test', ent: 'act.interact', ...x })); };
  const again = (t: Table): void => { t.set((s) => { const u = s.units[t.id('A1')]; u.hp = 9; u.cond = []; }); };
  it(`${ID} (14228), f2: on a Casting Check it is a Critical Cast, and no Disadvantage takes it away`, () => {
    const t = holder(OWN);
    t.say(SPEND, 'yes').dice(); check(t, { kind: 'cast', dis: ['a test'] });
    expect(t.evs('check').at(-1)).toMatchObject({ nat: 20, ok: true, crit: true });
  });
  it(`${ID} (14228), f2: kept at an Injuries Roll, it is rolled as usual, and the token is still there for the next one`, () => {
    const t = holder(OWN);
    t.dice([20, 16, 'Injuries']).hurt('A1', 'A2', 999);
    expect([t.evs('injury').at(-1)!.nat, t.left]).toEqual([16, 0]);
    again(t);
    t.say(SPEND, 'yes').dice().hurt('A1', 'A2', 999);
    expect(t.evs('injury').at(-1)).toMatchObject({ nat: 20, n: 20 });
    // The table's 20: half their Max HP, and on their feet.
    expect([t.u('A1').hp, conds(t, 'A1').includes('prone')]).toEqual([Math.floor(t.u('A1').hpMax / 2), false]);
  });
  it(`${ID} (14228, 1778), f2: a third Wound asks for no roll, so nothing is asked and nothing is spent`, () => {
    const t = holder(OWN);
    t.set((s) => { s.units[t.id('A1')].wounds = 2; });
    const n = t.asked.length;
    t.dice().hurt('A1', 'A2', 999);
    expect([t.u('A1').at, t.evs('injury').length, t.asked.slice(n).filter((a) => /Boon/.test(String(a.title))).length, t.u('A1').used[`adventure:${OWN}`]]).toEqual(['dead', 0, 0, undefined]);
  });
  it(`${ID} (14228, 13940), f2: it and the token of the Brazier are two tokens, each good for one roll`, () => {
    const t = holder(OWN, TWIN);
    t.say(SPEND, 'yes').dice().hurt('A1', 'A2', 999);
    expect(t.evs('injury').at(-1)).toMatchObject({ nat: 20 });
    again(t);
    t.say(SPEND, 'yes').dice().hurt('A1', 'A2', 999);
    expect(t.evs('injury').at(-1)).toMatchObject({ nat: 20 });
    again(t);
    t.say(SPEND, 'yes').dice([20, 7]); check(t);
    expect([t.evs('check').at(-1)!.nat, t.left]).toEqual([7, 0]);
  });
  it(`${ID} (14228), f2: spent on a Check, it is gone for the Injuries Roll, and it serves its bearer alone`, () => {
    const t = holder(OWN);
    t.say(SPEND, 'yes').dice(); check(t);
    t.say(SPEND, 'yes').dice([20, 16]).hurt('A1', 'A2', 999);
    expect([t.evs('injury').at(-1)!.nat, t.left]).toEqual([16, 0]);
    const x = holder(OWN);
    x.say(SPEND, 'yes').dice([20, 16]).run((g) => g.push('injury', { u: x.id('A2') }));
    expect([x.evs('injury').at(-1)!.nat, x.left]).toEqual([16, 0]);
  });
  it(`${ID} (14228), f2: "during a future adventure": the token just won does nothing in this one`, () => {
    const t = freed(six());
    t.say('A1').start(lord(t).id).end();
    expect(t.s.scen.boon).toBe(1);
    t.say(SPEND, 'yes').dice([20, 16]).hurt('A1', 'A2', 999);
    expect([t.evs('injury').at(-1)!.nat, t.left]).toEqual([16, 0]);
  });
  /** How many of so many equal tokens of one Hero are left after an adventure in which they spent one at an Injuries Roll. */
  const leftOf = async (n: number): Promise<number> => {
    openCampaign(await ready());
    const t = holder(OWN);
    t.say(SPEND, 'yes').dice().hurt('A1', 'A2', 999);
    const c = Camp.at('solo', [1, 1], (x) => { x.parties[0].boons = Array.from({ length: n }, () => ({ ent: ID, name: "Cinder Lord's Boon", r: OWN, hero: 'h1' })); });
    c.dice([6, 2, 'Core Scenario'], [10, 5, 'Event'], [20, 6, 'Journey']).go(...heroes(1, 1).map((h) => h.id)).say('greenmark').win((u) => { u('h1').used = { ...t.u('A1').used }; });
    return c.p().boons.length;
  };
  it(`${ID} (14228), f2: in a campaign the token spent at an Injuries Roll is gone after the adventure`, async () => { expect(await leftOf(1)).toBe(0); });
  // Fails: src/campaign/aftermath.ts, `fallen`, takes away every token with the rule that was used, and not one.
  it(`${ID} (14228), f2: who has won two such tokens and spends "the token" keeps the other one`, async () => { expect(await leftOf(2)).toBe(1); });
  /** Whose tokens are left when these Heroes held one each (no name: nobody's own) and these spent theirs. */
  const kept = async (own: (string | undefined)[], by: string[]): Promise<(string | undefined)[]> => {
    openCampaign(await ready());
    const c = Camp.at('solo', [2, 1], (x) => { x.parties[0].boons = own.map((hero) => ({ ent: ID, name: "Cinder Lord's Boon", r: OWN, ...(hero ? { hero } : {}) })); });
    c.dice([6, 2, 'Core Scenario'], [10, 5, 'Event'], [20, 6, 'Journey']).go(...heroes(2, 1).map((h) => h.id)).say('greenmark').win((u) => { for (const h of by) u(h).used = { [`adventure:${OWN}`]: 1 }; });
    return c.p().boons.map((b) => b.hero);
  };
  it(`${ID} (14228), f3: two bearers with a token each: the one who spends loses theirs, and the other keeps theirs`, async () => { expect(await kept(['h1', 'h2'], ['h2'])).toEqual(['h1']); });
  it(`${ID} (14228), f3: a token that nobody spent stays for another adventure`, async () => { expect(await kept(['h1', 'h1', 'h2'], [])).toEqual(['h1', 'h1', 'h2']); });
  // Fails until `fallen` takes one token for one use, like the test of f2 above.
  it(`${ID} (14228), f3: two bearers with two tokens each spend one each, and both keep one`, async () => { expect(await kept(['h1', 'h1', 'h2', 'h2'], ['h1', 'h2'])).toEqual(['h1', 'h2']); });
  it('f4: a token that the party holds in common goes once, however many Heroes report it, and a Hero gives up their own first', async () => {
    expect(await kept([undefined, undefined], ['h1', 'h2'])).toEqual([undefined]);
    expect(await kept([undefined, 'h1'], ['h1'])).toEqual([undefined]);
  });
});

describe("sweep 3, the third look at the Cinder Lord's Release", () => {
  const ID = 'scn.sun-drowned-6.cinder-lords-release';
  it(`${ID} (14228, 3427), f4: with a Hero on the centre of the Dais as the last Stone breaks, they take the nearest legal space, still on the Dais`, () => {
    const free = lord(freed(six())).sq, t = six();
    stand(t, 'A1', free, 2);
    freed(t);
    const u = lord(t), a = t.u('A1'), w = t.s.map.w, body = [u.sq, u.sq + 1, u.sq + w, u.sq + w + 1];
    // 3427: "place that combatant in the nearest legal space instead". The Hero stays, and the space beside it is 1" away.
    expect([a.sq, u.at, u.z, body.includes(a.sq)]).toEqual([free, 'in', 2, false]);
    expect(Math.max(Math.abs((u.sq % w) - (free % w)), Math.abs(Math.floor(u.sq / w) - Math.floor(free / w)))).toBe(1);
    expect(body.filter((q) => !part(t, 'dais').includes(q))).toEqual([]);
  });
  it(`${ID} (14228), f4: a Monster is a combatant "from any other side" too: attacked by one, they turn hostile, and still grant the Boon`, () => {
    const t = freed(six({ mode: 'pvpve' })), side = lib(t) === 'B' ? 1 : 0, imp = t.s.units.find((u) => u.key === MEPH)!;
    t.hurt(lord(t).id as never, imp.id as never, 1);
    expect([t.s.scen.forfeit, t.s.scen.stirred, enmity(t)]).toEqual([undefined, 1, [true, side ? ['', 'heroes'] : ['heroes', '']]]);
    t.start(lord(t).id);
    expect(t.s.scen.boon).toBe(side + 1);
  });
  it(`${ID} (14228), f4: Party B chooses the bearer among all their Heroes, one at 0 HP included, but never a dead one, and only one token is given`, () => {
    const t = freed(six({ mode: 'pvpve', size: 3 })), b = lib(t);
    t.set((s) => { s.units[t.id(`${b}1`)].at = 'dead'; s.units[t.id(`${b}2`)].hp = 0; });
    const n = t.asked.length;
    t.say(`${b}2`).start(lord(t).id);
    const q = t.asked.slice(n).find((a) => /carries the Cinder Lord's Boon/.test(String(a.title)))!;
    expect([q.side, q.options.map((o) => o.id)]).toEqual([b === 'B' ? 1 : 0, [String(t.id(`${b}2`)), String(t.id(`${b}3`))]]);
    expect((t.s.scen.lasting as unknown as { u: number }[]).map((x) => x.u)).toEqual([t.id(`${b}2`)]);
  });
  it(`${ID} (14228), f4: exactly half of the Stones is no majority, and frees nobody`, () => {
    const t = six({ mode: 'pvpve', size: 4 }), n = t.s.objs.filter((o) => o.kind === 'stone').length, b = `${lib(t)}1`;
    for (let i = 1; i <= Math.floor(n / 2); i++) t.hurt(stone(t, `gs${i}`), b, 99);
    expect([t.s.scen.released, t.s.units.some((u) => u.key === LORD)]).toEqual([undefined, false]);
    t.hurt(stone(t, `gs${Math.floor(n / 2) + 1}`), b, 99);
    expect([t.s.scen.released, t.s.units.filter((u) => u.key === LORD).length]).toEqual([1, 1]);
    // One Stone more frees no second one.
    if (n > Math.floor(n / 2) + 1) t.hurt(stone(t, `gs${Math.floor(n / 2) + 2}`), b, 99);
    expect(t.s.units.filter((u) => u.key === LORD)).toHaveLength(1);
  });
});
