// The Bestiary from the Imp (9389) to the Wind Elemental (9548).
import { beforeAll, describe, expect, it } from 'vitest';
import { openSrc } from '../../src/engine/flow.ts';
import { view } from '../../src/engine/space.ts';
import type { AiNote, CondName, DmgType } from '../../src/engine/types.ts';
import { addCond } from '../../src/engine/unit.ts';
import { DATA, ready, table, type Table, type TableOpts, type Who } from '../kit.ts';

beforeAll(async () => { await ready('monsters-10'); });

const hero = (x: Partial<Who> = {}): Who => ({ plain: [0, 0, 0, 0], hp: 40, ...x });
const field = (rows: string[], m: Record<string, string | Who>, h: Record<string, Partial<Who>> = {}, o: Partial<TableOpts> = {}): Table => {
  const who: Record<string, Who> = {};
  for (const ch of new Set(rows.join('').replace(/[^A-Z]/g, ''))) { const k = m[ch]; who[ch] = k === undefined ? hero(h[ch]) : typeof k === 'string' ? { m: k } : k; }
  return table({ rows, who, ...o });
};
const has = (t: Table, who: string, c: CondName): boolean => t.u(who).cond.some((x) => x.c === c);
const at = (t: Table, who: string): [number, number] => { const u = t.u(who); return [u.sq % t.s.map.w, Math.floor(u.sq / t.s.map.w)]; };
const notes = (t: Table): AiNote[] => t.last.filter((e) => e.t === 'ai') as unknown as AiNote[];
const attacks = (t: Table): string[] => t.last.filter((e) => e.t === 'attack' && !e.reflex).map((e) => `${e.name}>${(e.tg as number[]).map((x) => t.u(x).name).join()}`);
/** The names of the attacks, without targets. */
const used = (t: Table): string[] => attacks(t).map((a) => a.split('>')[0]);
/** How many dice of a kind each damage roll had. */
const dice = (t: Table, k = 'base'): number[] => t.last.filter((e) => e.t === 'damage.roll').map((e) => (e.dice as { k: string }[]).filter((d) => d.k === k).length);
const checks = (t: Table): number => t.last.filter((e) => e.t === 'check').length;
const takes = (t: Table, who: string, c: CondName): boolean => { t.run((g) => { addCond(g, g.s.units[t.id(who)], c, c === 'poisoned' ? { d: 4 } : {}); }); return has(t, who, c); };
/** 8 damage of a type from nowhere, without AV: how much is lost. */
const burn = (m: string, type: DmgType): number => {
  const t = field(['A.....W'], { W: m }), was = t.u('W').hp;
  t.run((g) => { const src = openSrc(g, { k: 'hazard', by: -1, ent: 'test', name: 'Test', types: [type], tg: [t.id('W')], aff: [t.id('W')] }); g.push('harm', { u: -1, sid: src.id, tg: [t.id('W')], base: [], flat: [{ n: 8, type }], plain: true, noAv: true }); });
  return was - t.u('W').hp;
};
/** Nobody stays Hidden 9" away in plain sight. */
const spots = (m: string, row = 'W........A'): boolean => { const t = field([row], { W: m }); return !takes(t, 'A', 'hidden'); };
/** Cover from the dark at this distance. */
const darkCover = (m: string, gap: number): boolean => { const t = field([`W${'.'.repeat(gap - 1)}A`], { W: m }, {}, { dark: true }); return view(t.s, t.u('W'), t.u('A')).cover; };
const armed = (e: string, qual?: string[]): Partial<Who> => ({ ap: 3, plain: [3, 0, 0, 0], rec: { items: [{ e, q: 1, ...(qual ? { qual } : {}) }] } });

const IMP = 'mon.imp', SKEL = 'mon.skeleton-warrior', HOUND = 'mon.corpsehound', GNOLL = 'mon.gnoll', SCORP = 'mon.giant-scorpion';
const ARCHER = 'mon.skeleton-archer', MUMMY = 'mon.mummy', BEAST = 'mon.skeletal-beast', WIND = 'mon.wind-elemental';
const UNDEAD: CondName[] = ['poisoned', 'bleeding', 'frightened', 'sleeping'];
const undead = (m: string): void => {
  const t = field(['A...W'], { W: m });
  for (const c of UNDEAD) expect(takes(t, 'W', c)).toBe(false);
  expect(takes(t, 'W', 'prone')).toBe(true);
};

describe('Imp', () => {
  it('mon.imp (9389): the profile, and one activation in which it flies in and stings', () => {
    const t = field(['A......W'], { W: IMP });
    expect(t.u('W')).toMatchObject({ hp: 9, sz: 0, lvl: 1 });
    t.dice([4, 2, 'Stinger'], [20, 2]).start('W');
    expect(notes(t)[0].mode).toBe('fly');
    expect(at(t, 'W')).toEqual([1, 0]);
    expect(t.u('A').hp).toBe(40 - 5);
    expect(has(t, 'A', 'poisoned')).toBe(true);
    expect(t.left).toBe(0);
  });
  it('mon.imp.stinger (9398): 1d4 + 3 piercing, and a STR Check against Poisoned [d4]', () => {
    const t = field(['AW'], { W: IMP }).dice([4, 3, 'Stinger'], [20, 2]).start('W');
    expect(t.u('A').hp).toBe(40 - 6);
    expect(t.u('A').cond.find((c) => c.c === 'poisoned')).toMatchObject({ d: 4 });
    const pass = field(['AW'], { W: IMP }).dice([4, 3, 'Stinger'], [20, 19]).start('W');
    expect(has(pass, 'A', 'poisoned')).toBe(false);
  });
  it('mon.imp.stinger (9398): no damage, no Check', () => {
    const t = field(['AW'], { W: IMP }, { A: { av: 30 } }).dice([4, 3, 'Stinger']).start('W');
    expect(checks(t)).toBe(0);
    expect(has(t, 'A', 'poisoned')).toBe(false);
  });
  it('mon.imp.small (9401): Size S', () => { expect(field(['AW'], { W: IMP }).u('W').sz).toBe(0); });
  it('mon.imp.fly (9402): 8" through the air, and not 9"', () => {
    const t = field(['A...........W'], { W: IMP }).free().start('W');
    expect(at(t, 'W')).toEqual([4, 0]);
    expect(notes(t)[0].mode).toBe('fly');
  });
  it('mon.imp.fiend (9403): Immune to Poisoned and Frightened, Resistant to fire, and no more', () => {
    const t = field(['A...W'], { W: IMP });
    expect(takes(t, 'W', 'poisoned')).toBe(false);
    expect(takes(t, 'W', 'frightened')).toBe(false);
    expect(takes(t, 'W', 'bleeding')).toBe(true);
    expect([burn(IMP, 'fire'), burn(IMP, 'ice')]).toEqual([4, 8]);
  });
  it('mon.imp.darkvision (9404): 9" in the dark, not 10"', () => { expect([darkCover(IMP, 9), darkCover(IMP, 10)]).toEqual([false, true]); });
});

describe('Skeleton Warrior', () => {
  it('mon.skeleton-warrior (9406): the profile, and one activation: 5" up and a Burial Blade', () => {
    const t = field(['A.....W'], { W: SKEL });
    expect(t.u('W')).toMatchObject({ hp: 6, sz: 1, lvl: 1 });
    t.dice([6, 4, 'Burial Blade']).start('W');
    expect(at(t, 'W')).toEqual([1, 0]);
    expect(t.u('A').hp).toBe(36);
  });
  it('mon.skeleton-warrior.burial-blade (9415): 1d6 slashing', () => {
    const t = field(['AW'], { W: SKEL }).dice([6, 5, 'Burial Blade']).start('W');
    expect(t.u('A').hp).toBe(35);
    expect(t.evs('damage')[0]).toMatchObject({ type: 'slashing' });
  });
  it('mon.skeleton-warrior.undead (9418): Immune to four conditions, and not to Prone', () => { undead(SKEL); });
  it('mon.skeleton-warrior.immune (9419): no poison damage', () => { expect([burn(SKEL, 'poison'), burn(SKEL, 'slashing')]).toEqual([0, 6]); });
  it('mon.skeleton-warrior.vulnerable (9420): double from blunt', () => { expect([burn(SKEL, 'blunt'), burn(SKEL, 'fire')]).toEqual([6, 6]); expect(burn(ARCHER, 'blunt')).toBe(11); });
});

describe('Corpsehound', () => {
  it('mon.corpsehound (9422): the profile, and one activation: it lopes in and bites or slashes with Advantage', () => {
    const t = field(['A.......W'], { W: HOUND });
    expect(t.u('W')).toMatchObject({ hp: 15, sz: 1, lvl: 2 });
    t.dice([2, 1, 'which attack'], [6, 2], [6, 5]).start('W');
    expect(at(t, 'W')).toEqual([1, 0]);
    expect(t.u('A').hp).toBe(40 - 8);
    expect(t.left).toBe(0);
  });
  it('mon.corpsehound.scimitar (9431) and mon.corpsehound.bite (9432): 1d6 + 3 slashing, and 1d4 + 2 piercing', () => {
    const a = field(['AW'], { W: HOUND }).dice([2, 1, 'which attack'], [6, 6, 'Scimitar'], [6, 1, 'Scimitar']).free().start('W');
    expect(used(a)).toHaveLength(1);
    const seen = new Set<string>();
    for (let n = 1; n <= 2; n++) {
      const t = field(['AW'], { W: HOUND }).dice([2, n, 'which attack'], [n === 1 ? 6 : 4, 3]);
      try { t.start('W'); } catch { continue; }
      const d = t.evs('damage')[0] as unknown as { type: DmgType };
      seen.add(`${used(t)[0]} ${40 - t.u('A').hp} ${d.type}`);
    }
    expect([...seen].sort()).toEqual(['Bite 5 piercing', 'Scimitar 6 slashing']);
  });
  it('mon.corpsehound.pack-tactics (9435): Advantage with another ally beside the target, and none alone', () => {
    const two = field(['WAX'], { W: HOUND, X: HOUND }).free().start('W');
    expect(dice(two)[0]).toBe(2);
    expect(dice(field(['WA..X'], { W: HOUND, X: HOUND }).free().start('W'))[0]).toBe(1);
  });
  it('mon.corpsehound.loping-gait (9436): 4" moved is enough, 3" is not', () => {
    const go = (row: string): number => dice(field([row], { W: HOUND }).free().start('W'))[0];
    expect([go('A....W'), go('A...W'), go('AW')]).toEqual([2, 1, 1]);
  });
  it('mon.corpsehound.loping-gait (9436): only their first attack of the activation', () => {
    const t = field(['A.......W'], { W: HOUND }).free().start('W');
    expect(dice(t)).toEqual([2]);
    const before = t.evs('damage.roll').length;
    t.run((g) => { g.push('attack', { u: t.id('W'), w: -1, nat: 'mon.corpsehound.bite', how: 'melee', t: [t.id('A')], free: 1 }); });
    const rolls = t.evs('damage.roll').slice(before).map((e) => (e.dice as { k: string }[]).filter((d) => d.k === 'base').length);
    expect(rolls).toEqual([1]);
  });
  it('mon.corpsehound.keen-senses (9437): nobody stays Hidden at 9"', () => { expect([spots(HOUND), spots(HOUND, 'W.........A')]).toEqual([true, false]); });
});

describe('Gnoll', () => {
  const pair = (rows: string[], a = 1): Table => field(rows, { W: GNOLL }, { A: { hp: a } });
  // RC531 9545: "they immediately Shift 3\" toward the nearest enemy above 0 HP", so the downed Hero no longer holds them (X2 gave way).
  it('mon.gnoll (9439): the profile, and one activation: past the downed Hero they Shift 3" toward the nearest enemy above 0 HP (RC531 9545)', () => {
    const t = pair(['AW...B']);
    expect(t.u('W')).toMatchObject({ hp: 16, sz: 1, lvl: 2 });
    t.dice([6, 4, 'Spear'], [2, 1, 'which way'], [20, 10, 'Injuries']).start('W');
    expect(used(t)).toEqual(['Spear']);
    // Down at 0 HP: what the Injuries Roll brings after that is the Hero's affair.
    expect(t.evs('ko')).toHaveLength(1);
    expect(at(t, 'W')[0]).toBe(4);
  });
  it('mon.gnoll.spear (9448): 1d6 + 3 piercing, Thrown 6"', () => {
    const near = field(['AW'], { W: GNOLL }).dice([6, 5, 'Spear']).start('W');
    expect(near.u('A').hp).toBe(40 - 8);
    expect(near.evs('damage')[0]).toMatchObject({ type: 'piercing' });
    expect(DATA.attacks.get('mon.gnoll.spear')).toMatchObject({ reach: 1, range: 6, thrown: true });
  });
  it('mon.gnoll.longbow (9449): Ranged 18", 1d8 + 2 piercing', () => {
    const far = field(['A.........W'], { W: { m: GNOLL, cond: { immobilized: true } } }).dice([8, 5, 'Longbow']).start('W');
    expect(far.u('A').hp).toBe(40 - 7);
    expect(DATA.attacks.get('mon.gnoll.longbow')).toMatchObject({ range: 18 });
  });
  it('mon.gnoll.rampage (9452): a Shift of no more than 3" toward the nearest visible enemy above 0 HP (RC531 9545), which provokes nothing', () => {
    const t = field(['AW.......B'], { W: GNOLL, A: { m: 'mon.goblin', side: 0, hp: 1 } }).dice([6, 4, 'Spear'], [2, 1, 'which way']).start('W');
    expect(at(t, 'W')[0]).toBe(4);
    expect(t.last.filter((e) => e.t === 'attack' && e.reflex)).toEqual([]);
  });
  it('mon.gnoll.rampage (9452): nothing when the enemy is left standing', () => {
    const t = pair(['AW...B'], 40).dice([6, 4, 'Spear']).start('W');
    expect(at(t, 'W')).toEqual([1, 0]);
  });
  it('mon.gnoll.rampage (9452): the way there avoids hazards', () => {
    let fallen = 0;
    for (let seed = 1; seed <= 8; seed++) {
      const t = field(['AWx..B', '.....'], { W: GNOLL, A: { m: 'mon.goblin', side: 0, hp: 1 } }, {}, { seed }).free().start('W');
      expect(t.u('W').hp).toBe(16);
      if (t.u('A').at === 'in') continue; // A Total Miss.
      fallen++;
      expect(at(t, 'W')[0]).toBeGreaterThan(1);
      expect(at(t, 'W')).not.toEqual([2, 0]);
    }
    expect(fallen).toBeGreaterThanOrEqual(3);
  });
  it('mon.gnoll.keen-senses (9453): nobody stays Hidden at 9"', () => { expect(spots(GNOLL)).toBe(true); });
});

describe('Giant Scorpion', () => {
  const clean = (): Table => field(['AW'], { W: SCORP });
  it('mon.giant-scorpion (9455), .multi-attack (9464), .pincers (9465), and .tail-sting (9466): the profile, and one activation: two Pincers, one Tail Sting, and Venom', () => {
    const t = field(['A.....W'], { W: SCORP });
    expect(t.u('W')).toMatchObject({ hp: 12, sz: 1, lvl: 2 });
    t.dice([6, 3, 'Pincers'], [20, 19], [6, 4, 'Pincers'], [20, 19], [6, 2, 'Tail Sting'], [20, 2]).start('W');
    expect(at(t, 'W')).toEqual([1, 0]);
    expect(used(t)).toEqual(['Pincers', 'Pincers', 'Tail Sting']);
    expect(t.u('A').hp).toBe(40 - 9);
    expect(t.evs('damage').map((e) => (e as unknown as { type: DmgType }).type)).toEqual(['blunt', 'blunt', 'piercing']);
    expect(has(t, 'A', 'poisoned')).toBe(true);
  });
  it('mon.giant-scorpion.venom (9470): a STR Check for each melee attack that damages, and none without damage', () => {
    const t = field(['AW'], { W: SCORP }, { A: { av: 30 } }).free().start('W');
    expect(checks(t)).toBe(0);
    const pass = clean().dice([6, 3, 'Pincers'], [20, 19], [6, 4, 'Pincers'], [20, 19], [6, 2, 'Tail Sting'], [20, 19]).start('W');
    expect([checks(pass), has(pass, 'A', 'poisoned')]).toEqual([3, false]);
  });
  it('mon.giant-scorpion.beast (9469): a Beast', () => { expect(clean().u('W').tags).toContain('beast'); });
  it('mon.giant-scorpion.tremorsense (9471): it goes for a Hidden enemy on the ground within 9", and not at 10"', () => {
    const go = (row: string): number => { const t = field([row], { W: SCORP }, { A: { hidden: true } }, { dark: true }).free().start('W'); return attacks(t).length + Math.abs(at(t, 'W')[0] - (row.length - 1)); };
    expect(go('A........W')).toBeGreaterThan(0);
    expect(go('A.........W')).toBe(0);
  });
});

describe('Skeleton Archer', () => {
  const still = { m: ARCHER, cond: { immobilized: true as const } };
  const go = (rows: string[], m: Record<string, string | Who> = {}): number => { const t = field(rows, { W: still, S: SKEL, ...m }).free().start('W'); return dice(t)[0]; };
  it('mon.skeleton-archer (9473): the profile, and one activation: a volley with Advantage at the Hero that the dead hold', () => {
    const t = field(['SA......W'], { S: SKEL, W: ARCHER });
    expect(t.u('W')).toMatchObject({ hp: 11, sz: 1, lvl: 2 });
    t.dice([10, 3, 'Tomb Bow'], [10, 8, 'Tomb Bow']).start('W');
    expect(t.u('A').hp).toBe(40 - 12);
    expect(t.left).toBe(0);
  });
  it('mon.skeleton-archer.tomb-bow (9482): Ranged 18", 1d10 + 4 piercing', () => {
    const t = field(['A.........W'], { W: still }).dice([10, 6, 'Tomb Bow']).start('W');
    expect(t.u('A').hp).toBe(30);
    expect(t.evs('damage')[0]).toMatchObject({ type: 'piercing' });
    expect(DATA.attacks.get('mon.skeleton-archer.tomb-bow')).toMatchObject({ range: 18 });
  });
  it('mon.skeleton-archer.undead (9485): Immune to four conditions', () => { undead(ARCHER); });
  it('mon.skeleton-archer.focused-volley (9486): within 8", and not at 9"', () => {
    expect(go(['SA.......W'])).toBe(2);
    expect(go(['SA........W'])).toBe(1);
  });
  it('mon.skeleton-archer.focused-volley (9486): Engaged by an ally who is Undead, and no other', () => {
    expect(go(['.A....W'])).toBe(1);
    expect(go(['SA....W'], { S: 'mon.gnoll' })).toBe(1);
    expect(go(['S.A...W'])).toBe(1);
  });
  it('mon.skeleton-archer.immune (9487): no poison damage', () => { expect(burn(ARCHER, 'poison')).toBe(0); });
  it('mon.skeleton-archer.vulnerable (9488): double from blunt', () => { expect([burn(ARCHER, 'blunt'), burn(ARCHER, 'fire')]).toEqual([11, 8]); });
});

describe('Mummy', () => {
  it('mon.mummy (9490), .dread-gaze (9499), and .rotting-fist (9502): the profile, and one activation: the Gaze, then on to a Cursing fist', () => {
    const t = field(['A....W'], { W: MUMMY });
    expect(t.u('W')).toMatchObject({ hp: 19, sz: 1, lvl: 3 });
    // Frightened of them, they roll the Check against the Curse with Disadvantage.
    t.dice([6, 4, 'AI Step 1'], [20, 2], [8, 5, 'Rotting Fist'], [20, 2], [20, 3]).start('W');
    expect(has(t, 'A', 'frightened')).toBe(true);
    expect(at(t, 'W')).toEqual([1, 0]);
    expect(t.u('A').hp).toBe(40 - 6);
    expect(has(t, 'A', 'cursed')).toBe(true);
    expect(t.left).toBe(0);
  });
  it('mon.mummy.dread-gaze (9499): not on a 3, not beyond 6", and not while Engaged', () => {
    const low = field(['A....W'], { W: MUMMY }).dice([6, 3, 'AI Step 1'], [8, 2, 'Rotting Fist'], [20, 19]).start('W');
    expect([checks(low), has(low, 'A', 'frightened')]).toEqual([1, false]);
    const far = field(['A......W'], { W: { m: MUMMY, cond: { immobilized: true } } }).free().start('W');
    expect(checks(far)).toBe(0);
    const held = field(['AW..B'], { W: MUMMY }).free().start('W');
    expect(has(held, 'B', 'frightened')).toBe(false);
    expect(notes(held).some((n) => String((n as unknown as { step?: string }).step ?? '').includes('dread-gaze'))).toBe(false);
  });
  it('mon.mummy.dread-gaze (9499): only the nearest visible enemy, and a passed SPI Check', () => {
    const t = field(['B.....W...A'], { W: { m: MUMMY, cond: { immobilized: true } } }).dice([6, 6, 'AI Step 1'], [20, 2]).start('W');
    expect([has(t, 'A', 'frightened'), has(t, 'B', 'frightened')]).toEqual([true, false]);
    const pass = field(['A....W'], { W: { m: MUMMY, cond: { immobilized: true } } }).dice([6, 4, 'AI Step 1'], [20, 19]).start('W');
    expect(has(pass, 'A', 'frightened')).toBe(false);
  });
  it('mon.mummy.rotting-fist (9502): 1d8 + 1 blunt, no Check without damage, and no Curse on a pass', () => {
    const t = field(['AW'], { W: MUMMY }).dice([8, 7, 'Rotting Fist'], [20, 19]).start('W');
    expect([40 - t.u('A').hp, has(t, 'A', 'cursed')]).toEqual([8, false]);
    expect(t.evs('damage')[0]).toMatchObject({ type: 'blunt' });
    expect(checks(field(['AW'], { W: MUMMY }, { A: { av: 30 } }).free().start('W'))).toBe(0);
  });
  it('mon.mummy.undead (9505): Immune to four conditions', () => { undead(MUMMY); });
  it('mon.mummy.immune (9506) and mon.mummy.vulnerable (9507): no poison, and double from fire', () => { expect([burn(MUMMY, 'poison'), burn(MUMMY, 'fire'), burn(MUMMY, 'blunt')]).toEqual([0, 16, 8]); });
  it('mon.mummy.darkvision (9508): 9" in the dark, not 10"', () => { expect([darkCover(MUMMY, 9), darkCover(MUMMY, 10)]).toEqual([false, true]); });
});

describe('Skeletal Beast', () => {
  it('mon.skeletal-beast (9510), .run-down (9519), and .bone-jaws (9523): the profile, and one activation: a straight run, Charge, and one Bone Jaws with Advantage', () => {
    const t = field(['A.......W'], { W: BEAST });
    expect(t.u('W')).toMatchObject({ hp: 25, sz: 1, lvl: 4 });
    t.dice([10, 3], [10, 7], [6, 5]).start('W');
    expect(at(t, 'W')).toEqual([1, 0]);
    expect(used(t)).toEqual(['Bone Jaws']);
    expect(t.u('A').hp).toBe(40 - 12);
    expect(t.left).toBe(0);
  });
  it('mon.skeletal-beast.run-down (9519): full Speed, no attack when it ends short, and the activation ends', () => {
    const t = field(['A...........W'], { W: BEAST }).start('W');
    expect(at(t, 'W')).toEqual([4, 0]);
    expect(used(t)).toEqual([]);
  });
  it('mon.skeletal-beast.charge (9528): 1d6 from 4" of straight running, and not from 3"', () => {
    const far = field(['A....W'], { W: BEAST }).free().start('W'), near = field(['A...W'], { W: BEAST }).free().start('W');
    const extra = (t: Table): number => dice(t, 'bonus')[0] + dice(t, 'rule')[0];
    expect(extra(far)).toBeGreaterThan(extra(near));
    expect(extra(near)).toBe(0);
    expect(dice(near)[0]).toBe(2);
  });
  it('mon.skeletal-beast.multi-attack (9522) and .raking-claws (9524): beside their enemy it is one Bone Jaws and one Raking Claws, without Advantage', () => {
    const t = field(['AW'], { W: BEAST }).dice([10, 4, 'Bone Jaws'], [6, 5, 'Raking Claws']).start('W');
    expect(used(t)).toEqual(['Bone Jaws', 'Raking Claws']);
    expect(t.u('A').hp).toBe(40 - 9);
    expect(t.evs('damage').map((e) => (e as unknown as { type: DmgType }).type)).toEqual(['piercing', 'slashing']);
  });
  it('mon.skeletal-beast.undead (9527): Immune to four conditions', () => { undead(BEAST); });
  it('mon.skeletal-beast.immune (9529) and .vulnerable (9530): no poison, and double from blunt', () => { expect([burn(BEAST, 'poison'), burn(BEAST, 'blunt'), burn(BEAST, 'fire')]).toEqual([0, 16, 8]); });
});

describe('Wind Elemental', () => {
  it('mon.wind-elemental (9532), .multi-attack (9541), .gust-slam (9542), and .buffet (9546): the profile, and one activation: two Gust Slams, and a Hero blown 2"', () => {
    const t = field(['...A.....WW', '.........WW'], { W: WIND });
    expect(t.u('W')).toMatchObject({ hp: 25, sz: 2, lvl: 4 });
    t.dice([6, 3, 'Gust Slam'], [20, 19], [6, 4, 'Gust Slam'], [20, 2]).start('W');
    expect(used(t)).toEqual(['Gust Slam', 'Gust Slam']);
    expect(t.u('A').hp).toBe(40 - 9);
    expect(at(t, 'A')).toEqual([1, 0]);
    expect(t.left).toBe(0);
  });
  it('mon.wind-elemental.buffet (9546): no Check without damage', () => {
    const t = field(['AWW', '.WW'], { W: WIND }, { A: { av: 30 } }).free().start('W');
    expect(checks(t)).toBe(0);
    expect(at(t, 'A')).toEqual([0, 0]);
  });
  it('mon.wind-elemental.fly (9545): 10" through the air, where 6" on foot would not do, and not 11"', () => {
    const t = field(['A..........WW', '...........WW'], { W: WIND }).free().start('W');
    expect(at(t, 'W')[0]).toBe(1);
    expect(notes(t)[0].mode).toBe('fly');
    const short = field(['A...........WW', '............WW'], { W: WIND }).free().start('W');
    expect(used(short)).toEqual([]);
  });
  it('mon.wind-elemental.resistant (9547): half from a mundane weapon, and all from a magical one', () => {
    const go = (qual?: string[]): number => { const t = field(['AWW', '.WW'], { W: WIND }, { A: armed('wpn.longsword', qual) }).free(); t.start('A').dice([20, 15], [8, 8], [8, 3]).free(); t.act('attack:0', 'W'); return 25 - t.u('W').hp; };
    const plainHit = go(), magic = go(['qual.w.enchanted-1']);
    expect(plainHit).toBeLessThan(magic);
  });
  it('mon.wind-elemental.immune (9548): no poison damage, and neither Bleeding, Sleeping, nor Poisoned', () => {
    const t = field(['A...WW'], { W: WIND });
    for (const c of ['bleeding', 'sleeping', 'poisoned'] as CondName[]) expect(takes(t, 'W', c)).toBe(false);
    expect(takes(t, 'W', 'prone')).toBe(true);
    expect([burn(WIND, 'poison'), burn(WIND, 'fire')]).toEqual([0, 8]);
  });
});
