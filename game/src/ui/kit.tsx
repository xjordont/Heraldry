// The parts that every screen is made of, drawn from the book's own furniture. Nothing here knows a rule.
import type { ComponentChildren, CSSProperties, JSX, TargetedKeyboardEvent } from 'preact';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { shrink } from '../board/pieces.ts';
import { art, artFor, artMeta, artReady, artUrl, crop, ornament, type OrnamentName } from './assets.ts';
import { mirrored } from './looks.ts';
import { overlay } from './route.ts';

type Kids = { children?: ComponentChildren };
export const cx = (...a: (string | false | null | undefined)[]): string => a.filter(Boolean).join(' ');

/* -------------------------------------------------------------- ornaments */

export function Orn({ name, cls, stretch }: { name: OrnamentName; cls?: string; stretch?: boolean }) {
  const o = ornament(name);
  return (
    <svg class={cx('orn', cls)} viewBox={o.box.join(' ')} preserveAspectRatio={stretch ? 'none' : 'xMidYMid meet'} aria-hidden="true" focusable="false">
      <path d={o.ink} />
      {o.cut && <path d={o.cut.d} class="cut" stroke-width={o.cut.w} />}
    </svg>
  );
}
export const Brush = ({ kind = 'title' }: { kind?: 'title' | 'head' | 'foot' | 'stat' | 'short' }) => <Orn name={`brush-${kind}`} cls={`brush brush-${kind}`} stretch />;
export const Lozenge = () => <Orn name="lozenge" cls="lozenge" />;
/** The book's quiet separator: a hairline pair around a lozenge. */
export const Rule = () => <div class="rule" role="separator"><i /><Lozenge /><i /></div>;
/** A chapter or section boundary: brush, castle, brush. */
export const Flourish = () => <div class="flourish" aria-hidden="true"><Brush kind="short" /><Mark id="MARK-LOGO" /><Brush kind="short" /></div>;
export const Corners = () => <>{['tl', 'tr', 'bl', 'br'].map((c) => <Orn key={c} name="corner" cls={`corner ${c}`} />)}</>;
/** A number reversed in the engraved shield. */
export const Num = ({ n, big }: { n: string | number; big?: boolean }) => <span class={cx('num', big && 'big', String(n).length > 3 && 'long')}><Orn name="shield" /><b>{n}</b></span>;
/** A banner tag: a short black strap with a pointed end. */
export const Tag = ({ children, line }: Kids & { line?: boolean }) => <span class={cx('tag', line && 'line')}><span>{children}</span></span>;
/** The iron band: a reversed title between lozenges. */
export const Band = ({ title, right, level = 2 }: { title: ComponentChildren; right?: ComponentChildren; level?: 1 | 2 | 3 }) => {
  const H = `h${level}` as 'h2';
  return <div class="band"><Lozenge /><H>{title}</H>{right ? <span class="band-right">{right}</span> : <Lozenge />}</div>;
};
/** A small label with a rule running to the margin. */
export const Label = ({ children, as = 'h3', id }: Kids & { as?: 'h3' | 'h4' | 'div'; id?: string }) => { const H = as as 'h3'; return <H class="label" id={id}><span>{children}</span></H>; };
export const SectionHead = ({ num, title, level = 1, id }: { num?: string | null; title: ComponentChildren; level?: 1 | 2 | 3; id?: string }) => {
  const H = `h${level}` as 'h1';
  return <header class="section-head" id={id}><div>{num && <Num n={num} big />}<H>{title}</H></div><Brush /></header>;
};

/* ---------------------------------------------------------------- pictures */

/** A small mark (arms, logo, coin). It holds its place until the art has been read. */
export const Mark = ({ id, cls }: { id: string; cls?: string }) => {
  const m = artMeta(id), url = artUrl(id);
  return <span class={cx('mark', cls)} style={m && { aspectRatio: `${m.w} / ${m.h}` }} aria-hidden="true">{url && <img src={url} alt="" draggable={false} />}</span>;
};
export const Arms = ({ n, cls }: { n: number; cls?: string }) => <Mark id={`MARK-ARMS-${String(n).padStart(2, '0')}`} cls={cx('arms', cls)} />;
/** A whole picture, or the square of a token. Give `alt=""` where the words beside it already say what it is. */
export function Picture({ id, cls, alt, eager, late }: { id: string | undefined; cls?: string; alt?: string; eager?: boolean; /** One of many on a long page: it is unpacked when it comes near the screen. Its place is kept. */ late?: boolean }) {
  const [near, come] = useState(!late), m = id ? artMeta(id) : undefined, k = m?.kind === 'token' ? crop(m.id) : undefined, box = useRef<HTMLDivElement>(null), [soft, set] = useState(false), url = m && near ? artUrl(k?.art ?? m.id) : '';
  useEffect(() => { const el = box.current; if (!el || near) return undefined; const o = new IntersectionObserver((l) => { if (l.some((x) => x.isIntersecting)) come(true); }, { rootMargin: '800px' }); o.observe(el); return () => o.disconnect(); }, [near]);
  // The engravings are pure black, one pixel to a point. Shown larger than they are, their edges are rounded, not stepped.
  useEffect(() => { const el = box.current; if (!el || !m || !url) return; const look = (): void => set(el.clientWidth * devicePixelRatio > (k?.s ?? m.w) * 1.08), o = new ResizeObserver(look); o.observe(el); return () => o.disconnect(); }, [url]);
  if (!id || !m) return null;
  const part = k && { width: `${(100 * m.w) / k.s}%`, height: 'auto', left: `${(-100 * k.x) / k.s}%`, top: `${(-100 * k.y) / k.s}%` };
  return <div ref={box} class={cx('picture', k && 'token', cls, soft && 'soft')} style={{ aspectRatio: k ? '1' : `${m.w} / ${m.h}` }}>{url && <img src={url} alt={alt ?? m.alt} loading={eager ? 'eager' : 'lazy'} decoding="async" draggable={false} {...(part ? { style: part } : {})} />}</div>;
}
/** A face in a heater shield. Whoever has no picture of their own is a stranger in a hood, and never an empty shield. The first letter of the name stands in it until the picture is there. */
export function Face({ of, name, cls, side = 0 }: { of: string | undefined; name: string; cls?: string; side?: 0 | 1 | 2 }) {
  const ref = useRef<HTMLCanvasElement>(null), id = (of ? artFor(of) ?? (artMeta(of) ? of : undefined) : undefined) ?? artFor('npc'), flip = mirrored(of), ready = artReady.value;
  const [drawn, setDrawn] = useState(false);
  useEffect(() => {
    const c = ref.current;
    if (!c || !id) return;
    let on = true, seen = '', fails = 0, again: ReturnType<typeof setTimeout> | undefined;
    const draw = async (): Promise<void> => {
      const d = Math.round(c.clientWidth * Math.min(2, devicePixelRatio || 1));
      if (!d || seen === `${id}@${d}`) return;
      seen = `${id}@${d}`;
      const k = crop(id);
      try {
        const bmp = await art(k.art);
        if (!on) return;
        // Step by step, as on the map: Firefox leaves out most of the strokes when it makes a picture small at once.
        const el = shrink(bmp, { ...k, flip }, d);
        c.width = c.height = d;
        c.getContext('2d')!.drawImage(el, 0, 0);
        el.width = el.height = 0;
        setDrawn(true);
        fails = 0;
      } catch { // The letter stays, but not for good: a device that is short of memory has some again a moment later.
        seen = '';
        clearTimeout(again);
        if (on) again = setTimeout(() => void draw(), Math.min(10_000, 250 * 2 ** fails++));
      }
    };
    void draw();
    const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(() => void draw()) : null;
    ro?.observe(c);
    return () => { on = false; clearTimeout(again); ro?.disconnect(); };
  }, [id, flip, ready]);
  return (
    <span class={cx('face', `side${side}`, cls)} aria-hidden="true">
      {!(id && drawn) && <b class="initial">{name.replace(/^The /, '')[0]}</b>}
      {id && <canvas ref={ref} />}
      <svg viewBox="-1 -1 25 29.14" class="face-frame"><path d={ornament('shield').ink} />{side === 1 && <path class="inner" d="M2 2L21 2L21 11.2C21 19.4 13.6 22.2 11.5 24.6C9.4 22.2 2 19.4 2 11.2Z" />}</svg>
    </span>
  );
}

/* ---------------------------------------------------------------- controls */

type BtnProps = Omit<JSX.IntrinsicElements['button'], 'class' | 'size'> & { kind?: 'main' | 'line' | 'plain'; cls?: string; small?: boolean; /** Why it does not work. The button stays pressable, and says so. */ no?: string };
export function Btn({ kind = 'line', cls, small, no, children, ...p }: BtnProps) {
  return <button type="button" {...p} class={cx('btn', kind, small && 'small', no && 'no', cls)} {...(no ? { 'aria-disabled': 'true' } : {})}><span>{children}</span></button>;
}
/** One choice out of a few, side by side. */
export function Choices<T extends string | number>({ label, value, options, onChange }: { label: string; value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return (
    <div class="choices" role="radiogroup" aria-label={label} onKeyDown={arrows}>
      {options.map(([v, t]) => <button key={v} type="button" role="radio" aria-checked={v === value} tabIndex={v === value ? 0 : -1} onClick={() => onChange(v)}>{t}</button>)}
    </div>
  );
}
export const Check = ({ on, onChange, children }: Kids & { on: boolean; onChange: (on: boolean) => void }) => <button type="button" class="check" role="switch" aria-checked={on} onClick={() => onChange(!on)}><i aria-hidden="true" /><span>{children}</span></button>;

/** Arrow keys walk through the buttons of a group. */
export function arrows(e: TargetedKeyboardEvent<HTMLElement>): void {
  const by = ({ ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1, Home: -99, End: 99 } as Record<string, number>)[e.key];
  if (!by) return;
  const l = [...e.currentTarget.querySelectorAll<HTMLButtonElement>('button:not([disabled])')], i = l.indexOf(document.activeElement as HTMLButtonElement);
  if (i < 0) return;
  e.preventDefault();
  const n = l[Math.abs(by) > 1 ? (by < 0 ? 0 : l.length - 1) : (i + by + l.length) % l.length];
  n.focus();
  if (n.getAttribute('role') === 'radio' || n.getAttribute('role') === 'tab') n.click();
}
/** Thumb tabs along the outer edge of a page, or a plain row of tabs. */
export function Tabs<T extends string>({ label, value, tabs, onChange, edge }: { label: string; value: T; tabs: { id: T; name: string; note?: string }[]; onChange: (v: T) => void; edge?: boolean }) {
  return (
    <div class={cx('tabs', edge && 'edge')} role="tablist" aria-label={label} aria-orientation={edge ? 'vertical' : 'horizontal'} onKeyDown={arrows}>
      {tabs.map((t) => (
        <button key={t.id} type="button" role="tab" id={`tab-${t.id}`} aria-controls={`page-${t.id}`} aria-selected={t.id === value} tabIndex={t.id === value ? 0 : -1} onClick={() => onChange(t.id)}>
          <span>{t.name}{t.note && <small>{t.note}</small>}</span>
        </button>
      ))}
    </div>
  );
}

/* ------------------------------------------------------------------ sheets */

/**
 * A page laid over the screen: from the bottom on a phone, in the middle on a desktop. The browser's own <dialog> keeps the
 * focus inside and closes on Escape. Back closes it too.
 */
export function Sheet({ title, onClose, children, cls, foot, bare }: Kids & { title: string; onClose: () => void; cls?: string; foot?: ComponentChildren; /** The content has its own title. */ bare?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null), done = useRef(onClose);
  done.current = onClose;
  useLayoutEffect(() => {
    const d = ref.current!, was = document.activeElement as HTMLElement | null;
    if (!d.open) d.showModal();
    // The reader starts at the text, not at the way out.
    d.querySelector<HTMLElement>('[data-focus], .sheet-body')?.focus({ preventScroll: true });
    const off = overlay(() => done.current());
    return () => { off(); if (d.open) d.close(); was?.isConnected && was.focus({ preventScroll: true }); };
  }, []);
  return (
    <dialog ref={ref} class={cx('sheet', cls, bare && 'bare')} aria-label={title} onCancel={(e) => { e.preventDefault(); onClose(); }} onClick={(e) => { if (e.target === ref.current) onClose(); }}>
      <div class="sheet-page">
        <div class="sheet-head">{!bare && <h2>{title}</h2>}<Btn kind="plain" cls="close" onClick={onClose} aria-label={`Close ${title}`}>Close</Btn></div>
        <div class="sheet-body" tabIndex={-1}>{children}</div>
        {foot && <div class="sheet-foot">{foot}</div>}
      </div>
    </dialog>
  );
}

/* ----------------------------------------------------------------- numbers */

/** HP, AV, SPD, and so on: the black bar of the bestiary. */
export function StatBar({ cells, long }: { cells: [label: string, value: ComponentChildren][]; /** Holds sums, and not only numbers: one under the other where the page is narrow. */ long?: boolean }) {
  return <div class={cx('statbar', long && 'long')}><dl style={{ '--n': cells.length } as CSSProperties}>{cells.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl><Brush kind="stat" /></div>;
}
/** AP as lozenges: full, held for a Reaction, or spent. */
export function Pips({ n, of, held = 0, label = 'AP' }: { n: number; of: number; held?: number; label?: string }) {
  const top = Math.max(of, n);
  return (
    <span class="pips" role="img" aria-label={`${n} of ${of} ${label}${held ? `, ${held} held` : ''}`}>
      {Array.from({ length: top }, (_, i) => <svg key={i} aria-hidden="true" viewBox="-0.5 -0.5 7 7" class={i < n - held ? 'full' : i < n ? 'held' : 'spent'}><path d="M3 0L6 3L3 6L0 3Z" />{i >= n - held && i < n && <path class="half" d="M3 0L3 6L0 3Z" />}</svg>)}
    </span>
  );
}
/** HP as a ruler: black for what is left, hatched for Temporary HP. The number always stands beside it. */
export function Ruler({ hp, max, thp = 0 }: { hp: number; max: number; thp?: number }) {
  const all = Math.max(max, hp + thp) || 1;
  return <span class="ruler" aria-hidden="true"><i style={{ width: `${(hp / all) * 100}%` }} />{thp > 0 && <i class="thp" style={{ width: `${(thp / all) * 100}%` }} />}</span>;
}
/** One rolled die. Kept dice are black, and a die that was dropped is struck through. */
export const Die = ({ d, r, kept = true, was, word }: { d: number; r: number; kept?: boolean; was?: number; word?: string }) => (
  <span class={cx('die', !kept && 'dropped', r === d && kept && 'top')}><small>d{d}</small><b>{was !== undefined && was !== r ? <><s>{was}</s> {r}</> : r}</b>{word && <em>{word}</em>}</span>
);
/** A chance in words. It is a sum of many small ones, so what is certain may come out a hair under 1. */
export { pct } from './reckon.ts';
export const inches = (half: number): string => `${Number.isInteger(half / 2) ? half / 2 : (half / 2).toFixed(1)}"`;
/** Coins, as the book sets them: the number, then the long-cross penny. */
export const Coins = ({ n }: { n: number | string }) => <span class="coins">{n}<Mark id="MARK-COIN" /><span class="sr">c</span></span>;

/** Letters in the longest word of these names: style.css sets a row of names so that this word stays whole. */
export const longest = (names: readonly string[]): number => Math.max(1, ...names.flatMap((n) => n.split(/[\s-]+/).map((w) => w.length)));
