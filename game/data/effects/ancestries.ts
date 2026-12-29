// Ancestry traits (6.8, 6.9) and Human Trinkets (6.7). The statlines, Darkvision, the Teeth, the Draconic types, and the +1 of Versatile are in the
// generated data, and what a Small combatant can and cannot do is a core rule of Size (2.6).
import type { EffectFile, RuleSpec } from '../../src/engine/types.ts';

const LIT = 'fx.ancestries.lit', TYPE = "self.x('pick:anc.drakeblood.draconic-resistance')";
/** "+1 damage of the primary type" against one target, as things stood at the declaration. A shared roll against several is raised for each of them alone. */
const plusOne = (k: string, who = ''): RuleSpec => ({
  mods: [{ q: 'dmg', v: 1, if: `atk.attack && atk.targets < 2${who} && fn('ancWas', '${k}', self, tgt)` }],
  on: [
    { at: 'attackDeclared', do: [{ op: 'custom', fn: 'declared', a: { k } }] },
    { at: 'attackRolled', if: 'atk.attack && atk.targets > 1', do: [{ op: 'extra', to: 'targets', roll: '1', if: `fn('ancWas', '${k}', self, tgt)${who}` }] },
  ],
});
const breath = (id: string, name: string, shape: { cone: number } | { line: [number, number] }): NonNullable<RuleSpec['acts']>[number] => ({
  id, name: `Breath Weapon: ${name}`, cost: { ap: 2 }, limit: 'round', if: "!tally('breath-weapon', 'unit round')", harmful: true, target: [{ t: 'area', shape, hits: 'enemy' }],
  do: [{ op: 'tally', key: 'breath-weapon' }, { op: 'check', who: 'self', ab: 'SPI', pass: [{ op: 'damage', to: 'area', roll: '1d6 + half(LVL)', type: TYPE }] }],
});

export default {
  batch: 'ancestries',
  source: '2239-2456',
  rules: {
    /* ----------------------------------------------------- common traits (6.8) */
    'rule.6-8.small': {},
    'rule.6-8.fey-ancestry': { mods: [{ q: 'condImmune', v: 'sleeping' }, { q: 'checkAdv', if: "resists('frightened')" }] },
    'rule.6-8.naturally-stealthy': { mods: [{ q: 'hideDist', v: 0, if: "fn('ancCover', self, by)" }] },
    'rule.6-8.sunlight-sensitivity': { mods: [{ q: 'dmgDis', if: 'atk.attack && atk.ranged && !dark(self)' }, { q: 'checkDis', type: 'INT', if: "(about('sight') || kind == 'spot') && !dark(self)" }] },
    'rule.6-8.infernal-resistance': { mods: [{ q: 'resist', v: 'fire' }] },

    /* ------------------------------------------------------- ancestries (6.9) */
    'anc.human.determined-resolve': { on: [{ at: 'zeroAfter', if: "uses('wounds') && self.wounds < 2", may: 'Determined Resolve: spend 1 Luck Point', cost: { luck: 1 }, do: [{ op: 'check', who: 'self', ab: 'SPI', pass: [{ op: 'nowound', to: 'self' }] }] }] },
    'anc.halfling.brave-heart': { mods: [{ q: 'condImmune', v: 'frightened' }] },
    'anc.dwarf.dwarven-resilience': { mods: [{ q: 'checkAdv', if: "resists('poison')" }, { q: 'reduce', v: 1, type: 'poison' }] },
    'anc.dwarf.heavy-step': { mods: [{ q: 'dexPen', v: 1, if: "e('str') >= 4" }] },
    'anc.elf.elven-grace': { on: [{ at: 'moveEnd', once: 'round', if: "e('act') && e('done') && kind != 'shift'", may: 'Elven Grace: Shift 1"', do: [{ op: 'shift', who: 'self', d: 1 }] }] },
    'anc.gnome.gnome-cunning': { mods: [{ q: 'checkAdv', if: "(ab == 'INT' || ab == 'SPI') && enemy(self, by) && (resists('blinded') || resists('frightened') || resists('sleeping') || resists('weakened') || resists('move') || resists('choice'))" }] },
    'anc.gnome.artificers-touch': { mods: [{ q: 'checkAdv', type: 'INT', if: "about('mechanical')" }] },
    'anc.goblin.nimble-escape': { on: [{ at: 'attackDone', who: 'any', once: 'round', if: "atk.dealtTo(self) > 0 && self.hp > 0 && fn('ancEscape', self, by)", may: 'Nimble Escape: Shift 1" away', do: [{ op: 'shift', who: 'self', d: 1, away: 'by', straight: true, must: true }] }] },
    'anc.goblin.vicious-opportunist': plusOne('weak', ' && enemy(self, tgt)'),
    'anc.orc.aggressive': {
      // A Hidden or Invisible enemy is in LOS all the same (1265), and coming closer chooses no target.
      on: [{ at: 'actStart', if: "!self.engaged && count('enemies', self, 99, los(self, it)) > 0", may: 'Aggressive: move up to 2" toward the nearest enemy', do: [
        { op: 'pickUnits', from: { t: 'unit', who: 'enemy', range: 99, unseen: true, if: "count('enemies', self, 99, los(self, it) && dist(self, it) < dist(self, tgt)) == 0" }, as: 'foe', title: 'Aggressive: toward whom?' },
        { op: 'move', who: 'self', d: 2, toward: '$foe', steps: true },
      ] }],
    },
    'anc.orc.savage-attacks': { on: [{ at: 'attackRolled', if: "atk.attack && atk.melee && e('r') == 1 && atk.exploded > 0", do: [{ op: 'extra', to: 'targets', roll: '2', type: 'exploded' }] }] },
    'anc.ratkin.pack-hunter': plusOne('beset'),
    // The Random Ancestry Bonus of a rolled Ratkin (2165). The Hero brings it as a mark.
    'rule.6-6.rare-ancestry-table': { name: 'Poisonous Bite', on: [{ at: 'attackDamaged', once: 'round', if: "atk.ent == 'anc.ratkin.teeth' && enemy(self, tgt) && tgt.hp > 0 && !tgt.poisoned", may: 'Poisonous Bite: Poisoned [d4]', do: [{ op: 'cond', to: 'tgt', c: 'poisoned', d: 4 }] }] },
    'anc.deep-elf.deep-elf-magic': { acts: [{ id: 'cast', name: 'Deep Elf Magic', cost: { ap: 1, luck: 1 }, limit: 'round', power: { p: "self.x('pick:anc.deep-elf.deep-elf-magic')", empower: true }, do: [] }] },
    'anc.demonborn.fiendish-legacy': {},
    'anc.demonborn.fiendish-legacy.ash-tongue': { mods: [{ q: 'checkAdv', if: "resists('fire') || resists('smoke')" }] },
    'anc.demonborn.fiendish-legacy.cruel-insight': { mods: [{ q: 'checkAdv', type: 'SPI', if: "resists('frightened') || (enemy(self, by) && (resists('move') || resists('choice')))" }] },
    'anc.demonborn.fiendish-legacy.hellstep': { acts: [{ id: 'hellstep', name: 'Hellstep', cost: { ap: 1 }, do: [{ op: 'shift', who: 'self', d: 3 }] }] },
    'anc.drakeblood.breath-weapon': { acts: [breath('cone', 'Cone 6"', { cone: 6 }), breath('line', 'Line 6"', { line: [6, 1] })] },

    /* ---------------------------------------------------- Human Trinkets (6.7) */
    [LIT]: { name: 'Lit Candle' },
    'trinket.2': {
      // `attackRolled` comes only after a roll that is not a Total Miss, so that a Total Miss leaves the first attack to come.
      mods: [{ q: 'light', v: 3, if: `has(self, '${LIT}')` }],
      // The first attack of the round is counted wherever it is made and whether or not the candle is lit, and two candles are one effect (500). A companion is a Hireling.
      aura: [{ r: 99, who: 'ally', if: 'self.hireling', on: [{ at: 'attackRolled', once: 'round', if: 'atk.attack', do: [
        { op: 'if', if: `has(self, '${LIT}') && dist(self, it) <= 12 && it.tally('immortal-candle', 'unit round') == 0`, then: [{ op: 'tally', key: 'immortal-candle', who: 'it' }, { op: 'extra', to: 'targets', roll: '1' }] },
      ] }] }],
    },
    'trinket.4': { mods: [{ q: 'checkAdv', if: "kind == 'interact'" }, { q: 'interactReach', v: 1, if: "e('okind') == 'hazard' || e('okind') == 'trap' || e('okind') == 'lever' || e('okind') == 'plate'" }] },
    'trinket.5': { mods: [{ q: 'custom', if: "(e('k') == 'noFallLoss' || e('k') == 'noFallProne') && e('d') <= 6" }] },
    'trinket.8': { acts: [{ id: 'vanish', name: 'Turn Invisible', cost: { ap: 1, nrg: 2 }, do: [{ op: 'cond', to: 'self', c: 'invisible', until: 'roundEnd' }] }] },
    'trinket.10': { mods: [{ q: 'dmg', v: 'min(self.lvl, 5)', if: 'atk.attack' }] },
  },
  uses: {
    'trinket.1': {
      id: 'use', name: 'Destroy', cost: { ap: 2, item: { e: 'trinket.1' } }, harmful: false,
      target: [{ t: 'unit', who: 'corpse', range: 'melee', los: false, if: "ally(self, tgt) && tgt.hero && fn('ancFallen', tgt)", label: 'Choose the Hero to return' }],
      do: [{ op: 'raise', to: 't0', hp: 1, wounds: 2 }],
    },
    'trinket.2': { id: 'use', name: 'Light or Extinguish', cost: { ap: 1 }, do: [{ op: 'if', if: `has(self, '${LIT}')`, then: [{ op: 'revoke', to: 'self', rule: LIT }], else: [{ op: 'grant', to: 'self', rule: LIT, until: 'adventure' }] }] },
    // Whoever is Awake and within 12" when they select, not when the Bell rings (R-135).
    'trinket.3': { id: 'use', name: 'Ring', cost: { ap: 1 }, do: [{ op: 'grant', to: 'self', until: 'roundEnd', rule: { name: 'Awakening Bell', mods: [{ q: 'aiCloser', v: 2, if: 'tgt.awake && dist(self, tgt) <= 12' }] } }] },
    'trinket.6': {
      id: 'use', name: 'Unlock', cost: { ap: 1 },
      target: [{ t: 'object', range: 2, if: "o('locked') && !o('magic') && adj(self, at('obj')) && !tally('mysterious-key', 'object')", label: 'Choose a lock' }],
      do: [{ op: 'table', die: 6, rows: [[1, 5, [{ op: 'object', how: 'set', x: { locked: 0 } }]], [6, 6, [{ op: 'tally', key: 'mysterious-key' }]]] }],
    },
    'trinket.7': { id: 'use', name: 'Consume', cost: { ap: 1, item: { e: 'trinket.7' } }, do: [{ op: 'nrg', to: 'self', n: '1d6' }] },
    'trinket.9': { id: 'use', name: 'Destroy', cost: { ap: 1, item: { e: 'trinket.9' } }, do: [{ op: 'summon', key: 'mon.summon.infernal-imp', range: 6 }] },
  },
  numbers: {
    'anc.orc.aggressive': '99: any distance, in LOS',
    'anc.human.determined-resolve': '2: with 2 Wounds the next one is the third, which the trait cannot prevent',
    'anc.drakeblood.breath-weapon': '2: half the Level',
    'trinket.2': '3: a Light Source has Aura 3" unless a rule lists another size (781). 99: attacks are counted at any distance, and the 12" are tested then',
    'trinket.6': '2: only the search for objects, before the test for adjacent',
    'anc.goblin.vicious-opportunist': '2: more than one target',
    'anc.ratkin.pack-hunter': '2: more than one target',
  },
} satisfies EffectFile;
