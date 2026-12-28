// The Reliquary of Edrava Salttide (14245) and The Lizardfolk's Stolen Offerings (14316), with their Monsters. Every number is a line of the manuscript.
import { take, type G } from '../engine/core.ts';
import type { ECtx } from '../engine/expr.ts';
import type { Ctx } from '../engine/flow.ts';
import { moved, touch } from '../engine/query.ts';
import { canPlace, distHalf } from '../engine/geom.ts';
import { stand } from '../engine/setup.ts';
import { on, G2, occ } from '../engine/space.ts';
import { TAG, type Frame, type Op, type Side, type Sq, type State, type Uid } from '../engine/types.ts';
import type { J } from './judge.ts';
import { removeObj } from './objects.ts';
import type { Goal, ScenarioFile } from './types.ts';
import { onHit } from '../../data/effects/universal-2.ts';

const M1 = 'scn.mire-1', M2 = 'scn.mire-2', SHADE = 'mon.salttides-shade', LEECH = 'mon.giant-leech-swarm', SHAMAN = 'mon.lizardfolk-scale-shaman', FX = 'fx.scn-mire-1';
const CLAIM = `${M1}.claiming-the-reliquary`, LOOT = `${M2}.looting-an-offering-pile`, AGENTS = "Priests' Agents";

/** The squares that a combatant covers. */
const footprint = (s: State, u: Uid): Sq[] => { const x = s.units[u], n = Math.max(1, x.sz); return Array.from({ length: n * n }, (_, i) => x.sq + (i % n) + ((i / n) | 0) * s.map.w); };
/** 14300: the stretch of water outside the Sanctum in which Group 2 patrols: everything that is joined to the water at its mark. */
function pool(s: State, start: Sq): Sq[] {
  const g = G2(s), w = g.w, wet = (q: Sq): boolean => !!(g.tags[q] & (TAG.shallow | TAG.deep)) && !(g.tags[q] & TAG.indoors);
  const near = (q: Sq): Sq[] => { const x = q % w, y = (q / w) | 0, out: Sq[] = []; for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) if ((a || b) && x + a >= 0 && x + a < w && y + b >= 0 && y + b < g.h) out.push(q + b * w + a); return out; };
  const first = [start, ...near(start)].find(wet);
  if (first === undefined) return [];
  const seen = new Set<Sq>([first]);
  for (const q of seen) for (const n of near(q)) if (wet(n)) seen.add(n);
  return [...seen];
}

/** 14345, 14386: what a party has escaped with from the Offering Piles. */
const fromPiles = (s: State, side: Side): number => (s.parties[side]?.coins ?? []).reduce((n: number, c: any) => n + (c.ent === LOOT || c.why === 'Sunstone Amulet' ? c.n + (c.worth ?? 0) : 0), 0);
interface Looted { loot: number; sun: number }
const looted = (s: State): Record<string, Looted> => (s.scen.looted ?? {}) as unknown as Record<string, Looted>;
/** Piles whose whole contents this party has taken off the battlefield. */
const brought = (j: J, side: Side): number => Object.values(looted(j.s)).filter((p) => {
  const o = p.loot < 0 ? null : j.s.objs[p.loot];
  return (!o || (!!o.x?.out && o.owner === side)) && (!p.sun || j.took('amulet') === side);
}).length;
const piles = (j: J): number => j.objs('pile').length;
/** 14337: at least half of the Piles placed after scaling, rounded up. */
const needed = (j: J): number => Math.ceil(piles(j) / 2);
const agents = (j: J): Side => (j.role(0) === AGENTS ? 0 : 1);
const openedAll = (j: J): boolean => piles(j) > 0 && Object.keys(looted(j.s)).length >= piles(j);

/** 14371: whoever attacks the encampment, a Companion or a Summon too, brings Group 1 to its marker. */
const RAID: Op[] = [{ op: 'custom', fn: 'mire2Raid' }, { op: 'arrive', group: 'camp', at: 'mark:g1' }];

export default {
  batch: 'scn-mire-1',
  source: '14349-14493',
  scenarios: [{
    id: M1,
    rounds: 8,
    rules: [`${M1}.murky-water`, `${FX}.patrol`],
    // 14302: "opposite short battlefield edges ... within 6" of their edge".
    deploy: { zones: ['A', 'B'], word: 'short edge' },
    // 14310: in competitive play the bearer of the Reliquary. 14261: in solo and cooperative play, any battlefield edge.
    exits: (s) => s.map.zones.x /* 11023, X1: whoever leaves by the way of the carriers may do so empty-handed */,
    objects: () => [
      // 14267. A Hero who takes it uses the Interact of 14308.
      { at: 'rel', key: 'reliquary', kind: 'objective', name: 'Reliquary of Edrava Salttide', carry: `${CLAIM}#act.claim`, cv: '8 * coin', primary: true, bear: `${FX}.reliquary` },
      ...['c1', 'c2', 'c3'].map((at) => ({ at, kind: 'chest', name: 'Treasure Chest', rolls: { mode: 'dis' as const } })),
    ],
    // 14293: one swarm in the Barrow water, and with a 2 a second, Resting, outside the Sanctum.
    groups: (a) => {
      const n = a.roll('1d2', 'Giant Leech Swarms');
      return [
        { name: 'Giant Leech Swarm', awake: true, units: [{ m: LEECH, at: 'lch', key: 'leech1' }] },
        ...(n === 2 ? [{ name: 'Giant Leech Swarm in the floodwater', awake: false, units: [{ m: LEECH, at: 'lch2', key: 'leech2' }] }] : []),
      ];
    },
    // 14269: the Shade comes later, and keeps room under the limit of six Groups.
    reserve: 1,
    // 14404: "Place in an area of Shallow Water outside the mound." Every Monster of Group 2 stands in it (RC531).
    random: [{ at: 'g1' }, { at: 'g2', x: { patrol: 1 }, spot: { on: 'shallow', off: 'indoors', test: (s, q) => ((s.scen.pool ?? []) as Sq[]).includes(q) } }],
    // 14404: the Group starts in that water, also where later terrain has covered the square of its mark.
    prepare: (a) => {
      const l = pool(a.s, a.mark('g2'));
      a.s.scen.pool = l;
      if (l.length && !l.includes(a.mark('g2'))) a.s.scen.marks = { ...((a.s.scen.marks ?? {}) as Record<string, Sq>), g2: l[0] };
    },
    clock: 'clock.swarm',
    judge: {
      out: 'half',
      done: (j) => j.took('reliquary') === 0,
      lost: (j) => (j.lostObj('reliquary') ? 'The Reliquary of Edrava Salttide is lost.' : null),
      ends: (j) => (j.took('reliquary') >= 0 ? 'The Reliquary of Edrava Salttide has left the battlefield.' : null),
      winner: (j) => { const w = j.took('reliquary'); return w >= 0 ? (w as Side) : null; },
      // 14314.
      tie: (j, side) => j.worth(side, 'cv'),
      progress: (j) => [
        ...(j.pve ? [{ label: 'The Reliquary is extracted', n: j.took('reliquary') === 0 ? 1 : 0, of: 1 }, { label: 'Heroes extracted', n: j.out(0).length, of: j.need }] : []),
        ...j.sides().map((side) => ({ label: 'Coin Value', n: j.worth(side), side })),
      ],
    },
    goals: (j, side): Goal[] => {
      const rel = j.obj('reliquary'), b = j.bearer('reliquary'), worth = 8 * j.coin;
      return [
        ...(rel && !rel.gone ? [b?.side === side ? { k: 'exit' as const, who: b.id, worth } : b ? { k: 'deny' as const, obj: rel.id, u: b.id, worth } : { k: 'use' as const, obj: rel.id, worth }] : []),
        ...j.foes('shade').filter(on).map((u) => ({ k: 'kill' as const, u: u.id, worth: 2 * j.coin })),
        ...j.objs('chest').filter((o) => !o.gone).map((o) => ({ k: 'use' as const, obj: o.id, worth: j.coin / 2 })),
      ];
    },
  }, {
    id: M2,
    rounds: 7,
    rules: [`${M2}.at-home-in-the-water`, `${FX}.encampment`],
    // 14321: the Setup Roll-off winner is Party A on a 1.
    roles: { how: 'd2', names: [AGENTS, 'Treasure Hunters'], pve: AGENTS },
    // 14373.
    deploy: { zones: ['A', 'B'], word: 'edge' },
    // 14381.
    exits: (s) => s.map.zones.x,
    carryLoot: true,
    // 14343: 3 Piles, scaled by 10.6.9, over one Sunstone marker and Coin markers, face down.
    objects: (a) => {
      const n = a.scaled(3), faces = a.shuffle(Array.from({ length: n }, (_, i) => (i ? 'coin' : 'sun')));
      return faces.map((secret, i) => ({ at: `of${i + 1}`, kind: 'pile', name: 'Offering Pile', secret, primary: true, acts: [`${LOOT}#act.loot`] }));
    },
    // 14343: "starting with the party that lost the Setup Roll-off".
    placing: [{ marks: ['of1', 'of2', 'of3'], first: 'loser', what: 'an Offering Pile' }],
    // 14367: one Group with the Shaman.
    groups: (a) => [{ name: 'Lizardfolk Scale-Shaman', awake: true, x: { camp0: 1 }, units: [
      { m: SHAMAN, at: 'sha', key: 'shaman' },
      ...Array.from({ length: Math.min(6, 2 + Math.floor(a.apl / 2)) }, (_, i) => ({ m: 'mon.swamp-goblin', at: `sgo${i + 1}`, key: `goblin${i + 1}` })),
    ] }],
    // 14367: "in the encampment", also where a Random Monster Group nearby has taken a square.
    ready: (a) => {
      const s = a.s, enc = new Set(s.map.features.find((f) => f.id === 'enc')?.cells ?? []);
      for (const u of s.units) {
        if (!on(u) || !/^(shaman|goblin\d)$/.test(String(u.x?.key)) || enc.has(u.sq)) continue;
        const q = [...enc].filter((x) => canPlace(G2(s), occ(s), x, u.sz)).sort((x, y) => distHalf(s.map.w, x, 1, u.sq, 1) - distHalf(s.map.w, y, 1, u.sq, 1) || x - y)[0];
        if (q === undefined) continue;
        u.sq = -1; stand(s, u, q); moved(s); touch(s);
        a.g.emit('place', { u: u.id, sq: q, z: u.z, how: 'setup' });
      }
    },
    // 14371.
    random: [{ at: 'g1', wait: true, x: { camp: 1 } }],
    clock: 'clock.swarm',
    judge: {
      out: 'half',
      done: (j) => j.took('amulet') === 0 && brought(j, 0) >= needed(j),
      lost: (j) => (j.obj('amulet') && j.lostObj('amulet') ? 'The Sunstone Amulet is lost.' : null),
      // 14383.
      ends: (j) => (openedAll(j) && j.sides().some((side) => j.gone(side) && j.fled(side)) ? 'Every Offering Pile is looted, and a party has escaped.' : null),
      // 14385 to 14387: without the Amulet and without more from the Piles, the total decides.
      winner: (j) => {
        const a = agents(j), b = (1 - a) as Side;
        if (j.took('amulet') === a) return a;
        return j.sides().length > 1 && fromPiles(j.s, b) > fromPiles(j.s, a) ? b : null;
      },
      // 14387: "the most total escaped Coin Value" (R-332).
      total: (j, side) => j.escapedWith(side),
      tie: (j, side) => j.worth(side, 'cv'),
      progress: (j) => [
        ...(j.pve ? [{ label: 'The Sunstone Amulet is extracted', n: j.took('amulet') === 0 ? 1 : 0, of: 1 }, { label: 'Offering Piles brought out', n: brought(j, 0), of: needed(j) }, { label: 'Heroes extracted', n: j.out(0).length, of: j.need }]
          : j.sides().map((side) => ({ label: 'Coin Value from the Offering Piles', n: fromPiles(j.s, side), side }))),
        ...j.sides().map((side) => ({ label: 'Coin Value', n: j.worth(side), side })),
      ],
    },
    goals: (j, side): Goal[] => {
      const am = j.obj('amulet'), b = am && !am.gone ? j.bearer('amulet') : null, worth = (j.role(side) === AGENTS ? 8 : 4) * j.coin;
      return [
        ...j.objs('pile').filter((o) => !o.gone).map((o) => ({ k: 'use' as const, obj: o.id, worth: 2 * j.coin })),
        ...(am && !am.gone ? [b?.side === side ? { k: 'exit' as const, who: b.id, worth } : b ? { k: 'deny' as const, obj: am.id, u: b.id, worth } : { k: 'carry' as const, obj: am.id, worth }] : []),
        ...j.s.objs.filter((o) => o.kind === 'loot' && !o.gone).map((o) => {
          const u = o.held >= 0 ? j.s.units[o.held] : null;
          return u?.side === side ? { k: 'exit' as const, who: u.id, worth: 2 * j.coin } : u ? { k: 'deny' as const, obj: o.id, u: u.id, worth: j.coin } : { k: 'carry' as const, obj: o.id, worth: 2 * j.coin };
        }),
        ...j.foes('shaman').filter(on).map((u) => ({ k: 'kill' as const, u: u.id, worth: j.coin })),
      ];
    },
  }],
  ops: {
    /** 14343: the marker under the Pile of `obj` is turned over, and the Pile is gone. */
    mire2Reveal(g: G, f: Frame) {
      const o = g.s.objs[(f.v.c as Ctx).names?.obj as number], sun = o.secret === 'sun' ? 1 : 0;
      (g.s.scen.looted ??= {} as never);
      (g.s.scen.looted as unknown as Record<string, Looted>)[o.key as string] = { loot: -1, sun };
      g.emit('note', { u: (f.v.c as Ctx).self, k: 'text', text: sun ? 'The Offering Pile holds the Sunstone Amulet.' : 'The Offering Pile is a Coin Pile.' });
      removeObj(g, o, 'opened');
      return g.pop({ names: { sun, pile: Number((o.key as string).slice(2)) } });
    },
    /** Notes which carried bundle holds the Treasure of which Pile. */
    mire2Tag(g: G, f: Frame) {
      const c = f.v.c as Ctx, u = g.s.units[c.self], key = `of${c.names?.pile}`;
      const id = u.carry.find((i) => { const o = g.s.objs[i]; return o.kind === 'loot' && o.x?.ent === LOOT && o.x.pile === undefined; });
      if (id !== undefined) { g.s.objs[id].x!.pile = key; looted(g.s)[key].loot = id; touch(g.s); }
      return g.pop();
    },
    /** 14345: the Amulet is worth what the party of whoever holds it gains for it. */
    mire2Price(g: G, f: Frame) {
      const s = g.s;
      for (const o of s.objs) if (o.key === 'amulet' && o.held >= 0) {
        const side = s.units[o.held].side as Side, roles = (s.scen.roles ?? []) as string[];
        o.cv = (roles[side] === AGENTS ? 8 : 4) * (2 + 4 * s.apl); touch(s); moved(s);
      }
      return g.pop();
    },
    /** 14371: the encampment is attacked. The round in whose Monster Phase Group 1 wakes. */
    mire2Raid(g: G) {
      g.s.scen.camp = g.s.phase === 'monster' ? g.s.round + 1 : g.s.round;
      touch(g.s);
      return g.pop();
    },
  },
  fns: {
    /** 14300: a square of `u` is in the water of Group 2. */
    mire1Pool: (c: ECtx, u: Uid) => (u >= 0 && on(c.s.units[u]) && footprint(c.s, u).some((q) => ((c.s.scen.pool ?? []) as number[]).includes(q)) ? 1 : 0),
    /** 14371: `u` is a Monster of the encampment: of the Shaman's Group, or standing in it. */
    mire2Camp: (c: ECtx, u: Uid) => {
      const x = u >= 0 ? c.s.units[u] : null;
      if (!x || x.kind !== 'monster') return 0;
      const enc = c.s.map.features.find((f) => f.id === 'enc')?.cells ?? [];
      return c.s.groups[x.group - 1]?.x?.camp0 || (on(x) && footprint(c.s, u).some((q) => enc.includes(q))) ? 1 : 0;
    },
  },
  specs: {
    // 14306: sight to and from the flooded interior of the mound ends after 1".
    [`${M1}.murky-water`]: { name: 'Murky Water', on: [{ at: 'battleStart', once: 'adventure', who: 'any', do: [{ op: 'zone', at: 'map', where: "terrain($sq, 'shallow') && terrain($sq, 'indoors')", dim: 1, until: 'adventure', name: 'Murky Water' }] }] },
    // 14300: "They become Awake if a Hero enters that water area."
    [`${FX}.patrol`]: {
      name: 'Patrolling the Murky Water',
      on: (['moveStep', 'moveEnd', 'forcedEnd', 'teleported', 'placed'] as const).map((at) => ({ at, who: 'any' as const, if: "self.hero && !self.flying && fn('mire1Pool', self)", do: [{ op: 'wake' as const, who: 'group:patrol' }] })),
    },
    // 14267.
    [`${FX}.reliquary`]: { name: 'Carrying the Reliquary', mods: [{ q: 'checkDis', type: 'SPI', if: "resists('frightened')" }] },
    // 14308: "may be reattempted on a later activation". 14291: the first attempt brings the Shade.
    [CLAIM]: {
      name: 'Claiming the Reliquary',
      acts: [{ id: 'claim', name: 'Claim the Reliquary', cost: { ap: 2 }, limit: 'act', interact: true, harmful: false, if: 'self.hero && self.contests', do: [
        { op: 'arrive', units: [{ m: SHADE }], at: 'obj', awake: true, key: 'shade', name: "Salttide's Shade", cv: true, total: 1 },
        { op: 'check', who: 'self', ab: 'SPI', pass: [{ op: 'object', how: 'take', of: 'obj', to: 'self' }], fail: [{ op: 'damage', to: 'self', roll: '1d6', type: 'psychic', noDodge: true }] },
      ] }],
    },
    [`${M1}.additional-combatants`]: { name: 'Additional Combatants' },
    [`${SHADE}.target-priority`]: { mods: [{ q: 'priority', v: 1, if: "tgt.hero && tgt.bears('reliquary')" }] },
    [`${SHADE}.spectral-claw`]: onHit([{ op: 'check', who: 'tgt', ab: 'SPI', against: 'frightened', fail: [{ op: 'cond', to: 'tgt', c: 'frightened' }] }], `${SHADE}.spectral-claw`),
    [`${SHADE}.curse-of-the-mire`]: { name: 'Curse of The Mire', on: [{ at: 'actStart', do: [{ op: 'each', of: 'nearest(enemies(self, 8, los, sees(self, it)))', do: [{ op: 'check', who: 'tgt', ab: 'STR', against: 'immobilized', fail: [{ op: 'cond', to: 'tgt', c: 'immobilized' }] }] }] }] },
    // 14289. The Reliquary is found wherever it is, also in the hands of a Hero.
    [`${SHADE}.bound-to-reliquary`]: { name: 'Bound to Reliquary', mods: [{ q: 'leash', v: 10, type: 'obj:reliquary' }] },
    [`${LEECH}.draining-bite`]: onHit([{ op: 'cond', to: 'tgt', c: 'bleeding' }], `${LEECH}.draining-bite`),
    // 14377.
    [`${M2}.at-home-in-the-water`]: {
      name: 'At Home in the Water',
      mods: [{ q: 'stayHidden', if: "e('kind') == 'cover' && self.monster && self.swims && terrain(self, 'shallow')" }],
      on: [{ at: 'actEnd', who: 'any', if: "self.monster && self.swims && terrain(self, 'shallow') && !self.engaged", do: [{ op: 'cond', to: 'self', c: 'hidden' }] }],
    },
    // 14379.
    [LOOT]: {
      name: 'Looting an Offering Pile',
      acts: [{ id: 'loot', name: 'Loot the Offering Pile', cost: { ap: 1 }, interact: true, harmful: false, if: 'self.hero && self.contests', do: [
        { op: 'custom', fn: 'mire2Reveal' },
        { op: 'if', if: "n('sun')", then: [
          { op: 'object', how: 'place', at: 'sq:self', kind: 'objective', key: 'amulet', name: 'Sunstone Amulet', carry: true, pass: true, x: { primary: 1 } },
          { op: 'object', how: 'take', of: 'obj:amulet', to: 'self' },
          { op: 'treasure', to: 'self', n: 1, mode: 'dis', carried: true },
        ], else: [{ op: 'treasure', to: 'self', n: 1, carried: true }] },
        { op: 'custom', fn: 'mire2Tag' },
      ] }],
    },
    // 14371, and the Amulet's worth to whoever takes it.
    [`${FX}.encampment`]: {
      name: 'The Encampment',
      on: [
        { at: 'attackDeclared', who: 'any', if: "!self.monster && !scen('camp') && fn('mire2Camp', tgt)", do: RAID },
        // Every other target. D-998: only a real attack counts, not a harmful Power or other damage.
        { at: 'aimed', who: 'any', if: "by >= 0 && !by.monster && atk.attack && !scen('camp') && fn('mire2Camp', self)", do: RAID },
        { at: 'monsterPhaseStart', who: 'any', if: "scen('camp') > 0 && round >= scen('camp')", once: 'adventure', do: [{ op: 'wake', who: 'group:camp' }] },
        { at: 'pickedUp', who: 'any', do: [{ op: 'custom', fn: 'mire2Price' }] },
      ],
    },
    // 14356.
    [`${SHAMAN}.swamp-gas-orb`]: { acts: [{ id: 'step', cost: {}, target: [{ t: 'area', shape: { burst: 2 }, range: 8, hits: 'enemy' }], do: [{ op: 'cond', to: 'area', c: 'poisoned', d: 4 }] }] },
    // 14364: the damage of the attack's own type.
    [`${SHAMAN}.command`]: { name: 'Command', aura: [{ r: 6, who: 'ally', if: "tgt.tag('lizardfolk')", mods: [{ q: 'dmg', v: 1, fixed: true, if: 'atk.attack' }] }] },
    // 14365.
    [`${SHAMAN}.ritual-chant`]: { name: 'Ritual Chant', on: [{ at: 'actStart', do: [{ op: 'grant', to: 'allies(self, 8, it.monster)', rule: { name: 'Ritual Chant', mods: [{ q: 'castDisOn', if: 'enemy(self, tgt)' }] } }] }] },
  },
  numbers: {
    [`${SHADE}.target-priority`]: 'A rank.',
  },
} satisfies ScenarioFile;
