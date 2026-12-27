// The independent audit of batch divine-1: the likeliest mistake of each entry. Every number is worked out from the text.
import { beforeAll, describe, expect, it } from 'vitest';
import { C, ready, table, type Table, type TableOpts, type Who } from '../kit.ts';
import { speedOf } from '../../src/engine/move.ts';
import { addCond } from '../../src/engine/unit.ts';

const FULL = 'fx.audit-divine-1.full', SHADE = 'fx.audit-divine-1.shade', PROOF = 'fx.audit-divine-1.proof', BLEED = 'fx.audit-divine-1.bleed';
beforeAll(async () => {
  await ready('divine-1', 'arcane-1');
  C.addRule(FULL, FULL, { name: 'Full', mods: [{ q: 'nrgMax', v: 9 }] });
  C.addRule(SHADE, SHADE, { name: 'Shade', mods: [{ q: 'hideAnywhere', v: 'cover' }] });
  C.addRule(PROOF, PROOF, { name: 'Proof', mods: [{ q: 'immune', v: 'holy' }] });
  C.addRule(BLEED, BLEED, { name: 'Drain', acts: [{ id: 'go', name: 'Drain', cost: {}, target: [{ t: 'unit', who: 'any', range: 24 }], do: [{ op: 'lose', to: 'tgt', roll: '3' }] }] });
});
const id = (s: string): string => (s.includes('.') ? s : `pow.divine.${s}`), cast = (s: string): string => `power:${id(s)}`;
const priest = (s: string | string[], x: Partial<Who> = {}, spi = 2): Who => ({ plain: [0, 0, 0, spi], ap: 9, nrg: 9, luck: 0, ...x, rules: [FULL, ...(x.rules ?? [])], rec: { powers: [s].flat().map(id), ...x.rec } });
const foe = (x: Partial<Who> = {}): Who => ({ plain: [0, 0, 0, 0], side: 1, hp: 40, luck: 0, ...x });
const pal = (x: Partial<Who> = {}): Who => foe({ side: 0, ...x });
const swing = (x: Partial<Who> = {}): Who => ({ plain: [3, 0, 0, 0], ap: 9, hp: 40, luck: 0, ...x, rec: { items: [{ e: 'wpn.longsword', q: 1 }] } });
const put = (rows: string[], who: Record<string, Who>, x: Partial<TableOpts> = {}): Table => table({ rows, who, ...x }).set((s) => { for (const u of s.units) delete u.x?.martial; });
const lost = (t: Table, who: string): number => 40 - t.u(who).hp;
const conds = (t: Table, who: string): string[] => t.u(who).cond.map((c) => c.c);
const afflict = (t: Table, who: string, ...c: ('frightened' | 'prone' | 'burning' | 'cursed' | 'stunned')[]): Table => t.run((g) => { for (const x of c) addCond(g, g.s.units[t.id(who)], x, {}); });
const hidden = (t: Table, who: string): Table => t.set((s) => { s.units[t.id(who)].cond.push({ c: 'hidden', by: -1 }); });
/** Answers a granted Shift with a path along the top row. */
const slide = (t: Table, ...x: number[]): Table => t.decide({ n: t.ask!.n, act: { k: 'shift', path: x.map((q) => [q, 'w']) } } as never);
const OK: [number, number] = [20, 15];

describe('audit of divine Tier 0', () => {
  it('pow.divine.sacred-spark (5919): a Critical Cast adds one d4 (5324)', () => {
    const t = put(['A...B'], { A: priest('sacred-spark'), B: foe() }).start('A').dice([20, 20], [4, 1], [4, 2]).act(cast('sacred-spark'), 'B');
    expect([lost(t, 'B'), t.left]).toEqual([3, 0]);
  });
  it('pow.divine.sign-of-warding (5925): for the caster too, for no enemy, and gone with the round', () => {
    const t = put(['AC'], { A: priest('sign-of-warding', { hp: 40 }), C: swing({ side: 1 }) }).start('A');
    expect(t.no(cast('sign-of-warding'), 'C')).not.toBeNull();
    t.dice(OK).act(cast('sign-of-warding'), 'A').end().round().start('C').dice([10, 8]).act('attack:0', 'A');
    expect(lost(t, 'A')).toBe(11);
  });
  it('pow.divine.lantern-of-faith (5931): the Light lifts the Darkness, and an ally in it stays Hidden', () => {
    const t = put(['A...B', '..C..'], { A: priest(['lantern-of-faith', 'sacred-spark']), B: foe(), C: pal({ rules: [SHADE] }) }, { dark: true });
    hidden(t, 'C').start('A').dice(OK).act(cast('lantern-of-faith'), [3, 1]);
    expect(conds(t, 'C')).toContain('hidden');
    t.dice(OK, [4, 3]).act(cast('sacred-spark'), 'B');
    expect([lost(t, 'B'), t.left]).toEqual([3, 0]);
  });
  it('pow.divine.oathspark (5939): 1" reaches a diagonal neighbour (2.6, owner)', () => {
    const t = put(['A..', '.B.', '...'], { A: priest('oathspark'), B: foe() }).start('A');
    expect(t.no(cast('oathspark'), 'B')).toBeNull();
  });
  it('pow.divine.steadfast-word (5945): the caster can use it on themselves, and other conditions stay', () => {
    const t = put(['A.B'], { A: priest('steadfast-word'), B: foe() });
    afflict(t, 'A', 'prone', 'cursed').start('A').say('yes');
    expect(t.no(cast('steadfast-word'), 'B')).not.toBeNull();
    t.dice(OK, OK).act(cast('steadfast-word'), 'A');
    expect([conds(t, 'A'), t.u('A').ap]).toEqual([['cursed'], 8]);
  });
  it('pow.divine.mark-of-challenge (5951): the attacks of a Monster too, and those of nobody else', () => {
    const go = (mark: boolean): unknown[] => {
      const t = put(['A.....', '.....C', '.....B'], { A: priest('mark-of-challenge'), B: { m: 'mon.goblin' }, C: pal() }).start('A');
      if (mark) t.dice(OK).act(cast('mark-of-challenge'), 'B');
      return t.free().end().start('B').evs('damage.roll').find((e) => e.u === t.id('B'))!.dis as unknown[];
    };
    expect([go(false).length, go(true).length]).toEqual([0, 1]);
  });
});

describe('audit of divine Tier 1', () => {
  it('pow.divine.sacred-flame (5961): 24" and no farther, and a d10 more on a Critical Cast', () => {
    const t = put([`A${'.'.repeat(23)}BC`], { A: priest('sacred-flame'), B: foe(), C: foe() }).start('A');
    expect(t.no(cast('sacred-flame'), 'C')).not.toBeNull();
    t.dice([20, 20], [10, 3], [10, 4]).act(cast('sacred-flame'), 'B');
    expect([lost(t, 'B'), t.left]).toEqual([9, 0]);
  });
  it('pow.divine.guiding-light (5967): a Power is no attack, and does not use up the Advantage', () => {
    const t = put(['AC', 'B.'], { A: priest(['guiding-light', 'sacred-spark']), B: foe(), C: swing() }).start('A').dice(OK, [8, 5]).act(cast('guiding-light'), 'B');
    t.dice(OK, [4, 3]).act(cast('sacred-spark'), 'B').end().start('C').dice([10, 2], [10, 8]).act('attack:0', 'B');
    expect([lost(t, 'B'), t.left]).toEqual([7 + 3 + 11, 0]);
  });
  it('pow.divine.healing-touch (5973): an ally at 0 HP gets up again, and a Critical Cast restores 1d6 more', () => {
    const t = put(['AB'], { A: priest('healing-touch'), B: pal() }).set((s) => { s.units[1].hp = 0; }).start('A').dice([20, 20], [6, 4], [10, 3]).act(cast('healing-touch'), 'B');
    expect([t.u('B').hp, t.left]).toEqual([9, 0]);
    const full = put(['AB'], { A: priest('healing-touch'), B: pal() }).set((s) => { s.units[1].hp = s.units[1].hpMax - 1; }).start('A').dice(OK, [10, 9]).act(cast('healing-touch'), 'B');
    expect(full.u('B').hp).toBe(full.u('B').hpMax);
  });
  it('pow.divine.blessing (5979): a Critical Cast makes it +2, and three allies are too many', () => {
    const t = put(['ABDE', '.C..'], { A: priest('blessing'), B: priest('sacred-spark', {}, 0), C: foe(), D: pal(), E: pal() }).start('A').say('+1');
    expect(t.no(cast('blessing'), ['B', 'D', 'E'])).not.toBeNull();
    t.dice([20, 20]).act(cast('blessing'), ['B']).end().start('B').dice([20, 10], [4, 3]).act(cast('sacred-spark'), 'C');
    expect([lost(t, 'C'), t.left]).toEqual([3, 0]);
  });
  it('pow.divine.armour-of-faith (5985): two castings do not add up (500)', () => {
    const t = put(['AB.C'], { A: priest('armour-of-faith'), B: pal(), C: swing({ side: 1 }) }).start('A').dice(OK, OK).act(cast('armour-of-faith'), 'B').act(cast('armour-of-faith'), 'B').end().start('C');
    t.move(2, 0).dice([10, 8]).act('attack:0', 'B');
    expect(lost(t, 'B')).toBe(9);
  });
  it('pow.divine.smite (5991): a Power that is no melee attack leaves it, and it ends with the round', () => {
    const who = (): Record<string, Who> => ({ A: { ...swing(), plain: [3, 0, 0, 2], nrg: 9, rules: [FULL], rec: { powers: ['smite', 'sacred-spark'].map(id), items: [{ e: 'wpn.longsword', q: 1 }] } }, B: foe() });
    const t = put(['AB'], who()).start('A').dice(OK).act(cast('smite')).dice(OK, [4, 3]).act(cast('sacred-spark'), 'B').dice([10, 5], [8, 4]).act('attack:0', 'B');
    expect([lost(t, 'B'), t.left]).toEqual([3 + 8 + 6, 0]);
    const old = put(['AB'], who()).start('A').dice(OK).act(cast('smite')).end().round().start('A').dice([10, 5]).act('attack:0', 'B');
    expect(lost(old, 'B')).toBe(8);
  });
  it('pow.divine.sanctuary (5996): every attack asks for its own Check, and one against somebody else for none', () => {
    const t = put(['AB', '.C'], { A: priest('sanctuary', { hp: 40 }), B: pal(), C: swing({ side: 1 }) }).start('A').dice(OK).act(cast('sanctuary'), 'B').end().start('C');
    t.dice([10, 5]).act('attack:0', 'A');
    expect([lost(t, 'A'), t.left]).toEqual([8, 0]);
    t.dice(OK, [10, 5], [10, 5]).act('attack:0', 'B');
    const was = lost(t, 'B');
    t.dice(OK, [10, 5], [10, 5]).act('attack:0', 'B');
    expect([was, t.evs('check').filter((e) => e.u === t.id('C')).length]).toEqual([8, 2]);
  });
  it('pow.divine.turn-the-unholy (6002): "all" leaves no choice: both Undead in range, but not one who is out of sight', () => {
    const t = put(['A.B....', '...C...'], { A: priest('turn-the-unholy'), B: { m: 'mon.undead-warrior' }, C: { m: 'mon.undead-warrior' } }).start('A');
    expect(t.no(cast('turn-the-unholy'), ['B'])).not.toBeNull();
    t.dice(OK).act(cast('turn-the-unholy'), ['B', 'C']);
    expect([t.u('B').rules.length > 0, t.u('C').rules.length > 0]).toEqual([true, true]);
    const w = put(['A.B..', '###..', 'C....'], { A: priest('turn-the-unholy'), B: { m: 'mon.undead-warrior' }, C: { m: 'mon.undead-warrior' } }).start('A');
    expect(w.no(cast('turn-the-unholy'), ['B'])).toBeNull();
  });
  it('pow.divine.censure (6008): 12" and no farther, and not against an ally', () => {
    const go = (gap: number, side: 0 | 1): number => put([`A${'.'.repeat(gap - 1)}B`, 'C'], { A: priest('sacred-spark', { hp: 40 }), B: priest('censure', { side }), C: foe({ side: side ? 1 : 0 })})
      .start('A').say('Censure').free().act(cast('sacred-spark'), 'C').u('B').ap;
    expect([go(12, 1), go(13, 1)]).toEqual([8, 9]);
    const t = put(['AB', 'C.'], { A: priest('sacred-spark'), B: priest('censure'), C: foe() }).start('A').say('Censure').dice([20, 12 - 2], [4, 3]).act(cast('sacred-spark'), 'C');
    expect([t.u('B').ap, lost(t, 'C')]).toEqual([9, 3]);
  });
  it('pow.divine.divine-guard (6014): not for the caster, not beyond 6", and not against a Power', () => {
    const go = (rows: string[], who: string): number => put(rows, { A: priest('divine-guard', { hp: 40 }), B: pal(), C: swing({ side: 1 }) }).start('C').say('Divine Guard').free().act('attack:0', who).u('A').ap;
    expect(go(['A.....B', '......C'], 'B')).toBe(8);
    expect(go(['A......B', '.......C'], 'B')).toBe(9);
    expect(go(['A.....B', 'C......'], 'A')).toBe(9);
    const p = put(['AB..C'], { A: priest('divine-guard'), B: pal(), C: priest('sacred-spark', { side: 1 }) }).start('C').say('Divine Guard').dice(OK, [4, 3]).act(cast('sacred-spark'), 'B');
    expect([p.u('A').ap, lost(p, 'B')]).toEqual([9, 3]);
  });
  it('pow.divine.purify (6020): Stunned ends, no enemy can be chosen, and nothing ends that is not negative', () => {
    // Owner, D-39: allies cannot target somebody Hidden either, unless they can see them.
    const EYES = 'fx.audit-divine-1.eyes';
    C.addRule(EYES, EYES, { name: 'Eyes', mods: [{ q: 'seeHidden' }] });
    const t = put(['AB......C'], { A: priest('purify', { rules: [EYES] }), B: pal({ rules: [SHADE] }), C: foe() });
    hidden(afflict(t, 'B', 'stunned'), 'B').start('A');
    expect(t.no(cast('purify'), 'C')).not.toBeNull();
    t.dice(OK).act(cast('purify'), 'B');
    expect(conds(t, 'B')).toEqual(['hidden']);
  });
  it('pow.divine.consecrated-ground (6026): nothing for an ally outside the area, or for an enemy inside', () => {
    const t = put(['A.C..', '..DB.'], { A: priest('consecrated-ground'), B: pal(), C: swing({ side: 1 }), D: swing() }).start('A').dice(OK).act(cast('consecrated-ground'), { at: [1, 0] }).end().start('C');
    t.dice([10, 8]).act('attack:0', 'D').dice([10, 8], [10, 8]).act('attack:0', 'B');
    const zone = t.s.zones.find((z) => z.name === 'Consecrated Ground')!;
    expect([!!zone, lost(t, 'B')]).toEqual([true, 11]);
    const inside = JSON.stringify(zone).includes(String(t.sq(2, 0)));
    expect([lost(t, 'D'), inside]).toEqual([10, true]);
    t.end().start('D').dice([10, 8]).act('attack:0', 'C');
    expect(lost(t, 'C')).toBe(11);
  });
  it('pow.divine.radiant-step (6032): 6" and no farther, and not beside an enemy, diagonals included', () => {
    const t = put(['A.......', '....B...'], { A: priest('radiant-step'), B: foe() }).start('A');
    t.stop = true;
    t.dice(OK).act(cast('radiant-step'));
    const at = t.ask!.options.map((o) => Number(o.id));
    expect([2, 3, 5, 6, 7].map((q) => at.includes(q))).toEqual([true, false, false, true, false]);
  });
  it('pow.divine.hymn-of-courage (6037): the +1 is for SPI Checks alone, the caster is no ally, and five are too many', () => {
    const t = put(['ABDEF', 'GC...'], { A: priest('hymn-of-courage'), B: priest('pow.arcane.arcane-dart', {}, 0), C: foe(), D: pal(), E: pal(), F: pal(), G: pal() }).start('A');
    expect(t.no(cast('hymn-of-courage'), 'A')).not.toBeNull();
    expect(t.no(cast('hymn-of-courage'), ['B', 'D', 'E', 'F', 'G'])).not.toBeNull();
    t.dice(OK).act(cast('hymn-of-courage'), ['B', 'D', 'E', 'F']).end().start('B').dice([20, 11]).act(cast('pow.arcane.arcane-dart'), 'C');
    expect([lost(t, 'C'), t.left]).toEqual([0, 0]);
  });
  it('pow.divine.judgement (6043): who was hurt before makes the Check although this deals nothing, and a Monster fails it', () => {
    const t = put(['A...B'], { A: priest('judgement'), B: foe({ ap: 3, rules: [PROOF] }) }).set((s) => { s.units[1].hp -= 1; }).start('A').dice(OK, [4, 3], [20, 3]).act(cast('judgement'), 'B');
    expect([t.u('B').ap, t.left]).toEqual([2, 0]);
    const m = put(['A...B'], { A: priest('judgement'), B: { m: 'mon.goblin', hp: 40 } }).start('A').dice(OK, [4, 3]).act(cast('judgement'), 'B');
    expect([!!m.u('B').mon!.shaken, m.left]).toEqual([true, 0]);
  });
  it('pow.divine.lightbind (6049): never below 0", and two castings do not add up', () => {
    const t = put(['A...B'], { A: priest('lightbind'), B: foe({ spd: 3 }) }).start('A').dice(OK).act(cast('lightbind'), 'B');
    expect(speedOf(t.s, t.u('B'), 'walk')).toBe(0);
    const u = put(['A...B'], { A: priest('lightbind'), B: foe({ spd: 10 }) }).start('A'), was = speedOf(u.s, u.u('B'), 'walk');
    u.dice(OK, OK).act(cast('lightbind'), 'B').act(cast('lightbind'), 'B');
    expect(was - speedOf(u.s, u.u('B'), 'walk')).toBe(8);
  });
  it('pow.divine.warding-sigil (6055): a loss of HP does not use it up, damage that it stops does, and the caster cannot have it', () => {
    const t = put(['ABC'], { A: priest('warding-sigil', { rules: [BLEED] }), B: pal(), C: swing({ side: 1 }) }).start('A');
    expect(t.no(cast('warding-sigil'), 'A')).not.toBeNull();
    t.dice(OK).act(cast('warding-sigil'), 'B').act(`ability:${BLEED}#act.go`, 'B');
    expect(lost(t, 'B')).toBe(3);
    t.end().start('C').dice([10, 2], [6, 6]).act('attack:0', 'B');
    expect([lost(t, 'B'), t.left]).toEqual([3, 0]);
    t.dice([10, 8], [10, 8]).act('attack:0', 'B');
    expect(lost(t, 'B')).toBe(3 + 11);
  });
  it('pow.divine.dawnbolt (6061): a Hidden enemy cannot be chosen, and the next Power meets Cover as always', () => {
    const t = put(['A.C.B'], { A: priest(['dawnbolt', 'sacred-spark']), B: foe(), C: foe() }).start('A').dice(OK, [8, 5]).act(cast('dawnbolt'), 'B').dice(OK, OK, [4, 3], [4, 2]).act(cast('sacred-spark'), 'B');
    expect([lost(t, 'B'), t.left]).toEqual([7 + 2, 0]);
    expect(put(['A..cB'], { A: priest('dawnbolt'), B: foe({ hidden: true }) }).start('A').no(cast('dawnbolt'), 'B')).toMatch(/Hidden/);
  });
  it('pow.divine.dawnbolt (6061, R-219): the Cover of Darkness gives no Disadvantage', () => {
    const t = put(['A...B'], { A: priest('dawnbolt'), B: foe() }, { dark: true }).start('A').dice(OK, [8, 5]).act(cast('dawnbolt'), 'B');
    expect([lost(t, 'B'), t.left]).toEqual([7, 0]);
  });
  it('pow.divine.mercy (6067): the Shift is 2" at most, may be left out, and costs nothing', () => {
    const go = (): Table => { const t = afflict(put(['AB......C'], { A: priest('mercy'), B: pal({ ap: 1 }), C: foe() }), 'B', 'prone').start('A'); t.stop = true; return t.dice(OK).act(cast('mercy'), 'B'); };
    expect(() => slide(go(), 2, 3, 4)).toThrow();
    const t = slide(go(), 2, 3), no = go().answer('no');
    expect([t.u('B').sq, t.u('B').ap, no.u('B').sq, conds(no, 'B')]).toEqual([3, 1, 1, []]);
  });
  it('pow.divine.vow-of-focus (6073): the next Prayer uses it up, also one that has nothing to gain from it', () => {
    const t = put(['AB'], { A: priest(['vow-of-focus', 'lightbind', 'armour-of-faith', 'sacred-flame', 'pow.arcane.arcane-bolt']), B: foe() }).start('A');
    t.dice(OK).act(cast('vow-of-focus'));
    // Armour of Faith costs 1 AP and 1 NRG, and neither can be less.
    t.dice(OK).act(cast('armour-of-faith'), 'A');
    const was = t.u('A').nrg;
    t.dice(OK, [10, 3]).act(cast('sacred-flame'), 'B');
    expect(was - t.u('A').nrg).toBe(2);
  });
  it('pow.divine.vow-of-focus (6073): an Arcane Spell leaves it, and a Prayer cast as a Reaction uses it', () => {
    const t = put(['AB', '.C'], { A: priest(['vow-of-focus', 'divine-guard', 'pow.arcane.arcane-bolt']), B: pal(), C: swing({ side: 1 }) }).start('A').dice(OK).act(cast('vow-of-focus'));
    t.dice([20, 18], [12, 3]).act(cast('pow.arcane.arcane-bolt'), 'C');
    expect([t.u('A').ap, t.u('A').nrg]).toEqual([7, 7]);
    t.end().start('C').say('Divine Guard').dice(OK, [10, 8]).act('attack:0', 'B');
    expect([t.u('A').ap, t.u('A').nrg, lost(t, 'B')]).toEqual([6, 6, 9]);
  });
});

describe('second audit of divine-1', () => {
  it('pow.divine.dawnbolt (6061): Cover from terrain or a rule does nothing, for 1 AP and 3 NRG within 24"', () => {
    C.addRule('fx.audit-divine-1.cover', 'fx.audit-divine-1.cover', { name: 'Shelter', mods: [{ q: 'cover' }] });
    const go = (rows: string[], more: Partial<Who> = {}): Table => put(rows, { A: priest('dawnbolt'), B: foe(more) }).start('A');
    for (const t of [go(['A...B'], { rules: ['fx.audit-divine-1.cover'] }), go(['A..iB'])]) {
      t.dice(OK, [8, 5]).act(cast('dawnbolt'), 'B');
      expect([lost(t, 'B'), t.left, t.u('A').ap, t.u('A').nrg]).toEqual([7, 0, 8, 6]);
    }
    const far = (n: number): string | null => go(['A' + '.'.repeat(n - 1) + 'B']).no(cast('dawnbolt'), 'B');
    expect([far(24), far(25) === null]).toEqual([null, false]);
  });
  it('pow.divine.dawnbolt (6061, 698, 791, 812): no LOS across Cover Terrain, and Darkness covers nobody adjacent', () => {
    expect(put(['A..c.B'], { A: priest('dawnbolt'), B: foe() }).start('A').no(cast('dawnbolt'), 'B')).not.toBeNull();
    const t = put(['AB'], { A: priest('dawnbolt'), B: foe() }, { dark: true }).start('A').dice(OK, [8, 5]).act(cast('dawnbolt'), 'B');
    expect([lost(t, 'B'), t.left]).toEqual([7, 0]);
  });
  it('pow.divine.dawnbolt (6061, 5281): no Power crosses a zone that lets none through', () => {
    C.addRule('fx.audit-divine-1.seal', 'fx.audit-divine-1.seal', { name: 'Seal', acts: [{ id: 'go', name: 'Seal', cost: {}, target: [{ t: 'point', range: 12 }], do: [{ op: 'zone', at: 't0', shape: { aura: 1 }, seal: true, name: 'Seal' }] }] });
    const t = put(['A.....B'], { A: priest('dawnbolt', { rules: ['fx.audit-divine-1.seal'] }), B: foe() }).start('A');
    expect(t.no(cast('dawnbolt'), 'B')).toBeNull();
    t.act('ability:fx.audit-divine-1.seal#act.go', [3, 0]);
    expect(t.no(cast('dawnbolt'), 'B')).not.toBeNull();
  });
  it('pow.divine.dawnbolt (6061, 5324): a Critical Cast adds one d8, the damage is holy, and nothing stays on the caster', () => {
    const t = put(['A.C.B'], { A: priest('dawnbolt'), B: foe(), C: foe({ rules: [PROOF] }) }).start('A').dice([20, 20], [8, 5], [8, 4]).act(cast('dawnbolt'), 'B');
    expect([lost(t, 'B'), t.left]).toEqual([11, 0]);
    t.dice(OK, [8, 5]).act(cast('dawnbolt'), 'C');
    expect([lost(t, 'C'), t.left, t.evs('grant').length]).toEqual([0, 0, 0]);
  });
});

describe('the sweep: rows that were corrected, audited by somebody else', () => {
  it('pow.divine.dawnbolt (6061): 3 NRG or nothing, an ally is a legal target, and a failed Casting Check costs as much and deals nothing', () => {
    const go = (nrg: number, side: 0 | 1 = 1): Table => put(['A.C.B'], { A: priest('dawnbolt', { nrg }), B: foe({ side }), C: foe() }).start('A');
    expect([go(2).no(cast('dawnbolt'), 'B') === null, go(3).no(cast('dawnbolt'), 'B'), go(3, 0).no(cast('dawnbolt'), 'B')]).toEqual([false, null, null]);
    const t = go(3).dice([20, 2]).act(cast('dawnbolt'), 'B');
    expect([lost(t, 'B'), t.u('A').ap, t.u('A').nrg, t.left]).toEqual([0, 8, 0, 0]);
  });
});
