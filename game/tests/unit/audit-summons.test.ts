// The audit of the Summons (3161, 5340, 6475 to 7107). Every expected number is worked out from the manuscript; numbers in comments are its lines.
import { beforeAll, describe, expect, it } from 'vitest';
import { C, ready, table, type Table, type Who } from '../kit.ts';
import { flag, sum } from '../../src/engine/query.ts';
import { speed } from '../../src/engine/unit.ts';
import type { Op, RuleSpec } from '../../src/engine/types.ts';

const ID = 'fx.audit-summons.';
const rule = (name: string, spec: RuleSpec): string => { if (!C.rules.has(ID + name)) C.addRule(ID + name, ID + name, { name, ...spec }); return ID + name; };
const go = (name: string): string => `ability:${ID}${name}#act.go`;
const sm = (k: string): string => `mon.summon.${k}`;
const nat = (k: string, a: string): string => `nat:mon.summon.${k}.${a}`;
const IMP = 'pow.sorcery.summon-cinder-imp', SPRITE = 'pow.druidic.summon-sprite';
const OK: [number, number] = [20, 15], FAIL: [number, number] = [20, 5];
beforeAll(async () => {
  await ready('summons');
  for (const [id, k] of [[IMP, 'cinder-imp'], [SPRITE, 'sprite']]) { C.powers.delete(id); C.addPower(id, { id, target: [{ t: 'square', range: 6 }], do: [{ op: 'summon', key: sm(k), at: 't0', range: 6 }] }); }
  rule('full', { mods: [{ q: 'nrgMax', v: 40 }] });
});

const caster = (x: Partial<Who> = {}): Who => ({ plain: [0, 0, 2, 3], ap: 9, nrg: 40, lvl: 9, ...x, rules: [ID + 'full', ...(x.rules ?? [])], rec: { powers: [IMP, SPRITE], ...x.rec } });
const foe = (x: Partial<Who> = {}): Who => ({ plain: [0, 0, 0, 0], side: 1, hp: 60, ap: 0, ...x });
const pal = (x: Partial<Who> = {}): Who => ({ plain: [0, 0, 0, 0], ...x });
const put = (rows: string[], who: Record<string, Who>): Table => table({ rows, who }).set((s) => { for (const u of s.units) delete u.x?.martial; });
const summons = (t: Table, k?: string) => t.s.units.filter((u) => u.kind === 'summon' && u.at === 'in' && (!k || u.key === sm(k)));
const hurt = (t: Table, w: string): number => 60 - t.u(w).hp;
const noReact = (t: Table, w: string): boolean => flag(t.s, 'noReact', t.id(w));
const hasRule = (t: Table, w: string, n: string): boolean => t.u(w).rules.some((r) => C.rules.get(r.r)?.name === n);
/** Summons straight on the board, and starts the activation of the first. */
const field = (k: string, rows: string[], who: Record<string, Who>, at: [number, number]): Table => {
  const t = put(rows, who);
  return t.start(summon(t, k, at));
};
/** One more Summon of A on the board. */
const summon = (t: Table, k: string, at: [number, number], by = 'A'): number => {
  const r = rule(`make-${k}`, { acts: [{ id: 'go', name: `make ${k}`, cost: {}, target: [{ t: 'square', range: 24 }], do: [{ op: 'summon', key: sm(k), at: 't0', range: 24, act: false } as Op] }] });
  t.set((s) => { const u = s.units[t.id(by)]; if (!u.rules.some((x) => x.r === r)) u.rules.push({ id: 9000 + s.units.length, r } as never); }).start(by).act(go(`make-${k}`), at).end();
  return t.s.units.at(-1)!.id;
};

describe('the Summon Power Standard (5340)', () => {
  it('rule.8-2.summon-power-standard (5340): a casting that fails removes nobody, and neither does the same Power of another caster', () => {
    const t = put(['A......B', 'C.......'], { A: caster(), C: caster(), B: foe() }).start('A').dice(OK).act(`power:${SPRITE}`, [1, 0]);
    const first = summons(t)[0].id;
    t.dice(FAIL).act(`power:${SPRITE}`, [3, 0]);
    expect([t.u(first).at, summons(t).length]).toEqual(['in', 1]);
    // A Ritual that fails has no effect; a Sorcery would (8.2). The Sprite has its activation, and then C casts.
    t.end().end().start('C').dice(OK).act(`power:${SPRITE}`, [2, 1]);
    expect([t.u(first).at, summons(t).length]).toEqual(['in', 2]);
  });
  it('rule.8-2.summon-power-standard (5340): the one replaced frees its space, and Summons of two Powers of one activation both act after it', () => {
    const t = put(['A......B'], { A: caster(), B: foe() }).start('A').dice(OK, OK, OK).act(`power:${IMP}`, [1, 0]).act(`power:${SPRITE}`, [2, 0]).act(`power:${IMP}`, [3, 0]);
    expect(summons(t).map((u) => u.key).sort()).toEqual([sm('cinder-imp'), sm('sprite')]);
    const next = (): number => { t.stop = true; t.end(); if (t.ask?.point === 'activate') t.answer(t.ask.options[0].id); t.stop = false; return t.s.active; };
    const one = next(), two = next();
    expect([t.u(one).key, t.u(two).key].sort()).toEqual([sm('cinder-imp'), sm('sprite')]);
    t.end();
    expect(summons(t).every((u) => u.acted)).toBe(true);
  });
  it('mon.summon.cinder-imp (6475): 1d6 + the SPI of the caster and not their INT, and no Reflex Attack of its own', () => {
    const t = put(['A.B.....'], { A: caster(), B: foe({ ap: 3 }) }).start('A').dice(OK).act(`power:${IMP}`, [1, 0]).end().dice([6, 2]).act(nat('cinder-imp', 'claw'), 'B');
    expect(hurt(t, 'B')).toBe(2 + 3);
    // A Summon has AP left, but no rule grants it Reactions (1445).
    t.end().start('B').set((s) => { s.units.at(-1)!.ap = 2; }).move(6, 0);
    expect(t.evs('damage')).toHaveLength(1);
  });
});

describe('attacks', () => {
  it('mon.summon.infernal-imp (3161): the Bolt reaches 8" and not 9", and a companion makes the Check like a Hireling (owner, D-319)', () => {
    const BOLT = nat('infernal-imp', 'infernal-bolt');
    const t = field('infernal-imp', ['A........B', '........H.'], { A: caster(), B: foe(), H: { hire: 'hire.sellsword', side: 1, hp: 30, av: 0 } }, [1, 0]).set((s) => { s.units[t0(s)].kind = 'companion'; });
    expect(t.no(BOLT, 'B')).toBeNull();
    t.dice([6, 3], [20, 2]).act(BOLT, 'H');
    expect([30 - t.u('H').hp, t.u('H').cond.some((c) => c.c === 'burning'), t.left]).toEqual([7, true, 0]);
    expect(field('infernal-imp', ['A.........B'], { A: caster(), B: foe() }, [1, 0]).no(BOLT, 'B')).toBeTruthy();
  });
  const t0 = (s: { units: { name: string; kind: string; id: number }[] }): number => s.units.find((u) => u.kind === 'hireling')!.id;
  it('mon.summon.rift-hound (6596): a Bite that is Dodged hushes nobody, and the Hound of another caster is under the same limit', () => {
    const BITE = nat('rift-hound', 'bite');
    const t = field('rift-hound', ['A.B.....', '........', 'C.......'], { A: caster(), C: caster(), B: foe({ ap: 3 }) }, [1, 0]).say('react.dodge').dice([6, 3], [6, 3], [20, 20]);
    t.act(BITE, 'B');
    expect([hurt(t, 'B'), noReact(t, 'B')]).toEqual([0, false]);
    t.set((s) => { s.units[t.id('B')].ap = 0; }).dice([6, 3], [6, 3], [6, 3]).act(BITE, 'B').free();
    expect(noReact(t, 'B')).toBe(true);
    t.end().set((s) => { const u = s.units[t.id('B')]; u.rules = u.rules.filter((r) => C.rules.get(r.r)?.name !== 'Rift Hound Bite'); });
    t.start(summon(t, 'rift-hound', [2, 1], 'C')).dice([6, 3], [6, 3]).act(BITE, 'B');
    expect([hurt(t, 'B') > 9, noReact(t, 'B')]).toEqual([true, false]);
  });
  it('mon.summon.void-djinn (6708): a Monster, or a Hero with no NRG, was the first combatant all the same', () => {
    const REND = nat('void-djinn', 'void-rend');
    for (const first of [{ m: 'mon.goblin', hp: 60, av: 0 } as Who, foe({ nrg: 0 })]) {
      const t = field('void-djinn', ['A.......', '..B.....', '..C.....'], { A: caster(), B: first, C: foe({ nrg: 5 }) }, [0, 1]).dice([6, 2], [6, 1], [6, 2]).act(REND, 'B').dice([6, 2], [6, 1], [6, 2], [6, 6]).act(REND, 'C');
      expect([hurt(t, 'B') > 0, hurt(t, 'C') > 0, t.u('C').nrg]).toEqual([true, true, 5]);
    }
  });
  it('mon.summon.sprite (6832): exactly 6" is within 6", and its Disadvantage is for attacks and not for Powers', () => {
    const NEEDLE = nat('sprite', 'needle'), ARCANE = 'pow.arcane.arcane-bolt';
    const old = C.powers.get(ARCANE);
    C.powers.delete(ARCANE); C.addPower(ARCANE, { id: ARCANE, target: [{ t: 'unit', who: 'enemy', range: 24 }], do: [{ op: 'damage', to: 'tgt', roll: '1d6', type: 'arcane' }] });
    const t = field('sprite', ['A.......', '.......B'], { A: caster(), B: foe({ ap: 9, nrg: 9, rec: { powers: [ARCANE], items: [{ e: 'wpn.shortbow', q: 1, slot: 'both' }] } }) }, [1, 1]);
    t.dice([4, 2]).act(NEEDLE, 'B').free();
    expect(hasRule(t, 'B', 'Sprite Needle')).toBe(true);
    t.end().start('B').dice(OK, [6, 3]).act(`power:${ARCANE}`, 'A');
    expect(t.evs('damage.roll').at(-1)!.dis).toEqual([]);
    t.free().act('attack:0', 'A');
    expect(t.evs('damage.roll').at(-1)!.dis).toContain('Sprite Needle');
    // 6 across and 1 down is 6.5".
    const far = field('sprite', ['.......B', 'A.......'], { A: caster(), B: foe() }, [1, 1]).dice([4, 2]).act(NEEDLE, 'B');
    expect([hurt(far, 'B'), hasRule(far, 'B', 'Sprite Needle')]).toEqual([2, false]);
    C.powers.delete(ARCANE); if (old) C.powers.set(ARCANE, old);
  });
  it('mon.summon.burrow-badger (6888) and mon.summon.dire-wolf (6989): two different Bites add up, on a Monster too', () => {
    const t = field('burrow-badger', ['A.W.....', '........'], { A: caster(), W: { m: 'mon.goblin', hp: 60, av: 0 } }, [1, 0]), was = speed(t.s, t.u('W'));
    t.dice([6, 3]).act(nat('burrow-badger', 'bite'), 'W').free().end();
    expect(speed(t.s, t.u('W'))).toBe(was - 4);
    t.start(summon(t, 'dire-wolf', [2, 1])).dice([8, 3]).act(nat('dire-wolf', 'bite'), 'W');
    expect(speed(t.s, t.u('W'))).toBe(Math.max(0, was - 8));
  });
  it('mon.summon.great-hawk (6996): its limit is its own, and not that of the Rift Hound', () => {
    const drop = (t: Table): Table => t.set((s) => { const u = s.units[t.id('B')]; u.rules = u.rules.filter((r) => !/Rift|Hawk/.test(C.rules.get(r.r)?.name ?? '')); });
    const t = field('rift-hound', ['A.B.....', '........', '........'], { A: caster(), B: foe() }, [1, 0]).dice([6, 3], [6, 3]).act(nat('rift-hound', 'bite'), 'B').free().end();
    drop(t);
    expect(noReact(t, 'B')).toBe(false);
    t.start(summon(t, 'great-hawk', [2, 1])).dice([6, 3]).act(nat('great-hawk', 'rake'), 'B');
    expect(noReact(t, 'B')).toBe(true);
  });
  it('mon.summon.thornwight (7004): a wall stops the Push, and the way is straight away from the Thornwight, not from the caster', () => {
    const t = field('thornwight', ['A...', '....', '.B..', '....', '....'], { A: caster(), B: foe() }, [1, 1]).dice([6, 2], [6, 1]).act(nat('thornwight', 'barbed-club'), 'B');
    expect([hurt(t, 'B'), t.u('B').sq]).toEqual([3, t.sq(1, 4)]);
    const w = field('thornwight', ['A.B#..', '.###..'], { A: caster(), B: foe() }, [1, 0]).dice([6, 2], [6, 1]).act(nat('thornwight', 'barbed-club'), 'B').free();
    expect(w.u('B').sq).toBe(w.sq(2, 0));
  });
  it('mon.summon.bear-guardian (7092): each Maul that damages Pushes again', () => {
    const t = field('bear-guardian', ['A.B......'], { A: caster(), B: foe() }, [1, 0]).dice([8, 2], [8, 1]).act(nat('bear-guardian', 'maul'), 'B').free();
    expect([hurt(t, 'B'), t.u('B').sq]).toEqual([3, t.sq(4, 0)]);
    t.set((s) => { s.units[t.s.active].ap = 3; }).move(3, 0).dice([8, 2], [8, 3], [8, 5]).act(nat('bear-guardian', 'maul'), 'B');
    expect(t.u('B').sq).toBe(t.sq(6, 0));
  });
  it('mon.summon.treant (7099): the AV goes with the Treant, and a companion has it like a Hireling (owner, D-205)', () => {
    const av = (t: Table, w: string): number => t.u(w).av + sum(t.s, 'av', t.id(w));
    const t = put(['AD.......', 'H........', '.........'], { A: caster(), D: pal(), H: { hire: 'hire.sellsword' } }).set((s) => { s.units[2].kind = 'companion'; });
    const was = [av(t, 'D'), av(t, 'H')], tree = summon(t, 'treant', [2, 0]);
    expect([av(t, 'D') - was[0], av(t, 'H') - was[1]]).toEqual([2, 2]);
    t.run((g) => { g.push('lose', { u: tree, n: 99, by: -1, sid: -1, ent: 'rule.5' }); });
    expect(av(t, 'D')).toBe(was[0]);
  });
  it('mon.summon.carrion-hound (7106): a Bite that was Dodged was made, and one that is called off was too', () => {
    const BITE = nat('carrion-hound', 'bite');
    const t = field('carrion-hound', ['A.B.....'], { A: caster(), B: foe({ ap: 3 }) }, [1, 0]).say('react.dodge').dice([6, 3], [6, 3], [20, 20]).act(BITE, 'B').free();
    expect([hurt(t, 'B'), noReact(t, 'B'), t.u(t.s.active).ap]).toEqual([0, false, 1]);
    expect(t.no(BITE, 'B')).toBeTruthy();
    const off = rule('off', { on: [{ at: 'attackDeclared', who: 'enemy', once: 'adventure', do: [{ op: 'cancel' }] }] });
    const c = field('carrion-hound', ['A.B.....'], { A: caster(), B: foe({ rules: [off] }) }, [1, 0]).free().act(BITE, 'B');
    expect(hurt(c, 'B')).toBe(0);
    expect(c.no(BITE, 'B')).toBeTruthy();
  });
});
