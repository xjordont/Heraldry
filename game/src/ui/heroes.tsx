// The Heroes (section 4, mode 7 of the brief): the roster, the ready-made Heroes of the book, parties, and the way from here into a battle.
import type { ComponentChildren, CSSProperties } from 'preact';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { HeroRecord } from '../engine/api.ts';
import { STYLE } from '../game/brief.ts';
import { partyName } from '../game/names.ts';
import { adventures, makePlan, profileOf, type Change, type Plan } from '../game/plan.ts';
import * as R from '../game/roster.ts';
import { fileName } from '../save/codec.ts';
import { dress } from '../setup/create.ts';
import { printed } from '../setup/heroes.ts';
import { STYLES, type Style } from '../setup/party.ts';
import { Page, screen, store } from './app.tsx';
import { artFor } from './assets.ts';
import { all, db, entry, nameOf } from './book.ts';
import { newSeed } from './games.ts';
import { anew, asText, bench, kept, lay, newId, openKept, replacing, save, takeText, throwing, unkept, word, ownNames } from './kept.ts';
import { Btn, Check, Choices, Coins, cx, Face, Label, longest, Lozenge, Picture, Sheet, Tabs } from './kit.tsx';
import { list } from './log.ts';
import { Hold, LevelPick, Maker, openMaker, Shop } from './maker.tsx';
import { plan } from './muster.tsx';
import { download } from './options.tsx';
import { Raised } from './raised.tsx';
import { HeroRecordPage, plus } from './record.tsx';
import { go } from './route.ts';

const got = (m: R.Making, k: string): string => m.draft.a[k]?.[0] ?? '';
const kin = (m: R.Making): string => `Level ${m.lvl} ${nameOf(got(m, 'anc'))} ${nameOf(got(m, 'cls'))}`;
const faceOf = (m: R.Making): string | undefined => R.faceIn(kept.value, m);
const names = (): string[] => (kept.peek()?.heroes ?? []).map((m) => m.draft.name);
const one = (id: string): R.Making | undefined => kept.value?.heroes.find((m) => m.id === id);
type Tab = 'own' | 'parties' | 'ready';
let tab: Tab | null = null;

export const Heroes = ({ arg }: { arg: string }) => <><Shown arg={arg} />{replacing.value && <Replace x={replacing.value} />}</>;
/** The workbench holds one Hero, and somebody who is not kept is let go only by the player. */
function Replace({ x }: { x: { id: string; go: () => void } }) {
  const b = bench.value, shut = (): void => { replacing.value = null; };
  if (!b) return null;
  const name = b.draft.name.trim() || 'The Hero on the workbench', short = b.draft.name.trim() || 'this Hero', same = b.id === x.id, mine = !!one(b.id), who = got(b, 'cls') ? kin(b) : nameOf(got(b, 'anc'));
  return <Sheet title={mine ? `${name} has changes` : `${name} is not kept yet`} onClose={shut} foot={<><Btn onClick={() => { shut(); x.go(); }}>{same ? 'Drop the changes' : 'Begin another'}</Btn><Btn kind="main" onClick={() => { shut(); go('heroes', 'make/record'); }}>Go on with {short}</Btn></>}><p>{who && `${who}. `}{same ? 'Open the record as it was kept, and the changes on the workbench are lost.' : mine ? 'The workbench holds one Hero. Begin another, and these changes are lost. The roster has them as they were.' : 'The workbench holds one Hero. Begin another, and this one is lost for good.'}</p></Sheet>;
}
function Shown({ arg }: { arg: string }) {
  const [wrong, set] = useState<string | null>(null), st = store.value;
  useEffect(() => { void openKept().catch((e: Error) => set(e.message)); }, [st]);
  if (!kept.value || !db.value) return <Page title="Heroes" arms={6}><p class="lede" role="status">{wrong ?? 'Opening the book.'}</p></Page>;
  const i = arg.indexOf('/'), k = i < 0 ? arg : arg.slice(0, i), x = i < 0 ? '' : arg.slice(i + 1);
  if (k === 'make') return <Maker at={x} />;
  if (k === 'h' && one(x)) return <OwnHero key={x} m={one(x)!} />;
  if (k === 'b' && entry(x)?.kind === 'hero') return <Printed key={x} id={x} />;
  if (k === 'p') { const p = kept.value.parties.find((y) => y.id === x); if (p) return <PartyPage key={x} p={p} />; }
  return <Home />;
}

/* ---------------------------------------------------------------- the front */

type Asking = 'deal' | 'roll' | 'party' | 'import' | null;
function Home() {
  const [now, set] = useState<Tab>(tab ?? (kept.value!.heroes.length ? 'own' : 'ready')), [ask, setAsk] = useState<Asking>(null), r = kept.value!, b = unkept(), turn = (t: Tab): void => { tab = t; set(t); };
  const way = (name: string, note: string, f: () => void, pic?: string): ComponentChildren => <li><button type="button" class="way-in" onClick={f}><Face of={pic} name={name} /><span><b>{name}</b><small>{note}</small></span></button></li>;
  return (
    <Page title="Heroes" arms={6} wide>
      <div class="heroes-top">
        <Picture id={artFor('ch.6')} cls="heroes-art" alt="" eager />
        <ul class="heroes-ways">
          {b && way(`Go on with ${b.draft.name || 'the Hero on the workbench'}`, `${got(b, 'cls') ? kin(b) : got(b, 'anc') ? nameOf(got(b, 'anc')) : 'Just begun'}. ${one(b.id) ? 'The changes are not kept yet.' : 'Not kept yet.'}`, () => go('heroes', 'make/record'), faceOf(b))}
          {way('Make a Hero', 'Step by step, as the book does it.', () => openMaker(), 'cls.fighter')}
          {way('Deal a Hero', 'Whole and ready, by somebody who knows the rules.', () => setAsk('deal'), 'cls.rogue')}
          {way('Roll a Hero', 'By the dice of the book, with their bonuses.', () => setAsk('roll'), 'cls.trickster')}
          {way('Deal a party', 'One to four Heroes who belong together.', () => setAsk('party'), 'cls.paladin')}
        </ul>
      </div>
      {word.value && <p class="said" role="status">{word.value}</p>}
      <Tabs label="Lists" value={now} onChange={turn} tabs={[{ id: 'own', name: 'Your Heroes', note: String(r.heroes.length) }, { id: 'parties', name: 'Your parties', note: String(r.parties.length) }, { id: 'ready', name: 'Ready-made', note: '24' }]} />
      <div role="tabpanel" id={`page-${now}`} aria-labelledby={`tab-${now}`} class="heroes-list">
        {now === 'own' && (r.heroes.length ? <ul class="roster">{r.heroes.map((m) => <HeroLine key={m.id} of={faceOf(m)} name={m.draft.name} note={`${kin(m)}, ${nameOf(got(m, 'bg'))}`} onClick={() => go('heroes', `h/${m.id}`)} />)}</ul> : <p class="lede">Nobody is here yet. Make a Hero, or let one be dealt.</p>)}
        {now === 'parties' && <>{r.parties.length ? <ul class="own-parties">{r.parties.map((p) => <li key={p.id}><PartyLine p={p} onClick={() => go('heroes', `p/${p.id}`)} /></li>)}</ul> : <p class="lede">No party has been formed yet.</p>}<div class="row"><Btn no={r.heroes.length ? undefined : 'A party needs a Hero first.'} onClick={() => { if (!r.heroes.length) { word.value = 'A party needs a Hero first.'; return; } const p: R.OwnParty = { id: newId(), name: partyName(0, throwing()), heroes: [], leader: null, cart: [], wear: {}, at: Date.now() }; save(R.putParty(r, p)); go('heroes', `p/${p.id}`); }}>Form a party</Btn><Btn onClick={() => setAsk('party')}>Deal a party</Btn></div></>}
        {now === 'ready' && <><p class="quiet">The 24 Heroes of Basic Mode, as the book prints them. A copy joins your roster and can be changed.</p><ul class="roster">{R.readyMade(db.value!).map((id) => { const e = entry(id)!.e; return <HeroLine key={id} of={id} name={e.name} note={`${nameOf(e.anc)} ${nameOf(e.cls)}. ${e.role}.`} onClick={() => go('heroes', `b/${id}`)} />; })}</ul></>}
      </div>
      <div class="row heroes-foot"><Btn onClick={() => setAsk('import')}>Import Heroes</Btn>{r.heroes.length > 0 && <ExportBtn part={r} name="Your Heroes">Export all</ExportBtn>}</div>
      {(ask === 'deal' || ask === 'roll') && <NewHero k={ask} onClose={() => setAsk(null)} />}
      {ask === 'party' && <NewParty onClose={() => setAsk(null)} />}
      {ask === 'import' && <Import onClose={() => setAsk(null)} />}
    </Page>
  );
}
const HeroLine = ({ of, name, note, onClick }: { of: string | undefined; name: string; note: string; onClick: () => void }) => <li class="hero-row"><button type="button" onClick={onClick}><Face of={of} name={name} /><span><b>{name}</b><small>{note}</small></span></button></li>;
const members = (p: R.OwnParty): R.Making[] => p.heroes.map((id) => one(id)).filter((m): m is R.Making => !!m);
function PartyLine({ p, onClick, no, on }: { p: R.OwnParty; onClick: () => void; no?: string | null; on?: boolean }) {
  const l = members(p), faces = R.partyFaces(kept.value!, l);
  return <button type="button" class={cx('party-line', no && 'no', on && 'on')} aria-disabled={no ? 'true' : undefined} onClick={onClick}><span class="party-faces">{l.map((m) => <Face key={m.id} of={faces.get(m.id)} name={m.draft.name} />)}</span><span><b>{p.name}</b><small>{no ?? (l.length ? `${list(l.map((m) => m.draft.name))}. ${levels(l)}` : 'No Heroes yet.')}</small></span></button>;
}
const levels = (l: R.Making[]): string => { const x = [...new Set(l.map((m) => m.lvl))].sort((a, b) => a - b); return `Level${x.length > 1 ? 's' : ''} ${list(x.map(String))}.`; };

/* ------------------------------------------------------- dealing and rolling */

const how = { lvl: 1, die: 12, cls: '', size: 4, style: 'any', matched: false };
function NewHero({ k, onClose }: { k: 'deal' | 'roll'; onClose: () => void }) {
  const [, draw] = useState(0), set = (x: Partial<typeof how>): void => { Object.assign(how, x); draw((n) => n + 1); };
  const start = (): void => { const d = db.peek()!, id = newId(), at = Date.now(), m = k === 'deal' ? R.dealHero(d, throwing(), id, at, { lvl: how.lvl, not: names(), ...(how.cls ? { cls: how.cls } : {}) }) : R.rollHero(d, throwing(), id, at, { lvl: how.lvl, die: how.die, matched: how.matched, not: names() }); onClose(); anew(id, () => { lay(m); word.value = null; go('heroes', 'make/record'); }); };
  return (
    <Sheet title={k === 'deal' ? 'Deal a Hero' : 'Roll a Hero'} cls="changer" onClose={onClose} foot={<Btn kind="main" onClick={start}>{k === 'deal' ? 'Deal' : 'Roll'}</Btn>}>
      <p>{k === 'deal' ? 'Scores, Talents, Powers, and equipment are chosen to fit together. You see the whole record, and may change anything before you keep it.' : 'Ancestry, background, class, and starting package fall by the dice. What the book leaves to you is chosen to suit, and you may change it.'}</p>
      <Label>Level</Label><LevelPick value={how.lvl} onChange={(lvl) => set({ lvl })} />
      {k === 'deal' ? <><Label>Class</Label><div class="faces" role="radiogroup" aria-label="Class"><button type="button" role="radio" aria-checked={!how.cls} onClick={() => set({ cls: '' })}><Face of={undefined} name="?" /><small>Any</small></button>{all('class').map((e) => <button key={e.id} type="button" role="radio" aria-checked={how.cls === e.id} onClick={() => set({ cls: e.id })}><Face of={e.id} name={e.name} /><small>{e.name}</small></button>)}</div></>
        : <><Label>Die for the class</Label><Choices label="Die for the class" value={how.die} options={[4, 6, 8, 10, 12].map((x): [number, string] => [x, `d${x}`])} onChange={(die) => set({ die })} /><p class="quiet">A small die gives the plain classes, and a large one all twelve.</p><Check on={how.matched} onChange={(matched) => set({ matched })}>For matched play, where the dice bring no bonuses</Check></>}
    </Sheet>
  );
}
function NewParty({ onClose }: { onClose: () => void }) {
  const [, draw] = useState(0), set = (x: Partial<typeof how>): void => { Object.assign(how, x); draw((n) => n + 1); };
  const start = (): void => {
    const d = db.peek()!, r = kept.peek()!, pick = throwing(), ids: string[] = [], id = (n: number): string => (ids[n] ??= newId());
    if (r.heroes.length + how.size > R.HEROES_MAX) { word.value = `The roster holds ${R.HEROES_MAX} Heroes. Delete some to make room.`; onClose(); return; }
    const x = R.dealParty(d, pick, partyName(0, pick, ownNames()), id, Date.now(), { size: how.size, lvl: how.lvl, not: names(), ...(how.style === 'any' ? {} : { style: how.style as Style }) });
    let next = r;
    for (const m of [...x.heroes].reverse()) next = R.putHero(next, m);
    save(R.putParty(next, x.party)); word.value = null; tab = 'parties'; onClose(); go('heroes', `p/${x.party.id}`);
  };
  return (
    <Sheet title="Deal a party" cls="changer" onClose={onClose} foot={<Btn kind="main" onClick={start}>Deal</Btn>}>
      <Label>Heroes</Label><Choices label="Heroes" value={how.size} options={[1, 2, 3, 4].map((x): [number, string] => [x, String(x)])} onChange={(size) => set({ size })} />
      <Label>Level</Label><LevelPick value={how.lvl} onChange={(lvl) => set({ lvl })} />
      <Label>They play as</Label>
      <div class="options picks" role="radiogroup" aria-label="Style">{[['any', 'A mix', 'Somebody in front, somebody who heals, and somebody who strikes from afar.'], ...STYLES.map((s) => [s, STYLE[s].name, STYLE[s].does])].map(([v, n, t]) => <button key={v} type="button" role="radio" aria-checked={how.style === v} class={cx('option', how.style === v && 'on')} onClick={() => set({ style: v })}><b>{n}</b><i aria-hidden="true">{how.style === v && <Lozenge />}</i><small>{t}</small></button>)}</div>
    </Sheet>
  );
}

/* ------------------------------------------------------------------- files */

function ExportBtn({ part, name, children, kind }: { part: R.Roster; name: string; children: ComponentChildren; kind?: 'line' | 'plain' }) {
  const [x, set] = useState<{ text: string; file: string } | null>(null), code = useRef<HTMLTextAreaElement>(null);
  const run = async (): Promise<void> => {
    const { text, meta } = await asText(part, name), f = fileName(meta), file = new File([text], f, { type: 'text/plain' });
    if (navigator.canShare?.({ files: [file] }) && matchMedia('(pointer: coarse)').matches) { try { await navigator.share({ files: [file], title: name }); return; } catch (e) { if ((e as Error).name === 'AbortError') return; } }
    set({ text, file: f });
  };
  return <><Btn kind={kind} onClick={() => void run()}>{children}</Btn>{x && (
    <Sheet title={`Export ${name}`} onClose={() => set(null)} foot={<><Btn onClick={() => { code.current!.select(); void navigator.clipboard?.writeText(x.text).then(() => { word.value = 'Copied.'; set(null); }, () => {}); }}>Copy the code</Btn><Btn kind="main" onClick={() => { download(x.file, x.text); word.value = 'Look in your downloads for the file.'; set(null); }}>Download a file</Btn></>}>
      <p>Keep the file, or copy this code and paste it into the game on another device.</p>
      <textarea ref={code} class="code" readOnly rows={6} value={x.text} onFocus={(e) => e.currentTarget.select()} aria-label="Code for these Heroes" />
    </Sheet>)}</>;
}
function Import({ onClose }: { onClose: () => void }) {
  const code = useRef<HTMLTextAreaElement>(null), file = useRef<HTMLInputElement>(null), [no, set] = useState<string | null>(null);
  const take = (t: string): void => { void takeText(t).then((x) => { word.value = x; onClose(); }, (e: Error) => set(e.message)); };
  return (
    <Sheet title="Import Heroes" onClose={onClose} foot={<><Btn onClick={() => file.current!.click()}>Choose a file</Btn><Btn kind="main" onClick={() => take(code.current!.value)}>Use this code</Btn></>}>
      <p>Choose a file that this game exported, or paste its code here. Every Hero in it is checked against the rules.</p>
      <textarea ref={code} class="code" rows={6} aria-label="Code to import" spellcheck={false} />
      <input ref={file} type="file" accept=".txt,text/plain" class="sr" tabIndex={-1} aria-hidden="true" onChange={(e) => { const f = e.currentTarget.files?.[0]; if (f) void f.text().then(take); }} />
      {no && <p class="said" role="alert">{no}</p>}
    </Sheet>
  );
}

/* --------------------------------------------------------------- one record */

/** The briefing of a battle that this party can fight. */
function toBattle(p: { name: string; heroes: HeroRecord[]; leader: number }, lvl: number): void {
  const d = db.peek()!, mode = 'pve' as const, open = adventures(d).filter((a) => profileOf(a.id) === 'core' && a.modes.includes(mode) && p.heroes.length >= a.sizes[0] && p.heroes.length <= a.sizes[1]);
  if (!open.length) { word.value = 'No scenario for this many Heroes is in this build yet.'; return; }
  try { plan.value = makePlan(d, { from: 'skirmish', seed: newSeed(), scenario: open[throwing()(open.length)].id, mode, size: p.heroes.length, level: lvl, parties: [p], variants: ['auto-setup'] }); go('muster'); } catch (e) { word.value = (e as Error).message; }
}
/** What the head of the page says on a phone instead of a long name, which stands in full below it. */
const brief = (name: string, else_: string): string | undefined => (name.length > 18 ? else_ : undefined);
function OwnHero({ m }: { m: R.Making }) {
  const d = db.value!, v = useMemo(() => R.view(d, m), [m]), [ask, set] = useState<'drop' | null>(null), r = kept.value!, inside = r.parties.filter((p) => p.heroes.includes(m.id));
  useEffect(() => { word.value = null; }, []);
  if (!v.hero) return <Page title={m.draft.name} arms={6}><p class="said">{v.open[0]}</p><Btn kind="main" onClick={() => openMaker(m, 'record')}>Edit</Btn></Page>;
  return (
    <div class="muster">
      <Page title={m.draft.name} short={brief(m.draft.name, 'Your Hero')} arms={6} wide onBack={() => go('heroes')}>
        {word.value && <p class="said" role="status">{word.value}</p>}
        <HeroRecordPage hero={v.hero} face={faceOf(m)} coins={v.coins} storage={v.storage} made={m} />
        <div class="row record-more"><Btn onClick={() => { const id = newId(); save(R.copyHero(r, m.id, id, Date.now())); go('heroes', `h/${id}`); }}>Copy</Btn><ExportBtn part={R.pack(r, { hero: m.id })} name={m.draft.name}>Export</ExportBtn><Btn onClick={() => set('drop')}>Delete</Btn></div>
      </Page>
      <footer class="page-foot"><Btn onClick={() => openMaker(m, 'record')}>Edit</Btn><Btn kind="main" onClick={() => toBattle({ name: m.draft.name, heroes: [v.hero!], leader: 0 }, m.lvl)}>Into a battle</Btn></footer>
      {ask === 'drop' && <Sheet title={`Delete ${m.draft.name}?`} onClose={() => set(null)} foot={<><Btn onClick={() => set(null)}>Keep them</Btn><Btn kind="main" onClick={() => { save(R.dropHero(r, m.id)); set(null); go('heroes'); }}>Delete</Btn></>}><p>This cannot be undone.{inside.length > 0 && ` ${m.draft.name} also leaves ${list(inside.map((p) => p.name))}.`}</p></Sheet>}
    </div>
  );
}
function Printed({ id }: { id: string }) {
  const d = db.value!, e = entry(id)!.e, h = useMemo(() => { const x = printed(d, id); return x.anc ? dress(d, x) : x; }, [id]);
  const copy = (): void => { const m = R.likePrinted(d, id, newId(), Date.now()), whole = R.chooseRest(d, m, throwing()); openMaker(whole, 'record'); };
  if (!h.anc) return <Page title={e.name} arms={6}><p class="lede">This Hero belongs to Learn to Play, and has no record of their own.</p></Page>;
  return (
    <div class="muster">
      <Page title={e.name} arms={6} wide onBack={() => go('heroes')}>
        <HeroRecordPage hero={h} coins={e.coins ?? 0} epithet={e.epithet} note="As printed for Basic Mode. A copy follows the rules of chapter 6: a Power or an item that they do not give stays behind, and what is missing is chosen for you." />
      </Page>
      <footer class="page-foot"><Btn kind="main" onClick={copy}>Make a Hero like this</Btn></footer>
    </div>
  );
}

/* ------------------------------------------------------------------- party */

function PartyPage({ p }: { p: R.OwnParty }) {
  const d = db.value!, r = kept.value!, v = useMemo(() => R.partyView(d, r, p), [r, p]), [ask, set] = useState<'who' | 'drop' | null>(null), [buyer, shop] = useState<string | null>(null), put = (x: Partial<R.OwnParty>): void => save(R.putParty(kept.peek()!, { ...p, ...x, at: Date.now() }));
  useEffect(() => { word.value = null; }, []);
  const faces = R.partyFaces(r, v.members.map((x) => x.m)), lead = v.members[v.leader], ok = !v.faults.length, buying = buyer ? v.members.find((x) => x.m.id === buyer) : undefined, campaign = !!screen('campaign');
  const sum = (pool: boolean): number => v.members.reduce((n, x) => n + x.v.spent.reduce((k, y) => k + (!!y.pool === pool ? y.price : 0), 0), 0), own = sum(false), here = sum(true), spent = [own ? `${own}c went on the Heroes' own records` : '', here ? `${here}c went from the pool` : ''].filter(Boolean).join(', and ').replace(/$/, own || here ? '.' : '');
  const things = (x: R.Member, pool: boolean): string => list([...x.v.spent.filter((y) => !!y.pool === pool).reduce((n, y) => n.set(y.name, [(n.get(y.name)?.[0] ?? 0) + 1, (n.get(y.name)?.[1] ?? 0) + y.price]), new Map<string, [number, number]>())].map(([k, [n, c]]) => `${k}${n > 1 ? ` × ${n}` : ''} (${c}c)`));
  const toRecord = (m: R.Making): void => { shop(null); openMaker(m, 'gear'); };
  const flip = (id: string): void => { const no = R.joinNo(d, r, p.heroes, id); if (no) { word.value = no; return; } const heroes = p.heroes.includes(id) ? p.heroes.filter((x) => x !== id) : [...p.heroes, id]; word.value = null; put({ heroes, leader: p.leader && heroes.includes(p.leader) ? p.leader : null, cart: p.cart.filter((x) => heroes.includes(x.to)) }); };
  return (
    <div class="muster">
      <Page title={p.name} short={brief(p.name, 'Your party')} arms={6} onBack={() => { tab = 'parties'; go('heroes'); }}>
        <label class="input"><span>Name of the party</span><input value={p.name} maxLength={40} autocomplete="off" spellcheck={false} onChange={(e) => put({ name: e.currentTarget.value.trim() || p.name })} /></label>
        {(word.value || !ok) && !ask && <p class="said" role="alert">{word.value ?? v.faults[0]}</p>}
        {v.members.length > 0 && <div class="troop big" style={{ '--n': Math.max(2, v.members.length), '--l': longest(v.members.map((x) => x.m.draft.name)) } as CSSProperties}>{v.members.map((x, i) => <button key={x.m.id} type="button" onClick={() => go('heroes', `h/${x.m.id}`)} aria-label={`${x.m.draft.name}, ${kin(x.m)}${i === v.leader ? ', Party Leader' : ''}. Hero record`}><Face of={faces.get(x.m.id)} name={x.m.draft.name} /><b>{x.m.draft.name}</b><small>{nameOf(got(x.m, 'anc'))} {nameOf(got(x.m, 'cls'))}</small>{x.from !== undefined && <small>Raised to Level {v.lvl}</small>}</button>)}</div>}
        <Raised heroes={v.members.map((x) => x.v.hero).filter((h): h is HeroRecord => !!h)} />
        <dl class="items">
          <div class="item"><dt>Heroes</dt><dd>{v.members.length} of 4{v.members.length > 0 && <small>Level {v.lvl}{v.members.some((x) => x.from !== undefined) ? '. In a one-off battle every Hero has the same Level, so the others are raised for it.' : ''}</small>}</dd><Btn kind="plain" small onClick={() => { word.value = null; set('who'); }} aria-label="Change the Heroes">Change</Btn></div>
          {lead && <div class="item"><dt>Party Leader</dt><dd>{lead.m.draft.name}<small>Against rivals, adds {plus(lead.v.sheet!.init)} to Initiative, by INT and SPI. Against the wilds, the book adds neither.</small></dd></div>}
          {v.members.length > 0 && <div class="item"><dt>Coins</dt><dd><Coins n={v.left} /> of <Coins n={v.pool} /> left<small>Starting coins are pooled before a one-off battle, and what is not spent is discarded.{spent && <> {spent}</>}</small></dd></div>}
        </dl>
        {v.members.length > 1 && <><Label>Who leads</Label><div class="options picks" role="radiogroup" aria-label="Party Leader">{v.members.map((x, i) => <button key={x.m.id} type="button" role="radio" aria-checked={i === v.leader} class={cx('option', i === v.leader && 'on')} onClick={() => put({ leader: x.m.id })}><b>{x.m.draft.name}</b><i aria-hidden="true">{i === v.leader && <Lozenge />}</i><small>Initiative {plus(x.v.sheet?.init ?? 0)} against rivals</small></button>)}</div></>}
        {v.members.length > 0 && <><Label>Buy with the pooled coins</Label><ul class="goods">{v.members.map((x) => { const mine = things(x, false), pooled = things(x, true); return <li key={x.m.id} class="good"><button type="button" class="good-name" onClick={() => shop(x.m.id)}><b>{x.m.draft.name}</b>{mine && <small>On their own record: {mine}.</small>}<small>{pooled ? `From the pool: ${pooled}.` : mine ? 'Nothing from the pool.' : 'Nothing bought.'}</small></button><Btn small onClick={() => shop(x.m.id)} aria-label={`Buy for ${x.m.draft.name}`}>Buy</Btn></li>; })}</ul></>}
        <div class="row record-more"><ExportBtn part={R.pack(r, { party: p.id })} name={p.name}>Export</ExportBtn><Btn onClick={() => set('drop')}>Disband</Btn>{campaign && ok && <Btn onClick={() => go('campaign')}>Campaign</Btn>}</div>
      </Page>
      <footer class="page-foot">{!v.members.length ? <Btn kind="main" onClick={() => set('who')}>Choose Heroes</Btn> : <Btn kind="main" no={ok ? undefined : v.faults[0]} onClick={() => { if (!ok) { word.value = v.faults[0]; return; } toBattle(R.takeParty(d, r, p), v.lvl); }}>Into a battle</Btn>}</footer>
      {ask === 'who' && <Sheet title="Heroes of the party" cls="changer" onClose={() => { word.value = null; set(null); }} foot={<Btn kind="main" onClick={() => { word.value = null; set(null); }}>Done</Btn>}><p class="ask" role="status">{p.heroes.length} of 4 at most.</p>{word.value && <p class="said" role="alert">{word.value}</p>}<ul class="roster">{r.heroes.map((m) => <Toggle key={m.id} m={m} on={p.heroes.includes(m.id)} no={R.joinNo(d, r, p.heroes, m.id)} onClick={() => flip(m.id)} />)}</ul></Sheet>}
      {ask === 'drop' && <Sheet title={`Disband ${p.name}?`} onClose={() => set(null)} foot={<><Btn onClick={() => set(null)}>Keep it</Btn><Btn kind="main" onClick={() => { tab = 'parties'; save(R.dropParty(r, p.id)); set(null); go('heroes'); }}>Disband</Btn></>}><p>The Heroes stay in your roster. What was bought from the pool is lost.</p></Sheet>}
      {buying?.v.hero && <Sheet title={`For ${buying.m.draft.name}`} cls="changer" onClose={() => shop(null)} foot={<Btn kind="main" onClick={() => shop(null)}>Done</Btn>}>
        {word.value && <p class="said" role="alert">{word.value}</p>}
        <Hold h={buying.v.hero} m={buying.m} wear={p.wear[buying.m.id] ?? buying.m.wear} set={(w) => put({ wear: { ...p.wear, [buying.m.id]: w } })} />
        {things(buying, false) && <><Label>Bought on their own record</Label><ul class="goods"><li class="good"><span class="good-name"><b>{things(buying, false)}</b><small>To give something back, change the record. Its coins return to the pool.</small></span><Btn small onClick={() => toRecord(buying.m)} aria-label={`Change the purchases of ${buying.m.draft.name}`}>Change</Btn></li></ul></>}
        <Shop h={buying.v.hero} m={buying.m} coins={v.left} cart={p.cart.filter((c) => c.to === buying.m.id).map((c) => c.it)} onBuy={(it) => { word.value = null; const { [buying.m.id]: _, ...wear } = p.wear; put({ cart: [...p.cart, { to: buying.m.id, it }], wear }); }} onReturn={(k) => { const at = p.cart.map((c) => c.to === buying.m.id && `${c.it.e}|${(c.it.qual ?? []).join()}|${c.it.plus ?? 0}` === k).lastIndexOf(true); put({ cart: p.cart.filter((_, i) => i !== at) }); }} />
      </Sheet>}
    </div>
  );
}
function Toggle({ m, on, no, onClick }: { m: R.Making; on: boolean; no?: string | null; onClick: () => void }) {
  return <li class={cx('hero-row', on && 'on', no && !on && 'no')}><button type="button" aria-pressed={on} aria-disabled={no && !on ? 'true' : undefined} onClick={onClick}><Face of={faceOf(m)} name={m.draft.name} /><span><b>{m.draft.name}</b><small>{no && !on ? no : kin(m)}</small></span><i aria-hidden="true">{on && <Lozenge />}</i></button></li>;
}

/* --------------------------------------------- for the briefing and others */

/** Heroes out of the roster for whoever asks: a list to press. `no` says why one of them cannot be taken. */
export function FromRoster({ no, onPick, on = [] }: { no?: (m: R.Making) => string | null; onPick: (m: R.Making) => void; on?: readonly string[] }) {
  useEffect(() => { if (!kept.peek()) void openKept(); }, [store.value]);
  const l = kept.value?.heroes;
  if (!l) return <p class="quiet" role="status">Opening the roster.</p>;
  return l.length ? <ul class="roster">{l.map((m) => { const why = no?.(m) ?? null; return <Toggle key={m.id} m={m} on={on.includes(m.id)} no={why} onClick={() => { if (!why || on.includes(m.id)) onPick(m); }} />; })}</ul> : <p class="quiet">Your roster is empty. Heroes are made on the page Heroes, under the title.</p>;
}
/** 'From your roster' for the creation step of a campaign: `rare` as the campaign asks, `taken` the names that are there already. `onPick` gets the Hero, and answers whether they joined. */
export function JoinCampaign({ rare, taken, onPick }: { rare?: boolean; taken: readonly string[]; onPick: (m: R.Making) => boolean }) {
  const [open, set] = useState(false), d = db.value!, r = kept.value;
  useEffect(() => { if (!kept.peek()) void openKept(); }, [store.value]);
  if (!r?.heroes.length) return null;
  const joined = r.heroes.filter((m) => taken.includes(m.draft.name)).map((m) => m.id), left = r.heroes.flatMap((m) => R.campaignNotes(m));
  return <><div class="row"><Btn onClick={() => set(true)}>From your roster</Btn></div>{open && (
    <Sheet title="From your roster" cls="changer" onClose={() => set(false)}>
      <p>A Hero joins a campaign as at Level 1, with the starting package and without anything bought.{left.some((x) => /Dice/.test(x)) && ' Dice rolled outside of the campaign bring no bonuses.'}</p>
      <FromRoster no={(m) => (joined.includes(m.id) ? `${m.draft.name} is in this campaign already.` : R.campaignNo(d, m, { rare }))} onPick={(m) => { if (!joined.includes(m.id) && onPick(m)) set(false); }} />
    </Sheet>)}</>;
}
/** The player's own parties and Heroes, for the Change link of the briefing (src/ui/muster.tsx). */
export function OwnParties({ p, sizes, onTake }: { p: Plan; sizes: [number, number]; onTake: (c: Change) => void }) {
  const d = db.value!, r = kept.value, matched = p.mode === 'pvpve', here = p.parties[0].heroes.map((h) => h.id), [own, set] = useState<string[]>([]), [no, say] = useState<string | null>(null);
  useEffect(() => { if (!kept.peek()) void openKept(); }, [store.value]);
  if (!r) return null;
  const take = (x: R.OwnParty): void => { try { const v = R.partyView(d, r, x, { matched }); onTake({ party: R.takeParty(d, r, x, { matched }), size: v.members.length, level: v.lvl }); } catch (e) { say((e as Error).message); } };
  const why = (x: R.OwnParty): string | null => { const n = x.heroes.length; return n < sizes[0] || n > sizes[1] ? (n ? `This scenario takes ${sizes[0]} to ${sizes[1]} Heroes, and this party has ${n}.` : 'No Heroes yet.') : R.partyView(d, r, x, { matched }).faults[0] ?? null; };
  const flip = (m: R.Making): void => {
    const n = own.includes(m.id) ? own.filter((x) => x !== m.id) : [...own, m.id];
    say(null); set(n);
    if (n.length === p.size) { try { onTake({ party: R.takeParty(d, r, { id: '', name: p.parties[0].name, heroes: n, leader: null, cart: [], wear: {}, at: 0 }, { lvl: p.level, matched }) }); } catch (e) { say((e as Error).message); } }
  };
  return <>
    {r.parties.length > 0 && <><Label>Your own parties</Label><ul class="own-parties">{r.parties.map((x) => { const bad = why(x); return <li key={x.id}><PartyLine p={x} no={bad} on={!bad && x.heroes.length === here.length && x.heroes.every((h) => here.includes(h))} onClick={() => { if (!bad) take(x); else say(bad); }} /></li>; })}</ul></>}
    {r.heroes.length > 0 && <><Label>Your own Heroes</Label><p class="ask" role="status">{own.length ? `${own.length} of ${p.size} Heroes.` : `Choose ${p.size}. They fight at Level ${p.level}: the others are raised to it, or come as they were at that Level.`}</p><FromRoster on={own} no={(m) => (own.length >= p.size && !own.includes(m.id) ? 'The party is full.' : R.joinNo(d, r, own, m.id))} onPick={flip} /></>}
    {no && <p class="said" role="alert">{no}</p>}
    {matched && r.heroes.some((m) => R.bonuses(d, m).length) && <p class="quiet">Against rivals, the bonuses of rolled Heroes do not count.</p>}
  </>;
}
/** The same own party for a changed battle: at the new Level, and with or without the bonuses of the dice. Nothing, when the party was not ours. */
export function ownAgain(p: Plan, c: Change): Change {
  const r = kept.peek(), d = db.peek(), ids = p.parties[0].heroes.map((h) => h.id);
  if (!r || !d || c.party !== undefined || (c.level === undefined && c.mode === undefined && c.scenario === undefined) || (c.size ?? p.size) !== p.size || !ids.every((id) => r.heroes.some((m) => m.id === id)) || profileOf(c.scenario ?? p.scenario) !== 'core') return c;
  const own = r.parties.find((x) => x.heroes.length === ids.length && x.heroes.every((h) => ids.includes(h))) ?? { id: '', name: p.parties[0].name, heroes: ids, leader: ids[p.parties[0].leader], cart: [], wear: {}, at: 0 };
  try { return { ...c, party: { ...R.takeParty(d, r, own, { lvl: c.level ?? p.level, matched: (c.mode ?? p.mode) === 'pvpve' }), name: p.parties[0].name } }; } catch { return c; }
}
