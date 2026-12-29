// The twenty Secondary Objectives of the Greenmark (11195) and their NPCs.
//
// Each entry is one SecondaryDef and one rule under its ledger id, so that the Coins which it pays count for the entry (14841). Objects list
// their acts by path, or carry the rule where it speaks from the object. Reward Claims (11193): once across all parties, unless a limit is printed.
import { take, type G } from '../engine/core.ts';
import type { ECtx } from '../engine/expr.ts';
import { ctx, type Ctx } from '../engine/flow.ts';
import { area, cells, dist, feet, G2, objCells, occ, surface, zoneCells } from '../engine/space.ts';
import { canPlace, distHalf, nearestPlaces } from '../engine/geom.ts';
import { spawn } from '../engine/summon.ts';
import { D } from '../engine/data.ts';
import { lasting } from '../engine/setup.ts';
import { targetNo } from '../engine/attack.ts';
import { attacksOf, gear } from '../engine/unit.ts';
import { maxLuck, moved, touch } from '../engine/query.ts';
import { grid, terrKeyOf } from '../engine/geom.ts';
import type { Frame, Op, RuleSpec, Sq, State, TargetSpec, Unit, Uid } from '../engine/types.ts';
import { placeNpc } from './arrivals.ts';
import { value, wayOf } from './objects.ts';
import { occupied } from './placing.ts';
import type { ScenarioFile, SecondaryDef } from './types.ts';
import type { Setup } from './setup.ts';
import type { J } from './judge.ts';

const ID = (k: string): string => `sec.greenmark.${k}`;
const ALTAR = ID('altar-of-the-antlered-path'), CACHE = ID('lost-hunters-secure-cache'), PETAL = ID('sunpetal-bloom'), POSTS = ID('goblin-ambush-signposts');
const STAG = ID('sacred-deer-of-the-grove'), BRAMBLE = ID('entangling-bramble-patch'), LEANTO = ID('abandoned-hunters-lean-to'), GUARD = ID('sleeping-forest-guardian');
const RUNE = ID('runestone-of-shifting-paths'), SPIDER = ID('spider-nest-infestation'), CHILD = ID('lost-childs-trail'), CHIME = ID('wind-chime-warning-system');
const POACH = ID('desperate-poachers-last-stand'), FEY = ID('fey-circle-of-illusions'), ALPHA = ID('alpha-predators-territory'), TREE = ID('ancient-tree-of-wisdom');
const EFFIGY = ID('blighted-effigy'), POOL = ID('nymphs-hidden-pool'), GROVE = ID('contested-grove-of-offerings'), RITUAL = ID('ritual-of-the-antlered-lord');
const rolled = (id: string): string => `fn('rolled', '${id}')`;
const coins = (n: number): Op => ({ op: 'coins', n: `${n} * coin` });
const claim = (key: string, ...more: Op[]): Op => ({ op: 'claim', key, do: more });
const mark = (k: string, v: string | number = 1): Op => ({ op: 'custom', fn: 'mark', a: { k, v } });
const done = (id: string): Op => ({ op: 'custom', fn: 'done', a: { id } });
const gone: Op = { op: 'object', how: 'remove' };
const fact = (x: Record<string, number>): Op => ({ op: 'object', how: 'set', x });
/** 11219: a Signpost is triggered, and 1d3 Beastmen come. */
const AMBUSH: Op[] = [fact({ sprung: 1 }), { op: 'arrive', key: 'signpost', units: [{ m: 'mon.beastman', n: '1d3' }], at: 'obj', within: 3 }];
/** A Group of Monsters that Setup places, by APL: one creature. */
const BEASTS = (a: string, b: string, c?: string): { m: string; n: string }[] => [{ m: 'mon.dire-wolf', n: a }, { m: 'mon.dire-bear', n: b }, ...(c ? [{ m: 'mon.gorebeak-bear', n: c }] : [])];

/* ------------------------------------------------------------------- handlers */

const c_ = (f: Frame): Ctx => f.v.c as Ctx;
const byKey = (s: State, key: string): Unit | undefined => s.units.find((u) => u.x?.key === key);
const memberOf = (s: State, u: Unit, id: string): boolean => !!u.group && s.groups[u.group - 1]?.x?.sec === id;
const quadrantOf = (s: State, q: number): number => { const { w, h } = s.map; return 1 + (2 * (q % w) + 1 > w ? 1 : 0) + (2 * Math.floor(q / w) + 1 > h ? 2 : 0); };
const offerings = (s: State) => s.objs.filter((o) => o.kind === 'offering');
const run = (g: G, self: Uid, path: string): void => { g.push('prog', { c: ctx({ self, tgt: self, by: self, own: self, ent: path.split('#')[0] }), ps: [{ p: path, i: 0 }] }); };
const onEdge = (s: State, u: Unit): boolean => { const { w, h } = s.map, x = u.sq % w, y = (u.sq / w) | 0, n = Math.max(1, u.sz); return x === 0 || y === 0 || x + n >= w || y + n >= h; };
const stagOff = (g: G, u: Unit): void => { u.at = 'gone'; (g.s.scen as Record<string, unknown>).stagLost = 1; moved(g.s); touch(g.s); g.emit('remove', { u: u.id, how: 'gone', sq: u.sq }); };

/** 11248: the terrain pieces that may be swapped. A piece with a hazard of its own stays where it is, and so does one that holds a combatant, a marker, or an objective (D-765). */
function pieces(s: State): number[] {
  const w = s.map.w, gr = grid(s);
  return s.map.features.map((_, i) => i).filter((i) => {
    const f = s.map.features[i], xs = f.cells.map((q) => q % w), ys = f.cells.map((q) => (q / w) | 0);
    if (!f.cells.length || f.hazard || f.fall || Math.max(...xs) - Math.min(...xs) >= 3 || Math.max(...ys) - Math.min(...ys) >= 3) return false;
    if (!f.cells.some((q) => gr.type[q] || gr.tags[q])) return false;
    return !s.objs.some((o) => !o.gone && o.held < 0 && objCells(o).some((q) => f.cells.includes(q))) && !s.units.some((u) => u.at === 'in' && cells(s, u).some((q) => f.cells.includes(q)));
  });
}
type Spot = readonly [number, number];
/** A piece as squares from its corner, after so many quarter turns, always in the order of its own squares. */
function turned(s: State, i: number, turns: number): { at: Spot; rel: Spot[] } {
  const w = s.map.w;
  let l: Spot[] = s.map.features[i].cells.map((q) => [q % w, (q / w) | 0]);
  const at: Spot = [Math.min(...l.map((p) => p[0])), Math.min(...l.map((p) => p[1]))];
  for (let n = 0; n < turns; n++) l = l.map(([x, y]) => [-y, x]);
  const x0 = Math.min(...l.map((p) => p[0])), y0 = Math.min(...l.map((p) => p[1]));
  return { at, rel: l.map(([x, y]) => [x - x0, y - y0]) };
}
/** The quarter turns after which piece a covers the footprint of piece b exactly (D-765: a piece may be rotated to fit), or -1. */
function turnsTo(s: State, a: number, b: number): number {
  const key = (l: Spot[]): string => l.map((p) => p.join()).sort().join(' '), to = key(turned(s, b, 0).rel);
  return [0, 1, 2, 3].find((n) => key(turned(s, a, n).rel) === to) ?? -1;
}
/** Each fits entirely in the other's former footprint. */
const swappable = (s: State, a: number, b: number): boolean => turnsTo(s, a, b) >= 0;
function swap(g: G, a: number, b: number): void {
  const s = g.s, gr = grid(s), n = turnsTo(s, a, b), changed: number[] = [];
  const read = (i: number) => s.map.features[i].cells.map((q) => ({ type: gr.type[q] as 0, tags: gr.tags[q], elev: gr.elev[q] }));
  const A = read(a), B = read(b);
  const lay = (from: number, to: number, turns: number, what: typeof A): void => {
    const x = turned(s, from, turns), { at } = turned(s, to, 0);
    x.rel.forEach(([dx, dy], i) => {
      const q = (at[1] + dy) * s.map.w + at[0] + dx, v = what[i];
      changed.push(q);
      s.patches.push({ id: g.id(), cells: [q], name: s.map.features[from].name, type: v.type, clearTags: 0xffff, addTags: v.tags, elev: v.elev });
    });
  };
  lay(a, b, n, A); lay(b, a, (4 - n) % 4, B);
  s.terrKey = terrKeyOf(s); moved(s); touch(s);
  g.emit('terrain', { cells: changed, name: 'Runestone of Shifting Paths', ent: RUNE, u: -1 });
}

const OPS: ScenarioFile['ops'] = {
  /** 11279: the Hero whom they take for an enemy, as \$foe. */
  foe(g, f) { const t = g.s.units[c_(f).self].rules.find((r) => r.r === 'fx.sec-greenmark.delusion')?.v?.t; g.pop({ names: { foe: t === undefined ? [] : [t] } }); },
  /** 11309: the Wolf is a Summon with 2 AP, not a Monster: nobody's Group, no AI Steps, and no CV. It appears beside the Hero who calls it. */
  boonWolf(g, f) {
    const s = g.s, c = c_(f), u = s.units[c.self], p = D.profile('mon.dire-wolf');
    g.drop();
    const q = nearestPlaces(G2(s), occ(s), p.sz, { sq: u.sq, sz: 1 })[0];
    if (q === undefined) return;
    const x = spawn(g, 'mon.dire-wolf', { side: u.side, group: 0, sq: q, noCv: true });
    x.kind = 'summon'; x.mon = null; x.apMax = x.ap = 2;
    x.x = { ...x.x, from: 'fx.sec-greenmark.antlered-boon', own: u.id };
    touch(s); moved(s);
  },
  /** 11260: the Hero who escorted the Child has left the board by now, where the op `luck` reaches nobody. */
  childLuck(g, f) { const u = g.s.units[c_(f).self]; g.drop(); (g.s.scen as Record<string, unknown>).childLuck = 1; u.luck = Math.min(Math.max(u.luck, maxLuck(g.s, u)), u.luck + 1); g.emit('note', { k: 'luck', u: u.id, n: 1 }); },
  /** 11260: the Lost Child shows within 2" of the second Footprint, worth 6 x the unit of Coins to the party that leads them off. */
  child(g) {
    const s = g.s, o = s.objs.find((x) => x.key === 'footprint2');
    g.drop();
    if (o && !byKey(s, 'child')) placeNpc(g, { m: 'mon.lost-child', at: o.sq, key: 'child', worth: value(s, '6 * coin'), sec: CHILD });
  },
  /** A fact of the adventure. */
  mark(g, f) { const a = f.v.a as { k: string; v: number }; g.drop(); (g.s.scen as Record<string, unknown>)[a.k] = a.v === -1 ? g.s.round : a.v; },
  /** A Reward that is no Coins completes its objective (14841). */
  done(g, f) { const a = f.v.a as { id: string }; g.drop(); (((g.s.scen as Record<string, unknown>).$sec ??= {}) as Record<string, number>)[a.id] = 1; },
  /** 11224: the Stag runs. Its rule has the program. */
  stagFlee(g) { const u = byKey(g.s, 'stag'); g.drop(); if (u && u.at === 'in' && u.hp > 0) run(g, u.id, 'mon.majestic-stag#on.0.do'); },
  stagCheck(g, f) { const u = g.s.units[c_(f).self]; g.drop(); if (u.at === 'in' && onEdge(g.s, u)) stagOff(g, u); },
  stagDown(g, f) { const u = g.s.units[c_(f).self]; g.drop(); if (u.at === 'in') stagOff(g, u); else (g.s.scen as Record<string, unknown>).stagLost = 1; },
  /** 11223: it vanishes, and the party whose Hero is closest claims the token. Equal distances are settled by Random Determination. */
  stagEnd(g, f) {
    const s = g.s, u = byKey(s, 'stag');
    g.drop();
    if (!u || u.at !== 'in' || s.scen.stagLost || u.x?.harmed || u.hp < u.hpMax) return;
    const heroes = s.units.filter((h) => h.kind === 'hero' && h.at === 'in' && h.hp > 0), min = Math.min(...heroes.map((h) => dist(s, u, h)));
    const near = heroes.filter((h) => dist(s, u, h) === min);
    u.at = 'gone'; moved(s); touch(s); g.emit('remove', { u: u.id, how: 'gone', sq: u.sq });
    if (near.length) run(g, near[g.rd(near.length, 'who is closest to the antler', near.map((h) => h.name))].id, `${STAG}#on.1.do`);
  },
  /** 11232, R-327: a Check for each square of the Brambles that forced movement has carried them through, until one of them holds. Whoever is in the air passes above. */
  bramblesPast(g, f) {
    const s = g.s, c = c_(f), u = s.units[c.self], z = s.zones.find((x) => x.name === 'Dense Brambles');
    if (f.step === 0) {
      const l = new Set(z ? zoneCells(s, z) : []);
      f.step = 1;
      f.v.n = u.z > surface(s, u) ? 0 : ((c.e?.trail ?? []) as number[]).slice(1).filter((q) => feet(s, u, q).some((k) => l.has(k))).length;
    } else take(f);
    if (!f.v.n || u.at !== 'in' || u.hp <= 0 || u.rules.some((r) => r.r === 'fx.sec-greenmark.brambled')) return g.pop();
    f.v.n--;
    run(g, u.id, `${BRAMBLE}#on.1.do`);
  },
  harmed(g, f) { const u = g.s.units[c_(f).self]; g.drop(); (u.x ??= {}).harmed = 1; },
  runestone(g, f) {
    const s = g.s, u = s.units[c_(f).self], v = f.v;
    const name = (i: number): string => `${s.map.features[i].name} at ${s.map.features[i].cells[0] % s.map.w + 1}, ${((s.map.features[i].cells[0] / s.map.w) | 0) + 1}`;
    if (f.step === 0) {
      const l = pieces(s).filter((a) => pieces(s).some((b) => a !== b && swappable(s, a, b)));
      if (!l.length) return g.drop();
      f.step = 1;
      return g.ask(u.side as 0, 'pick', u.id, 'Swap two terrain pieces? Choose the first.', [{ id: 'no', label: 'Move neither' }, ...l.map((i) => ({ id: String(i), label: name(i) }))], { ent: RUNE });
    }
    const x = (f.v.$ as string[] | undefined) ?? [];
    delete f.v.$;
    if (x[0] === 'no' || x[0] === undefined) return g.drop();
    if (f.step === 1) {
      const a = Number(x[0]);
      v.a = a; f.step = 2;
      return g.ask(u.side as 0, 'pick', u.id, 'Swap it with which piece?', [{ id: 'no', label: 'Move neither' }, ...pieces(s).filter((b) => b !== a && swappable(s, a, b)).map((i) => ({ id: String(i), label: name(i) }))], { ent: RUNE });
    }
    g.drop();
    swap(g, v.a as number, Number(x[0]));
  },
  /** 11254: who destroyed it, for the count. */
  sacCount(g, f) { const u = g.s.units[c_(f).by]; g.drop(); if (!u || u.side === 2) return; const s = g.s.scen as Record<string, unknown>, n = (s.sacs ??= [0, 0]) as number[]; n[u.side]++; },
  /** 11253: strictly more than every other party, and at least one. */
  antitoxin(g) {
    const s = g.s, n = (s.scen.sacs ?? [0, 0]) as number[];
    g.drop();
    if (s.scen.antitoxin || n[0] === n[1]) return;
    (s.scen as Record<string, unknown>).antitoxin = 1;
    // The party gains it, so a Leader who is dead or gone hands it to the next Hero who is not.
    const p = s.parties[n[0] > n[1] ? 0 : 1], to = p ? [p.leader, ...p.heroes].find((i) => i >= 0 && !['dead', 'gone', 'reserve'].includes(s.units[i].at)) : undefined;
    if (to !== undefined) run(g, to, 'fx.sec-greenmark.antitoxin#on.0.do.0.then');
  },
  /** 11282: the quadrant of the creature is its territory, and who starts in it is in it. */
  territory(g) {
    const s = g.s, u = s.units.find((x) => memberOf(s, x, ALPHA));
    g.drop();
    if (!u) return;
    const q = quadrantOf(s, u.sq), v = s.scen as Record<string, unknown>;
    v.alphaQ = q;
    for (const h of s.units) if (h.kind === 'hero' && h.at === 'in' && quadrantOf(s, h.sq) === q) v[`alpha${h.side}`] = 1;
  },
  trespass(g, f) { const s = g.s, c = c_(f), u = s.units[c.self]; g.drop(); if (s.scen.alphaQ !== undefined && wayOf(u, c.e).some((q) => quadrantOf(s, q) === s.scen.alphaQ)) (s.scen as Record<string, unknown>)[`alpha${u.side}`] = 1; },
  /** 11303: one uncarried token, at random. */
  desecrate(g) {
    const s = g.s, l = offerings(s).filter((o) => !o.gone && o.held < 0);
    g.drop();
    if (!l.length) return;
    const o = l[g.rd(l.length, 'which Offering is desecrated', l.map((x) => x.name))];
    o.gone = true; moved(s); touch(s);
    g.emit('note', { k: 'desecrated', obj: o.id });
  },
  /** 11303: the party that carries strictly more than every other one, and at least one. */
  groveEnd(g) {
    const s = g.s, n = [0, 0];
    g.drop();
    if (s.scen.groveEnd) return;
    (s.scen as Record<string, unknown>).groveEnd = 1;
    for (const o of offerings(s)) { if (o.held >= 0) { const u = s.units[o.held]; if (u.side !== 2) n[u.side]++; } else if (o.x?.out && (o.owner === 0 || o.owner === 1)) n[o.owner]++; }
    if (n[0] === n[1]) return;
    lasting(s, { side: n[0] > n[1] ? 0 : 1, who: 'choose', ent: GROVE, name: 'Grove Offering', kind: 'secondary', next: { k: 'luck', n: 1 } });
  },
  /** 11309: what one party takes into its next adventure. */
  omen(g, f) {
    const a = f.v.a as { side: number; boon: boolean };
    g.drop();
    if (!g.s.parties[a.side]) return;
    lasting(g.s, { side: a.side as 0, ent: RITUAL, name: a.boon ? 'Antlered Boon' : 'Defiler\'s Mark', kind: 'secondary', next: { k: 'rule', r: a.boon ? 'fx.sec-greenmark.antlered-boon' : 'fx.sec-greenmark.defilers-mark' } });
  },
};

const FNS: ScenarioFile['fns'] = {
  /** "Moves within" (1505): is this step of `b`, or any square of the whole way of a forced movement, within `d` inches of `a`? */
  gmNear: (c: ECtx, a: Uid, b: Uid, d: number) => { const s = c.s, x = s.units[a], u = s.units[b]; return wayOf(u, c.e).some((q) => distHalf(s.map.w, x.sq, x.sz, q, 1) <= 2 * d) ? 1 : 0; },
  /** Is this the check of 9.4 at the start of the Monster Phase, for which nobody has moved? */
  gmPhaseCheck: (c: ECtx) => { const f = c.s.stack.at(-1); return f?.op === 'phase.monster' && f.step === 2 ? 1 : 0; },
  elsewhere: (c: ECtx) => (c.tgt >= 0 && c.tgt !== c.self ? 1 : 0),
  /** A defensive Check: a Dodge, or a Check that resists harm (11200). */
  defensive: (c: ECtx) => { const e = c.e ?? {}, r = (e.resists ?? []) as string[]; return e.kind === 'dodge' || (e.kind !== 'interact' && e.kind !== 'cast' && r.some((w) => HARM.has(w))) ? 1 : 0; },
  /** A forest spirit, Fey ancestry, or a Greenmark scenario effect (11223). */
  greenCause: (c: ECtx) => (/^(sec|scn|wea)\.greenmark|fey/.test(String(c.e?.ent ?? '')) || (c.tgt >= 0 && c.tgt !== c.self && !!c.s.units[c.tgt]?.tags.includes('fey')) ? 1 : 0),
  /** Could they attack that combatant now with something in hand? */
  canHit: (c: ECtx, a: Uid, b: Uid) => {
    const s = c.s, u = s.units[a], t = s.units[b];
    if (!t || t.at !== 'in') return 0;
    return attacksOf(s, u).some((k) => !targetNo(s, u, t, { ...k, t: [b], any: 1 } as never)) ? 1 : 0;
  },
  /** Did this Hero's party bring the Child out, and is the Luck still to come? */
  ledChild: (c: ECtx, a: Uid) => (c.s.units.some((x) => x.x?.key === 'child' && x.x.saved === c.s.units[a].side + 1) && !c.s.scen.childLuck ? 1 : 0),
  inGrove: (c: ECtx, a: Uid) => { const l = (c.s.scen.grove ?? []) as number[]; return cells(c.s, c.s.units[a]).some((q) => l.includes(q)) ? 1 : 0; },
  /** The party that dealt the blow, or -1. */
  blowSide: (c: ECtx) => { const u = c.by >= 0 ? c.s.units[c.by] : undefined; return u && u.side !== 2 ? u.side : -1; },
  poacherUp: (c: ECtx) => { const u = byKey(c.s, 'poacher'); return u && u.at === 'in' && u.hp > 0 ? 1 : 0; },
  trod: (c: ECtx, side: number) => (c.s.scen[`alpha${side}`] ? 1 : 0),
  boonWolf: (c: ECtx, a: Uid) => (c.s.units[a].kind === 'summon' && c.s.units[a].x?.from === 'fx.sec-greenmark.antlered-boon' ? 1 : 0),
  /** Is the AD of a Block the only one that they roll? */
  shieldAd: (c: ECtx) => { const k = gear(c.s, c.s.units[c.self]); return !k.chest?.adN && k.shield?.adN ? 1 : 0; },
  /** Is the hazard that the Check is about sprung already? */
  sprung: (c: ECtx) => (c.s.objs.find((o) => o.id === c.e?.oid)?.x?.sprung ? 1 : 0),
  hasBy: (c: ECtx) => (c.by >= 0 ? 1 : 0),
};
const HARM = new Set(['prone', 'bleeding', 'blinded', 'burning', 'cursed', 'frightened', 'immobilized', 'knockedOut', 'poisoned', 'silenced', 'sleeping', 'slowed', 'stunned', 'weakened', 'acid', 'arcane', 'blunt', 'fire', 'holy', 'ice', 'lightning', 'necrotic', 'piercing', 'poison', 'psychic', 'slashing', 'move', 'choice', 'area']);

/* ------------------------------------------------------------------ the rules */

/** 11205, 11207: the Snare, a hazard of the placed marker (529, R-333). */
const SNARE: Op = { op: 'check', who: 'self', ab: 'DEX', terrain: true, fail: [{ op: 'damage', to: 'self', roll: '1d4', type: 'piercing' }] };
const CONTENTS: Op = claim(CACHE, coins(2), { op: 'item', to: 'self', e: 'pot.t1.healing-potion' }, gone);
/** 11230, 11232: caught in the brambles until they spend 1 AP. */
const CAUGHT: Op[] = [{ op: 'cond', to: 'self', c: 'immobilized', until: 'adventure' }, { op: 'grant', to: 'self', until: 'adventure', if: 'self.immobilized', rule: 'fx.sec-greenmark.brambled' }];
const item = (e: string): Op[] => [{ op: 'item', to: 'self', e }];

/** 11237: one useful item. */
const FIND: Op = { op: 'table', die: 6, rows: [[1, 2, item('gear.bandages')], [3, 4, item('gear.snare')], [5, 5, item('pot.t1.healing-potion')], [6, 6, item('pot.t1.oil-of-lesser-sharpness')]] };

/** 11309: the ritual has failed. */
const RITUAL_LOST: Op[] = [mark('ritualOver'), { op: 'party', side: `1 - ${rolled(RITUAL)}`, if: '!pve', do: [claim(RITUAL, coins(4), { op: 'if', if: 'self.side == 0', then: [{ op: 'custom', fn: 'omen', a: { side: 0, boon: false } }] }, { op: 'if', if: 'self.side == 1', then: [{ op: 'custom', fn: 'omen', a: { side: 1, boon: false } }] })] }];

const specs: Record<string, RuleSpec> = {
  [ALTAR]: {
    name: 'Altar of the Antlered Path',
    acts: [{ id: 'pray', name: 'Pray at the Altar', cost: { ap: 2 }, interact: true, harmful: false, if: 'self.contests', do: [{ op: 'check', who: 'self', ab: 'SPI',
      pass: [claim(ALTAR, coins(2), { op: 'grant', to: 'self', until: 'adventure', rule: 'fx.sec-greenmark.warding-charm' }), gone],
      fail: [{ op: 'arrive', key: 'altar', units: [{ m: 'mon.dire-wolf' }], at: 'self', within: 'adj', rule: 'sa.incorporeal' }] }] }],
  },
  'fx.sec-greenmark.warding-charm': {
    name: 'Warding Charm',
    // D-756: a Dodge or a Check to resist an effect gains Advantage, and an AD result +2.
    mods: [
      { q: 'checkAdv', once: 'next', may: 'Consume the Warding Charm: Advantage', if: "fn('defensive')" },
      { q: 'ad', v: 2, once: 'next', may: 'Consume the Warding Charm: +2 to the AD' },
      // One token is one +2: that of the shield speaks only when no Chest AD is rolled beside it.
      { q: 'shieldAv', v: 2, once: 'next', if: "fn('shieldAd')", may: 'Consume the Warding Charm: +2 to the AD' },
    ],
  },
  // 11207, R-233: once the Snare has sprung it is spent, and the contents take another Interact [1 AP] without a Check.
  [CACHE]: {
    name: 'Lost Hunter\'s Secure Cache',
    acts: [
      { id: 'search', name: 'Search the Cache', cost: { ap: 1 }, interact: true, harmful: false, if: "self.contests && !o('sprung')", do: [{ op: 'check', who: 'self', ab: 'INT', pass: [CONTENTS], fail: [fact({ sprung: 1 }), SNARE] }] },
      { id: 'grab', name: 'Open it without searching', cost: { ap: 1 }, interact: true, harmful: false, if: "self.contests && !o('sprung')", do: [fact({ sprung: 1 }), SNARE] },
      { id: 'take', name: 'Take the contents', cost: { ap: 1 }, interact: true, harmful: false, if: "self.contests && o('sprung')", do: [CONTENTS] },
    ],
  },
  [PETAL]: {
    name: 'Sunpetal Bloom',
    acts: [{ id: 'pick', name: 'Pick the Sunpetal', cost: { ap: 1 }, interact: true, harmful: false, if: 'self.contests', do: [{ op: 'check', who: 'self', ab: 'DEX',
      pass: [{ op: 'object', how: 'set', name: 'Sunpetal Bloom', carry: true, cv: '4 * coin', bear: { name: 'Sunpetal Bloom', acts: [{ id: 'crush', name: 'Crush the Sunpetal', cost: { ap: 0 }, harmful: false, target: [{ t: 'unit', who: 'allyOrSelf', range: 'global', los: false, if: 'tgt.id == self.id || tgt.engaged' } as TargetSpec], do: [{ op: 'ap', to: 'tgt', n: 1, bonus: true }, { op: 'object', how: 'remove', of: 'carried' }] }] } }, { op: 'object', how: 'take', of: 'obj', to: 'self' }],
      fail: [gone] }] }],
  },
  [POSTS]: {
    name: 'Goblin Ambush Signposts',
    acts: [{ id: 'read', name: 'Read the Signpost', cost: { ap: 1 }, interact: true, harmful: false, if: "self.contests && !o('read') && !o('sprung')", do: [{ op: 'check', who: 'self', ab: 'INT', about: 'inscription', pass: [fact({ read: 1 }), { op: 'claim', per: 'object', do: [coins(1)] }], fail: AMBUSH }] }],
    // Q26: a failed read springs it, and so does whoever ends their activation beside an unread one. Walking past does not.
    on: [{ at: 'actEnd', who: 'any', within: 2, if: "self.hero && !o('read') && !o('sprung')", do: AMBUSH }],
  },
  [STAG]: {
    name: 'Sacred Deer of the Grove',
    on: [
      { at: 'roundEnd', if: 'round == 5', once: 'adventure', do: [{ op: 'custom', fn: 'stagEnd' }] },
      // Run by `stagEnd` alone: the Reward of the Hero who is closest.
      { at: 'battleStart', if: '0', do: [{ op: 'grant', to: 'self', until: 'adventure', rule: 'fx.sec-greenmark.fey-antler' }, done(STAG)] },
    ],
  },
  'mon.majestic-stag': {
    name: 'Majestic Stag',
    on: [
      { at: 'damaged', do: [{ op: 'approach', to: 'edge' }, { op: 'custom', fn: 'stagCheck' }] },
      { at: 'damaged', do: [{ op: 'custom', fn: 'harmed' }] },
      // 1505: a Monster that is pushed or pulled moves within 3" as well.
      ...(['moveStep', 'forcedEnd'] as const).map((at) => ({ at, who: 'any' as const, if: "it.monster && it != self && fn('gmNear', self, it, 3)", do: [{ op: 'custom' as const, fn: 'stagFlee' }] })),
      { at: 'zeroAfter', do: [{ op: 'custom', fn: 'stagDown' }] },
    ],
    acts: [{ id: 'secure', name: 'Calm and secure the Stag', for: 'other', cost: { ap: 2 }, interact: true, harmful: false, if: 'self.contests', do: [{ op: 'check', who: 'self', ab: 'SPI',
      pass: [{ op: 'object', how: 'place', at: 'sq:tgt', key: 'secured-stag', kind: 'objective', name: 'Majestic Stag', carry: true, cv: '5 * coin', pass: true, x: { sec: `'${STAG}'` } }, { op: 'remove', who: 'tgt', how: 'gone' }, { op: 'object', how: 'take', of: 'obj:secured-stag', to: 'self' }],
      fail: [{ op: 'custom', fn: 'stagFlee' }] }] }],
  },
  'fx.sec-greenmark.fey-antler': {
    name: 'Fey-Touched Antler',
    mods: [{ q: 'checkAdv', type: 'SPI', once: 'next', may: 'Call on the Fey-Touched Antler: Advantage', if: "(resists('frightened') || resists('sleeping') || resists('silenced') || resists('move') || resists('choice')) && fn('greenCause')" }],
  },
  [BRAMBLE]: {
    name: 'Entangling Bramble Patch',
    on: [{ at: 'battleStart', once: 'adventure', do: [{ op: 'zone', at: 'obj:lostsatchel', shape: { rect: [4, 4] }, name: 'Dense Brambles', until: 'adventure', terrain: { tags: ['difficult'] }, rule: { name: 'Dense Brambles', mods: [{ q: 'barred', type: 'hazard', if: 'self.hero' }], on: [
      { at: 'moveStep', who: 'any', if: "self.hero && e('kind') != 'fly'", do: [{ op: 'check', who: 'self', ab: 'DEX', against: 'immobilized', fail: CAUGHT }] },
      { at: 'enters', who: 'any', inside: true, if: "self.hero && e('kind') == 'forced'", do: [{ op: 'custom', fn: 'bramblesPast' }] },
    ] } }] },
    // Run by `bramblesPast`.
    { at: 'battleStart', if: '0', do: [{ op: 'check', who: 'self', ab: 'DEX', against: 'immobilized', fail: CAUGHT }] }],
    acts: [{ id: 'retrieve', name: 'Retrieve the Lost Satchel', cost: { ap: 1 }, interact: true, harmful: false, if: 'self.contests', do: [{ op: 'check', who: 'self', ab: 'DEX',
      pass: [claim(BRAMBLE, coins(3), { op: 'grant', to: 'self', until: 'adventure', rule: 'fx.sec-greenmark.thorn-charm' }), gone],
      fail: [...CAUGHT, { op: 'damage', to: 'self', roll: '1', type: 'piercing' }] }] }],
  },
  'fx.sec-greenmark.brambled': {
    name: 'Caught in the Brambles',
    on: [{ at: 'condEnded', if: "cname == 'immobilized'", do: [{ op: 'revoke', to: 'self', rule: 'fx.sec-greenmark.brambled' }] }],
    acts: [{ id: 'free', name: 'Free yourself from the Brambles', cost: { ap: 1 }, harmful: false, if: 'self.immobilized', do: [{ op: 'uncond', to: 'self', c: 'immobilized' }] }],
  },
  'fx.sec-greenmark.thorn-charm': {
    name: 'Thorn-Woven Charm',
    on: [{ at: 'aimed', once: 'adventure', may: 'Consume the Thorn-Woven Charm', if: 'atk.attack && atk.melee && enemy(self, by)', do: [{ op: 'later', do: [{ op: 'damage', to: 'by', roll: '1d4', type: 'piercing' }] }] }],
  },
  [LEANTO]: {
    name: 'Abandoned Hunter\'s Lean-To',
    acts: [{ id: 'search', name: 'Search the Lean-To', cost: { ap: 1 }, interact: true, harmful: false, if: 'self.contests', do: [{ op: 'check', who: 'self', ab: 'INT',
      pass: [claim(LEANTO, { op: 'table', die: 2, rows: [[1, 1, [FIND]], [2, 2, [FIND, FIND]]] }, coins(1)), gone],
      fail: [{ op: 'arrive', key: 'tarantulas', units: [{ m: 'mon.giant-tarantula', n: '1d3' }], at: 'self', within: 'adj' }] }] }],
  },
  [GUARD]: {
    name: 'Sleeping Forest Guardian',
    // 11241: "the Guardian becomes Awake only on a 6", but at once when damaged.
    mods: [
      { q: 'noWake', v: 6, if: `self.inGroup('${GUARD}') && e('why') != 'damaged'` },
      // RC532 11341: "The check at the start of the Monster Phase (9.4) neither wakes the Guardian nor calls for a roll."
      { q: 'noWake', if: `self.inGroup('${GUARD}') && fn('gmPhaseCheck')` },
    ],
    on: [
      // D-763: whatever an enemy does that targets, moves, or damages them.
      { at: 'aimed', who: 'any', if: `it.inGroup('${GUARD}') && fn('hasBy') && enemy(it, by)`, do: [{ op: 'wake', who: 'it' }] },
      { at: 'forcedEnd', who: 'any', if: `it.inGroup('${GUARD}') && fn('hasBy') && enemy(it, by)`, do: [{ op: 'wake', who: 'it' }] },
      { at: 'actionDone', who: 'any', if: `(e('kind') == 'push' || e('kind') == 'trip') && tgt.inGroup('${GUARD}')`, do: [{ op: 'wake', who: 'tgt' }] },
      { at: 'woke', who: 'any', if: `it.inGroup('${GUARD}')`, do: [mark('guardianWoke')] },
      { at: 'battleEnd', if: "!scen('guardianWoke')", do: [{ op: 'party', side: rolled(GUARD), do: [{ op: 'if', if: `(pve && e('won')) || (!pve && e('winner') == ${rolled(GUARD)})`, then: [claim(GUARD, coins(4))] }] }] },
    ],
  },
  [RUNE]: {
    name: 'Runestone of Shifting Paths',
    acts: [{ id: 'attune', name: 'Attune the Runestone', cost: { ap: 2 }, interact: true, harmful: false, if: "self.contests && !scen('runeUsed')", do: [{ op: 'check', who: 'self', ab: 'INT',
      pass: [mark('runeUsed'), claim(RUNE, coins(2), { op: 'custom', fn: 'runestone' })],
      fail: [{ op: 'cond', to: 'self + others(self, 3)', c: 'stunned' }] }] }],
  },
  [SPIDER]: {
    name: 'Egg Sac',
    on: [{ at: 'destroyed', do: [
      { op: 'custom', fn: 'sacCount' },
      { op: 'party', side: "fn('blowSide')", if: "fn('blowSide') >= 0", do: [{ op: 'claim', per: 'object', do: [coins(1)] }] },
      { op: 'table', die: 4, rows: [[1, 2, [{ op: 'arrive', key: 'sacs', units: [{ m: 'mon.giant-tarantula' }], at: 'by', within: 'adj', if: "fn('hasBy')" }]], [3, 4, []]] },
    ] }],
  },
  'fx.sec-greenmark.antitoxin': {
    name: 'Spider Nest Infestation',
    on: [{ at: 'battleEnd', do: [{ op: 'if', if: '0', then: [{ op: 'item', to: 'self', e: 'pot.t1.antitoxin' }] }, { op: 'custom', fn: 'antitoxin' }] }],
  },
  [CHILD]: {
    name: 'Lost Child\'s Trail',
    acts: [
      { id: 'first', name: 'Track the first Footprint', cost: { ap: 1 }, interact: true, harmful: false, if: "self.contests && !scen('print1')", do: [{ op: 'check', who: 'self', ab: 'INT', about: 'track', pass: [mark('print1')] }] },
      { id: 'second', name: 'Track the second Footprint', cost: { ap: 1 }, interact: true, harmful: false, if: "self.contests && scen('print1') && !scen('print2')", do: [{ op: 'check', who: 'self', ab: 'INT', about: 'track', pass: [mark('print2'), { op: 'custom', fn: 'child' }] }] },
    ],
    on: [{ at: 'extracted', who: 'any', if: "self.hero && fn('ledChild', self)", do: [{ op: 'custom', fn: 'childLuck' }] }],
  },
  'mon.lost-child': {
    name: 'Lost Child',
    acts: [{ id: 'lead', name: 'Escort the Child', for: 'other', cost: { ap: 1 }, interact: true, harmful: false, if: 'self.contests && tgt.guide != self.id', do: [{ op: 'escort', who: 'tgt', with: 'self' }] }],
  },
  [CHIME]: {
    name: 'Wind-Chime Warning System',
    acts: [{ id: 'silence', name: 'Silence the Chime', cost: { ap: 1 }, interact: true, harmful: false, if: 'self.contests', do: [{ op: 'check', who: 'self', ab: 'DEX', pass: [{ op: 'object', how: 'remove' }] }] }],
    on: [{ at: 'moveEnd', who: 'any', within: 2, if: "e('act') && kind != 'shift'", do: [
      { op: 'ring', kind: 'chime' },
      { op: 'if', if: "o('rang') && !o('spent')",
        // 11268: "On the next later jingle from that chime, roll 1d4 once, then mark that chime as spent".
        then: [{ op: 'object', how: 'set', x: { spent: 1 } }, { op: 'table', die: 4, rows: [[1, 1, [{ op: 'grant', to: 'scenario', v: { at: 'at(obj)' }, rule: { name: 'Wind-Chime Warning System', on: [{ at: 'monsterPhaseStart', once: 'next', do: [
          { op: 'arrive', random: { types: 'beast goblin', maxLvl: 'max(1, apl / 2)' }, at: 'v:at', within: 1, else: [{ op: 'arrive', units: [{ m: 'mon.dire-wolf' }], at: 'v:at', within: 1 }] },
        ] }] } }]], [2, 4, []]] }],
        // 11268: "If any combatant ends a Move": the Move, or the normal movement of a Monster, and nothing that a rule grants. 11267: "due to an enemy Hero", and in solo or cooperative play "caused by a Monster".
        else: [{ op: 'if', if: `(pve && self.monster) || (!pve && self.hero && self.side != ${rolled(CHIME)})`, then: [
          { op: 'party', side: rolled(CHIME), do: [{ op: 'claim', do: [{ op: 'coins', n: '2 * coin' }, { op: 'object', how: 'set', x: { rang: 1 } }] }] },
        ] }] },
    ] }],
  },
  [POACH]: {
    name: 'Desperate Poacher\'s Last Stand',
    on: [{ at: 'zeroAfter', who: 'any', if: `it.inGroup('${POACH}') && fn('poacherUp') && fn('blowSide') >= 0`, do: [{ op: 'party', side: "fn('blowSide')", do: [claim(POACH,
      { op: 'choose', title: 'The Poacher is saved. Which reward?', opts: [
        { label: 'A Hunter\'s Guide', do: [{ op: 'pickUnits', from: { t: 'unit', who: 'allyOrSelf', range: 'global', los: false, if: 'tgt.hero' }, as: 'bearer', title: 'Who carries A Hunter\'s Guide?' }, { op: 'grant', to: '$bearer', until: 'adventure', rule: 'fx.sec-greenmark.hunters-guide' }, done(POACH)] },
        { label: 'Coins', do: [coins(3)] },
      ] })] }] }],
  },
  'fx.sec-greenmark.hunters-guide': {
    name: 'A Hunter\'s Guide',
    // 11273: the Check of the Interact procedure alone. Once the hazard is sprung, the Check against it is another one.
    mods: [{ q: 'checkAuto', once: 'next', may: 'Consume A Hunter\'s Guide: the Check succeeds', if: "kind == 'interact' && (about('trap') || about('hazard')) && !fn('sprung')" }],
  },
  [FEY]: {
    name: 'Fey Circle of Illusions',
    on: [{ at: 'battleStart', once: 'adventure', do: [{ op: 'zone', at: 'obj:ring', shape: { rect: [2, 2] }, name: 'Mushroom Ring', until: 'adventure', rule: { name: 'Mushroom Ring', on: [
      ...(['enters', 'moveEnd', 'fell'] as const).map((at) => ({ at, who: 'any' as const, if: `self.hero && !scen('ringSprung') && treads(self, '${at}')`, do: [mark('ringSprung'), { op: 'check', who: 'self', ab: 'SPI', against: 'illusion',
        pass: [{ op: 'grant', to: 'self', until: 'nextRoundEnd', rule: { name: 'Seen through the Ring', mods: [{ q: 'checkAdv', if: "resists('illusion')" }] } }, claim(FEY, coins(2))],
        fail: [{ op: 'pickUnits', from: { t: 'unit', who: 'ally', range: 'global', los: false, if: 'tgt.hero && tgt.hp > 0' }, as: 'foe', title: 'Whom do they take for an enemy?', random: true },
          { op: 'each', of: '$foe', do: [{ op: 'grant', to: 'self', until: 'roundEnd', v: { t: 'it.id' }, rule: 'fx.sec-greenmark.delusion' }] },
          { op: 'object', how: 'remove', of: 'obj:ring' }, { op: 'endZone' }] }] as Op[] })),
    ] } }] }],
  },
  'fx.sec-greenmark.delusion': {
    name: 'Fey Delusion',
    // Without a target it asks about the button itself: the forced attack stays open.
    mods: [{ q: 'noAttack', if: "fn('elsewhere') && tgt.id != v('t') && fn('canHit', self, v('t'))" }],
    on: [{ at: 'attackDone', do: [{ op: 'revoke', to: 'self', rule: 'fx.sec-greenmark.delusion' }] }],
    acts: [{ id: 'strike', name: 'Attack the Hero you take for an enemy', cost: { ap: 1 }, if: "fn('canHit', self, v('t'))", do: [{ op: 'custom', fn: 'foe' }, { op: 'attack', who: 'self', at: '$foe', any: true, mods: [{ q: 'dmgDis' }] }] }],
  },
  [ALPHA]: {
    name: 'Alpha Predator\'s Territory',
    on: [
      { at: 'battleStart', once: 'adventure', do: [{ op: 'custom', fn: 'territory' }] },
      { at: 'moveStep', who: 'any', if: 'self.hero', do: [{ op: 'custom', fn: 'trespass' }] },
      { at: 'teleported', who: 'any', if: 'self.hero', do: [{ op: 'custom', fn: 'trespass' }] },
      // 1359: forced movement is movement.
      { at: 'forcedEnd', who: 'any', if: 'self.hero', do: [{ op: 'custom', fn: 'trespass' }] },
      { at: 'zeroAfter', who: 'any', if: `it.inGroup('${ALPHA}') && fn('blowSide') >= 0`, do: [{ op: 'party', side: "fn('blowSide')", do: [claim(ALPHA, coins(4), { op: 'if', if: "!fn('trod', self.side)", then: [coins(1)] })] }] },
    ],
  },
  [TREE]: {
    name: 'Ancient Tree of Wisdom',
    acts: [{ id: 'commune', name: 'Commune with the Tree', cost: { ap: 2 }, interact: true, harmful: false, if: 'self.contests', caps: [{ n: 1, per: 'unit' }], do: [{ op: 'check', who: 'self', ab: 'SPI',
      pass: [claim(TREE, coins(1), { op: 'grant', to: 'party', until: 'adventure', rule: 'fx.sec-greenmark.tree-wisdom' })],
      fail: [{ op: 'check', who: 'self', ab: 'DEX', terrain: true, against: 'immobilized entangle', fail: [{ op: 'cond', to: 'self', c: 'immobilized' }] }] }] }],
  },
  'fx.sec-greenmark.tree-wisdom': {
    name: 'Wisdom of the Ancient Tree',
    on: [{ at: 'zeroAfter', once: 'next', if: "self.hero && self.wounds < 2 && uses('wounds')", do: [{ op: 'nowound', to: 'self', injury: true }] }],
  },
  [EFFIGY]: {
    name: 'Blighted Effigy',
    // 11292: a printed Aura, which Blocking Terrain stops (706).
    aura: [{ r: 2, who: 'any', area: true, on: [{ at: 'actEnd', if: 'it.hero', do: [{ op: 'check', who: 'it', ab: 'STR', against: 'weakened', fail: [{ op: 'cond', to: 'it', c: 'weakened' }] }] }] }],
    on: [
      { at: 'destroyed', do: [
        { op: 'party', side: "fn('blowSide')", if: "fn('blowSide') >= 0", do: [claim(EFFIGY, coins(3))] },
        { op: 'arrive', key: 'sprouts', units: [{ m: 'mon.thornling-sprout-sec-greenmark-17', n: '1d2' }], at: 'obj', within: 'adj' },
      ] },
    ],
  },
  [POOL]: {
    name: 'Nymph\'s Hidden Pool',
    acts: [{ id: 'drink', name: 'Drink from the Pool', cost: { ap: 1 }, interact: true, harmful: false, if: 'self.hero && self.contests', caps: [{ n: 2, per: 'party' }, { n: 1, per: 'unit' }], do: [
      { op: 'tally', key: 'drink' },
      { op: 'if', if: "tally('drink', 'party') == 1", then: [{ op: 'heal', to: 'self', roll: '1d6' }], else: [{ op: 'luck', to: 'self', n: 1 }] },
      done(POOL),
    ] }],
  },
  [GROVE]: {
    name: 'Contested Grove of Offerings',
    acts: [{ id: 'take', name: 'Pick up the Offering', cost: { ap: 1 }, interact: true, harmful: false, if: 'self.contests && !self.engaged', do: [{ op: 'object', how: 'take', of: 'obj', to: 'self' }] }],
    on: [
      { at: 'aimed', who: 'any', if: "(atk.attack || ((atk.of('power') || atk.of('scroll')) && atk.harmful)) && fn('inGrove', it.id)", do: [mark('groveFoul', -1)] },
      { at: 'roundEnd', if: "scen('groveFoul') == round", do: [{ op: 'custom', fn: 'desecrate' }] },
      { at: 'battleEnd', do: [{ op: 'custom', fn: 'groveEnd' }] },
    ],
  },
  [RITUAL]: {
    name: 'Ritual of the Antlered Lord',
    acts: [
      { id: 'advance', name: 'Advance the Ritual', cost: { ap: 2 }, interact: true, harmful: false, if: `self.hero && self.contests && self.side == ${rolled(RITUAL)} && !scen('ritualOver') && round <= 6`, do: [{ op: 'check', who: 'self', ab: 'INT', pass: [
        { op: 'tally', key: 'ritual', max: 3 },
        { op: 'if', if: "tally('ritual') >= 3", then: [mark('ritualOver'), claim(RITUAL, coins(6), { op: 'if', if: `${rolled(RITUAL)} == 0`, then: [{ op: 'custom', fn: 'omen', a: { side: 0, boon: true } }] }, { op: 'if', if: `${rolled(RITUAL)} == 1`, then: [{ op: 'custom', fn: 'omen', a: { side: 1, boon: true } }] })] },
      ] }] },
      { id: 'defile', name: 'Defile the Ritual Site', cost: { ap: 2 }, interact: true, harmful: false, if: `self.hero && self.contests && self.side != ${rolled(RITUAL)} && !scen('ritualOver') && round <= 6 && tally('ritual') > 0`, do: [{ op: 'check', who: 'self', ab: 'SPI', pass: [{ op: 'tally', key: 'ritual', n: -1, min: 0 }] }] },
    ],
    // D-770: at the end of Round 6 or of the adventure, whichever comes first.
    on: [{ at: 'roundEnd', if: "round == 6 && !scen('ritualOver')", do: RITUAL_LOST }, { at: 'battleEnd', if: "!scen('ritualOver')", do: RITUAL_LOST }],
  },
  'fx.sec-greenmark.antlered-boon': {
    name: 'Antlered Boon',
    on: [
      { at: 'battleStart', once: 'party', may: 'Antlered Boon: call an allied Dire Wolf', do: [{ op: 'custom', fn: 'boonWolf' }] },
      { at: 'roundEnd', if: 'round == 2', do: [{ op: 'each', of: 'all()', do: [{ op: 'remove', who: 'tgt', how: 'gone', if: "fn('boonWolf', tgt.id)" }] }] },
    ],
  },
  'fx.sec-greenmark.marked': {
    name: 'Defiler\'s Mark',
    mods: [{ q: 'dmgDis', if: "self.monster && self.group == v('g')" }],
    // 11309: "until the end of that phase", which is before the end of the round when the Party Phase comes second.
    on: [{ at: 'monsterPhaseEnd', do: [{ op: 'revoke', to: 'scenario', rule: 'fx.sec-greenmark.marked' }] }],
  },
  'fx.sec-greenmark.defilers-mark': {
    name: 'Defiler\'s Mark',
    on: [{ at: 'monsterPhaseStart', once: 'party', may: 'Use the Defiler\'s Mark', do: [
      { op: 'pickUnits', from: { t: 'unit', who: 'monster', range: 'global', los: false }, as: 'm', title: 'Whose Monster Group rolls with Disadvantage?' },
      { op: 'each', of: '$m', do: [{ op: 'grant', to: 'scenario', until: 'roundEnd', v: { g: 'it.group' }, rule: 'fx.sec-greenmark.marked' }] },
    ] }],
  },
};

/* ------------------------------------------------------------- the objectives */

/** What the rival wants: each thing of this objective that can still be used or carried off. */
const goals = (id: string, n: number) => (j: J) => j.s.objs.filter((o) => o.x?.sec === id && !o.gone && o.held < 0 && !o.x.read && !o.x.spent).map((o) => (o.x?.carry && o.cv ? { k: 'carry' as const, obj: o.id, worth: o.cv } : { k: 'use' as const, obj: o.id, worth: n * j.coin }));
const acts = (id: string, ...l: string[]): string[] => l.map((a) => `${id}#act.${a}`);
/** One marker with acts. */
const marker = (id: string, key: string, name: string, spot: NonNullable<SecondaryDef['place']>[number]['spot'], does: string[], kind = 'marker', more: Record<string, unknown> = {}): NonNullable<SecondaryDef['place']> => [{ key, what: name, spot, obj: { kind, name, acts: acts(id, ...does), ...more } }];
/** A marker of more than one square: the first of these footprints that lies on the board and is free. Without one it keeps its single square. */
const spreads = (s: State, sq: number, shapes: [number, number][][]): Sq[] => {
  const { w, h } = s.map, x = sq % w, y = (sq / w) | 0, full = occupied(s);
  const l = shapes.filter((p) => p.every(([dx, dy]) => x + dx >= 0 && y + dy >= 0 && x + dx < w && y + dy < h && (!(dx || dy) || (!full.has(sq + dy * w + dx) && canPlace(G2(s), occ(s), sq + dy * w + dx, 1)))));
  if (!l.length) return [sq];
  // 11181: out of the deployment zones where there is a choice.
  const zone = [...(s.map.zones.A ?? []), ...(s.map.zones.B ?? [])], at = l.find((p) => p.every(([dx, dy]) => !zone.includes(sq + dy * w + dx))) ?? l[0];
  return at.map(([dx, dy]) => sq + dy * w + dx).sort((p, q) => p - q);
};
const spread = (a: Setup, key: string, l: Sq[]): void => { const s = a.s, o = s.objs.find((x) => x.key === key); if (!o || l.length < 2) return; o.cells = l; moved(s); touch(s); };
/** The Ritual Site: 2" x 2". */
const site = (s: State, q: Sq): Sq[] => spreads(s, q, ([[1, 1], [-1, 1], [1, -1], [-1, -1]] as const).map(([p, r]): [number, number][] => [[0, 0], [p, 0], [0, r], [p, r]]));
const leanTo = (s: State, q: Sq): Sq[] => spreads(s, q, along(s, q));
/** The Grove: 3" x 3" about its middle. */
const groveAt = (s: State, q: Sq): Sq[] => { const { w, h } = s.map, x = Math.max(0, Math.min(q % w - 1, w - 3)), y = Math.max(0, Math.min(((q / w) | 0) - 1, h - 3)); return [0, 1, 2].flatMap((dy) => [0, 1, 2].map((dx) => (y + dy) * w + x + dx)); };
/** The two Small Footprints: the second half-way from the first to the nearest edge. */
const prints = (s: State, q: Sq): Sq[] => { const { w, h } = s.map, x = q % w, y = (q / w) | 0, d = [y, w - 1 - x, h - 1 - y, x], to = d.indexOf(Math.min(...d)), g = G2(s), half = Math.ceil(d[to] / 2), at = (n: number): Sq => q + n * [-w, 1, w, -1][to], l = Array.from({ length: d[to] }, (_, n) => n + 1).sort((a, b) => Math.abs(a - half) - Math.abs(b - half) || a - b); return [q, at(l.find((n) => g.type[at(n)] <= 1) ?? half)]; };
/** 11235: 2" x 1", with its long side against the nearest edge. */
const along = (s: State, sq: number): [number, number][][] => { const { w, h } = s.map, x = sq % w, y = (sq / w) | 0, up: [number, number][][] = [[[0, 0], [0, 1]], [[0, 0], [0, -1]]], flat: [number, number][][] = [[[0, 0], [1, 0]], [[0, 0], [-1, 0]]]; return Math.min(x, w - 1 - x) <= Math.min(y, h - 1 - y) ? [...up, ...flat] : [...flat, ...up]; };
/** 11252: all the Egg Sacs lie within one and the same Spider Nest, which the first of them designates, and which has room for four. */
const inNest = (s: State, q: number): boolean => { const l = s.objs.filter((o) => o.kind === 'egg' && !o.gone); return s.map.features.some((f) => ['ruin', 'building', 'tree'].some((k) => f.sem?.includes(k) || f.art === k) && f.cells.length >= 4 && f.cells.includes(q) && l.every((o) => f.cells.includes(o.sq))); };
const middle = { max: [['centre', 8]] as [string, number][] };

const secondaries: SecondaryDef[] = [
  { id: ALTAR, place: marker(ALTAR, 'altar', 'the Standing Stone Altar', { on: 'tree', min: [['edge', 8], ['primary', 8]] }, ['pray']), reserve: 1, goals: goals(ALTAR, 2) },
  { id: CACHE, place: marker(CACHE, 'cache', 'the Secret Cache', { on: 'tree rock' }, ['search', 'grab', 'take'], 'marker', { tags: ['trap', 'hazard'] }), goals: goals(CACHE, 2) },
  { id: PETAL, place: marker(PETAL, 'sunpetal', 'the Sunpetal Flower', { on: 'open' }, ['pick']), goals: goals(PETAL, 4) },
  { id: POSTS, place: [{ key: 'signpost', n: 3, what: 'a Signpost', spot: { on: 'road path', min: [['signpost', 6]] }, obj: { kind: 'signpost', name: 'Signpost', rule: POSTS, acts: acts(POSTS, 'read') } }], reserve: 1, goals: goals(POSTS, 1) },
  { id: STAG, rules: [STAG], place: [{ key: 'stag', what: 'the Majestic Stag', spot: { on: 'tree', ...middle } }], prepare: (a, sq) => { a.npc('mon.majestic-stag', sq.stag, { key: 'stag', sec: STAG }); }, goals: goals(STAG, 5) },
  { id: BRAMBLE, rules: [BRAMBLE], place: marker(BRAMBLE, 'lostsatchel', 'the Lost Satchel', { on: 'open', min: [['edge', 4]], covers: (s, q) => area(s, { rect: [4, 4] }, { at: q }) }, ['retrieve']), goals: goals(BRAMBLE, 3) },
  { id: LEANTO, place: marker(LEANTO, 'lean-to', 'the Lean-To', { max: [['edge', 0]], covers: leanTo }, ['search']), prepare: (a, sq, lies) => spread(a, 'lean-to', lies?.['lean-to'] ?? leanTo(a.s, sq['lean-to'])), reserve: 1, goals: goals(LEANTO, 1) },
  { id: GUARD, rules: [GUARD], place: [{ key: 'guardian', what: 'the Forest Guardian', spot: { on: 'cave tree', min: [['zone', 8]] }, group: { name: 'Sleeping Forest Guardian', awake: false, units: BEASTS('apl <= 2', 'apl >= 3') } }],
    // 11242: known only with the victory, and only that of "the party whose objective this is".
    late: (j, winner) => !j.s.scen.guardianWoke && winner === Number((j.s.scen.secOf as Record<string, number> | undefined)?.[GUARD] ?? 0) },
  { id: RUNE, place: marker(RUNE, 'runestone', 'the Runestone', { max: [['centre', 1]] }, ['attune']), goals: goals(RUNE, 2) },
  { id: SPIDER, rules: ['fx.sec-greenmark.antitoxin'], place: [{ key: 'sac', n: '1d3+1', what: 'an Egg Sac', spot: { on: 'ruin building tree', test: inNest }, obj: { kind: 'egg', name: 'Egg Sac', hp: 1, av: 0, rule: SPIDER } }], reserve: 1,
    goals: (j) => j.s.objs.filter((o) => o.x?.sec === SPIDER && !o.gone && o.body?.length).map((o) => ({ k: 'kill' as const, u: o.body![0], worth: j.coin })) },
  { id: CHILD, rules: [CHILD], place: [{ key: 'footprint1', what: 'the first Small Footprint', spot: { min: [['edge', 8]], covers: prints, leads: true } }],
    prepare: (a, sq) => {
      const [, second] = prints(a.s, sq.footprint1);
      const print = (key: string, at: number, name: string, act: string): void => { a.add({ at, key, kind: 'clue', name, acts: acts(CHILD, act), tags: ['track'], x: { pass: true, sec: CHILD } }); };
      print('footprint1', sq.footprint1, 'Small Footprint 1', 'first'); print('footprint2', second, 'Small Footprint 2', 'second');
    }, spoils: true, goals: goals(CHILD, 3) },
  { id: CHIME,
    // 11263: "1d3 Wind Chime markers (1") hanging from trees or ruin features, each at least 4" apart".
    place: [{ key: 'chime', n: '1d3', what: 'a Wind Chime', spot: { on: 'tree ruin', min: [['chime', 4]] }, obj: { kind: 'chime', name: 'Wind Chime', rule: CHIME } }],
    // The Encounter comes once for each chime at most, and only one chime can bring it.
    reserve: 1,
    goals: (j, side) => j.objs('chime').filter((o) => !o.gone && !o.x?.spent && Number((j.s.scen.secOf as Record<string, number>)[CHIME]) !== side).map((o) => ({ k: 'use' as const, obj: o.id, worth: 1 })) },
  { id: POACH, rules: [POACH], place: [{ key: 'beast', what: 'the Poacher and the beast', spot: { min: [['zone', 8], ['edge', 3]] }, group: { name: 'Poacher\'s Assailant', awake: true, units: BEASTS('apl <= 2', 'apl >= 3 && apl <= 4', 'apl >= 5') } }],
    prepare: (a, sq) => {
      const { w } = a.s.map, big = a.apl >= 3 ? 2 : 1, at = sq.beast;
      a.npc('mon.wounded-poacher', at % w > 0 ? at - 1 : at + big, { key: 'poacher', prey: true, sec: POACH });
    },
    goals: (j) => j.s.units.filter((u) => u.at === 'in' && memberOf(j.s, u, POACH)).map((u) => ({ k: 'kill' as const, u: u.id, worth: 3 * j.coin })) },
  { id: FEY, rules: [FEY], place: marker(FEY, 'ring', 'the Mushroom Ring', { on: 'open', ...middle, covers: (s, q) => area(s, { rect: [2, 2] }, { at: q }) }, []),
    goals: (j, side) => (j.s.scen.ringSprung ? [] : goals(FEY, 1)(j).map((x) => ({ ...x, enter: j.s.zones.find((z) => z.name === 'Mushroom Ring')?.cells ?? [] }))) },
  { id: ALPHA, rules: [ALPHA], place: [{ key: 'alpha', what: 'the Alpha Predator', spot: { min: [['zone', 8]] }, group: { name: 'Alpha Predator', awake: true, units: BEASTS('apl <= 2', 'apl >= 3 && apl <= 4', 'apl >= 5') } }],
    goals: (j) => j.s.units.filter((u) => u.at === 'in' && memberOf(j.s, u, ALPHA)).map((u) => ({ k: 'kill' as const, u: u.id, worth: 4 * j.coin })) },
  { id: TREE, place: marker(TREE, 'tree', 'the Ancient Tree', { on: 'tree' }, ['commune']), goals: goals(TREE, 1) },
  { id: EFFIGY, place: [{ key: 'effigy', what: 'the Blighted Effigy', spot: { min: [['zone', 2]] }, obj: { kind: 'effigy', name: 'Blighted Effigy', hp: 10, av: 1, rule: EFFIGY } }], reserve: 1,
    goals: (j) => j.s.objs.filter((o) => o.x?.sec === EFFIGY && !o.gone && o.body?.length).map((o) => ({ k: 'kill' as const, u: o.body![0], worth: 3 * j.coin })) },
  { id: POOL, place: marker(POOL, 'pool', 'the Pool', { on: 'open' }, ['drink']), goals: goals(POOL, 1) },
  { id: GROVE, rules: [GROVE], place: [{ key: 'grove', what: 'the Grove', spot: { ...middle, covers: groveAt } }],
    prepare: (a, sq) => {
      const cells = groveAt(a.s, sq.grove);
      a.s.scen.grove = cells;
      a.shuffle([...cells]).slice(0, 3).forEach((at, i) => a.add({ at, key: `offering${i + 1}`, kind: 'offering', name: 'Offering', carry: `${GROVE}#act.take`, cv: '2 * coin', x: { pass: true, sec: GROVE } }));
    }, goals: goals(GROVE, 2) },
  { id: RITUAL, rules: [RITUAL], place: marker(RITUAL, 'ritual-site', 'the Ritual Site', { ...middle, covers: site }, ['advance', 'defile']), prepare: (a, sq, lies) => spread(a, 'ritual-site', lies?.['ritual-site'] ?? site(a.s, sq['ritual-site'])), goals: goals(RITUAL, 2),
    // D-770: the Disruptors have their Reward too when the adventure ends first.
    late: (j, winner) => !j.pve && !j.s.scen.ritualOver && winner >= 0 && winner !== Number((j.s.scen.secOf as Record<string, number> | undefined)?.[RITUAL] ?? 0) },
];

export default {
  batch: 'sec-greenmark',
  source: '11296-11411',
  secondaries,
  specs,
  ops: OPS,
  fns: FNS,
  numbers: {
    [STAG]: 'The Stag stands in a central wooded area: within 8" of the centre.',
    'mon.majestic-stag': 'Lines 11223 and 11224: a Monster within 3", and Round 5.',
    [CHILD]: 'The first Footprint lies at least 8" from the edge, so that there is a trail to follow.',
    [POACH]: 'A setup may not obstruct a deployment zone (11181): 8" from them, and 3" from the edge.',
    [FEY]: 'An open clearing: within 8" of the centre.',
    [ALPHA]: 'A setup may not obstruct a deployment zone (11181).',
    [RITUAL]: 'Within 8" of the centre, where both parties can reach it.',
    [GROVE]: 'Line 11301.',
  },
} satisfies ScenarioFile;
