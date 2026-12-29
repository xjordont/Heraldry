// Poisons of Tiers 4 and 5 (7.14.1). As in poison-1: `venom` is the damage that joins the attack after mitigation, and `venomed` runs once it has reached HP.
import type { EffectFile, Mod, Op, RuleSpec } from '../../src/engine/types.ts';

const venom = (v: string, type: Mod['type'] = 'poison', cond?: string): Mod => ({ q: 'venom', v, type, ...(cond ? { if: cond } : {}) });
const after = (dmg: Mod[], ...ops: Op[]): RuleSpec => ({ mods: dmg, on: [{ at: 'venomed', do: ops }] });
/** A rule on the target until the end of the round. */
const give = (name: string, mods: Mod[], cond?: string): Op => ({ op: 'grant', to: 'tgt', rule: { name, mods }, until: 'roundEnd', ...(cond ? { if: cond } : {}) });
const until = (dmg: Mod, name: string, ...mods: Mod[]): RuleSpec => after([dmg], give(name, mods));
/** Unconditional loss of all remaining AP. A Monster takes the substitute of 7582 (R-14). */
const NO_AP: Op[] = [{ op: 'ap', to: 'tgt', n: '-tgt.ap', if: '!tgt.monster' }, { op: 'shake', to: 'tgt', if: 'tgt.monster' }];
/** Every ongoing Power, potion, scroll, or Special Ability effect that grants the target a bonus: what is on them, and then the Auras and areas that reach them. */
const STRIP: Op[] = [{ op: 'custom', fn: 'poison3.strip' }];
// What else changes a form or transforms, by its printed name (4266, 4250, 4550).
const BROOD = 'pot.t4.potion-of-broodguard-transformation', GAS = 'pot.t3.potion-of-gaseous-form', MASS = 'scr.arcane.t3.scroll-of-mass-polymorph';
const P4 = 'psn.t4.', P5 = 'psn.t5.';

export default {
  batch: 'poison-3',
  source: '4478-4522',
  rules: {
    [`${P4}basilisk-gall`]: after([venom('1d6')], { op: 'cond', to: 'tgt', c: 'stunned' }, give('Basilisk Gall', [{ q: 'av', v: 4 }, { q: 'noForced' }])),
    [`${P4}chimera-venom`]: { mods: [venom('2d6'), venom('2d6', 'fire')] },
    [`${P4}medusas-breath`]: after([venom('2d8')], give("Medusa's Breath", [{ q: 'sight', v: 2 }]), { op: 'cond', to: 'tgt', c: 'immobilized', until: 'roundEnd' }),
    [`${P4}drakescour-acid`]: { mods: [venom('3d6', 'acid')] },
    // Healing and the end of a condition are no "bonuses".
    [`${P4}nightmare-extract`]: until(venom('3d6'), 'Nightmare Extract', { q: 'noAdv' }, { q: 'noBoon', if: "e('kind') != 'hp' && e('kind') != 'cond'" }),
    [`${P4}corpsefire-ichor`]: { mods: [venom('3d6'), venom('3d6', 'poison', 'tgt.undead || tgt.fiend || tgt.summon')] },
    [`${P4}mournblade-distillate`]: after([venom('3d6')], { op: 'thp', to: 'self', n: 5, if: "e('poison') > 0" }, { op: 'nrg', to: 'self', n: 1, if: "e('poison') > 0" }),
    // The multiplier leaves nothing of any AV, from whatever it comes.
    [`${P4}gorgon-resin`]: until(venom('3d6'), 'Gorgon Resin', { q: 'defAvMult', v: 0 }),
    // "Away" is farther from the attacker than now: the custom question `tether`.
    [`${P4}kraken-venom`]: after([venom('3d6')], { op: 'pull', to: 'tgt', d: 4 }, give('Kraken Venom', [{ q: 'custom', v: 'own', if: "e('k') == 'tether'" }])),
    // "Already" Wounded: not by the Wound of this very blow.
    [`${P4}dire-widow-ichor`]: after([venom('3d6')], {
      op: 'if', if: "tgt.wounds > e('zero')", then: [{ op: 'ap', to: 'tgt', n: '-tgt.ap' }, { op: 'cond', to: 'tgt', c: 'immobilized', until: 'roundEnd' }],
    }),
    // R-105 and R-101: no Power at all, but scrolls. Harmful Powers can still be aimed at them.
    [`${P4}hollow-moon-toxin`]: until(venom('3d6'), 'Hollow Moon Toxin', { q: 'noPower', if: "!e('scroll')" },
      { q: 'untargetable', if: "e('what') == 'power' && !e('harmful')" }),
    [`${P4}emperor-scorpion-venom`]: { mods: [venom('4d6')] },
    // The attacker gains what the target really lost.
    [`${P4}void-leech-sap`]: after([venom('3d6')],
      { op: 'set', key: 'had', v: 'tgt.nrg' }, { op: 'nrg', to: 'tgt', n: '-1d4' }, { op: 'set', key: 'got', v: "n('had') - tgt.nrg" }, { op: 'nrg', to: 'self', n: "n('got')" }),
    [`${P4}pale-queens-kiss`]: after([venom('2d6')], { op: 'wound', to: 'tgt', n: 1, if: "tgt.hero && tgt.wounds > e('zero') && e('poison') > 0" }),
    // R-107.
    [`${P4}grave-orchid-distillate`]: after([venom('3d6')], {
      op: 'if', if: "e('zero')", then: [
        // Who they were, and where they stand, or fell and were removed.
        { op: 'set', key: 'victim', v: 'tgt.id' }, { op: 'set', key: 'fell', v: "at('sq:tgt')" },
        { op: 'pickUnits', from: { t: 'unit', who: 'enemy', range: 'global', los: false, unseen: true, if: "dist(tgt, n('fell')) <= 3 && !same(tgt, n('victim'))" }, as: 'near', title: 'Grave Orchid Distillate: who suffers 1d6 poison damage?' },
        { op: 'damage', to: '$near', roll: '1d6', type: 'poison' },
      ],
    }),
    // The attacks of Monsters are weapon attacks (1497, 1766, R-69, R-131), and that of a Wild Shape Form is none (3221). A Boss pays the penalty of 10165.
    [`${P4}hellmantis-toxin`]: after([venom('4d6')],
      give('Hellmantis Toxin', [{ q: 'gearOff', v: 'hands' }, { q: 'noAttack', if: "self.form != 'tal.druid.wild-shape'" }], '!tgt.boss'),
      give('Hellmantis Toxin', [{ q: 'gearOff', v: 'hands' }, { q: 'noAttack' }], 'tgt.boss')),
    [`${P4}moonwell-corruption`]: after([venom('3d6')], ...STRIP),
    [`${P4}crownbreaker-venom`]: until(venom('4d6'), 'Crownbreaker Venom', { q: 'noContest' }),
    [`${P4}leviathan-black`]: { mods: [venom('4d6'), { q: 'ignoreResist', v: 'poison' }] },
    [`${P4}saintkiller-toxin`]: after([venom('3d8'), venom('1d8', 'poison', "knows(tgt, 'divine') > 0")],
      give('Saintkiller Toxin', [{ q: 'noPower', if: "!e('scroll')" }], "knows(tgt, 'divine') > 0")),

    [`${P5}ichor-of-the-abyss`]: { mods: [venom('5d6')] },
    [`${P5}black-lotus`]: after([venom('3d8')], { op: 'ap', to: 'self', n: 1, if: "e('zero')" }),
    [`${P5}world-serpent-venom`]: until(venom('4d6'), 'World Serpent Venom', { q: 'noMove' }, { q: 'noShift' }, { q: 'noHeal' }, { q: 'noReact' }),
    [`${P5}moonless-kiss`]: after([venom('4d6')], ...NO_AP, ...STRIP),
    // R-106: only the dead cannot be returned to play. What the Injuries Roll restores, and healing, still apply.
    [`${P5}death-angel-ichor`]: after([venom('4d6')], give('Death Angel Ichor', [{ q: 'noRise', if: "fn('poison3.dead', self)" }], "e('zero') && tgt.hero"), { op: 'if', if: "e('zero') && tgt.hero", then: [{ op: 'custom', fn: 'poison3.bury' }] }),
    [`${P5}eclipse-extract`]: until(venom('4d6'), 'Eclipse Extract', { q: 'sight', v: 0 }, { q: 'untargetable', if: "e('kind') == 'ally' && (e('what') == 'power' || e('what') == 'ability' || e('what') == 'scroll' || e('what') == 'item' || e('what') == 'talent')" }),
    [`${P5}void-widow-venom`]: until(venom('5d6'), 'Void Widow Venom', { q: 'gearOff', v: 'armour wards' }, { q: 'av', v: "0 - fn('poison3.av', self)", if: 'self.monster' }),
    [`${P5}godsbane-distillate`]: after([venom('4d8')], { op: 'nrg', to: 'tgt', n: '-tgt.nrg', if: "knows(tgt, 'any') > 0" }),
    [`${P5}grave-kings-bile`]: after([venom('5d6')], { op: 'damage', to: 'enemies(sq:tgt, 2, !same(it, tgt))', roll: '1d6', type: 'poison', sep: false }),
    // As Soulrot Venom: R-101, and the Reactions of abilities are priced out of reach.
    [`${P5}dream-eater-venom`]: {
      mods: [venom('4d6'), { q: 'custom', if: "e('k') == 'venomAdv' && tgt.sleeping" }],
      on: [{ at: 'venomed', do: [give('Dream Eater Venom', [{ q: 'noPower', if: "!e('scroll')" }, { q: 'noUse', v: 'ability' }, { q: 'noAiSteps' },
        { q: 'costAp', v: 99, if: "(e('kind') == 'react' || e('kind') == 'trigger') && fn('poison2.special', e('ent'))" }])] }],
    },
    [`${P5}phoenix-eater-toxin`]: after([venom('4d6')], give('Phoenix-Eater Toxin', [{ q: 'noHeal' }, { q: 'noRise' }]), { op: 'custom', fn: 'poison3.bury' }),
    // R-14: a Monster has no AP "remaining". The penalty is laid first, while the AP can still be read.
    [`${P5}crown-of-flies-resin`]: after([venom('4d6')], {
      op: 'if', if: '!tgt.monster && tgt.ap > 0', then: [give('Crown of Flies Resin', [{ q: 'check', v: -2 }]), { op: 'ap', to: 'tgt', n: -1 }],
    }),
    [`${P5}starless-ichor`]: after([venom('5d6')], { op: 'later', do: [{ op: 'teleport', who: 'self', d: 6, may: true }] }),
    // R-108: `upTo`.
    [`${P5}krakenheart-venom`]: after([venom('5d6')], { op: 'slide', to: 'tgt', d: 6, upTo: true }, give('Krakenheart Venom', [{ q: 'noMove' }, { q: 'noShift' }])),
    [`${P5}false-mercy`]: until(venom('4d6'), 'False Mercy', { q: 'noBoon', if: 'dist(self, by) <= 6' }),
    [`${P5}tomb-sun-elixir`]: { mods: [venom('4d6'), venom('4d6', 'holy', "tgt.undead || tgt.fiend || tgt.celestial")] },
    // Coating dice never explode.
    [`${P5}widowmaker-supreme`]: { mods: [venom('5d6'), venom('2d6', 'poison', 'atk.crit')] },
    [`${P5}oblivion-sap`]: after([venom('5d6')], {
      op: 'choose', title: 'Oblivion Sap: end which effect?', opts: [
        { label: 'Their form', if: "tgt.form != ''", do: [{ op: 'revoke', to: 'tgt', rule: 'form' }] },
        { label: 'Broodguard Transformation', if: `has(tgt, '${BROOD}')`, do: [{ op: 'revoke', to: 'tgt', rule: BROOD }] },
        { label: 'Gaseous Form', if: `has(tgt, '${GAS}')`, do: [{ op: 'revoke', to: 'tgt', rule: GAS }] },
        { label: 'Mass Polymorph', if: `has(tgt, '${MASS}')`, do: [{ op: 'revoke', to: 'tgt', rule: MASS }] },
        { label: 'A Summon or another transformation', if: "fn('poison3.shapes')", do: [{ op: 'dispel', of: 'summon form', to: 'tgt' }] },
      ],
    }),
    [`${P5}neverwake-venom`]: after([venom('4d8')], ...NO_AP, give('Neverwake Venom', [{ q: 'noReact' }])),
    [`${P5}enders-draught`]: after([venom('6d6')], give("Ender's Draught", [{ q: 'noHeal' }]), { op: 'later', do: [{ op: 'wound', to: 'tgt', n: 1, if: "e('zero') && tgt.hero" }] }),
  },
  numbers: {
    [`${P5}dream-eater-venom`]: '99 puts the price of an ability Reaction beyond anybody, which is how "cannot use" is said for Reactions.',
    [`${P5}moonless-kiss`]: 'Loses all remaining AP.',
  },
} satisfies EffectFile;
