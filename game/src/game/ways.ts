// What a player would otherwise look up about this adventure: which edge is the way out, what each Secondary Objective asks and pays, what the Pressure
// Clock does and what holds it back, and what waits on treacherous ground. The words and the numbers are those of the book; it decides nothing.
import type { Db } from '../data/load.ts';
import type { State, Uid } from '../engine/types.ts';
import { SCN } from '../scenarios/index.ts';
import { squareName } from '../ui/log.ts';
import { plainly, type Here } from './terms.ts';

const list = (a: string[], or = 'and'): string => (a.length < 2 ? a[0] ?? '' : a.length === 2 ? `${a[0]} ${or} ${a[1]}` : `${a.slice(0, -1).join(', ')}, ${or} ${a[a.length - 1]}`);
const plain = (t: string): string => t.replace(/\*\*/g, '');

/* ------------------------------------------------------------- the way out */

/** Which squares lead off this map by the scenario's own route, as a side of the map that anybody can find: 'the north edge, at the top of the map (row 1)'. */
export function wayOut(s: State): string {
  const def = SCN.scenarios.get(s.opts.scenario), u = s.units[s.parties[0]?.heroes[0] ?? -1];
  if (!def?.exits || !u) return '';
  // In the Basic Game each party has its own edge, and nobody knows it before the edges are chosen.
  if (def.deploy?.edges) { if (!s.scen.zone) return ''; }
  // Against rivals some give a way out only to whoever carries the prize, so the marked zone stands in for it.
  const q = def.exits(s, u) ?? (s.opts.mode === 'pvpve' ? s.map.zones.x ?? [] : []), { w, h } = s.map;
  // 14777: the way out opens during the battle, and nobody would find it without its place.
  const gate = q.length || s.opts.mode !== 'pve' ? undefined : s.objs.find((o) => o.key === 'gateway');
  if (gate) { const c = (s.map.marks.arch?.length ? s.map.marks.arch : gate.cells?.length ? gate.cells : [gate.sq]).map((x) => squareName(w, x)); return `the ${gate.name} at ${c.length > 1 ? `${c[0]} to ${c[c.length - 1]}` : c[0]}, once it is open`; }
  if (!q.length) return '';
  const sides: [string, (c: number) => boolean, string, number][] = [
    ['north', (c) => c < w, `at the top of the map (row 1)`, w], ['south', (c) => c >= w * (h - 1), `at the bottom of the map (row ${h})`, w],
    ['west', (c) => c % w === 0, `on the left of the map (column ${squareName(w, 0).replace(/\d+/, '')})`, h], ['east', (c) => c % w === w - 1, `on the right of the map (column ${squareName(w, w - 1).replace(/\d+/, '')})`, h],
  ];
  // The end of a tunnel can be two squares wide (13331). A corner alone belongs to the edge beside it.
  const corners = [0, w - 1, w * (h - 1), w * h - 1];
  // A wall in the edge takes a square or two away, and it is still that edge.
  const all = (l: number[], n: number): boolean => l.length >= n * 0.8 || (corners.filter((c) => l.includes(c)).length > 1 && l.length > n / 2);
  const edge = sides.map((x) => ({ x, l: q.filter(x[1]) })).filter(({ l }) => l.some((c) => !corners.includes(c)) || (l.length > 0 && l.length === q.length)), on = new Set(edge.flatMap((e) => e.l)), rest = q.filter((c) => !on.has(c));
  if (!rest.length && edge.length === 4 && edge.every((e) => all(e.l, e.x[3]))) return 'any edge of the map';
  const whole = (l: number[]): string => (l.length === 1 ? squareName(w, l[0]) : `${squareName(w, l[0])} to ${squareName(w, l[l.length - 1])}`);
  // Corners belong to two edges, and a zone that is no edge at all is named by its squares.
  if (!edge.length || rest.length > q.length / 2) return `the squares from ${whole([...q].sort((a, b) => a - b))}`;
  const part = (x: (typeof edge)[number], tail: string): string => (all(x.l, x.x[3]) ? tail : `${tail}, between ${whole([...x.l].sort((a, b) => a - b)).replace(' to ', ' and ')}`);
  // One or two edges say where they are on the screen. Where nearly all of them serve, the row and the column are enough.
  return edge.length < 3 ? edge.map((e) => `the ${e.x[0]} edge, ${part(e, e.x[2])}`).join(', or ') : list(edge.map((e) => `the ${e.x[0]} edge (${part(e, /\((.*)\)/.exec(e.x[2])![1])})`), 'or');
}

/* ------------------------------------------------- the Secondary Objectives */

interface Block { label: string; text: string }
interface Second { id: string; name: string; blocks: Block[] }
const secondOf = (db: Db, id: string): Second | undefined => (db.raw as unknown as { secondary: Second[] }).secondary.find((x) => x.id === id);
/** "The party whose objective this is": nobody else can complete it. */
const alone = (x: Second): boolean => x.blocks.some((b) => /party whose objective this is/i.test(b.text));
/** What it is worth to win with it, and to win without it (14843 to 14851). */
const NEEDED = '**Major Victory** needs it. Without it, a victory is a **Costly Victory**, and only three quarters of the Coins are kept.';
/** The book's text with what depends on the APL settled: the one Monster that this party would meet, and the Coins as a number. */
function settled(text: string, s: State, at: Here): string {
  const apl = s.apl, fits = (r: string): boolean => { const m = /(\d+)(?:[-\u2013](\d+)|(\+))?/.exec(r)!; return apl >= +m[1] && (m[3] ? true : apl <= +(m[2] ?? m[1])); };
  const one = String.raw`((?:one )?)\*\*([^*]+)\*\* if \*\*APL\*\* is \*\*(\d+(?:[-\u2013]\d+|\+)?)\*\*`;
  return plainly(text.replace(new RegExp(`${one}(?:,? (?:or )?${one})+`, 'g'), (l) => { const x = [...l.matchAll(new RegExp(one, 'g'))].find((m) => fits(m[3])); return x ? `${x[1]}**${x[2]}**` : l; })
    .replace(/If \*\*APL\*\* is \*\*(\d+\+)\*\*, (.)([^.]*\.) ?/g, (l, r: string, x: string, y: string) => (fits(r) ? x.toUpperCase() + y + (l.endsWith(' ') ? ' ' : '') : ''))
    .replace(/\(2 \+ \(4 \u00d7 APL\)\)\/2 Coins/g, () => `${1 + 2 * apl} Coins`), s.opts.scenario, at);
}
/** Whose roll brought it, and who may do it. */
function whose(s: State, x: Second): string {
  if (!s.parties[1]) return SCN.secondaries.get(x.id)?.hazard ? 'It is a hazard: it counts as completed from the start, and a **Major Victory** needs no more of it.' : `A ${NEEDED}`;
  const l = (s.scen.sec ?? []) as string[], of = (s.scen.secOf as Record<string, number> | undefined)?.[x.id], who = s.parties[of ?? -1]?.name;
  if (l.length === 1 && s.opts.variants?.includes('matched')) return 'Both parties share it. Each part of its Reward is paid once, to whoever earns it.';
  return `${who ? `Rolled by ${who}. ` : ''}${alone(x) && who ? `Only ${who} can complete it.` : 'Either party may complete it.'}`;
}
/** What the text of an objective means for this party, where a player would find out too late (11219, 11463, 11842). */
function beware(s: State, id: string): string {
  const n = s.parties[0]?.heroes.length ?? 0;
  if (id === 'sec.greenmark.goblin-ambush-signposts') return 'Beware: the first Hero who moves within 2" of an unread Signpost springs it, and a sprung Signpost can no longer be read.';
  if (s.parties[1]) return '';
  if (id === 'sec.undermarches.subterranean-spring-of-vigour' && n < 4) return `Beware: only the fourth drink pays, and each Hero may drink once, so a party of ${n} cannot complete it.`;
  if (id === 'sec.mire.curse-of-the-drowned-spirit' && n < 2) return 'Beware: only an ally can lift the curse, so a Hero alone cannot complete it.';
  return '';
}
/** Its markers, where they lie now. */
function lies(s: State, id: string): string {
  const by = new Map<string, string[]>(), out: string[] = [];
  for (const o of s.objs) if (o.x?.sec === id && !o.gone) {
    if (o.held >= 0) out.push(`${s.units[o.held].name} carries the ${o.name}.`);
    else if (o.sq >= 0) { const k = o.name.replace(/ \d+$/, ''); by.set(k, [...(by.get(k) ?? []), squareName(s.map.w, o.sq)]); }
  }
  return [...[...by].map(([k, l]) => `${k.replace(/^(?:the|an?) /i, '').replace(/^./, (c) => c.toUpperCase())}: ${list(l)}.`), ...out].join(' ');
}
/**
 * Where the first sentence of an Interact and the first of a Reward leave out what decides the objective, the short line says it here. The numbers are the
 * book's, and `settled` works them out like the rest. 11370: both Levers; 11476, 11494: the Monster that pays; 11584, 11854: the second success.
 */
const KEY: Record<string, string> = {
  'sec.ashlands.twin-levers-puzzle': 'Interact [1 AP]: Pull one lever. If Heroes of the same party pull both in the same round, a secret compartment appears midway between them, with **4 \u00d7 (2 + (4 \u00d7 APL)) Coins** and a Warding Gem.',
  'sec.greenmark.sacred-deer-of-the-grove': 'Interact [2 AP]: A Hero adjacent to the Stag makes a SPI Check to secure them as a carried objective, worth **5 \u00d7 (2 + (4 \u00d7 APL)) Coins** if escaped with. The Stag flees if the Check fails, if they take damage, or if a Monster moves within 3". Unharmed at the end of Round 5, they leave a Fey-Touched Antler.',
  'sec.undermarches.echoing-chasm-of-nightmares': 'An Explosion, or an attack, Power, or Special Ability that makes a loud sound, causes an echo within 6" of the chasm. The first party to trigger 3 echoes brings **1 Giant Black Widow** if **APL** is **1-2**, or **1 Vrymk** if **APL** is **3+**. Defeating them yields their CV plus **5 \u00d7 (2 + (4 \u00d7 APL)) Coins**.',
  'sec.undermarches.predators-treasure-lure': 'The Coins are false. The first Hero who uses Interact to take them brings **1 Giant Black Widow** if **APL** is **1-2**, **1 Vrymk** if **APL** is **3-4**, or **1 Cryptstrangler** if **APL** is **5+**, adjacent to that Hero. When that Monster is defeated, they leave a Chest that yields 1 Treasure roll.',
  'sec.pale-city.decipher-glacial-prophecy': 'Interact [2 AP]: Make an INT Check to decipher. It needs 2 successful Checks in total by Heroes of the same party. That party finds a Frozen Scroll Case with **1 \u00d7 (2 + (4 \u00d7 APL)) Coins**.',
  'sec.pale-city.shifting-mirror-maze-illusory-ice-walls': 'Two of the three walls are Illusory, and Heroes can move through those. The first party to move a Hero entirely through one gains **3 \u00d7 (2 + (4 \u00d7 APL)) Coins**. Interact [1 AP]: A Hero adjacent to a wall makes an INT Check to reveal whether it is solid.',
  'sec.sun-drowned.desert-bloom-oasis-fleeting': 'Interact [1 AP]: Drink, which heals 1d8 HP. The Oasis appears at the start of Round 3, provides 2 Drinks in total, and vanishes at the end of Round 5. The party that takes the last Drink finds a Desert Rose Crystal worth **2 \u00d7 (2 + (4 \u00d7 APL)) Coins**.',
  'sec.mire.sinking-ruins-fragment': 'Interact [2 AP]: A Hero adjacent to the Ruin Fragment makes a STR Check. It takes 2 successful Checks in total, and the party that makes the second retrieves a Chest that yields 1 Treasure roll. The Fragment sinks at the end of Round 3.',
};
/** The line beside the map: what to do, where, and what it pays. The rest stands in the Objectives and on its card. */
export function secondLine(db: Db, s: State, id: string, at: Here): string {
  const x = secondOf(db, id);
  if (!x) return '';
  const say = (b: Block | undefined): string => { const t = b && plain(settled(b.text, s, at)).replace(/ \([^()]*\bHP \d+ \|[^()]*\)/g, ''), n = b && /\[.*\]/.exec(b.label)?.[0]; return t ? `${n ? `Interact ${n}: ` : ''}${t}` : ''; }, first = (...l: string[]): Block | undefined => { for (const k of l) { const b = x.blocks.find((y) => y.label.startsWith(k)); if (b) return b; } return undefined; };
  const act = first('Interact', 'Trigger', 'Special Rules'), pay = first('Reward', 'Success'), one = (t: string, n: number): string => { let out = ''; for (const y of t.split(/(?<=[.!?]) (?=[A-Z])/)) { if (out && out.length + y.length > n) return out; out += (out ? ' ' : '') + y; } return out; };
  // 11378: once the Vultures have descended, less is left.
  const key = id === 'sec.ashlands.vultures-prize' && s.scen.ashVultures ? 'The Vultures have descended: the Healing Potion is gone. The Hero who reaches the Fallen Adventurer first still finds **1 \u00d7 (2 + (4 \u00d7 APL)) Coins**.' : KEY[id];
  return [lies(s, id), ...(key ? [say({ label: '', text: key })] : [one(say(act), 85), pay === act ? '' : one(say(pay), 95)]), s.parties[1] || SCN.secondaries.get(id)?.hazard ? plain(whose(s, x)) : 'A Major Victory needs it.', beware(s, id)].filter(Boolean).join(' ');
}
/** All of it, for the terms: each step under its own name, with the Coins worked out. */
export function secondFacts(db: Db, s: State, at: Here): { k: 'second'; head: string; text: string }[] {
  return ((s.scen.sec ?? []) as string[]).flatMap((id) => {
    const x = secondOf(db, id), where = lies(s, id);
    return x ? [{ k: 'second' as const, head: `Secondary Objective: ${x.name}`, text: [whose(s, x), beware(s, id), where && `**On this map:** ${where}`, ...x.blocks.map((b) => (b.label ? `**${b.label}:** ${settled(b.text, s, at)}` : settled(b.text, s, at)))].filter(Boolean).join('\n\n') }] : [];
  });
}
/** Before anybody knows which it is. */
export function secondAhead(mode: Here['mode'], variants: readonly string[] = [], /** The one that the player chose. */ own = ''): { k: 'second'; head: string; text: string }[] {
  if (variants.includes('sec:none')) return [];
  if (mode === 'pve' && own) return [{ k: 'second', head: `Secondary Objective: ${own}`, text: `You chose it, and the setup places it. The Objectives then say what it asks and pays. A ${NEEDED}` }];
  if (mode === 'pve') return [{ k: 'second', head: 'Secondary Objective', text: `The setup names one, by the roll of a d20, and the Objectives then say what it asks and pays. A ${NEEDED}` }];
  return [{ k: 'second', head: 'Secondary Objectives', text: variants.includes('matched') ? 'Both parties share one: the first that the book lists for this Climate. The Objectives say what it asks and pays.' : `Each party rolls ${variants.includes('draft') ? 'two in the setup, and keeps one' : 'one in the setup'}. Either party may complete either of them unless its text says otherwise, and each Reward is paid once.` }];
}

/* ------------------------------------------------------- the Pressure Clock */

/** The whole row of the table (14793 to 14796): when it advances, what that does, when it is lost, and what holds it back. */
export const clockFact = (c: { trigger: string; escalation: string; threshold: string; mitigation: string }): string =>
  `**${plain(c.trigger)}:** ${c.escalation}\n\n${c.threshold}\n\n${/^None/.test(c.mitigation) ? 'Nothing holds it back.' : `**To hold it back:** ${c.mitigation}`}`.replace(/the allied side has/g, 'your party has').replace(/the allied side loses/g, 'your party loses').replace(/no allied Hero/g, 'no Hero');
/** The same in two or three short lines, for the panel. */
export function clockLine(id: string, s: State): string {
  const o = s.objs.find((x) => x.key === 'pressure-ritual' && !x.gone);
  const l = s.groups.filter((g) => g.units.some((x) => ['in', 'burrowed', 'swallowed'].includes(s.units[x].at) && !s.units[x].still)), awake = (): string => `${l.filter((g) => g.awake).length} of ${l.length} Groups are Awake.`;
  if (id === 'clock.ritual') return `Each round adds 1 at its end, and at 6 your party loses. To take 1 off: Interact [2 AP] beside the Pressure Ritual marker${o && o.sq >= 0 ? ` at ${squareName(s.map.w, o.sq)}` : ''}, with an INT or SPI Check.`;
  // 14794: with nobody left to wake, the end of Round 8 is all that remains of it.
  if (id === 'clock.swarm' && !l.length) return 'No Monster Group is on the battlefield, so there is nobody to wake. Your party still loses if the objective is not complete at the end of Round 8. Nothing holds the Swarm back.';
  if (id === 'clock.swarm') return `From Round 3, each round wakes one more Monster Group at its end. ${awake()} Your party loses if all are Awake and the objective is not complete at the end of Round 8. Nothing holds the Swarm back.`;
  if (id === 'clock.collapse') return 'From Round 4, each round lays a marker at its end: Dangerous Terrain within 3", from the centre towards the Primary Objective. Your party loses once every marker of that objective is covered. Nothing holds the Collapse back.';
  const n = Number(s.scen.pursuit ?? 0), ends = 'Your party loses if no Hero has left by the end of Round 8. Nothing holds the Pursuit back.';
  return n > 0 ? `Each enemy's first hit in a round does ${n} more damage. At the end of each round, that grows by 1. ${ends}` : `From the end of Round 4, each enemy's first hit in a round does 1 more damage, and 1 more again after every round. ${ends}`;
}

/* ------------------------------------------------------- treacherous ground */

/** What it means to end an activation on this square, where the scenario punishes it (13012, 13052). */
export function peril(s: State, id: Uid, q: number): string | null {
  const u = s.units[id], f = s.map.features[s.map.feat[q]];
  if (s.opts.scenario !== 'scn.undermarches-2' || u?.kind !== 'hero' || !f?.sem?.includes('crumbling-ledge')) return null;
  const had = u.carry.map((i) => s.objs[i]?.name).filter(Boolean);
  return `${squareName(s.map.w, q)} is a Crumbling Ledge. If ${u.name} ends the activation there, they make a DEX Check, and on a failure they fall into the Chasm: they are at **0 HP and out of this battle**${had.length ? `, and the ${list(had)} is lost${had.includes('Survey Map') && !s.parties[1] ? ', which loses the adventure' : ''}` : ', and whatever they carry is lost'}.`;
}
