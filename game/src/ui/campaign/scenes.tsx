// The choice between two Core Scenarios that the Map Room gives: what each asks, how long it lasts, what presses, and how it is lost.
import type { CampAsk, Campaign } from '../../campaign/index.ts';
import { aim, facts } from '../../game/brief.ts';
import type { Here } from '../../game/terms.ts';
import { db, nameOf } from '../book.ts';
import { show } from '../card.tsx';
import { cx, Lozenge, Picture } from '../kit.tsx';
import { Facts, pictureOf } from '../muster.tsx';
import { Rich } from '../rich.tsx';
import type { Choice } from './question.tsx';

export function Scenes({ a, x, c }: { a: CampAsk; x: Choice; c: Campaign }) {
  const v = c.adv!, solo = c.mode === 'solo', at: Here = { mode: solo ? 'pve' : 'pvpve', size: v.size || c.size, apl: Math.max(1, v.apl[0] ?? 1) }, terms = a.options.map((o) => facts(db.value!, o.id, at.mode, at)), lose = terms.map((l) => l.find((f) => f.k === 'lose')?.text), same = lose.every((t) => t && t === lose[0]);
  return (
    <>
      <ul class="scenes-to-choose" role="radiogroup" aria-label={a.title}>{a.options.map((o, i) => { const on = x.ids.includes(o.id); return (
        <li key={o.id} class={cx(on && 'on')}>
          <button type="button" role="radio" aria-checked={on} onClick={() => x.flip(o.id)}><Picture id={pictureOf({ id: o.id, climate: v.climate })} alt="" /><span><b>{nameOf(o.id, o.label)}</b><i aria-hidden="true">{on && <Lozenge />}</i></span><p><Rich text={aim(db.value!, o.id, at.mode, at)} links={false} /></p></button>
          <Facts l={terms[i].filter((f) => f.k === 'rounds' || f.k === 'clock' || f.k === 'exits' || (f.k === 'lose' && !same))} small />
          <button type="button" class="card-link" onClick={() => show(o.id)} aria-label={`Card: ${o.label}`}>The whole scenario</button>
        </li>); })}</ul>
      {same && <details class="more-of"><summary>What loses either of them</summary><Facts l={[{ head: 'What loses', text: lose[0]! }]} small /></details>}
    </>
  );
}
