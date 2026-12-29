// The Hero record of the book (assets/hero-record) on a screen: the same fields in the same order, filled in. For a Hero outside of a battle.
import type { ComponentChildren } from 'preact';
import { useMemo } from 'preact/hooks';
import type { Db } from '../data/load.ts';
import type { HeroRecord } from '../engine/api.ts';
import type { ItemInst } from '../engine/types.ts';
import { faceFor } from '../game/faces.ts';
import { bonuses, type Making } from '../game/roster.ts';
import { equipNo, gear, itemName, sheet, stopsCasting } from '../setup/create.ts';
import { arsenal, type Arm } from './arms.ts';
import { artFor } from './assets.ts';
import { db, entry, nameOf, textOf, type Entry } from './book.ts';
import { show } from './card.tsx';
import { Coins, cx, Face, inches, Mark } from './kit.tsx';
import { list } from './log.ts';
import { filled, whoOf } from './reckon.ts';
import { Rich } from './rich.tsx';

const AB = ['STR', 'DEX', 'INT', 'SPI'] as const, SIZES = { S: 'Small', M: 'Medium', L: 'Large', H: 'Huge' };
export const plus = (n: number): string => (n > 0 ? `+${n}` : `${n}`);
export const one = (n: number): string => (Number.isInteger(n) ? `${n}` : n.toFixed(1));
/** '**Name [1 AP]:** What it does.' apart: the cost, and the words. */
export function said(e: Entry | undefined): { cost: string; text: string } {
  const t = textOf(e).replace(/^\s*- /, ''), m = /^\*\*[^*[]*(?:\[([^\]]*)\])?[^*]*\*\*:?\s*([\s\S]*)$/.exec(t);
  return m ? { cost: m[1] ?? '', text: m[2] } : { cost: '', text: t };
}
/** The last cell of a printed table row: the traits of a weapon or of armour. */
const cells = (e: Entry | undefined): string[] => textOf(e).split(/(?<!\\)\|/).slice(1, -1).map((x) => x.trim());
const lastCell = (e: Entry | undefined): string => { const x = cells(e).at(-1) ?? ''; return x === '-' ? '' : x; };
const quals = (it: ItemInst): string => (it.qual ?? []).map((q) => `**${nameOf(q)}**`).join(', ');
const ItemName = ({ it, d }: { it: ItemInst; d: Db }) => <button type="button" class="rec-item" onClick={() => show(it.e)}>{itemName(d, it)}{it.q > 1 && <> × {it.q}</>}</button>;
/** What each weapon does in the hands of this Hero, by the engine. */
function reckon(d: Db, h: HeroRecord): Map<number, (Arm & { two: boolean })[]> {
  const of = arsenal(d, h), g = gear(d);
  return new Map(h.items.flatMap((it, i) => { const w = g.weapon(it); return w && !g.shield(it) && it.q > 0 ? [[i, (w.hands === 2 ? [true] : w.versatile ? [false, true] : [false]).flatMap((both) => of(it, both).map((x) => ({ ...x, two: both && w.hands !== 2 })))]] : []; }));
}

const Field = ({ name, children, cls }: { name: string; children: ComponentChildren; cls?: string }) => <div class={cx('rec-field', cls)}><dt><i />{name}<i /></dt><dd>{children}</dd></div>;
export const Attr = ({ name, value, note }: { name: string; value: ComponentChildren; note?: string }) => (
  <div class="rec-shield"><svg viewBox="-1 -1 25 29.14" aria-hidden="true"><path d="M0 0.6C4 -0.4 8 0.5 11.5 0C15 0.5 19 -0.4 23 0.6L23 11.8C23 21 14.6 24 11.5 27.1C8.4 24 0 21 0 11.8Z" /></svg><dt>{name}</dt><dd>{value}{note && <small>{note}</small>}</dd></div>
);
const Torn = ({ children }: { children: ComponentChildren }) => <h3 class="rec-band"><span>{children}</span></h3>;
type Col = { h: string; k: 'key' | 'val' | 'txt' };
/** A table of the record. On a narrow page each row becomes an entry, as in the Codex. */
const Table = ({ cols, rows, cls }: { cols: Col[]; rows: { key: string; c: ComponentChildren[]; off?: boolean }[]; cls?: string }) => (
  <div class={cx('ledger wide rec-table', cls)}><table><thead><tr>{cols.map((c) => <th key={c.h} scope="col" class={c.k}>{c.h}</th>)}</tr></thead><tbody>{rows.map((r) => <tr key={r.key} class={r.off ? 'off' : undefined}>{r.c.map((x, i) => <td key={i} class={cx(cols[i].k, (x === '' || x === null || x === undefined) && 'none')} data-label={cols[i].h}>{x === '' || x === null || x === undefined ? '-' : x}</td>)}</tr>)}</tbody></table></div>
);

/** What the armour and the shield take from DEX, and which of them do. */
export function penOf(d: Db, h: HeroRecord): { pen: number; by: ItemInst[] } {
  const g = gear(d), l = h.items.map((it) => ({ it, n: Math.min(0, (it.slot === 'chest' ? g.armour(it)?.dexPen : it.slot === 'off' || it.slot === 'main' ? g.shield(it)?.dexPen : 0) || 0) })).filter((x) => x.n);
  return { pen: l.reduce((n, x) => n + x.n, 0), by: l.map((x) => x.it) };
}
export interface RecordProps {
  hero: HeroRecord; coins: number; storage?: readonly ItemInst[];
  /** Shows what the dice brought. */
  made?: Making;
  /** The picture of this Hero, where the roster or the campaign has given them one. */
  face?: string;
  /** The printed line about a ready-made Hero. */
  epithet?: string; note?: string;
}
export function HeroRecordPage({ hero: h, face, coins, storage = [], made, epithet, note }: RecordProps) {
  const d = db.value!, s = useMemo(() => sheet(d, h), [d, h]), g = gear(d), arms = useMemo(() => reckon(d, h), [d, h]), k = d.classes.get(h.cls), trad = k.powers?.trad;
  const pic = [face, h.portrait].find((x) => x && artFor(x)) ?? faceFor({ ...h, portrait: undefined }), chest = h.items.find((x) => x.slot === 'chest'), shield = h.items.find((x) => (x.slot === 'off' || x.slot === 'main') && g.shield(x)), { pen, by } = penOf(d, h);
  const place = (it: ItemInst): string => (it.slot === 'both' ? 'In both hands' : it.slot === 'main' || it.slot === 'off' ? 'In hand' : it.slot === 'chest' ? 'Worn' : it.slot ? 'Worn' : 'Carried');
  const armour = [['Chest', chest, chest && g.armour(chest)], ['Shield', shield, shield && g.shield(shield)]] as const;
  const weapons = h.items.map((it, i) => ({ it, i, w: g.weapon(it) })).filter((x) => x.w && x.it.q > 0 && !x.it.e.startsWith('gear.') && !g.shield(x.it)).sort((a, b) => Number(!!b.it.slot) - Number(!!a.it.slot));
  // Weapons of one kind are one line, which says how many of them are in hand.
  const alike = new Map<string, typeof weapons>();
  for (const x of weapons) { const k = `${x.it.e}|${(x.it.qual ?? []).join()}|${x.it.plus ?? 0}|${x.it.name ?? ''}`; alike.set(k, [...(alike.get(k) ?? []), x]); }
  const where = (l: typeof weapons): string => { const all = l.reduce((n, x) => n + x.it.q, 0), both = l.some((x) => x.it.slot === 'both') ? 1 : 0, hand = l.filter((x) => x.it.slot === 'main' || x.it.slot === 'off').length, rest = all - both - hand; return all === 1 ? (both || hand ? place(l[0].it) : '') : [both ? '1 in both hands' : '', hand ? `${hand} in hand` : '', rest ? `${rest} carried` : ''].filter(Boolean).join(', '); };
  const other = h.items.filter((it) => it !== chest && it !== shield && !weapons.some((x) => x.it === it) && it.q > 0);
  const effect = (it: ItemInst): ComponentChildren => { const e = entry(it.e)?.e, a = g.armour(it), sh = g.shield(it), x = a ?? sh; return x ? `AD ${x.ad ? `d${x.ad}` : 'None'}${x.av ? `, AV +${x.av}` : ''}${x.dexPen ? `, DEX Pen ${x.dexPen}` : ''}. ${equipNo(d, h, it) ?? ''}` : <Rich text={e?.effect ?? lastCell(e)} />; };
  const powers = h.powers.map((p) => entry(p)?.e).filter((e): e is Entry => !!e), tal = [
    ...d.ancestries.get(h.anc).traits.map((t) => ({ id: t, type: nameOf(h.anc) })), { id: h.bg, type: 'Background' },
    ...h.talents.map((t) => { const x = d.talents.get(t); return { id: t, type: x.cls ? `${x.tier![0].toUpperCase()}${x.tier!.slice(1)} ${nameOf(h.cls)}` : `General, ${x.list}` }; }),
    ...k.abilities.filter((x) => (d.classAbilities.find(x)?.level ?? 1) <= h.lvl).map((x) => ({ id: x, type: `Level ${d.classAbilities.find(x)?.level ?? 1}` })),
  ];
  const pick = (id: string): string => { const p = h.picks?.[id]; if (!p) return ''; const o = d.ancestryTraits.find(id)?.options?.find((x) => x.id === p); return o?.name ?? (nameOf(p) || nameOf(`pow.arcane.${p}`) || p[0].toUpperCase() + p.slice(1).replace(/-/g, ' ')); };
  const words = (id: string): ComponentChildren => { const e = entry(id)?.e, p = pick(id), o = d.ancestryTraits.find(id)?.options?.find((x) => x.id === h.picks?.[id]) as { effect?: string } | undefined; return <>{p && <><b>{p}.</b> </>}<Rich text={filled(o?.effect ?? (id === h.bg ? e?.rule ?? '' : said(e).text), who)} /></>; };
  const who = useMemo(() => whoOf(d, h), [d, h]), luck = made ? bonuses(d, made) : [];
  return (
    <article class="record" aria-label={`Hero record of ${h.name}`}>
      <header class="rec-head">
        <div class="rec-title"><p>Heraldry Skirmish</p><h2>Hero Record</h2></div>
        <div class="rec-arms"><Face of={pic} name={h.name} /><span class="rec-level"><small>Level</small><b>{h.lvl}</b></span></div>
        <dl class="rec-id"><Field name="Name" cls="name">{h.name}</Field><Field name="Class">{nameOf(h.cls)}</Field><Field name="Ancestry">{nameOf(h.anc)}</Field><Field name="Background">{nameOf(h.bg)}</Field></dl>
      </header>
      {epithet && <p class="flavour">{epithet}</p>}
      <dl class="rec-shields">
        {AB.map((a, i) => <Attr key={a} name={a} value={plus(s.ab[i] + (a === 'DEX' ? pen : 0))} note={a === 'DEX' && pen ? `Base ${plus(s.ab[i])}` : undefined} />)}
        <Attr name="INIT" value={plus(s.init)} /><Attr name="SPD" value={`${s.spd}"`} note={chest || shield ? base(d, h, s.spd) : undefined} /><Attr name="SIZE" value={<span title={SIZES[s.sz]}>{s.sz}</span>} />
      </dl>
      {pen !== 0 && <p class="quiet">DEX {plus(s.ab[1])} by itself, and {plus(s.ab[1] + pen)} with the DEX Pen of the {by.map((x) => itemName(d, x)).join(' and the ')}.</p>}
      <dl class="rec-res"><div><dt>Hit Points</dt><dd>{s.hp}</dd></div><div class={s.nrg ? undefined : 'none'}><dt>Energy</dt><dd>{s.nrg || 'None'}</dd></div><div><dt>Luck</dt><dd>{s.luck}</dd></div></dl>
      <section><Torn>Armour</Torn>
        <Table cls="armour" cols={[{ h: 'Type', k: 'val' }, { h: 'Name', k: 'key' }, { h: 'AD', k: 'val' }, { h: 'AV', k: 'val' }, { h: 'DEX Pen', k: 'val' }, { h: 'Max SPD', k: 'val' }]} rows={armour.map(([t, it, p]) => ({ key: t, off: !it, c: [t, it ? <ItemName it={it} d={d} /> : <span class="quiet">None</span>, p?.ad ? `d${p.ad}${p.adFlat ? ` + ${p.adFlat}` : ''}` : '', p?.av || '', p?.dexPen || '', p?.maxSpeed ? `${p.maxSpeed}"` : ''] }))} />
        {(shield || (trad && [chest, shield].some((x) => x && stopsCasting(d, trad, x)))) && <p class="quiet">{shield && 'A shield counts only while its Hero uses Block. '}{trad && [chest, shield, ...h.items.filter((x) => x.slot === 'main' || x.slot === 'both' || x.slot === 'off')].some((x) => x && stopsCasting(d, trad, x)) && 'Metal in use here keeps this Hero from casting.'}</p>}
      </section>
      {weapons.length > 0 && <section><Torn>Weapons</Torn>
        <Table cols={[{ h: 'Weapon', k: 'key' }, { h: 'Hands', k: 'val' }, { h: 'Damage and Type', k: 'txt' }, { h: 'Range', k: 'val' }, { h: 'Traits', k: 'txt' }]} rows={[...alike.values()].map((same) => { const { it, i, w } = same[0], n = same.reduce((x, y) => x + y.it.q, 0), at = where(same); const no = equipNo(d, h, it), l = arms.get(i) ?? [], near = l.filter((x) => x.how !== 'thrown' || !l.some((y) => y.how === 'melee')), far = Math.max(0, ...l.map((x) => x.range)); return { key: `${i}`, off: !!no, c: [
          <><ItemName it={{ ...it, q: n }} d={d} />{at && <small class="rec-on">{at}</small>}</>, `${w!.hands}`,
          no ? <span class="quiet">{no}</span> : near.length ? <>{[...new Map(near.map((x) => [x.dice, x])).values()].map((x) => <span class="rec-dmg" key={x.dice}><b>{x.dice}</b>{x.two ? ' in both hands' : ''}<small>{one(Math.round(x.avg * 10) / 10)} on average{x.by.length > 0 && `, with ${list(x.by)}`}</small></span>)}</> : (entry(it.e)?.e.dmg ?? []).map((x: { raw: string; type: string }) => `${x.raw} ${x.type}`).join(' + ') || 'None',
          far > 4 ? inches(far) : 'Melee', <Rich text={[lastCell(entry(it.e)?.e), quals(it)].filter(Boolean).join(', ')} />] }; })} />
        <p class="quiet">The average counts exploding dice, Total Misses, and every Talent and ability that always applies.</p>
      </section>}
      <section class="rec-inv">
        <div><Torn>Inventory</Torn>{other.length + storage.length ? <Table cols={[{ h: 'Qty', k: 'val' }, { h: 'Item', k: 'key' }, { h: 'Effect', k: 'txt' }]} rows={[...other.map((it, n) => ({ key: `i${n}`, c: [`${it.q}`, <><ItemName it={{ ...it, q: 1 }} d={d} />{it.slot && <small class="rec-on">{place(it)}</small>}</>, effect(it)] })), ...storage.map((it, n) => ({ key: `s${n}`, off: true, c: [`${it.q}`, <><ItemName it={{ ...it, q: 1 }} d={d} /><small class="rec-on">In Storage</small></>, equipNo(d, h, it) ?? effect(it)] }))]} /> : <p class="quiet">Nothing else is carried.</p>}</div>
        <div class="rec-coins"><h3>Coins</h3><p><span>{coins}</span><Mark id="MARK-COIN" /><span class="sr">c</span></p></div>
      </section>
      {powers.length > 0 && <section><Torn>Powers</Torn>
        <Table cols={[{ h: 'Name', k: 'key' }, { h: 'Tier', k: 'val' }, { h: 'Cost', k: 'val' }, { h: 'Range', k: 'val' }, { h: 'Effect', k: 'txt' }]} rows={powers.map((p) => ({ key: p.id, c: [<button type="button" class="rec-item" onClick={() => show(p.id)}>{p.name}</button>, `${p.tier}`, `${p.ap ?? 0} AP, ${p.nrg ?? 0} NRG`, p.range ?? '', <Rich text={filled(p.effect ?? '', who, p.tier)} />] }))} />
        <p class="quiet">The ability scores of this Hero are counted in already{who.more ? ', and so is the die that Caster Supremacy adds to Tier 0' : ''}.</p>
      </section>}
      <section><Torn>Talents & Special Abilities</Torn>
        <Table cols={[{ h: 'Name', k: 'key' }, { h: 'Type', k: 'val' }, { h: 'Effect', k: 'txt' }]} rows={tal.map((t) => { const c = said(entry(t.id)?.e).cost; return { key: t.id, c: [<><button type="button" class="rec-item" onClick={() => show(t.id)}>{nameOf(t.id)}</button>{c && <small class="rec-on">{c}</small>}</>, t.type, words(t.id)] }; })} />
      </section>
      {luck.length > 0 && <p class="quiet rec-luck">{luck.map((b) => <span key={b.what}>{b.what}{b.dice.length > 0 && ` (${b.dice.join(', ')})`}: <Rich text={b.text} /> </span>)}Matched play ignores what the dice brought.</p>}
      {note && <p class="quiet">{note}</p>}
    </article>
  );
}
/** 'Base 7"' beside a Speed that something lowers or raises. */
const base = (d: Db, h: HeroRecord, now: number): string | undefined => { const b = d.ancestries.find(h.anc)?.spd; return b !== undefined && b !== now ? `Base ${b}"` : undefined; };

