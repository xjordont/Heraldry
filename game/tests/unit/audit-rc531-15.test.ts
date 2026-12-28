// RC531 audit, job 15: the seven lines that RC530 and RC531 added as entries of their own. Every expected result is worked out from the RC531 text.
import { beforeAll, describe, expect, it } from 'vitest';
import { attacksOf } from '../../src/engine/unit.ts';
import { addCond } from '../../src/engine/unit.ts';
import { ready, table, type Table, type Who } from '../kit.ts';

beforeAll(async () => { await ready('universal-1', 'universal-2', 'monsters-basic', 'weapons', 'divine-2', 'druidic-2', 'scn-greenmark-1', 'scn-greenmark-2', 'scn-mire-1', 'scn-mire-2'); });
const plain: Who = { plain: [3, 3, 0, 0], ap: 9, hp: 60, luck: 0 };
const foe = (x: Partial<Who> = {}): Who => ({ plain: [0, 0, 0, 0], side: 1, hp: 60, luck: 0, ...x });
const kinds = (id: string): string[] => {
  const t = table({ rows: ['MMM...A', 'MMM....', 'MMM....'], who: { M: { m: id }, A: plain } } as never);
  return t.u('M').tags.filter((x) => ['beast', 'plant', 'undead', 'fey', 'construct', 'fiend', 'ooze'].includes(x));
};

describe('creature types that RC530 states', () => {
  for (const [id, line] of [['great-forest-boar', 12161], ['broodmother-spider', 12377], ['great-swamp-serpent', 14772], ['giant-leech-swarm', 14399]] as const)
    it(`mon.${id}.beast (${line}): a Beast, and nothing else`, () => {
      const side = id === 'giant-leech-swarm' ? ['M.....A'] : ['MM....A', 'MM.....'];
      const t = table({ rows: side, who: { M: { m: `mon.${id}` }, A: plain } } as never);
      expect(t.u('M').tags.filter((x) => ['beast', 'plant', 'undead', 'fey', 'construct', 'fiend', 'ooze'].includes(x))).toEqual(['beast']);
    });
  it('mon.old-growth-treant.plant (12532): a Plant, which is Immune to Poisoned and Bleeding, and to no other condition', () => {
    expect(kinds('mon.old-growth-treant')).toEqual(['plant']);
    const t = table({ rows: ['MMM...A', 'MMM....', 'MMM....'], who: { M: { m: 'mon.old-growth-treant' }, A: plain } } as never).start('A');
    t.run((g) => { for (const c of ['poisoned', 'bleeding', 'burning'] as const) addCond(g, g.s.units[t.id('M')], c, {}); });
    expect(t.u('M').cond.map((c) => c.c)).toEqual(['burning']);
  });
});

describe('walls (730)', () => {
  const caster = (p: string): Who => ({ plain: [0, 0, 0, 3], ap: 9, nrg: 30, luck: 0, rec: { powers: [p] } });
  for (const p of ['pow.divine.luminous-wall', 'pow.druidic.wall-of-vines'])
    it(`rule.2-7-3.walls (730): ${p} goes only where no combatant stands, friend or enemy`, () => {
      const rows = ['..........', '..........', 'A..B..C...', '..........', '..........', '..........'];
      const t = table({ rows, who: { A: caster(p), B: foe(), C: plain } } as never).start('A');
      const at = (x: number): string | null => t.no(`power:${p}`, { at: [x, 0], dir: t.sq(x, 1) } as never);
      expect([at(3) !== null, at(6) !== null, at(4)]).toEqual([true, true, null]);
    });
});

describe('ranged weapons (3757)', () => {
  const beside = (w: string): Table => table({ rows: ['AB'], who: { A: { ...plain, plain: [6, 6, 0, 0], rec: { items: [{ e: w, q: 1 }] } }, B: foe() } } as never).start('A');
  it('rule.7-9 (3757): Throwing Knives and Javelins may also strike in melee, and a net and a lasso may too', () => {
    for (const w of ['wpn.throwing-knives', 'wpn.javelin']) expect(beside(w).no('attack:0', 'B'), w).toBeNull();
    for (const w of ['wpn.net', 'wpn.lasso']) expect(beside(w).no('attack:0', 'B'), w).toBeNull();
    const t = beside('wpn.javelin').dice([6, 4]).act('attack:0', 'B');
    // 1d6 = 4, and STR 6.
    expect([60 - t.u('B').hp, t.left]).toEqual([10, 0]);
  });
  it('rule.7-9 (3757): of this table, only a weapon without Ranged has a melee attack', () => {
    const ways = (w: string): string[] => { const x = beside(w); return [...new Set(attacksOf(x.s, x.u('A')).filter((y) => y.w === 0 && !y.nat).map((y) => y.how))].sort(); };
    for (const w of ['wpn.sling', 'wpn.shortbow', 'wpn.longbow', 'wpn.heavy-crossbow', 'wpn.repeating-crossbow', 'wpn.blowgun']) expect(ways(w), w).toEqual(['ranged']);
    for (const w of ['wpn.throwing-knives', 'wpn.javelin', 'wpn.net', 'wpn.lasso']) expect(ways(w), w).toEqual(['melee', 'thrown']);
  });
});
