// The Grand Hall as a shop: for whom, what it would change, and one press to buy it, hand it over, and put it on. The price list and the reasons come from the engine.
import type { ComponentChildren, CSSProperties } from 'preact';
import { useMemo, useState } from 'preact/hooks';
import { lotOf, stock, type Campaign, type Gear, type Option } from '../../campaign/index.ts';
import { handTo, wantOf } from '../../game/town.ts';
import { offers, outfit, sensible, type Offer } from '../../game/roster.ts';
import { itemId } from '../../scenarios/data.ts';
import { itemName } from '../../setup/create.ts';
import { arsenal, mean } from '../arms.ts';
import { Page } from '../app.tsx';
import { db, entry, textOf } from '../book.ts';
import { show } from '../card.tsx';
import { Btn, Check, Coins, cx, Face, Label, longest, Tabs } from '../kit.tsx';
import { Quality, sideNow, sideOf, tells } from '../goods.tsx';
import { Find, finds, useScale, Versus, Weigh, type Side } from '../versus.tsx';
import { KINDS } from '../maker.tsx';
import { Rich } from '../rich.tsx';
import { press, Purse, settle, Strip } from './errand.tsx';
import { camp, faceFor, Money, to, word } from './parts.tsx';

const ACT = 'town.buy-and-sell-goods', ALL: [string, RegExp][] = [...KINDS, ['Special items', /^(itm|trinket|oddity)\./]];
interface Row extends Offer { id: string; opt: Option }
export function Shop({ c, at }: { c: Campaign; at?: string }) {
  const s = camp.value!, p = c.parties[0], book = db.value!, [who, setWho] = useState(p.heroes.some((m) => m.hero.id === at) ? at! : p.heroes[0]?.hero.id ?? ''), [side, setSide] = useState<'buy' | 'sell'>(at === 'sell' ? 'sell' : 'buy');
  const ask = useMemo(() => s.look([ACT]).state.ask, [c]), m = p.heroes.find((x) => x.hero.id === who), due = ask?.options.find((o) => o.id === 'commission');
  const rows = useMemo((): Row[] => {
    if (!ask || !m) return [];
    const by = new Map(ask.options.map((o) => [o.id, o])), l = stock(p.town!.apl).filter((w) => w.how === 'market' && by.has(`buy:${itemId(w.item)}`) && !book.weapons.find(w.item.e)?.of), goods = l.map((w) => ({ it: { ...structuredClone(w.item), q: lotOf(w.item.e) }, name: itemName(book, w.item), price: w.cost!, tier: w.tier }));
    return offers(book, m.hero, wantOf(book, m.hero), Infinity, goods).map((o, i) => { const id = itemId(l[i].item), opt = by.get(`buy:${id}`)!; return { ...o, id, opt, ...(opt.no ? { no: opt.no } : {}) }; });
  }, [c, who]);
  return (
    <div class="muster">
      <Page title="Buy and Sell" arms={11} wide>
        <Purse c={c} />
        <Tabs label="Buy or sell" value={side} tabs={[{ id: 'buy', name: 'Buy' }, { id: 'sell', name: 'Sell' }]} onChange={setSide} />
        {due && <div class="due"><p><b>{due.label}</b>{due.no && <small class="why"><Money t={due.no} /></small>}</p><Btn no={due.no} onClick={() => { if (due.no) word.value = { text: due.no, bad: true }; else press(ACT, 'commission'); }}><Money t={`Pay ${due.note}`} /></Btn></div>}
        {side === 'buy' ? <>
          <Label>For whom?</Label>
          <div class="troop camp-troop for-whom" style={{ '--l': longest(p.heroes.map((x) => x.hero.name)) } as CSSProperties} role="radiogroup" aria-label="For whom?">{p.heroes.map((x) => <button key={x.hero.id} type="button" role="radio" aria-checked={x.hero.id === who} class={cx(x.hero.id === who && 'on')} onClick={() => setWho(x.hero.id)}><Face of={faceFor(x.hero)} name={x.hero.name} /><b>{x.hero.name}</b></button>)}</div>
          {m && <Wares rows={rows} m={m} />}
        </> : <Sales c={c} l={ask?.options.filter((o) => o.id.startsWith('sell:')) ?? []} />}
      </Page>
      <Strip />
      <footer class="page-foot">{side === 'sell' && <Btn onClick={() => to('go/do/town.appraise-and-fence')}>Two at 70%</Btn>}<Btn kind="main" onClick={() => to('go')}>Back to Town</Btn></footer>
    </div>
  );
}
function Wares({ rows, m }: { rows: Row[]; m: Campaign['parties'][0]['heroes'][0] }) {
  const book = db.value!, h = m.hero, [dear, set] = useState(false), [kind, open] = useState<string | null>(null), [find, setFind] = useState(''), [better, setBetter] = useState(false), scale = useScale(), words = find.trim();
  const of = useMemo(() => arsenal(book, h, rows.filter((o) => !o.unfit && o.good.it.e.startsWith('wpn.')).map((o) => o.good.it)), [rows]), held = h.items.find((x) => x.slot === 'both' || x.slot === 'main'), now = useMemo(() => (held ? mean(of(held, held.slot === 'both')) : 0), [of]), good = useMemo(() => sensible(rows, h) as Row[], [rows]);
  const seen = rows.filter((o) => (dear || (!o.no && !o.unfit)) && (!better || (o.worn && o.v > 0.5))), hand = (o: Row): boolean => /^(wpn|arm|shd)\./.test(o.good.it.e);
  const buy = (o: Row): void => {
    if (o.no) { word.value = { text: o.no, bad: true }; return; }
    const slot = o.worn ? outfit(book, { ...h, items: [...h.items.map((x) => ({ ...x })), structuredClone(o.good.it)] }, wantOf(book, h)).items.find((x) => x.slot && itemId(x) === o.id)?.slot : undefined;
    press(ACT, `buy:${o.id}`, handTo(o.id, h.id, slot));
  };
  const row = (o: Row): ComponentChildren => { const e = entry(o.good.it.e)?.e, why = tells(book, h, wantOf(book, h), o, of, now); return (
    <li key={o.id} class={cx('good', (o.no || o.unfit) && 'no')}>
      <button type="button" class="good-name" onClick={() => show(o.good.it.e)}><b>{o.good.name}{o.good.it.q > 1 ? ` × ${o.good.it.q}` : ''}</b>{why && <small>{why}</small>}{o.no && <small class="why"><Money t={o.no} /></small>}</button>
      <Weigh v={scale} id={o.id} name={o.good.name} />{!hand(o) && e?.effect && <p><Rich text={e.effect} /></p>}<Quality it={o.good.it} />
      <Btn small no={o.no} onClick={() => buy(o)} aria-label={`Buy ${o.good.name} for ${o.good.price} coins, for ${h.name}`}>Buy <Coins n={o.good.price} /></Btn>
    </li>); };
  const hits = words ? seen.filter((o) => finds(words, o.good.name, entry(o.good.it.e)?.e.effect, textOf(entry(o.good.it.e)?.e))) : [];
  const side = (id: string): Side | null => { const o = rows.find((x) => x.id === id); return o ? sideOf(book, h, wantOf(book, h), o, of, id, { label: <>Buy <Coins n={o.good.price} /></>, ...(o.no ? { no: o.no } : {}), go: () => buy(o) }) : null; };
  return <>
    {good.length > 0 && !words && <><Label>Sensible for {h.name}</Label><ul class="goods">{good.map(row)}</ul></>}
    <Label>The market</Label>
    <div class="narrow"><Find value={find} onInput={setFind} /><Check on={better} onChange={setBetter}>Only what is better than what {h.name} has</Check><Check on={dear} onChange={set}>Show what is too dear or cannot be equipped</Check></div>
    {words ? hits.length ? <ul class="goods">{hits.slice(0, 40).map(row)}</ul> : <p class="quiet">Nothing here has these words.</p>
      : ALL.map(([n, re]) => { const l = seen.filter((o) => re.test(o.good.it.e)); return l.length ? <details key={n} class="more-of" open={kind === n} onToggle={(e) => { const is = (e.currentTarget as HTMLDetailsElement).open; if (is) open(n); else if (kind === n) open(null); }}><summary>{n} ({l.length})</summary>{kind === n && <ul class="goods">{[...l].sort((a, b) => b.v - a.v || a.good.price - b.good.price).map(row)}</ul>}</details> : null; })}
    {!words && !seen.length && <p class="quiet">Nothing for sale is better than what {h.name} has.</p>}
    <Versus v={scale} of={side} now={sideNow(book, h, of, scale.l[0]?.slice(0, 3) ?? '')} />
  </>;
}
/** What the party could part with: finds first, then Storage, and last what somebody has in use. */
function Sales({ c, l }: { c: Campaign; l: Option[] }) {
  const p = c.parties[0], book = db.value!, of = (o: Option): { at: string; it?: Gear } => { const [, at, i] = o.id.split(':'); return { at, it: (at === 'storage' ? p.storage : p.heroes.find((m) => m.hero.id === at)?.hero.items as Gear[] | undefined)?.[Number(i)] }; };
  const all = l.map((o) => ({ o, ...of(o) })).filter((x) => x.it), rank = (x: (typeof all)[number]): number => (x.at === 'storage' ? 0 : x.it!.slot ? 2 : 1), pairs = p.goods.filter((g, i) => g.pair && p.goods.findIndex((y) => y.ent === g.ent) === i && p.goods.filter((y) => y.ent === g.ent).length > 1);
  return <>
    {p.goods.length > 0 && <><Label>Finds</Label><ul class="goods">
      {p.goods.map((g) => <li key={g.id} class={cx('good', !g.n && 'no')}><button type="button" class="good-name" onClick={() => show(g.ent)}><b>{g.name}</b>{!g.n && <small class="why">Nobody buys one alone.</small>}</button><Btn small no={g.n ? undefined : 'Nobody buys one alone.'} onClick={() => { if (g.n) settle([{ order: 'sell', id: g.id }]); }} aria-label={`Sell ${g.name} for ${g.n} coins`}>Sell <Coins n={g.n} /></Btn></li>)}
      {pairs.map((g) => { const two = p.goods.filter((y) => y.ent === g.ent).slice(0, 2), n = two[0].n + two[1].n + (two[1].pair ?? g.pair!); return <li key={`p${g.id}`} class="good"><button type="button" class="good-name" onClick={() => show(g.ent)}><b>Two of them: {g.name}</b><small>Worth more together.</small></button><Btn small onClick={() => settle([{ order: 'sell', id: two[1].id, pair: 1 }])} aria-label={`Sell two ${g.name} for ${n} coins`}>Sell <Coins n={n} /></Btn></li>; })}
    </ul></>}
    <Label>At half its value</Label>
    {all.length ? <ul class="goods">{[...all].sort((a, b) => rank(a) - rank(b)).map(({ o, at, it }) => <li key={o.id} class={cx('good', o.no && 'no')}><button type="button" class="good-name" onClick={() => show(it!.e)}><b>{it!.q > 1 ? `${it!.q} × ` : ''}{itemName(book, it!)}</b><small>{at === 'storage' ? 'In Storage.' : `${p.heroes.find((m) => m.hero.id === at)?.hero.name}${it!.slot ? ' has it in use.' : ' carries it.'}`}{it!.q > lotOf(it!.e) ? (lotOf(it!.e) > 1 ? ' One set of three is sold at a time.' : ' One is sold at a time.') : ''}</small>{o.no && <small class="why">{o.no}</small>}</button><Btn small no={o.no} onClick={() => { if (o.no) word.value = { text: o.no, bad: true }; else press(ACT, o.id); }} aria-label={`Sell ${itemName(book, it!)} for ${o.note?.replace(/c$/, '')} coins`}><Money t={`Sell ${o.note}`} /></Btn></li>)}</ul> : <p class="quiet">The party has nothing that anybody would buy.</p>}
  </>;
}
