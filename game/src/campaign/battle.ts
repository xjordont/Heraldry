// Phase 2 (11.2.2): the battle as a value. battleOf() says what is played, and report() takes the finished battle back.
import type { BattleSetup, HirelingRecord, Lasting, Start } from '../engine/api.ts';
import { C } from '../engine/content.ts';
import { copyData } from '../engine/clone.ts';
import { newGame } from '../engine/index.ts';
import { aplOf } from '../engine/setup.ts';
import type { GameOptions, Json, Side, State, Unit } from '../engine/types.ts';
import { SCN } from '../scenarios/registry.ts';
import { defOps, Illegal, inject, K, NotBuilt, WAIT, type Stepped } from './core.ts';
import { COMMAND, crewFacts } from './crew.ts';
import { rolloff } from './expedition.ts';
import { finaleWords } from './finale.ts';
import { perks } from './perks.ts';
import { contractFacts } from './town.ts';
import type { Account, Campaign, CarriedOut, From, Gear, HeroEnd, LastingFor, Next, Party, Result, SideEnd } from './types.ts';

export interface Battle { opts: GameOptions; setup: BattleSetup }
const ORDER: From[] = ['lasting', 'town', 'perk', 'journey', 'event'];
/** 15299: everyone is at full strength first, then the Journey counts, and then the Expedition Event. */
const effects = (k: K, p: Party): Next[] => [...p.next, ...perks(k, p.side).flatMap(({ id, x }) => (x.battle?.(k, p.side) ?? []).map((y): Next => ({ ent: id, from: 'perk', x: y })))].sort((a, b) => ORDER.indexOf(a.from) - ORDER.indexOf(b.from));
const known = (r: string, ent: string): string => { if (!C.rules.has(r)) throw new NotBuilt(`The rule "${r}" of ${ent}`); return r; };

/** What one party begins with, for the engine. */
function starts(k: K, p: Party, all: readonly Next[]): Start[] {
  const crew = k.crew(p.side), at = (id?: string): number => crew.findIndex((m) => m.hero.id === id), out: Start[] = [{ k: 'rule', r: known('rule.11-1-5.recover-gear', '11.1.5') }];
  // Luck goes 1 above the maximum and no further (15264), a point that a rule keeps for itself included (15313). How far everybody is from it.
  const held = crew.map(() => 0), luck = (u: number, n: number): number => { const was = held[u]; held[u] = n > 0 ? Math.max(was, Math.min(1, was + n)) : was + n; return held[u] - was; };
  crew.forEach((m, u) => {
    for (const x of m.marks) out.push({ k: 'rule', u, r: known(x.r, x.name), ...(x.v ? { v: x.v } : {}) });
    if (m.injuryMod) out.push({ k: 'injury', u, n: m.injuryMod });
  });
  for (const b of p.boons) { const u = at(b.hero); if (!b.hero || u >= 0) out.push({ k: 'rule', ...(b.hero ? { u } : {}), r: known(b.r, b.ent) }); }
  for (const g of p.goods) if (g.r && at(g.hero) >= 0) out.push({ k: 'rule', u: at(g.hero), r: known(g.r, g.ent) });
  for (const g of p.goods) if (g.luck && at(g.hero) >= 0) { const n = luck(at(g.hero), g.luck); if (n) out.push({ k: 'luck', u: at(g.hero), n }); }
  for (const n of all) {
    const x = n.x, u = at(n.hero);
    // Whoever stays at home takes nothing of it along.
    if (n.hero && u < 0) continue;
    if (x.k === 'hp') out.push({ k: 'hp', u, n: x.n as number });
    else if (x.k === 'luck') { const d = luck(u, x.n as number); if (d) out.push({ k: 'luck', u, n: d }); }
    else if (x.k === 'rule' && !x.all && x.v?.luck && !luck(u, x.v.luck)) continue;
    else if (x.k === 'cond') out.push({ ...x, u, ent: n.ent });
    else if (x.k === 'rule') out.push({ k: 'rule', ...(x.all ? {} : { u }), r: known(x.r, n.ent), ...(x.v ? { v: x.v } : {}) });
    else if (x.k === 'global') out.push({ k: 'global', r: known(x.r, n.ent) });
  }
  return out;
}
/** The battle that this campaign is waiting for. The same campaign always gives the same battle. */
export function battleOf(c: Campaign): Battle {
  if (c.ask?.k !== 'battle' || !c.adv) throw new Illegal('No battle is due.');
  return made(c);
}
function made(c: Campaign): Battle {
  // 15842: a Finale has exactly one support Group, whatever a Journey adds elsewhere (15326). 15833: its South edge is the party's choice, and not that of a Setup Roll-off (15363).
  const v = c.adv!, k = new K(c), all = c.parties.map((p) => effects(k, p)), more = v.finale ? 0 : all.flat().reduce((n, x) => n + (x.x.k === 'groups' ? x.x.n : 0), 0), facts: Record<string, Json> = {};
  // One entry for each fact of a party: [{ side, hero?, ent, n?, v? }], or { rolloff: side }.
  const auto = rolloff(c.parties);
  if (auto >= 0) facts.rolloff = auto;
  const crew = crewFacts(k);
  if (crew.length) facts.crew = crew;
  all.forEach((l, side) => { for (const n of l) if (n.x.k === 'fact' && !(v.finale && n.x.key === 'noWinner') && !(n.hero && !c.parties[side].active.includes(n.hero))) ((facts[n.x.key] ??= []) as Json[]).push({ side, ent: n.ent, ...(n.hero ? { hero: n.hero } : {}), ...(n.x.n !== undefined ? { n: n.x.n } : {}), ...(n.x.v !== undefined ? { v: n.x.v } : {}) }); });
  return {
    opts: { seed: v.seed, mode: k.rival ? 'pvpve' : 'pve', profile: 'core', scenario: v.scenario, size: v.size, variants: [...c.variants, ...finaleWords(v), ...(more ? [`groups:${more}`] : [])], ...(v.weather ? { weather: v.weather } : {}) },
    setup: {
      parties: c.parties.map((p, i) => {
        const crew = k.crew(p.side), lead = crew.findIndex((m) => m.hero.id === p.leader), here = new Set(p.active);
        return {
          side: p.side as 0 | 1, name: p.name, heroes: crew.map((m) => copyData(m.hero)), hirelings: p.hirelings.filter((x) => here.has(p.command[x.id])).map((x): HirelingRecord => copyData(x)),
          // 2028: when the Party Leader stays at home, the battle asks who speaks for them.
          ...(lead >= 0 ? { leader: lead } : {}),
          owned: [...p.storage, ...p.heroes.filter((m) => !here.has(m.hero.id)).flatMap((m) => m.hero.items)].filter((x) => x.e.startsWith('itm.')).map((x) => x.e),
          start: [...starts(k, p, all[i]), ...(Object.keys(p.command).length ? [{ k: 'global' as const, r: known(COMMAND, '11.2.5') }] : [])],
        };
      }),
      ...(Object.keys(facts).length ? { carried: facts } : {}),
    },
  };
}
/**
 * The board of the adventure as it is known before anyone is deployed (15523), or null while its Core Scenario is not in this build. The Secondary Objectives,
 * the map, and the Monsters come from the seed, so that they are those of the battle. Whatever the parties are asked about its setup is answered for them.
 * Only in a Secondary Objective Draft do the parties decide which objectives there are, and so nobody knows them yet.
 */
export function boardOf(c: Campaign): State | null {
  if (!c.adv || !SCN.scenarios.has(c.adv.scenario) || c.variants.includes('draft')) return null;
  const b = made(c);
  return newGame({ ...b.opts, variants: [...(b.opts.variants ?? []), 'auto-setup'] }, b.setup).state;
}

/* -------------------------------------------------------------- the report */

/** An item after a battle: what was only for that battle is taken off it. */
function clean(it: Gear, out: boolean): Gear | null {
  const { coat: _1, coat2: _2, out: _3, spent: _4, from, was, ...x } = it as Gear & Record<string, unknown>;
  // 15171: recovered gear is secured only if whoever recovered it extracts.
  // The personal issue of a dead recruit is gone in any case (15237).
  // What was found in this adventure comes home with the find, if it is banked (R-54).
  if (x.q <= 0 || x.loot || (from && (!out || x.issue))) return null;
  if (was) { delete x.qual; delete x.plus; }
  // Plain JSON: a key without a value would be gone after the next save.
  return { ...x, ...(was?.qual ? { qual: was.qual } : {}), ...(was?.plus !== undefined ? { plus: was.plus } : {}) } as Gear;
}
/** Is a reward of this kind the party's to keep (14848 to 14853)? As `settle` in src/scenarios/judge.ts. */
export function keeps(c: Pick<Campaign, 'mode'>, r: { grade: string; winner: number }, side: Side, kind = 'other'): boolean {
  if (kind === 'mark') return true;
  if (c.mode === 'rival') return r.grade !== 'conceded' || r.winner === side;
  return r.grade === 'major' || r.grade === 'costly' || (r.grade === 'withdrawal' && (kind === 'loot' || kind === 'objective'));
}
/** Did this Hero use a rule in this battle that works once in an adventure? Its uses are counted under its own path, for the Hero or for the party (`ledger` in src/engine/query.ts). */
const spent = (s: State, u: Unit, r: string): boolean => [...Object.keys(u.used).map((k) => ['adventure:', k]), ...Object.keys((s.scen.$party ?? {}) as Record<string, Json>).map((k) => [`${u.side}:party:`, k])].some(([a, k]) => k === `${a}${r}` || k.startsWith(`${a}${r}#`));
/** Reads what the campaign needs from a finished battle. */
export function read(c: Campaign, s: State, died: Readonly<Record<string, number>> = {}): Result {
  const o = s.over!, d = (o.detail ?? {}) as { accounts?: ({ coins: number; cut: number; lines: Account[] } | null)[]; lasting?: { u: number; rule: string; v?: Record<string, number> }[]; facts?: Record<string, Json> };
  const id = (u: Unit): string => u.key.slice(u.key.indexOf(':') + 1), all = (s.scen.lasting ?? []) as unknown as Lasting[];
  const sides = c.parties.map((p): SideEnd => {
    const mine = s.units.filter((u) => u.side === p.side), a = d.accounts?.[p.side];
    return {
      coins: a?.coins ?? 0, cut: a?.cut ?? 0, lines: copyData(a?.lines ?? []),
      heroes: mine.filter((u) => u.key.startsWith('hero:')).map((u): HeroEnd => ({
        id: id(u), at: u.at, hp: u.hp, nrg: u.nrg, luck: u.luck, wounds: u.wounds, injuries: [...u.injuries], items: u.items.map((it) => clean(it as Gear, u.at === 'escaped')).filter((x) => x !== null), injuryMod: Number(u.x?.injuryMod ?? 0), sq: u.sq, ...(died[id(u)] ? { died: died[id(u)] } : {}),
        used: [...p.boons.filter((b) => (!b.hero || b.hero === id(u)) && spent(s, u, b.r)).map((b) => b.r), ...p.goods.filter((x) => x.r && x.hero === id(u) && spent(s, u, x.r)).map((x) => x.r!)],
        marks: (d.lasting ?? []).filter((x) => x.u === u.id).map((x) => ({ r: x.rule, ...(x.v ? { v: { ...x.v } } : {}) })),
      })),
      // 15293: a Hireling at 0 HP is gone. One who only left the battlefield is not (3252).
      slain: mine.filter((u) => u.key.startsWith('hire:') && (u.at === 'dead' || u.hp <= 0)).map(id),
      lasting: all.filter((x) => x.side === p.side && keeps(c, o, p.side, x.kind)).map(({ side: _, u, ...x }): LastingFor => ({ ...copyData(x), ...(u !== undefined ? { hero: id(s.units[u]) } : {}) })),
    };
  });
  // Loot from chests is treasure, and no objective (14850). The names are those of EXITS.go in src/scenarios/objects.ts.
  const carried = s.objs.filter((x) => x.x?.out && x.kind !== 'loot').map((x): CarriedOut => ({ side: Number(x.owner), name: x.name, key: x.key, n: x.cv ?? 0, ent: x.x!.sec ? String(x.x!.sec) : s.opts.scenario }));
  return { grade: o.grade, winner: o.winner, why: o.why, round: s.round, sides, facts: { ...copyData(d.facts ?? {}), contract: contractFacts(c, s) as unknown as Json, ...(carried.length ? { carried: carried as unknown as Json } : {}), secondaries: copyData((d as { secondaries?: Json }).secondaries ?? []) } };
}
/** Takes the finished battle back. The campaign goes on with the Aftermath. `died`: the round in which each Hero died, by id, for the memorial. */
export function report(c: Campaign, s: State, died: Readonly<Record<string, number>> = {}): Stepped {
  if (c.ask?.k !== 'battle' || !c.adv) throw new Illegal('No battle is due.');
  if (!s.over) throw new Illegal('The battle is not over.');
  const keys = c.parties.flatMap((p) => p.active.map((id) => `hero:${id}`)), here = new Set(s.units.map((u) => u.key));
  if (s.opts.seed !== c.adv.seed || s.opts.scenario !== c.adv.scenario || keys.some((x) => !here.has(x))) throw new Illegal('That is the battle of another adventure.');
  return inject(c, (k) => { k.c.adv!.result = read(k.c, s, died); });
}
defOps({
  battle(k) {
    const v = k.c.adv!;
    if (v.result) return;
    if (aplOf(k.crew(0).map((m) => m.hero.lvl)) !== v.apl[0]) throw new Error('The Active Party changed after the APL was fixed');
    k.put({ k: 'battle', key: 'battle', side: 0, at: 'battle', title: k.name(v.scenario), ent: v.scenario, options: [] });
    return WAIT;
  },
});
