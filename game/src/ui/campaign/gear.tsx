// Everybody's equipment: before the first adventure, and in Town. Whoever owns a thing can hand it over, put it on, or put it away, without TAP.
import { useState } from 'preact/hooks';
import type { CampAsk, Campaign, Gear, Order } from '../../campaign/index.ts';
import type { Slot } from '../../engine/types.ts';
import { equipNo, gear as gearOf, itemName } from '../../setup/create.ts';
import { Page } from '../app.tsx';
import { db } from '../book.ts';
import { show } from '../card.tsx';
import { Band, Btn, Choices, Coins, Label, Sheet } from '../kit.tsx';
import { camp, does, HeroLine, many, say, to, Word } from './parts.tsx';
import { Question, Settle, useChoice } from './question.tsx';

export function Outfit({ a, c }: { a: CampAsk; c: Campaign }) {
  const [desk, set] = useState(false), p = c.parties[0], x = useChoice(a), pick = a.at !== 'setup.outfit';
  if (pick) return <div class="muster"><Page title={c.parties[0].name} arms={6}><Question a={a} x={x} c={c} /></Page><footer class="page-foot"><Settle a={a} x={x} /></footer></div>;
  return (
    <div class="muster">
      <Page title="Make ready" arms={6}>
        <h2 class="asked">{a.title}</h2>
        <p class="lede">{p.name}: {many(p.heroes.length, 'Hero', 'Heroes')}, <Coins n={p.coins} /> in the Treasury, and {p.storage.length ? many(p.storage.length, 'thing') : 'nothing'} in Storage.</p>
        <ul class="roster">{p.heroes.map((m) => <HeroLine key={m.hero.id} m={m} leader={p.leader === m.hero.id} onClick={() => to(`hero/${m.hero.id}`)} />)}</ul>
        <Btn onClick={() => set(true)}>Equipment</Btn>
        <Word />
      </Page>
      <footer class="page-foot"><Btn kind="main" onClick={() => { if (say(a.options[0].id)) to(); }}>Ready</Btn></footer>
      {desk && <GearDesk c={c} onClose={() => set(false)} />}
    </div>
  );
}
const WHERE: Partial<Record<Slot, string>> = { main: 'Main hand', off: 'Off hand', both: 'Both hands', ring1: 'First ring', ring2: 'Second ring' };
const slotName = (s: string): string => WHERE[s as Slot] ?? s.replace(/^./, (y) => y.toUpperCase());
/** Everybody's things: hand them over, put them on, or put them away. */
export function GearDesk({ c, onClose }: { c: Campaign; onClose: () => void }) {
  const p = c.parties[0], book = db.value!, [at, setAt] = useState<{ from: string; i: number } | null>(null), [one, setOne] = useState<'one' | 'all'>('one'), item = at ? (at.from === 'storage' ? p.storage : p.heroes.find((m) => m.hero.id === at.from)?.hero.items as Gear[] | undefined)?.[at.i] : undefined, order = (o: Order): void => { if (say(o)) setAt(null); }, all = item && item.q > 1 && one === 'all' ? item.q : 1;
  const list = (from: string, l: readonly Gear[]) => <div class="lines">{l.map((it, i) => <button key={i} type="button" class="gear" onClick={() => { setOne('one'); setAt({ from, i }); }}><b>{it.q > 1 ? `${it.q} × ` : ''}{itemName(book, it)}</b><span class="cost">{it.slot ? slotName(it.slot) : 'Carried'}</span></button>)}{!l.length && <p class="quiet">Nothing.</p>}</div>;
  const fits = item ? gearOf(book).slotOf(item) : null, slots: string[] = fits === 'hands' ? ['main', 'off', 'both'] : fits === 'ring' ? ['ring1', 'ring2'] : fits ? [fits] : [];
  const wear = (slot: string): Order => ({ order: 'gear', op: 'wear', hero: at!.from, i: at!.i, slot });
  return (
    <Sheet title={item ? itemName(book, item) : 'Equipment'} cls="changer" onClose={item ? () => setAt(null) : onClose} foot={<Btn kind="main" onClick={item ? () => setAt(null) : onClose}>{item ? 'Back' : 'Done'}</Btn>}>
      <Word />
      {!item || !at ? <>
        <p class="quiet">Press a thing to hand it over, put it on, or put it away.</p>
        {p.heroes.map((m) => <section key={m.hero.id}><Band title={m.hero.name} right={<button type="button" class="band-btn" onClick={() => say({ order: 'gear', op: 'dress', hero: m.hero.id })} aria-label={`Equip ${m.hero.name} for me`}>For me</button>} />{list(m.hero.id, m.hero.items as Gear[])}</section>)}
        <Band title="Storage" />{list('storage', p.storage)}
      </> : <>
        <p>{does(item.e, 200)}</p>
        <Btn kind="plain" onClick={() => show(item.e)}>Card</Btn>
        {at.from !== 'storage' && slots.length > 0 && <><Label>Put it on</Label><ul class="choice-list">{slots.map((s) => { const no = item.slot === s ? 'It is there now.' : camp.peek()!.no(wear(s)); return <li key={s} class={`choice${no ? ' no' : ''}`}><button type="button" aria-disabled={no ? 'true' : undefined} onClick={() => { if (!no) order(wear(s)); }}><span><b>{slotName(s)}</b>{no && <small class="why">{no}</small>}</span></button></li>; })}</ul></>}
        {item.slot && <Btn onClick={() => order({ order: 'gear', op: 'stow', hero: at.from, i: at.i })}>Put it away</Btn>}
        <Label>Hand it over</Label>
        {item.q > 1 && <Choices label="How many" value={one} options={[['one', 'One of them'], ['all', `All ${item.q}`]]} onChange={setOne} />}
        <ul class="choice-list">{[...p.heroes.map((m) => ({ id: m.hero.id, name: m.hero.name })), { id: 'storage', name: 'Storage' }].filter((y) => y.id !== at.from).map((y) => { const o: Order = { order: 'gear', op: 'move', from: at.from, i: at.i, q: all, to: y.id }, no = camp.peek()!.no(o), who = p.heroes.find((m) => m.hero.id === y.id)?.hero, idle = !no && who && slots.length ? equipNo(book, who, item) : null; return <li key={y.id} class={`choice${no ? ' no' : ''}`}><button type="button" aria-disabled={no ? 'true' : undefined} onClick={() => { if (!no) order(o); }}><span><b>{y.name}</b>{no ? <small class="why">{no}</small> : idle ? <small>Could carry it, but not use it. {idle}</small> : slots.length > 0 && who ? <small>Can use it.</small> : null}</span></button></li>; })}</ul>
      </>}
    </Sheet>
  );
}
