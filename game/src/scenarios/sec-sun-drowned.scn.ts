// The twenty Secondary Objectives of the Sun-Drowned (11686-11800).
//
// Each entry is one SecondaryDef and one rule under its ledger id, so that the Coins which it pays count for the entry (14841).
// Reward Claims (11193): once across all parties, unless a limit is printed.
import type { G } from '../engine/core.ts';
import type { ECtx } from '../engine/expr.ts';
import { ctx, NOISE, type Ctx } from '../engine/flow.ts';
import { distHalf, grid, los, terrKeyOf } from '../engine/geom.ts';
import { placeAt, sqOf } from '../engine/place.ts';
import { moved, touch } from '../engine/query.ts';
import { area, objCells, surface } from '../engine/space.ts';
import { lasting } from '../engine/setup.ts';
import { inGroup } from '../engine/object.ts';
import { TAG, type Frame, type SizeCode, type Obj, type Op, type RuleSpec, type Side, type Sq, type State, type Uid, type Unit } from '../engine/types.ts';
import { addObj, claim as claimKey, credit, removeObj, takeLoot } from './objects.ts';
import type { J } from './judge.ts';
import { featuresOf, held, occupied } from './placing.ts';
import type { ScenarioFile, SecondaryDef, SpotSpec } from './types.ts';

const ID = (k: string): string => `sec.sun-drowned.${k}`;
const GEYSER = ID('sudden-sand-geyser-eruption'), OASIS = ID('shimmering-oasis-contested'), NEST = ID('giant-scorpions-guarded-nest'), PLATE = ID('ancient-tomb-entrance-hazard');
const STONE = ID('sunstone-monoliths-blessing-curse'), CARAVAN = ID('lost-caravans-secure-strongbox'), CURSE = ID('curse-of-the-desiccated-king'), AMBUSH = ID('constrictor-ambush');
const DUNE = ID('collapsing-dune-hazard'), CAIRNS = ID('nomads-hidden-water-stash'), VULTURE = ID('vultures-eye-on-the-fallen'), SCAR = ID('scorched-earth-scar');
const TOMB = ID('tomb-dead-awakening'), WHISPERS = ID('whispering-winds-of-prophecy'), BLOOM = ID('desert-bloom-oasis-fleeting'), CRAWLER = ID('abandoned-smugglers-sandcrawler');
const GLYPH = ID('glyph-of-the-burning-sun'), WIND = ID('thirsting-wind-predators-emergence'), MAP = ID('treasure-map-piece-desert-ruin'), MIRROR = ID('the-solar-reflector-array');
const FX = (k: string): string => `fx.sec-sun-drowned.${k}`;

/* ------------------------------------------------------------------- words */

const custom = (fn: string, a?: Record<string, unknown>): Op => ({ op: 'custom', fn, ...(a ? { a } : {}) }) as Op;
const coins = (n: number): Op => ({ op: 'coins', n: `${n} * coin` });
const claim = (key: string, ...more: Op[]): Op => ({ op: 'claim', key, do: more });
const fact = (x: Record<string, number>): Op => ({ op: 'object', how: 'set', x });
const done = (id: string): Op => custom('sd.done', { id });
const rolled = (id: string): string => `fn('rolled', '${id}')`;
const open = (id: string, name: string, ap: number, more: Record<string, unknown>) => ({ id, name, cost: { ap }, interact: true, harmful: false, ...more }) as NonNullable<RuleSpec['acts']>[number];

/* ------------------------------------------------------------------- ground */

const BLOCKED = TAG.difficult | TAG.dangerous | TAG.shallow | TAG.deep | TAG.pit;
/** Open Terrain: no type, and no tag that makes it something else. */
const isOpen = (s: State, q: Sq): boolean => { const g = grid(s); return g.type[q] === 0 && !(g.tags[q] & BLOCKED) && !held(s).includes(q); };
/** The squares of a rectangle, or null where it leaves the board. */
const rect = (s: State, q: Sq, rw: number, rh: number): Sq[] | null => {
  const { w, h } = s.map, x = q % w, y = (q / w) | 0;
  if (x + rw > w || y + rh > h) return null;
  return Array.from({ length: rw * rh }, (_, i) => q + (i % rw) + ((i / rw) | 0) * w);
};
const openRect = (rw: number, rh: number) => (s: State, q: Sq): boolean => !!rect(s, q, rw, rh)?.every((c) => isOpen(s, c));
/** An object that covers more than one square, and the ground that it makes. */
function spread(g: G, o: Obj, rw: number, rh: number, type?: 0 | 1 | 2, tags = 0): void {
  const s = g.s, cells = rect(s, o.sq, rw, rh);
  if (!cells) return;
  o.cells = cells;
  if (type !== undefined || tags) lay(g, cells, o.name, type, tags);
  moved(s); touch(s);
}
function lay(g: G, cells: Sq[], name: string, type?: 0 | 1 | 2, tags = 0): void {
  const s = g.s, gr = grid(s);
  for (const q of cells) s.patches.push({ id: g.id(), cells: [q], name, type: (type ?? gr.type[q]) as 0, addTags: tags, elev: gr.elev[q] });
  s.terrKey = terrKeyOf(s); moved(s); touch(s);
}
const find = (s: State, key: string): Obj | undefined => s.objs.find((o) => o.key === key);
const cellsOfUnit = (s: State, u: Unit): Sq[] => rect(s, u.sq, Math.max(1, u.sz), Math.max(1, u.sz)) ?? [u.sq];
/** Half squares between an object and a combatant, or another object. */
const gapTo = (s: State, o: Obj, sq: Sq, sz: SizeCode = 1): number => Math.min(...objCells(o).map((c) => distHalf(s.map.w, c, 1, sq, sz)));

/* ------------------------------------------------------------------- handlers */

const c_ = (f: Frame): Ctx => f.v.c as Ctx;
const facts = (s: State): Record<string, unknown> => s.scen as Record<string, unknown>;
/** Runs the program of a helper for somebody, in the name of an entry, so that its Coins count for it (14841). */
const run = (g: G, self: Uid, path: string, ent: string, names?: Record<string, number>): void => { g.push('prog', { c: ctx({ self, tgt: self, by: self, own: self, ent, ...(names ? { names } : {}) }), ps: [{ p: path, i: 0 }] }); };
/** 15264: the campaign gives every party this rule, and no other battle does. */
const campaign = (s: State): boolean => s.global.some((x) => x.r === 'rule.11-1-5.recover-gear') || s.units.some((u) => u.rules.some((x) => x.r === 'rule.11-1-5.recover-gear'));
const groupOf = (s: State, key: string): Unit[] => s.units.filter((u) => u.group && !!s.groups[u.group - 1] && inGroup(s.groups[u.group - 1], key));
const alive = (u: Unit | undefined): boolean => !!u && u.at !== 'dead';
const complete = (s: State, id: string): void => { (((facts(s)).$sec ??= {}) as Record<string, number>)[id] = 1; };
/** "Within the Sealed Tomb" (11760): the free square of the tomb that has the most free squares of the tomb right beside it, so that two find room. */
function insideTomb(s: State, o: Obj): Sq {
  const w = s.map.w, taken = new Set(s.units.filter((u) => u.at === 'in' && u.kind !== 'thing').flatMap((u) => cellsOfUnit(s, u))), free = objCells(o).filter((q) => !taken.has(q));
  const beside = (q: Sq): number => [-w, -1, 1, w].filter((d) => free.includes(q + d)).length;
  return free.sort((a, b) => beside(b) - beside(a) || b - a)[0] ?? o.sq;
}
/** The Treasure Chests that have been opened since `key` last looked. */
function looted(s: State, key: string): Obj[] {
  const seen = (facts(s)[`sdSeen-${key}`] ??= []) as number[];
  const out = s.objs.filter((o) => o.kind === 'chest' && o.gone && !seen.includes(o.id));
  seen.push(...out.map((o) => o.id));
  return out;
}

const OPS: ScenarioFile['ops'] = {
  /** A Reward that is no Coins completes its objective (14841). */
  'sd.done'(g, f) { const a = f.v.a as { id: string }; g.drop(); complete(g.s, a.id); },
  'sd.mark'(g, f) { const a = f.v.a as { k: string }; g.drop(); facts(g.s)[a.k] = 1; },
  /** 11713: somebody has opened a chest. Whoever acted last is whoever looted it. */
  'sd.loot'(g, f) {
    const s = g.s, u = s.units[c_(f).self], a = f.v.a as { k: 'curse' | 'tomb' | 'map' };
    g.drop();
    if (!u) return;
    for (const o of looted(s, a.k)) {
      if (a.k === 'curse' && o.key === s.scen.sdCursed && u.kind === 'hero' && s.scen.sdCursedHero === undefined) {
        facts(s).sdCursedHero = u.id;
        run(g, u.id, `${FX('curse-take')}#on.0.do`, CURSE);
      }
      if (a.k === 'tomb') {
        const tomb = find(s, 'tomb');
        if (u.kind === 'hero' && tomb && !s.scen.sdWoken && gapTo(s, tomb, o.sq) <= 12) run(g, u.id, `${FX('tomb-wake')}#on.0.do`, TOMB, { in: placeAt(insideTomb(s, tomb)) });
      }
      if (a.k === 'map' && o.key === s.scen.sdMapChest) {
        if (!claimKey(g, u.side as Side, MAP)) continue;
        complete(s, MAP);
        takeLoot(g, u, { coins: 5 * (2 + 4 * s.apl), items: [] }, 'Map Piece', MAP);
        // 11792: in a campaign two Pieces are sold together for more.
        if (campaign(s)) lasting(s, { side: u.side as 0 | 1, ent: MAP, name: 'Map Piece', kind: 'loot', goods: { n: 0, pair: 10 * (2 + 4 * s.apl) } });
      }
    }
  },
  /** 11760: a search wakes them as well. */
  'sd.wake'(g, f) { const s = g.s, tomb = find(s, 'tomb'); g.drop(); if (tomb && !s.scen.sdWoken) run(g, c_(f).self, `${FX('tomb-wake')}#on.0.do`, TOMB, { in: placeAt(insideTomb(s, tomb)) }); },
  /** 11728: the party of a Cursed Hero who lives through the adventure. */
  'sd.curseEnd'(g) {
    const s = g.s, u = s.units[s.scen.sdCursedHero as number];
    g.drop();
    if (!u || !alive(u) || s.scen.sdCursePaid) return;
    facts(s).sdCursePaid = 1;
    credit(g, u.side as Side, { n: 5 * (2 + 4 * s.apl), why: 'Curse of the Desiccated King', kind: 'secondary', ent: CURSE, banked: true });
  },
  /** 11732: the first Hero to set foot in the area of the true marker. */
  'sd.ambush'(g, f) {
    const s = g.s, c = c_(f), a = f.v.a as { all?: boolean } | undefined;
    g.drop();
    if (s.scen.sdSprung) return;
    const who = a?.all ? s.units.filter((u) => u.kind === 'hero' && u.at === 'in') : [s.units[c.self]];
    for (const u of who) {
      if (!u || u.at !== 'in' || u.kind !== 'hero') continue;
      const feet = cellsOfUnit(s, u), o = a?.all ? s.objs.find((x) => x.x?.sec === AMBUSH && !x.gone && objCells(x).some((q) => feet.includes(q))) : s.objs[c.names?.obj as number];
      if (!o || o.secret !== 'true') continue;
      facts(s).sdSprung = 1;
      delete o.known;
      g.emit('secret', { obj: o.id, name: o.name, face: o.secret });
      run(g, u.id, `${FX('ambush-spring')}#on.0.do`, AMBUSH);
      return;
    }
  },
  /** 11738: the dune face comes down on everybody who is on it, and on nobody in the air above it (1325, R-327). */
  'sd.collapse'(g, f) {
    // Whoever ended an activation there, or whose Explosion it was, brought it down, and so defeats whom it kills (10.6.4).
    const s = g.s, o = find(s, 'dune'), by = c_(f).self;
    g.drop();
    if (!o || s.scen.sdFallen) return;
    facts(s).sdFallen = 1;
    const cs = objCells(o), w = s.map.w;
    // Collapsing terrain wakes the Resting Groups within 6" by itself (7626, D-628).
    NOISE.heard(g, cs, by);
    const mean = (l: number[]): number => Math.round(l.reduce((a, b) => a + b, 0) / l.length);
    facts(s).sdTop = mean(cs.map((q) => (q / w) | 0)) * w + mean(cs.map((q) => q % w));
    const who = s.units.filter((u) => u.at === 'in' && u.kind !== 'thing' && u.z <= surface(s, u) && cellsOfUnit(s, u).some((q) => cs.includes(q)));
    facts(s).sdOnDune = who.map((u) => u.id);
    run(g, by, `${FX(who.length ? 'dune-fall' : 'dune-slope')}#on.0.do`, DUNE);
  },
  /** 11743: what lies beneath. */
  'sd.cairn'(g, f) {
    const s = g.s, c = c_(f), u = s.units[c.self], o = s.objs[c.names?.obj as number];
    g.drop();
    if (!o || o.gone) return;
    const water = o.secret === 'water';
    delete o.known;
    g.emit('secret', { obj: o.id, name: o.name, face: o.secret });
    removeObj(g, o, 'dismantled');
    run(g, u.id, `${FX(water ? 'cairn-water' : 'cairn-blank')}#on.0.do`, CAIRNS);
  },
  /**
   * 11748: "reduced to 0 HP and remains Knocked Out". The Injuries Roll (5.8.1) can bring a Hero back at once, and it comes after the triggers of the fall:
   * so this waits beneath the fall until that is settled.
   */
  'sd.flock'(g, f) {
    const s = g.s, u = s.units[c_(f).self];
    if (f.step === 0) {
      const i = s.stack.findLastIndex((x) => x.op === 'zero' && x.v.u === u.id);
      f.step = 1;
      if (i >= 0) { s.stack.pop(); s.stack.splice(i, 0, { op: f.op, step: 1, v: { ...f.v, down: 1 } }); }
      return;
    }
    if (f.step === 1 && u.at === 'in' && u.hp <= 0 && !s.scen.sdFlock) { f.step = 2; facts(s).sdFlock = 1; run(g, u.id, `${FX('flock-come')}#on.0.do`, VULTURE); return; }
    if (f.v.down) g.pop(); else g.drop();
  },
  /** 11748: no adjacent ally came in time. */
  'sd.gorge'(g) {
    const s = g.s, u = s.units.find((x) => x.rules.some((r) => r.r === FX('flock')));
    g.drop();
    if (!u) return;
    run(g, u.id, `${FX('flock-gone')}#on.0.do`, VULTURE);
    // R-248: whoever has died, or left in any other way, took the marker off without effect.
    if (u.at !== 'in') return;
    if (campaign(s)) { (u.x ??= {}).injuryMod = Number(u.x?.injuryMod ?? 0) - 2; g.emit('note', { k: 'text', text: `${u.name} suffers -2 on their next Injuries Roll.` }); } else credit(g, u.side as Side, { n: -2 * (2 + 4 * s.apl), why: 'Gear dropped to the vultures', kind: 'other', ent: VULTURE });
  },
  /** 11768: 9" from the centre in a Random Direction, or the nearest place that keeps the printed terms. */
  'sd.bloom'(g) {
    const s = g.s, { w, h } = s.map;
    g.drop();
    const d = g.roll(8, 'Random Direction') - 1, dx = [0, 1, 1, 1, 0, -1, -1, -1][d], dy = [-1, -1, 0, 1, 1, 1, 0, -1][d];
    // In half squares. A diagonal square counts 1 1/2", so 9" along a diagonal is 6 squares each way.
    const far = dx && dy ? 12 : 18, tx = w + far * dx, ty = h + far * dy;
    let best: Sq[] = [], min = 1e9;
    for (let q = 0; q < w * h; q++) {
      const x = q % w, y = (q / w) | 0;
      if (x < 6 || y < 6 || x + 2 > w - 6 || y + 2 > h - 6 || !openRect(2, 2)(s, q)) continue;
      if (s.objs.some((o) => !o.gone && o.held < 0 && objCells(o).some((c) => rect(s, q, 2, 2)!.includes(c)))) continue;
      const ex = Math.abs(2 * x + 2 - tx), ey = Math.abs(2 * y + 2 - ty), n = 2 * Math.max(ex, ey) + Math.min(ex, ey);
      if (n < min) { min = n; best = [q]; } else if (n === min) best.push(q);
    }
    if (!best.length) return;
    const at = best.length === 1 ? best[0] : best[g.rd(best.length, 'where the Fleeting Oasis rises')];
    const o = addObj(g, { at, key: 'bloom', kind: 'water', name: 'Fleeting Oasis', acts: [`${BLOOM}#act.drink`], x: { pass: true, sec: BLOOM } });
    spread(g, o, 2, 2);
  },
  'sd.fade'(g) { const o = find(g.s, 'bloom'); g.drop(); if (o) removeObj(g, o, 'vanished'); },
  /** 11797: a straight line that the Hero chose. Was the Vault in it? */
  'sd.vault'(g, f) {
    const s = g.s, c = c_(f), u = s.units[c.self], v = find(s, 'vault'), cells = (c.names?.cells ?? []) as Sq[];
    g.drop();
    if (v && !s.scen.sdVault && objCells(v).some((q) => cells.includes(q))) { facts(s).sdVault = 1; run(g, u.id, `${FX('vault-open')}#on.0.do`, MIRROR); }
  },
};

const FNS: ScenarioFile['fns'] = {
  'sd.claimed': (c: ECtx, key: string) => (((c.s.scen.$claims ?? {}) as Record<string, number>)[key] === undefined ? 0 : 1),
  /** 11703, R-230: the Scorpion is within 3" of the Nest, and not yet defeated. */
  'sd.guarded': (c: ECtx) => { const o = find(c.s, 'nest'); return o && c.s.units.some((u) => u.group && c.s.groups[u.group - 1]?.x?.sec === NEST && u.at === 'in' && u.hp > 0 && gapTo(c.s, o, u.sq, u.sz) <= 6) ? 1 : 0; },
  'sd.allDown': (c: ECtx, key: string) => (groupOf(c.s, key).every((u) => u.at !== 'in' || u.hp <= 0) ? 1 : 0),
  /** The party that dealt the blow. A blow of nobody in solo play is that of the party. */
  'sd.blow': (c: ECtx) => { const u = c.by >= 0 ? c.s.units[c.by] : undefined; return u && u.side !== 2 ? u.side : c.s.opts.mode === 'pve' ? 0 : -1; },
  'sd.landed': (c: ECtx, u: Uid) => (u >= 0 && c.s.units[u].z <= surface(c.s, c.s.units[u]) ? 1 : 0),
  'sd.onDune': (c: ECtx, a: Uid) => (((c.s.scen.sdOnDune ?? []) as Uid[]).includes(a) ? 1 : 0),
  'sd.onTop': (c: ECtx, a: Uid) => (c.s.units[a].sq === c.s.scen.sdTop ? 1 : 0),
  /** The way down from the middle of the dune, as a direction of 10.1 (1 North, clockwise). */
  'sd.down': (c: ECtx, a: Uid) => {
    const w = c.s.map.w, q = c.s.units[a].sq, top = c.s.scen.sdTop as number, dx = Math.sign((q % w) - (top % w)), dy = Math.sign(Math.floor(q / w) - Math.floor(top / w));
    return [[8, 1, 2], [7, 1, 3], [6, 5, 4]][dy + 1][dx + 1];
  },
  'sd.duneSq': (c: ECtx, at: number) => { const o = find(c.s, 'dune'); return o && objCells(o).includes(sqOf(at)) ? 1 : 0; },
  /** 11760: a square of the Sealed Tomb, and whether somebody stands in it. */
  'sd.tombSq': (c: ECtx, at: number) => { const o = find(c.s, 'tomb'); return o && objCells(o).includes(sqOf(at)) ? 1 : 0; },
  'sd.inTomb': (c: ECtx, a: Uid) => { const o = find(c.s, 'tomb'); return o && cellsOfUnit(c.s, c.s.units[a]).some((q) => objCells(o).includes(q)) ? 1 : 0; },
  'sd.aim': (c: ECtx, at: number) => { const o = find(c.s, 'reflector'), q = sqOf(at); return o && !objCells(o).includes(q) && gapTo(c.s, o, q) <= 24 ? 1 : 0; },
};

/* ------------------------------------------------------------------ the rules */

const loot = (k: 'curse' | 'tomb' | 'map'): RuleSpec['on'] => (['actionDone', 'treasure'] as const).map((at) => ({ at, who: 'any' as const, do: [custom('sd.loot', { k })] }));
/** A program that a handler runs: never a trigger of its own. */
const prog = (name: string, ops: Op[]): RuleSpec => ({ name, on: [{ at: 'battleStart', if: '0', do: ops }] });
const ambushers = (m: string, n: string | number): Op[] => [
  { op: 'arrive', key: 'sun-ambush', units: [{ m, n }], at: 'self', within: 'adj', cv: true, rule: FX('ambush') },
];
const placed = (m: string, n: string | number, key: string, within: number | 'adj', cv = false): Op => ({ op: 'arrive', key, units: [{ m, n }], at: 'self', within, ...(cv ? { cv: true } : {}) });
const DRAINED: Op = { op: 'grant', to: 'self', until: 'adventure', rule: { name: 'Drained', on: [{ at: 'actStart', once: 'next', do: [{ op: 'ap', to: 'self', n: -1 }] }] } };
const COLLAPSE_SLOPE: Op = { op: 'zone', at: 'map', where: "fn('sd.duneSq', $sq)", terrain: { tags: ['difficult'] }, until: 'adventure', name: 'Collapsed Slope' };

const specs: Record<string, RuleSpec> = {
  // 11734: also for whoever had to wait for room.
  [FX('ambush')]: { name: 'Ambush', mods: [{ q: 'dmgAdv', once: 'next', if: 'atk.attack' }] },
  [FX('geyser-call')]: {
    name: 'Sudden Sand Geyser',
    on: [{ at: 'roundStart', if: 'round == 2', once: 'adventure', do: [{ op: 'party', side: rolled(GEYSER), do: [
      { op: 'pickSquare', from: { t: 'square', range: 'global', los: false, if: "terrain($sq, 'open')" }, as: 'vent', title: 'Place the Geyser Vent in an open area.' },
      { op: 'object', how: 'place', at: '$vent', key: 'vent', kind: 'marker', name: 'Geyser Vent', pass: true, x: { sec: `'${GEYSER}'` }, rule: GEYSER },
    ] }] }],
  },
  [GEYSER]: {
    name: 'Geyser Vent',
    on: [{ at: 'monsterPhaseStart', within: 2, whole: true, do: [
      { op: 'check', who: 'area', ab: 'DEX', against: 'blinded move', fail: [{ op: 'table', die: 3, rows: ([1, 2, 3] as const).map((d): [number, number, Op[]] => [d, d, [{ op: 'push', to: 'tgt', d, from: 'obj' }]]) }, { op: 'cond', to: 'tgt', c: 'blinded' }] },
      { op: 'if', if: "!o('erupted')", then: [{ op: 'zone', at: 'obj', shape: { aura: 2 }, name: 'Geyser Ground', until: 'adventure', still: true, terrain: { tags: ['difficult'] } }, fact({ erupted: 1 })] },
    ] }],
    acts: [open('gather', 'Gather glassy fragments', 1, { if: `self.hero && self.contests && o('erupted') && !fn('sd.claimed', '${GEYSER}')`, do: [{ op: 'check', who: 'self', ab: 'DEX', pass: [claim(GEYSER, coins(2))] }] })],
  },
  [OASIS]: {
    name: 'Shimmering Oasis',
    acts: [open('drink', 'Drink from the Oasis', 1, { if: 'self.hero && self.contests', caps: [{ n: 4 }, { n: 1, per: 'unit' }], do: [
      { op: 'heal', to: 'self', roll: '1d4 + 1' },
      { op: 'tally', key: 'oasis' },
      // "One Drink for each Hero who starts the adventure, up to 4."
      { op: 'if', if: "tally('oasis') >= fn('drinks')", then: [claim(OASIS, coins(3)), { op: 'object', how: 'set', name: 'Dry Oasis' }] },
      { op: 'tally', key: 'sundrink' },
    ] })],
  },
  [NEST]: {
    name: 'Giant Scorpion\'s Guarded Nest',
    acts: [open('search', 'Search the Nest', 1, { if: "self.contests && !fn('sd.guarded')", do: [{ op: 'check', who: 'self', ab: 'INT', about: 'search', pass: [
      claim(NEST, coins(4), { op: 'grant', to: 'self', until: 'adventure', rule: FX('venom-bottle') }, { op: 'object', how: 'remove' }),
    ] }] })],
  },
  [FX('venom-bottle')]: {
    name: 'Scorpion Venom',
    acts: [open('apply', 'Apply Scorpion Venom', 1, { target: [{ t: 'item', if: "n('held') == 1", label: 'Choose the weapon' }], do: [
      { op: 'coat', item: 't0', rule: FX('venom'), until: 'adventure' }, { op: 'revoke', to: 'self', rule: FX('venom-bottle') },
    ] })],
  },
  [FX('venom')]: {
    name: 'Scorpion Venom',
    on: [{ at: 'venomed', do: [
      { op: 'cond', to: 'tgt', c: 'poisoned', d: 4 },
      { op: 'check', who: 'tgt', ab: 'STR', terrain: false, fail: [{ op: 'grant', to: 'tgt', until: 'adventure', rule: { name: 'Envenomed', on: [{ at: 'actStart', once: 'next', do: [{ op: 'ap', to: 'self', n: -1 }] }] } }] },
    ] }],
  },
  [PLATE]: {
    name: 'Pressure Plate', tags: ['trap'],
    // R-327: a flight, or a fall, moves onto it where it ends.
    on: (['enters', 'moveEnd', 'fell'] as const).map((at) => ({ at, who: 'any' as const, within: 0, if: `!o('sprung') && !o('safe') && !self.thing && treads(self, '${at}')`, do: [
      fact({ sprung: 1 }), { op: 'check', who: 'self', ab: 'DEX', fail: [{ op: 'damage', to: 'self', roll: '1d10', type: 'piercing' }] },
    ] as Op[] })),
    acts: [
      // 11808: a Check made to spot is a search too, as Keen Scout (15686) counts it, like the other hazards that must be spotted.
      open('spot', 'Spot the hazard', 1, { if: "self.contests && !o('spotted') && !o('safe') && !o('sprung')", do: [{ op: 'check', who: 'self', ab: 'INT', about: 'trap search', pass: [fact({ spotted: 1 })] }] }),
      open('disarm', 'Neutralize the hazard', 1, { if: "self.contests && o('spotted') && !o('safe') && !o('sprung')", do: [{ op: 'check', who: 'self', ab: 'DEX', about: 'trap', pass: [
        fact({ safe: 1 }), claim(PLATE, coins(3), { op: 'item', to: 'self', e: 'wpn.dagger', qual: ['qual.w.silvered'] }),
      ] }] }),
    ],
  },
  [STONE]: {
    name: 'Sunstone Monolith',
    acts: [open('touch', 'Touch the Monolith', 1, { if: 'self.hero && self.contests', caps: [{ n: 1, per: 'unit' }, { n: 3 }], do: [{ op: 'check', who: 'self', ab: 'SPI',
      pass: [{ op: 'grant', to: 'self', until: 'nextRoundEnd', weapon: 'choose', rule: { name: 'Sun-Blessed', mods: [{ q: 'dmg', v: 1, type: 'fire' }] } }, coins(1)],
      fail: [DRAINED],
      // A natural 1 is a failure too (523).
      fumble: [DRAINED, { op: 'damage', to: 'self', roll: '1d6', type: 'fire' }],
    }] })],
  },
  [CARAVAN]: {
    name: 'Lost Caravan\'s Strongbox',
    acts: [
      open('pick', 'Pick the Strongbox', 2, { if: "self.hero && self.contests && !o('opened') && item(self, 'gear.lockpicks') > 0", do: [{ op: 'check', who: 'self', ab: 'DEX', about: 'lock', pass: [custom('sd.mark', { k: 'sdBox' }), fact({ opened: 1 }), claim(CARAVAN, coins(6), { op: 'grant', to: 'self', until: 'adventure', rule: FX('desert-veil') })] }] }),
      open('force', 'Force the Strongbox', 3, { if: "self.hero && self.contests && !o('opened')", do: [{ op: 'check', who: 'self', ab: 'STR', about: 'force lock', pass: [fact({ opened: 1 }), claim(CARAVAN, coins(6), { op: 'grant', to: 'self', until: 'adventure', rule: FX('desert-veil') })] }] }),
    ],
  },
  [FX('desert-veil')]: {
    name: 'Desert Veil',
    on: [{ at: 'condGained', if: "cname == 'blinded'", once: 'next', may: 'Desert Veil: ignore Blinded', do: [{ op: 'uncond', to: 'self', c: 'blinded' }] }],
    acts: [
      { id: 'clear', name: 'Desert Veil: ignore Blinded', cost: {}, limit: 'next', harmful: false, if: 'self.blinded', do: [{ op: 'uncond', to: 'self', c: 'blinded' }] },
      { id: 'hide', name: 'Desert Veil: fade into the sand', cost: {}, limit: 'next', harmful: false, if: "terrain(self, 'sand deep-sand dune')", do: [{ op: 'grant', to: 'self', until: 'roundEnd', rule: { name: 'Veiled in Sand', mods: [{ q: 'hideDist', v: 0, if: "terrain(self, 'sand deep-sand dune')" }] } }] },
    ],
  },
  [CURSE]: {
    name: 'Curse of the Desiccated King',
    on: [...loot('curse')!, { at: 'battleEnd', do: [custom('sd.curseEnd')] }],
  },
  [FX('curse-take')]: prog('Curse of the Desiccated King', [{ op: 'cond', to: 'self', c: 'cursed', until: 'adventure' }]),
  [AMBUSH]: {
    name: 'Constrictor Ambush',
    on: [
      { at: 'battleStart', do: [custom('sd.ambush', { all: true })] },
      { at: 'zeroAfter', who: 'any', if: "it.inGroup('sun-ambush') && fn('sd.allDown', 'sun-ambush') && fn('sd.blow') >= 0", do: [{ op: 'party', side: "fn('sd.blow')", do: [claim(AMBUSH, coins(1),
        { op: 'pickUnits', from: { t: 'unit', who: 'allyOrSelf', range: 'global', los: false, if: 'tgt.hero' }, as: 'bearer', title: 'Who takes the Antitoxin?' },
        { op: 'item', to: '$bearer', e: 'pot.t1.antitoxin' })] }] },
    ],
  },
  /** Of each marker, the blanks too: whoever comes in on foot, by a teleport, or by a Push, also one who is pushed right through. */
  [FX('ambush-marker')]: {
    name: 'Ambush marker',
    on: (['enters', 'moveEnd', 'fell'] as const).map((at) => ({ at, who: 'any' as const, within: 0, if: `self.hero && !scen('sdSprung')${at === 'enters' ? " && !self.flying && e('kind') != 'fly'" : at === 'moveEnd' ? " && e('kind') == 'fly' && fn('sd.landed', self)" : ''}`, do: [custom('sd.ambush')] })),
  },
  [FX('ambush-spring')]: prog('Constrictor Ambush', [
    { op: 'if', if: 'apl <= 2', then: ambushers('mon.giant-scorpion', 1), else: [{ op: 'if', if: 'apl <= 4', then: ambushers('mon.desert-naga', 1), else: ambushers('mon.desert-naga', '1d2') }] },
  ]),
  [DUNE]: {
    name: 'Sand Dune',
    on: [
      { at: 'actEnd', who: 'any', within: 0, if: "!scen('sdFallen') && treads(self, 'actEnd')", do: [custom('sd.collapse')] },
      { at: 'resolved', who: 'any', within: 2, if: "!scen('sdFallen') && atk.tag('explosion')", do: [custom('sd.collapse')] },
    ],
  },
  [FX('dune-fall')]: prog('Collapsing Dune', [
    { op: 'each', of: 'all()', if: "fn('sd.onDune', tgt)", do: [{ op: 'check', who: 'it', ab: 'DEX', against: 'prone move', fail: [
      { op: 'slide', to: 'tgt', d: 3, dir: "fn('sd.down', tgt)", if: "!fn('sd.onTop', tgt)" },
      { op: 'slide', to: 'tgt', d: 3, dir: 'random', if: "fn('sd.onTop', tgt)" },
      { op: 'cond', to: 'tgt', c: 'prone' },
      { op: 'damage', to: 'tgt', roll: '1d4', type: 'blunt' },
    ] }] },
    COLLAPSE_SLOPE,
  ]),
  [FX('dune-slope')]: prog('Collapsing Dune', [COLLAPSE_SLOPE]),
  [CAIRNS]: {
    name: 'Nomad\'s Hidden Water Stash',
    acts: [open('dismantle', 'Dismantle the Cairn', 1, { if: 'self.contests', do: [{ op: 'check', who: 'self', ab: 'STR', pass: [custom('sd.cairn')] }] })],
  },
  [FX('cairn-water')]: prog('Nomad\'s Hidden Water Stash', [claim(CAIRNS, { op: 'table', die: 2, rows: ([1, 2] as const).map((n): [number, number, Op[]] => [n, n, [{ op: 'item', to: 'self', e: 'gear.waterskin', n }]]) }, done(CAIRNS))]),
  [FX('cairn-blank')]: prog('Nomad\'s Hidden Water Stash', [{ op: 'table', die: 3, rows: [
    [1, 1, []],
    [2, 2, [{ op: 'if', if: 'apl <= 2', then: [placed('mon.giant-scorpion', 1, 'sun-cairn', 'adj')], else: [placed('mon.desert-naga', 1, 'sun-cairn', 'adj')] }]],
    [3, 3, [{ op: 'coins', n: 'max(1, coin / 2)' }]],
  ] }]),
  [VULTURE]: {
    name: 'Vulture\'s Eye on the Fallen',
    on: [{ at: 'zeroAfter', who: 'any', if: "self.hero && self.knockedOut && !scen('sdFlock')", do: [custom('sd.flock')] },
      // 11748: the deadline is the end of the next Party Phase that begins after the marker is placed.
      { at: 'partyPhaseStart', if: "scen('sdFlock')", do: [custom('sd.mark', { k: 'sdArmed' })] },
      { at: 'partyPhaseEnd', if: "scen('sdArmed')", do: [custom('sd.gorge')] },
    ],
  },
  [FX('flock-come')]: prog('Vulture Flock', [{ op: 'grant', to: 'self', until: 'adventure', rule: FX('flock') }]),
  [FX('flock-gone')]: prog('Vulture Flock', [{ op: 'revoke', to: 'self', rule: FX('flock') }]),
  [FX('flock')]: {
    name: 'Vulture Flock',
    on: [
      { at: 'healed', if: 'self.hp > 0', do: [{ op: 'revoke', to: 'self', rule: FX('flock') }] },
      { at: 'condEnded', if: "cname == 'knockedOut'", do: [{ op: 'revoke', to: 'self', rule: FX('flock') }] },
      { at: 'removed', do: [{ op: 'revoke', to: 'self', rule: FX('flock') }] },
      { at: 'extracted', do: [{ op: 'revoke', to: 'self', rule: FX('flock') }] },
    ],
    acts: [open('shoo', 'Drive off the vultures', 1, { for: 'other', if: 'self.contests && ally(self, tgt)', do: [{ op: 'revoke', to: 'tgt', rule: FX('flock') }] })],
  },
  [SCAR]: {
    name: 'Heart of Cinder',
    acts: [open('claim', 'Claim the Heart of Cinder', 1, { if: "self.contests && !o('claimed')", do: [{ op: 'check', who: 'self', ab: 'STR', pass: [
      { op: 'object', how: 'set', name: 'Heart of Cinder', x: { claimed: 1 }, carry: true, cv: '4 * coin', bear: { name: 'Heart of Cinder', acts: [{ id: 'burn', name: 'Burn the Heart of Cinder', cost: { ap: 0 }, harmful: false, do: [
        { op: 'grant', to: 'self', until: 'roundEnd', weapon: 'choose', rule: { name: 'Heart of Cinder', mods: [{ q: 'dmg', v: '1d6', type: 'fire' }] } }, { op: 'object', how: 'remove', of: 'obj:cinder' },
      ] }] } },
      { op: 'object', how: 'take', of: 'obj', to: 'self' }, done(SCAR),
    ] }] })],
  },
  [FX('scorched')]: {
    name: 'Scorched Earth Scar',
    on: [{ at: 'battleStart', once: 'adventure', do: [{ op: 'zone', at: 'obj:cinder', shape: { aura: 3 }, still: true, name: 'Scorched Ground', until: 'adventure', terrain: { tags: ['difficult'] }, rule: { name: 'Scorched Ground', on: [
      { at: 'actEnd', who: 'any', if: "treads(self, 'actEnd')", do: [{ op: 'damage', to: 'self', roll: '1', type: 'fire' }] },
    ] } }] }],
  },
  [TOMB]: {
    name: 'Tomb Dead Awakening',
    on: [
      ...loot('tomb')!,
      { at: 'zeroAfter', who: 'any', if: "it.inGroup('sun-tomb') && fn('sd.allDown', 'sun-tomb') && fn('sd.blow') >= 0", do: [{ op: 'party', side: "fn('sd.blow')", do: [claim('sunSilks', coins(5))] }] },
    ],
    acts: [open('search', 'Search the Sealed Tomb', 1, { if: `self.hero && self.contests && !fn('sd.claimed', '${TOMB}')`, do: [
      { op: 'check', who: 'self', ab: 'INT', about: 'search', pass: [claim(TOMB, coins(2))] },
      custom('sd.wake'),
    ] })],
  },
  [FX('tomb-wake')]: prog('Tomb Dead Awakening', [
    custom('sd.mark', { k: 'sdWoken' }),
    { op: 'if', if: 'apl <= 2', then: [{ op: 'arrive', key: 'sun-tomb', units: [{ m: 'mon.skeleton-warrior', n: 2 }], at: '$in', within: 1.5, cv: true }], else: [{ op: 'arrive', key: 'sun-tomb', units: [{ m: 'mon.mummy', n: 1 }], at: '$in', within: 1.5, cv: true }] },
    // The second one stands in the tomb too, as long as it has a free square, wherever the Hero who searches it is.
    { op: 'each', of: '$arrived', do: [{ op: 'place', who: 'it', where: "fn('sd.tombSq', $sq)", if: "!fn('sd.inTomb', it)" }] },
  ]),
  [WHISPERS]: {
    name: 'Whispering Winds of Prophecy',
    on: [{ at: 'roundStart', if: 'round == 2', once: 'adventure', do: [{ op: 'party', side: 'each', do: [
      { op: 'pickUnits', from: { t: 'unit', who: 'allyOrSelf', range: 'global', los: false, if: 'tgt.hero' }, as: 'hearer', title: 'Who hears the whispers?' },
      { op: 'grant', to: '$hearer', until: 'adventure', rule: FX('prophecy') },
      coins(2),
    ] }] }],
  },
  [FX('prophecy')]: { name: 'Prophecy of the Winds', mods: [{ q: 'checkAdv', once: 'next', if: "kind == 'interact'" }] },
  [BLOOM]: {
    name: 'Desert Bloom Oasis',
    on: [
      { at: 'roundStart', if: 'round == 3', once: 'adventure', do: [custom('sd.bloom')] },
      { at: 'roundEnd', if: 'round == 5', do: [custom('sd.fade')] },
    ],
    acts: [open('drink', 'Drink from the Fleeting Oasis', 1, { if: 'self.hero && self.contests', caps: [{ n: 2 }], do: [
      { op: 'heal', to: 'self', roll: '1d8' },
      { op: 'tally', key: 'bloom' },
      { op: 'if', if: "tally('bloom') == 2", then: [claim(BLOOM, coins(2))] },
      { op: 'tally', key: 'sundrink' },
    ] })],
  },
  [CRAWLER]: {
    name: 'Abandoned Smuggler\'s Sandcrawler',
    acts: [open('search', 'Search the Sandcrawler', 2, { if: "self.hero && self.contests && !o('opened')", do: [{ op: 'check', who: 'self', ab: 'INT', about: 'search', pass: [
      fact({ opened: 1 }),
      claim(CRAWLER, done(CRAWLER), { op: 'treasure', n: 1, to: 'self' }, { op: 'grant', to: 'self', until: 'adventure', rule: FX('cloak') }),
      { op: 'table', die: 4, rows: [[1, 1, [{ op: 'arrive', key: 'sun-crawler', units: [{ m: 'mon.giant-scorpion', n: '1d2' }], at: 'obj', within: 1.5 }]], [2, 4, []]] },
    ] }] })],
  },
  [FX('cloak')]: { name: 'Sand-Proof Cloak', mods: [{ q: 'noWeather', v: 'sand' }] },
  [GLYPH]: {
    name: 'Glyph of the Burning Sun', tags: ['trap'],
    on: (['enters'] as const).map((at) => ({ at, who: 'any' as const, within: 1, inside: true as const, if: "!o('spent') && !self.thing && strides()", do: [
      fact({ spent: 1 }),
      { op: 'area', at: 'obj', shape: { aura: 3 } },
      // 750: one roll for all whom the burst harms.
      { op: 'check', who: 'area', ab: 'DEX', against: 'fire weakened', as: 'ok' },
      { op: 'damage', to: '$okFailed', roll: '1d10', type: 'fire', sep: false },
      { op: 'cond', to: '$okFailed', c: 'weakened' },
    ] as Op[] })),
    acts: [open('neutralize', 'Neutralize the Glyph', 2, { reach: 2, if: "self.hero && self.contests && !o('spent')", do: [{ op: 'check', who: 'self', ab: 'INT', about: 'hazard', pass: [fact({ spent: 1 }), claim(GLYPH, coins(4))] }] })],
  },
  [WIND]: {
    name: 'Thirsting Wind Predator',
    on: [
      { at: 'tally', who: 'any', if: "kind == 'sundrink' && self.hero && !scen('sdWind')", do: [{ op: 'custom', fn: 'sd.mark', a: { k: 'sdWind' } }, { op: 'if', if: 'apl <= 2', then: [placed('mon.imp', 1, 'sun-wind', 6, true)], else: [placed('mon.wind-elemental', 1, 'sun-wind', 6, true)] }] },
      { at: 'itemUsed', who: 'any', if: "kind == 'gear.waterskin' && self.hero && !scen('sdWind')", do: [{ op: 'custom', fn: 'sd.mark', a: { k: 'sdWind' } }, { op: 'if', if: 'apl <= 2', then: [placed('mon.imp', 1, 'sun-wind', 6, true)], else: [placed('mon.wind-elemental', 1, 'sun-wind', 6, true)] }] },
      // With nobody on their feet to take it, the Core lies where the Predator fell.
      { at: 'zeroAfter', who: 'any', if: "it.inGroup('sun-wind') && fn('sd.blow') >= 0", do: [{ op: 'party', side: "fn('sd.blow')", do: [claim(WIND,
        { op: 'pickUnits', from: { t: 'unit', who: 'allyOrSelf', range: 'global', los: false, if: 'tgt.hero && tgt.hp > 0' }, as: 'bearer', title: 'Who carries the Core of Bound Wind?' },
        { op: 'object', how: 'place', at: 'sq:it', key: 'core', kind: 'objective', name: 'Core of Bound Wind', carry: true, cv: '3 * coin', pass: true, x: { sec: `'${WIND}'` }, bear: { name: 'Core of Bound Wind', acts: [{ id: 'consume', name: 'Consume the Core: +3" Speed for one Move', cost: { ap: 0 }, harmful: false, do: [
          { op: 'grant', to: 'self', until: 'actEnd', rule: FX('bound-wind') }, { op: 'object', how: 'remove', of: 'obj:core' },
        ] }] } },
        { op: 'object', how: 'take', of: 'obj:core', to: '$bearer', if: "n('bearer', 0) > 0" }, done(WIND))] }] },
    ],
  },
  [FX('bound-wind')]: {
    name: 'Bound Wind',
    mods: [{ q: 'speed', v: 3 }],
    on: [{ at: 'moveEnd', if: "e('act') == 1 && kind != 'shift'", do: [{ op: 'revoke', to: 'self', rule: FX('bound-wind') }] }],
  },
  [MAP]: { name: 'Treasure Map Piece', on: loot('map') },
  [MIRROR]: {
    name: 'Bronze Reflector',
    acts: [open('focus', 'Angle the Reflector', 2, { if: `self.hero && self.contests && !has(self, '${FX('jammed')}')`, do: [{ op: 'check', who: 'self', ab: 'DEX',
      pass: [
        { op: 'pickSquare', from: { t: 'square', range: 'global', los: false, if: "fn('sd.aim', $sq)" }, as: 'aim', title: 'Aim the beam.' },
        { op: 'area', at: 'obj:reflector', shape: { line: [12, 1] }, toward: '$aim' },
        // The beam of the placed Reflector asks for it, and nobody interacts with anything to pass it (529, R-333).
        { op: 'check', who: 'area', ab: 'DEX', terrain: true, against: 'fire', as: 'ok' },
        { op: 'damage', to: 'area', roll: '1d6', type: 'fire', half: 'in($ok, tgt)' },
        custom('sd.vault'),
      ],
      fail: [{ op: 'grant', to: 'self', until: 'actEnd', rule: FX('jammed') }],
    }] })],
  },
  [FX('jammed')]: { name: 'Jammed Reflector' },
  [FX('vault-open')]: prog('Sealed Vault', [claim(MIRROR, coins(4)), { op: 'object', how: 'set', of: 'obj:vault', name: 'Open Vault' }]),
};

/* -------------------------------------------------------- the definitions */

/** What the rival wants: each thing of this objective that can still be used or carried off. */
const goals = (id: string, worth: number, still: (j: J) => boolean = () => true): NonNullable<SecondaryDef['goals']> => (j) =>
  (!still(j) || (j.s.scen.$claims as Record<string, number> | undefined)?.[id] !== undefined ? []
    : j.s.objs.filter((o) => o.x?.sec === id && !o.gone && o.held < 0 && !!o.acts?.length && !o.x.opened && !o.x.spent && !o.x.safe).map((o) => (o.x?.carry && o.cv ? { k: 'carry' as const, obj: o.id, worth: o.cv } : { k: 'use' as const, obj: o.id, worth: worth * j.coin })));
const one = (key: string, what: string, spot: SpotSpec, kind: string, name: string, more: Record<string, unknown> = {}): NonNullable<SecondaryDef['place']>[number] => ({ key, what, spot, obj: { kind, name, ...more } });
const acts = (rule: string, ...ids: string[]): { acts: string[] } => ({ acts: ids.map((x) => `${rule}#act.${x}`) });
/** 2 x the printed distance between two places, in half squares. */
const apart = (sec: string, inches: number) => (s: State, q: Sq): boolean => s.objs.every((o) => o.x?.sec !== sec || distHalf(s.map.w, o.sq, 1, q, 1) >= 2 * inches);

/** 11706, "inside a Tomb Entrance archway": the open ground of a doorway, or of the gap where the wall of a ruin or tomb lets somebody in. */
function archway(s: State, q: Sq): boolean {
  if (featuresOf(s, 'threshold').some((f) => f.cells.includes(q))) return true;
  const { w, h } = s.map, g = grid(s);
  return [...featuresOf(s, 'ruin'), ...featuresOf(s, 'tomb')].some((f) => {
    const wall = new Set(f.cells.filter((c) => g.type[c] >= 2));
    /** Is this square the wall itself, or between two parts of it that stand at most 4" apart, across or down? */
    const between = (x: number, y: number, dx: number, dy: number): boolean => {
      if (x < 0 || y < 0 || x >= w || y >= h) return false;
      if (wall.has(y * w + x)) return true;
      const far = (k: number): number => { for (let i = 1; i <= 4; i++) { const a = x + k * i * dx, b = y + k * i * dy; if (a < 0 || b < 0 || a >= w || b >= h) break; if (wall.has(b * w + a)) return i; if (g.type[b * w + a] >= 2) break; } return 9; };
      return far(1) + far(-1) <= 5;
    };
    const x = q % w, y = (q / w) | 0;
    // The gap is where the way between the walls comes out.
    return !wall.has(q) && [[1, 0], [0, 1]].some(([dx, dy]) => between(x, y, dx, dy) && (!between(x + dy, y + dx, dx, dy) || !between(x - dy, y - dx, dx, dy)));
  });
}

/** The dunes of the board: pieces that touch are one. */
function dunes(s: State): Sq[][] {
  const all = new Set(s.map.features.filter((f) => f.sem?.includes('dune')).flatMap((f) => f.cells)), w = s.map.w, out: Sq[][] = [];
  while (all.size) {
    const group: Sq[] = [all.values().next().value!];
    all.delete(group[0]);
    for (let i = 0; i < group.length; i++) for (const d of [-1, 1, -w, w]) {
      const q = group[i] + d;
      if (all.has(q) && (Math.abs(d) !== 1 || Math.floor(q / w) === Math.floor(group[i] / w))) { all.delete(q); group.push(q); }
    }
    out.push(group);
  }
  return out;
}
/** 11737: a large one, which is no less than half as large as the largest. */
const largeDunes = (s: State): Sq[] => { const l = dunes(s), n = Math.max(0, ...l.map((d) => d.length)); return l.filter((d) => 2 * d.length >= n).flat(); };
/** The Treasure Chests of the Core Scenario. */
const coreChests = (s: State): Obj[] => s.objs.filter((o) => o.kind === 'chest' && !o.gone && !o.x?.sec);

const secondaries: SecondaryDef[] = [
  { id: GEYSER, rules: [FX('geyser-call')], goals: goals(GEYSER, 2) },
  { id: OASIS, place: [one('oasis', 'the Oasis', { size: 2, max: [['centre', 3]], test: openRect(2, 2) }, 'water', 'Shimmering Oasis', acts(OASIS, 'drink'))],
    prepare: (a) => { const o = find(a.s, 'oasis'); if (o) spread(a.g, o, 2, 2, undefined, TAG.shallow | TAG.natural); }, goals: goals(OASIS, 1) },
  { id: NEST, place: [{ key: 'nest', what: 'a Nest and a Giant Scorpion', spot: {}, obj: { kind: 'marker', name: 'Nest', ...acts(NEST, 'search') }, group: { name: 'Giant Scorpion', awake: true, units: [{ m: 'mon.giant-scorpion', n: 1 }] } }], goals: goals(NEST, 4) },
  { id: PLATE, place: [one('plate', 'the Pressure Plate', { test: archway }, 'trap', 'Pressure Plate', { rule: PLATE })],
    prepare: (a) => {
      // A board without one gets a Tomb Entrance of 2" x 2", with the plate inside its archway (D-820, D-809, owner). It is Open Terrain, as any archway (857).
      const o = find(a.s, 'plate'), w = a.s.map.w;
      if (!o || archway(a.s, o.sq)) return;
      const cells = [o.sq, o.sq - 1, o.sq - w, o.sq - w - 1].map((q) => rect(a.s, q, 2, 2)).find((l) => l?.includes(o.sq) && l.every((c) => isOpen(a.s, c)));
      if (cells) lay(a.g, cells, 'Tomb Entrance', 0, TAG.natural);
    }, goals: goals(PLATE, 3) },
  { id: STONE, place: [one('monolith', 'the Sunstone Monolith', {}, 'stone', 'Sunstone Monolith', { x: { pass: 0 }, ...acts(STONE, 'touch') })], goals: goals(STONE, 1) },
  { id: CARAVAN, place: [one('caravan', 'the Wrecked Caravan', { size: 2, test: openRect(2, 2) }, 'marker', 'Wrecked Caravan', acts(CARAVAN, 'pick', 'force'))],
    prepare: (a) => { const o = find(a.s, 'caravan'); if (o) spread(a.g, o, 2, 2, 1, TAG.difficult); }, goals: goals(CARAVAN, 6) },
  // D-824: the party that rolled it designates the Chest (11181).
  { id: CURSE, rules: [CURSE], place: [{ key: 'cursed-chest', what: 'the Cursed Chest', spot: { of: (s) => coreChests(s).map((o) => o.sq) } }], prepare: (a, sq) => {
    const o = coreChests(a.s).find((x) => x.sq === sq['cursed-chest']);
    if (o) a.s.scen.sdCursed = o.key;
  }, late: (j) => { const u = j.s.units[j.s.scen.sdCursedHero as number]; return alive(u); } },
  { id: AMBUSH, rules: [AMBUSH], reserve: 1, place: [{ key: 'ambush', n: 3, what: 'an Ambush marker', spot: { size: 3, test: (s, q) => openRect(3, 3)(s, q) && !s.objs.some((o) => o.x?.sec === AMBUSH && rect(s, q, 3, 3)!.some((c) => rect(s, o.sq, 3, 3)!.includes(c))) }, obj: { kind: 'marker', name: 'Ambush marker', rule: FX('ambush-marker') } }],
    prepare: (a) => {
      const l = a.s.objs.filter((o) => o.x?.sec === AMBUSH), faces = a.shuffle(l.map((_, i) => (i ? 'blank' : 'true')));
      l.forEach((o, i) => { o.secret = faces[i]; o.known = []; spread(a.g, o, 3, 3); });
    } },
  // D-824: designated by the party that rolled it (11181).
  { id: DUNE, place: [{ key: 'dune-mark', what: 'the Sand Dune that may collapse', spot: { of: largeDunes } }], prepare: (a, sq) => {
    let cells = dunes(a.s).find((d) => d.includes(sq['dune-mark'])) ?? [];
    if (!cells.length) {
      // A board without a dune: the party that brought the objective has one heaped up in open ground, 2" x 2" (D-826).
      const full = occupied(a.s), l = Array.from({ length: a.s.map.w * a.s.map.h }, (_, q) => q).filter((q) => openRect(2, 2)(a.s, q) && !rect(a.s, q, 2, 2)!.some((c) => full.has(c)));
      if (!l.length) return;
      cells = rect(a.s, a.rd(l, 'where the Sand Dune lies'), 2, 2)!;
      lay(a.g, cells, 'Sand Dune', 1, TAG.natural);
    }
    const o = a.add({ at: cells[0], key: 'dune', kind: 'marker', name: 'Sand Dune', rule: DUNE, x: { pass: true, sec: DUNE } });
    o.cells = cells; moved(a.s); touch(a.s);
  }, hazard: true },
  { id: CAIRNS, reserve: 1, place: [{ key: 'cairn', n: 3, what: 'a Cairn', spot: { test: apart(CAIRNS, 8) }, obj: { kind: 'stone', name: 'Cairn', ...acts(CAIRNS, 'dismantle') } }],
    prepare: (a) => { const l = a.s.objs.filter((o) => o.x?.sec === CAIRNS), faces = a.shuffle(l.map((_, i) => (i ? 'blank' : 'water'))); l.forEach((o, i) => { o.secret = faces[i]; o.known = []; }); }, goals: goals(CAIRNS, 1) },
  { id: VULTURE, rules: [VULTURE], hazard: true },
  { id: SCAR, rules: [FX('scorched')], place: [one('cinder', 'the Heart of Cinder', { covers: (s, q) => area(s, { aura: 3 }, { at: q }) }, 'objective', 'Heart of Cinder', acts(SCAR, 'claim'))], goals: goals(SCAR, 4) },
  { id: TOMB, rules: [TOMB], reserve: 1, place: [one('tomb', 'the Sealed Tomb', { size: 2, on: 'ruin tomb' }, 'marker', 'Sealed Tomb', acts(TOMB, 'search'))],
    prepare: (a) => { const o = find(a.s, 'tomb'); if (o) spread(a.g, o, 2, 2); }, goals: goals(TOMB, 2) },
  { id: WHISPERS, rules: [WHISPERS] },
  { id: BLOOM, rules: [BLOOM], goals: goals(BLOOM, 1) },
  { id: CRAWLER, reserve: 1, place: [one('crawler', 'the Broken Sandcrawler', { test: openRect(2, 4), covers: (s, q) => rect(s, q, 2, 4), solid: (_, _q, l) => l }, 'marker', 'Broken Sandcrawler', { x: { pass: 0 }, ...acts(CRAWLER, 'search') })],
    prepare: (a) => { const o = find(a.s, 'crawler'); if (o) spread(a.g, o, 2, 4, 2); }, goals: goals(CRAWLER, 3) },
  { id: GLYPH, place: [one('glyph', 'the Glyph', {}, 'marker', 'Glyph of the Burning Sun', { rule: GLYPH })], goals: goals(GLYPH, 4) },
  { id: WIND, rules: [WIND], reserve: 1, goals: (j) => { const o = j.obj('core'), up = j.s.units.filter((u) => u.at === 'in' && u.hp > 0 && j.s.groups[u.group - 1]?.x?.sent === 'sun-wind'); if (up.length) return up.map((u) => ({ k: 'kill' as const, u: u.id, worth: 3 * j.coin })); return o && !o.gone && o.held < 0 && o.cv ? [{ k: 'carry', obj: o.id, worth: o.cv }] : []; } },
  { id: MAP, rules: [MAP], prepare: (a) => {
    const l = a.s.objs.filter((o) => o.kind === 'chest' && !o.gone && !o.x?.sec);
    if (l.length) a.s.scen.sdMapChest = l[a.g.rd(l.length, 'which Chest holds the Map Piece')].key;
  }, goals: (j) => { const o = j.s.objs.find((x) => x.key === j.s.scen.sdMapChest); return o && !o.gone ? [{ k: 'use', obj: o.id, worth: 5 * j.coin }] : []; } },
  { id: MIRROR, place: [
    one('reflector', 'the Bronze Reflector', { max: [['centre', 0]] }, 'marker', 'Bronze Reflector', { x: { pass: 0 }, ...acts(MIRROR, 'focus') }),
    one('vault', 'the Sealed Vault', { test: (s, q) => { const o = find(s, 'reflector'), g = grid(s); return !!o && distHalf(s.map.w, o.sq, 1, q, 1) === 24 && los(g, o.sq, 1, g.elev[o.sq], q, 1, g.elev[q]).ok; } }, 'marker', 'Sealed Vault'),
  ], goals: goals(MIRROR, 4) },
];

export default {
  batch: 'sec-sun-drowned',
  source: '11787-11901',
  secondaries,
  specs,
  numbers: Object.fromEntries([NEST, TOMB, CRAWLER, FX('ambush-spring'), FX('cairn-blank'), FX('tomb-wake')].map((id) => [id, 'Adjacent, and within a place, is within 1.5" on the grid.'])),
  ops: OPS,
  fns: FNS,
} satisfies ScenarioFile;
