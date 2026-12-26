// The owner's open rulings, Sections 1 to 6 (docs/owner/open-rulings.md): what no older test asks. Each test names the owner's ID.
import { beforeAll, describe, expect, it } from 'vitest';
import { C, ready, table, type Table, type Who } from '../kit.ts';
import type { Op, PowerSpec, RuleSpec } from '../../src/engine/types.ts';

type One = Record<string, unknown>;
const hero = (x: One = {}): One => ({ plain: [0, 0, 0, 0], hp: 60, luck: 0, ap: 9, nrg: 9, ...x });
const foe = (x: One = {}): One => hero({ side: 1, ...x });
const put = (rows: string[], who: Record<string, One>): Table => table({ rows, who: who as Record<string, Who> } as never);
const lost = (t: Table, who: string, from = 60): number => from - t.u(who).hp;
const rule = (name: string, spec: RuleSpec): string => { const id = `fx.or-1.${name}`; C.addRule(id, id, { name, ...spec }); return id; };
const power = (id: string, spec: Omit<PowerSpec, 'id'>): string => { C.powers.delete(id); C.addPower(id, { id, ...spec }); return id; };
const last = (t: Table): { dis: string[]; adv: string[] } => t.evs('damage.roll').at(-1) as never;
const BIG = 'pow.sorcery.volatile-fireball', VITAL = 'tal.sorcerer.channel-vitality';
beforeAll(async () => { await ready('class-3', 'class-6', 'general', 'monsters-4', 'monsters-11', 'monsters-basic', 'universal-1'); });

describe('Q4: Temporary HP and Blood Price (1582)', () => {
  const mage = (thp: number): Table => {
    power(BIG, { target: [{ t: 'unit', who: 'enemy', range: 24 }], do: [{ op: 'damage', to: 'tgt', roll: '1d6', type: 'fire' }] as Op[] });
    const t = put(['A..B'], { A: hero({ rules: [VITAL], rec: { cls: 'cls.sorcerer', powers: [BIG], nrgMax: 9 } }), B: foe() }).set((s) => { s.units[0].thp = thp; }).start('A');
    return t.dice([20, 2], [6, 2]).act(`power:${BIG}`, 'B');
  };
  it('Temporary HP absorbs Blood Price, and only the HP lost feed Channel Vitality', () => {
    // Blood Price 2 for a Tier 2 Sorcery.
    const all = mage(5), some = mage(1), none = mage(0);
    expect([lost(all, 'A'), all.u('A').thp]).toEqual([0, 3]);
    expect([lost(some, 'A'), some.u('A').thp]).toEqual([1, 0]);
    expect([lost(none, 'A'), none.u('A').thp]).toEqual([2, 0]);
    expect(none.u('A').nrg - all.u('A').nrg).toBe(1);
    expect(some.u('A').nrg).toBe(all.u('A').nrg);
  });
});

describe('R-16, R-275, and Q2: a shared roll (744)', () => {
  const PLUS = 'fx.or-1.plus', MINUS = 'fx.or-1.minus';
  const sweep = (b: One, c: One): Table => {
    rule('plus', { mods: [{ q: 'dmgAdv', if: 'tgt.hp < 50' }] }); rule('minus', { mods: [{ q: 'dmgDis', if: 'tgt.hp < 50' }] });
    return put(['..B.....', '.A......', '..C.....'], { A: hero({ rules: [PLUS, MINUS], rec: { items: [{ e: 'wpn.great-falchion', q: 1, slot: 'both' }] } }), B: foe(b), C: foe(c) }).start('A').free().act('attack:0', 'B', { opts: ['sweep'] });
  };
  it('a modifier that hinders applies when it holds for one of the targets', () => {
    expect(last(sweep({ hp: 40 }, {})).dis).toContain('minus');
    expect(last(sweep({}, { hp: 40 })).dis).toContain('minus');
    expect(last(sweep({}, {})).dis).not.toContain('minus');
    expect([last(sweep({ hp: 40 }, {})).adv.includes('plus'), last(sweep({ hp: 40 }, { hp: 40 })).adv.includes('plus')]).toEqual([false, true]);
  });
  it('an Invisible or a feared target hinders the whole roll, and a Prone one helps only with the other', () => {
    expect(last(sweep({}, { cond: { invisible: true } })).dis).toContain('Invisible target');
    expect(last(sweep({}, { cond: { prone: true } })).adv).not.toContain('Prone target');
    expect(last(sweep({ cond: { prone: true } }, { cond: { prone: true } })).adv).toContain('Prone target');
  });
});

describe('R-26: Observant (2645)', () => {
  const at = (rules: string[]): Table => put(['A...B...'], { A: hero({ rules, ap: 3 }), B: foe({ cond: { hidden: true } }) }).start('A').free();
  it('one Spot in each of their activations costs 0 AP, and the next one 1 AP', () => {
    const t = at(['gen.observant']);
    const ap: number[] = [];
    for (let i = 0; i < 2; i++) { t.set((s) => { const b = s.units[t.id('B')]; if (!b.cond.some((c) => c.c === 'hidden')) b.cond.push({ c: 'hidden', by: -1 } as never); }); t.act('spot', 'B'); ap.push(t.u('A').ap); }
    expect(ap).toEqual([3, 2]);
    expect(at([]).act('spot', 'B').u('A').ap).toBe(2);
  });
  it('with 0 AP it is still offered', () => {
    const t = at(['gen.observant']).set((s) => { s.units[0].ap = 0; });
    expect(t.no('spot', 'B')).toBeNull();
    expect(at([]).set((s) => { s.units[0].ap = 0; }).no('spot', 'B')).not.toBeNull();
  });
});

describe('R-08: free attacks for Resting allies (7618)', () => {
  it('a Resting Monster makes the attack that a rule grants, and their Group goes on Resting', () => {
    const t = put(['A......', 'S......'], { A: hero(), S: { m: 'mon.zombie', group: 1, asleep: true } as never }).free();
    t.run((g) => g.push('strike', { u: t.id('S') } as never));
    expect(t.evs('attack')).toHaveLength(1);
    expect(t.s.groups[0].awake).toBe(false);
  });
});

describe('Q10: Reach Monsters closing in (7699)', () => {
  it('a Knocked Out target is attacked from Reach, and any other only when Engaged', () => {
    const go = (x: One): [number, number] => { const t = put(['A....W'], { A: hero(x), W: { m: 'mon.undead-sentinel' } as never }).free().start('W'); return [t.u('W').sq % t.s.map.w, t.evs('attack').length]; };
    expect(go({})).toEqual([1, 1]);
    expect(go({ hp: 0, cond: { knockedOut: true, prone: true } })).toEqual([2, 1]);
  });
});
