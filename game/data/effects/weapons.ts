// Weapons, weapon traits, and materials (7.7 to 7.9). Statistics come from the generated data through the adapter,
// and the engine runs the mechanical traits and Masterwork by itself. What is written here is what the data cannot do:
// the materials that change damage.
import type { EffectFile, Mod } from '../../src/engine/types.ts';

/** "Ignore up to 2 AV and deal an additional 2 damage of that attack's primary damage type", against one kind of target. */
const bane = (when: string): { mods: Mod[] } => ({ mods: [{ q: 'ignoreAv', v: 2, if: when }, { q: 'dmg', v: 2, if: when }] });

export default {
  batch: 'weapons',
  source: '3582-3701',
  rules: {
    'mat.adamantine': { mods: [{ q: 'ignoreAv', v: 2 }] },
    'mat.cold-iron': bane('tgt.fey'),
    'mat.sacred': { mods: [{ q: 'bonusDice', v: '1d4', type: 'holy', if: 'tgt.fiend' }] },
    'mat.silvered': bane("tgt.tag('lycanthrope')"),
  },
} satisfies EffectFile;
