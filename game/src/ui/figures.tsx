// The book's diagrams and scenario maps, each behind the block that it shows.
import { signal } from '@preact/signals';
import { unpack } from '../data/load.ts';
import { cx } from './kit.tsx';
import { Rich } from './rich.tsx';

/** One figure of the book. `line` is the first line of the block that it stands behind, and `w` its printed width in points. */
export interface Fig { id: string; n: number; line: number; w: number; title: string; caption: string; svg: string }
export const figures = signal<ReadonlyMap<number, Fig[]>>(new Map());
let asked = false;
/** Reads them out of the page, once, when the Codex is first opened. A build without them shows none. */
export function figuresWanted(): void {
  const node = asked ? null : document.getElementById('hs-figs');
  asked = true;
  if (!node?.textContent) return;
  void unpack<Fig[]>(node.textContent).then((l) => { const m = new Map<number, Fig[]>(); for (const f of l) m.set(f.line, [...(m.get(f.line) ?? []), f]); figures.value = m; }, (e) => console.error(e));
}
/** '(see 2.7.2 and 2.8.4)': the sections in a caption are links, as in the text. */
const linked = (x: string): string => x.replace(/(?<![\w.])((?:\d{1,2}|[ABC])(?:\.\d{1,2}){1,2})(?=[^()]*\)\.?$)/g, '**$1**');
/** Where the page is narrower than its smallest lettering allows, a wide one scrolls inside its frame. */
export const Figure = ({ f }: { f: Fig }) => (
  <figure class={cx('figure', f.w > 300 && 'wide')} id={f.id}>
    <div class="figure-frame" role="img" aria-label={f.title} tabIndex={f.w > 300 ? 0 : undefined} dangerouslySetInnerHTML={{ __html: f.svg }} />
    <figcaption><b>Figure {f.n}.</b> <Rich text={linked(f.caption)} /></figcaption>
  </figure>
);
