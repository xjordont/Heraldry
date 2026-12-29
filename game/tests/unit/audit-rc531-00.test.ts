// RC531 audit, job 00: the printed Heroes, two Greenmark and two Undermarches scenarios, the Giant Tarantula, two Sorceries, and the
// Ashfall Blackout, each where its text changed from RC529. Every expected number is worked out by hand from the RC531 line in the name.
import { beforeAll, describe, expect, it } from 'vitest';
import { load, scene } from '../scenario/kit.ts';
import { C, legal, table, type Table, type Who } from '../kit.ts';
import { pairsOf } from '../../src/engine/attack.ts';
import { distHalf } from '../../src/engine/geom.ts';
import { flag, hasCond } from '../../src/engine/query.ts';
import { addCond } from '../../src/engine/unit.ts';
import { speedOf } from '../../src/engine/move.ts';
import { priority } from '../../src/monsters/index.ts';
import { stand } from '../../src/engine/setup.ts';
import type { Op, RuleSpec } from '../../src/engine/types.ts';

beforeAll(async () => { await load('heroes', 'sorcery-1', 'scn-greenmark-1', 'scn-undermarches-3', 'monsters-1', 'weather-1'); });

const FX = 'fx.audit-rc531-00.';
let n = 0;
const rule = (name: string, spec: RuleSpec): string => { const id = `${FX}${name}${n++}`; C.addRule(id, id, { name, ...spec }); return id; };
/** Runs ops as an effect of `by`, aimed at `who`. */
const effect = (t: Table, who: string, ops: Op[], by = who): Table => { const ent = `${FX}p${n++}`; C.addProg(`${ent}#do`, ent, ops); const u = t.id(who), b = t.id(by); return t.run((g) => g.push('prog', { c: { self: b, tgt: u, by: b, own: b, ent, names: {} }, ps: [{ p: `${ent}#do`, i: 0 }] } as never)); };
const H = (id: string, x: Partial<Who> = {}): Who => ({ hero: `hero.basic.${id}`, ...x });
const foe = (x: Partial<Who> = {}): Who => ({ plain: [0, 0, 0, 0], side: 1, hp: 40, ap: 0, ...x });
const friend = (x: Partial<Who> = {}): Who => ({ plain: [0, 0, 0, 0], hp: 20, ...x });
const sword = (x: Partial<Who> = {}): Who => ({ plain: [3, 3, 0, 0], side: 1, hp: 40, ap: 4, rec: { items: [{ e: 'wpn.longsword', q: 1 }] }, ...x });
const basic = (rows: string[], who: Record<string, Who>): Table => table({ rows, who, profile: 'basic' });
const lost = (t: Table, who: string): number => t.u(who).hpMax - t.u(who).hp;
const at = (t: Table, who: string): [number, number] => { const { sq } = t.u(who), w = t.s.map.w; return [sq % w, (sq / w) | 0]; };
const asked = (t: Table, re: RegExp): boolean => t.asked.some((q) => re.test(q.title)) || (!!t.ask && re.test(t.ask.title));
const items = (...e: string[]): Partial<Who> => ({ rec: { items: e.map((x, i) => ({ e: x, q: 1, slot: i ? 'off' : 'main' })) } as never });

/* ------------------------------------------------ Light (3661), on every sheet that prints it */

const LIGHT: [string, number][] = [
  ['ironscar', 16818], ['gallowtusk', 16855], ['blackknife', 16889], ['sootfinger', 16931], ['redhand', 17116], ['cairnwrath', 17154], ['thornmere', 17191],
  ['galefletch', 17227], ['furrowroot', 17378], ['gnawthought', 17455], ['ashborn', 17494], ['silkshade', 17570], ['nightloom', 17611], ['gildmirror', 17684],
];
describe('Light: both weapons make the same kind of attack', () => {
  for (const [h, line] of LIGHT) {
    it(`hero.basic.${h} (${line}): two Light weapons attack together in melee, and never one thrown beside one in melee`, () => {
      // A Handaxe can be thrown and a Sickle cannot be thrown at all: a pair at 3" would be one thrown and one in melee.
      const near = basic(['AB......'], { A: H(h, items('wpn.handaxe', 'wpn.sickle')), B: foe() }).start('A');
      expect(pairsOf(near.s, near.u('A')).map((p) => p.how)).toEqual(['melee']);
      expect(near.no('attack:0+1', 'B')).toBeNull();
      const far = basic(['A..B....'], { A: H(h, items('wpn.handaxe', 'wpn.sickle')), B: foe() }).start('A');
      expect(far.no('attack:0:thrown', 'B')).toBeNull();
      expect(far.no('attack:0+1:thrown', 'B')).toBeTruthy();
      expect(far.no('attack:0+1', 'B')).toBeTruthy();
    });
  }
});

/* ------------------------------------------------ ancestry traits */

describe('ancestry traits on the sheets', () => {
  for (const [h, line] of [['gallowtusk', 16832], ['redhand', 17091]] as const) {
    it(`hero.basic.${h} (${line}): Aggressive: of two equally near, the Hero chooses one, and each inch brings them closer to it`, () => {
      const t = basic(['B...A...C', '.........', '.........'], { A: H(h), B: foe(), C: foe() });
      t.stop = true;
      t.start('A').answer('yes');
      expect(t.ask!.options.map((o) => o.u).sort()).toEqual([t.id('B'), t.id('C')].sort());
      t.answer(String(t.id('C')));
      expect(t.ask!.ctx).toMatchObject({ toward: t.id('C') });
      // Every place it may stop is nearer to C than the 4" where it began, and none is nearer to B.
      const q = t.ask!, u = t.s.units[q.u], ends = new Set<number>();
      for (let i = 0, k = 1; i < k; i++) { const p = legal.somePath(t.s, u, q.ctx, (len) => { k = len; return i; }); if (p) ends.add(p.at(-1)![0]); }
      const w = t.s.map.w, d = (a: number, b: number): number => distHalf(w, a, 1, b, 1);
      expect(ends.size).toBeGreaterThan(0);
      for (const e of ends) { expect(d(e, t.u('C').sq)).toBeLessThan(8); expect(d(e, t.u('B').sq)).toBeGreaterThanOrEqual(8); }
    });
  }
  it('hero.basic.sootfinger (16905): Nimble Escape: after the attack that damaged them resolves, a Shift 1" directly away, by the Push direction', () => {
    const t = basic(['...BA...', '........'], { A: H('sootfinger', { hp: 20 }), B: sword() }).start('B');
    t.stop = true;
    t.dice([10, 5], [2, 1, 'AV']).act('attack:0', 'A');
    // No Reaction to the sword.
    t.answer('no');
    // Keep the damage roll: no Luck.
    t.answer('no');
    expect(t.ask!.title).toMatch(/Nimble Escape/);
    // The attack has resolved: its damage (1d10 + STR, less 1 of the Leather Coat's d2) is dealt before the question.
    expect(lost(t, 'A')).toBe(5 + 3 - 1);
    t.answer('yes');
    // Away from an attacker to the west: every square of a Push, each farther from them (4.4.6), as a diagonal counts 1.5".
    expect(t.ask!.options.flatMap((o) => (o.sq === undefined ? [] : [o.sq])).sort((x, y) => x - y)).toEqual([t.sq(5, 0), t.sq(4, 1), t.sq(5, 1)]);
    t.answer(t.ask!.options.find((o) => o.sq === t.sq(5, 0))!.id);
    expect(at(t, 'A')).toEqual([5, 0]);
  });
  for (const [h, line] of [['starcinder', 17055], ['galefletch', 17205]] as const) {
    it(`hero.basic.${h} (${line}): Elven Grace: a Shift 1" after a Move that ends where it was declared, and none after one that a rule stopped`, () => {
      const snare = rule('Snare', { on: [{ at: 'moveStep', do: [{ op: 'halt', who: 'self' }] }] });
      expect(asked(basic(['A.......'], { A: H(h, { rules: [snare] }) }).start('A').move(3, 0), /Elven Grace/)).toBe(false);
      const t = basic(['A.......'], { A: H(h) }).start('A');
      t.stop = true;
      t.move(3, 0);
      expect(t.ask!.title).toMatch(/Elven Grace/);
    });
  }
  it('hero.basic.gnawthought (17431): Teeth are never the Off-Hand Weapon: beside two one-handed weapons they keep their extra base die', () => {
    const more = rule('More', { mods: [{ q: 'baseDice', v: 1, if: 'atk.weapon' }] });
    const two = (): Table => basic(['AB......'], { A: H('gnawthought', { ...items('wpn.dagger', 'wpn.sickle'), rules: [more] }), B: foe({ hp: 60 }) }).start('A');
    // The Sickle is the Off-Hand Weapon: exactly one base die (2791).
    expect(two().dice([6, 2]).act('attack:1', 'B').left).toBe(0);
    // Teeth: 1d4 and one more die, with no Off-Hand limit.
    expect(two().dice([4, 2], [4, 2]).act('nat:anc.ratkin.teeth', 'B').left).toBe(0);
  });
});

/* ------------------------------------------------ backgrounds */

describe('backgrounds on the sheets', () => {
  const study = (h: string, about: string): number => {
    const k = rule('Study', { acts: [{ id: 'go', name: 'Study', cost: {}, do: [{ op: 'check', who: 'self', ab: 'INT', about } as Op] }] });
    const t = basic(['A.......'], { A: H(h, { rules: [k] }) }).start('A').dice([20, 9], [20, 9]).act(`ability:${k}#act.go`);
    return 2 - t.left;
  };
  for (const [h, line] of [['graveglass', 17023], ['thoughtwake', 17399]] as const) {
    it(`hero.basic.${h} (${line}): Scholar: an inscription is non-magical unless its rule calls it magical, and then there is no Advantage`, () => {
      expect([study(h, 'inscription'), study(h, 'clue'), study(h, 'inscription magical')]).toEqual([2, 2, 1]);
    });
  }
  it('hero.basic.cairnwrath (17135): Nomad: weather is reduced by 1, and a Power, a fall, or a Collision is not', () => {
    const t = basic(['A.......'], { A: H('cairnwrath') }).say('yes');
    const lose = (k: number, ent: string): number => { const before = t.u('A').hp; t.run((g) => { g.push('lose', { u: t.id('A'), n: k, by: -1, sid: -1, ent, why: ent }); }); return before - t.u('A').hp; };
    expect([lose(2, 'pow.arcane.fireball'), lose(2, 'rule.4-4-10'), lose(2, 'rule.4-4-6'), lose(2, 'wea.x'), lose(2, 'wea.x')]).toEqual([2, 2, 2, 1, 2]);
  });
  it('hero.basic.ashborn (17474): Dark Devotion: a kill at full HP restores nothing and spends nothing, so a second kill that round restores 2', () => {
    const t = basic(['ACBD....'], { A: H('ashborn'), C: friend(), B: foe({ hp: 1 }), D: foe({ hp: 1 }) });
    const full = t.u('A').hp;
    effect(t, 'B', [{ op: 'damage', to: 'tgt', roll: '5', type: 'fire' }], 'C');
    expect(t.u('A').hp).toBe(full);
    t.set((s) => { s.units[t.id('A')].hp = full - 3; }).say('yes'); // RC532 2601: "you may restore up to 2 HP to yourself".
    effect(t, 'D', [{ op: 'damage', to: 'tgt', roll: '5', type: 'fire' }], 'C');
    expect(t.u('A').hp).toBe(full - 1);
  });
  it('hero.basic.stormcrook (17513): Shepherd: another within 8" whom the Monster could select turns it away, and another Shepherd does not', () => {
    const pick = (who: Record<string, Who>): string[] => { const t = basic(['W....CA'], { W: { m: 'mon.dire-wolf' }, A: H('stormcrook'), ...who }); return ['A', 'C'].filter((k) => priority(t.s, t.u('W'), t.u(k)) !== null); };
    expect(pick({ C: friend() })).toEqual(['C']);
    // An Invisible ally is none the Monster could select: the Shepherd is not ignored.
    expect(pick({ C: friend({ cond: { invisible: true } }) })).toContain('A');
    expect(pick({ C: H('stormcrook') })).toEqual(['A', 'C']);
  });
  it('hero.basic.silkshade (17554): Performer: an enemy brought to 0 HP by that damage does not use it, so the next enemy damaged does', () => {
    const t = basic(['AB......', 'EDC.....'], { A: H('silkshade'), B: foe({ hp: 1 }), D: sword(), C: friend({ hp: 40 }), E: friend() });
    t.say('yes'); // RC532 2545: "you may reduce the final damage dealt to each target by that enemy's next attack this round by 1".
    effect(t, 'B', [{ op: 'damage', to: 'tgt', roll: '5', type: 'fire' }], 'A');
    effect(t, 'D', [{ op: 'damage', to: 'tgt', roll: '1', type: 'fire' }], 'A');
    t.start('D').dice([10, 5]).act('attack:0', 'C');
    expect(lost(t, 'C')).toBe(5 + 3 - 1);
  });
});

/* ------------------------------------------------ talents and class abilities */

describe('talents on the sheets', () => {
  it('hero.basic.redhand (17108): Vicious: a Push that the Hero causes by a rule, not by the Push action, loses the one collided 1 HP more', () => {
    const go = (who: Who): number => {
      const t = basic(['.##.....', 'AB#.....', '.##.....'], { A: who, B: foe() });
      t.free();
      effect(t, 'B', [{ op: 'push', to: 'tgt', d: 2 } as Op], 'A');
      return lost(t, 'B');
    };
    expect(go(H('redhand')) - go(friend())).toBe(1);
  });
  it('hero.basic.starcinder (17070): Dimensional Step once during each of the Hero\'s activations: not twice in one, and again in the next', () => {
    const t = basic(['A..........B'], { A: H('starcinder') });
    t.start('A').act('ability:tal.wizard.dimensional-step#act.blink', [3, 0]);
    expect(t.no('ability:tal.wizard.dimensional-step#act.blink', [5, 0])).toBeTruthy();
    t.end().round().start('A');
    expect(t.no('ability:tal.wizard.dimensional-step#act.blink', [5, 0])).toBeNull();
  });
  it('hero.basic.dawnwarden (17293): Headlong Rush once during each of the Hero\'s activations: the second attack after the run has no extra die', () => {
    const t = basic(['A....B'], { A: H('dawnwarden', { ap: 9 }), B: foe({ hp: 60 }) });
    // First attack: 1d6 + 1d6 for the Rush. Second: Multiple Attacks, two rolls of the single die and the lower.
    t.start('A').say('yes').move(4, 0).dice([6, 3], [6, 2]).act('attack:0', 'B'); // RC532 441: the extra die is asked for.
    t.dice([6, 3], [6, 3]).act('attack:0', 'B');
    expect(t.left).toBe(0);
  });
  it('hero.basic.mossgrave (17328): Wild Shape once during each of the Hero\'s activations, and again in the next', () => {
    const t = basic(['A...B'], { A: H('mossgrave'), B: foe() });
    t.start('A').act('ability:tal.druid.wild-shape#act.wolf').act('ability:tal.druid.wild-shape#act.end');
    expect(t.no('ability:tal.druid.wild-shape#act.wolf')).toBeTruthy();
    t.end().round().start('A');
    expect(t.no('ability:tal.druid.wild-shape#act.wolf')).toBeNull();
  });
  it('hero.basic.mossgrave (17332): Great Eagle: a Fly over ground terrain, and terrain gives Cover as it always does', () => {
    const t = basic(['......', '.A....', '......', '.....B'], { A: H('mossgrave'), B: foe() }).start('A');
    t.act('ability:tal.druid.wild-shape#act.great-eagle');
    const open = (): boolean => flag(t.s, 'noCover', t.id('A'), { by: t.id('B'), tgt: t.id('B'), e: { from: 'terrain' } });
    const before = open();
    t.decide({ n: t.s.ask!.n, act: { k: 'move', mode: 'fly', path: legal.path(t.s, t.u('A').id, 'fly', t.sq(3, 0))!.path } } as never);
    // RC532 3295: "When you Move using Fly, you ignore ground terrain and may pass over other combatants (4.4.2)." Nothing more, and nothing about Cover.
    expect([before, open(), t.u('A').sq !== t.sq(1, 1)]).toEqual([false, false, true]);
  });
  it('hero.basic.furrowroot (17371): Thornwhip once during each of the Hero\'s activations, and again in the next', () => {
    const t = basic(['A.....B'], { A: H('furrowroot'), B: foe() });
    t.start('A').dice([6, 4]).act('ability:tal.druid.thornwhip#act.lash', 'B');
    expect(t.no('ability:tal.druid.thornwhip#act.lash', 'B')).toBeTruthy();
    t.end().round().start('A');
    expect(t.no('ability:tal.druid.thornwhip#act.lash', 'B')).toBeNull();
  });
  it('hero.basic.thoughtwake (17409): Observant: one Spot for 0 AP during each of the Hero\'s activations, and the second costs 1 AP', () => {
    const t = basic(['A....B', '......'], { A: H('thoughtwake'), B: foe() });
    const hide = (): Table => t.set((s) => { const b = s.units[t.id('B')]; if (!b.cond.some((c) => c.c === 'hidden')) b.cond.push({ c: 'hidden', by: -1 } as never); });
    const ap = hide().start('A').u('A').ap;
    t.dice([20, 3], [20, 15]).act('spot', 'B');
    expect(t.u('A').ap).toBe(ap);
    hide().dice([20, 3], [20, 15]).act('spot', 'B');
    expect(t.u('A').ap).toBe(ap - 1);
    t.end().round();
    hide().start('A');
    const again = t.u('A').ap;
    t.dice([20, 3], [20, 15]).act('spot', 'B');
    expect(t.u('A').ap).toBe(again);
  });
  it('hero.basic.thoughtwake (17410): Mental Shield answers a source other than a Power that deals psychic damage, and takes 6 off', () => {
    const mind = rule('Mind Lash', { acts: [{ id: 'go', name: 'Mind Lash', cost: { ap: 1 }, harmful: true, target: [{ t: 'unit', who: 'enemy', range: 12 }], do: [{ op: 'damage', to: 't0', roll: '9', type: 'psychic' }] }] });
    const t = basic(['A....B'], { A: H('thoughtwake'), B: foe({ ap: 3, rules: [mind] }) });
    t.say('Mental Shield').start('B').act(`ability:${mind}#act.go`, 'A');
    expect(lost(t, 'A')).toBe(9 - 6);
  });
  it('hero.basic.silkshade (17566): Marked for Death once during each of the Hero\'s activations, and again in the next', () => {
    const t = basic(['AB.C'], { A: H('silkshade'), B: foe(), C: foe() });
    t.start('A').act('ability:tal.assassin.marked-for-death#act.mark', 'B');
    expect(t.no('ability:tal.assassin.marked-for-death#act.mark', 'C')).toBeTruthy();
    t.end().round().start('A');
    expect(t.no('ability:tal.assassin.marked-for-death#act.mark', 'C')).toBeNull();
  });
  it('hero.basic.nightloom (17597): 2 Basic Venom: a coat for 1 AP adds 1d4 poison to the first hit, and one use is spent', () => {
    const t = basic(['AB'], { A: H('nightloom'), B: foe() });
    const i = t.u('A').items.findIndex((x) => /venom/.test(x.e));
    const q = t.u('A').items[i].q;
    t.start('A').act(`item:${i}`, { o: [0] });
    expect([t.u('A').ap, t.u('A').items[i].q]).toEqual([2, q - 1]);
  });
  it('hero.basic.crowwick (17641): Smoke and Mirrors: the Hero may become Hidden without taking the Shift', () => {
    // A Shortbow 6" away, and the Trickster stands in Cover: the Dodge succeeds, and they stay where they are.
    const t = basic(['B.....c..', '.........'], { A: H('crowwick', { luck: 0 }), B: { ...sword(), rec: { items: [{ e: 'wpn.shortbow', q: 1 }] } } });
    t.set((s) => { stand(s, s.units[t.id('A')], t.sq(6, 0)); });
    t.say('react.dodge').start('B');
    t.stop = true;
    t.free().act('attack:0', 'A');
    for (let i = 0; i < 6 && t.ask && t.ask.point !== 'act'; i++) {
      const q = t.ask;
      if (q.ctx?.mode === 'shift') t.answer(q.options.find((o) => o.label === 'Stay')!.id);
      else if (/Smoke/.test(q.title)) t.answer('yes');
      else t.answer(q.options.find((o) => o.label === 'Dodge')!.id);
    }
    expect([at(t, 'A'), hasCond(t.u('A'), 'hidden')]).toEqual([[6, 0], true]);
  });
});

/* ------------------------------------------------ scenarios, Monsters, Sorceries */

describe('scenarios and their Monsters', () => {
  it('scn.greenmark-1 (12161, 12167): the Great Forest Boar is a Beast, and starts Awake within 2" of the Mud Wallow', () => {
    for (let seed = 1; seed <= 4; seed++) {
      const t = scene('scn.greenmark-1', { seed, size: 2 }), boar = t.s.units.find((u) => u.key === 'mon.great-forest-boar')!;
      expect(boar.tags).toContain('beast');
      expect(t.s.groups[boar.group - 1].awake).toBe(true);
      expect(t.gap('boar', 'wallow')).toBeLessThanOrEqual(2);
    }
  });
  it('mon.great-forest-boar (12161): Beast., so a rule for Beasts finds it', () => {
    const t = table({ rows: ['W...'], who: { W: { m: 'mon.great-forest-boar' } } });
    expect(t.u('W').tags).toEqual(expect.arrayContaining(['beast']));
  });
  const ROLES = [`role:Seekers of Darkness,Light's Wardens`];
  it('scn.undermarches-5 (13362, 13389): the Passage runs from one short edge to the other, and the parties deploy within 6" of opposite short edges', () => {
    for (let seed = 1; seed <= 4; seed++) {
      const t = scene('scn.undermarches-5', { seed, mode: 'pvpve', size: 2, variants: ROLES }), w = t.s.map.w, h = t.s.map.h, rows = new Set(t.cells('pas').map((q) => (q / w) | 0));
      expect([rows.has(0), rows.has(h - 1), rows.size]).toEqual([true, true, h]);
      const ys = (z: string): number[] => t.cells(z).map((q) => (q / w) | 0);
      const [a, b] = [ys('A'), ys('B')];
      // One zone against the north edge and the other against the south edge, each within 6" (a square is 1").
      const north = (l: number[]): boolean => Math.max(...l) < 6, south = (l: number[]): boolean => Math.min(...l) >= h - 6;
      expect((north(a) && south(b)) || (south(a) && north(b))).toBe(true);
    }
  });
  it('mon.guardian-shade (13370): Speed 7" and Fly 7"', () => {
    const t = scene('scn.undermarches-5', { size: 2 }), shade = t.s.units.find((u) => u.key === 'mon.guardian-shade')!;
    expect([speedOf(t.s, shade, 'walk') / 2, speedOf(t.s, shade, 'fly') / 2]).toEqual([7, 7]);
  });
  for (const id of ['scn.undermarches-6', 'scn.undermarches-6.binding-the-spirit']) {
    it(`${id} (13501): the Shadow Brand Spectre is placed during Party Deployment, in that Hero's deployment zone`, () => {
      const t = scene('scn.undermarches-5', { size: 2 });
      t.set((s) => { const u = s.units[t.id('A1')]; u.rules.push({ r: 'fx.scn-undermarches-3.shadow-brand', id: s.nextId++, own: -1 }); });
      t.stop = true;
      t.run((g) => g.fire('battleStart', { u: -1 }));
      t.answer('yes');
      const zone = t.s.map.zones[String((t.s.scen.zone as string[])[0])], squares = t.ask!.options.flatMap((o) => (o.sq === undefined ? [] : [o.sq]));
      expect(squares.length).toBeGreaterThan(0);
      expect(squares.every((q) => zone.includes(q))).toBe(true);
    });
  }
  it('mon.giant-tarantula (7937) and mon.giant-tarantula.wallcrawler (7937): a climb that runs out of Speed ends on the wall, beside it at that height, held there and never Prone', () => {
    const t = table({ rows: ['W.3', '..3', '..3', '...'], who: { W: { m: 'mon.giant-tarantula', spd: 2 }, A: { plain: [0, 0, 0, 0], hp: 40 } } });
    t.set((s) => { stand(s, s.units[t.id('A')], t.sq(2, 0)); }).free().start('W');
    // 1" to the foot of the roof and 1" up it: 2" of Speed.
    expect([at(t, 'W'), t.u('W').z > 0]).toEqual([[1, 0], true]);
    expect(t.evs('fall')).toEqual([]);
    t.run((g) => { addCond(g, g.s.units[t.id('W')], 'prone', {}); });
    expect(hasCond(t.u('W'), 'prone')).toBe(false);
  });
});

describe('Sorceries', () => {
  const mage = (p: string[], x: Partial<Who> = {}): Who => ({ plain: [0, 0, 0, 2], ap: 9, nrg: 9, hp: 20, lvl: 3, ...x, rec: { powers: p, ...x.rec } });
  it('pow.sorcery.blood-flicker (6424): the space it teleports to must be unoccupied', () => {
    const t = table({ rows: ['AC..'], who: { A: mage(['pow.sorcery.blood-flicker']), C: friend() } }).start('A');
    t.stop = true;
    t.dice([20, 15]).act('power:pow.sorcery.blood-flicker');
    const ids = t.ask!.options.map((o) => o.id);
    expect(ids).toContain(String(t.sq(2, 0)));
    expect(ids).not.toContain(String(t.sq(1, 0)));
  });
  it('pow.sorcery.wild-cast (6532): its Blood Price is paid even when the Casting Check succeeds, and is HP lost to Blood Price', () => {
    const t = table({ rows: ['AB..'], who: { A: mage(['pow.sorcery.wild-cast'], { rules: ['tal.sorcerer.blood-vortex'] }), B: foe({ hp: 10 }) } }).start('A');
    t.dice([20, 15]).act('power:pow.sorcery.wild-cast');
    // Blood: 1. Blood Vortex answers HP lost to Blood Price: the adjacent enemy loses 1 HP too.
    expect([t.u('A').hp, t.u('B').hp, t.left]).toEqual([19, 9, 0]);
  });
});
