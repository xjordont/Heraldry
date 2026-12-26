// The Triumph Finale of a solo campaign: the choice to attempt it, the Boss with a large picture, and what has to be done there.
import type { CampAsk, Campaign } from '../../campaign/index.ts';
import { bossHp, flawless } from '../../game/town.ts';
import { apl } from '../../setup/advance.ts';
import { artFor } from '../assets.ts';
import { entry, flavourOf, nameOf, textOf } from '../book.ts';
import { show } from '../card.tsx';
import { Brush, Btn, cx, Label, Lozenge, Picture, StatBar, Tag } from '../kit.tsx';
import { Rich } from '../rich.tsx';
import { Money, opening, Said, Troop, Word } from './parts.tsx';
import type { Choice } from './question.tsx';

const part = (id: string, label: string): string => new RegExp(`\\*\\*${label}:\\*\\*\\s*([^\\n]+)`).exec(textOf(entry(id)?.e))?.[1] ?? '';
/** Attempt it, or not yet: what it means either way. */
export function Attempt({ a, c, x }: { a: CampAsk; c: Campaign; x: Choice }) {
  const p = c.parties[0], going = p.heroes.filter((m) => p.active.includes(m.hero.id)), weak = flawless(c);
  const say: Record<string, string> = { yes: 'You choose the Climate and the battlefield, or roll for them. The dice name the Triumph Boss and the objective.', no: 'This expedition goes ahead as usual, and the same question comes before the next one.' };
  return (
    <section class="question finale" aria-label={a.title}>
      <Picture id="ART-END-THE-CAMPAIGN-CYCLE" cls="entry-art scenario" alt="" eager />
      <header class="muster-head"><Tag>Triumph Finale</Tag><h2>The last expedition</h2><Brush /></header>
      <Said t={opening('1154-triumph-finale', 1)} />
      <p>Five Components stand, and the party has APL {apl(going.map((m) => m.hero))}. Win the Triumph Finale, and the campaign ends in Triumph. Lose it, and the campaign is lost: there is no Aftermath, and no other Town Phase.</p>
      <Label>They would go</Label><Troop l={going} />
      {weak.map((t) => <p key={t} class="said"><Money t={t} /></p>)}
      <h2 class="asked">Attempt the Triumph Finale?</h2>
      <ul class="choice-list" role="radiogroup" aria-label={a.title}>{a.options.map((o) => <li key={o.id} class={cx('choice', x.ids.includes(o.id) && 'on', o.no && 'no')}><button type="button" role="radio" aria-checked={x.ids.includes(o.id)} aria-disabled={o.no ? 'true' : undefined} onClick={() => { if (!o.no) x.flip(o.id); }}><span><b>{o.label}</b><small>{say[o.id]}</small>{o.no && <small class="why">{o.no}</small>}</span><i aria-hidden="true">{x.ids.includes(o.id) && <Lozenge />}</i></button></li>)}</ul>
      <Word />
    </section>
  );
}
/** Party's choice: every Triumph Boss, with a picture. */
export function Bosses({ a, x }: { a: CampAsk; x: Choice }) {
  return <section class="question" aria-label={a.title}><h2 class="asked">{a.title}</h2><p class="quiet">The die leaves it to the party.</p><ul class="bosses" role="radiogroup" aria-label={a.title}>{a.options.map((o) => { const mon = o.id.replace('tboss.', 'mon.'), e = entry(mon)?.e, on = x.ids.includes(o.id); return <li key={o.id} class={cx(on && 'on')}><button type="button" role="radio" aria-checked={on} onClick={() => x.flip(o.id)}><Picture id={artFor(mon)} alt="" /><span><b>{o.label}</b><small>{flavourOf(e)?.split(/(?<=[.!?])\s/)[0]}</small></span><i aria-hidden="true">{on && <Lozenge />}</i></button><button type="button" class="card-link" onClick={() => show(mon)} aria-label={`Card: ${o.label}`}>Card</button></li>; })}</ul><Word /></section>;
}
/** The Boss steps forward, and says what the last battle is about. */
export function Arrival({ c }: { c: Campaign }) {
  const f = c.adv!.finale as { ground: string; boss: string }, e = entry(f.boss)?.e, goal = c.adv!.scenario, hp = bossHp(e?.hp, c.parties[0].active.length);
  return (
    <div class="arrival">
      <Picture id={artFor(f.boss)} cls="boss-art" alt="" eager />
      <header class="muster-head"><Tag>Triumph Finale</Tag><h2>{nameOf(f.boss)}</h2><Brush /></header>
      <Said t={flavourOf(e) ?? ''} />
      {e && <StatBar cells={[['HP', String(hp.n)], ['AV', String(e.av?.raw ?? e.av ?? '')], ['SPD', `${e.spd?.raw ?? e.spd ?? ''}"`], ['Level', String(e.lvl ?? '')]]} />}
      {hp.each && <p class="quiet">{hp.each} HP for each Hero of the party who sets out.</p>}
      <div class="row"><Btn small onClick={() => show(f.boss)}>Card of the Boss</Btn></div>
      <Label>{nameOf(goal)}</Label>
      {part(goal, 'Special Rules') && <p><Rich text={part(goal, 'Special Rules')} /></p>}
      {part(goal, 'Victory') && <p class="aim"><b>Victory:</b> <Rich text={part(goal, 'Victory')} /></p>}
      {part(goal, 'Failure') && <p><b>Failure:</b> <Rich text={part(goal, 'Failure')} /></p>}
      <p class="quiet">The battlefield is that of {nameOf(f.ground)}. Its own objective is not played.</p>
      <Btn small kind="plain" onClick={() => show(goal)}>All of the objective</Btn>
    </div>
  );
}
