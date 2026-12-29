// The owner's settled rulings on equipment (docs/owner/open-rulings.md, sections 9 and 10), played.
import { beforeAll, describe, expect, it } from 'vitest';
import { C, legal, ready, table, type Table } from '../kit.ts';
import { flag, sum } from '../../src/engine/query.ts';
import { addObj } from '../../src/scenarios/objects.ts';
import { darkAt } from '../../src/engine/space.ts';
import type { ActSpec, Op, RuleSpec } from '../../src/engine/types.ts';

beforeAll(async () => { await ready('items-1', 'items-2', 'items-3', 'items-4', 'items-5', 'potion-1', 'potion-3', 'poison-3', 'scroll-3', 'gear'); });

type One = Record<string, unknown>;
type Abs = [number, number, number, number];
const hero = (l: (string | [string, string])[] = [], x: One = {}, ab: Abs = [3, 3, 0, 0]): One => ({ plain: ab, rec: { items: l.map((e) => (typeof e === 'string' ? { e, q: 1 } : { e: e[0], q: 1, slot: e[1] })) }, ...x });
const foe = (l: (string | [string, string])[] = [], x: One = {}, ab: Abs = [0, 0, 0, 0]): One => ({ ...hero(l, x, ab), side: 1 });
const put = (rows: string[], who: Record<string, One>, x: One = {}): Table => table({ rows, who, ...x } as never);
const rule = (name: string, spec: RuleSpec): string => { const id = `fx.or-6.${name}`; C.addRule(id, id, { name, ...spec }); return id; };
const act = (name: string, x: Partial<ActSpec> & { do: Op[] }): string => rule(name, { acts: [{ id: 'use', name, cost: { ap: 0 }, target: [{ t: 'unit', who: 'any', range: 12 }], ...x }] });
const press = (r: string): string => `ability:${r}#act.use`;
const lost = (t: Table, who: string): number => t.u(who).hpMax - t.u(who).hp;
interface Roll { adv: string[]; dis: string[] }
const last = (t: Table): Roll => (t.evs('damage.roll') as unknown as Roll[]).at(-1)!;
const SWEEP = 'wpn.great-falchion';

describe('one roll for several targets', () => {
  it('D-346 (744): one Prone, Invisible target is enough for the Disadvantage of a Sweep, and Advantage still wants every target', () => {
    const go = (b: One, c: One): Roll => last(put(['.B.', 'CA.'], { A: hero([[SWEEP, 'both']], {}, [5, 0, 0, 0]), B: foe([], { hp: 60, ...b }), C: foe([], { hp: 60, ...c }) }).start('A').act('attack:0', { opts: ['sweep'] } as never));
    expect([go({ cond: { invisible: true } }, {}).dis, go({}, { cond: { invisible: true } }).dis]).toEqual([['Sweep', 'Invisible target'], ['Sweep', 'Invisible target']]);
    expect([go({ cond: { prone: true } }, {}).adv, go({ cond: { prone: true } }, { cond: { prone: true } }).adv]).toEqual([[], ['Prone target']]);
  });
  it('D-346: a rule on one target that hinders the roll does so for both', () => {
    const ward = rule('ward', { mods: [{ q: 'defDis' }] });
    const t = put(['.B.', 'CA.'], { A: hero([[SWEEP, 'both']], {}, [5, 0, 0, 0]), B: foe([], { hp: 60 }), C: foe([], { hp: 60, rules: [ward] }) });
    expect(last(t.start('A').act('attack:0', { opts: ['sweep'] } as never)).dis).toEqual(['Sweep', 'ward']);
  });
});

describe('weapons and shields', () => {
  it('D-469 (4725): the first exploding die that the Aegis ignores is ignored for the whole shared roll', () => {
    const go = (sh: string): number[] => {
      const t = put(['.B.', 'CA.'], { A: hero([[SWEEP, 'both']], {}, [5, 0, 0, 0]), B: foe([[sh, 'off']], { hp: 60 }, [2, 0, 0, 0]), C: foe([], { hp: 60 }) }).start('A');
      t.dice([10, 10], [10, 10], [10, 6], [10, 6], [10, 6]).act('attack:0', { opts: ['sweep'] } as never);
      return [lost(t, 'B'), lost(t, 'C')];
    };
    const [plain, aegis] = [go('shd.buckler'), go('itm.the-aegis')];
    expect([plain[1] > aegis[1], aegis[0] === aegis[1]]).toEqual([true, true]);
  });
  it('D-478 (4768, 4783): the Scythe and the Baselard reward a kill by any means while equipped', () => {
    const smite = act('smite', { do: [{ op: 'damage', to: 'tgt', roll: '9', type: 'fire' }] });
    const go = (w: string, slot: string): Table => put(['A...B'], { A: hero([[w, slot]], { rules: [smite], ap: 2 }, [5, 5, 0, 0]), B: foe([], { hp: 1 }) }).start('A').act(press(smite), 'B');
    expect(go('itm.soulstealer-scythe', 'both').u('A').thp).toBe(5);
    expect(go('itm.time-thief-baselard', 'main').u('A').ap).toBe(3);
    // "With this weapon" is still that weapon alone (4749).
    expect(go('itm.vampiric-stiletto', 'main').u('A').thp).toBe(0);
  });
  it('D-464 (4703): the shield of a Knocked Out holder still protects the allies beside them', () => {
    const t = put(['.C......B', '.A.......'], { A: hero([['itm.arrow-catcher-round-shield', 'off']], { hp: 0, cond: { knockedOut: true } }), C: hero(), B: foe([['wpn.longbow', 'both']], {}, [3, 3, 0, 0]) });
    expect(last(t.start('B').act('attack:0', 'C')).dis.length).toBeGreaterThan(0);
  });
  it('D-342 (3590): a thrown Light weapon and a shot one attack together at range, and a melee one does not join them', () => {
    const at = (off: string): Table => put(['A...B', '.....'], { A: hero([['wpn.hand-crossbow', 'main'], [off, 'off']], {}, [5, 5, 0, 0]), B: foe([], { hp: 60 }) }).start('A');
    const pairs = (t: Table): string[] => legal.actions(t.s, t.id('A')).map((b) => b.id).filter((id) => id.includes('+'));
    const t = at('wpn.handaxe');
    expect([pairs(t), pairs(at('wpn.dagger'))]).toEqual([['attack:0+1:ranged'], []]);
    t.dice([6, 4], [6, 5]).say('Handaxe').act('attack:0+1:ranged', 'B');
    const w = t.u('A').weapons;
    expect([t.evs('damage.roll').length, w.some((x) => x.w === 'wpn.hand-crossbow' && x.spent), lost(t, 'B') > 0]).toEqual([2, true, true]);
  });
});

describe('potions and oils', () => {
  it('D-364 (4196): the light of the oil stays with the item that is put down', () => {
    const t = put(['A........B'], { A: hero(['pot.t1.oil-of-light', 'wpn.dagger']), B: foe() }, { dark: true });
    t.start('A').act('item:0', { o: [1] } as never);
    expect(darkAt(t.s, t.sq(1, 0))).toBe(0);
    t.decide({ n: t.s.ask!.n, act: { k: 'drop', i: 1 } } as never).move(5, 0);
    expect([darkAt(t.s, t.sq(1, 0)), darkAt(t.s, t.sq(5, 0))]).toEqual([0, 1]);
    t.end().round();
    expect(darkAt(t.s, t.sq(1, 0))).toBe(1);
  });
  it('D-359 (4177): of two potions that add damage, flat or in dice, only the higher counts, and the lower limited one is used up', () => {
    const t = put(['AB'], { A: hero(['pot.t1.potion-of-aggression', 'pot.t2.morning-star', 'wpn.longsword'], { ap: 9 }), B: foe([], { hp: 60 }) }).start('A').act('item:0').act('item:1');
    t.dice([10, 5], [6, 3]).act('attack:0', 'B').dice([10, 5], [10, 5]).act('attack:0', 'B');
    expect([lost(t, 'B'), t.left]).toEqual([5 + 3 + 3 + 5 + 3, 0]);
  });
});

describe('scrolls', () => {
  const OK: [number, number][] = [[20, 19], [20, 18]], CIRCLE = 'scr.divine.t2.scroll-of-magic-circle', WATER = 'scr.divine.t1.scroll-of-create-water';
  it('D-445 (4603): the Slide out of the Circle is forced movement', () => {
    const t = put(['A.........', '...M......', '..........', '..........', '..........'], { A: hero([CIRCLE]), M: { m: 'mon.zombie', hp: 60 } });
    t.start('A').dice(...OK, [6, 1], [6, 1]).act('item:0', { at: [4, 2] } as never);
    const e = t.evs('forced') as unknown as { k: string }[];
    expect([e.length, e[0]?.k, t.evs('place').length]).toEqual([1, 'slide', 0]);
  });
  it('D-436 (4567): the water puts out a Lantern in its line, and not one behind a wall', () => {
    const t = put(['A...#..'], { A: hero([WATER]) });
    t.run((g) => { for (const x of [3, 5]) addObj(g, { at: t.sq(x, 0), kind: 'light', name: 'Lantern', key: `l${x}`, x: { light: 4 } } as never); }).start('A');
    expect(t.no('item:0', {}, { o: [1] } as never)).toBeTruthy();
    t.dice(...OK).act('item:0', {}, { o: [0] } as never);
    expect([t.s.objs[0].x?.out, t.s.objs[1].x?.out ?? 0]).toEqual([1, 0]);
  });
  it('D-416, D-417 (4481): a returned Hero has no AP and no ongoing effect, and lies Prone', () => {
    const boon = rule('boon', { mods: [{ q: 'av', v: 2 }] });
    const t = put(['AC..B'], { A: hero(['scr.divine.t2.scroll-of-revivify']), C: hero([], { ap: 3 }), B: foe() });
    t.set((s) => { const c = s.units[t.id('C')]; c.rules.push({ r: boon, id: s.nextId++, own: 0, until: { t: 'adventure' } }); c.at = 'dead'; c.hp = 0; (c as unknown as One).x = { ...c.x, died: s.round }; });
    t.start('A').dice(...OK).act('item:0', 'C');
    const c = t.u('C');
    expect([c.hp, c.ap, c.rules.some((r) => r.r === boon), c.cond.map((x) => x.c)]).toEqual([1, 0, false, ['prone']]);
  });
});

describe('gear and special items', () => {
  it('D-454 (1201): setting a Lantern down in your own space is free', () => {
    const t = put(['A...B'], { A: hero([['gear.lantern', 'off']]), B: foe() }).start('A'), ap = t.u('A').ap;
    t.act('item:0');
    expect([t.u('A').ap, t.s.objs.at(-1)!.name]).toEqual([ap, 'Lantern']);
  });
  it('D-513 (4999): Temporary HP do not count toward the more than 8 HP that the Tome wants', () => {
    const go = (thp: number, hp = 6): boolean => { const t = put(['A...B'], { A: { ...hero([['itm.vanes-blood-written-tome', 'off']], { hp, thp, nrg: 9, nrgMax: 9 }, [0, 0, 5, 0]), rec: { items: [{ e: 'itm.vanes-blood-written-tome', q: 1, slot: 'off' }], powers: ['pow.arcane.arcane-dart'] } }, B: foe([], { hp: 60 }) }).start('A').act('power:pow.arcane.arcane-dart', 'B'); return JSON.stringify(t.asked).includes('own blood'); };
    // RC532 5071: "Use this only if you have more than 8 HP, not counting Temporary HP." It replaces D-513.
    expect([go(2), go(3), go(0, 8), go(0, 9)]).toEqual([false, false, false, true]);
  });
  it('D-503 (4912): Imperial Command is a Push, so whoever cannot be moved by force stays', () => {
    const rock = rule('rock', { mods: [{ q: 'noForced' }] });
    const t = put(['A..M........'], { A: hero([['itm.the-hollow-crown', 'head']]), M: { m: 'mon.zombie', rules: [rock] } }).start('A').act('ability:itm.the-hollow-crown#act.command');
    expect([t.u('M').sq, flag(t.s, 'noAttack', t.id('M'), { e: { how: 'melee' } } as never)]).toEqual([t.sq(3, 0), true]);
  });
  it('D-400 (4421): what an enemy made is no bonus to end, even when part of it helps', () => {
    const mixed = rule('mixed', { mods: [{ q: 'av', v: 4 }, { q: 'noReact' }] });
    const t = put(['AB'], { A: hero(['wpn.longsword', 'psn.t4.moonwell-corruption'], { ap: 9 }), B: foe([], { hp: 90 }) });
    t.set((s) => { s.units[t.id('B')].rules.push({ r: mixed, id: s.nextId++, own: t.id('A'), until: { t: 'adventure' } }); });
    expect(sum(t.s, 'av', t.id('B'))).toBe(4);
    t.start('A').act('item:1', { o: [0] } as never).act('attack:0', 'B');
    expect(t.u('B').rules.some((r) => r.r === mixed)).toBe(true);
  });
});
