// The Bestiary from the Basilisk to the Giant Centipede. Universal abilities are the sa.* rules; only what an entry says beyond them stands here.
import type { EffectFile, RuleSpec } from '../../src/engine/types.ts';

const GRUDGE = 'fx.monsters-5.grudge', CLEAVER = 'mon.ashen-revenant.grave-cleaver', DROP = 'mon.vaultfang.drop';
/** A Multi-Attack that only lists its attacks. */
const plain: RuleSpec = {};

export default {
  batch: 'monsters-5',
  source: '8516-8690',
  rules: {
    'mon.basilisk.petrifying-gaze': {
      acts: [{ id: 'step', cost: {}, target: [{ t: 'unit', who: 'enemy', range: 6, rank: '-dist(self, tgt)' }], do: [
        { op: 'check', who: 'tgt', ab: 'SPI', against: 'immobilized stunned',
          fail: [{ op: 'cond', to: 'tgt', c: 'immobilized', until: 'nextActEnd' }],
          fumble: [
            { op: 'cond', to: 'tgt', c: 'stunned', until: 'nextActEnd' },
            { op: 'grant', to: 'tgt', until: 'nextActEnd', rule: { name: 'Petrified', mods: [{ q: 'av', v: 4 }, { q: 'noForced' }] } },
          ] },
      ] }],
    },
    'mon.basilisk.petrifying-blood': {
      on: [{ at: 'damaged', once: 'source', if: 'atk.melee && amount > 0 && self.hp > 0', do: [{ op: 'check', who: 'by', ab: 'STR', against: 'slowed', fail: [{ op: 'cond', to: 'tgt', c: 'slowed', until: 'roundEnd' }] }] }],
    },

    // The one who damaged them last, among their enemies, bears a mark: an ally's blow does not take it away.
    [GRUDGE]: { name: 'Grudge of an Ashen Revenant', stack: true },
    'mon.ashen-revenant.relentless-hunter': {
      acts: [{ id: 'step', cost: {}, target: [{ t: 'unit', who: 'enemy', prefer: `has(tgt, '${GRUDGE}', self) && route(self, tgt)`, rank: '-dist(self, tgt)' }], do: [
        { op: 'approach', to: 'tgt' },
        { op: 'strike', if: 'inReach(self, tgt)', able: true, at: 'tgt' },
      ] }],
    },
    'mon.ashen-revenant.vengeful-rise': {
      tags: ['undying'],
      // The mark of Relentless Hunter stands here because the Monster holds this rule, and an AI Step is only asked for its act.
      on: [{ at: 'damaged', if: 'enemy(self, by) && amount > 0', do: [{ op: 'revoke', to: 'all()', rule: GRUDGE, own: true }, { op: 'grant', to: 'by', until: 'adventure', rule: GRUDGE }] }, { at: 'zeroBefore', once: 'adventure', do: [{ op: 'survive', to: 'self', hp: 1, then: [{ op: 'attack', who: 'self', at: 'choose', with: `atk.ent == '${CLEAVER}'`, free: true }] }] }],
    },

    'mon.iron-golem.multi-attack': plain,
    'mon.iron-golem.immutable': { mods: [{ q: 'resist', v: 'slashing piercing' }] },

    // "Aura 4" with its origin on a point": an area that spreads from one square. The Check covers all of it, so no Dodge (5.5.2).
    'mon.lich.soul-blast': {
      acts: [{ id: 'step', cost: {}, target: [{ t: 'area', shape: { burst: 4 }, range: 18, hits: 'any' }], do: [
        { op: 'check', who: 'area', ab: 'SPI', against: 'necrotic', as: 'ok' },
        { op: 'damage', to: 'area', roll: '5d8', type: 'necrotic', half: 'in($ok, tgt)', noDodge: true },
      ] }],
    },
    'mon.lich.grave-bolt': {
      acts: [{ id: 'step', cost: {}, target: [{ t: 'unit', who: 'enemy', range: 18, rank: '-dist(self, tgt)' }], do: [{ op: 'damage', to: 'tgt', roll: '3d8 + 4', type: 'necrotic' }] }],
    },
    'mon.lich.withering-touch': {
      on: [{ at: 'attackDamaged', if: "atk.ent == 'mon.lich.withering-touch'", do: [{ op: 'table', die: 6, rows: [[6, 6, [{ op: 'cond', to: 'tgt', c: 'cursed' }]]] }] }],
    },

    // Whoever is not directly below (overlapping, distance 0) is no target of theirs: "Drop" may aim at nobody else. Both this and the
    // "they do not activate" of Plummet stand here because the Monster holds this rule.
    'mon.vaultfang.ceiling-ambush': {
      mods: [{ q: 'noSpace' }],
      aura: [{ r: 99, who: 'any', mods: [{ q: 'untargetable', if: 'by == own && dist(own, self) > 0' }] }],
      on: [{ at: 'actStart', if: "count('enemies', self, 0, sees(self, it)) == 0", do: [{ op: 'endAct', who: 'self' }] }],
    },
    'mon.vaultfang.plummet': {
      acts: [{ id: 'step', cost: {}, target: [{ t: 'unit', who: 'enemy', if: 'dist(self, tgt) == 0' }], do: [
        { op: 'strike', at: 'tgt', nat: DROP },
        { op: 'remove', who: 'self', how: 'gone' },
      ] }],
    },
  },
  numbers: { 'mon.vaultfang.ceiling-ambush': '99: at any distance; 0: directly below', 'mon.vaultfang.plummet': '0: directly below' },
} satisfies EffectFile;
