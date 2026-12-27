// The Bestiary from the Giant Tarantula to the Bugbear: what their entries print beyond the data and the universal abilities of 9.6.
import type { EffectFile } from '../../src/engine/types.ts';
import { onHit } from './universal-2.ts';

export default {
  batch: 'monsters-1',
  source: '7830-7985',
  rules: {
    // 7878. "Engaged" is adjacent to an enemy that is not Knocked Out (1173). The target of each claw is chosen as it strikes (D-655), and then the activation ends. A tie follows 7683, which `nearest` applies to `enemies` alone.
    'mon.beastman.ravage': {
      on: [{ at: 'actStart', if: 'self.engaged', do: [
        { op: 'strike', at: 'nearest(enemies(self, adj, it.hp > 0))', nat: 'mon.beastman.claws', n: 1 },
        { op: 'strike', if: 'self.engaged', at: 'nearest(enemies(self, adj, it.hp > 0))', nat: 'mon.beastman.claws', n: 1 },
        { op: 'endAct', who: 'self' },
      ] }],
    },
    'mon.bandit.dirty-fighting': { mods: [{ q: 'dmg', v: 2, if: 'atk.attack && (tgt.prone || tgt.stunned || tgt.immobilized)' }] },
    'mon.briarling.root-snag': onHit([{ op: 'check', who: 'tgt', ab: 'STR', against: 'slowed', fail: [{ op: 'cond', to: 'tgt', c: 'slowed' }] }], 'mon.briarling.thorn-claws'),
    'mon.briarling.thorn-burst': { on: [{ at: 'zeroAfter', do: [{ op: 'damage', to: 'any(self, adj)', roll: '1d4', type: 'piercing', sep: false }] }] },
    // 7944, R-166: any 4" of movement before the Bite, unless the run was straight and Pounce (9.6) speaks for it.
    'mon.dire-wolf.takedown': {
      on: [{ at: 'attackDamaged', if: "self.acting && atk.ent == 'mon.dire-wolf.bite' && atk.moved >= 4 && run(self, tgt) < 4", do: [
        { op: 'check', who: 'tgt', ab: 'STR', against: 'prone', fail: [{ op: 'cond', to: 'tgt', c: 'prone' }] },
      ] }],
    },
    // 7957. The lowest current HP among the visible enemies with a legal route. Nobody has one: the step is invalid.
    'mon.orc.bloodlust': {
      acts: [{ id: 'step', cost: {}, target: [{ t: 'unit', who: 'enemy', rank: 'low', if: 'route(self, tgt)' }], do: [
        { op: 'approach', to: 'tgt' },
        { op: 'strike', able: true, at: 'tgt' },
      ] }],
    },
    'mon.orc.shield-wall': { mods: [{ q: 'av', v: 1, if: "count('allies', self, adj, it.tag('orc')) > 0" }] },
    'mon.orc.savage-critical': { on: [{ at: 'attackRolled', if: 'atk.attack && atk.melee && atk.crit', do: [{ op: 'extra', to: 'tgt', roll: 'baseDie', base: true }] }] },
    'mon.bugbear.lurk': { acts: [{ id: 'step', cost: {}, if: '!self.hidden && canHide(self)', do: [{ op: 'hide', who: 'self' }] }] },
    'mon.bugbear.ambusher': {
      acts: [{ id: 'step', cost: {}, if: 'self.hidden', target: [{ t: 'unit', who: 'enemy' }], do: [
        // "Into Reach" is their own rule, and need not leave them Engaged (7699, Q10).
        { op: 'approach', to: 'tgt', nat: 'mon.bugbear.morningstar', reach: true },
        { op: 'strike', at: 'tgt', nat: 'mon.bugbear.morningstar', mods: [{ q: 'dmg', v: '1d8', type: 'piercing' }] },
      ] }],
    },
    // Reach (1479): within 2".
    'mon.bugbear.long-limbed': { mods: [{ q: 'reach', v: 2 }] },
  },
  numbers: { 'mon.bugbear.long-limbed': '2: the Reach trait, 1479' },
} satisfies EffectFile;
