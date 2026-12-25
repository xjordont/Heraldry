// Tier 1 poisons (7.14.1). Applying one is the same for every poison and needs no entry here: the engine adds the button.
// `venom` is the damage that joins the attack after mitigation, and `venomed` runs once that damage has reached HP.
import type { EffectFile, Mod, RuleSpec } from '../../src/engine/types.ts';

const D4: Mod = { q: 'venom', v: '1d4', type: 'poison' };
const D6: Mod = { q: 'venom', v: '1d6', type: 'poison' };
/** A coating whose effect on the target lasts until the end of the round. */
const until = (d: Mod, name: string, rule: Omit<RuleSpec, 'name'>): RuleSpec => ({ mods: [d], on: [{ at: 'venomed', do: [{ op: 'grant', to: 'tgt', rule: { name, ...rule }, until: 'roundEnd' }] }] });

export default {
  batch: 'poison-1',
  source: '4326-4349',
  rules: {
    'psn.t1.basic-venom': { mods: [D4] },
    'psn.t1.bitterroot-sap': until(D4, 'Bitterroot Sap', { mods: [{ q: 'noHeal' }] }),
    'psn.t1.nerve-oil': until(D4, 'Nerve Oil', { mods: [{ q: 'noReact' }] }),
    'psn.t1.spidermilk-venom': until(D4, 'Spidermilk Venom', { mods: [{ q: 'speed', v: -2 }] }),
    'psn.t1.cloudcap-extract': until(D4, 'Cloudcap Extract', { mods: [{ q: 'sight', v: 6 }] }),
    'psn.t1.sicklethorn-resin': until(D4, 'Sicklethorn Resin', { mods: [{ q: 'av', v: -1 }] }),
    'psn.t1.carrion-kiss': until(D4, 'Carrion Kiss', { mods: [{ q: 'check', v: -1 }] }),
    'psn.t1.crowshade-oil': until(D4, 'Crowshade Oil', { mods: [{ q: 'noShift' }] }),
    'psn.t1.feverleaf-essence': until(D4, 'Feverleaf Essence', { mods: [{ q: 'noAdv' }] }),
    'psn.t1.mire-newt-venom': { mods: [D4], on: [{ at: 'venomed', do: [{ op: 'push', to: 'tgt', d: 1 }] }] },
    'psn.t1.rotgut-toxin': { mods: [D6] },
    'psn.t1.salt-widow-venom': until(D6, 'Salt Widow Venom', { mods: [{ q: 'noClimb' }, { q: 'noJump' }] }),
    'psn.t1.ashmoth-dust': {
      mods: [D6],
      on: [{ at: 'venomed', do: [{ op: 'uncond', to: 'tgt', c: ['hidden', 'invisible'] }, { op: 'grant', to: 'tgt', until: 'roundEnd', rule: { name: 'Ashmoth Dust', mods: [{ q: 'light', v: 1 }, { q: 'condImmune', v: 'hidden invisible' }] } }] }],
    },
    'psn.t1.blackbriar-sap': until(D6, 'Blackbriar Sap', { mods: [{ q: 'dmg', v: -2, if: 'atk.attack && atk.melee' }] }),
    'psn.t1.toadspit-extract': until(D6, 'Toadspit Extract', { mods: [{ q: 'noReact' }] }),
    'psn.t1.hookvine-milk': until(D6, 'Hookvine Milk', { mods: [{ q: 'custom', if: "e('k') == 'noAllyMove'" }] }),
    'psn.t1.pale-ichor': until(D6, 'Pale Ichor', { mods: [{ q: 'speed', v: -1 }] }),
    'psn.t1.grave-eel-slime': until(D6, 'Grave Eel Slime', { mods: [{ q: 'noCover' }] }),
    'psn.t1.hagthorn-resin': until(D6, 'Hagthorn Resin', { mods: [{ q: 'noGain', v: 'nrg' }] }),
    'psn.t1.greenadder-venom': { mods: [D6, { q: 'venom', v: 'tgt.wounds', type: 'poison' }] },
  },
} satisfies EffectFile;
