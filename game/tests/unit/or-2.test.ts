// The owner's settled rulings, docs/owner/open-rulings.md: section 7, core rules (chapters 2 to 5). The IDs are those of that document.
import { beforeAll, describe, expect, it } from 'vitest';
import { C, ready, table, type Table, type Who } from '../kit.ts';
import type { Op, RuleSpec } from '../../src/engine/types.ts';
import { addCond } from '../../src/engine/unit.ts';
import { preview } from '../../src/engine/preview.ts';

beforeAll(async () => { await ready(); });

const ID = 'fx.or-2-test.';
const rule = (name: string, spec: RuleSpec): string => { if (!C.rules.has(ID + name)) C.addRule(ID + name, ID + name, { name, ...spec }); return ID + name; };
const FOE = [{ t: 'unit', who: 'any', range: 24 }] as never;
const act = (name: string, ...ops: unknown[]): string => rule(name, { acts: [{ id: 'go', name, cost: {}, target: FOE, do: ops as Op[] }] });
const use = (t: Table, r: string, at: string): Table => t.act(`ability:${r}#act.go`, at);
const pc = (rules: string[] = [], x: Partial<Who> = {}, items: string[] = ['wpn.longsword']): Who => ({ plain: [2, 2, 2, 2], rules, ap: 9, hp: 60, luck: 0, ...x, rec: { items: items.map((e, i) => ({ e, q: 1, ...(i ? {} : { slot: 'main' }) })), ...(x.rec ?? {}) } } as Who);
const foe = (x: Partial<Who> = {}, items: string[] = ['wpn.longsword']): Who => pc([], { plain: [0, 0, 0, 0], side: 1, ...x } as Partial<Who>, items);
const put = (rows: string[], who: Record<string, Who>): Table => table({ rows, who });
const lost = (t: Table, w = 'B'): number => t.u(w).hpMax - t.u(w).hp;
const conds = (t: Table, w: string): string[] => t.u(w).cond.map((c) => c.c);
const PASS: [number, number] = [20, 15], DART = 'pow.arcane.arcane-dart';

describe('Checks and conditions', () => {
  it('R-40 (1992): the damage roll of a Power of somebody Weakened has Disadvantage, and the preview knows it', () => {
    const go = (weak: boolean): [number, number] => {
      const t = put(['A...B...'], { A: pc([], { nrg: 9, ...(weak ? { cond: { weakened: true } } : {}), rec: { powers: [DART] } } as never, []), B: foe() }).start('A'), seen = preview(t.s, t.id('A'), t.decl(`power:${DART}`, ['B'])).odds[0].avg;
      t.dice(PASS, ...((weak ? [[4, 3], [4, 1]] : [[4, 3]]) as [number, number][])).act(`power:${DART}`, 'B');
      return [lost(t), seen];
    };
    const [a, x] = go(false), [b, y] = go(true);
    expect([a - b, y < x]).toEqual([2, true]);
  });
  it('R-82 (979): two different rules may each reroll the same Check once, and each new result replaces the last', () => {
    const re = (n: string): string => rule(n, { on: [{ at: 'checkRolled', once: 'round', may: n, if: "!e('r')", do: [{ op: 'reroll' }] }] });
    const roll = act('roll', { op: 'check', who: 'self', ab: 'STR' });
    const t = put(['A..B'], { A: pc([re('First Second Wind'), re('Other Second Wind'), roll]), B: foe() }).start('A').say('yes', 'yes').dice([20, 2], [20, 3], [20, 16]);
    use(t, roll, 'B');
    expect([(t.evs('check').at(-1) as unknown as { nat: number }).nat, t.left]).toEqual([16, 0]);
  });
  it('R-94: whoever becomes Immune to a condition loses it', () => {
    const ward = act('ward', { op: 'grant', to: 'tgt', until: 'adventure', rule: { name: 'Ward', mods: [{ q: 'condImmune', v: 'frightened' }] } });
    const t = use(put(['A..B'], { A: pc([ward]), B: foe({ cond: { frightened: true, slowed: true } } as never) }).start('A'), ward, 'B');
    expect(conds(t, 'B')).toEqual(['slowed']);
  });
  it('R-305 (1850): of two copies of Frightened the longer one is kept, with its source', () => {
    const t = put(['A.B', 'C..'], { A: pc(), B: foe(), C: pc() });
    const give = (w: string, n: number): void => { t.run((g) => { addCond(g, g.s.units[t.id('B')], 'frightened', { by: t.id(w), until: { t: 'roundEnd', r: t.s.round + n }, ent: 'test' }); }); };
    give('A', 1); give('C', 3); give('A', 2);
    expect(t.u('B').cond.map((c) => [c.c, c.by])).toEqual([['frightened', t.id('C')]]);
  });
});

describe('Triggers and their order', () => {
  const note = (n: number, tag: string): unknown => ({ op: 'note', text: `${tag}${n}` });
  const notes = (t: Table): string[] => (t.evs('note') as unknown as { text?: string }[]).map((e) => e.text ?? '').filter((x) => /^or2/.test(x));
  it('R-101 (1205): a ban on Special Abilities stops the own triggers of a Monster in its own activation, and none outside it', () => {
    C.addRule('mon.or-2-test.growl', 'mon.or-2-test.growl', { name: 'Growl', on: [{ at: 'actStart', do: [note(1, 'or2 own')] as Op[] }, { at: 'roundEnd', do: [note(2, 'or2 out')] as Op[] }] });
    const mute = rule('muted', { mods: [{ q: 'noUse', v: 'ability' }] } as never);
    const go = (l: string[]): string[] => { const t = put(['A......M'], { A: pc(), M: { m: 'mon.goblin', rules: ['mon.or-2-test.growl', ...l] } as never }).start('M').free(); t.run((g) => { g.fire('roundEnd', { u: -1 }); }); return notes(t); };
    expect([go([]).includes('or2 own1'), go([mute]).includes('or2 own1'), go([mute]).includes('or2 out2')]).toEqual([true, false, true]);
  });
  it("R-285: what a Hero's own items set off stops while they are Knocked Out, and goes on once they are up", () => {
    const heal = (hp: number): number => { const t = put(['A......B'], { A: pc([], { hp, rec: { items: [{ e: 'itm.cloak-of-divine-life', q: 1, slot: 'back' }] } } as never), B: foe() }); if (!hp) t.run((g) => { addCond(g, g.s.units[t.id('A')], 'knockedOut', {}); }); return t.round().u('A').hp; };
    expect([heal(0), heal(5)]).toEqual([0, 7]);
  });
  it('R-294 (1154): weather resolves before the hazards of the ground, whichever came first', () => {
    const lay = act('lay', { op: 'zone', at: 'map', rule: { name: 'Fire', tags: ['dangerous'], on: [{ at: 'roundEnd', do: [note(2, 'or2 hazard')] }] }, until: 'adventure' }, { op: 'weather', until: 'adventure', rule: { name: 'Gale', on: [{ at: 'roundEnd', do: [note(1, 'or2 weather')] }] } });
    const t = use(put(['A..B'], { A: pc([lay]), B: foe() }).start('A'), lay, 'B').end().free().round();
    expect(notes(t).slice(0, 2)).toEqual(['or2 weather1', 'or2 hazard2']);
  });
});

describe('Movement', () => {
  const push = (): string => act('push3', { op: 'push', to: 'tgt', d: 3 });
  it('R-108 and R-298: whoever controls a Push chooses any distance from 1" to its full one', () => {
    const p = push(), t = put(['AB......'], { A: pc([p]), B: foe({ ap: 0 }) }).start('A');
    t.stop = true; use(t, p, 'B');
    const l = t.ask!.options.map((o) => o.label).filter((x) => x.startsWith('East,'));
    expect([l.length, t.ask!.options.some((o) => o.id === 'no')]).toEqual([3, false]);
    expect(use(put(['AB......'], { A: pc([p]), B: foe() }).start('A').say('East, 1'), p, 'B').u('B').sq).toBe(2);
  });
  it('R-212 and R-213 (1359): "ends movement" answers a Move, a Shift, and a Push, and never a teleport', () => {
    const p = push(), jump = act('jump', { op: 'teleport', who: 'tgt', d: 4 });
    const den = rule('den', { on: [{ at: 'moveEnd', who: 'enemy', do: [HP2] }, { at: 'forcedEnd', who: 'enemy', do: [HP2] }] } as never);
    const n = (f: (t: Table) => void, who = 'A'): number => { const t = put(['AB......', '........'], { A: pc([p, jump, den]), B: foe() }).start(who); f(t); return (t.evs('note') as unknown as { text?: string }[]).filter((e) => e.text === 'or2 stop').length; };
    expect([n((t) => { t.shift(2, 0); }, 'B'), n((t) => { use(t, p, 'B'); }), n((t) => { use(t, jump, 'B'); })]).toEqual([1, 1, 0]);
  });
  const HP2 = { op: 'note', text: 'or2 stop' };
});

describe('Damage and named effects', () => {
  it('R-201 (1548): a Total Miss uses up what answers the next damage instance', () => {
    const ward = act('soak', { op: 'grant', to: 'tgt', until: 'adventure', rule: { name: 'Soak', mods: [{ q: 'reduce', v: 5, once: 'next' }] } });
    const go = (first: number): number => {
      const t = use(put(['AB'], { A: pc([ward]), B: foe() }).start('A'), ward, 'A').end().free().start('B');
      if (first) t.dice([8, first]).act('attack:0', 'A').free();
      const was = t.u('A').hp; t.set((s) => { s.units[t.id('B')].used = {}; }).dice(...((first ? [[8, 7], [8, 7]] : [[8, 7]]) as [number, number][])).act('attack:0', 'A');
      return was - t.u('A').hp;
    };
    const [fresh, after] = [go(0), go(1)];
    expect(after - fresh).toBe(5);
  });
  it('R-270 (500): of two effects of one name, dice count by their highest possible result', () => {
    const named = (x: string, v: string | number): string => { const id = ID + x; if (!C.rules.has(id)) C.addRule(id, id, { name: 'Same Name', mods: [{ q: 'dmg', v }] } as never); return id; };
    const t = put(['AB'], { A: pc([named('flat', 5), named('dice', '1d8')]), B: foe() }).start('A').dice([8, 4], [8, 1]).act('attack:0', 'B');
    // 4 + STR 2 + the 1 of the 1d8, whose highest result of 8 beats a flat 5.
    expect([lost(t), t.left]).toEqual([7, 0]);
  });
  it('R-311: Astral Sever chooses an effect on the target, never an area where it stands', () => {
    const op = C.powers.get('pow.psychic.astral-sever')!;
    expect(JSON.stringify(op.spec.do).includes('"zones":true')).toBe(false);
  });
});
