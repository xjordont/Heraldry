// The two roles of a scenario that has them: what each must do, and whose it is as soon as somebody knows.
import { dutiesOf } from '../game/brief.ts';
import type { Here } from '../game/terms.ts';
import { db } from './book.ts';
import { Rich } from './rich.tsx';

export function Duties({ scenario, at }: { scenario: string; at: Here }) {
  const l = dutiesOf(db.value!, scenario, at);
  return l.length ? <dl class="duties">{l.map((x) => <div key={x.role} class={x.whose === 'theirs' ? undefined : x.whose && 'yours'}><dt>{x.role}{x.whose && <small>{x.whose === 'mine' ? 'Your party' : x.whose === 'both' ? 'Both parties' : at.names?.[1] ?? 'The other party'}</small>}</dt><dd><Rich text={x.text} /></dd></div>)}</dl> : null;
}
