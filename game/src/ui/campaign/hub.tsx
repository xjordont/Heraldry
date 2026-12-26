// Home: the Stronghold as it grows, the Heroes, the Treasury, and the one button that goes on. Then the pages behind it.
import type { ComponentChildren } from 'preact';
import type { Campaign, Entry } from '../../campaign/index.ts';
import { rumours } from '../../campaign/index.ts';
import { trainingCost } from '../../setup/advance.ts';
import { itemName } from '../../setup/create.ts';
import type { Place } from '../../game/campaign.ts';
import { fallen, ledger, linesOf } from '../../game/tale.ts';
import { LEVEL, STYLE } from '../../game/brief.ts';
import { Page, trouble } from '../app.tsx';
import { artFor } from '../assets.ts';
import { db, nameOf } from '../book.ts';
import { show } from '../card.tsx';
import { Band, Brush, Btn, Coins, cx, Label, Picture, StatBar } from '../kit.tsx';
import { Rich } from '../rich.tsx';
import { back } from '../route.ts';
import { fight } from './open.ts';
import { camp, CLIMATE, does, HeroLine, injuriesOf, Line, many, Memorial, Money, nextCost, Said, opening, to, Troop, Word, Wounds } from './parts.tsx';
import { Record as HeroRecord } from './make.tsx';

const NEXT: Record<Place, string> = { make: 'Create the Heroes', outfit: 'Make ready', road: 'On the road', brief: 'To the battle', battle: 'Back to the battle', fought: 'Back to the battle', home: 'The Aftermath', town: 'To Town', wait: 'See who is asked', over: 'How it ended' };
export const forward = (): void => { const s = camp.peek()!, p = s.place.peek(); if (p === 'battle' || p === 'fought') void fight(); else to('go'); };
/** Rooms of the Stronghold: those that stand, with their pictures, and those that can still be built. */
export function Rooms({ comps, n, all }: { comps: readonly string[]; /** The price of the next one. Left out when nothing more will be built. */ n?: number; all?: boolean }) {
  const own = [...new Set(comps)], rest = (db.value?.components.all ?? []).filter((x) => !own.includes(x.id));
  return (
    <>
      <ul class="rooms" aria-label="The Stronghold">
        {own.map((id, i) => <li key={id} class="built"><button type="button" onClick={() => show(id)}><Picture id={artFor(id)} alt="" /><span><small>{i + 1}</small><b>{nameOf(id)}</b></span></button></li>)}
        {Array.from({ length: Math.max(0, 5 - own.length) }, (_, i) => <li key={`e${i}`} class="empty"><div><small>{own.length + i + 1}</small>{i === 0 && n !== undefined ? <b>Next: <Coins n={n} /></b> : <b>Not built</b>}</div></li>)}
      </ul>
      {all && rest.length > 0 && <details class="scn"><summary>What can still be built</summary><div class="lines">{rest.map((x) => <button key={x.id} type="button" class="gear" onClick={() => show(x.id)}><b>{x.name}</b><span class="quiet"><Rich text={does(x.id, 90)} links={false} /></span></button>)}</div></details>}
    </>
  );
}
export function Hub({ c }: { c: Campaign }) {
  const s = camp.value!, p = c.parties[0], place = s.place.value, own = new Set(p.comps).size, next = nextCost(c), rival = c.parties[1], hurt = p.heroes.filter((m) => m.hero.wounds > 0 || m.hero.injuries.length), dead = fallen(c), news = rival ? rumours(c, 0) : [];
  const where = place === 'brief' || place === 'battle' ? c.adv!.scenario : undefined;
  return (
    <div class="muster">
      <Page title={p.name} arms={11} wide onBack={back}>
        {trouble.value && <p class="panel" role="alert">{trouble.value}</p>}
        {!own && <Picture id="ART-CAM-11-1-CAMPAIGN-OVERVIEW" cls="entry-art scenario" alt="" eager />}
        <StatBar cells={[['Treasury', <Coins key="c" n={p.coins} />], ['Components', <>{own}<small>/5</small></>], ['Heroes', <>{p.heroes.length}<small>/8</small></>], ['Adventure', c.n || 'None']]} />
        {!own && <Said t={opening('111-campaign-overview', 1)} />}
        <div class="hub-cols"><div>
        <Band title="The Stronghold" />
        <Rooms comps={p.comps} n={next} all />
        <p class="quiet">{own >= 5 ? 'Five Components stand.' : p.coins >= next ? <>The Treasury can pay for the next Component: it costs <Coins n={next} />, in Town.</> : <>The next Component costs <Coins n={next} />. The Treasury still needs <Coins n={next - p.coins} />.</>}</p>
        </div><div>
        <Band title="Heroes" right={<Btn kind="plain" small onClick={() => to('roster')}>Roster</Btn>} />
        {p.heroes.length ? <Troop l={p.heroes} /> : <p class="quiet">Nobody has signed on yet.</p>}
        {hurt.map((m) => <p key={m.hero.id} class="quiet"><b>{m.hero.name}</b>: {[m.hero.wounds ? many(m.hero.wounds, 'Wound') : '', ...injuriesOf(m.hero).map((x) => x.name)].filter(Boolean).join(', ')}.</p>)}
        {c.mode === 'solo' && dead.length > 0 && <p class="said">{many(dead.filter((x) => x.gone).length, 'permanent death')}. The fourth ends the campaign.</p>}
        <dl class="items ways">
          <Way name="The ledger" text="Every Coin, Wound, and Level, and why" onClick={() => to('ledger')} />
          <Way name="Storage" text={p.storage.length + p.goods.length ? many(p.storage.length + p.goods.length, 'thing') : 'Empty'} onClick={() => to('roster')} />
          {dead.length > 0 && <Way name="The fallen" text={dead.map((x) => x.m.hero.name).join(', ')} onClick={() => to('fallen')} />}
        </dl>
        {rival && <>
          <Band title={rival.name} />
          <p class="quiet">{LEVEL[s.rival?.level ?? 'recruit']}. {s.rival?.hidden ? 'Nobody knows how they mean to play.' : ''} {new Set(rival.comps).size} of 5 Components.</p>
          {rival.heroes.length > 0 && <Troop l={rival.heroes} side={1} onPick={(m) => to(`hero/${m.hero.id}`)} />}
          {news.slice(0, 4).map((x, i) => <p key={i} class="rumour"><Money t={x.text} /></p>)}
        </>}
        </div></div>
        {where && <p class="quiet">{CLIMATE[c.adv!.climate] ?? ''}: {nameOf(where)}.</p>}
        <Word />
      </Page>
      <footer class="page-foot">{s.busy.value ? <p class="quiet" role="status">{s.busy.value}</p> : <Btn kind="main" onClick={forward}>{NEXT[place]}</Btn>}</footer>
    </div>
  );
}
const Way = ({ name, text, onClick }: { name: string; text: string; onClick: () => void }) => <div class="item"><dt>{name}</dt><dd><small>{text}</small></dd><Btn kind="plain" small onClick={onClick} aria-label={`Open: ${name}`}>Open</Btn></div>;

/** One Hero: the record, what they have lived through, and what the next Level costs. */
export function Hero({ c, id }: { c: Campaign; id: string }) {
  const all = c.parties.flatMap((p) => p.heroes.map((m) => ({ m, p }))), hit = all.find((x) => x.m.hero.id === id && (x.p.side === 0 || !c.parties[0].heroes.some((m) => m.hero.id === id))), x = fallen(c).find((y) => y.m.hero.id === id), was = c.parties[0].retired.find((y) => y.hero.id === id), m = hit?.m ?? x?.m ?? (was ? { hero: was.hero, joined: 0, done: 0, marks: [] } : null);
  if (!m) return <Page title="Hero" arms={6}><p class="lede">Nobody of that name is on the Roster.</p></Page>;
  const h = m.hero, mine = !hit || hit.p.side === 0, lines = mine ? linesOf(c, id) : [], hurt = injuriesOf(h), boons = c.parties[0].boons.filter((b) => b.hero === id), vet = c.parties[0].leader === id;
  return (
    <Page title={h.name} arms={6}>
      {x && <Memorial x={x} gone={x.gone} />}
      {was && <p class="said">Retired at Level {was.hero.lvl}, after adventure {was.adv}, with <Coins n={was.coins} /> for the Treasury.</p>}
      {mine && !x && <><div class="wound-line"><Wounds n={h.wounds} /><span>{h.wounds ? `${many(h.wounds, 'Wound')}. ${h.wounds === 2 ? 'The next one kills.' : 'The third one kills.'}` : 'No Wounds. The third one kills.'}</span></div>
        {hurt.length > 0 && <><Label>Lingering injuries</Label><div class="lines">{hurt.map((i) => <button key={i.id} type="button" class="gear" onClick={() => show(i.id)}><b>{i.name}</b><span class="quiet"><Rich text={does(i.id, 160)} links={false} /></span></button>)}</div></>}
        {m.marks.map((k) => <p key={k.r} class="said">{k.name}</p>)}{boons.map((b) => <p key={b.r} class="said">For a later adventure: {b.name}</p>)}
        <p class="quiet">{h.lvl < 10 ? <>Level {h.lvl + 1} costs <Coins n={trainingCost(db.value!, h.lvl, h.lvl + 1)} /> at the Training Grounds, in Town.</> : 'Level 10 is the highest.'} {m.done ? `Came home from ${many(m.done, 'adventure')}.` : 'Has not been on an adventure yet.'}{vet ? ' Party Leader.' : ''}</p></>}
      <HeroRecord m={m} party={hit?.p.name ?? c.parties[0].name} leader={hit?.p.leader} />
      {lines.length > 0 && <><Label>What happened to {h.name}</Label><Lines l={lines} /></>}
    </Page>
  );
}
const Lines = ({ l }: { l: Entry[] }) => <ul class="entry-lines">{l.map((e) => <li key={e.i} class="with-when"><small>{e.adv ? `Adventure ${e.adv}` : 'At the start'}</small><ul><Line e={e} /></ul></li>)}</ul>;
/** The Roster, the Bench, the Hirelings, and Storage. */
export function Roster({ c }: { c: Campaign }) {
  const p = c.parties[0], active = p.heroes.filter((m) => p.active.includes(m.hero.id)), bench = p.heroes.filter((m) => !p.active.includes(m.hero.id)), row = (m: (typeof p.heroes)[number]): ComponentChildren => <HeroLine key={m.hero.id} m={m} leader={p.leader === m.hero.id} onClick={() => to(`hero/${m.hero.id}`)} />;
  return (
    <Page title="Roster" arms={6}>
      {active.length > 0 && <><Label>{c.phase === 'skirmish' ? 'In the battle' : 'The Active Party'}</Label><ul class="roster">{active.map(row)}</ul></>}
      {bench.length > 0 && <><Label>{active.length ? 'The Bench' : 'Heroes'}</Label><ul class="roster">{bench.map(row)}</ul></>}
      {p.hirelings.length > 0 && <><Label>Hirelings</Label><div class="lines">{p.hirelings.map((x) => <button key={x.id} type="button" class="gear" onClick={() => show(x.entry)}><b>{x.name}</b><span class="cost">{nameOf(x.entry)}</span></button>)}</div></>}
      {p.vets.length > 0 && <><Label>Legendary Veterans</Label>{p.vets.map((v) => <p key={v.id}><b>{v.name}</b>{v.comp ? `, at ${nameOf(v.comp)}` : ', without a post yet'}.</p>)}</>}
      <Label>Storage</Label>
      {p.storage.length + p.goods.length ? <div class="lines">{p.storage.map((x, i) => <button key={i} type="button" class="gear" onClick={() => show(x.e)}><b>{x.q > 1 ? `${x.q} × ` : ''}{itemName(db.value!, x)}</b></button>)}{p.goods.map((x) => <button key={x.id} type="button" class="gear" onClick={() => show(x.ent)}><b>{x.name}</b>{x.n > 0 && <span class="cost"><Coins n={x.n} /></span>}</button>)}</div> : <p class="quiet">Storage is empty.</p>}
      {p.retired.length > 0 && <><Label>Retired</Label>{p.retired.map((x) => <p key={x.hero.id}><b>{x.hero.name}</b>, Level {x.hero.lvl}, after adventure {x.adv}.</p>)}</>}
      <Btn kind="plain" onClick={() => to('fallen')}>The fallen</Btn>
    </Page>
  );
}
export function Fallen({ c }: { c: Campaign }) {
  const l = fallen(c), lost = l.filter((x) => x.gone).length;
  return <Page title="The fallen" arms={14}>{l.length ? <><p class="lede">{lost ? `${many(lost, 'Hero', 'Heroes')} of ${c.parties[0].name} will not come home.` : 'Nobody is lost for good yet.'}</p>{l.map((x) => <Memorial key={`${x.m.hero.id}${x.adv}`} x={x} gone={x.gone} onClick={() => to(`hero/${x.m.hero.id}`)} />)}</> : <p class="lede">Nobody of {c.parties[0].name} has died.</p>}</Page>;
}
export function Ledger({ c }: { c: Campaign }) {
  const l = ledger(c).reverse(), past = (n: number): Campaign['past'][number] | undefined => c.past.find((x) => x.n === n);
  return (
    <Page title="The ledger" arms={11}>
      <p class="lede">What came, what went, and why. The last figure of a line is what the Treasury held after it.</p>
      {l.map((a) => { const x = past(a.adv), scn = x?.scenario ?? (c.adv?.n === a.adv ? c.adv.scenario : ''); return (
        <section key={a.adv}><Band title={a.adv ? `Adventure ${a.adv}` : 'At the start'} />{scn && <p class="quiet">{nameOf(scn)}</p>}<ul class="entry-lines">{a.lines.map(({ e, held }) => <Line key={e.i} e={e} held={e.k === 'coins' ? held : undefined} />)}</ul></section>
      ); })}
      {!l.length && <p class="quiet">Nothing has been written yet.</p>}
    </Page>
  );
}
/** The end of a campaign. */
export function End({ c }: { c: Campaign }) {
  const o = c.over!, mine = o.winners.includes(0), shared = mine && o.winners.length > 1, p = c.parties[0], rival = c.parties[1], dead = fallen(c), won = mine ? 'Triumph' : o.winners.includes(1) ? `${rival!.name} have Triumph` : 'The campaign is lost';
  const paid = c.log.filter((e) => e.side === 0 && e.k === 'coins' && (e.n ?? 0) > 0).reduce((n, e) => n + e.n!, 0);
  return (
    <div class="muster">
      <Page title="The end" arms={11}>
        <Picture id={mine ? 'ART-END-THE-CAMPAIGN-CYCLE' : 'ART-WOR-1-3-1-THE-FALL'} cls="entry-art scenario" alt="" eager />
        <header class="report-head"><h2>{shared ? 'A shared Triumph' : won}</h2><Brush /></header>
        <p class="lede">{shared ? `${p.name} and ${rival!.name} finished their Strongholds in the same Town Phase.` : mine ? `The Stronghold of ${p.name} stands.` : o.winners.includes(1) ? `${rival!.name} have finished their Stronghold first.` : p.graves.length + p.dead.length >= 4 ? `${p.name} have buried too many.` : `${p.name} have nobody left to send.`}</p>
        <p><Rich text={/[.!?]$/.test(o.why) ? o.why : `${o.why}.`} /></p>
        {mine && <Said t={does('rule.11-1-5.triumph', 300)} />}
        <StatBar cells={[['Adventures', c.past.length], ['Components', <>{new Set(p.comps).size}<small>/5</small></>], ['Coins earned', <Coins key="c" n={paid} />], ['Deaths', dead.filter((x) => x.gone).length]]} />
        <Label>The Stronghold</Label>
        <Rooms comps={p.comps} />
        {p.heroes.length > 0 && <><Label>Those who saw it</Label><Troop l={p.heroes} /></>}
        {dead.length > 0 && <><Label>Those who did not</Label>{dead.map((x) => <Memorial key={`${x.m.hero.id}${x.adv}`} x={x} gone={x.gone} onClick={() => to(`hero/${x.m.hero.id}`)} />)}</>}
        <Label>The adventures</Label>
        <ol class={cx('entry-lines')}>{c.past.map((x) => <li key={x.n} class="entry-line"><div><span>{x.n}. {nameOf(x.scenario)}</span><b>{GRADE[x.grade] ?? (x.winner === 0 ? 'Won' : x.winner === 1 ? 'Lost' : 'A draw')}</b></div></li>)}</ol>
        {rival && c.over && <><Label>{rival.name}</Label><p>{STYLE[camp.value!.unmasked ?? 'coinhounds'].name}, {LEVEL[camp.value!.rival?.level ?? 'recruit']}. {new Set(rival.comps).size} of 5 Components.</p></>}
      </Page>
      <footer class="page-foot"><Btn onClick={() => to('ledger')}>The ledger</Btn><Btn kind="main" onClick={() => { back(); }}>Done</Btn></footer>
    </div>
  );
}
export const GRADE: Record<string, string> = { major: 'Major Victory', costly: 'Costly Victory', withdrawal: 'Withdrawal', catastrophe: 'Catastrophe', draw: 'A draw' };
