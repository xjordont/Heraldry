// The Bandit's Toll (12159) and The Spider's Silk Route (12236), with the Toll Captain (12193) and the Broodmother Spider (12260).
import { take, type Handler } from '../engine/core.ts';
import { distHalf, canPlace, nearestPlaces } from '../engine/geom.ts';
import { placeAt, sqOf } from '../engine/place.ts';
import { did } from '../engine/object.ts';
import { mods, sum } from '../engine/query.ts';
import { stand } from '../engine/setup.ts';
import { G2, adj, cells, occ, on } from '../engine/space.ts';
import type { Ctx } from '../engine/flow.ts';
import type { ECtx } from '../engine/expr.ts';
import type { Choice, State, Sq, Uid, Unit } from '../engine/types.ts';
import { leaderOf, party } from '../engine/battle.ts';
import { choose, foes, primaryOf, settle } from '../monsters/target.ts';
import type { Goal, ScenarioFile } from './types.ts';

const S3 = 'scn.greenmark-3', S4 = 'scn.greenmark-4', CAP = 'mon.toll-captain', BROOD = 'mon.broodmother-spider';
const FX3 = 'fx.scn-greenmark-2', LOOT = `${S3}.looting-wagons`, WEB = `${FX3}.web`, WEBBED = `${FX3}.webbed`;

/* ------------------------------------------------------------- the Toll Captain */

const within1 = (s: State, o: number, u: Unit): boolean => !s.objs[o].gone && distHalf(s.map.w, u.sq, u.sz, s.objs[o].sq, 1) <= 3;
const quarter = (u: Unit): boolean => u.hp > 0 && u.hp * 4 <= u.hpMax;
/** The Wagon that the Captain holds now, or -1. The end conditions are looked at every time. */
function held(s: State, cap: Unit | undefined): number {
  const o = s.scen.hostage as number | undefined;
  return o !== undefined && cap && on(cap) && quarter(cap) && within1(s, o, cap) ? o : -1;
}
const captain = (s: State): Unit | undefined => s.units.find((u) => u.key === CAP);
const parried = (s: State): { sid: number; total: number; fumble: boolean; die: number[] } | undefined => s.scen.parry as never;
/** The roll of damage that stands against this combatant now, before mitigation (5.5.3). */
function incoming(s: State, u: Uid, sid: number): number {
  for (let i = s.stack.length - 1; i >= 0; i--) { const f = s.stack[i]; if (f.op === 'dmg' && f.v.u === u && f.v.sid === sid) return Number(f.v.incoming); }
  return Infinity;
}
const ssrc = (c: Ctx | ECtx): number => (typeof c.src === 'number' ? c.src : (c.src as { id: number } | null)?.id ?? -1);

/** 12223: the middle square of each edge, and how far the Captain is from it. */
function edges(s: State, u: Unit): { id: string; label: string; sq: Sq; d: number }[] {
  const { w, h } = s.map, x = u.sq % w, y = (u.sq / w) | 0, n = Math.max(1, u.sz);
  return [
    { id: 'n', label: 'North edge', sq: w >> 1, d: y }, { id: 'e', label: 'East edge', sq: (h >> 1) * w + w - 1, d: w - x - n },
    { id: 's', label: 'South edge', sq: (h - 1) * w + (w >> 1), d: h - y - n }, { id: 'w', label: 'West edge', sq: (h >> 1) * w, d: x },
  ];
}

/* ------------------------------------------------------------- the Webbed Sections */

/** Cut free of a web (12289). */
const CUT = [{ op: 'uncond' as const, to: 'tgt', c: 'immobilized' as const }, { op: 'place' as const, who: 'tgt', where: "fn('gm4Out', $sq, tgt)" }];
const webCells = (s: State, id: string): Sq[] => s.map.features.find((f) => f.id === id)?.cells ?? [];
const footprintOf = (s: State, u: Unit, q: Sq): Sq[] => { const n = Math.max(1, u.sz), w = s.map.w; return Array.from({ length: n * n }, (_, i) => q + (i % n) + ((i / n) | 0) * w); };

const ops: Record<string, Handler> = {
    /** 12205, D-869: whom the commanded Bandit would choose as its Primary Target, a tie being rolled; with nobody in sight, the nearest enemy who can fight. */
    gm3Aim(g, f) {
      const s = g.s, u = s.units[(f.v.c as Ctx).tgt], l = primaryOf(s, u).tied;
      return g.pop({ names: { aim: settle(g, l.length ? l : choose(s, u, foes(s, u)).tied, 'Command Raiders: the Primary Target of the Bandit') } });
    },
  /** 12206: 1d8 + APL/2, with the dice of a Parry: a die at its maximum explodes, and a natural 1 is a Critical Failure. */
  gm3Parry(g, f) {
    const c = f.v.c as Ctx, s = g.s;
    g.drop();
    // As the core Parry: nothing that "cannot be Parried" is.
    const at = { src: g.srcOpt(ssrc(c)), tgt: c.self, by: c.self };
    if (c.it >= 0 && mods(s, 'barRx', c.it, at).some((m) => String(m.m.raw ?? 'all').split(' ').some((k) => k === 'all' || k === 'parry'))) { delete s.scen.parry; return; }
    const die = [g.d(8, 'Parry (Scimitar)')];
    const fumble = die[0] === 1;
    for (let k = 0; die[die.length - 1] === 8 && k < 60; k++) die.push(g.d(8, 'Parry (Scimitar)'));
    const foe = c.it >= 0 ? sum(s, 'custom', c.it, { src: g.srcOpt(ssrc(c)), tgt: c.self, e: { k: 'parryFoe' } }) : 0;
    s.scen.parry = { sid: ssrc(c), total: die.reduce((a, b) => a + b, 0) + Math.floor(s.apl / 2) + foe, fumble, die } as never;
  },
  /** The Parry against the whole roll: said once, and remembered by the attack. */
  gm3Judge(g, f) {
    const c = f.v.c as Ctx, s = g.s, p = parried(s), sid = ssrc(c);
    g.drop();
    if (!p || p.sid !== sid) return;
    const need = incoming(s, c.self, sid), ok = !p.fumble && p.total >= need, src = g.srcOpt(sid);
    g.emit('parry', { u: c.self, by: c.by, src: sid, dice: p.die.map((r) => ({ d: 8, r, type: 'slashing', k: 'base', kept: true })), mod: p.total - p.die.reduce((a, b) => a + b, 0), total: p.total, need, ok, fumble: p.fumble, riposte: false, name: 'Scimitar' });
    if (ok && src) (((src.v ??= {}).parriedBy ??= [] as never) as unknown as number[]).push(c.self);
  },
  /** 12207: taken when all three hold, and let go when the Captain is more than 1" away or above 25%. */
  gm3Hostage(g, f) {
    const c = f.v.c as Ctx, s = g.s, u = s.units[c.self];
    g.drop();
    if (!u) return;
    if (s.scen.hostage !== undefined) {
      if (held(s, u) >= 0) return;
      delete s.scen.hostage;
      g.emit('note', { k: 'text', text: `${u.name} lets the Stolen Wagon go.` });
    }
    if (!on(u) || !quarter(u)) return;
    if (!s.units.some((h) => h.kind === 'hero' && on(h) && h.hp > 0 && adj(s, h, u))) return;
    const w = s.objs.find((o) => !o.gone && o.x?.wagon && within1(s, o.id, u));
    if (!w) return;
    s.scen.hostage = w.id;
    g.emit('note', { k: 'text', text: `${u.name} takes the ${w.name} hostage.` });
  },
  /** 12223: the edge closest to the Captain, chosen by the party that lost the Setup Roll-off among equals. */
  gm3Edge(g, f) {
    const s = g.s, u = captain(s);
    if (f.step === 1) { const id = (take(f) as string[])[0]; s.scen.reinforceEdge = id; return g.pop({ names: { mid: placeAt(edges(s, u!).find((e) => e.id === id)!.sq), go: 1 } }); }
    if (!u || !on(u) || u.hp * 2 <= u.hpMax) return g.pop({ names: { go: 0 } });
    const l = edges(s, u), least = Math.min(...l.map((e) => e.d)), tied = l.filter((e) => e.d === least);
    const loser = (1 - Number(s.scen.winner ?? 0)) as 0 | 1;
    f.step = 1;
    const p = party(s, loser);
    // The Leader speaks for the party, and without one on the battlefield the first of its Heroes who is there.
    if (tied.length > 1 && p) return g.ask(loser, 'pick', leaderOf(s, loser)?.id ?? p.heroes.find((i) => on(s.units[i])) ?? p.heroes[0], 'By which edge do the Bandits come?', tied.map((e): Choice => ({ id: e.id, label: e.label, sq: e.sq })), { ent: `${S3}.bandit-reinforcements` });
    f.v.$ = [tied[tied.length > 1 ? g.rd(tied.length, 'edge of the Bandits', tied.map((e) => e.label)) : 0].id];
  },
  /** 12268: who has attacked an accompanying Giant Tarantula in their latest activation. */
  gm4Foe(g, f) {
    const c = f.v.c as Ctx, s = g.s;
    g.drop();
    const src = g.srcOpt(ssrc(c));
    if (src?.tg.some((i) => String(s.units[i]?.x?.key ?? '').startsWith('escort'))) did(s, 'escort', c.self);
  },
  /** 12299: who is inside the section when it takes fire. */
  gm4Inside(g, f) {
    const c = f.v.c as Ctx, s = g.s, zone = s.zones.find((z) => z.id === c.names?.zone);
    if (!zone) return g.pop({ names: { inside: [] } });
    g.emit('note', { k: 'text', text: 'The webs catch fire and are cleared.' });
    // A section of the map is razed as well, so that its marker is gone from the board and it burns no more.
    const printed = s.map.features.some((f) => f.sem?.includes('web') && zone.cells.every((q) => f.cells.includes(q)));
    return g.pop({ names: { inside: s.units.filter((u) => on(u) && !u.still && cells(s, u).some((q) => zone.cells.includes(q))).map((u) => u.id), marker: placeAt(zone.cells[0]), printed: printed ? 1 : 0 } });
  },
};

const fns: Record<string, (c: ECtx, ...a: never[]) => number> = {
  gm3Fumbled: (c) => (parried(c.s)?.fumble ? 1 : 0),
  gm3Beats: ((c: ECtx) => { const p = parried(c.s), sid = ssrc(c); return p && p.sid === sid && !p.fumble && p.total >= incoming(c.s, c.self, sid) ? 1 : 0; }),
  gm3Holding: (c) => (held(c.s, c.s.units[c.self]) >= 0 ? 1 : 0),
  /** Is the Wagon in use guarded by Take Hostage? */
  gm3Guarded: (c) => { const u = captain(c.s); return u && held(c.s, u) === c.names?.obj ? 1 : 0; },
  gm4Has: ((c: ECtx, id: string) => (webCells(c.s, id).length ? 1 : 0)) as never,
  gm4In: ((c: ECtx, q: Sq, id: string) => (webCells(c.s, id).includes(sqOf(q)) ? 1 : 0)) as never,
  /** A square on which this combatant would stand outside every Webbed Section that they are in now. */
  gm4Out: ((c: ECtx, q: Sq, who: Uid) => {
    const s = c.s, u = s.units[who], now = footprintOf(s, u, u.sq), there = footprintOf(s, u, sqOf(q));
    return s.zones.some((z) => z.name === 'Webbed Section' && z.cells.some((x) => now.includes(x)) && z.cells.some((x) => there.includes(x))) ? 0 : 1;
  }) as never,
};

/* ------------------------------------------------------------------ the file */

const wagonsNeeded = (s: State): number => Math.ceil(Number(s.scen.wagons ?? 3) / 2);
const bundlesNeeded = (s: State): number => Math.ceil(Number(s.scen.bundles ?? 3) / 2);

export default {
  batch: 'scn-greenmark-2',
  source: '12261-12408',
  ops,
  fns: fns as never,
  scenarios: [{
    id: S3,
    rounds: 8,
    rules: [`${S3}.bandit-reinforcements`],
    // 12217: opposite short edges, within 6", "with at least two Heroes, or their only Hero, starting on the Trail".
    deploy: {
      zones: ['A', 'B'], word: 'short edge',
      slot: (s, side, k) => (k < 2 ? (s.map.zones[String((s.scen.zone as string[])[side])] ?? []).filter((q) => s.map.features.find((f) => f.id === 'trail')!.cells.includes(q)) : null),
    },
    // 12227: none in competitive play.
    exits: (s) => (s.opts.mode === 'pve' ? s.map.zones.x : null),
    objects: (a) => {
      const n = a.scaled(3), marks = n === 1 ? ['w2'] : n === 2 ? ['w2', a.rd(['w1', 'w3'], 'Stolen Wagon', (m) => `Wagon ${m.slice(1)}`)] : ['w1', 'w2', 'w3'];
      a.s.scen.wagons = marks.length;
      return [
        ...marks.map((at) => ({ at, kind: 'chest', name: 'Stolen Wagon', primary: true, rolls: { n: 1 }, acts: [`${LOOT}#act.loot`], x: { wagon: 1 } })),
        // 12221: each 1" section of the Barricade has its own HP and AV.
        ...a.s.map.features.find((f) => f.id === 'bar')!.cells.map((at, i) => ({ at, key: `barricade${i + 1}`, kind: 'barricade', name: 'Makeshift Barricade', hp: 15, av: 2, rule: `${S3}.the-barricade`, x: { pass: true } })),
      ];
    },
    groups: () => [{ name: 'Toll Captain', awake: true, guard: 'w2', units: [{ m: CAP, at: 'cap', key: 'captain', primary: true }] }],
    // 12213-12215.
    random: [
      { at: 'g1', fixed: (s) => [{ mon: 'mon.bandit', n: Math.ceil(s.apl / 2) }] },
      { at: 'g2', fixed: (s) => [{ mon: 'mon.bandit', n: Math.ceil(s.apl / 2) }] },
      { at: 'g3' },
    ],
    reserve: 1,
    clock: 'clock.pursuit',
    judge: {
      out: 'half',
      done: (j) => j.slain('captain') && j.tally('wagons') >= wagonsNeeded(j.s),
      ends: (j) => (j.slain('captain') && j.tally('wagons') >= wagonsNeeded(j.s) ? 'The Toll Captain is defeated, and enough Stolen Wagons are looted.' : null),
      // 12232: the Trade Route bonus, before the winner is determined.
      pay: (j) => { for (const x of j.sides()) if (j.killer('captain') === x && j.tally('wagons', x) >= wagonsNeeded(j.s)) j.pay(x, 3 * j.coin, 'Trade Route bonus'); },
      met: (j) => j.slain('captain'),
      tie: (j, side) => (j.killer('captain') === side ? 1 : 0),
      progress: (j) => [
        { label: 'The Toll Captain is defeated', n: j.slain('captain') ? 1 : 0, of: 1 },
        { label: 'Stolen Wagons looted', n: j.tally('wagons'), of: wagonsNeeded(j.s) },
        ...j.sides().map((side) => ({ label: 'Coin Value', n: j.worth(side), side })),
      ],
    },
    goals: (j) => {
      const cap = j.foes('captain')[0];
      return [
        ...(cap && !j.slain('captain') ? [{ k: 'kill' as const, u: cap.id, worth: 3 * j.coin }] : []),
        ...j.objs('chest').filter((o) => !o.gone).map((o) => ({ k: 'use' as const, obj: o.id, worth: o.x?.wagon ? 2 * j.coin : j.coin / 2 })),
      ];
    },
  }, {
    id: S4,
    rounds: 8,
    rules: [`${S4}.webbed-sections-movement-penalty`],
    deploy: { zones: ['A', 'B'], word: 'short edge' },
    // 12301: carriers leave by any edge; 12303 lets "all surviving Heroes" of a party escape, so anybody may.
    exits: (s) => s.map.zones.x,
    objects: (a) => {
      const n = a.scaled(3);
      a.s.scen.bundles = n;
      return [
        ...['b1', 'b2', 'b3'].slice(0, n).map((at) => ({ at, kind: 'silk', name: 'Spider Silk Bundle', primary: true, acts: [`${S4}.harvesting-silk#act.harvest`] })),
        ...['c1', 'c2'].map((at) => ({ at, kind: 'chest', name: 'Treasure Chest', rolls: { mode: 'dis' as const } })),
      ];
    },
    groups: (a) => {
      // 12279: with one Bundle, the Webbed Section farthest from the central one.
      let rest: (string | Sq)[] = ['t3', 't4'];
      if (Number(a.s.scen.bundles) < 2) {
        const w = a.s.map.w, mid = a.mark('b1'), gap = (l: readonly Sq[]): number => Math.min(...l.map((q) => distHalf(w, q, 1, mid, 1)));
        const far = a.s.map.features.filter((f) => f.sem?.includes('web')).map((f) => f.cells).sort((x, y) => gap(y) - gap(x))[0];
        a.s.scen.restAt = far.slice(0, 2);
        rest = far.slice(0, 2);
      }
      return [
        { name: 'Broodmother Spider', awake: true, units: [{ m: BROOD, at: 'boss', key: 'brood', primary: true }, { m: 'mon.giant-tarantula', at: 't1', key: 'escort1' }, { m: 'mon.giant-tarantula', at: 't2', key: 'escort2' }] },
        { name: 'Resting Giant Tarantulas', awake: false, units: rest.map((at) => ({ m: 'mon.giant-tarantula', at })) },
      ];
    },
    // 12279: "within 2" of the Broodmother" and "in a Webbed Section": the usual spreading of a Group would break both.
    ready: (a) => {
      const s = a.s, far = Number(s.scen.bundles) < 2, at = far ? s.scen.restAt as Sq[] : [a.mark('t3'), a.mark('t4')];
      for (const [list, want] of [[s.units.filter((u) => String(u.x?.key ?? '').startsWith('escort')), [a.mark('t1'), a.mark('t2')]], [s.groups.find((g) => g.name === 'Resting Giant Tarantulas')!.units.map((i) => s.units[i]), at]] as const) {
        list.forEach((u, i) => { u.sq = -1; u.at = 'reserve'; stand(s, u, nearestPlaces(G2(s), occ(s), u.sz, { sq: want[i], sz: 1 })[0]); });
      }
    },
    random: [{ at: 'g1' }],
    clock: 'clock.swarm',
    judge: {
      out: 'half',
      done: (j) => j.objs('silk').filter((o) => o.x?.out).length >= bundlesNeeded(j.s),
      lost: (j) => (j.objs('silk').filter((o) => !o.gone || o.x?.out).length < bundlesNeeded(j.s) ? 'Too few Spider Silk Bundles are left.' : null),
      // 12303.
      ends: (j) => (j.objs('silk').every((o) => o.gone) ? 'Every Silk Bundle has been escaped with or ruined.' : j.anyFled() ? 'Every surviving Hero of a party has escaped.' : null),
      total: (j, side) => j.extracted('silk', side).reduce((n, o) => n + (o.cv ?? 0), 0),
      met: (j, side) => j.extracted('silk', side).length > 0,
      tie: (j, side) => j.worth(side),
      pay: (j) => { const w = j.killer('brood'); if (w >= 0) j.pay(w as 0 | 1, 2 * j.coin, 'Killing blow to the Broodmother'); },
      progress: (j) => [
        ...(j.pve ? [{ label: 'Silk Bundles extracted', n: j.extracted('silk', 0).length, of: bundlesNeeded(j.s) }] : j.sides().map((side) => ({ label: 'Silk Bundles extracted', n: j.extracted('silk', side).length, side }))),
        ...j.sides().map((side) => ({ label: 'Coin Value', n: j.worth(side), side })),
      ],
    },
    goals: (j, side): Goal[] => {
      const boss = j.foes('brood')[0];
      return [
        ...j.objs('silk').filter((o) => !o.gone).flatMap((o): Goal[] => {
          const b = j.bearer(o.key);
          if (b) return [b.side === side ? { k: 'exit', who: b.id, worth: o.cv ?? 0 } : { k: 'deny' as const, obj: o.id, u: b.id, worth: o.cv ?? 0 }];
          return [o.x?.carry ? { k: 'carry' as const, obj: o.id, worth: o.cv ?? 0 } : { k: 'use' as const, obj: o.id, worth: 3 * j.coin }];
        }),
        ...(boss && !j.slain('brood') ? [{ k: 'kill' as const, u: boss.id, worth: j.coin }] : []),
        ...j.objs('chest').filter((o) => !o.gone).map((o) => ({ k: 'use' as const, obj: o.id, worth: j.coin / 2 })),
      ];
    },
  }],
  specs: {
    /* ---- scenario 3 */
    // 12221: a section at 0 HP is gone, and the ground is open.
    [`${S3}.the-barricade`]: { name: 'Makeshift Barricade', on: [{ at: 'destroyed', do: [{ op: 'terrain', at: 'obj', type: 0, h: 0, clear: 'all' }] }] },
    [`${S3}.bandit-reinforcements`]: {
      name: 'Bandit Reinforcements',
      on: [{ at: 'roundEnd', if: 'round == 3', once: 'adventure', do: [
        { op: 'custom', fn: 'gm3Edge' },
        { op: 'arrive', if: "n('go')", key: 'toll-bandits', units: [{ m: 'mon.bandit', n: '(apl + 1) / 2' }], at: '$mid', awake: true, rim: true },
      ] }],
    },
    [`${S3}.looting-wagons`]: { name: 'Looting Wagons', acts: [{ id: 'loot', name: 'Loot', cost: { ap: 1 }, interact: true, harmful: false, if: "self.hero && self.contests && !fn('gm3Guarded')", needs: [["!fn('gm3Guarded')", "The Toll Captain holds this Wagon hostage."]], do: [{ op: 'tally', key: 'wagons' }, { op: 'custom', fn: 'open' }] }] },
    [`${CAP}.command-raiders`]: {
      name: 'Command Raiders',
      on: [{ at: 'actStart', do: [
        { op: 'pickUnits', from: { t: 'unit', who: 'ally', range: 6, los: false, unseen: true, if: "tgt.key == 'mon.bandit'" }, as: 'raider', title: 'Which Bandit is commanded?', random: true },
        { op: 'each', of: '$raider', do: [
          // D-869: toward the Bandit's own Primary Target.
          { op: 'custom', fn: 'gm3Aim' },
          { op: 'shift', who: 'tgt', d: 1, toward: '$aim', if: "!tgt.engaged && n('aim') >= 0" },
          { op: 'attack', who: 'tgt', at: 'choose', mods: [{ q: 'dmgDis' }] },
        ] },
      ] }],
    },
    [`${CAP}.parry`]: {
      name: 'Parry',
      on: [
        { at: 'attackRolled', who: 'any', if: 'atk.attack && atk.melee && atk.at(self) && !self.prone', do: [
          { op: 'custom', fn: 'gm3Parry' },
          { op: 'grant', to: 'it', if: "fn('gm3Fumbled')", until: 'source', rule: { name: 'Failed Parry', mods: [{ q: 'ignoreAv', if: `tgt.key == '${CAP}'` }] } },
        ] },
        { at: 'incoming', if: 'atk.attack && atk.melee && !self.prone', do: [{ op: 'custom', fn: 'gm3Judge' }, { op: 'mitigate', n: 'all', if: "fn('gm3Beats')" }] },
      ],
    },
    [`${CAP}.take-hostage`]: {
      name: 'Take Hostage',
      mods: [{ q: 'av', v: 1, if: "fn('gm3Holding')" }],
      on: [
        ...(['damaged', 'lostHp', 'moveStep'] as const).map((at) => ({ at, do: [{ op: 'custom' as const, fn: 'gm3Hostage' }] })),
        // However a Hero comes to be Engaged: on foot, by a teleport, or by coming back above 0 HP.
        ...(['moveEnd', 'forcedEnd', 'teleported', 'healed'] as const).map((at) => ({ at, who: 'any' as const, do: [{ op: 'custom' as const, fn: 'gm3Hostage' }] })),
      ],
    },

    /* ---- scenario 4 */
    // The sections of the map become zones; a section made by the Web Barrage is one more of them.
    [`${S4}.webbed-sections-movement-penalty`]: {
      name: 'Webbed Sections',
      on: [
        { at: 'battleStart', once: 'adventure', do: ['w1', 'w2', 'w3', 'w4', 'w5', 'w6', 'w7'].map((w) => ({ op: 'zone' as const, at: 'map' as const, where: `fn('gm4In', $sq, '${w}')`, if: `fn('gm4Has', '${w}')`, rule: WEB, name: 'Webbed Section', until: 'adventure' as const })) },
        { at: 'attackDeclared', who: 'any', if: 'self.hero', do: [{ op: 'custom', fn: 'gm4Foe' }] },
      ],
    },
    [WEB]: {
      name: 'Webbed Section',
      mods: [{ q: 'barred', type: 'hazard', if: `self.key != '${BROOD}'` }],
      on: [
        // R-327: whoever is in the air passes above.
        ...(['enters', 'moveEnd', 'fell', 'actEnd'] as const).map((at) => ({ at, who: 'any' as const, if: `self.key != '${BROOD}' && fn('treads', self, '${at}')`, do: [{ op: 'check' as const, who: 'self', ab: 'DEX' as const, terrain: true, against: 'immobilized', fail: [{ op: 'cond' as const, to: 'self', c: 'immobilized' as const }, { op: 'grant' as const, to: 'self', until: 'adventure' as const, rule: WEBBED, if: 'self.immobilized' }] }] })),
        // 12299: fire damage to somebody in it, or an area of fire over it.
        ...([['damaged', "in(e('types'), 'fire')"], ['resolved', "atk.area && (atk.type == 'fire' || atk.hasType('fire'))"]] as const).map(([at, when]) => ({ at, who: 'any' as const, within: 0, if: when, do: [{ op: 'custom' as const, fn: 'gm4Inside' }, { op: 'endZone' as const }, { op: 'if' as const, if: "n('printed')", then: [{ op: 'terrain' as const, at: '$marker', whole: true, clear: 'all' as const, add: ['difficult' as const, 'climbable' as const, 'natural' as const] }] }, { op: 'damage' as const, to: '$inside', roll: '1d4', type: 'fire' as const, noDodge: true }] })),
      ],
    },
    [WEBBED]: {
      name: 'Webbed',
      acts: [{
        id: 'free', name: 'Cut free', cost: { ap: 1 }, for: 'any', interact: true, harmful: false, if: 'tgt.immobilized && (same(self, tgt) || ally(self, tgt))',
        // An Interact Check (12289), so that what helps those helps here (2181, 2651). A Monster makes none, and passes what ground of the scenario requires (529, R-333).
        do: [{ op: 'check', who: 'self', if: '!self.monster', ab: ['STR', 'DEX'], pass: CUT }, ...CUT.map((o) => ({ ...o, if: 'self.monster' }))],
      }],
      on: [{ at: 'condEnded', if: "cname == 'immobilized'", do: [{ op: 'revoke', to: 'self', rule: WEBBED }] }],
    },
    [`${S4}.harvesting-silk`]: {
      name: 'Harvesting Silk',
      acts: [{
        id: 'harvest', name: 'Harvest silk', cost: { ap: 2 }, interact: true, harmful: false, if: 'self.hero && self.contests && self.mayCarry',
        do: [{ op: 'check', who: 'self', ab: 'INT',
          pass: [{ op: 'object', how: 'set', of: 'obj', carry: true, cv: '3 * coin' }, { op: 'object', how: 'take', of: 'obj', to: 'self' }],
          fail: [{ op: 'if', if: "e('nat') != 1", then: [{ op: 'object', how: 'set', of: 'obj', carry: true, cv: '2 * coin', x: { damaged: 1 } }, { op: 'object', how: 'take', of: 'obj', to: 'self' }] }],
          fumble: [{ op: 'object', how: 'remove', of: 'obj' }] }],
      }],
    },
    [`${BROOD}.target-priority`]: { mods: [{ q: 'priority', v: 1, if: "tgt.hero && (tgt.busy('silk') || tgt.busy('escort'))" }] },
    [`${BROOD}.potent-poison`]: { name: 'Potent Poison', on: [{ at: 'attackDamaged', if: `atk.ent == '${BROOD}.venomous-fangs'`, do: [{ op: 'check', who: 'tgt', ab: 'STR', against: 'poisoned', fail: [{ op: 'cond', to: 'tgt', c: 'poisoned', d: 6 }] }] }] },
    [`${BROOD}.web-barrage`]: {
      name: 'Web Barrage',
      on: [{ at: 'actStart', if: 'self.primary >= 0', do: [{ op: 'each', of: 'self.primary', do: [{ op: 'if', if: 'dist(self, tgt) <= 8 && !tgt.immobilized', then: [
        { op: 'area', at: 'sq:tgt', shape: { aura: 2 } },
        // R-239: no Check now. Web Walker: not her.
        { op: 'cond', to: 'area', c: 'immobilized', if: '!same(tgt, self)' },
        { op: 'grant', to: 'area', if: '!same(tgt, self) && tgt.immobilized', until: 'adventure', rule: WEBBED },
        // The cause lets the Broodmother (Web Walker) pay nothing for the web itself; other difficult ground under it still counts.
        { op: 'zone', at: 'area', name: 'Webbed Section', rule: WEB, until: 'adventure', terrain: { tags: ['difficult', 'flammable'], cause: 'web' } },
      ] }] }] }],
    },
    [`${BROOD}.web-walker`]: { name: 'Web Walker', mods: [{ q: 'ignoreTerrain', v: 'web' }] },
  },
  numbers: {
    [WEB]: '1d4 and the DEX Check stand in Flammable Webs (12299) and the Movement Penalty (12289); 0 is "over its squares".',
    [`${S3}.bandit-reinforcements`]: '3: the end of Round 3 (12223). (apl + 1) / 2 is APL/2, rounded up.',
    [`${S3}.the-barricade`]: '0: open ground.',
    [`${BROOD}.target-priority`]: 'A rank.',
  },
} satisfies ScenarioFile;
