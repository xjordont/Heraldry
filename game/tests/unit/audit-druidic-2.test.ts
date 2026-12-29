import { beforeAll, describe, expect, it } from 'vitest';
import { C, ready, table, type Table, type TableOpts, type Who } from '../kit.ts';
import { speedOf } from '../../src/engine/move.ts';

const FX = 'fx.audit-druidic-2.';
beforeAll(async () => {
  await ready('druidic-2', 'druidic-1', 'summons');
  C.addRule(`${FX}full`, `${FX}full`, { name: 'full', mods: [{ q: 'nrgMax', v: 20 }] });
  C.addRule(`${FX}proof`, `${FX}proof`, { name: 'proof', mods: [{ q: 'immune', v: 'ice poison' }] });
  C.addRule(`${FX}shove`, `${FX}shove`, { name: 'shove', acts: [{ id: 'go', cost: {}, target: [{ t: 'unit', who: 'any' }], do: [{ op: 'push', to: 'tgt', d: 2, from: 'self' }] }] });
  C.addRule(`${FX}burst`, `${FX}burst`, { name: 'burst', acts: [{ id: 'go', cost: {}, target: [{ t: 'unit', who: 'enemy' }], do: [{ op: 'damage', to: 'tgt', roll: '1d8', type: 'ice' }] }] });
  C.addRule(`${FX}bleed`, `${FX}bleed`, { name: 'bleed', acts: [{ id: 'go', cost: {}, target: [{ t: 'unit', who: 'any' }], do: [{ op: 'lose', to: 'tgt', roll: '2' }] }] });
});
const P = 'pow.druidic.';
/** SPI 2: a 15 passes a Casting Check. 9 AP, 9 NRG, and 20 HP. */
const mage = (p: string[], x: Partial<Who> = {}): Who => ({ plain: [0, 0, 0, 2], ap: 9, nrg: 9, lvl: 7, ...x, rules: [`${FX}full`, ...(x.rules ?? [])], rec: { powers: p.map((i) => P + i), ...x.rec } });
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
const boss = (t: Table, w: string): Table => t.set((s) => { const u = s.units[t.id(w)]; u.mon = { ...u.mon, boss: true } as never; });
const beast = (x: Partial<Who> = {}): Who => ({ m: 'mon.dire-wolf', group: 1, hp: 40, ...x });
const zombie = (x: Partial<Who> = {}): Who => ({ m: 'mon.zombie', group: 1, hp: 40, ...x });

describe('the audit of the Druidic Rituals of Tier 2', () => {
  it('pow.druidic.call-lightning (6909): "1 combatant" may be an ally, and AV does not stop lightning', () => {
    const t = field(10, 1, mage(['call-lightning']), { D: [pal({ av: 9 }), 4, 0] }).start('A');
    act(t.dice(PASS, [6, 1], [6, 2], [6, 3]), 'call-lightning', 'D');
    expect([dmg(t, 'D'), t.left]).toEqual([8, 0]);
  });
  it('pow.druidic.thorn-burst (6915): one roll for all, and the AV of each stops piercing damage for itself', () => {
    const t = field(24, 6, mage(['thorn-burst']), { B: [foe({ av: 3 }), 8, 1], C: [foe(), 9, 2] }).start('A');
    act(t.dice(PASS, [10, 4], [10, 5]), 'thorn-burst', { at: [8, 1] });
    expect([dmg(t, 'B'), dmg(t, 'C'), t.left]).toEqual([8, 11, 0]);
  });
  it('pow.druidic.spike-growth (6921): a Push into it is an entry, and the start of the activation after it is not a second time', () => {
    const t = field(20, 8, mage(['spike-growth'], { rules: [`${FX}shove`] }), { B: [foe({ ap: 3 }), 6, 0] }).start('A');
    act(t.dice(PASS), 'spike-growth', { at: [8, 0] });
    t.dice([8, 5]).act(`ability:${FX}shove#act.go`, 'B');
    expect([dmg(t, 'B'), t.u('B').sq, t.left]).toEqual([7, t.sq(8, 0), 0]);
    t.end().start('B');
    expect(dmg(t, 'B')).toBe(7);
  });
  it('pow.druidic.spike-growth (6921): each enemy has a first time of its own', () => {
    const t = field(20, 8, mage(['spike-growth']), { B: [foe({ ap: 3 }), 9, 2], C: [foe({ ap: 3 }), 10, 3] }).start('A');
    act(t.dice(PASS), 'spike-growth', { at: [8, 1] });
    t.end().dice([8, 5]).start('B').end().dice([8, 3]).start('C');
    expect([dmg(t, 'B'), dmg(t, 'C'), t.left]).toEqual([7, 5, 0]);
  });
  it('pow.druidic.wall-of-vines (6927): a Push that brings an enemy beside the wall touches it, and each enemy pays for itself', () => {
    const t = field(20, 12, mage(['wall-of-vines'], { rules: [`${FX}shove`] }), { B: [foe(), 3, 0], C: [foe({ ap: 3 }), 10, 4] }).start('A');
    act(t.dice(PASS), 'wall-of-vines', { at: [6, 0], dir: t.sq(6, 1) });
    t.dice([6, 4]).act(`ability:${FX}shove#act.go`, 'B');
    expect([dmg(t, 'B'), t.left]).toEqual([6, 0]);
    t.end().start('C').dice([6, 1]).move(7, 4);
    expect([dmg(t, 'C'), t.left]).toEqual([3, 0]);
  });
  it('pow.druidic.winter-bite (6933): the Speed falls although nothing got through, and two of them are one (500)', () => {
    const t = field(24, 1, mage(['winter-bite']), { B: [foe({ rules: [`${FX}proof`] }), 8, 0] }).start('A');
    const was = spd(t, 'B');
    act(t.dice(PASS, [8, 4], [8, 5]), 'winter-bite', 'B');
    expect([dmg(t, 'B'), was - spd(t, 'B')]).toEqual([0, 8]);
    act(t.dice(PASS, [8, 4], [8, 5]), 'winter-bite', 'B');
    expect(was - spd(t, 'B')).toBe(8);
  });
  it('pow.druidic.quicksand (6939): an enemy who only walks in keeps their Speed, and pays for Difficult Terrain', () => {
    const t = field(20, 8, mage(['quicksand']), { C: [foe({ ap: 3 }), 6, 2] }).start('A');
    act(t.dice(PASS), 'quicksand', { at: [8, 1] });
    t.end().start('C');
    const was = spd(t, 'C');
    // 5" of Speed: two squares of Difficult Terrain are 4", and a third is too far.
    expect(() => t.move(9, 2)).toThrow();
    t.move(8, 2);
    expect(spd(t, 'C')).toBe(was);
  });
  it('pow.druidic.renewal (6945): a Knocked Out ally rises, and the edge is 6" from the point', () => {
    const t = field(30, 3, mage(['renewal']), { B: [pal({ hp: 5 }), 16, 0], C: [pal({ hp: 5 }), 10, 1] })
      .set((s) => { s.units[2].hp = 0; s.units[2].cond.push({ c: 'knockedOut' } as never); }).start('A');
    act(t.dice(PASS, [8, 4]), 'renewal', { at: [10, 0] });
    expect([t.u('B').hp, t.u('C').hp, t.left]).toEqual([11, 6, 0]);
  });
  it('pow.druidic.pack-hunt (6951): both effects follow an ally who leaves the area, and none comes to one who walks in (R-210)', () => {
    const t = field(40, 3, mage(['pack-hunt']), { B: [armed(0, 'wpn.shortbow'), 10, 0], E: [armed(0), 20, 0], C: [foe(), 27, 2] }).start('A');
    const was = spd(t, 'E');
    act(t.dice(PASS), 'pack-hunt', { at: [10, 0] });
    t.end().start('B').move(17, 0).dice([6, 4]).act('attack:0', 'C');
    expect([dmg(t, 'C'), t.left]).toEqual([8, 0]);
    t.end().start('E').move(16, 0);
    expect(spd(t, 'E')).toBe(was);
  });
  it('pow.druidic.spore-cloud (6957): the Disadvantage does not touch the damage of a Power, and holds outside the cloud', () => {
    const t = field(20, 6, mage(['spore-cloud']), { B: [mage(['call-lightning'], { side: 1 }), 8, 1], D: [armed(1), 9, 1], C: [pal(), 8, 5] }).start('A');
    act(t.dice(PASS, [6, 1]), 'spore-cloud', { at: [8, 1] });
    t.end().start('B');
    act(t.dice(PASS, [6, 3], [6, 3], [6, 3]), 'call-lightning', 'C');
    expect([dmg(t, 'C'), t.left]).toEqual([11, 0]);
    t.end().start('D').move(9, 4).dice([10, 9], [10, 2]).act('attack:0', 'C');
    expect([dmg(t, 'C'), t.left]).toEqual([16, 0]);
  });
  it('pow.druidic.weather-shift-downpour (6963): it favours nobody: an enemy has the extra 1d4 too, and ice is left alone', () => {
    const t = field(20, 1, mage(['weather-shift-downpour'], { rules: [`${FX}burst`] }), { B: [mage(['call-lightning'], { side: 1, hp: 60 }), 10, 0] }).start('A');
    act(t.dice(PASS), 'weather-shift-downpour');
    t.dice([8, 5]).act(`ability:${FX}burst#act.go`, 'B');
    expect(t.evs('damage')[0]).toMatchObject({ type: 'ice' });
    t.end().start('B');
    act(t.dice(PASS, [6, 1], [6, 2], [6, 3], [4, 4]), 'call-lightning', 'A');
    expect([dmg(t, 'A'), t.left]).toEqual([12, 0]);
  });
  it('pow.druidic.stone-shell (6968): two castings do not add up (500)', () => {
    const t = put(['AB'], { A: mage(['stone-shell']), B: armed() }).start('A');
    act(t.dice(PASS), 'stone-shell');
    act(t.dice(PASS), 'stone-shell');
    t.end().start('B').dice([10, 6]).act('attack:0', 'A');
    expect(dmg(t, 'A')).toBe(7);
  });
  it("pow.druidic.roots-of-retaliation (6973): against a Reflex Attack, it ends with the activation in progress, the caster's own", () => {
    const t = put(['AB......'], { A: mage(['roots-of-retaliation'], { spd: 12 }), B: armed() }).start('A');
    t.say('react.reflex', 'roots-of-retaliation').dice([10, 6], [10, 6], PASS).move(4, 0);
    expect([dmg(t, 'A') > 0, conds(t, 'B').includes('immobilized'), t.left]).toEqual([true, true, 0]);
    t.end();
    expect(conds(t, 'B')).not.toContain('immobilized');
  });
  it('pow.druidic.roots-of-retaliation (6973): a Boss is not Immobilized', () => {
    const t = boss(put(['AW'], { A: mage(['roots-of-retaliation'], { hp: 60 }), W: zombie() }), 'W');
    t.free().say('roots-of-retaliation').start('W');
    expect(conds(t, 'W')).not.toContain('immobilized');
  });
  it("pow.druidic.natures-intercept (6979): a ranged attacker is Pushed too, away from the ally and not from the caster, and the AV is gone at the next attack", () => {
    const t = put(['....A...', '........', '..B..C..'], { A: mage(['natures-intercept']), B: armed(0), C: armed(1, 'wpn.shortbow') }).start('C');
    t.say('natures-intercept').dice(PASS, [6, 4]).act('attack:0', 'B');
    expect([dmg(t, 'B'), t.u('C').sq]).toEqual([5, t.sq(7, 2)]);
    t.end().start('C').dice([6, 4]).act('attack:0', 'B');
    expect(dmg(t, 'B')).toBe(12);
  });
  it('pow.druidic.summon-dire-wolf (6985): a second casting removes the first wolf, and two bites slow by 2" once', () => {
    const t = field(20, 3, mage(['summon-dire-wolf']), { B: [foe(), 6, 0] }).start('A');
    act(t.dice(PASS), 'summon-dire-wolf', [5, 0]);
    act(t.dice(PASS), 'summon-dire-wolf', [5, 1]);
    const w = t.s.units.filter((u) => u.key === 'mon.summon.dire-wolf' && u.at === 'in');
    expect(w.map((u) => u.sq)).toEqual([t.sq(5, 1)]);
    const was = spd(t, 'B');
    t.end().dice([8, 5], [8, 6], [8, 5]).act('nat:mon.summon.dire-wolf.bite', 'B').act('nat:mon.summon.dire-wolf.bite', 'B');
    expect(was - spd(t, 'B')).toBe(4);
  });
  it('pow.druidic.summon-great-hawk (6992): who suffered its Rake has no Reflex Attack when it leaves, and who did not has one', () => {
    const left = (raked: boolean): number => {
      const t = field(20, 4, mage(['summon-great-hawk']), { B: [armed(1), 6, 0] }).start('A');
      act(t.dice(PASS), 'summon-great-hawk', [4, 0]);
      t.end();
      if (raked) t.dice([6, 3]).act('nat:mon.summon.great-hawk.rake', 'B');
      t.free().say('react.reflex').move(0, 2);
      return t.evs('attack').length - (raked ? 1 : 0);
    };
    expect([left(true), left(false)]).toEqual([0, 1]);
  });
  it('pow.druidic.summon-thornwight (7000): a club that does no damage Pushes nobody', () => {
    const t = field(20, 3, mage(['summon-thornwight']), { B: [foe({ av: 12 }), 6, 0] }).start('A');
    act(t.dice(PASS), 'summon-thornwight', [5, 0]);
    t.end().dice([6, 3], [6, 4]).act('nat:mon.summon.thornwight.barbed-club', 'B');
    expect([dmg(t, 'B'), t.u('B').sq]).toEqual([0, t.sq(6, 0)]);
  });
  it('pow.druidic.monster-lure (7007): 12" from any Monster of the Group will do, and the lure is over the next round', () => {
    const t = field(60, 6, mage(['monster-lure']), { W: [zombie(), 10, 0], V: [zombie(), 20, 0], R: [foe({ hp: 60 }), 32, 0], P: [pal({ hp: 60 }), 12, 2] }).start('A');
    act(t.dice(PASS), 'monster-lure', 'W', 'P');
    t.end().free().start('V');
    // Toward P, whom the caster chose. RC532 7085: "Choose one visible enemy of that group within 12" of any Monster in that Group. When that group activates this round, that enemy is its Primary Target."
    expect(t.u('V').sq % t.s.map.w).toBe(17);
    t.end().round();
    expect(t.u('W').rules.some((r) => r.r.includes('monster-lure'))).toBe(false);
  });
  it('pow.druidic.beast-pacification (7013): the death of one of them by damage frees the others', () => {
    const t = field(30, 4, mage(['beast-pacification', 'call-lightning']), { W: [beast({ hp: 3 }), 8, 0], V: [beast(), 8, 2], P: [pal({ hp: 60 }), 9, 2] }).start('A');
    act(t.dice(PASS), 'beast-pacification', 'V');
    act(t.dice(PASS, [6, 2], [6, 2], [6, 2]), 'call-lightning', 'W');
    expect(t.u('W').at).not.toBe('in');
    t.end().free().start('V');
    expect(t.evs('attack').length).toBeGreaterThan(0);
  });
  it('pow.druidic.beast-pacification (7013): another Group is not pacified, and HP loss does not free the first', () => {
    const t = field(30, 5, mage(['beast-pacification'], { rules: [`${FX}bleed`] }), { W: [beast(), 8, 0], X: [beast({ group: 2 }), 8, 3], P: [pal({ hp: 60 }), 9, 0], Q: [pal({ hp: 60 }), 9, 3] }).start('A');
    act(t.dice(PASS), 'beast-pacification', 'W');
    t.act(`ability:${FX}bleed#act.go`, 'W');
    expect(t.u('W').hp).toBe(38);
    t.end().free().start('W');
    expect(t.evs('attack')).toHaveLength(0);
    t.end().start('X');
    expect(t.evs('attack').length).toBeGreaterThan(0);
  });
  it('pow.druidic.river-surge (7019): the centre is the origin square (R-193), so whoever stands just East of it is not Pushed West', () => {
    const t = field(24, 12, mage(['river-surge']), { B: [foe(), 10, 3] }).start('A');
    act(t.dice(PASS), 'river-surge', { at: [9, 3] });
    const ways = t.asked.find((a) => /^Push B/.test(a.title))?.options.map((o) => o.label) ?? [];
    expect(ways.filter((x) => /^(North|South)?west,/i.test(x))).toEqual([]);
    expect([t.u('B').sq, conds(t, 'B').includes('prone')]).toEqual([t.sq(14, 3), true]);
  });
  it('pow.druidic.river-surge (7019): a Boss is Pushed and Prone like anybody, and an ally stays', () => {
    const t = boss(field(24, 12, mage(['river-surge']), { W: [zombie(), 11, 3], D: [pal(), 8, 3] }), 'W').start('A');
    act(t.dice(PASS), 'river-surge', { at: [9, 3] });
    expect([t.u('W').sq, conds(t, 'W').includes('prone'), t.u('D').sq]).toEqual([t.sq(15, 3), true, t.sq(8, 3)]);
  });
  it('pow.druidic.wild-dominion (7025): one roll of healing for several allies has one more die, and an enemy druid has none', () => {
    const t = field(20, 3, mage(['wild-dominion', 'renewal']), { B: [pal({ hp: 5 }), 10, 0], C: [pal({ hp: 5 }), 11, 0], E: [mage(['call-lightning'], { side: 1 }), 10, 2] }).start('A');
    act(t.dice(PASS), 'wild-dominion');
    act(t.dice(PASS, [8, 4], [6, 5]), 'renewal', { at: [10, 0] });
    expect([t.u('B').hp, t.u('C').hp, t.left]).toEqual([16, 16, 0]);
    t.end().start('E');
    act(t.dice(PASS, [6, 1], [6, 2], [6, 3]), 'call-lightning', 'B');
    expect([t.u('B').hp, t.left]).toEqual([8, 0]);
  });
  it('pow.druidic.spike-growth (6921): a Critical Cast adds one die to one roll', () => {
    const t = field(20, 8, mage(['spike-growth']), { B: [foe({ ap: 3 }), 9, 2], C: [foe({ ap: 3 }), 10, 3] }).start('A');
    act(t.dice(CRIT), 'spike-growth', { at: [8, 1] });
    t.end().dice([8, 5], [8, 2]).start('B').end().dice([8, 3]).start('C');
    expect([dmg(t, 'B'), dmg(t, 'C'), t.left]).toEqual([9, 5, 0]);
  });
  it('pow.druidic.wall-of-vines (6927): the die of a Critical Cast is for the first who touches it alone', () => {
    const t = field(20, 12, mage(['wall-of-vines']), { B: [foe({ ap: 3 }), 10, 2], C: [foe({ ap: 3 }), 10, 4] }).start('A');
    act(t.dice(CRIT), 'wall-of-vines', { at: [6, 0], dir: t.sq(6, 1) });
    t.end().start('B').dice([6, 4], [6, 3]).move(7, 2).end().start('C').dice([6, 2]).move(7, 4);
    expect([dmg(t, 'B'), dmg(t, 'C'), t.left]).toEqual([9, 4, 0]);
  });
  it('pow.druidic.pack-hunt (6951): the bite of an allied Summon is a weapon attack (R-69, R-131)', () => {
    const t = field(20, 3, mage(['pack-hunt', 'summon-dire-wolf']), { B: [foe(), 6, 0] }).start('A');
    act(t.dice(PASS), 'summon-dire-wolf', [5, 0]);
    act(t.dice(PASS), 'pack-hunt', { at: [5, 0] });
    t.end().dice([8, 5]).act('nat:mon.summon.dire-wolf.bite', 'B');
    expect([dmg(t, 'B'), t.left]).toEqual([6, 0]);
  });
  it('pow.druidic.spike-growth (6921): two areas that are entered with one step hurt once', () => {
    const t = field(20, 8, mage(['spike-growth']), { C: [foe({ ap: 3 }), 6, 2] }).start('A');
    act(t.dice(PASS), 'spike-growth', { at: [8, 1] });
    act(t.dice(PASS), 'spike-growth', { at: [8, 1] });
    t.end().start('C').dice([8, 2]).move(7, 2);
    expect([dmg(t, 'C'), t.left]).toEqual([4, 0]);
  });
  // The second audit: the four corrections, each tried from another side.
  it('close: pow.druidic.spike-growth (6921): whoever stands there when it grows, and is Pushed out of it, has suffered nothing yet, and pays for the way back with the die of the Critical Cast', () => {
    const t = field(20, 8, mage(['spike-growth'], { rules: [`${FX}shove`] }), { B: [foe({ ap: 3 }), 9, 0] }).start('A');
    // The area is 7 to 10, and 11 is outside.
    act(t.dice(CRIT), 'spike-growth', { at: [8, 1] });
    t.act(`ability:${FX}shove#act.go`, 'B');
    expect([t.u('B').sq, dmg(t, 'B')]).toEqual([t.sq(11, 0), 0]);
    t.end().start('B');
    expect(dmg(t, 'B')).toBe(0);
    t.dice([8, 5], [8, 1]).move(10, 0).move(11, 0).move(10, 0);
    expect([dmg(t, 'B'), t.left]).toEqual([8, 0]);
  });
  it('close: pow.druidic.spike-growth (6921): "this round" alone, and a new casting in the next hurts anew', () => {
    const t = field(20, 8, mage(['spike-growth']), { B: [foe({ ap: 3 }), 9, 1] }).start('A');
    act(t.dice(PASS), 'spike-growth', { at: [8, 1] });
    t.end().dice([8, 5]).start('B').end().round();
    expect([dmg(t, 'B'), t.s.zones.length]).toEqual([7, 0]);
    t.start('A').set((s) => { s.units[0].ap = 9; s.units[0].nrg = 9; });
    act(t.dice(PASS), 'spike-growth', { at: [8, 1] });
    t.end().dice([8, 1]).start('B');
    expect([dmg(t, 'B'), t.left]).toEqual([10, 0]);
  });
  it('close: pow.druidic.wall-of-vines (6927): whoever stands beside it when it grows pays at once (R-10), once a round, and AV counts', () => {
    const t = field(20, 12, mage(['wall-of-vines']), { B: [foe({ ap: 4, av: 1 }), 7, 1], D: [pal({ ap: 4 }), 7, 5] }).start('A');
    act(t.dice(CRIT, [6, 4], [6, 3]), 'wall-of-vines', { at: [6, 0], dir: t.sq(6, 1) });
    t.end().start('D').move(7, 4);
    expect([dmg(t, 'B'), dmg(t, 'D')]).toEqual([8, 0]);
    t.end().start('B').move(7, 2).move(9, 2).move(7, 2);
    expect([dmg(t, 'B'), t.left]).toEqual([8, 0]);
    expect(t.evs('damage')[0]).toMatchObject({ type: 'slashing' });
  });
  it('close: pow.druidic.beast-pacification (7013): damage that AV swallows whole is none, and temporary HP do not hide what is', () => {
    const attacks = (x: Partial<Who>): number => {
      const t = field(30, 4, mage(['beast-pacification', 'thorn-burst']), { W: [beast(x), 8, 0], V: [beast(), 8, 3], P: [pal({ hp: 60 }), 8, 2] }).start('A');
      act(t.dice(PASS), 'beast-pacification', 'V');
      // The square is 5 to 8 across and ends at row 2, so W is the only enemy in it.
      act(t.dice(PASS, [10, 1], [10, 2]), 'thorn-burst', { at: [6, 0], rot: 0 });
      expect(dmg(t, 'V')).toBe(0);
      t.end().free().start('V');
      return t.evs('attack').length;
    };
    expect(attacks({ av: 9 })).toBe(0);
    expect(attacks({ thp: 30 })).toBeGreaterThan(0);
  });
  it('close: pow.druidic.beast-pacification (7013): no Reflex Attack either, damage from before the casting does not count (R-215), and the next round is free', () => {
    const t = field(30, 4, mage(['beast-pacification', 'call-lightning']), { W: [beast(), 8, 0], P: [pal({ hp: 60, ap: 3 }), 9, 0] }).start('A');
    act(t.dice(PASS, [6, 1], [6, 1], [6, 1]), 'call-lightning', 'W');
    act(t.dice(PASS), 'beast-pacification', 'W');
    t.set((s) => { s.units[t.id('W')].ap = 2; });
    t.end().free().start('P').move(12, 0).move(9, 0).end().start('W');
    expect(t.evs('attack')).toHaveLength(0);
    t.end().round().start('W');
    expect(t.evs('attack').length).toBeGreaterThan(0);
  });
  it('close: pow.druidic.river-surge (7019): from each side of the origin 4" straight away, and whoever is stopped is Prone all the same, without damage', () => {
    const t = field(24, 20, mage(['river-surge']), { B: [foe(), 8, 9], C: [foe(), 9, 8], D: [foe(), 11, 9], E: [foe(), 9, 11] }).start('A');
    act(t.dice(PASS), 'river-surge', { at: [9, 9] });
    expect(['B', 'C', 'D', 'E'].map((w) => t.u(w).sq)).toEqual([t.sq(4, 9), t.sq(9, 4), t.sq(15, 9), t.sq(9, 15)]);
    const u = put(['A.............', '..............', '.........B.#..', '..............', '..............'], { A: mage(['river-surge']), B: foe() }).start('A');
    act(u.dice(PASS), 'river-surge', { at: [8, 2] });
    expect([u.u('B').sq, conds(u, 'B').includes('prone'), dmg(u, 'B')]).toEqual([u.sq(10, 2), true, 0]);
  });
  it('close: pow.druidic.river-surge (7019): the origin is the centre with every way of laying the square', () => {
    for (const rot of [1, 2, 3]) {
      const t = field(24, 20, mage(['river-surge']), { B: [foe(), 10, 9], C: [foe(), 8, 9] }).start('A');
      act(t.dice(PASS), 'river-surge', { at: [9, 9], rot });
      expect([t.u('B').sq, t.u('C').sq]).toEqual([t.sq(14, 9), t.sq(4, 9)]);
    }
  });
  it('close: pow.druidic.river-surge (7019): whoever stands on the origin square is Pushed too, some way or other (R-193)', () => {
    const t = field(24, 20, mage(['river-surge']), { B: [foe(), 9, 9] }).start('A');
    act(t.dice(PASS), 'river-surge', { at: [9, 9] });
    expect([t.u('B').sq === t.sq(9, 9), conds(t, 'B').includes('prone')]).toEqual([false, true]);
  });
});
