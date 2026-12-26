// The Town Phase: the usual round in one press, the six places with their pictures, the Stronghold, the people, and a way out that says what is left undone.
import type { ComponentChildren } from 'preact';
import { signal } from '@preact/signals';
import { useEffect, useMemo, useState } from 'preact/hooks';
import type { CampAsk, Campaign } from '../../campaign/index.ts';
import { left, type Errand as Round, type Left, type Usual } from '../../game/town.ts';
import { trainingCost } from '../../setup/advance.ts';
import { Page } from '../app.tsx';
import { db, nameOf } from '../book.ts';
import { Band, Btn, cx, Lozenge, Picture, Pips, Sheet } from '../kit.tsx';
import { Errand, Purse, settle, Strip } from './errand.tsx';
import { GearDesk } from './gear.tsx';
import { camp, many, Money, say, to, word } from './parts.tsx';
import { todo, vaulted } from './words.ts';
import { ART, Heroes, Hirelings, Place, Stronghold } from './places.tsx';
import { lifePrice } from '../../campaign/town.ts';
import { Raise, short } from './means.tsx';
import { list as names } from '../log.ts';
import { Question, Settle, useChoice } from './question.tsx';
import { Shop } from './shop.tsx';

/** A question that stands open by itself: something that a Component or a find asks, or an errand in an older save. */
function Plain({ a, c }: { a: CampAsk; c: Campaign }) {
  const x = useChoice(a);
  return <div class="muster"><Page title={nameOf(a.ent, 'Town')} short="Town" arms={11}>{c.parties[0].town && <Purse c={c} />}<Question a={a} x={x} c={c} /></Page><footer class="page-foot"><Settle a={a} x={x} /></footer></div>;
}
export function Town({ a, c, path }: { a: CampAsk; c: Campaign; path: string[] }) {
  const [spot = '', ...more] = path;
  if (a.at !== 'town.act') return <Plain a={a} c={c} />;
  if (spot === 'do' && more[0]) return <Errand key={more.join('/')} c={c} at={more} />;
  if (spot === 'shop') return <Shop key={more[0] ?? ''} c={c} at={more[0]} />;
  if (spot === 'stronghold') return <Stronghold c={c} />;
  if (spot === 'hirelings') return <Hirelings c={c} />;
  if (spot === 'heroes') return <Heroes c={c} />;
  return db.value!.campaignTables.locations.some((x) => x.slug === spot) ? <Place key={spot} c={c} slug={spot} /> : <Front c={c} />;
}

/* ------------------------------------------------------------- the usual round */

/** What the player has struck out of the usual round, for one Town Phase of one campaign. */
const struck = signal<{ of: string; keys: string[] }>({ of: '', keys: [] });
interface Plan { u: Usual | null; seen: Round[]; flip: (key: string) => void; off: readonly string[]; go: () => void }
/** The plan, reckoned in the background. It follows whatever the player does elsewhere. */
function usePlan(c: Campaign): Plan {
  const s = camp.value!, of = `${s.id}/${c.n}`, off = struck.value.of === of ? struck.value.keys : [], [u, set] = useState<Usual | null>(null), [seen, setSeen] = useState<Round[]>([]);
  useEffect(() => {
    let on = true;
    set(null);
    void s.usual(off).then((x) => { if (!on) return; set(x); setSeen((l) => [...l.map((y) => x.lines.find((z) => z.key === y.key) ?? y), ...x.lines.filter((z) => !l.some((y) => y.key === z.key))].filter((y) => off.includes(y.key) || x.lines.some((z) => z.key === y.key))); });
    return () => { on = false; };
  }, [c, off.join()]);
  return { u, seen, off, flip: (key) => { word.value = null; struck.value = { of, keys: off.includes(key) ? off.filter((k) => k !== key) : [...off, key] }; }, go: () => { if (u && u.n === s.ask.peek()?.n) settle(u.steps); } };
}
/** 'Buy a Healing Potion', why, and what it costs. Pressing it leaves it out. */
/** Whom the round leaves dead for want of Coins that the party could still raise: nobody should find that out on the road. */
function Unsaved({ c, saved, then }: { c: Campaign; saved: string[]; /** After the round that is planned. */ then?: Campaign }) {
  const x = db.value!.town.get('town.resurrection');
  if (!c.ask || c.ask.options.find((o) => o.id === x.id)?.no) return null;
  return <>{c.parties[0].dead.filter((d) => !d.m.raised && !saved.includes(`${x.id}|${d.m.hero.id}`)).map((d) => { const price = lifePrice(c, 0, d.m.hero), other = c.parties[0].dead.find((y) => saved.includes(`${x.id}|${y.m.hero.id}`))?.m.hero.name, late = !!then && !!other && !/Even if/.test(short(c, d.m.hero.name, price)) && /Even if/.test(short(then, d.m.hero.name, price)); return late ? <p key={d.m.hero.id} class="why"><Money t={`The party can pay for one life only, and this round pays for ${other}. To bring back ${d.m.hero.name} for ${price}c instead, strike out the line of ${other}.`} /></p> : <Raise key={d.m.hero.id} c={then ?? c} name={d.m.hero.name} price={price} />; })}</>;
}
/** Nobody signs on without the player, so the round says it, and shows the way. */
const Recruit = ({ u }: { u: Usual }) => (/sign on a recruit/.test(u.why) ? <Btn small onClick={() => to('go/do/town.recruit-hero')}>Recruit a Hero</Btn> : null);
function Usually({ p, c }: { p: Plan; c: Campaign }) {
  const l = [...p.seen].sort((a, b) => Number(a.key === 'gear') - Number(b.key === 'gear')), t = c.parties[0].town!, on = l.filter((x) => !p.off.includes(x.key));
  if (p.u && !l.length) return <><Unsaved c={c} saved={[]} /><p class="quiet"><Money t={p.u.why} /></p><Recruit u={p.u} /></>;
  return (
    <div class={cx('usual', !p.u && 'thinking')} aria-busy={!p.u}>
      {!l.length && <p class="quiet" role="status">Looking over the party.</p>}
      <ul>{l.map((x) => { const no = p.off.includes(x.key), who = x.key.split('|')[1]; return (
        <li key={x.key} class={cx(no && 'off')}>
          <button type="button" role="switch" aria-checked={!no} onClick={() => p.flip(x.key)}><i class="tick" aria-hidden="true">{!no && <Lozenge />}</i><span><b>{todo(x)}</b><small>{x.key === 'gear' ? 'Everybody takes what serves them best.' : x.why.replace(/\bLevel \d+/, (y) => /Level \d+$/.exec(todo(x))?.[0] ?? y)}{x.worn && !no ? ` Now ${names(x.worn)}.` : null}</small></span><span class="fee">{x.coins !== 0 && <b><Money t={`${x.coins < 0 ? '+' : ''}${Math.abs(x.coins)}c`} /></b>}{x.tap > 0 && <Pips n={x.tap} of={x.tap} label="TAP" />}{vaulted(x.entries) > 0 && <small><Money t={`${vaulted(x.entries)}c`} /> of the Vault</small>}</span></button>
          {x.more.length > 0 && !no && <details><summary>{x.act === 'town.train' ? 'What they learn' : 'What exactly'}</summary><p>{[...new Set(x.more)].map((y) => y.replace(/\.$/, '')).join('. ')}.</p>{x.act === 'town.train' && who && <button type="button" class="inline-item" onClick={() => to(`go/do/town.train/${who}`)}>Choose it yourself</button>}</details>}
          {x.act.startsWith('comp.') && !no && <button type="button" class="inline-item" onClick={() => to('go/stronghold')}>Choose another Component</button>}
        </li>); })}</ul>
      {p.u && <Unsaved c={c} saved={on.map((x) => x.key)} then={p.u.then} />}
      {p.u && on.length > 0 && <p class="quiet">Afterwards the Treasury holds <Money t={`${p.u.coins}c`} />, and {p.u.tap ? `${p.u.tap} of ${t.tap}` : 'no'} TAP {p.u.tap === 1 ? 'is' : 'are'} left.</p>}
      {p.u && on.length > 0 && /still (?:bring back|sign on)/.test(p.u.why) && <><p class="why"><Money t={p.u.why} /></p><Recruit u={p.u} /></>}
    </div>
  );
}

/* ------------------------------------------------------------------ the page */

/** Those whom the party cannot bring back now, each with the reason that is theirs: a second return, a price that a sale can reach, or one that it cannot. */
function dear(c: Campaign, l: { name: string; n: number; gone: boolean }[], no: boolean): string[] {
  const gone = l.filter((d) => d.gone), open = l.filter((d) => !d.gone), sale = open.filter((d) => !/Even if/.test(short(c, d.name, d.n))), far = open.filter((d) => !sale.includes(d)), many2 = (x: typeof l): string => x.map((d) => `${d.name}, ${d.n}c`).join('; ');
  return [gone.length ? `${names(gone.map((d) => d.name))} cannot be brought back a second time.` : '', ...(!open.length ? [] : no ? [`${names(open.map((d) => d.name))} cannot be brought back now.`] : open.length === 1 ? [short(c, open[0].name, open[0].n)] : [sale.length ? `The Coins are short, but a sale could pay for one of them: ${many2(sale)}.`.replace(/one of them: ([^;]*)$/, '$1') : '', far.length ? `Too dear, even if everything were sold: ${many2(far)}.` : ''])];
}
/** Who lies in the Chapel, and whether the party can pay for their return (15493). */
function raising(c: Campaign): string {
  const p = c.parties[0], x = db.value!.town.get('town.resurrection'), no = c.ask?.options.find((o) => o.id === x.id)?.no, l = p.dead.map((d) => ({ name: d.m.hero.name, n: lifePrice(c, 0, d.m.hero), gone: !!d.m.raised })), able = no ? [] : l.filter((d) => !d.gone && d.n <= p.coins), rest = l.filter((d) => !able.includes(d));
  return [able.length ? `To bring back, at ${x.tap} TAP${able.length > 1 ? ' each' : ''}: ${able.map((d) => `${d.name} ${d.n}c`).join(', ')}.` : '', ...dear(c, rest, !!no)].filter(Boolean).join(' ');
}
/** What can be done in a place now, in one line. */
function news(c: Campaign, slug: string): string {
  const p = c.parties[0], t = p.town!, open = (id: string): boolean => !!c.ask?.options.some((o) => o.id === id && !o.no), l = (db.value!.campaignTables.locations.find((x) => x.slug === slug)?.actions ?? []).filter(open), x = p.x.commission as unknown as { made: number } | undefined;
  switch (slug) {
    case 'the-grand-hall': return x && x.made < c.n && !t.used.commission ? 'Your commission has arrived.' : 'Buy, sell, commission, and recruit.';
    case 'the-chapel': { const hurt = p.heroes.filter((m) => m.hero.wounds), scar = p.heroes.filter((m) => m.hero.injuries.length); return p.dead.length ? raising(c) : hurt.length + scar.length ? [hurt.length ? `${names(hurt.map((m) => m.hero.name))}: Wounds.` : '', scar.length ? `${names(scar.map((m) => m.hero.name))}: injuries.` : ''].filter(Boolean).join(' ') : 'Nobody needs care.'; }
    case 'the-training-grounds': { const y = p.heroes.filter((m) => m.hero.lvl < 10 && trainingCost(db.value!, m.hero.lvl, m.hero.lvl + 1) <= p.coins); return y.length && open('town.train') ? `Ready for a Level: ${names(y.map((m) => m.hero.name))}.` : 'Nobody can train now.'; }
    case 'the-guild-of-keys': return p.x.contract ? 'A side contract is agreed.' : 'A side contract, or a look at the maps.';
    default: return l.length ? `${names(l.map((id) => nameOf(id)))}.` : 'Nothing to do here now.';
  }
}
export const Undone = ({ l, after }: { l: Left[]; after?: () => void }) => <ul class="undone">{l.map((x) => <li key={x.text} class={cx(x.lost && 'lost')}>{x.at ? <button type="button" onClick={() => { after?.(); to(`go/${x.at}`); }}><span><Money t={x.text} /></span><b>{nameOf(x.at) || (x.at === 'stronghold' ? 'The Stronghold' : db.value!.campaignTables.locations.find((y) => y.slug === x.at)?.name)}</b></button> : <div><span><Money t={x.text} /></span></div>}</li>)}</ul>;
function Front({ c }: { c: Campaign }) {
  const p = c.parties[0], plan = usePlan(c), l = useMemo(() => left(db.value!, c), [c]), [sure, ask] = useState(false), [gear, setGear] = useState(false), own = new Set(p.comps).size, price = c.ask?.options.find((o) => o.id.startsWith('comp.')), due = plan.seen.some((x) => !plan.off.includes(x.key));
  const ends = l.some((x) => x.ends), leave = (): void => { if (say('end')) { ask(false); to('go'); } };
  const tile = (slug: string, name: string, text: ComponentChildren, on?: () => void): ComponentChildren => <li key={slug}><button type="button" onClick={on ?? (() => to(`go/${slug}`))}><Picture id={ART[slug]} alt="" /><span><b>{name}</b><small>{typeof text === 'string' ? <Money t={text} /> : text}</small></span></button></li>;
  return (
    <div class="muster town">
      <Page title="Town" arms={11} wide>
        <Purse c={c} />
        <div class="town-cols">
          <div class="town-round"><Band title="The usual" /><Usually p={plan} c={c} />
            {l.length > 0 && <details class="more-of"><summary>What is left undone ({l.length})</summary><Undone l={l} /></details>}</div>
          <div><Band title="Places" />
            <ul class="places">{db.value!.campaignTables.locations.map((x) => tile(x.slug, x.name, news(c, x.slug)))}
              {tile('stronghold', 'The Stronghold', <>{own} of 5 Components.{price?.note ? <> The next: <Money t={price.note.replace(/^1 TAP, /, '')} />.</> : ''}</>)}
              {tile('hirelings', 'Hirelings', p.hirelings.length ? `${many(p.hirelings.length, 'Hireling')} in your service.` : 'Porters, guards, and animals.')}
              {tile('heroes', 'Heroes', `${many(p.heroes.length, 'Hero', 'Heroes')}.${p.vets.length ? ` ${many(p.vets.length, 'Legendary Veteran')}.` : ' The Roster, and retirement.'}`)}
              {tile('gear', 'Equipment', p.storage.length ? `${many(p.storage.length, 'thing')} in Storage.` : 'Who carries what.', () => setGear(true))}
            </ul></div>
        </div>
      </Page>
      <Strip />
      <footer class="page-foot"><Btn kind={due ? 'line' : 'main'} onClick={() => { if (l.some((x) => !x.late)) ask(true); else leave(); }}>Leave Town</Btn>{due && <Btn kind="main" no={plan.u ? undefined : 'One moment.'} onClick={plan.go}>Do the usual</Btn>}</footer>
      {gear && <GearDesk c={c} onClose={() => setGear(false)} />}
      {sure && <Sheet title={ends ? 'End the campaign?' : 'Leave Town?'} onClose={() => ask(false)} foot={ends ? <><Btn onClick={leave}>End the campaign</Btn><Btn kind="main" onClick={() => ask(false)}>Stay</Btn></> : <><Btn onClick={() => ask(false)}>Stay</Btn><Btn kind="main" onClick={leave}>Leave Town</Btn></>}>{!ends && <p class="quiet">This is left undone:</p>}<Undone l={l} after={() => ask(false)} /></Sheet>}
    </div>
  );
}
