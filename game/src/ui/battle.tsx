// The battle screen. The map is the page, and everything else stands in its margins.
import { computed, signal, useComputed } from '@preact/signals';
import { isFinale, lastOut } from '../game/tasks.ts';
import { peril } from '../game/ways.ts';
import type { ComponentChildren } from 'preact';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import type { ActionButton, ActionGroup, Preview } from '../engine/api.ts';
import { engaging } from '../engine/legal.ts';
import { C } from '../engine/content.ts';
import { T_BLOCKING, T_COVER, T_IMPASSABLE, TAG, type Ask, type Sq, type State, type Uid, type Unit } from '../engine/types.ts';
import { onward, Page, saves, session, store, trouble } from './app.tsx';
import { gist } from './acts.ts';
import { addsSay, deed, gainsSay, inBrief, resolveSays } from './deeds.ts';
import { armsOf } from './arms.ts';
import { artFor } from './assets.ts';
import { arrive, keepIn } from './focus.ts';
import { EntryBody, faceOf, show, States, UnitSheet } from './card.tsx';
import { mountBoard } from './board.ts';
import { Coach, goOn, hush, lessonFor, quiet, resume, teaching, useCoach } from './coach.tsx';
import { arrows, Band, Brush, Btn, Coins, cx, Die, Face, inches, Label, Lozenge, Mark, Num, pct, Picture, Pips, Ruler, Sheet, StatBar, Tag } from './kit.tsx';
import { agree, company, crowd, heading, list, outcome, plainLine, plural, squareName, type Line } from './log.ts';
import { DIRS, unitOf, type Play } from './play.ts';
import { battle } from './games.ts';
import { again, Facts, pictureOf } from './muster.tsx';
import { exportSave } from './options.tsx';
import { Rich } from './rich.tsx';
import { back, go, home, overlay } from './route.ts';
import type { Briefing, Session } from './session.ts';
import { narrow, settings, still } from './settings.ts';
import { condName, hpOf, nrgOf } from './stage.ts';
import { Table, tells } from './table.ts';

/** The open battle, for the test hook. */
export const table = signal<Table | null>(null);
const GROUPS: [ActionGroup, string, string][] = [['move', 'Move', 'm'], ['fight', 'Fight', 'f'], ['power', 'Powers', 'p'], ['item', 'Items', 'i'], ['other', 'Other', 'o']];
const group = signal<ActionGroup | null>(null);
const sheet = signal<'log' | 'track' | 'menu' | 'withdraw' | 'concede' | null>(null);
const cost = (c: ActionButton['cost'] | undefined): string => (c ? [`${c.ap} AP`, c.nrg ? `${c.nrg} NRG` : '', c.hp ? `${c.hp} HP` : ''].filter(Boolean).join(' · ') : '');
const Cost = ({ c }: { c?: { ap?: number; nrg?: number; hp?: number; luck?: number } }) => { const t = c ? [c.ap !== undefined ? `${c.ap} AP` : '', c.nrg ? `${c.nrg} NRG` : '', c.luck ? `${c.luck} Luck` : '', c.hp ? `${c.hp} HP` : ''].filter(Boolean).join(' · ') : ''; return t ? <span class="cost">{t}</span> : null; };
const PHASE: Record<string, string> = { setup: 'Setup', initiative: 'Initiative Phase', party: 'Party Phase', monster: 'Monster Phase', end: 'End of Round', over: 'The battle is over' };
/** The same in one word, where there is no room for more. */
const PHASE_SHORT: Record<string, string> = { ...PHASE, initiative: 'Initiative', party: 'Party', monster: 'Monster', end: 'End', over: 'Over' };
const num = (n: number): string => (Math.round(n * 10) / 10).toFixed(1).replace(/\.0$/, '');

/** One line in the longest words that have room for it. `l` stands from the longest to the shortest. */
function Fit({ l, cls }: { l: string[]; cls?: string }) {
  const ref = useRef<HTMLSpanElement>(null), [i, set] = useState(0), key = l.join('|'), was = useRef(key);
  if (was.current !== key) { was.current = key; if (i) set(0); }
  useLayoutEffect(() => { const e = ref.current; if (e && i < l.length - 1 && e.scrollWidth > e.clientWidth + 1) set(i + 1); });
  return <span ref={ref} class={cx('fit', cls)}>{l[Math.min(i, l.length - 1)]}</span>;
}

/* ------------------------------------------------------------------ party */

/** The sign that a piece on the map has once its Hero has activated this round. Here it stands beside the words. */
const Tick = () => <svg class="tick" viewBox="0 0 14 14" aria-hidden="true"><circle cx="7" cy="7" r="6.4" /><path d="M3.8 7.2L6.2 9.6L10.3 4.8" /></svg>;
/** How somebody stands who may be chosen: nobody has 0 HP for no reason. */
const vital = (x: Unit): string => (x.hp > 0 ? `${x.hp} HP` : x.kind === 'hero' ? 'Knocked Out' : 'Defeated');

function Combatant({ t, u }: { t: Table; u: Uid }) {
  const s = t.stage.shown.value, x = s.units[u], a = t.play.ask.value, o = a && !['act', 'react', 'luck'].includes(a.point) ? a.options.find((c) => unitOf(a, c) === u) : undefined, left = x.at === 'escaped', down = x.hp <= 0 && !left, mine = x.side === 0, max = hpOf(s, x), had = x.carry.map((i) => s.objs[i]?.name).filter(Boolean), nrg = nrgOf(s, x);
  const state = left ? 'Has left' : down ? 'Knocked Out' : x.acting || s.active === u ? 'Acting' : x.acted ? 'Has acted' : 'Ready', conds = left ? [] : x.cond.filter((c) => c.c !== 'knockedOut'), things = counted(had.map((n) => n!.split(' ').at(-1)!)), sick = conds.map((c) => condName(c.c)).join(', '), on = x.acting || s.active === u, me = useRef<HTMLButtonElement>(null);
  // A strip of five or more slides on a phone: keep the one who acts, or may be chosen, in it.
  useEffect(() => { if (on && narrow.value) me.current?.scrollIntoView({ inline: 'nearest', block: 'nearest' }); }, [on]);
  return (
    <button ref={me} type="button" class={cx('who', (x.acting || s.active === u) && 'acting', x.acted && 'acted', down && 'down', left && 'left-field', o && !o.no && 'legal', o && t.play.chosen.value.includes(o.id) && 'chosen')} onClick={() => { if (a && o) t.play.unit(u); else t.play.shown.value = u; }} aria-label={`${x.name}, ${x.hp} of ${max} HP${had.length ? `, carries the ${list(had as string[])}` : ''}${x.thp ? `, ${x.thp} Temporary HP` : ''}, ${mine && !left ? `${x.ap} of ${x.apMax} AP, ` : ''}${nrg && mine ? `${x.nrg} NRG, ` : ''}${mine ? `${x.luck} Luck, ` : ''}${conds.map((c) => condName(c.c)).join(', ')}${conds.length ? ', ' : ''}${state}${o && t.play.chosen.value.includes(o.id) ? ', chosen' : o && !o.no ? ', legal target' : ''}`}>
      <Face of={faceOf(x, s.units)} name={x.name} side={x.side} />{x.acted && !on && !down && !left && <Tick />}
      <span class="who-name">{x.name}</span>
      <span class="who-hp"><b>{x.hp}</b><small>/{max}{x.thp > 0 && ` +${x.thp}`}</small></span>
      <Ruler hp={x.hp} max={max} thp={x.thp} />
      <span class="who-ap">{left ? <span>Off the map</span> : down ? <span>No AP</span> : <Pips n={x.ap} of={x.apMax} held={x.apHeld} />}{nrg > 0 && !left && <small><b>{x.nrg}</b> NRG</small>}</span>
      <span class="who-state"><Fit l={had.length > 0 && !down ? [...(narrow.value ? [] : [`Has ${several(had.map((n) => n!.split(' ').at(-1)!))}${sick ? `, ${sick}` : ''}`]), `${things.join(', ')}${sick ? `, ${sick}` : ''}`, things.join(', '), had.length > 1 ? `${had.length} prizes` : things[0]] : sick && !down ? (conds.length > 1 ? [sick, `${conds.length} conditions`] : [sick]) : down ? [state, 'Out'] : [state]} cls={had.length > 0 && !down ? 'has' : undefined} />{x.luck > 0 && !left && <small>{x.luck} Luck</small>}</span>
    </button>
  );
}
/** One name for each kind: "Strongbox", "2 Satchels". */
const counted = (l: string[]): string[] => [...new Set(l)].map((x) => { const n = l.filter((y) => y === x).length; return n > 1 ? `${n} ${plural(x)}` : x; });
/** "the Strongbox and 2 Satchels". */
const several = (l: string[]): string => list([...new Set(l)].map((x) => { const n = l.filter((y) => y === x).length; return n > 1 ? `${n} ${plural(x)}` : `the ${x}`; }));
function Party({ t, big }: { t: Table; big?: boolean }) {
  const s = t.stage.shown.value, side = (n: number): Uid[] => s.units.filter((u) => u.side === n && u.kind !== 'monster' && u.at !== 'dead' && u.at !== 'gone').map((u) => u.id), ours = side(0), theirs = side(1);
  return (
    <section class="party" aria-label="Combatants">
      {big && <Label as="div">{s.parties[0]?.name ?? 'Your party'}</Label>}
      <div class="whos">{ours.map((u) => <Combatant key={u} t={t} u={u} />)}</div>
      {big && theirs.length > 0 && <><Label as="div">{s.parties[1]?.name ?? 'Rivals'}</Label><div class="whos">{theirs.map((u) => <Combatant key={u} t={t} u={u} />)}</div></>}
      {big && s.groups.length > 0 && <><Label as="div">Monsters</Label><Packs t={t} /></>}
    </section>
  );
}
/** The Monster Groups, each with the signs that its pieces have on the map. `then`: once one of them has been pressed, whose piece is then shown. */
function Packs({ t, then }: { t: Table; then?: () => void }) {
  const s = t.stage.shown.value;
  return (
    <div class="packs">{s.groups.map((g) => {
        // A mixed Group has a sign for each kind, as the map has. Whoever has fallen stands in the number, and no more in the name.
        const marks = labelsOf(s.units), all = g.units.map((u) => s.units[u]).filter(Boolean), l = all.filter((u) => u.hp > 0 && u.at !== 'dead' && u.at !== 'gone'), signs = [...new Set((l.length ? l : all).map((u) => marks.get(u.id)?.replace(/\d+$/, '')).filter(Boolean))], now = g.awake ? 'Awake' : 'Resting';
        return <button key={g.n} type="button" class={cx('pack', signs.length > 1 && 'mixed')} disabled={!l.length} onClick={() => { then?.(); t.play.shown.value = l[0].id; }}><b><span class="signs">{signs.map((x) => { const u = (l.length ? l : all).find((y) => marks.get(y.id)?.replace(/\d+$/, '') === x)!; return <span key={x} class="pack-face"><Face of={faceOf(u, s.units)} name={u.name} side={2} /><i class="map-sign" aria-label={`${x} on the map`}>{x}</i></span>; })}</span><span class="kinds">{(crowd((l.length ? l : all).map((u) => u.name)) || g.name).replace(/(\d+) /g, '$1\u00a0').replace(/ and /g, ' and\u00a0')}</span></b><span class="pack-state">{!l.length ? 'Defeated' : <>{now}{l.length < all.length && <><span class="sr">, </span><small>{all.length - l.length} defeated</small></>}</>}</span></button>;
      })}</div>
  );
}

/* ------------------------------------------------------------------ round */

const Clock = ({ c }: { c: NonNullable<Briefing['clock']> }) => <button type="button" class="clock" onClick={() => show(c.ent)}><b>{c.name}</b><Pips n={c.now} of={c.of} label={c.name} /><span class="quiet">{c.text}</span></button>;
function Track({ t }: { t: Table }) {
  const s = t.stage.shown.value, b = t.s.brief.value, order = s.monstersFirst ? ['initiative', 'monster', 'party', 'end'] : ['initiative', 'party', 'monster', 'end'];
  const goals = <ul class="goals">{b.goals.map((g) => <li key={g.name} class={cx(g.done && 'done', g.secondary && 'second')}><Lozenge /><span>{g.ent ? <button type="button" class="goal-name" onClick={() => show(g.ent)}>{g.name}</button> : g.name}{g.text && (narrow.value ? <small>{g.text}</small> : g.text.split(/(?<=[.])\s+(?=[A-Z\d])/).map((x) => <small key={x}>{x}</small>))}</span>{g.of !== undefined && <b>{g.done ? 'Done' : `${g.now ?? 0}/${g.of}`}</b>}</li>)}</ul>;
  return (
    <section class="track" aria-label="Round and objectives">
      {b.rounds > 0 && <ol class="rounds" aria-label={`Round ${s.round} of ${b.rounds}`}>{Array.from({ length: b.rounds }, (_, i) => <li key={i} class={cx(i + 1 < s.round && 'past', i + 1 === s.round && 'now')} aria-current={i + 1 === s.round ? 'step' : undefined}><svg viewBox="-1 -1 25 29.14" aria-hidden="true"><path d="M0 0L23 0L23 11.8C23 21 14.6 24 11.5 27.1C8.4 24 0 21 0 11.8Z" /></svg><b>{i + 1}</b></li>)}</ol>}
      <ol class="phases">{order.map((p) => <li key={p} aria-current={s.phase === p ? 'step' : undefined}>{{ initiative: 'Initiative', party: 'Party', monster: 'Monster', end: 'End' }[p]}</li>)}</ol>
      <button type="button" class="scene" onClick={() => show(b.ent)}><h2>{b.name}</h2></button>
      {narrow.value ? goals : <Scroll cls="goals-give" more="More objectives below">{goals}</Scroll>}
      {b.clock && <Clock c={b.clock} />}
      <p class="facts">{b.weather && <button type="button" onClick={() => show(b.weather!.ent)}>{b.weather.name}</button>}{b.coins && <span>{b.coins[1] === undefined ? '' : 'Yours '}<Coins n={b.coins[0]} /></span>}{b.coins?.[1] !== undefined && <span>theirs <Coins n={b.coins[1]} /></span>}</p>
    </section>
  );
}

/* -------------------------------------------------------------------- log */

function Entry({ l, s }: { l: Line; s: State }) {
  const [open, set] = useState(false), u = l.u !== undefined ? s.units[l.u] : undefined;
  if (l.k === 'round') return <div class="log-round"><Num n={l.text.replace(/\D/g, '')} /><h3>{l.text}</h3><Brush kind="head" /></div>;
  if (l.k === 'phase') return <Label as="h4">{l.text}</Label>;
  if (l.k === 'voice') return <button type="button" class={cx('told', grand(l.ents[0]))} onClick={() => show(l.ents[0])}><Picture id={artFor(l.ents[0])} alt="" eager /><b>{l.name}</b><q>{l.text}</q></button>;
  if (l.k === 'act') return <h4 class="log-act">{l.text}</h4>;
  // What a sum names already, and leads to, needs no second mention under it.
  const named = new Set(l.sums.flatMap((x) => x.parts.map((p) => p.ent))), refs = l.ents.filter((e) => !named.has(e) && !!nameFor(e)), more = l.sums.length > 0 || refs.length > 0;
  return (
    <div class={cx('say', l.strong && 'strong', u && `by${u.side}`)}>
      <p><Rich text={l.text} log={{ ents: l.ents, open: show }} /></p>
      {more && <button type="button" class="how" aria-expanded={open} onClick={() => set(!open)} aria-label={open ? 'Hide this' : l.sums.length ? 'Show the sums and the rule' : 'Show the rule'}><svg viewBox="-1 -1 14 14" aria-hidden="true"><path d="M6 0L12 6L6 12L0 6Z" /><path class="v" d={open ? 'M3.4 6H8.6' : 'M3.4 6H8.6M6 3.4V8.6'} /></svg></button>}
      {open && (
        <div class="sums">
          {l.sums.map((x, i) => <div key={i} class="sum"><span class="sum-name">{x.label}</span><span class="sum-dice">{x.dice.map((d, k) => <Die key={k} {...d} />)}{x.parts.map((p, k) => (p.ent ? <button key={k} type="button" class="part" onClick={() => show(p.ent)}>{p.shown ?? p.text}</button> : <span key={k} class="part">{p.shown ?? p.text}</span>))}</span>{x.total && <b class="sum-total">{x.total.replace(/, (?:does not count|counts)$/, '')}{/, does not count$/.test(x.total) && <small>does not count</small>}{/\d, counts$/.test(x.total) && <small>counts</small>}</b>}</div>)}
          {refs.length > 0 && <p class="refs"><span>{refs.length > 1 ? 'Rules:' : 'Rule:'}</span>{refs.map((e) => <Ref key={e} id={e} />)}</p>}
        </div>
      )}
    </div>
  );
}
const Ref = ({ id }: { id: string }) => { const n = nameFor(id); return n ? <button type="button" onClick={() => show(id)}>{n}</button> : null; };
import { bloodNote, bloodSays, handled, purpose, testsSay, thirdPerson } from './acts.ts';
import { labelsOf } from '../board/pieces.ts';
import { db, entry, nameOf, textOf } from './book.ts';
import { LATER, later } from '../game/lessons.ts';
import { ability } from '../engine/query.ts';
import { shareWords } from './reckon.ts';
const nameFor = (id: string): string => nameOf(id);
function LogView({ t }: { t: Table }) {
  const ref = useRef<HTMLDivElement>(null), lines = t.lines.value, s = t.stage.shown.peek(), low = useRef(true), hand = useRef(0), [behind, late] = useState(false);
  const down = (): void => { const d = ref.current; if (d && low.current) d.scrollTop = d.scrollHeight; };
  // Only the reader's own hand takes the log away from its end. Much that arrives at once, as after Skip, moves the end away by itself.
  const touched = (): void => { hand.current = performance.now(); };
  useLayoutEffect(down, [lines]);
  // The button below takes its place from the lines: whichever of them has the focus stays above it.
  useLayoutEffect(() => { const e = document.activeElement; if (behind && e && e !== ref.current && ref.current?.contains(e)) e.scrollIntoView({ block: 'nearest' }); }, [behind]);
  // In a sheet it has no height before the sheet has opened, and that comes after this.
  useEffect(() => { down(); const o = new ResizeObserver(down); o.observe(ref.current!); return () => o.disconnect(); }, []);
  return <div class="log-box"><div class="log" ref={ref} tabIndex={0} role="log" aria-label="Log" aria-live="off" onWheel={touched} onTouchMove={touched} onPointerDown={touched} onPointerMove={(e) => { if (e.buttons) touched(); }} onKeyDown={touched} onScroll={(e) => { const d = e.currentTarget, end = d.scrollHeight - d.scrollTop - d.clientHeight < 40; if (end) low.current = true; else if (performance.now() - hand.current < 900) low.current = false; else if (low.current) down(); late(!low.current); if (d.scrollLeft) d.scrollLeft = 0; }}>{lines.slice(-160).map((l) => <Entry key={l.id} l={l} s={s} />)}</div>{behind && <button type="button" class="log-end" onClick={() => { low.current = true; late(false); down(); }}>To the newest line</button>}</div>;
}
/** Says each finished line once, politely. Each is a paragraph of its own, so that a long Monster Phase is read line by line and nothing of it is left out. */
function Speaker({ t }: { t: Table }) {
  const [said, set] = useState<Line[]>([]), at = useRef(0);
  const lines = t.lines.value, playing = t.stage.playing.value;
  useEffect(() => { if (playing || !lines.length) return; const id = lines[lines.length - 1].id; if (id === at.current) return; const l = lines.filter((x) => x.id > at.current && x.k !== 'phase'); at.current = id; if (l.length) set(l); }, [lines, playing]);
  return <div class="sr" aria-live="polite">{said.map((l) => <p key={l.id}>{plainLine(l)}</p>)}</div>;
}
/** What the game waits for, in words: the question and its answers, or whose turn it is. */
function asks(t: Table): string {
  const a = t.play.ask.value, s = t.s.view.value, l = lessonFor(t);
  if (l) return `Lesson: ${l.title}.`;
  if (!a || t.stage.playing.value || s.over) return '';
  if (a.point === 'act') { const u = s.units[a.u]; return `${u.name} has ${u.ap} AP. Choose an action.`; }
  const q = heading(a, s), few = a.options.length < 7 && a.options.every((o) => o.sq === undefined && !o.no) ? ` Answers: ${a.options.map((o) => o.label).join('; ')}.` : '';
  return `${q}${/[.?!]$/.test(q) ? '' : '.'}${few}`;
}
function Asker({ t }: { t: Table }) { const a = t.play.ask.value, x = asks(t); return <div class="sr" aria-live="polite">{x && <p key={`${a?.n}${x}`}>{x}</p>}</div>; }
/** The next thing to name is a place on the map. */
function wantsPlace(t: Table): boolean {
  const p = t.play, a = p.ask.value;
  if (!a || lessonFor(t)) return false;
  if (a.point === 'act') return !!p.button.value && ((!!p.walk.value && p.to.value < 0) || p.need.value?.k === 'square' || (p.need.value?.k === 'area' && p.part.value.at === undefined));
  return a.domain === 'path' || a.options.some((o) => o.sq !== undefined && o.label === squareName(t.s.view.value.map.w, o.sq));
}
/** Where the focus belongs: on the map while a square is asked for, on the portraits while they are the answer, and else where the answers and actions are, so that the next Tab reaches the first of them. */
function seat(t: Table, root: HTMLElement): HTMLElement | null {
  const a = t.play.ask.peek(), get = (q: string): HTMLElement | null => { const e = root.querySelector<HTMLElement>(q); return e && !e.closest('[inert]') && e.getClientRects().length ? e : null; };
  if (a && !t.stage.playing.peek() && wantsPlace(t)) return (settings.peek().list ? get('.mirror .cells button') : null) ?? get('.board');
  return (a?.point === 'activate' && !t.stage.playing.peek() && !lessonFor(t) ? get('.party') : null) ?? get('.dock') ?? get('.bar') ?? get('.board');
}
function useSeat(t: Table, root: { current: HTMLDivElement | null }): void {
  const a = t.play.ask.value, playing = t.stage.playing.value, lesson = lessonFor(t)?.id, map = !playing && wantsPlace(t);
  useEffect(() => keepIn(() => root.current && seat(t, root.current)), [t]);
  // A question that is answered in the dock is all that the game waits for, so it takes the focus. The next action does not: whoever walks over the map or reads the log stays there.
  useEffect(() => { if (a || playing) arrive(!playing && !map && (!!lesson || (!!a && a.point !== 'act' && a.point !== 'activate'))); }, [a?.n, playing, lesson, map]);
}

/* ------------------------------------------------------------ the preview */

function Odds({ t, p: q, cast = 1 }: { t: Table; p: Pick<Preview, 'odds' | 'reactions'>; /** The chance that the Power is cast at all. It is counted in, except in the usual range, which is that of a Power that has been cast. */ cast?: number }) {
  const p = cast < 1 ? { ...q, odds: q.odds.map((o) => ({ ...o, avg: o.avg * cast, ko: o.ko * cast, none: 1 - cast + o.none * cast })) } : q, usual = cast < 1 ? 'If cast' : 'Usual';
  const s = t.s.view.value, word = (u: Uid): string => (s.units[u].mon ? 'Defeat' : s.units[u].hp > 0 ? 'Knock Out' : { removed: 'Remove', 'a Wound': 'Wound' }[lowly(s)] ?? 'Hurt');
  if (!p.odds.length) return null;
  const guarded = p.odds.some((o) => p.reactions.some((r) => r.u === o.u));
  return (
    <div class="odds">
      {p.odds.length === 1 ? <StatBar cells={[['Average', num(p.odds[0].avg)], [usual, p.odds[0].lo === p.odds[0].hi ? p.odds[0].lo : `${p.odds[0].lo}–${p.odds[0].hi}`], [word(p.odds[0].u), pct(p.odds[0].ko)], ['No damage', pct(p.odds[0].none)]]} />
        : <div class="ledger"><table><thead><tr><th>Target</th><th class="val">Average</th><th class="val">{usual}</th><th class="val">Out</th></tr></thead><tbody>{p.odds.map((o) => <tr key={o.u}><td class="key">{s.units[o.u].name}{o.cover && <small> in Cover</small>}</td><td class="val">{num(o.avg)}</td><td class="val">{o.lo}–{o.hi}</td><td class="val">{pct(o.ko)}</td></tr>)}</tbody></table></div>}
      {guarded && <p class="quiet">If they do not react. {[...new Set(p.reactions.map((r) => r.u))].map((u) => `${s.units[u].name} can still use ${list([...new Set(p.reactions.filter((r) => r.u === u).map((r) => r.name))], 'or')}.`).join(' ')}</p>}
    </div>
  );
}
const beside = (x: Unit, q: Sq, w: number): boolean => { const n = x.sz < 2 ? 1 : x.sz, a = (q % w) - (x.sq % w), b = Math.floor(q / w) - Math.floor(x.sq / w); return a >= -1 && b >= -1 && a <= n && b <= n; };
/** Who is in these Monster Groups: 'Goblin Shaman and 3 Goblins'. */
function roused(s: State, groups: readonly number[]): string {
  const l = [...new Set(groups)].flatMap((g) => s.groups.find((x) => x.n === g)?.units ?? []).filter((u) => s.units[u].at === 'in' && s.units[u].hp > 0);
  return l.length === 1 ? s.units[l[0]].name : l.length ? crowd(l.map((u) => s.units[u].name)) : `Monster Group ${list([...new Set(groups)].map(String))}`;
}
const JUMP = 'DEX Check to Jump', SLIP = 'Slippery Terrain: DEX Check';
/** What the way that is chosen sets off. */
function dangers(t: Table): string[] {
  const p = t.play, w = p.far.value?.a.path ?? p.path.value, s = t.s.view.value;
  if (!w) return [];
  const bad = [...(w.provokes.length ? [`Provokes ${list(w.provokes.map((u) => s.units[u].name))}.`] : []), ...(w.wakes.length ? [`Wakes ${roused(s, w.wakes)}.`] : []), ...w.risks.map((r) => (r === SLIP ? 'The way leads over **Slippery Terrain**, which takes a DEX Check. On a failure they fall Prone, slide 2" on, and the Move ends.' : r === JUMP ? 'The way has a Jump, which takes a DEX Check. On a failure they fall Prone before the gap, and the Move ends.' : /[.!?]$/.test(r) ? r : `${r}.`)), ...(w.staysHidden === false ? ['Loses Hidden.'] : [])];
  const falls = peril(s, p.ask.value!.u, w.path[w.path.length - 1][0]);
  // What may cost a Hero comes first, so that no phone hides it.
  if (falls) bad.unshift(falls);
  const u = s.units[p.ask.value!.u], w0 = s.map.w, end = w.path[w.path.length - 1][0], foes = s.units.filter((x) => x.at === 'in' && x.hp > 0 && x.side !== u.side && beside(x, end, w0));
  // An enemy who will be adjacent keeps hands off many objects (16245, 16247): say so before the Hero walks there.
  const want = foes.length ? s.objs.find((o) => !o.gone && o.held < 0 && o.sq >= 0 && engaging(o) && (o.cells?.length ? o.cells : [o.sq]).some((q) => Math.max(Math.abs((q % w0) - (end % w0)), Math.abs(Math.floor(q / w0) - Math.floor(end / w0))) <= 1)) : undefined;
  if (want) bad.push(`Ends the Move Engaged with ${list(foes.map((x) => x.name))}. Nobody can use the ${want.name} while Engaged.`);
  return bad;
}
function Way({ t, bad }: { t: Table; bad: string[] }) {
  const p = t.play, w = p.far.value?.a.path ?? p.path.value, s = t.s.view.value;
  if (!w) return null;
  const max = p.far.value ? s.units[p.ask.value!.u].spd : p.reach.value?.max, goes = p.leaving.value;
  return <><p class="way"><b>{inches(w.cost)}</b>{max ? ` of ${inches(max)}` : ''} to {squareName(s.map.w, w.path[w.path.length - 1][0])}{p.aimed.value ? (p.aimed.value.beside ? `, beside the ${p.aimed.value.name}` : `, part of the way to the ${p.aimed.value.name}`) : ''}{w.staysHidden ? ', still Hidden' : ''}</p>{!bad.length && !goes && <p class="quiet">No enemy gets a Reflex Attack, and no Monster wakes.</p>}</>;
}
const Nudge = ({ p }: { p: Play }) => <div class="nudge" role="group" aria-label="Move the square one step">{DIRS.slice(0, 4).map(arrow(p))}<span aria-hidden="true"><Lozenge /></span>{DIRS.slice(4).map(arrow(p))}</div>;
const arrow = (p: Play) => ([dx, dy, name]: (typeof DIRS)[number]) => <button key={name} type="button" aria-label={name} onClick={() => p.nudge(dx, dy)}><svg viewBox="-6 -6 12 12" style={{ rotate: `${(Math.atan2(dy, dx) * 180) / Math.PI + 90}deg` }} aria-hidden="true"><path d="M0 -4.5L3.6 2.5L0 .8L-3.6 2.5Z" /></svg></button>;

/** Leaving is for good, so the button does not come without a word about it. */
function Off({ t }: { t: Table }) {
  const p = t.play, s = t.s.view.value, u = s.units[p.acting.value], had = u.carry.map((i) => s.objs[i]?.name).filter(Boolean) as string[], ends = lastOut(s, u.id);
  return <ul class="warn">{ends && <li><Rich text={ends} /></li>}<li>{u.name} leaves the battlefield{had.length ? ` with the ${list(had)}` : ' with nothing in hand'}, and takes no further part in this battle.</li></ul>;
}
/** Whoever acts stands at the way out with a reason to go, and nothing on the map says how. */
function atExit(p: Play): string | null {
  const a = p.ask.value, u = p.acting.value;
  if (a?.point !== 'act' || u < 0 || !p.s.q.exits?.(u)?.length || !p.buttons.value.some((b) => b.id === 'leave' && !b.no)) return null;
  const me = p.s.view.value.units[u];
  return p.s.q.targets(u, 'leave', [], []).squares.includes(me.sq) ? `${me.name} stands at the way out. Tap them on the map to leave the battlefield, or press Move.` : null;
}
function Said({ p }: { p: Play }) { const x = p.said.value, luck = /\bLuck\b/.test(x ?? ''); return x ? <p class="said" role="alert">{x}{!/ to undo\b/.test(x) && <> <button type="button" class="term" onClick={() => show(luck ? 'rule.2-10' : p.button.value?.ent ?? 'rule.4-2')}>The rule</button></>}</p> : null; }

/** The part of the dock that gives way when there is not enough room. Its last line says so, for nothing else would. */
function Scroll({ cls, more: what = 'More below', children }: { cls?: string; /** What lies below, when that is known. */ more?: string; children: ComponentChildren }) {
  const ref = useRef<HTMLDivElement>(null), [more, set] = useState(false), look = (): void => {
    const d = ref.current;
    if (!d) return;
    // The row of targets reaches past the edge, and what is pressed there must not draw the words aside.
    if (d.scrollLeft) d.scrollLeft = 0;
    // A hair too much is no reason to scroll, and yet it would cost the last frame its lower edge: the gap above gives way for it.
    d.style.marginTop = ''; const over = d.scrollHeight - d.clientHeight; if (over > 0 && over <= 6) d.style.marginTop = `${-over}px`;
    const left = d.scrollHeight - d.scrollTop - d.clientHeight > 6;
    set(left);
    // A line is shown whole, or not at all: what the edge would cut through waits below it.
    d.style.clipPath = '';
    if (!left) return;
    const end = d.getBoundingClientRect().bottom, all = document.createRange(); all.selectNodeContents(d);
    const whole = [...d.querySelectorAll<HTMLElement>('button, .statbar, .react-row')].map((x) => x.getBoundingClientRect()), lines = [...all.getClientRects()].filter((x) => x.height < 50 && !whole.some((y) => Math.abs(y.top - x.top) < 1 && Math.abs(y.height - x.height) < 1)), top = d.getBoundingClientRect().top;
    let cut = end;
    for (const r of lines) if (r.height > 3 && r.top < cut - 1 && r.bottom > cut + 1) cut = Math.min(cut, r.top);
    // An answer that is cut begins below the edge as a whole, unless that would leave an empty band where its first lines have room.
    let box = cut; for (const r of whole) if (r.top > top + 1 && r.top < box - 1 && r.bottom > box + 1) box = r.top;
    // Its upper edge alone says nothing: at least one line of its words has to show.
    if (box < cut && (end - box < 26 || !lines.some((r) => r.height > 3 && r.top >= box && r.bottom <= cut + 1))) cut = box;
    // On a wide screen each sentence of an objective stands by itself, and one that has no room for its end waits below as a whole.
    for (const r of [...d.querySelectorAll('.goals small')].map((x) => x.getBoundingClientRect())) if (r.top > top + 1 && r.top < cut - 1 && r.bottom > cut + 1) cut = r.top;
    if (cut < end && end - cut < d.clientHeight * 0.75) d.style.clipPath = `inset(0 0 ${Math.ceil(end - cut)}px 0)`;
  };
  useLayoutEffect(look);
  useEffect(() => { const o = new ResizeObserver(look); o.observe(ref.current!); return () => o.disconnect(); }, []);
  return <div class="give-box"><div class={cx('give', cls)} ref={ref} onScroll={look}>{children}</div>{more && <p class="more" aria-hidden="true">{what}<svg viewBox="0 0 10 10"><path d="M1 2L9 2L5 9Z" /></svg></p>}</div>;
}
/** "Open the Chest: Treasure Chest" says one thing twice, and "Pick up: Satchel" is no sentence. */
const tidy = (label: string): string => { if (/^Pick up: /.test(label)) return label.replace(': ', ' the '); label = label.replace(/^Pick up the ([^:]+): (?=.*\1$)/, 'Pick up the '); const m = /^(.+ the )([^:]+): (.+)$/.exec(label); return m && (m[3].toLowerCase().endsWith(m[2].toLowerCase()) || m[3].replace(/^the /i, '').toLowerCase().startsWith(`${m[2].toLowerCase()} `)) ? m[1] + m[3].replace(/^the /i, '') : label; };

/** What an Empower does, in the words of the Power: 'Speed reduction becomes 5"' says more than 'Speed -5"'. */
function empowers(b: ActionButton, o: { id: string; label: string }): ComponentChildren {
  const text = textOf(entry(b.ent)?.e) ?? '', l = [...text.matchAll(/\[Empower[^\]]*\](?::\*\*|\*\*:|:)?\s*(.+)/g)].map((m) => m[1].trim()), all = (b.opts ?? []).filter((x) => x.id.startsWith('emp:')), say = l.length === all.length ? l[all.findIndex((x) => x.id === o.id)] : undefined;
  return say && say.length < 120 ? <>Empower: <Rich text={say} /></> : /^\d/.test(o.label) ? `Empower it to ${o.label}` : `Empower: ${o.label}`;
}
const times = (n: number): string => ['', 'once', 'twice'][n] ?? `${n} times`;
/** The row of targets slides on a phone. Whoever has the focus stands in it whole, and not under its edge. */
const inRow = (e: { currentTarget: HTMLElement; target: EventTarget | null }): void => slide(e.currentTarget, (e.target as HTMLElement).closest('.target'));
function slide(row: HTMLElement, b: Element | null): void {
  if (!b) return;
  const r = row.getBoundingClientRect(), x = b.getBoundingClientRect(), gap = 12;
  if (x.width + 2 * gap > r.width || x.left < r.left + gap) row.scrollLeft -= r.left + gap - x.left; else if (x.right > r.right - gap) row.scrollLeft += x.right - r.right + gap;
}
/** What is being chosen, what it would do, and the button that does it. */
function Choosing({ t }: { t: Table }) {
  const box = useRef<HTMLDivElement>(null), [tight, squeeze] = useState(false), rem = 0.16 * settings.value.text;
  // Two columns need room for the words of both. With large text a wide screen reads like a phone here: one column, what the choice does first, and all of it can be scrolled to.
  useLayoutEffect(() => { const look = (): void => { squeeze(!narrow.value && !!box.current && box.current.clientWidth < 26 * rem); }, o = new ResizeObserver(look); look(); o.observe(box.current!); return () => o.disconnect(); }, [rem]);
  const one = narrow.value || tight;
  // Whoever is chosen on the map is seen in the row as well.
  const row0 = (t.play.part.value.u ?? []).join();
  useLayoutEffect(() => { const row = box.current?.querySelector<HTMLElement>('.targets'); if (row && row0) slide(row, row.querySelector('.target.chosen')); }, [row0]);
  const p = t.play, s = t.s.view.value, b = p.button.value, far = p.far.value, plan = p.plan.value, n = p.need.value, tg = p.targets.value, a = p.ask.value!, u = s.units[a.u];
  const picked = p.part.value.u ?? p.sels.value[0]?.u ?? [], who = far ? [far.u] : picked, name = far ? `Move, then ${far.a.label}` : b ? tidy(b.label) : p.walk.value ? 'Move' : a.title;
  const total = far ? { ap: far.a.ap } : b?.cost ?? (p.path.value && p.acting.value >= 0 ? p.buttons.value.find((x) => x.id === 'move')?.cost : undefined);
  const moving = (p.loose.value >= 0) && (narrow.value || matchMedia('(pointer: coarse)').matches);
  // The way says for itself whom it provokes and what it wakes.
  const notes = [...new Set([...(plan?.pre.notes ?? []), ...(far?.a.notes ?? [])])].filter((x) => !(far || p.path.value) || (!/^(Provokes|Wakes) /.test(x) && !(p.far.value?.a.path ?? p.path.value)?.risks.includes(x)));
  // A Power that does harm asks for an enemy first, and one that helps for a friend.
  const strikes = b?.group === 'fight' || !!tg?.harms || (!!b && /\bdamage\b|\benem(y|ies)\b/i.test(textOf(entry(b.ent)?.e) ?? '') && !/\b(restores?|heals?)\b/i.test(does(b.ent) ?? ''));
  // Harm for one's own side is never a matter of course: who it is stands there before it is done, and nobody is chosen without a word.
  const spares = !far && p.spares(tg), own = far || !tg?.harms ? [] : picked.filter((x) => s.units[x]?.side === u.side), whom = (x: Uid): string => (x === a.u ? `${s.units[x].name}, who ${b?.group === 'power' ? 'casts' : 'uses'} it` : s.units[x].name);
  // Targets that are named one after another: how many there are, and who has been named, stands there from the first tap on.
  const tally = far ? null : p.tally.value, named = tally && [...new Set(tally.who)].map((x) => { const k = tally.who.filter((y) => y === x).length; return `${s.units[x].name}${k > 1 ? `, ${times(k)}` : ''}`; });
  const multi = n && n.max > 1, count = (p.part.value.u ?? p.part.value.sq ?? p.part.value.o ?? []).length;
  const opts = b?.opts && b.opts.length > 0 && <div class="opts">{b.opts.map((o) => <button key={o.id} type="button" class="check" role="switch" aria-checked={p.opts.value.includes(o.id)} onClick={() => p.option(o.id)}><i aria-hidden="true" /><span>{/^(Cone|Line|Aura|Explosion|Wall)\b/.test(o.label) ? `Shape it as a ${o.label}` : o.id.startsWith('emp:') ? empowers(b, o) : o.label}{o.no && <small> {o.no}</small>}</span><Cost c={o.cost} /></button>)}</div>;
  // Those who cannot be chosen are crossed out on the map, and a tap there says why. The list has room for them only when it is short.
  const few = !!tg && (tg.units.length <= 6 || tg.units.every((x) => x.no));
  const many = n?.k === 'unit' && tg && (!plan || own.length > 0 || tg.units.filter((x) => !x.no).length > 1 || (!!plan.pre.waste && tg.units.length > 1)), targets = many && <div class="targets" role="group" aria-label="Targets" onFocusCapture={inRow}>{tg.units.filter((x) => !x.no || few).sort((x, y) => Number(!!x.no) - Number(!!y.no) || (strikes ? Number(s.units[x.u].side === u.side) - Number(s.units[y.u].side === u.side) : 0)).slice(0, 14).map((x) => <button key={x.u} type="button" class={cx('target', x.no && 'no', p.part.value.u?.includes(x.u) && 'chosen')} aria-pressed={!!p.part.value.u?.includes(x.u)} onClick={() => p.unit(x.u)}><Face of={faceOf(s.units[x.u], s.units)} name={s.units[x.u].name} side={s.units[x.u].side} /><span>{s.units[x.u].name}<small>{x.no ?? `${strikes && x.u === a.u ? (b?.group === 'power' ? 'The caster, ' : 'This Hero, ') : strikes && s.units[x.u].side === u.side ? 'Ally, ' : ''}${vital(s.units[x.u])}${x.cover ? ', Cover' : ''}${tally?.who.includes(x.u) ? `, chosen ${times(tally.who.filter((y) => y === x.u).length)}` : ''}`}</small></span></button>)}</div>;
  const grip = b?.id === 'gear' && tg ? gripWords(s, u, tg.picks, 'below') : null;
  const bad = [...(own.length ? [`It harms ${list(own.map(whom))}: your own side.`] : []), ...dangers(t), ...notes], warn = <>{p.leaving.value && <Off t={t} />}{bad.length > 0 && <ul class="warn">{bad.map((x) => <li key={x}><Rich text={x} /></li>)}</ul>}</>;
  const adds = plan && !far ? addsSay(plan.pre) : null;
  const chances = <>
    {plan?.pre.blood ? <p class="way"><b>Always takes effect.</b> <Rich text={bloodSays(u, plan.pre.blood)} /></p> : plan?.pre.check !== undefined && <p class="way"><b>{pct(plan.pre.check)}</b> to {b?.group === 'power' ? 'cast it' : 'succeed'}</p>}
    {!!plan?.pre.tests?.length && !far && testsSay(s, plan.pre.tests, !plan.pre.blood && (plan.pre.check ?? 1) < 1).map((x) => <p key={x} class="way"><Rich text={x} /></p>)}
    {plan && !far && <Odds t={t} p={plan.pre} cast={b?.group === 'power' && !plan.pre.blood ? plan.pre.check : 1} />}{plan && !far && gainsSay(s, plan.pre, !plan.pre.blood && (plan.pre.check ?? 1) < 1).map((x) => <p key={x} class={plan.pre.waste ? 'said' : 'way'}><Rich text={x} links={!/\*\*\d+\.\d/.test(x)} /></p>)}{adds && <p class="quiet">{adds}</p>}{far?.a.odds && <Odds t={t} p={{ odds: [far.a.odds], reactions: far.a.reactions ?? [] }} />}
  </>;
  // On a wide screen the list of targets keeps its side, and what the choice does stands over the button that does it.
  const aside = !one && !!many;
  // Why something cannot be is the answer to the last tap: on a phone it stands above what scrolls, or nobody would see it.
  const says = <><Said p={p} />{plan?.no && plan.no !== p.said.value && <p class="said">{plan.no}</p>}</>;
  const nobody = (n?.k === 'dir' || (n?.k === 'area' && p.part.value.at !== undefined)) && !!plan && !plan.pre.hits.length, does1 = b && !far ? handled(s, b.ent, p.part.value.o?.[0] ?? p.sels.value[0]?.o?.[0]) ?? purpose(s, u, b, picked[0], p.part.value.ids?.[0]) : null, words = does1 ?? (b && !far && (b.group === 'power' || (b.group === 'item' && b.id !== 'gear') || /^ability:/.test(b.id)) && !nobody ? deed(s, u, b, one ? 240 : 330) : null), about = one && !does1 && plan?.pre.odds.length ? null : words;
  const asks = <>{n && !p.filled.value && !far && !tally && <p class="ask">{n.label}{multi ? `, ${n.min === n.max ? n.max : `up to ${n.max}`}` : ''}.{n.k === 'dir' ? ' Tap the map on the side that it should face, or press Turn.' : p.leaving.value ? ' The marked squares are on the edge.' : ''}</p>}{spares && !own.length && <p class="said">No enemy can be chosen now, {tg!.units.some((x) => !x.no && x.u !== a.u) ? 'only your own side' : `only ${whom(a.u)}`}.</p>}</>, tells = about && <p class="quiet"><Rich text={about} /></p>;
  return (
    <div ref={box} class={cx('choosing', tight && 'is-tight', moving && 'has-nudge', many && 'has-targets')}>
      <header><h2>{name}{who.length > 0 && !tally && <small> {who.map((x) => s.units[x].name).join(', ')}</small>}</h2><Cost c={total} />{b?.ent && <button type="button" class="card-link" onClick={() => show(b.ent)}>Card</button>}</header>
      {one && says}
      <Scroll cls="choosing-body" more={many && !(one && opts) && (one || !plan) ? 'More targets below' : undefined}>
        {moving && <Nudge p={p} />}
        <div>
          {tally && <p class="ask so-far" role="status">{tally.who.length > 0 && <b>{tally.who.length} of {tally.of}: {named!.join('; ')}. </b>}{tally.who.length < tally.of && !p.filled.value && <>{n!.label}, {tally.who.length + 1} of {tally.of}.</>}{tally.who.length < tally.of && tally.twice && ' The same one can be chosen again.'}</p>}
          {!one && targets}{!aside && warn}
          {!aside && chances}{!aside && tells}
          <Way t={t} bad={bad} />
          {nobody && <p class="said">Nobody is inside, so this would hit nobody.</p>}
          {!aside && asks}
          {multi && count > 0 && <p class="quiet">{count} of {n.max} chosen.</p>}
          {one && targets}
          {b?.id === 'gear' && <p class="quiet">Now: {gripName(s, u, 'keep', '').name}.</p>}{(n?.k === 'pick' || n?.k === 'item') && tg && <div class="options">{(b?.id === 'gear' ? gripsOnce(s, u, tg.picks) : tg.picks).map((x) => { const on = n.k === 'item' ? p.part.value.o?.includes(Number(x.id)) : p.part.value.ids?.includes(x.id); return <button key={x.id} type="button" class={cx('option', x.no && 'no', on && 'chosen')} aria-pressed={!!on} onClick={() => p.pickOne(x.id, x.no)}><b>{b?.id === 'gear' ? gripName(s, u, x.id, x.label || 'Empty hands').name : x.label}</b>{grip && grip.does(gripName(s, u, x.id, x.label)) && <small>{grip.does(gripName(s, u, x.id, x.label))}</small>}{x.no && <small>{x.no}</small>}</button>; })}</div>}{grip && <Once l={grip.once} />}{b?.id === 'gear' && <p class="quiet">{narrow.value ? HANDS_SHORT : HANDS}</p>}
          {n?.k === 'object' && tg && <div class="options">{tg.objects.map((o) => <button key={o} type="button" class={cx('option', p.part.value.o?.includes(o) && 'chosen')} onClick={() => p.object(o)}><b>{s.objs.find((x) => x.id === o)?.name}</b></button>)}</div>}
          {far && <p class="quiet">{u.name} moves first. The attack follows if nothing stops them.</p>}
          {!one && says}
          {one && opts}
        </div>
      </Scroll>
      <div class="choosing-end">
        {!one && <Scroll cls="choosing-facts">{aside && asks}{aside && chances}{aside && warn}{opts}{aside && tells}</Scroll>}
      <footer>
        <Btn onClick={() => p.back()}>Back</Btn>
        {(n?.k === 'dir' || (n?.k === 'area' && p.part.value.at !== undefined && tg?.need?.k === 'area' && p.more.value === false && /×/.test(n.label))) && <Btn onClick={() => p.turn()}>Turn</Btn>}
        {p.to.value >= 0 && p.path.value && p.walk.value?.mode !== 'shift' && <Btn onClick={() => p.bend()} aria-label="Make the path pass through this square, and choose where it ends">Go through here</Btn>}
        {p.off.value && <Btn onClick={() => p.leaveHere()}>Leave from here</Btn>}
        <Btn kind={nobody || own.length || plan?.pre.waste ? 'line' : 'main'} no={p.ready.value ? undefined : plan?.no ?? n?.label ?? 'Not complete.'} onClick={() => { if (p.ready.value) p.confirm(); else p.said.value = plan?.no ?? (n ? `${n.label}.` : null); }}>{p.more.value ? 'Next' : far ? 'Move and attack' : b?.group === 'power' ? 'Cast' : b?.group === 'fight' ? (/^(attack|nat)/.test(b.id) ? 'Attack' : b.label) : p.leaving.value ? 'Leave' : p.walk.value ? 'Go' : b ? tidy(b.label) : 'Confirm'}</Btn>
      </footer>
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------- prompts */

function ReactPrompt({ t, a }: { t: Table; a: Ask }) {
  const o = t.react.value, s = t.s.view.value, u = s.units[a.u], hit = o && o.u >= 0 ? s.units[o.u] : undefined, lies = !!hit && hit.hp <= 0, blind = !!o?.vague && !o.follows, no = o && hit && !blind ? { ko: o.ko, avg: o.avg } : null, about = s.srcs.find((x) => x.id === Number(a.ctx.sid));
  // One question comes for each Hero in an area, and the last of them stands alone: it still says whose Reaction it is.
  const many = new Set(a.options.flatMap((c) => (c.u !== undefined ? [c.u] : []))).size > 1 || new Set([...(about?.tg ?? []), ...(about?.aff ?? [])].filter((x) => s.units[x]?.side === a.side)).size > 1;
  const falls = lowly(s), foe = s.units[Number(a.ctx.mover ?? s.srcs.find((x) => x.id === Number(a.ctx.sid))?.by ?? -1)];
  // They stand in the order in which the question names them, and those who react as well.
  const named = [...(about?.tg ?? []), ...(about?.aff ?? [])], place = (v: Uid): number => { const i = named.indexOf(v); return i < 0 ? 99 : i; };
  // Of several people at risk, each has a name beside each number, and what they face now stands once, with the last answer.
  const risks = o && hit && !blind ? [{ u: hit.id, ko: o.ko, avg: o.avg }, ...[...new Map(o.options.flatMap((x) => (x.for !== undefined && x.was ? [[x.for, x.was] as const] : [])))].map(([v, w]) => ({ u: v, ko: w.ko, avg: w.avg }))].sort((x, y) => place(x.u) - place(y.u)) : [];
  const line = (x: { works?: number; ko: number; avg: number; note?: string; for?: Uid; was?: object } | undefined | null, by?: Uid): ComponentChildren => x && <>{risks.length > 1 && (x.for ?? hit!.id) !== by && <span class="odd">{s.units[x.for ?? hit!.id].name}:</span>}{hit && !blind && (!lies || falls) && <span class="odd"><b>{pct(x.ko)}</b> {lies ? falls : 'Knocked Out'}</span>}{hit && !blind && <span class="odd"><b>{num(x.avg)}</b> damage</span>}{x.works !== undefined && <span class="odd"><b>{pct(x.works)}</b> to work</span>}{note(x) && <small>{note(x)}</small>}</>;
  const note = (x: { note?: string; was?: object }): string => { const n = (x.was ? x.note?.replace(/^Without it, .*? damage on average\.\s*/, '') : x.note) ?? ''; return foe?.kind === 'hero' && !own ? n.replace('to reduce it to 0 HP', 'to Knock them Out') : n; };
  // Something else than damage is at stake, or not yet damage: no numbers then, but the words of the book.
  const src = o?.vague ? about : undefined, said = src && !o?.follows ? rider(src.ent, src.name) : null, words = said && src && s.units[src.by] ? thirdPerson(said, s.units[src.by].name) : said, kept = hit && !lies && !blind && o!.ko > 0 ? t.s.q.keeps?.(hit.id) ?? [] : [];
  // Several who may react each have a part of the question to themselves.
  const folk = [...(o?.folk ?? [])].sort((x, y) => place(x.u) - place(y.u)), split = folk.length > 1 ? folk : null, guards = new Set(a.options.flatMap((c) => { const w = (c.data as { for?: Uid } | undefined)?.for; return c.id === 'no' || w === undefined || w < 0 ? [] : [w]; })), plain = a.options.every((c) => c.id === 'no' || !/reflex/.test(c.id));
  // On a phone the answers come first, for they are what the question asks for. Only who it is, their AP, and a warning that it is the last one stand above them.
  const short = narrow.value;
  const facts = (w: { u: Uid; ap: number; enemies?: number; again?: boolean; waits?: boolean }, part?: 'top' | 'rest'): ComponentChildren => {
    const n = s.units[w.u].name, more = w.enemies === undefined ? '' : w.again ? (w.enemies ? ` ${w.enemies} more ${w.enemies === 1 ? 'enemy' : 'enemies'} can attack them this round, and ${foe?.name ?? 'this one'} can attack again.` : ` Only ${foe?.name ?? 'this enemy'} can attack them again this round.`) : ` ${w.enemies || 'No'} more ${w.enemies === 1 ? 'enemy' : 'enemies'} can attack them this round.`;
    const last = w.waits && w.ap <= 1, top = <><b>{n}</b> has {w.ap} AP{!part || last || !w.waits ? '.' : ', and has not activated yet.'}</>, rest = `${more}${w.waits && !last && !part ? ` ${n} has not activated yet.` : ''}${hit?.id === w.u && kept.length ? ` ${list(kept)} may keep ${n} from falling, and these chances count it in.` : ''}`, warn = last && <strong> This is the last AP of a Hero who has not activated yet.</strong>;
    return part === 'rest' ? rest.trim() && <p class="quiet">{rest.trim().replace(/\bthem\b/, n)}</p> : <p class="quiet">{top}{part ? warn : <>{more && rest.startsWith(more) ? more : ''}{warn}{rest.slice(more.length)}</>}</p>;
  };
  const row = (c: Ask['options'][number], i: number): ComponentChildren => { const x = o?.options.find((y) => y.id === c.id), { ent, for: whom } = (c.data ?? {}) as { ent?: string; for?: Uid }, who = c.u !== undefined && many ? <span class={split ? 'sr' : undefined}>{s.units[c.u].name}: </span> : null, help = whom !== undefined && whom >= 0 && c.u !== undefined && whom !== c.u && guards.size > 1 ? ` for ${s.units[whom].name}` : ''; return (
    <div key={c.id} class="react-row"><button type="button" class={cx('option', c.id === 'no' && 'decline', c.no && 'no')} onClick={() => (c.no ? (t.play.said.value = c.no) : t.play.answer(c.id))}><b><kbd>{i + 1}</kbd>{who}{c.label}{help}</b><Cost c={c.cost} /><span class="odd-line">{c.id === 'no' && risks.length > 1 ? risks.map((r) => <span key={r.u} class="odd">{s.units[r.u].name}: <b>{pct(r.ko)}</b> {s.units[r.u].hp > 0 ? 'Knocked Out' : falls || 'hurt'}, <b>{num(r.avg)}</b> damage</span>) : line(c.id === 'no' ? no : x, c.u)}{c.no && <small>{c.no}</small>}</span></button>{ent && <button type="button" class="card-link" onClick={() => show(ent)} aria-label={`${c.label}: the rule`}>Rule</button>}</div>
  ); };
  const all = a.options.map((c, i) => [c, i] as const);
  // Whoever walks out of reach gives a free strike away (5.5.4): that is what this question is about, and not the Move.
  // One's own attack asks before its dice are rolled: what the answer does for it, and not that no damage is at stake (1441, 2658).
  const own = !!src && src.damaging && s.units[src.by]?.side === a.side && src.tg.length > 0, boon = own ? a.options.flatMap((c) => { const e = (c.data as { ent?: string } | undefined)?.ent, who = s.units[c.u ?? a.u].name, x = c.id === 'no' ? null : /\bConviction$/.test(c.label) ? `Declared before the dice. If a base die that ${who} keeps shows 1, it is rolled again, and the AP is spent only then.` : e ? rider(e, c.label) : null; return x ? [{ name: c.label, text: thirdPerson(x, who) }] : []; }) : [];
  const how = (l: Ask['options']): string => { const m = l.map((c) => o?.options.find((x) => x.id === c.id)?.mode), prone = !!foe && foe.cond.some((c) => c.c === 'prone'); return m.every((x) => x === undefined || x === -1) ? ', with Disadvantage.' : m.every((x) => x === 1) ? ', with Advantage.' : m.every((x) => x === 0) ? `. ${prone ? `${foe!.name} is Prone, which gives Advantage, and that cancels the` : 'Nothing is left of the'} Disadvantage of a Reflex Attack.` : '.'; };
  const strikes = a.options.filter((c) => c.id !== 'no' && /reflex/.test(c.id)), leaves = (a.ctx.w === 'leave' || a.ctx.w === 'shift') && foe && strikes.length ? `Before they get away, ${list([...new Set(strikes.map((c) => s.units[c.u ?? a.u].name))], 'or')} may spend ${strikes[0].cost?.ap ?? 1} AP to strike at them once${how(strikes)}` : null;
  // Whoever answers has to know that the Power came with a natural 20: it is worse than its card says.
  const crit = o?.crit ? <p class="quiet"><b>A natural 20:</b> {about?.name ?? 'it'} is a Critical Cast.{o.crit === 'dice' ? ` It rolls one more damage die${hit ? ', which these chances count' : ''}.` : ''}</p> : null;
  const about1 = <>
      {leaves ? <p class="quiet">{leaves}</p> : o?.follows ? <p class="quiet">{src?.name} does no damage by itself. When it works, {foe?.name ?? 'the enemy'} attacks with {o.follows} at once, and that attack asks about Reactions again. The chances are those of both together.</p> : own ? <>{boon.map((x) => <p key={x.name} class="quiet own"><b>{x.name}:</b> <Rich text={x.text} /></p>)}</> : o?.vague && <p class="quiet">{words ? <><b>{src!.name}:</b> <Rich text={words} /></> : src?.name ? `${src.name} does no damage by itself.` : 'No damage is at stake.'}</p>}
      {split && plain && guards.size > 0 && <p class="quiet">{guards.size > 1 ? 'Each of them may use one Reaction against it, one after the other.' : `Only one Reaction can protect ${s.units[[...guards][0]].name} from it.`}</p>}
    {(o?.parts ?? 1) > 1 && <p class="quiet">{about?.name ?? 'It'} strikes {s.units[o!.u].name} {times(o!.parts!)}, and the numbers here count all of them. Before each strike the game asks once more, and only then can a Dodge be chosen.</p>}
  </>;
  return (
    <Prompt a={a} t={t} link="Card" foot={<div class="options reacts">{all.filter(([c]) => c.id === 'no').map(([c, i]) => row(c, i))}</div>}>
      {lies && <ul class="warn"><li>{after(s, hit!.name)}</li></ul>}
      {crit}{!short && about1}
      <div class={split ? 'options' : 'options reacts'}>
        {!split && facts({ u: a.u, ap: u.ap, enemies: o?.enemies, again: o?.again, waits: o?.waits }, short ? 'top' : undefined)}
        {split ? split.map((w) => { const own = all.filter(([c]) => c.id !== 'no' && (c.u ?? a.u) === w.u); return <section key={w.u} class="react-folk" aria-label={s.units[w.u].name}>{facts(w, short ? 'top' : undefined)}<div class="options reacts">{own.map(([c, i]) => row(c, i))}</div>{short && facts(w, 'rest')}</section>; }) : all.filter(([c]) => c.id !== 'no').map(([c, i]) => row(c, i))}
      </div>
      {short && <>{!split && facts({ u: a.u, ap: u.ap, enemies: o?.enemies, again: o?.again, waits: o?.waits }, 'rest')}{about1}</>}
    </Prompt>
  );
}
/** What the book says of one ability in an entry, or of the entry itself when it bears that name. */
function rider(ent: string, name: string): string | null {
  const e = entry(ent)?.e, text = e && textOf(e), at = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return !text ? null : new RegExp(`\\*\\*${at}(?: \\([^)]*\\))?:\\*\\*\\s*(.+)`).exec(text)?.[1] ?? tells(ent, name);
}
function Prompt({ a, t, children, foot, link = 'Rule' }: { a: Ask; t: Table; /** What the link beside the question is called. */ link?: string; children: ComponentChildren; /** Always in sight, whatever has to give way. */ foot?: ComponentChildren }) {
  const u = a.u >= 0 ? t.s.view.value.units[a.u] : undefined;
  // The game asks all of its setup under one rule. What is in the hands has a rule of its own.
  const ent = a.ctx.k === 'hands' ? (t.s.view.value.rules.id === 'learn' ? 'rule.a-3' : 'rule.7-2') : a.ent;
  return <div class="prompt" key={a.n} role="group" aria-label={heading(a, t.s.view.value)}><header>{u && <Face of={faceOf(u, t.s.view.value.units)} name={u.name} side={u.side} />}<h2 class={heading(a, t.s.view.value).length > 40 ? 'long' : undefined}>{heading(a, t.s.view.value)}</h2>{ent && <button type="button" class="card-link" onClick={() => show(ent)}>{link}</button>}</header><Scroll>{children}<Said p={t.play} /></Scroll>{foot && <div class="prompt-foot">{foot}</div>}</div>;
}
/** What any damage does to somebody at 0 HP, in one or two words beside its chance. */
const lowly = (s: State): string => (s.rules.koDamageRemoves ? 'removed' : s.rules.wounds ? 'a Wound' : '');
/** What more damage means for somebody at 0 HP (16570, and 2.10 of the core rules). */
const after = (s: State, name: string): string => (s.rules.koDamageRemoves ? `Any more damage removes ${name} from this game: they are Knocked Out already.` : s.rules.wounds ? `Any more damage gives ${name} a Wound, and a third Wound means death: they are Knocked Out already.` : `${name} is Knocked Out already.`);
/** Is a question about going somewhere, so that 'No' means to stay? */
const goes = (a: Ask): boolean => a.domain === 'path' || a.options.some((o) => o.sq !== undefined) || a.options.some((o) => o.id === 'yes' && /\b(Shift|Move|Teleport)\b/.test(o.label));
/** Of several who may pay for one new roll: how much Luck each has, and why it is theirs to mend (2.10). */
function pays(s: State, a: Ask, id: Uid | undefined): string | null { const u = id === undefined ? undefined : s.units[id]; return u ? `${u.luck} Luck left.${a.ctx.u === u.id ? '' : a.ctx.k === 'check' ? ` The Check affects ${u.name} too.` : ` The roll affects ${u.name}.`}` : null; }
/** What a Luck Point can do for this roll: whose it is, for whom a new one is better, and what hangs on it. */
function LuckText({ t, a }: { t: Table; a: Ask }) {
  const l = t.luck.value, s = t.s.view.value, x = s.srcs.find((y) => y.id === a.ctx.sid), by = x && x.by >= 0 ? s.units[x.by] : undefined, roller = typeof a.ctx.u === 'number' ? s.units[a.ctx.u] : by, low = fallen(t, a), chance = l && <b>{pct(a.ctx.k === 'damage' ? l.other ?? l.better : l.better)}</b>;
  if (!l) return null;
  if (a.ctx.k === 'damage') {
    const ours = by?.side === a.side, f = l.face, who = f ? s.units[f.u] : undefined, hero = who?.kind === 'hero';
    return <>
      {low && <ul class="warn"><li>{after(s, low)}</li></ul>}
      <p class="way">{ours ? <>{chance} that a new roll does more damage.</> : <>{chance} that a new roll does less damage{who && a.title && (x?.tg.length ?? 0) > 1 ? ` to ${who.name}` : ''}.</>}</p>
      {!low && f && who && ours && <p class="quiet">Now: {num(f.avg)} damage to {who.name}, and {pct(f.ko)} that they are {hero ? 'Knocked Out' : 'defeated'}.</p>}
      {!f && l.stake && <p class="quiet">{l.stake}</p>}
    </>;
  }
  const mine = roller?.side === a.side;
  return <><p class="way">{mine ? <>{chance} that a new roll {/passes already/.test(l.stake ?? '') ? 'is better' : 'succeeds'}.</> : <>{chance} that a new roll fails, and you want {roller?.name ?? 'them'} to fail.</>}</p>{low && <ul class="warn"><li>{after(s, low)}</li></ul>}{l.stake && <p class="quiet">{l.stake}</p>}</>;
}
/** What each of the two answers means for the one who is hit, in the answer itself: so it stands in sight on the smallest screen. */
function luckSays(t: Table, a: Ask, id: string): string | null {
  const l = t.luck.value, s = t.s.view.value, f = l?.face, who = f && s.units[f.u], x = s.srcs.find((y) => y.id === a.ctx.sid);
  if (!l || !f || !who || a.ctx.k !== 'damage' || (x && x.by >= 0 && s.units[x.by].side === a.side)) return null;
  const low = lowly(s);
  if (who.hp <= 0) return !low ? (id === 'no' ? `${num(f.avg)} damage.` : null) : id === 'no' ? `${num(f.avg)} damage, ${pct(f.ko)} ${low}.` : `Then ${pct(1 - f.saves)} ${low}.`;
  const out = who.kind === 'hero' ? 'Knocked Out' : 'defeated';
  return id === 'no' ? `${num(f.avg)} damage, ${pct(f.ko)} ${out}.` : `Then ${pct(1 - f.saves)} ${out}.`;
}
/** What a question of the setup is about, for somebody who meets it for the first time. The numbers are those of the scenario (17643 to 17665). */
function aid(t: Table, a: Ask): string | null {
  const s = t.s.view.value, what = String(a.ctx.what ?? ''), us = s.parties[0]?.name;
  if (a.point === 'initiative.order' || /Initiative/.test(a.title)) return us ? `Your party is ${company(us)}.` : null;
  if (a.ent === 'anc.human.determined-resolve') return resolveSays(s, a.u);
  if (s.opts.scenario === 'scn.basic-1' && /Monster Entry marker/.test(what)) return `${/fourth/.test(what) ? 'The Ogre sleeps at this marker, Resting, and a Satchel worth 4c lies on it.' : 'A Monster Group starts at each marker, and a Satchel worth 4c lies on it.'} A marker stands 5" to 7" from the centre, at least 4" from every other marker, and outside both deployment zones. Those are the marked squares.`;
  if (s.opts.scenario === 'scn.learn-1' && Array.isArray(a.ctx.zones)) return 'Your Heroes start within 4" of the edge you choose, and the rivals within 4" of the opposite one. This map is square, so its edges are alike.';
  if (/^Choose your deployment edge/.test(a.title)) return 'Your Heroes start here, and carry the treasure out here. The rivals take the opposite edge.';
  if (/^Choose your (short|long) edge/.test(a.title)) return `Your Heroes start at the edge you choose${s.parties[1] ? ', and the rivals at the other' : ''}.`;
  if (/^Who carries your Torch/.test(a.title)) return narrow.value ? 'Its Light reaches 3", only while it is in hand. What this Hero holds is asked next.' : 'Its Light reaches 3", and shines only while the Torch is in hand. What this Hero holds is asked next, and may be the Torch.';
  if (a.ctx.k === 'hands') return HANDS;
  if (a.ctx.k === 'sec') { const id = String(a.ctx.id ?? ''), g = t.s.brief.value.goals.find((x) => x.ent === id); if (/Small Footprint/.test(what)) return FOOT; if (g?.text) return `${g.name}: ${g.text}`; }
  if (/^Aggressive: toward whom/.test(a.title)) return `Before their first action, ${s.units[a.u]?.name ?? 'this Hero'} may move up to 2" toward the nearest enemy in sight, at no cost. These are equally near, so you choose which. The square is asked next, and staying is still possible then.`;
  if (a.ctx.force && s.units[Number(a.ctx.u)]) { // Who moves whom, how far, and what the answers mean (4.4.6).
    const v = s.units[Number(a.ctx.u)].name, by = s.units[Number(a.ctx.by)]?.name, k = a.ctx.force === 'push' ? 'Pushes' : a.ctx.force === 'pull' ? 'Pulls' : 'Slides', cause = a.ctx.cause && !/^(Push|Pull|Slide)$/.test(String(a.ctx.cause)) ? ` with ${a.ctx.cause}` : '', most = `${a.options.some((o) => o.id === 'no') || /how far/.test(a.title) ? 'up to ' : ''}${Number(a.ctx.far)}"`;
    return `${by ?? 'It'} ${k} ${v} ${most}${cause}. Choose the square where ${v} comes to stand, on the map or here.${a.options.some((o) => /Collision/.test(o.label)) ? ' **Collision**: something stops them on the way.' : ''}`;
  }
  const placed = a.point === 'setup' ? PLACED.find(([x]) => what.endsWith(x)) : undefined;
  if (placed) return placed[1];
  if (a.domain === 'path') return `${t.play.bound() ?? 'Choose a marked square'}, or stay.`;
  if (a.point === 'pick' && a.options.some((o) => o.id === 'no') && a.options.some((o) => o.sq !== undefined)) return 'Choose a marked square on the map, or a direction here, or stay.';
  return null;
}
/** What the parties place in turn before the battle, what it is for, and where it may stand (13434, 13454; 14343, 14379; 14005). */
const PLACED: readonly (readonly [what: string, says: string])[] = [
  ['an Arcane Treasure Chest', 'The Chests are what the battle is fought for. A Hero beside one loots it: Interact [1 AP], or Interact [2 AP] and an INT Check when it is Magically Sealed. What each holds stays hidden until then. The parties place them in turn, at least 6" apart, and at least 8" from any deployment zone.'],
  ['an Offering Pile', 'One Pile hides the Sunstone Amulet, and the others hold Coins. Nobody knows which until a Hero beside it loots it: Interact [1 AP]. The parties place them in turn in the encampment.'],
  ['a Pressure Plate', 'The first Hero to move within 1" of it makes a DEX Check, and on a failure is hurt, Blinded, or Immobilized, or wakes the nearest Monster Group. The parties place them in turn in corridors, and not in Deep Sand.'],
];
const FOOT = 'These tracks lead to a Lost Child, who is worth Coins to the party that leads them off the map. Beside Footprint 1, and then Footprint 2: Interact [1 AP] and an INT Check. The second lies on the straight way from the first to the nearest edge of the map, halfway there, and the Child appears within 2" of it. A square near your own Heroes saves them AP.';
const HANDS = 'The weapon named first strikes first. A shield does nothing by itself: its AV counts only when the Hero uses the Block Reaction. The averages count exploding dice, and what the Hero adds by ability.', HANDS_SHORT = 'The first weapon strikes first. A shield counts only with the Block Reaction. The averages count exploding dice, and what the Hero adds by ability.';
/** A way to hold things, in words that tell the hands apart, with what each does. `keep`: what is in hand now. */
function gripName(s: State, u: Unit | undefined, id: string, label: string): { name: string; does: string; worth: number; l: { n: string; d: string }[] } {
  const x = id === 'keep' ? (u?.items ?? []).flatMap((it, i) => (it.slot === 'main' || it.slot === 'off' || it.slot === 'both' ? [[it.slot as string, String(i)]] : [])) : id.split(',').map((y) => y.split(':')).filter((y) => y.length === 2), of = (h: string): string | undefined => x.find((y) => y[0] === h)?.[1], arms = u ? armsOf(s, u.id, id) : [];
  const item = (i: string | undefined): { n: string; d: string; w: number; shield: boolean } => {
    const it = i === undefined ? undefined : u?.items[Number(i)], e = it && (entry(it.e)?.e as { name?: string; ad?: { raw: string }; av?: number } | undefined), mine = arms.filter((y) => y.i === Number(i)), arm = mine[0], thrown = mine.find((y) => y.how !== 'melee'), apart = arm && thrown && thrown !== arm && (thrown.dice !== arm.dice || Math.abs(thrown.avg - arm.avg) >= 0.05), more = arm?.by.length ? ` with ${list(arm.by)}` : '';
    const dice = (x: string): string => x.replace(/ ([-+]) /g, '\u00a0$1\u2060\u00a0');
    return { n: it ? C.title(it) : '', w: arm?.avg ?? 0, shield: !arm && !!e?.ad, d: apart ? `${dice(arm.dice)}, ${num(arm.avg)} on average in melee${more}. Thrown up to ${thrown.range}": ${dice(thrown.dice)}, ${num(thrown.avg)} on average` : arm ? `${dice(arm.dice)}, ${num(arm.avg)} on average${more}, ${[...(mine.some((y) => y.how === 'melee') ? ['melee'] : []), ...(thrown ? [`range ${thrown.range}"`] : [])].join(' or ')}` : e?.ad ? `${[`1${e.ad.raw}`, e.av || ''].filter(Boolean).join(' + ')} AV when Blocking` : /^gear\.torch$/.test(it?.e ?? '') ? 'Light 3" around the Hero while it is held, and none once it is put away' : '' };
  };
  if (!x.length) return { name: label || 'Empty hands', does: '', worth: 0, l: [] };
  if (of('both') !== undefined) { const b = item(of('both')); return { name: `${b.n}, in both hands`, does: b.d, worth: b.w, l: [b] }; }
  const l = [item(of('main')), item(of('off'))].filter((y) => y.n).sort((y, z) => Number(y.shield) - Number(z.shield));
  if (l.length < 2) return { name: l[0]?.n ?? label, does: l[0]?.d ?? '', worth: l[0]?.w ?? 0, l };
  // Two alike have the same to say.
  if (l[0].n === l[1].n) return { name: `Two of ${l[0].n}`, does: `Each: ${l[0].d}`, worth: l[0].w + l[1].w, l: [l[0]] };
  return { name: l[1].d && !l[1].shield ? `${l[0].n}, then ${l[1].n}` : `${l[0].n} and ${l[1].n}`, does: l.map((y) => (y.d ? `${y.n}: ${y.d}` : '')).filter(Boolean).join('. '), worth: l[0].w + l[1].w + (l[1].shield ? 2 : 0), l };
}
/** On a phone each thing says once, above the answers, what it does, when that is the same in every one of them. An answer then needs its name alone, unless something is different in it. */
function gripWords(s: State, u: Unit | undefined, l: readonly { id: string; label: string }[], where = 'above'): { once: { n: string; d: string }[]; does: (g: ReturnType<typeof gripName>) => string } {
  const all = l.flatMap((o) => gripName(s, u, o.id, o.label).l.filter((x) => x.d)), names = [...new Set(all.map((x) => x.n))], once = !narrow.value ? [] : names.map((n) => all.filter((x) => x.n === n)).filter((x) => x.length > 1 && x.every((y) => y.d === x[0].d)).map((x) => ({ n: x[0].n, d: x[0].d })), told = new Set(once.map((x) => x.n));
  return { once, does: (g) => (!once.length ? g.does : g.l.every((x) => !x.d || told.has(x.n)) ? '' : g.l.filter((x) => x.d).map((x) => (told.has(x.n) ? `${x.n}: see ${where}` : g.l.length > 1 ? `${x.n}: ${x.d}` : x.d)).join('. ')) };
}
const Once = ({ l }: { l: { n: string; d: string }[] }) => (l.length ? <ul class="arms">{l.map((x) => <li key={x.n}><b>{x.n}</b>: {x.d}</li>)}</ul> : null);
/** The same things in the same hands stand there once: two alike, or a shield that is named first. The strongest stand first. */
function gripsOnce<T extends { id: string }>(s: State, u: Unit | undefined, l: readonly T[]): T[] {
  const seen = new Set<string>(), shield = (i: string): boolean => /^shd\./.test(u?.items[Number(i)]?.e ?? ''), worth = new Map(l.map((o) => [o.id, gripName(s, u, o.id, '')]));
  const now = gripName(s, u, 'keep', '').name, out = l.filter((o) => { if (o.id !== 'keep' && worth.get(o.id)!.name === now) return false; const h = o.id.split(',').map((y) => y.split(':')), pair = h.length === 2; if (pair && shield(h[0][1]) && l.some((q) => q.id === `main:${h[1][1]},off:${h[0][1]}`)) return false; const k = pair || h[0].length === 2 ? h.map(([p, i]) => { const it = u?.items[Number(i)]; return `${p}${it?.e}|${it?.qual?.join('+') ?? ''}|${it?.plus ?? 0}`; }).join() : o.id; if (seen.has(k)) return false; seen.add(k); return true; });
  return out.sort((a, b) => Number(b.id === 'keep') - Number(a.id === 'keep') || worth.get(b.id)!.worth - worth.get(a.id)!.worth);
}
/** A direction needs no distance beside it, when each stands there once: "Northeast". */
const ways = (l: Ask['options'], w: number): Ask['options'] => { const cut = l.map((o) => /^((?:North|South|East|West)[a-z]*), [\d.]+"$/.exec(o.label)?.[1]), once = cut.filter(Boolean); return once.length && new Set(once).size === once.length ? l.map((o, i) => (cut[i] ? { ...o, label: `${cut[i]!}${o.sq === undefined ? '' : `, to ${squareName(w, o.sq)}`}` } : o)) : l; };
/** The one of ours that a source strikes, when they lie at 0 HP already: the chance to be Knocked Out says nothing then. */
function fallen(t: Table, a: Ask): string | null { const s = t.s.view.value, l = (s.srcs.find((x) => x.id === a.ctx.sid)?.tg ?? []).map((u) => s.units[u]).filter((u) => u && u.side === a.side); return l.length && l.every((u) => u.hp <= 0) ? l[0].name : null; }
function ListPrompt({ t, a }: { t: Table; a: Ask }) {
  // Edges of the map have a name as well as a place, so they stand here as buttons too. One combatant or nothing (`one`) is a yes or no.
  // Which effect comes first is a choice between names, and nothing on the map helps with it.
  const order = a.point === 'order', w = t.s.view.value.map.w, named = (o: Ask['options'][number]): boolean => o.sq !== undefined && o.label !== squareName(w, o.sq), p = t.play, multi = (a.max ?? 1) > 1, squares = a.options.some((o) => o.sq !== undefined && !named(o)), one = !multi && a.point !== 'activate' && a.options.some((o) => o.id === 'no') && a.options.filter((o) => unitOf(a, o) >= 0).length === 1, payers = a.point === 'luck' && a.options.filter((o) => o.id !== 'no').length > 1, units = !one && !order && !payers && a.options.some((o) => unitOf(a, o) >= 0), quick = !multi && !squares && !units, s = t.s.view.value;
  const free = squares || units ? a.options.filter((o) => (o.sq === undefined || named(o)) && unitOf(a, o) < 0) : a.options, chosen = a.options.filter((o) => p.chosen.value.includes(o.id)), hands = a.ctx.k === 'hands', holder = s.units[a.u], stays = goes(a), why = aid(t, a), small = a.ent && (a.domain === 'path' || one) && !(why && a.ent === 'anc.human.determined-resolve') ? tells(a.ent, nameOf(a.ent), a.domain === 'path' ? /\b(Shift|Move|Teleport)\b.*\d|\bmay\b.*\b(Shift|Move|Teleport)\b/i : undefined) : null, [every, all] = useState(false);
  const people = a.options.filter((o) => unitOf(a, o) >= 0), words = hands ? gripWords(s, holder, a.options) : null, share = shareWords(a), listed = share ? share.l : ways(hands ? gripsOnce(s, holder, a.options) : a.point === 'initiative.order' ? free.map((o) => ({ ...o, label: o.id === String(a.side < 0 ? 0 : a.side) ? `${o.label}, your party` : `${o.label}, the rivals` })) : free, w), few = share ? (every ? share.all : listed.slice(0, 4)) : hands && !every && listed.length > (words!.once.length ? 6 : 4) ? listed.slice(0, words!.once.length ? 5 : 3) : listed, total = share ? share.all.length : listed.length;
  // On a phone the portraits stay in sight under the map, so that this takes no more than the place of the action bar.
  if (a.point === 'activate' && narrow.value) return (
    <div class="dock slim picks" role="group" aria-label={a.title}>
      <p>{p.said.value ?? (chosen.length ? <b>{chosen[0].label}</b> : 'Who acts now? Press a portrait, or a piece on the map.')}</p>
      {!chosen.length && free.map((o) => <Btn key={o.id} no={o.no} onClick={() => p.answer(o.id)}>{o.label}</Btn>)}
      {chosen.length > 0 && <Btn onClick={() => p.back()}>Back</Btn>}{p.pick.value && <Btn kind="main" onClick={() => p.confirm()}>Activate</Btn>}
    </div>
  );
  const answers = few.length > 0 && <div class={cx('options', quick && 'quick', (hands || payers) && 'hands', !!words?.once.length && 'named')}>{few.map((o, i) => { const g = hands ? gripName(s, holder, o.id, o.label) : null, says = a.point === 'luck' ? luckSays(t, a, o.id) ?? (payers && o.id !== 'no' ? pays(s, a, o.u) : null) : does2(o), called = a.point === 'luck' && narrow.value ? o.label.replace(/spend Luck and reroll$/i, (x) => (x[0] === 'S' ? 'Reroll' : 'reroll')) : stays && o.id === 'no' && o.label === 'No' ? 'Stay' : share ? o.label.replace(/ (?=[+-]\d)/g, '\u00a0') : o.label; return <button key={o.id} type="button" class={cx('option', o.no && 'no', o.id === 'no' && 'decline', p.chosen.value.includes(o.id) && 'chosen')} aria-pressed={quick ? undefined : p.chosen.value.includes(o.id)} onClick={() => (o.no ? (p.said.value = o.no) : quick || !multi ? p.answer(o.id) : p.choose(o))}><b>{quick && <kbd>{i + 1}</kbd>}{g ? (o.id === 'keep' ? `As now: ${g.name}` : g.name) : called}</b>{g && words!.does(g) && <small>{words!.does(g)}</small>}{!/\d (Luck|AP|NRG)\b/.test(o.label) && <Cost c={o.cost} />}{says && <small class="says">{says}</small>}{o.no && <small>{o.no}</small>}</button>; })}</div>;
  // A question with two or three short answers keeps them in sight, under whatever has to be read first.
  const pinned: boolean = quick && !hands && few.length <= 3;
  const foot = <>{pinned && answers}{share && <div class="row for-me"><Btn small onClick={() => p.answer(share.all[0].id)}>Choose for me</Btn></div>}{t.s.view.value.phase === 'setup' && t.s.q.suggest?.(a) && !chosen.length && <div class="row for-me"><Btn small onClick={() => t.chooseForMe()}>Choose for me</Btn><Btn small kind="plain" onClick={() => t.chooseForMe(true)}>Choose the whole setup for me</Btn></div>}{(!quick || chosen.length > 0) && (chosen.length > 0 || multi || !!p.pick.value || (squares && p.loose.value >= 0 && narrow.value)) && <footer>{chosen.length > 0 && <Btn onClick={() => p.back()}>Back</Btn>}{squares && p.loose.value >= 0 && narrow.value && <Nudge p={p} />}{(p.pick.value || multi) && <Btn kind="main" no={p.pick.value ? undefined : `Choose ${a.min}.`} onClick={() => p.confirm()}>{a.point === 'activate' ? `Activate ${chosen[0]?.label ?? ''}` : 'Confirm'}</Btn>}</footer>}</>;
  return (
    <Prompt a={a} t={t} foot={foot}>
      {a.point === 'luck' && <LuckText t={t} a={a} />}
      {why && !hands && !(chosen.length && narrow.value) && <p class="quiet"><Rich text={why} links={why.includes('**')} /></p>}{share && <p class="quiet">{holder && ability(s, holder, 'INT') === share.n ? 'INT' : 'This Power'} {share.n < 0 ? `takes ${-share.n} from` : `adds ${share.n} to`} the damage. Share the points among its {share.of} damage instances, which strike in this order. Choose for me shares them as evenly as it can.</p>}{order && <p class="quiet">They happen at the same time, so you choose. The other follows at once.</p>}{small && <p class="quiet"><Rich text={small} /></p>}
      {(squares || (units && (s.phase !== 'setup' || chosen.length > 0 || people.some((o) => s.units[unitOf(a, o)].at === 'in')))) && <p class="ask">{chosen.length ? chosen.map((o) => (o.sq !== undefined ? `Square ${o.label}` : o.label)).join(', ') : squares ? `Choose a square on the map.${a.ctx.shape ? ' It is the north-west corner of the piece.' : ''}` : a.point === 'activate' ? 'Choose on the map, or press a portrait.' : `Choose on the map, or here${multi ? `, up to ${a.max}` : ''}.`}</p>}
      {units && a.point !== 'activate' && <div class={cx('targets', people.length > 2 && people.length <= 8 && 'pairs')}>{people.map((o) => { const x = s.units[unitOf(a, o)], [, who = o.label, but] = /^(.+?) \((.+)\)$/.exec(o.label) ?? [], next = /^Place (.+) first$/.exec(o.label)?.[1]; return <button key={o.id} type="button" class={cx('target', o.no && 'no', p.chosen.value.includes(o.id) && 'chosen')} aria-pressed={p.chosen.value.includes(o.id)} onClick={() => p.choose(o)}><Face of={faceOf(x, s.units)} name={x.name} side={x.side} /><span>{next ?? who}<small>{next ? 'Place first' : but ? (/^no free Hand/.test(but) ? 'No free Hand: unlit' : but) : people.some((q) => / \(no free Hand/.test(q.label)) ? 'Free Hand: lit' : vital(x)}</small></span></button>; })}</div>}
      {squares && settings.value.list && <div class="squares">{a.options.filter((o) => o.sq !== undefined).slice(0, 80).map((o) => <button key={o.id} type="button" class={cx('option', p.chosen.value.includes(o.id) && 'chosen')} onClick={() => p.choose(o)}>{o.label}</button>)}</div>}
      {quick && !hands && chosen.length > 0 && <p class="ask"><b>{chosen[0].label}.</b> {/^Choose your (deployment|short|long) edge/.test(a.title) ? 'Your Heroes start on the marked squares. Confirm it, or choose another.' : 'Confirm it, or choose another.'}</p>}
      {hands && narrow.value && <p class="quiet">{HANDS_SHORT}</p>}{words && <Once l={words.once} />}
      {!pinned && answers}
      {few.length < total && <Btn kind="plain" small onClick={() => all(true)}>{total - few.length} more ways</Btn>}{hands && !narrow.value && <p class="quiet hands-why">{why}</p>}
    </Prompt>
  );
}

/** What an answer brings, where the question itself says it. */
const does2 = (o: Ask['options'][number]): string | null => { const d = (o.data as { does?: unknown } | undefined)?.does; return typeof d === 'string' ? d : null; };

/* ---------------------------------------------------------------- the dock */

const waiting = computed(() => { const t = table.value; return !!t && t.play.acting.value >= 0; });
/** What needs no second look: it does what it is called, and nothing else. All other actions show first what they do, and wait for a second tap. */
const AT_ONCE = /^(stand|reload|drop)/;
function Actions({ t, g }: { t: Table; g: ActionGroup }) {
  const l = t.play.buttons.value.filter((b) => b.group === g && b.id !== 'end').sort((a, b) => Number(!!a.no) - Number(!!b.no) || Number(t.play.vain.value.has(a.id)) - Number(t.play.vain.value.has(b.id)) || Number(!/^interact/.test(a.id)) - Number(!/^interact/.test(b.id)));
  if (!l.length) return <p class="quiet none">{g === 'power' ? `${t.s.view.value.units[t.play.acting.value]?.name ?? 'This combatant'} knows no Powers.` : g === 'item' ? 'Nothing to use.' : 'Nothing to do here.'}</p>;
  return <div class="actions">{l.map((b, i) => <button key={b.id} type="button" class={cx('action', b.no && 'no')} aria-disabled={b.no ? 'true' : undefined} onClick={() => { t.play.press(b); if (!b.no) { group.value = null; if (AT_ONCE.test(b.id) && !t.play.need.value && b.need.length === 0 && t.play.plan.value) t.play.confirm(); } }}><b>{i < 9 && !b.no && <kbd>{i + 1}</kbd>}{tidy(b.label)}</b><span class="cost">{cost(b.cost)}</span>{t.play.vain.value.has(b.id) && <small><b>No enemy can be chosen now.</b></small>}{b.no ? <small>{b.no}</small> : says(t, b) && <small><Rich text={says(t, b)!} links={false} /></small>}</button>)}</div>;
}
/** Which thing in hand a button is about, or what a Power does. */
function says(t: Table, b: ActionButton): string | null { const s = t.s.view.value, u = s.units[t.play.acting.value], had = u?.carry.map((i) => s.objs[i]?.name).filter(Boolean).join(', '); if (b.id === 'drop' && u) return `Out of the hand, at no cost: the ${list(u.items.filter((x) => x.slot === 'main' || x.slot === 'off' || x.slot === 'both').map((x) => C.title(x)), 'or')}.${had ? ` To set down the ${had} is Put down.` : ''}`; return b.group === 'power' ? [inBrief(s, u, b.ent), u && bloodNote(s, u, b.ent)].filter(Boolean).join(' ') || null : u && gist(s, u, b) ? gist(s, u, b) : u && /^(item|ability):(?!.*core\.bearer)/.test(b.id) ? deed(s, u, b, 200) : !had ? null : /core\.bearer.*place/.test(b.id) ? `${had}, where the Hero stands` : /core\.bearer/.test(b.id) ? had : null; }
/** The Power in one line of the book. */
function does(id: string | undefined): string | null { const e = id ? (entry(id)?.e as { effect?: string } | undefined)?.effect : undefined; return e ? (e.length > 170 ? `${(/^.{40,170}?[.](?=\s)/.exec(e) ?? [`${e.slice(0, 160)}.`])[0]}` : e) : null; }
/** On a wide screen one group always lies open: to fight, unless nobody can be fought from here and another group has something ready. */
const first = (t: Table): ActionGroup => (['fight', 'move', 'power', 'item', 'other'] as const).find((g) => t.play.buttons.value.some((b) => b.group === g && b.id !== 'end' && !b.no)) ?? 'fight';
function Bar({ t }: { t: Table }) {
  const p = t.play, on = waiting.value, now: ActionGroup | null = !on ? null : p.button.value?.group ?? (p.far.value ? 'fight' : p.to.value >= 0 ? 'move' : group.value ?? (narrow.value ? null : first(t))), end = p.buttons.value.find((b) => b.id === 'end'), u = on ? t.s.view.value.units[p.acting.value] : null;
  return (
    <div class="bar" role="toolbar" aria-label={u ? `Actions for ${u.name}` : 'Actions'} onKeyDown={arrows}>
      {GROUPS.map(([g, name]) => { const l = p.buttons.value.filter((b) => b.group === g && b.id !== 'end'), open = l.filter((b) => !b.no && !p.vain.value.has(b.id)).length, any = open > 0; return <button key={g} type="button" class={cx('grp', !any && 'none')} aria-label={on ? `${name}, ${open} possible` : name} aria-expanded={now === g} disabled={!on} onClick={() => { goOn(t); const shut = group.value === g && !p.button.value && !p.far.value && p.to.value < 0; p.clear(); group.value = shut ? null : g; }}><b>{name}</b>{on && <small>{any ? `${open} ready` : 'none'}</small>}</button>; })}
      <button type="button" class={cx('grp', 'end', end?.no && 'none')} disabled={!on} onClick={() => p.end()}><b>End</b>{u && <small>{end?.no ? 'after 1 AP' : u.ap > 0 ? `keep ${u.ap} AP` : 'turn'}</small>}</button>
    </div>
  );
}
function Dock({ t }: { t: Table }) {
  const p = t.play, a = p.ask.value, playing = t.stage.playing.value, busy = t.s.busy.value, choosing = !!a && (p.button.value || p.far.value || p.to.value >= 0 || a.domain === 'sel' || a.domain === 'path');
  if (t.s.view.value.over && !playing) return <Report t={t} />;
  const lesson = lessonFor(t);
  if (lesson) return <Coach key={lesson.id} t={t} l={lesson} />;
  const out = t.out.value && !t.replaying.value;
  if (playing || !a) return <div class="dock slim" role="group" aria-label="What happens"><p>{t.replaying.value ? 'Showing it again.' : out ? 'None of your Heroes stands here any more. The battle goes on.' : playing ? doing(t) : busy ?? 'One moment.'}</p>{out && <Btn onClick={() => t.toEnd()}>To the end</Btn>}{playing && <Btn kind="main" onClick={() => t.stage.skip()}>Skip</Btn>}</div>;
  if (choosing && !(a.domain === 'path' && p.to.value < 0)) return <div class="dock" role="group" aria-label="Your choice"><Choosing key={`${a.n}${p.button.value?.id ?? ''}`} t={t} /></div>;
  if (a.point === 'act') {
    const g = group.value ?? (narrow.value ? null : first(t)), v = t.s.view.value, fresh = v.round === 1 && v.units[a.u]?.spentAp === 0;
    return g ? <div class="dock group" role="group" aria-label={`Actions for ${v.units[a.u].name}`}>{narrow.value && <header><h2>{GROUPS.find((x) => x[0] === g)![1]}</h2><Btn kind="plain" onClick={() => { group.value = null; }}>Close</Btn></header>}<Scroll key={g}><Said p={p} />{!narrow.value && !p.said.value && <p class={cx('hint', fresh ? 'fresh' : 'quiet')}>Choose an action here, a square to move to, or an enemy to attack.</p>}<Actions t={t} g={g} /></Scroll></div> : p.said.value ? <div class="dock slim" role="group" aria-label="Actions"><Said p={p} /></div> : null;
  }
  return <div class="dock" role="group" aria-label="Your answer">{a.point === 'react' ? <ReactPrompt key={a.n} t={t} a={a} /> : <ListPrompt key={a.n} t={t} a={a} />}</div>;
}
function doing(t: Table): string { const s = t.stage.shown.value, u = s.units[s.active]; return u ? `${u.name} acts.` : `${PHASE[s.phase]}.`; }

/** What the rivals did and why, round by round. */
const Whys = ({ l }: { l: readonly { r: number; say: string }[] }) => <><Label>Why they did it</Label><div class="whys">{[...new Set(l.map((x) => x.r))].map((r) => { const own = l.filter((x) => x.r === r); return <details key={r}><summary>{r ? `Round ${r}` : 'Before the first round'}<span class="quiet">, {own.length} {own.length === 1 ? 'decision' : 'decisions'}</span></summary><ol>{own.map((x, i) => <li key={i}>{x.say}</li>)}</ol></details>; })}</div></>;
/** The teaching game asks about every Reaction, and the next one does not: whoever saves AP has to know. */
const REACTS = 'This battle asked you about every Reaction, and so does every other battle. Luck is never asked about when the dice fall: press Luck afterwards to spend it on the last roll.';
function Report({ t }: { t: Table }) {
  const o = t.s.view.value.over!, r = t.s.brief.value.report, m = { id: t.s.id, kind: 'battle' as const, name: t.s.title, note: '', at: Date.now() };
  const [open, set] = useState(true), b = battle(), next = onward.value?.id === t.s.id ? onward.value : null;
  const body = (
    <>
      <p class="lede">{agree(o.why.replace(/[.]?$/, '.'))}</p>
      {r?.lines.slice(r.lines[0].replace(/[.]$/, '') === o.why.replace(/[.]$/, '') ? 1 : 0).map((l) => <p key={l}><Rich text={l} /></p>)}
      {r?.coins.length ? <><Label>{r.coins.some((c) => c.item) ? 'Coins and items' : 'Coins'}</Label><table class="tally"><tbody>{r.coins.map((c) => <tr key={c.why}><td>{c.why}</td><td><Coins n={c.n} /></td></tr>)}<tr class="sum-row"><td>Total</td><td><Coins n={r.coins.reduce((n, c) => n + c.n, 0)} /></td></tr></tbody></table></> : null}
      {r?.rival && <><Label>The rivals</Label>{r.rival.split(/ Their \d+c: /)[0].split(/(?<=[.])\s+/).map((x) => <p key={x}><Rich text={x} /></p>)}</>}
      {r?.theirs?.length ? <><Label>{r.theirs.some((c) => c.item) ? 'Their Coins and items' : 'Their Coins'}</Label><table class="tally"><tbody>{r.theirs.map((c) => <tr key={c.why}><td>{c.why}</td><td><Coins n={c.n} /></td></tr>)}<tr class="sum-row"><td>Total</td><td><Coins n={r.theirs.reduce((n, c) => n + c.n, 0)} /></td></tr></tbody></table></> : null}
      {r?.whys?.length ? <Whys l={r.whys} /> : null}
      {b?.plan.from === 'learn' && <><Label>After your first game</Label>{(textOf(entry('rule.a-12')?.e) ?? '').split('\n\n').slice(-2).map((x) => <p key={x}><Rich text={x} /></p>)}<p><Rich text={LATER} /></p>{db.value && <ul class="arms">{later(db.value).map((x) => <li key={x.name}><b>{x.name}</b>: <Rich text={x.text} /></li>)}</ul>}<p>{REACTS}</p></>}
      {store.value && <Btn kind="plain" small onClick={() => void exportSave([t.s.id], m)}>{next ? 'Export this campaign' : 'Export this battle'}</Btn>}
    </>
  );
  return <>
    <div class="dock slim" role="group" aria-label="The battle is over"><p>{r?.grade ?? 'The battle is over'}.</p><Btn onClick={() => set(true)}>Report</Btn>{next ? <Btn kind="main" onClick={next.go}>{next.label}</Btn> : <Btn kind="main" onClick={home}>Leave</Btn>}</div>
    {open && <Sheet title={r?.grade ?? 'The battle is over'} cls="card report" bare onClose={() => set(false)} foot={<><Btn onClick={() => set(false)}>See the map</Btn>{b && !next && <Btn onClick={() => { home(); b.plan.from === 'learn' ? go('play') : again(b.plan); }}>{b.plan.from === 'learn' ? 'Play Now' : 'Play again'}</Btn>}{next ? <Btn kind="main" onClick={next.go}>{next.label}</Btn> : <Btn kind="main" onClick={home}>Title screen</Btn>}</>}><Picture id={pictureOf({ id: t.s.brief.value.ent ?? '', climate: '' })} cls="entry-art scenario" alt="" /><header class="report-head"><Tag>{t.s.brief.value.name}</Tag><h2>{r?.grade ?? 'The battle is over'}</h2><Brush /></header>{body}</Sheet>}
  </>;
}

/* ----------------------------------------------------------------- the map */

/** What the piece shows about somebody besides their HP: their conditions, that they have activated, and that a Monster is Resting. */
function stands(s: State, u: Unit): string[] {
  const g = s.groups.find((x) => x.n === u.group);
  return [...new Set([...u.cond.map((c) => condName(c.c)), g && !g.awake ? 'Resting' : '', u.acting || s.active === u.id ? 'Acting' : u.acted ? 'Has acted' : ''])].filter(Boolean);
}
function describe(t: Table, q: Sq): string {
  const s = t.stage.shown.value, m = s.map, f = m.feat[q] >= 0 ? m.features[m.feat[q]] : undefined, u = s.units.find((x) => x.at === 'in' && x.sq >= 0 && inside(x, q, m.w)), mk = t.play.marks.value, k = mk.reach?.cost[q] ?? -1, tags = m.tags[q];
  return [squareName(m.w, q), u ? [`${u.name}, ${u.hp} of ${hpOf(s, u)} HP`, ...stands(s, u)].join(', ') : '', f?.name ?? '', m.type[q] === T_BLOCKING ? 'Blocking Terrain' : m.type[q] === T_IMPASSABLE ? 'Impassable Terrain' : m.type[q] === T_COVER ? 'Cover Terrain' : 'Open Terrain', tags & TAG.difficult ? 'Difficult Terrain' : '', tags & TAG.dangerous ? 'Dangerous Terrain' : '', m.elev[q] ? `Elevation ${m.elev[q]}"` : '', ...s.objs.filter((o) => o.sq === q && !o.gone && o.held < 0).map((o) => o.name), k > 0 ? `${inches(k)} to move here` : '', mk.squares?.includes(q) ? 'legal' : '', u && mk.units?.some((x) => x.u === u.id && x.as !== 'no') ? 'legal target' : ''].filter(Boolean).join(', ');
}
const inside = (u: { sq: Sq; sz: number }, q: Sq, w: number): boolean => { const n = u.sz < 2 ? 1 : u.sz, x = (q % w) - (u.sq % w), y = Math.floor(q / w) - Math.floor(u.sq / w); return x >= 0 && y >= 0 && x < n && y < n; };
/** The board again as buttons, for a keyboard and a screen reader. It shows itself when it has the focus. */
function Mirror({ t }: { t: Table }) {
  const s = t.stage.shown.value, m = t.play.marks.value, how = new Map((m.units ?? []).map((x) => [x.u, x.as])), a = t.play.ask.value;
  const units = s.units.filter((u) => u.at === 'in'), squares = (m.squares ?? (m.reach ? [...m.reach.cost.keys()].filter((q) => m.reach!.cost[q] > 0) : [])), near = a && a.u >= 0 ? s.units[a.u].sq : 0, d = (q: Sq): number => Math.max(Math.abs((q % s.map.w) - (near % s.map.w)), Math.abs(Math.floor(q / s.map.w) - Math.floor(near / s.map.w)));
  if (t.stage.playing.value) return null;
  // On a phone the dock lies over the lower part of the map, and the list ends where the dock begins.
  const cells = squares.length > 0 && <><h2>Squares</h2><ul class="cells">{squares.sort((x, y) => d(x) - d(y)).slice(0, 72).map((q) => <li key={q}><button type="button" onClick={() => t.port.onSquare(q)}>{squareName(s.map.w, q)}{m.reach ? `, ${inches(m.reach.cost[q])}` : ''}</button></li>)}</ul></>;
  return (
    <section style={{ bottom: `${t.inset.value.bottom}px` }} class={cx('mirror', settings.value.list && 'on')} aria-label="The map as a list">
      {m.squares && cells}
      <h2>Combatants</h2>
      <ul>{units.sort((x, y) => Number(!!how.get(y.id)) - Number(!!how.get(x.id)) || d(x.sq) - d(y.sq)).map((u) => { const h = how.get(u.id); return <li key={u.id}><button type="button" onClick={() => t.port.onUnit(u.id)}>{u.name}, {u.side === 0 ? 'ally' : u.side === 1 ? 'rival' : 'Monster'}, {u.hp} of {hpOf(s, u)} HP, {[squareName(s.map.w, u.sq), ...stands(s, u)].join(', ')}{h ? (h === 'no' ? ', not legal' : h === 'chosen' ? ', chosen' : h === 'cover' ? ', legal target in Cover' : ', legal target') : ''}</button></li>; })}</ul>
      {m.objects?.length ? <><h2>Objects</h2><ul>{m.objects.map((x) => <li key={x.o}><button type="button" onClick={() => t.port.onObject(x.o)}>{s.objs.find((o) => o.id === x.o)?.name}{x.chosen ? ', chosen' : ''}</button></li>)}</ul></> : null}
      {!m.squares && cells}
    </section>
  );
}
/** A new battle opens as its map is drawn, under the name of the place. A tap ends it, and it holds nothing up. */
function Opening({ t, onEnd }: { t: Table; onEnd: () => void }) {
  const b = t.s.brief.peek();
  useEffect(() => { const id = setTimeout(onEnd, 2600), key = (): void => onEnd(); addEventListener('pointerdown', key, { once: true }); addEventListener('keydown', key, { once: true }); return () => { clearTimeout(id); removeEventListener('pointerdown', key); removeEventListener('keydown', key); }; }, []);
  return <div class="opening" aria-hidden="true"><div><Brush /><b>{b.name}</b>{b.rounds > 0 && <span>{b.rounds} rounds</span>}<Brush /></div></div>;
}
function MapArea({ t }: { t: Table }) {
  const host = useRef<HTMLDivElement>(null), cursor = t.cursor.value, [draws, set] = useState(() => !still.peek() && !t.s.history && 'plan' in t.s && t.s.view.peek().round < 2);
  useLayoutEffect(() => { const b = mountBoard(host.current!, t.port); t.board = b; t.quiet.value = draws; requestAnimationFrame(() => t.frame()); return () => { b.destroy(); if (t.board === b) t.board = null; }; }, [t]);
  return (
    <section class={cx('map', draws && 'draws')} aria-label="Battlefield">
      <div class="board" ref={host} />
      {draws && <Opening t={t} onEnd={() => { set(false); t.quiet.value = false; }} />}
      <p class="sr" aria-live="assertive">{cursor >= 0 ? describe(t, cursor) : ''}</p>
      <Mirror t={t} />
    </section>
  );
}
/** One line for each Hero hurt in the Monster Phase. Pressing it shows how it happened. It stands beside the log, never on the map, and goes when the next Hero acts. */
function Aftermath({ t }: { t: Table }) {
  const l = t.hurt.value, s = t.stage.shown.value;
  if (!l.length || t.stage.playing.value) return null;
  return <div class="aftermath"><h3>Monster Phase</h3>{l.map((h) => <button key={h.u} type="button" onClick={() => void t.replay(h)} aria-label={`${s.units[h.u].name}${h.end ? ` ${h.end}` : ''}: ${h.text}. Show it again`}><b>{s.units[h.u].name}{h.end && ` ${h.end}`}</b>: {h.text}<svg viewBox="0 0 10 10" aria-hidden="true"><path d="M2 1L9 5L2 9Z" /></svg></button>)}</div>;
}
/** On a phone the log is one line, so the book speaks here, while nothing is being asked. Elsewhere it speaks in the log. */
/** A Boss and the weather get their picture large. What the weather does is a rule, and is set like one. */
const grand = (id: string): string | false => (id.startsWith('wea.') ? 'grand rule' : (entry(id)?.e as { role?: string } | undefined)?.role === 'Boss' && 'grand');
function VoiceSlip({ t }: { t: Table }) {
  // Two of them at once follow each other, and the last one stays for as long as it takes to read.
  const next = t.voice.value, [l, set] = useState<NonNullable<typeof next>[]>([]), v = l[0], off = (): void => { if (l.length < 2) t.voice.value = null; set((x) => x.slice(1)); };
  useEffect(() => { if (next) set((x) => (x.includes(next) ? x : [...x, next].slice(-3))); }, [next]);
  useEffect(() => { if (!v) return; const id = setTimeout(off, l.length > 1 ? 2500 : 4000 + v.text.length * 25); return () => clearTimeout(id); }, [v, l.length > 1]);
  if (!v || !narrow.value || (t.play.ask.value && !t.stage.playing.value)) return null;
  return <button key={v.ent} type="button" class={cx('voice', grand(v.ent))} onClick={off} aria-label={`${v.name}. ${v.text} Close`}><Picture id={artFor(v.ent)} alt="" eager /><span><b>{v.name}</b><q>{(v.text.match(v.ent.startsWith('wea.') ? /^.{1,190}[.!?](?=\s|$)/ : /^[^.!?]+[.!?]+/) ?? [v.text])[0]}</q></span></button>;
}

/* -------------------------------------------------------------- the screen */

/** The Luck button stands only in a battle that is played with Luck, and only while one of the player's Heroes has some. */
const luckOn = (t: Table): boolean => { const v = t.s.view.value; return !!t.s.again && v.rules.luck && v.phase !== 'setup' && !v.over && v.units.some((u) => u.side === 0 && u.kind === 'hero' && u.luck > 0 && u.at !== 'dead' && u.at !== 'gone'); };
function Status({ t }: { t: Table }) {
  const s = t.stage.shown.value, b = t.s.brief.value, u = s.units[s.active], holds = s.objs.filter((o) => o.held >= 0 && !o.gone && (o.cv !== undefined || o.x?.primary)).sort((x, y) => s.units[y.held].side - s.units[x.held].side), score = b.coins ? (b.coins[1] === undefined ? `${b.coins[0]}c` : `Yours ${b.coins[0]}c, theirs ${b.coins[1]}c`) : '', held = [...new Set(holds.map((o) => o.held))].map((x) => ({ n: s.units[x].name, l: holds.filter((o) => o.held === x).map((o) => o.name) })), has = held.map((x) => `${x.n} has ${several(x.l)}`), acts = s.over || s.phase === 'over' ? b.name : u ? `${u.name} acts` : s.round > 0 && b.rounds ? `Round ${s.round} of ${b.rounds}` : b.name, clock = b.clock ? b.clock.short ?? `${b.clock.name}${/clock$/i.test(b.clock.name) ? '' : ' clock'} ${b.clock.now}/${b.clock.of}` : '', lies = s.phase === 'setup' ? undefined : s.objs.filter((o) => !o.gone && o.held < 0 && o.sq >= 0 && o.x?.strongbox), alone = lies?.length === 1 ? lies[0] : undefined, spot = alone ? squareName(s.map.w, alone.sq) : '', first = alone ? [...(held.length === 1 ? [`${alone.name} at ${spot}, ${has[0]}`] : []), `The ${alone.name} lies at ${spot}`, `${alone.name} at ${spot}`] : held.length ? [has[0], `${held[0].n}: ${held[0].l.join(', ')}`, `${held[0].n}: ${held[0].l.map((x) => x.split(' ').at(-1)).join(', ')}`, `${held[0].n} has ${held[0].l.length === 1 ? 'a prize' : `${held[0].l.length} prizes`}`, held[0].n] : b.aim ? [b.aim, b.aim.replace(/ (?:and|or|of|before|alive|at) .*$/, ''), 'Press here for the objective'].filter((x) => x.includes(' ')) : null, facts = (l: string[]): ComponentChildren => <small class="facts-line">{l.filter(Boolean).map((x) => <span key={x}>{x}</span>)}</small>;
  return (
    <header class="status">
      <button type="button" class="status-line" onClick={() => { sheet.value = 'track'; }} aria-label={`Round ${s.round}${b.rounds ? ` of ${b.rounds}` : ''}, ${PHASE[s.phase]}. ${[score, alone ? `The ${alone.name} lies at ${spot}` : '', ...has].filter(Boolean).join('. ')}${score || has.length || alone ? '. ' : ''}Objectives`}>{s.round > 0 ? <Num n={s.round} /> : <Mark id="MARK-ARMS-10" cls="arms" />}<span><b><Fit l={[PHASE[s.phase], PHASE_SHORT[s.phase]]} /></b>{narrow.value && s.phase !== 'setup' && (has.length > 0 || score) ? <>{first ? <small class="facts-line one"><Fit l={first} /></small> : facts([acts])}{facts([score, clock, first ? acts : ''])}</> : facts([acts, clock])}</span></button>
      <Btn kind="plain" small no={t.s.canUndo.value ? undefined : 'Nothing to undo.'} onClick={() => t.undo()}>Undo</Btn>
      {luckOn(t) && <Btn kind="plain" small no={t.s.canLuck?.value ? undefined : 'Not for the last roll.'} aria-label={t.s.canLuck?.value ? 'Luck: spend a Luck Point to reroll the last roll' : 'Luck: the last roll cannot be rerolled'} onClick={() => t.luckAgain()}>Luck</Btn>}
      <Btn kind="plain" small onClick={() => { sheet.value = 'menu'; }}>Menu</Btn>
    </header>
  );
}
function Menu({ t }: { t: Table }) {
  const close = (): void => { sheet.value = null; }, l = t.s.leave, row = (name: string, note: string, run: () => void, no?: string) => <li><button type="button" class={cx('toc', no && 'no')} onClick={() => { if (no) return; run(); }}><b>{name}</b><i aria-hidden="true" /><span>{no ?? note}</span></button></li>;
  return (
    <Sheet title="Menu" onClose={close}>
      <ol class="menu">
        {row('Undo', 'Until a die is rolled', () => { close(); t.undo(); }, t.s.canUndo.value ? undefined : 'Nothing to undo')}
        {luckOn(t) && row('Luck', 'Reroll the last roll', () => { close(); t.luckAgain(); }, t.s.canLuck?.value ? undefined : 'Not for the last roll')}
        {row('Objectives', t.s.brief.value.name, () => { sheet.value = 'track'; })}
        {row('Log', 'Everything so far', () => { sheet.value = 'log'; })}
        {teaching.value && row('Stop the lessons', 'This Menu turns them on again', () => { close(); hush(); })}{quiet.value && row('Show the lessons', 'From where they stopped', () => { close(); resume(); })}
        {row('Codex', 'The whole rulebook', () => { close(); go('codex'); })}
        {row('Settings', 'Pace, text, and sound', () => { close(); go('settings'); })}
        {l?.withdraw && row('Withdraw', isFinale(t.s.brief.value.ent ?? '') ? 'It loses the campaign' : 'Leave with what you have', () => { sheet.value = 'withdraw'; }, l.withdraw.no)}
        {l && row('Concede', 'Give up this battle', () => { sheet.value = 'concede'; })}
        {row('Title screen', 'The game is kept', () => { close(); home(); })}
      </ol>
    </Sheet>
  );
}
/** Back, and Escape, first take back one step of what is being chosen. */
function useSteps(t: Table): void {
  const p = t.play, open = p.button.value || p.far.value || p.to.value >= 0 || p.chosen.value.length > 0 || group.value, [tick, bump] = useState(0);
  useEffect(() => { if (!open || !narrow.value) return; return overlay(() => { if (!p.back()) group.value = null; else if (!p.button.peek() && p.to.peek() < 0) group.value = null; bump((x) => x + 1); }); }, [!!open, tick]);
}

/** What of the foot the dock takes the place of on a phone: all of it while something is asked or chosen, only the bar while it has nothing to offer, or nothing. */
function covers(t: Table): 'full' | 'group' | 'bar' | '' {
  const p = t.play, a = p.ask.value;
  // The portraits, or the action bar, stay in sight under a lesson that speaks of them.
  const l = lessonFor(t);
  if (l) return l.party ? 'bar' : a?.point === 'act' ? 'group' : 'full';
  if (t.stage.playing.value || !a || t.s.view.value.over || a.point === 'activate') return 'bar';
  // The bar stays under an open group, so that the next group is one tap away.
  if (a.point === 'act' && !p.button.value && !p.far.value && p.to.value < 0) return group.value ? 'group' : '';
  return 'full';
}
export function Battle({ arg }: { arg: string }) {
  const s = session.value;
  if (!s) return <Page title="Battle" arms={5}><p class="lede" role="status">{arg && !trouble.value && (!store.value || saves.value.some((m) => m.id === arg)) ? 'Setting the table again.' : trouble.value ?? 'No battle is open.'}</p><div class="row"><Btn kind="main" onClick={home}>Title screen</Btn></div></Page>;
  return <Open key={s.id} s={s} />;
}
/** What stands under the map: the last sentence. That something has run out gives way to what the blow has done that used it up. */
export function lastSaid(l: readonly Line[]): Line | undefined { const [a, b] = l.slice(-6).filter((x) => x.k === 'say').reverse(); return a && b && / is over for /.test(a.text) && / takes no damage/.test(b.text) ? b : a ?? [...l].reverse().find((x) => x.k === 'say'); }
function Open({ s }: { s: Session }) {
  const [t] = useState(() => new Table(s)), foot = useRef<HTMLDivElement>(null), root = useRef<HTMLDivElement>(null), wide = !narrow.value, p = t.play;
  useEffect(() => { table.value = t; group.value = null; sheet.value = null; return () => { t.destroy(); if (table.peek() === t) table.value = null; }; }, [t]);
  // Tell the board how much of the map the dock covers.
  useLayoutEffect(() => {
    let high = 0;
    const el = root.current!, measure = (): void => { const m = el.querySelector('.map')?.getBoundingClientRect(), d = el.querySelector('.over')?.getBoundingClientRect(), v = el.querySelector<HTMLElement>('.is-bar .voice'); if (!m) return; /* Over the bar of a small screen the story of a Monster stands on the map itself, on top of the foot. It rises into its place, so its height counts, and not where it is just now. */ const top = Math.min(d && d.height && d.left < m.right && d.right > m.left ? d.top : m.bottom, v && getComputedStyle(v).position === 'absolute' ? (v.offsetParent ?? el).getBoundingClientRect().top - v.offsetHeight : m.bottom), over = Math.max(0, m.bottom - top), now = t.inset.peek(); const less = m.height < high - 1; high = m.height; if (Math.abs(now.bottom - over) > 1 || less) { t.inset.value = { ...now, bottom: over }; if (over > now.bottom || less) t.frame(true); } };
    const mo = new MutationObserver(() => requestAnimationFrame(measure)), ro = new ResizeObserver(measure);
    mo.observe(foot.current!, { childList: true, subtree: true, characterData: true }); ro.observe(foot.current!); ro.observe(el);
    measure();
    return () => { mo.disconnect(); ro.disconnect(); };
  }, [t]);
  useSteps(t);
  useSeat(t, root);
  useCoach(t);
  useEffect(() => {
    const key = (e: KeyboardEvent): void => {
      const el = e.target as HTMLElement;
      if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || el.closest('input, textarea, dialog, .slip')) return;
      const a = p.ask.peek(), d = Number(e.key);
      if (e.key === 'Escape') { if (!p.back()) { if (group.peek()) group.value = null; } return; }
      if (t.stage.playing.peek()) { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); t.stage.skip(); } return; }
      if (e.key === '/') { e.preventDefault(); go('codex'); return; }
      if (d >= 1 && d <= 9) { const l = root.current!.querySelectorAll<HTMLElement>('.dock kbd'); for (const k of l) if (k.textContent === String(d)) { k.closest('button')!.click(); return; } }
      if (e.key === 'u') t.undo();
      else if (e.key === 'l') sheet.value = 'log';
      else if (a?.point === 'act') { const g = GROUPS.find((x) => x[2] === e.key); if (g) { p.clear(); group.value = g[0]; } else if (e.key === 'e') p.end(); else if (e.key === 'Enter' && !el.closest('button, canvas') && p.ready.peek()) p.confirm(); }
    };
    addEventListener('keydown', key);
    return () => removeEventListener('keydown', key);
  }, [t]);
  const ask = p.ask.value, playing = t.stage.playing.value, cover = wide ? '' : covers(t), hinting = !wide && !cover && ask?.point === 'act' && !playing && t.s.view.value.units[ask.u]?.spentAp === 0 && t.s.view.value.round === 1 && !p.said.value, way = !wide && !cover && !playing ? atExit(p) : null;
  // A group that was opened for one Hero says nothing about the next. On a phone it closes after every action, for it covers the portraits and their AP.
  const now = ask?.point === 'act' ? (wide ? `${ask.u}, ${t.s.view.value.round}` : String(ask.n)) : null, turn = useRef(now);
  useLayoutEffect(() => { if (now === null || now === turn.current) return; turn.current = now; group.value = null; }, [now]);
  const last = lastSaid(t.lines.value), shown = p.shown.value, title = useComputed(() => `${s.title}, Round ${t.stage.shown.value.round}`);
  return (
    <div class={cx('battle', still.value && 'still')} ref={root}>
      <h1 class="sr">{title}</h1>
      <Status t={t} />
      <MapArea t={t} />
      {wide && <aside class="left"><Party t={t} big /></aside>}
      <div class={cx('foot', cover && `is-${cover}`, ask?.point === 'deploy' && 'is-setup', wide && !playing && !!ask && (ask.point !== 'act' ? 'is-asked' : (p.button.value?.need.some((n) => n.k === 'unit') || (p.button.value?.opts?.length ?? 0) > 0 || !!p.far.value) && 'is-choosing'))} ref={foot}>
        <div class="under" inert={cover === 'full' || cover === 'group'}>
          {!wide && (t.hurt.value.length > 0 && !playing ? <Aftermath t={t} /> : way ? <button type="button" class="last hint" onClick={() => { sheet.value = 'log'; }} aria-label={`${way} Open the log`}><Lozenge /><span>{way}</span></button> : hinting ? <button type="button" class="last hint" onClick={() => { sheet.value = 'log'; }} aria-label="Choose an action here, a square to move to, or an enemy to attack. Open the log"><Lozenge /><span>Choose an action below, a square to move to, or an enemy to attack.</span></button> : <button type="button" class="last" onClick={() => { sheet.value = 'log'; }} aria-label="Open the log"><Lozenge /><span>{last ? outcome(last, last.u !== undefined ? t.stage.shown.value.units[last.u]?.name : '') : 'The battle begins.'}</span></button>)}
          {!wide && <Party t={t} />}
        </div>
        <div class="under" inert={cover === 'full'}><Bar t={t} /></div>
        <div class="over"><VoiceSlip t={t} /><Dock t={t} /></div>
      </div>
      {/* After the dock, so that Tab comes from the portraits to the answers without the whole log between them. */}
      {wide && <aside class="right"><Track t={t} /><Aftermath t={t} /><LogView t={t} /></aside>}
      <Speaker t={t} /><Asker t={t} />
      {trouble.value && <p class="trouble" role="alert">{trouble.value}</p>}
      {sheet.value === 'menu' && <Menu t={t} />}
      {sheet.value === 'log' && <Sheet title="Log" cls="tall" onClose={() => { sheet.value = null; }}><LogView t={t} /></Sheet>}
      {sheet.value === 'track' && <Sheet title="Objectives" onClose={() => { sheet.value = null; }}><Track t={t} />{narrow.value && s.view.value.groups.length > 0 && <><Label>Monsters</Label><Packs t={t} then={() => { sheet.value = null; }} /></>}<p class="quiet">On the map a black name is one of yours, a white name is a rival's, and a name with a point at each end is a Monster's. A black disc with a tick means that a Hero has activated this round, and their picture is paler. The same tick stands beside their picture in the list of Heroes. A black diamond on the small map is the Strongbox, or another prize of the scenario, where it lies. The letter z marks a Monster that is Resting: it does nothing until something wakes it.{s.view.value.objs.some((o) => o.x?.token && !o.gone) && ' A small question mark at a treasure is a face-down token, which may be a Trap.'}{s.view.value.opts.variants?.some((x) => /-horde$/.test(x)) && ' An open hexagon with an arrow is a Monster Entry marker, where new Monsters arrive.'}</p>{s.brief.value.facts && <><Label>The terms</Label><Facts l={s.brief.value.facts} small /></>}{s.brief.value.ent && <details class="scn"><summary>The scenario, as printed</summary><EntryBody id={s.brief.value.ent} /></details>}</Sheet>}
      {(sheet.value === 'withdraw' || sheet.value === 'concede') && s.leave && (() => { const k = sheet.value as 'withdraw' | 'concede', x = s.leave[k]!; return <Sheet title={k === 'withdraw' ? 'Withdraw?' : 'Concede?'} onClose={() => { sheet.value = null; }} foot={<><Btn kind={x.go ? 'line' : 'main'} onClick={() => { sheet.value = null; }}>Fight on</Btn>{x.go && <Btn kind="main" onClick={() => { sheet.value = null; x.go!(); }}>{k === 'withdraw' ? 'Withdraw' : 'Concede'}</Btn>}</>}><p><Rich text={x.text} /></p></Sheet>; })()}
      {shown >= 0 && <UnitSheet s={t.stage.shown.value} u={shown} note={p.said.value} onClose={() => { p.shown.value = -1; p.said.value = null; }} />}
    </div>
  );
}
export { States, Band, Mark, back };
