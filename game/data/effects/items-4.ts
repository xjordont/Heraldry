// Permanent special items (7.17): 4833 to 4866. A rule counts while the item is equipped.
import type { EffectFile, Mod, Op, RuleSpec, Trigger } from '../../src/engine/types.ts';

const MELEE = 'atk.attack && atk.melee';
/** A further `v` damage of the attack's primary type. */
const meleeDmg = (v: number): Mod => ({ q: 'dmg', v, if: MELEE });
/** At the start of each round, choose a type and be Resistant to it until the round ends. */
const chooseResist = (name: string, types: string[]): Trigger => ({
  at: 'roundStart',
  do: [{ op: 'choose', who: 'self', title: `${name}: choose a damage type`, opts: types.map((t) => ({ label: t, do: [{ op: 'grant', to: 'self', until: 'roundEnd', rule: { name: `${name} (${t})`, mods: [{ q: 'resist', v: t }] } } satisfies Op] })) }],
});
const NO_CRIT: Mod = { q: 'defNoCrit', if: 'atk.attack' };
/** Terrain, weather, a fall, or forced movement (R-133). */
/** A condition that the same effect applies beside forced movement is not caused by it (D-494). */
const OUTSIDE = "e('crash') || e('how') == 'fall' || e('what') == 'terrain' || e('what') == 'weather' || e('what') == 'fall'";
const SHIFT2: Op[] = [{ op: 'shift', who: 'self', d: 2, may: true }];
/** "DEX Checks to escape or avoid Areas of Effect, including Dodge Checks against them." */
const AREA_DEX = "resists('area') || fn('items-4.area')";
const WARD: RuleSpec = {
  name: 'Chime of Ultimate Warding',
  mods: [
    { q: 'av', v: 1 },
    { q: 'checkAdv', if: "kind != 'dodge' && kind != 'cast' && enemy(self, by) && (atk.of('power') || atk.of('scroll') || atk.of('special'))" },
  ],
};

export default {
  batch: 'items-4',
  source: '4833-4866',
  rules: {
    'itm.deadhand-gauntlets': { mods: [{ q: 'tripSize', v: 1 }, { q: 'forcedBy', v: 1, if: "e('ent') == 'act.push' && e('kind') == 'push'" }] },
    'itm.gravebell-gorget': { mods: [{ q: 'defNoRider', once: 'round', if: 'atk.attack && enemy(self, by)' }] },
    'itm.grave-step-anklets': {
      on: [{ at: 'attackDone', if: 'self.acting && atk.weapon && atk.melee', once: 'act', may: 'Shift 1"', do: [{ op: 'shift', who: 'self', d: 1, may: true }] }],
    },
    'itm.cinder-nail-clasp': {
      on: [{ at: 'attackDamaged', if: "atk.weapon && e('crit') && enemy(self, tgt) && tgt.hp > 0 && !tgt.burning", once: 'round', may: 'Cinder-Nail Clasp: give the enemy Burning', do: [{ op: 'cond', to: 'tgt', c: 'burning' }] }],
    },
    'itm.frost-bailiffs-signet': {
      on: [{
        at: 'attackDamaged', if: 'atk.weapon && enemy(self, tgt) && tgt.inPlay', once: 'round', may: 'Push or Pull the enemy 1"',
        do: [{ op: 'choose', who: 'self', title: "Frost Bailiff's Signet", opts: [{ label: 'Push 1"', do: [{ op: 'push', to: 'tgt', d: 1 }] }, { label: 'Pull 1"', do: [{ op: 'pull', to: 'tgt', d: 1 }] }] }],
      }],
    },
    'itm.chime-of-the-quiet-hour': {
      acts: [{ id: 'quiet', name: 'Chime of the Quiet Hour', cost: { ap: 1 }, harmful: true, do: [{ op: 'check', who: 'enemies(self, 4)', ab: 'SPI', fail: [{ op: 'cond', to: 'tgt', c: 'silenced' }] }] }],
    },
    'itm.hanged-mans-knucklebone': { mods: [{ q: 'luckMax', v: 1 }] },
    'itm.wode-iron-pilgrim-badge': { on: [chooseResist('Wode-Iron Pilgrim Badge', ['fire', 'ice', 'lightning'])] },
    'itm.last-tithe-cord': {
      on: [{ at: 'zeroBefore', who: 'ally', within: 6, once: 'adventure', may: 'Last Tithe Cord: this ally remains at 1 HP', do: [{ op: 'survive', to: 'tgt', hp: 1 }] }],
    },
    'itm.boots-of-the-infinite-gale': { mods: [{ q: 'speed', v: 4 }, { q: 'waive', v: 2 }] },
    'itm.ring-of-invincibility': {
      mods: [{ q: 'av', v: 1, if: 'atk.attack' }],
      on: [chooseResist('Ring of Invincibility', ['acid', 'arcane', 'fire', 'ice', 'lightning', 'necrotic', 'poison', 'psychic', 'holy'])],
    },
    'itm.amulet-of-transcendence': { mods: [{ q: 'check', v: 2, type: 'SPI' }, { q: 'checkAdv', type: 'SPI' }] },
    'itm.belt-of-the-titans': { mods: [{ q: 'str', v: 1 }, { q: 'forcedOn', v: -2 }, meleeDmg(1)] },
    'itm.cloak-of-supreme-invisibility': {
      acts: [{ id: 'vanish', name: 'Cloak of Supreme Invisibility', cost: { ap: 1 }, do: [{ op: 'cond', to: 'self', c: 'invisible', until: 'roundEnd' }] }],
    },
    'itm.bracers-of-annihilation': { mods: [meleeDmg(2)] },
    'itm.lenses-of-true-vision': {
      mods: [
        { q: 'ignoreCover' }, { q: 'ignoreCover', v: 'through veil dark' }, { q: 'sightFree' }, { q: 'superDark' }, { q: 'noWeather', type: 'aim' },
        { q: 'seeHidden', if: 'dist(self, tgt) <= 36' }, { q: 'seeInvisible', if: 'dist(self, tgt) <= 36' },
      ],
    },
    'itm.amulet-of-immortality': { mods: [{ q: 'hpMax', v: 5 }, NO_CRIT, { q: 'noRemove' }] },
    'itm.gloves-of-legendary-evasion': {
      mods: [{ q: 'check', v: 4, type: 'DEX', if: AREA_DEX }, { q: 'checkAdv', type: 'DEX', if: AREA_DEX }],
      on: [
        { at: 'actionDone', if: "e('kind') == 'hide' || e('kind') == 'shift'", may: 'Shift 2"', do: SHIFT2 },
        { at: 'checkPassed', if: `ab == 'DEX' && (${AREA_DEX})`, after: true, may: 'Shift 2"', do: SHIFT2 },
      ],
    },
    'itm.lantern-of-ultimate-nullification': {
      acts: [{
        id: 'nullify', name: 'Lantern of Ultimate Nullification', cost: { ap: 1 }, if: "ongoing('power item marks', 18) > 0",
        do: [{ op: 'dispel', of: 'power item marks', within: 18 }, { op: 'uncond', to: 'enemies(self, 8)', c: ['hidden', 'invisible'] }],
      }],
    },
    'itm.chime-of-ultimate-warding': {
      acts: [{
        id: 'ward', name: 'Chime of Ultimate Warding', cost: { ap: 1 },
        do: [{ op: 'each', of: 'allies(self, 10)', do: [{ op: 'grant', to: 'it', rule: WARD, until: 'roundEnd' }, { op: 'uncond', to: 'it', c: 'negative', n: 1 }] }],
      }],
    },
    'itm.brooch-of-supreme-invulnerability': { mods: [NO_CRIT, { q: 'condImmune', v: 'bleeding burning' }] },
    'itm.anklet-of-true-freedom': {
      mods: [{ q: 'ignoreTerrain' }, { q: 'noWeather', type: 'speed' }, { q: 'condImmune', v: 'immobilized', if: OUTSIDE }, { q: 'noProne', if: OUTSIDE }],
    },
    'itm.lenses-of-apex-mastery': {
      mods: [
        { q: 'checkAdv', type: 'INT' }, { q: 'cast', v: 2 },
        // The visual penalties of R-122: those of Darkness, fog, smoke, and weather, but not the Cover that they give.
        { q: 'sightFree' }, { q: 'noWeather', type: 'aim' },
      ],
    },
    'itm.charm-of-epic-luck': { mods: [{ q: 'luckMax', v: 2 }, { q: 'custom', v: 1, if: "e('k') == 'luckAdv'" }] },
    'itm.ring-of-perfect-will': { mods: [{ q: 'condImmune', v: 'frightened sleeping' }, { q: 'immune', v: 'psychic' }] },
    'itm.sash-of-ultimate-mastery': { mods: [{ q: 'cast', v: 1 }, { q: 'castAdv', once: 'round', may: 'Sash of Ultimate Mastery: Advantage on this Casting Check' }] },
    'itm.amulet-of-perfect-endurance': { mods: [{ q: 'noForced' }, { q: 'noProne' }, { q: 'condImmune', v: 'prone bleeding' }, { q: 'noWeather' }] },
    'itm.boots-of-the-limitless-leap': {
      // A Jump of up to 10" needs no Check and costs 1" for each 1" (R-126, RC531 4940); a longer one is an ordinary Jump.
      mods: [{ q: 'custom', if: "e('k') == 'leap'", v: 10 }],
      on: [{
        at: 'moveEnd', if: "e('jump') >= 4",
        do: [{ op: 'grant', to: 'self', until: 'roundEnd', rule: { name: 'Limitless Leap', mods: [{ ...meleeDmg(3), once: 'next' }] } }],
      }],
    },
    'itm.ring-of-absolute-regeneration': { on: [{ at: 'roundEnd', do: [{ op: 'heal', to: 'self', roll: '2' }] }] },
  },
} satisfies EffectFile;
