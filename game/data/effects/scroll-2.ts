// Arcane Scrolls of Tier 2 and 3, second half (7.15). Cost, the Casting Check, its Disadvantage, and one scroll a round are the engine's. An effect without a duration ends with the round (4475).
import type { DmgType, EffectFile, Mod, Op, PowerSpec, RuleSpec, TargetSpec } from '../../src/engine/types.ts';

const one = (range: number, who: 'any' | 'enemy' | 'allyOrSelf' = 'any', more: Partial<TargetSpec> = {}): TargetSpec => ({ t: 'unit', who, range, ...more });
const rule = (name: string, mods: Mod[], more: Partial<RuleSpec> = {}): RuleSpec => ({ name, mods, ...more });
const give = (to: string, name: string, mods: Mod[], more: Partial<RuleSpec> = {}): Op => ({ op: 'grant', to, rule: rule(name, mods, more), until: 'roundEnd' });
const SELF: TargetSpec[] = [{ t: 'self' }];
/** A placed area without a Range has its centre within 6" and LOS of the user (4474). */
const square = (n: number): TargetSpec[] => [{ t: 'area', shape: { rect: [n, n] }, range: 6, hits: 'any' }];
const blast = (label: string): TargetSpec => ({ t: 'area', shape: { rect: [2, 2] }, range: 'global', hits: 'any', apart: true, label });
const areaDamage = (target: TargetSpec[], roll: string, type: DmgType): Omit<PowerSpec, 'id'> => ({ target, do: [{ op: 'damage', to: 'area', roll, type }] });
/** Elemental Weapon (4529): one weapon in hand, its type changed, and 2 more of that type. */
const element = (label: string, type: DmgType): { label: string; do: Op[] } => ({
  label, do: [{ op: 'grant', to: 'self', weapon: 'choose', until: 'roundEnd', rule: rule('Elemental Weapon', [{ q: 'dmgType', v: type }, { q: 'dmg', v: 2, type }]) }],
});
const ids = (l: Record<string, Omit<PowerSpec, 'id'>>): Record<string, PowerSpec> => Object.fromEntries(Object.entries(l).map(([id, x]) => [id, { id, ...x }]));
const T2 = 'scr.arcane.t2.scroll-of-', T3 = 'scr.arcane.t3.scroll-of-';
/** The Spectral Hand waits for the next melee weapon attack, whomever it is made against. */
const HAND = `${T2}spectral-hand`;
/** Glyph of Warding (4531): the first to enter suffers it, and the hazard is gone. */
const WARD: Op[] = [{ op: 'damage', to: 'it', roll: "(2 + v('die', 0))d6", type: 'arcane' }, { op: 'endZone' }];

/** Detect Thoughts (4526): the chosen enemy, and the one that a Critical Cast adds (5326). */
const KNOWN = "(same(tgt, v('t')) || same(tgt, v('more')))";

export default {
  batch: 'scroll-2',
  source: '4522-4556',
  powers: ids({
    [`${T2}hold-person`]: { target: [one(12)], do: [{ op: 'check', who: 't0', ab: 'SPI', fail: [{ op: 'cond', to: 'tgt', c: 'stunned' }] }] },
    [`${T2}arcane-shield`]: { target: SELF, do: [give('self', 'Arcane Shield', [{ q: 'av', v: 4 }])] },
    // R-110: one rule, zone, or Summon of a Power or a special item. No condition, potion, or scroll.
    [`${T2}dispel-magic`]: {
      if: "fn('scroll2.dispellable') > 0", target: [], harmful: false,
      do: [{ op: 'dispel', of: 'power item summon', within: 12, los: true, with: "e('made') == 'power' || e('made') == 'item'" }],
    },
    [`${T2}web`]: {
      target: square(2),
      do: [
        { op: 'zone', at: 'area', name: 'Web', terrain: { tags: ['difficult'] }, until: 'roundEnd' },
        { op: 'check', who: 'area', ab: 'STR', fail: [{ op: 'cond', to: 'tgt', c: 'immobilized', until: 'roundEnd' }] },
      ],
    },
    [`${T2}detect-thoughts`]: {
      target: [one(8, 'enemy')], harmful: true,
      do: [{ op: 'set', key: 't', v: 'tgt.id' }, { op: 'set', key: 'more', v: 'tgt.id' }, { op: 'each', of: 't0.rest', do: [{ op: 'set', key: 'more', v: 'it.id' }] }, { op: 'grant', to: 'self', until: 'roundEnd', v: { t: "n('t')", more: "n('more')" }, rule: rule('Detect Thoughts', [
        { q: 'seeHidden', if: KNOWN },
        { q: 'seeInvisible', if: KNOWN },
        { q: 'noHiddenAdv', if: KNOWN },
        { q: 'dmgAdv', if: `atk.attack && ${KNOWN}` },
      ]) }],
    },
    // What is no longer a legal target is left out by itself.
    [`${T2}misty-step`]: {
      react: { on: ['redirect', 'declare', 'resolve'], protects: 'self', if: '(atk.attack || atk.harmful) && in(atk.tg, self)', effect: { k: 'none' } },
      do: [{ op: 'teleport', who: 'self', d: 8, los: true }],
    },
    // New AP each round replaces what is left, so this AP is spent before the end of the round or not at all.
    [`${T2}haste`]: { target: [one(6, 'allyOrSelf')], harmful: false, do: [{ op: 'ap', to: 't0', n: 1 }] },
    [`${T2}elemental-weapon`]: {
      if: 'self.weapons > 0', target: SELF,
      do: [{ op: 'choose', title: 'Elemental Weapon', opts: [element('Fire', 'fire'), element('Ice', 'ice'), element('Lightning', 'lightning')] }],
    },
    [HAND]: {
      target: SELF,
      do: [{ op: 'grant', to: 'self', until: 'roundEnd', rule: rule('Spectral Hand', [{ q: 'reach', v: 6, if: 'atk.attack && atk.melee && atk.weapon' }], {
        on: [{ at: 'attackDone', if: 'atk.melee && atk.weapon', do: [{ op: 'revoke', to: 'self', rule: HAND }] }],
      }) }],
    },
    // The die of a Critical Cast waits in the zone for the damage (5323).
    [`${T2}glyph-of-warding`]: {
      target: [{ t: 'square', range: 6, los: true, label: 'Where to place the glyph' }], harmful: false, crit: 'damage',
      do: [{ op: 'zone', at: 't0', name: 'Glyph of Warding', hazard: true, until: 'roundEnd', v: { die: "n('critDie')" }, rule: { name: 'Glyph of Warding', tags: ['trap'], on: [
        // It lies on a surface: flight passes over it, and whoever lands on it enters it (1325).
        { at: 'enters', who: 'any', if: "e('kind') != 'fly'", do: WARD },
        { at: 'moveEnd', who: 'any', if: "kind == 'fly' && e('moved') > 0 && fn('scroll2.landed', self)", do: WARD },
      ] } }],
    },
    [`${T3}disintegrate`]: {
      target: [one(10)],
      do: [
        // Laid before the damage, so that nothing brings a combatant who is no Hero back before they are removed.
        { op: 'grant', to: 't0', if: '!tgt.hero', until: 'roundEnd', rule: rule('Disintegrate', [{ q: 'noRise' }]) },
        { op: 'damage', to: 't0', roll: '8d6', type: 'arcane' },
        { op: 'remove', who: 't0', how: 'gone', if: '!tgt.hero && tgt.hp <= 0 && tgt.inPlay' },
        { op: 'revoke', to: 't0', rule: `${T3}disintegrate`, if: 'tgt.hp > 0' },
      ],
    },
    // One roll, and nobody suffers it twice: everybody in any of the four blasts is in the area once.
    [`${T3}meteor-swarm`]: areaDamage([blast('First blast'), blast('Second blast'), blast('Third blast'), blast('Fourth blast')], '4d6', 'fire'),
    [`${T3}time-stop`]: {
      target: SELF,
      do: [
        { op: 'ap', to: 'self', n: 2, until: 'curActEnd', for: 'move shift interact hide spot attack' },
        { op: 'grant', to: 'self', until: 'curActEnd', rule: rule('Time Stop', [{ q: 'noUse', v: 'scroll' }]) },
      ],
    },
    [`${T3}teleport`]: {
      target: [
        { t: 'square', range: 24, los: true, if: "count('any', at($sq), 0) == 0", label: 'Where to appear' },
        { t: 'unit', who: 'ally', range: 'melee', upTo: true, if: 'adj(self, tgt) && !tgt.knockedOut', label: 'An adjacent ally to bring (optional)' },
      ],
      harmful: false,
      do: [
        { op: 'teleport', who: 'self', d: 24, to: 't0' },
        { op: 'teleport', who: 't1', d: 99, los: false, near: ['self', 'adj'] },
      ],
    },
    [`${T3}dominate-monster`]: {
      target: [one(12, 'any', { if: 'tgt.monster' })], harmful: true,
      do: [{ op: 'check', who: 't0', ab: 'SPI', against: 'choice move', fail: [
        { op: 'slide', to: 'tgt', d: 'tgt.spd / 2', upTo: true, if: '!tgt.boss' },
        { op: 'attack', who: 't0', at: 'choose', any: true, steer: true, may: true, if: '!tgt.boss' },
        // A Boss instead (9.1).
        { op: 'grant', to: 'tgt', if: 'tgt.boss', until: 'nextActEnd', rule: rule('Dominate Monster', [{ q: 'noAiSteps' }, { q: 'dmgDis', once: 'next', if: 'atk.attack' }]) },
      ] }],
    },
    // No change of space, and no fall: damage, and Prone.
    [`${T3}reverse-gravity`]: { target: square(4), do: [{ op: 'damage', to: 'area', roll: '3d6', type: 'blunt' }, { op: 'cond', to: 'area', c: 'prone' }] },
    [`${T3}chain-lightning`]: {
      target: [one(20, 'any', { n: 3, upTo: true, together: 8 })],
      do: [{ op: 'damage', to: 't0', roll: '4d6', type: 'lightning' }],
    },
    [`${T3}maze`]: {
      target: [one(12)],
      do: [{ op: 'check', who: 't0', ab: 'SPI', fail: [
        { op: 'ap', to: 'tgt', n: -2 },
        { op: 'cond', to: 'tgt', c: 'immobilized', until: 'roundEnd' },
        give('tgt', 'Maze', [{ q: 'noReact' }, { q: 'noContest' }]),
      ] }],
    },
    // R-94: Immune to Frightened prevents new ones, and ends none. `atk.of` takes in what their zones and hazards do later.
    [`${T3}mind-blank`]: {
      target: SELF,
      do: [give('self', 'Mind Blank', [
        { q: 'resist', v: 'all', if: "atk.power || atk.scroll || atk.of('power') || atk.of('scroll') || fn('scroll2.specialAttack')" },
        { q: 'immune', v: 'psychic' },
        { q: 'condImmune', v: 'frightened' },
      ])],
    },
    [`${T3}prismatic-spray`]: areaDamage([{ t: 'area', shape: { cone: 8 }, hits: 'any' }], '4d6', 'arcane'),
    // Neither Temporary HP nor anything that reduces or prevents stands in the way.
    [`${T3}power-word-kill`]: { target: [one(12)], do: [{ op: 'lose', to: 't0', roll: 'tgt.hp + tgt.thp', sure: true, if: 'tgt.hp > 0 && tgt.hp <= 10' }] },
    // The gates are those of the Power (5870).
    [`${T3}arcane-gate`]: {
      target: [{ t: 'square', range: 18, n: 2, los: true, if: "count('any', at($sq), 0) == 0", label: 'The two gates' }], harmful: false,
      do: [{ op: 'zone', at: 't0', name: 'Arcane Gate', until: 'roundEnd', rule: { name: 'Arcane Gate', acts: [
        { id: 'step', name: 'Step through the gate', cost: {}, limit: 'act', if: "!inZoneOf(self, 'Arcane Gate')", do: [{ op: 'teleport', who: 'self', d: 99, los: false, near: ['there', 'adj'] }] },
      ] } }],
    },
    [`${T3}sunburst`]: { target: square(6), do: [{ op: 'damage', to: 'area', roll: '4d6', type: 'holy' }, { op: 'cond', to: 'area', c: 'stunned' }] },
    [`${T3}mass-polymorph`]: {
      target: [one(10, 'any', { n: 3, upTo: true })],
      do: [{ op: 'check', who: 't0', ab: 'SPI', fail: [
        give('tgt', 'Mass Polymorph', [{ q: 'speedMax', v: 3 }, { q: 'speedMin', v: 3 }, { q: 'noReact' }, { q: 'dmg', v: -4 }]),
      ] }],
    },
    [`${T3}spell-siphon`]: {
      if: "knows(self, 'arcane', 1) || knows(self, 'arcane', 2)", target: SELF,
      do: [{ op: 'cast', ap: 0, with: "e('trad') == 'arcane' && e('tier') <= 2" }],
    },
    // R-101: this one stops Powers and scrolls alike.
    [`${T3}antimagic-field`]: {
      target: square(6), harmful: false,
      do: [{ op: 'zone', at: 'area', name: 'Antimagic Field', quell: 'areas', until: 'roundEnd', rule: { name: 'Antimagic Field', mods: [{ q: 'noPower' }, { q: 'noUse', v: 'scroll' }] } }],
    },
    [`${T3}gravity-well`]: {
      target: square(4),
      do: [
        // The origin square itself, not the middle block of an area with even sides.
        { op: 'custom', fn: 'scroll2.originSquare' },
        { op: 'check', who: 'area', ab: 'STR', as: 'ok', against: 'immobilized move' },
        { op: 'pull', to: '$okFailed', d: 3, upTo: true, from: 'point' },
        { op: 'cond', to: '$okFailed', c: 'immobilized', until: 'roundEnd' },
        { op: 'pull', to: '$ok', d: 1, upTo: true, from: 'point' },
      ],
    },
    [`${T3}storm-of-vengeance`]: areaDamage([{ t: 'area', shape: { line: [12, 1] }, hits: 'any' }], '6d6', 'lightning'),
    [`${T3}foresight`]: {
      target: SELF,
      do: [
        give('self', 'Foresight', [{ q: 'defDis', if: 'atk.attack' }, { q: 'dmgAdv', if: 'atk.attack' }]),
        { op: 'ap', to: 'self', n: 1, until: 'curActEnd' },
      ],
    },
    [`${T3}arcane-mass-healing`]: {
      target: [{ t: 'unit', who: 'any', range: 6, n: 3, upTo: true, if: 'tgt.hero' }], harmful: false,
      do: [{ op: 'heal', to: 't0', roll: '3d6' }, { op: 'uncond', to: 't0', c: 'negative', n: 1 }],
    },
  }),
  numbers: {
    [`${T2}web`]: 'A placed area without a Range is within 6" (4474).',
    [`${T3}gravity-well`]: 'A placed area without a Range is within 6" (4474).',
    [`${T3}teleport`]: '99 is any distance: the ally goes to a space beside the destination.',
    [`${T3}arcane-gate`]: '99 is any distance: the other gate is wherever it was placed.',
  },
} satisfies EffectFile;
