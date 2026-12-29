// The Bosses from the Frost Bailiff Magistrate to Vossegar. Relentless Assault, Boss Scale, and the substitutes of 10157-10179 are the engine's,
// and universal abilities (9.6) are the shared `sa.*` rules. The Ancient Void Dragon stands in monsters-basic.ts.
import type { ActSpec, EffectFile, Op, RuleSpec } from '../../src/engine/types.ts';
import { onHit } from './universal-2.ts';

const BAILIFF = 'mon.the-frost-bailiff-magistrate', PRINCE = 'mon.the-sun-crowned-prince', WARDEN = 'mon.the-antlered-warden-of-the-tithe',
  VOICE = 'mon.the-voice-beneath-the-bells', MAEL = 'mon.maelthorn-the-verdant', SIRRACH = 'mon.sirrach-the-black', VISATH = 'mon.visath-the-white',
  KHORRUN = 'mon.khorrun-the-dracolich', VOSSEGAR = 'mon.vossegar-of-the-flooded-cathedral';
const SONG = `${VOICE}.heard-the-song`;

const step = (a: Omit<ActSpec, 'id' | 'cost'>): RuleSpec => ({ acts: [{ id: 'step', cost: {}, ...a }] });
/** "Once per adventure, place n X in legal spaces within r. They are Awake." */
const court = (key: string, n: number, range: number, x: Partial<ActSpec> = {}): RuleSpec => step({ limit: 'adventure', ...x, do: [{ op: 'summon', key, n, range }] });
/** A Breath: "Each affected combatant suffers 4d8 damage." */
const breath = (shape: { cone: number } | { line: [number, number] }, type: 'poison' | 'necrotic' | 'ice' | 'lightning' | 'acid'): RuleSpec =>
  step({ target: [{ t: 'area', shape, hits: 'any' }], do: [{ op: 'damage', to: 'area', roll: '4d8', type }] });
/** "Each attack targets the nearest visible enemy above 0 HP, or the nearest visible enemy if none is above 0 HP", as for the Ancient Void Dragon. */
const wyrm: RuleSpec = { multi: [{ pick: 'near' }], mods: [{ q: 'priority', v: 'never', if: "!e('area') && tgt.hp <= 0 && count('enemiesUp', self, 99, perceives(self, it)) > 0" }] };
/** The weakest enemy whom Burrow Ambush can reach is Knocked Out. */
const FALLEN = "(count('enemies', self, 99, it.hp <= 0 && fn('monsters-15.weakest', it)) > 0)";
const unyielding: RuleSpec = { mods: [{ q: 'condWard', once: 'round' }] };
/** "At the start of this Monster's activation, roll 1d6. On a 6, ..." */
const onSix = (l: Op[]): RuleSpec => ({ on: [{ at: 'actStart', do: [{ op: 'table', die: 6, rows: [[1, 5, []], [6, 6, l]] }] }] });
/** "An enemy within r treats all terrain as Difficult Terrain." */
const mire = (r: number, name: string): RuleSpec => ({ name, aura: [{ r, who: 'enemy', area: true, mods: [{ q: 'allDifficult' }] }] });

export default {
  batch: 'monsters-15',
  source: '10250-10272, 10411-10632',
  rules: {
    /* ------------------------------------------------ the Frost Bailiff Magistrate */
    [`${BAILIFF}.summon-the-court`]: court('mon.white-court-guard', 2, 6),
    [`${BAILIFF}.final-judgement`]: step({
      target: [{ t: 'unit', who: 'enemy', range: 12, rank: 'low' }],
      do: [
        { op: 'grant', to: 'self', until: 'curActEnd', rule: 'fx.monsters-15.judgement' },
        { op: 'strike', at: 'tgt', nat: `${BAILIFF}.sentence-of-ice`, n: 1 },
        { op: 'revoke', to: 'self', rule: 'fx.monsters-15.judgement' },
      ],
    }),
    // Read after the attack's own SPI Check. A Dodged attack is not suffered, and brings neither.
    'fx.monsters-15.judgement': { name: 'Final Judgement', on: [{ at: 'attackDone', if: '!atk.dodged && !tgt.immobilized', do: [{ op: 'cond', to: 'tgt', c: 'slowed', until: 'roundEnd' }] }] },
    [`${BAILIFF}.sentence-of-ice`]: onHit([{ op: 'check', who: 'tgt', ab: 'SPI', against: 'immobilized', fail: [{ op: 'cond', to: 'tgt', c: 'immobilized', until: 'roundEnd' }] }], `${BAILIFF}.sentence-of-ice`),
    [`${BAILIFF}.sentence-of-stillness`]: onSix([
      { op: 'check', who: 'enemies(self, 8, los)', ab: 'SPI', against: 'stunned ice', as: 'ok' },
      { op: 'damage', to: 'enemies(self, 8, los)', roll: '2d8', type: 'ice', half: 'in($ok, tgt)', sep: false },
      { op: 'cond', to: '$okFailed', c: 'stunned', until: 'roundEnd' },
    ]),
    [`${BAILIFF}.aura-of-frozen-law`]: mire(4, 'Aura of Frozen Law'),

    /* ------------------------------------------------------ the Sun-Crowned Prince */
    [`${PRINCE}.searing-decree`]: step({ target: [{ t: 'area', shape: { burst: 3 }, range: 12, hits: 'any' }], do: [{ op: 'damage', to: 'area', roll: '4d8', type: 'fire' }] }),
    [`${PRINCE}.raise-the-tomb-court`]: court('mon.skeleton-warrior', 2, 6),
    [`${PRINCE}.royal-authority`]: { name: 'Royal Authority', aura: [{ r: 10, who: 'ally', if: 'tgt.undead', mods: [{ q: 'av', v: 1 }] }] },

    /* ------------------------------------------- the Antlered Warden of the Tithe */
    [`${WARDEN}.call-the-wild-court`]: court('mon.briarling', 2, 8),
    [`${WARDEN}.enforce-the-tithe`]: step({
      // The most objectives first; with none carried, and between equals, the nearest.
      target: [{ t: 'unit', who: 'enemy', range: 12, rank: "fn('monsters-15.objectives', tgt) * 1000 - dist(self, tgt)" }],
      do: [{ op: 'check', who: 'tgt', ab: 'SPI', against: 'immobilized', fail: [{ op: 'pull', to: 'tgt', d: 4 }, { op: 'cond', to: 'tgt', c: 'immobilized', until: 'roundEnd' }] }],
    }),
    [`${WARDEN}.wild-staff`]: onHit([{ op: 'check', who: 'tgt', ab: 'STR', against: 'slowed', fail: [{ op: 'cond', to: 'tgt', c: 'slowed', until: 'roundEnd' }] }], `${WARDEN}.wild-staff`),
    [`${WARDEN}.thundering-stamp`]: onSix([{ op: 'damage', to: 'enemies(self, 4)', roll: '2d8', type: 'blunt', sep: false }]),
    [`${WARDEN}.forest-stride`]: { mods: [{ q: 'ignoreTerrain' }] },
    // Each start of a Monster Phase is one resolution: what burned before it stops this one alone.
    [`${WARDEN}.verdant-regeneration`]: {
      on: [
        { at: 'damaged', if: "in(e('types'), 'fire') || in(e('types'), 'acid')", do: [{ op: 'grant', to: 'self', until: 'adventure', rule: 'fx.monsters-15.scorched' }] },
        { at: 'monsterPhaseStart', do: [{ op: 'heal', to: 'self', roll: '5 * scale', if: "!has(self, 'fx.monsters-15.scorched')" }, { op: 'revoke', to: 'self', rule: 'fx.monsters-15.scorched' }] },
      ],
    },
    'fx.monsters-15.scorched': { name: 'Regeneration stopped' },

    /* ----------------------------------------------- the Voice Beneath the Bells */
    [`${VOICE}.the-song`]: step({
      if: "count('enemies', self, 12, it.hero && los(self, it)) > 0",
      do: [{
        op: 'check', who: 'enemies(self, 12, los, it.hero)', ab: 'SPI', against: 'frightened sleeping move',
        fail: [{ op: 'cond', to: 'tgt', c: 'frightened' }, { op: 'pull', to: 'tgt', d: 3 }],
        fumble: [{ op: 'cond', to: 'tgt', c: 'sleeping' }],
      }],
    }),
    [`${VOICE}.reaching-grasp`]: onHit([{ op: 'check', who: 'tgt', if: 'tgt.hero', ab: 'SPI', fail: [{ op: 'grant', to: 'tgt', until: 'lasting', rule: SONG }] }], `${VOICE}.reaching-grasp`),
    [`${VOICE}.chorus-of-the-lost`]: onSix([
      { op: 'check', who: 'heroes()', if: `has(tgt, '${SONG}')`, ab: 'SPI', against: 'psychic', as: 'ok' },
      { op: 'damage', to: 'heroes()', if: `has(tgt, '${SONG}')`, roll: '3d8', type: 'psychic', half: 'in($ok, tgt)' },
    ]),
    // The same id as the campaign's own copy (src/campaign/rules.ts), which only loads when this one has not.
    [SONG]: { name: 'Heard the Song', mods: [{ q: 'spi', v: -1 }] },
    [`${VOICE}.bell-sense`]: { on: [{ at: 'rung', who: 'any', do: [{ op: 'wake', who: 'group' }] }] },

    /* -------------------------------------------------------- Maelthorn the Verdant */
    [`${MAEL}.breath`]: breath({ cone: 6 }, 'poison'),
    [`${MAEL}.the-forest-answers`]: court('mon.forest-troll', 1, 6, { if: 'self.hp * 2 <= self.maxHp' }),
    [`${MAEL}.multi-attack`]: wyrm,
    [`${MAEL}.unyielding-will`]: unyielding,

    /* ----------------------------------------------------------- Sirrach the Black */
    [`${SIRRACH}.breath`]: breath({ line: [14, 1] }, 'necrotic'),
    [`${SIRRACH}.burrow-ambush`]: step({
      // RC532 10537: up to 8", whatever their Burrow Speed, to surface adjacent to the visible enemy with the lowest current HP, and only if that brings them there. A Knocked Out enemy has 0 HP and counts (7643, 7673),
      // but the mod of the Multi-Attack would strike them from a `target`: so `target` finds whoever stands (or stays with the Monster itself), and `$weak` whoever has fallen.
      if: "count('enemies', self, 99, fn('monsters-15.weakest', it)) > 0",
      target: [{ t: 'unit', who: 'any', rank: 'low', if: `${FALLEN} ? same(tgt, self) : enemy(self, tgt) && fn('monsters-15.weakest', tgt)` }],
      do: [
        { op: 'approach', to: 't0', if: `!${FALLEN}`, mode: 'burrow', d: 8, far: true, beside: true },
        { op: 'if', if: FALLEN, then: [
          { op: 'pickUnits', from: { t: 'unit', who: 'enemy', los: false, if: "fn('monsters-15.weakest', tgt)" }, as: 'weak', title: 'Burrow Ambush', random: true },
          { op: 'approach', to: '$weak', mode: 'burrow', d: 8, far: true, beside: true },
        ] },
        { op: 'grant', to: 'self', until: 'curActEnd', rule: 'fx.monsters-15.ambush' },
      ],
    }),
    'fx.monsters-15.ambush': { name: 'Burrow Ambush', mods: [{ q: 'dmgAdv', if: 'atk.attack' }], on: [{ at: 'attackDone', do: [{ op: 'revoke', to: 'self', rule: 'fx.monsters-15.ambush' }] }] },
    [`${SIRRACH}.multi-attack`]: wyrm,
    [`${SIRRACH}.withering-maw`]: onHit([{ op: 'grant', to: 'tgt', until: 'adventure', v: { d: 'amount' }, rule: { name: 'Withering Maw', stack: true, mods: [{ q: 'hpMax', v: "-v('d')" }] } }], `${SIRRACH}.bite`),
    [`${SIRRACH}.unyielding-will`]: unyielding,

    /* ------------------------------------------------------------ Visath the White */
    [`${VISATH}.breath`]: breath({ cone: 6 }, 'ice'),
    [`${VISATH}.glacial-sweep`]: step({
      if: "count('enemies', self, 4) > 0",
      do: [
        { op: 'check', who: 'enemies(self, 4)', ab: 'STR', against: 'slowed', fail: [{ op: 'cond', to: 'tgt', c: 'slowed', until: 'roundEnd' }] },
        { op: 'each', of: 'enemies(self, 4)', do: [{ op: 'terrain', at: 'map', where: 'dist($sq, it) == 0', add: ['difficult'], until: 'roundEnd' }] },
      ],
    }),
    [`${VISATH}.multi-attack`]: wyrm,
    [`${VISATH}.glacial-presence`]: mire(6, 'Glacial Presence'),
    [`${VISATH}.killing-frost`]: { on: [{ at: 'resolved', if: `atk.ent == '${VISATH}.breath'`, do: [{ op: 'table', die: 6, rows: [[1, 4, []], [5, 6, [{ op: 'cond', to: 'hit', if: '!tgt.monster && enemy(self, tgt)', c: 'immobilized', until: 'roundEnd' }]]] }] }] },
    [`${VISATH}.unyielding-will`]: unyielding,

    /* ------------------------------------------------------- Khorrun the Dracolich */
    [`${KHORRUN}.breath`]: breath({ line: [16, 1] }, 'lightning'),
    [`${KHORRUN}.raise-the-drowned-ledger`]: court('mon.skeleton-warrior', 1, 6),
    [`${KHORRUN}.multi-attack`]: wyrm,
    [`${KHORRUN}.paralyzing-presence`]: { name: 'Paralyzing Presence', aura: [{ r: 6, who: 'enemy', area: true, on: [{ at: 'actStart', do: [{ op: 'check', who: 'it', ab: 'SPI', against: 'slowed', fail: [{ op: 'cond', to: 'it', c: 'slowed', until: 'roundEnd' }] }] }] }] },
    [`${KHORRUN}.unyielding-will`]: unyielding,

    /* -------------------------------------------- Vossegar of the Flooded Cathedral */
    [`${VOSSEGAR}.breath`]: breath({ cone: 6 }, 'acid'),
    [`${VOSSEGAR}.rising-flood`]: step({ do: [{ op: 'terrain', at: 'map', where: "dist($sq, self) <= 8 && (terrain($sq, 'open') || terrain($sq, 'cover'))", add: ['difficult'] }] }),
    [`${VOSSEGAR}.multi-attack`]: wyrm,
    [`${VOSSEGAR}.drowning-coils`]: onHit([
      { op: 'pull', to: 'tgt', d: 2 },
      { op: 'if', if: 'tgt.water', then: [
        { op: 'cond', to: 'tgt', c: 'immobilized', until: 'adventure' },
        { op: 'grant', to: 'tgt', until: 'adventure', if: 'tgt.immobilized', rule: { name: 'Drowning Coils',
          on: [{ at: 'condEnded', if: "cname == 'immobilized'", do: [{ op: 'revoke', to: 'self', rule: `${VOSSEGAR}.drowning-coils` }] }],
          acts: [{ id: 'escape', name: 'Break Free', cost: { ap: 1 }, if: 'self.immobilized', do: [{ op: 'uncond', to: 'self', c: 'immobilized' }] }] } },
      ] },
    ], `${VOSSEGAR}.bite`),
    [`${VOSSEGAR}.unyielding-will`]: unyielding,
  },
  numbers: {
    [`${WARDEN}.enforce-the-tithe`]: '1000: puts the number of objectives before the distance',
    [`${SIRRACH}.burrow-ambush`]: '99: at any distance',
    [`${SIRRACH}.multi-attack`]: '99: at any distance',
    [`${MAEL}.multi-attack`]: '99: at any distance', [`${VISATH}.multi-attack`]: '99: at any distance',
    [`${KHORRUN}.multi-attack`]: '99: at any distance', [`${VOSSEGAR}.multi-attack`]: '99: at any distance',
    [`${MAEL}.the-forest-answers`]: '2: half their Max HP',
  },
} satisfies EffectFile;
