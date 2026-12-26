// The measurements that every screen has to pass. shell.ts, campaign.ts, and heroes.ts share them.
import type { Page } from 'playwright';

/** What no screen may do, whatever it shows. */
export const audit = (p: Page): Promise<{ lost: string[]; wide: number; tall: number; small: string[]; cut: string[]; nameless: string[]; faint: string[]; twice: string[] }> => p.evaluate(() => {
  const root = document.documentElement, seen = (e: Element): boolean => { const r = e.getBoundingClientRect(), s = getComputedStyle(e); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.opacity !== '0' && !e.closest('.sr, .mirror:not(.on)'); };
  const say = (e: Element): string => `${e.tagName.toLowerCase()}.${String((e as HTMLElement).className).split(' ')[0]} "${(e.getAttribute('aria-label') ?? e.textContent ?? '').trim().slice(0, 30)}"`;
  const controls = [...document.querySelectorAll('button, input, select, summary, [role=tab]')].filter(seen);
  const small = controls.filter((e) => {
    if (e.closest('p, li > .rich, .quiet')) return false;
    // A pseudo-element may make the area to touch larger than what is drawn.
    const r = e.getBoundingClientRect(), more = ['::before', '::after'].map((x) => getComputedStyle(e, x)).filter((x) => x.content !== 'none' && x.position === 'absolute');
    const w = Math.max(r.width, ...more.map((x) => parseFloat(x.width) || 0)), h = Math.max(r.height, ...more.map((x) => parseFloat(x.height) || 0));
    return (w < 43.5 || h < 43.5) && (e as HTMLInputElement).type !== 'file';
  }).map((e) => `${say(e)} ${Math.round(e.getBoundingClientRect().width)}x${Math.round(e.getBoundingClientRect().height)}`);
  // Words that stick out of a button.
  const cut = controls.filter((e) => e.scrollWidth > e.clientWidth + 2 && !/^(INPUT|SELECT)$/.test(e.tagName) && getComputedStyle(e).overflow === 'visible' && !e.closest('.thumbs')).map(say);
  const nameless = controls.filter((e) => !(e.getAttribute('aria-label') || e.textContent?.trim() || (e as HTMLInputElement).labels?.length || e.getAttribute('title'))).map(say);
  // Contrast of every run of text against the nearest ground.
  const rgb = (c: string): number[] => (/rgba?\(([^)]+)\)/.exec(c)?.[1] ?? '').split(/[\s,/]+/).map(Number);
  const lum = (c: number[]): number => { const [r, g, b] = c.map((v) => { const x = v / 255; return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const over = (f: number[], g: number[]): number[] => { const a = f[3] ?? 1; return [0, 1, 2].map((i) => f[i] * a + g[i] * (1 - a)); };
  const ground = (e: Element | null): number[] => { const stack: number[][] = []; for (let x = e; x; x = x.parentElement) { /* A number on a shield or a shape of its own. */ const shape = x === e ? x.parentElement?.querySelector(':scope > svg path') : null, box = shape?.getBoundingClientRect(), t = x.getBoundingClientRect(), c0 = shape && box && t.left + t.width / 2 > box.left && t.left + t.width / 2 < box.right && t.top >= box.top - 4 && t.bottom <= box.bottom + 4 ? rgb(getComputedStyle(shape).fill) : []; if (c0.length >= 3) { stack.push(c0); if ((c0[3] ?? 1) === 1) break; } const c = rgb(getComputedStyle(x).backgroundColor); if (c.length >= 3 && (c[3] ?? 1) > 0) { stack.push(c); if ((c[3] ?? 1) === 1) break; } } return stack.reverse().reduce((g, c) => over(c, g), [252, 250, 245]); };
  const faint = new Set<string>(), walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    const e = n.parentElement!;
    if (!n.nodeValue!.trim() || !seen(e) || e.closest('script, style, [aria-hidden=true], [aria-disabled=true], :disabled, svg')) continue;
    let g = ground(e), f = over(rgb(getComputedStyle(e).color), g);
    // What makes a part of the page paler makes its words paler as well. While it still fades, it is not judged.
    for (let x: Element | null = e; x; x = x.parentElement) { const o = Number(getComputedStyle(x).opacity); if (o < 1 && !x.getAnimations().length) { const back = ground(x.parentElement); f = over([...f, o], back); g = over([...g, o], back); } }
    const [a, b] = [lum(f), lum(g)].sort((x, y) => y - x), ratio = (a + 0.05) / (b + 0.05);
    if (ratio < 4.5) faint.add(`${say(e)} ${ratio.toFixed(2)}`);
  }
  const ids = [...document.querySelectorAll('[id]')].map((e) => e.id);
  const app = document.getElementById('app')!, lost = [app, ...app.children].filter((e) => e.scrollTop > 0 || (e !== app && e.scrollHeight > e.clientHeight + 1 && getComputedStyle(e).overflowY !== 'auto')).map((e) => `${say(e)} ${e.scrollHeight} in ${e.clientHeight}`);
  return { lost, wide: root.scrollWidth - innerWidth, tall: root.scrollHeight - innerHeight, small, cut, nameless, faint: [...faint], twice: ids.filter((x, i) => ids.indexOf(x) !== i) };
});
