import { beforeAll, describe, expect, it } from 'vitest';
import { C, ready, table, type Table, type TableOpts, type Who } from '../kit.ts';
import { sum } from '../../src/engine/query.ts';
import { speedOf } from '../../src/engine/move.ts';

const FX = 'fx.audit-druidic-3.';
beforeAll(async () => {
  await ready('druidic-3', 'druidic-2', 'summons');
  C.addRule(`${FX}full`, `${FX}full`, { name: 'full', mods: [{ q: 'nrgMax', v: 40 }] });
  C.addRule(`${FX}proof`, `${FX}proof`, { name: 'proof', mods: [{ q: 'immune', v: 'fire' }] });
  C.addRule(`${FX}shove`, `${FX}shove`, { name: 'shove', acts: [{ id: 'go', cost: {}, target: [{ t: 'unit', who: 'any' }], do: [{ op: 'push', to: 'tgt', d: 2, from: 'self' }] }] });
});
const P = 'pow.druidic.';
/** Puts A's one weapon in hand. */
const wield = (t: Table): Table => t.set((s) => {
  const u = s.units[t.id('A')], e = u.items[0].e, two = e.includes('bow');
  Object.assign(u, { weapons: [{ w: e, i: 0, hands: two ? 2 : 1 }] });
  u.items[0].slot = (two ? 'both' : 'main') as never;
});
/** SPI 2: a 15 passes a Casting Check. 9 AP, 30 NRG, and 20 HP. */
const mage = (p: string[], x: Partial<Who> = {}): Who => ({ plain: [0, 0, 0, 2], ap: 9, nrg: 30, lvl: 9, ...x, rules: [`${FX}full`, ...(x.rules ?? [])], rec: { powers: p.map((i) => P + i), ...x.rec } });
const foe = (x: Partial<Who> = {}): Who => ({ plain: [0, 0, 0, 0], side: 1, hp: 60, ap: 0, ...x });
const pal = (x: Partial<Who> = {}): Who => foe({ side: 0, ...x });
/** STR 3 and DEX 3. A Longsword is 1d10, and a Shortbow 1d6. */
const armed = (side: 0 | 1 = 1, item = 'wpn.longsword', x: Partial<Who> = {}): Who => ({ plain: [3, 3, 0, 0], side, hp: 60, ap: 4, rec: { items: [{ e: item, q: 1 }] }, ...x });
const put = (rows: string[], who: Record<string, Who>, x: Partial<TableOpts> = {}): Table => table({ rows, who, ...x }).set((s) => { for (const u of s.units) delete u.x?.martial; });
const field = (w: number, h: number, a: Who, at: Record<string, [Who, number, number]>, x: Partial<TableOpts> = {}): Table => {
  const rows = Array.from({ length: h }, () => '.'.repeat(w).split(''));
  rows[0][0] = 'A';
  for (const [k, [, cx, cy]] of Object.entries(at)) rows[cy][cx] = k;
  return put(rows.map((r) => r.join('')), { A: a, ...Object.fromEntries(Object.entries(at).map(([k, v]) => [k, v[0]])) }, x);
};
const PASS: [number, number] = [20, 15], CRIT: [number, number] = [20, 20];
const act = (t: Table, p: string, ...a: unknown[]): Table => t.act(`power:${P}${p}`, ...(a as never[]));
const conds = (t: Table, w: string): string[] => t.u(w).cond.map((c) => c.c);
const dmg = (t: Table, w: string): number => t.u(w).hpMax - t.u(w).hp;
const spd = (t: Table, w: string): number => speedOf(t.s, t.u(w), 'walk');
const d6 = (...r: number[]): [number, number][] => r.map((x) => [6, x]);
const boss = (t: Table, w: string): Table => t.set((s) => { const u = s.units[t.id(w)]; u.mon = { ...u.mon, boss: true } as never; });
const beast = (x: Partial<Who> = {}): Who => ({ m: 'mon.dire-wolf', group: 1, hp: 40, ...x });
const zombie = (x: Partial<Who> = {}): Who => ({ m: 'mon.zombie', group: 1, hp: 40, ...x });

describe('the audit of the Druidic Rituals of Tier 3', () => {
  it('pow.druidic.tempest-strike (7036): a Critical Cast adds one d6, and AV does not stop lightning', () => {
    const t = field(30, 1, mage(['tempest-strike']), { B: [foe({ av: 5 }), 24, 0] }).start('A');
    act(t.dice(CRIT, ...d6(1, 2, 3, 4, 5, 2)), 'tempest-strike', 'B');
    expect([dmg(t, 'B'), t.left]).toEqual([19, 0]);
  });
  it('pow.druidic.earthshaker (7042): whoever Dodges it suffers neither part, and it is Dodged one by one', () => {
    const t = field(20, 8, mage(['earthshaker']), { B: [foe({ ap: 1 }), 8, 2], C: [foe({ av: 2 }), 9, 3] }).start('A');
    act(t.say('react.dodge').dice(PASS, ...d6(1, 2, 3, 4), [20, 19]), 'earthshaker', { at: [9, 3] });
    expect([dmg(t, 'B'), conds(t, 'B'), dmg(t, 'C'), conds(t, 'C'), t.left]).toEqual([0, [], 10, ['prone'], 0]);
  });
  it('pow.druidic.weather-shift-blizzard (7048): a bow has Disadvantage at 13" and none at 12"', () => {
    for (const [x, roll, want] of [[13, [[8, 6], [8, 2]], 5], [12, [[8, 6]], 9]] as [number, [number, number][], number][]) {
      const t = field(30, 1, mage(['weather-shift-blizzard'], { plain: [3, 3, 0, 2], rec: { items: [{ e: 'wpn.longbow', q: 1 }] } }), { B: [foe(), x, 0] }).start('A');
      act(t.dice(PASS), 'weather-shift-blizzard');
      wield(t).dice(...roll).act('attack:0', 'B');
      expect([dmg(t, 'B'), t.left]).toEqual([want, 0]);
    }
  });
  it('pow.druidic.weather-shift-blizzard (7048): a later Weather Shift takes its place (5315)', () => {
    const t = field(20, 1, mage(['weather-shift-blizzard', 'weather-shift-heat-haze']), { B: [foe(), 3, 0] }).start('A');
    const was = spd(t, 'B');
    act(t.dice(PASS), 'weather-shift-blizzard');
    expect(was - spd(t, 'B')).toBe(4);
    act(t.dice(PASS), 'weather-shift-heat-haze');
    expect(spd(t, 'B')).toBe(was);
  });
  it('pow.druidic.volcano-bloom (7053): one roll for all, and whoever is immune to fire suffers nothing', () => {
    const t = field(20, 8, mage(['volcano-bloom']), { B: [foe({ rules: [`${FX}proof`] }), 8, 1], D: [pal(), 9, 2] }).start('A');
    act(t.dice(PASS, [8, 2], [8, 3], [8, 4]), 'volcano-bloom', { at: [9, 2] });
    expect([dmg(t, 'B'), dmg(t, 'D'), t.left]).toEqual([0, 11, 0]);
  });
  it('pow.druidic.primeval-barrier (7059): the die of a Critical Cast is for the first who touches it alone, and a Push counts', () => {
    const t = field(20, 12, mage(['primeval-barrier'], { rules: [`${FX}shove`] }), { B: [foe(), 3, 0], C: [foe({ ap: 3 }), 10, 4] }).start('A');
    act(t.dice(CRIT), 'primeval-barrier', { at: [6, 0], dir: t.sq(6, 1) });
    t.dice(...d6(3, 4, 2)).act(`ability:${FX}shove#act.go`, 'B');
    expect([dmg(t, 'B'), t.left]).toEqual([11, 0]);
    t.end().start('C').dice(...d6(1, 2)).move(7, 4);
    expect([dmg(t, 'C'), t.left]).toEqual([5, 0]);
  });
  it('pow.druidic.greater-renewal (7065): a Knocked Out ally rises, and nobody passes their maximum', () => {
    const t = field(30, 3, mage(['greater-renewal']), { B: [pal({ hp: 5 }), 10, 0], C: [pal(), 11, 0] }).set((s) => { s.units[1].hp = 0; s.units[1].cond.push({ c: 'knockedOut' } as never); s.units[2].hp = s.units[2].hpMax - 1; }).start('A');
    act(t.dice(PASS, [8, 4], [8, 5]), 'greater-renewal', { at: [10, 0] });
    expect([t.u('B').hp, dmg(t, 'C'), conds(t, 'B').includes('knockedOut')]).toEqual([11, 0, false]);
  });
  it('pow.druidic.avatar-of-the-wild (7071): two castings are one, a Power gets nothing, and the next round has none', () => {
    const t = field(20, 1, mage(['avatar-of-the-wild', 'tempest-strike'], { plain: [3, 3, 0, 2], rec: { items: [{ e: 'wpn.longsword', q: 1 }] } }), { B: [foe(), 1, 0] }).start('A');
    t.set((s) => { s.units[0].items[0].slot = undefined as never; s.units[0].weapons = []; });
    act(t.dice(PASS), 'avatar-of-the-wild');
    act(t.dice(PASS), 'avatar-of-the-wild');
    act(t.dice(PASS, ...d6(1, 1, 1, 1, 1)), 'tempest-strike', 'B');
    expect(dmg(t, 'B')).toBe(7);
    wield(t).dice([8, 5], [8, 4]).act('attack:0', 'B');
    expect([dmg(t, 'B'), t.left]).toEqual([19, 0]);
    wield(t.end().round().start('A')).dice([8, 5]).act('attack:0', 'B');
    expect([dmg(t, 'B'), t.left]).toEqual([27, 0]);
  });
  const quake = (hero: boolean): Table => {
    const t = field(30, 10, mage(['storm-shelter']), { B: [pal(), 8, 1], C: [pal(), 15, 1], E: [foe({ rec: { powers: [`${P}earthshaker`, `${P}tempest-strike`] }, ap: 5, nrg: 20 }), 20, 5] }).start('E');
    t.stop = hero;
    return t;
  };
  it('pow.druidic.storm-shelter (7076): an ally farther than 6" from the point has nothing of it', () => {
    const t = quake(true);
    // Both allies stand in the 6" square: B at 10, C at 15. The point is 6" beyond B.
    t.set((s) => { s.units[t.id('B')].sq = t.sq(10, 1); });
    t.dice(PASS, PASS, ...d6(3, 3, 3, 3), [8, 2], [8, 3]).act(`power:${P}earthshaker`, { at: [12, 2] });
    t.answer(t.ask!.options.find((o) => o.id.includes('storm-shelter'))!.id);
    t.decide({ n: t.ask!.n, act: { k: 'sel', sel: [{ sq: [t.sq(4, 1)] }] } });
    t.stop = false;
    while (t.ask && t.ask.domain !== 'act') t.answer('no');
    expect([dmg(t, 'B'), dmg(t, 'C'), t.left]).toEqual([5, 12, 0]);
  });
  it('pow.druidic.storm-shelter (7076): no offer against a Power with one target, nor for an area without an ally in it', () => {
    const t = quake(false);
    t.free().act(`power:${P}tempest-strike`, 'B').act(`power:${P}earthshaker`, { at: [25, 3] });
    expect(t.asked.flatMap((a) => a.options.map((o) => o.id)).filter((x) => x.includes('storm-shelter'))).toEqual([]);
  });
  it('pow.druidic.vengeance-of-thorns (7082): an archer too is Pushed directly away, and a blow against an ally alone offers nothing', () => {
    const t = field(14, 1, mage(['vengeance-of-thorns']), { D: [pal(), 1, 0], B: [armed(1, 'wpn.shortbow'), 6, 0] }).start('B');
    t.free().say('vengeance-of-thorns').act('attack:0', 'D');
    expect(t.u('A').nrg).toBe(30);
    const u = field(14, 1, mage(['vengeance-of-thorns']), { B: [armed(1, 'wpn.shortbow'), 6, 0] }).start('B');
    u.say('vengeance-of-thorns').dice([6, 4], PASS, ...d6(1, 2, 3)).act('attack:0', 'A');
    expect([dmg(u, 'A'), dmg(u, 'B'), u.u('B').sq, u.left]).toEqual([7, 8, u.sq(8, 0), 0]);
  });
  it('pow.druidic.vengeance-of-thorns (7082): a Monster that hits is Pushed out of its Engagement', () => {
    const t = field(14, 1, mage(['vengeance-of-thorns'], { hp: 40 }), { W: [zombie(), 1, 0] });
    t.say('vengeance-of-thorns').dice([6, 4], PASS, ...d6(1, 2, 3)).start('W');
    expect([dmg(t, 'A') > 0, dmg(t, 'W') > 0, t.u('W').sq, t.left]).toEqual([true, true, t.sq(3, 0), 0]);
  });
  it('pow.druidic.summon-bear-guardian (7088): a Maul that does no damage Pushes nobody, and a second casting removes the first bear', () => {
    const t = field(30, 4, mage(['summon-bear-guardian']), { B: [foe({ av: 20 }), 5, 0] }).start('A');
    act(t.dice(PASS), 'summon-bear-guardian', [4, 1]);
    act(t.dice(PASS), 'summon-bear-guardian', [4, 0]);
    expect(t.s.units.filter((u) => u.key === 'mon.summon.bear-guardian' && u.at === 'in')).toHaveLength(1);
    t.end().dice([8, 3], [8, 4]).act('nat:mon.summon.bear-guardian.maul', 'B');
    expect([dmg(t, 'B'), t.u('B').sq]).toEqual([0, t.sq(5, 0)]);
  });
  it('pow.druidic.summon-treant (7095): +2 AV for an allied Hero at 2" and not at 3", nor for an enemy, or for another Summon', () => {
    const t = field(30, 8, mage(['summon-treant', 'summon-dire-wolf'], { ap: 9 }), { D: [pal(), 9, 0], E: [pal(), 10, 1], B: [foe(), 4, 4] }).start('A');
    act(t.dice(PASS), 'summon-treant', [5, 0]);
    act(t.dice(PASS), 'summon-dire-wolf', [3, 0]);
    const tree = t.s.units.find((u) => u.key === 'mon.summon.treant')!, wolf = t.s.units.find((u) => u.key === 'mon.summon.dire-wolf')!;
    const col = tree.sq % t.s.map.w, av = (u: number): number => sum(t.s, 'av', u);
    // Huge: three squares wide, from `col`.
    t.set((s) => { s.units[t.id('D')].sq = t.sq(col + 4, 0); s.units[t.id('E')].sq = t.sq(col + 5, 0); s.units[t.id('B')].sq = t.sq(col, 3); });
    expect([av(t.id('D')), av(t.id('E')), av(t.id('B')), av(wolf.id)]).toEqual([2, 0, 0, 0]);
  });
  it('pow.druidic.summon-carrion-hounds (7102): each Hound is within 12" of the caster as well (5340), and the point may be where somebody stands', () => {
    const t = field(30, 8, mage(['summon-carrion-hounds']), { B: [foe(), 12, 0] }).start('A');
    t.stop = true;
    act(t.dice(PASS), 'summon-carrion-hounds', [12, 0]);
    const l: number[] = [];
    for (let i = 0; i < 2 && t.ask && t.ask.domain !== 'act'; i++) { l.push(...t.ask.options.filter((o) => !o.no).map((o) => Number(/\d+/.exec(o.id)?.[0]))); t.answer(t.ask.options.filter((o) => !o.no).at(-1)!.id); }
    const got = t.s.units.filter((u) => u.key === 'mon.summon.carrion-hound');
    expect(got).toHaveLength(2);
    for (const u of got) { const x = u.sq % t.s.map.w, y = Math.floor(u.sq / t.s.map.w); expect(Math.max(x, y) + Math.floor(Math.min(x, y) / 2)).toBeLessThanOrEqual(12); }
  });
  it('pow.druidic.weather-shift-galefront (7109): a Pull goes no farther, a Shift is movement, and the piece that they stand on does not count', () => {
    const t = put(['A.........', '..........', '....#.....', '..........', 'B.......dd'], { A: mage(['weather-shift-galefront']), B: foe({ ap: 4 }) }).start('A');
    act(t.dice(PASS), 'weather-shift-galefront');
    t.end().start('B').dice([20, 2]).move(2, 4);
    expect([conds(t, 'B'), t.left]).toEqual([[], 1]);
    t.shift(3, 3);
    expect([conds(t, 'B'), t.left]).toEqual([['prone'], 0]);
  });
  it('pow.druidic.weather-shift-galefront (7109): within a wide piece of ground alone there is no Check', () => {
    const t = put(['A.........', '..........', '..........', 'Bddd......', '.ddd......', '.ddd......'], { A: mage(['weather-shift-galefront']), B: foe({ ap: 4 }) }).start('A');
    act(t.dice(PASS), 'weather-shift-galefront');
    t.end().start('B').dice().move(2, 4);
    expect(conds(t, 'B')).toEqual([]);
  });
  it('pow.druidic.weather-shift-heat-haze (7114): at 13" a Power with one target rolls against Cover, and an Area of Effect does not', () => {
    const t = field(30, 8, mage(['weather-shift-heat-haze', 'tempest-strike', 'earthshaker']), { B: [foe(), 14, 1] }).start('A');
    act(t.dice(PASS), 'weather-shift-heat-haze');
    act(t.dice(PASS, ...d6(1, 2, 3, 4)), 'earthshaker', { at: [14, 2] });
    expect([dmg(t, 'B'), t.left]).toEqual([12, 0]);
    // 816: Cover is Disadvantage on the Check of the caster and on the base damage dice.
    act(t.dice([20, 19], PASS, ...d6(5, 5, 5, 5, 5, 1)), 'tempest-strike', 'B');
    // One die more, and the highest is dropped.
    expect([dmg(t, 'B'), t.left]).toEqual([12 + 23, 0]);
  });
  it('pow.druidic.monster-stampede (7119): a Knocked Out Hero is the nearest enemy that it sees, as in the normal script (7673)', () => {
    const t = field(40, 6, mage(['monster-stampede']), { W: [zombie(), 14, 1], P: [pal(), 18, 1], Q: [pal(), 14, 5] }).set((s) => { s.units[2].hp = 0; s.units[2].cond.push({ c: 'knockedOut' } as never); s.units[3].sq += 8; }).start('A');
    act(t.dice(PASS, [6, 3]), 'monster-stampede', 'W');
    expect([t.u('W').sq, dmg(t, 'Q')]).toEqual([t.sq(17, 1), 0]);
  });
  it('pow.druidic.monster-stampede (7119): it does not use up the activation, and the Group still attacks', () => {
    const t = field(30, 8, mage(['monster-stampede']), { W: [zombie(), 12, 1], P: [pal({ hp: 60 }), 17, 1] }).start('A');
    act(t.dice(PASS, [6, 3]), 'monster-stampede', 'W');
    expect(dmg(t, 'P')).toBe(5);
    t.end().dice([6, 4]).start('W');
    expect([dmg(t, 'P'), t.left]).toEqual([9, 0]);
  });
  it('pow.druidic.beast-commander (7125): "this round": a Group that did not activate is its own master in the next', () => {
    const asks = (later: boolean): boolean => {
      const t = field(30, 4, mage(['beast-commander']), { W: [beast(), 8, 0], P: [pal({ hp: 60 }), 14, 0] }).start('A');
      act(t.dice(PASS), 'beast-commander', 'W');
      t.end().free();
      if (later) { t.set((s) => { s.groups[0].awake = false; }); t.round(); t.set((s) => { s.groups[0].awake = true; }); }
      t.stop = true;
      t.start('W');
      return t.ask?.side === 0 && t.ask.u === t.id('W');
    };
    expect([asks(false), asks(true)]).toEqual([true, false]);
  });
  it('pow.druidic.maelstrom (7131): AV stops the damage of the Collision too, and an ally in the area is not Pulled', () => {
    const t = field(30, 12, mage(['maelstrom']), { B: [foe({ av: 2 }), 13, 4], E: [pal(), 12, 4], F: [pal(), 12, 3], G: [pal(), 12, 5] }).start('A');
    act(t.dice(PASS, ...d6(1, 2, 3), [6, 5]), 'maelstrom', { at: [10, 4] });
    expect([dmg(t, 'B'), t.u('B').sq, t.u('E').sq, dmg(t, 'E'), t.left]).toEqual([6 + 3, t.sq(13, 4), t.sq(12, 4), 0, 0]);
  });
  it('pow.druidic.wildfire-ring (7137): the die of a Critical Cast is for one roll, and two rings burn an enemy once a round', () => {
    const t = field(20, 20, mage(['wildfire-ring']), { B: [foe({ ap: 3 }), 15, 10], C: [foe({ ap: 3 }), 11, 10] }).set((s) => { s.units[0].sq = 9 * s.map.w + 9; }).start('A');
    act(t.dice(CRIT), 'wildfire-ring', { at: [9, 9] });
    act(t.dice(PASS), 'wildfire-ring', { at: [9, 9] });
    t.end().start('C').dice([8, 1], [8, 2], [8, 3], [8, 4]).move(15, 11);
    expect([dmg(t, 'C'), t.left]).toEqual([12, 0]);
    t.end().start('B').dice([8, 1], [8, 2], [8, 3]).move(11, 11);
    expect([dmg(t, 'B'), t.left]).toEqual([8, 0]);
  });
  it('pow.druidic.verdant-dominion (7143): it adds to Wild Dominion, whose name is another, and a Wildfire Ring laid under it has it', () => {
    const t = field(20, 20, mage(['verdant-dominion', 'wild-dominion', 'wildfire-ring', 'tempest-strike'], { ap: 9 }), { C: [foe({ ap: 3 }), 11, 10] }).set((s) => { s.units[0].sq = 9 * s.map.w + 9; }).start('A');
    act(t.dice(PASS), 'verdant-dominion');
    act(t.dice(PASS), 'wildfire-ring', { at: [9, 9] });
    act(t.dice(PASS), 'wild-dominion');
    t.free();
    t.end().start('C').move(15, 11);
    const roll = t.evs('damage').at(-1)!;
    expect(roll).toMatchObject({ type: 'fire' });
    expect(t.evs('damage')).toHaveLength(1);
    expect(dmg(t, 'C')).toBeGreaterThanOrEqual(3 + 1 + 1 + 2);
  });
  it("pow.druidic.natures-silence (7148): a Monster fails without a roll, and loses its AI Steps and abilities, but not its attack", () => {
    const run = (cast: boolean): Table => {
      const t = field(24, 8, mage(['natures-silence']), { W: [{ m: 'mon.green-dragon', group: 1 }, 12, 1], P: [pal({ hp: 90 }), 15, 1] }).start('A');
      if (cast) act(t.dice([20, 19], [20, 18]), 'natures-silence', { at: [12, 2] });
      return t.end().free().start('W');
    };
    const ai = run(true).evs('ai')[0], free = run(false).evs('ai')[0];
    expect([ai.none, free.none === 'rule', ai.by !== undefined]).toEqual(['rule', false, true]);
  });
  it("pow.druidic.natures-silence (7148): a Boss has Disadvantage on the first damage roll alone, and all is over with its next activation", () => {
    const t = boss(field(20, 8, mage(['natures-silence']), { W: [zombie(), 8, 1], P: [pal({ hp: 90 }), 9, 1] }), 'W').start('A');
    act(t.dice(PASS), 'natures-silence', { at: [9, 2] });
    t.dice([6, 5], [6, 2]).end();
    expect([dmg(t, 'P'), t.left]).toEqual([2, 0]);
    t.end().round().dice([6, 5]).start('W');
    expect([dmg(t, 'P'), t.left]).toEqual([7, 0]);
  });
  // The second audit: the corrections, each tried from another side.
  it('close: pow.druidic.primeval-barrier (7059): along the wall counts as touching it, an ally does not pay, and a new wall in the next round hurts anew', () => {
    const t = field(20, 12, mage(['primeval-barrier']), { B: [foe({ ap: 4, av: 2 }), 7, 1], D: [pal({ ap: 4 }), 9, 6] }).start('A');
    act(t.dice(CRIT, ...d6(3, 4, 2)), 'primeval-barrier', { at: [6, 0], dir: t.sq(6, 1) });
    t.end().start('D').move(7, 6);
    // R-10: B touches it as it rises, and not again in the same round.
    expect([dmg(t, 'B'), dmg(t, 'D')]).toEqual([9, 0]);
    t.end().start('B').move(7, 2).move(9, 2).move(7, 2);
    expect([dmg(t, 'B'), t.left]).toEqual([9, 0]);
    t.end().round().start('A');
    expect(t.s.zones).toHaveLength(0);
    t.set((s) => { s.units[0].ap = 9; s.units[0].nrg = 30; });
    act(t.dice(PASS, ...d6(3, 4)), 'primeval-barrier', { at: [6, 0], dir: t.sq(6, 1) });
    t.end().start('B').move(7, 3);
    expect([dmg(t, 'B'), t.left]).toEqual([16, 0]);
  });
  it('close: pow.druidic.summon-carrion-hounds (7102): no Hound where the caster has no LOS (5340), nor farther than 3" from the point, nor on somebody', () => {
    const t = put(['A......#....', '.......#....', '.....B.#....', '.......#....', '.......#....', '.......#....'], { A: mage(['summon-carrion-hounds']), B: foe() }).start('A');
    t.stop = true;
    act(t.dice(PASS), 'summon-carrion-hounds', [6, 1]);
    const at = t.ask!.options.filter((o) => !o.no).map((o) => Number(/\d+/.exec(o.id)?.[0])).filter((q) => !Number.isNaN(q)), xy = at.map((q) => [q % t.s.map.w, Math.floor(q / t.s.map.w)]);
    expect(at.length).toBeGreaterThan(4);
    expect(xy.filter(([x]) => x >= 7)).toEqual([]);
    expect(xy.filter(([x, y]) => { const a = Math.abs(x - 6), b = Math.abs(y - 1); return Math.max(a, b) + Math.min(a, b) / 2 > 3; })).toEqual([]);
    expect(at).not.toContain(t.sq(5, 2));
  });
  it('close: pow.druidic.monster-stampede (7119): the damage reaches a Knocked Out Hero who was the nearest, and not the other', () => {
    const t = field(40, 6, mage(['monster-stampede']), { W: [zombie(), 14, 1], P: [pal(), 18, 1], Q: [pal(), 24, 1] }).set((s) => { s.units[2].hp = 0; s.units[2].cond.push({ c: 'knockedOut' } as never); }).start('A');
    act(t.dice(PASS, [6, 3]), 'monster-stampede', 'W');
    expect([t.u('W').sq, t.evs('damage').length, dmg(t, 'Q'), t.left]).toEqual([t.sq(17, 1), 1, 0, 0]);
  });
  it('close: pow.druidic.monster-stampede (7119): who cannot move stays, and tramples only whoever is within 1", and another Group stays out of it', () => {
    const t = field(40, 6, mage(['monster-stampede']), { W: [zombie({ cond: { immobilized: true } }), 14, 1], V: [zombie({ cond: { immobilized: true } }), 14, 4], X: [zombie({ group: 2 }), 20, 4], P: [pal({ hp: 60 }), 15, 1] }).start('A');
    act(t.dice(PASS, [6, 3]), 'monster-stampede', 'V');
    expect([t.u('W').sq, t.u('V').sq, t.u('X').sq, dmg(t, 'P'), t.left]).toEqual([t.sq(14, 1), t.sq(14, 4), t.sq(20, 4), 5, 0]);
  });
  it('close: pow.druidic.monster-stampede (7119): among equals it goes for the lowest current HP, and AV stops blunt damage', () => {
    const t = field(40, 12, mage(['monster-stampede']), { W: [zombie(), 14, 5], P: [pal({ hp: 60 }), 18, 5], Q: [pal({ av: 1 }), 10, 5] }).set((s) => { s.units[3].hp = 30; }).start('A');
    act(t.dice(PASS, [6, 3]), 'monster-stampede', 'W');
    expect([t.u('W').sq, dmg(t, 'P'), t.u('Q').hp]).toEqual([t.sq(11, 5), 0, 26]);
  });
  it('close: pow.druidic.beast-commander (7125): it steers every Monster of the Group, each in one activation, and nobody after', () => {
    const t = field(30, 6, mage(['beast-commander']), { W: [beast(), 8, 0], V: [beast(), 8, 4], P: [pal({ hp: 90 }), 14, 0] }).start('A');
    act(t.dice(PASS), 'beast-commander', 'W');
    t.end().free();
    const asked = (w: string): boolean => { const n = t.asked.length; t.start(w).end(); return t.asked.slice(n).some((a) => a.side === 0 && a.u === t.id(w)); };
    expect([asked('W'), asked('V')]).toEqual([true, true]);
    t.round();
    expect([asked('W'), asked('V')]).toEqual([false, false]);
  });
  it('close: pow.druidic.beast-commander (7125): a Boss keeps its own mind, and has Disadvantage on its first attack damage roll instead (10165)', () => {
    const t = boss(field(30, 6, mage(['beast-commander']), { W: [beast(), 8, 0], P: [pal({ hp: 90 }), 9, 0] }), 'W').start('A');
    act(t.dice(PASS), 'beast-commander', 'W');
    // A Boss answers the end of the activation at once. Its Bite is 1d8 + 2 (7939), and the lower die counts.
    t.dice([8, 6], [8, 2]).end();
    expect(t.asked.some((a) => a.side === 0 && a.u === t.id('W'))).toBe(false);
    expect([dmg(t, 'P'), t.left]).toEqual([4, 0]);
  });
  it('close: pow.druidic.maelstrom (7131): nobody is drawn past the origin, whoever stands there stays, and reaching it is no Collision', () => {
    const t = field(30, 12, mage(['maelstrom']), { B: [foe(), 12, 5], }).start('A');
    act(t.dice(CRIT, ...d6(1, 2, 3, 4)), 'maelstrom', { at: [10, 5] });
    expect([t.u('B').sq, dmg(t, 'B'), t.left]).toEqual([t.sq(10, 5), 12, 0]);
    const u = field(30, 12, mage(['maelstrom']), { B: [foe(), 10, 5] }).start('A');
    act(u.dice(PASS, ...d6(1, 2, 3)), 'maelstrom', { at: [10, 5] });
    expect([u.u('B').sq, dmg(u, 'B'), u.left]).toEqual([u.sq(10, 5), 8, 0]);
  });
  it('close: pow.druidic.maelstrom (7131): the origin is the centre with every way of laying the square', () => {
    for (const rot of [1, 2, 3]) {
      const t = field(30, 14, mage(['maelstrom']), { B: [foe(), 12, 6] }).start('A');
      act(t.dice(PASS, ...d6(1, 2, 3)), 'maelstrom', { at: [10, 6], rot });
      expect([t.u('B').sq, dmg(t, 'B'), t.left]).toEqual([t.sq(10, 6), 8, 0]);
    }
  });
  it('close: pow.druidic.wildfire-ring (7137): a Push across the edge counts, and a step within it does not', () => {
    const t = field(20, 20, mage(['wildfire-ring'], { rules: [`${FX}shove`] }), { B: [foe(), 11, 9], C: [foe({ ap: 3 }), 10, 11] }).set((s) => { s.units[0].sq = 9 * s.map.w + 9; }).start('A');
    act(t.dice(CRIT), 'wildfire-ring', { at: [9, 9] });
    t.dice([8, 1], [8, 2], [8, 3], [8, 4]).act(`ability:${FX}shove#act.go`, 'B');
    expect([dmg(t, 'B'), t.u('B').sq, t.left]).toEqual([12, t.sq(13, 9), 0]);
    t.end().start('C').move(8, 11);
    expect(dmg(t, 'C')).toBe(0);
  });
  it('close: pow.druidic.wildfire-ring (7137): the caster chooses which of the central squares is their own (737), and no other square', () => {
    const cols = (rot: number): number[] => {
      const t = field(20, 20, mage(['wildfire-ring']), {}).set((s) => { s.units[0].sq = 9 * s.map.w + 9; }).start('A');
      expect(t.no(`power:${P}wildfire-ring`, { at: [10, 9] })).not.toBeNull();
      act(t.dice(PASS), 'wildfire-ring', { at: [9, 9], rot });
      const x = t.s.zones[0].cells.map((q) => q % t.s.map.w), y = t.s.zones[0].cells.map((q) => Math.floor(q / t.s.map.w));
      return [Math.min(...x), Math.max(...x), Math.min(...y), Math.max(...y)];
    };
    expect([0, 1, 2, 3].map(cols)).toEqual([[7, 12, 7, 12], [6, 11, 7, 12], [7, 12, 6, 11], [6, 11, 6, 11]]);
  });
});

describe('sweep 2: Wildfire Ring', () => {
  it('sweep pow.druidic.wildfire-ring (7141): a Large enemy that stands across the edge is in the area, and burns when the last of it has left', () => {
    const t = field(20, 20, mage(['wildfire-ring'], { rules: [`${FX}shove`] }), {}).set((s) => { s.units[0].sq = 9 * s.map.w + 9; });
    expect(t.s.units).toHaveLength(1);
    const rows = Array.from({ length: 20 }, (_, y) => Array.from({ length: 20 }, (_, x) => (x === 9 && y === 9 ? 'A' : (x === 12 || x === 13) && (y === 9 || y === 10) ? 'W' : '.')).join(''));
    const u = put(rows, { A: mage(['wildfire-ring'], { rules: [`${FX}shove`] }), W: { m: 'mon.dire-bear', hp: 90 } }).start('A');
    act(u.dice(PASS), 'wildfire-ring', { at: [9, 9] });
    expect(u.s.zones[0].cells.some((q) => q % u.s.map.w === 12)).toBe(true);
    u.dice([8, 1], [8, 2], [8, 3]).act(`ability:${FX}shove#act.go`, 'W');
    expect([dmg(u, 'W'), u.left]).toEqual([8, 0]);
  });
});
