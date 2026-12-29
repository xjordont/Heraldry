import { beforeAll, describe, expect, it } from 'vitest';
import { C, ready, table, type Table, type TableOpts, type Who } from '../kit.ts';
import { speedOf } from '../../src/engine/move.ts';
import { addCond } from '../../src/engine/unit.ts';

const FULL = 'fx.divine-1.full';
beforeAll(async () => { await ready('divine-1', 'arcane-1'); C.addRule(FULL, FULL, { name: 'Full', mods: [{ q: 'nrgMax', v: 9 }] }); });
const id = (s: string): string => (s.includes('.') ? s : `pow.divine.${s}`);
const cast = (s: string): string => `power:${id(s)}`;
const priest = (s: string | string[], x: Partial<Who> = {}, spi = 2): Who => ({ plain: [0, 0, 0, spi], ap: 9, nrg: 9, ...x, rules: [FULL, ...(x.rules ?? [])], rec: { powers: [s].flat().map(id), ...x.rec } });
const foe = (x: Partial<Who> = {}): Who => ({ plain: [0, 0, 0, 0], side: 1, hp: 40, luck: 0, ...x });
const pal = (x: Partial<Who> = {}): Who => ({ plain: [0, 0, 0, 0], hp: 40, luck: 0, ...x });
const swing = (x: Partial<Who> = {}): Who => ({ plain: [3, 0, 0, 0], ap: 9, hp: 40, luck: 0, ...x, rec: { items: [{ e: 'wpn.longsword', q: 1 }] } });
const put = (rows: string[], who: Record<string, Who>, x: Partial<TableOpts> = {}): Table => table({ rows, who, ...x }).set((s) => { for (const u of s.units) delete u.x?.martial; });
const lost = (t: Table, who: string, from = 40): number => from - t.u(who).hp;
const conds = (t: Table, who: string): string[] => t.u(who).cond.map((c) => c.c);
const afflict = (t: Table, who: string, ...c: ('frightened' | 'prone' | 'burning' | 'cursed' | 'stunned')[]): Table => t.run((g) => { for (const x of c) addCond(g, g.s.units[t.id(who)], x, {}); });
const hidden = (t: Table, who: string): Table => t.set((s) => { s.units[t.id(who)].cond.push({ c: 'hidden', by: -1 }); });

describe('divine Tier 0', () => {
  it('pow.divine.sacred-spark (5919): 1d4 holy, within 10"', () => {
    const t = put(['A.........B.C'], { A: priest('sacred-spark'), B: foe(), C: foe() }).start('A');
    expect(t.no(cast('sacred-spark'), 'C')).not.toBeNull();
    t.dice([20, 15], [4, 3]).act(cast('sacred-spark'), 'B');
    expect([lost(t, 'B'), t.u('A').nrg, t.u('A').ap]).toEqual([3, 9, 8]);
  });
  it('pow.divine.sign-of-warding (5925): +1 AV the next time AV is applied, once, for self or an ally within 6"', () => {
    const t = put(['AB.C'], { A: priest('sign-of-warding'), B: pal(), C: swing({ side: 1 }) }).start('A').dice([20, 15]).act(cast('sign-of-warding'), 'B').end().start('C');
    t.move(2, 0).dice([10, 8]).act('attack:0', 'B');
    expect(lost(t, 'B')).toBe(10);
    t.dice([10, 8], [10, 8]).act('attack:0', 'B');
    expect(lost(t, 'B')).toBe(10 + 11);
    expect(put(['A......B'], { A: priest('sign-of-warding'), B: pal() }).start('A').no(cast('sign-of-warding'), 'B')).not.toBeNull();
  });
  it('pow.divine.lantern-of-faith (5931): an Aura 5" of Light until the end of the round, and enemies in it lose Hidden', () => {
    C.addRule('fx.divine-1.shade', 'fx.divine-1.shade', { name: 'Shade', mods: [{ q: 'hideAnywhere', v: 'cover' }] });
    const t = put(['A.......B.....C', '...............'], { A: priest('lantern-of-faith'), B: foe({ rules: ['fx.divine-1.shade'] }), C: foe({ rules: ['fx.divine-1.shade'] }) });
    hidden(hidden(t, 'B'), 'C').start('A').dice([20, 15]).act(cast('lantern-of-faith'), [5, 1]);
    expect([conds(t, 'B').includes('hidden'), conds(t, 'C').includes('hidden')]).toEqual([false, true]);
    expect(t.s.zones.find((z) => z.name === 'Lantern of Faith')?.light).toBe(true);
    t.end().round();
    expect(t.s.zones.some((z) => z.name === 'Lantern of Faith')).toBe(false);
  });
  it('pow.divine.oathspark (5939): 1d6 + SPI holy within 1"', () => {
    const t = put(['AB.C'], { A: priest('oathspark'), B: foe(), C: foe() }).start('A');
    expect(t.no(cast('oathspark'), 'C')).not.toBeNull();
    t.dice([20, 15], [6, 4]).act(cast('oathspark'), 'B');
    expect([lost(t, 'B'), t.u('A').nrg]).toEqual([6, 8]);
  });
  it('pow.divine.steadfast-word (5945): removes Frightened, and lets a Prone ally Stand for 0 AP', () => {
    const t = put(['AB'], { A: priest('steadfast-word'), B: pal({ ap: 1 }) });
    afflict(t, 'B', 'frightened', 'prone').start('A').say('yes').dice([20, 15]).act(cast('steadfast-word'), 'B');
    expect([conds(t, 'B'), t.u('B').ap]).toEqual([[], 1]);
  });
  it('pow.divine.steadfast-word (5945): standing is the target\'s choice, and nobody stands whom a rule keeps down', () => {
    C.addRule('fx.divine-1.pin', 'fx.divine-1.pin', { name: 'Pinned', mods: [{ q: 'noUse', v: 'stand' }] });
    const no = put(['AB'], { A: priest('steadfast-word'), B: pal() });
    afflict(no, 'B', 'prone').start('A').say('no').dice([20, 15]).act(cast('steadfast-word'), 'B');
    expect(conds(no, 'B')).toContain('prone');
    const pin = put(['AB'], { A: priest('steadfast-word'), B: pal({ rules: ['fx.divine-1.pin'] }) });
    afflict(pin, 'B', 'prone').start('A').say('yes').dice([20, 15]).act(cast('steadfast-word'), 'B');
    expect(conds(pin, 'B')).toContain('prone');
  });
  it('pow.divine.mark-of-challenge (5951): Disadvantage on damage against allies of the caster, not against the caster, until the end of the round', () => {
    const go = (): Table => put(['AC.', 'B..'], { A: priest('mark-of-challenge'), B: swing({ side: 1 }), C: pal() }).start('A').dice([20, 15]).act(cast('mark-of-challenge'), 'B').end().start('B');
    const ally = go().dice([10, 8], [10, 2]).act('attack:0', 'C');
    expect([lost(ally, 'C'), ally.left]).toEqual([5, 0]);
    const me = go().dice([10, 8]).act('attack:0', 'A');
    expect(lost(me, 'A', me.u('A').hpMax)).toBe(11);
    const later = go().end().round().start('B').dice([10, 8]).act('attack:0', 'C');
    expect(lost(later, 'C')).toBe(11);
  });
});

describe('divine Tier 1', () => {
  it('pow.divine.sacred-flame (5961): 1d10 + SPI holy within 24"', () => {
    const t = put(['A...B'], { A: priest('sacred-flame'), B: foe() }).start('A').dice([20, 15], [10, 7]).act(cast('sacred-flame'), 'B');
    expect([lost(t, 'B'), t.u('A').nrg]).toEqual([9, 7]);
  });
  it('pow.divine.guiding-light (5967): 1d8 + SPI holy, and Advantage on the next attack damage roll against them alone', () => {
    const t = put(['AC', 'B.'], { A: priest('guiding-light'), B: foe(), C: swing() }).start('A').dice([20, 15], [8, 5]).act(cast('guiding-light'), 'B');
    expect(lost(t, 'B')).toBe(7);
    t.end().start('C').dice([10, 2], [10, 8]).act('attack:0', 'B');
    expect([lost(t, 'B'), t.left]).toEqual([7 + 11, 0]);
    t.dice([10, 2], [10, 8]).act('attack:0', 'B');
    expect(lost(t, 'B')).toBe(7 + 11 + 5);
  });
  it('pow.divine.healing-touch (5973): restores 1d10 + SPI HP to self or an ally within 1"', () => {
    const t = put(['AB.C'], { A: priest('healing-touch'), B: pal({ hp: 20 }), C: pal() }).set((s) => { s.units[1].hp = 3; }).start('A');
    expect(t.no(cast('healing-touch'), 'C')).not.toBeNull();
    t.dice([20, 15], [10, 7]).act(cast('healing-touch'), 'B');
    expect(t.u('B').hp).toBe(12);
  });
  it('pow.divine.blessing (5979): +1 to the next Check of up to 2 allies, not of the caster', () => {
    const t = put(['ABC'], { A: priest('blessing'), B: pal(), C: pal() }).start('A');
    expect(t.no(cast('blessing'), 'A')).not.toBeNull();
    t.dice([20, 15]).act(cast('blessing'), ['B', 'C']);
    expect([t.u('B').rules.length > 0, t.u('C').rules.length > 0]).toEqual([true, true]);
    const u = put(['AB..C'], { A: priest('blessing'), B: priest('sacred-spark', {}, 0), C: foe() }).start('A').dice([20, 15]).act(cast('blessing'), ['B']).end().start('B');
    // 11 + 1 passes, and the second 11 fails.
    u.dice([20, 11], [4, 3]).act(cast('sacred-spark'), 'C');
    expect(lost(u, 'C')).toBe(3);
    u.dice([20, 11]).act(cast('sacred-spark'), 'C');
    expect([lost(u, 'C'), u.left]).toEqual([3, 0]);
  });
  it('pow.divine.armour-of-faith (5985): +2 AV until the end of the round', () => {
    const t = put(['AB.C'], { A: priest('armour-of-faith'), B: pal(), C: swing({ side: 1 }) }).start('A').dice([20, 15]).act(cast('armour-of-faith'), 'B').end().start('C');
    t.move(2, 0).dice([10, 8], [10, 8], [10, 8]).act('attack:0', 'B').act('attack:0', 'B');
    expect(lost(t, 'B')).toBe(9 * 2);
  });
  it('pow.divine.smite (5991): the next melee damage deals 1d8 + SPI holy more, once', () => {
    const t = put(['AB'], { A: { plain: [3, 0, 0, 2], ap: 9, nrg: 9, hp: 40, rules: [FULL], rec: { powers: [id('smite')], items: [{ e: 'wpn.longsword', q: 1 }] } }, B: foe() }).start('A');
    t.dice([20, 15]).act(cast('smite')).dice([10, 5], [8, 4]).act('attack:0', 'B');
    expect([lost(t, 'B'), t.left]).toEqual([8 + 6, 0]);
    t.dice([10, 5], [10, 5]).act('attack:0', 'B');
    expect(lost(t, 'B')).toBe(14 + 8);
  });
  it('pow.divine.smite (6068): a Total Miss does not use it up (RC532 1602)', () => {
    const t = put(['AB'], { A: { plain: [3, 0, 0, 2], ap: 9, nrg: 9, hp: 40, rules: [FULL], rec: { powers: [id('smite')], items: [{ e: 'wpn.longsword', q: 1 }] } }, B: foe() }).start('A');
    t.dice([20, 15]).act(cast('smite')).dice([10, 1], [8, 4]).act('attack:0', 'B');
    expect(lost(t, 'B')).toBe(0);
    t.free().dice([10, 5], [10, 5], [8, 4]).act('attack:0', 'B');
    expect([lost(t, 'B'), t.left]).toEqual([8 + 6, 0]);
  });
  const ward = (attacker: Who, spi: [number, number][], rows = ['AB..', '..C.']): Table => {
    const t = put(rows, { A: priest('sanctuary'), B: pal(), C: attacker }).start('A').dice([20, 15]).act(cast('sanctuary'), 'B').end().start('C');
    return t.dice(...spi);
  };
  it('pow.divine.sanctuary (5996): a failed SPI Check loses the attack, and its cost, when there is no other target', () => {
    const t = ward(swing({ side: 1 }), [[20, 3]], ['.B..', '.C..', '....', 'A...']).act('attack:0', 'B');
    expect([lost(t, 'B'), t.u('C').ap, t.left]).toEqual([0, 8, 0]);
    const ok = ward(swing({ side: 1 }), [[20, 15], [10, 5]], ['.B..', '.C..', '....', 'A...']).act('attack:0', 'B');
    expect(lost(ok, 'B')).toBe(8);
  });
  const beast = (m: string, boss: boolean): Table => put(['AB.W'], { A: priest('sanctuary'), B: pal(), W: { m, ap: 9 } }).set((s) => { s.units[2].mon!.boss = boss; }).start('A').dice([20, 15]).act(cast('sanctuary'), 'B').free().end();
  it('pow.divine.sanctuary (5996): a Monster that is no Boss fails without a roll, and must choose another target, until the end of the round', () => {
    // The Goblin is nearest to B, the ward: its attacks go to A, or are lost.
    const t = beast('mon.goblin', false).start('W');
    expect([t.u('B').hp, t.evs('damage.roll').some((e) => (e.tg as number[]).includes(1))]).toEqual([40, false]);
    const later = beast('mon.goblin', false).round().start('W');
    expect(later.evs('damage.roll').some((e) => (e.tg as number[]).includes(1))).toBe(true);
  });
  it('pow.divine.sanctuary (5996): a Boss instead rolls the base damage dice with Disadvantage', () => {
    const t = beast('mon.gorebeak-bear', true).start('W');
    const roll = t.evs('damage.roll').find((e) => (e.tg as number[]).includes(1))!;
    expect((roll.dis as unknown[]).length).toBeGreaterThan(0);
  });
  it('pow.divine.turn-the-unholy (6002): every Undead or Fiend within 6" and nobody else', () => {
    const t = put(['A.B....C', '.D......'], { A: priest('turn-the-unholy'), B: { m: 'mon.undead-warrior' }, C: { m: 'mon.undead-warrior' }, D: foe() }).start('A');
    expect(t.no(cast('turn-the-unholy'), 'D')).not.toBeNull();
    t.dice([20, 15]).act(cast('turn-the-unholy'), 'B');
    expect([t.u('B').rules.some((r) => r.r.includes('turn')), t.u('C').rules.some((r) => r.r.includes('turn')), t.left]).toEqual([true, false, 0]);
    expect(put(['A.D'], { A: priest('turn-the-unholy'), D: foe() }).start('A').no(cast('turn-the-unholy'))).not.toBeNull();
  });
  it('pow.divine.turn-the-unholy (6002): a turned one cannot close in on an enemy, and cannot make melee attacks, until the end of the round', () => {
    const go = (rows: string[]): Table => put(rows, { A: priest('turn-the-unholy'), B: { m: 'mon.undead-warrior' } }).start('A').dice([20, 15]).act(cast('turn-the-unholy'), 'B').free().end();
    const far = go(['A....B..']), was = far.u('B').sq;
    far.start('B');
    expect(far.u('B').sq).toBeGreaterThanOrEqual(was);
    const near = go(['AB......']).start('B');
    expect(near.evs('attack')).toHaveLength(0);
    const later = go(['AB......']).round().start('B');
    expect(later.evs('attack').length).toBeGreaterThan(0);
  });
  it('pow.divine.turn-the-unholy (6002): a Boss instead uses no AI Step, and its first attack damage roll has Disadvantage', () => {
    const t = put(['AB......'], { A: priest('turn-the-unholy'), B: { m: 'mon.undead-warrior', ap: 9 } }).set((s) => { s.units[1].mon!.boss = true; }).start('A').dice([20, 15]).act(cast('turn-the-unholy'), 'B').free().end();
    t.start('B');
    const rolls = t.evs('damage.roll').filter((e) => e.u === t.id('B'));
    expect(rolls.map((e) => (e.dis as unknown[]).length > 0)[0]).toBe(true);
    expect(rolls.length).toBeGreaterThan(1);
    expect(rolls.slice(1).every((e) => !String(e.dis).includes('Turned'))).toBe(true);
  });
  const censured = (say: string[], nat: number): Table => {
    const t = put(['A...B'], { A: priest('pow.arcane.arcane-bolt', {}, 0), B: priest('censure', { side: 1, hp: 40, luck: 0 }) }).start('A').say(...say);
    return t.dice(...(say.length ? [[20, 15] as [number, number], [20, nat] as [number, number]] : [[20, nat] as [number, number]]), [12, 5]).act(cast('pow.arcane.arcane-bolt'), 'B');
  };
  it('pow.divine.censure (6008): the declared Power\'s Casting Check suffers -3', () => {
    const t = censured(['Censure'], 14);
    expect([lost(t, 'B'), t.u('B').ap, t.u('B').nrg]).toEqual([0, 8, 8]);
    expect(lost(censured(['Censure'], 15), 'B')).toBe(5);
    expect(lost(censured([], 14), 'B')).toBe(5);
  });
  it('pow.divine.divine-guard (6014): +2 AV for an ally in range, against that attack alone', () => {
    const t = put(['AB...', '.C...'], { A: priest('divine-guard', {}, 0), B: pal(), C: swing({ side: 1 }) }).start('C').say('Divine Guard');
    t.dice([20, 15], [10, 8]).act('attack:0', 'B');
    expect([lost(t, 'B'), t.u('A').ap, t.u('A').nrg]).toEqual([9, 8, 7]);
    t.dice([10, 8], [10, 8]).act('attack:0', 'B');
    expect(lost(t, 'B')).toBe(9 + 11);
  });
  it('pow.divine.purify (6020): ends one negative condition of an ally, the one that the caster chooses', () => {
    const t = put(['AB'], { A: priest('purify'), B: pal() });
    afflict(t, 'B', 'burning', 'cursed').start('A').say('Cursed').dice([20, 15]).act(cast('purify'), 'B');
    expect(conds(t, 'B')).toEqual(['burning']);
    expect(put(['AB'], { A: priest('purify'), B: pal() }).start('A').no(cast('purify'), 'A')).not.toBeNull();
  });
  it('pow.divine.consecrated-ground (6026): +1 AV and +1 to Checks for allies in a 2" square, not for the caster, until the end of the round', () => {
    const t = put(['AB...', '.C...'], { A: priest('consecrated-ground'), B: pal(), C: swing({ side: 1 }) }).start('A').dice([20, 15]).act(cast('consecrated-ground'), { at: [0, 0] }).end().start('C');
    t.dice([10, 8]).act('attack:0', 'B');
    expect(lost(t, 'B')).toBe(10);
    t.dice([10, 8], [10, 8]).act('attack:0', 'A');
    expect(lost(t, 'A', t.u('A').hpMax)).toBe(11);
  });
  it('pow.divine.consecrated-ground (6026): the +1 counts for an ally\'s Check in the square', () => {
    const t = put(['AB..C', '.....'], { A: priest('consecrated-ground'), B: priest('sacred-spark', {}, 0), C: foe() }).start('A').dice([20, 15]).act(cast('consecrated-ground'), { at: [0, 0] }).end().start('B');
    t.dice([20, 11], [4, 3]).act(cast('sacred-spark'), 'C');
    expect([lost(t, 'C'), t.left]).toEqual([3, 0]);
  });
  it('pow.divine.radiant-step (6032): teleports up to 6", never beside an enemy', () => {
    const t = put(['A....B'], { A: priest('radiant-step'), B: foe() }).start('A');
    t.stop = true;
    t.dice([20, 15]).act(cast('radiant-step'));
    const at = t.ask!.options.map((o) => Number(o.id));
    expect([at.includes(3), at.includes(4), at.includes(6)]).toEqual([true, false, false]);
  });
  it('pow.divine.hymn-of-courage (6037): up to 4 allies lose Frightened, are Immune to it, and gain +1 to SPI Checks', () => {
    const t = put(['ABC', '...'], { A: priest('hymn-of-courage'), B: priest('sacred-spark', {}, 0), C: foe() });
    afflict(t, 'B', 'frightened').start('A').dice([20, 15]).act(cast('hymn-of-courage'), ['B']);
    expect(conds(t, 'B')).toEqual([]);
    afflict(t, 'B', 'frightened');
    expect(conds(t, 'B')).toEqual([]);
    t.end().start('B').dice([20, 11], [4, 3]).act(cast('sacred-spark'), 'C');
    expect(lost(t, 'C')).toBe(3);
    t.end().round();
    afflict(t, 'B', 'frightened');
    expect(conds(t, 'B')).toEqual(['frightened']);
  });
  it('pow.divine.judgement (6043): 1d4 + SPI, then a SPI Check or lose 1 AP if below Max HP', () => {
    const t = put(['A...B'], { A: priest('judgement'), B: foe({ ap: 3, hp: 20 }) }).start('A').dice([20, 15], [4, 3], [20, 3]).act(cast('judgement'), 'B');
    expect([t.u('B').hp, t.u('B').ap]).toEqual([15, 2]);
    const pass = put(['A...B'], { A: priest('judgement'), B: foe({ ap: 3 }) }).start('A').dice([20, 15], [4, 3], [20, 18]).act(cast('judgement'), 'B');
    expect(pass.u('B').ap).toBe(3);
  });
  it('pow.divine.judgement (6043): nobody at their Max HP makes the Check', () => {
    C.addRule('fx.divine-1.unholy', 'fx.divine-1.unholy', { name: 'Proof', mods: [{ q: 'immune', v: 'holy' }] });
    const t = put(['A...B'], { A: priest('judgement', {}, 0), B: foe({ ap: 3, hp: 20, rules: ['fx.divine-1.unholy'] }) }).start('A').dice([20, 15], [4, 3]).act(cast('judgement'), 'B');
    expect([t.u('B').hp, t.u('B').ap, t.left]).toEqual([20, 3, 0]);
  });
  it('pow.divine.lightbind (6049): Speed 4" less until the end of the round', () => {
    const t = put(['A...B'], { A: priest('lightbind'), B: foe() }).start('A');
    const was = speedOf(t.s, t.u('B'), 'walk');
    t.dice([20, 15]).act(cast('lightbind'), 'B');
    expect(was - speedOf(t.s, t.u('B'), 'walk')).toBe(8);
    t.end().round();
    expect(speedOf(t.s, t.u('B'), 'walk')).toBe(was);
  });
  it('pow.divine.warding-sigil (6055): the first damage is reduced by 1d6 + the caster\'s SPI, once', () => {
    const t = put(['AB.C'], { A: priest('warding-sigil'), B: pal(), C: swing({ side: 1 }) }).start('A').dice([20, 15]).act(cast('warding-sigil'), 'B').end().start('C');
    t.move(2, 0).dice([10, 8], [6, 3]).act('attack:0', 'B');
    expect(lost(t, 'B')).toBe(11 - 5);
    t.dice([10, 8], [10, 8]).act('attack:0', 'B');
    expect(lost(t, 'B')).toBe(6 + 11);
  });
  it('pow.divine.dawnbolt (6061): 1d8 + SPI holy, and Cover does nothing against it', () => {
    const t = put(['A.C.B'], { A: priest('dawnbolt'), B: foe(), C: foe() }).start('A').dice([20, 15], [8, 5]).act(cast('dawnbolt'), 'B');
    expect([lost(t, 'B'), t.u('A').nrg, t.left]).toEqual([7, 6, 0]);
  });
  it('pow.divine.mercy (6067): removes Prone, and a Shift of up to 2" that ends beside no enemy', () => {
    const t = put(['AB..C'], { A: priest('mercy'), B: pal(), C: foe() });
    afflict(t, 'B', 'prone').start('A');
    t.stop = true;
    t.dice([20, 15]).act(cast('mercy'), 'B');
    expect(conds(t, 'B')).toEqual([]);
    expect(() => t.shift(3, 0)).toThrow();
    t.shift(2, 0);
    expect(t.u('B').sq).toBe(2);
  });
  it('pow.divine.vow-of-focus (6073): the next Tier 1 Prayer costs 1 less AP and NRG, each to no less than 1', () => {
    const t = put(['A...B'], { A: priest(['vow-of-focus', 'sacred-flame', 'sacred-spark', 'guiding-light']), B: foe() }).start('A');
    const spent = (p: string, die: number): [number, number] => { const { ap, nrg } = t.u('A'); t.dice([20, 15], [die, 2]).act(cast(p), 'B'); return [ap - t.u('A').ap, nrg - t.u('A').nrg]; };
    t.dice([20, 15]).act(cast('vow-of-focus'));
    expect([t.u('A').ap, t.u('A').nrg]).toEqual([9, 8]);
    // A Tier 0 Prayer neither gets it nor uses it up.
    expect(spent('sacred-spark', 4)).toEqual([1, 0]);
    expect(spent('guiding-light', 8)).toEqual([1, 1]);
    expect(spent('guiding-light', 8)).toEqual([2, 2]);
    t.end().round().start('A').dice([20, 15]).act(cast('vow-of-focus'));
    expect(spent('sacred-flame', 10)).toEqual([1, 1]);
  });
});

describe('Critical Casts of buffs and wards (5326)', () => {
  it('pow.divine.warding-sigil (6055): a Critical Cast may add 1 to the reduction', () => {
    const t = put(['AB.C'], { A: priest('warding-sigil'), B: pal(), C: swing({ side: 1 }) }).start('A').say('+1').dice([20, 20]).act(cast('warding-sigil'), 'B').end().start('C');
    t.move(2, 0).dice([10, 8], [6, 3]).act('attack:0', 'B');
    expect(lost(t, 'B')).toBe(11 - 6);
  });
  it('pow.divine.divine-guard (6014): a Critical Cast may add 1 to the AV', () => {
    const t = put(['AB...', '.C...'], { A: priest('divine-guard', {}, 0), B: pal(), C: swing({ side: 1 }) }).start('C').say('Divine Guard', '+1');
    t.dice([20, 20], [10, 8]).act('attack:0', 'B');
    expect(lost(t, 'B')).toBe(8);
  });
});
