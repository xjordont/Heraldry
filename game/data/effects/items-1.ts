// Permanent special items (7.17): armour, shields, and the Tier 1 and 2 weapons. Dice, AV, traits, requirements, and the mundane shield's own
// rule are data (4685). What is written here is only what the item's rule adds.
import type { EffectFile, Mod } from '../../src/engine/types.ts';

/** An attack with a weapon or a Monster's natural weapon: not a Power, a scroll, or a Special Ability (R-131). */
const WEAPON = 'atk.attack && !atk.power && !atk.scroll && !atk.ability && (atk.weapon || !tgt.hero)';
/** Damage for which a Chest item's AD is rolled (7.10). */
const PHYSICAL = "(atk.hasType('blunt') || atk.hasType('piercing') || atk.hasType('slashing'))";
const resist = (v: string): Mod => ({ q: 'resist', v });

export default {
  batch: 'items-1',
  source: '4693-4750',
  rules: {
    'itm.pilgrims-quilted-coat': { mods: [{ q: 'checkAdv', if: "resists('weather')" }] },
    // "Instead of rolling its normal melee-only AD": the die is data (`meleeOnly`), and the +3 is here.
    'itm.deflecting-main-gauche': { mods: [{ q: 'shieldAv', v: 3, if: `${WEAPON} && (atk.ranged || atk.thrown)` }] },
    'itm.vanguards-targe': { mods: [{ q: 'waive', v: 1 }] },
    'itm.emberguard-jack': { mods: [resist('fire'), { q: 'condImmune', v: 'burning' }] },
    'itm.arrow-catcher-round-shield': { name: 'Arrow-Catcher Round Shield', aura: [{ r: 2, who: 'ally', mods: [{ q: 'defDis', if: `own.hp > 0 && ${WEAPON} && (atk.ranged || atk.thrown)` }] }] },
    'itm.gravewarden-scale': { mods: [resist('necrotic'), { q: 'condImmune', v: 'cursed sleeping' }] },
    'itm.spell-guard-heater-shield': {
// `tgt` is whom the Check is made against, and `by` whose Source it is: the holder's own attack when a Gorgon-Faced Wall Shield answers it.
      mods: [
        { q: 'checkAdv', if: "(ab == 'SPI' || ab == 'INT') && (enemy(self, tgt) || enemy(self, by)) && (resists('power') || resists('scroll') || resists('item') && fn('items-1.magicItem'))" },
        // 4253: the Check of this potion is made by the holder's own effect, and only ever to resist an enemy Power, scroll, or special item.
        { q: 'checkAdv', if: "ab == 'SPI' && e('ent') == 'pot.t3.potion-of-spellward'" },
      ],
    },
    // R-115: a holder whom the attack Knocked Out does not strike back.
    'itm.sun-crest-kite-shield': {
      on: [{ at: 'attackDone', who: 'any', if: 'self.hp > 0 && atk.at(self) && atk.melee && (it.undead || it.fiend)', do: [{ op: 'damage', to: 'it', roll: '1d4', type: 'holy' }] }],
    },
    'itm.stormwrack-plate': { mods: [resist('lightning'), { q: 'forcedOn', v: -1, if: 'enemy(self, by)' }] },
    'itm.gorgon-faced-wall-shield': {
      on: [{
        at: 'attackDone', who: 'enemy', once: 'round', may: 'Gorgon-Faced Wall Shield: force a SPI Check', if: 'self.hp > 0 && it.hp > 0 && atk.at(self) && atk.melee && !atk.tm',
        do: [{ op: 'check', who: 'it', ab: 'SPI', fail: [{ op: 'cond', to: 'it', c: 'immobilized' }] }],
      }],
    },
    'itm.bulwark-of-the-ancients': {
      name: 'Bulwark of the Ancients',
      mods: [{ q: 'custom', if: "e('k') == 'noSweep'" }],
      // A holder at 0 HP uses no equipment rules (R-115).
      aura: [{ r: 1, who: 'ally', mods: [{ q: 'custom', if: "own.hp > 0 && e('k') == 'noSweep'" }] }],
      // An attack against any of them is one without Cleave, although the engine asks only when its target, or the holder, may have fallen.
      on: [{ at: 'attackRolled', who: 'any', if: 'self.hp > 0 && atk.melee && count(\'any\', self, 1, atk.at(it) && allyOrSelf(self, it)) > 0', do: [{ op: 'custom', fn: 'items1NoCleave' }] }],
    },
    'itm.the-aegis': {
      mods: [{ q: 'custom', if: "e('k') == 'noFatalDeadly' && enemy(self, by)" }, { q: 'dropExplode', v: 1, type: 'first', if: 'atk.crit && enemy(self, by)' }],
    },
    // Deploy is the mundane Pavise's (4167, 4685). `powerWall` is read when it is placed.
    'itm.wall-of-the-world': {
      mods: [
        // "Weapon traits" are Heavy and Trip, whatever the weapon. A weapon attack is one with a weapon or a natural attack (R-131).
        { q: 'noProne', if: "e('ent') == 'trait.heavy' || e('ent') == 'act.trip' || (atk.attack && !atk.magical && !atk.power && !atk.scroll && !atk.ability)" },
        { q: 'forcedOn', v: -2, if: 'enemy(self, by)' },
        { q: 'powerWall', v: '1 2' },
      ],
    },
    'itm.surestrike-sword': { mods: [{ q: 'rerollOnes', v: 0, may: 'Reroll 1s' }] },
    'itm.guardian-mace': {
      on: [{
        at: 'attackDeclared', do: [{
          op: 'grant', to: 'self', until: 'roundEnd',
          rule: { name: 'Guardian Mace', mods: [{ q: 'ad', v: 1, once: 'next', if: PHYSICAL }, { q: 'shieldAv', v: 1, once: 'next', if: `!(fn('items-1.chestDie') && ${PHYSICAL})` }] },
        }],
      }],
    },
    'itm.rime-hatchet': { on: [{ at: 'attackDamaged', do: [{ op: 'push', to: 'tgt', d: 1 }] }] },
    'itm.tricksters-rapier': { mods: [{ q: 'canParry', v: 'ranged' }] },
    // In squares, 2" away is the second band of Reach: a target who is not adjacent (1477, 1479).
    'itm.sentinel-pike': { mods: [{ q: 'ignoreAv', v: 1, if: 'atk.melee && !adj(self, tgt)' }] },
    'itm.ironbane-maul': { mods: [{ q: 'ignoreAv', v: 1 }] },
    'itm.crushing-flail': { mods: [{ q: 'check', v: 2, if: "kind == 'trip'" }] },
    'itm.bloodletter-sickle': { mods: [{ q: 'dmg', v: 1, if: 'tgt.wounds >= 1' }] },
    // An `extra` die never explodes.
    'itm.flametongue-shortsword': { on: [{ at: 'attackRolled', if: "e('r') == 1", do: [{ op: 'extra', to: 'targets', roll: '1d4', type: 'fire' }] }] },
    // A Parry stops the damage, not what the attack does without damaging its target (1691).
    'itm.thunderous-greathammer': {
      on: [{ at: 'attackHit', if: "e('crit')", do: [{ op: 'push', to: 'enemies(sq:tgt, adj, !same(it, tgt))', from: 'sq:tgt', d: 1 }] }],
    },
    'itm.vampiric-stiletto': { on: [{ at: 'attackDamaged', if: "e('zero') && tgt.living", do: [{ op: 'thp', to: 'self', n: 3 }] }] },
    'itm.phasing-rapier': { mods: [{ q: 'sureDmg', v: 'max(0, self.DEX)', if: "atk.ab == 'DEX'" }] },
  },
  numbers: {
    'itm.guardian-mace': '"+1" once: two mods share the one `next`.',
    'itm.sentinel-pike': '2" is written as "not adjacent".',
  },
} satisfies EffectFile;
