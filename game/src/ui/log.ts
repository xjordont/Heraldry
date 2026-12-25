// Turns events into the sentences of the manuscript's worked example (16403 to 16545). One entry tells one attack, Power, or
// other effect, and keeps the arithmetic and the rules that it came from. Pure.
import type { Ask, Ev, State, Uid } from '../engine/types.ts';
import { condName } from './stage.ts';

export interface SumDie { d: number; r: number; kept: boolean; was?: number; word?: string }
export interface Sum { label: string; dice: SumDie[]; /** '+3 STR', in order, with the rule each comes from. */ parts: { text: string; ent?: string }[]; total?: string }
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
const poss = (n: string): string => (/s$/.test(n) ? `${n}'` : `${n}'s`);
const ORDINAL = ['', 'first', 'second', 'third', 'fourth', 'fifth', 'sixth'];
const uids = (x: unknown): Uid[] => (Array.isArray(x) ? (x as Uid[]) : typeof x === 'number' && x >= 0 ? [x] : []);

/** What a note says. `u` stands for the name. */
const NOTES: Record<string, string> = {
  fails: '{u} cannot do that now, and the effect ends.', illegal: 'The target is no longer legal, so nothing happens.', helpless: '{u} cannot defend themself.', echo: 'The effect repeats.',
  noCrit: 'It cannot be a **Critical Hit**.', cancelled: 'It has no effect.', shaken: '{u} has **Disadvantage** on their next attack.', noheal: '{u} cannot be healed now.', dispelled: 'The effect ends.', noroom: 'There is no room, so nothing appears.', skipped: '{u} has nothing to do.',
  flees: '{u} moves away.',
};

type Found = { e: string; q: number; qual?: string[]; plus?: number };
export interface LogHooks { /** Name of an entry: 'cond.prone' to 'Prone'. */ name(ent: string): string }
export class Log {
  lines: Line[] = [];
  #id = 0;
  #src = -1;
  #act = 0;
  #hit = new Map<Uid, { n: number; types: string }>();
  #move: { u: Uid; mode: string; cost: number } | null = null;
  #h: LogHooks;
  constructor(h: LogHooks) { this.#h = h; }

  /** Adds one event. Returns true when the lines changed. Changed lines are new objects, so that a list can compare them. */
  add(e: Ev, s: State): boolean {
    const was = this.lines;
    this.#tell(e, s);
    return this.lines !== was;
  }
  /** Remembers this moment. The answer takes the log back to it, for undo. */
  mark(): () => void {
    const lines = this.lines, src = this.#src, act = this.#act, move = this.#move;
    return () => { this.lines = lines; this.#src = src; this.#act = act; this.#move = move; this.#hit.clear(); };
  }
  voice(ent: string, name: string, text: string): void { this.#open('voice', text, { name, ents: [ent] }); }
  #open(k: Line['k'], text: string, x: Partial<Line> = {}): void { this.lines = [...this.lines, { id: ++this.#id, k, text, sums: [], ents: [], ...x }]; }
  /** Goes on with the entry of this source, or opens one for it. */
  #say(e: Ev, text: string, x: { sum?: Sum; ents?: (string | undefined)[]; fresh?: boolean; u?: Uid; strong?: boolean } = {}): void {
    const last = this.lines[this.lines.length - 1], src = typeof e.src === 'number' ? e.src : this.#src;
    const ents = [...(x.ents ?? []), e.ent].filter((t): t is string => !!t);
    if (!last || last.k !== 'say' || x.fresh || (typeof e.src === 'number' && e.src !== this.#src)) {
      this.#src = src;
      this.#open('say', text, { u: x.u ?? e.u, sums: x.sum ? [x.sum] : [], ents: [...new Set(ents)], strong: x.strong });
      return;
    }
    const n: Line = { ...last, text: text ? `${last.text} ${text}`.trim() : last.text, sums: x.sum ? [...last.sums, x.sum] : last.sums, ents: [...new Set([...last.ents, ...ents])], strong: last.strong || x.strong };
    this.lines = [...this.lines.slice(0, -1), n];
  }
  #tell(e: Ev, s: State): void {
    const nm = (u: Uid | undefined): string => (u !== undefined && u >= 0 ? s.units[u]?.name ?? 'Someone' : 'Someone'), U = nm(e.u), at = (q: number): string => squareName(s.map.w, q), named = (e.name as string | undefined) ?? (e.ent ? this.#h.name(e.ent) : '');
    // Coins and finished items, under their printed names: '12c and **Masterwork Dagger**'.
    const party = s.parties[e.side as number]?.name ?? 'The party', loot = (n: number, l: Found[] = []): string => list([...(n || !l.length ? [`${n}c`] : []), ...l.map((x) => `${x.q > 1 ? `${x.q} × ` : ''}**${[...(x.qual ?? []), x.e].map((y) => this.#h.name(y)).join(' ')}**`)]);
    switch (e.t) {
      case 'game.start': this.#act = 0; return;
      case 'round.start': this.#act = 0; this.#src = -1; this.#open('round', `Round ${e.r}`); return;
      case 'phase': this.#act = 0; this.#src = -1; if (e.k !== 'end') this.#open('phase', e.k === 'monster' ? 'Monster Phase' : e.k === 'initiative' ? 'Initiative Phase' : 'Party Phase'); return;
      case 'initiative': {
        const parties = (x: number): string => s.parties[x]?.name ?? (x ? 'The rivals' : 'The party');
        if (e.mode === 'pve') this.#say(e, `**Initiative:** 1d20 = ${e.r}, ${sign(e.n)}, total ${e.total} against ${e.need}. ${e.first === 'monster' ? 'The Monsters act first.' : 'Your party acts first.'}`, { fresh: true, sum: { label: 'Initiative', dice: [{ d: 20, r: e.r, kept: true }], parts: [{ text: sign(e.n) }], total: `${e.total}` } });
        else {
          const rolls = e.rolls as { u: Uid; r: number; n: number; total: number }[];
          this.#say(e, `**Initiative** goes to the ${parties(e.winner)}${e.why ? `: ${e.why}` : ''}. ${rolls.map((r) => `${parties(s.units[r.u]?.side ?? 0)}: 1d20 = ${r.r}, ${sign(r.n)}, total ${r.total}.`).join(' ')}`, { fresh: true, u: rolls[0]?.u, sum: { label: 'Initiative', dice: rolls.map((r) => ({ d: 20, r: r.r, kept: true })), parts: [], total: rolls.map((r) => r.total).join(' to ') } });
        }
        return;
      }
      case 'pass': this.#say(e, `The turn passes from ${party}.`, { fresh: true }); return;
      case 'act.start': this.#src = -1; this.#move = null; if (!s.units[e.u!]?.mon) this.#open('act', `Activation ${++this.#act}: ${U}`, { u: e.u }); else if (e.assault !== undefined) this.#say(e, `**Relentless Assault:** ${U} activates again.`, { fresh: true }); return;
      case 'act.end': if (e.ap > 0 && s.units[e.u!]?.apMax) this.#say(e, `${U} keeps **${e.ap} AP** for Reactions.`, { fresh: true }); this.#src = -1; return;
      case 'action': {
        if (['move', 'shift', 'attack', 'power', 'scroll', 'interact', 'end'].includes(e.k)) return;
        const t = uids(e.tg).filter((u) => u !== e.u).map(nm);
        this.#say(e, `${U} uses **${e.name}**${t.length ? ` on ${list(t)}` : ''}.`, { fresh: true, ...(e.src === undefined ? {} : { u: e.u }) });
        return;
      }
      case 'move.start': this.#move = { u: e.u!, mode: e.mode, cost: 0 }; return;
      case 'step': if (this.#move?.u === e.u) this.#move!.cost += (e.cost as number) ?? 0; return;
      case 'move.end': {
        const m = this.#move;
        this.#move = null;
        if (!m || m.u !== e.u || e.sq === e.from) return;
        this.#say(e, `${U} ${({ shift: '**Shifts**', fly: 'flies', swim: 'swims' } as Record<string, string>)[m.mode] ?? 'moves'} ${HALF(m.cost)} to ${at(e.sq)}.${e.why && e.why !== 'done' ? ` They stop there: ${e.why}.` : ''}`, { fresh: true });
        return;
      }
      case 'teleport': case 'place': if (e.obj !== undefined) { if (e.sq >= 0 && e.kind !== 'loot' && e.kind !== 'entry') this.#say(e, `The ${named} is placed at ${at(e.sq)}.`); return; } if (e.how === 'setup' || (e.how === 'deploy' && s.units[e.u as number]?.side === 2)) return; if (e.sq >= 0) this.#say(e, e.t === 'teleport' ? `${U} **Teleports** to ${at(e.sq)}.` : e.how === 'raised' ? `${U} returns to life at ${at(e.sq)}.` : e.how === 'swallowed' ? `${U} comes free at ${at(e.sq)}.` : `${U} is placed at ${at(e.sq)}.`); return;
      case 'forced': if (e.path?.length) this.#say(e, `${U} is ${({ push: 'pushed', pull: 'pulled', slide: 'moved' } as Record<string, string>)[e.k] ?? 'moved'} ${e.path.length}" to ${at(e.sq)}.`); return;
      case 'collision': this.#say(e, `${U} hits ${typeof e.with === 'number' && e.with >= 0 ? nm(e.with) : 'something solid'}: a **Collision**.`); return;
      case 'fall': this.#say(e, `${U} falls ${e.n}".`); return;
      case 'attack': {
        const t = uids(e.tg).map(nm), natural = !/^(wpn|itm|gear|shd)\./.test(e.ent ?? ''), what = `${natural ? '' : 'the '}**${e.name}**`;
        const nth = e.nth > 1 && !e.reflex && !e.free && !s.units[e.u!]?.mon ? ` It is their ${ORDINAL[e.nth] ?? `${e.nth}th`} attack this activation.` : '';
        this.#say(e, e.reflex ? `${U} makes a **Reflex Attack** against ${list(t)} with ${what}.` : e.sweep ? `${U} **Sweeps** with ${what} at ${list(t)}.` : e.cleave ? `${U} **Cleaves** into ${list(t)}.` : `${U} attacks ${list(t)} with ${what}.${nth}`, { fresh: true });
        return;
      }
      case 'damage.roll': {
        const dice = (e.dice ?? []) as { d: number; r: number; type: string; k: string; kept?: boolean; was?: number; why?: string }[], base = dice.filter((x) => x.k === 'base'), more = dice.filter((x) => x.k !== 'base');
        const sum: Sum = {
          label: `${e.name ?? 'Damage'}, damage`, total: `${e.total}`,
          dice: dice.map((x) => ({ d: x.d, r: x.r, kept: x.kept !== false, ...(x.was !== undefined ? { was: x.was } : {}), word: x.k === 'explode' ? 'explodes' : x.k === 'bonus' ? x.why ?? x.type : x.why })),
          parts: [...((e.flat ?? []) as { n: number; type: string; why?: string }[]).map((f) => ({ text: `${sign(f.n)} ${f.why ?? f.type}` })), ...((e.adv ?? []) as string[]).map((w) => ({ text: `Advantage: ${w}` })), ...((e.dis ?? []) as string[]).map((w) => ({ text: `Disadvantage: ${w}` }))],
        };
        const kept = base.filter((x) => x.kept !== false), lost = base.length > kept.length, sides = kept[0]?.d ?? base[0]?.d;
        const adv = (e.adv?.length ?? 0) > 0, dis = (e.dis?.length ?? 0) > 0, how = lost ? (adv ? 'With **Advantage**, ' : 'With **Disadvantage**, ') : adv && dis ? '**Advantage** and **Disadvantage** cancel. ' : '';
        const same = kept.every((x) => x.d === sides), roll = !base.length ? '' : lost ? `${kept.length}d${sides} = ${list(base.map((x) => `${x.r}`))}, keep ${list(kept.map((x) => `${x.r}`))}` : same ? `${kept.length}d${sides} = ${kept.map((x) => x.r).join(' + ')}` : kept.map((x) => `d${x.d} = ${x.r}`).join(', ');
        const plus = [...((e.flat ?? []) as { n: number; type: string; why?: string }[]).filter((f) => f.n).map((f) => `, ${sign(f.n)}${f.why && /^(STR|DEX|INT|SPI)$/.test(f.why) ? ` ${f.why}` : ''}`)].join('');
        const extra = more.length ? `, ${more.map((x) => (x.k === 'explode' ? `explodes for ${x.r}` : `${x.r} ${x.type}`)).join(', ')}` : '';
        if (e.tm) { this.#say(e, `${how}${roll}: a **Total Miss**.`, { sum }); return; }
        this.#say(e, `${how}${roll}${plus}${extra}, total ${e.total}.${e.crit ? ' It is a **Critical Hit**.' : ''}`, { sum });
        return;
      }
      case 'av': {
        const rolls = (e.rolls ?? []) as { d: number; r: number; why?: string; was?: number }[], parts = (e.parts ?? []) as { n: number; why: string; ent?: string }[];
        const sum: Sum = { label: `${U}, AV`, dice: rolls.map((r) => ({ d: r.d, r: r.r, kept: true, ...(r.was !== undefined ? { was: r.was } : {}), word: r.why })), parts: parts.map((p) => ({ text: `${sign(p.n)} ${p.why}`, ent: p.ent })), total: `${e.n}` };
        if (!e.full && !rolls.length) return;
        const cut = e.n < e.full ? ` ${list((e.why ?? []) as string[]) || 'The attack'} leaves AV ${e.n}.` : '';
        this.#say(e, rolls.length ? `${poss(U)} ${rolls[0].why || 'armour'} rolls ${rolls.map((r) => `d${r.d} = ${r.r}`).join(', ')}${rolls.reduce((n, r) => n + r.r, 0) === e.full ? '' : `, for AV ${e.full}`}.${cut}` : `${U} has **AV** ${e.full}.${cut}`, { sum, ents: parts.map((p) => p.ent) });
        return;
      }
      case 'damage': {
        const types = [...new Set(((e.parts ?? []) as { type: string; n: number }[]).filter((p) => p.n > 0).map((p) => p.type))];
        const odd = ((e.parts ?? []) as { type: string; mult?: number }[]).filter((p) => p.mult !== undefined && p.mult !== 1).map((p) => `${p.mult === 0 ? '**Immune**' : p.mult! < 1 ? '**Resistant**' : '**Vulnerable**'} to ${p.type}`);
        if (odd.length) this.#say(e, `${U} is ${list(odd)}.`);
        if (e.n > 0) { this.#hit.set(e.u!, { n: e.n, types: types.length === 1 ? `${types[0]} ` : '' }); return; }
        this.#say(e, `${U} takes no damage.`);
        return;
      }
      case 'hploss': {
        const h = this.#hit.get(e.u!);
        this.#hit.delete(e.u!);
        const what = h ? `takes ${h.n} ${h.types}damage` : `loses ${e.n} HP${named ? ` to **${named}**` : ''}`;
        this.#say(e, e.n > 0 ? `${U} ${what} and falls from ${e.was} HP to ${e.now} HP.` : h ? `${U} ${what}, and loses no HP.` : '', { strong: e.now === 0, sum: h ? undefined : { label: named || 'HP loss', dice: [], parts: [{ text: `-${e.n} HP` }], total: `${e.now} HP` } });
        return;
      }
      case 'thp': if (e.now > e.was) this.#say(e, `${U} gains ${e.now - e.was} **Temporary HP**.`); else if (e.now < e.was) this.#say(e, e.why ? `${U} loses ${e.was - e.now} **Temporary HP** (${e.why}).` : `**Temporary HP** takes ${e.was - e.now} of it.`); return;
      case 'heal': this.#say(e, e.n > 0 ? `${U} heals ${e.n} HP and rises from ${e.was} HP to ${e.now} HP.` : `${U} is at full HP already.`); return;
      case 'check': {
        const ok = e.ok ? (e.crit ? 'They succeed, with a natural 20.' : 'They succeed.') : e.fumble ? 'They fail, with a natural 1.' : 'They fail.';
        if (e.mon) { this.#say(e, `${U} ${e.ok ? 'resists it' : 'does not resist it'}.`); return; }
        const d = (e.d ?? []) as number[], parts = (e.parts ?? []) as { n: number; why: string; ent?: string }[], ab = e.ab ? `**${e.ab} Check**` : `**${named || 'Check'}**`;
        const what = e.kind === 'dodge' ? '**Dodge**' : e.kind === 'cast' ? '**Casting Check**' : ab, word = d.length > 1 ? `With ${(e.adv as string[] | undefined)?.length ? '**Advantage**' : '**Disadvantage**'}, ` : '';
        const sum: Sum = { label: `${U}, ${what.replace(/\*/g, '')}`, dice: d.map((r, i) => ({ d: 20, r, kept: i === d.indexOf(e.nat) })), parts: parts.map((p) => ({ text: `${sign(p.n)} ${p.why}`, ent: p.ent })), total: `${e.total} against ${e.tn ?? 12}` };
        this.#say(e, `${U} makes a ${what}: ${word}1d20 = ${d.length > 1 ? `${d.join(' and ')}, keep ${e.nat}` : e.nat}, ${parts.length ? parts.map((p) => `${sign(p.n)} ${p.why}`).join(', ') : sign(e.mod ?? 0)}, total ${e.total}. ${ok}`, { sum, ents: parts.map((p) => p.ent) });
        return;
      }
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
      case 'cast.result': if (e.crit) this.#say(e, 'It is a **Critical Cast**.'); else if (!e.ok) this.#say(e, 'The Power fails.'); return;
      case 'backlash': this.#say(e, `**Backlash:** ${named}.`, { strong: true }); return;
      case 'blood': this.#say(e, `**Blood Price:** ${U} loses ${e.n} HP.`); return;
      case 'cond': this.#say(e, `${U} becomes **${condName(e.c)}**${e.d ? ` (d${e.d})` : ''}.`, { ents: [`cond.${String(e.c).replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}`] }); return;
      case 'cond.end': if (s.units[e.u!]?.at === 'in' && e.c !== 'knockedOut') this.#say(e, `${U} is no longer **${condName(e.c)}**.`); return;
      case 'rule': if (named) this.#say(e, `**${named}** now affects ${U}.`); return;
      case 'zone': if (named) this.#say(e, `**${named}** covers ${e.cells?.length ?? 0} square${e.cells?.length === 1 ? '' : 's'}.`); return;
      case 'zone.end': case 'rule.end': if (named) this.#say(e, `**${named}** ends.`); return;
      case 'ko': this.#say(e, `${U} is **Knocked Out**.`, { strong: true }); return;
      case 'wound': this.#say(e, e.was > e.n ? `${U} loses ${e.was - e.n === 1 ? 'a **Wound**' : `${e.was - e.n} **Wounds**`}, and has ${e.n}.` : `${U} suffers a **Wound**, and has ${e.n}.`, { strong: true }); return;
      case 'injury': this.#say(e, `**Lingering Injury:** 1d20 = ${e.nat}, ${named || 'no lasting harm'}.`, { strong: true }); return;
      case 'death': this.#say(e, `${U} dies.`, { strong: true }); return;
      case 'defeat': this.#say(e, `${U} is defeated${e.cv ? `, worth ${e.cv}c` : ''}.`, { strong: true }); return;
      case 'remove': if (e.how === 'swallowed') this.#say(e, `${U} is swallowed by ${nm(e.by!)}.`, { strong: true }); return;
      case 'summon': this.#say(e, `**${named}** appears at ${at(e.sq)}.`); return;
      case 'wake': this.#say(e, `${list(uids(e.units).map(nm)) || `Monster Group ${e.g}`} ${uids(e.units).length === 1 ? 'wakes' : 'wake'}${e.why ? `: ${e.why}` : ''}.`, { fresh: true, u: uids(e.units)[0], strong: true }); return;
      case 'interact': this.#say(e, `${U} uses **Interact** on the ${s.objs[e.obj]?.name ?? named}.`, { fresh: true }); return;
      case 'pickup': this.#say(e, `${U} picks up the ${named}.`); return;
      case 'drop': this.#say(e, `${U} drops the ${named} at ${at(e.sq)}.`); return;
      case 'coins': this.#say(e, `${party} ${e.banked ? 'banks' : 'gains'} ${loot(e.n, e.items)}${e.banked ? ' at once' : ''}${e.why ? `: ${e.why}` : ''}.`); return;
      case 'item': if (e.k === 'used' && named) this.#say(e, `${U} uses **${named}**.`); else if (e.k === 'gained' && named) this.#say(e, `${U} gains **${named}**.`); return;
      case 'extract': this.#say(e, `${U} leaves the battlefield safely.`, { fresh: true }); return;
      case 'clock': case 'weather': case 'reinforce': case 'scenario': case 'claim': case 'secret': case 'question': { const t = (e.text as string | undefined) ?? (named ? `**${named}**` : ''); if (t) this.#say(e, /[.!?]$/.test(t) ? t : `${t}.`, { fresh: true, strong: e.t === 'reinforce' || e.t === 'clock' }); return; }
      case 'note': {
        if (String(e.k).startsWith('treasure')) return this.#treasure(e, party, loot);
        const t = e.k === 'text' || e.k === 'choice' ? (e.text as string | undefined) : e.k === 'immune' ? `${U} is **Immune**${e.c ? ` to **${condName(e.c)}**` : ''}.` : e.k === 'redirect' ? `The attack turns to ${nm(e.to)} instead.` : e.k === 'reduced' ? `${e.why ?? 'A Reaction'} takes ${e.n} from the damage.` : NOTES[e.k as string]?.replace('{u}', U); if (t) this.#say(e, /[.!?]$/.test(t) ? t : `${t}.`); return;
      }
      case 'game.over': this.#open('phase', 'The battle is over'); if (e.why) this.#say(e, /[.]$/.test(e.why) ? e.why : `${e.why}.`, { fresh: true, u: undefined }); return;
      default:
    }
  }
  /** One Treasure roll (7.6), and why a result about a Legendary Artifact did not stand (3475, 3476). */
  #treasure(e: Ev, party: string, loot: (n: number, l?: Found[]) => string): void {
    if (e.k === 'treasureHalf') { this.#say(e, `${party} controls **${this.#h.name(e.e)}** already, so half its list price, ${e.n}c, takes its place.`); return; }
    if (e.k === 'treasureInstead') { this.#say(e, `${party} may find only 1 **Legendary Artifact** in an adventure, so the item comes from the ${e.name} table.`); return; }
    const d = e.dice as number[], adv = e.mode === 'adv', two = d.length > 1, again = e.k === 'treasureAgain', find = again ? '' : loot(e.coins, e.items);
    const sum: Sum = { label: `Treasure roll, Tier ${e.tier}`, dice: d.map((r, i) => ({ d: 100, r, kept: i === d.indexOf(e.r) })), parts: [{ text: String(e.result).replace(/\*/g, '') }], total: again ? 'Rolled again' : find.replace(/\*/g, '') };
    const then = !again ? `It gives ${find}.` : e.why === 'owned' ? `It gives **${this.#h.name(e.e)}**, which ${party} controls already, so the whole result is rolled again.` : `It gives another **Legendary Artifact**, and ${party} may find only 1 in an adventure, so the whole result is rolled again.`;
    this.#say(e, `**Treasure roll**, Tier ${e.tier}: ${two ? `with ${adv ? '**Advantage**' : '**Disadvantage**'}, ` : ''}1d100 = ${two ? `${d.join(' and ')}, keep ${e.r}` : e.r}. ${then}`, { sum });
  }
}
/** The heading of a question. The engine names a Reaction after what is happening: say who does it, and to whom. */
export function heading(a: Ask, s: State): string {
  const x = a.point === 'react' ? s.srcs.find((y) => y.id === a.ctx.sid) : undefined, by = x && s.units[x.by]?.name;
  if (!x || !by || a.title !== x.name) return a.title;
  const to = list([...new Set([...x.tg, ...x.aff])].filter((u) => u !== x.by).map((u) => s.units[u]?.name).filter(Boolean) as string[]), the = /^(wpn|itm|gear|shd)\./.test(x.ent ?? '') ? 'the ' : '';
  if (a.ctx.w === 'leave' || a.ctx.w === 'shift') return `${s.units[(a.ctx.mover as Uid) ?? x.by]?.name ?? by} leaves melee`;
  return x.k === 'attack' ? `${by} attacks ${to || 'you'} with ${the}${x.name}` : (x.k === 'power' || x.k === 'scroll') ? `${by} casts ${x.name}${to ? ` at ${to}` : ''}` : `${by} uses ${x.name}${to ? ` on ${to}` : ''}`;
}
/** The whole log as plain text, for a screen reader's live region, the clipboard, and the test hook. */
export const plainLine = (l: Line): string => l.text.replace(/\*\*/g, '');
