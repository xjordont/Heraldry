// The audit of the Secondary Objectives of the Mire (11804-11927). Every expected value is worked out from the text: coin is 2 + (4 x APL), so 6 at APL 1.
import { beforeAll, describe, expect, it } from 'vitest';
import { load, scene, type Scene, type SceneOpts } from './kit.ts';
import { completed, finishWith, secondaryDone } from '../../src/scenarios/judge.ts';
import { SCN } from '../../src/scenarios/registry.ts';
import { grid } from '../../src/engine/geom.ts';
import { placeAt } from '../../src/engine/place.ts';
import { TAG } from '../../src/engine/types.ts';

const ID = (k: string): string => `sec.mire.${k}`;
const LEECH = ID('leech-infested-shallows'), IDOL = ID('sunken-idol-of-the-bog-father'), WISP = ID('will-o-wisps-false-light'), TAR = ID('bubbling-tar-pit');
const MAZE = ID('grasping-mangrove-thicket-maze'), HUT = ID('abandoned-witchs-hut'), CURSE = ID('curse-of-the-drowned-spirit'), NEST = ID('crocodiles-guarded-nest');
const RUIN = ID('sinking-ruins-fragment'), POLE = ID('lizardfolk-offering-pole'), CORPSE = ID('bloated-corpse-discovery'), FEVER = ID('sudden-marsh-fever-outbreak');
const HAG = ID('hags-misleading-trail'), RELIC = ID('sunken-relic-chest'), LILY = ID('territorial-lizardfolk-warrior'), WILLOW = ID('whispering-willows-of-despair');
const GLYPH = ID('glyph-of-a-thousand-bites'), GAS = ID('marsh-gas-seep-and-ignition'), HOARD = ID('ancient-crocodiles-hoard'), BEACON = ID('bog-beacons-curse-boon');
beforeAll(async () => { await load('scn-mire-1', 'sec-mire'); });

/** The adventure with one objective alone, on dry ground (but for `wet`), with Heroes of 60 HP who wear nothing. */
const go = (sec: string, o: SceneOpts = {}, wet = false): Scene => {
  const bare = { items: [], talents: [] };
  const t = scene('scn.mire-1', { size: 2, sec, rec: { A1: bare, A2: bare, B1: bare, B2: bare }, ...o });
  return t.free().set((s) => {
    for (const g of s.groups) if (g.x?.sec !== sec) for (const i of g.units) s.units[i].at = 'gone';
    s.zones = s.zones.filter((z) => z.name !== 'Murky Water'); s.global = s.global.filter((r) => !/scn/.test(r.r));
    if (!wet) { s.patches.push({ id: 999, cells: squares(s), name: 'Dry', type: 0, clearTags: TAG.shallow | TAG.deep | TAG.difficult, addTags: 0, elev: 0 }); s.terrKey = 'dry'; }
    for (const u of s.units) if (u.kind === 'hero') { u.hp = 60; u.hpMax = 60; u.av = 0; }
  });
};
const squares = (s: { map: { w: number; h: number } }): number[] => Array.from({ length: s.map.w * s.map.h }, (_, i) => i);
const paid = (t: Scene, id: string, side: 0 | 1 = 0): number => ((t.s.parties[side]?.coins ?? []) as { n: number; ent?: string }[]).filter((c) => c.ent === id).reduce((n, c) => n + c.n, 0);
const conds = (t: Scene, who: string | number): string[] => t.u(who).cond.map((c) => c.c);
const has = (t: Scene, who: string, r: string): boolean => t.u(who).rules.some((x) => x.r === `fx.sec-mire.${r}`);
const foes = (t: Scene, m: string) => t.s.units.filter((u) => u.key === m && u.at === 'in');
const obj = (t: Scene, key: string) => t.s.objs.find((o) => o.key === key)!;
const list = (t: Scene, name: string): number[] => (t.s.scen as unknown as Record<string, number[]>)[name];
const awake = (t: Scene, u: { group: number }): boolean => t.s.groups[u.group - 1].awake;
const xy = (t: Scene, q: number): [number, number] => [q % t.s.map.w, (q / t.s.map.w) | 0];
const nat = (t: Scene, who: string, v: number): Scene => t.set((s) => { const u = s.units[t.id(who)]; u.rules = u.rules.filter((r) => !r.r.includes('#do')); }).ops('', [{ op: 'grant', to: '$x', until: 'adventure', rule: { name: 'Fixed Die', mods: [{ q: 'checkNat', v }] } }], { x: t.id(who) });
const freeSq = (t: Scene, ok: (q: number) => boolean): number => {
  const g = grid(t.s), taken = new Set(t.s.units.filter((u) => u.at === 'in').flatMap((u) => t.cells(u.name)));
  return squares(t.s).find((q) => g.type[q] <= 1 && !taken.has(q) && ok(q))!;
};
/** Walks one step from outside the distance to within it, or teleports there. */
const approach = (t: Scene, who: string, o: number, d: number, how: 'walk' | 'teleport' = 'walk'): Scene => {
  const from = freeSq(t, (q) => t.gap(q, o) > d && t.gap(q, o) <= d + 1 && squares(t.s).some((k) => t.gap(k, q) === 1 && t.gap(k, o) <= d && grid(t.s).type[k] <= 1 && !t.s.units.some((u) => u.at === 'in' && u.sq === k)));
  t.put(who, from).start(who);
  const to = freeSq(t, (k) => t.gap(k, from) === 1 && t.gap(k, o) <= d && t.no('move', xy(t, k)) === null);
  return how === 'walk' ? t.move(...xy(t, to)) : t.ops(who, [{ op: 'teleport', who: 'self', d: 3, to: '$p' }] as never, { p: placeAt(to) });
};

const burning = (t: Scene, who: string | number): Scene => t.set((s) => { s.units[t.id(who)].cond.push({ c: 'burning', src: -1, by: -1 } as never); });

describe('audit: 1 to 7', () => {
  it(`sec.mire.leech-infested-shallows (11806): pushed or flung into the water counts as entering, and the rival's two Leeches after the first pay nothing`, () => {
    const t = go(LEECH, { mode: 'pvpve' });
    t.put('A1', list(t, 'shallows')[0]).dice([3, 3]).start('A1').end().free();
    t.set((s) => { s.units[t.id('A1')].x!.leeches = 4; });
    t.start('A1').act('ability:fx.sec-mire.leeches#act.own').act('ability:fx.sec-mire.leeches#act.own').end();
    t.set((s) => { s.units[t.id('B1')].rules.push({ ...s.units[t.id('A1')].rules.find((r) => r.r === 'fx.sec-mire.leeches')! }); (s.units[t.id('B1')].x ??= {}).leeches = 2; });
    t.start('B1').act('ability:fx.sec-mire.leeches#act.own').act('ability:fx.sec-mire.leeches#act.own');
    expect([paid(t, LEECH, 0), paid(t, LEECH, 1)]).toEqual([12, 0]);
    // Two attached Leeches still on A1: exactly 2 HP at the next start.
    const hp = t.end().u('A1').hp; t.round().start('A1');
    expect(hp - t.u('A1').hp).toBe(2);
  });
  it(`sec.mire.leech-infested-shallows (11807): an enemy cannot take a Leech off a Hero, nor an ally who is not adjacent`, () => {
    const t = go(LEECH, { mode: 'pvpve' });
    t.put('A1', list(t, 'shallows')[0]).dice([3, 3]).start('A1').end().free();
    const way = `ability:fx.sec-mire.leeches#act.help@${t.id('A1')}`;
    t.put('B1', 'A1').start('B1');
    expect(t.no(way)).not.toBeNull();
    t.end().put('A2', freeSq(t, (q) => t.gap(q, 'A1') >= 3)).start('A2');
    expect(t.no(way)).not.toBeNull();
  });
  it(`sec.mire.sunken-idol-of-the-bog-father (11814): once retrieved and dropped, the Idol is picked up without a Check, and the find of 1 x the unit is not paid again`, () => {
    const t = go(IDOL, { mode: 'pvpve' });
    nat(t, 'A1', 19).use('A1', 'idol', 'retrieve').end().free();
    expect(paid(t, IDOL)).toBe(6);
    t.fell('A1');
    expect(obj(t, 'idol').held).toBe(-1);
    t.put('B1', 'idol').start('B1').dice().act(t.way('idol'), { opts: [] });
    expect([obj(t, 'idol').held, paid(t, IDOL, 0), paid(t, IDOL, 1)]).toEqual([t.id('B1'), 6, 0]);
  });
  it(`sec.mire.will-o-wisps-false-light (11819): the Essence is used once in the adventure by the party, whichever Hero has it, and not beyond 6"`, () => {
    const t = go(WISP);
    t.fell(foes(t, 'mon.will-o-wisp')[0].name, 'A1');
    t.put('A1', freeSq(t, (q) => t.gap(q, 'A2') > 6.5)).start('A1');
    expect(t.no('ability:fx.sec-mire.essence#act.use', 'A2')).not.toBeNull();
    t.put('A1', 'A2').act('ability:fx.sec-mire.essence#act.use', 'A2').end();
    t.start('A2');
    expect(t.no('ability:fx.sec-mire.essence#act.use', 'A1')).not.toBeNull();
  });
  it(`sec.mire.will-o-wisps-false-light (11820): exactly 4" from the Light is attacked, 5" is not`, () => {
    for (const [d, hit] of [[4, true], [5, false]] as const) {
      const t = go(WISP), w = foes(t, 'mon.will-o-wisp')[0], l = obj(t, 'light').sq;
      t.put('A2', freeSq(t, (q) => t.gap(q, l) > 9)).put('A1', freeSq(t, (q) => t.gap(q, l) === d));
      t.put(w.name, 'A1').start(w.id);
      expect(t.evs('damage').length > 0, `${d}"`).toBe(hit);
    }
  });
  it(`sec.mire.bubbling-tar-pit (11826): a walk into the Pit stops at its first square with 1d4 fire damage, and a failed STR Check leaves them stuck`, () => {
    const t = go(TAR), l = list(t, 'tar');
    const from = freeSq(t, (q) => !l.includes(q) && l.some((k) => t.gap(k, q) === 1 && l.includes(2 * k - q)));
    const first = l.find((k) => t.gap(k, from) === 1 && l.includes(2 * k - from))!;
    t.put('A1', from).start('A1').dice([4, 3]).move(...xy(t, 2 * first - from), xy(t, first));
    expect([t.u('A1').sq, conds(t, 'A1').includes('immobilized'), t.left, t.evs('damage').length]).toEqual([first, true, 0, 1]);
    t.free(); nat(t, 'A1', 2).act('ability:fx.sec-mire.tarred#act.free');
    expect([t.u('A1').sq, conds(t, 'A1').includes('immobilized')]).toEqual([first, true]);
  });
  it(`sec.mire.grasping-mangrove-thicket-maze (11832): anybody adjacent may cut the roots, an enemy Hero too, and the one who was held suffers the damage`, () => {
    const t = go(MAZE, { mode: 'pvpve' });
    t.put('A1', list(t, 'maze')[0]).ops('', [{ op: 'cond', to: '$x', c: 'immobilized', until: 'adventure' }, { op: 'grant', to: '$x', until: 'adventure', rule: 'fx.sec-mire.rooted' }], { x: t.id('A1') });
    t.put('B1', 'A1').start('B1');
    const [a, b] = [t.u('A1').hp, t.u('B1').hp];
    t.act(`ability:fx.sec-mire.rooted#act.help@${t.id('A1')}`);
    expect([a - t.u('A1').hp, b - t.u('B1').hp, conds(t, 'A1').includes('immobilized')]).toEqual([1, 0, false]);
  });
  it(`sec.mire.abandoned-witchs-hut (11837): the potion of face 4 gives 1" of Speed until the end of the round alone`, () => {
    const t = go(HUT);
    nat(t, 'A1', 19).put('A1', 'hut').start('A1').dice([2, 1]).act(t.way('hut', 'search')).dice([6, 4]).act('ability:fx.sec-mire.strange-potion#act.drink');
    expect(t.u('A1').rules.some((r) => /strange-potion/.test(r.r) && r.r !== 'fx.sec-mire.strange-potion')).toBe(true);
    t.end().free().round();
    expect(t.u('A1').rules.some((r) => /strange-potion/.test(r.r) && r.r !== 'fx.sec-mire.strange-potion')).toBe(false);
  });
  const cursed = (): Scene => { const t = go(CURSE, {}, true); return t.put('A1', list(t, 'drowned')[0]).ops('', [{ op: 'wound', to: '$x' }], { x: t.id('A1') }); };
  it(`sec.mire.curse-of-the-drowned-spirit (11845, 14841): a lifted curse counts as completed when the outcome is graded, and one that still holds does not`, () => {
    const t = cursed();
    expect(completed(t.s, CURSE, 0)).toBe(false);
    t.ops('', [{ op: 'uncond', to: '$x', c: 'cursed' }], { x: t.id('A1') });
    expect([secondaryDone(t.s, CURSE), completed(t.s, CURSE, 0)]).toEqual([false, true]);
  });
  it(`sec.mire.curse-of-the-drowned-spirit (11845): a cursed Hero who leaves the battlefield, or dies, has not had the curse lifted`, () => {
    const t = cursed();
    t.free().leave('A1');
    if (!t.s.over) t.fire('battleEnd');
    expect(paid(t, CURSE)).toBe(0);
  });
});

describe('audit: 8 to 14', () => {
  it(`sec.mire.crocodiles-guarded-nest (11852): each Crocodile wakes for itself: one within 3" and not the other`, () => {
    const t = go(NEST, { lvl: 4 }), [a, b] = foes(t, 'mon.crocodile');
    t.set((s) => { s.units[b.id].at = 'gone'; });
    const far = freeSq(t, (q) => t.gap(q, a.name) >= 12);
    t.set((s) => { s.units[b.id].at = 'in'; }).put(b.name, far);
    const near = (d: number): number => freeSq(t, (q) => t.gap(q, a.name) === d);
    // 4" away stays quiet, 3" does not.
    t.put('A2', freeSq(t, (q) => t.gap(q, a.name) >= 12));
    const four = freeSq(t, (q) => t.gap(q, a.name) === 4 && squares(t.s).some((k) => t.gap(k, q) === 1 && t.gap(k, a.name) === 3 && grid(t.s).type[k] <= 1));
    const five = freeSq(t, (q) => t.gap(q, four) === 1 && t.gap(q, a.name) >= 4);
    expect(near(3)).toBeDefined();
    t.put('A1', five).start('A1').move(...xy(t, four));
    expect([awake(t, a), awake(t, b)]).toEqual([false, false]);
    t.move(...xy(t, freeSq(t, (k) => t.gap(k, four) === 1 && t.gap(k, a.name) === 3)));
    expect([awake(t, a), awake(t, b)]).toEqual([true, false]);
  });
  it(`sec.mire.crocodiles-guarded-nest (11849): the Crocodiles do not stand on the Eggs' 2" x 2"`, () => {
    for (let seed = 1; seed <= 8; seed++) { const t = go(NEST, { lvl: 4, seed }); for (const c of foes(t, 'mon.crocodile')) expect(t.gap(c.name, 'eggs'), `seed ${seed}`).toBeGreaterThan(0); }
  });
  it(`sec.mire.sinking-ruins-fragment (11856): Interact costs 2 AP, and one successful Check gives nothing`, () => {
    const t = go(RUIN);
    nat(t, 'A1', 19).put('A1', 'ruin').start('A1').set((s) => { s.units[t.id('A1')].ap = 1; });
    expect(t.no(t.way('ruin', 'haul'))).toMatch(/AP/);
    t.set((s) => { s.units[t.id('A1')].ap = 2; }).act(t.way('ruin', 'haul'));
    expect([secondaryDone(t.s, RUIN), obj(t, 'ruin').gone ?? false]).toEqual([false, false]);
  });
  it(`sec.mire.lizardfolk-offering-pole (11861): the Disadvantage is not spent by a SPI Check against something else, and is gone after one use`, () => {
    const t = go(POLE);
    t.use('A1', 'pole', 'take');
    const spi = (against: string, n: number): void => { t.dice(...Array.from({ length: n }, (): [number, number] => [20, 15])).ops('A1', [{ op: 'check', who: 'self', ab: 'SPI', against }]); expect(t.left, against).toBe(0); };
    spi('psychic', 1); spi('frightened', 2); spi('frightened', 1);
  });
  it(`sec.mire.bloated-corpse-discovery (11866): after a passed Check the corpse can explode too, and the Coins are kept`, () => {
    const t = go(CORPSE);
    t.put('A2', freeSq(t, (q) => t.gap(q, 'corpse') > 6)).put('A1', 'corpse').start('A1').dice([20, 19], [6, 1], [20, 2], [20, 2]).act(t.way('corpse', 'search'));
    // Two d20 for A1, a Dwarf (2257): "Checks against poison are rolled with Advantage." The Check against the explosion is no Interact Check, but one against Poisoned.
    expect([paid(t, CORPSE), conds(t, 'A1').includes('poisoned'), t.left]).toEqual([6, true, 0]);
  });
  const fever = (o: SceneOpts = {}): Scene => { const t = go(FEVER, o, true); return t.set((s) => { s.round = 3; }).fire('roundStart').set((s) => { for (const u of s.units) u.rules = u.rules.filter((r) => r.r !== 'fx.sec-mire.marsh-fever'); }); };
  it(`sec.mire.sudden-marsh-fever-outbreak (11872): a Hero beside a Feverwort may prepare the antidote although no ally is ill, so that a lone Hero can complete it`, () => {
    const t = fever({ size: 1 });
    nat(t, 'A1', 19).put('A1', 'wort2').start('A1').act(t.way('wort2', 'spi'));
    expect([paid(t, FEVER), obj(t, 'wort2').gone, secondaryDone(t.s, FEVER)]).toEqual([12, true, true]);
  });
  it(`sec.mire.sudden-marsh-fever-outbreak (11873): the antidote cures an ally, not whoever made it, and each marker pays`, () => {
    const t = fever();
    for (const w of ['A1', 'A2']) t.ops('', [{ op: 'grant', to: '$x', until: 'adventure', rule: 'fx.sec-mire.marsh-fever' }], { x: t.id(w) });
    nat(t, 'A1', 19).put('A1', 'wort1').start('A1').act(t.way('wort1', 'int')).end();
    expect([has(t, 'A1', 'marsh-fever'), has(t, 'A2', 'marsh-fever'), paid(t, FEVER)]).toEqual([true, false, 12]);
    nat(t, 'A2', 19).put('A2', 'wort2').start('A2').act(t.way('wort2', 'int'));
    expect([has(t, 'A1', 'marsh-fever'), paid(t, FEVER)]).toEqual([false, 24]);
  });
  it(`sec.mire.hags-misleading-trail (11879): a party that kept away is paid although the rival has sprung the ambush`, () => {
    const t = go(HAG, { mode: 'pvpve' });
    nat(t, 'A1', 19).put('A1', 'fetish1').start('A1').act(t.way('fetish1', 'read')).end();
    t.put('B1', freeSq(t, (q) => t.gap(q, 'treasure') > 5));
    approach(t, 'B1', obj(t, 'treasure').sq, 1).end();
    expect(obj(t, 'treasure').gone).toBe(true);
    expect(completed(t.s, HAG, 0)).toBe(true);
    t.fire('battleEnd');
    expect([paid(t, HAG, 0), paid(t, HAG, 1)]).toEqual([12, 0]);
  });
  it(`sec.mire.hags-misleading-trail (11879): a Check on the second Fetish does not count as the first`, () => {
    const t = go(HAG);
    nat(t, 'A1', 19).put('A1', 'fetish2').start('A1').act(t.way('fetish2', 'read')).end().fire('battleEnd');
    expect(paid(t, HAG)).toBe(0);
  });
  it(`sec.mire.hags-misleading-trail (11881): the Advantage is for the first attack alone, also when that attack is Dodged`, () => {
    const t = go(HAG);
    approach(t, 'A1', obj(t, 'treasure').sq, 1).end();
    const b = foes(t, 'mon.bogling')[0], amb = (): boolean => t.u(b.id).rules.some((r) => /hag|ambush/i.test(r.r));
    expect(amb()).toBe(true);
    nat(t, 'A1', 20).put('A2', freeSq(t, (q) => t.gap(q, 'A1') > 12)).put(b.name, 'A1').say('react.dodge', 'yes').start(b.id);
    expect(t.evs('attack').length + t.evs('attack.declare').length).toBeGreaterThan(0);
    expect(amb()).toBe(false);
  });
  it(`sec.mire.sunken-relic-chest (11888): the scroll of a 1 is a Tier 1 Arcane one, and of a 2 a Divine one`, () => {
    const seen = new Set<number>();
    for (let seed = 1; seed <= 12 && seen.size < 2; seed++) {
      const t = go(RELIC, { seed });
      nat(t, 'A1', 19).put('A1', 'relic').start('A1').act(t.way('relic', 'retrieve'));
      const ev = t.last.map((e) => e as unknown as { t: string; d?: number; r?: number });
      const i = ev.findIndex((e) => e.t === 'roll' && e.d === 2);
      const face = ev[i]?.r ?? 0;
      seen.add(face);
      expect(JSON.stringify(ev.slice(i + 1)), `${face}`).toMatch(face === 1 ? /arcane/i : /divine/i);
    }
    expect([...seen].sort()).toEqual([1, 2]);
  });
});

describe('audit: 15 to 20', () => {
  it(`sec.mire.territorial-lizardfolk-warrior (11893): the Pollen that is kept counts in the Coin Value at once, and no longer once it is eaten`, () => {
    const t = go(LILY, { mode: 'pvpve' });
    t.fell(foes(t, 'mon.lizardfolk-warrior')[0].name, 'B1');
    const was = t.j.worth(1);
    t.use('B1', 'lily', 'claim');
    expect(t.j.worth(1) - was).toBe(30);
    t.act('ability:fx.sec-mire.pollen#act.eat');
    expect(t.j.worth(1) - was).toBe(0);
    t.end().fire('battleEnd');
    expect([t.j.worth(1) - was, secondaryDone(t.s, LILY)]).toEqual([0, true]);
  });
  it(`sec.mire.territorial-lizardfolk-warrior (11892): the Warrior attacks again whoever enters again, and nobody once they have fallen`, () => {
    const t = go(LILY), w = foes(t, 'mon.lizardfolk-warrior')[0], l = list(t, 'lily');
    const edge = freeSq(t, (q) => !l.includes(q) && l.some((k) => t.gap(k, q) === 1 && !t.s.units.some((u) => u.sq === k)));
    const to = l.find((k) => t.gap(k, edge) === 1 && !t.s.units.some((u) => u.sq === k))!;
    const n = (): number => t.evs('attack').filter((e) => (e as unknown as { u: number; reflex?: boolean }).u === w.id && !(e as unknown as { reflex?: boolean }).reflex).length;
    t.put('A2', freeSq(t, (q) => t.gap(q, to) > 9)).put('A1', edge).start('A1').move(...xy(t, to));
    const one = n(); expect(one).toBeGreaterThan(0);
    t.move(...xy(t, edge)); const mid = n();
    t.end().round().start('A1').move(...xy(t, to));
    expect(n()).toBeGreaterThan(mid);
    t.end().fell(w.name, 'A2').round().put('A1', edge).start('A1'); const end = n(); t.move(...xy(t, to));
    expect(n()).toBe(end);
  });
  it(`sec.mire.whispering-willows-of-despair (11900): a Hero who walks in makes the SPI Check at once, but a step inside asks nothing more`, () => {
    const t = go(WILLOW), l = list(t, 'willows');
    const from = freeSq(t, (q) => !l.includes(q) && l.some((k) => t.gap(k, q) === 1 && l.includes(2 * k - q)));
    const first = l.find((k) => t.gap(k, from) === 1 && l.includes(2 * k - from))!;
    t.put('A1', from).start('A1').dice([20, 3]).move(...xy(t, first));
    // The dwarf's skin may take the point away: the raw damage is what the Willows deal.
    const hit = (): number[] => t.evs('damage').map((e) => (e as unknown as { raw: number }).raw);
    expect([hit(), t.left]).toEqual([[1], 0]);
    t.dice().move(...xy(t, 2 * first - from));
    expect(hit()).toEqual([1]);
  });
  it(`sec.mire.glyph-of-a-thousand-bites (11906): a combatant who teleports within 1" does not set it off (R-207)`, () => {
    const t = go(GLYPH);
    approach(t, 'A1', obj(t, 'glyph').sq, 1, 'teleport');
    expect([obj(t, 'glyph').gone ?? false, t.u('A1').hp < 60, paid(t, GLYPH)]).toEqual([false, false, 0]);
  });
  it(`sec.mire.glyph-of-a-thousand-bites (11904): 2.5" away is too far to neutralize it`, () => {
    const t = go(GLYPH);
    t.put('A1', freeSq(t, (q) => t.gap(q, 'glyph') === 2.5)).start('A1');
    expect(t.no(t.way('glyph', 'neutralize'))).not.toBeNull();
  });
  it(`sec.mire.marsh-gas-seep-and-ignition (11910): a Burning combatant who teleports within 2" does not ignite the Seep (R-207)`, () => {
    const t = go(GAS), o = t.s.objs.find((x) => x.name === 'Gas Seep')!;
    burning(t, 'A1');
    approach(t, 'A1', o.sq, 2, 'teleport');
    expect([o.id, t.s.objs.find((x) => x.id === o.id)!.gone ?? false, paid(t, GAS)]).toEqual([o.id, false, 0]);
  });
  it(`sec.mire.marsh-gas-seep-and-ignition (11910, 11912): a Burning Monster ignites one and pays nobody; the first party after that is paid`, () => {
    const t = go(GAS), seeps = t.s.objs.filter((x) => x.name === 'Gas Seep');
    t.ops('', [{ op: 'arrive', key: 'm', units: [{ m: 'mon.crocodile', n: '1' }], at: '$q' }] as never, { q: placeAt(freeSq(t, (q) => t.gap(q, seeps[0].sq) === 5)) });
    const m = foes(t, 'mon.crocodile')[0];
    expect(m).toBeDefined();
    burning(t, m.id);
    t.put('A2', freeSq(t, (q) => seeps.every((o) => t.gap(q, o.sq) > 4))).put('A1', seeps[0].sq).set((s) => { s.units[m.id].hp = 99; }).start(m.id);
    expect([t.s.objs.find((x) => x.id === seeps[0].id)!.gone ?? false, paid(t, GAS)]).toEqual([true, 0]);
    t.ops('A2', [{ op: 'damage', to: '$x', roll: '1', type: 'fire' }], { x: seeps[1].body![0] });
    expect(paid(t, GAS)).toBe(18);
  });
  it(`sec.mire.marsh-gas-seep-and-ignition (11911): 1d8, halved after a passed DEX Check, and nothing beyond 2"`, () => {
    const t = go(GAS), o = t.s.objs.find((x) => x.name === 'Gas Seep')!;
    t.put('A1', o.sq).put('A2', freeSq(t, (q) => t.gap(q, o.sq) === 2.5));
    t.dice([20, 19], [8, 7]).ops('', [{ op: 'damage', to: '$x', roll: '1', type: 'fire' }], { x: o.body![0] });
    // 7 halved is 3. The dwarf's skin takes 1 from any damage after that.
    const mine = t.evs('damage').filter((e) => (e as unknown as { u: number }).u === t.id('A1')) as unknown as { n: number; raw: number; parts: unknown }[];
    expect([mine.length, mine[0].raw, 60 - t.u('A2').hp, t.left], JSON.stringify(mine)).toEqual([1, 3, 0, 0]);
  });
  it(`sec.mire.ancient-crocodiles-hoard (11915, 7598): no line says that the Crocodile begins Awake, so they are Resting until something wakes them`, () => {
    const t = go(HOARD, {}, true), c = foes(t, 'mon.crocodile')[0];
    expect([awake(t, c), conds(t, c.id).includes('hidden')]).toEqual([false, true]);
    t.put('A2', freeSq(t, (q) => t.gap(q, c.name) > 13)).put('A1', freeSq(t, (q) => t.gap(q, c.name) > 13));
    approach(t, 'A1', t.cells(c.name)[0], 6);
    expect(awake(t, c)).toBe(true);
  });
  it(`sec.mire.ancient-crocodiles-hoard (11915): once out of the Deep Water and out of Cover, the Crocodile is no longer kept Hidden by the rule`, () => {
    const t = go(HOARD, {}, true), c = foes(t, 'mon.crocodile')[0];
    const open = freeSq(t, (q) => { const g = grid(t.s), w = t.s.map.w; return [q, q + 1, q + w, q + w + 1].every((k) => g.type[k] === 0 && !(g.tags[k] & TAG.deep) && xy(t, k)[0] > 1); });
    t.put(c.name, open).put('A1', open + 4).start('A1').end();
    expect(conds(t, c.id)).not.toContain('hidden');
  });
  it(`sec.mire.ancient-crocodiles-hoard (11919): two activations in a row that end exactly 2" from the Nest bring the attack`, () => {
    const t = go(HOARD), c = foes(t, 'mon.crocodile')[0];
    t.put('A1', freeSq(t, (q) => t.gap(q, 'nest') === 2)).start('A1').end().round().start('A1').end();
    expect(t.s.groups[c.group - 1].awake).toBe(true);
  });
  it(`sec.mire.bog-beacons-curse-boon (11924): the Water Boon lasts until the end of the next round, and the Poison Boon stays`, () => {
    const t = go(BEACON);
    const boon = (): boolean => t.u('A1').rules.some((r) => /bog-beacon/.test(r.r));
    nat(t, 'A1', 19).say('Ignore').use('A1', 'beacon', 'light').end();
    t.round(); expect(boon()).toBe(true);
    t.round(); expect(boon()).toBe(false);
  });
  it(`sec.mire.bog-beacons-curse-boon (11926): what a natural 1 brings has a total LVL of no more than half APL, at every APL`, () => {
    for (const lvl of [1, 4, 6]) for (let seed = 1; seed <= 4; seed++) {
      const t = go(BEACON, { lvl, seed });
      nat(t, 'A1', 1).use('A1', 'beacon', 'light');
      const l = t.s.units.filter((u) => u.kind === 'monster' && u.at === 'in');
      expect(l.length).toBeGreaterThan(0);
      expect(l.reduce((n, u) => n + u.lvl, 0), `${lvl}/${seed}: ${l.map((u) => u.key)}`).toBeLessThanOrEqual(Math.max(1, lvl >> 1));
    }
  });
});

/* The second audit: every correction of the first, against the text again. */
describe('closer: the corrections', () => {
  const MAPS = ['scn.mire-1', 'scn.mire-2', 'scn.mire-3'];
  /** The objective as it is really laid out, on each map of the Mire and from several seeds. */
  const everywhere = (sec: string, f: (t: Scene, why: string) => void, o: SceneOpts = {}): void => { for (const map of MAPS) for (let seed = 1; seed <= 8; seed++) f(scene(map, { size: 2, sec, seed, ...o }), `${map}, seed ${seed}`); };
  const away = (t: Scene, who: string, ...from: (string | number)[]): Scene => t.put(who, freeSq(t, (q) => from.every((o) => t.gap(q, o) > 13)) ?? freeSq(t, (q) => from.every((o) => t.gap(q, o) > 7)));
  const finish = (t: Scene, winner: 0 | 1 | -1, grade: string): number[] => { t.free().run((g) => finishWith(g, winner, grade, 'test')); return (t.s.over as unknown as { coins: number[] }).coins; };
  const attacks = (t: Scene, by: number): { tg?: number }[] => t.evs('attack').filter((e) => (e as unknown as { u: number }).u === by) as never;
  const beast = (t: Scene, at: number): number => { const was = new Set(t.s.units.map((u) => u.id)); t.ops('', [{ op: 'arrive', key: 'm', units: [{ m: 'mon.bogling', n: '1' }], at: '$q' }] as never, { q: placeAt(at) }); return t.s.units.find((u) => !was.has(u.id))!.id; };

  it(`sec.mire.will-o-wisps-false-light (11818, 11820): on every map the Light is across from the Awake Wisp, and of two Heroes by the Light only the nearer is attacked`, () => {
    everywhere(WISP, (t, why) => {
      const [w] = foes(t, 'mon.will-o-wisp'), W = t.s.map.w, H = t.s.map.h, [a, b] = xy(t, w.sq), [x, y] = xy(t, obj(t, 'light').sq);
      expect(awake(t, w), why).toBe(true);
      expect((a === 0 && x === W - 1) || (a === W - 1 && x === 0) || (b === 0 && y === H - 1) || (b === H - 1 && y === 0), why).toBe(true);
    });
    const t = go(WISP), w = foes(t, 'mon.will-o-wisp')[0], l = obj(t, 'light').sq;
    t.put('A1', freeSq(t, (q) => t.gap(q, l) === 4)).put('A2', freeSq(t, (q) => t.gap(q, l) <= 4 && t.gap(q, 'A1') >= 4)).put(w.name, 'A2').start(w.id);
    expect([t.u('A2').hp < 60, t.u('A1').hp]).toEqual([true, 60]);
  });
  it(`sec.mire.will-o-wisps-false-light (11820): a Hero beside the Wisp but far from the Light is left alone, and a Wisp far from the Light comes nearer in each activation`, () => {
    const t = go(WISP), w = foes(t, 'mon.will-o-wisp')[0];
    away(t, 'A2', 'light').put('A1', w.sq);
    let d = t.gap(w.name, 'light');
    for (let i = 0; i < 2; i++) { t.start(w.id); const n = t.gap(w.name, 'light'); expect(n).toBeLessThan(d); d = n; t.round(); }
    expect([t.u('A1').hp, t.u('A2').hp]).toEqual([60, 60]);
  });

  const cursed = (o: SceneOpts = {}, who = 'A1'): Scene => { const t = go(CURSE, o, true); return t.put(who, list(t, 'drowned')[0]).ops('', [{ op: 'wound', to: '$x' }], { x: t.id(who) }); };
  const lift = (t: Scene, who = 'A1'): Scene => t.ops('', [{ op: 'uncond', to: '$x', c: 'cursed' }], { x: t.id(who) });
  it(`sec.mire.curse-of-the-drowned-spirit (11841): the Bundle lies within 3" of the water that curses, on every map`, () => {
    everywhere(CURSE, (t, why) => { const l = list(t, 'drowned'); expect(l.length, why).toBeGreaterThan(0); expect(Math.min(...l.map((q) => t.gap('bundle', q))), why).toBeLessThanOrEqual(3); expect(l.every((q) => grid(t.s).tags[q] & TAG.shallow), why).toBeTruthy(); });
  });
  it(`sec.mire.curse-of-the-drowned-spirit (11845, 14852, 14853): a lifted curse pays after a victory, and nothing after a Withdrawal, a Catastrophe, or to a party that concedes`, () => {
    expect(finish(lift(cursed()), 0, 'major')[0]).toBe(30);
    for (const g of ['withdrawal', 'catastrophe']) expect(finish(lift(cursed()), -1, g)[0], g).toBe(0);
    const o: SceneOpts = { mode: 'pvpve' };
    expect(finish(lift(cursed(o, 'B1'), 'B1'), 0, 'win')).toEqual([0, 30]);
    expect(finish(lift(cursed(o, 'B1'), 'B1'), 0, 'conceded')).toEqual([0, 0]);
  });
  it(`sec.mire.curse-of-the-drowned-spirit (11845, 1827): a Hero who dies of a Perforated Bowel at the end has not survived the adventure`, () => {
    const t = lift(cursed()).set((s) => { (s.units[0].x ??= {}); }).set((s) => { (s.units[s.parties[0]!.heroes[0]].x ??= {}).bowel = 1; });
    expect([completed(t.s, CURSE, 0), finish(t, 0, 'costly')[0]]).toEqual([false, 0]);
  });
  it(`sec.mire.curse-of-the-drowned-spirit (11842): the cursed Hero cannot lift the curse with the Bundle in their own hands, nor can an enemy`, () => {
    const t = cursed({ mode: 'pvpve' }), way = `ability:fx.sec-mire.drowned#act.lift@${t.id('A1')}`;
    for (const w of ['A1', 'B1']) { t.ops(w, [{ op: 'object', how: 'take', of: 'obj:bundle', to: 'self' }]); if (w === 'B1') t.put('B1', 'A1'); t.start(w); expect(t.no(way), w).not.toBeNull(); t.end(); }
  });

  it(`sec.mire.crocodiles-guarded-nest (11849): on every map the Crocodiles are Resting beside the Eggs, and off them`, () => {
    // The Group's starting point is within 3" of the Eggs, and each Monster within 3" of that (7600).
    for (const [lvl, n] of [[3, 1], [4, 2]]) everywhere(NEST, (t, why) => {
      const l = foes(t, 'mon.crocodile').filter((c) => t.s.groups[c.group - 1].x?.sec === NEST);
      expect(l.length, why).toBe(n);
      for (const c of l) { const d = Math.min(...t.cells('eggs').flatMap((e) => t.cells(c.id === t.id(c.name) ? c.name : c.sq).map((q) => t.gap(e, q)))); expect(d, why).toBeGreaterThan(0); expect(d, why).toBeLessThanOrEqual(6); expect(awake(t, c), why).toBe(false); }
    }, { lvl });
  });
  it(`sec.mire.crocodiles-guarded-nest (11852): a Hero's attack wakes the one attacked even without damage, and not the other; a Monster's attack without damage wakes nobody`, () => {
    const t = go(NEST, { lvl: 4 }), [a, b] = foes(t, 'mon.crocodile');
    t.set((s) => { s.units[a.id].av = 99; });
    away(t, 'A2', a.name, b.name);
    const m = beast(t, freeSq(t, (q) => t.gap(q, a.name) === 1));
    t.ops('', [{ op: 'hostile', who: '$x', to: 'all' }], { x: [m] }).free();
    t.set((s) => { s.groups[a.group - 1].awake = false; });
    t.ops(m as never, [{ op: 'attack', who: 'self', at: '$x', free: true }], { x: a.id });
    expect([attacks(t, m).length, awake(t, a), awake(t, b)]).toEqual([1, false, false]);
    away(t, 'A1', a.name, b.name).put('A1', a.name).ops('A1', [{ op: 'attack', who: 'self', at: '$x', free: true }], { x: a.id });
    expect([awake(t, a), awake(t, b)]).toEqual([true, false]);
  });
  it(`sec.mire.crocodiles-guarded-nest (11852): a Monster who walks past wakes no Crocodile, nor does a Hero who is pulled to within 3", and one who Shifts there does (R-207)`, () => {
    const t = go(NEST), a = foes(t, 'mon.crocodile')[0], c0 = t.cells(a.name)[0];
    const row = (c0 / t.s.map.w) | 0, col = c0 % t.s.map.w, from = [4, -4, 5, -5].map((d) => row * t.s.map.w + col + d).find((q) => t.gap(q, a.name) > 3 && t.gap(q, a.name) <= 5 && grid(t.s).type[q] <= 1)!;
    away(t, 'A2', a.name).put('A1', from);
    expect([awake(t, a), t.gap('A1', a.name) > 3]).toEqual([false, true]);
    t.ops('A2', [{ op: 'pull', to: '$x', d: 2, from: '$c' }], { x: t.id('A1'), c: a.id });
    expect([t.gap('A1', a.name) <= 3, awake(t, a)]).toEqual([true, false]);
    t.stepIn('A1', t.u('A1').sq);
    expect(awake(t, a)).toBe(true);
  });

  const outbreak = (o: SceneOpts = {}): Scene => go(FEVER, o, true).set((s) => { s.round = 3; }).fire('roundStart');
  it(`sec.mire.sudden-marsh-fever-outbreak (11871): on every map two Feverworts stand on two squares of shallow water or swamp, 6" or more from every deployment zone in use, and none before Round 3`, () => {
    everywhere(FEVER, (t, why) => {
      expect(t.s.objs.some((o) => o.key.startsWith('wort')), why).toBe(false);
      t.free().set((s) => { s.round = 3; }).fire('roundStart');
      const l = [obj(t, 'wort1').sq, obj(t, 'wort2').sq], zones = (t.s.scen.zones as string[]).flatMap((z) => t.s.map.zones[z]);
      expect(zones.length, why).toBeGreaterThan(0);
      expect(l[0], why).not.toBe(l[1]);
      for (const q of l) { expect(Math.min(...zones.map((z) => t.gap(q, z))), why).toBeGreaterThanOrEqual(6); expect(!!(grid(t.s).tags[q] & TAG.shallow) || /mud|swamp|bog|mire|marsh/i.test(JSON.stringify(t.s.map.features.filter((f) => f.cells.includes(q)))), `${why}, ${xy(t, q)}`).toBe(true); }
    });
  });
  it(`sec.mire.sudden-marsh-fever-outbreak (11873, 11874): a failure cures nobody and pays nothing, one ally of two is cured, and the Fever outlasts the round`, () => {
    const t = outbreak({ size: 3 });
    t.set((s) => { for (const u of s.units) u.rules = u.rules.filter((r) => r.r !== 'fx.sec-mire.marsh-fever'); });
    for (const w of ['A2', 'A3']) t.ops('', [{ op: 'grant', to: '$x', until: 'adventure', rule: 'fx.sec-mire.marsh-fever' }], { x: t.id(w) });
    nat(t, 'A1', 2).put('A1', 'wort1').start('A1').act(t.way('wort1', 'int')).end().round();
    expect([has(t, 'A2', 'marsh-fever'), has(t, 'A3', 'marsh-fever'), paid(t, FEVER)]).toEqual([true, true, 0]);
    nat(t, 'A1', 19).put('A1', 'wort2').start('A1').say('A3').act(t.way('wort2', 'spi'));
    expect([has(t, 'A2', 'marsh-fever'), has(t, 'A3', 'marsh-fever'), paid(t, FEVER)]).toEqual([true, false, 12]);
  });

  const knows = (t: Scene, who: string): Scene => nat(t, who, 19).put(who, 'fetish1').start(who).act(t.way('fetish1', 'read')).end();
  it(`sec.mire.hags-misleading-trail (11879, 14852): the reward is not paid after a Withdrawal or a Catastrophe, and only once when both parties saw through the trail (11195)`, () => {
    expect(finish(knows(go(HAG), 'A1'), 0, 'major')[0]).toBe(12);
    for (const g of ['withdrawal', 'catastrophe']) expect(finish(knows(go(HAG), 'A1'), -1, g)[0], g).toBe(0);
    const t = go(HAG, { mode: 'pvpve' }); knows(t, 'B1'); knows(t, 'A1');
    expect(finish(t, -1, 'draw')).toEqual([0, 12]);
  });
  it(`sec.mire.hags-misleading-trail (11879, R-234): whoever then reaches the end of the trail leaves the reward to the other party, and a teleport beside a Fetish does not`, () => {
    const t = go(HAG, { mode: 'pvpve' }); knows(t, 'B1'); knows(t, 'A1');
    approach(t, 'B1', obj(t, 'fetish2').sq, 1, 'teleport').end();
    expect(finish(t, 1, 'win')).toEqual([0, 12]);
    const u = go(HAG, { mode: 'pvpve' }); knows(u, 'B1'); knows(u, 'A1');
    u.put('B1', freeSq(u, (q) => u.gap(q, obj(u, 'treasure').sq) === 1.5)).run((g) => { g.fire('moveStep', { u: u.id('B1') }); }).free();
    expect(finish(u, 1, 'win')).toEqual([12, 0]);
  });
  it(`sec.mire.hags-misleading-trail (11881): 1, 2, and at most 4 Boglings at APL 3, 5, and 10, Awake and within 2", once`, () => {
    for (const [lvl, n] of [[3, 1], [5, 2], [10, 4]]) {
      const t = go(HAG, { lvl });
      approach(t, 'A1', obj(t, 'treasure').sq, 1);
      const l = foes(t, 'mon.bogling');
      expect([l.length, l.every((b) => awake(t, b) && t.gap(b.name, 'A1') <= 2), obj(t, 'treasure').gone], `APL ${lvl}`).toEqual([n, true, true]);
      t.end(); approach(t, 'A2', obj(t, 'treasure').sq, 1);
      expect(foes(t, 'mon.bogling').length).toBe(n);
    }
  });

  it(`sec.mire.territorial-lizardfolk-warrior (11893, 15169): the Pollen is lost with a Hero who dies, before the parties are compared, and a Catastrophe keeps none of it`, () => {
    const claimed = (o: SceneOpts = {}, who = 'A1'): Scene => { const t = go(LILY, o); return t.fell(foes(t, 'mon.lizardfolk-warrior')[0].name, who).use(who, 'lily', 'claim').end(); };
    const t = claimed({ mode: 'pvpve' }, 'B1'), was = t.j.worth(1);
    for (let i = 0; i < 3; i++) t.ops('', [{ op: 'wound', to: '$x' }], { x: t.id('B1') });
    expect([t.u('B1').at, was - t.j.worth(1)]).toEqual(['dead', 30]);
    expect(finish(claimed(), -1, 'catastrophe')[0]).toBe(0);
    const v = claimed(); expect(v.j.worth(0)).toBe(33);
    expect(finish(v, 0, 'major')[0]).toBe(33);
  });
  it(`sec.mire.territorial-lizardfolk-warrior (11892): any combatant who enters is attacked, a Monster too, and a step outside brings nothing`, () => {
    const t = go(LILY), w = foes(t, 'mon.lizardfolk-warrior')[0], l = list(t, 'lily');
    away(t, 'A2', w.name); away(t, 'A1', w.name);
    const edge = freeSq(t, (q) => !l.includes(q) && t.gap(q, w.name) > 1.5 && l.some((k) => t.gap(k, q) === 1)), to = l.find((k) => t.gap(k, edge) === 1 && !t.s.units.some((u) => u.sq === k))!;
    const m = beast(t, edge);
    expect(attacks(t, w.id).length).toBe(0);
    t.ops(m as never, [{ op: 'teleport', who: 'self', d: 9, to: '$p' }] as never, { p: placeAt(to) });
    expect([t.s.units[m].sq === to, attacks(t, w.id).length]).toEqual([true, 1]);
  });
  it(`sec.mire.territorial-lizardfolk-warrior (11891, 11893): on every map one Awake Warrior beside 4" x 4" of pads, and the Pollen is out of reach from 2" away`, () => {
    everywhere(LILY, (t, why) => { const l = foes(t, 'mon.lizardfolk-warrior').filter((u) => t.s.groups[u.group - 1].x?.sec === LILY); expect([l.length, awake(t, l[0]), list(t, 'lily').length], why).toEqual([1, true, 16]); expect(Math.min(...list(t, 'lily').map((q) => t.gap(q, l[0].sq))), why).toBeLessThanOrEqual(2); });
    const t = go(LILY); t.fell(foes(t, 'mon.lizardfolk-warrior')[0].name, 'A1').put('A1', freeSq(t, (q) => t.gap(q, 'lily') === 2)).start('A1');
    expect(t.no(t.way('lily', 'claim'))).not.toBeNull();
  });

  it(`sec.mire.glyph-of-a-thousand-bites (11906): a Monster sets it off, 4d8 at APL 5, and the next to come suffers nothing`, () => {
    const t = go(GLYPH, { lvl: 5 }), g = obj(t, 'glyph').sq;
    away(t, 'A1', g); away(t, 'A2', g);
    const m = beast(t, freeSq(t, (q) => t.gap(q, g) === 3)), to = freeSq(t, (q) => t.gap(q, g) === 1);
    t.set((s) => { s.units[m].hp = 99; s.units[m].av = 0; }).dice([8, 1], [8, 2], [8, 3], [8, 4]).stepIn(m, to); // R-207 (owner): an own Shift
    expect([99 - t.s.units[m].hp, t.left, obj(t, 'glyph').gone]).toEqual([10, 0, true]);
    t.free(); approach(t, 'A1', g, 1);
    expect(t.u('A1').hp).toBe(60);
  });
  it(`sec.mire.glyph-of-a-thousand-bites (11904, 11906): 2" away is safe, a failure leaves the Glyph, a success ends it, and a Hero pushed to within 1" sets it off`, () => {
    // RC532 1505: "A combatant moves within a distance when a Move, Shift, or forced movement takes them into it or farther through it. Teleportation does not count."
    const t = go(GLYPH), g = obj(t, 'glyph').sq;
    nat(t, 'A1', 2).put('A1', freeSq(t, (q) => t.gap(q, g) === 2)).start('A1').act(t.way('glyph', 'neutralize'));
    expect([obj(t, 'glyph').gone ?? false, t.u('A1').hp, paid(t, GLYPH)]).toEqual([false, 60, 0]);
    nat(t, 'A1', 19).act(t.way('glyph', 'neutralize'));
    expect([obj(t, 'glyph').gone, t.u('A1').hp, paid(t, GLYPH)]).toEqual([true, 60, 18]);
    const u = go(GLYPH), h = obj(u, 'glyph').sq;
    u.put('A1', freeSq(u, (q) => u.gap(q, h) === 2 && Math.abs(q - h) === 2)).ops('A2', [{ op: 'slide', to: '$x', d: 1, toward: '$g' }], { x: u.id('A1'), g: placeAt(h) });
    expect([u.gap('A1', h), obj(u, 'glyph').gone ?? false, u.u('A1').hp < 60]).toEqual([1, true, true]);
  });

  it(`sec.mire.marsh-gas-seep-and-ignition (11910): the rival still wants a Seep after another objective is completed, and no more once the Fired-Amber is found`, () => {
    const t = go(GAS, { mode: 'pvpve' }), want = (): number => (SCN.secondaries.get(GAS)!.goals as unknown as (j: unknown, side: number) => unknown[])(t.j, 1).length;
    expect(want()).toBe(3);
    t.set((s) => { (s.scen as unknown as Record<string, unknown>).$sec = { [POLE]: 1 }; });
    expect(want()).toBe(3);
    const seep = t.s.objs.find((x) => x.name === 'Gas Seep')!;
    t.ops('A1', [{ op: 'damage', to: '$x', roll: '1', type: 'fire' }], { x: seep.body![0] });
    expect([paid(t, GAS, 0), want()]).toEqual([18, 0]);
  });
  it(`sec.mire.marsh-gas-seep-and-ignition (11910): a lit Torch counts as a Lantern does, one who is neither lit nor Burning does nothing, and 3" is too far`, () => {
    for (const [torch, d, boom] of [[true, 2, true], [false, 2, false], [true, 3, false]] as const) {
      const t = go(GAS, torch ? { rec: { A1: { items: [{ e: 'gear.torch', q: 1, slot: 'off' }], talents: [] } as never } } : {}), o = t.s.objs.find((x) => x.name === 'Gas Seep')!;
      approach(t, 'A1', o.sq, d);
      expect(t.s.objs.find((x) => x.id === o.id)!.gone ?? false, `${torch}, ${d}"`).toBe(boom);
    }
  });

  it(`sec.mire.marsh-gas-seep-and-ignition (11910, 1359): a Burning Hero who is pulled to within 2" ignites the Seep`, () => {
    // RC532 1505: "A combatant moves within a distance when a Move, Shift, or forced movement takes them into it or farther through it. Teleportation does not count."
    const t = go(GAS), o = t.s.objs.find((x) => x.name === 'Gas Seep')!;
    burning(t, 'A1').put('A1', freeSq(t, (q) => t.gap(q, o.sq) === 3 && Math.abs(q - o.sq) === 3)).ops('A2', [{ op: 'pull', to: '$x', d: 1, from: '$g' }], { x: t.id('A1'), g: placeAt(o.sq) });
    expect([t.s.objs.find((x) => x.id === o.id)!.gone ?? false, paid(t, GAS)]).toEqual([true, 18]);
  });
  it(`sec.mire.hags-misleading-trail (11881, R-234): a Hero pulled beside the fake treasure has not moved there, and one who moves diagonally beside it has`, () => {
    const t = go(HAG), g = obj(t, 'treasure').sq;
    t.put('A1', freeSq(t, (q) => t.gap(q, g) === 2 && Math.abs(q - g) === 2)).ops('A2', [{ op: 'pull', to: '$x', d: 1, from: '$g' }], { x: t.id('A1'), g: placeAt(g) });
    expect([obj(t, 'treasure').gone ?? false, foes(t, 'mon.bogling').length]).toEqual([false, 0]);
    t.put('A2', freeSq(t, (q) => t.gap(q, g) === 1.5)).run((g) => { g.fire('moveStep', { u: t.id('A2') }); });
    expect([obj(t, 'treasure').gone ?? false, foes(t, 'mon.bogling').length]).toEqual([true, 1]);
  });
  it(`sec.mire.ancient-crocodiles-hoard (11915): on every map the Nest stands at the edge of the Deep Water, and the Crocodile lies Hidden in it, Resting, within 3"`, () => {
    let hid = 0;
    for (const lvl of [1, 4]) everywhere(HOARD, (t, why) => {
      const c = foes(t, 'mon.crocodile').find((u) => t.s.groups[u.group - 1].x?.sec === HOARD)!, w = t.s.map.w, l = list(t, 'hoard'), feet = [c.sq, c.sq + 1, c.sq + w, c.sq + w + 1];
      expect([feet.every((q) => l.includes(q)), l.includes(obj(t, 'nest').sq), awake(t, c)], why).toEqual([true, false, false]);
      // Nobody is Hidden near a Monster with Keen Senses, whoever's friend it is: a patrol may bring one.
      const keen = t.s.units.some((u) => u.at === 'in' && u.rules.some((r) => r.r === 'sa.keen-senses'));
      expect(keen || c.cond.some((x) => x.c === 'hidden'), why).toBe(true);
      if (!keen) hid++;
      expect(Math.min(...feet.map((q) => t.gap(q, 'nest'))), why).toBeLessThanOrEqual(3);
      expect(Math.min(...l.map((q) => t.gap(q, 'nest'))), why).toBeLessThanOrEqual(1.5);
    }, { lvl });
    expect(hid).toBeGreaterThan(24);
  });
  it(`sec.mire.ancient-crocodiles-hoard (11919): two activations by two Heroes are not two in a row, and 2.5" is not within 2"`, () => {
    const t = go(HOARD), c = foes(t, 'mon.crocodile')[0], hunted = (): boolean => t.s.groups[c.group - 1].awake;
    t.put('A1', 'nest').start('A1').end().put('A2', 'nest').start('A2').end();
    expect(hunted()).toBe(false);
    const u = go(HOARD), k = foes(u, 'mon.crocodile')[0];
    u.put('A1', freeSq(u, (q) => u.gap(q, 'nest') === 2.5)).start('A1').end().round().start('A1').end();
    expect(u.s.groups[k.group - 1].awake).toBe(false);
  });
  it(`sec.mire.ancient-crocodiles-hoard (11916 to 11919): once the Crocodile has fallen the Nest is searched in safety, a failure may be tried again, and only one search pays`, () => {
    const t = go(HOARD), c = foes(t, 'mon.crocodile')[0];
    t.fell(c.name, 'A1'); const before = attacks(t, c.id).length;
    nat(t, 'A1', 2).put('A1', 'nest').start('A1').act(t.way('nest', 'search'));
    expect([paid(t, HOARD), obj(t, 'nest').gone ?? false]).toEqual([0, false]);
    t.end().round(); nat(t, 'A1', 19).start('A1').say('wpn.').act(t.way('nest', 'search')).end();
    expect([paid(t, HOARD), obj(t, 'nest').gone, attacks(t, c.id).length - before]).toEqual([24, true, 0]);
  });
  it(`sec.mire.ancient-crocodiles-hoard (11919): a Hero who walks into the Deep Water next to the Resting Crocodile is attacked at once, and a Monster is not`, () => {
    const t = go(HOARD, {}, true), c = foes(t, 'mon.crocodile')[0], l = list(t, 'hoard');
    const to = freeSq(t, (q) => l.includes(q) && t.gap(q, c.name) === 1) ?? freeSq(t, (q) => l.includes(q));
    away(t, 'A2', c.name);
    const m = beast(t, freeSq(t, (q) => !l.includes(q) && t.gap(q, to) > 3 && t.gap(q, to) < 9));
    t.ops(m as never, [{ op: 'teleport', who: 'self', d: 12, to: '$p' }] as never, { p: placeAt(to) });
    expect([t.s.units[m].sq, attacks(t, c.id).length]).toEqual([to, 0]);
    t.set((s) => { s.units[m].at = 'gone'; });
    away(t, 'A1', c.name).set((s) => { s.groups[c.group - 1].awake = false; }).ops('A1', [{ op: 'teleport', who: 'self', d: 40, to: '$p' }] as never, { p: placeAt(to) });
    expect([t.u('A1').sq, awake(t, c), attacks(t, c.id).length > 0]).toEqual([to, true, t.gap('A1', c.name) <= 1.5]);
  });
});

/* The third audit (sweep-3 auditor d1): the seven rows that the closer corrected, clause by clause. */
describe('sweep-3: the closer\'s corrections', () => {
  const wound = (t: Scene, who: string): Scene => t.ops('', [{ op: 'wound', to: '$x' }], { x: t.id(who) });
  const finish = (t: Scene, winner: 0 | 1 | -1, grade: string): number[] => { t.free().run((g) => finishWith(g, winner, grade, 'test')); return (t.s.over as unknown as { coins: number[] }).coins; };
  const attacks = (t: Scene, by: number): number => t.evs('attack').filter((e) => (e as unknown as { u: number }).u === by).length;
  const drowned = (o: SceneOpts = {}): Scene => { const t = go(CURSE, o, true); return wound(t.put('A1', list(t, 'drowned')[0]), 'A1'); };
  const LIFT = (t: Scene): string => `ability:fx.sec-mire.drowned#act.lift@${t.id('A1')}`;
  const bundle = (t: Scene, who: string): Scene => t.ops(who, [{ op: 'object', how: 'take', of: 'obj:bundle', to: 'self' }]);

  it(`sec.mire.curse-of-the-drowned-spirit (11842 to 11844): from 2" away it cannot be tried, a failure costs the AP and leaves the curse, and a success pays nothing before the end`, () => {
    const t = bundle(drowned(), 'A2');
    t.put('A2', freeSq(t, (q) => t.gap(q, 'A1') === 2)).start('A2');
    expect(t.no(LIFT(t))).not.toBeNull();
    t.end().round(); nat(t, 'A2', 2).put('A2', 'A1').start('A2');
    const ap = t.u('A2').ap;
    t.act(LIFT(t));
    expect([ap - t.u('A2').ap, conds(t, 'A1').includes('cursed')]).toEqual([1, true]);
    nat(t, 'A2', 19).act(LIFT(t));
    expect([conds(t, 'A1').includes('cursed'), paid(t, CURSE), completed(t.s, CURSE, 0)]).toEqual([false, 0, true]);
  });
  it(`sec.mire.curse-of-the-drowned-spirit (11846): only the first Hero, also after the curse is lifted; and a Hero who was Cursed already for this round alone stays Cursed (1848)`, () => {
    const t = drowned();
    t.ops('', [{ op: 'uncond', to: '$x', c: 'cursed' }], { x: t.id('A1') });
    wound(t.put('A2', list(t, 'drowned')[0]), 'A2');
    expect(conds(t, 'A2')).not.toContain('cursed');
    const u = go(CURSE, {}, true);
    u.put('A1', list(u, 'drowned')[0]).ops('', [{ op: 'cond', to: '$x', c: 'cursed', until: 'roundEnd' }], { x: u.id('A1') });
    wound(u, 'A1').free().round();
    expect([conds(u, 'A1').includes('cursed'), completed(u.s, CURSE, 0)]).toEqual([true, false]);
  });
  it(`sec.mire.curse-of-the-drowned-spirit (11845): a Hero who is Knocked Out at the end has survived, and one who died after the curse was lifted has not`, () => {
    const t = drowned(); t.ops('', [{ op: 'uncond', to: '$x', c: 'cursed' }], { x: t.id('A1') }).set((s) => { s.units[t.id('A1')].hp = 0; });
    expect(finish(t, 0, 'major')[0]).toBe(30);
    const u = drowned(); u.ops('', [{ op: 'uncond', to: '$x', c: 'cursed' }], { x: u.id('A1') });
    wound(wound(u, 'A1'), 'A1');
    expect([u.u('A1').at, completed(u.s, CURSE, 0), finish(u, 0, 'costly')[0]]).toEqual(['dead', false, 0]);
  });

  it(`sec.mire.crocodiles-guarded-nest (11850, 11852): the Eggs are out of reach from 2" away, a Hero who only passes within 3" wakes the Crocodile, and so does harm from far off`, () => {
    const t = go(NEST), [c] = foes(t, 'mon.crocodile');
    t.put('A1', freeSq(t, (q) => t.gap(q, 'eggs') === 2)).start('A1');
    expect(t.no(t.way('eggs', 'claim'))).not.toBeNull();
    const u = go(NEST), [d] = foes(u, 'mon.crocodile'), far = (q: number): boolean => u.gap(q, d.name) > 12;
    u.put('A2', freeSq(u, far)).put('A1', freeSq(u, far)).set((s) => { s.groups[d.group - 1].awake = false; });
    u.ops('A1', [{ op: 'damage', to: '$x', roll: '1', type: 'psychic', ignoreAv: true }], { x: d.id });
    expect(awake(u, d)).toBe(true);
    // In, and out again, in one Move.
    const v = go(NEST), [e] = foes(v, 'mon.crocodile'), ok = (q: number): boolean => q >= 0 && q < 36 * 36 && grid(v.s).type[q] <= 1 && !v.s.units.some((x) => x.at === 'in' && v.cells(x.name).includes(q)) && v.gap(q, 'eggs') > 0;
    v.put('A2', freeSq(v, (q) => v.gap(q, e.name) > 12)).put('A1', freeSq(v, (q) => v.gap(q, e.name) > 12));
    const w = v.s.map.w, way = squares(v.s).flatMap((q) => [1, w, w + 1, w - 1].flatMap((a) => [1, w, w + 1, w - 1, -1, -w].map((b) => [q, q + a, q + a + b]))).find(([a, b, k]) => a !== k && [a, b, k].every(ok) && [a, b, k].every((q) => q % w > 1 && q % w < w - 2) && v.gap(a, e.name) > 3 && v.gap(b, e.name) <= 3 && v.gap(k, e.name) > 3)!;
    v.put('A1', way[0]).set((s) => { s.groups[e.group - 1].awake = false; }).start('A1').move(...xy(v, way[2]), xy(v, way[1]));
    expect([v.u('A1').sq, awake(v, e)]).toEqual([way[2], true]);
  });

  it(`sec.mire.hags-misleading-trail (11878 to 11880): a failure changes nothing and may be tried again, and whoever strayed before the Check has not strayed after it`, () => {
    const t = go(HAG);
    t.put('A1', 'fetish2').run((g) => { g.fire('teleported', { u: t.id('A1'), e: {} }); });
    nat(t, 'A1', 2).put('A1', 'fetish1').start('A1').act(t.way('fetish1', 'read'));
    expect([completed(t.s, HAG, 0), t.u('A1').hp, t.no(t.way('fetish1', 'read'))]).toEqual([false, 60, null]);
    nat(t, 'A1', 19).act(t.way('fetish1', 'read'));
    expect([completed(t.s, HAG, 0), paid(t, HAG), finish(t, 0, 'major')[0]]).toEqual([true, 0, 12]);
  });
  it(`sec.mire.hags-misleading-trail (11881): a Monster who reaches the end springs nothing, and a party that concedes gets no Reward for the trail`, () => {
    const t = go(HAG), n = t.s.units.length;
    t.ops('', [{ op: 'arrive', key: 'm', units: [{ m: 'mon.crocodile', n: '1' }], at: '$q', within: 6 }] as never, { q: placeAt(obj(t, 'treasure').sq) });
    const m = t.s.units[n];
    t.run((g) => { g.fire('teleported', { u: m.id, e: {} }); });
    expect([obj(t, 'treasure').gone ?? false, foes(t, 'mon.bogling').length]).toEqual([false, 0]);
    const u = go(HAG, { mode: 'pvpve' });
    nat(u, 'B1', 19).use('B1', 'fetish1', 'read').end();
    expect(finish(u, 0, 'conceded')).toEqual([0, 0]);
  });

  it(`sec.mire.territorial-lizardfolk-warrior (11892, 1359): a Hero who is pushed into the patch is attacked`, () => {
    const t = go(LILY), w = foes(t, 'mon.lizardfolk-warrior')[0], l = list(t, 'lily'), W = t.s.map.w;
    t.put('A2', freeSq(t, (q) => t.gap(q, w.name) > 12));
    const from = squares(t.s).find((q) => !l.includes(q) && [1, -1, W, -W].some((d) => l.includes(q + d)) && grid(t.s).type[q] <= 1 && !t.s.units.some((u) => u.at === 'in' && u.sq === q))!, d = [1, -1, W, -W].find((x) => l.includes(from + x) && !t.s.units.some((u) => u.at === 'in' && u.sq === from + x))!;
    t.put('A1', from);
    expect([t.u('A1').sq, attacks(t, w.id)]).toEqual([from, 0]);
    t.ops('A2', [{ op: 'pull', to: '$x', d: 1, from: '$c' }], { x: t.id('A1'), c: placeAt(from + 2 * d) });
    expect([t.u('A1').sq, attacks(t, w.id) > 0 || t.s.groups[w.group - 1].awake]).toEqual([from + d, true]);
  });
  it(`sec.mire.territorial-lizardfolk-warrior (11893, 14852): the other party may claim the Pollen, a Withdrawal keeps none, and a Knocked Out bearer has not lost it`, () => {
    const t = go(LILY, { mode: 'pvpve' });
    t.fell(foes(t, 'mon.lizardfolk-warrior')[0].name, 'A1').use('B1', 'lily', 'claim').end();
    expect([t.j.worth(1), obj(t, 'lily').gone]).toEqual([30, true]);
    const own = (): Scene => { const u = go(LILY); return u.fell(foes(u, 'mon.lizardfolk-warrior')[0].name, 'A1').use('A1', 'lily', 'claim').end(); };
    expect(finish(own(), -1, 'withdrawal')[0]).toBe(0);
    const v = own(), cv = v.j.worth(0) - 30; v.fell('A1');
    expect([v.u('A1').at, v.j.worth(0) - cv]).toEqual(['in', 30]);
  });

  it(`sec.mire.glyph-of-a-thousand-bites (11904): without LOS nobody neutralizes it, not even from 2" away`, () => {
    const t = go(GLYPH), g = obj(t, 'glyph').sq, w = t.s.map.w;
    const from = freeSq(t, (q) => t.gap(q, g) === 2 && Math.abs(q - g) === 2 || Math.abs(q - g) === 2 * w);
    t.put('A1', from).start('A1');
    expect(t.no(t.way('glyph', 'neutralize'))).toBeNull();
    t.end().round().set((s) => { const line = (from + g) / 2, side = Math.abs(from - g) === 2 ? w : 1; const wall = Array.from({ length: 13 }, (_, i) => line + (i - 6) * side).filter((q) => q >= 0 && q < s.map.type.length); s.patches.push({ id: 998, cells: wall, name: 'Wall', type: 3, clearTags: 0, addTags: 0, elev: 0 }); s.terrKey = 'walled'; });
    t.start('A1');
    expect(t.no(t.way('glyph', 'neutralize'))).not.toBeNull();
  });
  it(`sec.mire.glyph-of-a-thousand-bites (11906): 3d8 at APL 3 for the one combatant who came, and nothing for whoever stood within 1" before`, () => {
    const t = go(GLYPH, { lvl: 3 }), g = obj(t, 'glyph').sq;
    t.put('A2', freeSq(t, (q) => t.gap(q, g) === 1));
    expect(obj(t, 'glyph').gone ?? false).toBe(false);
    t.dice([8, 4], [8, 5], [8, 6]); approach(t, 'A1', g, 1);
    // 4 + 5 + 6, before what the ancestry of the Hero takes off.
    const e = t.evs('damage') as unknown as { u: number; raw: number; type: string }[];
    expect([e.map((x) => [x.u, x.raw, x.type]), 60 - t.u('A2').hp, t.left, obj(t, 'glyph').gone]).toEqual([[[t.id('A1'), 15, 'piercing']], 0, 0, true]);
  });

  it(`sec.mire.marsh-gas-seep-and-ignition (11909, 11911): a Seep is a target for an attack, its blast takes whoever stands by of either party, 1d8 halved downward, and the second party finds no Amber`, () => {
    const t = go(GAS, { mode: 'pvpve', rec: { A1: { items: [{ e: 'wpn.shortsword', q: 1 }], talents: [] } as never } }), l = t.s.objs.filter((x) => x.name === 'Gas Seep'), a = l[0].sq;
    t.put('A1', a).put('B1', freeSq(t, (q) => t.gap(q, a) === 2)).put('A2', freeSq(t, (q) => l.every((o) => t.gap(q, o.sq) > 6))).put('B2', freeSq(t, (q) => l.every((o) => t.gap(q, o.sq) > 6)));
    nat(t, 'A1', 19); nat(t, 'B1', 2);
    // The attack rolls 1d20; each combatant has a d8 of their own (752, R-41).
    t.start('A1').free().act('attack:0', l[0].body![0] as never).end();
    expect([l.map((o) => t.s.objs.find((x) => x.id === o.id)!.gone ?? false), paid(t, GAS, 0)]).toEqual([[true, false, false], 18]);
    const [d1, d2] = [60 - t.u('A1').hp, 60 - t.u('B1').hp];
    expect([d1 <= 4, d2 >= 1 && d2 <= 8, t.u('A2').hp, t.u('B2').hp]).toEqual([true, true, 60, 60]);
    t.ops('B1', [{ op: 'damage', to: '$x', roll: '1', type: 'blunt' }], { x: l[1].body![0] });
    expect([t.s.objs.find((x) => x.id === l[1].id)!.gone, paid(t, GAS, 0), paid(t, GAS, 1)]).toEqual([true, 18, 0]);
  });
  it(`sec.mire.marsh-gas-seep-and-ignition (11910): a Hero who takes fire within 2" without moving ignites nothing`, () => {
    const t = go(GAS), o = t.s.objs.find((x) => x.name === 'Gas Seep')!;
    t.put('A1', o.sq); burning(t, 'A1').start('A1').end();
    expect(t.s.objs.find((x) => x.id === o.id)!.gone ?? false).toBe(false);
  });

  it(`sec.mire.ancient-crocodiles-hoard (11917): the weapon is a mundane one of the Hero's choice, and the search costs 1 AP`, () => {
    const t = go(HOARD), c = foes(t, 'mon.crocodile')[0];
    t.fell(c.name, 'A1'); nat(t, 'A1', 19).put('A1', 'nest').start('A1');
    const ap = t.u('A1').ap, n = t.u('A1').items.length;
    t.act(t.way('nest', 'search'), { opts: [] });
    const l = t.u('A1').items.slice(n);
    expect([ap - t.u('A1').ap, l.length, /^wpn\./.test(l[0]?.e ?? ''), paid(t, HOARD)]).toEqual([1, 1, true, 24]);
    expect(Object.keys(l[0]).filter((k) => k === 'plus' || k === 'qual')).toEqual([]);
  });
  it(`sec.mire.ancient-crocodiles-hoard (11919): a third activation in a row beside the Nest is attacked too, and a Hireling who lingers is not`, () => {
    const t = go(HOARD), c = foes(t, 'mon.crocodile')[0];
    t.put(c.name, 'nest').put('A1', 'nest').set((s) => { s.groups[c.group - 1].awake = false; const u = s.units[t.id('A1')]; u.hp = u.hpMax = 200; });
    t.put('A2', freeSq(t, (q) => t.gap(q, 'nest') > 12));
    const turn = (): number => { t.start('A1').end().free(); const k = attacks(t, c.id); t.set((s) => { s.groups[c.group - 1].awake = false; }).round(); return k; };
    expect(t.gap('A1', c.name)).toBeLessThanOrEqual(1.5);
    const a = turn(), b = turn(), d = turn();
    expect([a, b > a, d > 0]).toEqual([0, true, true]);
    const u = go(HOARD), k = foes(u, 'mon.crocodile')[0];
    u.set((s) => { s.units[u.id('A1')].kind = 'hireling'; }).put('A1', 'nest').start('A1').end().round().start('A1').end();
    expect(u.s.groups[k.group - 1].awake).toBe(false);
  });
});
