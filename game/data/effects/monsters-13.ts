// The bestiary from the Lizardfolk Shaman to the Hydra (9905-10087): the rest of The Mire.
import type { Ability, CondName, EffectFile, Op } from '../../src/engine/types.ts';
import { onHit, rend, smothers } from './universal-2.ts';

/** `tgt` must pass the Check or suffer the condition, for its own duration or until `until`. */
const must = (ab: Ability, c: CondName, x: { d?: number; until?: 'roundEnd' } = {}): Op[] => [{ op: 'check', who: 'tgt', ab, against: c, fail: [{ op: 'cond', to: 'tgt', c, ...x }] }];

const nearest = '0 - dist(self, tgt)';
/** An allied Lizardfolk below Max HP: with `allies(self, 6, ...)` this is who the Bog Blessing can mend. */
const HURT = "it.tag('lizardfolk') && it.hp < it.maxHp";

export default {
  batch: 'monsters-13',
  source: '9905-10087',
  rules: {
    /* --------------------------------------------------------- Lizardfolk Shaman */
    // "Allied Lizardfolk" is read as another than the Shaman (461). The choice between the two halves is made once, before either has any effect.
    'mon.lizardfolk-shaman.bog-blessing': {
      acts: [{
        id: 'step', cost: {}, if: `count('allies', self, 6, ${HURT}) > 0 || count('enemies', self, 10, sees(self, it)) > 0`,
        do: [{ op: 'if', if: `count('allies', self, 6, ${HURT}) > 0`, then: [
          { op: 'pickUnits', from: { t: 'unit', who: 'ally', range: 6, los: false, unseen: true, if: `tgt.tag('lizardfolk') && tgt.hp < tgt.maxHp && count('allies', self, 6, ${HURT} && it.maxHp - it.hp > tgt.maxHp - tgt.hp) == 0` }, as: 'mend', random: true, title: 'Bog Blessing' },
          { op: 'heal', to: '$mend', roll: '1d6' },
        ], else: [
          { op: 'strike', at: 'nearest(enemies(self, 10, sees(self, it)))', nat: 'mon.lizardfolk-shaman.spirit-bolt' },
          { op: 'cond', to: '$hurt', c: 'weakened', until: 'roundEnd', if: "n('hit') > 0" },
        ] }],
      }],
    },

    /* ------------------------------------------------------------ Miasma Serpent */
    // R-177: an Aura moves with its source (716).
    'mon.miasma-serpent.miasma-cloud': {
      acts: [{ id: 'step', cost: {}, do: [{ op: 'zone', at: 'self', shape: { aura: 3 }, name: 'Miasma Cloud', until: 'ownNextActStart', rule: { name: 'Miasma Cloud', on: [{ at: 'actStart', who: 'enemy', do: [{ op: 'check', who: 'self', ab: 'STR', against: 'poisoned', fail: [{ op: 'cond', to: 'self', c: 'poisoned', d: 4 }] }] }] } }] }],
    },
    'mon.miasma-serpent.lethal-venom': onHit(must('STR', 'poisoned', { d: 6 }), 'mon.miasma-serpent.venomous-bite'),

    /* --------------------------------------------------------------- Swamp Naga */
    'mon.swamp-naga.hexscale': {
      acts: [{
        id: 'step', cost: {}, if: '!self.engaged', target: [{ t: 'unit', who: 'enemy', range: 10, if: 'sees(self, tgt)', rank: nearest }],
        do: [{ op: 'strike', at: 'tgt', nat: 'mon.swamp-naga.venom-spit' }, { op: 'cond', to: '$hurt', c: 'slowed', until: 'roundEnd', if: "n('hit') > 0" }],
      }],
    },
    'mon.swamp-naga.constricting-coils': onHit(must('STR', 'immobilized', { until: 'roundEnd' }), 'mon.swamp-naga.constricting-coils'),

    /* --------------------------------------------------------- Giant Constrictor */
    'mon.giant-constrictor.multi-attack': {},
    'mon.giant-constrictor.constrict': onHit(must('STR', 'immobilized', { until: 'roundEnd' }), 'mon.giant-constrictor.constrict'),
    'mon.giant-constrictor.crushing-coils': { mods: [{ q: 'dmgAdv', if: "atk.ent == 'mon.giant-constrictor.constrict' && tgt.immobilized" }] },

    /* ----------------------------------------------------------- Shambling Mound */
    'mon.shambling-mound.multi-attack': {},
    'mon.shambling-mound.engulf': rend(must('STR', 'immobilized', { until: 'roundEnd' })),

    /* ---------------------------------------------------------------- Swamp Hag */
    'mon.swamp-hag.bog-curse': {
      acts: [{ id: 'step', cost: {}, if: '!self.engaged', target: [{ t: 'unit', who: 'enemy', range: 12, if: 'sees(self, tgt)', rank: nearest }], do: must('SPI', 'cursed') }],
    },
    'mon.swamp-hag.ethereal-step': {
      acts: [{ id: 'step', cost: {}, if: 'self.hp * 2 <= self.maxHp', do: [{ op: 'grant', to: 'self', until: 'roundEnd', rule: 'sa.incorporeal' }, { op: 'approach', to: 'edge', able: true }] }],
    },
    'mon.swamp-hag.claws': onHit([{ op: 'cond', to: 'tgt', c: 'cursed' }], 'mon.swamp-hag.claws'),

    /* ------------------------------------------------------------------ Banshee */
    // The Check covers the whole effect, so nobody Dodges the damage (1655).
    'mon.banshee.death-keen': {
      acts: [{ id: 'step', cost: {}, if: "count('enemies', self, 8, los(self, it)) > 0", do: [
        { op: 'check', who: 'enemies(self, 8, los)', ab: 'SPI', against: 'frightened psychic', as: 'keen' },
        { op: 'damage', to: '$keenFailed', roll: '3d6', type: 'psychic', noDodge: true, sep: false },
        { op: 'cond', to: '$keenFailed', c: 'frightened' },
      ] }],
    },
    'mon.banshee.wailing-touch': onHit(must('SPI', 'frightened'), 'mon.banshee.wailing-touch'),

    /* -------------------------------------------------------------- Swamp Troll */
    'mon.swamp-troll.multi-attack': {},
    'mon.swamp-troll.rend': rend(must('STR', 'bleeding')),
    'mon.swamp-troll.regenerate': smothers('fire acid'),

    /* -------------------------------------------------------------------- Hydra */
    'mon.hydra.multi-attack': { multi: [{ seq: [{ nat: 'mon.hydra.bite', n: 3 }], pick: 'near', spread: 'first' }] },
    'mon.hydra.many-headed': { mods: [{ q: 'ignoreBlind', v: 'dis' }] },
    // The end of forced movement counts too (D-715). Once a round, whichever comes first.
    'mon.hydra.many-headed-snap': { on: (['moveEnd', 'forcedEnd'] as const).map((at) => ({ at, who: 'enemy' as const, within: 'adj' as const, if: "tally('snap', 'unit round') == 0", do: [{ op: 'tally' as const, key: 'snap', n: 1 }, { op: 'attack' as const, who: 'self', at: 'it', with: "atk.ent == 'mon.hydra.bite'", free: true }] })) },
  },
  numbers: { 'mon.swamp-hag.ethereal-step': '2: half', 'mon.shambling-mound.engulf': '2: both attacks', 'mon.swamp-troll.rend': '2: both attacks' },
} satisfies EffectFile;
