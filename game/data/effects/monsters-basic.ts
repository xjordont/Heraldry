// The model batch for Monsters: the five profiles of the learning and Basic Mode scenarios, the universal abilities that they use, four Monsters
// of the Bestiary whose AI Steps are of different kinds, and a Boss. docs/EFFECTS.md, section 13, explains every form used here.
import type { EffectFile, Op, RuleSpec } from '../../src/engine/types.ts';

/** A Special Ability that is only a tag or a statistic: the profile already carries it. */
const plain: RuleSpec = {};
/** The target of an attack must pass a STR Check or become Prone. */
const falls: Op[] = [{ op: 'check', who: 'tgt', ab: 'STR', against: 'prone', fail: [{ op: 'cond', to: 'tgt', c: 'prone' }] }];

export default {
  batch: 'monsters-basic',
  source: '7726-7774, 7895-7912, 8089-8109, 8375-8394, 10181-10203, 13687-13708, 16220-16225, 17585-17633',
  rules: {
    /* --------------------------------------------------- universal abilities */
    'sa.charge': { mods: [{ q: 'dmg', v: '1d6', if: 'atk.attack && self.acting && run(self, tgt) >= 4', once: 'act' }] },
    'sa.fey': plain,
    'sa.fly': { mods: [{ q: 'fly', v: "v('x')" }] },
    'sa.heavy': { mods: [{ q: 'noForced' }] },
    'sa.ice-glide': { mods: [{ q: 'ignoreTerrain', v: 'ice' }] },
    'sa.keen-senses': { mods: [{ q: 'custom', if: "e('k') == 'keenWake'" }], aura: [{ r: "v('x')", who: 'other', los: true, mods: [{ q: 'condImmune', v: 'hidden' }] }] },
    'sa.nimble': { on: [{ at: 'attackDone', do: [{ op: 'approach', to: 'cover', mode: 'shift', d: 1 }] }] },
    'sa.pack-tactics': { mods: [{ q: 'dmgAdv', if: 'atk.attack && pack(self, tgt)' }] },
    'sa.pounce': {
      mods: [{ q: 'dmgAdv', if: "atk.attack && self.acting && run(self, tgt) >= 4", once: 'act' }],
      on: [{ at: 'attackDone', once: 'act', if: 'self.acting && run(self, tgt) >= 4', do: [{ op: 'if', if: 'atk.dealt > 0', then: falls }] }],
    },
    'sa.small': plain,
    'sa.still-form': {
      mods: [{ q: 'custom', if: "e('k') == 'stillForm'" }],
      on: [{ at: 'actEnd', who: 'enemy', within: 3, if: '!self.awake && los(self, it)', do: [{ op: 'wake', who: 'group' }] }],
    },
    'sa.terror-aura': { on: [{ at: 'actStart', who: 'enemy', within: "v('x')", if: '!it.monster', do: [{ op: 'check', who: 'it', ab: 'SPI', against: 'frightened', fail: [{ op: 'cond', to: 'it', c: 'frightened' }] }] }] },
    'sa.undead': { mods: [{ q: 'condImmune', v: 'poisoned bleeding frightened sleeping' }] },

    /* ------------------------------------------ learning and Basic Mode profiles */
    'mon.learn.dire-wolf.takedown': { on: [{ at: 'attackDamaged', if: "atk.ent == 'mon.learn.dire-wolf.bite'", do: falls }] },
    'mon.basic.bandit.dirty-fighting': { mods: [{ q: 'dmg', v: 2, if: 'atk.attack && (tgt.prone || tgt.stunned || tgt.immobilized)' }] },
    'mon.basic.ogre.sweeping-blow': {
      on: [{ at: 'attackCrit', do: [
        { op: 'set', key: 'struck', v: 'tgt' },
        { op: 'pickUnits', from: { t: 'unit', who: 'other', range: 'melee', los: false, unseen: true, if: "fn('monsters2.swept', self, n('struck'), tgt)" }, as: 'swept', title: 'Sweeping Blow', random: true },
        { op: 'damage', to: '$swept', roll: '1d8', type: 'blunt' },
      ] }],
    },

    /* ------------------------------ Satyr Reveler: a gate, a Check, and an ending */
    'mon.satyr-reveler.lulling-pipes': {
      acts: [{
        id: 'step', cost: {}, if: '!self.engaged', target: [{ t: 'unit', who: 'enemy', range: 8 }],
        do: [{ op: 'check', who: 'tgt', ab: 'SPI', against: 'sleeping', fail: [{ op: 'cond', to: 'tgt', c: 'sleeping' }] }, { op: 'ability', id: 'mon.satyr-reveler.fleet#act.shift', able: true }],
      }],
    },
    'mon.satyr-reveler.fleet': {
      on: [{ at: 'attackDone', do: [{ op: 'ability', id: 'mon.satyr-reveler.fleet#act.shift' }] }],
      acts: [{ id: 'shift', cost: {}, do: [{ op: 'approach', to: 'cover', mode: 'shift', d: 2 }] }],
    },

    /* -------------- Gorebeak Bear: a charge in a straight line, and a Multi-Attack */
    'mon.gorebeak-bear.charging-gore': {
      acts: [{
        id: 'step', cost: {}, target: [{ t: 'unit', who: 'enemy' }],
        do: [{ op: 'approach', to: 'tgt', line: true, full: true }, { op: 'strike', if: 'self.engaged', able: true, at: 'tgt', nat: 'mon.gorebeak-bear.goring-beak', mods: [{ q: 'dmg', v: '1d8', type: 'piercing' }] }],
      }],
    },
    'mon.gorebeak-bear.multi-attack': plain,
    'mon.gorebeak-bear.pin': { on: [{ at: 'attackDamaged', if: 'self.acting && hits(self, tgt) == 2', do: [{ op: 'check', who: 'tgt', ab: 'STR', against: 'immobilized', fail: [{ op: 'cond', to: 'tgt', c: 'immobilized', until: 'roundEnd' }] }] }] },

    /* ----------------- Gargoyle: movement by Fly to somebody chosen by another rule */
    'mon.gargoyle.dive': {
      acts: [{ id: 'step', cost: {}, target: [{ t: 'unit', who: 'enemy', if: '!allyOn(self, tgt)' }], do: [{ op: 'approach', to: 'tgt', mode: 'fly' }, { op: 'strike', at: 'tgt' }] }],
    },
    'mon.gargoyle.multi-attack': plain,

    /* ------------------- Ice Wyrm: a Recharge, an area, and the start of an activation */
    'mon.ice-wyrm.frost-breath': {
      acts: [{ id: 'step', cost: {}, target: [{ t: 'area', shape: { cone: 8 }, hits: 'enemy' }], do: [{ op: 'damage', to: 'area', roll: '2d6 + apl', type: 'ice' }, { op: 'cond', to: 'area', c: 'slowed' }] }],
    },
    'mon.ice-wyrm.multi-attack': plain,
    // 13707: "starts an activation within the Aura", which stops at Blocking Terrain (706, 739). The universal rule (7768) measures "within the listed range"
    // through walls, so the Wyrm's own is silenced, as with the Herald of the Endless Noon (13992).
    'mon.ice-wyrm.terror-aura': { name: 'Terror Aura of the Ice Wyrm', aura: [
      { r: 6, who: 'enemy', area: true, on: [{ at: 'actStart', if: '!it.monster', do: [{ op: 'check', who: 'it', ab: 'SPI', against: 'frightened', fail: [{ op: 'cond', to: 'it', c: 'frightened' }] }] }] },
      { r: 6, who: 'enemy', mods: [{ q: 'unaffected', if: "atk.ent == 'sa.terror-aura' && same(by, own)" }], name: 'Terror Aura of the Ice Wyrm: its measure' },
    ] },
    'mon.ice-wyrm.tail-sweep': {
      on: [{ at: 'actStart', do: [
        { op: 'damage', to: 'enemies(self, 2)', if: 'tgt != self.primary', roll: '1d8 + apl / 2', type: 'blunt', also: [{ roll: 'max(1, apl / 2)', type: 'ice' }], sep: false },
        { op: 'cond', to: 'enemies(self, 2)', if: 'tgt != self.primary', c: 'prone' },
      ] }],
    },

    // A Target Priority is printed only for a Scenario-Specific Monster, and so it stands in the file of the scenario, under the name that the engine looks for:
    // 'mon.great-forest-boar.target-priority': { mods: [{ q: 'priority', v: 1, if: 'tgt == self.lastHit' }] }, in src/scenarios/scn-greenmark-1.scn.ts.

    /* ---- Ancient Void Dragon: a Boss, with a step that ends, one that goes on, a sequence with its own targets, and a ward against conditions */
    'mon.the-ancient-void-dragon.unmaking-breath': {
      acts: [{ id: 'step', cost: {}, target: [{ t: 'area', shape: { cone: 6 }, hits: 'any' }], do: [
        { op: 'damage', to: 'area', roll: '4d8', type: 'necrotic' },
        { op: 'grant', to: 'area', until: 'adventure', rule: { name: 'Unmaking Breath', mods: [{ q: 'hpMax', v: -3 }] } },
      ] }],
    },
    'mon.the-ancient-void-dragon.wingbeat': {
      acts: [{ id: 'step', cost: {}, if: "count('enemies', self, 3) > 0", do: [
        { op: 'check', who: 'enemies(self, 3)', ab: 'STR', against: 'prone', fail: [{ op: 'push', to: 'tgt', d: 3 }, { op: 'cond', to: 'tgt', c: 'prone' }] },
      ] }],
    },
    // Nobody at 0 HP is a target of theirs while they see an enemy who stands, not even when the others are out of reach of an attack (10194, 7749). So they go after those who stand (7705). The cone of the breath counts everybody (7691).
    'mon.the-ancient-void-dragon.multi-attack': { multi: [{ pick: 'near' }], mods: [{ q: 'priority', v: 'never', if: "!e('area') && tgt.hp <= 0 && count('enemiesUp', self, 99, perceives(self, it)) > 0" }] },
    'mon.the-ancient-void-dragon.star-devouring-presence': { on: [{ at: 'actStart', who: 'enemy', within: 12, do: [{ op: 'check', who: 'it', ab: 'SPI', against: 'frightened', fail: [{ op: 'cond', to: 'it', c: 'frightened' }] }] }] },
    'mon.the-ancient-void-dragon.unyielding-will': { mods: [{ q: 'condWard', once: 'round' }] },
  },
  numbers: { 'mon.gorebeak-bear.pin': '2: both attacks', 'mon.the-ancient-void-dragon.multi-attack': '99: at any distance' },
} satisfies EffectFile;
