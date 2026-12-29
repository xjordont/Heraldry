// The Shifting Sands of Time (12616) and The Sealed Archive (12671), with the Libram Warden. Every number is a line of the manuscript.
import { take, type G } from '../engine/core.ts';
import type { Ctx } from '../engine/flow.ts';
import { placeAt } from '../engine/place.ts';
import { moved, touch } from '../engine/query.ts';
import { on } from '../engine/space.ts';
import { terrKeyOf } from '../engine/geom.ts';
import { TAG, type Frame, type Side, type Sq, type State } from '../engine/types.ts';
import type { J } from './judge.ts';
import { credit, edgeCells, edgesOf, reveal } from './objects.ts';
import type { Goal, ScenarioFile } from './types.ts';

const A3 = 'scn.ashlands-3', A4 = 'scn.ashlands-4', LIB = 'mon.libram-warden', FX = 'fx.scn-ashlands-2';
const ZONES = [1, 2, 3, 4];
const cellsOfZone = (s: State, i: number): Sq[] => s.map.features.find((f) => f.id === `uz${i}`)?.cells ?? [];
const middle = (s: State, i: number): Sq => { const w = s.map.w, l = cellsOfZone(s, i), x = Math.round(l.reduce((n, q) => n + (q % w), 0) / l.length), y = Math.round(l.reduce((n, q) => n + ((q / w) | 0), 0) / l.length); return y * w + x; };
const shifted = (s: State): number[] => (s.scen.shifted ?? []) as number[];
/** Looted: opened Chests (12632). */
/** 12747: what was carried out or looted. */
const extracted = (j: J, side: Side): number => j.worth(side, 'objective', 'loot');
const looted = (j: J): number => j.objs('chest').filter((o) => o.gone).length;
/** 12667: a party that escapes beats one that does not. */
const fled = (j: J, side: Side): boolean => j.escaped(side).length > 0;
const caches = (s: State) => s.objs.filter((o) => o.kind === 'cache');
const greater = (j: J) => caches(j.s).find((o) => o.secret === 'Greater');
const lootOn = (s: State, u: number): boolean => s.units[u].carry.some((i) => s.objs[i]?.kind === 'loot');
/** 12737: the Greater Cache is worth more to a party that has read the Codex and extracted it. */
function credited(g: G): void {
  const s = g.s;
  for (const o of caches(s)) {
    if (o.secret !== 'Greater' || !o.x?.out || o.x.bonus || !s.scen[`read${o.owner}`]) continue;
    o.x.bonus = 1;
    credit(g, o.owner as Side, { n: 2 + 4 * s.apl, why: 'Greater Tablet Cache, read in the Codex', kind: 'objective', ent: A4 });
  }
}

export default {
  batch: 'scn-ashlands-2',
  source: '12720-12854',
  scenarios: [{
    id: A3,
    rounds: 8,
    rules: [`${A3}.shifting-terrain-and-hidden-treasure`, `${A3}.temporal-instability`],
    // 12651: opposite corner zones (8" x 8").
    deploy: { zones: ['A', 'B'], word: 'corner' },
    // 12665 and 14822: in competitive play the two edges that do not touch the party's corner, also empty-handed (14822). 12632: any edge in solo and cooperative play.
    exits: (s, u) => {
      if (s.opts.mode === 'pve') return edgeCells(s);
      // Nobody knows them before the corners are chosen.
      if (!s.scen.zone) return null;
      const near = edgesOf(s, s.map.zones[String((s.scen.zone as string[])[u.side])]);
      return edgeCells(s, [...'NESW'].filter((e) => !near.includes(e)).join(''));
    },
    // 12665: looted Coins are carried out.
    carryLoot: true,
    // 12644 to 12649.
    random: [{ at: 'g1' }, { at: 'g2' }, { at: 'g3' }, { round: 2, awake: true }],
    clock: 'clock.collapse',
    judge: {
      out: 'half',
      done: (j) => looted(j) >= 2,
      // 12667: all surviving Heroes of a party have escaped. Round 8 and every Hero defeated are the layer's own.
      ends: (j) => (j.anyFled() ? 'All surviving Heroes of a party have escaped.' : null),
      winner: (j) => { const l = j.sides().filter((x) => fled(j, x)); return l.length === 1 ? l[0] : null; },
      // 12015 where nobody has escaped.
      total: (j, side) => j.escapedWith(side),
      met: () => true,
      tie: (j, side) => j.worth(side, 'cv'),
      // The bonus belongs to "the party that escapes", so nobody has it who won without.
      prize: (j, w) => { if (!j.pve && w >= 0 && fled(j, w as Side)) j.pay(w as Side, 2 * j.coin, 'Victory in the Shifting Sands'); },
      progress: (j) => [
        ...(j.pve ? [{ label: 'Treasure Chests looted', n: looted(j), of: 2 }, { label: 'Heroes extracted', n: j.out(0).length, of: j.need }] : []),
        ...j.sides().map((side) => ({ label: 'Coin Value', n: j.worth(side), side })),
      ],
    },
    goals: (j, side): Goal[] => {
      const done = j.pve && looted(j) >= 2, late = !j.pve && j.round >= 6;
      return [
        ...j.objs('chest').filter((o) => !o.gone).map((o) => ({ k: 'use' as const, obj: o.id, worth: 3 * j.coin })),
        ...j.heroes(side).filter((h) => on(h) && (done || late || (lootOn(j.s, h.id) && j.round >= 5))).map((h) => ({ k: 'exit' as const, who: h.id, worth: (done || late ? 6 : 3) * j.coin })),
      ];
    },
  }, {
    id: A4,
    rounds: 8,
    rules: [`${A4}.dust-hazards`, `${FX}.extraction`],
    // 12727.
    deploy: { zones: ['A', 'B'], word: 'short edge' },
    // 12742: any battlefield edge.
    exits: (s) => edgeCells(s),
    objects: (a) => {
      const faces = a.shuffle(['Lesser', 'Lesser', 'Greater']);
      return [
        // 12695. The lectern stays where it is (12735, 12740).
        { at: 'cod', key: 'codex', kind: 'objective', name: 'Archive Codex', carry: `${A4}.picking-up-the-codex#act.take`, cv: '6 * coin' },
        { at: 'cod', key: 'lectern', kind: 'marker', name: 'Lectern', acts: [`${A4}.reading-the-codex#act.read`] },
        // 12696: the faces are shuffled out of both parties' sight. All three count for Collapse: which one is the Greater is a secret.
        ...['ca1', 'ca2', 'ca3'].map((at, i) => ({ at, kind: 'cache', name: 'Tablet Cache', carry: `${FX}.cache#act.take`, secret: faces[i], known: [], primary: true, x: { pool: 'cache' } })),
        ...['c1', 'c2'].map((at) => ({ at, kind: 'chest', name: 'Treasure Chest', rolls: { mode: 'dis' as const } })),
        ...['dh1', 'dh2', 'dh3'].map((at) => ({ at, kind: 'hazard', name: 'Dust Hazard', x: { pass: true } })),
      ];
    },
    prepare: (a) => { a.s.scen.pools = { cache: ['Lesser', 'Lesser', 'Greater'] }; },
    // 12719.
    groups: () => [{ name: 'Libram Warden', awake: false, guard: 'cod', units: [{ m: LIB, at: 'war', key: 'warden' }] }],
    random: [{ at: 'g1' }, { at: 'g2' }, { at: 'g3' }],
    clock: 'clock.collapse',
    judge: {
      out: 'half',
      done: (j) => { const g = greater(j); return !!g?.x?.out && g.owner === 0; },
      lost: (j) => { const g = greater(j); return g && g.gone && !g.x?.out ? 'The Greater Tablet Cache is lost.' : null; },
      ends: (j) => (j.took('codex') >= 0 ? 'The Archive Codex has left the battlefield.' : null),
      winner: (j) => { const w = j.took('codex'); return w >= 0 ? (w as Side) : null; },
      // 12747: "the most total extracted Coin Value": what was carried out or taken, and Monster CV is the Tiebreaker.
      total: extracted,
      tie: (j, side) => j.worth(side, 'cv'),
      progress: (j) => [
        ...(j.pve ? [{ label: 'The Greater Tablet Cache is extracted', n: greater(j)?.x?.out ? 1 : 0, of: 1 }, { label: 'Heroes extracted', n: j.out(0).length, of: j.need }] : [{ label: 'The Archive Codex is extracted', n: j.took('codex') >= 0 ? 1 : 0, of: 1 }]),
        ...(j.pve ? [] : j.sides().map((side) => ({ label: 'Extracted Coin Value', n: extracted(j, side), side }))),
        ...j.sides().map((side) => ({ label: 'Coin Value', n: j.worth(side), side })),
      ],
    },
    goals: (j, side): Goal[] => {
      const done = j.pve && !!greater(j)?.x?.out, codex = j.obj('codex');
      const carried = (key: string, worth: number): Goal[] => {
        const o = j.obj(key), b = j.bearer(key);
        if (!o || o.gone) return [];
        return b?.side === side ? [{ k: 'exit', who: b.id, worth }] : [{ k: b ? 'deny' : 'carry', obj: o.id, ...(b ? { u: b.id } : {}), worth }];
      };
      const warden = j.foes('warden')[0];
      return [
        ...(done ? j.heroes(side).filter(on).map((h) => ({ k: 'exit' as const, who: h.id, worth: 6 * j.coin }))
          : [...(j.pve || !codex ? [] : carried('codex', 6 * j.coin)), ...['ca1', 'ca2', 'ca3'].flatMap((k) => carried(k, 2 * j.coin))]),
        ...j.objs('chest').filter((o) => !o.gone).map((o) => ({ k: 'use' as const, obj: o.id, worth: j.coin })),
        ...(warden && !j.slain('warden') && j.s.groups[warden.group - 1].awake ? [{ k: 'kill' as const, u: warden.id, worth: 2 * j.coin }] : []),
      ];
    },
  }],
  ops: {
    /** 12655: the party that lost the Roll-off chooses a zone, and the die says what becomes of it. names: r (1, 3, or 5), mid. */
    a3shift(g: G, f: Frame) {
      const s = g.s, open = ZONES.filter((i) => !shifted(s).includes(i) && cellsOfZone(s, i).length), loser = (1 - Number(s.scen.winner ?? 0)) as Side;
      if (!open.length) return g.pop({ names: { r: 0 } });
      const opts = open.map((i) => ({ id: `z${i}`, label: `Unstable Ground zone ${i}`, sq: middle(s, i) }));
      if (f.step === 0) {
        f.step = 1;
        const lead = s.units.find((u) => u.kind === 'hero' && u.side === loser);
        if (s.opts.mode !== 'pve' && s.parties[loser] && lead) return g.ask(loser, 'pick', lead.id, 'Which Unstable Ground zone shifts?', opts, { ent: `${A3}.shifting-terrain-and-hidden-treasure` });
        f.v.$ = [opts[g.rd(opts.length, 'Shifting Sands: which zone', opts.map((x) => x.label))].id];
        return;
      }
      const i = Number(String((take(f) as string[])[0]).slice(1)), chests = Number(s.scen.chests ?? 0);
      s.scen.shifted = [...shifted(s), i];
      const sure = (s.round === 4 && chests < 1) || (s.round === 5 && chests < 2);
      const n = sure ? 6 : g.roll(6, `Shifting Sands: zone ${i}`);
      const r = n <= 2 ? 1 : n <= 4 ? 3 : 5;
      if (r === 1) {
        s.patches.push({ id: g.id(), cells: cellsOfZone(s, i), name: 'Shifted sand', addTags: TAG.difficult });
        s.terrKey = terrKeyOf(s); moved(s);
      }
      if (r === 5) s.scen.chests = chests + 1;
      touch(s);
      g.emit('note', { k: 'text', text: `Unstable Ground zone ${i}: ${r === 1 ? 'the ground becomes Difficult Terrain' : r === 3 ? 'a minor hazard is marked' : 'a Treasure Chest appears'}.`, ent: `${A3}.shifting-terrain-and-hidden-treasure` });
      return g.pop({ names: { r, mid: placeAt(middle(s, i)) } });
    },
    /** 12663: the choosing party decides which of the two effects. names: eff (1: AP, 2: Slide), d (inches). Without a choosing party it is a roll (14775). */
    a3time(g: G, f: Frame) {
      const s = g.s, c = f.v.c as Ctx, me = c.self >= 0 ? s.units[c.self] : null;
      const opts = [{ id: '1', label: `${s.units[c.tgt].name} loses 1 AP at the start of their next activation` }, { id: '2', label: `Slide ${s.units[c.tgt].name} 1d3"` }];
      if (f.step === 0) {
        f.step = 1;
        if (me) return g.ask(me.side as Side, 'pick', me.id, 'Temporal Instability', opts, { ent: `${A3}.temporal-instability` });
        f.v.$ = [opts[g.rd(2, 'Temporal Instability: which effect', opts.map((x) => x.label))].id];
        return;
      }
      const eff = Number((take(f) as string[])[0]);
      return g.pop({ names: { eff, d: eff === 2 ? g.roll(3, 'Temporal Instability: inches of the Slide') : 0 } });
    },
    /** 12737: the reading Hero's party learns the three faces. */
    a4look(g: G, f: Frame) {
      const s = g.s, u = s.units[(f.v.c as Ctx).self], side = u.side as Side;
      s.scen[`read${side}`] = 1;
      for (const o of caches(s)) reveal(g, o, side);
      g.emit('note', { u: u.id, k: 'text', text: `${u.name} reads the Archive Codex.`, ent: `${A4}.reading-the-codex` });
      // 12737 names no order: a Greater Cache that the party had already carried out counts as well.
      credited(g);
      return g.pop();
    },
    /** 12696: a Cache's value is revealed when it is picked up. */
    a4found(g: G, f: Frame) {
      const s = g.s, o = s.objs[(f.v.c as Ctx).names?.obj as number];
      if (o && o.held >= 0 && o.kind === 'cache') {
        reveal(g, o);
        o.cv = (o.secret === 'Greater' ? 2 : 1) * (2 + 4 * s.apl);
        o.name = `${String(o.secret)} Tablet Cache`;
        // Once the Greater Cache is picked up for the first time, everybody knows which one it is, and only that one still counts for Collapse.
        if (o.secret === 'Greater') for (const y of caches(s)) if (y.id !== o.id && y.x) y.x.primary = false;
        touch(s);
      }
      return g.pop();
    },
    /** 12737: the Greater Cache is worth more if the reading party extracts it. */
    a4bonus(g: G) { credited(g); return g.pop(); },
  },
  fns: {
    /** The Codex lies where the lectern stands, and not where a bearer has dropped it. */
    a4lies: (c) => { const at = (k: string) => c.s.objs.find((o) => o.key === k), b = at('codex'); return b && !b.gone && b.held < 0 && b.sq === at('lectern')?.sq ? 1 : 0; },
    a4read: (c, u: number) => (u >= 0 && c.s.scen[`read${c.s.units[u].side}`] ? 1 : 0),
  },
  specs: {
    [`${A3}.shifting-terrain-and-hidden-treasure`]: {
      name: 'Shifting Terrain and Hidden Treasure',
      on: [{ at: 'roundStart', if: 'round >= 2 && round <= 5', do: [
        { op: 'custom', fn: 'a3shift' },
        { op: 'zone', if: "n('r') == 3", at: '$mid', shape: { rect: [3, 3] }, name: 'Minor hazard', hazard: 'trap', until: 'adventure', rule: `${FX}.sand` },
        { op: 'object', how: 'place', if: "n('r') == 5", at: '$mid', kind: 'chest', name: 'Treasure Chest', rule: 'core.chest', x: { n: 1, primary: 1 } },
      ] }],
    },
    [`${FX}.sand`]: {
      name: 'Minor hazard',
      tags: ['trap'],
      // R-327: whoever is in the air passes above.
      on: (['enters', 'moveEnd', 'fell'] as const).map((at) => ({ at, who: 'any' as const, if: `self.hero && fn('treads', self, '${at}')`, do: [{ op: 'damage' as const, to: 'self', roll: '1d4', type: 'piercing' as const, noDodge: true }, { op: 'endZone' as const }] })),
    },
    [`${A3}.temporal-instability`]: {
      name: 'Temporal Instability',
      on: [{ at: 'roundEnd', do: [{ op: 'secret', title: 'Temporal Instability', do: [{ op: 'check', who: 'tgt', ab: 'SPI', terrain: false, fail: [
        { op: 'custom', fn: 'a3time' },
        { op: 'grant', to: 'tgt', if: "n('eff') == 1", until: 'adventure', rule: { name: 'Temporal Instability', on: [{ at: 'actStart', once: 'next', do: [{ op: 'ap', to: 'self', n: -1 }] }] } },
        { op: 'slide', to: 'tgt', d: "n('d')", if: "n('eff') == 2 && self >= 0" },
        { op: 'slide', to: 'tgt', d: "n('d')", dir: 'random', if: "n('eff') == 2 && self < 0" },
      ] }] }] }],
    },
    [`${A4}.dust-hazards`]: {
      name: 'Dust Hazards',
      on: [{ at: 'battleStart', do: [1, 2, 3].map((i) => ({ op: 'zone' as const, at: `mark:dh${i}`, shape: { rect: [3, 3] }, name: 'Dust Hazard', hazard: 'trap' as const, until: 'adventure' as const, rule: `${FX}.dust${i}` })) }],
    },
    ...Object.fromEntries([1, 2, 3].map((i) => [`${FX}.dust${i}`, {
      name: 'Dust Hazard',
      tags: ['trap'],
      // D-906: only the combatant's own Move or Shift.
      on: [{ at: 'enters' as const, who: 'any' as const, inside: true, if: "strides()", do: [
        { op: 'object' as const, how: 'remove' as const, of: `obj:dh${i}` },
        { op: 'endZone' as const },
        { op: 'check' as const, who: 'self', ab: 'DEX' as const, fail: [{ op: 'damage' as const, to: 'tgt', roll: '1d4', type: 'piercing' as const, noDodge: true }, { op: 'cond' as const, to: 'tgt', c: 'blinded' as const }] },
      ] }],
    }])),
    [`${A4}.hidden-information`]: { name: 'Hidden Information' },
    [`${A4}.reading-the-codex`]: {
      name: 'Reading the Codex',
      acts: [{
        id: 'read', name: 'Read the Codex', cost: { ap: 2 }, harmful: false, interact: true,
        // The Codex has to lie on its lectern, and a party that has read it learns nothing more. 12738: after a failure, not again in this activation.
        limit: 'act',
        if: "self.contests && !fn('a4read', self) && fn('a4lies')", needs: [["fn('a4lies')", "The Codex no longer lies on the lectern."], ["!fn('a4read', self)", "This Hero knows already what the Codex says."]],
        do: [{ op: 'check', who: 'self', ab: 'INT', about: 'inscription', pass: [{ op: 'custom', fn: 'a4look' }] }],
      }],
    },
    [`${A4}.picking-up-the-codex`]: {
      name: 'Picking Up the Codex',
      acts: [{ id: 'take', name: 'Take the Codex', cost: { ap: 1 }, harmful: false, interact: true, if: "fn('mayTake')", do: [{ op: 'custom', fn: 'pickUp' }] }],
    },
    [`${FX}.cache`]: {
      name: 'Tablet Cache',
      acts: [{ id: 'take', name: 'Pick up the Tablet Cache', cost: { ap: 1 }, harmful: false, if: "fn('mayTake')", do: [{ op: 'custom', fn: 'pickUp' }, { op: 'custom', fn: 'a4found' }] }],
    },
    [`${FX}.extraction`]: { name: 'What the Codex Told', on: [{ at: 'extracted', who: 'any', do: [{ op: 'custom', fn: 'a4bonus' }] }] },
    [`${LIB}.target-priority`]: { mods: [{ q: 'priority', v: 1, if: "tgt.bears('codex')" }] },
    [`${LIB}.whispering-hex`]: {
      name: 'Whispering Hex',
      on: [{ at: 'attackDamaged', if: `atk.ent == '${LIB}.crushing-tome'`, do: [{ op: 'check', who: 'tgt', ab: 'INT', against: 'stunned', fail: [{ op: 'cond', to: 'tgt', c: 'stunned' }] }] }],
    },
  },
  numbers: {
    [`${A3}.shifting-terrain-and-hidden-treasure`]: 'The rounds 2 to 5, and the three results of the d6 as 1, 3, and 5.',
    [`${LIB}.target-priority`]: 'A rank.',
    [`${A3}.temporal-instability`]: 'The two effects as 1 and 2.',
    [`${A4}.dust-hazards`]: 'The three Dust Hazards of the map, and the 3 x 3 squares within 1" of a marker, diagonal ones too (2.6).',
  },
} satisfies ScenarioFile;
