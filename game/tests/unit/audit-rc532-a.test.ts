// The audit of what RC532 changed, first half: Hero content, items, and core rules. Written by somebody who wrote none of it. Numbers in brackets are lines of source/Heraldry_RC532.md.
import { beforeAll, describe, expect, it } from 'vitest';
import { C, legal, ready, table, type Table, type TableOpts, type Who } from '../kit.ts';
import { hasCond } from '../../src/engine/query.ts';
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
  it('itm.time-thief-baselard (4855, 4760): a kill by any means while it is held gives 1 AP, once in the activation', () => {
    const z = zap(harm(9));
    const t = put(['ABDE'], { A: hero([z.r], { ap: 2 }, ['itm.time-thief-baselard@main']), B: foe({ hp: 1 }), D: foe({ hp: 1 }), E: foe({ hp: 1 }) }).start('A').set((s) => { s.units[0].ap = 1; });
    expect([t.act(z.go, 'B').u('A').ap, t.act(z.go, 'D').u('A').ap]).toEqual([2, 2]);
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
});

describe('441: "A limited-use benefit from your own feature or item is optional, even if its text does not say may"', () => {
  const BOLT = 'pow.sorcery.chaos-bolt', OK: [number, number] = [20, 15];
  const caster = (cls: string, talent: string, power: string): Who => ({ plain: [0, 0, 3, 3], hp: 40, ap: 9, nrg: 20, luck: 0, rec: { cls, lvl: 9, talents: [talent], powers: [power] } } as Who);
  it('tal.sorcerer.cataclysmic-pulse (3218): declined, nobody is burnt, and the next Sorcery of the activation may still do it', () => {
    const t = put(['A...BC..'], { A: caster('cls.sorcerer', 'tal.sorcerer.cataclysmic-pulse', BOLT), B: foe(), C: foe() }).start('A').say('no').act(`power:${BOLT}`, 'B');
    expect([lost(t, 'B') > 0, lost(t, 'C')]).toEqual([true, 0]);
    t.say('yes').act(`power:${BOLT}`, 'B'); expect(lost(t, 'C')).toBeGreaterThan(0);
  });
  it('tal.psion.psychic-echo (3134) and tal.psion.mindquake (3143): declined, and the use is kept', () => {
    const PSI = 'pow.psychic.mind-spike';
    for (const [k, seen] of [['psychic-echo', (t: Table) => lost(t, 'C') > 0], ['mindquake', (t: Table) => has(t, 'B', 'stunned')]] as [string, (t: Table) => boolean][]) {
      const t = put(['A...BC..'], { A: caster('cls.psion', `tal.psion.${k}`, PSI), B: { m: 'mon.ogre', hp: 90 } as Who, C: foe() }, {}).start('A').say('no').dice(OK, [10, 2]).act(`power:${PSI}`, 'B');
      expect([lost(t, 'B') > 0, seen(t)], k).toEqual([true, false]);
      expect(seen(t.say('yes').dice(OK, [10, 2], ...(k === 'psychic-echo' ? [[6, 3] as [number, number]] : [])).act(`power:${PSI}`, 'B')), k).toBe(true);
    }
  });
  it("tal.paladin.crusaders-charge (3065) and gen.headlong-rush (2689): declined on the first attack, kept for the second", () => {
    for (const [r, d] of [['tal.paladin.crusaders-charge', [6, 4]], ['gen.headlong-rush', [8, 4]]] as [string, [number, number]][]) {
      const t = put(['A.....B...'], { A: hero([r], { spd: 6 }, [SWORD]), B: foe() }).start('A').move(5, 0);
      const no = lost(t.say('no').dice([8, 3]).act('attack:0', 'B'), 'B'), yes = lost(t.say('yes').dice(...([[8, 3], [8, 3], d] as [number, number][])).act('attack:0', 'B'), 'B');
      expect([no, yes > no], r).toEqual([3, true]);
    }
  });
});

describe('movement and Reactions', () => {
  const JUMP = { op: 'teleport', who: 'self', d: 4 } as Op;
  const hop = (cond?: CondName, ...mods: NonNullable<RuleSpec['mods']>): string | null => {
    const r = rule({ mods, acts: [{ id: 'go', name: 'jump', cost: {}, harmful: false, target: [{ t: 'square', range: 4 }], do: [{ ...JUMP, to: 't0' } as Op] }] });
    const t = put(['A.......'], { A: hero([r], cond ? { cond: { [cond]: true } } : {}) }).start('A');
    return t.no(`ability:${r}#act.go`, [3, 0]);
  };
  it('rule.4-4-1 (1333): "cannot move" also bars a teleport of their own, and Immobilized does not', () => {
    expect([hop(), hop('immobilized')]).toEqual([null, null]);
    expect(hop(undefined, { q: 'noMove' })).toBeTruthy();
  });
  it('tal.fighter.killing-pursuit (2842): "even a Shift or Teleportation"', () => {
    const jump = rule({ acts: [{ id: 'go', name: 'jump', cost: {}, harmful: false, target: [{ t: 'square', range: 4 }], do: [{ ...JUMP, to: 't0' } as Op] }] });
    const offered = (f: (t: Table) => Table): number => f(put(['AB......'], { A: hero(['tal.fighter.killing-pursuit'], {}, [SWORD]), B: foe({ rules: [jump] }) }).start('B')).asked.filter((q) => q.options.some((o) => o.label.includes('Killing Pursuit'))).length;
    expect([offered((t) => t.act(`ability:${jump}#act.go`, [2, 0])), offered((t) => t.shift(2, 0)), offered((t) => t.end())]).toEqual([1, 1, 0]);
  });
  it('gen.counter-attack (2687): "If it did not damage you, you pay nothing"', () => {
    const run = (face: number): number => put(['BA......'], { A: hero(['gen.counter-attack'], { ap: 3 }, [SWORD]), B: foe({}, [SWORD]) }).start('B').dice([8, face], ...(face > 1 ? [[8, 3] as [number, number]] : [])).say('counter-attack').act('attack:0', 'A').u('A').ap;
    expect([run(4), run(1)]).toEqual([2, 3]);
  });
});

describe('Monsters', () => {
  for (const id of ['mon.maelthorn-the-verdant', 'mon.sirrach-the-black', 'mon.visath-the-white', 'mon.khorrun-the-dracolich', 'mon.vossegar-of-the-flooded-cathedral']) {
    it(`${id}.unyielding-will (${{ 'mon.maelthorn-the-verdant': 10525, 'mon.sirrach-the-black': 10551, 'mon.visath-the-white': 10578, 'mon.khorrun-the-dracolich': 10604, 'mon.vossegar-of-the-flooded-cathedral': 10631 }[id]}): "even one they are Immune to": such an effect is the first of the round`, () => {
      const lay = (c: CondName): Op => ({ op: 'cond', to: 'tgt', c } as Op), a = zap(lay('sleeping')), b = zap(lay('slowed')), free = rule({ mods: [{ q: 'condImmune', v: 'sleeping' }] });
      const t = put(['A.......', '...WWW..', '...WWW..', '...WWW..'], { A: hero([a.r, b.r]), W: { m: id, rules: [free] } as Who }).start('A');
      expect(has(t.act(a.go, 'W').act(b.go, 'W'), 'W', 'slowed')).toBe(true);
      const u = put(['A.......', '...WWW..', '...WWW..', '...WWW..'], { A: hero([b.r]), W: { m: id } as Who }).start('A').act(b.go, 'W');
      expect(has(u, 'W', 'slowed')).toBe(false);
      expect(has(u.act(b.go, 'W'), 'W', 'slowed')).toBe(true);
    });
  }
});
