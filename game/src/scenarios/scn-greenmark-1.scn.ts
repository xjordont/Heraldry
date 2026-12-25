// Hunt the Wild Beast (12021). The model for the other Core Scenarios: docs/SCENARIOS.md explains every field.
import type { ScenarioFile } from './types.ts';

const S = 'scn.greenmark-1', BOAR = 'mon.great-forest-boar', FX = 'fx.scn-greenmark-1';
export default {
  batch: 'scn-greenmark-1',
  source: '12021-12087',
  scenarios: [{
    id: S,
    rounds: 8,
    rules: [`${S}.claiming-the-pelt`],
    // 12072: "opposite long battlefield edges, within 6" of their edge".
    deploy: { zones: ['A', 'B'], word: 'long edge' },
    // 12078: in competitive play only the Hero with the Pelt. 12035: in solo and cooperative play "any battlefield edge".
    exits: (s, u) => (s.opts.mode === 'pve' || u.carry.some((i) => s.objs[i].key === 'pelt') ? s.map.zones.x : null),
    // 12043: "3 Treasure Chests (1 Treasure roll with Disadvantage each)".
    objects: () => ['c1', 'c2', 'c3'].map((at) => ({ at, kind: 'chest', name: 'Treasure Chest', rolls: { mode: 'dis' as const } })),
    groups: () => [{ name: 'Great Forest Boar', awake: true, guard: 'wal', units: [{ m: BOAR, at: 'boar', key: 'boar', primary: true }] }],
    random: [{ at: 'g1' }, { at: 'g2' }],
    clock: 'clock.pursuit',
    judge: {
      out: 'one',
      done: (j) => j.took('pelt') === 0,
      lost: (j) => (j.obj('pelt')?.gone && j.took('pelt') < 0 ? 'The Pristine Boar Pelt is lost.' : null),
      ends: (j) => (j.took('pelt') >= 0 ? 'The Pristine Boar Pelt has left the battlefield.' : null),
      winner: (j) => {
        const w = j.took('pelt'), d = j.dealt(0, 'boar') - j.dealt(1, 'boar');
        return w >= 0 ? (w as 0 | 1) : d ? (d > 0 ? 0 : 1) : null;
      },
      // 12083: the consolation prize goes with the damage alone. 12087: after a tie the Coin Value decides, and nothing else is printed.
      prize: (j, w) => { if (!j.pve && w >= 0 && j.took('pelt') < 0 && j.dealt(0, 'boar') !== j.dealt(1, 'boar')) j.pay(w as 0 | 1, 3 * j.coin, 'Most damage to the Great Forest Boar'); },
      tie: () => 0,
      progress: (j) => [
        ...(j.pve ? [{ label: 'The Boar is defeated', n: j.slain('boar') ? 1 : 0, of: 1 }] : j.sides().map((side) => ({ label: 'Damage to the Boar', n: j.dealt(side, 'boar'), side }))),
        ...j.sides().map((side) => ({ label: 'Coin Value', n: j.worth(side), side })),
      ],
    },
    goals: (j, side) => {
      const boar = j.foes('boar')[0], pelt = j.obj('pelt'), b = j.bearer('pelt'), worth = 5 * j.coin;
      return [
        ...(boar && !j.slain('boar') ? [{ k: 'kill' as const, u: boar.id, worth }] : []),
        ...(pelt && !pelt.gone ? [b?.side === side ? { k: 'exit' as const, who: b.id, worth } : { k: b ? 'deny' as const : 'carry' as const, obj: pelt.id, ...(b ? { u: b.id } : {}), worth }] : []),
        ...j.objs('chest').filter((o) => !o.gone).map((o) => ({ k: 'use' as const, obj: o.id, worth: j.coin / 2 })),
      ];
    },
  }],
  specs: {
    [`${S}.claiming-the-pelt`]: {
      name: 'Claiming the Pelt',
      on: [{ at: 'zeroAfter', who: 'any', if: `self.key == '${BOAR}'`, once: 'adventure', do: [{ op: 'object', how: 'place', at: 'sq:self', kind: 'objective', key: 'pelt', name: 'Pristine Boar Pelt', carry: true, cv: '5 * coin', pass: true, x: { primary: 1 } }] }],
    },
    [`${BOAR}.target-priority`]: { mods: [{ q: 'priority', v: 1, if: 'tgt == self.lastHit' }] },
    // "moves at least 4" in a straight line before making a Gore attack in the same activation": in whatever direction, so the Trample counts too.
    [`${BOAR}.ferocious-charge`]: { name: 'Ferocious Charge', on: [{ at: 'moveEnd', if: "self.acting && e('run') >= 4", do: [{ op: 'grant', to: 'self', until: 'curActEnd', rule: { name: 'Ferocious Charge', mods: [{ q: 'dmg', v: '1d6', if: 'atk.attack' }] } }] }] },
    [`${BOAR}.trample`]: {
      name: 'Trample',
      on: [{ at: 'actStart', do: [
        // Enraged Bellow (12062) comes first and turns this Trample.
        { op: 'if', if: `has(self, '${FX}.fury') && !has(self, '${FX}.bellowed')`, then: [
          { op: 'grant', to: 'self', rule: `${FX}.bellowed`, until: 'adventure' },
          { op: 'wake', who: 'all' },
          { op: 'grant', to: 'self', rule: `${FX}.raging`, until: 'curActEnd' },
        ] },
        { op: 'if', if: 'self.primary >= 0 && !self.engaged', then: [
          { op: 'if', if: `has(self, '${FX}.raging')`,
            then: [{ op: 'move', who: 'self', d: 'self.spd', dir: 'random', straight: true, must: true, through: true }],
            else: [{ op: 'move', who: 'self', d: 'self.spd', toward: 'self.primary', straight: true, must: true, through: true }] },
          { op: 'each', of: '$passed', if: 'enemy(self, tgt)', do: [{ op: 'damage', to: 'tgt', roll: '1d8 + apl / 2', type: 'blunt', as: 'hurt' }, { op: 'cond', to: 'tgt', c: 'prone', if: "n('hurt') > 0" }] },
        ] },
      ] }],
    },
    [`${BOAR}.enraged-bellow`]: {
      name: 'Enraged Bellow',
      on: ['damaged' as const, 'lostHp' as const].map((at) => ({ at, if: `self.hp > 0 && self.hp * 4 <= self.maxHp && !has(self, '${FX}.fury')`, do: [{ op: 'grant' as const, to: 'self', rule: `${FX}.fury`, until: 'adventure' as const }] })),
    },
    [`${FX}.fury`]: { name: 'About to Bellow' },
    [`${FX}.bellowed`]: { name: 'Has Bellowed' },
    // Not the name of the ability itself: of two rules with one name on one combatant, one counts.
    [`${FX}.raging`]: { name: 'Bellowing', mods: [{ q: 'dmgAdv', if: 'atk.attack' }] },
    [`${BOAR}.thick-hide`]: { name: 'Thick Hide', mods: [{ q: 'reduce', v: 2, if: 'atk.ranged && atk.weapon' }] },
  },
  numbers: { [`${BOAR}.enraged-bellow`]: '4: a quarter is 25%.', [`${BOAR}.target-priority`]: 'A rank.' },
} satisfies ScenarioFile;
