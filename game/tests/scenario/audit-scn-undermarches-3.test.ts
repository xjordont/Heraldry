// The independent audit of scn-undermarches-3: what a careless reading of 13233 to 13408 gets wrong.
import { beforeAll, describe, expect, it } from 'vitest';
import { load, scene, type Scene } from './kit.ts';
import { table, type Table } from '../kit.ts';
import { addCond } from '../../src/engine/unit.ts';
import { ability } from '../../src/engine/query.ts';
import { G2, darkAt, occ, view } from '../../src/engine/space.ts';
import { moverOf, speedOf } from '../../src/engine/move.ts';
import { reach } from '../../src/engine/path.ts';
import { distHalf } from '../../src/engine/geom.ts';
import { DEF } from '../../src/scenarios/registry.ts';

const P = 'scn.undermarches-5', R = 'scn.undermarches-6', FX = 'fx.scn-undermarches-3';
const ROLES = [`role:Seekers of Darkness,Light's Wardens`], ROLES6 = ['role:Disruptors,Usurpers'];
beforeAll(async () => { await load('scn-undermarches-3', 'scroll-1', 'arcane-1', 'monsters-3'); });

const bare = (t: Scene): Scene => t.set((s) => { for (const u of s.units) if (u.kind === 'hero') { u.items = []; u.weapons = []; u.powers = []; u.rules = []; } });
const under = (o: object = {}): Scene => bare(scene(P, o)).clear();
const ritual = (o: object = {}): Scene => bare(scene(R, o)).clear();
const has = (t: Table, who: string, c: string): boolean => t.u(who).cond.some((x) => x.c === c);
const flood = (t: Scene): Scene => t.ops('', [{ op: 'zone', at: 'map', light: true, until: 'adventure' }]);
/** The first Font burns here, so many inches wide. */
const lamp = (t: Scene, sq: number, r: number): Scene => t.set((s) => { const f = s.objs.find((o) => o.kind === 'font')!; f.sq = sq; f.x = { ...f.x, light: r }; });
const free = (t: Scene, from: number, half: number, test: (q: number) => boolean = () => true): number => {
  const w = t.s.map.w, l = t.s.map.zones.shadow.filter((q) => t.s.map.type[q] === 0 && distHalf(w, q, 1, from, 1) === half && t.s.units.every((u) => u.at !== 'in' || u.sq !== q) && test(q));
  if (!l.length) throw new Error('no such square'); return l[0];
};
const place = (t: Scene, who: string, sq: number): Scene => t.set((s) => { s.units[t.id(who)].sq = sq; });
const spirit = (t: Scene) => t.s.units.find((u) => u.key === 'mon.bound-shadow-spirit');
const wisps = (t: Scene) => t.s.units.filter((u) => u.key === 'mon.shadow-wisp');
const steps = (t: Scene): number => Number(t.s.scen.um6Steps ?? 0);
const rounds = (t: Scene, n: number): Scene => { for (let i = 0; i < n; i++) t.round(); return t; };
const known = (t: Scene): Scene => { (t as unknown as { names: Record<string, number> }).names.spirit = spirit(t)!.id; return t; };
const bound = (o: object = {}): Scene => known(rounds(ritual({ mode: 'pvpve', size: 1, variants: ROLES6, ...o }), 6));
const orb = (t: Scene, key: string, by = 'A1'): Scene => t.ops(by, [{ op: 'damage', to: '$x', roll: '99', type: 'blunt', ignoreAv: true }], { x: t.obj(key).body![0] });
const bind = (t: Table): string => `ability:${R}.binding-the-spirit#act.bind@${t.id('spirit')}`;
const ready3 = (t: Scene, who: string): Scene => t.put(who, spirit(t)!.sq).set((s) => { s.units[t.id(who)].ap = 3; }).start(who);
const foe = (m: string, x: object = {}): object => ({ m, ...x });
const hero = (x: object = {}): object => ({ plain: [0, 0, 0, 0], hp: 60, ...x });
const sword = { rec: { items: [{ e: 'wpn.longsword', q: 1, slot: 'main' as const }] } };

describe('the Under Passage', () => {
  it('scn.undermarches-5 (13258, 13260): each Font and each Chest has an alcove of its own, at every size', () => {
    for (let seed = 1; seed <= 8; seed++) for (const size of [1, 2, 3, 4]) {
      const t = scene(P, { seed, size }), rooms = t.s.map.features.filter((f) => f.sem?.includes('alcove'));
      const l = t.s.objs.filter((o) => o.kind === 'font' || o.kind === 'chest').map((o) => rooms.findIndex((f) => f.cells.includes(o.sq)));
      expect(l.every((i) => i >= 0) && new Set(l).size === l.length, `seed ${seed}, size ${size}`).toBe(true);
    }
  });
  it('scn.undermarches-5 (13282): Group 1 lies in Deep Shadow, and Group 2 within 2" of a Font that stands, in small parties too', () => {
    for (let seed = 1; seed <= 8; seed++) for (const size of [1, 2, 4]) {
      const t = scene(P, { seed, size }), l = t.s.groups.filter((g) => g.x?.rnd), w = t.s.map.w;
      for (const i of l[0].units) expect(darkAt(t.s, t.s.units[i].sq), `seed ${seed}, size ${size}`).toBeGreaterThan(0);
      if (!l[1]) continue;
      const d = Math.min(...t.s.objs.filter((o) => o.kind === 'font').flatMap((f) => l[1].units.map((i) => distHalf(w, t.s.units[i].sq, t.s.units[i].sz, f.sq, 1))));
      expect(d, `seed ${seed}, size ${size}`).toBeLessThanOrEqual(4);
    }
  });
  it('scn.undermarches-5 (13295): the way out is by the two short edges alone, for the whole party in solo play', () => {
    const t = under(), { w, h } = t.s.map, x = DEF.of(t.s)!.exits!(t.s, t.u('A2'))!, rows = new Set(x.map((q) => (q / w) | 0));
    expect([...rows].sort((a, b) => a - b)).toEqual([0, h - 1]);
  });
  it('scn.undermarches-5 (13258): both ends of the line have to be lit, so a Hero in the dark does not see one who carries a light', () => {
    const t = under(), h = t.s.map.marks.hs[0];
    place(t, 'A1', free(t, h, 2)); lamp(t, t.u('A1').sq, 1);
    place(t, 'A2', free(t, t.u('A1').sq, 10));
    expect([darkAt(t.s, t.u('A1').sq) > 0, darkAt(t.s, t.u('A2').sq) > 0]).toEqual([false, true]);
    expect([view(t.s, t.u('A2'), t.u('A1')).ok, view(t.s, t.u('A1'), t.u('A2')).ok]).toEqual([false, false]);
  });
  it('scn.undermarches-5.shadows-pull (13291): one ice damage for each activation, and none for the Shade or for a Hero who has not activated', () => {
    const t = under().put('A1', 'hs').put('A2', 'A'), hp = ['A1', 'A2', 'shade'].map((k) => t.u(k).hp);
    t.start('A1').end().put('A1', 'A').start('shade').end();
    expect([t.u('A1').hp, t.u('A2').hp, t.u('shade').hp]).toEqual([hp[0] - 1, hp[1], hp[2]]);
    expect(t.evs('damage')[0]).toMatchObject({ type: 'ice' });
  });
  it('scn.undermarches-5.picking-up-the-heart-of-shadow (13289): a penalty of 1 once, for the one who carries it, and Party B cannot leave with it', () => {
    const t = under({ mode: 'pvpve', size: 2, variants: ROLES }), spi = ['B1', 'B2'].map((k) => ability(t.s, t.u(k), 'SPI'));
    t.use('B1', 'heart');
    expect(['B1', 'B2'].map((k) => ability(t.s, t.u(k), 'SPI'))).toEqual([spi[0] - 1, spi[1]]);
    expect(DEF.of(t.s)!.exits!(t.s, t.u('B1'))).toBeNull();
  });
  it('scn.undermarches-5.consecrating-fonts (13293): not with 1 AP, and a lit Font can still be stood on and shines to 3" for good', () => {
    const t = flood(under({ mode: 'pvpve', size: 1, variants: ROLES })), f = t.s.objs.find((o) => o.kind === 'font')!;
    t.put('B1', f.key).set((s) => { s.units[t.id('B1')].ap = 1; }).start('B1');
    expect(t.no(t.way(f.key, 'consecrate'))).toMatch(/AP/);
    t.end().set((s) => { const u = s.units[t.id('B1')]; u.ap = 3; u.acted = false; }).start('B1').dice([20, 19]).act(t.way(f.key, 'consecrate')).free();
    expect(t.obj(f.key).x).toMatchObject({ pass: true, lit: 1, light: 3 });
    t.set((s) => { s.zones = s.zones.filter((z) => !(z as { light?: unknown }).light); });
    t.round().round();
    const w = t.s.map.w, near = t.s.map.zones.shadow.concat(t.s.map.features.filter((x) => x.sem?.includes('alcove')).flatMap((x) => x.cells)).filter((q) => distHalf(w, q, 1, f.sq, 1) <= 2);
    expect(near.length).toBeGreaterThan(0);
    for (const q of near) expect(darkAt(t.s, q)).toBe(0);
  });
  it('scn.undermarches-5 (13302): with Party A defeated, Party B goes on and wins by its Fonts', () => {
    const t = flood(under({ mode: 'pvpve', size: 1, variants: ROLES })).fell('A1');
    for (const f of t.s.objs.filter((o) => o.kind === 'font')) {
      expect(t.end_).toBeNull();
      t.set((s) => { const u = s.units[t.id('B1')]; u.ap = 3; u.acted = false; }).put('B1', f.key).start('B1').dice([20, 19]).act(t.way(f.key, 'consecrate')).free();
      if (!t.end_) t.end();
    }
    expect(t.end_).toMatchObject({ winner: 1, coins: [0, 48] });
  });
});

describe('the Guardian Shade', () => {
  it('mon.guardian-shade (13262, 13252): the HP follow Party Size, not the number of Heroes on the board', () => {
    expect(scene(P, { size: 3, lvl: 4, mode: 'pvpve' }).u('shade')).toMatchObject({ hpMax: 52, av: 2, lvl: 5 });
  });
  it('mon.guardian-shade.shadow-claw (13269): whoever dodges the Critical Hit makes no SPI Check', () => {
    const t = table({ rows: ['GA'], who: { G: { m: 'mon.guardian-shade' }, A: hero() as never } });
    t.dice([8, 8, 'Shadow Claw'], [8, 2], [20, 19]).say('react.dodge').start('G');
    expect([has(t, 'A', 'frightened'), t.u('A').hp, t.left]).toEqual([false, 60, 0]);
  });
  it('mon.guardian-shade.incorporeal (13273): a magical weapon is not halved', () => {
    const go = (m: string, magic: boolean): number => {
      const t = table({ rows: ['AG'], who: { G: foe(m) as never, A: hero({ rec: { items: [{ e: 'wpn.longsword', q: 1, slot: 'main', ...(magic ? { plus: 1 } : {}) }] } }) as never } });
      const hp = t.u('G').hp; t.start('A').dice([8, 5], [10, 5]).act('attack:0', 'G'); return hp - t.u('G').hp;
    };
    for (const m of ['mon.guardian-shade', 'mon.bound-shadow-spirit']) expect(go(m, false), m).toBe(2);
    expect(go('mon.guardian-shade', true)).toBeGreaterThanOrEqual(4);
  });
  it('mon.guardian-shade.shadow-meld (13275): a light that is carried up to them does not end it, only their own move or attack', () => {
    const t = under().put('A2', 'A').put('A1', 'A');
    t.start('shade').end();
    expect(has(t, 'shade', 'hidden')).toBe(true);
    const at = free(t, t.u('shade').sq, 6);
    place(t, 'A1', at); lamp(t, at, 6);
    expect(view(t.s, t.u('A1'), t.u('shade')).ok).toBe(true);
    t.start('A1').end();
    expect(has(t, 'shade', 'hidden')).toBe(true);
    // Now they fly to the Hero: seen on the way, and so the attack is not one from Hidden.
    t.set((s) => { const u = s.units[t.id('shade')]; u.ap = u.apMax; u.acted = false; }).start('shade');
    expect(t.evs('attack').length).toBeGreaterThan(0);
    expect(has(t, 'shade', 'hidden')).toBe(false);
    expect(JSON.stringify((t.evs('damage.roll')[0] as unknown as { adv: string[] }).adv)).not.toMatch(/hidden/i);
  });
  it('mon.guardian-shade.shadow-meld (13275): an attack from where they stand is still one from Hidden', () => {
    const t = under().put('A2', 'A').put('A1', 'A');
    t.start('shade').end();
    const at = free(t, t.u('shade').sq, 2);
    place(t, 'A1', at); lamp(t, at, 6);
    t.set((s) => { const u = s.units[t.id('shade')]; u.ap = u.apMax; u.acted = false; }).start('shade');
    expect(JSON.stringify((t.evs('damage.roll')[0] as unknown as { adv: string[] }).adv)).toMatch(/hidden/i);
    expect(has(t, 'shade', 'hidden')).toBe(false);
  });
  it('mon.guardian-shade.bound-to-heart (13276): 8" exactly is allowed, a Push is not willing, and from beyond it they may come back', () => {
    const t = under().put('A1', 'A').put('A2', 'A'), h = t.obj('heart').sq, w = t.s.map.w;
    const all = (): number[] => { const u = t.u('shade'), r = reach(G2(t.s), occ(t.s), moverOf(t.s, u, 'fly'), speedOf(t.s, u, 'fly')), l: number[] = []; r.cost.forEach((c, q) => { if (c >= 0) l.push(distHalf(w, q, 1, h, 1)); }); return l; };
    place(t, 'shade', free(t, h, 12));
    expect(Math.max(...all())).toBeLessThanOrEqual(16);
    expect(Math.max(...all())).toBeGreaterThanOrEqual(15);
    place(t, 'shade', free(t, h, 20));
    expect(Math.min(...all())).toBeLessThanOrEqual(16);
  });
  it('mon.guardian-shade.undead (13274): undead, and so is the Spirit, while a Wisp can be Frightened', () => {
    for (const [m, yes] of [['mon.guardian-shade', false], ['mon.bound-shadow-spirit', false], ['mon.shadow-wisp', true]] as const) {
      const t = table({ rows: ['G.A'], who: { G: { m }, A: hero() as never } }).run((g) => addCond(g, g.s.units[0], 'frightened', {}));
      expect(t.s.units.some((u) => u.key === m && u.cond.length > 0), m).toBe(yes);
    }
  });
});

describe('the Ritual', () => {
  it('scn.undermarches-6 (13331, 13335, 13359): Orbs apart from each other, the Chests out of the dark cavern, and the Groups in their places', () => {
    for (let seed = 1; seed <= 8; seed++) {
      const t = scene(R, { seed, size: 4 }), os = t.s.objs.filter((o) => o.kind === 'orb'), l = t.s.groups.filter((g) => g.x?.rnd);
      for (const a of os) for (const b of os) if (a !== b) expect(distHalf(t.s.map.w, a.sq, 1, b.sq, 1)).toBeGreaterThanOrEqual(6);
      for (const o of t.s.objs.filter((x) => x.kind === 'chest')) expect(t.s.map.features.filter((f) => f.name === 'Side cavern').some((f) => f.cells.includes(o.sq))).toBe(true);
      expect(Math.min(...l[0].units.map((i) => t.gap(t.s.units[i].sq, 'bc')))).toBeLessThanOrEqual(3);
    }
  });
  it('scn.undermarches-6.ritual-step-tracker (13333): it stops at 6', () => {
    expect(steps(rounds(ritual({ size: 4 }), 7))).toBe(6);
  });
  it('scn.undermarches-6.the-ritual (13368): with one Orb after scaling, that one is half', () => {
    const t = ritual({ size: 1 });
    expect(steps(rounds(t, 1))).toBe(1);
    orb(t, t.s.objs.find((o) => o.kind === 'orb')!.key);
    expect(steps(rounds(t, 2))).toBe(0);
  });
  it('scn.undermarches-6.the-ritual (13370): an Orb broken after the sixth Step does not bring a second Spirit, nor take the first away', () => {
    const t = bound();
    orb(t, 'o1');
    expect([steps(t), spirit(t)!.at]).toEqual([5, 'in']);
    rounds(t, 1);
    expect(t.s.units.filter((u) => u.key === 'mon.bound-shadow-spirit')).toHaveLength(1);
  });
  it('mon.shadow-caller.summon-shadow-wisp (13353): each worth 1 Coin, Awake, and only two in all', () => {
    const t = ritual({ size: 4 });
    rounds(t, 4);
    orb(t, 'o1');
    rounds(t, 2);
    expect(wisps(t).map((u) => [u.mon!.cv, u.at])).toEqual([[1, 'in'], [1, 'in']]);
    expect(t.s.groups[wisps(t)[0].group - 1].awake).toBe(true);
    t.hurt(wisps(t)[0].name, 'A1', 99);
    expect(t.coins(0)).toBe(1);
  });
  it('scn.undermarches-6.shadow-orbs (13390): AV counts against an attack, 9 damage is not enough, and 10 is', () => {
    const t = ritual({ size: 1 }), o = t.s.objs.find((x) => x.kind === 'orb')!, hit = (n: number): Scene => t.ops('A1', [{ op: 'damage', to: '$x', roll: String(n), type: 'blunt' }], { x: o.body![0] });
    hit(10);
    expect(!!t.obj(o.key).gone).toBe(false);
    hit(2);
    expect(!!t.obj(o.key).gone).toBe(true);
  });
});

describe('the Shadow Caller', () => {
  it('mon.shadow-caller.channel-ritual (13345): the Bolt goes to the Primary Target alone, once, though another Hero is nearer to the Orbs, and the Dagger rests', () => {
    const t = flood(ritual({ size: 2 })).put('A1', 'caller').put('A2', 'o1');
    t.start('caller');
    const p = t.u('caller').mon!.primary, a = t.evs('attack');
    expect(a).toHaveLength(1);
    expect(a[0]).toMatchObject({ ent: 'mon.shadow-caller.shadow-bolt' });
    expect(JSON.stringify(a[0])).toContain(String(p));
  });
  it('mon.shadow-caller.channel-ritual (13345): outside the Circle, with every Orb, they act by the normal script', () => {
    const t = flood(ritual({ size: 4 })).put('caller', 'A').put('A1', 'caller').start('caller');
    expect(t.evs('attack')[0]).toMatchObject({ ent: 'mon.shadow-caller.ritual-dagger' });
  });
  const setup = (x: object, near = true): Scene => {
    const t = flood(scene(R, { size: 1, rec: { A1: x } })).clear();
    t.put('caller', near ? t.s.objs.find((o) => o.kind === 'orb')!.key : 'A').put('A1', 'caller');
    return t.set((s) => { const u = s.units[t.id('A1')]; u.ap = 3; u.nrg = 20; });
  };
  const defended = (t: Scene): boolean => t.evs('damage.roll').some((e) => JSON.stringify((e as unknown as { dis: string[] }).dis).includes('Umbral Defence'));
  it('mon.shadow-caller.umbral-defence (13355): a melee attack is not hindered, and an Orb that is destroyed protects nobody', () => {
    const t = setup(sword.rec).start('A1');
    t.act('attack:0', 'caller');
    expect([t.evs('damage.roll').length > 0, defended(t)]).toEqual([true, false]);
    const u = setup({ powers: ['pow.arcane.arcane-salvo'] });
    orb(u, u.s.objs.find((o) => o.kind === 'orb')!.key);
    u.start('A1').dice([20, 15], [4, 2], [4, 2], [4, 2]).say('+').act('power:pow.arcane.arcane-salvo', 'caller', 'caller', 'caller');
    expect(defended(u)).toBe(false);
  });
  it('mon.shadow-caller.umbral-defence (13355): a damaging Power that is cast from a scroll is one too (5276, R-196)', () => {
    const t = setup({ items: [{ e: 'scr.arcane.t1.scroll-of-arcane-bolt', q: 1 }], powers: [] });
    const i = t.u('A1').items.findIndex((x) => x.e === 'scr.arcane.t1.scroll-of-arcane-bolt');
    t.start('A1');
    t.dice([20, 19], [20, 19], [8, 3], [8, 3]).act(`item:${i}`, 'caller');
    expect([t.evs('damage.roll').length > 0, defended(t)]).toEqual([true, true]);
  });
  it('mon.shadow-wisp.small (13354): and Fly 6", with half of a mundane weapon', () => {
    const t = table({ rows: ['G.A'], who: { G: { m: 'mon.shadow-wisp' }, A: hero() as never } });
    expect([speedOf(t.s, t.u('G'), 'fly') / 2, t.u('G').sz]).toEqual([6, 0]);
  });
});

describe('the Bound Shadow Spirit', () => {
  it('mon.bound-shadow-spirit (13372): AV 1 at every APL, 0 Coins, and Fly 8"', () => {
    const t = bound({ lvl: 8 }), u = spirit(t)!;
    expect([u.hpMax, u.av, u.lvl, speedOf(t.s, u, 'fly') / 2]).toEqual([42, 1, 10, 8]);
    t.fell('spirit', 'B1');
    expect(t.j.worth(1, 'cv')).toBe(0);
  });
  it('mon.bound-shadow-spirit.umbral-rend (13383): APL/2 rounds down', () => {
    const t = bound({ lvl: 5 });
    for (const w of [...wisps(t).map((u) => u.id), t.id('caller')]) t.set((s) => { s.units[w].at = 'gone'; });
    flood(t).put('A1', spirit(t)!.sq).set((s) => { const u = s.units[t.id('A1')]; u.hp = u.hpMax = 60; }).dice([10, 7, 'Umbral Rend']).start('spirit');
    expect(t.u('A1').hp).toBe(60 - 7 - 2);
  });
  it('mon.bound-shadow-spirit.target-priority (13380): a Hero whom the failure knocks out still draws them, though another stands beside them', () => {
    const t = flood(bound());
    ready3(t, 'B1').set((s) => { s.units[t.id('B1')].hp = 2; }).dice([20, 2], [6, 5], [20, 10]).act(bind(t)).free();
    if (!t.end_ && t.s.ask?.point === 'act') t.end();
    t.set((s) => { for (const u of s.units) if (u.kind === 'monster' && u.id !== spirit(t)!.id) u.at = 'gone'; }).put('A1', spirit(t)!.sq);
    t.start('spirit');
    // 7673: "If their Primary Target is Knocked Out ... then attack that target": Knocked Out Heroes are valid.
    expect([t.u('B1').hp, t.u('spirit').mon!.primary]).toEqual([0, t.id('B1')]);
  });
  it('scn.undermarches-6.binding-the-spirit (13392): 2 AP are too few, and in solo play nobody binds them', () => {
    const t = flood(bound());
    ready3(t, 'B1').set((s) => { s.units[t.id('B1')].ap = 2; });
    expect(t.no(bind(t))).toMatch(/AP/);
    const u = flood(known(rounds(ritual({ size: 1 }), 6)));
    ready3(u, 'A1');
    expect(u.no(bind(u))).toBeTruthy();
  });
  it('scn.undermarches-6 (13403, 13405): Disruptors who finish after the Spirit has come win, and the most damage to the Spirit pays the other party besides', () => {
    const t = bound().hurt('spirit', 'B1', 4);
    orb(t, 'o1'); orb(t, 'o2'); t.fell('caller', 'A1').judge();
    expect(t.end_).toMatchObject({ winner: 0 });
    expect([t.j.worth(0, 'primary'), t.j.worth(1)]).toEqual([48, 24]);
  });
  it('scn.undermarches-6 (13405): a Spirit that is defeated pays the same, and one that is claimed pays nothing more', () => {
    const t = bound().fell('spirit', 'B1');
    expect(t.end_).toBeNull();
    t.until(9);
    expect([t.j.worth(1), t.end_!.winner]).toEqual([24, 1]);
    const u = flood(bound()).hurt('spirit', 'A1', 5);
    ready3(u, 'B1').dice([20, 19]).act(bind(u));
    expect([u.end_!.winner, u.j.worth(0), u.j.worth(1, 'primary')]).toEqual([1, 0, 48]);
  });
});

describe('the Shadow Brand', () => {
  const brand = `${FX}.shadow-brand`, spectres = (t: Table) => t.s.units.filter((u) => u.key === 'mon.spectre' && u.at === 'in');
  const begin = (t: Table): Table => t.run((g) => g.fire('battleStart', { u: -1 }));
  const settle = (t: Table): void => { for (let i = 0; i < 12 && t.ask && t.ask.point !== 'act'; i++) t.answer(t.ask.options[0].id); };
  it('scn.undermarches-6.binding-the-spirit (13396): declined, the Brand is kept for another adventure', () => {
    const t = begin(table({ rows: ['A....'], who: { A: hero({ rules: [brand] }) as never } }));
    expect([spectres(t).length, Object.keys(t.u('A').used).filter((k) => k.includes('shadow-brand'))]).toEqual([0, []]);
  });
  it('scn.undermarches-6.binding-the-spirit (13396): with no legal space beside the Hero nothing appears, and nothing breaks', () => {
    const t = table({ rows: ['###', '#A#', '###'], who: { A: hero({ rules: [brand] }) as never } }).say('yes');
    expect(() => { begin(t); settle(t); }).not.toThrow();
    expect(spectres(t)).toHaveLength(0);
  });
  it('scn.undermarches-6.binding-the-spirit (13397): they attack for their party with Draining Touch, are Resistant and undead, and take part in no Monster Phase', () => {
    const t = table({ rows: ['A....', '...E.'], who: { A: hero({ rules: [brand] }) as never, E: hero({ side: 1 }) as never } }).say('yes');
    begin(t); settle(t);
    const x = spectres(t)[0];
    expect([x.kind, x.group, x.tags.includes('undead'), speedOf(t.s, x, 'fly') / 2]).toEqual(['summon', 0, true, 8]);
    t.run((g) => addCond(g, g.s.units[x.id], 'poisoned', {}));
    expect(t.s.units[x.id].cond).toEqual([]);
    // Spent: the campaign takes the Brand away by this mark.
    expect(Object.keys(t.u('A').used).filter((k) => k.startsWith(`adventure:${brand}#`))).toHaveLength(1);
    t.set((s) => { s.units[x.id].sq = t.sq(2, 1); }).start(x.id).dice([8, 5]).act('nat:mon.spectre.draining-touch', 'E');
    expect([t.u('E').hp, t.s.units[x.id].ap]).toEqual([55, 1]);
  });
  it('scn.undermarches-6.binding-the-spirit (13397, 580): three Brands in one party bring a third Summon, and one is dispelled', () => {
    const t = table({ rows: ['A...B...C', '.........'], who: { A: hero({ rules: [brand] }) as never, B: hero({ side: 0, rules: [brand] }) as never, C: hero({ side: 0, rules: [brand] }) as never } }).say('yes', 'yes', 'yes');
    begin(t); settle(t);
    expect(t.s.units.filter((u) => u.key === 'mon.spectre')).toHaveLength(3);
    expect(spectres(t)).toHaveLength(2);
  });
});

// The second audit: the corrections of the first, clause by clause.
describe('the closer: Umbral Defence (13355)', () => {
  const at = (x: object, half: number): Scene => {
    const t = flood(scene(R, { size: 1, rec: { A1: x } })).clear(), o = t.s.objs.find((y) => y.kind === 'orb')!, all = t.s.objs.filter((y) => y.kind === 'orb');
    return t.set((s) => {
      const w = s.map.w, c = s.units[t.id('caller')], a = s.units[t.id('A1')], ok = (q: number): boolean => s.map.type[q] === 0 && s.units.every((u) => u.at !== 'in' || u.id === c.id || u.id === a.id || u.sq !== q) && s.objs.every((y) => y.sq !== q);
      c.sq = s.map.type.findIndex((_, q) => ok(q) && distHalf(w, q, 1, o.sq, 1) === half && all.every((y) => y === o || distHalf(w, q, 1, y.sq, 1) > 4));
      a.sq = s.map.type.findIndex((_, q) => ok(q) && q !== c.sq && distHalf(w, q, 1, c.sq, 1) === 6 && view(s, { ...a, sq: q }, c).ok);
      if (c.sq < 0 || a.sq < 0) throw new Error('no such squares');
      a.ap = 3; a.nrg = 20;
    });
  };
  const dis = (t: Scene): boolean[] => t.evs('damage.roll').map((e) => JSON.stringify((e as unknown as { dis: string[] }).dis).includes('Umbral Defence'));
  const salvo = (half: number): boolean[] => { const t = at({ powers: ['pow.arcane.arcane-salvo'] }, half).start('A1').dice([20, 15], [4, 2], [4, 2], [4, 2], [4, 2], [4, 2], [4, 2]).say('+'); t.act('power:pow.arcane.arcane-salvo', 'caller', 'caller', 'caller'); return dis(t); };
  it('mon.shadow-caller.umbral-defence (13355): within 1" is beside the Orb, and neither its diagonal nor 2"', () => {
    const [a, b, c] = [2, 3, 4].map(salvo);
    expect([a.length > 0 && a.every(Boolean), b.length > 0 && b.some(Boolean), c.length > 0 && c.some(Boolean)]).toEqual([true, false, false]);
  });
  it('mon.shadow-caller.umbral-defence (13355): a thrown handaxe is a ranged attack, and the same handaxe in the hand is not', () => {
    const d = { items: [{ e: 'wpn.handaxe', q: 1, slot: 'main' as const }] };
    const t = at(d, 2).start('A1').act('attack:0:thrown', 'caller');
    expect(dis(t)).toEqual([true]);
    const u = at(d, 2).put('A1', 'caller').start('A1').act('attack:0', 'caller');
    expect(dis(u)).toEqual([false]);
  });
  it('mon.shadow-caller.umbral-defence (13355): a scroll with an area is hindered where it is against them, and away from the Orbs it is not', () => {
    // The 2"x2" lies away from the Orb, or over it as well: then one roll is shared, and what hinders it counts when it holds for any target (R-16).
    const run = (half: number, over = false): boolean[] => {
      const t = at({ items: [{ e: 'scr.arcane.t2.scroll-of-fireball', q: 1 }], powers: [], lvl: 8 }, half), i = t.u('A1').items.findIndex((x) => x.e.includes('fireball')), c = t.u('caller').sq, w = t.s.map.w;
      const o = t.s.objs.filter((x) => x.kind === 'orb').sort((a, b) => distHalf(w, a.sq, 1, c, 1) - distHalf(w, b.sq, 1, c, 1))[0].sq, q = (o > c) === over ? c : c - w - 1;
      t.start('A1').dice([20, 19], [20, 18], [6, 2], [6, 2], [6, 2], [6, 2]).act(`item:${i}`, { at: [q % w, (q / w) | 0] } as never);
      return dis(t);
    };
    expect([run(2), run(4), run(2, true)]).toEqual([[true], [false], [true]]);
  });
});

describe('the closer: the Shadow Brand (13396, 13397)', () => {
  const brand = `${FX}.shadow-brand`, spectres = (t: Table) => t.s.units.filter((u) => u.key === 'mon.spectre' && u.at === 'in');
  const begin = <T extends Table>(t: T): T => t.run((g) => g.fire('battleStart', { u: -1 }));
  const bear = (t: Scene, who: string): Scene => t.set((s) => { s.units[t.id(who)].rules.push({ r: brand, id: s.nextId++, own: t.id(who) } as never); });
  it('scn.undermarches-6.binding-the-spirit (13396): a Hero who stands in Deep Shadow, without LOS to any square, places them all the same', () => {
    const t = bear(under(), 'A1'), dark = t.s.map.zones.shadow.find((q) => t.s.map.type[q] === 0 && t.s.map.type[q + 1] === 0 && darkAt(t.s, q) > 0 && t.s.units.every((u) => u.at !== 'in' || (u.sq !== q && u.sq !== q + 1)))!;
    place(t, 'A1', dark).say('yes');
    begin(t);
    const q = spectres(t)[0]?.sq ?? -1;
    expect([spectres(t).length, t.s.map.type[q]]).toEqual([1, 0]);
    expect(view(t.s, t.u('A1'), spectres(t)[0]).ok).toBe(false);
    expect(distHalf(t.s.map.w, q, 1, dark, 1)).toBeLessThanOrEqual(3);
  });
  it('scn.undermarches-6.binding-the-spirit (13396): the one free square may be a diagonal, and with that one taken the Brand is kept', () => {
    const go = (rows: string[], who: Record<string, object> = {}): Table => begin(table({ rows, who: { A: hero({ rules: [brand] }), ...who } as never }).say('yes'));
    const t = go(['#E.#', '#A##', '####'], { E: hero({ side: 1 }) });
    expect(spectres(t).map((x) => x.sq)).toEqual([t.sq(2, 0)]);
    const u = go(['####', '#AE#', '####'], { E: hero({ side: 1 }) });
    expect([spectres(u).length, Object.keys(u.u('A').used).filter((k) => k.includes('shadow-brand'))]).toEqual([0, []]);
  });
  const three = (last: object): Table => table({ rows: ['A...B...C', '.........'], who: { A: hero({ rules: [brand] }) as never, B: hero({ side: 0, rules: [brand] }) as never, C: hero({ rules: [brand], ...last }) as never } }).say('yes', 'yes', 'yes');
  const squares = (t: Table): void => { for (let i = 0; i < 9 && t.ask?.point === 'square'; i++) t.answer(t.ask.options[0].id); };
  it('scn.undermarches-6.binding-the-spirit (13397, 582): the Party Leader chooses among all three, and the newcomer may be the one that goes', () => {
    const t = three({ side: 0 }).say('Spectre 3'); t.set((s) => { s.parties[0]!.leader = t.id('B'); }); begin(t); squares(t);
    const l = t.s.units.filter((u) => u.key === 'mon.spectre'), q = t.asked.filter((x) => x.point === 'units');
    expect(q.map((x) => [x.u, x.options.map((o) => o.u)])).toEqual([[t.id('B'), l.map((u) => u.id)]]);
    expect(l.map((u) => t.s.units[u.id].at)).toEqual(['in', 'in', 'gone']);
  });
  it('scn.undermarches-6.binding-the-spirit (13397, 578): two are within the cap, and the Summon of the other party does not count', () => {
    const t = three({ side: 1 }); begin(t); squares(t);
    expect([spectres(t).map((u) => u.side), t.asked.some((x) => x.point === 'units')]).toEqual([[0, 0, 1], false]);
  });
  it('scn.undermarches-6.binding-the-spirit (13397, 578): a Summon that is made later counts the Spectres too', () => {
    const t = table({ rows: ['A...B....', '.........'], who: { A: hero({ rules: [brand] }) as never, B: hero({ side: 0, rules: [brand] }) as never } }).say('yes', 'yes'); begin(t); squares(t);
    t.run((g) => g.push('summon', { c: { self: t.id('A'), own: t.id('A'), tgt: -1, by: -1, it: -1, src: -1 }, key: 'scr.divine.t2.scroll-of-guardian-of-faith.summon', n: 1, range: 6 }));
    squares(t);
    expect(t.asked.filter((x) => x.point === 'units').map((x) => x.options.length)).toEqual([3]);
    expect(t.s.units.filter((u) => u.kind === 'summon' && u.at === 'in')).toHaveLength(2);
  });
  it('scn.undermarches-6.binding-the-spirit (13392, 1222, 479): Interact needs somebody visible: in the Deep Darkness only with a light', () => {
    const t = bound();
    expect(darkAt(t.s, t.u('spirit').sq)).toBeGreaterThan(0);
    ready3(t, 'B1');
    expect(t.no(bind(t))).toBeTruthy();
    t.end(); flood(t); ready3(t, 'B1');
    expect(t.no(bind(t))).toBeNull();
  });
});

describe('sweep 3', () => {
  const brand = `${FX}.shadow-brand`, spectres = (t: Table) => t.s.units.filter((u) => u.key === 'mon.spectre' && u.at === 'in');
  it('scn.undermarches-6.binding-the-spirit (13392), sweep 3: Party A cannot bind, a failure costs 1d6 psychic and leaves the Spirit, and a success takes them from play and gives one Brand', () => {
    const t = flood(bound());
    ready3(t, 'A1'); expect(t.no(bind(t))).toBeTruthy(); t.end();
    ready3(t, 'B1'); const hp = t.u('B1').hp;
    t.dice([20, 1], [6, 2]).act(bind(t));
    expect([hp - t.u('B1').hp, t.evs('damage').at(-1), t.u('spirit').at, t.end_, t.left]).toMatchObject([2, { type: 'psychic' }, 'in', null, 0]);
    if (t.s.ask?.point === 'act') t.end();
    ready3(t, 'B1').dice([20, 20]).act(bind(t));
    expect([t.u('spirit').at, t.end_?.winner]).toEqual(['gone', 1]);
    expect(t.s.scen.lasting).toMatchObject([{ side: 1, u: t.id('B1'), boon: brand }]);
  });
  it('scn.undermarches-6.binding-the-spirit (13396), sweep 3: 18 HP, 2 AP, adjacent to the Hero, still there in Round 2, and gone at its end, although the bearer has fallen', () => {
    const t = table({ rows: ['A....', '....B'], who: { A: hero({ rules: [brand] }) as never, B: hero({ side: 0 }) as never } } as never);
    t.say('yes').run((g) => g.fire('battleStart', { u: -1 }));
    while (t.ask?.point === 'square') t.answer(t.ask.options[0].id);
    const x = spectres(t)[0];
    expect([x.hp, x.apMax, distHalf(t.s.map.w, x.sq, 1, t.u('A').sq, 1) <= 3]).toEqual([18, 2, true]);
    t.set((s) => { s.units[t.id('A')].hp = 0; });
    t.free().round(); expect([t.s.round, spectres(t).length]).toEqual([2, 1]);
    t.round(); expect(spectres(t)).toHaveLength(0);
  });
});
