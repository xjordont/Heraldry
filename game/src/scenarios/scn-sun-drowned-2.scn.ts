// Tomb of the Sunken Kings (13949) and The Sandwyrm's Lair (14017). Every number is a line of the manuscript.
import { putAt } from '../engine/battle.ts';
import { take, type G } from '../engine/core.ts';
import type { Ctx } from '../engine/flow.ts';
import { canPlace, cellsOf, distHalf, nearestPlaces } from '../engine/geom.ts';
import { placeAt } from '../engine/place.ts';
import { moved, touch } from '../engine/query.ts';
import { lasting } from '../engine/setup.ts';
import { adj, G2, occBut } from '../engine/space.ts';
import { attach, detach, speed } from '../engine/unit.ts';
import type { Op, Side, Sq, State, Uid, Unit } from '../engine/types.ts';
import { primaryNow } from '../monsters/index.ts';
import type { J } from './judge.ts';
import type { Goal, ScenarioFile } from './types.ts';

const T = 'scn.sun-drowned-3', D = 'scn.sun-drowned-4', FX = 'fx.scn-sun-drowned-2';
const HERALD = 'mon.tomb-herald', WYRM = 'mon.great-sandwyrm', MAW = `${WYRM}.titanic-maw`, DIVE = `${WYRM}.burrow-and-emerge`;
const PLATES = `${T}.ancient-hazards`, TRINKET = `${T}.desert-kings-trinket`, SEALS = `${T}.sarcophagus-seals`, HOARD = `${D}.looting-the-hoard`;
const MARKER = `${FX}.burrow-marker`;

/* ----------------------------------------------------------------- the tomb */

const sarcophagi = (j: J) => j.objs('sarcophagus');
const looted = (j: J): number => sarcophagi(j).filter((o) => o.x?.looted).length;
/** Bundles of loot that came out of a Sarcophagus. */
const bundles = (j: J) => j.objs('loot').filter((o) => o.x?.sarc);
const brought = (j: J): number => bundles(j).filter((o) => o.x?.out && o.owner === 0).length;
/** 13965: at least half of those placed, rounded up. */
const half = (j: J): number => Math.ceil(sarcophagi(j).length / 2);
const byParty = (j: J, side: Side): number => sarcophagi(j).filter((o) => o.x?.looted === side + 1).length;

/* ------------------------------------------------------------- the Sandwyrm */

const wyrm = (s: State): Unit | undefined => s.units.find((u) => u.kind === 'monster' && u.key === WYRM);
/** The square in the middle of a footprint. */
const middle = (s: State, u: Unit): Sq => { const h = u.sz >= 3 ? 1 : 0; return u.sq + h * s.map.w + h; };
const zone = (s: State): Sq[] => s.map.features.filter((f) => f.id === 'sz').flatMap((f) => f.cells);
/** 14053: the Huge footprint centred on the marker if legal, otherwise the nearest legal placement to it, ties by Random Determination. */
function surface(g: G, u: Unit): void {
  const s = g.s, at = u.sq;
  const l = nearestPlaces(G2(s), occBut(s, u.id), 3, { sq: at, sz: 1 }, { u: u.id });
  detach(g, u, (r) => r.r === MARKER, 'surfaces');
  if (u.x) { delete u.x.burrow; delete u.x.struck; }
  u.name = 'Great Sandwyrm';
  u.sz = 3;
  moved(s); touch(s);
  putAt(g, u, l.length ? l[l.length > 1 ? g.rd(l.length, 'Great Sandwyrm emerges') : 0] : at, 'surface');
}
/** The Primary Target, found again from where they are now. */
function seek(g: G, u: Unit): Unit | undefined {
  const s = g.s;
  if (u.mon) u.mon.primary = -1;
  const tied = primaryNow(s, u).tied, t = tied.length > 1 ? tied[g.rd(tied.length, 'Primary Target')] : tied[0];
  if (u.mon && t !== undefined) u.mon.primary = t;
  return t === undefined ? undefined : s.units[t];
}
/** 14053: the marker moves up to the Sandwyrm's Speed toward their Primary Target. */
function creep(g: G, u: Unit, t: Unit): void {
  const s = g.s, w = s.map.w, grid = G2(s), taken = occBut(s, u.id), far = speed(s, u, 'walk');
  const near = (q: Sq): number => distHalf(w, q, 1, t.sq, t.sz), gone = (q: Sq): number => distHalf(w, u.sq, 1, q, 1);
  let best = u.sq;
  for (let q = 0; q < w * s.map.h; q++) if (gone(q) <= far && canPlace(grid, taken, q, 1, u.id) && (near(q) - near(best) || gone(q) - gone(best)) < 0) best = q;
  if (best !== u.sq) putAt(g, u, best, 'burrowed', true);
}

export default {
  batch: 'scn-sun-drowned-2',
  source: '13949-14077',
  scenarios: [{
    id: T,
    rounds: 7,
    rules: [`${FX}.tomb`],
    // 14001: "opposite corner zones".
    deploy: { zones: ['A', 'B'], word: 'corner' },
    // 14011: any battlefield edge.
    exits: (s) => s.map.zones.x,
    // 14005: in corridors, not in Deep Sand, the loser first.
    placing: [{ marks: ['pp1', 'pp2', 'pp3'], first: 'loser', what: 'a Pressure Plate', spot: { on: 'corridor', test: (s, q) => !s.map.features.some((f) => f.id.startsWith('ds') && f.cells.includes(q)) } }],
    // 13971, and 10.6.9 for the Sarcophagi. The one by Group 1 (13998) is placed first, so that a single one stands where that Group waits.
    objects: (a) => {
      const all = ['sa1', 'sa2', 'sa3'].filter((m) => a.has(m)), w = a.s.map.w;
      const d = (x: string, y: Sq): number => distHalf(w, a.mark(x), 1, y, 1), mid = (a.s.map.h >> 1) * w + (w >> 1);
      const byGroup = [...all].sort((x, y) => d(x, a.mark('g1')) - d(y, a.mark('g1')))[0], central = [...all].sort((x, y) => d(x, mid) - d(y, mid));
      const used = [byGroup, ...central.filter((m) => m !== byGroup)].slice(0, a.scaled(all.length));
      a.s.scen.guarded = a.mark(central.find((m) => used.includes(m))!);
      const plates = a.roll('1d3', 'Pressure Plates');
      return [
        ...all.filter((m) => used.includes(m)).map((at) => ({ at, kind: 'sarcophagus', name: 'Royal Sarcophagus', primary: true, rule: SEALS, ...(at === byGroup ? { x: { g1: 1 } } : {}) })),
        { at: 'tc', kind: 'chest', name: 'Treasure Chest', rolls: { mode: 'dis' as const } },
        ...['pp1', 'pp2', 'pp3'].slice(0, plates).map((at) => ({ at, kind: 'trap', name: 'Pressure Plate', rule: PLATES, x: { pass: true } })),
      ];
    },
    // 13994: Awake, guarding the Sarcophagus nearest the battlefield centre.
    groups: (a) => {
      const guard = a.s.scen.guarded as Sq, w = a.s.map.w, th = a.mark('th');
      return [{ name: 'Tomb Herald', awake: true, guard: ['sa1', 'sa2', 'sa3'].find((m) => a.has(m) && a.mark(m) === guard), units: [{ m: HERALD, at: distHalf(w, th, 1, guard, 1) <= 4 ? th : guard, key: 'herald' }] }];
    },
    random: [{ at: 'g1', x: { g1: 1 } }, { at: 'g2' }],
    clock: 'clock.collapse',
    judge: {
      out: 'half',
      done: (j) => brought(j) >= half(j),
      // What has not been opened yet can still be brought out, and so can what still lies on the board or is carried.
      lost: (j) => (sarcophagi(j).filter((o) => !o.x?.looted).length + bundles(j).filter((o) => !o.gone || o.x?.out).length < half(j) ? 'Too little of what lay in the Sarcophagi can still be brought out.' : null),
      // 14013: every Sarcophagus looted, and all surviving Heroes of at least one party out.
      ends: (j) => (looted(j) === sarcophagi(j).length && j.sides().some((side) => j.gone(side) && j.fled(side)) ? 'Every Royal Sarcophagus is looted, and a party has escaped.' : null),
      winner: (j) => { const out = j.sides().filter((side) => j.escaped(side).length > 0); return out.length === 1 ? out[0] : null; },
      // 14013, and 12015 where nobody has escaped.
      total: (j, side) => j.escapedWith(side),
      // 14015.
      met: () => true,
      tie: (j, side) => byParty(j, side),
      progress: (j) => [
        ...(j.pve ? [{ label: 'Sarcophagus loot brought out', n: brought(j), of: half(j) }, { label: 'Heroes extracted', n: j.out(0).length, of: j.need }] : []),
        // 13965: alone, half of them are enough.
        ...j.sides().map((side) => ({ label: 'Sarcophagi looted', n: byParty(j, side), of: j.pve ? half(j) : sarcophagi(j).length, side })),
        ...j.sides().map((side) => ({ label: 'Coin Value', n: j.worth(side), side })),
      ],
    },
    goals: (j, side): Goal[] => {
      const heroes = j.heroes(side).filter((h) => h.at === 'in');
      const done = looted(j) === sarcophagi(j).length || (j.pve && brought(j) >= half(j));
      const laden = heroes.filter((h) => bundles(j).some((o) => o.held === h.id));
      return [
        ...sarcophagi(j).filter((o) => !o.x?.looted).map((o) => ({ k: 'use' as const, obj: o.id, worth: 4 * j.coin })),
        ...bundles(j).filter((o) => !o.gone && o.held < 0).map((o) => ({ k: 'carry' as const, obj: o.id, worth: 4 * j.coin })),
        ...(done || j.round >= 5 ? heroes : laden).map((h) => ({ k: 'exit' as const, who: h.id, worth: 5 * j.coin })),
        ...j.objs('chest').filter((o) => !o.gone).map((o) => ({ k: 'use' as const, obj: o.id, worth: j.coin / 2 })),
      ];
    },
  }, {
    id: D,
    rounds: 8,
    rules: [`${FX}.lair`],
    // 14064: opposite battlefield edges, within 6".
    deploy: { zones: ['A', 'B'], word: 'edge' },
    // 14070: none in competitive play.
    exits: (s) => (s.opts.mode === 'pve' ? s.map.zones.x : null),
    // 14039.
    objects: () => ['c1', 'c2'].map((at) => ({ at, kind: 'chest', name: 'Treasure Chest', rolls: { mode: 'dis' as const } })),
    groups: (a) => [{ name: 'Great Sandwyrm', awake: true, units: [{ m: WYRM, at: zone(a.s)[zone(a.s).length >> 1], key: 'sandwyrm', primary: true }] }],
    random: [{ at: 'g1' }, { at: 'g2' }],
    clock: 'clock.pursuit',
    // 14057: they start off the battlefield, under the sand.
    ready: (a) => { const u = wyrm(a.s)!; u.at = 'burrowed'; u.fromSq = u.sq; moved(a.s); touch(a.s); },
    judge: {
      out: 'half',
      done: (j) => j.n('hoard') === 1,
      lost: () => null,
      ends: (j) => (j.n('hoard') ? 'The Hoard of the Wastes has been looted.' : null),
      // 14074, 14075.
      winner: (j) => (j.n('hoard') ? ((j.n('hoard') - 1) as Side) : null),
      // 14077.
      tie: (j, side) => j.dealt(side, 'sandwyrm'),
      progress: (j) => [
        ...(j.pve ? [{ label: 'The Hoard of the Wastes is looted', n: j.n('hoard') ? 1 : 0, of: 1 }, { label: 'Heroes extracted', n: j.out(0).length, of: j.need }] : []),
        ...j.sides().map((side) => ({ label: 'Damage to the Sandwyrm', n: j.dealt(side, 'sandwyrm'), side })),
        ...j.sides().map((side) => ({ label: 'Coin Value', n: j.worth(side), side })),
      ],
    },
    goals: (j, side): Goal[] => {
      const w = j.foes('sandwyrm')[0], hoard = j.obj('hoard'), heroes = j.heroes(side).filter((h) => h.at === 'in');
      return [
        ...(w && w.at === 'in' && w.hp > 0 ? [{ k: 'kill' as const, u: w.id, worth: 8 * j.coin }] : []),
        ...(hoard && !hoard.gone ? [{ k: 'use' as const, obj: hoard.id, worth: 10 * j.coin }] : []),
        ...(j.pve && j.n('hoard') === 1 ? heroes.map((h) => ({ k: 'exit' as const, who: h.id, worth: 10 * j.coin })) : []),
        ...j.objs('chest').filter((o) => !o.gone).map((o) => ({ k: 'use' as const, obj: o.id, worth: j.coin / 2 })),
      ];
    },
  }],
  ops: {
    /** 13998: an Interact with the Sarcophagus by Group 1 wakes that Group. */
    sd2Disturb(g, f) {
      const c = f.v.c as Ctx, gr = g.s.groups.find((x) => x.x?.g1);
      const o = g.s.objs[c.names?.obj as number];
      return g.pop({ names: { wake: o?.x?.g1 && gr && !gr.awake ? 1 : 0, g1: gr ? [...gr.units] : [] } });
    },
    /** 14009: the Hero has looted this Sarcophagus. */
    sd2Looted(g, f) {
      const c = f.v.c as Ctx, s = g.s, u = s.units[c.self], o = s.objs[c.names?.obj as number];
      (o.x ??= {}).looted = u.side + 1;
      o.name = 'Royal Sarcophagus (looted)';
      touch(s);
      return g.pop({ names: { had: s.objs.length } });
    },
    /** 14011: what the Sarcophagus held is a load of its own. */
    sd2Mark(g, f) {
      const c = f.v.c as Ctx, s = g.s;
      for (const o of s.objs.slice(Number(c.names?.had ?? s.objs.length))) if (o.kind === 'loot') (o.x ??= {}).sarc = 1;
      touch(s);
      return g.pop();
    },
    /** 13971, 14007: the Trinket lies in that load, and goes out with it. */
    sd2Trinket(g, f) {
      const c = f.v.c as Ctx, s = g.s;
      const o = s.objs.slice(Number(c.names?.had ?? s.objs.length)).find((x) => x.kind === 'loot');
      if (o) (o.x ??= {}).trinket = 1;
      g.emit('note', { k: 'text', u: c.self, text: `${s.units[c.self].name} finds a Desert King's Trinket.`, ent: TRINKET });
      touch(s);
      return g.pop();
    },
    /** 14007: whoever brought one out keeps it: +1 Luck Point for whoever carries it into an adventure, or 2 + 4 x APL Coins in Town. */
    sd2Keep(g, f) {
      const s = g.s;
      for (const o of s.objs) if (o.x?.trinket && o.x.out) lasting(s, { side: o.owner as 0 | 1, ent: TRINKET, name: "Desert King's Trinket", kind: 'loot', goods: { n: 2 + 4 * s.apl, luck: 1 } });
      return g.pop();
    },
    /** 14053, the start of each of the Sandwyrm's activations. */
    sd2Surface(g, f) {
      const c = f.v.c as Ctx, s = g.s, u = s.units[c.self], w = s.map.w;
      if (u.at === 'burrowed') {
        const z = new Set(zone(s)), grid = G2(s), taken = occBut(s, u.id);
        const inside = [...z].filter((q) => cellsOf(w, q, 3).every((x) => z.has(x)) && canPlace(grid, taken, q, 3, u.id));
        if (f.step === 0) {
          const winner = Number(s.scen.winner ?? 0), loser = (1 - winner) as Side, chooser = s.parties[loser]?.heroes.find((h) => s.units[h].hp > 0 && s.units[h].at === 'in');
          // 14775: what the other party would choose in solo play is Random Determination.
          if (s.opts.mode !== 'pve' && chooser !== undefined && inside.length !== 1) {
            f.step = 1;
            return g.ask(loser, 'square', chooser as Uid, 'Where does the Great Sandwyrm emerge?', (inside.length ? inside : zone(s)).map((q) => ({ id: String(q), label: `${String.fromCharCode(65 + ((q % w) % 26))}${((q / w) | 0) + 1}`, sq: q })), { ent: DIVE });
          }
        }
        const answer = f.step === 1 ? Number((take(f) as string[])[0]) : NaN;
        // D-983: where nothing fits at the chosen point, the nearest legal placement to it.
        const l = inside.length ? inside : nearestPlaces(grid, taken, 3, { sq: Number.isFinite(answer) ? answer : zone(s)[zone(s).length >> 1], sz: 1 }, { u: u.id });
        const q = inside.length && Number.isFinite(answer) ? answer : l[l.length > 1 ? g.rd(l.length, 'Great Sandwyrm emerges') : 0];
        (u.x ??= {}).first = 1;
        putAt(g, u, q, 'surface');
        seek(g, u);
        return g.pop({ names: { under: 0 } });
      }
      if (!u.x?.burrow) return g.pop({ names: { under: 0 } });
      const hurt = !!u.x.struck, t = seek(g, u);
      if (t) creep(g, u, t);
      const out = hurt || (!!t && adj(s, u, t));
      surface(g, u);
      return g.pop({ names: { under: out ? 0 : 1 } });
    },
    /** 14053: after attacking, on a later activation, they go under the sand again. */
    sd2Dive(g, f) {
      const c = f.v.c as Ctx, s = g.s, u = s.units[c.self], x = (u.x ??= {});
      const go = !x.first && x.attacked === s.round && u.at === 'in' && u.hp > 0 && !u.cond.some((q) => q.c === 'immobilized' || q.c === 'stunned') && !x.burrow;
      delete x.first;
      delete x.attacked;
      return g.pop({ names: { go: go ? 1 : 0 } });
    },
    sd2Sink(g, f) {
      const c = f.v.c as Ctx, s = g.s, u = s.units[c.self], at = middle(s, u);
      u.sz = 1;
      u.sq = at;
      (u.x ??= {}).burrow = 1;
      u.name = 'Great Sandwyrm (Burrow marker)';
      attach(g, u, MARKER, u.id, { t: 'adventure' });
      moved(s); touch(s);
      g.emit('place', { u: u.id, sq: at, z: u.z, how: 'burrowed' });
      return g.pop();
    },
    sd2Mark2(g, f) {
      const c = f.v.c as Ctx, u = g.s.units[c.self];
      (u.x ??= {}).attacked = g.s.round;
      touch(g.s);
      return g.pop();
    },
    sd2Struck(g, f) {
      const c = f.v.c as Ctx, u = g.s.units[c.self];
      if (u.x?.burrow) { u.x.struck = 1; touch(g.s); }
      return g.pop();
    },
    /** 14054: the Injuries Roll of whom the Maw brought down is at -2. */
    sd2Maw(g, f) {
      const c = f.v.c as Ctx, t = g.s.units[c.tgt];
      if (t.kind === 'hero') { const x = (t.x ??= {}); x.injuryMod = Number(x.injuryMod ?? 0) - 2; x.maw = 1; touch(g.s); }
      return g.pop();
    },
    /** 14054: the -2 is for that Injuries Roll alone. If none was made (2226), it does not wait for a later one. */
    sd2Relief(g, f) {
      const c = f.v.c as Ctx, x = g.s.units[c.tgt].x;
      if (x?.maw) {
        if (x.injuryMod !== undefined && (x.injuryMod = Number(x.injuryMod) + 2) === 0) delete x.injuryMod;
        delete x.maw;
        touch(g.s);
      }
      return g.pop();
    },
    /** 14054: if the adventure ends while the Sandwyrm lives, whoever they still hold lies Prone where they are. */
    sd2Cough(g, f) {
      const s = g.s, u = wyrm(s);
      g.pop();
      if (!u || u.hp <= 0) return;
      for (const h of s.units) if (h.at === 'swallowed' && h.by === u.id) g.then('back', { u: h.id, sq: u.sq, sz: u.sz });
    },
    /** 14039: the Hoard lies where they fell. */
    sd2Hoard(g, f) {
      const c = f.v.c as Ctx;
      return g.pop({ names: { fell: placeAt(middle(g.s, g.s.units[c.self])) } });
    },
    sd2Claimed(g, f) {
      const c = f.v.c as Ctx;
      g.s.scen.hoard = g.s.units[c.self].side + 1;
      touch(g.s);
      return g.pop();
    },
  },
  specs: {
    [`${FX}.tomb`]: { name: 'Tomb of the Sunken Kings', on: [{ at: 'battleEnd', once: 'adventure', do: [{ op: 'custom', fn: 'sd2Keep' }] }] },
    [`${FX}.lair`]: {
      name: "The Sandwyrm's Lair",
      on: [
        { at: 'zeroAfter', who: 'any', if: `self.key == '${WYRM}'`, once: 'adventure', do: [{ op: 'custom', fn: 'sd2Hoard' }, { op: 'object', how: 'place', at: '$fell', kind: 'hoard', key: 'hoard', name: 'Hoard of the Wastes', rule: HOARD, x: { pass: 1, primary: 1 } }] },
        { at: 'battleEnd', once: 'adventure', do: [{ op: 'custom', fn: 'sd2Cough' }] },
      ],
    },
    // 14005.
    [PLATES]: {
      name: 'Pressure Plate', tags: ['trap'],
      // R-207 and D-979 (owner): only a Hero's own Move or Shift, flight included; a Push or a teleport does not count.
      on: [{ at: 'enters', who: 'any', within: 1, inside: true, if: "self.hero && !o('spent') && strides()", do: [
        { op: 'object', how: 'set', x: { spent: 1 } },
        { op: 'check', who: 'self', ab: 'DEX', fail: [{ op: 'table', die: 4, rows: [
          [1, 1, [{ op: 'damage', to: 'self', roll: '1d6', type: 'piercing' }]],
          [2, 2, [{ op: 'cond', to: 'self', c: 'blinded' }]],
          [3, 3, [{ op: 'cond', to: 'self', c: 'immobilized' }]],
          [4, 4, [{ op: 'wake', who: 'nearest', at: 'obj' }]],
        ] }] },
        { op: 'object', how: 'remove' },
      ] }],
      acts: [{ id: 'disarm', name: 'Neutralize the Pressure Plate', cost: { ap: 1 }, interact: true, reach: 2, open: true, harmful: false, if: "self.hero && !o('spent')", do: [
        { op: 'check', who: 'self', ab: 'INT', about: 'trap', pass: [{ op: 'object', how: 'remove' }] },
      ] }],
    },
    // 14009.
    [SEALS]: {
      name: 'Royal Sarcophagus',
      acts: [
        ...(['STR', 'INT'] as const).map((ab) => ({ id: ab === 'STR' ? 'force' : 'unseal', name: ab === 'STR' ? 'Force the Sarcophagus open' : 'Unseal the Sarcophagus', cost: { ap: 2 }, interact: true, harmful: false, if: "self.hero && self.contests && !o('open')", needs: [["!o('open')", "It is open already."]], do: [
          { op: 'custom' as const, fn: 'sd2Disturb' },
          { op: 'wake' as const, who: '$g1', if: "n('wake')" },
          { op: 'check' as const, who: 'self', ab, pass: [{ op: 'object' as const, how: 'set' as const, x: { open: 1 } }] },
        ] as Op[] })),
        { id: 'loot', name: 'Loot the Sarcophagus', cost: { ap: 1 }, interact: true, harmful: false, if: "self.hero && self.contests && o('open') && !o('looted')", needs: [["o('open')", "The Sarcophagus has to be opened first."], ["!o('looted')", "It is looted already."]], do: [
          { op: 'custom', fn: 'sd2Disturb' },
          { op: 'wake', who: '$g1', if: "n('wake')" },
          { op: 'custom', fn: 'sd2Looted' },
          { op: 'treasure', to: 'self', n: 1, carried: true },
          { op: 'custom', fn: 'sd2Mark' },
          // 13971.
          { op: 'table', die: 4, rows: [[4, 4, [{ op: 'custom', fn: 'sd2Trinket' }]]] },
        ] },
      ],
    },
    [TRINKET]: { name: "Desert King's Trinket" },
    // 14068: 3 Treasure rolls, then 1d2.
    [HOARD]: {
      name: 'Hoard of the Wastes',
      acts: [{ id: 'loot', name: 'Loot the Hoard', cost: { ap: 2 }, interact: true, harmful: false, if: 'self.hero && self.contests', do: [
        { op: 'custom', fn: 'sd2Claimed' },
        { op: 'treasure', to: 'self', n: 3 },
        { op: 'table', die: 2, rows: [
          [1, 1, [{ op: 'treasure', to: 'self', table: 'potions', n: 1 }]],
          // At Tier 1 the Special Items of Tier 2, at Tier 5 those of Tier 4.
          [2, 2, [{ op: 'treasure', to: 'self', table: 'special-items', tier: 'max(2, min(4, ceil(apl, 2)))', n: 1 }]],
        ] },
        { op: 'object', how: 'remove' },
      ] }],
    },
    [DIVE]: {
      name: 'Burrow and Emerge',
      on: [
        { at: 'actStart', do: [{ op: 'custom', fn: 'sd2Surface' }, { op: 'endAct', who: 'self', if: "n('under')" }] },
        { at: 'attackDone', if: 'self.acting', do: [{ op: 'custom', fn: 'sd2Mark2' }] },
        { at: 'actEnd', do: [
          { op: 'custom', fn: 'sd2Dive' },
          { op: 'if', if: `n('go') && ready('${DIVE}')`, then: [{ op: 'spend', id: DIVE }, { op: 'custom', fn: 'sd2Sink' }] },
        ] },
      ],
    },
    // 14053: the marker is targeted in their place, with Cover, and takes up no space, and nobody is Engaged with it (1475). It neither reacts nor strikes back.
    [MARKER]: {
      name: 'Burrow marker',
      mods: [{ q: 'cover' }, { q: 'noSpace' }, { q: 'noEngage' }, { q: 'noReact' }, { q: 'noReflex' }, { q: 'noForced' }, { q: 'noProne' }],
      on: [{ at: 'damaged', do: [{ op: 'custom', fn: 'sd2Struck' }] }],
    },
    // 14054.
    [`${WYRM}.swallow-whole`]: {
      name: 'Swallow Whole',
      on: [
        { at: 'defeats', if: `atk.ent == '${MAW}'`, do: [{ op: 'custom', fn: 'sd2Maw' }] },
        { at: 'attackDamaged', if: `atk.ent == '${MAW}' && tgt.hero && e('zero')`, do: [{ op: 'custom', fn: 'sd2Relief' }, { op: 'remove', who: 'tgt', how: 'swallowed', rule: { name: 'Swallowed by the Sandwyrm' } }] },
      ],
    },
  },
  numbers: {
    [`${FX}.tomb`]: 'None.', [SEALS]: '1d4 and the 4 are of the Objective Placement (13971).',
    [`${WYRM}.swallow-whole`]: '-2 is printed.',
  },
} satisfies ScenarioFile;
