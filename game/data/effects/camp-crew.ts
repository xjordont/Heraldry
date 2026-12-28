// Specialist Hirelings (11.2.5) and Animal Companions (11.2.6) in battle. Statistics, attacks, shield AD, Reload, and the Beast tag come from the data.
import type { EffectFile, Mod, Op, RuleSpec, Trigger } from '../../src/engine/types.ts';

const custom = (fn: string, a?: Record<string, number>): Op => ({ op: 'custom', fn, ...(a ? { a } : {}) });
/** "Must pass a STR Check or become Prone." */
const falls: Op[] = [{ op: 'check', who: 'tgt', ab: 'STR', against: 'prone', fail: [{ op: 'cond', to: 'tgt', c: 'prone' }] }];
const MINE = 'atk.attack && self.acting';

/** One thing at a time, and nothing to control or to score (15570, 15623). */
const carries: Mod = { q: 'custom', if: "e('k') == 'may:carry'" };
const one: Trigger = { at: 'pickedUp', do: [custom('crewOne')] };

/** What every Animal Companion shares: no Interact (15609), and a new controller when theirs is gone (15639). `spi` is the Min SPI of the profile. */
const pet = (spi: number, x: RuleSpec = {}): RuleSpec => {
  const gone = (at: 'died' | 'removed' | 'extracted'): Trigger => ({ at, who: 'ally', if: 'it == self.maker', after: true, do: [custom('crewHeir', { spi })] });
  return { ...x, mods: [{ q: 'noUse', v: 'interact' }, ...(x.mods ?? [])], on: [gone('died'), gone('removed'), gone('extracted'), ...(x.on ?? [])] };
};
const packHunter: Mod = { q: 'dmgAdv', if: "atk.attack && fn('crewBeset')" };
const savageGrip: Mod = { q: 'dmg', v: 2, if: 'atk.attack && tgt.prone' };
/** D-1080 (owner): the next attack after a straight 4" of this activation, and only that one. */
const RAN = "fn('crewRun') >= 4 && first('act', 'crew.charge')";
const charge: Mod = { q: 'dmg', v: 3, if: `${MINE} && ${RAN}` };
const charged: Trigger = { at: 'attackDone', if: `self.acting && ${RAN}`, do: [custom('crewCharged')] };
const stubborn: Mod = { q: 'forcedOn', v: -1, if: "kind == 'push' && e('d') <= 1" };
/** Any 4" of movement, whether the attack does damage or not. A Dodge avoids it with the attack. */
const pounce: Trigger = { at: 'attackHit', if: 'self.acting && atk.moved >= 4 && adj(self, tgt)', do: falls };

export default {
  batch: 'camp-crew',
  source: '15645-15751',
  rules: {
    // Names nobody by itself: the campaign lays it on the battle, and it reads who commands whom.
    'rule.11-2-5.active-hirelings-and-summon-limits': { name: 'Hirelings', on: [{ at: 'battleStart', who: 'any', do: [custom('crewCommand')] }] },

    /* ---------------------------------------------------- Specialist Hirelings */
    'hire.porter': {
      mods: [{ q: 'noAttack' }, carries, { q: 'noUse', v: 'interact', if: "fn('crewLaden')" }],
      on: [one],
      acts: [{ id: 'drag', name: 'Drag', cost: { ap: 1 }, harmful: false, target: [{ t: 'unit', who: 'hero', range: 'melee', if: 'tgt.knockedOut', label: 'Choose an adjacent Knocked Out Hero' }], do: [{ op: 'slide', to: 't0', d: 2, upTo: true }] }],
    },
    'hire.torchbearer': { mods: [{ q: 'light', v: 3 }] },
    'hire.squire': { name: 'Assist', aura: [{ r: "'adj'", who: 'ally', mods: [{ q: 'av', v: 1, if: 'self.hero' }] }] },
    'hire.sellsword': {},
    'hire.apothecary': { acts: [{ id: 'remedy', name: 'Remedy', cost: { ap: 2 }, harmful: false, target: [{ t: 'unit', who: 'hero', range: 'melee' }], do: [{ op: 'heal', to: 't0', roll: '2' }, { op: 'uncond', to: 't0', c: 'poisoned' }] }] },
    'hire.archer': {
      name: 'Steady Shot',
      mods: [{ q: 'ignoreCover', if: "atk.attack && atk.ranged && first('round', 'crew.shot')" }],
      on: [{ at: 'attackDone', if: 'atk.ranged', do: [custom('crewShot')] }],
    },
    'hire.scout': { mods: [
      { q: 'checkAdv', if: "kind == 'spot' || (kind == 'interact' && (about('sight') || about('search') || about('clue') || about('track') || about('inscription')))" },
      { q: 'checkAdv', type: 'STR', if: "kind == 'climb'" },
    ] },
    'hire.crossbowman': {},
    'hire.guard': {},
    'hire.longbowman': {},
    'hire.alchemist': { acts: [{ id: 'bomb', name: 'Bomb', cost: { ap: 2 }, target: [{ t: 'area', shape: { burst: 2 }, range: 8, hits: 'any' }], do: [{ op: 'damage', to: 'area', roll: '1d6', type: 'fire' }] }] },
    'hire.apprentice': {
      on: [{ at: 'abilityUsed', if: "kind == 'hire.apprentice#act.dart'", do: [custom('crewSpell')] }],
      acts: [{ id: 'dart', name: 'Arcane Dart', cost: { ap: 2, nrg: 0 }, if: "fn('crewCasts')", target: [{ t: 'unit', who: 'any', range: 12 }], do: [{ op: 'damage', to: 't0', roll: '2d4', type: 'arcane' }, custom('crewCast')] }],
    },
    'hire.acolyte': { acts: [{ id: 'heal', name: 'Heal', cost: { ap: 2 }, harmful: false, target: [{ t: 'unit', who: 'hero', range: 6 }], do: [{ op: 'heal', to: 't0', roll: '1d6 + 2' }] }] },
    'hire.mauler': {},
    'hire.priest': { acts: [{ id: 'heal', name: 'Heal', cost: { ap: 2 }, harmful: false, target: [{ t: 'unit', who: 'hero', range: 8 }], do: [{ op: 'heal', to: 't0', roll: '2d6 + 2' }] }] },

    /* ------------------------------------------------------- Animal Companions */
    'pet.pack-mule': pet(2, {
      mods: [carries, { q: 'ignoreTerrain', if: 'self.carrying' }, { q: 'noUse', v: 'hide' }],
      on: [one],
      // The only Interact that a companion has: picking up. Putting down, handing over, and leaving with it are the engine's.
      acts: [{ id: 'bear', name: 'Burden Bearer: pick up', cost: { ap: 1 }, harmful: false, if: '!self.carrying', target: [{ t: 'object', range: 'melee', if: "fn('crewBulky')", label: 'Choose an adjacent objective' }], do: [custom('crewBear')] }],
    }),
    'pet.war-hound': pet(3, { mods: [packHunter], on: [{ at: 'battleStart', do: [{ op: 'move', who: 'self', d: 3 }] }] }),
    'pet.hawk': pet(4, { mods: [{ q: 'fly', v: 10 }, { q: 'checkAdv', if: "kind == 'spot' && tgt.hidden && enemy(self, tgt) && dist(self, tgt) <= 8" }] }),
    'pet.wild-boar': pet(5, { mods: [charge, stubborn], on: [charged] }),
    'pet.venomous-snake': pet(5, {
      mods: [{ q: 'ignoreTerrain' }, { q: 'defDis', if: 'atk.attack && atk.ranged && enemy(self, by) && dist(self, by) > 6' }],
      on: [{ at: 'attackDamaged', do: [{ op: 'cond', to: 'tgt', c: 'poisoned', d: 4 }] }],
    }),
    'pet.dire-wolf': pet(5, { mods: [packHunter], on: [{ at: 'attackDamaged', do: falls }] }),
    'pet.wolverine': pet(6, { mods: [savageGrip, stubborn] }),
    'pet.lynx': pet(6, { on: [pounce] }),
    'pet.leopard': pet(7, { mods: [{ q: 'dmgAdv', if: "atk.attack && fn('crewUnseen')" }], on: [{ at: 'actStart', do: [custom('crewLook')] }, pounce] }),
    'pet.bear': pet(8, { mods: [savageGrip], on: [{ at: 'zeroBefore', once: 'adventure', do: [{ op: 'survive', to: 'self', hp: 1 }] }] }),
    'pet.lion': pet(8, { mods: [charge], on: [{ at: 'attackDamaged', if: `self.acting && ${RAN}`, do: falls }, charged] }),
  },
  numbers: {
    'hire.torchbearer': '3: a Light Source without another size has Aura 3" (781)',
  },
} satisfies EffectFile;
