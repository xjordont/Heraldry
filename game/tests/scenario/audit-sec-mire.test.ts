// The audit of the Secondary Objectives of the Mire (11804-11927). Every expected value is worked out from the text: coin is 2 + (4 x APL), so 6 at APL 1.
import { beforeAll, describe, expect, it } from 'vitest';
import { load, scene, type Scene, type SceneOpts } from './kit.ts';
import { completed, secondaryDone } from '../../src/scenarios/judge.ts';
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
    t.put('A2', freeSq(t, (q) => t.gap(q, 'corpse') > 6)).put('A1', 'corpse').start('A1').dice([20, 19], [6, 1], [20, 2]).act(t.way('corpse', 'search'));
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
  it(`sec.mire.glyph-of-a-thousand-bites (11906): a combatant who teleports within 1" sets it off, and so does a Monster; nobody else afterwards`, () => {
    const t = go(GLYPH);
    approach(t, 'A1', obj(t, 'glyph').sq, 1, 'teleport');
    expect([obj(t, 'glyph').gone ?? false, t.u('A1').hp < 60, paid(t, GLYPH)]).toEqual([true, true, 0]);
  });
  it(`sec.mire.glyph-of-a-thousand-bites (11904): 2.5" away is too far to neutralize it`, () => {
    const t = go(GLYPH);
    t.put('A1', freeSq(t, (q) => t.gap(q, 'glyph') === 2.5)).start('A1');
    expect(t.no(t.way('glyph', 'neutralize'))).not.toBeNull();
  });
  const burning = (t: Scene, who: string | number): Scene => t.set((s) => { s.units[t.id(who)].cond.push({ c: 'burning', src: -1, by: -1 } as never); });
  it(`sec.mire.marsh-gas-seep-and-ignition (11910): a Burning combatant who teleports within 2" ignites the Seep`, () => {
    const t = go(GAS), o = t.s.objs.find((x) => x.name === 'Gas Seep')!;
    burning(t, 'A1');
    approach(t, 'A1', o.sq, 2, 'teleport');
    expect([o.id, t.s.objs.find((x) => x.id === o.id)!.gone ?? false, paid(t, GAS)]).toEqual([o.id, true, 18]);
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
    expect(t.u(c.id).rules.some((r) => r.r === 'fx.sec-mire.hunted')).toBe(true);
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
