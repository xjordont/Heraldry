// The Courier's Strongbox (B.6): Basic Mode, and its replay variants (B.7). A variant is chosen in `opts.variants` by the last word of
// its id, such as 'advanced-ogre'. Random Monster Groups name their Climate: 'random-monster-groups:greenmark'.
import { handsMax, hold, holdNo, type Hands } from '../engine/actors.ts';
import { attach } from '../engine/unit.ts';
import { C } from '../engine/content.ts';
import type { G } from '../engine/core.ts';
import type { Ctx } from '../engine/flow.ts';
import { distHalf } from '../engine/geom.ts';
import { adj, distTo, on } from '../engine/space.ts';
import { bodyOf, placeAt } from '../engine/place.ts';
import { moved, touch } from '../engine/query.ts';
import type { Obj, Sq, State, Unit } from '../engine/types.ts';
import { reinforce } from './arrivals.ts';
import { account } from './judge.ts';
import { takeObj } from '../engine/battle.ts';
import { mayCarry } from '../engine/object.ts';
import { credit, removeObj, reveal } from './objects.ts';
import { column, packName, type Pack } from './random.ts';
import type { Setup } from './setup.ts';
import type { ObjDef, ScenarioFile } from './types.ts';

const B = 'scn.basic-1';
const has = (s: State, v: string): boolean => !!s.opts.variants?.includes(v);
const climate = (s: State): string | undefined => s.opts.variants?.find((v) => v.startsWith('random-monster-groups:'))?.split(':')[1];
const TAKE = `${B}.interact#act.take`;
/** The acts that a treasure marker offers besides being picked up. */
const acts = (s: State, strongbox: boolean): string[] => [...(strongbox && has(s, 'hidden-strongbox') ? ['variant.hidden-strongbox#act.identify'] : []), ...(has(s, 'traps') ? ['variant.traps#act.look', 'variant.traps#act.remove'] : [])];
const box = (s: State, at: string, sq: string | Sq = at): ObjDef => ({ at: sq, key: at, kind: 'objective', name: 'Strongbox', carry: TAKE, acts: acts(s, true), cv: '12', primary: true, x: { here: 1, strongbox: 1, ...(has(s, 'hidden-strongbox') ? { unid: 1 } : {}) } });
/** 17673: a further Strongbox marker lies along the midline between the two edges. Where terrain laid by hand has pushed it off, it goes to the nearest free square of that line, within 6" of the one at the centre. */
function onMidline(a: Setup, key: string): Sq {
  const { w, h, type, zones } = a.s.map, q = a.mark(key), flat = new Set(zones.A.map((x) => x % w)).size === w, sb = a.mark('sb');
  const mid = (x: Sq): boolean => (flat ? Math.abs(2 * Math.floor(x / w) + 1 - h) : Math.abs(2 * (x % w) + 1 - w)) === 1;
  if (!has(a.s, 'by-hand') || mid(q)) return q;
  const not = ['sb', 'hb1', 'hb2', 'e1', 'e2', 'e3', 'ogre'].filter((k) => k !== key && a.has(k)).map((k) => a.mark(k));
  return Array.from({ length: w * h }, (_, x) => x).filter((x) => mid(x) && type[x] === 0 && !not.includes(x) && distHalf(w, x, 1, sb, 1) <= 12).sort((x, y) => distHalf(w, x, 1, q, 1) - distHalf(w, y, 1, q, 1) || x - y)[0] ?? q;
}
// 17679 to 17683 name the Monster, not a profile: with Random Monster Groups it is the one of the Bestiary.
const HORDES = [['undead-horde', 'skeleton-warrior'], ['goblin-horde', 'goblin'], ['bandit-horde', 'bandit']] as const;

const handsOf = (u: Unit): Hands => { const h: Hands = {}; for (const k of ['main', 'off', 'both'] as const) { const i = u.items.findIndex((x) => x.slot === k); if (i >= 0) h[k] = i; } return h; };
/** How this combatant would hold one thing more in a free Hand, or null. */
const torchHand = (s: State, u: Unit, i: number): Hands | null => { const h = handsOf(u); return h.both !== undefined ? null : [{ ...h, off: i }, { ...h, main: i }].find((x, n) => (n ? h.main : h.off) === undefined && Object.keys(x).length <= handsMax(s, u)) ?? null; };
/**
 * 17795 (RC531): the Torch is "carried lit", and a Torch is lit while it is equipped (4727), so it goes into a Hand. A free Hand takes it. Without one, it takes
 * the off hand, and what was held there is put away; an item held in both Hands stays in one if it can, and is put away if it cannot.
 */
const torchGrip = (s: State, u: Unit, i: number): Hands | null => {
  const free = torchHand(s, u, i);
  if (free && !holdNo(s, u, free)) return free;
  const h = handsOf(u), l: Hands[] = h.both !== undefined ? [{ main: h.both, off: i }, { main: i }] : [{ ...(h.main === undefined ? {} : { main: h.main }), off: i }, { main: i }];
  return l.find((x) => !holdNo(s, u, x)) ?? null;
};
/** What a Hero puts away to hold the Torch, or '' when a Hand is free. */
const putAway = (s: State, u: Unit): string => {
  const v: Unit = { ...u, items: [...u.items, { e: 'gear.torch', q: 1 }] }, g = torchGrip(s, v, u.items.length), kept = new Set(Object.values(g ?? {}));
  return u.items.filter((x, k) => (x.slot === 'main' || x.slot === 'off' || x.slot === 'both') && !kept.has(k)).map((x) => C.title(x)).join(' and ');
};
function takeTorch(s: State, u: Unit): void {
  u.items.push({ e: 'gear.torch', q: 1 });
  const h = torchGrip(s, u, u.items.length - 1);
  if (h) hold(null, s, u, h);
}
/** 17663: three distinct results of the lowest tier of one Climate, in the column of the Heroes on a side. */
function randomGroups(a: Setup, c: string): Pack[][] {
  const col = column(c, 1, a.size), key = (p: Pack[]): string => p.map((x) => `${x.n}x${x.mon}`).sort().join('+'), out: Pack[][] = [];
  while (out.length < 3) { const p = col[a.g.roll(10, `Random Monsters, group ${out.length + 1}`) - 1]; if (!out.some((q) => key(q) === key(p))) out.push(p); }
  return out;
}
const boxes = (s: State): Obj[] => s.objs.filter((o) => !o.gone && o.x?.strongbox);
/** This marker is the real Strongbox: the others leave the battlefield, with their tokens (17676). */
function real(g: G, o: Obj): void {
  for (const x of g.s.objs.filter((y) => y.x?.strongbox && y.id !== o.id)) { x.key = `fake${x.id}`; if (!x.gone) removeObj(g, x, 'spent'); }
  o.key = 'sb';
  delete o.x!.unid;
  touch(g.s);
}
const handObj = (g: G, f: { v: Record<string, any> }): Obj | undefined => g.s.objs[(f.v.c as Ctx).names?.obj as number];
export default {
  batch: 'basic-1',
  source: '17747-17797',
  numbers: { 'scn.basic-1.interact': 'the die of the Poisoned that a trap gives (17671)', 'variant.hidden-strongbox': 'the die of the Poisoned that a trap gives (17671)' },
  scenarios: [{
    id: B,
    rounds: 6,
    rules: [`${B}.carrying-treasure`],
    // 17641: any edge, chosen by the winner before there is terrain. 17639: the road, then the 6 pieces in turn, with the variant 'by-hand'.
    deploy: { zones: ['A', 'B'], word: 'deployment edge', edges: true },
    terrain: [
      { ids: ['road'], who: 'winner', what: 'the road', across: true },
      { ids: ['pc1', 'pc2'], who: 'turns', what: 'a ruin, cart, or low wall', kinds: ['ruin', 'cart', 'lowwall'], centre: 4 },
      { ids: ['q1', 'q2', 'q3', 'q4'], who: 'turns', what: 'a piece of cover', quarters: true },
    ],
    exits: (s, u) => s.map.zones[(s.scen.zone as string[])[u.side] === 'A' ? 'xa' : 'xb'],
    // 17665: the winner places the fourth marker before the three of Monster Setup.
    choices: (['winner', 'loser'] as const).map((who) => ({ key: `torch.${who}`, who, title: 'Who carries your Torch?', options: (a: Setup) => (has(a.s, 'night-skirmish') ? a.s.parties[who === 'winner' ? a.winner : a.loser]!.heroes.map((h) => ({ id: String(h), label: `${a.s.units[h].name}${putAway(a.s, a.s.units[h]) ? ` (no free Hand: puts away the ${putAway(a.s, a.s.units[h])} to hold the lit Torch)` : ''}`, u: h })) : []) })),
    placing: [
      { marks: ['ogre'], first: 'winner', what: 'the fourth Monster Entry marker', spot: { min: [['centre', 5], ['zone', 0]], max: [['centre', 7]] } },
      // D-1109: these keep 4" from the fourth, not the fourth from where they stand on the map.
      { marks: ['e1', 'e2', 'e3'], first: 'loser', what: 'a Monster Entry marker', spot: { min: [['centre', 5], ['entry', 4], ['zone', 0]], max: [['centre', 7]] } },
    ],
    objects: (a) => [
      box(a.s, 'sb'),
      ...(has(a.s, 'hidden-strongbox') ? [box(a.s, 'hb1', onMidline(a, 'hb1')), box(a.s, 'hb2', onMidline(a, 'hb2'))] : []),
      ...['e1', 'e2', 'e3', ...(has(a.s, 'advanced-ogre') ? ['ogre'] : [])].map((at) => ({ at, kind: 'entry', name: 'Monster Entry', x: { pass: true } })),
    ],
    prepare: (a) => {
      const s = a.s;
      ['e1', 'e2', 'e3', ...(has(s, 'advanced-ogre') ? ['ogre'] : [])].forEach((e, i) => a.add({ at: a.mark(e), key: `s${i + 1}`, kind: 'objective', name: 'Satchel', carry: TAKE, acts: acts(s, false), cv: '4', x: { here: 1 } }));
      // 17667: one face-down token under each treasure marker.
      if (has(s, 'traps')) {
        const list = [...Array<number>(has(s, 'advanced-ogre') ? 2 : 1).fill(1), ...Array<number>(has(s, 'hidden-strongbox') ? 5 : 3).fill(0)];
        (s.scen.pools ??= {}) as Record<string, unknown>;
        (s.scen.pools as Record<string, unknown>).trap = list.map((trap) => ({ trap }));
        const left = a.shuffle(list);
        for (const o of s.objs.filter((x) => x.x?.here)) { o.secret = { trap: left.pop()! }; o.known = []; o.x = { ...o.x, token: 1, pool: 'trap' }; }
      }
      // 17685: the whole battlefield is dark, and a lit torch stands at its centre.
      if (has(s, 'night-skirmish')) {
        s.map = { ...s.map, dark: true };
        a.add({ at: a.mark('sb'), key: 'torch', kind: 'marker', name: 'Lit Torch', light: 3, x: { pass: true } });
        for (const who of ['winner', 'loser'] as const) { const u = s.units[Number(a.choice(`torch.${who}`))]; if (u) takeTorch(s, u); }
      }
    },
    groups: (a) => {
      const c = climate(a.s);
      const three = c
        ? randomGroups(a, c).map((p) => ({ name: packName(p), units: (e: string) => p.flatMap((x) => a.monsters(x.mon, x.n, a.mark(e))) }))
        : a.shuffle([['mon.basic.goblin', 'Goblins'], ['mon.basic.skeleton-warrior', 'Skeleton Warriors'], ['mon.basic.bandit', 'Bandits']]).map(([m, name]) => ({ name, units: (e: string) => a.monsters(m, 4, a.mark(e)) }));
      return [
        ...['e1', 'e2', 'e3'].map((e, i) => ({ name: three[i].name, units: three[i].units(e) })),
        ...(has(a.s, 'advanced-ogre') ? [{ name: 'Ogre', units: a.monsters('mon.basic.ogre', 1, a.mark('ogre')) }] : []),
      ];
    },
    ready: (a) => {
      const s = a.s, rule = (r: string): void => { s.global.push({ r, id: a.g.id(), own: -1 }); };
      for (const [v, m] of HORDES) if (has(s, v)) rule(`variant.${v}`);
      if (has(s, 'ogre-toll')) {
        const ogre = s.units.find((u) => u.key === 'mon.basic.ogre');
        if (ogre) { rule('fx.basic-1.toll-paid'); attach(a.g, ogre, 'variant.ogre-toll', -1, { t: 'adventure' }); }
      }
      moved(s); touch(s);
    },
    judge: {
      out: 'one',
      done: (j) => j.took('sb') === 0,
      tie: (j, side) => (j.took('sb') === side ? 1 : 0),
      progress: (j) => j.sides().map((side) => ({ label: 'Score', n: j.worth(side), side })),
    },
    goals: (j, side) => j.objs('objective').filter((o) => !o.gone).map((o) => {
      const b = o.held >= 0 ? j.s.units[o.held] : null;
      return b?.side === side ? { k: 'exit' as const, who: b.id, worth: o.cv ?? 0 } : { k: b ? 'deny' as const : 'carry' as const, obj: o.id, ...(b ? { u: b.id } : {}), worth: o.cv ?? 0 };
    }),
  }],
  fns: {
    /** May this combatant pay the Ogre's toll? Beside it is the act's own condition. */
    basicToll: (c) => {
      const s = c.s, u = s.units[c.self];
      return u && u.side !== 2 && account(s, u.side as 0 | 1) >= 2 && !s.units.some((x) => on(x) && x.hp > 0 && x.id !== c.tgt && x.side !== u.side && adj(s, u, x)) ? 1 : 0;
    },
    /** 17687: does the Ogre pass over the party of this combatant? */
    basicPaid: (c) => (c.s.units[c.self]?.key === 'mon.basic.ogre' && ((c.s.scen.$toll ?? []) as number[]).includes(c.s.units[c.tgt]?.side) ? 1 : 0),
  },
  ops: {
    /** 17671: the token under the marker is revealed before it is picked up, and leaves play. `trap` is 1 if it was one. */
    basicToken(g, f) {
      const o = handObj(g, f);
      let trap = 0;
      if (o?.x?.token) { reveal(g, o); trap = Number((o.secret as { trap: number }).trap); delete o.x.token; touch(g.s); }
      return g.pop({ names: { trap } });
    },
    /** The Interact goes through unless a trap has just gone off. */
    basicPick(g, f) {
      const c = f.v.c as Ctx, u = g.s.units[c.self], o = handObj(g, f);
      g.drop();
      if (!c.names?.trap && o && !o.gone && o.held < 0 && on(u) && mayCarry(g.s, u)) takeObj(g, u, o);
    },
    /** 17670: the token leaves play without being seen. */
    basicDisarm(g, f) { const o = handObj(g, f); g.drop(); if (o?.x?.token) { delete o.x.token; delete o.secret; delete o.known; touch(g.s); } },
    basicIdentified(g, f) { const o = handObj(g, f); g.drop(); if (o) real(g, o); },
    /** 17675: a failed Check removes the marker. After two, the last one is real. */
    basicFake(g, f) {
      const o = handObj(g, f);
      g.drop();
      if (!o) return;
      o.key = `fake${o.id}`;
      removeObj(g, o, 'spent');
      const l = boxes(g.s);
      if (l.length === 1) real(g, l[0]);
    },
    /** 17679 to 17683: a new one at the nearest Monster Entry, in the Group of the one that left, Awake and worth nothing. */
    basicHorde(g, f) {
      const s = g.s, u = s.units[(f.v.c as Ctx).self], gr = u && s.groups[u.group - 1];
      g.drop();
      if (!gr || u.x?.replaced) return;
      (u.x ??= {}).replaced = 1;
      const from = bodyOf(s, placeAt(u.sq)), entries = s.objs.filter((o) => o.kind === 'entry' && !o.gone), d = entries.map((o) => distTo(s, from, o.sq)), near = entries.filter((_, i) => d[i] === Math.min(...d));
      if (!near.length) return;
      const at = near[near.length > 1 ? g.rd(near.length, `${u.name}: nearest Monster Entry`) : 0].sq, key = `horde:${gr.n}`;
      gr.x = { ...gr.x, sent: key };
      for (const id of reinforce(g, { key, units: [{ m: u.key, n: 1 }], sq: at, within: s.map.w, awake: true })) s.units[id].mon!.noCv = true;
    },
    basicPayToll(g, f) { const u = g.s.units[(f.v.c as Ctx).self]; g.drop(); credit(g, u.side as 0 | 1, { n: -2, why: 'Ogre Toll', kind: 'other', ent: 'variant.ogre-toll' }); },
    basicTollPaid(g, f) { const u = g.s.units[(f.v.c as Ctx).self]; g.drop(); const l = (g.s.scen.$toll ??= []) as number[]; if (!l.includes(u.side)) l.push(u.side); touch(g.s); },
    /** A member of a party that has paid damages the Ogre: the bargain is off. */
    basicTollBroken(g, f) {
      const s = g.s, c = f.v.c as Ctx, by = s.units[c.by];
      g.drop();
      if (by && s.scen.$toll) { s.scen.$toll = (s.scen.$toll as number[]).filter((x) => x !== by.side); touch(s); }
    },
  },
  specs: {
    [`${B}.interact`]: { name: 'Treasure', acts: [{ id: 'take', name: 'Pick up', cost: { ap: 1 }, harmful: false, if: "fn('mayTake') && !self.engaged && !fn('objx', 'unid') && !(fn('objx', 'strongbox') && fn('bearsKey', 'sb'))", do: [
      { op: 'custom', fn: 'basicToken' },
      { op: 'cond', to: 'self', c: 'prone', if: "n('trap') == 1" }, { op: 'cond', to: 'self', c: 'poisoned', d: 8, if: "n('trap') == 1" },
      { op: 'custom', fn: 'basicPick' },
    ] }] },
    'variant.traps': { name: 'Trapped treasure', acts: [
      { id: 'look', name: 'Inspect the token', cost: { ap: 1 }, harmful: false, reach: 1, interact: true, open: true, if: "(self.hero || self.hireling) && fn('objx', 'token')", do: [{ op: 'check', who: 'self', ab: 'INT', about: 'trap', pass: [{ op: 'object', how: 'reveal', of: 'obj', to: 'self' }] }] },
      { id: 'remove', name: 'Remove Trap', cost: { ap: 1 }, harmful: false, interact: true, open: true, if: "(self.hero || self.hireling) && !self.engaged && fn('objx', 'token')", do: [{ op: 'check', who: 'self', ab: 'DEX', about: 'trap',
        pass: [{ op: 'custom', fn: 'basicDisarm' }],
        fail: [{ op: 'custom', fn: 'basicToken' }, { op: 'cond', to: 'self', c: 'prone', if: "n('trap') == 1" }, { op: 'cond', to: 'self', c: 'poisoned', d: 8, if: "n('trap') == 1" }] }] },
    ] },
    'variant.hidden-strongbox': { name: 'Hidden Strongbox', acts: [{ id: 'identify', name: 'Identify', cost: { ap: 1 }, harmful: false, interact: true, if: "!self.engaged && fn('objx', 'unid')", do: [{ op: 'check', who: 'self', ab: 'INT', about: 'object',
      pass: [{ op: 'custom', fn: 'basicIdentified' }, { op: 'may', label: 'Pick up the Strongbox', do: [
        { op: 'custom', fn: 'basicToken' },
        { op: 'cond', to: 'self', c: 'prone', if: "n('trap') == 1" }, { op: 'cond', to: 'self', c: 'poisoned', d: 8, if: "n('trap') == 1" },
        { op: 'custom', fn: 'basicPick' },
      ] }],
      fail: [{ op: 'custom', fn: 'basicFake' }] }] }] },
    ...Object.fromEntries(HORDES.map(([v, m]) => [`variant.${v}`, { name: 'Horde', on: [{ at: 'removed' as const, who: 'any' as const, if: `it.key == 'mon.basic.${m}' || it.key == 'mon.${m}'`, do: [{ op: 'custom' as const, fn: 'basicHorde' }] }] }])),
    'variant.ogre-toll': { name: 'Ogre Toll', acts: [{ id: 'pay', name: 'Pay the toll', cost: { ap: 1 }, harmful: false, interact: true, for: 'other', if: "fn('basicToll')", do: [
      { op: 'custom', fn: 'basicPayToll' }, { op: 'check', who: 'self', ab: 'SPI', pass: [{ op: 'custom', fn: 'basicTollPaid' }] },
    ] }] },
    'fx.basic-1.toll-paid': { name: 'Toll paid', mods: [{ q: 'priority', v: 'never', if: "fn('basicPaid')" }], on: [{ at: 'damaged', who: 'any', if: "it.key == 'mon.basic.ogre'", do: [{ op: 'custom', fn: 'basicTollBroken' }] }] },
    [`${B}.carrying-treasure`]: { name: 'Carrying the Strongbox', mods: [{ q: 'speed', v: -2, if: "fn('bearsKey', 'sb')" }, { q: 'speedMin', v: 1, if: "fn('bearsKey', 'sb')" }] },
  },
} satisfies ScenarioFile;
