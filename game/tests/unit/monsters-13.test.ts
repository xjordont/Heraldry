// The Mire, from the Lizardfolk Shaman to the Hydra (9905-10087).
import { beforeAll, describe, expect, it } from 'vitest';
import { C } from '../../src/engine/content.ts';
import { ctx, openSrc } from '../../src/engine/flow.ts';
import type { CondName, DmgType } from '../../src/engine/types.ts';
import { addCond } from '../../src/engine/unit.ts';
import { stand } from '../../src/engine/setup.ts';
import { legal, ready, table, type Table, type TableOpts, type Who } from '../kit.ts';

beforeAll(async () => {
  await ready('monsters-13');
  C.addRule('fx.m13.ward', 'fx.m13.ward', { name: 'Ward', mods: [{ q: 'immune', v: 'all' }] });
});

const hero = (x: Partial<Who> = {}): Who => ({ plain: [0, 0, 0, 0], hp: 60, ...x });
const field = (rows: string[], m: Record<string, string | Who>, h: Record<string, Partial<Who>> = {}, o: Partial<TableOpts> = {}): Table => {
  const who: Record<string, Who> = {};
  for (const ch of new Set(rows.join('').replace(/[^A-Z]/g, ''))) { const k = m[ch]; who[ch] = k === undefined ? hero(h[ch]) : typeof k === 'string' ? { m: k } : k; }
  return table({ rows, who, ...o });
};
const has = (t: Table, who: string, c: CondName): boolean => t.u(who).cond.some((x) => x.c === c);
const cnd = (t: Table, who: string, c: CondName) => t.u(who).cond.find((x) => x.c === c);
const give = (t: Table, who: string, c: CondName): Table => t.run((g) => { addCond(g, g.s.units[t.id(who)], c, {}); });
const at = (t: Table, who: string): [number, number] => [t.u(who).sq % t.s.map.w, Math.floor(t.u(who).sq / t.s.map.w)];
const attacks = (t: Table): string[] => t.last.filter((e) => e.t === 'attack' && !e.reflex).map((e) => `${e.name}>${(e.tg as number[]).map((x) => t.u(x).name).join()}`);
const names = (t: Table): string[] => t.ev.filter((e) => e.t === 'attack').map((e) => String(e.name));
const checks = (t: Table): number => t.last.filter((e) => e.t === 'check').length;
const baseDice = (t: Table): number[] => t.last.filter((e) => e.t === 'damage.roll').map((e) => (e.dice as { k: string }[]).filter((d) => d.k === 'base').length);
const hurt = (t: Table, who: string, n: number, type: DmgType): number => {
  const was = t.u(who).hp;
  t.run((g) => { const src = openSrc(g, { k: 'hazard', by: -1, ent: 'test', name: 'Test', types: [type], tg: [t.id(who)], aff: [t.id(who)] }); g.push('harm', { u: -1, sid: src.id, tg: [t.id(who)], base: [], flat: [{ n, type }], plain: true, noAv: true }); });
  return was - t.u(who).hp;
};
const immune = (t: Table, who: string, c: CondName): boolean => !has(give(t, who, c), who, c);
const mon = (id: string): Table => field(['M.......A'], { M: id });
const stat = (id: string, x: Record<string, unknown>): void => { expect(mon(id).u('M')).toMatchObject(x); };

/** A pool of one kind of water as tall as the Monster, which stands in it. Can they move `k` squares along it? */
const reach = (id: string, ch: '=' | '~', mode: 'walk' | 'swim', k: number): boolean => {
  const z = Math.max(1, mon(id).u('M').sz), line = ch.repeat(24);
  const t = table({ rows: Array.from({ length: z }, () => 'M'.repeat(z) + line).concat(['#'.repeat(24 + z), '.'.repeat(23 + z) + 'A']), who: { M: { m: id }, A: hero() } });
  t.set((s) => { stand(s, s.units[t.id('M')], t.sq(z, 0)); });
  return !!legal.path(t.s, t.id('M'), mode as 'walk', t.sq(z + k, 0));
};
/** Deep Water is crossed at the listed Swim Speed, and no farther. */
const swims = (id: string, n: number): void => { expect([reach(id, '=', 'swim', n), reach(id, '=', 'swim', n + 1)]).toEqual([true, false]); };
/** Deep and Shallow Water cost nothing more at their Speed of `n`, and no damage roll from the water has Disadvantage. */
const amphibious = (id: string, n: number): void => {
  expect([reach(id, '~', 'walk', n), reach(id, '=', 'walk', n)]).toEqual([true, true]);
  const z = Math.max(1, mon(id).u('M').sz), t = table({ rows: Array.from({ length: z }, () => 'M'.repeat(z) + 'A===='), who: { M: { m: id }, A: hero() } });
  t.start('M');
  expect(t.evs('damage.roll').length).toBeGreaterThan(0);
  for (const e of t.evs('damage.roll')) expect((e as unknown as { dis?: string[] }).dis ?? []).toEqual([]);
};
/** Perceives through a wall within 9". */
const tremor = (id: string): void => { expect(mon(id).u('M').rules.map((r) => r.r)).toContain('sa.tremorsense'); };

const SHAMAN = 'mon.lizardfolk-shaman', SERPENT = 'mon.miasma-serpent', NAGA = 'mon.swamp-naga', CONSTRICTOR = 'mon.giant-constrictor', MOUND = 'mon.shambling-mound';
const HAG = 'mon.swamp-hag', BANSHEE = 'mon.banshee', TROLL = 'mon.swamp-troll', HYDRA = 'mon.hydra', KIN = 'mon.lizardfolk-hunter';

describe('Lizardfolk Shaman', () => {
  it('mon.lizardfolk-shaman (9905): the profile', () => { stat(SHAMAN, { hp: 19, av: 1, lvl: 3, sz: 1 }); });
  it('mon.lizardfolk-shaman.bog-blessing (9914): mends the Lizardfolk missing the most HP within 6", and ends', () => {
    const t = field(['SXY.....A'], { S: SHAMAN, X: KIN, Y: KIN });
    const max = t.u('X').hp;
    t.set((s) => { s.units[t.id('X')].hp = max - 3; s.units[t.id('Y')].hp = max - 7; }).dice([6, 4, 'Bog Blessing']).start('S');
    expect([t.u('X').hp, t.u('Y').hp]).toEqual([max - 3, max - 3]);
    expect(attacks(t)).toEqual([]);
    expect(at(t, 'S')).toEqual([0, 0]);
  });
  it('mon.lizardfolk-shaman.bog-blessing (9914): not themselves, not beyond 6", and not another kind: the Spirit Bolt and Weakened', () => {
    const t = field(['S........A', 'W.......X.'], { S: SHAMAN, X: KIN, W: 'mon.learn.dire-wolf' });
    t.set((s) => { for (const c of ['S', 'W', 'X']) s.units[t.id(c)].hp = 2; }).dice([8, 5, 'Spirit Bolt']).start('S');
    expect(t.u('A').hp).toBe(60 - 6);
    expect([t.u('S').hp, t.u('W').hp, t.u('X').hp]).toEqual([2, 2, 2]);
    expect(has(t, 'A', 'weakened')).toBe(true);
    t.round();
    expect(has(t, 'A', 'weakened')).toBe(false);
  });
  it('mon.lizardfolk-shaman.bog-blessing (9914): no damage, no Weakened, and no bolt beyond 10"', () => {
    const t = field(['S....A'], { S: SHAMAN }, { A: { rules: ['fx.m13.ward'] } }).dice([8, 5, 'Spirit Bolt']).start('S');
    expect([t.left, has(t, 'A', 'weakened')]).toEqual([0, false]);
    const far = field(['S...........A'], { S: SHAMAN }).dice([8, 5, 'Spirit Bolt']).start('S');
    // The step is not valid, so they follow the standard script: move into range and shoot, with no Weakened.
    expect([far.u('A').hp, has(far, 'A', 'weakened')]).toEqual([54, false]);
  });
  it('mon.lizardfolk-shaman.staff (9917): 1d6 + 2 blunt', () => {
    const t = field(['SA'], { S: SHAMAN }), u = t.id('S');
    C.addProg('fx.m13.staff#do', 'fx.m13.staff', [{ op: 'attack', who: 'self', at: 'tgt', with: "atk.ent == 'mon.lizardfolk-shaman.staff'", free: true }]);
    t.dice([6, 4, 'Staff']).run((g) => { g.push('prog', { c: ctx({ self: u, tgt: t.id('A'), by: u, own: u, ent: 'fx.m13.staff', rec: 1 }), ps: [{ p: 'fx.m13.staff#do', i: 0 }] }); });
    expect(t.u('A').hp).toBe(60 - 6);
  });
  it('mon.lizardfolk-shaman.spirit-bolt (9918): 1d8 + 1 lightning at 10"', () => {
    const t = field(['S.........A'], { S: SHAMAN }).dice([8, 7, 'Spirit Bolt']).start('S');
    expect(t.u('A').hp).toBe(60 - 8);
  });
  it('mon.lizardfolk-shaman.swim (9921): Swim 5"', () => { swims(SHAMAN, 5); });
  it('mon.lizardfolk-shaman.amphibious (9922): water costs nothing', () => { amphibious(SHAMAN, 5); });
});

describe('Miasma Serpent', () => {
  it('mon.miasma-serpent (9924): the profile', () => { stat(SERPENT, { hp: 19, av: 1, lvl: 3, sz: 1 }); });
  it('mon.miasma-serpent.miasma-cloud (9933): on 4+ a cloud where they are, then the attack; who starts inside tests STR or is Poisoned [d4]', () => {
    const t = field(['MA......B'], { M: SERPENT });
    t.dice([6, 4, 'AI Step 1'], [8, 2, 'Venomous'], [20, 20, 'Lethal'], [20, 3, 'Miasma']).start('M').end();
    expect(attacks(t).length + names(t).length).toBeGreaterThan(0);
    t.start('A');
    expect(cnd(t, 'A', 'poisoned')?.d).toBe(4);
    t.end().start('B');
    expect(has(t, 'B', 'poisoned')).toBe(false);
  });
  it('mon.miasma-serpent.miasma-cloud (9933): nothing on a 3, the cloud stays behind (R-177), and ends at their next activation', () => {
    const no = field(['M..A'], { M: SERPENT });
    no.dice([6, 3, 'AI Step 1'], [8, 2, 'Venomous'], [20, 20, 'Lethal']).start('M');
    expect(no.s.zones ?? []).toHaveLength(0);
    const t = field(['M..A'], { M: SERPENT }).dice([6, 6, 'AI Step 1'], [8, 2, 'Venomous'], [20, 20, 'Lethal']).start('M').end();
    expect(t.s.zones).toHaveLength(1);
    t.set((s) => { s.units[t.id('M')].sq = t.sq(0, 0); }).dice([6, 1, 'AI Step 1'], [8, 2, 'Venomous'], [20, 20, 'Lethal']).start('M');
    expect(t.s.zones).toHaveLength(0);
  });
  it('mon.miasma-serpent.venomous-bite (9936): 1d8 + 1 piercing', () => {
    const t = field(['MA'], { M: SERPENT }).dice([6, 1, 'AI Step 1'], [8, 5, 'Venomous'], [20, 20, 'Lethal']).start('M');
    expect(t.u('A').hp).toBe(60 - 6);
  });
  it('mon.miasma-serpent.lethal-venom (9942): damage brings a STR Check or Poisoned [d6], and no damage does not', () => {
    const t = field(['MA'], { M: SERPENT }).dice([6, 1, 'AI Step 1'], [8, 5, 'Venomous'], [20, 3, 'Lethal']).start('M');
    expect(cnd(t, 'A', 'poisoned')?.d).toBe(6);
    const armoured = field(['MA'], { M: SERPENT }, { A: { av: 30 } }).dice([6, 1, 'AI Step 1'], [8, 5, 'Venomous']).start('M');
    expect(has(armoured, 'A', 'poisoned')).toBe(false);
    expect(checks(armoured)).toBe(0);
  });
  it('mon.miasma-serpent.beast (9939): a Beast', () => { expect(mon(SERPENT).u('M').tags).toContain('beast'); });
  it('mon.miasma-serpent.swim (9940): Swim 6"', () => { swims(SERPENT, 6); });
  it('mon.miasma-serpent.amphibious (9941): water costs nothing', () => { amphibious(SERPENT, 5); });
  it('mon.miasma-serpent.tremorsense (9943): Tremorsense 9"', () => { tremor(SERPENT); });
  it('mon.miasma-serpent.resistant (9944): half from poison, and all of another type', () => {
    expect([hurt(mon(SERPENT), 'M', 8, 'poison'), hurt(mon(SERPENT), 'M', 8, 'fire')]).toEqual([4, 8]);
  });
});

describe('Swamp Naga', () => {
  it('mon.swamp-naga (9946): the profile', () => { stat(NAGA, { hp: 25, av: 1, lvl: 4, sz: 2 }); });
  it('mon.swamp-naga.hexscale (9955): spits at the nearest within 10", Slowed until the round ends, and does not move', () => {
    const t = field(['NN....A..B', 'NN........'], { N: NAGA }).dice([6, 4, 'Venom Spit']).start('N');
    expect(t.u('A').hp).toBe(60 - 7);
    expect(t.u('B').hp).toBe(60);
    expect(at(t, 'N')).toEqual([0, 0]);
    expect(has(t, 'A', 'slowed')).toBe(true);
    t.round();
    expect(has(t, 'A', 'slowed')).toBe(false);
  });
  it('mon.swamp-naga.hexscale (9955): not while Engaged, and no damage brings no Slowed', () => {
    const t = field(['NNA', 'NN.'], { N: NAGA }).dice([8, 4, 'Constricting'], [20, 20, 'Coils']).start('N');
    expect(attacks(t)).toEqual(['Constricting Coils>A']);
    expect(has(t, 'A', 'slowed')).toBe(false);
    const soft = field(['NN...A', 'NN....'], { N: NAGA }, { A: { rules: ['fx.m13.ward'] } }).dice([6, 4, 'Venom Spit']).start('N');
    expect(has(soft, 'A', 'slowed')).toBe(false);
  });
  it('mon.swamp-naga.constricting-coils (9958): 1d8 + 2, then a STR Check or Immobilized until the round ends', () => {
    const t = field(['NNA', 'NN.'], { N: NAGA }).dice([8, 4, 'Constricting'], [20, 2, 'Coils']).start('N');
    expect(t.u('A').hp).toBe(60 - 6);
    expect(has(t, 'A', 'immobilized')).toBe(true);
    t.round();
    expect(has(t, 'A', 'immobilized')).toBe(false);
    expect(has(field(['NNA', 'NN.'], { N: NAGA }).dice([8, 4, 'Constricting'], [20, 19, 'Coils']).start('N'), 'A', 'immobilized')).toBe(false);
  });
  it('mon.swamp-naga.venom-spit (9959): 1d6 + 3 poison', () => {
    const t = field(['NN....A', 'NN.....'], { N: NAGA }).dice([6, 6, 'Venom Spit'], [6, 2, 'Venom Spit']).start('N');
    expect(t.u('A').hp).toBe(60 - 11);
  });
  it('mon.swamp-naga.swim (9962): Swim 6"', () => { swims(NAGA, 6); });
  it('mon.swamp-naga.amphibious (9963): water costs nothing', () => { amphibious(NAGA, 6); });
  it('mon.swamp-naga.tremorsense (9964): Tremorsense 9"', () => { tremor(NAGA); });
});

describe('Giant Constrictor', () => {
  it('mon.giant-constrictor (9966): the profile', () => { stat(CONSTRICTOR, { hp: 29, av: 2, lvl: 5, sz: 1 }); });
  it('mon.giant-constrictor.multi-attack (9975): a whole activation, a Bite and then a Constrict that holds', () => {
    const t = field(['A...M'], { M: CONSTRICTOR }).dice([8, 3, 'Bite'], [8, 4, 'Constrict'], [20, 2, 'Constrict']).start('M');
    expect(attacks(t)).toEqual(['Bite>A', 'Constrict>A']);
    expect(t.u('A').hp).toBe(60 - 7);
    expect(has(t, 'A', 'immobilized')).toBe(true);
  });
  it('mon.giant-constrictor.bite (9976): 1d8 piercing, and no Check', () => {
    const t = field(['AM'], { M: CONSTRICTOR }, { A: { cond: { immobilized: true } } }).dice([8, 7, 'Bite'], [8, 2, 'Constrict'], [8, 5, 'Constrict'], [20, 20, 'Constrict']).start('M');
    expect(baseDice(t)[0]).toBe(1);
    expect(checks(t)).toBe(1);
    expect(t.u('A').hp).toBe(60 - 7 - 5);
  });
  it('mon.giant-constrictor.constrict (9977): 1d8 blunt, a STR Check only after damage', () => {
    const t = field(['AM'], { M: CONSTRICTOR }, { A: { av: 30 } }).dice([8, 3, 'Bite'], [8, 4, 'Constrict']).start('M');
    expect(has(t, 'A', 'immobilized')).toBe(false);
    expect(t.left).toBe(0);
  });
  it('mon.giant-constrictor.beast (9980): a Beast', () => { expect(mon(CONSTRICTOR).u('M').tags).toContain('beast'); });
  it('mon.giant-constrictor.swim (9981): Swim 7"', () => { swims(CONSTRICTOR, 7); });
  it('mon.giant-constrictor.amphibious (9982): water costs nothing', () => { amphibious(CONSTRICTOR, 5); });
  it('mon.giant-constrictor.crushing-coils (9983): the Constrict die has Advantage against the Immobilized, and only the Constrict', () => {
    const t = field(['AM'], { M: CONSTRICTOR }, { A: { cond: { immobilized: true } } }).dice([8, 3, 'Bite'], [8, 2, 'Constrict'], [8, 6, 'Constrict'], [20, 20, 'Constrict']).start('M');
    expect(t.u('A').hp).toBe(60 - 3 - 6);
    const free = field(['AM'], { M: CONSTRICTOR }).dice([8, 3, 'Bite'], [8, 2, 'Constrict'], [20, 20, 'Constrict']).start('M');
    expect(free.u('A').hp).toBe(60 - 5);
  });
  it('mon.giant-constrictor.tremorsense (9984): Tremorsense 9"', () => { tremor(CONSTRICTOR); });
});

describe('Shambling Mound', () => {
  it('mon.shambling-mound (9986): the profile', () => { stat(MOUND, { hp: 38, av: 2, lvl: 5, sz: 2 }); });
  it('mon.shambling-mound.multi-attack (9995): two Slams', () => {
    const t = field(['MMA', 'MM.'], { M: MOUND }).dice([8, 3, 'Slam'], [8, 4, 'Slam'], [20, 20, 'Engulf']).start('M');
    expect(attacks(t)).toEqual(['Slam>A', 'Slam>A']);
  });
  it('mon.shambling-mound.slam (9996): 1d8 blunt', () => {
    const t = field(['MMA', 'MM.'], { M: MOUND }).dice([8, 3, 'Slam'], [8, 4, 'Slam'], [20, 20, 'Engulf']).start('M');
    expect(t.u('A').hp).toBe(60 - 7);
  });
  it('mon.shambling-mound.engulf (10001): a whole activation, both Slams damage and the target is held until the round ends', () => {
    const t = field(['MM..A', 'MM...'], { M: MOUND }).dice([8, 3, 'Slam'], [8, 4, 'Slam'], [20, 2, 'Engulf']).start('M');
    expect(has(t, 'A', 'immobilized')).toBe(true);
    expect(checks(t)).toBe(1);
    t.round();
    expect(has(t, 'A', 'immobilized')).toBe(false);
  });
  it('mon.shambling-mound.engulf (10001): one Slam that does no damage brings no Check', () => {
    const t = field(['MMA', 'MM.'], { M: MOUND }, { A: { av: 3 } }).dice([8, 2, 'Slam'], [8, 7, 'Slam']).start('M');
    expect(checks(t)).toBe(0);
    expect(has(t, 'A', 'immobilized')).toBe(false);
  });
  it('mon.shambling-mound.swim (9999): Swim 4"', () => { swims(MOUND, 4); });
  it('mon.shambling-mound.plant (10000): neither Poisoned nor Bleeding', () => { expect([immune(mon(MOUND), 'M', 'poisoned'), immune(mon(MOUND), 'M', 'bleeding'), immune(mon(MOUND), 'M', 'prone')]).toEqual([true, true, false]); });
  it('mon.shambling-mound.resistant (10002): half from lightning', () => { expect(hurt(mon(MOUND), 'M', 8, 'lightning')).toBe(4); });
  it('mon.shambling-mound.immune (10003): no poison damage, and never Sleeping', () => { expect([hurt(mon(MOUND), 'M', 8, 'poison'), immune(mon(MOUND), 'M', 'sleeping')]).toEqual([0, true]); });
  it('mon.shambling-mound.vulnerable (10004): double from fire', () => { expect(hurt(mon(MOUND), 'M', 8, 'fire')).toBe(16); });
  it('mon.shambling-mound.tremorsense (10005): Tremorsense 9"', () => { tremor(MOUND); });
});

describe('Swamp Hag', () => {
  it('mon.swamp-hag (10007): the profile', () => { stat(HAG, { hp: 35, av: 2, lvl: 6, sz: 1 }); });
  it('mon.swamp-hag.bog-curse (10016): a whole activation: the nearest within 12" is Cursed, and then they come and claw', () => {
    const t = field(['M...A..B'], { M: HAG }).dice([20, 2, 'Bog Curse'], [8, 4, 'Claws']).start('M');
    expect(has(t, 'A', 'cursed')).toBe(true);
    expect(has(t, 'B', 'cursed')).toBe(false);
    expect(attacks(t)).toEqual(['Claws>A']);
  });
  it('mon.swamp-hag.bog-curse (10016): a pass, beyond 12", and Engaged', () => {
    const pass = field(['M....A'], { M: HAG }, { A: { av: 30 } }).dice([20, 20, 'Bog Curse'], [8, 4, 'Claws']).start('M');
    expect(has(pass, 'A', 'cursed')).toBe(false);
    const far = field(['M............A'], { M: HAG }).dice().start('M');
    expect(has(far, 'A', 'cursed')).toBe(false);
    const near = field(['MA'], { M: HAG }, { A: { av: 30 } }).dice([8, 4, 'Claws']).start('M');
    expect(checks(near)).toBe(0);
  });
  it('mon.swamp-hag.ethereal-step (10017): at half HP or less, on 5+, Incorporeal and off toward the edge, without attacking', () => {
    const go = (hp: number, die: number): Table => {
      const t = field(['.........', '.........', '..MA.....', '.........', '.........', '.........', '.........', '.........', '.........'], { M: HAG }, { A: { av: 30 } });
      return t.set((s) => { s.units[t.id('M')].hp = hp; }).dice(...(die ? [[6, die, 'AI Step 2'] as [number, number, string]] : []), ...(die >= 5 && hp < 18 ? [[2, 1, 'which way'] as [number, number, string]] : [[8, 2, 'Claws'] as [number, number, string]])).start('M');
    };
    const t = go(17, 5);
    expect(JSON.stringify(t.s)).toContain('sa.incorporeal');
    expect(attacks(t)).toEqual([]);
    expect(Math.min(...at(t, 'M'))).toBe(0);
    expect(hurt(t, 'M', 0, 'fire')).toBe(0);
    expect(attacks(go(18, 0))).toEqual(['Claws>A']);
    expect(attacks(go(17, 4))).toEqual(['Claws>A']);
    // Not Engaged, the Bog Curse is the first valid step, and the second is not looked at (7681).
    const free = field(['M...A'], { M: HAG }, { A: { av: 30 } }).set((s) => { s.units[0].hp = 1; }).dice([20, 20, 'Bog Curse'], [8, 2, 'Claws']).start('M');
    expect(JSON.stringify(free.s)).not.toContain('sa.incorporeal');
  });
  it('mon.swamp-hag.claws (10020): 1d8 + 3 slashing, and damage Curses', () => {
    const t = field(['MA'], { M: HAG }).dice([8, 4, 'Claws']).start('M');
    expect(t.u('A').hp).toBe(60 - 7);
    expect(has(t, 'A', 'cursed')).toBe(true);
    const soft = field(['MA'], { M: HAG }, { A: { av: 30 } }).dice([8, 4, 'Claws']).start('M');
    expect(has(soft, 'A', 'cursed')).toBe(false);
  });
  it('mon.swamp-hag.swim (10023): Swim 6"', () => { swims(HAG, 6); });
  it('mon.swamp-hag.amphibious (10024): water costs nothing', () => { amphibious(HAG, 6); });
});

describe('Banshee', () => {
  it('mon.banshee (10026): the profile', () => { stat(BANSHEE, { hp: 40, av: 2, lvl: 7, sz: 1 }); });
  it('mon.banshee.death-keen (10035): a whole activation on 5+: each enemy within 8" and LOS tests SPI or takes 3d6 and is Frightened', () => {
    const t = field(['M...A..B.C', '..........'], { M: BANSHEE }).dice([6, 5, 'AI Step 1'], [20, 2, 'Death Keen'], [20, 20, 'Death Keen'], [6, 1], [6, 2], [6, 3]).start('M');
    expect([t.u('A').hp, t.u('B').hp, t.u('C').hp]).toEqual([54, 60, 60]);
    expect([has(t, 'A', 'frightened'), has(t, 'B', 'frightened'), has(t, 'C', 'frightened')]).toEqual([true, false, false]);
    expect(attacks(t)).toEqual([]);
    expect(at(t, 'M')).toEqual([0, 0]);
  });
  it('mon.banshee.death-keen (10035): behind a wall is out, and on a 4 they attack instead', () => {
    const wall = field(['M.#.A', '..#..', '..#..', '..#..'], { M: BANSHEE }).dice([6, 6, 'AI Step 1'], [10, 1, 'Wailing'], [20, 20, 'Wailing']).start('M');
    expect(has(wall, 'A', 'frightened')).toBe(false);
    const low = field(['M...A'], { M: BANSHEE }, { A: { av: 30 } }).dice([6, 4, 'AI Step 1'], [10, 1, 'Wailing']).start('M');
    expect(attacks(low)).toEqual(['Wailing Touch>A']);
  });
  it('mon.banshee.wailing-touch (10038): 1d10 + 4 necrotic, then a SPI Check or Frightened', () => {
    const t = field(['MA'], { M: BANSHEE }).dice([6, 1, 'AI Step 1'], [10, 5, 'Wailing'], [20, 2, 'Wailing']).start('M');
    expect(t.u('A').hp).toBe(60 - 9);
    expect(has(t, 'A', 'frightened')).toBe(true);
  });
  it('mon.banshee.fly (10041): Fly 8", over what stops a walker', () => {
    const t = field(['M~~~~~~~A'], { M: BANSHEE }).dice([6, 1, 'AI Step 1'], [10, 1, 'Wailing'], [20, 20, 'Wailing']).start('M');
    expect(at(t, 'M')).toEqual([7, 0]);
  });
  it('mon.banshee.undead (10042): four immunities', () => { expect((['poisoned', 'bleeding', 'frightened', 'sleeping'] as CondName[]).map((c) => immune(mon(BANSHEE), 'M', c))).toEqual([true, true, true, true]); });
  it('mon.banshee.incorporeal (10043): half from a weapon that is not magical, and all from what is no weapon', () => {
    const t = field(['AM'], { M: BANSHEE }, { A: { ap: 3, plain: [0, 0, 0, 0], rec: { items: [{ e: 'wpn.shortsword', q: 1, slot: 'main' }] } } }).start('A');
    // 5 piercing, less 2 AV, and halved: 1.
    t.dice([6, 5]).act('attack:0', 'M');
    expect(t.u('M').hp).toBe(40 - 1);
    expect(hurt(mon(BANSHEE), 'M', 8, 'fire')).toBe(8);
  });
  it('mon.banshee.immune (10044): no poison damage', () => { expect(hurt(mon(BANSHEE), 'M', 8, 'poison')).toBe(0); });
  it('mon.banshee.vulnerable (10045): double from holy', () => { expect(hurt(mon(BANSHEE), 'M', 8, 'holy')).toBe(16); });
  it('mon.banshee.darkvision (10046): Darkvision 9"', () => { expect(mon(BANSHEE).u('M').rules.map((r) => r.r)).toContain('sa.darkvision'); });
});

describe('Swamp Troll', () => {
  const near = (h: Partial<Who> = {}): Table => field(['MMA', 'MM.'], { M: TROLL }, { A: h });
  it('mon.swamp-troll (10048): the profile', () => { stat(TROLL, { hp: 62, av: 4, lvl: 8, sz: 2 }); });
  it('mon.swamp-troll.multi-attack (10057): a whole activation: Rending Claws and a Bite', () => {
    const t = field(['MM...A', 'MM....'], { M: TROLL }).dice([12, 3, 'Rending'], [10, 4, 'Bite'], [20, 20]).start('M');
    expect(attacks(t)).toEqual(['Rending Claws>A', 'Bite>A']);
  });
  it('mon.swamp-troll.rending-claws (10058): 1d12 slashing', () => {
    const t = near({ av: 0 }).dice([12, 11, 'Rending'], [10, 4, 'Bite'], [20, 20]).start('M');
    expect(t.u('A').hp).toBe(60 - 15);
  });
  it('mon.swamp-troll.bite (10059): 1d10 piercing', () => {
    const t = near({ av: 10 }).dice([12, 2, 'Rending'], [10, 9, 'Bite']).start('M');
    expect(t.u('A').hp).toBe(60);
    const u = near({ av: 2 }).dice([12, 2, 'Rending'], [10, 9, 'Bite']).start('M');
    expect(u.u('A').hp).toBe(60 - 7);
  });
  it('mon.swamp-troll.rend (10064): both damaging the same target brings a STR Check or Bleeding, one alone does not', () => {
    const t = near().dice([12, 3, 'Rending'], [10, 4, 'Bite'], [20, 2]).start('M');
    expect(has(t, 'A', 'bleeding')).toBe(true);
    const one = near({ av: 3 }).dice([12, 2, 'Rending'], [10, 9, 'Bite']).start('M');
    expect([checks(one), has(one, 'A', 'bleeding')]).toEqual([0, false]);
  });
  it('mon.swamp-troll.regenerate (10065): 5 HP as the Monster Phase starts, unless fire or acid since their last activation', () => {
    const go = (type?: DmgType): number => {
      const t = near(), id = t.id('M');
      t.set((s) => { s.units[id].hp = 40; });
      if (type) hurt(t, 'M', 2, type);
      const was = t.u('M').hp;
      t.set((s) => { s.phase = 'monster'; }).run((g) => { g.fire('monsterPhaseStart', { u: -1 }); });
      return t.u('M').hp - was;
    };
    expect([go(), go('slashing'), go('fire'), go('acid')]).toEqual([5, 5, 0, 0]);
  });
  it('mon.swamp-troll.swim (10062): Swim 6"', () => { swims(TROLL, 6); });
  it('mon.swamp-troll.amphibious (10063): water costs nothing', () => { amphibious(TROLL, 6); });
  it('mon.swamp-troll.vulnerable (10066): double from fire', () => { expect(hurt(mon(TROLL), 'M', 8, 'fire')).toBe(16); });
  it('mon.swamp-troll.resistant (10067): half from poison', () => { expect(hurt(mon(TROLL), 'M', 8, 'poison')).toBe(4); });
});

describe('Hydra', () => {
  it('mon.hydra (10069): the profile', () => { stat(HYDRA, { hp: 60, av: 4, lvl: 8, sz: 3 }); });
  it('mon.hydra.multi-attack (10078): a whole activation: each in reach is bitten once, nearest first, before anybody twice', () => {
    const t = field(['MMMA', 'MMMB', 'MMM.'], { M: HYDRA }).start('M');
    const l = attacks(t);
    expect(l).toHaveLength(3);
    expect([...l].sort().slice(0, 2)).toContain('Bite>A');
    expect(new Set(l.slice(0, 2))).toEqual(new Set(['Bite>A', 'Bite>B']));
    const one = field(['MMMA', 'MMM.', 'MMM.'], { M: HYDRA }).dice([10, 1], [10, 1], [10, 1]).start('M');
    expect(attacks(one)).toEqual(['Bite>A', 'Bite>A', 'Bite>A']);
  });
  it('mon.hydra.bite (10079): 1d10 piercing', () => {
    const t = field(['MMMA', 'MMM.', 'MMM.'], { M: HYDRA }).dice([10, 3], [10, 4], [10, 5]).start('M');
    expect(t.u('A').hp).toBe(60 - 12);
  });
  it('mon.hydra.swim (10082): Swim 6"', () => { swims(HYDRA, 6); });
  it('mon.hydra.amphibious (10083): water costs nothing', () => { amphibious(HYDRA, 6); });
  it('mon.hydra.many-headed (10084): no Disadvantage from Blinded', () => {
    const t = field(['MMMA', 'MMM.', 'MMM.'], { M: HYDRA });
    give(t, 'M', 'blinded').dice([10, 3], [10, 4], [10, 5]).start('M');
    expect(baseDice(t)).toEqual([1, 1, 1]);
    expect(t.u('A').hp).toBe(60 - 12);
  });
  it('mon.hydra.many-headed-snap (10085): the first enemy each round to end a Move beside them is bitten, once', () => {
    const t = field(['MMM..A', 'MMM..B', 'MMM...'], { M: HYDRA });
    t.start('A').dice([10, 6, 'Bite']).move(3, 0);
    expect(t.u('A').hp).toBe(60 - 6);
    t.end().start('B').move(3, 1);
    expect(t.u('B').hp).toBe(60);
    t.end().round().start('B');
    t.dice([10, 2, 'Bite']).move(3, 2);
    expect(t.u('B').hp).toBe(58);
  });
  it('mon.hydra.many-headed-snap (10085): not a Move that ends apart, but the end of forced movement (D-715)', () => {
    const t = field(['MMM...A', 'MMM....', 'MMM....'], { M: HYDRA });
    t.start('A').dice().move(4, 0);
    expect(t.u('A').hp).toBe(60);
    t.dice([10, 6, 'Bite']).run((g) => { g.push('forced', { u: t.id('A'), k: 'pull', d: 1, from: t.id('M'), by: t.id('M'), sid: -1 }); });
    expect(at(t, 'A')).toEqual([3, 0]);
    expect(t.u('A').hp).toBe(54);
  });
  it('mon.hydra.immune (10086): never Frightened or Bleeding', () => { expect([immune(mon(HYDRA), 'M', 'frightened'), immune(mon(HYDRA), 'M', 'bleeding'), immune(mon(HYDRA), 'M', 'prone')]).toEqual([true, true, false]); });
  it('mon.hydra.vulnerable (10087): double from fire', () => { expect(hurt(mon(HYDRA), 'M', 8, 'fire')).toBe(16); });
});
