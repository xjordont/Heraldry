// Creating a Hero: dealt with one tap, or answered question by question, with the dice of the book where it lets a player roll.
import { signal } from '@preact/signals';
import type { ComponentChildren } from 'preact';
import { useMemo, useState } from 'preact/hooks';
import type { CampAsk, Campaign, DraftMove, Member } from '../../campaign/index.ts';
import { answered, asks, dueRolls, missing, type Ask } from '../../setup/create.ts';
import type { Style } from '../../setup/party.ts';
import { STYLE } from '../../game/brief.ts';
import { campaignMoves, faceIn, type Making } from '../../game/roster.ts';
import { Page } from '../app.tsx';
import { db, entry, nameOf } from '../book.ts';
import { HeroSheet, show } from '../card.tsx';
import { JoinCampaign } from '../heroes.tsx';
import { kept } from '../kept.ts';
import { Btn, Choices, cx, Label, Lozenge, Sheet } from '../kit.tsx';
import { Rich } from '../rich.tsx';
import { atRest, camp, does, HeroLine, say, to, word, Word } from './parts.tsx';

const way = signal<'deal' | 'steps'>('deal');
interface Lean { cls: string; anc: string; bg: string; style: string }
const NONE: Lean = { cls: '', anc: '', bg: '', style: '' };
/** One of a list, in a sheet: names, what they are, and why not. */
export function Pick({ title, options, value, none, onPick, onClose, many: need = 1, foot }: { title: string; options: { id: string; name: string; no?: string }[]; value: readonly string[]; none?: string; onPick: (ids: string[]) => void; onClose: () => void; many?: number; foot?: ComponentChildren }) {
  const [ids, set] = useState<readonly string[]>(value), [why, tell] = useState<string | null>(null), l = none ? [{ id: '', name: none, no: undefined }, ...options] : options;
  const press = (o: { id: string; no?: string }): void => {
    if (o.no) { tell(o.no); return; }
    tell(null);
    if (need === 1) { onPick(o.id ? [o.id] : []); onClose(); return; }
    set((x) => (x.includes(o.id) ? x.filter((y) => y !== o.id) : x.length < need ? [...x, o.id] : x));
  };
  return (
    <Sheet title={title} cls="changer" onClose={onClose} foot={<>{foot}{need > 1 ? <Btn kind="main" no={ids.length === need ? undefined : `Choose ${need}`} onClick={() => { if (ids.length !== need) { tell(`Choose ${need}: ${ids.length} so far.`); return; } onPick([...ids]); onClose(); }}>Take these</Btn> : <Btn onClick={onClose}>Close</Btn>}</>}>
      {need > 1 && <p class="ask" role="status">{ids.length} of {need} chosen.</p>}
      {why && <p class="said" role="alert">{why}</p>}
      <ul class="choice-list" role={need > 1 ? 'group' : 'radiogroup'} aria-label={title}>{l.map((o) => { const on = o.id ? ids.includes(o.id) : !ids.length, text = does(o.id), card = o.id && entry(o.id)?.e.id === o.id; return (
        <li key={o.id} class={cx('choice', on && 'on', o.no && 'no')}><button type="button" role={need > 1 ? 'checkbox' : 'radio'} aria-checked={on} aria-disabled={o.no ? 'true' : undefined} onClick={() => press(o)}><span><b>{o.name}</b>{text && <small><Rich text={text} links={false} /></small>}{o.no && <small class="why">{o.no}</small>}</span><i aria-hidden="true">{on && <Lozenge />}</i></button>{card && <button type="button" class="card-link" onClick={() => show(o.id)} aria-label={`Card: ${o.name}`}>Card</button>}</li>
      ); })}</ul>
    </Sheet>
  );
}
function ItemRow({ name, value, onClick, label = 'Change', children }: { name: string; value: ComponentChildren; onClick?: () => void; label?: string; children?: ComponentChildren }) {
  return <div class="item"><dt>{name}</dt><dd>{value}</dd>{onClick && <Btn kind="plain" small onClick={onClick} aria-label={`${label}: ${name}`}>{label}</Btn>}{children}</div>;
}
/** Whoever comes from the roster looks here as they do there. */
const faced = (m: Making): { portrait?: string } => { const portrait = faceIn(kept.peek(), m); return portrait ? { portrait } : {}; };
/** The record of one Hero who is not in a battle. */
export function Record({ m, party, leader }: { m: Member; party: string; leader?: string }) { const s = useMemo(() => atRest([m], party, leader), [m]); return <HeroSheet u={s.units[0]} s={s} />; }

export function Make({ a, c }: { a: CampAsk; c: Campaign }) {
  const d = a.draft!, f = a.format ?? {}, begun = Object.keys(d.a).length > 0 || Object.keys(d.dice).length > 0, steps = way.value === 'steps' || begun;
  const [lean, setLean] = useState<Lean>(NONE), [open, setOpen] = useState<string | null>(null), n = c.parties[0].heroes.length;
  const recruit = c.phase === 'town';
  const quick = { draft: { quick: { ...(lean.cls ? { cls: lean.cls } : {}), ...(lean.anc ? { anc: lean.anc } : {}), ...(lean.bg ? { bg: lean.bg } : {}), ...(lean.style ? { style: lean.style as Style } : {}) } } };
  const seen = useMemo(() => (steps ? null : camp.peek()!.peek(quick)), [a, lean, steps]), book = db.value!;
  const lists: Record<string, { title: string; none: string; options: { id: string; name: string; no?: string }[] }> = {
    cls: { title: 'Class', none: 'Whatever the party needs', options: book.classes.all.map((x) => ({ id: x.id, name: x.name })) },
    anc: { title: 'Ancestry', none: 'By chance', options: asks(book, d, f)[0].options },
    bg: { title: 'Background', none: 'By chance', options: book.backgrounds.all.map((x) => ({ id: x.id, name: x.name })) },
    style: { title: 'Leaning', none: 'As the party leans', options: Object.entries(STYLE).map(([id, x]) => ({ id, name: x.name })) },
  };
  const head = <><p class="lede">{recruit ? 'A recruit joins the Roster at the Grand Hall.' : `${n ? `${n === 1 ? 'One Hero has' : `${n} Heroes have`} signed on with ${c.parties[0].name}.` : `${c.parties[0].name} have a name, and nobody in it yet.`}`}</p>{n > 0 && !recruit && <ul class="roster">{c.parties[0].heroes.map((m) => <HeroLine key={m.hero.id} m={m} onClick={() => to(`hero/${m.hero.id}`)} />)}</ul>}</>;
  // A Hero of the player's own answers every question of the creation at once.
  const own = begun ? null : <JoinCampaign rare={f.rare} taken={c.parties[0].heroes.map((m) => m.hero.name)} onPick={(m) => { try { return campaignMoves(book, { ...m, ...faced(m) }, d, f).every((x) => say({ draft: x })); } catch (e) { word.value = { text: (e as Error).message, bad: true }; return true; } }} />;
  if (steps) return <Steps a={a} c={c} head={<>{head}{own}</>} />;
  const m = seen as Member | string;
  return (
    <div class="muster">
      <Page title={a.title.replace(/\.$/, '')} short="New Hero" arms={6}>
        {head}
        {own}
        <Choices label="How" value="deal" options={[['deal', 'Dealt'], ['steps', 'Step by step']]} onChange={(x) => { way.value = x as 'deal' | 'steps'; }} />
        <dl class="items">{(['cls', 'anc', 'bg', 'style'] as const).map((k) => <ItemRow key={k} name={lists[k].title} value={lean[k] ? lists[k].options.find((o) => o.id === lean[k])?.name ?? nameOf(lean[k]) : lists[k].none} onClick={() => setOpen(k)} />)}</dl>
        <Word />
        {typeof m === 'string' ? <p class="said">{m}</p> : <><Label>This is who comes</Label><Record m={m} party={c.parties[0].name} /></>}
      </Page>
      <footer class="page-foot">{a.back ? <Btn onClick={() => say('back')}>Back</Btn> : !recruit && <Btn onClick={() => { camp.peek()!.deal(); word.value = null; to(); }}>Deal the rest</Btn>}<Btn kind="main" onClick={() => { if (say(quick)) { setLean(NONE); document.querySelector('.scroll')?.scrollTo(0, 0); } }}>Sign on</Btn></footer>
      {open && <Pick title={lists[open].title} none={lists[open].none} options={lists[open].options} value={lean[open as keyof Lean] ? [lean[open as keyof Lean]] : []} onPick={([id = '']) => setLean({ ...lean, [open]: id })} onClose={() => setOpen(null)} />}
    </div>
  );
}
const DIE: Record<string, 'anc' | 'bg' | 'cls' | 'pkg'> = { anc: 'anc', bg: 'bg', cls: 'cls', pkg: 'pkg' };
const PART: Record<number, string> = { 2: 'Who they are', 3: 'Ancestry', 4: 'Powers', 5: 'Talents', 6: 'Equipment' };
/** The steps of 6.2, one row for each question. */
function Steps({ a, c, head }: { a: CampAsk; c: Campaign; head: ComponentChildren }) {
  const d = a.draft!, f = a.format ?? {}, book = db.value!, l = asks(book, d, f), miss = missing(book, d, f), due = dueRolls(d, f), [open, setOpen] = useState<string | null>(null), move = (x: DraftMove): void => { say({ draft: x }); };
  const ready = !miss.length && !!d.name, who = useMemo(() => (miss.length ? null : camp.peek()!.peek({ draft: { done: true } })), [a]), ask = l.find((x) => x.id === open);
  const val = (x: Ask): ComponentChildren => (x.picked.length ? x.picked.map((id) => x.options.find((o) => o.id === id)?.name ?? nameOf(id)).join(', ') : <span class="quiet">{x.wait ?? 'Open'}</span>);
  const rolled = (x: Ask): string => (d.dice[x.id]?.length ? ` (rolled ${d.dice[x.id].join(', ')})` : '');
  const rolls = (x: Ask): ComponentChildren => (x.dice && DIE[x.id] && !x.wait && !d.dice[x.id] ? <div class="row dice-row">{x.dice.map((n) => <Btn key={n} small onClick={() => move({ roll: DIE[x.id], ...(x.dice!.length > 1 ? { die: n } : {}) })}>{x.dice!.length > 1 ? `d${n}` : `Roll the d${n}`}</Btn>)}{x.id === 'cls' && <span class="quiet">A larger die reaches more of the twelve classes: {book.heroTables.randomClass.map((y) => `${y.roll} ${y.name}`).join(', ')}.</span>}</div> : null);
  const groups = [...new Set(l.map((x) => x.step))];
  return (
    <div class="muster">
      <Page title={a.title.replace(/\.$/, '')} short="New Hero" arms={6}>
        {head}
        {!Object.keys(d.a).length && <Choices label="How" value="steps" options={[['deal', 'Dealt'], ['steps', 'Step by step']]} onChange={(x) => { way.value = x as 'deal' | 'steps'; }} />}
        {f.matched ? <p class="quiet">Matched play ignores every bonus for a random Hero.</p> : <p class="quiet">Whatever you roll instead of choosing brings a small bonus with it.</p>}
        <label class="input"><span>Name</span><input type="text" maxLength={32} defaultValue={d.name} onChange={(e) => move({ name: e.currentTarget.value })} /></label>
        {groups.map((g) => <section key={g}><Label>{PART[g] ?? 'More'}</Label><dl class="items">{l.filter((x) => x.step === g).map((x) => <ItemRow key={x.id} name={x.title.replace(/^Choose (an? |the )?/, '').replace(/^./, (y) => y.toUpperCase())} value={<>{val(x)}{rolled(x)}</>} label={answered(x) ? 'Change' : 'Choose'} onClick={x.wait ? undefined : () => setOpen(x.id)}>{rolls(x)}</ItemRow>)}</dl></section>)}
        {due.length > 0 && <div class="row">{due.map((x) => <Btn key={x} onClick={() => move({ roll: x })}>{x === 'scrolls' ? 'Roll the scrolls of the Apprentice' : 'Roll the Talent of the Random Class Bonus'}</Btn>)}</div>}
        <Word />
        {who && typeof who !== 'string' ? <><Label>The Hero</Label><Record m={who} party={c.parties[0].name} /></> : miss.length > 0 && <p class="quiet">Still open: {[...new Set(miss.map((x) => x.replace(/\.$/, '')))].join('; ')}.</p>}
      </Page>
      <footer class="page-foot"><Btn onClick={() => { word.value = camp.peek()!.fill() ? { text: 'Everything that was open is chosen. Look it over, and change what you like.' } : { text: 'Something is still open: choose it yourself.', bad: true }; }}>Choose for me</Btn>{a.back && <Btn onClick={() => say('back')}>Back</Btn>}<Btn kind="main" no={ready ? undefined : 'Not finished'} onClick={() => { if (!ready) word.value = { text: miss[0] ?? 'Give the Hero a name first.', bad: true }; else if (say({ draft: { done: true } })) way.value = 'deal'; }}>Sign on</Btn></footer>
      {ask && <Pick title={ask.title} options={ask.options} value={ask.picked} many={ask.need} onPick={(ids) => move({ set: ask.id, ids })} onClose={() => setOpen(null)} />}
    </div>
  );
}
