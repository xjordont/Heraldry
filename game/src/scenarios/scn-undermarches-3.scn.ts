// The Shadowed Under Passage (13233) and The Ritual of Shadow Binding (13306), with the Guardian Shade, the Shadow Caller, the Shadow Wisp, and the Bound Shadow Spirit.
import { levelAt } from '../engine/move.ts';
import { wayOf } from './objects.ts';
import type { G } from '../engine/core.ts';
import type { ECtx } from '../engine/expr.ts';
import type { Ctx } from '../engine/flow.ts';
import { leaderOf } from '../engine/battle.ts';
import { canPlace, distHalf } from '../engine/geom.ts';
import { sqOf } from '../engine/place.ts';
import { moved, touch } from '../engine/query.ts';
import { lasting } from '../engine/setup.ts';
import { G2, darkAt, inMeleeAt, occ, on, view, surface } from '../engine/space.ts';
import type { Obj, Side, Sq, State, Uid, Unit } from '../engine/types.ts';
import { D } from '../engine/data.ts';
import { spawn } from '../engine/summon.ts';
import { reinforce } from './arrivals.ts';
import type { J } from './judge.ts';
import type { Setup } from './setup.ts';
import type { Goal, ObjDef, ScenarioFile } from './types.ts';

const P = 'scn.undermarches-5', R = 'scn.undermarches-6', FX = 'fx.scn-undermarches-3';
const SHADE = 'mon.guardian-shade', CALLER = 'mon.shadow-caller', WISP = 'mon.shadow-wisp', SPIRIT = 'mon.bound-shadow-spirit';
const SEEKERS = 'Seekers of Darkness', WARDENS = "Light's Wardens", DISRUPTORS = 'Disruptors', USURPERS = 'Usurpers';

/** The squares of a party's role, 0 or 1, or -1. */
const sideOf = (s: State, role: string): 0 | 1 | -1 => { const i = ((s.scen.roles ?? []) as string[]).indexOf(role); return i < 0 ? -1 : (i as 0 | 1); };
/** The printed areas: the Under Passage with the alcoves that branch off it, and the central cavern with its tunnels. */
const darkArea = (s: State): Set<Sq> => new Set([...(s.map.zones.shadow ?? []), ...(s.map.zones.shadow ? s.map.features.filter((f) => f.sem?.includes('alcove')).flatMap((f) => f.cells) : []), ...(s.map.zones.dark ?? [])]);
/** R-224: in Deep Shadow is a square of the area that no light reaches. */
const shadowed = (s: State, u: Unit): boolean => on(u) && !!darkAt(s, u.sq) && darkArea(s).has(u.sq);

/* ------------------------------------------------------------- the Passage */

const litFonts = (j: J): number => j.objs('font').filter((o) => o.x?.lit).length;
const allLit = (j: J): boolean => litFonts(j) === j.objs('font').length;

/* -------------------------------------------------------------- the Ritual */

const steps = (s: State): number => Number(s.scen.um6Steps ?? 0);
const orbs = (s: State): Obj[] => s.objs.filter((o) => o.kind === 'orb');
const circle = (s: State): Sq[] => s.map.features.find((f) => f.id === 'bc')?.cells ?? [];
const caller = (s: State): Unit | undefined => s.units.find((u) => u.key === CALLER);
const inCircle = (s: State, u: Unit): boolean => on(u) && circle(s).includes(u.sq);
/** "at least half of the Shadow Orbs placed after scaling remain intact, rounded up". */
const orbsHold = (s: State): boolean => orbs(s).filter((o) => !o.gone).length >= Math.ceil(orbs(s).length / 2);
const majorityDown = (s: State): boolean => orbs(s).filter((o) => o.gone).length * 2 > orbs(s).length;
const say = (g: G, text: string): void => g.emit('note', { k: 'text', text });

/** 13353: one Wisp within 3" of the Circle, hostile to all. */
function wisp(g: G): void {
  const s = g.s, gr = G2(s), o = occ(s), ring = circle(s), sz = D.profile(WISP).sz;
  const l: Sq[] = [];
  for (let q = 0; q < gr.n; q++) if (canPlace(gr, o, q, sz) && ring.some((c) => distHalf(gr.w, q, sz, c, 1) <= 6)) l.push(q);
  // With no room within 3", the nearest legal space (11037).
  const sq = l.length ? l[g.rd(l.length, 'where the Shadow Wisp appears')] : ring[0];
  reinforce(g, { key: 'um6-wisps', units: [{ m: WISP, n: 1 }], sq, hostileToAll: true, cv: true, ...(l.length ? { within: 0 } : {}) });
}
/** 13370: the Spirit in the centre of the Circle. */
function spirit(g: G): void {
  const s = g.s, w = s.map.w, ring = circle(s);
  const mx = ring.reduce((n, q) => n + (q % w), 0) / ring.length, my = ring.reduce((n, q) => n + ((q / w) | 0), 0) / ring.length;
  const far = (q: Sq): number => Math.abs((q % w) - mx) + Math.abs(((q / w) | 0) - my);
  const sq = [...ring].sort((a, b) => far(a) - far(b) || a - b)[0];
  say(g, 'The Ritual is complete. The Bound Shadow Spirit appears.');
  reinforce(g, { key: 'um6-spirit', units: [{ m: SPIRIT, n: 1 }], sq, hostileToAll: true });
}

/** A Summon from a Monster's profile: the party's, with 2 AP, its attacks and abilities, and no Monster AI. */
function spectre(g: G, u: Unit, sq: Sq): Unit {
  const x = spawn(g, 'mon.spectre', { side: u.side, sq, noCv: true });
  x.kind = 'summon'; x.mon = null; x.apMax = 2; x.ap = 2;
  x.x = { ...x.x, from: `${R}.binding-the-spirit`, own: u.id };
  return x;
}
/** 13260, 13335: two Treasure Chests with Disadvantage. */
const chests = (): ObjDef[] => ['c1', 'c2'].map((at) => ({ at, kind: 'chest', name: 'Treasure Chest', rolls: { mode: 'dis' as const } }));
/** 13278: "within 1\" of the Heart", a diagonal neighbour too. A random Group may have been laid on the Shade's own square first: then they change places. */
function byHeart(a: Setup): void {
  const s = a.s, gr = G2(s), w = gr.w, h = a.mark('hs'), u = s.units.find((x) => x.key === SHADE)!;
  if (distHalf(w, u.sq, u.sz, h, 1) <= 3) return;
  const near = [h - 1, h + 1, h - w, h + w], at = near.find((q) => canPlace(gr, occ(s), q, u.sz)), other = s.units.find((x) => x.id !== u.id && on(x) && x.sz <= 1 && near.includes(x.sq));
  if (at !== undefined) u.sq = at;
  else if (other) [u.sq, other.sq] = [other.sq, u.sq];
  moved(s); touch(s);
}
/** 10.6.9, and Group 2 stands within 2" of one Font: the ones nearest to it are placed. */
const nearestMarks = (a: Setup, prefix: string, to: string): string[] => {
  const all = a.marks(prefix), w = a.s.map.w, g = a.mark(to), d = (m: string): number => distHalf(w, a.mark(m), 1, g, 1);
  const used = [...all].sort((x, y) => d(x) - d(y)).slice(0, a.scaled(all.length));
  return all.filter((m) => used.includes(m));
};

/** 13397, D-949: where the Spectre of the Brand may stand: the deployment zone of its party, and beside the Hero on a board without zones. */
function brandZone(s: State, u: Unit): Sq[] {
  const z = s.map.zones[String((s.scen.zone as string[] | undefined)?.[u.side] ?? '')];
  return z?.length ? z : Array.from({ length: s.map.w * s.map.h }, (_, q) => q).filter((q) => inMeleeAt(s, u, q, 1, G2(s).elev[q], 1));
}

export default {
  batch: 'scn-undermarches-3',
  source: '13233-13408',
  scenarios: [{
    id: P,
    rounds: 8,
    rules: [`${P}.shadows-pull`, `${FX}.passage`],
    roles: { how: 'd2', names: [SEEKERS, WARDENS], pve: SEEKERS },
    // 13285: Party A at the end of the Passage farther from the Heart, Party B at the opposite one.
    deploy: { zones: ['A', 'B'], by: 'roles', word: 'short edge' },
    // 13254, 13295: in competitive play only the Party A Hero with the Heart. R-261: the two short edges alone.
    exits: (s) => s.map.zones.x /* 11023, X1: whoever leaves by the way of the carriers may do so empty-handed */,
    // 11963: the scenario sets its own lighting.
    prepare: (a) => { a.s.scen.ownLight = 1; },
    objects: (a) => [
      { at: 'hs', key: 'heart', kind: 'objective', name: 'Heart of Shadow', carry: `${P}.picking-up-the-heart-of-shadow#act.take`, bear: `${FX}.heart`, cv: '10 * coin', primary: true, x: { pass: true } },
      ...nearestMarks(a, 'f', 'g2').map((at) => ({ at, kind: 'font', name: 'Font of Light', primary: true, acts: [`${P}.consecrating-fonts#act.consecrate`], x: { pass: true } })),
      ...chests(),
    ],
    groups: () => [{ name: 'Guardian Shade', awake: true, guard: 'hs', units: [{ m: SHADE, at: 'sh', key: 'shade' }] }],
    random: [{ at: 'g1' }, { at: 'g2' }],
    ready: byHeart,
    clock: 'clock.swarm',
    judge: {
      out: 'half',
      done: (j) => j.took('heart') === 0,
      lost: (j) => (j.lostObj('heart') ? 'The Heart of Shadow is lost.' : null),
      ends: (j) => (j.took('heart') >= 0 ? 'The Heart of Shadow has left the battlefield.' : allLit(j) ? 'Every Font of Light is consecrated.' : null),
      winner: (j) => (j.took('heart') >= 0 ? (j.took('heart') as Side) : allLit(j) ? (sideOf(j.s, WARDENS) as Side) : null),
      // 13301: with neither objective, each consecrated Font counts for Party B.
      pay: (j) => { const b = sideOf(j.s, WARDENS); if (!j.pve && b >= 0 && j.took('heart') < 0 && !allLit(j) && litFonts(j)) j.pay(b as Side, 2 * j.coin * litFonts(j), 'Consecrated Fonts of Light'); },
      prize: (j, w) => { if (!j.pve && w >= 0 && w === sideOf(j.s, WARDENS) && allLit(j)) j.pay(w as Side, 8 * j.coin, 'Every Font of Light consecrated'); },
      tie: (j, side) => j.worth(side, 'cv', 'loot'),
      progress: (j) => [
        ...(j.pve ? [{ label: 'The Heart of Shadow is extracted', n: j.took('heart') === 0 ? 1 : 0, of: 1 }, { label: 'Heroes extracted', n: j.out(0).length, of: j.need }]
          : [{ label: 'Fonts of Light consecrated', n: litFonts(j), of: j.objs('font').length }]),
        ...j.sides().map((side) => ({ label: 'Coin Value', n: j.worth(side), side })),
      ],
    },
    goals: (j, side): Goal[] => {
      const heart = j.obj('heart'), b = j.bearer('heart'), shade = j.foes('shade')[0], seeker = j.pve || j.role(side) === SEEKERS, worth = 10 * j.coin;
      const out: Goal[] = [];
      if (j.pve && j.took('heart') === 0) return j.heroes(side).filter((h) => h.at === 'in').map((h) => ({ k: 'exit', who: h.id, worth }));
      if (heart && !heart.gone) out.push(b?.side === side ? (seeker ? { k: 'exit', who: b.id, worth } : { k: 'guard', obj: heart.id, worth: j.coin }) : b ? { k: 'deny', u: b.id, obj: heart.id, worth } : { k: seeker ? 'carry' : 'guard', obj: heart.id, worth: seeker ? worth : 2 * j.coin });
      if (!seeker) for (const o of j.objs('font')) if (!o.x?.lit) out.push({ k: 'use', obj: o.id, worth: 4 * j.coin });
      if (shade && shade.at === 'in') out.push({ k: 'kill', u: shade.id, worth: j.coin });
      for (const o of j.objs('chest')) if (!o.gone) out.push({ k: 'use', obj: o.id, worth: j.coin / 2 });
      return out;
    },
  }, {
    id: R,
    rounds: 8,
    rules: [`${FX}.ritual`],
    roles: { how: 'd2', names: [DISRUPTORS, USURPERS], pve: DISRUPTORS },
    deploy: { zones: ['A', 'B'], word: 'short edge' },
    // 13399: none in competitive play. In solo and cooperative play any battlefield edge.
    exits: (s) => (s.opts.mode === 'pve' ? s.map.zones.x : null),
    prepare: (a) => { a.s.scen.ownLight = 1; },
    // 13331 and 10.6.9. An Orb has HP 10 and AV 1 + APL/4 (13390).
    objects: (a) => [
      ...a.scaledMarks('o').map((at) => ({ at, kind: 'orb', name: 'Shadow Orb', primary: true, hp: 10, av: '1 + apl / 4', rule: `${FX}.orb` })),
      ...chests(),
    ],
    groups: () => [{ name: 'Shadow Caller', awake: true, guard: 'sc', units: [{ m: CALLER, at: 'sc', key: 'caller', primary: true }] }],
    // The Wisps and the Spirit each keep room under the six Groups (10.6.4).
    reserve: 2,
    random: [{ at: 'g1', awake: true }, { at: 'g2' }],
    clock: 'clock.swarm',
    judge: {
      out: 'half',
      done: (j) => j.slain(CALLER) && majorityDown(j.s),
      ends: (j) => (j.s.scen.um6Claim ? 'The Bound Shadow Spirit is claimed.' : j.slain(CALLER) && majorityDown(j.s) ? 'The Shadow Caller is defeated, and a majority of the Shadow Orbs are destroyed.' : null),
      winner: (j) => (j.s.scen.um6Claim ? ((Number(j.s.scen.um6Claim) - 1) as Side) : j.slain(CALLER) && majorityDown(j.s) ? (sideOf(j.s, DISRUPTORS) as Side) : null),
      // 13405: an unclaimed or defeated Spirit pays whoever dealt it the most damage, and nobody on a tie.
      pay: (j) => {
        if (!j.foes(SPIRIT).length || j.s.scen.um6Claim) return;
        const d = j.sides().map((x) => j.dealt(x, SPIRIT)), top = Math.max(...d), w = j.sides().filter((_, i) => d[i] === top);
        if (top > 0 && w.length === 1) j.pay(w[0], 4 * j.coin, 'Most damage to the Bound Shadow Spirit');
      },
      prize: (j, w) => {
        if (w < 0) return;
        const claimed = Number(j.s.scen.um6Claim ?? 0) === w + 1, broke = !j.s.scen.um6Claim && w === sideOf(j.s, DISRUPTORS) && j.slain(CALLER) && majorityDown(j.s);
        if (claimed || broke) j.pay(w as Side, 8 * j.coin, claimed ? 'The Bound Shadow Spirit' : 'The Ritual broken');
      },
      tie: (j, side) => (j.foes(SPIRIT).length ? j.dealt(side, SPIRIT) : j.worth(side, 'cv')),
      progress: (j) => [
        { label: 'Ritual Steps', n: steps(j.s), of: 6 },
        { label: 'Shadow Orbs destroyed', n: orbs(j.s).filter((o) => o.gone).length, of: Math.floor(orbs(j.s).length / 2) + 1 },
        { label: 'The Shadow Caller is defeated', n: j.slain(CALLER) ? 1 : 0, of: 1 },
        ...(j.pve ? [{ label: 'Heroes extracted', n: j.out(0).length, of: j.need }] : []),
        ...j.sides().map((side) => ({ label: 'Coin Value', n: j.worth(side), side })),
      ],
    },
    goals: (j, side): Goal[] => {
      const boss = j.foes(CALLER)[0], sp = j.foes(SPIRIT).find((u) => u.at === 'in'), out: Goal[] = [];
      if (j.pve && j.slain(CALLER) && majorityDown(j.s)) return j.heroes(side).filter((h) => h.at === 'in').map((h) => ({ k: 'exit', who: h.id, worth: 8 * j.coin }));
      if (j.pve || j.role(side) === DISRUPTORS) {
        if (boss && boss.at === 'in') out.push({ k: 'kill', u: boss.id, worth: 4 * j.coin });
        if (!majorityDown(j.s)) for (const o of j.objs('orb')) if (!o.gone && o.body?.length) out.push({ k: 'kill', u: o.body[0], worth: 4 * j.coin });
      } else if (sp) out.push({ k: 'hold', sq: sp.sq, worth: 8 * j.coin });
      else if (boss && boss.at === 'in') out.push({ k: 'guard', sq: boss.sq, worth: 4 * j.coin });
      for (const o of j.objs('chest')) if (!o.gone) out.push({ k: 'use', obj: o.id, worth: j.coin / 2 });
      return out;
    },
  }],
  fns: {
    /** 13293: a Hero of Party B. The role's name has an apostrophe, which an expression cannot quote. */
    um3Warden: (c: ECtx): number => { const u = c.s.units[c.self]; return u && (c.s.scen.roles as string[] | undefined)?.[u.side] === WARDENS ? 1 : 0; },
    /** A square of one of the two dark areas, for the zone that darkens them. */
    um3Area: (c: ECtx, q: number): number => (darkArea(c.s).has(sqOf(q)) ? 1 : 0),
    um3Shadowed: (c: ECtx): number => (shadowed(c.s, c.s.units[c.self]) ? 1 : 0),
    /** 13275: a Hero outside Deep Shadow who has LOS to them, where they stand or anywhere on the way of a forced movement (1359, R-327). */
    um3Seen: (c: ECtx): number => {
      const s = c.s, x = s.units[c.self], air = x.z > surface(s, x), way = wayOf(x, c.e).map((sq, i) => (i ? { ...x, sq, z: air ? Math.max(x.z, levelAt(s, sq, x)) : levelAt(s, sq, x) } : x));
      return s.units.some((h) => h.kind === 'hero' && on(h) && h.hp > 0 && !shadowed(s, h) && way.some((p) => view(s, h, p).ok)) ? 1 : 0;
    },
    /** Room for a Spectre beside the Hero (469): without it the Brand is kept. It asks for no LOS, and nor does the choice of the square, or a Hero in Deep Shadow could place nobody. */
    um6Room: (c: ECtx): number => { const s = c.s, gr = G2(s), o = occ(s); return brandZone(s, s.units[c.self]).some((q) => canPlace(gr, o, q, 1)) ? 1 : 0; },
    um6Zone: ((c: ECtx, u: Uid, q: number): number => (brandZone(c.s, c.s.units[u]).includes(sqOf(q)) ? 1 : 0)) as never,
    /** 582: who decides for the party. */
    um6Leader: (c: ECtx): number => leaderOf(c.s, c.s.units[c.self].side as Side)?.id ?? c.self,
    um6Channels: (c: ECtx): number => (inCircle(c.s, c.s.units[c.self]) && orbsHold(c.s) ? 1 : 0),
  },
  ops: {
    /** 13368: at the end of the round. 13353 and 13370: what the Steps bring. */
    um6Ritual(g) {
      const s = g.s, u = caller(s);
      g.pop();
      if (!u || !inCircle(s, u) || !orbsHold(s) || steps(s) >= 6) return;
      const n = (s.scen.um6Steps = steps(s) + 1);
      say(g, `The Ritual advances to ${n} of 6 Steps.`);
      touch(s);
      for (const k of [2, 4]) if (n === k && !s.scen[`um6Wisp${k}`]) { s.scen[`um6Wisp${k}`] = 1; wisp(g); }
      if (n === 6 && !s.scen.um6Spirit) { s.scen.um6Spirit = 1; spirit(g); }
    },
    /** 13390: "If the tracker would go below 0, it stays at 0." */
    um6Orb(g) {
      const s = g.s;
      g.pop();
      s.scen.um6Steps = Math.max(0, steps(s) - 1);
      say(g, `A Shadow Orb is destroyed. The Ritual stands at ${steps(s)} of 6 Steps.`);
      touch(s);
    },
    um6Failed(g, f) {
      const s = g.s, u = s.units[(f.v.c as Ctx).self];
      g.pop();
      (u.x ??= {}).um6Fail = s.scen.um6Tries = Number(s.scen.um6Tries ?? 0) + 1;
      u.x.um6Round = s.round;
      touch(s);
    },
    um6Bound(g, f) {
      const s = g.s, u = s.units[(f.v.c as Ctx).self];
      g.pop();
      s.scen.um6Claim = u.side + 1;
      lasting(s, { side: u.side as 0 | 1, u: u.id, ent: `${R}.binding-the-spirit`, name: 'Shadow Brand', kind: 'primary', boon: `${FX}.shadow-brand` });
      say(g, `${u.name} binds the Spirit and bears the Shadow Brand.`);
      touch(s);
    },
    /** 13397: an allied Summon with the Spectre's statistics, not a Monster: 2 AP in the Party Phase, and no AI. */
    um6Spectre(g, f) {
      const s = g.s, c = f.v.c as Ctx, u = s.units[c.self], sq = sqOf(Number(c.names?.at));
      g.pop();
      const x = spectre(g, u, sq);
      x.rules.push({ r: `${FX}.branded-spectre`, id: s.nextId++, own: u.id });
      touch(s);
    },
  },
  specs: {
    /** The lighting of both scenarios: R-224, no LOS to or from an unlit point, not even with Darkvision. */
    [`${FX}.passage`]: { name: 'Deep Shadow', on: [{ at: 'battleStart', do: [{ op: 'zone', at: 'map', where: "fn('um3Area', $sq)", dark: 'normal', dim: 0, until: 'adventure', name: 'Deep Shadow' }] }] },
    [`${P}.picking-up-the-heart-of-shadow`]: {
      name: 'Heart of Shadow',
      acts: [{ id: 'take', name: 'Pick up the Heart of Shadow', cost: { ap: 1 }, interact: true, harmful: false, if: 'self.hero && self.contests', do: [{ op: 'object', how: 'take', of: 'obj', to: 'self' }] }],
    },
    [`${FX}.heart`]: { name: 'Heart of Shadow', mods: [{ q: 'spi', v: -1 }] },
    [`${P}.shadows-pull`]: { name: "Shadow's Pull", on: [{ at: 'actEnd', who: 'any', if: "self.hero && fn('um3Shadowed')", do: [{ op: 'damage', to: 'self', roll: '1', type: 'ice' }] }] },
    [`${P}.consecrating-fonts`]: {
      name: 'Font of Light',
      acts: [{ id: 'consecrate', name: 'Consecrate the Font', cost: { ap: 2 }, interact: true, harmful: false, if: `self.hero && self.contests && !o('lit') && fn('um3Warden')`, needs: [["fn('um3Warden')", "Only the Light's Wardens do this."], ["!o('lit')", 'This Font is lit already.']], do: [
        { op: 'check', who: 'self', ab: 'SPI', pass: [{ op: 'object', how: 'set', light: 3, x: { lit: 1 } }] },
      ] }],
    },
    [`${SHADE}.shadow-claw`]: { on: [{ at: 'attackHit', if: `atk.ent == '${SHADE}.shadow-claw' && e('crit')`, do: [{ op: 'check', who: 'tgt', ab: 'SPI', against: 'frightened', fail: [{ op: 'cond', to: 'tgt', c: 'frightened' }] }] }] },
    [`${SHADE}.shadow-meld`]: {
      name: 'Shadow Meld',
      on: [
        { at: 'actStart', if: "fn('um3Shadowed') && !self.engaged", do: [{ op: 'grant', to: 'self', rule: `${FX}.melded`, until: 'adventure' }, { op: 'cond', to: 'self', c: 'hidden', until: 'adventure' }] },
        ...(['moveStep', 'moveEnd', 'forcedEnd', 'teleported'] as const).map((at) => ({ at, if: `has(self, '${FX}.melded') && fn('um3Seen')`, do: [{ op: 'uncond' as const, to: 'self', c: 'hidden' as const }, { op: 'revoke' as const, to: 'self', rule: `${FX}.melded` }] })),
        { at: 'hiddenLost', do: [{ op: 'revoke', to: 'self', rule: `${FX}.melded` }] },
      ],
    },
    // "They remain Hidden until they attack or move within LOS": nothing else ends it.
    [`${FX}.melded`]: { name: 'Melded with Shadow', mods: [{ q: 'stayHidden', if: "e('kind') != 'attack'" }] },
    [`${SHADE}.bound-to-heart`]: { name: 'Bound to Heart', mods: [{ q: 'leash', v: 8, type: 'obj:heart' }] },

    [`${R}.ritual-step-tracker`]: { name: 'Ritual Step Tracker' },
    [`${R}.the-ritual`]: { name: 'The Ritual' },
    [`${R}.shadow-orbs`]: { name: 'Shadow Orbs' },
    [`${FX}.ritual`]: {
      name: 'The Ritual',
      on: [
        { at: 'battleStart', do: [{ op: 'zone', at: 'map', where: "fn('um3Area', $sq)", dark: 'normal', dim: 0, until: 'adventure', name: 'Deep Darkness' }] },
        { at: 'roundEnd', do: [{ op: 'custom', fn: 'um6Ritual' }] },
        // The Spirit may find no room at first: it is given its Interact whenever it is placed.
        { at: 'placed', who: 'any', if: `self.key == '${SPIRIT}' && !has(self, '${R}.binding-the-spirit')`, do: [{ op: 'grant', to: 'self', rule: `${R}.binding-the-spirit`, until: 'adventure' }] },
      ],
    },
    [`${FX}.orb`]: { name: 'Shadow Orb', on: [{ at: 'destroyed', do: [{ op: 'custom', fn: 'um6Orb' }] }] },
    [`${R}.binding-the-spirit`]: {
      name: 'Binding the Spirit',
      // Interact asks for what is adjacent and visible (1222), and so in LOS (479): in the Deep Darkness only by a light or with Darkvision.
      acts: [{ id: 'bind', name: 'Bind the Spirit', cost: { ap: 3 }, for: 'other', interact: true, harmful: false, if: `self.hero && self.contests && los(self, tgt) && fn('role', '${USURPERS}')`, do: [
        { op: 'check', who: 'self', ab: 'SPI',
          pass: [{ op: 'custom', fn: 'um6Bound' }, { op: 'remove', who: 'tgt', how: 'gone' }],
          fail: [{ op: 'damage', to: 'self', roll: '1d6', type: 'psychic' }, { op: 'custom', fn: 'um6Failed' }] },
      ] }],
    },
    // The reward for a later adventure: once, as the party deploys, in its deployment zone (D-949), and it stays until it is used.
    [`${FX}.shadow-brand`]: {
      name: 'Shadow Brand',
      on: [{ at: 'battleStart', once: 'adventure', if: "fn('um6Room')", may: 'Place your allied Spectre', do: [
        { op: 'pickSquare', from: { t: 'square', range: 'global', los: false, if: "fn('um6Zone', self, $sq)" }, as: 'at', title: 'Where does your Spectre appear?' },
        { op: 'custom', fn: 'um6Spectre' },
        // 2.5.1: a third allied Summon, as when several Heroes bear a Brand. The Party Leader chooses (582).
        { op: 'if', if: "count('allies', self, 99, it.summon) > 2", then: [
          { op: 'set', key: 'lead', v: "fn('um6Leader')" },
          { op: 'pickUnits', from: { t: 'unit', who: 'ally', range: 'global', los: false, unseen: true, if: 'tgt.summon' }, who: '$lead', as: 'over', title: 'A party can keep 2 Summons. Which one is dispelled?' },
          { op: 'remove', who: '$over', how: 'gone' },
        ] },
      ] }],
    },
    [`${FX}.branded-spectre`]: { name: 'Shadow Brand Spectre', on: [{ at: 'roundEnd', if: 'round >= 2', do: [{ op: 'remove', who: 'self', how: 'gone' }] }] },

    [`${CALLER}.channel-ritual`]: {
      acts: [{ id: 'step', cost: {}, if: "fn('um6Channels')", target: [{ t: 'unit', who: 'enemy', if: 'tgt == self.primary' }], do: [{ op: 'strike', at: 't0', nat: `${CALLER}.shadow-bolt`, n: 1 }] }],
    },
    [`${CALLER}.summon-shadow-wisp`]: { name: 'Summon Shadow Wisp' },
    [`${CALLER}.umbral-defence`]: { name: 'Umbral Defence', mods: [{ q: 'defDis', if: "(atk.attack && atk.ranged || (atk.of('power') || atk.of('scroll')) && atk.damaging) && nearObj(self, 'orb', 1)" }] },
    [`${SPIRIT}.target-priority`]: { mods: [{ q: 'priority', v: "tgt.x('um6Fail')", if: "tgt.hero && tgt.x('um6Round') == round" }] },
  },
  numbers: {
    [`${FX}.shadow-brand`]: '99 is any distance. The limit of 2 Summons is that of 2.5.1.',
    [`${SPIRIT}.target-priority`]: 'A rank: the order of the failed Checks.',
  },
} satisfies ScenarioFile;
