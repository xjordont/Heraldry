// Backgrounds (6.10). The ability or Luck bonus, the starting coins and items, the Masterwork item of the Artisan, and the scrolls of a
// Martial Apprentice are the work of Hero creation (src/setup/create.ts). Here is what is left for the battle. The Merchant works in the Town Phase, which no effect file can reach.
import type { EffectFile } from '../../src/engine/types.ts';

/** 2434, R-146: the map's or the scenario's own, not what a Power has made. */
const WILD = "e('what') == 'weather' || e('what') == 'terrain' || e('what') == 'hazard'";
/** 2498, R-148: a Check to Interact with, decipher, or investigate something that is not magical, and no creature or wound. */
const STUDY = "ab == 'INT' && (kind == 'interact' || about('object') || about('inscription') || about('clue') || about('track') || about('hazard')) && !about('magical') && !about('wound') && !about('beast') && !about('monster')";
/** 2546, R-150: another whom that Monster (`by`) could choose instead, the Knocked Out included. Another Shepherd does not count as that combatant. */
const OTHER = "it != by && !it.monster && !it.boss && enemy(by, it) && (it.hp > 0 || !fn('bgKoOut')) && sees(by, it) && dist(by, it) <= dist(by, self) && !has(it, 'bg.shepherd')";

export default {
  batch: 'backgrounds',
  source: '2460-2647',
  rules: {
    // The engine reads these three from the rule: the record of a Hero holds the maximums without them.
    'bg.farmer': { mods: [{ q: 'hpMax', v: 3 }] },
    'bg.courier': { mods: [{ q: 'speed', v: 1 }] },
    'bg.apprentice': { mods: [{ q: 'nrgMax', v: 2 }] },
    'bg.nomad': { mods: [{ q: 'reduce', v: 1, once: 'round', if: "fn('bgWild')", may: 'Nomad: reduce this harm by 1' }, { q: 'reduceLoss', v: 1, once: 'round', if: WILD, may: 'Nomad: reduce this HP loss by 1' }] },
    'bg.sailor': { mods: [{ q: 'ignoreTerrain', v: 'wind rain ice shallow slippery-weather' }, { q: 'checkAdv', if: "resists('move') && (resists('wind') || resists('water'))" }] },
    // The bonus is given to the whole attack, hit or miss: a `once` on the damage itself would wait for the first attack that deals some.
    'bg.soldier': { on: [{ at: 'attackDeclared', once: 'round', if: 'atk.melee', do: [{ op: 'grant', to: 'self', until: 'source', rule: { name: 'Soldier', mods: [{ q: 'dmg', v: 1 }] } }] }] },
    'bg.smuggler': { mods: [{ q: 'hideDist', v: 0, if: "fn('bgHideCover', self, by)" }] },
    'bg.scout': { mods: [{ q: 'waive', v: 1 }] },
    'bg.performer': {
      on: [{ at: 'dealtDamage', once: 'round', if: 'enemy(self, tgt) && dist(self, tgt) <= 6 && tgt.hp > 0', may: 'Performer: reduce the damage of its next attack by 1', do: [{ op: 'grant', to: 'tgt', until: 'roundEnd', rule: { name: 'Performer', mods: [{ q: 'finalDmg', v: -1, once: 'next', if: 'atk.attack' }] } }] }],
    },
    'bg.scholar': { mods: [{ q: 'checkAdv', if: STUDY }] },
    'bg.alchemist': { on: [{ at: 'treasure', who: 'allyOrSelf', once: 'adventure', if: "n('potions') > 0", do: [{ op: 'item', to: 'self', e: '$potions' }] }] },
    'bg.believer': { mods: [{ q: 'condImmune', v: 'frightened' }], aura: [{ name: 'Believer', r: 6, who: 'ally', mods: [{ q: 'checkAdv', if: "resists('frightened')" }] }] },
    'bg.hermit': { mods: [{ q: 'checkAdv', if: "ab == 'SPI' && kind != 'cast' && count('allies', self, 4) == 0" }] },
    'bg.cultist': { name: 'Dark Devotion', on: [{ at: 'defeats', who: 'allyOrSelf', within: 6, if: "enemy(self, tgt) && self.hurt && self.tally('dark-devotion', 'unit round') == 0", may: 'Dark Devotion: restore up to 2 HP', do: [{ op: 'heal', to: 'self', roll: '2', as: 'got' }, { op: 'tally', key: 'dark-devotion', who: 'self', if: "n('got') > 0" }] }] },
    'bg.shepherd': { mods: [{ q: 'priority', v: 'never', if: `!(adj(self, by) && self.hp > 0) && !damagedBy(by, self, 'round') && count('others', self, 8, ${OTHER}) > 0` }] },
    'bg.noble': { on: [{ at: 'battleEnd', once: 'party', if: "uses('treasury') && e('won') && self.hp > 0", do: [{ op: 'coins', n: '2 * apl' }] }] },
    'bg.pauper': { on: [{ at: 'zeroBefore', once: 'adventure', may: 'Pauper: roll 1d6, and remain at 1 HP on a 4 or higher', do: [{ op: 'set', key: 'd', v: '1d6' }, { op: 'survive', to: 'self', hp: 1, if: '$d >= 4' }] }] },
    'bg.vagabond': { on: [{ at: 'checkRolled', once: 'round', if: "e('nat') == 1 && kind != 'cast' && !e('rx')", may: 'Vagabond: reroll the natural 1', do: [{ op: 'reroll' }] }] },
  },
} satisfies EffectFile;
