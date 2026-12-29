// The Bestiary from the Giant Tarantula (7830) to the Bugbear (7985).
import { beforeAll, describe, expect, it } from 'vitest';
import { D } from '../../src/engine/data.ts';
import { openSrc } from '../../src/engine/flow.ts';
import type { CondName, DmgType } from '../../src/engine/types.ts';
import { explain } from '../../src/monsters/index.ts';
import { addCond } from '../../src/engine/unit.ts';
import { ready, table, type Table, type TableOpts, type Who } from '../kit.ts';

beforeAll(async () => { await ready('monsters-1'); });

const hero = (x: Partial<Who> = {}): Who => ({ plain: [0, 0, 0, 0], hp: 40, ...x });
const field = (rows: string[], m: Record<string, string | Who>, h: Record<string, Partial<Who>> = {}, o: Partial<TableOpts> = {}): Table => {
  const who: Record<string, Who> = {};
  for (const ch of new Set(rows.join('').replace(/[^A-Z]/g, ''))) { const k = m[ch]; who[ch] = k === undefined ? hero(h[ch]) : typeof k === 'string' ? { m: k } : k; }
  return table({ rows, who, ...o });
};
const has = (t: Table, who: string, c: CondName): boolean => t.u(who).cond.some((x) => x.c === c);
const at = (t: Table, who: string): [number, number] => { const u = t.u(who); return [u.sq % t.s.map.w, Math.floor(u.sq / t.s.map.w)]; };
const attacks = (t: Table): string[] => t.last.filter((e) => e.t === 'attack' && !e.reflex).map((e) => `${e.name}>${(e.tg as number[]).map((x) => t.u(x).name).join()}`);
const names = (t: Table, ...w: string[]): string[] => w.map((x) => t.u(x).name);
/** Damage of a type from nowhere, with AV. */
const harm = (t: Table, who: string, n: number, type: DmgType = 'slashing'): void => { t.run((g) => { const src = openSrc(g, { k: 'hazard', by: -1, ent: 'test', name: 'Test', types: [type], tg: [t.id(who)], aff: [t.id(who)] }); g.push('harm', { u: -1, sid: src.id, tg: [t.id(who)], base: [], flat: [{ n, type }], plain: true }); }); };
const add = (t: Table, who: string, c: CondName): void => { t.run((g) => { addCond(g, g.s.units[t.id(who)], c, c === 'poisoned' ? { d: 4 } : {}); }); };

const SPIDER = 'mon.giant-tarantula', GOBLIN = 'mon.goblin', BEAST = 'mon.beastman', BANDIT = 'mon.bandit', BRIAR = 'mon.briarling', WOLF = 'mon.dire-wolf', ORC = 'mon.orc', BUG = 'mon.bugbear';

describe('Giant Tarantula', () => {
  it('mon.giant-tarantula (7830) and mon.giant-tarantula.bite (7839): the profile, and one activation with a Bite of 1d6 + 2 and Venom', () => {
    const t = field(['A....W'], { W: SPIDER });
    expect(t.u('W')).toMatchObject({ hp: 9, sz: 0, lvl: 1 });
    t.dice([6, 3, 'Bite'], [20, 2]).start('W');
    expect(t.u('A').hp).toBe(40 - 5);
    expect(at(t, 'W')).toEqual([1, 0]);
    expect(t.u('A').cond.find((c) => c.c === 'poisoned')).toBeTruthy();
    expect(t.left).toBe(0);
  });
  it('mon.giant-tarantula.venom (7845): Poisoned [d4] on a failed STR Check only, and only if the attack damages', () => {
    const bad = field(['AW'], { W: SPIDER }).dice([6, 3, 'Bite'], [20, 2]).start('W');
    expect(JSON.stringify(bad.u('A').cond)).toMatch(/"d":4/);
    expect(has(field(['AW'], { W: SPIDER }).dice([6, 3, 'Bite'], [20, 19]).start('W'), 'A', 'poisoned')).toBe(false);
    const soak = field(['AW'], { W: SPIDER }, { A: { av: 30 } }).dice([6, 3, 'Bite']).start('W');
    expect([has(soak, 'A', 'poisoned'), soak.left]).toEqual([false, 0]);
  });
  it('mon.giant-tarantula.small (7842): Size S', () => { expect(field(['W'], { W: SPIDER }).u('W').sz).toBe(0); });
  it('mon.giant-tarantula.beast (7843): tagged as a beast for rules that name it', () => {
    expect([D.profile(SPIDER).tags.includes('beast'), D.profile(GOBLIN).tags.includes('beast')]).toEqual([true, false]);
  });
  it('mon.giant-tarantula.wallcrawler (7844): it climbs a 3" roof at its Speed, without a STR Check', () => {
    const t = field(['W.3', '..3', '..3', 'A..'], { W: SPIDER });
    t.set((s) => { const u = s.units[t.id('A')]; u.sq = 2; u.z = 3; }).dice([6, 3, 'Bite'], [20, 19]).start('W');
    expect([t.u('W').z, attacks(t), t.left]).toEqual([3, names(t, 'A').map((n) => `Bite>${n}`), 0]);
  });
  it('mon.giant-tarantula.standing-leap (7846): a Jump of up to 6" for 1" each, with no DEX Check', () => {
    // A pit of 3": the tarantula's 6" reach the far side of it, and nothing is rolled but the Bite and the Venom.
    const t = field(['Wooo..A', 'iiiiiii'], { W: SPIDER }).dice([6, 3, 'Bite'], [20, 19]).start('W');
    expect([attacks(t).length, t.left]).toEqual([1, 0]);
  });
  it('mon.giant-tarantula.tremorsense (7847): it perceives a Hidden enemy on the ground within 9", and not at 10"', () => {
    const go = (row: string): number => { const t = field([row], { W: SPIDER }, { A: { hidden: true } }, { dark: true }).free().start('W'); return attacks(t).length + Math.abs(at(t, 'W')[0] - (row.length - 1)); };
    expect(go('A........W')).toBeGreaterThan(0);
    expect(go('A.........W')).toBe(0);
  });
});

describe('Goblin', () => {
  it('mon.goblin (7849) and mon.goblin.short-sling (7859): one activation, a sling stone of 1d4 + 1 at 8", then Nimble to Cover', () => {
    const t = field(['A......G', '', '.......c'], { G: GOBLIN });
    expect(t.u('G')).toMatchObject({ hp: 6, sz: 0, lvl: 1 });
    t.dice([4, 3, 'Short Sling']).start('G');
    expect(t.u('A').hp).toBe(36);
    expect(at(t, 'G')).toEqual([7, 1]);
  });
  it('mon.goblin.jagged-blade (7858): 1d4 slashing in melee', () => {
    expect(field(['AG'], { G: GOBLIN }).dice([4, 3, 'Jagged Blade']).start('G').u('A').hp).toBe(37);
  });
  it('mon.goblin.small (7862): Size S', () => { expect(field(['G'], { G: GOBLIN }).u('G').sz).toBe(0); });
  it('mon.goblin.nimble (7863): after an attack a Shift of 1" toward Cover, which provokes nothing', () => {
    const t = field(['AG...c'], { G: GOBLIN }).start('G');
    expect(at(t, 'G')).toEqual([2, 0]);
    expect(t.last.filter((e) => e.t === 'attack' && e.reflex)).toEqual([]);
  });
  it('mon.goblin.darkvision (7864): sees 9" in Darkness, and not 10"', () => {
    const go = (row: string): number => attacks(field([row], { G: GOBLIN }, {}, { dark: true }).free().start('G')).length;
    expect([go('A.......G'), go('A' + '.'.repeat(20) + 'G')]).toEqual([1, 0]);
  });
});

describe('Beastman', () => {
  it('mon.beastman (7866) and mon.beastman.claws (7875): not Engaged, one activation with one Claws attack of 1d6', () => {
    const t = field(['A...W'], { W: BEAST });
    expect(t.u('W')).toMatchObject({ hp: 6, sz: 1, lvl: 1 });
    t.dice([6, 4, 'Claws']).start('W');
    expect([t.u('A').hp, at(t, 'W'), t.left]).toEqual([36, [1, 0], 0]);
  });
  it('mon.beastman.ravage (7878): begins Engaged: two Claws at the nearest Engaged enemy, not the weakest, and no more', () => {
    const t = field(['AW', '..B'], { W: BEAST }, { B: { hp: 10 } });
    t.set((s) => { s.units[t.id('B')].sq = s.map.w + 0; });
    t.dice([6, 3, 'Claws'], [6, 4, 'Claws']).start('W');
    expect([t.u('A').hp, t.u('B').hp, attacks(t).length, at(t, 'W'), t.left]).toEqual([33, 10, 2, [1, 0], 0]);
  });
  it('mon.beastman.ravage (7878): the second claw stays on the same enemy when the first one drops them', () => {
    const t = field(['AW', '..B'], { W: BEAST }, { A: { hp: 1 } });
    t.set((s) => { s.units[t.id('B')].sq = s.map.w; }).free().start('W');
    // The second claw finds them downed by the first and marks a second Wound, though B stands beside the beastman.
    expect([t.u('A').wounds, t.u('B').hp, attacks(t)]).toEqual([2, 40, [`Claws>${t.u('A').name}`, `Claws>${t.u('A').name}`]]);
  });
  it('mon.beastman.ravage (7878): a Knocked Out neighbour does not engage, so Ravage does not happen, and they attack once', () => {
    const t = field(['AW...B'], { W: BEAST }, { A: { hp: 0 } }).free().start('W');
    expect(attacks(t)).toHaveLength(1);
  });
});

describe('Bandit', () => {
  it('mon.bandit (7880) and mon.bandit.shortbow (7890): one activation with the bow, 1d6 + 2, and +2 against an Immobilized target', () => {
    const t = field(['A..........W'], { W: BANDIT });
    expect(t.u('W')).toMatchObject({ hp: 16, av: 1, lvl: 2 });
    t.dice([6, 4, 'Shortbow']).start('W');
    expect([t.u('A').hp, at(t, 'W')]).toEqual([34, [11, 0]]);
    const held = field(['A..........W'], { W: BANDIT }, { A: { cond: { immobilized: true } } }).dice([6, 4, 'Shortbow']).start('W');
    expect(held.u('A').hp).toBe(32);
  });
  it('mon.bandit.shortsword (7889): 1d6 + 3 slashing', () => { expect(field(['AW'], { W: BANDIT }).dice([6, 2, 'Shortsword']).start('W').u('A').hp).toBe(35); });
  it('mon.bandit.dirty-fighting (7893): +2 against Prone, Stunned, or Immobilized, and against no other condition', () => {
    const by = (c?: CondName): number => 40 - field(['AW'], { W: BANDIT }, { A: c ? { cond: { [c]: true } } : {} }).dice(...Array.from({ length: c === 'prone' || c === 'stunned' ? 2 : 1 }, () => [6, 2, 'Shortsword'] as [number, number, string])).start('W').u('A').hp;
    expect([by(), by('prone'), by('stunned'), by('immobilized'), by('slowed')]).toEqual([5, 7, 7, 7, 5]);
  });
});

describe('Briarling', () => {
  it('mon.briarling (7914) and mon.briarling.thorn-claws (7923): one activation, 1d6 + 1 piercing, and Root Snag', () => {
    const t = field(['A...W'], { W: BRIAR });
    expect(t.u('W')).toMatchObject({ hp: 9, av: 1, lvl: 2 });
    t.dice([6, 3, 'Thorn Claws'], [20, 2]).start('W');
    expect([t.u('A').hp, has(t, 'A', 'slowed'), t.left]).toEqual([36, true, 0]);
  });
  it('mon.briarling.root-snag (7927): a passed STR Check or no damage, and nobody is Slowed', () => {
    expect(has(field(['AW'], { W: BRIAR }).dice([6, 3, 'Thorn Claws'], [20, 19]).start('W'), 'A', 'slowed')).toBe(false);
    const soak = field(['AW'], { W: BRIAR }, { A: { av: 30 } }).dice([6, 3, 'Thorn Claws']).start('W');
    expect([has(soak, 'A', 'slowed'), soak.left]).toEqual([false, 0]);
  });
  it('mon.briarling.plant (7926): Immune to Poisoned and Bleeding, and to nothing else', () => {
    const t = field(['W'], { W: BRIAR });
    for (const c of ['poisoned', 'bleeding', 'slowed'] as CondName[]) add(t, 'W', c);
    expect([has(t, 'W', 'poisoned'), has(t, 'W', 'bleeding'), has(t, 'W', 'slowed')]).toEqual([false, false, true]);
  });
  it('mon.briarling.thorn-burst (7928): a Hidden neighbour is a combatant too', () => {
    const t = field(['AW'], { W: BRIAR }, { A: { hidden: true } }).free(); harm(t, 'W', 30);
    expect(t.u('A').hp).toBeLessThan(40);
  });
  it('mon.briarling.thorn-burst (7928): at 0 HP each adjacent combatant, friend or foe, suffers 1d4 piercing, and nobody farther', () => {
    const t = field(['AWX.B', '.C...'], { W: BRIAR, X: GOBLIN });
    t.free(); harm(t, 'W', 30);
    expect(t.u('A').hp).toBeLessThan(40);
    expect(t.u('C').hp).toBeLessThan(40);
    expect(t.u('X').hp).toBeLessThan(6);
    expect(t.u('B').hp).toBe(40);
    expect(40 - t.u('A').hp).toBeLessThanOrEqual(4);
    const live = field(['AW'], { W: BRIAR }); harm(live, 'W', 3);
    expect(live.u('A').hp).toBe(40);
  });
});

describe('Dire Wolf', () => {
  it('mon.dire-wolf (7930), mon.dire-wolf.pounce (7946), and mon.dire-wolf.bite (7939): a straight run of 6", Advantage, one STR Check for Pounce, and none for Takedown', () => {
    const t = field(['A......W'], { W: WOLF });
    expect(t.u('W')).toMatchObject({ hp: 15, av: 1, lvl: 2 });
    t.dice([8, 2, 'Bite'], [8, 5, 'Bite'], [20, 19]).start('W');
    expect([t.u('A').hp, has(t, 'A', 'prone'), at(t, 'W'), t.left]).toEqual([33, false, [1, 0], 0]);
  });
  it('mon.dire-wolf.takedown (7944, R-166): 4" of movement that is no straight run: a STR Check or Prone, and no Pounce', () => {
    const t = field(['W..', 'ii.', 'ii.', 'A..'], { W: WOLF }).dice([8, 5, 'Bite'], [20, 2]).start('W');
    expect([t.u('A').hp, has(t, 'A', 'prone'), t.left]).toEqual([33, true, 0]);
    expect(has(field(['W..', 'ii.', 'ii.', 'A..'], { W: WOLF }).dice([8, 5, 'Bite'], [20, 19]).start('W'), 'A', 'prone')).toBe(false);
  });
  it('mon.dire-wolf.takedown (7944): 3" is not enough, and no damage means no Check', () => {
    const short = field(['A...W'], { W: WOLF }).dice([8, 5, 'Bite']).start('W');
    expect([short.u('A').hp, short.left]).toEqual([33, 0]);
    const soak = field(['W..', 'ii.', 'ii.', 'A..'], { W: WOLF }, { A: { av: 30 } }).dice([8, 5, 'Bite']).start('W');
    expect([attacks(soak).length, soak.left]).toEqual([1, 0]);
  });
  it('mon.dire-wolf.beast (7942): tagged as a Beast', () => { expect(D.profile(WOLF).tags).toContain('beast'); });
  it('mon.dire-wolf.pack-tactics (7943): Advantage with another ally beside the target, and not without one', () => {
    const n = (rows: string[]): number => { const t = field(rows, { W: WOLF, X: GOBLIN }).free().start('W'); return (t.last.find((e) => e.t === 'damage.roll')!.dice as unknown[]).length; };
    expect([n(['WAX']), n(['WA.X'])]).toEqual([2, 1]);
  });
  it('mon.dire-wolf.keen-senses (7945): nobody within 9" is Hidden from it, and at 10" they are', () => {
    const hid = (row: string): boolean => { const t = field([row], { W: WOLF }, { A: { hidden: true } }); t.run(() => {}); return t.u('A').cond.some((c) => c.c === 'hidden') || !!(t.u('A') as { hidden?: boolean }).hidden; };
    expect([hid('A........W'), hid('A.........W')]).toEqual([false, true]);
  });
});

describe('Orc', () => {
  const W2 = 'A..W......B';
  it('mon.orc (7948), mon.orc.bloodlust (7957), and mon.orc.charge (7964): the weakest is chosen over the nearer, a straight 6", 1d8 + 2 and 1d6 more', () => {
    const t = field([W2], { W: ORC }, { B: { hp: 10 } });
    expect(t.u('W')).toMatchObject({ hp: 21, av: 1, lvl: 3 });
    t.dice([8, 3, 'Battleaxe'], [6, 4]).start('W');
    expect([t.u('A').hp, t.u('B').hp, at(t, 'W'), t.left]).toEqual([40, 1, [9, 0], 0]);
  });
  it('mon.orc.bloodlust (7957): an enemy with no legal route is passed over for one who has one, and with none at all the step is invalid', () => {
    // B (10 HP) is shut in by goblins, who are the orc's allies. C stands next to them.
    const t = field(['...W...CXBY', '........ZEF'], { W: ORC, X: GOBLIN, Y: GOBLIN, Z: GOBLIN, E: GOBLIN, F: GOBLIN }, { B: { hp: 10 } }).free().start('W');
    expect([t.u('B').hp, attacks(t)]).toEqual([10, [`Battleaxe>${t.u('C').name}`]]);
    const none = field(['...W....XBY', '........ZEF'], { W: ORC, X: GOBLIN, Y: GOBLIN, Z: GOBLIN, E: GOBLIN, F: GOBLIN }, { B: { hp: 10 } }).free().start('W');
    const said = none.last.filter((e) => e.t === 'ai').map((e) => explain(none.s, e as never)).join(' ');
    expect(said).not.toMatch(/AI Step 1, Bloodlust\./);
    expect([none.u('B').hp, attacks(none)]).toEqual([10, []]);
  });
  it('mon.orc.bloodlust (7957): then their activation ends, after one attack', () => {
    const t = field(['AWB'], { W: ORC }, { B: { hp: 10 } }).dice([8, 3, 'Battleaxe']).start('W');
    expect([t.u('A').hp, t.u('B').hp, t.left]).toEqual([40, 5, 0]);
  });
  it('mon.orc.battleaxe (7960): 1d8 + 2 slashing', () => { expect(field(['AW'], { W: ORC }).dice([8, 6, 'Battleaxe']).start('W').u('A').hp).toBe(32); });
  it('mon.orc.shield-wall (7963): +1 AV beside another allied Orc, and not beside anybody else or 2" from one', () => {
    const lost = (rows: string[], x: string): number => { const t = field(rows, { W: ORC, X: x }); harm(t, 'W', 9); return 21 - t.u('W').hp; };
    expect([lost(['WX'], ORC), lost(['WX'], GOBLIN), lost(['W.X'], ORC)]).toEqual([7, 8, 8]);
  });
  it('mon.orc.savage-critical (7965): a natural 8 explodes and adds one more d8', () => {
    const t = field(['AW'], { W: ORC }).dice([8, 8, 'Battleaxe'], [8, 3, 'exploding'], [8, 5, 'Savage']).start('W');
    expect([t.u('A').hp, t.left]).toEqual([40 - (8 + 3 + 5 + 2), 0]);
  });
  it('mon.orc.darkvision (7966): 9" in Darkness', () => {
    expect(attacks(field(['A....W'], { W: ORC }, {}, { dark: true }).free().start('W'))).toHaveLength(1);
  });
});

describe('Bugbear', () => {
  it('mon.bugbear (7968) and mon.bugbear.ambusher (7978): one activation from Hidden: into Reach, a Morningstar for 1d10 + 2 and 1d8 more', () => {
    const t = field(['A...W'], { W: { m: BUG, hidden: true } });
    expect(t.u('W')).toMatchObject({ hp: 21, av: 1, lvl: 3 });
    t.dice([10, 4, 'Morningstar'], [8, 5, 'Morningstar']).start('W');
    expect([t.u('A').hp, at(t, 'W'), t.left]).toEqual([40 - (4 + 2 + 5), [2, 0], 0]);
  });
  it('mon.bugbear.lurk (7977): behind Cover they Hide, and then continue with the standard script, not with Ambusher', () => {
    const t = field(['A....Wc'], { W: BUG });
    t.set((s) => { s.units[t.id('W')].sq = 6; });
    t.dice([10, 4, 'Morningstar']).start('W');
    expect(t.last.some((e) => e.t === 'cond' && e.c === 'hidden')).toBe(true);
    expect([attacks(t).length, t.u('A').hp, t.left]).toEqual([1, 34, 0]);
  });
  it('mon.bugbear.lurk (7977): in the open they cannot Hide', () => {
    const t = field(['A...W'], { W: BUG }).dice([10, 4, 'Morningstar']).start('W');
    expect(t.last.some((e) => e.t === 'cond' && e.c === 'hidden')).toBe(false);
    expect([t.u('A').hp, t.left]).toEqual([34, 0]);
  });
  it('mon.bugbear.ambusher (7978): only while Hidden, at the nearest visible enemy, and then their activation ends', () => {
    const t = field(['A...W..B'], { W: { m: BUG, hidden: true } }).free().start('W');
    expect(attacks(t)).toEqual([`Morningstar>${t.u('B').name}`]);
    const said = field(['A...W'], { W: BUG }).free().start('W');
    expect(said.last.filter((e) => e.t === 'ai').map((e) => explain(said.s, e as never)).join(' ')).not.toMatch(/AI Step 2, Ambusher\./);
  });
  it('mon.bugbear.morningstar (7981): 1d10 + 2 piercing', () => { expect(field(['AW'], { W: BUG }).dice([10, 7, 'Morningstar']).start('W').u('A').hp).toBe(31); });
  it('mon.bugbear.long-limbed (7984): from 2" they attack where they stand: a Reach attack needs no Engagement (RC532 7757, 7783)', () => {
    const t = field(['A.W'], { W: BUG }).dice([10, 7, 'Morningstar']).start('W');
    expect([t.u('A').hp, at(t, 'W')]).toEqual([31, [2, 0]]);
  });
  it('mon.bugbear.keen-senses (7985): nobody within 9" is Hidden from them', () => {
    const t = field(['A....W'], { W: BUG }, { A: { hidden: true } }).free().start('W');
    expect(attacks(t)).toHaveLength(1);
  });
});
