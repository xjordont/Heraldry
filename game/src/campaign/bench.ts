// A campaign in a few words, with scripted dice, and with battles that are over at once: for tests and simulations. docs/CAMPAIGN.md shows it.
import type { HeroRecord } from '../engine/api.ts';
import { copyData } from '../engine/clone.ts';
import { emptyState, parties } from '../engine/setup.ts';
import type { Json, State, Unit } from '../engine/types.ts';
import { printed } from '../setup/heroes.ts';
import { battleOf, report } from './battle.ts';
import { advance, DB, fallback, inject, newCampaign, OPS } from './core.ts';
import { blank } from './outcomes.ts';
import type { Answer, Campaign, CampEv, Out, Roll } from './types.ts';

/** Heroes h1, h2, ... of these Levels, without any items. */
export const heroes = (...lvl: number[]): HeroRecord[] => lvl.map((n, i) => ({ ...printed(DB, 'hero.basic.ironscar'), id: `h${i + 1}`, name: ['Ash', 'Birch', 'Cedar', 'Dogwood', 'Elm', 'Fir', 'Gorse', 'Hazel'][i], lvl: n, items: [] }));

export class Camp {
  c: Campaign; ev: CampEv[] = [];
  constructor(c: Campaign) { this.c = c; }
  /** A campaign with these Heroes, at the first question of its first adventure. `dice`: from the first roll on. */
  static at(mode: 'solo' | 'rival', lvl: number[] = [1, 1, 1, 1], f?: (c: Campaign) => void, ...dice: Roll[]): Camp {
    const c = newCampaign({ seed: 7, mode, size: Math.min(4, lvl.length) }).state;
    c.parties.forEach((p, s) => { p.heroes = heroes(...lvl).map((hero) => ({ hero: { ...hero, id: s ? hero.id.replace('h', 'r') : hero.id }, joined: 0, done: 0, marks: [] })); p.leader = p.heroes[0].hero.id; p.coins = 20; });
    f?.(c);
    if (dice.length) c.script = dice;
    c.stack = [{ op: 'phase', v: { id: 'expedition' } }]; c.ask = null;
    return new Camp(c).run(() => {});
  }
  get q() { return this.c.ask!; }
  p(side = 0) { return this.c.parties[side]; }
  m(id: string) { return this.c.parties.flatMap((p) => p.heroes).find((m) => m.hero.id === id)!; }
  took(r: { state: Campaign; events: CampEv[] }): this { this.c = r.state; this.ev.push(...r.events); return this; }
  /** Changes the campaign behind the question that is open. */
  set(f: (c: Campaign) => void): this { this.c = copyData(this.c); f(this.c); return this; }
  run(f: Parameters<typeof inject>[1]): this { return this.took(inject(this.c, f)); }
  say(...a: Answer[]): this { for (const x of a) this.took(advance(this.c, x)); return this; }
  /** Chooses the Active Party of a side. With nobody to leave out there is no such question. */
  go(...ids: string[]): this { return this.c.ask?.at === 'party' ? this.say(ids) : this; }
  /** The next rolls: die, face, and a word of the reason. Any other roll fails the test. */
  dice(...r: Roll[]): this { return this.set((c) => { c.script = [...(c.script ?? []).slice(c.at ?? 0), ...r]; c.at = 0; }); }
  free(): this { return this.set((c) => { delete c.script; delete c.at; }); }
  get left(): number { return (this.c.script?.length ?? 0) - (this.c.at ?? 0); }
  /** Safe answers until this question is open: 'battle', 'town.act', 'party'. */
  to(at: string, side?: number): this {
    for (let i = 0; i < 400; i++) { if (this.c.over || !this.c.ask) break; if (this.q.at === at && (side === undefined || this.q.side === side)) return this; if (this.q.k === 'battle') this.win(); else this.say(fallback(this.c)); }
    throw new Error(`The campaign never asks "${at}": ${this.c.over?.why ?? this.c.ask?.at}`);
  }
  /** The battle that is due, on an empty board, as the engine begins it. */
  state(): State {
    const b = battleOf(this.c), s = emptyState(b.opts, blank());
    parties(s, b.setup);
    s.units.forEach((u, i) => { u.at = 'in'; u.sq = i * 3; });
    s.round = 4;
    return s;
  }
  /** Ends it without playing it. `f` says what happened to whom; `lines` is what was secured. */
  win(f: (u: (id: string) => Unit, s: State) => void = () => {}, o: { grade?: string; winner?: 0 | 1 | -1; lines?: { why: string; n: number; kept?: boolean; items?: { e: string; q: number }[]; kind?: string; ent?: string }[]; cut?: number} = {}): this {
    const s = this.state(), rival = this.c.mode === 'rival';
    f((id) => s.units.find((u) => u.key === `hero:${id}` || u.key === `hire:${id}`)!, s);
    const lines = (o.lines ?? []).map((l) => ({ kept: true, ...l })), coins = lines.reduce((n, l) => n + (l.kept ? l.n : 0), 0) - (o.cut ?? 0);
    s.over = { winner: o.winner ?? 0, grade: o.grade ?? (rival ? 'win' : 'major'), why: 'test', coins: [coins, 0], detail: { accounts: [{ coins, cut: o.cut ?? 0, items: [], lines }, null], secondaries: [], round: 4 } as unknown as Json };
    return this.took(report(this.c, s));
  }
  /** Runs one list of outcomes in place of whatever is open. Its questions come first. */
  outs(l: Out[], ent = 'jny.greenmark.10', side = 0): this {
    OPS['test:rest'] ??= (k) => { k.put({ k: 'pick', key: 'x', side: 0, at: 'rest', title: 'rest', options: [{ id: 'none', label: 'none' }] }); return false; };
    return this.run((k) => { k.c.stack.push({ op: 'test:rest', v: { side } }); k.push('outs', { side, l, ent, from: 'journey', that: null, i: 0 }); });
  }
  sum(side = 0): number { return this.c.log.reduce((n, e) => n + (e.side === side && e.k === 'coins' ? e.n! : 0), 0); }
}
/** What the ledger of this campaign cannot account for: Coins, Wounds, and numbers out of their bounds. For Heroes who began without Wounds, and an empty list if all is well. */
export function audit(c: Campaign): string[] {
  const out: string[] = [], sum = (k: 'coins' | 'wound', f: (e: Campaign['log'][0]) => boolean): number => c.log.reduce((n, e) => n + (e.k === k && f(e) ? e.n! : 0), 0);
  for (const p of c.parties) {
    if (sum('coins', (e) => e.side === p.side) !== p.coins || p.coins < 0) out.push(`${p.name}: ${p.coins}c, and the ledger says ${sum('coins', (e) => e.side === p.side)}c`);
    for (const m of p.heroes) if (sum('wound', (e) => e.hero === m.hero.id) !== m.hero.wounds) out.push(`${m.hero.name}: ${m.hero.wounds} Wounds`);
    if (p.heroes.length > 8 || p.hirelings.length > 8) out.push(`${p.name}: too many on the roster`);
  }
  for (const e of c.log) if (!e.why || (e.ent && e.line === undefined)) out.push(`No source: ${JSON.stringify(e)}`);
  return out;
}
