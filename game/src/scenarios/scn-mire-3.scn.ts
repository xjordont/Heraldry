// Salttide's Reckoning (14545) and The Serpent's Sunken Hoard (14627), with Edrava Salttide (14574) and the Great Swamp Serpent (14651). Every number is a line of the manuscript.
import { take, type G } from '../engine/core.ts';
import type { ECtx } from '../engine/expr.ts';
import { ctx, type Ctx } from '../engine/flow.ts';
import { distHalf, near2 } from '../engine/geom.ts';
import { moved, touch } from '../engine/query.ts';
import { adj, dist, on } from '../engine/space.ts';
import { TAG, type Frame, type Side, type Sq, type State, type Uid, type Unit } from '../engine/types.ts';
import { placeAt } from '../engine/place.ts';
import { placements, type Spot } from '../monsters/area.ts';
import { visible } from '../monsters/sight.ts';
import { choose, valid } from '../monsters/target.ts';
import type { J } from './judge.ts';
import { wayOf } from './objects.ts';
import type { Setup } from './setup.ts';
import type { Coin, Goal, ScenarioFile } from './types.ts';

const M5 = 'scn.mire-5', M6 = 'scn.mire-6', FX = 'fx.scn-mire-3', SAL = 'mon.edrava-salttide', SERP = 'mon.great-swamp-serpent';
const A = 'Cursebreakers', B = 'Power Usurpers';
const HOARD = `${M6}.retrieving-hoard`;

/* ------------------------------------------------------------ Salttide's Reckoning */

const roleSide = (s: State, role: string): number => ((s.scen.roles as string[] | undefined) ?? []).indexOf(role);
/** 14612: Salttide's Pact keeps this combatant from being a valid target. */
const spared = (s: State, u: Uid): boolean => !!s.scen.pact && u >= 0 && s.units[u].side === roleSide(s, B);
const effigies = (j: J) => j.objs('effigy');
/** Effigies that this party destroyed. */
const broke = (j: J, side: Side): number => effigies(j).filter((o) => o.gone && Number(o.x?.by ?? -1) >= 0 && j.s.units[Number(o.x!.by)].side === side).length;
const intact = (j: J): number => effigies(j).filter((o) => !o.gone).length;
/** 14562: "A majority is more than half the number placed." */
const more = (n: number, of: number): boolean => n * 2 > of;
const breakers = (j: J): Side => (j.pve ? 0 : (roleSide(j.s, A) as Side));
const broken = (j: J): boolean => more(broke(j, breakers(j)), effigies(j).length);
/** 14621: the ritual completed while the Pact was in force. A Pact made after that changes nothing. */
const usurped = (j: J): boolean => !j.pve && !!j.s.scen.usurped;

/** 14584: the best places for a cloud that takes in two or more enemies, unless one of Salttide's is already there. */
const clouds = (s: State, u: Uid): Spot[] => (s.zones.some((z) => z.name === 'Salttide Cloud') ? [] :
  placements(s, s.units[u], { t: 'area', shape: { rect: [4, 4] }, range: 'global', hits: 'enemy' }, ctx({ self: u, tgt: u, by: u, own: u, ent: `${SAL}.powercasting` }), [], true).filter((x) => x.foes.length >= 2));
/** The nearest visible enemies within 8". */
const roots = (s: State, u: Uid): Uid[] => {
  const me = s.units[u], l = valid(s, me, visible(s, me).filter((x) => x.id !== u), true);
  if (!l.length) return [];
  const near = Math.min(...l.map((x) => dist(s, me, x)));
  return near > 16 ? [] : choose(s, me, l.filter((x) => dist(s, me, x) === near)).tied;
};

/** 14596: "in adjacent water". The square nearest to the mark where a Large body, which covers it and the squares above and to the left, is in Shallow Water altogether, and beside the island. */
const wade = (a: Setup, mark: string): Sq => {
  const s = a.s, w = s.map.w, at = a.mark(mark), isl = s.map.features.find((f) => f.id === 'isl')?.cells ?? [];
  const wet = (q: Sq): boolean => !!(s.map.tags[q] & TAG.shallow) && s.map.type[q] === 0 && !isl.includes(q);
  const l = s.map.tags.map((_, q) => q).filter((q) => q % w > 0 && q >= w && [q, q - 1, q - w, q - w - 1].every(wet) && isl.some((c) => distHalf(w, q - w - 1, 2, c, 1) <= 3));
  const far = (q: Sq): number => distHalf(w, q, 1, at, 1);
  return l.length ? l.reduce((n, q) => (far(q) < far(n) ? q : n)) : at;
};

/* ------------------------------------------------------------ The Serpent's Sunken Hoard */

const pool = (s: State): Sq[] => s.map.features.find((f) => f.id === 'pool')?.cells ?? [];
const foot = (s: State, u: Uid): Sq[] => { const x = s.units[u], n = Math.max(1, x.sz); return Array.from({ length: n * n }, (_, i) => x.sq + (i % n) + ((i / n) | 0) * s.map.w); };
/** Is any square of the combatant within so many half inches of the Sinkhole Pool? */
const byPool = (s: State, u: Uid, half: number): boolean => u >= 0 && on(s.units[u]) && foot(s, u).some((q) => pool(s).some((c) => distHalf(s.map.w, q, 1, c, 1) <= half));
const poolWithin = (s: State, sq: Sq, sz: Unit['sz'], half: number): boolean => pool(s).some((c) => distHalf(s.map.w, sq, sz, c, 1) <= half);
const hoard = (j: J) => j.objs('hoard');
const retrieved = (j: J): number => hoard(j).filter((o) => o.gone).length;
/** 14691: Coin Value that a party has banked from Hoard Chests, at list price for what is not coins. */
const banked = (j: J, side: Side): number => ((j.s.parties[side]?.coins ?? []) as Coin[]).reduce((n, c) => n + (c.ent === HOARD ? c.n + (c.worth ?? 0) : 0), 0);

export default {
  batch: 'scn-mire-3',
  source: '14545-14695',
  scenarios: [{
    id: M5,
    rounds: 8,
    rules: [`${M5}.cursed-effigies`, `${M5}.curse-ritual`, `${M5}.claiming-salttides-counting-stone`, `${FX}.pact-watch`],
    // 14547, 14568.
    roles: { how: 'd2', names: [A, B], pve: A },
    // 14602: "opposite long battlefield edges".
    deploy: { zones: ['A', 'B'], word: 'long edge' },
    // 14566: solo and cooperative play extracts by any edge. 14616: in competitive play only whoever carries the Counting Stone escapes.
    exits: (s) => s.map.zones.x /* 11023, X1: whoever leaves by the way of the carriers may do so empty-handed */,
    // 14570, 14572, and 10.6.9 for the Effigies.
    objects: (a) => [
      ...a.scaledMarks('ef').map((at) => ({ at, kind: 'effigy', name: 'Cursed Effigy', primary: true, hp: '12 + 2 * apl', av: '1 + apl / 4' })),
      ...['c1', 'c2'].map((at) => ({ at, kind: 'chest', name: 'Treasure Chest', rolls: { mode: 'dis' as const } })),
    ],
    // 14596: everything under one heading is one Group.
    groups: (a) => [{ name: 'Edrava Salttide', awake: true, guard: 'sal', units: [{ m: SAL, at: 'sal', key: 'sal', primary: true }, ...a.monsters('mon.crocodile', 1, wade(a, 'cr1')), ...a.monsters('mon.crocodile', 1, wade(a, 'cr2'))] }],
    // 14600: from the middle of a random short edge, at the start of Round 3. The short edges are those where nobody deploys.
    random: [{
      at: 'g1', round: 3, awake: true,
      edge: (g: G) => {
        const { w, h } = g.s.map, z = g.s.map.zones.A, xs = z.map((q) => q % w), ys = z.map((q) => (q / w) | 0);
        const northSouth = Math.max(...xs) - Math.min(...xs) > Math.max(...ys) - Math.min(...ys);
        const k = g.rd(2, 'Random Monster Group 1: which short edge', northSouth ? ['West', 'East'] : ['North', 'South']);
        return northSouth ? (h >> 1) * w + (k ? w - 1 : 0) : (k ? (h - 1) * w : 0) + (w >> 1);
      },
    }],
    minionSwarm: true,
    clock: 'clock.swarm',
    judge: {
      out: 'half',
      done: broken,
      lost: (j) => (more(broke(j, 0) + intact(j), effigies(j).length) ? null : 'Too few Cursed Effigies remain to destroy a majority.'),
      ends: (j) => (broken(j) ? 'A majority of the Cursed Effigies has been destroyed.' : usurped(j) ? "The Curse Ritual is complete, and Salttide's Pact is in force." : null),
      winner: (j) => (broken(j) ? breakers(j) : usurped(j) ? (roleSide(j.s, B) as Side) : null),
      // 14625.
      tie: (j, side) => j.worth(side, 'cv'),
      progress: (j) => [
        { label: 'Cursed Effigies destroyed', n: broke(j, breakers(j)), of: Math.floor(effigies(j).length / 2) + 1 },
        ...(j.pve ? [{ label: 'Heroes extracted', n: j.out(0).length, of: j.need }] : [{ label: "Salttide's Pact is in force", n: j.s.scen.pact ? 1 : 0, of: 1 }]),
        ...j.sides().map((side) => ({ label: 'Coin Value', n: j.worth(side), side })),
      ],
    },
    goals: (j, side): Goal[] => {
      const out: Goal[] = [], sal = j.foes('sal')[0], stone = j.obj('stone'), b = j.bearer('stone');
      const mine = side === breakers(j);
      if (broken(j) && j.pve) return j.heroes(side).filter((h) => h.at === 'in').map((h) => ({ k: 'exit' as const, who: h.id, worth: 6 * j.coin }));
      for (const o of effigies(j).filter((x) => !x.gone)) if (mine) out.push({ k: 'kill', u: o.body![0], worth: 4 * j.coin }); else out.push({ k: 'guard', obj: o.id, worth: 2 * j.coin });
      // 14612, 14621: the Usurpers need Salttide alive and unhurt by them, and somebody at their side for the Pact, until the ritual completes.
      const ritual = !mine && !j.s.scen.ritualDone && j.round <= 7 && more(intact(j), effigies(j).length);
      if (sal && on(sal) && ritual) {
        const pact = !!j.s.scen.pact, open = !pact && j.round - Number(j.s.scen.hurtRound ?? 0) >= 3;
        // 14612: their own blows start the two rounds again, and break a Pact that is in force. The rounds are worth less than the Pact.
        out.push({ k: 'spare', u: sal.id, worth: (pact ? 16 : 4) * j.coin });
        if (open) out.push({ k: 'use', u: sal.id, act: `${M5}.salttides-pact#act.pact`, worth: 10 * j.coin });
        else if (!pact) out.push({ k: 'hold', sq: sal.sq, worth: 4 * j.coin });
      }
      else if (sal && on(sal)) out.push({ k: 'kill', u: sal.id, worth: (mine ? 2 : 1) * j.coin });
      if (stone && !stone.gone) out.push(b?.side === side ? { k: 'exit', who: b.id, worth: 10 * j.coin } : { k: b ? 'deny' : 'carry', obj: stone.id, ...(b ? { u: b.id } : {}), worth: 5 * j.coin });
      for (const o of j.objs('chest').filter((x) => !x.gone)) out.push({ k: 'use', obj: o.id, worth: j.coin });
      return out;
    },
  }, {
    id: M6,
    rounds: 8,
    rules: [`${FX}.lurker`],
    // 14681: "opposite short battlefield edges".
    // 14681: "outside the immediate Sinkhole area", which is the 6" of Lurker in the Deep (14670).
    deploy: { zones: ['A', 'B'], word: 'short edge', slot: (s, side) => s.map.zones[(s.scen.zone as string[])[side]].filter((q) => pool(s).every((c) => distHalf(s.map.w, q, 1, c, 1) > 12)) },
    // 14687: none in competitive play.
    exits: (s) => (s.opts.mode === 'pve' ? s.map.zones.x : null),
    // 14649, and 10.6.9 for the Hoard Chests.
    objects: (a) => a.scaledMarks('hc').map((at) => ({ at, kind: 'hoard', name: 'Hoard Chest', primary: true, acts: [`${HOARD}#act.haul`], x: { pass: true } })),
    // 14678, 14679.
    random: [{ at: 'g1' }, { at: 'g2' }],
    // 14674: the Serpent comes later, and keeps room under the limit of six Groups.
    reserve: 1,
    clock: 'clock.swarm',
    judge: {
      out: 'half',
      done: (j) => j.slain(SERP) && retrieved(j) >= Math.ceil(hoard(j).length / 2),
      ends: (j) => (j.slain(SERP) && retrieved(j) === hoard(j).length ? 'The Great Swamp Serpent is defeated, and the Sunken Hoard is recovered.' : null),
      // 14692: the killing blow.
      pay: (j) => { const k = j.killer(SERP); if (k >= 0) j.pay(k as Side, 2 * j.coin, 'Killing blow on the Great Swamp Serpent'); },
      // 14691, 14693: the Hoard alone, and every other source only while none of it has been retrieved.
      total: (j, side) => (retrieved(j) ? banked(j, side) : j.worth(side)),
      // 14695.
      met: (j, side) => j.slain(SERP) && banked(j, side) > 0,
      tie: (j, side) => j.dealt(side, SERP),
      progress: (j) => [
        { label: 'The Great Swamp Serpent is defeated', n: j.slain(SERP) ? 1 : 0, of: 1 },
        { label: 'Hoard Chests retrieved', n: retrieved(j), of: j.pve ? Math.ceil(hoard(j).length / 2) : hoard(j).length },
        ...(j.pve ? [{ label: 'Heroes extracted', n: j.out(0).length, of: j.need }] : j.sides().map((side) => ({ label: 'Hoard Coin Value', n: banked(j, side), side }))),
        ...j.sides().map((side) => ({ label: 'Coin Value', n: j.worth(side), side })),
      ],
    },
    goals: (j, side): Goal[] => {
      const serpent = j.foes(SERP).find(on);
      if (j.pve && j.slain(SERP) && retrieved(j) >= Math.ceil(hoard(j).length / 2)) return j.heroes(side).filter((h) => h.at === 'in').map((h) => ({ k: 'exit' as const, who: h.id, worth: 6 * j.coin }));
      return [
        ...hoard(j).filter((o) => !o.gone).map((o) => ({ k: 'use' as const, obj: o.id, worth: 4 * j.coin })),
        ...(serpent ? [{ k: 'kill' as const, u: serpent.id, worth: 3 * j.coin }] : []),
      ];
    },
  }],
  ops: {
    /** 14584: a cloud if it takes in two enemies (how 1), and else the roots on the nearest enemy (how 2). */
    mire3Powercast(g: G, f: Frame) {
      const s = g.s, u = (f.v.c as Ctx).self, l = clouds(s, u);
      if (l.length) {
        const x = l[g.rd(l.length, 'Powercasting: where the cloud goes', l.map((y) => `over ${y.foes.map((i) => s.units[i].name).join(', ')}`))];
        return g.pop({ names: { how: 1, cells: x.cells, area: x.foes } });
      }
      const t = roots(s, u);
      if (!t.length) return g.pop({ names: { how: 0 } });
      return g.pop({ names: { how: 2, foe: placeAt(s.units[t[g.rd(t.length, 'Powercasting: the nearest enemy', t.map((i) => s.units[i].name))]].sq) } });
    },
    /** 14608: at the end of Round 7. */
    mire5Ritual(g: G) {
      const s = g.s, sal = s.units.find((x) => x.key === SAL), l = s.objs.filter((o) => o.kind === 'effigy');
      if (sal && on(sal) && sal.hp > 0 && more(l.filter((o) => !o.gone).length, l.length)) {
        s.scen.ritualDone = 1; if (s.scen.pact) s.scen.usurped = 1; touch(s);
        g.emit('note', { k: 'text', text: 'The Curse Ritual is complete.' });
      }
      return g.pop();
    },
    /** 14612: damage by anyone of Party B starts the count again, and ends the Pact. */
    mire5Hurt(g: G, f: Frame) {
      const s = g.s, c = f.v.c as Ctx;
      if (c.tgt >= 0 && s.units[c.tgt].side === roleSide(s, B)) {
        s.scen.hurtRound = s.round;
        if (s.scen.pact) { delete s.scen.pact; g.emit('note', { k: 'text', text: "Salttide's Pact is broken. Edrava Salttide turns on everyone." }); }
        touch(s);
      }
      return g.pop();
    },
    mire5Pact(g: G) {
      g.s.scen.pact = 1; touch(g.s);
      g.emit('note', { k: 'text', text: "Salttide's Pact is in force." });
      return g.pop();
    },
    /** 14670, D-1016: a place in Deep Water of the pool where the whole Serpent fits, chosen by the party that lost the Setup Roll-off. Without a rival, by Random Determination (14776). */
    mire6Lair(g: G, f: Frame) {
      const s = g.s, w = s.map.w, cells = new Set(pool(s)), go = (q: Sq): void => g.pop({ names: { go: 1, lair: placeAt(q), at: q } });
      if (f.step === 1) return go(Number(String((take(f) as string[])[0]).split(':')[1]));
      if (s.scen.lair) return g.pop({ names: { go: 0 } });
      const taken = new Set(s.units.filter(on).flatMap((u) => foot(s, u.id)));
      const l = [...cells].filter((q) => (q % w) < w - 1 && [q, q + 1, q + w, q + w + 1].every((x) => cells.has(x) && !taken.has(x)));
      if (!l.length) return g.pop({ names: { go: 0 } });
      s.scen.lair = 1; touch(s);
      const loser = s.parties[1] ? s.parties[1 - Number(s.scen.winner ?? 0)] : null;
      if (loser && l.length > 1) {
        f.step = 1;
        return g.ask((1 - Number(s.scen.winner ?? 0)) as Side, 'pick', loser.leader, 'Where does the Great Swamp Serpent rise?', l.map((q) => ({ id: `sq:${q}`, label: `Column ${(q % w) + 1}, row ${((q / w) | 0) + 1}`, sq: q })), { ent: SERP });
      }
      return go(l[g.rd(l.length, 'Lurker in the Deep: where the Serpent rises')]);
    },
    /** The arrival takes any space that covers the square that was drawn: the whole Serpent goes onto the drawn space, which is all Deep Water. */
    mire6Settle(g: G, f: Frame) {
      const u = g.s.units.find((x) => x.key === SERP), q = Number(f.v.c && (f.v.c as Ctx).names?.at);
      if (u && on(u)) { u.sq = q; moved(g.s); g.emit('note', { k: 'text', text: 'Something huge rises in the Sinkhole Pool.' }); }
      // 11037: an arrival that failed placed nothing, so the next Hero who comes near calls the Serpent again.
      else delete g.s.scen.lair;
      touch(g.s);
      return g.pop();
    },
    /** 14661: whom the Serpent is Engaged with as their activation begins, before Tail Lash pushes anybody away. */
    mire6Began(g: G, f: Frame) {
      const s = g.s, u = s.units[(f.v.c as Ctx).self];
      (u.x ??= {}).began = s.units.filter((x) => x.id !== u.id && x.hp > 0 && adj(s, u, x)).map((x) => x.id); touch(s);
      return g.pop();
    },
    /** 14661: counts the Serpent's activations as they end. */
    mire6Count(g: G, f: Frame) {
      const u = g.s.units[(f.v.c as Ctx).self];
      (u.x ??= {}).coils = Number(u.x.coils ?? 0) + 1; touch(g.s);
      return g.pop();
    },
    /** The Bite's hold has ended, however it ended. */
    mire6Loose(g: G, f: Frame) {
      const t = g.s.units[(f.v.c as Ctx).self];
      if (t.x) delete t.x.grip;
      touch(g.s);
      return g.pop();
    },
    /** 14661: remembers in which activation of the Serpent's the Bite took hold. Outside one, never "their previous activation". */
    mire6Grip(g: G, f: Frame) {
      const c = f.v.c as Ctx, u = g.s.units[c.self], t = g.s.units[c.tgt];
      // 14661: whoever the Bite could not Immobilize is not held by it.
      if (!t.cond.some((x) => x.c === 'immobilized')) return g.pop();
      (t.x ??= {}).grip = u.acting ? Number(u.x?.coils ?? 0) : -9; t.x.gripBy = u.id; touch(g.s);
      return g.pop();
    },
  },
  fns: {
    mire5Broken: (c: ECtx) => (c.s.objs.some((o) => o.kind === 'effigy' && o.gone) ? 1 : 0),
    mire5Spared: (c: ECtx, u: Uid) => (spared(c.s, u) ? 1 : 0),
    mire5Cast: (c: ECtx, u: Uid) => (clouds(c.s, u).length || roots(c.s, u).length ? 1 : 0),
    /** 14612 and R-245: a Party B Hero, after two whole rounds without damage by their party. */
    mire5PactOpen: (c: ECtx, u: Uid) => (u >= 0 && c.s.units[u].side === roleSide(c.s, B) && !c.s.scen.pact && c.s.round - Number(c.s.scen.hurtRound ?? 0) >= 3 ? 1 : 0),
    mire6InPool: (c: ECtx, u: Uid) => (byPool(c.s, u, 0) ? 1 : 0),
    mire6ByPool: (c: ECtx, u: Uid) => (byPool(c.s, u, near2(1)) ? 1 : 0),
    mire6Stirs: (c: ECtx, u: Uid) => (!c.s.scen.lair && (byPool(c.s, u, 12) || (u >= 0 && wayOf(c.s.units[u], c.e).slice(1).some((sq) => poolWithin(c.s, sq, c.s.units[u].sz, 12)))) ? 1 : 0),
    mire6Gripped: (c: ECtx, u: Uid, t: Uid) => (t >= 0 && c.s.units[t].x?.gripBy === u && c.s.units[t].x?.grip === Number(c.s.units[u].x?.coils ?? 0) - 1 && ((c.s.units[u].x?.began as Uid[] | undefined) ?? []).includes(t) ? 1 : 0),
  },
  specs: {
    /* Salttide's Reckoning */
    [`${M5}.scenario-minions`]: { name: 'Scenario Minions' },
    [`${M5}.curse-ritual`]: { name: 'Curse Ritual', on: [{ at: 'roundEnd', if: 'round == 7', do: [{ op: 'custom', fn: 'mire5Ritual' }] }] },
    [`${M5}.cursed-effigies`]: {
      name: 'Cursed Effigies',
      on: [
        { at: 'roundStart', do: [{ op: 'cond', to: 'heroes()', if: "nearObj(tgt, 'effigy', 6)", c: 'cursed' }] },
        { at: 'destroyed', who: 'any', if: "kind == 'effigy'", do: [{ op: 'grant', to: 'monsters()', if: `tgt.key == '${SAL}'`, until: 'adventure', rule: { name: 'Broken Effigy', stack: true, mods: [{ q: 'av', v: -1 }] } }] },
      ],
    },
    [`${M5}.claiming-salttides-counting-stone`]: {
      name: "Claiming Salttide's Counting Stone",
      on: [{ at: 'zeroAfter', who: 'any', if: `self.key == '${SAL}'`, once: 'adventure', do: [{ op: 'object', how: 'place', at: 'sq:self', kind: 'objective', key: 'stone', name: "Salttide's Counting Stone", carry: true, cv: '10 * coin', pass: true }] }],
    },
    [`${M5}.salttides-pact`]: {
      name: "Salttide's Pact",
      acts: [{ id: 'pact', name: "Salttide's Pact", cost: { ap: 2 }, for: 'other', interact: true, harmful: false, if: "self.hero && self.contests && fn('mire5PactOpen', self)", do: [{ op: 'check', who: 'self', ab: 'SPI', pass: [{ op: 'custom', fn: 'mire5Pact' }] }] }],
    },
    [`${FX}.pact-watch`]: {
      name: "Salttide's Pact",
      on: [
        { at: 'battleStart', do: [{ op: 'grant', to: 'monsters()', if: `tgt.key == '${SAL}'`, rule: `${M5}.salttides-pact`, until: 'adventure' }] },
        { at: 'damaged', who: 'any', if: `self.key == '${SAL}' && tgt >= 0 && amount > 0`, do: [{ op: 'custom', fn: 'mire5Hurt' }] },
      ],
    },
    [`${SAL}.target-priority`]: { mods: [{ q: 'priority', v: 'never', if: "fn('mire5Spared', tgt)" }] },
    [`${SAL}.powercasting`]: {
      acts: [{ id: 'step', cost: {}, if: "fn('mire5Cast', self)", do: [
        { op: 'custom', fn: 'mire3Powercast' },
        { op: 'zone', if: "n('how') == 1", at: 'area', name: 'Salttide Cloud', veil: 'through', until: 'roundEnd' },
        { op: 'area', if: "n('how') == 2", at: '$foe', shape: { aura: 2 }, hits: 'enemy' },
        { op: 'zone', if: "n('how') == 2", at: 'area', name: 'Grasping Roots', terrain: { tags: ['difficult'] }, until: 'roundEnd' },
        { op: 'check', if: "n('how') == 2", who: 'area', ab: 'STR', against: 'immobilized', fail: [{ op: 'cond', to: 'tgt', c: 'immobilized' }] },
      ] }],
    },
    [`${SAL}.staff-of-mires`]: { on: [{ at: 'attackHit', if: `atk.ent == '${SAL}.staff-of-mires' && e('crit')`, do: [{ op: 'cond', to: 'tgt', c: 'poisoned', d: 4 }] }] },
    [`${SAL}.curse-bolt`]: { on: [{ at: 'attackDamaged', if: `atk.ent == '${SAL}.curse-bolt'`, do: [{ op: 'check', who: 'tgt', ab: 'SPI', against: 'weakened', fail: [{ op: 'cond', to: 'tgt', c: 'weakened' }] }] }] },
    [`${SAL}.summon-bog-minions`]: {
      name: 'Summon Bog Minions',
      on: [{ at: 'actStart', once: 'recharge', if: "self.hp * 2 <= self.maxHp || fn('mire5Broken')", do: [
        // 14593: the type by 1d2, and 1d2 of them. One key is one Group, so the limits of 6 and 8 count both kinds together.
        { op: 'table', die: 2, rows: [
          [1, 1, [{ op: 'arrive', key: 'bog', name: 'Bog Minions', units: [{ m: 'mon.bogling', n: '1d2' }], at: 'self', within: 3, cap: 6, total: 8 }]],
          [2, 2, [{ op: 'arrive', key: 'bog', name: 'Bog Minions', units: [{ m: 'mon.zombie', n: '1d2' }], at: 'self', within: 3, cap: 6, total: 8 }]],
        ] },
      ] }],
    },
    [`${SAL}.aura-of-misfortune`]: { name: 'Aura of Misfortune', aura: [{ r: 3, who: 'enemy', area: true, name: 'Aura of Misfortune', mods: [{ q: 'rerollHigh', v: 18 }] }] },

    /* The Serpent's Sunken Hoard */
    [HOARD]: {
      name: 'Retrieving Hoard',
      acts: [{ id: 'haul', name: 'Haul up the Hoard Chest', cost: { ap: 3 }, interact: true, harmful: false, if: "self.hero && self.contests && terrain(self, 'deep') && fn('mire6InPool', self)", needs: [["terrain(self, 'deep') && fn('mire6InPool', self)", "Whoever does this has to be in the Deep Water of the Sinkhole Pool."]], do: [
        { op: 'check', who: 'self', ab: 'STR', pass: [
          { op: 'tally', key: 'hoard' },
          { op: 'table', die: 4, rows: [[1, 1, [{ op: 'coins', n: '2 * coin', kind: 'loot', banked: true, why: 'Serpent Scale token' }]]] },
          { op: 'treasure', n: 1, banked: true },
          { op: 'object', how: 'remove' },
        ] },
      ] }],
    },
    [`${FX}.lurker`]: {
      name: 'Lurker in the Deep',
      on: (['battleStart', 'moveStep', 'moveEnd', 'forcedEnd', 'teleported', 'placed', 'interacted'] as const).map((at) => (at === 'battleStart'
        ? { at, do: [{ op: 'each' as const, of: 'heroes()', do: [{ op: 'if' as const, if: "fn('mire6Stirs', tgt)", then: rise() }] }] }
        : { at, who: 'any' as const, if: "self.hero && fn('mire6Stirs', self)", do: rise() })),
    },
    [`${SERP}.target-priority`]: { mods: [{ q: 'priority', v: 2, if: "fn('mire6InPool', tgt)" }, { q: 'priority', v: 1, if: "fn('mire6ByPool', tgt)" }] },
    [`${SERP}.constrict`]: {
      acts: [{ id: 'step', cost: {}, target: [{ t: 'unit', who: 'enemy', if: "tgt.immobilized && fn('mire6Gripped', self, tgt)" }], do: [
        { op: 'damage', to: 'tgt', roll: '2d6 + apl', type: 'blunt' },
        { op: 'uncond', to: 'tgt', c: 'immobilized' },
      ] }],
    },
    [`${SERP}.crushing-bite`]: {
      name: 'Crushing Bite',
      on: [
        // Counted as each activation ends, so that nothing else at its start has to be ordered with it.
        { at: 'actEnd', do: [{ op: 'custom', fn: 'mire6Count' }] },
        { at: 'attackHit', if: `atk.ent == '${SERP}.crushing-bite' && e('crit')`, do: [
          { op: 'cond', to: 'tgt', c: 'immobilized', until: 'adventure' },
          { op: 'custom', fn: 'mire6Grip' },
          { op: 'grant', to: 'tgt', until: 'adventure', if: 'tgt.immobilized', rule: { name: 'Crushing Coils',
            on: [{ at: 'condEnded', if: "cname == 'immobilized'", do: [{ op: 'custom', fn: 'mire6Loose' }, { op: 'revoke', to: 'self', rule: `${SERP}.crushing-bite` }] }],
            acts: [{ id: 'escape', name: 'Escape the Coils', cost: { ap: 1 }, if: 'self.immobilized', do: [{ op: 'check', who: 'self', ab: ['STR', 'DEX'], dis: '1 == 1', against: 'escape', pass: [{ op: 'uncond', to: 'self', c: 'immobilized' }] }] }] } },
        ] },
      ],
    },
    // 14671: said by the Check of the escape itself.
    [`${SERP}.vicious-coils`]: { name: 'Vicious Coils' },
    [`${SERP}.tail-lash`]: {
      name: 'Tail Lash',
      // An ability of their own, so that each enemy may Dodge it (5.5.2), the Push included. One roll for all of them (R-267).
      acts: [{ id: 'lash', cost: {}, harmful: true, affects: ['enemies(self, 3, it != self.primary)'], do: [
        { op: 'damage', to: 'enemies(self, 3, it != self.primary)', roll: '1d8 + apl / 2', type: 'blunt', sep: false },
        { op: 'push', to: 'enemies(self, 3, it != self.primary)', d: 2 },
      ] }],
      on: [{ at: 'actStart', do: [
        { op: 'custom', fn: 'mire6Began' },
        { op: 'ability', if: "count('enemies', self, 3, it != self.primary) > 0", id: `${SERP}.tail-lash#act.lash` },
      ] }],
    },
    [`${SERP}.lurker-in-the-deep`]: {
      name: 'Lurker in the Deep',
      mods: [{ q: 'stayHidden', if: "e('kind') == 'cover' && terrain(self, 'deep')" }],
      on: [{ at: 'actStart', if: "!self.engaged && terrain(self, 'deep')", do: [{ op: 'cond', to: 'self', c: 'hidden' }] }],
    },
    [`${SERP}.serpents-fury`]: {
      name: "Serpent's Fury",
      on: [{ at: 'attackHit', if: `atk.ent == '${SERP}.crushing-bite' && self.hp * 2 <= self.maxHp`, do: [{ op: 'check', who: 'tgt', ab: 'STR', against: 'poisoned', fail: [{ op: 'cond', to: 'tgt', c: 'poisoned', d: 8 }] }] }],
    },
  },
  numbers: {
    [`${M5}.claiming-salttides-counting-stone`]: "10: the Coin Value that the scenario's Objective Placement prints (14572).",
    [HOARD]: "2: the Serpent Scale token of the scenario's Objective Placement (14649).",
    [`${SAL}.target-priority`]: 'No number.',
    [`${SERP}.target-priority`]: 'Ranks.',
    [`${FX}.lurker`]: 'No number: the 6" is in the handler.',
    [`${SERP}.crushing-bite`]: 'An identity that is always true: the Disadvantage of Vicious Coils (14671).',
  },
} satisfies ScenarioFile;

/** 14670 and 14674: placed Awake in Deep Water, once. */
function rise(): import('../engine/types.ts').Op[] {
  return [
    { op: 'custom', fn: 'mire6Lair' },
    { op: 'arrive', if: "n('go')", units: [{ m: SERP }], at: '$lair', awake: true, key: 'serpent', name: 'Great Swamp Serpent', cv: true, total: 1 },
    { op: 'if', if: "n('go')", then: [{ op: 'custom', fn: 'mire6Settle' }] },
  ];
}
