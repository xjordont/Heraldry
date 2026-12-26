// One errand in Town: every choice on one page, what it costs before it is paid, and one button that settles it. The engine tries each path of answers on
// a copy, so that nothing is spent while the player still chooses, and every earlier choice can be changed.
import type { ComponentChildren } from 'preact';
import { useMemo, useState } from 'preact/hooks';
import type { Campaign, CampAsk } from '../../campaign/index.ts';
import { entriesOf, type Errands, type Path, type Step } from '../../game/town.ts';
import { granted, trainingCost } from '../../setup/advance.ts';
import type { Ask } from '../../setup/create.ts';
import { Page } from '../app.tsx';
import { db, entry, nameOf } from '../book.ts';
import { show } from '../card.tsx';
import { Btn, Coins, Label, Num, Pips, StatBar } from '../kit.tsx';
import { Question } from '../maker.tsx';
import { Rich } from '../rich.tsx';
import { camp, does, Money, to, word } from './parts.tsx';
import { gains } from './level.ts';
import { lineText, silent, suits, vaulted } from './words.ts';
import { Options } from './question.tsx';

/* ------------------------------------------------------- what every page of Town shares */

/** The Treasury and the TAP, and what would be left of them. */
export function Purse({ c, then }: { c: Campaign; then?: Campaign }) {
  const p = c.parties[0], t = p.town, q = then?.parties[0], u = q?.town, tap = t?.tap ?? 0, move = (a: number, b: number | undefined, n: (x: number) => ComponentChildren): ComponentChildren => (b === undefined || a === b ? n(a) : <span class="then">{n(a)}<i aria-hidden="true" /><span class="sr">, then </span>{n(b)}</span>);
  return <StatBar cells={[['Treasury', move(p.coins, q?.coins, (n) => <Coins n={n} />)], ['TAP', u && u.tap !== tap ? move(tap, u.tap, (n) => <>{n}</>) : <Pips n={tap} of={Math.max(4, tap)} label="TAP" />], ...(t?.reserve ? [['Vault Reserve', move(t.reserve, u?.reserve, (n) => <Coins n={n} />)] as [string, ComponentChildren]] : [])]} />;
}
/** What was done last, or why it was not possible, and the way back. It stands above the foot, wherever the page is scrolled to. */
export function Strip({ children }: { children?: ComponentChildren }) {
  const s = camp.value!, w = word.value, n = s.undos.value;
  if (!w && !n && !children) return null;
  return <div class="town-strip"><div role={w?.bad ? 'alert' : 'status'}>{w ? <Money t={w.text} /> : children ?? (n ? 'What was done in Town can still be taken back.' : null)}</div>{n > 0 && <Btn small kind="plain" onClick={() => { if (s.undo()) word.value = { text: 'Taken back.' }; }}>Take back</Btn>}</div>;
}
/** Does it at once, or nothing of it, and says what was done. */
export function settle(steps: readonly Step[], back?: string): boolean {
  const s = camp.peek()!, x = s.look(steps), was = s.c.peek().parties[0].coins, no = x.no ?? s.run(steps);
  if (no) { word.value = { text: no, bad: true }; return false; }
  const r = vaulted(entriesOf(x.events)), l = [...new Set(entriesOf(x.events).filter((e) => e.side === 0 && e.k !== 'coins' && !silent(e)).map((e) => lineText(e).replace(/\.$/, '')))], n = s.c.peek().parties[0].coins - was;
  if (back !== undefined) to(back);
  word.value = { text: `${l.slice(0, 3).join('. ')}${l.length ? '. ' : 'Done. '}${l.length > 3 ? `And ${l.length - 3} more. ` : ''}${n || r ? `${n > 0 ? `Gained: ${n}c` : `Paid: ${[n ? `${-n}c` : '', r ? `${r}c from the Vault Reserve` : ''].filter(Boolean).join(', and ')}`}.` : ''}`.trim() };
  return true;
}
/** Presses something that may need more answers: straight through if it does not, and otherwise on to its page. `more`: what follows when it is done. */
export function press(act: string, first: string, more: readonly Step[] = [], back?: string): boolean {
  const s = camp.peek()!, x = s.errand([{ a: act }, { a: first }]);
  if (x.no) { word.value = { text: x.no, bad: true }; return false; }
  // A price that can be chosen is shown before it is paid, if the choice is worth it.
  if (x.done && !x.path.some((y, i) => y.self && x.asked[i].ask.options.filter((o) => !o.no).length > 1 && /^town\.(price|rate|purse)$/.test(x.asked[i].ask.at))) return settle([...x.path.map((y) => y.a), ...more], back);
  to(`go/do/${act}/${first}`);
  return false;
}

/* ------------------------------------------------------------------- the page */

const CARDS = /^town\.(level|power|talent|untrain|forget|scroll|pick)$/;
/** A question of the campaign in the shape of a question about a Hero, so that both look the same. */
const asAsk = (q: CampAsk, picked: string[]): Ask => ({ id: q.key.replace(/^\d+:/, ''), step: 0, title: q.title.replace(/^.*, Level \d+: /, ''), ent: q.ent, need: q.max ?? q.min ?? 1, ...(q.min !== undefined ? { min: q.min } : {}), options: q.options.map((o) => ({ id: o.id, name: o.label, ...(o.no ? { no: o.no } : {}) })), picked } as unknown as Ask);
const lvlOf = (q: CampAsk): number => Number(/, Level (\d+): /.exec(q.title)?.[1] ?? 0);
const noted = (q: CampAsk): boolean => q.options.some((o) => o.note || /^(STR|DEX|INT|SPI)$/.test(o.id));
/** The game's own choice by name, and why. */
const advised = (q: CampAsk, x: { answer: unknown; why: string }): string => { const l = listed(x.answer).map((id) => q.options.find((o) => o.id === id)?.label ?? '').filter(Boolean); return l.length ? `The game would take ${l.join(', and ')}. ${x.why}` : x.why; };
const listed = (a: unknown): string[] => (Array.isArray(a) ? (a as string[]) : typeof a === 'string' ? [a] : []);
export function Errand({ c, at }: { c: Campaign; at: string[] }) {
  const s = camp.value!, act = at[0], start = useMemo((): Errands => s.errand(at.map((a) => ({ a }))), []), [x, set] = useState(start), [part, setPart] = useState<string[]>([]), e = entry(act)?.e, home = e?.at ?? 'stronghold', open = x.done ? null : x.state.ask, who = c.parties[0].heroes.find((m) => x.path.some((y) => y.a === m.hero.id));
  const good = useMemo(() => (open && CARDS.test(open.at) ? s.counsel(x.path.map((y) => y.a))[0] : undefined), [x]);
  const lay = (path: Path, help = false): void => { const y = s.errand(path, help); word.value = y.no ? { text: y.no, bad: true } : null; set(y); setPart([]); };
  /** Another answer to question i. What follows stays, as long as it is still asked. */
  const change = (i: number, ids: string[], multi: boolean): void => { const a = multi ? ids : ids[0]; if (a === undefined) return; lay([...x.path.slice(0, i), { a, t: x.path[i]?.t }, ...x.path.slice(i + 1)]); };
  const pick = (ids: string[]): void => { const need = open!.max ?? open!.min ?? 1; if (need > 1 && ids.length < need) setPart(ids); else lay([...x.path, { a: need > 1 || Array.isArray(good?.answer) || open!.at === 'town.level' ? ids : ids[0] }]); };
  const notes = (q: CampAsk) => (id: string): ComponentChildren => { if (/^(STR|DEX|INT|SPI)$/.test(id) && who) return <p>{gains(db.value!, who.hero, id as 'STR')}</p>; const o = q.options.find((y) => y.id === id); return o?.note ? <p class="price"><Money t={o.note} /></p> : null; };
  /** One question in the order in which it was asked. The last one that is open stands below. */
  const row = (q: CampAsk, i: number): ComponentChildren => {
    const a = x.path[i], ids = listed(a.a);
    if (CARDS.test(q.at)) { const k = asAsk(q, ids), card = <Question key={q.title} q={k} fold={ids.length > 0} plain={!ids.length} note={noted(q) ? notes(q) : undefined} onPick={(l) => { const n = q.max ?? q.min ?? 1; if (l.length === n || l.length >= (q.min ?? n)) change(i, l, Array.isArray(a.a)); else lay(x.path.slice(0, i)); }} />; return ids.length ? card : <details key={q.title} class="more-of"><summary>{k.title}</summary>{card}</details>; }
    if (q.at === 'town.fence') return <Many key={q.title} q={q} c={c} ids={ids} onPick={(l) => (l.length ? change(i, l, true) : lay(x.path.slice(0, i)))} />;
    const names = ids.map((id) => q.options.find((o) => o.id === id)), few = /^town\.(price|rate|purse|to)$/.test(q.at) || (q.at === 'town.upgrade' && q.options.length <= 8);
    return few ? <section key={q.title}><Label><Money t={q.title} /></Label><Options a={q} x={{ ids, flip: (id) => { if (!ids.includes(id)) change(i, [id], false); }, ready: true, label: '' }} c={c} /></section>
      : <div class="answered" key={q.title}><span><small><Money t={q.title} /></small><b>{names.map((o) => o?.label).join(', ')}</b></span><Btn kind="plain" small onClick={() => lay(x.path.slice(0, i))} aria-label={`Change: ${q.title}`}>Change</Btn></div>;
  };
  const lvl = Math.max(0, ...[...x.asked.map((y) => y.ask), ...(open ? [open] : [])].filter((q) => q.at === 'town.level').map(lvlOf), ...x.path.filter((_, i) => x.asked[i]?.ask.at === 'town.to').map((y) => Number(y.a))), levels = [...new Set([...x.asked.map((y) => y.ask), ...(open ? [open] : [])].filter((q) => q.at === 'town.level').map(lvlOf))], fresh = open && row0(open), tail = open && open.at !== 'town.level' ? open : null;
  function row0(q: CampAsk): ComponentChildren {
    if (CARDS.test(q.at)) return <><Question key={`${q.title}?`} q={asAsk(q, part)} good={listed(good?.answer)} note={noted(q) ? notes(q) : undefined} onPick={pick} />{good && <p class="quiet advice">{advised(q, good)}</p>}</>;
    if (q.at === 'town.fence') return <Many q={q} c={c} ids={[]} onPick={(l) => lay([...x.path, { a: l }])} />;
    return <><Label><Money t={q.title} /></Label><Options key={q.title} a={q} x={{ ids: [], flip: (id) => pick([id]), ready: false, label: '' }} c={c} /></>;
  }
  return (
    <div class="muster">
      <Page title={nameOf(act, 'Town')} short={nameOf(act, 'Town')} arms={11} wide={open?.at === 'town.commission' || open?.at === 'town.fence'}>
        <Purse c={c} then={x.done ? x.state : undefined} />
        {e && !levels.length && <p class="quiet"><Rich text={suits(act, does(act, 420), c.mode === 'solo')} /></p>}
        {who && lvl > 0 && !x.done && <p class="due level-price"><span><b>{who.hero.name}, {lvl > who.hero.lvl + 1 ? `to Level ${lvl}` : `Level ${lvl}`}</b><small>Nothing is paid before you have chosen everything.</small></span><b><Coins n={trainingCost(db.value!, who.hero.lvl, lvl)} />, 1 TAP</b></p>}
        {x.asked.map(({ ask: q }, i) => (i && q.at !== 'town.level' ? row(q, i) : null))}
        {levels.map((n) => { const g = who ? granted(db.value!, { ...who.hero, lvl: n - 1 }) : null; return (
          <section key={n} class="level-of"><header><Num n={n} /><p><b>{who?.hero.name}, Level {n}</b><br />{g && <>+{g.hp} Max HP{g.abilities.map((a) => <span key={a}>, <button type="button" class="inline-item" onClick={() => show(a)}>{nameOf(a)}</button></span>)}</>}</p></header>
            {x.asked.map(({ ask: q }, i) => (q.at === 'town.level' && lvlOf(q) === n ? row(q, i) : null))}
            {open?.at === 'town.level' && lvlOf(open) === n && fresh}
          </section>); })}
        {tail && fresh}
        {x.done && <p class="lede ready">{x.entries.filter((y) => y.side === 0 && y.k !== 'coins' && !silent(y)).map((y) => lineText(y).replace(/\.$/, '')).filter((y, i, l) => l.indexOf(y) === i).join('. ')}.</p>}
      </Page>
      <Strip />
      <footer class="page-foot">
        {!x.done && <Btn onClick={() => lay(x.path, true)}>Choose for me</Btn>}
        <Btn kind="main" no={x.done ? undefined : 'Choose first'} onClick={() => { if (!x.done) { word.value = { text: `Still open: ${open?.title.replace(/[?.]$/, '') ?? 'a choice'}.`, bad: true }; return; } settle(x.path.map((y) => y.a), act === 'town.recruit-hero' ? 'go' : `go/${home}`); }}>{x.done ? <Price c={c} then={x.state} /> : 'Choose'}</Btn>
      </footer>
    </div>
  );
}
/** 'Do it: 1 TAP, 16c'. */
export function Price({ c, then, verb = 'Do it' }: { c: Campaign; then: Campaign; verb?: string }) {
  const a = c.parties[0], b = then.parties[0], tap = (a.town?.tap ?? 0) - (b.town?.tap ?? 0), n = a.coins - b.coins, r = (a.town?.reserve ?? 0) - (b.town?.reserve ?? 0);
  return <>{verb}: {[tap ? `${tap} TAP` : '', n + r > 0 ? `${n + r}c` : n < 0 ? `gain ${-n}c` : ''].filter(Boolean).map((x, i) => <span key={x}>{i > 0 && ', '}<Money t={x} /></span>)}{!tap && !(n + r) && 'free'}</>;
}
/** Up to two things at once. */
function Many({ q, c, ids, onPick }: { q: CampAsk; c: Campaign; ids: string[]; onPick: (ids: string[]) => void }) {
  const max = q.max ?? 1;
  return <section><Label><Money t={q.title} /></Label><p class="ask" role="status">{ids.length} of {q.min ?? max} to {max} chosen.</p><Options a={q} x={{ ids, flip: (id) => { if (ids.includes(id)) onPick(ids.filter((y) => y !== id)); else if (ids.length < max) onPick([...ids, id]); else word.value = { text: `${max} are chosen. Take one out first.`, bad: true }; }, ready: true, label: '' }} c={c} /></section>;
}
