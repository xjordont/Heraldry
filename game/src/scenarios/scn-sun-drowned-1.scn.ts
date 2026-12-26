// The Oasis Raiders (13817) and The Cinder Lord's Lost Brazier (13884), with their Monsters. Every number is a line of the manuscript.
import { OPS as FRAMES, take, type G } from '../engine/core.ts';
import type { ECtx } from '../engine/expr.ts';
import type { Ctx } from '../engine/flow.ts';
import { lineCells, nearestPlaces } from '../engine/geom.ts';
import { controls } from '../engine/object.ts';
import { sqName } from '../engine/ops.ts';
import { best, touch } from '../engine/query.ts';
import { placeAt } from '../engine/custom.ts';
import { G2, occ, view, zoneCells } from '../engine/space.ts';
import type { Frame, Side, Sq, Uid } from '../engine/types.ts';
import type { J } from './judge.ts';
import type { Goal, ScenarioFile } from './types.ts';

const S1 = 'scn.sun-drowned-1', S2 = 'scn.sun-drowned-2', CH = 'mon.raider-chieftain', GU = 'mon.flame-guardian', FX = 'fx.scn-sun-drowned-1';

/** 13855: does the sight line that is used from `a` to `b` begin in, cross, or end in a sandstorm? A Large combatant has several, and only the one that is used counts. */
function sandy(c: ECtx, a: Uid, b: Uid): number {
  const s = c.s, x = s.units[a], y = s.units[b];
  if (!x || !y || !s.zones.some((z) => z.name === 'Sandstorm')) return 0;
  const v = view(s, x, y, 999, false, c.src ?? null), from = v.ok ? v.from : x.sq, to = v.ok ? v.to : y.sq, line = [from, to, ...lineCells(s.map.w, s.map.h, from, to)];
  return s.zones.some((z) => { if (z.name !== 'Sandstorm') return false; const cs = new Set<Sq>(zoneCells(s, z)); return line.some((q) => cs.has(q)); }) ? 1 : 0;
}

/* ------------------------------------------------------------- the Oasis */

/** 13877: who controlled the Wellspring at the end of Round 7, or -1. */
const final = (j: J): number => (j.n('wellRound') >= 7 ? j.n('well') - 1 : -1);
const chests = (j: J): Goal[] => j.objs('chest').filter((o) => !o.gone).map((o) => ({ k: 'use' as const, obj: o.id, worth: j.coin / 2 }));
const leaving = (j: J, side: Side, worth: number): Goal[] => j.heroes(side).filter((h) => h.at === 'in').map((h) => ({ k: 'exit' as const, who: h.id, worth }));

/* ------------------------------------------------------------ the Brazier */

/**
 * 13940 says "any one d20 roll", and an Injuries Roll is one, though no Check (1781). The engine asks nothing there, so the question comes around its handler, before the die.
 * Others wrap the same handler to offer a reroll, and they roll first (11319, 15313). So whoever holds the token puts this question outside them when they fall (`sd2First`).
 */
/** The token of this scenario, and that of the Obsidian Prison, which says the same (14228). */
const BOON = `${FX}.boon`, BOONS = [BOON, 'fx.scn-sun-drowned-3.boon'];
type Handler = typeof FRAMES.injury;
const boonFirst = (roll: Handler): Handler => (g, f) => {
  const u = g.s.units[f.v.u as number], boon = BOONS.find((r) => !u.used[`adventure:${r}`] && u.rules.some((x) => x.r === r));
  if (f.v.boon === undefined) {
    if (f.step !== 0 || f.v.bell !== undefined || u.side === 2 || !boon) return roll(g, f);
    f.v.boon = 1;
    return g.ask(u.side, 'pick', u.id, `${u.name}, Injuries Roll: Cinder Lord's Boon`, [{ id: 'yes', label: "Spend the Cinder Lord's Boon" }, { id: 'no', label: 'No' }], { ent: boon });
  }
  if (f.v.boon !== 1) return roll(g, f);
  f.v.boon = 0;
  if ((take(f) as string[] | undefined)?.[0] !== 'yes') return roll(g, f);
  u.used[`adventure:${boon}`] = 1;
  // "Treat the roll as a natural 20": a rule that has a high d20 rolled again (14594) does not take it away, as with a Check.
  const own = g.d, top = best(g.s, 'rerollHigh', u.id, 'min');
  let left = top !== null && top <= 20 ? 2 : 1;
  g.d = (...x: Parameters<G['d']>) => (left-- > 0 ? 20 : own.apply(g, x));
  try { return roll(g, f); } finally { delete (g as { d?: unknown }).d; }
};
let outer = (FRAMES.injury = boonFirst(FRAMES.injury));

const claimed = (j: J): Side | -1 => (j.n('claimed') - 1) as Side | -1;
const found = (j: J): number => j.objs('locus').filter((o) => o.x?.found).length;

export default {
  batch: 'scn-sun-drowned-1',
  source: '13817-13947',
  scenarios: [{
    id: S1,
    rounds: 7,
    rules: [`${S1}.controlling-the-wellspring`, `${S1}.heat-haze`],
    // 13865: opposite long battlefield edges, within 6".
    deploy: { zones: ['A', 'B'], word: 'long edge' },
    // 13873: none in competitive play.
    exits: (s) => (s.opts.mode === 'pve' ? s.map.zones.x : null),
    // 13839.
    objects: () => [
      { at: 'wel', key: 'well', kind: 'marker', name: 'Wellspring', primary: true, x: { pass: true } },
      ...['c1', 'c2', 'c3'].map((at) => ({ at, kind: 'chest', name: 'Treasure Chest', rolls: { mode: 'dis' as const } })),
    ],
    // 13857.
    groups: () => [{ name: 'Raider Chieftain', awake: true, guard: 'wel', units: [{ m: CH, at: 'boss', key: 'chieftain', primary: true }] }],
    // 13861 to 13863.
    random: [{ at: 'g1', awake: true }, { at: 'g2' }, { at: 'g3' }],
    clock: 'clock.pursuit',
    judge: {
      out: 'half',
      // 13833: the Chieftain defeated, then the Wellspring held at the end of a round.
      done: (j) => j.n('done') === 1,
      // 13877. 13878 to 13880 name no winner, and Coin Value decides.
      winner: (j) => { const w = final(j); return j.slain('chieftain') && w >= 0 ? (w as Side) : null; },
      pay: (j) => {
        if (j.pve && j.n('done')) return;
        const w = final(j), k = j.killer('chieftain');
        if (j.slain('chieftain')) { if (w < 0 && k >= 0) j.pay(k as Side, 6 * j.coin, 'The killing blow on the Raider Chieftain'); }
        else if (w >= 0) j.pay(w as Side, 3 * j.coin, 'The Wellspring is held');
      },
      prize: (j, w) => { if (w >= 0 && j.slain('chieftain') && (j.pve ? j.n('done') === 1 : w === final(j))) j.pay(w as Side, 8 * j.coin, 'The Oasis is won'); },
      // 13882.
      tie: (j, side) => j.worth(side, 'cv'),
      progress: (j) => [
        { label: 'The Raider Chieftain is defeated', n: j.slain('chieftain') ? 1 : 0, of: 1 },
        ...(j.pve ? [{ label: 'The Wellspring is held after that', n: j.n('done'), of: 1 }, { label: 'Heroes extracted', n: j.out(0).length, of: j.need }]
          : j.sides().map((side) => ({ label: 'Controls the Wellspring', n: j.n('well') === side + 1 ? 1 : 0, of: 1, side }))),
        ...j.sides().map((side) => ({ label: 'Coin Value', n: j.worth(side), side })),
      ],
    },
    goals: (j, side): Goal[] => {
      const boss = j.foes('chieftain')[0], well = j.obj('well'), worth = 8 * j.coin;
      if (j.pve && j.n('done')) return leaving(j, side, worth);
      return [
        ...(boss && !j.slain('chieftain') ? [{ k: 'kill' as const, u: boss.id, worth }] : []),
        ...(well ? [{ k: 'hold' as const, obj: well.id, worth: j.slain('chieftain') ? worth : 3 * j.coin }] : []),
        ...chests(j),
      ];
    },
  }, {
    id: S2,
    rounds: 8,
    rules: [`${FX}.guardians`],
    // 13930: opposite short battlefield edges.
    deploy: { zones: ['A', 'B'], word: 'short edge' },
    // 13943: none in competitive play.
    exits: (s) => (s.opts.mode === 'pve' ? s.map.zones.x : null),
    // 13904, 13906. The 3 Loci are fixed (13896).
    objects: () => [
      ...['lc1', 'lc2', 'lc3'].map((at) => ({ at, kind: 'locus', name: 'Elemental Locus', primary: true, acts: [`${S2}.interacting-with-the-loci#act.search`] })),
      { at: 'alt', key: 'altar', kind: 'altar', name: 'Altar of Binding', acts: [`${S2}.using-the-brazier#act.bind`], x: { pass: true } },
      ...['c1', 'c2'].map((at) => ({ at, kind: 'chest', name: 'Treasure Chest', rolls: { mode: 'dis' as const } })),
    ],
    // The Altar is 2" x 2": adjacent to any of its squares is adjacent to it.
    ready: (a) => { a.s.objs.find((o) => o.key === 'altar')!.cells = [...a.s.map.marks.alt]; },
    // 13927, 13928.
    random: [{ at: 'g1' }, { at: 'g2' }],
    // The Flame Guardians come later, and keep room under the limit of six Groups.
    reserve: 1,
    clock: 'clock.pursuit',
    judge: {
      out: 'half',
      done: (j) => claimed(j) === 0,
      lost: (j) => (claimed(j) < 0 && j.obj('brazier') && (j.lostObj('brazier') || j.took('brazier') >= 0) ? 'The Lost Brazier is gone before its binding.' : null),
      // 13945.
      ends: (j) => (claimed(j) >= 0 ? "The Brazier's power has been claimed." : null),
      winner: (j) => (claimed(j) >= 0 ? (claimed(j) as Side) : null),
      // 13947.
      tie: (j, side) => j.worth(side, 'cv'),
      progress: (j) => [
        { label: 'Elemental Loci searched', n: found(j), of: 3 },
        { label: "The Brazier's power is claimed", n: claimed(j) >= 0 ? 1 : 0, of: 1 },
        ...(j.pve ? [{ label: 'Heroes extracted', n: j.out(0).length, of: j.need }] : []),
        ...j.sides().map((side) => ({ label: 'Coin Value', n: j.worth(side), side })),
      ],
    },
    goals: (j, side): Goal[] => {
      const brazier = j.obj('brazier'), b = j.bearer('brazier'), altar = j.obj('altar'), worth = 8 * j.coin;
      if (claimed(j) >= 0) return j.pve ? leaving(j, side, worth) : [];
      return [
        ...(!brazier ? j.objs('locus').filter((o) => !o.x?.found).map((o) => ({ k: 'use' as const, obj: o.id, worth: 3 * j.coin }))
          : !b ? [{ k: 'use' as const, obj: brazier.id, worth }]
            : b.side === side ? [{ k: 'use' as const, obj: altar!.id, who: b.id, worth }] : [{ k: 'deny' as const, u: b.id, worth }]),
        ...j.foes(GU).filter((u) => u.hp > 0 && u.at === 'in').map((u) => ({ k: 'kill' as const, u: u.id, worth: j.coin })),
        ...chests(j),
      ];
    },
  }],
  ops: {
    /** 13869: looked at at the end of every round. 13833: in solo play, held after the Chieftain is defeated, the objective is met. */
    sd1Well(g: G) {
      const s = g.s, side = controls(s, 'well', 2), boss = s.units.filter((u) => u.key === CH);
      s.scen.well = side + 1;
      s.scen.wellRound = s.round;
      if (s.opts.mode === 'pve' && side === 0 && boss.length && boss.every((u) => u.hp <= 0 || u.at === 'dead' || u.at === 'gone')) s.scen.done = 1;
      touch(s);
      if (side >= 0) g.emit('note', { u: -1, k: 'text', text: `${s.parties[side as Side]!.name} controls the Wellspring.` });
      return g.pop();
    },
    /** 13934: a Locus has produced its success. `n`: which success this is. */
    sd2Find(g: G, f: Frame) {
      const c = f.v.c as Ctx, s = g.s, o = s.objs[Number(c.names?.obj)];
      (o.x ??= {}).found = 1;
      const n = s.objs.filter((x) => x.kind === 'locus' && x.x?.found).length;
      if (n < 3) s.scen.homes = [...((s.scen.homes ?? []) as number[]), o.sq];
      touch(s);
      return g.pop({ names: { n } });
    },
    /** 11037: the nearest legal space to the searching Hero, whose own square is taken. Among equals the searching player chooses, as beside the Hero. */
    sd2Spot(g: G, f: Frame) {
      const s = g.s, c = f.v.c as Ctx, u = s.units[c.self];
      if (f.step === 1) return g.pop({ names: { spot: placeAt(Number((take(f) as string[])[0])) } });
      const l = nearestPlaces(G2(s), occ(s), 1, { sq: u.sq, sz: u.sz });
      if (l.length < 2 || u.side === 2) return g.pop({ names: { spot: placeAt(l[0] ?? u.sq) } });
      f.step = 1;
      return g.ask(u.side, 'square', u.id, 'Where does the Lost Brazier lie?', l.map((q) => ({ id: String(q), label: sqName(s.map.w, q), sq: q })), { ent: c.ent });
    },
    /** 13921: the Locus of the Guardian that is being placed, also of one that found no room at first. */
    sd2Home(g: G) {
      const s = g.s, [home, ...rest] = (s.scen.homes ?? []) as number[];
      s.scen.homes = rest;
      touch(s);
      return g.pop({ names: { home: home ?? -1 } });
    },
    /** 13940: "before making" the roll, so ahead of every rule that rolls and then offers a reroll. */
    sd2First(g: G) {
      if (FRAMES.injury !== outer) outer = FRAMES.injury = boonFirst(FRAMES.injury);
      return g.pop();
    },
    /** 13940. */
    sd2Claim(g: G, f: Frame) {
      const s = g.s, u = s.units[(f.v.c as Ctx).self];
      s.scen.claimed = u.side + 1;
      touch(s);
      g.emit('note', { u: u.id, k: 'text', text: `${u.name} claims the Brazier's power.` });
      return g.pop();
    },
  },
  fns: { sd1Sand: (c: ECtx, a: Uid, b: Uid) => sandy(c, a, b) },
  numbers: { [`${S2}.interacting-with-the-loci`]: '3: "The third successful search".' },
  specs: {
    // 13869.
    [`${S1}.controlling-the-wellspring`]: {
      name: 'Controlling the Wellspring',
      on: [
        { at: 'roundEnd', do: [{ op: 'custom', fn: 'sd1Well' }] },
        { at: 'actStart', who: 'any', if: "self.hero && scen('well') == self.side + 1 && nearObj(self, 'well', 2)", do: [{ op: 'heal', to: 'self', roll: '1d3' }] },
      ],
    },
    // 13871.
    [`${S1}.heat-haze`]: { name: 'Heat Haze', mods: [{ q: 'dmgDis', if: 'atk.attack && atk.ranged && dist(self, tgt) > 12' }] },
    // 13853.
    [`${CH}.desert-tactics`]: { name: 'Desert Tactics', aura: [{ r: 6, who: 'ally', mods: [{ q: 'speed', v: 1, if: 'self.monster' }] }] },
    // 13854: "Engaged" at the time of the attack step. Without an Engaged enemy the engine takes the Primary Target, then the normal priorities.
    [`${CH}.multi-attack`]: { multi: [{ if: 'self.engaged', seq: [{ nat: `${CH}.desert-scimitar` }] }, { seq: [{ nat: `${CH}.throwing-knives`, n: 2 }] }] },
    // 13855.
    [`${CH}.sandstorm-dance`]: {
      name: 'Sandstorm Dance',
      on: [{ at: 'actStart', once: 'adventure', do: [
        { op: 'zone', at: 'self', shape: { aura: 3 }, cover: true, name: 'Sandstorm', until: 'roundEnd' },
        { op: 'grant', to: 'scenario', until: 'roundEnd', rule: { name: 'Sandstorm', mods: [{ q: 'reduce', v: 1, if: "atk.ranged && fn('sd1Sand', tgt, self)" }] } },
      ] }],
    },
    // 13920.
    [`${GU}.cinder-burst`]: {
      name: 'Cinder Burst',
      on: [{ at: 'actStart', do: [{ op: 'each', of: 'nearest(enemiesUp(self, 8, los, sees(self, it)))', do: [
        { op: 'area', at: 'tgt', shape: { aura: 1 }, hits: 'any' },
        { op: 'damage', to: 'tgt + area', roll: '1d4 + apl / 2', type: 'fire', sep: false },
      ] }] }],
    },
    // 13921: the leash is given when they are placed, with their own Locus (`guardians`).
    [`${GU}.bound-to-locus`]: { name: 'Bound to Locus' },
    [`${FX}.guardians`]: {
      name: 'Flame Guardians',
      on: [{ at: 'placed', who: 'any', if: `self.key == '${GU}' && !has(self, '${FX}.tether')`, do: [
        { op: 'custom', fn: 'sd2Home' },
        { op: 'grant', to: 'self', rule: `${FX}.tether`, until: 'adventure', v: { home: "n('home')" } },
      ] }],
    },
    [`${FX}.tether`]: { name: 'Tied to a Locus', mods: [{ q: 'leash', v: 6, type: 'v:home' }] },
    // 13934.
    [`${S2}.interacting-with-the-loci`]: {
      name: 'Interacting with the Loci',
      acts: [{ id: 'search', name: 'Search the Elemental Locus', cost: { ap: 1 }, interact: true, harmful: false, if: "self.hero && self.contests && !o('found')", do: [
        { op: 'check', who: 'self', ab: 'INT', about: 'search', pass: [
          { op: 'custom', fn: 'sd2Find' },
          { op: 'arrive', if: "n('n') < 3", units: [{ m: GU }], at: 'obj', awake: true, key: 'guardian', name: 'Flame Guardians', cv: true },
          { op: 'if', if: "n('n') == 3", then: [
            { op: 'pickSquare', from: { t: 'square', range: 'melee' }, as: 'spot', title: 'Where does the Lost Brazier lie?' },
            // 11037: with every square beside the Hero taken, the nearest legal one.
            { op: 'if', if: "at($spot) < 0", then: [{ op: 'custom', fn: 'sd2Spot' }] },
            { op: 'object', how: 'place', at: '$spot', kind: 'objective', key: 'brazier', name: 'Lost Brazier', carry: true, pass: true, x: { primary: 1 } },
          ] },
        ] },
      ] }],
    },
    // 13936: a carried objective as 11023 has it.
    [`${S2}.picking-up-the-lost-brazier`]: { name: 'Picking Up the Lost Brazier' },
    // 13938 to 13941. The power is claimed once: in solo play the adventure goes on after it. "On a later activation": once in an activation.
    [`${S2}.using-the-brazier`]: {
      name: 'Using the Brazier',
      acts: [{ id: 'bind', name: 'Attempt the Attunement Ritual', cost: { ap: 3 }, limit: 'act', interact: true, harmful: false, if: "self.hero && self.contests && self.bears('brazier') && !scen('claimed')", needs: [["!scen('claimed')", "The Brazier's power is claimed already."], ["self.bears('brazier')", 'Whoever does this has to carry the Lost Brazier.']], do: [
        { op: 'check', who: 'self', ab: 'SPI',
          pass: [
            { op: 'coins', n: '8 * coin', kind: 'primary' },
            { op: 'custom', fn: 'lasting', a: { name: "Cinder Lord's Boon", kind: 'primary', boon: BOON, hero: 1 } },
            { op: 'custom', fn: 'sd2Claim' },
          ],
          fail: [{ op: 'damage', to: 'self + any(self, 2)', roll: '1d8', type: 'fire', sep: false }] },
      ] }],
    },
    [BOON]: { name: "Cinder Lord's Boon", mods: [{ q: 'checkNat', v: 20, may: "Spend the Cinder Lord's Boon", once: 'adventure' }], on: [{ at: 'zeroAfter', do: [{ op: 'custom', fn: 'sd2First' }] }] },
  },
} satisfies ScenarioFile;
