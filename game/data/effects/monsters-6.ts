// The Bestiary from the Noxcloth to the Deep Elf Priest. Universal abilities (9.6) are the sa.* rules; only what an entry prints beyond them is here.
import type { EffectFile, Op, RuleSpec, Trigger } from '../../src/engine/types.ts';
import { onHit, swallow } from './universal-2.ts';

const plain: RuleSpec = {};
/** `tgt` passes a STR Check against Poisoned, or suffers it at `d`. */
const venom = (who: string, d: number): Op => ({ op: 'check', who, ab: 'STR', against: 'poisoned', fail: [{ op: 'cond', to: 'tgt', c: 'poisoned', d }] });
/** Lurk, shared by the Troglodyte and the Vrymk: Hidden when Hide would be legal, and the activation goes on. */
const lurk: RuleSpec = { acts: [{ id: 'step', cost: {}, if: '!self.hidden && canHide(self)', do: [{ op: 'hide', who: 'self' }] }] };
/** Transparent: Hidden from the first, whenever they reach the battlefield. */
const begins = (at: 'battleStart' | 'placed'): Trigger => ({ at, if: "!has(self, 'fx.monsters-6.seen')", do: [{ op: 'cond', to: 'self', c: 'hidden' }] });

export default {
  batch: 'monsters-6',
  source: '8783-8959',
  rules: {
    /* ----------------------------------------------------------------- Noxcloth */
    'mon.noxcloth.smother': {
      acts: [{
        // The step itself is not the harm: a Dodge answers the Crush, not the announcement of it.
        id: 'step', cost: {}, harmful: false, target: [{ t: 'unit', who: 'enemy' }],
        do: [
          { op: 'approach', to: 'tgt' },
          { op: 'strike', at: 'tgt', nat: 'mon.noxcloth.crush' },
          { op: 'cond', to: 'tgt', if: "n('hit') > 0", c: 'blinded', until: 'roundEnd' },
        ],
      }],
    },

    /* --------------------------------------------------------------- Troglodyte */
    'mon.troglodyte.lurk': lurk,
    'mon.troglodyte.multi-attack': plain,
    'mon.troglodyte.stench': { aura: [{ r: 1, who: 'enemy', area: true, name: 'Stench', on: [{ at: 'actStart', do: [venom('it', 4)] }] }] },

    /* ------------------------------------------------------- Giant Black Widow */
    'mon.giant-black-widow.web': {
      acts: [{ id: 'step', cost: {}, target: [{ t: 'unit', who: 'enemy', range: 8 }], do: [{ op: 'cond', to: 'tgt', c: 'immobilized' }] }],
    },
    'mon.giant-black-widow.lethal-venom': onHit([venom('tgt', 6)], 'mon.giant-black-widow.bite'),

    /* ---------------------------------------------------------- Gloomspore Jelly */
    'mon.gloomspore-jelly.spore-burst': {
      on: [{ at: 'zeroAfter', do: [{ op: 'check', who: 'others(self, 2)', ab: 'STR', against: 'sleeping', fail: [{ op: 'cond', to: 'tgt', c: 'sleeping' }] }] }],
    },

    /* -------------------------------------------------------- Troglodyte Shaman */
    'mon.troglodyte-shaman.debilitating-hex': {
      acts: [{
        // As with Smother: a Dodge answers the Hex Bolt itself.
        id: 'step', cost: {}, harmful: false, if: '!self.engaged', target: [{ t: 'unit', who: 'enemy', range: 8 }],
        do: [
          { op: 'strike', at: 'tgt', nat: 'mon.troglodyte-shaman.hex-bolt', n: 1 },
          // R-173: until that roll or the end of the round.
          { op: 'grant', to: 'tgt', if: "n('hit') > 0", rule: { name: 'Debilitating Hex', mods: [{ q: 'dmgDis', if: 'atk.attack', once: 'next' }] } },
        ],
      }],
    },

    /* --------------------------------------------------------------- Vault Ooze */
    'mon.vault-ooze.creep-and-engulf': {
      acts: [{ id: 'step', cost: {}, target: [{ t: 'unit', who: 'enemy' }], do: [{ op: 'approach', to: 'tgt' }, { op: 'strike', at: 'tgt', nat: 'mon.vault-ooze.pseudopod' }] }],
    },
    'mon.vault-ooze.engulf': onHit([{ ...swallow('1d6'), if: "count('held', self) == 0" } as Op], 'mon.vault-ooze.pseudopod'),
    // Attacking and damage end Hidden in the core rules, as does Spot. The loss for want of Cover, for a near enemy, and for a Light Source (D-684) is waived.
    'mon.vault-ooze.transparent': {
      mods: [{ q: 'stayHidden', if: "e('kind') == 'cover' || e('kind') == 'near' || e('kind') == 'engaged' || e('kind') == 'light'" }],
      // Being placed again later, by a rule that moves them, is no new beginning.
      on: [begins('battleStart'), begins('placed'), { at: 'hiddenLost', do: [{ op: 'grant', to: 'self', until: 'adventure', rule: 'fx.monsters-6.seen' }] }],
    },
    'fx.monsters-6.seen': { name: 'Once seen' },

    /* -------------------------------------------------------------------- Vrymk */
    'mon.vrymk.lurk': lurk,
    'mon.vrymk.ambush-from-stone': {
      acts: [{
        id: 'step', cost: {}, if: 'self.hidden', target: [{ t: 'unit', who: 'enemy' }],
        do: [{ op: 'approach', to: 'tgt' }, { op: 'strike', at: 'tgt', mods: [{ q: 'dmgAdv' }] }],
      }],
    },
    'mon.vrymk.multi-attack': plain,

    /* ---------------------------------------------------------- Deep Elf Warrior */
    'mon.deep-elf-warrior.hand-crossbow': onHit([venom('tgt', 4)], 'mon.deep-elf-warrior.hand-crossbow'),

    /* ----------------------------------------------------------- Deep Elf Priest */
    'mon.deep-elf-priest.umbral-veil': {
      acts: [{
        id: 'step', cost: {}, target: [{ t: 'area', shape: { burst: 3 }, range: 10, hits: 'enemy' }],
        // "Blocks LOS", without the "to, from, or" of 4215: the narrower reading blocks what passes through, as Fog Bank does, except for a Monster with Superior Darkvision within its range.
        // A Light Source ends it wherever it removes the Darkness (RC532 8951). Whoever is inside has the Cover of the Darkness.
        do: [{ op: 'zone', at: 'area', dark: 'magical', veil: 'night', name: 'Umbral Veil' }],
      }],
    },
    'mon.deep-elf-priest.compelling-word': {
      acts: [{
        id: 'step', cost: {}, if: 'self.engaged', target: [{ t: 'unit', who: 'enemy', range: 'melee', if: 'tgt.hp > 0', rank: 'tgt.maxHp' }], // 1475: a Knocked Out enemy is not Engaged.
        do: [{
          op: 'check', who: 'tgt', ab: 'SPI', against: 'move', fail: [
            { op: 'shift', who: 'tgt', d: 3, away: 'self', straight: true, must: true },
            { op: 'grant', to: 'tgt', rule: { name: 'Compelling Word', mods: [{ q: 'shun', if: 'same(tgt, own)' }] } },
          ],
        }],
      }],
    },
  },
} satisfies EffectFile;
