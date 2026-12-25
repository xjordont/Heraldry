// Rules the core sections print themselves, as data for the same machinery: backlash, and the marks it leaves (8.2).
import type { DmgType, EffectFile, RuleSpec } from './types.ts';

const TYPES: DmgType[] = ['acid', 'arcane', 'blunt', 'fire', 'holy', 'ice', 'lightning', 'necrotic', 'piercing', 'poison', 'psychic', 'slashing'];

/** Programs that have no entry of their own. index.ts registers them under these names. */
export const CORE_PROGS: Record<string, import('./types.ts').Op[]> = {
  ...Object.fromEntries(TYPES.map((t) => [`core.backlash.${t}`, [{ op: 'damage', to: 'tgt', roll: "(n('n'))d4", type: t, noDodge: true }]])),
  'core.backlash.whiplash': [{ op: 'damage', to: 'tgt', roll: '1', type: 'psychic', noDodge: true }],
  ...Object.fromEntries(TYPES.map((t) => [`core.spill.${t}`, [{ op: 'zone', at: 'point', shape: { aura: 1 }, rule: spill(t), name: 'Elemental Spill', hazard: true, until: 'roundEnd' }]])),
};
function spill(type: DmgType): RuleSpec {
  return { name: 'Elemental Spill', tags: ['dangerous'], on: [{ at: 'enters', who: 'any', do: [{ op: 'damage', to: 'self', roll: '1d4', type, noDodge: true }] }] };
}
export const CORE: EffectFile = {
  batch: 'core',
  source: '5410-5475',
  rules: {
    'core.harsh-omen': { name: 'Harsh Omen', mods: [{ q: 'check', v: -1, once: 'round' }] },
    'core.mark-of-chaos': { name: 'Mark of Chaos', mods: [{ q: 'castDis', once: 'round' }] },
    'core.sapping-chill': { name: 'Sapping Chill', on: [{ at: 'actStart', do: [{ op: 'ap', to: 'self', n: -1 }, { op: 'revoke', to: 'self', rule: 'core.sapping-chill' }] }] },
  },
};
