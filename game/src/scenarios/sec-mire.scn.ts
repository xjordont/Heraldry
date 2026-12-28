// The twenty Secondary Objectives of the Mire (11804-11927). Their Monsters are those of the bestiary.
//
// Each entry is one SecondaryDef and one rule under its ledger id, so that the Coins which it pays count for the entry (14841). Ground that the
// text designates is a block of squares that holds the marker, kept in `s.scen` and read with `fn('here', ...)` and `fn('onIt', ...)`.
import { putAt } from '../engine/battle.ts';
import { take, type G } from '../engine/core.ts';
import type { ECtx } from '../engine/expr.ts';
import { ctx, type Ctx } from '../engine/flow.ts';
import { grid, nearestPlaces, terrKeyOf } from '../engine/geom.ts';
import { placeAt, sqOf } from '../engine/place.ts';
import { moved, touch } from '../engine/query.ts';
import { cells, dist, distTo, feet, objCells, occ, surface } from '../engine/space.ts';
import { TAG, type Frame, type Op, type RuleSpec, type Sq, type State, type TargetSpec, type Uid, type Unit } from '../engine/types.ts';
import { placesWithin, roomNear } from './arrivals.ts';
import type { J } from './judge.ts';
import { addObj, value } from './objects.ts';
import { named, occupied, spotsOrNear } from './placing.ts';
import type { Setup } from './setup.ts';
import type { Goal, ScenarioFile, SecondaryDef, SpotSpec } from './types.ts';

const ID = (k: string): string => `sec.mire.${k}`;
const LEECH = ID('leech-infested-shallows'), IDOL = ID('sunken-idol-of-the-bog-father'), WISP = ID('will-o-wisps-false-light'), TAR = ID('bubbling-tar-pit');
const MAZE = ID('grasping-mangrove-thicket-maze'), HUT = ID('abandoned-witchs-hut'), CURSE = ID('curse-of-the-drowned-spirit'), NEST = ID('crocodiles-guarded-nest');
const RUIN = ID('sinking-ruins-fragment'), POLE = ID('lizardfolk-offering-pole'), CORPSE = ID('bloated-corpse-discovery'), FEVER = ID('sudden-marsh-fever-outbreak');
const HAG = ID('hags-misleading-trail'), RELIC = ID('sunken-relic-chest'), LILY = ID('territorial-lizardfolk-warrior'), WILLOW = ID('whispering-willows-of-despair');
const GLYPH = ID('glyph-of-a-thousand-bites'), GAS = ID('marsh-gas-seep-and-ignition'), HOARD = ID('ancient-crocodiles-hoard'), BEACON = ID('bog-beacons-curse-boon');
const F = (k: string): string => `fx.sec-mire.${k}`;

const coins = (n: number): Op => ({ op: 'coins', n: `${n} * coin` });
const claim = (key: string, ...more: Op[]): Op => ({ op: 'claim', key, do: more });
const custom = (fn: string, a?: Record<string, unknown>): Op => ({ op: 'custom', fn, ...(a ? { a } : {}) } as Op);
const mark = (k: string, v = 1): Op => custom('mireMark', { k, v });
const done = (id: string): Op => custom('mireDone', { id });
const gone: Op = { op: 'object', how: 'remove' };
/** The next damage roll is at a Disadvantage (11899, 11925). */
const SAPPED: Op = { op: 'grant', to: 'self', until: 'adventure', rule: { name: 'Sapped Blow', mods: [{ q: 'dmgDis', once: 'next' }] } };

/** 11832. */
const MAZED: Op[] = [{ op: 'check', who: 'self', ab: 'DEX', against: 'immobilized', fail: [{ op: 'cond', to: 'self', c: 'immobilized', until: 'adventure' }, { op: 'grant', to: 'self', until: 'adventure', if: 'self.immobilized', rule: F('rooted') }] }];

/** To "move within X" of something: by a step, a teleport, or forced movement, which is movement (1359) and resolves such things when it ends (1379). */
const MOVES = ['moveStep', 'teleported', 'forcedEnd'] as const;

/* ------------------------------------------------------------------- the ground */

type Facts = Record<string, unknown>;
const facts = (s: State): Facts => s.scen as unknown as Facts;
const listed = (s: State, k: string): Sq[] => (facts(s)[k] ?? []) as Sq[];
/** Inches between a combatant and a square, and between two squares: the engine counts in half inches. */
const inchTo = (s: State, u: Unit, q: Sq): number => distTo(s, u, q) / 2;
const inches = (s: State, a: Sq, b: Sq): number => inchTo(s, { sq: a, sz: 1 } as Unit, b);
const near8 = (s: State, q: Sq): Sq[] => { const { w, h } = s.map, x = q % w, y = (q / w) | 0, out: Sq[] = []; for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) if ((a || b) && x + a >= 0 && x + a < w && y + b >= 0 && y + b < h) out.push(q + b * w + a); return out; };
const tagged = (s: State, q: Sq, tag: number): boolean => !!(grid(s).tags[q] & tag);
/** Everything of this water that is joined to the square. */
function body(s: State, from: Sq, tag: number): Sq[] {
  if (from < 0 || !tagged(s, from, tag)) return [];
  const seen = new Set<Sq>([from]);
  for (const q of seen) for (const n of near8(s, q)) if (tagged(s, n, tag)) seen.add(n);
  return [...seen];
}
const zonesOf = (s: State): Set<Sq> => new Set([...(s.map.zones.A ?? []), ...(s.map.zones.B ?? [])]);
/** A rectangle of squares that holds `at`: the first that lies on open ground and out of the deployment zones, and on which no other marker stands or will, else the one with the fewest such faults. */
function block(s: State, at: Sq, a: number, b: number): Sq[] {
  const full = occupied(s);
  const { w, h } = s.map, x = at % w, y = (at / w) | 0, gr = grid(s), zone = zonesOf(s);
  let best: Sq[] = [], least = 1e9;
  for (const [bw, bh] of a === b ? [[a, b]] : [[a, b], [b, a]]) for (let dy = 0; dy < bh; dy++) for (let dx = 0; dx < bw; dx++) {
    const x0 = x - dx, y0 = y - dy;
    if (x0 < 0 || y0 < 0 || x0 + bw > w || y0 + bh > h) continue;
    const l = Array.from({ length: bw * bh }, (_, i) => (y0 + ((i / bw) | 0)) * w + x0 + (i % bw));
    const bad = l.filter((q) => gr.type[q] >= 2 || zone.has(q) || (q !== at && full.has(q))).length;
    if (bad < least) { least = bad; best = l; }
  }
  return best;
}
/** Water where the printed place needs it and the map has none. */
function flood(a: Pick<Setup, 's' | 'g'>, sqs: Sq[], deep: boolean): void {
  const s = a.s, gr = grid(s), need = sqs.filter((q) => !tagged(s, q, deep ? TAG.deep : TAG.shallow) && gr.type[q] < 2);
  if (!need.length) return;
  for (const elev of new Set(need.map((q) => gr.elev[q]))) s.patches.push({ id: a.g.id(), cells: need.filter((q) => gr.elev[q] === elev), name: deep ? 'Deep Water' : 'Shallow Water', type: 0, clearTags: TAG.difficult | TAG.shallow | TAG.deep, addTags: (deep ? TAG.deep : TAG.shallow) | TAG.natural, elev });
  s.terrKey = terrKeyOf(s); moved(s); touch(s);
}
const objAt = (s: State, key: string) => s.objs.find((o) => o.key === key)!;
/** D-835: the water in which a marker stands. A board that has none gets 2" x 2" of it. */
function pond(a: Setup, q: Sq, deep: boolean, tag: number = deep ? TAG.deep : TAG.shallow): void {
  const s = a.s, none = !grid(s).tags.some((t) => t & tag);
  flood(a, none ? block(s, q, 2, 2) : [q], deep);
}
/** The marker takes these squares. */
function cover(a: Setup, key: string, sqs: Sq[]): void {
  const o = objAt(a.s, key);
  o.sq = Math.min(...sqs); o.cells = [...sqs].sort((p, q) => p - q);
  moved(a.s); touch(a.s);
}
/** 11915: Deep Water for the Crocodile at `q`, as far as the Nest, which stands at its edge. */
function lagoon(a: Pick<Setup, 's' | 'g'>, q: Sq): void {
  const s = a.s, w = s.map.w, pool = [q, q + 1, q + w, q + w + 1], nest = objAt(s, 'nest').sq;
  let p = pool.reduce((m, x) => (inches(s, x, nest) < inches(s, m, nest) ? x : m));
  while (inches(s, p, nest) > 1.5) { p += Math.sign((nest % w) - (p % w)) + w * Math.sign(((nest / w) | 0) - ((p / w) | 0)); pool.push(p); }
  flood(a, pool.filter((x) => x !== nest), true);
  facts(s).hoard = body(s, q, TAG.deep);
}
/** Lays ground of a size about a marker, where it was to lie when that was chosen, and keeps its squares under `name`. */
function ground(a: Setup, at: Sq, w: number, h: number, name: string, lies?: Sq[]): Sq[] {
  const l = lies ?? block(a.s, at, w, h);
  facts(a.s)[name] = l;
  return l;
}

/* ------------------------------------------------------------------- handlers */

function pay(g: G, side: 0 | 1, n: number, why: string, ent: string, banked = true): void {
  g.s.parties[side]!.coins.push({ n, why, banked, kind: 'secondary', ent });
  g.emit('coins', { side, n, why, ent, kind: 'secondary', ...(banked ? { banked: true } : {}) });
}
const c_ = (f: Frame): Ctx => f.v.c as Ctx;
const inSec = (s: State, u: Unit, id: string): boolean => !!u.group && s.groups[u.group - 1]?.x?.sec === id;
const guards = (s: State, id: string): Unit[] => s.units.filter((u) => u.at === 'in' && u.hp > 0 && inSec(s, u, id));
/** 11832: counts one square of the Maze, in half inches, and says whether another 2" are full. */
const trodden = (u: Unit, was: Sq, now: Sq, w: number): boolean => { const n = bump(u, 'maze', was % w !== now % w && Math.floor(was / w) !== Math.floor(now / w) ? 3 : 2); if (n >= 4) u.x!.maze = n - 4; return n >= 4; };
const run = (g: G, self: Uid, path: string): void => { g.push('prog', { c: ctx({ self, tgt: self, by: self, own: self, ent: path.split('#')[0] }), ps: [{ p: path, i: 0 }] }); };
const bump = (u: Unit, k: string, n: number): number => { const x = (u.x ??= {}); return (x[k] = Math.max(0, Number(x[k] ?? 0) + n)) as number; };

const OPS: ScenarioFile['ops'] = {
  mireMark(g, f) { const a = f.v.a as { k: string; v: number }; g.drop(); facts(g.s)[a.k] = a.v; },
  /** A Reward that is no Coins completes its objective (14841). */
  mireDone(g, f) { const a = f.v.a as { id: string }; g.drop(); ((facts(g.s).$sec ??= {}) as Record<string, number>)[a.id] = 1; },
  inc(g, f) { const a = f.v.a as { k: string }; g.drop(); facts(g.s)[a.k] = Number(facts(g.s)[a.k] ?? 0) + 1; },
  /** A count that a combatant keeps. */
  count(g, f) { const a = f.v.a as { k: string; n: number }, u = g.s.units[c_(f).self]; g.drop(); bump(u, a.k, a.n); touch(g.s); },
  leechOff(g, f) {
    const s = g.s, c = c_(f), a = f.v.a as { of: 'self' | 'tgt' }, u = s.units[a.of === 'self' ? c.self : c.tgt], side = s.units[c.self].side;
    g.drop();
    if (bump(u, 'leeches', -1) === 0) u.rules = u.rules.filter((r) => r.r !== F('leeches'));
    touch(s);
    if (side === 2) return;
    // 11809: the first party to collect 2.
    const n = (facts(s)[`leech${side}`] = Number(facts(s)[`leech${side}`] ?? 0) + 1) as number;
    if (n < 2 || facts(s).leechPaid) return;
    facts(s).leechPaid = 1;
    pay(g, side as 0, value(s, '2 * coin'), 'Leech-Infested Shallows', LEECH, false);
  },
  /** 11832: distance moved through the maze, in half inches: 1" straight and 1.5" aslant, whatever it costs. Each full 2" asks for one Check. */
  mazeStep(g, f) {
    const s = g.s, c = c_(f), u = s.units[c.self], trail = (c.e?.trail ?? []) as number[], w = s.map.w;
    g.drop();
    (u.x ??= {}).mazeDue = trodden(u, trail[0], trail.length === 2 ? trail[1] : trail[0], w) ? 1 : 0;
  },
  /** 11832, R-327: the same for every square of a forced movement, one after another, until the roots hold. Whoever is in the air passes above. */
  mazePast(g, f) {
    const s = g.s, c = c_(f), u = s.units[c.self], trail = (c.e?.trail ?? []) as number[], l = listed(s, 'maze');
    if (f.step === 0) { f.step = 1; f.v.i = u.z > surface(s, u) ? trail.length : 1; } else take(f);
    while (f.v.i < trail.length && u.at === 'in' && u.hp > 0) {
      const q = trail[f.v.i++];
      if (feet(s, u, q).some((k) => l.includes(k)) && trodden(u, trail[f.v.i - 2], q, s.map.w) && !u.rules.some((r) => r.r === F('rooted'))) return run(g, u.id, `${MAZE}#on.1.do`);
    }
    g.pop();
  },
  /** The guardian of a patch or of a pool, as $guard. */
  guard(g, f) { const a = f.v.a as { id: string }; g.pop({ names: { guard: guards(g.s, a.id).map((u) => u.id) } }); },
  /** 11818: the Flickering Light, as a square, and the Heroes within 4" of it. */
  light(g) {
    const s = g.s, o = s.objs.find((x) => x.key === 'light');
    const l = o ? s.units.filter((u) => u.kind === 'hero' && u.at === 'in' && u.hp > 0 && inchTo(s, u, o.sq) <= 4).map((u) => u.id) : [];
    g.pop({ names: { light: o ? placeAt(o.sq) : -1, lured: l } });
  },
  /** 11871: two Feverworts, in shallow water or swamp, at least 6" from where anyone deployed. */
  worts(g) {
    const s = g.s;
    g.drop();
    for (const i of [1, 2]) {
      const l = spotsOrNear(s, { on: 'shallow mud', min: [['zone', 6]] } as SpotSpec);
      if (!l.length) return;
      addObj(g, { at: l[g.rd(l.length, `where Feverwort ${i} grows`)], key: `wort${i}`, kind: 'marker', name: `Feverwort ${i}`, acts: [`${FEVER}#act.int`, `${FEVER}#act.spi`], x: { pass: true, sec: FEVER } });
    }
  },
  /** 11879 and R-234: the first party that knew the trail for false, and of which no Hero then reached its end. Paid at the end. */
  hagPay(g, f) {
    const s = g.s, side = hagWinner(s), c = c_(f);
    g.drop();
    if (side < 0 || facts(s).hagPaid || !keeps(c, side)) return;
    facts(s).hagPaid = 1;
    pay(g, side as 0, value(s, '2 * coin'), 'Hag\'s Misleading Trail', HAG);
  },
  /** 11845: the curse was lifted and its bearer lived through the adventure. */
  cursePay(g, f) {
    const s = g.s, c = c_(f);
    g.drop();
    const u = lifted(s);
    if (!u || facts(s).cursePaid || !keeps(c, u.side)) return;
    facts(s).cursePaid = 1;
    pay(g, u.side as 0, value(s, '5 * coin'), 'Curse of the Drowned Spirit', CURSE);
  },
  /** 11893: whoever claims the Pollen holds something worth its Coins, which count in the Coin Value while nobody has eaten it. */
  pollenKeep(g, f) {
    const u = g.s.units[c_(f).self];
    g.drop();
    bump(u, 'pollen', 1);
    if (u.side !== 2) pay(g, u.side, value(g.s, '5 * coin'), 'Golden Lily Pollen', F('pollen'), false);
  },
  pollenEat(g, f) {
    const u = g.s.units[c_(f).self], p = u.side === 2 ? null : g.s.parties[u.side];
    g.drop();
    bump(u, 'pollen', -1);
    if (!p) return;
    p.coins = p.coins.filter((x) => x.ent !== F('pollen'));
    g.emit('coins', { side: p.side, n: -value(g.s, '5 * coin'), why: 'Golden Lily Pollen', ent: F('pollen'), kind: 'secondary' });
  },
  /** The Pollen that nobody ate is the Reward of the party whose Hero still has it, and is lost with a dead one. */
  pollenPay(g) {
    const s = g.s;
    g.drop();
    const u = s.units.find((x) => x.x?.pollen === 1 && x.at !== 'dead');
    for (const p of s.parties) for (const x of p?.coins ?? []) if (x.ent === F('pollen')) { if (u) x.ent = LILY; else x.n = 0; }
  },
};

/** 14852 and 14853: a Withdrawal or a Catastrophe gains no Secondary Objective reward, and whoever concedes keeps nothing. */
const keeps = (c: Ctx, side: number): boolean => { const e = c.e as { grade?: string; winner?: number } | undefined; return e?.grade !== 'withdrawal' && e?.grade !== 'catastrophe' && (e?.grade !== 'conceded' || e.winner === side); };
const hagWinner = (s: State): number => ((facts(s).hagKnew ?? []) as number[]).find((x) => !facts(s)[`hagStray${x}`]) ?? -1;
/** Whoever dies of a Perforated Bowel at the end of the adventure (1827) has not survived it either. */
const lifted = (s: State): Unit | null => { const i = Number(facts(s).cursed ?? 0) - 1, u = i < 0 ? null : s.units[i]; return u && facts(s).lifted && u.at !== 'dead' && !u.x?.bowel && u.side !== 2 ? u : null; };
const onIt = (s: State, u: Unit, name: string): boolean => cells(s, u).some((q) => listed(s, name).includes(q));
const sick = (s: State, u: Unit): boolean => u.rules.some((r) => r.r === F('marsh-fever'));

const FNS: ScenarioFile['fns'] = {
  here: (c: ECtx, name: string, q: number) => (listed(c.s, name).includes(sqOf(q)) ? 1 : 0),
  onIt: (c: ECtx, name: string, a: Uid) => (onIt(c.s, c.s.units[a], name) ? 1 : 0),
  /** The party that dealt the blow, or -1. */
  blow: (c: ECtx) => { const u = c.by >= 0 ? c.s.units[c.by] : undefined; return u && u.side !== 2 ? u.side : -1; },
  /** Is somebody left who guards it? */
  mireWatched: (c: ECtx, id: string) => (guards(c.s, id).length ? 1 : 0),
  inSec: (c: ECtx, id: string, a: Uid) => (inSec(c.s, c.s.units[a], id) ? 1 : 0),
  sickAlly: (c: ECtx, a: Uid) => (c.s.units.some((x) => x.kind === 'hero' && x.id !== a && x.side === c.s.units[a].side && x.at === 'in' && sick(c.s, x)) ? 1 : 0),
  /** The Pole is resolved once by each party (11862). */
  poled: (c: ECtx, a: Uid) => (facts(c.s)[`pole${c.s.units[a].side}`] ? 1 : 0),
};

/* ------------------------------------------------------------------ the rules */

/** 11832: cut the roots. */
const CUT: Op[] = [{ op: 'damage', to: 'tgt', roll: '1', type: 'piercing' }, { op: 'uncond', to: 'tgt', c: 'immobilized' }];
/** 11872: an antidote for one ally with Marsh Fever. Each marker is used once, whatever the Check shows. */
const brew = (ab: 'INT' | 'SPI') => ({ id: ab.toLowerCase(), name: `Prepare an antidote (${ab})`, cost: { ap: 1 }, interact: true, harmful: false, if: 'self.hero && self.contests', do: [
  { op: 'check', who: 'self', ab, pass: [
    { op: 'if', if: "fn('sickAlly', self)", then: [{ op: 'pickUnits', from: { t: 'unit', who: 'ally', range: 'global', los: false, if: `tgt.hero && has(tgt, '${F('marsh-fever')}')` } as TargetSpec, as: 'cured', title: 'Who is cured of Marsh Fever?' },
    { op: 'revoke', to: '$cured', rule: F('marsh-fever') }] },
    { op: 'claim', per: 'object', do: [coins(2)] },
  ] }, gone] as Op[] });

/** 11911: the explosion of a Gas Seep, centred on where its marker was. */
const BOOM: Op[] = [
  { op: 'area', at: 'obj', shape: { aura: 2 }, tags: ['explosion'] },
  { op: 'check', who: 'area', ab: 'DEX', as: 'ok' },
  { op: 'damage', to: 'area', roll: '1d8', type: 'fire', half: 'in($ok, tgt)' },
];
const amber = (side: string): Op => ({ op: 'party', side, if: `${side} >= 0`, do: [claim(GAS, coins(3))] });

/** 11892, 11919, D-845: the guardian makes one listed attack at once, if able, and that is all. */
const pounce = (id: string): Op[] => [custom('guard', { id }),
  { op: 'each', of: '$guard', do: [{ op: 'wake', who: 'tgt' }] },
  { op: 'attack', who: '$guard', at: 'self', any: true, if: "!fn('inSec', '" + id + "', self)" },
];

/** 11806. */
const LEECHES: Op[] = [mark('leeched'), { op: 'grant', to: 'self', until: 'adventure', rule: F('leeches') }, { op: 'table', die: 3, rows: [[1, 1, [custom('count', { k: 'leeches', n: 1 })]], [2, 2, [custom('count', { k: 'leeches', n: 2 })]], [3, 3, [custom('count', { k: 'leeches', n: 3 })]]] }];
/** 11826. Immobilized has its own printed end (1924), which counts for whoever is pushed out; in the Pit each activation begins with a new one. */
const TARRED: Op[] = [{ op: 'cond', to: 'self', c: 'immobilized' }, { op: 'grant', to: 'self', until: 'adventure', if: `self.immobilized && !has(self, '${F('tarred')}')`, rule: F('tarred') }, { op: 'damage', to: 'self', roll: '1d4', type: 'fire' }];

const specs: Record<string, RuleSpec> = {
  [LEECH]: {
    name: 'Leech-Infested Shallows',
    on: [
      { at: 'battleStart', once: 'adventure', do: [{ op: 'zone', at: 'map', where: "fn('here', 'shallows', $sq)", name: 'Leech-Infested Shallows', until: 'adventure', rule: { name: 'Leech-Infested Shallows', mods: [{ q: 'barred', type: 'hazard', if: "self.hero && !scen('leeched')" }], on: [
        ...(['enters', 'moveEnd', 'fell', 'actEnd'] as const).map((at) => ({ at, who: 'any' as const, if: `self.hero && !scen('leeched') && fn('treads', self, '${at}')`, do: LEECHES })),
      ] } }] },
    ],
  },
  [F('leeches')]: {
    name: 'Attached Swamp Leeches',
    on: [{ at: 'actStart', if: "self.x('leeches') > 0", do: [{ op: 'lose', to: 'self', roll: "self.x('leeches')" }] }],
    acts: [
      { id: 'own', name: 'Pull off a Swamp Leech', cost: { ap: 1 }, interact: true, harmful: false, open: true, if: "self.x('leeches') > 0", do: [custom('leechOff', { of: 'self' })] },
      { id: 'help', name: 'Pull a Swamp Leech off them', for: 'other', cost: { ap: 1 }, interact: true, harmful: false, open: true, if: "self.hero && ally(self, tgt) && tgt.x('leeches') > 0", do: [custom('leechOff', { of: 'tgt' })] },
    ],
  },

  [IDOL]: {
    name: 'Sunken Idol of the Bog Father',
    acts: [{ id: 'retrieve', name: 'Retrieve the Idol', cost: { ap: 1 }, interact: true, harmful: false, if: "self.hero && self.contests && !o('found')", do: [{ op: 'check', who: 'self', ab: 'STR',
      pass: [{ op: 'object', how: 'set', x: { found: 1 }, name: 'Idol of the Bog Father', carry: true, cv: '6 * coin' }, { op: 'object', how: 'take', of: 'obj', to: 'self' }, claim(IDOL, coins(1))],
      fail: [{ op: 'arrive', key: 'idol', units: [{ m: 'mon.lizardfolk-warrior', n: '1d2' }], at: 'obj', within: 2 }] }] }],
  },

  [WISP]: {
    name: 'Will-o\'-Wisp\'s False Light',
    on: [
      // 11820, D-836: they drift to the Light, and use the normal Monster AI against the nearest Hero within 4" of it.
      { at: 'actStart', who: 'any', if: `it.inGroup('${WISP}')`, do: [custom('light'),
        { op: 'if', if: "n('lured') > 0", then: [
          { op: 'each', of: 'nearest(enemies(self, 99, in($lured, it)))', do: [{ op: 'grant', to: 'self', until: 'curActEnd', v: { t: 'tgt.id' }, rule: F('lit') }] }], else: [{ op: 'approach', to: '$light' }, { op: 'endAct', who: 'self' }] }] },
      { at: 'zeroAfter', who: 'any', if: `it.inGroup('${WISP}') && fn('blow') >= 0`, do: [{ op: 'party', side: "fn('blow')", do: [claim(WISP, coins(2), { op: 'grant', to: 'party', until: 'adventure', rule: F('essence') })] }] },
    ],
  },
  [F('lit')]: { name: 'Drawn to the Light', mods: [{ q: 'priority', v: 9, if: "same(tgt, v('t'))" }] },
  [F('essence')]: {
    name: 'Corpse-Light Essence',
    acts: [{ id: 'use', name: 'Loose the Corpse-Light Essence', cost: { ap: 1 }, limit: 'next', if: 'self.hero', target: [{ t: 'unit', who: 'any', range: 6 }], do: [{ op: 'check', who: 'tgt', ab: 'SPI', against: 'frightened', fail: [{ op: 'cond', to: 'tgt', c: 'frightened' }] }] }],
  },

  [TAR]: {
    name: 'Bubbling Tar Pit',
    on: [{ at: 'battleStart', once: 'adventure', do: [{ op: 'zone', at: 'map', where: "fn('here', 'tar', $sq)", name: 'Tar Pit', until: 'adventure', terrain: { tags: ['difficult'] }, rule: { name: 'Tar Pit', mods: [{ q: 'barred', type: 'hazard' }], on: [
      ...(['enters', 'moveEnd', 'fell', 'actStart'] as const).map((at) => ({ at, who: 'any' as const, if: `fn('treads', self, '${at}')`, do: TARRED })),
    ] } }] }],
    acts: [{ id: 'take', name: 'Retrieve the Fossilized Bone', cost: { ap: 1 }, interact: true, harmful: false, if: "self.contests && fn('onIt', 'tar', self)", do: [claim(TAR, coins(4)), gone] }],
  },
  [F('tarred')]: {
    name: 'Stuck in the Tar',
    on: [{ at: 'condEnded', if: "cname == 'immobilized'", do: [{ op: 'revoke', to: 'self', rule: F('tarred') }] }],
    acts: [{ id: 'free', name: 'Drag yourself out of the Tar', cost: { ap: 1 }, harmful: false, if: "self.immobilized && fn('onIt', 'tar', self)", do: [{ op: 'check', who: 'self', ab: 'STR', terrain: true, pass: [{ op: 'uncond', to: 'self', c: 'immobilized' }, { op: 'place', who: 'self', where: "!fn('here', 'tar', $sq)" }] }] }],
  },

  [MAZE]: {
    name: 'Grasping Mangrove Thicket Maze',
    on: [{ at: 'battleStart', once: 'adventure', do: [{ op: 'zone', at: 'map', where: "fn('here', 'maze', $sq)", name: 'Mangrove Maze', until: 'adventure', terrain: { tags: ['difficult'] }, rule: { name: 'Mangrove Maze', mods: [{ q: 'barred', type: 'hazard' }], on: [
      { at: 'moveStep', who: 'any', if: "e('kind') != 'fly'", do: [custom('mazeStep'), { op: 'if', if: "self.x('mazeDue')", then: MAZED }] },
      { at: 'enters', who: 'any', inside: true, if: "e('kind') == 'forced'", do: [custom('mazePast')] },
    ] } }] },
    // Run by `mazePast`.
    { at: 'battleStart', if: '0', do: MAZED }],
    acts: [{ id: 'take', name: 'Retrieve the Lost Explorer\'s Pack', cost: { ap: 1 }, interact: true, harmful: false, if: 'self.hero && self.contests', do: [claim(MAZE, coins(3), { op: 'grant', to: 'self', until: 'adventure', rule: F('bog-compass') }), gone] }],
  },
  [F('rooted')]: {
    name: 'Held by the Roots',
    on: [{ at: 'condEnded', if: "cname == 'immobilized'", do: [{ op: 'revoke', to: 'self', rule: F('rooted') }] }],
    acts: [
      { id: 'own', name: 'Cut the roots', cost: { ap: 1 }, interact: true, harmful: false, open: true, if: 'self.immobilized', do: CUT },
      { id: 'help', name: 'Cut their roots', for: 'other', cost: { ap: 1 }, interact: true, harmful: false, open: true, if: 'self.hero && tgt.immobilized', do: CUT },
    ],
  },
  [F('bog-compass')]: {
    name: 'Bog Compass',
    mods: [{ q: 'checkAdv', type: 'INT', once: 'next', may: 'Consult the Bog Compass: Advantage', if: "about('hazard') || about('trap') || about('track') || resists('hazard')" }],
  },

  [HUT]: {
    name: 'Abandoned Witch\'s Hut',
    acts: [{ id: 'search', name: 'Search the Hut', cost: { ap: 1 }, interact: true, harmful: false, if: 'self.hero && self.contests', do: [{ op: 'check', who: 'self', ab: 'INT',
      pass: [claim(HUT, coins(1), { op: 'grant', to: 'self', until: 'adventure', rule: F('strange-potion') },
        { op: 'table', die: 2, rows: [[1, 1, [custom('count', { k: 'strange', n: 1 })]], [2, 2, [custom('count', { k: 'strange', n: 2 })]]] }), gone],
      fail: [{ op: 'arrive', key: 'stirges', units: [{ m: 'mon.stirge', n: '1d3' }], at: 'self', within: 'adj', rule: F('hex-drain') }] }] }],
  },
  [F('strange-potion')]: {
    name: 'Strange Potions',
    acts: [{ id: 'drink', name: 'Drink a Strange Potion', cost: { ap: 1 }, harmful: false, if: "self.x('strange') > 0", do: [custom('count', { k: 'strange', n: -1 }), { op: 'table', die: 6, rows: [
      [1, 2, [{ op: 'heal', to: 'self', roll: '1d6' }]],
      [3, 3, [{ op: 'damage', to: 'self', roll: '1d4', type: 'poison' }]],
      [4, 4, [{ op: 'grant', to: 'self', until: 'roundEnd', rule: { name: 'Strange Haste', mods: [{ q: 'speed', v: 1 }] } }]],
      [5, 5, [{ op: 'cond', to: 'self', c: 'weakened' }]],
      [6, 6, [{ op: 'zone', at: 'sq:self', shape: { aura: 2 }, cover: true, name: 'Strange Smoke', until: 'roundEnd' }]],
    ] }] }],
  },
  [F('hex-drain')]: {
    name: 'Hexed Proboscis',
    on: [{ at: 'attackDamaged', if: "atk.ent == 'mon.stirge.blood-drain'", do: [{ op: 'cond', to: 'tgt', c: 'poisoned', d: 4 }] }],
  },

  [CURSE]: {
    name: 'Curse of the Drowned Spirit',
    on: [
      { at: 'wounded', who: 'any', if: "self.hero && !scen('cursed') && fn('onIt', 'drowned', self)", do: [custom('markSelf'), { op: 'cond', to: 'self', c: 'cursed', until: 'adventure' }, { op: 'grant', to: 'self', until: 'adventure', rule: F('drowned') }] },
      { at: 'battleEnd', do: [custom('cursePay')] },
    ],
    acts: [{ id: 'find', name: 'Find the Sacred Reed Bundle', cost: { ap: 1 }, interact: true, harmful: false, open: true, if: 'self.hero', do: [
      { op: 'if', if: "o('found')", then: [{ op: 'object', how: 'take', of: 'obj', to: 'self' }],
        else: [{ op: 'check', who: 'self', ab: 'INT', pass: [{ op: 'object', how: 'set', x: { found: 1 } }, { op: 'object', how: 'take', of: 'obj', to: 'self' }] }] },
    ] }],
  },
  [F('drowned')]: {
    name: 'Cursed by the Drowned Spirit',
    on: [{ at: 'condEnded', if: "cname == 'cursed'", do: [mark('lifted'), { op: 'revoke', to: 'self', rule: F('drowned') }] }],
    acts: [{ id: 'lift', name: 'Lift the curse with the Sacred Reed Bundle', for: 'other', cost: { ap: 1 }, interact: true, harmful: false, open: true, if: "self.hero && ally(self, tgt) && self.bears('bundle')", do: [{ op: 'check', who: 'self', ab: 'SPI', pass: [{ op: 'uncond', to: 'tgt', c: 'cursed' }] }] }],
  },

  [NEST]: {
    name: 'Crocodile\'s Guarded Nest',
    mods: [{ q: 'noWake', if: `self.inGroup('${NEST}') && e('why') != 'damaged'` }],
    on: [
      { at: 'aimed', who: 'any', if: `it.inGroup('${NEST}') && atk.attack && by.hero`, do: [{ op: 'wake', who: 'it' }] },
      { at: 'moveStep', who: 'any', if: 'self.hero', do: [custom('near', { id: NEST }), { op: 'wake', who: '$near', if: "n('near') > 0" }] },
    ],
    acts: [{ id: 'claim', name: 'Claim the Crocodile Eggs', cost: { ap: 1 }, interact: true, harmful: false, if: 'self.hero && self.contests', do: [claim(NEST, coins(6)), gone] }],
  },

  [RUIN]: {
    name: 'Sinking Ruins Fragment',
    on: [{ at: 'roundEnd', if: 'round == 3', once: 'adventure', do: [custom('sink', { key: 'ruin' })] }],
    acts: [{ id: 'haul', name: 'Haul at the Sealed Chest', cost: { ap: 2 }, interact: true, harmful: false, if: "self.hero && self.contests && scen('hauled') < 2", do: [{ op: 'check', who: 'self', ab: 'STR',
      pass: [custom('inc', { k: 'hauled' }), { op: 'if', if: "scen('hauled') >= 2", then: [claim(RUIN, { op: 'treasure', n: 1 }, done(RUIN)), gone] }] }] }],
  },

  [POLE]: {
    name: 'Lizardfolk Offering Pole',
    acts: [
      { id: 'take', name: 'Take the Offering', cost: { ap: 1 }, interact: true, harmful: false, if: "self.hero && self.contests && !fn('poled', self)", do: [custom('pole'), coins(1),
        { op: 'grant', to: 'self', until: 'adventure', rule: { name: 'Angered Offering', mods: [{ q: 'checkDis', type: 'SPI', once: 'next', if: "resists('frightened')" }] } }] },
      { id: 'leave', name: 'Leave an Offering', cost: { ap: 1 }, interact: true, harmful: false, if: "self.hero && self.contests && !fn('poled', self)", do: [custom('pole'),
        { op: 'coins', n: '0 - max(1, 1 * coin)' }, { op: 'luck', to: 'self', n: 1 }, done(POLE)] },
    ],
  },

  [CORPSE]: {
    name: 'Bloated Corpse Discovery',
    on: [{ at: 'roundStart', if: 'round == 4', once: 'adventure', do: [custom('sink', { key: 'corpse' })] }],
    acts: [{ id: 'search', name: 'Drag the Bloated Corpse ashore', cost: { ap: 1 }, interact: true, harmful: false, if: 'self.hero && self.contests', do: [
      mark('dragged', 0),
      { op: 'check', who: 'self', ab: 'STR', pass: [mark('dragged'), { op: 'object', how: 'move', at: 'sq:self' }, claim(CORPSE, coins(1))] },
      { op: 'table', die: 6, rows: [[1, 3, [{ op: 'area', at: 'obj', shape: { aura: 1 }, tags: ['explosion'] }, { op: 'check', who: 'any(obj, 1, it.hero)', ab: 'STR', terrain: true, against: 'poisoned', fail: [{ op: 'cond', to: 'tgt', c: 'poisoned', d: 4 }] }]], [4, 6, []]] },
      { op: 'if', if: "scen('dragged')", then: [gone] },
    ] }],
  },

  [FEVER]: {
    name: 'Sudden Marsh Fever Outbreak',
    on: [{ at: 'roundStart', if: 'round == 3', once: 'adventure', do: [custom('worts'), { op: 'check', who: 'heroes()', ab: 'STR', terrain: false, fail: [{ op: 'grant', to: 'tgt', until: 'adventure', rule: F('marsh-fever') }] }] }],
    acts: [brew('INT'), brew('SPI')],
  },
  [F('marsh-fever')]: {
    name: 'Marsh Fever',
    mods: [{ q: 'checkDis', type: 'STR' }, { q: 'checkDis', type: 'DEX' }],
  },

  [F('hag-ambush')]: { name: 'Hag\'s Ambush', mods: [{ q: 'dmgAdv', once: 'next' }] },
  [HAG]: {
    name: 'Hag\'s Misleading Trail',
    on: [
      // R-234: a Hero reaches the end of the trail by moving adjacent to the fake treasure marker, and by nothing else.
      { at: 'moveStep', who: 'any', within: 1.5, if: "self.hero && o('end') && !scen('hagSprung')", do: [custom('stray'), mark('hagSprung'),
        { op: 'arrive', key: 'hag', units: [{ m: 'mon.bogling', n: 'max(1, min(4, apl / 2))' }], at: 'self', within: 2, rule: F('hag-ambush') }, gone] },
    ],
    acts: [{ id: 'read', name: 'Study the Fetish', cost: { ap: 1 }, interact: true, harmful: false, if: "self.hero && self.contests && !o('end')", do: [{ op: 'check', who: 'self', ab: 'INT', about: 'track',
      pass: [{ op: 'if', if: "o('first')", then: [custom('knows')] }] }] }],
  },

  // Of no object, because the reward is due although the fake treasure has gone (11879).
  [F('false-trail')]: { name: 'Hag\'s Misleading Trail', on: [{ at: 'battleEnd', do: [custom('hagPay')] }] },

  [RELIC]: {
    name: 'Sunken Relic Chest',
    acts: [{ id: 'retrieve', name: 'Retrieve the Sunken Relic Chest', cost: { ap: 2 }, interact: true, harmful: false, if: 'self.hero && self.contests', do: [{ op: 'check', who: 'self', ab: 'DEX',
      pass: [claim(RELIC, { op: 'treasure', n: 1 }, { op: 'table', die: 2, rows: [[1, 1, [{ op: 'treasure', table: 'arcane-scrolls', tier: 1 }]], [2, 2, [{ op: 'treasure', table: 'divine-scrolls', tier: 1 }]]] }, done(RELIC)), gone] }] }],
  },

  [LILY]: {
    name: 'Territorial Lizardfolk Warrior',
    on: [
      { at: 'battleStart', once: 'adventure', do: [{ op: 'zone', at: 'map', where: "fn('here', 'lily', $sq)", name: 'Lily Pad Patch', until: 'adventure', rule: { name: 'Lily Pad Patch', on: [
        ...(['enters', 'moveEnd', 'fell'] as const).map((at) => ({ at, who: 'any' as const, if: `!it.inGroup('${LILY}') && fn('mireWatched', '${LILY}') && treads(self, '${at}')`, do: pounce(LILY) })),
      ] } }] },
      { at: 'zeroAfter', who: 'any', if: `it.inGroup('${LILY}')`, do: [mark('lilyFree')] },
      // What a dead Hero carried is lost (15169), before the Coins of the parties are counted.
      { at: 'died', who: 'any', if: "self.x('pollen') > 0", do: [custom('pollenEat')] },
      { at: 'battleEnd', do: [custom('pollenPay')] },
    ],
    acts: [{ id: 'claim', name: 'Claim the Golden Lily Pollen', cost: { ap: 1 }, interact: true, harmful: false, if: "self.hero && self.contests && scen('lilyFree')", do: [claim(LILY, custom('pollenKeep'), { op: 'grant', to: 'self', until: 'adventure', rule: F('pollen') }, done(LILY)), gone] }],
  },
  [F('pollen')]: {
    name: 'Golden Lily Pollen',
    acts: [{ id: 'eat', name: 'Consume the Golden Lily Pollen', cost: { ap: 1 }, harmful: false, if: "self.x('pollen') > 0", do: [custom('pollenEat'), { op: 'heal', to: 'self', roll: '1d8' }] }],
  },

  [WILLOW]: {
    name: 'Whispering Willows of Despair',
    on: [{ at: 'battleStart', once: 'adventure', do: [{ op: 'zone', at: 'map', where: "fn('here', 'willows', $sq)", name: 'Willows', until: 'adventure', terrain: { type: 1, tags: ['natural'] }, rule: { name: 'Willows', mods: [{ q: 'barred', type: 'hazard', if: 'self.hero' }], on: [
      ...(['enters', 'moveEnd', 'fell', 'actEnd'] as const).map((at) => ({ at, who: 'any' as const, if: `self.hero && fn('treads', self, '${at}')`, do: [{ op: 'check', who: 'self', ab: 'SPI', fail: [{ op: 'damage', to: 'self', roll: '1', type: 'psychic' }], fumble: [{ op: 'cond', to: 'self', c: 'sleeping' }] }] as Op[] })),
    ] } }] }],
    acts: [{ id: 'search', name: 'Search the Willows', cost: { ap: 1 }, interact: true, harmful: false, if: 'self.hero && self.contests', do: [{ op: 'check', who: 'self', ab: 'INT',
      pass: [claim(WILLOW, coins(2)), gone],
      fail: [SAPPED, { op: 'grant', to: 'self', until: 'roundEnd', rule: { name: 'Unmended', mods: [{ q: 'noHeal' }] } }] }] }],
  },

  [GLYPH]: {
    name: 'Glyph of a Thousand Bites',
    on: [{ at: 'enters', who: 'any', within: 1, inside: true, once: 'adventure', if: "!o('spent') && strides()", do: [{ op: 'object', how: 'set', x: { spent: 1 } }, { op: 'damage', to: 'self', roll: '(min(apl, 4))d8', type: 'piercing' }, gone] }],
    acts: [{ id: 'neutralize', name: 'Neutralize the Glyph', cost: { ap: 1 }, interact: true, reach: 2, harmful: false, if: "self.hero && self.contests && !o('spent')", do: [{ op: 'check', who: 'self', ab: 'INT', about: 'hazard', pass: [claim(GLYPH, coins(3)), gone] }] }],
  },

  [GAS]: {
    name: 'Marsh Gas Seep',
    on: [
      { at: 'destroyed', do: [amber("fn('blow')"), ...BOOM] },
      // 11910: a Burning combatant, a lit Torch, or a lit Lantern that comes within 2".
      { at: 'enters', who: 'any', within: 2, inside: true, if: "strides() && (self.burning || lit(self) == 'gear.torch' || lit(self) == 'gear.lantern')", do: [amber('self.side'), ...BOOM.slice(0, 1), gone, ...BOOM.slice(1)] },
    ],
  },

  [HOARD]: {
    name: 'Ancient Crocodile\'s Hoard',
    on: [
      { at: 'battleStart', once: 'adventure', do: [custom('submerge', { id: HOARD }), custom('guard', { id: HOARD }),
        { op: 'each', of: '$guard', do: [{ op: 'cond', to: 'tgt', c: 'hidden', until: 'adventure' }, { op: 'grant', to: 'tgt', until: 'adventure', rule: F('lurker') }] },
        { op: 'zone', at: 'map', where: "fn('here', 'hoard', $sq)", name: 'Deep Water of the Hoard', until: 'adventure', rule: { name: 'Deep Water of the Hoard', on: (['enters', 'moveEnd', 'fell'] as const).map((at) => ({ at, who: 'any' as const, if: `self.hero && fn('mireWatched', '${HOARD}') && treads(self, '${at}')`, do: pounce(HOARD) })) } }] },
      { at: 'actEnd', who: 'any', if: 'self.hero', do: [custom('lingerAt', { key: 'nest' }), { op: 'if', if: "self.x('linger') >= 2", then: pounce(HOARD) }] },
    ],
    acts: [{ id: 'search', name: 'Search the Nest', cost: { ap: 1 }, interact: true, harmful: false, if: 'self.hero && self.contests', do: [{ op: 'check', who: 'self', ab: 'INT', pass: [claim(HOARD, coins(4), { op: 'item', to: 'self', e: 'wpn.*' }), gone] }] }],
  },
  [F('lurker')]: {
    name: 'Lurking in Deep Water',
    mods: [{ q: 'stayHidden', if: "e('kind') == 'cover' && terrain(self, 'deep')" }],
  },

  [BEACON]: {
    name: 'Bog Beacon\'s Curse/Boon',
    acts: [{ id: 'light', name: 'Commune with the Bog Beacon', cost: { ap: 2 }, interact: true, harmful: false, if: 'self.hero && self.contests', do: [{ op: 'check', who: 'self', ab: 'SPI',
      pass: [{ op: 'choose', title: 'Which Swamp Boon?', opts: [
        { label: 'Ignore water until the end of the next round', do: [{ op: 'grant', to: 'self', until: 'nextRoundEnd', rule: { name: 'Water Boon', mods: [{ q: 'ignoreTerrain', v: 'water' }] } }] },
        { label: 'Resistant to poison damage', do: [{ op: 'grant', to: 'self', until: 'adventure', rule: { name: 'Poison Boon', mods: [{ q: 'resist', v: 'poison' }] } }] },
        { label: 'Heal 2d6 HP', do: [{ op: 'heal', to: 'self', roll: '2d6' }] },
      ] }, claim(BEACON, coins(3))],
      fail: [SAPPED],
      // D-847: a natural 1 is a failure too (523).
      fumble: [SAPPED, { op: 'cond', to: 'self', c: 'poisoned', d: 4 },
        { op: 'arrive', random: { maxLvl: 'max(1, apl / 2)' }, at: 'self', within: 4, else: [{ op: 'arrive', units: [{ m: 'mon.bogling' }], at: 'self', within: 4 }] }] }, gone] }],
  },
};

Object.assign(OPS!, {
  markSelf(g: G, f: Frame) { const u = g.s.units[c_(f).self]; g.drop(); facts(g.s).cursed = u.id + 1; },
  /** 11852: each Crocodile that this Hero has come within 3" of by a Move or a Shift of their own (R-207), in half inches. */
  near(g: G, f: Frame) { const s = g.s, c = c_(f), u = s.units[c.self], a = f.v.a as { id: string }; g.pop({ names: { near: guards(s, a.id).filter((x) => dist(s, u, x) <= 6).map((x) => x.id) } }); },
  /** 11915: the Crocodile begins in the Deep Water, also when something else had taken the room there while the board was laid out. */
  submerge(g: G, f: Frame) {
    const s = g.s, a = f.v.a as { id: string }, w = s.map.w, nest = objAt(s, 'nest').sq;
    g.drop();
    for (const u of guards(s, a.id)) {
      const close = (q: Sq): boolean => feet(q).some((y) => inches(s, y, nest) <= 3);
      const feet = (q: Sq): Sq[] => [q, q + 1, q + w, q + w + 1], wet = (q: Sq): boolean => feet(q).every((x) => listed(s, 'hoard').includes(x)) && close(q);
      if (wet(u.sq)) continue;
      const near = (ok: (q: Sq) => boolean): Sq | undefined => nearestPlaces(grid(s), occ(s), u.sz, { sq: nest, sz: 1 }, { u: u.id, ok })[0];
      const q = near(wet) ?? near((x) => close(x) && feet(x).every((y) => grid(s).type[y] < 2));
      if (q === undefined) continue;
      if (!wet(q)) lagoon({ s, g } as Pick<Setup, 's' | 'g'>, q);
      putAt(g, u, q, 'setup');
    }
  },
  sink(g: G, f: Frame) { const a = f.v.a as { key: string }, o = g.s.objs.find((x) => x.key === a.key); g.drop(); if (o && !o.gone) { o.gone = true; moved(g.s); touch(g.s); g.emit('note', { k: 'sunk', obj: o.id }); } },
  pole(g: G, f: Frame) { const u = g.s.units[c_(f).self]; g.drop(); facts(g.s)[`pole${u.side}`] = 1; },
  /** Before the Check at the first Fetish it changes nothing: "then" (R-234). */
  stray(g: G, f: Frame) { const u = g.s.units[c_(f).self]; g.drop(); if (((facts(g.s).hagKnew ?? []) as number[]).includes(u.side)) facts(g.s)[`hagStray${u.side}`] = 1; },
  knows(g: G, f: Frame) { const u = g.s.units[c_(f).self]; g.drop(); const l = (facts(g.s).hagKnew ?? []) as number[]; if (!l.includes(u.side)) facts(g.s).hagKnew = [...l, u.side]; },
  /** 11919: how many activations of theirs in a row have ended within 2" of the Nest. */
  lingerAt(g: G, f: Frame) {
    const s = g.s, u = s.units[c_(f).self], o = s.objs.find((x) => x.key === (f.v.a as { key: string }).key);
    g.drop();
    const in2 = !!o && objCells(o).some((p) => inchTo(s, u, p) <= 2);
    (u.x ??= {}).linger = in2 ? Number(u.x.linger ?? 0) + 1 : 0;
  },
});

/* ------------------------------------------------------------- the objectives */

/** What the rival wants: each thing of this objective that can still be used. */
const goals = (id: string, n: number) => (j: J): Goal[] => j.s.objs.filter((o) => o.x?.sec === id && !o.gone && o.held < 0 && !o.x.spent && (o.acts?.length || o.x.carry)).map((o) => (o.x?.carry && o.cv ? { k: 'carry' as const, obj: o.id, worth: o.cv } : { k: 'use' as const, obj: o.id, worth: n * j.coin }));
const kills = (id: string, n: number) => (j: J): Goal[] => guards(j.s, id).map((u) => ({ k: 'kill' as const, u: u.id, worth: n * j.coin }));
type Place = NonNullable<SecondaryDef['place']>[number];
/** One marker with acts. */
const marker = (id: string, key: string, name: string, spot: SpotSpec, does: string[], more: Record<string, unknown> = {}): Place => ({ key, what: /^(the|an?) /.test(name) ? name : `the ${name}`, spot, obj: { kind: 'marker', name, acts: does.map((a) => `${id}#act.${a}`), ...more } });
const beasts = (key: string, what: string, spot: SpotSpec, m: string, name: string, awake: boolean, n?: string): Place => ({ key, what, spot, ...(n ? { n } : {}), group: { name, awake, units: [{ m, n: 1 }] } });

/** 11873: the two squares of the Ruin Fragment. */
function fragment(s: State, q: Sq): Sq[] {
  const full = occupied(s), l = near8(s, q).filter((p) => !full.has(p)), next = [q + 1, q - 1, q + s.map.w, q - s.map.w];
  return [q, next.find((p) => l.includes(p) && tagged(s, p, TAG.shallow | TAG.deep)) ?? l.find((p) => grid(s).type[p] < 2) ?? near8(s, q)[0]];
}
/** What a marker takes up with the ground about it. */
const wide = (w: number, h: number): Pick<SpotSpec, 'covers'> => ({ covers: (s, q) => block(s, q, w, h) });

const secondaries: SecondaryDef[] = [
  { id: LEECH, rules: [LEECH], place: [marker(LEECH, 'shallows', 'the Leech-Infested Shallows', { on: 'shallow', ...wide(3, 3) }, [])],
    prepare: (a, sq, lies) => { const l = ground(a, sq.shallows, 3, 3, 'shallows', lies?.shallows); flood(a, l, false); cover(a, 'shallows', l); }, goals: goals(LEECH, 0) },
  // 11812: in Deep Water, beside the bank.
  { id: IDOL, place: [marker(IDOL, 'idol', 'Idol', { on: 'deep', test: (s, q) => near8(s, q).some((n) => !tagged(s, n, TAG.deep | TAG.shallow) && grid(s).type[n] < 2) }, ['retrieve'])],
    prepare: (a, sq) => pond(a, sq.idol, true), reserve: 1, goals: goals(IDOL, 7) },
  { id: WISP, rules: [WISP], place: [beasts('wisp', 'the Will-o\'-Wisp', { max: [['edge', 0]] }, 'mon.will-o-wisp', 'Will-o\'-Wisp', true)],
    prepare: (a, sq) => {
      const { w, h } = a.s.map, x = sq.wisp % w, y = (sq.wisp / w) | 0;
      // The opposite side from the edge that the Wisp starts on.
      const d = [y, w - 1 - x, h - 1 - y, x], e = d.indexOf(Math.min(...d)), at = e === 0 ? (h - 1) * w + x : e === 1 ? y * w : e === 2 ? x : y * w + w - 1;
      a.add({ at, key: 'light', kind: 'marker', name: 'Flickering Light', x: { pass: true, sec: WISP } });
    }, goals: kills(WISP, 2) },
  { id: TAR, rules: [TAR], place: [marker(TAR, 'bone', 'Fossilized Bone', { on: 'open', min: [['edge', 3]], ...wide(2, 2) }, ['take'])],
    prepare: (a, sq, lies) => { const l = ground(a, sq.bone, 2, 2, 'tar', lies?.bone); cover(a, 'bone', l); }, goals: goals(TAR, 4) },
  { id: MAZE, rules: [MAZE], place: [marker(MAZE, 'pack', 'Lost Explorer\'s Pack', { on: 'open', min: [['edge', 4]], ...wide(4, 6) }, ['take'])],
    prepare: (a, sq, lies) => { ground(a, sq.pack, 4, 6, 'maze', lies?.pack); }, goals: goals(MAZE, 3) },
  { id: HUT, place: [marker(HUT, 'hut', 'Hut', { on: 'open', min: [['edge', 2]], ...wide(2, 2) }, ['search'])],
    prepare: (a, sq, lies) => cover(a, 'hut', lies?.hut ?? block(a.s, sq.hut, 2, 2)), reserve: 1, goals: goals(HUT, 1) },
  // 11841, D-840: the party that rolled it designates the water (11181), and the Bundle lies within 3" of it.
  { id: CURSE, rules: [CURSE], place: [{ key: 'drowned-water', what: 'the Shallow Water of the Drowned Spirit', spot: { of: (s) => Array.from({ length: s.map.w * s.map.h }, (_, q) => q).filter((q) => tagged(s, q, TAG.shallow)) } },
    marker(CURSE, 'bundle', 'Sacred Reed Bundle', { test: (s, q) => { const l = body(s, named(s, 'drowned-water'), TAG.shallow); return !l.length || l.some((p) => inches(s, q, p) <= 3); } }, ['find'], { carry: `${CURSE}#act.find` })],
    prepare: (a, sq) => {
      let l = sq['drowned-water'] === undefined ? [] : body(a.s, sq['drowned-water'], TAG.shallow);
      if (!l.length) { l = block(a.s, sq.bundle, 2, 2); flood(a, l, false); }
      facts(a.s).drowned = l;
    },
    // 11843: an ally with the Bundle, beside the cursed Hero.
    goals: (j, side) => {
      const i = Number(facts(j.s).cursed ?? 0) - 1, u = j.s.units[i], o = j.obj('bundle');
      if (i < 0 || !o || o.gone || facts(j.s).lifted || u.side !== side || u.at !== 'in') return [];
      return (o.held < 0 ? j.heroes(side).filter((h) => h.at === 'in' && h.id !== i).map((h) => h.id) : j.s.units[o.held].side === side && o.held !== i ? [o.held] : [])
        .map((who) => (o.held < 0 ? { k: 'use' as const, obj: o.id, who, worth: 5 * j.coin } : { k: 'use' as const, u: i, act: `${F('drowned')}#act.lift`, who, worth: 5 * j.coin }));
    }, late: (j) => !!lifted(j.s) },
  // The marker keeps its squares to itself (1325), so that no Crocodile is laid on the Eggs.
  { id: NEST, rules: [NEST], place: [marker(NEST, 'eggs', 'Crocodile Eggs', { min: [['edge', 4]], ...wide(2, 2) }, ['claim'], { x: { pass: false } }),
    beasts('croc', 'a Crocodile', { size: 2, max: [['eggs', 3]] }, 'mon.crocodile', 'Guardian Crocodile', false, '1 + (apl >= 4)')],
    prepare: (a, sq, lies) => cover(a, 'eggs', lies?.eggs ?? block(a.s, sq.eggs, 2, 2)), goals: (j, _side) => [...goals(NEST, 6)(j), ...kills(NEST, 1)(j)] },
  { id: RUIN, rules: [RUIN], place: [marker(RUIN, 'ruin', 'Ruin Fragment', { on: 'shallow deep', covers: fragment }, ['haul'])],
    prepare: (a, sq, lies) => {
      const [q, second] = lies?.ruin ?? fragment(a.s, sq.ruin);
      pond(a, q, false, TAG.shallow | TAG.deep); flood(a, [q, second], false); cover(a, 'ruin', [q, second]);
    }, goals: goals(RUIN, 3) },
  { id: POLE, place: [marker(POLE, 'pole', 'Offering Pole', { min: [['edge', 4]] }, ['take', 'leave'])], goals: goals(POLE, 1) },
  { id: CORPSE, rules: [CORPSE], place: [marker(CORPSE, 'corpse', 'Bloated Corpse', { on: 'shallow deep' }, ['search'])],
    prepare: (a, sq) => pond(a, sq.corpse, false, TAG.shallow | TAG.deep), goals: goals(CORPSE, 1) },
  { id: FEVER, rules: [FEVER], goals: (j) => j.s.objs.filter((o) => o.x?.sec === FEVER && !o.gone).map((o) => ({ k: 'use' as const, obj: o.id, worth: 2 * j.coin })) },
  { id: HAG, rules: [F('false-trail')], place: ([['fetish1', 'the first Fetish', { first: 1 }], ['fetish2', 'the second Fetish', {}], ['fetish3', 'the third Fetish', {}], ['treasure', 'the Treasure', { end: 1 }]] as const).map(([key, what, x], i, l): Place => ({ key, what, spot: i ? { min: [[l[i - 1][0], 3]], max: [[l[i - 1][0], 5]] } : { min: [['edge', 6]] },
    obj: { kind: 'marker', name: key === 'treasure' ? 'Treasure' : `Fetish ${i + 1}`, rule: HAG, acts: key === 'treasure' ? [] : [`${HAG}#act.read`], x: { pass: true, ...x } } })), reserve: 1,
    late: (j) => hagWinner(j.s) >= 0, goals: goals(HAG, 1) },
  { id: RELIC, place: [marker(RELIC, 'relic', 'Sunken Relic Chest', { on: 'deep' }, ['retrieve'])], prepare: (a, sq) => pond(a, sq.relic, true), goals: goals(RELIC, 3) },
  { id: LILY, rules: [LILY], place: [marker(LILY, 'lily', 'Lily Pads', { min: [['edge', 4]], ...wide(4, 4) }, ['claim']), beasts('warrior', 'the Lizardfolk Warrior', { max: [['lily', 2]] }, 'mon.lizardfolk-warrior', 'Territorial Lizardfolk', true)],
    prepare: (a, sq, lies) => { const l = ground(a, sq.lily, 4, 4, 'lily', lies?.lily); cover(a, 'lily', l); }, goals: (j) => [...(j.n('lilyFree') ? goals(LILY, 5)(j) : []), ...kills(LILY, 5)(j)] },
  { id: WILLOW, rules: [WILLOW], place: [marker(WILLOW, 'willows', 'Willows', { on: 'open', min: [['edge', 3]], ...wide(3, 3) }, ['search'])],
    prepare: (a, sq, lies) => { const l = ground(a, sq.willows, 3, 3, 'willows', lies?.willows); cover(a, 'willows', l); }, goals: goals(WILLOW, 2) },
  { id: GLYPH, place: [marker(GLYPH, 'glyph', 'Glyph', { on: 'shallow', min: [['edge', 2]] }, ['neutralize'], { rule: GLYPH })], prepare: (a, sq) => pond(a, sq.glyph, false), goals: goals(GLYPH, 3) },
  { id: GAS, place: [{ key: 'seep', n: 3, what: 'a Gas Seep', spot: { min: [['seep', 4]] }, obj: { kind: 'gas', name: 'Gas Seep', hp: 1, av: 0, rule: GAS } }],
    goals: (j) => (j.s.parties.some((p) => p?.coins.some((c: { ent?: string }) => c.ent === GAS)) ? [] : j.s.objs.filter((o) => o.x?.sec === GAS && !o.gone && o.body?.length).map((o) => ({ k: 'kill' as const, u: o.body![0], worth: 3 * j.coin }))) },
  // The Nest keeps its square to itself (1325), so that the Crocodile is laid in the water beside it.
  { id: HOARD, rules: [HOARD], place: [marker(HOARD, 'nest', 'Nest', { min: [['edge', 3]], test: (s, q) => near8(s, q).some((n) => tagged(s, n, TAG.deep)) && !tagged(s, q, TAG.deep) }, ['search'], { x: { pass: false } }),
    beasts('croc', 'the Crocodile', { size: 2, on: 'deep', max: [['nest', 3]] }, 'mon.crocodile', 'Ancient Crocodile', false)],
    prepare: (a, sq) => {
      // Where the Crocodile will be laid.
      const s = a.s, w = s.map.w, q = roomNear(s, sq.croc, 2, 3, []) ?? sq.croc;
      lagoon(a, [q, q + 1, q + w, q + w + 1].some((x) => inches(s, x, sq.nest) <= 3) ? q : placesWithin(s, sq.nest, 2, 3)[0] ?? q);
    }, goals: (j) => [...goals(HOARD, 4)(j), ...kills(HOARD, 1)(j)] },
  { id: BEACON, place: [marker(BEACON, 'beacon', 'Bog Beacon', { on: 'island' }, ['light'])],
    prepare: (a, sq) => { if (!a.s.map.features.some((f) => f.sem?.includes('island') && f.cells.includes(sq.beacon))) flood(a, near8(a.s, sq.beacon).filter((q) => !a.s.objs.some((o) => o.sq === q)), false); }, reserve: 1, goals: goals(BEACON, 3) },
];

export default {
  batch: 'sec-mire',
  source: '11905-12028',
  secondaries,
  specs,
  ops: OPS,
  fns: FNS,
  numbers: {
    [LEECH]: '2 x the unit is the Reward; the two Leeches are those of 11809.',
    [TAR]: 'The Tar Pit stands at least 3" from the edge, so that it lies in the open.',
    [HUT]: 'within 1.5 is "adjacent", with the diagonal squares (469).',
    [NEST]: 'Lines 11849 and 11852.',
    [WISP]: 'Line 11820.',
    [HAG]: 'Lines 11877 and 11881. 1.5": adjacent, a diagonal included (R-234).',
    [RUIN]: 'Lines 11855 and 11856: the second successful Check.',
    [GLYPH]: 'Line 11906: 1d8 per APL, to a maximum of 4d8.',
    [F('strange-potion')]: 'Line 11837: the potions.',
    [F('pollen')]: 'Line 11893.',
  },
} satisfies ScenarioFile;
