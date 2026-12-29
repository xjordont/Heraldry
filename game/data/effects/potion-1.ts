// Potions of Tiers 1 and 2 (7.13). Drinking, applying, or throwing one is [1 AP] (4175), and their effects end with the round (4171).
import type { ActSpec, DmgType, EffectFile, Mod, Op, RuleSpec, TargetSpec } from '../../src/engine/types.ts';

const AP = { ap: 1 };
const use = (op: Op[], target?: TargetSpec[], x: Partial<ActSpec> = {}): ActSpec => ({ id: 'use', cost: AP, ...(target ? { target } : {}), do: op, ...x });
/** A thrown potion: an origin within 6" and LOS, and its Aura on that point (4178). */
const thrown = (aura: number, op: Op[]): ActSpec => use(op, [{ t: 'area', shape: { burst: aura }, range: 6, hits: 'any' }]);
const hurt = (roll: string, type: DmgType): Op => ({ op: 'damage', to: 'area', roll, type });
const rule = (name: string, mods: Mod[]): RuleSpec => ({ name, mods });
/** An effect on somebody until the end of the round. */
const give = (to: string, name: string, mods: Mod[]): Op => ({ op: 'grant', to, rule: rule(name, mods), until: 'roundEnd' });
const self = (name: string, mods: Mod[]): ActSpec => use([give('self', name, mods)]);
/** Whoever drinks a potion that restores HP: the user or one adjacent ally (4176, R-88). */
const PATIENT: TargetSpec = { t: 'unit', who: 'allyOrSelf', if: 'same(self, tgt) || adj(self, tgt)', label: 'Choose yourself, or an adjacent ally' };
const HELD: TargetSpec = { t: 'item', if: "n('held') == 1", label: 'Choose the weapon' };
const held = (if_: string): TargetSpec => ({ t: 'item', if: `n('held') == 1 && ${if_}`, label: 'Choose the weapon' });
const coat = (x: { until?: 'adventure'; uses?: number } = {}): Op => ({ op: 'coat', item: 't0', ...x });

/** 4221: the weather, and the terrain and scenario effects of heat, cold, gas, or smoke. An attack, a Power, or an item is no hazard. */
const WORDS = "tagged('heat') || tagged('cold') || tagged('gas') || tagged('smoke')";
const AMBIENT = `atk.hazard && (atk.weather || ${WORDS})`;
const NEG = 'bleeding blinded burning cursed frightened immobilized poisoned prone silenced sleeping slowed stunned weakened';
const FOUL = '(by.undead || by.fiend)';
const RESIST = ['power', 'scroll', 'ability', ...NEG.split(' ')].map((w) => `resists('${w}')`).join(' || ');

export default {
  batch: 'potion-1',
  source: '4260-4304',
  uses: {
    'pot.t1.acid': thrown(1, [hurt('1d6', 'acid')]),
    'pot.t1.alchemists-fire': thrown(1, [
      hurt('1d4', 'fire'),
      { op: 'grant', to: 'area', until: 'roundEnd', rule: { name: "Alchemist's Fire", on: [{ at: 'roundEnd', do: [{ op: 'damage', to: 'self', roll: '1d4', type: 'fire' }] }] } },
    ]),
    'pot.t1.alchemists-tinder': use(
      [{ op: 'zone', at: 'map', where: "fn('potionLit', $sq, at(t0), 4)", light: true, until: 'nextRoundEnd', name: "Alchemist's Tinder", if: "terrain(at(t0), 'flammable') || fn('potionFlammable', at(t0))" }],
      [{ t: 'point', range: 3, if: "terrain($sq, 'flammable') || fn('potionFlammable', $sq) || fn('potionOil', $sq)", label: 'What to ignite' }],
    ),
    'pot.t1.antitoxin': use([
      { op: 'dispel', of: 'poison', to: 'self', all: true },
      give('self', 'Antitoxin', [{ q: 'immune', v: 'poison' }, { q: 'condImmune', v: 'poisoned' }]),
    ]),
    'pot.t1.cats-eye': self("Cat's Eye", [{ q: 'darkvision', v: 12 }]),
    'pot.t1.flash-pellet': thrown(2, [give('area', 'Flash Pellet', [{ q: 'sight', v: 6 }, { q: 'noUse', v: 'block', if: 'atk.ranged && atk.weapon' }])]),
    'pot.t1.fortifying-powder': self('Fortifying Powder', [{ q: 'noForced', if: "e('kind') == 'push'" }, { q: 'noProne' }, { q: 'condImmune', v: 'prone immobilized' }]),
    'pot.t1.liquid-courage': self('Liquid Courage', [{ q: 'condImmune', v: 'frightened' }]),
    'pot.t1.oil-of-lesser-sharpness': use([coat()], [HELD]),
    // The light stays with the item, whoever holds it and wherever it lies (D-364).
    'pot.t1.oil-of-light': use([{ op: 'custom', fn: 'potionLight', a: { r: 3 } }], [{ t: 'item', if: "$ikey != 'pot.t1.oil-of-light'", label: 'Choose the item or weapon to light' }]),
    'pot.t1.oil-of-arcane-stones': use([coat({ until: 'adventure', uses: 3 })], [held("wpn(n('item'), 'wpn.sling')")]),
    'pot.t1.potion-of-aggression': self('Potion of Aggression', [{ q: 'dmg', v: '1d4', once: 'next', if: 'atk.attack && atk.melee' }]),
    'pot.t1.potion-of-climbing': self('Potion of Climbing', [{ q: 'climbFree', v: 'cheap' }, { q: 'checkAdv', if: "kind == 'climb' && ab == 'STR'" }]),
    'pot.t1.healing-potion': use([{ op: 'heal', to: 't0', roll: '1d6' }], [PATIENT], { harmful: false }),
    'pot.t1.potion-of-poison': self('Potion of Poison', [
      { q: 'dmgType', v: 'poison', once: 'next', if: 'atk.attack && atk.weapon' },
      { q: 'bonusDice', v: '1d6', type: 'poison', once: 'next', if: 'atk.attack && atk.weapon' },
    ]),
    // RC532 4270: without a Check, and for 1" of movement for each 1", as with a Standing Leap.
    'pot.t1.potion-of-springing': self('Potion of Springing', [{ q: 'custom', v: 6, if: "e('k') == 'leap'" }, { q: 'custom', v: 6, if: "e('k') == 'jumpRise'" }]),
    'pot.t1.poison-smoke': thrown(2, [hurt('1d4', 'poison')]),
    'pot.t1.smokestick': use([{ op: 'zone', at: 'self', shape: { aura: 3 }, still: true, cover: true, until: 'roundEnd', name: 'Smokestick' }]),
    'pot.t1.tanglefoot-bag': thrown(1, [{ op: 'check', who: 'area', ab: 'STR', fail: [{ op: 'cond', to: 'tgt', c: 'immobilized', until: 'roundEnd' }] }]),
    'pot.t1.thunderstone': thrown(1, [hurt('1d4', 'lightning'), give('area', 'Thunderstone', [{ q: 'noReact' }])]),

    'pot.t2.acid': thrown(1, [hurt('1d8', 'acid')]),
    'pot.t2.gunpowder': thrown(1, [
      hurt('1d6', 'fire'),
      // What is plainly made of wood (D-368). A living tree is no such thing, an iron door is none, and what has rules of its own (a barricade, a support beam) keeps to them.
      { op: 'terrain', at: 'area', where: "terrain($sq, 'wood cart wagon furniture stakes workbench shelving') || (terrain($sq, 'door') && !terrain($sq, 'iron-door'))", type: 0, h: 0, clear: ['difficult', 'climbable', 'flammable', 'breakable', 'door'] },
      // Wooden objects have an op of their own: they seldom lie on a wooden square, and the ground beneath them does not change.
      { op: 'terrain', at: 'area', where: "fn('potionWood', $sq)", objects: "o('wood')" },
    ]),
    'pot.t2.morning-star': self('Morning Star', [{ q: 'dmg', v: '1d6', type: 'blunt', once: 'next', if: 'atk.attack && atk.melee' }]),
    'pot.t2.oil-of-darkness': use([{ op: 'zone', at: 'self', shape: { aura: 4 }, still: true, dark: 'normal', veil: 'opaque', until: 'nextRoundEnd', name: 'Oil of Darkness' }]),
    'pot.t2.oil-of-flame': use([coat()], [HELD]),
    'pot.t2.oil-of-levitation': use([{ op: 'teleport', who: 'self', d: 3 }]),
    'pot.t2.oil-of-shillelagh': use([coat()], [held("wpn(n('item'), 'melee') && wpn(n('item'), 'blunt')")]),
    'pot.t2.oil-of-slipperiness': use([{
      op: 'zone', at: 'self', shape: { aura: 3 }, still: true, until: 'nextRoundEnd', name: 'Oil of Slipperiness',
      terrain: { tags: ['difficult', 'slippery'] },
      rule: {
        on: [{ at: 'enters', who: 'any', once: 'adventure', do: [
          // The potion's Check takes the place of the ordinary Slippery Terrain Check for this entry (R-93).
          { op: 'custom', fn: 'potionSlipDone' },
          { op: 'slide', to: 'it', d: 2, from: 'point' },
          { op: 'check', who: 'it', ab: 'DEX', fail: [{ op: 'cond', to: 'tgt', c: 'prone' }] },
        ] }],
      },
    }]),
    'pot.t2.pomander-of-warding': use([{ op: 'grant', to: 'self', until: 'roundEnd', rule: {
      name: 'Pomander of Warding',
      mods: [{ q: 'defDis', if: 'atk.attack && (tgt.undead || tgt.fiend)' }, { q: 'checkAdv', if: `${FOUL} && (${RESIST})` }],
      aura: [{ r: 99, who: 'enemy', mods: [{ q: 'checkDis', if: '(self.undead || self.fiend) && (atk.power || atk.scroll || atk.ability) && atk.harmful && atk.at(own)' }] }],
    } }]),
    'pot.t2.potion-of-adaptation': self('Potion of Adaptation', [{ q: 'immune', v: 'all', if: AMBIENT }, { q: 'condImmune', v: NEG, if: `by < 0 && (e('what') == 'weather' || ${WORDS})` }]),
    'pot.t2.potion-of-arcane-armour': self('Potion of Arcane Armour', [{ q: 'av', v: 2 }]),
    'pot.t2.potion-of-fire-breath': use([hurt('1d6', 'fire')], [{ t: 'area', shape: { cone: 4 }, hits: 'any' }]),
    'pot.t2.potion-of-greater-healing': use([{ op: 'heal', to: 't0', roll: '2d6' }], [PATIENT], { harmful: false }),
    'pot.t2.potion-of-growth': self('Potion of Growth', [
      { q: 'dmg', v: 1, if: 'atk.attack && atk.melee' },
      { q: 'reach', v: 3, if: 'atk.attack' },
    ]),
    'pot.t2.potion-of-hill-giants-strength': self("Potion of Hill Giant's Strength", [{ q: 'str', v: 3 }]),
    'pot.t2.potion-of-arcane-strikes': self('Potion of Arcane Strikes', [
      { q: 'dmgType', v: 'arcane', once: 'next', if: 'atk.attack && atk.weapon' },
      { q: 'dmg', v: 2, type: 'arcane', once: 'next', if: 'atk.attack && atk.weapon' },
    ]),
    'pot.t2.potion-of-rampage': use(
      [{ op: 'attack', who: 'self', at: 't0', how: 'melee', with: 'atk.weapon', chain: false }],
      [{ t: 'unit', who: 'enemy', attack: { how: 'melee', with: 'atk.weapon' } }],
    ),
    'pot.t2.potion-of-recklessness': self('Potion of Recklessness', [{ q: 'dmg', v: 2, if: 'atk.attack' }, { q: 'av', v: -2 }]),
    'pot.t2.potion-of-resistance': self('Potion of Resistance', [{ q: 'reduce', type: 'half', once: 'next' }]),
    'pot.t2.potion-of-swimming': self('Potion of Swimming', [{ q: 'swim', v: 8 }]),
  },
  rules: {
    'pot.t1.oil-of-lesser-sharpness': rule('Oil of Lesser Sharpness', [{ q: 'dmg', v: 1 }]),
    'pot.t1.oil-of-arcane-stones': rule('Oil of Arcane Stones', [{ q: 'dmg', v: '1d4', type: 'arcane' }]),
    'pot.t2.oil-of-flame': rule('Oil of Flame', [{ q: 'dmgType', v: 'fire' }, { q: 'dmg', v: '1d4', type: 'fire' }]),
    'pot.t2.oil-of-shillelagh': rule('Oil of Shillelagh', [{ q: 'dmg', v: 2 }]),
  },
  numbers: { 'pot.t2.pomander-of-warding': '99 is no distance of the text: the whole battlefield' },
} satisfies EffectFile;
