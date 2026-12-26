// Pressure Clocks (10.5.7).
import { FNS, OPS } from './clock.ts';
import type { ScenarioFile } from './types.ts';

export default {
  batch: 'clocks',
  source: '14785-14808',
  ops: OPS,
  fns: FNS,
  specs: {
    'clock.collapse': { name: 'Collapse', on: [{ at: 'roundEnd', do: [{ op: 'custom', fn: 'clockCollapse' }] }] },
    // 905: a movement that ends inside it hurts too, wherever it began, and the tag keeps it to once for each movement.
    'fx.clock.rubble': { name: 'Collapse', tags: ['dangerous'], on: ([['enters', 'enters'], ['moveEnd', 'moveEnd'], ['fell', 'lands']] as const).map(([at, how]) => ({ at, who: 'any' as const, ...(at === 'enters' ? { inside: true as const } : {}), if: `treads(self, '${how}')`, do: [{ op: 'damage' as const, to: 'self', roll: '1d6', type: 'blunt' as const, noDodge: true }] })) },
    'clock.swarm': {
      name: 'Swarm',
      mods: [{ q: 'dmg', v: 1, if: "atk.attack && fn('swarmed') && !self.used('round:swarm')" }],
      on: [
        { at: 'roundEnd', do: [{ op: 'custom', fn: 'clockSwarm' }] },
        { at: 'attackDamaged', who: 'any', if: "fn('swarmed')", do: [{ op: 'custom', fn: 'clockSwarmHit' }] },
      ],
    },
    'clock.ritual': {
      name: 'Ritual',
      on: [{ at: 'roundEnd', do: [{ op: 'custom', fn: 'clockRitual' }] }],
      acts: [{ id: 'calm', name: 'Calm the Pressure Ritual', cost: { ap: 2 }, harmful: false, if: 'self.hero', do: [{ op: 'check', who: 'self', ab: ['INT', 'SPI'], pass: [{ op: 'custom', fn: 'clockCalm' }] }] }],
    },
    'clock.pursuit': {
      name: 'Pursuit',
      mods: [{ q: 'dmg', v: "scen('pursuit')", if: "atk.attack && self.side == 2 && !self.used('round:pursuit')" }],
      on: [
        { at: 'roundEnd', do: [{ op: 'custom', fn: 'clockPursuit' }] },
        { at: 'attackDamaged', who: 'any', if: 'self.side == 2', do: [{ op: 'custom', fn: 'clockPursuitHit' }] },
      ],
    },
  },
  numbers: { 'clock.pursuit': '2: the side of the Monsters.' },
} satisfies ScenarioFile;
