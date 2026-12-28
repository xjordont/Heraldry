// Turns events into the sentences of the manuscript's worked example (16403 to 16545). One entry tells one attack, Power, or
// other effect, and keeps the arithmetic and the rules that it came from. Pure.
import type { Ask, Ev, Sq, State, Uid } from '../engine/types.ts';
import { condName } from './stage.ts';

export interface SumDie { d: number; r: number; kept: boolean; was?: number; word?: string }
export interface Sum { label: string; dice: SumDie[]; /** '+3 STR', in order, with the rule each comes from. */ parts: { text: string; ent?: string; /** What stands there in place of `text` when the dice beside it are a part of the number already: only their name, or the rest of it. */ shown?: string }[]; total?: string }
export interface Line {
  id: number;
  /** 'voice': the book's own words about something, whose name is in `name`. */
  k: 'round' | 'phase' | 'act' | 'say' | 'voice';
  name?: string;
  /** Whose doing it is, for the face beside it. */
  u?: Uid;
  text: string;
  sums: Sum[];
  /** Entries to look up. */
  ents: string[];
  /** Heavier: someone falls, or the game turns. */
  strong?: boolean;
}

const sign = (n: number): string => (n < 0 ? `-${-n}` : `+${n}`);
const HALF = (h: number): string => `${Number.isInteger(h / 2) ? h / 2 : (h / 2).toFixed(1)}"`;
export const squareName = (w: number, q: number): string => { const x = q % w; return `${x < 26 ? '' : 'A'}${String.fromCharCode(65 + (x % 26))}${Math.floor(q / w) + 1}`; };
/** 'A, B, and C' */
export const list = (a: string[], and = 'and'): string => (a.length < 2 ? a[0] ?? '' : a.length === 2 ? `${a[0]} ${and} ${a[1]}` : `${a.slice(0, -1).join(', ')}, ${and} ${a[a.length - 1]}`);
/** The square nearest to the middle of an area. */
const middle = (cells: readonly Sq[], w: number): Sq => { const n = Math.max(1, cells.length), x = cells.reduce((a, q) => a + (q % w), 0) / n, y = cells.reduce((a, q) => a + Math.floor(q / w), 0) / n; return [...cells].sort((a, b) => Math.hypot((a % w) - x, Math.floor(a / w) - y) - Math.hypot((b % w) - x, Math.floor(b / w) - y))[0] ?? 0; };
const poss = (n: string): string => (/s$/.test(n) ? `${n}'` : `${n}'s`);
/** More than one of a kind: 'Goblins', 'Dire Wolves', 'Strongboxes', 'Harpies', 'Elemental Loci'. */
export const plural = (n: string): string => { const x = /^([^:(]+?)(\s*[:(].*| (?:of|in|with) .*)$/.exec(n); return x ? many(x[1]) + x[2] : many(n); };
const many = (n: string): string => (/(?:sarcophag|loc)us$/i.test(n) ? `${n.slice(0, -2)}i` : /man$/.test(n) ? `${n.slice(0, -2)}en` : /(?:l|r|ea)f$/.test(n) ? `${n.slice(0, -1)}ves` : /[^aeiou]y$/.test(n) ? `${n.slice(0, -1)}ies` : /(s|x|ch|sh)$/.test(n) ? `${n}es` : /(?:folk|Vrymk|Vaultfang)$/.test(n) ? n : `${n}s`);
/** Is this name of a thing a plural? The Battle Plans lie, and the Star Lens, the Royal Sarcophagus, and the Hoard of the Wastes lies. */
const several = (n: string): boolean => { const head = n.replace(/ (?:of|in|with|for) .*$/, ''); return /s$/.test(head) && !/(?:ss|us|Lens)$/.test(head); };
/** One thing with its article, or none before a name that belongs to somebody: "the Star Lens", and "Kest's Reliquary". */
export const the = (n: string): string => (/^(Kest's|the) /.test(n) ? n : /^The /.test(n) ? `the ${n.slice(4)}` : `the ${n}`);
/** The same at the beginning of a sentence, with its verb: "The Battle Plans lie". */
export const does = (n: string, one: string, all: string): string => `${upper(the(n))} ${several(n) ? all : one}`;
/** Who arrives, by the name of a Group: 'Stone Sentinel, 3 Ghoul' is '**Stone Sentinel and 3 Ghouls** arrive'. */
const troop = (name: string): string => {
  const l = name.split(', ').map((x) => { const m = /^(\d+) (.+)$/.exec(x); return m && +m[1] > 1 ? `${m[1]} ${plural(m[2])}` : x; });
  return `**${list(l)}** ${l.length > 1 || /^\d/.test(l[0]) || several(name) ? 'arrive' : 'arrives'}`;
};
/** A crowd by its kinds, each with its number: ['Goblin Shaman', 'Goblin 2', 'Goblin 3'] is 'Goblin Shaman and 2 Goblins'. */
export function crowd(names: readonly string[]): string {
  const n = new Map<string, number>();
  for (const x of names) { const k = x.replace(/ \d+$/, ''); n.set(k, (n.get(k) ?? 0) + 1); }
  return list([...n].map(([k, q]) => (q > 1 ? `${q} ${plural(k)}` : k)));
}
/** Is the name of a party a plural? The Bramble Knives gain, and the Black Pike Company gains. */
export const plenty = (party: string): boolean => /(s|\bFew)$/.test(party) && !/'s$/.test(party);
/** 'the Bramble Knives', and 'Hanged Lily'. */
export const company = (party: string): string => (/^The /.test(party) ? `the ${party.slice(4)}` : /'s? /.test(party) ? party : plenty(party) || /(Company|Band|Guard)$/.test(party) ? `the ${party}` : party);
/** The engine's sentence about a party that gives up, with a verb that goes with its name. */
export const agree = (t: string): string => t.replace(/^(.+) has given up\b/, (x, n: string) => (plenty(n) ? `${n} have given up` : x));
const ORDINAL = ['', 'first', 'second', 'third', 'fourth', 'fifth', 'sixth'];
const uids = (x: unknown): Uid[] => (Array.isArray(x) ? (x as Uid[]) : typeof x === 'number' && x >= 0 ? [x] : []);

/** What a note says. `u` stands for the name. */
const NOTES: Record<string, string> = {
  fails: 'Nothing happens.', illegal: 'The target is no longer legal, so nothing happens.', helpless: '{u} cannot defend themself.', echo: 'The effect repeats.',
  noCrit: 'It cannot be a **Critical Hit**.', cancelled: 'It has no effect.', shaken: '{u} has **Disadvantage** on their next attack.', noheal: '{u} cannot be healed now.', dispelled: 'The effect ends.', noroom: 'There is no room, so nothing appears.', skipped: '{u} has nothing to do.',
  flees: '{u} moves away.', noWound: '{u} gains no **Wound**.', unhurt: '{u} gains no **Wound**, and makes no **Injuries Roll**. They stay at 0 HP, **Knocked Out**, and **Prone**.',
};

/** Why a Monster Group wakes (9.4), and why a movement stops, in words. The engine has its own short signs for them. */
const WAKES: Record<string, string> = { damaged: 'because one of them was hurt', seen: 'because they see an enemy', near: 'because an enemy comes near', noise: 'because of a loud noise', reinforced: 'because others have joined them', arrives: 'as they arrive', 'clock.swarm': 'as the Pressure Clock advances', 'scn.undermarches-4.alarm-system': 'because the **alarm** was raised' };
/** The rule behind a line that names no entry of its own, by the event that opens it, so that every line can be opened. */
const RULE: Record<string, string> = {
  initiative: 'rule.3-2', 'act.end': 'rule.3-3-2', 'act.start': 'rule.3-4-3', action: 'rule.4-2', 'move.end': 'act.move', step: 'act.move', teleport: 'rule.4-4-5', place: 'rule.10-1.preparation-steps', forced: 'rule.4-4-6', collision: 'rule.4-4-6', fall: 'rule.4-4-10',
  attack: 'rule.5-2', 'damage.roll': 'rule.5-2', damage: 'rule.5-1-1', hploss: 'rule.5-4-1', thp: 'rule.5-4-2', check: 'rule.2-3', roll: 'rule.2-6-2', react: 'rule.4-5', cast: 'act.power', cond: 'rule.5-9', 'cond.end': 'rule.5-9',
  ko: 'rule.5-8.reduced-to-0-hp', wound: 'rule.5-8.wounds', injury: 'rule.5-8.lingering-injuries', death: 'rule.5-8.death', defeat: 'rule.10.defeated-monster-groups', wake: 'rule.9-4', interact: 'act.interact', pickup: 'rule.10.carried-objectives', drop: 'rule.10.carried-objectives',
  coins: 'rule.10-5-11', extract: 'rule.10-5-9', clock: 'rule.10-5-7', weather: 'rule.10-3', reinforce: 'rule.10.monsters-placed-after-setup', 'game.over': 'rule.10-5-10',
};
/** The id of an entry, which no player should read. */
const isId = (x: string): boolean => /^[a-z]+\.[a-z0-9.-]+$/.test(x);
const STOPS: Record<string, string> = { 'cannot go on': 'the way is closed', 'cannot leave here': 'they cannot leave that square', slipped: 'they slip', halted: 'something halts them', 'Climb failed': 'the climb fails', 'Jump failed': 'the jump fails' };
const lower = (t: string): string => t[0].toLowerCase() + t.slice(1), upper = (t: string): string => t[0].toUpperCase() + t.slice(1), open = (t: string): string => t.replace(/[.]$/, '');
type Found = { e: string; q: number; qual?: string[]; plus?: number };
/** The entries of what is found, for the way from its name to its card. */
const found = (l: Found[] | undefined): string[] => (l ?? []).map((x) => x.e);
export interface LogHooks {
  /** Name of an entry: 'cond.prone' to 'Prone'. */
  name(ent: string): string;
  /** The printed result of a natural 1 (5402 to 5445): the name of its table, its own, and its text. */
  backlash?(trad: string, n: number): { table: string; name: string; text: string; ent: string } | null;
  /** What a rule that has just taken hold does, in one or two of the book's own sentences, or null when the book has none for it. */
  tells?(ent: string, name: string): string | null;
}
export class Log {
  lines: Line[] = [];
  #id = 0;
  #src = -1;
  #act = 0;
  #hit = new Map<Uid, { n: number; types: string; from?: string }>();
  #move: { u: Uid; mode: string; cost: number; at: number; told?: boolean } | null = null;
  /** Luck was spent, so the next roll of this entry takes the place of the last one. */
  /** How many rolls are being made again. */
  #again = 0;
  /** The damage rolls of this attack so far, and the sentence that told each: of two Light weapons, each has its own (3594). */
  #rolls: { src: number; name: string; total: number; text: string }[] = [];
  /** Who has just won Initiative. */
  #won = -1;
  /** The End Phase: what lasts until the end of the round ends now, however short it was. */
  #ending = false;
  /** The line with the latest news of the end of a round. */
  #news = -1;
  /** What AV took from the damage that is being told. */
  #av = new Map<Uid, number>();
  #h: LogHooks;
  /** Who has just been Knocked Out: the conditions that come with it need no words of their own. */
  #downed: Uid = -1;
  /** Rules and zones whose beginning has been told, by their number: only these have an end worth telling. */
  #held = new Map<number, string | undefined>();
  /** The scenario: what it does by a rule of its own stands in its entry. */
  #scene = '';
  /** What rules by name have added to the damage that is being told. */
  #plus = new Map<Uid, number>();
  /** Everything that has been placed since the setup began, in the one sentence that tells it: where that stands, and what it says so far. */
  #set: { id: number; text: string; objs: Map<string, Map<number, string>>; who: string[] } | null = null;
  /** A Sorcery that failed, until its Blood Price is paid: when none is, that is worth a word. */
  #owes: { u: Uid; src: unknown } | null = null;
  /** An ability that has just begun. Whoever uses one says so in the next event, and what goes off by itself, such as a burst at the end of a Monster, would come without a cause. */
  #begun: Ev | null = null;
  /** A Blood Price that is being paid. */
  #price: Uid = -1;
  /** A Monster has just begun to act: what comes now is their doing, and never belongs to the line before it. */
  #begins = false;
  /** A choice of an amount that has just been made: what the loss after it is for. */
  #chosen: { u: Uid; ent: string } | null = null;
  /** The printed name of what a source comes from, where the book has no entry of its own for it: an ability of a Monster would else be told as the Monster. */
  #named = new Map<number, { ent: unknown; name: string }>();
  /** The last Check failed. */
  #failed = false;
  /** Something that harms whoever is in its area, until somebody is. */
  #empty: { src: unknown; id: number } | null = null;
  /** A harmful ability against which every Check so far has been passed. */
  #withstood: { src: unknown } | null = null;
  constructor(h: LogHooks) { this.#h = h; }

  /** Adds one event. Returns true when the lines changed. Changed lines are new objects, so that a list can compare them. */
  add(e: Ev, s: State): boolean {
    const was = this.lines;
    this.#scene = s.opts?.scenario ?? '';
    this.#tell(e, s);
    return this.lines !== was;
  }
  /** Remembers this moment. The answer takes the log back to it, for undo. */
  mark(): () => void {
    const lines = this.lines, src = this.#src, act = this.#act, move = this.#move, over = this.#over, last = this.#last;
    return () => { this.#over = over; this.#last = last; this.lines = lines; this.#src = src; this.#act = act; this.#move = move; this.#again = 0; this.#rolls = []; this.#won = -1; this.#downed = -1; this.#set = null; this.#owes = null; this.#failed = false; this.#empty = null; this.#withstood = null; this.#begun = null; this.#begins = false; this.#chosen = null; this.#price = -1; this.#av.clear(); this.#hit.clear(); this.#plus.clear(); };
  }
  voice(ent: string, name: string, text: string): void { this.#open('voice', text, { name, ents: [ent] }); }
  #open(k: Line['k'], text: string, x: Partial<Line> = {}): void { this.lines = [...this.lines, { id: ++this.#id, k, text, sums: [], ents: [], ...x }]; }
  /** Goes on with the entry of this source, or opens one for it. */
  #say(e: Ev, text: string, x: { sum?: Sum; sums?: Sum[]; ents?: (string | undefined)[]; fresh?: boolean; u?: Uid; strong?: boolean } = {}): void {
    const last = this.lines[this.lines.length - 1], src = typeof e.src === 'number' ? e.src : this.#src;
    const ents = [...(x.ents ?? []), e.ent].filter((t): t is string => !!t);
    if (!last || last.k !== 'say' || x.fresh || (this.#begins && text) || (typeof e.src === 'number' && e.src !== this.#src)) {
      this.#src = src; this.#begins = false;
      const sums = x.sums ?? (x.sum ? [x.sum] : []), rule = RULE[e.t] ?? this.#scene;
      if (rule && !ents.some((t) => this.#h.name(t))) ents.push(rule);
      this.#open('say', text, { u: x.u ?? e.u, sums, ents: [...new Set(ents)], strong: x.strong });
      return;
    }
    const n: Line = { ...last, text: text ? `${last.text} ${text}`.trim() : last.text, sums: x.sum ? [...last.sums, x.sum] : last.sums, ents: [...new Set([...last.ents, ...ents])], strong: last.strong || x.strong };
    this.lines = [...this.lines.slice(0, -1), n];
  }
  /** What a Critical Hit brings may come only after the attacker has gone on: it still belongs to the line of the attack. False when that is the last line, or too far back. */
  #after(e: Ev, name: string, text: string, ents: string[]): boolean {
    const n = this.lines.length;
    for (let i = n - 1; i >= Math.max(0, n - 6) && this.lines[i].k === 'say'; i--) {
      const l = this.lines[i];
      if (!/\*\*Critical Hit\*\*\./.test(l.text) || !l.text.includes(name)) continue;
      if (i === n - 1) return false;
      this.lines = this.lines.map((x, k) => (k === i ? { ...l, text: `${l.text} ${text}`, ents: [...new Set([...l.ents, ...ents, ...(e.ent ? [e.ent] : [])])] } : x));
      return true;
    }
    return false;
  }
  /** A roll that takes the place of an earlier one: the old one stays in the sums, and says that it does not count. */
  #roll(e: Ev, text: string, sum: Sum, ents: (string | undefined)[] = []): void {
    if (this.#again) {
      this.#again--;
      const last = this.lines[this.lines.length - 1], i = last ? last.sums.map((x) => x.label).indexOf(sum.label) : -1;
      if (i >= 0) {
        const old = last.sums[i], sums = [...last.sums];
        sums[i] = { ...old, label: `${old.label}, first roll`, dice: old.dice.map((d) => ({ ...d, kept: false })), total: `${old.total}, does not count` };
        this.lines = [...this.lines.slice(0, -1), { ...last, sums }];
        sum = { ...sum, label: `${sum.label}, new roll`, total: `${sum.total}, counts` };
      }
    }
    this.#say(e, text, { sum, ents });
  }
  /** Whoever and whatever is placed before the battle, in one sentence: '4 Satchels at N6, F14, R14, and M20'. */
  #placed(e: Ev, name0: string, at: string, hero: boolean): void {
    const name = hero ? name0 : name0.replace(/^an? (?=[A-Z])/, '');
    const last = this.lines[this.lines.length - 1];
    if (!this.#set || !last || last.id !== this.#set.id || !last.text.endsWith(this.#set.text)) { this.#set = { id: -1, text: '', objs: new Map(), who: [] }; }
    const x = this.#set, was = x.text;
    const kind = name.replace(/ \d+$/, '');
    if (hero) x.who.push(`${name} at ${at}`); else { const l = x.objs.get(kind) ?? new Map<number, string>(); l.set(e.obj as number, at); x.objs.set(kind, l); }
    // What a party moves to a square of its own choice is still one thing, and lies where it was put last.
    const things = [...x.objs].map(([n, m]) => [n, [...m.values()]] as [string, string[]]).map(([n, l]) => (l.length > 1 ? `${l.length} ${plural(n.replace(/^the /i, ''))} at ${list(l)}` : `${the(n.replace(/^the /i, ''))} at ${l[0]}`)), first = things.length ? `On the battlefield: ${things.join(things.some((t) => t.includes(', and ')) ? '; ' : ', ')}.` : '';
    x.text = [first, x.who.length ? `Deployed: ${list(x.who)}.` : ''].filter(Boolean).join(' ');
    if (x.id < 0) { this.#say(e, x.text); x.id = this.lines[this.lines.length - 1].id; return; }
    this.lines = [...this.lines.slice(0, -1), { ...last!, text: last!.text.slice(0, -was.length) + x.text }];
  }
  /** What did not come about: a Blood Price that nobody pays, and an area without anybody in it. */
  #nothing(e: Ev, s: State): void {
    const o = this.#owes, q = this.#empty, b = this.#begun;
    if (b) {
      this.#begun = null;
      const hit = uids(b.tg).filter((u) => u !== b.by).map((u) => s.units[u]?.name).filter(Boolean) as string[], by = s.units[b.by!]?.name, last = this.lines[this.lines.length - 1];
      if (!(e.t === 'action' && e.src === b.src) && hit.length && by && b.name) this.#say({ ...b, u: b.by } as Ev, `${poss(by)} **${b.name}** strikes ${list(hit)}.`, { fresh: true });
      // What a failed attempt costs whoever made it (12905) belongs to the line of the attempt, which has named it.
      else if (!hit.length && uids(b.tg).includes(b.by!) && b.ent && last?.k === 'say' && last.u === b.by && last.ents.includes(b.ent)) this.#src = b.src as number;
      // Whoever goes off with nobody beside them: the dice that follow need a name all the same.
      else if (e.t === 'damage.roll' && !hit.length && uids(b.tg).includes(b.by!) && by && b.name) this.#say({ ...b, u: b.by } as Ev, `${poss(by)} **${b.name}** strikes nobody else.`, { fresh: true });
    }
    if (o && !['cast.result', 'note', 'rule.end', 'backlash', 'roll'].includes(e.t)) {
      this.#owes = null;
      if (e.t !== 'blood' && this.lines[this.lines.length - 1]?.k === 'say') this.#say({ ...e, src: undefined, ent: undefined } as Ev, `${s.units[o.u]?.name} pays no **Blood Price** for it.`);
    }
    if (q && ['damage.roll', 'damage', 'hploss', 'dodge', 'react'].includes(e.t)) this.#empty = null;
    else if (q && (e.t === 'src.end' && e.src === q.src || ['action', 'act.end', 'attack', 'cast', 'move.start', 'phase'].includes(e.t))) {
      this.#empty = null;
      if (this.lines[this.lines.length - 1]?.id === q.id) this.#say({ ...e, src: undefined, ent: undefined } as Ev, 'It harms nobody.');
    }
  }
  /** The player's whole party is down or away. */
  #over = false;
  /** Everybody is down, but the Injuries Roll of the last one may set them on their feet again: it is said with the next thing that begins. */
  #last = false;
  #tell(e: Ev, s: State): void {
    if (this.#last && ['act.end', 'act.start', 'action', 'attack', 'cast', 'move.start', 'phase', 'round.start', 'game.over'].includes(e.t)) {
      this.#last = false;
      if (e.t !== 'game.over') this.#fallen(e, s);
    }
    this.#tells(e, s);
    if (!this.#over && !s.over && (e.t === 'ko' || e.t === 'extract' || e.t === 'cond') && s.units[e.u!]?.side === 0 && s.units[e.u!]?.kind === 'hero' && (e.t !== 'cond' || e.c === 'prone') && !s.units.some((u) => u.side === 0 && u.kind === 'hero' && u.hp > 0 && ['in', 'reserve', 'swallowed', 'banished'].includes(u.at))) {
      // The Prone of a fall comes after it, and belongs to the same sentence.
      if (e.t === 'ko') return;
      if (e.t === 'cond') this.#last = true; else this.#fallen(e, s);
    }
  }
  #fallen(e: Ev, s: State): void {
    if (this.#over || s.over || s.units.some((u) => u.side === 0 && u.kind === 'hero' && u.hp > 0 && ['in', 'reserve', 'swallowed', 'banished'].includes(u.at))) return;
    this.#over = true;
    this.#say({ ...e, src: undefined, ent: undefined } as Ev, 'None of your Heroes stands on the battlefield any more. The battle goes on without them.', { strong: true, u: s.units.find((u) => u.side === 0 && u.kind === 'hero')?.id });
  }
  #tells(e: Ev, s: State): void {
    this.#nothing(e, s);
    // An ability that everybody has withstood ends with a word about it, and not with the last Check.
    if (e.t === 'check' && e.ok && e.src !== undefined && !['dodge', 'cast'].includes(String(e.kind)) && (this.#withstood?.src === e.src || s.srcs?.some((x) => x.id === e.src && x.harmful && x.by !== e.u && x.k !== 'attack'))) this.#withstood ??= { src: e.src };
    else if (this.#withstood && ((e.t === 'check' && !e.ok) || (e.t === 'hploss' && e.n > 0) || ['damage', 'cond', 'forced', 'zone', 'rule', 'ko', 'blood', 'heal'].includes(e.t))) this.#withstood = null;
    else if (this.#withstood && (e.t === 'src.end' ? e.src === this.#withstood.src : ['action', 'act.end', 'attack', 'cast', 'move.start', 'phase'].includes(e.t))) { this.#withstood = null; if (/They succeed(?:, with a natural 20)?\.$/.test(this.lines[this.lines.length - 1]?.text ?? '')) this.#say({ ...e, src: undefined, ent: undefined } as Ev, 'It harms nobody.'); }
    const nm = (u: Uid | undefined): string => (u !== undefined && u >= 0 ? s.units[u]?.name ?? 'Someone' : 'Someone'), U = nm(e.u), at = (q: number): string => squareName(s.map.w, q), named = (e.name as string | undefined) ?? (e.ent ? this.#h.name(e.ent) : '');
    // Coins and finished items, under their printed names: '12c and **Masterwork Dagger**'.
    const party = s.parties[e.side as number]?.name ?? 'The party', many = plenty(party), loot = (n: number, l: Found[] = []): string => list([...(n || !l.length ? [`${n}c`] : []), ...l.map((x) => `${x.q > 1 ? `${x.q} × ` : ''}**${[...(x.qual ?? []), x.e].map((y) => this.#h.name(y)).join(' ')}**`)]);
    switch (e.t) {
      case 'src.start': if (typeof e.src === 'number' && e.name) this.#named.set(e.src, { ent: e.ent, name: String(e.name) }); this.#begun = e.k === 'ability' ? e : null; return;
      case 'game.start': this.#act = 0; return;
      case 'round.start': this.#ending = false; this.#act = 0; this.#src = -1; this.#open('round', `Round ${e.r}`); return;
      case 'phase': this.#ending = this.#begins = e.k === 'end'; this.#act = 0; this.#src = -1; if (e.k !== 'end') this.#open('phase', e.k === 'monster' ? 'Monster Phase' : e.k === 'initiative' ? 'Initiative Phase' : 'Party Phase'); return;
      case 'initiative': {
        const parties = (x: number): string => s.parties[x]?.name ?? (x ? 'The rivals' : 'The party');
        if (e.mode === 'pve') this.#say(e, `**Initiative:** ${e.first === 'monster' ? 'The Monsters act first' : 'Your party acts first'}. 1d20 = ${e.r}, ${sign(e.n)}, total ${e.total} against ${e.need}.`, { fresh: true, sum: { label: 'Initiative', dice: [{ d: 20, r: e.r, kept: true }], parts: [{ text: sign(e.n) }], total: `${e.total}` } });
        else {
          const rolls = e.rolls as { side?: number; u: Uid; r: number; n: number; parts?: { n: number; why: string; ent?: string }[]; total: number }[], of = (r: (typeof rolls)[number]): string => parties(r.side ?? s.units[r.u]?.side ?? 0);
          // Each party has a sum of its own.
          const sums = rolls.map((r): Sum => ({ label: `${of(r)}, Initiative`, dice: [{ d: 20, r: r.r, kept: true }], parts: r.parts?.length ? r.parts.map((p) => ({ text: `${sign(p.n)} ${p.why}`, ent: p.ent })) : [{ text: sign(r.n) }], total: `${r.total}` }));
          if (e.winner !== 0 && e.winner !== 1) { this.#say(e, `**Initiative** is a tie, so both roll again. ${rolls.map((r) => `${of(r)}: 1d20 = ${r.r}, ${sign(r.n)}, total ${r.total}.`).join(' ')}`, { fresh: true, u: rolls[0]?.u, sums }); return; }
          this.#won = e.winner;
          this.#say(e, `**Initiative** goes to ${company(parties(e.winner))}${e.why ? `: the totals are equal, and they ${e.why === 'higher DEX' ? 'have the higher DEX' : /last round/.test(String(e.why)) ? 'won it last round' : `have ${e.why}`}` : ''}. ${rolls.map((r) => `${of(r)}: 1d20 = ${r.r}, ${sign(r.n)}, total ${r.total}.`).join(' ')}`, { fresh: true, u: rolls[0]?.u, sums });
        }
        return;
      }
      case 'pass': return;
      case 'ap': if (e.lost && /^blunt Critical/.test(String(e.why)) && !this.#after(e, U, `The blunt **Critical Hit** costs ${U} ${e.was - e.now} AP.`, [])) this.#say(e, `The blunt **Critical Hit** costs ${U} ${e.was - e.now} AP.`, { ents: ['rule.5-3'], fresh: !/Critical Hit/.test(this.lines[this.lines.length - 1]?.text ?? '') }); return;
      case 'act.start': this.#src = -1; this.#move = null; this.#begins = !!s.units[e.u!]?.mon; if (!s.units[e.u!]?.mon) this.#open('act', `Activation ${++this.#act}: ${U}`, { u: e.u }); else if (e.assault !== undefined) this.#say(e, `**Relentless Assault:** ${U} activates again.`, { fresh: true }); return;
      case 'act.end': if (e.ap > 0 && s.units[e.u!]?.apMax && s.units[e.u!].hp > 0 && s.units[e.u!].at === 'in') this.#say(e, `${U} keeps **${e.ap} AP** for Reactions.`, { fresh: true }); this.#src = -1; return;
      case 'action': {
        if (['move', 'shift', 'attack', 'power', 'scroll', 'interact', 'end'].includes(e.k)) return;
        const t = uids(e.tg).filter((u) => u !== e.u).map(nm);
        if (/^Hand over/i.test(String(e.name)) && t.length) { this.#say(e, `${U} hands what they carry to ${list(t)}.`, { fresh: true }); return; }
        this.#say(e, `${U} uses **${e.name}**${t.length ? ` on ${list(t)}` : ''}.`, { fresh: true, ...(e.src === undefined ? {} : { u: e.u }) });
        if (/holy-water|acid/.test(String(e.ent ?? ''))) this.#empty = { src: e.src, id: this.#id };
        return;
      }
      // Whoever runs into a wall that nobody knew of has found it (11613). What a Check shows is told by its own note.
      case 'terrain': if (e.found) this.#say(e, `${U} runs into the ${lower(String(e.name))}: that one is real.`, { fresh: true }); return;
      case 'move.start': this.#move = { u: e.u!, mode: e.mode, cost: 0, at: -1 }; return;
      case 'step': if (this.#move?.u === e.u) { this.#move!.cost += (e.cost as number) ?? 0; this.#move!.at = e.sq as number; } return;
      case 'move.end': {
        const m = this.#move;
        this.#move = null;
        // Their fall has told it already, and who has fallen does not stop anywhere.
        if (e.why === 'gone' && m?.told && !m.cost) return;
        if (!m || m.u !== e.u || e.sq === e.from || (m.told && !m.cost && !(e.why && e.why !== 'done'))) return;
        this.#say(e, `${m.cost || !m.told ? this.#went(m, U, at(e.sq)) : ''}${e.why && e.why !== 'done' && e.why !== 'gone' ? ` They stop there: ${STOPS[e.why] ?? open(lower(String(e.why)))}.` : ''}`.trim(), { fresh: true });
        return;
      }
      case 'teleport': case 'place': if (e.sq >= 0 && !this.lines.some((x) => x.k === 'round') && (e.obj !== undefined ? named && e.kind !== 'loot' && e.kind !== 'entry' : e.how === 'deploy' && s.units[e.u as number]?.side !== 2)) { this.#placed(e, e.obj !== undefined ? named : U, at(e.sq), e.obj === undefined); return; } if (e.obj !== undefined) { if (e.sq >= 0 && e.kind !== 'loot' && e.kind !== 'entry') this.#say(e, `${does(named, 'is', 'are')} placed at ${at(e.sq)}.`); return; } if (e.how === 'setup' || (e.how === 'deploy' && s.units[e.u as number]?.side === 2)) return; if (e.sq >= 0) this.#say(e, e.t === 'teleport' ? `${U} **Teleports** to ${at(e.sq)}.` : e.how === 'raised' ? `${U} returns to life at ${at(e.sq)}.` : e.how === 'swallowed' ? `${U} comes free at ${at(e.sq)}.` : `${U} is placed at ${at(e.sq)}.`); return;
      case 'forced': if (e.path?.length) this.#say(e, `${U} is ${({ push: 'pushed', pull: 'pulled', slide: 'moved' } as Record<string, string>)[e.k] ?? 'moved'} ${e.path.length}" to ${at(e.sq)}.`); return;
      case 'collision': this.#say(e, `${U} hits ${typeof e.with === 'number' && e.with >= 0 ? nm(e.with) : 'something solid'}: a **Collision**.`); return;
      // Into a Chasm without a floor there is no height to tell: what becomes of them follows.
      case 'fall': if (Number(e.from) === Number(e.to)) return; this.#say(e, `${U} falls ${Number(e.from) - Number(e.to)}".`); return;
      case 'attack': {
        const t = uids(e.tg).map(nm), natural = !/^(wpn|itm|gear|shd)\./.test(e.ent ?? ''), what = `${natural ? '' : 'the '}**${e.name}**`;
        this.#rolls = [];
        const nth = e.nth > 1 && !e.reflex && !e.free && !s.units[e.u!]?.mon ? ` It is their ${ORDINAL[e.nth] ?? `${e.nth}th`} attack this activation.` : '';
        this.#say(e, e.reflex ? `${U} makes a **Reflex Attack** against ${list(t)} with ${what}.` : e.sweep ? `${U} **Sweeps** with ${what} at ${list(t)}.` : e.cleave ? `${U} **Cleaves** into ${list(t)}.` : `${U} attacks ${list(t)} with ${what}.${nth}`, { fresh: true });
        return;
      }
      case 'damage.roll': {
        const dice = (e.dice ?? []) as { d: number; r: number; type: string; k: string; kept?: boolean; was?: number; why?: string }[], base = dice.filter((x) => x.k === 'base'), more = dice.filter((x) => x.k !== 'base');
        // Keen Shot and Finesse Strike (2634, 2635) raise a die that has been rolled: the log says what it showed, and what raised it.
        const lifted = (x: (typeof dice)[number]): boolean => x.why === '+1' && x.was !== undefined, face = (x: (typeof dice)[number]): number => (lifted(x) ? x.was! : x.r), has = ['keen-shot', 'finesse-strike'].filter((k) => s.units[e.u!]?.rules?.some((r) => r.r === `gen.${k}`)), shot = s.srcs?.find((x) => x.id === Number(e.src ?? this.#src))?.ranged;
        const raise = has.length === 2 ? (shot ? 'Keen Shot' : 'Finesse Strike') : has[0] === 'keen-shot' ? 'Keen Shot' : has.length ? 'Finesse Strike' : 'A Talent';
        // Every number that is added says where it comes from, and its own type when that is another one than the dice have. What the weapon or the Power has by itself bears its name.
        const flat = (e.flat ?? []) as { n: number; type: string; why?: string }[], main = base[0]?.type, added = (f: (typeof flat)[number]): string => { const from = f.why ? (/^Enchanted\b/.test(f.why) ? 'enchantment' : f.why) : main ? String(e.name ?? '') : ''; return `${sign(f.n)}${main && f.type !== main ? ` ${f.type}${from ? ' from' : ''}` : ''}${from ? ` ${from}` : ''}`; };
        const sum: Sum = {
          label: `${e.name ?? 'Damage'}, damage`, total: `${e.total}`,
          dice: dice.map((x) => ({ d: x.d, r: x.r, kept: x.kept !== false, ...(x.was !== undefined ? { was: x.was } : {}), word: x.k === 'explode' ? 'explodes' : x.k === 'bonus' ? x.why ?? x.type : lifted(x) ? `${raise} +1` : x.why })),
          parts: [...(e.tm ? [{ text: 'Total Miss: no damage' }] : flat.map((f) => ({ text: added(f) }))), ...((e.adv ?? []) as string[]).map((w) => ({ text: `Advantage: ${w}` })), ...((e.dis ?? []) as string[]).map((w) => ({ text: `Disadvantage: ${w}` }))],
        };
        const kept = base.filter((x) => x.kept !== false), lost = base.length > kept.length, sides = kept[0]?.d ?? base[0]?.d;
        const adv = (e.adv?.length ?? 0) > 0, dis = (e.dis?.length ?? 0) > 0, how = lost ? (adv ? 'With **Advantage**, ' : 'With **Disadvantage**, ') : adv && dis ? '**Advantage** and **Disadvantage** cancel. ' : '';
        const same = kept.every((x) => x.d === sides), roll = !base.length ? '' : lost ? `${kept.length}d${sides} = ${list(base.map((x) => `${face(x)}`))}, keep ${list(kept.map((x) => `${face(x)}`))}` : same ? `${kept.length}d${sides} = ${kept.map(face).join(' + ')}` : kept.map((x) => `d${x.d} = ${face(x)}`).join(', '), up = kept.filter(lifted).map((x) => `, **${raise}** raises ${kept.length > 1 ? `the ${face(x)}` : 'it'} to ${x.r}`).join('');
        const plus = flat.filter((f) => f.n).map((f) => `, ${added(f)}`).join('');
        const extra = more.length ? `, ${more.map((x) => (x.k === 'explode' ? `explodes for ${x.r}` : `${x.r} ${x.type}${x.why ? ` from ${x.why}` : ''}`)).join(', ')}` : '';
        let text = e.tm ? `${how}${roll}: a **Total Miss**.` : `${how}${`${roll}${up}${plus}${extra}`.replace(/^, /, '')}, total ${e.total}.${e.crit ? ' It is a **Critical Hit**.' : ''}`;
        const src = Number(e.src ?? this.#src), one = this.#rolls.length === 1 && this.#rolls[0].src === src ? this.#rolls[0] : null, last = this.lines[this.lines.length - 1];
        if (one && last?.k === 'say' && last.text.endsWith(one.text) && !this.#again) {
          const twins = one.name === String(e.name), was = twins ? `First ${one.name}` : one.name;
          this.lines = [...this.lines.slice(0, -1), { ...last, text: `${last.text.slice(0, -one.text.length)}${was}: ${one.text}` }];
          text = `${twins ? 'Second ' : ''}${e.name}: ${text}`;
        } else if (this.#again && this.#rolls.length === 2) text = `${e.name}: ${text}`;
        const redone = this.#again > 0;
        this.#roll(e, text, sum);
        if (redone && this.#rolls.length === 2) { const i = this.#again ? 0 : 1; this.#rolls = this.#rolls.map((x, k) => (k === i ? { ...x, total: e.total } : x)); } else this.#rolls = [...(one ? [one] : []), { src, name: String(e.name ?? ''), total: e.total, text }];
        return;
      }
      case 'av': {
        const all = (e.rolls ?? []) as { d: number; r: number; why?: string; was?: number; kept?: boolean }[], rolls = all.filter((r) => r.kept !== false), parts = (e.parts ?? []) as { n: number; why: string; ent?: string }[];
        const sum: Sum = { label: `${U}, AV`, dice: all.map((r) => ({ d: r.d, r: r.r, kept: r.kept !== false, ...(r.was !== undefined ? { was: r.was } : {}), ...(parts.some((p) => p.why === r.why) ? {} : { word: r.why }) })), parts: parts.map((p) => { const own = rolls.filter((r) => (r.why ?? '') === p.why).reduce((n, r) => n + r.r, 0); return { text: `${sign(p.n)} ${p.why}`, ent: p.ent, ...(own ? { shown: p.n === own ? p.why : `${sign(p.n - own)} ${p.why}` } : {}) }; }), total: `${e.n}` };
        this.#av.set(e.u!, typeof e.used === 'number' ? e.used : e.n);
        const past = ((e.why ?? []) as string[]).some((w) => /^piercing Critical/.test(w)), blocks = s.srcs?.some((x) => x.id === e.src && x.rx?.some((r) => r.k === 'block' && r.for === e.u)), worn = blocks || !!s.units[e.u!]?.av || s.units[e.u!]?.items?.some((i) => i.slot === 'chest');
        // Nothing is rolled then, so nothing else would say what became of the armour (1558).
        if (past && !e.n && (worn || e.full || rolls.length)) { this.#say(e, `A piercing **Critical Hit** ignores ${poss(U)} **AV**${blocks ? ', that of the **Block** included' : ''}.`, { ents: ['rule.5-3', ...parts.map((p) => p.ent)] }); return; }
        if (!e.full && !rolls.length) return;
        const by = list((e.why ?? []) as string[]), cut = e.n < e.full ? ` ${!by ? 'The attack' : /^[a-z]/.test(by) ? `A ${by}` : by} leaves AV ${e.n}.` : '';
        // Each thing that rolls has its own dice: the armour, and the shield of a Block.
        const each = [...new Set(all.map((r) => r.why || 'armour'))].map((y, i) => `${i ? `the ${y}` : y} rolls ${all.filter((r) => (r.why || 'armour') === y).map((r) => `d${r.d} = ${r.r}${r.kept === false ? ' (ignored, with **Advantage**)' : ''}`).join(', ')}`);
        this.#say(e, rolls.length ? `${poss(U)} ${list(each)}${rolls.reduce((n, r) => n + r.r, 0) === e.full ? '' : `, for AV ${e.full}`}.${cut}` : `${U} has **AV** ${e.full}.${cut}`, { sum, ents: parts.map((p) => p.ent) });
        return;
      }
      case 'damage': {
        const types = [...new Set(((e.parts ?? []) as { type: string; n: number }[]).filter((p) => p.n > 0).map((p) => p.type))];
        const odd = ((e.parts ?? []) as { type: string; mult?: number }[]).filter((p) => p.mult !== undefined && p.mult !== 1).map((p) => `${p.mult === 0 ? '**Immune**' : p.mult! < 1 ? '**Resistant**' : '**Vulnerable**'} to ${p.type}`);
        if (this.#rolls.length === 2) { const [x, y] = this.#rolls; if (x.name !== y.name && x.total !== y.total && (e.raw === x.total || e.raw === y.total)) this.#say(e, `Of the two rolls, that of the ${e.raw === x.total ? x.name : y.name} counts.`, { ents: ['trait.light'] }); this.#rolls = []; }
        if (odd.length) this.#say(e, `${U} is ${list(odd)}.`);
        // What another rule added after the armour, such as Hunter's Mark: the roll alone does not show it.
        const av = this.#av.get(e.u!) ?? 0, more = typeof e.raw === 'number' && !odd.length ? e.n - Math.max(0, e.raw - av) - (this.#plus.get(e.u!) ?? 0) : 0, mark = s.units[e.u!]?.rules?.some((r) => /hunters-mark/.test(r.r));
        this.#av.delete(e.u!); this.#plus.delete(e.u!);
        if (e.n > 0 && more > 0) this.#say(e, `${mark ? "**Hunter's Mark**" : 'Another effect'} adds ${more}.`);
        const src = this.#named.get(e.src as number), from = src && src.ent === e.ent && !e.name ? src.name : named;
        if (e.n > 0) { const told = this.lines.slice(-2).some((l) => l.text.includes(from)); this.#hit.set(e.u!, { n: e.n, types: types.length ? `${list(types)} ` : '', from: from && !told ? ` from **${from}**` : '' }); return; }
        // Of what the dice came to, the armour has left nothing: without a word of it, the line would give no cause (1509).
        this.#say(e, typeof e.raw === 'number' && e.raw > 0 && av >= e.raw ? `${U} takes no damage, because **AV** stops all ${e.raw}.` : `${U} takes no damage.`);
        return;
      }
      case 'hploss': {
        const by = this.#chosen; this.#chosen = null;
        if (by && by.u === e.u && e.kind === 'loss' && !named) { this.#tells({ ...e, name: this.#h.name(by.ent), ent: by.ent } as Ev, s); return; }
        const h = this.#hit.get(e.u!), paid = !h && this.#price === e.u;
        if (paid) { this.#price = -1; this.#say({ ...e, src: undefined } as Ev, e.n > 0 ? `**Blood Price:** ${U} loses ${e.n} HP and falls from ${e.was} HP to ${e.now} HP.` : `**Blood Price:** ${U} loses no HP.${e.asked > 0 && e.held !== true ? ' Temporary HP absorbs it.' : ''}`, { ents: ['rule.8-5'], strong: e.now === 0 }); return; }
        // The event does not say what a loss is for. Whoever made them Bleed is the one it comes from.
        const bleeds = !h && !named && e.kind === 'loss' && s.units[e.u!]?.cond?.some((c) => c.c === 'bleeding' && c.by === e.by);
        // A rule of a scenario or an item that is no entry of the book still has a name (11990).
        const why = String(e.why ?? ''), cause = named || (bleeds ? 'Bleeding' : e.kind === 'loss' && !isId(why) ? why : '');
        this.#hit.delete(e.u!);
        const what = h ? `takes ${h.n} ${h.types}damage${h.from ?? ''}` : `loses ${e.n} HP${cause ? ` to **${cause}**` : ''}`;
        const out = s.units[e.u!]?.kind === 'hero' && e.was === 0;
        // Pauper, and whatever else keeps somebody on their feet (16800).
        if (e.held && e.now > 0) { this.#say(e, e.n > 0 ? `${U} ${what}, but stays up, and falls only from ${e.was} HP to ${e.now} HP.` : `${U} ${what}, but stays up at ${e.now} HP.`, { strong: true }); return; }
        this.#say(e, e.n > 0 ? `${U} ${what} and falls from ${e.was} HP to ${e.now} HP.` : h && out ? `${U} ${what} while **Knocked Out**.` : h ? `${U} ${what}, and loses no HP.` : '', { strong: e.now === 0, sum: h ? undefined : { label: cause || 'HP loss', dice: [], parts: [{ text: `-${e.n} HP` }], total: `${e.now} HP` } });
        return;
      }
      case 'thp': if (e.now > e.was) this.#say(e, `${U} gains ${e.now - e.was} **Temporary HP**.`); else if (e.now < e.was) this.#say(e, e.why ? `${U} loses ${e.was - e.now} **Temporary HP** (${e.why}).` : `**Temporary HP** takes ${e.was - e.now} of it.`); return;
      case 'heal': this.#say(e, e.n > 0 ? `${U} heals ${e.n} HP and rises from ${e.was} HP to ${e.now} HP.` : `${U} is at full HP already.`); return;
      // A die that decides something by itself: whoever rolls it wants to know that it has been rolled.
      case 'roll': {
        const d = (e.dice ?? []) as { d: number; r: number }[], name = String(e.ent ?? '') ? this.#h.name(String(e.ent)) : String(e.why ?? '');
        if (e.u === undefined || e.u < 0 || !d.length || !/^(bg|anc|tal|cls|tra|itm)\./.test(String(e.ent ?? ''))) return;
        this.#say(e, `**${name || e.why}** of ${U}: ${e.expr ?? `${d.length}d${d[0].d}`} = ${d.map((x) => x.r).join(' + ')}${e.mod ? `, ${sign(e.mod)}, total ${e.total}` : ''}.`, { sum: { label: `${U}, ${name || e.why}`, dice: d.map((x) => ({ d: x.d, r: x.r, kept: true })), parts: e.mod ? [{ text: sign(e.mod) }] : [], total: `${e.total}` } });
        return;
      }
      case 'check': {
        this.#failed = !e.ok;
        // A slip on ice comes after the steps that led there.
        if (e.kind === 'slip' && this.#move?.u === e.u) this.#sofar(e, s);
        const ok = e.ok ? (e.crit ? 'They succeed, with a natural 20.' : 'They succeed.') : e.fumble ? 'They fail, with a natural 1.' : 'They fail.';
        if (e.mon) { this.#say(e, `${U} ${e.ok ? 'resists it' : 'does not resist it'}.`); return; }
        const d = (e.d ?? []) as number[], parts = (e.parts ?? []) as { n: number; why: string; ent?: string }[], ab = e.ab ? `**${e.ab} Check**` : `**${named || 'Check'}**`;
        const what = e.kind === 'dodge' ? '**Dodge**' : e.kind === 'cast' ? '**Casting Check**' : ab, word = d.length > 1 ? `With ${(e.adv as string[] | undefined)?.length ? '**Advantage**' : '**Disadvantage**'}, ` : '';
        const sum: Sum = { label: `${U}, ${what.replace(/\*/g, '')}`, dice: d.map((r, i) => ({ d: 20, r, kept: i === d.indexOf(e.nat) })), parts: parts.map((p) => ({ text: `${sign(p.n)} ${p.why}`, ent: p.ent })), total: `${e.total} against ${e.tn ?? 12}` };
        this.#roll(e, `${U} makes ${/^\*\*INT\b/.test(what) ? 'an' : 'a'} ${what}: ${word}1d20 = ${d.length > 1 ? `${d.join(' and ')}, keep ${e.nat}` : e.nat}, ${parts.length ? parts.map((p) => `${sign(p.n)} ${p.why}`).join(', ') : sign(e.mod ?? 0)}, total ${e.total}. ${ok}`, sum, parts.map((p) => p.ent));
        return;
      }
      case 'luck': if (e.for !== undefined) { if (e.now < e.was) this.#say(e, `${U} spends ${e.was - e.now} **Luck** on **${e.for}**.`); return; } if (e.now < e.was) { this.#again = /damage$/.test(this.lines[this.lines.length - 1]?.sums.at(-1)?.label ?? '') ? Math.max(1, this.#rolls.length) : 1; this.#say(e, `${U} spends ${e.was - e.now} **Luck**, so the roll is made again, and the new one counts.`); } return;
      case 'react': this.#say(e, `${U} declares **${e.name}**${e.ap || e.nrg ? ` [${[e.ap ? `${e.ap} AP` : '', e.nrg ? `${e.nrg} NRG` : ''].filter(Boolean).join(', ')}]` : ''}${e.for !== undefined && e.for >= 0 && e.for !== e.u ? ` for ${nm(e.for)}` : ''}.`); return;
      case 'react.release': this.#say(e, `${U} does not need **${named || 'the Reaction'}**, and keeps its cost.`); return;
      case 'dodge': this.#say(e, e.ok ? `The attack has no effect on ${U}.` : e.nat === 1 ? `${U} is hit as normal, and is off balance.` : `${U} is hit as normal.`); return;
      case 'parry': {
        const dice = (e.dice ?? []) as { d: number; r: number }[];
        this.#say(e, `${U} **Parries** with ${dice.map((x) => `d${x.d} = ${x.r}`).join(', ')}${e.mod ? `, ${sign(e.mod)}` : ''}, total ${e.total}${e.need !== undefined ? ` against ${e.need}` : ''}. ${e.ok ? 'The attack is turned aside.' : 'It is not enough.'}`, { sum: { label: `${U}, Parry`, dice: dice.map((x) => ({ d: x.d, r: x.r, kept: true })), parts: e.mod ? [{ text: sign(e.mod) }] : [], total: `${e.total}` } });
        return;
      }
      case 'riposte': this.#say(e, `**Riposte:** ${nm(e.to)} takes ${e.n} damage.`); return;
      case 'cast': {
        const t = uids(e.tg).filter((u) => u !== e.u).map(nm);
        this.#say(e, `${U} ${e.scroll ? 'reads' : 'casts'} **${named}**${t.length ? ` at ${list(t)}` : e.point >= 0 ? ` at ${at(e.point)}` : ''}${e.emp ? ', Empowered' : ''}.`, { fresh: true });
        return;
      }
      case 'cast.result': if (e.ok && e.checked === false) this.#owes = { u: e.u!, src: e.src }; if (e.crit) this.#say(e, 'It is a **Critical Cast**.'); else if (!e.ok) this.#say(e, named ? `**${named}** fails.` : 'The Power fails.'); return;
      case 'backlash': {
        const b = this.#h.backlash?.(e.trad, e.n);
        this.#say(e, b ? `The natural 1 brings ${b.table === 'Psychic Feedback' ? '' : /^A/.test(b.table) ? 'an ' : 'a '}**${b.table}**, 1d6 = ${e.n}, **${b.name}:** ${b.text}` : `The natural 1 brings a backlash, 1d6 = ${e.n}.`, { strong: true, ents: [b?.ent], sum: { label: b?.table ?? 'Backlash', dice: [{ d: 6, r: e.n, kept: true }], parts: [], total: b?.name ?? `${e.n}` } });
        return;
      }
      // The loss itself says what it is for, and what it leaves.
      case 'blood': this.#price = e.u!; return;
      case 'cond':
        // The fall to 0 HP says both already, in one sentence.
        if (e.c === 'knockedOut' && this.#downed === e.u) return;
        if (e.c === 'prone' && this.#downed === e.u) { this.#downed = -1; const l = this.lines[this.lines.length - 1], end = `${U} is **Knocked Out**.`; if (l?.text.endsWith(end)) { this.lines = [...this.lines.slice(0, -1), { ...l, text: `${l.text.slice(0, -1)} and **Prone**.`, ents: [...new Set([...l.ents, 'cond.prone'])] }]; return; } }
        if (e.c === 'prone' && e.ent === 'rule.5-3') { if (!this.#after(e, U, `The blunt **Critical Hit** knocks ${U} **Prone**.`, ['cond.prone'])) this.#say(e, `The blunt **Critical Hit** knocks ${U} **Prone**.`, { ents: ['cond.prone'] }); return; }
        this.#say(e, `${U} becomes **${condName(e.c)}**${e.d ? ` (d${e.d})` : ''}.`, { ents: [`cond.${String(e.c).replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}`] }); return;
      case 'cond.end': if (s.units[e.u!]?.at === 'in' && e.c !== 'knockedOut') { const over = this.#ending && e.why === 'ends'; this.#say(e, `${over ? 'The round ends: ' : ''}${U} is no longer **${condName(e.c)}**.`, over ? { fresh: true } : {}); } return;
      case 'rule': {
        // What lasts no longer than its own attack or Power is told by that. Of the rest, the book's words say what it does, or nothing is said.
        const until = e.until as { t: string } | undefined, says = named && until?.t !== 'src' ? this.#h.tells?.(String(e.ent ?? ''), named) : null;
        if (!says) return;
        if (typeof e.id === 'number') this.#held.set(e.id, e.ent);
        // The book speaks to whoever reads the card, not of the Hero in the log: its words are one tap away, under the name.
        const told = this.lines[this.lines.length - 1], who = e.u !== undefined && e.u >= 0 ? U : '';
        if (told?.k === 'say' && told.text.includes(`**${named}**`) && (!who || told.text.includes(who))) { if (e.ent) this.#say(e, ''); return; }
        // What a scenario or a variant lays down before the battle stands among its terms.
        if (!this.lines.some((x) => x.k === 'round')) return;
        this.#say(e, `**${named}** takes effect${who ? ` on ${who}` : ''}.`);
        return;
      }
      case 'zone': if (named && typeof e.id === 'number') this.#held.set(e.id, e.ent); if (named) this.#say(e, (e.cells?.length ?? 0) >= s.map.w * s.map.h ? `**${named}** covers the whole map.` : `**${named}** covers ${(e.cells?.length ?? 0) === 1 ? at(e.cells![0]) : `the ground around ${at(middle(e.cells ?? [], s.map.w))}`}.`); return;
      case 'zone.end': case 'rule.end': { const from = this.#held.get(e.id as number); if (named && this.#held.delete(e.id as number) && !this.lines[this.lines.length - 1]?.text.includes(`uses **${named}**`)) this.#say(e, e.t === 'zone.end' ? `**${named}** is gone.` : `**${named}** is over${e.u !== undefined && e.u >= 0 ? ` for ${U}` : ''}.`, { fresh: this.lines[this.lines.length - 1]?.u !== e.u, ents: [from] }); return; }
      case 'ko': this.#ends(e, s); this.#downed = e.u!; this.#say(e, `${U} is **Knocked Out**.`, { strong: true }); return;
      case 'wound': this.#say(e, e.was > e.n ? `${U} loses ${e.was - e.n === 1 ? 'a **Wound**' : `${e.was - e.n} **Wounds**`}, and has ${e.n}.` : `${U} suffers a **Wound**, and has ${e.n}.`, { strong: true }); return;
      case 'injury': this.#say(e, `**${e.none ? 'Injury' : 'Lingering Injury'}:** 1d20 = ${e.nat}, ${named || 'no lasting harm'}${e.none ? ', but no other lingering injury is left to them' : ''}.`, { strong: true }); return;
      case 'death': this.#ends(e, s); this.#say(e, s.rules.wounds || s.units[e.u!]?.kind !== 'hero' ? `${U} dies.` : `${U} is removed from the game.`, { strong: true }); return;
      case 'defeat': this.#ends(e, s); this.#say(e, `${U} is defeated${e.cv ? `, worth ${e.cv}c` : ''}.`, { strong: true }); return;
      case 'remove': {
        // 17675 and 17676: the others go when one is known to be the real one, and a failed Check removes a fake.
        const m = e.obj === undefined ? undefined : s.objs.find((o) => o.id === e.obj);
        if (m?.x?.unid && !/^fake/.test(String(m.key ?? '')) && e.how === 'spent') { const line = this.#failed ? `This was a fake ${m.name}, and its marker is removed.` : `The other markers were fakes, and are removed.`; if (!this.lines[this.lines.length - 1]?.text.endsWith(line)) this.#say(e, line); return; }
        // Whoever has just passed the Check to know it holds the real one: all others are fakes, whatever their number (17676).
        if (e.obj !== undefined && /^fake/.test(String(m?.key ?? ''))) { const line = `This is the real ${named}. Any other marker was a fake, and is removed.`; if (!this.lines[this.lines.length - 1]?.text.endsWith(line)) this.#say(e, line); return; } if (e.how === 'swallowed') this.#say(e, `${U} is swallowed by ${nm(e.by!)}.`, { strong: true }); return;
      }
      case 'summon': this.#say(e, `**${named}** appears at ${at(e.sq)}.`); return;
      case 'wake': this.#sofar(e, s); this.#say(e, `${list(uids(e.units).map(nm)) || `Monster Group ${e.g}`} ${uids(e.units).length === 1 ? 'wakes' : 'wake'}${e.why ? `, ${WAKES[e.why] ?? `because of **${isId(e.why) ? this.#h.name(e.why) : e.why}**`}` : ''}.`, { fresh: true, u: uids(e.units)[0], strong: true, ents: ['rule.9-4', isId(String(e.why ?? '')) ? e.why : undefined] }); return;
      case 'interact': {
        const what = s.objs[e.obj]?.name ?? named, how = String(e.name ?? ''), does = /^(Pick up|Take|Retrieve|Interact)\b|\byou/.test(how) || !how ? '' : / the /.test(how) ? lower(how) : /^[A-Z][a-z]+$/.test(how) ? `${lower(how)} ${the(what)}` : '';
        this.#say(e, does ? `${U} uses **Interact** to ${does}.` : `${U} uses **Interact** on ${the(what)}.`, { fresh: true });
        return;
      }
      case 'pickup': this.#say(e, `${U} picks up ${the(named)}.`); return;
      case 'drop': this.#say(e, `${U} drops ${the(named)} at ${at(e.sq)}.`); return;
      // What is lost or paid is no gain below zero (11748).
      case 'coins': this.#say(e, `${party} ${e.n < 0 ? (many ? 'lose' : 'loses') : many ? (e.banked ? 'bank' : 'gain') : e.banked ? 'banks' : 'gains'} ${loot(Math.abs(e.n), e.items)}${e.banked && e.n >= 0 ? ' at once' : ''}${!e.why ? '' : s.units.some((u) => u.mon && u.name === e.why) ? ` for ${e.why}` : `: ${e.why}`}.`, { ents: found(e.items) }); return;
      // `ent` is the rule that gives or takes the item, and `e` the item itself (11206, 11368).
      case 'item': {
        if ((e.k !== 'used' && e.k !== 'gained') || !e.ent || !this.#h.name(e.e)) return;
        const what = loot(0, [{ e: e.e, q: e.n ?? 1, ...(e.qual ? { qual: e.qual } : {}) }]), told = !named || named === this.#h.name(e.e) || this.lines[this.lines.length - 1]?.text.includes(named);
        this.#say(e, `${U} ${e.k === 'gained' ? 'gains' : e.ent === e.e ? 'uses' : 'loses'} ${what}${e.k === 'gained' && !told ? `: ${named}` : ''}.`, { ents: [e.e] });
        return;
      }
      case 'extract': {
        this.#sofar(e, s);
        if (this.#move?.u === e.u) this.#move = null;
        const had = ((e.objs ?? []) as number[]).map((o) => s.objs.find((x) => x.id === o)?.name).filter(Boolean) as string[];
        this.#say(e, `${U} leaves the battlefield${had.length ? ` with ${list(had.map(the))}` : ' safely'}.`, { fresh: true });
        return;
      }
      case 'secret': { const f = e.face as { trap?: unknown; fake?: unknown } | null | undefined; if (f?.trap === undefined || !named) return; this.#say(e, Number(f.trap) ? `The ${named} is trapped.` : `The ${named} carries no trap.`); return; }
      case 'clock': case 'weather': case 'reinforce': case 'scenario': case 'claim': case 'question': {
        // 11082: which party has which role, as soon as the die or the paper says so.
        if (e.t === 'scenario' && e.k === 'roles') { const [us, them] = (e.roles ?? []) as string[], n = (i: 0 | 1): string => s.parties[i]?.name ?? (i ? 'The rivals' : 'Your party'); if (us && them) this.#say(e, us === them ? `Both parties have the same role: **${us}**.` : `The roles are settled. ${n(0)}: **${us}**. ${n(1)}: **${them}**.`, { fresh: true, strong: true, ents: [this.#scene, 'rule.10-1.asymmetric-role-assignment'] }); return; }
        // 11430 and 11682: the Weather that has ended, and not the objective that ended it. Without any Weather there is nothing to tell.
        if (e.t === 'weather' && !e.id) { if (e.was) this.#say(e, `**${this.#h.name(String(e.was))}** ends${e.k === 'end' ? ', and there is no Weather for the rest of the adventure' : ''}.`, { fresh: true, ents: [String(e.was)] }); return; }
        // A bare name tells the reader nothing: it stands only in a sentence.
        const t = (e.text as string | undefined) ?? (e.t === 'reinforce' ? (e.ok === false ? '' : named ? `${troop(isId(named) ? this.#h.name(named) : named)}${typeof e.sq === 'number' && e.sq >= 0 ? ` at ${at(e.sq)}` : ''}.` : '') : e.t === 'weather' ? (() => { const n = named || this.#h.name(String(e.id ?? '')); return n ? `The weather is now **${n}**.` : ''; })() : ''); if (t) this.#say(e, /[.!?]$/.test(t) ? t : `${t}.`, { fresh: !(e.t === 'clock' && e.k === 'calm'), strong: e.t === 'reinforce' || e.t === 'clock', ents: e.t === 'weather' ? [typeof e.id === 'string' ? e.id : undefined] : [] }); return; }
      case 'note': {
        // The winner chooses who acts first, and may choose the other party.
        if (e.k === 'first') { const w = this.#won; this.#won = -1; if (w >= 0) this.#say(e, `They choose to act ${e.side === w ? 'first' : 'second'}.`); return; }
        if (String(e.k).startsWith('treasure')) return this.#treasure(e, party, loot);
        if (e.k === 'extra') { const n = Number(e.n); if (n > 0) { this.#plus.set(e.u!, (this.#plus.get(e.u!) ?? 0) + n); this.#say(e, `${named ? `**${named}**` : /hunters-mark/.test(String(e.ent)) ? "**Hunter's Mark**" : 'Another rule'} adds ${n}${e.type ? ` ${e.type}` : ''}.`); } return; }
        // Whoever has fallen already needs no word about what no longer reaches them.
        if (e.k === 'fails' && /not on the board/i.test(String(e.why ?? ''))) return;
        if (e.k === 'object' && e.why === 'broken') { const o = s.objs.find((x) => x.id === e.o); if (o) this.#say(e, `The ${named || o.name} breaks.`); return; }
        // A Monster lays an area by an ability of their own: nothing else would say which (12276).
        if (e.k === 'area' && named && s.units[e.u!]?.mon && !this.lines[this.lines.length - 1]?.text.includes(`**${named}**`)) { this.#say(e, `${U} uses **${named}**.`, { fresh: true }); return; }
        // A bare amount is no sentence. The loss that follows says how much it is, and what for (3141).
        if (e.k === 'choice' && /^\d+ HP$/.test(String(e.text ?? ''))) { if (e.ent) this.#chosen = { u: e.u!, ent: e.ent }; return; }
        // The words of a choice that speak to whoever makes it are for the question, not for the story of it.
        if (e.k === 'choice' && /\byou(r|rself)?\b/i.test(String(e.text ?? ''))) return;
        const t = e.k === 'text' || e.k === 'choice' ? (e.text as string | undefined) : e.k === 'lens' || e.k === 'floor' || e.k === 'gateway' ? (e.why as string | undefined) : e.k === 'immune' ? `${U} is **Immune**${e.c ? ` to **${condName(e.c)}**` : ''}.` : e.k === 'redirect' ? `The attack turns to ${nm(e.to)} instead.` : e.k === 'reduced' ? `**${e.why ?? 'A Reaction'}** reduces the damage by ${e.n}.` : e.k === 'fails' && e.why ? `Nothing happens: ${lower(String(e.why))}` : NOTES[e.k as string]?.replace('{u}', U); if (!t) return;
        // What the end of a round brings by the scenario's own rule is news, and no part of what befell somebody just before it.
        const news = this.#ending && e.k === 'text' && e.src === undefined && (e.u === undefined || e.u < 0);
        this.#say(e, /[.!?]$/.test(t) ? t : `${t}.`, news && this.lines[this.lines.length - 1]?.id !== this.#news ? { fresh: true } : {}); if (news) this.#news = this.#id; return;
      }
      case 'game.over': this.#open('phase', 'The battle is over'); if (e.why) this.#say(e, agree(/[.]$/.test(e.why) ? e.why : `${e.why}.`), { fresh: true, u: undefined }); return;
      default:
    }
  }
  #went(m: { mode: string; cost: number; told?: boolean }, U: string, to: string): string { return `${U} ${({ shift: '**Shifts**', fly: 'flies', swim: 'swims' } as Record<string, string>)[m.mode] ?? 'moves'}${m.told ? ' on' : ''} ${HALF(m.cost)} to ${to}.`; }
  /** Whoever falls on their way has moved before they fall. */
  #ends(e: Ev, s: State): void { if (this.#move?.u === e.u) this.#sofar(e, s); }
  /** The movement so far comes before what it has set off: a Group that wakes, or a way out. */
  #sofar(e: Ev, s: State): void {
    const m = this.#move, u = m && s.units[m.u];
    if (!m || !u || !m.cost || m.at < 0) return;
    this.#say({ t: 'move.end', u: m.u } as unknown as Ev, this.#went(m, u.name, squareName(s.map.w, m.at)), { fresh: true });
    m.told = true; m.cost = 0;
    void e;
  }
  /** One Treasure roll (7.6), and why a result about a Legendary Artifact did not stand (3475, 3476). */
  #treasure(e: Ev, party: string, loot: (n: number, l?: Found[]) => string): void {
    if (e.k === 'treasureHalf') { this.#say(e, `${party} controls **${this.#h.name(e.e)}** already, so half its list price, ${e.n}c, takes its place.`); return; }
    if (e.k === 'treasureInstead') { this.#say(e, `${party} may find only 1 **Legendary Artifact** in an adventure, so the item comes from the ${e.name} table.`); return; }
    const d = e.dice as number[], adv = e.mode === 'adv', two = d.length > 1, again = e.k === 'treasureAgain', find = again ? '' : loot(e.coins, e.items);
    const sum: Sum = { label: `Treasure roll, Tier ${e.tier}`, dice: d.map((r, i) => ({ d: 100, r, kept: i === d.indexOf(e.r) })), parts: [{ text: String(e.result).replace(/\*/g, '') }], total: again ? 'Rolled again' : find.replace(/\*/g, '') };
    const then = !again ? `It gives ${find}.` : e.why === 'owned' ? `It gives **${this.#h.name(e.e)}**, which ${party} controls already, so the whole result is rolled again.` : `It gives another **Legendary Artifact**, and ${party} may find only 1 in an adventure, so the whole result is rolled again.`;
    this.#say(e, `**Treasure roll**, Tier ${e.tier}: ${two ? `with ${adv ? '**Advantage**' : '**Disadvantage**'}, ` : ''}1d100 = ${two ? `${d.join(' and ')}, keep ${e.r}` : e.r}. ${then}`, { sum, ents: again ? [e.e] : found(e.items) });
  }
}
/** The heading of a question. The engine names a Reaction after what is happening: say who does it, and to whom. */
export function heading(a: Ask, s: State): string {
  if (a.ctx.k === 'group') return a.title.replace(/(\d+) ([A-Z][^,.]*?)(?=,|\.| up to )/g, (x, n: string, m: string) => (+n > 1 ? `${n} ${plural(m)}` : x));
  const share = /^(.*: share out )(-?\d+)$/.exec(a.title);
  if (share) return `${share[1]}${share[2]} ${Math.abs(Number(share[2])) === 1 ? 'point' : 'points'}`;
  if (a.point === 'luck') {
    const y = s.srcs.find((z) => z.id === a.ctx.sid), who = a.ctx.u as Uid | undefined, name = who !== undefined ? s.units[who]?.name : undefined;
    if (a.ctx.k === 'damage' && y) {
      const from = s.units[y.by]?.name ?? 'Something', hit = list([...new Set(y.tg.length ? y.tg : y.aff)].filter((u) => u !== y.by).map((u) => s.units[u]?.name).filter(Boolean) as string[]), roll = a.title.startsWith(`${y.name}: `) ? a.title.slice(y.name.length + 2) : '';
      return `${from} ${y.k === 'attack' ? 'attacks' : 'strikes'} ${hit || 'you'} with ${/^(wpn|itm|gear|shd)\./.test(y.ent ?? '') ? 'the ' : ''}${y.name}${roll ? `: ${roll}` : ''}`;
    }
    const m = /^(.*): (\d+)(?: \(total (-?\d+)\))?, (passes|fails)$/.exec(a.title);
    // What a Monster looks for, and what an ability asks: the engine's own words for them are no name of a Check.
    if (m && name && /\bsearches\b/.test(m[1])) return `${name} ${m[4]} the DEX Check to stay Hidden, total ${m[3] ?? m[2]}`;
    if (m && name && /^Dodge\b/.test(m[1])) { const of = /\((.*)\)$/.exec(m[1])?.[1]?.replace(/\s*\(\d+ of \d+\)$/, ''); return `${name} ${m[4]} the Dodge Check${of ? ` against ${of}` : ''}, total ${m[3] ?? m[2]}`; }
    if (m && name) return `${name} ${m[4]} the ${/\bCheck\b/.test(m[1]) ? m[1].replace(/ \((.*)\)$/, ' for $1') : `${m[1]} Check`}, total ${m[3] ?? m[2]}`;
  }
  const x = a.point === 'react' ? s.srcs.find((y) => y.id === a.ctx.sid) : undefined, by = x && s.units[x.by]?.name;
  // A rule that joins somebody's attack: whose it is, and at whom, is half of the question.
  const joins = a.point === 'pick' ? s.srcs.find((y) => y.id === (a.ctx.c as { src?: number } | undefined)?.src && y.k === 'attack' && y.by !== a.u) : undefined;
  if (joins && s.units[joins.by] && joins.tg.length) return `${a.title}: ${s.units[joins.by].name} attacks ${list(joins.tg.map((u) => s.units[u]?.name).filter(Boolean) as string[])}`;
  if (/^Who rolls Initiative/.test(a.title)) return 'Whose INT and SPI count for Initiative?';
  if (/^Which party activates first/.test(a.title)) return 'Who activates first?';
  if (!x || !by || a.title !== x.name) return a.title;
  // Where friend and foe are hit together, the foes are named as such.
  const hit = [...new Set([...x.tg, ...x.aff])].filter((u) => u !== x.by && s.units[u]), mixed = hit.some((u) => s.units[u].side === a.side), to = list([...hit].sort((p, q) => Number(s.units[p].side !== a.side) - Number(s.units[q].side !== a.side)).map((u) => `${mixed && s.units[u].side !== a.side ? 'the enemy ' : ''}${s.units[u].name}`)), the = /^(wpn|itm|gear|shd)\./.test(x.ent ?? '') ? 'the ' : '';
  if (a.ctx.w === 'leave' || a.ctx.w === 'shift') return `${s.units[(a.ctx.mover as Uid) ?? x.by]?.name ?? by} walks out of reach`;
  return x.k === 'attack' ? `${by} attacks ${to || 'you'} with ${the}${x.name}` : (x.k === 'power' || x.k === 'scroll') ? `${by} casts ${x.name}${to ? ` at ${to}` : ''}` : `${by} uses ${x.name}${to ? ` on ${to}` : ''}`;
}
/** The whole log as plain text, for a screen reader's live region, the clipboard, and the test hook. */
export const plainLine = (l: Line): string => l.text.replace(/\*\*/g, '');
/** The end of an entry, because that is where it says what came of it, with the name of the one it is about. What Initiative came to stands first. */
export function outcome(l: Line, name = ''): string {
  // Which attack of the activation it is, matters less than the attack.
  const all = plainLine(l).split(/(?<=[.!?])\s+/).filter(Boolean), y = all.filter((z) => !/^It is their \w+ attack this activation\.$/.test(z)), x = y.length ? y : all;
  if (!x.length) return '';
  if (/^Initiative\b/.test(x[0])) return x[0];
  let i = x.length - 1, out = x[i];
  for (; i > 0 && out.length + x[i - 1].length < 84; i--) out = `${x[i - 1]} ${out}`;
  // What a blow took comes before the condition that came with it, and what follows stands after it while there is room.
  // Who dealt it stands in the sentence, and not before it: 'Orc takes 5 damage from Edric' is English, and 'Edric: Orc takes 5 damage' is a form.
  const dealt = (y: string): string => { if (!name || y.includes(name)) return y; const z = y.replace(/\b(takes \d+ (?:[a-z]+ )?damage)\b/, `$1 from ${name}`); return z !== y ? z : y.replace(/\b(is (?:Knocked Out|defeated))( and Prone)?\b/, (_, a: string, b?: string) => `${a} by ${name}${b ? ', and is Prone' : ''}`); };
  const blow = x.findLastIndex((y) => /\b(takes \d+ .*damage|is Knocked Out|is defeated|suffers a Wound)\b/.test(y));
  if (blow >= 0 && blow < i) {
    out = x.some((y) => /\bCritical Hit\.$/.test(y)) && x[blow].length < 72 ? `Critical Hit: ${x[blow]}` : dealt(x[blow]);
    for (let k = blow + 1; k < x.length && out.length + x[k].length < 88; k++) out += ` ${x[k]}`;
    return out;
  }
  // "They fail." says nothing without the one who made the Check. What follows from it says it better, and else their name does.
  const bare = /^They (fail|succeed)(, with a natural \d+)?\. ?/.exec(out);
  if (bare) {
    const rest = out.slice(bare[0].length), who = [...x.slice(0, i)].reverse().map((y) => /^(.+?) makes an? /.exec(y)?.[1]).find(Boolean) ?? name;
    out = rest && !/^(They|The attack)\b/.test(rest) ? rest : who ? `${who} ${bare[1]}s${bare[2] ?? ''}.${rest ? ` ${rest}` : ''}` : out;
  }
  // A roll without a name is somebody's roll, and a sentence that names somebody else needs no second name before it.
  const dice = /^(?:With (Advantage|Disadvantage), )?(\d+d\d+) = (.+)$/.exec(out);
  if (i > 0 && name && dice && !out.includes(name)) return `${name} rolls ${dice[1] ? `with ${dice[1]}, ` : ''}${dice[2]} = ${dice[3]}`;
  if (i > 0 && name && !out.includes(name) && dealt(out) !== out) out = dealt(out);
  // 'It is a Critical Hit' stands last when nothing came of it, and says whose it was.
  else if (i > 0 && name && /^It is a Critical (Hit|Cast)\.$/.test(out)) out = `${name} rolls ${out.slice(6)}`;
  // A sentence that begins with somebody else, and says what they do, has its subject already.
  else if (/^[A-Z][\w'-]*(?: (?:[A-Z][\w'-]*|of|the|\d+))* (?:makes|rolls|takes|loses|becomes|is|has|gains?|banks?|declares|resists|does not)\b/.test(out) && !/^(?:(?:They|It|This|Nobody)\b|The [a-z])/.test(out)) { /* It stands as it is. */ }
  else if (i > 0 && name && !out.includes(name) && !(bare && !out.startsWith('They')) && !/^[A-Z][\w'-]*(?: [A-Z][\w'-]*| \d+)* has AV \d+\.$/.test(out)) out = `${name}: ${out}`;
  // Two lines have room for so much. A reason, or a figure in brackets, gives way before the end of the sentence is lost.
  if (out.length > 88) out = out.replace(/,? (?:because|so that|which|where) [^.!?]*(?=[.!?])/g, '').replace(/ \([^)]*\)/g, '');
  return out;
}
