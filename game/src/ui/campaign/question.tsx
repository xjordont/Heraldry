// Any question of a campaign, as a list to choose from: what each choice costs, what it does, and why it is not possible. A choice is
// made by pressing it, and settled by the button at the foot.
import type { ComponentChildren } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import type { CampAsk, Campaign, Option } from '../../campaign/index.ts';
import { apl } from '../../setup/advance.ts';
import { artFor } from '../assets.ts';
import { entry } from '../book.ts';
import { show } from '../card.tsx';
import { Btn, Check, cx, Label, Lozenge, Picture } from '../kit.tsx';
import { Rich } from '../rich.tsx';
import { camp, CLIMATE, does, HeroLine, Money, opening, say, to, word, Word } from './parts.tsx';

import { Scenes } from './scenes.tsx';

export interface Choice { ids: string[]; flip: (id: string) => void; ready: boolean; label: string }
/** What is chosen for the open question, and what the button at the foot may say. */
export function useChoice(a: CampAsk | null): Choice {
  const [ids, set] = useState<string[]>([]), min = a?.min ?? 1, max = a?.max ?? min;
  useEffect(() => { set([]); }, [a?.n]);
  const flip = (id: string): void => { word.value = null; set((l) => (l.includes(id) ? l.filter((x) => x !== id) : max === 1 ? [id] : l.length < max ? [...l, id] : l)); };
  const names = ids.map((x) => a?.options.find((o) => o.id === x)?.label).filter(Boolean) as string[];
  return { ids: ids.filter((x) => a?.options.some((o) => o.id === x)), flip, ready: !!a && names.length >= min && names.length <= max, label: names.length === 1 ? names[0] : names.length ? `${names.length} chosen` : '' };
}
const LONG = 12;
export function OptionRow({ o, on, onClick, c, many: multi }: { o: Option; on: boolean; onClick: () => void; c: Campaign; many?: boolean }) {
  const m = c.parties[0].heroes.find((x) => x.hero.id === o.id), card = [o.ent, o.id].find((x) => x && entry(x)?.e.id === x);
  if (m) return <HeroLine m={m} on={on} no={o.no} note={o.note ? <Money t={o.note} /> : undefined} leader={c.parties[0].leader === m.hero.id} onClick={() => { if (!o.no) onClick(); }}><button type="button" class="card-link" onClick={() => to(`hero/${m.hero.id}`)} aria-label={`Hero record of ${m.hero.name}`}>Record</button></HeroLine>;
  const text = does(card);
  return (
    <li class={cx('choice', on && 'on', o.no && 'no')}>
      <button type="button" role={multi ? 'checkbox' : 'radio'} aria-checked={on} aria-disabled={o.no ? 'true' : undefined} onClick={() => { if (o.no) word.value = { text: o.no, bad: true }; else onClick(); }}>
        <span><b>{o.label}</b>{o.note && <em><Money t={o.note} /></em>}{text && !text.includes(o.label) && <small><Rich text={text} links={false} /></small>}{o.no && <small class="why"><Money t={o.no} /></small>}</span><i aria-hidden="true">{on && <Lozenge />}</i>
      </button>
      {card && <button type="button" class="card-link" onClick={() => show(card)} aria-label={`Card: ${o.label}`}>Card</button>}
    </li>
  );
}
/** The options in groups. What is possible stands first in each, and long lists can be searched. */
export function Options({ a, x, c, groups }: { a: CampAsk; x: Choice; c: Campaign; groups?: { name: string; note?: string; ids: string[] }[] }) {
  const [find, setFind] = useState(''), [all, setAll] = useState(a.at === 'town.act'), long = a.options.length > LONG, open = a.options.filter((o) => !o.no).length, multi = (a.max ?? a.min ?? 1) > 1;
  useEffect(() => { setFind(''); setAll(a.at === 'town.act'); }, [a.n]);
  const words = find.toLowerCase().trim(), seen = (o: Option): boolean => (!long || all || !o.no || !open) && (!words || o.label.toLowerCase().includes(words)), list = groups ?? [{ name: '', ids: a.options.map((o) => o.id) }];
  const rows = (ids: string[]): Option[] => ids.map((id) => a.options.find((o) => o.id === id)).filter((o): o is Option => !!o && seen(o)).sort((p, q) => Number(!!p.no) - Number(!!q.no));
  const hidden = a.options.length - open;
  return (
    <>
      {long && <div class="narrow"><label class="input"><span>Find</span><input type="search" value={find} onInput={(e) => setFind(e.currentTarget.value)} /></label>{hidden > 0 && open > 0 && <Check on={all} onChange={setAll}>Show what is not possible too ({hidden})</Check>}</div>}
      {list.map((g) => { const l = rows(g.ids); return l.length ? <section key={g.name}>{g.name && <Label>{g.name}</Label>}{g.note && <p class="quiet"><Rich text={g.note} /></p>}<ul class="choice-list" role={multi ? 'group' : 'radiogroup'} aria-label={g.name || a.title}>{l.map((o) => <OptionRow key={o.id} o={o} on={x.ids.includes(o.id)} onClick={() => x.flip(o.id)} c={c} many={multi} />)}</ul></section> : null; })}
      {!list.some((g) => rows(g.ids).length) && <p class="quiet">Nothing here has that name.</p>}
    </>
  );
}
/** The six Climates, with their pictures. */
function Climates({ a, x }: { a: CampAsk; x: Choice }) {
  return <div class="climates" role="radiogroup" aria-label={a.title}>{a.options.map((o) => <button key={o.id} type="button" role="radio" aria-checked={x.ids.includes(o.id)} class={cx(x.ids.includes(o.id) && 'on', !CLIMATE[o.id] && 'plain')} onClick={() => x.flip(o.id)}>{CLIMATE[o.id] && <Picture id={artFor(`cli.${o.id}`)} alt="" />}<span><b>{CLIMATE[o.id] ?? o.label}</b><small>{CLIMATE[o.id] ? opening(CLIMATE[o.id].toLowerCase().replace(/ /g, '-'), 1) : 'One of the six, by the roll of a die.'}</small></span><i aria-hidden="true">{x.ids.includes(o.id) && <Lozenge />}</i></button>)}</div>;
}
const HELP: Record<string, string> = {
  party: 'Everybody else stays on the Bench. **APL** follows from the Levels of those who go, and it decides how strong the Monsters are, and what the adventure pays.',
  climate: 'Choose one, or let the die decide. The Core Scenario within it is rolled.',
  scenario: 'You studied the maps in Town, so you choose which of the two is played.',
  leader: 'Their **INT** and **SPI** are added to the Initiative roll.',
};
/** The body of a question. The foot belongs to the page: <Settle />. */
export function Question({ a, x, c, groups, children }: { a: CampAsk; x: Choice; c: Campaign; groups?: Parameters<typeof Options>[0]['groups']; children?: ComponentChildren }) {
  const min = a.min ?? 1, max = a.max ?? min, going = a.at === 'party' ? x.ids.map((id) => c.parties[0].heroes.find((m) => m.hero.id === id)?.hero).filter((h) => !!h) : [], text = !groups && a.ent && !a.ent.startsWith('rule.') && !a.options.some((o) => o.ent) && !HELP[a.at] ? does(a.ent, 320) : '';
  return (
    <section class="question" aria-label={a.title}>
      <h2 class="asked"><Money t={a.title} /></h2>
      {HELP[a.at] && <p class="quiet"><Rich text={HELP[a.at]} /></p>}
      {text && <p class="quiet"><Rich text={text} /></p>}
      {max > 1 && <p class="ask" role="status">{min === max ? `${x.ids.length} of ${max} chosen.` : `${x.ids.length} chosen, and ${min} to ${max} are allowed.`}{going.length ? ` With them, the adventure has APL ${apl(going)}.` : ''}</p>}
      {children}
      {a.at === 'climate' ? <Climates a={a} x={x} /> : a.at === 'scenario' ? <Scenes a={a} x={x} c={c} /> : <Options a={a} x={x} c={c} groups={groups} />}
      <Word />
    </section>
  );
}
/** Choose for me, back, and the button that settles it. */
export function Settle({ a, x, verb, then }: { a: CampAsk; x: Choice; verb?: string; then?: () => void }) {
  const min = a.min ?? 1, multi = (a.max ?? min) > 1;
  const forMe = (): void => {
    const s = camp.peek()!.suggest();
    if (!s) return;
    const l = typeof s.answer === 'string' ? [s.answer] : Array.isArray(s.answer) ? s.answer : null;
    if (!l) { if (say(s.answer)) word.value = { text: s.why }; return; }
    for (const id of x.ids) if (!l.includes(id)) x.flip(id);
    for (const id of l) if (!x.ids.includes(id)) x.flip(id);
    word.value = { text: s.why };
  };
  return <><Btn onClick={forMe}>Choose for me</Btn>{a.back && <Btn onClick={() => say('back')}>Back</Btn>}<Btn kind="main" no={x.ready ? undefined : 'Choose first'} onClick={() => { if (!x.ready) { word.value = { text: multi ? `Choose ${min} at least.` : 'Choose one of these first.', bad: true }; return; } if (say(x.ids.length === 1 && !multi ? x.ids[0] : x.ids)) then?.(); }}>{x.ready ? <Money t={verb ?? (x.label.length < 30 ? x.label : 'Take it')} /> : 'Choose'}</Btn></>;
}
