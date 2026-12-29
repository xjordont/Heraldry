// Cards: anything in the game, set like its entry in the book, with the book's picture and exact words.
import { armsOf } from './arms.ts';
import { signal } from '@preact/signals';
import type { ComponentChildren } from 'preact';
import type { CodexBlock } from '../data/gen.ts';
import type { State, Uid, Unit } from '../engine/types.ts';
import { faceFor } from '../game/faces.ts';
import { C } from '../engine/content.ts';
import { artFor, artMeta } from './assets.ts';
import { Blocks, PowerFields } from './blocks.tsx';
import { codex, db, entry, flavourOf, nameOf, placeOf, textOf, type Entry, type Kind } from './book.ts';
import { allItalic } from './inline.ts';
import { Brush, Btn, Coins, cx, Face, inches, Label, Picture, Pips, Ruler, Sheet, StatBar, Tag } from './kit.tsx';
import { OrdersEditor } from './orders-ui.tsx';
import type { Orders } from './orders.ts';
import { parseText } from './pages.ts';
import { openCodex, Own, Rich } from './rich.tsx';
import { condName, hpOf, luckOf, nrgOf } from './stage.ts';

const SIZE = ['Small', 'Medium', 'Large', 'Huge'], AB = ['STR', 'DEX', 'INT', 'SPI'], plus = (n: number): string => (n > 0 ? `+${n}` : `${n}`);
const KIND: Partial<Record<Kind, string>> = { weapon: 'Weapon', armour: 'Armour', shield: 'Shield', special: 'Special Item', condition: 'Condition', action: 'Action', reaction: 'Reaction', trait: 'Trait', quality: 'Quality', talent: 'Talent', injury: 'Lingering Injury', class: 'Class', ancestry: 'Ancestry', background: 'Background', summon: 'Summon', companion: 'Companion', hireling: 'Hireling', weather: 'Weather' };
const damage = (d: { raw: string; type: string }[] | undefined): string => (d ?? []).map((x) => `${x.raw} ${x.type}`).join(' + ');

/** The picture of whatever stands on the map: its own, that of its entry, a face for a Hero whom nobody chose one for, or at the very least the claws of something unknown. Nothing is ever without one. */
export function faceOf(u: Unit): string {
  const own = typeof u.x?.portrait === 'string' ? u.x.portrait : undefined, id = u.key.startsWith('hero:') ? u.key.slice(5) : u.mon?.m ?? u.key;
  if (own && (artMeta(own) || artFor(own))) return own;
  if (u.kind === 'hero') { const face = faceFor({ id, name: u.name, cls: u.cls, anc: u.anc }); if (face && artFor(face)) return face; }
  // One wall is of ice, and the other of rock. Civilians are not one person.
  if (id === 'thing.wall' && !/ice/i.test(u.name)) return 'thing.wall-rock';
  if (id === 'npc.civilian' && u.id % 3) return `${id}.${u.id % 3}`;
  return artFor(id) ? id : u.cls && artFor(u.cls) ? u.cls : u.anc && artFor(u.anc) ? u.anc : u.kind === 'thing' ? 'thing' : 'npc.unknown';
}

/** The printed table row of an entry, under its own column heads. */
function rowOf(e: Entry): [head: string, cell: string][] | null {
  const line = e.lines?.[0];
  if (!line || !/^\|/.test(textOf(e))) return null;
  const c = codex.value;
  let lo = 0, hi = c.length;
  while (lo < hi) { const m = (lo + hi) >> 1; if (c[m].n <= line) lo = m + 1; else hi = m; }
  const b = c[lo - 1] as CodexBlock | undefined;
  if (b?.t !== 'table') return null;
  const r = b.r[line - b.n - 2];
  return r ? b.h.map((h, i) => [h.replace(/\*/g, ''), r[i] ?? '']) : null;
}

/** The numbers of a ready-made Hero, from the lines that the book prints with a bar between them: short ones for the stat bar, longer ones in words, and the four ability scores. */
export function numbers(lines: readonly string[]): { who: string; stats: [string, string][]; more: [string, string][]; ab: [string, string][] } | null {
  const of = (key: string): [string, string][] => { const l = lines.find((x) => x.startsWith(`**${key}:** `)); return l ? l.split(' | ').flatMap((x) => { const m = /^\*\*([^*]+):\*\*\s*(.+)$/.exec(x.trim()); return m ? [[m[1], m[2]] as [string, string]] : []; }) : []; };
  const all = of('HP'), ab = of('STR');
  if (!all.length || !ab.length) return null;
  const brief = all.filter(([, v]) => v.length <= 5);
  return { who: of('Class').map(([k, v]) => (k === 'Level' ? `Level ${v}` : v)).join(', '), stats: brief, more: all.filter((x) => !brief.includes(x)), ab };
}
/** One entry of the book. */
export function EntryBody({ id, live }: { id: string; live?: ComponentChildren }) {
  const x = entry(id);
  if (!db.value) return <p class="quiet" role="status">Opening the book.</p>;
  if (!x) return <p class="quiet">The rulebook has no entry for this.</p>;
  const { kind, e } = x, pic = artFor(e.id), m = pic ? artMeta(pic) : undefined, text = textOf(e), flavour = flavourOf(e), row = rowOf(e);
  let blocks = parseText(text, 'card').filter((b, i) => !(b.t === 'h' && i === 0) && !(flavour && b.t === 'p' && allItalic(b.x) !== null));
  const tag = e.role || (e.id.startsWith('anc.') && e.anc ? 'Ancestry Trait' : kind === 'talent' && e.id.startsWith('cls.') ? 'Special Ability' : '') || (kind === 'power' ? `Tier ${e.tier}` : kind === 'item' ? (e.kind ? e.kind[0].toUpperCase() + e.kind.slice(1) : 'Equipment') : KIND[kind]);
  const stats = kind === 'monster' && typeof e.hp === 'number';
  if (stats) blocks = blocks.filter((b, i) => !(b.t === 'table' && b.h.includes('HP')) && !(i === 0 && b.t === 'p' && b.x.includes('**HP:**')));
  // A ready-made Hero has their numbers in two lines of the book: they stand here as they do on the sheet of the battle.
  const own = kind === 'hero' ? numbers(blocks.flatMap((b) => (b.t === 'p' ? [b.x] : []))) : null;
  if (own) blocks = blocks.filter((b) => !(b.t === 'p' && /^\*\*(HP|STR):\*\* /.test(b.x)) && !(b.t === 'p' && /^\*\*Class:\*\* .* \| /.test(b.x)));
  const power = kind === 'power' ? blocks.find((b) => b.t === 'ul') : undefined;
  return (
    <article class={cx('entry', `is-${kind}`)}>
      {pic && m && <Picture id={pic} cls={cx('entry-art', m.kind)} alt="" eager />}
      <header>{tag && <Tag>{tag}</Tag>}<h2>{e.name}</h2>{kind === 'power' && <span class="cost">{e.ap ?? 0} AP · {e.nrg ?? 0} NRG</span>}<Brush /></header>
      {live}
      {stats && <StatBar cells={[['HP', e.hp], ['AV', e.av], ['SPD', `${e.spd}"`], ['LVL', e.lvl], ['CV', <Coins n={e.cv} />], ['Sz', 'SMLH'[e.sz] ?? e.sz]]} />}
      {own && <>{own.who && <p class="quiet">{own.who}</p>}<StatBar cells={own.stats} />{own.more.map(([k, v]) => <p key={k} class="quiet"><b>{k}:</b> {v}</p>)}<dl class="attrs">{own.ab.map(([k, v]) => <Attribute key={k} k={k} v={v} />)}</dl></>}
      {flavour && <p class="flavour">{flavour}</p>}
      <Own.Provider value={e.name}><div class="text">
        {row ? <dl class="fields">{row.filter(([h, c]) => c.replace(/\*/g, '') !== e.name && !/^(d\d+|-)$/.test(h)).map(([h, c]) => <div key={h} class={c.length > 40 ? 'long' : undefined}><dt>{h.replace(/ \(c\)$/, '')}</dt><dd>{/\(c\)$/.test(h) ? <Coins n={c} /> : <Rich text={c} at={{ col: h, head: KIND[kind] }} />}</dd></div>)}</dl>
          : power && power.t === 'ul' && power.i.every((i) => typeof i === 'string') ? <PowerFields items={power.i as string[]} />
          : blocks.length === 1 && blocks[0].t === 'ul' && blocks[0].i.length === 1 ? <><p><Rich text={typeof blocks[0].i[0] === 'string' ? blocks[0].i[0] : blocks[0].i[0].x} /></p>{typeof blocks[0].i[0] !== 'string' && <Blocks list={blocks[0].i[0].b} art={false} />}</>
          : <Blocks list={blocks} art={false} />}
        {row && typeof e.rule === 'string' && !row.some(([, c]) => c === e.rule) && <p><Rich text={e.rule} at={{ head: `${KIND[kind]} ${e.name}` }} /></p>}
      </div></Own.Provider>
    </article>
  );
}

/** Conditions of a combatant as terms to press, and what else marks it. */
export function States({ u, s }: { u: Unit; s: State }) {
  const own = u.carry.map((i) => s.objs[i]?.name).filter(Boolean);
  if (!u.cond.length && !u.wounds && !u.injuries.length && !own.length) return null;
  return <p class="states">{u.cond.map((c) => <Rich key={c.c} text={`**${condName(c.c)}**${c.d ? ` d${c.d}` : ''}`} />)}{u.wounds > 0 && <Rich text={`**Wound${u.wounds > 1 ? 's' : ''}** ${u.wounds}`} />}{own.map((n) => <span key={n}>Carries the {n}</span>)}</p>;
}
const Attribute = ({ k, v }: { k: string; v: string }) => <div class="attr"><svg viewBox="-1 -1 25 29.14" aria-hidden="true"><path d="M0 0L23 0L23 11.8C23 21 14.6 24 11.5 27.1C8.4 24 0 21 0 11.8Z" /></svg><dt>{k}</dt><dd>{v}</dd></div>;

/** What a Hero brings along by ancestry, background, class, and Talents, each once, in that order: the ids of their entries. */
export const ownRules = (u: Unit): string[] => [...new Set(u.rules.filter((r) => r.own === -1).map((r) => r.r))].filter((id) => /^(anc\..+\.|rule\.6-8\.|bg\.|cls\.|tal\.|gen\.)/.test(id) && !!entry(id)).filter((id, _, l) => { const e = entry(id)!.e.id; return e === id || !l.includes(e); });
/** What was chosen for a trait or a Talent, such as a school or a kind of damage. */
const option = (u: Unit, id: string) => db.value?.ancestryTraits.find(id)?.options?.find((x) => x.id === u.x?.[`pick:${id}`] || u.rules.some((r) => r.r === x.id));
const picked = (u: Unit, id: string): string => { const o = option(u, id); if (o) return o.name; const p = u.x?.[`pick:${id}`]; if (typeof p !== 'string' || !p) return ''; return (nameOf(p) || p[0].toUpperCase() + p.slice(1).replace(/-/g, ' ')); };
/** The first sentences of a long rule: the whole of it is one tap away. */
const short = (t: string): string => { const x = t.split('\n\n')[0].trim(); if (x.length <= 260) return x; const s = x.split(/(?<=[.!?])\s+/); let out = s[0]; for (let i = 1; i < s.length && out.length + s[i].length < 240; i++) out += ` ${s[i]}`; return out; };

/** The Hero record, live. */
export function HeroSheet({ u, s, orders, onOrders }: { u: Unit; s: State; orders?: Orders; onOrders?: (o: Orders) => void }) {
  const profile = u.key.startsWith('hero:') ? entry(u.key.slice(5)) : undefined, face = faceOf(u), pic = artFor(face) ?? face, held = u.items.filter((i) => i.slot), rest = u.items.filter((i) => !i.slot && i.q > 0), arms = armsOf(s, u.id);
  const gear = (i: Unit['items'][number]): ComponentChildren => { const e = entry(i.e)?.e, arm = arms.filter((x) => u.items[x.i] === i), w = arm.length ? [...new Map(arm.map((x) => [x.dice, x])).values()].map((x, k) => `${k ? `${x.how} ` : ''}${x.dice}`).join(', ') : e?.dmg ? damage(e.dmg) : e?.ad ? `AD ${e.ad.raw}${e.av ? ` +${e.av}` : ''}` : e?.av ? `AV +${e.av}` : ''; return <button type="button" class="gear" onClick={() => show(i.e)}><b>{C.title(i)}{i.plus && !i.qual?.some((q) => /\.enchanted-/.test(q)) ? ` +${i.plus}` : ''}{i.q > 1 ? ` × ${i.q}` : ''}</b><span>{w}</span></button>; };
  // Armour rolls dice for its AV, and a shield adds only while it Blocks: a bare 0 would say that there is none.
  const chest = held.map((i) => ({ i, e: entry(i.e)?.e as { ad?: { raw: string }; av?: number } | undefined })).find((x) => x.i.slot === 'chest'), sure = u.av + (chest?.e?.av ?? 0) + (chest?.i.plus ?? 0), guard = chest?.e?.ad ? `${/^d/.test(chest.e.ad.raw) ? '1' : ''}${chest.e.ad.raw}${sure ? ` + ${sure}` : ''}` : sure;
  const rules = (profile?.kind === 'hero' ? (profile.e.rules as { group: string; name: string; text: string }[]) : null) ?? [];
  // A built, dealt, or campaign Hero has no printed list: what they bring stands in the rules on them, by the ids of their entries.
  const own = rules.length ? [] : ownRules(u).map((id) => entry(id)!.e);
  const powers = u.powers.map((p) => entry(p)?.e).filter((e): e is Entry => !!e);
  return (
    <article class="hero-sheet">
      <header>
        {pic && <Picture id={pic} cls="entry-art hero" alt="" eager />}
        <div>
          <Tag>{u.side === 0 ? s.parties[0]?.name ?? 'Your party' : s.parties[1]?.name ?? 'Rivals'}</Tag>
          <h2>{u.name}</h2>
          {profile?.e.epithet && <p class="flavour">{profile.e.epithet}</p>}
          <p class="quiet">{[`Level ${u.lvl}`, nameOf(u.anc), nameOf(u.cls), nameOf(u.bg)].filter(Boolean).join(' · ')}{u.leader ? ' · Party Leader' : ''}</p>
        </div>
      </header>
      <StatBar cells={[['HP', <>{u.hp}<small>/{hpOf(s, u)}</small>{u.thp > 0 && <small> +{u.thp}</small>}</>], ['AP', u.hp > 0 ? <>{u.ap}<small>/{u.apMax}</small></> : <small>None</small>], ...(nrgOf(s, u) ? [['NRG', <>{u.nrg}<small>/{nrgOf(s, u)}</small></>] as [string, ComponentChildren]] : []), ['Luck', <>{u.luck}<small>/{luckOf(s, u)}</small></>], ['AV', guard], ['SPD', inches(u.spd)]]} />
      <States u={u} s={s} />
      {u.ab && <dl class="attrs">{u.ab.map((n, i) => <Attribute key={i} k={AB[i]} v={plus(n)} />)}</dl>}
      {held.length > 0 && <><Label>In use</Label><div class="lines">{held.map((i, k) => <div key={k}>{gear(i)}</div>)}</div></>}
      {powers.length > 0 && <><Label>Powers</Label><div class="lines">{powers.map((p) => <button key={p.id} type="button" class="gear" onClick={() => show(p.id)}><b>{p.name}</b><span class="cost">{p.ap ?? 0} AP · {p.nrg ?? 0} NRG</span></button>)}</div></>}
      {rest.length > 0 && <><Label>Carried</Label><div class="lines">{rest.map((i, k) => <div key={k}>{gear(i)}</div>)}</div></>}
      {rules.length > 0 && <><Label>Traits and talents</Label><div class="text small">{rules.map((r) => <p key={r.name}><strong>{r.name}.</strong> <Rich text={r.text} /></p>)}</div></>}
      {own.length > 0 && <><Label>Traits and Talents</Label><div class="text small own-rules">{own.map((e) => { const x = textOf(e).replace(/^\s*- /, ''), m = /^\*\*[^*[]*(?:\[([^\]]*)\])?[^*]*\*\*:?\s*([\s\S]*)$/.exec(x), pick = picked(u, e.id), o = option(u, e.id), ap = o?.cost?.ap ? `${o.cost.ap} AP` : m?.[1]; return <p key={e.id}><button type="button" class="inline-item" onClick={() => show(e.id)}>{e.name}</button>{pick ? ` (${pick})` : ''}{ap ? ` [${ap}]` : ''}. <Rich text={short(o?.effect ? o.effect : typeof e.rule === 'string' && e.id.startsWith('bg.') ? e.rule : m ? m[2] : x)} /></p>; })}</div></>}
      {orders && onOrders && <><Label>Standing orders</Label><OrdersEditor value={orders} onChange={onOrders} /></>}
    </article>
  );
}
/** A Monster's entry, with how it stands now. */
export function MonsterSheet({ u, s }: { u: Unit; s: State }) {
  const g = s.groups.find((x) => x.n === u.group);
  return <EntryBody id={u.mon?.m ?? u.key} live={<div class="live"><p><b>{u.name}</b> {u.hp} of {hpOf(s, u)} HP{g ? `, Monster Group ${g.n}, ${g.awake ? 'Awake' : 'Resting'}` : ''}</p><Ruler hp={u.hp} max={hpOf(s, u)} thp={u.thp} /><States u={u} s={s} /></div>} />;
}

/** The card on top, by entry id. */
export const shownEntry = signal<string | null>(null);
export const show = (id: string | undefined): void => { if (id) shownEntry.value = id; };
export function EntrySheet() {
  const id = shownEntry.value, x = entry(id ?? undefined), at = x ? placeOf(x.e) : undefined;
  if (!id) return null;
  const close = (): void => { shownEntry.value = null; };
  return <Sheet title={x?.e.name ?? 'Entry'} cls="card" bare onClose={close} foot={at ? <Btn onClick={() => { close(); openCodex(at); }}>Read it in the Codex</Btn> : undefined}><EntryBody id={id} /></Sheet>;
}
export function UnitSheet({ s, u, note, onClose, orders, onOrders }: { s: State; u: Uid; /** Why this opened, when the player wanted something else. */ note?: string | null; onClose: () => void; orders?: Orders; onOrders?: (o: Orders) => void }) {
  const x = s.units[u];
  return <Sheet title={x.name} cls="card" bare onClose={onClose}>{note && <p class="said" role="alert">{note}</p>}{x.kind === 'hero' ? <HeroSheet u={x} s={s} orders={orders} onOrders={onOrders} /> : <MonsterSheet u={x} s={s} />}</Sheet>;
}
export { SIZE, Face, Pips };
