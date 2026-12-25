// Typeset blocks of the manuscript, in the book's entry styles: section heads, flavour, labels, stat bars, ledgers, and Powers.
import type { ComponentChildren } from 'preact';
import type { CodexBlock, CodexItem } from '../data/gen.ts';
import { artFor, artMeta } from './assets.ts';
import { headParts, inline, plain } from './inline.ts';
import { Arms, Band, Brush, Coins, cx, Flourish, Label, Lozenge, Num, Picture, Rule, SectionHead, StatBar, Tag } from './kit.tsx';
import { powerOf, type Chapter } from './pages.ts';
import { Rich } from './rich.tsx';

const FLAVOUR = /^\*(?!\*)[\s\S]*[^*]\*$/, LABEL = /^\*\*([^*]+?):?\*\*:?$/, STAT = new Set(['HP', 'AV', 'SPD', 'LVL', 'CV', 'Sz']);
const isRoll = (h: string): boolean => /^\d*d\d+/.test(h);
/** The source prints 'c' for a Coin; the book sets the penny. */
const coin = (x: string): ComponentChildren => (/^\d+c$/.test(x) ? <Coins n={x.slice(0, -1)} /> : <Rich text={x} />);

/** A table of the book. Where the page is too narrow for its columns, each row becomes an entry: its name, then its fields. */
export function Ledger({ b }: { b: Extract<CodexBlock, { t: 'table' }> }) {
  if (b.h.length >= 4 && b.h.every((h) => STAT.has(h)) && b.r.length === 1) return <StatBar cells={b.h.map((h, i) => [h, coin(b.r[0][i])])} />;
  const short = b.h.map((_, i) => b.r.every((r) => plain(r[i] ?? '').length <= 12)), wide = b.h.length > 3 || (b.h.length === 3 && !short[0]);
  const kind = (i: number): string => (isRoll(plain(b.h[i])) ? 'roll' : i === 0 || (i === 1 && isRoll(plain(b.h[0]))) ? 'key' : short[i] ? 'val' : 'txt');
  return (
    <div class={cx('ledger', wide && 'wide')} id={b.id}>
      <table>
        <thead><tr>{b.h.map((h, i) => <th key={i} scope="col" class={kind(i)}>{/\(c\)$/.test(h) ? <>{h.replace(/ ?\(c\)$/, '')} <Coins n="" /></> : plain(h)}</th>)}</tr></thead>
        <tbody>
          {b.r.map((r, j) => <tr key={j}>{r.map((x, i) => <td key={i} class={cx(kind(i), !plain(x) || plain(x) === '-' ? 'none' : null)} data-label={plain(b.h[i]).replace(/ ?\(c\)$/, '')}>{coin(x)}</td>)}</tr>)}
        </tbody>
      </table>
      <Brush kind="foot" />
    </div>
  );
}
const Item = ({ i }: { i: CodexItem }) => (typeof i === 'string' ? <li><Rich text={i} /></li> : <li><Rich text={i.x} /><Blocks list={i.b} /></li>);

/** A Power's name line: '1. Arcane Dart **[1 AP, 0 NRG]**'. */
export const PowerHead = ({ n, name, cost, as = 'h3' }: { n: number | string; name: string; cost: string; as?: 'h2' | 'h3' }) => {
  const H = as as 'h3';
  return <div class="power-head"><Num n={n} /><H>{name}</H><span class="cost">{cost.replace(/, /g, ' · ')}</span></div>;
};
/** 'Range', 'Target', and the like stand on one quiet line; the effect follows as text. */
export function PowerFields({ items }: { items: string[] }) {
  const short: string[] = [], long: string[] = [];
  for (const x of items) (/^\*\*(Range|Target|Area|Area of Effect|Duration|Trigger|Summon)( \([^)]*\))?:\*\*/.test(x) && plain(x).length < 90 && !long.length ? short : long).push(x);
  return (
    <div class="power-body">
      {short.length > 0 && <p class="field-line">{short.map((x, i) => <span key={i}><Rich text={x.replace(/^\*\*([^*]+):\*\*/, '**$1**')} links={false} /></span>)}</p>}
      {long.map((x, i) => <p key={i}><Rich text={x} /></p>)}
    </div>
  );
}

export function Head({ b, ch, art = true }: { b: Extract<CodexBlock, { t: 'h' }>; ch?: Chapter; art?: boolean }) {
  const { num, title, tag } = headParts(b.x), pic = art ? artFor(`#${b.id}`) : undefined, m = pic ? artMeta(pic) : undefined;
  if (b.l === 2) return (
    <header class="opener" id={b.id}>
      <Picture id={pic} alt="" eager />
      {ch && <Arms n={ch.arms} />}
      <p class="opener-label">{ch?.label}</p>
      <h1>{title}</h1>
      <Flourish />
    </header>
  );
  if (b.l === 3) return <SectionHead num={num} title={title} id={b.id} />;
  if (b.l === 4 && num) return <h2 class="sub" id={b.id}><Lozenge /><small>{num}</small>{title}{tag && <span class="cost">{tag}</span>}</h2>;
  if (b.l === 4 && /^Tier \d/.test(title)) return <div class="tier" id={b.id}><Picture id={pic} alt="" /><Band title={title} /></div>;
  const place = m && ['class', 'ancestry', 'background', 'climate', 'bastion', 'stronghold', 'scenario', 'monster', 'hero', 'world'].includes(m.kind);
  const H = (b.l === 4 ? 'h2' : 'h3') as 'h2';
  return (
    <header class={cx('entry-head', place && `of-${m!.kind}`, b.l === 4 && 'large')} id={b.id}>
      {place && <Picture id={pic} alt="" />}
      <div>{tag && <Tag>{tag}</Tag>}<H>{num && <small>{num}</small>}{title}</H></div>
      {(b.l === 4 || m?.kind === 'scenario') && <Brush />}
    </header>
  );
}

export function Blocks({ list, ch, art = true, lead }: { list: CodexBlock[]; ch?: Chapter; art?: boolean; /** The first flavour paragraph opens the page. */ lead?: boolean }) {
  const out: ComponentChildren[] = [];
  for (let i = 0; i < list.length; i++) {
    const b = list[i];
    if (b.t === 'h') out.push(<Head key={b.id} b={b} ch={ch} art={art} />);
    else if (b.t === 'hr') { if (i > 0 && i < list.length - 1 && list[i + 1].t !== 'h') out.push(<Rule key={i} />); }
    else if (b.t === 'q') out.push(<blockquote key={i} class="panel"><p><Rich text={b.x} /></p></blockquote>);
    else if (b.t === 'table') out.push(<Ledger key={b.id} b={b} />);
    else if (b.t === 'p') {
      const label = LABEL.exec(b.x);
      if (FLAVOUR.test(b.x)) out.push(<p key={i} class={cx('flavour', lead && i < 3 && 'lead')}><Rich text={b.x.slice(1, -1)} /></p>);
      else if (label) out.push(<Label key={i} as="h4">{label[1]}</Label>);
      else if (/^\*\*[^*]*Example[^*]*:\*\*/.test(b.x)) out.push(<div key={i} class="panel"><p><Rich text={b.x} /></p></div>);
      else out.push(<p key={i}><Rich text={b.x} /></p>);
    } else {
      const only = powerOf(b), next = list[i + 1];
      if (only) {
        const strings = next?.t === 'ul' && next.i.every((x) => typeof x === 'string');
        out.push(<section key={i} class="power" id={only.id}><PowerHead n={only.n} name={only.name} cost={only.cost} />{strings && <PowerFields items={(next as { i: string[] }).i} />}</section>);
        if (strings) i++;
      } else if (b.t === 'ol') out.push(<ol key={i} start={b.s ?? 1} class="steps">{b.i.map((x, k) => <Item key={k} i={x} />)}</ol>);
      else out.push(<ul key={i}>{b.i.map((x, k) => <Item key={k} i={x} />)}</ul>);
    }
  }
  return <>{out}</>;
}
export const hasBold = (x: string): boolean => inline(x).some((n) => n.k === 'b');
