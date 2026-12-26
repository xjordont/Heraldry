// Permanent special items (7.17): from the Hollow Crown's Seal to the Bell's Tongue. Weapon dice, traits, AD, requirements, and slots are data.
// What is written here is only what each item's Effect adds.
import type { ActSpec, EffectFile, Mod, Op, RuleSpec, Trigger } from '../../src/engine/types.ts';

const ADV_CONSTRUCT: Mod = { q: 'checkAdv', if: "by.construct && (atk.ability || atk.of('ability'))" };
/** "Cannot use AI Step abilities before the end of their next activation", and the first attack damage roll before then has Disadvantage. */
const hobble = (to: string, until: 'nextActEnd' | 'actEnd', cond?: string): Op[] => [
  { op: 'grant', to, ...(cond ? { if: cond } : {}), until, rule: { name: 'No AI Step', mods: [{ q: 'noAiSteps' }] } },
  { op: 'grant', to, ...(cond ? { if: cond } : {}), until, rule: { name: 'Faltering Blow', mods: [{ q: 'dmgDis', once: 'next', if: 'atk.attack' }] } },
];
/** "Cannot target you": asked about the Monster kept as `m`. */
const UNWARD: Op[] = [{ op: 'revoke', to: 'self', rule: 'Tithe-Bundle' }];
const SHUT: Mod = { q: 'untargetable', if: "same(by, v('m'))" };
const uncurse = (name: string): ActSpec => ({
  id: 'uncurse', name, cost: { ap: 1 }, harmful: false,
  target: [{ t: 'unit', who: 'allyOrSelf', range: 2, if: 'tgt.cursed' }],
  do: [{ op: 'uncond', to: 'tgt', c: 'cursed' }],
});
const THRESHOLD = 'door bridge threshold ford gate archway';
const NEAR = `(nearTerrain(self, '${THRESHOLD}', 2) || nearMark(self, 'threshold', 2) || nearMark(self, 'bridge', 2) || nearMark(self, 'ford', 2) || nearMark(self, 'gate', 2) || nearMark(self, 'archway', 2))`;
/** One square of a threshold, by its terrain or by a mark of the scenario. */
const SILL = `(terrain($sq, '${THRESHOLD}') || fn('items-5.sill', $sq))`;
/** Who attacks a holder in such a place suffers for it once the attack has resolved: the place is that of the attack, wherever the attack leaves them. R-115: not a holder at 0 HP. */
const answered = (place: string, roll: string): Trigger => ({ at: 'aimed', if: `atk.attack && (by.undead || by.fiend) && ${place}`, do: [{ op: 'later', if: 'self.hp > 0', do: [{ op: 'damage', to: 'by', roll, type: 'holy' }] }] });
/** The Burning Bridge: every threshold, bridge, ford, gate, or archway, also one in which somebody stands, and a closed one. */
const invoke = (id: string, name: string, t: 'point' | 'feature', cond: string): ActSpec => ({
  id, name, cost: { ap: 2 }, limit: 'adventure', if: "!self.tally('bridge-invoked')",
  target: [{ t, range: 'melee', if: `adj($sq, self) && ${cond}` }],
  do: [
    { op: 'tally', key: 'bridge-invoked', who: 'self', n: 1 },
    { op: 'zone', at: 'map', where: "fn('items-5.piece', $sq, at(t0))", name: 'The Burning Bridge', until: 'roundEnd', rule: {
      name: 'The Burning Bridge',
      // R-128: it does not change the route of a Monster, who walks up to it and is stopped there.
      // "Attempts to move": not who is pushed, falls, or teleports there (1353).
      on: [{ at: 'enters', who: 'any', if: "(it.undead || it.fiend) && kind != 'forced' && kind != 'fall' && kind != 'teleport'", do: [
        { op: 'if', if: 'it.monster', then: [{ op: 'halt', who: 'it', back: true }, { op: 'endAct', who: 'it', if: '!it.boss' }], else: [
          { op: 'check', who: 'it', ab: 'SPI', tn: 16, fail: [{ op: 'halt', who: 'it', back: true }, { op: 'endAct', who: 'it' }] },
        ] },
      ] }],
    } },
    // "This damage cannot be reduced below 1."
    { op: 'set', key: 'had', v: 'self.hp + self.thp' },
    { op: 'damage', to: 'self', roll: '1d6', type: 'holy' },
    { op: 'lose', to: 'self', roll: '1', sure: true, if: "self.hp + self.thp >= n('had')" },
  ],
});
/** The Vial of Iron-Vein Blood. R-125: nothing is targeted along a sight line that crosses the sealed place. */
const SEALED = { name: 'Iron-Vein Blood', until: 'roundEnd' as const, rule: { name: 'Iron-Vein Blood', mods: (['barred', 'noPast', 'noRaze'] as const).map((q): Mod => ({ q, if: 'self.monster && !self.boss' })) } };
const FOUL = '(tgt.undead || tgt.fiend)';
const WILD = "(it.beast || it.fey || it.tag('plant'))";
const HEARD = 'mon.the-voice-beneath-the-bells.heard-the-song';
const QUIET = "!self.tally('tongue-silent')";
const BUILT = 'door doorway threshold gate archway bridge stair wall low-wall fence stakes building hut wagon cart barricade furniture shelving workbench machinery pipework conduit conveyor chest strongbox curtain screen walkway platform rubble debris';
/** Salttide's Counting Stone: the bonus is spent by the first roll that it was added to. */
const BANK = "self.tally('stone-bank')";
const spend: Op = { op: 'tally', key: 'stone-bank', who: 'self', to: 0 };
const spent = (at: Trigger['at']): Trigger => ({ at, do: [spend] });
const bankMod = (q: 'check' | 'cast' | 'dodge'): Mod => ({ q, v: BANK });
/** The Writ and the Sigil both let a Boss act, only less. */
const writ: Op[] = [
  ...hobble('tgt', 'nextActEnd'),
  { op: 'each', of: 't0', do: [{ op: 'grant', to: 'self', until: 'nextActStart', v: { m: 'it.id' }, rule: { name: "Writ's Command", mods: [{ q: 'untargetable', if: "same(by, v('m')) && e('what') == 'attack'" }] } }] },
];
const PRICE = 'fx.items-5.price';
const pay: Op[] = [{ op: 'revoke', to: 'self', rule: PRICE }, { op: 'lose', to: 'self', roll: '1d4', sure: 'reduce', if: "e('nat') != 20" }];
const mark = (name: string, v: string): RuleSpec => ({ name, on: [{ at: 'zeroAfter', once: 'adventure', do: [{ op: 'cv', to: 'self', v }] }] });
const counting = mark('The Counting', 'self.cv + self.cv / 2');
const owed = mark("Salttide's Ledger", 'self.cv * 2');

export default {
  batch: 'items-5',
  source: '4872-5200',
  rules: {
    // 4987. A casting that is cancelled never finishes resolving, and the next one does not pay for it.
    [PRICE]: { name: "Vane's price", on: [{ at: 'castDeclared', do: [pay[0]] }, { at: 'castDone', do: pay }, { at: 'castFailed', do: pay }] },
    'fx.items-5.burning-seal': { name: 'Burning Seal' },
    'itm.hollow-crowns-seal': {
      mods: [ADV_CONSTRUCT],
      // R-18: a [0 AP] response is a Reaction.
      reacts: [{
        id: 'seal', name: 'Hold up the Seal', on: ['declare', 'use'], cost: { ap: 0 }, limit: 'adventure', protects: 'self',
        if: 'by.construct && by.monster && in(trig.aff, self)', effect: { k: 'cancel' }, do: [{ op: 'endAct', who: 'by', if: '!by.boss && by.acting' }],
      }],
    },
    'itm.hollow-crowns-sigil': {
      mods: [ADV_CONSTRUCT],
      acts: [{
        id: 'display', name: 'Display the Sigil', cost: { ap: 1 }, limit: 'adventure',
        target: [{ t: 'unit', who: 'enemy', range: 'melee', if: "adj(self, tgt) && tgt.monster && tgt.construct && tgt.tag('from:ashlands') && !tgt.acted && !tgt.acting" }],
        do: [
          ...hobble('tgt', 'nextActEnd', 'tgt.boss'),
          { op: 'endAct', who: 'tgt', skip: true, if: '!tgt.boss' },
          { op: 'each', of: 't0', do: [{ op: 'grant', to: 'self', until: 'roundEnd', v: { m: 'it.id' }, rule: { name: 'Display of the Sigil', mods: [SHUT] } }] },
        ],
      }],
    },
    'itm.the-hollow-crowns-writ': {
      acts: [{
        id: 'command', name: "Command with the Writ", cost: { ap: 2 }, limit: 'adventure',
        target: [{ t: 'unit', who: 'enemy', range: 'melee', if: 'adj(self, tgt) && tgt.monster && tgt.construct' }],
        do: writ,
      }],
    },
    'itm.the-hollow-crown': {
      mods: [{ q: 'resist', v: 'necrotic' }, { q: 'spi', v: -1 }],
      on: [{ at: 'actStart', who: 'any', within: 6, if: 'it.monster && (it.construct || it.undead)', do: hobble('it', 'actEnd') }],
      reacts: [{
        id: 'decree', name: 'Issue a Decree', on: ['declare', 'cast', 'use'], cost: { ap: 0 }, limit: 'round', protects: 'none', after: true,
        if: '(by.construct || by.undead) && (trig.attack || trig.harmful) && in(trig.aff, self)', commit: 'damaged',
        do: [
          { op: 'cond', to: 'by', c: 'stunned', until: 'roundEnd', if: 'by.monster' },
          { op: 'if', if: '!by.monster', then: [{ op: 'check', who: 'by', ab: 'INT', fail: [{ op: 'cond', to: 'by', c: 'stunned', until: 'roundEnd' }] }] },
        ],
      }],
      acts: [{
        id: 'command', name: 'Imperial Command', cost: { ap: 2 }, limit: 'adventure',
        do: [{
          op: 'each', of: 'others(self, 8, it.construct || it.undead)', do: [
            { op: 'move', who: 'it', d: 'it.spd', away: 'self', straight: true, must: true },
            ...hobble('it', 'nextActEnd', 'it.boss'),
            { op: 'grant', to: 'it', if: '!it.boss', until: 'roundEnd', rule: { name: 'Imperial Command', mods: [{ q: 'noAttack' }, { q: 'noPower', if: "e('harmful') && !e('scroll')" }, { q: 'noUse', v: 'ability', if: "e('harmful')" }] } },
          ],
        }],
      }],
    },
    'itm.kests-iron-reliquary': {
      acts: [
        {
          id: 'open', name: 'Open the reliquary', cost: { ap: 1 }, limit: 'adventure',
          target: [{ t: 'unit', who: 'enemy', range: 'melee', if: 'adj(self, tgt)' }],
          do: [
            { op: 'damage', to: 'tgt', roll: '2d8', type: 'necrotic' },
            { op: 'check', who: 'tgt', ab: 'SPI', tn: 12, fail: [{ op: 'cond', to: 'tgt', c: 'frightened', until: 'nextActEnd' }] },
          ],
        },
        uncurse('Lift a curse'),
      ],
    },
    'itm.caels-brand': {
      on: [answered("fn('items-5.choke')", '1d4')],
    },
    // R-120: there is nothing to compare with in the first activation.
    'itm.caels-vigil-blade': {
      mods: [
        { q: 'dmg', v: '1d6', type: 'holy', if: `self.acting && atk.nth == 1 && !self.tally('vigil-struck') && self.tally('vigil-held') && !${FOUL}` },
        { q: 'dmg', v: '1d8', type: 'holy', if: `self.acting && atk.nth == 1 && !self.tally('vigil-struck') && self.tally('vigil-held') && ${FOUL}` },
      ],
      on: [
        { at: 'actStart', do: [
          { op: 'tally', key: 'vigil-held', who: 'self', to: 0 },
          { op: 'tally', key: 'vigil-held', who: 'self', n: 1, if: "self.tally('vigil-past') && !self.tally('vigil-moved')" },
          { op: 'tally', key: 'vigil-moved', who: 'self', to: 0 },
          { op: 'tally', key: 'vigil-past', who: 'self', n: 1 },
          { op: 'tally', key: 'vigil-struck', who: 'self', to: 0 },
        ] },
        { at: 'attackDone', if: 'self.acting', do: [{ op: 'tally', key: 'vigil-struck', who: 'self', n: 1 }] },
        { at: 'moveEnd', if: 'self.acting', do: [{ op: 'tally', key: 'vigil-moved', who: 'self', n: 1 }] },
        { at: 'teleported', if: 'self.acting && same(by, self)', do: [{ op: 'tally', key: 'vigil-moved', who: 'self', n: 1 }] },
      ],
    },
    'itm.saint-caels-burning-seal': {
      // 1433: it is chosen before the dice, and spent only when AV or a Parry has used it.
      mods: [{ q: 'maxAd', once: 'adventure', if: "has(self, 'fx.items-5.burning-seal')" }],
      on: [
        { at: 'aimed', may: 'Burning Seal: take every AD and Parry die at its maximum', if: `self.hp > 0 && atk.damaging && (by.undead || by.fiend) && !self.used('adventure:itm.saint-caels-burning-seal') && ${NEAR}`, do: [{ op: 'grant', to: 'self', until: 'source', rule: 'fx.items-5.burning-seal' }] },
        answered(NEAR, '1d6'),
      ],
      acts: [uncurse('Lift a curse')],
    },
    'itm.the-burning-bridge': {
      mods: [{ q: 'dmg', v: '2d6', type: 'holy', if: FOUL }],
      on: [{ at: 'attackHit', if: "e('crit')", do: [{ op: 'cond', to: 'tgt', c: 'stunned', until: 'nextActEnd' }] }],
      acts: [
        invoke('invoke', 'Invoke The Burning Bridge', 'point', SILL),
        invoke('invoke-shut', 'Invoke The Burning Bridge at a closed door or gate', 'feature', `terrain($sq, 'blocking') && ${SILL}`),
      ],
    },
    'itm.vanes-annotated-grimoire': {
      on: [{ at: 'castDeclared', once: 'adventure', may: "Declare Vane's manner", if: "e('trad') == 'arcane' && !atk.scroll", do: [
        { op: 'grant', to: 'self', until: 'source', rule: { name: "Vane's manner", mods: [{ q: 'cast', v: 4 }, { q: 'critCast', v: 20 }] } },
        { op: 'grant', to: 'self', until: 'adventure', rule: PRICE },
      ] }],
    },
    'itm.vanes-blood-written-tome': {
      mods: [{ q: 'cast', v: 2, if: "atk.power && !atk.scroll && atk.trad == 'arcane'" }],
      // "Cannot use this if the cost would reduce you to 0 HP": only with more HP than the dice can take.
      on: [{ at: 'castDeclared', once: 'adventure', may: 'Write the formula in your own blood (2d4 HP)', if: "e('trad') == 'arcane' && !atk.scroll && self.hp > 8", do: [
        { op: 'lose', to: 'self', roll: '2d4', sure: 'reduce' },
        { op: 'grant', to: 'self', until: 'source', rule: { name: 'Blood formula', mods: [{ q: 'critCast' }] } },
      ] }],
    },
    'itm.vanes-iron-cage': {
      mods: [
        { q: 'costNrg', v: -2, if: "e('kind') == 'power' && e('trad') == 'arcane'" },
        { q: 'cast', v: 3, if: "atk.power && !atk.scroll && atk.trad == 'arcane'" },
        { q: 'spi', v: -2 },
      ],
      acts: [{ id: 'formula', name: "Invoke Vane's Formula", cost: { ap: 2 }, limit: 'adventure', harmful: false, do: [{ op: 'custom', fn: 'items-5.formula' }] }],
    },
    'itm.salttides-toll-token': {
      on: [{ at: 'dealtDamage', once: 'adventure', may: 'Claim a Toll', if: "e('zero') && tgt.monster && enemy(self, tgt)", do: [{ op: 'cv', to: 'tgt', v: 'tgt.cv + coin' }] }],
    },
    'itm.salttides-ledger': {
      on: [{ at: 'actStart', once: 'adventure', may: 'Mark an enemy in the Ledger', do: [
        { op: 'pickUnits', from: { t: 'unit', who: 'enemy', range: 99, los: false, unseen: true }, as: 'owes', title: 'Whose debt is entered?' },
        { op: 'grant', to: '$owes', until: 'adventure', rule: owed },
      ] }],
    },
    'itm.salttides-tide-curse': {
      on: [{ at: 'dealtDamage', once: 'round', may: 'Invoke the Tide-Curse', if: 'enemy(self, tgt) && tgt.hp > 0', do: [
        { op: 'check', who: 'tgt', ab: 'STR', tn: 12, fail: [
          { op: 'push', to: 'tgt', d: 3 },
          { op: 'cond', to: 'tgt', c: 'prone', if: "n('collided')" },
          { op: 'cond', to: 'tgt', c: 'slowed', until: 'nextActEnd' },
        ] },
      ] }],
    },
    'itm.salttides-counting-stone': {
      mods: [{ q: 'dmg', v: BANK, if: 'atk.attack' }, bankMod('check'), bankMod('cast'), bankMod('dodge')],
      on: [
        { at: 'defeats', who: 'allyOrSelf', if: 'enemy(self, tgt)', do: [{ op: 'tally', key: 'stone-kills', who: 'self', n: 1 }] },
        { at: 'roundStart', who: 'any', once: 'round', do: [
          { op: 'set', key: 'fives', v: "(self.tally('stone-kills') - self.tally('stone-counted')) / 5" },
          { op: 'tally', key: 'stone-counted', who: 'self', n: "n('fives') * 5" },
          { op: 'tally', key: 'stone-bank', who: 'self', n: "n('fives')", max: 5 },
        ] },
        spent('attackHit'), spent('checkPassed'), spent('checkFailed'),
      ],
      acts: [{ id: 'count', name: 'Invoke The Counting', cost: { ap: 1 }, limit: 'adventure', do: [{ op: 'grant', to: 'enemies(self, 99)', until: 'adventure', rule: counting }] }],
      reacts: [{
        id: 'price', name: "The Tide's Price", on: ['declare', 'cast', 'use', 'loss'], cost: { ap: 0 }, protects: 'none',
        if: '(trig.damaging || trig.loss) && in(trig.aff, self)', commit: 'zeroBefore',
        do: [
          { op: 'pickUnits', from: { t: 'unit', who: 'enemy', range: 6, los: false, unseen: true }, as: 'debtor', title: "Who pays the Tide's Price?" },
          { op: 'damage', to: '$debtor', roll: 'self.hp', type: 'necrotic' },
        ],
      }],
    },
    'itm.old-wodes-iron-shod-staff': {
      acts: [{
        id: 'strike', name: 'Strike the landmark three times', cost: { ap: 2 }, limit: 'adventure', harmful: false, if: "nearTerrain(self, 'natural', 'adj')",
        do: [{ op: 'check', who: 'self', ab: 'SPI', tn: 12, pass: [
          { op: 'heal', to: 'allies(self, 6)', roll: '1d6' },
          { op: 'grant', to: 'allies(self, 6)', until: 'adventure', rule: { name: 'Answered Strikes', mods: [{ q: 'check', v: 1, type: 'SPI', once: 'next' }] } },
        ] }],
      }],
    },
    'itm.the-antlered-path-seal': {
      name: 'Antlered Path Seal',
      mods: [{ q: 'ignoreTerrain', v: 'natural' }],
      aura: [{ r: 3, who: 'ally', mods: [{ q: 'ignoreTerrain', v: 'natural' }] }],
      // R-18
      reacts: [{
        id: 'display', name: 'Display the Seal', on: ['declare', 'use'], cost: { ap: 0 }, limit: 'adventure', protects: 'choose', who: 'allyOrSelf',
        if: "by.monster && (by.beast || by.fey || by.tag('plant') || by.tag('from:greenmark')) && (same(self, tgt) || adj(self, tgt)) && in(trig.aff, tgt)",
        effect: { k: 'cancel' },
        do: [
          { op: 'grant', to: 'self', until: 'roundEnd', v: { m: 'by.id' }, rule: { name: 'The path is closed', mods: [SHUT], aura: [{ r: 'adj' as never, who: 'ally', mods: [SHUT] }] } },
          { op: 'endAct', who: 'by', if: '!by.boss && by.acting' },
        ],
      }],
    },
    'itm.the-three-strike-staff': {
      on: [{ at: 'attackDone', if: '!atk.tm', do: [{ op: 'each', of: 'targets', do: [{ op: 'cond', to: 'it', c: 'frightened', until: 'nextActEnd', if: `it.monster && ${WILD}` }] }] }],
      acts: [{
        id: 'ground', name: 'Strike the Ground', cost: { ap: 3 }, limit: 'adventure', if: '!self.engaged',
        do: [{ op: 'check', who: 'self', ab: 'SPI', tn: 14, pass: [
          // 921: Shallow Water is Difficult Terrain too, so natural Shallow Water is cleared as well.
          { op: 'terrain', at: 'map', where: "terrain($sq, 'natural') && terrain($sq, 'difficult shallow')", clear: ['difficult', 'shallow'] },
          { op: 'cond', to: `others(self, 12, it.monster && ${WILD})`, c: 'stunned', until: 'roundEnd' },
          { op: 'heal', to: 'allies(self, 6)', roll: '2d6' },
        ] }],
      }],
    },
    'itm.karnessas-iron-seal': {
      mods: [{ q: 'check', v: 1, type: 'SPI', if: "(by.undead || by.fiend) && (atk.ability || atk.of('ability'))" }],
      reacts: [{
        id: 'press', name: "Press Karnessa's Seal", on: ['declare', 'cast', 'use', 'loss'], cost: { ap: 0 }, limit: 'adventure', protects: 'choose', who: 'ally',
        if: '(trig.damaging || trig.loss) && tgt.summon && same(tgt.maker, self) && in(trig.aff, tgt)', commit: 'zeroBefore',
        do: [{ op: 'survive', to: 'tgt', hp: 1 }],
      }],
    },
    'itm.the-iron-vein-blade': {
      mods: [{ q: 'dmg', v: '1d6', type: 'necrotic', if: FOUL }],
      on: [{ at: 'attackDamaged', once: 'adventure', may: 'Invoke the Iron-Vein Sealing', if: '(tgt.undead || tgt.fiend) && tgt.hp > 0', do: [
        { op: 'grant', to: 'tgt', if: 'tgt.monster', until: 'nextActEnd', rule: { name: 'Iron-Vein Sealing', mods: [{ q: 'noAiSteps' }] } },
        { op: 'if', if: '!tgt.monster', then: [{ op: 'check', who: 'tgt', ab: 'SPI', tn: 14, fail: [{ op: 'grant', to: 'tgt', until: 'nextActEnd', rule: { name: 'Iron-Vein Sealing', mods: [{ q: 'noUse', v: 'ability' }] } }] }] },
      ] }],
    },
    'itm.karnessas-binding': {
      mods: [{ q: 'immune', v: 'necrotic' }, { q: 'resist', v: 'psychic' }],
      reacts: [{
        id: 'bind', name: 'Issue a Binding', on: 'use', cost: { ap: 0 }, limit: 'round', protects: 'none',
        if: 'by.monster && (by.undead || by.fiend) && dist(self, by) <= 6', effect: { k: 'cancel' }, do: [{ op: 'endAct', who: 'by', if: '!by.boss && by.acting' }],
      }],
      acts: [{
        id: 'seal', name: 'Invoke The Iron-Vein Seal', cost: { ap: 3 }, limit: 'adventure',
        target: [{ t: 'unit', who: 'enemy', range: 6, if: 'tgt.monster && (tgt.undead || tgt.fiend)' }],
        do: [
          ...hobble('tgt', 'nextActEnd', 'tgt.boss'),
          { op: 'if', if: '!tgt.boss', then: [
            { op: 'cond', to: 'tgt', c: 'immobilized', until: 'adventure' },
            { op: 'grant', to: 'tgt', until: 'adventure', rule: { name: 'Iron-Vein Seal', tags: ['curse'], mods: [{ q: 'noUse', v: 'ability' }, { q: 'noRise' }] } },
            { op: 'cv', to: 'tgt', v: 0 },
          ] },
        ],
      }],
    },
    'itm.bell-shard-charm': {
      mods: [{ q: 'check', v: 1, type: 'SPI', if: "resists('frightened') && by.undead" }],
      on: [{ at: 'woke', who: 'enemy', within: 12, if: 'self.hp > 0 && it.monster && it.undead', may: 'Bell-Shard Charm: make an INT Check', do: [
        { op: 'check', who: 'self', ab: 'INT', tn: 12, pass: [
          { op: 'uncond', to: 'it', c: 'hidden' },
          { op: 'grant', to: 'self', until: 'roundEnd', v: { m: 'it.id' }, rule: { name: 'The Charm chimes', stack: true, mods: [{ q: 'seeHidden', if: "same(tgt, v('m'))" }] } },
        ] },
      ] }],
    },
    'itm.the-iron-knell-maul': {
      mods: [{ q: 'dmg', v: '1d6', type: 'holy', if: 'tgt.undead' }],
      // Before the damage, so that a blow that fells them is already answered.
      on: [{ at: 'attackRolled', if: "e('r') == 1", do: [{ op: 'grant', to: 'targets', if: 'tgt.undead && tgt.monster', until: 'roundEnd', rule: {
        name: 'Iron Knell', mods: [{ q: 'noRise' }],
        on: [{ at: 'zeroBefore', do: [{ op: 'grant', to: 'self', until: 'adventure', rule: { name: 'Knelled', mods: [{ q: 'noRise' }] } }] }],
      } }] }],
    },
    'itm.the-echoing-aegis': {
      reacts: [{
        id: 'bell', name: 'Echoing Bell', on: 'declare', cost: { ap: 0 }, limit: 'adventure', protects: 'self',
        if: 'trig.attack && in(trig.aff, self)', commit: 'zeroBefore',
        do: [{ op: 'survive', to: 'self', hp: 1, then: [{ op: 'each', of: 'monsters()', do: [
          { op: 'cond', to: 'it', c: 'stunned', until: 'roundEnd', if: 'it.undead' },
          { op: 'grant', to: 'it', if: 'it.undead', until: 'adventure', rule: { name: 'The shield rang', mods: [{ q: 'noRise' }] } },
        ] }] }],
      }],
    },
    'itm.the-bells-tongue': {
      mods: [{ q: 'condImmune', v: 'frightened', if: QUIET }],
      on: [
        { at: 'resolved', who: 'any', if: QUIET, do: [{ op: 'revoke', to: 'self', rule: HEARD }] },
        { at: 'roundStart', who: 'any', once: 'round', if: QUIET, do: [{ op: 'revoke', to: 'self', rule: HEARD }] },
        { at: 'monsterPhaseStart', who: 'any', once: 'round', if: QUIET, do: [{ op: 'each', of: 'enemies(self, 6, it.monster && it.undead)', do: [
          { op: 'grant', to: 'self', until: 'roundEnd', v: { m: 'it.id' }, rule: { name: "The Bell's Tongue", stack: true, mods: [{ ...SHUT, if: `${SHUT.if} && (e('what') == 'attack' || e('what') == 'ability') && ${QUIET}` }] } },
        ] }] },
      ],
      reacts: [{
        id: 'ring', name: 'The Bell rings', on: 'use', cost: { ap: 0 }, limit: 'round', protects: 'none',
        if: `${QUIET} && by.monster && by.undead && atk.tag('undying') && dist(self, by) <= 6`, effect: { k: 'cancel' },
      }],
      acts: [{
        id: 'toll', name: "Ring The Bell's Tongue fully", cost: { ap: 2 }, limit: 'adventure', if: QUIET,
        do: [
          { op: 'each', of: 'monsters()', do: [
            { op: 'grant', to: 'it', if: 'it.undead', until: 'adventure', rule: { name: 'Tolled', mods: [{ q: 'noRise' }] } },
            { op: 'lose', to: 'it', roll: 'it.hp + it.thp', sure: true, if: 'it.undead && !it.boss' },
          ] },
          { op: 'tally', key: 'tongue-silent', who: 'self', n: 1 },
        ],
      }],
    },
  },
  uses: {
    // Applied to one Arcane Scroll before the adventure begins (4975): here, in the first round and for no cost.
    'itm.vanes-marginal-notes': {
      id: 'apply', name: 'Apply to an Arcane Scroll', cost: {}, limit: 'adventure', harmful: false, if: 'round == 1',
      do: [{ op: 'custom', fn: 'items-5.apply' }, { op: 'grant', to: 'self', until: 'adventure', rule: { name: "Vane's Marginal Notes", on: [
        { at: 'scrollRead', once: 'adventure', if: "fn('items-5.noted')", cost: { item: { e: 'itm.vanes-marginal-notes' } }, do: [{ op: 'grant', to: 'self', until: 'source', rule: { name: 'Notes in the margin', mods: [{ q: 'cast', v: 2 }] } }] },
      ] } }],
    },
    'itm.old-wodes-tithe-bundle': {
        id: 'place', name: 'Place the Tithe-Bundle', cost: { ap: 1, item: { e: 'itm.old-wodes-tithe-bundle' } }, limit: 'adventure', harmful: false,
        // "A tree, stone, or natural landmark": no building, and nothing that stands about in one (890). Many of them are Impassable or Blocking.
        target: [{ t: 'feature', range: 1, if: `(terrain($sq, 'natural') || !terrain($sq, '${BUILT}'))` }],
        do: [{ op: 'grant', to: 'self', until: 'roundEnd', rule: {
          name: 'Tithe-Bundle',
          // R-134: it ends once the first attack, harmful Power or Special Ability, Push, or Trip against a Monster has resolved.
          mods: [{ q: 'untargetable', if: "by.monster && (e('what') == 'attack' || e('what') == 'ability')" }],
          on: [
            // Any Monster among the targets of a Sweep or in an area, not the first target alone, and also one that this has killed.
            { at: 'attackDone', if: "fn('items-5.monster')", do: UNWARD },
            { at: 'castDone', if: "e('harmful') == 1 && fn('items-5.monster')", do: UNWARD },
            { at: 'abilityUsed', after: true, if: "e('harmful') == 1 && e('what') == 'ability' && fn('items-5.monster')", do: UNWARD },
            { at: 'actionDone', if: "(e('kind') == 'push' || e('kind') == 'trip') && tgt.monster", do: UNWARD },
          ],
        } }],
    },
    'itm.vial-of-iron-vein-blood': {
      id: 'seal', name: 'Apply the blood', cost: { ap: 1, item: { e: 'itm.vial-of-iron-vein-blood' } }, limit: 'adventure', harmful: false,
      // No `point` is a Blocking square. So for a wall section, or another Blocking feature, the user chooses their own space beside it, and then the section.
      target: [{ t: 'point', range: 1, if: `terrain($sq, 'any door') || ${SILL} || dist($sq, self) == 0 && nearTerrain(self, 'blocking', 1)`, label: 'Choose the feature, or your own space for a wall section' }],
      do: [
        { op: 'if', if: "dist(at(t0), self) == 0 && nearTerrain(self, 'blocking', 1)", then: [{ op: 'choose', title: 'Apply the blood to what?', opts: [
          { label: 'A wall section, or other Blocking Terrain', do: [
            { op: 'pickSquare', from: { t: 'feature', range: 1, if: "terrain($sq, 'blocking')" }, as: 'wall', title: 'Which section?' },
            { op: 'zone', at: 'map', where: "fn('items-5.piece', $sq, at($wall))", ...SEALED },
          ] },
          { label: 'The feature in your own space', if: `terrain(self, 'any ${THRESHOLD}') || fn('items-5.sill', at(self))`, do: [{ op: 'zone', at: 'map', where: "fn('items-5.piece', $sq, at(t0))", ...SEALED }] },
        ] }], else: [{ op: 'zone', at: 'map', where: "fn('items-5.piece', $sq, at(t0))", ...SEALED }] },
      ],
    },
  },
  numbers: {
    'itm.vanes-blood-written-tome': '8 is the most that 2d4 HP can take.',
    'itm.salttides-counting-stone': '"Increased by 50%" is written as half again.',
    'itm.salttides-ledger': '"Doubled" is times 2, and 99 is the whole battlefield.',
    'itm.vanes-iron-cage': 'One HP of each two extends nothing; "1" is the printed minimum.',
  },
} satisfies EffectFile;
