// RC531 audit, job 04: the changed clauses of rules-4, camp-crew, items-4, and druidic-1 that no earlier test checks. Numbers in
// brackets are lines of source/Heraldry_RC531.md, and every expected result is worked out by hand from that text.
import { beforeAll, describe, expect, it } from 'vitest';
import { terrKeyOf } from '../../src/engine/geom.ts';
import { stand } from '../../src/engine/setup.ts';
import { TAG, type EffectFile, type Op, type ReactSpec, type RuleSpec } from '../../src/engine/types.ts';
import { addObj } from '../../src/scenarios/objects.ts';
import { C, legal, ready, table, type Table, type Who } from '../kit.ts';

const F = 'fx.rc531-04.';
const react = (name: string, r: Partial<ReactSpec>): RuleSpec => ({ name, reacts: [{ id: name.toLowerCase(), on: 'declare', cost: { ap: 1 }, ...r } as ReactSpec] });
const thp = (n: number): Op => ({ op: 'thp', to: 'self', n });
const FIXTURE = {
  batch: 'rc531-04.fixture', source: '1221-1507',
  rules: {
    // A Push of 2" that also makes its target Prone: two parts of one effect, and the Prone is no Collision.
    [`${F}bash`]: { name: 'Test Bash', acts: [{ id: 'go', name: 'Bash', cost: {}, target: [{ t: 'unit', who: 'enemy', range: 6 }], do: [{ op: 'push', to: 't0', d: 2 }, { op: 'cond', to: 't0', c: 'prone' }] }] },
    // Two Reactions to the same attack, one on each side.
    [`${F}soak`]: react('Soak', { cost: {}, protects: 'self', effect: { k: 'reduce', roll: '2' } }),
    [`${F}cheer`]: react('Cheer', { cost: {}, protects: 'none', if: '!enemy(self, by) && !same(self, by)', effect: { k: 'none' }, do: [thp(1)] }),
    // Interact objects whose Checks say what they are made for.
    ...Object.fromEntries(['track', 'inscription', 'search', 'clue', 'lock'].map((k) => [`${F}${k}`, { name: k, acts: [{ id: 'go', name: k, cost: { ap: 1 }, harmful: false, do: [{ op: 'check', who: 'self', ab: k === 'lock' ? 'DEX' : 'INT', about: k }] }] }])),
  },
} as unknown as EffectFile;

beforeAll(async () => {
  await ready('items-4', 'camp-crew', 'druidic-1');
  if (!C.rules.has(`${F}bash`)) C.load(FIXTURE);
});

const H = (x: Partial<Who> = {}): Who => ({ plain: [0, 0, 0, 0], ...x });
const gob = (x: Partial<Who> = {}): Who => ({ m: 'mon.goblin', ...x });
const has = (t: Table, w: string, c: string): boolean => t.u(w).cond.some((x) => x.c === c);
const dmg = (t: Table, w: string): number => t.u(w).hpMax - t.u(w).hp;
/** Inches that the cheapest walk to a square costs, or null. */
const cost = (t: Table, x: number, y: number, who: string): number | null => { const c = legal.moves(t.s, t.id(who), 'walk').cost[t.sq(x, y)]; return c < 0 ? null : c / 2; };

describe('rules-4', () => {
  it('act.hide (1281): an enemy within the Hide distance who has no LOS does not prevent it, when there is Cover from every enemy who sees', () => {
    // A stands in Cover at (2,2), and G sees them from 5" away. K stands exactly 2" away, within the Hide distance: behind a wall, or in the open.
    const t = (mid: string): Table => table({ rows: ['..K.....', `..${mid}.....`, '..c....G'], who: { A: H(), G: gob(), K: gob() } }).set((s) => { stand(s, s.units[0], s.map.w * 2 + 2); }).start('A');
    expect(t('#').no('hide')).toBeNull();
    expect(t('.').no('hide')).toMatch(/Hide distance/);
  });
  it('rule.4-4-8 (1445): the Example: a Hero climbs a 2" wall to stand on the square beyond it, for 4" and 1", 5" in total', () => {
    const t = table({ rows: ['A.......'], who: { A: H({ spd: 9 }) } }).set((s) => { s.patches.push({ id: s.nextId++, cells: [s.map.w * 0 + 1], elev: 2, addTags: TAG.climbable }); s.terrKey = terrKeyOf(s); }).start('A');
    expect(cost(t, 1, 0, 'A')).toBe(5);
  });
  it('rule.4-5.declaration-timing (1479): declarations are open, each side declares all its Reactions in turn, and a side that has passed adds none', () => {
    const t = table({ rows: ['AE......', '.F......'], who: { A: H({ rules: [`${F}soak`] }), E: H({ side: 1, rec: { items: [{ e: 'wpn.club', q: 1 }] } }), F: H({ side: 1, rules: [`${F}cheer`] }) } }).start('E').free();
    t.stop = true; t.act('attack:0', 'A');
    const sides: number[] = [];
    for (let i = 0; i < 20 && t.s.ask && t.s.ask.point !== 'act'; i++) {
      const q = t.s.ask;
      if (q.point !== 'react') { t.answer(q.options.find((o) => !o.no)!.id); continue; }
      sides.push(t.s.units[q.u].side);
      // The first side to be asked passes; the second declares its Reaction.
      t.answer(sides.length === 1 ? 'no' : q.options.find((o) => /Soak|Cheer/.test(o.label))!.id);
    }
    expect(sides.length).toBe(2);
    expect(sides[0]).not.toBe(sides[1]);
  });
});

describe('items-4', () => {
  it('itm.anklet-of-true-freedom (4934): a Prone that the same effect applies alongside a Push is not caused by the forced movement', () => {
    // DEX 9 meets the Anklet's requirement of 8.
    const t = table({ rows: ['BA......'], who: { A: H({ plain: [0, 9, 0, 0], rec: { items: [{ e: 'itm.anklet-of-true-freedom', q: 1 }] } }), B: H({ side: 1, rules: [`${F}bash`] }) } }).start('B').act(`ability:${F}bash#act.go`, 'A');
    expect([t.u('A').sq, has(t, 'A', 'prone')]).toEqual([t.sq(3, 0), true]);
  });
  it('itm.boots-of-the-limitless-leap (4940): each 1" jumped this way costs 1" of movement, and a Jump of more than 10" costs 2" for each 1"', () => {
    // DEX 9 meets the Boots' requirement of 8.
    const boots = { plain: [0, 9, 0, 0] as [number, number, number, number], rec: { items: [{ e: 'itm.boots-of-the-limitless-leap', q: 1 }] } };
    // Speed 5": a Jump of 5" over 4 squares of pit costs 5" with the Boots, and 10" without them, which is too much.
    const pit = (who: Partial<Who>): Table => table({ rows: ['Aoooo...', '########'], who: { A: H({ spd: 5, ...who }) } }).start('A');
    expect([cost(pit(boots), 5, 0, 'A'), cost(pit({ plain: [0, 9, 0, 0] }), 5, 0, 'A')]).toEqual([5, null]);
    // 11" over the pit is no Jump of the Boots: 22" at Speed 30".
    const far = table({ rows: [`A${'o'.repeat(10)}....`, '#'.repeat(15)], who: { A: H({ ...boots, spd: 30 }) } }).start('A');
    expect(cost(far, 11, 0, 'A')).toBe(22);
  });
});

describe('camp-crew', () => {
  it('hire.scout (15686): Advantage on Interact Checks made to spot, search, track, or read, and not on one to pick a lock', () => {
    for (const k of ['track', 'inscription', 'search', 'clue']) {
      const t = table({ rows: ['.H......'], who: { H: { hire: 'hire.scout', ap: 4 } } }).run((g) => { addObj(g, { at: 0, kind: 'post', key: 'post', name: 'Post', rule: `${F}${k}` }); }).start('H');
      const o = t.s.objs.find((x) => x.key === 'post')!;
      t.dice([20, 3], [20, 15]).act(`interact:${o.id}:${o.acts![0]}`);
      expect([k, t.left]).toEqual([k, 0]);
    }
    const u = table({ rows: ['.H......'], who: { H: { hire: 'hire.scout', ap: 4 } } }).run((g) => { addObj(g, { at: 0, kind: 'box', key: 'box', name: 'Box', rule: `${F}lock` }); }).start('H');
    const b = u.s.objs.find((x) => x.key === 'box')!;
    u.dice([20, 3]).act(`interact:${b.id}:${b.acts![0]}`);
    expect(u.left).toBe(0);
  });
  it('pet.pack-mule (15733): cannot take the Hide action', () => {
    const t = table({ rows: ['H.#....B'], who: { H: { hire: 'pet.pack-mule' }, B: gob() } }).start('H');
    expect(t.no('hide')).not.toBeNull();
    const u = table({ rows: ['H.#....B'], who: { H: { hire: 'pet.war-hound' }, B: gob() } }).start('H');
    expect(u.no('hide')).toBeNull();
  });
});

describe('druidic-1', () => {
  const P = 'pow.druidic.primal-reflex';
  it('pow.druidic.primal-reflex (6945): the AV counts against the attack, and the Shift comes only after the attack has resolved', () => {
    const t = table({ rows: ['AB..', '....'], who: { A: H({ plain: [0, 0, 0, 2], ap: 9, nrg: 9, lvl: 3, rec: { powers: [P] } }), B: H({ plain: [3, 3, 0, 0], side: 1, hp: 60, ap: 3, rec: { items: [{ e: 'wpn.longsword', q: 1 }] } }) } }).start('B');
    t.stop = true;
    // A Casting Check of 15 passes; the Longsword rolls 6 + STR 3 = 9, and 2 AV leave 7.
    t.dice([20, 15], [10, 6]).act('attack:0', 'A');
    t.answer(t.s.ask!.options.find((o) => o.id.includes('primal'))!.id);
    expect([t.s.ask!.ctx.mode, dmg(t, 'A'), t.u('A').sq]).toEqual(['shift', 7, t.sq(0, 0)]);
  });
});
