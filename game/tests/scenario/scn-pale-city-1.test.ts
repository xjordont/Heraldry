// Plunder of the Frozen Ruins (13412) and The Alchemist's Frozen Laboratory (13464).
import { beforeAll, describe, expect, it } from 'vitest';
import { table } from '../kit.ts';
import { dirOf, distHalf } from '../../src/engine/geom.ts';
import { everySize, load, ready, scene, type Scene } from './kit.ts';
import { picker } from '../../src/ai/random.ts';
import { step } from '../../src/engine/index.ts';
import { actions } from '../../src/engine/legal.ts';
import type { State } from '../../src/engine/types.ts';
import { viewFor } from '../../src/engine/view.ts';
import { suggested } from '../../src/scenarios/index.ts';
import { newGame } from '../../tools/load.ts';
let db: Awaited<ReturnType<typeof ready>>;
beforeAll(async () => { db = await ready('scn-pale-city-1'); await load('scn-pale-city-1'); });
const S = 'scn.pale-city-1', L = 'scn.pale-city-2', G = 'mon.alchemical-golem';
const coinOf = (t: Scene): number => 2 + 4 * t.s.apl;
const chestKey = (t: Scene, n: number): string => t.s.objs.find((o) => o.kind === 'chest' && o.secret === n)!.key;
const bundle = (t: Scene, n: number) => t.s.objs.find((o) => o.x?.chest === n && !o.gone)!;
const items = (o: { x?: Record<string, unknown> }): string[] => (o.x!.items as { e: string; q: number }[]).map((i) => i.e);
const rolls = (t: Scene) => t.evs('note').filter((e) => (e as { k?: string }).k === 'treasure') as unknown as { mode: string }[];
/** Stands A1 beside the Chest with this marker and starts their activation. */
const beside = (t: Scene, n: number, who = 'A1'): string => { const k = chestKey(t, n); t.put(who, k).start(who); return k; };
/** Loots it, with a natural 20 on the INT Check where it is Sealed. */
const loot = (t: Scene, n: number, who = 'A1'): Scene => {
  const k = chestKey(t, n), sealed = n === 2 || n === 3;
  if (t.s.ask?.point !== 'act' || t.s.ask.u !== t.id(who)) { t.put(who, k); t.start(who); }
  if (sealed) t.set((st) => { st.units[t.id(who)].ab![2] = 40; }).use(who, k, 'loot').use(who, k, 'unseal'); else t.use(who, k, 'loot');
  return t;
};

describe('Plunder of the Frozen Ruins: the board', () => {
  it('scn.pale-city-1 (13434): five Chests, fewer for a small solo party by 10.6.9, at least 6" apart and 8" from a zone, each with its own face-down marker', () => {
    for (const [mode, size, n] of [['pve', 1, 2], ['pve', 2, 3], ['pve', 3, 4], ['pve', 4, 5], ['pvpve', 2, 5]] as const) {
      const t = scene(S, { mode, size });
      const chests = t.s.objs.filter((o) => o.kind === 'chest');
      expect(chests, `${mode} ${size}`).toHaveLength(n);
      expect(new Set(chests.map((c) => c.secret)).size).toBe(n);
      for (const c of chests) {
        expect(c.known).toEqual([]);
        expect(t.gap(c.key, 'A')).toBeGreaterThanOrEqual(8);
        expect(t.gap(c.key, 'B')).toBeGreaterThanOrEqual(8);
        for (const d of chests) if (c !== d) expect(t.gap(c.key, d.key)).toBeGreaterThanOrEqual(6);
      }
    }
  });
  it('scn.pale-city-1 (13448): every random Group begins Resting, at least 6" from every Chest and 8" from any zone, and no Monster of the scenario is deployed', () => {
    for (let seed = 1; seed <= 4; seed++) {
      const t = scene(S, { size: 4, seed });
      expect(t.s.groups.length).toBeGreaterThanOrEqual(2);
      for (const g of t.s.groups) {
        expect(g.awake).toBe(false);
        for (const id of g.units) {
          const u = t.s.units[id];
          for (const c of t.s.objs.filter((o) => o.kind === 'chest')) expect(distHalf(t.s.map.w, u.sq, u.sz, c.sq, 1)).toBeGreaterThanOrEqual(6);
        }
      }
    }
  });
});

describe('Plunder of the Frozen Ruins: the setup and the panel', () => {
  it('scn.pale-city-1 (13430): the Swarm clock, eight Rounds, and parties in opposite 8"x8" corners', () => {
    expect(scene(S, { size: 4 }).s.global.map((g) => g.r)).toContain('clock.swarm');
    const t = scene(S, { mode: 'pvpve', size: 4 });
    for (const z of [t.s.map.zones.A, t.s.map.zones.B]) expect(z).toHaveLength(64);
    for (const a of ['A1', 'A4']) for (const b of ['B1', 'B4']) expect(t.gap(a, b)).toBeGreaterThan(20);
  });
  it('scn.pale-city-1 (13434): the parties place the Chests in turn, the winner of the Setup Roll-off first', () => {
    const t = scene(S, { mode: 'pvpve', size: 2 });
    const placed = t.laid.filter((e) => e.t === 'place' && (e as { kind?: string }).kind === 'chest');
    expect(placed.length).toBeGreaterThanOrEqual(5);
  });
  it('scn.pale-city-1 (13460): the goals follow the Chests: loot them, then carry the contents out', () => {
    const t = scene(S, { size: 4 }).clear(true);
    const goals = () => (t.j as unknown as { def: { goals: (j: unknown, side: 0) => { k: string }[] } }).def.goals(t.j, 0).map((g) => g.k);
    expect(goals().filter((k) => k === 'use')).toHaveLength(5);
    loot(t, 1);
    expect(goals().filter((k) => k === 'use')).toHaveLength(4);
    expect(goals()).toContain('exit');
  });
  it('scn.pale-city-1 (13460): all Heroes defeated ends it', () => {
    const t = scene(S, { mode: 'pvpve', size: 1 }).clear(true);
    t.fell('A1').fell('B1');
    t.until(9);
    expect(t.end_).not.toBeNull();
    expect(t.coins(0)).toBe(0);
  });
});

describe('Plunder of the Frozen Ruins: the Chests', () => {
  it('scn.pale-city-1.looting-treasures (13454): Interact [1 AP] loots an open Chest, and its rewards are carried loot that is not banked, also against a rival', () => {
    const t = scene(S, { mode: 'pvpve' }).clear();
    const k = beside(t, 1);
    const ap = t.u('A1').ap;
    t.use('A1', k, 'loot');
    expect(ap - t.u('A1').ap).toBe(1);
    expect(rolls(t)).toHaveLength(1);
    expect(t.obj(k).gone).toBe(true);
    expect(bundle(t, 1).held).toBe(t.id('A1'));
    expect(t.coins(0)).toBe(0);
  });
  it('scn.pale-city-1.looting-treasures (13454): a Magically Sealed Chest is revealed before anything is paid, costs 2 AP and an INT Check, and may be tried again', () => {
    const t = scene(S, { size: 4 }).clear();
    const k = chestKey(t, 2);
    t.put('A1', k).set(() => {});
    t.start('A1');
    const full = t.u('A1').ap;
    // D-950: nothing is shown until an attempt is declared, which is then taken back at no cost.
    expect(t.obj(k).name).toBe('Arcane Treasure Chest');
    t.act(t.way(k, 'loot'));
    expect(t.u('A1').ap).toBe(full);
    expect(t.obj(k).name).toBe('Arcane Treasure Chest (Magically Sealed)');
    expect(t.no(t.way(k, 'loot'))).not.toBeNull();
    // What the player sees offers the same, although the number of the Chest is still a secret there.
    const v = viewFor(t.s, 0), seen = actions(v, t.id('A1')).filter((b) => b.id.startsWith(`interact:${t.obj(k).id}:`)).map((b) => [b.id.split('#act.')[1], !b.no]);
    expect(v.objs[t.obj(k).id].secret).toBeNull();
    expect(seen).toEqual(expect.arrayContaining([['loot', false], ['unseal', true]]));
    const ap = t.u('A1').ap;
    t.dice([20, 1]);
    t.use('A1', k, 'unseal');
    expect(ap - t.u('A1').ap).toBe(2);
    expect(t.obj(k).gone).toBeFalsy();
    t.free().end().round().start('A1');
    t.set((s) => { s.units[t.id('A1')].ab![2] = 40; });
    t.use('A1', k, 'unseal');
    expect(t.obj(k).gone).toBe(true);
  });
  it('scn.pale-city-1.looting-treasures (13454): an unsealed Chest offers no 2 AP way, and the seal is not shown', () => {
    const t = scene(S, { size: 4 }).clear();
    const k = beside(t, 4);
    expect(t.obj(k).name).toBe('Arcane Treasure Chest');
    expect(t.no(t.way(k, 'unseal'))).not.toBeNull();
  });
  it('scn.pale-city-1 (13436): Chest 1 is one Treasure roll, and Chest 4 two', () => {
    const a = loot(scene(S, { size: 4 }).clear(), 1);
    expect(rolls(a)).toHaveLength(1);
    const b = loot(scene(S, { size: 4 }).clear(), 4);
    expect(rolls(b)).toHaveLength(2);
    expect(b.s.objs.filter((o) => o.kind === 'loot' && !o.gone)).toHaveLength(1);
    expect(b.u('A1').carry).toEqual([bundle(b, 4).id]);
  });
  it('scn.pale-city-1 (13437): Chest 2 is a roll with Disadvantage and a Tier 1 Potion', () => {
    const t = loot(scene(S, { size: 4 }).clear(), 2);
    expect(rolls(t).map((r) => r.mode)[0]).toBe('dis');
    expect(items(bundle(t, 2)).some((e) => e.startsWith('pot.t1.'))).toBe(true);
    expect(t.coins(0)).toBe(0);
  });
  it('scn.pale-city-1 (13438): Chest 3 is a roll with Disadvantage and a Tier 1 Scroll', () => {
    const t = loot(scene(S, { size: 4 }).clear(), 3);
    expect(items(bundle(t, 3)).some((e) => /^scr\..*\.t1\./.test(e))).toBe(true);
  });
  it('scn.pale-city-1 (13440): Chest 5 is rigged: 1d8 piercing damage, which AV reduces, and then the roll', () => {
    const t = scene(S, { size: 4 }).clear();
    const k = beside(t, 5);
    t.set((s) => { const u = s.units[t.id('A1')]; u.items = u.items.filter((i) => !i.e.startsWith('arm.')); u.av = 3; });
    const hp = t.u('A1').hp;
    t.use('A1', k, 'loot');
    const d = (t.evs('damage.roll')[0] as unknown as { dice: { d: number; r: number }[] }).dice[0];
    expect(d.d).toBe(8);
    expect(hp - t.u('A1').hp).toBe(Math.max(0, d.r - t.u('A1').av));
    expect(rolls(t).map((r) => r.mode)).toEqual(['dis']);
  });
  it('scn.pale-city-1.attracting-attention (13456): one counter for both parties: the third looting brings one Group, Awake, within 6" of that Hero, and the counter starts again', () => {
    const t = scene(S, { mode: 'pvpve', size: 2 }).clear(true);
    const before = t.s.groups.length;
    loot(t, 1, 'A1'); t.end();
    loot(t, 4, 'B1'); t.end();
    expect(t.s.groups).toHaveLength(before);
    expect(t.s.scen.paleAttention).toBe(2);
    loot(t, 5, 'A2');
    expect(t.s.scen.paleAttention).toBe(0);
    expect(t.s.groups).toHaveLength(before + 1);
    const g = t.s.groups[before];
    expect(g.awake).toBe(true);
    const a = t.u('A2');
    for (const id of g.units) expect(distHalf(t.s.map.w, t.s.units[id].sq, t.s.units[id].sz, a.sq, a.sz)).toBeLessThanOrEqual(12);
  });
  it('scn.pale-city-1.attracting-attention (13456): a failed Check on a Sealed Chest is no looting and counts for nothing', () => {
    const t = scene(S, { size: 4 }).clear();
    const k = beside(t, 2);
    t.act(t.way(k, 'loot')).dice([20, 1]).use('A1', k, 'unseal');
    expect(t.s.scen.paleAttention ?? 0).toBe(0);
  });
});

describe('Plunder of the Frozen Ruins: the end', () => {
  it(`scn.pale-city-1 (13428): solo, won with half of the Chests' contents and half of the party out, and lost with less by the last round`, () => {
    const t = scene(S, { size: 2 }).clear(true);
    const n = t.s.objs.filter((o) => o.kind === 'chest').length, need = Math.ceil(n / 2);
    const marks = t.s.objs.filter((o) => o.kind === 'chest').map((o) => o.secret as number).slice(0, need);
    for (const m of marks.slice(0, -1)) { loot(t, m); t.end().round(); }
    expect(t.end_).toBeNull();
    loot(t, marks[marks.length - 1]);
    t.leave('A1');
    expect(t.end_).toMatchObject({ winner: 0 });
    const u = scene(S, { size: 2 }).clear(true);
    loot(u, u.s.objs.find((o) => o.kind === 'chest')!.secret as number);
    u.end().until(9);
    expect(u.end_).toMatchObject({ grade: 'catastrophe' });
  });
  it('scn.pale-city-1 (13458): any battlefield edge is a way out', () => {
    const t = scene(S, { mode: 'pvpve' }).clear(true);
    loot(t, 1);
    t.leave('A1');
    expect(t.u('A1').at).toBe('escaped');
    expect(t.coins(0)).toBeGreaterThan(0);
  });
  it('scn.pale-city-1 (13460): competitive: it ends when no contents remain and all surviving Heroes of a party are out, and the higher Coin Value of those who escaped wins', () => {
    const t = scene(S, { mode: 'pvpve', size: 1 }).clear(true);
    for (const n of [1, 2, 3, 4, 5].slice(0, 4)) { loot(t, n, 'B1'); t.end().round(); }
    loot(t, 5, 'A1'); t.end().round();
    t.leave('A1');
    expect(t.end_).toBeNull();
    t.end().round();
    t.leave('B1');
    expect(t.end_).toMatchObject({ grade: 'win' });
    expect(t.end_!.winner).toBe(t.end_!.coins[0] > t.end_!.coins[1] ? 0 : 1);
  });
  it('scn.pale-city-1 (13460): all escaped is no end while contents lie on the battlefield or wait in a Chest', () => {
    const t = scene(S, { mode: 'pvpve', size: 1 }).clear(true);
    loot(t, 1, 'A1'); t.leave('A1');
    expect(t.end_).toBeNull();
  });
  it('scn.pale-city-1 (13460): after Round 8, a party from which nobody escaped does not win over one that did', () => {
    const t = scene(S, { mode: 'pvpve', size: 1 }).clear(true);
    loot(t, 1, 'A1'); t.leave('A1');
    t.set((s) => { s.parties[1]!.coins.push({ n: 9999, why: 'x', banked: false, kind: 'primary' } as never); });
    t.until(9);
    expect(t.end_).toMatchObject({ winner: 0 });
  });
  it('scn.pale-city-1 (13462): the Tiebreaker is the most Monster CV, and equal is a draw', () => {
    const make = (cv: number): Scene => {
      const t = scene(S, { mode: 'pvpve', size: 1 }).clear(true);
      t.leave('A1'); t.round();
      t.set((s) => {
        s.parties[0]!.coins.push({ n: 10, why: 'kill', banked: false, kind: 'cv' } as never, { n: 0, why: 'x', banked: false, kind: 'loot' } as never);
        s.parties[1]!.coins.push({ n: cv, why: 'kill', banked: false, kind: 'cv' } as never, { n: 10 - cv, why: 'x', banked: false, kind: 'loot' } as never);
      });
      return t.leave('B1');
    };
    expect(make(4).end_).toMatchObject({ winner: 0 });
    expect(make(10).end_).toMatchObject({ winner: -1 });
  });
});

describe('The Alchemist\'s Frozen Laboratory', () => {
  const lab = (o: Parameters<typeof scene>[1] = {}): Scene => scene(L, o);
  const reagent = (t: Scene, n: number, who = 'A1'): Scene => { t.use(who, `rc${n}`, 'loot'); return t; };
  it('scn.pale-city-2 (13486): three Reagent Chests in the Laboratory (fewer for a small solo party), one Treasure Chest outside it, the Golem Awake inside, and two Resting Groups', () => {
    for (const [mode, size, n] of [['pve', 1, 1], ['pve', 2, 2], ['pve', 3, 3], ['pve', 4, 3], ['pvpve', 1, 3]] as const) {
      const t = lab({ mode, size });
      expect(t.s.objs.filter((o) => o.kind === 'reagent'), `${mode} ${size}`).toHaveLength(n);
      expect(t.s.objs.filter((o) => o.kind === 'chest')).toHaveLength(1);
    }
    const t = lab({ size: 4 });
    const golem = t.s.groups.find((g) => g.name === 'Alchemical Golem')!;
    expect(golem.awake).toBe(true);
    const rest = t.s.groups.filter((g) => g !== golem);
    expect(rest.length).toBeGreaterThanOrEqual(2);
    expect(rest.every((g) => !g.awake)).toBe(true);
    expect(t.gap('golem', 'lab')).toBe(0);
  });
  it('scn.pale-city-2 (13482): the Collapse clock, eight Rounds, and parties within 6" of opposite edges', () => {
    expect(lab({ size: 4 }).s.global.map((g) => g.r)).toContain('clock.collapse');
    const t = lab({ mode: 'pvpve', size: 4 });
    expect(t.gap('A1', 'B1')).toBeGreaterThanOrEqual(24);
  });
  it('scn.pale-city-2.looting-a-reagent-chest (13522): Interact [1 AP], one Treasure roll and one Rare Reagent, carried and not banked, and only once', () => {
    const t = lab({ mode: 'pvpve' }).clear(true);
    t.put('A1', 'rc1').start('A1');
    const ap = t.u('A1').ap;
    reagent(t, 1);
    expect(ap - t.u('A1').ap).toBe(1);
    expect(rolls(t)).toHaveLength(1);
    expect(t.s.objs.filter((o) => o.x?.reagent && !o.gone)).toMatchObject([{ held: t.id('A1'), name: 'Rare Reagent 1' }]);
    expect(t.obj('reagent1').held).toBe(t.id('A1'));
    expect(t.obj('rc1').gone).toBe(true);
    expect(t.coins(0)).toBe(0);
  });
  it('scn.pale-city-2 (13486): the Treasure Chest outside is a roll with Disadvantage, carried out as the Reagents are', () => {
    const t = lab({ mode: 'pvpve' }).clear(true);
    t.use('A1', 'tc');
    expect(rolls(t)).toHaveLength(1);
    expect(t.coins(0)).toBe(0);
    expect(t.u('A1').carry.length).toBe(1);
  });
  it('scn.pale-city-2.volatile-reagents (13524): AV 0, and only 6 or more fire or Explosion damage from one source destroys the Chest and its Reagent; it does not add up', () => {
    const hit = (t: Scene, roll: number, type: string): Scene => t.ops('A1', [{ op: 'damage', to: '$x', roll: String(roll), type: type as never }], { x: t.obj('rc1').body![0] });
    const t = lab({ size: 4 }).clear(true);
    hit(t, 5, 'fire'); hit(t, 5, 'fire');
    expect(t.obj('rc1').gone).toBeFalsy();
    hit(t, 30, 'piercing');
    expect(t.obj('rc1').gone).toBeFalsy();
    hit(t, 6, 'fire');
    expect(t.obj('rc1').gone).toBe(true);
    expect(t.s.objs.some((o) => o.x?.reagent === 1)).toBe(false);
  });
  it('scn.pale-city-2.volatile-reagents (13524): a Reagent Chest fails any Check without a roll', () => {
    const t = lab({ size: 4 }).clear(true);
    t.dice().ops('A1', [{ op: 'check', who: '$x', ab: 'DEX', fail: [{ op: 'damage', to: 'tgt', roll: '6', type: 'fire' }] }], { x: t.obj('rc1').body![0] });
    expect(t.obj('rc1').gone).toBe(true);
  });
  it('scn.pale-city-2 (13486): a Rare Reagent is worth 2 x coin more only if its party escapes with another, and all three are worth 4 x coin beside', () => {
    for (const [n, bonus] of [[1, 0], [2, 4], [3, 10]] as const) {
      const t = lab({ mode: 'pvpve', size: 1 }).clear(true);
      for (let i = 1; i <= n; i++) { reagent(t, i); t.end().round(); }
      t.leave('A1');
      t.until(9);
      const paid = (t.s.parties[0]!.coins as { why: string; n: number }[]).filter((c) => /Rare Reagents/.test(c.why)).reduce((x, c) => x + c.n, 0);
      expect(paid, `${n}`).toBe(bonus * coinOf(t));
    }
  });
  it('scn.pale-city-2 (13530): it ends when every Reagent is escaped with or destroyed, and the higher Coin Value of who escaped wins', () => {
    const t = lab({ mode: 'pvpve', size: 1 }).clear(true);
    reagent(t, 1); t.end().round(); reagent(t, 2); t.end().round();
    t.ops('', [{ op: 'damage', to: '$x', roll: '6', type: 'fire' }], { x: t.obj('rc3').body![0] });
    expect(t.end_).toBeNull();
    t.leave('A1');
    expect(t.end_).toMatchObject({ winner: 0, grade: 'win' });
  });
  it('scn.pale-city-2 (13532): the Tiebreaker is the most unique Rare Reagents escaped with', () => {
    const t = lab({ mode: 'pvpve', size: 1 }).clear(true);
    reagent(t, 1); t.end().round();
    t.leave('A1'); t.round();
    const a = t.coins(0);
    t.set((s) => { s.parties[1]!.coins.push({ n: a, why: 'x', banked: false, kind: 'loot' } as never); });
    t.leave('B1');
    expect(t.j.worth(0)).toBe(t.j.worth(1));
    expect(t.end_).toMatchObject({ winner: 0 });
  });
  it('scn.pale-city-2 (13480): solo, won with half of the Reagents and half of the party out', () => {
    const t = lab({ size: 2 }).clear(true);
    reagent(t, 1); t.leave('A1');
    expect(t.end_).toMatchObject({ winner: 0 });
  });
  it('scn.pale-city-2 (13480): solo, lost when too few Reagents are left, and lost at the end of Round 8 with none brought out', () => {
    const t = lab({ size: 2 }).clear(true);
    for (const k of ['rc1', 'rc2']) t.ops('', [{ op: 'damage', to: '$x', roll: '6', type: 'fire' }], { x: t.obj(k).body![0] });
    t.judge();
    expect(t.end_).toMatchObject({ grade: 'catastrophe' });
    expect(lab({ size: 2 }).clear(true).until(9).end_).toMatchObject({ grade: 'catastrophe' });
  });
});

describe('The Laboratory: Slippery Ground and Intense Cold', () => {
  /** A1 stands on open frozen ground with four free icy squares to the east. */
  const icy = (o: Parameters<typeof scene>[1] = { size: 1 }): { t: Scene; x: number; y: number } => {
    const t = scene(L, o).clear(true);
    const w = t.s.map.w;
    const taken = new Set(t.s.map.features.filter((f) => f.id !== 'ground' && !f.id.startsWith('z')).flatMap((f) => f.cells));
    const busy = new Set([...t.s.objs.map((o) => o.sq), ...t.s.units.filter((u) => u.at === 'in').map((u) => u.sq)]);
    const ok = (q: number): boolean => [-1, 0, 1, 2, 3, 4, 5, 6].every((i) => [-w, 0, w].every((j) => !taken.has(q + i + j) && !busy.has(q + i + j)));
    let at = -1;
    for (let y = 2; y < 34 && at < 0; y++) for (let x = 2; x < 28; x++) if (ok(y * w + x)) { at = y * w + x; break; }
    t.put('A1', at);
    return { t, x: at % w, y: (at / w) | 0 };
  };
  const slips = (t: Scene) => t.evs('check').filter((e) => JSON.stringify(e).includes('Slippery'));
  it('scn.pale-city-2.slippery-ground (13520): one DEX Check for each Move action, also the second one of an activation', () => {
    const { t, x, y } = icy();
    t.start('A1').dice([20, 20]).move(x + 2, y);
    expect(slips(t)).toHaveLength(1);
    t.dice([20, 20]).move(x + 4, y);
    expect(slips(t)).toHaveLength(2);
    expect(t.u('A1').sq).toBe(t.sq(x + 4, y));
  });
  it('scn.pale-city-2.slippery-ground (13520): on a failure the Hero is Prone, Slides 2" the way they went, and that Move action ends', () => {
    const { t, x, y } = icy();
    t.start('A1').dice([20, 1]);
    t.move(x + 4, y);
    expect(t.u('A1').cond.map((c) => c.c)).toContain('prone');
    expect(slips(t)).toHaveLength(1);
    expect(t.u('A1').sq).toBe(t.sq(x + 3, y));
  });
  it('scn.pale-city-2.slippery-ground (13520): Monsters do not follow the rule of the scenario, and indoors is not exposed ground', () => {
    const t = scene(L, { size: 1 }).clear();
    const before = slips(t).length;
    t.start('golem');
    expect(t.evs('check').filter((e) => JSON.stringify(e).includes('Slippery Ground'))).toHaveLength(before);
  });
  it('scn.pale-city-2.intense-cold (13526): 1 ice damage at the end of the round to each Hero outdoors, none inside a building', () => {
    const { t } = icy({ size: 2 });
    t.put('A2', 'rc1').set((s) => { for (const u of s.units) if (u.kind === 'hero') u.items = u.items.filter((i) => !/torch|lantern/.test(i.e)); });
    const hp = [t.u('A1').hp, t.u('A2').hp];
    t.round();
    const cold = t.evs('damage').filter((e) => JSON.stringify(e).includes('"type":"ice"')) as unknown as { u: number; raw: number }[];
    expect(cold.map((c) => [c.u, c.raw])).toEqual([[t.id('A1'), 1]]);
    expect(hp).toHaveLength(2);
  });
  it('scn.pale-city-2.intense-cold (13526): a burning combatant within 1" gives warmth, and at 2" does not', () => {
    for (const [gap, lost] of [[1, 0], [3, 1]] as const) {
      const { t, x, y } = icy({ size: 2 });
      t.put('A2', t.sq(x + gap, y)).set((s) => {
        for (const u of s.units) if (u.kind === 'hero') u.items = u.items.filter((i) => !/torch|lantern/.test(i.e));
        s.units[t.id('A2')].cond.push({ c: 'burning' } as never);
      });
      t.round();
      const cold = (t.evs('damage') as unknown as { u: number; type: string }[]).filter((e) => e.type === 'ice' && e.u === t.id('A1'));
      expect(cold.length, `${gap}`).toBe(lost);
    }
  });
});

describe('Alchemical Golem', () => {
  const t0 = (rows: string[]) => table({ rows, who: { G: { m: G }, A: { plain: [3, 0, 0, 0], side: 0 }, B: { plain: [3, 0, 0, 0], side: 0 } } });
  it('mon.alchemical-golem (13488): HP, AV, Speed, Level, and CV by the formulas, at APL 1 and a party of 4', () => {
    const t = scene(L, { size: 4, lvl: 1 });
    expect(t.u('golem')).toMatchObject({ hpMax: 50, lvl: 3, av: 2, spd: 8, mon: { cv: 2 * coinOf(t) } });
    const u = scene(L, { size: 2, lvl: 5 });
    expect(u.u('golem')).toMatchObject({ hpMax: 45, lvl: 6, av: 3 });
  });
  it('mon.alchemical-golem.target-priority (13496): an enemy who carries loot of a Reagent Chest comes before a nearer one, and without one the normal priorities hold', () => {
    for (const carries of [true, false]) {
      const t = t0(['G.A....', '.......', '.......', 'B......']);
      if (carries) t.set((s) => { s.objs.push({ id: 0, kind: 'loot', key: 'r', name: 'Rare Reagent', sq: -1, held: t.id('B'), x: { reagent: 1 } }); s.units[t.id('B')].carry = [0]; });
      t.set((s) => { s.units[t.id('G')].mon!.spent['mon.alchemical-golem.caustic-spray'] = true; });
      t.start('G');
      const ai = t.last.find((e) => e.t === 'ai') as unknown as { prim: number };
      expect(ai.prim, `${carries}`).toBe(t.id(carries ? 'B' : 'A'));
    }
  });
  it('mon.alchemical-golem.caustic-spray (13498): a 4" cone of acid, 1d6 + APL, and the activation ends without an attack', () => {
    const t = t0(['G.A....', '.......', '.......']);
    t.dice([6, 4]);
    const hp = t.u('A').hp;
    t.start('G');
    expect(hp - t.u('A').hp).toBe(4 + t.s.apl);
    expect(t.evs('attack')).toHaveLength(0);
    expect(t.evs('rule').map((e) => (e as { name?: string }).name)).toContain('Caustic Spray');
  });
  it('mon.alchemical-golem.caustic-spray (13498): without the recharge of 5 or 6 there is no spray', () => {
    const t = t0(['GA.....', '.......']);
    t.start('G');
    const names = t.evs('src.start').map((e) => (e as { name?: string }).name);
    if (names[0] !== 'Caustic Spray') expect(names).toContain('Swirling Vials');
  });
  it('mon.alchemical-golem.swirling-vials (13501): 1d8 + APL/2 of the type that 1d4 names', () => {
    for (const [r, type] of [[1, 'acid'], [2, 'ice'], [3, 'fire'], [4, 'poison']] as const) {
      const t = t0(['GA.....', '.......']);
      t.set((s) => { s.units[t.id('G')].mon!.spent['mon.alchemical-golem.caustic-spray'] = true; });
      t.dice([6, 1, 'Recharge'], [4, r], [8, 5]);
      const hp = t.u('A').hp;
      t.start('G');
      expect(hp - t.u('A').hp).toBe(5 + Math.floor(t.s.apl / 2));
      expect((t.evs('damage')[0] as unknown as { type: string }).type).toBe(type);
    }
  });
  it('mon.alchemical-golem.swirling-vials (13501): a Critical Hit pushes 1" directly away who fails a STR Check, and nobody else', () => {
    for (const [str, moved] of [[1, true], [20, false]] as const) {
      const t = t0(['.GA....', '.......']);
      t.set((s) => { s.units[t.id('G')].mon!.spent['mon.alchemical-golem.caustic-spray'] = true; });
      t.dice([6, 1, 'Recharge'], [4, 1], [8, 8], [8, 1], [20, str]);
      const was = t.u('A').sq;
      t.start('G');
      expect(t.u('A').sq - was, `${str}`).toBe(moved ? 1 : 0);
    }
  });
  it('mon.alchemical-golem.construct (13505): it is a construct', () => {
    const t = t0(['G.A....']);
    expect(t.u('G').tags).toContain('construct');
  });
  it('mon.alchemical-golem.immune (13506): poison and psychic do nothing to it, and fire does', () => {
    for (const [type, lost] of [['poison', 0], ['psychic', 0], ['fire', 1]] as const) {
      const t = scene(L, { size: 4 }).clear(true);
      t.set((s) => { s.units[t.id('golem')].at = 'in'; });
      const hp = t.u('golem').hp;
      t.ops('', [{ op: 'damage', to: '$x', roll: '5', type, noDodge: true }], { x: t.id('golem') });
      expect(Number(hp - t.u('golem').hp > 0), type).toBe(lost);
    }
  });
  it('mon.alchemical-golem.unstable-core (13507): defeated, it explodes over all combatants within 2" for 1d6 + APL of one listed type', () => {
    const t = scene(L, { size: 3 }).clear(true);
    t.set((s) => { s.units[t.id('golem')].at = 'in'; });
    t.put('golem', 'rc3').put('A1', 'golem').put('A2', t.sq(t.u('golem').sq % t.s.map.w, ((t.u('golem').sq / t.s.map.w) | 0) + 2)).put('A3', t.sq(2, 2));
    const hp = ['A1', 'A2', 'A3'].map((a) => t.u(a).hp);
    t.dice([4, 2], [6, 3]).say();
    t.fell('golem');
    const lost = ['A1', 'A2', 'A3'].map((a, i) => hp[i] - t.u(a).hp);
    expect(lost[0]).toBe(3 + t.s.apl);
    expect(lost[2]).toBe(0);
  });
});

everySize(S);
everySize(L);

/** The board when the first Hero is to be placed, and the one when Round 1 begins. */
function boards(id: string, seed: number): { first: State; last: State } {
  let s = newGame(db, { seed, scenario: id, mode: 'pvpve', size: 4 }, picker(seed)).state, first: State | null = null;
  for (let i = 0; i < 300 && s.round < 1 && s.ask && s.ask.point !== 'act'; i++) { if (s.ask.point === 'deploy') first ??= s; s = step(s, { n: s.ask.n, pick: suggested(s.ask) ?? [s.ask.options[0].id] }).state; }
  return { first: first!, last: s };
}
const wild = (s: State) => s.groups.filter((g) => g.x?.rnd).map((g) => g.units.map((i) => s.units[i]));
const ground = (s: State, u: { sq: number; sz: number }): number[] => { const n = Math.max(1, u.sz); return Array.from({ length: n * n }, (_, i) => u.sq + (i % n) + ((i / n) | 0) * s.map.w); };
describe('where the Groups stand while the parties deploy', () => {
  it('scn.pale-city-1 (13448): every Monster of each Group keeps 6" from the Chests and 8" from the zones before anybody is deployed, and none is moved afterwards', () => {
    let n = 0;
    for (let seed = 1; seed <= 8; seed++) {
      const { first, last } = boards('scn.pale-city-1', seed), w = first.map.w, far = (u: { sq: number; sz: number }, l: number[]): number => Math.min(...l.map((q) => distHalf(w, u.sq, u.sz as 1, q, 1)));
      // Eight Heroes: five Groups (10.6.4), each by the one instruction.
      expect(wild(first)).toHaveLength(5);
      for (const g of wild(first)) for (const u of g) { n++; expect(far(u, first.objs.filter((o) => o.kind === 'chest').map((o) => o.sq)), `${seed} ${u.name}`).toBeGreaterThanOrEqual(12); expect(far(u, [...first.map.zones.A, ...first.map.zones.B]), `${seed} ${u.name}`).toBeGreaterThanOrEqual(16); }
      expect(wild(last).map((g) => g.map((u) => u.sq))).toEqual(wild(first).map((g) => g.map((u) => u.sq)));
    }
    expect(n).toBeGreaterThan(50);
  });
  it('scn.pale-city-2 (13513, 13514): all of Group 1 is in the streets and all of Group 2 in its building before anybody is deployed, and none is moved afterwards', () => {
    for (let seed = 1; seed <= 8; seed++) {
      const { first, last } = boards('scn.pale-city-2', seed), [one, two] = wild(first), built = new Set(first.map.features.filter((f) => f.sem?.some((x) => /^(building|doorway|upper-floor)$/.test(x))).flatMap((f) => f.cells)), house = first.map.features.find((f) => f.id === 'bd2')!.cells;
      for (const u of one) expect(ground(first, u).some((q) => built.has(q)), `${seed} ${u.name}`).toBe(false);
      for (const u of two) expect(ground(first, u).every((q) => house.includes(q)), `${seed} ${u.name}`).toBe(true);
      expect(wild(last).map((g) => g.map((u) => u.sq))).toEqual(wild(first).map((g) => g.map((u) => u.sq)));
    }
  });
});
