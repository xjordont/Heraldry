// The independent audit of camp-core: what a careless reading of 15019 to 15301 gets wrong. The numbers in brackets are lines of the book.
import { beforeAll, describe, expect, it } from 'vitest';
import type { Db } from '../../src/data/load.ts';
import { advance, battleOf, check, newCampaign, openCampaign, type Campaign, type Gear, type Roll } from '../../src/campaign/index.ts';
import { fallback } from '../../src/campaign/core.ts';
import { audit, Camp } from '../../src/campaign/bench.ts';
import { newGame, step } from '../../src/engine/index.ts';
import type { State } from '../../src/engine/types.ts';
import { HOOKS } from '../../src/campaign/outcomes.ts';
import { addCond } from '../../src/engine/unit.ts';
import { addObj } from '../../src/scenarios/objects.ts';
import { legal, ready, table } from '../kit.ts';

let db: Db;
beforeAll(async () => { db = await ready(); expect(openCampaign(db)).toEqual([]); });
type Party = Campaign['parties'][0];
/** A solo party before its first battle in Greenmark, with this Expedition Event. */
const field = (lvl: number[], f: (p: Party, c: Campaign) => void = () => {}, event = 5, ...more: Roll[]): Camp => Camp.at('solo', lvl, (c) => f(c.parties[0], c)).dice([6, 1, 'Core Scenario'], [10, event, 'Event'], ...more).go(...lvl.slice(0, 4).map((_, i) => `h${i + 1}`)).say('greenmark');
const home = (n = 10): Roll => [20, n, 'Journey'];
const dead = (u: { at: string; hp: number }): void => { u.at = 'dead'; u.hp = 0; };
/** The ledger of a party that began with 20 Coins outside of it. */
const even = (t: Camp, was = 20, side = 0): void => { expect(t.sum(side)).toBe(t.p(side).coins - was); };
/** A rival campaign up to its Town Phases. */
const race = (f: (p: Party) => void, end: Parameters<Camp['win']>[0] = () => {}): Camp => Camp.at('rival', [1, 1], (c) => { c.parties.forEach(f); }, [6, 1, 'Climate'], [6, 1, 'Core Scenario'], [10, 5], [10, 5]).dice(home(), home()).win(end);
const recruit = (t: Camp): Camp => { t.free().say('town.recruit-hero'); return t.say({ draft: { quick: {} } }); };

describe('the course of a campaign', () => {
  it('audit rule.11-1-1, rule.11-1-5.triumph, rule.11-1.campaign-reference (15063, 15212, 15660): both parties finish their Town Phases, a shared victory is one, and the dead do not share', () => {
    const four = ['comp.the-vault', 'comp.the-barracks', 'comp.the-armoury', 'comp.the-apothecary'], t = race((p) => { p.comps = [...four]; p.coins = 290; }, (u) => dead(u('h2')));
    const build = (): void => { t.say('comp.the-war-room'); expect(t.c.over).toBeNull(); expect(t.p(t.q.side).coins).toBe(0); };
    expect(t.q.side).toBe(0); build(); t.say('end'); expect([t.c.over, t.q.side]).toEqual([null, 1]); build(); t.say('end');
    expect(t.c.over).toMatchObject({ winners: [0, 1] }); expect(t.c.log.filter((x) => x.k === 'fate').map((x) => x.hero)).toEqual(['h1', 'r1', 'r2']);
    even(t, 290); even(t, 290, 1);
  });
  it('audit rule.11-1-3, rule.11-1-3.starting-roster, rule.11-1-3.starting-treasury-and-storage, rule.11-1-3.starting-stronghold, rule.11-1-3.no-starting-hirelings-or-summons, rule.11-1-3.solo-and-cooperative-campaigns, rule.11-1-3.matched-play-parity (15077 to 15141): the ledger alone gives the starting Treasury, and both rivals begin alike', () => {
    for (const mode of ['solo', 'rival'] as const) for (const size of [1, 4]) {
      let c = newCampaign({ seed: 11, mode, size }).state;
      while (c.phase === 'setup') c = advance(c, fallback(c)).state;
      expect(audit(c)).toEqual([]);
      for (const p of c.parties) { expect([p.heroes.length, p.active.length, p.comps, p.hirelings, p.dead]).toEqual([size, size, [], [], []]); expect(p.heroes.every((m) => m.hero.lvl === 1 && m.hero.wounds === 0)).toBe(true); expect(p.heroes.some((m) => m.hero.id === p.leader)).toBe(true); if (mode === 'rival') expect(c.log.some((x) => /random creation/.test(x.why ?? ''))).toBe(false); }
    }
    expect(() => newCampaign({ seed: 1, mode: 'solo', size: 5 })).toThrow();
  });
  it('audit rule.11-1-4, rule.11-2, rule.11-2-3 (15145, 15151, 15243): whatever a party does, every Coin and every Wound has its line after every single step', () => {
    for (let seed = 1; seed <= 4; seed++) {
      let x = (seed * 2654435761) >>> 0; const r = (n: number): number => { x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; return x % n; };
      let c = newCampaign({ seed, mode: seed % 3 ? 'solo' : 'rival', size: 1 + r(4) }).state;
      for (let i = 0; i < 260 && !c.over; i++) {
        const q = c.ask!;
        if (q.k === 'battle') c = new Camp(c).win((_, s) => { for (const u of s.units) { if (!r(6)) u.wounds++; if (!r(12)) dead(u); else if (!r(3)) u.at = 'escaped'; } }, { lines: [{ why: 'Chest', n: r(180) }], cut: r(3) ? 0 : 3 }).c;
        else {
          const open = q.options.filter((o) => !o.no).map((o) => o.id); let a = q.k === 'draft' || !open.length ? (q.back ? 'back' : fallback(c)) : [open[r(open.length)]];
          if (check(c, a) !== null) a = fallback(c);
          c = advance(c, a).state;
        }
        expect(audit(c)).toEqual([]);
        for (const p of c.parties) if (p.town) expect(Math.min(p.town.tap, p.town.reserve)).toBeGreaterThanOrEqual(0);
      }
    }
  }, 60_000);
  it('audit rule.11-1-3.persistent-and-per-adventure-elements (15109 to 15129): a Wound and an injury go along, lost HP, NRG, and Luck do not', () => {
    const t = field([3, 3]).dice(home()).win((u) => { const a = u('h1'); a.hp = 1; a.nrg = 0; a.luck = 0; a.wounds = 1; a.injuries = [4]; });
    t.say('end').dice([6, 2, 'Core Scenario'], [10, 5, 'Event']).go('h1', 'h2').say('greenmark'); const u = t.state().units[0], v = field([3, 3]).state().units[0];
    expect([u.wounds, u.injuries, u.luck]).toEqual([1, [4], v.luck]); expect(u.hp).toBe(u.hpMax); expect(u.nrg).toBe(u.nrgMax);
  });
});

describe('Heroes come and go', () => {
  it('audit rule.11-1-2, rule.11-1-5.die, rule.11-1-6 (15167, 15220, 15239): a death record takes no place on the Roster, and once a recruit has filled it nobody can return', () => {
    const t = field([1, 1, 1, 1, 1, 1, 1, 1], (p) => { p.coins = 60; }).dice(home()).win((u) => dead(u('h1')));
    expect([t.p().heroes.length, t.p().dead.length]).toEqual([7, 1]); recruit(t);
    expect([t.p().heroes.length, t.p().coins, t.p().town!.tap]).toEqual([8, 50, 3]); expect(t.q.options.find((o) => o.id === 'town.resurrection')!.no).toMatch(/full/);
    expect(t.q.options.find((o) => o.id === 'town.recruit-hero')!.no).toBeTruthy(); even(t, 60);
  });
  it('audit rule.11-1-6 (15229, 15237): no Coins with a recruit, no sale and no transfer of their issue, and it leaves with them', () => {
    const t = recruit(field([1, 1]).dice(home()).win()), m = t.p().heroes[2], i = m.hero.items.findIndex((x) => x.q > 0); expect(t.p().coins).toBe(10); expect(i).toBeGreaterThanOrEqual(0);
    expect(check(t.c, { order: 'gear', op: 'move', from: m.hero.id, i, to: 'storage' })).toMatch(/issue/); expect(check(t.c, { order: 'gear', op: 'move', from: m.hero.id, i, to: 'h1' })).toMatch(/issue/);
    const was = t.p().storage.length; t.say({ order: 'retire', hero: m.hero.id }); expect([t.p().storage.length, t.p().coins, t.p().vets.length]).toEqual([was, 10, 0]); even(t);
  });
  it('audit rule.11-1-6 (15237): after one adventure in the Active Party the issue is gear like any other, and on the Bench it is not', () => {
    const go = (...ids: string[]): Campaign['parties'][0]['heroes'][0] => { const t = recruit(field([1, 1]).dice(home()).win()), id = t.p().heroes[2].hero.id; t.say('end').dice([6, 2, 'Core Scenario'], [10, 5, 'Event'], home()); t.say(ids.map((x) => (x === 'new' ? id : x))).say('greenmark').win(); return t.m(id); };
    expect((go('h1', 'new').hero.items as Gear[]).some((x) => x.issue)).toBe(false); expect((go('h1', 'h2').hero.items as Gear[]).every((x) => x.issue)).toBe(true);
  });
  it('audit rule.11-1-5, rule.11-1-5.retire, rule.11-1-5.retirement-payout (15177, 15191): half of what the Training to that Level costs, and one Hero in a Town Phase', () => {
    // 3319 to 3327: 16, 24, 32, and so on, 8 more for each Level.
    const pay = [0, 8, 20, 36, 56, 80, 108, 140, 176, 216]; let sum = 0;
    for (let l = 1; l <= 10; l++) {
      if (l > 1) sum += 8 * l; expect(pay[l - 1]).toBe(sum / 2);
      const t = field([l, 1, 1], (p) => { p.heroes[0].hero.items = [{ e: 'wpn.longsword', q: 1, slot: 'main' }]; }).dice(home()).win().say({ order: 'retire', hero: 'h1' });
      expect([t.p().coins, t.p().vets.length, t.p().storage]).toEqual([20 + pay[l - 1], l === 10 ? 1 : 0, [{ e: 'wpn.longsword', q: 1 }]]); expect(check(t.c, { order: 'retire', hero: 'h2' })).toMatch(/already/); even(t);
      // The Party Leader has gone, so a new one is named before the next adventure.
      t.free().say('end'); expect(t.q.at).toBe('leader');
    }
  });
  it('audit rule.11-1-5.die, rule.11-2-3.step-2-resolve-the-fallen (15165, 15285): what a dead Hero had is lost, and whoever comes back has 1 Wound, and comes back once', () => {
    const t = field([2, 1, 1], (p) => { p.coins = 90; p.heroes[0].hero.items = [{ e: 'wpn.longsword', q: 1, slot: 'main' }]; }).dice(home()).win((u) => { const a = u('h1'); a.wounds = 3; dead(a); });
    expect(t.p().storage).toEqual([]); t.say('town.resurrection', 'h1'); expect([t.p().coins, t.p().town!.tap, t.m('h1').hero.wounds, t.m('h1').hero.items]).toEqual([74, 2, 1, []]); even(t, 90); expect(audit(t.c).filter((x) => /Wounds/.test(x))).toEqual([]);
    t.say('end').dice([6, 2, 'Core Scenario'], [10, 5, 'Event'], home()).say(['h1', 'h2', 'h3']).say('greenmark').win((u) => dead(u('h1'))); expect(t.q.options.find((o) => o.id === 'town.resurrection')!.no).toMatch(/once/);
    t.say('end'); expect([t.p().dead, t.p().graves.length]).toEqual([[], 1]);
  });
  it('audit rule.11-1-5.recover-gear (15171): what was taken from the dead comes home with a Hero who left, and is lost with one who did not', () => {
    const go = (at: string): Gear[] => field([1, 1]).dice(home()).win((u) => { dead(u('h2')); u('h1').at = at as never; u('h1').items = [{ e: 'wpn.longsword', q: 1, from: 'hero:h2' }, { e: 'wpn.dagger', q: 1 }] as never; }).m('h1').hero.items as Gear[];
    expect(go('escaped').map((x) => x.e)).toEqual(['wpn.longsword', 'wpn.dagger']); expect(go('in').map((x) => x.e)).toEqual(['wpn.dagger']);
  });
});

describe('the adventure and its Aftermath', () => {
  it('audit rule.11-2-3.step-1-secure-coins-and-loot (15279): only what was secured, once, items to Storage, and a loss that stops at 0c', () => {
    const t = field([1, 1], (p) => { p.coins = 0; }).dice(home()).win(() => {}, { lines: [{ why: 'Chest', n: 9, items: [{ e: 'pot.healing-potion', q: 1 }] }, { why: 'Left behind', n: 50, kept: false }], cut: 3 });
    expect([t.p().coins, t.p().storage]).toEqual([6, [{ e: 'pot.healing-potion', q: 1 }]]); even(t, 0);
    expect(field([1, 1], (p) => { p.coins = 2; }).dice(home(1)).win().p().coins).toBe(0);
  });
  it('audit rule.11-2-3.step-3-journey-home (15299): with nobody of the Active Party alive the Bench is spared, and nothing is rolled for them', () => {
    const t = field([1, 1, 1, 1, 1]).dice(home(2)).win((u) => { for (const h of ['h1', 'h2', 'h3', 'h4']) dead(u(h)); });
    expect([t.left, t.p().next, t.p().heroes.map((m) => m.hero.id)]).toEqual([0, [], ['h5']]);
  });
  it('audit rule.11-2-3.step-3-journey-home (15401): a third Wound on the way home kills, the party keeps the gear, and the Chapel can still help', () => {
    const t = Camp.at('solo', [1, 1], (c) => { const h = c.parties[0].heroes[0].hero; h.ab = [0, 0, 0, 0] as never; h.wounds = 2; h.items = [{ e: 'wpn.dagger', q: 1 }]; }).dice([6, 1, 'Core Scenario'], [10, 5, 'Event'], [20, 18, 'Journey'], [2, 1], [20, 2, 'STR Check']).go('h1', 'h2').say('pale-city').win((u) => { u('h1').luck = 0; });
    expect([t.p().dead.length, t.p().storage.map((x) => x.e), t.p().town!.tap]).toEqual([1, ['wpn.dagger'], 4]); t.say('town.resurrection', 'h1'); expect(t.p().coins).toBe(12); even(t);
  });
  it('audit rule.11-2-2 (15271): the same campaign gives the same battle, and the battle of another adventure is refused', () => {
    const a = field([1, 1]), b = field([1, 1]); expect(battleOf(a.c)).toEqual(battleOf(b.c)); const s = a.state(); s.opts.seed++; s.over = { winner: 0, grade: 'major', why: '', coins: [0, 0] } as never;
    expect(check(a.c, 'x')).toMatch(/battle/);
  });
});

/** The questions of a real setup, up to the first activation. */
const setup = (c: Campaign): { asks: { title: string; options: { id: string }[] }[]; ev: { t: string; why?: string; k?: string; side?: number }[]; s: State } => {
  const b = battleOf(c), first = newGame(b.opts, b.setup), asks: { title: string; options: { id: string }[] }[] = [], ev = [...(first.events ?? [])] as never[]; let s = first.state;
  for (let i = 0; i < 400 && s.ask && s.round < 1; i++) { asks.push(s.ask as never); const r = step(s, legal.fallback(s, s.ask)!); s = r.state; ev.push(...((r.events ?? []) as never[])); }
  return { asks, ev, s };
};
describe('Expedition Events on a real board', () => {
  it('audit rule.11-2-1, exp.8 (15254, 15265): one Monster Group is offered a place up to 4" away, before any Hero is placed', () => {
    const at = (n: number): string[] => setup(field([1, 1], () => {}, n).c).asks.map((x) => x.title), l = at(8), i = l.findIndex((x) => /up to 4" from here/.test(x));
    expect(l.filter((x) => /up to 4" from here/.test(x))).toHaveLength(1); expect(i).toBeLessThan(l.findIndex((x) => /^Place Ash/.test(x))); expect(at(5).some((x) => /up to 4" from here/.test(x))).toBe(false);
  });
  it('audit exp.10 (15267): there are more squares for a Hero, and never farther than 2" from the zone', () => {
    const at = (n: number): Set<string> => new Set(setup(field([1, 1], () => {}, n).c).asks.find((x) => /^Place Ash/.test(x.title))!.options.map((o) => o.id)), near = at(5), far = at(10), sq = (x: string): number[] => { const q = Number(x.replace(/\D/g, '')), w = setup(field([1, 1]).c).s.map.w; return [q % w, Math.floor(q / w)]; };
    expect(far.size).toBeGreaterThan(near.size); const l = [...near].map(sq);
    const w = [...far].filter((x) => !near.has(x)).map(sq); for (const [x, y] of w) expect(Math.min(...l.map(([a, b]) => Math.max(Math.abs(a - x), Math.abs(b - y))))).toBeLessThanOrEqual(2);
  });
  it('audit exp.4 (15261): the rival of whoever is lost wins without a roll', () => {
    const go = (a: number, b: number) => setup(Camp.at('rival', [1, 1], undefined, [6, 1], [6, 1], [10, a], [10, b]).c).ev.filter((e) => e.t === 'scenario' && e.k === 'rolloff').map((e) => e.side);
    expect([go(4, 5), go(5, 4)]).toEqual([[1], [0]]);
  });
  it('audit rule.11-2-1 (15254, 11078): Lost and Delayed for both parties cancel, so that the Setup Roll-off is rolled, once and after both events', () => {
    const rolls = (a: number, b: number): number => { const { c } = Camp.at('rival', [1, 1], undefined, [6, 1], [6, 1], [10, a], [10, b]); expect(battleOf(c).setup.carried?.rolloff).toBe(a === b ? undefined : a === 4 ? 1 : 0); return setup(c).ev.filter((e) => e.t === 'roll' && /^Setup Roll-off/.test(String(e.why))).length; };
    expect(rolls(4, 4)).toBeGreaterThanOrEqual(2);
    expect([rolls(4, 5), rolls(5, 4)]).toEqual([0, 0]);
  });
  it('audit exp.1, exp.9 (15258, 15266): the rules go along with their own party alone', () => {
    const c = Camp.at('rival', [1, 1], undefined, [6, 1], [6, 1], [10, 1], [10, 5]).state(); expect(c.units.map((u) => u.rules.some((r) => r.r === 'exp.1'))).toEqual([true, true, false, false]);
    const o = Camp.at('rival', [1, 1], undefined, [6, 1], [6, 1], [10, 9], [10, 5]).state(); expect([!!o.parties[0]!.x['exp.9'], !!o.parties[1]!.x['exp.9']]).toEqual([true, false]);
  });
  it('audit exp.2 (15259): Foul Weather leaves no choice to a Whispering Arch, and no die is rolled', () => {
    const t = field([1, 1], (p) => { p.next = [{ ent: 'jny.ashlands.16', from: 'journey', x: { k: 'weather', how: 'twice' } }]; }, 2), w = db.weather.all.find((x) => x.climate === 'greenmark' && x.roll[0] === 1)!; expect([battleOf(t.c).opts.weather, t.left, t.q.k]).toEqual([w.id, 0, 'battle']);
  });
  it('audit exp.3, exp.5, exp.7 (15260, 15262, 15264): the chosen Hero alone, for this adventure alone', () => {
    const t = field([1, 1], () => {}, 3); t.dice([4, 4]).say('h2'); const u = t.state().units; expect([u[0].hpMax - u[0].hp, u[1].hpMax - u[1].hp]).toEqual([0, 4]);
    const l = field([1, 1], () => {}, 7).say('h2'), v = l.state().units, w = field([1, 1]).state().units; expect([v[0].luck - w[0].luck, v[1].luck - w[1].luck]).toEqual([0, 1]);
    l.dice(home()).win(); expect(l.p().next).toEqual([]);
  });
  it('audit exp.6 (15263): Tier 1 and 2 at half price rounded up, never sold, and a party without Coins buys nothing', () => {
    const t = field([1, 1], () => {}, 6), x = t.q.options.find((o) => o.id !== 'none' && !o.no)!, n = Number(x.note!.replace('c', '')); t.say(x.id, 'h2');
    expect(t.m('h2').hero.items.filter((i) => i.e === x.id)).toMatchObject([{ noSale: 1 }]); expect(t.p().coins).toBe(20 - n); even(t);
    expect(field([1, 1], (p) => { p.coins = 0; }, 6).q.options.filter((o) => !o.no).map((o) => o.id)).toEqual(['none']);
  });
});

describe('the second audit of rows that their first auditor corrected', () => {
  it('second audit hire.porter (15570): a second relic can be taken once the first is put down, and never before', () => {
    const t = table({ rows: ['.H......', '........'], who: { H: { hire: 'hire.porter', ap: 6 } } }).set((s) => { s.global.push({ r: 'core.bearer', id: s.nextId++, own: -1 }); }).run((g) => { const w = g.s.map.w; addObj(g, { kind: 'relic', name: 'Relic', key: 'one', carry: true, at: w }); addObj(g, { kind: 'relic', name: 'Orb', key: 'two', carry: true, at: w + 1 }); }).start('H');
    const take = (key: string): string => { const o = t.s.objs.find((x) => x.key === key)!; return `interact:${o.id}:${o.acts!.find((x) => x.endsWith('take')) ?? o.acts![0]}`; };
    t.act(take('one')); expect(t.no(take('two'))).not.toBeNull();
t.act('ability:core.bearer#act.place'); expect(t.u('H').carry).toEqual([]); t.act(take('two')); expect(t.u('H').carry).toEqual([t.s.objs.find((x) => x.key === 'two')!.id]);
  });
  it('second audit jny.greenmark.8 (15316): an ignored Bleeding costs no HP, what it changed is worked out anew, and the next one counts', () => {
    const t = table({ rows: ['A.......'], who: { A: { plain: [0, 0, 0, 0], rules: ['jny.greenmark.8'] } } }), bleed = (): void => { t.run((g) => { addCond(g, g.s.units[0], 'bleeding', {}); }); };
    bleed(); expect(t.u('A').cond).toEqual([]); const hp = t.u('A').hp; t.start('A').end(); expect(t.u('A').hp).toBe(hp); bleed(); expect(t.u('A').cond.map((c) => c.c)).toEqual(['bleeding']);
  });
  it('second audit jny.pale-city.4 (15387): with the +1 spent on the way home the next battle knows nothing of it, and unspent it goes along', () => {
    const go = (spend: boolean): boolean => { const t = field([3, 3], (p) => { p.boons = [{ ent: 'jny.pale-city.4', name: 'Chapel of Saint Cael', r: 'jny.pale-city.4', hero: 'h2' }]; }); expect(t.state().units.map((u) => u.rules.some((r) => r.r === 'jny.pale-city.4'))).toEqual([false, true]); if (spend) t.outs([{ o: 'who', how: 'all' }, { o: 'custom', fn: 'audit.second' }, { o: 'check', ab: 'SPI', pass: [], fail: [{ o: 'next', x: { k: 'cond', c: 'frightened' } }] }] as never, 'jny.ashlands.12'); return t.p().boons.length === 1; };
    HOOKS['audit.second'] = (k, f) => { k.below(f).v.that = ['h2']; k.c.script = [[20, 20, 'SPI Check']]; k.c.at = 0; };
    try { expect([go(false), go(true)]).toEqual([true, false]); } finally { delete HOOKS['audit.second']; }
  });
});
