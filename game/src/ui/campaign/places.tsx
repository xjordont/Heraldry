// The places of the Town, and the people and rooms behind them. Every action stands with what it does, what it costs, and why it is not possible now,
// and whoever it is about stands under it, so that one press does it.
import type { ComponentChildren } from 'preact';
import { useMemo, useState } from 'preact/hooks';
import { rumours, type Campaign, type Option, type Order } from '../../campaign/index.ts';
import { hireList, HIRELINGS_MAX, hirelingLimit } from '../../setup/advance.ts';
import { sheet } from '../../setup/create.ts';
import { Page } from '../app.tsx';
import { artFor } from '../assets.ts';
import { db, entry, flavourOf, nameOf } from '../book.ts';
import { show } from '../card.tsx';
import { Band, Btn, Coins, cx, Face, Label, Picture, Pips } from '../kit.tsx';
import { Rich } from '../rich.tsx';
import { back } from '../route.ts';
import { Cheaper, Raise } from './means.tsx';
import { press, Purse, settle, Strip } from './errand.tsx';
import { suits } from './words.ts';
import { camp, does, faceFor, HeroLine, injuriesOf, kin, many, Memorial, Money, Said, to, word, Wounds } from './parts.tsx';

/** The picture of each place. */
export const ART: Record<string, string> = {
  'the-grand-hall': 'ART-END-ITEM-AVAILABILITY', 'the-chapel': 'ART-END-DIVINE-PRAYERS', 'the-arcane-spire': 'ART-CAM-THE-ARCANUM', 'the-training-grounds': 'ART-END-HERO-ADVANCEMENT', 'the-ironworks': 'ART-ITE-7-8-MELEE-WEAPONS', 'the-guild-of-keys': 'ART-END-READING-A-SCENARIO-BEFORE-SETUP',
  stronghold: 'ART-CAM-11-1-CAMPAIGN-OVERVIEW', hirelings: 'ART-END-HIRELINGS', heroes: 'ART-END-LEGENDARY-VETERANS', gear: 'ART-END-EQUIPMENT-OVERVIEW',
};
const options = (c: Campaign): Option[] => c.ask?.options ?? [];
/** Shell of a page of the Town. */
export function Spot({ title, art, c, children, foot }: { title: string; art?: string; c: Campaign; children: ComponentChildren; foot?: ComponentChildren }) {
  return <div class="muster"><Page title={title} arms={11} onBack={back} wide><div class="spot">{art && <Picture id={art} cls="entry-art scenario spot-art" alt="" eager />}<div class="spot-body"><Purse c={c} />{children}</div></div></Page><Strip /><footer class="page-foot">{foot ?? <Btn kind="main" onClick={() => to('go')}>Back to Town</Btn>}</footer></div>;
}
const costOf = (e: Record<string, any> | undefined): string => String(e?.cost?.raw ?? '').replace(/^pay /, '');
/** The head of an action: its name, its TAP, its price, and what it does in the words of the book. */
export function Act({ id, no, children, cost }: { id: string; no?: string; cost?: string; children?: ComponentChildren }) {
  const e = entry(id)?.e, tap = id.startsWith('comp.') ? 1 : Number(e?.tap ?? 0), price = cost ?? costOf(e), solo = camp.value?.c.value.mode === 'solo', full = suits(id, String(e?.effect ?? ''), solo), text = full.length > 330 && id !== 'town.map-room' ? does(id, 190) : full;
  return (
    <section class={cx('act', no && 'no')} aria-label={nameOf(id)}>
      <header><h3>{nameOf(id)}</h3>{tap > 0 ? <Pips n={tap} of={tap} label="TAP" /> : <small>No TAP</small>}</header>
      <p><Rich text={text} />{price && !/the difference/.test(price) && !full.includes(`**${price}**`) && !full.includes('Cost:') && <> <span class="price"><Money t={price.charAt(0).toUpperCase() + price.slice(1)} />.</span></>} {text !== full && <button type="button" class="inline-item" onClick={() => show(id)}>All of it</button>}</p>
      {no && <p class="why"><Money t={no} /></p>}
      {children}
    </section>
  );
}

/* ------------------------------------------------------------- the six locations */

/** Those whom an action could be about, each with a price and a reason. One press does it. */
function Whom({ act, c }: { act: string; c: Campaign }) {
  const s = camp.value!, ask = useMemo(() => s.look([act]).state.ask, [c, act]), p = c.parties[0], dead = act === 'town.resurrection', [rest, setRest] = useState(false);
  if (!ask || ask.at === 'town.act') return null;
  const able = ask.options.filter((o) => !o.no), not = ask.options.filter((o) => o.no), here = `go/${entry(act)?.e.at}`;
  const row = (o: Option): ComponentChildren => {
    const [who] = o.id.split('|'), m = p.heroes.find((x) => x.hero.id === who), x = p.dead.find((y) => y.m.hero.id === who);
    if (dead && x) return <li key={o.id} class="raise"><Memorial x={x} />{<Btn no={o.no} onClick={() => { if (o.no) word.value = { text: o.no, bad: true }; else press(act, o.id, [], here); }}><Money t={`Bring back ${x.m.hero.name}${o.note ? `: ${/(\d+c)$/.exec(o.note)?.[1] ?? o.note}` : ''}`} /></Btn>}{o.no && (/^It costs/.test(o.no) ? <Raise c={c} name={x.m.hero.name} price={Number(/(\d+)c/.exec(o.no)![1])} /> : <p class="why"><Money t={o.no} /></p>)}</li>;
    return m ? <HeroLine key={o.id} m={m} no={o.no} note={<><Money t={`${o.id.includes('|') ? `${nameOf(o.ent)}${o.note ? ', ' : ''}` : ''}${o.note ?? ''}`} />{o.id.includes('|') && o.ent && <span class="harm"><Rich text={does(o.ent, 300)} links={false} /></span>}</>} onClick={() => { if (o.no) word.value = { text: o.no, bad: true }; else press(act, o.id, [], here); }} /> : null;
  };
  return <><ul class="roster whom">{able.map(row)}{(rest || !able.length || dead) && not.map(row)}</ul>{!rest && !dead && able.length > 0 && not.length > 0 && <button type="button" class="inline-item more-who" onClick={() => setRest(true)}>And why not the {not.length === 1 ? 'other one' : `other ${not.length}`}</button>}</>;
}
/** Actions that have a page of their own, or need no choice at all. */
const LONG: Record<string, string> = { 'town.buy-and-sell-goods': 'To the market', 'town.commission-rare-item': 'Choose an item', 'town.appraise-and-fence': 'Choose what to sell', 'town.masterwork-upgrade': 'Choose an item' };
export function Place({ c, slug }: { c: Campaign; slug: string }) {
  const s = camp.value!, loc = db.value!.campaignTables.locations.find((x) => x.slug === slug)!, news = slug === 'the-grand-hall' ? rumours(c, 0) : [], foe = c.parties[1], p0 = c.parties[0];
  return (
    <Spot title={loc.name} art={ART[slug]} c={c}>
      <Said t={loc.text} />
      <Cheaper c={c} slug={slug} />
      {loc.actions.map((id) => { const no = options(c).find((o) => o.id === id)?.no; return (
        <Act key={id} id={id} no={no}>
          {no ? null : id === 'town.buy-and-sell-goods' ? <div class="row"><Btn onClick={() => to('go/shop')}>Buy</Btn><Btn onClick={() => to('go/shop/sell')}>Sell</Btn></div> : LONG[id] ? <Btn onClick={() => to(`go/do/${id}`)}>{LONG[id]}</Btn>
            : id === 'town.recruit-hero' ? <Btn onClick={() => { const x = s.errand([{ a: id }]); if (x.done && !x.path.some((y) => y.self)) settle([id], 'go'); else to(`go/do/${id}`); }}>Create a recruit</Btn>
              : id === 'town.accept-contract' || id === 'town.map-room' ? <Btn onClick={() => { const x = s.errand([{ a: id }]); if (x.done) settle(x.path.map((y) => y.a)); }}>{id === 'town.map-room' ? 'Study the maps' : 'Accept a contract'}</Btn> : <Whom act={id} c={c} />}
          {id === 'town.accept-contract' && <p class="quiet">Once the next adventure is known, a d6 names one of three terms. If the party meets it, and at least 1 Hero comes out, the Aftermath pays <Coins n={5} /> for each point of APL: <Coins n={5 * Math.max(1, p0.town?.apl ?? 1)} /> at the APL of now.</p>}
          {id === 'town.accept-contract' && <details class="more-of"><summary>The three terms</summary><ul class="lines-of">{((entry(id)?.e.terms ?? []) as { name: string; text?: string; effect?: string }[]).map((t) => <li key={t.name} class="opt-line"><div class="line-body"><p><b>{t.name}.</b> <Rich text={t.text ?? t.effect ?? ''} /></p></div></li>)}</ul></details>}
        </Act>); })}
      {foe && news.length > 0 && <><Band title={`Talk of ${foe.name}`} />{news.map((x, i) => { const m = [...foe.heroes, ...foe.dead.map((d) => d.m), ...foe.graves.map((d) => d.m)].find((y) => y.hero.id === x.hero); return <div key={i} class="talk">{x.k !== 'standing' && (m ? <Face of={faceFor(m.hero)} name={m.hero.name} side={1} /> : x.ent && artFor(x.ent) ? <Picture id={artFor(x.ent)} alt="" /> : null)}<p class="rumour"><Money t={x.text} /></p></div>; })}</>}
    </Spot>
  );
}

/* --------------------------------------------------------------- the Stronghold */

export function Stronghold({ c }: { c: Campaign }) {
  const s = camp.value!, p = c.parties[0], book = db.value!, own = new Set(p.comps), l = book.components.all, veteran = (id: string) => book.veterans.all.find((v) => v.component === id), free = p.vets.filter((v) => !v.comp), opt = (id: string) => options(c).find((o) => o.id === id), price = options(c).find((o) => o.id.startsWith('comp.')), any = price && !price.no;
  const room = (id: string): ComponentChildren => { const e = entry(id)!.e, o = opt(id), has = own.has(id), v = veteran(id), posted = p.vets.find((x) => x.comp === id); return (
    <li key={id} class={cx('room', has && 'built', !has && o?.no && 'no')}>
      <button type="button" class="room-art" onClick={() => show(id)} aria-label={`Card: ${e.name}`}><Picture id={artFor(id)} alt="" /></button>
      <div><h3>{e.name}</h3>{has && <p class="built-word">Built</p>}{has && flavourOf(e) && <p class="flavour small">{flavourOf(e)}</p>}<p><Rich text={String(e.benefit ?? does(id, 400))} /></p>
        {v && <p class="quiet"><b>{posted ? `${posted.name}, ${v.name}` : `With a Legendary Veteran, ${v.name}`}:</b> <Rich text={String(v.benefit)} /></p>}
        {!has && o && (any ? <Btn onClick={() => { const x = s.errand([{ a: id }]); if (x.done && !x.path.some((y) => y.self)) settle([id], 'go/stronghold'); else to(`go/do/${id}`); }} aria-label={`Build ${e.name}`}><Money t={`Build: ${o.note?.replace(/^1 TAP, /, '')}`} /></Btn> : null)}
        {has && !posted && free.map((x) => { const y: Order = { order: 'assign', hero: x.id, comp: id }, no = s.no(y); return <div key={x.id}><Btn small no={no ?? undefined} onClick={() => { if (no) word.value = { text: no, bad: true }; else settle([y]); }}>Post {x.name} here</Btn>{no && <p class="why">{no}</p>}</div>; })}
      </div>
    </li>); };
  return (
    <Spot title="The Stronghold" art={ART.stronghold} c={c}>
      <p class="lede">{own.size} of 5 Components stand.{price && <> The next one costs <Money t={price.note?.replace(/^1 TAP, /, '') ?? ''} /> and 1 TAP. One can be built in a Town Phase.</>}</p>
      {price?.no && <p class="why"><Money t={price.no} /></p>}
      {free.length > 0 && <p class="quiet">A Legendary Veteran serves at one Component, for good. It takes no TAP.</p>}
      <ul class="room-list">{[...l].sort((a, b) => Number(own.has(b.id)) - Number(own.has(a.id))).map((x) => room(x.id))}</ul>
    </Spot>
  );
}

/* ---------------------------------------------------------- Hirelings and Heroes */

export function Hirelings({ c }: { c: Campaign }) {
  const s = camp.value!, p = c.parties[0], book = db.value!, gate = options(c).find((o) => o.id === 'hire'), ask = useMemo(() => (gate?.no ? null : s.look(['hire']).state.ask), [c]), l = hireList(book), limit = hirelingLimit(book, Math.max(1, Math.min(4, p.heroes.length)));
  const able = (min: number): string[] => p.heroes.filter((m) => sheet(book, m.hero).ab[3] >= min).map((m) => m.hero.name);
  const row = (x: (typeof l)[number]): ComponentChildren => { const e: Record<string, any> = entry(x.id)?.e ?? {}, o = ask?.options.find((y) => y.id === x.id), no = o?.no ?? gate?.no, who = able(x.minSpi); return (
    <li key={x.id} class={cx('good hire', no && 'no')}>
      <button type="button" class="good-name" onClick={() => show(x.id)}><b>{x.name}</b><small>{e.hp} HP, AV {e.av ?? 0}, Speed {e.spd}"{e.attack ? `, ${typeof e.attack === 'string' ? e.attack : e.attack.raw ?? ''}`.replace(/, $/, '') : ''}</small><small>{who.length ? `Min SPI ${x.minSpi}: ${who.slice(0, 3).join(', ')} can command them.` : `Min SPI ${x.minSpi}: nobody can command them now.`}</small></button>
      {e.special && !/^None\.?$/.test(String(e.special)) && <p><Rich text={String(e.special)} /></p>}
      <Btn small no={no} onClick={() => { if (no) word.value = { text: no, bad: true }; else { const y = s.errand([{ a: 'hire' }, { a: x.id }]); if (y.done && !y.path.some((z) => z.self)) settle(['hire', x.id]); else to(`go/do/hire/${x.id}`); } }} aria-label={`Hire ${x.name} for ${x.cost} coins`}>Hire <Coins n={x.cost} /></Btn>
    </li>); };
  return (
    <Spot title="Hirelings" art={ART.hirelings} c={c}>
      <p class="lede">{p.hirelings.length} of {HIRELINGS_MAX} on the Stronghold roster. {p.heroes.length > 0 && `A party of ${Math.min(4, p.heroes.length)} takes up to ${limit.max} on an adventure, and one Hero commands up to ${limit.perHero}.`} Recruiting takes 1 TAP.</p>
      {gate?.no && <p class="why"><Money t={gate.no} /></p>}
      {p.hirelings.length > 0 && <><Label>In your service</Label><ul class="goods">{p.hirelings.map((x) => <li key={x.id} class="good"><button type="button" class="good-name" onClick={() => show(x.entry)}><b>{x.name}</b><small>{nameOf(x.entry)}</small></button><Btn small kind="plain" onClick={() => settle([{ order: 'dismiss', id: x.id }])} aria-label={`Dismiss ${x.name}. Nothing is paid back`}>Dismiss</Btn></li>)}</ul></>}
      <Label>Hirelings</Label><ul class="goods hands">{l.filter((x) => x.kind === 'specialist').map(row)}</ul>
      <Label>Animal Companions</Label><ul class="goods hands">{l.filter((x) => x.kind === 'companion').map(row)}</ul>
    </Spot>
  );
}
export function Heroes({ c }: { c: Campaign }) {
  const s = camp.value!, p = c.parties[0], book = db.value!, [who, ask] = useState('');
  return (
    <Spot title="Heroes" art={ART.heroes} c={c}>
      <p class="lede">{p.heroes.length} of 8 on the Roster. One of them may retire in a Town Phase: the party gains Coins, and keeps everything that they carry. At Level 10 they become a Legendary Veteran, who can serve in the Stronghold.</p>
      <ul class="roster">{p.heroes.map((m) => { const h = m.hero, o: Order = { order: 'retire', hero: h.id }, no = s.no(o), pay = book.campaignTables.retirement.find((x) => x.level === h.lvl)?.coins ?? 0; return (
        <HeroLine key={h.id} m={m} leader={p.leader === h.id} note={no ? <Money t={no} /> : undefined} onClick={() => to(`hero/${h.id}`)}>
          {!no && who !== h.id && <button type="button" class="card-link" onClick={() => ask(h.id)} aria-label={`Retire ${h.name}`}>Retire</button>}
          {who === h.id && <div class="sure panel" role="group" aria-label={`Retire ${h.name}?`}><p><b>Retire {h.name}, {kin(h)}?</b> The Treasury gains <Coins n={pay} />, and Storage everything they carry. They leave the Roster for good.{h.lvl >= 10 ? ' They become a Legendary Veteran, and can take a post from the next Town Phase on.' : ''}</p><div class="row"><Btn small onClick={() => ask('')}>Keep them</Btn><Btn small kind="main" onClick={() => { if (settle([o])) ask(''); }}>Retire: gain <Coins n={pay} /></Btn></div></div>}
        </HeroLine>); })}</ul>
      {p.heroes.some((m) => m.hero.wounds || m.hero.injuries.length) && <><Label>Who needs care</Label>{p.heroes.filter((m) => m.hero.wounds || m.hero.injuries.length).map((m) => <p key={m.hero.id} class="wound-line">{m.hero.wounds > 0 && <Wounds n={m.hero.wounds} />}<span><b>{m.hero.name}</b>: {[m.hero.wounds ? many(m.hero.wounds, 'Wound') : '', ...injuriesOf(m.hero).map((x) => x.name)].filter(Boolean).join(', ')}.</span></p>)}</>}
      {p.vets.length > 0 && <><Label>Legendary Veterans</Label>{p.vets.map((v) => <p key={v.id}><b>{v.name}</b>{v.comp ? `, at ${nameOf(v.comp)}.` : v.made >= c.n ? ' can take a post from the next Town Phase on.' : ' waits for a post.'} {!v.comp && v.made < c.n && <button type="button" class="inline-item" onClick={() => to('go/stronghold')}>Choose a post</button>}</p>)}</>}
      {p.retired.length > 0 && <><Label>Retired</Label>{p.retired.map((x) => <p key={x.hero.id}><b>{x.hero.name}</b>, Level {x.hero.lvl}, after adventure {x.adv}.</p>)}</>}
    </Spot>
  );
}
