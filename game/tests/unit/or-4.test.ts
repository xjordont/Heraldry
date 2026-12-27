// The owner's settled rulings on Powers (chapter 8) and Monsters (chapter 9), docs/owner/open-rulings.md, section 7.
import { beforeAll, describe, expect, it } from 'vitest';
import { ctx, openSrc } from '../../src/engine/flow.ts';
import { cellsOf, grid, los } from '../../src/engine/geom.ts';
import { addCond, isEnemy, isFoe } from '../../src/engine/unit.ts';
import { ready, table, type Table, type TableOpts, type Who } from '../kit.ts';

beforeAll(async () => { await ready('divine-2', 'poison-2', 'monsters-1', 'monsters-7', 'monsters-9', 'monsters-15', 'monsters-3', 'monsters-basic', 'universal-1', 'universal-2'); });

const MIND = 'mon.thought-eater', WOLF = 'mon.werewolf', GEL = 'mon.gelid-fiend', FALLEN = 'mon.fallen-paladin', VOID = 'mon.the-ancient-void-dragon', GARG = 'mon.gargoyle';
const hero = (x: Partial<Who> = {}): Who => ({ plain: [0, 0, 0, 0], hp: 60, ...x });
const field = (rows: string[], m: Record<string, string | Who>, h: Record<string, Partial<Who>> = {}, o: Partial<TableOpts> = {}): Table => {
  const who: Record<string, Who> = {};
  for (const ch of new Set(rows.join('').replace(/[^A-Z]/g, ''))) { const k = m[ch]; who[ch] = k === undefined ? hero(h[ch]) : typeof k === 'string' ? { m: k } : k; }
  return table({ rows, who, ...o });
};
const at = (t: Table, who: string): [number, number] => { const u = t.u(who); return [u.sq % t.s.map.w, Math.floor(u.sq / t.s.map.w)]; };
const attacks = (t: Table): string[] => t.last.filter((e) => e.t === 'attack' && !e.reflex).map((e) => `${e.name}>${(e.tg as number[]).map((x) => t.u(x).name).join()}`);
const MACE = { rec: { items: [{ e: 'wpn.mace', q: 1 }] } } as Partial<Who>;

describe('R-185: Dominate (8977)', () => {
  const thrall = (ap: number, row = 'T....A...B'): Table => field([row, '..........'], { T: MIND }, { A: { ...MACE, ap } }).dice([6, 1, 'AI Step 1'], [20, 2, 'SPI']).start('T').free().start('A');
  it('the Move and the attack cost 1 AP each, and any other AP stays', () => {
    const t = thrall(3);
    expect([at(t, 'A'), attacks(t).length, t.u('A').ap, t.ask?.title]).toEqual([[8, 0], 1, 1, 'idle']);
  });
  it('with 1 AP they move and do not attack', () => {
    const t = thrall(1);
    expect([at(t, 'A'), attacks(t).length, t.u('A').ap]).toEqual([[8, 0], 0, 0]);
  });
  it('beside their ally already, only the attack is paid for', () => {
    const t = thrall(3, 'T....AB...');
    expect([at(t, 'A'), attacks(t).length, t.u('A').ap]).toEqual([[5, 0], 1, 2]);
  });
});

describe('R-33: Wall of Ice (9316)', () => {
  it('separates an enemy only when it blocks every sight line that was clear', () => {
    let n = 0;
    for (let seed = 1; seed < 60; seed++) {
      const t = field(['', '', '', '.WW.....A', '.WW', '', '', ''], { W: GEL }, {}, { seed }).start('W'), w = t.s.map.w;
      if (!t.s.zones.some((x) => x.name === 'Wall of Ice')) continue;
      n++;
      expect(cellsOf(w, t.u('W').sq, 2).some((q) => los(grid(t.s), q, 1, 0, t.u('A').sq, 1, 0).ok)).toBe(false);
    }
    expect(n).toBeGreaterThan(0);
  });
});

describe('R-319: "moves their full Speed toward" (7681)', () => {
  it('Run Down (8172) is valid only when the attack can then be made', () => {
    const go = (row: string): Table => field([row], { W: WOLF }, { A: { ap: 0 }, B: { cond: { bleeding: true } } }).start('W');
    expect(at(go('AW..........B'), 'W')).toEqual([1, 0]);
    expect(at(go('AW....B......'), 'W')).toEqual([5, 0]);
  });
  it("Oathbreaker's Charge (9233) is not used against an enemy who is too far to attack", () => {
    const skipped = (row: string): boolean => JSON.stringify(field([row], { W: FALLEN }).start('W').last.filter((e) => e.t === 'ai')).includes('"skip":[{"id":"mon.fallen-paladin.oathbreakers-charge"');
    expect([skipped('W....A..................'), skipped('W.............A.........')]).toEqual([false, true]);
  });
});

describe('R-179: Unyielding Will (10203)', () => {
  it('a condition to which the Boss is Immune is the first one all the same', () => {
    const t = field(['WWW.A', 'WWW..', 'WWW..'], { W: VOID });
    const hex = (c: 'frightened' | 'slowed'): Table => t.run((g) => { const src = openSrc(g, { k: 'ability', by: t.id('A'), ent: 'test', name: 'Hex', harmful: true, tg: [t.id('W')], aff: [t.id('W')] }); addCond(g, g.s.units[t.id('W')], c, { by: t.id('A'), src }); });
    hex('frightened'); hex('slowed');
    expect(t.u('W').cond.map((c) => c.c)).toEqual(['slowed']);
  });
});

describe('R-171: Still Form (7764)', () => {
  it('scenery is no enemy, may be attacked, and becomes an enemy when it wakes', () => {
    const t = field(['AO'], { O: { m: GARG, asleep: true } }, { A: { rec: { items: [{ e: 'wpn.mace', q: 1, slot: 'main' }] } } as Partial<Who> });
    expect([isEnemy(t.s, t.u('A'), t.u('O')), isEnemy(t.s, t.u('O'), t.u('A')), isFoe(t.s, t.u('A'), t.u('O'))]).toEqual([false, false, true]);
    t.start('A');
    expect(t.no('attack:0', 'O')).toBeNull();
    t.end();
    expect([t.s.groups[0].awake, isEnemy(t.s, t.u('A'), t.u('O'))]).toEqual([true, true]);
  });
});

describe('R-313: loud effects and Explosions (7626)', () => {
  const noise = (tag: 'sound' | 'explosion', far: number): boolean => {
    const t = field([`A${'.'.repeat(far - 1)}B..W`], { W: { m: 'mon.goblin', asleep: true } });
    t.run((g) => { g.push('srcEnd', { sid: openSrc(g, { k: 'ability', by: t.id('A'), ent: 'test', name: 'Noise', harmful: false, damaging: false, tg: [t.id('B')], aff: [t.id('B')], v: { tags: [tag] } }).id }); });
    return t.s.groups[0].awake;
  };
  it('a loud effect is measured from whoever produces it, and an Explosion from its area', () => {
    expect([noise('sound', 2), noise('sound', 12), noise('explosion', 12)]).toEqual([true, false, true]);
  });
});

describe('R-168 and R-103: Wallcrawler (7776, 7844) and Leviathan Ink (4394)', () => {
  // A cliff of 9", and a Giant Tarantula with a Speed of 6".
  const cliff = (): Table => field(['.W33', '..33', '..33', '...A'], { W: 'mon.giant-tarantula' }, { A: { ap: 0 } }).set((s) => { const u = s.units.find((x) => x.name === 'A')!; s.map = { ...s.map, elev: s.map.elev.map((z) => z * 3) }; u.sq = 3; u.z = 9; }).start('W');
  it('ends their movement on the wall, cannot be Prone there, and goes on from there', () => {
    const t = cliff(), z = t.u('W').z;
    expect([at(t, 'W'), z]).toEqual([[1, 0], 6]);
    t.run((g) => { addCond(g, g.s.units[t.id('W')], 'prone', { by: t.id('A') }); });
    expect(t.u('W').cond).toEqual([]);
    t.end().round().start('W');
    expect([t.u('W').z, attacks(t).length > 0]).toEqual([9, true]);
  });
  it('falls from the wall and is Prone when the Ink takes hold', () => {
    const t = cliff(), was = t.u('W').hp;
    t.run((g) => { g.push('x:poison2.unhand', { c: ctx({ self: t.id('A'), tgt: t.id('W') }) }); });
    expect([t.u('W').z, t.u('W').cond.some((c) => c.c === 'prone'), t.u('W').hp < was]).toEqual([0, true, true]);
  });
});

describe('R-198: teleporting someone else (1355)', () => {
  it('Holy Stride (6143): 8" from the ally, and within the 12" Range of its caster', () => {
    const t = field(['A.........B...................'], {}, { A: { ap: 9, nrg: 9, rec: { powers: ['pow.divine.holy-stride'] }, plain: [0, 0, 0, 2] } as Partial<Who> }).start('A').dice([20, 19]).act('power:pow.divine.holy-stride', 'B');
    const l = t.asked.at(-1)!.options.map((o) => o.sq!).filter((q) => q < t.s.map.w);
    expect([Math.min(...l), Math.max(...l)]).toEqual([2, 12]);
  });
});
