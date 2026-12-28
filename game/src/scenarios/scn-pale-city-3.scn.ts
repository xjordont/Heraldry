// The Ice Wyrm's Hoard (13663) and The Icebound Court (13739), with their Monsters. Every number is a line of the manuscript.
import gelid from '../../data/effects/monsters-9.custom.ts';
import { take, type G } from '../engine/core.ts';
import type { ECtx } from '../engine/expr.ts';
import type { Ctx } from '../engine/flow.ts';
import { distHalf } from '../engine/geom.ts';
import { named, touch } from '../engine/query.ts';
import { knownTo, on } from '../engine/space.ts';
import { TAG, type Side, type Sq, type State, type Uid, type Unit } from '../engine/types.ts';
import type { J } from './judge.ts';
import { addObj, removeObj } from './objects.ts';
import { rollTable, tierOf } from './treasure.ts';
import type { Goal, ScenarioFile } from './types.ts';

const C5 = 'scn.pale-city-5', C6 = 'scn.pale-city-6', FX = 'fx.scn-pale-city-3';
const WYRM = 'mon.ice-wyrm', MAG = 'mon.frost-bailiff-magistrate', MEPHIT = 'mon.ice-mephit';
const PILE = 'Central Hoard Pile';
const RELICS = [['shard', 'Heartfrost Shard'], ['staff', 'Staff of Winter']] as const;

const heroesIn = (s: State, side: Side): Unit[] => (s.parties[side]?.heroes ?? []).map((h) => s.units[h]).filter(on);

/* ------------------------------------------------------- the Wyrm's lair */

/** 13724: every 3" x 3" square of ground that is not slippery, by its north-west square. */
/** Judged on the ground that the party knows, or else the answer would tell what they do not. */
function freezable(s: State, side: 0 | 1): Sq[][] {
  const g = knownTo(s, side), w = s.map.w, out: Sq[][] = [];
  for (let y = 0; y + 3 <= s.map.h; y++) for (let x = 0; x + 3 <= w; x++) {
    const cells = [0, 1, 2].flatMap((dy) => [0, 1, 2].map((dx) => (y + dy) * w + x + dx));
    if (cells.every((q) => g.type[q] <= 1 && !(g.tags[q] & TAG.slippery))) out.push(cells);
  }
  return out;
}
const holdsHero = (s: State, cells: Sq[]): boolean => s.units.some((u) => u.kind === 'hero' && on(u) && cells.some((q) => distHalf(s.map.w, q, 1, u.sq, u.sz) === 0));

const hoardPile = (j: J) => j.objs('loot').find((o) => o.name === PILE);
const hoardOut = (j: J): Side | -1 => { const o = hoardPile(j); return o?.x?.out ? (o.owner as Side) : -1; };
const looter = (j: J): Side | null => (j.n('looted') ? ((j.n('looted') - 1) as Side) : null);
const hurtWyrm = (j: J, side: Side): number => j.dealt(side, WYRM);

/* ------------------------------------------------------- the relics */

const relicOf = (j: J, side: Side): 'shard' | 'staff' => (j.role(side) === 'Bounty Hunters' ? 'staff' : 'shard');
/** 13808: the parties that have escaped with the item that is theirs. */
const delivered = (j: J): Side[] => j.sides().filter((x) => j.took(relicOf(j, x)) === x);
const carriesRelic = (s: State, u: Unit): boolean => u.carry.some((i) => RELICS.some(([k]) => s.objs[i]?.key === k));

export default {
  batch: 'scn-pale-city-3',
  source: '13663-13813',
  scenarios: [{
    id: C5,
    rounds: 8,
    rules: [`${C5}.wyrms-lair-effects`],
    // 13717.
    deploy: { zones: ['A', 'B'], word: 'edge' },
    // 13728: none in competitive play.
    exits: (s) => (s.opts.mode === 'pve' ? s.map.zones.x : null),
    // 13685.
    objects: () => [
      { at: 'hd', key: 'hoard', kind: 'hoard', name: PILE, primary: true, acts: [`${C5}.looting-the-hoard#act.loot`] },
      ...['c1', 'c2'].map((at) => ({ at, kind: 'chest', name: 'Treasure Chest', rolls: { mode: 'dis' as const } })),
    ],
    groups: () => [{ name: 'Ice Wyrm', awake: true, units: [{ m: WYRM, at: 'wyr', key: 'wyrm', primary: true }] }],
    random: [{ at: 'g1' }, { at: 'g2' }],
    clock: 'clock.pursuit',
    judge: {
      out: 'half',
      done: (j) => j.slain(WYRM) && hoardOut(j) === 0,
      ends: (j) => (j.slain(WYRM) && looter(j) !== null ? 'The Ice Wyrm is defeated and its Hoard is looted.' : null),
      winner: (j) => looter(j),
      // 13733: only when nobody looted it. Equal damage is nobody's.
      pay: (j) => {
        if (j.pve || looter(j) !== null || !j.slain(WYRM)) return;
        const d = hurtWyrm(j, 0) - hurtWyrm(j, 1);
        if (d) j.pay(d > 0 ? 0 : 1, 3 * j.coin, 'Most damage to the Ice Wyrm');
      },
      tie: (j, side) => j.worth(side, 'cv'),
      progress: (j) => [
        { label: 'The Ice Wyrm is defeated', n: j.slain(WYRM) ? 1 : 0, of: 1 },
        ...(j.pve
          ? [{ label: 'The Hoard is extracted', n: hoardOut(j) === 0 ? 1 : 0, of: 1 }, { label: 'Heroes extracted', n: j.out(0).length, of: j.need }]
          : j.sides().map((side) => ({ label: 'Damage to the Ice Wyrm', n: hurtWyrm(j, side), side }))),
        ...j.sides().map((side) => ({ label: 'Coin Value', n: j.worth(side), side })),
      ],
    },
    goals: (j, side): Goal[] => {
      const wyrm = j.foes(WYRM)[0], hoard = j.obj('hoard'), pile = hoardPile(j), worth = 5 * j.coin;
      const bearer = pile && !pile.gone && pile.held >= 0 ? j.s.units[pile.held] : null;
      return [
        ...(wyrm && !j.slain(WYRM) ? [{ k: 'kill' as const, u: wyrm.id, worth }] : []),
        ...(j.slain(WYRM) && hoard && !hoard.gone ? [{ k: 'use' as const, obj: hoard.id, worth }] : []),
        ...(pile && !pile.gone ? [bearer?.side === side ? { k: 'exit' as const, who: bearer.id, worth } : { k: bearer ? 'deny' as const : 'carry' as const, obj: pile.id, ...(bearer ? { u: bearer.id } : {}), worth }] : []),
        ...j.objs('chest').filter((o) => !o.gone).map((o) => ({ k: 'use' as const, obj: o.id, worth: j.coin / 2 })),
      ];
    },
  }, {
    id: C6,
    rounds: 8,
    rules: [`${C6}.frigid-sanctum`, `${FX}.relics`],
    // 13743: 1d2. 13760: in solo and cooperative play either item will do.
    roles: { how: 'd2', names: ['Shard Seekers', 'Bounty Hunters'], pve: 'Shard Seekers' },
    // 13791.
    deploy: { zones: ['A', 'B'], word: 'short edge' },
    // 13805, X1: in competitive play the way of a Hero with one of the items is open to everybody.
    exits: (s) => s.map.zones.x /* 11023, X1: whoever leaves by the way of the carriers may do so empty-handed */,
    // 13766.
    objects: () => ['c1', 'c2'].map((at) => ({ at, kind: 'chest', name: 'Treasure Chest', rolls: { mode: 'dis' as const } })),
    // 13785: 1 + (APL/3, rounded down) Bodyguards, maximum 4.
    groups: (a) => [{
      name: 'Frost Bailiff Magistrate', awake: true,
      units: [
        { m: MAG, at: 'mag', key: 'magistrate', primary: true },
        ...Array.from({ length: Math.min(4, 1 + Math.floor(a.apl / 3)) }, () => ({ m: MEPHIT, at: 'mag', name: 'Ice Mephit Bodyguard' })),
      ],
    }],
    // The summoned Mephits are a Group of their own (10.6.4).
    reserve: 1,
    random: [{ at: 'g1' }],
    clock: 'clock.pursuit',
    judge: {
      out: 'half',
      done: (j) => j.slain(MAG) && RELICS.some(([k]) => j.took(k) === 0),
      lost: (j) => (j.slain(MAG) && RELICS.every(([k]) => j.obj(k) && j.lostObj(k)) ? "Both of the Magistrate's items are lost." : null),
      // 13807: at the end of a round.
      ends: (j) => (j.roundOver && j.slain(MAG) && delivered(j).length ? 'The Magistrate is defeated and an item has been carried off.' : null),
      winner: (j) => { const l = delivered(j); return l.length === 1 ? l[0] : null; },
      // 13809: the item's own Coin Value came with its extraction.
      prize: (j, w) => { const l = delivered(j); if (!j.pve && l.length === 1 && l[0] === w) j.pay(l[0], 2 * j.coin, 'Escaped with their item'); },
      met: (j, side) => j.slain(MAG) && delivered(j).includes(side),
      tie: (j, side) => j.worth(side, 'cv'),
      progress: (j) => [
        { label: 'The Magistrate is defeated', n: j.slain(MAG) ? 1 : 0, of: 1 },
        ...(j.pve
          ? [{ label: 'An item is extracted', n: RELICS.some(([k]) => j.took(k) === 0) ? 1 : 0, of: 1 }, { label: 'Heroes extracted', n: j.out(0).length, of: j.need }]
          : j.sides().map((side) => ({ label: `${j.role(side)}: item extracted`, n: j.took(relicOf(j, side)) === side ? 1 : 0, of: 1, side }))),
        ...j.sides().map((side) => ({ label: 'Coin Value', n: j.worth(side), side })),
      ],
    },
    goals: (j, side): Goal[] => {
      const mag = j.foes(MAG)[0];
      return [
        ...(mag && !j.slain(MAG) ? [{ k: 'kill' as const, u: mag.id, worth: 5 * j.coin }] : []),
        ...RELICS.flatMap(([key]): Goal[] => {
          const o = j.obj(key), b = j.bearer(key);
          if (!o || o.gone) return [];
          const worth = (j.pve || relicOf(j, side) === key ? 7 : 5) * j.coin;
          return [b?.side === side ? { k: 'exit', who: b.id, worth } : { k: b ? 'deny' : 'carry', obj: o.id, ...(b ? { u: b.id } : {}), worth }];
        }),
        ...j.objs('chest').filter((o) => !o.gone).map((o) => ({ k: 'use' as const, obj: o.id, worth: j.coin / 2 })),
      ];
    },
  }],
  ops: {
    /** 13721: which effect, and whom or where. names: hit, iceCells. */
    pc5Lair(g: G, f) {
      const s = g.s, pve = s.opts.mode === 'pve';
      // 13721: the parties alternate, the loser of the Setup Roll-off first.
      const winner = Number(s.scen.winner ?? 0) as Side, chooser = (s.round % 2 ? 1 - winner : winner) as Side, squares = freezable(s, pve ? 0 : chooser as 0 | 1);
      const icicles = (): { names: { hit: Uid[] } } => ({ names: { hit: f.v.hit as Uid[] } });
      const ice = (cells: Sq[]) => g.pop({ names: { iceCells: cells } });
      const pickHeroes = (): Uid[] => heroesIn(s, (1 - chooser) as Side).map((u) => u.id).filter((id) => !(f.v.hit as Uid[]).includes(id));
      for (;;) {
        switch (f.step) {
          case 0: {
            if (pve) { f.v.kind = g.roll(6, "Wyrm's Lair") <= 3 ? 'icicles' : 'freeze'; f.step = 2; continue; }
            f.step = 1;
            return g.ask(chooser, 'pick', -1, "Wyrm's Lair: which effect?", [{ id: 'icicles', label: 'Falling Icicles', data: { does: '1d3 enemy Heroes of your choice suffer 1d4 piercing damage each.' } }, ...(squares.length ? [{ id: 'freeze', label: 'Flash Freeze', data: { does: 'One 3" x 3" area of your choice becomes Slippery Terrain until the end of the next round. Whoever moves through it makes a DEX Check, and falls Prone on a failure.' } }] : [])], { ent: `${C5}.wyrms-lair-effects` });
          }
          case 1: f.v.kind = (take(f) as string[])[0]; f.step = 2; continue;
          case 2: {
            if (f.v.kind === 'freeze') {
              const l = pve ? squares.filter((c) => holdsHero(s, c)) : squares;
              if (!l.length) return g.pop();
              if (pve) return ice(l[g.rd(l.length, 'Flash Freeze')]);
              f.step = 4;
              return g.ask(chooser, 'square', -1, 'Flash Freeze: the centre of which 3" x 3" area?', l.map((c) => ({ id: String(c[4]), label: `Column ${(c[4] % s.map.w) + 1}, row ${Math.floor(c[4] / s.map.w) + 1}`, sq: c[4] })), { ent: `${C5}.wyrms-lair-effects` });
            }
            f.v.n = g.roll(3, 'Falling Icicles');
            f.v.hit = [];
            f.step = 3;
            continue;
          }
          case 3: {
            const hit = f.v.hit as Uid[];
            if (f.v.asked) { hit.push(Number((take(f) as string[])[0])); delete f.v.asked; }
            const l = pve ? heroesIn(s, 0).map((u) => u.id).filter((id) => !hit.includes(id)) : pickHeroes();
            if (hit.length >= Number(f.v.n) || !l.length) return g.pop(icicles());
            if (pve) { hit.push(l[g.rd(l.length, 'Falling Icicles', l.map((id) => s.units[id].name))]); continue; }
            if (l.length <= Number(f.v.n) - hit.length) { hit.push(...l); continue; }
            f.v.asked = 1;
            return g.ask(chooser, 'pick', -1, 'Falling Icicles: which enemy Hero?', l.map((id) => ({ id: String(id), label: s.units[id].name })), { ent: `${C5}.wyrms-lair-effects` });
          }
          default: {
            const q = Number((take(f) as string[])[0]);
            return ice(squares.find((c) => c[4] === q)!);
          }
        }
      }
    },
    /** 13726: three Treasure rolls and a Potion of the Tier below. In solo and cooperative play it is carried, and in competitive play it is the party's at once. */
    pc5Loot(g: G, f) {
      const s = g.s, c = f.v.c as Ctx, u = s.units[c.self];
      if (f.step === 0) {
        const hoard = s.objs.find((o) => o.key === 'hoard' && !o.gone);
        if (!hoard) return g.pop();
        const potion = rollTable(g, `tier-${Math.max(1, tierOf(s.apl) - 1)}-potions`);
        removeObj(g, hoard, 'opened');
        s.scen.looted = u.side + 1;
        f.step = 1;
        return g.push('treasure', { u: u.id, n: 3, mode: 'normal', items: [potion], why: PILE, ent: `${C5}.looting-the-hoard` });
      }
      take(f);
      for (const o of s.objs) if (o.kind === 'loot' && o.name === PILE && !o.gone) (o.x ??= {}).primary = 1;
      touch(s);
      return g.pop();
    },
    pc6Wall: gelid.ops.gelidWall,
    /** 13781: the wall is made once. */
    pc6Walled(g: G, f) {
      const s = g.s, u = s.units[(f.v.c as Ctx).self];
      (u.x ??= {}).walled = 1;
      touch(s);
      return g.pop();
    },
    /** 13801: everybody within 1" of any square of the wall. names: near. */
    pc6Near(g: G, f) {
      const s = g.s, c = f.v.c as Ctx, o = s.objs[Number(c.names?.obj ?? c.e?.obj)];
      const cells = o?.cells ?? (o ? [o.sq] : []);
      return g.pop({ names: { near: s.units.filter((u) => on(u) && u.kind !== 'thing' && cells.some((q) => distHalf(s.map.w, q, 1, u.sq, u.sz) <= 3)).map((u) => u.id) } });
    },
    /** 13766: "Both items drop in the Frost Bailiff Magistrate's space". */
    pc6Drop(g: G, f) {
      const s = g.s, u = s.units[(f.v.c as Ctx).self];
      for (const [key, name] of RELICS) if (!s.objs.some((o) => o.key === key)) addObj(g, { at: u.sq, key, kind: 'relic', name, carry: `${C6}.claiming-the-magistrates-items#act.take`, cv: '5 * coin', primary: true, x: { pass: true } });
      return g.pop();
    },
  },
  fns: {
    pc5Slain: (c: ECtx) => (c.s.units.some((u) => u.key === WYRM && u.at === 'dead') ? 1 : 0),
    pc6Warded: (c: ECtx, u: Uid) => (u >= 0 && (named(c.s, 'immune', u, 'ice') || named(c.s, 'resist', u, 'ice')) ? 1 : 0),
  },
  numbers: { [`${MAG}.summon-ice-mephit`]: '99 inches is any distance: "on the battlefield"' },
  specs: {
    // 13721.
    [`${C5}.wyrms-lair-effects`]: {
      name: "Wyrm's Lair Effects",
      on: [{ at: 'roundEnd', do: [
        { op: 'custom', fn: 'pc5Lair' },
        { op: 'damage', to: '$hit', if: "n('hit') > 0", roll: '1d4', type: 'piercing' },
        { op: 'zone', if: "n('iceCells') > 0", at: '$ice', name: 'Flash Freeze', until: 'nextRoundEnd', terrain: { tags: ['slippery'], cause: 'ice' } },
      ] }],
    },
    // 13726.
    [`${C5}.looting-the-hoard`]: {
      name: 'Looting the Hoard',
      acts: [{ id: 'loot', name: 'Loot the Hoard', cost: { ap: 3 }, interact: true, harmful: false, if: "self.hero && self.contests && fn('pc5Slain')", needs: [["fn('pc5Slain')", "The Ice Wyrm has to be defeated first."]], do: [{ op: 'custom', fn: 'pc5Loot' }] }],
    },
    // 13797.
    [`${C6}.ice-mephits`]: { name: 'Ice Mephits' },
    // 13799.
    [`${C6}.frigid-sanctum`]: {
      name: 'Frigid Sanctum',
      on: [{ at: 'roundEnd', do: [{ op: 'damage', to: 'all()', if: "!tgt.thing && !tgt.engaged && !fn('pc6Warded', tgt)", roll: '1', type: 'ice' }] }],
    },
    // 13801: the rule of every Wall of Ice that the Magistrate makes. The damage is piercing, so AV counts.
    [`${C6}.shattering-ice-walls`]: {
      name: 'Shattering Ice Walls',
      // D-970: whatever other damage came with it.
      on: [{ at: 'destroyed', if: "e('type') == 'fire' || atk.hasType('fire')", do: [{ op: 'custom', fn: 'pc6Near' }, { op: 'damage', to: '$near', roll: '1d4', type: 'piercing', sep: false }] }],
    },
    // 13803.
    [`${C6}.claiming-the-magistrates-items`]: {
      name: "Claiming the Magistrate's Items",
      acts: [{ id: 'take', name: 'Pick up', cost: { ap: 1 }, interact: true, harmful: false, if: "self.hero && fn('mayTake')", do: [{ op: 'custom', fn: 'pickUp' }] }],
    },
    [`${FX}.relics`]: { name: "The Magistrate's Items", on: [{ at: 'zeroAfter', who: 'any', if: `self.key == '${MAG}'`, do: [{ op: 'custom', fn: 'pc6Drop' }] }] },
    // 13776.
    [`${MAG}.frozen-touch`]: { on: [{ at: 'attackDamaged', if: `atk.ent == '${MAG}.frozen-touch'`, do: [{ op: 'check', who: 'tgt', ab: 'STR', against: 'slowed', fail: [{ op: 'cond', to: 'tgt', c: 'slowed' }] }] }] },
    // 13780.
    [`${MAG}.summon-ice-mephit`]: {
      name: 'Summon Ice Mephit',
      // With 4 of them there the ability is not used, so it keeps its Recharge.
      on: [{ at: 'actStart', once: 'recharge', if: "count('any', self, 99, it.inGroup('summoned')) < 4", do: [{ op: 'arrive', key: 'summoned', name: 'Summoned Ice Mephit', units: [{ m: MEPHIT }], at: 'self', within: 3, cap: 4, total: 6, awake: true, hostile: 'all' }] }],
    },
    // 13781.
    [`${MAG}.wall-of-ice`]: {
      name: 'Wall of Ice',
      on: [{ at: 'actStart', if: "!self.x('walled')", do: [
        { op: 'custom', fn: 'pc6Wall' },
        { op: 'object', how: 'place', if: "n('wallCells') > 0", at: '$wall', kind: 'wall', key: 'icewall', name: 'Wall of Ice', hp: 15, av: 2, terrain: { type: 3, h: 3 }, until: 'roundEnd+2', rule: `${C6}.shattering-ice-walls` },
        { op: 'if', if: "n('wallCells') > 0", then: [{ op: 'custom', fn: 'pc6Walled' }] },
      ] }],
    },
    // 13797.
    [`${MEPHIT}.death-burst`]: { name: 'Death Burst', on: [{ at: 'zeroAfter', do: [{ op: 'damage', to: 'others(self, 1)', if: '!tgt.thing', roll: '1d4', type: 'ice', sep: false }] }] },
  },
} satisfies ScenarioFile;
