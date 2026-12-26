// The Expedition Phase: who goes, where the dice send them, and what meets them on the road. Then the briefing into the battle.
import { signal } from '@preact/signals';
import { useMemo } from 'preact/hooks';
import type { CampAsk, Campaign, Member } from '../../campaign/index.ts';
import { contractOf } from '../../campaign/town.ts';
import { aim, contractFact, facts, known } from '../../game/brief.ts';
import { rolesIn, scenarioApl, type Here } from '../../game/terms.ts';
import { road } from '../../game/tale.ts';
import { secondAhead } from '../../game/ways.ts';
import { apl } from '../../setup/advance.ts';
import { Page } from '../app.tsx';
import { artFor } from '../assets.ts';
import { db, entry, flavourOf, nameOf } from '../book.ts';
import { show } from '../card.tsx';
import { Brush, Btn, Choices, Label, Picture, Tag } from '../kit.tsx';
import { Duties } from '../duties.tsx';
import { Facts, pictureOf } from '../muster.tsx';
import { Rich } from '../rich.tsx';
import { Arrival, Attempt, Bosses } from './finale.tsx';
import { fight } from './open.ts';
import { camp, CLIMATE, Happened, HeroLine, many, Rolled, does, to, Troop, Word } from './parts.tsx';
import { Question, Settle, useChoice } from './question.tsx';
import { suits } from './words.ts';

/** Why there was more than one roll, and what came of it: a scenario that was played last time (15815), or the Map Room (15531). */
export function twice(l: readonly number[], climate: string, before: string | undefined): string {
  const again = l.length > 1 && before === `scn.${climate}-${l[0]}`, rest = again ? l.slice(1) : l, says = again ? `The d6 showed ${l[0]}, which is the adventure before this one, so it was rolled again: ${rest[0]}.` : `The Core Scenario, by the roll of a d6: ${rest[0]}.`;
  if (rest.length < 2) return says;
  return `${says} The maps that the party studied gave ${rest.length > 2 ? `${rest.length - 1} more rolls` : 'one more roll'}: ${rest.slice(1).join(', ')}. ${rest.every((x) => x === rest[0]) ? 'That is the same Core Scenario, so there was nothing to choose between, and the TAP brought nothing.' : 'The party had the choice.'}`;
}
/** What the dice have said about this adventure so far. */
export function Way({ c, all }: { c: Campaign; all?: boolean }) {
  const r = road(camp.value!.tale.value), a = c.adv, scn = a?.scenario, clim = a?.climate, rest = r.rest.filter((e) => !(e.t === 'log' && e.x.k === 'next' && e.x.ent === r.event?.ent));
  return (
    <>
      {clim && CLIMATE[clim] && <Rolled d={6} r={r.climate} title={CLIMATE[clim]} ent={`cli.${clim}`}><p class="quiet">{r.climate ? 'The Climate, by the roll of a d6.' : 'The Climate was chosen, not rolled.'}</p></Rolled>}
      {scn && a?.finale ? <Rolled d={10} r={db.value!.triumphObjectives.find(scn)?.n} title={nameOf(scn)} ent={scn}><p class="quiet">The Triumph Objective, by the roll of a d10.</p></Rolled> : scn && <Rolled d={6} r={r.scenario?.at(-1)} title={nameOf(scn)} ent={scn}><p class="quiet">{r.scenario ? r.scenario.length > 1 ? twice(r.scenario, clim ?? '', c.past.filter((x) => x.n < c.n).at(-1)?.scenario) : 'The Core Scenario, by the roll of a d6.' : 'The Core Scenario.'}</p>{all && flavourOf(entry(scn)?.e) && <p class="flavour">{flavourOf(entry(scn)?.e)}</p>}</Rolled>}
      {r.event && <Rolled d={10} r={r.event.r} title={nameOf(r.event.ent)} ent={r.event.ent}><p><Rich text={does(r.event.ent, 420)} /></p>{c.mode === 'solo' && r.event.ent === 'exp.4' && <p class="said">No opposing party is on this road, so it changes nothing.</p>}</Rolled>}
      {rest.length > 0 && <ul class="entry-lines">{rest.map((e, i) => <Happened key={i} e={e} c={c} />)}</ul>}
    </>
  );
}
export function Road({ a, c }: { a: CampAsk; c: Campaign }) {
  const x = useChoice(a), who = a.at === 'party', act = c.adv?.climate && a.at !== 'climate';
  return (
    <div class="muster">
      <Page title={`Adventure ${c.n}`} arms={11} wide={a.at !== 'finale'}>
        {act ? <Picture id={artFor(`cli.${c.adv!.climate}`)} cls="entry-art scenario" alt="" eager /> : null}
        {who && <p class="lede">{c.n === 1 ? 'The road begins at the door.' : `${many(c.n - 1, 'adventure')} behind them, and the next one ahead.`}</p>}
        {a.at !== 'finale' && <Way c={c} />}
        {a.at === 'finale' ? <Attempt a={a} c={c} x={x} /> : a.at === 'boss' ? <Bosses a={a} x={x} /> : <Question a={a} x={x} c={c} />}
      </Page>
      <footer class="page-foot"><Settle a={a} x={x} verb={who ? `${x.ids.length} ${x.ids.length === 1 ? 'goes' : 'go'}` : undefined} /></footer>
    </div>
  );
}
const placing = signal<'auto' | 'own'>('auto');
/** What changes this battle: what the last road, the Stronghold, and the event brought along. */
function Along({ c }: { c: Campaign }) {
  const p = c.parties[0], event = road(camp.value!.tale.value).event?.ent, name = (id?: string): string => p.heroes.find((m) => m.hero.id === id)?.hero.name ?? '', l = [...new Map(p.next.filter((n) => !n.wait && n.ent !== 'town.accept-contract' && (n.ent !== event || !!n.hero) && !(c.mode === 'solo' && n.x.k === 'scenario')).map((n) => [`${n.ent}|${n.hero ?? ''}`, n])).values()];
  if (!l.length && !p.boons.length) return null;
  return <><Label>They bring along</Label><div class="lines brought">{[...l.map((n) => ({ ent: n.ent, who: name(n.hero) })), ...p.boons.map((b) => ({ ent: b.ent, who: name(b.hero) }))].map((x, i) => <button key={i} type="button" class="gear" onClick={() => show(x.ent)}><b>{nameOf(x.ent, 'From an earlier adventure')}{x.who ? `, ${x.who}` : ''}</b><span class="quiet"><Rich text={suits(x.ent, does(x.ent, 420), c.mode === 'solo')} links={false} /></span></button>)}</div></>;
}
export function Brief({ c }: { c: Campaign }) {
  const a = c.adv!, mode = c.mode === 'solo' ? 'pve' as const : 'pvpve' as const, p = c.parties[0], rival = c.parties[1], of = (l: readonly Member[], ids: string[]): Member[] => l.filter((m) => ids.includes(m.hero.id)), mine = of(p.heroes, p.active), theirs = rival ? of(rival.heroes, rival.active) : [], e = entry(a.scenario)?.e, deal = contractOf(c, 0);
  const at: Here = { mode, size: Math.max(1, mine.length), apl: scenarioApl([mine.map((m) => m.hero), theirs.map((m) => m.hero)]), names: [p.name, rival?.name] }, plain = facts(db.value!, a.scenario, mode, at), secret = rolesIn(a.scenario, at)?.how === 'secret';
  // The map and the Secondary Objectives of this adventure are settled already (15523). Whoever places everybody by hand sees only what is certain by then.
  const f = useMemo(() => { const s = camp.value!.board(placing.value === 'auto'); return s?.scen.sec ? known(db.value!, s, plain, at) : [...plain.slice(0, 1), ...(a.finale ? [] : secondAhead(mode, c.variants)), ...plain.slice(1)]; }, [c, placing.value]);
  return (
    <div class="muster">
      <Page title="Briefing" arms={10} wide>
        {a.finale?.boss ? <Arrival c={c} /> : <><Picture id={pictureOf({ id: a.scenario, climate: a.climate })} cls="entry-art scenario" alt="" eager />
        <header class="muster-head"><Tag>{a.finale ? 'Triumph Finale' : CLIMATE[a.climate] ?? 'The battle'}</Tag><h2>{nameOf(a.scenario)}</h2><Brush /></header>
        {flavourOf(e) && <p class="flavour">{flavourOf(e)}</p>}
        <p class="aim"><Rich text={aim(db.value!, a.scenario, mode, at)} /></p><Duties scenario={a.scenario} at={at} /></>}
        <div class="brief-cols"><div>
        <Label>{p.name}, APL {apl(mine.map((m) => m.hero))}</Label>
        <ul class="roster">{mine.map((m) => <HeroLine key={m.hero.id} m={m} leader={p.leader === m.hero.id} onClick={() => to(`hero/${m.hero.id}`)} />)}</ul>
        {theirs.length > 0 && <><Label>{rival!.name}, APL {apl(theirs.map((m) => m.hero))}</Label><Troop l={theirs} side={1} /></>}
        <Along c={c} />
        <Label>On the road</Label>
        <Way c={c} />
        </div><div>
        <Label>The terms</Label>
        <Facts l={[...contractFact(deal), ...f]} />
        <Label>Setup</Label>
        <Choices label="Setup" value={placing.value} options={[['auto', 'Place everybody for me'], ['own', 'I place my Heroes']]} onChange={(v) => { placing.value = v; }} />
        {secret && <p class="quiet">{placing.value === 'auto' ? 'The secret role of your party is chosen for you too. To choose it yourself, place your Heroes yourself.' : 'You choose the secret role of your party in the setup.'}</p>}
        </div></div>
        <Word />
      </Page>
      <footer class="page-foot"><Btn onClick={() => to('roster')}>Roster</Btn><Btn kind="main" onClick={() => void fight(placing.value === 'auto')}>Begin</Btn></footer>
    </div>
  );
}
