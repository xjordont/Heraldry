// Bestiary, Sun-Drowned: Desert Naga to Demon.
import type { EffectFile, Op, RuleSpec } from '../../src/engine/types.ts';

/** A Multi-Attack that only lists attacks: the data carries it. */
const plain: RuleSpec = {};
/** "When this attack damages a target". */
const hurts = (atk: string, ops: Op[]): RuleSpec => ({ on: [{ at: 'attackDamaged', if: `atk.ent == '${atk}'`, do: ops }] });

export default {
  batch: 'monsters-11',
  source: '9550-9728',
  rules: {
    /* ---------------------------------------------------------- Desert Naga */
    'mon.desert-naga.hexscale': {
      acts: [{
        id: 'step', cost: {}, if: '!self.engaged', target: [{ t: 'unit', who: 'enemy', range: 10 }],
        do: [
          { op: 'strike', at: 'tgt', nat: 'mon.desert-naga.venom-spit' },
          // Whoever was damaged, also when somebody took the shot for the target.
          { op: 'check', if: "n('hit') > 0", who: '$hurt', ab: 'SPI', against: 'sleeping', fail: [{ op: 'cond', to: 'tgt', c: 'sleeping' }] },
        ],
      }],
    },
    'mon.desert-naga.constricting-coils': hurts('mon.desert-naga.constricting-coils', [{ op: 'check', who: 'tgt', ab: 'STR', against: 'immobilized', fail: [{ op: 'cond', to: 'tgt', c: 'immobilized', until: 'roundEnd' }] }]),

    /* ------------------------------------------------------- Fire Elemental */
    'mon.fire-elemental.multi-attack': plain,
    'mon.fire-elemental.fire-form': { on: [{ at: 'damaged', after: true, once: 'source', if: 'atk.attack && atk.melee', do: [{ op: 'damage', to: 'by', roll: '1d6', type: 'fire' }] }] },

    /* ------------------------------------------------------- Giant Skeleton */
    'mon.giant-skeleton.multi-attack': plain,
    'mon.giant-skeleton.bone-avalanche': { on: [{ at: 'zeroAfter', do: [{ op: 'damage', to: 'others(self, adj)', roll: '1d8', type: 'blunt', sep: false }] }] },

    /* --------------------------------------------------------------- Medusa */
    'mon.medusa.petrifying-gaze': {
      acts: [{
        id: 'step', cost: {}, target: [{ t: 'unit', who: 'enemy', range: 6 }],
        do: [{
          op: 'check', who: 'tgt', ab: 'SPI', against: 'immobilized',
          fail: [{ op: 'cond', to: 'tgt', c: 'immobilized', until: 'nextActEnd' }],
          fumble: [
            { op: 'cond', to: 'tgt', c: 'stunned', until: 'nextActEnd' },
            { op: 'grant', to: 'tgt', until: 'nextActEnd', rule: { name: 'Turned to Stone', mods: [{ q: 'av', v: 4 }, { q: 'noForced' }] } },
          ],
        }],
      }],
    },
    'mon.medusa.multi-attack': plain,
    'mon.medusa.snake-hair': hurts('mon.medusa.snake-hair', [{ op: 'check', who: 'tgt', ab: 'STR', against: 'poisoned', fail: [{ op: 'cond', to: 'tgt', c: 'poisoned', d: 6 }] }]),

    /* ----------------------------------------------------- Tomb Necromancer */
    'mon.tomb-necromancer.raise-the-court': {
      // A Created Monster (9.5) joins the Group of its maker, which the op `summon` sees to and `arrive` does not. Without an adjacent space the step is invalid.
      acts: [{ id: 'step', cost: {}, limit: 'adventure', target: [{ t: 'square', range: 'melee', if: 'adj(self, $sq)' }], do: [{ op: 'summon', key: 'mon.skeleton-warrior', at: 't0' }] }],
    },
    'mon.tomb-necromancer.wither': {
      acts: [{
        id: 'step', cost: {}, if: '!self.engaged', target: [{ t: 'unit', who: 'enemy', range: 12 }],
        do: [{ op: 'check', who: 'tgt', ab: 'SPI', as: 'ok' }, { op: 'damage', to: 'tgt', roll: '2d8 + 2', type: 'necrotic', half: 'in($ok, tgt)' }],
      }],
    },
    'mon.tomb-necromancer.court-staff': hurts('mon.tomb-necromancer.court-staff', [{ op: 'table', die: 6, rows: [[6, 6, [{ op: 'cond', to: 'tgt', c: 'cursed' }]]] }]),

    /* -------------------------------------------------------- Tomb Guardian */
    // t1: the nearest objective marker that can be reached. t2: an allied Undead who is as near or nearer, or the nearest one if there is no marker. t3: the nearest visible enemy, if
    // there is neither. t0 is there only so that each of them may be missing. Whatever is there must be reached by a legal route, or else the step is invalid (7681). Between a
    // marker and an Undead equally near, Random Determination settles it (7653), and $to keeps the result: 1 for the marker.
    'mon.tomb-guardian.hold-the-seal': {
      acts: [{
        id: 'step', cost: {},
        target: [
          { t: 'self' },
          { t: 'object', range: 6, los: false, upTo: true, if: "($okind == 'objective' || o('primary') != 0 || o('sec') != 0) && fn('sealReached', self, n('obj'))" },
          { t: 'unit', who: 'ally', range: 6, los: false, upTo: true, if: "tgt.undead && route(self, tgt) && fn('sealFirst', self, tgt) < 1" },
          { t: 'unit', who: 'enemy', upTo: true, if: "at(t2) < 0 && fn('sealFirst', self, -1) < 0" },
        ],
        do: [
          { op: 'if', if: "fn('sealTie', self)", then: [{ op: 'choose', random: true, title: 'Hold the Seal: which is nearest', opts: [{ label: 'The marker', do: [{ op: 'set', key: 'to', v: 1 }] }, { label: 'The Undead', do: [{ op: 'set', key: 'to', v: 0 }] }] }] },
          { op: 'approach', to: 't1', if: "n('to', 0) == 1 || at(t2) < 0 && fn('sealFirst', self, -1) > 0" },
          // Beside them already, on the diagonal too, they stay.
          { op: 'approach', to: 't2', within: 1, if: "at(t2) >= 0 && n('to', 0) != 1 && !fn('sealBeside', self)" },
          { op: 'approach', to: 't3', if: "at(t2) < 0 && fn('sealFirst', self, -1) < 0" },
          { op: 'strike', pick: 'near', able: true, if: 'at(t3) < 0' },
          { op: 'strike', at: 't3', able: true, if: 'at(t3) >= 0' },
        ],
      }],
    },

    /* ---------------------------------------------------------- Brass Golem */
    'mon.brass-golem.advance': {
      acts: [{
        id: 'step', cost: {}, target: [{ t: 'unit', who: 'enemy', rank: 'high', if: 'route(self, tgt)' }],
        do: [{ op: 'approach', to: 'tgt' }, { op: 'strike', at: 'tgt', able: true }],
      }],
    },
    'mon.brass-golem.multi-attack': plain,

    /* ------------------------------------------------------------ Manticore */
    'mon.manticore.sky-hunter': {
      acts: [{
        id: 'step', cost: {}, if: "!self.engaged && count('enemies', self, 6, sees(self, it)) == 0", target: [{ t: 'unit', who: 'enemy' }],
        do: [{ op: 'strike', at: 'tgt', nat: 'mon.manticore.tail-spikes' }, { op: 'approach', to: 'tgt', mode: 'fly', d: "speedBy(self, 'fly') / 2", able: true }],
      }],
    },
    'mon.manticore.multi-attack': { multi: [{ if: '!self.engaged', seq: [{ nat: 'mon.manticore.tail-spikes', n: 3 }], pick: 'near', spread: 'only' }, {}] },
    'mon.manticore.impaling-spikes': hurts('mon.manticore.tail-spikes', [{ op: 'cond', to: 'tgt', c: 'bleeding' }]),

    /* ---------------------------------------------------------------- Demon */
    'mon.demon.hellfire-surge': {
      acts: [{ id: 'step', cost: {}, target: [{ t: 'area', shape: { burst: 3 }, range: 10, hits: 'any' }], do: [{ op: 'damage', to: 'area', roll: '3d8', type: 'fire' }] }],
    },
    'mon.demon.multi-attack': plain,
  },
} satisfies EffectFile;
