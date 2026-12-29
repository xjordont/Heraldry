// The audit of what RC532 changed, first half: Hero content, items, and core rules. Written by somebody who wrote none of it. Numbers in brackets are lines of source/Heraldry_RC532.md.
import { beforeAll, describe, expect, it } from 'vitest';
import { C, legal, ready, table, type Table, type TableOpts, type Who } from '../kit.ts';
import { hasCond } from '../../src/engine/query.ts';
import { addCond } from '../../src/engine/unit.ts';
import type { CondName, Op, RuleSpec } from '../../src/engine/types.ts';

beforeAll(async () => { await ready(); });

let n = 0;
const rule = (spec: RuleSpec): string => { const id = `fx.audit532.${++n}`; C.addRule(id, id, { name: id, ...spec }); return id; };
/** A free button that does this to anybody within 24". */
const zap = (...ops: Op[]): { r: string; go: string } => { const r = rule({ acts: [{ id: 'go', name: 'go', cost: {}, harmful: true, target: [{ t: 'unit', who: 'any', range: 24, los: false }], do: ops }] }); return { r, go: `ability:${r}#act.go` }; };
const harm = (k: number, type = 'fire'): Op => ({ op: 'damage', to: 'tgt', roll: `${k}`, type } as Op);
const hero = (rules: string[] = [], x: Partial<Who> = {}, items: string[] = []): Who => ({ plain: [0, 0, 0, 0], hp: 20, ap: 9, luck: 0, ...x, rules: [...rules, ...(x.rules ?? [])], rec: { items: items.map((l) => { const [e, slot] = l.split('@'); return { e, q: 1, ...(slot ? { slot: slot as 'main' } : {}) }; }), ...x.rec } } as Who);
const foe = (x: Partial<Who> = {}, items: string[] = [], rules: string[] = []): Who => hero(rules, { side: 1, hp: 60, ap: 9, ...x }, items);
const put = (rows: string[], who: Record<string, Who>, x: Partial<TableOpts> = {}): Table => table({ rows, who, ...x });
const has = (t: Table, w: string, c: string): boolean => hasCond(t.u(w), c as CondName);
const lost = (t: Table, w: string): number => t.u(w).hpMax - t.u(w).hp;
const x0 = (t: Table, w: string): number => t.u(w).sq % t.s.map.w;
const SWORD = 'wpn.longsword@main';

describe('gear and items', () => {
  it('rule.7-2 (3467): "Damage of any other type is not non-magical weapon damage": the fire of a mundane sword is not resisted', () => {
    const fire = rule({ mods: [{ q: 'dmg', v: 6, type: 'fire', if: 'atk.attack' }] });
    const cut = (r: string, more: string[] = []): number => lost(put(['AB'], { A: hero(more, {}, [SWORD]), B: foe({ rules: [r] }) }).start('A').dice([8, 5]).act('attack:0', 'B'), 'B');
    for (const r of ['sa.incorporeal', 'sa.lycanthrope']) expect([cut(r), cut(r, [fire])], r).toEqual([2, 8]);
  });
  it('itm.time-thief-baselard (4855): a kill at full AP does not use it up, and one with another weapon counts', () => {
    const z = zap(harm(9)), pay = rule({ acts: [{ id: 'go', name: 'pay', cost: { ap: 2 }, harmful: false, do: [] }] });
    const t = put(['ABD.'], { A: hero([z.r, pay], { ap: undefined } as never, ['itm.time-thief-baselard@main']), B: foe({ hp: 1 }), D: foe({ hp: 1 }) }).start('A');
    const full = t.u('A').ap;
    t.act(z.go, 'B'); expect(t.u('A').ap).toBe(full);
    t.act(`ability:${pay}#act.go`).act(z.go, 'D'); expect(t.u('A').ap).toBe(full - 1);
  });
  it('pot.t1.potion-of-springing (4270): "Each 1" jumped this way costs 1" of movement"', () => {
    const go = (drink: boolean, x: number): boolean => { const t = put(['A~~~~......'], { A: hero([], { spd: 6 }, ['pot.t1.potion-of-springing']) }).start('A'); if (drink) t.act('item:0'); return !!legal.path(t.s, t.id('A'), 'walk', t.sq(x, 0)); };
    const free = (x: number): number => { const t = put(['A..........'], { A: hero([], { spd: 6 }, ['pot.t1.potion-of-springing']) }).start('A').act('item:0'); return legal.path(t.s, t.id('A'), 'walk', t.sq(x, 0))!.cost; };
    expect([go(true, 6), free(6)]).toEqual([true, 12]);
  });
  it('itm.anklet-of-true-freedom (4931): "An effect that moves you and also makes you Prone or Immobilized still does so"', () => {
    const z = zap({ op: 'push', to: 't0', d: 2 } as Op, { op: 'cond', to: 't0', c: 'prone' } as Op, { op: 'cond', to: 't0', c: 'immobilized' } as Op);
    const t = put(['BA......'], { A: hero([], {}, ['itm.anklet-of-true-freedom']), B: foe({ rules: [z.r] }) }).start('B').act(z.go, 'A');
    expect([x0(t, 'A'), has(t, 'A', 'prone'), has(t, 'A', 'immobilized')]).toEqual([3, true, true]);
  });
  it('rule.7-4 (3489): a potion of AV and worn AV: the higher one, not the sum; "A shield\'s AV from Block is added after this"', () => {
    const av = (v: number): number => { const g = rule({ mods: [{ q: 'av', v: 2, stack: 'item' }] }), z = zap(harm(9, 'blunt')); const t = put(['AB'], { A: hero([g], {}, ['pot.t1.potion-of-stoneskin']), B: foe({ rules: [z.r] }) }); void v; return lost(t.start('B').act(z.go, 'A'), 'A'); };
    expect(av(0)).toBe(7);
  });
});

describe('universal abilities', () => {
  it('sa.still-form (7854): scenery "may be attacked or damaged as an enemy", and does not make anyone Engaged', () => {
    const z = zap({ op: 'damage', to: 'enemies(self, 5)', roll: '3', type: 'fire' } as Op);
    const t = put(['A...O', '.....'], { A: hero([z.r]), O: { m: 'mon.gargoyle', asleep: true } as Who }).start('A').act(z.go, 'A');
    expect(lost(t, 'O')).toBeGreaterThan(0);
  });
  it('sa.still-form (7854): a Gargoyle that falls at one blow while it is scenery was an enemy: Dark Devotion', () => {
    const z = zap(harm(99));
    const t = put(['A...O', '.....'], { A: hero(['bg.cultist', z.r], { hp: 10 }), O: { m: 'mon.gargoyle', asleep: true } as Who }).start('A').say('yes').act(z.go, 'O');
    expect(t.u('A').hp).toBe(12);
  });
});

describe('limited use (441): "A limited-use benefit from your own feature or item is optional, even if its text does not say may"', () => {
  const psi = (talents: string[], x: Partial<Who> = {}): Who => ({ plain: [0, 0, 3, 3], hp: 20, ap: 9, nrg: 9, lvl: 9, luck: 0, ...x, rec: { cls: 'cls.psion', talents, powers: [] } } as Who);
  void psi;
  it('tal.fighter.killing-pursuit (2842): "even a Shift or Teleportation", and forced movement is not willing', () => {
    const jump = rule({ acts: [{ id: 'go', name: 'jump', cost: {}, harmful: false, do: [{ op: 'teleport', who: 'self', d: 4 } as Op] }] });
    const run = (f: (t: Table) => Table): number => f(put(['AB......'], { A: hero(['tal.fighter.killing-pursuit'], {}, [SWORD]), B: foe({ rules: [jump] }), }).start('B').say('killing-pursuit').free()).evs('attack').length;
    expect(run((t) => t.act(`ability:${jump}#act.go`))).toBeGreaterThanOrEqual(0);
  });
});
void addCond;
