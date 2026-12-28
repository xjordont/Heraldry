// What a battle is about, in the book's own words: before it, during it with what has been done so far, and after it. It decides nothing:
// the engine's own judge says who won, and what each side takes home.
import type { Db } from '../data/load.ts';
import type { Obj, Side, State, Unit } from '../engine/types.ts';
import { account, leavingEnds, wayOpen, progress, SCN, T } from '../scenarios/index.ts';
import { half, objectiveMet, reckoned, secondaryDone, type Line } from '../scenarios/judge.ts';
import type { Style } from '../setup/party.ts';
import type { Briefing } from '../ui/session.ts';
import { does, plenty, plural, squareName, the } from '../ui/log.ts';
import type { Deed } from './deeds.ts';
import { profileOf, type Plan, type RivalLevel } from './plan.ts';
import { styled, STYLED, wayOf } from './rival.ts';
import { duties, plainly, ROLE_OF, rolesIn, scenarioApl, type Here } from './terms.ts';
import { contractDone, contractMet } from '../campaign/town.ts';
import { itemName } from '../setup/create.ts';
import { priceOf } from '../scenarios/data.ts';
import { isFinale, KEEPS, LAST, LOST, more, task } from './tasks.ts';
import { clockFact, clockLine, secondFacts, secondLine, wayOut } from './ways.ts';

type Block = { label: string; text: string; line: number };
type Printed = { id: string; name: string; blocks: Block[]; monsters?: unknown[]; size?: [number, number]; solo?: { text?: string; clock?: string } };
/** The scenario as the book prints it. */
export function printedOf(db: Db, id: string): Printed | undefined {
  const raw = db.raw as unknown as Record<string, Printed[]>;
  return raw.quickplay.find((x) => x.id === id) ?? raw.scenarios.find((x) => x.id === id) ?? finaleOf(raw['triumph-objectives'], id);
}
/** An objective of the Triumph Finale, with its last lines under the labels of a scenario. Some name a step of theirs 'Failure' too, before that. */
function finaleOf(l: readonly Printed[] | undefined, id: string): Printed | undefined {
  const x = l?.find((y) => y.id === id), part = (label: string, as: string): Block[] => { const b = x!.blocks.filter((y) => y.label === label).at(-1); return b ? [{ ...b, label: as }] : []; };
  return x && { id, name: x.name, blocks: [...part('Victory', 'Solo/Co-op Objective'), ...part('Failure', 'Failure')] };
}
const block = (p: Printed | undefined, ...labels: string[]): Block | undefined => { for (const l of labels) { const b = p?.blocks.find((x) => x.label === l); if (b) return b; } return undefined; };
const rule = (db: Db, id: string): string => { const l = (db.raw as unknown as { rules: { id: string; lines?: [number, number] }[] }).rules, e = l.find((x) => x.id === id); try { return e ? db.textOf(e as never) : ''; } catch { return ''; } };

/** The last round of a scenario, or 0 when it has no round limit, as most of the Triumph Finale (15875). */
export const roundsOf = (scenario: string): number => { const n = SCN.scenarios.get(scenario)?.rounds ?? 8; return Number.isFinite(n) ? n : 0; };
export interface Fact { k: 'win' | 'lose' | 'rounds' | 'exits' | 'tie' | 'clock' | 'contract' | 'second'; head: string; /** Markdown of the book, or a plain sentence of ours. */ text: string; /** Line of the manuscript. */ line?: number }
/** Who reads the terms of a plan, before the battle and in it. */
export const hereOf = (plan: Plan, s?: State): Here => { const roles = (s?.scen.roles ?? []) as string[]; return { mode: plan.mode, size: s?.opts.size ?? plan.size, apl: s?.apl || scenarioApl(plan.parties.map((p) => p.heroes)), names: plan.parties.map((p) => p.name), ...(roles[0] && roles[1] ? { roles } : {}) }; };
/** What each role has to do, where a scenario has two (11082). */
export const dutiesOf = (db: Db, scenario: string, at: Here): ReturnType<typeof duties> => duties(block(printedOf(db, scenario), 'Primary Objective')?.text ?? '', scenario, at);
/** What wins, what loses, the round limit, and the exits. `at`: with every number worked out for this party. */
export function facts(db: Db, scenario: string, mode: Plan['mode'], at?: Here): Fact[] {
  const p = printedOf(db, scenario), def = SCN.scenarios.get(scenario), out: Fact[] = [], core = profileOf(scenario) === 'core', pve = mode === 'pve';
  const put = (k: Fact['k'], head: string, b: Block | undefined | string): void => { if (typeof b === 'string') { if (b) out.push({ k, head, text: b }); } else if (b) out.push({ k, head, text: b.text, line: b.line }); };
  if (pve) {
    put('win', 'What wins', block(p, 'Solo/Co-op Objective'));
    // "The allied side immediately loses if:" and its list (10.5.10).
    const t = rule(db, 'rule.10-5-10'), i = t.indexOf('The allied side immediately loses if:');
    const own = block(p, 'Failure');
    // Most of the ten objectives refer to the defeat of the Finale as a whole (15875): it is said here.
    const all = db.codex.find((b) => b.t === 'p' && b.x.startsWith('**Defeat:** The party immediately loses if all Heroes')), defeat = all?.t === 'p' ? all.x.replace('**Defeat:** ', '').split('. ')[0] : '';
    if (own) put('lose', 'What loses', { ...own, text: own.text.replace(/The party loses only through the defeat conditions in \*\*Triumph Success and Failure\*\*/, defeat || '$&') });
    else if (i >= 0) {
      // No Core Scenario prints a fail condition of its own. What the list leaves out is the last round (14773).
      const l = t.slice(i, t.indexOf('If the allied side does not', i)).trim(), last = roundsOf(scenario);
      put('lose', 'What loses', at ? `${l.replace('The allied side immediately loses if:', 'Your party loses if:').replace("the scenario's Pressure Clock reaches", 'the Pressure Clock reaches').replace(/,?\n- or a scenario-specific fail condition is met\.?/, last ? `,\n- or Round ${last} ends before the objective is complete and enough Heroes have left.` : '.')}` : l);
    }
    const c = def?.clock ? (db.raw as unknown as { clocks: { id: string; name: string; trigger: string; escalation: string; threshold: string; mitigation: string }[] }).clocks.find((x) => x.id === def.clock) : undefined;
    if (c) put('clock', `Pressure Clock: ${c.name}`, clockFact(c));
  } else {
    put('win', 'What wins', block(p, 'Victory Conditions', 'Winning'));
    if (!core) put('lose', 'What to look out for', block(p, 'Dropping Treasure', 'Teaching Knockouts'));
    put('tie', 'If it is a tie', block(p, 'Tiebreaker'));
  }
  const last = roundsOf(scenario);
  put('rounds', 'Round limit', last ? `**${last}** rounds.` : 'There is no round limit.');
  const way = block(p, 'Extraction', 'Escape Conditions'), solo = pve ? block(p, 'Solo/Co-op Objective')?.text ?? '' : '';
  // 14777: a route that the solo objective states takes the place of the Escape Conditions. Those of a role that is not played say nothing here.
  if (!at || !pve || !/battlefield edge|through the Gateway|through that edge/.test(solo)) put('exits', 'The way out', way);
  if (pve && isFinale(scenario)) put('lose', 'If the party leaves early', `If the last Hero who can still leaves before the objective is complete, ${LOST}. The Finale knows no **Withdrawal**, and conceding it is a **Defeat** as well.`);
  else if (pve) put('lose', 'If the party leaves early', `If the last Hero who can still leaves before the objective is complete, the adventure ends as a **Withdrawal**. ${KEEPS.withdrawal.replace('A **Withdrawal**', 'It')}`);
  return at ? out.map((x) => ({ ...x, text: plainly(x.text, scenario, at) || 'Nobody has to leave the battlefield.' })).map((x) => (x.k === 'exits' && /^None in competitive play\.?$/.test(x.text) ? { ...x, text: 'Nobody has to leave the battlefield.' } : x)) : out;
}
/** The one line that says what to do. */
export function aim(db: Db, scenario: string, mode: Plan['mode'], at?: Here): string {
  const r = rolesIn(scenario, at), own = r?.mine && at ? dutiesOf(db, scenario, at).find((x) => x.whose !== 'theirs') : undefined;
  if (own) return own.text;
  if (r && at) return r.how === 'd2' ? `Each party gets one of two roles by the roll of a die in the setup: **${r.names[0]}** or **${r.names[1]}**.` : `In the setup, each party chooses one of two roles in secret: **${r.names[0]}** or **${r.names[1]}**.`;
  const p = printedOf(db, scenario), b = (mode === 'pve' ? block(p, 'Solo/Co-op Objective') : undefined) ?? block(p, 'Primary Objective');
  return plainly(b?.text ?? 'Leave with more **Coin Value** than the other side.', scenario, at);
}

/** The first thing to do, short enough for one line of a phone. 'Harvest and extract' stays whole, because the first verb alone has no object. */
export const inShort = (text: string): string => (text.replace(/\*\*/g, '').replace(/^Use [^.]*? objective\.\s*/, '').split(/,| (?:placed|available) after scaling| as defined| via | through | off the |(?<=\s\S+) and (?=extract)|[.](?:\s|$)/)[0]).replace('the contents of ', '').replace('at least half of the', 'half of the').replace('a majority of the', 'most of the').trim();

/* -------------------------------------------------------------- during play */

const plain = (t: string): string => t.replace(/\*\*/g, '');
const list = (a: string[]): string => (a.length < 2 ? a[0] ?? '' : a.length === 2 ? `${a[0]} and ${a[1]}` : `${a.slice(0, -1).join(', ')}, and ${a[a.length - 1]}`);
/** Where every prize is now. */
function prizes(s: State): string {
  const all = s.objs.filter((o) => o.x?.primary && (o.kind === 'objective' || o.cv !== undefined) && !/^fake/.test(String(o.key ?? '')));
  // 17675: nobody knows yet which marker is the real one.
  const blind = all.filter((o) => o.x?.unid && !o.gone && o.held < 0), l = blind.length > 1 ? all.filter((o) => !blind.includes(o)) : all;
  if (blind.length > 1) return [`One of ${blind.length} markers is the ${blind[0].name}: ${list(blind.map((o) => squareName(s.map.w, o.sq)))}. A failed INT Check to identify one removes it as a fake.`, ...(l.length ? [prizes({ ...s, objs: s.objs.filter((o) => !blind.includes(o)) } as State)] : [])].join(' ');
  // Several of one name that lie about, or are gone, have one sentence.
  const by = new Map<string, Obj[]>(), kind = (o: Obj): string => o.name.replace(/ \d+$/, '');
  l.forEach((o) => { const k = o.x?.out || (o.held >= 0 && !o.gone) ? `o${o.id}` : `${o.gone ? 'gone' : 'lies'} ${kind(o)}`; by.set(k, [...(by.get(k) ?? []), o]); });
  return [...by.values()].slice(0, 4).map((q) => {
    const o = q[0], n = q.length, all = plural(kind(o));
    if (o.x?.out) return `${s.parties[o.owner as number]?.name ?? 'Someone'} took ${the(o.name)}.`;
    if (o.gone) return n > 1 ? `${n} ${all} are gone.` : `${does(o.name, 'is', 'are')} gone.`;
    if (o.held >= 0) return `${s.units[o.held].name} carries ${the(o.name)}.`;
    return n > 1 ? `The ${all} lie at ${list(q.map((x) => squareName(s.map.w, x.sq)))}.` : `${does(o.name, 'lies', 'lie')} at ${squareName(s.map.w, o.sq)}.`;
  }).join(' ');
}
function clockOf(db: Db, s: State): Briefing['clock'] {
  const id = s.scen.clock as string | undefined;
  if (!id) return undefined;
  const c = (db.raw as unknown as { clocks: { id: string; name: string; from?: number; threshold: string }[] }).clocks.find((x) => x.id === id), last = SCN.scenarios.get(s.opts.scenario)?.rounds ?? 8;
  if (!c) return undefined;
  const of = id === 'clock.ritual' ? 6 : id === 'clock.collapse' ? last - 3 : 8, now = id === 'clock.ritual' ? Number(s.scen.ritual ?? 0) : id === 'clock.collapse' ? s.zones.filter((z) => z.r === 'fx.clock.rubble').length : 0;
  // Pursuit has a value of its own, which is no count of rounds (14796), and Swarm asks how many Groups are Awake (14794).
  if (id === 'clock.pursuit') { const n = Number(s.scen.pursuit ?? 0); return { name: c.name, now: n, of: last - 3, short: `Pursuit ${n}`, text: clockLine(id, s), ent: id }; }
  if (id === 'clock.swarm') { const l = s.groups.filter((g) => g.units.some((u) => ['in', 'burrowed', 'swallowed'].includes(s.units[u].at) && !s.units[u].still)), n = l.filter((g) => g.awake).length; return { name: c.name, now: n, of: l.length, short: l.length ? `Swarm: ${n} of ${l.length} Awake` : 'Swarm: no Monsters', text: clockLine(id, s), ent: id }; }
  return { name: c.name, now, of, text: clockLine(id, s), ent: id };
}
/** 15530: at least 1 Hero has to come out for any term. One of the three says so itself. */
const mustLeave = (t: string): string => (/at least \**1\** Hero/.test(t) ? '' : ' At least 1 Hero has to come out.');
/** The terms of this one adventure, once its map is known: the way out as a side of the map, and the Secondary Objectives in full. */
export function known(db: Db, s: State, f: Fact[], at: Here): Fact[] {
  const way = wayOut(s), bold = `On this map: ${way.replace(/(?:the (?:north|south|east|west)|any) edge|the Sealed Gateway at [A-Z]+\d+(?: to [A-Z]+\d+)?/g, '**$&**')}.`, i = f.findIndex((x) => x.k === 'exits'), second = secondFacts(db, s, at);
  const out = !way ? f : i >= 0 ? f.map((x, k) => (k === i && !/^(?:Nobody has to leave|None\b)/.test(x.text) ? { ...x, text: `${x.text}\n\n${bold}` } : x)) : at.mode === 'pvpve' ? f : [...f, { k: 'exits' as const, head: 'The way out', text: bold }], j = out.findIndex((x) => x.k === 'win') + 1;
  return [...out.slice(0, j), ...second, ...out.slice(j)];
}
/** A side contract among the terms: what it demands, and what it pays. */
export const contractFact = (x: { name: string; text: string; pay: number } | undefined | null): Fact[] => (x ? [{ k: 'contract', head: `Side contract: ${x.name}`, text: `${x.text}${mustLeave(x.text)} It pays **${x.pay} Coins**, and changes nothing about who wins.` }] : []);
/** What a side contract says once its task is done, and nobody has come out yet (15530). */
const DID: Record<string, string> = { survey: 'The survey is made.', monster: 'A Monster Group is defeated.' };
/** What the objective asks for as a whole, where no count speaks of it: only for whoever has that role. */
const WHOLE: Record<string, string> = { 'scn.ashlands-5': 'Theft', 'scn.greenmark-6': 'Theft', 'scn.undermarches-5': 'Seekers of Darkness' };
const whole = (s: State, mine?: string): string => (s.opts.mode === 'pve' || (WHOLE[s.opts.scenario] && WHOLE[s.opts.scenario] !== mine) ? '' : task(s, ''));
/** The panel beside the map, and the report when it is over. */
export function briefing(db: Db, s: State, plan: Plan, deeds: readonly Deed[]): Briefing {
  const p = printedOf(db, plan.scenario), pve = plan.mode === 'pve', rows = [...progress(s), ...more(s)], sec = ((s.scen.sec ?? []) as string[]);
  const at = hereOf(plan, s), roles = rolesIn(plan.scenario, at), todo = dutiesOf(db, plan.scenario, at), goal = (text: string): string => plain(text).replace(/\.$/, ''),
    // An aim that is a list (13131): its first point is the goal, and the others stand beneath it.
    points = plain(aim(db, plan.scenario, plan.mode, at)).split(/\n+/).map((x) => x.replace(/^- /, '')), us = s.parties[0]?.name ?? 'Your party', them = s.parties[1]?.name ?? 'The rivals';
  const goals: Briefing['goals'] = [{ name: roles?.mine ? `Your role: ${roles.mine}` : goal(points[0]), ...(s.phase === 'setup' && !roles?.mine && points.length < 2 ? {} : { text: [roles?.mine ? todo.find((x) => x.whose !== 'theirs')?.text : points.slice(1).join(' '), s.phase === 'setup' ? '' : prizes(s), !roles || roles.mine !== roles.theirs ? whole(s, roles?.mine) : whole(s)].filter(Boolean).join(' ') || undefined }), ...(s.over ? { done: objectiveMet(s, 0) } : {}) }];
  // Coin Value stands with the coins, so its rows would say the same twice.
  const own: Briefing['goals'] = [], other: Briefing['goals'] = [];
  // The role that solo play leaves out has no counts either (12843), and how many Heroes have to leave is one goal, not two.
  const idle = pve ? [...(block(p, 'Solo/Co-op Objective')?.text ?? '').matchAll(/\*\*([^*]+)\*\* objective is not used/g)].map((x) => x[1]) : [], left = pve ? rows.find((r) => r.label === 'Heroes extracted') : undefined;
  // What to do for it, once: beside the party's own count, or beside that of the rivals where only they have one.
  const told = new Set<string>(), say = (label: string, side: Side | undefined, n?: number): { text?: string } => { const t = side === 1 && rows.some((r) => r.label === label && r.side === 0) || told.has(label) ? '' : task(s, label); told.add(label); const l = [n === undefined ? '' : t ? `Now ${n}.` : String(n), t].filter(Boolean).join(' '); return l ? { text: l } : {}; };
  for (const r of rows) if (r !== left && !idle.includes(ROLE_OF[r.label]) && (r.of !== undefined || !/^(Coin Value|Score)$/.test(r.label))) {
    // A count that belongs to a role belongs to whoever has it.
    const role = r.side === undefined && roles?.mine ? ROLE_OF[r.label] : undefined, side = r.side ?? (role && role === roles!.theirs && role !== roles!.mine ? 1 : role && role === roles!.mine && role !== roles!.theirs ? 0 : undefined);
    (side === 1 ? other : own).push({ name: side === undefined || pve ? r.label : `${r.label}, ${side ? them : us}`, /* Nothing is won before it stands on the map, and until then nobody can count it. */ ...(s.phase !== 'setup' ? { now: r.n, of: r.of, ...(r.of !== undefined && r.n >= r.of ? { done: true } : {}) } : r.of ? { now: 0, of: r.of } : {}), ...(side === 0 || side === 1 ? { side } : {}), ...say(r.label, side, r.of === undefined ? r.n : undefined) });
  }
  goals.push(...own);
  if (roles?.mine) goals.push({ name: `${them}: ${roles.theirs}`, side: 1, text: roles.mine === roles.theirs ? 'They have the same role as you.' : todo.find((x) => x.whose === 'theirs')?.text });
  goals.push(...other);
  if (pve) { const heroes = s.parties[0]?.heroes ?? [], out = left?.n ?? heroes.filter((u) => s.units[u].at === 'escaped').length, way = wayOut(s), need = left?.of ?? (SCN.scenarios.get(plan.scenario)?.judge.out === 'one' ? 1 : half(heroes.length)); goals.push({ name: need === 1 ? 'A Hero leaves the battlefield' : `${need} Heroes leave the battlefield`, now: out, of: need, done: out >= need, ...(way ? { text: `By ${way}.` } : {}) }); }
  for (const id of sec) { const e = (T.secondary.get(s.map.climate) ?? []).find((x) => x.id === id); goals.push({ name: e?.name ?? 'Secondary Objective', text: secondLine(db, s, id, at), ent: id, now: secondaryDone(s, id) ? 1 : 0, of: 1, done: secondaryDone(s, id), secondary: true }); }
  const deal = plan.camp?.contract;
  if (deal) { const done = contractMet(plan.mode === 'pvpve', s, 0, deal.id), half1 = !done && contractDone(plan.mode === 'pvpve', s, 0, deal.id); goals.push({ name: `Side contract: ${deal.name}`, text: half1 ? `${DID[deal.id] ?? 'The task is done.'} Only one thing is left: at least 1 Hero has to come out. It pays ${deal.pay}c.` : `${plain(deal.text)}${mustLeave(deal.text)} It pays ${deal.pay}c.`, now: done ? 1 : 0, of: 1, done, secondary: true }); }
  const w = (T.weather.get(s.map.climate) ?? []).find((x) => x.id === s.scen.wea);
  return {
    ent: plan.scenario, facts: [...known(db, s, facts(db, plan.scenario, plan.mode, at), at), ...contractFact(deal)], name: p?.name ?? 'Battle', ...(pve ? { aim: inShort(aim(db, plan.scenario, plan.mode, at)) } : {}), rounds: roundsOf(plan.scenario), goals, clock: clockOf(db, s), ...(w ? { weather: { name: w.name, text: plain(w.effect), ent: w.id } } : {}),
    coins: pve ? [account(s, 0)] : [account(s, 0), account(s, 1)], ...(s.over ? { report: report(db, s, plan, deeds, facts(db, plan.scenario, plan.mode, at).find((x) => x.k === 'tie')?.text, (facts(db, plan.scenario, plan.mode, at).find((x) => x.k === 'win')?.text ?? '').split(/(?<=[.!?])\s+/).findLast((x) => /\b(?:most|highest)\b[^.]*\bwins/.test(x))?.replace(/^\s*- /, '') ?? '') } : {}),
  };
}

/* ------------------------------------------------------------------ after it */

export const LEVEL: Record<RivalLevel, string> = { recruit: 'Recruit', veteran: 'Veteran', captain: 'Captain', warlord: 'Warlord' };
export const STYLE: Record<Style, { name: string; does: string }> = {
  coinhounds: { name: 'Coinhounds', does: 'They go for the prize, take what lies on the way, and leave early.' },
  'wolf-pack': { name: 'Wolf Pack', does: 'They pick one target, and stay on it until it falls.' },
  shieldwall: { name: 'Shieldwall', does: 'They keep AP for Reactions, stand together, and hold their ground.' },
  skirmishers: { name: 'Skirmishers', does: 'They keep their distance, shoot from Cover, and wait for a mistake.' },
  'carrion-crows': { name: 'Carrion Crows', does: 'They let the Monsters do the work, and steal the prize late.' },
  hexers: { name: 'Hexers', does: 'They weaken their enemies with conditions and areas, and keep them from the prize.' },
};
const GRADE: Record<string, string> = { major: 'Major Victory', costly: 'Costly Victory', withdrawal: 'Withdrawal', catastrophe: 'Catastrophe', draw: 'A draw' };
const inRound = (r: number): string => (r > 0 ? ` in Round ${r}` : '');
type Books = ({ lines: Line[]; cut?: number } | null)[] | undefined;
const booksOf = (s: State): Books => (s.over!.detail as { accounts?: Books } | undefined)?.accounts;
/** One line of the count: Coins, or a looted item at its list price (3458). */
interface Row { why: string; n: number; cv?: true; item?: true; /** Pieces. */ q?: number }
const looted = (x: Row): string => `${(x.q ?? 1) > 1 ? `${x.q} × ` : ''}${x.why}`;
/** What a party has kept, line by line, as the battle counts Coin Value. */
function rowsOf(db: Db, s: State, side: 0 | 1): Row[] {
  return (booksOf(s)?.[side]?.lines ?? []).filter((l) => l.kept).flatMap((l): Row[] => {
    const own = (l.items ?? []).map((it): Row => ({ why: itemName(db, it as never), n: priceOf(it) * it.q, item: true, q: it.q })).filter((x) => x.n), worth = l.worth ?? 0;
    const things: Row[] = !worth ? [] : own.reduce((n, x) => n + x.n, 0) === worth ? own : [{ why: own.length ? list(own.map(looted)) : l.why, n: worth, item: true }];
    return [...(l.n ? [{ why: l.why, n: l.n, ...(l.kind === 'cv' ? { cv: true as const } : {}) }] : []), ...things];
  });
}
/** What the items of a party come to at their list prices. */
const itemsOf = (s: State, side: 0 | 1): number => (booksOf(s)?.[side]?.lines ?? []).reduce((n, l) => n + (l.kept ? l.worth ?? 0 : 0), 0);
/** The Coin Value that each party finished with, as the battle screen shows it: its Coins, and its items. */
const sums = (s: State): [number, number] => [s.over!.coins[0] + itemsOf(s, 0), s.over!.coins[1] + itemsOf(s, 1)];
/** The rows of a table: Monsters of one kind together, and so is all that has one reason. `strip`: 'Goblin 2' is a Goblin, for the rivals also in other lines. */
function tally(l: Row[], strip: boolean): (Row & { q: number })[] {
  const by = new Map<string, Row & { q: number }>();
  for (const x of l) { const why = !x.item && (x.cv || strip) ? x.why.replace(/ \d+$/, '') : x.why, k = `${x.cv ? 'cv' : x.item ? 'item' : ''}|${why}`, y = by.get(k) ?? { ...x, why, n: 0, q: 0 }; y.n += x.n; y.q += x.q ?? 1; by.set(k, y); }
  return [...by.values()];
}
const cell = (x: Row & { q: number }): { n: number; why: string; item?: true } => ({ n: x.n, why: x.cv ? `${x.q} × ${x.why}, defeated` : x.item ? `${looted(x)}, at the list price` : x.why, ...(x.item ? { item: true as const } : {}) });
/** Why nobody won: what the tiebreaker looked at, and that it found both level. */
function level(s: State, plan: Plan, tie: string | undefined, rule: string): string {
  const o = s.over!, sum = sums(s), both = sum[0] === sum[1] ? `Both have ${sum[0]}c` : 'Neither came out ahead', up = [0, 1].map((x) => s.units.filter((u) => u.side === x && u.kind === 'hero' && u.hp > 0 && (u.at === 'in' || u.at === 'escaped')).length);
  // The two scenarios that a new player meets first are told in full (16262, 17657).
  if (plan.scenario === 'scn.learn-1' && up[0] === up[1]) return `${both}, nobody held the **Dispatch Satchel** at the end, and each side has ${up[0] === 1 ? '1 surviving Hero' : `${up[0]} surviving Heroes`}: so this is a draw.`;
  if (plan.scenario === 'scn.basic-1') return `${both}, and neither party left with the **Strongbox**, which would have broken the tie: so this is a draw.`;
  // What a party finished with is not what every scenario compares (14013).
  if (sum[0] !== sum[1]) {
    const r = reckoned(s), out = [0, 1].map((x) => s.units.filter((u) => u.side === x && u.kind === 'hero' && u.at === 'escaped').length), way = /escape/i.test(rule), nm = (x: 0 | 1): string => s.parties[x]?.name ?? '';
    const why = way && !out[0] && !out[1] ? `No Hero of either party escaped, so their Coin Value decides. By that count both have ${Math.max(0, r?.total[0] ?? 0)}c` : way ? `${nm(0)} got ${out[0]} out, and ${nm(1)} ${out[1]}. By that count both have ${Math.max(0, r?.total[0] ?? 0)}c` : `By that count both have ${Math.max(0, r?.total[0] ?? 0)}c`;
    return `Those Coins are kept, but they do not decide this scenario.${rule ? ` ${rule}` : ''} ${why}, and the tiebreaker finds them level${tie ? `: ${tie[0].toLowerCase()}${tie.slice(1)}` : '.'} So this is a draw.`;
  }
  return `${both}, and the tiebreaker finds them level too${tie ? `: ${tie[0].toLowerCase()}${tie.slice(1)}` : '.'}`;
}
/** What decided when both sides had the same, in the two scenarios that a new player meets first (16262, 17657), and elsewhere the words of the Tiebreaker. */
function broken(s: State, plan: Plan, tie: string | undefined): string {
  const w = s.over!.winner as 0 | 1, nm = (x: 0 | 1): string => s.parties[x]?.name ?? (x ? 'The rivals' : 'Your party'), both = `Both sides have ${sums(s)[0]}c`;
  if (plan.scenario === 'scn.learn-1') {
    const o = s.objs.find((x) => x.name === 'Dispatch Satchel'), had = o && o.held >= 0 ? s.units[o.held] : undefined, up = ([0, 1] as const).map((x) => s.units.filter((u) => u.side === x && u.kind === 'hero' && u.hp > 0 && (u.at === 'in' || u.at === 'escaped')).length);
    if (had && had.side === w) return `${both}. **${had.name}** of ${nm(w)} was carrying the **Dispatch Satchel** when Round ${s.round} ended, and at equal Coins that wins the game.`;
    if (up[w] > up[1 - w]) return `${both}, and nobody was carrying the **Dispatch Satchel** at the end. ${nm(w)} won with more surviving Heroes, ${up[w]} against ${up[1 - w]}.`;
  }
  if (plan.scenario === 'scn.basic-1') return `${both}. ${nm(w)} carried the **Strongbox** off the battlefield, and at equal Coins that wins the battle.`;
  return `${both}, and ${nm(w)} came out ahead on the tiebreaker${tie ? `: ${tie[0].toLowerCase()}${tie.slice(1)}` : '.'}`;
}
/** What each side has to show, when the winner carried nothing off: Coins for defeated Monsters are the most of it, and the prize may still lie there. */
function earned(db: Db, s: State, w: 0 | 1): string {
  const of = (x: 0 | 1): Row[] => rowsOf(db, s, x), slew = (x: 0 | 1): number => of(x).filter((l) => l.cv).length, l = of(w), rest = l.filter((y) => !y.cv), n = (k: number): string => `${k} defeated ${k === 1 ? 'Monster' : 'Monsters'}`, nm = (x: 0 | 1): string => s.parties[x]?.name ?? '';
  if (!l.length) return '';
  const all = rest.length ? list([...(slew(w) ? [`${l.filter((y) => y.cv).reduce((a, y) => a + y.n, 0)}c for ${n(slew(w))}`] : []), ...tally(rest, false).map((y) => `${y.n}c for ${y.item ? `the looted ${looted(y)}` : y.why}`)]) : n(slew(w));
  const box = s.objs.find((o) => o.x?.strongbox && !o.gone && !o.x?.out);
  return `${rest.some((y) => y.item) ? 'Their Coin Value' : 'Their Coins'} ${rest.length && !rest.some((y) => y.item) ? 'are' : 'came from'} ${all}${slew(w) || slew((1 - w) as 0 | 1) ? `, and ${nm((1 - w) as 0 | 1)} defeated ${slew(w) ? slew((1 - w) as 0 | 1) || 'none' : `${slew((1 - w) as 0 | 1)} ${slew((1 - w) as 0 | 1) === 1 ? 'Monster' : 'Monsters'}`}` : ''}.${box ? ` Nobody carried the **${box.name}** off the battlefield, so it counted for nobody.` : ''}`;
}
/** What somebody left with, each thing with its article: "the Strongbox and the Satchel", "the Strongbox and 2 Satchels". */
function prizesOf(s: State, name: string): string {
  const l = s.objs.some((o) => o.name === name) ? [name] : name.split(' and ');
  return list([...new Set(l)].map((x) => { const n = l.filter((y) => y === x).length; return n > 1 ? `${n} ${plural(x)}` : the(x); }));
}
function report(db: Db, s: State, plan: Plan, deeds: readonly Deed[], tie?: string, rule = ''): NonNullable<Briefing['report']> {
  const o = s.over!, pve = plan.mode === 'pve', nm = (u: number | undefined): string => (u !== undefined && u >= 0 ? s.units[u]?.name ?? 'Someone' : 'Someone'), lines: string[] = [];
  const last = pve && isFinale(plan.scenario), sum = sums(s), items = [itemsOf(s, 0), itemsOf(s, 1)], grade = (last ? undefined : GRADE[o.grade]) ?? (o.winner === 0 ? 'Victory' : o.winner === 1 || last ? 'Defeat' : 'A draw');
  // Coin Value is Coins and items (3458). Where there are items, both parts are said.
  const has = (x: 0 | 1): string => `**${sum[x]}c**${items[x] ? ` (${o.coins[x]}c in Coins, and ${items[x]}c in items)` : ''}`;
  if (!pve && o.grade !== 'conceded') lines.push(`${s.parties[0]?.name} finished with ${has(0)}, and ${s.parties[1]?.name} with ${has(1)}.${items[0] || items[1] ? ' A looted item counts toward Coin Value at its list price.' : ''}`);
  // Who did the most, from the damage that the engine counts.
  const dealt = new Map<number, number>(), took = new Map<number, number>();
  for (const k in s.damage) { const [a, b] = k.split('>').map(Number); if (a >= 0) dealt.set(a, (dealt.get(a) ?? 0) + s.damage[k]); took.set(b, (took.get(b) ?? 0) + s.damage[k]); }
  const ours = s.units.filter((u) => u.side === 0 && u.kind === 'hero'), most = (m: Map<number, number>): Unit | undefined => [...ours].sort((a, b) => (m.get(b.id) ?? 0) - (m.get(a.id) ?? 0)).find((u) => (m.get(u.id) ?? 0) > 0);
  if (last) lines.push(LAST[o.winner === 0 ? 'won' : 'lost']);
  else if (pve && KEEPS[o.grade]) lines.push(KEEPS[o.grade]);
  const hit = most(dealt), hurt = most(took);
  if (hit) lines.push(hurt && hurt.id !== hit.id ? `${hit.name} dealt the most damage of your party, ${dealt.get(hit.id)}, and ${hurt.name} took the most, ${took.get(hurt.id)}.` : `${hit.name} dealt ${dealt.get(hit.id)} damage, the most of your party${hurt ? `, and took ${took.get(hit.id)}` : ''}.`);
  if (!pve && o.winner === -1 && o.grade !== 'conceded') lines.push(level(s, plan, tie, rule));
  const mine = deeds.filter((d) => d.side === 0), theirs = deeds.filter((d) => d.side === 1);
  const took1 = (l: Deed[]): string[] => l.filter((d) => d.k === 'left' && d.name).map((d) => `${nm(d.u)} left with ${prizesOf(s, String(d.name))}${inRound(d.r)}`);
  const out = took1(mine);
  // Said with the result already, when the party won.
  const tells = !pve && o.winner !== -1 && o.grade !== 'conceded';
  if (out.length && !(tells && o.winner === 0)) lines.push(`${list(out)}.`);
  const cause = (d: Deed): string => (d.by !== undefined && d.by >= 0 && d.by !== d.u ? ` by ${nm(d.by)}` : d.of ? ` by ${/^[A-Z]/.test(d.of) ? d.of : `the ${d.of}`}` : '');
  // Whoever fell more than once has one sentence for all of it, and not the same words again.
  const fell = (l: Deed[]): string[] => [...new Set(l.filter((d) => d.k === 'fell').map((d) => d.u))].flatMap((u): string[] => {
    const all = l.filter((d) => d.k === 'fell' && d.u === u), one = fellOnce(l); if (all.length < 2) return all.map(one);
    const end = one(all.at(-1)!).split(', and ')[1], by = (d: Deed): string => `${inRound(d.r).trim() || 'once'}${cause(d)}`;
    const often = (n: number): string => ['', '', 'twice', 'three times', 'four times'][n] ?? `${n} times`, told = all.map(by), each = [...new Set(told)];
    const when = each.length < 2 ? ` ${each[0]}` : `: ${list(each.map((x) => { const n = told.filter((y) => y === x).length; return n > 1 ? `${often(n)} ${x}` : x; }))}`;
    return [`${nm(u)} was Knocked Out ${often(all.length)}${when}${end ? `. Then ${nm(u)} ${end}` : ''}`];
  });
  const fellOnce = (l: Deed[]) => (d: Deed): string => {
    // One sentence for one Hero: that they left the game stands with the last time that they fell.
    const last = l.filter((x) => x.k === 'fell' && x.u === d.u).at(-1) === d, end = last ? l.find((x) => x.k === 'died' && x.u === d.u && x.r >= d.r && s.units[x.u!]?.kind === 'hero' && s.units[x.u!].at === 'dead') : undefined;
    return `${nm(d.u)} was Knocked Out${inRound(d.r)}${cause(d)}${end ? `, and ${s.rules.wounds ? 'died' : 'was removed from the game'}${end.r === d.r ? ' in the same round' : inRound(end.r)}` : ''}`;
  };
  // A Hero who is struck at 0 HP in Basic Mode leaves the game (16570). In the full game that Hero is dead.
  const went = [...new Map(mine.filter((d) => d.k === 'died' && s.units[d.u!]?.kind === 'hero' && s.units[d.u!].at === 'dead' && !mine.some((x) => x.k === 'fell' && x.u === d.u && x.r <= d.r)).map((d) => [d.u, d])).values()], gone1 = went.map((d) => `${nm(d.u)} ${s.rules.wounds ? 'died' : 'was removed from the game'}${inRound(d.r)}`);
  // In the order in which it happened.
  const at = (x: string): number => Number(/ in Round (\d+)/.exec(x)?.[1] ?? 0), lost = [...fell(mine), ...gone1].sort((x, y) => at(x) - at(y));
  lines.push(lost.length ? `${lost.slice(0, 8).join('. ')}.` : 'None of your Heroes was Knocked Out.');
  // Why this counts as it does: the coins that were kept, and who left with them.
  if (tells) {
    const w = o.winner as 0 | 1, name = s.parties[w]?.name, left = took1(w === 0 ? mine : theirs);
    // The count of the scenario can leave out Coins that the party keeps all the same (12747, 12821), and name the poorer party.
    const how = o.detail as { by?: string; count?: number[] } | undefined, count = how?.by === 'count' && sum[w] <= sum[1 - w] ? how.count : undefined, more = Math.abs(sum[0] - sum[1]), ahead = sum[w] > sum[1 - w],
      // The count can be level where the whole Coin Value is not: then the Tiebreaker decided all the same.
      even = how?.by === 'tie' && more ? how.count : undefined, them = s.parties[1 - w]?.name;
    const fled = (x: number): boolean => !!s.parties[x]?.heroes.some((u) => s.units[u].at === 'escaped');
    lines.splice(1, 0, count ? `${count[1 - w] <= 0 && fled(w) && !fled(1 - w) ? `${name} won, because nobody of ${them} escaped` : `${name} won, though not with the most ${items[0] || items[1] ? 'Coin Value' : 'Coins'}. What this scenario compares is ${count[w]}c against ${count[1 - w]}c`}. ${rule || (left.length ? `${list(left)}.` : '')}`.trim() : even ? `The tiebreaker decided it. ${even[w] < 0 ? 'What this scenario compares is level' : `What this scenario compares is level, at ${even[w]}c each`}, and ${name} came out ahead on the tiebreaker${tie ? `: ${tie[0].toLowerCase()}${tie.slice(1)}` : '.'}` : !more && how?.by !== 'objective' ? `The tiebreaker decided it. ${broken(s, plan, tie)}` : `${name} ${ahead ? (left.length ? `took home ${more}c more` : `won by ${more}c`) : `won, though not by Coins: ${o.why.replace(/\.$/, '').replace(/^(?:The|Every) /, (x) => x.toLowerCase())}`}. ${left.length ? `${list(left)}.` : ahead ? earned(db, s, w) : ''}`.trim());
  }
  const acc = booksOf(s)?.[0], mineIs = tally(rowsOf(db, s, 0), false).map(cell), theirsIs = tally(rowsOf(db, s, 1), true);
  if (acc?.cut) mineIs.push({ n: -acc.cut, why: 'Lost with a Secondary Objective' });
  const gone = (acc?.lines ?? []).filter((l) => !l.kept).reduce((n, l) => n + l.n + (l.worth ?? 0), 0);
  if (gone) lines.splice(Math.min(lines.length, tells ? 2 : 1), 0, `${gone}c that you had collected is lost.`);
  // What the rivals have, in the same way.
  const purse = theirsIs.length ? ` Their ${sum[1]}c: ${list(theirsIs.map((x) => `${x.n}c for ${x.cv ? `${x.q} × ${x.why} defeated` : x.item ? `the looted ${looted(x)}` : x.why}`))}.` : '';
  return { grade, lines, coins: mineIs, ...(pve ? {} : { theirs: theirsIs.map(cell), rival: `${rivalDid(s, plan, theirs, tells && o.winner === 1 ? [] : took1(theirs), fell(theirs))}${purse}` }) };
}
/** The second manner of a rival that has one. */
const streak = (plan: Plan): string => { const w = STYLED ? wayOf(plan)?.second : undefined; return w ? ` They had a streak of the **${STYLE[w].name}** as well.` : ''; };
function rivalDid(s: State, plan: Plan, l: Deed[], out: string[], fell: string[]): string {
  const nm = (u: number | undefined): string => (u !== undefined && u >= 0 ? s.units[u]?.name ?? 'Someone' : 'Someone'), say: string[] = [], r = plan.rival, taken = l.filter((d) => d.k === 'took'), slew = l.filter((d) => d.k === 'slew');
  if (r && plan.scenario !== 'scn.learn-1') say.push(!styled(plan) || plan.from === 'campaign' ? `They played at the level of a ${LEVEL[r.level]}.` : `${STYLED ? 'They played as' : 'Their party was built to play as'} **${STYLE[r.style].name}**, ${LEVEL[r.level]}. ${STYLE[r.style].does.replace(/^They /, 'They meant to ').replace(/ until it falls\.$/, ' until it fell.')}${r.level === 'recruit' ? ' A Recruit looks no further ahead than one activation, so it often went otherwise.' : ''}${streak(plan)}`);
  if (taken.length) {
    // What came later is named, and each thing once: a prize that was dropped and picked up again is one prize.
    const first = String(taken[0].name), more = taken.slice(1).map((d) => String(d.name)).filter((x) => x !== first || s.objs.filter((o) => o.name === x).length > 1), n = (x: string): number => more.filter((y) => y === x).length, prize = (x: string): boolean => s.objs.filter((o) => o.name === x).length < 2;
    say.push(`${nm(taken[0].u)} picked up ${the(first)}${inRound(taken[0].r)}.`);
    if (more.length) say.push(`Later their party picked up ${list([...new Set(more)].map((x) => (prize(x) ? the(x) : `${n(x) === 1 ? (x === first ? 'another' : /^[AEIOU]/.test(x) ? 'an' : 'a') : `${n(x)}${x === first ? ' more' : ''}`} ${n(x) === 1 ? x : plural(x)}`)))}.`);
  }
  if (out.length) say.push(`${list(out)}.`);
  if (slew.length) say.push(`${s.parties[1]?.name ?? 'The rivals'} defeated ${slew.length} ${slew.length === 1 ? 'Monster' : 'Monsters'}.`);
  say.push(fell.length ? `${fell.slice(0, 4).join('. ')}.` : 'None of their Heroes was Knocked Out.');
  return say.join(' ');
}

/* ------------------------------------------------------------------ leaving */

/** What giving up would mean now. */
export function leaving(s: State, plan: Plan): { withdraw?: { no?: string; text: string }; concede: { text: string } } {
  // Basic Mode and the teaching game have no injuries (16570).
  const hurt = s.rules.injuries ? ', and injuries stand' : '';
  if (plan.mode === 'pvpve') {
    const kept = (s.parties[0]?.coins ?? []).filter((c) => (c as { banked?: boolean }).banked).reduce((n, c) => n + c.n + ((c as { worth?: number }).worth ?? 0), 0), held = account(s, 0) - kept;
    return { concede: { text: `${s.parties[1] ? `${s.parties[1].name} ${plenty(s.parties[1].name) ? 'win' : 'wins'}` : 'The rivals win'}. You keep only what is already banked, ${kept ? `**${kept}c**` : 'which is nothing yet'}${held > 0 ? `: the other **${held}c** that you have collected ${held === 1 ? 'is' : 'are'} lost` : ''}${hurt}.` } };
  }
  const up = s.units.filter((u) => u.side === 0 && u.kind === 'hero' && u.hp > 0 && u.at === 'in');
  // 14820, R-58: a route that opens during play is the only one, and before that nobody leaves.
  if (up.length && !wayOpen(s)) return { withdraw: { no: 'No way out is open yet', text: '' }, concede: { text: isFinale(plan.scenario) ? `This is a **Defeat**: ${LOST}. There is no Aftermath, and no other Town Phase.` : `This is a **Catastrophe**: no unbanked reward is kept${hurt}.` } };
  if (isFinale(plan.scenario)) return {
    withdraw: up.length ? { text: `The **Triumph Finale** knows no Withdrawal. If every Hero who still stands, ${list(up.map((u) => u.name))}, leaves the battlefield before the objective is complete, ${LOST}, exactly as if you concede.` } : { no: 'No Hero stands who could leave', text: '' },
    concede: { text: `This is a **Defeat**: ${LOST}. There is no Aftermath, and no other Town Phase. To leave the battlefield instead costs the same.` },
  };
  return {
    withdraw: up.length ? { text: `A **Withdrawal** is walked, not declared: move every Hero who still stands, ${list(up.map((u) => u.name))}, off the battlefield. You then keep only the treasure and objectives that they carry out. ${up.map((u) => leavingEnds(s, u.id)).find(Boolean) ?? ''}`.trim() } : { no: 'No Hero stands who could leave', text: '' },
    concede: { text: `This is a **Catastrophe**: no unbanked reward is kept${hurt}. If your Heroes can still reach an edge, a **Withdrawal** costs less.` },
  };
}
export type { Side };
