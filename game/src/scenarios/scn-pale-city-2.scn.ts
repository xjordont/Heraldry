// The Haunted Mausoleum (13534) and The Clockwork Menagerie (13603), with their Monsters. Every number is a line of the manuscript.
import { choose, settle } from '../monsters/target.ts';
import { take, type G } from '../engine/core.ts';
import { attackNo } from '../engine/attack.ts';
import type { ECtx } from '../engine/expr.ts';
import type { Ctx } from '../engine/flow.ts';
import { bandsFlat, distHalf, inMelee, nearestPlaces } from '../engine/geom.ts';
import { teleSquares } from '../engine/move.ts';
import { placeAt } from '../engine/place.ts';
import { group } from '../engine/setup.ts';
import { moved, touch } from '../engine/query.ts';
import { G2, occ, on } from '../engine/space.ts';
import type { Frame, Obj, Side, Sq, State, Uid, Unit } from '../engine/types.ts';
import { attach, isEnemy } from '../engine/unit.ts';
import { addObj, removeObj, wayOf } from './objects.ts';
import type { J } from './judge.ts';
import type { Goal, ScenarioFile } from './types.ts';

const M = 'scn.pale-city-3', C4 = 'scn.pale-city-4', FX = 'fx.scn-pale-city-2';
const MAG = 'mon.pale-court-magistrate', SPIRIT = 'mon.restless-spirit', GUARD = 'mon.clockwork-guardian';
const SARC = ['sa1', 'sa2', 'sa3', 'sa4', 'sa5'], HEIRS = ['h1', 'h2', 'h3', 'h4', 'h5'], CORES = [1, 2, 3];
const ATTACK = ['metal-claw', 'whirring-blades', 'heavy-piston'].map((x) => `${GUARD}.${x}`);
const halfUp = (n: number): number => Math.ceil(n / 2);

const cellsOfUnit = (s: State, u: Unit): Sq[] => { const n = Math.max(1, u.sz); return Array.from({ length: n * n }, (_, i) => u.sq + (i % n) + ((i / n) | 0) * s.map.w); };
const feature = (s: State, id: string): Sq[] => s.map.features.find((f) => f.id === id)?.cells ?? [];
/** 13554: inside the mausoleum's outer wall. */
const inside = (s: State, q: Sq): boolean => !!s.map.zones.mau?.includes(q);
const unitInside = (s: State, u: Unit): boolean => cellsOfUnit(s, u).some((q) => inside(s, q));
const hasHeirloom = (s: State, u: Unit): boolean => u.carry.some((i) => s.objs[i]?.kind === 'heirloom');

/** Adjacent to a marker (469, 961): at most 1" of height between them too. */
const besideMark = (s: State, u: Unit, q: Sq): boolean => { const g = G2(s); return inMelee(g, u.sq, u.sz, u.z, q, 1, g.elev[q], 1); };
/** 13599, 13659: "total Coin Value from" the objectives, Chests, and Monster CV, so not the Coins of a Secondary Objective (compare 12231). */
const counted = (j: J, side: Side): number => j.worth(side, 'objective', 'loot', 'cv');

/** Which Guardian is this, 1 to 3, or 0. */
const number = (u: Unit): number => (u.key === GUARD ? Number(String(u.x?.key ?? '').slice(2)) : 0);
const guardians = (s: State): Unit[] => s.units.filter((u) => u.key === GUARD);
const allDown = (j: J): boolean => guardians(j.s).every((u) => u.at === 'dead');
const coresOn = (j: J): number => CORES.filter((i) => { const o = j.obj(`core${i}`); return o && !o.gone; }).length;
const coresGone = (j: J): number => CORES.filter((i) => { const o = j.obj(`core${i}`); return o?.gone && !o.x?.out; }).length;
const coresOf = (j: J, side: Side): number => CORES.filter((i) => j.took(`core${i}`) === side).length;
const heirsOf = (j: J, side: Side): number => HEIRS.filter((k) => j.took(k) === side).length;
const heirsLost = (j: J): number => HEIRS.filter((k) => { const o = j.obj(k); return o?.gone && !o.x?.out; }).length;

/** The defeated Guardians whose Core lies within 3" of this Workbench, and has never been picked up. */
function repairable(s: State, bench: Obj): Unit[] {
  const w = s.map.w;
  return guardians(s).filter((u) => {
    const o = s.objs.find((x) => x.key === `core${number(u)}`);
    return u.at === 'dead' && !!o && !o.gone && o.held < 0 && !o.x?.taken && (bench.cells ?? [bench.sq]).some((c) => distHalf(w, c, 1, o.sq, 1) <= 6);
  });
}

export default {
  batch: 'scn-pale-city-2',
  source: '13638-13765',
  scenarios: [{
    id: M,
    rounds: 8,
    rules: [`${M}.desecrations-chill`, `${FX}.boss`],
    // 13587: "opposite short battlefield edges outside the mausoleum, within 6" of their edge".
    deploy: { zones: ['A', 'B'], word: 'short edge' },
    // 13597: "Heroes carrying Heirlooms must escape via any battlefield edge."
    exits: (s) => s.map.zones.x,
    // 13556: 5 Sarcophagi over face-down markers, of which the scaled number are Heirlooms, and 1 Chest in the Grand Hall.
    objects: (a) => {
      const n = a.scaled(3);
      a.s.scen.heirlooms = n;
      const faces = a.shuffle(SARC.map((_, i) => (i < n ? 'Heirloom' : 'Empty')));
      return [
        ...SARC.map((at, i) => ({ at, kind: 'sarcophagus', name: 'Stone Sarcophagus', secret: faces[i], primary: true, acts: [`${M}.opening-sarcophagi#act.open`] })),
        { at: 'tc', kind: 'chest', name: 'Treasure Chest', rolls: { n: 1 } },
      ];
    },
    // The Magistrate comes later, and the Restless Spirits are one Group of their own (10.6.4).
    reserve: 2,
    random: [{ at: 'g1' }],
    clock: 'clock.pursuit',
    judge: {
      out: 'half',
      done: (j) => heirsOf(j, 0) >= halfUp(j.n('heirlooms')),
      lost: (j) => (heirsLost(j) > j.n('heirlooms') - halfUp(j.n('heirlooms')) ? 'Too few Ancient Heirlooms can still be extracted.' : null),
      // 13599: after Round 8 and every Hero defeated are the layer's own.
      ends: (j) => (j.anyFled() ? 'All surviving Heroes of a party have escaped.' : null),
      // R-332: a party with a Hero who escaped first, and every Coin where nobody at all has escaped (12015).
      total: (j, side) => j.escapedWith(side, counted(j, side)),
      // 13601.
      tie: (j, side) => heirsOf(j, side),
      progress: (j) => [
        ...(j.pve ? [{ label: 'Heirlooms extracted', n: heirsOf(j, 0), of: halfUp(j.n('heirlooms')) }, { label: 'Heroes extracted', n: j.out(0).length, of: j.need }] : []),
        // Alone, nobody has to open all of them: only the Heirlooms count.
        { label: 'Sarcophagi opened', n: j.objs('sarcophagus').filter((o) => o.x?.open).length, ...(j.pve ? {} : { of: 5 }) },
        ...j.sides().map((side) => ({ label: 'Coin Value', n: j.pve ? j.worth(side) : counted(j, side), side })),
      ],
    },
    goals: (j, side): Goal[] => [
      ...j.objs('sarcophagus').filter((o) => !o.x?.open).map((o) => ({ k: 'use' as const, obj: o.id, worth: 2 * j.coin })),
      ...j.objs('heirloom').filter((o) => !o.gone).map((o): Goal => {
        const b = j.bearer(o.key), worth = 3 * j.coin;
        return b?.side === side ? { k: 'exit', who: b.id, worth } : { k: b ? 'deny' : 'carry', obj: o.id, ...(b ? { u: b.id } : {}), worth };
      }),
      ...j.objs('chest').filter((o) => !o.gone).map((o) => ({ k: 'use' as const, obj: o.id, worth: j.coin })),
      ...j.foes(MAG).filter(on).map((u) => ({ k: 'kill' as const, u: u.id, worth: 3 * j.coin })),
    ],
  }, {
    id: C4,
    rounds: 8,
    rules: [`${C4}.sparking-conduits`, `${FX}.cores`, `${FX}.repair-clock`],
    // 13649: "The winner chooses one battlefield edge".
    deploy: { zones: ['A', 'B'], word: 'edge', edges: true },
    // 13657.
    exits: (s) => s.map.zones.x,
    // 13625: 3 Chests, and 13655: a Workbench is where a Guardian is repaired.
    objects: (a) => [
      ...['c1', 'c2', 'c3'].map((at) => ({ at, kind: 'chest', name: 'Treasure Chest', rolls: { mode: 'dis' as const }, acts: [`${FX}.chest#act.open`] })),
      ...['wb1', 'wb2', 'wb3'].filter((id) => feature(a.s, id).length).map((id) => ({ at: feature(a.s, id)[0], key: id, kind: 'marker', name: 'Workbench', acts: [`${C4}.repair-bench#act.repair`] })),
    ],
    lays: (s) => ['wb1', 'wb2', 'wb3'].flatMap((id) => feature(s, id)),
    prepare: (a) => { for (const o of a.s.objs) if (o.name === 'Workbench') o.cells = [...feature(a.s, o.key)]; },
    // 13645: one Guardian adjacent to each Workbench, any other within 3" of the centre; the loser chooses the exact square.
    groups: () => [{
      name: 'Clockwork Guardians', awake: true, by: 'loser' as const,
      units: CORES.map((i) => ({ m: GUARD, at: `gd${i}`, key: `gd${i}`, name: `Clockwork Guardian ${i}`, primary: true, place: true as const })),
    }],
    posts: Object.fromEntries(CORES.map((i) => [`gd${i}`, {
      test: (s: State, q: Sq) => {
        const b = feature(s, `wb${i}`), w = s.map.w, h = s.map.h;
        // Adjacent asks for at most 1" of height between them too (469).
        const g = G2(s);
        if (b.length) return !b.includes(q) && b.some((c) => inMelee(g, q, 1, g.elev[q], c, 1, g.elev[c], 1));
        return [-1, 0].some((dy) => [-1, 0].some((dx) => distHalf(w, q, 1, ((h >> 1) + dy) * w + (w >> 1) + dx, 1) <= 6));
      },
    }])),
    // 13639: each Guardian has only the attack bearing their number.
    ready: (a) => { for (const u of a.s.units) if (number(u)) u.nat = u.nat.filter((n) => n === ATTACK[number(u) - 1]); },
    finalGroups: 0,
    clock: 'clock.swarm',
    judge: {
      out: 'half',
      done: (j) => allDown(j) && coresOf(j, 0) >= halfUp(3),
      lost: (j) => (coresGone(j) > 3 - halfUp(3) ? 'Too few Clockwork Cores can still be extracted.' : null),
      // 13659.
      ends: (j) => (allDown(j) && !coresOn(j) ? 'Every Clockwork Guardian is defeated and no Intact Clockwork Core remains.' : null),
      // R-332: a party with a Hero who escaped first, and every Coin where nobody at all has escaped (12015).
      total: (j, side) => j.escapedWith(side, counted(j, side)),
      // 13661.
      tie: (j, side) => coresOf(j, side),
      progress: (j) => [
        { label: 'Clockwork Guardians defeated', n: guardians(j.s).filter((u) => u.at === 'dead').length, of: 3 },
        ...(j.pve ? [{ label: 'Clockwork Cores extracted', n: coresOf(j, 0), of: halfUp(3) }, { label: 'Heroes extracted', n: j.out(0).length, of: j.need }] : []),
        ...j.sides().map((side) => ({ label: 'Coin Value', n: j.pve ? j.worth(side) : counted(j, side), side })),
      ],
    },
    goals: (j, side): Goal[] => [
      ...guardians(j.s).filter((u) => on(u) && u.side !== side).map((u) => ({ k: 'kill' as const, u: u.id, worth: 3 * j.coin })),
      ...CORES.flatMap((i): Goal[] => {
        const o = j.obj(`core${i}`), b = j.bearer(`core${i}`), worth = 3 * j.coin;
        if (!o || o.gone) return [];
        return [b?.side === side ? { k: 'exit', who: b.id, worth } : { k: b ? 'deny' : 'carry', obj: o.id, ...(b ? { u: b.id } : {}), worth }];
      }),
      ...j.objs('chest').filter((o) => !o.gone).map((o) => ({ k: 'use' as const, obj: o.id, worth: j.coin / 2 })),
    ],
  }],
  ops: {
    /** 13591: the face under the Sarcophagus that `self` has opened. names: full = it held an Heirloom. */
    pc3Face(g: G, f: Frame) {
      const s = g.s, o = s.objs[(f.v.c as Ctx).names!.obj as number], full = o.secret === 'Heirloom';
      (o.x ??= {}).open = 1;
      delete o.known;
      o.name = `Stone Sarcophagus (open, ${full ? 'Heirloom' : 'empty'})`;
      g.emit('secret', { obj: o.id, name: o.name, face: o.secret! });
      if (full) addObj(g, { at: o.sq, key: `h${SARC.indexOf(o.key) + 1}`, kind: 'heirloom', name: 'Ancient Heirloom', carry: true, cv: '3 * coin', primary: true });
      touch(s);
      return g.pop();
    },
    /** 13579: "in the Grand Crypt". */
    pc3Crypt(g: G) { const l = feature(g.s, 'gc'); return g.pop({ names: { crypt: placeAt(l[l.length >> 1]) } }); },
    /** 13577: up to 4" to the legal space in LOS nearest to the Primary Target. */
    pc3Teleport(g: G, f: Frame) {
      const s = g.s, u = s.units[(f.v.c as Ctx).self], p = s.units[u.mon?.primary ?? -1];
      if (f.step || !p || !on(p)) return g.pop();
      const d = (q: Sq): number => distHalf(s.map.w, q, u.sz, p.sq, p.sz);
      const l = teleSquares(s, u, { d: 8, by: u, los: true }), best = Math.min(d(u.sq), ...l.map(d)), c = l.filter((q) => d(q) === best);
      if (d(u.sq) === best || !c.length) return g.pop();
      const q = c.length === 1 ? c[0] : c[g.rd(c.length, 'Teleport', c.map(String))];
      f.step = 1;
      return g.push('place', { u: u.id, sq: q, by: u.id, k: 'teleport' });
    },
    /** 13595: every Heirloom that is carried out past the outer wall chills each Hero who is inside then (R-242). */
    pc3Chill(g: G) {
      const s = g.s;
      let out = 0;
      for (const o of s.objs) {
        if (o.kind !== 'heirloom' || o.gone) continue;
        const u = o.held >= 0 ? s.units[o.held] : null, now = (u ? unitInside(s, u) : inside(s, o.sq)) ? 1 : 0;
        if (u && o.x?.in === 1 && !now) out++;
        (o.x ??= {}).in = now;
      }
      if (!out) return g.pop();
      const l = s.units.filter((u) => u.kind === 'hero' && on(u) && unitInside(s, u));
      for (const u of l) (u.x ??= {}).chill = Math.min(3, Number(u.x.chill ?? 0) + out);
      touch(s);
      return g.pop({ names: { cold: l.map((u) => u.id) } });
    },
    /** 13643: the first defeat leaves the Core where the Guardian stood. */
    pc4Core(g: G, f: Frame) {
      const u = g.s.units[(f.v.c as Ctx).self], i = number(u);
      if (!i || u.x?.dropped) return g.pop();
      (u.x ??= {}).dropped = 1;
      addObj(g, { at: u.sq, key: `core${i}`, kind: 'core', name: `Intact Clockwork Core ${i}`, carry: true, cv: '3 * coin', primary: true, x: { pass: true } });
      return g.pop();
    },
    /** 13642: the nearest combatant that `self` can legally attack, friend or foe. names: found, prey. */
    pc4Prey(g: G, f: Frame) {
      const s = g.s, u = s.units[(f.v.c as Ctx).self], nat = ATTACK[number(u) - 1];
      const l = s.units.filter((x) => x.id !== u.id && on(x) && !x.still && x.kind !== 'thing' && !attackNo(s, u, { w: -1, nat, how: 'melee', t: [x.id], any: 1 }));
      s.scen.erratic = u.id + 1;
      touch(s);
      if (!l.length) return g.pop({ names: { found: 0 } });
      // 7685 to 7690: a tie goes by the lowest current HP, then by the most recent attacker, and only then by a die.
      return g.pop({ names: { found: 1, prey: [settle(g, choose(s, u, l).tied, 'Erratic Programming: whom')] } });
    },
    pc4Calm(g: G) { delete g.s.scen.erratic; touch(g.s); return g.pop(); },
    /** 13635: the blades strike each enemy Engaged with the Guardian (in an erratic attack, each other combatant). */
    pc4Blades(g: G, f: Frame) {
      const s = g.s, c = f.v.c as Ctx, u = s.units[c.self], src = g.srcOpt(c.src!);
      if (!src) return g.pop();
      const wild = s.scen.erratic === u.id + 1;
      const l = s.units.filter((x) => x.id !== u.id && on(x) && !x.still && x.kind !== 'thing' && x.hp > 0 && (wild || isEnemy(s, u, x)) && bandsFlat(s.map.w, u.sq, u.sz, x.sq, x.sz) <= 1).map((x) => x.id);
      src.tg = [...new Set([...src.tg, ...l])];
      src.aff = [...new Set([...src.aff, ...l])];
      touch(s);
      return g.pop();
    },
    /** 13653: "randomly determine one Conduit". names: zapped. */
    pc4Zap(g: G) {
      const s = g.s, l = ['sc1', 'sc2', 'sc3', 'sc4'].filter((k) => s.map.marks[k]?.length);
      const q = s.map.marks[l[g.rd(l.length, 'Sparking Conduits', l.map((_, i) => `Conduit ${i + 1}`))]][0];
      return g.pop({ names: { zapped: s.units.filter((u) => on(u) && !u.still && u.kind !== 'thing' && besideMark(s, u, q)).map((u) => u.id) } });
    },
    /** 13655: "Once per adventure". The attempt is the use. */
    pc4Tried(g: G) { g.s.scen.repairTried = 1; touch(g.s); return g.pop(); },
    /** 13655: the Core is expended, and the Guardian stands beside the Hero with 1d6 HP, at the repairing party's orders from the next round. */
    pc4Repair(g: G, f: Frame) {
      const s = g.s, c = f.v.c as Ctx, me = s.units[c.self], bench = s.objs[c.names!.obj as number];
      const l = repairable(s, bench);
      if (!l.length) return g.pop();
      if (f.step === 0 && l.length > 1) { f.step = 1; return g.ask(me.side, 'pick', me.id, 'Repair which Guardian?', l.map((u) => ({ id: String(u.id), label: u.name })), { ent: `${C4}.repair-bench` }); }
      const u = f.step === 1 ? s.units[Number((take(f) as string[])[0])] : l[0];
      // "adjacent to the Hero": not on a ledge out of reach (469), unless there is no such space (11037).
      const gd = G2(s), at = { sq: me.sq, sz: me.sz }, near = (c: Sq): boolean => inMelee(gd, c, u.sz, gd.elev[c], me.sq, me.sz, me.z, 1);
      const q = nearestPlaces(gd, occ(s), u.sz, at, { ok: near })[0] ?? nearestPlaces(gd, occ(s), u.sz, at)[0];
      if (q === undefined) return g.pop();
      removeObj(g, s.objs.find((o) => o.key === `core${number(u)}`)!);
      for (const x of s.groups) x.units = x.units.filter((i) => i !== u.id);
      const gr = group(s, u.name, q, true);
      gr.units.push(u.id);
      gr.hostileToAll = true;
      // Never more than their Max HP (1572), which is 5 for one Hero at APL 1. The engine caps it too, but the log has to agree.
      const hp = Math.min(g.roll(6, 'Repair Bench'), u.hpMax);
      u.at = 'in'; u.hp = hp; u.sq = q; u.z = G2(s).elev[q]; u.cond = [];
      delete u.x?.died;
      Object.assign(u, { x: { ...u.x, led: gr.n }, kind: 'npc', side: me.side, group: 0, apMax: 0, ap: 0, apHeld: 0 });
      // "cannot carry, control, or score objectives".
      attach(g, u, `${FX}.under-orders`, me.id, undefined);
      s.scen.repair = { u: u.id, from: s.round + 1 };
      moved(s); touch(s);
      g.emit('place', { u: u.id, sq: q, z: u.z, how: 'arrives' });
      g.emit('note', { u: u.id, k: 'text', text: `${me.name} repairs ${u.name}: ${hp} HP.` });
      return g.pop();
    },
    /** 13655: 2 AP in each of 2 full rounds, and then hostile to all. */
    pc4Clock(g: G, f: Frame) {
      const s = g.s, r = s.scen.repair as { u: Uid; from: number } | undefined, u = r && s.units[r.u];
      if (!r || !u || u.x?.led === undefined) return g.pop();
      const at = (f.v.a as { at: string }).at;
      if (at === 'start' && s.round >= r.from && s.round <= r.from + 1 && on(u)) { u.apMax = 2; u.ap = 2; u.acted = false; }
      if (at === 'end' && s.round >= r.from + 1) {
        const { led, ...x } = u.x!;
        Object.assign(u, { x, kind: 'monster', side: 2, group: led, apMax: 0, ap: 0 });
        if (on(u)) g.emit('note', { u: u.id, k: 'text', text: `${u.name} is hostile to all again.` });
      }
      moved(s); touch(s);
      return g.pop();
    },
  },
  fns: {
    /** 13579, 1359: they stand in it, or forced movement has carried them through it. */
    pc3InCrypt: (c: ECtx, u: Uid) => (u >= 0 && on(c.s.units[u]) && wayOf(c.s.units[u], c.e).flatMap((sq) => cellsOfUnit(c.s, { ...c.s.units[u], sq })).some((q) => feature(c.s, 'gc').includes(q)) ? 1 : 0),
    pc3Heir: (c: ECtx, u: Uid) => (u >= 0 && hasHeirloom(c.s, c.s.units[u]) ? 1 : 0),
    pc4No: (c: ECtx, u: Uid) => (u >= 0 ? number(c.s.units[u]) : 0),
    pc4Repairable: (c: ECtx) => { const o = c.s.objs[(c as never as { names: { obj: number } }).names?.obj]; return o ? repairable(c.s, o).length : 0; },
  },
  specs: {
    // 13591. The first opening also brings the Magistrate (13579).
    [`${M}.opening-sarcophagi`]: {
      name: 'Opening Sarcophagi',
      acts: [{
        id: 'open', name: 'Open the Sarcophagus', cost: { ap: 2 }, interact: true, harmful: false, if: "self.hero && self.contests && !o('open')", needs: [["!o('open')", "It is open already."]],
        do: [{ op: 'check', who: 'self', ab: 'STR', pass: [
          { op: 'custom', fn: 'pc3Face' },
          // Beside the Hero, also diagonally, or else the nearest legal space within 2" (11037).
          { op: 'arrive', key: 'spirits', name: 'Restless Spirits', units: [{ m: SPIRIT }], at: 'self', within: 2, awake: true, hostile: 'all', cv: true },
          { op: 'custom', fn: 'pc3Crypt' },
          { op: 'arrive', key: 'magistrate', name: 'Pale Court Magistrate', units: [{ m: MAG }], at: '$crypt', awake: true, cv: true, total: 1 },
        ] }],
      }],
    },
    [`${M}.restless-spirits`]: { name: 'Restless Spirits' },
    [`${M}.claiming-heirlooms`]: { name: 'Claiming Heirlooms' },
    // 13579.
    [`${FX}.boss`]: {
      name: 'The Grand Crypt',
      on: (['moveStep', 'forcedEnd', 'teleported', 'placed'] as const).map((at) => ({
        at, who: 'any' as const, if: "self.hero && fn('pc3InCrypt', self)",
        do: [{ op: 'custom' as const, fn: 'pc3Crypt' }, { op: 'arrive' as const, key: 'magistrate', name: 'Pale Court Magistrate', units: [{ m: MAG }], at: '$crypt', awake: true, cv: true, total: 1 }],
      })),
    },
    // 13595: cumulative to -3.
    [`${M}.desecrations-chill`]: {
      name: "Desecration's Chill",
      on: (['moveStep', 'moveEnd', 'forcedEnd', 'teleported', 'placed', 'pickedUp', 'dropped', 'actionDone'] as const).map((at) => ({
        at, who: 'any' as const,
        do: [{ op: 'custom' as const, fn: 'pc3Chill' }, { op: 'grant' as const, to: '$cold', rule: `${FX}.chilled`, until: 'adventure' as const, if: "n('cold') > 0" }],
      })),
    },
    [`${FX}.chilled`]: { name: 'Chilled by Desecration', mods: [{ q: 'spi', v: "0 - self.x('chill')" }] },
    // 13566.
    [`${MAG}.target-priority`]: { mods: [{ q: 'priority', v: 1, if: "tgt.hero && (tgt.busy('sarcophagus') || fn('pc3Heir', tgt))" }] },
    // 13568: only the nearest (whom they see: `nearest` leaves the others out), and only if these chains do not hold them already.
    [`${MAG}.spectral-chains`]: { acts: [{ id: 'step', cost: {}, target: [{ t: 'unit', who: 'enemy', range: 10, if: `nearest(self, tgt) && !has(tgt, '${FX}.chains')` }], do: [
      { op: 'cond', to: 'tgt', c: 'immobilized', until: 'adventure' },
      { op: 'grant', to: 'tgt', rule: `${FX}.chains`, until: 'adventure' },
    ] }] },
    [`${FX}.chains`]: {
      name: 'Bound by Spectral Chains',
      on: [
        { at: 'actStart', do: [{ op: 'damage', to: 'self', roll: '1d4', type: 'ice' }] },
        { at: 'condEnded', if: "cname == 'immobilized'", do: [{ op: 'revoke', to: 'self', rule: `${FX}.chains` }] },
      ],
      acts: [{ id: 'break', name: 'Break Free of the Spectral Chains', cost: { ap: 2 }, interact: true, harmful: false, do: [
        { op: 'revoke', to: 'self', rule: `${FX}.chains` }, { op: 'uncond', to: 'self', c: 'immobilized' },
      ] }],
    },
    // 13571.
    [`${MAG}.chill-of-the-grave`]: { on: [{ at: 'attackDamaged', if: `atk.ent == '${MAG}.chill-of-the-grave'`, do: [{ op: 'check', who: 'tgt', ab: 'SPI', against: 'frightened', fail: [{ op: 'cond', to: 'tgt', c: 'frightened' }] }] }] },
    // 13577.
    [`${MAG}.teleport`]: { name: 'Teleport', on: [{ at: 'actStart', if: '!self.engaged && self.primary >= 0', do: [{ op: 'custom', fn: 'pc3Teleport' }] }] },

    // 13625: "On a 1, that Chest also contains Tinker's Tools."
    [`${FX}.chest`]: {
      name: 'Treasure Chest',
      acts: [{ id: 'open', name: 'Open', cost: { ap: 1 }, harmful: false, if: 'self.contests', do: [
        { op: 'custom', fn: 'open' },
        { op: 'table', die: 4, rows: [[1, 1, [{ op: 'item', to: 'self', e: 'gear.tinkers-tools' }]], [2, 4, []]] },
      ] }],
    },
    [`${C4}.sparking-conduits`]: {
      name: 'Sparking Conduits',
      on: [{ at: 'roundEnd', do: [{ op: 'custom', fn: 'pc4Zap' }, { op: 'damage', to: '$zapped', roll: '1d4', type: 'lightning', sep: false }] }],
    },
    [`${C4}.repair-bench`]: {
      name: 'Repair Bench',
      acts: [{
        id: 'repair', name: 'Repair a Clockwork Guardian', cost: { ap: 3 }, interact: true, harmful: false,
        if: "self.hero && self.contests && !scen('repairTried') && (item(self, 'gear.tinkers-tools') > 0 || item(self, 'gear.lockpicks') > 0) && fn('pc4Repairable') > 0",
        do: [{ op: 'custom', fn: 'pc4Tried' }, { op: 'check', who: 'self', ab: 'INT', about: 'mechanical', pass: [{ op: 'custom', fn: 'pc4Repair' }] }],
      }],
    },
    [`${FX}.under-orders`]: { name: 'Under Orders', mods: [{ q: 'noContest' as const }] },
    [`${FX}.repair-clock`]: { name: 'Repaired Guardian', on: [
      { at: 'roundStart', if: "scen('repairTried')", do: [{ op: 'custom', fn: 'pc4Clock', a: { at: 'start' } }] },
      { at: 'roundEnd', if: "scen('repairTried')", do: [{ op: 'custom', fn: 'pc4Clock', a: { at: 'end' } }] },
    ] },
    // 13643.
    [`${FX}.cores`]: { name: 'Core Drop', on: [{ at: 'zeroAfter', who: 'any', if: "fn('pc4No', self) > 0", do: [{ op: 'custom', fn: 'pc4Core' }] },
      // 13655: "A Guardian whose Core has been picked up cannot be repaired", also when it lies on the ground again.
      { at: 'pickedUp', who: 'any', if: "e('kind') == 'core'", do: [{ op: 'object', how: 'set', of: 'obj', x: { taken: 1 } }] },
    ] },
    [`${GUARD}.metal-claw`]: { on: [{ at: 'attackHit', if: `atk.ent == '${GUARD}.metal-claw' && e('crit') == 1`, do: [{ op: 'cond', to: 'tgt', c: 'immobilized' }] }] },
    // Each Guardian's own rule, which strikes with the blades: an attack's own rule does not hear its declaration.
    [`${GUARD}.assigned-weapon`]: { name: 'Assigned Weapon', on: [{ at: 'attackDeclared', if: `atk.ent == '${GUARD}.whirring-blades'`, do: [{ op: 'custom', fn: 'pc4Blades' }] }] },
    [`${GUARD}.heavy-piston`]: { on: [{ at: 'attackDamaged', if: `atk.ent == '${GUARD}.heavy-piston'`, do: [{ op: 'check', who: 'tgt', ab: 'STR', against: 'move', fail: [{ op: 'push', to: 'tgt', d: 2 }] }] }] },
    // 13642.
    [`${GUARD}.erratic-programming`]: {
      name: 'Erratic Programming',
      on: [{ at: 'actStart', do: [{ op: 'table', die: 6, rows: [[1, 2, [
        // 1d3", as a table of the die.
        { op: 'table', die: 3, rows: [1, 2, 3].map((n) => [n, n, [{ op: 'move', who: 'self', d: n, dir: 'random', straight: true, must: true }]] as never) },
        { op: 'custom', fn: 'pc4Prey' },
        ...ATTACK.map((nat, i) => ({ op: 'attack' as const, who: 'self', at: '$prey', nat, any: true, if: `n('found') > 0 && fn('pc4No', self) == ${i + 1}` })),
        { op: 'custom', fn: 'pc4Calm' },
        { op: 'endAct', who: 'self' },
      ]], [3, 6, []]] }] }],
    },
  },
  numbers: {
    [`${M}.desecrations-chill`]: 'No number beyond the text.',
    [`${M}.opening-sarcophagi`]: '11037: the nearest legal space within 2".',
    [`${FX}.repair-clock`]: '13655: rounds of the repair.',
  },
} satisfies ScenarioFile;
