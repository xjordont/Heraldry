// Heroes of the roster who fight at another Level than their own: what was chosen for them, name by name.
import type { HeroRecord } from '../engine/api.ts';
import * as R from '../game/roster.ts';
import { sheet } from '../setup/create.ts';
import { db, nameOf } from './book.ts';
import { show } from './card.tsx';
import { kept } from './kept.ts';
import { cx } from './kit.tsx';

const AB = ['STR', 'DEX', 'INT', 'SPI'];
export function Raised({ heroes, open }: { heroes: readonly HeroRecord[]; open?: boolean }) {
  const d = db.value, r = kept.value;
  if (!d || !r) return null;
  const l = heroes.flatMap((h) => { const m = r.heroes.find((x) => x.id === h.id), was = m && m.lvl !== h.lvl ? R.view(d, m).hero : null; return was ? [{ h, was, up: h.lvl > was.lvl }] : []; });
  if (!l.length) return null;
  const up = l.some((x) => x.up), lvl = heroes[0].lvl, body = <ul>{l.map(({ h, was, up }) => {
    const [a, b] = up ? [was, h] : [h, was], new1 = (x: readonly string[], y: readonly string[]): string[] => y.filter((i) => !x.includes(i)), hp = sheet(d, b).hp - sheet(d, a).hp;
    const nums = [`${hp} Max HP`, ...AB.flatMap((n, i) => (b.ab[i] > a.ab[i] ? [`${b.ab[i] - a.ab[i]} ${n}`] : []))].map((x) => `${up ? '+' : '-'}${x}`), ids = [...new1(a.talents, b.talents), ...new1(a.powers, b.powers)];
    return <li key={h.id}><p><b>{h.name}</b>, Level {was.lvl}{up ? ': ' : ', comes as they were then: '}{nums.join(', ')}{ids.length ? ',' : '.'}{ids.map((id, i) => <span key={id}>{' '}<span class="whole">{up ? '' : 'without '}<button type="button" class="inline-item" onClick={() => show(id)}>{nameOf(id)}</button>{i < ids.length - 1 ? ',' : '.'}</span></span>)}</p></li>;
  })}</ul>;
  return (
    <details class={cx('more-of raised')} open={open}>
      <summary>{up ? `Raised to Level ${lvl}: what was chosen for you` : `Fighting as at Level ${lvl}`}</summary>
      {body}
      <p class="quiet">For this battle only: your roster stays as it is.{up && ' To choose for yourself, edit the Hero under Heroes, and open Levels.'}</p>
    </details>
  );
}
