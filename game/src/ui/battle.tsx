// The battle screen. The map is the page, and everything else stands in its margins.
import { computed, signal, useComputed } from '@preact/signals';
import type { ComponentChildren } from 'preact';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import type { ActionButton, ActionGroup, Preview } from '../engine/api.ts';
import { T_BLOCKING, T_COVER, T_IMPASSABLE, TAG, type Ask, type Sq, type State, type Uid } from '../engine/types.ts';
import { Page, saves, session, store, trouble } from './app.tsx';
import { artFor } from './assets.ts';
import { EntryBody, faceOf, show, States, UnitSheet } from './card.tsx';
import { mountBoard } from './board.ts';
import { Coach, hush, lessonFor, teaching, useCoach } from './coach.tsx';
import { arrows, Band, Brush, Btn, Coins, cx, Die, Face, inches, Label, Lozenge, Mark, Num, pct, Picture, Pips, Ruler, Sheet, StatBar, Tag } from './kit.tsx';
import { heading, list, plainLine, squareName, type Line } from './log.ts';
import { DIRS, unitOf, type Play } from './play.ts';
import { battle } from './games.ts';
import { again, Facts, pictureOf } from './muster.tsx';
import { exportSave } from './options.tsx';
import { Rich } from './rich.tsx';
import { back, go, home, overlay } from './route.ts';
import type { Briefing, Session } from './session.ts';
import { narrow, settings, still } from './settings.ts';
import { condName } from './stage.ts';
import { Table } from './table.ts';

/** The open battle, for the test hook. */
export const table = signal<Table | null>(null);
const GROUPS: [ActionGroup, string, string][] = [['move', 'Move', 'm'], ['fight', 'Fight', 'f'], ['power', 'Powers', 'p'], ['item', 'Items', 'i'], ['other', 'Other', 'o']];
const group = signal<ActionGroup | null>(null);
const sheet = signal<'log' | 'track' | 'menu' | 'withdraw' | 'concede' | null>(null);
const cost = (c: ActionButton['cost'] | undefined): string => (c ? [`${c.ap} AP`, c.nrg ? `${c.nrg} NRG` : '', c.hp ? `${c.hp} HP` : ''].filter(Boolean).join(' · ') : '');
const Cost = ({ c }: { c?: { ap?: number; nrg?: number; hp?: number; luck?: number } }) => { const t = c ? [c.ap !== undefined ? `${c.ap} AP` : '', c.nrg ? `${c.nrg} NRG` : '', c.luck ? `${c.luck} Luck` : '', c.hp ? `${c.hp} HP` : ''].filter(Boolean).join(' · ') : ''; return t ? <span class="cost">{t}</span> : null; };
const PHASE: Record<string, string> = { setup: 'Setup', initiative: 'Initiative Phase', party: 'Party Phase', monster: 'Monster Phase', end: 'End of Round', over: 'The battle is over' };
const num = (n: number): string => (Math.round(n * 10) / 10).toFixed(1).replace(/\.0$/, '');

/* ------------------------------------------------------------------ party */

function Combatant({ t, u }: { t: Table; u: Uid }) {
  const s = t.stage.shown.value, x = s.units[u], a = t.play.ask.value, o = a && !['act', 'react', 'luck'].includes(a.point) ? a.options.find((c) => unitOf(a, c) === u) : undefined, down = x.hp <= 0, mine = x.side === 0;
  const state = down ? 'Knocked Out' : x.acting || s.active === u ? 'Acting' : x.acted ? 'Has acted' : 'Ready', conds = x.cond.filter((c) => c.c !== 'knockedOut'), on = x.acting || s.active === u, me = useRef<HTMLButtonElement>(null);
  // A strip of five or more slides on a phone: keep the one who acts, or may be chosen, in it.
  useEffect(() => { if (on && narrow.value) me.current?.scrollIntoView({ inline: 'nearest', block: 'nearest' }); }, [on]);
  return (
    <button ref={me} type="button" class={cx('who', (x.acting || s.active === u) && 'acting', x.acted && 'acted', down && 'down', o && !o.no && 'legal', o && t.play.chosen.value.includes(o.id) && 'chosen')} onClick={() => { if (a && o) t.play.unit(u); else t.play.shown.value = u; }} aria-label={`${x.name}, ${x.hp} of ${x.hpMax} HP${x.thp ? `, ${x.thp} Temporary HP` : ''}, ${mine ? `${x.ap} of ${x.apMax} AP, ` : ''}${x.nrgMax && mine ? `${x.nrg} NRG, ` : ''}${mine ? `${x.luck} Luck, ` : ''}${conds.map((c) => condName(c.c)).join(', ')}${conds.length ? ', ' : ''}${state}`}>
      <Face of={faceOf(x)} name={x.name} side={x.side} />
      <span class="who-name">{x.name}</span>
      <span class="who-hp"><b>{x.hp}</b><small>/{x.hpMax}{x.thp > 0 && ` +${x.thp}`}</small></span>
      <Ruler hp={x.hp} max={x.hpMax} thp={x.thp} />
      <span class="who-ap"><Pips n={x.ap} of={x.apMax} held={x.apHeld} />{x.nrgMax > 0 && <small><b>{x.nrg}</b> NRG</small>}</span>
      <span class="who-state"><span>{conds.length && !down ? conds.map((c) => condName(c.c)).join(', ') : state}</span>{x.luck > 0 && <small>{x.luck} Luck</small>}</span>
    </button>
  );
}
function Party({ t, big }: { t: Table; big?: boolean }) {
  const s = t.stage.shown.value, side = (n: number): Uid[] => s.units.filter((u) => u.side === n && u.kind !== 'monster' && u.at !== 'dead' && u.at !== 'gone').map((u) => u.id), ours = side(0), theirs = side(1);
  return (
    <section class="party" aria-label="Combatants">
      {big && <Label as="div">{s.parties[0]?.name ?? 'Your party'}</Label>}
      <div class="whos">{ours.map((u) => <Combatant key={u} t={t} u={u} />)}</div>
      {big && theirs.length > 0 && <><Label as="div">{s.parties[1]?.name ?? 'Rivals'}</Label><div class="whos">{theirs.map((u) => <Combatant key={u} t={t} u={u} />)}</div></>}
      {big && s.groups.length > 0 && <><Label as="div">Monsters</Label><div class="packs">{s.groups.map((g) => { const l = g.units.map((u) => s.units[u]).filter((u) => u.hp > 0 && u.at !== 'dead' && u.at !== 'gone'); return <button key={g.n} type="button" class="pack" disabled={!l.length} onClick={() => t.play.shown.value = l[0].id}><b>{g.name}</b><span>{l.length ? `${l.length} left, ${g.awake ? 'Awake' : 'Resting'}` : 'Defeated'}</span></button>; })}</div></>}
    </section>
  );
}

/* ------------------------------------------------------------------ round */

const Clock = ({ c }: { c: NonNullable<Briefing['clock']> }) => <button type="button" class="clock" onClick={() => show(c.ent)}><b>{c.name}</b><Pips n={c.now} of={c.of} label={c.name} /><span class="quiet">{c.text}</span></button>;
function Track({ t }: { t: Table }) {
  const s = t.stage.shown.value, b = t.s.brief.value, order = s.monstersFirst ? ['initiative', 'monster', 'party', 'end'] : ['initiative', 'party', 'monster', 'end'];
  return (
    <section class="track" aria-label="Round and objectives">
      {b.rounds > 0 && <ol class="rounds" aria-label={`Round ${s.round} of ${b.rounds}`}>{Array.from({ length: b.rounds }, (_, i) => <li key={i} class={cx(i + 1 < s.round && 'past', i + 1 === s.round && 'now')} aria-current={i + 1 === s.round ? 'step' : undefined}><svg viewBox="-1 -1 25 29.14" aria-hidden="true"><path d="M0 0L23 0L23 11.8C23 21 14.6 24 11.5 27.1C8.4 24 0 21 0 11.8Z" /></svg><b>{i + 1}</b></li>)}</ol>}
      <ol class="phases">{order.map((p) => <li key={p} aria-current={s.phase === p ? 'step' : undefined}>{{ initiative: 'Initiative', party: 'Party', monster: 'Monster', end: 'End' }[p]}</li>)}</ol>
      <button type="button" class="scene" onClick={() => show(b.ent)}><h2>{b.name}</h2></button>
      <ul class="goals">{b.goals.map((g) => <li key={g.name} class={cx(g.done && 'done', g.secondary && 'second')}><Lozenge /><span>{g.name}{g.text && <small>{g.text}</small>}</span>{g.of !== undefined && <b>{g.done ? 'Done' : `${g.now ?? 0}/${g.of}`}</b>}</li>)}</ul>
      {b.clock && <Clock c={b.clock} />}
      <p class="facts">{b.weather && <button type="button" onClick={() => show(b.weather!.ent)}>{b.weather.name}</button>}{b.coins && <span>Ours <Coins n={b.coins[0]} /></span>}{b.coins?.[1] !== undefined && <span>Theirs <Coins n={b.coins[1]} /></span>}</p>
    </section>
  );
}

/* -------------------------------------------------------------------- log */

function Entry({ l, s }: { l: Line; s: State }) {
  const [open, set] = useState(false), u = l.u !== undefined ? s.units[l.u] : undefined;
  if (l.k === 'round') return <div class="log-round"><Num n={l.text.replace(/\D/g, '')} /><h3>{l.text}</h3><Brush kind="head" /></div>;
  if (l.k === 'phase') return <Label as="h4">{l.text}</Label>;
  if (l.k === 'voice') return <button type="button" class="told" onClick={() => show(l.ents[0])}><Picture id={artFor(l.ents[0])} alt="" eager /><b>{l.name}</b><q>{l.text}</q></button>;
  if (l.k === 'act') return <h4 class="log-act">{l.text}</h4>;
  const more = l.sums.length > 0 || l.ents.length > 0;
  return (
    <div class={cx('say', l.strong && 'strong', u && `by${u.side}`)}>
      <p><Rich text={l.text} /></p>
      {more && <button type="button" class="how" aria-expanded={open} onClick={() => set(!open)} aria-label={open ? 'Hide the sums' : 'Show the sums and the rule'}><svg viewBox="-1 -1 14 14" aria-hidden="true"><path d="M6 0L12 6L6 12L0 6Z" /><path class="v" d={open ? 'M3.4 6H8.6' : 'M3.4 6H8.6M6 3.4V8.6'} /></svg></button>}
      {open && (
        <div class="sums">
          {l.sums.map((x, i) => <div key={i} class="sum"><span class="sum-name">{x.label}</span><span class="sum-dice">{x.dice.map((d, k) => <Die key={k} {...d} />)}{x.parts.map((p, k) => (p.ent ? <button key={k} type="button" class="part" onClick={() => show(p.ent)}>{p.text}</button> : <span key={k} class="part">{p.text}</span>))}</span>{x.total && <b class="sum-total">{x.total}</b>}</div>)}
          {l.ents.length > 0 && <p class="refs">{l.ents.map((e) => <Ref key={e} id={e} />)}</p>}
        </div>
      )}
    </div>
  );
}
const Ref = ({ id }: { id: string }) => { const n = nameFor(id); return n ? <button type="button" onClick={() => show(id)}>{n}</button> : null; };
import { entry, nameOf, textOf } from './book.ts';
const nameFor = (id: string): string => nameOf(id);
function LogView({ t }: { t: Table }) {
  const ref = useRef<HTMLDivElement>(null), lines = t.lines.value, s = t.stage.shown.peek(), low = useRef(true);
  useLayoutEffect(() => { const d = ref.current; if (d && low.current) d.scrollTop = d.scrollHeight; }, [lines]);
  return <div class="log" ref={ref} tabIndex={0} role="log" aria-label="Log" aria-live="off" onScroll={(e) => { const d = e.currentTarget; low.current = d.scrollHeight - d.scrollTop - d.clientHeight < 40; }}>{lines.slice(-160).map((l) => <Entry key={l.id} l={l} s={s} />)}</div>;
}
/** Says each finished line once, politely, and not faster than they can be read. */
function Speaker({ t }: { t: Table }) {
  const [text, set] = useState(''), at = useRef(0);
  const lines = t.lines.value, playing = t.stage.playing.value;
  useEffect(() => { if (playing || !lines.length) return; const id = lines[lines.length - 1].id; if (id === at.current) return; const l = lines.filter((x) => x.id > at.current && x.k !== 'phase').slice(-6); at.current = id; set(l.map(plainLine).join(' ')); }, [lines, playing]);
  return <p class="sr" aria-live="polite">{text}</p>;
}

/* ------------------------------------------------------------ the preview */

function Odds({ t, p }: { t: Table; p: Preview }) {
  const s = t.s.view.value, word = (u: Uid): string => (s.units[u].mon ? 'Defeat' : 'Knock Out');
  if (!p.odds.length) return null;
  const guarded = p.odds.some((o) => p.reactions.some((r) => r.u === o.u));
  return (
    <div class="odds">
      {p.odds.length === 1 ? <StatBar cells={[['Average', num(p.odds[0].avg)], ['Usual', p.odds[0].lo === p.odds[0].hi ? p.odds[0].lo : `${p.odds[0].lo}–${p.odds[0].hi}`], [word(p.odds[0].u), pct(p.odds[0].ko)], ['No damage', pct(p.odds[0].none)]]} />
        : <div class="ledger"><table><thead><tr><th>Target</th><th class="val">Average</th><th class="val">Usual</th><th class="val">Out</th></tr></thead><tbody>{p.odds.map((o) => <tr key={o.u}><td class="key">{s.units[o.u].name}{o.cover && <small> in Cover</small>}</td><td class="val">{num(o.avg)}</td><td class="val">{o.lo}–{o.hi}</td><td class="val">{pct(o.ko)}</td></tr>)}</tbody></table></div>}
      {guarded && <p class="quiet">If they do not react. {[...new Set(p.reactions.map((r) => r.u))].map((u) => `${s.units[u].name} can still ${list([...new Set(p.reactions.filter((r) => r.u === u).map((r) => r.name))], 'or')}.`).join(' ')}</p>}
    </div>
  );
}
function Way({ t }: { t: Table }) {
  const p = t.play, w = p.far.value?.a.path ?? p.path.value, s = t.s.view.value;
  if (!w) return null;
  const max = p.far.value ? s.units[p.ask.value!.u].spd : p.reach.value?.max;
  const bad = [...(w.provokes.length ? [`Provokes ${list(w.provokes.map((u) => s.units[u].name))}.`] : []), ...(w.wakes.length ? [`Wakes ${list([...new Set(w.wakes.map((g) => s.groups.find((x) => x.n === g)?.name ?? `Monster Group ${g}`))])}.`] : []), ...w.risks.map((r) => (/[.!?]$/.test(r) ? r : `${r}.`)), ...(w.staysHidden === false ? ['Loses Hidden.'] : [])];
  return <><p class="way"><b>{inches(w.cost)}</b>{max ? ` of ${inches(max)}` : ''} to {squareName(s.map.w, w.path[w.path.length - 1][0])}{w.staysHidden ? ', still Hidden' : ''}</p>{bad.length > 0 ? <ul class="warn">{bad.map((x) => <li key={x}>{x}</li>)}</ul> : <p class="quiet">Provokes nobody, and wakes nothing.</p>}</>;
}
const Nudge = ({ p }: { p: Play }) => <div class="nudge" role="group" aria-label="Move the square one step">{DIRS.slice(0, 4).map(arrow(p))}<span aria-hidden="true"><Lozenge /></span>{DIRS.slice(4).map(arrow(p))}</div>;
const arrow = (p: Play) => ([dx, dy, name]: (typeof DIRS)[number]) => <button key={name} type="button" aria-label={name} onClick={() => p.nudge(dx, dy)}><svg viewBox="-6 -6 12 12" style={{ rotate: `${(Math.atan2(dy, dx) * 180) / Math.PI + 90}deg` }} aria-hidden="true"><path d="M0 -4.5L3.6 2.5L0 .8L-3.6 2.5Z" /></svg></button>;

function Said({ p }: { p: Play }) { const x = p.said.value; return x ? <p class="said" role="alert">{x} <button type="button" class="term" onClick={() => show(p.button.value?.ent ?? 'rule.4-2')}>The rule</button></p> : null; }

/** What is being chosen, what it would do, and the button that does it. */
function Choosing({ t }: { t: Table }) {
  const p = t.play, s = t.s.view.value, b = p.button.value, far = p.far.value, plan = p.plan.value, n = p.need.value, tg = p.targets.value, a = p.ask.value!, u = s.units[a.u];
  const picked = p.part.value.u ?? p.sels.value[0]?.u ?? [], who = far ? [far.u] : picked, name = far ? `Move, then ${far.a.label}` : b ? b.label : p.walk.value ? 'Move' : a.title;
  const total = far ? { ap: far.a.ap } : b?.cost ?? (p.path.value && p.acting.value >= 0 ? p.buttons.value.find((x) => x.id === 'move')?.cost : undefined);
  const moving = (p.loose.value >= 0) && (narrow.value || matchMedia('(pointer: coarse)').matches);
  // The way says for itself whom it provokes and what it wakes.
  const notes = [...new Set(plan?.pre.notes ?? [])].filter((x) => !(far || p.path.value) || !/^(Provokes|Wakes) /.test(x));
  const multi = n && n.max > 1, count = (p.part.value.u ?? p.part.value.sq ?? p.part.value.o ?? []).length;
  return (
    <div class={cx('choosing', moving && 'has-nudge')}>
      <header><h2>{name}{who.length > 0 && <small> {who.map((x) => s.units[x].name).join(', ')}</small>}</h2><Cost c={total} />{b?.ent && <button type="button" class="card-link" onClick={() => show(b.ent)}>Card</button>}</header>
      <div class="choosing-body">
        {moving && <Nudge p={p} />}
        <div>
          {plan?.pre.check !== undefined && <p class="way"><b>{pct(plan.pre.check)}</b> to {b?.group === 'power' ? 'cast it' : 'succeed'}</p>}
          {plan && <Odds t={t} p={plan.pre} />}
          <Way t={t} />
          {notes.length > 0 && <ul class="warn">{notes.map((x) => <li key={x}>{x}</li>)}</ul>}
          {n && !p.filled.value && !far && <p class="ask">{n.label}{multi ? `, ${n.min === n.max ? n.max : `up to ${n.max}`}` : ''}.</p>}
          {multi && count > 0 && <p class="quiet">{count} of {n.max} chosen.</p>}
          {n?.k === 'unit' && tg && (!plan || tg.units.filter((x) => !x.no).length > 1) && <div class="targets" role="group" aria-label="Targets">{[...tg.units].sort((x, y) => Number(!!x.no) - Number(!!y.no)).slice(0, 14).map((x) => <button key={x.u} type="button" class={cx('target', x.no && 'no', p.part.value.u?.includes(x.u) && 'chosen')} aria-pressed={!!p.part.value.u?.includes(x.u)} onClick={() => p.unit(x.u)}><Face of={faceOf(s.units[x.u])} name={s.units[x.u].name} side={s.units[x.u].side} /><span>{s.units[x.u].name}<small>{s.units[x.u].hp} HP{x.cover ? ', Cover' : ''}</small></span></button>)}</div>}
          {(n?.k === 'pick' || n?.k === 'item') && tg && <div class="options">{tg.picks.map((x) => { const on = n.k === 'item' ? p.part.value.o?.includes(Number(x.id)) : p.part.value.ids?.includes(x.id); return <button key={x.id} type="button" class={cx('option', x.no && 'no', on && 'chosen')} aria-pressed={!!on} onClick={() => p.pickOne(x.id, x.no)}><b>{x.label}</b>{x.no && <small>{x.no}</small>}</button>; })}</div>}
          {n?.k === 'object' && tg && <div class="options">{tg.objects.map((o) => <button key={o} type="button" class={cx('option', p.part.value.o?.includes(o) && 'chosen')} onClick={() => p.object(o)}><b>{s.objs.find((x) => x.id === o)?.name}</b></button>)}</div>}
          {far && <p class="quiet">{u.name} moves first. The attack follows if nothing stops them.</p>}
          <Said p={p} />{plan?.no && plan.no !== p.said.value && <p class="said">{plan.no}</p>}
        </div>
      </div>
      <div class="choosing-end">
        {b?.opts && b.opts.length > 0 && <div class="opts">{b.opts.map((o) => <button key={o.id} type="button" class="check" role="switch" aria-checked={p.opts.value.includes(o.id)} onClick={() => p.option(o.id)}><i aria-hidden="true" /><span>{o.label}{o.no && <small> {o.no}</small>}</span><Cost c={o.cost} /></button>)}</div>}
      <footer>
        <Btn onClick={() => p.back()}>Back</Btn>
        {(n?.k === 'dir' || (n?.k === 'area' && p.part.value.at !== undefined && tg?.need?.k === 'area' && p.more.value === false && /×/.test(n.label))) && <Btn onClick={() => p.turn()}>Turn</Btn>}
        {p.to.value >= 0 && p.path.value && p.walk.value?.mode !== 'shift' && <Btn onClick={() => p.bend()} aria-label="Make the path pass through this square">Pass here</Btn>}
        <Btn kind="main" no={p.ready.value ? undefined : plan?.no ?? n?.label ?? 'Not complete.'} onClick={() => { if (p.ready.value) p.confirm(); else p.said.value = plan?.no ?? (n ? `${n.label}.` : null); }}>{p.more.value ? 'Next' : far ? 'Move and attack' : b?.group === 'power' ? 'Cast' : b?.group === 'fight' ? (/^(attack|nat)/.test(b.id) ? 'Attack' : b.label) : p.walk.value ? 'Go' : b?.label ?? 'Confirm'}</Btn>
      </footer>
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------- prompts */

function ReactPrompt({ t, a }: { t: Table; a: Ask }) {
  const o = t.react.value, s = t.s.view.value, u = s.units[a.u], no = o ? { ko: o.ko, avg: o.avg } : null, many = new Set(a.options.flatMap((c) => (c.u !== undefined ? [c.u] : []))).size > 1;
  const line = (x: { works?: number; ko: number; avg: number; note?: string } | undefined | null): ComponentChildren => x && <><span class="odd"><b>{pct(x.ko)}</b> Knocked Out</span><span class="odd"><b>{num(x.avg)}</b> damage</span>{x.works !== undefined && <span class="odd"><b>{pct(x.works)}</b> to work</span>}{x.note && <small>{x.note}</small>}</>;
  return (
    <Prompt a={a} t={t}>
      <div class="options reacts">
        {a.options.map((c, i) => { const x = o?.options.find((y) => y.id === c.id), { ent, for: whom } = (c.data ?? {}) as { ent?: string; for?: Uid }, who = c.u !== undefined && many ? `${s.units[c.u].name}: ` : '', aid = whom !== undefined && whom >= 0 && c.u !== undefined && whom !== c.u ? ` for ${s.units[whom].name}` : ''; return (
          <div key={c.id} class="react-row"><button type="button" class={cx('option', c.id === 'no' && 'decline', c.no && 'no')} onClick={() => (c.no ? (t.play.said.value = c.no) : t.play.answer(c.id))}><b><kbd>{i + 1}</kbd>{who}{c.label}{aid}</b><Cost c={c.cost} /><span class="odd-line">{line(c.id === 'no' ? no : x)}{c.no && <small>{c.no}</small>}</span></button>{ent && <button type="button" class="card-link" onClick={() => show(ent)} aria-label={`${c.label}: the rule`}>Rule</button>}</div>
        ); })}
        <p class="quiet">{u.name} has {u.ap} AP{o?.enemies !== undefined ? `, and ${o.enemies} more ${o.enemies === 1 ? 'enemy' : 'enemies'} can still attack them this round` : ''}.{o?.waits && u.ap <= 1 ? <strong> This is the last AP of a Hero who has not activated yet.</strong> : o?.waits ? ` ${u.name} has not activated yet.` : ''}</p>
      </div>
    </Prompt>
  );
}
function Prompt({ a, t, children }: { a: Ask; t: Table; children: ComponentChildren }) {
  const u = a.u >= 0 ? t.s.view.value.units[a.u] : undefined;
  return <div class="prompt" role="group" aria-label={heading(a, t.s.view.value)}><header>{u && <Face of={faceOf(u)} name={u.name} side={u.side} />}<h2>{heading(a, t.s.view.value)}</h2>{a.ent && <button type="button" class="card-link" onClick={() => show(a.ent)}>Rule</button>}</header>{children}<Said p={t.play} /></div>;
}
/** The one of ours that a source strikes, when they lie at 0 HP already: the chance to be Knocked Out says nothing then. */
function fallen(t: Table, a: Ask): string | null { const s = t.s.view.value, l = (s.srcs.find((x) => x.id === a.ctx.sid)?.tg ?? []).map((u) => s.units[u]).filter((u) => u && u.side === a.side); return l.length && l.every((u) => u.hp <= 0) ? l[0].name : null; }
function ListPrompt({ t, a }: { t: Table; a: Ask }) {
  // Edges of the map have a name as well as a place, so they stand here as buttons too. One combatant or nothing (`one`) is a yes or no.
  const w = t.s.view.value.map.w, named = (o: Ask['options'][number]): boolean => o.sq !== undefined && o.label !== squareName(w, o.sq), p = t.play, multi = (a.max ?? 1) > 1, squares = a.options.some((o) => o.sq !== undefined && !named(o)), one = !multi && a.point !== 'activate' && a.options.some((o) => o.id === 'no') && a.options.filter((o) => unitOf(a, o) >= 0).length === 1, units = !one && a.options.some((o) => unitOf(a, o) >= 0), quick = !multi && !squares && !units, s = t.s.view.value;
  const free = squares || units ? a.options.filter((o) => (o.sq === undefined || named(o)) && unitOf(a, o) < 0) : a.options, chosen = a.options.filter((o) => p.chosen.value.includes(o.id));
  return (
    <Prompt a={a} t={t}>
      {a.point === 'luck' && t.luck.value && <p class="way"><b>{pct(t.luck.value.better)}</b> that a new roll is better. {fallen(t, a) ? `${fallen(t, a)} is Knocked Out already.` : t.luck.value.stake}</p>}
      {(squares || units) && <p class="ask">{chosen.length ? chosen.map((o) => (o.sq !== undefined ? `Square ${o.label}` : o.label)).join(', ') : squares ? 'Choose a square on the map.' : a.point === 'activate' ? 'Choose on the map, or press a portrait.' : `Choose on the map, or here${multi ? `, up to ${a.max}` : ''}.`}</p>}
      {units && a.point !== 'activate' && <div class="targets">{a.options.filter((o) => unitOf(a, o) >= 0).map((o) => { const x = s.units[unitOf(a, o)]; return <button key={o.id} type="button" class={cx('target', o.no && 'no', p.chosen.value.includes(o.id) && 'chosen')} aria-pressed={p.chosen.value.includes(o.id)} onClick={() => p.choose(o)}><Face of={faceOf(x)} name={x.name} side={x.side} /><span>{o.label}<small>{x.hp} HP</small></span></button>; })}</div>}
      {squares && settings.value.list && <div class="squares">{a.options.filter((o) => o.sq !== undefined).slice(0, 80).map((o) => <button key={o.id} type="button" class={cx('option', p.chosen.value.includes(o.id) && 'chosen')} onClick={() => p.choose(o)}>{o.label}</button>)}</div>}
      {free.length > 0 && <div class={cx('options', quick && 'quick')}>{free.map((o, i) => <button key={o.id} type="button" class={cx('option', o.no && 'no', o.id === 'no' && 'decline', p.chosen.value.includes(o.id) && 'chosen')} aria-pressed={quick ? undefined : p.chosen.value.includes(o.id)} onClick={() => (o.no ? (p.said.value = o.no) : quick || !multi ? p.answer(o.id) : p.choose(o))}><b>{quick && <kbd>{i + 1}</kbd>}{o.label}</b>{!/\d (Luck|AP|NRG)\b/.test(o.label) && <Cost c={o.cost} />}{o.no && <small>{o.no}</small>}</button>)}</div>}
      {t.s.view.value.phase === 'setup' && t.s.q.suggest?.(a) && !chosen.length && <div class="row for-me"><Btn small onClick={() => t.chooseForMe()}>Choose for me</Btn><Btn small kind="plain" onClick={() => t.chooseForMe(true)}>And everything after this</Btn></div>}
      {!quick && <footer>{chosen.length > 0 && <Btn onClick={() => p.back()}>Back</Btn>}{squares && p.loose.value >= 0 && narrow.value && <Nudge p={p} />}{(p.pick.value || multi) && <Btn kind="main" no={p.pick.value ? undefined : `Choose ${a.min}.`} onClick={() => p.confirm()}>{a.point === 'activate' ? `Activate ${chosen[0]?.label ?? ''}` : 'Confirm'}</Btn>}</footer>}
    </Prompt>
  );
}

/* ---------------------------------------------------------------- the dock */

const waiting = computed(() => { const t = table.value; return !!t && t.play.acting.value >= 0; });
function Actions({ t, g }: { t: Table; g: ActionGroup }) {
  const l = t.play.buttons.value.filter((b) => b.group === g && b.id !== 'end').sort((a, b) => Number(!!a.no) - Number(!!b.no));
  if (!l.length) return <p class="quiet none">{g === 'power' ? 'This combatant knows no Powers.' : g === 'item' ? 'Nothing to use.' : 'Nothing to do here.'}</p>;
  return <div class="actions">{l.map((b, i) => <button key={b.id} type="button" class={cx('action', b.no && 'no')} aria-disabled={b.no ? 'true' : undefined} onClick={() => { t.play.press(b); if (!b.no) { group.value = null; if (!t.play.need.value && b.need.length === 0 && t.play.plan.value) t.play.confirm(); } }}><b>{i < 9 && !b.no && <kbd>{i + 1}</kbd>}{b.label}</b><span class="cost">{cost(b.cost)}</span>{b.no && <small>{b.no}</small>}</button>)}</div>;
}
function Bar({ t }: { t: Table }) {
  const p = t.play, on = waiting.value, end = p.buttons.value.find((b) => b.id === 'end'), u = on ? t.s.view.value.units[p.acting.value] : null;
  return (
    <div class="bar" role="toolbar" aria-label={u ? `Actions for ${u.name}` : 'Actions'} onKeyDown={arrows}>
      {GROUPS.map(([g, name]) => { const l = p.buttons.value.filter((b) => b.group === g && b.id !== 'end'), any = l.some((b) => !b.no); return <button key={g} type="button" class={cx('grp', !any && 'none')} aria-expanded={group.value === g} disabled={!on} onClick={() => { p.clear(); group.value = group.value === g ? null : g; }}><b>{name}</b>{on && <small>{any ? l.filter((b) => !b.no).length : 'none'}</small>}</button>; })}
      <button type="button" class={cx('grp', 'end', end?.no && 'none')} disabled={!on} onClick={() => p.end()}><b>End</b>{u && <small>{u.ap > 0 && !end?.no ? `keep ${u.ap}` : 'turn'}</small>}</button>
    </div>
  );
}
function Dock({ t }: { t: Table }) {
  const p = t.play, a = p.ask.value, playing = t.stage.playing.value, busy = t.s.busy.value, choosing = !!a && (p.button.value || p.far.value || p.to.value >= 0 || a.domain === 'sel' || a.domain === 'path');
  if (t.s.view.value.over && !playing) return <Report t={t} />;
  const lesson = lessonFor(t);
  if (lesson) return <Coach key={lesson.id} t={t} l={lesson} />;
  if (playing || !a) return <div class="dock slim"><p>{t.replaying.value ? 'Showing it again.' : playing ? doing(t) : busy ?? 'One moment.'}</p>{playing && <Btn kind="main" onClick={() => t.stage.skip()}>Skip</Btn>}</div>;
  if (choosing && !(a.domain === 'path' && p.to.value < 0)) return <div class="dock"><Choosing t={t} /></div>;
  if (a.point === 'act') {
    const g = group.value ?? (narrow.value ? null : 'fight');
    return g ? <div class="dock group">{narrow.value && <header><h2>{GROUPS.find((x) => x[0] === g)![1]}</h2><Btn kind="plain" onClick={() => { group.value = null; }}>Close</Btn></header>}<Actions t={t} g={g} /><Said p={p} />{!narrow.value && !p.said.value && <p class="quiet hint">Choose an action here, a square to move to, or an enemy to attack.</p>}</div> : p.said.value ? <div class="dock slim"><Said p={p} /></div> : null;
  }
  return <div class="dock">{a.point === 'react' ? <ReactPrompt t={t} a={a} /> : <ListPrompt t={t} a={a} />}</div>;
}
function doing(t: Table): string { const s = t.stage.shown.value, u = s.units[s.active]; return u ? `${u.name} acts.` : `${PHASE[s.phase]}.`; }

function Report({ t }: { t: Table }) {
  const o = t.s.view.value.over!, r = t.s.brief.value.report, m = { id: t.s.id, kind: 'battle' as const, name: t.s.title, note: '', at: Date.now() };
  const [open, set] = useState(true), b = battle();
  const body = (
    <>
      <p class="lede">{o.why.replace(/[.]?$/, '.')}</p>
      {r?.lines.slice(r.lines[0].replace(/[.]$/, '') === o.why.replace(/[.]$/, '') ? 1 : 0).map((l) => <p key={l}><Rich text={l} /></p>)}
      {r?.coins.length ? <><Label>Coins</Label><table class="tally"><tbody>{r.coins.map((c) => <tr key={c.why}><td>{c.why}</td><td><Coins n={c.n} /></td></tr>)}<tr class="sum-row"><td>Total</td><td><Coins n={r.coins.reduce((n, c) => n + c.n, 0)} /></td></tr></tbody></table></> : null}
      {r?.rival && <><Label>The rivals</Label><p><Rich text={r.rival} /></p></>}
      {b?.plan.from === 'learn' && <><Label>After your first game</Label>{(textOf(entry('rule.a-12')?.e) ?? '').split('\n\n').slice(-2).map((x) => <p key={x}><Rich text={x} /></p>)}</>}
      {store.value && <Btn kind="plain" small onClick={() => void exportSave([t.s.id], m)}>Export this battle</Btn>}
    </>
  );
  return <>
    <div class="dock slim"><p>{r?.grade ?? 'The battle is over'}.</p><Btn onClick={() => set(true)}>Report</Btn><Btn kind="main" onClick={home}>Leave</Btn></div>
    {open && <Sheet title={r?.grade ?? 'The battle is over'} cls="card report" bare onClose={() => set(false)} foot={<><Btn onClick={() => set(false)}>See the map</Btn>{b && <Btn onClick={() => { home(); b.plan.from === 'learn' ? go('play') : again(b.plan); }}>{b.plan.from === 'learn' ? 'Play Now' : 'Play again'}</Btn>}<Btn kind="main" onClick={home}>Title screen</Btn></>}><Picture id={pictureOf({ id: t.s.brief.value.ent ?? '', climate: '' })} cls="entry-art scenario" alt="" /><header class="report-head"><Tag>{t.s.brief.value.name}</Tag><h2>{r?.grade ?? 'The battle is over'}</h2><Brush /></header>{body}</Sheet>}
  </>;
}

/* ----------------------------------------------------------------- the map */

function describe(t: Table, q: Sq): string {
  const s = t.stage.shown.value, m = s.map, f = m.feat[q] >= 0 ? m.features[m.feat[q]] : undefined, u = s.units.find((x) => x.at === 'in' && x.sq >= 0 && inside(x, q, m.w)), mk = t.play.marks.value, k = mk.reach?.cost[q] ?? -1, tags = m.tags[q];
  return [squareName(m.w, q), u ? `${u.name}, ${u.hp} of ${u.hpMax} HP` : '', f?.name ?? '', m.type[q] === T_BLOCKING ? 'Blocking Terrain' : m.type[q] === T_IMPASSABLE ? 'Impassable Terrain' : m.type[q] === T_COVER ? 'Cover Terrain' : 'Open Terrain', tags & TAG.difficult ? 'Difficult Terrain' : '', tags & TAG.dangerous ? 'Dangerous Terrain' : '', m.elev[q] ? `Elevation ${m.elev[q]}"` : '', ...s.objs.filter((o) => o.sq === q && !o.gone && o.held < 0).map((o) => o.name), k > 0 ? `${inches(k)} to move here` : '', mk.squares?.includes(q) ? 'legal' : '', u && mk.units?.some((x) => x.u === u.id && x.as !== 'no') ? 'legal target' : ''].filter(Boolean).join(', ');
}
const inside = (u: { sq: Sq; sz: number }, q: Sq, w: number): boolean => { const n = u.sz < 2 ? 1 : u.sz, x = (q % w) - (u.sq % w), y = Math.floor(q / w) - Math.floor(u.sq / w); return x >= 0 && y >= 0 && x < n && y < n; };
/** The board again as buttons, for a keyboard and a screen reader. It shows itself when it has the focus. */
function Mirror({ t }: { t: Table }) {
  const s = t.stage.shown.value, m = t.play.marks.value, how = new Map((m.units ?? []).map((x) => [x.u, x.as])), a = t.play.ask.value;
  const units = s.units.filter((u) => u.at === 'in'), squares = (m.squares ?? (m.reach ? [...m.reach.cost.keys()].filter((q) => m.reach!.cost[q] > 0) : [])), near = a && a.u >= 0 ? s.units[a.u].sq : 0, d = (q: Sq): number => Math.max(Math.abs((q % s.map.w) - (near % s.map.w)), Math.abs(Math.floor(q / s.map.w) - Math.floor(near / s.map.w)));
  if (t.stage.playing.value) return null;
  return (
    <section class={cx('mirror', settings.value.list && 'on')} aria-label="The map as a list">
      <h2>Combatants</h2>
      <ul>{units.sort((x, y) => Number(!!how.get(y.id)) - Number(!!how.get(x.id)) || d(x.sq) - d(y.sq)).map((u) => { const h = how.get(u.id); return <li key={u.id}><button type="button" onClick={() => t.port.onUnit(u.id)}>{u.name}, {u.side === 0 ? 'ally' : u.side === 1 ? 'rival' : 'Monster'}, {u.hp} of {u.hpMax} HP, {squareName(s.map.w, u.sq)}{h ? (h === 'no' ? ', not legal' : h === 'chosen' ? ', chosen' : h === 'cover' ? ', legal target in Cover' : ', legal target') : ''}</button></li>; })}</ul>
      {m.objects?.length ? <><h2>Objects</h2><ul>{m.objects.map((x) => <li key={x.o}><button type="button" onClick={() => t.port.onObject(x.o)}>{s.objs.find((o) => o.id === x.o)?.name}{x.chosen ? ', chosen' : ''}</button></li>)}</ul></> : null}
      {squares.length > 0 && <><h2>Squares</h2><ul class="cells">{squares.sort((x, y) => d(x) - d(y)).slice(0, 72).map((q) => <li key={q}><button type="button" onClick={() => t.port.onSquare(q)}>{squareName(s.map.w, q)}{m.reach ? `, ${inches(m.reach.cost[q])}` : ''}</button></li>)}</ul></>}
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
  useLayoutEffect(() => { const b = mountBoard(host.current!, t.port); t.board = b; requestAnimationFrame(() => t.frame()); return () => { b.destroy(); if (t.board === b) t.board = null; }; }, [t]);
  return (
    <section class={cx('map', draws && 'draws')} aria-label="Battlefield">
      <div class="board" ref={host} />
      {draws && <Opening t={t} onEnd={() => set(false)} />}
      <p class="sr" aria-live="assertive">{cursor >= 0 ? describe(t, cursor) : ''}</p>
      <Mirror t={t} />
      <Aftermath t={t} />
    </section>
  );
}
/** One line for each Hero hurt in the Monster Phase. Pressing it shows how it happened. */
function Aftermath({ t }: { t: Table }) {
  const l = t.hurt.value, s = t.stage.shown.value;
  if (!l.length || t.stage.playing.value) return null;
  return <div class="aftermath"><header><h3>Monster Phase</h3><button type="button" class="x" aria-label="Close" onClick={() => { t.hurt.value = []; }}>Close</button></header>{l.map((h) => <button key={h.u} type="button" onClick={() => void t.replay(h)} aria-label={`${s.units[h.u].name}: ${h.text}. Show it again`}><b>{s.units[h.u].name}</b>: {h.text}<svg viewBox="0 0 10 10" aria-hidden="true"><path d="M2 1L9 5L2 9Z" /></svg></button>)}</div>;
}
/** On a phone the log is one line, so the book speaks here, while nothing is being asked. Elsewhere it speaks in the log. */
function VoiceSlip({ t }: { t: Table }) {
  const v = t.voice.value;
  useEffect(() => { if (!v) return; const id = setTimeout(() => { if (t.voice.peek() === v) t.voice.value = null; }, 4000 + v.text.length * 25); return () => clearTimeout(id); }, [v]);
  if (!v || !narrow.value || (t.play.ask.value && !t.stage.playing.value)) return null;
  return <button type="button" class="voice" onClick={() => { t.voice.value = null; }} aria-label={`${v.name}. ${v.text} Close`}><Picture id={artFor(v.ent)} alt="" eager /><span><b>{v.name}</b><q>{(v.text.match(/^[^.!?]+[.!?]+/) ?? [v.text])[0]}</q></span></button>;
}

/* -------------------------------------------------------------- the screen */

function Status({ t }: { t: Table }) {
  const s = t.stage.shown.value, b = t.s.brief.value, u = s.units[s.active];
  return (
    <header class="status">
      <button type="button" class="status-line" onClick={() => { sheet.value = 'track'; }} aria-label={`Round ${s.round}${b.rounds ? ` of ${b.rounds}` : ''}, ${PHASE[s.phase]}. Objectives`}>{s.round > 0 ? <Num n={s.round} /> : <Mark id="MARK-ARMS-10" cls="arms" />}<span><b>{PHASE[s.phase]}</b><small>{u ? `${u.name} acts` : s.round > 0 && b.rounds ? `of ${b.rounds} rounds` : b.name}{b.clock ? ` · ${b.clock.name} ${b.clock.now}/${b.clock.of}` : ''}</small></span></button>
      <Btn kind="plain" small no={t.s.canUndo.value ? undefined : 'Nothing to undo.'} onClick={() => t.undo()}>Undo</Btn>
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
        {row('Objectives', t.s.brief.value.name, () => { sheet.value = 'track'; })}
        {row('Log', 'Everything so far', () => { sheet.value = 'log'; })}
        {teaching.value && row('Stop the lessons', 'Play on without them', () => { close(); hush(); })}
        {row('Codex', 'The whole rulebook', () => { close(); go('codex'); })}
        {row('Settings', 'Pace, text, and orders', () => { close(); go('settings'); })}
        {l?.withdraw && row('Withdraw', 'Leave with what you have', () => { sheet.value = 'withdraw'; }, l.withdraw.no)}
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

export function Battle({ arg }: { arg: string }) {
  const s = session.value;
  if (!s) return <Page title="Battle" arms={5}><p class="lede" role="status">{arg && !trouble.value && (!store.value || saves.value.some((m) => m.id === arg)) ? 'Setting the table again.' : trouble.value ?? 'No battle is open.'}</p><div class="row"><Btn kind="main" onClick={home}>Title screen</Btn></div></Page>;
  return <Open key={s.id} s={s} />;
}
function Open({ s }: { s: Session }) {
  const [t] = useState(() => new Table(s)), foot = useRef<HTMLDivElement>(null), root = useRef<HTMLDivElement>(null), wide = !narrow.value, p = t.play;
  useEffect(() => { table.value = t; group.value = null; sheet.value = null; return () => { t.destroy(); if (table.peek() === t) table.value = null; }; }, [t]);
  // Tell the board how much of the map the dock covers.
  useLayoutEffect(() => {
    const el = root.current!, measure = (): void => { const m = el.querySelector('.map')?.getBoundingClientRect(), d = el.querySelector('.over')?.getBoundingClientRect(); if (!m) return; const over = d && d.height && d.left < m.right && d.right > m.left ? Math.max(0, m.bottom - d.top) : 0, now = t.inset.peek(); if (Math.abs(now.bottom - over) > 1) { t.inset.value = { ...now, bottom: over }; if (over > now.bottom) t.frame(); } };
    const mo = new MutationObserver(() => requestAnimationFrame(measure)), ro = new ResizeObserver(measure);
    mo.observe(foot.current!, { childList: true, subtree: true, characterData: true }); ro.observe(foot.current!); ro.observe(el);
    measure();
    return () => { mo.disconnect(); ro.disconnect(); };
  }, [t]);
  useSteps(t);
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
  const last = [...t.lines.value].reverse().find((l) => l.k === 'say'), shown = p.shown.value, title = useComputed(() => `${s.title}, Round ${t.stage.shown.value.round}`);
  return (
    <div class={cx('battle', still.value && 'still')} ref={root}>
      <h1 class="sr">{title}</h1>
      <Status t={t} />
      <MapArea t={t} />
      {wide && <aside class="left"><Party t={t} big /></aside>}
      {wide && <aside class="right"><Track t={t} /><LogView t={t} /></aside>}
      <div class="foot" ref={foot}>
        {!wide && <button type="button" class="last" onClick={() => { sheet.value = 'log'; }} aria-label="Open the log"><Lozenge /><span>{last ? plainLine(last) : 'The battle begins.'}</span></button>}
        {!wide && <Party t={t} />}
        <Bar t={t} />
        <div class="over"><VoiceSlip t={t} /><Dock t={t} /></div>
      </div>
      <Speaker t={t} />
      {trouble.value && <p class="trouble" role="alert">{trouble.value}</p>}
      {sheet.value === 'menu' && <Menu t={t} />}
      {sheet.value === 'log' && <Sheet title="Log" cls="tall" onClose={() => { sheet.value = null; }}><LogView t={t} /></Sheet>}
      {sheet.value === 'track' && <Sheet title="Objectives" onClose={() => { sheet.value = null; }}><Track t={t} />{s.brief.value.facts && <><Label>The terms</Label><Facts l={s.brief.value.facts} small /></>}{s.brief.value.ent && <details class="scn"><summary>The scenario, as printed</summary><EntryBody id={s.brief.value.ent} /></details>}</Sheet>}
      {(sheet.value === 'withdraw' || sheet.value === 'concede') && s.leave && (() => { const k = sheet.value as 'withdraw' | 'concede', x = s.leave[k]!; return <Sheet title={k === 'withdraw' ? 'Withdraw?' : 'Concede?'} onClose={() => { sheet.value = null; }} foot={<><Btn kind={x.go ? 'line' : 'main'} onClick={() => { sheet.value = null; }}>Fight on</Btn>{x.go && <Btn kind="main" onClick={() => { sheet.value = null; x.go!(); }}>{k === 'withdraw' ? 'Withdraw' : 'Concede'}</Btn>}</>}><p><Rich text={x.text} /></p></Sheet>; })()}
      {shown >= 0 && <UnitSheet s={t.stage.shown.value} u={shown} note={p.said.value} onClose={() => { p.shown.value = -1; p.said.value = null; }} orders={t.stage.shown.value.units[shown].side === 0 ? (t.orders.value.get(shown) ?? t.ordersOf(shown)) : undefined} onOrders={(o) => t.setOrders(shown, o)} />}
    </div>
  );
}
export { States, Band, Mark, back };
