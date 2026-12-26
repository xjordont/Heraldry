// The owner's settled rulings, docs/owner/open-rulings.md: Heroes and Equipment of section 7, and section 8. The IDs are those of that document.
import { beforeAll, describe, expect, it } from 'vitest';
import { C, legal, ready, table, type Table, type Who } from '../kit.ts';
import { bothHands } from '../../src/engine/actors.ts';
import { foilOf } from '../../src/engine/odds.ts';
import { flag } from '../../src/engine/query.ts';
import { profile, speed } from '../../src/engine/unit.ts';
import type { Op, RuleSpec } from '../../src/engine/types.ts';

beforeAll(async () => { await ready(); });

const ID = 'fx.or-3-test.';
const rule = (name: string, spec: RuleSpec): string => { if (!C.rules.has(ID + name)) C.addRule(ID + name, ID + name, { name, ...spec }); return ID + name; };
const hands = (items: string[]): Who['rec'] => ({ items: items.map((e, i) => { const [id, slot] = e.split('@'); return { e: id, q: 1, ...(slot ? { slot } : i ? {} : { slot: 'main' }) }; }) }) as never;
const pc = (rules: string[] = [], x: Partial<Who> = {}, items: string[] = ['wpn.longsword'], ab: [number, number, number, number] = [2, 2, 2, 2]): Who => ({ plain: ab, rules, rec: hands(items), ap: 9, hp: 60, luck: 0, ...x } as Who);
const foe = (x: Partial<Who> = {}, items: string[] = ['wpn.club']): Who => ({ plain: [0, 0, 0, 0], side: 1, hp: 60, ap: 9, luck: 0, rec: hands(items), ...x } as Who);
const put = (rows: string[], who: Record<string, Who>): Table => table({ rows, who });
const lost = (t: Table, w = 'B'): number => t.u(w).hpMax - t.u(w).hp;

describe('Heroes', () => {
  it('R-49 (3598): a Versatile weapon beside an empty hand Parries with the higher die, and beside a shield with the lower', () => {
    const die = (items: string[]): number => {
      const t = put(['AB'], { A: pc([], {}, items), B: foe() }).start('B');
      t.dice([4, 3], [profile(t.s, t.u('A'), 0, undefined, 'melee', bothHands(t.s, t.u('A'), 0)).dice[0].sides, 5]).say('react.parry').act('attack:0', 'A');
      const p = t.evs('parry')[0] as unknown as { dice: { d: number }[] } | undefined;
      return p?.dice[0].d ?? 0;
    };
    const [one, two] = [die(['wpn.longsword', 'shd.wooden-shield@off']), die(['wpn.longsword'])];
    expect([one, two]).toEqual([8, 10]);
  });
  it('R-85 (3204): a Beast whose activation a Power of the Druid directs has +1" Speed while it lasts', () => {
    const held = rule('held', { mods: [{ q: 'steer', v: 'path targets attacks' }] });
    const go = rule('go', { acts: [{ id: 'go', name: 'Hold', cost: {}, target: [{ t: 'unit', who: 'enemy', range: 24 }], do: [{ op: 'grant', to: 't0', rule: held, until: 'adventure' }] as Op[] }] });
    const t = put(['A...W....'], { A: pc(['tal.druid.packspeaker', go]), W: { m: 'mon.dire-wolf' } }).start('A').act(`ability:${go}#act.go`, 'W');
    const at = (acting: boolean): number => { t.set((s) => { s.units[t.id('W')].acting = acting; }); return speed(t.s, t.u('W')); };
    expect(at(true) - at(false)).toBe(2);
  });
});

describe('Equipment', () => {
  it('R-92 (4215): inside an Oil of Darkness neighbours fight in melee, and nobody shoots', () => {
    const t = put(['AB......C'], { A: pc([], {}, ['wpn.longsword', 'pot.t2.oil-of-darkness']), B: foe({}, ['wpn.shortbow']), C: foe({}, ['wpn.shortbow']) }).start('A').act('item:1');
    expect(t.no('attack:0', 'B')).toBeNull();
    t.end().start('C');
    expect(t.no('attack:0', 'A')).toBeTruthy();
  });
  it('R-134 (5068): the Tithe-Bundle holds until the attack has resolved, and a Push ends it too', () => {
    const open = (): Table => table({ rows: ['cA.....', '.M.....'], who: { A: pc([], {}, ['wpn.longsword', 'itm.old-wodes-tithe-bundle']), M: { m: 'mon.zombie', hp: 60 } as Who }, feature: { c: { sem: ['standing-stone'] } } } as never);
    const shut = (t: Table): boolean => flag(t.s, 'untargetable', t.id('A'), { by: t.id('M'), tgt: t.id('M'), e: { what: 'attack', kind: 'enemy' } });
    for (const b of ['attack:0', 'push']) {
      const t = open().start('A').act('item:1', [0, 0]); expect(shut(t)).toBe(true);
      t.free().act(b, 'M'); expect([b, shut(t)]).toEqual([b, false]);
    }
  });
});

describe('the other settled readings', () => {
  it('R-192 (3408, 5898): Null Lance may end the Temporary HP or a condition that a Power gave, and no other condition', () => {
    const ward = 'pow.arcane.null-lance';
    const go = (thpOf: string): number => {
      const t = put(['A.B'], { A: pc([], { nrg: 20, rec: { powers: [ward] } as never }), B: foe({ thp: 0 } as never) });
      t.set((s) => { const b = s.units[t.id('B')]; b.thp = 200; b.x = { ...b.x, thpOf }; b.cond.push({ c: 'slowed', by: -1 } as never); });
      t.start('A').dice([20, 18], ...Array.from({ length: 5 }, (): [number, number] => [8, 3])).act(`power:${ward}`, 'B');
      return t.u('B').thp;
    };
    expect([go('pow.arcane.spark'), go('pot.t1.healing-potion') > 0]).toEqual([0, true]);
  });
});
void legal; void foilOf; void lost;
