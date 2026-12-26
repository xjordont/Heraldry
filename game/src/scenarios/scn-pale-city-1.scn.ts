// Plunder of the Frozen Ruins (13412) and The Alchemist's Frozen Laboratory (13464), with the Alchemical Golem. Every number is a line of the manuscript.
import { take, type G } from '../engine/core.ts';
import type { ECtx } from '../engine/expr.ts';
import type { Ctx } from '../engine/flow.ts';
import { bandsFlat, dirOf, distHalf, slipSq } from '../engine/geom.ts';
import { moverOf, prone } from '../engine/move.ts';
import { C } from '../engine/content.ts';
import { amount, entries, flag, mods, moved, touch } from '../engine/query.ts';
import { stand } from '../engine/setup.ts';
import { G2, objCells } from '../engine/space.ts';
import { dropObj, takeObj } from '../engine/battle.ts';
import type { GroupState, Json, Obj, Op, Side, Sq, State, Uid, Unit, Zone } from '../engine/types.ts';
import { placesWithin } from './arrivals.ts';
import type { J } from './judge.ts';
import { addObj, removeObj } from './objects.ts';
import { placesOf } from './placing.ts';
import type { Setup } from './setup.ts';
import type { Goal, ScenarioFile } from './types.ts';

const R = 'scn.pale-city-1', L = 'scn.pale-city-2', FX = 'fx.scn-pale-city-1', GOLEM = 'mon.alchemical-golem';
const halfUp = (n: number): number => Math.ceil(n / 2);
const footprint = (w: number, sq: Sq, sz: number): Sq[] => { const n = Math.max(1, sz); return Array.from({ length: n * n }, (_, i) => sq + (i % n) + ((i / n) | 0) * w); };
const cellsOfUnit = (s: State, u: Unit): Sq[] => footprint(s.map.w, u.sq, u.sz);
/**
 * 13448, 13513, 13514 speak of the whole Group, and the layer looks only at the square that its place is chosen by. So every Monster of a random Group
 * that stands where `ok` forbids it goes to the nearest place that will do. A Group whose own place breaks the terms, because nothing better was free, stays.
 */
function settle(a: Setup, gr: GroupState, ok: (l: Sq[]) => boolean): void {
  const s = a.s, w = s.map.w, at = s.units[gr.units[0]]?.sq ?? -1;
  if (at < 0 || !ok([at])) return;
  for (const id of gr.units) {
    const u = s.units[id], was = u.sq;
    if (u.at !== 'in' || ok(cellsOfUnit(s, u))) continue;
    u.at = 'reserve'; u.sq = -1; touch(s); moved(s);
    const q = placesWithin(s, at, u.sz, 6).filter((x) => ok(footprint(w, x, u.sz))).map((x) => ({ x, d: distHalf(w, x, u.sz, at, 1) })).sort((x, y) => x.d - y.d || x.x - y.x)[0]?.x ?? was;
    stand(s, u, q);
    if (q !== was) a.g.emit('place', { u: u.id, sq: q, z: u.z, how: 'setup' });
  }
}
const randoms = (s: State): GroupState[] => s.groups.filter((g) => g.x?.rnd);

/** The carried bundle of a Chest: `x.chest` (13454) or `x.reagent` (13522). */
const bundles = (j: J, fact: 'chest' | 'reagent'): Obj[] => j.s.objs.filter((o) => o.x?.[fact]);
const unopened = (j: J, kind: string): Obj[] => j.objs(kind).filter((o) => !o.gone);
const got = (j: J, fact: 'chest' | 'reagent', side: Side): number => bundles(j, fact).filter((o) => o.x?.out && o.owner === side).length;
const need = (j: J, fact: 'chest' | 'reagent'): number => halfUp(Number(j.s.scen[fact === 'chest' ? 'paleChests' : 'paleReagents'] ?? 0));
const possible = (j: J, fact: 'chest' | 'reagent'): number => unopened(j, fact === 'chest' ? 'chest' : 'reagent').filter((o) => fact === 'reagent' || o.secret !== undefined).length + bundles(j, fact).filter((o) => !o.gone || o.x?.out).length;
/** Nothing of the Chests is left on the battlefield: in a Chest, on the ground, or in hand. */
const empty = (j: J, fact: 'chest' | 'reagent'): boolean => unopened(j, fact === 'chest' ? 'chest' : 'reagent').filter((o) => fact === 'reagent' || o.secret !== undefined).length === 0 && bundles(j, fact).every((o) => o.gone);
/** 13460: every surviving Hero of the party has escaped. A Knocked Out Hero survives. */
const allOut = (j: J, side: Side): boolean => { const l = j.heroes(side).filter((u) => u.at !== 'dead' && u.at !== 'gone'); return l.length > 0 && l.every((u) => u.at === 'escaped'); };
/** 13460, 13530: "the party that escapes": one from which nobody escaped is not compared. */
const escapedTotal = (j: J, side: Side): number => (j.escaped(side).length ? j.worth(side) : -1);

/** 13530: "from Reagents, Chests, and Monster CV", so not the Coins of a Secondary Objective (compare 12231). `primary` is what `pay` adds for the Reagents. */
const labValue = (j: J, side: Side): number => j.worth(side, 'objective', 'loot', 'cv', 'primary');

const carriedGoals = (j: J, side: Side, fact: 'chest' | 'reagent', worth: number): Goal[] => bundles(j, fact).filter((o) => !o.gone).map((o): Goal => {
  const b = o.held >= 0 ? j.s.units[o.held] : null;
  return b?.side === side ? { k: 'exit', who: b.id, worth } : b ? { k: 'deny', obj: o.id, u: b.id, worth } : { k: 'carry', obj: o.id, worth };
});
const leaveGoals = (j: J, side: Side, fact: 'chest' | 'reagent'): Goal[] => (empty(j, fact) || (j.pve && got(j, fact, 0) >= need(j, fact)) ? j.heroes(side).filter((h) => h.at === 'in').map((h) => ({ k: 'exit' as const, who: h.id, worth: j.coin * 4 })) : []);

/** Does this effect burn now? Its rule deals fire damage, and it is not something that only waits to go off, such as unlit Oil or a Dragon Egg, whose rule ends its own zone. */
const fiery = (spec: unknown): boolean => { const t = JSON.stringify(spec ?? ''); return /"type":"fire"|"c":"burning"/.test(t) && !t.includes('"op":"endZone"'); };
/** The same of an area that stays. What a Power, a scroll, or an item has laid goes by its text and not by its name: Ashen Vortex burns, and The Burning Bridge is holy. */
const fieryZone = (z: Zone): boolean => {
  const ent = z.ent || z.r.split('#')[0];
  if (fiery(C.rules.get(z.r)?.spec)) return true;
  if (/^(pow|scr)\./.test(ent)) return !z.r && fiery(C.powers.get(ent)?.spec.do);
  return !/^(pot|gear|itm)\./.test(ent) && /\bfire|flam|burn|blaz|tinder/i.test(z.name);
};

const atHand = (g: G, c: Ctx): Obj => g.s.objs[c.names?.obj as number];
/** Gathers what the Treasure rolls of one Chest have made into one bundle with its other contents, in the hands of whoever opened it. */
function bundle(g: G, c: Ctx, name: string, key: string, x: Record<string, Json>): void {
  const s = g.s, u = s.units[c.self], from = Number(c.names?.mark ?? s.objs.length);
  const l = s.objs.slice(from).filter((o) => o.kind === 'loot' && !o.gone);
  const coins = l.reduce((n, o) => n + Number(o.x?.coins ?? 0), 0), items = l.flatMap((o) => (o.x?.items ?? []) as unknown as Json[]);
  let first = l[0];
  if (!first) { first = addObj(g, { at: u.sq, key: `loot${s.objs.length}`, kind: 'loot', name, carry: true, x: { pass: true } }); takeObj(g, u, first); }
  for (const o of l.slice(1)) { if (o.held >= 0) s.units[o.held].carry = s.units[o.held].carry.filter((i) => i !== o.id); o.held = -1; removeObj(g, o, 'merged'); }
  first.name = name; first.key = key;
  first.x = { ...first.x, ...x, coins, items, primary: 1 };
  touch(s);
  // Chest 5 may have Knocked the opener Out before the roll: who is down carries nothing (11023).
  if (u.hp <= 0 && first.held === u.id) dropObj(g, u, first);
}

export default {
  batch: 'scn-pale-city-1',
  source: '13412-13532',
  scenarios: [{
    id: R,
    rounds: 8,
    rules: [`${R}.looting-treasures`, `${R}.attracting-attention`],
    deploy: { zones: ['A', 'B'], word: 'corner' },
    // 13458, 13460: any battlefield edge.
    exits: (s) => s.map.zones.x,
    carryLoot: true,
    // 13434, and 10.6.9. The contents markers are drawn face down.
    objects: (a) => {
      const marks = a.scaledMarks('c'), drawn = a.shuffle([1, 2, 3, 4, 5]).slice(0, marks.length);
      a.s.scen.paleChests = marks.length;
      return marks.map((at, i) => ({ at, kind: 'chest', name: 'Arcane Treasure Chest', primary: true, secret: drawn[i], known: [], rule: `${FX}.chest`, acts: [`${FX}.chest#act.loot`, `${FX}.chest#act.unseal`] }));
    },
    // R-263: the winner of the Setup Roll-off places the first.
    placing: [{ marks: ['c1', 'c2', 'c3', 'c4', 'c5'], first: 'winner', what: 'an Arcane Treasure Chest' }],
    // 13448: one instruction for every Final Random Monster Group, of which 10.6.4 allows up to 6. R-263: the winner places the first.
    random: Array.from({ length: 6 }, (_, i) => ({ ...(i < 5 ? { at: `g${i + 1}` } : {}), first: 'winner' as const, place: { min: [['primary', 6], ['zone', 8]] as [string, number][] } })),
    ready: (a) => {
      const w = a.s.map.w, chests = placesOf(a.s, 'primary'), zone = placesOf(a.s, 'zone'), clear = (l: Sq[], m: Sq[], n: number): boolean => l.every((x) => m.every((y) => distHalf(w, x, 1, y, 1) >= n * 2));
      for (const g of randoms(a.s)) settle(a, g, (l) => clear(l, chests, 6) && clear(l, zone, 8));
    },
    clock: 'clock.swarm',
    judge: {
      out: 'half',
      done: (j) => got(j, 'chest', 0) >= need(j, 'chest'),
      lost: (j) => (possible(j, 'chest') < need(j, 'chest') ? 'Too few Arcane Chest contents are left to bring out.' : null),
      ends: (j) => (empty(j, 'chest') && j.sides().some((x) => allOut(j, x)) ? 'The Chests are empty, and a party has escaped.' : null),
      total: escapedTotal,
      tie: (j, side) => (j.escaped(side).length ? j.worth(side, 'cv') : -1),
      progress: (j) => [
        ...(j.pve ? [{ label: 'Chest contents extracted', n: got(j, 'chest', 0), of: need(j, 'chest') }] : j.sides().map((side) => ({ label: 'Chest contents extracted', n: got(j, 'chest', side), side }))),
        ...j.sides().map((side) => ({ label: 'Coin Value', n: j.worth(side), side })),
      ],
    },
    goals: (j, side) => [
      ...unopened(j, 'chest').map((o) => ({ k: 'use' as const, obj: o.id, worth: 3 * j.coin })),
      ...carriedGoals(j, side, 'chest', 4 * j.coin),
      ...leaveGoals(j, side, 'chest'),
    ],
  }, {
    id: L,
    rounds: 8,
    rules: [`${L}.slippery-ground`, `${L}.looting-a-reagent-chest`, `${L}.volatile-reagents`, `${L}.intense-cold`],
    deploy: { zones: ['A', 'B'], word: 'short edge' },
    exits: (s) => s.map.zones.x,
    carryLoot: true,
    // 13486, and 10.6.9 for the Reagent Chests. 13524: a visible object with AV 0 that only one blow of 6 or more fire or Explosion damage destroys.
    objects: (a) => {
      const marks = a.scaledMarks('rc');
      a.s.scen.paleReagents = marks.length;
      return [
        ...marks.map((at) => ({ at, kind: 'reagent', name: 'Alchemical Reagent Chest', primary: true, hp: 6, av: 0, single: { n: 6, types: 'fire explosion' }, acts: [`${FX}.reagent#act.loot`], rule: `${FX}.reagent` })),
        { at: 'tc', kind: 'chest', name: 'Treasure Chest', rolls: { mode: 'dis' as const } },
      ];
    },
    groups: () => [{ name: 'Alchemical Golem', awake: true, guard: 'gol', units: [{ m: GOLEM, at: 'gol', key: 'golem' }] }],
    random: [{ at: 'g1' }, { at: 'g2' }],
    // 13513: in the streets. 13514: inside the building beside the Laboratory, and so all of them.
    ready: (a) => {
      const built = new Set(a.s.map.features.filter((f) => f.sem?.some((x) => x === 'building' || x === 'doorway' || x === 'upper-floor')).flatMap((f) => f.cells)), [one, two] = randoms(a.s);
      if (one) settle(a, one, (l) => l.every((q) => !built.has(q)));
      const at = two ? a.s.units[two.units[0]].sq : -1, house = a.s.map.features.find((f) => f.sem?.includes('building') && f.sem.includes('floor') && !f.sem.includes('laboratory') && f.cells.includes(at));
      if (two && house) settle(a, two, (l) => l.every((q) => house.cells.includes(q)));
    },
    clock: 'clock.collapse',
    judge: {
      out: 'half',
      done: (j) => got(j, 'reagent', 0) >= need(j, 'reagent'),
      lost: (j) => (possible(j, 'reagent') < need(j, 'reagent') ? 'Too few Rare Reagents are left to bring out.' : null),
      ends: (j) => (empty(j, 'reagent') ? 'Every Rare Reagent is gone from the battlefield.' : null),
      // 13486: each is worth more with another. 13530: all 3 of 3.
      pay: (j) => {
        for (const side of j.sides()) {
          const n = got(j, 'reagent', side);
          if (n >= 2) j.pay(side, 2 * j.coin * n, 'Rare Reagents together');
          if (n === 3 && j.s.scen.paleReagents === 3) j.pay(side, 4 * j.coin, 'All three Rare Reagents');
        }
      },
      total: (j, side) => (j.escaped(side).length ? labValue(j, side) : -1),
      tie: (j, side) => got(j, 'reagent', side),
      progress: (j) => [
        ...(j.pve ? [{ label: 'Rare Reagents extracted', n: got(j, 'reagent', 0), of: need(j, 'reagent') }] : j.sides().map((side) => ({ label: 'Rare Reagents extracted', n: got(j, 'reagent', side), side }))),
        ...j.sides().map((side) => ({ label: 'Coin Value', n: j.pve ? j.worth(side) : labValue(j, side), side })),
      ],
    },
    goals: (j, side) => {
      const golem = j.foes(GOLEM)[0];
      return [
        ...unopened(j, 'reagent').map((o) => ({ k: 'use' as const, obj: o.id, worth: 4 * j.coin })),
        ...unopened(j, 'chest').map((o) => ({ k: 'use' as const, obj: o.id, worth: j.coin / 2 })),
        ...carriedGoals(j, side, 'reagent', 4 * j.coin),
        ...(golem && !j.slain(GOLEM) ? [{ k: 'kill' as const, u: golem.id, worth: 2 * j.coin }] : []),
        ...leaveGoals(j, side, 'reagent'),
      ];
    },
  }],
  fns: {
    /** 13454: is the Chest at hand Magically Sealed? Chests 2 and 3. */
    paleCity1Sealed: (c: ECtx) => { const o = c.s.objs[(c as unknown as Ctx).names?.obj as number]; return o && (o.secret === 2 || o.secret === 3) ? 1 : 0; },
    paleCity2Reagent: (c: ECtx, a: Uid) => (c.s.units[a]?.carry.some((i) => c.s.objs[i]?.x?.reagent) ? 1 : 0),
    /** 13526: inside a building, on its stairs too, which stand on its floor. */
    paleCity2Inside: (c: ECtx, a: Uid) => {
      const s = c.s, own = cellsOfUnit(s, s.units[a]), on = (q: number, w: string): boolean => s.map.features.some((x) => x.cells.includes(q) && !!x.sem?.includes(w));
      return own.some((q) => on(q, 'building') && on(q, 'stair')) ? 1 : 0;
    },
    /** 13526: within 1" of a lit fire, lantern, burner, burning web, or fire-based magic. Being inside is asked beside this. */
    paleCity2Warm: (c: ECtx, a: Uid) => {
      const s = c.s, u = s.units[a], mine = cellsOfUnit(s, u), near = (l: readonly number[]): boolean => mine.some((x) => l.some((y) => distHalf(s.map.w, x, 1, y, 1) <= 2));
      // The Light Sources that burn, while they are lit (4651, 4652, 15571), and candles.
      const lit = (x: Unit): boolean => mods(s, 'light', x.id).some((m) => amount(m) > 0 && /^(gear\.(torch|lantern)|hire\.torchbearer)$/.test(m.en.r.ent));
      const hot = (x: Unit): boolean => x.cond.some((k) => k.c === 'burning') || lit(x) || entries(s, x.id).some((e) => !!e.inst && /^(pow|scr|pot)\./.test(e.r.ent) && fiery(e.r.spec));
      if (s.units.some((x) => x.at === 'in' && hot(x) && near(cellsOfUnit(s, x)))) return 1;
      if (s.objs.some((o) => !o.gone && o.held < 0 && o.sq >= 0 && (o.kind === 'light' || o.x?.light) && !o.x?.out && /torch|lantern|candle|fire|flam|burn|brazier/i.test(o.name) && near(objCells(o)))) return 1;
      return s.zones.some((z) => fieryZone(z) && near(z.cells)) ? 1 : 0;
    },
  },
  ops: {
    /** 13454: the seal is shown to whoever stands beside the Chest, before they can pay. */
    paleCity1Seal(g, f) {
      const s = g.s, u = s.units[(f.v.c as Ctx).self];
      g.drop();
      if (u.at !== 'in') return;
      for (const o of s.objs) {
        if (o.gone || o.kind !== 'chest' || (o.secret !== 2 && o.secret !== 3) || o.x?.shown || bandsFlat(s.map.w, u.sq, u.sz, o.sq, 1) > 1) continue;
        (o.x ??= {}).shown = 1;
        o.name = 'Arcane Treasure Chest (Magically Sealed)';
        touch(s);
        g.emit('note', { k: 'text', text: 'The Chest is Magically Sealed.' });
      }
    },
    /** 13454: the Chest is opened. Its marker says what comes next. */
    paleCity1Open(g, f) {
      const o = atHand(g, f.v.c as Ctx), n = Number(o.secret);
      removeObj(g, o, 'opened');
      g.emit('note', { k: 'text', text: `It is Chest ${n}.` });
      return g.pop({ names: { n, mark: g.s.objs.length } });
    },
    paleCity1Bundle(g, f) {
      const c = f.v.c as Ctx, n = Number(c.names?.n);
      bundle(g, c, `Contents of Arcane Chest ${n}`, `contents${n}`, { chest: n });
      return g.pop();
    },
    /** 13456: one counter for both parties. */
    paleCity1Attention(g, f) {
      const n = Number(g.s.scen.paleAttention ?? 0) + 1;
      g.s.scen.paleAttention = n >= 3 ? 0 : n;
      touch(g.s);
      return g.pop({ names: { third: n >= 3 ? 1 : 0 } });
    },
    paleCity2Open(g, f) {
      const o = atHand(g, f.v.c as Ctx), n = Number(o.key.slice(2));
      removeObj(g, o, 'opened');
      return g.pop({ names: { n, mark: g.s.objs.length } });
    },
    paleCity2Bundle(g, f) {
      const c = f.v.c as Ctx, n = Number(c.names?.n);
      bundle(g, c, `Rare Reagent ${n}`, `reagent${n}`, { reagent: n });
      return g.pop();
    },
    /** 13520: a new Move action. The core's Slippery Terrain check of this activation (913) gives way to the one of the scenario. */
    paleCity2Move(g, f) {
      const c = f.v.c as Ctx, u = g.s.units[c.self];
      (u.x ??= {}).slipWas = u.used['turn:slip'] ?? 0;
      u.x.slipDone = 0;
      u.used['turn:slip'] = 1;
      return g.pop();
    },
    paleCity2Moved(g, f) {
      const u = g.s.units[(f.v.c as Ctx).self];
      if (!u.x?.slipDone && !u.x?.slipWas) delete u.used['turn:slip'];
      return g.pop();
    },
    /** 13520: the first step of the Move action onto exposed icy ground. */
    paleCity2Slip(g, f) {
      const c = f.v.c as Ctx, s = g.s, u = s.units[c.self];
      if (f.step === 0) {
        if (u.x?.slipDone || u.at !== 'in' || u.hp <= 0 || flag(s, 'noTerrainCheck', u.id)) return g.pop();
        const was = u.used['turn:slip']; delete u.used['turn:slip'];
        const m = moverOf(s, u);
        if (was) u.used['turn:slip'] = was;
        if (!cellsOfUnit(s, u).some((q) => slipSq(G2(s), q, m)) || u.z !== G2(s).elev[u.sq]) return g.pop();
        (u.x ??= {}).slipDone = 1;
        f.step = 1;
        g.push('check', { u: u.id, ab: 'DEX', kind: 'slip', why: 'Slippery Ground', ent: `${L}.slippery-ground`, against: 'slip', e: { resists: ['prone'] } });
        return;
      }
      const ok = (take(f) as { ok: boolean }).ok, from = Number((f.v.a as { from?: number })?.from ?? -1);
      g.drop();
      if (ok) return;
      for (let i = s.stack.length - 1; i >= 0; i--) { const v = s.stack[i].v as Record<string, unknown>; if (s.stack[i].op === 'move' && v.u === u.id) { v.stop = 'slipped'; break; } }
      prone(g, u, -1, from >= 0 ? dirOf(s.map.w, from, u.sq) : Number(u.x?.slipDir ?? -1), false, `${L}.slippery-ground`);
    },
    /** The direction of travel, for the Slide of whoever falls Prone (915). */
    paleCity2Dir(g, f) {
      const c = f.v.c as Ctx, u = g.s.units[c.self], trail = (c as unknown as { e?: { trail?: number[] } }).e?.trail;
      if (trail) (u.x ??= {}).slipDir = dirOf(g.s.map.w, trail[0], trail[1]);
      return g.pop();
    },
  },
  specs: {
    [`${R}.looting-treasures`]: {
      name: 'Looting Treasures',
      on: ['moveEnd' as const, 'actStart' as const, 'teleported' as const, 'forcedEnd' as const].map((at) => ({ at, who: 'any' as const, if: 'self.hero && self.contests', do: [{ op: 'custom' as const, fn: 'paleCity1Seal' }] })),
    },
    [`${FX}.chest`]: {
      name: 'Arcane Treasure Chest',
      acts: [
        { id: 'loot', name: 'Loot the Chest', cost: { ap: 1 }, interact: true, harmful: false, if: "self.hero && self.contests && !fn('paleCity1Sealed')", do: [{ op: 'custom', fn: 'paleCity1Open' }, ...contents(), ...after()] },
        { id: 'unseal', name: 'Loot the Magically Sealed Chest', cost: { ap: 2 }, interact: true, harmful: false, if: "self.hero && self.contests && fn('paleCity1Sealed')", do: [
          { op: 'check', who: 'self', ab: 'INT', about: 'chest magical', pass: [{ op: 'custom', fn: 'paleCity1Open' }, ...contents(), ...after()] },
        ] },
      ],
    },
    [`${R}.attracting-attention`]: { name: 'Attracting Attention' },
    [`${L}.looting-a-reagent-chest`]: { name: 'Looting a Reagent Chest' },
    [`${FX}.reagent`]: {
      name: 'Alchemical Reagent Chest',
      acts: [{ id: 'loot', name: 'Loot the Reagent Chest', cost: { ap: 1 }, interact: true, harmful: false, if: 'self.hero && self.contests', do: [
        { op: 'custom', fn: 'paleCity2Open' }, { op: 'treasure', to: 'self', n: 1, carried: true }, { op: 'custom', fn: 'paleCity2Bundle' },
      ] }],
    },
    [`${L}.volatile-reagents`]: { name: 'Volatile Reagents' },
    [`${L}.slippery-ground`]: {
      name: 'Slippery Ground',
      on: [
        { at: 'moveStart', who: 'any', if: "self.hero && e('act') && kind != 'shift'", do: [{ op: 'custom', fn: 'paleCity2Move' }] },
        { at: 'moveStep', who: 'any', if: "self.hero && e('act') && kind != 'shift' && !self.flying && terrain(self, 'slippery') && !terrain(self, 'indoors')", do: [{ op: 'custom', fn: 'paleCity2Dir' }, { op: 'custom', fn: 'paleCity2Slip' }] },
        { at: 'moveEnd', who: 'any', if: "self.hero && e('act') && kind != 'shift'", do: [{ op: 'custom', fn: 'paleCity2Moved' }] },
      ],
    },
    [`${L}.intense-cold`]: {
      // 4665: a climate effect, against which Arctic Gear protects.
      name: 'Intense Cold', tags: ['climate', 'cold'],
      on: [{ at: 'roundEnd', do: [{ op: 'damage', to: 'heroes()', if: "!terrain(tgt, 'indoors') && !fn('paleCity2Inside', tgt) && !fn('paleCity2Warm', tgt)", roll: '1', type: 'ice', noDodge: true }] }],
    },
    [`${GOLEM}.target-priority`]: { mods: [{ q: 'priority', v: 1, if: "fn('paleCity2Reagent', tgt)" }] },
    [`${GOLEM}.caustic-spray`]: { acts: [{ id: 'step', cost: {}, target: [{ t: 'area', shape: { cone: 4 }, hits: 'enemy' }], do: [
      { op: 'damage', to: 'area', roll: '1d6 + apl', type: 'acid' },
      { op: 'grant', to: 'area', rule: { name: 'Caustic Spray', mods: [{ q: 'av', v: -1, if: 'self.metalChest' }] } },
    ] }] },
    [`${GOLEM}.swirling-vials`]: { on: [{ at: 'attackDone', if: 'atk.crit && !atk.dodged', do: [{ op: 'check', who: 'tgt', ab: 'STR', fail: [{ op: 'push', to: 'tgt', d: 1 }] }] }] },
    [`${GOLEM}.unstable-core`]: { name: 'Unstable Core', on: [{ at: 'zeroAfter', once: 'adventure', do: [
      { op: 'area', at: 'sq:self', shape: { aura: 2 }, tags: ['explosion'] },
      { op: 'table', die: 4, rows: (['acid', 'ice', 'fire', 'poison'] as const).map((type, i) => [i + 1, i + 1, [{ op: 'damage' as const, to: 'area', roll: '1d6 + apl', type }]]) },
    ] }] },
  },
  numbers: {
    [`${FX}.chest`]: 'The contents of the five markers, 13436 to 13440, and the counter of 13456.',
    [`${GOLEM}.unstable-core`]: '4 and 1 to 4: the four listed damage types of 13501.',
  },
} satisfies ScenarioFile;

/** 13436-13440: what the five markers hold. */
function contents(): Op[] {
  return [
    { op: 'if', if: "n('n') == 5", then: [{ op: 'damage', to: 'self', roll: '1d8', type: 'piercing', noDodge: true }] },
    { op: 'if', if: "n('n') == 1", then: [{ op: 'treasure', to: 'self', n: 1, carried: true }] },
    { op: 'if', if: "n('n') == 4", then: [{ op: 'treasure', to: 'self', n: 2, carried: true }] },
    { op: 'if', if: "n('n') == 2 || n('n') == 3 || n('n') == 5", then: [{ op: 'treasure', to: 'self', n: 1, mode: 'dis', carried: true }] },
    { op: 'if', if: "n('n') == 2", then: [{ op: 'treasure', to: 'self', table: 'potions', tier: 1, carried: true }] },
    { op: 'if', if: "n('n') == 3", then: [{ op: 'treasure', to: 'self', table: 'scrolls', tier: 1, carried: true }] },
    { op: 'custom', fn: 'paleCity1Bundle' },
  ];
}
/** 13456: after the loot resolves. */
function after(): Op[] {
  return [
    { op: 'custom', fn: 'paleCity1Attention' },
    { op: 'arrive', if: "n('third')", random: true, at: 'self', within: 6, awake: true },
  ];
}
