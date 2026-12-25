// The Summons (2.5.1, 8.2). Their statistics, attacks, and universal Special Abilities are read from the data: what is written here is what
// an attack line says beyond its damage. The engine does the Summon Power Standard (5340) itself.
import type { EffectFile, Op, RuleSpec } from '../../src/engine/types.ts';

/** "If it damages a target": what happens to them until the end of the round. */
const rider = (name: string, rule: Omit<RuleSpec, 'name'>, when = 'true'): RuleSpec => ({
  on: [{ at: 'attackDamaged', if: when, do: [{ op: 'grant', to: 'tgt', until: 'roundEnd', rule: { name, ...rule } }] }],
});
/** "Cannot use Reactions until the end of the round. A combatant can be affected by this effect only once per round": the round is noted on them, so that ending the effect early does not open them to it again. */
const hushed = (name: string, key: string): RuleSpec => ({
  on: [{ at: 'attackDamaged', if: `tgt.tally('${key}') != round`, do: [
    { op: 'tally', key, who: 'tgt', to: 'round' },
    { op: 'grant', to: 'tgt', until: 'roundEnd', rule: { name, mods: [{ q: 'noReact' }] } },
  ] }],
});
const pushed: RuleSpec = { on: [{ at: 'attackDamaged', do: [{ op: 'push', to: 'tgt', d: 2, from: 'self' }] }] };
const burn: Op = { op: 'cond', to: 'tgt', c: 'burning' };
const slowed = (name: string): RuleSpec => rider(name, { mods: [{ q: 'speed', v: -2 }] });

const rules: Record<string, RuleSpec> = {
  'mon.summon.infernal-imp.infernal-bolt': { on: [{ at: 'attackDamaged', do: [
    { op: 'if', if: 'tgt.monster', then: [burn], else: [
      { op: 'if', if: 'tgt.hero || tgt.hireling || tgt.summon', then: [{ op: 'check', who: 'tgt', ab: 'SPI', against: 'burning', fail: [burn] }] },
    ] },
  ] }] },
  'mon.summon.rift-hound.bite': hushed('Rift Hound Bite', 'riftBite'),
  'mon.summon.void-djinn.void-rend': { on: [{ at: 'attackDamaged', once: 'round', do: [{ op: 'nrg', to: 'tgt', n: -1 }] }] },
  'mon.summon.sprite.needle': rider('Sprite Needle', { mods: [{ q: 'dmgDis', if: 'atk.attack' }] }, 'dist(self, tgt) <= 6'),
  'mon.summon.burrow-badger.bite': slowed('Burrow Badger Bite'),
  'mon.summon.dire-wolf.bite': slowed('Dire Wolf Bite'),
  'mon.summon.great-hawk.rake': hushed('Great Hawk Rake', 'hawkRake'),
  'mon.summon.thornwight.barbed-club': pushed,
  'mon.summon.bear-guardian.maul': pushed,
  // Printed on the line of the Slam, and true all the time.
  'mon.summon.treant.slam': { name: 'Treant', aura: [{ r: 2, who: 'ally', if: 'self.hero || self.hireling', mods: [{ q: 'av', v: 2 }] }] },
  // One Bite in an activation, its own or another's: once one is made, no other until that activation ends.
  'mon.summon.carrion-hound.bite': { on: [
    ...hushed('Carrion Hound Bite', 'carrionBite').on!,
    { at: 'attackDone', do: [{ op: 'grant', to: 'self', until: 'curActEnd', rule: { name: 'One Bite made', mods: [{ q: 'noAttack' }] } }] },
  ] },
};

export default {
  batch: 'summons',
  source: '3161-7107',
  rules,
} satisfies EffectFile;
