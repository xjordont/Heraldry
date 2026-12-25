import { beforeAll, describe, expect, it } from 'vitest';
import { C, legal, ready, table, type Table, type TableOpts, type Who } from '../kit.ts';

const FX = 'fx.audit-sorcery-1.';
beforeAll(async () => {
  await ready('sorcery-1', 'druidic-1');
  C.addRule(`${FX}full`, `${FX}full`, { name: 'full', mods: [{ q: 'nrgMax', v: 20 }] });
  C.addRule(`${FX}proof`, `${FX}proof`, { name: 'proof', mods: [{ q: 'immune', v: 'fire piercing' }] });
  C.addRule(`${FX}guard`, `${FX}guard`, { name: 'guard', reacts: [{ id: 'guard', on: 'declare', cost: { ap: 1 }, protects: 'choose', who: 'ally', if: 'trig.attack', effect: { k: 'reduce', roll: '3' } }] });
  C.addRule(`${FX}owl`, `${FX}owl`, { name: 'owl', mods: [{ q: 'darkvision', v: 12 }] });
  C.addRule(`${FX}far`, `${FX}far`, { name: 'far', mods: [{ q: 'range', v: 2 }] });
});
const P = 'pow.sorcery.';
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


describe('the audit of the Sorceries', () => {
  it('pow.sorcery.ember-pulse (6339): a Critical Cast adds one d4, an ally is a legal target, and a failed one still burns', () => {
    const t = put(['A.B'], { A: mage(['ember-pulse']), B: mage([], { side: 0 }) }).start('A');
    act(t.dice([20, 20], [4, 3], [4, 2]), 'ember-pulse', 'B');
    expect([dmg(t, 'B'), t.u('A').hp, t.left]).toEqual([5, 20, 0]);
  });
  it('pow.sorcery.blood-flicker (6345): needs LOS to the space, and works after a failed Casting Check for 1 HP', () => {
    const t = put(['A#..', '##..'], { A: mage(['blood-flicker']) }).start('A');
    t.stop = true;
    act(t.dice(FAIL), 'blood-flicker');
    expect(t.ask?.options.map((o) => o.id) ?? []).not.toContain(String(t.sq(2, 0)));
    const u = put(['A..'], { A: mage(['blood-flicker']) }).start('A');
    u.stop = true;
    act(u.dice(FAIL), 'blood-flicker');
    u.answer(String(u.sq(2, 0)));
    expect([u.u('A').sq, u.u('A').hp]).toEqual([u.sq(2, 0), 19]);
  });
  it('pow.sorcery.hex-glare (6351): a Monster of a higher Level is Blinded without a Check, and the Casting Check has Disadvantage', () => {
    const t = put(['A...B'], { A: mage(['hex-glare']), B: { ...WOLF, lvl: 5 } }).start('A');
    act(t.dice([20, 15], [20, 14]), 'hex-glare', 'B');
    expect([conds(t, 'B').includes('blinded'), t.left]).toEqual([true, 0]);
  });
  it('pow.sorcery.chaos-bolt (6361): the chosen type meets Immune, and another gets through', () => {
    const t = put([`A${'.'.repeat(19)}BC`], { A: mage(['chaos-bolt']), B: foe({ rules: [`${FX}proof`] }), C: foe() }).start('A');
    expect(no(t, 'chaos-bolt', 'C')).not.toBeNull();
    act(t.dice(PASS, [12, 5]), 'chaos-bolt', 'B', { opts: ['fire'] });
    expect(dmg(t, 'B')).toBe(0);
    act(t.dice(PASS, [12, 5]), 'chaos-bolt', 'B', { opts: ['ice'] });
    expect(dmg(t, 'B')).toBe(7);
  });
  it('pow.sorcery.hexflare (6367): Temporary HP that takes it all leaves the target at Max HP, and with its AP. A Monster is shaken', () => {
    const t = put(['A...B', 'W....'], { A: mage(['hexflare']), B: foe({ ap: 2, thp: 20 }), W: WOLF }).start('A');
    act(t.dice(PASS, [8, 4]), 'hexflare', 'B');
    expect([dmg(t, 'B'), t.u('B').ap]).toEqual([0, 2]);
    act(t.dice(PASS, [8, 4]), 'hexflare', 'W');
    expect(t.u('W').mon).toMatchObject({ shaken: true });
  });
  it('pow.sorcery.crackling-jolt (6373): a wall stops the Push, and the Collision adds nothing. A failed cast still Pushes', () => {
    const t = put(['A..B#', '...##'], { A: mage(['crackling-jolt']), B: foe() }).start('A');
    act(t.dice(FAIL, [6, 4]), 'crackling-jolt', 'B');
    expect([dmg(t, 'B'), t.u('B').sq, t.u('A').hp, t.left]).toEqual([6, t.sq(3, 0), 19, 0]);
    const u = put(['A..B..'], { A: mage(['crackling-jolt']), B: foe() }).start('A');
    act(u.dice(FAIL, [6, 4]), 'crackling-jolt', 'B');
    expect(u.u('B').sq).toBe(u.sq(4, 0));
  });
  it('pow.sorcery.razorwind (6379): a Large enemy half in the area suffers the one shared roll once', () => {
    const t = put(['A.......', '...B.W..', '........', '........'], { A: mage(['razorwind']), B: foe(), W: OGRE }).start('A');
    const was = t.u('W').hp, av = t.u('W').av;
    act(t.dice(PASS, [6, 5]), 'razorwind', { at: [3, 1], dir: t.sq(9, 1) });
    expect([dmg(t, 'B'), was - t.u('W').hp, t.left]).toEqual([7, 7 - av, 0]);
  });
  it('pow.sorcery.bloodspark (6385): the 2 HP are for this Power alone, and add to the 1 HP of a Wild Cast that makes it cheaper', () => {
    const t = put(['A...B'], { A: mage(['bloodspark', 'wild-cast', 'ember-pulse']), B: foe() }).start('A');
    act(t.dice(PASS), 'wild-cast');
    act(t.dice(FAIL, [10, 1]), 'bloodspark', 'B');
    expect([t.u('A').hp, t.u('A').nrg]).toEqual([17, 8]);
    act(t.dice(FAIL, [4, 1]), 'ember-pulse', 'B');
    expect(t.u('A').hp).toBe(16);
  });
  it('pow.sorcery.scorch-step (6391): one roll for both, no ally, and no space out of LOS', () => {
    const t = put(['A......E..', 'DB.##.....', '..........'], { A: mage(['scorch-step']), B: foe(), D: mage([], { side: 0 }), E: foe() }).start('A');
    expect(no(t, 'scorch-step', [6, 0], ['D'])).not.toBeNull();
    expect(no(t, 'scorch-step', [5, 2], [])).not.toBeNull();
    // B at (1,1) is a diagonal neighbour of the start, 1.5" away, and E is 1" from the destination.
    expect(no(t, 'scorch-step', [6, 0], ['B'])).not.toBeNull();
    expect(no(t, 'scorch-step', [6, 0], ['E'])).toBeNull();
    act(t.dice(FAIL, [4, 3]), 'scorch-step', [6, 0], ['E']);
    expect([dmg(t, 'E'), dmg(t, 'B'), t.u('A').hp, t.u('A').sq]).toEqual([5, 0, 19, t.sq(6, 0)]);
  });
  it('pow.sorcery.shardburst (6396): a Large enemy that fills it suffers it once, and the origin is within 12"', () => {
    const t = put([`A..W${'.'.repeat(14)}`, '....'], { A: mage(['shardburst']), W: OGRE }).start('A');
    expect(no(t, 'shardburst', { at: [14, 0] })).not.toBeNull();
    const was = t.u('W').hp;
    act(t.dice(PASS, [4, 3]), 'shardburst', { at: [3, 0] });
    expect([was - t.u('W').hp, t.left]).toEqual([5 - t.u('W').av, 0]);
  });
  it("pow.sorcery.warp-nudge (6402): it is an enemy of the target that counts, and the caster's LOS", () => {
    const t = put(['A..C...B', '.....#..', '.....#..'], { A: mage(['warp-nudge']), B: foe(), C: mage([], { side: 0 }) }).start('A');
    t.stop = true;
    act(t.dice(PASS, [20, 2]), 'warp-nudge', 'C');
    const to = ids(t);
    expect(to).toContain(String(t.sq(1, 0)));
    expect(to).not.toContain(String(t.sq(6, 0)));
    expect(to).not.toContain(String(t.sq(6, 1)));
  });
  it('pow.sorcery.feral-surge (6408): one roll against two enemies has the d6 once for both', () => {
    const t = put(['A.....', '...BC.'], { A: mage(['feral-surge', 'shardburst']), B: foe(), C: foe() }).start('A');
    act(t.dice(PASS), 'feral-surge');
    act(t.dice(PASS, [4, 1], [6, 6]), 'shardburst', { at: [3, 1] });
    expect([dmg(t, 'B'), dmg(t, 'C'), t.left]).toEqual([9, 9, 0]);
  });
  it('pow.sorcery.dark-mantle (6413): a thrown weapon is a ranged attack, and a damaging Power is no attack (R-04)', () => {
    const t = put(['A...B', '.....', '....C'], { A: mage(['dark-mantle']), B: armed(1, 'wpn.javelin'), C: mage(['chaos-bolt'], { side: 1 }) }).start('A');
    act(t.dice(PASS), 'dark-mantle');
    t.end().start('B').dice([6, 4], [6, 2]).act('attack:0:thrown', 'A');
    expect([dmg(t, 'A'), t.left]).toEqual([5, 0]);
    t.end().start('C');
    act(t.dice(PASS, [12, 6]), 'chaos-bolt', 'A');
    expect([dmg(t, 'A'), t.left]).toEqual([13, 0]);
  });
  it('pow.sorcery.unstable-shield (6418): it works after a failed Casting Check for 1 HP, against a ranged attack too, and never against a Power', () => {
    const t = put(['A...B', '.....', '....C'], { A: mage(['unstable-shield']), B: armed(1, 'wpn.shortbow'), C: mage(['chaos-bolt'], { side: 1 }) }).start('B').say('unstable-shield');
    t.dice(FAIL, [6, 4]).act('attack:0', 'A');
    // 4 + DEX 3 - 2 AV, and the Blood Price of 1.
    expect(dmg(t, 'A')).toBe(6);
    t.end().start('C').say('unstable-shield');
    act(t.dice(PASS, [12, 6]), 'chaos-bolt', 'A');
    expect([dmg(t, 'A'), t.u('A').nrg]).toEqual([14, 7]);
  });
  it('pow.sorcery.unstable-shield (6418): it is the one protective Reaction of its caster, so an ally cannot soften the same attack as well (1449)', () => {
    const t = put(['AB', 'D.'], { A: mage(['unstable-shield']), B: armed(), D: mage([], { side: 0, rules: [`${FX}guard`] }) }).start('B').say('unstable-shield', 'guard');
    t.dice(PASS, [10, 6]).act('attack:0', 'A');
    expect([dmg(t, 'A'), t.u('A').ap + t.u('D').ap]).toEqual([7, 17]);
  });
  it('pow.sorcery.spiteful-reprisal (6424): a harmful Power sets it off as well, and an attack on somebody else does not', () => {
    const t = put(['A...C', 'D....'], { A: mage(['spiteful-reprisal']), C: mage(['chaos-bolt'], { side: 1 }), D: mage([], { side: 0 }) }).start('C').say('spiteful-reprisal');
    act(t.dice(PASS, [12, 5]), 'chaos-bolt', 'D');
    expect(t.u('A').nrg).toBe(9);
    act(t.dice(PASS, [12, 5], PASS, [8, 4]), 'chaos-bolt', 'A');
    expect([dmg(t, 'A'), dmg(t, 'C'), t.u('A').nrg, t.u('A').ap]).toEqual([7, 6, 8, 8]);
  });
  it('pow.sorcery.ember-net (6430): a Boss is not Immobilized, and a failed cast still holds another', () => {
    const t = boss(put(['A...B', 'C....'], { A: mage(['ember-net']), B: OGRE, C: foe() }), 'B').start('A');
    act(t.dice(PASS), 'ember-net', 'B');
    expect(conds(t, 'B')).not.toContain('immobilized');
    act(t.dice(FAIL), 'ember-net', 'C');
    expect([conds(t, 'C').includes('immobilized'), t.u('A').hp]).toEqual([true, 19]);
  });
  it('pow.sorcery.frigid-grasp (6436): afterwards the target is not offered a Dodge', () => {
    const t = put(['A.B'], { A: mage(['frigid-grasp', 'ember-pulse']), B: foe({ ap: 3 }) }).start('A');
    act(t.dice(PASS, [4, 1]), 'ember-pulse', 'B');
    const n = t.asked.length;
    expect(n).toBeGreaterThan(0);
    act(t.dice(PASS, [6, 3], [20, 2]), 'frigid-grasp', 'B');
    const m = t.asked.length;
    act(t.dice(PASS, [4, 1]), 'ember-pulse', 'B');
    expect(t.asked.length).toBe(m);
  });
  it('pow.sorcery.vacuum-pop (6442): a Hidden enemy cannot be chosen, nor one beyond what the caster can see', () => {
    const t = put(['A..B', '...C'], { A: mage(['vacuum-pop']), B: foe({ hidden: true }), C: foe() }).start('A');
    expect(t.u('B').cond.map((c) => c.c)).toContain('hidden');
    expect(no(t, 'vacuum-pop', 'B')).not.toBeNull();
    expect(no(t, 'vacuum-pop', 'C')).toBeNull();
  });
  it('pow.sorcery.vacuum-pop (6442): something that lengthens a Range lengthens this one', () => {
    const t = put([`A${'.'.repeat(19)}B`], { A: mage(['vacuum-pop'], { rules: [`${FX}far`] }), B: foe() }).start('A');
    expect(no(t, 'vacuum-pop', 'B')).toBeNull();
  });
  it('pow.sorcery.vacuum-pop (6442): the Cover of Darkness stays (R-219), for the Casting Check (816) and for the damage', () => {
    const t = put(['A...B'], { A: mage(['vacuum-pop']), B: foe() }, { dark: true }).start('A');
    act(t.dice([20, 15], [20, 14], [4, 4], [4, 2]), 'vacuum-pop', 'B');
    expect([dmg(t, 'B'), t.left]).toEqual([4, 0]);
  });
  it('pow.sorcery.arcane-hunger (6448): a failed cast works, the last NRG goes, and Temporary HP do not add up', () => {
    const t = put(['A...B'], { A: mage(['arcane-hunger'], { thp: 3 }), B: mage([], { side: 1, nrg: 2 }) }).start('A');
    act(t.dice(PASS), 'arcane-hunger', 'B');
    expect([t.u('B').nrg, t.u('A').thp, t.u('A').hp]).toEqual([1, 5, 20]);
    act(t.dice(PASS), 'arcane-hunger', 'B');
    expect([t.u('B').nrg, t.u('A').thp]).toEqual([0, 5]);
    expect(no(t, 'arcane-hunger', 'B')).not.toBeNull();
  });
  it('pow.sorcery.wild-cast (6454): a Sorcery cast as a Reaction later in the round is the next one', () => {
    const t = put(['AB'], { A: mage(['wild-cast', 'unstable-shield']), B: armed() }).start('A');
    act(t.dice(PASS), 'wild-cast');
    t.end().start('B').say('unstable-shield').dice(PASS, [10, 6]).act('attack:0', 'A');
    expect([t.u('A').nrg, dmg(t, 'A')]).toEqual([8, 8]);
  });
  it('pow.sorcery.wild-cast (6454): a Power of another Tradition neither costs less nor uses it up', () => {
    const t = put(['A...B'], { A: mage(['wild-cast', 'bloodspark', 'pow.druidic.thorn-dart']), B: foe() }).start('A');
    act(t.dice(PASS), 'wild-cast');
    t.dice(PASS, [10, 1]).act('power:pow.druidic.thorn-dart', 'B');
    expect(t.u('A').nrg).toBe(7);
    act(t.dice(PASS, [10, 1]), 'bloodspark', 'B');
    expect(t.u('A').nrg).toBe(6);
  });
  it('pow.sorcery.sunder-will (6459): a Power of the target is no attack, and is rolled as always', () => {
    const t = put(['A...B'], { A: mage(['sunder-will']), B: mage(['chaos-bolt'], { side: 1 }) }).start('A');
    act(t.dice(PASS, [20, 2]), 'sunder-will', 'B');
    t.end().start('B');
    act(t.dice(PASS, [12, 6]), 'chaos-bolt', 'A');
    expect([dmg(t, 'A'), t.left]).toEqual([8, 0]);
  });
  it('pow.sorcery.inferno-flicker (6465): the Shift may end beside no other enemy either, and the caster may stay', () => {
    const t = put(['.......', 'A...B..', '..C....'], { A: mage(['inferno-flicker']), B: foe(), C: foe() }).start('A');
    t.stop = true;
    act(t.dice(FAIL, [4, 3]), 'inferno-flicker', 'B');
    const to = reach(t);
    expect([to.has(t.sq(1, 1)), to.has(t.sq(0, 0)), to.has(t.sq(1, 0))]).toEqual([false, true, true]);
    expect(t.u('A').hp).toBe(19);
  });
  it('pow.sorcery.summon-cinder-imp (6471): not on somebody, and a second casting replaces the first Imp (5342)', () => {
    const t = put(['A..B....'], { A: mage(['summon-cinder-imp']), B: foe() }).start('A');
    expect(no(t, 'summon-cinder-imp', [3, 0])).not.toBeNull();
    act(t.dice(FAIL), 'summon-cinder-imp', [2, 1]);
    act(t.dice(PASS), 'summon-cinder-imp', [4, 1]);
    const l = t.s.units.filter((u) => u.key === 'mon.summon.cinder-imp' && u.at === 'in');
    expect([l.length, l[0].sq, t.u('A').hp, t.u('A').nrg]).toEqual([1, t.sq(4, 1), 19, 5]);
  });
});

describe('the second audit of the Sorceries', () => {
  it('pow.sorcery.unstable-shield (6418): a Total Miss hurts the attacker after a failed cast too, and one that was not answered hurts nobody', () => {
    const t = put(['AB'], { A: mage(['unstable-shield']), B: armed() }).start('B').say('unstable-shield');
    t.dice(FAIL, [10, 1], [4, 3]).act('attack:0', 'A');
    // The Blood Price of 1, and 3 + SPI 2 for the attacker.
    expect([dmg(t, 'A'), dmg(t, 'B')]).toEqual([1, 5]);
    // The second attack of the activation has Disadvantage, and nobody answers it.
    t.dice([10, 1], [10, 1]).act('attack:0', 'A');
    expect([dmg(t, 'A'), dmg(t, 'B'), t.left]).toEqual([1, 5, 0]);
  });
  it('pow.sorcery.unstable-shield (6418): the target of the attack has it, and not somebody beside them', () => {
    const t = put(['AB', 'D.'], { A: mage(['unstable-shield']), B: armed(), D: mage([]) }).start('B').say('unstable-shield');
    t.dice([10, 6]).act('attack:0', 'D');
    expect([dmg(t, 'D'), t.u('A').nrg, t.u('A').ap]).toEqual([9, 9, 9]);
  });
  it('pow.sorcery.vacuum-pop (6442): with Darkvision the Cover of another combatant is all that is left in the dark, and it is ignored', () => {
    const who = (rules: string[]): Record<string, Who> => ({ A: mage(['vacuum-pop'], { rules }), C: foe(), B: foe() });
    const t = put(['A.C.B'], who([`${FX}owl`]), { dark: true }).start('A');
    act(t.dice(PASS, [4, 3]), 'vacuum-pop', 'B');
    expect([dmg(t, 'B'), t.left]).toEqual([5, 0]);
    // Without it both causes stand there, and the one that stays gives one Disadvantage.
    const u = put(['A.C.B'], who([]), { dark: true }).start('A');
    act(u.dice(PASS, PASS, [4, 3], [4, 1]), 'vacuum-pop', 'B');
    expect([dmg(u, 'B'), u.left]).toEqual([3, 0]);
  });
  it('pow.sorcery.vacuum-pop (6442): it takes effect after a failed Casting Check, and leaves nothing for the next attack', () => {
    const t = put(['A.C.B'], { A: { ...mage(['vacuum-pop']), plain: [3, 3, 0, 2], rec: { powers: [`${P}vacuum-pop`], items: [{ e: 'wpn.shortbow', q: 1 }] } }, C: foe(), B: foe() }).start('A');
    act(t.dice(FAIL, [4, 3]), 'vacuum-pop', 'B');
    expect([dmg(t, 'B'), dmg(t, 'A')]).toEqual([5, 1]);
    // 1d6 + DEX 3 with the Disadvantage from Cover: two dice.
    t.dice([6, 4], [6, 2]).act('attack:0', 'B');
    expect([dmg(t, 'B'), t.left]).toEqual([10, 0]);
  });
});

describe('the sweep: rows that were corrected, audited by somebody else', () => {
  it('pow.sorcery.vacuum-pop (6442): Cover Terrain beside the target is ignored as well, a Critical Cast adds one d4, it costs 1 AP and 2 NRG, and the Blood Price of 1 HP after a failure alone (6332)', () => {
    const t = put(['A..iB'], { A: mage(['vacuum-pop']), B: foe() }).start('A');
    act(t.dice([20, 20], [4, 3], [4, 1]), 'vacuum-pop', 'B');
    expect([dmg(t, 'B'), t.left, t.u('A').ap, t.u('A').nrg, dmg(t, 'A')]).toEqual([3 + 2 + 1, 0, 8, 7, 0]);
    act(t.dice(FAIL, [4, 3]), 'vacuum-pop', 'B');
    expect([dmg(t, 'B'), dmg(t, 'A')]).toEqual([6 + 5, 1]);
  });
});
