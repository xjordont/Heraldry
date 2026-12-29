// Making a Hero, page by page, in the order of 6.2: what the book asks, what may be chosen and why not, and what it comes to.
import type { ComponentChildren } from 'preact';
import { signal } from '@preact/signals';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { everyFace, facesOf, KINS } from '../game/faces.ts';
import * as R from '../game/roster.ts';
import { answered, equipNo, gear, itemName, sentence as stop, type Ask, type Option } from '../setup/create.ts';
import { MAX_LEVEL } from '../setup/advance.ts';
import { misfits } from '../setup/party.ts';
import type { HeroRecord } from '../engine/api.ts';
import type { ItemInst } from '../engine/types.ts';
import { Page } from './app.tsx';
import { arsenal, mean } from './arms.ts';
import { artFor, artMeta } from './assets.ts';
import { PowerFields } from './blocks.tsx';
import { all, db, entry, flavourOf, nameOf, textOf, type Entry } from './book.ts';
import { show } from './card.tsx';
import { anew, bench, kept, lay, newId, save, throwing, word } from './kept.ts';
import { AVERAGE, Quality, sideNow, sideOf, tells as tellsOf } from './goods.tsx';
import { Btn, Brush, Check, Choices, Coins, cx, Die, Face, Label, Lozenge, Num, Picture, Sheet, StatBar, Tag } from './kit.tsx';
import { settings } from './settings.ts';
import { list } from './log.ts';
import { parseText } from './pages.ts';
import { Attr, HeroRecordPage, one, penOf, plus, said } from './record.tsx';
import { filled, whoOf, type Who } from './reckon.ts';
import { Rich } from './rich.tsx';
import { go } from './route.ts';
import { Find, finds, useScale, Versus, Weigh, type Side } from './versus.tsx';

const AB = ['STR', 'DEX', 'INT', 'SPI'];
type StepId = 'mini' | 'anc' | 'bg' | 'cls' | 'scores' | 'powers' | 'talents' | 'pkg' | 'levels' | 'gear' | 'record';
interface Step { id: StepId; name: string; /** Number in the list of 6.2, or the section. */ of: string; quote: string; asks: string[] }
/** The words of one numbered step of 6.2. */
const printedStep = (n: number): string => new RegExp(`^${n}\\. (.*)$`, 'm').exec(textOf(entry('rule.6-2')?.e))?.[1] ?? '';
const sentence = (ent: string, from: string): string => { const t = textOf(entry(ent)?.e), i = t.indexOf(from), end = /[.!?](?=\s|$)/.exec(t.slice(i)); return i < 0 ? '' : t.slice(i, i + (end ? end.index + 1 : t.length)); };
function steps(m: R.Making): Step[] {
  const q = R.questions(db.value!, m), has = (id: string): boolean => q.some((x) => x.id === id), cls = entry(m.draft.a.cls?.[0])?.e, on = (f: (x: Ask) => boolean): string[] => q.filter(f).map((x) => x.id);
  const fixed = new Set(['anc', 'bg', 'cls', 'pkg', 'powers']);
  return ([
    { id: 'mini', name: 'Miniature', of: '1', quote: printedStep(1), asks: [] },
    { id: 'anc', name: 'Ancestry', of: '2', quote: printedStep(2), asks: ['anc'] }, { id: 'bg', name: 'Background', of: '2', quote: printedStep(2), asks: ['bg'] }, { id: 'cls', name: 'Class', of: '2', quote: printedStep(2), asks: ['cls'] },
    { id: 'scores', name: 'Ability scores', of: '3', quote: printedStep(3), asks: on((x) => x.step === 3 || x.id === 'cls.list') },
    ...(!cls || has('powers') ? [{ id: 'powers', name: 'Powers', of: '4', quote: printedStep(4), asks: ['powers'] } as Step] : []),
    { id: 'talents', name: 'Talents', of: '5', quote: printedStep(5), asks: on((x) => x.step === 5 && !fixed.has(x.id)) },
    { id: 'pkg', name: 'Equipment', of: '6', quote: printedStep(6), asks: on((x) => x.step === 6) },
    { id: 'levels', name: 'Levels', of: '6.17', quote: sentence('rule.6-17', 'To create a Hero above Level 1'), asks: [] },
    { id: 'gear', name: 'Purchases', of: '6.17', quote: sentence('rule.6-17', 'Each party may spend those coins'), asks: [] },
    { id: 'record', name: 'Hero record', of: '8', quote: printedStep(8), asks: [] },
  ] as Step[]);
}
const got = (m: R.Making, k: string): string => m.draft.a[k]?.[0] ?? '';
/** What is still open on a page, in a sentence, or null. */
function openOn(m: R.Making, s: Step): string | null {
  const d = db.value!, q = R.questions(d, m).filter((x) => s.asks.includes(x.id)), due = R.due(m);
  for (const x of q) if (!answered(x)) return x.wait ?? (x.need > 1 ? `${x.title.replace(/[.?!]$/, '')}: ${x.need - x.picked.length} to go.` : stop(x.title));
  if (s.id === 'scores' && !(got(m, 'anc') && got(m, 'bg') && got(m, 'cls'))) return 'Choose the ancestry, the background, and the class first.';
  if (s.id === 'gear' && !R.view(d, { ...m, lvl: 1 }).hero) return 'Finish the Hero of Level 1 first.';
  if (s.id === 'talents' && due.includes('cls.talent')) return 'Roll the Talent of the Random Class Bonus.';
  if (s.id === 'pkg' && due.includes('scrolls')) return 'Roll the scrolls of the Apprentice.';
  if (s.id === 'levels') return R.view(d, m).open.find((x) => x.startsWith('Level ')) ?? null;
  return s.id === 'record' && !m.draft.name.trim() ? 'Give the Hero a name.' : null;
}
/** The answers of a page in a few words, for the list of steps. */
function gives(m: R.Making, s: Step): string {
  const d = db.value!, v = R.view(d, m);
  switch (s.id) {
    case 'mini': return m.portrait ? faceName(m.portrait) : 'A face that fits them';
    case 'anc': case 'bg': case 'cls': return nameOf(got(m, s.id));
    case 'scores': return got(m, 'anc') && got(m, 'bg') && got(m, 'cls') ? now(m).map((x, i) => `${AB[i]} ${plus(x)}`).join(', ') : '';
    case 'powers': return list((m.draft.a.powers ?? []).map((x) => nameOf(x)));
    case 'talents': return list([got(m, 'general'), got(m, 'cls.talent'), got(m, 'talent')].filter(Boolean).map((x) => nameOf(x)));
    case 'pkg': return nameOf(got(m, 'pkg'));
    case 'levels': return `Level ${m.lvl}`;
    case 'gear': return v.hero ? (m.cart.length ? list(m.cart.map((x) => itemName(d, x))) : 'Nothing bought') : '';
    case 'record': return m.draft.name;
  }
}
const now = (m: R.Making): number[] => { const l = parts(m); return AB.map((_, i) => l.reduce((n, x) => n + x.v[i], 0)); };
/** Where the ability scores come from, line by line (2045). */
function parts(m: R.Making): { name: string; v: number[]; roll?: boolean }[] {
  const d = db.value!, a = d.ancestries.find(got(m, 'anc')), b = d.backgrounds.find(got(m, 'bg')), k = d.classes.find(got(m, 'cls')), at = (x: string | undefined): number[] => AB.map((y) => Number(y === x));
  const v = got(m, 'anc.human.versatile'), won = !m.matched && m.draft.dice.bg ? m.draft.a['bg.bonus']?.[0] : undefined;
  return [...(a ? [{ name: `${a.name}, base`, v: [...a.base] }] : []), ...(v ? [{ name: 'Versatile', v: at(v) }] : []), ...(b ? [{ name: b.name, v: AB.map((y) => (b.scores as Record<string, number> | undefined)?.[y] ?? 0) }] : []), ...(k ? [{ name: k.name, v: [...k.mods] }] : []), ...(won ? [{ name: 'Random Background Bonus', v: at(won), roll: true }] : [])];
}

/* -------------------------------------------------------------- the pages */

/** The last choice that took other choices with it, and the way back from it. */
const swap = signal<{ was: R.Making; now: R.Making; lost: string[] } | null>(null);
/** Does what a tap asks. `own`: the question that was answered. Whatever else goes with it is named, and can be put back. */
const act = (f: () => R.Making | null, own = ''): void => {
  try {
    const was = bench.peek(), m = f();
    if (m) { const lost = was?.id === m.id ? lostBy(was, m, own) : []; lay(m); swap.value = lost.length ? { was: was!, now: m, lost } : null; }
    word.value = null;
  } catch (e) { word.value = (e as Error).message; }
};
/** 'the Elven quality of the Shortbow': which quality an answer gave, and to what. */
function fineOf(m: R.Making, k: 'anc.item' | 'bg.artisan'): string {
  const o = R.questions(db.peek()!, m).find((x) => x.id === k)?.options.find((x) => x.id === got(m, k));
  return `the ${k === 'anc.item' && got(m, 'anc') === 'anc.elf' ? 'Elven' : 'Masterwork'} quality of the ${o?.name ?? 'item'}`;
}
/** What a roll of 6.5 brought besides, for as long as it stands: its name, its words, and the same in a few words. */
export function bonusOf(m: R.Making, k: 'anc' | 'bg' | 'cls' | 'pkg'): { what: string; text: string; short: string; ent?: string } | null {
  if (m.matched || !m.draft.dice[k]) return null;
  const b = R.bonuses(db.peek()!, m).find((x) => x.what.toLowerCase().replace(/ /g, '-') === BONUS[k]);
  if (!b) return k === 'cls' ? { what: 'Random Class Bonus', text: 'One more General Talent, by the dice.', short: 'one more General Talent' } : null;
  const plain = b.text.replace(/\*\*/g, '').replace(/\.$/, '');
  return { ...b, short: k !== 'anc' ? plain : got(m, 'anc.item') ? fineOf(m, 'anc.item') : got(m, 'anc.keep') ? nameOf(got(m, 'anc.keep')) : plain[0].toLowerCase() + plain.slice(1) };
}
/** The roll that the player has left, and what comes back with it. */
function leftOf(m: R.Making, k: 'anc' | 'bg' | 'cls' | 'pkg'): { id: string; b: ReturnType<typeof bonusOf> } | null {
  const d = db.peek()!, id = R.leftRoll(d, m, k);
  if (!id) return null;
  try { return { id, b: bonusOf(R.answer(d, m, k, [id]), k) }; } catch { return null; }
}
const Again = ({ m, k }: { m: R.Making; k: 'anc' | 'bg' | 'cls' | 'pkg' }) => { const x = leftOf(m, k); return x && <p class="quiet">The dice gave {nameOf(x.id)}.{x.b && <> With it comes the {x.b.what}: <Rich text={x.b.text} /></>}</p>; };
/** The choices that stand in one state of a Hero and no longer in the next, by name. */
function lostBy(was: R.Making, now: R.Making, own: string): string[] {
  const d = db.peek()!, q = new Map(R.questions(d, was).map((x) => [x.id, x])), out: string[] = [];
  for (const [k, v] of Object.entries(was.draft.a)) {
    if (k === own || k === 'cls.list') continue;
    const gone = v.filter((x) => !now.draft.a[k]?.includes(x));
    if (!gone.length) continue;
    // What hangs on a roll is told with the roll, below.
    if (k === 'cls.talent' || k.startsWith('anc.') && /^anc\.(bonus|keep|item)$/.test(k) && !now.draft.dice.anc) continue;
    // The thing itself stays: only its quality goes.
    if (k === 'anc.item' || k === 'bg.artisan') { out.push(fineOf(was, k)); continue; }
    if (/\.bonus$/.test(k)) continue; if (k === 'scrolls') out.push('the rolled scrolls'); else out.push(...gone.map((x) => q.get(k)?.options.find((o) => o.id === x)?.name ?? nameOf(x)).filter(Boolean));
  }
  for (const k of ['anc', 'bg', 'cls', 'pkg'] as const) if (was.draft.dice[k] && !now.draft.dice[k]) { const b = bonusOf(was, k); if (b) out.push(`the ${b.what} (${b.short})`); }
  const lvls = was.gains.flatMap((g, i) => (Object.entries(g ?? {}).some(([k, v]) => v.some((x) => !now.gains[i]?.[k]?.includes(x))) ? [`${i + 2}`] : []));
  if (own !== 'level' && lvls.length) out.push(`the choices of Level${lvls.length > 1 ? 's' : ''} ${list(lvls)}`);
  if (now.cart.length < was.cart.length) out.push('what was bought');
  return [...new Set(out)];
}
/** Takes one step back. What was rolled stays rolled. */
const putBack = (): void => { const x = swap.peek(); if (x) lay({ ...x.was, rolled: x.now.rolled, ...(x.now.fell ? { fell: x.now.fell } : {}) }); swap.value = null; word.value = null; };
/** The entry that was opened and is not chosen yet: the foot of the page offers to choose it. */
const looking = signal<{ k: string; id: string; no?: string } | null>(null);
const chooseIt = (k: 'anc' | 'bg' | 'cls', id: string): void => act(() => R.answer(db.peek()!, bench.peek()!, k, [id]), k);
/** Is there room for a list and a page side by side? */
export function useWide(px = 900): boolean {
  const q = useMemo(() => matchMedia(`(min-width: ${px}px)`), [px]), [on, set] = useState(q.matches);
  useEffect(() => { const f = (): void => set(q.matches); q.addEventListener('change', f); return () => q.removeEventListener('change', f); }, [q]);
  return on;
}
/** Starts with an empty record, or with one that is there already. */
export function openMaker(m: R.Making = R.start(newId(), Date.now()), at: StepId = 'mini'): void { anew(m.id, () => { lay(m); word.value = null; go('heroes', `make/${at}`); }); }

export function Maker({ at }: { at: string }) {
  const m = bench.value, main = useRef<HTMLDivElement>(null), wide = useWide(1100), [all, setAll] = useState(false);
  useEffect(() => { main.current?.closest('.scroll')?.scrollTo(0, 0); word.value = null; looking.value = null; setAll(false); }, [at]);
  if (!m) return <Page title="Make a Hero" arms={6}><p class="lede">There is no Hero on the workbench.</p><div class="row"><Btn kind="main" onClick={() => openMaker()}>Make a Hero</Btn></div></Page>;
  const l = steps(m), i = Math.max(0, l.findIndex((s) => s.id === at)), s = l[i], open = openOn(m, s), next = l[i + 1], pick = throwing();
  const mine = !!kept.value?.heroes.some((x) => x.id === m.id), first = l.find((x) => openOn(m, x));
  const forMe = (): void => act(() => {
    if (s.id === 'scores' && !s.asks.length) throw new Error('The scores follow from the choices before.');
    const d = db.value!;
    if (s.id === 'mini') { const o = got(m, 'anc') ? facesOf(got(m, 'anc')) : everyFace(); return { ...m, portrait: o[pick(o.length)] }; }
    if (s.id === 'record') return R.giveName(d, m, pick, kept.value?.heroes.map((x) => x.draft.name));
    if (s.id === 'gear') return R.shopFor(d, m, pick);
    if (s.id === 'levels') return R.chooseRest(d, m, pick);
    return R.chooseRest(d, m, pick, (q) => s.asks.includes(q.id) || (s.id === 'talents' && q.step === 5) || (s.id === 'pkg' && q.step === 6) || (s.id === 'scores' && q.id === 'cls.list'));
  });
  const rest = (): void => act(() => { const d = db.value!; let x = R.chooseRest(d, m, pick); if (!x.cart.length) x = R.shopFor(d, x, pick); if (!x.draft.name.trim()) x = R.giveName(d, x, pick, kept.value?.heroes.map((y) => y.draft.name)); queueMicrotask(() => go('heroes', 'make/record')); return x; });
  const keep = (): void => {
    const r = kept.peek() ?? R.emptyRoster(), bad = R.faults(db.peek()!, m)[0];
    if (first) { word.value = openOn(m, first); go('heroes', `make/${first.id}`); return; }
    if (bad) { word.value = bad.text; return; }
    if (!mine && r.heroes.length >= R.HEROES_MAX) { word.value = `The roster holds ${R.HEROES_MAX} Heroes. Delete one to make room.`; return; }
    save(R.putHero(r, { ...m, at: Date.now() })); lay(null); go('heroes', `h/${m.id}`);
  };
  const contents = <ol class="maker-steps">{l.map((x) => { const no = openOn(m, x), g = gives(m, x); return <li key={x.id}><button type="button" aria-current={x.id === s.id ? 'step' : undefined} onClick={() => { setAll(false); go('heroes', `make/${x.id}`); }}><i aria-hidden="true">{!no && <Lozenge />}</i><span><b>{x.name}</b><small>{no && !g ? 'Open' : g || '\u00a0'}</small></span><span class="sr">{no ? 'Not done' : 'Done'}</span></button></li>; })}</ol>;
  const look = looking.value?.k === s.id ? looking.value : null, lone = s.id === 'scores' && !s.asks.length ? 'The scores follow from the choices before.' : undefined;
  const stop = s.id === 'record' ? (first ? openOn(m, first) : null) : look ? look.no ?? null : open, back = swap.value?.now === m ? swap.value : null, why = word.value ?? stop ?? (lone && !open ? lone : null);
  return (
    <div class="muster maker">
      <Page title={mine ? `Edit ${m.draft.name}` : 'Make a Hero'} short={mine ? m.draft.name : undefined} arms={6} wide right={wide ? undefined : <Btn kind="plain" onClick={() => setAll(true)} aria-haspopup="dialog">Steps</Btn>} onBack={i > 0 ? undefined : () => go('heroes')}>
        <div class="maker-page" ref={main}>
          {wide && <aside aria-label="Steps">{contents}<So m={m} /></aside>}
          <div class={cx('maker-main', `at-${s.id}`)}>
            <header class="maker-head"><Num n={s.of} big /><div><h2>{s.name}</h2><p><Rich text={s.quote} /></p></div></header>
            <Brush />
            {s.id === 'mini' ? <Mini m={m} /> : s.id === 'anc' || s.id === 'bg' || s.id === 'cls' ? <Origin key={s.id} m={m} k={s.id} /> : s.id === 'scores' ? <Scores m={m} s={s} /> : s.id === 'powers' ? <Powers m={m} /> : s.id === 'talents' ? <Talents m={m} s={s} /> : s.id === 'pkg' ? <Package m={m} s={s} /> : s.id === 'levels' ? <Levels m={m} /> : s.id === 'gear' ? <Purchases m={m} /> : <Finish m={m} />}
          </div>
        </div>
      </Page>
      {(back || why) && <div class="foot-why">
        {back && <div class="put-back"><p role="status">Gone with that choice: {list(back.lost)}.</p><Btn small onClick={putBack}>Put it back</Btn></div>}
        {why && <p key={word.value ? 'said' : 'why'} class={word.value ? 'said' : 'why'} role={word.value ? 'alert' : undefined}>{why}</p>}
      </div>}
      <footer class="page-foot">
        <Btn no={lone} onClick={forMe}>{s.id === 'record' ? 'Name for me' : 'Choose for me'}</Btn>
        {s.id === 'record' ? <Btn kind="main" no={first ? openOn(m, first) ?? undefined : undefined} onClick={keep}>{mine ? 'Keep the changes' : 'Keep this Hero'}</Btn> : look ? <Btn kind="main" no={look.no} onClick={() => { if (look.no) word.value = look.no; else chooseIt(look.k as 'anc', look.id); }}>Choose {nameOf(look.id)}</Btn> : <Btn kind="main" no={open ?? undefined} onClick={() => { if (open) word.value = open; else go('heroes', `make/${next.id}`); }}>{next.name}</Btn>}
        {wide && s.id !== 'record' && first && <Btn kind="plain" onClick={rest}>Choose the rest for me</Btn>}
      </footer>
      {all && <Sheet title="Steps" onClose={() => setAll(false)} foot={<>{first && <Btn onClick={() => { setAll(false); rest(); }}>Choose the rest for me</Btn>}<Btn kind="main" onClick={() => setAll(false)}>Go on</Btn></>}>{contents}</Sheet>}
    </div>
  );
}
/** What it comes to so far, beside every page on a desktop. */
function So({ m }: { m: R.Making }) {
  const v = R.view(db.value!, m), s = v.sheet, l = now(m), { pen, by } = v.hero ? penOf(db.value!, v.hero) : { pen: 0, by: [] };
  if (!got(m, 'anc')) return null;
  return <section class="so" aria-label="So far"><dl class="rec-shields small">{AB.map((a, i) => <Attr key={a} name={a} value={plus((s?.ab[i] ?? l[i]) + (a === 'DEX' ? pen : 0))} />)}</dl>{pen !== 0 && <p class="quiet">DEX {plus(s!.ab[1])} by itself. DEX Pen {pen}: {by.map((x) => itemName(db.value!, x)).join(' and ')}.</p>}{s && <StatBar cells={[['HP', s.hp], ...(s.nrg ? [['NRG', s.nrg] as [string, number]] : []), ['Luck', s.luck], ['SPD', `${s.spd}"`]]} />}</section>;
}

/* 1: the miniature */
/** The book's name for whom a picture shows, and for the others what they look like. */
const faceName = (id: string): string => (entry(id) ? nameOf(id) : artMeta(artFor(id) ?? '')?.name ?? '');
function Mini({ m }: { m: R.Making }) {
  const anc = got(m, 'anc'), kin = KINS.find((x) => `anc.${x}` === anc), auto = R.faceIn(kept.value, { ...m, portrait: undefined }), on = m.portrait ?? '', set = (portrait?: string): void => { const { portrait: _, ...rest } = m; lay(portrait ? { ...rest, portrait } : rest); };
  const face = (id: string, name: string, of: string | undefined): ComponentChildren => <button key={id} type="button" role="radio" aria-checked={on === id} aria-label={name} onClick={() => set(id || undefined)}><Face of={of} name={name} /><small>{name}</small></button>;
  const others = KINS.filter((x) => x !== kin).map((x) => <div key={x}><Label>{nameOf(`anc.${x}`)}</Label><div class="faces" role="radiogroup" aria-label={nameOf(`anc.${x}`)}>{facesOf(x).map((id) => face(id, faceName(id), id))}</div></div>);
  return <>
    {on && artFor(on) && <Picture id={artFor(on)} cls="entry-art hero" alt="" eager />}
    <Check on={!!m.matched} onChange={(x) => act(() => R.setMatched(m, x))}>For matched play</Check>
    <p class="quiet"><Rich text={sentence('rule.6-5.random-starting-package-bonus', 'Matched competitive play')} /></p>
    <Label>Who stands for this Hero</Label>
    <div class="faces" role="radiogroup" aria-label="Who stands for this Hero">
      {face('', auto ? 'Chosen for you' : 'By ancestry and class', auto)}
      {kin && facesOf(kin).map((id) => face(id, faceName(id), id))}
    </div>
    {kin ? <details class="roll-it" open={!!on && !facesOf(kin).includes(on)}><summary>Somebody of another ancestry</summary>{others}</details> : others}
  </>;
}

/* 2: ancestry, background, and class */
const DICE = { anc: 'd10', bg: 'd20', cls: '', pkg: 'd6' } as const, BONUS = { anc: 'random-ancestry-bonus', bg: 'random-background-bonus', cls: 'random-class-bonus', pkg: 'random-starting-package-bonus' } as const;
function RollRow({ m, k, onRead }: { m: R.Making; k: 'anc' | 'bg' | 'cls' | 'pkg'; /** Shows the entry, where it lies further down. */ onRead?: () => void }) {
  const [die, set] = useState(12), no = R.rollNo(m, k), dice = m.draft.dice[k], b = k === 'cls' && !got(m, 'cls.talent') ? null : bonusOf(m, k);
  if (dice) return <div class="dice-said" role="status"><p>{dice.map((r, i) => <Die key={i} d={k === 'anc' ? 10 : k === 'bg' ? 20 : k === 'pkg' ? 6 : die} r={r} />)} <span>The dice give: <b>{nameOf(got(m, k))}</b>.</span></p>{b && <p><b>{b.what}.</b> <Rich text={b.text} />{b.ent && <> <button type="button" class="card-link" onClick={() => show(b.ent)}>Card</button></>}</p>}{!b && !m.matched && k === 'cls' && <p><b>Random Class Bonus.</b> One more General Talent, by the dice. Choose its list under Ability scores, and roll it under Talents.</p>}<p class="quiet">{m.matched ? 'Matched play ignores the bonus.' : `Choose something else, and the bonus is lost, until you come back to ${nameOf(got(m, k))}.`}</p>{onRead && <Btn small onClick={onRead}>Read about {nameOf(got(m, k))}</Btn>}</div>;
  const left = leftOf(m, k);
  if (left) return <div class="dice-said"><Again m={m} k={k} /><Btn small onClick={() => act(() => R.answer(db.peek()!, m, k, [left.id]), k)}>Back to {nameOf(left.id)}</Btn></div>;
  return (
    <details class="roll-it"><summary>Or let the dice decide</summary>
      <p class="quiet"><Rich text={m.matched ? 'Matched play may use the tables, but ignores every bonus for it.' : k === 'pkg' ? 'Rolled: the package may hold things that this Hero cannot equip, and the Hero gains **+4c**.' : textOf(entry(`rule.6-5.${BONUS[k]}`)?.e).split('\n\n')[0].replace(/:$/, '.')} /></p>
      {k === 'cls' && <><Choices label="Die" value={die} options={[4, 6, 8, 10, 12].map((x): [number, string] => [x, `d${x}`])} onChange={set} /><p class="quiet"><Rich text={sentence('rule.6-11', 'Use a smaller die')} /></p></>}
      {!no && got(m, k) && <p class="quiet">The roll takes the place of {nameOf(got(m, k))}.</p>}
      {no ? <p class="quiet">{no}</p> : <Btn onClick={() => act(() => R.rollFor(db.value!, m, k, throwing(), k === 'cls' ? die : undefined), k)}>Roll {k === 'cls' ? `d${die}` : DICE[k]}</Btn>}
    </details>
  );
}
/** What sets one background apart from the others: the bonus, what the Special Rule does, and what it brings. */
const bgNote = (e: Entry): string => { const things = [...(e.coins ? [`${e.coins}c`] : []), ...(e.items as { name: string; q: number }[]).map((x) => `${x.name}${x.q > 1 ? ` × ${x.q}` : ''}`)]; return `${String(e.bonus).replace(/\.$/, '')}. ${R.ruleInShort(String(e.rule))}${things.length ? ` Brings ${list(things)}.` : ''}`.replace(/\*/g, ''); };
const CLASS_NOTE = (e: Entry): string => `${e.role}. ${e.fields?.Archetype ?? e.archetype}, complexity ${String(e.complexity).replace('/', ' of ')}.`;
function Origin({ m, k }: { m: R.Making; k: 'anc' | 'bg' | 'cls' }) {
  const d = db.value!, q = R.questions(d, m).find((x) => x.id === k)!, on = q.picked[0], /* Large text needs more than 900 pixels for two columns. */ wide = useWide(9 * settings.value.text), [seen, see] = useState<string | undefined>(on), tapped = useRef(false), box = useRef<HTMLDivElement>(null), good = useMemo(() => (k === 'cls' ? R.advise(d, m, q).slice(0, 3) : []), [k]), ref = useRef<HTMLUListElement>(null);
  const cur = seen ?? on ?? (wide ? good[0] ?? q.options[0].id : undefined);
  const dice = m.draft.dice[k]?.join(), curNo = q.options.find((o) => o.id === cur)?.no, gone = useMemo(() => { if (!cur || cur === on || curNo) return []; try { return lostBy(m, R.answer(d, m, k, [cur]), k); } catch { return []; } }, [cur, m]);
  useEffect(() => { if (on) see(on); }, [on]);
  useEffect(() => { looking.value = (!wide || seen) && cur && cur !== on ? { k, id: cur, ...(curNo ? { no: curNo } : {}) } : null; }, [cur, seen, on, wide, curNo]);
  // On a phone the page follows: to what the dice brought, or to the entry that was opened.
  const toEntry = (): void => { ref.current?.querySelector('.seen')?.scrollIntoView({ block: 'start' }); };
  useEffect(() => { if (wide || !cur) return; const id = requestAnimationFrame(() => { if (dice && cur === on && !tapped.current) box.current?.querySelector('.dice-said')?.scrollIntoView({ block: 'center' }); else toEntry(); tapped.current = false; }); return () => cancelAnimationFrame(id); }, [cur, dice]);
  const look = (o: Option): void => { tapped.current = true; word.value = null; see(o.id === cur && !wide ? '' : o.id); };
  const note = (e: Entry): string => (k === 'anc' ? `${e.rare ? 'Rare. ' : ''}HP ${e.hp}, Speed ${e.spd}", ${AB.map((a, i) => (e.base[i] ? `${a} ${plus(e.base[i])}` : '')).filter(Boolean).join(', ') || 'no modifiers'}` : k === 'bg' ? bgNote(e) : CLASS_NOTE(e));
  return <div ref={box}>
    <RollRow m={m} k={k} onRead={wide ? undefined : () => { if (cur === on) toEntry(); else { tapped.current = true; see(on); } }} />
    <div class={cx('origin', !wide && 'is-one')}>
      <ul class="origins" ref={ref} aria-label={q.title}>{q.options.map((o) => { const e = entry(o.id)!.e; return (
        <li key={o.id} class={cx(on === o.id && 'on', cur === o.id && 'seen', o.no && 'no')}>
          <button type="button" aria-expanded={cur === o.id} onClick={() => look(o)}>
            <Face of={o.id} name={o.name} /><span><b>{o.name}</b>{good.includes(o.id) && <>{' '}<Tag line>Suits the scores</Tag></>}<small>{o.no ?? note(e)}</small></span><i>{on === o.id && <><Lozenge /><span class="sr">Chosen</span></>}</i>
          </button>
          {!wide && cur === o.id && <OriginPage id={o.id} m={m} k={k} no={o.no} gone={gone} />}
        </li>); })}</ul>
      {wide && cur && <div class="origin-page" role="region" aria-label={nameOf(cur)}><OriginPage id={cur} m={m} k={k} no={curNo} gone={gone} take={cur === on ? undefined : () => { if (curNo) word.value = curNo; else chooseIt(k, cur); }} /></div>}
    </div>
  </div>;
}
const Things = ({ l }: { l: { e: string; q: number; name: string }[] }) => <>{l.map((x, i) => <span key={i}>{i > 0 && ', '}<button type="button" class="inline-item" onClick={() => show(x.e)}>{x.name}{x.q > 1 ? ` × ${x.q}` : ''}</button></span>)}</>;
/** The entry of an ancestry, a background, or a class with everything that the book prints under it. */
export function OriginPage({ id, m, k, no, gone = [], take }: { id: string; m?: R.Making; k: 'anc' | 'bg' | 'cls'; no?: string; /** What the Hero gives up for it. */ gone?: string[]; take?: () => void }) {
  const d = db.value!, e = entry(id)!.e, pic = artFor(id), then = m && k === 'cls' && got(m, 'anc') && got(m, 'bg') ? (() => { const x = got(m, 'cls') === id ? m : { ...m, draft: { ...m.draft, a: { ...m.draft.a, cls: [id] } } }; return now(x); })() : null;
  return (
    <article class={cx('entry origin-entry', `of-${k}`)}>
      <Picture id={pic} cls="origin-art" alt="" eager />
      <div class="origin-text">
        <header>{e.rare && <Tag>Rare ancestry</Tag>}{k === 'cls' && <Tag>{e.archetype}</Tag>}<h2>{e.name}</h2><Brush /></header>
        {no && <p class="said">{no}</p>}
        {m && R.leftRoll(d, m, k) === id && <Again m={m} k={k} />}
        {gone.length > 0 && <p class="said">To choose it, this Hero gives up {list(gone)}.</p>}
        {take && <Btn kind="main" no={no} onClick={take}>Choose {e.name}</Btn>}
        <p class="flavour">{flavourOf(e)}</p>
        {k === 'anc' && <>
          <StatBar cells={[['HP', e.hp], ['SPD', `${e.spd}"`], ['Sz', 'SMLH'[e.sz]], ['Luck', e.luck]]} />
          <dl class="rec-shields small">{AB.map((a, i) => <Attr key={a} name={a} value={plus(e.base[i])} />)}</dl>
          {e.senses && <p><b>Senses:</b> <Rich text={e.senses} /></p>}
          {(e.traits as string[]).map((t) => <p key={t}><strong>{nameOf(t)}.</strong> <Rich text={said(entry(t)?.e).text || d.ancestryTraits.get(t).effect || ''} />{(d.ancestryTraits.get(t).options ?? []).map((o) => <span class="sub-option" key={o.id}><b>{o.name}.</b> <Rich text={(o as { effect?: string }).effect ?? ''} /></span>)}</p>)}
        </>}
        {k === 'bg' && <><p><b>Bonus:</b> <Rich text={e.bonus} /></p><p><b>Starting Coins and Items:</b> {e.coins ? <><Coins n={e.coins} />, </> : null}<Things l={e.items} /></p><p><b>Special Rule:</b> <Rich text={e.rule} /></p></>}
        {k === 'cls' && <>
          <dl class="rec-shields small">{AB.map((a, i) => <Attr key={a} name={a} value={plus(then ? then[i] : e.mods[i])} />)}</dl>
          <p class="quiet">{then ? `The ability scores of this Hero as ${/^[AEIOU]/.test(e.name) ? 'an' : 'a'} ${e.name}.` : 'The Class Modifiers.'}</p>
          <dl class="fields">{Object.entries(e.fields as Record<string, string>).filter(([h]) => h !== 'Archetype' && (h !== 'Class Modifiers' || then)).map(([h, x]) => <div key={h}><dt>{h}</dt><dd><Rich text={x} /></dd></div>)}</dl>
          <p><b>Starting Packages:</b> {list((e.packages as string[]).map((x) => { const p = entry(x)!.e; return `${p.name} (${p.label})`; }))}.</p>
          <p><b>Novice Talents:</b> {(e.talents as string[]).filter((t) => d.talents.get(t).tier === 'novice').map((t, i) => <span key={t}>{i > 0 && ', '}<button type="button" class="inline-item" onClick={() => show(t)}>{nameOf(t)}</button></span>)}</p>
        </>}
      </div>
    </article>
  );
}

/* one question with written options */
/** What an option costs, and what it does, in the words of its entry. */
function tells(id: string, q: Ask, who?: Who): { cost: string; body: ComponentChildren; ent?: string } {
  const d = db.value!, x = entry(id), e = x?.e.id === id ? x.e : undefined, sub = d.ancestryTraits.find(q.id)?.options?.find((o) => o.id === id) as { effect?: string } | undefined;
  if (sub) return { cost: '', body: <Rich text={filled(sub.effect ?? '', who)} /> };
  const pow = x?.kind === 'power' && e ? e : q.id === 'anc.deep-elf.deep-elf-magic' ? entry(`pow.arcane.${id}`)?.e : undefined;
  if (pow) { const b = parseText(textOf(pow), 'x').find((y) => y.t === 'ul'); return { cost: `${pow.ap ?? 0} AP · ${pow.nrg ?? 0} NRG`, body: <PowerFields items={(b && b.t === 'ul' ? b.i : []).filter((y): y is string => typeof y === 'string').map((y) => filled(y, who, pow.tier))} />, ent: pow.id }; }
  if (e && x!.kind === 'talent') { const s = said(e); return { cost: s.cost, body: <Rich text={filled(s.text, who)} />, ent: id }; }
  const thing = /^(?:\d+:)?((?:wpn|arm|shd|itm|scr|pot|gear)\..+)$/.exec(id)?.[1];
  if (thing) { const y = entry(thing)?.e; return { cost: '', body: y?.effect ? <Rich text={y.effect} /> : null, ent: thing }; }
  return { cost: '', body: null };
}
function Line({ o, q, on, onPick, note, multi, who, scale }: { who?: Who; scale?: ReturnType<typeof useScale>; o: Option; q: Ask; on: boolean; onPick: () => void; note?: ComponentChildren; multi: boolean }) {
  const t = tells(o.id, q, who);
  return (
    <li class={cx('opt-line', on && 'on', o.no && 'no')}>
      <div class="line-head"><button type="button" role={multi ? 'checkbox' : 'radio'} aria-checked={on} onClick={onPick}><i aria-hidden="true">{on && <Lozenge />}</i><b>{o.name}</b>{t.cost && <span class="cost">{t.cost}</span>}</button>{t.ent && <button type="button" class="card-link" aria-label={`Card of ${o.name}`} onClick={() => show(t.ent)}>Card</button>}{scale && <Weigh v={scale} id={o.id} name={o.name} />}</div>
      {(o.no || t.body || note) && <div class="line-body">{o.no && <p class="why">{o.no}</p>}{note}{t.body}</div>}
    </li>
  );
}
/** A question of the book with its options: first what suits this Hero, then everything else, and last what this Hero may not choose, with the reason. */
export function Question({ q, good = [], onPick, note, fold, head, plain, who }: { q: Ask; /** Puts the numbers of this Hero into the words. */ who?: Who; good?: string[]; onPick: (ids: string[]) => void; note?: (id: string) => ComponentChildren; /** An answered question shows only its answer. */ fold?: boolean; head?: ComponentChildren; plain?: boolean }) {
  const [find, setFind] = useState(''), scale = useScale(), [open, set] = useState(false), done = answered(q), multi = q.need > 1, ok = q.options.filter((o) => !o.no), not = q.options.filter((o) => o.no && !q.picked.includes(o.id)), few = ok.length <= 8, top = few ? ok : ok.filter((o) => good.slice(0, Math.max(3, q.need)).includes(o.id) || q.picked.includes(o.id)), rest = few ? [] : ok.filter((o) => !top.includes(o));
  if (fold && done && !open && q.picked.length) return <div class="answered"><span><small>{q.title.replace(/:.*/, '')}</small><b>{list(q.picked.map((x) => q.options.find((o) => o.id === x)?.name ?? x))}</b></span><Btn kind="plain" small onClick={() => set(true)} aria-label={`Change: ${q.title}`}>Change</Btn></div>;
  const tap = (o: Option): void => {
    if (o.no) { word.value = o.no; return; }
    const has = q.picked.includes(o.id);
    if (!multi) { if (has && q.min === 0) onPick([]); else if (!has) { onPick([o.id]); set(false); } return; }
    if (!has && q.picked.length >= q.need) { word.value = `${q.need} are chosen. Take one out to make room for ${o.name}.`; return; }
    onPick(has ? q.picked.filter((x) => x !== o.id) : [...q.picked, o.id]);
    if (!has && q.picked.length + 1 === q.need) set(false);
  };
  const line = (o: Option): ComponentChildren => <Line key={o.id} o={o} q={q} on={q.picked.includes(o.id)} onPick={() => tap(o)} note={note?.(o.id)} multi={multi} who={who} scale={few ? undefined : scale} />;
  const hits = find.trim() ? ok.filter((o) => finds(find, o.name, textOf(entry(tells(o.id, q).ent ?? o.id)?.e))) : null;
  const side = (id: string): Side | null => { const o = q.options.find((x) => x.id === id); if (!o) return null; const t = tells(id, q, who), p = d0(id), g = groupOf(o); return { id, name: o.name, ...(t.ent ? { ent: t.ent } : {}), cells: [['Cost', t.cost], ['Kind', g], ['Range', p?.range ?? ''], ['What it does', t.body]], take: { label: q.picked.includes(id) ? 'Take out' : 'Choose', ...(o.no ? { no: o.no } : {}), go: () => tap(o) } }; };
  return (
    <section class="asking" aria-label={q.title}>
      {!plain && <Label>{q.title}</Label>}
      {head}
      {q.wait ? <p class="quiet">{q.wait}</p> : <>
        {multi && <p class="ask" role="status">{q.picked.length} of {q.need} chosen.</p>}
        {!few && good.length > 0 && <p class="suits">Suits this Hero</p>}
        {/* One choice is one group, however many lists it is printed in. */}
        <div role={multi ? 'group' : 'radiogroup'} aria-label={q.title}>
        <ul class={cx('lines-of', few && ok.every((o) => !tells(o.id, q).body && !note) && 'short')} role="none">{top.map(line)}</ul>
        {rest.length > 8 && <div class="narrow"><Find value={find} onInput={setFind} label="Find by name or by words" /></div>}
        {hits && (hits.length ? <ul class="lines-of" role="none">{hits.map(line)}</ul> : <p class="quiet">None of them has these words.</p>)}
        {!hits && rest.length > 0 && <details class="more-of" open={!top.length}><summary>{top.length ? `The other ${rest.length}` : `All ${rest.length}`}</summary>{groups(rest).map(([g, l]) => <div key={g}>{g && <Label as="div">{g}</Label>}<ul class="lines-of" role="none">{l.map(line)}</ul></div>)}</details>}
        {not.length > 0 && <details class="more-of"><summary>Not for this Hero ({not.length})</summary><ul class="lines-of" role="none">{not.map(line)}</ul></details>}
        </div>
        <Versus v={scale} of={side} />
      </>}
    </section>
  );
}
/** Long lists fall into the parts that the book gives them. */
const d0 = (id: string): Entry | undefined => { const x = entry(id); return x?.kind === 'power' ? x.e : undefined; };
const groupOf = (o: Option): string => { const d = db.value!, t = d.talents.find(o.id), p = d.powers.find(o.id); return t?.list ? `${t.list} General Talents` : p ? `Tier ${p.tier}` : ''; };
function groups(l: Option[]): [string, Option[]][] {
  const m = new Map<string, Option[]>();
  for (const o of l) m.set(groupOf(o), [...(m.get(groupOf(o)) ?? []), o]);
  return m.size > 1 ? [...m] : [['', l]];
}
/** Whose numbers stand in the words of a Power or a Talent: the Hero as far as they are made. */
function whoIs(m: R.Making): Who | undefined { const d = db.value!, h = R.view(d, m).hero; return h ? whoOf(d, h) : got(m, 'anc') && got(m, 'bg') && got(m, 'cls') ? { ab: now(m) } : undefined; }
const COUNTED = 'The ability scores of this Hero are counted in the numbers already.';
const Asked = ({ m, s, note }: { m: R.Making; s: Step; note?: (id: string) => ComponentChildren }) => { const d = db.value!; return <>{R.questions(d, m).filter((q) => s.asks.includes(q.id) && q.id !== 'pkg').map((q) => <Question key={q.id} q={q} who={whoIs(m)} good={R.advise(d, m, q)} note={note} head={q.id === 'cls.list' ? <p class="quiet">The class was rolled, so this Hero gains one more General Talent. It is rolled on the page Talents, from the list that you choose here.</p> : undefined} onPick={(ids) => act(() => R.answer(d, m, q.id, ids), q.id)} />)}</>; };

/* 3: the ability scores */
function Scores({ m, s }: { m: R.Making; s: Step }) {
  const l = parts(m), t = now(m), v = R.view(db.value!, m).sheet;
  return <>
    <dl class="rec-shields">{AB.map((a, i) => <Attr key={a} name={a} value={plus(t[i])} />)}</dl>
    <div class="ledger score-sum"><table><thead><tr><th scope="col" class="key">From</th>{AB.map((a) => <th key={a} scope="col" class="val">{a}</th>)}</tr></thead><tbody>{l.map((x) => <tr key={x.name}><td class="key">{x.name}</td>{x.v.map((n, i) => <td key={i} class={cx('val', !n && 'none')}>{n ? plus(n) : '-'}</td>)}</tr>)}<tr class="sum-row"><td class="key">Final score</td>{t.map((n, i) => <td key={i} class="val">{plus(n)}</td>)}</tr></tbody></table></div>
    <p class="quiet">The book sets the scores by this sum alone. Nothing is bought with points, and only a background that was rolled adds a die of its own.</p>
    <Asked m={m} s={s} />
    {v && <p class="quiet">{v.init >= 0 ? `Initiative Bonus +${v.init}` : `Initiative Bonus ${v.init}`}, if this Hero leads the party against rivals. Against the wilds, nobody adds it.</p>}
  </>;
}

/* 4: Powers */
function Powers({ m }: { m: R.Making }) {
  const d = db.value!, q = R.questions(d, m).find((x) => x.id === 'powers'), k = d.classes.find(got(m, 'cls')), own = k?.powers ? d.powers.all.filter((p) => p.tier === 0 && p.trad === k.powers!.trad && (p.cls?.includes(k.id) || !p.cls?.length)) : [];
  if (!q) return <p>This class learns no Powers.</p>;
  const who = whoIs(m), pic = k?.powers && artFor(`pow.${k.powers.trad}.tier-1`);
  return <>
    {pic && <Picture id={pic} cls="step-art" alt="" />}
    {own.length > 0 && <p><b>Known already, Tier 0:</b> {own.map((p, i) => <span key={p.id}>{i > 0 && ', '}<button type="button" class="inline-item" onClick={() => show(p.id)}>{p.name}</button></span>)}.</p>}
    {who && <p class="quiet">{COUNTED}</p>}
    <Question q={q} who={who} good={R.advise(d, m, q)} onPick={(ids) => act(() => R.answer(d, m, 'powers', ids), 'powers')} />
  </>;
}

/* 5: Talents */
function Talents({ m, s }: { m: R.Making; s: Step }) {
  const d = db.value!, due = R.due(m).includes('cls.talent'), won = got(m, 'cls.talent'), cls = d.classes.find(got(m, 'cls'));
  if (!cls) return <p class="said">Choose a class first.</p>;
  return <>
    {due && <div class="dice-said"><p><b>Random Class Bonus.</b> Roll d10 on the {got(m, 'cls.list')} list for one more General Talent.</p><Btn onClick={() => act(() => R.rollFor(d, m, 'cls.talent', throwing()))}>Roll d10</Btn></div>}
    {won && !m.matched && <div class="dice-said" role="status"><p>{(m.draft.dice['cls.talent'] ?? []).map((r, i, l) => <Die key={i} d={10} r={r} kept={i === l.length - 1} />)} <b>{nameOf(won)}</b> comes with the rolled class. <button type="button" class="card-link" onClick={() => show(won)}>Card</button></p></div>}
    <Asked m={m} s={s} />
  </>;
}

/* 6: the starting package */
function Package({ m, s }: { m: R.Making; s: Step }) {
  const d = db.value!, q = R.questions(d, m).find((x) => x.id === 'pkg'), due = R.due(m).includes('scrolls'), v = R.view(d, m);
  if (!q) return null;
  const note = (id: string): ComponentChildren => {
    const p = entry(id)!.e, a = p.items as { e: string; q: number; name: string }[], arm = a.map((x) => gear(d).armour({ e: x.e, q: 1 })).find(Boolean), back = R.leftRoll(d, m, 'pkg') === id && leftOf(m, 'pkg');
    return <p>{back && back.b && <small class="what">The dice gave this package, and +{d.heroTables.randomPackage.coins}c with it.</small>}{p.label}: <Things l={a} />{p.coins ? <>, <Coins n={p.coins} /></> : ''}.{arm && <small class="what">Armour Die d{arm.ad}{arm.dexPen ? `, DEX Pen ${arm.dexPen}` : ''}{arm.maxSpeed ? `, Max Speed ${arm.maxSpeed}"` : ''}.</small>}</p>;
  };
  return <>
    <RollRow m={m} k="pkg" />
    <Question q={q} good={R.advise(d, m, q)} note={note} onPick={(ids) => act(() => R.answer(d, m, 'pkg', ids), 'pkg')} />
    <Asked m={m} s={s} />
    {due && <div class="dice-said"><p>Three scrolls come with the Apprentice, by the dice.</p><Btn onClick={() => act(() => R.rollFor(d, m, 'scrolls', throwing()))}>Roll the scrolls</Btn></div>}
    {(m.draft.a.scrolls ?? []).length > 0 && <p><b>Scrolls:</b> <Things l={m.draft.a.scrolls.map((e) => ({ e, q: 1, name: nameOf(e) }))} />.</p>}
    {v.hero && <Hold h={v.hero} m={m} set={(wear) => lay({ ...m, wear })} />}
    {v.hero && <Stored h={v.hero} l={v.storage} />}
  </>;
}
/** What waits in Storage, and why. */
const Stored = ({ h, l }: { h: HeroRecord; l: readonly ItemInst[] }) => (l.length ? <p class="quiet">In Storage: {l.map((x) => equipNo(db.value!, h, x) ?? `${itemName(db.value!, x)}.`).join(' ')}</p> : null);
const tenth = (n: number): string => one(Math.round(n * 10) / 10);
const gripNote = (g: R.Grip, dmg: number): string => `${dmg ? `Average damage ${tenth(dmg)}` : 'No weapon'}${g.gist.shield ? `, Block +${one(g.gist.shield)} AV` : ''}${g.stops ? '. Its metal stops the casting' : ''}.`;
/** What is in the hands and on the body, and what else could be. */
export function Hold({ h, m, set, wear = m.wear }: { h: HeroRecord; m: R.Making; set: (w: R.Wear) => void; wear?: R.Wear }) {
  const d = db.value!, want = R.bent(d, m)?.want ?? {}, l = useMemo(() => R.grips(d, h, want), [h]), [ask, setAsk] = useState<'hands' | 'chest' | null>(null), on = l.find((g) => g.on), g = gear(d), arms = h.items.filter((x) => g.armour(x)), worn = h.items.find((x) => x.slot === 'chest'), key = (x: ItemInst): string => `${x.e}|${(x.qual ?? []).join()}|${x.plus ?? 0}`, gist = R.gist(d, h), of = useMemo(() => arsenal(d, h), [h]), note = (x: R.Grip): string => { const k = x.hands.both ?? x.hands.main ?? x.hands.off, it = h.items.find((y) => key(y) === k); return gripNote(x, it ? mean(of(it, !!x.hands.both)) : 0); };
  return <>
    <Label>In use</Label>
    <dl class="items holds">
      <div class="item"><dt>In hand</dt><dd>{on?.name ?? 'Nothing'}<small>{on ? note(on) : 'This Hero fights with bare hands.'}</small></dd>{l.length > 1 && <Btn kind="plain" small onClick={() => setAsk('hands')} aria-label="Change what is in hand">Change</Btn>}</div>
      <div class="item"><dt>Armour</dt><dd>{worn ? itemName(d, worn) : 'None'}<small>{worn ? `${one(gist.av)} AV on average, Speed ${gist.spd}"${gist.dex ? `, DEX Pen ${gist.dex}` : ''}.` : `Speed ${gist.spd}".`}</small></dd>{arms.length > 0 && <Btn kind="plain" small onClick={() => setAsk('chest')} aria-label="Change the armour">Change</Btn>}</div>
    </dl>
    {on && note(on).startsWith('Average') && <p class="quiet">{AVERAGE}</p>}
    {ask === 'hands' && <Sheet title="In hand" onClose={() => setAsk(null)}><div class="options picks" role="radiogroup" aria-label="In hand">{l.map((x, i) => <button key={i} type="button" role="radio" aria-checked={x.on} class={cx('option', x.on && 'on')} onClick={() => { set({ ...wear, hands: x.hands }); setAsk(null); }}><b>{x.name}</b><i aria-hidden="true">{x.on && <Lozenge />}</i><small>{note(x)}</small></button>)}</div></Sheet>}
    {ask === 'chest' && <Sheet title="Armour" onClose={() => setAsk(null)}><div class="options picks" role="radiogroup" aria-label="Armour">{[...arms.map((x) => ({ id: key(x) as string | null, name: itemName(d, x), no: equipNo(d, h, x), x })), { id: null, name: 'None', no: null, x: null }].map((o) => { const a = o.x && g.armour(o.x), is = o.x ? o.x === worn : !worn; return <button key={o.name} type="button" role="radio" aria-checked={is} aria-disabled={o.no ? 'true' : undefined} class={cx('option', is && 'on', o.no && 'no')} onClick={() => { if (!o.no) { set({ ...wear, chest: o.id }); setAsk(null); } }}><b>{o.name}</b><i aria-hidden="true">{is && <Lozenge />}</i><small>{o.no ?? (a ? `Armour Die d${a.ad}${a.av ? ` + ${a.av}` : ''}${a.dexPen ? `, DEX Pen ${a.dexPen}` : ''}${a.maxSpeed ? `, Max Speed ${a.maxSpeed}"` : ''}.` : 'Nothing slows this Hero, and nothing stops a blade.')}</small></button>; })}</div></Sheet>}
  </>;
}

/* 6.16: Levels */
export function LevelPick({ value, onChange, label = 'Level' }: { value: number; onChange: (n: number) => void; label?: string }) {
  return <div class="levels" role="radiogroup" aria-label={label}>{Array.from({ length: MAX_LEVEL }, (_, i) => <button key={i} type="button" role="radio" aria-checked={value === i + 1} aria-label={`Level ${i + 1}`} onClick={() => onChange(i + 1)}><Num n={i + 1} /></button>)}</div>;
}
function Levels({ m }: { m: R.Making }) {
  const d = db.value!, base = R.view(d, { ...m, lvl: 1 });
  if (!base.hero) return <p class="said">Finish the Hero of Level 1 first. {base.open.find((x) => !/name/.test(x))}</p>;
  const rows: ComponentChildren[] = [];
  for (let n = 2; n <= m.lvl; n++) {
    const x = R.levelAsks(d, m, n);
    if (!x) { rows.push(<p class="quiet" key={n}>Level {n} follows when the one before it is done.</p>); break; }
    rows.push(<section key={n} class="level-of"><header><Num n={n} /><p><b>+{x.gives.hp} Max HP</b>{x.gives.abilities.map((a) => <span key={a}>, <button type="button" class="inline-item" onClick={() => show(a)}>{nameOf(a)}</button></span>)}</p></header>
      {x.asks.map((q) => (q.min === 0 && !q.picked.length ? <details key={q.id} class="more-of"><summary>{q.title}</summary><Question q={q} plain who={whoOf(d, x.before)} onPick={(ids) => act(() => R.answerLevel(d, m, n, q.id, ids), 'level')} /></details> : <Question key={q.id} q={q} fold who={whoOf(d, x.before)} good={R.advise(d, m, q, n)} onPick={(ids) => act(() => R.answerLevel(d, m, n, q.id, ids), 'level')} />))}
    </section>);
  }
  return <>
    <LevelPick value={m.lvl} onChange={(n) => lay(R.setLevel(m, n))} />
    <p class="quiet">{m.lvl === 1 ? 'Every new Hero begins at Level 1. A one-off battle may agree on a higher one, and the Levels cost nothing there. A campaign begins at Level 1.' : 'Levels are free for a one-off battle. In a campaign, this Hero begins at Level 1.'}</p>
    {rows}
  </>;
}

/* 6.17: buying */
export const KINDS: [string, RegExp][] = [['Weapons', /^wpn\./], ['Armour', /^arm\./], ['Shields', /^shd\./], ['Potions', /^pot\./], ['Poisons', /^psn\./], ['Scrolls', /^scr\./], ['Adventuring gear', /^gear\./]];
/** The market for one Hero: three sensible purchases, then everything by kind. */
export function Shop({ h, m, coins, cart, onBuy, onReturn }: { h: HeroRecord; m: R.Making; coins: number; cart: R.Thing[]; onBuy: (t: R.Thing) => void; onReturn: (key: string) => void }) {
  const d = db.value!, want = R.bent(d, m)?.want ?? {}, l = useMemo(() => R.offers(d, h, want, coins), [h, coins]), good = R.sensible(l, h), of = useMemo(() => arsenal(d, h, l.filter((o) => !o.unfit && o.good.it.e.startsWith('wpn.')).map((o) => o.good.it)), [l]), held = h.items.find((x) => x.slot === 'both' || x.slot === 'main'), now = held ? mean(of(held, held.slot === 'both')) : 0, [dear, set] = useState(false), [kind, open] = useState<string | null>(null), [find, setFind] = useState(''), [better, setBetter] = useState(false), scale = useScale();
  const seen = l.filter((o) => (dear || (!o.no && !o.unfit)) && (!better || (o.worn && o.v > 0.5))), hand = (o: R.Offer): boolean => /^(wpn|arm|shd)\./.test(o.good.it.e);
  const row = (o: R.Offer): ComponentChildren => { const e = entry(o.good.it.e)?.e, why = tellsOf(d, h, want, o, of, now); return (
    <li key={o.key} class={cx('good', (o.no || o.unfit) && 'no')}>
      <button type="button" class="good-name" onClick={() => show(o.good.it.e)}><b>{o.good.name}{o.good.it.q > 1 ? ` × ${o.good.it.q}` : ''}</b>{why && <small>{why}</small>}</button>
      <Weigh v={scale} id={o.key} name={o.good.name} />{!hand(o) && e?.effect && <p><Rich text={e.effect} /></p>}<Quality it={o.good.it} />
      <Btn small no={o.no ?? undefined} onClick={() => { if (o.no) word.value = o.no; else onBuy(R.thing(o.good.it)); }} aria-label={`Buy ${o.good.name} for ${o.good.price} coins`}>{o.good.price ? <>Buy <Coins n={o.good.price} /></> : 'Take'}</Btn>
    </li>); };
  const hits = find.trim() ? seen.filter((o) => finds(find, o.good.name, entry(o.good.it.e)?.e.effect, textOf(entry(o.good.it.e)?.e))) : null, side = (id: string): Side | null => { const o = l.find((x) => x.key === id); return o ? sideOf(d, h, want, o, of, id, { label: o.good.price ? <>Buy <Coins n={o.good.price} /></> : 'Take', ...(o.no ? { no: o.no } : {}), go: () => onBuy(R.thing(o.good.it)) }) : null; };
  const count = new Map<string, { it: R.Thing; n: number }>();
  for (const it of cart) { const k = `${it.e}|${(it.qual ?? []).join()}|${it.plus ?? 0}`; count.set(k, { it, n: (count.get(k)?.n ?? 0) + 1 }); }
  return <>
    <p class="purse"><Coins n={coins} /> <span>{coins ? 'to spend.' : 'left.'} What is not spent is discarded when a one-off battle begins.</span></p>
    {count.size > 0 && <><Label>Bought</Label><ul class="goods">{[...count].map(([k, x]) => <li key={k} class="good"><button type="button" class="good-name" onClick={() => show(x.it.e)}><b>{itemName(d, x.it)}{x.n > 1 ? ` × ${x.n}` : ''}</b></button><Btn small kind="plain" onClick={() => onReturn(k)} aria-label={`Give back ${itemName(d, x.it)}`}>Give back</Btn></li>)}</ul></>}
    {good.length > 0 && <><Label>Sensible purchases</Label><ul class="goods">{good.map(row)}</ul></>}
    <Label>The market</Label>
    <div class="narrow"><Find value={find} onInput={setFind} /><Check on={better} onChange={setBetter}>Only what is better than what this Hero has</Check><Check on={dear} onChange={set}>Show what is too dear or cannot be equipped</Check></div>
    {hits ? hits.length ? <ul class="goods">{hits.slice(0, 40).map(row)}</ul> : <p class="quiet">Nothing here has these words.</p> : KINDS.map(([n, re]) => { const of = seen.filter((o) => re.test(o.good.it.e)); return of.length ? <details key={n} class="more-of" open={kind === n} onToggle={(e) => { const is = (e.currentTarget as HTMLDetailsElement).open; if (is) open(n); else if (kind === n) open(null); }}><summary>{n} ({of.length})</summary>{kind === n && <ul class="goods">{[...of].sort((a, b) => b.v - a.v || a.good.price - b.good.price).map(row)}</ul>}</details> : null; })}
    {!hits && !seen.length && <p class="quiet">Nothing for sale is better than what this Hero has.</p>}
    <Versus v={scale} of={side} now={sideNow(d, h, of, l.find((o) => o.key === scale.l[0])?.good.it.e.slice(0, 3) ?? '')} />
  </>;
}
function Purchases({ m }: { m: R.Making }) {
  const d = db.value!, v = R.view(d, m);
  if (!v.hero) return <p class="said">Finish the Hero of Level 1 first. {v.open.find((x) => !/name/.test(x))}</p>;
  return <>
    <Hold h={v.hero} m={m} set={(wear) => lay({ ...m, wear })} />
    <Stored h={v.hero} l={v.storage} />
    {v.dropped.length > 0 && <p class="said">The coins no longer reach for {list(v.dropped)}.</p>}
    <Shop h={v.hero} m={m} coins={v.coins} cart={m.cart} onBuy={(t) => act(() => R.buyThing(d, m, t))} onReturn={(k) => { lay(R.giveBack(m, k)); word.value = null; }} />
  </>;
}

/* 7 to 10: the record */
function Finish({ m }: { m: R.Making }) {
  const d = db.value!, v = R.view(d, m), odd = v.hero ? misfits(d, v.hero) : [], open = steps(m).map((s) => ({ s, no: openOn(m, s) })).filter((x) => x.no && x.s.id !== 'record' && x.s.id !== 'gear' && !(x.s.id === 'scores' && x.no.startsWith('Choose the ancestry')));
  return <>
    <label class="input"><span>Name</span><input value={m.draft.name} maxLength={40} autocomplete="off" spellcheck={false} onInput={(e) => lay(R.setName(m, e.currentTarget.value))} /></label>
    {open.length > 0 && <><Label>Still open</Label><ul class="lines-of">{open.map(({ s, no }) => <li key={s.id}><button type="button" class="gear" onClick={() => go('heroes', `make/${s.id}`)}><b>{s.name}</b><span>{no}</span></button></li>)}</ul></>}
    {odd.length > 0 && <div class="panel">{odd.map((x) => <p key={x}>{x}</p>)}</div>}
    {v.hero && <HeroRecordPage hero={v.hero} face={R.faceIn(kept.value, m)} coins={v.coins} storage={v.storage} made={m} />}
  </>;
}
