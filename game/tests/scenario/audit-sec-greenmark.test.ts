// Audit of the Greenmark Secondary Objectives (11195-11310). Expected values come from the text: the unit of Coins is 2 + (4 x APL), so 6 at APL 1.
import { beforeAll, describe, expect, it } from 'vitest';
import { legal } from '../kit.ts';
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
    boar(t, o.sq + 1).run((g) => g.fire('actEnd', { u: t.id('boar') }));
    expect(t.obj('signpost1').x!.sprung).toBeUndefined();
    t.put('A1', o.sq).run((g) => g.fire('actEnd', { u: t.id('A1') }));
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
  it(`sec.greenmark.entangling-bramble-patch (11232, R-327): only Heroes test, for each square that they are moved through as well; a Monster does not`, () => {
    const t = go(BRAMBLE), z = t.s.zones.find((x) => x.name === 'Dense Brambles')!, w = t.s.map.w, x0 = Math.min(...z.cells.map((q) => q % w)), y0 = Math.min(...z.cells.map((q) => (q / w) | 0));
    t.put('A1', y0 * w + x0 - 1).dice([20, 20], [20, 1]);
    // 1385: Difficult Terrain counts double, so that 4" are 2 squares.
    t.ops('A1', [{ op: 'slide', to: 'self', d: 4, dir: 3 } as never]);
    expect([t.u('A1').sq % w, conds(t, 'A1'), t.left]).toEqual([x0 + 1, ['immobilized'], 0]);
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

/* The second auditor. */
describe('closing', () => {
  const CHARM = 'fx.sec-greenmark.warding-charm', AD = 'Advantage on the AD';
  const secs = (t: Scene) => (t.end_!.detail as { secondaries: { id: string; done: boolean }[] }).secondaries;
  const owner = (t: Scene, id: string): 0 | 1 => (t.s.scen.secOf as Record<string, 0 | 1>)[id];
  /** Impassable ground on these squares, so that nobody can be placed there. */
  const block = (t: Scene, l: number[], type = 2): Scene => t.set((s) => { s.patches.push({ id: 9998, cells: l, name: 'Block', type } as never); s.terrKey = `${s.terrKey}b` as never; });
  const four = (t: Scene, q: number): number[] => [q - 1, q + 1, q - t.s.map.w, q + t.s.map.w];
  /** An open 9 x 9 about a square near the middle, so that only what the test lays there counts. */
  const plain = (t: Scene): number => { const c = mid(t), w = t.s.map.w; t.set((s) => { s.patches.push({ id: 9997, cells: Array.from({ length: 81 }, (_, i) => c + (i % 9) - 4 + (((i / 9) | 0) - 4) * w), name: 'Lawn', type: 0, clearTags: 0xffff, elev: 0 } as never); s.terrKey = `${s.terrKey}p` as never; }); return c; };
  const crowd = (t: Scene, id: string, how: string, mon: string, dice: [number, number][]): number[] => {
    const q = plain(t), key = t.s.objs.find((o) => o.x?.sec === id)!.key;
    t.set((s) => { const o = s.objs.find((x) => x.key === key)!; o.sq = q + 1; delete (o as { cells?: unknown }).cells; const u = s.units[t.id('A1')]; u.sq = q; });
    block(t, four(t, q));
    t.start('A1').dice(...dice).act(t.way(key, how));
    return t.s.units.filter((u) => u.key === mon && u.at === 'in').map((u) => apart(t, u.id, t.id('A1')));
  };

  it(`sec.greenmark.altar-of-the-antlered-path (11200): Advantage on a Chest AD rolls one more die, ignores the lowest, adds no +2, and spends the token`, () => {
    const mail = { rec: { A1: { items: [{ e: 'arm.mail-shirt', q: 1, slot: 'chest' }] as never } } };
    const hit = (t: Scene): Scene => t.ops('A2', [{ op: 'damage', to: '$x', roll: '15', type: 'slashing' }], { x: t.id('A1') });
    const die = 6, lost = (t: Scene): number => t.u('A1').hpMax - t.u('A1').hp;
    const one = hit(go(ALTAR, mail).dice([die, 3]));
    const t = hit(token(go(ALTAR, mail), 'A1', CHARM).say(AD).dice([die, 1], [die, 3]));
    expect([t.left, lost(t), has(t, 'A1', CHARM)]).toEqual([0, lost(one), false]);
    // Spent: the next AD is an ordinary one.
    const asked = t.asked.length; t.set((s) => { s.units[t.id('A1')].hp = s.units[t.id('A1')].hpMax; }).dice([die, 1]); hit(t);
    expect([t.left, t.asked.slice(asked).some((q) => /Warding/.test(q.title))]).toEqual([0, false]);
  });
  it(`sec.greenmark.altar-of-the-antlered-path (11200): with a Chest AD and a Block at once, the bearer may give the Advantage to the AD of the Block, and only that one`, () => {
    const t = token(go(ALTAR, { rec: { A1: { items: [{ e: 'arm.mail-shirt', q: 1, slot: 'chest' }, { e: 'shd.buckler', q: 1, slot: 'off' }] as never } } }), 'A1', CHARM);
    boar(t.put('A1', mid(t)), mid(t) + 1).free().say('block', 'Advantage on the AD of the Block');
    t.ops('boar', [{ op: 'attack', who: 'self', at: '$x', how: 'melee' }], { x: t.id('A1') });
    const parts = (t.evs('av').at(-1) as never as { parts: { why: string }[] }).parts;
    expect([has(t, 'A1', CHARM), parts.filter((p) => p.why === 'Warding Charm').length]).toEqual([false, 0]);
    // Each AD and each benefit is asked for by itself, and the last answer is the one that took the token.
    expect(t.asked.flatMap((q) => q.options.map((o) => o.label)).filter((l) => /Warding/.test(l)).at(-1)).toMatch(/of the Block/);
  });
  it(`sec.greenmark.altar-of-the-antlered-path (11201): the Dire Wolf stands adjacent by the diagonal when nothing else is free (469)`, () => {
    expect(crowd(go(ALTAR), ALTAR, 'pray', 'mon.dire-wolf', [[20, 2]])).toEqual([1.5]);
  });
  it(`sec.greenmark.abandoned-hunters-lean-to (11238): three Tarantulas all stand adjacent, by the diagonal too, and at once (469)`, () => {
    const l = crowd(go(LEANTO), LEANTO, 'search', 'mon.giant-tarantula', [[20, 2], [3, 3]]);
    expect(l).toHaveLength(3);
    expect(Math.max(...l)).toBeLessThanOrEqual(1.5);
  });
  it(`sec.greenmark.abandoned-hunters-lean-to (11235): against an edge at every seed, on both squares, out of the deployment zones, and searched from beside either`, () => {
    for (let seed = 1; seed <= 12; seed++) {
      const t = go(LEANTO, { seed, mode: 'pvpve' }), { w, h } = t.s.map, zone = [...(t.s.map.zones.A ?? []), ...(t.s.map.zones.B ?? [])], l = objCells(t.obj('lean-to'));
      expect(l).toHaveLength(2);
      for (const q of l) { expect(q % w === 0 || q % w === w - 1 || q < w || q >= w * (h - 1), `seed ${seed}`).toBe(true); expect(zone.includes(q), `seed ${seed}`).toBe(false); }
    }
    for (const i of [0, 1]) {
      const t = go(LEANTO), l = objCells(t.obj('lean-to')), other = l[1 - i], w = t.s.map.w;
      const q = [-1, 1, -w, w].map((d) => l[i] + d).find((x) => x >= 0 && x < w * t.s.map.h && !l.includes(x) && t.gap(x, l[i]) === 1 && t.gap(x, other) > 1.5) ?? -1;
      if (q < 0) continue;
      block(t, []).set((s) => { s.units[t.id('A1')].sq = q; }).start('A1');
      expect(t.no(t.way('lean-to', 'search'))).toBeNull();
    }
  });
  it(`sec.greenmark.spider-nest-infestation (11254): the Tarantula stands adjacent to the attacker by the diagonal when nothing else is free (469)`, () => {
    const t = go(SPIDER), q = plain(t), o = t.s.objs.find((x) => x.x?.sec === SPIDER)!;
    t.set((s) => { s.units[t.id('A1')].sq = q; }); block(t, four(t, q));
    t.dice([4, 2]).ops('A1', [{ op: 'damage', to: '$x', roll: '1', type: 'blunt' }], { x: o.body![0] });
    expect(t.s.units.filter((u) => u.key === 'mon.giant-tarantula' && u.at === 'in').map((u) => apart(t, u.id, t.id('A1')))).toEqual([1.5]);
  });

  const over = (t: Scene, side: 'A1' | 'B1'): Scene => t.fell('boar', side).use(side, 'pelt').leave(side);
  it(`sec.greenmark.sleeping-forest-guardian (11242): in competitive play only the party whose objective it is completes it, by winning`, () => {
    for (const who of ['A1', 'B1'] as const) {
      const t = scene(S, { size: 1, mode: 'pvpve', sec: GUARD }).clear();
      t.set((s) => { const g = member(t, GUARD); g.sq = s.map.w * 2 + 2; });
      const own = owner(t, GUARD), side = who === 'A1' ? 0 : 1;
      over(t, who); if (!t.end_) t.until(9);
      expect(t.end_!.winner, `${who}: ${t.end_!.why}`).toBe(side);
      const x = secs(t).find((y) => y.id === GUARD)!;
      expect([x.done, paid(t, GUARD, 0), paid(t, GUARD, 1)], who).toEqual([own === side, own === 0 && side === 0 ? 24 : 0, own === 1 && side === 1 ? 24 : 0]);
    }
  });
  it(`sec.greenmark.sleeping-forest-guardian (11241): a Dire Bear at APL 3, worth 4 x 14 while it sleeps, and nothing once pushed`, () => {
    const t = scene(S, { size: 2, sec: GUARD, lvl: 3 }).clear(); t.set((s) => { const g = member(t, GUARD); g.sq = s.map.w * 2 + 2; });
    expect(member(t, GUARD).key).toBe('mon.dire-bear');
    over(t, 'A1'); expect([paid(t, GUARD), t.end_!.grade]).toEqual([56, 'major']);
    const u = scene(S, { size: 2, sec: GUARD }).clear(), g = member(u, GUARD);
    u.put('A1', g.sq).start('A1').free().act('push', as_(g.id)).end();
    over(u, 'A1'); expect([paid(u, GUARD), u.end_!.grade]).toEqual([0, 'costly']);
  });
  it(`sec.greenmark.runestone-of-shifting-paths (11248): a Large Monster with one square on a raised piece keeps it in place, and one beside it does not`, () => {
    const probe = go(RUNE).put('A1', 'runestone').start('A1').dice([20, 18]);
    probe.act(probe.way('runestone', 'attune'));
    const { w } = probe.s.map, pick = probe.asked.find((q) => /Swap/.test(q.title))!.options.slice(1).map((o) => Number(o.id));
    const f = probe.s.map.features[pick[0]], x0 = Math.min(...f.cells.map((q) => q % w)), left = f.cells.find((q) => q % w === x0)!;
    const offered = (off: number): boolean => {
      const t = go(RUNE).put('A1', 'runestone');
      t.set((s) => { s.patches.push({ id: 9999, cells: [...f.cells], name: f.name, type: 0, elev: 2 } as never); s.terrKey = `${s.terrKey}h` as never; const b = s.units[t.id('boar')]; b.at = 'in'; b.sz = 2; b.sq = left + off; });
      t.start('A1').dice([20, 18]).act(t.way('runestone', 'attune'));
      return !!t.asked.find((q) => /Swap/.test(q.title))?.options.some((o) => o.id === String(pick[0]));
    };
    expect([offered(-2), offered(-1)]).toEqual([true, false]);
  });
  it(`sec.greenmark.runestone-of-shifting-paths (11248): a piece under any square of an objective of 2" x 2" is no "non-objective terrain piece"`, () => {
    const probe = go(RUNE).put('A1', 'runestone').start('A1').dice([20, 18]);
    probe.act(probe.way('runestone', 'attune'));
    const id = probe.asked.find((q) => /Swap/.test(q.title))!.options[1].id, f = probe.s.map.features[Number(id)], w = probe.s.map.w;
    const t = go(RUNE).put('A1', 'runestone');
    t.set((s) => { const q = f.cells[0]; s.objs.push({ ...structuredClone(s.objs.find((o) => o.key === 'runestone')!), id: 9990, key: 'site', sq: q - 1, cells: [q - 1, q, q - 1 + w, q + w] } as never); });
    t.start('A1').dice([20, 18]).act(t.way('runestone', 'attune'));
    expect(!!t.asked.find((q) => /Swap/.test(q.title))?.options.some((o) => o.id === id)).toBe(false);
  });
  it(`sec.greenmark.lost-childs-trail (11260): a second Hero takes over once the first is down, and the Luck goes to that one alone`, () => {
    const t = go(CHILD); t.ops('', [{ op: 'custom', fn: 'child' }]).free();
    const c = t.s.units.find((u) => u.x?.key === 'child')!, lead = `ability:mon.lost-child#act.lead@${c.id}`;
    t.put('A1', c.sq).start('A1').act(lead, as_(c.id)).end().fell('A1');
    expect(t.s.units[c.id].at).toBe('in');
    t.set((s) => { for (const k of ['A1', 'A2']) s.units[t.id(k)].luck = 0; }).put('A2', t.s.units[c.id].sq).start('A2');
    const ap = t.u('A2').ap; t.act(lead, as_(c.id));
    expect(t.u('A2').ap).toBe(ap - 1);
    t.leave('A2');
    expect([paid(t, CHILD), t.u('A1').luck, t.u('A2').luck]).toEqual([36, 0, 1]);
  });
  it(`sec.greenmark.lost-childs-trail (11257): both Footprints lie in one line toward the nearest edge, the second closer to it`, () => {
    for (let seed = 1; seed <= 12; seed++) {
      const t = go(CHILD, { seed }), { w, h } = t.s.map, a = t.obj('footprint1').sq, b = t.obj('footprint2').sq, e = (q: number): number => Math.min(q % w, w - 1 - (q % w), (q / w) | 0, h - 1 - ((q / w) | 0));
      expect(a % w === b % w || ((a / w) | 0) === ((b / w) | 0)).toBe(true);
      expect(e(b)).toBeLessThan(e(a));
    }
  });
  it(`sec.greenmark.desperate-poachers-last-stand (11273): the Guide is not offered for a Check of no hazard, serves once, and is no reward for a Monster's killing blow`, () => {
    const t = token(go(PETAL), 'A1', 'fx.sec-greenmark.hunters-guide').put('A1', 'sunpetal').start('A1').say('Consume').dice([20, 2]);
    t.act(t.way('sunpetal', 'pick'));
    expect([has(t, 'A1', 'fx.sec-greenmark.hunters-guide'), !!t.obj('sunpetal').gone]).toEqual([true, true]);
    const u = scene(S, { size: 2, sec: POACH }).clear();
    u.hurt(as_(member(u, POACH).id), 'boar', 999);
    expect([paid(u, POACH), has(u, 'A1', 'fx.sec-greenmark.hunters-guide'), has(u, 'A2', 'fx.sec-greenmark.hunters-guide')]).toEqual([0, false, false]);
  });
  it(`sec.greenmark.desperate-poachers-last-stand (11273): in competitive play the party of the killing blow chooses, and one Hero of that party bears the Guide`, () => {
    const t = scene(S, { size: 2, mode: 'pvpve', sec: POACH }).clear().say('Guide');
    t.hurt(as_(member(t, POACH).id), 'B1', 999);
    expect(['A1', 'A2', 'B1', 'B2'].filter((k) => has(t, k, 'fx.sec-greenmark.hunters-guide')).map((k) => k[0])).toEqual(['B']);
    expect([paid(t, POACH, 0), paid(t, POACH, 1)]).toEqual([0, 0]);
  });
  const effigyOn = (t: Scene): number => { const q = plain(t); t.set((s) => { const o = s.objs.find((x) => x.x?.sec === EFFIGY)!; o.sq = q; for (const b of o.body ?? []) s.units[b].sq = q; }); return q; };
  it(`sec.greenmark.blighted-effigy (706): Cover does not stop the Aura, a passed Check does no harm, and it tests at each end of an activation`, () => {
    const t = go(EFFIGY), q = effigyOn(t), w = t.s.map.w;
    block(t, [-1, 0, 1].map((k) => q + 1 + k * w), 1).set((s) => { s.units[t.id('A1')].sq = q + 2; });
    t.start('A1').dice([20, 18]).end();
    expect([t.left, conds(t, 'A1')]).toEqual([0, []]);
    t.round().start('A1').dice([20, 1]).end();
    expect([t.left, conds(t, 'A1')]).toEqual([0, ['weakened']]);
  });
  it(`sec.greenmark.blighted-effigy (11293): both Sprouts stand adjacent to the destroyed Effigy when only diagonals are free (469), and a Monster's blow pays nobody`, () => {
    const t = go(EFFIGY), q = effigyOn(t); block(t, four(t, q));
    boar(t, 0).dice([2, 2]).ops('boar', [{ op: 'damage', to: '$x', roll: '99', type: 'blunt' }], { x: t.s.objs.find((o) => o.x?.sec === EFFIGY)!.body![0] });
    const l = t.s.units.filter((u) => u.key === 'mon.thornling-sprout-sec-greenmark-17' && u.at === 'in');
    // 469: on the grid, adjacent is to "overlap or neighbour", so one of them may stand where the Effigy was.
    expect([l.map((u) => t.gap(u.sq, q)), paid(t, EFFIGY)]).toEqual([[0, 1.5], 0]);
  });
  const left = (t: Scene): number => t.s.objs.filter((o) => o.kind === 'offering' && !o.gone).length;
  const bolt = { rec: { A1: { items: [], powers: ['pow.divine.sacred-flame'] as never } } };
  const cast = (n: number): Scene => {
    const t = go(GROVE, bolt), c = t.s.scen.grove as number[];
    boar(t, c[4]).put('A1', c[4] + 4).set((s) => { s.units[t.id('A1')].nrg = 9; }).start('A1');
    return t.dice([20, n]).act('power:pow.divine.sacred-flame', 'boar').free();
  };
  it(`sec.greenmark.contested-grove-of-offerings (11303): a harmful Power whose Casting Check fails is not resolved against anybody, and one that is cast desecrates`, () => {
    const no = cast(2); no.end().fire('roundEnd'); expect(left(no)).toBe(3);
    const t = go(GROVE, bolt), c = t.s.scen.grove as number[];
    boar(t, c[4]).put('A1', c[4] + 4).set((s) => { s.units[t.id('A1')].nrg = 9; }).free().say('boar').start('A1');
    t.ops('A1', [{ op: 'cast', p: "'pow.divine.sacred-flame'", ap: 0, nrg: 0, mods: [{ q: 'castAdv' }, { q: 'cast', v: 30 }] }] as never);
    t.end().fire('roundEnd'); expect(left(t)).toBe(2);
  });
  it(`sec.greenmark.contested-grove-of-offerings (11303): two attacks in one round desecrate one token, never a carried one, and a later quiet round none`, () => {
    const t = go(GROVE, bare), c = t.s.scen.grove as number[];
    t.set((s) => { for (const o of s.objs.filter((x) => x.kind === 'offering').slice(0, 1)) o.held = t.id('A2'); });
    boar(t, c[4]).put('A1', c[4]).start('A1').free().act('attack:0', 'boar').act('attack:0', 'boar').end().fire('roundEnd');
    expect([left(t), t.s.objs.filter((o) => o.kind === 'offering' && o.held >= 0 && !o.gone).length]).toEqual([2, 1]);
    t.set((s) => { s.round++; }).fire('roundEnd'); expect(left(t)).toBe(2);
  });
  it(`sec.greenmark.ritual-of-the-antlered-lord (11306): 2" x 2" at every seed, free of the zones, and adjacent from beside its far square`, () => {
    for (let seed = 1; seed <= 12; seed++) {
      const t = go(RITUAL, { seed, mode: 'pvpve' }), l = objCells(t.obj('ritual-site')), zone = [...(t.s.map.zones.A ?? []), ...(t.s.map.zones.B ?? [])];
      expect([l.length, l.some((q) => zone.includes(q))]).toEqual([4, false]);
    }
    const t = go(RITUAL), q = plain(t), w = t.s.map.w;
    t.set((s) => { const o = s.objs.find((x) => x.key === 'ritual-site')!; o.sq = q; o.cells = [q, q + 1, q + w, q + w + 1]; s.units[t.id('A1')].sq = q + 2 * w + 2; }).start('A1');
    expect(t.no(t.way('ritual-site', 'advance'))).toBeNull();
  });
  it(`sec.greenmark.ritual-of-the-antlered-lord (11308): a defiled success is lost again, so that three passed Checks and one defilement are not enough`, () => {
    const t = scene(S, { size: 2, mode: 'pvpve', sec: RITUAL }).clear(true), r = owner(t, RITUAL), [a, d] = r === 0 ? ['A', 'B'] : ['B', 'A'];
    const go_ = (who: string, how: string): void => { t.put(who, 'ritual-site').set((s) => { s.units[t.id(who)].acted = false; s.units[t.id(who)].ap = 3; }).start(who).dice([20, 19]).act(t.way('ritual-site', how)).end(); };
    go_(`${a}1`, 'advance'); go_(`${a}2`, 'advance'); go_(`${d}1`, 'defile'); go_(`${a}1`, 'advance');
    expect(paid(t, RITUAL, r)).toBe(0);
    go_(`${a}2`, 'advance');
    expect([paid(t, RITUAL, r), paid(t, RITUAL, (1 - r) as 0)]).toEqual([36, 0]);
  });
  it(`sec.greenmark.ritual-of-the-antlered-lord (11309): the Defiler's Mark ends with the Monster Phase, before the round does`, () => {
    const t = token(scene(S, { size: 2, sec: RITUAL }).clear(), 'A1', 'fx.sec-greenmark.defilers-mark').say('Mark', 'Boar');
    boar(t, mid(t)).put('A1', mid(t) - 1).fire('monsterPhaseStart').free();
    const swing = (): boolean => { const n = t.ev.length; t.ops('boar', [{ op: 'attack', who: 'self', at: '$x', how: 'melee' }], { x: t.id('A1') }); return /Defiler/.test(JSON.stringify(t.ev.slice(n))); };
    expect(swing()).toBe(true);
    t.set((s) => { s.units[t.id('A1')].hp = s.units[t.id('A1')].hpMax; }).fire('monsterPhaseEnd');
    expect(swing()).toBe(false);
  });
  it(`sec.greenmark.lost-childs-trail (15525): the Child counts by itself, in play where nothing else could be led or carried out`, () => {
    const o = { mode: 'pvpve' } as const, other = spoils(go(TREE, o).s);
    expect([other, spoils(go(CHILD, o).s)]).toEqual([false, true]);
  });
});

/* Sweep 3, auditor b1. */
describe('sweep 3', () => {
  /** Impassable ground on these squares, so that nobody can be placed there. */
  const block = (t: Scene, l: number[], type = 2): Scene => t.set((s) => { s.patches.push({ id: 9998, cells: l, name: 'Block', type } as never); s.terrKey = `${s.terrKey}b` as never; });
  const four = (t: Scene, q: number): number[] => [q - 1, q + 1, q - t.s.map.w, q + t.s.map.w];
  /** An open 9 x 9 about a square near the middle, so that only what the test lays there counts. */
  const plain = (t: Scene): number => { const c = mid(t), w = t.s.map.w; t.set((s) => { s.patches.push({ id: 9997, cells: Array.from({ length: 81 }, (_, i) => c + (i % 9) - 4 + (((i / 9) | 0) - 4) * w), name: 'Lawn', type: 0, clearTags: 0xffff, elev: 0 } as never); s.terrKey = `${s.terrKey}p` as never; }); return c; };
  const crowd = (t: Scene, id: string, how: string, mon: string, dice: [number, number][]): number[] => {
    const q = plain(t), key = t.s.objs.find((o) => o.x?.sec === id)!.key;
    t.set((s) => { const o = s.objs.find((x) => x.key === key)!; o.sq = q + 1; delete (o as { cells?: unknown }).cells; const u = s.units[t.id('A1')]; u.sq = q; });
    block(t, four(t, q));
    t.start('A1').dice(...dice).act(t.way(key, how));
    return t.s.units.filter((u) => u.key === mon && u.at === 'in').map((u) => apart(t, u.id, t.id('A1')));
  };

  const ring = (t: Scene, q: number, r: number, free: number[] = []): number[] => { const w = t.s.map.w; return Array.from({ length: (2 * r + 1) ** 2 }, (_, i) => q + (i % (2 * r + 1)) - r + (((i / (2 * r + 1)) | 0) - r) * w).filter((x) => x !== q && !free.includes(x)); };
  const near = (t: Scene, who: string, key: string): { t: Scene; q: number } => { const q = plain(t); t.set((s) => { const o = s.objs.find((x) => x.key === key)!; o.sq = q; delete (o as { cells?: unknown }).cells; s.units[t.id(who)].sq = q; }); return { t, q }; };
  const come = (t: Scene, m: string) => t.s.units.filter((u) => u.key === m && u.at === 'in');
  it(`sweep3 sec.greenmark.altar-of-the-antlered-path (11201, 11037): with every adjacent square taken, the Dire Wolf comes at once to the nearest legal space within 2"`, () => {
    const { t, q } = near(go(ALTAR), 'A1', 'altar'); block(t, ring(t, q, 4, [q + 2]));
    t.start('A1').dice([20, 2]).act(t.way('altar', 'pray'));
    expect(come(t, 'mon.dire-wolf').map((u) => [u.sq, u.rules.some((r) => r.r === 'sa.incorporeal')])).toEqual([[q + 2, true]]);
  });
  it(`sweep3 sec.greenmark.altar-of-the-antlered-path (11201, 11037): a Dire Wolf that had to wait for room is Incorporeal too, and Awake`, () => {
    const { t, q } = near(go(ALTAR), 'A1', 'altar'); block(t, ring(t, q, 4));
    t.start('A1').dice([20, 2]).act(t.way('altar', 'pray')).end();
    expect(come(t, 'mon.dire-wolf')).toHaveLength(0);
    t.set((s) => { s.patches = s.patches.filter((p) => p.id !== 9998); s.terrKey = `${s.terrKey}c` as never; }).fire('monsterPhaseEnd');
    const l = come(t, 'mon.dire-wolf');
    expect(l.map((u) => [u.rules.some((r) => r.r === 'sa.incorporeal'), t.s.groups[u.group - 1].awake])).toEqual([[true, true]]);
  });
  it(`sweep3 sec.greenmark.altar-of-the-antlered-path (11200): the reward is claimed once, the Altar is gone, and a Casting Check is no defensive Check`, () => {
    const t = go(ALTAR).dice([20, 19]).use('A1', 'altar', 'pray');
    expect([paid(t, ALTAR), !!t.obj('altar').gone, has(t, 'A1', 'fx.sec-greenmark.warding-charm'), has(t, 'A2', 'fx.sec-greenmark.warding-charm')]).toEqual([12, true, true, false]);
    t.free().say('Warding', 'yes').ops('A1', [{ op: 'check', who: 'self', ab: 'INT' }]);
    expect(has(t, 'A1', 'fx.sec-greenmark.warding-charm')).toBe(true);
  });
  it(`sweep3 sec.greenmark.abandoned-hunters-lean-to (11238, 11037): with one adjacent square free, the others stand in the nearest legal spaces within 2"`, () => {
    const { t, q } = near(go(LEANTO), 'A1', 'lean-to'), w = t.s.map.w; block(t, ring(t, q, 4, [q + 1, q + 2, q - 2 * w]));
    t.start('A1').dice([20, 2], [3, 3]).act(t.way('lean-to', 'search'));
    expect(come(t, 'mon.giant-tarantula').map((u) => u.sq).sort((a, b) => a - b)).toEqual([q - 2 * w, q + 1, q + 2]);
  });
  it(`sweep3 sec.greenmark.abandoned-hunters-lean-to (11237, 11238): each of two items is rolled for by itself, 6 is Oil of Lesser Sharpness, and a second failure adds to the same Group`, () => {
    const t = go(LEANTO, bare).dice([20, 2], [3, 1], [20, 2], [3, 2], [20, 19], [2, 2], [6, 1], [6, 6]);
    t.set((s) => { s.units[t.id('A1')].ap = s.units[t.id('A1')].apMax = 3; }).use('A1', 'lean-to', 'search'); t.act(t.way('lean-to', 'search'));
    expect([come(t, 'mon.giant-tarantula').length, new Set(come(t, 'mon.giant-tarantula').map((u) => u.group)).size]).toEqual([3, 1]);
    const had = JSON.stringify(t.u('A1').items); t.act(t.way('lean-to', 'search'));
    const now = JSON.stringify(t.u('A1').items);
    expect([/bandages/.test(had), /bandages/.test(now), /oil-of-lesser-sharpness/.test(now), paid(t, LEANTO), t.left]).toEqual([false, true, true, 6, 0]);
  });
  it(`sweep3 sec.greenmark.sleeping-forest-guardian (11241): each wake trigger has a die of its own, and 5 does not wake it`, () => {
    const t = go(GUARD), g = member(t, GUARD); g.at = 'in';
    t.set((s) => { s.units[g.id].at = 'in'; for (const u of s.units) if (u.side === 0) u.sq = u.id; const q = plain(t); s.units[g.id].sq = q; });
    const s0 = (): boolean => t.s.groups[g.group - 1].awake;
    const q = t.s.units[g.id].sq;
    const approach = (who: string, n: number): void => { t.set((s) => { s.units[t.id(who)].sq = q + 4; }).start(who).dice([6, n]).act('move', [(q + 1) % t.s.map.w, ((q + 1) / t.s.map.w) | 0]).end().set((s) => { s.units[t.id(who)].sq = t.id(who); }); };
    approach('A1', 5); expect([s0(), t.left]).toEqual([false, 0]);
    approach('A2', 6); expect([s0(), t.left, t.s.scen.guardianWoke]).toEqual([true, 0, 1]);
  });
  it(`sweep3 sec.greenmark.sleeping-forest-guardian (11241): a missed ranged attack and damage without an attack both wake it without a die`, () => {
    for (const how of ['shot', 'harm']) {
      const t = go(GUARD, { rec: { A1: { items: [{ e: 'wpn.longbow', q: 1, slot: 'both' }] as never } } }), g = member(t, GUARD), q = plain(t);
      t.set((s) => { s.units[g.id].at = 'in'; s.units[g.id].sq = q; s.units[t.id('A2')].sq = 0; s.units[t.id('A1')].sq = q + 4; });
      if (how === 'shot') t.free().start('A1').act('attack:0', as_(g.id)); else t.ops('', [{ op: 'damage', to: '$x', roll: '1', type: 'psychic', ignoreAv: true }], { x: g.id });
      expect([how, t.s.groups[g.group - 1].awake, t.evs('roll').some((e) => /wake/i.test(String((e as never as { why: string }).why)))]).toEqual([how, true, false]);
    }
  });
  it(`sweep3 sec.greenmark.runestone-of-shifting-paths (11249): the pulse stuns an ally and a Large Monster whose nearest square is at 3", and the Hero`, () => {
    const { t, q } = near(go(RUNE), 'A1', 'runestone');
    t.set((s) => { const b = s.units[t.id('boar')]; b.at = 'in'; b.sz = 2; b.sq = q + 3; s.units[t.id('A2')].sq = q - 3 * s.map.w; }).start('A1').dice([20, 2]).act(t.way('runestone', 'attune'));
    expect([['A1', 'A2', 'boar'].map((x) => conds(t, x)), paid(t, RUNE)]).toEqual([[['stunned'], ['stunned'], ['stunned']], 0]);
  });
  it(`sweep3 sec.greenmark.runestone-of-shifting-paths (11248): only pieces of 3" x 3" or less are offered, none of them an objective, and the partners have the same footprint`, () => {
    for (const id of ['scn.greenmark-1', 'scn.greenmark-2', 'scn.greenmark-3']) for (const seed of [1, 2]) {
      const t = scene(id, { size: 2, seed, sec: RUNE }).clear(true).dice([20, 19]).use('A1', 'runestone', 'attune'), w = t.s.map.w;
      for (const o of t.asked.find((x) => /Swap/.test(x.title))?.options.slice(1) ?? []) {
        const f = t.s.map.features[Number(o.id)], xs = f.cells.map((c) => c % w), ys = f.cells.map((c) => (c / w) | 0);
        expect(Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)), `${id} ${f.name}`).toBeLessThan(3);
        expect(t.s.objs.some((x) => !x.gone && (x.x?.primary || x.x?.sec) && objCells(x).some((c) => f.cells.includes(c))), `${id} ${f.name}`).toBe(false);
      }
      expect(paid(t, RUNE)).toBe(12);
    }
  });
  it(`sweep3 sec.greenmark.spider-nest-infestation (11254): a sac shot from afar puts the Tarantula beside the shooter, 3 puts none, and with no adjacent room it stands within 2" (11037)`, () => {
    const t = go(SPIDER), q = plain(t), l = t.s.objs.filter((x) => x.x?.sec === SPIDER);
    t.set((s) => { s.units[t.id('A1')].sq = q; }); block(t, ring(t, q, 4, [q - 2]));
    t.dice([4, 3]).ops('A1', [{ op: 'damage', to: '$x', roll: '1', type: 'blunt' }], { x: l[0].body![0] });
    expect([come(t, 'mon.giant-tarantula').length, paid(t, SPIDER)]).toEqual([0, 6]);
    t.dice([4, 1]).ops('A1', [{ op: 'damage', to: '$x', roll: '1', type: 'blunt' }], { x: l[1].body![0] });
    expect([come(t, 'mon.giant-tarantula').map((u) => u.sq), paid(t, SPIDER)]).toEqual([[q - 2], 12]);
  });
  it(`sweep3 sec.greenmark.spider-nest-infestation (11254): a Large attacker has the Tarantula beside its far side when nothing else is free`, () => {
    const t = go(SPIDER), q = plain(t), w = t.s.map.w, l = t.s.objs.filter((x) => x.x?.sec === SPIDER);
    t.set((s) => { const b = s.units[t.id('boar')]; b.at = 'in'; b.sz = 2; b.sq = q; for (const k of ['A1', 'A2']) s.units[t.id(k)].sq = t.id(k); });
    block(t, ring(t, q, 4, [q + 1, q + w, q + w + 1, q + 2 * w + 2]));
    t.dice([4, 1]).ops('boar', [{ op: 'damage', to: '$x', roll: '1', type: 'blunt' }], { x: l[0].body![0] });
    expect([come(t, 'mon.giant-tarantula').map((u) => u.sq), paid(t, SPIDER)]).toEqual([[q + 2 * w + 2], 0]);
  });
  it(`sweep3 sec.greenmark.blighted-effigy (11292, 11293): the Aura reaches 2", AV 1 takes 1 off, Coins come once, and Sprouts without adjacent room stand within 2" (11037)`, () => {
    const t = go(EFFIGY), q = plain(t), o = t.s.objs.find((x) => x.x?.sec === EFFIGY)!, w = t.s.map.w;
    t.set((s) => { s.objs.find((x) => x.id === o.id)!.sq = q; s.units[o.body![0]].sq = q; s.units[t.id('A1')].sq = q + 2 * w; }).start('A1').dice([20, 1]).end();
    expect(conds(t, 'A1')).toEqual(['weakened']);
    t.ops('A2', [{ op: 'damage', to: '$x', roll: '10', type: 'blunt' }], { x: o.body![0] });
    expect([t.s.units[o.body![0]].hp, paid(t, EFFIGY)]).toEqual([1, 0]);
    block(t, [q, ...ring(t, q, 4, [q + 2 * w, q - 2, q + 2])]);
    t.dice([2, 2]).ops('A2', [{ op: 'damage', to: '$x', roll: '2', type: 'blunt' }], { x: o.body![0] });
    const l = come(t, 'mon.thornling-sprout-sec-greenmark-17');
    expect([l.map((u) => u.sq).sort((a, b) => a - b), l.map((u) => [u.hp, u.av]), paid(t, EFFIGY)]).toEqual([[q - 2, q + 2], [[1, 0], [1, 0]], 18]);
  });
  it(`sweep3 sec.greenmark.ritual-of-the-antlered-lord (11309): 3 net successes in Round 6 are in time, and nothing advances in Round 7`, () => {
    const t = go(RITUAL).set((s) => { s.round = 6; });
    const adv = (who: string): Scene => t.put(who, 'ritual-site').set((s) => { const u = s.units[t.id(who)]; u.acted = false; u.ap = 3; }).start(who).dice([20, 19], [20, 18]).act(t.way('ritual-site', 'advance')).end();
    adv('A1'); adv('A2'); expect(paid(t, RITUAL)).toBe(0);
    adv('A1'); expect(paid(t, RITUAL)).toBe(36);
    t.fire('roundEnd'); expect(paid(t, RITUAL)).toBe(36);
    const u = go(RITUAL).set((s) => { s.round = 7; }); u.put('A1', 'ritual-site').start('A1');
    expect(u.no(u.way('ritual-site', 'advance'))).not.toBeNull();
  });
  it(`sweep3 sec.greenmark.ritual-of-the-antlered-lord (11307, 11308): both ways are for a Hero adjacent to the site, and from 2" or more no button offers either`, () => {
    const t = go(RITUAL), q = plain(t), w = t.s.map.w;
    t.set((s) => { const o = s.objs.find((x) => x.key === 'ritual-site')!; o.sq = q; o.cells = [q, q + 1, q + w, q + w + 1]; s.units[t.id('A1')].sq = q + 3; s.units[t.id('A2')].sq = q + 2; }).start('A1');
    const seen = (): string[] => (legal.actions(t.s, t.s.ask!.u) as { id: string; no?: string }[]).filter((x) => /ritual-of-the-antlered-lord#act/.test(x.id) && !x.no).map((x) => x.id.split('.').at(-1)!);
    expect([seen(), t.no(t.way('ritual-site', 'advance')) === null]).toEqual([[], false]);
    t.end().start('A2'); expect(seen()).toEqual(['advance']);
  });
  /** What a Hero on this square may do with the objective now: the last word of each lawful button. */
  const offered = (t: Scene, who: string, sq: number, sec: string): string[] => { t.set((s) => { const u = s.units[t.id(who)]; u.sq = sq; u.acted = false; u.ap = 3; }).start(who); const l = (legal.actions(t.s, t.s.ask!.u) as { id: string; no?: string }[]).filter((x) => x.id.includes(`${sec}#act`) && !x.no).map((x) => x.id.split('.').at(-1)!); t.end(); return l; };
  const moveObj = (t: Scene, key: string, q: number): Scene => t.set((s) => { const o = s.objs.find((x) => x.key === key)!; o.sq = q; delete (o as { cells?: unknown }).cells; });
  it(`sweep3 sec.greenmark.entangling-bramble-patch (11228): the Satchel is retrieved from beside it, and by nobody farther away`, () => {
    const t = go(BRAMBLE), q = plain(t); moveObj(t, 'lostsatchel', q);
    expect([offered(t, 'A1', q + 2, BRAMBLE), offered(t, 'A2', q + 1, BRAMBLE)]).toEqual([[], ['retrieve']]);
  });
  it(`sweep3 sec.greenmark.lost-childs-trail (11258): each Footprint is tracked from beside it, the second only after the first, whoever tracked that`, () => {
    const t = go(CHILD), q = plain(t); moveObj(moveObj(t, 'footprint1', q - 3), 'footprint2', q + 3);
    expect([offered(t, 'A1', q, CHILD), offered(t, 'A2', q + 2, CHILD)]).toEqual([[], []]);
    t.round(); t.set((s) => { s.units[t.id('A1')].sq = q - 2; }).start('A1').dice([20, 19], [20, 19]).act(t.way('footprint1', 'first')).end();
    expect(t.s.units.some((u) => u.x?.key === 'child')).toBe(false);
    expect([offered(t, 'A2', q + 1, CHILD)]).toEqual([[]]);
    t.round(); expect(offered(t, 'A2', q + 2, CHILD)).toEqual(['second']);
  });
  it(`sweep3 sec.greenmark.contested-grove-of-offerings (11302): an Offering is picked up from beside it, not from 2" away, and not while Engaged`, () => {
    const at = (d: number, foe: boolean): string[] => { const t = go(GROVE), q = plain(t); t.set((s) => { s.objs.filter((o) => o.kind === 'offering').forEach((o, i) => { o.sq = q + i * 4 * s.map.w; }); }); boar(t, foe ? q + d + 1 : 0); return offered(t, 'A1', q + d, GROVE); };
    expect([at(1, false), at(2, false), at(1, true)]).toEqual([['take'], [], []]);
  });
  it(`sweep3 sec.greenmark.goblin-ambush-signposts (11219): Q26: who ends their activation at 2" from an unread Signpost springs it, once, at 3" or by walking past does not, and beside a read one nothing comes`, () => {
    const walk = (dy: number, read = false, far = 0): number => {
      const t = go(POSTS), q = plain(t), w = t.s.map.w, o = t.s.objs.find((x) => x.x?.sec === POSTS)!;
      t.set((s) => { for (const [i, x] of s.objs.filter((y) => y.x?.sec === POSTS).entries()) x.sq = i ? i * 3 : q; if (read) s.objs.find((x) => x.id === o.id)!.x!.read = 1; const u = s.units[t.id('A1')]; u.sq = q + dy * w - 2; s.units[t.id('A2')].sq = w * (s.map.h - 1); });
      t.start('A1').free(); const x = (q + dy * w) % w, y = ((q + dy * w) / w) | 0;
      t.move(x, y); if (far) t.move(x + far, y); expect(come(t, 'mon.beastman')).toHaveLength(0); t.end();
      const n = come(t, 'mon.beastman').length; if (n) { expect(n).toBeLessThanOrEqual(3); expect(t.s.objs.find((z) => z.id === o.id)!.x!.sprung).toBe(1); }
      return n > 0 ? 1 : 0;
    };
    expect([walk(2), walk(3), walk(2, true), walk(2, false, 4)]).toEqual([1, 0, 0, 0]);
  });
  it(`sweep3 sec.greenmark.ritual-of-the-antlered-lord (11309): the Defiler's Mark is offered in one Monster Phase only once used, and reaches the damage of a Power as well as of an attack`, () => {
    const t = token(scene(S, { size: 2, sec: RITUAL }).clear(), 'A1', 'fx.sec-greenmark.defilers-mark').say('Mark', 'Boar');
    boar(t, mid(t)).put('A1', mid(t) - 1).fire('monsterPhaseStart').free();
    const n = t.ev.length; t.ops('boar', [{ op: 'damage', to: '$x', roll: '1d6', type: 'blunt' }], { x: t.id('A1') });
    expect(JSON.stringify(t.ev.slice(n))).toMatch(/Defiler/);
    const asked = t.asked.length; t.fire('monsterPhaseEnd').set((s) => { s.round++; }).fire('monsterPhaseStart');
    expect(t.asked.slice(asked).some((x) => /Mark/.test(x.title))).toBe(false);
  });
  const strike = (t: Scene, who: string, o: { body?: number[] }, n = '99'): Scene => t.ops(who, [{ op: 'damage', to: '$x', roll: n, type: 'blunt' }], { x: o.body![0] });
  it(`sweep3b sec.greenmark.altar-of-the-antlered-path (11197, 11198): at least 8" from every edge and from the Primary Objective`, () => {
    for (const id of ['scn.greenmark-1', 'scn.greenmark-2', 'scn.greenmark-3']) for (const seed of [1, 2, 3]) {
      const t = scene(id, { size: 2, seed, sec: ALTAR }), { w, h } = t.s.map, q = t.obj('altar').sq, x = q % w, y = (q / w) | 0;
      expect(Math.min(x, y, w - 1 - x, h - 1 - y), `${id} ${seed}`).toBeGreaterThanOrEqual(8);
      for (const o of t.s.objs) if (o.x?.primary && !o.gone) expect(Math.min(...objCells(o).map((c) => t.gap(c, q))), `${id} ${seed} ${o.name}`).toBeGreaterThanOrEqual(8);
    }
  });
  it(`sweep3b sec.greenmark.altar-of-the-antlered-path (11201): a second failure brings one more Incorporeal Dire Wolf of 0 CV, and the Altar can still be won`, () => {
    const t = go(ALTAR).dice([20, 2]).use('A1', 'altar', 'pray').end().round().dice([20, 2]).use('A2', 'altar', 'pray'), l = come(t, 'mon.dire-wolf');
    expect(l.map((u) => [u.rules.some((r) => r.r === 'sa.incorporeal'), u.mon!.noCv, t.s.groups[u.group - 1].awake])).toEqual([[true, true, true], [true, true, true]]);
    expect([paid(t, ALTAR), !!t.obj('altar').gone]).toEqual([0, false]);
  });
  it(`sweep3b sec.greenmark.abandoned-hunters-lean-to (11235, 11238): it stands against an edge or a terrain piece, and three Tarantulas with room are all adjacent, Awake, and of 0 CV`, () => {
    const { t } = near(go(LEANTO), 'A1', 'lean-to');
    t.start('A1').dice([20, 2], [3, 3]).act(t.way('lean-to', 'search'));
    expect(come(t, 'mon.giant-tarantula').map((u) => [t.gap(u.sq, t.u('A1').sq), u.mon!.noCv, t.s.groups[u.group - 1].awake, paid(t, LEANTO)])).toEqual([1, 2, 3].map(() => [1, true, true, 0]));
    for (const seed of [1, 2, 3, 4]) {
      const u = go(LEANTO, { seed }), { w, h } = u.s.map, cs = objCells(u.obj('lean-to')), big = new Set(u.s.map.features.flatMap((f) => f.cells));
      expect(cs, String(seed)).toHaveLength(2);
      expect(cs.some((c) => c % w === 0 || c % w === w - 1 || c < w || c >= (h - 1) * w || [-1, 1, -w, w].some((d) => big.has(c + d))), String(seed)).toBe(true);
    }
  });
  it(`sweep3b sec.greenmark.spider-nest-infestation (11254, 11037): a Large attacker without adjacent room has the Tarantula 2" from its far side`, () => {
    for (const d of [-2, 3]) {
      const t = go(SPIDER), q = plain(t), w = t.s.map.w;
      t.set((s) => { const b = s.units[t.id('boar')]; b.at = 'in'; b.sz = 2; b.sq = q; for (const k of ['A1', 'A2']) s.units[t.id(k)].sq = t.id(k); });
      block(t, ring(t, q, 4, [q + 1, q + w, q + w + 1, q + d]));
      strike(t.dice([4, 2]), 'boar', t.s.objs.find((x) => x.x?.sec === SPIDER)!);
      expect(come(t, 'mon.giant-tarantula').map((u) => u.sq - q)).toEqual([d]);
    }
  });
  it(`sweep3b sec.greenmark.spider-nest-infestation (11253): alone, one destroyed sac earns 1 Antitoxin, and none earns nothing`, () => {
    for (const n of [0, 1]) {
      const t = go(SPIDER), count = (): number => t.s.units.filter((u) => u.side === 0).flatMap((u) => u.items as { e: string; q?: number }[]).filter((i) => i.e === 'pot.t1.antitoxin').reduce((k, i) => k + (i.q ?? 1), 0), had = count();
      if (n) strike(t.dice([4, 4]), 'A1', t.s.objs.find((x) => x.x?.sec === SPIDER)!);
      t.run((g) => g.fire('battleEnd', { u: -1, e: { won: 1, winner: 0 } }));
      expect([n, count() - had]).toEqual([n, n]);
    }
  });
  it(`sweep3b sec.greenmark.blighted-effigy (11292, 11293): no Check at 3" or for a Monster, a Monster that destroys it earns nobody Coins, the Sprouts still come, and the Aura is over`, () => {
    const t = go(EFFIGY), q = plain(t), o = t.s.objs.find((x) => x.x?.sec === EFFIGY)!;
    t.set((s) => { s.objs.find((x) => x.id === o.id)!.sq = q; s.units[o.body![0]].sq = q; s.units[t.id('A1')].sq = q + 3; s.units[t.id('A2')].sq = 0; }).start('A1').dice().end();
    expect(conds(t, 'A1')).toEqual([]);
    t.set((s) => { const b = s.units[t.id('boar')]; b.at = 'in'; b.sq = q - 1; }).run((g) => g.fire('actEnd', { u: t.id('boar'), e: {} }));
    expect(conds(t, 'boar')).toEqual([]);
    strike(t.dice([2, 1]), 'boar', o);
    const l = come(t, 'mon.thornling-sprout-sec-greenmark-17');
    expect([l.length, t.gap(l[0].sq, q) <= 1, t.s.groups[l[0].group - 1].awake, paid(t, EFFIGY)]).toEqual([1, true, true, 0]);
    t.set((s) => { s.units[t.id('A2')].sq = q + 2; }).start('A2').end();
    expect(conds(t, 'A2')).toEqual([]);
  });
  /* Sweep 3, auditor b3. */
  it(`sweep3c sec.greenmark.spider-nest-infestation (11252): over many seeds the 2 to 4 sacs lie inside one and the same piece of terrain`, () => {
    for (const mode of ['pve', 'pvpve'] as const) for (let seed = 1; seed <= 24; seed++) {
      const t = go(SPIDER, { seed, mode }), l = t.s.objs.filter((x) => x.x?.sec === SPIDER).map((o) => o.sq);
      expect([seed, l.length >= 2 && l.length <= 4, new Set(l).size === l.length, t.s.map.features.some((f) => l.every((q) => f.cells.includes(q)))]).toEqual([seed, true, true, true]);
    }
  });
  it(`sweep3c sec.greenmark.spider-nest-infestation (11254): a real attack destroys a sac of 1 HP, and the Tarantula stands beside the attacker, Awake`, () => {
    const t = go(SPIDER, bare as never), q = plain(t), w = t.s.map.w, o = t.s.objs.find((x) => x.x?.sec === SPIDER)!, b = o.body![0];
    t.set((s) => { s.objs.find((x) => x.id === o.id)!.sq = q + 1; s.units[b].sq = q + 1; s.units[t.id('A1')].sq = q; }).start('A1');
    expect(t.no('attack:0', as_(b))).toBeNull();
    t.dice([10, 7], [4, 2]).act('attack:0', as_(b));
    const [m] = come(t, 'mon.giant-tarantula');
    expect([paid(t, SPIDER), apart(t, m.id, t.id('A1')) <= 1.5, t.s.groups[m.group - 1].awake, m.acted, m.hp, w > 0]).toEqual([6, true, true, false, 9, true]);
  });
  it(`sweep3c sec.greenmark.spider-nest-infestation (11254, 469): beside an attacker 3" up, ground below is not adjacent, and a square of the same height is`, () => {
    const t = go(SPIDER), q = plain(t), w = t.s.map.w, up = q + w + 1;
    t.set((s) => { s.patches.push({ id: 9996, cells: [q, up], name: 'Rock', type: 0, elev: 3 } as never); s.terrKey = `${s.terrKey}e` as never; const a = s.units[t.id('A1')]; a.sq = q; a.z = 3; });
    strike(t.dice([4, 1]), 'A1', t.s.objs.find((x) => x.x?.sec === SPIDER)!);
    expect(come(t, 'mon.giant-tarantula').map((u) => u.sq - q)).toEqual([up - q]);
  });
  it(`sweep3c sec.greenmark.spider-nest-infestation (11254, 11035, 11037): a second Tarantula joins the first in one Group of 0 CV, also when six Groups stand, and one without room comes later beside the same place`, () => {
    const t = go(SPIDER), q = plain(t), l = t.s.objs.filter((x) => x.x?.sec === SPIDER);
    t.set((s) => { s.units[t.id('A1')].sq = q; });
    strike(t.dice([4, 1]), 'A1', l[0]); block(t, ring(t, q, 4));
    strike(t.dice([4, 1]), 'A1', l[1]);
    expect(come(t, 'mon.giant-tarantula')).toHaveLength(1);
    t.set((s) => { s.patches = s.patches.filter((p) => p.name !== 'Block'); s.terrKey = `${s.terrKey}f` as never; s.units[t.id('A1')].sq = q + 4; s.phase = 'monster'; }).fire('monsterPhaseEnd');
    const m = come(t, 'mon.giant-tarantula');
    expect([m.length, new Set(m.map((u) => u.group)).size, m.every((u) => !!u.mon!.noCv && t.gap(u.sq, q) <= 1.5)]).toEqual([2, 1, true]);
  });
  /* Sweep 3, auditor b4. */
  const tonics = (t: Scene, side: number): number => t.s.units.filter((u) => u.side === side).flatMap((u) => u.items as { e: string; q?: number }[]).filter((i) => i.e === 'pot.t1.antitoxin').reduce((k, i) => k + (i.q ?? 1), 0);
  const eggs = (t: Scene) => t.s.objs.filter((x) => x.x?.sec === SPIDER);
  const four4 = (mode: 'pve' | 'pvpve'): Scene => { for (let seed = 1; ; seed++) { const t = go(SPIDER, { mode, seed }); if (eggs(t).length === 4) return t; } };
  it(`sweep3d sec.greenmark.spider-nest-infestation (11252): in all three Core Scenarios and at each size the sacs share one ruin or wood, with a melee attack legal on every one of them`, () => {
    for (const id of ['scn.greenmark-1', 'scn.greenmark-2', 'scn.greenmark-3']) for (const mode of ['pve', 'pvpve'] as const) for (const size of [1, 3]) for (let seed = 31; seed <= 36; seed++) {
      const t = scene(id, { size, seed, mode, sec: SPIDER, rec: { A1: { items: [{ e: 'wpn.longsword', q: 1, slot: 'main' }] } } } as never).clear(true), l = eggs(t).map((o) => o.sq), w = t.s.map.w;
      expect([id, seed, t.s.map.features.some((f) => /tree|ruin|building/.test(`${f.sem} ${f.art}`) && l.every((q) => f.cells.includes(q)))]).toEqual([id, seed, true]);
      if (size > 1 || seed > 32) continue;
      t.start('A1');
      for (const o of eggs(t)) {
        const why = [-w - 1, -w, -w + 1, -1, 1, w - 1, w, w + 1].map((d) => { t.set((s) => { s.units[t.id('A1')].sq = o.sq + d; }); return t.no('attack:0', as_(o.body![0])); });
        expect([id, mode, seed, o.key, why.includes(null)], why.join(' | ')).toEqual([id, mode, seed, o.key, true]);
      }
    }
  });
  it(`sweep3d sec.greenmark.spider-nest-infestation (11253): 2 sacs to 1 gives the Antitoxin to the party with 2 although it lost, once, and 2 to 2 gives none`, () => {
    for (const [by, want] of [[['A1', 'B1', 'B2'], [0, 1]], [['A1', 'A2', 'B1', 'B2'], [0, 0]]] as const) {
      const t = four4('pvpve'), had = [tonics(t, 0), tonics(t, 1)];
      by.forEach((who, i) => strike(t.dice([4, 4]), who, eggs(t).find((o) => !o.gone)!));
      for (let i = 0; i < 2; i++) t.run((g) => g.fire('battleEnd', { u: -1, e: { won: 1, winner: 0 } }));
      expect([tonics(t, 0) - had[0], tonics(t, 1) - had[1]]).toEqual(want);
    }
  });
  it(`sweep3d sec.greenmark.spider-nest-infestation (11253): the party gains the Antitoxin also when its Leader is dead, or has left the battlefield`, () => {
    for (const at of ['dead', 'gone', 'escaped'] as const) {
      const t = go(SPIDER), lead = t.s.parties[0]!.leader, other = t.s.units.find((u) => u.side === 0 && u.kind === 'hero' && u.id !== lead)!.id;
      strike(t.dice([4, 4]), ['A1', 'A2'].find((k) => t.id(k) === other)!, eggs(t)[0]);
      const had = tonics(t, 0);
      t.set((s) => { s.units[lead].at = at as never; if (at === 'dead') s.units[lead].hp = 0; }).run((g) => g.fire('battleEnd', { u: -1, e: { won: 1, winner: 0 } }));
      expect([at, tonics(t, 0) - had]).toEqual([at, 1]);
    }
  });
  it(`sweep3d sec.greenmark.spider-nest-infestation (11253, 11254): a Summon destroys a sac for its party, and has the Tarantula beside it`, () => {
    const t = go(SPIDER), q = plain(t), had = tonics(t, 0);
    t.set((s) => { s.units[t.id('A2')].sq = q; s.units[t.id('A2')].kind = 'summon'; });
    strike(t.dice([4, 2]), 'A2', eggs(t)[0]);
    const [m] = come(t, 'mon.giant-tarantula');
    expect([paid(t, SPIDER), t.gap(m.sq, q) <= 1.5, m.side]).toEqual([6, true, 2]);
    t.run((g) => g.fire('battleEnd', { u: -1, e: { won: 1, winner: 0 } }));
    expect(tonics(t, 0) - had).toBe(1);
  });
  it(`sweep3d sec.greenmark.spider-nest-infestation (11253, 11254): one blow on two sacs pays twice and rolls 1d4 for each`, () => {
    const t = four4('pve'), l = eggs(t);
    t.set((s) => { s.units[t.id('A1')].sq = plain(t); }).dice([4, 1], [4, 3]).ops('A1', [{ op: 'damage', to: '$x', roll: '1', type: 'fire' }, { op: 'damage', to: '$y', roll: '1', type: 'fire' }], { x: l[0].body![0], y: l[1].body![0] });
    expect([t.left, paid(t, SPIDER), come(t, 'mon.giant-tarantula').length, eggs(t).filter((o) => !o.gone).length]).toEqual([0, 12, 1, 2]);
  });
});
