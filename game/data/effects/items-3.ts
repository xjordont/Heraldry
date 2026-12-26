// Permanent special items (7.17): the Tier 5 weapons, armour, shields, and cloaks, and the Witchglass Lenses.
// Statistics, AV of Back items, and weapon traits are data that the adapter and the engine already read.
import type { EffectFile, Mod, RuleSpec, Trigger } from '../../src/engine/types.ts';

/** "After a non-Total Miss melee attack against you resolves." At 0 HP the item does nothing (R-115). */
const struck = (op: Trigger['do'][number]): Trigger => ({ at: 'attackDone', who: 'any', if: 'self.hp > 0 && atk.at(self) && atk.melee && !atk.tm', do: [op] });
// The engine reads no AV from the data of an item, so a Back item's printed +1 AV is written here.
const PLUS_AV: Mod = { q: 'av', v: 1 };
const burn = (name: string, type: 'fire' | 'ice' | 'lightning'): RuleSpec => ({ name, mods: [PLUS_AV], on: [struck({ op: 'damage', to: 'it', roll: '4', type })] });
/** 5.9 forbids nothing here to a Knocked Out wearer, whom it sets back on their feet (1785, R-285). */
const restore = (n: '1' | '2'): Trigger => ({ at: 'roundEnd', do: [{ op: 'heal', to: 'self', roll: n }] });
/** "Cannot deal Critical Hit bonus damage or trigger Critical Hit effects", as the Adamantine material is read. */
const calm = (when: string): Mod[] => [{ q: 'defNoCrit', if: when }, { q: 'defNoRider', v: 'all', if: when }];
/** "You may use Block against these. While using Block, you are Resistant to them." */
const bulwark = (name: string, types: string): RuleSpec => ({ name, mods: [{ q: 'canBlock', v: types }, { q: 'resist', v: types, if: 'atk.blocked' }] });
/** Thrown, back in hand at once, once in each activation, and never lost. */
const RETURNS: Mod = { q: 'custom', if: "e('k') == 'returns' || e('k') == 'keepThrown'" };
const POWER = "(atk.of('power') || atk.of('scroll'))";
const EVIL = '(tgt.undead || tgt.fiend || tgt.cursed)';
/** "Damage from attacks, Powers, and Special Abilities": not that of an item, a poison, or a trap. */
const MADE = "(atk.attack || atk.of('power') || atk.of('scroll') || atk.of('ability'))";
/** A negative condition (1856), whatever brings it. */
const NEGATIVE = `(${'bleeding blinded burning cursed frightened immobilized poisoned prone silenced sleeping slowed stunned weakened'.split(' ').map((c) => `resists('${c}')`).join(' || ')})`;
const ALL_TYPES = 'acid arcane blunt fire holy ice lightning necrotic piercing poison psychic slashing';

export default {
  batch: 'items-3',
  source: '4795-4832',
  rules: {
    'itm.whisper': {
      mods: [
        { q: 'dmg', v: 2, if: 'atk.hiddenAtStart' },
        { q: 'ignoreAv', v: 2, if: 'atk.hiddenAtStart' },
        { q: 'ignoreAv', if: 'atk.melee && tgt.sleeping' },
      ],
    },
    'itm.the-world-breaker': {
      acts: [
        {
          id: 'break', name: 'Break terrain', cost: { ap: 1 }, harmful: false,
          target: [{ t: 'feature', range: 'melee', label: 'Choose a terrain piece, door, or wall segment' }],
          do: [{ op: 'terrain', at: 't0', whole: true, type: 0, h: 0, clear: 'all', add: ['difficult'], objects: "o('kind') == 'door'" }],
        },
        // A door that was put on the board is an object, which the choice of a terrain piece does not offer.
        {
          id: 'door', name: 'Break a door', cost: { ap: 1 }, harmful: false,
          target: [{ t: 'object', range: 'melee', if: "$okind == 'door'" }],
          do: [{ op: 'terrain', at: 'obj', type: 0, h: 0, clear: 'all', add: ['difficult'] }, { op: 'object', how: 'remove', of: 't0' }],
        },
      ],
    },
    'itm.the-returning-spear-of-salttide': { name: 'The Returning Spear of Salttide', mods: [RETURNS, { q: 'ignoreCover', if: 'atk.thrown' }] },
    'itm.maelthorns-chain': {
      on: [{
        at: 'condGained', who: 'any', if: "cname == 'immobilized' && e('ent') == 'trait.entangle' && by == self && atk.weapon",
        do: [
          // The burning comes once, at the end of this round. The ban lasts as long as the hold of the chain does.
          { op: 'grant', to: 'tgt', until: 'roundEnd', rule: { name: "Maelthorn's Chain burns", on: [{ at: 'roundEnd', do: [{ op: 'damage', to: 'self', roll: '2d6', type: 'fire' }] }] } },
          { op: 'grant', to: 'tgt', until: 'ownNextActStart', rule: { name: "Maelthorn's Chain holds", mods: [{ q: 'condImmune', v: 'hidden invisible', if: 'self.immobilized' }] } },
        ],
      }],
    },
    'itm.the-hollow-crowns-edge': {
      on: [{
        at: 'zeroBefore', once: 'round', if: 'self.ap >= 1',
        do: [{ op: 'survive', to: 'self', hp: 1, then: [{ op: 'ap', to: 'self', n: '-self.ap' }] }],
      }],
    },
    'itm.void-weaver': {
      mods: [{ q: 'costNrg', v: -1, if: "(e('kind') == 'power' || e('kind') == 'scroll') && e('trad') == 'arcane'" }],
      on: [{ at: 'checkRolled', once: 'source', may: 'Void-Weaver: reroll the natural 1', if: "e('kind') == 'cast' && e('trad') == 'arcane' && e('nat') == 1", do: [{ op: 'reroll' }] }],
    },
    'itm.the-sevenfold-star': {
      name: 'The Sevenfold Star',
      mods: [RETURNS, { q: 'rangeSet', v: 12, if: 'atk.thrown' }],
      on: [{
        at: 'attackHit', if: "e('crit')",
        do: [
          // The blow may have defeated and removed the target, so its place is what counts.
          { op: 'set', key: 'struck', v: 'tgt.id' },
          { op: 'set', key: 'spot', v: "at('sq:tgt')" },
          { op: 'pickUnits', from: { t: 'unit', who: 'enemy', range: 'global', los: false, n: 2, upTo: true, if: "tgt.id != n('struck') && dist(tgt, n('spot')) <= 3" }, as: 'near', title: 'The Sevenfold Star: up to two other enemies' },
          { op: 'damage', to: '$near', roll: '1d6', type: 'arcane' },
        ],
      }],
    },

    'itm.sunforged-full-plate': {
      name: 'Sunforged Full Plate',
      mods: [{ q: 'resist', v: 'fire holy' }, { q: 'light', v: 4 }],
      aura: [{ r: 4, who: 'enemy', area: true, mods: [{ q: 'condImmune', v: 'hidden' }] }],
    },
    'itm.frostheart-full-plate': {
      name: 'Frostheart Full Plate',
      mods: [{ q: 'resist', v: 'ice' }, { q: 'ignoreTerrain', v: 'ice' }],
      on: [struck({ op: 'cond', to: 'it', c: 'slowed' })],
    },
    'itm.thunderlord-plate': {
      mods: [{ q: 'resist', v: 'lightning arcane' }, { q: 'condImmune', v: 'silenced' }, { q: 'noForced', if: POWER }],
    },
    'itm.nightshroud-armour': {
      mods: [
        { q: 'hideDist', v: 0, if: 'dark(self)' },
        { q: 'av', v: 2, if: 'dark(self)' },
        { q: 'custom', v: 2, if: "e('k') == 'shiftAction' && dark(self)" },
      ],
    },
    'itm.saints-chain-of-glory': {
      mods: [{ q: 'resist', v: 'holy' }, { q: 'condImmune', v: 'cursed' }],
      on: [{ at: 'incoming', once: 'round', if: 'by.undead || by.fiend', do: [{ op: 'mitigate', n: 'all' }] }],
    },
    'itm.archsage-vestments': {
      mods: [
        { q: 'cast', v: 2 },
        { q: 'resist', v: 'all', if: POWER },
        { q: 'check', v: 2, if: "e('kind') != 'dodge' && (e('what') == 'power' || e('what') == 'scroll') && enemy(self, by)" },
      ],
    },
    'itm.adamant-sentinel-plate': { mods: [{ q: 'resist', v: 'blunt' }, ...calm('atk.attack')] },
    'itm.hawkflight-harness': { mods: [{ q: 'fly', v: 12 }, { q: 'condImmune', v: 'prone' }] },

    'itm.dragonlord-bulwark': bulwark('Dragonlord Bulwark', 'fire ice acid'),
    'itm.glory-aegis': bulwark('Glory Aegis', 'holy'),
    'itm.stormkeepers-wall': bulwark("Stormkeeper's Wall", 'lightning arcane'),
    'itm.adamantine-wall': { mods: calm('atk.attack && atk.blocked') },
    'itm.sacred-bulwark-of-saints': {
      mods: [
        { q: 'canBlock', v: ALL_TYPES, if: `${MADE} && ${EVIL}` },
        { q: 'resist', v: 'all', if: `atk.blocked && ${MADE} && ${EVIL}` },
        // `by` is the wielder in their own Casting Check, which resists nothing, also when they are Cursed themselves.
        { q: 'checkAdv', if: `e('kind') != 'dodge' && by != self && (by.undead || by.fiend || by.cursed) && (e('what') == 'power' || e('what') == 'scroll' || e('what') == 'ability' || resists('condition') || ${NEGATIVE})` },
      ],
    },

    'itm.cloak-of-infinite-night': { mods: [PLUS_AV, { q: 'hideDist', v: 0, if: 'dark(self)' }, { q: 'noSpot', if: 'dark(self) && !adj(self, tgt)' }] },
    'itm.mantle-of-the-phoenix': { mods: [PLUS_AV, { q: 'resist', v: 'fire' }], on: [restore('1')] },
    'itm.cloak-of-infernal-embers': burn('Cloak of Infernal Embers', 'fire'),
    'itm.frostcloak-of-immortals': burn('Frostcloak of Immortals', 'ice'),
    'itm.mantle-of-the-stormlord': burn('Mantle of the Stormlord', 'lightning'),
    'itm.cloak-of-divine-life': { mods: [PLUS_AV], on: [restore('2')] },
    'itm.cloak-of-eternity': { mods: [PLUS_AV, { q: 'hpMax', v: 4 }], on: [restore('1')] },

    'itm.witchglass-lenses': { mods: [{ q: 'ignoreCover', if: 'atk.ranged && atk.weapon && dist(self, tgt) <= 8' }] },
  },
} satisfies EffectFile;
