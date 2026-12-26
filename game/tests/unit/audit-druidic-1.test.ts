import { beforeAll, describe, expect, it } from 'vitest';
import { C, legal, ready, table, type Table, type TableOpts, type Who } from '../kit.ts';

const FX = 'fx.audit-druidic-1.';
beforeAll(async () => {
  await ready('druidic-1', 'psychic-1', 'summons');
  C.addRule(`${FX}full`, `${FX}full`, { name: 'full', mods: [{ q: 'nrgMax', v: 20 }] });
  C.addRule(`${FX}proof`, `${FX}proof`, { name: 'proof', mods: [{ q: 'immune', v: 'fire piercing' }] });
  C.addRule(`${FX}guard`, `${FX}guard`, { name: 'guard', reacts: [{ id: 'guard', on: 'declare', cost: { ap: 1 }, protects: 'choose', who: 'ally', if: 'trig.attack', effect: { k: 'reduce', roll: '3' } }] });
  C.addRule(`${FX}step`, `${FX}step`, { name: 'step', acts: [{ id: 'go', name: 'go', cost: {}, do: [{ op: 'shift', who: 'self', d: 3 }] }] });
});
const P = 'pow.druidic.';
/** The casting ability is 2: a 15 passes a Casting Check, and a 2 fails it. 9 AP, 9 NRG, and 20 HP. */
const mage = (p: string[], x: Partial<Who> = {}): Who => ({ plain: [0, 0, 0, 2], ap: 9, nrg: 9, lvl: 3, ...x, rules: [`${FX}full`, ...(x.rules ?? [])], rec: { powers: p.map((i) => (i.startsWith('pow.') ? i : P + i)), ...x.rec } });
const foe = (x: Partial<Who> = {}): Who => ({ plain: [0, 0, 0, 0], side: 1, hp: 60, ap: 0, ...x });
/** STR 3 and DEX 3. A Longsword is 1d10, and a Shortbow 1d6. */
const armed = (side: 0 | 1 = 1, item = 'wpn.longsword', x: Partial<Who> = {}): Who => ({ plain: [3, 3, 0, 0], side, hp: 60, ap: 4, rec: { items: [{ e: item, q: 1 }] }, ...x });
const put = (rows: string[], who: Record<string, Who>, x: Partial<TableOpts> = {}): Table => table({ rows, who, ...x }).set((s) => { for (const u of s.units) delete u.x?.martial; });
const PASS: [number, number] = [20, 15], FAIL: [number, number] = [20, 2];
const act = (t: Table, p: string, ...a: unknown[]): Table => t.act(`power:${P}${p}`, ...(a as never[]));
const no = (t: Table, p: string, ...a: unknown[]): string | null => t.no(`power:${P}${p}`, ...(a as never[]));
const conds = (t: Table, w: string): string[] => t.u(w).cond.map((c) => c.c);
const dmg = (t: Table, w: string): number => t.u(w).hpMax - t.u(w).hp;
const ids = (t: Table): string[] => t.ask!.options.filter((o) => !o.no).map((o) => o.id);
/** Where a question about a granted path can lead. */
const reach = (t: Table): Set<number> => {
  const q = t.ask!, u = t.s.units[q.u], out = new Set<number>();
  for (let i = 0, n = 1; i < n; i++) { const p = legal.somePath(t.s, u, q.ctx, (len) => { n = len; return i; }); if (p) out.add(p.at(-1)![0]); }
  return out;
};
const boss = (t: Table, w: string): Table => t.set((s) => { const u = s.units[t.id(w)]; u.mon = { ...u.mon, boss: true } as never; });
const WOLF: Who = { m: 'mon.dire-wolf' }, OGRE: Who = { m: 'mon.ogre' };

const way = (t: Table, x: number, y: number): unknown => { const q = t.ask!; for (let i = 0, n = 1; i < n; i++) { const p = legal.somePath(t.s, t.s.units[q.u], q.ctx, (len) => { n = len; return i; }); if (p && p.at(-1)![0] === t.sq(x, y)) return p; } return null; };

describe('the audit of the Druidic Rituals', () => {
  it('pow.druidic.thorn-shot (6739): a Monster is Pulled without a roll, also when nothing got through', () => {
    const t = put(['A....W', 'B.....'], { A: mage(['thorn-shot']), W: WOLF, B: foe() }).set((s) => { s.units[1].rules.push({ r: `${FX}proof`, id: s.nextId++, own: -1 }); }).start('A');
    act(t.dice(PASS, [8, 4]), 'thorn-shot', 'W');
    expect([dmg(t, 'W'), t.u('W').sq, t.left]).toEqual([0, t.sq(4, 0), 0]);
  });
  it('pow.druidic.trail-sign (6745): the area reaches 3" from its point and no farther', () => {
    const t = put(Array.from({ length: 9 }, (_, i) => (i ? '...............' : 'A..............')), { A: mage(['trail-sign']) }).start('A');
    act(t.dice(PASS), 'trail-sign', [6, 4]);
    const z = t.s.zones[0].cells;
    expect([[9, 4], [3, 4], [6, 1], [6, 7], [10, 4], [9, 1]].map(([x, y]) => z.includes(t.sq(x, y)))).toEqual([true, true, true, true, false, false]);
  });
  it('pow.druidic.falcon-eye (6751): the Cover of Darkness is ignored too (R-219), and a Power in between does not use it up', () => {
    const bow = { ap: 9, nrg: 9, rules: [`${FX}full`], rec: { items: [{ e: 'wpn.shortbow', q: 1 }], powers: [`${P}falcon-eye`, `${P}thorn-dart`] } };
    const t = put(['A...B'], { A: armed(0, 'wpn.shortbow', bow), B: foe() }, { dark: true }).start('A');
    act(t.dice(PASS), 'falcon-eye');
    t.dice([6, 4]).act('attack:0', 'B');
    expect([dmg(t, 'B'), t.left]).toEqual([7, 0]);
    const u = put(['ACB', '.D.'], { A: armed(0, 'wpn.shortbow', bow), B: foe(), C: foe(), D: foe() }).start('A');
    act(u.dice(PASS), 'falcon-eye');
    act(u.dice([20, 18], [10, 4]), 'thorn-dart', 'C');
    u.dice([6, 4]).act('attack:0', 'B');
    expect([dmg(u, 'B'), u.left]).toEqual([7, 0]);
  });
  it('pow.druidic.vine-lash (6759): one who is adjacent already is not Pulled, and SPI adds nothing', () => {
    const t = put(['AB'], { A: mage(['vine-lash']), B: foe() }).start('A');
    act(t.dice(PASS, [8, 4], [20, 2]), 'vine-lash', 'B');
    expect([dmg(t, 'B'), t.left]).toEqual([5, 0]);
    expect(t.u('B').sq).toBe(t.sq(1, 0));
    expect(t.evs('damage')[0]).toMatchObject({ type: 'piercing' });
  });
  it('pow.druidic.verdant-touch (6765): which of the conditions goes is chosen, and no other kind can', () => {
    const t = put(['AB'], { A: mage(['verdant-touch']), B: mage([], { side: 0, cond: { bleeding: true, burning: true, poisoned: 4, slowed: true } }) }).start('A');
    t.stop = true;
    act(t.dice(PASS), 'verdant-touch', 'B');
    expect(t.ask!.options.map((o) => o.label).join(' ')).not.toMatch(/Slowed/);
    expect(t.ask!.options.filter((o) => /Bleeding|Burning|Poisoned/.test(o.label))).toHaveLength(3);
    t.answer(t.ask!.options.find((o) => /Poisoned/.test(o.label))!.id);
    expect([conds(t, 'B').sort(), t.u('B').thp]).toEqual([['bleeding', 'burning', 'slowed'], 2]);
  });
  it('pow.druidic.pebble-ward (6771): damage that AV does not meet leaves it for the next', () => {
    const t = put(['AB'], { A: mage(['pebble-ward']), B: armed(1, 'wpn.longsword', { ap: 9, nrg: 9, rules: [`${FX}full`], rec: { items: [{ e: 'wpn.longsword', q: 1 }], powers: ['pow.psychic.mind-needle'] } }) }).start('A');
    act(t.dice(PASS), 'pebble-ward', 'A');
    t.end().start('B').dice([20, 18], [6, 4]).act('power:pow.psychic.mind-needle', 'A');
    expect(dmg(t, 'A')).toBe(4);
    t.dice([10, 6]).act('attack:0', 'A');
    expect(dmg(t, 'A')).toBe(10);
  });
  it('pow.druidic.thorn-dart (6781): a failed Casting Check does nothing and still costs 2 AP and 2 NRG', () => {
    const t = put(['A...B'], { A: mage(['thorn-dart']), B: foe() }).start('A');
    act(t.dice(FAIL), 'thorn-dart', 'B');
    expect([dmg(t, 'B'), t.u('A').ap, t.u('A').nrg, t.u('A').hp]).toEqual([0, 7, 7, 20]);
  });
  it('pow.druidic.thorn-lash (6787): the Pull ends beside the caster', () => {
    const t = put(['A.B'], { A: mage(['thorn-lash']), B: foe() }).start('A');
    act(t.dice(PASS, [8, 5]), 'thorn-lash', 'B');
    expect([t.u('B').sq, dmg(t, 'B')]).toEqual([t.sq(1, 0), 7]);
  });
  it('pow.druidic.entangling-roots (6793): Monsters fail without a roll, and a Boss is not Immobilized', () => {
    const t = boss(put(['A......', '...WB..', '.......', '.......'], { A: mage(['entangling-roots']), W: WOLF, B: OGRE }), 'B').start('A');
    act(t.dice([20, 15], [20, 15]), 'entangling-roots', { at: [3, 1] });
    // The Ogre's Level 6 is above the caster's 3, so the Casting Check has Disadvantage.
    expect([conds(t, 'W').includes('immobilized'), conds(t, 'B').includes('immobilized'), t.left]).toEqual([true, false, 0]);
  });
  it('pow.druidic.ironbark (6799): it adds to the Pebble Ward', () => {
    const t = put(['AB'], { A: mage(['ironbark', 'pebble-ward']), B: armed() }).start('A');
    act(t.dice(PASS), 'ironbark', 'A');
    act(t.dice(PASS), 'pebble-ward', 'A');
    t.end().start('B').dice([10, 6]).act('attack:0', 'A');
    expect(dmg(t, 'A')).toBe(5);
  });
  it('pow.druidic.regrowth (6805): never above Max HP, and a Critical Cast restores 1d6 more', () => {
    const t = put(['AB'], { A: mage(['regrowth']), B: mage([], { side: 0, hp: 2 }) }).start('A');
    act(t.dice([20, 20], [6, 3], [10, 6]), 'regrowth', 'B');
    expect([t.u('B').hp, t.left]).toEqual([13, 0]);
    act(t.dice(PASS, [10, 10]), 'regrowth', 'B');
    expect(t.u('B').hp).toBe(20);
  });
  it('pow.druidic.fog-bank (6811): it blocks what goes through, and no movement', () => {
    const t = put(['A.......B', '.........', '.........', '.........'], { A: mage(['fog-bank', 'thorn-dart'], { spd: 6 }), B: foe() }).start('A');
    act(t.dice(PASS), 'fog-bank', { at: [3, 1] });
    expect(t.s.zones[0].cells).toHaveLength(16);
    expect(no(t, 'thorn-dart', 'B')).not.toBeNull();
    t.move(6, 0);
    expect(no(t, 'thorn-dart', 'B')).toBeNull();
  });
  it('pow.druidic.mud-patch (6817): 25 squares, and an enemy pays for them as well', () => {
    const t = put(Array.from({ length: 7 }, (_, i) => (i ? '..........' : 'A........B')), { A: mage(['mud-patch']), B: foe({ ap: 3 }) }).start('A');
    act(t.dice(PASS), 'mud-patch', { at: [5, 3] });
    expect(t.s.zones[0].cells).toHaveLength(25);
    t.end().start('B').dice([20, 1]).free();
    expect(() => t.move(5, 1)).toThrow();
  });
  it('pow.druidic.weather-shift-blue-skies (6823): enemies shoot 2" farther as well, melee does not reach farther, and a failed cast changes nothing', () => {
    const t = put([`A${'.'.repeat(12)}B`, '.', 'C'], { A: mage(['weather-shift-blue-skies']), B: armed(1, 'wpn.shortbow'), C: armed() }).start('B');
    expect(t.no('attack:0', 'A')).not.toBeNull();
    t.end().start('A');
    act(t.dice(FAIL), 'weather-shift-blue-skies');
    t.end().start('B');
    expect(t.no('attack:0', 'A')).not.toBeNull();
    t.end().round().start('A');
    act(t.dice(PASS), 'weather-shift-blue-skies');
    t.end().start('B');
    expect(t.no('attack:0', 'A')).toBeNull();
    t.end().start('C');
    expect(t.no('attack:0', 'A')).not.toBeNull();
  });
  it('pow.druidic.summon-sprite (6828): a failed cast places nothing', () => {
    const t = put(['A....'], { A: mage(['summon-sprite']) }).start('A');
    act(t.dice(FAIL), 'summon-sprite', [2, 0]);
    expect([t.s.units.length, t.u('A').ap, t.u('A').nrg]).toEqual([1, 7, 7]);
  });
  it("pow.druidic.summon-sprite (6828): its Needle at 6\" gives Disadvantage on attack damage rolls, and at 7\" does not", () => {
    const needle = (gap: number): Table => {
      const t = put([`A${'.'.repeat(12)}`, `.${'.'.repeat(gap)}B`, 'D'], { A: mage(['summon-sprite'], { hp: 40 }), B: armed(1, 'wpn.shortbow'), D: mage([], { side: 0, hp: 40 }) }).start('A');
      act(t.dice(PASS), 'summon-sprite', [1, 1]);
      t.end().dice([4, 3]).act('nat:mon.summon.sprite.needle', 'B').end();
      expect(dmg(t, 'B')).toBe(3);
      return t.start('B').dice([6, 5], [6, 2]).act('attack:0', 'D');
    };
    expect(needle(6).left).toBe(0);
    expect(needle(7).left).toBe(1);
  });
  it("pow.druidic.predators-focus (6836): an ally who has acted keeps it into the next round, and a Power of theirs does not use it", () => {
    const t = put(['A..', 'CB.'], { A: mage(['predators-focus']), B: foe(), C: armed(0, 'wpn.longsword', { nrg: 9, ap: 9, rules: [`${FX}full`], rec: { items: [{ e: 'wpn.longsword', q: 1 }], powers: ['pow.psychic.mind-needle'] } }) }).start('C').end().start('A');
    act(t.dice(PASS), 'predators-focus', 'C');
    t.end().round().start('C').dice([20, 15], [6, 4]).act('power:pow.psychic.mind-needle', 'B');
    expect(dmg(t, 'B')).toBe(4);
    t.dice([10, 6], [6, 4]).act('attack:0', 'B');
    expect([dmg(t, 'B'), t.left]).toEqual([17, 0]);
  });
  it("pow.druidic.rivers-veil (6842): a shot at somebody else does not use it up, and the second shot at the target is plain", () => {
    const t = put(['A...B', 'D....', '....C'], { A: mage(['rivers-veil'], { hp: 40 }), D: mage([], { side: 0 }), B: armed(1, 'wpn.shortbow'), C: armed(1, 'wpn.shortbow') }).start('A');
    act(t.dice(PASS), 'rivers-veil', 'A');
    t.end().start('B').dice([6, 3]).act('attack:0', 'D');
    t.end().start('C').dice([6, 5], [6, 2]).act('attack:0', 'A');
    expect([dmg(t, 'A'), t.left]).toEqual([5, 0]);
    t.end().round().start('C').dice([6, 5]).act('attack:0', 'A');
    expect(dmg(t, 'A')).toBe(13);
  });
  it('pow.druidic.gust (6848): only the pushed one suffers from a Collision with somebody else', () => {
    const t = put(['AB.C..'], { A: mage(['gust']), B: foe(), C: foe() }).start('A');
    act(t.dice(PASS, [4, 3]), 'gust', 'B');
    expect([dmg(t, 'B'), dmg(t, 'C'), t.u('B').sq, t.u('C').sq]).toEqual([5, 0, t.sq(2, 0), t.sq(3, 0)]);
  });
  it('pow.druidic.earthen-spike (6854): Prone needs neither damage nor a Check', () => {
    const t = put(['A...B'], { A: mage(['earthen-spike']), B: foe({ rules: [`${FX}proof`] }) }).start('A');
    act(t.dice(PASS, [8, 4]), 'earthen-spike', 'B');
    expect([dmg(t, 'B'), conds(t, 'B'), t.left]).toEqual([0, ['prone'], 0]);
  });
  it('pow.druidic.tanglefoot (6860): a Boss is shaken in place of Immobilized', () => {
    const t = boss(put(['A...B'], { A: mage(['tanglefoot'], { lvl: 9 }), B: OGRE }), 'B').start('A');
    act(t.dice(PASS), 'tanglefoot', 'B');
    expect([conds(t, 'B').includes('immobilized'), t.u('B').mon?.shaken]).toEqual([false, true]);
  });
  it('pow.druidic.primal-reflex (6866): a failed Casting Check gives neither AV nor a Shift, and is paid for', () => {
    const t = put(['AB..', '....'], { A: mage(['primal-reflex']), B: armed() }).start('B').say('primal-reflex');
    t.dice(FAIL, [10, 6]).act('attack:0', 'A');
    expect([dmg(t, 'A'), t.u('A').sq, t.u('A').nrg, t.u('A').ap, t.asked.some((a) => /Shift/.test(a.title))]).toEqual([9, t.sq(0, 0), 8, 8, false]);
  });
  it('pow.druidic.primal-reflex (6866): it is the one protective Reaction of its caster (1449)', () => {
    const t = put(['AB', 'D.'], { A: mage(['primal-reflex']), B: armed(), D: mage([], { side: 0, rules: [`${FX}guard`] }) }).start('B').say('primal-reflex', 'guard');
    t.stop = false;
    t.dice(PASS, [10, 6]).act('attack:0', 'A');
    expect([dmg(t, 'A'), t.u('A').ap + t.u('D').ap]).toEqual([7, 17]);
  });
  it("pow.druidic.natures-grasp (6872): a Boss that goes on suffers it once for one Move (1439)", () => {
    const t = boss(put(['A.................', '.............B....'], { A: mage(['natures-grasp']), B: foe({ ap: 3 }) }), 'B').start('B').say('natures-grasp', 'natures-grasp', 'natures-grasp');
    t.dice(PASS, [4, 3]);
    t.move(9, 1);
    expect([dmg(t, 'B'), t.u('B').sq, t.u('A').nrg]).toEqual([5, t.sq(9, 1), 7]);
  });
  it("pow.druidic.natures-grasp (6872): neither a Push into range nor a teleport sets it off, and after a failed cast the enemy goes on", () => {
    const t = put(['A.............B..C'], { A: mage(['natures-grasp']), B: mage(['pow.psychic.astral-step'], { side: 1 }), C: mage(['pow.psychic.telekinetic-pull'], { side: 0 }) }).start('B').say('natures-grasp');
    t.stop = true;
    t.dice(PASS).act('power:pow.psychic.astral-step');
    t.answer(String(t.sq(10, 0)));
    expect([t.u('A').nrg, t.u('B').sq]).toEqual([9, t.sq(10, 0)]);
    const u = put(['A.................', '.............B....'], { A: mage(['natures-grasp']), B: foe({ ap: 3 }) }).start('B').say('natures-grasp');
    u.dice(FAIL).move(9, 1);
    expect([dmg(u, 'B'), u.u('B').sq, u.u('A').nrg]).toEqual([0, u.sq(9, 1), 7]);
  });
  it("pow.druidic.natures-grasp (6872): a Shift is stopped in the space where it comes within range (R-207)", () => {
    const t = put(['A.............B...'], { A: mage(['natures-grasp']), B: foe({ ap: 3, rules: [`${FX}step`] }) }).start('B').say('natures-grasp');
    // A Shift of 3" from 14" away. The second inch leads to 12", and it is stopped there.
    t.stop = true;
    t.dice(PASS, [4, 3]).act(`ability:${FX}step#act.go`);
    t.stop = false;
    t.decide({ n: t.ask!.n, act: { k: 'shift', path: way(t, 11, 0) as never } });
    expect(dmg(t, 'B')).toBe(5);
    expect(t.u('B').sq).toBe(t.sq(12, 0));
  });
  it('pow.druidic.seedbomb (6878): one roll for all, and a failed cast does nothing', () => {
    const t = put(['A.....', '...BC.', '......'], { A: mage(['seedbomb']), B: foe(), C: foe() }).start('A');
    act(t.dice(FAIL), 'seedbomb', { at: [3, 1] });
    expect(dmg(t, 'B')).toBe(0);
    act(t.dice(PASS, [8, 6]), 'seedbomb', { at: [4, 1] });
    expect([dmg(t, 'B'), dmg(t, 'C'), t.left]).toEqual([0, 8, 0]);
  });
  it('pow.druidic.summon-burrow-badger (6884): its Bite is 1d6 piercing, and a target that it damages is 2" slower', async () => {
    const { speedOf } = await import('../../src/engine/move.ts');
    const t = put(['A.B', '...'], { A: mage(['summon-burrow-badger']), B: foe() }).start('A');
    act(t.dice(PASS), 'summon-burrow-badger', [1, 0]);
    const was = speedOf(t.s, t.u('B'), 'walk');
    t.end().dice([6, 4]).act('nat:mon.summon.burrow-badger.bite', 'B');
    expect([dmg(t, 'B'), was - speedOf(t.s, t.u('B'), 'walk')]).toEqual([4, 4]);
    t.end().round();
    expect(speedOf(t.s, t.u('B'), 'walk')).toBe(was);
  });
  it('pow.druidic.bramble-ward (6892): an attack that gets nothing through leaves it, and the natural attack of a Monster sets it off', () => {
    const t = put(['.A.', 'CB.'], { A: mage(['bramble-ward']), B: mage([], { side: 0, hp: 60, av: 9 }), C: armed() }).start('A');
    act(t.dice(PASS), 'bramble-ward', 'B');
    t.end().start('C').dice([10, 6]).act('attack:0', 'B');
    expect([dmg(t, 'B'), dmg(t, 'C')]).toEqual([0, 0]);
    t.set((s) => { s.units[1].av = 0; }).dice([10, 6], [10, 6], [6, 4]).act('attack:0', 'B');
    expect([dmg(t, 'C'), t.left]).toEqual([6, 0]);
  });
  it('pow.druidic.wild-step (6898): one who is Immobilized goes nowhere', () => {
    const t = put(['A......'], { A: mage(['wild-step'], { cond: { immobilized: true } }) }).start('A');
    t.stop = true;
    if (no(t, 'wild-step') === null) act(t.dice(PASS), 'wild-step');
    expect([t.ask!.point, t.u('A').sq]).toEqual(['act', t.sq(0, 0)]);
  });
});

describe('the second audit of the Druidic Rituals', () => {
  it('pow.druidic.primal-reflex (6866): the Shift is 2" and no more, and the AV does not last until the next attack', () => {
    const t = put(['B...A....'], { A: mage(['primal-reflex']), B: armed(1, 'wpn.shortbow') }).start('B');
    t.stop = true;
    t.dice(PASS, [6, 4]).act('attack:0', 'A');
    t.answer(t.ask!.options.find((o) => o.id.includes('primal'))!.id);
    // A diagonal costs a Shift 1" (1343), so it is every space of columns 2 to 6 and the rows 0 to 2 but their own.
    const w = t.s.map.w;
    expect([reach(t).size, [...reach(t)].every((q) => Math.abs((q % w) - 4) <= 2 && Math.floor(q / w) <= 2)]).toEqual([14, true]);
    t.stop = false;
    t.decide({ n: t.ask!.n, act: { k: 'shift', path: way(t, 6, 0) as never } });
    // 4 + DEX 3 - 2 AV.
    expect([dmg(t, 'A'), t.u('A').sq]).toEqual([5, t.sq(6, 0)]);
    t.dice([6, 4], [6, 4]).act('attack:0', 'A');
    expect([dmg(t, 'A'), t.left]).toEqual([12, 0]);
  });
  it('pow.druidic.primal-reflex (6866): one who is Immobilized has the AV and stays', () => {
    const t = put(['AB..', '....'], { A: mage(['primal-reflex'], { cond: { immobilized: true } }), B: armed() }).start('B').say('primal-reflex');
    t.dice(PASS, [10, 6]).act('attack:0', 'A');
    expect([dmg(t, 'A'), t.u('A').sq, t.left]).toEqual([7, t.sq(0, 0), 0]);
  });
  it("pow.druidic.natures-grasp (6872): a Move is stopped at 12\", and one that leaves the range or comes along behind a wall is not answered", () => {
    const t = put(['A.............B...'], { A: mage(['natures-grasp']), B: foe({ ap: 3 }) }).start('B').say('natures-grasp');
    t.dice(PASS, [4, 3]).move(10, 0);
    expect([dmg(t, 'B'), t.u('B').sq, t.left]).toEqual([5, t.sq(12, 0), 0]);
    const out = put(['A...........B.....'], { A: mage(['natures-grasp']), B: foe({ ap: 3 }) }).start('B').say('natures-grasp').move(15, 0);
    expect([out.u('A').nrg, out.u('B').sq]).toEqual([9, out.sq(15, 0)]);
    const wall = put(['A#..B', '.#...'], { A: mage(['natures-grasp']), B: foe({ ap: 3 }) }).start('B').say('natures-grasp').move(2, 0);
    expect([wall.u('A').nrg, wall.u('B').sq]).toEqual([9, wall.sq(2, 0)]);
  });
  it("pow.druidic.natures-grasp (6872): the script of a Monster is stopped as well, a Boss's granted Shift is not, and a second Move is another action", () => {
    const t = put(['A..........W......'], { A: mage(['natures-grasp']), W: WOLF }).say('natures-grasp');
    t.dice(PASS, [4, 3]).start('W');
    expect([t.u('W').sq, t.u('A').nrg]).toEqual([t.sq(10, 0), 7]);
    const b = boss(put(['A.............B...'], { A: mage(['natures-grasp']), B: foe({ ap: 3, rules: [`${FX}step`] }) }), 'B').start('B').say('natures-grasp');
    b.stop = true;
    b.dice(PASS, [4, 3]).act(`ability:${FX}step#act.go`);
    b.stop = false;
    b.decide({ n: b.ask!.n, act: { k: 'shift', path: way(b, 11, 0) as never } });
    expect([dmg(b, 'B'), b.u('B').sq]).toEqual([5, b.sq(11, 0)]);
    const u = put(['A.............B...'], { A: mage(['natures-grasp']), B: foe({ ap: 3 }) }).start('B').say('natures-grasp', 'natures-grasp');
    u.dice(PASS, [4, 3], PASS, [4, 1]).move(10, 0).move(10, 0);
    expect([dmg(u, 'B'), u.u('B').sq, u.u('A').nrg]).toEqual([8, u.sq(11, 0), 5]);
  });
});

describe('the sweep: rows that were corrected, audited by somebody else', () => {
  it("pow.druidic.natures-grasp (6872): who is stopped has spent the Move, may Shift out of the next inch only with new AP, and a caster without 2 NRG or 1 AP is not asked", () => {
    const go = (x: Partial<Who>): Table => put(['A.............B...'], { A: mage(['natures-grasp'], x), B: foe({ ap: 1 }) }).start('B').say('natures-grasp').free();
    const poor = go({ nrg: 1 }).move(11, 0), idle = go({ ap: 0 }).move(11, 0);
    expect([poor.u('B').sq, dmg(poor, 'B'), idle.u('B').sq, dmg(idle, 'B')]).toEqual([poor.sq(11, 0), 0, idle.sq(11, 0), 0]);
    const t = go({}).dice(PASS, [4, 3]).move(11, 0);
    expect([t.u('B').sq, t.u('B').ap, t.left]).toEqual([t.sq(12, 0), 0, 0]);
  });
  it("pow.druidic.natures-grasp (6872, 1431): of two Druids each may answer the same Move, and an ally that comes near is no enemy", () => {
    const t = boss(put(['A.............B...', 'C.................'], { A: mage(['natures-grasp']), C: mage(['natures-grasp']), B: foe({ ap: 1 }) }), 'B').start('B').say('natures-grasp', 'natures-grasp');
    t.dice(PASS, [4, 3], PASS, [4, 1]).move(10, 0);
    expect([dmg(t, 'B'), t.u('A').nrg, t.u('C').nrg, t.u('B').sq, t.left]).toEqual([5 + 3, 7, 7, t.sq(10, 0), 0]);
    const f = put(['A.............B...'], { A: mage(['natures-grasp']), B: foe({ ap: 1, side: 0 }) }).start('B').say('natures-grasp').dice().move(10, 0);
    expect([f.u('A').nrg, f.u('B').sq]).toEqual([9, f.sq(10, 0)]);
  });
});
