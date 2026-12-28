// The Crystal Harvest (12926) and The Chasm Crossing (12992), with their Monsters. Every number is a line of the manuscript.
import { wound } from '../engine/hp.ts';
import { startNear } from './placing.ts';
import { levelAt } from '../engine/move.ts';
import { tallyLoot, wayOf } from './objects.ts';
import { take, type G } from '../engine/core.ts';
import type { ECtx } from '../engine/expr.ts';
import { ctx, type Ctx } from '../engine/flow.ts';
import { cellsOf, distHalf, inPit, nearestPlaces } from '../engine/geom.ts';
import { flag, touch, moved } from '../engine/query.ts';
import { G2, hasLos, lightOf, losToSq, occ, on, unseen, surface } from '../engine/space.ts';
import { removeObj } from '../engine/object.ts';
import { detach, isEnemy, lifts } from '../engine/unit.ts';
import type { Frame, Op, Side, State, Uid, Unit } from '../engine/types.ts';
import type { J } from './judge.ts';
import type { Goal, ObjDef, ScenarioFile } from './types.ts';

const H = 'scn.undermarches-1', C2 = 'scn.undermarches-2', FX = 'fx.scn-undermarches-1';
const LURKER = 'mon.alpha-crystal-lurker', STALKER = 'mon.chasm-stalker';

/* ------------------------------------------------------- The Crystal Harvest */

const nodes = (j: J): number => j.objs('node').length;
const standing = (j: J) => j.objs('node').filter((o) => !o.gone);
/** Clusters that are in play or were carried out. */
const clusters = (j: J) => j.objs('cluster').filter((o) => !o.gone || o.x?.out);
/** 12942: at least half of the Clusters that there are after scaling, rounded up. */
const enough = (j: J): number => Math.ceil(nodes(j) / 2);
/** 12988: every Node harvested, and no Cluster lying on the ground (R: "secured"). */
const secured = (j: J): boolean => !standing(j).length && j.objs('cluster').every((o) => o.gone || o.held >= 0);

/* --------------------------------------------------------- The Chasm Crossing */

/** 13052 and 13054: what happens to a combatant who would fall into the Chasm, as `self`. */
const FALL: Op[] = [
  { op: 'if', if: '(self.hero || self.hireling) && (self.flies || self.climbs) && self.hp > 0', then: [{ op: 'may', who: 'self', label: 'Spend 1 AP to catch yourself on a Ledge', cost: { ap: 1 }, do: [{ op: 'set', key: 'caught', v: 1 }] }] },
  { op: 'if', if: 'self.monster && (self.flies || self.climbs)', then: [{ op: 'set', key: 'caught', v: 1 }] },
  { op: 'if', if: "n('caught') > 0", then: [
    // 13014: a Ledge is one square wide, so that no Ledge holds a Large combatant. Whom no Ledge can hold goes to the nearest legal space beside the Chasm (R-338).
    { op: 'place', who: 'self', where: "terrain($sq, 'ledge')", if: 'self.sz < 2' },
    { op: 'place', who: 'self', where: "!terrain($sq, 'chasm')", if: "terrain(self, 'chasm')" },
    { op: 'cond', to: 'self', c: 'prone' },
    { op: 'endAct', who: 'self', if: 'self.monster && self.acting' },
  ], else: [
    { op: 'custom', fn: 'chasmGone' },
    { op: 'remove', who: 'self', how: 'gone', if: 'self.inPlay' },
  ] },
];
const SIDES_OF: [number, number, number][] = [[1, 0, -1], [3, 1, 0], [5, 0, 1], [7, -1, 0]];

export default {
  batch: 'scn-undermarches-1',
  source: '12926-13060',
  scenarios: [{
    id: H,
    rounds: 8,
    rules: [`${H}.ambient-darkness`, `${H}.unstable-formations`],
    // 12976: opposite corner zones.
    deploy: { zones: ['A', 'B'], word: 'corner' },
    // 12986 and 12988: any battlefield edge.
    exits: (s) => s.map.zones.x,
    // 11963: the scenario's own lighting goes before that of a Cavern Condition.
    prepare: (a) => { a.s.scen.ownLight = 1; },
    objects: (a) => {
      // 12948: the central Node first, then one in each Main Cavern, then the others. D-918: a single one goes to a cavern by Random Determination, and Group 1 stands within 4" of one that is there (13076).
      const n = a.scaled(5), first = n === 2 ? a.rd(['n1', 'n2'], 'Which Main Cavern has the Crystal Node', (m) => (m === 'n1' ? 'The first' : 'The second')) : 'n1';
      const order = ['n0', first, first === 'n1' ? 'n2' : 'n1', 'n3', 'n4'].slice(0, n);
      startNear(a.s, 'g1', order.slice(1).map((m) => a.mark(m)), 4);
      return [
        ...order.map((at) => ({ at, kind: 'node', name: 'Crystal Node', primary: true, acts: [`${H}.harvesting-crystals#act.harvest`] })),
        // 12946.
        ...a.marks('fu').map((at) => ({ at, kind: 'light', name: 'Glowing Fungi Patch', light: 2, x: { pass: true } })),
        ...['c1', 'c2'].map((at) => ({ at, kind: 'chest', name: 'Treasure Chest', rolls: { n: 1, mode: 'dis' as const } })),
      ];
    },
    // 12968.
    groups: (a) => {
      // Within 1": the map's square, or where that is farther, one straight beside the Node.
      const w = a.s.map.w, n0 = a.mark('n0'), boss = a.mark('boss');
      const beside = [n0 + 1, n0 - 1, n0 + w, n0 - w].find((q) => a.s.map.type[q] === 0);
      return [{ name: 'Alpha Crystal Lurker', awake: true, units: [{ m: LURKER, at: distHalf(w, boss, 1, n0, 1) <= 3 ? boss : beside ?? n0, key: 'lurker' }] }];
    },
    // 12968 again: where a Random Group has spread onto the Lurker's square, they change places.
    ready: (a) => {
      const s = a.s, w = s.map.w, l = s.units.find((u) => u.key === LURKER)!, n0 = a.mark('n0'), near = (q: number): boolean => distHalf(w, q, 1, n0, 1) <= 3;
      if (near(l.sq)) return;
      const o = s.units.find((u) => u.id !== l.id && u.at === 'in' && u.sz <= 1 && near(u.sq) && u.kind === 'monster');
      if (!o) return;
      [o.sq, l.sq] = [l.sq, o.sq]; [o.z, l.z] = [l.z, o.z];
      moved(s); touch(s);
    },
    // 12972 to 12974.
    random: [{ at: 'g1' }, { at: 'g2' }, { at: 'g3', round: 3, awake: true }],
    clock: 'clock.collapse',
    judge: {
      out: 'half',
      done: (j) => j.extracted('cluster', 0).length >= enough(j),
      lost: (j) => (standing(j).length + clusters(j).length < enough(j) ? 'Too few Crystal Clusters can still be extracted.' : null),
      ends: (j) => (secured(j) && j.anyFled() ? 'Every Crystal Cluster has been secured, and all surviving Heroes of a party have escaped.' : null),
      total: (j, side) => j.worth(side, 'objective'),
      // 12990: the most total Coins from all sources.
      met: (j, side) => j.worth(side, 'objective') > 0,
      tie: (j, side) => j.worth(side),
      progress: (j) => [
        // 12942: once enough Clusters are out, the other Nodes are no open step.
        { label: 'Crystal Nodes harvested', n: nodes(j) - standing(j).length, ...(j.pve && j.extracted('cluster', 0).length >= enough(j) ? {} : { of: nodes(j) }) },
        ...j.sides().map((side) => ({ label: 'Crystal Clusters extracted', n: j.extracted('cluster', side).length, ...(j.pve ? { of: enough(j) } : {}), side })),
        ...(j.pve ? [{ label: 'Heroes extracted', n: j.out(0).length, of: j.need }] : []),
        ...j.sides().map((side) => ({ label: 'Coin Value', n: j.worth(side), side })),
      ],
    },
    goals: (j, side): Goal[] => {
      const worth = 2 * j.coin, lurker = j.foes('lurker').find(on);
      return [
        ...standing(j).map((o) => ({ k: 'use' as const, obj: o.id, worth })),
        ...j.objs('cluster').filter((o) => !o.gone).flatMap((o): Goal[] => {
          const b = j.bearer(o.key!);
          return b?.side === side ? [{ k: 'exit', who: b.id, worth }] : [{ k: b ? 'deny' : 'carry', obj: o.id, ...(b ? { u: b.id } : {}), worth }];
        }),
        ...(secured(j) ? j.heroes(side).filter((h) => h.at === 'in' && !h.carry.length).map((h): Goal => ({ k: 'exit', who: h.id, worth: j.coin })) : []),
        ...j.objs('chest').filter((o) => !o.gone).map((o) => ({ k: 'use' as const, obj: o.id, worth: j.coin })),
        ...(lurker ? [{ k: 'kill' as const, u: lurker.id, worth: j.coin }] : []),
      ];
    },
  }, {
    id: C2,
    rounds: 8,
    rules: [`${C2}.picking-up-the-survey-map`, `${C2}.jumping-the-gaps`, `${C2}.chasm-fall`, `${FX}.lurkers`],
    // 13044: one short edge for both, and no Hero within 6" of an opposing Hero.
    deploy: { zones: ['s'], word: 'start side', by: 'same', gap: 6.5 },
    // 13056: none in competitive play. 13008: in solo and cooperative play the short edge on the delivery side.
    exits: (s) => (s.opts.mode === 'pve' ? s.map.zones.x : null),
    objects: (a): ObjDef[] => {
      // 13052: whoever falls into the Chasm is dealt with by the rule of the scenario.
      a.s.map = { ...a.s.map, features: a.s.map.features.map((f) => (f.id === 'chasm' ? { ...f, fall: `${FX}.chasm#act.fall.do` } : f)) };
      return [
        { at: 'map', kind: 'objective', name: 'Survey Map', carry: `${C2}.picking-up-the-survey-map#act.take`, cv: '8 * coin', primary: true, bear: `${FX}.burden`, x: { here: 1 } },
        { at: 'stn', key: 'stone', kind: 'stone', name: "Cartographer's Stone", acts: [`${FX}.stone#act.deliver`] },
        ...['w1', 'w2'].map((at, i) => ({ at, kind: 'marker', name: `Wall marker ${i + 1}`, x: { pass: true } })),
        ...['c1', 'c2', 'c3'].map((at) => ({ at, kind: 'chest', name: 'Treasure Chest', rolls: { n: 1, mode: 'dis' as const } })),
      ];
    },
    // 13018 to 13038: two Stalkers, one Group.
    groups: () => [{ name: 'Chasm Stalkers', awake: true, units: [{ m: STALKER, at: 'w1', key: 'stalker1' }, { m: STALKER, at: 'w2', key: 'stalker2' }] }],
    random: [{ at: 'g1' }],
    clock: 'clock.collapse',
    // 13038: they are not on the board until a Hero would have LOS to their marker.
    ready: (a) => {
      for (const u of a.s.units) if (u.key === STALKER) { (u.x ??= {}).lurk = u.x.key === 'stalker1' ? 'w1' : 'w2'; u.sq = -1; u.at = 'reserve'; }
      moved(a.s); touch(a.s);
    },
    judge: {
      out: 'half',
      done: (j) => j.took('map') === 0,
      lost: (j) => (j.lostObj('map') ? (j.s.scen.mapFell ? `The Survey Map is lost: ${j.s.scen.mapFell} fell into the Chasm with it.` : 'The Survey Map is lost.') : null),
      ends: (j) => (j.n('delivered') ? "The Survey Map stands at the Cartographer's Stone." : null),
      winner: (j) => (j.n('delivered') ? ((j.n('delivered') - 1) as Side) : null),
      // 13058: the winner gains the Map's Coin Value.
      prize: (j, w) => { if (!j.pve && w >= 0 && j.n('delivered') === w + 1) j.pay(w as Side, 8 * j.coin, 'The Survey Map, delivered'); },
      // 13058: otherwise the Coins from Chests and Monster CV.
      total: (j, side) => j.worth(side, 'cv', 'loot'),
      // 13060.
      tie: (j, side) => j.worth(side, 'cv'),
      progress: (j) => [
        { label: 'The Survey Map is delivered', n: (j.pve ? j.took('map') === 0 : j.n('delivered') > 0) ? 1 : 0, of: 1 },
        ...(j.pve ? [{ label: 'Heroes extracted', n: j.out(0).length, of: j.need }] : []),
        ...j.sides().map((side) => ({ label: 'Coin Value', n: j.worth(side), side })),
      ],
    },
    goals: (j, side): Goal[] => {
      const o = j.obj('map'), b = j.bearer('map'), stone = j.obj('stone'), worth = 8 * j.coin;
      return [
        // 13008: at least half the party has to leave by the far edge too, and the ledges are slow, so they set out with the Map and not after it.
        ...(j.pve && b?.side === side ? j.heroes(side).filter((h) => h.at === 'in' && h.id !== b.id).map((h) => ({ k: 'exit' as const, who: h.id, worth: 3 * j.coin })) : []),
        ...(o && !o.gone ? [b?.side === side ? (j.pve ? { k: 'exit' as const, who: b.id, worth } : { k: 'use' as const, obj: stone!.id, who: b.id, worth }) : { k: b ? 'deny' as const : 'carry' as const, obj: o.id, ...(b ? { u: b.id } : {}), worth }] : []),
        ...j.objs('chest').filter((x) => !x.gone).map((x) => ({ k: 'use' as const, obj: x.id, worth: j.coin })),
        ...j.foes(STALKER).filter(on).map((u) => ({ k: 'kill' as const, u: u.id, worth: j.coin })),
      ];
    },
  }],
  ops: {
    /** 13038: a Stalker is placed when a Hero would have LOS to their marker. */
    stalkerLook(g: G, f: Frame) {
      const s = g.s, hunt = !!(f.v.a as { hunt?: number } | undefined)?.hunt, heroes = s.units.filter((u) => u.kind === 'hero' && on(u) && u.hp > 0);
      // 1359, R-327: whoever is carried through its LOS by forced movement would have had it as one who walks the same way.
      const c = f.v.c as Ctx, m = heroes.find((u) => u.id === c.self), air = !!m && m.z > surface(s, m);
      const seers = [...heroes, ...(m ? wayOf(m, c.e).slice(1).map((sq) => ({ ...m, sq, z: air ? Math.max(m.z, levelAt(s, sq, m)) : levelAt(s, sq, m) })) : [])];
      g.drop();
      // "Or when that Stalker attacks": in the Monster Phase, a Stalker that sees a Hero within its Speed and 1" of its marker comes out to attack.
      const attacks = (u: Unit, q: number): boolean => {
        const was = [u.at, u.sq] as const;
        u.at = 'in'; u.sq = q; moved(s); touch(s);
        const yes = heroes.some((h) => distHalf(s.map.w, q, u.sz, h.sq, h.sz) <= u.spd + 2 && !unseen(s, u, h) && hasLos(s, u, h));
        [u.at, u.sq] = was; moved(s); touch(s);
        return yes;
      };
      for (const u of s.units) {
        if (u.key !== STALKER || u.at !== 'reserve' || !u.x?.lurk) continue;
        const marker = s.objs.find((o) => o.key === u.x!.lurk)!, q = marker.sq;
        if (!seers.some((h) => losToSq(s, h, q)) && !(hunt && attacks(u, q))) continue;
        delete u.x.lurk;
        removeObj(g, marker);
        g.emit('note', { k: 'text', text: `A ${u.name} stirs at a wall marker.` });
        // 11037: whoever stands there already stays.
        const l = nearestPlaces(G2(s), occ(s), u.sz, { sq: q, sz: 1 });
        g.push('place', { u: u.id, sq: l[l.length > 1 ? g.rd(l.length, `${u.name}: nearest legal space`) : 0], k: 'place' });
      }
    },
    /** 13052: the Stalker's claws drag them off the side of the Ledge. A side is a square of the Chasm across the Ledge from its length. */
    chasmEdge(g: G, f: Frame) {
      const c = f.v.c as Ctx, s = g.s, u = s.units[c.tgt], w = s.map.w, h = s.map.h;
      const x = u.sq % w, y = (u.sq / w) | 0, ledge = (q: number): boolean => s.map.features[G2(s).feat[q]]?.sem?.includes('ledge') ?? false;
      const along = (dx: number, dy: number): boolean => x + dx >= 0 && x + dx < w && y + dy >= 0 && y + dy < h && ledge(u.sq + dx + dy * w);
      const upright = along(0, 1) || along(0, -1), flat = along(1, 0) || along(-1, 0);
      const open = SIDES_OF.filter(([, dx, dy]) => x + dx >= 0 && x + dx < w && y + dy >= 0 && y + dy < h && inPit(G2(s), u.sq + dx + dy * w, u.sz));
      const side = open.filter(([, dx]) => (upright === flat ? true : upright ? dx !== 0 : dx === 0));
      const l = side.length ? side : open;
      if (!l.length) return g.pop({ names: { d: 0 } });
      return g.pop({ names: { d: l[l.length > 1 ? g.rd(l.length, 'Clinging Claws: off which side', l.map(([d]) => (d === 1 ? 'north' : d === 3 ? 'east' : d === 5 ? 'south' : 'west'))) : 0][0] } });
    },
    /** 13012, 4289, R-342: a Hero who hovers when the Ledge gives way is held by the air until the end of the round. */
    chasmWait(g: G, f: Frame) {
      const s = g.s, u = s.units[(f.v.c as Ctx).self];
      if (!flag(s, 'custom', u.id, { e: { k: 'hover' } })) return g.pop({ names: { waits: 0 } });
      // The Ledge, and not only the square of it: something may move them along it until then.
      const k = cellsOf(s.map.w, u.sq, u.sz).map((q) => s.map.feat[q]).find((i) => s.map.features[i]?.sem?.includes('crumbling-ledge')) ?? -1;
      u.x = { ...u.x, slips: { k, r: s.round } };
      g.emit('note', { u: u.id, k: 'text', text: `The Ledge gives way beneath ${u.name}, who hovers until the end of the round.` });
      g.pop({ names: { waits: 1 } });
    },
    /** Then they fall, unless something has carried them off that Ledge. What let them hover or fly until now is over, so that it does not help them to catch themselves (13054). */
    chasmLate(g: G, f: Frame) {
      const s = g.s;
      if (f.step === 1) take(f);
      f.step = 1;
      for (const u of s.units) {
        if (!u.x?.slips) continue;
        const { slips, ...x } = u.x, at = slips as { k: number; r: number };
        u.x = x;
        if (!on(u) || !cellsOf(s.map.w, u.sq, u.sz).some((q) => s.map.feat[q] === at.k) || u.z > 0 || at.r !== s.round) continue;
        detach(g, u, (r) => lifts(r.r) && r.until?.t === 'roundEnd' && r.until.r <= s.round, 'the round ends');
        return g.push('prog', { c: ctx({ self: u.id, own: -1, it: u.id, ent: `${C2}.chasm-fall` }), ps: [{ p: `${FX}.chasm#act.fall.do`, i: 0 }] });
      }
      g.pop();
    },
    /** 13052: carried things are lost, and the combatant is reduced to 0 HP. */
    chasmGone(g: G, f: Frame) {
      const c = f.v.c as Ctx, s = g.s, u = s.units[c.self];
      if (f.step === 1) { take(f); return g.pop(); }
      // R-225: carried objectives, rewards, and loot. Equipment stays.
      const map = u.carry.some((i) => s.objs[i].key === 'map');
      g.emit('note', { u: u.id, k: 'text', text: `${u.name} falls into the Chasm${u.carry.length ? `, and the ${u.carry.map((i) => s.objs[i].name).join(' and the ')} ${u.carry.length > 1 ? 'are' : 'is'} lost with them` : ''}.` });
      if (map) s.scen.mapFell = u.name;
      // What they found and nobody has banked yet, also where it already counts for the party.
      const found = u.side === 2 ? [] : s.parties[u.side]?.coins.filter((x) => !x.banked && x.by === u.id && x.n > 0) ?? [], lent = u.items.filter((it) => it.loot && it.q > 0 && it.loot.o === undefined);
      if (found.length || lent.length) {
        for (const x of found) x.n = 0;
        for (const it of lent) it.q = 0;
        tallyLoot(s); touch(s);
        g.emit('note', { u: u.id, k: 'text', text: `The treasure that ${u.name} found falls into the Chasm and is lost.` });
      }
      for (const id of [...u.carry]) removeObj(g, s.objs[id]);
      if (!on(u)) return g.pop();
      // D-926: who is Knocked Out already marks a Wound, without an Injuries Roll, and is removed as Defeated.
      if (u.hp <= 0) { g.pop(); if (u.kind === 'hero' && s.rules.wounds) wound(g, u, 1); return; }
      const by = (s.stack.findLast((x) => x.op === 'fall' && x.v.u === u.id)?.v.by ?? -1) as Uid;
      f.step = 1;
      g.push('lose', { u: u.id, n: u.hp + u.thp, by, why: 'Chasm Fall', ent: `${C2}.chasm-fall`, sure: 1 });
    },
    /** 13058: a Hero places the Survey Map adjacent to the Cartographer's Stone. */
    mapPlaced(g: G, f: Frame) {
      const s = g.s, w = s.map.w, u = s.units[(f.v.c as Ctx).self], m = s.objs.find((o) => o.key === 'map')!, t = s.objs.find((o) => o.key === 'stone')!;
      // "Place" is a deed of the bearer: what an enemy effect makes them drop is not placed.
      const placed = s.stack.some((x) => x.op === 'prog' && x.v.c?.self === u.id && (x.v.ps as { p: string }[]).some(({ p }) => p.startsWith(`${FX}.stone#act.deliver`) || p.startsWith('core.bearer#act.place')));
      if (placed && s.opts.mode !== 'pve' && u.kind === 'hero' && u.hp > 0 && !m.gone && m.held < 0 && !s.scen.delivered) {
        const near = (q: number): boolean => Math.abs((q % w) - (t.sq % w)) <= 1 && Math.abs(((q / w) | 0) - ((t.sq / w) | 0)) <= 1;
        // A Hero of more than one square puts it down in the one beside the Stone.
        const q = [m.sq, ...cellsOf(w, u.sq, u.sz)].find(near);
        if (q === undefined) return g.pop();
        if (q !== m.sq) { m.sq = q; moved(s); }
        s.scen.delivered = u.side + 1; touch(s);
      }
      return g.pop();
    },
  },
  fns: {
    /** Is a Stalker still at its marker? */
    lurking: (c: ECtx) => (c.s.units.some((u) => u.key === STALKER && u.at === 'reserve' && u.x?.lurk) ? 1 : 0),
    /** 12980: does this combatant have a Light Source? */
    lamp: (c: ECtx, a: Uid) => (a >= 0 && lightOf(c.s, c.s.units[a]) > 0 ? 1 : 0),
    /** 13028: no enemy whom they see is nearer than this one. */
    nearSeen: (c: ECtx, a: Uid, b: Uid) => {
      const s: State = c.s, u = s.units[a], d = (x: number): number => distHalf(s.map.w, u.sq, u.sz, s.units[x].sq, s.units[x].sz);
      return s.units.some((x) => x.id !== b && on(x) && x.hp > 0 && x.kind !== 'thing' && isEnemy(s, u, x) && !unseen(s, u, x) && hasLos(s, u, x) && d(x.id) < d(b)) ? 0 : 1;
    },
  },
  specs: {
    // 12980.
    [`${H}.ambient-darkness`]: { name: 'Ambient Darkness', mods: [{ q: 'sight', v: 2, type: 'dark', if: "!fn('lamp', self)" }] },
    // 12982.
    [`${H}.harvesting-crystals`]: {
      name: 'Harvesting Crystals',
      acts: [{ id: 'harvest', name: 'Harvest the Crystal Node', cost: { ap: 2 }, interact: true, harmful: false, if: 'self.hero && self.contests', do: [
        { op: 'check', who: 'self', ab: 'INT', pass: [
          { op: 'object', how: 'remove', of: 'obj' },
          { op: 'object', how: 'place', at: 'sq:self', kind: 'cluster', name: 'Crystal Cluster', carry: true, cv: '2 * coin', pass: true, x: { primary: 1 }, as: 'gem' },
          { op: 'object', how: 'take', of: '$gem', to: 'self' },
          { op: 'tally', key: 'crystal' },
        ] },
      ] }],
    },
    // 12984.
    [`${H}.unstable-formations`]: {
      name: 'Unstable Formations',
      on: [{ at: 'tally', who: 'any', if: "kind == 'crystal'", do: [{ op: 'table', die: 6, rows: [[1, 1, [
        { op: 'check', who: 'self + any(self, 1)', ab: 'DEX', as: 'kept' },
        { op: 'grant', to: 'all()', rule: `${FX}.no-reaction`, until: 'adventure' },
        { op: 'damage', to: '$keptFailed', roll: '1d8', type: 'blunt', sep: false, noDodge: true },
        { op: 'revoke', to: 'all()', rule: `${FX}.no-reaction` },
      ]]] }] }],
    },
    [`${FX}.no-reaction`]: { name: 'Cave-in', mods: [{ q: 'noReact' }] },
    // 12958.
    [`${LURKER}.target-priority`]: { mods: [{ q: 'priority', v: 1, if: "tgt.hero && (tgt.bears('cluster') || tgt.busy('harvest'))" }] },
    // 12965.
    [`${LURKER}.crystal-camouflage`]: { name: 'Crystal Camouflage', mods: [{ q: 'defDis', if: "atk.attack && (nearObj(self, 'node', 'adj') || nearTerrain(self, 'crystal', 'adj'))" }] },
    // 12966.
    [`${LURKER}.resonating-hum`]: {
      name: 'Resonating Hum',
      on: [{ at: 'actStart', once: 'recharge', do: [{ op: 'check', who: 'enemies(self, 4)', ab: 'SPI', fail: [
        { op: 'grant', to: 'tgt', until: 'adventure', rule: { name: 'Resonating Hum: damage', mods: [{ q: 'dmgDis', once: 'next' }] } },
        { op: 'grant', to: 'tgt', until: 'adventure', rule: { name: 'Resonating Hum: casting', mods: [{ q: 'castDis', once: 'next' }] } },
      ] }] }],
    },
    // 13026.
    [`${STALKER}.target-priority`]: { mods: [{ q: 'priority', v: 2, if: "tgt.hero && tgt.bears('map')" }, { q: 'priority', v: 1, if: "tgt.hero && tgt.z <= 0 && terrain(tgt, 'ledge')" }] },
    // 13028.
    [`${STALKER}.entangling-spittle`]: { acts: [{ id: 'step', cost: {}, target: [{ t: 'unit', who: 'enemy', range: 6, if: "fn('nearSeen', self, tgt) && !tgt.immobilized" }], do: [{ op: 'cond', to: 'tgt', c: 'immobilized' }] }] },
    // 13031.
    [`${STALKER}.clinging-claws`]: {
      name: 'Clinging Claws',
      on: [{ at: 'attackDamaged', if: "tgt.z <= 0 && terrain(tgt, 'ledge')", do: [{ op: 'custom', fn: 'chasmEdge' }, { op: 'slide', to: 'tgt', d: 1, dir: '$d', if: "n('d') > 0" }] }],
    },
    // 13035 and 13038.
    [`${STALKER}.lurker`]: { name: 'Lurker' },
    [`${STALKER}.tenacious`]: { name: 'Tenacious', mods: [{ q: 'condImmune', v: 'frightened' }] },
    [`${FX}.lurkers`]: {
      name: 'Lurkers in the Chasm',
      on: (['battleStart', 'moveStep', 'moveEnd', 'forcedEnd', 'teleported', 'placed', 'actStart', 'actEnd', 'monsterPhaseStart'] as const).map((at) => ({ at, who: 'any' as const, if: "fn('lurking')", do: [{ op: 'custom' as const, fn: 'stalkerLook', ...(at === 'monsterPhaseStart' ? { a: { hunt: 1 } } : {}) }] })),
    },
    // 13048: and dropped where they fell (the object's own `here`).
    [`${C2}.picking-up-the-survey-map`]: {
      name: 'Picking Up the Survey Map',
      acts: [{ id: 'take', name: 'Pick up the Survey Map', cost: { ap: 1 }, interact: true, harmful: false, if: 'self.hero && self.contests', do: [{ op: 'object', how: 'take', of: 'obj', to: 'self' }] }],
      on: [{ at: 'dropped', who: 'any', if: 'self.hero', do: [{ op: 'custom', fn: 'mapPlaced' }] }],
    },
    // 13016.
    [`${FX}.burden`]: { name: 'Carrying the Survey Map', mods: [{ q: 'speed', v: -1 }] },
    // 13058.
    [`${FX}.stone`]: {
      name: "Cartographer's Stone",
      acts: [{ id: 'deliver', name: 'Place the Survey Map at the Stone', cost: { ap: 1 }, interact: true, harmful: false, if: "self.hero && self.contests && !pve && self.bears('map')", do: [{ op: 'object', how: 'drop', of: 'obj:map' }] }],
    },
    // 13050: the normal Jump rules say all of this.
    [`${C2}.jumping-the-gaps`]: { name: 'Jumping the Gaps' },
    // 13052 and 13054, and the Crumbling ledges of 13012.
    [`${C2}.chasm-fall`]: {
      name: 'Chasm Fall',
      on: [{ at: 'actEnd', who: 'any', if: "self.hero && self.z <= 0 && terrain(self, 'crumbling-ledge')", do: [{ op: 'check', who: 'self', ab: 'DEX', terrain: true, against: 'terrain fall', fail: [
        // 4289: whoever has drunk the Potion of Levitation does not fall before the end of the round.
        { op: 'custom', fn: 'chasmWait' },
        { op: 'if', if: "n('waits') == 0", then: FALL },
      ] }] }, { at: 'roundEnd', do: [{ op: 'custom', fn: 'chasmLate' }] }],
    },
    // The program of the Chasm itself.
    [`${FX}.chasm`]: { name: 'Chasm Fall', acts: [{ id: 'fall', name: 'Chasm Fall', cost: {}, if: '0', do: FALL }] },
  },
  numbers: {
    [C2]: '6.5: farther than 6", on a grid that counts in half inches.',
    [`${C2}.chasm-fall`]: '2: a Ledge is one square wide, so that it holds nobody of Size 2 or more (13014, R-338).',
    [`${STALKER}.target-priority`]: '2 and 1: ranks, the Map first.',
  },
} satisfies ScenarioFile;
