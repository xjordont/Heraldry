// Adventuring gear (7.16, lines 4639 to 4665). The rules of 7.1 to 7.15 and 7.17 that this batch also covers are true in the engine and the data.
// An item with no printed cost is used by Interact [1 AP] (7.16). Bandages are the engine's own act, and the Hammer's weapon is in the data.
import type { ActSpec, EffectFile, Op, RuleSpec } from '../../src/engine/types.ts';

/** A marker or a hung thing: the user's square, or an adjacent one. */
const BESIDE = '(dist(self, $sq) == 0 || adj(self, $sq))';
const NEAR = { t: 'point' as const, range: 2, if: BESIDE, label: 'Choose your space or an adjacent space' };

/** The first enemy to come into any space within `r` inches of the marker: from outside, or by a step from one such space to another (4640, 4651). */
const sprung = (r: number, act: Op[]): NonNullable<RuleSpec['on']> => [
  { at: 'enters', who: 'enemy', do: act },
  { at: 'moveStep', who: 'enemy', if: `fn('gearCameFrom', self, at('v:at'), ${r})`, do: act },
];

/** A Torch or a Lantern in the hands: lit unless it has been put out, at 0 AP in their own activation. */
const lamp = (r: number, out: string, on: string, off: string): RuleSpec => ({
  mods: [{ q: 'light', v: r, if: `!has(self, '${out}')` }],
  acts: [
    { id: 'off', name: off, cost: { ap: 0 }, harmful: false, if: `!has(self, '${out}')`, do: [{ op: 'grant', to: 'self', rule: out, until: 'adventure' }] },
    { id: 'on', name: on, cost: { ap: 0 }, harmful: false, if: `has(self, '${out}')`, do: [{ op: 'revoke', to: 'self', rule: out }] },
  ],
});

/** Anchored Rope along a face: it can be climbed, at no extra cost, and without a Check. */
const rope = (name: string): Op[] => [
  { op: 'endZone', zone: 'mine' },
  { op: 'zone', at: 't0', name, until: 'adventure', terrain: { tags: ['climbable'] } },
  { op: 'zone', at: 't0', shape: { aura: 1 }, name, until: 'adventure', rule: { name, mods: [{ q: 'climbFree', v: 'all' }] } },
];
/** A height, a wall, or a face: any piece of terrain beside which it can be anchored. */
const FACE = "terrain($sq, 'any')";

// The area is removed first, so that its own fire does not set it off again. 'point' is its centre.
const IGNITE: Op[] = [
  { op: 'area', at: 'point', shape: { burst: 1 }, hits: 'any', as: 'oil' },
  { op: 'endZone' },
  { op: 'damage', to: '$oil', roll: '1d4', type: 'fire' },
  { op: 'cond', to: '$oil', c: 'burning', until: 'roundEnd' },
];
const RING: Op[] = [{ op: 'wake', who: 'all', r: 20, at: 'v:at' }, { op: 'custom', fn: 'gearUnhang' }];
/**
 * Two zones for each bell, because a zone hears only those inside it, and only those who come from outside enter it: the whole door or feature, or the
 * container's square, which is what is moved through, and the squares beside it, where whoever opens or takes it stands.
 */
const HANG: Op[] = [
  { op: 'zone', at: 'map', where: "fn('gearHung', $sq, at(t0), 0)", name: 'Bell', until: 'adventure', v: { at: 'at(t0)' }, rule: { name: 'Bell', on: [{ at: 'enters', who: 'any', do: RING }] } },
  {
    op: 'zone', at: 'map', where: "fn('gearHung', $sq, at(t0), 1)", name: 'Bell', until: 'adventure',
    v: { at: 'at(t0)', obj: "fn('gearBox', at(t0))", shut: "terrain(at(t0), 'door') && !terrain(at(t0), 'open')" },
    rule: {
      name: 'Bell (opening)',
      on: [
        { at: 'interacted', who: 'any', if: "e('obj') + 1 == v('obj')", do: RING },
        { at: 'pickedUp', who: 'any', if: "e('obj') + 1 == v('obj')", do: RING },
        { at: 'actionDone', who: 'any', if: "v('shut') && terrain(at('v:at'), 'open')", do: RING },
      ],
    },
  },
];
/** A door that is closed: an open doorway has nothing to unlock and nothing to secure. */
const SHUT = "terrain($sq, 'door') && !terrain($sq, 'open') && !fn('gearSecured', $sq) && adj(self, $sq)";
const CHALK: RuleSpec = { name: 'Chalk mark', mods: [{ q: 'checkAdv', if: "kind == 'interact' && about('search') && fn('gearKeyOn', e('okey'), at('v:at'))" }] };
const BREAK_PICKS: Op[] = [{ op: 'item', to: 'self', e: 'gear.lockpicks', take: true }];
const interact = (x: Omit<ActSpec, 'id' | 'cost' | 'interact'>, ap = 1): ActSpec => ({ id: 'use', cost: { ap }, interact: true, ...x });

export default {
  batch: 'gear',
  source: '4639-4665',
  rules: {
    // A closed door or a wall is no place that a point may be: it is chosen as the piece that it is.
    'gear.bell': {
      acts: [{
        id: 'solid', name: 'Hang the bell on a closed door or a wall', cost: { ap: 1 }, harmful: false,
        target: [{ t: 'feature', range: 'melee', if: "terrain($sq, 'blocking') && adj(self, $sq)", label: 'Choose an adjacent door or terrain feature' }],
        do: [...HANG, { op: 'item', to: 'self', e: 'gear.bell', take: true }],
      }],
    },
    'gear.climbing-kit': { mods: [{ q: 'check', v: 2, if: "ab == 'STR' && kind == 'climb'" }] },
    'gear.crowbar': { mods: [{ q: 'check', v: 2, if: "ab == 'STR' && about('force') && (about('door') || about('chest') || about('lock'))" }] },
    'gear.magnifying-glass': { mods: [{ q: 'checkAdv', if: "kind == 'interact' && (about('search') || about('clue') || about('track') || about('inscription') || about('sight')) && fn('gearBeside', self, e('okey'))" }] },
    'gear.spyglass': { mods: [{ q: 'spotRange', v: 24 }] },
    'gear.arctic-gear': { mods: [{ q: 'immune', v: 'ice', if: "atk.weather && atk.tag('cold') && atk.total <= 1" }] },
    'gear.torch': lamp(3, 'fx.gear.torch-out', 'Light the Torch', 'Extinguish the Torch'),
    'gear.lantern': lamp(4, 'fx.gear.lantern-hooded', 'Unhood the Lantern', 'Hood the Lantern'),
    'fx.gear.oil-there': { name: 'Stood in the oil with a light' },
    'fx.gear.torch-out': { name: 'Torch extinguished' },
    'fx.gear.lantern-hooded': { name: 'Lantern hooded' },
    'fx.gear.placed-candle': { name: 'Candle', acts: [{ id: 'out', name: 'Remove the candle', cost: { ap: 1 }, interact: true, open: true, harmful: false, do: [{ op: 'object', how: 'remove', of: 'obj' }] }] },
    'fx.gear.placed-lantern': {
      name: 'Lantern',
      acts: [
        { id: 'hood', name: 'Hood the Lantern', cost: { ap: 0 }, open: true, harmful: false, if: "!o('out')", do: [{ op: 'object', how: 'set', of: 'obj', x: { out: 1 } }] },
        { id: 'unhood', name: 'Unhood the Lantern', cost: { ap: 0 }, open: true, harmful: false, if: "o('out')", do: [{ op: 'object', how: 'set', of: 'obj', x: { out: 0 } }] },
      ],
    },
    // 4654: a closed door. The chest or door that is an object of the scenario is the item's use.
    'gear.lockpicks': {
      acts: [{
        id: 'door', name: 'Pick a door lock', cost: { ap: 1 }, harmful: false, target: [{ t: 'feature', range: 'melee', if: SHUT }],
        do: [{ op: 'check', who: 'self', ab: 'DEX', about: 'lock door', pass: [{ op: 'terrain', at: 't0', whole: true, type: 0 }], fumble: BREAK_PICKS }],
      }],
    },
    'fx.gear.manacled': {
      name: 'Manacles',
      mods: [{ q: 'noAttack' }, { q: 'noUse', v: 'gear' }, { q: 'noClimb' }],
      acts: [{ id: 'break', name: 'Break the Manacles', cost: { ap: 2 }, harmful: false, do: [{ op: 'check', who: 'self', ab: 'STR', about: 'force', pass: [{ op: 'revoke', to: 'self', rule: 'fx.gear.manacled' }] }] }],
    },
  },
  uses: {
    'gear.bell': {
      id: 'use', cost: { ap: 1 }, harmful: false,
      target: [{ t: 'point', range: 2, if: "adj(self, $sq) && (terrain($sq, 'any') || fn('gearBox', $sq) > 0)", label: 'Choose an adjacent door, container, or terrain feature' }],
      do: HANG,
    },
    'gear.caltrops': {
      id: 'use', cost: { ap: 1 }, harmful: false, target: [NEAR],
      // R-132: only the first enemy is stopped, so the marker has nothing left to do after that.
      do: [{ op: 'zone', at: 't0', shape: { aura: 2 }, name: 'Caltrops', until: 'roundEnd', v: { at: 'at(t0)' }, rule: { name: 'Caltrops', on: sprung(2, [{ op: 'halt', who: 'self' }, { op: 'endZone' }]) } }],
    },
    'gear.candles': interact({ harmful: false, target: [NEAR], do: [{ op: 'object', how: 'place', kind: 'light', name: 'Candle', at: 't0', light: 2, rule: 'fx.gear.placed-candle' }] }),
    'gear.chalk': interact({
      harmful: false, target: [{ t: 'point', range: 2, if: BESIDE, label: 'Choose the surface or the objective token' }],
      // Checks to locate the spot, whoever makes them.
      do: [{ op: 'grant', to: 'party', until: 'adventure', v: { at: 'at(t0)' }, rule: CHALK }, { op: 'grant', to: 'rival', until: 'adventure', v: { at: 'at(t0)' }, rule: CHALK }],
    }),
    'gear.grappling-hook': interact({
      harmful: false, target: [{ t: 'point', range: 'self.STR + 8', if: `item(self, 'gear.rope') > 0 && ${FACE}`, label: 'Hook the Rope onto' }],
      do: rope('Hooked Rope'),
    }),
    'gear.rope': interact({ harmful: false, target: [{ t: 'point', range: 3, if: `dist(self, $sq) <= 3 && ${FACE}`, label: 'Anchor the Rope along' }], do: rope('Rope') }),
    'gear.hammer': interact({
      harmful: false, target: [{ t: 'feature', range: 'melee', if: "terrain($sq, 'breakable') && adj(self, $sq)", label: 'Choose what to break' }],
      do: [{ op: 'check', who: 'self', ab: 'STR', about: 'force object', pass: [{ op: 'terrain', at: 't0', whole: true, type: 0, h: 0, clear: 'all' }] }],
    }),
    'gear.healers-kit': {
      id: 'use', cost: { ap: 1 }, harmful: false, target: [{ t: 'unit', who: 'allyOrSelf', range: 'melee', if: 'same(self, tgt) || adj(self, tgt)', label: 'Choose yourself, or an adjacent ally' }],
      do: [{ op: 'check', who: 'self', ab: 'INT', about: 'wound', pass: [{ op: 'heal', to: 't0', roll: '1d4' }] }],
    },
    'gear.holy-water': interact({
      target: [{ t: 'area', shape: { burst: 1 }, range: 6, hits: 'any' }],
      do: [{ op: 'damage', to: 'area', roll: '1d6', type: 'holy', if: 'tgt.undead || tgt.fiend' }],
    }),
    'gear.lantern': interact({
      harmful: false, if: "!has(self, 'fx.gear.lantern-hooded')",
      do: [{ op: 'object', how: 'place', kind: 'light', name: 'Lantern', at: 'self', light: 4, item: true, rule: 'fx.gear.placed-lantern' }],
    }),
    'gear.lockpicks': {
      id: 'use', cost: { ap: 1 }, harmful: false, target: [{ t: 'object', range: 'melee', if: "o('locked')", label: 'Choose a locked chest or door' }],
      do: [{ op: 'check', who: 'self', ab: 'DEX', about: 'lock', pass: [{ op: 'object', how: 'set', of: 't0', x: { locked: 0 } }], fumble: BREAK_PICKS }],
    },
    'gear.manacles': {
      id: 'use', cost: { ap: 1 }, interact: true, harmful: false,
      target: [{ t: 'unit', who: 'other', range: 'melee', if: 'adj(self, tgt) && (tgt.hero || tgt.hireling) && (tgt.prone || tgt.hp <= 0)', label: 'Choose a Prone or Knocked Out Hero or Hireling' }],
      do: [
        { op: 'set', key: 'free', v: '0' },
        { op: 'if', if: 'tgt.hp > 0', then: [{ op: 'check', who: 't0', ab: 'STR', pass: [{ op: 'set', key: 'free', v: '1' }] }] },
        { op: 'if', if: "n('free') == 0", then: [{ op: 'grant', to: 't0', rule: 'fx.gear.manacled', until: 'adventure' }, { op: 'item', to: 'self', e: 'gear.manacles', take: true }] },
      ],
    },
    'gear.oil': {
      id: 'use', cost: { ap: 1 }, harmful: false, target: [{ t: 'area', shape: { burst: 1 }, range: 1, hits: 'any' }],
      do: [{
        op: 'zone', at: 'area', name: 'Oil', until: 'roundEnd',
        rule: {
          name: 'Oil',
          on: [
            { at: 'enters', who: 'any', if: "self.burning || (!has(self, 'fx.gear.oil-there') && (lit(self) == 'gear.torch' || lit(self) == 'gear.lantern'))", do: IGNITE },
            { at: 'damaged', who: 'any', if: "in(e('types'), 'fire')", do: IGNITE },
            // Whoever has left the oil enters it when they come back.
            { at: 'leaves', who: 'any', if: "!inZoneOf(self, 'Oil')", do: [{ op: 'revoke', to: 'self', rule: 'fx.gear.oil-there' }] },
          ],
        },
      },
      // R-119: a light that was there when the oil was poured does not light it by moving about inside.
      { op: 'grant', to: 'area', if: "lit(tgt) != ''", rule: 'fx.gear.oil-there', until: 'roundEnd' }],
    },
    // The pole's end is put on an adjacent square. The next hazard within 2" of it, before this activation ends, springs on the pole.
    'gear.pole-10-foot': interact({
      harmful: false, target: [{ t: 'point', range: 2, if: 'adj(self, $sq)', label: "Choose where the pole's end goes" }],
      do: [{ op: 'check', who: 'self', ab: 'DEX', pass: [{ op: 'grant', to: 'self', until: 'actEnd', v: { at: 'at(t0)' }, rule: { name: 'Pole, 10-foot', mods: [{ q: 'ignoreHazard', once: 'next', if: "dist(self, at('v:at')) <= 2" }] } }] }],
    }),
    'gear.shovel': interact({
      harmful: false, target: [{ t: 'area', shape: { burst: 1 }, range: 1, hits: 'any' }],
      do: [{ op: 'terrain', at: 'area', clear: ['difficult'], where: "!terrain($sq, 'dangerous')" }],
    }, 2),
    'gear.signal-whistle': { id: 'use', cost: { ap: 1 }, harmful: false, do: [{ op: 'wake', who: 'all', r: 36, at: 'self' }] },
    'gear.snare': {
      id: 'use', cost: { ap: 1 }, harmful: false, target: [NEAR],
      do: [{
        op: 'zone', at: 't0', shape: { aura: 1 }, name: 'Snare', until: 'adventure', v: { at: 'at(t0)' },
        rule: { name: 'Snare', on: sprung(1, [{ op: 'endZone' }, { op: 'damage', to: 'self', roll: '1d4', type: 'piercing' }, { op: 'cond', to: 'self', c: 'immobilized' }]) },
      }],
    },
    'gear.spikes-iron': interact({
      harmful: false, target: [{ t: 'feature', range: 'melee', if: SHUT, label: 'Choose an adjacent door' }],
      do: [{
        op: 'zone', at: 'map', where: "fn('gearPiece', $sq, at(t0))", name: 'Secured door', until: 'adventure', terrain: { type: 3 }, v: { at: 'at(t0)' },
        rule: {
          name: 'Secured door',
          acts: [{
            id: 'force', name: 'Force the secured door', cost: { ap: 1 }, interact: true, harmful: false, if: 'self.STR >= 4',
            do: [{ op: 'area', at: 'v:at', shape: { aura: 0 }, as: 'door' }, { op: 'endZone' }, { op: 'terrain', at: '$door', whole: true, type: 0 }],
          }],
        },
      }],
    }),
    'gear.waterskin': { id: 'use', cost: { ap: 0 }, harmful: false, do: [{ op: 'grant', to: 'self', until: 'adventure', rule: { name: 'Waterskin', mods: [{ q: 'noWeather', v: 'thirst' }] } }] },
  },
  numbers: {
    'gear.bell': '20 and 1 AP are printed. 2 reaches the adjacent squares. 0 and 1 are the squares of the thing itself and those beside it, and 1 is the step from the number of an object to its mark',
    'gear.snare': '1d4 is printed. 2 reaches the adjacent squares, and 0 is the square itself',
    'gear.candles': '1 AP: an item with no printed cost is used by Interact [1 AP] (7.16)',
    'gear.chalk': '1 AP: Interact [1 AP] (7.16)',
    'gear.grappling-hook': '1 AP: Interact [1 AP] (7.16). The aura 1 is the squares beside the rope, from which it is climbed',
    'gear.rope': '1 AP: Interact [1 AP] (7.16). The aura 1 is the squares beside the rope, from which it is climbed. 3 reaches an adjacent face that stands higher or lower',
    'gear.hammer': '1 AP: Interact [1 AP] (7.16)',
    'gear.lockpicks': '1 AP is printed. 0: the lock is open',
    'gear.manacles': '1 AP: Interact [1 AP] (7.16). 0 and 1 mark whether the Check kept them off',
    'gear.holy-water': '1 AP: Interact [1 AP] (7.16)',
    'gear.lantern': '1 AP: Interact [1 AP] (7.16) to set it down',
    'gear.spikes-iron': 'STR 4 and 1 AP are printed. Type 3 is Blocking, the closed door, and aura 0 its one square',
    'fx.gear.torch-out': '0 AP is printed on the Torch',
    'fx.gear.placed-candle': '1 AP: Interact [1 AP] (7.16)',
    'fx.gear.placed-lantern': '0 AP is printed on the Lantern, and 0 and 1 mark whether it is hooded',
  },
} satisfies EffectFile;
