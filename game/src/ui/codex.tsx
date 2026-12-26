// The rulebook, whole: chapters, sections, and search as you type.
import { computed, effect, signal } from '@preact/signals';
import type { VNode } from 'preact';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { codex, db, missing } from './book.ts';
import { Blocks } from './blocks.tsx';
import { Page } from './app.tsx';
import { Arms, Brush, Btn, cx, Num, Sheet } from './kit.tsx';
import { figures, figuresWanted } from './figures.tsx';
import { blockText, holds, indexing, leadAt, paginate, partsOf, search, type Hit, type Page as BookPage, type Row } from './pages.ts';
import { go, place, reading, route, turn, type Place } from './route.ts';

const book = computed(() => paginate(codex.value));
// The pages are counted while the title screen stands, so that opening the Codex does not wait for it.
effect(() => { if (codex.value.length) setTimeout(() => book.peek(), 300); });
/** Built when the Codex is first opened, in slices of a few milliseconds, since it reads the whole book. A search that comes sooner waits for it. */
const rows = signal<Row[] | null>(null);
let built: unknown = null;
function prepare(): void {
  const c = codex.value;
  if (built === c || !db.value) return;
  built = c;
  rows.value = null;
  const g = indexing(c, book.value.pages);
  const step = (): void => {
    if (built !== c) return;
    for (const end = performance.now() + 6; performance.now() < end;) { const x = g.next(); if (x.done) {
      rows.value = x.value;
      // Searches that nobody sees, each a little more work than the last, so that the first one that somebody types is as quick as the next.
      const warm = (l: string[]): void => { if (l.length) setTimeout(() => { search(c, book.value.pages, x.value, l[0]); warm(l.slice(1)); }, 30); };
      warm(['zzzz', 'dodge', 'initat']);
      return;
    } }
    setTimeout(step);
  };
  setTimeout(step);
}
export const query = signal('');
/** What is searched for: `query`, a moment after the letter stands in the field, so that typing never waits. */
const asked = signal('');
const hits = computed<Hit[]>(() => (asked.value.trim().length < 2 || !rows.value ? [] : search(codex.value, book.value.pages, rows.value, asked.value)));
/** Results on the page: what fits on a screen, and the rest when the typing rests. */
const FEW = 10, shown = signal(FEW);
effect(() => {
  const q = query.value;
  if (!q) { asked.value = ''; return undefined; }
  const a = setTimeout(() => { shown.value = FEW; asked.value = q; }), b = setTimeout(() => { shown.value = 99; }, 350);
  return () => { clearTimeout(a); clearTimeout(b); };
});
const contents = signal(false);
/** Chapter opened in the contents. */
const open = signal(-1);

const Marked = ({ h }: { h: Hit }) => {
  const out = [];
  let at = 0;
  for (const [a, b] of h.marks) { if (a < at) continue; out.push(h.snip.slice(at, a), <mark key={a}>{h.snip.slice(a, b)}</mark>); at = b; }
  return <>{out}{h.snip.slice(at)}</>;
};
function Search({ onPick }: { onPick?: () => void }) {
  const ref = useRef<HTMLInputElement>(null), q = query.value.trim(), list = hits.value;
  useEffect(() => {
    const key = (e: KeyboardEvent): void => { if (e.key === '/' && !(e.target as HTMLElement).closest('input, textarea')) { e.preventDefault(); ref.current?.focus(); ref.current?.select(); } };
    addEventListener('keydown', key);
    return () => removeEventListener('keydown', key);
  }, []);
  const pick = (h: Hit): void => { onPick?.(); query.value = ''; if (route.value.name === 'codex' && route.value.arg) turn(h.anchor); else go('codex', h.anchor); };
  return (
    <div class="search" role="search">
      <label><span class="sr">Search the rulebook</span><input ref={ref} type="search" placeholder="Search the rulebook" value={query.value} autocomplete="off" autocapitalize="off" spellcheck={false} enterkeyhint="search" onInput={(e) => { query.value = e.currentTarget.value; }} onKeyDown={(e) => { if (e.key === 'Enter' && q.length > 1) { asked.value = query.value; const top = hits.value[0]; if (top) { e.preventDefault(); pick(top); } } else if (e.key === 'Escape') query.value = ''; else if (e.key === 'ArrowDown') { e.preventDefault(); document.querySelector<HTMLElement>('.hits button')?.focus(); } }} /></label>
      {query.value && <Btn kind="plain" small onClick={() => { query.value = ''; ref.current?.focus(); }}>Clear</Btn>}
      <p class="sr" role="status">{q.length < 2 || !rows.value ? '' : list.length ? `${list.length} ${list.length === 1 ? 'result' : 'results'}.` : asked.value === query.value ? '' : 'No results.'}</p>
      {q.length > 1 && (
        <ol class="hits" aria-label="Results" onKeyDown={(e) => { const d = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0; if (!d) return; e.preventDefault(); const l = [...e.currentTarget.querySelectorAll('button')], n = l.indexOf(document.activeElement as HTMLButtonElement) + d; if (n < 0) ref.current?.focus(); else l[n]?.focus(); }}>
          {list[0]?.as && <li class="quiet none" role="status">Shown for "{list[0].as}".</li>}
          {list.slice(0, shown.value).map((h) => { const p = book.value.pages[h.page]; return <li key={h.anchor}><button type="button" onClick={() => pick(h)}><b>{h.where ? '' : p.num && <small>{p.num}</small>}{h.title}{h.where && <small class="in">{h.where}</small>}</b><span><Marked h={h} /></span></button></li>; })}
          {!list.length && asked.value === query.value && <li class="quiet none" role="status">{rows.value ? /\s/.test(q) ? 'The rulebook does not have these words together.' : 'The rulebook does not have this word.' : 'Opening the index.'}</li>}
        </ol>
      )}
    </div>
  );
}
function Contents({ at, onPick }: { at?: BookPage; onPick?: () => void }) {
  const { chapters, pages } = book.value, now = open.value >= 0 ? open.value : at?.ch ?? -1;
  const to = (id: string): void => { onPick?.(); if (route.value.arg) turn(id); else go('codex', id); };
  return (
    <nav class="contents" aria-label="Contents">
      <ol>{chapters.map((c, i) => (
        <li key={c.id}>
          <button type="button" class="toc" aria-expanded={now === i} onClick={() => { open.value = now === i ? 999 : i; }}><Arms n={c.arms} /><b>{c.title}</b><i aria-hidden="true" /><span>{c.num}</span></button>
          {now === i && <ol>{pages.filter((p) => p.ch === i).map((p) => { const inside = p.l > 3; if (inside && at?.in !== p.in && at?.id !== p.in) return null; return <li key={p.id} class={`l${p.l}`}><button type="button" aria-current={at?.id === p.id ? 'page' : undefined} onClick={() => to(p.id)}><span>{p.l === 2 ? 'Opening' : p.num}</span>{p.l === 2 ? c.label : p.title}</button></li>; })}</ol>}
        </li>
      ))}</ol>
    </nav>
  );
}

/** Keys that move the page, or the focus. */
const MOVES = new Set(['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', ' ', 'Tab']);
/** The line at the top of the text. Blocks are counted from the nearest anchor above, so that a figure that comes in later moves nothing. */
function standing(box: HTMLElement, at: ReadonlyMap<string, number>): Place | undefined {
  const top = box.getBoundingClientRect().top, l = [...box.querySelector('article')!.children], i = l.findIndex((x) => x.getBoundingClientRect().bottom > top + 1), n = i < 0 ? l.length - 1 : i;
  if (n < 0) return undefined;
  let from = n;
  while (from >= 0 && !(l[from].id && at.has(l[from].id))) from--;
  const r = l[n].getBoundingClientRect();
  return { id: l[from]?.id ?? '', k: from < 0 ? n : n - from, y: top - r.top, h: r.height };
}
/** The block of such a place. */
const blockAt = (box: HTMLElement, p: Place): HTMLElement | undefined => { const l = [...box.querySelector('article')!.children] as HTMLElement[]; return l[(p.id ? l.findIndex((x) => x.id === p.id) : 0) + p.k]; };
/** Brings a place to the top, and keeps it there while the rest of the page, its figures, and its letters come in and move it. The reader's first own movement ends that. */
function hold(box: HTMLElement, el: HTMLElement, keep: { current: (() => void) | null }, line?: Place): () => void {
  let at = 0, high = 0;
  const put = (): void => { const r = el.getBoundingClientRect(), d = r.top - box.getBoundingClientRect().top + (line ? (line.y > 0 && line.h > 0 ? line.y * (r.height / line.h) : line.y) : 0); if (Math.abs(d) >= 1) box.scrollTop += d; at = box.scrollTop; high = box.scrollHeight; };
  const key = (e: KeyboardEvent): void => { if (MOVES.has(e.key)) free(); };
  // A movement that neither this nor a change of the page has made: a scroll bar, 'Find in page', or a screen reader.
  const moved = (): void => { if (Math.abs(box.scrollTop - at) > 2 && box.scrollHeight === high) free(); };
  const o = new ResizeObserver(put), hands = ['wheel', 'touchstart', 'pointerdown'] as const;
  function free(): void {
    if (keep.current !== put) return;
    keep.current = null;
    o.disconnect();
    box.style.overflowAnchor = '';
    for (const h of hands) box.removeEventListener(h, free);
    removeEventListener('keydown', key);
    box.removeEventListener('load', put, true);
    box.removeEventListener('scroll', moved);
  }
  keep.current = put;
  // The browser's own way to hold a page still would work against this one.
  box.style.overflowAnchor = 'none';
  put();
  for (const x of box.children) o.observe(x);
  for (const h of hands) box.addEventListener(h, free, { passive: true });
  addEventListener('keydown', key);
  box.addEventListener('load', put, true);
  box.addEventListener('scroll', moved, { passive: true });
  return free;
}

export function Codex({ arg }: { arg: string }) {
  const { chapters, pages, at } = book.value, i = arg ? at.get(arg) ?? -1 : -1, p = pages[i], ref = useRef<HTMLElement>(null), was = useRef(''), keep = useRef<(() => void) | null>(null);
  // A long page comes part by part, so that a phone is never busy for long. Until the part that a link leads to is there, nothing is shown.
  const parts = useMemo(() => (p ? partsOf(codex.value.slice(p.from, p.to)) : []), [p]), drawn = useMemo<VNode[]>(() => [], [p]), [grown, grow] = useState({ id: '', n: 1 });
  // Back returns to the line that was being read. Every other way in leads to the place that it names.
  const step = route.value, back = place(), aim = back ? back.id : arg;
  const n = Math.min(parts.length, grown.id === p?.id ? grown.n : 1), goal = useMemo(() => (p && aim && aim !== p.id ? parts.findIndex((l) => holds(l, aim)) : -1), [parts, aim]), waits = goal >= n;
  useEffect(() => { const here = (): Place | undefined => (ref.current ? standing(ref.current, at) : undefined); reading.place = here; return () => { if (reading.place === here) reading.place = null; }; }, [at]);
  useEffect(() => { if (!p || n >= parts.length) return undefined; const t = setTimeout(() => grow({ id: p.id, n: n + 1 })); return () => clearTimeout(t); }, [p, n]);
  useLayoutEffect(() => {
    const box = ref.current;
    if (!box || !p || waits) return;
    const old = back && blockAt(box, back);
    if (old) { was.current = p.id; return hold(box, old, keep, back); }
    const el = arg !== p.id ? document.getElementById(arg) : null;
    if (el) {
      was.current = p.id;
      el.classList.add('target-flash');
      const t = setTimeout(() => el.classList.remove('target-flash'), 1700), free = hold(box, el, keep);
      return () => { clearTimeout(t); free(); };
    }
    // A new page stands at its top already. To say so again would make the browser lay it out at once, and a second time later.
    if (was.current === p.id) box.scrollTop = 0;
    was.current = p.id;
    return undefined;
  }, [step, p?.id, waits]);
  const drawings = figures.value;
  useLayoutEffect(() => keep.current?.(), [n, drawings]);
  useEffect(() => { open.value = -1; }, [p?.id]);
  useEffect(() => effect(() => { if (db.value) { setTimeout(figuresWanted, 60); prepare(); } }), []);
  if (!db.value) return <Page title="Codex" arms={1}><p class="lede" role="status">Opening the book.</p></Page>;
  if (!p) return (
    <Page title="Codex" arms={1}>
      <header class="codex-front"><Arms n={1} /><h2>Contents</h2><Brush /></header>
      {missing.value && <p class="panel">This build does not hold the rulebook, only a page of it.</p>}
      <Search />
      <Contents />
    </Page>
  );
  const c = chapters[p.ch], prev = pages[i - 1], next = pages[i + 1], after = pages.slice(i + 1), end = after.findIndex((x) => x.l <= p.l), kids = p.l > 2 ? after.slice(0, end < 0 ? undefined : end) : [], up = p.in ? pages.find((x) => x.id === p.in) : undefined;
  // Two columns, as printed, while both of them fit on about one screen. A longer page is one column, so that nobody scrolls back up.
  const size = codex.value.slice(p.from, p.to).reduce((n, b) => n + blockText(b).length, 0), long = p.l === 3 && !kids.length && size > 700 && size < 4000;
  for (let k = 0; k < n; k++) drawn[k] ??= <Blocks key={k} list={parts[k]} ch={c} lead={k === 0 && leadAt(codex.value.slice(p.from, p.to)) >= 0} />;
  return (
    <Page title={`${c.num.length > 1 || /\d/.test(c.num) ? c.num : `Appendix ${c.num}`} · ${c.title}`} short={`${c.num} · ${c.tab}`} arms={c.arms} plain right={<Btn kind="plain" cls="only-narrow" onClick={() => { contents.value = true; }}>Contents</Btn>}>
      <div class="codex">
        <aside class="codex-side"><Search /><Contents at={p} /></aside>
        <main ref={ref} class="codex-text" tabIndex={-1} key={p.id}>
          <article class={cx('text', long && 'long')} aria-busy={n < parts.length ? 'true' : undefined} style={{ visibility: waits ? 'hidden' : undefined }}>
            {up && <button type="button" class="up" onClick={() => turn(up.id)}><Num n={up.num ?? ''} /> {up.title}</button>}
            {drawn.slice(0, n)}
            {kids.length > 0 && n >= parts.length && <ol class="kids">{kids.map((k) => <li key={k.id} class={`l${k.l}`}><button type="button" class="toc" onClick={() => go('codex', k.id)}><b>{k.title}</b><i aria-hidden="true" /><span>{k.tag ?? ''}</span></button></li>)}</ol>}
          </article>
          <footer class="turns">
            {prev ? <button type="button" onClick={() => turn(prev.id)}><small>Before</small>{prev.title}</button> : <span />}
            {next && <button type="button" onClick={() => turn(next.id)}><small>Next</small>{next.title}</button>}
          </footer>
        </main>
        <nav class="thumbs" aria-label="Chapters">{chapters.map((x, k) => <button key={x.id} type="button" aria-current={k === p.ch ? 'true' : undefined} aria-label={`${x.label}: ${x.title}`} onClick={() => turn(x.id)}><span>{x.tab}</span></button>)}</nav>
      </div>
      {contents.value && <Sheet title="Contents" cls="tall" onClose={() => { contents.value = false; }}><Search onPick={() => { contents.value = false; }} /><Contents at={p} onPick={() => { contents.value = false; }} /></Sheet>}
    </Page>
  );
}
