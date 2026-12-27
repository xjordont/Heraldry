import { beforeAll, describe, expect, it } from 'vitest';
import { C, ready, table, type Table, type TableOpts, type Who } from '../kit.ts';
import { flag } from '../../src/engine/query.ts';

const FULL = 'fx.sorcery-3-test.full';
beforeAll(async () => {
  await ready('sorcery-3');
  C.addRule(FULL, FULL, { name: 'full', mods: [{ q: 'nrgMax', v: 30 }] });
  C.addRule(DRAIN, DRAIN, { name: 'drain', acts: [{ id: 'drain', cost: {}, harmful: true, target: [{ t: 'unit', who: 'enemy', range: 6 }], do: [{ op: 'lose', to: 't0', roll: '9' }] }] });
});
const P = 'pow.sorcery.', DRAIN = 'fx.sorcery-3-test.drain';
/** SPI 2, 9 AP, 30 NRG, 20 HP. A 15 passes a Casting Check, and a 2 fails it. */
const mage = (p: string[], x: Partial<Who> = {}): Who => ({ plain: [0, 0, 0, 2], ap: 9, nrg: 30, lvl: 5, ...x, rules: [FULL, ...(x.rules ?? [])], rec: { powers: p.map((i) => (i.includes('.') ? i : P + i)), ...x.rec } });
const foe = (x: Partial<Who> = {}): Who => ({ plain: [0, 0, 0, 0], side: 1, hp: 90, ap: 3, ...x });
const pal = (x: Partial<Who> = {}): Who => foe({ side: 0, ...x });
const sword = (x: Partial<Who> = {}): Who => foe({ plain: [3, 3, 0, 0], rec: { items: [{ e: 'wpn.longsword', q: 1 }] }, ...x });
const put = (rows: string[], who: Record<string, Who>, x: Partial<TableOpts> = {}): Table => table({ rows, who, ...x }).set((s) => { for (const u of s.units) { delete u.x?.martial; if (who.A && u.side === 0 && u.kind === 'hero') u.nrg = 30; } });
const open = (n: number, w = 12): string[] => Array.from({ length: n }, () => '.'.repeat(w));
const PASS: [number, number] = [20, 15], FAIL: [number, number] = [20, 2];
const act = (t: Table, p: string, ...a: unknown[]): Table => t.act(`power:${P}${p}`, ...(a as never[]));
const no = (t: Table, p: string, ...a: unknown[]): string | null => t.no(`power:${P}${p}`, ...(a as never[]));
const dmg = (t: Table, w: string): number => t.u(w).hpMax - t.u(w).hp;
const at = (t: Table, w: string): [number, number] => [t.u(w).sq % t.s.map.w, Math.floor(t.u(w).sq / t.s.map.w)];
const area = (x: number, y: number) => ({ at: [x, y] as [number, number] });
/** Puts the combatants, in the order of `who`, on these squares. */
const place = (t: Table, ...xy: [number, number][]): Table => t.set((s) => { xy.forEach(([x, y], i) => { s.units[i].sq = y * s.map.w + x; }); });
const dice = (n: number, d: number, r: number): [number, number][] => Array.from({ length: n }, () => [d, r]);

describe('areas and chains', () => {
  it('pow.sorcery.catastrophe-sphere (6611): 4d6 + SPI arcane, one roll for every enemy in a 6" square and no ally, within 24"', () => {
    const t = place(put(['ABCDE.......', ...open(7)], { A: mage(['catastrophe-sphere']), B: foe(), C: foe(), D: pal(), E: foe() }), [0, 0], [3, 2], [7, 7], [4, 2], [11, 7]).start('A');
    act(t.dice(PASS, ...dice(4, 6, 3)), 'catastrophe-sphere', area(5, 4));
    expect(['B', 'C', 'D', 'E'].map((w) => dmg(t, w))).toEqual([14, 14, 0, 0]);
    expect(t.evs('damage')[0]).toMatchObject({ type: 'arcane' });
    expect([t.u('A').nrg, t.u('A').ap, t.left]).toEqual([25, 7, 0]);
  });
  it('pow.sorcery.catastrophe-sphere (6611): Blood 4 after a failed Casting Check', () => {
    const t = put(['A.B' + '.'.repeat(27)], { A: mage(['catastrophe-sphere']), B: foe() }).start('A');
    expect(no(t, 'catastrophe-sphere', area(29, 0))).not.toBeNull();
    act(t.dice(FAIL, ...dice(4, 6, 3)), 'catastrophe-sphere', area(2, 0));
    expect(t.u('A').hp).toBe(16);
  });
  it('pow.sorcery.infernal-rain (6623): 3d6 + SPI fire, one roll for every enemy in a 6" square and no ally, within 24"', () => {
    const t = place(put(['ABCDE.......', ...open(7)], { A: mage(['infernal-rain']), B: foe(), C: foe(), D: pal(), E: foe() }), [0, 0], [3, 2], [7, 7], [4, 2], [11, 7]).start('A');
    act(t.dice(PASS, ...dice(3, 6, 3)), 'infernal-rain', area(5, 4));
    expect(['B', 'C', 'D', 'E'].map((w) => dmg(t, w))).toEqual([11, 11, 0, 0]);
    expect(t.evs('damage')[0]).toMatchObject({ type: 'fire' });
    expect([t.u('A').nrg, t.u('A').ap, t.left]).toEqual([26, 7, 0]);
  });
  it('pow.sorcery.infernal-rain (6623): Blood 2 after a failed Casting Check', () => {
    const t = put(['A.B' + '.'.repeat(27)], { A: mage(['infernal-rain']), B: foe() }).start('A');
    expect(no(t, 'infernal-rain', area(29, 0))).not.toBeNull();
    act(t.dice(FAIL, ...dice(3, 6, 3)), 'infernal-rain', area(2, 0));
    expect(t.u('A').hp).toBe(18);
  });
  it('pow.sorcery.storm-cascade (6617): 4d6 + SPI to the first, one roll of 3d6 + SPI to up to three more, each within 6" of the one before', () => {
    const t = put(['........C....E...', '.................', 'A...B............', '.................', '...........D.....'], { A: mage(['storm-cascade']), B: foe(), C: foe(), D: foe(), E: foe() }).start('A');
    expect(no(t, 'storm-cascade', 'B', ['D'])).not.toBeNull();
    act(t.dice(PASS, ...dice(4, 6, 4), ...dice(3, 6, 2)), 'storm-cascade', 'B', ['C', 'D', 'E']);
    expect(['B', 'C', 'D', 'E'].map((w) => dmg(t, w))).toEqual([18, 8, 8, 8]);
    expect([t.u('A').nrg, t.left]).toEqual([22, 0]);
  });
  it('pow.sorcery.absolute-shatter (6629): 4d8 + SPI lightning to the enemies, each Pushed 4" directly away from the centre', () => {
    const t = place(put(['ABC.........', ...open(13)], { A: mage(['absolute-shatter']), B: foe(), C: pal() }), [0, 0], [7, 5], [5, 5]).start('A');
    act(t.dice(PASS, ...dice(4, 8, 4)), 'absolute-shatter', area(5, 5));
    expect([dmg(t, 'B'), dmg(t, 'C'), t.u('A').nrg]).toEqual([18, 0, 24]);
    expect(at(t, 'B')).toEqual([11, 5]);
    expect(at(t, 'C')).toEqual([5, 5]);
  });
  it('pow.sorcery.bloodstorm (6641): 3d6 + SPI psychic in a 4" square, and 8 Temporary HP until the end of the round', () => {
    const t = put(['A...BC'], { A: mage(['bloodstorm']), B: foe(), C: pal() }).start('A');
    act(t.dice(PASS, ...dice(3, 6, 3)), 'bloodstorm', area(4, 0));
    expect([dmg(t, 'B'), dmg(t, 'C'), t.u('A').thp, t.u('A').nrg]).toEqual([11, 0, 8, 25]);
    expect(t.evs('damage')[0]).toMatchObject({ type: 'psychic' });
    t.free().end().round();
    expect(t.u('A').thp).toBe(0);
  });
  it('pow.sorcery.chaos-dominion (6698): a failed SPI Check takes Reactions and bonus AP until the end of the round, for no NRG', () => {
    const t = put(['A...BCD'], { A: mage(['chaos-dominion']), B: foe(), C: foe(), D: pal() }).start('A');
    act(t.dice(PASS, [20, 2], [20, 18]), 'chaos-dominion', area(5, 0));
    const has = (w: string) => [flag(t.s, 'noReact', t.id(w)), flag(t.s, 'noGain', t.id(w), { e: { what: 'ap' } })];
    expect([has('B')[0], has('C')[0], has('D')[0], t.u('A').nrg, t.left]).toEqual([true, false, false, 30, 0]);
    t.free().end().round();
    expect(has('B')[0]).toBe(false);
  });
  it('pow.sorcery.chaos-dominion (6698): AP that a Power would give is refused', () => {
    const t = put(['A...B'], { A: mage(['chaos-dominion']), B: mage(['warp-communion', 'soul-sunder'], { side: 1 }) });
    act(t.start('A').dice(PASS, [20, 2]), 'chaos-dominion', area(4, 0));
    t.end().start('B');
    act(t.dice(PASS), 'warp-communion');
    const ap = t.u('B').ap;
    act(t.dice(PASS, ...dice(5, 8, 3), [20, 19]), 'soul-sunder', 'A');
    expect(t.u('B').ap).toBe(ap - 1);
  });
  it('pow.sorcery.ashen-vortex (6711): 2d6 + SPI fire to the enemies, their attack damage with Disadvantage, and no LOS through, until the end of the round', () => {
    const t = put(['A...B.....C', '....D......'], { A: mage(['ashen-vortex', 'starfire-lance']), B: sword(), C: foe(), D: pal() }).start('A');
    act(t.dice(PASS, ...dice(2, 6, 3)), 'ashen-vortex', area(4, 0));
    expect([dmg(t, 'B'), dmg(t, 'D'), dmg(t, 'C'), t.u('A').nrg]).toEqual([8, 0, 0, 25]);
    expect(no(t, 'starfire-lance', 'C')).toMatch(/sight|LOS|see/i);
    t.end().start('B').dice([10, 8], [10, 2]).act('attack:0', 'D');
    expect(dmg(t, 'D')).toBe(5);
    t.free().end().round().start('A');
    expect(no(t, 'starfire-lance', 'C')).toBeNull();
  });
  it('pow.sorcery.meteor-line (6717): 5d6 + SPI fire to every enemy that a 1" wide line touches, and no ally', () => {
    const t = put(['A..B..C....D', '.....E......'], { A: mage(['meteor-line']), B: foe(), C: pal(), D: foe(), E: foe() }).start('A');
    act(t.dice(PASS, ...dice(5, 6, 3)), 'meteor-line', { at: [0, 0], dir: 3 });
    expect(['B', 'C', 'D', 'E'].map((w) => dmg(t, w))).toEqual([17, 0, 17, 0]);
    expect([t.u('A').nrg, t.u('A').ap, t.left]).toEqual([25, 7, 0]);
  });
  it('pow.sorcery.meteor-line (6717): the line is as long as the Range, 24", and no longer', () => {
    const rows = ['A' + '.'.repeat(23) + 'BC'];
    const t = put(rows, { A: mage(['meteor-line']), B: foe(), C: foe() }).start('A');
    act(t.dice(PASS, ...dice(5, 6, 3)), 'meteor-line', { at: [0, 0], dir: 3 });
    expect([dmg(t, 'B'), dmg(t, 'C')]).toEqual([17, 0]);
  });
  it('pow.sorcery.gravity-collapse (6680): every combatant in the square is Pulled 3" to the centre and takes 3d6 + SPI arcane', () => {
    const t = place(put(['ABC.........', ...open(9)], { A: mage(['gravity-collapse']), B: foe(), C: pal() }), [11, 9], [0, 0], [5, 0]);
    place(t, [11, 9], [3, 4], [7, 4]).start('A');
    // The second to reach the centre, one square (R-193), runs into the first: 1d6 more.
    act(t.dice(PASS, ...dice(3, 6, 3), [6, 5]), 'gravity-collapse', area(5, 4));
    expect([Math.min(dmg(t, 'B'), dmg(t, 'C')), Math.max(dmg(t, 'B'), dmg(t, 'C')) - 5, dmg(t, 'A'), t.u('A').nrg, t.left]).toEqual([11, 11, 0, 23, 0]);
    expect(at(t, 'B')[0]).toBeGreaterThan(3);
    expect(at(t, 'C')[0]).toBeLessThan(7);
  });
  it('pow.sorcery.gravity-collapse (6680): who suffers a Collision takes 1d6 arcane more, and nobody else does', () => {
    const rows = ['ABC.........', '............', '............', '...i........', '...i........', '...i........', ...open(4)];
    const t = place(put(rows, { A: mage(['gravity-collapse']), B: foe(), C: foe() }), [11, 9], [6, 6], [2, 4]).start('A');
    act(t.dice(PASS, ...dice(3, 6, 3), [6, 5]), 'gravity-collapse', area(4, 4));
    expect([dmg(t, 'B'), dmg(t, 'C'), t.left]).toEqual([11, 16, 0]);
    expect(at(t, 'C')).toEqual([2, 4]);
  });
});

describe('single targets', () => {
  it('pow.sorcery.rift-rend (6635): 5d8 + SPI arcane, and a Hero is not moved', () => {
    const t = put(['A...B'], { A: mage(['rift-rend']), B: foe() }).start('A');
    t.stop = false;
    act(t.dice(PASS, ...dice(5, 8, 3)), 'rift-rend', 'B');
    expect([dmg(t, 'B'), at(t, 'B'), t.u('A').nrg]).toEqual([17, [4, 0], 24]);
  });
  it('pow.sorcery.rift-rend (6635): a Monster is also teleported up to 6", never beside an enemy of the caster (R-208)', () => {
    const t = put(['A...W.......', '.......C....'], { A: mage(['rift-rend']), W: { m: 'mon.dire-wolf', hp: 60 }, C: foe() }).start('A');
    t.stop = true;
    act(t.dice(PASS, ...dice(5, 8, 3)), 'rift-rend', 'W');
    while (t.ask && !t.ask.options.some((o) => o.sq !== undefined)) t.answer('no');
    const sqs = t.ask!.options.filter((o) => o.sq !== undefined).map((o) => [o.sq! % t.s.map.w, Math.floor(o.sq! / t.s.map.w)]);
    expect(sqs.some(([x, y]) => x >= 6 && x <= 8 && y <= 2)).toBe(false);
    // Beside the caster, who is no enemy of their own.
    expect(sqs).toContainEqual([1, 0]);
    expect(Math.max(...sqs.map(([x]) => x))).toBe(10);
  });
  it('pow.sorcery.soul-sunder (6686): 5d8 + SPI psychic, and a failed SPI Check loses 2 AP', () => {
    const t = put(['A...B'], { A: mage(['soul-sunder']), B: foe() }).start('A');
    act(t.dice(PASS, ...dice(5, 8, 3), [20, 2]), 'soul-sunder', 'B');
    expect([dmg(t, 'B'), t.u('B').ap, t.u('A').nrg]).toEqual([17, 1, 24]);
    act(t.dice(PASS, ...dice(5, 8, 3), [20, 19]), 'soul-sunder', 'B');
    expect([dmg(t, 'B'), t.u('B').ap]).toEqual([34, 1]);
  });
  it('pow.sorcery.starfire-lance (6692): 6d6 + SPI holy at 24", and Cover gives no Disadvantage', () => {
    const t = put(['A...C...B'], { A: mage(['starfire-lance']), B: foe(), C: foe() }).start('A');
    act(t.dice(PASS, ...dice(6, 6, 3)), 'starfire-lance', 'B');
    expect([dmg(t, 'B'), t.u('A').nrg, t.left]).toEqual([20, 24, 0]);
    expect(t.evs('damage')[0]).toMatchObject({ type: 'holy' });
    expect((t.evs('check')[0] as never as { dis: string[] }).dis).toEqual([]);
  });
  it('pow.sorcery.collapse-to-zero (6723): 6d8 + SPI arcane, and every AP that is left is lost, for Blood 6', () => {
    const t = put(['A...B'], { A: mage(['collapse-to-zero']), B: foe() }).start('A');
    act(t.dice(FAIL, ...dice(6, 8, 3)), 'collapse-to-zero', 'B');
    expect([dmg(t, 'B'), t.u('A').ap, t.u('A').nrg, t.u('A').hp]).toEqual([20, 0, 24, 14]);
  });
  it('pow.sorcery.time-fracture (6652): a failed INT Check takes the activation that is still to come, and only one', () => {
    const t = put(['A...B'], { A: mage(['time-fracture']), B: foe() }).start('A');
    act(t.dice(PASS, [20, 18]), 'time-fracture', 'B');
    expect(t.u('B').acted).toBe(false);
    act(t.dice(PASS, [20, 2]), 'time-fracture', 'B');
    expect([t.u('B').acted, t.u('A').nrg]).toEqual([true, 28]);
    act(t.dice(PASS, [20, 2]), 'time-fracture', 'B');
    t.end().round();
    expect(t.u('B').acted).toBe(false);
  });
  it('pow.sorcery.time-fracture (6652): a Boss rolls nothing, keeps the activation, and loses AI Steps until the next one ends', () => {
    const t = put(['A.......W'], { A: mage(['time-fracture']), W: { m: 'mon.the-ancient-void-dragon' } }).start('A');
    act(t.dice(PASS, PASS), 'time-fracture', 'W');
    expect([t.u('W').acted, flag(t.s, 'noAiSteps', t.id('W')), t.left]).toEqual([false, true, 0]);
    // Only because the caster is Frightened of the Boss (R-277): a Boss is asked for no Check, so its Level gives no Disadvantage.
    expect((t.evs('check').at(-1) as never as { dis: string[] }).dis).toEqual(['Frightened']);
    t.free().end();
    expect(flag(t.s, 'noAiSteps', t.id('W'))).toBe(false);
  });
  it('pow.sorcery.overload-apex (6647): 1d6 more on Sorcery damage until the end of the round, for Blood 6', () => {
    const t = put(['A...B'], { A: mage(['overload-apex', 'soul-sunder']), B: foe() }).start('A');
    act(t.dice(FAIL), 'overload-apex');
    expect([t.u('A').nrg, t.u('A').hp]).toEqual([24, 14]);
    act(t.dice(PASS, ...dice(5, 8, 3), [6, 4], [20, 19]), 'soul-sunder', 'B');
    expect([dmg(t, 'B'), t.left]).toEqual([21, 0]);
    t.end().round().start('A');
    act(t.dice(PASS, ...dice(5, 8, 3), [20, 19]), 'soul-sunder', 'B');
    expect([dmg(t, 'B'), t.left]).toEqual([38, 0]);
  });
  it('pow.sorcery.dominion-of-sparks (6658): whom the caster deals lightning damage may be Pushed 2" directly away', () => {
    const t = put(['A...B.......', '............'], { A: mage(['dominion-of-sparks', 'storm-cascade', 'soul-sunder']), B: foe() }).start('A');
    act(t.dice(PASS), 'dominion-of-sparks');
    expect(t.u('A').nrg).toBe(26);
    t.say('Push 2');
    act(t.dice(PASS, ...dice(4, 6, 3)), 'storm-cascade', 'B');
    expect(at(t, 'B')).toEqual([6, 0]);
    act(t.dice(PASS, ...dice(5, 8, 3), [20, 19]), 'soul-sunder', 'B');
    expect(t.asked.filter((a) => /Sparks/.test(a.title + a.options.map((o) => o.label).join()))).toHaveLength(1);
    expect(at(t, 'B')).toEqual([6, 0]);
  });
  it('pow.sorcery.dominion-of-sparks (6658): it may be declined, and it ends with the round', () => {
    const t = put(['A...B.......'], { A: mage(['dominion-of-sparks', 'storm-cascade']), B: foe() }).start('A');
    act(t.dice(PASS), 'dominion-of-sparks');
    act(t.dice(PASS, ...dice(4, 6, 3)), 'storm-cascade', 'B');
    expect(at(t, 'B')).toEqual([4, 0]);
    t.free().end().round().start('A').say('Push 2');
    act(t.dice(PASS, ...dice(4, 6, 3)), 'storm-cascade', 'B');
    expect(at(t, 'B')).toEqual([4, 0]);
  });
  it('pow.sorcery.warp-communion (6663): Powers cost 1 less AP, and the first other Power gives 1 AP, once', () => {
    const t = put(['A...B'], { A: mage(['warp-communion', 'soul-sunder']), B: foe() }).start('A');
    act(t.dice(PASS), 'warp-communion');
    expect([t.u('A').ap, t.u('A').nrg]).toEqual([8, 29]);
    act(t.dice(PASS, ...dice(5, 8, 3), [20, 19]), 'soul-sunder', 'B');
    expect(t.u('A').ap).toBe(8 - 1 + 1);
    act(t.dice(PASS, ...dice(5, 8, 3), [20, 19]), 'soul-sunder', 'B');
    expect(t.u('A').ap).toBe(7);
    t.end().round().start('A');
    const ap = t.u('A').ap;
    act(t.dice(PASS, ...dice(5, 8, 3), [20, 19]), 'soul-sunder', 'B');
    expect(t.u('A').ap).toBe(ap - 2);
  });
  it('pow.sorcery.warp-communion (6663): a 1 AP Power still costs 1 AP', () => {
    const t = put(['A...B'], { A: mage(['warp-communion', 'dominion-of-sparks']), B: foe() }).start('A');
    act(t.dice(PASS), 'warp-communion');
    act(t.dice(PASS), 'dominion-of-sparks');
    expect(t.u('A').ap).toBe(8 - 1 + 1);
  });
  it('pow.sorcery.summon-void-djinn (6704): one Void Djinn within 6", with its printed statistics, which takes the place of the one before', () => {
    const t = put(['A.........', '..........', '..........'], { A: mage(['summon-void-djinn']) }).start('A');
    expect(no(t, 'summon-void-djinn', [8, 0])).not.toBeNull();
    act(t.dice(PASS), 'summon-void-djinn', [3, 0]);
    const djinn = () => t.s.units.filter((u) => u.key === 'mon.summon.void-djinn' && u.at === 'in');
    expect(djinn()[0]).toMatchObject({ hp: 9, av: 1 });
    expect(t.u('A').nrg).toBe(23);
    t.free().end().end().round().start('A');
    act(t.dice(PASS), 'summon-void-djinn', [5, 0]);
    expect(djinn()).toHaveLength(1);
  });
});

describe('Bosses and Monsters', () => {
  it('pow.sorcery.time-fracture (6652): the first attack damage roll of a Boss is made with Disadvantage, and no other', () => {
    const t = put(['A...W.......', ...open(4)], { A: mage(['time-fracture'], { hp: 500 }), W: { m: 'mon.the-ancient-void-dragon' } }).start('A');
    // The caster is Frightened of the Boss, and so has Disadvantage on this Check (R-277).
    act(t.dice(PASS, PASS), 'time-fracture', 'W');
    expect([(t.evs('check').at(-1) as never as { dis: string[] }).dis, t.left]).toEqual([['Frightened'], 0]);
    const from = t.ev.length;
    // The end of the caster's activation is followed by the Boss's.
    t.free().end();
    const rolls = () => t.ev.slice(from).filter((e) => e.t === 'damage.roll') as never as { u: number; dis: string[] }[];
    // Beside the target (Q10) the Claws follow the Bite.
    expect(rolls().map((r) => r.dis.includes('Fractured Blow'))).toEqual([true, false, false]);
    expect(flag(t.s, 'noAiSteps', t.id('W'))).toBe(false);
    t.round().start('W');
    expect(rolls().slice(3).some((r) => r.dis.includes('Fractured Blow'))).toBe(false);
  });
  it('pow.sorcery.time-fracture (6652): a Monster that is no Boss fails without rolling and loses its activation', () => {
    const t = put(['A.......W'], { A: mage(['time-fracture']), W: { m: 'mon.dire-wolf' } }).start('A');
    act(t.dice(PASS), 'time-fracture', 'W');
    expect([t.u('W').acted, t.left]).toEqual([true, 0]);
  });
});

describe('Reactions', () => {
  const FR = 'final-reprisal';
  it('pow.sorcery.final-reprisal (6668): left on 1 HP, and every enemy within 6" takes 3d6 + SPI arcane', () => {
    const t = put(['AB.....C', '..D.....'], { A: mage([FR], { hp: 5 }), B: sword(), C: foe(), D: pal() }).start('B').say(FR);
    t.dice([10, 9], PASS, ...dice(3, 6, 3)).act('attack:0', 'A');
    expect([t.u('A').hp, dmg(t, 'B'), dmg(t, 'C'), dmg(t, 'D'), t.u('A').nrg]).toEqual([1, 11, 0, 0, 24]);
  });
  it('pow.sorcery.final-reprisal (6668): nothing is paid when the damage would not take the caster to 0 HP', () => {
    const t = put(['AB'], { A: mage([FR]), B: sword() }).start('B').say(FR);
    t.dice([10, 4]).act('attack:0', 'A');
    expect([dmg(t, 'A'), t.u('A').nrg, t.u('A').ap, dmg(t, 'B')]).toEqual([7, 30, 9, 0]);
  });
  it('pow.sorcery.final-reprisal (6668): HP loss that would take the caster to 0 HP is answered too', () => {
    const t = put(['AB'], { A: mage([FR], { hp: 5 }), B: foe({ rules: [DRAIN] }) }).start('B').say(FR);
    t.dice(PASS, ...dice(3, 6, 3)).act(`ability:${DRAIN}#act.drain`, 'A');
    expect([t.u('A').hp, dmg(t, 'B'), t.u('A').nrg]).toEqual([1, 11, 24]);
  });
  it('pow.sorcery.final-reprisal (6668): not offered when another protective Reaction already covers the caster', () => {
    const t = put(['AB', 'C.'], { A: mage([FR], { hp: 5 }), B: sword(), C: mage(['pow.divine.divine-guard'], { side: 0 }) }).start('B');
    t.say('divine-guard', FR);
    t.free().act('attack:0', 'A');
    expect(t.u('A').nrg).toBe(30);
    expect(t.evs('react').map((e) => (e as never as { ent: string }).ent)).toEqual(['pow.divine.divine-guard']);
  });
  it('pow.sorcery.vengeful-mirror (6674): cancels the Power before its Casting Check, and its caster takes 3d6 + SPI psychic', () => {
    const t = put(['A...B'], { A: mage(['vengeful-mirror']), B: mage(['soul-sunder'], { side: 1, hp: 60 }) }).start('B').say('vengeful-mirror');
    act(t.dice(PASS, ...dice(3, 6, 4)), 'soul-sunder', 'A');
    expect([dmg(t, 'A'), dmg(t, 'B'), t.u('B').ap, t.u('B').nrg, t.u('A').nrg, t.left]).toEqual([0, 14, 7, 24, 26, 0]);
    expect(t.evs('check')).toHaveLength(1);
  });
  it('pow.sorcery.vengeful-mirror (6674): only within 12"', () => {
    const t = put(['A............B'], { A: mage(['vengeful-mirror']), B: mage(['soul-sunder'], { side: 1 }) }).start('B').say('vengeful-mirror');
    act(t.dice(PASS, ...dice(5, 8, 3), [20, 19]), 'soul-sunder', 'A');
    expect([dmg(t, 'A'), dmg(t, 'B'), t.u('A').nrg]).toEqual([17, 0, 30]);
  });
});
