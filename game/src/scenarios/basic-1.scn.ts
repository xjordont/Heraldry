// The Courier's Strongbox (B.6): Basic Mode.
import type { ScenarioFile } from './types.ts';

const B = 'scn.basic-1';
export default {
  batch: 'basic-1',
  source: '17637-17657',
  scenarios: [{
    id: B,
    rounds: 6,
    rules: [`${B}.carrying-treasure`],
    deploy: { zones: ['A', 'B'], word: 'deployment edge' },
    exits: (s, u) => s.map.zones[(s.scen.zone as string[])[u.side] === 'A' ? 'xa' : 'xb'],
    placing: [{ marks: ['e1', 'e2', 'e3'], first: 'loser', what: 'a Monster Entry marker', spot: { min: [['centre', 5], ['entry', 4], ['zone', 0]], max: [['centre', 7]] } }],
    objects: () => [
      { at: 'sb', kind: 'objective', name: 'Strongbox', carry: `${B}.interact#act.take`, cv: '12', primary: true, x: { here: 1, strongbox: 1 } },
      ...['e1', 'e2', 'e3'].map((at) => ({ at, kind: 'entry', name: 'Monster Entry', x: { pass: true } })),
    ],
    prepare: (a) => { ['e1', 'e2', 'e3'].forEach((e, i) => a.add({ at: a.mark(e), key: `s${i + 1}`, kind: 'objective', name: 'Satchel', carry: `${B}.interact#act.take`, cv: '4', x: { here: 1 } })); },
    groups: (a) => {
      const l = a.shuffle([['mon.basic.goblin', 'Goblins'], ['mon.basic.skeleton-warrior', 'Skeleton Warriors'], ['mon.basic.bandit', 'Bandits']]);
      return ['e1', 'e2', 'e3'].map((e, i) => ({ name: l[i][1], units: a.monsters(l[i][0], 4, a.mark(e)) }));
    },
    judge: {
      out: 'one',
      done: (j) => j.took('sb') === 0,
      tie: (j, side) => (j.took('sb') === side ? 1 : 0),
      progress: (j) => j.sides().map((side) => ({ label: 'Score', n: j.worth(side), side })),
    },
    goals: (j, side) => j.objs('objective').filter((o) => !o.gone).map((o) => {
      const b = o.held >= 0 ? j.s.units[o.held] : null;
      return b?.side === side ? { k: 'exit' as const, who: b.id, worth: o.cv ?? 0 } : { k: b ? 'deny' as const : 'carry' as const, obj: o.id, ...(b ? { u: b.id } : {}), worth: o.cv ?? 0 };
    }),
  }],
  specs: {
    [`${B}.interact`]: { name: 'Treasure', acts: [{ id: 'take', name: 'Pick up', cost: { ap: 1 }, harmful: false, if: "fn('mayTake') && !self.engaged && !(fn('objx', 'strongbox') && fn('bearsKey', 'sb'))", do: [{ op: 'custom', fn: 'pickUp' }] }] },
    [`${B}.carrying-treasure`]: { name: 'Carrying the Strongbox', mods: [{ q: 'speed', v: -2, if: "fn('bearsKey', 'sb')" }, { q: 'speedMin', v: 1, if: "fn('bearsKey', 'sb')" }] },
  },
} satisfies ScenarioFile;
