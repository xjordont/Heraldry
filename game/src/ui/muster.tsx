// Everything between the title screen and the first roll: Play Now, Skirmish, Learn to Play, the draft of Basic Mode, and the briefing.
// They all fill in one plan (src/game/plan.ts), and the briefing shows it, with a way to change every item.
import { computed, signal } from '@preact/signals';
import type { ComponentChildren, CSSProperties } from 'preact';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { picker } from '../ai/random.ts';
import { begin, layable } from '../game/battle.ts';
import { aim, facts, hereOf, LEVEL, STYLE, type Fact } from '../game/brief.ts';
import { secondAhead } from '../game/ways.ts';
import { adventures, alter, draftOrder, draftPick, draftTurn, makePlan, makePlanSteps, profileOf, roster, type Adventure, type Change, type Plan, type RivalLevel, type Wish } from '../game/plan.ts';
import { PLAYED, styled } from '../game/rival.ts';
import { chosen, flip, HAND, packsOf, placing, VARIANTS, withPacks } from '../game/variants.ts';
import { climates, T } from '../scenarios/index.ts';
import type { HeroRecord } from '../engine/api.ts';
import type { Side } from '../engine/types.ts';
import { STYLES, type Style } from '../setup/party.ts';
import { company, list } from './log.ts';
import { Page } from './app.tsx';
import { artFor } from './assets.ts';
import { Blocks } from './blocks.tsx';
import { db, entry, nameOf } from './book.ts';
import { show, UnitSheet } from './card.tsx';
import { teach } from './coach.tsx';
import { newSeed, ready, noStart, startGame } from './games.ts';
import { ownNames } from './kept.ts';
import { OwnParties, ownAgain } from './heroes.tsx';
import { Band, Brush, Btn, Check, Choices, cx, Face, Label, longest, Lozenge, Num, Picture, Sheet, Tag } from './kit.tsx';
import { parseText } from './pages.ts';
import { Raised } from './raised.tsx';
import { Duties } from './duties.tsx';
import { Rich } from './rich.tsx';
import { breath, slowly } from './pace.ts';
import { go, route } from './route.ts';
import { set as setSettings, settings } from './settings.ts';

/** The battle that is being prepared. */
export const plan = signal<Plan | null>(null);
const wrong = signal<string | null>(null), busy = signal(false), open = signal(false);
const can = computed(() => (open.value && db.value ? adventures(db.value) : []));
/** Opens the rules behind the page, and says when they are there. */
function useReady(): boolean {
  useEffect(() => { if (!open.peek()) void ready().then(() => { open.value = true; }, (e: Error) => { wrong.value = e.message; }); }, []);
  return open.value;
}
const Opening = ({ title, arms }: { title: string; arms: number }) => <Page title={title} arms={arms}><p class="lede" role="status">{wrong.value ?? 'Opening the book.'}</p></Page>;
let laying = false;
async function prepare(w: Wish): Promise<void> {
  if (laying) return;
  laying = true;
  const from = route.peek();
  try {
    const p = await slowly(makePlanSteps(db.peek()!, { seed: newSeed(), taken: ownNames(), ...w }));
    await breath();
    // Whoever has gone elsewhere in the meantime stays there.
    if (route.peek() !== from) return;
    plan.value = p; wrong.value = null; go('muster');
  } catch (e) { wrong.value = (e as Error).message; } finally { laying = false; }
}
function change(c0: Change): void { try { const c = ownAgain(plan.peek()!, c0); plan.value = alter(db.peek()!, plan.peek()!, c); wrong.value = null; } catch (e) { wrong.value = (e as Error).message; } }
/** The same battle with new dice, by way of the briefing. */
export function again(p: Plan): void { const seed = newSeed(); plan.value = p.rival?.masked ? alter(db.value!, p, { seed }) : { ...p, seed }; go('muster'); }
async function fight(lessons = true): Promise<void> {
  if (busy.peek()) return;
  busy.value = true;
  try { const b = await startGame(plan.peek()!); if (b.plan.from === 'learn') teach(b.id, lessons); plan.value = null; } catch (e) { console.error(e); wrong.value = noStart(e); setTimeout(() => document.querySelector('.said[role=alert]')?.scrollIntoView({ block: 'center' }), 60); }
  busy.value = false;
}
const climateName = (c: string): string => (c === 'basic' ? 'Basic Mode' : c === 'learn' ? 'Learn to Play' : climates().find((x) => x.id === c)?.name ?? 'Any climate');
/** Two rivals at either end of the same chest: the book's own picture of what the game is, for the scenario that has none. */
const CHEST = 'ART-END-WHAT-IS-HERALDRY-SKIRMISH';
export const pictureOf = (a: { id: string; climate: string }): string | undefined => artFor(a.id) ?? artFor(`cli.${a.climate}`) ?? CHEST;
const first = (t: string, n = 1): string => (t.match(/[^.!?]+[.!?]+/g) ?? [t]).slice(0, n).join('').trim();
const sizes = (a: Adventure): string => (a.sizes[0] === a.sizes[1] ? `${a.sizes[0]}` : `${a.sizes[0]} to ${a.sizes[1]}`);

/* ---------------------------------------------------------------- Play Now */

function Way({ pic, name, note, line, no, onClick }: { pic?: string; name: string; note: string; line: string; no?: string; onClick: () => void }) {
  return <button type="button" class={cx('gate', no && 'no')} aria-disabled={no ? 'true' : undefined} onClick={() => { if (!no) onClick(); }}><Picture id={pic} alt="" eager /><span class="gate-text"><b>{name}</b><Brush kind="head" /><span class="gate-line">{no ?? line}</span><small>{note}</small></span></button>;
}
export function PlayNow() {
  if (!useReady()) return <Opening title="Play Now" arms={5} />;
  // One of the six that the book marks as an introduction, another one each time, so that Play Now is not the same evening twice.
  const wild = useMemo(() => { const l = can.value.filter((a) => a.modes.includes('pve')), easy = l.filter((a) => a.intro), from = easy.length ? easy : l; return from[newSeed() % Math.max(1, from.length)]; }, [can.value]), duel = can.value.find((a) => a.climate === 'basic') ?? can.value.find((a) => a.modes.includes('pvpve'));
  return (
    <Page title="Play Now" arms={5} wide>
      <p class="lede">Choose whom you face. Everything else is ready, and you can change it before the first roll.</p>
      <div class={cx('gates', !wild && 'turned')}>
        <Way name="Against the wilds" pic={wild ? pictureOf(wild) : 'ART-END-MONSTER-PHASE'} line={wild ? `${wild.name}. ${first(wild.flavour)}` : ''} note="Your party alone, against Monsters and the land." no={wild ? undefined : 'No adventure against the wilds is in this build yet.'} onClick={() => void prepare({ from: 'play', scenario: wild!.id, mode: 'pve', variants: ['auto-setup'] })} />
        <Way name="Against rivals" pic={duel ? pictureOf(duel) : undefined} line={duel ? `${duel.name}. ${first(duel.flavour || 'Leave with more coins than the other party.')}` : ''} note="A second party wants the same prize." onClick={() => void prepare({ from: 'play', scenario: duel!.id, mode: 'pvpve', variants: ['auto-setup'] })} />
      </div>
      {wrong.value && <p class="said" role="alert">{wrong.value}</p>}
    </Page>
  );
}

/* ---------------------------------------------------------------- Skirmish */

const against = signal<'pvpve' | 'pve'>('pvpve');
export function Skirmish() {
  if (!useReady()) return <Opening title="Skirmish" arms={10} />;
  const l = can.value.filter((a) => a.climate !== 'learn' && a.modes.includes(against.value)), groups = [...new Set(l.map((a) => a.climate))];
  const roll = (from: Adventure[]): void => void prepare({ from: 'skirmish', scenario: from[picker(newSeed())(from.length)].id, mode: against.value });
  return (
    <Page title="Skirmish" arms={10} wide>
      <Choices label="Against" value={against.value} options={[['pvpve', 'Against rivals'], ['pve', 'Against the wilds']]} onChange={(v) => { against.value = v; }} />
      {l.length > 1 && <div class="row roll-row"><Btn onClick={() => roll(l)}>Roll for a scenario</Btn><span class="quiet">One of {l.length}, by chance.</span></div>}
      {!l.length && <p class="lede">No scenario of this kind is in this build yet. The Codex has every one of them to read.</p>}
      {groups.map((c) => { const own = l.filter((a) => a.climate === c); return (
        <section key={c} class="climate" aria-label={climateName(c)}>
          <Band title={climateName(c)} right={own.length > 1 && c !== 'basic' ? <button type="button" class="band-btn" onClick={() => roll(own)}>Roll</button> : undefined} />
          {c !== 'basic' && <Picture id={artFor(`cli.${c}`)} cls="climate-art" alt="" />}
          <ul class="scenes">{own.map((a) => (
            <li key={a.id}><button type="button" onClick={() => void prepare({ from: 'skirmish', scenario: a.id, mode: against.value })}>
              <Picture id={pictureOf(a)} alt="" />
              <span><b>{a.name}</b>{a.intro && <>{' '}<Tag line>Intro</Tag></>}<q>{a.flavour ? first(a.flavour, 2) : c === 'basic' ? '24 printed Heroes, a Strongbox, and three packs of Monsters who sleep until somebody comes too near.' : ''}</q><small>{a.rounds} rounds, {sizes(a)} Heroes in each party</small></span>
            </button></li>
          ))}</ul>
        </section>
      ); })}
      {wrong.value && <p class="said" role="alert">{wrong.value}</p>}
    </Page>
  );
}

/* ------------------------------------------------------------ the briefing */

/** The terms of the battle, in the words of the book. */
export function Facts({ l, small }: { l: { head: string; text: string }[]; small?: boolean }) {
  return <dl class={cx('terms', small && 'small')}>{l.map((f) => <div key={f.head}><dt>{f.head}</dt><dd><Blocks list={parseText(f.text, `f${f.head.length}`)} art={false} /></dd></div>)}</dl>;
}
const roleOf = (h: HeroRecord): string => entry(h.id)?.e.role ?? '';
const kin = (h: HeroRecord): string => `${nameOf(h.anc)} ${nameOf(h.cls)}`.trim();
const faceFor = (h: HeroRecord): string | undefined => (artFor(h.id) ? h.id : artFor(h.cls) ? h.cls : artFor(h.anc) ? h.anc : undefined);
/** A party as a row of faces. Pressing one opens the Hero record. */
function Troop({ p, side }: { p: Plan; side: 0 | 1 }) {
  const party = p.parties[side], [who, set] = useState(-1), s = useMemo(() => (who < 0 ? null : begin(p).state), [p, who < 0]);
  const at = (): number => s!.parties[side]!.heroes[who];
  return (
    <>
      <div class="troop" style={{ '--n': Math.max(3, party.heroes.length), '--l': longest(party.heroes.map((h) => h.name)) } as CSSProperties}>{party.heroes.map((h, i) => <button key={h.id} type="button" onClick={() => set(i)} aria-label={`${h.name}, ${kin(h)}${i === party.leader ? ', Party Leader' : ''}. Hero record`}><Face of={faceFor(h)} name={h.name} side={side} /><b>{h.name}</b><small>{kin(h)}</small></button>)}</div>
      {s && who >= 0 && <UnitSheet s={s} u={at()} onClose={() => set(-1)} />}
    </>
  );
}
type Item = 'scenario' | 'mode' | 'size' | 'level' | 'party' | 'rivals' | 'weather' | 'setup' | 'second' | 'variants';
function Row({ name, value, k, set, children }: { name: string; value: ComponentChildren; k?: Item; set: (k: Item) => void; children?: ComponentChildren }) {
  return <div class="item"><dt>{name}</dt><dd>{value}</dd>{k && <Btn kind="plain" small onClick={() => set(k)} aria-label={`Change: ${name}`}>Change</Btn>}{children}</div>;
}
export function Muster() {
  const ok = useReady(), p = plan.value, [what, set] = useState<Item | null>(null);
  useEffect(() => { if (ok && !plan.peek()) { try { plan.value = makePlan(db.peek()!, { from: 'play', seed: newSeed(), taken: ownNames(), variants: ['auto-setup'] }); } catch (e) { wrong.value = (e as Error).message; } } }, [ok]);
  if (!ok || !p) return <Opening title="Briefing" arms={10} />;
  const a = can.value.find((x) => x.id === p.scenario)!, core = profileOf(p.scenario) === 'core', auto = p.variants.includes('auto-setup'), learn = p.from === 'learn', here = hereOf(p), own = facts(db.value!, p.scenario, p.mode, here), f = core ? [...own.slice(0, 1), ...secondAhead(p.mode, p.variants, nameOf(p.variants.find((v) => v.startsWith('sec:'))?.slice(4))), ...own.slice(1)] as Fact[] : own, wea = p.weather && p.weather !== 'none' ? nameOf(p.weather) : null;
  const more = <>
    {core && <Row name="Weather" k={p.variants.includes('matched') ? undefined : 'weather'} set={set} value={p.variants.includes('matched') ? 'None, as Competitive Matched Play has it' : wea ?? (p.weather === 'none' ? 'None' : 'Rolled at the start')} />}
    {!learn && <Row name="Setup" k="setup" set={set} value={auto ? 'Everybody is placed for you' : p.variants.includes(HAND) && p.mode === 'pvpve' ? 'You place the terrain and your own Heroes' : 'You place your own Heroes'} />}
    {profileOf(p.scenario) === 'basic' && <Row name="Variants" k="variants" set={set} value={chosen(p.variants).length ? list(chosen(p.variants)) : 'None'} />}
    {core && p.mode === 'pve' && <Row name="Secondary Objective" k="second" set={set} value={nameOf(p.variants.find((v) => v.startsWith('sec:'))?.slice(4)) || 'Rolled at the start'} />}
    {core && p.mode === 'pvpve' && <Row name="Secondary Objectives" k="second" set={set} value={p.variants.includes('matched') ? 'Competitive Matched Play' : p.variants.includes('draft') ? 'Drafted' : 'Rolled'} />}
  </>;
  return (
    <div class="muster">
      <Page title="Briefing" arms={learn ? 12 : core ? 10 : 13}>
        <Picture id={pictureOf(a)} cls="entry-art scenario" alt="" eager />
        <header class="muster-head"><Tag>{climateName(a.climate)}</Tag><h2>{a.name}</h2><Brush /></header>
        {a.flavour && <p class="flavour">{a.flavour}</p>}
        <p class="aim"><Rich text={aim(db.value!, p.scenario, p.mode, here)} /></p>
        <Duties scenario={p.scenario} at={here} />
        <Label>This battle</Label>
        <dl class="items">
          {!learn && <Row name="Scenario" k="scenario" set={set} value={a.name} />}
          {a.modes.length > 1 && <Row name="Against" k="mode" set={set} value={p.mode === 'pve' ? 'The wilds' : 'A rival party'} />}
          {!learn && <Row name="Heroes" k={a.sizes[0] < a.sizes[1] ? 'size' : undefined} set={set} value={`${p.size} ${p.mode === 'pve' ? 'in your party' : 'in each party'}`} />}
          {core && <Row name="Level" k="level" set={set} value={p.level} />}
          <Row name="Your party" k={learn ? undefined : 'party'} set={set} value={p.parties[0].name}><Troop p={p} side={0} />{core && <Raised heroes={p.parties[0].heroes} />}</Row>
          {p.parties[1] && <Row name="The rivals" k={learn ? undefined : 'rivals'} set={set} value={<>{p.parties[1].name}{!learn && <small>{p.rival!.masked ? 'Nobody knows how good they are' : LEVEL[p.rival!.level]}.{!styled(p) ? '' : p.rival!.hidden ? ' The report will tell how they meant to play.' : ` ${STYLE[p.rival!.style].name}.`}</small>}</>}><Troop p={p} side={1} /></Row>}
          {!core && more}
        </dl>
        {core && <details class="scn"><summary>Weather, setup, and more</summary><dl class="items">{more}</dl></details>}
        <Label>The terms</Label>
        <Facts l={f} />
        {wrong.value && <p class="said" role="alert">{wrong.value}</p>}
      </Page>
      <footer class="page-foot"><Btn kind="main" onClick={() => void fight()}>{busy.value ? 'Setting the table' : 'Begin'}</Btn></footer>
      {what && <Changer k={what} p={p} a={a} onClose={() => set(null)} />}
    </div>
  );
}

/** Step 7 of 10.1: what the scenario requires stands, and the parties place the rest in turn, the loser of the Setup Roll-off first. */
function ByHand({ p }: { p: Plan }) {
  const l = useMemo(() => { try { return layable(p); } catch { return []; } }, [p.scenario, p.seed, p.size]), n = new Map<string, number>();
  for (const x of l) { const k = x.replace(/^an? |, .*$/g, ''); n.set(k, (n.get(k) ?? 0) + 1); }
  return l.length ? <><Check on={p.variants.includes(HAND)} onChange={(on) => change({ variants: flip(p.variants, HAND, on) })}>Place the terrain by hand</Check><p class="quiet">What the scenario requires stands already. The parties place the rest in turn, and whoever loses the Setup Roll-off begins. On this map: {list([...n].map(([k, x]) => `${k}${x > 1 ? ` × ${x}` : ''}`))}.</p></>
    : <p class="quiet">On this map the scenario requires every piece of terrain, so none is left to place by hand.</p>;
}
const TITLE: Record<Item, string> = { scenario: 'Scenario', mode: 'Against', size: 'Heroes in each party', level: 'Level', party: 'Your party', rivals: 'The rivals', weather: 'Weather', setup: 'Setup', variants: 'Variants', second: 'Secondary Objective' };
/** One thing out of a list, each with a line about it. */
function Options<V extends string>({ label, value, l, onChange }: { label: string; value: V; l: { v: V; name: string; note?: ComponentChildren }[]; onChange: (v: V) => void }) {
  return <div class="options picks" role="radiogroup" aria-label={label}>{l.map((x) => <button key={x.v} type="button" role="radio" aria-checked={x.v === value} class={cx('option', x.v === value && 'on')} onClick={() => onChange(x.v)}><b>{x.name}</b><i aria-hidden="true">{x.v === value && <Lozenge />}</i>{x.note && <small>{x.note}</small>}</button>)}</div>;
}
function Changer({ k, p, a, onClose }: { k: Item; p: Plan; a: Adventure; onClose: () => void }) {
  const core = profileOf(p.scenario) === 'core', done = (c: Change): void => { change(c); onClose(); };
  const body = ((): ComponentChildren => {
    switch (k) {
      case 'scenario': return <Options label="Scenario" value={p.scenario} l={can.value.filter((x) => x.climate !== 'learn').map((x) => ({ v: x.id, name: x.name, note: `${climateName(x.climate)}${x.flavour ? `. ${first(x.flavour)}` : ''}` }))} onChange={(scenario) => done({ scenario })} />;
      case 'mode': return <Options label="Against" value={p.mode} l={[{ v: 'pve', name: 'The wilds', note: 'Your party alone, with a Pressure Clock.' }, { v: 'pvpve', name: 'A rival party', note: 'Both want the same prize, and the Monsters want neither.' }]} onChange={(mode) => done({ mode })} />;
      case 'size': return <Choices label="Heroes in each party" value={p.size} options={Array.from({ length: a.sizes[1] - a.sizes[0] + 1 }, (_, i) => [a.sizes[0] + i, String(a.sizes[0] + i)])} onChange={(size) => change({ size })} />;
      case 'level': return <><p class="quiet">Every Hero of both parties begins at this Level.</p><div class="levels" role="radiogroup" aria-label="Level">{Array.from({ length: 10 }, (_, i) => <button key={i} type="button" role="radio" aria-checked={p.level === i + 1} onClick={() => change({ level: i + 1 })}><Num n={i + 1} /></button>)}</div><Raised heroes={p.parties[0].heroes} open /></>;
      case 'weather': return <Options label="Weather" value={p.weather ?? 'roll'} l={[{ v: 'roll', name: 'Rolled at the start', note: p.mode === 'pvpve' ? 'One result for the whole battle. Any other choice needs the agreement of both parties.' : 'One result for the whole battle, as the book has it.' }, { v: 'none', name: 'None' }, ...(T.weather.get(a.climate) ?? []).map((w) => ({ v: w.id as string, name: w.name as string, note: <Rich text={w.effect as string} links={false} /> }))]} onChange={(v) => done({ weather: v === 'roll' ? null : v })} />;
      case 'setup': return <><Check on={p.variants.includes('auto-setup')} onChange={(on) => change({ variants: placing(p.variants, on) })}>Place everybody for me</Check><p class="quiet">Otherwise you choose your edge and a square for each of your Heroes. Every question there has a button that answers it for you.</p>{core && p.mode === 'pvpve' && !p.variants.includes('auto-setup') && <ByHand p={p} />}{profileOf(p.scenario) === 'basic' && !p.variants.includes('auto-setup') && <><Check on={p.variants.includes(HAND)} onChange={(on) => change({ variants: flip(p.variants, HAND, on) })}>Place the terrain by hand</Check><p class="quiet">The parties lay the road and the terrain in turn.</p></>}</>;
      case 'variants': return <>
        {VARIANTS.map((v) => <div key={v.id}><Check on={p.variants.includes(v.id)} onChange={(on) => change({ variants: flip(p.variants, v.id, on) })}>{v.name}</Check><p class="quiet">{v.does}{v.needs && ` It brings the ${VARIANTS.find((x) => x.id === v.needs)!.name} with it.`}</p></div>)}
        <Label>Random Monster Groups</Label>
        <Options label="Random Monster Groups" value={packsOf(p.variants) ?? ''} l={[{ v: '', name: 'Off', note: 'Goblins, Skeleton Warriors, and Bandits, as the scenario has them.' }, ...[...new Set(T.random.map((x) => x.climate as string))].map((c) => ({ v: c, name: climateName(c), note: 'Three packs, rolled among the weakest Monsters of this Climate.' }))]} onChange={(c) => change({ variants: withPacks(p.variants, c || null) })} />
      </>;
      // 11114: roll or choose.
      case 'second': if (p.mode === 'pve') { const rest = p.variants.filter((v) => !v.startsWith('sec:')); return <Options label="Secondary Objective" value={p.variants.find((v) => v.startsWith('sec:')) ?? ''} l={[{ v: '', name: 'Rolled at the start', note: 'One of the twenty of this Climate, by a d20.' }, ...(T.secondary.get(a.climate) ?? []).map((x) => ({ v: `sec:${x.id}`, name: x.name as string }))]} onChange={(v) => done({ variants: v ? [...rest, v] : rest })} />; } { const now = p.variants.includes('matched') ? 'matched' : p.variants.includes('draft') ? 'draft' : 'roll', rest = p.variants.filter((v) => v !== 'matched' && v !== 'draft'); return <Options label="Secondary Objectives" value={now} l={[{ v: 'roll', name: 'Rolled', note: 'Each party rolls one.' }, { v: 'draft', name: 'Drafted', note: 'Each party rolls two, and keeps one.' }, { v: 'matched', name: 'Competitive Matched Play', note: 'One objective for both, no weather, and as little chance as the book allows.' }]} onChange={(v) => done({ variants: v === 'roll' ? rest : [...rest, v] })} />; }
      case 'party': return core
        ? <><OwnParties p={p} sizes={a.sizes} onTake={done} /><Label>Deal a party that plays as</Label><Options label="Style" value="" l={STYLES.map((s) => ({ v: s as string, name: STYLE[s].name, note: STYLE[s].does }))} onChange={(s) => done({ party: { style: s as Style } })} /></>
        : <Roster p={p} onChange={(ids) => change({ party: { name: p.parties[0].name, ids } })} />;
      case 'rivals': return <>
        <Label>Difficulty</Label>{PLAYED.length < 2 ? <p><b>{LEVEL[PLAYED[0]]}</b></p> : <Choices label="Difficulty" value={p.rival!.masked ? '' as RivalLevel : p.rival!.level} options={PLAYED.map((x): [RivalLevel, string] => [x, LEVEL[x]])} onChange={(level) => change({ rival: { level, masked: false } })} />}
        <Check on={!!p.rival!.masked} onChange={(masked) => change({ rival: masked ? { masked } : { level: 'recruit', masked } })}>Leave it to chance, and tell it in the report</Check>{!p.rival!.masked && <p class="quiet">{LEVELNOTE[p.rival!.level]}</p>}
        <Label>Manners</Label><Check on={settings.value.mercy} onChange={(mercy) => setSettings({ mercy })}>Merciful: they never strike a Hero who is Knocked Out</Check>
        {styled(p) && <><Label>Style</Label><Options label="Style" value={p.rival!.hidden ? 'any' : p.rival!.style as string} l={[{ v: 'any', name: 'A surprise', note: 'The report tells it when the battle is over.' }, ...STYLES.map((s) => ({ v: s as string, name: STYLE[s].name, note: STYLE[s].does }))]} onChange={(s) => change({ rival: { style: s === 'any' ? null : s as Style } })} /></>}
        {!core && <><Label>Their Heroes</Label><Troop p={p} side={1} /></>}
      </>;
    }
  })();
  const again = k === 'party' ? <Btn onClick={() => change({ party: null, seed: newSeed() })}>Deal another</Btn> : k === 'rivals' ? <Btn onClick={() => change({ rivals: null, seed: newSeed() })}>Deal other rivals</Btn> : null;
  return <Sheet title={TITLE[k]} cls="changer" onClose={onClose} foot={<>{again}{k === 'party' && !core && p.mode === 'pvpve' && <Btn onClick={() => { onClose(); go('draft'); }}>Draft</Btn>}<Btn kind="main" onClick={onClose}>Done</Btn></>}>{k === 'party' && <Troop p={p} side={0} />}{body}{wrong.value && <p class="said" role="alert">{wrong.value}</p>}</Sheet>;
}
const LEVELNOTE: Record<RivalLevel, string> = {
  recruit: 'They make the most of the turn in front of them, and look no further.', veteran: 'Sound play, move by move.', captain: 'They plan the whole round, and choose who acts when.', warlord: 'They look ahead, and give nothing away.',
};

/* ---------------------------------------------------- choosing printed Heroes */

function HeroRow({ id, on, no, taken, onClick }: { id: string; on: boolean; no?: boolean; taken?: string; onClick: () => void }) {
  const e = entry(id)!.e;
  return (
    <li class={cx('hero-row', on && 'on', taken && 'taken')}>
      <button type="button" aria-pressed={on} disabled={!!taken || (no && !on)} onClick={onClick} aria-label={`${e.name}, ${nameOf(e.anc)} ${nameOf(e.cls)}. ${e.role}${taken ? `. Chosen by ${taken}` : ''}`}>
        <Face of={id} name={e.name} /><span><b>{e.name}</b><small>{nameOf(e.anc)} {nameOf(e.cls)}. {taken ? `With ${company(taken)}.` : `${e.role}.`}</small></span><i aria-hidden="true">{on && <Lozenge />}</i>
      </button>
      <button type="button" class="card-link" onClick={() => show(id)} aria-label={`Card of ${e.name}`}>Card</button>
    </li>
  );
}
function Roster({ p, onChange }: { p: Plan; onChange: (ids: string[]) => void }) {
  const [own, set] = useState<string[]>(() => p.parties[0].heroes.map((h) => h.id)), l = roster(db.value!);
  // A dealt party arrives while the sheet is open.
  useEffect(() => { set(p.parties[0].heroes.map((h) => h.id)); }, [p.parties[0]]);
  // The last choice completes the party, and nothing more needs to be pressed.
  const flip = (id: string): void => { const n = own.includes(id) ? own.filter((x) => x !== id) : [...own, id]; set(n); if (n.length === p.size) onChange(n); };
  return <>
    <Label>Or choose them yourself</Label>
    <p class="ask" role="status">{own.length === p.size ? 'Take one out to make room for another.' : `${own.length} of ${p.size} Heroes. Choose ${p.size - own.length} more.`}</p>
    <ul class="roster">{l.map((id) => <HeroRow key={id} id={id} on={own.includes(id)} no={own.length >= p.size} onClick={() => flip(id)} />)}</ul>
  </>;
}

/* ------------------------------------------------------- the draft (B.3) */

export function Draft() {
  const ok = useReady(), p = plan.value;
  if (!ok || !p || profileOf(p.scenario) !== 'basic') return <Page title="The draft" arms={13}><p class="lede">{ok ? 'A draft belongs to a battle in Basic Mode.' : 'Opening the book.'}</p>{ok && <div class="row"><Btn kind="main" onClick={() => go('skirmish')}>Skirmish</Btn></div>}</Page>;
  return <Drafting p={p} />;
}
function Drafting({ p }: { p: Plan }) {
  const [picks, set] = useState<[Side, string][]>([]), [mind, setMind] = useState<string | null>(null), seed = useRef(newSeed()), pick = useMemo(() => picker(seed.current), []);
  // The book does not say who is Player A, so a toss does.
  const we = useMemo((): 0 | 1 => { for (let i = 0; i < 4; i++) pick(2); return pick(2) as 0 | 1; }, []), all = roster(db.value!), of = (s: Side): string[] => picks.filter((x) => x[0] === s).map((x) => x[1]), taken = picks.map((x) => x[1]);
  const turn = draftTurn(we === 0 ? [of(0).length, of(1).length] : [of(1).length, of(0).length], p.size), mine = !!turn && turn.who === we, names = [p.parties[0].name, p.parties[1].name];
  const take = (s: Side, id: string): void => { set((l) => [...l, [s, id]]); setMind(null); };
  useEffect(() => { if (!turn || mine) return; const id = setTimeout(() => take(1, draftPick(db.peek()!, of(1), taken, pick)), 650); return () => clearTimeout(id); }, [picks.length]);
  // The parties, and how many are still to choose, stand at the top: a list that has been scrolled goes back there after each choice of ours.
  const top = useRef<HTMLDivElement>(null);
  useEffect(() => { if (picks.length && picks.at(-1)![0] === 0) top.current?.scrollIntoView({ block: 'nearest' }); }, [picks.length]);
  const finish = (): void => { change({ party: { name: names[0], ids: of(0) }, rivals: { name: names[1], ids: of(1) } }); go('muster'); };
  const bench = (s: 0 | 1) => <section aria-label={`${names[s]}, ${s ? 'the rivals' : 'your party'}`}><Label as="div">{names[s]}<span class="whose">, {s ? 'the rivals' : 'your party'}</span></Label><div class="bench">{Array.from({ length: p.size }, (_, i) => { const id = of(s)[i]; return <span key={i} class={cx(!id && 'free')}>{id ? <><Face of={id} name={nameOf(id)} side={s} /><small>{nameOf(id)}</small></> : <><svg viewBox="-1 -1 25 29.14" aria-hidden="true"><path d="M0 0L23 0L23 11.8C23 21 14.6 24 11.5 27.1C8.4 24 0 21 0 11.8Z" /></svg><small>open</small></>}</span>; })}</div></section>;
  return (
    <div class="muster">
      <Page title="The draft" arms={13} wide>
        <div class="benches" ref={top}>{bench(0)}{bench(1)}</div>
        <p class="ask" role="status">{!turn ? 'Both parties are full.' : mine ? `Choose ${turn.n === 1 ? 'a Hero' : `${turn.n} Heroes, one after the other`}.` : `The rivals, ${names[1]}, are choosing.`}</p>
        <p class="quiet">{we === 0 ? 'The toss is yours: you choose first.' : `The toss went to the rivals, ${names[1]}: they choose first.`} The parties take {list(draftOrder(p.size).map(String))} in turn, and then both are full.</p>
        <ul class="roster">{all.map((id) => { const by = picks.find((x) => x[1] === id); return <HeroRow key={id} id={id} on={mind === id} taken={by ? names[by[0]] : undefined} no={!mine} onClick={() => setMind(mind === id ? null : id)} />; })}</ul>
      </Page>
      <footer class="page-foot">
        {turn ? <><Btn no={mine ? undefined : 'Wait'} onClick={() => { if (mine) take(0, draftPick(db.peek()!, of(0), taken, pick)); }}>Choose for me</Btn><Btn kind="main" no={mine && mind ? undefined : 'Choose a Hero'} onClick={() => { if (mine && mind) take(0, mind); }}>{mind ? `Take ${nameOf(mind)}` : 'Take'}</Btn></> : <Btn kind="main" onClick={finish}>To the briefing</Btn>}
      </footer>
    </div>
  );
}

/* ----------------------------------------------------------- Learn to Play */

export function Learn() {
  const ok = useReady(), a = can.value.find((x) => x.climate === 'learn');
  useEffect(() => { if (ok && a && (plan.peek()?.from !== 'learn')) { try { plan.value = makePlan(db.peek()!, { from: 'learn', scenario: a.id, seed: newSeed() }); } catch (e) { wrong.value = (e as Error).message; } } }, [ok]);
  const p = plan.value;
  if (!ok || !a || p?.from !== 'learn') return <Opening title="Learn to Play" arms={12} />;
  return (
    <div class="muster">
      <Page title="Learn to Play" arms={12}>
        <Picture id={pictureOf(a)} cls="entry-art scenario" alt="" eager />
        <header class="muster-head"><Tag>Learn to Play</Tag><h2>{a.name}</h2><Brush /></header>
        <p class="flavour">{a.flavour}</p>
        <p>Two Heroes against two, four wolves, one satchel, and {a.rounds} rounds. The book teaches one thing at a time, as the round comes to it. You can stop the lessons whenever you like, and play on.</p>
        <Label>The terms</Label>
        <Facts l={facts(db.value!, p.scenario, p.mode, hereOf(p))} />
        <Label>Who fights</Label>
        <dl class="items"><Row name="Your party" set={() => {}} value={p.parties[0].name}><Troop p={p} side={0} /></Row><Row name="The rivals" set={() => {}} value={p.parties[1].name}><Troop p={p} side={1} /></Row></dl>
        {wrong.value && <p class="said" role="alert">{wrong.value}</p>}
      </Page>
      <footer class="page-foot"><Btn onClick={() => void fight(false)}>Without lessons</Btn><Btn kind="main" onClick={() => void fight()}>Begin</Btn></footer>
    </div>
  );
}
