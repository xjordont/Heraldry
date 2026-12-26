// The weather of the Greenmark, the Ashlands, and the Undermarches (11939). A lasting effect is a modifier, a moment is a trigger, and ground and light are zones over the whole board.
// A trigger at the start or end of a round has no combatant of its own, so it asks `weather1.exposed` who is exempt (4860).
import type { ECtx } from '../engine/expr.ts';
import { amount, mods, sheltered } from '../engine/query.ts';
import { on, surface } from '../engine/space.ts';
import type { Op, RuleSpec, Uid } from '../engine/types.ts';
import type { ScenarioFile } from './types.ts';

const G = 'wea.greenmark.', A = 'wea.ashlands.', U = 'wea.undermarches.';
const DELUGE = `${G}blackwater-deluge`, RAIN = `${G}heavy-rain-and-mud`, FOG = `${G}thick-morning-fog`, WIND = `${G}strong-gusting-winds`, SHOWERS = `${G}intermittent-showers`, DAPPLED = `${G}dappled-sunlight`;
const ASH = `${A}ashfall-blackout`, HAZE = `${A}dust-haze`, SUN = `${A}blistering-sun`, STILL = `${A}unsettling-stillness`, GUSTS = `${A}sudden-sand-gusts`, CLEAR = `${A}clear-skies-hot-air`;
const GLOOM = `${U}deep-gloom-and-condensation`, QUIET = `${U}quiet-still-and-dark`, ECHOES = `${U}disorienting-echoes`, TREMORS = `${U}minor-cave-tremors`, FOUL = `${U}stagnant-foul-air`, BLOOM = `${U}phosphorescent-bloom`;

const DARK: Op = { op: 'zone', at: 'map', dark: 'normal', until: 'adventure', name: 'Darkness' };
/** 11963: a scenario's own lighting goes before a Cavern Condition's. */
const CAVERN_DARK: Op = { ...DARK, if: "!scen('ownLight')" };
/** 11943: "that is not explicitly Indoors or Rocky" is printed for the Greenmark's rain alone. */
const mud = (until: 'adventure' | 'roundEnd'): Op => ({ op: 'zone', at: 'map', where: "terrain($sq, 'open cover') && !terrain($sq, 'indoors rocky')", terrain: { tags: ['difficult'], cause: 'rain' }, until, name: 'Mud' });
const RAINED: RuleSpec['mods'] = [{ q: 'dmgDis', if: 'atk.attack && atk.ranged && dist(self, tgt) > 10' }];

export default {
  batch: 'weather-1',
  source: '11939-11976',
  weathers: [DELUGE, RAIN, FOG, WIND, SHOWERS, DAPPLED, ASH, HAZE, SUN, STILL, GUSTS, CLEAR, GLOOM, QUIET, ECHOES, TREMORS, FOUL, BLOOM]
    .map((id) => ({ id, rules: id === DAPPLED || id === CLEAR || id === BLOOM ? [] : [id] })),
  fns: {
    /** In the air: higher than the ground under them. */
    aloft: (c: ECtx, a?: number) => { const u = c.s.units[a ?? c.self]; return u && on(u) && u.z > surface(c.s, u) ? 1 : 0; },
    /** Does the Weather reach them at all (`noWeather`)? */
    'weather1.exposed': (c: ECtx, a: Uid, tag?: string) => (sheltered(c.s, a, { inst: { wx: 1 }, r: { spec: { tags: tag ? [tag] : [] } } } as never) ? 0 : 1),
    /** 11947: is this round's rain in force, so that no Weather Shift holds it back (5315) and nothing has ended it? */
    'weather1.raining': (c: ECtx) => (c.s.zones.some((z) => z.wx && !z.off && z.name === 'Mud') ? 1 : 0),
    /** 11967: how far does a sense of theirs take away what Darkness does? */
    'weather1.darksight': (c: ECtx, a: Uid) => Math.max(0, ...(['darkvision', 'superDark', 'blindsight'] as const).flatMap((q) => mods(c.s, q, a, {}).map((m) => (m.m.raw === undefined ? 999 : amount(m))))),
    /** A Monster with AV 1 or higher of its own. */
    'weather1.armoured': (c: ECtx, a: Uid) => (c.s.units[a].av >= 1 ? 1 : 0),
  },
  specs: {
    [DELUGE]: {
      name: 'Blackwater Deluge',
      mods: [{ q: 'sight', v: 6 }],
      on: [
        { at: 'battleStart', do: [mud('adventure')] },
        { at: 'actEnd', who: 'any', if: "!terrain(self, 'any cover')", do: [{ op: 'check', who: 'self', ab: 'STR', fail: [{ op: 'lose', to: 'tgt', roll: '1' }] }] },
      ],
    },
    [RAIN]: { name: 'Heavy Rain and Mud', mods: RAINED, on: [{ at: 'battleStart', do: [mud('adventure')] }] },
    [FOG]: { name: 'Thick Morning Fog', on: [{ at: 'battleStart', do: [{ op: 'zone', at: 'map', cover: true, until: 'adventure', name: 'Fog' }] }] },
    [WIND]: {
      name: 'Strong Gusting Winds',
      mods: [
        { q: 'finalDmg', v: -1, if: 'atk.ranged && atk.weapon' },
        { q: 'custom', if: "e('k') == 'windy'" },
      ],
      on: [{ at: 'roundEnd', do: [{ op: 'each', of: 'all()', if: "fn('aloft', tgt) && fn('weather1.exposed', tgt)", do: [{ op: 'table', die: 6, rows: [[1, 3, [{ op: 'slide', to: 'tgt', d: 1, dir: 'random' }]], [4, 6, []]] }] }] }],
    },
    [SHOWERS]: {
      name: 'Intermittent Showers',
      on: [{ at: 'roundStart', do: [{ op: 'table', die: 6, rows: [[1, 2, [mud('roundEnd'), { op: 'grant', to: 'scenario', until: 'roundEnd', rule: { name: 'Heavy Rain and Mud', tags: ['climate'], mods: [{ q: 'dmgDis', if: "atk.attack && atk.ranged && dist(self, tgt) > 10 && fn('weather1.raining')" }] } }]], [3, 6, []]] }] }],
    },
    [ASH]: {
      name: 'Ashfall Blackout',
      on: [
        { at: 'battleStart', do: [DARK, { op: 'zone', at: 'map', where: "terrain($sq, 'open cover')", terrain: { tags: ['difficult'] }, until: 'adventure', name: 'Ash' }] },
        // R-22: Cover Terrain alone shelters here, or their own Darkness would.
        { at: 'actEnd', who: 'any', if: "!terrain(self, 'cover terrain')", do: [{ op: 'lose', to: 'self', roll: '1' }] },
      ],
    },
    [HAZE]: {
      name: 'Dust Haze', tags: ['sand'],
      mods: [{ q: 'cover', if: 'tgt >= 0 && dist(self, tgt) > 10' }],
      on: [{ at: 'roundEnd', do: [{ op: 'check', who: 'heroes()', if: "!terrain(tgt, 'any cover') && fn('weather1.exposed', tgt, 'sand')", ab: 'STR', fail: [{ op: 'lose', to: 'tgt', roll: '1' }] }] }],
    },
    [SUN]: {
      name: 'Blistering Sun', tags: ['heat', 'thirst'],
      on: [{ at: 'actEnd', who: 'any', if: "self.hero && (self.spentOn('move') >= 2 || self.spentOn('attack') >= 1)", do: [
        { op: 'may', who: 'self', label: 'Declare a Waterskin', cost: { item: { e: 'gear.waterskin' } },
          do: [{ op: 'grant', to: 'self', until: 'adventure', rule: { name: 'Waterskin', mods: [{ q: 'noWeather', v: 'thirst' }] } }],
          else: [{ op: 'damage', to: 'self', roll: '1', type: 'fire' }] },
      ] }],
    },
    [STILL]: {
      name: 'Unsettling Stillness',
      mods: [{ q: 'checkDis', if: "e('kind') == 'spot' || (e('kind') == 'interact' && (about('speech') || about('hearing')))" }],
    },
    [GUSTS]: {
      name: 'Sudden Sand Gusts', tags: ['sand'],
      on: [{ at: 'monsterPhaseStart', do: [{ op: 'table', die: 6, rows: [[1, 2, [{ op: 'party', side: 'each', do: [
        { op: 'pickUnits', from: { t: 'unit', who: 'hero', range: 'global', unseen: true, if: 'tgt.hero && tgt.side == $side' }, as: 'swept', title: 'Whom the gust strikes', random: true },
        { op: 'slide', to: '$swept', d: 1, dir: 'random', if: "fn('weather1.exposed', tgt, 'sand')" },
        { op: 'check', who: '$swept', if: "fn('weather1.exposed', tgt, 'sand')", ab: 'STR', fail: [{ op: 'cond', to: 'tgt', c: 'blinded' }] },
      ] }]], [3, 6, []]] }] }],
    },
    [GLOOM]: {
      name: 'Deep Gloom and Condensation',
      mods: [
        // Two effects ignore what Darkness does without a sense that the engine measures: Mind Link (7228), and the Potion of Superior Blindsight within 18" (4277).
        { q: 'dmgDis', if: "atk.attack && atk.ranged && dist(self, tgt) > 6 && fn('weather1.darksight', self) < dist(self, tgt) && !has(self, 'pow.psychic.mind-link') && !(has(self, 'pot.t4.potion-of-superior-blindsight') && dist(self, tgt) <= 18)" },
        { q: 'ad', v: -1, if: '(self.hero || self.hireling || self.companion) && self.chest && !self.metalChest' },
        { q: 'av', v: -1, if: "self.monster && fn('weather1.armoured', self)" },
      ],
      on: [{ at: 'battleStart', do: [CAVERN_DARK] }],
    },
    [QUIET]: { name: 'Quiet, Still, and Dark', on: [{ at: 'battleStart', do: [CAVERN_DARK] }] },
    [ECHOES]: {
      name: 'Disorienting Echoes',
      mods: [{ q: 'rangeMult', v: 2, if: "atk.tag('sound')" }],
      // An Animal Companion is a Hireling (3256). R-235: only what says so in its rules text, which its entry writes as the tag `sound` or `speech`.
      on: [{ at: 'resolved', who: 'any', if: "(self.hero || self.hireling || self.companion) && (atk.tag('sound') || (atk.tag('speech') && atk.ability))", do: [{ op: 'wake', who: 'all', r: 12, at: 'sq:self' }] }],
    },
    [TREMORS]: {
      name: 'Minor Cave Tremors', tags: ['tremor'],
      on: [{ at: 'roundEnd', do: [{ op: 'table', die: 4, rows: [1, 2, 3, 4].map((q): [number, number, Op[]] => [q, q, [
        { op: 'check', who: 'all()', if: `!tgt.thing && quadrant(tgt) == ${q} && fn('weather1.exposed', tgt, 'tremor')`, ab: 'DEX', fail: [{ op: 'slide', to: 'tgt', d: 1, dir: 'random' }] },
      ]]) }] }],
    },
    [FOUL]: {
      name: 'Stagnant, Foul Air',
      on: [{ at: 'actEnd', who: 'any', if: 'self.hero && self.spent >= 3', do: [{ op: 'check', who: 'self', ab: 'STR', fail: [{ op: 'cond', to: 'tgt', c: 'weakened', until: 'roundEnd' }] }] }],
    },
  },
  numbers: { [GLOOM]: '18 is the reach of the Potion of Superior Blindsight (4277)', [TREMORS]: '2 and 3 are faces of the 1d4', [SHOWERS]: 'the effects of Heavy Rain and Mud (11944) for the round' },
} satisfies ScenarioFile;
