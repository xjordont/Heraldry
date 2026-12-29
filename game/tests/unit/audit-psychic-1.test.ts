import { beforeAll, describe, expect, it } from 'vitest';
import { C, legal, ready, table, type Table, type TableOpts, type Who } from '../kit.ts';

const FX = 'fx.audit-psychic-1.';
beforeAll(async () => {
  await ready('psychic-1', 'druidic-1');
  C.addRule(`${FX}full`, `${FX}full`, { name: 'full', mods: [{ q: 'nrgMax', v: 20 }] });
  C.addRule(`${FX}proof`, `${FX}proof`, { name: 'proof', mods: [{ q: 'immune', v: 'fire piercing' }] });
  C.addRule(`${FX}sap`, `${FX}sap`, { name: 'sap', acts: [{ id: 'sap', name: 'sap', cost: {}, target: [{ t: 'unit', who: 'enemy', range: 24 }], do: [{ op: 'lose', to: 'tgt', roll: '3' }] }] });
  C.addRule(`${FX}arts`, `${FX}arts`, { name: 'arts', acts: [
    { id: 'paid', name: 'paid', cost: { ap: 2 }, target: [{ t: 'unit', who: 'enemy', range: 'melee', attack: { how: 'melee' } }], do: [{ op: 'attack', who: 'self', at: 't0', how: 'melee' }] },
    { id: 'free', name: 'free', cost: {}, target: [{ t: 'unit', who: 'enemy', range: 'melee', attack: { how: 'melee' } }], do: [{ op: 'attack', who: 'self', at: 't0', how: 'melee', free: true }] },
  ] });
  // One blow back for 1 AP, and one for nothing.
  for (const [id, ap] of [['spite', 1], ['gift', 0]] as const) C.addRule(`${FX}${id}`, `${FX}${id}`, { name: id, reacts: [{ id, on: 'declare', cost: ap ? { ap } : {}, if: 'trig.attack && in(trig.tg, self)', after: true, do: [{ op: 'attack', who: 'self', at: 'by', how: 'melee' }] }] });
  C.addRule(`${FX}door`, `${FX}door`, { name: 'door', acts: [{ id: 'open', name: 'open', cost: { ap: 1 }, do: [{ op: 'object', how: 'set', x: { open: 1 } }] }] });
  C.addRule(`${FX}stuck`, `${FX}stuck`, { name: 'stuck', acts: [{ id: 'open', name: 'open', cost: { ap: 1 }, do: [{ op: 'check', who: 'self', ab: 'STR', pass: [{ op: 'object', how: 'set', x: { open: 1 } }] }] }] });
});
const P = 'pow.psychic.';
/** The casting ability is 2: a 15 passes a Casting Check, and a 2 fails it. 9 AP, 9 NRG, and 20 HP. */
const mage = (p: string[], x: Partial<Who> = {}): Who => ({ plain: [0, 0, 2, 0], ap: 9, nrg: 9, lvl: 3, ...x, rules: [`${FX}full`, ...(x.rules ?? [])], rec: { powers: p.map((i) => (i.startsWith('pow.') ? i : P + i)), ...x.rec } });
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


/** The same board, with a "yes" ready for every question that says "may". */
const glad: typeof put = (...x) => put(...x).say(...Array<string>(9).fill('yes'));
describe('the audit of the Psychic Abilities', () => {
  it('pow.psychic.mind-needle (7162): a failed Casting Check deals nothing, and a Critical Cast adds 1d6', () => {
    const t = put(['A...B'], { A: mage(['mind-needle']), B: foe() }).start('A');
    act(t.dice(FAIL), 'mind-needle', 'B');
    expect(dmg(t, 'B')).toBe(0);
    act(t.dice([20, 20], [6, 4], [6, 1]), 'mind-needle', 'B');
    expect([dmg(t, 'B'), t.left]).toEqual([5, 0]);
  });
  it('pow.psychic.mind-spike (7184): AV does not meet psychic damage, and it asks a higher Monster for no Check', () => {
    const t = put(['A...W'], { A: mage(['mind-spike']), W: OGRE }).start('A');
    const was = t.u('W').hp;
    act(t.dice(PASS, [10, 7]), 'mind-spike', 'W');
    expect([was - t.u('W').hp, t.left]).toEqual([9, 0]);
  });
  it('pow.psychic.telekinetic-push (7190): only the pushed one suffers from the Collision', () => {
    const t = put(['AB.C..'], { A: mage(['telekinetic-push']), B: foe(), C: foe() }).start('A');
    act(t.dice(PASS, [8, 5]), 'telekinetic-push', 'B');
    expect([dmg(t, 'B'), dmg(t, 'C'), t.u('B').sq]).toEqual([7, 0, t.sq(2, 0)]);
  });
  it('pow.psychic.telekinetic-pull (7196): it ends beside the caster, and works on an ally', () => {
    const t = put(['A..B'], { A: mage(['telekinetic-pull']), B: mage([], { side: 0 }) }).start('A');
    act(t.dice(PASS), 'telekinetic-pull', 'B');
    expect([t.u('B').sq, dmg(t, 'B')]).toEqual([t.sq(1, 0), 0]);
  });
  it('pow.psychic.neural-jolt (7202): a Monster of a higher Level gives no Disadvantage, because it is asked for no Check, and is not shaken', () => {
    const t = put(['A...W'], { A: mage(['neural-jolt']), W: OGRE }).start('A');
    act(t.dice(PASS, [6, 3]), 'neural-jolt', 'W');
    expect([t.left, !!t.u('W').mon?.shaken]).toEqual([0, false]);
  });
  it('pow.psychic.mind-rend (7288): the AI Steps come back after the next activation', () => {
    const t = put(['A.........W'], { A: mage(['mind-rend']), W: WOLF }).start('A');
    act(t.dice(PASS, [4, 3]), 'mind-rend', 'W');
    const held = (): number => t.u('W').rules.filter((r) => r.r.startsWith(P)).length;
    expect(held()).toBe(1);
    t.free().end().round();
    expect(held()).toBe(1);
    t.start('W');
    expect(held()).toBe(0);
  });
  // RC532 7285: "Gain +1 to one Check you make before the end of the round. Say that you are using it before you roll."
  it('pow.psychic.precognition (7208): the next Check may be the Casting Check of a second Precognition', () => {
    const t = glad(['A...B'], { A: mage(['precognition']), B: foe() }).start('A');
    act(t.dice(PASS), 'precognition');
    act(t.dice([20, 10]), 'precognition');
    expect(t.evs('check').at(-1)).toMatchObject({ total: 13 });
    act(t.dice([20, 10]), 'precognition');
    expect(t.evs('check').at(-1)).toMatchObject({ total: 13 });
  });
  it('pow.psychic.psychic-veil (7213): an ally whom the caster walks away from loses it (R-210)', () => {
    const shots = (walk: boolean): number => {
      const t = put(['CA........', '..........', '..........', '..........', 'B.........'], { A: mage(['psychic-veil'], { spd: 6 }), C: mage([], { side: 0 }), B: armed(1, 'wpn.shortbow') }).start('A');
      act(t.dice(PASS), 'psychic-veil');
      if (walk) t.move(6, 0);
      t.end().start('B').dice([6, 5], [6, 2]).act('attack:0', 'C');
      return t.left;
    };
    expect([shots(false), shots(true)]).toEqual([0, 1]);
  });
  it('pow.psychic.thought-snare (7218): a Monster of a higher Level gives the Casting Check Disadvantage, and rolls nothing', () => {
    const t = put(['A...W'], { A: mage(['thought-snare']), W: OGRE }).start('A');
    act(t.dice([20, 15], [20, 12]), 'thought-snare', 'W');
    expect([conds(t, 'W').includes('immobilized'), t.left]).toEqual([true, 0]);
  });
  it('pow.psychic.mind-link (7224): the ally may attack the Hidden, and Darkness gives no Disadvantage. A wall still blocks', () => {
    const t = put(['AB...C', '.#....', '.D....'], { A: mage(['mind-link']), B: armed(0, 'wpn.shortbow'), C: foe({ hidden: true }), D: foe() }, { dark: true }).start('B');
    expect(t.no('attack:0', 'C')).not.toBeNull();
    t.end().start('A');
    act(t.dice(PASS), 'mind-link', 'B');
    t.end().start('B');
    expect(t.no('attack:0', 'D')).not.toBeNull();
    t.dice([6, 4]).act('attack:0', 'C');
    expect([dmg(t, 'C'), t.left]).toEqual([7, 0]);
  });
  it('pow.psychic.focus-transfer (7230): no enemy, and a second one in the round gives the same ally nothing (5336)', () => {
    const t = put(['AB', 'C.'], { A: mage(['focus-transfer']), B: mage([], { side: 0, ap: 1 }), C: foe() }).start('A');
    expect(no(t, 'focus-transfer', 'C')).not.toBeNull();
    act(t.dice(PASS), 'focus-transfer', 'B');
    act(t.dice(PASS), 'focus-transfer', 'B');
    expect([t.u('B').ap, t.u('A').ap]).toEqual([2, 7]);
  });
  it('pow.psychic.psychic-static (7236): a Monster is shaken in place of the lost AP, without a roll, and a Hero is offered no Dodge', () => {
    const t = put(['A......', '...B...', '...W...'], { A: mage(['psychic-static', 'mind-needle']), W: WOLF, B: foe({ ap: 3 }) }).start('A');
    act(t.dice(PASS, [20, 2]), 'psychic-static', { at: [3, 1] });
    expect([t.u('W').mon?.shaken, t.u('B').ap, t.left]).toEqual([true, 2, 0]);
    const n = t.asked.length;
    act(t.dice(PASS, [6, 1]), 'mind-needle', 'B');
    expect(t.asked.length).toBe(n);
  });
  it('pow.psychic.deflection (7242): a failed Casting Check reduces nothing, and AV that stopped it all gives no Shift', () => {
    const t = put(['AB.', '...'], { A: mage(['deflection']), B: armed() }).start('B').say('deflection');
    t.dice(FAIL, [10, 6]).act('attack:0', 'A');
    expect([dmg(t, 'A'), t.u('A').nrg]).toEqual([9, 8]);
    const u = put(['AB.', '...'], { A: mage(['deflection'], { av: 30 }), B: armed() }).start('B').say('deflection');
    u.dice(PASS, [10, 6]).free().act('attack:0', 'A');
    expect([dmg(u, 'A'), u.asked.some((a) => /Shift/.test(a.title))]).toEqual([0, false]);
  });
  it('pow.psychic.synaptic-backlash (7248): a harmful Power sets it off, one that damages somebody else does not, and beyond 12" nothing does', () => {
    const t = put(['A...C', 'D....'], { A: mage(['synaptic-backlash']), C: mage(['mind-spike'], { side: 1 }), D: mage([], { side: 0 }) }).start('C').say('synaptic-backlash');
    act(t.dice(PASS, [10, 5]), 'mind-spike', 'D');
    expect(t.u('A').nrg).toBe(9);
    act(t.dice(PASS, [10, 5], PASS, [6, 4]), 'mind-spike', 'A');
    expect([dmg(t, 'A'), dmg(t, 'C'), t.u('A').nrg]).toEqual([7, 6, 7]);
    const u = put([`A${'.'.repeat(12)}C`], { A: mage(['synaptic-backlash']), C: mage(['mind-spike'], { side: 1 }) }).start('C').say('synaptic-backlash');
    act(u.dice(PASS, [10, 5]), 'mind-spike', 'A');
    expect([dmg(u, 'A'), u.u('A').nrg]).toEqual([7, 9]);
  });
  it('pow.psychic.astral-step (7254): a failed cast leaves the caster where they are, and no space out of LOS is offered', () => {
    const t = put(['A.#..', '..#..'], { A: mage(['astral-step']) }).start('A');
    t.stop = true;
    act(t.dice(FAIL), 'astral-step');
    expect([t.ask!.point, t.u('A').sq]).toEqual(['act', t.sq(0, 0)]);
    act(t.dice(PASS), 'astral-step');
    expect(ids(t)).toContain(String(t.sq(1, 0)));
    expect(ids(t)).not.toContain(String(t.sq(3, 0)));
  });
  it('pow.psychic.mental-scramble (7259): a Power of the target is no attack', () => {
    const t = put(['A...B'], { A: mage(['mental-scramble']), B: mage(['mind-spike'], { side: 1 }) }).start('A');
    act(t.dice(PASS, [20, 2]), 'mental-scramble', 'B');
    t.end().start('B');
    act(t.dice(PASS, [10, 5]), 'mind-spike', 'A');
    expect([dmg(t, 'A'), t.left]).toEqual([7, 0]);
  });
  it('pow.psychic.empathic-mend (7265): never above Max HP, a Critical Cast restores 1d6 more, and no enemy is a legal target', () => {
    const t = put(['AB'], { A: mage(['empathic-mend'], { hp: 3 }), B: foe() }).start('A');
    expect(no(t, 'empathic-mend', 'B')).not.toBeNull();
    act(t.dice([20, 20], [6, 4], [10, 5]), 'empathic-mend', 'A');
    expect(t.u('A').hp).toBe(14);
    act(t.dice(PASS, [10, 9]), 'empathic-mend', 'A');
    expect(t.u('A').hp).toBe(20);
  });
  it('pow.psychic.reality-pin (7271): the target cannot teleport by their own Power either, and may still walk', () => {
    const t = put(['A...B.......'], { A: mage(['reality-pin']), B: mage(['astral-step'], { side: 1 }) }).start('A');
    act(t.dice(PASS, [20, 2]), 'reality-pin', 'B');
    t.end().start('B');
    if (no(t, 'astral-step') === null) act(t.dice(PASS), 'astral-step');
    expect(t.u('B').sq).toBe(t.sq(4, 0));
    t.free().move(7, 0);
    expect(t.u('B').sq).toBe(t.sq(7, 0));
  });
  it('pow.psychic.threat-sense (7277): an attack that AV stops takes no damage, so it is kept. HP loss is no damage', () => {
    const t = put(['AB'], { A: mage(['threat-sense'], { av: 9 }), B: armed(1, 'wpn.longsword', { ap: 9, rules: [`${FX}sap`] }) }).start('A');
    act(t.dice(PASS), 'threat-sense');
    t.end().start('B').dice([10, 6]).act('attack:0', 'A');
    expect([dmg(t, 'A'), t.left]).toEqual([0, 0]);
    t.act(`ability:${FX}sap#act.sap`, 'A');
    expect(dmg(t, 'A')).toBe(3);
    t.set((s) => { s.units[0].av = 0; }).dice([10, 8], [10, 8], [6, 1], [6, 2]).act('attack:0', 'A');
    expect([dmg(t, 'A'), t.left]).toEqual([9, 0]);
  });
  it('pow.psychic.lapse (7282): a free attack costs no AP, and stays legal', () => {
    const t = put(['AB'], { A: mage(['lapse']), B: armed(1, 'wpn.longsword', { rules: [`${FX}arts`] }) }).start('A');
    const ab = (id: string): string => `ability:${FX}arts#act.${id}`;
    t.end().start('B');
    expect([t.no(ab('paid'), 'A'), t.no(ab('free'), 'A')]).toEqual([null, null]);
    t.end().round().start('A');
    act(t.dice(PASS, [20, 2]), 'lapse', 'B');
    t.end().start('B');
    expect(t.no('attack:0', 'A')).not.toBeNull();
    expect(t.no(ab('free'), 'A')).toBeNull();
    t.dice([10, 4]).act(ab('free'), 'A');
    expect(dmg(t, 'A')).toBe(7);
  });
  it('pow.psychic.lapse (7282): AP cannot be spent on an attack inside an ability either', () => {
    const t = put(['AB'], { A: mage(['lapse']), B: armed(1, 'wpn.longsword', { rules: [`${FX}arts`] }) }).start('A');
    act(t.dice(PASS, [20, 2]), 'lapse', 'B');
    t.end().start('B');
    expect(t.no(`ability:${FX}arts#act.paid`, 'A')).not.toBeNull();
  });
  it('pow.psychic.lapse (7282): no Reflex Attack, which costs 1 AP', () => {
    const t = put(['AB...', '.....'], { A: mage(['lapse'], { spd: 6 }), B: armed() }).start('A');
    act(t.dice(PASS, [20, 2]), 'lapse', 'B');
    t.say('react.reflex').move(0, 1).move(0, 4);
    expect([dmg(t, 'A'), t.left]).toEqual([0, 0]);
  });
  it("pow.psychic.anchor-thought (7294): the ally may still spend AP, and a Neural Jolt takes none", () => {
    const t = put(['AB..C'], { A: mage(['anchor-thought']), B: mage(['mind-needle'], { side: 0, ap: 3 }), C: mage(['neural-jolt'], { side: 1 }) }).start('A');
    act(t.dice(PASS), 'anchor-thought', 'B');
    t.end().start('C');
    act(t.dice(PASS, [6, 1], [20, 2]), 'neural-jolt', 'B');
    expect(t.u('B').ap).toBe(3);
    t.end().start('B');
    act(t.dice(PASS, [6, 1]), 'mind-needle', 'C');
    expect(t.u('B').ap).toBe(2);
  });
  it('pow.psychic.thought-barrier (7174): a STR Check against a Power has no +2 and does not use it up', () => {
    const t = put(['A...B'], { A: mage(['thought-snare', 'pow.druidic.tanglefoot']), B: mage(['thought-barrier'], { side: 1 }) }).start('B');
    act(t.dice(PASS), 'thought-barrier', 'B');
    t.end().start('A').dice([20, 19], [20, 13]).act('power:pow.druidic.tanglefoot', 'B');
    expect(t.evs('check').at(-1)).toMatchObject({ ab: 'STR', total: 13 });
    act(t.dice(PASS, [20, 13]), 'thought-snare', 'B');
    expect(t.evs('check').at(-1)).toMatchObject({ ab: 'SPI', total: 15 });
  });
});

describe('the audit of Telekinetic Hand', () => {
  const thing = (t: Table, x: number, o: Record<string, unknown>): Table => t.set((s) => { s.objs.push({ id: s.objs.length, kind: 'lever', key: 'k', name: 'Thing', sq: x, held: -1, ...o } as never); });
  const hand = (): Table => put(['A.........'], { A: mage(['telekinetic-hand']) });
  it('pow.psychic.telekinetic-hand (7168): a door that opens by an Interact without a Check may be opened, and one with a Check may not', () => {
    const plain = thing(hand(), 3, { kind: 'door', r: `${FX}door`, acts: [`${FX}door#act.open`], x: { open: 0 } }).start('A');
    expect(no(plain, 'telekinetic-hand', { o: [0] })).toBeNull();
    act(plain.dice(PASS), 'telekinetic-hand', { o: [0] });
    expect(plain.s.objs[0].x).toMatchObject({ open: 1 });
    const stuck = thing(hand(), 3, { kind: 'door', r: `${FX}stuck`, acts: [`${FX}stuck#act.open`], x: { open: 0 } }).start('A');
    expect(no(stuck, 'telekinetic-hand', { o: [0] })).not.toBeNull();
  });
  it('pow.psychic.telekinetic-hand (7168): an item that anybody could pick up may be placed, and one beyond 6" may not', () => {
    const t = thing(thing(hand(), 5, { kind: 'item', acts: [`${FX}door#act.open`] }), 8, { kind: 'item' }).start('A');
    expect(no(t, 'telekinetic-hand', { o: [1] })).not.toBeNull();
    expect(no(t, 'telekinetic-hand', { o: [0] })).toBeNull();
  });
  it('pow.psychic.telekinetic-hand (7168): a failed Casting Check moves nothing', () => {
    const t = thing(hand(), 4, {}).start('A');
    act(t.dice(FAIL), 'telekinetic-hand', { o: [0] });
    expect(t.s.objs[0].sq).toBe(4);
  });
});

describe('the second audit of the Psychic Abilities', () => {
  it('pow.psychic.lapse (7282): whoever passes attacks as before, and whoever fails still spends AP on what is no attack', () => {
    const t = put(['AB...'], { A: mage(['lapse', 'mind-needle']), B: { ...armed(1, 'wpn.handaxe'), nrg: 5, rec: { items: [{ e: 'wpn.handaxe', q: 1 }], powers: [`${P}mind-needle`] } } }).start('A');
    act(t.dice(PASS, [20, 19]), 'lapse', 'B');
    t.end().start('B');
    expect(t.no('attack:0', 'A')).toBeNull();
    t.end().round().start('A');
    act(t.dice(PASS, [20, 2]), 'lapse', 'B');
    t.end().start('B');
    expect(t.no('attack:0', 'A')).not.toBeNull();
    expect(t.no('attack:0:thrown', 'A')).not.toBeNull();
    // A Power is no attack (R-04).
    expect([no(t, 'mind-needle', 'A'), t.no('push', 'A')]).toEqual([null, null]);
  });
  it('pow.psychic.lapse (7282): a Reaction that spends AP on an attack is closed as well, and one that costs nothing is not', () => {
    const run = (r: string): number => {
      const t = put(['AB'], { A: { ...armed(0), ...mage(['lapse']), plain: [3, 3, 2, 0], rec: { powers: [`${P}lapse`], items: [{ e: 'wpn.longsword', q: 1 }] } }, B: armed(1, 'wpn.longsword', { rules: [`${FX}${r}`] }) }).start('A');
      act(t.dice(PASS, [20, 2]), 'lapse', 'B');
      t.free().say(r).act('attack:0', 'B');
      return t.evs('damage.roll').filter((e) => e.u === t.id('B')).length;
    };
    expect([run('spite'), run('gift')]).toEqual([0, 1]);
  });
  it('pow.psychic.lapse (7282): a Boss rolls no Check and may attack, without its AI Steps', () => {
    const t = boss(put(['AB'], { A: mage(['lapse'], { hp: 60 }), B: OGRE }), 'B').set((s) => { s.units[0].hpMax = 60; }).start('A');
    act(t.dice(PASS), 'lapse', 'B');
    expect(t.left).toBe(0);
    t.free().end().start('B');
    const rolls = t.evs('damage.roll').filter((e) => e.u === t.id('B')) as unknown as { dis: string[] }[];
    expect(rolls[0].dis).toContain('Lapse (attack)');
  });
  const thing = (t: Table, x: number, o: Record<string, unknown>): Table => t.set((s) => { s.objs.push({ id: s.objs.length, kind: 'lever', key: 'k', name: 'Thing', sq: x, held: -1, ...o } as never); });
  const hand = (rows = ['A.........'], who: Record<string, Who> = {}): Table => put(rows, { A: mage(['telekinetic-hand']), ...who });
  it('pow.psychic.telekinetic-hand (7168): nobody closes a door on a combatant who stands in it ("if legal")', () => {
    const door = { kind: 'door', x: { open: 1, pass: true } };
    const t = thing(hand(['A..B...'], { B: foe() }), 3, door).start('A');
    expect(no(t, 'telekinetic-hand', { o: [0] })).not.toBeNull();
    const free = thing(hand(['A...B..'], { B: foe() }), 3, door).start('A');
    expect(no(free, 'telekinetic-hand', { o: [0] })).toBeNull();
  });
  it('pow.psychic.telekinetic-hand (7168): nothing is moved through a wall', () => {
    const t = thing(hand(['A..#.', '...#.']), 2, {}).start('A');
    t.stop = true;
    act(t.dice(PASS), 'telekinetic-hand', { o: [0] });
    const to = ids(t);
    expect(to).toContain(String(t.sq(1, 1)));
    expect(to).not.toContain(String(t.sq(4, 0)));
    expect(to).not.toContain(String(t.sq(3, 0)));
  });
  it('pow.psychic.telekinetic-hand (7168): a trap in the shape of a lever is a trap, and a weapon that somebody dropped is an unattended item', () => {
    const trap = thing(hand(), 3, { tags: ['trap'] }).start('A');
    expect(no(trap, 'telekinetic-hand', { o: [0] })).not.toBeNull();
    const t = hand(['A..B......'], { B: armed() }).start('B');
    expect(t.s.objs).toHaveLength(0);
    t.act('drop', { opts: ['0'] }).end().start('A');
    expect(t.s.objs[0]).toMatchObject({ kind: 'item', sq: 3 });
    expect(no(t, 'telekinetic-hand', { o: [0] })).toBeNull();
  });
});

describe('the sweep: rows that were corrected, audited by somebody else', () => {
  it('pow.psychic.telekinetic-hand (7168): nothing that a scenario scores, sells, seals, or lets leave, whatever its kind, and nothing that somebody has taken up', () => {
    const at = (o: Record<string, unknown>): string | null => {
      const t = put(['A.........'], { A: mage(['telekinetic-hand']) }).set((s) => { s.objs.push({ id: 0, kind: 'item', key: 'k', name: 'Thing', sq: 3, held: -1, ...o } as never); }).start('A');
      return no(t, 'telekinetic-hand', { o: [0] });
    };
    expect(at({})).toBeNull();
    for (const o of [{ kind: 'objective' }, { x: { primary: 1 } }, { x: { sec: 'sec.x' } }, { kind: 'chest', x: { open: 1 } }, { kind: 'relic', carry: true, x: { primary: 1 } }, { cv: 1 }, { held: 0 }, { gone: true }]) expect([o, at(o) !== null]).toEqual([o, true]);
  });
  it('pow.psychic.telekinetic-hand (7168): what is moved lands on nobody and hurts nobody, and costs 1 AP and no NRG', () => {
    const t = put(['A..B......'], { A: mage(['telekinetic-hand']), B: foe() }).set((s) => { s.objs.push({ id: 0, kind: 'lever', key: 'k', name: 'Thing', sq: 4, held: -1 } as never); }).start('A');
    t.stop = true;
    act(t.dice(PASS), 'telekinetic-hand', { o: [0] });
    t.answer(String(t.sq(5, 0)));
    expect([t.s.objs[0].sq, t.u('A').ap, t.u('A').nrg, dmg(t, 'B'), t.evs('damage').length]).toEqual([t.sq(5, 0), 8, 9, 0, 0]);
  });
});
