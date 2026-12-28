// Permanent special items (7.17). The weapon's dice, type, traits, and requirements are in the data: here is only what its Special Rule adds.
// A rule printed on a weapon speaks only for attacks made with it.
import type { EffectFile, Mod, Op, RuleSpec, Trigger } from '../../src/engine/types.ts';

const onCrit = (...ops: Op[]): Trigger => ({ at: 'attackHit', if: "e('crit')", do: ops });
const onDamage = (...ops: Op[]): Trigger => ({ at: 'attackDamaged', do: ops });
/** `byAny`: the text does not say "with this weapon", so any means count while it is equipped (D-478). */
const thp = (n: number, iff: string, byAny?: true): Trigger => ({ at: 'defeats', if: iff, ...(byAny ? { byAny } : {}), do: [{ op: 'thp', to: 'self', n }] });
const rule = (r: RuleSpec): RuleSpec => r;
const bonus = (v: string, iff: string): Mod => ({ q: 'bonusDice', v, type: 'holy', if: iff });
/** 10.1: the eight directions, clockwise from North. */
const WAYS = ['North', 'North-east', 'East', 'South-east', 'South', 'South-west', 'West', 'North-west'];

export default {
  batch: 'items-2',
  source: '4826-4869',
  rules: {
    'itm.seeker-longbow': rule({ mods: [{ q: 'noDis', v: 'cover' }] }),
    'itm.gorgons-glaive': rule({ on: [onCrit({ op: 'cond', to: 'tgt', c: 'immobilized', until: 'roundEnd' })] }),
    'itm.silvered-sabre': rule({ mods: [{ q: 'dmg', v: 2, if: "tgt.undead || tgt.tag('lycanthrope')" }] }),
    'itm.magehunter-crossbow': rule({ on: [{ at: 'attackDamaged', if: 'tgt.nrg > 0', do: [{ op: 'nrg', to: 'tgt', n: -1 }] }] }),
    'itm.windcaller-spear': rule({ on: [{ at: 'attackDone', do: [{ op: 'shift', who: 'self', d: 1, may: true }] }] }),
    'itm.stonebreaker-pick': rule({ mods: [{ q: 'ignoreAv', v: 2 }] }),
    'itm.sunblade': rule({ mods: [{ q: 'light', v: 4 }, bonus('1d6', 'tgt.undead')] }),
    'itm.frostbrand-flamberge': rule({
      on: [onDamage({ op: 'grant', to: 'tgt', until: 'roundEnd', rule: { name: 'Frostbrand', mods: [
        { q: 'noMove', if: "e('granted') || e('ability')" }, { q: 'noShift', if: "e('granted') || e('ability')" }, { q: 'noTeleport' },
      ] } })],
    }),
    'itm.assassins-hand-crossbow': rule({ on: [{ at: 'attackRolled', if: 'atk.hiddenAtStart', do: [{ op: 'extra', to: 'targets', roll: "fn('items-2.gap')" }] }] }),
    'itm.earthshaker-maul': rule({
      acts: [{ id: 'strike', name: 'Strike the ground', cost: { ap: 1 }, harmful: true, do: [
        { op: 'check', who: 'self + others(self, 2)', ab: 'STR', fail: [{ op: 'cond', to: 'tgt', c: 'prone' }] },
      ] }],
    }),
    'itm.serpents-fangs': rule({ on: [{ at: 'attackDamaged', if: 'tgt.living', do: [{ op: 'cond', to: 'tgt', c: 'poisoned', d: 6 }] }] }),
    'itm.stormcaller-composite-bow': rule({ mods: [{ q: 'ignoreCover' }, { q: 'ignoreCover', v: 'through' }, { q: 'sightFree' }, { q: 'noWeather', type: 'aim', if: "fn('items-2.shooting')" }] }),
    'itm.soulstealer-scythe': rule({ on: [thp(5, 'self.hp > 0', true)] }),
    'itm.meteor-flail': rule({ on: [onCrit({ op: 'damage', to: 'enemies(sq:tgt, 1, !same(it, tgt))', roll: '1d6', type: 'fire', sep: false })] }),
    'itm.blink-dagger': rule({ on: [{ at: 'attackDone', if: 'atk.thrown', do: [{ op: 'teleport', who: 'self', d: 99, near: ['sq:tgt', 'adj'], may: true }] }] }),
    'itm.warlords-battleaxe': rule({ name: "Warlord's Battleaxe", aura: [{ r: 2, who: 'ally', mods: [{ q: 'dmg', v: 1, if: 'atk.attack && atk.melee' }] }] }),
    'itm.keening-rapier': rule({
      on: [{ at: 'attackRolled', if: "e('r') == 1", do: [{ op: 'extra', to: 'targets', roll: 'baseDie' }, { op: 'extra', to: 'targets', roll: 'baseDie' }] }],
    }),
    'itm.sacred-avenger': rule({
      name: 'Sacred Avenger',
      mods: [bonus('2d6', "tgt.fiend || tgt.undead")],
      aura: [{ r: 2, who: 'ally', mods: [{ q: 'checkAdv', type: 'SPI' }] }],
    }),
    'itm.shadow-weaver-greatbow': rule({ on: [onDamage({ op: 'check', who: 'tgt', ab: 'SPI', fail: [{ op: 'cond', to: 'tgt', c: 'sleeping' }] })] }),
    'itm.leviathan-halberd': rule({ on: [{ at: 'attackDamaged', if: 'tgt.inPlay', may: 'Leviathan Halberd: Pull 2"', do: [{ op: 'pull', to: 'tgt', d: 2 }] }] }),
    'itm.volcanic-greathammer': rule({ on: [onCrit({ op: 'grant', to: 'tgt', until: 'adventure', rule: { name: 'Slagged Armour', mods: [{ q: 'av', v: -1, stack: 'none' }] } })] }),
    'itm.ghostblade': rule({ mods: [{ q: 'ignoreResist', v: 'arcane' }] }),
    'itm.time-thief-baselard': rule({ on: [{ at: 'defeats', if: 'enemy(self, tgt)', once: 'act', byAny: true, do: [{ op: 'ap', to: 'self', n: 1 }] }] }),
    'itm.blood-drinker-zweihander': rule({ on: [thp(5, 'tgt.living && self.hp > 0')] }),
    'itm.sky-splitter-pike': rule({
      on: [onCrit({ op: 'choose', title: 'Sky-Splitter Pike: which way does the lightning arc?', opts: WAYS.map((label, i) => ({
        label,
        do: [
          { op: 'area', at: 'tgt', shape: { line: [4, 1] }, dir: i + 1 },
          { op: 'damage', to: 'area', roll: '2d6', type: 'lightning' },
        ] as Op[],
      })) })],
    }),
    'itm.thought-eater-scourge': rule({ on: [{ at: 'attackDamaged', if: 'tgt.nrg > 0', do: [{ op: 'nrg', to: 'tgt', n: -1 }, { op: 'nrg', to: 'self', n: 1 }] }] }),
    'itm.sirrachs-tooth': rule({
      on: [
        // Whoever Dodged is not marked: a successful Dodge leaves the attack no effect on them (16356).
        { at: 'attackRolled', if: '!atk.tm', do: [{ op: 'grant', to: 'targets', until: 'nextActEnd', rule: { name: "Sirrach's Tooth", mods: [{ q: 'noHeal' }] } }] },
        { at: 'defeats', if: 'enemy(self, tgt)', byAny: true, do: [{ op: 'grant', to: 'self', until: 'nextActEnd', rule: { name: "Sirrach's Hunger", mods: [{ q: 'dmgAdv', once: 'next', if: 'atk.attack' }, { q: 'checkAdv', once: 'next' }] } }] },
      ],
    }),
    'itm.mordains-hammer': rule({ mods: [{ q: 'ignoreAv', v: 3 }], on: [onCrit({ op: 'ap', to: 'tgt', n: -1 }, { op: 'cond', to: 'tgt', c: 'prone' })] }),
    'itm.the-sun-eater': rule({
      on: [{ at: 'attackRolled', if: "e('r') == 1", do: [{ op: 'extra', to: 'targets', roll: '1d6', type: 'necrotic' }, { op: 'extra', to: 'targets', roll: '2d10', type: 'holy' }] }],
    }),
  },
  numbers: {
    'itm.sky-splitter-pike': 'the eight directions of 10.1, one of which is chosen',
    'itm.blink-dagger': 'no distance is printed for the teleport: any space adjacent to the target',
  },
} satisfies EffectFile;
