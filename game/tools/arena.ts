// Random battles with everything in chapters 6 to 9: Heroes of every class and Level with random talents, items, and Powers against random Monsters, on the maps of the book.
//   node tools/arena.ts --name a4 --from 1 --to 600 --workers 1 --minutes 20      plays the games that are missing, for so many minutes of the processor in each worker
//   node tools/arena.ts --name a1 --report                                         what was dealt, what fired, and what never did
//   node tools/arena.ts --name a5 --from 1 --to 90 --workers 1 --want tal.x,pow.y  battles around these entries, to hear them for certain
//   node tools/arena.ts --name t --from 1 --to 24 --theme gear                      one theme alone, to look for something
//   node tools/arena.ts --name f --from 1 --to 24 --freeze 1                        freezes every state before the next step, which finds whatever writes into an older one. Without it, every tenth seed does. 0: none
// Each seed gives the same battle. The decks go round, so that a few dozen games deal every entry once. A finished game is one line of .cache/sim/<name>.jsonl, with the rules that spoke in it.
import { fork } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { picker, useOf } from '../src/ai/random.ts';
import type { ActionButton } from '../src/engine/api.ts';
import { loadDb, type Db } from '../src/data/load.ts';
import type { HeroRecord } from '../src/engine/api.ts';
import { cloneState } from '../src/engine/clone.ts';
import { G, OPS } from '../src/engine/core.ts';
import { entries, touch } from '../src/engine/query.ts';
import * as E from '../src/engine/index.ts';
import { actions, check, declare, needs, targets } from '../src/engine/legal.ts';
import { TAG, type ActionDecl, type Decision, type GameOptions, type ItemInst, type RuleSpec, type State } from '../src/engine/types.ts';
import type { Setup } from '../src/scenarios/setup.ts';
import type { ObjDef, ScenarioDef } from '../src/scenarios/types.ts';
import { gainLevel, hireList, hirelingLimit, randomGain } from '../src/setup/advance.ts';
import { dress, handsNo, randomHero, stopsCasting, talentPicks, type Hands } from '../src/setup/create.ts';
import { fingerprint, freeze, invariants, soundness } from './invariants.ts';
import { BOTS, type Bot } from './play.ts';

const root = join(import.meta.dirname, '..');
const arg = (k: string, d = ''): string => { const i = process.argv.indexOf(`--${k}`); return i < 0 ? d : (process.argv[i + 1] ?? ''); };
type Pick = (n: number) => number;

/* ------------------------------------------------------------------ the arena */

/** The maps of all 36 scenarios, for the battles without a theme. */
const ALL = (JSON.parse(readFileSync(join(root, 'data/generated/scenarios.json'), 'utf8')) as { id: string }[]).map((x) => x.id).filter((x) => x.startsWith('scn.'));
/** Those with two edges to start from and open ground between them, for the themes. The Monsters stand at the marks of the random Groups. */
const MAPS = ['scn.greenmark-1', 'scn.ashlands-1', 'scn.undermarches-4', 'scn.pale-city-1', 'scn.sun-drowned-2', 'scn.mire-1'];
/** Monsters of the battle that is being set up, one list for each Group. The last Groups may be at peace with everybody. */
let foes: string[][] = [];
/** The theme of that battle, if it has one. */
let stage: Theme | null = null;
/** What stands about, so that gear, scrolls, and Checks have something to work on. The numbers are of no printed rule: this is a proving ground. */
const FX = 'fx.arena.';
const study = (about: string): RuleSpec => ({ name: 'Study', acts: [{ id: 'study', name: 'Study it', cost: { ap: 1 }, interact: true, harmful: false, do: [{ op: 'check', who: 'self', ab: 'INT', about, pass: [{ op: 'tally', key: 'studied' }] }] }] });
const SPECS: Record<string, RuleSpec> = {
  [`${FX}start`]: {
    name: 'The proving ground',
    on: [{ at: 'battleStart', do: [
      // One in three has been wounded before, so that the dead, and those who bleed for it, turn up in five rounds.
      { op: 'wound', to: 'heroes()', n: 2, if: 'tgt.id == 1 || tgt.id == 4' },
      { op: 'cond', to: 'heroes()', c: 'cursed', until: 'adventure', if: 'tgt.id == 2' },
    ] }],
  },
  // What a theme asks for (`start`). Ground that rises and gives way: whoever stood there falls 4".
  [`${FX}sink`]: { name: 'Ground that gives way', on: [{ at: 'roundStart', do: [{ op: 'each', of: 'heroes()', do: [{ op: 'if', if: '(it.id + round) % 2 == 0', then: [{ op: 'terrain', at: 'it', h: 4 }, { op: 'terrain', at: 'it', h: 0 }] }] }] }] },
  [`${FX}embers`]: { name: 'Embers', on: [{ at: 'actStart', who: 'any', if: 'it.hero', do: [{ op: 'damage', to: 'it', roll: '1d6', type: 'fire' }] }] },
  [`${FX}snare`]: { name: 'Snares', on: [{ at: 'roundStart', do: [{ op: 'cond', to: 'heroes()', c: 'immobilized', until: 'roundEnd', if: 'tgt.id == 1 || tgt.id == 4 || round == 2' }] }] },
  [`${FX}wane`]: { name: 'Worn down', on: [{ at: 'battleStart', do: [{ op: 'lose', to: 'monsters()', roll: 'floor(tgt.hp / 2)' }] }] },
  [`${FX}scars`]: { name: 'Old wounds', on: [{ at: 'battleStart', do: [{ op: 'wound', to: 'heroes()', n: 1, if: 'tgt.id != 1 && tgt.id != 4' }] }] },
  [`${FX}dusk`]: { name: 'Dusk', on: [{ at: 'roundStart', do: [{ op: 'cond', to: 'heroes()', c: 'hidden', if: 'tgt.id == 1 || tgt.id == 4' }] }] },
  [`${FX}lever`]: study('mechanical lever'),
  [`${FX}slab`]: study('clue inscription'),
  [`${FX}bell`]: { name: 'Bell', acts: [{ id: 'ring', name: 'Ring the bell', cost: { ap: 1 }, interact: true, harmful: false, do: [{ op: 'ring', kind: 'bell' }] }] },
  [`${FX}lock`]: { name: 'Lock', acts: [{ id: 'force', name: 'Force it open', cost: { ap: 1 }, interact: true, harmful: false, if: "o('locked')", do: [{ op: 'check', who: 'self', ab: 'STR', about: 'force lock', pass: [{ op: 'object', how: 'set', x: { locked: 0 } }] }] }] },
  [`${FX}trap`]: { name: 'Trap', tags: ['trap'], acts: [{ id: 'disarm', name: 'Disarm it', cost: { ap: 1 }, interact: true, harmful: false, do: [{ op: 'check', who: 'self', ab: 'INT', about: 'mechanical trap', pass: [{ op: 'object', how: 'remove' }] }] }] },
};
/** Close quarters for a battle with a theme: the second party begins 9" from the first, and the Groups stand between and beside them. */
function close(a: Setup, plain: (q: number) => boolean, far: (p: number, q: number) => number): void {
  const m = a.s.map, w = m.w, h = m.type.length / w, A = m.zones.A, open = Array.from({ length: m.type.length }, (_, q) => q).filter((q) => !m.type[q] && !m.elev[q]);
  const room = (q: number, r: number): number => open.filter((x) => far(x, q) <= r).length;
  // The middle of the fight: as open as can be, and as near to the first zone as the map allows.
  const mid = open.filter((q) => q % w > 7 && q % w < w - 7 && q > 7 * w && q < (h - 7) * w).sort((x, y) => room(y, 5) - room(x, 5) || Math.min(...A.map((z) => far(z, x))) - Math.min(...A.map((z) => far(z, y))) || x - y)[0];
  if (mid === undefined) return;
  const box = (dx: number, dy: number, r: number): number[] => open.filter((q) => far(q, mid + dx + dy * w) <= r);
  m.zones = { ...m.zones, A: box(-5, 0, 2), B: box(5, 0, 2) };
  for (const [g, l] of [['g1', box(0, -4, 1)], ['g2', box(0, 4, 1)], ['g3', box(0, 0, 1)], ['g4', box(0, 7, 1)]] as const) if (l.length) m.marks[g] = [...l];
  if (stage!.bridge) for (const q of open) if (far(q, mid) < 9 && plain(q)) m.tags[q] |= TAG.bridge;
}
/** Furnishes the ground before the deployment zones: two squares apart, so that every piece can be walked around. */
function furnish(a: Setup): ObjDef[] {
  const s = a.s, m = s.map = { ...a.s.map, type: a.s.map.type.slice(), tags: a.s.map.tags.slice(), elev: a.s.map.elev.slice(), feat: a.s.map.feat.slice(), features: [...a.s.map.features], marks: { ...a.s.map.marks } }, w = m.w, out: ObjDef[] = [], taken: number[] = [];
  const far = (p: number, q: number): number => Math.max(Math.abs((p % w) - (q % w)), Math.abs(Math.floor(p / w) - Math.floor(q / w)));
  const plain = (q: number): boolean => !m.type[q] && !m.tags[q] && !m.elev[q];
  const zones = (): number[][] => Object.values(m.zones), marks = (): number[] => Object.values(m.marks).flat();
  if (stage) close(a, plain, far);
  // Whoever falls into the Chasm is dealt with by its own rule (13052).
  m.features = m.features.map((x) => (x.sem?.includes('chasm') ? { ...x, fall: CHASM } : x));
  for (const side of m.zones.A ? ['A', 'B'] : Object.keys(m.zones).slice(0, 1)) {
    const zone = m.zones[side] ?? [];
    if (!zone.length) continue;
    const near = shuffled(Array.from({ length: m.type.length }, (_, q) => q).filter((q) => plain(q) && !zones().some((z) => z.includes(q)) && zone.some((z) => far(z, q) <= 6)), s.opts.seed * 31 + side.charCodeAt(0));
    const spot = (n = 1): number[] | null => {
      for (const q of near) {
        if ((q % w) + n > w || q + (n - 1) * w >= m.type.length) continue;
        const l = Array.from({ length: n * n }, (_, i) => q + (i % n) + Math.floor(i / n) * w);
        if (l.every((x) => plain(x) && !taken.some((t) => far(t, x) < 2) && !marks().some((t) => far(t, x) < 2))) { taken.push(...l); return [...l]; }
      }
      return null;
    };
    const put = (d: Omit<ObjDef, 'at'>): void => { const q = spot(); if (q) out.push({ at: q[0], ...d, key: `${d.key ?? d.kind}${side}` }); };
    // A ledge to climb and to be pushed from, a wall to break, a thicket to burn, and a closed door that is terrain.
    // Each is a piece with a name, or no rule could choose it.
    const piece = (name: string, l: number[] | null, type: 0 | 1 | 2 | 3, tags: number, h = 0): void => {
      if (!l) return;
      m.features.push({ id: `arena-${side}-${m.features.length}`, name, type, tags, cells: l, ...(h ? { h } : {}) });
      for (const q of l) { m.type[q] = type; m.tags[q] |= tags; if (type < 2) m.elev[q] = h; m.feat[q] = m.features.length - 1; }
    };
    piece('Ledge', spot(3), 0, TAG.climbable, 2);
    for (let n = stage?.start?.includes('sink') ? 3 : 1; n > 0; n--) piece('Cracked Wall', spot(), 2, TAG.breakable);
    piece('Thicket', spot(), 1, TAG.flammable);
    piece('Closed Door', spot(), 3, TAG.door);
    // A bridge and a gate to hold.
    const bridge = spot(2); if (bridge) for (const q of bridge) m.tags[q] |= TAG.bridge;
    const gate = spot(); if (gate) m.marks[`gate${side}`] = gate;
    put({ kind: 'chest', name: 'Treasure Chest', rolls: { mode: 'adv' } });
    if (stage?.start?.includes('sink')) for (const n of [2, 3, 4]) put({ kind: 'chest', key: `chest${n}`, name: 'Treasure Chest', rolls: { mode: 'adv' } });
    put({ kind: 'chest', key: 'strongbox', name: 'Locked Strongbox', x: { locked: 1 }, tags: ['lock'], rule: `${FX}lock` });
    put({ kind: 'door', name: 'Locked Door', x: { locked: 1 }, tags: ['lock'], terrain: { type: 3 }, rule: `${FX}lock` });
    put({ kind: 'lever', name: 'Lever', rule: `${FX}lever` });
    put({ kind: 'slab', name: 'Inscribed Slab', rule: `${FX}slab` });
    put({ kind: 'bell', name: 'Bell', rule: `${FX}bell` });
    put({ kind: 'campfire', name: 'Campfire', x: { fire: 1, lit: 1 } });
    put({ kind: 'jar', name: 'Empty Jar', x: { vessel: 1 } });
    put({ kind: 'crate', name: 'Loose Crate', x: { flammable: 1 } });
    put({ kind: 'trap', name: 'Trap', rule: `${FX}trap`, secret: 'trap', known: [] });
    put({ kind: 'effigy', name: 'Effigy', hp: 40 });
  }
  return out;
}
const CHASM = 'fx.scn-undermarches-1.chasm#act.fall.do';
/** Where a Group stands: at its own mark, at another that the map has for Monsters, or on open ground far from both parties. */
function post(a: Setup, i: number): string | number {
  if (a.has(`g${i + 1}`)) return `g${i + 1}`;
  const m = a.s.map, w = m.w, own = [1, 2, 3, 4].map((n) => `g${n}`), miss = own.slice(0, i).filter((k) => !a.has(k)).length, more = Object.keys(m.marks).filter((k) => /^g[a-z]*\d+$/.test(k) && !own.includes(k)).sort();
  if (more[miss]) return more[miss];
  const far = (p: number, q: number): number => Math.max(Math.abs((p % w) - (q % w)), Math.abs(Math.floor(p / w) - Math.floor(q / w))), off = [...Object.entries(m.zones).filter(([k]) => /^[ABs]$/.test(k)).flatMap(([, l]) => l), ...Object.entries(m.marks).filter(([k]) => /^g/.test(k)).flatMap(([, l]) => l)];
  let best = 0, top = -1;
  for (let q = 0; q < m.type.length; q++) if (!m.type[q] && !m.tags[q]) { const d = Math.min(12, ...off.map((x) => far(q, x))); if (d > top) { top = d; best = q; } }
  return best;
}
const arena = (id: string, own?: ScenarioDef['deploy']): ScenarioDef => ({
  id, rounds: 5, deploy: own?.by === 'same' ? { zones: own.zones, by: 'same', word: own.word, ...(own.gap ? { gap: own.gap } : {}) } : { zones: ['A', 'B'], word: 'edge' }, exits: () => null, finalGroups: 0, rules: [`${FX}start`], objects: furnish,
  groups: (a) => foes.map((l, i) => { const at = post(a, i); return { name: `Group ${i + 1}`, awake: i !== 3, units: l.map((m) => ({ m, at })) }; }),
  judge: { out: 'half', done: (j) => j.s.units.every((u) => u.kind !== 'monster' || u.side !== 2 || u.at !== 'in' || u.hp <= 0), tie: () => 0 },
});
export async function loadArena(): Promise<{ db: Db; problems: string[] }> {
  const db = await loadDb(), b = { effects: [] as [string, unknown][], customs: [] as [string, unknown][], scenarios: [] as [string, unknown][] };
  for (const f of readdirSync(join(root, 'data/effects')).filter((x) => x.endsWith('.ts')).sort()) (f.endsWith('.custom.ts') ? b.customs : b.effects).push([f, ((await import(join(root, 'data/effects', f))) as { default: unknown }).default]);
  // The Core Scenarios and Secondary Objectives stay out: only the clocks, the Weather, the common rules, and the arena.
  for (const f of readdirSync(join(root, 'src/scenarios')).filter((x) => x.endsWith('.scn.ts') && !/^(scn|sec)-/.test(x)).sort()) b.scenarios.push([f, ((await import(join(root, 'src/scenarios', f))) as { default: unknown }).default]);
  // Of the Core Scenarios only the zones are taken, and what the Chasm does to whoever falls into it.
  const zones = new Map<string, ScenarioDef['deploy']>();
  for (const f of readdirSync(join(root, 'src/scenarios')).filter((x) => /^scn-.*\.scn\.ts$/.test(x)).sort()) {
    const x = ((await import(join(root, 'src/scenarios', f))) as { default: { scenarios: ScenarioDef[]; specs: Record<string, RuleSpec> } }).default;
    for (const d of x.scenarios) zones.set(d.id, d.deploy);
    const chasm = CHASM.split('#')[0];
    if (x.specs[chasm]) b.scenarios.push([f, { ...x, scenarios: [], secondaries: [], weathers: [], specs: { [chasm]: x.specs[chasm] } }]);
  }
  b.scenarios.push(['arena.scn.ts', { batch: 'arena', source: '', scenarios: ALL.map((id) => arena(id, zones.get(id))), secondaries: [], weathers: [], specs: SPECS, ops: {}, fns: {}, numbers: {} }]);
  return { db, problems: E.init(db.raw as never, b) };
}

/* ------------------------------------------------------------------- the decks */

const shuffled = <X>(l: readonly X[], salt: number): X[] => { const pick = picker(salt), o = [...l]; for (let i = o.length - 1; i > 0; i--) { const j = pick(i + 1); [o[i], o[j]] = [o[j], o[i]]; } return o; };
/** The k-th hand of n cards from a deck that is shuffled anew each time it runs out. */
function hand<X>(l: readonly X[], k: number, n: number, salt: number): X[] {
  const out: X[] = [];
  for (let i = k * n; i < k * n + n && l.length; i++) { const x = shuffled(l, salt + Math.floor(i / l.length) * 7919)[i % l.length]; if (!out.includes(x)) out.push(x); }
  return out;
}
export interface Deal { opts: GameOptions; heroes: HeroRecord[][]; foes: string[][]; hires: string[][]; theme: Theme | null }
/** What only works in company: whoever it is about, together with those against whom it speaks. `each` goes round the Heroes, and the rest is dealt as always. */
export interface Theme { lvl?: number; weather?: string; map?: string; foes?: string[]; /** Rules of the arena that join in. */ start?: string[]; /** All of the middle counts as a bridge. */ bridge?: boolean; each: { /** Few HP, so that they fall. */ frail?: boolean; cls?: string; anc?: string; bg?: string; talents?: string[]; powers?: string[]; items?: string[]; picks?: Record<string, string> }[] }
const F = (f: string): string => `tal.${f}`, P = (p: string): string => `pow.${p}`, I = (i: string): string => `itm.${i}`, M = (...l: string[]): string[] => l.map((m) => `mon.${m}`);
const S1 = 'scr.arcane.t1.scroll-of-', S2 = 'scr.arcane.t2.scroll-of-', S3 = 'scr.arcane.t3.scroll-of-', D1 = 'scr.divine.t1.scroll-of-', D2 = 'scr.divine.t2.scroll-of-';
export const THEMES: Record<string, Theme> = {
  beasts: { lvl: 10, start: ['snare'], foes: M('dire-wolf', 'crocodile', 'giant-constrictor', 'crocodile', 'dire-bear'), each: [
    { cls: 'cls.druid', talents: [F('druid.wild-shape'), F('druid.verdant-ward')], powers: [P('druidic.beast-pacification'), P('druidic.storm-shelter')] },
    { cls: 'cls.wizard', talents: [F('wizard.spell-echo'), F('wizard.perfect-formula')], powers: [P('arcane.dominate-beast'), P('arcane.lull')] },
    { cls: 'cls.druid', talents: [F('druid.wild-shape')], powers: [P('druidic.beast-commander'), P('druidic.storm-shelter')] },
  ] },
  constructs: { lvl: 7, foes: M('stone-sentinel', 'iron-golem', 'brass-golem', 'stone-sentinel', 'tomb-guardian'), each: [
    { cls: 'cls.fighter', items: [I('hollow-crowns-sigil')], talents: [F('fighter.iron-discipline')] },
    { cls: 'cls.wizard', items: [I('the-hollow-crowns-writ')], talents: [F('wizard.spell-echo')] },
    { cls: 'cls.cleric', items: [I('hollow-crowns-sigil'), I('spell-guard-heater-shield')], powers: [P('divine.censure'), P('divine.resurrection-light')] },
  ] },
  undead: { lvl: 7, bridge: true, foes: M('undead-crossbowman', 'blackfire-hound', 'white-court-guard', 'demon', 'white-court-sentinel'), each: [
    { cls: 'cls.paladin', items: [I('caels-brand')], talents: [F('paladin.oath-of-protection'), F('paladin.shield-of-faith')], powers: [P('divine.resurrection-light')] },
    { cls: 'cls.fighter', items: [I('saint-caels-burning-seal'), I('mantle-of-the-phoenix')], talents: [F('fighter.killing-pursuit')] },
    { cls: 'cls.cleric', items: [I('caels-brand'), I('sunforged-full-plate')], powers: [P('divine.censure'), P('divine.resurrection-light')] },
  ] },
  packs: { lvl: 5, map: 'scn.ashlands-1', weather: 'wea.ashlands.dust-haze', start: ['scars', 'dusk'], foes: M('orc', 'ratkin-warrior', 'elder-vrymk', 'vrymk', 'vaultfang'), each: [
    { cls: 'cls.berserker', talents: [F('berserker.deathless-rage'), 'gen.conviction'], items: [I('arrow-catcher-round-shield')] },
    { cls: 'cls.rogue', talents: [F('rogue.evasion'), 'gen.firm-stance'], items: [I('whisper')] },
    { cls: 'cls.fighter', talents: [F('fighter.iron-discipline'), F('fighter.killing-pursuit'), 'gen.conviction'], items: [I('bloodletter-sickle'), I('pilgrims-quilted-coat')] },
  ] },
  scrolls: { lvl: 6, start: ['sink'], each: [
    { cls: 'cls.wizard', items: [`${S1}mage-hand`, `${S1}mirror-image`, `${S1}feather-fall`, `${S2}blink`, 'trinket.6', 'trinket.1'] },
    { cls: 'cls.cleric', items: [`${D1}create-water`, `${D2}find-hazards`, 'trinket.1', 'trinket.5'], powers: [P('divine.censure')] },
    { cls: 'cls.trickster', items: [`${S2}spellbreak`, `${S2}misty-step`, `${S3}dominate-monster`, `${S1}mirror-image`, 'pot.t1.alchemists-tinder'], powers: [P('arcane.feather-fall'), P('arcane.mage-hand')] },
  ] },
  minds: { lvl: 9, foes: M('lich', 'the-voice-beneath-the-bells', 'thought-eater', 'imp', 'spectre'), each: [
    { cls: 'cls.psion', talents: [F('psion.mental-shield')], powers: [P('psychic.counterthrust')], items: [I('spell-guard-heater-shield')] },
    { cls: 'cls.sorcerer', powers: [P('sorcery.null-blink'), P('sorcery.final-reprisal')], items: [I('thought-eater-scourge')] },
    { cls: 'cls.wizard', talents: [F('wizard.perfect-formula')], items: [I('lantern-of-ultimate-nullification')], powers: [P('arcane.lull'), P('arcane.sleep'), P('arcane.mind-shatter'), P('arcane.mage-hand')] },
  ] },
  vane: { lvl: 9, start: ['sink'], each: [
    { cls: 'cls.wizard', talents: [F('wizard.perfect-formula'), F('wizard.spell-echo')], items: [I('vanes-annotated-grimoire')] },
    { cls: 'cls.wizard', talents: [F('wizard.spell-echo')], items: [I('vanes-blood-written-tome')], powers: [P('arcane.feather-fall')] },
    { cls: 'cls.trickster', items: [I('vanes-iron-cage')], powers: [P('arcane.feather-fall'), P('arcane.mage-hand')] },
  ] },
  gear: { lvl: 3, start: ['sink'], each: [
    { cls: 'cls.rogue', anc: 'anc.gnome', bg: 'bg.scholar', items: ['gear.lockpicks', 'gear.climbing-kit', 'gear.grappling-hook', 'gear.rope', 'trinket.5'], talents: ['gen.tutelage'] },
    { cls: 'cls.rogue', anc: 'anc.deep-elf', bg: 'bg.alchemist', items: ['gear.crowbar', 'gear.hammer', 'gear.spikes-iron', 'gear.rope', 'trinket.6'], talents: ['gen.beast-keeper'], picks: { 'anc.deep-elf.deep-elf-magic': 'pow.arcane.arcane-bolt' } },
    { cls: 'cls.ranger', anc: 'anc.gnome', bg: 'bg.scholar', items: ['gear.magnifying-glass', 'gear.climbing-kit', 'trinket.1', 'trinket.5', 'pot.t1.alchemists-tinder'], talents: ['gen.tutelage', 'gen.firm-stance'] },
  ] },
  frost: { lvl: 6, map: 'scn.pale-city-1', foes: M('ice-wraith', 'gelid-fiend', 'the-frost-bailiff-magistrate', 'tundra-wolf', 'frost-ghoul'), each: [
    { cls: 'cls.fighter', items: ['arm.fur-coat', 'gear.arctic-gear'], talents: ['gen.firm-stance'] },
    { cls: 'cls.assassin', items: [I('pilgrims-quilted-coat'), I('vampiric-stiletto')] },
    { cls: 'cls.ranger', items: ['arm.fur-coat', 'gear.arctic-gear', I('arrow-catcher-round-shield')], talents: ['gen.beast-keeper'] },
  ] },
  verdant: { lvl: 9, start: ['dusk', 'wane'], foes: M('maelthorn-the-verdant', 'the-voice-beneath-the-bells', 'orc'), each: [
    { cls: 'cls.druid', talents: [F('druid.wild-shape'), F('druid.verdant-ward')] },
    { cls: 'cls.rogue', talents: [F('rogue.evasion')], items: [I('whisper'), I('vampiric-stiletto')] },
    { cls: 'cls.sorcerer', powers: [P('sorcery.final-reprisal'), P('sorcery.null-blink')] },
  ] },
  // Whoever falls, and whoever brings them back.
  stand: { lvl: 9, start: ['embers', 'scars'], each: [
    { frail: true, cls: 'cls.berserker', talents: [F('berserker.deathless-rage'), F('fighter.killing-pursuit')], items: [I('bloodletter-sickle')] },
    { frail: true, cls: 'cls.sorcerer', powers: [P('sorcery.final-reprisal'), P('sorcery.null-blink')] },
    { cls: 'cls.cleric', powers: [P('divine.resurrection-light'), P('divine.censure')], items: ['trinket.1'] },
  ] },
};
/** Who stands beside a Monster: their own kind, or one of the same family, two times in three. */
const KIN = ['orc', 'goblin', 'bandit', 'ratkin', 'white-court', 'lizardfolk', 'vrymk', 'vaultfang', 'forsaken', 'troglodyte', 'spider', 'undead', 'construct', 'fiend', 'beast'];
/** A theme made to order: Heroes who have these entries, against the Monsters among them. The rest of a battle is dealt as always. */
export function wanted(db: Db, ids: string[], seed: number): Theme {
  const classes = db.classes.all.map((c) => c.id), by = new Map<string, string[]>(), pick = picker(seed * 97), foes = shuffled([...new Set(ids.filter((x) => x.startsWith('mon.')).map((x) => x.split('.').slice(0, 2).join('.')))], seed).slice(0, 3);
  const put = (c: string, id: string): void => { by.set(c, [...(by.get(c) ?? []), id]); };
  for (const id of ids) {
    const [kind, of] = id.split('.');
    if (kind === 'pow') { const l = classes.filter((c) => db.classes.get(c).powers?.trad === of); if (l.length) put(l[pick(l.length)], id); } else if (kind === 'tal') { const f = id.split('.').slice(0, 3).join('.'); put(`cls.${of}`, f); } else if (/^(itm|gear|pot|psn|scr|trinket|shd|arm)$/.test(kind)) put('', id);
  }
  const heaps = [...by].sort((a, b) => (a[0] < b[0] ? -1 : 1)), each = [0, 1, 2].map((j): Theme['each'][number] => {
    if (!heaps.length) return {};
    const [c, l] = heaps[(seed + j) % heaps.length], some = shuffled(l, seed * 5 + j).slice(0, 5), out: Theme['each'][number] = c ? { cls: c } : {};
    for (const x of some) (x.startsWith('pow.') ? (out.powers ??= []) : x.startsWith('tal.') ? (out.talents ??= []) : (out.items ??= [])).push(x);
    return out;
  });
  return { lvl: 10, ...(foes.length ? { foes } : {}), start: seed % 2 ? ['scars'] : [], each };
}
export function deal(db: Db, seed: number, only = arg('theme'), want = arg('want')): Deal {
  const pick: Pick = picker(seed * 7), k = seed - 1, size = 3, classes = db.classes.all.map((c) => c.id);
  // One battle in two has a theme.
  const names = Object.keys(THEMES), theme: Theme | null = want ? wanted(db, want.split(','), seed) : only ? THEMES[only] : k % 2 ? THEMES[names[(k >> 1) % names.length]] : null, lvl = theme?.lvl ?? 1 + (k * 3) % 10, mode = !theme && k % 3 === 2 ? 'pve' as const : 'pvpve' as const;
  const heroes = Array.from({ length: mode === 'pve' ? 1 : 2 }, (_, side) => Array.from({ length: size }, (_, i): HeroRecord => {
    const at = k * 6 + side * size + i, own1 = theme?.each[i % theme.each.length], cls = own1?.cls ?? classes[at % classes.length], turn = Math.floor(at / classes.length);
    let h = randomHero(db, pick, { id: `h${side}${i}`, name: `${side ? 'Rival' : 'Hero'} ${i + 1}`, roll: (['anc', 'bg', 'pkg'] as const).filter((x) => x === 'pkg' || !own1?.[x]), set: { cls, ...(own1?.anc ? { anc: own1.anc } : {}), ...(own1?.bg ? { bg: own1.bg } : {}) } }).hero;
    while (h.lvl < lvl) h = gainLevel(db, h, randomGain(db, h, pick));
    // High scores, so that every item can be equipped and every scroll read.
    h.ab = h.ab.map((x) => Math.max(x, 9)) as HeroRecord['ab']; h.hpMax = own1?.frail ? 9 : h.hpMax + 10;
    const own = hand(db.talents.all.filter((t) => t.cls === cls).map((t) => t.id), turn, 5, 11), general = hand(db.talents.all.filter((t) => !t.cls).map((t) => t.id), at, 3, 13);
    for (const t of [...(own1?.talents ?? []), ...own, ...general]) if (!h.talents.includes(t)) { h.talents.push(t); const p = talentPicks(db, t)?.options.filter((x) => !x.no); if (p?.length) (h.picks ??= {})[t] = p[pick(p.length)].id; }
    const trad = db.classes.get(cls).powers?.trad;
    if (trad) for (const p of hand(db.powers.all.filter((x) => x.trad === trad && x.tier > 0).map((x) => x.id), turn * 7 + classes.filter((c, n) => n < at % classes.length && db.classes.get(c).powers?.trad === trad).length, 6, 17)) if (!h.powers.includes(p)) h.powers.push(p);
    for (const p of own1?.powers ?? []) if (!h.powers.includes(p)) h.powers.push(p);
    if (own1?.picks) h.picks = { ...h.picks, ...own1.picks };
    const bag = (l: string[], q = 1): ItemInst[] => l.map((e) => ({ e, q }));
    const special = hand(db.specialItems.all.map((x) => x.id), at, 4, 19), rest = [...hand(db.potions.all.map((x) => x.id), at, 3, 23), ...hand(db.poisons.all.map((x) => x.id), at, 3, 29), ...hand(db.scrolls.all.map((x) => x.id), at, 3, 31), ...hand(db.gear.all.map((x) => x.id), at, 1, 37)];
    const mine = bag(special), arms: ItemInst[] = [...bag(hand(db.weapons.all.map((x) => x.id), at, 1, 41)), ...(at % 2 ? bag(hand(db.shields.all.map((x) => x.id), at, 1, 43)) : [])];
    // A material or a quality on what is not special, and one trinket each. A quality that asks for metal finds it.
    const fine = (of: 'weapon' | 'armour'): string[] => hand(db.qualities.all.filter((x) => x.of === of && !x.plus).map((x) => x.id), at, 1, 53), wq = fine('weapon'), aq = fine('armour');
    for (const a of arms) a.qual = a.e.startsWith('wpn.') ? wq : aq;
    if (at % 3 === 0 && !own1) { const l = db.armours.all.filter((x) => x.metal).map((x) => x.id); mine.unshift({ e: hand(l, at, 1, 59)[0], q: 1, qual: aq }); }
    rest.push(...hand(db.trinkets.all.map((x) => x.id), at, 1, 61));
    // What the theme brings is worn and held before anything else.
    if (own1?.items) { const w = own1.items.filter((x) => /^(itm|arm)\./.test(x)); if (w.length) { mine.splice(0, mine.length, ...bag(w)); arms.length = 0; } rest.push(...own1.items.filter((x) => !w.includes(x))); }
    // The starting kit stays at home, so that the special items are the ones that are worn.
    const items = [...mine, ...arms, ...bag(rest)];
    // No metal on whoever a theme gives an Arcane or Druidic Power, except what the theme itself brings.
    if (own1 && (own1.picks || trad === 'arcane' || trad === 'druidic')) for (const x of [...items]) if (!own1.items?.includes(x.e) && stopsCasting(db, 'arcane', x)) items.splice(items.indexOf(x), 1);
    // What is held and is no weapon is never chosen for the hands, so it is put there: always in a theme, and otherwise one time in two.
    if (own1) for (const a of arms) if (a.e.startsWith('shd.') && items.includes(a)) items.splice(items.indexOf(a), 1);
    const held = items.flatMap((x, i) => { const y = db.specialItems.find(x.e); return y?.slot === 'hands' ? [{ i, two: y.hands === 2, curio: !y.weapon && !y.shield, off: !y.weapon }] : []; }), c = held.find((x) => x.curio), hs: Hands = {};
    if (own1 ? held.length : c && at % 2) { const l = own1 ? held : [c!]; if (l[0].two) hs.both = l[0].i; else for (const x of l) { const at1 = x.off ? 'off' : 'main', at2 = x.off ? 'main' : 'off'; if (hs[at1] === undefined) hs[at1] = x.i; else hs[at2] ??= x.i; } }
    const full = { ...h, items: items.map(({ slot: _, ...x }) => x) };
    return Object.keys(hs).length && !handsNo(db, full, hs) ? dress(db, full, {}, hs) : dress(db, full);
  }));
  const all = db.monsters.all.map((m) => m.id), lv = (m: string): number => Number(db.monsters.get(m).lvl) || 10, tags = (m: string): string[] => { const x = db.monsters.get(m); return KIN.filter((t) => x.tags.includes(t) || m.includes(t)); };
  const kin = (m: string): string => { const t = tags(m)[0], same = t ? all.filter((x) => x !== m && tags(x).includes(t) && Math.abs(lv(x) - lv(m)) < 4) : []; return same.length && pick(3) ? same[pick(same.length)] : m; };
  const l = [...(theme?.foes ?? []), ...hand(all, k, 4, 47)].slice(0, theme?.foes ? 5 : 4), groups = l.map((m, i) => (i === 3 || lv(m) > 8 ? [m] : [m, theme?.foes ? m : kin(m)]));
  // One Hireling or companion for each Hero of the first party (11.2.5).
  const hires = heroes.map((h, side) => hand(hireList(db).map((x) => x.id), k * 2 + side, hirelingLimit(db, h.length).max, 67));
  return { opts: { seed, mode, profile: 'core', scenario: theme ? theme.map ?? MAPS[k % MAPS.length] : ALL[((k >> 1) + Math.floor((k >> 1) / ALL.length)) % ALL.length], size, variants: [], ...(theme?.weather ? { weather: theme.weather } : {}) } as unknown as GameOptions, heroes, foes: groups, hires, theme };
}
export function start(d: Deal): State {
  foes = d.foes; stage = d.theme;
  // As the campaign hands them over: one Hireling for each Hero, and the rule that tells the battle who commands whom.
  const id = (side: number, i: number): string => `x${side}${i}`, crew = d.heroes.flatMap((l, side) => l.map((h, i) => ({ side, ent: 'rule.11-2-5', hero: h.id, n: 9, v: d.hires[side][i] ? [id(side, i)] : [] })));
  return E.newGame(d.opts, { carried: { crew }, parties: d.heroes.map((heroes, side) => ({ side: side as 0 | 1, name: side ? 'Rivals' : 'Party', heroes, leader: 0, hirelings: d.hires[side].map((entry, i) => ({ id: id(side, i), entry, name: `${side ? 'Rival ' : ''}${entry.split('.')[1]} ${i + 1}` })), start: [{ k: 'global', r: 'rule.11-2-5.active-hirelings-and-summon-limits' }, ...(side ? [] : (d.theme?.start ?? []).map((r) => ({ k: 'global', r: `${FX}${r}` })))] })) } as never).state;
}

/* ------------------------------------------------------------------ what fired */

/** Paths that spoke since it was emptied: programs that ran, modifiers that counted, Reactions that were used, and Powers and scrolls that were cast. */
export const spoke = new Set<string>();
/** Only what happens in the battle counts, and not what a player or a preview thinks about in between. */
let live = false;
export const step: typeof E.engine.step = (s, x) => { live = true; try { return E.engine.step(s, x); } finally { live = false; } };
const say = (p: unknown): void => { if (live && typeof p === 'string') spoke.add(p); };
/** Listens at the compiled content, from outside the engine: a program that runs, a modifier whose conditions all held, and what the engine announces. */
export function listen(): void {
  const prog = OPS.prog, fire = G.prototype.fire, emit = G.prototype.emit;
  // What is added to a Dodge and rolls it again says so only in the log.
  const again = new Map([...E.C.reacts.values()].filter((r) => r.spec.with && r.spec.effect?.k === 'reroll').map((r) => [r.name, r.path]));
  G.prototype.emit = function (...x): never { const v = x[1] as { k?: string; why?: string } | undefined; if (this.live && x[0] === 'note' && v?.k === 'reroll') say(again.get(String(v.why))); return emit.apply(this, x) as never; };
  OPS.prog = (g, f) => { if (g.live) { say(f.v.p); for (const x of (f.v.ps as { p: string }[] | undefined) ?? []) say(x.p); } prog(g, f); };
  // A Reaction that only reduces, rerolls, or cancels has no program. A Power or scroll with an empty one works through its Reaction, and only if the cast succeeds.
  G.prototype.fire = function (h, c): void {
    if (this.live) { if (h === 'reactionUsed' && !/^(pow|scr)\./.test(String(c.e?.r))) say(c.e?.r); else if (h === 'castDone' && c.e?.ok) say(c.e.kind); else if (h === 'abilityUsed' && c.e?.what !== 'step') say(c.e?.kind); }
    fire.call(this, h, c);
  };
  const seen = new Set<object>();
  const mod = (m: { path: string; if?: (c: never) => unknown; type?: string }): void => {
    if (seen.has(m)) return;
    seen.add(m);
    if (m.if) { const f = m.if; m.if = (c) => { const x = f(c); if (x) say(m.path); return x; }; } else { const t = m.type; Object.defineProperty(m, 'type', { get: () => { say(m.path); return t; }, enumerable: true, configurable: true }); }
  };
  // What an Aura says is a rule of its own, beside those that `rules` holds.
  const rule = (r: { mods: object; aura: { rule: unknown }[] }): void => { for (const l of Object.values(r.mods)) for (const m of l ?? []) mod(m as never); for (const a of r.aura) rule(a.rule as never); };
  for (const r of E.C.rules.values()) rule(r as never);
}
const entry = (path: string): string => path.split('#')[0];

/** The second temperament: it does what has been done least in this battle, and looks for its chance to use a Reaction. It never plays well. */
export function curious(theme: Theme | null = null): Bot {
  // What the theme is about comes first, three times over.
  const want = theme ? theme.each.flatMap((x) => [...(x.talents ?? []), ...(x.powers ?? []), ...(x.items ?? []), ...Object.keys(x.picks ?? {})]) : [];
  const n = new Map<string, number>(), at = (k: string): number => (n.get(k) ?? 0) - (want.some((w) => k.includes(w)) ? 3 : 0), did = (k: string): void => { n.set(k, (n.get(k) ?? 0) + 1); };
  const least = <X>(l: readonly X[], key: (x: X) => string, pick: Pick): X => { const m = Math.min(...l.map((x) => at(key(x)))), few = l.filter((x) => at(key(x)) === m); return few[pick(few.length)]; };
  /** What the tools in the bag are for. */
  const goals = (s: State, u: number): number[] => {
    const has = (e: string): boolean => s.units[u].items.some((x) => x.e === e && x.q > 0), of = (tag: number): number[] => Array.from(s.map.tags).flatMap((x, q) => (x & tag && s.map.type[q] ? [q] : []));
    return [...(has('gear.lockpicks') ? [...s.objs.filter((x) => x.sq >= 0 && x.x?.locked).map((x) => x.sq), ...of(TAG.door)] : []), ...(has('gear.hammer') ? of(TAG.breakable) : []), ...(has('pot.t1.alchemists-tinder') ? of(TAG.flammable) : [])];
  };
  /** A way to somewhere: beside an enemy or a thing if it can be, and now and then up or down. */
  const walk = (s: State, u: number, b: { id: string }, pick: Pick): ActionDecl | null => {
    const l = [...targets(s, u, b.id, [], []).squares], w = s.map.w, me = s.units[u], far = (p: number, q: number): number => Math.max(Math.abs((p % w) - (q % w)), Math.abs(Math.floor(p / w) - Math.floor(q / w)));
    if (!l.length) return null;
    const locked = goals(s, u);
    const foe = s.units.filter((x) => x.at === 'in' && x.side !== me.side && x.hp > 0 && x.sq >= 0).map((x) => x.sq), thing = s.objs.filter((x) => x.sq >= 0).map((x) => x.sq), up = pick(me.items.some((x) => x.e === 'gear.climbing-kit') ? 2 : 4) === 0, to = locked.length && pick(2) ? locked : pick(3) ? foe : thing;
    // One time in three it breaks away from whoever it stands beside. In a Wild Shape it charges in a straight line.
    const away = foe.some((q) => far(me.sq, q) <= 1) && pick(3) === 0, line = (q: number): boolean => { const x = Math.abs((q % w) - (me.sq % w)), y = Math.abs(Math.floor(q / w) - Math.floor(me.sq / w)); return (!x || !y || x === y) && x + y >= 4; };
    let best = l[0], most = -1e9;
    for (let i = 0; i < (me.form ? 80 : 24); i++) { const q = l[pick(l.length)], v = (up && s.map.elev[q] !== s.map.elev[me.sq] ? 50 : 0) + (me.form && foe.some((x) => far(q, x) <= 1) && line(q) ? 20 : 0) + (away ? 1 : -1) * Math.min(40, ...(away ? foe : to).map((x) => Math.max(1, far(q, x)))); if (v > most) { most = v; best = q; } }
    return declare(s, u, b.id, [{ sq: [best] }], []);
  };
  /** Any legal use. A second place that is only for some targets may stay empty. */
  const use = (s: State, u: number, b: ActionButton, pick: Pick): ActionDecl | null => {
    if (needs(s, u, b.id, [])[0]?.k === 'path' && pick(4)) return walk(s, u, b, pick);
    const x = useOf(s, u, b, pick);
    if (x || needs(s, u, b.id, [])[0]?.k !== 'object') return x;
    const o = targets(s, u, b.id, [], []).objects;
    return o.length ? declare(s, u, b.id, [{ o: [o[pick(o.length)]] }], []) : null;
  };
  return (s, q, pick) => {
    if (q.domain === 'act') {
      // It keeps some AP for a Reaction now and then.
      if (theme && s.units[q.u].ap <= 2 && pick(4) === 0 && check(s, { n: q.n, act: { k: 'end' } }) === null) return { n: q.n, act: { k: 'end' } };
      const u = s.units[q.u], name = (b: { id: string; ent?: string }): string => (b.id.startsWith('item:') ? u.items[Number(b.id.split(':')[1])]?.e ?? b.id : b.id.startsWith('attack:') ? `attack ${u.items[u.weapons[Number(b.id.split(':')[1])]?.i ?? -1]?.e ?? ''}` : b.id.replace(/:\d+(\+\d+)?$/, ''));
      // One time in three it walks or strikes, or it would never be near anybody.
      const all = actions(s, q.u).filter((b) => !b.no && !/^(end|gear|drop|wait)$/.test(b.id) && !/wild-shape#act\.end/.test(b.id)), plain = all.filter((b) => /^(move|attack|nat|shift)/.test(b.id)), l = plain.length && pick(3) === 0 ? plain : all, steps = all.filter((b) => b.id === 'move');
      // Whoever has a tool goes where it is wanted.
      if (theme && steps.length && pick(2) && u.sq >= 0) { const g = goals(s, q.u), w = s.map.w; if (g.length && !g.some((x) => Math.abs((x % w) - (u.sq % w)) < 2 && Math.abs(Math.floor(x / w) - Math.floor(u.sq / w)) < 2)) { const act = use(s, q.u, steps[0], pick); if (act && check(s, { n: q.n, act }) === null) return { n: q.n, act }; } }
      for (let i = 0; i < 10 && l.length; i++) {
        const b = least(l, name, pick);
        l.splice(l.indexOf(b), 1);
        for (let j = 0; j < 2; j++) { const act = use(s, q.u, b, pick); if (act && check(s, { n: q.n, act }) === null) { did(name(b)); return { n: q.n, act }; } }
      }
      const end: Decision = { n: q.n, act: { k: 'end' } };
      return check(s, end) === null ? end : BOTS.random(s, q, pick);
    }
    const free = q.options.filter((o) => !o.no && o.id !== 'no');
    if (q.domain || !free.length || !q.options.some((o) => o.id === 'no')) return BOTS.random(s, q, pick);
    const key = (o: { id: string; label: string }): string => (o.id === 'yes' ? q.title : o.id.includes('|') ? `${o.id.split('|')[1]}${o.id.split('+')[1] ?? ''}` : o.id), o = least(free, key, pick);
    if (at(key(o)) && pick(2)) return { n: q.n, pick: ['no'] };
    did(key(o));
    return (q.min ?? 1) > 1 ? BOTS.random(s, q, pick) : { n: q.n, pick: [o.id] };
  };
}

/** `ms` is the time of the processor, whatever else the computer does. */
export interface Out { /** 2: heard by the listener that leaves out what a player only thinks about. */ v?: 2; seed: number; ok: boolean; scenario: string; mode: string; lvl: number; steps: number; rounds: number; ms: number; end?: string; bad?: string[]; print?: string; fired: string[]; foes: string[][] }
export function battle(db: Db, seed: number, replay: boolean, cold = Number(arg('freeze', '10')) > 0 && seed % Number(arg('freeze', '10')) === 0): Out {
  const t0 = process.cpuUsage(), d = deal(db, seed), pick = picker(seed * 2654435761), log: Decision[] = [], bots = [d.theme || seed % 4 ? curious(d.theme) : BOTS.random, BOTS.scripted];
  const out: Out = { v: 2, seed, ok: false, scenario: d.opts.scenario, mode: d.opts.mode, lvl: d.heroes[0][0].lvl, steps: 0, rounds: 0, ms: 0, fired: [], foes: d.foes };
  spoke.clear();
  let s: State | null = null;
  const end = (bad?: string[]): Out => { if (bad) out.bad = bad.slice(0, 5); else out.ok = true; out.steps = log.length; out.rounds = s?.round ?? 0; { const c = process.cpuUsage(t0); out.ms = Math.round((c.user + c.system) / 1000); } out.fired = [...new Set([...spoke].map(entry))]; return out; };
  try {
    s = start(d);
    while (!s.over) {
      if (!s.ask) return end([`Nothing is asked, and the battle is not over: ${s.stack.map((f) => `${f.op}:${f.step}`).join(' ')}`]);
      const old = s, print = cold ? fingerprint(freeze(s)) : '';
      if (log.length >= 6000) return end([`Not over after ${log.length} answers, in Round ${s.round}`]);
      // One activation in two is played well, but the first party of a theme, and every Druid there, only tries things. The other tries what has been tried least, or in one battle of four anything.
      const x = bots[d.theme && (s.ask.side === 0 || s.units[s.ask.u]?.cls === 'cls.druid') ? 0 : (s.round + Math.max(0, s.ask.u)) % 2](s, s.ask, pick), title = s.ask.title;
      const who = s.ask.u, r = step(s, x);
      s = r.state;
      log.push(x);
      if (cold && fingerprint(old) !== print) return end([`Answer ${log.length} changed the map of an older state: ${JSON.stringify(x).slice(0, 200)}`]);
      // A path that was offered is long enough, unless something happens on the way.
      const at = 'act' in x && x.act?.k === 'move' ? r.events.findIndex((e) => e.t === 'move.end' && e.u === who) : -1;
      if (at >= 0 && /^There is not enough movement/.test(String(r.events[at].why)) && r.events.slice(0, at).every((e) => /^(action|ap|move\.start|step)$/.test(e.t))) return end([`An offered path falls short after answer ${log.length}: ${JSON.stringify(x).slice(0, 200)}`]);
      const no = log.length % 10 ? invariants(s) : [...soundness(s), ...stale(s)];
      if (no.length) return end([`After answer ${log.length}, "${title}": ${JSON.stringify(x).slice(0, 200)}`, ...no]);
    }
    out.print = fingerprint(s); out.end = s.over.why;
    if (replay) {
      let y = start(deal(db, seed));
      for (const x of log) y = E.engine.step(y, JSON.parse(JSON.stringify(x))).state;
      if (fingerprint(y) !== out.print) return end(['The replay ended differently']);
      if (fingerprint(cloneState(y)) !== out.print) return end(['A copy of the last state differs']);
    }
    return end();
  } catch (e) { return end([String((e as Error).message), ...String((e as Error).stack).split('\n').slice(1, 7).map((x) => x.trim().replace(/file:\/\/.*\/game\//, ''))]); }
}

/** The rules of everyone as the engine remembers them, beside the same made afresh. A difference means that something changed a combatant and did not say so. */
function stale(s: State): string[] {
  const t = cloneState(s), of = (x: State): string[] => x.units.map((u) => entries(x, u.id).map((e) => e.r.path).sort().join(' '));
  touch(t);
  const a = of(s), b = of(t);
  return a.flatMap((x, i) => (x === b[i] ? [] : [`${s.units[i].name}: remembered and true rules differ: ${[...x.split(' ').filter((y) => !b[i].split(' ').includes(y)), '|', ...b[i].split(' ').filter((y) => !x.split(' ').includes(y))].join(' ')}`]));
}

/* --------------------------------------------------------------------- report */

const read = (f: string): Out[] => (existsSync(f) ? readFileSync(f, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l) as Out) : []);
/** The entries of chapters 6 to 9 that have something to fire, by id. */
export function expected(): string[] {
  const l = JSON.parse(readFileSync(join(root, 'data/ledger/entries.json'), 'utf8')) as { id: string; gate: string }[], C = E.C, has = new Set<string>();
  for (const r of C.rules.values()) if (r.on.length || r.acts.length || r.reacts.length || r.aura.length || Object.keys(r.mods).length) has.add(entry(r.path));
  for (const p of C.powers.keys()) has.add(entry(p));
  for (const p of C.uses.keys()) has.add(entry(p));
  return l.filter((x) => x.gate === 'G4' && has.has(x.id)).map((x) => x.id);
}
export function report(files: string[]): { games: number; bad: number; expected: number; fired: number; never: string[] } {
  const l = files.flatMap(read), all = expected(), hit = new Set(l.flatMap((x) => x.fired));
  // An ability counts too when a helper rule or a part of it has spoken.
  const near = (id: string): boolean => hit.has(id) || [...hit].some((h) => h.startsWith(`${id}.`));
  const never = all.filter((x) => !near(x));
  return { games: l.length, bad: l.filter((x) => !x.ok).length, expected: all.length, fired: all.length - never.length, never };
}

if (process.argv[1] === import.meta.filename) {
  const name = arg('name', 'arena'), file = join(root, '.cache/sim', `${name}.jsonl`), workers = Number(arg('workers', '3'));
  mkdirSync(join(root, '.cache/sim'), { recursive: true });
  if (process.argv.includes('--report')) {
    await loadArena();
    const r = report([file]), by: Record<string, string[]> = {};
    for (const x of r.never) (by[x.split('.')[0]] ??= []).push(x);
    console.log(JSON.stringify({ ...r, never: r.never.length }));
    for (const [k, l] of Object.entries(by)) console.log(`${k} (${l.length}): ${l.join(' ')}`);
  } else if (process.env.HS_SHARD) {
    const [k, of] = process.env.HS_SHARD.split('/').map(Number), { db, problems } = await loadArena(), done = new Set(read(file).map((r) => r.seed));
    if (k === 0 && problems.length) console.log(`${problems.length} problems, first: ${problems[0]}`);
    listen();
    for (let seed = Number(arg('from', '1')) + k; seed <= Number(arg('to', '100')); seed += of) {
      if (done.has(seed)) continue;
      { const c = process.cpuUsage(); if (c.user + c.system > Number(arg('minutes', '50')) * 60e6) process.exit(3); }
      const r = battle(db, seed, seed % 5 === 0);
      appendFileSync(file, `${JSON.stringify(r)}\n`);
      if (!r.ok) console.log(`Battle ${seed} (${r.mode}, Level ${r.lvl}): ${r.bad!.join(' | ').slice(0, 500)}`);
    }
  } else {
    await Promise.all(Array.from({ length: workers }, (_, i) => new Promise((ok) => fork(import.meta.filename, process.argv.slice(2), { env: { ...process.env, HS_SHARD: `${i}/${workers}` } }).on('exit', ok))));
    const l = read(file), ms = l.map((x) => x.ms).sort((a, b) => a - b);
    console.log(JSON.stringify({ games: l.length, bad: l.filter((x) => !x.ok).length, medianMs: ms[ms.length >> 1], p95Ms: ms[Math.floor(ms.length * 0.95)] }));
  }
}
