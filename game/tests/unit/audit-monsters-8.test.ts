// The audit of the batch monsters-8 (9044-9204): each result worked out by hand from the manuscript. A square is 1", and a diagonal step counts 1.5".
import { beforeAll, describe, expect, it } from 'vitest';
import { openSrc } from '../../src/engine/flow.ts';
import type { AiNote, CondName, DmgType } from '../../src/engine/types.ts';
import { addCond } from '../../src/engine/unit.ts';
import { legal, ready, table, type Table, type TableOpts, type Who } from '../kit.ts';

beforeAll(async () => { await ready('monsters-8'); });

const field = (rows: string[], m: Record<string, string | Who>, h: Record<string, Partial<Who>> = {}, o: Partial<TableOpts> = {}): Table => {
  const who: Record<string, Who> = {};
  for (const ch of new Set(rows.join('').replace(/[^A-Z]/g, ''))) { const k = m[ch]; who[ch] = k === undefined ? { plain: [0, 0, 0, 0], hp: 40, ...h[ch] } : typeof k === 'string' ? { m: k } : k; }
  return table({ rows, who, ...o });
};
const foe = (m: string): Who => ({ m, side: 0 });
const has = (t: Table, who: string, c: CondName): boolean => t.u(who).cond.some((x) => x.c === c);
const at = (t: Table, who: string): [number, number] => { const u = t.u(who); return [u.sq % t.s.map.w, Math.floor(u.sq / t.s.map.w)]; };
const put = (t: Table, who: string, x: number, y: number): Table => t.set((s) => { s.units[t.id(who)].sq = t.sq(x, y); });
const note = (t: Table): AiNote => t.last.filter((e) => e.t === 'ai')[0] as unknown as AiNote;
const attacks = (t: Table): string[] => t.last.filter((e) => e.t === 'attack' && !e.reflex).map((e) => `${e.name}>${(e.tg as number[]).map((x) => t.u(x).name).join()}`);
const rolls = (t: Table): { adv: string[]; dice: { d: number; k: string }[] }[] => t.last.filter((e) => e.t === 'damage.roll') as never;
/** The dice of the first damage roll, without those that exploded. */
const sizes = (t: Table): number[] => rolls(t)[0].dice.filter((d) => d.k !== 'boom' && d.k !== 'explode').map((d) => d.d).sort((a, b) => a - b);
const adv = (t: Table): string[] => rolls(t)[0].adv ?? [];
const checks = (t: Table): number => t.last.filter((e) => e.t === 'check').length;
const types = (t: Table): unknown[] => (t.last.find((e) => e.t === 'damage')!.parts as { type: string }[]).map((p) => p.type);
/** So much damage from a hazard. Returns the HP lost. */
const hurt = (t: Table, who: string, type: DmgType, n: number, noAv = true): number => {
  const was = t.u(who).hp;
  t.run((g) => { const src = openSrc(g, { k: 'hazard', by: -1, ent: 'test', name: 'Test', types: [type], tg: [t.id(who)], aff: [t.id(who)] }); g.push('harm', { u: -1, sid: src.id, tg: [t.id(who)], base: [], flat: [{ n, type }], plain: true, ...(noAv ? { noAv: true } : {}) }); });
  return was - t.u(who).hp;
};
/** The AV now: what is missing from 9 blunt damage. */
const av = (t: Table, who: string): number => { const was = t.u(who).hp, n = 9 - hurt(t, who, 'blunt', 9, false); t.set((s) => { s.units[t.id(who)].hp = was; }); return n; };
const armed = (e: string, x: Partial<Who> = {}): Partial<Who> => ({ ap: 3, plain: [3, 3, 0, 0], rec: { items: [{ e, q: 1 }] }, ...x });

const TUNDRA = 'mon.tundra-wolf', WAR = 'mon.ratkin-warrior', GUARD = 'mon.white-court-guard', SEER = 'mon.ratkin-seer', GHOUL = 'mon.frost-ghoul';
const ARCHER = 'mon.white-court-archer', HOUND = 'mon.blackfire-hound', WRAITH = 'mon.ice-wraith', SENT = 'mon.white-court-sentinel', WOLF = 'mon.learn.dire-wolf';

describe('all nine', () => {
  it('audit stat lines (9048 to 9190): HP, AV, Speed, Level, CV, and Size as printed', () => {
    const line = (m: string): number[] => { const u = field(['A.........M'], { M: m }).u('M'); return [u.hpMax, u.av, u.spd / 2, u.lvl, u.mon!.cv, u.sz]; };
    expect([TUNDRA, WAR, GUARD, SEER, GHOUL, ARCHER, HOUND, WRAITH, SENT].map(line)).toEqual([
      [15, 1, 8, 2, 3, 1], [16, 1, 6, 2, 3, 0], [16, 1, 5, 2, 3, 1], [19, 1, 6, 3, 8, 0], [13, 1, 6, 3, 4, 1], [14, 0, 5, 3, 6, 1], [25, 1, 8, 4, 11, 1], [18, 1, 4, 4, 11, 1], [31, 2, 4, 4, 13, 1]]);
  });
  it('audit attack types (9053 to 9198): the printed dice and types', () => {
    const go = (m: string, rows = ['AW']): unknown[] => { const t = field(rows, { W: m }).start('W'); return [sizes(t), types(t)]; };
    expect(go(TUNDRA)).toEqual([[8], ['piercing']]);
    expect(go(WAR)).toEqual([[6], ['piercing']]);
    expect(go(GUARD)).toEqual([[8], ['slashing']]);
    expect(go(SEER)).toEqual([[6], ['blunt']]);
    expect(go(SEER, ['A...W'])).toEqual([[8], ['ice']]);
    expect(go(ARCHER, ['A...W'])).toEqual([[10], ['piercing']]);
    expect(go(HOUND)).toEqual([[4, 8], ['piercing', 'fire']]);
    expect(go(WRAITH)).toEqual([[8, 8, 8], ['ice']]);
    expect(go(SENT)).toEqual([[8], ['blunt']]);
  });
  it('audit undead (9091, 9128, 9145, 9181, 9201): four immunities, and no others', () => {
    const l: CondName[] = ['poisoned', 'bleeding', 'frightened', 'sleeping', 'blinded', 'slowed', 'weakened', 'stunned', 'immobilized'];
    for (const m of [GUARD, GHOUL, ARCHER, WRAITH, SENT]) {
      expect(l.filter((c) => { const t = field(['A...W'], { W: m }); t.run((g) => { addCond(g, g.s.units[t.id('W')], c); }); return has(t, 'W', c); }), m).toEqual(l.slice(4));
      expect(field(['A...W'], { W: m }).u('W').tags).toContain('undead');
    }
  });
  it('audit undead (9091, 9145, 9201): poison damage hurts whoever lists no immunity to it, and not the Ghoul (9130) or the Wraith (9183)', () => {
    expect([GUARD, ARCHER, SENT, GHOUL, WRAITH].map((m) => hurt(field(['A...W'], { W: m }), 'W', 'poison', 7))).toEqual([7, 7, 7, 0, 0]);
  });
  it('audit ice glide (9058, 9093, 9146, 9182, 9202, 7743): ice, snow, and frost cost nothing more, and mud does', () => {
    // Four squares, the last three of them Difficult: 4", or in mud by the row beside it 1 + 1.5 + 1 + 3 = 6.5" (901), which is too far for a Speed of 4" or 5" (99). That a Monster passes the Check of Slippery Terrain is true of them all (529).
    const go = (m: string, sem: string): number => { const t = field(['.ddd.W'], { W: m }, {}, { feature: { d: { sem: [sem] } as never } }); const w = legal.path(t.s, t.id('W'), 'walk', t.sq(1, 0)) as { cost: number } | null; return w ? w.cost / 2 : 99; };
    for (const m of [TUNDRA, GUARD, ARCHER, SENT]) expect([go(m, 'ice'), go(m, 'mud')], m).toEqual([4, m === TUNDRA ? 6.5 : 99]);
    expect([go(WRAITH, 'ice'), go(WOLF, 'ice')]).toEqual([4, 6.5]);
    const s = field(['A.sss.W'], { W: TUNDRA }, {}, { feature: { s: { sem: ['ice'] } as never } }).start('W');
    expect([at(s, 'W'), has(s, 'W', 'prone')]).toEqual([[1, 0], false]);
  });
  it('audit keen senses (9059, 9131, 9164): 9" and not 10", and not for a Monster without them', () => {
    const lost = (m: string, gap: number): boolean => { const t = field([`W${'.'.repeat(gap - 1)}A`], { W: m }); t.run((g) => { addCond(g, g.s.units[t.id('A')], 'hidden', {}); }); return !has(t, 'A', 'hidden'); };
    expect([TUNDRA, GHOUL, HOUND, GUARD].map((m) => [lost(m, 9), lost(m, 10)])).toEqual([[true, false], [true, false], [true, false], [false, false]]);
  });
  it('audit pack tactics (9057, 9076, 9129, 9161): one base die more, also with two allies, and a diagonal ally counts, but no enemy of theirs', () => {
    const go = (rows: string[], m: string, x: string | Who = m): Table => field(rows, { W: m, X: x, Y: x }).start('W');
    expect(sizes(go(['WAX', '.Y.'], TUNDRA))).toEqual([8, 8]);
    expect(sizes(go(['WA', '..X'], WAR))).toEqual([6, 6]);
    // 533 and 541: one extra die, of the highest-sided type in the roll.
    expect(sizes(go(['WAX'], HOUND))).toEqual([4, 8, 8]);
    expect(adv(go(['WA', '..X'], GHOUL))).toEqual(['Pack Tactics']);
    expect(adv(go(['WAX'], GHOUL, foe(GHOUL)))).toEqual([]);
  });
  it('audit stalwart (9094, 9203, 1559): a blunt Critical Hit neither halves the AV nor makes them Prone, and still explodes', () => {
    // A club, 1d4: 4 + 2 + 3 = 9, less AV 2 in full. The Guard has AV 1, whose half would be 0.
    const go = (m: string): unknown[] => { const t = field(['AW'], { W: m }, { A: armed('wpn.club') }).start('A').dice([4, 4], [4, 2]).act('attack:0', 'W'); return [t.u('W').hpMax - t.u('W').hp, has(t, 'W', 'prone')]; };
    expect([go(GUARD), go(SENT), go(WAR)]).toEqual([[8, false], [7, false], [9, true]]);
  });
  it('audit resistant (9060, 9113, 9165): their own type alone, rounded down, and never poison or physical damage', () => {
    const go = (m: string, x: DmgType[]): number[] => x.map((d) => hurt(field(['A...W'], { W: m }), 'W', d, 7));
    expect([go(TUNDRA, ['ice', 'fire', 'blunt']), go(SEER, ['arcane', 'ice', 'slashing']), go(HOUND, ['fire', 'ice', 'poison'])]).toEqual([[3, 7, 7], [3, 7, 7], [3, 7, 7]]);
  });
  it('audit small and beast (9075, 9112, 9056): the Ratkin are S, and the wolf alone is a Beast', () => {
    const u = (m: string) => field(['A...W'], { W: m }).u('W');
    expect([u(WAR).sz, u(SEER).sz, u(TUNDRA).sz]).toEqual([0, 0, 1]);
    expect([TUNDRA, HOUND, WAR].map((m) => u(m).tags.includes('beast'))).toEqual([true, false, false]);
  });
});

describe('Tundra Wolf and Ratkin Warrior', () => {
  it('audit mon.tundra-wolf.pounce (9061, 7755): 4.5" diagonally is a straight run, and an attack without damage asks for no Check', () => {
    const d = field(['A....', '.....', '.....', '.....', '....W'], { W: TUNDRA }).start('W');
    expect([at(d, 'W'), adv(d)]).toEqual([[1, 1], ['Pounce']]);
    const t = field(['A.....W'], { W: TUNDRA }, { A: { av: 20 } }).dice([8, 3, 'Bite'], [8, 5, 'Bite']).start('W');
    expect([t.u('A').hp, checks(t), has(t, 'A', 'prone')]).toEqual([40, 0, false]);
  });
  it('audit mon.ratkin-warrior.shield-wall (9077): a Seer is a Ratkin, a diagonal one is adjacent, and one of the other side is no ally', () => {
    const go = (rows: string[], x: string | Who): number => av(field(rows, { W: WAR, X: x }), 'W');
    expect([go(['WX..A'], SEER), go(['W...A', '.X'], SEER), go(['WX..A'], foe(WAR)), go(['W..XA'], WAR)]).toEqual([2, 2, 1, 1]);
    const t = field(['WX..A'], { W: WAR, X: WAR });
    t.set((s) => { const x = s.units[t.id('X')]; x.hp = 0; x.at = 'out' as never; });
    expect(av(t, 'W')).toBe(1);
  });
});

describe('White Court Guard', () => {
  it('audit mon.white-court-guard.shield-wall (9092): a diagonal Archer counts, two count once, a Guard of the other side does not, and the Stance of a Sentinel adds up with it', () => {
    const go = (rows: string[], x: string | Who, y: string | Who = GUARD): number => av(field(rows, { W: GUARD, X: x, Y: y }), 'W');
    expect([go(['W...A', '.X'], ARCHER), go(['WX..A', 'Y'], ARCHER), go(['WX..A'], foe(GUARD)), go(['W.X.A'], SENT), go(['WX..A', '..Y'], ARCHER, SENT)]).toEqual([2, 2, 1, 2, 3]);
  });
});

describe('Ratkin Seer', () => {
  it('audit mon.ratkin-seer.plague-murmur (9105): the nearest, not the weakest, and between equals the one with the lower HP', () => {
    const t = field(['A....W...B'], { W: SEER }, { B: { hp: 40 }, A: { hp: 5 } }).dice([8, 2, 'Frost Hex']).start('W');
    expect([attacks(t), has(t, 'B', 'weakened')]).toEqual([['Frost Hex>B'], true]);
    const e = field(['A....W....B'], { W: SEER }, { A: { hp: 30 }, B: { hp: 20 } }).dice([8, 2, 'Frost Hex']).start('W');
    expect(attacks(e)).toEqual(['Frost Hex>B']);
  });
  it('audit mon.ratkin-seer.plague-murmur (9105): someone nearer whom they cannot see is passed over', () => {
    const t = field(['A......W..B'], { W: SEER }, { B: { cond: { hidden: true } } }).dice([8, 2, 'Frost Hex']).start('W');
    expect([attacks(t), has(t, 'A', 'weakened')]).toEqual([['Frost Hex>A'], true]);
  });
  it('audit mon.ratkin-seer.plague-murmur (9105, 2665): whoever takes the attack in place of the target is damaged and Weakened, and not the target', () => {
    const t = field(['..A......W', '.B'], { W: SEER }, { B: { rules: ['gen.intercessor'], ap: 3 } }).say('Intercessor').dice([8, 7, 'Frost Hex']).start('W');
    expect([t.u('A').hp, t.u('B').hp < 40, has(t, 'A', 'weakened'), has(t, 'B', 'weakened')]).toEqual([40, true, false, true]);
  });
  it('audit mon.ratkin-seer.bone-staff and mon.ratkin-seer.frost-hex (9108, 9109): Engaged, they strike with the staff, and nobody is Weakened', () => {
    const t = field(['AW....B'], { W: SEER }).dice([6, 3, 'Bone Staff']).start('W');
    expect([t.u('A').hp, t.u('B').hp, has(t, 'A', 'weakened')]).toEqual([36, 40, false]);
  });
});

describe('White Court Archer', () => {
  const go = (rows: string[], g: string | Who = GUARD): string[] => adv(field(rows, { W: ARCHER, G: g }).start('W'));
  it('audit mon.white-court-archer.focused-volley (9147, 1475): nobody who is Knocked Out is Engaged, so there is no Advantage against them', () => {
    const f = (hp: number): boolean => { const t = field(['A......W', 'G'], { W: ARCHER, G: GUARD }); t.set((s) => { const a = s.units[t.id('A')]; a.hp = hp; if (!hp) a.cond.push({ c: 'knockedOut' } as never); }); t.start('W'); return rolls(t).length > 0 && adv(t).includes('Focused Volley'); };
    expect([f(1), f(0)]).toEqual([true, false]);
  });
  it('audit mon.white-court-archer.focused-volley (9147, 1475): an ally with Reach 2" at 2" does not Engage the target', () => {
    // Two squares away is melee distance for a Reach of 2", and not adjacent.
    expect(go(['A.G....W'], { m: GUARD, rules: [{ r: 'sa.reach', v: { x: 2 } }] })).toEqual([]);
    expect(go(['A......W', '.G'])).toContain('Focused Volley');
  });
  it('audit mon.white-court-archer.focused-volley (9147): any White Court Monster will do, one die more with two of them, and not one of the other side', () => {
    expect([go(['A......W', 'G'], SENT), go(['A......W', 'G'], ARCHER), go(['A......W', 'G'], foe(GUARD))]).toEqual([['Focused Volley'], ['Focused Volley'], []]);
    expect(sizes(field(['A......W', 'GH'], { W: ARCHER, G: GUARD, H: GUARD }).start('W'))).toEqual([10, 10]);
  });
});

describe('Blackfire Hound', () => {
  const embers = (t: Table) => t.s.zones.filter((z) => z.name === 'Ember Trail');
  it('audit mon.blackfire-hound.ember-trail (9163, R-175): 4.5" diagonally counts, a run broken by a corner does not, and two hounds leave two', () => {
    const d = field(['A....', '.....', '.....', '.....', '....W'], { W: HOUND }).start('W');
    expect(embers(d).map((z) => z.cells)).toEqual([[d.sq(2, 2)]]);
    // Round a wall: 3" along it, and then down.
    const c = field(['...W', '.iii', '.iii', 'Aiii'], { W: HOUND }).start('W');
    expect([at(c, 'W')[0], embers(c).length]).toEqual([0, 0]);
    const two = field(['A....W', '......', '......', 'B....X'], { W: HOUND, X: HOUND }).start('W').end().start('X').end();
    expect(embers(two)).toHaveLength(2);
  });
  it('audit mon.blackfire-hound.ember-trail and mon.blackfire-hound.unholy-flame (9162, 9163): the hound burns in its own trail, in full, and the fire of others is halved', () => {
    const t = field(['A....W', '......'], { W: HOUND }, { A: { hp: 40 } }).dice([8, 4, 'Bite'], [4, 2, 'Bite']).start('W').end();
    const was = t.u('W').hp;
    t.dice([4, 3, 'Ember']).run((g) => { g.push('forced', { u: t.id('W'), k: 'push', d: 1, from: t.id('A'), by: t.id('A'), sid: -1 }); });
    expect([at(t, 'W'), was - t.u('W').hp]).toEqual([[2, 0], 3]);
    expect(hurt(t, 'W', 'fire', 6)).toBe(3);
  });
  it('audit mon.blackfire-hound.unholy-flame (9162): Vulnerable to fire still doubles it', () => {
    const t = field(['AW'], { W: HOUND, A: foe('mon.white-court-executioner') }).dice([8, 5, 'Bite'], [4, 3, 'Bite']).start('W');
    // 5 + 4 less AV 4, and 3 doubled.
    expect(t.u('A').hpMax - t.u('A').hp).toBe(11);
  });
  it('audit mon.blackfire-hound.ember-trail (9163): it burns until the end of the round, also when the hound is gone, and in full', () => {
    const t = field([...['A....W'], ...Array(8).fill('......'), '.....X'], { W: HOUND, X: foe('mon.fire-elemental') }).dice([8, 4], [4, 2]).set((s) => { s.units[2].hp = 30; }).start('W').end();
    expect(embers(t)).toHaveLength(1);
    t.set((s) => { const w = s.units[t.id('W')]; w.hp = 0; w.at = 'out' as never; });
    expect(embers(t)).toHaveLength(1);
    const was = t.u('X').hp;
    put(t, 'X', 3, 0);
    t.dice([4, 3, 'Ember']).run((g) => { g.push('forced', { u: t.id('X'), k: 'pull', d: 1, from: t.id('A'), by: t.id('A'), sid: -1 }); });
    expect([at(t, 'X'), was - t.u('X').hp]).toEqual([[2, 0], 3]);
  });
});

describe('Ice Wraith', () => {
  it('audit mon.ice-wraith.frost-touch (9176, 1982): Slowed until the end of the next activation, past the end of the round', () => {
    const t = field(['AW'], { W: WRAITH }).dice([8, 2], [8, 3], [8, 4], [20, 2]).start('W').end();
    t.free().round();
    expect(has(t, 'A', 'slowed')).toBe(true);
    t.start('A').end();
    expect(has(t, 'A', 'slowed')).toBe(false);
  });
  it('audit mon.ice-wraith.incorporeal and mon.ice-wraith.fly (9179, 9180): through the space of a Hero, but never ending in it', () => {
    // A corridor one square wide, with B in it: a Guard cannot pass.
    const go = (m: string, x: number): boolean => { const t = field(['######', 'A.B.W.', '######'], { W: m }); return !!legal.path(t.s, t.id('W'), 'walk', t.sq(x, 1)); };
    expect([go(WRAITH, 1), go(WRAITH, 2), go(GUARD, 1)]).toEqual([true, false, false]);
  });
  it('audit mon.ice-wraith.incorporeal (9180): the damage of a Power or a hazard is not halved, and ice and poison do nothing (9183)', () => {
    const t = field(['A...W'], { W: WRAITH });
    expect([hurt(t, 'W', 'slashing', 5), hurt(t, 'W', 'arcane', 5), hurt(t, 'W', 'ice', 5), hurt(t, 'W', 'poison', 5)]).toEqual([5, 5, 0, 0]);
  });
  it('audit mon.ice-wraith.darkvision (9184, 7736): in the dark they do not see whoever is Hidden', () => {
    const t = field(['W...A'], { W: WRAITH }, { A: { cond: { hidden: true } } }, { dark: true }).start('W');
    expect(attacks(t)).toEqual([]);
  });
});

describe('White Court Sentinel', () => {
  it('audit mon.white-court-sentinel.form-the-line (9195): beside their court the nearest enemy in reach, not the weakest', () => {
    const t = field(['B..', 'AW.', '.G.'], { W: SENT, G: GUARD }, { A: { hp: 40 }, B: { hp: 3 } }).dice([8, 5, 'Greatshield']).start('W');
    expect([note(t).by, attacks(t), at(t, 'W')]).toEqual(['step', ['Greatshield Bash>A'], [1, 1]]);
  });
  it('audit mon.white-court-sentinel.form-the-line (9195, 7681, R-07): beside their court with no enemy in reach there is no legal attack, so the step is not valid and they advance by the standard script', () => {
    const t = field(['A......W', '.......G'], { W: SENT, G: GUARD }).start('W');
    expect([note(t).by, at(t, 'W')]).toEqual(['visible', [3, 0]]);
  });
  it('audit mon.white-court-sentinel.form-the-line (9195): 3.5" is not within 3", and a ghoul is not of the court', () => {
    const go = (rows: string[], g: string): unknown[] => { const t = field(rows, { W: SENT, G: g }).start('W'); return [note(t).by, at(t, 'W')]; };
    expect(go(['A...W...', '.......G'], GUARD)).toEqual(['step', [1, 0]]);
    expect(go(['A...WG'], GHOUL)).toEqual(['step', [1, 0]]);
  });
  it('audit mon.white-court-sentinel.guardian-stance (9204): each Sentinel for themselves, one who moved gives nothing, and they give it to each other', () => {
    const t = field(['A......W....', '............', '.......X.G..'], { W: SENT, X: SENT, G: GUARD });
    expect([av(t, 'W'), av(t, 'X'), av(t, 'G')]).toEqual([3, 3, 2]);
    // X is moved away, so that W advances.
    put(t, 'X', 20, 9); put(t, 'G', 20, 7);
    t.start('W').end();
    expect(at(t, 'W')[0]).toBeLessThan(7);
    put(t, 'X', 6, 8); put(t, 'W', 8, 8); put(t, 'G', 11, 8);
    // X still stands: W has the Stance of X, X has none, and the Guard is too far from X.
    expect([av(t, 'W'), av(t, 'X'), av(t, 'G')]).toEqual([3, 2, 1]);
  });
  it('audit mon.white-court-sentinel.guardian-stance (9204): after two activations with movement, one without it is enough', () => {
    const b = field(['A.........W', '...........', '...........', '...........', '..........G'], { W: SENT, G: GUARD }, { A: { hp: 400 } });
    b.start('W').end(); b.round(); b.start('W').end(); b.round();
    expect(at(b, 'W')[0]).toBeLessThan(4);
    const near = (): number => { const w = b.u('W').sq; b.set((s) => { s.units[b.id('G')].sq = w + 2 * s.map.w; }); const n = av(b, 'G'); b.set((s) => { s.units[b.id('G')].sq = b.sq(20, 9); }); return n; };
    expect(near()).toBe(1);
    b.start('W').end(); b.round(); b.start('W').end();
    expect([at(b, 'W')[0], near()]).toEqual([1, 2]);
  });
  it('audit mon.white-court-sentinel.guardian-stance (9204): 3" and not 3.5", never for the other side', () => {
    const go = (rows: string[], g: string | Who): number => av(field(rows, { W: SENT, G: g }), 'G');
    expect([go(['W..G...A'], ARCHER), go(['W......A', '...G'], ARCHER), go(['W..G...A'], foe(ARCHER))]).toEqual([1, 0, 0]);
  });
});

describe('the closing audit of the corrections', () => {
  const volley = (rows: string[], g: string | Who = GUARD, h: Record<string, Partial<Who>> = {}, o: Partial<TableOpts> = {}): boolean => adv(field(rows, { W: ARCHER, G: g }, h, o).start('W')).includes('Focused Volley');
  const line = (rows: string[], h: Record<string, Partial<Who>> = {}, m: Record<string, string | Who> = {}): unknown[] => { const t = field(rows, { W: SENT, G: GUARD, ...m }, h).start('W'); return [note(t).by, at(t, 'W'), attacks(t).map((x) => x.slice(-1))]; };

  it('close mon.white-court-archer.focused-volley (9147): 8.5" is not within 8", and the ally may stand farther away than 8"', () => {
    // 8 squares and one of them diagonal: 7 + 1.5 = 8.5". The first is 8 straight squares, with the Guard 9" away.
    expect([volley(['A.......W', 'G........']), volley(['GA.......W']), volley(['G........', 'A........', '........W'])]).toEqual([true, true, false]);
  });
  it('close mon.white-court-archer.focused-volley (9147): the higher of two d10, and then + 5', () => {
    const t = field(['A......W', 'G'], { W: ARCHER, G: GUARD }).dice([10, 3, 'Frostbow'], [10, 7, 'Frostbow']).start('W');
    expect([t.u('A').hp, t.left]).toEqual([40 - 7 - 5, 0]);
  });
  it('close mon.white-court-archer.focused-volley (9147): the Archer beside the target is not their own ally', () => {
    const alone = field(['AW'], { W: ARCHER }).start('W');
    expect([attacks(alone).length, adv(alone).includes('Focused Volley')]).toEqual([1, false]);
    expect(volley(['GAW'])).toBe(true);
  });
  it('close mon.white-court-archer.focused-volley (9147, 1475): a Resting ally Engages the target, a defeated one does not, and one beside another Hero is no help', () => {
    expect(volley(['A......W', 'G'], { m: GUARD, group: 2, asleep: true })).toBe(true);
    const t = field(['A......W', 'G'], { W: ARCHER, G: GUARD }).set((s) => { const g = s.units.find((u) => u.mon?.m === GUARD)!; g.hp = 0; g.at = 'out' as never; }).start('W');
    expect(adv(t)).not.toContain('Focused Volley');
    // The target is A, the nearest, and the Guard stands beside B.
    expect(volley(['...A...W', '........', '........', 'BG......'])).toBe(false);
  });

  it('close mon.white-court-sentinel.form-the-line (9195, 7681, R-07): the nearest enemy too far away to attack: not valid, and the standard script takes them 4" nearer', () => {
    // 9195 has no "if able" here, as 8405 and 9651 have. 8345 has the same words and is read the same way.
    expect(line(['A.........W'])).toEqual(['visible', [6, 0], []]);
    expect(line(['A....W'])).toEqual(['step', [1, 0], ['A']]);
  });
  it('close mon.white-court-sentinel.form-the-line (9195): the nearest and not the weakest, by half inches too, near the court and away from it', () => {
    // Away: A stands at 3", and B at 3.5" with 3 HP. Beside the court: A at 1", and B diagonally at 1.5".
    expect(line(['A..W', '....', '....', '....'].map((r, i) => (i === 1 ? '......B' : `${r}...`)), { B: { hp: 3 } })).toEqual(['step', [1, 0], ['A']]);
    expect(line(['..B', 'AW.', 'G..'], { B: { hp: 3 } })).toEqual(['step', [1, 1], ['A']]);
    // Equally near: the lower current HP (7683).
    expect(line(['AWB', '.G.'], { B: { hp: 30 } })).toEqual(['step', [1, 0], ['B']]);
  });
  it('close mon.white-court-sentinel.form-the-line (9195): exactly 3" holds them, also when the ally is a Resting Archer, and a nearer one out of reach is not chased', () => {
    const t = (g: Who): unknown[] => line(['AW..G'], {}, { G: g });
    expect([t({ m: ARCHER }), t({ m: ARCHER, group: 2, asleep: true })]).toEqual([['step', [1, 0], ['A']], ['step', [1, 0], ['A']]]);
    // A White Court Monster of the other side is an enemy, and holds nobody: they advance on it, since it is the nearest.
    expect(line(['A.......W..G'], {}, { G: foe(GUARD) }).slice(0, 2)).toEqual(['step', [10, 0]]);
  });
  it('close mon.white-court-sentinel.form-the-line (9195): it ends the activation, with one attack, though the advance brings them near an ally', () => {
    const t = field(['A....W', 'G.....'], { W: SENT, G: GUARD }).dice([8, 5, 'Greatshield']).start('W');
    expect([note(t).by, at(t, 'W'), attacks(t), t.u('A').hp, t.left]).toEqual(['step', [1, 0], ['Greatshield Bash>A'], 32, 0]);
  });
});

describe('sweep 2: Form the Line', () => {
  it('sweep mon.white-court-sentinel.form-the-line (9195, 1930): the nearest enemy within the melee distance may be an Invisible one beside them, and then with Disadvantage', () => {
    const t = field(['BA.', '.W.', '.G.'], { W: SENT, G: GUARD }, { A: { cond: { invisible: true } } }).dice([8, 5, 'Greatshield'], [8, 6, 'Greatshield']).start('W');
    expect([note(t).by, attacks(t), at(t, 'W'), t.left]).toEqual(['step', ['Greatshield Bash>A'], [1, 1], 0]);
  });
});
