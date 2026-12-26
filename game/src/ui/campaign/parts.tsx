// What the pages of a campaign share: the campaign on the table, the ways between its pages, Heroes, lines of the ledger, and dice.
import { signal } from '@preact/signals';
import type { ComponentChildren } from 'preact';
import type { Campaign, Entry, Fallen, Member } from '../../campaign/index.ts';
import { blank } from '../../campaign/outcomes.ts';
import { emptyState, parties } from '../../engine/setup.ts';
import type { State } from '../../engine/types.ts';
import type { CampaignSession, Told } from '../../game/campaign.ts';
import { T } from '../../scenarios/index.ts';
import { artFor, artMeta } from '../assets.ts';
import { db, entry, flavourOf, nameOf, textOf } from '../book.ts';
import { show } from '../card.tsx';
import { Btn, Coins, cx, Die, Face, Lozenge } from '../kit.tsx';
import { squareName } from '../log.ts';
import { Rich } from '../rich.tsx';
import { go } from '../route.ts';

/** The campaign on the table. */
export const camp = signal<CampaignSession | null>(null);
/** Why the last answer was not taken, or what the game chose and why. */
export const word = signal<{ text: string; bad?: boolean } | null>(null);
export const to = (page = ''): void => { word.value = null; const id = camp.peek()?.id; go('campaign', id ? `${id}${page ? `/${page}` : ''}` : ''); };
/** Sends an answer. The page follows by itself. */
export function say(a: Parameters<CampaignSession['say']>[0]): boolean { const no = camp.peek()!.say(a); word.value = no ? { text: no, bad: true } : null; return !no; }
export const Word = () => (word.value ? <p class="said" role={word.value.bad ? 'alert' : 'status'}><Money t={word.value.text} /></p> : null);

/* ------------------------------------------------------------------- words */

/** Prices are written '12c' in the campaign. The page sets the penny. */
export function Money({ t }: { t: string }) { const l = t.split(/(\d+)c\b/); return <>{l.map((x, i) => (i % 2 ? <Coins key={i} n={x} /> : x))}</>; }
export const plus = (n: number): string => (n > 0 ? `+${n}` : `${n}`);
export const many = (n: number, one: string, more = `${one}s`): string => `${n} ${n === 1 ? one : more}`;
export const CLIMATE: Record<string, string> = { greenmark: 'The Greenmark', ashlands: 'The Ashlands', undermarches: 'The Undermarches', 'pale-city': 'The Pale City', 'sun-drowned': 'The Sun-Drowned', mire: 'The Mire' };
/** What an entry does, in the book's own words, and no longer than a few lines. */
export function does(id: string | undefined, most = 230): string {
  const x = entry(id);
  if (!x || x.e.id !== id) return '';
  const { e, kind } = x;
  if (kind === 'weapon') return `${(e.dmg as { raw: string; type: string }[] | undefined ?? []).map((d) => `${d.raw} ${d.type}`).join(' + ')}${e.range && e.range !== '-' ? `, range ${typeof e.range === 'object' ? '' : e.range}` : ''}`.replace(/, range $/, '');
  if (kind === 'armour') return e.ad ? `Armour Die ${e.ad.raw}${e.av ? ` + ${e.av}` : ''}` : e.av ? `AV ${e.av}` : '';
  if (kind === 'shield') return e.av ? `AV +${e.av} while Blocking` : '';
  const own = [e.effect, e.benefit, e.rule].find((t) => typeof t === 'string') as string | undefined, text = own ?? (kind === 'scenario' || kind === 'class' || kind === 'ancestry' || kind === 'background' ? flavourOf(e) : textOf(e).replace(/^[-|\s\d]*\*\*[^*]*\*\*[:\s|]*/, '').replace(/\s*\|\s*$/, '')) ?? '';
  const l = text.replace(/^\*(?!\*)|(?<!\*)\*$/g, '').split(/(?<=[.!?])\s+/);
  let out = l[0] ?? '';
  for (let i = 1; i < l.length && out.length + l[i].length < most; i++) out += ` ${l[i]}`;
  return out.length > most * 1.7 || /^[|#]/.test(out) ? '' : out;
}
/** The first paragraph under a heading of the book. */
export function opening(anchor: string, sentences = 2): string {
  const c = db.value?.codex ?? [], i = c.findIndex((b) => b.t === 'h' && b.id === anchor), b = i < 0 ? undefined : c.slice(i + 1, i + 4).find((x) => x.t === 'p');
  return b?.t === 'p' ? b.x.replace(/^\*(?!\*)|(?<!\*)\*$/g, '').split(/(?<=[.!?])\s+/).slice(0, sentences).join(' ') : '';
}
export const Said = ({ t }: { t: string }) => (t ? <p class="flavour"><Rich text={t} /></p> : null);

/* ------------------------------------------------------------------ Heroes */

export const faceFor = (h: Member['hero']): string | undefined => (h.portrait && artMeta(h.portrait) ? h.portrait : [h.id, h.cls, h.anc].find((x) => artFor(x)));
export const kin = (h: Member['hero']): string => `${nameOf(h.anc)} ${nameOf(h.cls)}`.trim();
export const injuriesOf = (h: Member['hero']): { id: string; name: string }[] => h.injuries.map((n) => ({ id: `inj.${n}`, name: nameOf(`inj.${n}`, `Injury ${n}`) }));
/** Wounds as three lozenges: the third kills. */
export const Wounds = ({ n }: { n: number }) => <span class="wounds" role="img" aria-label={`${n} of 3 Wounds`}>{[0, 1, 2].map((i) => <svg key={i} viewBox="-0.5 -0.5 7 7" class={i < n ? 'full' : ''}><path d="M3 0L6 3L3 6L0 3Z" />{i < n && <path class="cross" d="M1.9 1.9L4.1 4.1M4.1 1.9L1.9 4.1" />}</svg>)}</span>;
/** The Heroes of a party on an empty table, so that their record can be shown as in a battle: unit i is Hero i. */
export function atRest(l: readonly Member[], name: string, leader = ''): State {
  const s = emptyState({ seed: 1, mode: 'pve', profile: 'core', scenario: 'none', size: Math.max(1, Math.min(4, l.length)) }, blank());
  parties(s, { parties: [{ side: 0, name, heroes: l.map((m) => m.hero), ...(l.some((m) => m.hero.id === leader) ? { leader: l.findIndex((m) => m.hero.id === leader) } : {}) }] });
  l.forEach((m, i) => { const u = s.units[i]; if (m.now) { u.hp = Math.min(u.hp, m.now.hp); u.nrg = Math.min(u.nrg, m.now.nrg); u.luck = Math.min(u.luck, m.now.luck); } });
  return s;
}
/** A Hero in one line: the face, who they are, and what weighs on them. */
export function HeroLine({ m, note, onClick, on, no, children, leader }: { m: Member; note?: ComponentChildren; onClick?: () => void; on?: boolean; no?: string; children?: ComponentChildren; leader?: boolean }) {
  const h = m.hero, hurt = injuriesOf(h), body = <><Face of={faceFor(h)} name={h.name} /><span><b>{h.name}</b><small>{kin(h)}, Level {h.lvl}{leader ? '. Party Leader' : ''}{hurt.length ? `. ${hurt.map((x) => x.name).join(', ')}` : ''}</small>{note && <small>{note}</small>}{no && <small class="why"><Money t={no} /></small>}</span><span class="hero-end">{h.wounds > 0 && <Wounds n={h.wounds} />}{on !== undefined && <i aria-hidden="true">{on && <Lozenge />}</i>}</span></>;
  return <li class={cx('hero-row camp-hero', on && 'on')}>{onClick ? <button type="button" aria-pressed={on} aria-disabled={no ? 'true' : undefined} onClick={onClick}>{body}</button> : <div>{body}</div>}{children}</li>;
}
/** Heroes as a row of faces. */
export function Troop({ l, onPick, side = 0 }: { l: readonly Member[]; onPick?: (m: Member) => void; side?: 0 | 1 }) {
  return <div class="troop camp-troop">{l.map((m) => <button key={m.hero.id} type="button" onClick={() => (onPick ?? ((x) => to(`hero/${x.hero.id}`)))(m)} aria-label={`${m.hero.name}, ${kin(m.hero)}, Level ${m.hero.lvl}${m.hero.wounds ? `, ${many(m.hero.wounds, 'Wound')}` : ''}. Hero record`}><Face of={faceFor(m.hero)} name={m.hero.name} side={side} /><b>{m.hero.name}</b><small>Level {m.hero.lvl}</small>{m.hero.wounds > 0 && <Wounds n={m.hero.wounds} />}</button>)}</div>;
}
/** 'Round 4, at K12, in Hunt the Wild Beast.' */
export function whereFell(x: Fallen): string {
  const at = x.scenario ? nameOf(x.scenario) : '', w = (T.maps.get(x.scenario ?? '')?.w as number | undefined) ?? 36;
  return at && x.round ? `Fell in ${at}, in Round ${x.round}${x.sq !== undefined && x.sq >= 0 ? `, at ${squareName(w, x.sq)}` : ''}.` : `${x.why}.`;
}
/** A death: the portrait, what they were, and where they fell. */
export function Memorial({ x, gone, onClick }: { x: Fallen; gone?: boolean; onClick?: () => void }) {
  const h = x.m.hero, pic = faceFor(h), art = pic ? artFor(pic) ?? pic : undefined;
  return (
    <article class="memorial">
      <Face of={art} name={h.name} side={2} cls="large" />
      <div>
        <h3>{h.name}</h3>
        <p class="quiet">{kin(h)}, Level {h.lvl}. {x.m.done ? `Came home from ${many(x.m.done, 'adventure')}.` : 'Their first adventure was their last.'}</p>
        <p class="fell">{whereFell(x)}</p>
        <p class="quiet">{gone ? `Adventure ${x.adv}. Nobody brought them back.` : x.m.raised ? 'They have been brought back once before, and that cannot be done again.' : 'The Chapel can still bring them back, before the next adventure begins.'}</p>
        {onClick && <Btn small kind="plain" onClick={onClick}>Hero record</Btn>}
      </div>
    </article>
  );
}

/* ------------------------------------------------------------- the ledger */

/** What a line of the ledger says, without its number. */
export function lineText(e: Entry): string {
  const who = e.name ?? '';
  switch (e.k) {
    case 'coins': return e.why;
    case 'item': return `${(Math.abs(e.n ?? 1)) > 1 ? `${Math.abs(e.n!)} × ` : ''}${who}: ${e.why}`;
    case 'wound': return `${who}: ${(e.n ?? 0) > 0 ? many(e.n!, 'Wound') : `${many(-(e.n ?? 0), 'Wound')} healed`}. ${e.why}`;
    case 'injury': return `${who}: ${nameOf(`inj.${Math.abs(e.n ?? 0)}`)}${(e.n ?? 0) < 0 ? ' healed' : ''}. ${e.why}`;
    case 'level': case 'death': case 'grave': case 'raise': case 'retire': case 'join': case 'fate': return `${who}: ${e.why}`;
    default: return who ? `${who}: ${e.why}` : e.why;
  }
}
/** A line of the ledger: why, and how much. Pressing it opens the entry of the book that says so. */
export function Line({ e, held }: { e: Entry; held?: number }) {
  const card = entry(e.k === 'injury' ? `inj.${Math.abs(e.n ?? 0)}` : e.ent), n = e.k === 'coins' ? <b class="amount">{(e.n ?? 0) > 0 ? '+' : '-'}<Coins n={Math.abs(e.n ?? 0)} /></b> : null, words = <><span>{lineText(e)}</span>{n}{held !== undefined && <small><Coins n={held} /></small>}</>;
  return <li class={cx('entry-line', `k-${e.k}`)}>{card ? <button type="button" onClick={() => show(card.e.id)}>{words}</button> : <div>{words}</div>}</li>;
}
export const Sum = ({ name, n }: { name: string; n: number }) => <li class="entry-line whole"><div><span>{name}</span><b class="amount">{n < 0 ? '-' : ''}<Coins n={Math.abs(n)} /></b></div></li>;
/** A roll, a Check, or a line of the ledger, as it happened. */
export function Happened({ e, c }: { e: Told; c: Campaign }) {
  if (e.t === 'log') return <Line e={e.x} />;
  if (e.t === 'roll') return e.d ? <li class="entry-line"><div><span>{e.why}</span><Die d={e.d} r={e.r} /></div></li> : null;
  if (e.t === 'rd') return <li class="entry-line"><div><span>{e.why}: chance chooses {e.of[e.i]}.</span></div></li>;
  if (e.t === 'check') { const who = c.parties[0].heroes.find((m) => m.hero.id === e.hero)?.hero.name ?? c.parties[0].dead.find((x) => x.m.hero.id === e.hero)?.m.hero.name ?? 'The Hero'; return <li class="entry-line"><div><span>{who} {e.ok ? 'passes' : 'fails'} the {e.ab} Check with {e.total}. It takes 12.</span><span class="dice">{e.d.map((r, i) => <Die key={i} d={20} r={r} />)}</span></div></li>; }
  return null;
}
/** One thing that was rolled, with its die at the side: the d10 of the Expedition, the d20 of the Journey. */
export function Rolled({ d, r, title, ent, children }: { d: number; r?: number; title: ComponentChildren; ent?: string; children?: ComponentChildren }) {
  return <div class="rolled">{r ? <span class="big-die" role="img" aria-label={`d${d}, ${r}`}><small>d{d}</small><b>{r}</b></span> : <span class="big-die chosen"><Lozenge /></span>}<div><h3>{title}</h3>{children}{ent && entry(ent) && <button type="button" class="card-link" onClick={() => show(ent)}>Card</button>}</div></div>;
}
/** The price of the next Component. */
export function nextCost(c: Campaign): number { const n = new Set(c.parties[0].comps).size, l = db.value?.campaignTables.componentCost ?? []; return l.find((x) => x.done === n || (x.orMore && n >= x.done))?.cost ?? 0; }
