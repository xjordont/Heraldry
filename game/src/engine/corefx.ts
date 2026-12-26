// Rules the core sections print themselves, as data for the same machinery: conditions, lingering injuries (5.8), backlash, and the marks it leaves (8.2).
import type { DmgType, EffectFile, RuleSpec } from './types.ts';

const TYPES: DmgType[] = ['acid', 'arcane', 'blunt', 'fire', 'holy', 'ice', 'lightning', 'necrotic', 'piercing', 'poison', 'psychic', 'slashing'];

/** Programs that have no entry of their own. index.ts registers them under these names. */
export const CORE_PROGS: Record<string, import('./types.ts').Op[]> = {
  ...Object.fromEntries(TYPES.map((t) => [`core.backlash.${t}`, [{ op: 'damage', to: 'tgt', roll: "(n('n'))d4", type: t, noDodge: true }]])),
  'core.backlash.whiplash': [{ op: 'damage', to: 'tgt', roll: '1', type: 'psychic', noDodge: true }],
  ...Object.fromEntries(TYPES.map((t) => [`core.spill.${t}`, [{ op: 'zone', at: 'point', shape: { aura: 1 }, rule: spill(t), name: 'Elemental Spill', hazard: true, until: 'roundEnd' }]])),
};
function spill(type: DmgType): RuleSpec {
  // R-327: whoever is in the air passes above. 905: a movement that ends inside it hurts too, wherever it began, and the tag keeps it to once for each movement.
  return { name: 'Elemental Spill', tags: ['dangerous'], on: ([['enters', 'enters'], ['moveEnd', 'moveEnd'], ['fell', 'lands']] as const).map(([at, how]) => ({ at, who: 'any' as const, ...(at === 'enters' ? { inside: true as const } : {}), if: `treads(self, '${how}')`, do: [{ op: 'damage', to: 'self', roll: '1d4', type, noDodge: true }] })) };
}
export const CORE: EffectFile = {
  batch: 'core',
  source: '1827-1843, 1850-1985, 5410-5475',
  rules: {
    'cond.bleeding': { name: 'Bleeding', on: [{ at: 'actEnd', do: [{ op: 'lose', to: 'self', roll: '2' }] }] },
    'cond.burning': { name: 'Burning', on: [{ at: 'roundEnd', do: [{ op: 'damage', to: 'self', roll: '1', type: 'fire', noDodge: true }] }] },
    'cond.poisoned': { name: 'Poisoned', on: [{ at: 'actEnd', do: [{ op: 'damage', to: 'self', roll: "1d(v('d'))", type: 'poison', noDodge: true }] }] },
    'core.take-item': { name: 'Pick up an item', acts: [{ id: 'take', name: 'Pick up', cost: { ap: 1 }, do: [{ op: 'custom', fn: 'takeItem' }] }] },
    'core.harsh-omen': { name: 'Harsh Omen', mods: [{ q: 'check', v: -1, once: 'next' }] },
    'core.mark-of-chaos': { name: 'Mark of Chaos', mods: [{ q: 'castDis', once: 'next' }] },
    'core.sapping-chill': { name: 'Sapping Chill', on: [{ at: 'actStart', do: [{ op: 'ap', to: 'self', n: -1 }, { op: 'revoke', to: 'self', rule: 'core.sapping-chill' }] }] },
    'core.form': { name: 'Form' },
    'core.swallowed': { name: 'Swallowed', acts: [{ id: 'escape', name: 'Escape', cost: { ap: 1 }, do: [{ op: 'check', who: 'self', ab: ['STR', 'DEX'], pass: [{ op: 'back', who: 'self' }] }] }] },
    // Lingering injuries that last (5.8, 1827 to 1843). The others act once, in the frame `injury`. A Mangled Arm also stows what is illegal: unit.ts `stow`.
    'inj.3': { name: 'Perforated Bowel', mods: [{ q: 'hpMax', v: -4 }] },
    'inj.4': { name: 'Punctured Lung', mods: [{ q: 'apMax', v: -1 }] },
    'inj.5': { name: 'Mangled Arm', mods: [{ q: 'checkDis', type: 'STR' }, { q: 'noShield' }, { q: 'handsMax', v: 1 }] },
    'inj.6': { name: 'Fractured Leg', mods: [{ q: 'speed', v: -2 }, { q: 'speedMin', v: 1 }, { q: 'noShift' }, { q: 'noJump' }, { q: 'checkDis', type: 'DEX' }] },
    'inj.7': { name: 'Cracked Skull', mods: [{ q: 'checkDis', type: 'INT' }, { q: 'checkDis', type: 'SPI' }, { q: 'castDis' }] },
    'inj.8': { name: 'Gouged Eye', mods: [{ q: 'sight', v: 6 }, { q: 'dmgDis', if: 'atk.attack && atk.ranged' }, { q: 'checkDis', if: "e('kind') == 'spot'" }] },
    'inj.9': { name: 'Ruptured Eardrum', mods: [{ q: 'checkDis', if: "e('kind') == 'spot' || e('kind') == 'dodge'" }] },
    'inj.10': { name: 'Concussion', mods: [{ q: 'noReact' }] },
    'inj.11': { name: 'Shattered Collarbone', mods: [{ q: 'dmgDis', if: 'atk.weapon' }] },
    'inj.12': { name: 'Crushed Hand', mods: [{ q: 'noCrit', if: 'atk.weapon' }, { q: 'noExplode', if: 'atk.weapon' }] },
    'inj.13': { name: 'Crushed Windpipe', mods: [{ q: 'nrgMax', v: -3 }, { q: 'attackMax', v: 1 }] },
    'inj.14': { name: 'Ruptured Hamstring', mods: [{ q: 'speedMax', v: 4 }, { q: 'costAp', v: 1, if: "e('kind') == 'stand'" }, { q: 'noJump' }] },
    'inj.15': { name: 'Lacerated', mods: [{ q: 'hpMax', v: -2 }] },
    'inj.16': { name: 'Split Brow', mods: [{ q: 'sight', v: 12 }] },
    'inj.17': { name: 'Broken Ribs', mods: [{ q: 'av', v: -1 }, { q: 'noUse', v: 'push' }] },
    'inj.18': { name: 'Slashed Wrist', mods: [{ q: 'dmg', v: -1, if: 'atk.weapon && (atk.melee || atk.thrown)' }] },
    'inj.19': { name: 'Pierced Thigh', mods: [{ q: 'speed', v: -1 }, { q: 'speedMin', v: 1 }] },
  },
};
