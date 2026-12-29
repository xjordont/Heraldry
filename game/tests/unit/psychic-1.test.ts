import { beforeAll, describe, expect, it } from 'vitest';
import { C, legal, ready, table, type Table, type TableOpts, type Who } from '../kit.ts';

const FULL = 'fx.psychic-1-test.full', KIT = 'fx.psychic-1-test.kit', LOCKBOX = 'fx.psychic-1-test.lockbox';
beforeAll(async () => {
  await ready('psychic-1');
  C.addRule(FULL, FULL, { name: 'full', mods: [{ q: 'nrgMax', v: 20 }] });
  // Free abilities that drain, frighten, shove, and teleport an enemy.
  C.addRule(KIT, KIT, { name: 'kit', acts: [
    { id: 'drain', name: 'drain', cost: {}, target: [{ t: 'unit', who: 'enemy', range: 24 }], do: [{ op: 'ap', to: 'tgt', n: -1 }] },
    { id: 'fear', name: 'fear', cost: {}, target: [{ t: 'unit', who: 'enemy', range: 24 }], do: [{ op: 'cond', to: 'tgt', c: 'frightened' }] },
    { id: 'shove', name: 'shove', cost: {}, target: [{ t: 'unit', who: 'enemy', range: 24 }], do: [{ op: 'push', to: 'tgt', d: 2 }] },
    { id: 'blink', name: 'blink', cost: {}, target: [{ t: 'unit', who: 'enemy', range: 24 }], do: [{ op: 'teleport', who: 'tgt', d: 2 }] },
  ] });
  C.addRule(LOCKBOX, LOCKBOX, { name: 'lockbox', acts: [{ id: 'open', name: 'open', cost: { ap: 1 }, do: [{ op: 'check', who: 'self', ab: 'DEX' }] }] });
});
const P = 'pow.psychic.';
/** INT 2, 9 AP, 9 NRG, 20 HP. A 15 passes a Casting Check, and a 2 fails it. */
const mage = (p: string[], x: Partial<Who> = {}): Who => ({ plain: [0, 0, 2, 0], ap: 9, nrg: 9, lvl: 3, ...x, rules: [FULL, ...(x.rules ?? [])], rec: { powers: p.map((i) => P + i), ...x.rec } });
const foe = (x: Partial<Who> = {}): Who => ({ plain: [0, 0, 0, 0], side: 1, hp: 60, ap: 0, ...x });
/** STR 3 and DEX 3, a Longsword (1d10) unless another is named. */
const armed = (side: 0 | 1 = 1, item = 'wpn.longsword', x: Partial<Who> = {}): Who => ({ plain: [3, 3, 0, 0], side, hp: 60, ap: 3, rec: { items: [{ e: item, q: 1 }] }, ...x });
const put = (rows: string[], who: Record<string, Who>, x: Partial<TableOpts> = {}): Table => table({ rows, who, ...x }).set((s) => { for (const u of s.units) delete u.x?.martial; });
/** Where a question about a granted path can lead. */
const reach = (t: Table): Map<number, unknown> => {
  const q = t.ask!, u = t.s.units[q.u], out = new Map<number, unknown>();
  for (let i = 0, n = 1; i < n; i++) {
    const p = legal.somePath(t.s, u, q.ctx, (len) => { n = len; return i; });
    if (p) out.set(p.at(-1)![0], p);
  }
  return out;
};
const PASS: [number, number] = [20, 15];
const act = (t: Table, p: string, ...a: unknown[]): Table => t.act(`power:${P}${p}`, ...(a as never[]));
const no = (t: Table, p: string, ...a: unknown[]): string | null => t.no(`power:${P}${p}`, ...(a as never[]));
const conds = (t: Table, w: string): string[] => t.u(w).cond.map((c) => c.c);
const dmg = (t: Table, w: string): number => t.u(w).hpMax - t.u(w).hp;
const use = (t: Table, id: string, w: string): Table => t.act(`ability:${KIT}#act.${id}`, w);
const thing = (t: Table, x: number, y: number, o: Record<string, unknown>): Table => t.set((s) => { s.objs.push({ id: s.objs.length, kind: 'lever', key: 'k', name: 'Thing', sq: y * s.map.w + x, held: -1, ...o } as never); });
const WOLF: Who = { m: 'mon.dire-wolf' };

describe('damage and force', () => {
  it('pow.psychic.mind-needle (7162): 1d6 psychic within 10", with no modifier and no NRG', () => {
    const t = put([`A${'.'.repeat(9)}B.C`], { A: mage(['mind-needle']), B: foe(), C: foe() }).start('A');
    expect(no(t, 'mind-needle', 'C')).not.toBeNull();
    act(t.dice(PASS, [6, 4]), 'mind-needle', 'B');
    expect([dmg(t, 'B'), t.u('A').ap, t.u('A').nrg]).toEqual([4, 8, 9]);
    expect(t.evs('damage')[0]).toMatchObject({ type: 'psychic' });
  });
  it('pow.psychic.mind-spike (7184): 1d10 + INT psychic for 2 AP and 1 NRG', () => {
    const t = put(['A...B'], { A: mage(['mind-spike']), B: foe() }).start('A');
    act(t.dice(PASS, [10, 7]), 'mind-spike', 'B');
    expect([dmg(t, 'B'), t.u('A').ap, t.u('A').nrg]).toEqual([9, 7, 8]);
  });
  it('pow.psychic.telekinetic-push (7190): 4" directly away, and 1d8 + INT psychic only on a Collision', () => {
    const t = put(['AB........'], { A: mage(['telekinetic-push']), B: foe() }).start('A');
    act(t.dice(PASS), 'telekinetic-push', 'B');
    expect([t.u('B').sq, dmg(t, 'B')]).toEqual([t.sq(5, 0), 0]);
    const u = put(['AB.#......'], { A: mage(['telekinetic-push']), B: foe() }).start('A');
    act(u.dice(PASS, [8, 5]), 'telekinetic-push', 'B');
    expect(u.evs('damage').find((e) => e.ent === `${P}telekinetic-push`)).toMatchObject({ type: 'psychic', n: 7 });
  });
  it('pow.psychic.telekinetic-pull (7196): 3" directly toward the caster', () => {
    const t = put(['A.....B'], { A: mage(['telekinetic-pull']), B: foe() }).start('A');
    act(t.dice(PASS), 'telekinetic-pull', 'B');
    expect([t.u('B').sq, t.u('A').nrg]).toEqual([t.sq(3, 0), 8]);
  });
  it('pow.psychic.neural-jolt (7202): 1d6 + INT, and another combatant loses 1 AP after a failed INT Check', () => {
    const t = put(['A...B'], { A: mage(['neural-jolt']), B: foe({ ap: 3 }) }).start('A');
    act(t.dice(PASS, [6, 3], [20, 19]), 'neural-jolt', 'B');
    expect([dmg(t, 'B'), t.u('B').ap]).toEqual([5, 3]);
    act(t.dice(PASS, [6, 3], [20, 2]), 'neural-jolt', 'B');
    expect([t.u('B').ap, t.u('A').nrg]).toEqual([2, 5]);
  });
  it('pow.psychic.neural-jolt (7202): a Monster uses no AI Steps before the end of its next activation, and rolls no Check', () => {
    const t = put(['A...B'], { A: mage(['neural-jolt']), B: WOLF }).start('A');
    const ap = t.u('B').ap;
    act(t.dice(PASS, [6, 3]), 'neural-jolt', 'B');
    expect([t.u('B').ap, t.left]).toEqual([ap, 0]);
    expect(t.u('B').rules.filter((r) => r.r.startsWith(P)).map((r) => r.r)).toEqual(['pow.psychic.neural-jolt#do.1.then.0.rule']);
  });
  it('pow.psychic.mind-rend (7288): 1d4 + INT psychic, and a Monster alone also loses its AI Steps', () => {
    const t = put(['A...B', 'C....'], { A: mage(['mind-rend']), B: WOLF, C: foe() }).start('A');
    act(t.dice(PASS, [4, 3]), 'mind-rend', 'B');
    expect([dmg(t, 'B'), t.u('B').rules.filter((r) => r.r.startsWith(P)).length, t.u('A').ap]).toEqual([5, 1, 7]);
    act(t.dice(PASS, [4, 3]), 'mind-rend', 'C');
    expect(t.u('C').rules).toHaveLength(0);
  });
});

describe('control', () => {
  it('pow.psychic.thought-snare (7218): a failed SPI Check Immobilizes until the round ends', () => {
    const t = put(['A...B'], { A: mage(['thought-snare']), B: foe() }).start('A');
    act(t.dice(PASS, [20, 19]), 'thought-snare', 'B');
    expect(conds(t, 'B')).not.toContain('immobilized');
    act(t.dice(PASS, [20, 2]), 'thought-snare', 'B');
    expect(conds(t, 'B')).toContain('immobilized');
    t.end().round();
    expect(conds(t, 'B')).not.toContain('immobilized');
  });
  it('pow.psychic.psychic-static (7236): enemies in a 4" square who fail a SPI Check lose 1 AP and cannot use Reactions', () => {
    const t = put(['A.......', '...BC...', '...D....'], { A: mage(['psychic-static']), B: foe({ ap: 3 }), C: foe({ ap: 3 }), D: mage([], { side: 0 }) }).start('A');
    act(t.dice(PASS, [20, 2], [20, 19]), 'psychic-static', { at: [3, 1] });
    expect([t.u('B').ap, t.u('C').ap, t.u('D').ap, t.u('B').rules.length, t.u('C').rules.length, t.left]).toEqual([2, 3, 9, 1, 0, 0]);
    expect([t.u('A').ap, t.u('A').nrg]).toEqual([7, 7]);
    t.end().round();
    expect(t.u('B').rules).toHaveLength(0);
  });
  it('pow.psychic.mental-scramble (7259): a failed INT Check puts Disadvantage on their attack damage until the round ends', () => {
    const t = put(['AB'], { A: mage(['mental-scramble']), B: armed() }).start('A');
    act(t.dice(PASS, [20, 2]), 'mental-scramble', 'B');
    t.end().start('B').dice([10, 8], [10, 3]).act('attack:0', 'A');
    expect([dmg(t, 'A'), t.left]).toEqual([6, 0]);
    t.end().round().start('B').dice([10, 8]).act('attack:0', 'A');
    expect([dmg(t, 'A'), t.left]).toEqual([17, 0]);
  });
  it('pow.psychic.reality-pin (7271): after a failed SPI Check no teleport and no forced movement, until the round ends', () => {
    const t = put(['A...B.....'], { A: mage(['reality-pin'], { rules: [KIT] }), B: foe() }).start('A');
    act(t.dice(PASS, [20, 2]), 'reality-pin', 'B');
    use(t, 'shove', 'B');
    use(t, 'blink', 'B');
    expect(t.u('B').sq).toBe(t.sq(4, 0));
    t.end().round().start('A');
    use(t, 'shove', 'B');
    expect(t.u('B').sq).toBe(t.sq(6, 0));
  });
  it('pow.psychic.lapse (7282): another combatant who fails a SPI Check cannot attack until the round ends, but can move', () => {
    const t = put(['AB'], { A: mage(['lapse']), B: armed() }).start('A');
    act(t.dice(PASS, [20, 2]), 'lapse', 'B');
    t.end().start('B');
    expect(t.no('attack:0', 'A')).not.toBeNull();
    expect(t.no('push', 'A')).toBeNull();
    t.end().round().start('B');
    expect(t.no('attack:0', 'A')).toBeNull();
  });
  it('pow.psychic.lapse (7282): a Monster rolls no Check, loses its AI Steps, and its first attack damage roll has Disadvantage', () => {
    const t = put(['AB'], { A: mage(['lapse'], { hp: 60 }), B: WOLF }).set((s) => { s.units[0].hpMax = 60; }).start('A');
    act(t.dice(PASS), 'lapse', 'B');
    expect(t.left).toBe(0);
    expect(t.u('B').rules.filter((r) => r.r.startsWith(P))).toHaveLength(2);
    t.free().end().start('B');
    const rolls = t.evs('damage.roll').filter((e) => e.u === t.id('B')) as unknown as { dis: string[] }[];
    expect(rolls.length).toBeGreaterThan(0);
    expect(rolls[0].dis).toContain('Lapse (attack)');
    for (const x of rolls.slice(1)) expect(x.dis).not.toContain('Lapse (attack)');
    t.round();
    expect(t.u('B').rules.filter((r) => r.r.startsWith(P))).toHaveLength(0);
  });
});

/** The same board, with a "yes" ready for every question that says "may". */
const glad: typeof put = (...x) => put(...x).say(...Array<string>(9).fill('yes'));
describe('help', () => {
  it('pow.psychic.thought-barrier (7174): +2 on the next SPI or INT Check against a Power, and no other: of two, the second waits (R-271)', () => {
    const t = put(['A...B'], { A: mage(['thought-barrier', 'thought-snare']), B: mage(['thought-barrier'], { side: 1 }) }).start('B');
    act(t.dice(PASS), 'thought-barrier', 'B');
    // A Casting Check is no Check to resist a Power: 15 + INT 2.
    act(t.dice(PASS), 'thought-barrier', 'B');
    expect(t.evs('check').at(-1)).toMatchObject({ total: 17 });
    t.end().start('A');
    act(t.dice(PASS, [20, 10]), 'thought-snare', 'B');
    expect(t.evs('check').at(-1)).toMatchObject({ total: 12 });
    act(t.dice(PASS, [20, 10]), 'thought-snare', 'B');
    expect(t.evs('check').at(-1)).toMatchObject({ total: 12 });
    act(t.dice(PASS, [20, 10]), 'thought-snare', 'B');
    expect(t.evs('check').at(-1)).toMatchObject({ total: 10 });
  });
  // RC532 7285: "Gain +1 to one Check you make before the end of the round. Say that you are using it before you roll."
  it('pow.psychic.precognition (7208): +1 on one Check alone, and it ends with the round', () => {
    const t = glad(['A...B'], { A: mage(['precognition', 'mind-needle']), B: foe() }).start('A');
    act(t.dice(PASS), 'precognition');
    act(t.dice([20, 10], [6, 1]), 'mind-needle', 'B');
    const casts = (): number[] => t.evs('check').map((e) => Number(e.total));
    expect(casts().at(-1)).toBe(13);
    act(t.dice([20, 10], [6, 1]), 'mind-needle', 'B');
    expect(casts().at(-1)).toBe(12);
    act(t.dice(PASS), 'precognition');
    t.end().round().start('A');
    act(t.dice([20, 10], [6, 1]), 'mind-needle', 'B');
    expect(casts().at(-1)).toBe(12);
  });
  it('pow.psychic.psychic-veil (7213): the caster and allies within 4" have Cover until the round ends, and it moves with the caster', () => {
    // The ally at (3,1) is within 4" of the caster, and the one at (7,0) is not.
    const shoot = (rows: string[]): number => {
      const t = put(rows, { A: mage(['psychic-veil']), C: mage([], { side: 0 }), B: armed(1, 'wpn.shortbow') }).start('A');
      act(t.dice(PASS), 'psychic-veil');
      t.end().start('B').dice([6, 5], [6, 2]).act('attack:0', 'C');
      return t.left;
    };
    expect(shoot(['A.......', '...C....', 'B.......'])).toBe(0);
    expect(shoot(['A......C', '........', 'B.......'])).toBe(1);
  });
  it('pow.psychic.psychic-veil (7213): the caster has Cover, an enemy does not', () => {
    const t = put(['A...B'], { A: mage(['psychic-veil']), B: armed(1, 'wpn.shortbow') }).start('A');
    act(t.dice(PASS), 'psychic-veil');
    t.end().start('B').dice([6, 5], [6, 2]).act('attack:0', 'A');
    expect([dmg(t, 'A'), t.left]).toEqual([5, 0]);
    t.end().round().start('B').dice([6, 3]).act('attack:0', 'A');
    expect([dmg(t, 'A'), t.left]).toEqual([11, 0]);
  });
  it('pow.psychic.mind-link (7224): +1 to the Checks of one ally, not the caster', () => {
    const t = put(['AB..C'], { A: mage(['mind-link']), B: mage(['mind-needle'], { side: 0 }), C: foe() }).start('A');
    expect(no(t, 'mind-link', 'A')).not.toBeNull();
    act(t.dice(PASS), 'mind-link', 'B');
    t.end().start('B');
    act(t.dice([20, 10], [6, 1]), 'mind-needle', 'C');
    expect(t.evs('check').at(-1)).toMatchObject({ total: 13 });
  });
  it('pow.psychic.mind-link (7224): the ally may attack the Invisible, without Disadvantage, and ignores Cover, until the round ends', () => {
    const t = put(['A..........', 'BC........D'], { A: mage(['mind-link']), B: armed(0, 'wpn.shortbow'), C: foe(), D: foe({ cond: { invisible: true } }) }).start('B');
    expect(t.no('attack:0', 'D')).not.toBeNull();
    t.end().start('A');
    act(t.dice(PASS), 'mind-link', 'B');
    t.end().start('B').dice([6, 4]).act('attack:0', 'D');
    expect([dmg(t, 'D'), t.left]).toEqual([7, 0]);
    t.end().round().start('B');
    expect(t.no('attack:0', 'D')).not.toBeNull();
  });
  it('pow.psychic.focus-transfer (7230): one ally gains 1 AP at once, and the caster pays only for the Power', () => {
    const t = put(['AB'], { A: mage(['focus-transfer'], { ap: 3 }), B: mage([], { side: 0, ap: 1 }) }).start('A');
    expect(no(t, 'focus-transfer', 'A')).not.toBeNull();
    act(t.dice(PASS), 'focus-transfer', 'B');
    expect([t.u('A').ap, t.u('B').ap, t.u('A').nrg]).toEqual([2, 2, 8]);
  });
  it('pow.psychic.empathic-mend (7265): an ally or the caster regains 1d10 + INT HP', () => {
    const t = put(['AB'], { A: mage(['empathic-mend'], { hp: 20 }), B: mage([], { side: 0 }) }).set((s) => { s.units[0].hp = 4; s.units[1].hp = 3; }).start('A');
    act(t.dice(PASS, [10, 5]), 'empathic-mend', 'B');
    act(t.dice(PASS, [10, 6]), 'empathic-mend', 'A');
    expect([t.u('B').hp, t.u('A').hp, t.u('A').nrg]).toEqual([10, 12, 7]);
  });
  it('pow.psychic.threat-sense (7277): the first damage of the round is reduced by 2d6 + INT, and not the second', () => {
    const t = put(['AB'], { A: mage(['threat-sense']), B: armed() }).start('A');
    act(t.dice(PASS), 'threat-sense');
    t.end().start('B').dice([10, 7], [6, 1], [6, 2]).act('attack:0', 'A');
    expect([dmg(t, 'A'), t.left]).toEqual([5, 0]);
    t.dice([10, 2], [10, 2]).act('attack:0', 'A');
    expect(dmg(t, 'A')).toBe(10);
  });
  it('pow.psychic.threat-sense (7277): reduces no lower than 0, and ends with the round', () => {
    const t = put(['AB'], { A: mage(['threat-sense']), B: armed() }).start('A');
    act(t.dice(PASS), 'threat-sense');
    t.end().start('B').dice([10, 2], [6, 6], [6, 5]).act('attack:0', 'A');
    expect(dmg(t, 'A')).toBe(0);
    const u = put(['AB'], { A: mage(['threat-sense']), B: armed() }).start('A');
    act(u.dice(PASS), 'threat-sense');
    u.end().round().start('B').dice([10, 7]).act('attack:0', 'A');
    expect(dmg(u, 'A')).toBe(10);
  });
  it('pow.psychic.anchor-thought (7294): Immune to Frightened and no AP can be taken, until the round ends', () => {
    const t = put(['A.BC'], { A: mage(['anchor-thought']), B: mage([], { side: 0, ap: 3 }), C: foe({ rules: [KIT] }) }).start('A');
    expect(no(t, 'anchor-thought', 'A')).not.toBeNull();
    act(t.dice(PASS), 'anchor-thought', 'B');
    t.end().start('C');
    use(t, 'drain', 'B');
    use(t, 'fear', 'B');
    expect([t.u('B').ap, conds(t, 'B')]).toEqual([3, []]);
    t.end().round().start('C');
    use(t, 'fear', 'B');
    expect(conds(t, 'B')).toContain('frightened');
  });
  it('pow.psychic.astral-step (7254): teleports up to 6", beside no enemy', () => {
    const t = put(['A.....B..', '.........'], { A: mage(['astral-step']), B: foe() }).start('A');
    t.stop = true;
    act(t.dice(PASS), 'astral-step');
    const ids = t.ask!.options.map((o) => o.id);
    expect(ids).toContain(String(t.sq(4, 0)));
    for (const [x, y] of [[5, 0], [5, 1], [7, 0]]) expect(ids).not.toContain(String(t.sq(x, y)));
    t.answer(String(t.sq(4, 0)));
    expect([t.u('A').sq, t.u('A').nrg]).toEqual([t.sq(4, 0), 9]);
  });
});

describe('Reactions', () => {
  it('pow.psychic.deflection (7242): the damage of the triggering attack is reduced by 1d8 + INT, and no other attack', () => {
    const t = put(['AB'], { A: mage(['deflection']), B: armed() }).start('B').say('deflection');
    t.dice(PASS, [10, 6], [8, 3]).act('attack:0', 'A');
    expect([dmg(t, 'A'), t.u('A').ap, t.u('A').nrg, t.left]).toEqual([4, 8, 8, 0]);
    t.dice([10, 6], [10, 6]).act('attack:0', 'A');
    expect(dmg(t, 'A')).toBe(13);
  });
  it('pow.psychic.deflection (7242): a reduction to 0 gives a Shift of up to 3" after the attack', () => {
    const t = put(['AB..', '....'], { A: mage(['deflection']), B: armed() }).start('B');
    t.stop = true;
    t.dice(PASS, [10, 2], [8, 8]).act('attack:0', 'A');
    t.answer(t.ask!.options.find((o) => o.id.includes('deflection'))!.id);
    expect(t.ask!.title).toMatch(/Shift up to 3/);
    expect(reach(t).has(t.sq(0, 1))).toBe(true);
    t.decide({ n: t.ask!.n, act: { k: 'shift', path: reach(t).get(t.sq(0, 1)) as never } });
    expect([dmg(t, 'A'), t.u('A').sq]).toEqual([0, t.sq(0, 1)]);
  });
  it('pow.psychic.synaptic-backlash (7248): 1d6 + INT psychic to the attacker, after the attack has damaged the caster', () => {
    const t = put(['AB'], { A: mage(['synaptic-backlash']), B: armed() }).start('B').say('synaptic-backlash');
    t.dice([10, 6], PASS, [6, 4]).act('attack:0', 'A');
    expect([dmg(t, 'A'), dmg(t, 'B'), t.u('A').nrg, t.left]).toEqual([9, 6, 7, 0]);
    expect(t.evs('damage').at(-1)).toMatchObject({ type: 'psychic' });
  });
  it('pow.psychic.synaptic-backlash (7248): nothing is paid when the attack did not damage the caster', () => {
    const t = put(['AB'], { A: mage(['synaptic-backlash'], { av: 30 }), B: armed() }).start('B').say('synaptic-backlash');
    t.dice([10, 6]).act('attack:0', 'A');
    expect([t.u('A').nrg, t.u('A').ap, dmg(t, 'B'), t.left]).toEqual([9, 9, 0, 0]);
  });
});

describe('Telekinetic Hand', () => {
  const hand = (): Table => put(['A.........'], { A: mage(['telekinetic-hand']) });
  const on = (t: Table, ...o: number[]): Table => act(t.dice(PASS), 'telekinetic-hand', ...o.map((x) => ({ o: [x] })));
  it('pow.psychic.telekinetic-hand (7168): moves a lever up to 2", within 6"', () => {
    const t = thing(thing(hand(), 4, 0, {}), 7, 0, {}).start('A');
    expect(no(t, 'telekinetic-hand', { o: [1] })).not.toBeNull();
    t.stop = true;
    on(t, 0);
    // A lever has nothing to open or close, so moving it is the one choice, and it is not asked.
    const ids = t.ask!.options.map((o) => o.id);
    expect(ids).toContain(String(t.sq(6, 0)));
    expect(ids).not.toContain(String(t.sq(7, 0)));
    t.answer(String(t.sq(2, 0)));
    expect([t.s.objs[0].sq, t.u('A').nrg]).toEqual([t.sq(2, 0), 9]);
  });
  it('pow.psychic.telekinetic-hand (7168): opens and closes a door', () => {
    const t = thing(hand(), 3, 0, { kind: 'door' }).set((s) => { (s.objs[0] as unknown as { x: object }).x = { open: 0 }; }).start('A');
    const open = (): unknown => (t.s.objs[0] as unknown as { x: { open: number } }).x.open;
    on(t, 0);
    expect(open()).toBe(1);
    on(t, 0);
    expect(open()).toBe(0);
  });
  it('pow.psychic.telekinetic-hand (7168): places an unattended item into a space adjacent to the caster', () => {
    const t = thing(hand(), 5, 0, { kind: 'item' }).start('A');
    t.stop = true;
    on(t, 0);
    t.answer(t.ask!.options.find((o) => o.label.startsWith('Place'))!.id);
    const ids = t.ask!.options.filter((o) => !o.no).map((o) => o.id);
    expect(ids).toContain(String(t.sq(1, 0)));
    expect(ids).not.toContain(String(t.sq(2, 0)));
    t.answer(String(t.sq(1, 0)));
    expect(t.s.objs[0].sq).toBe(t.sq(1, 0));
  });
  it('pow.psychic.telekinetic-hand (7168): no chest, trap, objective, carried, locked, or large object, and none that needs a Check', () => {
    const bad: Record<string, unknown>[] = [{ kind: 'chest' }, { kind: 'trap' }, { kind: 'barricade' }, { cv: 3 }, { held: 0 }, { acts: ['x'] }, { r: LOCKBOX }, { x: { locked: 1 } }, { x: { goal: 1 } }];
    bad.forEach((o) => {
      const t = thing(hand(), 3, 0, o).start('A');
      expect(no(t, 'telekinetic-hand', { o: [0] }), JSON.stringify(o)).not.toBeNull();
    });
    const t = thing(hand(), 3, 0, {}).start('A');
    expect(no(t, 'telekinetic-hand', { o: [0] })).toBeNull();
  });
});
