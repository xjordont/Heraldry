// The Monsters of Tomb of the Sunken Kings (13949) and The Sandwyrm's Lair (14017). What the Sandwyrm does under the sand and whom they swallow stands with the scenario, in src/scenarios.
import type { EffectFile } from '../../src/engine/types.ts';
import { onHit } from './universal-2.ts';

const H = 'mon.tomb-herald', W = 'mon.great-sandwyrm';

export default {
  batch: 'scn-sun-drowned-2',
  source: '13973-14055',
  rules: {
    // 13981.
    [`${H}.target-priority`]: { mods: [{ q: 'priority', v: 1, if: "tgt.hero && tgt.busy('sarcophagus')" }] },
    // 13983: the nearest visible enemy, if they are within 6". The data ends the activation and rolls the Recharge.
    [`${H}.desiccating-grasp`]: { acts: [{ id: 'step', cost: {}, target: [{ t: 'unit', who: 'enemy', range: 6, if: "sees(self, tgt) && count('enemies', self, 99, sees(self, it) && dist(self, it) < dist(self, tgt)) == 0" }], do: [
      { op: 'damage', to: 'tgt', roll: '1d6 + apl', type: 'necrotic' },
      { op: 'grant', to: 'tgt', until: 'nextActEnd', rule: { name: 'Desiccating Grasp', mods: [{ q: 'noHeal' }] } },
    ] }] },
    // 13986.
    [`${H}.slam-of-ages`]: onHit([{ op: 'check', who: 'tgt', ab: 'STR', against: 'weakened', fail: [{ op: 'cond', to: 'tgt', c: 'weakened' }] }], `${H}.slam-of-ages`),
    // 13992: "entering or starting an activation in the Aura", which stops at Blocking Terrain (2.7.3). The universal rule (7768) has the start alone, and
    // measures "within the listed range" through walls: the Herald's own is silenced, and both moments stand here.
    [`${H}.terror-aura`]: { name: 'Terror Aura of the Herald', aura: [
      { r: 3, who: 'enemy', area: true, on: (['enters', 'actStart'] as const).map((at) => ({ at, if: '!it.monster', do: [{ op: 'check', who: 'it', ab: 'SPI', against: 'frightened', fail: [{ op: 'cond', to: 'it', c: 'frightened' }] }] })) },
      { r: 3, who: 'enemy', mods: [{ q: 'unaffected', if: "atk.ent == 'sa.terror-aura' && same(by, own)" }], name: 'Terror Aura of the Herald: its measure' },
    ] },
    // 14049.
    [`${W}.bursting-slam`]: onHit([{ op: 'check', who: 'tgt', ab: 'STR', against: 'move', fail: [{ op: 'push', to: 'tgt', d: 2 }] }], `${W}.bursting-slam`),
  },
  numbers: { [`${H}.desiccating-grasp`]: '99: any distance on the battlefield.' },
} satisfies EffectFile;
