// An independent check of the bestiary from the Imp (9389) to the Wind Elemental (9548).
import { beforeAll, describe, expect, it } from 'vitest';
import { openSrc } from '../../src/engine/flow.ts';
import { view } from '../../src/engine/space.ts';
import type { CondName, DmgType } from '../../src/engine/types.ts';
import { addCond } from '../../src/engine/unit.ts';
import { DATA, ready, table, type Table, type TableOpts, type Who } from '../kit.ts';

beforeAll(async () => { await ready('monsters-10'); });

const IMP = 'mon.imp', SKEL = 'mon.skeleton-warrior', HOUND = 'mon.corpsehound', GNOLL = 'mon.gnoll', SCORP = 'mon.giant-scorpion';
const ARCHER = 'mon.skeleton-archer', MUMMY = 'mon.mummy', BEAST = 'mon.skeletal-beast', WIND = 'mon.wind-elemental';
const hero = (x: Partial<Who> = {}): Who => ({ plain: [0, 0, 0, 0], hp: 40, ...x });
const field = (rows: string[], who: Record<string, Who>, o: Partial<TableOpts> = {}): Table => {
  const all: Record<string, Who> = {};
  for (const ch of new Set(rows.join('').replace(/[^A-Z]/g, ''))) all[ch] = who[ch] ?? hero();
  return table({ rows, who: all, ...o });
};
const rooted = (m: string): Who => ({ m, cond: { immobilized: true } });
const has = (t: Table, who: string, c: CondName): boolean => t.u(who).cond.some((x) => x.c === c);
const at = (t: Table, who: string): [number, number] => { const u = t.u(who); return [u.sq % t.s.map.w, Math.floor(u.sq / t.s.map.w)]; };
/** The letter of a combatant on the board. */
const letter = (t: Table, u: number): string => ['A', 'B', 'C', 'S', 'W', 'X'].find((l) => { try { return t.id(l) === u; } catch { return false; } }) ?? '?';
const hits = (t: Table, reflex = false): string[] => t.evs('attack').filter((e) => !!e.reflex === reflex).map((e) => `${e.name}>${(e.tg as number[]).map((x) => letter(t, x)).join()}`);
/** How many base dice each damage roll had. */
const base = (t: Table): number[] => t.evs('damage.roll').map((e) => (e.dice as { k: string }[]).filter((d) => d.k === 'base').length);
const checks = (t: Table): number => t.evs('check').length;
const takes = (t: Table, who: string, c: CondName): boolean => { t.run((g) => { addCond(g, g.s.units[t.id(who)], c, c === 'poisoned' ? { d: 4 } : {}); }); return has(t, who, c); };
/** What is lost to n damage of a type, before AV if `av`. */
const harm = (m: string, n: number, type: DmgType, av?: number): number => {
  const t = field(['A.....W'], { W: { m, ...(av === undefined ? {} : { av }) } }), was = t.u('W').hp;
  t.run((g) => { const src = openSrc(g, { k: 'hazard', by: -1, ent: 'test', name: 'Test', types: [type], tg: [t.id('W')], aff: [t.id('W')] }); g.push('harm', { u: -1, sid: src.id, tg: [t.id('W')], base: [], flat: [{ n, type }], plain: true, noAv: av === undefined }); });
  return was - t.u('W').hp;
};
/** An enemy who falls without an Injuries Roll. */
const doomed: Who = { m: SKEL, side: 0, hp: 1 };
/** An attack of a Monster outside every activation. */
const blow = (t: Table, who: string, nat: string, to: string): Table => t.run((g) => { g.push('attack', { u: t.id(who), w: -1, nat, how: 'melee', t: [t.id(to)], free: 1 }); });

describe('statistics, copied from the book by hand', () => {
  it('the stat line of each Monster (9391, 9410, 9426, 9443, 9459, 9477, 9494, 9514, 9536)', () => {
    const line = (m: string): number[] => { const u = field(['A...WW', '....WW'].slice(0, m === WIND ? 2 : 1).map((r) => (m === WIND ? r : r.replace('WW', 'W'))), { W: { m } }).u('W'), a = DATA.actors.get(m) as unknown as { cv?: number; spd?: number; av?: number }; return [u.hp, a.av ?? -1, a.spd ?? -1, u.lvl, a.cv ?? -1, u.sz]; };
    expect([IMP, SKEL, HOUND, GNOLL, SCORP, ARCHER, MUMMY, BEAST, WIND].map(line)).toEqual([
      [9, 0, 4, 1, 1, 0], [6, 0, 5, 1, 1, 1], [15, 1, 7, 2, 3, 1], [16, 1, 6, 2, 3, 1], [12, 1, 6, 2, 3, 1], [11, 0, 5, 2, 3, 1], [19, 1, 4, 3, 8, 1], [25, 1, 8, 4, 11, 1], [25, 1, 6, 4, 11, 2],
    ]);
  });
});

describe('Imp', () => {
  it('mon.imp.stinger (9398): an Undead target takes the damage and no Poisoned', () => {
    const t = field(['SW'], { S: { m: MUMMY, side: 0, av: 0 }, W: { m: IMP } }).dice([4, 2, 'Stinger']).start('W');
    expect(19 - t.u('S').hp).toBe(5);
    expect(has(t, 'S', 'poisoned')).toBe(false);
  });
  it('mon.imp.fly (9402): Difficult Terrain costs nothing in the air', () => {
    const t = field(['AdddddddW'], { W: { m: IMP } }).free().start('W');
    expect(at(t, 'W')).toEqual([1, 0]);
    expect(hits(t)).toEqual(['Stinger>A']);
  });
  it('mon.imp.fiend (9403): half of 5 fire is 2, and half of 1 is 0', () => { expect([harm(IMP, 5, 'fire'), harm(IMP, 1, 'fire')]).toEqual([2, 0]); });
  it('mon.imp.darkvision (9404) and mon.mummy.darkvision (9508): a Skeleton Warrior has none at the same 9"', () => {
    const cover = (m: string): boolean => { const t = field(['W........A'], { W: { m } }, { dark: true }); return view(t.s, t.u('W'), t.u('A')).cover; };
    expect([IMP, MUMMY, SKEL].map(cover)).toEqual([false, false, true]);
  });
});

describe('Skeleton Warrior', () => {
  it('mon.skeleton-warrior.vulnerable (9420), mon.skeleton-archer.vulnerable (9488), and mon.skeletal-beast.vulnerable (9530): doubled after the AV (7775)', () => {
    expect([harm(SKEL, 4, 'blunt', 2), harm(ARCHER, 5, 'blunt', 2), harm(BEAST, 5, 'blunt', 2)]).toEqual([4, 6, 6]);
  });
  it('mon.mummy.vulnerable (9507): fire is doubled, and no AV stands against it', () => { expect(harm(MUMMY, 5, 'fire', 2)).toBe(10); });
  it('mon.skeleton-warrior.burial-blade (9415): the diagonal neighbour is adjacent, and there is one attack', () => {
    const t = field(['A.', '.W'], { W: { m: SKEL } }).dice([6, 3, 'Burial Blade']).start('W');
    expect([at(t, 'W'), t.u('A').hp, hits(t)]).toEqual([[1, 1], 37, ['Burial Blade>A']]);
  });
});

describe('Corpsehound', () => {
  it('mon.corpsehound.loping-gait (9436) with mon.corpsehound.pack-tactics (9435): two causes are still one Advantage', () => {
    const t = field(['XA......W'], { W: { m: HOUND }, X: { m: HOUND } }).free().start('W');
    expect(base(t)).toEqual([2]);
  });
  it('mon.corpsehound.loping-gait (9436): the way need not be straight', () => {
    // Four squares across and two down to the nearest place beside them: no single straight line.
    const t = field(['A.....', '......', '......', '.....W'], { W: { m: HOUND } }).free().start('W');
    expect(hits(t)).toHaveLength(1);
    expect(base(t)).toEqual([2]);
  });
  it('mon.corpsehound.loping-gait (9436): an attack after that activation has none, and the next activation asks again', () => {
    const t = field(['A......W...'], { W: { m: HOUND } }).free().start('W');
    expect(base(t)).toEqual([2]);
    t.end().start('A');
    const n = base(t).length;
    t.set((s) => { s.units[t.id('A')].hp = 40; });
    blow(t, 'W', 'mon.corpsehound.bite', 'A');
    expect(base(t).slice(n)).toEqual([1]);
    t.end().round();
    const m = base(t).length;
    t.start('W');
    expect(base(t).slice(m)).toEqual([1]);
    t.end().round().set((s) => { s.units[t.id('W')].sq = t.sq(8, 0); });
    const k = base(t).length;
    t.start('W');
    expect(base(t).slice(k)).toEqual([2]);
  });
  it('mon.corpsehound.keen-senses (9437) and mon.gnoll.keen-senses (9453): only in their LOS, and not at 10"', () => {
    const hides = (m: string, row: string): boolean => takes(field([row], { W: { m } }), 'A', 'hidden');
    for (const m of [HOUND, GNOLL]) expect([hides(m, 'W........A'), hides(m, 'W...#....A'), hides(m, 'W.........A')]).toEqual([false, true, true]);
  });
});

describe('Gnoll', () => {
  it('mon.gnoll.rampage (9452): an attack outside their activation that drops the enemy brings it too, at once', () => {
    const t = blow(field(['SW......B'], { S: doomed, W: { m: GNOLL } }).dice([6, 4, 'Spear']), 'W', 'mon.gnoll.spear', 'S');
    expect(at(t, 'W')).toEqual([4, 0]);
  });
  it('mon.gnoll.rampage (9452): toward the nearer of two, whatever their HP, and an Immobilized Gnoll stays', () => {
    const go = (w: Who): number => at(blow(field(['C....WS......B'], { S: doomed, B: hero({ hp: 5 }), W: w }).dice([6, 4, 'Spear']), 'W', 'mon.gnoll.spear', 'S'), 'W')[0];
    expect(go({ m: GNOLL })).toBe(2);
    expect(go(rooted(GNOLL))).toBe(5);
  });
  it('mon.gnoll.rampage (9452): with nobody left there is no Shift, and beside another enemy they stay', () => {
    expect(at(blow(field(['SW.......'], { S: doomed, W: { m: GNOLL } }).dice([6, 4, 'Spear']), 'W', 'mon.gnoll.spear', 'S'), 'W')).toEqual([1, 0]);
    expect(at(blow(field(['SWB......'], { S: doomed, W: { m: GNOLL } }).dice([6, 4, 'Spear']), 'W', 'mon.gnoll.spear', 'S'), 'W')).toEqual([1, 0]);
  });
  it('mon.gnoll.spear (9448) and mon.gnoll.longbow (9449): rooted at 6" either may fly, beyond only the bow, to its 18", and at 19" they perceive nobody (RC532 7749)', () => {
    const go = (gap: number, seed: number): string => { const t = field([`A${'.'.repeat(gap - 1)}W`], { W: rooted(GNOLL) }, { seed }).free().start('W'); return hits(t)[0] ?? 'none'; };
    const seen = (gap: number): string[] => [...new Set([1, 2, 3, 4, 5, 6, 7, 8].map((s) => go(gap, s)))].sort();
    expect([6, 7, 13, 18, 19].map(seen)).toEqual([['Longbow>A', 'Spear>A'], ['Longbow>A'], ['Longbow>A'], ['Longbow>A'], ['none']]);
  });
});

describe('Giant Scorpion', () => {
  it('mon.giant-scorpion.multi-attack (9464): the rest of the sequence goes on to the next Engaged enemy', () => {
    const t = field(['SWB'], { S: doomed, W: { m: SCORP } }).dice([6, 4, 'Pincers'], [6, 4, 'Pincers'], [20, 19], [6, 4, 'Tail Sting'], [20, 19]).start('W');
    expect(hits(t)).toEqual(['Pincers>S', 'Pincers>B', 'Tail Sting>B']);
  });
  it('mon.giant-scorpion.venom (9470): an attack outside their activation is venomous too, and Poisoned is [d4]', () => {
    const t = blow(field(['AW'], { W: { m: SCORP } }).dice([6, 4, 'Pincers'], [20, 2]), 'W', 'mon.giant-scorpion.pincers', 'A');
    expect(t.u('A').cond.find((c) => c.c === 'poisoned')).toMatchObject({ d: 4 });
  });
  it('mon.giant-scorpion.tremorsense (9471): Blocking Terrain does not stop the sense, and a Skeleton Warrior has none', () => {
    const go = (m: string): number => { const t = field(['A.#..W', '......'], { A: hero({ hidden: true }), W: { m } }, { dark: true }).free().start('W'); return hits(t).length; };
    expect(go(SCORP)).toBe(3);
    expect(go(SKEL)).toBe(0);
  });
});

describe('Skeleton Archer', () => {
  const volley = (rows: string[], s: Who = { m: SKEL }, a: Who = hero()): number => base(field(rows, { W: rooted(ARCHER), S: s, A: a }).free().start('W'))[0];
  it('mon.skeleton-archer.focused-volley (9486): Reach does not make an enemy Engaged (1173)', () => {
    expect(volley(['S.A...W'], { m: 'mon.undead-sentinel' })).toBe(1);
    expect(volley(['.SA...W'], { m: 'mon.undead-sentinel' })).toBe(2);
  });
  it('mon.skeleton-archer.focused-volley (9486): diagonally adjacent is Engaged, another Archer will do, and two of the dead bring one Advantage', () => {
    expect(volley(['.A....W', 'S......'])).toBe(2);
    expect(volley(['SA....W'], { m: ARCHER })).toBe(2);
    const t = field(['SA....W', 'X......'], { W: rooted(ARCHER), S: { m: SKEL }, X: { m: SKEL } }).free().start('W');
    expect(base(t)[0]).toBe(2);
  });
  it('mon.skeleton-archer.focused-volley (9486): an Undead who fights for the other side does not count, nor the Archer beside the target', () => {
    expect(volley(['SA....W'], { m: SKEL, side: 0, hp: 6 })).toBe(1);
    expect(volley(['AW'])).toBe(1);
  });
  // The second auditor's tests of the corrected Focused Volley.
  const shot = (t: Table, to = 'A'): number => base(t.run((g) => { g.push('attack', { u: t.id('W'), w: -1, nat: 'mon.skeleton-archer.tomb-bow', how: 'ranged', t: [t.id(to)], free: 1 }); }))[0];
  it('mon.skeleton-archer.focused-volley (9486): adjacent up to 1" of height, and not at 2" (469, 961)', () => {
    const go = (z: number): number => { const t = field(['SA....W'], { W: rooted(ARCHER), S: { m: SKEL } }); t.set((s) => { s.units[t.id('S')].z = z; }); return shot(t.free()); };
    expect([go(0), go(1), go(2)]).toEqual([2, 2, 1]);
  });
  it('mon.skeleton-archer.focused-volley (9486): a Large Undead engages from the edge of their space, and not from 1" beyond it', () => {
    const go = (rows: string[]): number => shot(field(rows, { W: rooted(ARCHER), S: { m: 'mon.giant-skeleton' } }).free());
    expect([go(['SS.....', 'SS.....', '..A...W']), go(['SS.....', 'SS.....', '...A..W'])]).toEqual([2, 1]);
  });
  it('mon.skeleton-archer.focused-volley (9486): 8" to the nearest part of a Large target', () => {
    const go = (rows: string[]): number => shot(field(rows, { W: rooted(ARCHER), S: { m: SKEL }, A: { m: WIND, side: 0 } }).free());
    expect([go(['SAA.......W', '.AA........']), go(['SAA........W', '.AA.........'])]).toEqual([2, 1]);
  });
  it('mon.skeleton-archer.focused-volley (9486): it is this attack\'s, in any activation, and only the engaged target\'s', () => {
    const t = field(['SA....W', '.......', '...B...'], { W: rooted(ARCHER), S: { m: SKEL }, B: hero() }).free();
    expect(shot(t, 'B')).toBe(1);
    expect(shot(field(['SA....W'], { W: rooted(ARCHER), S: { m: SKEL } }).free())).toBe(2);
  });
  it('mon.skeleton-archer.focused-volley (9486): nobody Knocked Out is Engaged (1475), and Disadvantage cancels it (543)', () => {
    // Knocked Out is Prone too (18147), and from more than 2" away a Prone target gives Disadvantage (18231): nothing cancels it here, and the lower die, 3, counts.
    const down = field(['SA....W'], { W: rooted(ARCHER), S: { m: SKEL }, A: hero({ hp: 0, cond: { knockedOut: true, prone: true } }) }).dice([10, 3, 'Tomb Bow'], [10, 8, 'Tomb Bow']);
    expect([shot(down), down.evs('damage.roll')[0].total]).toEqual([2, 7]);
    // Kept from being Prone, they give neither.
    const upright = field(['SA....W'], { W: rooted(ARCHER), S: { m: SKEL }, A: hero({ hp: 0, cond: { knockedOut: true } }) }).free();
    expect(shot(upright)).toBe(1);
    // Prone and still above 0 HP, they are Engaged, and the two cancel.
    expect(shot(field(['SA....W'], { W: rooted(ARCHER), S: { m: SKEL }, A: hero({ cond: { prone: true } }) }).free())).toBe(1);
    expect(shot(field(['SA....W'], { W: { m: ARCHER, cond: { weakened: true } }, S: { m: SKEL } }).free())).toBe(1);
  });
  it('mon.skeleton-archer.focused-volley (9486): the higher of the two base dice counts, and the Undead need not be awake', () => {
    const t = field(['SA....W'], { W: rooted(ARCHER), S: { m: SKEL, asleep: true, group: 2 } }).dice([10, 3, 'Tomb Bow'], [10, 8, 'Tomb Bow']);
    expect(shot(t)).toBe(2);
    expect([40 - t.u('A').hp, t.left]).toEqual([12, 0]);
  });
  it('mon.skeleton-archer.tomb-bow (9482): they shoot as far as the bow, and beyond it perceive nobody (RC532 7749)', () => {
    const go = (gap: number): number => hits(field([`A${'.'.repeat(gap - 1)}W`], { W: rooted(ARCHER) }).free().start('W')).length;
    expect([go(12), go(18), go(19)]).toEqual([1, 1, 0]);
  });
});

describe('Mummy', () => {
  it('mon.mummy.dread-gaze (9499): 6" is within, and then they go on, 4" and no farther', () => {
    const t = field(['A.....W'], { W: { m: MUMMY } }).dice([6, 4, 'AI Step 1'], [20, 2]).start('W');
    expect([has(t, 'A', 'frightened'), at(t, 'W')[0], hits(t).length]).toEqual([true, 2, 0]);
  });
  it('mon.mummy.dread-gaze (9499): the nearest whom they see, not one behind a wall, and never two', () => {
    const t = field(['A#W....B.C'], { W: rooted(MUMMY) }).dice([6, 5, 'AI Step 1'], [20, 2]).start('W');
    expect(['A', 'B', 'C'].map((x) => has(t, x, 'frightened'))).toEqual([false, true, false]);
  });
  it('mon.mummy.dread-gaze (9499): equally near, the one with the lowest current HP (7686)', () => {
    const t = field(['A...W...B'], { A: hero({ hp: 30 }), B: hero({ hp: 10 }), W: rooted(MUMMY) }).dice([6, 5, 'AI Step 1'], [20, 2]).start('W');
    expect(['A', 'B'].map((x) => has(t, x, 'frightened'))).toEqual([false, true]);
  });
  it('mon.mummy.rotting-fist (9502): it Curses outside their activation too', () => {
    const t = blow(field(['AW'], { W: { m: MUMMY } }).dice([8, 5, 'Rotting Fist'], [20, 2]), 'W', 'mon.mummy.rotting-fist', 'A');
    expect([40 - t.u('A').hp, has(t, 'A', 'cursed')]).toEqual([6, true]);
  });
});

describe('Skeletal Beast', () => {
  it('mon.skeletal-beast.run-down (9519): at the nearest enemy, not at the weakest', () => {
    const t = field(['A.....W........B'], { A: hero({ hp: 40 }), B: hero({ hp: 5 }), W: { m: BEAST } }).free().start('W');
    expect(at(t, 'W')).toEqual([1, 0]);
    expect(hits(t)).toEqual(['Bone Jaws>A']);
    expect(base(t)).toEqual([2]);
  });
  it('mon.skeletal-beast.charge (9528): the extra die is piercing, that of the Bone Jaws, and a run of 3" has none', () => {
    // 2 and 6 with Advantage are 6, and the Charge brings 4.
    const t = field(['A....W'], { W: { m: BEAST } }).dice([10, 2], [10, 6], [6, 4]).start('W');
    expect([40 - t.u('A').hp, t.left]).toEqual([10, 0]);
    expect(new Set(t.evs('damage').map((e) => e.type))).toEqual(new Set(['piercing']));
    const near = field(['A...W'], { W: { m: BEAST } }).dice([10, 2], [10, 6]).start('W');
    expect(40 - near.u('A').hp).toBe(6);
  });
  it('mon.skeletal-beast.multi-attack (9522): the Jaws drop one, and the Claws go to the other', () => {
    const t = field(['SWB'], { S: doomed, W: { m: BEAST } }).dice([10, 4, 'Bone Jaws'], [6, 3, 'Raking Claws']).start('W');
    expect(hits(t)).toEqual(['Bone Jaws>S', 'Raking Claws>B']);
  });
});

describe('Wind Elemental', () => {
  it('mon.wind-elemental.buffet (9546) and .multi-attack (9541): the first blows them out of reach, and the second goes to another, or to nobody (7749)', () => {
    const two = field(['...AWWB', '....WW.'], { A: hero({ hp: 20 }), W: { m: WIND } }).dice([6, 3, 'Gust Slam'], [20, 2], [6, 3, 'Gust Slam'], [20, 19]).start('W');
    expect([hits(two), at(two, 'A')]).toEqual([['Gust Slam>A', 'Gust Slam>B'], [1, 0]]);
    const one = field(['...AWW', '....WW'], { W: { m: WIND } }).dice([6, 3, 'Gust Slam'], [20, 2]).start('W');
    expect([hits(one), at(one, 'A'), one.left]).toEqual([['Gust Slam>A'], [1, 0], 0]);
  });
  it('mon.wind-elemental.buffet (9546): an attack outside their activation buffets too', () => {
    const t = blow(field(['...AWW', '....WW'], { W: { m: WIND } }).dice([6, 3, 'Gust Slam'], [20, 2]), 'W', 'mon.wind-elemental.gust-slam', 'A');
    expect([40 - t.u('A').hp, at(t, 'A')]).toEqual([4, [1, 0]]);
  });
  it('mon.wind-elemental.resistant (9547): halved after the AV and rounded down, all from a magical weapon, and all from what is no attack', () => {
    const go = (qual: string[], r: number): number => {
      const t = field(['AWW', '.WW'], { W: { m: WIND }, A: hero({ ap: 3, plain: [3, 0, 0, 0], rec: { items: [{ e: 'wpn.longsword', q: 1, qual }] } }) });
      t.start('A').dice([10, r]).act('attack:0', 'W');
      return 25 - t.u('W').hp;
    };
    // 5 + 3 less AV 1 is 7, and half of it 3. The enchanted one: 5 + 3 + 1 less AV 1 is 8.
    expect([go([], 5), go(['qual.w.enchanted-1'], 5)]).toEqual([3, 8]);
    expect([harm(WIND, 9, 'slashing'), harm(WIND, 9, 'fire')]).toEqual([9, 9]);
  });
  it('mon.wind-elemental.resistant (9547): every attack that is not magical, that of a Wild Shape Form included (R-47)', () => {
    const t = field(['AWW', '.WW'], { A: { hero: 'hero.basic.mossgrave' }, W: { m: WIND } });
    t.start('A').act('ability:tal.druid.wild-shape#act.wolf').dice([6, 3]).act('nat:tal.druid.wild-shape.wolf.bite', 'W');
    // 3 + 4 less AV 1 is 6, and half of it 3.
    expect(25 - t.u('W').hp).toBe(3);
  });
  it('mon.wind-elemental.fly (9545): Large, over Difficult Terrain and a hazard, unharmed', () => {
    const t = field(['A.dddxxddWW', '..dddxxddWW'], { W: { m: WIND } }).free().start('W');
    expect([at(t, 'W')[0], t.u('W').hp]).toEqual([1, 25]);
  });
});

describe('shared lines', () => {
  it('mon.skeleton-warrior.undead, mon.skeleton-archer.undead, mon.mummy.undead, and mon.skeletal-beast.undead (9418, 9485, 9505, 9527): the four conditions and no fifth, where a Gnoll takes them all', () => {
    const four: CondName[] = ['poisoned', 'bleeding', 'frightened', 'sleeping'];
    const go = (m: string, c: CondName): boolean => takes(field(['A...W'], { W: { m } }), 'W', c);
    for (const m of [SKEL, ARCHER, MUMMY, BEAST]) expect([...four, 'slowed' as const].map((c) => go(m, c))).toEqual([false, false, false, false, true]);
    expect(four.map((c) => go(GNOLL, c))).toEqual([true, true, true, true]);
  });
  it('mon.skeleton-warrior.immune, mon.skeleton-archer.immune, mon.mummy.immune, mon.skeletal-beast.immune, and mon.wind-elemental.immune (9419, 9487, 9506, 9529, 9548): of a blow of two types only the poison is lost', () => {
    for (const m of [SKEL, ARCHER, MUMMY, BEAST, WIND]) {
      const t = field(['A...WW', '....WW'].slice(0, m === WIND ? 2 : 1).map((r) => (m === WIND ? r : r.replace('WW', 'W'))), { W: { m } }), was = t.u('W').hp;
      t.run((g) => { const src = openSrc(g, { k: 'hazard', by: -1, ent: 'test', name: 'Test', types: ['poison', 'slashing'], tg: [t.id('W')], aff: [t.id('W')] }); g.push('harm', { u: -1, sid: src.id, tg: [t.id('W')], base: [], flat: [{ n: 9, type: 'poison' }, { n: 4, type: 'slashing' }], plain: true, noAv: true }); });
      expect(was - t.u('W').hp).toBe(4);
    }
  });
  it('mon.wind-elemental.immune (9548): no Undead, so Frightened and Slowed take hold', () => {
    const t = field(['A...WW', '....WW'], { W: { m: WIND } });
    expect((['bleeding', 'sleeping', 'poisoned', 'frightened', 'slowed'] as CondName[]).map((c) => takes(t, 'W', c))).toEqual([false, false, false, true, true]);
  });
  it('mon.giant-scorpion.beast (9469): a Beast and living, and the Skeletal Beast is no Beast but Undead', () => {
    const tags = (m: string): string[] => field(['A...W'], { W: { m } }).u('W').tags;
    expect([tags(SCORP).includes('beast'), tags(SCORP).includes('living'), tags(BEAST).includes('beast'), tags(BEAST).includes('undead')]).toEqual([true, true, false, true]);
  });
  it('mon.corpsehound.scimitar, mon.corpsehound.bite, mon.giant-scorpion.pincers, mon.giant-scorpion.tail-sting, mon.skeletal-beast.bone-jaws, mon.skeletal-beast.raking-claws, and mon.wind-elemental.gust-slam (9431, 9432, 9465, 9466, 9523, 9524, 9542): the printed die, bonus, and type, less an AV of 2', () => {
    const go = (m: string, nat: string, d: number, r: number): [number, unknown] => {
      const rows = m === WIND ? ['...AWW', '....WW'] : ['...AW.'];
      const t = blow(field(rows, { A: hero({ av: 2 }), W: { m } }).dice([d, r], ...(m === SCORP || m === WIND ? [[20, 19] as [number, number]] : [])), 'W', `${m}.${nat}`, 'A');
      expect(t.left).toBe(0);
      return [40 - t.u('A').hp, t.evs('damage')[0].type];
    };
    expect(go(HOUND, 'scimitar', 6, 4)).toEqual([5, 'slashing']);
    expect(go(HOUND, 'bite', 4, 3)).toEqual([3, 'piercing']);
    expect(go(SCORP, 'pincers', 6, 5)).toEqual([3, 'blunt']);
    expect(go(SCORP, 'tail-sting', 6, 5)).toEqual([3, 'piercing']);
    expect(go(BEAST, 'bone-jaws', 10, 7)).toEqual([5, 'piercing']);
    expect(go(BEAST, 'raking-claws', 6, 4)).toEqual([2, 'slashing']);
    expect(go(WIND, 'gust-slam', 6, 3)).toEqual([2, 'blunt']);
  });
});
