// The second independent audit of consistency-1: Gaseous Form (4250) and Iron Discipline (2772). Expected values are worked out from the text.
import { beforeAll, describe, expect, it } from 'vitest';
import { C, ready, table, type Roll, type Table, type Who } from '../kit.ts';

beforeAll(async () => { await ready('arcane-1', 'divine-1', 'scroll-1', 'scroll-2', 'scroll-3', 'potion-2', 'class-1', 'monsters-1', 'monsters-9'); });

const hero = (x: Partial<Who> = {}): Who => ({ plain: [0, 0, 0, 0], hp: 60, luck: 0, ap: 0, ...x });
const foe = (x: Partial<Who> = {}): Who => hero({ side: 1, ...x });
const put = (rows: string[], who: Record<string, Who>, x: Record<string, unknown> = {}): Table => table({ rows, who, ...x } as never);
const asks = (t: Table, what: string): number => t.asked.filter((q) => q.point !== 'act' && JSON.stringify(q).includes(what)).length;
const sword = { e: 'wpn.longsword', q: 1, slot: 'main' }, GAS = { e: 'pot.t3.potion-of-gaseous-form', q: 1 };

describe('pot.t3.potion-of-gaseous-form (4250)', () => {
  const drinker = (items: unknown[], x: Partial<Who> = {}): Who => hero({ ap: 3, nrg: 9, rec: { cls: 'cls.cleric', lvl: 5, items: [GAS, ...items], powers: ['pow.arcane.arcane-dart'] } as never, ...x });
  it('audit2 pot.t3.potion-of-gaseous-form (4250): a scroll that is a Reaction is still offered, for an ally whom an enemy attacks', () => {
    const go = (gas: boolean): number => {
      const t = put(['A.B', '..C'], { A: drinker([{ e: 'scr.divine.t1.scroll-of-armour-of-faith', q: 1 }], { plain: [0, 0, 0, 3] }), B: hero(), C: foe({ ap: 3, rec: { items: [sword] } as never }) }).free().start('A');
      if (gas) t.act('item:0');
      t.end().start('C').act('attack:0', 'B');
      return asks(t, 'Armour of Faith');
    };
    expect([go(false), go(true)]).toEqual([1, 1]);
  });
  it('audit2 pot.t3.potion-of-gaseous-form (4250): a scroll that deals damage may be read at an enemy, and an attack and a Reflex Attack may not be made', () => {
    // Without the metal sword, which 5271 forbids beside an Arcane scroll.
    const t = put(['A.B.'], { A: drinker([{ e: 'scr.arcane.t1.scroll-of-arcane-salvo', q: 1 }]), B: foe() }).free().start('A').act('item:0');
    const i = t.u('A').items.findIndex((x) => x.e.includes('arcane-salvo') && x.q > 0);
    expect(t.no(`item:${i}`, 'B', 'B', 'B')).toBeNull();
    const r = put(['AB..', '....'], { A: drinker([sword]), B: foe({ ap: 3 }) }).free().start('A').act('item:0');
    expect(r.no('attack:0', 'B')).not.toBeNull();
    r.end().start('B').move(3, 0);
    expect(asks(r, 'Reflex')).toBe(0);
  });
  it('audit2 pot.t3.potion-of-gaseous-form (4250): until the end of the round: in the next one Powers are back', () => {
    const t = put(['A...B'], { A: drinker([]), B: foe() }).free().start('A').act('item:0');
    expect(t.no('power:pow.arcane.arcane-dart', 'B')).not.toBeNull();
    t.end().round().start('A');
    expect(t.no('power:pow.arcane.arcane-dart', 'B')).toBeNull();
  });
  it('audit2 pot.t3.potion-of-gaseous-form (4250): enemy attacks alone: an ally may still choose the drinker for a scroll', () => {
    const t = put(['A.B'], { A: drinker([]), B: hero({ ap: 3, plain: [0, 0, 0, 3], rec: { cls: 'cls.cleric', lvl: 5, items: [{ e: 'scr.divine.t1.scroll-of-cure-wounds', q: 1 }] } as never }) }).free().start('A').act('item:0').end().start('B');
    expect(t.no('item:0', 'A')).toBeNull();
  });
});

describe('tal.fighter.iron-discipline (2772)', () => {
  const T = 'tal.fighter.iron-discipline', fighter = (x: Partial<Who> = {}, rec: object = {}): Who => hero({ ap: 3, nrg: 30, ...x, rec: { cls: 'cls.fighter', lvl: 5, talents: [T], ...rec } as never });
  it('audit2 tal.fighter.iron-discipline (2772): the failed Casting Check of a Prayer in their own activation is rerolled for 1 AP, and the new result decides', () => {
    const P = [...C.powers.values()].find((p) => p.spec.id?.startsWith('pow.divine.') && !p.spec.react && p.spec.target?.length === 1 && p.spec.target[0].t === 'unit' && p.spec.do.length === 1 && p.spec.do[0].op === 'damage')!.spec.id!;
    const go = (second: number): [number, boolean | undefined, number] => {
      const t = put(['A...B'], { A: fighter({ ap: 9 }, { powers: [P] }), B: foe() }).free().say('Iron Discipline').start('A').dice([20, 3], [20, second], ...(second > 11 ? [[4, 3]] as Roll[] : []));
      t.act(`power:${P}`, 'B');
      const l = t.evs('check') as unknown as { u: number; ok?: boolean }[];
      return [t.asked.filter((q) => q.point === 'react' && String(q.title).startsWith('Casting Check')).length, (t.evs('damage') as unknown[]).length > 0, l.filter((e) => e.u === t.id('A')).length];
    };
    expect(go(19).slice(0, 2)).toEqual([1, true]);
    expect(go(4).slice(0, 2)).toEqual([1, false]);
  });
  it('audit2 tal.fighter.iron-discipline (2772): the Check for a scroll read as a Reaction is part of a Reaction, so it is not rerolled', () => {
    const go = (seed: number): Table => put(['A.B', '..C'], { A: fighter({}, { items: [{ e: 'scr.divine.t1.scroll-of-armour-of-faith', q: 1 }] }), B: hero(), C: foe({ ap: 3, rec: { items: [sword] } as never }) }, { seed }).free().start('C').say('Armour of Faith', 'Iron Discipline').act('attack:0', 'B');
    let failed = 0;
    for (let seed = 1; seed < 40; seed++) {
      const t = go(seed), l = (t.evs('check') as unknown as { u: number; ok?: boolean }[]).filter((e) => e.u === t.id('A'));
      if (!l.length || l[0].ok) continue;
      failed++;
      expect([l.length, asks(t, 'Iron Discipline')]).toEqual([1, 0]);
    }
    expect(failed).toBeGreaterThan(0);
  });
  it('audit2 tal.fighter.iron-discipline (2772): in the activation of an enemy, a Dodge is part of another Reaction and is not rerolled', () => {
    let failed = 0;
    for (let seed = 1; seed < 40; seed++) {
      const t = put(['A.C'], { A: fighter(), C: foe({ ap: 3, rec: { items: [{ e: 'wpn.longbow', q: 1, slot: 'both' }] } as never }) }, { seed }).free().start('C').say('Dodge', 'Iron Discipline').act('attack:0', 'A');
      const l = (t.evs('check') as unknown as { u: number; ok?: boolean }[]).filter((e) => e.u === t.id('A'));
      // A Total Miss needs no Dodge.
      if (!l.length || l[0].ok) continue;
      expect(l).toHaveLength(1);
      failed++;
      // Only the Dodge itself costs AP.
      expect(t.u('A').ap).toBe(2);
    }
    expect(failed).toBeGreaterThan(0);
  });
});

describe('3. The nearest combatant beside a Monster (R-174, 7685 to 7690)', () => {
  it('audit2 mon.fire-beetle.death-flare (9386): of two equally near, the one with the lower HP suffers it, without a die', () => {
    for (const [b, c] of [[50, 40], [40, 50]]) {
      const t = put(['.....', '.BWC.', '.....'], { W: { m: 'mon.fire-beetle' }, B: hero({ hp: b }), C: hero({ hp: c }) }).dice([4, 3]);
      t.run((g) => { g.push('lose', { u: t.id('W'), n: 999, by: -1, sid: -1, ent: 'x', why: 'x' }); });
      expect([b - t.u('B').hp, c - t.u('C').hp, t.left]).toEqual([b < c ? 3 : 0, c < b ? 3 : 0, 0]);
    }
  });
});

// Not of this lane: the core rule has the same wording as the Crocodiles (11852).
describe('5. A Resting Group (7623, 1359, R-325)', () => {
  it('audit2 (7623): an enemy who walks past at 6" wakes the Group, and one whom a Push carries the same way does not (R-207, owner)', () => {
    const go = (how: 'walk' | 'push'): boolean => {
      const rows = Array.from({ length: 12 }, () => '.'.repeat(24));
      rows[1] = `${'.'.repeat(12)}W${'.'.repeat(11)}`; rows[7] = `${'.'.repeat(11)}A${'.'.repeat(12)}`;
      const t = put(rows, { W: { m: 'mon.goblin', asleep: true }, A: hero({ ap: 3 }) }).free();
      // Blinded, so that only the 6" count. The way begins and ends 6.5" off.
      t.set((s) => { s.units[t.id('W')].cond.push({ c: 'blinded', src: -1, by: -1 } as never); });
      if (how === 'walk') t.start('A').move(13, 7); else t.run((g) => { g.push('forced', { u: t.id('A'), k: 'push', d: 2, dir: 2, from: -1, by: -1, sid: -1 }); });
      expect(t.u('A').sq).toBe(t.sq(13, 7));
      return t.s.groups[0].awake;
    };
    expect([go('walk'), go('push')]).toEqual([true, false]);
  });
});
