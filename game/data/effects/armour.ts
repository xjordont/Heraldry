// Armour, shields, and Item Qualities (7.10 to 7.12). The statistics, STR Req, DEX Pen, Max Speed, AD, Enchanted +X, Palesteel, Elven,
// and the weapon qualities are data that the adapter and the engine already read. What is written here is only what they do not.
// '<id>#shield' is the rule that the engine attaches to a shield with that armour quality.
import type { EffectFile, Mod, RuleSpec, Trigger } from '../../src/engine/types.ts';

/** An attack with a weapon or a Monster's natural weapon: not a Power, a scroll, or a Special Ability (R-131). The natural attack of a Hero's form is no weapon for the rules of items (3221). */
const WEAPON = 'atk.attack && !atk.power && !atk.scroll && !atk.ability && (atk.weapon || !tgt.hero)';
/** Damage for which a Chest item's AD is rolled (7.10). */
const PHYSICAL = "(atk.hasType('blunt') || atk.hasType('piercing') || atk.hasType('slashing'))";
const block = (v: number | string, when?: string): Mod => ({ q: 'shieldAv', v, ...(when ? { if: when } : {}) });
/** After a melee attack that was no Total Miss against the wearer, the attacker suffers damage (3770, 3771). */
const ward = (name: string, who: string, type: 'holy' | 'fire'): RuleSpec => {
  const t: Trigger = { at: 'attackDone', who: 'any', if: `self.hp > 0 && atk.at(self) && atk.melee && !atk.tm && ${who}`, do: [{ op: 'damage', to: 'it', roll: '1d6', type }] };
  return { name, on: [t] };
};
const master = (item: 'chest' | 'shield'): Mod => ({ q: 'custom', if: `e('k') == 'masterAd:${item}'` });
const EVIL = "(tgt.undead || tgt.fiend || tgt.cursed)";
const CALM = (when: string): Mod[] => [{ q: 'defNoCrit', if: when }, { q: 'defNoRider', v: 'all', if: when }];

export default {
  batch: 'armour',
  source: '3778-3853, 4220-4238',
  rules: {
    'arm.fur-coat': { mods: [{ q: 'resist', v: 'ice' }] },
    'arm.full-plate': { mods: [{ q: 'dropExplode', v: 1 }] },

    'qual.a.masterwork#shield': { name: 'Masterwork shield', mods: [master('shield'), { q: 'shieldAv', v: 1, once: 'round', if: "fn('armour.flatShield')" }] },
    'qual.a.silvered#shield': ward('Silvered ward', "it.tag('lycanthrope')", 'holy'),
    'qual.a.cold-iron#shield': ward('Cold Iron ward', 'it.fey', 'fire'),
    'qual.a.sacred#shield': { name: 'Sacred shield', mods: [block(2, `atk.attack && ${EVIL}`)] },
    'qual.a.adamantine#shield': { name: 'Adamantine shield', mods: [block(2), ...CALM('atk.attack && atk.blocked')] },
    'qual.a.masterwork': { name: 'Masterwork armour', mods: [master('chest')] },
    'qual.a.silvered': ward('Silvered ward', "it.tag('lycanthrope')", 'holy'),
    'qual.a.cold-iron': ward('Cold Iron ward', 'it.fey', 'fire'),
    'qual.a.sacred': { name: 'Sacred armour', mods: [{ q: 'ad', v: 2, if: `atk.attack && ${EVIL}` }, { q: 'condImmune', v: 'cursed' }] },
    'qual.a.adamantine': { name: 'Adamantine armour', mods: [{ q: 'ad', v: 2 }, ...CALM(`atk.attack && ${PHYSICAL}`)] },

    'shd.targe': { mods: [block(1, `${WEAPON} && atk.melee`)] },
    // The weapon itself (Light, Finesse, 1d4 piercing) is in the data.
    'shd.main-gauche': { mods: [{ q: 'canParry' }] },
    'shd.spiked-targe': { mods: [block(1, `${WEAPON} && atk.melee`)] },
    'shd.kite-shield': { mods: [block(1, `${WEAPON} && atk.ranged`)] },
    'shd.wall-shield': { mods: [block('1 + min(1, count(\'allies\', self, adj, it.shield && it.hp > 0))')] },
    'shd.tower-shield': { mods: [{ q: 'defDis', if: `${WEAPON} && (atk.ranged || atk.thrown) && dist(self, tgt) > 3` }] },
    'shd.pavise': {
      acts: [{
        id: 'deploy', name: 'Deploy', cost: { ap: 1 },
        target: [{ t: 'square', range: 'melee', if: "adj($sq, self) && !terrain($sq, 'impassable blocking')" }],
        do: [{
          op: 'object', how: 'place', at: 't0', key: 'pavise', name: 'Pavise', item: true, terrain: { type: 1 }, pass: true, // Cover Terrain may be entered (842).
          rule: { name: 'Deployed Pavise', acts: [{ id: 'take', name: 'Pick up', cost: { ap: 1 }, interact: true, if: 'allyOrSelf(own, self)', do: [{ op: 'object', how: 'take' }] }] },
        }],
      }],
    },
  },
  numbers: { 'shd.wall-shield': '"+1", or "+2 instead" beside an ally with a shield: 1 more when there is at least one.' },
} satisfies EffectFile;
