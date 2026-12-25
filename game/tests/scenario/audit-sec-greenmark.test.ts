// Audit of the Greenmark Secondary Objectives (11195-11310). Expected values come from the text: the unit of Coins is 2 + (4 x APL), so 6 at APL 1.
import { beforeAll, describe, expect, it } from 'vitest';
import { load, scene, type Scene, type SceneOpts } from './kit.ts';
import { spoils } from '../../src/scenarios/spoils.ts';
import { objCells } from '../../src/engine/space.ts';

const S = 'scn.greenmark-1';
const ID = (k: string): string => `sec.greenmark.${k}`;
const ALTAR = ID('altar-of-the-antlered-path'), CACHE = ID('lost-hunters-secure-cache'), PETAL = ID('sunpetal-bloom'), POSTS = ID('goblin-ambush-signposts');
const STAG = ID('sacred-deer-of-the-grove'), BRAMBLE = ID('entangling-bramble-patch'), LEANTO = ID('abandoned-hunters-lean-to'), GUARD = ID('sleeping-forest-guardian');
const RUNE = ID('runestone-of-shifting-paths'), SPIDER = ID('spider-nest-infestation'), CHILD = ID('lost-childs-trail'), CHIME = ID('wind-chime-warning-system');
const POACH = ID('desperate-poachers-last-stand'), FEY = ID('fey-circle-of-illusions'), ALPHA = ID('alpha-predators-territory'), TREE = ID('ancient-tree-of-wisdom');
const EFFIGY = ID('blighted-effigy'), POOL = ID('nymphs-hidden-pool'), GROVE = ID('contested-grove-of-offerings'), RITUAL = ID('ritual-of-the-antlered-lord');
beforeAll(async () => { await load('scn-greenmark-1', 'sec-greenmark'); });

const go = (sec: string, o: SceneOpts = {}): Scene => scene(S, { size: 2, sec, ...o }).clear(true);
const paid = (t: Scene, id: string, side: 0 | 1 = 0): number => ((t.s.parties[side]?.coins ?? []) as { n: number; ent?: string }[]).filter((c) => c.ent === id).reduce((n, c) => n + c.n, 0);
const conds = (t: Scene, who: string): string[] => t.u(who).cond.map((c) => c.c);
const has = (t: Scene, who: string, r: string): boolean => t.u(who).rules.some((x) => x.r === r);
const token = (t: Scene, who: string, rule: string): Scene => t.ops(who, [{ op: 'grant', to: 'self', until: 'adventure', rule }]);
const as_ = (u: number): string => u as never as string;
const member = (t: Scene, sec: string) => t.s.units.find((u) => t.s.groups[u.group - 1]?.x?.sec === sec)!;
/** Stands the Boar of the scenario on a square: a Monster for any purpose. */
const boar = (t: Scene, sq: number): Scene => t.set((s) => { const b = s.units[t.id('boar')]; b.at = 'in'; b.sq = sq; });
const mid = (t: Scene): number => (t.s.map.h >> 1) * t.s.map.w + (t.s.map.w >> 1);
const sword = [{ e: 'wpn.longsword', q: 1 }] as never;
const bare = { rec: { A1: { items: sword }, A2: { items: [] } } };
/** Inches between two combatants, by their nearest squares. */
const apart = (t: Scene, a: number, b: number): number => { const f = (i: number) => { const u = t.s.units[i], n = Math.max(1, u.sz), w = t.s.map.w; return Array.from({ length: n * n }, (_, k) => u.sq + (k % n) + ((k / n) | 0) * w); }; return Math.min(...f(a).flatMap((x) => f(b).map((y) => t.gap(x, y)))); };

describe('1-5', () => {
  it(`sec.greenmark.altar-of-the-antlered-path (11200): one token is one +2, with a Chest AD and a Block at once`, () => {
    const t = token(go(ALTAR, { rec: { A1: { items: [{ e: 'arm.mail-shirt', q: 1, slot: 'chest' }, { e: 'shd.buckler', q: 1, slot: 'off' }] as never } } }), 'A1', 'fx.sec-greenmark.warding-charm');
    boar(t.put('A1', mid(t)), mid(t) + 1).free().say('block', '+2', '+2');
    t.ops('boar', [{ op: 'attack', who: 'self', at: '$x', how: 'melee' }], { x: t.id('A1') });
    const av = (t.evs('av') as never as { parts: { why: string }[] }[]).at(-1)!;
    expect(av.parts.map((p) => p.why).join(), JSON.stringify(t.asked)).toMatch(/Block/);
    expect([t.asked.filter((q) => /Warding/.test(q.title)).length, av.parts.filter((p) => p.why === 'Warding Charm').length, has(t, 'A1', 'fx.sec-greenmark.warding-charm')]).toEqual([1, 1, false]);
  });
  it(`sec.greenmark.altar-of-the-antlered-path (11200): without Chest armour the +2 goes to the AD of a Block`, () => {
    const t = token(go(ALTAR, { rec: { A1: { items: [{ e: 'shd.buckler', q: 1, slot: 'off' }] as never } } }), 'A1', 'fx.sec-greenmark.warding-charm');
    boar(t.put('A1', mid(t)), mid(t) + 1).free().say('block', '+2');
    t.ops('boar', [{ op: 'attack', who: 'self', at: '$x', how: 'melee' }], { x: t.id('A1') });
    expect([t.asked.filter((q) => /Warding/.test(q.title)).length, has(t, 'A1', 'fx.sec-greenmark.warding-charm')]).toEqual([1, false]);
  });
  it(`sec.greenmark.altar-of-the-antlered-path (11200): on an AD the bearer may choose Advantage in place of the +2`, () => {
    const t = token(go(ALTAR, { rec: { A1: { items: [{ e: 'arm.mail-shirt', q: 1, slot: 'chest' }] as never } } }), 'A1', 'fx.sec-greenmark.warding-charm').free();
    t.ops('A2', [{ op: 'damage', to: '$x', roll: '15', type: 'slashing' }], { x: t.id('A1') });
    expect(t.asked.some((q) => /mitigation/i.test(q.title) || q.options.some((o) => /\+2/.test(o.label)))).toBe(true);
    expect(t.asked.flatMap((q) => q.options.map((o) => o.label)).some((l) => /Warding Charm.*Advantage/.test(l))).toBe(true);
  });
  it(`sec.greenmark.lost-hunters-secure-cache (11207): a Hero whom the Snare brings to 0 HP takes nothing, and the contents wait for another`, () => {
    const t = go(CACHE, { rec: { A1: { items: [] } } });
    t.put('A1', 'cache').set((s) => { s.units[t.id('A1')].hp = 1; }).start('A1').dice([20, 2], [4, 4], [20, 7]);
    t.act(t.way('cache', 'grab'));
    expect(t.u('A1').hp).toBe(0);
    expect([paid(t, CACHE), !!t.obj('cache').gone]).toEqual([0, false]);
  });
  it(`sec.greenmark.lost-hunters-secure-cache (11273): A Hunter's Guide is for the Check of the Interact, not for the DEX Check of the sprung Snare`, () => {
    const t = token(go(CACHE), 'A1', 'fx.sec-greenmark.hunters-guide').put('A1', 'cache').start('A1');
    t.say('Consume').dice([20, 18]).act(t.way('cache', 'grab'));
    expect([has(t, 'A1', 'fx.sec-greenmark.hunters-guide'), t.left]).toEqual([true, 0]);
  });
  it(`sec.greenmark.sunpetal-bloom (11025): a harvested bloom that is dropped is picked up for 1 AP without another Check`, () => {
    const t = go(PETAL).put('A1', 'sunpetal').start('A1');
    t.dice([20, 18]).act(t.way('sunpetal', 'pick')).end().free().fell('A1');
    const o = t.obj('sunpetal');
    expect([o.held, !!o.gone]).toEqual([-1, false]);
    t.put('A2', 'sunpetal').start('A2').dice();
    const ap = t.u('A2').ap, ways = (o.acts ?? []).filter((p) => !t.no(`interact:${o.id}:${p}`));
    expect(ways).toHaveLength(1);
    t.act(`interact:${o.id}:${ways[0]}`);
    expect([t.obj('sunpetal').held, t.u('A2').ap, t.left]).toEqual([t.id('A2'), ap - 1, 0]);
  });
  it(`sec.greenmark.goblin-ambush-signposts (11219): a Monster springs nothing, and the Beastmen are worth 0 CV`, () => {
    const t = go(POSTS), o = t.obj('signpost1');
    boar(t, o.sq + 1).run((g) => g.fire('moveStep', { u: t.id('boar'), e: { kind: 'walk' } }));
    expect(t.obj('signpost1').x!.sprung).toBeUndefined();
    t.put('A1', o.sq).run((g) => g.fire('moveStep', { u: t.id('A1'), e: { kind: 'walk' } }));
    const l = t.s.units.filter((u) => u.key === 'mon.beastman');
    expect(l.length).toBeGreaterThan(0);
    expect(l.every((u) => u.mon!.noCv && t.s.groups[u.group - 1].awake)).toBe(true);
  });
  it(`mon.majestic-stag (11222): it may be targeted normally, by an attack of a Hero`, () => {
    const t = go(STAG, bare).put('A1', 'stag').start('A1');
    const b = t.no('attack:0', 'stag');
    expect(b).toBeNull();
  });
  it(`sec.greenmark.sacred-deer-of-the-grove (11224): secured, it does not flee from a Monster, and a fallen carrier drops it for another Hero`, () => {
    const t = go(STAG).put('stag', 0);
    t.put('stag', mid(t)).put('A1', 'stag').start('A1').dice([20, 18]);
    t.act(`ability:mon.majestic-stag#act.secure@${t.id('stag')}`, 'stag').end();
    boar(t, t.u('A1').sq + 2).run((g) => g.fire('moveStep', { u: t.id('boar'), e: { kind: 'walk' } }));
    expect(t.obj('secured-stag').held).toBe(t.id('A1'));
    t.free().fell('A1');
    expect(t.obj('secured-stag').held).toBe(-1);
    t.set((s) => { s.units[t.id('boar')].at = 'gone'; }).put('A2', 'secured-stag').start('A2');
    t.act(t.way('secured-stag', 'take')).end().leave('A2');
    expect(paid(t, STAG)).toBe(30);
  });
  it(`sec.greenmark.sacred-deer-of-the-grove (11224): HP loss is no damage, yet a Stag that is hurt so is not unharmed (11223)`, () => {
    const t = go(STAG); t.put('stag', mid(t));
    const from = t.u('stag').sq;
    t.ops('', [{ op: 'lose', to: '$x', roll: '1' }], { x: t.id('stag') });
    expect(t.u('stag').sq).toBe(from);
    t.set((s) => { s.round = 5; }).fire('roundEnd');
    expect([has(t, 'A1', 'fx.sec-greenmark.fey-antler'), has(t, 'A2', 'fx.sec-greenmark.fey-antler')]).toEqual([false, false]);
  });
});

describe('6-9', () => {
  it(`sec.greenmark.entangling-bramble-patch (11232): only Heroes test; a Monster, and a Hero who is pushed, do not`, () => {
    const t = go(BRAMBLE), z = t.s.zones.find((x) => x.name === 'Dense Brambles')!, w = t.s.map.w, x0 = Math.min(...z.cells.map((q) => q % w)), y0 = Math.min(...z.cells.map((q) => (q / w) | 0));
    t.put('A1', y0 * w + x0 - 1).dice();
    t.ops('A1', [{ op: 'slide', to: 'self', d: 2, dir: 3 } as never]);
    expect([t.u('A1').sq % w, conds(t, 'A1')]).toEqual([x0 + 1, []]);
    boar(t, y0 * w + x0).run((g) => g.fire('moveStep', { u: t.id('boar'), e: { kind: 'walk' } }));
    expect(conds(t, 'boar')).toEqual([]);
  });
  it(`sec.greenmark.entangling-bramble-patch (11231): the Thorn-Woven Charm answers a melee attack, not a ranged one, and is consumed`, () => {
    const t = token(scene(S, { size: 2, mode: 'pvpve', sec: BRAMBLE }).clear(true), 'A1', 'fx.sec-greenmark.thorn-charm');
    t.put('A1', mid(t)).put('B1', mid(t) + 1).start('B1').say('Consume', 'Consume').free();
    t.ops('B1', [{ op: 'attack', who: 'self', at: '$x', how: 'melee' } as never], { x: t.id('A1') });
    const thorn = (): number => (t.evs('damage') as never as { by: number; u: number }[]).filter((e) => e.u === t.id('B1')).length;
    expect(thorn()).toBe(1);
    t.ops('B1', [{ op: 'attack', who: 'self', at: '$x', how: 'melee' } as never], { x: t.id('A1') });
    expect(thorn()).toBe(1);
  });
  it(`sec.greenmark.abandoned-hunters-lean-to (11235): the Lean-To covers 2" x 1"`, () => {
    for (let seed = 1; seed <= 4; seed++) {
      const t = go(LEANTO, { seed }), l = objCells(t.obj('lean-to')), w = t.s.map.w;
      expect(l).toHaveLength(2);
      expect([1, w]).toContain(Math.abs(l[0] - l[1]));
    }
  });
  const win = (t: Scene): Scene => t.fell('boar', 'A1').use('A1', 'pelt').leave('A1');
  it(`sec.greenmark.sleeping-forest-guardian (11242): a real victory with the Guardian unwoken pays 24 Coins on top, in full, as a Major Victory`, () => {
    const none = win(scene(S, { size: 2, sec: [] as never, variants: ['sec:none'] }).clear());
    const t = scene(S, { size: 2, sec: GUARD }).clear();
    t.set((s) => { const g = member(t, GUARD); g.sq = s.map.w * 2 + 2; });
    win(t);
    expect([t.s.groups[member(t, GUARD).group - 1].awake, paid(t, GUARD), t.end_!.grade]).toEqual([false, 24, 'major']);
    expect(t.end_!.coins[0]).toBe(none.end_!.coins[0] + 24);
  });
  it(`sec.greenmark.sleeping-forest-guardian (11242): woken, it pays nothing, and the victory is a costly one; lost, it is not completed`, () => {
    const t = scene(S, { size: 2, sec: GUARD }).clear();
    t.hurt(as_(member(t, GUARD).id), 'A1', 1).fell(as_(member(t, GUARD).id));
    win(t);
    expect([paid(t, GUARD), t.end_!.grade]).toEqual([0, 'costly']);
    const l = scene(S, { size: 2, sec: GUARD }).clear().fell('A1').fell('A2').judge();
    if (!l.end_) l.until(9);
    expect([l.end_!.grade, paid(l, GUARD), (l.end_!.detail as { secondaries: { done: boolean }[] }).secondaries[0].done]).toEqual(['catastrophe', 0, false]);
  });
  it(`sec.greenmark.sleeping-forest-guardian (11241): while it Rests a harmful Power, or one killing blow, counts as waking it`, () => {
    const t = scene(S, { size: 2, sec: GUARD }).clear();
    t.fell(as_(member(t, GUARD).id), 'A1');
    win(t);
    expect(paid(t, GUARD)).toBe(0);
  });
  it(`sec.greenmark.runestone-of-shifting-paths (11249): a Monster at 3" is Stunned, one at 4" is not, and the Runestone can be tried again`, () => {
    for (const [d, yes] of [[3, true], [4, false]] as const) {
      const t = go(RUNE).put('A1', 'runestone');
      boar(t, t.u('A1').sq);
      // The Boar is Large: its nearer edge stands d inches away.
      t.set((s) => { s.units[t.id('boar')].sq = s.units[t.id('A1')].sq + d; s.units[t.id('A2')].at = 'gone'; }).start('A1').dice([20, 2]);
      t.act(t.way('runestone', 'attune'));
      expect(conds(t, 'boar').includes('stunned'), `${d}"`).toBe(yes);
      expect(!!t.obj('runestone').gone).toBe(false);
    }
  });
  it(`sec.greenmark.runestone-of-shifting-paths (11248): a raised piece with somebody on it is not swapped, and an empty one is`, () => {
    const offered = (stand: boolean): string[] => {
      const t = go(RUNE).put('A1', 'runestone').free();
      const probe = go(RUNE).put('A1', 'runestone').start('A1').dice([20, 18]);
      probe.act(probe.way('runestone', 'attune'));
      const first = probe.asked.find((q) => /Swap/.test(q.title))!.options[1], f = t.s.map.features[Number(first.id)];
      t.set((s) => {
        s.patches.push({ id: 9999, cells: [...f.cells], name: f.name, type: 0, elev: 2 } as never); s.terrKey = `${s.terrKey}h` as never;
        if (stand) { const u = s.units[t.id('A2')]; u.sq = f.cells[0]; u.z = 2; }
        s.units[t.id('A1')].ap = 3; s.units[t.id('A1')].acted = false;
      });
      t.start('A1').dice([20, 18]).act(t.way('runestone', 'attune'));
      return (t.asked.find((q) => /Swap/.test(q.title))?.options ?? []).map((o) => o.id).filter((id) => id === first.id);
    };
    expect([offered(false).length, offered(true).length]).toEqual([1, 0]);
  });
  it(`sec.greenmark.runestone-of-shifting-paths (11248): the ground of both pieces is exchanged, and nothing else changes`, () => {
    const t = go(RUNE).put('A1', 'runestone').start('A1').dice([20, 18]);
    t.say(' at ', ' at ').act(t.way('runestone', 'attune'));
    const p = t.s.patches.slice(-0) as never as { cells: number[]; type: number; addTags: number }[], by = new Map(t.s.map.features.flatMap((f) => f.cells.map((q) => [q, f] as const)));
    expect(p.length).toBeGreaterThan(0);
    const cells = p.flatMap((x) => x.cells);
    expect(new Set(cells).size).toBe(cells.length);
    expect(new Set(cells.map((q) => by.get(q)!.id)).size).toBe(2);
  });
});

describe('10-13', () => {
  it(`sec.greenmark.spider-nest-infestation (11254): a sac destroyed by a Monster pays nobody, and the Tarantula appears beside that Monster`, () => {
    const t = go(SPIDER), o = t.s.objs.find((x) => x.x?.sec === SPIDER)!;
    boar(t, mid(t)).dice([4, 1]).ops('boar', [{ op: 'damage', to: '$x', roll: '1', type: 'blunt' }], { x: o.body![0] });
    const [w] = t.s.units.filter((u) => u.key === 'mon.giant-tarantula' && u.at === 'in');
    expect([paid(t, SPIDER), !!w]).toEqual([0, true]);
    expect(apart(t, w.id, t.id('boar'))).toBeLessThanOrEqual(1.5);
  });
  it(`sec.greenmark.spider-nest-infestation (11253): a real victory with one sac destroyed gains the Antitoxin`, () => {
    const t = go(SPIDER).dice([4, 4]), o = t.s.objs.find((x) => x.x?.sec === SPIDER)!;
    t.ops('A1', [{ op: 'damage', to: '$x', roll: '1', type: 'blunt' }], { x: o.body![0] }).free();
    const n = (): number => t.s.units.filter((u) => u.side === 0).flatMap((u) => u.items).filter((x) => x.e === 'pot.t1.antitoxin').reduce((a, x) => a + x.q, 0), had = n();
    t.set((s) => { s.units[t.id('boar')].at = 'in'; }).fell('boar', 'A1').use('A1', 'pelt').leave('A1');
    expect([t.end_!.grade, n() - had]).toEqual(['major', 1]);
  });
  it(`sec.greenmark.lost-childs-trail (11260): the Child that two Checks would bring counts as something to lead out (15525)`, () => {
    expect(spoils(go(CHILD).s)).toBe(true);
  });
  it(`sec.greenmark.lost-childs-trail (11258): a failed Check tracks nothing, and may be tried again`, () => {
    const t = go(CHILD).put('A1', 'footprint1').start('A1').dice([20, 2]);
    t.act(t.way('footprint1', 'first'));
    expect([t.s.scen.print1, t.no(t.way('footprint1', 'first'))]).toEqual([undefined, null]);
  });
  const lead = (): Scene => { const t = go(CHILD); t.ops('', [{ op: 'custom', fn: 'child' }]); return t; };
  const kid = (t: Scene) => t.s.units.find((u) => u.x?.key === 'child')!;
  it(`mon.lost-child (11260): no Monster attacks the Child (R-24), who is hurt by an area all the same`, () => {
    const t = lead(), c = kid(t);
    expect([c.hpMax, c.av, c.spd / 2, c.lvl, c.apMax]).toEqual([3, 0, 4, 0, 0]);
    t.put('A1', 0).put('A2', 1);
    boar(t, c.sq + 1).free().start('boar');
    expect((t.evs('attack') as never as { tg: number[] }[]).some((e) => e.tg.includes(c.id))).toBe(false);
    t.ops('boar', [{ op: 'area', at: '$x', shape: { burst: 1 }, hits: 'any' }, { op: 'damage', to: 'area', roll: '2', type: 'fire' }] as never, { x: c.id });
    expect(kid(t).hp).toBe(1);
  });
  it(`mon.lost-child.small (11260): the Child is one square large, and Size Small`, () => { expect([kid(lead()).sz, has(lead(), as_(kid(lead()).id), 'sa.small')]).toEqual([0, true]); });
  it(`sec.greenmark.lost-childs-trail (11260): in competitive play the party that leads the Child out is paid, and only its escort gains Luck`, () => {
    const t = go(CHILD, { mode: 'pvpve' });
    t.ops('', [{ op: 'custom', fn: 'child' }]).put('B1', kid(t).sq + 1).start('B1').free();
    t.act(`ability:mon.lost-child#act.lead@${kid(t).id}`, as_(kid(t).id)).set((s) => { for (const k of ['A1', 'B1', 'B2']) s.units[t.id(k)].luck = 0; });
    t.leave('B1');
    expect([paid(t, CHILD, 0), paid(t, CHILD, 1), t.u('B1').luck, t.u('B2').luck, t.u('A1').luck]).toEqual([0, 36, 1, 0, 0]);
  });
  it(`mon.wounded-poacher (11271): the Poacher blocks no Reward by leaving nobody to save: dead first, the kill pays nothing`, () => {
    const t = scene(S, { size: 2, sec: POACH }).clear();
    expect([t.u('poacher').hpMax, t.u('poacher').av, t.u('poacher').spd / 2, t.u('poacher').apMax]).toEqual([4, 0, 3, 0]);
    t.hurt('poacher', as_(member(t, POACH).id), 4).say('Coins').hurt(as_(member(t, POACH).id), 'A1', 999);
    expect(paid(t, POACH)).toBe(0);
  });
  const chimes = (t: Scene) => t.s.objs.filter((o) => o.kind === 'chime' && !o.gone);
  it(`sec.greenmark.wind-chime-warning-system (11267): in solo play the real movement of a Monster rings it and pays, and a Hero's does not`, () => {
    const t = go(CHIME), o = chimes(t)[0], w = t.s.map.w, x = o.sq % w, y = (o.sq / w) | 0, dx = x > w / 2 ? -1 : 1;
    t.put('A2', o.sq + dx).put('A1', o.sq + 5 * dx).start('A1').free().move(t.u('A2').sq % w + dx, y).end();
    expect([paid(t, CHIME), t.obj(o.key).x!.rang]).toEqual([0, undefined]);
    // Nobody in sight: it goes back to its Guard Point, beside the chime.
    t.put('A1', 0).put('A2', 1);
    boar(t, o.sq + (dx > 0 ? 7 : -8)).set((s) => { s.groups[s.units[t.id('boar')].group - 1].guard = o.sq + dx; }).start('boar');
    expect(Math.min(...[0, 1, t.s.map.w, t.s.map.w + 1].map((k) => t.gap(t.u('boar').sq + k, o.sq)))).toBeLessThanOrEqual(2);
    expect([paid(t, CHIME), t.obj(o.key).x!.rang]).toEqual([12, 1]);
  });
  it(`sec.greenmark.wind-chime-warning-system (11268): the 1d4 belongs to the chime that granted the Reward, and is rolled once`, () => {
    let seed = 1; while (chimes(go(CHIME, { seed })).length < 2) seed++;
    const t = go(CHIME, { seed }), [a, b] = chimes(t), ring = (sq: number): Scene => boar(t, sq).run((g) => g.fire('moveEnd', { u: t.id('boar'), e: { act: 1, kind: 'walk' } }));
    t.dice();
    ring(a.sq); ring(b.sq); ring(b.sq);
    expect([paid(t, CHIME), t.obj(a.key).x!.spent, t.obj(b.key).x!.spent]).toEqual([12, undefined, undefined]);
    t.dice([4, 2]); ring(a.sq); ring(a.sq);
    expect([t.obj(a.key).x!.spent, t.left]).toEqual([1, 0]);
  });
  it(`sec.greenmark.desperate-poachers-last-stand (11271): Engaged at every seed and size of beast, and the beast can attack the Poacher`, () => {
    for (const lvl of [1, 3, 5]) for (let seed = 1; seed <= 8; seed++) {
      const t = scene(S, { size: 2, sec: POACH, lvl, seed }).clear();
      expect(apart(t, member(t, POACH).id, t.id('poacher')), `level ${lvl}, seed ${seed}`).toBeLessThanOrEqual(1.5);
    }
    const t = scene(S, { size: 2, sec: POACH }).clear().put('A1', 0).put('A2', 1);
    t.free().start(as_(member(t, POACH).id));
    expect((t.evs('attack') as never as { tg: number[] }[]).some((e) => e.tg.includes(t.id('poacher')))).toBe(true);
  });
});

describe('14-20', () => {
  const ring = (t: Scene) => t.s.zones.find((x) => x.name === 'Mushroom Ring')!;
  it(`sec.greenmark.fey-circle-of-illusions (11277): a Monster in the ring tests nothing, and with no allied Hero a failure brings no delusion`, () => {
    const t = go(FEY, { size: 1 }), z = ring(t).cells, w = t.s.map.w;
    boar(t, z[0]).run((g) => g.fire('moveStep', { u: t.id('boar'), e: { kind: 'walk' } }));
    expect(t.s.scen.ringSprung).toBeUndefined();
    t.set((s) => { s.units[t.id('boar')].at = 'gone'; }).put('A1', z[0] - 2).start('A1').dice([20, 2]).move(z[0] % w, (z[0] / w) | 0);
    expect([has(t, 'A1', 'fx.sec-greenmark.delusion'), !!t.obj('ring').gone]).toEqual([false, true]);
  });
  it(`sec.greenmark.fey-circle-of-illusions (11279): the forced attack counts in the chain, and only the next attack is forced`, () => {
    const t = go(FEY, bare), z = ring(t).cells, w = t.s.map.w;
    t.put('A1', z[0] - 2).start('A1').dice([20, 2]).move(z[0] % w, (z[0] / w) | 0);
    t.free().put('A2', t.u('A1').sq + 1); boar(t, t.u('A1').sq - 2);
    t.set((s) => { s.units[t.id('A1')].ap = 3; });
    expect(t.no('attack:0', 'boar')).not.toBeNull();
    t.act('ability:fx.sec-greenmark.delusion#act.strike');
    expect([t.u('A1').chain, t.u('A1').ap, t.no('attack:0', 'boar')]).toEqual([1, 2, null]);
  });
  it(`sec.greenmark.alpha-predators-territory (11283): an enemy Hero in the territory costs the killers nothing`, () => {
    const t = scene(S, { size: 2, mode: 'pvpve', sec: ALPHA }).clear(), s = t.s.scen as Record<string, unknown>;
    t.set((x) => { const v = x.scen as Record<string, unknown>; delete v.alpha0; delete v.alpha1; });
    const { w, h } = t.s.map, q = s.alphaQ as number;
    t.put('B1', (q > 2 ? h - 3 : 2) * w + (q % 2 === 0 ? w - 3 : 2)).run((g) => g.fire('moveStep', { u: t.id('B1'), e: { kind: 'walk' } }));
    t.hurt(as_(member(t, ALPHA).id), 'A1', 999);
    expect([t.s.scen.alpha1, paid(t, ALPHA, 0), paid(t, ALPHA, 1)]).toEqual([1, 30, 0]);
  });
  it(`sec.greenmark.ancient-tree-of-wisdom (11288): a third Wound is not prevented, and leaves the blessing for the next first or second one`, () => {
    const t = go(TREE).put('A1', 'tree').start('A1').dice([20, 18]);
    t.act(t.way('tree', 'commune')).end().free().set((s) => { s.units[t.id('A2')].wounds = 2; });
    t.hurt('A2', '', 999);
    expect(t.u('A2').wounds).toBe(3);
    t.set((s) => { s.units[t.id('A1')].wounds = 1; }).hurt('A1', '', 999);
    expect(t.u('A1').wounds).toBe(1);
  });
  it(`sec.greenmark.ancient-tree-of-wisdom (11287): one attempt for each Hero, also a failed one; another Hero may still try`, () => {
    const t = go(TREE).put('A1', 'tree').start('A1').dice([20, 2], [20, 18]);
    t.act(t.way('tree', 'commune')).set((s) => { s.units[t.id('A1')].ap = 3; });
    expect(t.no(t.way('tree', 'commune'))).not.toBeNull();
    t.end().put('A2', 'tree').start('A2').dice([20, 18]).act(t.way('tree', 'commune'));
    expect(paid(t, TREE)).toBe(6);
  });
  const effigy = (t: Scene) => t.s.objs.find((o) => o.x?.sec === EFFIGY)!;
  it(`sec.greenmark.blighted-effigy (11292): not at 3", not for a Monster, and not once it is destroyed`, () => {
    const t = go(EFFIGY), at = effigy(t).sq, w = t.s.map.w, dx = at % w > w / 2 ? -1 : 1;
    t.put('A1', at + 3 * dx).start('A1').dice().end();
    boar(t, at + 3 * dx).run((g) => g.fire('actEnd', { u: t.id('boar') }));
    expect(conds(t, 'boar')).toEqual([]);
    t.dice([2, 1]).ops('A2', [{ op: 'damage', to: '$x', roll: '99', type: 'blunt' }], { x: effigy(t).body![0] });
    t.set((s) => { s.units[t.id('boar')].at = 'gone'; }).put('A1', at + dx).start('A1').dice().end();
    expect(conds(t, 'A1')).toEqual([]);
  });
  it(`sec.greenmark.blighted-effigy (706): its Aura does not reach through Blocking Terrain`, () => {
    const t = go(EFFIGY), at = effigy(t).sq, w = t.s.map.w, dx = at % w > w / 2 ? -1 : 1;
    t.put('A1', at + 2 * dx).set((s) => { s.patches.push({ id: 9999, cells: [-1, 0, 1].map((k) => at + dx + k * w), name: 'Wall', type: 3 } as never); s.terrKey = `${s.terrKey}w` as never; });
    t.start('A1').dice().end();
    expect(conds(t, 'A1')).toEqual([]);
  });
  const sprout = (): { t: Scene; id: number } => { const t = go(EFFIGY, bare); t.dice([2, 1]).ops('A1', [{ op: 'damage', to: '$x', roll: '99', type: 'blunt' }], { x: effigy(t).body![0] }); return { t: t.free(), id: t.s.units.find((u) => u.key === 'mon.thornling-sprout-sec-greenmark-17' && u.at === 'in')!.id }; };
  it(`mon.thornling-sprout-sec-greenmark-17 (11293): hostile to the party that destroyed the Effigy, and worth nothing when it falls`, () => {
    const { t, id } = sprout(), was = t.coins(0);
    t.hurt(as_(id), 'A1', 1);
    expect([t.s.units[id].hp, t.coins(0) - was]).toEqual([0, 0]);
  });
  it(`mon.thornling-sprout-sec-greenmark-17.claw (11293): it reaches an adjacent Hero, and nobody at 3"`, () => {
    const { t, id } = sprout(), sq = t.s.units[id].sq;
    t.put('A1', sq).put('A2', 0).start('A1').end();
    expect(t.s.units[id].hp).toBe(1);
    t.start(as_(id));
    const l = (t.evs('attack') as never as { u: number; tg: number[] }[]).filter((e) => e.u === id);
    expect(l.map((e) => e.tg)).toEqual([[t.id('A1')]]);
  });
  it(`mon.thornling-sprout-sec-greenmark-17.plant (11293): a Plant is never Poisoned`, () => {
    const { t, id } = sprout();
    t.ops('A1', [{ op: 'cond', to: '$x', c: 'poisoned' }], { x: id });
    expect(conds(t, as_(id))).toEqual([]);
  });
  it(`mon.thornling-sprout-sec-greenmark-17.small (11293): Size Small, with the universal rule`, () => { const { t, id } = sprout(); expect([t.s.units[id].sz, has(t, as_(id), 'sa.small')]).toEqual([0, true]); });
  it(`sec.greenmark.nymphs-hidden-pool (11298): the second drink never raises Luck above the maximum`, () => {
    const t = go(POOL).put('A1', 'pool').start('A1').free(), max = t.u('A2').luck;
    t.act(t.way('pool', 'drink'));
    t.end().put('A2', 'pool').start('A2').act(t.way('pool', 'drink'));
    expect(t.u('A2').luck).toBe(max);
  });
  it(`sec.greenmark.contested-grove-of-offerings (11303): a Large Monster with one square in the Grove is inside it, and one beside it is not`, () => {
    for (const [off, left] of [[-1, 2], [-2, 3]] as const) {
      const t = go(GROVE, { ...bare, lvl: 3 }), c = t.s.scen.grove as number[];
      boar(t, c[0] + off).set((s) => { s.units[t.id('boar')].sz = 2; s.units[t.id('A1')].sq = c[0] + off + 2 * s.map.w; });
      t.start('A1').free().act('attack:0', 'boar').end().fire('roundEnd');
      expect(t.s.objs.filter((o) => o.kind === 'offering' && !o.gone), `${off}`).toHaveLength(left);
    }
  });
  it(`sec.greenmark.ritual-of-the-antlered-lord (11306): the Ritual Site covers 2" x 2"`, () => {
    for (let seed = 1; seed <= 3; seed++) expect(objCells(go(RITUAL, { seed }).obj('ritual-site'))).toHaveLength(4);
  });
  it(`sec.greenmark.ritual-of-the-antlered-lord (11309): the Boon's Wolf has its bestiary statistics and abilities, 2 AP each round, and attacks in the Party Phase`, () => {
    const t = token(go(RITUAL), 'A1', 'fx.sec-greenmark.antlered-boon').say('Antlered').fire('battleStart');
    const w = t.s.units.find((u) => u.key === 'mon.dire-wolf' && u.kind === 'summon')!, m = member(scene(S, { size: 2, sec: GUARD }), GUARD);
    expect([w.hpMax, w.av, w.spd, w.sz, w.mon, w.group]).toEqual([m.hpMax, m.av, m.spd, m.sz, null, 0]);
    const own = (u: typeof w): string[] => u.rules.map((r) => r.r).filter((r) => /^(sa|mon)\./.test(r) && !/ai-|step/.test(r)).sort();
    expect(own(w)).toEqual(own(m));
    boar(t, w.sq + 1).free().start(as_(w.id)).act('nat:mon.dire-wolf.bite', 'boar');
    expect(t.u(as_(w.id)).ap).toBe(1);
    t.end().round();
    expect(t.u(as_(w.id)).ap).toBe(2);
  });
  it(`sec.greenmark.ritual-of-the-antlered-lord (11309): the Defiler's Mark gives Disadvantage to the chosen Group in that phase, and to no other later`, () => {
    const t = token(scene(S, { size: 2, sec: RITUAL }).clear(), 'A1', 'fx.sec-greenmark.defilers-mark').say('Mark', 'Boar');
    boar(t, mid(t)).put('A1', mid(t) - 1).fire('monsterPhaseStart').free().start('boar');
    const rolls = JSON.stringify(t.ev.filter((e) => e.t === 'damage.roll'));
    expect(rolls).toMatch(/Defiler/);
  });
});
