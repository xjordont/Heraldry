// Rules text as the book sets it. Bold game terms open their glossary entry, wherever they stand.
import { signal } from '@preact/signals';
import { createContext, createPortal, type ComponentChildren } from 'preact';
import { useContext, useLayoutEffect, useRef } from 'preact/hooks';
import { db, entry, findName, findSection, findTerm, leads, meaning, placeOf, type Around, type Term } from './book.ts';
import { inline, plain, type Node } from './inline.ts';
import { Btn, Tag } from './kit.tsx';
import { closeAll, go, overlay } from './route.ts';

/** The term being explained, and where the word stands. Terms are links, so that they break over lines like any other word. */
export const asking = signal<{ t: Term; at: DOMRect } | null>(null);
const ask = (t: Term) => (e: MouseEvent): void => { e.preventDefault(); e.stopPropagation(); asking.value = { t, at: (e.currentTarget as HTMLElement).getBoundingClientRect() }; };

/** Opens a place in the Codex, and leaves any sheet that is in the way. */
export const openCodex = (anchor: string): void => { asking.value = null; closeAll(); go('codex', anchor.replace(/^#/, '')); };

/** Name of the entry whose own words these are. It is no link there. */
export const Own = createContext('');
/** For the log: the entries that its line is about, and what opens a card. Every bold name there leads to its entry. */
export interface Names { ents: readonly string[]; open: (id: string) => void }

function draw(nodes: Node[], links: boolean, text = '', at?: Around, log?: Names): ComponentChildren[] {
  return nodes.map((n, i) => {
    if (n.k === 't') return n.s;
    if (n.k === 'br') return <br key={i} />;
    if (n.k === 'i') return <em key={i}>{draw(n.c, links, text, at, log)}</em>;
    if (n.k === 'a') return links ? <a key={i} href={`#/codex/${n.href.slice(1)}`} onClick={(e) => { e.preventDefault(); openCodex(n.href); }}>{draw(n.c, false)}</a> : <>{draw(n.c, false)}</>;
    const words = plain(n.c);
    if (links) {
      const sec = findSection(words);
      if (sec) return <a key={i} class="ref" href={`#/codex/${sec}`} onClick={(e) => { e.preventDefault(); openCodex(sec); }}>{words}</a>;
      if (log) return leads(words, log.ents, text).map((x, k) => {
        const to = x.t?.anchor ?? (x.ent ? placeOf(entry(x.ent)!.e) : undefined) ?? '', open = x.ent ? (e: MouseEvent): void => { e.preventDefault(); e.stopPropagation(); log.open(x.ent!); } : x.t?.bare && x.t.anchor ? (e: MouseEvent): void => { e.preventDefault(); openCodex(x.t!.anchor!); } : x.t && ask(x.t);
        return open ? <a key={`${i}.${k}`} class={x.t?.bare ? 'ref' : 'term'} href={`#/codex/${to}`} aria-haspopup={x.t?.bare ? undefined : 'dialog'} draggable={false} onClick={open}>{x.words}</a> : <strong key={`${i}.${k}`}>{x.words}</strong>;
      });
      const t = findTerm(words, text, at) ?? findName(words, text, at);
      if (t?.bare && t.anchor) return <a key={i} class="ref" href={`#/codex/${t.anchor}`} onClick={(e) => { e.preventDefault(); openCodex(t.anchor!); }}>{words}</a>;
      if (t) return <a key={i} class="term" href={`#/codex/${t.anchor ?? ''}`} aria-haspopup="dialog" draggable={false} onClick={ask(t)}>{draw(n.c, false)}</a>;
    }
    return <strong key={i}>{draw(n.c, links, text, at, log)}</strong>;
  });
}
/** One run of text. `links={false}` inside anything that is itself a button. */
export function Rich({ text, links = true, at, log }: { text: string; links?: boolean; /** Where it stands, for words with two meanings. */ at?: Around; log?: Names }) { void db.value; const name = useContext(Own); return <>{draw(inline(text), links, text, name ? { ...at, name } : at, log)}</>; }

/** 'What does this mean?' A slip of paper beside the word. */
export function TermSlip() {
  const a = asking.value, ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (!a) return;
    const d = ref.current!, was = document.activeElement as HTMLElement | null, off = overlay(() => { asking.value = null; });
    // Beside the word, inside the screen, above it when there is no room below.
    const w = d.offsetWidth, h = d.offsetHeight, x = Math.min(Math.max(8, a.at.left + a.at.width / 2 - w / 2), innerWidth - w - 8), below = a.at.bottom + 8;
    d.style.left = `${x}px`;
    d.style.top = `${below + h > innerHeight - 8 && a.at.top - h - 8 > 0 ? a.at.top - h - 8 : Math.min(below, Math.max(8, innerHeight - h - 8))}px`;
    d.focus({ preventScroll: true });
    const out = (e: Event): void => { if (!d.contains(e.target as globalThis.Node)) asking.value = null; };
    const key = (e: KeyboardEvent): void => { if (e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); asking.value = null; } };
    addEventListener('pointerdown', out, true);
    d.addEventListener('keydown', key);
    return () => { removeEventListener('pointerdown', out, true); off(); was?.isConnected && was.focus({ preventScroll: true }); };
  }, [a]);
  if (!a) return null;
  const { t } = a, x = t.ent ? entry(t.ent) : undefined, text = meaning(t), kind = x && ['condition', 'reaction', 'action', 'trait', 'quality'].includes(x.kind) ? x.kind : null;
  // An open sheet makes everything outside it unreachable, so the slip lies inside the topmost one.
  const sheets = document.querySelectorAll('dialog[open]'), host = sheets[sheets.length - 1] ?? document.getElementById('app')!;
  return createPortal(
    <div class="slip" ref={ref} role="dialog" aria-label={t.term} tabIndex={-1}>
      {kind && <Tag>{kind}</Tag>}
      <h2>{t.term}</h2>
      <Own.Provider value={t.term}>{text.split('\n\n').map((p, i) => <p key={i}><Rich text={p.replace(/^\|.*\|$/gm, '')} /></p>)}</Own.Provider>
      <div class="slip-foot">
        {t.anchor && <Btn kind="line" small onClick={() => openCodex(t.anchor!)}>Read it in the Codex</Btn>}
        <Btn kind="plain" small onClick={() => { asking.value = null; }}>Close</Btn>
      </div>
    </div>,
    host,
  );
}
