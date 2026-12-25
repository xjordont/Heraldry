// Secondary Objectives of the Greenmark (11195). The model is number 12, with several markers, a reward for the party that placed them, and an encounter that comes later.
import type { ScenarioFile } from './types.ts';

const CHIME = 'sec.greenmark.wind-chime-warning-system';
export default {
  batch: 'sec-greenmark',
  source: '11195-11310',
  secondaries: [{
    id: CHIME,
    // 11263: "1d3 Wind Chime markers (1") hanging from trees or ruin features, each at least 4" apart".
    place: [{ key: 'chime', n: '1d3', what: 'a Wind Chime', spot: { on: 'tree ruin', min: [['chime', 4]] }, obj: { kind: 'chime', name: 'Wind Chime', rule: CHIME } }],
    // The Encounter comes once for each chime at most, and only one chime can bring it.
    reserve: 1,
    goals: (j, side) => j.objs('chime').filter((o) => !o.gone && !o.x?.spent && Number((j.s.scen.secOf as Record<string, number>)[CHIME]) !== side).map((o) => ({ k: 'use' as const, obj: o.id, worth: 1 })),
  }],
  specs: {
    [CHIME]: {
      name: 'Wind-Chime Warning System',
      acts: [{ id: 'silence', name: 'Silence the Chime', cost: { ap: 1 }, harmful: false, if: 'self.contests', do: [{ op: 'check', who: 'self', ab: 'DEX', pass: [{ op: 'object', how: 'remove' }] }] }],
      on: [{ at: 'moveEnd', who: 'any', within: 2, if: "e('act') && kind != 'shift'", do: [
        { op: 'ring', kind: 'chime' },
        { op: 'if', if: "o('rang') && !o('spent')",
          // 11268: "On the next later jingle from that chime, roll 1d4 once, then mark that chime as spent".
          then: [{ op: 'object', how: 'set', x: { spent: 1 } }, { op: 'table', die: 4, rows: [[1, 1, [{ op: 'grant', to: 'scenario', v: { at: 'at(obj)' }, rule: { name: 'Wind-Chime Warning System', on: [{ at: 'monsterPhaseStart', once: 'next', do: [
            { op: 'arrive', random: { types: 'beast goblin', maxLvl: 'max(1, apl / 2)' }, at: 'v:at', within: 1, else: [{ op: 'arrive', units: [{ m: 'mon.dire-wolf' }], at: 'v:at', within: 1 }] },
          ] }] } }]], [2, 4, []]] }],
          // 11268: "If any combatant ends a Move": the Move, or the normal movement of a Monster, and nothing that a rule grants. 11267: "due to an enemy Hero", and in solo or cooperative play "caused by a Monster".
          else: [{ op: 'if', if: `(pve && self.monster) || (!pve && self.hero && self.side != fn('rolled', '${CHIME}'))`, then: [
            { op: 'party', side: `fn('rolled', '${CHIME}')`, do: [{ op: 'claim', do: [{ op: 'coins', n: '2 * coin' }, { op: 'object', how: 'set', x: { rang: 1 } }] }] },
          ] }] },
      ] }],
    },
  },
} satisfies ScenarioFile;
