// The weather of the Pale City, the Sun-Drowned, and the Mire (11976). As in weather-1: modifiers, triggers, and ground as zones.
// `tags` on a rule say what a Waterskin, Arctic Gear, or another exemption can turn away. A trigger of a round has no combatant, so it asks `weather2.exposed`.
import type { Ctx } from '../engine/flow.ts';
import { footprint, grid, slipSq } from '../engine/geom.ts';
import { moverOf } from '../engine/move.ts';
import type { ECtx } from '../engine/expr.ts';
import { sqOf } from '../engine/place.ts';
import { ignores, sheltered } from '../engine/query.ts';
import { feet, G2, surface } from '../engine/space.ts';
import { gear } from '../engine/unit.ts';
import { TAG, type Op, type RuleSpec, type Sq, type Uid } from '../engine/types.ts';
import type { ScenarioFile } from './types.ts';

const P = 'wea.pale-city.', S = 'wea.sun-drowned.', M = 'wea.mire.';
const BLIZZARD = `${P}whiteout-blizzard`, SLEET = `${P}driving-snow-and-sleet`, FREEZE = `${P}freezing-fog-bank`, CHILL = `${P}biting-wind-chill`, RIME = `${P}rime-ice-accumulation`, POLAR = `${P}clear-polar-sky`;
const STORM = `${S}howling-sandstorm`, HEAT = `${S}unbearable-sun-and-heat`, GUSTS = `${S}sudden-sand-gusts`, MIRAGE = `${S}shimmering-heat-mirage`, SWELTER = `${S}sweltering-stillness`, BLAZE = `${S}clear-and-blazing-hot`;
const MIASMA = `${M}torrential-miasma-rain`, BANK = `${M}dense-choking-fog-bank`, INSECTS = `${M}plague-of-biting-insects`, BLOOM = `${M}unnatural-swamp-bloom`, HUMID = `${M}oppressive-humidity-and-stillness`, FEN = `${M}still-fen-air`;
const EXHAUSTION = 'fx.weather-2.exhaustion';

const sight = (v: number): NonNullable<RuleSpec['mods']>[number] => ({ q: 'sight', v });
/** Every area of Open and Cover Terrain becomes Difficult Terrain. */
const drift = (name: string, cause?: string): Op => ({ op: 'zone', at: 'map', where: "terrain($sq, 'open cover') || fn('weather2.veiled', $sq)", terrain: { tags: ['difficult'], ...(cause ? { cause } : {}) }, until: 'adventure', name });
/** A bank through the centre, the whole length of the battlefield: 1 follows North-South, 2 East-West. */
const bank = (width: number, name: string, rule?: RuleSpec): Op => ({ op: 'table', die: 2, rows: ([1, 2] as const).map((axis): [number, number, Op[]] => [axis, axis, [{ op: 'zone', at: 'map', where: `fn('weather2.band', $sq, ${axis}, ${width})`, cover: true, ...(rule ? { rule } : {}), until: 'adventure', name }]]) });

export default {
  batch: 'weather-2',
  source: '12077-12108',
  weathers: [BLIZZARD, SLEET, FREEZE, CHILL, RIME, POLAR, STORM, HEAT, GUSTS, MIRAGE, SWELTER, BLAZE, MIASMA, BANK, INSECTS, BLOOM, HUMID, FEN]
    .map((id) => ({ id, rules: id === POLAR || id === BLAZE || id === FEN ? [] : id === HEAT ? [id, EXHAUSTION] : [id] })),
  fns: {
    /** Solid ground that nobody knows of yet, such as the one real wall of the Mirror Maze. The snow lies on it as it lies all about it, and tells nothing. */
    'weather2.veiled': (c: ECtx, at: number) => (c.s.patches.some((p) => p.hid && p.cells.includes(sqOf(at))) ? 1 : 0),
    /** Does the Weather reach them at all (`noWeather`)? */
    'weather2.exposed': (c: ECtx, a: Uid, tag?: string) => (sheltered(c.s, a, { inst: { wx: 1 }, r: { spec: { tags: tag ? [tag] : [] } } } as never) ? 0 : 1),
    /** Is this square in the bank: `axis` 1 runs North-South, 2 East-West, `width` inches wide about the centre. */
    'weather2.band': (c: ECtx, at: number, axis: number, width: number) => {
      const q = sqOf(at), { w, h } = c.s.map, x = axis === 1 ? q % w : Math.floor(q / w), len = axis === 1 ? w : h;
      return 2 * x + 1 > len - width && 2 * x + 1 < len + width ? 1 : 0;
    },
    /** 11991: in the line 6" wide through the centre, perpendicular to direction `d` of 10.1 (1 North, clockwise). Counted in half squares, without roots. */
    'weather2.gust': (c: ECtx, a: Uid, d: number) => {
      const u = c.s.units[a], { w, h } = c.s.map, dx = [0, 1, 1, 1, 0, -1, -1, -1][d - 1], dy = [-1, -1, 0, 1, 1, 1, 0, -1][d - 1];
      return [...footprint(w, u.sz)].some((o) => { const q = u.sq + o, p = (2 * (q % w) + 1 - w) * dx + (2 * Math.floor(q / w) + 1 - h) * dy; return p * p < 36 * (dx * dx + dy * dy); }) ? 1 : 0;
    },
    /** 11990: is this their first activation of the adventure? Counted by the engine, so that one spent under a Weather Shift (5315) counts too. */
    'weather2.first': (c: ECtx, a: Uid) => (c.s.units[a].acts === 1 ? 1 : 0),
    /** 12004: did this movement take them from other ground into Difficult Terrain? */
    'weather2.entered': (c: ECtx, a: Uid) => {
      const u = c.s.units[a], t = (c.e?.trail ?? []) as Sq[];
      if (c.e?.kind === 'fly' || u.z > surface(c.s, u)) return 0;
      const g = grid(c.s), rough = (q: Sq) => [...footprint(g.w, u.sz)].some((o) => g.tags[q + o] & (TAG.difficult | TAG.shallow | TAG.deep));
      // Whoever falls comes out of the air, also straight down.
      if (c.e?.kind === 'fall') return t.length && rough(t[t.length - 1]) ? 1 : 0;
      return t.some((q, i) => i > 0 && rough(q) && !rough(t[i - 1])) ? 1 : 0;
    },
    /** Was the fall straight down, so that there is no direction away from where it began? */
    /** An ally of the Heroes, not of the Monsters. */
    'weather2.ours': (c: ECtx, a: Uid) => (c.s.units[a].side < 2 ? 1 : 0),
    /** The AD die of their Chest item, or 0. */
    'weather2.chest': (c: ECtx, a: Uid) => { const x = gear(c.s, c.s.units[a]).chest; return x?.adN ? x.ad : 0; },
  },
  ops: {
    /** 11981, D-851: 1" more, once the Slippery Terrain under them has had its Slide. Its direction is that of the Push or the fall, and random from straight above. */
    weather2Ice(g, f) {
      const s = g.s, u = s.units[(f.v.c as Ctx).self], m = moverOf(s, u);
      g.drop();
      // The Slide waits already. Whoever Slippery Terrain does nothing to has none, and gets none.
      const x = [...s.stack, ...g.next].findLast((y) => y.op === 'slip' && !('step' in y && y.step) && y.v.u === u.id);
      if (x && !ignores(s, u.id, 'slippery', { how: 'forced' }) && feet(s, u).some((q) => slipSq(G2(s), q, m))) x.v.more = 3;
    },
  },
  specs: {
    [BLIZZARD]: {
      name: 'Whiteout Blizzard', tags: ['cold', 'ice'], mods: [sight(6)],
      // Arctic Gear turns this away by its own rule (4665).
      on: [
        { at: 'battleStart', do: [drift('Snowdrifts', 'ice')] },
        { at: 'actEnd', who: 'any', if: "!terrain(self, 'any cover')", do: [{ op: 'damage', to: 'self', roll: '1', type: 'ice' }] },
      ],
    },
    [SLEET]: {
      name: 'Driving Snow and Sleet', tags: ['cold', 'ice'],
      mods: [sight(8), { q: 'dmgDis', if: 'atk.ranged && atk.weapon' }],
      on: [{ at: 'battleStart', do: [drift('Snow and Sleet', 'ice')] }],
    },
    [FREEZE]: {
      name: 'Freezing Fog Bank', tags: ['cold', 'ice'],
      on: [{ at: 'roundStart', if: 'round == 2', once: 'adventure', do: [bank(6, 'Freezing Fog', { name: 'Freezing Fog', tags: ['climate', 'cold', 'ice'], on: [{ at: 'actEnd', who: 'any', do: [{ op: 'damage', to: 'self', roll: '1', type: 'ice' }] }] })] }],
    },
    // RC532 12081: on Slippery Terrain of ice, snow, or frost, "the Slide in 2.9.5 is 3" instead of 2"", whatever brought them down.
    [CHILL]: {
      name: 'Biting Wind Chill', tags: ['cold'],
      mods: [{ q: 'speed', v: -1 }],
      on: [{ at: 'condGained', who: 'any', if: "cname == 'prone' && terrain(self, 'ice') && terrain(self, 'slippery') ", do: [
        { op: 'custom', fn: 'weather2Ice' },
      ] }],
    },
    [RIME]: {
      name: 'Rime Ice Accumulation', tags: ['cold', 'ice'],
      mods: [{ q: 'checkDis', type: 'STR', if: "e('kind') == 'climb'" }],
      on: [{ at: 'condGained', who: 'any', if: "cname == 'prone' && self.hero", do: [{ op: 'cond', to: 'self', c: 'slowed' }] }],
    },
    [STORM]: {
      name: 'Howling Sandstorm', tags: ['sand'], mods: [sight(6)],
      on: [
        { at: 'battleStart', do: [drift('Drifting Sand', 'wind')] },
        { at: 'actEnd', who: 'any', if: "!terrain(self, 'any cover')", do: [{ op: 'damage', to: 'self', roll: '1', type: 'piercing', ignoreAv: true }] },
      ],
    },
    [HEAT]: {
      name: 'Unbearable Sun and Heat', tags: ['heat'],
      on: [
        { at: 'actStart', who: 'any', once: 'adventure', if: "fn('weather2.first', self) && (self.hero || self.hireling || self.companion || (self.summon && fn('weather2.ours', self)))", do: [{ op: 'ap', to: 'self', n: -1 }] },
        { at: 'actStart', who: 'any', once: 'adventure', if: "self.monster && fn('weather2.first', self)", do: [{ op: 'grant', to: 'self', until: 'actEnd', rule: { name: 'Heat-Stricken', mods: [{ q: 'noAiSteps' }, { q: 'dmgDis', if: 'atk.attack', once: 'next' }] } }] },
      ],
    },
    // A rule of its own, because a Waterskin turns away the exhaustion and nothing else.
    [EXHAUSTION]: {
      name: 'Sun Exhaustion', tags: ['heat', 'thirst'],
      on: [{ at: 'actEnd', who: 'any', if: "round > 1 && self.hero && (self.spentOn('move') >= 2 || self.spentOn('attack') >= 1)", do: [
        { op: 'may', who: 'self', label: 'Declare a Waterskin', cost: { item: { e: 'gear.waterskin' } },
          do: [{ op: 'grant', to: 'self', until: 'adventure', rule: { name: 'Waterskin', mods: [{ q: 'noWeather', v: 'thirst' }] } }],
          // 11990: the loss is the Weather's own, for the log and for whoever suffers less from weather (2434).
          else: [{ op: 'lose', to: 'self', roll: '1', ent: HEAT }] },
      ] }],
    },
    [GUSTS]: {
      name: 'Sudden Sand Gusts', tags: ['sand'],
      on: [{ at: 'roundStart', if: 'round > 1', do: [{ op: 'table', die: 6, rows: [[1, 2, [
        { op: 'set', key: 'd', v: '1d8' },
        // D-854: one 1d3 for the whole line.
        { op: 'set', key: 'far', v: '1d3' },
        { op: 'each', of: 'all()', if: "!tgt.thing && fn('weather2.gust', tgt, $d) && fn('weather2.exposed', tgt, 'sand')", do: [
          { op: 'slide', to: 'tgt', d: '$far', dir: '$d' },
          { op: 'check', who: 'tgt', ab: 'STR', fail: [{ op: 'cond', to: 'tgt', c: 'blinded' }] },
        ] },
      ]], [3, 6, []]] }] }],
    },
    // Cover against the ranged attack alone, so that nobody can Hide behind it. Here `self` is the target, and `tgt` the attacker, whose aim it is that suffers.
    [MIRAGE]: { name: 'Shimmering Heat Mirage', tags: ['heat'], mods: [{ q: 'cover', if: "atk.attack && atk.ranged && dist(self, tgt) > 10 && fn('weather2.exposed', tgt, 'heat')" }] },
    [SWELTER]: { name: 'Sweltering Stillness', tags: ['heat'], mods: [{ q: 'speed', v: -1 }, { q: 'checkDis', type: 'STR' }] },
    [MIASMA]: {
      name: 'Torrential Miasma Rain', mods: [sight(6)],
      on: [
        { at: 'battleStart', do: [drift('Mire Mud', 'rain')] },
        { at: 'actEnd', who: 'any', if: "!terrain(self, 'any cover')", do: [{ op: 'check', who: 'self', ab: 'STR', fail: [{ op: 'cond', to: 'tgt', c: 'poisoned', d: 4 }] }] },
      ],
    },
    [BANK]: { name: 'Dense, Choking Fog Bank', on: [{ at: 'battleStart', do: [bank(8, 'Dense Fog')] }] },
    [INSECTS]: {
      name: 'Plague of Biting Insects',
      // Read as: a Chest item of AD d10 or higher spares the HP, so that there is nothing to swat away.
      on: [{ at: 'actStart', who: 'any', if: "self.hero && fn('weather2.chest', self) < 10", do: [{ op: 'may', who: 'self', label: 'Spend 1 AP to Swat the insects away', cost: { ap: 1 }, do: [], else: [{ op: 'lose', to: 'self', roll: '1' }] }] }],
    },
    [BLOOM]: {
      name: 'Unnatural Swamp Bloom',
      on: [{ at: 'roundStart', if: 'round == 3 || round == 5', do: [{ op: 'check', who: 'heroes()', if: "fn('weather2.exposed', tgt)", ab: 'SPI',
        fail: [{ op: 'ap', to: 'tgt', n: -1 }], fumble: [{ op: 'cond', to: 'tgt', c: 'stunned' }] }] }],
    },
    [HUMID]: {
      name: 'Oppressive Humidity and Stillness',
      on: [{ at: 'enters', who: 'any', once: 'round', if: "fn('weather2.entered', self)", do: [{ op: 'check', who: 'self', ab: 'STR', fail: [{ op: 'cond', to: 'tgt', c: 'slowed', until: 'actEnd' }] }] }],
    },
  },
  numbers: { [GUSTS]: 'Random Direction of 10.1 is a d8' },
} satisfies ScenarioFile;
