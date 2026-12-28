// The Fallen Observatory (12474) and The Guardian's Test (12542), with their Monsters. Every number is a line of the manuscript.
import { C } from '../engine/content.ts';
import { take, type G } from '../engine/core.ts';
import type { ECtx } from '../engine/expr.ts';
import { NOISE, type Ctx } from '../engine/flow.ts';
import { terrKeyOf } from '../engine/geom.ts';
import { placeAt } from '../engine/place.ts';
import { moved, touch } from '../engine/query.ts';
import { dist, hasLos, on, surface } from '../engine/space.ts';
import { TAG, type Frame, type Side, type Sq, type State, type Uid } from '../engine/types.ts';
import { detach } from '../engine/unit.ts';
import type { J } from './judge.ts';
import type { Goal, ScenarioFile } from './types.ts';

const SEALED = 'Sealed archway';
const O = 'scn.ashlands-1', G2 = 'scn.ashlands-2', SEN = 'mon.observatory-sentinel', GUARD = 'mon.guardian-construct', FX = 'fx.scn-ashlands-1';
const PEDESTALS = [['insight', 'INT', 'pe1', 'Insight'], ['might', 'STR', 'pe2', 'Might'], ['will', 'SPI', 'pe3', 'Will']] as const;

/** 12538: "total Coin Value (from relics, Chests, and Monster CV)", so not the Coins of a Secondary Objective (compare 12231). */
const counted = (j: J, side: Side): number => j.worth(side, 'objective', 'loot', 'cv');

/** 12583: what the Guardian ignores. */
const NULLED = "atk.power || atk.scroll || atk.of('power') || atk.of('scroll') || atk.of('special')";

/** The squares that a combatant covers. */
const footprint = (s: State, u: Uid): Sq[] => { const x = s.units[u], n = Math.max(1, x.sz); return Array.from({ length: n * n }, (_, i) => x.sq + (i % n) + ((i / n) | 0) * s.map.w); };
const feature = (s: State, id: string): Sq[] => s.map.features.find((f) => f.id === id)?.cells ?? [];
/** Is any square of the combatant within `r` squares (a diagonal counts) of these? */
const near = (s: State, u: Uid, cells: readonly Sq[], r: number): boolean => { const w = s.map.w; return footprint(s, u).some((q) => cells.some((c) => Math.max(Math.abs((q % w) - (c % w)), Math.abs(((q / w) | 0) - ((c / w) | 0))) <= r)); };
/** The Unstable Floor section under a combatant that has not collapsed yet, as 1 to 3, or 0. */
const section = (s: State, u: Uid): number => {
  const done = (s.scen.collapsed ?? []) as number[];
  return [1, 2, 3].find((i) => !done.includes(i) && near(s, u, feature(s, `u${i}`), 0)) ?? 0;
};
/** Where a platform lies on this board: the layout may be turned or mirrored. */
const sideOf = (s: State, id: string): string => { const q = feature(s, id)[0], { w, h } = s.map; return `${((q / w) | 0) < h / 2 ? 'north' : 'south'}-${q % w < w / 2 ? 'western' : 'eastern'}`; };
/** The square at the middle of the Courtyard. */
const courtMid = (s: State): Sq => { const l = s.map.marks.mid ?? s.map.zones.mid; return l[l.length >> 1]; };
/** The Courtyard is about 15" square around that middle. */
const inCourt = (s: State, u: Uid): boolean => u >= 0 && on(s.units[u]) && near(s, u, [courtMid(s)], 7);

export default {
  batch: 'scn-ashlands-1',
  source: '12578-12719',
  scenarios: [{
    id: O,
    rounds: 8,
    rules: [`${O}.unstable-floors`],
    // 12528: "opposite long battlefield edges, within 6" of their edge".
    deploy: { zones: ['A', 'B'], word: 'long edge' },
    // 12536: with a relic or Chest contents, or with nothing, "via any battlefield edge".
    exits: (s) => s.map.zones.x,
    carryLoot: true,
    objects: () => [
      // 12498, 12499, 12500.
      { at: 'lens', kind: 'objective', name: 'Star Lens', carry: true, cv: '7 * coin', primary: true, bear: `${O}.star-lens` },
      ...['or1', 'or2', 'or3'].map((at) => ({ at, kind: 'objective', name: 'Bronze Orrery Fragment', carry: true, cv: '1 * coin', primary: true })),
      ...['pc1', 'pc2'].map((at) => ({ at, kind: 'chest', name: 'Treasure Chest', rolls: { mode: 'dis' as const } })),
    ],
    groups: () => [{ name: 'Observatory Sentinel', awake: true, guard: 'lens', units: [{ m: SEN, at: 'sen', key: 'sen' }] }],
    random: [{ at: 'g1' }, { at: 'g2' }],
    clock: 'clock.collapse',
    judge: {
      out: 'half',
      done: (j) => j.took('lens') === 0 && ['or1', 'or2', 'or3'].some((k) => j.took(k) === 0),
      lost: (j) => (j.lostObj('lens') ? 'The Star Lens is lost.' : ['or1', 'or2', 'or3'].every((k) => j.lostObj(k)) ? 'Every Bronze Orrery Fragment is lost.' : null),
      // 12538: after Round 8, and every Hero defeated, are the layer's own.
      ends: (j) => (j.anyFled() ? 'All surviving Heroes of a party have escaped.' : null),
      // "The party that extracts the most": a party with a Hero who escaped first, and every Coin where nobody at all has escaped (12015, R-332).
      total: (j, side) => j.escapedWith(side, counted(j, side)),
      tie: (j, side) => j.worth(side, 'cv'),
      progress: (j) => [
        ...(j.pve ? [{ label: 'The Star Lens is extracted', n: j.took('lens') === 0 ? 1 : 0, of: 1 }, { label: 'Orrery Fragments extracted', n: ['or1', 'or2', 'or3'].filter((k) => j.took(k) === 0).length, of: 1 }, { label: 'Heroes extracted', n: j.out(0).length, of: j.need }] : []),
        ...j.sides().map((side) => ({ label: 'Coin Value', n: j.pve ? j.worth(side) : counted(j, side), side })),
      ],
    },
    goals: (j, side): Goal[] => {
      // 12490: without a rival, one Fragment is needed as much as the Lens.
      const lacking = j.pve && !['or1', 'or2', 'or3'].some((k) => j.took(k) === side || j.bearer(k)?.side === side);
      const sen = j.foes('sen')[0];
      return [
        ...(sen && !j.slain('sen') ? [{ k: 'kill' as const, u: sen.id, worth: 2 * j.coin }] : []),
        ...['lens', 'or1', 'or2', 'or3'].flatMap((k): Goal[] => {
          const o = j.obj(k), b = j.bearer(k), worth = (k === 'lens' || lacking ? 7 : 1) * j.coin;
          if (!o || o.gone) return [];
          return b?.side === side ? [{ k: 'exit', who: b.id, worth }] : [{ k: b ? 'deny' : 'carry', obj: o.id, ...(b ? { u: b.id } : {}), worth }];
        }),
        ...j.objs('chest').filter((o) => !o.gone).map((o) => ({ k: 'use' as const, obj: o.id, worth: j.coin })),
      ];
    },
  }, {
    id: G2,
    rounds: 8,
    rules: [`${FX}.court`],
    // 12593: "opposite short battlefield edges, within 6" of their edge".
    deploy: { zones: ['A', 'B'], word: 'short edge' },
    // 12558: solo and cooperative play extracts through the open Gateway. 12610: otherwise there is no escape.
    exits: (s, u) => (s.opts.mode === 'pve' && s.scen.opened && s.map.marks.arch.includes(u.sq) ? s.map.marks.arch : null),
    objects: () => [
      ...PEDESTALS.map(([id, , at, name]) => ({ at, kind: 'marker', name: `Pedestal of ${name}`, primary: true, acts: [`${G2}.the-trials#act.${id}`] })),
      { at: 'arch', key: 'gateway', kind: 'portal', name: 'Sealed Gateway', primary: true, acts: [`${G2}.opening-the-gateway#act.open`], x: { pass: true } },
      ...['c1', 'c2'].map((at) => ({ at, kind: 'chest', name: 'Treasure Chest', rolls: { mode: 'dis' as const } })),
    ],
    // The archway is Blocking Terrain until it opens (owner). 12562: the Sealed Gateway is the whole wall section with the archway in it, so whoever is beside any part of it is adjacent to it (12608).
    lays: (s) => [...feature(s, 'gate'), ...s.map.marks.arch],
    prepare: (a) => { const o = a.s.objs.find((x) => x.key === 'gateway'); if (o) o.cells = [...new Set([...(o.cells ?? [o.sq]), ...feature(a.s, 'gate')])]; a.s.patches.push({ id: a.s.nextId++, cells: [...a.s.map.marks.arch], name: SEALED, type: 3 }); a.s.terrKey = terrKeyOf(a.s); moved(a.s); touch(a.s); },
    // 12590 and 12591. The second comes from an edge that is neither party's: the parties deploy north and south.
    random: [{ at: 'g1', x: { court: 1 } }, {
      at: 'g2', round: 3, awake: true,
      edge: (g: G) => { const { w, h } = g.s.map; return (h >> 1) * w + (g.rd(2, 'Random Monster Group 2: which edge', ['East', 'West']) ? 0 : w - 1); },
    }],
    // The Guardian Construct comes later and keeps its room under the six.
    reserve: 1,
    clock: 'clock.pursuit',
    judge: {
      out: 'half',
      // 12558: 3 Trial Points, the Gateway, and then the way out.
      done: (j) => !!j.s.scen.opened && j.tally('trial', 0) >= 3,
      ends: (j) => (j.s.scen.opened ? 'The Vault Keystone has been claimed.' : null),
      winner: (j) => (j.s.scen.opened ? ((j.n('opened') - 1) as Side) : null),
      // 12612: the party that claims it gains its Coin Value. Carried out through the Gateway, it has paid already.
      pay: (j) => { if (j.s.scen.opened && !j.obj('keystone')?.x?.out) j.pay((j.n('opened') - 1) as Side, 8 * j.coin, 'Vault Keystone', 'objective'); },
      tie: (j, side) => j.tally('trial', side),
      progress: (j) => [
        ...j.sides().map((side) => ({ label: 'Trial Points', n: j.tally('trial', side), of: j.pve ? 3 : 2, side })),
        { label: 'The Gateway is open', n: j.s.scen.opened ? 1 : 0, of: 1 },
        // 12558: through the Gateway, and by no other edge.
        ...(j.pve ? [{ label: 'Heroes extracted', n: j.out(0).length, of: j.need }] : []),
        ...j.sides().map((side) => ({ label: 'Coin Value', n: j.worth(side), side })),
      ],
    },
    goals: (j, side) => {
      const points = j.tally('trial', side), foe = j.foes(GUARD).find(on), gate = j.obj('gateway');
      const tried = (id: string): boolean => j.tally(`trial-${id}`, side) > 0;
      return [
        ...(!j.s.scen.opened && points >= (j.pve ? 3 : 2) && gate ? [{ k: 'use' as const, obj: gate.id, worth: 8 * j.coin }] : []),
        ...(!j.s.scen.opened && points < (j.pve ? 3 : 2) ? PEDESTALS.filter(([id]) => !tried(id)).map(([, , at]) => ({ k: 'use' as const, obj: j.obj(at)!.id, worth: 3 * j.coin })) : []),
        ...(foe ? [{ k: 'kill' as const, u: foe.id, worth: 3 * j.coin }] : []),
        ...j.objs('chest').filter((o) => !o.gone).map((o) => ({ k: 'use' as const, obj: o.id, worth: j.coin })),
      ];
    },
  }],
  ops: {
    /** 12532: the section under `self` collapses, and is Difficult Terrain for good. */
    floorFalls(g: G, f: Frame) {
      const s = g.s, i = section(s, (f.v.c as Ctx).self);
      if (i) {
        const cells = feature(s, `u${i}`);
        ((s.scen.collapsed ??= []) as number[]).push(i);
        s.patches.push({ id: g.id(), cells, name: 'Collapsed floor', addTags: TAG.difficult });
        s.terrKey = terrKeyOf(s); moved(s); touch(s);
        g.emit('note', { u: (f.v.c as Ctx).self, k: 'floor', why: 'The Unstable Floor collapses.' });
        // Collapsing terrain wakes the Resting Groups within 6" by itself (7626, D-628).
        NOISE.heard(g, cells, (f.v.c as Ctx).self);
      }
      return g.pop();
    },
    /** 12519: chooses or alternates the platform, and names the enemies on it or beside it. */
    lensTurns(g: G, f: Frame) {
      const s = g.s, me = (f.v.c as Ctx).self;
      if (f.step === 0) {
        const was = s.scen.lensAt as number | undefined;
        if (was !== undefined) { s.scen.lensAt = 3 - was; f.step = 2; return; }
        const loser = (1 - Number(s.scen.winner ?? 0)) as Side, l = [1, 2].map((i) => ({ id: `p${i}`, label: `The ${sideOf(s, `p${i}`)} Observation Platform`, sq: feature(s, `p${i}`)[0] }));
        f.step = 1;
        if (s.opts.mode !== 'pve' && s.parties[loser]) return g.ask(loser, 'pick', me, 'Which Observation Platform does the Sentinel target?', l, { ent: `${SEN}.rotating-lens` });
        f.v.$ = [l[g.rd(2, 'Rotating Lens: which platform', l.map((x) => x.label))].id];
        return;
      }
      if (f.step === 1) { s.scen.lensAt = Number(String((take(f) as string[])[0]).slice(1)); f.step = 2; return; }
      const cells = feature(s, `p${s.scen.lensAt}`);
      g.emit('note', { u: me, k: 'lens', why: `Rotating Lens turns on the ${sideOf(s, `p${s.scen.lensAt}`)} Observation Platform.` });
      return g.pop({ names: { onIt: s.units.filter((u) => on(u) && u.id !== me && near(s, u.id, cells, 1)).map((u) => u.id) } });
    },
    /** 12584: "the centre of the Courtyard". */
    centre(g: G) { return g.pop({ names: { mid: placeAt(courtMid(g.s)) } }); },
    /** 12583: an effect that a Power, scroll, or special item of somebody else has laid on `self` is gone at once. */
    nullify(g: G, f: Frame) {
      const u = g.s.units[(f.v.c as Ctx).self];
      detach(g, u, (x) => x.own !== u.id && /^(pow|scr|itm)\./.test(C.rules.get(x.r)?.ent ?? x.r), 'no effect');
      return g.pop();
    },
    /** 12608: the Gateway opens, for the party of `self`. */
    openGate(g: G, f: Frame) {
      const s = g.s;
      s.scen.opened = s.units[(f.v.c as Ctx).self].side + 1;
      s.patches = s.patches.filter((p) => p.name !== SEALED); s.terrKey = terrKeyOf(s); moved(s); touch(s);
      g.emit('note', { u: (f.v.c as Ctx).self, k: 'gateway', why: 'The Sealed Gateway opens.' });
      return g.pop();
    },
  },
  fns: {
    /** The squares of the sections that have not collapsed. */
    floors: (c: ECtx) => [1, 2, 3].filter((i) => !((c.s.scen.collapsed ?? []) as number[]).includes(i)).flatMap((i) => feature(c.s, `u${i}`)),
    /** 12532: the section on whose floor they are. Whoever hovers above it is not in it (1325, R-327). */
    unstable: (c: ECtx, u: Uid) => (u >= 0 && on(c.s.units[u]) && c.s.units[u].z <= surface(c.s, c.s.units[u]) ? section(c.s, u) : 0),
    inDome: (c: ECtx, u: Uid) => (u >= 0 && near(c.s, u, feature(c.s, 'dome'), 0) ? 1 : 0),
    inCourt: (c: ECtx, u: Uid) => (inCourt(c.s, u) ? 1 : 0),
    /** 12608: the Guardian is Awake, within 6" of `u`, and has LOS to them. */
    watched: (c: ECtx, u: Uid) => (c.s.units.some((m) => m.key === 'mon.guardian-construct' && on(m) && m.hp > 0 && c.s.groups[m.group - 1]?.awake !== false && dist(c.s, m, c.s.units[u]) <= 12 && hasLos(c.s, m, c.s.units[u])) ? 1 : 0),
  },
  specs: {
    [`${O}.unstable-floors`]: {
      name: 'Unstable Floors',
      // R-331: a movement that ends there tests the floor, and that of a failed Jump would end there.
      mods: [{ q: 'barred', type: 'hazard', if: "self.hero && tally('floor', 'unit round') == 0", cells: "fn('floors')" }],
      on: (['moveEnd', 'forcedEnd'] as const).map((at) => ({
        at, who: 'any' as const, if: "self.hero && fn('unstable', self) > 0 && tally('floor', 'unit round') == 0",
        do: [{ op: 'tally' as const, key: 'floor' }, { op: 'table' as const, die: 6, rows: [[1, 2, [
          { op: 'custom' as const, fn: 'floorFalls' },
          { op: 'cond' as const, to: 'self', c: 'prone' as const },
          { op: 'damage' as const, to: 'self', roll: '1d6', type: 'blunt' as const, noDodge: true },
        ]], [3, 6, []]] as never }],
      })),
    },
    [`${O}.star-lens`]: { name: 'Star Lens', mods: [{ q: 'light', v: 3 }] },
    [`${SEN}.target-priority`]: { mods: [{ q: 'priority', v: 2, if: "tgt.hero && tgt.bears('lens')" }, { q: 'priority', v: 1, if: "tgt.hero && fn('inDome', tgt)" }] },
    [`${SEN}.rotating-lens`]: {
      name: 'Rotating Lens',
      on: [{ at: 'monsterPhaseStart', do: [
        { op: 'custom', fn: 'lensTurns' },
        // 745: one roll for everybody whom an area strikes.
        { op: 'damage', to: '$onIt', if: '!self.engaged && enemy(self, tgt)', roll: '1d6', type: 'arcane', sep: false },
      ] }],
    },
    [`${GUARD}.target-priority`]: { mods: [{ q: 'priority', v: 2, if: "tgt.hero && tgt.busy('gateway')" }, { q: 'priority', v: 1, if: "tgt.hero && tgt.tally('trial', 'party') >= 2" }] },
    [`${GUARD}.arcane-slam`]: { on: [{ at: 'attackHit', if: `atk.ent == '${GUARD}.arcane-slam'`, do: [{ op: 'push', to: 'tgt', d: 1 }] }] },
    [`${GUARD}.nullification-protocol`]: { name: 'Nullification Protocol', mods: [
      { q: 'unaffected', if: NULLED },
      // What a Power, scroll, or special item does from a trigger of its own is a Source of its own.
      { q: 'immune', v: 'all', if: NULLED }, { q: 'noForced', if: NULLED }, { q: 'reduceLoss', v: 'self.maxHp', if: NULLED },
      { q: 'condImmune', v: 'bleeding blinded burning cursed frightened immobilized poisoned prone silenced sleeping slowed stunned weakened', if: NULLED },
    ], on: [{ at: 'attached', do: [{ op: 'custom', fn: 'nullify' }] }] },
    // The Guardian is not placed at setup: the first successful Trial brings it, once (`total`).
    [`${GUARD}.awaken-protocol`]: { name: 'Awaken Protocol' },
    [`${G2}.the-trials`]: {
      name: 'The Trials',
      acts: PEDESTALS.map(([id, ab, , name]) => ({
        id, name: `Trial of ${name}`, cost: { ap: 2 }, harmful: false, interact: true,
        if: `self.contests && tally('trial-${id}', 'party') == 0`, needs: [[`tally('trial-${id}', 'party') == 0`, "Your party has the Trial Point of this Pedestal already."]],
        do: [{ op: 'check' as const, who: 'self', ab, pass: [
          { op: 'tally' as const, key: 'trial' }, { op: 'tally' as const, key: `trial-${id}` },
          { op: 'custom' as const, fn: 'centre' },
          { op: 'arrive' as const, key: 'guardian', units: [{ m: GUARD }], at: '$mid', awake: true, hostile: 'all' as const, cv: true, total: 1 },
        ] }],
      })),
    },
    [`${G2}.opening-the-gateway`]: {
      name: 'Opening the Gateway',
      acts: [{
        id: 'open', name: 'Open the Gateway', cost: { ap: 3 }, harmful: false, interact: true,
        if: "self.contests && !scen('opened') && tally('trial', 'party') >= 2 && !fn('watched', self)", needs: [["!scen('opened')", "The Gateway is open already."], ["tally('trial', 'party') >= 2", "Your party needs 2 Trial Points first."], ["!fn('watched', self)", 'The Guardian Construct is Awake within 6" of this Hero, and has LOS to them. Defeat them, or draw them away.']],
        do: [
          { op: 'custom', fn: 'openGate' },
          { op: 'object', how: 'place', at: 'sq:self', kind: 'objective', key: 'keystone', name: 'Vault Keystone', carry: true, cv: '8 * coin', pass: true, x: { primary: 1 } },
          { op: 'object', how: 'take', of: 'obj:keystone', to: 'self' },
        ],
      }],
    },
    // 12590: "Becomes Awake if combat occurs within the Courtyard."
    [`${FX}.court`]: {
      name: 'Combat in the Courtyard',
      // Combat: an attack, a harmful casting, or damage that an enemy deals, by or against somebody who stands there.
      on: [
        { at: 'attackDeclared', who: 'any', if: "tgt >= 0 && enemy(self, tgt) && !tgt.thing && (fn('inCourt', self) || fn('inCourt', tgt))", do: [{ op: 'wake', who: 'group:court' }] },
        // 11114: "resolves a harmful Power against an enemy": a Power (or a scroll) that reaches an enemy, from inside or outside, and not one that fails its Casting Check or reaches nobody. `aimed` comes once for each target of an attack too.
        { at: 'aimed', who: 'any', if: "by >= 0 && (e('kind') == 'attack' || (e('kind') == 'power' || e('kind') == 'scroll') && atk.harmful) && enemy(self, by) && !self.thing && (fn('inCourt', self) || fn('inCourt', by))", do: [{ op: 'wake', who: 'group:court' }] },
        { at: 'damaged', who: 'any', if: "by >= 0 && enemy(self, by) && !self.thing && (fn('inCourt', self) || fn('inCourt', by))", do: [{ op: 'wake', who: 'group:court' }] },
      ],
    },
  },
  numbers: {
    [`${SEN}.target-priority`]: 'Ranks.',
    [`${GUARD}.target-priority`]: 'Ranks.',
    [`${FX}.court`]: 'No number.',
  },
} satisfies ScenarioFile;
