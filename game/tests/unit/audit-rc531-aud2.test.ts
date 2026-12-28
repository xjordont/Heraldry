// Second audit of RC531 corrections (lane aud2). Each test tries the likeliest mistake in a corrected clause. Numbers in names are lines of
// source/Heraldry_RC531.md, and every expected result is worked out by hand from that text.
import { beforeAll, describe, expect, it } from 'vitest';
import { C, ready, table, type Table, type TableOpts, type Who } from '../kit.ts';
import { load, scene, type Scene } from '../scenario/kit.ts';
import { distHalf } from '../../src/engine/geom.ts';
import { D, setDb, type ActorProfile } from '../../src/engine/data.ts';
import { attach } from '../../src/engine/unit.ts';
import type { NatAttack, Op, RuleSpec } from '../../src/engine/types.ts';

const NAT: Record<string, NatAttack> = {}, MON: Record<string, ActorProfile> = {};
const rule = (id: string, r: RuleSpec): string => { C.rules.delete(id); C.addRule(id, id, r); return id; };
beforeAll(async () => {
  await load('scn-ashlands-1', 'scn-ashlands-3', 'scn-greenmark-3', 'scn-sun-drowned-2', 'scn-sun-drowned-3', 'scn-undermarches-1');
  await ready('monsters-basic');
  const was = D;
  // A Boss with one AI Step that deals 1 psychic damage to every enemy within 12", and a 1d8 Bite, as in fol2-rc531.
  NAT['fx.aud2.bite'] = { id: 'fx.aud2.bite', name: 'Bite', kind: 'melee', reach: 1, dmg: [{ roll: '1d8', type: 'blunt' }] } as NatAttack;
  rule('fx.aud2.decree', { name: 'Decree', acts: [{ id: 'step', cost: {}, do: [{ op: 'damage', to: 'enemies(self, 12)', roll: '1', type: 'psychic' }] }] });
  MON['fx.aud2.lord'] = { id: 'fx.aud2.lord', name: 'Lord', kind: 'monster', hp: 40, av: 0, spd: 4, lvl: 3, cv: 1, sz: 1, ap: 2, ab: null, tags: ['living'], rules: [], nat: ['fx.aud2.bite'], boss: true, ai: [{ id: 'fx.aud2.decree', n: 1, name: 'Decree', ends: false }] } as unknown as ActorProfile;
  rule('fx.aud2.hold', { name: 'Holding Aura', aura: [{ r: 3, who: 'enemy', mods: [{ q: 'noMove' }] }] });
  setDb({ ...was, nat: (id) => NAT[id] ?? was.nat(id), profile: (id) => MON[id] ?? was.profile(id) });
});

const plain = (x: Partial<Who> = {}): Who => ({ plain: [0, 0, 0, 0], hp: 60, luck: 0, ...x });
const checks = (t: Table): number => t.evs('check').length;
const has = (t: Table, who: string, c: string): boolean => t.u(who).cond.some((x) => x.c === c);

describe('mon.bound-cinder-lord.cinder-wall (14297)', () => {
  it('mon.bound-cinder-lord.cinder-wall (14297): "first entry or crossing each round": burnt in Round 1, a combatant is burnt again by a wall in Round 2', () => {
    const t = table({ rows: ['L.....A...', '......B...', '..........', '..........', '..........', '..........', '..........'], who: { L: { m: 'mon.bound-cinder-lord' }, A: { plain: [3, 3, 0, 0], hp: 60 }, B: { plain: [0, 0, 0, 0], hp: 60 } } });
    t.set((s) => { s.global.push({ r: 'fx.scn-sun-drowned-3.cinder-leap', id: s.nextId++, own: -1 } as never); });
    t.start('L').end();
    const z = t.s.zones.find((x) => x.name === 'Cinder Wall')!, w = t.s.map.w, keep = { ...z, cells: [...z.cells] };
    const q = z.cells.find((c) => t.s.patches.some((x) => x.name === 'Cinder Wall' && x.cells.includes(c)) && !z.cells.includes(c - 1) && !z.cells.includes(c + 1) && c % w > 0 && !t.s.units.some((u) => [c - 1, c + 1].includes(u.sq)))!;
    t.set((s) => { const a = s.units[t.id('A')]; a.sq = q - 1; a.ap = 3; });
    const hp = t.u('A').hp;
    // Round 1: a Jump over the wall (DEX 3 and 15 pass), and 1d8 shows 4.
    t.dice([20, 15], [8, 4]).start('A');
    t.decide({ n: t.ask!.n, act: { k: 'move', mode: 'walk', path: [[q + 1, 'j']] } as never });
    expect([t.u('A').sq, hp - t.u('A').hp, t.left]).toEqual([q + 1, 4, 0]);
    // Round 2: the same wall stands again (a new one, with the same squares), and the Jump back burns for 6 more: 10 in all.
    t.set((s) => { s.round += 1; s.zones = [...s.zones.filter((x) => x.name !== 'Cinder Wall'), { ...keep, id: s.nextId++ }]; const a = s.units[t.id('A')]; a.ap = 3; a.acted = false; }).end().start('A').dice([20, 15], [8, 6]);
    t.decide({ n: t.ask!.n, act: { k: 'move', mode: 'walk', path: [[q - 1, 'j']] } as never });
    expect([t.u('A').sq, hp - t.u('A').hp, t.left]).toEqual([q - 1, 10, 0]);
  });
});

describe('rule.9-7.bosses (10258, 10271)', () => {
  it('rule.9-7.bosses (10258, 10271): a Boss that stays in an enemy Aura that would hold them pays the penalty in each activation, the second of the round too', () => {
    const t = table({ rows: ['A..W'], who: { A: plain({ hp: 20 }), W: { m: 'fx.aud2.lord' } } } as Partial<TableOpts> as TableOpts);
    t.run((g) => { attach(g, g.s.units[t.id('A')], 'fx.aud2.hold', t.id('A'), { t: 'adventure' }); });
    // First activation: no Decree, and the Bite rolls 1d8 with Disadvantage: 7 and 3 keep 3. A has 17.
    t.dice([8, 7, 'Bite'], [8, 3, 'Bite']).start('W').end();
    expect([t.u('A').hp, t.left]).toEqual([17, 0]);
    // A later activation that round (10270: no AI Step in it anyway). Still in the Aura: Disadvantage again, 6 and 2 keep 2. A has 15.
    t.set((s) => { const u = s.units[t.id('W')]; u.acted = false; u.ap = 2; }).dice([8, 6, 'Bite'], [8, 2, 'Bite']).start('W');
    expect([t.u('A').hp, t.left]).toEqual([15, 0]);
  });
});

describe('cond.hidden (1963)', () => {
  it('cond.hidden (1963): "each target makes its first such Check with Disadvantage", and a second Check of the same target is rolled normally', () => {
    const shade = rule('fx.aud2.shade', { name: 'Shade', mods: [{ q: 'hideAnywhere', v: 'cover' }] });
    // Two STR Checks for each combatant in the area; a failed one makes them Slowed. No base dice, and no Check of the user's own.
    const quake = rule('fx.aud2.quake', { name: 'Quake', acts: [{ id: 'go', name: 'Quake', cost: { ap: 1 }, target: [{ t: 'area', shape: { burst: 2 }, range: 12, hits: 'enemy' }], do: [
      { op: 'check', who: 'area', ab: 'STR', fail: [{ op: 'cond', to: 'tgt', c: 'slowed' }] },
      { op: 'check', who: 'area', ab: 'STR', fail: [{ op: 'cond', to: 'tgt', c: 'weakened' }] },
    ] as Op[] }] });
    const t = table({ rows: ['A......B.', '.......C.'], who: { A: plain({ ap: 3, hidden: true, rules: [shade, quake] }), B: plain({ side: 1 }), C: plain({ side: 1 }) } });
    // B and C each roll two dice on their first Check and keep the lower: 15 and 2, so both are Slowed.
    // Their second Check is one die: 15 passes, so neither is Weakened.
    t.start('A').dice([20, 15], [20, 2], [20, 15], [20, 2], [20, 15], [20, 15]).act(`ability:${quake}#act.go`, { at: [7, 0] });
    expect([has(t, 'B', 'slowed'), has(t, 'C', 'slowed'), has(t, 'B', 'weakened'), has(t, 'C', 'weakened'), checks(t), t.left]).toEqual([true, true, false, false, 4, 0]);
  });
});

describe('Terror Aura (7859, 13811, 14096)', () => {
  const field = (rows: string[], who: Record<string, Who>): Table => table({ rows, who });
  const start = (t: Table, who: string, roll: boolean): Table => (roll ? t.dice([20, 1, 'Terror Aura']) : t).start(who);
  it('mon.tomb-herald.terror-aura (14096): "within 3"": a Hero 3" away checks, and one 4" away does not', () => {
    const near = start(field(['G..A'], { G: { m: 'mon.tomb-herald' }, A: plain() }), 'A', true);
    const far = start(field(['G...A'], { G: { m: 'mon.tomb-herald' }, A: plain() }), 'A', false);
    expect([has(near, 'A', 'frightened'), near.left, has(far, 'A', 'frightened'), checks(far)]).toEqual([true, 0, false, 0]);
  });
  it('mon.tomb-herald.terror-aura (14096): "an enemy non-Monster combatant": an enemy Monster that starts its activation 1" away makes no Check', () => {
    const t = field(['GX.', '...'], { G: { m: 'mon.tomb-herald' }, X: { m: 'mon.dire-wolf', side: 1 } as never });
    expect(t.u('X').side).not.toBe(t.u('G').side);
    t.start('X');
    expect([has(t, 'X', 'frightened'), checks(t)]).toEqual([false, 0]);
  });
  it('mon.ice-wyrm.terror-aura (13811): "within 6"" of a Large Wyrm\'s nearest square: 6" calls for the Check, 7" does not', () => {
    const at6 = start(field(['A.....WW', '......WW'], { W: { m: 'mon.ice-wyrm' }, A: plain() }), 'A', true);
    const at7 = start(field(['A......WW', '.......WW'], { W: { m: 'mon.ice-wyrm' }, A: plain() }), 'A', false);
    expect([has(at6, 'A', 'frightened'), at6.left, checks(at7)]).toEqual([true, 0, 0]);
  });
  it('mon.ice-wyrm.terror-aura (13811): two Wyrms within 6" call for one Check, not two (500)', () => {
    const t = start(field(['WW..A..VV', 'WW.....VV'], { W: { m: 'mon.ice-wyrm' }, V: { m: 'mon.ice-wyrm' }, A: plain() }), 'A', true);
    expect([checks(t), has(t, 'A', 'frightened'), t.left]).toEqual([1, true, 0]);
  });
});

describe('scn.undermarches-1 (13076)', () => {
  it('scn.undermarches-1 (13076): "within 4" of one Crystal Node (not the central one)": every Monster of Group 1 is within 4" of the same Node', () => {
    for (let seed = 1; seed <= 20; seed++) for (const size of [1, 4]) {
      const t = scene('scn.undermarches-1', { mode: 'pvpve', size, seed }), w = t.s.map.w;
      const nodes = t.s.objs.filter((o) => o.kind === 'node' && o.key !== 'n0'), one = t.s.units.filter((u) => u.group === 1 && u.at === 'in');
      expect(one.length, `seed ${seed}`).toBeGreaterThan(0);
      expect(nodes.some((o) => one.every((u) => distHalf(w, u.sq, u.sz, o.sq, 1) <= 8)), `seed ${seed}, size ${size}`).toBe(true);
    }
  });
});

describe('rule.10 (11114)', () => {
  const court = (): { t: Scene; awake: () => boolean } => {
    const t = scene('scn.ashlands-2', { mode: 'pvpve' }), g = t.s.groups.find((x) => x.x?.court)!, w = t.s.map.w, q = t.s.map.zones.mid[4], x = q % w, y = (q / w) | 0;
    // The Courtyard reaches 7" from its middle (scn.ashlands-2), so A2 and B1 stand in it, and A1 outside.
    t.put('A2', (y - 7) * w + x); t.put('B1', (y - 6) * w + x); t.put('A1', (y - 8) * w + x);
    return { t, awake: () => !!t.s.groups[g.n - 1].awake };
  };
  it('rule.10 (11114): "Combat occurs when a combatant ... deals damage to ... an enemy": damage to an ally in the Courtyard is no combat there', () => {
    const { t, awake } = court();
    t.ops('A1', [{ op: 'damage', to: '$x', roll: '1', type: 'fire' }] as never, { x: t.id('A2') });
    expect([t.u('A2').hpMax - t.u('A2').hp, awake()]).toEqual([1, false]);
    // The same damage to an enemy who stands there is, although the one who deals it stands outside (11114: either combatant).
    // 9 psychic, so that B1's armour cannot bring it to 0.
    t.ops('A1', [{ op: 'damage', to: '$x', roll: '9', type: 'psychic' }] as never, { x: t.id('B1') });
    expect([t.u('B1').hpMax - t.u('B1').hp > 0, awake()]).toEqual([true, true]);
  });
  const place = (t: Scene, who: string, x: number, y: number): Scene => t.set((s) => { const u = s.units[t.id(who)]; u.sq = y * s.map.w + x; u.at = 'in'; u.z = 0; });
  it('rule.10 (11114): an ally\'s blow is no combat in the Camp (12462), the Sacred Grove (12545), or the entrance hall (12993) either', () => {
    // The places of scn-greenmark-3.test.ts and scn-ashlands-3.test.ts, where an enemy's blow wakes the Group.
    const camp = scene('scn.greenmark-5', { size: 2 }), cg = camp.s.groups.filter((x) => x.x?.rnd)[2], c = camp.cells('camp')[0], w = camp.s.map.w;
    place(camp, 'A1', c % w, Math.floor(c / w) - 3); place(camp, 'A2', c % w + 1, Math.floor(c / w) - 3);
    camp.hurt('A1', 'A2', 1);
    const grove = scene('scn.greenmark-6', { mode: 'pvpve', size: 2 }), gg = grove.s.groups.filter((x) => x.x?.rnd)[0], d = grove.cells('mother-tree')[0];
    place(grove, 'A1', d % 36 - 3, Math.floor(d / 36) + 1); place(grove, 'A2', d % 36 - 4, Math.floor(d / 36) + 1);
    grove.hurt('A1', 'A2', 1);
    const hall = scene('scn.ashlands-6', { lvl: 2, mode: 'pve', size: 2 }), hg = () => hall.s.groups.find((x) => x.x?.hall)!, h = hall.s.map.features.find((f) => f.id === 'hall')!.cells[0];
    hall.put('A1', h).ops('A2', [{ op: 'damage', to: '$x', roll: '1', type: 'psychic', ignoreAv: true }] as never, { x: hall.id('A1') });
    expect([camp.u('A1').hp < camp.u('A1').hpMax, camp.s.groups[cg.n - 1].awake, grove.u('A1').hp < grove.u('A1').hpMax, grove.s.groups[gg.n - 1].awake, hall.u('A1').hp < hall.u('A1').hpMax, hg().awake])
      .toEqual([true, false, true, false, true, false]);
  });
});
