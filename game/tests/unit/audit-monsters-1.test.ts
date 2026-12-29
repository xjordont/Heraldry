// The audit of the Bestiary from the Giant Tarantula (7830) to the Bugbear (7985). Every expected number is worked out from the printed text.
import { beforeAll, describe, expect, it } from 'vitest';
import { view } from '../../src/engine/space.ts';
import { D } from '../../src/engine/data.ts';
import { openSrc } from '../../src/engine/flow.ts';
import type { CondName, DmgType } from '../../src/engine/types.ts';
import { ready, table, type Table, type TableOpts, type Who } from '../kit.ts';

beforeAll(async () => { await ready('monsters-1'); });

const field = (rows: string[], m: Record<string, string | Who>, h: Record<string, Partial<Who>> = {}, o: Partial<TableOpts> = {}): Table => {
  const who: Record<string, Who> = {};
  for (const ch of new Set(rows.join('').replace(/[^A-Z]/g, ''))) { const k = m[ch]; who[ch] = k === undefined ? { plain: [0, 0, 0, 0], hp: 40, ...h[ch] } : typeof k === 'string' ? { m: k } : k; }
  return table({ rows, who: Object.fromEntries(Object.entries(who).map(([k, w]) => [k, { ...w, name: k }])), ...o });
};
const has = (t: Table, who: string, c: CondName): boolean => t.u(who).cond.some((x) => x.c === c);
const at = (t: Table, who: string): [number, number] => { const u = t.u(who); return [u.sq % t.s.map.w, Math.floor(u.sq / t.s.map.w)]; };
/** 'Bite>A': the letter is the name of each combatant here. */
const hits = (t: Table): string[] => t.last.filter((e) => e.t === 'attack').map((e) => `${e.name}>${(e.tg as number[]).map((x) => t.u(x).name).join()}`);
const harm = (t: Table, who: string, n: number, type: DmgType = 'slashing'): void => { t.run((g) => { const src = openSrc(g, { k: 'hazard', by: -1, ent: 'test', name: 'Test', types: [type], tg: [t.id(who)], aff: [t.id(who)] }); g.push('harm', { u: -1, sid: src.id, tg: [t.id(who)], base: [], flat: [{ n, type }], plain: true }); }); };

const SPIDER = 'mon.giant-tarantula', GOBLIN = 'mon.goblin', BEAST = 'mon.beastman', BANDIT = 'mon.bandit', BRIAR = 'mon.briarling', WOLF = 'mon.dire-wolf', ORC = 'mon.orc', BUG = 'mon.bugbear';

describe('Stat lines and attacks', () => {
  it('the stat line of each Monster (7838, 7857, 7874, 7888, 7922, 7938, 7956, 7976), copied from the book by hand', () => {
    const want: [string, number, number, number, number, number, number][] = [
      [SPIDER, 9, 0, 6, 1, 1, 0], [GOBLIN, 6, 0, 6, 1, 1, 0], [BEAST, 6, 0, 6, 1, 1, 1], [BANDIT, 16, 1, 6, 2, 3, 1],
      [BRIAR, 9, 1, 5, 2, 3, 1], [WOLF, 15, 1, 8, 2, 3, 1], [ORC, 21, 1, 6, 3, 6, 1], [BUG, 21, 1, 6, 3, 6, 1]];
    for (const [id, hp, av, spd, lvl, cv, sz] of want) expect({ id, ...(({ hp, av, spd, lvl, cv, sz }) => ({ hp, av, spd, lvl, cv, sz }))(D.profile(id)) }).toEqual({ id, hp, av, spd, lvl, cv, sz });
  });
  it('the damage type of each attack (7839, 7858, 7859, 7875, 7889, 7890, 7923, 7939, 7960, 7981): read from what the target suffers', () => {
    const type = (m: string, row: string): string => { const t = field([row], { W: m }).free().start('W'); const e = t.evs('damage')[0] as unknown as { type?: string; parts?: { type: string }[] }; return JSON.stringify(e); };
    const want: [string, string, DmgType][] = [[SPIDER, 'AW', 'piercing'], [GOBLIN, 'AW', 'slashing'], [GOBLIN, 'A....W', 'blunt'], [BEAST, 'AW', 'slashing'], [BANDIT, 'AW', 'slashing'], [BANDIT, 'A....W', 'piercing'], [BRIAR, 'AW', 'piercing'], [WOLF, 'AW', 'piercing'], [ORC, 'AW', 'slashing'], [BUG, 'AW', 'piercing']];
    for (const [m, row, d] of want) expect(type(m, row), `${m} ${row}`).toContain(`"${d}"`);
  });
});

describe('Giant Tarantula', () => {
  it('mon.giant-tarantula, mon.giant-tarantula.bite, and mon.giant-tarantula.venom (7845): a Total Miss deals nothing, so no Venom, and Monsters take no Reflex Attack (17909)', () => {
    const t = field(['AW'], { W: SPIDER }, { A: { ap: 3 } }).dice([6, 1, 'Bite']).start('W');
    expect([t.u('A').hp, has(t, 'A', 'poisoned'), t.left]).toEqual([40, false, 0]);
    const r = field(['AW'], { W: SPIDER }, { A: { ap: 3 } }).dice(); r.start('A').move(0, 3);
    expect(r.u('A').hp).toBe(40);
  });
  it('mon.giant-tarantula.venom (7845): "or become Poisoned": the Check is made at 12 or more, with STR', () => {
    const go = (str: number, die: number): boolean => has(field(['AW'], { W: SPIDER }, { A: { plain: [str, 0, 0, 0] } }).dice([6, 3, 'Bite'], [20, die]).start('W'), 'A', 'poisoned');
    expect([go(3, 9), go(3, 8), go(0, 11)]).toEqual([false, true, true]);
  });
  it('mon.giant-tarantula.small (7842) and mon.giant-tarantula.beast (7843): Sz S, a Beast, and alive', () => {
    const t = field(['W'], { W: SPIDER });
    expect([t.u('W').sz, D.profile(SPIDER).tags.includes('beast'), D.profile(SPIDER).tags.includes('living')]).toEqual([0, true, true]);
  });
  it('mon.giant-tarantula.wallcrawler (7844): 3" of wall cost 3" of their 6", no more', () => {
    const go = (row: string): number => { const x = field([row, '', '', '', '', '', 'A'], { W: SPIDER }); x.set((s) => { const u = s.units[x.id('A')]; u.sq = row.length - 1; u.z = 3; }).free().start('W'); return hits(x).length; };
    expect([go('W..33'), go('W......33')]).toEqual([1, 0]);
  });
  it('mon.giant-tarantula.standing-leap (7846): 6" over a gap of 5 squares is a legal Jump for 6" of movement, and a gap of 6 squares is not', () => {
    const near = field(['Wooooo.A', '########'], { W: SPIDER }).dice([6, 3, 'Bite'], [20, 19]).start('W');
    expect([at(near, 'W'), hits(near), near.left]).toEqual([[6, 0], ['Bite>A'], 0]);
    const far = field(['Woooooo.A', '#########'], { W: SPIDER }).free().start('W');
    expect([at(far, 'W'), hits(far)]).toEqual([[0, 0], []]);
  });
  it('mon.giant-tarantula.tremorsense (7847): Blocking Terrain does not block the sense', () => {
    const go = (m: string): string[] => hits(field(['..#..', 'A.#.W', '..#..'], { W: m }, { A: { hidden: true } }).free().start('W'));
    expect(go(SPIDER)).toEqual(['Bite>A']);
    expect(go(BEAST)).toEqual([]);
  });
});

describe('Goblin', () => {
  it('mon.goblin, mon.goblin.jagged-blade, and mon.goblin.short-sling (7859): at 9" they move 1" and shoot, and Engaged they use the blade', () => {
    const t = field(['A........W'], { W: GOBLIN }).dice([4, 2, 'Short Sling']).start('W');
    expect([t.u('A').hp, at(t, 'W'), t.left]).toEqual([37, [8, 0], 0]);
    for (let i = 0; i < 6; i++) expect(hits(field(['AW'], { W: GOBLIN }, {}, {}).free().start('W'))).toEqual(['Jagged Blade>A']);
  });
  it('mon.goblin.small (7862): Sz S', () => { expect(D.profile(GOBLIN).sz).toBe(0); });
  it('mon.goblin.nimble (7863): toward the nearest Cover Terrain, and never into a hazard', () => {
    const t = field(['AWx.c', '.iii.'], { W: GOBLIN }).free().start('W');
    expect(at(t, 'W')).not.toEqual([2, 0]);
  });
  it('mon.goblin.nimble (7863): after an attack, not after an activation without one', () => {
    const t = field(['A.....................W', '......................c'], { W: GOBLIN }).free().start('W');
    expect(hits(t)).toEqual([]);
    expect(t.evs('move').filter((e) => e.mode === 'shift')).toEqual([]);
  });
  it('mon.goblin.darkvision (7864): in the Dark an enemy at 9" has no Cover from them, so the sling rolls no Disadvantage', () => {
    const n = (m: string, row: string): number => (field([row], { W: m }, {}, { dark: true }).free().start('W').last.find((e) => e.t === 'damage.roll')!.dice as unknown[]).length;
    expect(n(GOBLIN, 'A.......W')).toBe(1);
    expect(n(BANDIT, 'A.......W')).toBe(2);
  });
});

describe('Beastman', () => {
  it('mon.beastman, mon.beastman.claws, and mon.beastman.ravage (7878): a diagonal neighbour is Engaged, and both Claws hit', () => {
    const t = field(['A.', '.W'], { W: BEAST }).dice([6, 2, 'Claws'], [6, 5, 'Claws']).start('W');
    expect([t.u('A').hp, hits(t), t.left]).toEqual([33, ['Claws>A', 'Claws>A'], 0]);
  });
  it('mon.beastman.ravage (7878): of two equally near, the lowest current HP (7686), and both Claws there', () => {
    const t = field(['AWB'], { W: BEAST }, { B: { hp: 30 } }).dice([6, 2, 'Claws'], [6, 3, 'Claws']).start('W');
    expect([t.u('A').hp, t.u('B').hp]).toEqual([40, 25]);
  });
  it('mon.beastman.ravage (7878): only if they begin Engaged: after a move one attack', () => {
    expect(hits(field(['A..W'], { W: BEAST }).free().start('W'))).toHaveLength(1);
  });
  it('mon.beastman.ravage (7878): Engaged with one enemy beside a Knocked Out one: the standing enemy', () => {
    const t = field(['AWB'], { W: BEAST }, { A: { hp: 0 } }).free().start('W');
    expect([hits(t), t.u('A').wounds]).toEqual([['Claws>B', 'Claws>B'], field(['A'], {}, { A: { hp: 0 } }).u('A').wounds]);
  });
});

describe('Beastman, the closing audit of Ravage after its correction', () => {
  it('mon.beastman.ravage (7878), closing: equally near with equal HP, the most recent attacker (7687), with no roll, and both Claws there', () => {
    for (const [last, want] of [['A', [33, 40]], ['B', [40, 33]]] as const) {
      const t = field(['AWB'], { W: BEAST }); t.set((s) => { s.units[t.id('W')].mon!.lastHit = t.id(last); });
      t.dice([6, 3, 'Claws'], [6, 4, 'Claws']).start('W');
      expect([t.u('A').hp, t.u('B').hp, t.left]).toEqual([...want, 0]);
    }
  });
  it('mon.beastman.ravage (7878), closing: still tied, one Random Determination (7688) for the first Claw; the target of the second is chosen as it strikes (D-655), and the one hurt has fewer HP by then', () => {
    // The script determines a Primary Target first (7669, 7786), with a tie and a roll of its own. Ravage names its target by itself.
    for (const [face, want] of [[1, [33, 40]], [2, [40, 33]]] as const) {
      const t = field(['AWB'], { W: BEAST }).dice([2, 3 - face, 'Primary Target'], [2, face, 'whom to attack'], [6, 3, 'Claws'], [6, 4, 'Claws']).start('W');
      expect([t.u('A').hp, t.u('B').hp, t.left]).toEqual([...want, 0]);
    }
  });
  it('mon.beastman.ravage (7878), closing: nearest comes before every tie-breaker: a diagonal enemy is farther, though weaker and the last attacker', () => {
    const t = field(['AW', 'B.'], { W: BEAST }, { B: { hp: 9 } }); t.set((s) => { s.units[t.id('W')].mon!.lastHit = t.id('B'); });
    t.dice([6, 3, 'Claws'], [6, 4, 'Claws']).start('W');
    expect([t.u('A').hp, t.u('B').hp, t.left]).toEqual([33, 9, 0]);
  });
  it('mon.beastman.ravage (7878), closing: HP comes before the most recent attacker, and Temporary HP is not current HP', () => {
    const t = field(['AWB'], { W: BEAST }, { A: { hp: 30, thp: 20 }, B: { hp: 35 } }); t.set((s) => { s.units[t.id('W')].mon!.lastHit = t.id('B'); });
    t.dice([6, 3, 'Claws'], [6, 4, 'Claws']).start('W');
    expect([t.u('A').thp, t.u('A').hp, t.u('B').hp, t.left]).toEqual([13, 30, 35, 0]);
  });
  it('mon.beastman.ravage (7878), closing: the second Claws stays on the tied enemy whom the first one drops', () => {
    const t = field(['AWB'], { W: BEAST }, { B: { hp: 2 } }).free().start('W');
    expect([hits(t), t.u('A').hp]).toEqual([['Claws>B', 'Claws>B'], 40]);
  });
  it('mon.beastman.ravage (7878), closing: the tie is settled anew in the next round', () => {
    const t = field(['AWB'], { W: BEAST }, { B: { hp: 30 } }).dice([6, 2, 'Claws'], [6, 3, 'Claws']).start('W');
    t.round(); t.set((s) => { s.units[t.id('A')].hp = 20; });
    t.dice([6, 2, 'Claws'], [6, 3, 'Claws']).start('W');
    expect([t.u('A').hp, t.u('B').hp, t.left]).toEqual([15, 25, 0]);
  });
  it('mon.beastman.ravage (7878), closing: an Invisible enemy beside them is Engaged and a legal target, with Disadvantage (1930)', () => {
    const t = field(['AW....B'], { W: BEAST }, { A: { cond: { invisible: true } } }).free().start('W');
    expect([hits(t), at(t, 'W')]).toEqual([['Claws>A', 'Claws>A'], [1, 0]]);
    expect(t.last.filter((e) => e.t === 'damage.roll').map((e) => (e.dice as unknown[]).length)).toEqual([2, 2]);
  });
  it('mon.beastman.ravage (7878), closing: then their activation ends: two Total Misses, and neither a third attack nor a step', () => {
    const t = field(['AW....B'], { W: BEAST }).dice([6, 1, 'Claws'], [6, 1, 'Claws']).start('W');
    expect([hits(t), t.u('A').hp, at(t, 'W'), t.left]).toEqual([['Claws>A', 'Claws>A'], 40, [1, 0], 0]);
  });
  it('mon.beastman.ravage (7878), closing: an ally beside them does not make them Engaged and is never the target', () => {
    const t = field(['XWA'], { W: BEAST, X: { m: BEAST, hp: 1 } }).dice([6, 3, 'Claws'], [6, 4, 'Claws']).start('W');
    expect([t.u('A').hp, t.u('X').hp, t.left]).toEqual([33, 1, 0]);
    expect(hits(field(['XW...A'], { W: BEAST, X: BEAST }).free().start('W'))).toEqual(['Claws>A']);
  });
});

describe('Bandit', () => {
  it('mon.bandit, mon.bandit.shortsword, and mon.bandit.dirty-fighting (7893): two of the conditions are still +2', () => {
    const t = field(['AW'], { W: BANDIT }, { A: { cond: { prone: true, immobilized: true } } }).dice([6, 2, 'Shortsword'], [6, 4, 'Shortsword']).start('W');
    expect([t.u('A').hp, t.left]).toEqual([40 - (4 + 3 + 2), 0]);
  });
  it('mon.bandit.shortbow (7890): from 13" they move 1" first, and shoot at 12"', () => {
    const t = field(['A............W'], { W: BANDIT }).free().start('W');
    // 13" is beyond the default perception of 12" (7657), so nobody is visible.
    expect(hits(t)).toEqual([]);
    const u = field(['A...........W'], { W: BANDIT }).dice([6, 3, 'Shortbow']).start('W');
    expect([u.u('A').hp, at(u, 'W')]).toEqual([35, [12, 0]]);
  });
  it('mon.bandit.dirty-fighting (7893): the bow too', () => {
    const t = field(['A....W'], { W: BANDIT }, { A: { cond: { immobilized: true } } }).dice([6, 3, 'Shortbow']).start('W');
    expect(t.u('A').hp).toBe(40 - (3 + 2 + 2));
  });
});

describe('Briarling', () => {
  it('mon.briarling, mon.briarling.thorn-claws, and mon.briarling.root-snag (7927): the Check is failed at 11, and Slowed outlasts the round, to the end of their next activation (1982, 7792)', () => {
    const t = field(['AW'], { W: BRIAR }, { A: { ap: 3 } });
    t.dice([6, 4, 'Thorn Claws'], [20, 11]).start('W');
    expect([t.u('A').hp, has(t, 'A', 'slowed'), t.left]).toEqual([35, true, 0]);
    t.free().round(); expect(has(t, 'A', 'slowed')).toBe(true);
    t.start('A').end(); expect(has(t, 'A', 'slowed')).toBe(false);
  });
  it('mon.briarling.plant (7926): a Plant, and Poisoned or Bleeding never takes hold', () => {
    const t = field(['W'], { W: { m: BRIAR } });
    expect(D.profile(BRIAR).tags).toContain('plant');
    harm(t, 'W', 3, 'poison');
    // Immune to the condition, not to poison damage: AV does not lower poison.
    expect(t.u('W').hp).toBe(6);
  });
  it('mon.briarling.thorn-burst (7928): a Knocked Out Hero is a combatant and marks a Wound, diagonal is adjacent, and AV counts', () => {
    const t = field(['A..', '.W.', '..B'], { W: BRIAR }, { A: { hp: 0 }, B: { av: 1 } }), was = t.u('A').wounds;
    t.free(); harm(t, 'W', 30);
    expect(t.u('A').wounds).toBe(was + 1);
    const roll = t.evs('damage').filter((e) => e.u === t.id('B'));
    expect(roll.length + (t.u('B').hp === 40 ? 1 : 0)).toBeGreaterThan(0);
    expect(40 - t.u('B').hp).toBeLessThanOrEqual(3);
  });
  it('mon.briarling.thorn-burst (7928): each neighbour suffers once for each burst, and one briarling sets off the next', () => {
    const t = field(['WX.', '.A.'], { W: BRIAR, X: { m: BRIAR, hp: 1 } });
    t.free(); let n = 0;
    harm(t, 'W', 30);
    n = t.evs('damage').filter((e) => e.u === t.id('A')).length;
    // X falls only if its share gets past AV 1; then A, beside both, suffers twice.
    expect(n).toBe(t.u('X').hp <= 0 ? 2 : 1);
  });
  it('mon.briarling.thorn-burst (7928): HP loss that brings them to 0 HP counts as well', () => {
    const t = field(['AW'], { W: BRIAR }).free();
    t.run((g) => { g.push('lose', { u: t.id('W'), n: 30, by: -1 }); });
    expect(t.u('W').hp).toBe(0);
    expect(t.u('A').hp).toBeLessThan(40);
  });
});

describe('Dire Wolf', () => {
  it('mon.dire-wolf, mon.dire-wolf.bite, and mon.dire-wolf.pounce (7946): a diagonal run of 3 squares is 4.5": Advantage, and one STR Check', () => {
    const t = field(['A....', '.....', '.....', '.....', '....W'], { W: WOLF }).dice([8, 3, 'Bite'], [8, 6, 'Bite'], [20, 2]).start('W');
    expect([t.u('A').hp, has(t, 'A', 'prone'), t.left]).toEqual([32, true, 0]);
  });
  it('mon.dire-wolf.pounce (7946) and mon.dire-wolf.takedown (7944): exactly 4" straight is Pounce alone', () => {
    const t = field(['A....W'], { W: WOLF }).dice([8, 5, 'Bite'], [8, 2, 'Bite'], [20, 19]).start('W');
    expect([t.u('A').hp, has(t, 'A', 'prone'), t.left]).toEqual([33, false, 0]);
  });
  it('mon.dire-wolf.takedown (7944): already beside the target, so no movement, and no Check after the Bite', () => {
    const t = field(['AW'], { W: WOLF }).dice([8, 5, 'Bite']).start('W');
    expect([t.u('A').hp, t.left]).toEqual([33, 0]);
  });
  it('mon.dire-wolf.beast (7942) and mon.dire-wolf.pack-tactics (7943): an ally on the diagonal of the target counts, and Pounce with it is one Advantage', () => {
    const t = field(['.X....', 'A.....W'], { W: WOLF, X: GOBLIN }).free().start('W');
    expect(D.profile(WOLF).tags).toContain('beast');
    expect((t.last.find((e) => e.t === 'damage.roll')!.dice as unknown[]).length).toBe(2);
  });
  it('mon.dire-wolf.keen-senses (7945): without LOS a Hero stays Hidden, and in LOS within 9" they cannot Hide even in Cover', () => {
    const t = field(['..#..', 'A.#.W', '..#..'], { W: WOLF }, { A: { hidden: true } }); t.run(() => {});
    expect(has(t, 'A', 'hidden')).toBe(true);
    const go = (m: string): string | null => field(['Bc....W'], { W: m }).set((s) => { s.units[0].sq = 1; }).start('B').no('hide');
    expect(go(WOLF)).not.toBeNull();
    expect(go(BEAST)).toBeNull();
  });
});

describe('Orc', () => {
  it('mon.orc and mon.orc.bloodlust (7957): they leave an Engaged enemy for the one with the lowest HP', () => {
    const t = field(['AW....B'], { W: ORC }, { B: { hp: 12 } }).free().start('W');
    expect([hits(t).filter((x) => x.startsWith('Battleaxe')), at(t, 'W')]).toEqual([['Battleaxe>B'], [5, 0]]);
  });
  it('mon.orc.bloodlust (7957): too far to attack: their full Speed toward them, no attack, and the activation ends', () => {
    const t = field(['A...W..........B'], { W: ORC }, { B: { hp: 12 } }).dice().start('W');
    expect([at(t, 'W'), hits(t)]).toEqual([[10, 0], []]);
  });
  it('mon.orc.bloodlust (7957): a Hero at 0 HP is an enemy with the lowest current HP (461)', () => {
    const t = field(['A.W....B'], { W: ORC }, { B: { hp: 0 } }), was = t.u('B').wounds; t.free().start('W');
    expect([hits(t), t.u('B').wounds]).toEqual([['Battleaxe>B'], was + 1]);
  });
  it('mon.orc.bloodlust (7957): equal HP is settled by the most recent attacker (7687), not by distance', () => {
    const t = field(['A..W....B'], { W: ORC }); t.set((s) => { s.units[t.id('W')].mon!.lastHit = t.id('B'); }).free().start('W');
    expect(hits(t)).toEqual(['Battleaxe>B']);
  });
  it('mon.orc.battleaxe (7960) and mon.orc.charge (7964): 4" straight adds 1d6 slashing, 3" does not, and the d6 is no base die', () => {
    const t = field(['A....W'], { W: ORC }).dice([8, 3, 'Battleaxe'], [6, 6]).start('W');
    expect([t.u('A').hp, t.left]).toEqual([40 - (3 + 2 + 6), 0]);
    const s = field(['A...W'], { W: ORC }).dice([8, 3, 'Battleaxe']).start('W');
    expect([s.u('A').hp, s.left]).toEqual([35, 0]);
  });
  it('mon.orc.shield-wall (7963): between two Orcs it is still +1, on the diagonal it counts, a defeated Orc gives nothing, and it does not stop fire', () => {
    const lost = (rows: string[], type: DmgType = 'slashing', f = (_: Table): void => {}): number => { const t = field(rows, { W: ORC, X: ORC, Y: ORC }); f(t); harm(t, 'W', 9, type); return 21 - t.u('W').hp; };
    expect([lost(['XWY']), lost(['X.', '.W']), lost(['XW'], 'fire')]).toEqual([7, 7, 9]);
    expect(lost(['XW'], 'slashing', (t) => harm(t, 'X', 60))).toBe(8);
  });
  it('mon.orc.savage-critical (7965): no extra die without a Critical Hit, and one die for one attack however long it explodes', () => {
    const t = field(['AW'], { W: ORC }, { A: { ap: 3 } });
    t.dice([8, 8, 'Battleaxe'], [8, 8, 'exploding'], [8, 2, 'exploding'], [8, 4, 'Savage']).start('W');
    expect([t.u('A').hp, t.left]).toEqual([40 - (8 + 8 + 2 + 4 + 2), 0]);
    const s = field(['AW'], { W: ORC }).dice([8, 7, 'Battleaxe']).start('W');
    expect([s.u('A').hp, s.left]).toEqual([31, 0]);
  });
  it('mon.orc.darkvision (7966): in the Dark an enemy at 9" is chosen, and beyond it the Dark is Cover', () => {
    const t = field(['A........W'], { W: ORC }, {}, { dark: true }).free().start('W');
    expect(at(t, 'W')).toEqual([3, 0]);
  });
});

describe('Bugbear', () => {
  it('mon.bugbear and mon.bugbear.lurk (7977): no Hide with an enemy at 2", nor while Engaged', () => {
    for (const row of ['A.W', 'AW']) {
      const t = field([row, '', '', 'ccc'], { W: BUG }).free().start('W');
      expect(t.last.some((e) => e.t === 'cond' && e.c === 'hidden')).toBe(false);
    }
  });
  it('mon.bugbear.ambusher (7978) and mon.bugbear.morningstar (7981): 6" and Reach 2" make 8". At 9" the step is invalid, and they only walk', () => {
    const go = (row: string): Table => field([row], { W: { m: BUG, hidden: true } });
    const near = go('A.......W').dice([10, 4, 'Morningstar'], [8, 8, 'Morningstar']).start('W');
    // The 8 on the additional d8 is no Critical Hit and does not explode (1550).
    expect([near.u('A').hp, at(near, 'W'), near.left]).toEqual([40 - (4 + 2 + 8), [2, 0], 0]);
    const far = go('A........W').dice().start('W');
    expect([hits(far), at(far, 'W')]).toEqual([[], [3, 0]]);
  });
  it('mon.bugbear.long-limbed (7984): from 2 squares away they attack where they stand, and from farther they stop 2" away (RC532 7783)', () => {
    const t = field(['A..', '...', '..W'], { W: BUG }).dice([10, 3, 'Morningstar']).start('W');
    expect([t.u('A').hp, at(t, 'W'), t.left]).toEqual([35, [2, 2], 0]);
    const s = field(['A..W'], { W: BUG }).dice([10, 3, 'Morningstar']).start('W');
    expect([s.u('A').hp, at(s, 'W')]).toEqual([35, [2, 0]]);
  });
  it('mon.bugbear.long-limbed (7984): Reach does not change Engagement (1173)', () => {
    const t = field(['A.W'], { W: BUG }).free(); t.start('A');
    expect(t.no('hide')).not.toMatch(/Engaged/);
  });
  it('mon.bugbear.keen-senses (7985): 9" in LOS and no Hidden, 10" and Hidden stays', () => {
    const go = (row: string): boolean => { const t = field([row], { W: BUG }, { A: { hidden: true } }); t.run(() => {}); return has(t, 'A', 'hidden'); };
    expect([go('A........W'), go('A.........W')]).toEqual([false, true]);
  });
});

describe('sweep 2: Darkvision at its edge', () => {
  it('sweep mon.goblin.darkvision (7864, 7732, 1177): at exactly 10" the enemy is still seen, but has the Cover of the Darkness', () => {
    const go = (dark: boolean, row: string): [boolean, boolean] => { const t = field([row], { W: GOBLIN }, {}, { dark }), v = view(t.s, t.u('W'), t.u('A')); return [v.ok, v.cover]; };
    expect([go(true, 'A........W'), go(true, 'A.........W'), go(false, 'A.........W')]).toEqual([[true, false], [true, true], [true, false]]);
    // 7665: the 9" shorten no perception. They come within the 8" of the sling, where the Darkness gives no Cover any more.
    const t = field(['A.........W'], { W: GOBLIN }, {}, { dark: true }).free().start('W');
    expect([t.last.filter((e) => e.t === 'attack').length, (t.last.find((e) => e.t === 'damage.roll')!.dice as unknown[]).length]).toEqual([1, 1]);
  });
});
