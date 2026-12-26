// What a battle is about, in the book's own words: before it, during it with what has been done so far, and after it. It decides nothing:
// the engine's own judge says who won, and what each side takes home.
import type { Db } from '../data/load.ts';
import type { Side, State, Unit } from '../engine/types.ts';
import { account, leavingEnds, progress, SCN, T } from '../scenarios/index.ts';
import { half, secondaryDone, type Line } from '../scenarios/judge.ts';
import type { Style } from '../setup/party.ts';
import type { Briefing } from '../ui/session.ts';
import { squareName } from '../ui/log.ts';
import type { Deed } from './deeds.ts';
import { profileOf, type Plan, type RivalLevel } from './plan.ts';
import { styled, STYLED, wayOf } from './rival.ts';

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
export interface Fact { k: 'win' | 'lose' | 'rounds' | 'exits' | 'tie' | 'clock'; head: string; /** Markdown of the book, or a plain sentence of ours. */ text: string; /** Line of the manuscript. */ line?: number }
/** What wins, what loses, the round limit, and the exits. */
export function facts(db: Db, scenario: string, mode: Plan['mode']): Fact[] {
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
    else if (i >= 0) put('lose', 'What loses', t.slice(i, t.indexOf('If the allied side does not', i)).trim());
    const c = def?.clock ? (db.raw as unknown as { clocks: { id: string; name: string; trigger: string; threshold: string }[] }).clocks.find((x) => x.id === def.clock) : undefined;
    if (c) put('clock', `Pressure Clock: ${c.name}`, `${c.trigger}. ${c.threshold}`);
  } else {
    put('win', 'What wins', block(p, 'Victory Conditions', 'Winning'));
    if (!core) put('lose', 'What to look out for', block(p, 'Dropping Treasure', 'Teaching Knockouts'));
    put('tie', 'If it is a tie', block(p, 'Tiebreaker'));
  }
  const last = roundsOf(scenario);
  put('rounds', 'Round limit', last ? `**${last}** rounds.` : 'There is no round limit.');
  put('exits', 'The way out', block(p, 'Extraction', 'Escape Conditions'));
  return out;
}
/** The one line that says what to do. */
export function aim(db: Db, scenario: string, mode: Plan['mode']): string {
  const p = printedOf(db, scenario), b = (mode === 'pve' ? block(p, 'Solo/Co-op Objective') : undefined) ?? block(p, 'Primary Objective');
  return b?.text ?? 'Leave with more **Coin Value** than the other side.';
}

/* -------------------------------------------------------------- during play */

const plain = (t: string): string => t.replace(/\*\*/g, '');
const list = (a: string[]): string => (a.length < 2 ? a[0] ?? '' : a.length === 2 ? `${a[0]} and ${a[1]}` : `${a.slice(0, -1).join(', ')}, and ${a[a.length - 1]}`);
/** Where every prize is now. */
function prizes(s: State): string {
  const all = s.objs.filter((o) => o.x?.primary && (o.kind === 'objective' || o.cv !== undefined) && !/^fake/.test(String(o.key ?? '')));
  // 17675: nobody knows yet which marker is the real one.
  const blind = all.filter((o) => o.x?.unid && !o.gone && o.held < 0), l = blind.length > 1 ? all.filter((o) => !blind.includes(o)) : all;
  if (blind.length > 1) return [`One of ${blind.length} markers is the ${blind[0].name}: ${list(blind.map((o) => squareName(s.map.w, o.sq)))}. A failed INT Check to identify one removes it as a fake.`, ...(l.length ? [prizes({ ...s, objs: s.objs.filter((o) => !blind.includes(o)) } as State)] : [])].join(' ');
  return l.slice(0, 4).map((o) => (o.x?.out ? `${s.parties[o.owner as number]?.name ?? 'Someone'} took the ${o.name}.` : o.gone ? `The ${o.name} is gone.` : o.held >= 0 ? `${s.units[o.held].name} carries the ${o.name}.` : `The ${o.name} lies at ${squareName(s.map.w, o.sq)}.`)).join(' ');
}
function clockOf(db: Db, s: State): Briefing['clock'] {
  const id = s.scen.clock as string | undefined;
  if (!id) return undefined;
  const c = (db.raw as unknown as { clocks: { id: string; name: string; from?: number; threshold: string }[] }).clocks.find((x) => x.id === id), last = SCN.scenarios.get(s.opts.scenario)?.rounds ?? 8;
  if (!c) return undefined;
  const of = id === 'clock.ritual' ? 6 : id === 'clock.collapse' ? last - 3 : 8, now = id === 'clock.ritual' ? Number(s.scen.ritual ?? 0) : id === 'clock.collapse' ? s.zones.filter((z) => z.r === 'fx.clock.rubble').length : Math.min(8, Math.max(0, s.phase === 'over' ? s.round : s.round - 1));
  return { name: c.name, now, of, text: plain(c.threshold), ent: id };
}
/** The panel beside the map, and the report when it is over. */
export function briefing(db: Db, s: State, plan: Plan, deeds: readonly Deed[]): Briefing {
  const p = printedOf(db, plan.scenario), pve = plan.mode === 'pve', rows = progress(s), sec = ((s.scen.sec ?? []) as string[]);
  const goals: Briefing['goals'] = [{ name: plain(aim(db, plan.scenario, plan.mode)).replace(/\.$/, ''), ...(s.phase === 'setup' ? {} : { text: prizes(s) || undefined }), ...(s.over ? { done: s.over.winner === 0 } : {}) }];
  // Coin Value stands with the coins, so its rows would say the same twice.
  for (const r of rows) if (r.of !== undefined || !/^(Coin Value|Score)$/.test(r.label)) goals.push({ name: r.side === undefined || pve ? r.label : `${r.label}, ${s.parties[r.side]?.name ?? ''}`, now: r.n, of: r.of, ...(r.of !== undefined && r.n >= r.of ? { done: true } : {}), ...(r.side === 0 || r.side === 1 ? { side: r.side } : {}), ...(r.of === undefined ? { text: String(r.n) } : {}) });
  if (pve) { const heroes = s.parties[0]?.heroes ?? [], out = heroes.filter((u) => s.units[u].at === 'escaped').length, need = SCN.scenarios.get(plan.scenario)?.judge.out === 'one' ? 1 : half(heroes.length); goals.push({ name: need === 1 ? 'A Hero leaves the battlefield' : `${need} Heroes leave the battlefield`, now: out, of: need, done: out >= need }); }
  for (const id of sec) { const e = (T.secondary.get(s.map.climate) ?? []).find((x) => x.id === id); goals.push({ name: e?.name ?? 'Secondary Objective', now: secondaryDone(s, id) ? 1 : 0, of: 1, done: secondaryDone(s, id), secondary: true }); }
  const w = (T.weather.get(s.map.climate) ?? []).find((x) => x.id === s.scen.wea);
  return {
    ent: plan.scenario, facts: facts(db, plan.scenario, plan.mode), name: p?.name ?? 'Battle', rounds: roundsOf(plan.scenario), goals, clock: clockOf(db, s), ...(w ? { weather: { name: w.name, text: plain(w.effect), ent: w.id } } : {}),
    coins: pve ? [account(s, 0)] : [account(s, 0), account(s, 1)], ...(s.over ? { report: report(s, plan, deeds) } : {}),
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
  hexers: { name: 'Hexers', does: 'They weaken you with conditions and areas, and keep you from the prize.' },
};
const GRADE: Record<string, string> = { major: 'Major Victory', costly: 'Costly Victory', withdrawal: 'Withdrawal', catastrophe: 'Catastrophe', draw: 'A draw' };
const inRound = (r: number): string => (r > 0 ? ` in Round ${r}` : '');
function report(s: State, plan: Plan, deeds: readonly Deed[]): NonNullable<Briefing['report']> {
  const o = s.over!, pve = plan.mode === 'pve', nm = (u: number | undefined): string => (u !== undefined && u >= 0 ? s.units[u]?.name ?? 'Someone' : 'Someone'), lines: string[] = [];
  const grade = GRADE[o.grade] ?? (o.winner === 0 ? 'Victory' : o.winner === 1 ? 'Defeat' : 'A draw');
  if (!pve && o.grade !== 'conceded') lines.push(`${s.parties[0]?.name} finished with **${o.coins[0]}c**, and ${s.parties[1]?.name} with **${o.coins[1]}c**.${o.winner === -1 ? '' : o.coins[0] === o.coins[1] ? ' The tiebreaker decided it.' : ''}`);
  // Who did the most, from the damage that the engine counts.
  const dealt = new Map<number, number>(), took = new Map<number, number>();
  for (const k in s.damage) { const [a, b] = k.split('>').map(Number); if (a >= 0) dealt.set(a, (dealt.get(a) ?? 0) + s.damage[k]); took.set(b, (took.get(b) ?? 0) + s.damage[k]); }
  const ours = s.units.filter((u) => u.side === 0 && u.kind === 'hero'), most = (m: Map<number, number>): Unit | undefined => [...ours].sort((a, b) => (m.get(b.id) ?? 0) - (m.get(a.id) ?? 0)).find((u) => (m.get(u.id) ?? 0) > 0);
  const hit = most(dealt), hurt = most(took);
  if (hit) lines.push(hurt && hurt.id !== hit.id ? `${hit.name} dealt the most damage of your party, ${dealt.get(hit.id)}, and ${hurt.name} took the most, ${took.get(hurt.id)}.` : `${hit.name} dealt ${dealt.get(hit.id)} damage, the most of your party${hurt ? `, and took ${took.get(hit.id)}` : ''}.`);
  const mine = deeds.filter((d) => d.side === 0), theirs = deeds.filter((d) => d.side === 1);
  const took1 = (l: Deed[]): string[] => l.filter((d) => d.k === 'left' && d.name).map((d) => `${nm(d.u)} left with the ${d.name}${inRound(d.r)}`);
  const out = took1(mine);
  // Said with the result already, when the party won.
  const tells = !pve && o.winner !== -1 && o.grade !== 'conceded';
  if (out.length && !(tells && o.winner === 0)) lines.push(`${list(out)}.`);
  const fell = (l: Deed[]): string[] => l.filter((d) => d.k === 'fell').map((d) => {
    // One sentence for one Hero: that they left the game stands with the last time that they fell.
    const last = l.filter((x) => x.k === 'fell' && x.u === d.u).at(-1) === d, end = last ? l.find((x) => x.k === 'died' && x.u === d.u && x.r >= d.r && s.units[x.u!]?.kind === 'hero' && s.units[x.u!].at === 'dead') : undefined;
    return `${nm(d.u)} was Knocked Out${inRound(d.r)}${d.by !== undefined && d.by >= 0 && d.by !== d.u ? ` by ${nm(d.by)}` : ''}${end ? `, and ${s.rules.wounds ? 'died' : 'was removed from the game'}${end.r === d.r ? ' in the same round' : inRound(end.r)}` : ''}`;
  });
  // A Hero who is struck at 0 HP in Basic Mode leaves the game (16570). In the full game that Hero is dead.
  const went = [...new Map(mine.filter((d) => d.k === 'died' && s.units[d.u!]?.kind === 'hero' && s.units[d.u!].at === 'dead' && !mine.some((x) => x.k === 'fell' && x.u === d.u && x.r <= d.r)).map((d) => [d.u, d])).values()], gone1 = went.map((d) => `${nm(d.u)} ${s.rules.wounds ? 'died' : 'was removed from the game'}${inRound(d.r)}`);
  // In the order in which it happened.
  const at = (x: string): number => Number(/ in Round (\d+)/.exec(x)?.[1] ?? 0), lost = [...fell(mine), ...gone1].sort((x, y) => at(x) - at(y));
  lines.push(lost.length ? `${lost.slice(0, 8).join('. ')}.` : 'None of your Heroes was Knocked Out.');
  // Why this counts as it does: the coins that were kept, and who left with them.
  if (tells) lines.splice(1, 0, `${s.parties[o.winner as 0 | 1]?.name} ${o.coins[0] === o.coins[1] ? 'came out ahead on the tiebreaker' : `took home ${Math.abs(o.coins[0] - o.coins[1])}c more`}. ${took1(o.winner === 0 ? mine : theirs).length ? `${list(took1(o.winner === 0 ? mine : theirs))}.` : 'Only what is carried off the battlefield, or banked at once, counts.'}`);
  const acc = (o.detail as { accounts?: ({ lines: Line[]; cut: number } | null)[] } | undefined)?.accounts?.[0], by = new Map<string, number>(), many = new Map<string, number>();
  for (const l of acc?.lines ?? []) if (l.kept && l.n) { const k = l.kind === 'cv' ? `cv:${l.why.replace(/ \d+$/, '')}` : l.why; by.set(k, (by.get(k) ?? 0) + l.n); if (l.kind === 'cv') many.set(k, (many.get(k) ?? 0) + 1); }
  if (acc?.cut) by.set('Lost with a Secondary Objective', -acc.cut);
  const gone = (acc?.lines ?? []).filter((l) => !l.kept && l.n).reduce((n, l) => n + l.n, 0);
  if (gone) lines.splice(Math.min(lines.length, tells ? 2 : 1), 0, `${gone}c that you had collected is lost.`);
  // The rivals' coins, in the same way.
  const them = (o.detail as { accounts?: ({ lines: Line[]; cut: number } | null)[] } | undefined)?.accounts?.[1], sums = new Map<string, { n: number; q: number; cv: boolean }>();
  for (const l of them?.lines ?? []) if (l.kept && l.n) { const k = l.why.replace(/ \d+$/, ''), x = sums.get(k) ?? { n: 0, q: 0, cv: l.kind === 'cv' }; x.n += l.n; x.q++; sums.set(k, x); }
  const purse = sums.size ? ` Their ${o.coins[1]}c: ${list([...sums].map(([k, x]) => `${x.n}c for ${x.cv ? `${x.q} × ${k} defeated` : k}`))}.` : '';
  return { grade, lines, coins: [...by].map(([why, n]) => ({ n, why: why.startsWith('cv:') ? `${many.get(why)} × ${why.slice(3)}, defeated` : why })), ...(pve ? {} : { theirs: [...sums].map(([k, x]) => ({ n: x.n, why: x.cv ? `${x.q} × ${k}, defeated` : k })), rival: `${rivalDid(s, plan, theirs, tells && o.winner === 1 ? [] : took1(theirs), fell(theirs))}${purse}` }) };
}
/** The second manner of a rival that has one. */
const streak = (plan: Plan): string => { const w = STYLED ? wayOf(plan)?.second : undefined; return w ? ` They had a streak of the **${STYLE[w].name}** as well.` : ''; };
function rivalDid(s: State, plan: Plan, l: Deed[], out: string[], fell: string[]): string {
  const nm = (u: number | undefined): string => (u !== undefined && u >= 0 ? s.units[u]?.name ?? 'Someone' : 'Someone'), say: string[] = [], r = plan.rival, taken = l.filter((d) => d.k === 'took'), slew = l.filter((d) => d.k === 'slew');
  if (r && plan.scenario !== 'scn.learn-1') say.push(!styled(plan) ? `They played at the level of a ${LEVEL[r.level]}.` : `${STYLED ? 'They played as' : 'Their party was built to play as'} **${STYLE[r.style].name}**, ${LEVEL[r.level]}. ${STYLE[r.style].does}${streak(plan)}`);
  if (taken.length) say.push(`${nm(taken[0].u)} picked up the ${taken[0].name}${inRound(taken[0].r)}${taken.length > 1 ? `, and ${taken.length === 2 ? 'one more thing' : `${taken.length - 1} more things`} later` : ''}.`);
  if (out.length) say.push(`${list(out)}.`);
  if (slew.length) say.push(`They defeated ${slew.length} ${slew.length === 1 ? 'Monster' : 'Monsters'}.`);
  say.push(fell.length ? `${fell.slice(0, 4).join('. ')}.` : 'None of them was Knocked Out.');
  return say.join(' ');
}

/* ------------------------------------------------------------------ leaving */

/** What giving up would mean now. */
export function leaving(s: State, plan: Plan): { withdraw?: { no?: string; text: string }; concede: { text: string } } {
  // Basic Mode and the teaching game have no injuries (16570).
  const hurt = s.rules.injuries ? ', and injuries stand' : '';
  if (plan.mode === 'pvpve') {
    const kept = (s.parties[0]?.coins ?? []).filter((c) => (c as { banked?: boolean }).banked).reduce((n, c) => n + c.n, 0), held = account(s, 0) - kept;
    return { concede: { text: `${s.parties[1] ? `${s.parties[1].name} wins` : 'The rivals win'}. You keep only what is already banked, ${kept ? `**${kept}c**` : 'which is nothing yet'}${held > 0 ? `: the other **${held}c** that you have collected ${held === 1 ? 'is' : 'are'} lost` : ''}${hurt}.` } };
  }
  const up = s.units.filter((u) => u.side === 0 && u.kind === 'hero' && u.hp > 0 && u.at === 'in');
  return {
    withdraw: up.length ? { text: `A **Withdrawal** is walked, not declared: move every Hero who still stands, ${list(up.map((u) => u.name))}, off the battlefield. You then keep only the treasure and objectives that they carry out. ${up.map((u) => leavingEnds(s, u.id)).find(Boolean) ?? ''}`.trim() } : { no: 'No Hero stands who could leave', text: '' },
    concede: { text: `This is a **Catastrophe**: no unbanked reward is kept${hurt}. If your Heroes can still reach an edge, a **Withdrawal** costs less.` },
  };
}
export type { Side };
