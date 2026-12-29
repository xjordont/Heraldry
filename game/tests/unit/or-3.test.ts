// The owner's settled rulings, docs/owner/open-rulings.md: Heroes and Equipment of section 7, and section 8. The IDs are those of that document.
import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { C, legal, ready, table, type Table, type Who } from '../kit.ts';
import { D } from '../../src/engine/data.ts';
import { takeLoot, tallyLoot } from '../../src/scenarios/objects.ts';
import { bothHands } from '../../src/engine/actors.ts';
import { attackOdds } from '../../src/engine/odds.ts';
import { flag } from '../../src/engine/query.ts';
import { coatsOn, profile, speed } from '../../src/engine/unit.ts';
import { view } from '../../src/engine/space.ts';
import { setupChoices } from '../../src/setup/mapgen.ts';
import type { MapSpec } from '../../src/data/gen.ts';
import type { Op, RuleSpec } from '../../src/engine/types.ts';

beforeAll(async () => { await ready(); });

const SPECS = JSON.parse(readFileSync(new URL('../../data/generated/maps.json', import.meta.url), 'utf8')) as MapSpec[];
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
  it('R-54 (3456): the finder may use an unbanked item, and what is used up is not banked', () => {
    const POT = 'pot.t1.healing-potion', SWORD = 'wpn.longsword';
    for (const carried of [false, true]) {
      const t = put(['A.......B'], { A: pc([], { hp: 60 }), B: foe() }), n = t.u('A').items.length;
      t.run((g) => takeLoot(g, g.s.units[t.id('A')], { coins: 5, items: [{ e: POT, q: 2 }, { e: SWORD, q: 1 }] }, 'Chest', undefined, carried));
      const find = (): string[] => ((carried ? t.s.objs.find((o) => o.kind === 'loot')!.x!.items : t.s.parties[0]!.coins[0].items) as unknown as { e: string; q: number }[]).map((x) => `${x.q} ${x.e}`);
      expect(find()).toEqual([`2 ${POT}`, `1 ${SWORD}`]);
      t.start('A').set((s) => { s.units[t.id('A')].hp = 10; }).dice([6, 4]).act(`item:${n}`, 'A');
      tallyLoot(t.s);
      expect([t.u('A').hp, find()]).toEqual([14, [`1 ${POT}`, `1 ${SWORD}`]]);
    }
  });
  it('R-37 (3400): a Grappling Hook and its Rope are kept, and Candles and Spikes are expended', () => {
    const uses = (e: string): number => D.usesOf(e);
    // RC532 3463: "Other adventuring equipment is not expended unless its entry says so."
    expect(['gear.rope', 'gear.grappling-hook', 'gear.candles', 'gear.spikes-iron', 'gear.crowbar'].map(uses)).toEqual([0, 0, 5, 10, 0]);
  });
  it('R-98 (4255): with a Potion of Spider Climb a Hero ends a movement on a wall, and falls when the potion ends', () => {
    const t = put(['.A33', '..33', '..33', '...B'], { A: pc([], {}, ['wpn.longsword', 'pot.t3.potion-of-spider-climb']), B: foe() });
    expect(t.start('A').no('cling', { opts: ['3'] })).toBeTruthy();
    t.act('item:1').act('cling', { opts: ['3'] });
    expect([t.u('A').sq, t.u('A').z]).toEqual([t.sq(1, 0), 3]);
    t.free().end().round();
    expect([t.u('A').z, t.u('A').hp < 60]).toEqual([0, true]);
  });
  it('R-90 (4317, 4318): an oil and a poison stay on one weapon, and each attack uses one of them; a new poison replaces the old one', () => {
    const [OIL, VENOM, NERVE] = ['pot.t1.oil-of-lesser-sharpness', 'psn.t1.basic-venom', 'psn.t1.nerve-oil'];
    const t = put(['AB.'], { A: pc([], {}, ['wpn.longsword', OIL, VENOM, NERVE]), B: foe({ hp: 90 }) }).start('A').act('item:1', { o: [0] }).act('item:2', { o: [0] });
    const on = (): string[] => coatsOn(t.u('A').weapons[0].coat).map((c) => c.r);
    expect(on()).toEqual([VENOM, OIL]);
    const pick = legal.actions(t.s, t.id('A')).find((b) => b.id === 'attack:0')!.opts!.filter((o) => o.id.startsWith('coat:'));
    expect(pick.map((o) => o.id)).toEqual([`coat:0:${OIL}`]);
    // The odds are those of the coating that is chosen.
    const mean = (opts?: string[]): number => attackOdds(t.s, t.u('A'), { w: 0, how: 'melee', t: [t.id('B')], ...(opts ? { opts } : {}) }, t.u('B')).avg;
    expect(mean([pick[0].id])).not.toBe(mean());
    expect(on()).toEqual([VENOM, OIL]);
    t.free().act('attack:0', 'B', { opts: [pick[0].id] });
    // The poison was not used, and waits.
    expect(on()).toEqual([OIL, VENOM]);
    t.act('item:3', { o: [0] });
    expect(on()).toEqual([NERVE, OIL]);
  });
  it('R-134 (5068): the Tithe-Bundle holds until the attack has resolved, and a Push ends it too', () => {
    const open = (): Table => table({ rows: ['nA.....', '.M.....'], who: { A: pc([], {}, ['wpn.longsword', 'itm.old-wodes-tithe-bundle']), M: { m: 'mon.zombie', hp: 60 } as Who } } as never);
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
void legal; void lost;

describe('Section 8', () => {
  it('R-36 (1501, 7965): the die that Savage Critical adds is a base damage die, so it explodes too', () => {
    const t = put(['AW'], { A: pc(), W: { m: 'mon.orc' } });
    t.dice([8, 8, 'Battleaxe'], [8, 1, 'exploding'], [8, 8, 'Savage'], [8, 3, 'Savage']).start('W');
    expect([t.u('A').hp, t.left]).toEqual([60 - (8 + 1 + 8 + 3 + 2), 0]);
  });
  it('R-172 (7752): Pack Tactics counts every other allied combatant, a Knocked Out one too', () => {
    const dice = (l: string): number => {
      const t = put(['LAM'], { A: pc(), L: { m: 'mon.lizardfolk-warrior', group: 1 }, M: { m: 'mon.bogling', group: 2 } } as never);
      t.set((s) => { const m = s.units[t.id('M')]; if (l === 'out') m.cond.push({ c: 'knockedOut', by: -1 } as never); if (l === 'gone') m.at = 'dead'; });
      t.free().start('L');
      return (t.evs('damage.roll')[0] as unknown as { dice: { k: string }[] }).dice.filter((d) => d.k === 'base').length;
    };
    expect([dice('up'), dice('out'), dice('gone')]).toEqual([2, 2, 1]);
  });
  it('R-250 (955): somebody in the air on the sight line gives Cover like anybody on the ground', () => {
    const t = put(['A..C..B'], { A: pc([], {}, ['wpn.shortbow']), B: foe(), C: foe() }).start('A'), cover = (): unknown => view(t.s, t.u('A'), t.u('B')).cover;
    expect(cover()).toBe(true);
    t.set((s) => { s.units[t.id('C')].z = 6; });
    expect(cover()).toBe(true);
  });
  it('R-265 (11099): North and South are the short edges, whatever the shape: those boards name the right pair', () => {
    const zone = (id: string): string[] => setupChoices(SPECS.find((m) => m.id === id)!).find((c) => c.id === 'zone')!.options!;
    expect(['greenmark-3', 'greenmark-6', 'learn-1'].map(zone)).toEqual([['N', 'S'], ['E', 'W'], ['N', 'S']]);
  });
  it('R-286 (1972, 1986): whoever is Stunned or Sleeping takes no action, not even one of 0 AP', () => {
    const free = rule('free', { acts: [{ id: 'go', name: 'Free', cost: {}, do: [{ op: 'heal', to: 'self', roll: '1' }] as Op[] }] });
    const t = put(['A....B'], { A: pc([free], { hp: 20 }), B: foe() }).start('A'), id = `ability:${free}#act.go`;
    expect(t.no(id)).toBeNull();
    for (const c of ['stunned', 'sleeping'] as const) {
      t.set((s) => { s.units[t.id('A')].cond = [{ c, by: -1 } as never]; });
      expect(t.no(id), c).toBeTruthy();
    }
  });
  it('R-255 (937): a flyer passes over Impassable Terrain and does not end there', () => {
    const wings = rule('wings', { mods: [{ q: 'fly', v: 12 }] }), t = put(['A.#..B'], { A: pc([wings]), B: foe() }).start('A');
    expect(() => t.move(2, 0)).toThrow();
  });
});
