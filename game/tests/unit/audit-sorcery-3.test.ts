import { beforeAll, describe, expect, it } from 'vitest';
import { C, ready, table, type Table, type TableOpts, type Who } from '../kit.ts';
import { flag } from '../../src/engine/query.ts';

const FULL = 'fx.audit-sorcery-3.full', SKIN = 'fx.audit-sorcery-3.skin';
beforeAll(async () => {
  await ready('sorcery-3');
  C.addRule(SKIN, SKIN, { name: 'skin', mods: [{ q: 'noForced', if: "e('kind') == 'push'" }] });
  C.addRule(FULL, FULL, { name: 'full', mods: [{ q: 'nrgMax', v: 30 }] });
});
const P = 'pow.sorcery.', DART = 'pow.arcane.arcane-dart';
const mage = (p: string[], x: Partial<Who> = {}): Who => ({ plain: [0, 0, 0, 2], ap: 9, nrg: 30, hp: 20, lvl: 5, ...x, rules: [FULL, ...(x.rules ?? [])], rec: { powers: p.map((i) => (i.includes('.') ? i : P + i)), ...x.rec } });
const foe = (x: Partial<Who> = {}): Who => ({ plain: [0, 0, 0, 0], side: 1, hp: 90, ap: 3, ...x });
const pal = (x: Partial<Who> = {}): Who => foe({ side: 0, ...x });
const sword = (x: Partial<Who> = {}): Who => foe({ plain: [3, 3, 0, 0], rec: { items: [{ e: 'wpn.longsword', q: 1 }] }, ...x });
const put = (rows: string[], who: Record<string, Who>, x: Partial<TableOpts> = {}): Table => table({ rows, who, ...x }).set((s) => { for (const u of s.units) { delete u.x?.martial; if (u.kind === 'hero' && u.nrg > 0) u.nrg = 30; } });
const PASS: [number, number] = [20, 15], FAIL: [number, number] = [20, 2], CRIT: [number, number] = [20, 20];
const act = (t: Table, p: string, ...a: unknown[]): Table => t.act(`power:${P}${p}`, ...(a as never[]));
const no = (t: Table, p: string, ...a: unknown[]): string | null => t.no(`power:${P}${p}`, ...(a as never[]));
const dmg = (t: Table, w: string): number => t.u(w).hpMax - t.u(w).hp;
const at = (t: Table, w: string): [number, number] => [t.u(w).sq % t.s.map.w, Math.floor(t.u(w).sq / t.s.map.w)];
const area = (x: number, y: number) => ({ at: [x, y] as [number, number] });
const place = (t: Table, ...xy: [number, number][]): Table => t.set((s) => { xy.forEach(([x, y], i) => { s.units[i].sq = y * s.map.w + x; }); });
const open = (n: number, w = 12): string[] => Array.from({ length: n }, () => '.'.repeat(w));
const dice = (n: number, d: number, r: number): [number, number][] => Array.from({ length: n }, () => [d, r]);

describe('Warp Communion (6663)', () => {
  it('pow.sorcery.warp-communion (6666): a Power whose Casting Check fails has been cast, and gives the 1 AP, once', () => {
    const t = put(['A...B'], { A: mage(['warp-communion', DART]), B: foe() }).start('A');
    act(t.dice(PASS), 'warp-communion');
    const ap = t.u('A').ap, cost = 1; // Arcane Dart costs 1 AP.
    t.dice([20, 5]).act(`power:${DART}`, 'B');
    expect(t.u('A').ap).toBe(ap - cost + 1);
    t.dice([20, 5]).act(`power:${DART}`, 'B');
    expect(t.u('A').ap).toBe(ap - cost + 1 - cost);
  });
  it('pow.sorcery.warp-communion (6666): a Reaction Power of 2 AP costs 1, and a second Warp Communion makes nothing cheaper still', () => {
    const t = put(['A...B'], { A: mage(['warp-communion', 'pow.arcane.absolute-spellbreak']), B: mage(['soul-sunder'], { side: 1 }) }).start('A');
    act(t.dice(PASS), 'warp-communion'); act(t.dice(PASS), 'warp-communion');
    const ap = t.u('A').ap;
    t.end().start('B').say('absolute-spellbreak');
    act(t.dice(PASS), 'soul-sunder', 'A');
    expect([dmg(t, 'A'), t.u('A').ap]).toEqual([0, ap - 1 + 1]);
  });
});

describe('areas and chains', () => {
  it('pow.sorcery.catastrophe-sphere (6615) and pow.sorcery.overload-apex (6650): the 1d6 is rolled once for the whole area', () => {
    const t = put(['A...BCD'], { A: mage(['catastrophe-sphere', 'overload-apex']), B: foe(), C: foe(), D: pal() }).start('A');
    act(t.dice(PASS), 'overload-apex');
    act(t.dice(PASS, ...dice(4, 6, 2), [6, 5]), 'catastrophe-sphere', area(4, 0));
    expect([dmg(t, 'B'), dmg(t, 'C'), dmg(t, 'D'), t.left]).toEqual([15, 15, 0, 0]);
  });
  it('pow.sorcery.overload-apex (6650): no Arcane Spell gains it, and two of them are one', () => {
    const t = put(['A...B'], { A: mage(['overload-apex', 'starfire-lance', DART]), B: foe() }).start('A');
    act(t.dice(PASS), 'overload-apex'); act(t.dice(PASS), 'overload-apex');
    t.dice(PASS, [4, 3]).act(`power:${DART}`, 'B');
    const was = dmg(t, 'B');
    act(t.dice(PASS, ...dice(6, 6, 1), [6, 4]), 'starfire-lance', 'B');
    expect([dmg(t, 'B') - was, t.left]).toEqual([12, 0]);
  });
  it('pow.sorcery.storm-cascade (6621) with pow.sorcery.dominion-of-sparks (6661): each damaged target may be Pushed, an ally too', () => {
    const t = put(['A...B.......', '....C.......', '............'], { A: mage(['storm-cascade', 'dominion-of-sparks']), B: foe(), C: pal() }).start('A').say('Push 2', 'Push 2');
    act(t.dice(PASS), 'dominion-of-sparks');
    act(t.dice(PASS, ...dice(4, 6, 1), ...dice(3, 6, 1)), 'storm-cascade', 'B', ['C']);
    expect([at(t, 'B')[0], at(t, 'C')[0], dmg(t, 'B'), dmg(t, 'C')]).toEqual([6, 6, 6, 5]);
  });
  it('pow.sorcery.dominion-of-sparks (6661): lightning damage of somebody else, or that is all absorbed, Pushes nobody', () => {
    const IMM = 'fx.audit-sorcery-3.immune';
    C.addRule(IMM, IMM, { name: 'immune', mods: [{ q: 'immune', v: 'lightning' }] });
    const t = put(['A...B...C...', '...........D'], { A: mage(['storm-cascade', 'dominion-of-sparks']), B: foe({ rules: [IMM] }), C: mage(['storm-cascade'], { side: 0 }), D: foe() }).start('A').say('Push 2');
    act(t.dice(PASS), 'dominion-of-sparks');
    act(t.dice(PASS, ...dice(4, 6, 1)), 'storm-cascade', 'B');
    expect(at(t, 'B')).toEqual([4, 0]);
    t.end().start('C');
    act(t.dice(PASS, ...dice(4, 6, 1)), 'storm-cascade', 'D');
    expect([dmg(t, 'D'), at(t, 'D')]).toEqual([6, [11, 1]]);
  });
  it('pow.sorcery.infernal-rain (6627): a Critical Cast adds 1d6 for everybody', () => {
    const t = put(['A...BC'], { A: mage(['infernal-rain']), B: foe(), C: foe() }).start('A');
    act(t.dice(CRIT, ...dice(4, 6, 2)), 'infernal-rain', area(4, 0));
    expect([dmg(t, 'B'), dmg(t, 'C'), t.left]).toEqual([10, 10, 0]);
  });
  it('pow.sorcery.absolute-shatter (6633): an Ogre is Heavy (8124) and stays, as does whoever cannot be Pushed, and both are damaged', () => {
    const t = place(put(['AWB.........', ...open(11)], { A: mage(['absolute-shatter']), W: { m: 'mon.ogre', hp: 90 }, B: foe({ rules: [SKIN] }) }), [0, 0], [7, 5], [4, 5]);
    t.start('A');
    act(t.dice(PASS, ...dice(4, 8, 1)), 'absolute-shatter', area(5, 5));
    expect(dmg(t, 'B')).toBe(6);
    expect([at(t, 'W'), dmg(t, 'W')]).toEqual([[7, 5], 6]);
    expect(at(t, 'B')).toEqual([4, 5]);
  });
  it('pow.sorcery.bloodstorm (6645): Temporary HP does not add up with what the caster has', () => {
    const t = put(['A...B'], { A: mage(['bloodstorm'], { thp: 5 }), B: foe() }).start('A');
    act(t.dice(PASS, ...dice(3, 6, 1)), 'bloodstorm', area(4, 0));
    expect(t.u('A').thp).toBe(8);
    t.set((s) => { s.units[0].thp = 12; });
    act(t.dice(PASS, ...dice(3, 6, 1)), 'bloodstorm', area(4, 0));
    expect(t.u('A').thp).toBe(12);
  });
  it('pow.sorcery.gravity-collapse (6684): the caster inside is a combatant too', () => {
    const t = place(put(['AB..........', ...open(7)], { A: mage(['gravity-collapse'], { hp: 20 }), B: foe() }), [2, 3], [7, 3]).start('A');
    // Both reach the one square of the centre (R-193), and the second runs into the first: 1d6 more.
    act(t.dice(PASS, ...dice(3, 6, 2), [6, 4]), 'gravity-collapse', area(4, 3));
    expect([dmg(t, 'A'), dmg(t, 'B')].sort((x, y) => x - y)).toEqual([8, 12]);
    expect(at(t, 'A')[0]).toBeGreaterThan(2);
  });
  it('pow.sorcery.chaos-dominion (6702): a Monster fails without rolling, and the bonus AP of Vital Surge is refused', () => {
    const t = put(['A...WB'], { A: mage(['chaos-dominion']), W: { m: 'mon.dire-wolf' }, B: mage(['vital-surge'], { side: 1 }) }).start('A');
    act(t.dice(PASS, FAIL), 'chaos-dominion', area(4, 0));
    expect([flag(t.s, 'noReact', t.id('W')), flag(t.s, 'noReact', t.id('B')), t.left]).toEqual([true, true, 0]);
    t.free().end();
    if (!t.u('B').acting) t.start('B');
    const ap = t.u('B').ap;
    act(t.dice(PASS), 'vital-surge');
    expect(t.u('B').ap).toBe(ap - 1);
  });
  it('pow.sorcery.ashen-vortex (6715): the damage of their Powers has no Disadvantage', () => {
    const t = put(['A...B', '....C'], { A: mage(['ashen-vortex']), B: mage(['starfire-lance'], { side: 1, hp: 60 }), C: pal() }).start('A');
    act(t.dice(PASS, ...dice(2, 6, 1)), 'ashen-vortex', area(4, 0));
    t.end().start('B');
    act(t.dice(PASS, ...dice(6, 6, 2)), 'starfire-lance', 'C');
    expect([dmg(t, 'C'), t.left]).toEqual([14, 0]);
  });
  it('pow.sorcery.meteor-line (6721): Blocking Terrain ends it, and a diagonal is legal', () => {
    const t = put(['A..B#C......', ...open(6)], { A: mage(['meteor-line']), B: foe(), C: foe() }).start('A');
    act(t.dice(PASS, ...dice(5, 6, 2)), 'meteor-line', { at: [0, 0], dir: 3 });
    expect([dmg(t, 'B'), dmg(t, 'C')]).toEqual([12, 0]);
    const u = place(put(['AB..........', ...open(6)], { A: mage(['meteor-line']), B: foe() }), [0, 0], [4, 4]).start('A');
    act(u.dice(PASS, ...dice(5, 6, 2)), 'meteor-line', { at: [0, 0], dir: u.sq(4, 4) });
    expect(dmg(u, 'B')).toBe(12);
  });
});

describe('single targets', () => {
  it('pow.sorcery.rift-rend (6639): the caster chooses the space, a Boss is moved as well, and the caster may leave it there', () => {
    const t = put(['A......W....', ...open(5)], { A: mage(['rift-rend']), W: { m: 'mon.the-ancient-void-dragon' } }).start('A');
    t.stop = true;
    // The caster is Frightened of the Boss, and so has Disadvantage on this Check (R-277).
    act(t.dice(PASS, PASS, ...dice(5, 8, 3)), 'rift-rend', 'W');
    expect([(t.evs('check').at(-1) as never as { dis: string[] }).dis, t.left]).toEqual([['Frightened'], 0]);
    expect(t.ask?.side).toBe(0);
    const s = put(['A...W.......', ...open(3)], { A: mage(['rift-rend']), W: { m: 'mon.dire-wolf', hp: 60 } }).start('A');
    act(s.dice(PASS, ...dice(5, 8, 3)), 'rift-rend', 'W');
    expect([dmg(s, 'W'), at(s, 'W')]).toEqual([17, [4, 0]]);
  });
  it('pow.sorcery.time-fracture (6656): who has activated already loses nothing, also not in the next round', () => {
    const t = put(['A...B'], { A: mage(['time-fracture']), B: foe() }).start('B').end().start('A');
    act(t.dice(PASS, [20, 2]), 'time-fracture', 'B');
    t.end().round();
    expect(t.u('B').acted).toBe(false);
  });
  it('pow.sorcery.soul-sunder (6690): AP stops at 0, and a Monster fails without rolling', () => {
    const t = put(['A...B'], { A: mage(['soul-sunder']), B: foe({ ap: 1 }) }).start('A');
    act(t.dice(PASS, ...dice(5, 8, 1), [20, 2]), 'soul-sunder', 'B');
    expect(t.u('B').ap).toBe(0);
    const u = put(['A...W'], { A: mage(['soul-sunder']), W: { m: 'mon.dire-wolf', hp: 60 } }).start('A');
    act(u.dice(PASS, ...dice(5, 8, 1)), 'soul-sunder', 'W');
    expect(u.left).toBe(0);
  });
  it('pow.sorcery.starfire-lance (6696): Blocking Terrain still blocks LOS, and the Range is 24"', () => {
    const t = put(['A.#.B'], { A: mage(['starfire-lance']), B: foe() }).start('A');
    expect(no(t, 'starfire-lance', 'B')).not.toBeNull();
    const u = put(['A' + '.'.repeat(23) + 'BC'], { A: mage(['starfire-lance']), B: foe(), C: foe() }).start('A');
    expect(no(u, 'starfire-lance', 'B')).toBeNull();
    expect(no(u, 'starfire-lance', 'C')).not.toBeNull();
  });
  it('pow.sorcery.collapse-to-zero (6727): the AP is lost although the target is defeated', () => {
    const t = put(['A...W'], { A: mage(['collapse-to-zero']), W: { m: 'mon.dire-wolf', hp: 3 } }).start('A');
    act(t.dice(PASS, ...dice(6, 8, 3)), 'collapse-to-zero', 'W');
    expect(t.u('A').ap).toBe(0);
  });
  it('pow.sorcery.summon-void-djinn (6709): 3d6 + the SPI of the caster arcane, and the first combatant that it damages loses 1 NRG', () => {
    const t = put(['A....B', '......', '......'], { A: mage(['summon-void-djinn']), B: mage([], { side: 1, hp: 60 }) }).start('A');
    act(t.dice(PASS), 'summon-void-djinn', [3, 0]);
    t.end();
    const d = t.s.units.find((u) => u.key === 'mon.summon.void-djinn')!, nrg = t.u('B').nrg;
    expect(d.sz).toBe(2);
    if (!d.acting) t.start(d.id);
    t.dice(...dice(3, 6, 2)).act('nat:mon.summon.void-djinn.void-rend', 'B');
    expect([dmg(t, 'B'), t.u('B').nrg]).toEqual([8, nrg - 1]);
  });
});

describe('Reactions', () => {
  it('pow.sorcery.final-reprisal (6672): damage of a hazard, with no combatant behind it, is answered too', () => {
    const t = put(['Ax..B'], { A: mage(['final-reprisal'], { hp: 4 }), B: foe() }, { feature: { x: { hazard: { roll: '5', type: 'fire' } } as never } }).start('A').say('final-reprisal');
    t.dice(PASS, ...dice(3, 6, 1)).move(1, 0);
    expect([t.u('A').hp, dmg(t, 'B'), t.left]).toEqual([1, 5, 0]);
  });
  it('pow.sorcery.final-reprisal (6672): the Blood Price of a failed Casting Check is 4, and the blow leaves the caster in play', () => {
    const t = put(['AB'], { A: mage(['final-reprisal'], { hp: 9 }), B: sword({ plain: [6, 0, 0, 0] }) }).start('B').say('final-reprisal');
    t.dice([10, 9], PASS, ...dice(3, 6, 1)).act('attack:0', 'A');
    expect([t.u('A').hp, dmg(t, 'B')]).toEqual([1, 5]);
  });
  it('pow.sorcery.vengeful-mirror (6678): a Reaction Power is a Power, and may be cancelled in the middle of the Power that it answers', () => {
    const t = put(['A.B'], { A: mage(['vengeful-mirror', 'soul-sunder']), B: mage(['spite-barrier'], { side: 1, hp: 60 }) }).start('A').say('spite-barrier', 'vengeful-mirror');
    act(t.dice(PASS, ...dice(3, 6, 2), PASS, ...dice(5, 8, 2), [20, 19]), 'soul-sunder', 'B');
    expect([dmg(t, 'B'), dmg(t, 'A'), t.left]).toEqual([8 + 12, 0, 0]);
  });
  it('pow.sorcery.vengeful-mirror (6678): a Sorcery that would resolve anyway is cancelled, its Blood Price not rolled, and a Hidden caster is not in sight', () => {
    const t = put(['A...B'], { A: mage(['vengeful-mirror']), B: mage(['overload-apex'], { side: 1, hp: 60 }) }).start('B').say('vengeful-mirror');
    act(t.dice(PASS, ...dice(3, 6, 1)), 'overload-apex');
    expect([dmg(t, 'B'), t.left]).toEqual([5, 0]);
    expect(JSON.stringify(t.u('B'))).not.toContain('overload-apex#');
    const u = put(['A...B'], { A: mage(['vengeful-mirror']), B: mage(['overload-apex'], { side: 1, hp: 60, hidden: true }) }).start('B').say('vengeful-mirror');
    act(u.dice(PASS), 'overload-apex');
    expect([dmg(u, 'B'), u.u('A').nrg]).toEqual([0, 30]);
    expect(JSON.stringify(u.u('B'))).toContain('overload-apex#');
  });
});

describe('the second audit: Warp Communion (6663)', () => {
  const dart = (t: Table, r: [number, number], ...d: [number, number][]): Table => t.dice(r, ...d).act(`power:${DART}`, 'B');
  it('pow.sorcery.warp-communion (6666): a Sorcery that fails its Check and still resolves is one casting, and gives 1 AP, not 2', () => {
    const failed = put(['A...B'], { A: mage(['warp-communion', 'dominion-of-sparks']), B: foe() }).start('A');
    act(failed.dice(PASS), 'warp-communion');
    act(failed.dice([20, 5]), 'dominion-of-sparks');
    expect(failed.u('A').ap).toBe(8 - 1 + 1);
    act(failed.dice([20, 5]), 'dominion-of-sparks');
    expect(failed.u('A').ap).toBe(8 - 1);
  });
  it('pow.sorcery.warp-communion (6666): with two of them, the first other Power is the first for both, and gives 1 AP once', () => {
    const t = put(['A...B'], { A: mage(['warp-communion', DART]), B: foe() }).start('A');
    act(t.dice(PASS), 'warp-communion'); act(t.dice(PASS), 'warp-communion');
    expect(t.u('A').ap).toBe(7);
    dart(t, FAIL); expect(t.u('A').ap).toBe(7);
    dart(t, FAIL); expect(t.u('A').ap).toBe(6);
  });
  it('pow.sorcery.warp-communion (6666): its own failed Check gives nothing back, and Blood 1 is paid while it resolves', () => {
    const t = put(['A...B'], { A: mage(['warp-communion', DART]), B: foe() }).start('A');
    act(t.dice(FAIL), 'warp-communion');
    expect([t.u('A').ap, t.u('A').hp]).toEqual([8, 19]);
    dart(t, FAIL); expect(t.u('A').ap).toBe(8);
  });
  it('pow.sorcery.warp-communion (6666): a Power that an enemy cancels was not cast, and the next one still gives the 1 AP', () => {
    const t = put(['A...B'], { A: mage(['warp-communion', DART]), B: mage(['vengeful-mirror'], { side: 1 }) }).start('A');
    act(t.dice(PASS), 'warp-communion');
    t.say('vengeful-mirror').dice(PASS, ...dice(3, 6, 1)).act(`power:${DART}`, 'B');
    expect([t.u('A').ap, dmg(t, 'A')]).toEqual([7, 5]);
    dart(t, FAIL); expect(t.u('A').ap).toBe(7);
  });
  it('pow.sorcery.warp-communion (6666): nothing of it is left in the next round, also when no other Power was cast', () => {
    const t = put(['A...B'], { A: mage(['warp-communion', 'soul-sunder']), B: foe() }).start('A');
    act(t.dice(PASS), 'warp-communion');
    t.end().round().start('A');
    const ap = t.u('A').ap;
    act(t.dice(PASS, ...dice(5, 8, 3), [20, 19]), 'soul-sunder', 'B');
    expect(t.u('A').ap).toBe(ap - 2);
  });
  it('pow.sorcery.warp-communion (6666): only the Powers of the caster are cheaper, and only for the caster is there an AP', () => {
    const t = put(['A...B', 'C....'], { A: mage(['warp-communion']), B: foe(), C: mage(['soul-sunder'], { side: 0 }) }).start('A');
    act(t.dice(PASS), 'warp-communion');
    const a = t.u('A').ap;
    t.end().start('C');
    act(t.dice(PASS, ...dice(5, 8, 3), [20, 19]), 'soul-sunder', 'B');
    expect([t.u('C').ap, t.u('A').ap]).toEqual([7, a]);
  });
  it('pow.sorcery.warp-communion (6666): a Critical Cast (5327) carries the lower cost into the next round, but not the 1 AP, which is for a Power of "this round"', () => {
    const t = put(['A...B'], { A: mage(['warp-communion', 'soul-sunder']), B: foe() }).start('A');
    act(t.dice(CRIT), 'warp-communion');
    t.end().round().start('A');
    const ap = t.u('A').ap;
    act(t.dice(PASS, ...dice(5, 8, 3), [20, 19]), 'soul-sunder', 'B');
    expect(t.u('A').ap).toBe(ap - (2 - 1));
  });
});

describe('sweep 2: Warp Communion', () => {
  it('sweep pow.sorcery.warp-communion (6666): a Power of 0 AP stays at 0, is "another Power", and gives the 1 AP', () => {
    const t = put(['A...B'], { A: mage(['warp-communion', 'pow.arcane.arcane-momentum', DART]), B: foe() }).start('A');
    act(t.dice(PASS), 'warp-communion'); expect(t.u('A').ap).toBe(8);
    t.dice(PASS).act('power:pow.arcane.arcane-momentum'); expect(t.u('A').ap).toBe(9);
    t.dice(FAIL).free().act(`power:${DART}`, 'B'); expect(t.u('A').ap).toBe(8);
  });
});
