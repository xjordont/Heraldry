// Ranger and Cleric, with their packages and Class Talents (2894 to 2966). The class statistics and the packages are
// in the generated data, and need no spec.
import type { EffectFile, Op, RuleSpec } from '../../src/engine/types.ts';

/** The mark of Hunter's Mark, and marks that live for one attack. */
const MARK = 'fx.class-3.hunters-mark', STALK = 'fx.class-3.stalker', PATIENT = 'fx.class-3.patience', WRATHED = 'fx.class-3.wrath', GRACED = 'fx.class-3.graced';
/** A mark on the holder for the attack at hand. */
const now = (rule: string, when?: string): Op => ({ op: 'grant', to: 'self', rule, until: 'source', ...(when ? { if: when } : {}) });
/** Counts as this activation's first such attack or Power: `first('act', k)` is false from here on. */
const spent = (k: string): Op => ({ op: 'custom', fn: 'class3Spend', a: { k } });
const FAR = '99 is any distance: the targets of the attack are picked out by the filter.';

/**
 * "The first attack or damaging Power you resolve against" such a target in each activation: 2 more damage of its primary type to each
 * such target, apart from any shared roll (R-68, R-73). An attack counts when it is declared, hit or not, and a Power when its casting
 * succeeds. `who` is what the target must be.
 */
const firstAgainst = (k: string, who: (x: string) => string): NonNullable<RuleSpec['on']> => {
  const due = (list: string): string => `self.acting && first('act', '${k}') && count('others', self, 99, in(atk.${list}, it) && ${who('it')}) > 0`;
  const more = (to: 'targets' | 'affected'): Op => ({ op: 'extra', to, roll: '2', if: who('tgt') });
  return [
    { at: 'attackDeclared', if: `atk.attack && ${due('tg')}`, do: [more('targets'), spent(k)] },
    { at: 'attackRolled', if: `(atk.power || atk.scroll) && atk.damaging && ${due('aff')}`, do: [more('affected'), spent(k)] },
  ];
};

const SNARE: RuleSpec = {
  on: [{ at: 'enters', who: 'enemy', inside: true, do: [{ op: 'damage', to: 'it', roll: "1d10 + v('spi')", type: 'piercing' }, { op: 'cond', to: 'it', c: 'immobilized' }, { op: 'endZone' }] }],
};

/** The 2 of Wrath of Faith (2951): with the first damage that each combatant takes from the Source. */
const wrath = (to: 'targets' | 'affected', when: string): Op => ({ op: 'extra', to, roll: '2', type: 'holy', if: `${when} && atk.dealtTo(tgt) == 0` });

/**
 * Who has had those 2 in this attack. The mark on the holder says that the attack as a whole has been looked at, so that holy damage
 * for some of its targets alone does not bring the 2 to the others.
 */
const graced = (when?: string): Op => ({ op: 'grant', to: 'targets', rule: GRACED, until: 'source', ...(when ? { if: when } : {}) });

const NEGATIVE = ['bleeding', 'blinded', 'burning', 'cursed', 'frightened', 'immobilized', 'poisoned', 'prone', 'silenced', 'sleeping', 'slowed', 'stunned', 'weakened']
  .map((c) => `tgt.${c}`).join(' || ');
/** A melee attack made with a blunt weapon (2957). */
const BLUNT = "atk.melee && atk.weapon && (atk.hasType('blunt') || fn('class3Blunt'))";
const UNHOLY = 'tgt.undead || tgt.fiend';
const RANGED = 'atk.weapon && atk.ranged && self.acting';

export default {
  batch: 'class-3',
  source: '2894-2966',
  numbers: {
    'tal.ranger.hazard-setter': '3 squares a side are those within 1" of the marker',
    'tal.ranger.hunters-mark': FAR, 'tal.ranger.monster-hunter': FAR, 'tal.ranger.twin-hunt': FAR,
    'tal.ranger.trailblazer': '2" is only the reach of the Aura, which has to take in diagonal neighbours. Who is adjacent is asked by adj.',
    'tal.cleric.radiant-rebuke': FAR, 'tal.cleric.blessed-weapon': `${FAR} The other 2 is that of Wrath of Faith (2951).`, 'tal.cleric.sacred-champion': 'The 2 is that of Wrath of Faith (2951).',
  },
  rules: {
    'tal.ranger.hunters-mark': {
      acts: [{
        id: 'mark', name: "Hunter's Mark", cost: { ap: 0, nrg: 1 }, harmful: false,
        target: [{ t: 'unit', who: 'enemy', range: 12 }],
        do: [{ op: 'revoke', to: 'all()', rule: MARK, own: true }, { op: 'grant', to: 't0', rule: MARK, until: 'adventure' }],
      }],
      // It goes when the target leaves play. A Hero at 0 HP is still in play.
      on: [
        ...firstAgainst('hunter', (x) => `has(${x}, '${MARK}', self)`),
        ...(['removed', 'extracted'] as const).map((at) => ({ at, who: 'any' as const, if: `has(it, '${MARK}', self)`, do: [{ op: 'revoke' as const, to: 'it', rule: MARK, own: true }] })),
      ],
    },
    [MARK]: { name: "Hunter's Mark" },
    'tal.ranger.fieldcraft': {
      mods: [
        { q: 'checkAdv', if: "terrain(self, 'natural') && (kind == 'interact' || (ab == 'DEX' || ab == 'INT') && (kind == 'climb' || kind == 'jump' || kind == 'terrain' || kind == 'slip' || resists('terrain')))" },
        { q: 'hideDist', v: 0, if: "terrain(self, 'natural')" },
      ],
    },
    'tal.ranger.ambush-archer': { mods: [{ q: 'dmg', v: 2, if: 'atk.weapon && atk.ranged && enemy(self, tgt) && !tgt.acted && !tgt.acting' }] },
    'tal.ranger.monster-hunter': {
      mods: [
        { q: 'untargetable', if: "fn('class3Tolerant', by)" },
        { q: 'noWake', if: "fn('class3Tolerant', tgt)" },
        { q: 'checkAdv', if: "kind == 'interact' && (about('beast') || about('monster'))" },
      ],
      on: [
        { at: 'aimed', who: 'any', if: 'same(by, self)', do: [{ op: 'custom', fn: 'class3Provoke', a: { who: 'it' } }] },
        { at: 'dealtDamage', do: [{ op: 'custom', fn: 'class3Provoke', a: { who: 'tgt' } }] },
        ...firstAgainst('quarry', (x) => `(${x}.monster || ${x}.beast)`),
      ],
    },
    'tal.ranger.skirmish-shot': {
      on: [{ at: 'attackDamaged', once: 'source', if: 'atk.weapon && atk.ranged && enemy(self, tgt)', do: [{ op: 'shift', who: 'self', d: 2, may: true }] }],
    },
    'tal.ranger.trailblazer': {
      // The cost, and the DEX Check of Slippery Terrain that is the ground's own or the weather's (R-74).
      mods: [{ q: 'ignoreTerrain', v: 'natural weather slippery-natural slippery-weather' }],
      // 2" takes in the diagonal neighbours, at 1.5", and `adj` leaves out everybody else.
      // Only "during each of their activations": movement granted in that of somebody else pays in full.
      aura: [{ r: 2, who: 'ally', if: 'self.acting', mods: [{ q: 'waive', v: 1, type: 'natural act', if: 'adj(self, own)' }] }],
    },
    'tal.ranger.ambusher': {
      mods: [{ q: 'speed', v: 2, if: 'round == 1' }, { q: 'range', v: 6, if: 'round == 1 && atk.weapon && atk.ranged' }],
    },
    'tal.ranger.hazard-setter': {
      acts: [{
        id: 'snare', name: 'Hazard Setter', cost: { ap: 1 }, harmful: false,
        target: [{ t: 'point', range: 'melee' }],
        do: [{ op: 'endZone', zone: 'mine' }, { op: 'zone', at: 't0', shape: { rect: [3, 3] }, name: 'Snare', until: 'adventure', v: { spi: 'self.SPI' }, rule: SNARE }],
      }],
    },
    'tal.ranger.twin-hunt': {
      // A prompt right after the attack (R-65).
      on: [{
        at: 'attackDone', may: 'Twin Hunt', cost: { ap: 1 }, once: 'round',
        if: `${RANGED} && count('enemies', self, 99, has(it, '${MARK}', self) && atk.dealtTo(it) > 0 && it.hp > 0) > 0`,
        do: [
          { op: 'pickUnits', from: { t: 'unit', who: 'enemy', range: 'global', if: `has(tgt, '${MARK}', self) && atk.dealtTo(tgt) > 0` }, as: 'x', title: 'Twin Hunt' },
          { op: 'attack', who: 'self', at: '$x', with: 'atk.ranged', chain: false },
        ],
      }],
    },
    'tal.ranger.stalker': {
      mods: [{ q: 'bonusDice', v: '1d8', if: `atk.weapon && self.acting && (has(self, '${STALK}') || first('act', 'stalk') && atk.hiddenAtStart)` }],
      on: [{ at: 'attackDeclared', if: "atk.weapon && self.acting && first('act', 'stalk')", do: [now(STALK, 'atk.hiddenAtStart'), spent('stalk')] }],
    },
    [STALK]: { name: 'Stalker' },
    'tal.ranger.predators-patience': {
      mods: [{ q: 'bonusDice', v: '1d8', if: `${RANGED} && (has(self, '${PATIENT}') || first('act', 'patience') && !self.used('act:moved'))` }],
      on: [
        { at: 'moveStart', if: 'self.acting', do: [spent('moved')] },
        { at: 'teleported', if: 'self.acting && same(by, self)', do: [spent('moved')] },
        { at: 'attackDeclared', if: `${RANGED} && first('act', 'patience')`, do: [now(PATIENT, "!self.used('act:moved')"), spent('patience')] },
      ],
    },
    [PATIENT]: { name: "Predator's Patience" },

    'tal.cleric.healing-hands': { mods: [{ q: 'heal', v: 2, if: "ally(self, tgt) && (e('what') == 'power' || e('what') == 'scroll' || e('what') == 'item')" }] },
    // Added once the dice are rolled, when every type of damage is known, and once for each combatant (R-77), also when a zone of the Power hurts them round after round.
    'tal.cleric.wrath-of-faith': {
      on: [{
        at: 'attackRolled', if: "(atk.weapon || atk.of('power') || atk.of('scroll')) && atk.hasType('holy')",
        do: [wrath('affected', `!has(self, '${WRATHED}') && fn('class3Wrath', tgt) > 0`), graced(`atk.attack && !has(self, '${WRATHED}')`), now(WRATHED, 'atk.attack'), { op: 'custom', fn: 'class3Wrathed' }],
      }, { at: 'castDone', if: "e('ok')", do: [{ op: 'custom', fn: 'class3WrathZones' }] }],
    },
    [WRATHED]: { name: 'Wrath of Faith' },
    [GRACED]: { name: 'Wrath of Faith', stack: true },
    'tal.cleric.protective-prayer': {
      // A Dodge is not a Check made to resist (R-78).
      aura: [{ r: 6, who: 'ally', mods: [{ q: 'av', v: 1 }, { q: 'check', v: 1, if: "resists('power') || resists('scroll')" }] }],
    },
    'tal.cleric.turn-undead': {
      acts: [{
        id: 'turn', name: 'Turn Undead', cost: { ap: 1, nrg: 1 }, limit: 'round',
        target: [{ t: 'unit', who: 'other', range: 8, if: UNHOLY }],
        do: [{ op: 'check', who: 't0', ab: 'SPI', fail: [{ op: 'push', to: 't0', d: 'tgt.spd', upTo: true }, { op: 'cond', to: 't0', c: 'stunned' }] }],
      }],
    },
    'tal.cleric.battle-theurge': {
      atkOpts: [{ id: 'theurge', label: 'Battle Theurge: holy damage', if: BLUNT, limit: 'round' }],
      // "You may": SPI takes the place of the other score only where that adds damage.
      mods: [
        { q: 'dmgType', v: 'holy', if: "pick('theurge')" },
        { q: 'dmg', v: 'max(0, self.SPI - self.STR)', if: `${BLUNT} && atk.ab == 'STR'` },
        { q: 'dmg', v: 'max(0, self.SPI - self.DEX)', if: `${BLUNT} && atk.ab == 'DEX'` },
      ],
    },
    'tal.cleric.cleansing-light': {
      acts: [{
        id: 'cleanse', name: 'Cleansing Light', cost: { ap: 1, nrg: 1 }, harmful: false,
        target: [{ t: 'unit', who: 'ally', range: 6, if: NEGATIVE }],
        do: [{ op: 'uncond', to: 't0', c: 'negative', n: 1 }],
      }],
    },
    'tal.cleric.blessed-weapon': {
      atkOpts: [{ id: 'blessed', label: 'Blessed Weapon: holy damage', if: 'atk.weapon' }],
      mods: [
        { q: 'dmgType', v: 'holy', if: "pick('blessed')" },
        { q: 'dmg', v: 2, type: 'holy', if: `atk.weapon && atk.targets < 2 && enemy(self, tgt) && (${UNHOLY})` },
      ],
      // In a shared roll (a Sweep, R-16) for each Undead or Fiend among the targets, and with it the 2 of Wrath of Faith if nothing else was holy.
      on: [{
        at: 'attackRolled', if: 'atk.weapon && atk.targets > 1',
        do: [
          { op: 'if', if: `has(self, 'tal.cleric.wrath-of-faith') && !has(self, '${WRATHED}') && !atk.hasType('holy') && count('enemies', self, 99, in(atk.tg, it) && (it.undead || it.fiend)) > 0`, then: [wrath('targets', `enemy(self, tgt) && (${UNHOLY})`), graced(`enemy(self, tgt) && (${UNHOLY})`), now(WRATHED)] },
          { op: 'extra', to: 'targets', roll: '2', type: 'holy', if: `enemy(self, tgt) && (${UNHOLY})` },
        ],
      }],
    },
    'tal.cleric.radiant-rebuke': {
      reacts: [{
        id: 'rebuke', name: 'Radiant Rebuke', on: 'declare', cost: { ap: 1, nrg: 1 },
        commit: { at: 'damaged', who: 'ally', if: 'enemy(self, by) && dist(self, by) <= 6' },
        do: [{ op: 'damage', to: 'by', roll: '1d8 + SPI', type: 'holy' }],
      }],
    },
    'tal.cleric.miracle-worker': {
      mods: [{ q: 'costAp', v: -1, min: 1, once: 'act', if: "self.acting && e('kind') == 'power' && e('trad') == 'divine' && (e('heals') || e('cures'))" }],
    },
    'tal.cleric.final-benediction': {
      reacts: [{
        id: 'benediction', name: 'Final Benediction', on: ['declare', 'loss'], cost: { ap: 1, nrg: 5 }, protects: 'choose', who: 'ally', bars: 'tgt',
        if: '(atk.damaging || atk.loss) && adj(self, tgt)',
        do: [
          { op: 'grant', to: 'tgt', until: 'source', rule: { name: 'Final Benediction', on: [{ at: 'zeroBefore', once: 'source', do: [{ op: 'survive', to: 'self', hp: 1 }] }] } },
          { op: 'later', do: [{ op: 'cond', to: 'self', c: 'stunned' }] },
        ],
      }],
    },
    'tal.cleric.sacred-champion': {
      // A Total Miss never comes to this moment.
      on: [{
        at: 'attackRolled', once: 'act', may: 'Sacred Champion', if: 'self.acting && atk.melee && atk.weapon',
        do: [
          // Wrath of Faith, for each whose first holy damage comes only now.
          wrath('targets', `has(self, 'tal.cleric.wrath-of-faith') && !has(tgt, '${GRACED}', self)`),
          graced(),
          now(WRATHED),
          { op: 'extra', to: 'targets', roll: '1d10', type: 'holy', if: UNHOLY },
          { op: 'extra', to: 'targets', roll: '1d6', type: 'holy', if: `!(${UNHOLY})` },
        ],
      }],
    },
  },
} satisfies EffectFile;
