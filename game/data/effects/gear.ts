// Adventuring gear (7.16, lines 4639 to 4665). The rules of 7.1 to 7.15 and 7.17 that this batch also covers are true in the engine and the data.
// An item with no printed cost is used by Interact [1 AP] (7.16). Bandages are the engine's own act, and the Hammer's weapon is in the data.
import type { ActSpec, EffectFile, Op, RuleSpec } from '../../src/engine/types.ts';

/** A marker or a hung thing: the user's square, or an adjacent one. */
const BESIDE = '(dist(self, $sq) == 0 || adj(self, $sq))';
const NEAR = { t: 'point' as const, range: 2, if: BESIDE, label: 'Choose your space or an adjacent space' };

/** The first enemy to come into a space of the marker's area: from outside, or by a step or a push from one such space to another (4640, 4651). */
const sprung = (act: Op[]): NonNullable<RuleSpec['on']> => [{ at: 'enters', who: 'enemy', inside: true, do: act }];

/** A Torch or a Lantern in the hands: lit unless it has been put out, at 0 AP in their own activation. */
const lamp = (r: number, out: string, on: string, off: string): RuleSpec => ({
  mods: [{ q: 'light', v: r, if: `!has(self, '${out}')` }],
  acts: [
    { id: 'off', name: off, cost: { ap: 0 }, harmful: false, if: `!has(self, '${out}')`, do: [{ op: 'grant', to: 'self', rule: out, until: 'adventure' }] },
    { id: 'on', name: on, cost: { ap: 0 }, harmful: false, if: `has(self, '${out}')`, do: [{ op: 'revoke', to: 'self', rule: out }] },
  ],
});

/** Anchored Rope along a face: it can be climbed, at no extra cost, and without a Check. Neither the Rope nor the hook is expended (7.2, RC532 3463). */
const rope = (name: string): Op[] => [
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
/** What has happened to the thing on which the bell hangs: it is open, or somewhere else. */
const STIRRED = "fn('gearStirred', at('v:at'), v('obj'), v('shut'))";
const FAR = "(e('kind') == 'power' || e('kind') == 'scroll')";
const hung = (at: string): Record<string, string> => ({ at, obj: `fn('gearBox', ${at})`, shut: `terrain(${at}, 'door') && !terrain(${at}, 'open')` });
/**
 * The whole door or feature, or the container's square, hears whoever moves through it, and whoever uses or takes the object that stands there.
 * The squares beside it hear a door of the map being opened, and the last rule a Power or a scroll that opens or moves the thing from afar.
 */
const hang = (at = 'at(t0)'): Op[] => [
  {
    op: 'zone', at: 'map', where: `fn('gearHung', $sq, ${at}, 0)`, name: 'Bell', until: 'adventure', v: hung(at),
    rule: {
      name: 'Bell',
      on: [
        { at: 'enters', who: 'any', inside: true, do: RING },
        // An attempt that leaves it locked or shut has not opened it.
        { at: 'interacted', who: 'any', whole: true, if: "e('obj') + 1 == v('obj') && !fn('gearShut', v('obj'))", do: RING },
        { at: 'pickedUp', who: 'any', whole: true, if: "e('obj') + 1 == v('obj')", do: RING },
      ],
    },
  },
  {
    op: 'zone', at: 'map', where: `fn('gearHung', $sq, ${at}, 1)`, name: 'Bell', until: 'adventure', v: hung(at),
    rule: { name: 'Bell (opening)', on: [{ at: 'actionDone', who: 'any', if: `!${FAR} && ${STIRRED}`, do: RING }] },
  },
  { op: 'grant', to: 'scenario', until: 'adventure', v: hung(at), rule: { name: 'Bell (from afar)', on: [{ at: 'actionDone', who: 'any', once: 'next', if: `${FAR} && fn('gearHangs', at('v:at')) && ${STIRRED}`, do: RING }] } },
];
/** A door that is closed: an open doorway has nothing to unlock and nothing to secure. */
/** A door is not locked unless it is marked so (D-455). */
const LOCKED = "terrain($sq, 'locked') && terrain($sq, 'door') && !terrain($sq, 'open') && !fn('gearSecured', $sq) && adj(self, $sq)";
const SHUT = "terrain($sq, 'door') && !terrain($sq, 'open') && !fn('gearSecured', $sq) && adj(self, $sq)";
/** A closed door that is an object of the scenario, which is no piece of terrain. */
const ADJACENT_DOOR = { t: 'object' as const, range: 'melee' as const, if: "fn('gearDoor', at('obj')) && !fn('gearSecured', at('obj')) && adj(self, at('obj'))", label: 'Choose an adjacent closed door' };
/** Where the chosen object stands: `at(t0)` knows squares and combatants only. */
const THERE = "fn('gearThere')";
/** 4662: the door is held shut until somebody forces it. */
const secure = (at = 'at(t0)'): Op => ({
  op: 'zone', at: 'map', where: `fn('gearPiece', $sq, ${at})`, name: 'Secured door', until: 'adventure', terrain: { type: 3 }, v: { at },
  rule: {
    name: 'Secured door',
    acts: [{
      id: 'force', name: 'Force the secured door', cost: { ap: 1 }, interact: true, harmful: false, if: 'self.STR >= 4',
      do: [
        { op: 'area', at: 'v:at', shape: { aura: 0 }, as: 'door' },
        { op: 'set', key: 'thing', v: "fn('gearBox', at('v:at')) - 1" },
        { op: 'endZone' },
        { op: 'if', if: "n('thing') < 0", then: [{ op: 'terrain', at: '$door', whole: true, type: 0 }], else: [{ op: 'object', how: 'set', of: '$thing', x: { open: 1 }, pass: true, terrain: { type: 0 } }] },
      ],
    }],
  },
});
const CHALK: RuleSpec = { name: 'Chalk mark', mods: [{ q: 'checkAdv', if: "kind == 'interact' && about('search') && at('obj') == at('v:at')" }] };
const BREAK_PICKS: Op[] = [{ op: 'item', to: 'self', e: 'gear.lockpicks', take: true }];
const interact = (x: Omit<ActSpec, 'id' | 'cost' | 'interact'>, ap = 1): ActSpec => ({ id: 'use', cost: { ap }, interact: true, ...x });

export default {
  batch: 'gear',
  source: '4714-4740',
  rules: {
    // A closed door or a wall is no place that a point may be: it is chosen as the piece that it is.
    'gear.bell': {
      acts: [{
        id: 'solid', name: 'Hang the bell on a closed door or a wall', cost: { ap: 1 }, harmful: false,
        target: [{ t: 'feature', range: 'melee', if: "terrain($sq, 'blocking') && adj(self, $sq)", label: 'Choose an adjacent door or terrain feature' }],
        do: [...hang(), { op: 'item', to: 'self', e: 'gear.bell', take: true }],
      }, {
        id: 'door', name: 'Hang the bell on the door', cost: { ap: 1 }, harmful: false, if: "objs('door') > 0", target: [ADJACENT_DOOR],
        do: [...hang(THERE), { op: 'item', to: 'self', e: 'gear.bell', take: true }],
      }],
    },
    'gear.climbing-kit': { mods: [{ q: 'check', v: 2, if: "ab == 'STR' && kind == 'climb'" }] },
    'gear.crowbar': { mods: [{ q: 'check', v: 2, if: "ab == 'STR' && about('force') && (about('door') || about('chest') || about('lock'))" }] },
    'gear.magnifying-glass': { mods: [{ q: 'checkAdv', if: "kind == 'interact' && (about('search') || about('clue') || about('track') || about('inscription') || about('sight')) && adj(self, at('obj'))" }] },
    'gear.spyglass': { mods: [{ q: 'spotRange', v: 24 }] },
    'gear.arctic-gear': { mods: [{ q: 'immune', v: 'ice', if: "atk.weather && atk.tag('cold') && atk.total <= 1" }] },
    'gear.torch': lamp(3, 'fx.gear.torch-out', 'Light the Torch', 'Extinguish the Torch'),
    'gear.lantern': lamp(4, 'fx.gear.lantern-hooded', 'Unhood the Lantern', 'Hood the Lantern'),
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
        id: 'door', name: 'Pick a door lock', cost: { ap: 1 }, harmful: false, target: [{ t: 'feature', range: 'melee', if: LOCKED }],
        do: [{ op: 'check', who: 'self', ab: 'DEX', about: 'lock door', pass: [{ op: 'terrain', at: 't0', whole: true, type: 0 }], fumble: BREAK_PICKS }],
      }],
    },
    // 4662: spikes hold a Rope where there is no piece of terrain to tie it to, such as the bare edge of a height.
    'gear.spikes-iron': {
      acts: [{
        id: 'anchor', name: 'Anchor a Rope with a spike', cost: { ap: 1, item: { e: 'gear.spikes-iron' } }, interact: true, harmful: false, if: "item(self, 'gear.rope') > 0",
        target: [{ t: 'point', range: 3, if: 'dist(self, $sq) <= 3', label: 'Anchor the Rope along' }],
        do: rope('Rope'),
      }, {
        id: 'door', name: 'Secure the door', cost: { ap: 1, item: { e: 'gear.spikes-iron' } }, interact: true, harmful: false, if: "objs('door') > 0", target: [ADJACENT_DOOR],
        do: [secure(THERE)],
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
      do: hang(),
    },
    'gear.caltrops': {
      id: 'use', cost: { ap: 1 }, harmful: false, target: [NEAR],
      // R-132: only the first enemy is stopped, so the marker has nothing left to do after that.
      do: [{ op: 'zone', at: 't0', shape: { aura: 2 }, name: 'Caltrops', until: 'roundEnd', rule: { name: 'Caltrops', on: sprung([{ op: 'halt', who: 'self' }, { op: 'endZone' }]) } }],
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
    // Set down in one's own space it is a drop, and free (1201, D-454).
    'gear.lantern': {
      id: 'use', cost: { ap: 0 }, harmful: false, if: "!has(self, 'fx.gear.lantern-hooded')",
      do: [{ op: 'object', how: 'place', kind: 'light', name: 'Lantern', at: 'self', light: 4, item: true, rule: 'fx.gear.placed-lantern' }],
    },
    'gear.lockpicks': {
      id: 'use', cost: { ap: 1 }, harmful: false, target: [{ t: 'object', range: 'melee', if: "o('locked')", label: 'Choose a locked chest or door' }],
      do: [{ op: 'check', who: 'self', ab: 'DEX', about: 'lock', pass: [{ op: 'object', how: 'set', of: 't0', x: { locked: 0 } }], fumble: BREAK_PICKS }],
    },
    'gear.manacles': {
      id: 'use', cost: { ap: 1 }, interact: true, harmful: false,
      target: [{ t: 'unit', who: 'other', range: 'melee', if: "adj(self, tgt) && (tgt.hero || tgt.hireling) && !tgt.beast && tgt.form == '' && (tgt.prone || tgt.hp <= 0)", label: 'Choose a Prone or Knocked Out Hero or Hireling' }],
      do: [
        { op: 'set', key: 'free', v: '0' },
        { op: 'if', if: 'tgt.hp > 0', then: [{ op: 'check', who: 't0', ab: 'STR', pass: [{ op: 'set', key: 'free', v: '1' }] }] },
        { op: 'if', if: "n('free') == 0", then: [{ op: 'grant', to: 't0', rule: 'fx.gear.manacled', until: 'adventure' }, { op: 'item', to: 'self', e: 'gear.manacles', take: true }] },
      ],
    },
    'gear.oil': {
      id: 'use', cost: { ap: 1 }, harmful: false, target: [{ t: 'area', shape: { burst: 1 }, range: 1, hits: 'any' }],
      // Whoever is Burning in the area already sets it off at once.
      do: [{ op: 'each', of: 'area', do: [{ op: 'if', if: 'it.burning', then: [{ op: 'set', key: 'lit', v: '1' }] }] }, { op: 'if', if: "n('lit') > 0", then: [
        { op: 'damage', to: 'area', roll: '1d4', type: 'fire' }, { op: 'cond', to: 'area', c: 'burning', until: 'roundEnd' },
      ], else: [{
        op: 'zone', at: 'area', name: 'Oil', until: 'roundEnd',
        rule: {
          name: 'Oil',
          on: [
            // R-119: a light that was there when the oil was poured does not enter it by moving about inside.
            { at: 'enters', who: 'any', if: "self.burning || lit(self) == 'gear.torch' || lit(self) == 'gear.lantern'", do: IGNITE },
            { at: 'damaged', who: 'any', if: "in(e('types'), 'fire')", do: IGNITE },
            { at: 'condGained', who: 'any', if: "cname == 'burning'", do: IGNITE },
            { at: 'resolved', who: 'any', if: "atk.ent == 'pot.t1.alchemists-tinder'", do: IGNITE },
          ],
        },
      }] }],
    },
    // The pole's end is put on an adjacent square. Each trap within 2" of it goes off there and then, and the hazards that the map
    // prints on its features within 2" of it do not reach the user before this activation ends.
    'gear.pole-10-foot': interact({
      harmful: false, target: [{ t: 'point', range: 2, if: 'adj(self, $sq)', label: "Choose where the pole's end goes" }],
      do: [{ op: 'check', who: 'self', ab: 'DEX', pass: [{ op: 'spring', at: 't0', r: 2 }, { op: 'grant', to: 'self', until: 'actEnd', v: { at: 'at(t0)' }, rule: { name: 'Pole, 10-foot', mods: [{ q: 'ignoreHazard', if: "dist(self, at('v:at')) <= 2" }] } }] }],
    }),
    'gear.shovel': interact({
      harmful: false, target: [{ t: 'area', shape: { burst: 1 }, range: 1, hits: 'any' }],
      do: [{ op: 'terrain', at: 'area', clear: ['difficult'], where: "!terrain($sq, 'dangerous')" }],
    }, 2),
    'gear.signal-whistle': { id: 'use', cost: { ap: 1 }, harmful: false, do: [{ op: 'wake', who: 'all', r: 36, at: 'self' }] },
    'gear.snare': {
      id: 'use', cost: { ap: 1 }, harmful: false, target: [NEAR],
      do: [{
        op: 'zone', at: 't0', shape: { rect: [3, 3] }, name: 'Snare', until: 'adventure',
        rule: { name: 'Snare', on: sprung([{ op: 'endZone' }, { op: 'damage', to: 'self', roll: '1d4', type: 'piercing' }, { op: 'cond', to: 'self', c: 'immobilized' }]) },
      }],
    },
    'gear.spikes-iron': interact({
      harmful: false, target: [{ t: 'feature', range: 'melee', if: SHUT, label: 'Choose an adjacent door' }],
      do: [secure()],
    }),
    'gear.waterskin': { id: 'use', cost: { ap: 0 }, harmful: false, do: [{ op: 'grant', to: 'self', until: 'adventure', rule: { name: 'Waterskin', mods: [{ q: 'noWeather', v: 'thirst' }] } }] },
  },
  numbers: {
    'gear.bell': '20 and 1 AP are printed. 2 reaches the adjacent squares. 0 and 1 are the squares of the thing itself and those beside it, and 1 is the step from the number of an object to its mark',
    'gear.snare': '1d4 is printed. 2 reaches the adjacent squares, 0 is the square itself, and 3 squares a side are those within 1" of the marker',
    'gear.candles': '1 AP: an item with no printed cost is used by Interact [1 AP] (7.16)',
    'gear.chalk': '1 AP: Interact [1 AP] (7.16)',
    'gear.grappling-hook': '1 AP: Interact [1 AP] (7.16). The aura 1 is the squares beside the rope, from which it is climbed',
    'gear.rope': '1 AP: Interact [1 AP] (7.16). The aura 1 is the squares beside the rope, from which it is climbed. 3 reaches an adjacent face that stands higher or lower',
    'gear.hammer': '1 AP: Interact [1 AP] (7.16)',
    'gear.lockpicks': '1 AP is printed. 0: the lock is open',
    'gear.manacles': '1 AP: Interact [1 AP] (7.16). 0 and 1 mark whether the Check kept them off',
    'gear.holy-water': '1 AP: Interact [1 AP] (7.16)',
    'gear.lantern': '0 AP: to set it down in one\'s own space is a free drop (1201)',
    'gear.spikes-iron': 'STR 4 and 1 AP are printed. 3 reaches an adjacent face that stands higher or lower, as for the Rope. Type 3 is Blocking, the closed door, and aura 0 its one square',
    'fx.gear.torch-out': '0 AP is printed on the Torch',
    'fx.gear.placed-candle': '1 AP: Interact [1 AP] (7.16)',
    'fx.gear.placed-lantern': '0 AP is printed on the Lantern, and 0 and 1 mark whether it is hooded',
  },
} satisfies EffectFile;
