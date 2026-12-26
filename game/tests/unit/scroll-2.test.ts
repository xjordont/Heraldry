import { beforeAll, describe, expect, it } from 'vitest';
import { addCond } from '../../src/engine/unit.ts';
import { C, legal, ready, table, type Table, type Who } from '../kit.ts';

beforeAll(async () => { await ready('scroll-2', 'scroll-1', 'arcane-1', 'arcane-2', 'arcane-3', 'monsters-basic'); });

type X = Partial<Who>;
const bag = (items: string[]) => items.map((e) => ({ e, q: 1 }));
const hero = (items: string[] = [], x: X = {}): Who => ({ plain: [3, 3, 0, 0], rec: { items: bag(items) }, ...x });
const foe = (x: X = {}): Who => ({ plain: [3, 3, 0, 0], side: 1, hp: 20, ...x });
const S = (n: string, tier = 2): string => `scr.arcane.t${tier}.scroll-of-${n}`;
const S3 = (n: string): string => S(n, 3);
/** The Casting Check of somebody with no access to Arcane Spells: two d20, both 15 (4466, 4467). */
const OK: [number, number][] = [[20, 15], [20, 15]];
/** A holds these items, the last of them a scroll, and acts first. */
const open = (items: string[], who: Record<string, Who> = {}, rows: string[] = ['A.B.....'], a: X = {}): Table =>
  table({ rows, who: { A: hero(items, { ap: 9, ...a }), B: foe(), ...who } } as never).start('A');
const lost = (t: Table, k: string): number => t.u(k).hpMax - t.u(k).hp;
const conds = (t: Table, k: string): string[] => t.u(k).cond.map((c) => c.c);
const rules = (t: Table, k: string): number => t.u(k).rules.length;
const far = (n: number): string[] => ['A' + '.'.repeat(n - 1) + 'B'];
const armed = (x: X = {}): Who => foe({ rec: { items: bag(['wpn.club']) }, ...x });

describe('Tier 2 arcane scrolls', () => {
  it('scr.arcane.t2.scroll-of-hold-person (4522): within 12", a failed SPI Check is Stunned, and a passed one is not', () => {
    const t = open([S('hold-person')]);
    t.dice(...OK, [20, 2]).act('item:0', 'B');
    expect(conds(t, 'B')).toContain('stunned');
    const u = open([S('hold-person')]);
    u.dice(...OK, [20, 19]).act('item:0', 'B');
    expect([conds(u, 'B'), u.left, u.u('A').items[0].q]).toEqual([[], 0, 0]);
    expect(open([S('hold-person')], {}, far(13)).no('item:0', 'B')).toBeTruthy();
  });
  it('scr.arcane.t2.scroll-of-arcane-shield (4523): self only, +4 AV until the end of the round', () => {
    const t = open([S('arcane-shield')], { B: armed(), C: hero() }, ['ABC.....']);
    t.dice(...OK).act('item:0');
    expect([rules(t, 'A'), rules(t, 'C')]).toEqual([1, 0]);
    t.end().start('B');
    t.dice([4, 3]).act('attack:0', 'A');
    expect(lost(t, 'A')).toBe(3 + 3 - 4);
    t.free().end().round();
    expect(rules(t, 'A')).toBe(0);
  });
  it('scr.arcane.t2.scroll-of-dispel-magic (4524): ends one effect of a Power within 12", not that of a scroll, and needs one', () => {
    expect(open([S('dispel-magic')]).no('item:0')).toBeTruthy();
    // B reads a scroll of Arcane Shield, and A cannot dispel it.
    const t = table({ rows: ['A.B.....'], who: { A: hero([S('dispel-magic')]), B: foe({ rec: { items: bag([S('arcane-shield')]) } }) } } as never).start('B');
    t.dice(...OK).act('item:0').free().end().start('A');
    expect(t.no('item:0')).toBeTruthy();
    // A Power's Haste can be ended. One effect only.
    const u = table({ rows: ['A.BC....'], who: { A: hero([S('dispel-magic')]), B: foe({ rec: { powers: ['pow.arcane.haste'], cls: 'cls.wizard', lvl: 5 } }), C: foe() } } as never).start('B');
    u.dice([20, 15]).act('power:pow.arcane.haste', 'C').end().start('A');
    expect(rules(u, 'C')).toBe(1);
    u.dice(...OK).act('item:0');
    expect(rules(u, 'C')).toBe(0);
  });
  it('scr.arcane.t2.scroll-of-web (4525): 2"x2" Difficult Terrain for the round, and a failed STR Check is Immobilized until the round ends, only for who is in it', () => {
    const t = open([S('web')], { C: foe(), D: foe() }, ['A.......', '...BC...', '.......D']);
    t.dice(...OK, [20, 2], [20, 19]).act('item:0', { at: [3, 1] });
    expect([conds(t, 'B'), conds(t, 'C'), conds(t, 'D'), t.left]).toEqual([['immobilized'], [], [], 0]);
    expect(t.s.zones).toHaveLength(1);
    t.free().end().round();
    expect([conds(t, 'B'), t.s.zones.length]).toEqual([[], 0]);
    expect(open([S('web')], {}, ['A.........']).no('item:0', { at: [9, 0] })).toBeTruthy();
  });
  it('scr.arcane.t2.scroll-of-detect-thoughts (4526): Advantage on attack damage against that enemy alone, and it cannot be Invisible to you', () => {
    const t = open([S('detect-thoughts'), 'wpn.longbow'].reverse(), { C: foe() }, ['A....B..', '.....C..']);
    expect(open([S('detect-thoughts')], {}, far(9)).no('item:0', 'B')).toBeTruthy();
    t.dice(...OK).act('item:1', 'B');
    t.run((g) => { addCond(g, g.s.units[t.id('B')], 'invisible', {}); addCond(g, g.s.units[t.id('C')], 'invisible', {}); });
    expect(t.no('attack:0', 'C')).toBeTruthy();
    expect(t.no('attack:0', 'B')).toBeNull();
    t.free().act('attack:0', 'B');
    expect((t.evs('damage.roll').at(-1) as never as { adv: string[] }).adv).toContain('Detect Thoughts');
    t.end().round();
    expect(rules(t, 'A')).toBe(0);
  });
  it('scr.arcane.t2.scroll-of-misty-step (4527): a Reaction to being chosen, 1 AP, teleport up to 8", and the attack then cannot affect you', () => {
    const t = table({ rows: ['AB..........'], who: { A: hero([S('misty-step')]), B: armed() } } as never).start('B');
    expect(open([S('misty-step')]).no('item:0')).toBeTruthy();
    const ap = t.u('A').ap;
    t.say(C.name(S('misty-step'))).say('8').dice(...OK).act('attack:0', 'A');
    expect([lost(t, 'A'), ap - t.u('A').ap, t.u('A').items[0].q]).toEqual([0, 1, 0]);
    expect(t.u('A').sq).not.toBe(t.sq(0, 0));
  });
  it('scr.arcane.t2.scroll-of-haste (4528): self or an ally within 6" gains 1 AP, which does not outlast the round', () => {
    const t = open([S('haste')], { C: hero() }, ['A.....C.B']);
    const ap = t.u('C').ap;
    t.dice(...OK).act('item:0', 'C');
    expect(t.u('C').ap).toBe(ap + 1);
    expect(open([S('haste')], {}, ['A.B']).no('item:0', 'B')).toBeTruthy();
    expect(open([S('haste')], { C: hero() }, ['A......C.B']).no('item:0', 'C')).toBeTruthy();
    t.free().end().round();
    expect(t.u('C').ap).toBe(t.u('A').ap);
    const u = open([S('haste')]);
    u.dice(...OK).act('item:0', 'A');
    expect(u.u('A').ap).toBe(9);
  });
  it('scr.arcane.t2.scroll-of-elemental-weapon (4529): the chosen type instead of the normal one, and 2 more of it, until the round ends', () => {
    const t = open(['wpn.club', S('elemental-weapon')], {}, ['AB......']);
    t.say('Ice').dice(...OK).act('item:1');
    t.dice([4, 3]).act('attack:0', 'B');
    const d = t.evs('damage').at(-1) as never as Record<string, unknown>;
    expect(lost(t, 'B')).toBe(3 + 3 + 2);
    expect(JSON.stringify(d)).toContain('ice');
    expect(JSON.stringify(d)).not.toContain('blunt');
    t.free().end().round();
    expect(t.s.units[t.id('A')].rules).toHaveLength(0);
    expect(open([S('elemental-weapon')]).no('item:0')).toBeTruthy();
  });
  it('scr.arcane.t2.scroll-of-spectral-hand (4530): the next melee weapon attack reaches an enemy within 6", once', () => {
    const t = open(['wpn.club', S('spectral-hand')], {}, far(6));
    expect(t.no('attack:0', 'B')).toBeTruthy();
    t.dice(...OK).act('item:1');
    expect(t.no('attack:0', 'B')).toBeNull();
    t.dice([4, 3]).act('attack:0', 'B');
    expect(lost(t, 'B')).toBe(3 + 3);
    expect(t.no('attack:0', 'B')).toBeTruthy();
    const u = open(['wpn.club', S('spectral-hand')], {}, far(7));
    u.dice(...OK).act('item:1');
    expect(u.no('attack:0', 'B')).toBeTruthy();
    // An adjacent attack is the next one too.
    const v = open(['wpn.club', S('spectral-hand')], { C: foe() }, ['AB....C']);
    v.dice(...OK).act('item:1').free().act('attack:0', 'B');
    expect(v.no('attack:0', 'C')).toBeTruthy();
  });
  it('scr.arcane.t2.scroll-of-glyph-of-warding (4531): the first to enter suffers 2d6 arcane, and the hazard is gone', () => {
    const t = open([S('glyph-of-warding')], { C: foe() }, ['A.....B.', '......C.']);
    t.dice(...OK).act('item:0', [4, 0]);
    expect([t.s.zones.length, lost(t, 'B')]).toEqual([1, 0]);
    t.end().start('B').dice([6, 3], [6, 4]).move(4, 0);
    expect([lost(t, 'B'), t.s.zones.length, t.left]).toEqual([7, 0, 0]);
    t.end().start('C').free().move(4, 0 + 1).move(3, 0);
    expect(lost(t, 'C')).toBe(0);
    const u = open([S('glyph-of-warding')]);
    u.dice(...OK).act('item:0', [4, 0]).free().end().round();
    expect(u.s.zones).toHaveLength(0);
    expect(open([S('glyph-of-warding')], {}, ['A.......B']).no('item:0', [7, 0])).toBeTruthy();
  });
});

describe('Tier 3 arcane scrolls', () => {
  it('scr.arcane.t3.scroll-of-disintegrate (4537): 8d6 arcane within 10", no INT, and a non-Hero at 0 HP is removed, a Hero is not', () => {
    const dice: [number, number][] = [[6, 3], [6, 3], [6, 3], [6, 3], [6, 3], [6, 3], [6, 3], [6, 3]];
    const t = open([S3('disintegrate')], { B: { m: 'mon.dire-wolf', hp: 10 } });
    t.dice(...OK, ...dice).act('item:0', 'B');
    expect(t.u('B').at).not.toBe('in');
    const h = open([S3('disintegrate')], { B: foe({ hp: 10 }) });
    // A Hero at 0 HP resolves it normally: the Injuries Roll is made.
    h.dice(...OK, ...dice, [20, 2]).act('item:0', 'B');
    expect([h.u('B').at, h.evs('injury').length]).toEqual(['in', 1]);
    const s = open([S3('disintegrate')], { B: foe({ plain: [3, 3, 3, 3] }) });
    s.set((x) => { x.units[s.id('B')].hp = 30; });
    s.dice(...OK, ...dice).act('item:0', 'B');
    expect([s.u('B').hp, rules(s, 'B')]).toEqual([6, 0]);
    expect(open([S3('disintegrate')], {}, far(11)).no('item:0', 'B')).toBeTruthy();
  });
  it('scr.arcane.t3.scroll-of-meteor-swarm (4538): four 2"x2" blasts that do not overlap, one 4d6 fire, once each', () => {
    const t = open([S3('meteor-swarm')], { C: foe(), D: foe() }, ['A.......', '..BC....', '........', '......D.']);
    const areas = [{ at: [2, 1] }, { at: [6, 3] }, { at: [0, 4] }, { at: [6, 0] }] as never[];
    t.dice(...OK, [6, 2], [6, 2], [6, 2], [6, 2]).act('item:0', ...areas);
    expect([lost(t, 'B'), lost(t, 'C'), lost(t, 'D'), lost(t, 'A'), t.left]).toEqual([8, 8, 8, 0, 0]);
    expect(open([S3('meteor-swarm')], {}, ['A.......', '..B.....', '........', '........', '........']).no('item:0', { at: [2, 1] } as never, { at: [2, 1] } as never, { at: [6, 3] } as never, { at: [0, 4] } as never)).toBeTruthy();
  });
  it('scr.arcane.t3.scroll-of-time-stop (4539): 2 AP for this activation, not for reading scrolls, and no other scroll in it', () => {
    const t = open([S3('time-stop'), S('haste')].reverse(), {}, ['A.B.....'], { ap: 2 });
    t.dice(...OK).act('item:1');
    expect(t.u('A').ap).toBe(2 - 1 + 2);
    expect(t.no('item:0', 'A')).toBeTruthy();
    t.free().move(1, 0);
    t.end();
    expect(t.u('A').ap).toBeLessThanOrEqual(1);
  });
  it('scr.arcane.t3.scroll-of-teleport (4540): within 24" and LOS, and one adjacent ally comes to a space beside the destination', () => {
    const rows = ['AC' + '.'.repeat(26), '.'.repeat(28)];
    const t = open([S3('teleport')], { C: hero(), B: foe() }, ['AC' + '.'.repeat(25) + 'B', '.'.repeat(28)]);
    expect(rows).toHaveLength(2);
    expect(t.no('item:0', [25, 0] as never)).toBeTruthy();
    t.dice(...OK).act('item:0', [20, 0], 'C');
    expect(t.u('A').sq).toBe(t.sq(20, 0));
    const c = t.u('C').sq, w = t.s.map.w;
    expect([Math.abs((c % w) - 20) <= 1, Math.abs(((c / w) | 0) - 0) <= 1]).toEqual([true, true]);
    const u = open([S3('teleport')], { C: hero() }, ['A.C.....B']);
    expect(u.no('item:0', [5, 0], 'C')).toBeTruthy();
  });
  it('scr.arcane.t3.scroll-of-dominate-monster (4541): a non-Boss is Slid up to half Speed and attacks whom you choose, and only Monsters may be chosen', () => {
    expect(open([S3('dominate-monster')]).no('item:0', 'B')).toBeTruthy();
    const t = open([S3('dominate-monster')], { B: { m: 'mon.dire-wolf' }, C: { m: 'mon.dire-wolf', hp: 20 } }, ['A.B....C']);
    const from = t.u('B').sq;
    t.say('East', 'Bite').dice(...OK, [8, 4]).act('item:0', 'B');
    expect(t.u('B').sq).not.toBe(from);
    expect(t.asked.map((q) => q.title).join('|')).toMatch(/Dominate Monster: attack/);
  });
  it('scr.arcane.t3.scroll-of-dominate-monster (4541): a Boss is neither Slid nor made to attack, but has no AI Steps and Disadvantage on the first attack damage roll', () => {
    const t = open([S3('dominate-monster')], { B: { m: 'mon.the-last-colossus' } }, ['A.B.....', '........', '........', '........']);
    const from = t.u('B').sq, had = rules(t, 'B');
    t.dice(...OK).act('item:0', 'B');
    const mine = () => t.u('B').rules.filter((r) => r.r.includes('dominate')).length;
    expect([t.u('B').sq, rules(t, 'B') - had, mine(), t.left]).toEqual([from, 1, 1, 0]);
    expect(t.evs('damage')).toHaveLength(0);
    // Until the end of their next activation, and no longer.
    // Its next activation: no AI Step is taken, the first attack damage roll alone has Disadvantage, and then it is over.
    t.free().end().start('B');
    const dis = t.evs('damage.roll').map((e) => (e as never as { dis: string[] }).dis.includes('Dominate Monster'));
    expect(dis[0]).toBe(true);
    expect(dis.slice(1)).not.toContain(true);
    expect((t.evs('ai')[0] as never as { none: string }).none).toBe('rule');
    expect(mine()).toBe(0);
  });
  it('scr.arcane.t3.scroll-of-reverse-gravity (4542): 4"x4", 3d6 blunt and Prone, and nobody changes space', () => {
    const t = open([S3('reverse-gravity')], { C: foe() }, ['A.......', '........', '....BC..']);
    const b = t.u('B').sq;
    t.dice(...OK, [6, 2], [6, 2], [6, 2]).act('item:0', { at: [4, 2] });
    expect([lost(t, 'B'), lost(t, 'C'), conds(t, 'B'), t.u('B').sq, t.left]).toEqual([6, 6, ['prone'], b, 0]);
  });
  it('scr.arcane.t3.scroll-of-chain-lightning (4543): within 20", up to 3 targets within 8" of each other, one 4d6 lightning, no INT', () => {
    const t = open([S3('chain-lightning')], { C: foe(), D: foe() }, ['A....B...C...D']);
    expect(t.no('item:0', ['B', 'C', 'D'])).toBeNull();
    // B and C are Cover for those behind them: Disadvantage on the one damage roll, which needs a fifth die.
    t.dice(...OK, [6, 2], [6, 2], [6, 2], [6, 2], [6, 3]).act('item:0', ['B', 'C', 'D']);
    expect([lost(t, 'B'), lost(t, 'C'), lost(t, 'D'), t.left]).toEqual([8, 8, 8, 0]);
    const u = open([S3('chain-lightning')], { C: foe() }, ['A..B.........C']);
    expect(u.no('item:0', ['B', 'C'])).toBeTruthy();
    expect(open([S3('chain-lightning')], {}, far(21)).no('item:0', ['B'])).toBeTruthy();
  });
  it('scr.arcane.t3.scroll-of-maze (4544): 2 AP lost, Immobilized, no Reactions, and no contesting, until the round ends', () => {
    const t = open([S3('maze')]);
    const ap = t.u('B').ap;
    t.dice(...OK, [20, 2]).act('item:0', 'B');
    expect([ap - t.u('B').ap, conds(t, 'B'), rules(t, 'B')]).toEqual([2, ['immobilized'], 1]);
    t.free().end().round();
    expect([conds(t, 'B'), rules(t, 'B')]).toEqual([[], 0]);
    expect(open([S3('maze')], {}, far(13)).no('item:0', 'B')).toBeTruthy();
    const m = open([S3('maze')], { B: { m: 'mon.dire-wolf' } });
    m.dice(...OK).act('item:0', 'B');
    expect(conds(m, 'B')).toContain('immobilized');
  });
  it('scr.arcane.t3.scroll-of-mind-blank (4545): Resistant to Power damage, Immune to psychic, and to Frightened, which it ends (R-94, owner)', () => {
    const t = table({ rows: ['A.B.....'], who: { A: hero([S3('mind-blank')]), B: foe({ rec: { items: bag([S('hold-person'), S3('chain-lightning')]) } }) } } as never).start('A');
    t.run((g) => addCond(g, g.s.units[t.id('A')], 'frightened', {}));
    t.dice(...OK).act('item:0');
    expect(conds(t, 'A')).not.toContain('frightened');
    t.free().end().start('B').dice(...OK, [6, 3], [6, 3], [6, 3], [6, 3]).act('item:1', ['A']);
    expect(lost(t, 'A')).toBe(6);
    const p = table({ rows: ['A.B.....'], who: { A: hero([S3('mind-blank')]), B: foe({ rec: { powers: ['pow.arcane.mind-shatter'], cls: 'cls.wizard', lvl: 7 }, nrg: 20 }) } } as never).start('A');
    p.dice(...OK).act('item:0').free().end().start('B');
    p.dice([20, 15], [8, 6], [8, 6], [8, 6], [8, 6], [20, 1]).act('power:pow.arcane.mind-shatter', 'A');
    expect(lost(p, 'A')).toBe(0);
    const u = open([S3('mind-blank')]);
    u.dice(...OK).act('item:0');
    u.run((g) => addCond(g, g.s.units[u.id('A')], 'frightened', {}));
    expect(conds(u, 'A')).toEqual([]);
  });
  it('scr.arcane.t3.scroll-of-mind-blank (4545): halves the attack of a special item weapon, and not that of a plain one', () => {
    for (const [wpn, want] of [['itm.surestrike-sword', 'half'], ['wpn.longsword', 'full']] as const) {
      const t = table({ rows: ['AB......'], who: { A: hero([S3('mind-blank')]), B: foe({ rec: { items: bag([wpn]) } }) } } as never).start('A');
      t.dice(...OK).act('item:0').free().end().start('B').act('attack:0', 'A');
      const full = (t.evs('damage.roll').at(-1) as never as { total: number }).total;
      expect(lost(t, 'A')).toBe(want === 'half' ? Math.floor(full / 2) : full);
    }
  });
  it('scr.arcane.t3.scroll-of-prismatic-spray (4546): a Cone 8" from the reader, one 4d6 arcane, allies too', () => {
    const t = open([S3('prismatic-spray')], { C: hero() }, ['A.C.....B', '.........']);
    t.dice(...OK, [6, 2], [6, 2], [6, 2], [6, 2]).act('item:0', { dir: 3 } as never);
    expect([lost(t, 'C'), lost(t, 'B'), lost(t, 'A'), t.left]).toEqual([8, 8, 0, 0]);
    const u = open([S3('prismatic-spray')], {}, far(9));
    u.dice(...OK).act('item:0', { dir: 3 } as never);
    expect(lost(u, 'B')).toBe(0);
  });
  it('scr.arcane.t3.scroll-of-power-word-kill (4547): at 10 HP or less, to 0, through Temporary HP, and at 11 HP nothing', () => {
    const t = open([S3('power-word-kill')], { B: foe({ hp: 10, thp: 5 }) });
    t.dice(...OK, [20, 10]).act('item:0', 'B');
    // All 10 HP go, past 5 Temporary HP, and the Injuries Roll follows as for any Hero (this one leaves them at 1).
    expect([t.evs('hploss').map((e) => (e as never as { now: number }).now), t.u('B').thp, t.evs('injury').length]).toEqual([[0], 0, 1]);
    const u = open([S3('power-word-kill')], { B: foe({ hp: 11 }) });
    u.dice(...OK).act('item:0', 'B');
    expect(u.u('B').hp).toBe(11);
    expect(open([S3('power-word-kill')], {}, far(13)).no('item:0', 'B')).toBeTruthy();
  });
  it('scr.arcane.t3.scroll-of-arcane-gate (4548): two empty spaces within 18", a step from one to the other once an activation, at no cost of movement, until the round ends', () => {
    const t = open([S3('arcane-gate')], { C: hero() }, ['AC' + '.'.repeat(12) + 'B']);
    expect(t.no('item:0', { sq: [t.sq(2, 0), t.sq(1, 0)] } as never)).toBeTruthy();
    t.dice(...OK).act('item:0', { sq: [t.sq(2, 0), t.sq(10, 0)] } as never);
    expect(t.s.zones).toHaveLength(1);
    t.free().end().start('C');
    const go = legal.actions(t.s, t.s.ask!.u).find((x) => !x.no && x.id.includes('act.step'))!.id;
    const ap = t.u('C').ap;
    t.say('J1').act(go);
    const at = t.u('C').sq % t.s.map.w;
    expect([at >= 9 && at <= 11, t.u('C').ap, t.no(go) === null]).toEqual([true, ap, false]);
    t.end().round();
    expect(t.s.zones).toHaveLength(0);
  });
  it('scr.arcane.t3.scroll-of-sunburst (4549): 6"x6", one 4d6 holy and Stunned, with no Check, allies too', () => {
    const t = open([S3('sunburst')], { C: hero() }, ['A.........', '..........', '.....BC...']);
    t.dice(...OK, [6, 2], [6, 2], [6, 2], [6, 2]).act('item:0', { at: [5, 2] });
    expect([lost(t, 'B'), lost(t, 'C'), conds(t, 'B'), conds(t, 'C'), lost(t, 'A'), t.left]).toEqual([8, 8, ['stunned'], ['stunned'], 0, 0]);
  });
  it('scr.arcane.t3.scroll-of-mass-polymorph (4550): up to 3 within 10", a failed SPI Check: Speed 3", no Reactions, and 4 less damage, never below 0', () => {
    const t = open([S3('mass-polymorph')], { B: armed({ spd: 12 }), C: foe() }, ['AB.C........']);
    t.dice(...OK, [20, 2], [20, 19]).act('item:0', ['B', 'C']);
    expect([rules(t, 'B'), rules(t, 'C'), t.left]).toEqual([1, 0, 0]);
    t.end().start('B');
    expect(legal.path(t.s, t.id('B'), 'walk', t.sq(5, 0))).toBeNull();
    t.dice([4, 3]).act('attack:0', 'A');
    // 3 + 3 STR - 4
    expect(lost(t, 'A')).toBe(2);
    t.dice([4, 1], [4, 1]).act('attack:0', 'A');
    // 1 + 3 STR - 4: nothing, and never less.
    expect(lost(t, 'A')).toBe(2);
    t.free().end().round();
    expect(rules(t, 'B')).toBe(0);
    expect(open([S3('mass-polymorph')], {}, far(11)).no('item:0', ['B'])).toBeTruthy();
  });
  it('scr.arcane.t3.scroll-of-spell-siphon (4551): casts a known Arcane Spell of Tier 2 or lower for 0 AP, and not a Tier 3 one', () => {
    const rec = (powers: string[]) => ({ items: bag([S3('spell-siphon')]), powers, cls: 'cls.wizard', lvl: 7 });
    const t = table({ rows: ['AC....B.....'], who: { A: { plain: [0, 0, 3, 0], rec: rec(['pow.arcane.haste', 'pow.arcane.disintegrate']), ap: 3, nrg: 20 }, B: foe(), C: hero() } } as never).start('A');
    const nrg = t.u('A').nrg;
    t.dice(...OK, [20, 15], [20, 15]).say('C').act('item:0');
    expect(t.u('A').ap).toBe(2);
    expect(nrg - t.u('A').nrg).toBe(1);
    expect(t.asked.join()).not.toContain('Disintegrate');
    const u = table({ rows: ['A.....B'], who: { A: { plain: [0, 0, 3, 0], rec: rec(['pow.arcane.disintegrate']) }, B: foe() } } as never).start('A');
    expect(u.no('item:0')).toBeTruthy();
  });
  it('scr.arcane.t3.scroll-of-antimagic-field (4552): in the 6"x6" nobody casts Powers or reads scrolls until the round ends', () => {
    const t = open([S3('antimagic-field')], { B: foe({ rec: { items: bag([S('haste')]), powers: ['pow.arcane.haste'], cls: 'cls.wizard', lvl: 5 } }), C: foe() }, ['A.....BC....']);
    t.dice(...OK).act('item:0', { at: [6, 0] }).free().end().start('B');
    expect(t.no('power:pow.arcane.haste', 'C')).toBeTruthy();
    expect(t.no('item:0', 'B')).toBeTruthy();
    t.end().round().start('B');
    expect(t.no('item:0', 'B')).toBeNull();
    expect(t.no('power:pow.arcane.haste', 'C')).toBeNull();
  });
  it('scr.arcane.t3.scroll-of-antimagic-field (4552): a Power area that overlaps it is suppressed there', () => {
    const t = table({ rows: ['A...........', '.........B..'], who: { A: hero([S3('antimagic-field')], { ap: 9 }), B: foe({ rec: { items: bag([S('web')]) } }) } } as never).start('B');
    t.dice(...OK).act('item:0', { at: [5, 0] });
    t.free().end().start('A');
    t.dice(...OK).act('item:0', { at: [6, 0] });
    expect(t.s.zones).toHaveLength(2);
    expect(t.s.zones.map((z) => z.quell)).toContain('areas');
  });
  it('scr.arcane.t3.scroll-of-gravity-well (4553): fail: Pull up to 3" toward the centre and Immobilized; pass: Pull up to 1" and not', () => {
    const t = open([S3('gravity-well')], { C: foe() }, ['A.......', '........', '...B....', '........', '.....C..']);
    const b = t.u('B').sq, c = t.u('C').sq;
    t.dice(...OK, [20, 2], [20, 19]).say('Southeast', 'North').act('item:0', { at: [4, 3] });
    expect([conds(t, 'B'), conds(t, 'C'), t.left]).toEqual([['immobilized'], [], 0]);
    // B is pulled onto the centre, which is as far as it goes, and C a single inch toward it.
    const w = t.s.map.w;
    expect([t.u('B').sq, t.u('C').sq]).toEqual([b + w + 1, c - w]);
    t.free().end().round();
    expect(conds(t, 'B')).toEqual([]);
  });
  it('scr.arcane.t3.scroll-of-storm-of-vengeance (4554): a Line 12" from the reader, one 6d6 lightning, and no farther', () => {
    const t = open([S3('storm-of-vengeance')], { C: foe() }, ['A.B.........C']);
    t.dice(...OK, [6, 2], [6, 2], [6, 2], [6, 2], [6, 2], [6, 2]).act('item:0', { dir: 3 } as never);
    expect([lost(t, 'B'), lost(t, 'C'), lost(t, 'A'), t.left]).toEqual([12, 12, 0, 0]);
  });
  it('scr.arcane.t3.scroll-of-foresight (4555): attacks on you have Disadvantage on damage, yours have Advantage, and 1 AP for this activation', () => {
    const t = open(['wpn.club', S3('foresight')], { B: armed() }, ['AB......'], { ap: 2 });
    t.dice(...OK).act('item:1');
    expect(t.u('A').ap).toBe(2);
    t.dice([4, 1], [4, 3]).act('attack:0', 'B');
    expect([lost(t, 'B'), t.left]).toEqual([3 + 3, 0]);
    t.end();
    expect(t.u('A').ap).toBeLessThanOrEqual(1);
    t.start('B').dice([4, 3], [4, 2]).act('attack:0', 'A');
    expect([lost(t, 'A'), t.left]).toEqual([2 + 3, 0]);
    t.free().end().round();
    expect(rules(t, 'A')).toBe(0);
  });
  it('scr.arcane.t3.scroll-of-arcane-mass-healing (4556): up to 3 Heroes within 6" regain 3d6 each and lose one negative condition, and no Monster', () => {
    const t = open([S3('arcane-mass-healing')], { C: hero([], { hp: 2 }), D: { m: 'mon.dire-wolf' } }, ['AC.....D', '......B.'], { hp: 3 });
    expect(t.no('item:0', ['D'])).toBeTruthy();
    t.run((g) => { addCond(g, g.s.units[t.id('C')], 'poisoned', {}); addCond(g, g.s.units[t.id('C')], 'slowed', {}); });
    t.dice(...OK, [6, 1], [6, 1], [6, 1], [6, 2], [6, 2], [6, 2]).say('Poisoned').act('item:0', ['A', 'C']);
    // One roll of 3d6 for all of them, as for every Power and scroll.
    expect([t.u('A').hp, t.u('C').hp, conds(t, 'C').length, t.left]).toEqual([6, 5, 1, 3]);
    expect(open([S3('arcane-mass-healing')], { C: hero() }, ['A......CB']).no('item:0', ['C'])).toBeTruthy();
  });
});
