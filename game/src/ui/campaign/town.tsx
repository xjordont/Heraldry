// The Town Phase, plainly: everything that can be done, where it is done, what it costs, and why it cannot be.
import { useMemo, useState } from 'preact/hooks';
import type { CampAsk, Campaign, Gear, Order } from '../../campaign/index.ts';
import type { Slot } from '../../engine/types.ts';
import { gear as gearOf, itemName } from '../../setup/create.ts';
import { Page } from '../app.tsx';
import { db, entry, nameOf } from '../book.ts';
import { show } from '../card.tsx';
import { Band, Btn, Coins, Label, Pips, Sheet, StatBar } from '../kit.tsx';
import { camp, does, HeroLine, many, Money, say, to, Word } from './parts.tsx';
import { Question, Settle, useChoice } from './question.tsx';

/** The options of a question of the Town, by the place where they are done. */
function places(a: CampAsk): { name: string; note?: string; ids: string[] }[] | undefined {
  const by = (l: [string, (id: string, ent: string) => boolean, string?][]): { name: string; note?: string; ids: string[] }[] => { const left = new Set(a.options.map((o) => o.id)); return l.map(([name, hit, note]) => { const ids = a.options.filter((o) => left.has(o.id) && hit(o.id, o.ent ?? '')).map((o) => o.id); for (const id of ids) left.delete(id); return { name, note, ids }; }).concat([{ name: 'Also', note: undefined, ids: [...left] }]).filter((g) => g.ids.length); };
  if (a.at === 'town.act') return [...(db.value?.campaignTables.locations ?? []).map((x) => ({ name: x.name, ids: a.options.filter((o) => entry(o.id)?.e.at === x.slug).map((o) => o.id) })), { name: 'The Stronghold', ids: a.options.filter((o) => o.id.startsWith('comp.')).map((o) => o.id) }, { name: 'Leaving', ids: a.options.filter((o) => o.id === 'end').map((o) => o.id) }].reduce((l, g, _i, all) => { const seen = new Set(all.flatMap((x) => x.ids)), rest = a.options.filter((o) => !seen.has(o.id)).map((o) => o.id); return g.name === 'The Stronghold' && rest.length ? [...l, { name: 'Hirelings', ids: rest }, g] : [...l, g]; }, [] as { name: string; ids: string[] }[]).filter((g) => g.ids.length);
  if (a.at === 'town.shop') return by([['Sell', (id) => id.startsWith('sell:')], ['Weapons', (_, e) => e.startsWith('wpn.')], ['Armour and shields', (_, e) => /^(arm|shd)\./.test(e)], ['Potions', (_, e) => e.startsWith('pot.')], ['Poisons', (_, e) => e.startsWith('psn.')], ['Scrolls', (_, e) => e.startsWith('scr.')], ['Special items', (_, e) => e.startsWith('itm.')], ['Gear', (_, e) => e.startsWith('gear.')]]);
  return undefined;
}
type Desk = 'gear' | 'sell' | 'retire' | 'dismiss' | 'assign';
const DESK: Record<Desk, string> = { gear: 'Equipment', sell: 'Sell finds', retire: 'Retire a Hero', dismiss: 'Dismiss a Hireling', assign: 'Post a Veteran' };
export function Town({ a, c }: { a: CampAsk; c: Campaign }) {
  const x = useChoice(a), p = c.parties[0], t = p.town, act = a.at === 'town.act', groups = useMemo(() => places(a), [a]), [desk, set] = useState<Desk | null>(null);
  const orders = (a.orders ?? []).filter((o): o is Desk => o === 'gear' || (o === 'sell' ? p.goods.some((g) => g.n || g.pair) : o === 'retire' ? p.heroes.length > 0 : o === 'dismiss' ? p.hirelings.length > 0 : o === 'assign' && p.vets.length > 0)), chosen = a.options.find((o) => o.id === x.ids[0]);
  return (
    <div class="muster">
      <Page title={act ? 'Town' : nameOf(a.ent, 'Town')} short="Town" arms={11} wide={act}>
        <StatBar cells={[['Treasury', <Coins key="c" n={p.coins} />], ['TAP', <Pips key="t" n={t?.tap ?? 0} of={Math.max(4, t?.tap ?? 0)} label="TAP" />], ...(t?.reserve ? [['Vault Reserve', <Coins key="r" n={t.reserve} />] as [string, any]] : []), ['Heroes', `${p.heroes.length}/8`]]} />
        {act && <p class="lede">Every action takes Town Action Points and Coins. What is not spent stays in the Treasury. TAP do not.</p>}
        {act && orders.length > 0 && <><p class="quiet">These take no TAP, as often as you like:</p><div class="row desk-row">{orders.map((o) => <Btn key={o} small onClick={() => set(o)}>{DESK[o]}</Btn>)}</div></>}
        <Question a={a} x={x} c={c} groups={groups} />
      </Page>
      <footer class="page-foot"><Settle a={a} x={x} verb={chosen && act ? chosen.id === 'end' ? 'Leave Town' : /^\d+c/.test(chosen.note ?? '') ? `${chosen.note!.split(',')[0]}: go` : 'Do this' : undefined} /></footer>
      {desk === 'gear' && <GearDesk c={c} onClose={() => set(null)} />}
      {desk && desk !== 'gear' && <OrderDesk k={desk} c={c} onClose={() => set(null)} />}
    </div>
  );
}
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
  const p = c.parties[0], book = db.value!, [at, setAt] = useState<{ from: string; i: number } | null>(null), item = at ? (at.from === 'storage' ? p.storage : p.heroes.find((m) => m.hero.id === at.from)?.hero.items as Gear[] | undefined)?.[at.i] : undefined, order = (o: Order): void => { if (say(o)) setAt(null); };
  const list = (from: string, l: readonly Gear[]) => <div class="lines">{l.map((it, i) => <button key={i} type="button" class="gear" onClick={() => setAt({ from, i })}><b>{it.q > 1 ? `${it.q} × ` : ''}{itemName(book, it)}</b><span class="cost">{it.slot ? slotName(it.slot) : 'Carried'}</span></button>)}{!l.length && <p class="quiet">Nothing.</p>}</div>;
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
        <ul class="choice-list">{[...p.heroes.map((m) => ({ id: m.hero.id, name: m.hero.name })), { id: 'storage', name: 'Storage' }].filter((y) => y.id !== at.from).map((y) => { const o: Order = { order: 'gear', op: 'move', from: at.from, i: at.i, to: y.id }, no = camp.peek()!.no(o); return <li key={y.id} class={`choice${no ? ' no' : ''}`}><button type="button" aria-disabled={no ? 'true' : undefined} onClick={() => { if (!no) order(o); }}><span><b>{y.name}</b>{no && <small class="why">{no}</small>}</span></button></li>; })}</ul>
      </>}
    </Sheet>
  );
}
interface Deal { name: string; note: string; o: Order; ent?: string }
/** The free orders that are not about equipment, one line for each. Each is asked twice, because none can be taken back. */
function OrderDesk({ k, c, onClose }: { k: Exclude<Desk, 'gear'>; c: Campaign; onClose: () => void }) {
  const p = c.parties[0], book = db.value!, [sure, set] = useState(-1);
  const l: Deal[] = k === 'sell' ? p.goods.flatMap((g): Deal[] => [...(g.n ? [{ name: g.name, note: `${g.n}c`, o: { order: 'sell', id: g.id }, ent: g.ent }] : []), ...(g.pair && p.goods.some((y) => y !== g && y.ent === g.ent) ? [{ name: `Two of them: ${g.name}`, note: `${g.pair + 2 * g.n}c together`, o: { order: 'sell', id: g.id, pair: 1 }, ent: g.ent }] : [])])
    : k === 'retire' ? p.heroes.map((m) => ({ name: m.hero.name, note: `Level ${m.hero.lvl}. The Treasury gains ${book.campaignTables.retirement.find((x) => x.level === m.hero.lvl)?.coins ?? 0}c, and Storage everything they carry.${m.hero.lvl >= 10 ? ' They become a Legendary Veteran.' : ''}`, o: { order: 'retire', hero: m.hero.id } }))
      : k === 'dismiss' ? p.hirelings.map((h) => ({ name: h.name, note: `${nameOf(h.entry)}. Nothing is paid back.`, o: { order: 'dismiss', id: h.id }, ent: h.entry }))
        : p.vets.flatMap((v) => p.comps.filter((x) => x !== v.comp).map((x) => ({ name: `${v.name} at ${nameOf(x)}`, note: 'A Legendary Veteran serves at one Component.', o: { order: 'assign', hero: v.id, comp: x }, ent: x })));
  return (
    <Sheet title={DESK[k]} cls="changer" onClose={onClose} foot={<Btn kind="main" onClick={onClose}>Done</Btn>}>
      <Word />
      <ul class="choice-list">{l.map((x, i) => { const no = camp.peek()!.no(x.o); return <li key={i} class={`choice${no ? ' no' : sure === i ? ' on' : ''}`}><button type="button" aria-disabled={no ? 'true' : undefined} onClick={() => { if (no) return; if (sure !== i) { set(i); return; } if (say(x.o)) set(-1); }}><span><b>{sure === i ? `Press again: ${x.name}` : x.name}</b><small><Money t={x.note} /></small>{no && <small class="why">{no}</small>}</span></button>{x.ent && <button type="button" class="card-link" onClick={() => show(x.ent)} aria-label={`Card: ${x.name}`}>Card</button>}</li>; })}</ul>
      {!l.length && <p class="quiet">Nothing is left here.</p>}
    </Sheet>
  );
}
