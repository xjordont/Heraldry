// The twenty Secondary Objectives of the Ashlands (11312-11440). Their Monsters are those of the bestiary, so there is no effects file.
//
// As in sec-greenmark.scn.ts: each entry is one SecondaryDef and one rule under its ledger id, so that the Coins which it pays count for the entry
// (14841). A rule that an object carries speaks from the object. Reward Claims (11193): once across all parties, unless a limit is printed.
import { C } from '../engine/content.ts';
import { OPS as FRAMES, take, type G } from '../engine/core.ts';
import '../engine/hp.ts';
import type { ECtx } from '../engine/expr.ts';
import { ctx, type Ctx } from '../engine/flow.ts';
import { cellsOf, distHalf, level } from '../engine/geom.ts';
import { mayContest } from '../engine/object.ts';
import { human } from '../engine/unit.ts';
import { moved, sum, touch } from '../engine/query.ts';
import { placeAt, sqOf } from '../engine/place.ts';
import { besideObj, cells, G2, objCells, surface } from '../engine/space.ts';
import { terrKeyOf } from '../engine/geom.ts';
import { lasting } from '../engine/setup.ts';
import type { Frame, Obj, Op, RuleSpec, Sq, State, Uid, Unit } from '../engine/types.ts';
import { placesOf, spots } from './placing.ts';
import type { Late } from './arrivals.ts';
import { value } from './objects.ts';
import type { ScenarioFile, SecondaryDef } from './types.ts';
import type { Setup } from './setup.ts';
import type { J } from './judge.ts';

const ID = (k: string): string => `sec.ashlands.${k}`;
const RELIC = ID('warm-reliquary'), CHAMBER = ID('sealed-sarcophagus-chamber'), STATUE = ID('animated-statue-hazard'), PLATE = ID('pressure-plate-alarm'), MURAL = ID('prophetic-mural-fragment');
const URN = ID('rigged-offering-urn'), GRAVE = ID('restless-grave-spirit'), ORACLE = ID('oracle-heads-cryptic-clue'), GEAR = ID('scattered-legionnaires-gear'), LEVERS = ID('twin-levers-puzzle');
const VULTURE = ID('vultures-prize'), BELL = ID('the-bell-beneath'), PEDESTAL = ID('rigged-pedestal'), PILE = ID('illusory-treasure-pile'), STONE = ID('sand-covered-map-stone');
const SKULL = ID('resonant-crystal-skull'), RIDDLE = ID('tomb-guardians-test'), TOMB = ID('haunted-sarcophagus'), OBELISK = ID('weathered-obelisk-of-omens'), BURIAL = ID('sudden-sand-burial');
const FX = (k: string): string => `fx.sec-ashlands.${k}`;
const HEARD = 'mon.the-voice-beneath-the-bells.heard-the-song';

const coins = (n: number): Op => ({ op: 'coins', n: `${n} * coin` });
const claim = (key: string, ...more: Op[]): Op => ({ op: 'claim', key, do: more });
const custom = (fn: string, a?: Record<string, string | number>): Op => ({ op: 'custom', fn: `ash.${fn}`, ...(a ? { a } : {}) });
const done = (id: string): Op => custom('done', { id });
const mark = (k: string, v = 1): Op => custom('mark', { k, v });
const fact = (x: Record<string, number | string>): Op => ({ op: 'object', how: 'set', x });
const gone: Op = { op: 'object', how: 'remove' };
/** 11331, 11419: the Guardian by APL, beside the object, Awake (arrive) and hostile. */
const guardian = (key: string, cv: boolean): Op[] => ([['mon.undead-warrior', 'apl <= 2'], ['mon.stone-sentinel', 'apl >= 3 && apl <= 5'], ['mon.iron-golem', 'apl >= 6']] as const)
  .map(([m, when]): Op => ({ op: 'arrive', key, units: [{ m }], at: 'obj', within: 'adj', ...(cv ? { cv: true } : {}), if: when }));

/* ------------------------------------------------------------------- handlers */

const c_ = (f: Frame): Ctx => f.v.c as Ctx;
const me = (g: G, f: Frame): Unit => g.s.units[c_(f).self];
const scen = (s: State): Record<string, unknown> => s.scen as Record<string, unknown>;
const run = (g: G, self: Uid, path: string): void => { g.push('prog', { c: ctx({ self, tgt: self, by: self, own: self, ent: path.split('#')[0] }), ps: [{ p: path, i: 0 }] }); };
const find = (s: State, key: string): Obj | undefined => s.objs.find((o) => o.key === key && !o.gone);
/** Beside it (935, 961) from where they are, or from a square that they were moved through. */
const adjacent = (s: State, u: Unit, o: Obj, q = u.sq): boolean => besideObj(s, q === u.sq ? u : { ...u, sq: q, z: level(G2(s), q, u.sz) }, o);
const conscious = (u: Unit): boolean => u.at === 'in' && u.hp > 0;
/** Does a spirit of the Grave still wait for room (11037)? */
const spiritWaits = (s: State): boolean => ((s.scen.$late ?? []) as unknown as Late[]).some((x) => x.d?.key === 'ash-spirit');
const resting = (s: State) => s.groups.filter((x) => !x.awake && x.units.some((i) => s.units[i].at === 'in' && s.units[i].hp > 0 && !s.units[i].still));
/** What the Oracle Head can still tell this party. Asked again it names something else: only the Coins are paid once (11193). */
const asked = (s: State, side: number): { hidden: Obj[]; groups: State['groups'] } => ({
  hidden: s.parties[1] ? s.objs.filter((o) => !o.gone && o.secret !== undefined && !(o.known ?? []).includes(side as 0)) : [],
  groups: resting(s).filter((x) => !((scen(s).ashTold ?? []) as string[]).includes(`${side}:${x.n}`)),
});
const lend = (g: G, u: Unit, n: number): void => { u.luck += n; g.emit('luck', { u: u.id, was: u.luck - n, now: u.luck }); };

/** 11384: the point is good for an Injuries Roll too, where the engine asks nothing (2.10 has no Luck there). As 15313 does it in the campaign. */
let wrapped = false;
function openInjuries(): void {
  if (wrapped) return;
  wrapped = true;
  const roll = FRAMES.injury;
  FRAMES.injury = (g, f) => {
    const u = g.s.units[f.v.u as number];
    // The frame's step is left alone: the campaign wraps the same handler for 15313, and asks its own question by it.
    if (f.v.bell === undefined) {
      if (f.step !== 0 || !u.x?.bellLuck || u.x.bellSpent) return roll(g, f);
      u.x.bellSpent = 1;
      f.v.bell = g.d(20, 'Injuries Roll');
      const n = Math.max(1, Math.min(20, (f.v.bell as number) + sum(g.s, 'custom', u.id, { e: { k: 'injury' } }) + Number(u.x.injuryMod ?? 0)));
      return g.ask(u.side as 0 | 1, 'pick', u.id, `${u.name}, Injuries Roll: ${n}, ${C.name(`inj.${n}`)}.`, [{ id: 'yes', label: 'Spend the Luck Point of the Bell and reroll' }, { id: 'no', label: 'Keep it' }], { ent: BELL });
    }
    if (f.v.bell === 0) return roll(g, f);
    const a = take(f) as string[] | undefined, nat = a?.[0] === 'yes' ? g.d(20, 'Injuries Roll (Luck)') : (f.v.bell as number), own = g.d;
    f.v.bell = 0;
    let used = false;
    g.d = (...x: Parameters<G['d']>) => { if (used) return own.apply(g, x); used = true; return nat; };
    try { return roll(g, f); } finally { delete (g as { d?: unknown }).d; }
  };
}
openInjuries();

const OPS: ScenarioFile['ops'] = {
  'ash.mark'(g, f) { const a = f.v.a as { k: string; v: number }; g.drop(); scen(g.s)[a.k] = a.v === -1 ? g.s.round : a.v; },
  /** A Reward that is no Coins completes its objective (14841). */
  'ash.done'(g, f) { const a = f.v.a as { id: string }; g.drop(); ((scen(g.s).$sec ??= {}) as Record<string, number>)[a.id] = 1; },
  /** 11319: unopened at the end, the Reliquary goes to the Town Phase, to be sold. */
  'ash.sale'(g, f) {
    const u = me(g, f); g.drop();
    if (u.side === 2 || u.at === 'dead') return;
    lasting(g.s, { side: u.side as 0, u: u.id, ent: RELIC, name: 'Warm Reliquary', kind: 'secondary', goods: { n: value(g.s, '4 * coin') } });
  },
  /** 11326: 1d2 of them, each on a free square of the chamber. They are $c1 and $c2. */
  'ash.inside'(g) {
    const s = g.s, o = find(s, 'sealed-door')!;
    const free = objCells(o).filter((q) => !s.units.some((u) => u.at === 'in' && cells(s, u).includes(q))), n = g.roll(2, 'Undead Warriors inside');
    g.pop({ names: { c1: placeAt(free[0] ?? -1), c2: n > 1 ? placeAt(free[1] ?? -1) : -1 } });
  },
  /** 11337: the plate under whoever has moved, or one that forced movement has carried them across (1359, R-327). One use. Its square is $at. */
  'ash.plate'(g, f) {
    const s = g.s, u = me(g, f), e = c_(f).e, way = e?.kind === 'forced' && Array.isArray(e.trail) ? (e.trail as Sq[]).slice(1) : [u.sq];
    const under = way.flatMap((q) => cellsOf(s.map.w, q, u.sz));
    // Whoever is in the air touches nothing.
    const o = u.z > surface(s, u) ? undefined : s.objs.find((x) => x.kind === 'plate' && !x.gone && under.includes(x.sq));
    if (!o) return g.pop({ names: { at: -1 } });
    o.gone = true; scen(s).ashAlarm = 1; moved(s); touch(s);
    g.emit('note', { k: 'text', u: u.id, text: 'A Pressure Plate sounds the alarm!', ent: PLATE });
    g.pop({ names: { at: placeAt(o.sq) } });
  },
  /** 11362: one question in competitive play (R-221), and otherwise one Resting Group. */
  'ash.oracle'(g, f) {
    const s = g.s, u = me(g, f), side = u.side as 0 | 1;
    const { hidden, groups } = asked(s, side);
    const tell = (id: string): void => {
      const [k, n] = id.split(':');
      if (k === 'o') { const o = s.objs[Number(n)]; o.known = [...(o.known ?? []), side]; touch(s); g.emit('note', { k: 'text', u: u.id, side, only: side, text: `The Oracle Head shows you the hidden face of ${o.name}: ${o.secret}.`, ent: ORACLE }); return; }
      const x = s.groups[Number(n) - 1];
      ((scen(s).ashTold ??= []) as string[]).push(`${side}:${x.n}`);
      g.emit('note', { k: 'text', u: u.id, side, only: side, group: x.n, text: `The Oracle Head names the ${x.name}: ${x.units.filter((i) => s.units[i].at === 'in' && s.units[i].hp > 0).map((i) => s.units[i].name).join(', ')}.`, ent: ORACLE });
    };
    if (f.step === 0) {
      const l = [...hidden.map((o) => ({ id: `o:${o.id}`, label: `The hidden face of ${o.name}` })), ...groups.map((x) => ({ id: `g:${x.n}`, label: `The Resting ${x.name}` }))];
      if (!l.length) return g.drop();
      f.step = 1;
      return g.ask(side, 'pick', u.id, 'What do you ask the Oracle Head?', l, { ent: ORACLE });
    }
    const a = take(f) as string[];
    g.drop();
    tell(a[0]);
  },
  /** 11374: both levers, one party, one round: the compartment is midway between them. */
  'ash.levers'(g, f) {
    const s = g.s, u = me(g, f), a = find(s, 'lever1'), b = find(s, 'lever2'), w = s.map.w;
    const pulled = (o?: Obj): boolean => !!o && o.x?.[`p${u.side}`] === s.round;
    if (scen(s).ashComp || !pulled(a) || !pulled(b)) return g.pop({ names: { mid: -1 } });
    scen(s).ashComp = 1;
    const mid = Math.floor((((a!.sq / w) | 0) + ((b!.sq / w) | 0)) / 2) * w + Math.floor(((a!.sq % w) + (b!.sq % w)) / 2);
    g.pop({ names: { mid: placeAt(mid) } });
  },
  /** 11377: an open square, by Random Determination. Its square is $at. */
  'ash.openSpot'(g) {
    const l = spots(g.s, { on: 'open' });
    g.pop({ names: { at: l.length ? placeAt(l[g.rd(l.length, 'where the Fallen Adventurer lies')]) : -1 } });
  },
  /** R-229: whoever stands beside the marker when it appears has reached it. Of two parties the winner of the Initiative comes first (1151), and of one party its player says who (1158). */
  'ash.already'(g, f) {
    const s = g.s, o = find(s, 'fallen');
    if (f.step === 0) {
      const l = o ? s.units.filter((x) => x.kind === 'hero' && conscious(x) && mayContest(s, x) && adjacent(s, x, o)) : [];
      const first = l.filter((x) => x.side === (l.some((y) => y.side === s.init) ? s.init : l[0].side));
      if (first.length > 1 && human(first[0].side)) { f.step = 1; return g.ask(first[0].side as 0, 'pick', first[0].id, 'Who reaches the Fallen Adventurer?', first.map((x) => ({ id: String(x.id), label: x.name })), { ent: VULTURE }); }
      g.drop();
      if (first.length) run(g, first[0].id, `${VULTURE}#on.2.do`);
      return;
    }
    const a = take(f) as string[];
    g.drop();
    run(g, Number(a[0]), `${VULTURE}#on.2.do`);
  },
  'ash.reach'(g, f) { const u = me(g, f); g.drop(); if (find(g.s, 'fallen')) run(g, u.id, `${VULTURE}#on.2.do`); },
  /** 11412: the Coins of the Skull, and whose they are. */
  'ash.skull'(g, f) { const u = me(g, f); g.drop(); if (!scen(g.s).ashSkull && u.x?.ashHum) run(g, u.id, `${SKULL}#on.2.do`); },
  'ash.hum'(g, f) {
    const s = g.s, u = me(g, f), o = find(s, 'skull'), a = f.v.a as { on: number };
    g.drop();
    if (a.on && o && distHalf(s.map.w, u.sq, u.sz, o.sq, 1) <= 6) (u.x ??= {}).ashHum = 1; else if (u.x?.ashHum) delete u.x.ashHum;
  },
  /** 11384: u.x.bellLuck: the Hero holds the point. bellSpent: the first roll that it is good for has come. */
  'ash.lend'(g, f) {
    const u = me(g, f); g.pop();
    if (!u.x?.bellLuck || u.x.bellSpent) return;
    lend(g, u, 1);
    Object.assign(u.x, { bellSpent: 1, bellLent: u.luck });
  },
  'ash.back'(g, f) {
    const u = me(g, f), n = u.x?.bellLent; g.pop();
    if (n === undefined) return;
    delete u.x!.bellLent;
    if (u.luck >= Number(n)) lend(g, u, -1);
  },
  'ash.bellLuck'(g, f) { const u = me(g, f); g.drop(); Object.assign((u.x ??= {}), { bellLuck: 1 }); },
  /** 11407: the Secret Exit is for one party's Heroes: at least 8" from every deployment zone. */
  'ash.exitFound'(g) { g.drop(); },
};

const FNS: ScenarioFile['fns'] = {
  /** R-229: beside the Fallen Adventurer, or in its square. */
  'ash.beside': (c: ECtx) => { const o = find(c.s, 'fallen'); return o && adjacent(c.s, c.s.units[c.self], o) ? 1 : 0; },
  /** The same for a push, a pull, or a slide, on the way or at its end. */
  'ash.brushed': (c: ECtx) => { const o = find(c.s, 'fallen'), u = c.s.units[c.self], trail = (c.e?.trail as number[] | undefined) ?? []; return o && [...trail.slice(1), u.sq].some((q) => adjacent(c.s, u, o, q)) ? 1 : 0; },
  /** The party that dealt the blow, or -1. */
  'ash.blow': (c: ECtx) => { const u = c.by >= 0 ? c.s.units[c.by] : undefined; return u && u.side !== 2 ? u.side : -1; },
  /** Is a Monster of the grave still up? */
  /** 11354: not dealt with yet: one stands on the battlefield, or still waits for room (11037). */
  'ash.spiritUp': (c: ECtx) => (spiritWaits(c.s) || c.s.groups.some((x) => x.x?.sent === 'ash-spirit' && x.units.some((i) => c.s.units[i].at === 'in' && c.s.units[i].hp > 0)) ? 1 : 0),
  /** 11362: is there anything that the Oracle Head can still tell this party? */
  'ash.clue': (c: ECtx) => { const x = asked(c.s, c.s.units[c.self].side); return x.hidden.length + x.groups.length > 0 ? 1 : 0; },
  'ash.exitSq': (c: ECtx, at: number) => {
    const s = c.s, { w, h } = s.map, q = sqOf(at), x = q % w, y = (q / w) | 0;
    if (x > 0 && y > 0 && x < w - 1 && y < h - 1) return 0;
    const zone = placesOf(s, 'zone');
    return zone.every((z) => Math.hypot((z % w) - x, ((z / w) | 0) - y) >= 8) ? 1 : 0;
  },
  'ash.anyExit': (c: ECtx) => { const { w, h } = c.s.map; for (let q = 0; q < w * h; q++) if (FNS!['ash.exitSq'](c, q as never)) return 1; return 0; },
  /** Did a push, a pull, or a slide bring them within so many half inches of this thing, or through there? */
  'ash.trod': (c: ECtx, key: string, r: number) => {
    const o = find(c.s, key), u = c.s.units[c.self], trail = (c.e?.trail as number[] | undefined) ?? [];
    return o && [...trail.slice(1), u.sq].some((q) => distHalf(c.s.map.w, q, u.sz, o.sq, 1) <= r) ? 1 : 0;
  },
};

/* ------------------------------------------------------------------ the rules */

/** 11349. */
const EXPLODE: Op[] = [
  { op: 'area', at: 'obj', shape: { aura: 1 }, tags: ['explosion'] },
  { op: 'damage', to: 'self', roll: '1d6', type: 'fire' },
  { op: 'damage', to: 'any(obj, 1, !same(it, self))', roll: '1d4', type: 'fire', sep: false },
  gone,
];
/** 11331: the Guardian, once. */
const WAKE_STATUE: Op[] = [fact({ triggered: 1 }), ...guardian('ash-statue', true)];
/** 11383 to 11386: one Hero's Check at the Bell. */
const TOLL: Op[] = [{ op: 'tally', key: 'bell', who: 'self' }, { op: 'check', who: 'self', ab: 'SPI',
  pass: [claim(BELL, coins(3)), { op: 'grant', to: 'self', until: 'adventure', rule: FX('bell-luck') }, custom('bellLuck'), gone],
  fail: [{ op: 'grant', to: 'self', until: 'lasting', rule: HEARD }] }];
const TOLLS = "self.hero && self.hp > 0 && self.tally('bell') == 0";
const ALARM: Op[] = [custom('plate'), { op: 'wake', who: 'all', r: 10, at: '$at', if: "n('at') >= 0" }];
/** 11337: the alarm of one plate. Flight above it is no movement onto it (R-327): a flier sounds it where they land. */
const plateZone = (n: number): Op => ({ op: 'zone', at: `obj:plate${n}`, shape: { rect: [1, 1] }, name: 'Pressure Plate', until: 'adventure', if: `objs('plate') >= ${n}`, rule: { name: 'Pressure Plate', on: [
  { at: 'enters', who: 'any', if: '!self.flying', do: ALARM },
] } });
/** 11358: by APL, beside that Hero, Awake, and hostile to that party. */
const SPIRITS: Op[] = [mark('ashSpirit'),
  // `hostile` holds for whoever has to wait for room as well (11037).
  ...(['pve', '!pve'] as const).flatMap((mode): Op[] => {
    const to = { op: 'arrive' as const, key: 'ash-spirit', at: 'self', within: 'adj' as const, ...(mode === 'pve' ? {} : { hostile: 'party' as const }) };
    return [{ ...to, units: [{ m: 'mon.possessed-corpse' }], if: `apl <= 2 && ${mode}` }, { ...to, units: [{ m: 'mon.spectre', n: '1 + (apl >= 6)' }], if: `apl >= 3 && ${mode}` }];
  }),
];
/** 11391: only the Gemstone is removed. The pedestal stays where it is, Impassable Terrain (876). */
const BARE: Op[] = [{ op: 'set', key: 'spot', v: "at('obj')" }, gone, { op: 'object', how: 'place', at: '$spot', kind: 'pedestal', key: 'bare-pedestal', name: 'Empty Pedestal', terrain: { type: 2 } }];
/** 11413. */
const SHRIEK: Op[] = [mark('ashShriek'), { op: 'check', who: 'any(obj, 3, it.hero)', ab: 'INT', fail: [{ op: 'grant', to: 'tgt', until: 'adventure', rule: FX('shrieked') }] }];

const specs: Record<string, RuleSpec> = {
  [RELIC]: {
    name: 'Warm Reliquary',
    acts: [{ id: 'claim', name: 'Claim the Reliquary', cost: { ap: 1 }, limit: 'act', interact: true, harmful: false, if: 'self.contests', do: [{ op: 'check', who: 'self', ab: 'SPI',
      pass: [{ op: 'grant', to: 'self', until: 'adventure', rule: FX('reliquary') }, done(RELIC), gone],
      fail: [{ op: 'damage', to: 'self', roll: '1d6', type: 'necrotic' }] }] }],
  },
  [FX('reliquary')]: {
    name: 'Warm Reliquary',
    acts: [{ id: 'open', name: 'Open the Reliquary', cost: { ap: 1 }, target: [{ t: 'unit', who: 'enemy', range: 2 }], do: [
      { op: 'revoke', to: 'self', rule: FX('reliquary') },
      { op: 'damage', to: 'tgt', roll: '2d8', type: 'necrotic' },
      { op: 'check', who: 'tgt', ab: 'SPI', against: 'frightened', fail: [{ op: 'cond', to: 'tgt', c: 'frightened', until: 'nextActEnd' }] },
    ] }],
    on: [{ at: 'battleEnd', do: [custom('sale')] }],
  },
  [CHAMBER]: {
    name: 'Sealed Sarcophagus Chamber',
    acts: [
      { id: 'force', name: 'Force the Sealed Door', cost: { ap: 2 }, interact: true, harmful: false, if: "self.contests && !o('open')", do: [{ op: 'check', who: 'self', ab: 'STR', about: 'door force', pass: [
        { op: 'object', how: 'set', name: 'Treasure Chest', pass: true, terrain: { type: 0 }, x: { open: 1 } },
        { op: 'table', die: 6, rows: [[1, 2, [custom('inside'), ...['c1', 'c2'].map((c): Op => ({ op: 'arrive', key: 'ash-chamber', units: [{ m: 'mon.undead-warrior' }], at: `$${c}`, within: 0, if: `n('${c}') >= 0` }))]], [3, 6, []]] },
      ] }] },
      { id: 'loot', name: 'Open the Treasure Chest', cost: { ap: 1 }, interact: true, harmful: false, if: "self.contests && o('open')", do: [
        claim(CHAMBER, { op: 'treasure', n: 1, mode: 'dis' }, { op: 'item', to: 'self', e: 'wpn.dagger', qual: ['qual.w.silvered'] }, done(CHAMBER)), gone,
      ] },
    ],
  },
  [STATUE]: {
    name: 'Animated Statue',
    acts: [{ id: 'examine', name: 'Examine the Statue', cost: { ap: 1 }, interact: true, harmful: false, if: "self.hero && !o('triggered')", do: WAKE_STATUE }],
    on: [{ at: 'actEnd', who: 'any', within: 2, if: "self.hero && !o('triggered')", do: WAKE_STATUE }],
  },
  [FX('heart')]: {
    name: 'Clockwork Heart',
    on: [{ at: 'zeroAfter', who: 'any', if: "it.inGroup('ash-statue') && fn('ash.blow') >= 0", do: [{ op: 'party', side: "fn('ash.blow')", do: [custom('heart')] }] }],
  },
  [PLATE]: {
    name: 'Pressure Plate',
    on: [{ at: 'battleStart', once: 'adventure', do: [plateZone(1), plateZone(2), plateZone(3)] }, { at: 'moveEnd', who: 'any', if: "kind == 'fly'", do: ALARM }, { at: 'fell', who: 'any', do: ALARM }],
    acts: [{ id: 'disable', name: 'Disable the Pressure Plate', cost: { ap: 1 }, interact: true, harmful: false, if: 'self.contests', do: [{ op: 'check', who: 'self', ab: 'DEX', pass: [
      coins(1), { op: 'tally', key: 'plates' },
      { op: 'endZone', zone: 'Pressure Plate', at: 'obj' }, gone,
      { op: 'if', if: "tally('plates', 'party') >= scen('ashPlates') && !scen('ashAlarm')", then: [claim('all-plates', coins(2))] },
    ] }] }],
  },
  [MURAL]: {
    name: 'Prophetic Mural Fragment',
    acts: [{ id: 'read', name: 'Decipher the Mural', cost: { ap: 1 }, interact: true, harmful: false, if: "self.contests && !o('read')", do: [{ op: 'check', who: 'self', ab: 'INT', about: 'inscription',
      pass: [fact({ read: 1 }), claim(MURAL, coins(1)), { op: 'grant', to: 'self', until: 'adventure', rule: FX('prophecy') }] }] }],
  },
  [FX('prophecy')]: {
    name: 'Prophecy of the Mural',
    on: [{ at: 'aimed', who: 'allyOrSelf', within: 3, once: 'adventure', may: 'Prophecy: they must choose another target', if: "(atk.attack || atk.harmful || e('kind') == 'push' || e('kind') == 'trip') && !atk.area && enemy(self, by)", do: [{ op: 'divert', who: 'it' }] }],
  },
  [URN]: {
    name: 'Rigged Offering Urn',
    acts: [
      { id: 'inspect', name: 'Inspect the Urn', cost: { ap: 1 }, interact: true, harmful: false, if: "self.contests && !o('seen')", do: [{ op: 'check', who: 'self', ab: 'INT', about: 'trap', pass: [fact({ seen: 1 }), { op: 'note', text: 'The Urn is rigged.' }] }] },
      { id: 'neutralize', name: 'Neutralize and loot the Urn', cost: { ap: 1 }, interact: true, harmful: false, if: 'self.contests', do: [{ op: 'check', who: 'self', ab: 'DEX', about: 'trap',
        pass: [claim(URN, { op: 'treasure', n: 1 }, done(URN)), gone],
        fail: EXPLODE }] },
    ],
  },
  [GRAVE]: {
    name: 'Restless Grave Spirit',
    on: [
      { at: 'moveStep', who: 'any', within: 3, if: "self.hero && !scen('ashSpirit')", do: SPIRITS },
      { at: 'teleported', who: 'any', within: 3, once: 'adventure', if: "self.hero && !scen('ashSpirit')", do: SPIRITS },
      { at: 'forcedEnd', who: 'any', if: "self.hero && !scen('ashSpirit') && fn('ash.trod', 'grave', 2 * 3)", do: SPIRITS },
    ],
    acts: [{ id: 'search', name: 'Search the Grave', cost: { ap: 1 }, interact: true, harmful: false, if: "self.contests && scen('ashSpirit') && !fn('ash.spiritUp')", do: [{ op: 'check', who: 'self', ab: 'INT', about: 'search',
      pass: [claim(GRAVE, coins(2)), gone] }] }],
  },
  [ORACLE]: {
    name: 'Oracle Head',
    acts: [{ id: 'ask', name: 'Ask the Oracle Head', cost: { ap: 1 }, interact: true, harmful: false, if: "self.contests && (tally('asked', 'party') == 0 || fn('ash.clue'))", do: [mark('ashHead'), { op: 'tally', key: 'asked' }, claim(ORACLE, coins(1)), custom('oracle')] }],
  },
  [GEAR]: {
    name: 'Scattered Legionnaire\'s Gear',
    acts: [{ id: 'examine', name: 'Examine the gear', cost: { ap: 1 }, interact: true, harmful: false, if: 'self.contests', do: [{ op: 'table', die: 6, rows: [
      [1, 2, [{ op: 'note', text: 'Broken gear, worth 0c.' }]],
      [3, 3, [{ op: 'item', to: 'self', e: 'wpn.dagger' }, done(GEAR)]],
      [4, 4, [{ op: 'item', to: 'self', e: 'wpn.spear' }, done(GEAR)]],
      [5, 5, [{ op: 'item', to: 'self', e: 'shd.round-shield' }, done(GEAR)]],
      [6, 6, [coins(1)]],
    ] }, gone] }],
  },
  [LEVERS]: {
    name: 'Twin Levers Puzzle',
    acts: [
      { id: 'pull', name: 'Pull the lever', cost: { ap: 1 }, interact: true, harmful: false, if: "self.contests && o('kind') == 'lever' && !scen('ashComp') && !(self.side == 0 && o('p0') == round) && !(self.side == 1 && o('p1') == round)", do: [
        // Each party's pull is kept by itself: the other party's does not undo it.
        { op: 'object', how: 'set', x: { p0: 'round' }, if: 'self.side == 0' }, { op: 'object', how: 'set', x: { p1: 'round' }, if: 'self.side == 1' }, custom('levers'),
        { op: 'object', how: 'place', at: '$mid', if: "n('mid') >= 0", kind: 'compartment', key: 'compartment', name: 'Secret Compartment', rule: LEVERS, pass: true, x: { sec: `'${LEVERS}'` } },
      ] },
      { id: 'open', name: 'Empty the Secret Compartment', cost: { ap: 1 }, interact: true, harmful: false, if: "self.contests && o('kind') == 'compartment'", do: [
        claim(LEVERS, coins(4), { op: 'grant', to: 'self', until: 'adventure', rule: FX('warding-gem') }), gone,
      ] },
    ],
  },
  [FX('warding-gem')]: {
    name: 'Warding Gem',
    mods: [{ q: 'reduce', v: '1d6', once: 'adventure', may: 'Consume the Warding Gem: 1d6 less damage from this Power', if: "atk.power || atk.of('power') || atk.of('scroll')" }],
  },
  [VULTURE]: {
    name: 'Vulture\'s Prize',
    on: [
      { at: 'roundStart', if: 'round == 2', once: 'adventure', do: [
        custom('openSpot'),
        { op: 'object', how: 'place', at: '$at', if: "n('at') >= 0", kind: 'fallen', key: 'fallen', name: 'Fallen Adventurer', rule: FX('fallen'), pass: true, x: { sec: `'${VULTURE}'` } },
        custom('already'),
      ] },
      { at: 'roundEnd', if: "round == 3 && !scen('ashReached')", do: [mark('ashVultures'), { op: 'note', text: 'The Vultures descend on the Fallen Adventurer.' }] },
      // Run by `reach` alone: the Reward of the Hero who gets there.
      { at: 'battleStart', if: '0', do: [
        mark('ashReached'),
        { op: 'if', if: "!scen('ashVultures')", then: [claim(VULTURE, coins(2), { op: 'item', to: 'self', e: 'pot.t1.healing-potion' })], else: [claim(VULTURE, coins(1))] },
        { op: 'object', how: 'remove', of: 'obj:fallen' },
      ] },
    ],
  },
  [FX('fallen')]: {
    name: 'Fallen Adventurer',
    on: [
      { at: 'moveStep', who: 'any', if: "self.hero && self.contests && fn('ash.beside')", do: [custom('reach')] },
      { at: 'teleported', who: 'any', if: "self.hero && self.contests && fn('ash.beside')", do: [custom('reach')] },
      { at: 'placed', who: 'any', if: "self.hero && self.contests && fn('ash.beside')", do: [custom('reach')] },
      { at: 'forcedEnd', who: 'any', if: "self.hero && self.contests && fn('ash.brushed')", do: [custom('reach')] },
    ],
  },
  [BELL]: {
    name: 'The Bell Beneath',
    on: [
      { at: 'moveStep', who: 'any', within: 3, if: TOLLS, do: TOLL },
      { at: 'teleported', who: 'any', within: 3, if: TOLLS, do: TOLL },
      { at: 'placed', who: 'any', within: 3, if: TOLLS, do: TOLL },
      { at: 'forcedEnd', who: 'any', if: `${TOLLS} && fn('ash.trod', 'bell', 2 * 3)`, do: TOLL },
    ],
  },
  [FX('bell')]: {
    name: 'The Bell Beneath',
    // 11387: "immediately become Awake when the Bell marker is placed".
    on: [{ at: 'battleStart', do: [{ op: 'each', of: 'monsters()', do: [{ op: 'wake', who: 'tgt', if: "tgt.key == 'mon.the-voice-beneath-the-bells'" }] }] }],
  },
  [FX('bell-luck')]: {
    name: 'Silence after the Bell',
    // A Casting Check of SPI is an SPI Check too (R-278).
    on: [{ at: 'checkRolled', if: "ab == 'SPI'", do: [custom('lend')] }, { at: 'checkPassed', do: [custom('back')] }, { at: 'checkFailed', do: [custom('back')] }],
  },
  [PEDESTAL]: {
    name: 'Rigged Pedestal',
    tags: ['gas'],
    acts: [{ id: 'take', name: 'Remove the Gemstone', cost: { ap: 1 }, interact: true, harmful: false, if: 'self.contests', do: [{ op: 'check', who: 'self', ab: 'DEX', about: 'trap',
      pass: [claim(PEDESTAL, coins(5)), ...BARE],
      fail: [claim(PEDESTAL, coins(5)), { op: 'area', at: 'obj', shape: { aura: 2 }, tags: ['gas'] }, { op: 'check', who: 'area', if: 'tgt.hero', ab: 'STR', terrain: true, against: 'immobilized gas', fail: [{ op: 'cond', to: 'tgt', c: 'immobilized' }] }, ...BARE] }] }],
  },
  [PILE]: {
    name: 'Illusory Treasure Pile',
    acts: [
      { id: 'test', name: 'Test the illusion', cost: { ap: 1 }, interact: true, harmful: false, if: "self.contests && o('kind') == 'pile'", do: [{ op: 'check', who: 'self', ab: 'SPI', against: 'illusion',
        pass: [
          { op: 'pickSquare', from: { t: 'square', range: 'global', los: false, if: 'dist($sq, at(obj)) <= 3' }, as: 'spot', title: 'Where does the real Treasure Chest stand?' },
          { op: 'object', how: 'place', at: '$spot', kind: 'chest', key: 'real-chest', name: 'Treasure Chest', rule: PILE, pass: true, x: { sec: `'${PILE}'` } },
          gone,
        ],
        fail: [{ op: 'cond', to: 'self', c: 'stunned' }, gone] }] },
      { id: 'loot', name: 'Loot the pile', cost: { ap: 1 }, interact: true, harmful: false, if: "self.contests && o('kind') == 'pile'", do: [{ op: 'cond', to: 'self', c: 'stunned' }, gone] },
      { id: 'open', name: 'Open the Treasure Chest', cost: { ap: 1 }, interact: true, harmful: false, if: "self.contests && o('kind') == 'chest'", do: [claim(PILE, { op: 'treasure', n: 2 }, done(PILE)), gone] },
    ],
  },
  [STONE]: {
    name: 'Sand-Covered Map Stone',
    acts: [{ id: 'uncover', name: 'Uncover the stone', cost: { ap: 1 }, interact: true, harmful: false, if: "self.contests && tally('stone') < 4", do: [
      { op: 'tally', key: 'stone' },
      { op: 'claim', key: 'dug', per: 'party', do: [coins(1)] },
      { op: 'if', if: "tally('stone') >= 4", then: [{ op: 'party', side: 'each', do: [
        { op: 'if', if: "tally('stone', 'party') == 2", then: [coins(2)] },
        { op: 'if', if: "tally('stone', 'party') > 2", then: [{ op: 'choose', title: 'The stone is uncovered. Which reward?', opts: [
          { label: 'A Secret Exit', if: "fn('ash.anyExit')", do: [
            { op: 'pickSquare', from: { t: 'square', range: 'global', los: false, if: "fn('ash.exitSq', $sq)" }, as: 'exit', title: 'Where does the Secret Exit open?' },
            { op: 'object', how: 'place', at: '$exit', kind: 'exit', key: 'secret-exit', name: 'Secret Exit', pass: true, x: { exit: 1, side: 'self.side' } }, done(STONE),
          ] },
          { label: 'Coins', do: [coins(4)] },
        ] }] },
      ] }] },
    ] }],
  },
  [SKULL]: {
    name: 'Resonant Crystal Skull',
    // 11413: any Hero who casts within 3" pays 1 NRG less.
    aura: [{ r: 3, who: 'any', if: 'self.hero', mods: [{ q: 'costNrg', v: -1, if: "e('kind') == 'power' || e('kind') == 'scroll'" }] }],
    on: [
      { at: 'castDeclared', who: 'any', within: 3, if: 'self.hero', do: [{ op: 'table', die: 6, rows: [[1, 1, SHRIEK], [2, 6, []]] }] },
      { at: 'castDone', who: 'any', if: 'self.hero', do: [{ op: 'if', if: "e('ok')", then: [custom('skull')] }, custom('hum', { on: 0 })] },
      // Run by `skull` alone: the first party whose Hero casts successfully.
      { at: 'battleStart', if: '0', do: [mark('ashSkull'), mark('ashSkullSide', 0), custom('skullSide'), claim(SKULL, coins(2))] },
      // "While within 3"" is the place where the Power was cast from, wherever it has taken the caster since.
      { at: 'castDeclared', who: 'any', if: 'self.hero', do: [custom('hum', { on: 1 })] },
    ],
  },
  [FX('skull')]: {
    name: 'Resonant Crystal Skull',
    on: [{ at: 'battleEnd', once: 'party', if: "!scen('ashShriek') && scen('ashSkull')", do: [{ op: 'party', side: "scen('ashSkullSide')", do: [{ op: 'claim', key: 'quiet', do: [coins(2)] }] }] }],
  },
  [FX('shrieked')]: {
    name: 'The Skull Shrieked',
    on: [{ at: 'actStart', once: 'next', do: [{ op: 'ap', to: 'self', n: -1 }] }],
  },
  [RIDDLE]: {
    name: 'Tomb Guardian\'s Test',
    acts: [{ id: 'answer', name: 'Answer the Riddle', cost: { ap: 1 }, interact: true, harmful: false, if: "self.contests && !o('open')", do: [{ op: 'check', who: 'self', ab: 'INT', about: 'door',
      pass: [{ op: 'object', how: 'set', pass: true, terrain: { type: 0 }, x: { open: 1 } }, claim(RIDDLE, coins(3), { op: 'grant', to: 'party', until: 'adventure', rule: FX('riddle-wisdom') })],
      fail: guardian('ash-riddle', false) }] }],
  },
  [FX('riddle-wisdom')]: {
    name: 'The Riddle Answered',
    mods: [{ q: 'custom', v: 1, once: 'next', if: "e('k') == 'initAdv'" }],
  },
  [TOMB]: {
    name: 'Haunted Sarcophagus',
    acts: [{ id: 'open', name: 'Open the Sarcophagus', cost: { ap: 1 }, interact: true, harmful: false, if: "self.contests && !o('open')", do: [{ op: 'check', who: 'self', ab: 'STR', about: 'chest force',
      pass: [
        fact({ open: 1 }), claim(TOMB, coins(2)),
        { op: 'arrive', key: 'ash-tomb', units: [{ m: 'mon.possessed-corpse' }], at: 'self', within: 'adj', if: 'apl <= 2' },
        { op: 'arrive', key: 'ash-tomb', units: [{ m: 'mon.spectre' }], at: 'self', within: 'adj', if: 'apl >= 3' },
      ] }] }],
  },
  [OBELISK]: {
    name: 'Weathered Obelisk of Omens',
    acts: [{ id: 'read', name: 'Read the Omens', cost: { ap: 1 }, interact: true, harmful: false, if: 'self.contests', caps: [{ n: 1, per: 'party' }], do: [{ op: 'check', who: 'self', ab: 'SPI',
      pass: [{ op: 'claim', per: 'party', do: [coins(4)] }, { op: 'choose', title: 'The omens answer. What of the Weather?', opts: [
        { label: 'End the Weather for the rest of the adventure', do: [{ op: 'weather', do: 'end' }] },
        { label: 'Roll a new Weather', do: [{ op: 'weather', do: 'roll' }] },
      ] }] }] }],
  },
  [BURIAL]: {
    name: 'Partially Buried',
    acts: [{ id: 'escape', name: 'Dig yourself free', cost: { ap: 2 }, interact: true, harmful: false, do: [{ op: 'check', who: 'self', ab: 'STR', against: 'immobilized entangle', pass: [
      { op: 'revoke', to: 'self', rule: BURIAL }, { op: 'uncond', to: 'self', c: 'immobilized' }, claim(BURIAL, coins(2)),
    ] }] }],
    on: [{ at: 'condEnded', if: "cname == 'immobilized'", do: [{ op: 'cond', to: 'self', c: 'immobilized', until: 'adventure' }] }],
  },
  [FX('burial')]: {
    name: 'Sudden Sand Burial',
    on: [{ at: 'roundStart', if: 'round == 3', once: 'adventure', do: [
      { op: 'if', if: 'pve', then: [custom('buryOne')] },
      { op: 'party', side: 'loser', if: '!pve', do: [
        { op: 'pickUnits', from: { t: 'unit', who: 'allyOrSelf', range: 'global', los: false, if: 'tgt.hero && tgt.hp > 0' }, as: 'own', title: 'Which Hero of your own party does the sand take?' },
        { op: 'pickUnits', from: { t: 'unit', who: 'enemy', range: 'global', los: false, unseen: true, if: 'tgt.hero && tgt.hp > 0' }, as: 'foe', title: 'Which Hero of the other party does the sand take?' },
        { op: 'each', of: '$own + $foe', do: [custom('bury')] },
      ] }] }],
  },
  // The Check of one chosen Hero: run by `bury`.
  [FX('buried-check')]: {
    name: 'Sudden Sand Burial',
    on: [{ at: 'battleStart', if: '0', do: [{ op: 'check', who: 'self', ab: 'DEX', terrain: false, against: 'immobilized', fail: [
      { op: 'damage', to: 'self', roll: '1d4', type: 'blunt' },
      { op: 'cond', to: 'self', c: 'immobilized', until: 'adventure' },
      { op: 'grant', to: 'self', until: 'adventure', rule: BURIAL },
    ] }] }],
  },
};

OPS['ash.heart'] = (g, f) => { const u = me(g, f); g.drop(); run(g, u.id, `${STATUE}#on.1.do`); };
specs[STATUE].on!.push({ at: 'battleStart', if: '0', do: [{ op: 'claim', key: STATUE, do: [coins(3)] }] });
OPS['ash.skullSide'] = (g, f) => { const u = me(g, f); g.drop(); scen(g.s).ashSkullSide = u.side; };
OPS['ash.buryOne'] = (g) => {
  const l = g.s.units.filter((u) => u.kind === 'hero' && conscious(u));
  g.drop();
  if (l.length) run(g, l[g.rd(l.length, 'which Hero the sand takes', l.map((u) => u.name))].id, `${FX('buried-check')}#on.0.do`);
};
OPS['ash.bury'] = (g, f) => { const u = g.s.units[c_(f).tgt]; g.drop(); if (u) run(g, u.id, `${FX('buried-check')}#on.0.do`); };
delete OPS['ash.exitFound'];

/* ------------------------------------------------------------- the objectives */

/** What the rival wants: each thing of this objective that can still be used. */
const goals = (id: string, n: number) => (j: J) => j.s.objs.filter((o) => o.x?.sec === id && !o.gone && o.held < 0 && !o.x.open && !o.x.read && !o.x.triggered).map((o) => ({ k: 'use' as const, obj: o.id, worth: n * j.coin }));
type Place = NonNullable<SecondaryDef['place']>[number];
/** One marker with acts. */
const marker = (id: string, key: string, name: string, spot: Place['spot'], does: string[], kind: string, more: Partial<NonNullable<Place['obj']>> = {}, n?: string): Place[] =>
  [{ key, what: name, spot, ...(n ? { n } : {}), obj: { kind, name, acts: does.map((a) => `${id}#act.${a}`), ...more } }];
/** A marker of 2" x 2". */
const big = (a: Setup, key: string, sq: number): void => {
  const s = a.s, o = s.objs.find((x) => x.key === key), { w, h } = s.map;
  if (!o || (sq % w) + 1 >= w || ((sq / w) | 0) + 1 >= h) return;
  o.cells = [sq, sq + 1, sq + w, sq + w + 1];
  // A door is terrain on every square that it covers.
  for (const p of s.patches) if (p.obj === o.id) p.cells = [...o.cells];
  s.terrKey = terrKeyOf(s); moved(s); touch(s);
};
/** The height of a patch is that of its top: what stands on raised ground reaches as much higher. */
const tall = (a: Setup, key: string, sq: number): void => {
  const s = a.s, o = s.objs.find((x) => x.key === key);
  if (!o || s.map.elev[sq] <= 0) return;
  for (const p of s.patches) if (p.obj === o.id && p.elev !== undefined) p.elev += s.map.elev[sq];
  s.terrKey = terrKeyOf(s); moved(s); touch(s);
};
/** 2.9.1 (876, 878): a pedestal and a sarcophagus are Impassable Terrain, and a standing stone is Blocking Terrain. */
const SOLID = { x: { pass: false } };

const secondaries: SecondaryDef[] = [
  { id: RELIC, place: marker(RELIC, 'reliquary', 'the Iron Reliquary', { on: 'alcove crypt', min: [['primary', 6]] }, ['claim'], 'reliquary'), goals: goals(RELIC, 4) },
  { id: CHAMBER, place: marker(CHAMBER, 'sealed-door', 'the Sealed Door', { on: 'alcove', by: 'wall ruin', size: 2 }, ['force', 'loot'], 'door', { terrain: { type: 3 }, x: { pass: false } }), prepare: (a, sq) => big(a, 'sealed-door', sq['sealed-door']), reserve: 1, goals: (j) => j.s.objs.filter((o) => o.key === 'sealed-door' && !o.gone).map((o) => ({ k: 'use' as const, obj: o.id, worth: 4 * j.coin })) },
  { id: STATUE, rules: [FX('heart')], place: marker(STATUE, 'statue', 'the Statue', { on: 'open' }, ['examine'], 'statue', { rule: STATUE, terrain: { type: 2 }, ...SOLID }), reserve: 1, goals: goals(STATUE, 3) },
  { id: PLATE, rules: [PLATE], place: marker(PLATE, 'plate', 'a Pressure Plate', { on: 'open' }, ['disable'], 'plate', {}, '1d3'), prepare: (a, sq) => { a.s.scen.ashPlates = Object.keys(sq).length; }, goals: goals(PLATE, 1) },
  { id: MURAL, place: marker(MURAL, 'mural', 'the Mural', { on: 'open', by: 'wall ruin' }, ['read'], 'mural'), goals: goals(MURAL, 1) },
  { id: URN, place: marker(URN, 'urn', 'the Ornate Urn', { on: 'open' }, ['inspect', 'neutralize'], 'urn', { tags: ['trap', 'hazard'] }), goals: goals(URN, 2) },
  { id: GRAVE, place: marker(GRAVE, 'grave', 'the Disturbed Grave', { on: 'open' }, ['search'], 'grave', { rule: GRAVE }), reserve: 1,
    // The Grave can be searched only after its Spirit has risen, near a Hero, and is down again.
    goals: (j) => { const o = j.obj('grave'); if (!o || o.gone) return []; if (!j.s.scen.ashSpirit || spiritWaits(j.s)) return [{ k: 'hold', sq: o.sq, worth: 2 * j.coin }]; const up = j.s.units.filter((u) => u.at === 'in' && u.hp > 0 && j.s.groups[u.group - 1]?.x?.sent === 'ash-spirit'); return up.length ? up.map((u) => ({ k: 'kill' as const, u: u.id, worth: j.coin })) : goals(GRAVE, 2)(j); } },
  { id: ORACLE, place: marker(ORACLE, 'oracle', 'the Stone Oracle Head', { on: 'open' }, ['ask'], 'oracle'), goals: (j) => (j.s.scen.ashHead ? [] : goals(ORACLE, 1)(j)) },
  { id: GEAR, place: marker(GEAR, 'gear', 'Discarded Equipment', { on: 'open' }, ['examine'], 'gear', {}, '1d3 + 1'), goals: goals(GEAR, 1) },
  { id: LEVERS, place: marker(LEVERS, 'lever', 'a Lever', { on: 'open', by: 'wall ruin', min: [['lever', 8]] }, ['pull'], 'lever', {}, '2'), goals: goals(LEVERS, 2) },
  { id: VULTURE, rules: [VULTURE], goals: (j) => j.s.objs.filter((o) => o.kind === 'fallen' && !o.gone).map((o) => ({ k: 'hold' as const, obj: o.id, worth: 2 * j.coin })) },
  { id: BELL, rules: [FX('bell')], place: marker(BELL, 'bell', 'the Buried Bell', { on: 'open', min: [['zone', 8]], max: [['centre', 8]] }, [], 'bell', { rule: BELL }), goals: (j) => j.s.objs.filter((o) => o.kind === 'bell' && !o.gone).map((o) => ({ k: 'hold' as const, obj: o.id, worth: 3 * j.coin })) },
  { id: PEDESTAL, place: marker(PEDESTAL, 'pedestal', 'the pedestal with a Gemstone', { on: 'open' }, ['take'], 'pedestal', { tags: ['trap', 'hazard'], terrain: { type: 2 }, ...SOLID }), goals: goals(PEDESTAL, 5) },
  { id: PILE, place: marker(PILE, 'pile', 'the Large Treasure Pile', { on: 'open', size: 2 }, ['test', 'loot'], 'pile'), prepare: (a, sq) => big(a, 'pile', sq.pile), goals: goals(PILE, 4) },
  { id: STONE, place: marker(STONE, 'stone', 'the buried stone', { on: 'open', max: [['centre', 6]], size: 2 }, ['uncover'], 'map-stone'), prepare: (a, sq) => big(a, 'stone', sq.stone), goals: goals(STONE, 2) },
  { id: SKULL, rules: [FX('skull')], place: marker(SKULL, 'skull', 'the crystal skull', { on: 'open' }, [], 'skull', { rule: SKULL }), goals: (j) => j.s.objs.filter((o) => o.kind === 'skull' && !o.gone && !j.s.scen.ashSkull).map((o) => ({ k: 'hold' as const, obj: o.id, worth: 2 * j.coin })) },
  { id: RIDDLE, place: marker(RIDDLE, 'riddle-door', 'the doorway Sealed by Riddle', { on: 'door doorway' }, ['answer'], 'door', { terrain: { type: 3 }, ...SOLID }), reserve: 1, goals: goals(RIDDLE, 3) },
  { id: TOMB, place: marker(TOMB, 'sarcophagus', 'the Sarcophagus', { on: 'open' }, ['open'], 'sarcophagus', { terrain: { type: 2 }, ...SOLID }), reserve: 1, goals: goals(TOMB, 2) },
  { id: OBELISK, place: marker(OBELISK, 'obelisk', 'the obelisk', { on: 'open' }, ['read'], 'obelisk', { terrain: { type: 3, h: 3 }, ...SOLID }), prepare: (a, sq) => tall(a, 'obelisk', sq.obelisk), goals: goals(OBELISK, 4) },
  { id: BURIAL, rules: [FX('burial')] },
];

export default {
  batch: 'sec-ashlands', source: '11312-11440',
  secondaries, specs, ops: OPS, fns: FNS,
  numbers: {
    [STATUE]: '1.5": adjacent, a diagonal included (1.5.1).', [GRAVE]: '1.5": adjacent, a diagonal included.', [RIDDLE]: '1.5": adjacent, a diagonal included.', [TOMB]: '1.5": adjacent, a diagonal included.',
    [CHAMBER]: 'Terrain type 3 is Blocking Terrain: the Sealed Door.',
  },
} satisfies ScenarioFile;
