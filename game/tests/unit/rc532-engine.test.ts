// RC532: what the owner's review of 29 December 2026 changed in the engine. Line numbers are those of Heraldry_RC532.md.
import { beforeAll, describe, expect, it } from 'vitest';
import { C, ready, table, type Table, type Who } from '../kit.ts';
import type { Op, RuleSpec } from '../../src/engine/types.ts';
import { addCond } from '../../src/engine/unit.ts';
import { moved, touch } from '../../src/engine/query.ts';
import { terrKeyOf } from '../../src/engine/geom.ts';
import { brighten, view } from '../../src/engine/space.ts';

beforeAll(async () => { await ready('druidic-1', 'monsters-6', 'monsters-basic', 'items-3', 'universal-1'); });

const ID = 'fx.rc532-engine.', P = 'pow.druidic.';
const rule = (name: string, spec: RuleSpec): string => { if (!C.rules.has(ID + name)) C.addRule(ID + name, ID + name, { name, ...spec }); return ID + name; };
const FULL = (): string => rule('full', { mods: [{ q: 'nrgMax', v: 20 }] });
/** SPI 2, 9 AP, 9 NRG. A 15 passes a Casting Check. */
const mage = (p: string[], x: Partial<Who> = {}): Who => ({ plain: [0, 0, 0, 2], ap: 9, nrg: 9, lvl: 3, hp: 40, luck: 0, ...x, rules: [FULL(), ...(x.rules ?? [])], rec: { powers: p.map((i) => P + i), ...x.rec } } as Who);
const foe = (x: Partial<Who> = {}): Who => ({ plain: [0, 0, 0, 0], side: 1, hp: 60, ap: 0, luck: 0, ...x } as Who);
const act = (name: string, ...ops: Op[]): string => rule(name, { acts: [{ id: 'go', name, cost: {}, target: [{ t: 'unit', who: 'any', range: 24 }], do: ops }] } as RuleSpec);
const use = (t: Table, r: string, at: string): Table => t.act(`ability:${r}#act.go`, at);
const put = (rows: string[], who: Record<string, Who>, x = {}): Table => table({ rows, who, ...x });
const lost = (t: Table, w: string): number => t.u(w).hpMax - t.u(w).hp;
const has = (t: Table, w: string, c: string): boolean => t.u(w).cond.some((x) => x.c === c);
const PASS: [number, number] = [20, 15];

describe('shared damage rolls', () => {
  it('768: a flat bonus is added only to the damage of the targets it applies to', () => {
    const hate = rule('hate', { mods: [{ q: 'dmg', v: 3, if: 'atk.power && tgt.prone' }] });
    const t = put(['A.....', '...BC.', '......', '......'], { A: mage(['seedbomb'], { rules: [hate] }), B: foe({ cond: { prone: true } }), C: foe() }).start('A');
    t.dice(PASS, [8, 4]).act(`power:${P}seedbomb`, { at: [3, 1] } as never);
    expect([lost(t, 'B'), lost(t, 'C'), t.left]).toEqual([4 + 2 + 3, 4 + 2, 0]);
  });
  it('768: one that applies to every target is in the roll', () => {
    const zeal = rule('zeal', { mods: [{ q: 'dmg', v: 3, if: 'atk.power' }] });
    const t = put(['A.....', '...BC.', '......', '......'], { A: mage(['seedbomb'], { rules: [zeal] }), B: foe(), C: foe() }).start('A');
    t.dice(PASS, [8, 4]).act(`power:${P}seedbomb`, { at: [3, 1] } as never);
    expect([lost(t, 'B'), lost(t, 'C')]).toEqual([9, 9]);
  });
});

describe('falling in the middle of an action (5.8, step 1)', () => {
  it('"An attack or Power already being resolved still finishes": the second target of the area suffers it too, and then the activation is over', () => {
    const thorns = rule('thorns', { on: [{ at: 'damaged', do: [{ op: 'damage', to: 'by', roll: '99', type: 'fire' }] }] });
    const t = put(['A.....', '...BC.', '......', '......'], { A: mage(['seedbomb']), B: foe({ rules: [thorns] }), C: foe() }).start('A').dice(PASS, [8, 4]);
    t.dice([20, 10]).act(`power:${P}seedbomb`, { at: [3, 1] } as never);
    expect(t.u('A').hp).toBeLessThanOrEqual(1);
    expect(lost(t, 'B')).toBeGreaterThan(0);
    expect(lost(t, 'C')).toBe(lost(t, 'B'));
    expect(t.u('A').acting).toBeFalsy();
  });
});

describe('moves within (1505)', () => {
  const shove = (d: number): string => act(`shove${d}`, { op: 'push', to: 't0', d } as Op);
  it('forced movement that takes an enemy farther through 12" sets off Nature\'s Grasp', () => {
    const t = put(['...CB.........', '', '', 'A.............'], { A: mage(['natures-grasp']), B: foe(), C: mage([], { rules: [shove(2)] }) }).start('C').say('natures-grasp');
    t.dice(PASS, [4, 3]);
    use(t, shove(2), 'B');
    expect([lost(t, 'B'), t.u('B').sq, t.left]).toEqual([5, t.sq(6, 0), 0]);
  });
  it('"Teleportation does not count"', () => {
    const jump = act('jump', { op: 'teleport', who: 't0', d: 2 } as Op);
    const t = put(['...CB.........', '', '', 'A.............'], { A: mage(['natures-grasp']), B: foe(), C: mage([], { rules: [jump] }) }).start('C').say('natures-grasp').free();
    use(t, jump, 'B');
    expect(lost(t, 'B')).toBe(0);
  });
  it('"Only a combatant\'s own Move or Shift counts for waking Monsters": one Pushed to within 6" without LOS wakes nobody', () => {
    const t = put(['CA.......#W', '.........#.', '.........#.'], { C: mage([], { rules: [shove(2)] }), A: mage([]), W: { m: 'mon.undead-sentinel' } as never }).set((s) => { s.groups[0].awake = false; }).start('C');
    use(t, shove(2), 'A');
    expect([t.u('A').sq, t.s.groups[0].awake]).toEqual([t.sq(3, 0), false]);
    expect(t.end().start('A').move(4, 0).s.groups[0].awake).toBe(true);
  });
});

describe('conjured Darkness that blocks LOS (8951)', () => {
  const field = (lamp = false): Table => put(['A..........E'], { A: mage([]), E: { m: 'mon.deep-elf-warrior' } as never }).run((g) => {
    g.s.zones.push({ id: 900, name: 'Veil', own: -1, cells: [2, 3, 4], dark: 'magical', v: { noLos: 5 }, until: { k: 'adventure' } } as never); g.s.terrKey = terrKeyOf(g.s); touch(g.s); moved(g.s);
    if (lamp) { g.s.zones.push({ id: 901, name: 'Lamp', own: -1, cells: [2, 3], light: true, until: { k: 'adventure' } } as never); touch(g.s); moved(g.s); }
  });
  it('a Light Source ends it only where it removes the Darkness', () => {
    const t = field(true).run((g) => { brighten(g.s); });
    expect(t.s.zones.find((z) => z.id === 900)!.cells).toEqual([4]);
  });
  it('a Hero sees nothing through it', () => {
    const t = field();
    expect(view(t.s, t.u('A'), t.u('E'), 999, true).ok).toBe(false);
  });
});

describe('Total Miss (1602)', () => {
  it('uses up an effect on the next attack, and leaves one that waits for a damage instance', () => {
    const next = rule('next', { mods: [{ q: 'dmg', v: 4, once: 'next', if: 'atk.attack' }] }), inst = rule('inst', { mods: [{ q: 'dmg', v: 4, once: 'next', inst: true, if: 'atk.attack' }] });
    const go = (r: string): number => {
      const give = act(`give-${r.slice(ID.length)}`, { op: 'grant', to: 'self', until: 'adventure', rule: { name: 'Charged', mods: C.rules.get(r)!.spec.mods } } as Op);
      const t = put(['AB'], { A: { ...foe({ side: 0, ap: 9, rules: [give] }), rec: { items: [{ e: 'wpn.longsword', q: 1, slot: 'main' }] } } as Who, B: foe() }).start('A');
      use(t, give, 'B').dice([8, 1]).act('attack:0', 'B');
      expect(lost(t, 'B')).toBe(0);
      t.dice([8, 5], [8, 5]).act('attack:0', 'B');
      return lost(t, 'B');
    };
    expect([go(next), go(inst)]).toEqual([5, 9]);
  });
});

describe('Knocked Out (2001)', () => {
  it('a worn item restores its HP at the end of the round, and its other triggers do nothing', () => {
    const cloak = put(['A......B'], { A: mage([], { hp: 0, rec: { items: [{ e: 'itm.cloak-of-divine-life', q: 1, slot: 'back' }] } } as never), B: foe() }).run((g) => { addCond(g, g.s.units[0], 'knockedOut', {}); });
    cloak.round();
    expect([cloak.u('A').hp, has(cloak, 'A', 'knockedOut')]).toEqual([2, false]);
  });
});
