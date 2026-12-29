// Universal Special Abilities of Monsters (9.6), first half. A printed number arrives as v('x'), and a printed die, 1d4, as v('n') and v('x').
// Charge, Fey, Fly, Heavy, Ice Glide, and Keen Senses stand in monsters-basic.ts. docs/EFFECTS.md, "Universal abilities in a Monster's entry", shows the line for each.
import type { EffectFile, Op, RuleSpec } from '../../src/engine/types.ts';

/** The profile, the tags, or the entry of the Monster carries it: nothing is left to say here. */
const plain: RuleSpec = {};

/** 7722, printed as a Special Ability: an activation option in place of the normal attack (7787). */
export const acidSpit = (roll: string, range: number): RuleSpec => ({ acts: [{ id: 'use', cost: {}, target: [{ t: 'unit', who: 'enemy', range }], do: [{ op: 'damage', to: 'tgt', roll, type: 'acid' }] }] });
/** 7724: whatever `do` says, to each enemy (`it`) that enters the Aura of `r` inches or begins their activation in it. */
export const aura = (r: number, l: Op[], x: Omit<Partial<NonNullable<RuleSpec['on']>[number]>, 'at' | 'do'> = {}): NonNullable<RuleSpec['aura']> => [{ r, who: 'enemy', area: true, on: [{ at: 'enters', ...x, do: l }, { at: 'actStart', ...x, do: l }] }];

export default {
  batch: 'universal-1',
  source: '7812-7839',
  rules: {
    'sa.acid-blood': { on: [{ at: 'damaged', after: true, if: "atk.attack && atk.weapon && atk.melee && e('was') > self.hp && self.hp > 0", do: [{ op: 'damage', to: 'by', roll: "(v('n'))d(v('x'))", type: 'acid' }] }] },
    'sa.acid-spit': plain,
    'sa.amphibious': { mods: [{ q: 'ignoreTerrain', v: 'water shallow' }] },
    'sa.aura': plain,
    'sa.beast': plain,
    'sa.blindsight': { mods: [{ q: 'blindsight', v: "v('x')" }] },
    'sa.brachiation': { mods: [{ q: 'ignoreTerrain' }, { q: 'climbFree', v: 'cheap' }] },
    'sa.burrow': { mods: [{ q: 'burrow', v: "v('x')" }] },
    'sa.climb': { mods: [{ q: 'climb', v: "v('x')" }] },
    'sa.construct': { mods: [{ q: 'condImmune', v: 'poisoned bleeding frightened weakened sleeping' }] },
    'sa.darkvision': { mods: [{ q: 'darkvision', v: "v('x')" }] },
    // "As if using Burrow" without a number of its own: at their Speed.
    'sa.earth-glide': { mods: [{ q: 'burrow', v: 0 }, { q: 'custom', if: "e('k') == 'glide'" }] },
    'sa.echolocation': { mods: [{ q: 'blindsight', v: "v('x')", if: '!self.silenced' }] },
    'sa.ethereal-etherealness': { mods: [{ q: 'moveThrough', v: 'thin' }] },
    'sa.evasive': { mods: [{ q: 'defDis', if: 'atk.attack && atk.melee' }] },
    'sa.fearless': { mods: [{ q: 'condImmune', v: 'frightened' }] },
    'sa.fiend': { mods: [{ q: 'condImmune', v: 'poisoned frightened' }, { q: 'resist', v: 'fire' }] },
    // The same as Terror Aura. Blocking Terrain stops both, as it stops an Aura (RC532 7858).
    'sa.frightful-presence': { on: [{ at: 'actStart', who: 'enemy', within: "v('x')", if: "!it.monster && auraTo(self, it, v('x'))", do: [{ op: 'check', who: 'it', ab: 'SPI', against: 'frightened', fail: [{ op: 'cond', to: 'it', c: 'frightened' }] }] }] },
    'sa.immune': plain,
    // RC532 3467: non-magical weapon damage is the blunt, piercing, or slashing damage of an attack without a magical weapon, and no other.
    'sa.incorporeal': { mods: [{ q: 'resist', v: 'blunt piercing slashing', if: 'atk.attack && !atk.magical' }, { q: 'moveThrough', v: 'all' }] },
    // R-170: in Light is wherever Darkness is not.
    'sa.light-aversion': { mods: [{ q: 'dmgDis', if: 'atk.attack && !dark(self)' }] },
    'sa.lycanthrope': { mods: [{ q: 'resist', v: 'blunt piercing slashing', if: "atk.attack && !atk.magical && !atk.trait('silvered')" }] },
  },
} satisfies EffectFile;
