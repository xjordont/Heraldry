// The bestiary from the Ice Elemental to the Fire Beetle (9206-9387). Universal abilities (9.6) are the shared sa.* rules: nothing is written for them here.
import type { EffectFile, Op } from '../../src/engine/types.ts';
import { onHit } from './universal-2.ts';

/** 9241: the Check of Aura of Despair, for `who`. */
const despair = (who: string, when?: string): Op => ({ op: 'check', who, ...(when ? { if: when } : {}), ab: 'SPI', against: 'weakened', fail: [{ op: 'cond', to: who === '$passed' ? 'tgt' : who, c: 'weakened', until: 'roundEnd' }] });
const nearest = '0 - dist(self, tgt)';

export default {
  batch: 'monsters-9',
  source: '9299-9480',
  rules: {
    'mon.ice-elemental.multi-attack': {},
    'mon.ice-elemental.freezing-touch': onHit([{ op: 'check', who: 'tgt', ab: 'STR', against: 'slowed', fail: [{ op: 'cond', to: 'tgt', c: 'slowed' }] }], 'mon.ice-elemental.ice-slam'),

    // R-319: valid only if the attack can then be made.
    'mon.fallen-paladin.oathbreakers-charge': {
      acts: [{
        id: 'step', cost: {}, target: [{ t: 'unit', who: 'enemy', rank: nearest }],
        do: [{ op: 'approach', to: 'tgt', pass: 4 }, despair('$passed', 'enemy(self, tgt)'), { op: 'strike', at: 'tgt' }],
      }],
    },
    'mon.fallen-paladin.aura-of-despair': { on: [{ at: 'actStart', who: 'enemy', within: 4, do: [despair('it')] }] },

    'mon.werebear.multi-attack': {},
    'mon.werebear.bite': onHit([{ op: 'push', to: 'tgt', d: 2 }], 'mon.werebear.bite'),

    'mon.white-court-executioner.sentence-carried': {
      acts: [{ id: 'step', cost: {}, target: [{ t: 'unit', who: 'enemy', rank: 'low', if: 'route(self, tgt)' }], do: [{ op: 'approach', to: 'tgt' }, { op: 'strike', at: 'tgt', able: true }] }],
    },
    'mon.white-court-executioner.execution': { mods: [{ q: 'dmgAdv', if: 'atk.attack && tgt.hp * 2 <= tgt.maxHp' }] },

    'mon.frost-wyvern.stoop': {
      acts: [{ id: 'step', cost: {}, target: [{ t: 'unit', who: 'enemy', rank: nearest, if: '!allyOn(self, tgt)' }], do: [{ op: 'approach', to: 'tgt', mode: 'fly' }, { op: 'strike', at: 'tgt' }] }],
    },
    'mon.frost-wyvern.multi-attack': {},

    'mon.gelid-fiend.wall-of-ice': {
      acts: [{
        id: 'step', cost: {}, if: '!self.engaged',
        do: [{ op: 'custom', fn: 'gelidWall' }, { op: 'zone', if: "n('wallCells') > 0", at: '$wall', name: 'Wall of Ice', until: 'roundEnd', terrain: { type: 3, h: 3 } }],
      }],
    },
    'mon.gelid-fiend.multi-attack': {},
    'mon.gelid-fiend.tail': onHit([{ op: 'check', who: 'tgt', ab: 'STR', against: 'prone', fail: [{ op: 'cond', to: 'tgt', c: 'prone' }] }], 'mon.gelid-fiend.tail'),

    'mon.frost-giant.avalanche-throw': onHit([{ op: 'check', who: 'tgt', ab: 'STR', against: 'prone', fail: [{ op: 'push', to: 'tgt', d: 2 }, { op: 'cond', to: 'tgt', c: 'prone' }] }], 'mon.frost-giant.thrown-boulder'),

    'mon.white-dragon.frost-breath': {
      acts: [{ id: 'step', cost: {}, target: [{ t: 'area', shape: { cone: 5 }, hits: 'any' }], do: [{ op: 'damage', to: 'area', roll: '4d8', type: 'ice' }, { op: 'cond', to: 'area', c: 'slowed' }] }],
    },
    'mon.white-dragon.multi-attack': {},

    'mon.fire-beetle.light-source': { mods: [{ q: 'light', v: 1 }] },
    // Whatever is not a Hero is removed from play at 0 HP (1787), so a Beetle that has just fallen is no longer beside the next.
    'mon.fire-beetle.death-flare': { on: [{ at: 'zeroAfter', do: [{ op: 'each', of: 'nearest(others(self, adj, it.hp > 0 || it.hero))', do: [{ op: 'damage', to: 'it', roll: '1d4', type: 'fire' }] }] }] },
  },
  numbers: {
    'mon.white-court-executioner.execution': '2: half of Max HP',
  },
} satisfies EffectFile;
