// What all classes share (6.13): the Automatic Special Abilities. The rest of the section is in the data, in creation and
// advancement (src/setup/), or in the core rules: the Primary and Off-Hand Weapon, the archetype lists, and Martial NRG.
import type { EffectFile } from '../../src/engine/types.ts';

export default {
  batch: 'class-shared',
  source: '2673-2737',
  rules: {
    // The Parry gets these dice as well (1683): the engine asks every rule with this ledger id about a Parry.
    'cls.martial.martial-supremacy': { mods: [{ q: 'baseDice', v: 1, if: 'atk.weapon' }] },
    'cls.hybrid.martial-supremacy': { mods: [{ q: 'baseDice', v: 1, if: 'atk.weapon && atk.primary' }] },
    'cls.martial.sunder': { mods: [{ q: 'ignoreAv', v: 4, if: 'atk.weapon' }] },
    'cls.caster.caster-supremacy': { mods: [{ q: 'baseDice', v: 1, if: 'atk.power && atk.tier == 0' }] },
    // The Primary Casting Score of the Ranger and the Paladin is SPI, and that of the Trickster INT (6.13).
    'cls.hybrid.1-primary-casting-score': {
      mods: [{ q: 'spi', v: 1, if: "self.cls == 'cls.ranger' || self.cls == 'cls.paladin'" }, { q: 'int', v: 1, if: "self.cls == 'cls.trickster'" }],
    },
    'cls.caster.4-max-nrg': { mods: [{ q: 'nrgMax', v: 4 }] },
  },
} satisfies EffectFile;
