// The Expedition Phase: who goes, where the dice send them, and what meets them on the road. Then the briefing into the battle.
import { signal } from '@preact/signals';
import type { CampAsk, Campaign, Member } from '../../campaign/index.ts';
import { facts, aim, type Fact } from '../../game/brief.ts';
import { road } from '../../game/tale.ts';
import { apl } from '../../setup/advance.ts';
import { Page } from '../app.tsx';
import { artFor } from '../assets.ts';
import { db, entry, flavourOf, nameOf } from '../book.ts';
import { show } from '../card.tsx';
import { Brush, Btn, Choices, Label, Picture, Tag } from '../kit.tsx';
import { Facts, pictureOf } from '../muster.tsx';
import { Rich } from '../rich.tsx';
import { fight } from './open.ts';
import { camp, CLIMATE, Happened, HeroLine, many, Rolled, does, to, Troop, Word } from './parts.tsx';
import { Question, Settle, useChoice } from './question.tsx';

/** What the dice have said about this adventure so far. */
export function Way({ c, all }: { c: Campaign; all?: boolean }) {
  const r = road(camp.value!.tale.value), a = c.adv, scn = a?.scenario, clim = a?.climate;
  return (
    <>
      {clim && CLIMATE[clim] && <Rolled d={6} r={r.climate} title={CLIMATE[clim]} ent={`cli.${clim}`}><p class="quiet">{r.climate ? 'The Climate, by the roll of a d6.' : 'The Climate was chosen, not rolled.'}</p></Rolled>}
      {scn && <Rolled d={6} r={r.scenario?.at(-1)} title={nameOf(scn)} ent={scn}><p class="quiet">{r.scenario ? r.scenario.length > 1 ? `The Core Scenario. Rolled: ${r.scenario.join(', ')}.` : 'The Core Scenario, by the roll of a d6.' : 'The Core Scenario.'}</p>{all && flavourOf(entry(scn)?.e) && <p class="flavour">{flavourOf(entry(scn)?.e)}</p>}</Rolled>}
      {r.event && <Rolled d={10} r={r.event.r} title={nameOf(r.event.ent)} ent={r.event.ent}><p><Rich text={does(r.event.ent, 420)} /></p></Rolled>}
      {r.rest.length > 0 && <ul class="entry-lines">{r.rest.map((e, i) => <Happened key={i} e={e} c={c} />)}</ul>}
    </>
  );
}
export function Road({ a, c }: { a: CampAsk; c: Campaign }) {
  const x = useChoice(a), who = a.at === 'party', act = c.adv?.climate && a.at !== 'climate';
  return (
    <div class="muster">
      <Page title={`Adventure ${c.n}`} arms={11} wide={a.at === 'climate'}>
        {act ? <Picture id={artFor(`cli.${c.adv!.climate}`)} cls="entry-art scenario" alt="" eager /> : null}
        {who && <p class="lede">{c.n === 1 ? 'The road begins at the door.' : `${many(c.n - 1, 'adventure')} behind them, and the next one ahead.`}</p>}
        <Way c={c} />
        <Question a={a} x={x} c={c} />
      </Page>
      <footer class="page-foot"><Settle a={a} x={x} verb={who ? `${x.ids.length} ${x.ids.length === 1 ? 'goes' : 'go'}` : undefined} /></footer>
    </div>
  );
}
const placing = signal<'auto' | 'own'>('auto');
/** What changes this battle: what the last road, the Stronghold, and the event brought along. */
function Along({ c }: { c: Campaign }) {
  const p = c.parties[0], name = (id?: string): string => p.heroes.find((m) => m.hero.id === id)?.hero.name ?? '', l = [...new Map(p.next.filter((n) => !n.wait).map((n) => [`${n.ent}|${n.hero ?? ''}`, n])).values()];
  if (!l.length && !p.boons.length) return null;
  return <><Label>They bring along</Label><div class="lines">{[...l.map((n) => ({ ent: n.ent, who: name(n.hero) })), ...p.boons.map((b) => ({ ent: b.ent, who: name(b.hero) }))].map((x, i) => <button key={i} type="button" class="gear" onClick={() => show(x.ent)}><b>{nameOf(x.ent, 'From an earlier adventure')}{x.who ? `, ${x.who}` : ''}</b><span class="quiet"><Rich text={does(x.ent, 200)} links={false} /></span></button>)}</div></>;
}
export function Brief({ c }: { c: Campaign }) {
  const a = c.adv!, mode = c.mode === 'solo' ? 'pve' as const : 'pvpve' as const, p = c.parties[0], rival = c.parties[1], of = (l: readonly Member[], ids: string[]): Member[] => l.filter((m) => ids.includes(m.hero.id)), mine = of(p.heroes, p.active), theirs = rival ? of(rival.heroes, rival.active) : [], f = facts(db.value!, a.scenario, mode), e = entry(a.scenario)?.e;
  return (
    <div class="muster">
      <Page title="Briefing" arms={10}>
        <Picture id={pictureOf({ id: a.scenario, climate: a.climate })} cls="entry-art scenario" alt="" eager />
        <header class="muster-head"><Tag>{a.finale ? 'Triumph Finale' : CLIMATE[a.climate] ?? 'The battle'}</Tag><h2>{nameOf(a.scenario)}</h2><Brush /></header>
        {flavourOf(e) && <p class="flavour">{flavourOf(e)}</p>}
        <p class="aim"><Rich text={aim(db.value!, a.scenario, mode)} /></p>
        <Label>{p.name}, APL {apl(mine.map((m) => m.hero))}</Label>
        <ul class="roster">{mine.map((m) => <HeroLine key={m.hero.id} m={m} leader={p.leader === m.hero.id} onClick={() => to(`hero/${m.hero.id}`)} />)}</ul>
        {theirs.length > 0 && <><Label>{rival!.name}, APL {apl(theirs.map((m) => m.hero))}</Label><Troop l={theirs} side={1} /></>}
        <Along c={c} />
        <Label>On the road</Label>
        <Way c={c} />
        <Label>The terms</Label>
        <Facts l={f.filter((x: Fact) => x.k !== 'tie')} />
        <Label>Setup</Label>
        <Choices label="Setup" value={placing.value} options={[['auto', 'Place everybody for me'], ['own', 'I place my Heroes']]} onChange={(v) => { placing.value = v; }} />
        <Word />
      </Page>
      <footer class="page-foot"><Btn onClick={() => to('roster')}>Roster</Btn><Btn kind="main" onClick={() => fight(placing.value === 'auto')}>Begin</Btn></footer>
    </div>
  );
}
