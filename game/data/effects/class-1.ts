// Fighter and Berserker (6.13): class Talents. The classes and their packages are data.
import type { EffectFile, Mod, RuleSpec, Trigger } from '../../src/engine/types.ts';

/** A melee weapon attack of the holder. */
const BLOW = 'atk.melee && atk.weapon';
const HALF = 'self.bloodied';
/** The holder moved at least 3" with the Move action in a straight line toward this target. */
const CHARGED = "self.acting && run(self, tgt, 'act') >= 3";
/** Half their Max HP or less when the attack was declared. Before the declaration, as they are now. */
const WEAK = "(has(tgt, 'fx.class-1.weak', self) || (tgt.bloodied && !has(tgt, 'fx.class-1.sound', self)))";
/** The same "+2 damage" for one target of a shared roll (a Sweep), where a mod would have to hold for every target. */
const each = (roll: string, mine: string): Trigger => ({ at: 'attackRolled', if: `${BLOW} && atk.targets > 1`, do: [{ op: 'extra', to: 'targets', roll, if: mine }] });
const blow = (roll: string, mine: string): Mod => ({ q: 'dmg', v: roll, if: `${BLOW} && atk.targets == 1 && ${mine}` });
const mark = (name: string): RuleSpec => ({ name });

export default {
  batch: 'class-1',
  source: '2813-2883',
  numbers: {
    'tal.fighter.combat-mastery': 'atk.nth == 2 is the second weapon attack of the activation.',
    'tal.fighter.spiked-armour': '0 is no damage at all.',
    'tal.berserker.hewing-strike': '0 HP is printed, and 99 only says anywhere on the battlefield.',
  },
  rules: {
    'tal.fighter.combat-mastery': { mods: [{ q: 'noDis', v: 'multiple', if: 'atk.weapon && atk.nth == 2' }] },
    // The attacks of Monsters and Summons are weapon attacks here (R-69).
    'tal.fighter.shield-drill': { mods: [{ q: 'defAv', v: 1, if: 'self.shield && atk.melee && atk.weapon' }] },
    'tal.fighter.no-escape': {
      reacts: [{ id: 'react', name: 'No Escape', on: 'shift', cost: { ap: 1 }, if: 'by.acting && enemy(self, by)', do: [{ op: 'attack', who: 'self', at: 'by', how: 'melee', with: 'atk.weapon', dis: true, noAbility: true, chain: false }] }],
    },
    'tal.fighter.duelists-riposte': {
      reacts: [{ id: 'react', name: "Duelist's Riposte", with: 'parry', cost: { ap: 1 }, do: [{ op: 'attack', who: 'self', at: 'by', how: 'melee', with: 'atk.weapon', chain: false }] }],
    },
    'tal.fighter.guard-break': {
      mods: [
        { q: 'ignoreAv', v: 1, if: BLOW },
        { q: 'custom', v: -1, if: `e('k') == 'parryFoe' && ${BLOW}` },
      ],
    },
    // R-63: after the Push or Trip has resolved.
    'tal.fighter.relentless': {
      on: [{ at: 'actionDone', if: "(e('kind') == 'push' || e('kind') == 'trip') && e('ok')", do: [{ op: 'attack', who: 'self', at: 'tgt', how: 'melee', with: 'atk.weapon', may: true }] }],
    },
    // 2772: `rx` marks a Check inside a Reaction, and `react` the Casting Check of a Power that is itself the Reaction.
    'tal.fighter.iron-discipline': {
      reacts: [{
        id: 'react', name: 'Iron Discipline', on: ['check', 'declare'], cost: { ap: 1 }, effect: { k: 'reroll' },
        commit: { at: 'check', if: "same(it, self) && !e('r') && !e('rx') && !e('react') && (ab == 'STR' || ab == 'DEX' || ab == 'SPI')" },
      }],
    },
    'tal.fighter.spiked-armour': {
      on: [{ at: 'attackDone', who: 'enemy', if: 'self.chest && adj(self, it) && (atk.dealtTo(self) > 0 || atk.parriedBy(self))', do: [{ op: 'lose', to: 'it', roll: '1' }] }],
    },
    'tal.fighter.war-master': { mods: [{ q: 'noDis', v: 'multiple', if: BLOW }] },
    'tal.fighter.commanding-presence': {
      on: [{
        at: 'attackDamaged', once: 'round', may: 'Commanding Presence', if: `${BLOW} && enemy(self, tgt) && count('alliesUp', self, 6) > 0`,
        do: [
          { op: 'pickUnits', from: { t: 'unit', who: 'ally', range: 6, los: false, if: 'tgt.hp > 0' }, as: 'mate', title: 'Commanding Presence: who may Shift and attack?' },
          { op: 'shift', who: '$mate', d: 2, may: true },
          { op: 'attack', who: '$mate', at: 'choose', how: 'melee', with: 'atk.weapon', chain: false, may: true },
        ],
      }],
    },
    // R-64: any voluntary way of leaving. The window is that of a Move, a Shift, or a teleport in their own activation.
    'tal.fighter.killing-pursuit': {
      reacts: [{
        id: 'react', name: 'Killing Pursuit', on: 'left', cost: { ap: 2 }, if: 'by.acting && enemy(self, by)',
        do: [
          { op: 'shift', who: 'self', d: 2, toward: 'by', may: true },
          { op: 'attack', who: 'self', at: 'by', how: 'melee', with: 'atk.weapon', mods: [{ q: 'maxDie', v: 1 }] },
        ],
      }],
    },

    // R-65: a prompt right after the attack.
    'tal.berserker.hewing-strike': {
      on: [{
        at: 'attackDone', may: 'Hewing Strike', cost: { ap: 1 }, if: `self.acting && ${BLOW} && e('zero') > 0 && count('enemies', self, 99) > 0`,
        do: [
          { op: 'shift', who: 'self', d: 1, may: true },
          { op: 'pickUnits', from: { t: 'unit', who: 'enemy', range: 'melee', if: '!atk.at(tgt) || tgt.hp > 0' }, as: 'next', title: 'Hewing Strike: whom to attack?' },
          { op: 'attack', who: 'self', at: '$next', how: 'melee', same: true },
        ],
      }],
    },
    'tal.berserker.blood-frenzy': {
      mods: [blow('2', WEAK)],
      on: [
        {
          at: 'attackDeclared', if: BLOW,
          do: [
            { op: 'grant', to: 'targets', if: 'tgt.bloodied', rule: 'fx.class-1.weak', until: 'source' },
            { op: 'grant', to: 'targets', if: '!tgt.bloodied', rule: 'fx.class-1.sound', until: 'source' },
          ],
        },
        each('2', "has(tgt, 'fx.class-1.weak', self)"),
      ],
    },
    'tal.berserker.reckless-charge': { mods: [blow('2', CHARGED)], on: [each('2', CHARGED)] },
    'tal.berserker.rage': { mods: [{ q: 'dmg', v: 2, if: `${BLOW} && ${HALF}` }] },
    'tal.berserker.deathless-rage': {
      on: [{ at: 'zeroBefore', once: 'round', if: "self.acting && e('kind') == 'damage'", may: 'Deathless Rage: stay at 1 HP, and become Stunned', do: [{ op: 'survive', to: 'self', hp: 1, then: [{ op: 'cond', to: 'self', c: 'stunned', until: 'roundEnd' }] }] }],
    },
    'tal.berserker.bonebreaker': {
      on: [{ at: 'attackRolled', if: "atk.crit && atk.weapon && atk.type == 'blunt'", do: [{ op: 'extra', to: 'targets', roll: '4', type: 'blunt' }] }],
    },
    'tal.berserker.smash': {
      acts: [{
        id: 'use', name: 'Smash', cost: { ap: 2 }, target: [{ t: 'unit', who: 'enemy', range: 'global', los: false, unseen: true }],
        do: [
          // R-66: at any enemy, seen or not (1459). This is not the Move action.
          { op: 'move', who: 'self', d: 6, toward: 't0', straight: true },
          { op: 'attack', who: 'self', at: 't0', how: 'melee', with: 'atk.weapon' },
          { op: 'push', to: 't0', d: 1, if: "n('hit') > 0" },
        ],
      }],
    },
    // R-67: within 2" for these attacks.
    'tal.berserker.whirlwind': {
      acts: [{
        id: 'use', name: 'Whirlwind', cost: { ap: 2 },
        do: [
          { op: 'shift', who: 'self', d: 1, may: true },
          { op: 'pickUnits', from: { t: 'unit', who: 'enemy', range: 2, n: 2, upTo: true }, as: 'near', title: 'Whirlwind: up to 2 enemies within 2"' },
          // The longer melee distance and the ban on Sweep have to stand when the attack is checked, so they are granted before it.
          { op: 'each', of: '$near', do: [{ op: 'grant', to: 'self', rule: 'fx.class-1.whirl', until: 'curActEnd' }, { op: 'attack', who: 'self', at: 'it', how: 'melee', with: 'atk.weapon' }, { op: 'revoke', to: 'self', rule: 'fx.class-1.whirl' }] },
        ],
      }],
    },
    // R-68: the first melee weapon attack of the activation, whether or not the Hero was at half then.
    'tal.berserker.pain-fuelled': {
      mods: [{ q: 'baseDice', v: 1, if: `${BLOW} && self.acting && ${HALF} && !has(self, 'fx.class-1.pain-spent')` }],
      on: [{
        at: 'attackDeclared', if: `${BLOW} && self.acting && !has(self, 'fx.class-1.pain-spent')`,
        do: [
          { op: 'grant', to: 'self', if: HALF, rule: 'fx.class-1.pain-die', until: 'source', v: { n: 'atk.nth' } },
          { op: 'grant', to: 'self', rule: 'fx.class-1.pain-spent', until: 'curActEnd' },
        ],
      }],
    },
    'tal.berserker.last-stand': {
      mods: [
        { q: 'av', v: 2, if: HALF },
        { q: 'defDis', if: `${HALF} && atk.weapon && enemy(self, tgt)` },
      ],
    },
    'tal.berserker.red-mist': {
      on: [{ at: 'defeats', if: `self.acting && ${BLOW} && atk.type == 'slashing' && enemy(self, tgt)`, do: [{ op: 'grant', to: 'self', rule: 'fx.class-1.red-mist', until: 'curActEnd' }] }],
    },

    // Over once the dice are rolled, so that no attack which this one brings about has the longer reach.
    'fx.class-1.whirl': { name: 'Whirlwind', mods: [{ q: 'reach', v: 2 }, { q: 'custom', if: "e('k') == 'noSweep'" }], on: [{ at: 'attackRolled', do: [{ op: 'revoke', to: 'self', rule: 'fx.class-1.whirl' }] }] },
    'fx.class-1.weak': mark('Half HP when attacked'),
    'fx.class-1.sound': mark('Above half HP when attacked'),
    'fx.class-1.pain-spent': mark('Pain Fuelled: spent'),
    // Its place in the chain says which attack it is: another may follow before this one is over (Hewing Strike).
    'fx.class-1.pain-die': { name: 'Pain Fuelled', mods: [{ q: 'baseDice', v: 1, if: `${BLOW} && atk.nth == v('n')` }] },
    // Waits for the next melee weapon attack: it then holds for that attack alone, and is over.
    'fx.class-1.red-mist': {
      name: 'Red Mist',
      // Not for the attack that made the kill: once an attack has rolled, only the mark below speaks (a Sweep has more targets).
      mods: [{ q: 'ignoreAv', if: `${BLOW} && atk.total == 0` }],
      on: [{ at: 'attackDeclared', if: BLOW, do: [{ op: 'revoke', to: 'self', rule: 'fx.class-1.red-mist' }, { op: 'grant', to: 'self', rule: 'fx.class-1.red-mist-now', until: 'source', v: { n: 'atk.nth' } }] }],
    },
    // A name of its own: under the name of the one above, it would silence a new Red Mist that the kill of this very attack brings (500).
    'fx.class-1.red-mist-now': { name: 'Red Mist: this attack', stack: true, mods: [{ q: 'ignoreAv', if: `${BLOW} && atk.nth == v('n')` }] },
  },
} satisfies EffectFile;
