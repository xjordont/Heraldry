// The twenty Secondary Objectives of the Pale City (11560-11682). Their Monsters are those of data/effects/monsters-8.ts, monsters-9.ts, and the
// universal abilities, so nothing is written for them here.
//
// Each entry is one SecondaryDef and one rule under its ledger id. The rule is in play for the whole battle and holds the triggers and the acts, so
// that the Coins which it pays count for the entry (14841). Objects list those acts by path. Squares that a rule is about are kept in s.scen.sites.
import { choose, settle } from '../monsters/target.ts';
import { take, type G } from '../engine/core.ts';
import type { ECtx } from '../engine/expr.ts';
import { ctx, NOISE, type Ctx } from '../engine/flow.ts';
import { cellsOf, distHalf, grid, near2, terrKeyOf } from '../engine/geom.ts';
import { sqOf } from '../engine/place.ts';
import { moved, touch } from '../engine/query.ts';
import { surface } from '../engine/space.ts';
import { attach } from '../engine/unit.ts';
import type { Frame, Obj, Op, RuleSpec, Side, Sq, State, Uid, Unit } from '../engine/types.ts';
import { J } from './judge.ts';
import { addObj, glimpse, peek, removeObj } from './objects.ts';
import { DEF } from './registry.ts';
import { held, occupied, walkable } from './placing.ts';
import type { Setup } from './setup.ts';
import type { Coin, Goal, ScenarioFile, SecondaryDef, SpotSpec } from './types.ts';

const ID = (k: string): string => `sec.pale-city.${k}`;
const ICICLE = ID('precarious-icicle-formation'), SAGE = ID('frozen-sages-locked-chest'), STATUE = ID('awakening-frozen-statue'), RUNE = ID('icy-rune-hazard');
const PROPHECY = ID('decipher-glacial-prophecy'), CACHE = ID('ice-bound-supply-cache'), WATCH = ID('lingering-spirit-of-the-frozen-watch'), LAIR = ID('frozen-skeleton-lair-entrance');
const MAZE = ID('shifting-mirror-maze-illusory-ice-walls'), SHARD = ID('oracles-frozen-scrying-shard'), CAVE = ID('haunted-ice-cave'), THIN = ID('thin-ice-and-the-sunken-relic');
const WOLVES = ID('territorial-tundra-wolf-pack'), CHEST = ID('ice-bound-treasure-chest-double-locked'), TENT = ID('lost-explorers-insulated-tent'), ARCH = ID('crumbling-ice-archway');
const GLYPH = ID('glyph-of-absolute-zero'), AURORA = ID('aurora-shard-cascade'), STUDY = ID('frozen-sages-hidden-study'), LENS = ID('the-aurora-lens');
const FX = (k: string): string => `fx.sec-pale-city.${k}`;

/* -------------------------------------------------------------------- places */

const sites = (s: State): Record<string, Sq[]> => ((s.scen.sites ??= {}) as Record<string, Sq[]>);
const site = (s: State, name: string): Sq[] => (s.scen.sites as Record<string, Sq[]> | undefined)?.[name] ?? [];
const block = (s: State, at: Sq, wide: number, high: number): Sq[] => Array.from({ length: wide * high }, (_, i) => at + (i % wide) + Math.floor(i / wide) * s.map.w);
const inside = (s: State, at: Sq, wide: number, high: number): boolean => at % s.map.w + wide <= s.map.w && ((at / s.map.w) | 0) + high <= s.map.h;
const cellsOfUnit = (s: State, u: Unit): Sq[] => cellsOf(s.map.w, u.sq, u.sz);
/**
 * Every square on which a combatant is, and after forced movement (the only trigger with `how` beside a trail) those that they were moved across: a push goes
 * all the way before anything hears of it.
 */
function swept(s: State, u: Unit, e: Record<string, unknown> | undefined): Sq[] {
  const trail = e?.how && Array.isArray(e.trail) ? e.trail as Sq[] : [];
  return [...cellsOfUnit(s, u), ...trail.slice(1).flatMap((q) => cellsOf(s.map.w, q, u.sz))];
}
/** Bare ground on which nothing stands yet, and nothing will that is chosen already. */
function bare(s: State, sqs: Sq[]): boolean {
  const g = grid(s), full = held(s);
  return sqs.every((q) => !g.type[q] && !g.elev[q] && !full.includes(q) && !s.objs.some((o) => !o.gone && o.held < 0 && (o.cells ?? [o.sq]).includes(q)));
}
const clear = (wide: number, high: number): NonNullable<SpotSpec['test']> => (s, q) => inside(s, q, wide, high) && bare(s, block(s, q, wide, high));
const dist1 = (s: State, a: Sq, b: Sq): number => distHalf(s.map.w, a, 1, b, 1);
const objOf = (s: State, key: string): Obj | undefined => s.objs.find((o) => o.key === key);
const scen = (s: State): Record<string, unknown> => s.scen as Record<string, unknown>;
/** A roll whose result neither party is shown. */
const NOBODY = { only: 2 as Side };

/* ------------------------------------------------------------------ handlers */

const c_ = (f: Frame): Ctx => f.v.c as Ctx;
const run = (g: G, self: Uid, path: string): void => { g.push('prog', { c: ctx({ self, tgt: self, by: self, own: self, ent: path.split('#')[0] }), ps: [{ p: path, i: 0 }] }); };
const objAt = (c: Ctx, s: State): Obj | undefined => s.objs[Number((c.names as Record<string, unknown> | undefined)?.obj ?? (c.e as Record<string, unknown> | undefined)?.obj ?? -1)];
const sideOf = (s: State, u: Uid): number => (u >= 0 && s.units[u] && s.units[u].side !== 2 ? s.units[u].side : -1);
const SOLID = 'Solid Ice Wall';
/** Which wall is solid, read from the hidden ground alone, so that no fact of the adventure gives it away: -1 in the view of a party that has not found it. */
const solidWall = (s: State): number => { const p = s.patches.find((x) => x.name === SOLID); return p ? [0, 1, 2].findIndex((k) => site(s, `w${k}`).includes(p.cells[0])) : -1; };
const worth = (s: State, side: Side): number => new J(s, DEF.of(s)!, true).worth(side);
const names = (s: State, group: number): string => s.units.filter((u) => u.group === group && u.at === 'in').map((u) => u.name).join(', ');
/** Resting Monster Groups that stand on the board. */
const resting = (s: State): number[] => s.groups.map((g, i) => (!g.awake && s.units.some((u) => u.group === i + 1 && u.at === 'in' && u.kind === 'monster' && !u.still) ? i + 1 : 0)).filter(Boolean);

const OPS: ScenarioFile['ops'] = {
  /** A fact of the adventure. */
  pcMark(g, f) { const a = f.v.a as { k: string }; g.drop(); scen(g.s)[a.k] = 1; },
  /** A Reward that is no Coins completes its objective (14841). */
  pcDone(g, f) { const a = f.v.a as { id: string }; g.drop(); ((scen(g.s).$sec ??= {}) as Record<string, number>)[a.id] = 1; },
  /** Takes the object of this key off the board. */
  pcGone(g, f) { const o = objOf(g.s, (f.v.a as { k: string }).k); g.drop(); if (o && !o.gone) removeObj(g, o); },
  /** 11565: who is hurt by the icicles. */
  pcIcicleBefore(g) { g.drop(); scen(g.s).iceHp = g.s.units.map((u) => u.hp + u.thp - u.wounds * 1000); },
  pcIcicleAfter(g) {
    const s = g.s, was = (s.scen.iceHp ?? []) as number[];
    g.drop();
    delete scen(s).iceHp;
    const hurt = s.units.filter((u) => u.hp + u.thp - u.wounds * 1000 < was[u.id]), sides = ([0, 1] as Side[]).filter((x) => hurt.some((u) => u.kind === 'hero' && u.side === x));
    let side = -1;
    if (s.opts.mode === 'pve') { if (!sides.length && hurt.some((u) => u.kind === 'monster')) side = 0; }
    // RC532 11665: "If Heroes from both parties are damaged at once, choose at random which party is paid."
    else if (sides.length) side = sides.length > 1 ? g.rd(2, 'which party the icicles pay', [0, 1].map((x) => s.parties[x]!.name)) : 1 - sides[0];
    const p = side < 0 ? undefined : s.parties[side];
    if (p) run(g, p.leader >= 0 ? p.leader : p.heroes[0], `${ICICLE}#on.${ARRIVES.length + 1}.do`);
  },
  /** 11582: the rune that the Hero has stepped on. */
  pcRuneGone(g, f) { const s = g.s, c = c_(f), l = swept(s, s.units[c.self], c.e as Record<string, unknown> | undefined); g.drop(); const o = s.objs.find((x) => x.kind === 'rune' && !x.gone && l.includes(x.sq)); if (o) removeObj(g, o); },
  pcGlyphGone(g) { const o = objOf(g.s, 'glyph'); g.drop(); if (o && !o.gone) removeObj(g, o); },
  /** 11570, 11644: the ice is gone, and the chest stands free. */
  pcThaw(g, f) {
    const s = g.s, c = c_(f), o = objAt(c, s), a = f.v.a as { key: string; id: string; name: string };
    g.drop();
    if (o) addObj(g, { at: o.sq, key: a.key, kind: 'chest', name: a.name, acts: [`${a.id}#act.pick`, `${a.id}#act.force`], x: { pass: true, sec: a.id } });
  },
  /** 11594: the cache opens, to whoever broke it. If no party did, its contents lie there to be taken. */
  pcCacheOpens(g, f) {
    const s = g.s, c = c_(f), o = objAt(c, s), side = sideOf(s, c.by), p = side < 0 ? undefined : s.parties[side];
    g.drop();
    if (p) run(g, s.units[c.by].kind === 'hero' ? c.by : p.leader >= 0 ? p.leader : p.heroes[0], `${CACHE}#on.1.do`);
    else if (o) addObj(g, { at: o.sq, key: 'open-cache', kind: 'cache', name: 'Opened Supply Cache', acts: [`${CACHE}#act.take`], x: { pass: true, sec: CACHE } });
  },
  /** 11657, 11658: the Archway falls. */
  pcCollapse(g, f) {
    const s = g.s, c = c_(f), side = sideOf(s, c.by), p = side < 0 ? undefined : s.parties[side];
    g.drop();
    // Collapsing terrain wakes the Resting Groups within 6" by itself (7626, D-628).
    const arch = s.objs.find((x) => x.key === 'archway');
    if (arch) NOISE.heard(g, (arch.cells ?? [arch.sq]).filter((q) => q >= 0), c.by);
    run(g, c.by >= 0 ? c.by : 0, `${ARCH}#on.1.do`);
    if (p) run(g, s.units[c.by].kind === 'hero' ? c.by : p.leader >= 0 ? p.leader : p.heroes[0], `${ARCH}#on.2.do`);
  },
  /** 11608: the dagger, and what its first damaging attack adds. */
  pcDagger(g, f) {
    const s = g.s, u = s.units[c_(f).self];
    g.drop();
    let i = -1;
    u.items.forEach((it, k) => { if (it.e === 'wpn.dagger' && it.qual?.includes('qual.w.masterwork')) i = k; });
    if (i >= 0) attach(g, u, FX('hoard-dagger'), u.id, { k: 'adventure' } as never, undefined, undefined, 0, i);
  },
  /** The walls as the battle begins. All three look the same: Blocking Terrain for LOS, Cover, and areas. */
  pcMazeLay(g) {
    g.drop();
    const hero = g.s.units.find((u) => u.kind === 'hero');
    if (hero) for (const k of [0, 1, 2]) if (site(g.s, `w${k}`).length) run(g, hero.id, `${FX(`wall${k}`)}#on.1.do`);
  },
  /** 11613: at the end of Rounds 2 and 4 the walls change. */
  pcMazeShift(g, f) {
    const s = g.s;
    const solid = solidWall(s), free = [0, 1, 2].filter((k) => k !== solid && site(s, `w${k}`).length && !s.units.some((u) => u.at === 'in' && cellsOfUnit(s, u).some((q) => site(s, `w${k}`).includes(q))));
    const change = (k: number, who = -1): void => {
      g.drop();
      s.patches = s.patches.filter((x) => x.name !== SOLID);
      // What anybody knew of the walls holds no longer.
      for (const z of s.zones) delete z.open;
      s.terrKey = terrKeyOf(s);
      moved(s); touch(s);
      g.emit('note', { k: 'text', text: 'The ice walls shift. One that was Illusory is solid now, and the solid one is Illusory.' });
      const hero = who >= 0 ? s.units[who] : s.units.find((u) => u.kind === 'hero');
      if (!hero) return;
      // The party that chose the wall knows it (programs run last in, first out).
      if (who >= 0) run(g, who, `${FX(`wall${k}`)}#on.2.do`);
      run(g, hero.id, `${FX(`wall${k}`)}#on.0.do`);
    };
    if (f.step === 0) {
      if (!free.length) return g.drop();
      let chooser = -1;
      if (s.opts.mode !== 'pve' && s.parties[0] && s.parties[1]) { const a = worth(s, 0), b = worth(s, 1); if (a !== b) chooser = a < b ? 0 : 1; }
      if (chooser < 0) return change(free[g.rd(free.length, 'which ice wall turns solid', undefined, NOBODY)]);
        const p = s.parties[chooser]!;
      f.step = 1;
      return g.ask(chooser as Side, 'pick', p.leader >= 0 ? p.leader : p.heroes[0], 'Which Illusory Ice Wall turns solid?', free.map((k) => ({ id: String(k), label: `Ice Wall ${k + 1}` })), { ent: MAZE });
    }
    const pick = Number((take(f) as string[])[0]), p = s.parties[s.parties[0] && worth(s, 0) < worth(s, 1) ? 0 : 1]!;
    change(pick, p.leader >= 0 ? p.leader : p.heroes[0]);
  },
  /** 11613: what a passed Check tells, to the party of the Hero alone. */
  pcMazeReveal(g, f) { const s = g.s, c = c_(f), o = objAt(c, s); g.drop(); if (!o) return; const k = Number(o.key.slice(-1)), veil = s.zones.find((z) => z.name === o.name); if (veil && k !== solidWall(s)) veil.open = (veil.open ?? 0) | 1 << s.units[c.self].side; g.emit('note', { k: 'text', u: c.self, obj: o.id, text: `${o.name} is ${k === solidWall(s) ? 'solid' : 'Illusory'}.`, only: s.units[c.self].side as Side, found: 1 }); run(g, c.self, `${FX(`wall${k}`)}#on.2.do`); },
  /** 11613: a Hero who goes in on one side and comes out on the other. */
  pcMazeStep(g, f) {
    const s = g.s, c = c_(f), u = s.units[c.self], trail = (c.e as { trail?: Sq[] } | undefined)?.trail, x = (u.x ??= {}) as Record<string, number>;
    g.drop();
    // Without a trail they were teleported, and have gone through nothing.
    if (!trail || trail.length < 2) { delete x.maze; delete x.mazeWall; return; }
    const w = s.map.w;
    const wallAt = (q: Sq): number => [0, 1, 2].findIndex((k) => k !== solidWall(s) && site(s, `w${k}`).includes(q));
    /** Which side of the wall a square is on: across it (1, -1), or past one of its ends (2, -2). */
    const sideAt = (k: number, q: Sq): number => {
      const l = site(s, `w${k}`), flat = ((l[0] / w) | 0) === ((l[1] / w) | 0);
      const across = flat ? ((q / w) | 0) - ((l[0] / w) | 0) : (q % w) - (l[0] % w), along = flat ? (q % w) - (l[0] % w) : ((q / w) | 0) - ((l[0] / w) | 0);
      return across ? Math.sign(across) : along < 0 ? -2 : 2;
    };
    for (let i = 1; i < trail.length; i++) {
      const from = trail[i - 1], to = trail[i], a = wallAt(from), b = wallAt(to);
      if (a < 0 && b >= 0) { x.maze = sideAt(b, from); x.mazeWall = b; }
      else if (a >= 0 && b < 0 && x.mazeWall === a) {
        const through = sideAt(a, to) === -x.maze;
        delete x.maze; delete x.mazeWall;
        if (through) return run(g, u.id, `${MAZE}#on.2.do`);
      }
    }
  },
  /** 11618, R-221: a secret look at one face-down marker. */
  pcOracle(g, f) { peek(g, f, g.s.units[c_(f).self], 'Which face-down marker does the shard show you?', SHARD); },
  /** 11602: after the Interact, they strike. */
  pcAnger(g, f) { const t = c_(f).tgt; g.drop(); run(g, t, `${WATCH}#on.1.do`); },
  /** 11603: "normal CV once hostile", and until then none. */
  pcWorth(g, f) { const u = g.s.units[c_(f).self]; g.drop(); if (u?.mon) delete u.mon.noCv; },
  /** 11638: the Alpha is worth their CV, and the others nothing (11037). */
  pcAlpha(g, f) { const u = g.s.units[c_(f).self]; g.drop(); if (u?.mon) { (u.x ??= {}).alpha = 1; delete u.mon.noCv; } },
  /** 11669: one to three shards, anywhere within 10" of the centre. */
  pcAurora(g) {
    const s = g.s, gr = grid(s), { w, h } = s.map, mid = ((h - 1) >> 1) * w + ((w - 1) >> 1);
    g.drop();
    const n = g.roll(3, 'Aurora Shards');
    for (let i = 1; i <= n; i++) {
      const l = Array.from({ length: w * h }, (_, q) => q).filter((q) => dist1(s, q, mid) <= 20 && gr.type[q] < 2 && !s.units.some((u) => u.at === 'in' && cellsOfUnit(s, u).includes(q)) && !s.objs.some((o) => !o.gone && o.held < 0 && (o.cells ?? [o.sq]).includes(q)));
      if (l.length) addObj(g, { at: l[g.rd(l.length, 'where an Aurora Shard falls')], key: `aurora${i}`, kind: 'shard', name: 'Aurora Shard', acts: [`${AURORA}#act.claim`], x: { pass: true, sec: AURORA } });
    }
  },
  /** 11670: the shard is theirs. */
  pcAuroraTake(g, f) { const s = g.s, c = c_(f), o = objAt(c, s); g.drop(); if (o) removeObj(g, o); const n = (scen(s).shards ??= {}) as Record<string, number>; n[c.self] = (n[c.self] ?? 0) + 1; },
  /** 11671: a crushed shard is used, and its Coins leave the account. */
  pcAuroraCrush(g, f) {
    const s = g.s, u = s.units[c_(f).self], n = (scen(s).shards ?? {}) as Record<string, number>;
    g.drop();
    n[u.id] -= 1;
    const l = (s.parties[u.side as Side]?.coins ?? []) as Coin[], i = l.findIndex((x) => x.ent === AURORA);
    if (i >= 0) l.splice(i, 1);
    ((scen(s).$sec ??= {}) as Record<string, number>)[AURORA] = 1;
  },
  /** 15169: what a dead Hero carried is lost, and the Coins of their unused shards with it. The objective was completed when they were claimed (14841). */
  pcAuroraLost(g, f) {
    const s = g.s, u = s.units[c_(f).self], n = (scen(s).shards ?? {}) as Record<string, number>, p = s.parties[u.side as Side];
    g.drop();
    const had = n[u.id] ?? 0;
    n[u.id] = 0;
    if (!p) return;
    for (let k = 0; k < had; k++) {
      const l = p.coins as Coin[], i = l.findIndex((x) => x.ent === AURORA);
      if (i < 0) break;
      g.emit('coins', { side: p.side, n: -l[i].n, why: 'Aurora Shard', ent: AURORA, kind: 'secondary' });
      l.splice(i, 1);
    }
    ((scen(s).$sec ??= {}) as Record<string, number>)[AURORA] = 1;
  },
  /** 11651: the tent stands on, with nothing left to find in it. */
  pcTentStays(g) { const s = g.s, o = s.objs.find((x) => x.key === 'tent' && !x.gone); g.drop(); if (o) { o.key = 'searched-tent'; o.acts = []; o.cells = [...site(s, 'tent')]; } moved(s); touch(s); },
  /** 11574: the party that defeated the last Guardian. */
  pcGuardiansDown(g, f) {
    // In competitive play a last Guardian who falls to no party's doing earns nobody the Heart.
    const s = g.s, side = sideOf(s, c_(f).by), p = side >= 0 ? s.parties[side] : s.opts.mode === 'pve' ? s.parties[0] : undefined;
    g.drop();
    if (s.scen.heartFound) return;
    scen(s).heartFound = 1;
    if (p) run(g, p.leader >= 0 ? p.leader : p.heroes[0], `${STATUE}#on.1.do`);
  },
  /** 11575: each Guardian goes for the Hero who is nearest to them. */
  pcHunt(g) {
    const s = g.s;
    g.drop();
    for (const u of s.units.filter((x) => x.at === 'in' && x.group && s.groups[x.group - 1]?.x?.sec === STATUE)) {
      // 7685 to 7690: a tie goes by the lowest current HP, then by the most recent attacker, and only then by a die.
      const l = choose(s, u, s.units.filter((h) => h.kind === 'hero' && h.at === 'in' && h.hp > 0)).tied;
      if (l.length) attach(g, u, FX('hunt'), -1, { k: 'adventure' } as never, { t: settle(g, l, 'the nearest Hero') });
    }
  },
  /** 11595: the cache holds one to three uses, and they are the finder's party's. */
  pcStock(g, f) { const s = g.s, u = s.units[c_(f).self]; g.drop(); ((scen(s).rations ??= {}) as Record<string, number>)[u.side] = g.roll(3, 'Arctic Rations'); },
  pcEat(g, f) { const s = g.s, u = s.units[c_(f).self]; g.drop(); (scen(s).rations as Record<string, number>)[u.side] -= 1; },
  /** 11574: ordinary flames go out. */
  pcSnuff(g, f) {
    const s = g.s, u = s.units[c_(f).self];
    g.drop();
    for (const o of s.objs) if (!o.gone && o.held < 0 && o.kind === 'light' && dist1(s, u.sq, o.sq) <= 4) removeObj(g, o);
    for (const x of s.units) if (x.at === 'in' && dist1(s, u.sq, x.sq) <= 4) for (const [item, out] of [['gear.torch', 'fx.gear.torch-out'], ['gear.lantern', 'fx.gear.lantern-hooded']]) if (x.items.some((i) => i.e === item) && !x.rules.some((r) => r.r === out)) attach(g, x, out, u.id, { k: 'adventure' } as never);
  },
};

const FNS: ScenarioFile['fns'] = {
  /** Is this square one of the site? */
  pcSite: (c: ECtx, q: number, name: string) => (site(c.s, name).includes(sqOf(q)) ? 1 : 0),
  /** Does this combatant stand on it? */
  pcOn: (c: ECtx, a: Uid, name: string) => { const u = c.s.units[a]; return u?.at === 'in' && cellsOfUnit(c.s, u).some((q) => site(c.s, name).includes(q)) ? 1 : 0; },
  /** Did the Source at hand affect a square within so many inches of the site? */
  pcBlast: (c: ECtx, name: string, d: number) => (((c.e?.cells ?? []) as Sq[]).some((q) => site(c.s, name).some((x) => dist1(c.s, q, x) <= near2(d))) ? 1 : 0),
  pcTouches: (c: ECtx, a: Uid, key: string, d: number) => { const u = c.s.units[a], o = objOf(c.s, key); return u && o && !o.gone && swept(c.s, u, c.e as Record<string, unknown> | undefined).some((q) => (o.cells ?? [o.sq]).some((x) => dist1(c.s, q, x) <= near2(d))) ? 1 : 0; },
  /** Have they come onto the site by this movement? */
  pcCame: (c: ECtx, a: Uid, name: string) => { const u = c.s.units[a]; return u?.at === 'in' && swept(c.s, u, c.e as Record<string, unknown> | undefined).some((q) => site(c.s, name).includes(q)) ? 1 : 0; },
  /** Stands on the square of an object of this kind that is still there. */
  pcTreads: (c: ECtx, a: Uid, kind: string) => { const u = c.s.units[a], l = swept(c.s, u, c.e as Record<string, unknown> | undefined); return c.s.objs.some((o) => o.kind === kind && !o.gone && l.includes(o.sq)) ? 1 : 0; },
  /** 11663: the Caster or Hybrid archetype. */
  pcAdept: (c: ECtx, a: Uid) => { const u = c.s.units[a]; return u.kind === 'hero' && (!u.x?.martial || u.rules.some((r) => /^cls\.(caster|hybrid)\./.test(r.r))) ? 1 : 0; },
  pcBlowSide: (c: ECtx) => (c.by >= 0 ? sideOf(c.s, c.by) : -1),
  /** Every Guardian is dead or gone. */
  pcAllDown: (c: ECtx) => (c.s.units.filter((u) => u.group && c.s.groups[u.group - 1]?.x?.sec === STATUE).every((u) => u.at === 'dead' || u.at === 'gone' || u.hp <= 0) ? 1 : 0),
  pcOfGroup: (c: ECtx, a: Uid, id: string) => { const u = c.s.units[a]; return u?.group && c.s.groups[u.group - 1]?.x?.sec === id ? 1 : 0; },
  /** 11639: the first Monster that the den has placed, also one that had to wait for room (11037): the order of the Group knows. */
  pcAlphaIs: (c: ECtx, a: Uid) => (c.s.groups.find((x) => x.x?.sent === 'pack')?.units[0] === a ? 1 : 0),
  /** 11676: a Monster of the Core Scenario itself, which no Random Monster Table lists. */
  pcUnique: (c: ECtx, a: Uid) => { const u = c.s.units[a]; return u?.kind === 'monster' && u.group && !u.tags.some((t) => t.startsWith('from:')) && !c.s.groups[u.group - 1]?.x?.rnd && !c.s.groups[u.group - 1]?.x?.sec ? 1 : 0; },
  /** On the ground, and not in the air above it. */
  pcDown: (c: ECtx, a: Uid) => { const u = c.s.units[a]; return u.z <= surface(c.s, u) ? 1 : 0; },
  pcShards: (c: ECtx, a: Uid) => ((c.s.scen.shards as Record<string, number> | undefined)?.[a] ?? 0),
  pcObjId: (c: ECtx, key: string) => objOf(c.s, key)?.id ?? -2,
  pcRations: (c: ECtx, a: Uid) => ((c.s.scen.rations as Record<string, number> | undefined)?.[c.s.units[a].side] ?? 0),
  pcDoorOpen: (c: ECtx) => (objOf(c.s, 'secret-door')?.x?.open ? 1 : 0),
};

/* ----------------------------------------------------------------- the rules */

const coins = (n: number): Op => ({ op: 'coins', n: `${n} * coin` });
const custom = (fn: string, a?: Record<string, string>): Op => ({ op: 'custom', fn, ...(a ? { a } : {}) });
const mark = (k: string): Op => custom('pcMark', { k });
const done = (id: string): Op => custom('pcDone', { id });
const gone: Op = { op: 'object', how: 'remove' };
const fact = (x: Record<string, number>): Op => ({ op: 'object', how: 'set', x });
const claim = (key: string, ...more: Op[]): Op => ({ op: 'claim', key, do: more });
/** A program that a handler runs. */
const later = (...ops: Op[]) => ({ at: 'battleStart' as const, if: '0', do: ops });
const act = (id: string, name: string, ap: number, iff: string, ops: Op[], more: Record<string, unknown> = {}) => ({ id, name, cost: { ap }, interact: true, harmful: false, if: iff, do: ops, ...more });

/** 11569, 11643: open it with Lockpicks, or force it. */
const locked = (id: string, force: number, loot: Op[]) => [
  act('pick', 'Pick the lock', 1, "self.contests && item(self, 'gear.lockpicks') > 0", [{ op: 'check', who: 'self', ab: 'DEX', about: 'lock chest', pass: [claim(id, ...loot, done(id)), gone] }]),
  act('force', 'Force the chest open', force, 'self.contests', [{ op: 'check', who: 'self', ab: 'STR', about: 'force chest', pass: [claim(id, ...loot, done(id)), gone] }]),
];
/** 11570. */
const SAGE_LOOT: Op[] = [{ op: 'treasure', n: 1 }, { op: 'table', die: 2, rows: [[1, 1, [{ op: 'treasure', table: 'arcane-scrolls', tier: 1 }]], [2, 2, [{ op: 'treasure', table: 'divine-scrolls', tier: 1 }]]] }];
/** 11595. */
const CACHE_LOOT: Op[] = [{ op: 'treasure', n: 1 }, custom('pcStock'), { op: 'grant', to: 'party', until: 'adventure', rule: FX('rations') }];
/** 11645. */
const CHEST_LOOT: Op[] = [{ op: 'treasure', n: 2 }, { op: 'grant', to: 'party', until: 'adventure', rule: FX('frost-shard') }];
/** 11595, 11624: the ice damage of the Weather. */
const WARM: NonNullable<RuleSpec['mods']> = [{ q: 'immune', v: 'ice', if: 'atk.weather' }];
/** 11625: what comes, beside the Hero. */
const beside = (key: string, m: string): Op => ({ op: 'arrive', key, units: [{ m }], at: 'self', within: 'adj' });
/** 11639. */
const DOG = 'mon.blackfire-hound', WOLF = 'mon.tundra-wolf', pack = (...units: { m: string; n?: string }[]): Op => ({ op: 'arrive', key: 'pack', units, at: 'obj:den', within: 3 });
/** One resolution is one event, however many it places (11037). */
const PACK: Op[] = [{ op: 'if', if: 'apl >= 5', then: [pack({ m: DOG }, { m: WOLF, n: '1d2' })], else: [{ op: 'if', if: 'apl >= 3', then: [pack({ m: DOG })], else: [pack({ m: WOLF })] }] }];
/** 11602, 11603: they wake, turn hostile, and strike at once, if anybody is within reach. */
const ANGER: Op[] = [
  { op: 'revoke', to: 'self', rule: WATCH },
  { op: 'hostile', who: 'self', to: 'parties' },
  { op: 'wake', who: 'self' },
  custom('pcWorth'),
  { op: 'each', of: 'nearest(enemies(self, melee))', do: [{ op: 'attack', who: 'self', at: 'it' }] },
];
/** 11575: every Guardian wakes, and each goes for the Hero who is nearest to them. */
const AWAKEN: Op[] = [
  mark('statueWoke'),
  { op: 'wake', who: 'group:Frozen Guardians' },
  custom('pcHunt'),
];
/** 11564, 11563: the icicles fall. */
const ARRIVES = ['moveStep', 'forcedEnd', 'teleported'] as const;
/** "Moves within" (1505): a Move, a Shift, or forced movement, which `pcTouches` follows along its whole way, and no teleport. */
const STRIDES = ['moveStep', 'forcedEnd'] as const;
const FALL: Op[] = [
  mark('iceFell'),
  custom('pcGone', { k: 'formation' }),
  custom('pcIcicleBefore'),
  { op: 'check', who: 'all()', if: "fn('pcOn', tgt, 'line')", ab: 'DEX', as: 'ok', about: 'hazard' },
{ op: 'set', key: 'burst', v: '1d10' }, { op: 'damage', to: 'all()', if: "fn('pcOn', tgt, 'line')", roll: "n('burst')", type: 'piercing', half: 'in($ok, tgt)' },
  { op: 'cond', to: 'all()', if: "fn('pcOn', tgt, 'line') && !in($ok, tgt)", c: 'slowed' },
  // D-804: after the Checks.
  { op: 'terrain', at: 'map', where: "fn('pcSite', $sq, 'patch')", add: ['difficult'], name: 'Fallen Icicles' },
  custom('pcIcicleAfter'),
];
/**
 * Who comes onto a marker: at a step on the ground, where a flight has landed, by forced movement across it, or by a teleport (1355). `step` runs in the middle
 * of a movement, `end` when it is over.
 */
const onto = (iff: string, step: Op[], end: Op[]) => [
  { at: 'moveStep' as const, who: 'any' as const, if: `e('kind') != 'fly' && ${iff}`, do: step },
  { at: 'moveEnd' as const, who: 'any' as const, if: `e('kind') == 'fly' && fn('pcDown', self) && ${iff}`, do: end },
  ...(['forcedEnd', 'teleported'] as const).map((at) => ({ at, who: 'any' as const, if: `fn('pcDown', self) && ${iff}`, do: end })),
];
/** 11582. */
const RUNE_BURST = 'self + others(self, 1)';
const RUNE_GO = (chill: string): Op[] => [
  custom('pcRuneGone'),
  { op: 'check', who: RUNE_BURST, ab: 'DEX', as: 'ok', about: 'hazard' },
  { op: 'set', key: 'burst', v: '1d6' }, { op: 'damage', to: RUNE_BURST, roll: "n('burst')", type: 'ice', half: 'in($ok, tgt)' },
  { op: 'grant', to: 'self', until: 'adventure', rule: FX(chill) },
];
/** 11665. */
/** The burst is the glyph's own (716): it is measured from the marker, wherever a push has carried who set it off, and however large they are. */
const GLYPH_GO: Op[] = [
  { op: 'area', at: 'obj:glyph', shape: { aura: 3 } },
  custom('pcGlyphGone'),
  { op: 'check', who: 'area', ab: 'DEX', as: 'ok', about: 'hazard', against: 'immobilized' },
  { op: 'set', key: 'burst', v: '2d6' }, { op: 'damage', to: 'area', if: '!in($ok, tgt)', roll: "n('burst')", type: 'ice' },
  { op: 'cond', to: 'area', if: '!in($ok, tgt)', c: 'immobilized' },
];
/** 11610. */
const BONES: Op[] = [mark('lairOpen'), { op: 'arrive', key: 'lair', units: [{ m: 'mon.frozen-skeleton', n: '1d2' }], at: 'obj:crack', within: 2 }];

/** 11671. */
const CRUSH: Op[] = [
  custom('pcAuroraCrush'),
  { op: 'heal', to: 'self', roll: '1d4' },
  { op: 'choose', title: 'The shard also ends one condition', opts: [{ label: 'Frightened', if: 'self.frightened', do: [{ op: 'uncond', to: 'self', c: 'frightened' }] }, { label: 'Stunned', if: 'self.stunned', do: [{ op: 'uncond', to: 'self', c: 'stunned' }] }] },
];
const wallRule = (k: number): RuleSpec => ({
  name: `Ice Wall ${k + 1}`,
  on: [
    later({ op: 'terrain', at: 'map', where: `fn('pcSite', $sq, 'w${k}')`, type: 3, name: SOLID, hidden: true }),
    later({ op: 'zone', at: 'map', where: `fn('pcSite', $sq, 'w${k}')`, veil: 'wall', until: 'adventure', name: `Ice Wall ${k + 1}` }),
    later({ op: 'unveil', at: 'map', where: `fn('pcSite', $sq, 'w${k}')`, to: 'party' }),
  ],
});

const specs: Record<string, RuleSpec> = {
  [ICICLE]: {
    name: 'Precarious Icicle Formation',
    on: [
      ...ARRIVES.map((at) => ({ at, who: 'any' as const, if: "!scen('iceFell') && fn('pcCame', self, 'formation')", do: FALL })),
      { at: 'resolved', who: 'any', if: "!scen('iceFell') && (atk.tag('explosion') || atk.tag('tremor')) && fn('pcBlast', 'formation', 3)", do: FALL },
      later(claim(ICICLE, coins(2))),
    ],
  },
  [SAGE]: {
    name: 'Frozen Sage\'s Locked Chest',
    on: [{ at: 'destroyed', who: 'any', if: "e('kind') == 'sage-ice'", do: [custom('pcThaw', { key: 'sage-chest', id: SAGE, name: 'Frozen Chest' })] }],
    acts: locked(SAGE, 1, SAGE_LOOT),
  },
  [FX('sage-ice')]: { name: 'Block of Ice', mods: [{ q: 'immune', v: 'ice' }, { q: 'vulnerable', v: 'fire' }] },
  [STATUE]: {
    name: 'Awakening Frozen Statue',
    mods: [{ q: 'noWake', if: `fn('pcOfGroup', self, '${STATUE}')` }],
    on: [
      { at: 'zeroAfter', who: 'any', if: `fn('pcOfGroup', it, '${STATUE}') && fn('pcAllDown')`, do: [custom('pcGuardiansDown')] },
      later(claim(STATUE, coins(4), { op: 'grant', to: 'party', until: 'adventure', rule: FX('heart') })),
      { at: 'interacted', who: 'any', if: "self.hero && !scen('statueWoke') && e('obj') == scen('statueChest')", do: AWAKEN },
      { at: 'resolved', who: 'any', if: "self.hero && !scen('statueWoke') && atk.hasType('fire') && (atk.power || atk.scroll || atk.magical || atk.of('special')) && fn('pcBlast', 'statue', 3)", do: AWAKEN },
    ],
    acts: [act('touch', 'Touch the Statue', 1, "self.hero && !scen('statueWoke')", AWAKEN)],
  },
  [FX('hunt')]: { name: 'Disturbed Guardian', mods: [{ q: 'priority', v: 1, if: "tgt.id == v('t')" }] },
  [FX('heart')]: {
    name: 'Heart of Glacial Ice',
    acts: [{ id: 'use', name: 'Use the Heart of Glacial Ice', cost: { ap: 1 }, harmful: false, if: "!scen('heartUsed')", do: [mark('heartUsed'), { op: 'uncond', to: 'self + others(self, 2, los)', c: 'burning' }, custom('pcSnuff')] }],
  },
  [RUNE]: {
    name: 'Icy Rune Hazard',
    on: onto("self.hero && fn('pcTreads', self, 'rune')", RUNE_GO('chill-coming'), RUNE_GO('chill')),
    acts: [
      act('spot', 'Examine the Frost Rune', 1, "self.contests && !o('spotted')", [{ op: 'check', who: 'self', ab: 'INT', about: 'search', pass: [fact({ spotted: 1 })] }]),
      act('neutralize', 'Neutralize the Frost Rune', 1, "self.contests && o('spotted')", [{ op: 'check', who: 'self', ab: 'INT', about: 'trap', pass: [{ op: 'claim', per: 'object', do: [coins(2)] }, gone] }]),
    ],
  },
  // 11564, 11582, 11665: whom the square of each marker harms. A rune waits for a Hero alone.
  [FX('under-ice')]: { name: 'Precarious Icicle Formation', mods: [{ q: 'barred', type: 'hazard', if: "!scen('iceFell')", air: true }] },
  [FX('on-rune')]: { name: 'Frost Rune', mods: [{ q: 'barred', type: 'hazard', if: 'self.hero' }] },
  [FX('on-glyph')]: { name: 'Glyph of Absolute Zero', mods: [{ q: 'barred', type: 'hazard' }] },
  [FX('chill-coming')]: {
    name: 'Numbing Cold',
    on: (['moveEnd', 'actEnd'] as const).map((at) => ({ at, do: [{ op: 'grant' as const, to: 'self', until: 'adventure' as const, rule: FX('chill') }, { op: 'revoke' as const, to: 'self', rule: FX('chill-coming') }] })),
  },
  [FX('chill')]: {
    name: 'Chilled Legs',
    mods: [{ q: 'speedHalve' }],
    on: [{ at: 'moveEnd', if: "e('act') && kind != 'shift'", do: [{ op: 'revoke', to: 'self', rule: FX('chill') }] }],
  },
  [PROPHECY]: {
    name: 'Decipher Glacial Prophecy',
    acts: [act('decipher', 'Decipher the etchings', 2, 'self.contests', [{ op: 'check', who: 'self', ab: 'INT', about: 'inscription',
      pass: [{ op: 'tally', key: 'glacial' }, { op: 'if', if: "tally('glacial', 'party') >= 2", then: [claim(PROPHECY, { op: 'grant', to: 'party', until: 'adventure', rule: FX('prophecy') }, coins(1)), gone] }],
      fail: [{ op: 'table', die: 4, rows: [[1, 1, [{ op: 'terrain', at: 'sq:self', add: ['slippery'], name: 'Slippery Ice' }]]] }] }])],
  },
  [FX('prophecy')]: { name: 'Glacial Prophecy', mods: [{ q: 'immune', v: 'ice', once: 'next', if: 'self.hero' }] },
  [CACHE]: {
    name: 'Ice-Bound Supply Cache',
    on: [
      { at: 'destroyed', who: 'any', if: "e('kind') == 'crate'", do: [custom('pcCacheOpens')] },
      later(claim(CACHE, ...CACHE_LOOT, done(CACHE))),
    ],
    acts: [act('take', 'Take the contents', 1, 'self.contests', [claim(CACHE, ...CACHE_LOOT, done(CACHE)), gone])],
  },
  [FX('crate-ice')]: { name: 'Iced-over Crate', mods: [{ q: 'vulnerable', v: 'fire blunt' }] },
  [FX('rations')]: {
    name: 'Arctic Rations',
    acts: [{ id: 'eat', name: 'Eat Arctic Rations', cost: { ap: 0 }, harmful: false, if: "fn('pcRations', self) > 0", do: [custom('pcEat'), { op: 'grant', to: 'self', until: 'nextRoundEnd', rule: FX('fed') }] }],
  },
  [FX('fed')]: { name: 'Fed on Arctic Rations', mods: WARM },
  [WATCH]: {
    name: 'Lingering Spirit of the Frozen Watch',
    mods: [{ q: 'noWake' }],
    on: [
      { at: 'aimed', if: 'atk.attack', do: [{ op: 'later', do: ANGER }] },
      later(...ANGER),
    ],
    acts: [{ id: 'pacify', name: 'Pacify the Ice Wraith', for: 'other', cost: { ap: 1 }, interact: true, harmful: false, if: 'self.contests', do: [{ op: 'check', who: 'self', ab: 'SPI',
      pass: [claim(WATCH, coins(3), { op: 'grant', to: 'self', until: 'adventure', rule: FX('horn') }, done(WATCH)), { op: 'remove', who: 'tgt', how: 'gone' }],
      fail: [{ op: 'later', do: [custom('pcAnger')] }] }] }],
  },
  [FX('watchtower')]: {
    name: 'Frozen Watchtower',
    on: (['moveStep', 'forcedEnd', 'teleported', 'placed'] as const).map((at) => ({ at, who: 'any' as const, if: "self.hero && !scen('watchCame') && fn('pcCame', self, 'watch')", do: [
      mark('watchCame'),
      { op: 'arrive' as const, key: 'watch', units: [{ m: 'mon.ice-wraith' }], at: 'self', within: 'adj' as const, awake: false, hostile: 'none' as const, rule: WATCH },
    ] })),
  },
  [FX('horn')]: {
    name: 'Frozen Watchman\'s Horn',
    acts: [{ id: 'sound', name: 'Sound the Frozen Watchman\'s Horn', cost: { ap: 1 }, limit: 'adventure', harmful: false, do: [{ op: 'grant', to: 'allies(self, 6)', rule: { name: 'Watchman\'s Call', mods: [{ q: 'av', v: 1 }] } }] }],
  },
  [LAIR]: {
    name: 'Frozen Skeleton Lair Entrance',
    on: [...STRIDES.map((at) => ({ at, who: 'any' as const, if: "self.hero && !scen('lairOpen') && fn('pcTouches', self, 'crack', 2)", do: BONES }))],
    acts: [act('search', 'Search the crack', 1, 'self.contests', [
      { op: 'if', if: "!scen('lairOpen')", then: BONES },
      { op: 'check', who: 'self', ab: 'INT', about: 'search', pass: [claim(LAIR, coins(4), { op: 'item', to: 'self', e: 'wpn.dagger', qual: ['qual.w.masterwork'] }, custom('pcDagger'), done(LAIR)), gone] },
    ])],
  },
  [FX('hoard-dagger')]: { name: 'Frozen Burial Dagger', on: [{ at: 'attackDamaged', once: 'next', do: [{ op: 'damage', to: 'tgt', roll: '1', type: 'ice' }] }] },
  [MAZE]: {
    name: 'Shifting Mirror Maze',
    on: [
      { at: 'battleStart', once: 'adventure', do: [custom('pcMazeLay')] },
      { at: 'roundEnd', if: 'round == 2 || round == 4', do: [custom('pcMazeShift')] },
      later(claim(MAZE, coins(3))),
      ...ARRIVES.map((at) => ({ at, who: 'any' as const, if: 'self.hero', do: [custom('pcMazeStep')] })),
    ],
    acts: [act('reveal', 'Study the ice wall', 1, 'self.contests', [{ op: 'check', who: 'self', ab: 'INT', about: 'search', pass: [custom('pcMazeReveal')] }])],
  },
  [FX('wall0')]: wallRule(0), [FX('wall1')]: wallRule(1), [FX('wall2')]: wallRule(2),
  [SHARD]: {
    name: 'Oracle\'s Frozen Scrying Shard',
    acts: [act('gaze', 'Gaze into the shard', 2, 'self.contests', [{ op: 'check', who: 'self', ab: 'INT',
      pass: [glimpse(custom('pcOracle')), claim(SHARD, coins(2)), gone],
      fail: [{ op: 'damage', to: 'self', roll: '1d4', type: 'ice' }, gone] }])],
  },
  [CAVE]: {
    name: 'Haunted Ice Cave',
    acts: [act('enter', 'Enter the Ice Cave', 1, 'self.contests', [{ op: 'check', who: 'self', ab: 'SPI',
      pass: [claim(CAVE, coins(1), { op: 'grant', to: 'self', until: 'roundEnd+2', rule: FX('warmstone') }), gone],
      fail: [{ op: 'if', if: 'apl <= 3', then: [beside('cave', 'mon.frost-ghoul')], else: [beside('cave', 'mon.ice-wraith')] }, gone] }])],
  },
  [FX('warmstone')]: { name: 'Warmstone', mods: WARM },
  [THIN]: {
    name: 'Thin Ice and the Sunken Relic',
    on: [
      { at: 'battleStart', once: 'adventure', do: [{ op: 'terrain', at: 'map', where: "fn('pcSite', $sq, 'thin')", add: ['difficult'], name: 'Thin Ice' }] },
      { at: 'resolved', who: 'any', if: "atk.tag('explosion') && fn('pcBlast', 'thin', 0)", do: [
        { op: 'set', key: 'burst', v: '1d6' }, { op: 'damage', to: 'all()', if: "fn('pcOn', tgt, 'thin') && fn('pcDown', tgt)", roll: "n('burst')", type: 'ice' },
        { op: 'cond', to: 'all()', if: "fn('pcOn', tgt, 'thin') && fn('pcDown', tgt)", c: 'prone' },
      ] },
    ],
    acts: [act('lift', 'Chop through and lift the Sunken Relic', 2, 'self.contests', [{ op: 'check', who: 'self', ab: 'STR',
      pass: [{ op: 'object', how: 'remove' }, { op: 'object', how: 'place', at: 'sq:self', key: 'relic', kind: 'objective', name: 'Sunken Relic', carry: true, cv: '4 * coin', pass: true, x: { sec: `'${THIN}'` } }, { op: 'object', how: 'take', of: 'obj:relic', to: 'self' }],
      fail: [{ op: 'damage', to: 'self', roll: '1d6', type: 'ice' }, { op: 'cond', to: 'self', c: 'prone' }] }])],
  },
  [WOLVES]: {
    name: 'Territorial Tundra Wolf Pack',
    on: [
      ...STRIDES.map((at) => ({ at, who: 'any' as const, if: "self.hero && !scen('packCame') && fn('pcTouches', self, 'den', 6)", do: [mark('packCame'), ...PACK] })),
      { at: 'placed', who: 'any', if: "e('kind') == 'reinforce' && fn('pcAlphaIs', it)", do: [custom('pcAlpha')] },
      { at: 'zeroAfter', who: 'any', if: "fn('pcAlphaIs', it) && fn('pcBlowSide') >= 0", do: [{ op: 'party', side: "fn('pcBlowSide')", do: [claim('pcAlpha', coins(4))] }] },
    ],
    acts: [act('search', 'Search the den', 1, 'self.contests', [{ op: 'check', who: 'self', ab: 'INT', about: 'search', pass: [claim('pcDen', coins(1)), gone] }])],
  },
  [CHEST]: {
    name: 'Ice-Bound Treasure Chest',
    on: [{ at: 'destroyed', who: 'any', if: "e('kind') == 'chest-ice'", do: [custom('pcThaw', { key: 'bound-chest', id: CHEST, name: 'Treasure Chest' })] }],
    acts: locked(CHEST, 2, CHEST_LOOT),
  },
  [FX('chest-ice')]: { name: 'Thick Ice', mods: [{ q: 'vulnerable', v: 'fire' }] },
  [FX('frost-shard')]: {
    name: 'Frost Brand Shard',
    acts: [{ id: 'attach', name: 'Attach the Frost Brand Shard', cost: { ap: 1 }, interact: true, harmful: false, limit: 'adventure', if: 'self.weapons > 0', do: [{ op: 'grant', to: 'self', until: 'adventure', rule: FX('frost-brand'), weapon: 'choose' }, { op: 'revoke', to: 'party', rule: FX('frost-shard') }] }],
  },
  [FX('frost-brand')]: { name: 'Frost Brand', mods: [{ q: 'dmg', v: 1, type: 'ice' }] },
  [TENT]: {
    name: 'Lost Explorer\'s Insulated Tent',
    on: [{ at: 'battleStart', once: 'adventure', do: [{ op: 'zone', at: 'map', where: "fn('pcSite', $sq, 'tent')", until: 'adventure', name: 'Insulated Tent', rule: { name: 'Insulated Tent', mods: [{ q: 'noWeather', if: 'self.hero' }] } }] }],
    acts: [act('search', 'Search the tent', 1, 'self.contests', [{ op: 'check', who: 'self', ab: 'INT', about: 'search',
      pass: [claim(TENT, coins(1), { op: 'pickUnits', from: { t: 'unit', who: 'allyOrSelf', range: 'global', los: false, if: 'tgt.hero' }, as: 'climber', title: 'Who carries the Climber\'s Kit?' }, { op: 'grant', to: '$climber', until: 'adventure', rule: FX('climbers-kit') }), custom('pcTentStays')] }])],
  },
  [FX('climbers-kit')]: { name: 'Climber\'s Kit', mods: [{ q: 'checkAdv', if: "ab == 'STR' && kind == 'climb'" }] },
  [ARCH]: {
    name: 'Crumbling Ice Archway',
    on: [
      { at: 'destroyed', who: 'any', if: "e('kind') == 'archway'", do: [custom('pcCollapse')] },
      later({ op: 'terrain', at: 'map', where: "fn('pcSite', $sq, 'rubble')", add: ['difficult'], name: 'Fallen Archway' }),
      later(claim(ARCH, coins(3))),
    ],
  },
  [GLYPH]: {
    name: 'Glyph of Absolute Zero',
    on: onto("fn('pcTreads', self, 'glyph')", GLYPH_GO, GLYPH_GO),
    acts: [
      act('spot', 'Look for the glyph', 1, "self.contests && !o('spotted')", [{ op: 'check', who: 'self', ab: 'INT', about: 'search', pass: [fact({ spotted: 1 })] }]),
      act('neutralize', 'Neutralize the glyph', 1, "self.contests && o('spotted') && fn('pcAdept', self)", [{ op: 'check', who: 'self', ab: 'INT', about: 'magical trap', pass: [claim(GLYPH, coins(4)), gone] }]),
    ],
  },
  [AURORA]: {
    name: 'Aurora Shard Cascade',
    on: [{ at: 'roundStart', if: 'round == 4', once: 'adventure', do: [custom('pcAurora')] },
      { at: 'died', who: 'any', if: "fn('pcShards', self) > 0", do: [custom('pcAuroraLost')] }],
    acts: [act('claim', 'Claim the Aurora Shard', 1, 'self.hero && self.contests', [custom('pcAuroraTake'), coins(2), { op: 'grant', to: 'self', until: 'adventure', rule: FX('aurora') }])],
  },
  [FX('aurora')]: {
    name: 'Claimed Aurora Shard',
    acts: [{ id: 'crush', name: 'Crush an Aurora Shard', cost: { ap: 0 }, harmful: false, if: "fn('pcShards', self) > 0", do: CRUSH }],
    // 11671: "even while Stunned", when no button can be pressed: it is offered as they become Stunned, and as their activation begins.
    on: [
      { at: 'condGained', if: "cname == 'stunned' && self.hp > 0 && fn('pcShards', self) > 0", do: [{ op: 'may', label: 'Crush an Aurora Shard', do: CRUSH }] },
      { at: 'actStart', if: "self.stunned && self.hp > 0 && fn('pcShards', self) > 0", do: [{ op: 'may', label: 'Crush an Aurora Shard', do: CRUSH }] },
    ],
  },
  [STUDY]: {
    name: 'Frozen Sage\'s Hidden Study',
    acts: [
      act('spot', 'Look for the Secret Door', 1, "self.contests && o('kind') == 'door' && !o('spotted') && !fn('pcOn', self, 'study')", [{ op: 'check', who: 'self', ab: 'INT', about: 'search', pass: [fact({ spotted: 1 })] }]),
      act('force', 'Force the Secret Door open', 1, "self.contests && o('kind') == 'door' && o('spotted') && !o('open')", [{ op: 'check', who: 'self', ab: 'STR', about: 'force door', pass: [{ op: 'object', how: 'set', x: { open: 1 }, pass: true, terrain: { type: 0 } }] }]),
      act('search', 'Search the study', 2, "self.contests && o('kind') == 'study' && fn('pcDoorOpen') && fn('pcOn', self, 'study')", [{ op: 'check', who: 'self', ab: 'INT', about: 'search',
        pass: [claim(STUDY, { op: 'item', to: 'self', e: 'scr.arcane.t1.scroll-of-ice-ray' }, coins(1), { op: 'grant', to: 'party', until: 'adventure', rule: FX('sages-insight') }), gone] }]),
    ],
  },
  [FX('sages-insight')]: { name: 'The Sage\'s Insight', mods: [{ q: 'dmgAdv', once: 'next', if: "fn('pcUnique', tgt)" }] },
  [LENS]: {
    name: 'The Aurora Lens',
    on: [],
    acts: [act('align', 'Align the Focus Pedestal', 1, "self.hero && self.contests && !o('aligned')", [
      fact({ aligned: 1 }),
      { op: 'if', if: "scen('pedestal')", then: [mark('lensLit'), claim(LENS, coins(3)), { op: 'weather', do: 'end' }], else: [mark('pedestal')] },
    ])],
  },
};

/* ------------------------------------------------------ the twenty objectives */

/** What a party may still do with the objects of an objective. */
const goals = (id: string, n: number) => (j: J): Goal[] => j.s.objs.filter((o) => !o.gone && o.x?.sec === id && o.acts?.length && o.kind !== 'sage-ice' && o.kind !== 'chest-ice').map((o) => ({ k: 'use' as const, obj: o.id, worth: n * j.coin }));
/** The ice around it, or the arch itself, that has to be broken first. */
const iced = (id: string, n: number) => (j: J): Goal[] => j.s.objs.filter((o) => !o.gone && o.x?.sec === id && o.body?.length).map((o) => ({ k: 'kill' as const, u: o.body![0], worth: n * j.coin }));
const spot = (more: Partial<SpotSpec> = {}, wide = 1, high = wide): SpotSpec => ({ min: [['zone', 6]], test: clear(wide, high), ...(wide > 1 ? { size: wide, covers: (s: State, q: Sq) => (inside(s, q, wide, high) ? block(s, q, wide, high) : null) } : {}), ...more });
/** The trap is a rule of the whole battle, so its marker says itself for whom its square is a hazard (1405, 7698, R-331). */
const snare = (o: ReturnType<typeof obj>, rule: string) => ({ ...o, rule: FX(rule) });
const obj = (id: string, kind: string, name: string, ...acts: string[]) => ({ kind, name, ...(acts.length ? { acts: acts.map((a) => `${id}#act.${a}`) } : {}) });
const one = (id: string, key: string, what: string, o: ReturnType<typeof obj>, s: SpotSpec = spot()): SecondaryDef => ({ id, rules: [id], place: [{ key, what, spot: s, obj: o }], goals: goals(id, 1) });

/** A marker that covers several squares: placed by its corner, and spread from there. */
function spread(a: Setup, key: string, cells: Sq[]): Obj | undefined {
  const o = a.s.objs.find((x) => x.key === key);
  if (o) { o.cells = cells; moved(a.s); touch(a.s); }
  return o;
}
function patch(a: Setup, cells: Sq[], name: string, type: 0 | 1 | 2 | 3, obj?: number, hid = 0): void {
  a.s.patches.push({ id: a.g.id(), cells, name, type, ...(obj === undefined ? {} : { obj }), ...(hid ? { hid } : {}) });
  a.s.terrKey = terrKeyOf(a.s);
  moved(a.s); touch(a.s);
}
const corner = (a: Setup, q: Sq, wide: number, high = wide): Sq[] => block(a.s, Math.min(q % a.s.map.w, a.s.map.w - wide) + Math.min((q / a.s.map.w) | 0, a.s.map.h - high) * a.s.map.w, wide, high);

const passable = (s: State, l: Sq[], flat: boolean): boolean => { const { w, h } = s.map, g = grid(s), d = flat ? w : 1, full = occupied(s), ok = (q: Sq, by: Sq): boolean => q >= 0 && q < w * h && (flat || ((q / w) | 0) === ((by / w) | 0)) && g.type[q] <= 1 && !full.has(q); return l.some((q) => ok(q - d, q) && ok(q + d, q)); };
/** Four squares in a row from here, east or else south, on bare ground. */
function wallFrom(s: State, q: Sq, open?: boolean): Sq[] | null {
  // 11613: rather one that can be moved through, from open ground on one side to open ground on the other.
  if (open === undefined) return wallFrom(s, q, true) ?? wallFrom(s, q, false);
  for (const [w, h] of [[4, 1], [1, 4]]) if (inside(s, q, w, h) && bare(s, block(s, q, w, h)) && (!open || passable(s, block(s, q, w, h), w === 4))) return block(s, q, w, h);
  return null;
}
const SHUT = 'The closed study';
/** The squares of the study's walls that are no corner, and the way out from each, from its first square. */
const STUDY_WALL = (w: number): [number, number][] => [[1, -w], [2, -w], [w, -1], [2 * w, -1], [w + 3, 1], [2 * w + 3, 1], [3 * w + 1, w], [3 * w + 2, w]];
/** 11674: where the Secret Door may be, so that a Hero can stand before it. */
function doors(s: State, at: Sq): Sq[] {
  const { w, h } = s.map, g = grid(s), full = occupied(s), walk = walkable(s);
  return STUDY_WALL(w).filter(([q, d]) => { const x = (at + q) % w, y = ((at + q) / w) | 0, a = x + (d === 1 ? 1 : d === -1 ? -1 : 0), b = y + (d === w ? 1 : d === -w ? -1 : 0), o = b * w + a; return a >= 0 && b >= 0 && a < w && b < h && g.type[o] <= 1 && walk[o] && !full.has(o); }).map(([q]) => at + q);
}
/** An earlier wall lies across this place: the nearest that has room (11037). */
function nearestWall(s: State, at: Sq): Sq[] | null {
  const l = Array.from({ length: s.map.w * s.map.h }, (_, q) => q).sort((a, b) => dist1(s, a, at) - dist1(s, b, at) || a - b);
  for (const q of l) { const cells = wallFrom(s, q); if (cells) return cells; }
  return null;
}
/** Room beside the statue for its Guardians: a bare square on either side, or for a Large one four squares. */
function guarded(s: State, q: Sq): boolean {
  const w = s.map.w, x = q % w, y = (q / w) | 0, free = (dx: number, dy: number): boolean => x + dx >= 0 && x + dx < w && y + dy >= 0 && y + dy < s.map.h && bare(s, [q + dx + dy * w]);
  const large = s.apl >= 3;
  // Two of them are set apart: they stand on opposite sides.
  if (!large) return free(0, -1) ? free(0, 1) : free(-1, 0) && free(1, 0);
  for (const [bx, by] of [[1, -1], [1, 0], [-2, -1], [-2, 0], [-1, 1], [0, 1], [-1, -2], [0, -2]]) if ([0, 1].every((i) => [0, 1].every((j) => free(bx + i, by + j)))) return true;
  return false;
}

const secondaries: SecondaryDef[] = [
  {
    id: ICICLE, rules: [ICICLE], place: [{ key: 'formation', what: 'the icicle formation', spot: spot({ by: 'wall ruin doorway' }), obj: snare(obj(ICICLE, 'icicles', 'Precarious Icicle Formation'), 'under-ice') }],
    prepare: (a, sq) => {
      const w = a.s.map.w, q = sq.formation, x = q % w, y = (q / w) | 0;
      // D-804: along the length of what it hangs from: the wall beside it. Where a wall or none tells nothing, a die.
      const gr = grid(a.s), solid = (dx: number, dy: number): boolean => x + dx >= 0 && y + dy >= 0 && x + dx < w && y + dy < a.s.map.h && gr.type[q + dx + dy * w] >= 2;
      const ns = solid(0, -1) || solid(0, 1), ew = solid(-1, 0) || solid(1, 0), flat = ns !== ew ? ns : a.rd([1, 0], 'which way the icicles lie') === 1;
      const line = flat ? [-1, 0, 1].filter((d) => x + d >= 0 && x + d < w).map((d) => q + d) : [-1, 0, 1].filter((d) => y + d >= 0 && y + d < a.s.map.h).map((d) => q + d * w);
      Object.assign(sites(a.s), { formation: [q], line, patch: [q, line.find((c) => c > q) ?? line[0]] });
    },
  },
  {
    id: SAGE, rules: [SAGE], place: [{ key: 'sage-ice', what: 'the Frozen Chest', spot: spot(), obj: { ...obj(SAGE, 'sage-ice', 'Frozen Chest'), hp: 10, av: 2, rule: FX('sage-ice'), x: { pass: 0 } } }],
    goals: (j) => [...iced(SAGE, 2)(j), ...goals(SAGE, 2)(j)],
  },
  {
    id: STATUE, rules: [STATUE],
    place: [{ key: 'statue', what: 'the Frozen Statue', spot: { min: [['zone', 6]], test: (s, q) => { const l = s.objs.filter((o) => o.kind === 'chest' && !o.gone); return bare(s, [q]) && guarded(s, q) && (!l.length || l.some((o) => dist1(s, o.sq, q) <= 8)); } },
      obj: { ...obj(STATUE, 'statue', 'Frozen Statue', 'touch'), x: { pass: 0 } },
      group: { name: 'Frozen Guardians', awake: false, units: [{ m: 'mon.frozen-skeleton', n: 'apl <= 2 ? 2 : 0' }, { m: 'mon.ice-elemental', n: 'apl >= 3 && apl <= 5 ? 1 : 0' }, { m: 'mon.gelid-fiend', n: 'apl >= 6 ? 1 : 0' }] } }],
    prepare: (a, sq) => {
      sites(a.s).statue = [sq.statue];
      const near = a.s.objs.filter((o) => o.kind === 'chest' && !o.gone && dist1(a.s, o.sq, sq.statue) <= 8);
      if (near.length) scen(a.s).statueChest = a.rd(near, 'which Treasure Chest the statue guards').id;
    },
  },
  { id: RUNE, rules: [RUNE], place: [{ key: 'rune', n: '1d2', what: 'a Frost Rune', spot: spot({ on: 'open' }), obj: snare(obj(RUNE, 'rune', 'Frost Rune', 'spot', 'neutralize'), 'on-rune') }], goals: goals(RUNE, 2) },
  one(PROPHECY, 'etchings', 'the etched ice wall', obj(PROPHECY, 'etchings', 'Glacial Etchings', 'decipher'), spot({ by: 'wall' })),
  {
    id: CACHE, rules: [CACHE], place: [{ key: 'crate-mark', what: 'the iced-over crate', spot: spot({ solid: (_, _q, l) => l }, 2) }],
    prepare: (a, sq) => {
      const cells = corner(a, sq['crate-mark'], 2);
      const o = a.add({ at: cells[0], key: 'crate', kind: 'crate', name: 'Iced-over Crate', hp: 20, av: 1, rule: FX('crate-ice'), x: { sec: CACHE } });
      spread(a, 'crate', cells);
      patch(a, cells, o.name, 2, o.id);
    },
    goals: (j) => [...iced(CACHE, 2)(j), ...goals(CACHE, 2)(j)],
  },
  {
    id: WATCH, rules: [FX('watchtower')], reserve: 1, place: [{ key: 'watch-mark', what: 'the ruined guard tower', spot: spot({}, 2) }],
    prepare: (a, sq) => {
      const cells = corner(a, sq['watch-mark'], 2);
      sites(a.s).watch = cells;
      a.add({ at: cells[0], key: 'watchtower', kind: 'tower', name: 'Ruined Guard Tower', x: { pass: true, sec: WATCH } });
      spread(a, 'watchtower', cells);
    },
  },
  { ...one(LAIR, 'crack', 'the crack in the ice', obj(LAIR, 'crack', 'Cracked Ice', 'search')), reserve: 1 },
  {
    id: MAZE, rules: [MAZE, FX('wall0'), FX('wall1'), FX('wall2')],
    place: [0, 1, 2].map((k) => ({ key: `wall-mark${k}`, what: 'an ice wall', spot: { min: [['zone', 4] as [string, number]], test: (s: State, q: Sq) => !!wallFrom(s, q, true), covers: (s: State, q: Sq) => wallFrom(s, q), solid: (_: State, _q: Sq, l: Sq[]) => l } })),
    prepare: (a, sq, lies) => {
      const solid = a.g.rd(3, 'which ice wall is solid', undefined, NOBODY);
      for (const k of [0, 1, 2]) {
        const at = sq[`wall-mark${k}`], chosen = lies?.[`wall-mark${k}`], cells = chosen?.length === 4 && bare(a.s, chosen) ? chosen : wallFrom(a.s, at) ?? nearestWall(a.s, at);
        if (!cells) continue;
        sites(a.s)[`w${k}`] = cells;
        a.add({ at: cells[0], key: `wall${k}`, kind: 'ice-wall', name: `Ice Wall ${k + 1}`, acts: [`${MAZE}#act.reveal`], x: { pass: true, sec: MAZE } });
        spread(a, `wall${k}`, cells);
        if (k === solid) patch(a, cells, SOLID, 3, undefined, 3);
      }
    },
  },
  one(SHARD, 'scrying', 'the Scrying Shard', obj(SHARD, 'scrying-shard', 'Frozen Scrying Shard', 'gaze')),
  { ...one(CAVE, 'cave', 'the Ice Cave Entrance', obj(CAVE, 'cave', 'Ice Cave Entrance', 'enter')), reserve: 1 },
  {
    id: THIN, rules: [THIN], place: [{ key: 'thin-mark', what: 'the Thin Ice', spot: spot({ on: 'open' }, 4) }],
    prepare: (a, sq) => {
      const cells = corner(a, sq['thin-mark'], 4);
      sites(a.s).thin = cells;
      a.add({ at: cells[0], key: 'thin-ice', kind: 'relic', name: 'Sunken Relic under the ice', acts: [`${THIN}#act.lift`], x: { pass: true, sec: THIN } });
      spread(a, 'thin-ice', cells);
    },
    goals: goals(THIN, 4),
  },
  { ...one(WOLVES, 'den', 'the Tundra Wolf Den', obj(WOLVES, 'den', 'Tundra Wolf Den', 'search'), spot({ max: [['edge', 3]] })), reserve: 1 }, // R-23: "near" is within 3".
  {
    id: CHEST, rules: [CHEST], place: [{ key: 'chest-ice', what: 'the ice-bound Treasure Chest', spot: spot(), obj: { ...obj(CHEST, 'chest-ice', 'Ice-Bound Treasure Chest'), hp: 10, av: 2, rule: FX('chest-ice'), x: { pass: 0 } } }],
    goals: (j) => [...iced(CHEST, 3)(j), ...goals(CHEST, 3)(j)],
  },
  {
    id: TENT, rules: [TENT], place: [{ key: 'tent-mark', what: 'the Tent', spot: spot({}, 2) }],
    prepare: (a, sq) => {
      const cells = corner(a, sq['tent-mark'], 2);
      sites(a.s).tent = cells;
      a.add({ at: cells[0], key: 'tent', kind: 'tent', name: 'Insulated Tent', acts: [`${TENT}#act.search`], x: { pass: true, sec: TENT } });
      spread(a, 'tent', cells);
    },
    goals: goals(TENT, 1),
  },
  {
    id: ARCH, rules: [ARCH], place: [{ key: 'arch-mark', what: 'the ice archway', spot: spot({}, 3) }],
    prepare: (a, sq) => {
      const cells = corner(a, sq['arch-mark'], 3);
      // 3" x 2" of the 3" x 3" that it covered.
      sites(a.s).rubble = cells.slice(0, 6);
      const o = a.add({ at: cells[0], key: 'archway', kind: 'archway', name: 'Ice Archway', hp: 20, av: 1, x: { pass: true, sec: ARCH } });
      spread(a, 'archway', cells);
      // D-815: it spans the path, and is Open Terrain (857).
      patch(a, cells, o.name, 0, o.id);
    },
    goals: iced(ARCH, 3),
  },
  one(GLYPH, 'glyph', 'the glyph', snare(obj(GLYPH, 'glyph', 'Glyph of Absolute Zero', 'spot', 'neutralize'), 'on-glyph'), spot({ on: 'doorway bridge floor open' })),
  { id: AURORA, rules: [AURORA], goals: goals(AURORA, 2) },
  {
    id: STUDY, rules: [STUDY], place: [{ key: 'study-mark', what: 'the ruined building with the Secret Door', spot: { ...spot({ on: 'open' }, 4), test: (s, q) => clear(4, 4)(s, q) && doors(s, q).length > 0, solid: (_, _q, l) => l } }],
    prepare: (a, sq) => {
      const w = a.s.map.w, cells = corner(a, sq['study-mark'], 4), at = cells[0];
      const room = block(a.s, at + w + 1, 2, 2), l = doors(a.s, at);
      // 11674: a Hero has to stand outside and adjacent to it.
      const door = a.rd(l.length ? l : STUDY_WALL(w).map(([q]) => at + q), 'where the Secret Door is');
      sites(a.s).study = room;
      patch(a, cells.filter((q) => q !== door && !room.includes(q)), 'Ruined walls', 3);
      a.add({ at: door, key: 'secret-door', kind: 'door', name: 'Secret Door', acts: [`${STUDY}#act.spot`, `${STUDY}#act.force`], terrain: { type: 3 }, x: { sec: STUDY } });
      a.add({ at: room[0], key: 'study', kind: 'study', name: 'Frozen Sage\'s Study', acts: [`${STUDY}#act.search`], x: { pass: true, sec: STUDY } });
      spread(a, 'study', room);
      // Until everybody has their place the room is shut, so that nobody starts inside. `ready` opens it.
      a.s.patches.push({ id: a.g.id(), cells: room, name: SHUT, type: 3, obj: a.s.objs.find((o) => o.key === 'study')!.id });
      a.s.terrKey = terrKeyOf(a.s); moved(a.s); touch(a.s);
    },
    settled: (s) => { s.patches = s.patches.filter((p) => p.name !== SHUT); s.terrKey = terrKeyOf(s); moved(s); touch(s); },
    goals: goals(STUDY, 1),
  },
  {
    id: LENS, rules: [LENS], place: [{ key: 'lens', what: 'the Aurora Lens', spot: { max: [['centre', 1]], test: (s, q) => bare(s, [q]) }, obj: obj(LENS, 'lens', 'Aurora Lens') }],
    prepare: (a, sq) => {
      const s = a.s, w = s.map.w, q = sq.lens, x = q % w, y = (q / w) | 0;
      const pairs: [Sq, Sq][] = [];
      for (let dy = -9; dy <= 9; dy++) for (let dx = -9; dx <= 9; dx++) {
        if (dy < 0 || (!dy && dx <= 0) || Math.abs(dx) > x || x + Math.abs(dx) >= w || dy > y || y + dy >= s.map.h) continue;
        const p: [Sq, Sq] = [q + dy * w + dx, q - dy * w - dx];
        if (p.every((c) => bare(s, [c]) && dist1(s, c, q) <= 18)) pairs.push(p);
      }
      // As far apart as the ground allows.
      const far = Math.max(0, ...pairs.map((p) => dist1(s, p[0], q))), l = pairs.filter((p) => dist1(s, p[0], q) >= Math.min(far, 8));
      if (!l.length) return;
      a.rd(l, 'where the Focus Pedestals stand').forEach((c, i) => a.add({ at: c, key: `pedestal${i + 1}`, kind: 'pedestal', name: 'Focus Pedestal', acts: [`${LENS}#act.align`], x: { pass: true, sec: LENS } }));
    },
    goals: goals(LENS, 2),
  },
];

export default {
  batch: 'sec-pale-city',
  source: '11661-11783',
  secondaries,
  specs,
  ops: OPS,
  fns: FNS,
  numbers: {
    ...Object.fromEntries([SAGE, PROPHECY, LAIR, SHARD, CHEST, TENT, ARCH, STUDY].map((id) => [id, 'Its marker is kept 6" from the deployment zones, which the text leaves open.'])),
    [ICICLE]: 'The line is 1" x 3" and its patch 1" x 2".',
    [FX('watchtower')]: 'Beside the Hero, diagonals included.',
    [CAVE]: 'Beside the Hero, diagonals included.',
  },
} satisfies ScenarioFile;
