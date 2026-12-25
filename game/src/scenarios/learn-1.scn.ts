// The Broken Courier (A.4): the first game.
import type { ScenarioFile } from './types.ts';

const L = 'scn.learn-1';
export default {
  batch: 'learn-1',
  source: '16229-16262',
  scenarios: [{
    id: L,
    rounds: 4,
    deploy: { zones: ['A', 'B'], word: 'short edge' },
    exits: (s) => s.map.zones.x,
    objects: () => [
      { at: 'sat', kind: 'objective', name: 'Dispatch Satchel', carry: `${L}.dispatch-satchel#act.take`, cv: '8', primary: true, x: { here: 1 } },
      { at: 'chest', kind: 'chest', name: 'Treasure Chest', acts: [`${L}.treasure-chest#act.open`] },
    ],
    groups: () => [{ name: 'Dire Wolves', awake: true, guard: 'sat', units: ['w1', 'w2', 'w3', 'w4'].map((at) => ({ m: 'mon.learn.dire-wolf', at })) }],
    judge: {
      out: 'one',
      done: (j) => j.took('sat') === 0,
      ends: (j) => (j.took('sat') >= 0 ? 'The Dispatch Satchel has left the battlefield.' : null),
      winner: (j) => { const w = j.took('sat'); return w < 0 ? null : (w as 0 | 1); },
      // Whoever carries it, then the side with more surviving Heroes.
      tie: (j, side) => (j.bearer('sat')?.side === side ? 100 : 0) + j.left(side).length,
      progress: (j) => j.sides().map((side) => ({ label: 'Coin Value', n: j.worth(side), side })),
    },
    goals: (j, side) => {
      const sat = j.obj('sat'), chest = j.obj('chest'), b = j.bearer('sat');
      return [
        ...(sat && !sat.gone ? [b?.side === side ? { k: 'exit' as const, who: b.id, worth: 8 } : { k: b ? 'deny' as const : 'carry' as const, obj: sat.id, ...(b ? { u: b.id } : {}), worth: 8 }] : []),
        ...(chest && !chest.gone ? [{ k: 'use' as const, obj: chest.id, worth: 1 }] : []),
      ];
    },
  }],
  specs: {
    [`${L}.dispatch-satchel`]: { name: 'Dispatch Satchel', acts: [{ id: 'take', name: 'Pick up the Satchel', cost: { ap: 1 }, harmful: false, if: "fn('mayTake') && !self.engaged", do: [{ op: 'custom', fn: 'pickUp' }] }] },
    [`${L}.treasure-chest`]: { name: 'Treasure Chest', acts: [{ id: 'open', name: 'Open the Chest', cost: { ap: 1 }, harmful: false, if: 'self.hero && !self.engaged', do: [{ op: 'coins', n: 1, why: 'Treasure Chest', kind: 'loot' }, { op: 'custom', fn: 'takeAway' }] }] },
  },
} satisfies ScenarioFile;
