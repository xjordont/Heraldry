// A Town Phase seen from the table: what an errand would lead to before anybody pays for it, and the round that a party like this usually makes.
// The rules are in src/campaign/town.ts, and the judgement in src/campaign/rival.ts. Nothing here knows a price.
import { advance, check, decide, type Answer, type Campaign, type CampAsk, type CampEv, type Entry, type Gear, type Member, type Order } from '../campaign/index.ts';
import type { Db } from '../data/load.ts';
import { bossScale } from '../engine/query.ts';
import type { State } from '../engine/types.ts';
import { itemId } from '../scenarios/data.ts';
import { DB, lotOf } from '../campaign/core.ts';
import { least, lifePrice, raisable, WORTH } from '../campaign/town.ts';
import { MAX_LEVEL, trainingCost } from '../setup/advance.ts';
import { itemName, type Want } from '../setup/create.ts';
import { bentOf, callings, type Bent } from '../setup/party.ts';

/** An answer, or how to find it when its turn has come. Null: there is nothing to say to this question. */
export type Step = Answer | ((c: Campaign) => Answer | null);
export interface Through { state: Campaign; events: CampEv[]; /** The questions that were answered, in order, and with what. */ asked: { ask: CampAsk; answer: Answer }[]; /** Why the next answer is not possible. The state stands before it. */ no?: string }
/** One answer after another, on a copy. */
export function through(c: Campaign, steps: readonly Step[]): Through {
  const out: Through = { state: c, events: [], asked: [] };
  for (const x of steps) {
    const ask = out.state.ask;
    if (!ask) return out;
    const answer = typeof x === 'function' ? x(out.state) : x;
    if (answer === null) continue;
    const no = check(out.state, answer);
    if (no) return { ...out, no };
    try { const y = advance(out.state, answer); out.state = y.state; out.events.push(...y.events); out.asked.push({ ask, answer }); } catch (e) { return { ...out, no: (e as Error).message }; }
  }
  return out;
}
export const entriesOf = (l: readonly CampEv[]): Entry[] => l.flatMap((e) => (e.t === 'log' ? [e.x] : []));

export interface Counsel { ask: CampAsk; answer: Answer; why: string }
const chance = (seed: number, c: Campaign): number => (seed ^ Math.imul(c.ask!.n + 1, 0x9e3779b1)) >>> 0;
/** What the game would answer, for as long as the questions have this name. Without a name: to this one question. */
export function counsel(c: Campaign, seed: number, at?: string): Counsel[] {
  const out: Counsel[] = [];
  for (let i = 0; i < 60 && c.ask && c.ask.side === 0 && c.ask.k !== 'battle' && (at ? c.ask.at === at : !i); i++) {
    const x = decide(c, { seed: chance(seed, c) });
    out.push({ ask: c.ask, answer: x.answer, why: x.why });
    if (x.answer === 'back') break;
    c = advance(c, x.answer).state;
  }
  return out;
}

/** One line of the usual round. Lines with the same key belong together, and are left out together. */
export interface Errand { key: string; /** What is sold off somebody's back or out of their hands: 'Drumskull has the Targe in use'. */ worn?: string[]; /** The entry of the action. */ act: string; why: string; /** What it brings, as the ledger will say it. */ entries: Entry[]; /** What the game chooses on the way, and what is handed to whom. */ more: string[]; coins: number; tap: number }
export interface Usual { /** The campaign after it, to see what is still possible then. */ then?: Campaign; /** The question that it answers. */ n: number; lines: Errand[]; steps: Answer[]; /** What is left in the Treasury, and of the TAP. */ coins: number; tap: number; /** Why it ends there. */ why: string }
/** Nobody retires, nobody is given a post for good, and nobody signs on whom the player has not met, because the game thought so. */
export const NEVER = ['retire', 'assign', 'town.recruit-hero'];
/** 'A should not leave ...' and then 'B should not leave ...': one reason, with everybody whom it is for. */
function both(a: string, b: string): string {
  const re = /^(.+?) (should not leave|fights better|fight better) (.*)$/, x = re.exec(a), y = re.exec(b);
  if (!x || !y || x[3] !== y[3]) return a;
  const l = [...new Set([...x[1].split(/, and | and |, /), y[1]])];
  return `${names(l)} ${l.length > 1 && x[2] === 'fights better' ? 'fight better' : x[2]} ${x[3]}`;
}
const pause = (): Promise<void> => new Promise((ok) => setTimeout(ok));
/** What the judgement of the game would do with the rest of this Town Phase. `not`: what the player has struck out. */
export async function usual(c: Campaign, seed: number, not: readonly string[] = [], breath: () => Promise<void> = pause): Promise<Usual> {
  const out: Usual = { n: c.ask?.n ?? -1, lines: [], steps: [], coins: 0, tap: 0, why: '' }, never = [...NEVER, ...not], home = (x: Campaign): boolean => x.ask?.at === 'town.act';
  /** The errand under way, and what to go back to if it comes to nothing. */
  let key = '', why = '', act = '', more: string[] = [], was = { c, steps: 0, lines: 0 }, from = c, seen: CampEv[] = [], bent = 0;
  const worn = (x: Campaign): { who: string; what: string }[] => x.parties[0].heroes.flatMap((m) => (m.hero.items as Gear[]).flatMap((it) => (it.slot ? [{ who: m.hero.name, what: itemName(DB, it) }] : []))), sold = (a: Campaign, b: Campaign): string[] => { const now = worn(b).map((y) => `${y.who}|${y.what}`); return worn(a).filter((y) => { const i = now.indexOf(`${y.who}|${y.what}`); if (i >= 0) now.splice(i, 1); return i < 0; }).map((y) => `${y.who} has the ${y.what} in use`); };
  const line = (now: Campaign): void => {
    const entries = entriesOf(seen).filter((e) => e.side === 0), a = from.parties[0], b = now.parties[0];
    if (entries.length || more.length) {
      const old = out.lines.find((x) => x.key === key);
      if (old && entries.length) old.why = both(old.why, why);
      const x: Errand = old ?? { key, act, why, entries: [], more: [], coins: 0, tap: 0 };
      if (key.startsWith('sell:')) { const l = sold(from, now); if (l.length) x.worn = [...(x.worn ?? []), ...l]; }
      x.entries.push(...entries); x.more.push(...more); x.coins += a.coins - b.coins; x.tap += (a.town?.tap ?? 0) - (b.town?.tap ?? 0);
      if (!old) out.lines.push(x);
    }
    from = now; seen = []; more = [];
  };
  for (let i = 0; i < 240 && c.ask && c.ask.side === 0 && c.phase === 'town'; i++) {
    await breath();
    const q = c.ask, x = decide(c, { seed: chance(seed, c), not: never });
    if (home(c) && x.answer === 'end') { out.why = x.why; break; }
    if (x.answer === 'back') {
      // It comes to nothing: as if nobody had thought of it.
      if (++bent > 12) break;
      never.push(key); c = from = was.c; out.steps.length = was.steps; out.lines.length = was.lines; seen = []; more = [];
      continue;
    }
    if (home(c)) { was = { c, steps: out.steps.length, lines: out.lines.length }; from = c; key = x.key ?? String(x.answer); why = x.why; act = typeof x.answer === 'string' ? x.answer : 'rule.11-1-4'; if (typeof x.answer === 'object') more = [x.why]; }
    else if (q.at === 'town.shop' && x.answer !== 'none') { key = x.key ?? key; why = x.why; from = c; }
    else if (/^town\.(level|power|scroll|untrain|talent|pick|forget|to)$/.test(q.at)) more.push(...[x.answer].flat().flatMap((id) => (typeof id === 'string' ? q.options.find((o) => o.id === id)?.label ?? [] : [])));
    const y = advance(c, x.answer);
    out.steps.push(x.answer); seen.push(...y.events); c = y.state;
    if (home(c) || c.ask?.at === 'town.shop') line(c);
  }
  out.then = c; out.coins = c.parties[0].coins; out.tap = c.parties[0].town?.tap ?? 0;
  return out;
}

/* ------------------------------------------------- an errand, chosen before it is paid */

/** Answers with the title of the question that each belongs to, so that none slips under another question when an earlier one changes. */
export type Path = { a: Answer; t?: string; /** Answered by itself: the best price, or nothing where nothing is needed. */ self?: true }[];
export interface Errands { path: Path; state: Campaign; asked: Through['asked']; entries: Entry[]; /** Everything is chosen, and it may be paid. */ done: boolean; no?: string }
const coinsIn = (t: string): number => Number(/(\d+)c\b/.exec(t)?.[1] ?? 0);
/** What is answered without the player, and can be changed afterwards. */
function self(ask: CampAsk, first: boolean): Answer | null {
  const open = ask.options.filter((o) => !o.no);
  if (ask.at === 'town.price') { const l = [...open].sort((a, b) => coinsIn(a.label) - coinsIn(b.label)), full = open.find((o) => o.id === 'full'); return (full && coinsIn(full.label) - coinsIn(l[0].label) < WORTH ? full : l[0])?.id ?? null; }
  if (ask.at === 'town.rate') return [...open].sort((a, b) => coinsIn(b.label) - coinsIn(a.label))[0]?.id ?? null;
  if (ask.at === 'town.purse') return open.find((o) => o.id === 'vault')?.id ?? null;
  if (ask.at === 'town.level' && ask.min === 0) return [];
  // The shop, the smith, and the drillmaster ask again until somebody says that this is all.
  if (!first && /^town\.(shop|upgrade|untrain)$/.test(ask.at) && open.some((o) => o.id === 'none')) return 'none';
  return null;
}
const atHome = (c: Campaign): boolean => c.phase !== 'town' || !c.ask || c.ask.side !== 0 || c.ask.k !== 'pick' || c.ask.at === 'town.act';
export function planned(c: Campaign, path: Path): Errands {
  const out: Errands = { path: [], state: c, asked: [], entries: [], done: false }, take = (x: Path[number]): boolean => {
    const ask = out.state.ask!, y = through(out.state, [x.a]);
    if (y.no) { out.no = y.no; return false; }
    out.state = y.state; out.entries.push(...entriesOf(y.events)); out.path.push({ ...x, t: ask.title }); out.asked.push(...y.asked);
    return true;
  };
  for (const x of path) if ((out.path.length && atHome(out.state)) || (x.t !== undefined && out.state.ask?.title !== x.t) || !take(x)) break;
  for (let i = 0; i < 40 && out.path.length && !atHome(out.state); i++) {
    const ask = out.state.ask!, a = self(ask, !out.asked.some((y) => y.ask.at === ask.at));
    if (a === null || !take({ a, self: true })) break;
  }
  out.done = out.path.length > 0 && atHome(out.state);
  if (out.path.length === path.length) delete out.no;
  return out;
}
/** The same, with the open questions answered by the judgement of the game. */
export function forMe(c: Campaign, seed: number, path: Path): Errands {
  let x = planned(c, path);
  for (let i = 0; i < 40 && !x.done; i++) {
    const a = counsel(x.state, seed)[0]?.answer;
    if (a === undefined || a === 'back') return { ...x, no: 'Nothing here is worth its price now.' };
    const y = planned(c, [...x.path, { a }]);
    if (y.path.length <= x.path.length) return y;
    x = y;
  }
  return x;
}

/** After a purchase: out of Storage, into the hands of a Hero, and on, if they are to use it at once. */
export function handTo(id: string, hero: string, slot?: string): Step[] {
  const same = (it: Gear): boolean => itemId(it) === id && !it.slot;
  const at = (c: Campaign, l: 'storage' | 'hero'): number => { const p = c.parties[0], x = l === 'storage' ? p.storage : (p.heroes.find((m) => m.hero.id === hero)?.hero.items ?? []) as Gear[]; for (let i = x.length - 1; i >= 0; i--) if (same(x[i])) return i; return -1; };
  const maybe = (c: Campaign, o: Order | null): Answer | null => (o && !check(c, o) ? o : null);
  return [
    (c) => { const i = at(c, 'storage'); return maybe(c, i < 0 ? null : { order: 'gear', op: 'move', from: 'storage', i, q: Math.min(lotOf(c.parties[0].storage[i].e), c.parties[0].storage[i].q), to: hero }); },
    ...(slot ? [((c) => { const i = at(c, 'hero'); return maybe(c, i < 0 ? null : { order: 'gear', op: 'wear', hero, i, slot }); }) as Step] : []),
  ];
}
/** How this Hero fights, from the Talents and Powers that they have: what to hold, and what to keep away from. */
export function wantOf(db: Db, h: Member['hero']): Want {
  const mine = new Set([...h.talents, ...h.powers]);
  let best: Bent | undefined, top = -1;
  for (const x of callings(h.cls)) { const b = bentOf(db, x.id), v = [...b.novice, ...b.adept, ...b.master, ...b.general, ...b.powers.flat()].filter((y) => mine.has(y)).length; if (v > top) { top = v; best = b; } }
  return best?.want ?? {};
}

/* ------------------------------------------------------------- what is left undone */

/** What a sale would bring: of what nobody has in use, and of everything. Finds count with it. */
export const worthOf = (c: Campaign): { idle: number; all: number } => { const p = c.parties[0], l = [p.storage, ...p.heroes.map((m) => m.hero.items as Gear[])].flat(), finds = p.goods.reduce((n, g) => n + g.n, 0); return { idle: finds + raisable(l.filter((x) => !x.slot)), all: finds + raisable(l) }; };
export interface Left { /** The page where it is done. */ at: string; text: string; /** It is lost when the party leaves. */ lost?: true; /** Nothing can be done about it in this Town Phase. */ late?: true; /** Leaving now ends the campaign. */ ends?: true }
const names = (l: string[]): string => (l.length < 2 ? l[0] ?? '' : l.length === 2 ? `${l[0]} and ${l[1]}` : `${l.slice(0, -1).join(', ')}, and ${l.at(-1)}`);
/** What leaving Town now would leave undone, and what it would lose for good. */
export function left(db: Db, c: Campaign): Left[] {
  const p = c.parties[0], t = p.town, ask = c.ask, out: Left[] = [], can = (id: string): boolean => ask?.at === 'town.act' && ask.options.some((o) => o.id === id && !o.no);
  if (!t) return out;
  const x = p.x.commission as unknown as { item: Gear; made: number; cost: number } | undefined, foe = c.parties[1], raise = db.town.get('town.resurrection'), back = p.dead.filter((d) => can('town.resurrection') && !d.m.raised && p.coins >= raise.cost!.coins! * d.m.hero.lvl), join = can('town.recruit-hero'), worth = worthOf(c).all, spare = p.coins + worth >= Math.min(db.town.get('town.recruit-hero').cost!.coins!, ...p.dead.filter((d) => !d.m.raised).map((d) => lifePrice(c, 0, d.m.hero)));
  // 14877 and 15797: nobody to send, or in solo play a fourth Hero who is dead for good, and the campaign is over as soon as the party leaves.
  if (!p.heroes.length || (!foe && p.graves.length + p.dead.length >= 4)) {
    const help = [...(back.length ? [`The Chapel can still bring back ${back.map((d) => `${d.m.hero.name} for ${raise.cost!.coins! * d.m.hero.lvl}c`).join(', or ')}`] : []), ...(join && !p.heroes.length ? [`${back.length ? 'a' : 'A'} recruit costs ${db.town.get('town.recruit-hero').cost!.coins}c`] : [])].join(', and ');
    out.push({ at: back.length ? 'the-chapel' : help || spare ? 'the-grand-hall' : '', lost: true, ends: true, text: `${p.heroes.length ? `${p.graves.length + p.dead.length} Heroes are dead, and the fourth who stays dead ends the campaign` : 'Nobody is on the Roster'}. If you leave Town now, ${foe ? `${foe.name} have won the campaign` : 'the campaign is lost'}. ${help ? `${help}.` : `With what is in the Treasury, the party can pay for no return and no recruit${spare ? ', unless it sells something first' : ''}.`}` });
  }
  // What is short may be raised by a sale: nobody should lose a Hero for want of the hint.
  const priced = (d: (typeof p.dead)[number]): string => { const n = lifePrice(c, 0, d.m.hero); return d.m.raised ? ' They were brought back once before, and that cannot be done again.' : !can('town.resurrection') ? ' The party cannot do it now.' : p.coins >= n ? '' : ` It costs ${n}c, and the Treasury holds ${p.coins}c.${worth <= 0 ? ' The party has nothing to sell.' : p.coins + worth >= n ? ' The Grand Hall buys what the party can spare.' : ' Even if everything were sold, it would not be enough.'}`; };
  for (const d of p.dead) out.push({ at: 'the-chapel', lost: true, text: `${d.m.hero.name} is dead, and they cannot be brought back once the next adventure begins.${priced(d)}` });
  if (x && x.made < c.n && !t.used.commission) out.push({ at: 'the-grand-hall', lost: true, text: `The ${itemName(db, x.item)} that you commissioned waits for ${x.cost}c. The commission expires when you leave.` });
  if (t.reserve > 0) out.push({ at: 'the-grand-hall', lost: true, text: `${t.reserve}c in the Vault Reserve ${t.reserve === 1 ? 'is' : 'are'} lost when you leave.` });
  if (p.heroes.length < c.size && can('town.recruit-hero')) out.push({ at: 'the-grand-hall', text: `The party has ${p.heroes.length} of ${c.size} Heroes. A recruit costs ${db.town.get('town.recruit-hero').cost!.coins}c.` });
  const comp = ask?.options.find((o) => o.id.startsWith('comp.') && !o.no);
  if (comp) out.push({ at: 'stronghold', text: `The Treasury can pay for ${p.comps.length ? 'the next' : 'the first'} Component of the Stronghold: ${coinsIn(comp.note ?? '')}c.` });
  const hurt = p.heroes.filter((m) => m.hero.wounds), scar = p.heroes.filter((m) => m.hero.injuries.length);
  const late = (id: string): Pick<Left, 'late'> => (can(id) ? {} : { late: true }), why = (id: string): string => (can(id) ? '' : t.tap ? ' The party cannot pay for it now.' : ' No TAP is left for it.');
  if (hurt.length) out.push({ at: 'the-chapel', ...late('town.chirurgeons-care'), text: `${names(hurt.map((m) => m.hero.name))} still ${hurt.length === 1 ? 'has' : 'have'} Wounds.${why('town.chirurgeons-care')}` });
  if (scar.length) out.push({ at: 'the-chapel', ...late('town.cleanse-affliction'), text: `${names(scar.map((m) => m.hero.name))} still ${scar.length === 1 ? 'has a lingering injury' : 'have lingering injuries'}.${why('town.cleanse-affliction')}` });
  const apt = p.heroes.filter((m) => m.hero.lvl < MAX_LEVEL && trainingCost(db, m.hero.lvl, m.hero.lvl + 1) <= p.coins);
  if (apt.length && can('town.train')) out.push({ at: 'the-training-grounds', text: `The Treasury can pay for another Level: ${names(apt.map((m) => m.hero.name))}.` });
  if (p.goods.some((g) => g.n)) out.push({ at: 'the-grand-hall', text: 'Some finds are not sold yet. They keep.' });
  const v = p.vets.filter((y) => !y.comp && y.made < c.n && p.comps.some((z) => !p.vets.some((w) => w.comp === z)));
  if (v.length) out.push({ at: 'stronghold', text: `${names(v.map((y) => y.name))} ${v.length === 1 ? 'waits' : 'wait'} for a post in the Stronghold.` });
  if (t.tap > 0 && out.length) out.push({ at: '', lost: true, text: `${t.tap} TAP ${t.tap === 1 ? 'is' : 'are'} not used. They do not keep.` });
  return out;
}
/** What weighs on the party that would go into the Finale now: Wounds, and Levels that somebody still lacks. Nothing here forbids it. */
export function flawless(c: Campaign): string[] {
  const p = c.parties[0], l = p.heroes.filter((m) => p.active.includes(m.hero.id)), hurt = l.filter((m) => m.hero.wounds), dead = p.dead;
  return [...(hurt.length ? [`${names(hurt.map((m) => m.hero.name))} ${hurt.length === 1 ? 'goes' : 'go'} with Wounds. The third one kills.`] : []), ...(l.length < 4 && p.heroes.length > l.length ? [`${l.length} go, and ${p.heroes.length - l.length} stay on the Bench.`] : []), ...(dead.length ? [`${names(dead.map((d) => d.m.hero.name))} will not see it.`] : [])];
}
/** The HP of a Boss against so many Heroes (10163), as the battle will place it. `each`: for one Hero. */
export function bossHp(hp: { raw?: string } | string | number | undefined, size: number): { n: number | string; each?: number } {
  const raw = typeof hp === 'object' ? hp.raw ?? '' : hp ?? '', x = /^(\d+) \S Boss Scale$/.exec(String(raw));
  return x ? { n: Number(x[1]) * bossScale({ opts: { mode: 'pve', size } } as State, 2, 0), each: Number(x[1]) } : { n: raw };
}
