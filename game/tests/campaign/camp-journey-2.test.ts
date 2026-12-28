import { beforeAll, describe, expect, it } from 'vitest';
import type { Db } from '../../src/data/load.ts';
import { initBonus } from '../../src/engine/battle.ts';
import type { CheckArgs } from '../../src/engine/flow.ts';
import { stand } from '../../src/engine/setup.ts';
import { wakeGroup } from '../../src/engine/move.ts';
import { C, newGame, SETUP, step } from '../../src/engine/index.ts';
import type { State } from '../../src/engine/types.ts';
import { addCond, hasRule, type G } from '../../src/engine/custom.ts';
import { DEF } from '../../src/scenarios/registry.ts';
import { addObj } from '../../src/scenarios/objects.ts';
import { ACTIONS, battleOf, check, JOURNEYS, openCampaign, type Campaign, type Roll } from '../../src/campaign/index.ts';
import { toll } from '../../src/campaign/town.ts';
import { SONG } from '../../src/campaign/journey-2.ts';
import { audit, Camp, heroes } from '../../src/campaign/bench.ts';
import { board, ready, table, Table } from '../kit.ts';

let db: Db;
beforeAll(async () => { db = await ready(); expect(openCampaign(db)).toEqual([]); });

type F = (c: Campaign) => void;
const runCheck = (g: G, a: CheckArgs): void => { g.push('check', a as never); };
/** A solo adventure in this Climate that ends in a victory with this Journey. The party has 20c. More rolls follow the d20. */
const home = (id: string, more: Roll[] = [], o: { lvl?: number[]; f?: F; win?: Parameters<Camp['win']>; go?: string[] } = {}): Camp => {
  const [, at, n] = id.split('.'), lvl = o.lvl ?? [1, 1];
  return Camp.at('solo', lvl, o.f).dice([6, 2, 'Core Scenario'], [10, 5, 'Event'], [20, Number(n), 'Journey'], ...more).go(...(o.go ?? heroes(...lvl).map((h) => h.id))).say(at).win(...(o.win ?? []));
};
/** The same for two parties. The second one has a quiet way home. */
const both = (id: string, more: Roll[] = [], other = 10): Camp => { const [, at, n] = id.split('.'); return Camp.at('rival', [1, 1], undefined, [6, at === 'undermarches' ? 3 : 4, 'Climate'], [6, 2], [10, 5], [10, 5], [20, Number(n), 'Journey'], ...more, [20, other, 'Journey']).to('battle').win(); };
/** From the Town Phase to the next battle, with everybody, and with nothing on the road. */
const again = (t: Camp): Camp => {
  if (t.c.mode === 'solo') { while (t.q.at === 'town.act') t.say('end'); return t.free().to('party'); }
  return t.free().to('town.act', 1).dice([6, 1, 'Climate'], [6, 3], [10, 5], [10, 5]).say('end');
};
const next = (t: Camp, go = ['h1', 'h2']): Camp => { again(t); return t.c.mode === 'rival' ? t : t.dice([6, t.c.n % 2 ? 4 : 3, 'Core Scenario'], [10, 5, 'Event']).go(...go).say('greenmark'); };
const rest = (s: State): State => { s.stack = [{ op: 'test:idle', step: 0, v: {} }]; s.ask = { ...s.ask!, point: 'pick', title: 'idle', options: [{ id: 'idle', label: 'idle' }] } as never; return s; };
/** The battle that is due, on a small board. */
const arena = (c: Campaign, rows: string[], names: string): Table => {
  const b = battleOf(c), was = SETUP.build;
  try { SETUP.build = (s) => { const at = [...names].map((n) => { const y = rows.findIndex((r) => r.includes(n)); return y * 24 + rows[y].indexOf(n); }); s.units.forEach((u, i) => stand(s, u, at[i])); }; return new Table(rest(newGame({ ...b.opts, scenario: 'test' }, { ...b.setup, map: board(rows) }).state), Object.fromEntries([...names].map((n, i) => [n, i]))); } finally { SETUP.build = was; }
};
const start = (t: Camp): unknown[] => battleOf(t.c).setup.parties[0].start!.slice(1);
const bag = (t: Camp): string[] => t.p().storage.map((x) => `${x.q} ${x.e}`);
const act = (t: Camp, id: string) => t.q.options.find((o) => o.id === id)!;
/** Marks the Heroes that a question offers: living Heroes of the Active Party. */
const asked = (t: Camp): string[] => t.q.options.map((o) => o.id);
const HEAL = '1 pot.t1.healing-potion', ANTI = '1 pot.t1.antitoxin';
/** A Hero with a rule of these Journeys on a board. */
const hold = (r: string, rows = ['AB......'], x: Record<string, unknown> = {}): Table => table({ rows, who: { A: { plain: [3, 0, 0, 0], rules: [r], rec: { items: [{ e: 'wpn.longsword', q: 1 }] } }, B: { m: 'mon.goblin' }, ...x } as never });

describe('the Undermarches', () => {
  it('jny.undermarches.1 (15359): one random Hero has lost 1d6 HP, and keeps 1', () => {
    const t = home('jny.undermarches.1', [[2, 2, 'Cave-In'], [6, 5, 'Cave-In']]);
    expect(t.left).toBe(0);
    expect(t.p().next).toEqual([{ ent: 'jny.undermarches.1', from: 'journey', hero: 'h2', x: { k: 'hp', n: 5 } }]);
    expect(next(t).state().units.map((u) => u.hpMax - u.hp)).toEqual([0, 5]);
    // Never below 1 HP, and once only.
    t.set((c) => { c.parties[0].heroes[1].hero.hpMax = 4; });
    expect(t.state().units[1].hp).toBe(1);
    expect(t.dice([20, 6]).win().p().next).toEqual([]);
  });
  it('jny.undermarches.1 (15359): the dead and the Bench are not drawn, and who stays at home next time has lost nothing', () => {
    // Four on the Roster, three went, one died: two are left to draw from.
    const t = home('jny.undermarches.1', [[2, 1, 'Cave-In'], [6, 6, 'Cave-In']], { lvl: [1, 1, 1, 1], go: ['h1', 'h2', 'h4'], win: [(u) => { u('h1').at = 'dead'; }] });
    expect(t.p().next).toMatchObject([{ hero: 'h2' }]);
    expect(start(next(t, ['h3', 'h4']))).toEqual([]);
    // Nobody left: nothing happens.
    expect(home('jny.undermarches.1', [], { lvl: [1], win: [(u) => { u('h1').at = 'dead'; }] }).p().next).toEqual([]);
  });
  it('jny.undermarches.2 (15360): 3 TAP in the next Town Phase alone', () => {
    const t = home('jny.undermarches.2');
    expect(t.p().town!.tap).toBe(3);
    expect(next(t).dice([20, 6]).win().say('0').p().town!.tap).toBe(4);
  });
  it('jny.undermarches.3 (15361): a Healing Potion and 1c', () => {
    const t = home('jny.undermarches.3');
    expect([bag(t), t.p().coins]).toEqual([[HEAL], 21]);
    expect(audit(t.set((c) => { c.log.unshift({ ...c.log[0], k: 'coins', n: 20, side: 0, why: 'start', ent: undefined }); }).c)).toEqual([]);
  });
  it('jny.undermarches.4 (15362): an Antitoxin, and a chosen Hero is Resistant to poison until the end of Round 1', () => {
    const t = home('jny.undermarches.4', [], { lvl: [1, 1, 1], go: ['h1', 'h2'] });
    expect(asked(t)).toEqual(['h1', 'h2']);
    t.say('h2');
    expect(bag(t)).toEqual([ANTI]);
    const b = arena(next(t).c, ['AB......'], 'AB');
    const res = hold('jny.undermarches.4');
    const lose = (round: number, type = 'poison', who = 'A'): number => { res.set((s) => { s.round = round; }); const was = res.u(who).hp; res.dice([6, 5]).run((g) => { g.push('prog', { c: { self: res.id('B'), tgt: res.id(who), by: res.id('B'), own: res.id('B'), it: -1, src: -1, ent: 'mon.goblin' }, ps: [{ p: C.rules.get('fx.t.' + type)!.on[0].prog, i: 0 }] }); }); return was - res.u(who).hp; };
    for (const x of ['poison', 'ice', 'fire']) if (!C.rules.has(`fx.t.${x}`)) C.load({ batch: 't', source: '', rules: { [`fx.t.${x}`]: { on: [{ at: 'roundEnd', do: [{ op: 'damage', to: 'tgt', roll: '1d6', type: x as never }] }] } } });
    // 5 is halved to 2, rounded down.
    expect([lose(1), lose(1, 'fire'), lose(2)]).toEqual([2, 5, 5]);
    expect(b.s.units.map((u) => hasRule(b.s, u.id, 'jny.undermarches.4'))).toEqual([false, true]);
  });
  it('jny.undermarches.5 (15363): the other party wins the Setup Roll-off, and a solo party has no winner\'s choice', () => {
    const t = next(both('jny.undermarches.5'));
    expect(battleOf(t.c).setup.carried).toEqual({ rolloff: 1 });
    // Both of them: the automatic wins cancel (11078).
    expect(battleOf(next(both('jny.undermarches.5', [], 5)).c).setup.carried).toBeUndefined();
    expect(battleOf(next(home('jny.undermarches.5')).c).setup.carried).toEqual({ noWinner: [{ side: 0, ent: 'jny.undermarches.5' }] });
  });
  it('jny.undermarches.6 (15364): 4c off one paid service of the Chapel', () => {
    const wounded: F = (c) => { c.parties[0].heroes[0].hero.wounds = 2; };
    const t = home('jny.undermarches.6', [], { f: wounded }).say('town.chirurgeons-care', 'h1');
    expect(t.q).toMatchObject({ at: 'town.price' });
    t.say('mod0');
    // 6c for a Level 1 Hero, less 4c.
    expect(t.p()).toMatchObject({ coins: 18, town: { tap: 3 } });
    // Once only.
    expect(t.say('town.chirurgeons-care', 'h1').p().coins).toBe(12);
    // With 2c in the Treasury the service is possible, and only at the lower price.
    const poor = home('jny.undermarches.6', [], { f: (c) => { wounded(c); c.parties[0].coins = 2; } });
    expect(act(poor, 'town.chirurgeons-care').no).toBeUndefined();
    poor.say('town.chirurgeons-care', 'h1');
    expect(check(poor.c, 'full')).toMatch(/holds 2c/);
    expect(poor.say('mod0').p().coins).toBe(0);
  });
  it('jny.undermarches.6 (15364): the Ironworks too, but no other place, and never in a later Town Phase', () => {
    const t = home('jny.undermarches.6');
    expect(t.p().mods).toEqual([{ k: 'off', n: 4, at: ['the-chapel', 'the-ironworks'], uses: 1, ent: 'jny.undermarches.6' }]);
    expect(db.town.get('town.masterwork-upgrade').at).toBe('the-ironworks');
    // Recruiting is at the Grand Hall, for the full 10c without a question.
    const r = t.say('town.recruit-hero');
    expect([r.q.k, r.p().coins]).toEqual(['draft', 10]);
    const u = next(home('jny.undermarches.6'));
    expect(u.p().mods).toEqual([]);
  });
  it('jny.undermarches.7 (15365): an Antitoxin', () => { const t = home('jny.undermarches.7'); expect([bag(t), t.p().coins]).toEqual([[ANTI], 20]); });
  it('jny.undermarches.8 (15366): one Random Monster Group more, in the next adventure only', () => {
    const t = next(home('jny.undermarches.8'));
    expect(battleOf(t.c).opts.variants).toEqual(['groups:1']);
    expect(battleOf(next(t.dice([20, 6]).win().say('1')).c).opts.variants).toEqual([]);
    // Two parties may both be followed.
    expect(battleOf(next(both('jny.undermarches.8', [], 8)).c).opts.variants).toEqual(['groups:2']);
  });
  it('jny.undermarches.8 (15366): the additional Group is on the board and Resting, and the limit of six stands', () => {
    const def = DEF.of({ opts: { scenario: 'scn.basic-1' } } as never)!, was = { f: def.finalGroups, r: def.random, g: def.groups };
    const lay = (v: string[]): boolean[] => {
      let s = newGame({ seed: 5, mode: 'pve', profile: 'core', scenario: 'scn.basic-1', size: 2, variants: ['sec:none', ...v] }, { parties: [{ side: 0, name: 'A', heroes: heroes(1, 1) }] }).state;
      // Up to the first Hero who is deployed: the Monsters stand by then.
      for (let i = 0; i < 40 && s.ask && s.ask.point !== 'deploy'; i++) s = step(s, { n: s.ask.n, pick: [String(s.ask.ctx.suggest ?? s.ask.options[0].id)] }).state;
      return s.groups.map((g) => g.awake);
    };
    try {
      def.finalGroups = undefined; def.random = [{ fixed: () => [{ mon: 'mon.goblin', n: 1 }] }];
      // 3 Groups for 2 Heroes, beside the 3 of the scenario: there is no room for one more (10.6.4).
      expect([lay([]).length, lay(['groups:1']).length]).toEqual([6, 6]);
      def.groups = undefined;
      const own = lay([]), more = lay(['groups:1']);
      expect(own.length).toBe(3);
      expect(more.length).toBe(own.length + 1);
      expect(more[more.length - 1]).toBe(false);
      expect(lay(['groups:9']).length).toBeLessThanOrEqual(6);
    } finally { def.finalGroups = was.f; def.random = was.r; def.groups = was.g; }
  });
  it('jny.undermarches.9 (15367): Advantage on the first STR or INT Check to interact with something on the battlefield', () => {
    const t = home('jny.undermarches.9');
    expect(asked(t)).toEqual(['h1', 'h2']);
    t.say('h1');
    expect(start(next(t))).toEqual([{ k: 'rule', u: 0, r: 'jny.undermarches.9' }]);
    const b = hold('jny.undermarches.9'), roll = (ab: 'STR' | 'INT' | 'DEX', kind: string, okind: string, ...d: number[]): number => { b.dice(...d.map((r): Roll => [20, r])).run((g) => { runCheck(g, { u: b.id('A'), ab, kind: kind as never, why: 'Test', ent: 'rule.4-3-1', e: { okind } } as never as CheckArgs); }); return b.left; };
    // One die: not DEX, not a Check of another kind, and not something out of the bag.
    expect([roll('DEX', 'interact', 'door', 5), roll('STR', 'climb', '', 5), roll('INT', 'interact', '', 5)]).toEqual([0, 0, 0]);
    expect(roll('STR', 'interact', 'door', 5, 15)).toBe(0);
    // The first one has used it up, for INT as well.
    expect(roll('INT', 'interact', 'lever', 5)).toBe(0);
  });
  it('jny.undermarches.10 (15368): no effect', () => { const t = home('jny.undermarches.10'); expect(t.p()).toMatchObject({ coins: 20, storage: [], next: [], mods: [], town: { tap: 4 } }); expect(start(next(t))).toEqual([]); });
  it('jny.undermarches.11 (15369): +1 on the Initiative roll of Round 1, for the party and not for each Hero', () => {
    const at = (s: State, side: 0 | 1, round: number): number => initBonus({ ...s, round }, side).reduce((n, p) => n + p.n, 0);
    const solo = arena(next(home('jny.undermarches.11')).c, ['AB......'], 'AB').s;
    expect([at(solo, 0, 1), at(solo, 0, 2)]).toEqual([1, 0]);
    const r = arena(next(both('jny.undermarches.11')).c, ['ABCD....'], 'ABCD').s;
    expect([at(r, 0, 1), at(r, 1, 1), at(r, 0, 2)]).toEqual([1, 0, 0]);
  });
  const pack: F = (c) => { c.parties[0].heroes[0].hero.items = [{ e: 'pot.t1.acid', q: 1 }, { e: 'gear.crowbar', q: 1 }]; c.parties[0].heroes[1].hero.items = [{ e: 'pot.t1.antitoxin', q: 1 }]; c.parties[0].heroes[2].hero.items = [{ e: 'pot.t1.cats-eye', q: 1 }]; c.parties[0].storage = [{ e: 'pot.t1.smokestick', q: 1 }]; };
  it('jny.undermarches.12 (15370): 1c, and one random consumable of those that are carried', () => {
    // Neither Storage nor the Bench: two potions. The Crowbar is no consumable (Rope is one since RC531, 3467).
    const t = home('jny.undermarches.12', [[2, 2, 'Stolen Pack']], { lvl: [1, 1, 1], go: ['h1', 'h2'], f: pack });
    expect(t.left).toBe(0);
    expect(t.p().coins).toBe(19);
    expect(t.p().heroes.map((m) => m.hero.items.map((i) => i.e))).toEqual([['pot.t1.acid', 'gear.crowbar'], [], ['pot.t1.cats-eye']]);
    expect(bag(t)).toEqual(['1 pot.t1.smokestick']);
  });
  it('jny.undermarches.12 (15370): what was brought out of the adventure is carried, and with nothing to lose only the coin goes', () => {
    const t = home('jny.undermarches.12', [], { win: [undefined, { lines: [{ why: 'Chest', n: 3, items: [{ e: 'pot.t1.acid', q: 1 }] }] }] });
    expect([t.p().coins, bag(t)]).toEqual([22, []]);
    expect(home('jny.undermarches.12', [], { f: (c) => { c.parties[0].coins = 0; } }).p()).toMatchObject({ coins: 0, storage: [], town: { tap: 4 } });
  });
  it('jny.undermarches.13 (15371): a random Hero passes a STR Check, or begins Slowed until the end of their first activation', () => {
    const str: F = (c) => { for (const m of c.parties[0].heroes) m.hero.ab = [2, 0, 0, 0]; }, dead: Parameters<Camp['win']> = [(u) => { u('h1').luck = 0; u('h2').luck = 0; }];
    // 10 + 2 is 12, and 9 + 2 is not enough.
    expect(home('jny.undermarches.13', [[2, 2], [20, 10, 'STR Check']], { f: str, win: dead }).p().next).toEqual([]);
    const t = home('jny.undermarches.13', [[2, 2], [20, 9, 'STR Check']], { f: str, win: dead });
    expect(t.p().next).toMatchObject([{ hero: 'h2', x: { k: 'cond', c: 'slowed' } }]);
    const b = arena(next(t).c, ['AB......'], 'AB');
    expect([b.u('A').cond.length, b.u('B').cond.map((x) => x.c)]).toEqual([0, ['slowed']]);
    b.start('B').end();
    expect(b.u('B').cond).toEqual([]);
  });
  it('jny.undermarches.14 (15372): 2c', () => { expect(home('jny.undermarches.14').p()).toMatchObject({ coins: 22, storage: [] }); });
  it('jny.undermarches.15 (15373): a Basic Venom', () => { const t = home('jny.undermarches.15'); expect([bag(t), t.p().coins]).toEqual([['1 psn.t1.basic-venom'], 20]); });
  it('jny.undermarches.16 (15374): the setup sequence is told to reveal one treasure marker', () => {
    expect(battleOf(next(home('jny.undermarches.16')).c).setup.carried).toEqual({ treasure: [{ side: 0, ent: 'jny.undermarches.16', n: 1 }] });
  });
  it('jny.undermarches.17 (15375): the setup sequence is told that 2 Heroes may deploy 2" farther forward', () => {
    const t = next(home('jny.undermarches.17'));
    expect(battleOf(t.c).setup.carried).toEqual({ forward: [{ side: 0, ent: 'jny.undermarches.17', n: 2, v: 2 }] });
    expect(battleOf(next(t.dice([20, 6]).win().say('1')).c).setup.carried).toBeUndefined();
  });

  /** An adventure in which these objects were carried out. */
  const out = (l: { name: string; cv?: number; kind?: string; sec?: string }[], o: { grade?: string; cut?: number; lines?: { why: string; n: number; items?: { e: string; q: number }[]; ent?: string }[]; coins?: number; f?: (s: State) => void } = {}): Camp =>
    home('jny.undermarches.18', [], { f: (c) => { c.parties[0].coins = o.coins ?? 20; }, win: [(_, s) => {
      for (const x of l) s.objs.push({ id: s.objs.length, kind: x.kind ?? 'objective', key: x.name, name: x.name, sq: -1, held: -1, gone: true, owner: 0, ...(x.cv ? { cv: x.cv } : {}), x: { out: 1, ...(x.sec ? { sec: x.sec } : {}) } } as never);
      o.f?.(s);
    }, { grade: o.grade ?? 'major', cut: o.cut, lines: o.lines ?? l.filter((x) => x.cv).map((x) => ({ why: x.name, n: x.cv!, ent: x.sec ?? 'scn.undermarches-2' })) }] });
  it('jny.undermarches.18 (15376): 1c is lost if no carried objective was extracted, and loot from a chest is none', () => {
    expect(out([]).p().coins).toBe(19);
    expect(out([{ name: 'Chest', kind: 'loot' }], { lines: [{ why: 'Chest', n: 6 }] }).p().coins).toBe(25);
    expect(out([], { coins: 0 }).p().coins).toBe(0);
  });
  it('jny.undermarches.18 (15376): the party chooses which objective, and pays 1c or loses what it was worth', () => {
    const t = out([{ name: 'Relic', cv: 6 }, { name: 'Idol', cv: 10, sec: 'sec.x' }]);
    expect(t.p().coins).toBe(36);
    expect(t.q).toMatchObject({ at: 'journey.objective', options: [{ label: 'Relic', note: '6c' }, { label: 'Idol', note: '10c' }] });
    t.say('1');
    expect(t.q.at).toBe('outcome.pay');
    expect(new Camp(t.c).say('pay').p().coins).toBe(35);
    expect(t.say('no').p().coins).toBe(26);
    expect(t.c.adv!.result!.facts.carried).toMatchObject([{ name: 'Relic' }, { name: 'Idol', lost: 1 }]);
  });
  it('jny.undermarches.18 (15376): items granted for it leave Storage, and what the party had before stays', () => {
    const t = out([{ name: 'Relic', cv: 6 }], { lines: [{ why: 'Relic', n: 6, ent: 'scn.undermarches-2', items: [{ e: 'pot.t1.acid', q: 2 }] }, { why: 'Chest', n: 3, items: [{ e: 'pot.t1.antitoxin', q: 1 }] }] });
    expect(bag(t)).toEqual(['2 pot.t1.acid', ANTI]);
    t.say('no');
    expect([t.p().coins, bag(t)]).toEqual([23, [ANTI]]);
  });
  it('jny.undermarches.18 (15376): after a costly victory only what was really paid for it is taken', () => {
    // 10 + 7 = 17, three quarters of it are 12. Without the 10 it would have been 5.
    const t = out([{ name: 'Relic', cv: 10 }], { grade: 'costly', cut: 5, lines: [{ why: 'Relic', n: 10, ent: 'scn.undermarches-2' }, { why: 'Goblin', n: 7 }] });
    expect(t.p().coins).toBe(32);
    expect(t.say('no').p().coins).toBe(25);
  });
  it('jny.undermarches.18 (15376): with an empty Treasury nobody can pay, and the objective is lost', () => {
    const t = out([{ name: 'Relic' }], { coins: 0 });
    expect(t.q.at).toBe('town.act');
    expect(t.p().coins).toBe(0);
    expect(t.c.adv!.result!.facts.carried).toMatchObject([{ lost: 1 }]);
  });
  it('jny.undermarches.19 (15377): 4c off one action of the Arcane Spire, and nothing off the Chapel', () => {
    const t = home('jny.undermarches.19', [], { f: (c) => { c.parties[0].heroes[0].hero.wounds = 1; } });
    expect(t.p().mods).toEqual([{ k: 'off', n: 4, at: ['the-arcane-spire'], uses: 1, ent: 'jny.undermarches.19' }]);
    expect(['town.scribe-scroll', 'town.research-power', 'town.transcribe-lore'].map((x) => db.town.get(x).at)).toEqual(['the-arcane-spire', 'the-arcane-spire', 'the-arcane-spire']);
    expect(t.say('town.chirurgeons-care', 'h1').p().coins).toBe(14);
  });
  it('jny.undermarches.20 (15378): 3c and one roll on the Tier 1 Scrolls', () => {
    const t = home('jny.undermarches.20', [[2, 1, 'Scrolls'], [20, 1, 'Scrolls']]);
    expect([t.p().coins, t.p().storage.length, t.left]).toEqual([23, 1, 0]);
    expect(db.scrolls.get(t.p().storage[0].e).tier).toBe(1);
  });
});

describe('the Pale City', () => {
  it('jny.pale-city.1 (15384): 3 TAP in the next Town Phase alone', () => {
    const t = home('jny.pale-city.1');
    expect(t.p().town!.tap).toBe(3);
    expect(next(t).dice([20, 6]).win().say('0').p().town!.tap).toBe(4);
  });
  it('jny.pale-city.2 (15385): one random Hero has lost 1d6 HP', () => {
    const t = home('jny.pale-city.2', [[2, 1, 'Icefall'], [6, 6, 'Icefall']]);
    expect(next(t).state().units.map((u) => u.hpMax - u.hp)).toEqual([6, 0]);
  });
  it('jny.pale-city.3 (15386): 2c and a Healing Potion', () => { const t = home('jny.pale-city.3'); expect([t.p().coins, bag(t)]).toEqual([22, [HEAL]]); });
  it('jny.pale-city.4 (15387): 4c off one paid Chapel service, and not at the Ironworks', () => {
    const t = home('jny.pale-city.4', [], { f: (c) => { c.parties[0].heroes[0].hero.wounds = 1; } }).say('h2');
    expect(t.p().mods).toEqual([{ k: 'off', n: 4, at: ['the-chapel'], uses: 1, ent: 'jny.pale-city.4' }]);
    t.say('town.chirurgeons-care', 'h1');
    expect(t.say('mod0').p().coins).toBe(18);
  });
  it('jny.pale-city.4 (15387): +1 on the next SPI Check against Frightened, in whatever adventure it comes', () => {
    const t = home('jny.pale-city.4', [], { lvl: [1, 1, 1], go: ['h1', 'h2'] });
    expect(asked(t)).toEqual(['h1', 'h2']);
    t.say('h2');
    expect(t.p().boons).toEqual([{ ent: 'jny.pale-city.4', name: 'Chapel of Saint Cael', r: 'jny.pale-city.4', hero: 'h2' }]);
    // An adventure at home, and one without such a Check, do not use it.
    next(t, ['h1', 'h3']);
    expect(start(t)).toEqual([]);
    next(t.dice([20, 6]).win().say('1'));
    expect(start(t)).toEqual([{ k: 'rule', u: 1, r: 'jny.pale-city.4' }]);
    const b = arena(t.c, ['AB......'], 'AB'), total = (ab: 'SPI' | 'STR', against: string[]): number => { b.dice([20, 5]).run((g) => { runCheck(g, { u: b.id('B'), ab, kind: 'check', why: 'Test', ent: 'cond.frightened', e: { resists: against } } as never as CheckArgs); }); return Number((b.last.filter((e) => e.t === 'check').pop() as unknown as { total: number }).total); };
    const spi = t.m('h2').hero.ab[3], str = t.m('h2').hero.ab[0];
    expect([total('SPI', ['charmed']), total('STR', ['frightened']), total('SPI', ['frightened']), total('SPI', ['frightened'])]).toEqual([5 + spi, 5 + str, 6 + spi, 5 + spi]);
    // Used: the campaign forgets it.
    const used = b.u('B').used;
    t.dice([20, 6]).win((u) => { Object.assign(u('h2').used, used); });
    expect(t.p().boons).toEqual([]);
  });
  it('jny.pale-city.5 (15388): the party wins the Setup Roll-off, and a solo party rolls two Core Scenarios and chooses', () => {
    expect(battleOf(next(both('jny.pale-city.5')).c).setup.carried).toEqual({ rolloff: 0 });
    const t = again(home('jny.pale-city.5')).dice([6, 3, 'Core Scenario'], [6, 5, 'Core Scenario'], [10, 5, 'Event']).go('h1', 'h2').say('mire');
    expect(t.q).toMatchObject({ at: 'scenario', options: [{ id: 'scn.mire-3' }, { id: 'scn.mire-5' }] });
    expect(battleOf(t.say('scn.mire-5').c).opts.scenario).toBe('scn.mire-5');
  });
  it('jny.pale-city.6 (15389): one random Hero begins Slowed until the end of their first activation, without a Check', () => {
    const b = arena(next(home('jny.pale-city.6', [[2, 1, 'Bitter Exposure']])).c, ['AB......'], 'AB');
    expect([b.u('A').cond.map((x) => x.c), b.u('B').cond]).toEqual([['slowed'], []]);
    expect(b.start('A').end().u('A').cond).toEqual([]);
  });
  it('jny.pale-city.7 (15390): a chosen Hero is Resistant to ice in Round 1', () => {
    const t = home('jny.pale-city.7');
    expect(asked(t)).toEqual(['h1', 'h2']);
    expect(start(next(t.say('h1')))).toEqual([{ k: 'rule', u: 0, r: 'jny.pale-city.7' }]);
    const b = hold('jny.pale-city.7'), lose = (round: number, type: string): number => { b.set((s) => { s.round = round; }); const was = b.u('A').hp; b.dice([6, 5]).run((g) => { g.push('prog', { c: { self: b.id('B'), tgt: b.id('A'), by: b.id('B'), own: b.id('B'), it: -1, src: -1, ent: 'mon.goblin' }, ps: [{ p: C.rules.get(`fx.t.${type}`)!.on[0].prog, i: 0 }] }); }); return was - b.u('A').hp; };
    expect([lose(1, 'ice'), lose(1, 'poison'), lose(2, 'ice')]).toEqual([2, 5, 5]);
  });
  it('jny.pale-city.8 (15391): 1c is lost, and never more than there is', () => {
    expect(home('jny.pale-city.8').p().coins).toBe(19);
    expect(home('jny.pale-city.8', [], { f: (c) => { c.parties[0].coins = 0; } }).p().coins).toBe(0);
  });
  it('jny.pale-city.9 (15392): a chosen Hero has 1 Luck Point more, also above the maximum', () => {
    expect(next(home('jny.pale-city.9').say('h2')).state().units.map((u) => u.luck - u.luckMax)).toEqual([0, 1]);
  });
  it('jny.pale-city.10 (15393): no effect', () => { const t = home('jny.pale-city.10'); expect(t.p()).toMatchObject({ coins: 20, storage: [], next: [], mods: [], town: { tap: 4 } }); });

  const calm: Parameters<Camp['win']> = [(u) => { u('h1').luck = 0; u('h2').luck = 0; }];
  it('jny.pale-city.11 (15394): a Hero who fails the SPI Check has Heard the Song until Town removes it', () => {
    const f: F = (c) => { for (const m of c.parties[0].heroes) m.hero.ab = [0, 0, 0, 2]; };
    expect(home('jny.pale-city.11', [[20, 10, 'SPI Check']], { f, win: calm }).say('h1').m('h1').marks).toEqual([]);
    const t = home('jny.pale-city.11', [[20, 9, 'SPI Check']], { f, win: calm });
    expect(asked(t)).toEqual(['h1', 'h2']);
    t.say('h2');
    expect(t.p().heroes.map((m) => m.marks)).toEqual([[], [{ r: SONG, name: 'Heard the Song' }]]);
    const b = arena(next(t).c, ['AB......'], 'AB');
    for (const u of [0, 1]) b.dice([20, 5]).run((g) => { runCheck(g, { u, ab: 'SPI', kind: 'check', why: 'Test', ent: 'cond.frightened' } as never as CheckArgs); });
    expect(b.evs('check').slice(-2).map((e) => (e as unknown as { total: number }).total)).toEqual([7, 6]);
    // It does not end with the adventure.
    expect(t.dice([20, 6]).win().m('h2').marks).toHaveLength(1);
  });
  it('jny.pale-city.11 (15394): a second copy changes nothing, and The Bell\'s Tongue in hand keeps the song out', () => {
    const bell = [...C.names.entries()].find(([, n]) => n === "The Bell's Tongue")![0];
    const t = home('jny.pale-city.11', [[20, 1, 'SPI Check']], { win: calm, f: (c) => { c.parties[0].heroes[0].marks = [{ r: SONG, name: 'Heard the Song' }]; } }).say('h1');
    expect(t.m('h1').marks).toHaveLength(1);
    const u = home('jny.pale-city.11', [[20, 1, 'SPI Check']], { win: calm, f: (c) => { c.parties[0].heroes[0].hero.items = [{ e: bell, q: 1, slot: 'main' }]; } }).say('h1');
    expect(u.m('h1').marks).toEqual([]);
  });
  it('jny.pale-city.11 (15394): one random hidden hazard is revealed when the battle begins, whoever passes the Check', () => {
    const t = next(home('jny.pale-city.11', [[20, 20, 'SPI Check']], { win: calm }).say('h1')), b = battleOf(t.c), was = SETUP.build;
    const lay = (n: number): State => { try { SETUP.build = (s) => { s.units.forEach((u, i) => stand(s, u, i * 2)); const g = { s, emit: () => {} } as never; for (let i = 0; i < n; i++) addObj(g, { at: 60 + i * 3, kind: 'hazard', name: `Plate ${i}`, secret: 'fire' }); addObj(g, { at: 90, kind: 'chest', name: 'Chest', secret: 'gold' }); }; return newGame({ ...b.opts, scenario: 'test' }, { ...b.setup, map: board(['........']) }).state; } finally { SETUP.build = was; } };
    const open = (s: State): string[] => s.objs.filter((o) => !o.known).map((o) => o.name);
    expect(open(lay(3))).toHaveLength(1);
    expect(open(lay(3))[0]).toMatch(/Plate/);
    // No hidden hazard: nothing, and the chest stays as it is.
    expect(open(lay(0))).toEqual([]);
  });
  it('jny.pale-city.12 (15395): the first Burning, Poisoned, or Frightened is ignored, and no other condition', () => {
    const t = home('jny.pale-city.12');
    expect(asked(t)).toEqual(['h1', 'h2']);
    expect(start(next(t.say('h2')))).toEqual([{ k: 'rule', u: 1, r: 'jny.pale-city.12' }]);
    const b = hold('jny.pale-city.12'), give = (c: string): string[] => { b.run((g) => { addCond(g, g.s.units[b.id('A')], c as never, { by: b.id('B'), until: { t: 'adventure' }, ...(c === 'poisoned' ? { d: 4 } : {}), ...(c === 'frightened' ? { of: b.id('B') } : {}) }); }); return b.u('A').cond.map((x) => x.c); };
    expect(give('slowed')).toEqual(['slowed']);
    expect(give('frightened')).toEqual(['slowed']);
    // Once for all three, and it leaves no immunity behind.
    expect(give('frightened')).toEqual(['slowed', 'frightened']);
    expect(give('poisoned')).toEqual(['slowed', 'frightened', 'poisoned']);
    for (const c of ['burning', 'poisoned']) { const x = hold('jny.pale-city.12'); x.run((g) => { addCond(g, g.s.units[x.id('A')], c as never, { by: -1, d: 6, until: { t: 'adventure' } }); }); expect(x.u('A').cond).toEqual([]); }
  });
  it('jny.pale-city.13 (15396): -1 on the first attack damage roll of one random Hero, and on no later one', () => {
    const t = home('jny.pale-city.13', [[2, 2, 'Frostbitten Fingers']]);
    expect(start(next(t))).toEqual([{ k: 'rule', u: 1, r: 'jny.pale-city.13' }]);
    const b = table({ rows: ['AB......'], who: { A: { plain: [3, 0, 0, 0], rules: ['jny.pale-city.13'], ap: 6, rec: { items: [{ e: 'wpn.longsword', q: 1 }] } }, B: { m: 'mon.goblin', hp: 60, av: 0 } } });
    const hit = (): number => { const was = b.u('B').hp; b.start('A').dice([10, 5, 'Longsword']).act('attack:0', 'B').end().free().round(); return was - b.u('B').hp; };
    const one = hit(), two = hit();
    expect(two - one).toBe(1);
  });
  it('jny.pale-city.14 (15397): one Tier 1 or 2 potion at half its price, which cannot be sold', () => {
    const t = home('jny.pale-city.14'), of = t.q.options.filter((o) => o.id !== 'none');
    expect(t.q.at).toBe('outcome.buy');
    expect(of.every((o) => o.id.startsWith('pot.'))).toBe(true);
    expect(new Set(of.map((o) => db.potions.get(o.id).tier))).toEqual(new Set([1, 2]));
    const p = db.potions.all.find((x) => x.tier === 1 && x.cost! % 2 === 1)!;
    t.say(p.id);
    expect(t.p()).toMatchObject({ coins: 20 - (p.cost! + 1) / 2, storage: [{ e: p.id, q: 1, noSale: 1 }] });
    expect(t.q.at).toBe('town.act');
    expect(home('jny.pale-city.14').say('none').p()).toMatchObject({ coins: 20, storage: [] });
    expect(home('jny.pale-city.14', [], { f: (c) => { c.parties[0].coins = 0; } }).q.options.filter((o) => !o.no).map((o) => o.id)).toEqual(['none']);
  });
  it('jny.pale-city.15 (15398): the first Monster of the first Group that wakes deals 1 less with their first attack that damages', () => {
    const t = next(home('jny.pale-city.15'));
    expect(start(t)).toEqual([{ k: 'global', r: 'jny.pale-city.15' }]);
    const mk = (): Table => { const b = table({ rows: ['.AB..C..', '........', '.......D'], who: { A: { plain: [0, 0, 0, 0], hp: 60, av: 0 }, B: { m: 'mon.goblin', group: 1, asleep: true }, C: { m: 'mon.goblin', group: 1, asleep: true }, D: { m: 'mon.goblin', group: 2, asleep: true } } }); return b.set((s) => { s.global.push({ r: 'jny.pale-city.15', id: s.nextId++, own: -1 }); s.parties[0]!.x['jny.pale-city.15'] = 1; }); };
    const has = (b: Table): string[] => ['B', 'C', 'D'].filter((x) => hasRule(b.s, b.id(x), 'fx.camp-journey-2.patrol'));
    const b = mk();
    b.run((g) => { wakeGroup(g, 1, 'test'); }); b.run((g) => { wakeGroup(g, 2, 'test'); });
    expect(has(b)).toEqual([]);
    // A Group that woke later is not meant, even if it acts before the other.
    b.run((g) => { g.fire('actStart', { u: b.id('D') }); }); expect(has(b)).toEqual([]);
    b.run((g) => { g.fire('actStart', { u: b.id('C') }); }); expect(has(b)).toEqual(['C']);
    b.run((g) => { g.fire('actStart', { u: b.id('B') }); }); expect(has(b)).toEqual(['C']);
    // The damage: one less, once.
    const c = mk(), took: number[] = [];
    c.run((g) => { wakeGroup(g, 1, 'test'); });
    for (let i = 0; i < 2; i++) { const was = c.u('A').hp; c.free().dice([4, 3, 'Jagged Blade']); try { c.start('B'); } catch (e) { throw new Error(`goblin: ${(e as Error).message}`); } took.push(was - c.u('A').hp); c.round(); }
    expect(took[1] - took[0]).toBe(1);
  });
  it('jny.pale-city.16 (15399): a Holy Water and 1c', () => { const t = home('jny.pale-city.16'); expect([t.p().coins, bag(t)]).toEqual([21, ['1 gear.holy-water']]); });
  it('jny.pale-city.17 (15400): once everyone stands, up to 2 Heroes redeploy by up to 2"', () => {
    const t = next(home('jny.pale-city.17', [], { lvl: [1, 1, 1] }), ['h1', 'h2', 'h3']), b = battleOf(t.c), was = SETUP.build;
    try { SETUP.build = (s) => s.units.forEach((u, i) => stand(s, u, 5 * 24 + 5 + i)); const s = newGame({ ...b.opts, scenario: 'test' }, { ...b.setup, map: board(Array.from({ length: 12 }, () => '............')) }).state;
      let r: { state: State } = { state: s };
      const say = (x: string): void => { r = step(r.state, { n: r.state.ask!.n, pick: [x] }); };
      expect(r.state.ask).toMatchObject({ side: 0, options: [{ id: 'u:0' }, { id: 'u:1' }, { id: 'u:2' }, { id: 'none' }] });
      say('u:0');
      const l = r.state.ask!.options.map((o) => Number(o.id.slice(3)) - (5 * 24 + 5));
      // Two squares away, but not three, and not onto a friend.
      expect([l.includes(-2), l.includes(-3), l.includes(1), l.includes(-48), l.includes(-50)]).toEqual([true, false, false, true, false]);
      say(`sq:${5 * 24 + 3}`);
      expect(r.state.units[0].sq).toBe(5 * 24 + 3);
      expect(r.state.ask!.options.map((o) => o.id)).toEqual(['u:1', 'u:2', 'none']);
      say('u:2'); say(`sq:${7 * 24 + 7}`);
      expect(r.state.units[2].sq).toBe(7 * 24 + 7);
      expect(r.state.ask?.ent).not.toBe('jny.pale-city.17');
    } finally { SETUP.build = was; }
  });
  const cold: F = (c) => { for (const m of c.parties[0].heroes) m.hero.ab = [2, 0, 0, 0]; };
  it('jny.pale-city.18 (15401): a random Hero passes a STR Check or has 1 Wound, which the Chapel removes once for 0 TAP and the normal price', () => {
    expect(home('jny.pale-city.18', [[2, 1], [20, 10, 'STR Check']], { f: cold, win: calm }).p()).toMatchObject({ mods: [], heroes: [{ hero: { wounds: 0 } }, { hero: { wounds: 0 } }] });
    const t = home('jny.pale-city.18', [[2, 1], [20, 9, 'STR Check']], { f: (c) => { cold(c); c.parties[0].heroes[1].hero.wounds = 2; }, win: calm });
    expect(t.m('h1').hero.wounds).toBe(1);
    // Someone else pays TAP as always.
    t.say('town.chirurgeons-care', 'h2');
    expect(t.p()).toMatchObject({ coins: 14, town: { tap: 3 } });
    // Even with no TAP left it is on offer.
    t.set((c) => { c.parties[0].town!.tap = 0; c.stack = [{ op: 'phase', v: { id: 'town', did: { start: 1 }, q: [] } }, { op: 'town.act', v: { side: 0 } }]; c.ask = null; }).run(() => {});
    expect(act(t, 'town.chirurgeons-care').no).toBeUndefined();
    t.say('town.chirurgeons-care');
    expect(check(t.c, 'h2')).toMatch(/1 TAP/);
    t.say('h1');
    expect(t.p()).toMatchObject({ coins: 8, town: { tap: 0 } });
    expect(t.m('h1').hero.wounds).toBe(0);
    expect(act(t, 'town.chirurgeons-care').no).toMatch(/1 TAP/);
  });
  it('jny.pale-city.18 (15401): the third Wound kills, the party keeps the gear, and nothing is left to heal', () => {
    const t = home('jny.pale-city.18', [[2, 1], [20, 2, 'STR Check']], { f: (c) => { cold(c); c.parties[0].heroes[0].hero.wounds = 2; c.parties[0].heroes[0].hero.items = [{ e: 'gear.rope', q: 1 }]; }, win: calm });
    expect(t.p().heroes.map((m) => m.hero.id)).toEqual(['h2']);
    expect(t.p()).toMatchObject({ mods: [], storage: [{ e: 'gear.rope', q: 1 }], dead: [{ m: { hero: { id: 'h1' } } }] });
  });
  it('jny.pale-city.19 (15402): the first Guild of Keys action costs 0 TAP, the second costs 1', () => {
    const was = { ...ACTIONS }, run = { no: () => null, run: (k: never, f: never) => { if (!toll(k, f, 'town.map-room', 0)) return false as const; } };
    try {
      Object.assign(ACTIONS, { 'town.map-room': run });
      const t = home('jny.pale-city.19').say('town.map-room');
      expect(t.p().town!.tap).toBe(4);
      expect(t.say('town.map-room').p().town!.tap).toBe(3);
    } finally { for (const x in ACTIONS) if (!was[x]) delete ACTIONS[x]; Object.assign(ACTIONS, was); }
    expect(home('jny.pale-city.19', [], { f: (c) => { c.parties[0].heroes[0].hero.wounds = 1; } }).say('town.chirurgeons-care', 'h1').p().town!.tap).toBe(3);
  });
  it('jny.pale-city.20 (15403): 4c', () => { expect(home('jny.pale-city.20').p()).toMatchObject({ coins: 24, storage: [] }); });
  it('all 40 results are there, and none of them needs a Hero who is not', () => {
    for (const at of ['undermarches', 'pale-city']) for (let n = 1; n <= 20; n++) {
      expect(JOURNEYS[`jny.${at}.${n}`], `jny.${at}.${n}`).toBeDefined();
      const none = Camp.at('solo', [1]).dice([6, 2], [10, 5], [20, n, 'Journey']).say(at).free();
      none.set((c) => { c.script = [[20, n, 'Journey'], ...(n === 20 && at === 'undermarches' ? [[2, 2, 'Scrolls'], [20, 1, 'Scrolls']] as Roll[] : [])]; c.at = 0; }).win((u) => { u('h1').at = 'dead'; });
      if (none.q.at === 'outcome.buy') none.say('none');
      expect(none.q.at, `jny.${at}.${n}`).toBe('town.act');
    }
  });
});
