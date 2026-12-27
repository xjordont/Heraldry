import { beforeAll, describe, expect, it } from 'vitest';
import { C, legal, ready, table, type Table, type TableOpts, type Who } from '../kit.ts';
import { speedOf } from '../../src/engine/move.ts';

const FULL = 'fx.sorcery-1-test.full';
beforeAll(async () => {
  await ready('sorcery-1', 'scroll-3');
  C.addRule(FULL, FULL, { name: 'full', mods: [{ q: 'nrgMax', v: 20 }] });
  C.addRule(IMMUNE, IMMUNE, { name: 'immune', mods: [{ q: 'immune', v: 'fire ice' }] });
});
const P = 'pow.sorcery.';
/** SPI 2, 9 AP, 9 NRG, 20 HP. A 15 passes a Casting Check, and a 2 fails it. */
const mage = (p: string[], x: Partial<Who> = {}): Who => ({ plain: [0, 0, 0, 2], ap: 9, nrg: 9, lvl: 3, ...x, rules: [FULL, ...(x.rules ?? [])], rec: { powers: p.map((i) => P + i), ...x.rec } });
const foe = (x: Partial<Who> = {}): Who => ({ plain: [0, 0, 0, 0], side: 1, hp: 60, ap: 2, ...x });
const sword = (x: Partial<Who> = {}, items = ['wpn.longsword']): Who => foe({ plain: [3, 3, 0, 0], rec: { items: items.map((e) => ({ e, q: 1 })) }, ...x });
const put = (rows: string[], who: Record<string, Who>, x: Partial<TableOpts> = {}): Table => table({ rows, who, ...x }).set((s) => { for (const u of s.units) { delete u.x?.martial; if (u.kind === 'hero' && typeof who.A === 'object' && u.side === 0) u.nrg = 9; } });
const IMMUNE = 'fx.sorcery-1-test.immune';
/** Where a question about a granted path can lead. */
const reach = (t: Table): Map<number, unknown> => {
  const q = t.ask!, u = t.s.units[q.u], out = new Map<number, unknown>();
  for (let i = 0, n = 1; i < n; i++) {
    const p = legal.somePath(t.s, u, q.ctx, (len) => { n = len; return i; });
    if (p) out.set(p.at(-1)![0], p);
  }
  return out;
};
const walkTo = (t: Table, x: number, y: number): Table => t.decide({ n: t.ask!.n, act: t.ask!.ctx.mode === 'shift' ? { k: 'shift', path: reach(t).get(t.sq(x, y)) as never } : { k: 'move', mode: 'walk', path: reach(t).get(t.sq(x, y)) as never } });
const PASS: [number, number] = [20, 15], FAIL: [number, number] = [20, 2];
const act = (t: Table, p: string, ...a: unknown[]): Table => t.act(`power:${P}${p}`, ...(a as never[]));
const conds = (t: Table, w: string): string[] => t.u(w).cond.map((c) => c.c);
const dmg = (t: Table, w: string): number => t.u(w).hpMax - t.u(w).hp;

describe('cantrips', () => {
  it('pow.sorcery.ember-pulse (6339): 1d4 fire at 8", 1 AP, no NRG, and the Blood Price only after a failed Casting Check', () => {
    const t = put(['A.......B.C'], { A: mage(['ember-pulse']), B: foe(), C: foe() }).start('A');
    expect(t.no(`power:${P}ember-pulse`, 'C')).toMatch(/range/i);
    act(t.dice(PASS, [4, 3]), 'ember-pulse', 'B');
    expect([dmg(t, 'B'), t.u('A').hp, t.u('A').ap, t.u('A').nrg]).toEqual([3, 20, 8, 9]);
    expect(t.evs('damage')[0]).toMatchObject({ type: 'fire' });
    act(t.dice(FAIL, [4, 3]), 'ember-pulse', 'B');
    expect([dmg(t, 'B'), t.u('A').hp]).toEqual([6, 19]);
  });
  it('pow.sorcery.blood-flicker (6345): teleports the caster up to 2", past an enemy without a Reflex Attack', () => {
    const t = put(['.....', '.AB..', '.....'], { A: mage(['blood-flicker']), B: sword() }).start('A').say('react.reflex');
    act(t.dice(PASS), 'blood-flicker');
    const ask = t.asked.map((a) => a.title);
    expect(t.u('A').sq).not.toBe(t.sq(1, 1));
    expect(ask.join()).not.toMatch(/Reflex/);
    expect(t.u('A').hp).toBe(20);
  });
  it('pow.sorcery.blood-flicker (6345): no farther than 2"', () => {
    const t = put(['A.....'], { A: mage(['blood-flicker']) }).start('A');
    t.stop = true;
    act(t.dice(PASS), 'blood-flicker');
    const ids = t.ask!.options.map((o) => o.id);
    expect(ids.join()).toContain(String(t.sq(2, 0)));
    expect(ids.join()).not.toContain(String(t.sq(3, 0)));
  });
  it('pow.sorcery.hex-glare (6351): a failed SPI Check Blinds, a passed one does not, and only an enemy may be chosen', () => {
    const t = put(['AB.C'], { A: mage(['hex-glare']), B: foe(), C: mage([], { side: 0 }) }).start('A');
    expect(t.no(`power:${P}hex-glare`, 'C')).not.toBeNull();
    act(t.dice(PASS, [20, 18]), 'hex-glare', 'B');
    expect(conds(t, 'B')).not.toContain('blinded');
    act(t.dice(PASS, [20, 2]), 'hex-glare', 'B');
    expect(conds(t, 'B')).toContain('blinded');
  });
});

describe('damage', () => {
  it('pow.sorcery.chaos-bolt (6361): 1d12 + SPI of the chosen type, for 2 AP and 1 NRG', () => {
    for (const type of ['fire', 'ice', 'lightning', 'arcane']) {
      const t = put(['A...B'], { A: mage(['chaos-bolt']), B: foe() }).start('A');
      act(t.dice(PASS, [12, 7]), 'chaos-bolt', 'B', { opts: [type] });
      expect(dmg(t, 'B')).toBe(9);
      expect(t.evs('damage')[0]).toMatchObject({ type });
      expect([t.u('A').ap, t.u('A').nrg]).toEqual([7, 8]);
    }
  });
  it('pow.sorcery.hexflare (6367): 1d8 + SPI fire, and 1 AP is lost by a target below Max HP', () => {
    const t = put(['A...B'], { A: mage(['hexflare']), B: foe({ ap: 2 }) }).start('A');
    act(t.dice(PASS, [8, 4]), 'hexflare', 'B');
    expect([dmg(t, 'B'), t.u('B').ap]).toEqual([6, 1]);
    act(t.dice(PASS, [8, 1]), 'hexflare', 'B');
    act(t.dice(PASS, [8, 1]), 'hexflare', 'B');
    expect(t.u('B').ap).toBe(0);
  });
  it('pow.sorcery.hexflare (6367): a target still at Max HP after damage keeps its AP', () => {
    const t = put(['A...B'], { A: mage(['hexflare']), B: foe({ rules: [IMMUNE] }) }).start('A');
    act(t.dice(PASS, [8, 4]), 'hexflare', 'B');
    expect([dmg(t, 'B'), t.u('B').ap]).toEqual([0, 2]);
  });
  it('pow.sorcery.crackling-jolt (6373): 1d6 + SPI lightning and a Push of 1" directly away', () => {
    const t = put(['A...B...'], { A: mage(['crackling-jolt']), B: foe() }).start('A');
    act(t.dice(PASS, [6, 4]), 'crackling-jolt', 'B');
    expect([dmg(t, 'B'), t.u('B').sq, t.u('A').nrg]).toEqual([6, t.sq(5, 0), 7]);
    expect(t.evs('damage')[0]).toMatchObject({ type: 'lightning' });
  });
  it('pow.sorcery.razorwind (6379): 1d6 + SPI slashing to every enemy in a 4" by 2" rectangle, and to no ally, for 4 NRG', () => {
    const rows = ['..........', '...BCD....', '...E.F....', '..........'];
    const t = put(['A.........', ...rows], { A: mage(['razorwind']), B: foe(), C: foe(), D: mage([], { side: 0 }), E: foe(), F: foe() }).start('A');
    act(t.dice(PASS, [6, 3]), 'razorwind', { at: [3, 2], dir: t.sq(9, 2) });
    expect(['B', 'C', 'E', 'F', 'D'].map((w) => dmg(t, w))).toEqual([5, 5, 5, 5, 0]);
    expect(t.u('A').nrg).toBe(5);
    expect(t.evs('damage')[0]).toMatchObject({ type: 'slashing' });
  });
  it('pow.sorcery.shardburst (6396): 1d4 + SPI piercing to every enemy in a 2" square, and no farther', () => {
    const t = put(['A.....', '...BC.', '...D..', '......', '...E..'], { A: mage(['shardburst']), B: foe(), C: foe(), D: mage([], { side: 0 }), E: foe() }).start('A');
    act(t.dice(PASS, [4, 3]), 'shardburst', { at: [3, 1] });
    expect(['B', 'C', 'D', 'E'].map((w) => dmg(t, w))).toEqual([5, 5, 0, 0]);
    expect(t.evs('damage')[0]).toMatchObject({ type: 'piercing' });
  });
  it('pow.sorcery.bloodspark (6385): 1d10 + SPI lightning, and the Blood Price of a failed cast is 2', () => {
    const t = put(['A...B'], { A: mage(['bloodspark']), B: foe() }).start('A');
    act(t.dice(PASS, [10, 7]), 'bloodspark', 'B');
    expect([dmg(t, 'B'), t.u('A').hp]).toEqual([9, 20]);
    act(t.dice(FAIL, [10, 7]), 'bloodspark', 'B');
    expect([dmg(t, 'B'), t.u('A').hp]).toEqual([18, 18]);
  });
  it('pow.sorcery.vacuum-pop (6442): 1d4 + SPI arcane at 18", and Cover gives the Casting Check no Disadvantage', () => {
    const t = put(['ACB'], { A: mage(['vacuum-pop', 'ember-pulse']), B: foe(), C: foe() }).start('A');
    act(t.dice([20, 15], [4, 3]), 'vacuum-pop', 'B');
    expect([dmg(t, 'B'), t.left]).toEqual([5, 0]);
    expect(t.evs('damage')[0]).toMatchObject({ type: 'arcane' });
    // The same shot with a Power that does not ignore Cover rolls two d20.
    act(t.dice([20, 15], [20, 15], [4, 3], [4, 3]), 'ember-pulse', 'B');
    expect(t.left).toBe(0);
  });
  it('pow.sorcery.vacuum-pop (6442): Cover takes nothing off its damage roll either', () => {
    const t = put(['ACB'], { A: mage(['vacuum-pop']), B: foe(), C: foe() }).start('A');
    act(t.dice(PASS, [4, 3]), 'vacuum-pop', 'B');
    expect([dmg(t, 'B'), t.left]).toEqual([5, 0]);
    expect(t.evs('damage.roll')[0]).toMatchObject({ dis: [] });
  });
  it('pow.sorcery.vacuum-pop (6442): the Range of 18" and LOS still hold', () => {
    const far = put([`A${'.'.repeat(17)}B.C`], { A: mage(['vacuum-pop']), B: foe(), C: foe() }).start('A');
    expect(far.no(`power:${P}vacuum-pop`, 'B')).toBeNull();
    expect(far.no(`power:${P}vacuum-pop`, 'C')).not.toBeNull();
    const wall = put(['A#B'], { A: mage(['vacuum-pop']), B: foe() }).start('A');
    expect(wall.no(`power:${P}vacuum-pop`, 'B')).not.toBeNull();
  });
  it('pow.sorcery.inferno-flicker (6465): 1d4 + SPI fire, then a Shift of up to 2" that ends beside no enemy', () => {
    const t = put(['......', '.A.B..', '......'], { A: mage(['inferno-flicker']), B: foe({ ap: 0 }) }).start('A');
    t.stop = true;
    act(t.dice(PASS, [4, 3]), 'inferno-flicker', 'B');
    expect(dmg(t, 'B')).toBe(5);
    expect(t.ask!.title).toMatch(/Shift up to 2/);
    const to = reach(t);
    // (2,1) is beside B at (3,1), and (1,0) with B two away is not.
    expect([to.has(t.sq(2, 1)), to.has(t.sq(1, 0)), to.has(t.sq(0, 1)), to.has(t.sq(4, 2))]).toEqual([false, true, true, false]);
    walkTo(t, 0, 1);
    expect(t.u('A').sq).toBe(t.sq(0, 1));
  });
  it('pow.sorcery.inferno-flicker (6465): no Shift when it deals no damage', () => {
    const t = put(['......', '.A.B..', '......'], { A: mage(['inferno-flicker']), B: foe({ ap: 0, rules: [IMMUNE] }) }).start('A');
    t.stop = true;
    act(t.dice(PASS, [4, 3]), 'inferno-flicker', 'B');
    expect(t.ask!.point).toBe('act');
    expect(t.u('A').sq).toBe(t.sq(1, 1));
  });
});

describe('control and protection', () => {
  it('pow.sorcery.scorch-step (6391): up to 6", and 1d4 + SPI fire to two chosen enemies within 1" of the start or the end', () => {
    const t = put(['.B.....C..', 'DA........', '.........E'], { A: mage(['scorch-step']), B: foe(), C: foe(), D: foe(), E: foe() }).start('A');
    // E is farther than 1" from both, D and B are beside the start, C beside the destination (6,0).
    expect(t.no(`power:${P}scorch-step`, [6, 0], ['E'])).not.toBeNull();
    expect(t.no(`power:${P}scorch-step`, [6, 0], ['D'])).toBeNull();
    expect(t.no(`power:${P}scorch-step`, [6, 0], ['B', 'C', 'D'])).not.toBeNull();
    act(t.dice(PASS, [4, 2]), 'scorch-step', [6, 0], ['B', 'C']);
    expect(t.u('A').sq).toBe(t.sq(6, 0));
    expect(['B', 'C', 'D'].map((w) => dmg(t, w))).toEqual([4, 4, 0]);
    expect(t.evs('damage')[0]).toMatchObject({ type: 'fire' });
  });
  it('pow.sorcery.scorch-step (6391): a diagonal neighbour is within 1" (2.6, owner), and the teleport is at most 6"', () => {
    const t = put(['B.........', '.A........'], { A: mage(['scorch-step']), B: foe() }).start('A');
    expect(t.no(`power:${P}scorch-step`, [5, 1], ['B'])).toBeNull();
    expect(t.no(`power:${P}scorch-step`, [8, 1], [])).not.toBeNull();
    expect(t.no(`power:${P}scorch-step`, [5, 1], [])).toBeNull();
  });
  it('pow.sorcery.warp-nudge (6402): after a failed SPI Check the target is teleported up to 3", beside no enemy of the caster (R-208)', () => {
    const t = put(['.......', 'A.B....', '.......', '.......', '...C...'], { A: mage(['warp-nudge']), B: foe({ ap: 0 }), C: foe({ ap: 0 }) }).start('A');
    act(t.dice(PASS, [20, 18]), 'warp-nudge', 'B');
    expect(t.u('B').sq).toBe(t.sq(2, 1));
    t.stop = true;
    act(t.dice(PASS, [20, 2]), 'warp-nudge', 'B');
    const ids = t.ask!.options.map((o) => o.id);
    expect(ids).toContain(String(t.sq(5, 1)));
    // Beside the caster it may be put, but not beside another enemy of the caster, or too far.
    for (const [x, y] of [[1, 1], [1, 0]]) expect(ids).toContain(String(t.sq(x, y)));
    for (const [x, y] of [[2, 3], [3, 3], [4, 3], [6, 1]]) expect(ids).not.toContain(String(t.sq(x, y)));
    expect(t.ask!.side).toBe(0);
  });
  it('pow.sorcery.ember-net (6430): Immobilized until the end of the round, with no Check', () => {
    const t = put(['A...B'], { A: mage(['ember-net']), B: foe() }).start('A');
    act(t.dice(PASS), 'ember-net', 'B');
    expect([conds(t, 'B').includes('immobilized'), t.u('A').nrg, t.left]).toEqual([true, 9, 0]);
    t.end().round();
    expect(conds(t, 'B')).not.toContain('immobilized');
  });
  it('pow.sorcery.frigid-grasp (6436): 1d6 + SPI ice, and a failed STR Check stops Reactions until the end of the round', () => {
    const t = put(['AB'], { A: mage(['frigid-grasp']), B: sword() }).start('A');
    act(t.dice(PASS, [6, 3], [20, 2]), 'frigid-grasp', 'B');
    expect([dmg(t, 'B'), t.u('A').nrg]).toEqual([5, 5]);
    expect(t.evs('damage')[0]).toMatchObject({ type: 'ice' });
    expect(t.u('B').rules.length).toBeGreaterThan(0);
    t.end().round();
    expect(t.u('B').rules.length).toBe(0);
  });
  it('pow.sorcery.frigid-grasp (6436): no STR Check when nothing gets through, and a passed one keeps Reactions', () => {
    const t = put(['A...B'], { A: mage(['frigid-grasp']), B: foe({ rules: [IMMUNE] }) }).start('A');
    act(t.dice(PASS, [6, 3]), 'frigid-grasp', 'B');
    expect([t.u('B').rules.filter((r) => r.r !== IMMUNE).length, t.left]).toEqual([0, 0]);
    const u = put(['A...B'], { A: mage(['frigid-grasp']), B: foe() }).start('A');
    act(u.dice(PASS, [6, 3], [20, 19]), 'frigid-grasp', 'B');
    expect(u.u('B').rules.length).toBe(0);
  });
  it('pow.sorcery.arcane-hunger (6448): the target loses 1 NRG, and the caster has Temporary HP 5 until the round ends', () => {
    const t = put(['A...BC'], { A: mage(['arcane-hunger']), B: mage([], { side: 1, nrg: 3 }), C: foe({ nrg: 0 }) }).start('A');
    expect(t.no(`power:${P}arcane-hunger`, 'C')).not.toBeNull();
    act(t.dice(PASS), 'arcane-hunger', 'B');
    expect([t.u('B').nrg, t.u('A').thp]).toEqual([2, 5]);
    t.end().round();
    expect(t.u('A').thp).toBe(0);
  });
  it('pow.sorcery.sunder-will (6459): after a failed INT Check their attack damage rolls have Disadvantage until the round ends', () => {
    const t = put(['AB'], { A: mage(['sunder-will']), B: sword() }).start('A');
    act(t.dice(PASS, [20, 2]), 'sunder-will', 'B');
    t.end().start('B').dice([10, 8], [10, 3]).act('attack:0', 'A');
    expect([dmg(t, 'A'), t.left]).toEqual([6, 0]);
    t.end().round().start('B').dice([10, 8]).act('attack:0', 'A');
    expect([dmg(t, 'A'), t.left]).toEqual([17, 0]);
  });
  it('pow.sorcery.sunder-will (6459): a passed Check does nothing', () => {
    const t = put(['AB'], { A: mage(['sunder-will']), B: sword() }).start('A');
    act(t.dice(PASS, [20, 19]), 'sunder-will', 'B');
    expect(t.u('B').rules).toHaveLength(0);
  });
  it('pow.sorcery.dark-mantle (6413): ranged attacks against the caster roll with Disadvantage, melee attacks do not', () => {
    const t = put(['A...B', 'C....'], { A: mage(['dark-mantle']), B: sword({}, ['wpn.shortbow']), C: sword() }).start('A');
    act(t.dice(PASS), 'dark-mantle');
    t.end().start('B').dice([6, 5], [6, 2]).act('attack:0', 'A');
    expect([dmg(t, 'A'), t.left]).toEqual([5, 0]);
    t.end().start('C').dice([10, 4]).act('attack:0', 'A');
    expect([dmg(t, 'A'), t.left]).toEqual([12, 0]);
    t.end().round().start('B').dice([6, 3]).act('attack:0', 'A');
    expect([dmg(t, 'A'), t.left]).toEqual([18, 0]);
  });
  it('pow.sorcery.unstable-shield (6418): +2 AV against the triggering attack alone', () => {
    const t = put(['AB'], { A: mage(['unstable-shield']), B: sword({ ap: 4 }) }).start('B').say('unstable-shield');
    t.dice(PASS, [10, 6]).act('attack:0', 'A');
    expect([dmg(t, 'A'), t.u('A').nrg, t.u('A').ap]).toEqual([7, 7, 8]);
    // B's second attack in one activation has Disadvantage: two d10.
    t.dice([10, 6], [10, 6]).act('attack:0', 'A');
    expect(dmg(t, 'A')).toBe(16);
  });
  it('pow.sorcery.unstable-shield (6418): a Total Miss costs the attacker 1d4 + SPI arcane', () => {
    const t = put(['AB'], { A: mage(['unstable-shield']), B: sword() }).start('B').say('unstable-shield');
    t.dice(PASS, [10, 1], [4, 3]).act('attack:0', 'A');
    expect([dmg(t, 'A'), dmg(t, 'B'), t.left]).toEqual([0, 5, 0]);
    expect(t.evs('damage').at(-1)).toMatchObject({ type: 'arcane' });
  });
  it('pow.sorcery.spiteful-reprisal (6424): 1d8 + SPI psychic to the attacker, after the attack has damaged the caster', () => {
    const t = put(['AB'], { A: mage(['spiteful-reprisal']), B: sword() }).start('B').say('spiteful-reprisal');
    t.dice([10, 6], PASS, [8, 4]).act('attack:0', 'A');
    expect([dmg(t, 'A'), dmg(t, 'B'), t.u('A').nrg, t.left]).toEqual([9, 6, 8, 0]);
    expect(t.evs('damage').at(-1)).toMatchObject({ type: 'psychic' });
  });
  it('pow.sorcery.spiteful-reprisal (6424), and a Scroll of Healing Word (4569, 1433): the one scroll that waits for the end of the attack is not promised again when the caster is hurt once more in between', () => {
    const word = 'scr.divine.t1.scroll-of-healing-word'; C.addRule('fx.sorcery-1.thorns', 'fx.sorcery-1.thorns', { name: 'Thorns', on: [{ at: 'damaged', do: [{ op: 'damage', to: 'by', roll: '1d4', type: 'fire' }] }] });
    const t = put(['CAB'], { A: mage(['spiteful-reprisal'], { hp: 40 }), B: sword({ hp: 60, rules: ['fx.sorcery-1.thorns'] }), C: { plain: [0, 0, 0, 9], ap: 9, rec: { items: [{ e: word, q: 1 }] } } }).start('B').say('spiteful-reprisal', C.name(word), C.name(word));
    t.act('attack:0', 'A');
    expect(t.evs('damage').filter((e) => (e as unknown as { u: number }).u === t.id('A')).length).toBe(2);
    expect([t.evs('item').filter((e) => (e as unknown as { k: string }).k === 'used').length, t.u('C').items.map((i) => i.q).filter((q) => q < 0)]).toEqual([1, []]);
  });
  it('pow.sorcery.spiteful-reprisal (6424): nothing is paid when the attack did not damage the caster', () => {
    const t = put(['AB'], { A: mage(['spiteful-reprisal'], { av: 30 }), B: sword() }).start('B').say('spiteful-reprisal');
    t.dice([10, 6]).act('attack:0', 'A');
    expect([t.u('A').nrg, t.u('A').ap, dmg(t, 'B'), t.left]).toEqual([9, 9, 0, 0]);
  });
  it('pow.sorcery.spiteful-reprisal (6424): not offered against a combatant beyond 12"', () => {
    const t = put([`A${'.'.repeat(13)}B`], { A: mage(['spiteful-reprisal']), B: sword({}, ['wpn.longbow']) }).start('B').say('spiteful-reprisal');
    t.dice([8, 6]).act('attack:0', 'A');
    expect([t.u('A').nrg, t.left]).toEqual([9, 0]);
  });
});

describe('the caster', () => {
  it('pow.sorcery.feral-surge (6408): the next damage roll of a Power gains 1d6 of its type, once', () => {
    const t = put(['A...B'], { A: mage(['feral-surge', 'ember-pulse']), B: foe() }).start('A');
    act(t.dice(PASS), 'feral-surge');
    act(t.dice(PASS, [4, 2], [6, 5]), 'ember-pulse', 'B');
    expect([dmg(t, 'B'), t.left, t.u('A').nrg]).toEqual([7, 0, 7]);
    act(t.dice(PASS, [4, 2]), 'ember-pulse', 'B');
    expect([dmg(t, 'B'), t.left]).toEqual([9, 0]);
  });
  it('pow.sorcery.feral-surge (6408): a weapon gains it too, and it ends with the round', () => {
    const t = put(['AB'], { A: mage(['feral-surge'], { plain: [3, 0, 0, 2], rec: { powers: [`${P}feral-surge`], items: [{ e: 'wpn.longsword', q: 1 }] } }), B: foe() }).start('A');
    act(t.dice(PASS), 'feral-surge');
    t.dice([10, 4], [6, 5]).act('attack:0', 'B');
    expect([dmg(t, 'B'), t.left]).toEqual([12, 0]);
    act(t.dice(PASS), 'feral-surge');
    t.end().round().start('A').dice([10, 4]).act('attack:0', 'B');
    expect([dmg(t, 'B'), t.left]).toEqual([19, 0]);
  });
  it('pow.sorcery.wild-cast (6454): 1 HP whatever the Casting Check shows, once per round', () => {
    const t = put(['A...B'], { A: mage(['wild-cast']), B: foe() }).start('A');
    act(t.dice(PASS), 'wild-cast');
    expect([t.u('A').hp, t.u('A').ap, t.u('A').nrg]).toEqual([19, 9, 9]);
    expect(t.no(`power:${P}wild-cast`)).not.toBeNull();
    t.end().round().start('A');
    act(t.dice(FAIL), 'wild-cast');
    expect(t.u('A').hp).toBe(18);
  });
  it('pow.sorcery.wild-cast (6454): the next Sorcery costs 1 NRG less, and only the next', () => {
    const t = put(['A...B'], { A: mage(['wild-cast', 'bloodspark']), B: foe() }).start('A');
    act(t.dice(PASS), 'wild-cast');
    act(t.dice(PASS, [10, 1]), 'bloodspark', 'B');
    expect(t.u('A').nrg).toBe(8);
    act(t.dice(PASS, [10, 1]), 'bloodspark', 'B');
    expect(t.u('A').nrg).toBe(6);
  });
  it('pow.sorcery.wild-cast (6454): a next Sorcery that costs 0 NRG uses it up, at a minimum of 0, and it ends with the round', () => {
    const t = put(['A...B'], { A: mage(['wild-cast', 'bloodspark', 'ember-pulse']), B: foe() }).start('A');
    act(t.dice(PASS), 'wild-cast');
    act(t.dice(PASS, [4, 1]), 'ember-pulse', 'B');
    expect(t.u('A').nrg).toBe(9);
    act(t.dice(PASS, [10, 1]), 'bloodspark', 'B');
    expect(t.u('A').nrg).toBe(7);
    t.end().round().start('A');
    act(t.dice(PASS), 'wild-cast');
    t.end().round().start('A');
    act(t.dice(PASS, [10, 1]), 'bloodspark', 'B');
    expect(t.u('A').nrg).toBe(5);
  });
  it('pow.sorcery.summon-cinder-imp (6471): places one Cinder Imp within 6", with its printed statistics', () => {
    const t = put(['A.......', '........'], { A: mage(['summon-cinder-imp']) }).start('A');
    expect(t.no(`power:${P}summon-cinder-imp`, [7, 0])).not.toBeNull();
    act(t.dice(PASS), 'summon-cinder-imp', [3, 0]);
    const imp = t.s.units.find((u) => u.key === 'mon.summon.cinder-imp')!;
    expect(imp).toMatchObject({ sq: t.sq(3, 0), side: 0, kind: 'summon', hp: 4, av: 0, sz: 0 });
    expect(speedOf(t.s, imp, 'walk')).toBe(16);
    expect(t.s.units.filter((u) => u.kind === 'summon')).toHaveLength(1);
  });
  it("pow.sorcery.summon-cinder-imp (6471): the Imp activates at once, and its Claw deals 1d6 + the caster's SPI in fire", () => {
    const t = put(['A...B...'], { A: mage(['summon-cinder-imp']), B: foe() }).start('A');
    act(t.dice(PASS), 'summon-cinder-imp', [3, 0]);
    const imp = t.s.units.find((u) => u.key === 'mon.summon.cinder-imp')!;
    t.end();
    expect(t.s.active).toBe(imp.id);
    t.dice([6, 3]).act('nat:mon.summon.cinder-imp.claw', 'B');
    expect(dmg(t, 'B')).toBe(5);
    expect(t.evs('damage')[0]).toMatchObject({ type: 'fire' });
  });
});
