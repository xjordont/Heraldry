// The Bestiary from the Blackwater Wight to Captain Veyr of the Forsaken, without the Ancient Void Dragon (monsters-basic). Universal abilities (9.6) are the
// shared `sa.*` rules; only what an entry adds stands here. A Boss's Relentless Assault and substitutes (10157 to 10200) are the engine's.
import type { EffectFile, Op, RuleSpec } from '../../src/engine/types.ts';
import { acidSpit } from './universal-1.ts';
import { onHit, swallow } from './universal-2.ts';

const plain: RuleSpec = {};
const nearOnly: RuleSpec = { multi: [{ pick: 'near' }] };
/** "At the start of this Monster's activation, roll 1d6. On a 6, ..." */
const onSix = (l: Op[]): RuleSpec => ({ on: [{ at: 'actStart', do: [{ op: 'table', die: 6, rows: [[6, 6, l]] }] }] });
/** 2.7: a Check halves one damage roll that everybody within reach shares. */
const wave = (who: string, ab: 'SPI' | 'STR', roll: string, type: 'necrotic' | 'poison'): Op[] => [
  { op: 'check', who, ab, as: 'ok' },
  { op: 'damage', to: who, roll, type, half: 'in($ok, tgt)', sep: false },
];
/** A step that places Created Monsters (9.5), once per adventure, within so many inches. */
const calls = (key: string, n: number, range: number, more: Op[] = [], x: { if?: string } = {}): RuleSpec => ({ acts: [{ id: 'step', cost: {}, limit: 'adventure', ...x, do: [{ op: 'summon', key, n, range }, ...more] }] });
const SCORCHED = 'fx.monsters-14.scorched';
const HAMMER = 'mon.the-last-colossus.ruin-hammer';

export default {
  batch: 'monsters-14',
  source: '10089-10316',
  rules: {
    /* ------------------------------------------------------ Blackwater Wight */
    'mon.blackwater-wight.grave-tide': calls('mon.zombie', 1, 4),
    // Each wound adds to the last, so the copies stack.
    'mon.blackwater-wight.drowned-blade': onHit([{ op: 'grant', to: 'tgt', until: 'adventure', v: { n: 'amount' }, rule: { name: 'Drowned Blade', stack: true, mods: [{ q: 'hpMax', v: "0 - v('n')" }] } }], 'mon.blackwater-wight.drowned-blade'),

    /* ------------------------------------------------------------ Mire Titan */
    'mon.mire-titan.drag-under': {
      acts: [{ id: 'step', cost: {}, do: [
        { op: 'strike', nat: 'mon.mire-titan.tentacle', n: 3, pick: 'near', prefer: "fn('monsters-14.drag', self, tgt)", spread: 'first' },
        { op: 'strike', nat: 'mon.mire-titan.bite', n: 1, able: true },
      ] }],
    },
    'mon.mire-titan.multi-attack': plain,
    'mon.mire-titan.tentacle': onHit([{ op: 'check', who: 'tgt', ab: 'STR', fail: [{ op: 'pull', to: 'tgt', d: 2 }, { op: 'cond', to: 'tgt', c: 'immobilized', until: 'roundEnd' }] }], 'mon.mire-titan.tentacle'),
    'mon.mire-titan.swallow-whole': onHit([{ op: 'if', if: "tgt.immobilized && count('held', self) == 0", then: [{ op: 'check', who: 'tgt', ab: 'STR', fail: [swallow('2d6')] }] }], 'mon.mire-titan.bite'),

    /* ---------------------------------------------------------- Black Dragon */
    'mon.black-dragon.acid-breath': {
      acts: [{ id: 'step', cost: {}, target: [{ t: 'area', shape: { line: [14, 1] }, hits: 'any' }], do: [{ op: 'damage', to: 'area', roll: '4d8', type: 'acid' }] }],
    },
    'mon.black-dragon.multi-attack': plain,
    'mon.black-dragon.acid-spit': acidSpit('2d6', 8),

    /* ------------------------------------------- The Hollow Crown, a Boss */
    'mon.the-hollow-crown-of-the-ashlands.command-the-forsaken': calls('mon.forsaken-knight', 2, 6, [], { if: "count('allies', self, 8, it.undead) < 3" }),
    'mon.the-hollow-crown-of-the-ashlands.imperial-verdict': {
      acts: [{ id: 'step', cost: {}, target: [{ t: 'unit', who: 'enemy', range: 12 }], do: [
        { op: 'check', who: 'tgt', ab: 'SPI', against: 'weakened', fail: [
          { op: 'object', how: 'drop', of: 'carried', to: 'tgt', if: "o('goal')" },
          { op: 'grant', to: 'tgt', until: 'adventure', rule: { name: 'Imperial Verdict', on: [{ at: 'actStart', once: 'next', do: [{ op: 'ap', to: 'self', n: -1 }] }] } },
          { op: 'cond', to: 'tgt', c: 'weakened', until: 'roundEnd' },
        ] },
      ] }],
    },
    'mon.the-hollow-crown-of-the-ashlands.withering-sceptre': onHit([{ op: 'cond', to: 'tgt', c: 'cursed' }], 'mon.the-hollow-crown-of-the-ashlands.withering-sceptre'),
    'mon.the-hollow-crown-of-the-ashlands.crown-of-dust': onSix(wave('enemies(self, 10, los)', 'SPI', '2d8', 'necrotic')),
    'mon.the-hollow-crown-of-the-ashlands.faceless-dread': { aura: [{ r: 6, who: 'enemy', area: true, on: [{ at: 'actStart', do: [{ op: 'check', who: 'it', ab: 'SPI', against: 'frightened', fail: [{ op: 'cond', to: 'it', c: 'frightened' }] }] }] }] },

    /* -------------------------------------------- The Last Colossus, a Boss */
    // Somebody already beside them is not moved toward, and nobody is "passed" by a Monster that does not move.
    'mon.the-last-colossus.seismic-stride': {
      acts: [{ id: 'step', cost: {}, if: '!self.engaged', target: [{ t: 'unit', who: 'enemy' }], do: [
        { op: 'approach', to: 'tgt' },
        { op: 'damage', to: '$passed', roll: '2d6', type: 'blunt' },
        { op: 'cond', to: '$passed', c: 'prone' },
      ] }],
    },
    'mon.the-last-colossus.multi-attack': nearOnly,
    'mon.the-last-colossus.sweeping-devastation': onSix([{ op: 'grant', to: 'self', until: 'actEnd', rule: { name: 'Sweeping Devastation', on: [{ at: 'attackCrit', once: 'next', if: `atk.ent == '${HAMMER}'`, do: [{ op: 'damage', to: 'others(tgt, adj, it != self)', roll: '2d6', type: 'blunt', sep: false }] }] } }]),
    // A hazard or the ground is no combatant, and is not halved.
    'mon.the-last-colossus.siege-frame': { mods: [{ q: 'resist', v: 'all', if: 'by >= 0 && by.lvl <= 4' }] },

    /* -------------------------------------- Avatar of the Old Growth, a Boss */
    'mon.avatar-of-the-old-growth.awaken-the-grove': calls('mon.briarling', 2, 8),
    'mon.avatar-of-the-old-growth.entangling-field': {
      acts: [{ id: 'step', cost: {}, do: [
        // R-184: only Open and Cover Terrain take the tag. "Within 6"" is a distance and no Aura, so a wall between does not matter.
        { op: 'terrain', at: 'map', where: "dist($sq, self) <= 6 && terrain($sq, 'open cover')", add: ['difficult'], until: 'roundEnd' },
        // The ground needs no target, so the step is valid also when every visible enemy is Immobilized.
        { op: 'check', who: 'nearest(enemies(self, 99, perceives(self, it) && !it.immobilized))', ab: 'STR', against: 'immobilized', fail: [{ op: 'cond', to: 'tgt', c: 'immobilized' }] },
      ] }],
    },
    'mon.avatar-of-the-old-growth.multi-attack': { multi: [{ prefer: '!tgt.immobilized' }] },
    'mon.avatar-of-the-old-growth.impaling-root': onHit([{ op: 'check', who: 'tgt', ab: 'STR', against: 'immobilized', fail: [{ op: 'cond', to: 'tgt', c: 'immobilized', until: 'roundEnd' }] }], 'mon.avatar-of-the-old-growth.impaling-root'),
    'mon.avatar-of-the-old-growth.strangling-spores': onSix(wave('enemies(self, 6)', 'STR', '2d8', 'poison')),
    'mon.avatar-of-the-old-growth.verdant-regeneration': {
      on: [
        { at: 'damaged', if: "in(e('types'), 'fire') || in(e('types'), 'acid')", do: [{ op: 'grant', to: 'self', until: 'adventure', rule: SCORCHED }] },
        { at: 'monsterPhaseStart', do: [
          { op: 'heal', to: 'self', roll: '6 * scale', if: `!has(self, '${SCORCHED}')` },
          { op: 'revoke', to: 'self', rule: SCORCHED },
        ] },
      ],
    },
    [SCORCHED]: { name: 'Scorched' },

    /* ----------------------------------------- The Broodmother Prime, a Boss */
    'mon.the-broodmother-prime.spawn-brood': calls('mon.giant-black-widow', 2, 6),
    'mon.the-broodmother-prime.skitter-and-strike': {
      acts: [{ id: 'step', cost: {}, target: [{ t: 'unit', who: 'enemy', rank: 'low' }], do: [
        { op: 'set', key: 'weakest', v: 'tgt.id' },
        { op: 'approach', to: 'tgt', d: 'self.spd / 2', able: true },
        { op: 'grant', to: 'self', until: 'actEnd', v: { t: "n('weakest')" }, rule: { name: 'Skitter and Strike', mods: [{ q: 'dmgAdv', if: "atk.attack && tgt.id == v('t')" }] } },
      ] }],
    },
    'mon.the-broodmother-prime.multi-attack': nearOnly,
    'mon.the-broodmother-prime.lethal-venom': onHit([{ op: 'check', who: 'tgt', ab: 'STR', against: 'poisoned', fail: [{ op: 'cond', to: 'tgt', c: 'poisoned', d: 8 }] }], 'mon.the-broodmother-prime.massive-bite'),
    'mon.the-broodmother-prime.entombing-web': onSix([
      { op: 'pickArea', from: { t: 'area', shape: { burst: 3 }, range: 10, hits: 'any' }, title: 'Entombing Web' },
      { op: 'cond', to: 'area', c: 'immobilized' },
    ]),
    // R-183: the two spiders of the Bestiary, and not the Broodmother, who is no ally of herself.
    'mon.the-broodmother-prime.web-tyrant': { aura: [{ r: 8, who: 'ally', if: "self.key == 'mon.giant-black-widow' || self.key == 'mon.giant-tarantula'", mods: [{ q: 'dmgAdv' }] }] },

    /* ----------------------------------------------- Captain Veyr, a Boss */
    'mon.captain-veyr-of-the-forsaken.rally-the-damned': calls('mon.forsaken-knight', 2, 6, [
      // R-08: a Resting Monster makes the free attack too, and so do the Knights just placed.
      { op: 'each', of: 'allies(self, 8, it.undead)', do: [{ op: 'attack', who: 'tgt', at: 'nearest(enemies(tgt, melee, sees(tgt, it)))', how: 'melee', free: true }] },
    ]),
    'mon.captain-veyr-of-the-forsaken.mark-the-living': {
      acts: [{ id: 'step', cost: {}, target: [{ t: 'unit', who: 'enemy', range: 10, rank: 'high' }], do: [{ op: 'cond', to: 'tgt', c: 'cursed' }] }],
    },
    'mon.captain-veyr-of-the-forsaken.multi-attack': { multi: [{ pick: 'near' }], mods: [{ q: 'dmgAdv', if: "atk.ent == 'mon.captain-veyr-of-the-forsaken.doomblade' && tgt.cursed" }] },
    'mon.captain-veyr-of-the-forsaken.cursed-command': { on: [{ at: 'actEnd', who: 'enemy', within: 8, do: [{ op: 'cond', to: 'it', c: 'cursed' }] }] },
  },
  numbers: { 'mon.avatar-of-the-old-growth.entangling-field': '99: at any distance that they perceive', 'mon.mire-titan.drag-under': '3: the three Tentacle attacks of their Multi-Attack (10123)' },
} satisfies EffectFile;
