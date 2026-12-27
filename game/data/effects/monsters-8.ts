// The bestiary from the Tundra Wolf to the White Court Sentinel (9044-9204). Universal abilities (9.6) are the shared sa.* rules: nothing is written for them here.
import type { EffectFile } from '../../src/engine/types.ts';
import { onHit } from './universal-2.ts';

/** R-182: a White Court Monster is one whose printed name begins with White Court, and they alone have the family. */
const COURT = "it.tag('white-court')";

export default {
  batch: 'monsters-8',
  source: '9044-9204',
  rules: {
    'mon.ratkin-warrior.shield-wall': { mods: [{ q: 'av', v: 1, if: "count('allies', self, adj, it.tag('ratkin')) > 0" }] },
    'mon.white-court-guard.shield-wall': { mods: [{ q: 'av', v: 1, if: `count('allies', self, adj, ${COURT}) > 0` }] },

    'mon.ratkin-seer.plague-murmur': {
      acts: [{
        id: 'step', cost: {}, if: '!self.engaged', target: [{ t: 'unit', who: 'enemy', range: 10, rank: '0 - dist(self, tgt)' }],
        do: [{ op: 'strike', at: 'tgt', nat: 'mon.ratkin-seer.frost-hex' }, { op: 'cond', to: 'tgt', c: 'weakened', until: 'roundEnd', if: "n('hit') > 0" }],
      }],
    },

    // Engaged is adjacent, whatever the Reach, and nobody who is Knocked Out is Engaged (1475).
    // The Frostbow extends the Archer's perception to its range (owner, on 9142; 7665).
    'mon.white-court-archer.focused-volley': { mods: [{ q: 'perception', v: 18 }, { q: 'dmgAdv', if: `atk.attack && dist(self, tgt) <= 8 && count('allies', self, 99, ${COURT} && adj(it, tgt)) > 0 && tgt.hp > 0` }] },

    'mon.blackfire-hound.unholy-flame': { mods: [{ q: 'ignoreResist', v: 'fire' }, { q: 'ignoreImmune', v: 'fire' }] },
    // R-175: one unbroken straight run of 4" within one movement, and one hazard, on the last square left.
    'mon.blackfire-hound.ember-trail': {
      on: [{ at: 'moveEnd', if: "e('run') >= 4", do: [{
        op: 'zone', at: '$left', shape: { rect: [1, 1] }, name: 'Ember Trail', until: 'roundEnd', hazard: true,
        rule: { tags: ['dangerous'], on: (['enters', 'moveEnd', 'fell'] as const).map((at) => ({ at, who: 'any' as const, if: `treads(self, '${at}')`, do: [{ op: 'damage' as const, to: 'self', roll: '1d4', type: 'fire' as const }] })) },
      }] }],
    },

    'mon.ice-wraith.frost-touch': onHit([{ op: 'check', who: 'tgt', ab: 'SPI', against: 'slowed', fail: [{ op: 'cond', to: 'tgt', c: 'slowed' }] }], 'mon.ice-wraith.frost-touch'),

    // R-07, 7681: 9195 says "attack", without "if able" (as 8345 does, unlike 8405). When the nearest enemy cannot be attacked, the step is not valid, and the standard script goes on.
    'mon.white-court-sentinel.form-the-line': {
      acts: [{
        id: 'step', cost: {}, target: [{ t: 'unit', who: 'enemy', rank: '0 - dist(self, tgt)', if: `count('allies', self, 3, ${COURT}) == 0 || inReach(self, tgt)` }],
        do: [
          { op: 'approach', to: 'tgt', if: `count('allies', self, 3, ${COURT}) == 0` },
          { op: 'strike', at: 'tgt' },
        ],
      }],
    },
    // "Has not moved during their activation" is asked of their latest activation, so it also holds while others act. A new activation starts unmoved.
    'mon.white-court-sentinel.guardian-stance': {
      on: [
        { at: 'actStart', do: [{ op: 'tally', key: 'stance.moved', n: -1, min: 0 }] },
        // Any change of square, forced movement and teleports included (1359, R-324).
        ...(['moveStep', 'teleported', 'forcedEnd'] as const).map((at) => ({ at, if: 'self.acting', do: [{ op: 'tally' as const, key: 'stance.moved', n: 1, max: 1 }] })),
      ],
      aura: [{ r: 3, who: 'ally', if: "self.tag('white-court') && own.tally('stance.moved') == 0", mods: [{ q: 'av', v: 1 }] }],
    },
  },
  numbers: {
    'mon.white-court-archer.focused-volley': '99: at any distance. 18: the range of the Frostbow (9142)',
    'mon.white-court-sentinel.guardian-stance': '0 and 1: a yes or no',
  },
} satisfies EffectFile;
