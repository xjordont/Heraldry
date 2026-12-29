// The audit of the Bestiary from the Undead Sentinel (8336) to the Forsaken Duelist (8515). Every expected number is worked out from the printed text.
import { beforeAll, describe, expect, it } from 'vitest';
import { D } from '../../src/engine/data.ts';
import { ctx, openSrc } from '../../src/engine/flow.ts';
import { C } from '../../src/engine/content.ts';
import { TAG, type CondName, type DmgType, type Op } from '../../src/engine/types.ts';
import { terrKeyOf } from '../../src/engine/geom.ts';
import { view } from '../../src/engine/space.ts';
import { addCond } from '../../src/engine/unit.ts';
import { ready, table, type Roll, type Table, type TableOpts, type Who } from '../kit.ts';

beforeAll(async () => { await ready('monsters-4', 'monsters-basic'); });

const SENT = 'mon.undead-sentinel', CHAMP = 'mon.undead-champion', STONE = 'mon.stone-sentinel', BULL = 'mon.minotaur', HAG = 'mon.night-hag';
const ARCH = 'mon.forsaken-archer', KNIGHT = 'mon.forsaken-knight', DUEL = 'mon.forsaken-duelist', SKEL = 'mon.basic.skeleton-warrior';

const field = (rows: string[], m: Record<string, string | Who>, h: Record<string, Partial<Who>> = {}, o: Partial<TableOpts> = {}): Table => {
  const who: Record<string, Who> = {};
  for (const ch of new Set(rows.join('').replace(/[^A-Z]/g, ''))) { const k = m[ch]; who[ch] = { ...(k === undefined ? { plain: [0, 0, 0, 0], hp: 60, ...h[ch] } as Who : typeof k === 'string' ? { m: k } : k), name: ch }; }
  return table({ rows, who, ...o });
};
const has = (t: Table, who: string, c: CondName): boolean => t.u(who).cond.some((x) => x.c === c);
const at = (t: Table, who: string): [number, number] => { const u = t.u(who); return [u.sq % t.s.map.w, Math.floor(u.sq / t.s.map.w)]; };
/** 'Bite>A' for each attack of the last step. */
const hits = (t: Table): string[] => t.last.filter((e) => e.t === 'attack').map((e) => `${e.name}>${(e.tg as number[]).map((x) => t.u(x).name).join()}`);
const harm = (t: Table, who: string, n: number, type: DmgType): number => { const was = t.u(who).hp; t.run((g) => { const src = openSrc(g, { k: 'hazard', by: -1, ent: 'test', name: 'Test', types: [type], tg: [t.id(who)], aff: [t.id(who)] }); g.push('harm', { u: -1, sid: src.id, tg: [t.id(who)], base: [], flat: [{ n, type }], plain: true, noAv: true }); }); return was - t.u(who).hp; };
const force = (t: Table, who: string, from: string, k: 'push' | 'pull' | 'slide', d = 4): number => { const was = t.u(who).sq; t.run((g) => { g.push('forced', { u: t.id(who), k, d, from: t.id(from), by: t.id(from), sid: -1 }); }); return Math.abs(t.u(who).sq - was); };
const gains = (t: Table, who: string, c: CondName): boolean => { t.run((g) => { addCond(g, g.s.units[t.id(who)], c); }); return has(t, who, c); };
let n = 0;
/** Runs ops as somebody, with a square as the first choice. */
const prog = (t: Table, who: string, l: Op[], sq = -1, tgt = -1): void => { const k = `fx.am4.p${n++}`, u = t.id(who); C.addProg(`${k}#do`, k, l); t.run((g) => { g.push('prog', { c: ctx({ self: u, tgt: tgt < 0 ? u : tgt, by: u, own: u, ent: k, rec: 1, ...(sq < 0 ? {} : { sel: [{ at: sq }] }) } as never), ps: [{ p: `${k}#do`, i: 0 }] }); }); };
const cover = (t: Table, a: string, b: string): boolean => view(t.s, t.u(a), t.u(b)).cover;
const armed = (e: string, x: Partial<Who> = {}, str = 3): Partial<Who> => ({ plain: [str, 0, 0, 0], rec: { items: [{ e, q: 1 }] }, ...x });

describe('What the data and the universal rules say', () => {
  it('the stat line of each Monster (8341, 8362, 8401, 8424, 8445, 8463, 8483, 8500), copied from the book by hand', () => {
    const want: [string, number, number, number, number, number, number][] = [
      [SENT, 27, 2, 4, 4, 11, 1], [CHAMP, 27, 2, 4, 4, 11, 1], [STONE, 34, 2, 4, 5, 20, 1], [BULL, 43, 3, 7, 6, 36, 2],
      [HAG, 35, 2, 6, 6, 29, 1], [ARCH, 26, 1, 5, 6, 27, 1], [KNIGHT, 38, 3, 5, 6, 26, 1], [DUEL, 40, 2, 6, 7, 36, 1]];
    for (const [id, hp, av, spd, lvl, cv, sz] of want) expect({ id, ...(({ hp, av, spd, lvl, cv, sz }) => ({ hp, av, spd, lvl, cv, sz }))(D.profile(id)) }).toEqual({ id, hp, av, spd, lvl, cv, sz });
  });
  it('the damage type of each attack (8348, 8366, 8409, 8431, 8453, 8470, 8487, 8508): read from what the target suffers', () => {
    const want: [string, DmgType][] = [[SENT, 'slashing'], [CHAMP, 'blunt'], [STONE, 'slashing'], [HAG, 'slashing'], [ARCH, 'piercing'], [KNIGHT, 'slashing'], [DUEL, 'piercing']];
    for (const [m, d] of want) { const t = field(['AM'], { M: m }).free().start('M'); expect(JSON.stringify(t.evs('damage')[0]), m).toContain(`"${d}"`); }
    for (const [face, d] of [[1, 'slashing'], [2, 'piercing']] as const) { const t = field(['AMM', '.MM'], { M: BULL }).dice([2, face, 'which attack'], ...(face === 1 ? [[12, 4]] : [[8, 4]]) as Roll[]).start('M'); expect(JSON.stringify(t.evs('damage')[0])).toContain(`"${d}"`); }
  });
  it('Undead (8351, 8369, 8473, 8490, 8511): the four conditions and none beside, each on a fresh one', () => {
    for (const m of [SENT, CHAMP, ARCH, KNIGHT, DUEL]) {
      for (const c of ['poisoned', 'bleeding', 'frightened', 'sleeping'] as CondName[]) expect(gains(field(['A...M'], { M: m }), 'M', c), `${m} ${c}`).toBe(false);
      for (const c of ['weakened', 'cursed'] as CondName[]) expect(gains(field(['A...M'], { M: m }), 'M', c), `${m} ${c}`).toBe(true);
    }
  });
  it('Construct (8412) and Tireless (8414): the conditions named, and Cursed all the same', () => {
    for (const c of ['poisoned', 'bleeding', 'frightened', 'weakened', 'sleeping', 'slowed', 'stunned'] as CondName[]) expect(gains(field(['A...M'], { M: STONE }), 'M', c), c).toBe(false);
    expect(gains(field(['A...M'], { M: STONE }), 'M', 'cursed')).toBe(true);
  });
  it('Immune (8354, 8372, 8415, 8437) and Resistant (8456): only what is named, and an odd half rounds down', () => {
    const f = (m: string, d: DmgType): number => harm(field(['A...M'], { M: m }), 'M', 7, d);
    expect([f(SENT, 'poison'), f(CHAMP, 'poison'), f(STONE, 'poison'), f(STONE, 'psychic')]).toEqual([0, 0, 0, 0]);
    // The entries of the Forsaken print no Immune line for poison damage.
    expect([f(SENT, 'psychic'), f(CHAMP, 'necrotic'), f(KNIGHT, 'poison'), f(HAG, 'arcane'), f(HAG, 'psychic')]).toEqual([7, 7, 7, 3, 7]);
    expect([gains(field(['A..MM', '...MM'], { M: BULL }), 'M', 'frightened'), gains(field(['A..MM', '...MM'], { M: BULL }), 'M', 'poisoned')]).toEqual([false, true]);
  });
  it('Heavy (8371) refuses a Slide as well, and Unyielding Form (8413) names only Push, Pull, and Prone (R-167)', () => {
    const f = (m: string, k: 'push' | 'pull' | 'slide'): boolean => force(field(['A..M......'], { M: m }), 'M', 'A', k) > 0;
    expect([f(CHAMP, 'push'), f(CHAMP, 'pull'), f(CHAMP, 'slide')]).toEqual([false, false, false]);
    expect([f(STONE, 'push'), f(STONE, 'pull')]).toEqual([false, false]);
    // Heavy does not keep its holder on their feet.
    expect([gains(field(['A...M'], { M: CHAMP }), 'M', 'prone'), gains(field(['A...M'], { M: STONE }), 'M', 'prone')]).toEqual([true, false]);
  });
  it('Darkvision (8355, 8373, 8438, 8476, 8493, 8514): 9", 10", and Magical Darkness; the Night Hag has none', () => {
    const c = (m: string, gap: number, magic = false): boolean => {
      const t = field([`M${'.'.repeat(gap - 1)}A`], { M: m }, {}, { dark: !magic });
      if (magic) t.set((s) => { s.zones.push({ id: s.nextId++, name: 'Murk', cells: [t.u('A').sq], own: -1, dark: 'magical' } as never); });
      return cover(t, 'M', 'A');
    };
    for (const m of [SENT, CHAMP, KNIGHT, DUEL]) expect([c(m, 9), c(m, 10), c(m, 5, true)], m).toEqual([false, true, true]);
    const big = (r: string[]): boolean => cover(field(r, { M: BULL }, {}, { dark: true }), 'M', 'A');
    expect([big(['MM........A', 'MM.........']), big(['MM.........A', 'MM..........'])]).toEqual([false, true]);
    expect([c(HAG, 5), c(STONE, 5)]).toEqual([true, true]);
  });
  it('Stalwart (8352, 8491): a ranged Critical Hit keeps its rider, and one on somebody without Stalwart too', () => {
    // A club: 4, exploding into 2, and STR 3. The blunt rider halves AV (5.3), so 9 less 2 against the Sentinel, and less 1 against the Champion.
    const club = (m: string): number => { const t = field(['AM'], { M: m }, { A: armed('wpn.club') }); const was = t.u('M').hp; t.start('A').dice([4, 4], [4, 2]).act('attack:0', 'M'); return was - t.u('M').hp; };
    expect([club(SENT), club(CHAMP), club(KNIGHT)]).toEqual([7, 8, 6]);
  });
  it('Evasive (8512): thrown at them there is no Disadvantage', () => {
    const t = field(['A...D'], { D: DUEL }, { A: armed('wpn.spear', { plain: [3, 1, 0, 0] }) }).start('A').dice([8, 4]).act('attack:0:thrown', 'D');
    expect(t.left).toBe(0);
  });
});

describe('Undead Sentinel', () => {
  it('mon.undead-sentinel.hold-the-wall (8345): with an allied Undead at 3" they stay, and with one at 4" they advance until the attack reaches (RC532 7787)', () => {
    const go = (row: string): number => at(field([row], { S: SENT, K: SKEL }).free().start('S'), 'S')[0];
    expect([go('A.S..K'), go('A...S...K')]).toEqual([2, 2]);
  });
  it('mon.undead-sentinel.hold-the-wall (8345): the nearest enemy in Reach, and not the one with less HP or one who is Hidden', () => {
    const t = field(['.AS.B', '..K..'], { S: SENT, K: SKEL }, { B: { hp: 9 } }).dice([10, 5]).start('S');
    expect([hits(t), at(t, 'S')]).toEqual([['Tower Halberd>A'], [2, 0]]);
  });
  it('mon.undead-sentinel.hold-the-wall (8345, R-07): with nobody in Reach the step is not valid, and the normal script moves them', () => {
    const t = field(['A....S', '.....K'], { S: SENT, K: SKEL }).dice([10, 5]).start('S');
    expect([at(t, 'S'), hits(t)]).toEqual([[2, 0], ['Tower Halberd>A']]);
  });
  const av = (rows: string[], who: string, prep?: (t: Table) => void): number => {
    const t = field(rows, { S: SENT, R: SENT, K: KNIGHT, C: CHAMP }, { A: armed('wpn.club') });
    prep?.(t);
    const was = t.u(who).hp;
    t.start('A').dice([4, 3]).act('attack:0', who);
    return 3 + 3 - (was - t.u(who).hp);
  };
  it('mon.undead-sentinel.guardian-stance (8353): two of them give one +1 (500), and each gives it to the other', () => {
    expect([av(['AC.S', '...R'], 'C'), av(['AC.S'], 'C'), av(['AC.....S'], 'C')]).toEqual([3, 3, 2]);
    expect(av(['AS.R'], 'S')).toBe(3);
  });
  it('mon.undead-sentinel.guardian-stance (8353): a push in the activation of somebody else does not end it, and their fall does', () => {
    expect(av(['AC.S'], 'C', (t) => { force(t, 'S', 'A', 'push', 1); })).toBe(3);
    expect(av(['AC.S'], 'C', (t) => { harm(t, 'S', 99, 'fire'); })).toBe(2);
  });
});

describe('Undead Champion', () => {
  const crit: Roll[] = [[12, 12, 'War Maul'], [12, 2, 'War Maul']];
  it('mon.undead-champion.sweeping-blow (8370, R-174): two at 1" are settled by a roll, and only one suffers', () => {
    const t = field(['.B.', 'AC.', '.D.'], { C: CHAMP }, { A: { hp: 30 } }).dice(...crit, [2, 2], [6, 4, 'Sweeping']).start('C');
    expect([t.u('B').hp + t.u('D').hp, t.u('A').hp, t.left]).toEqual([116, 16, 0]);
  });
  it('mon.undead-champion.sweeping-blow (8370): AV counts against it, and somebody 2" away is not adjacent', () => {
    const t = field(['AC', '.B'], { C: CHAMP }, { A: { hp: 30 }, B: { av: 3 } }).dice(...crit, [6, 5, 'Sweeping']).start('C');
    expect(t.u('B').hp).toBe(58);
    const far = field(['AC.B'], { C: CHAMP }, { A: { hp: 30 } }).dice(...crit).start('C');
    expect([far.u('B').hp, far.left]).toEqual([60, 0]);
  });
  it('mon.undead-champion.sweeping-blow (8370, 469): one who stands 2" higher is not adjacent', () => {
    const t = field(['AC2', '...', '..B'], { C: CHAMP }, { A: { hp: 30 } });
    t.set((s) => { const b = s.units[t.id('B')]; b.sq = 2; b.z = 4; }).dice(...crit).start('C');
    expect([t.u('B').hp, t.left, t.u('A').hp]).toEqual([60, 0, 16]);
  });
  it('mon.undead-champion.sweeping-blow (8370): an object beside them is no combatant, and does not shield one on a diagonal', () => {
    const t = field(['..B', 'AC.'], { C: CHAMP }, { A: { hp: 30 } });
    prog(t, 'C', [{ op: 'object', how: 'place', at: 't0', key: 'gate', kind: 'effigy', name: 'Gate', hp: 40 } as Op], t.sq(1, 2));
    t.dice(...crit, [6, 4, 'Sweeping']).start('C');
    expect(t.s.units.find((u) => u.kind === 'thing')?.hp).toBe(40);
    expect(t.u('B').hp).toBe(56);
  });
  it('mon.undead-champion.sweeping-blow (8370, 461): a Knocked Out Hero beside them is a combatant still', () => {
    const t = field(['..B', 'AC.', '.D.'], { C: CHAMP }, { A: { hp: 30 }, D: { hp: 0 } }).dice(...crit, [6, 4, 'Sweeping']).start('C');
    expect([t.u('B').hp, t.left]).toEqual([60, 0]);
  });
});

describe('Stone Sentinel', () => {
  const two: Roll[] = [[12, 5, 'Stone'], [12, 6, 'Stone']];
  it('mon.stone-sentinel.guard-post (8405): the nearest ally counts, and not one who is farther from them', () => {
    // K is nearest at 2", and L stands beside the enemy. A post within 3" of K that reaches A does not exist: A is 6" from K.
    const t = field(['K.S....AL'], { S: STONE, K: SKEL, L: SKEL }).dice(...two).start('S');
    // Not valid (R-07): the normal script goes to A.
    expect([at(t, 'S'), hits(t)]).toEqual([[6, 0], ['Stone Greatsword>A', 'Stone Greatsword>A']]);
  });
  it('mon.stone-sentinel.guard-post (8405): they move to a post within 3" of the ally, and attack there', () => {
    const t = field(['S..A.K'], { S: STONE, K: SKEL }).dice(...two).start('S');
    const [x] = at(t, 'S');
    expect([x >= 2 && x <= 4, t.u('A').hp]).toEqual([true, 49]);
  });
  it('mon.stone-sentinel.guard-post (8405): a fallen Monster is no ally on the battlefield', () => {
    const t = field(['A..S.K'], { S: STONE, K: SKEL });
    harm(t, 'K', 99, 'fire');
    t.dice(...two).start('S');
    expect([at(t, 'S'), t.u('A').hp]).toEqual([[1, 0], 49]);
  });
  it('mon.stone-sentinel.earth-glide (8416): through rock two squares thick to a post beside their ally, and never to an end inside it', () => {
    const t = field(['###ii####', 'S..ii.AK.', '###ii####'], { S: STONE, K: SKEL });
    t.set((s) => { const w = s.map.w; s.patches.push({ id: s.nextId++, cells: [w + 3, w + 4], addTags: TAG.natural } as never); s.terrKey = terrKeyOf(s); }).free().start('S');
    expect(at(t, 'S')[0] === 3 || at(t, 'S')[0] === 4).toBe(false);
  });
});

describe('Siege Monster', () => {
  it('mon.stone-sentinel.siege-monster (8417): a Stone Greatsword attack on an object deals double, and on a Hero no more than it shows', () => {
    const t = field(['A.M'], { M: STONE });
    prog(t, 'M', [{ op: 'object', how: 'place', at: 't0', key: 'gate', kind: 'effigy', name: 'Gate', hp: 40 } as Op], t.sq(2, 1));
    t.dice([12, 5, 'Stone']);
    prog(t, 'M', [{ op: 'attack', who: 'self', at: 'tgt' } as Op], -1, t.s.units.find((u) => u.kind === 'thing')!.id);
    expect([t.s.units.find((u) => u.kind === 'thing')?.hp, t.left]).toEqual([30, 0]);
    const h = field(['AM'], { M: STONE }).dice([12, 5, 'Stone'], [12, 6, 'Stone']).start('M');
    expect(h.u('A').hp).toBe(49);
  });
});

describe('Minotaur', () => {
  const horns: Roll[] = [[8, 3, 'Goring Horns'], [6, 2, 'Goring Horns']];
  it('mon.minotaur.gore-rush (8428): a rush that ends short makes no attack, and there is no second movement (7790)', () => {
    const t = field(['A.........MM', '..........MM'], { M: BULL }).dice([6, 4, 'AI Step 1']).start('M');
    expect([hits(t), at(t, 'M'), t.u('A').hp]).toEqual([[], [3, 0], 60]);
  });
  it('mon.minotaur.gore-rush (8428): a wall behind the target stops the push, and they are Prone all the same', () => {
    const t = field(['#A.....MM', '#......MM'], { M: BULL }).dice([6, 6, 'AI Step 1'], ...horns, [20, 2, 'Gore'], [2, 1, 'which attack'], [12, 4, 'Greataxe'], [12, 3, 'Greataxe']).start('M');
    expect([has(t, 'A', 'prone'), at(t, 'A')]).toEqual([true, [1, 0]]);
  });
  it('mon.minotaur.gore-rush (8428): the free attack is Goring Horns, and the attack step comes after it', () => {
    const t = field(['A.....MM', '......MM'], { M: BULL }).dice([6, 4, 'AI Step 1'], ...horns, [20, 20, 'Gore'], [2, 2, 'which attack'], [8, 2, 'Goring Horns']).start('M');
    // 3 + 5 + 2, then 2 + 5, and that second attack calls for no Check.
    expect([hits(t), t.u('A').hp, t.left]).toEqual([['Goring Horns>A', 'Goring Horns>A'], 43, 0]);
  });
  it('mon.minotaur.labyrinthine-sense (8436): it speaks of attacks, and a harmful Power is none (1896)', () => {
    const cast = (m: string): number => {
      const t = field(['A...MM', '....MM'], { M: m }, { A: { plain: [0, 0, 3, 0], hidden: true, ap: 3, nrg: 5, rec: { powers: ['pow.arcane.arcane-bolt'] } } });
      const was = t.u('M').hp;
      // A Hidden caster rolls the d12 twice and keeps the higher one.
      t.start('A').dice([20, 12, 'Casting'], [12, 2], [12, 7]).act('power:pow.arcane.arcane-bolt', 'M');
      return was - t.u('M').hp + 100 * t.left;
    };
    expect(cast(BULL)).toBe(10 - 0);
  });
});

describe('Night Hag', () => {
  it('mon.night-hag.nightmare-curse (8449): exactly 12" is within, and the nearest is chosen and not the weakest', () => {
    const t = field(['A...........H', '......B......'], { H: HAG }, { A: { hp: 3 } }).dice([20, 1, 'Nightmare'], [10, 5, 'Cursed Claws']).start('H');
    expect([has(t, 'A', 'cursed'), has(t, 'B', 'cursed')]).toEqual([false, true]);
    expect(has(field(['A...........H'], { H: HAG }).dice([20, 1, 'Nightmare']).start('H'), 'A', 'cursed')).toBe(true);
    expect(has(field(['A............H'], { H: HAG }).dice().start('H'), 'A', 'cursed')).toBe(false);
  });
  it('mon.night-hag.ethereal-step (8450, 7681): once the curse has resolved, no later step is evaluated', () => {
    const t = field(['A...H'], { H: { m: HAG, hp: 10 } }).dice([20, 20, 'Nightmare'], [10, 5, 'Cursed Claws']).start('H');
    expect([t.u('A').hp, t.left]).toEqual([53, 0]);
  });
  it('mon.night-hag.ethereal-step (8450): out of range of the curse they go, 6" and no farther', () => {
    const rows = Array.from({ length: 30 }, (_, y) => (y === 15 ? '...............H'.padEnd(31, '.') : ''.padEnd(31, '.')));
    rows[0] = `A${rows[0].slice(1)}`;
    const t = field(rows, { H: { m: HAG, hp: 17 } }).dice([6, 6, 'AI Step 2']).start('H');
    const [x, y] = at(t, 'H');
    expect([Math.abs(x - 15) + Math.abs(y - 15), t.left]).toEqual([6, 0]);
  });
  it('mon.night-hag.ethereal-step (8450): already at the edge they still become Incorporeal, and do not attack', () => {
    const t = field(['AH'], { H: { m: HAG, hp: 17 } }).dice([6, 5, 'AI Step 2']).start('H');
    expect([hits(t), JSON.stringify(t.s).includes('sa.incorporeal')]).toEqual([[], true]);
    t.free().round();
    expect(JSON.stringify(t.s.units).includes('sa.incorporeal')).toBe(false);
  });
});

describe('Forsaken Archer', () => {
  const three: Roll[] = [[10, 3], [10, 4], [10, 5]], four: Roll[] = [...three, [10, 1]];
  it('mon.forsaken-archer.mark-the-cursed (8467): the nearest of two Cursed ones, and a Hidden one is not visible', () => {
    const c = { cond: { cursed: true as const } };
    const t = field(['R..B...A...D'], { R: ARCH }, { A: c, D: { ...c, hp: 9 } }).free().start('R');
    expect(hits(t)).toEqual(['Cursed Longbow>A']);
    const h = field(['R..B...c...A', '.......c....'], { R: ARCH }, { A: { ...c, hidden: true } }).free().start('R');
    expect(hits(h)).toEqual(['Cursed Longbow>B']);
  });
  it('mon.forsaken-archer.mark-the-cursed (8467): Engaged with somebody, they still shoot the Cursed one and stay', () => {
    const t = field(['BR......A'], { R: ARCH }, { A: { cond: { cursed: true } } }).free().start('R');
    expect([hits(t), at(t, 'R')]).toEqual([['Cursed Longbow>A'], [1, 0]]);
  });
  it('mon.forsaken-archer.deadeye (8474): the Cover of a cloud and Magical Darkness do nothing against them, and the shot has no Disadvantage', () => {
    const go = (z: Record<string, unknown>, m: string): boolean => { const t = field(['R......A'], { R: m }); if (z.cover) prog(t, 'A', [{ op: 'zone', at: 'self', shape: { aura: 1 }, still: true, cover: true, name: 'Cloud' }]); else t.set((s) => { s.zones.push({ id: s.nextId++, name: 'Cloud', cells: [t.u('A').sq], own: -1, ...z } as never); }); return cover(t, 'R', 'A'); };
    expect([go({ cover: true }, HAG), go({ dark: 'magical' }, HAG), go({ cover: true }, ARCH), go({ dark: 'magical' }, ARCH)]).toEqual([true, true, false, false]);
    const t = field(['R............A'], { R: ARCH }, {}, { dark: true }).dice(...three).start('R');
    expect([t.u('A').hp, t.left]).toEqual([48, 0]);
  });
  it('mon.forsaken-archer.deadeye (8474, 698): Cover Terrain still blocks LOS across its depth', () => {
    expect(view(field(['R..c..A'], { R: ARCH }).s, field(['R..c..A'], { R: ARCH }).u('R'), field(['R..c..A'], { R: ARCH }).u('A')).ok).toBe(false);
  });
  it('mon.forsaken-archer.cursed-longbow (8470) and mon.forsaken-archer.hateful-volley (8475): the shot that curses has no Advantage yet, and the next one has', () => {
    const t = field(['R......A'], { R: ARCH }).dice(...three).start('R');
    expect([t.u('A').hp, has(t, 'A', 'cursed')]).toEqual([48, true]);
    t.end().dice(...four).start('R');
    expect([t.u('A').hp, t.left]).toEqual([36, 0]);
  });
});

describe('Forsaken Knight', () => {
  it('mon.forsaken-knight.doomed-advance (8492): they cannot be made Slowed, and somebody else needs two activations for the same ground', () => {
    const go = (m: string): number => at(field(['#######', 'AdddddM', '#######'], { M: m }).free().start('M'), 'M')[0];
    expect([go(KNIGHT), go(DUEL)]).toEqual([1, 3]);
    const t = field(['A.....K'], { K: KNIGHT });
    expect(gains(t, 'K', 'slowed')).toBe(false);
    t.free().start('K');
    expect(at(t, 'K')).toEqual([1, 0]);
  });
});

describe('Forsaken Duelist', () => {
  it('mon.forsaken-duelist.duelists-thrust (8504): the second Rapier goes to the next one once the first has fallen', () => {
    const t = field(['ADB'], { D: DUEL }, { A: { hp: 5 }, B: { hp: 40 } }).dice([8, 3, 'Rapier'], [20, 7, 'Injuries'], [8, 4, 'Rapier']).start('D');
    expect([hits(t), at(t, 'D')]).toEqual([['Rapier>A', 'Rapier>B'], [1, 0]]);
  });
  it('mon.forsaken-duelist.counterthrust (8513): each Total Miss is answered, a second one in the round too, and AV counts', () => {
    const t = field(['AD'], { D: DUEL }, { A: armed('wpn.longsword', { ap: 5, av: 2 }) }).start('A').dice([10, 1], [10, 1], [8, 3, 'Rapier']).act('attack:0', 'D');
    expect(t.u('A').hp).toBe(55);
    t.dice([10, 1], [10, 1], [8, 6, 'Rapier']).act('attack:0', 'D');
    expect([t.u('A').hp, t.left]).toEqual([47, 0]);
  });
  it('mon.forsaken-duelist.counterthrust (8513): only the one who was attacked answers', () => {
    const t = field(['AD', '.E'], { D: DUEL, E: DUEL }, { A: armed('wpn.longsword') }).start('A').dice([10, 1], [10, 1], [8, 3, 'Rapier']).act('attack:0', 'D');
    expect([t.u('A').hp, t.left]).toEqual([53, 0]);
  });
  it('mon.forsaken-duelist.counterthrust (8513): a Sweep that misses two of them is answered by both', () => {
    const t = field(['AD', '.E'], { D: DUEL, E: DUEL }, { A: armed('wpn.glaive', { ap: 3, plain: [5, 1, 0, 0] }) }).start('A').dice([10, 1], [10, 1], [8, 3, 'Rapier'], [8, 3, 'Rapier']).act('attack:0', 'D', { opts: ['sweep'] });
    expect([t.u('A').hp, t.left]).toEqual([46, 0]);
  });
  it('mon.forsaken-duelist.counterthrust (8513): an attacker out of the Rapier\'s reach is not answered', () => {
    const t = field(['A.D'], { D: DUEL }, { A: armed('wpn.glaive', { plain: [5, 1, 0, 0] }) }).start('A').dice([10, 1], [10, 1]).act('attack:0', 'D');
    expect([t.u('A').hp, t.left]).toEqual([60, 0]);
  });
  it('mon.forsaken-duelist.counterthrust (8513): an Invisible attacker beside them is answered, with Disadvantage (559)', () => {
    const t = field(['AD'], { D: DUEL }, { A: armed('wpn.longsword', { cond: { invisible: true } }) }).free().start('A').dice([10, 1], [10, 1], [8, 5, 'Rapier'], [8, 3, 'Rapier']);
    t.act('attack:0', 'D');
    expect(t.u('A').hp).toBeLessThan(60);
  });
  it('mon.forsaken-duelist.counterthrust (8513): a Hidden attacker beside them is answered', () => {
    const t = field(['AD'], { D: DUEL }, { A: armed('wpn.longsword', { rules: [] }) }).start('A');
    t.set((s) => { s.units[t.id('A')].cond.push({ c: 'hidden' } as never); });
    // Hidden and Evasive cancel out, so one die.
    t.dice([10, 1], [8, 3, 'Rapier']).act('attack:0', 'D');
    expect(t.u('A').hp).toBe(53);
  });
});

describe('The closer: the corrections, clause by clause', () => {
  const crit: Roll[] = [[12, 12, 'War Maul'], [12, 2, 'War Maul']];
  const champ = (rows: string[], h: Record<string, Partial<Who>> = {}, m: Record<string, string> = {}): Table => field(rows, { C: CHAMP, ...m }, { A: { hp: 30 }, ...h });

  it('closer, mon.undead-champion.sweeping-blow (8370): 1" higher is adjacent still, and an Invisible one beside them is nearer than a visible one on a diagonal', () => {
    const t = champ(['AC1', '..B']);
    t.set((s) => { const b = s.units[t.id('B')]; b.sq = 2; b.z = 1; }).dice(...crit, [6, 4, 'Sweeping']).start('C');
    expect([t.u('B').hp, t.left]).toEqual([56, 0]);
    const two = champ(['AC2', '..B']);
    two.set((s) => { const b = s.units[two.id('B')]; b.sq = 2; b.z = 2; }).dice(...crit).start('C');
    expect([two.u('B').hp, two.left]).toEqual([60, 0]);
    const inv = champ(['..B', 'ACD'], { D: { cond: { invisible: true } } }).dice(...crit, [6, 4, 'Sweeping']).start('C');
    expect([inv.u('B').hp, inv.u('D').hp, inv.left]).toEqual([60, 56, 0]);
  });
  it('closer, mon.undead-champion.sweeping-blow (8370, 664): two on a diagonal are settled by a roll', () => {
    const t = champ(['..B', 'AC.', '..D']).dice(...crit, [2, 1], [6, 4, 'Sweeping']).start('C');
    expect([t.u('B').hp + t.u('D').hp, Math.min(t.u('B').hp, t.u('D').hp), t.left]).toEqual([116, 56, 0]);
  });
  it('closer, mon.undead-champion.sweeping-blow (8370): it comes when the target has fallen too, a 6 does not explode, and the damage is blunt', () => {
    const t = champ(['ACB'], { A: { hp: 5 } }).dice(...crit, [6, 6, 'Sweeping'], [20, 10, 'Injuries']).start('C');
    // The Injuries Table brings a Hero who has fallen back to 1 HP (1834).
    expect([t.u('A').hp, t.u('B').hp, t.left]).toEqual([1, 54, 0]);
    expect(t.evs('damage').map((e) => JSON.stringify(e)).every((x) => x.includes('"blunt"'))).toBe(true);
  });
  it('closer, mon.undead-champion.sweeping-blow (8370, 1641): a Dodge saves the target alone, for the attack is a Critical Hit all the same', () => {
    const t = champ(['ACB'], { A: { hp: 30, ap: 3 } }).say('react.dodge', 'yes').dice(...crit, [20, 20, 'Dodge'], [6, 4, 'Sweeping']).start('C');
    expect([t.u('A').hp, t.u('B').hp, t.left]).toEqual([30, 56, 0]);
  });
  it('closer, mon.undead-champion.sweeping-blow (8370): a Critical Hit of somebody else beside them is none of theirs', () => {
    const t = champ(['ACB'], { B: armed('wpn.club') }).start('B').dice([4, 4], [4, 1]).act('attack:0', 'C');
    expect([t.u('A').hp, t.u('B').hp, t.left]).toEqual([30, 60, 0]);
  });
  it('closer, mon.undead-champion.sweeping-blow (8370, 464): of a Large combatant one square beside them is enough', () => {
    const t = champ(['..MM', 'ACMM'], {}, { M: BULL }).dice(...crit, [6, 5, 'Sweeping']).start('C');
    // The Minotaur has AV 3.
    expect([t.u('M').hp, t.left]).toEqual([41, 0]);
  });

  it('closer, mon.minotaur.labyrinthine-sense (8436): a ranged attack from Hidden has one die, and ends Hidden as always (1902)', () => {
    const shoot = (m: string, ...d: Roll[]): Table => field(['A...MM', '....MM'], { M: m }, { A: armed('wpn.shortbow', { plain: [3, 3, 0, 0], ap: 3, hidden: true }) }).start('A').dice(...d).act('attack:0', 'M');
    const t = shoot(BULL, [6, 4]);
    expect([t.left, has(t, 'A', 'hidden')]).toEqual([0, false]);
    expect(shoot(KNIGHT, [6, 2], [6, 4]).left).toBe(0);
  });
  it('closer, mon.minotaur.labyrinthine-sense (8436): Advantage from another cause stays', () => {
    const t = field(['AMM', '.MM'], { M: { m: BULL, cond: { prone: true } } }, { A: armed('wpn.club', { hidden: true }) }).start('A').dice([4, 1], [4, 3]).act('attack:0', 'M');
    // 3 + 3, less AV 3.
    expect([t.u('M').hp, t.left]).toEqual([40, 0]);
  });
  it('closer, mon.minotaur.labyrinthine-sense (8436): somebody beside them has no part in it', () => {
    const t = field(['.KMM', 'A.MM'], { M: BULL, K: KNIGHT }, { A: armed('wpn.club', { hidden: true }) }).start('A').dice([4, 1], [4, 3]).act('attack:0', 'K');
    expect(t.left).toBe(0);
  });

  it('closer, mon.forsaken-duelist.counterthrust (8513): the answer to a second attack of the same activation comes after it, and one attack has one answer', () => {
    const t = field(['AD'], { D: DUEL }, { A: armed('wpn.longsword', { ap: 5 }) }).start('A');
    t.set((s) => { s.units[t.id('A')].cond.push({ c: 'hidden' } as never); });
    t.dice([10, 1], [8, 3, 'Rapier']).act('attack:0', 'D');
    // 3 + 4. The second attack is made without Hidden: Evasive again, and Multiple Attacks.
    t.dice([10, 1], [10, 1], [8, 7, 'Rapier']).act('attack:0', 'D');
    expect([t.u('A').hp, t.left, has(t, 'A', 'hidden')]).toEqual([42, 0, false]);
    // Order: the missed attack, then the Rapier.
    expect(t.ev.filter((e) => e.t === 'attack').map((e) => e.name)).toEqual(['Longsword', 'Rapier', 'Longsword', 'Rapier']);
  });
  it('closer, mon.forsaken-duelist.counterthrust (8513): it is a whole attack, with a Critical Hit, and it can be the last one', () => {
    const t = field(['AD'], { D: DUEL }, { A: armed('wpn.longsword') }).start('A').dice([10, 1], [10, 1], [8, 8, 'Rapier'], [8, 2, 'Rapier']).act('attack:0', 'D');
    // 8 + 2 + 4.
    expect([t.u('A').hp, t.left]).toEqual([46, 0]);
    const low = field(['AD'], { D: DUEL }, { A: armed('wpn.longsword', { hp: 6 }) }).start('A').dice([10, 1], [10, 1], [8, 3, 'Rapier'], [20, 10, 'Injuries']).act('attack:0', 'D');
    // They fell: the Injuries Roll was made, and it left them 1 HP (1834).
    expect([low.u('A').hp, low.left]).toEqual([1, 0]);
  });
  it('closer, mon.forsaken-duelist.counterthrust (8513): a thrown weapon is no melee attack, and their own Total Miss is none', () => {
    const t = field(['A..D'], { D: DUEL }, { A: armed('wpn.javelin', { plain: [3, 3, 0, 0], ap: 3 }) }).start('A').dice([6, 1]).act('attack:0:thrown', 'D');
    expect([t.u('A').hp, t.left]).toEqual([60, 0]);
    const own = field(['AD'], { D: DUEL }).dice([8, 1, 'Rapier'], [8, 1, 'Rapier']).start('D');
    expect([own.u('A').hp, own.left]).toEqual([60, 0]);
  });
  it('closer, mon.forsaken-duelist.counterthrust (8513, 1988): one who is Stunned makes no attack', () => {
    const t = field(['AD'], { D: { m: DUEL, cond: { stunned: true } } }, { A: armed('wpn.longsword') }).start('A').dice([10, 1], [10, 1]).act('attack:0', 'D');
    expect([t.u('A').hp, t.left]).toEqual([60, 0]);
  });
});
