// The Mire Titan's Fen (14391) and The Blighted Heartwood (14466), with their Monsters. Every number is a line of the manuscript.
import { type G, type Handler } from '../engine/core.ts';
import type { ECtx } from '../engine/expr.ts';
import { distHalf } from '../engine/geom.ts';
import { did } from '../engine/object.ts';
import { sqOf } from '../engine/place.ts';
import { maxHp, moved, touch } from '../engine/query.ts';
import { cells, surface } from '../engine/space.ts';
import { wakeCheck } from '../engine/move.ts';
import type { Ctx } from '../engine/flow.ts';
import type { Side, Sq, State, Uid } from '../engine/types.ts';
import { arriveGroup } from './arrivals.ts';
import type { J } from './judge.ts';
import { markOf, wayOf } from './objects.ts';
import type { Goal, ScenarioFile } from './types.ts';

const S3 = 'scn.mire-3', S4 = 'scn.mire-4', TITAN = 'mon.mire-titan-mire-3', TREANT = 'mon.blighted-treant-guardian', SPROUT = 'mon.thornling-sprout-mire-4';
const FX = 'fx.scn-mire-2';
const GEODES = ['ge1', 'ge2', 'ge3'];

/* ------------------------------------------------------------- scenario 3 */

/** 14418, 14460: half of the Geodes placed after scaling, rounded up. */
const needed = (j: J): number => Math.ceil(j.s.objs.filter((o) => o.x?.geode).length / 2);
const taken = (j: J, side: Side): number => j.s.objs.filter((o) => o.x?.geode && o.x?.out && o.owner === side).length;
/** The party that has achieved its declared objective, or null. */
function achieved3(j: J): Side | null {
  const k = j.killer('titan');
  // 14460: "one of its Heroes". A Summon or a Hireling only brings the CV.
  if (k >= 0 && j.role(k as Side) === 'The Hunt' && j.s.scen.titanBy === k) return k as Side;
  return j.sides().find((x) => j.role(x) === 'The Heist' && taken(j, x) >= needed(j)) ?? null;
}

/* ------------------------------------------------------------- scenario 4 */

const heartwood = (s: State) => s.objs.find((o) => o.key === 'hw')!;
const destroyed = (j: J): boolean => !!heartwood(j.s).gone;
const steps = (j: J, side: Side): number => j.tally('syphon', side);
/** 14543: the HP that a party took from the Heartwood. */
const harmed = (j: J, side: Side): number => Object.entries(j.s.damage).reduce((n, [k, v]) => {
  const [by, to] = k.split('>').map(Number);
  return j.s.units[to]?.x?.obj === heartwood(j.s).id && j.s.units[by]?.side === side ? n + v : n;
}, 0);
const roleAt = (s: State, u: Uid): string => String((s.scen.roles as string[] | undefined)?.[s.units[u]?.side] ?? '');

const ops: Record<string, Handler> = {
  /** 14447, 14517: the waiting Group of this marker is placed at it, once. v.a: { group, mark }. */
  mire2Enter(g: G, f) {
    const s = g.s, a = f.v.a as { group: string; mark: string };
    g.drop();
    const gr = s.groups.find((x) => x.x?.[a.group]);
    if (!gr || s.scen[a.group]) return;
    s.scen[a.group] = 1;
    touch(s); moved(s);
    // R-247: placed Resting within 12" and in LOS of a Hero, it wakes at once, also when nobody has moved.
    if (arriveGroup(g, gr.n, markOf(s, a.mark))) wakeCheck(g);
  },
  /** 14460: the party whose Hero defeated the Titan. */
  mire2Slain(g: G, f) {
    const c = f.v.c as Ctx, by = c.by >= 0 ? g.s.units[c.by] : undefined;
    g.drop();
    if (by?.kind === 'hero') g.s.scen.titanBy = by.side;
  },
  /** 14505: damaging the Heartwood counts as an Interact with it for the Treant (14503). */
  mire2Struck(g: G, f) {
    const c = f.v.c as Ctx;
    g.drop();
    if (c.by >= 0 && g.s.units[c.by]?.kind === 'hero') did(g.s, 'hw', c.by);
  },
  /** 14533: the Heartwood regains 1d6 + APL/2 HP, rounded down, up to its maximum. */
  mire2Regrow(g: G) {
    const s = g.s, o = heartwood(s), body = (o.body ?? []).map((i) => s.units[i]);
    g.drop();
    if (o.gone || !body.length) return;
    const was = body[0].hp, max = maxHp(s, body[0]), now = Math.min(max, was + g.d(6, 'Heartwood regains HP') + Math.floor(s.apl / 2));
    for (const u of body) u.hp = now;
    touch(s);
    g.emit('heal', { u: body[0].id, n: now - was, was, now, max, ent: `${S4}.syphoning-the-heartwood` });
  },
};

const fns: Record<string, (c: ECtx, ...a: never[]) => number> = {
  /** 14428: "in the Fen", on any square of it. */
  mire2InFen: ((c: ECtx, u: Uid) => { const l = c.s.map.features.find((x) => x.id === 'fen')?.cells ?? []; return cells(c.s, c.s.units[u]).some((q) => l.includes(q)) ? 1 : 0; }) as never,
  mire2Muck: ((c: ECtx, q: Sq) => (c.s.map.features.some((x) => x.sem?.includes('corrupted-muck') && x.cells.includes(sqOf(q))) ? 1 : 0)) as never,
  /** 14529, 1325: they stand in the Muck, and do not fly above it. A flight enters where it lands, unless the fall that ended it has entered already, and so does a straight fall out of the air. */
  mire2Wades: ((c: ECtx, u: Uid, how: string) => {
    const s = c.s, x = s.units[u];
    if (x.z > surface(s, x)) return 0;
    if (how === 'land') return c.e?.kind === 'fly' && (c.e.trail as Sq[]).at(-1) === x.sq ? 1 : 0;
    if (how === 'drop') { const f = x.x?.force as { dir: number; k: string } | undefined; return f?.k === 'fall' && f.dir < 0 ? 1 : 0; }
    return c.e?.kind === 'fly' ? 0 : 1;
  }) as never,
  /** 1359: carried through the 6" of a marker by forced movement. */
  mire2Past: ((c: ECtx, u: Uid, mark: string) => { const s = c.s, x = s.units[u], q = markOf(s, mark); return wayOf(x, c.e).slice(1).some((sq) => distHalf(s.map.w, sq, x.sz, q, 1) <= 12) ? 1 : 0; }) as never,
  mire2Corruptor: ((c: ECtx, u: Uid) => (roleAt(c.s, u) === 'Corruptors' ? 1 : 0)) as never,
  mire2Cleansers: (c) => ((c.s.scen.roles as string[] | undefined) ?? []).indexOf('Cleansers'),
};

/** 14447, 14517: a Hero who enters, or uses Interact, within 6" of the marker. `placed`: also one whom a Monster sets down there. */
const marker = (group: string, mark: string) => (['moveStep', 'forcedEnd', 'teleported', 'placed', 'interacted'] as const).map((at) => ({
  at, who: 'any' as const, if: `self.hero && !scen('${group}') && (dist(self, at('mark:${mark}')) <= 6 || fn('mire2Past', self, '${mark}'))`,
  do: [{ op: 'custom' as const, fn: 'mire2Enter', a: { group, mark } }],
}));

export default {
  batch: 'scn-mire-2',
  source: '14391-14544',
  ops,
  fns: fns as never,
  scenarios: [{
    id: S3,
    rounds: 8,
    rules: [`${FX}.reeds`],
    // 14395: chosen in secret. 14412: solo and cooperative play uses The Hunt.
    roles: { how: 'secret', names: ['The Hunt', 'The Heist'], pve: 'The Hunt' },
    // 14450: opposite corner zones on the outer banks.
    deploy: { zones: ['A', 'B'], word: 'corner' },
    // 14412: the whole party in solo and cooperative play. 14456: otherwise whoever carries a Geode.
    exits: (s, u) => (s.opts.mode === 'pve' || u.carry.some((i) => s.objs[i].x?.geode) ? s.map.zones.x : null),
    // 14418, 14408: three Geodes, scaled by 10.6.9. The Razor Reeds marker of Group 1 stands near one of them.
    objects: (a) => [
      ...a.scaledMarks('ge').map((at) => ({ at, kind: 'objective', name: 'Glimmering Geode', carry: true, cv: '3 * coin', primary: true, x: { pass: true, geode: 1 } })),
      { at: 'g1', key: 'reeds1', kind: 'marker', name: 'Razor Reeds marker 1', x: { pass: true } },
    ],
    groups: () => [{ name: 'Mire Titan', awake: true, units: [{ m: TITAN, at: 'tit', key: 'titan', primary: true }] }],
    random: [{ at: 'g1', wait: true, x: { reeds: 1 } }, { at: 'g2' }],
    clock: 'clock.swarm',
    judge: {
      out: 'half',
      done: (j) => j.slain('titan'),
      ends: (j) => (j.slain('titan') ? 'The Mire Titan is defeated.' : j.sides().some((x) => taken(j, x) >= needed(j)) ? 'A party has escaped with enough Glimmering Geodes.' : null),
      winner: achieved3,
      tie: (j, side) => j.dealt(side, 'titan'),
      progress: (j) => [
        { label: 'The Mire Titan is defeated', n: j.slain('titan') ? 1 : 0, of: 1 },
        ...(j.pve ? [] : j.sides().map((side) => ({ label: 'Glimmering Geodes escaped with', n: taken(j, side), of: needed(j), side }))),
        ...j.sides().map((side) => ({ label: 'Coin Value', n: j.worth(side), side })),
      ],
    },
    goals: (j, side): Goal[] => {
      const titan = j.foes('titan')[0], hunt = j.role(side) === 'The Hunt', done = j.pve && j.slain('titan');
      return [
        ...(titan && !j.slain('titan') ? [{ k: 'kill' as const, u: titan.id, worth: (hunt ? 8 : 2) * j.coin }] : []),
        ...GEODES.flatMap((k): Goal[] => {
          const o = j.obj(k), b = j.bearer(k), worth = (hunt ? 3 : 6) * j.coin;
          if (!o || o.gone) return [];
          if (b?.side === side) return [{ k: 'exit', who: b.id, worth }];
          return [b ? { k: 'deny', obj: o.id, u: b.id, worth } : { k: 'carry', obj: o.id, worth }];
        }),
        ...(done ? j.heroes(side).filter((h) => h.at === 'in').map((h) => ({ k: 'exit' as const, who: h.id, worth: 8 * j.coin })) : []),
      ];
    },
  }, {
    id: S4,
    rounds: 8,
    rules: [`${FX}.grove`],
    // 14470: by 1d2. 14487: solo and cooperative play uses the Cleansers objective.
    roles: { how: 'd2', names: ['Cleansers', 'Corruptors'], pve: 'Cleansers' },
    // 14525: opposite short battlefield edges, within 6".
    deploy: { zones: ['A', 'B'], word: 'short edge' },
    // 14535: none in competitive play.
    exits: (s) => (s.opts.mode === 'pve' ? s.map.zones.x : null),
    // 14493. The tree of the map is Blocking Terrain, which nothing can stand in: while it lives, its body takes the squares instead.
    objects: () => [
      { at: 'hw', kind: 'objective', name: 'Blighted Heartwood', primary: true, hp: '20 + 10 * apl', av: '2 + apl / 3', terrain: { type: 0 }, rule: `${S4}.destroying-the-heartwood`, acts: [`${S4}.syphoning-the-heartwood#act.syphon`] },
      ...['c1', 'c2'].map((at) => ({ at, kind: 'chest', name: 'Treasure Chest', rolls: { mode: 'dis' as const } })),
      { at: 'th2', key: 'vine1', kind: 'marker', name: 'Vine marker 1', x: { pass: true } },
    ],
    // 14517: two Groups of 1d2 Thornling Sprouts each, of which one is Awake and one waits at its marker.
    groups: (a) => [
      { name: 'Blighted Treant Guardian', awake: true, guard: 'hw', units: [{ m: TREANT, at: 'trt', key: 'treant', primary: true }] },
      { name: 'Thornling Sprouts', awake: true, units: a.monsters(SPROUT, a.roll('1d2', 'Thornling Sprouts, first Group'), 'th1') },
      { name: 'Thornling Sprouts', awake: false, x: { vines: 1, wake: 1 }, units: a.monsters(SPROUT, a.roll('1d2', 'Thornling Sprouts, second Group'), 'th2') },
    ],
    // The second Group of Sprouts is not on the battlefield yet. 14517 states no state for it, and so it arrives Awake (11037).
    ready: (a) => {
      const gr = a.s.groups.find((x) => x.x?.vines)!;
      for (const i of gr.units) { a.s.units[i].at = 'reserve'; a.s.units[i].sq = -1; }
      (gr.x ??= {}).wait = true;
      moved(a.s); touch(a.s);
    },
    random: [{ at: 'g1' }],
    clock: 'clock.ritual',
    judge: {
      out: 'half',
      done: destroyed,
      ends: (j) => (destroyed(j) ? 'The Blighted Heartwood is destroyed.' : j.sides().some((x) => steps(j, x) >= 3) ? 'The Heartwood has been syphoned.' : null),
      winner: (j) => (destroyed(j) ? j.of('Cleansers')[0] ?? null : j.sides().find((x) => steps(j, x) >= 3) ?? null),
      tie: harmed,
      progress: (j) => [
        { label: 'The Heartwood is destroyed', n: destroyed(j) ? 1 : 0, of: 1 },
        ...(j.pve ? [] : j.of('Corruptors').map((side) => ({ label: 'Syphon Steps', n: steps(j, side), of: 3, side }))),
        ...j.sides().map((side) => ({ label: 'Coin Value', n: j.worth(side), side })),
      ],
    },
    goals: (j, side): Goal[] => {
      const treant = j.foes('treant')[0], hw = heartwood(j.s), clean = j.role(side) === 'Cleansers';
      return [
        ...(!hw.gone && clean && hw.body?.length ? [{ k: 'kill' as const, u: hw.body[0], worth: 8 * j.coin }] : []),
        ...(!hw.gone && !clean ? [{ k: 'use' as const, obj: hw.id, worth: 4 * j.coin }] : []),
        ...(treant && !j.slain('treant') ? [{ k: 'kill' as const, u: treant.id, worth: j.coin }] : []),
        ...j.objs('chest').filter((o) => !o.gone).map((o) => ({ k: 'use' as const, obj: o.id, worth: j.coin / 2 })),
        ...(j.pve && hw.gone ? j.heroes(side).filter((h) => h.at === 'in').map((h) => ({ k: 'exit' as const, who: h.id, worth: 8 * j.coin })) : []),
      ];
    },
  }],
  specs: {
    /* ---- scenario 3 */
    [`${FX}.reeds`]: { name: 'Razor Reeds marker', on: [...marker('reeds', 'g1'), { at: 'zeroAfter', who: 'any', if: `self.key == '${TITAN}'`, do: [{ op: 'custom', fn: 'mire2Slain' }] }] },
    // 14454: the ordinary pick-up of a carried objective, for 1 AP.
    [`${S3}.looting-geodes`]: { name: 'Looting Geodes' },
    // 14428: a Geode first, then the Fen.
    [`${TITAN}.target-priority`]: { mods: [{ q: 'priority', v: 2, if: "tgt.bears('ge1') || tgt.bears('ge2') || tgt.bears('ge3')" }, { q: 'priority', v: 1, if: "fn('mire2InFen', tgt)" }] },
    // 14439.
    [`${TITAN}.sticky-tongue`]: {
      name: 'Sticky Tongue',
      on: [{ at: 'actStart', do: [{ op: 'each', of: 'nearest(enemies(self, 4, sees(self, it)))', do: [
        { op: 'pull', to: 'tgt', d: 4 },
        { op: 'cond', to: 'tgt', c: 'immobilized', until: 'adventure' },
        { op: 'grant', to: 'tgt', if: 'tgt.immobilized', until: 'adventure', rule: `${FX}.tongue` },
      ] }] }],
    },
    [`${FX}.tongue`]: {
      name: 'Held by the Tongue',
      acts: [{ id: 'escape', name: 'Escape the Sticky Tongue', cost: { ap: 1 }, if: 'self.immobilized && self.inPlay', do: [{ op: 'check', who: 'self', ab: ['STR', 'DEX'], against: 'escape', pass: [{ op: 'uncond', to: 'self', c: 'immobilized' }] }] }],
      on: [{ at: 'condEnded', if: "cname == 'immobilized'", do: [{ op: 'revoke', to: 'self', rule: `${FX}.tongue` }] }],
    },
    // 14440: after 5.8, a surviving Hero is swallowed, without damage and without a second Injuries Roll.
    [`${TITAN}.swallow-whole`]: {
      name: 'Swallow Whole',
      on: [{ at: 'attackDamaged', if: `atk.ent == '${TITAN}.bite' && e('zero') && tgt.hero && tgt.immobilized && tgt.inPlay`, do: [{ op: 'remove', who: 'tgt', how: 'swallowed', rule: { name: 'Swallow Whole' } }] }],
    },
    // 14441.
    [`${TITAN}.shocking-bile`]: {
      name: 'Shocking Bile',
      on: [{ at: 'damaged', if: 'atk.attack && atk.melee && amount > 10 && tgt >= 0', after: true, do: [{ op: 'damage', to: 'tgt', roll: '1d8', type: 'lightning', noDodge: true }] }],
    },

    /* ---- scenario 4 */
    [`${FX}.grove`]: {
      name: 'The Blighted Grove',
      on: [
        { at: 'battleStart', once: 'adventure', do: [{ op: 'zone', at: 'map', where: "fn('mire2Muck', $sq)", rule: `${S4}.corrupted-muck`, name: 'Corrupted Muck', until: 'adventure' }] },
        ...marker('vines', 'th2'),
      ],
    },
    // 14529. 1325: a flying Move ignores the ground below, so a flier enters where they land.
    [`${S4}.corrupted-muck`]: {
      name: 'Corrupted Muck',
      mods: [{ q: 'barred', type: 'hazard', if: 'self.hero' }],
      on: ([['enters', 'step'], ['moveEnd', 'land'], ['fell', 'drop'], ['actEnd', 'end']] as const).map(([at, how]) => ({ at, who: 'any' as const, if: `self.hero && fn('mire2Wades', self, '${how}')`, do: [{ op: 'check' as const, who: 'self', ab: 'STR' as const, against: 'poisoned', fail: [{ op: 'cond' as const, to: 'self', c: 'poisoned' as const, d: 4 }] }] })),
    },
    // 14493, 14531: the Heartwood itself.
    [`${S4}.destroying-the-heartwood`]: {
      name: 'Blighted Heartwood',
      mods: [{ q: 'vulnerable', v: 'fire holy' }, { q: 'resist', v: 'necrotic poison' }],
      on: [
        { at: 'damaged', do: [{ op: 'custom', fn: 'mire2Struck' }] },
        { at: 'destroyed', do: [{ op: 'party', side: "fn('mire2Cleansers')", do: [{ op: 'coins', n: '8 * coin' }] }] },
      ],
    },
    // 14533.
    [`${S4}.syphoning-the-heartwood`]: {
      name: 'Syphoning the Heartwood',
      acts: [{
        id: 'syphon', name: 'Syphon the Heartwood', cost: { ap: 3 }, interact: true, harmful: false, if: "self.hero && self.contests && fn('mire2Corruptor', self)", needs: [["fn('mire2Corruptor', self)", "Only the Corruptors do this."]],
        do: [{ op: 'check', who: 'self', ab: 'INT', pass: [
          { op: 'tally', key: 'syphon' },
          { op: 'custom', fn: 'mire2Regrow' },
          { op: 'if', if: "tally('syphon', 'party') == 3", then: [
            { op: 'coins', n: '8 * coin' },
            { op: 'custom', fn: 'lasting', a: { name: 'Dark Favour', kind: 'primary', next: { k: 'rule', r: `${FX}.dark-favour` } } },
          ] },
        ] }],
      }],
    },
    [`${FX}.dark-favour`]: { name: 'Dark Favour', on: [{ at: 'checkRolled', once: 'party', may: 'Dark Favour: reroll the Check', if: "!e('r')", do: [{ op: 'reroll' }] }] },
    // 14503.
    [`${TREANT}.target-priority`]: { mods: [{ q: 'priority', v: 1, if: "tgt.hero && tgt.busy('hw')" }] },
    // 14505. The engine has the Recharge and the end of the activation.
    [`${TREANT}.corrupting-spores`]: { acts: [{ id: 'step', cost: {}, target: [{ t: 'area', shape: { burst: 3 }, range: 8, hits: 'enemy' }], do: [
      // The bar comes first, so that nothing that the damage brings about (an Injury that would let them rise) gives HP back.
      { op: 'grant', to: 'area', until: 'roundEnd', rule: { name: 'Corrupting Spores', mods: [{ q: 'noHeal' }] } },
      { op: 'damage', to: 'area', roll: '1d6 + apl', type: 'poison' },
    ] }] },
    // 14508.
    [`${TREANT}.blighted-slam`]: { on: [{ at: 'attackDamaged', if: `atk.ent == '${TREANT}.blighted-slam'`, do: [{ op: 'check', who: 'tgt', ab: 'STR', against: 'weakened', fail: [{ op: 'cond', to: 'tgt', c: 'weakened' }] }] }] },
    // 14515: living combatants, so also its own Sprouts; "your" own Aura does not affect you (461).
    [`${TREANT}.aura-of-blight`]: { name: 'Aura of Blight', aura: [{ r: 2, who: 'other', area: true, on: [{ at: 'actEnd', if: 'it.living', do: [{ op: 'damage', to: 'it', roll: '1d4', type: 'necrotic', noDodge: true }] }] }] },
  },
  numbers: { [`${TITAN}.target-priority`]: 'A rank.' },
} satisfies ScenarioFile;
