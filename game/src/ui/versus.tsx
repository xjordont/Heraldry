// Two or three things of a long list side by side: what they cost, what they would change for this Hero, and what they do.
import type { ComponentChildren } from 'preact';
import { useState } from 'preact/hooks';
import { show } from './card.tsx';
import { Btn, Sheet } from './kit.tsx';
import { list } from './log.ts';

export interface Side { id: string; name: string; /** Its card. */ ent?: string; cells: [name: string, value: ComponentChildren][]; take?: { label: ComponentChildren; no?: string; go: () => void } }
export interface Scale { l: string[]; flip(id: string): void; clear(): void }
const MOST = 3;
/** What is laid aside to compare. A fourth takes the place of the first. */
export function useScale(): Scale {
  const [l, set] = useState<string[]>([]);
  return { l, flip: (id) => set((x) => (x.includes(id) ? x.filter((y) => y !== id) : [...x, id].slice(-MOST))), clear: () => set([]) };
}
export const Weigh = ({ v, id, name }: { v: Scale; id: string; name: string }) => <button type="button" class="card-link weigh" aria-pressed={v.l.includes(id)} aria-label={`Compare ${name}`} onClick={() => v.flip(id)}>{v.l.includes(id) ? 'Comparing' : 'Compare'}</button>;
/** Stands at the end of the list while something is laid aside, and opens the comparison. */
export function Versus({ v, of, now }: { v: Scale; of: (id: string) => Side | null; /** What the Hero has in use, as the first column. */ now?: Side }) {
  const [open, set] = useState(false), l = v.l.map(of).filter((x): x is Side => !!x);
  if (!l.length) return null;
  const all = [...(now ? [now] : []), ...l], rows = [...new Set(all.flatMap((x) => x.cells.map(([n]) => n)))].filter((n) => all.some((x) => has(x, n))), enough = all.length > 1;
  return <>
    <div class="weigh-bar" role="status"><p><b>To compare:</b> {list(l.map((x) => x.name))}{enough ? '.' : '. Choose another one.'}</p><Btn small kind="plain" onClick={v.clear}>Clear</Btn><Btn small kind="main" no={enough ? undefined : 'Choose another one.'} onClick={() => { if (enough) set(true); }}>Side by side</Btn></div>
    {open && enough && <Sheet title="Side by side" cls="versus" onClose={() => set(false)}>
      <div class="versus-wrap" tabIndex={0} role="region" aria-label="Side by side"><table style={{ '--n': all.length } as never}>
        <thead><tr>{all.map((x) => <th key={x.id} scope="col">{x === now ? <small>In use</small> : null}{x.ent ? <button type="button" class="good-name sided" onClick={() => show(x.ent)}><b>{x.name}</b></button> : <b>{x.name}</b>}</th>)}</tr></thead>
        <tbody>{rows.map((n) => <tr key={n}>{all.map((x) => <td key={x.id}><small>{n}</small>{has(x, n) ?? <span class="quiet">None</span>}</td>)}</tr>)}</tbody>
        {l.some((x) => x.take) && <tfoot><tr>{all.map((x) => <td key={x.id}>{x.take && <Btn small no={x.take.no} onClick={() => { if (x.take!.no) return; x.take!.go(); set(false); v.clear(); }}>{x.take.label}</Btn>}{x.take?.no && <small class="why">{x.take.no}</small>}</td>)}</tr></tfoot>}
      </table></div>
    </Sheet>}
  </>;
}
const has = (x: Side, n: string): ComponentChildren => { const c = x.cells.find(([y]) => y === n)?.[1]; return c === undefined || c === null || c === '' || c === false ? null : c; };
/** Finds things in a long list by any words of their names or their texts. */
export const Find = ({ value, onInput, label = 'Find' }: { value: string; onInput: (t: string) => void; label?: string }) => <label class="input"><span>{label}</span><input type="search" value={value} autocomplete="off" spellcheck={false} onInput={(e) => onInput(e.currentTarget.value)} /></label>;
export const finds = (words: string, ...text: (string | undefined)[]): boolean => { const all = text.join(' ').toLowerCase().replace(/[*_]/g, ''); return words.toLowerCase().split(/\s+/).filter(Boolean).every((w) => all.includes(w)); };
