// The campaigns that are kept, and the form that starts another.
import { signal } from '@preact/signals';
import { useEffect } from 'preact/hooks';
import { picker } from '../../ai/random.ts';
import { LEVEL, STYLE } from '../../game/brief.ts';
import { partyName } from '../../game/names.ts';
import { PLAYED } from '../../game/rival.ts';
import type { RivalLevel } from '../../game/plan.ts';
import type { Style } from '../../setup/party.ts';
import { Page, refreshSaves, saves, store, trouble } from '../app.tsx';
import { exportSave } from '../options.tsx';
import { newSeed } from '../games.ts';
import { ownNames } from '../kept.ts';
import { Btn, Choices, cx, Label, Lozenge, Picture } from '../kit.tsx';
import { askSave, Said, SaveSheets } from '../options.tsx';
import { Rich } from '../rich.tsx';
import { go } from '../route.ts';
import { begin, forget, kept, openCampaign, wrong } from './open.ts';
import { opening, to } from './parts.tsx';

const when = (t: number): string => new Date(t).toLocaleString('en-CA', { dateStyle: 'medium', timeStyle: 'short' });
export function List() {
  // What is on the table has moved on since the list was read: it is written down first, and then the list is read again.
  useEffect(() => { void kept(); }, []);
  const l = saves.value.filter((m) => m.kind === 'campaign');
  return (
    <div class="muster">
      <Page title="Campaign" arms={11}>
        <Picture id="ART-CAM-11-1-CAMPAIGN-OVERVIEW" cls="entry-art scenario" alt="" eager />
        <p class="lede"><Rich text={opening('111-campaign-overview', 2)} /></p>
        <p class="quiet"><Rich text="Adventure, come home, and build. The party that completes 5 of the 10 Components of its Stronghold has achieved **Triumph**." /></p>
        {trouble.value && <p class="panel" role="alert">{trouble.value}</p>}
        <Said />
        <Label as="h3">Your campaigns</Label>
        {l.length ? <ul class="save-list camp-list">{l.map((m) => (
          <li key={m.id}>
            <div><h3>{m.name}</h3><p class="quiet">{m.note}</p><p class="quiet">{when(m.at)}</p></div>
            <div class="row"><Btn kind="main" small onClick={() => void openCampaign(m, false)} aria-label={`Open ${m.name}`}>{m.done ? 'Read' : 'Go on'}</Btn><Btn kind="plain" small onClick={() => void exportSave([m.id], m)} aria-label={`Export ${m.name}`}>Export</Btn><Btn kind="plain" small onClick={() => askSave('remove', m)} aria-label={`Delete ${m.name}`}>Delete</Btn></div>
          </li>
        ))}</ul> : <p class="none">None yet. A campaign takes many evenings, and it is kept after every decision.</p>}
        {store.value && <Btn kind="plain" onClick={() => { trouble.value = null; askSave('import'); void refreshSaves(); }}>Import a campaign</Btn>}
        <SaveSheets gone={forget} />
      </Page>
      <footer class="page-foot"><Btn kind="main" onClick={() => go('campaign', 'new')}>New campaign</Btn></footer>
    </div>
  );
}

interface Wish { mode: 'solo' | 'rival'; name: string; size: number; how: 'deal' | 'make'; lean: Style | ''; level: RivalLevel; style: Style | 'hidden'; second: 'rolled' | 'matched' | 'draft'; rivals: string }
const pick = (n: number): number => picker(newSeed())(n);
const wish = signal<Wish>({ mode: 'solo', name: '', size: 3, how: 'deal', lean: '', level: 'recruit', style: 'hidden', second: 'rolled', rivals: '' });
const busy = signal(false);
const STYLES = Object.keys(STYLE) as Style[];
const SECOND = { rolled: ['Rolled', 'Each party rolls its own Secondary Objective.'], draft: ['Drafted', 'Each party rolls two Secondary Objectives, and keeps one of them.'], matched: ['Matched', 'Competitive Matched Play: no Weather, and one Secondary Objective that both parties share.'] } as const;
/** How a party leans, or how the rivals play. */
function Styles({ value, none, onChange }: { value: string; none: [string, string, string]; onChange: (v: string) => void }) {
  return <ul class="choice-list two" role="radiogroup" aria-label="Style">{[none, ...STYLES.map((x): [string, string, string] => [x, STYLE[x].name, STYLE[x].does])].map(([id, name, text]) => <li key={id} class={cx('choice', value === id && 'on')}><button type="button" role="radio" aria-checked={value === id} onClick={() => onChange(id)}><span><b>{name}</b><small>{text}</small></span><i aria-hidden="true">{value === id && <Lozenge />}</i></button></li>)}</ul>;
}
export function New() {
  if (!wish.value.name) wish.value = { ...wish.peek(), name: partyName(0, pick, ownNames()), rivals: partyName(1, pick) };
  const w = wish.value, set = (x: Partial<Wish>): void => { wrong.value = null; wish.value = { ...wish.peek(), ...x }; };
  const start = async (): Promise<void> => {
    if (busy.value) return;
    if (!w.name.trim()) { wrong.value = 'Give the party a name first.'; return; }
    busy.value = true;
    try {
      await new Promise((ok) => setTimeout(ok, 30));
      const hidden = w.style === 'hidden';
      await begin({ mode: w.mode, name: w.name.trim(), size: w.size, ...(w.lean ? { style: w.lean } : {}), ...(w.mode === 'rival' ? { rival: { name: w.rivals, level: w.level, ...(hidden ? {} : { style: w.style as Style }) }, ...(w.second === 'rolled' ? {} : { variants: [w.second] }) } : {}) }, w.how === 'deal');
      wish.value = { ...wish.peek(), name: '' };
      to(w.how === 'deal' ? '' : 'go');
    } catch (e) { wrong.value = (e as Error).message; } finally { busy.value = false; }
  };
  const all = (): void => { const mode = w.mode; set({ name: partyName(0, pick, [w.name, ...ownNames()]), rivals: partyName(1, pick, w.rivals), size: mode === 'solo' ? 3 : 4, how: 'deal', lean: STYLES[pick(STYLES.length)], style: 'hidden', second: 'rolled' }); };
  return (
    <div class="muster">
      <Page title="New campaign" arms={11}>
        <Choices label="Against" value={w.mode} options={[['solo', 'The wilds'], ['rival', 'A rival party']]} onChange={(mode) => set({ mode, size: mode === 'solo' ? 3 : 4 })} />
        <p class="quiet">{w.mode === 'solo' ? 'Your party alone, solo or with friends at one table. The campaign is lost with the fourth permanent death.' : 'A second party builds a Stronghold of its own and meets you in every battle. The first to complete 5 Components has won. Matched campaign: both parties begin alike, and nobody gains a bonus for a Hero created by chance.'}</p>
        <Label>Your party</Label>
        <div class="row name-row"><label class="input"><span>Its name</span><input type="text" maxLength={32} value={w.name} onInput={(e) => set({ name: e.currentTarget.value })} /></label><Btn small onClick={() => set({ name: partyName(0, pick, w.name) })}>Another name</Btn></div>
        <Label>Heroes at the start</Label>
        <Choices label="Heroes" value={w.size} options={[[1, '1'], [2, '2'], [3, '3'], [4, '4']]} onChange={(size) => set({ size })} />
        <p class="quiet">{w.mode === 'rival' && w.size < 4 ? 'The rivals begin with as many. A standard campaign begins with 4.' : 'Every battle is scaled to the number of Heroes who go. The Roster can grow to 8 in Town.'}</p>
        <Choices label="Recruits" value={w.how} options={[['deal', 'A full random party'], ['make', 'Create each Hero']]} onChange={(how) => set({ how })} />
        <p class="quiet">{w.how === 'deal' ? 'Everybody is created, named, and equipped for you, and chosen to fit together.' : 'Choose or roll each Hero, step by step, have single ones dealt, or take them from your roster.'}</p>
        <Label>How they lean</Label>
        <Styles value={w.lean} none={['', 'No leaning', 'A sound party for any adventure.']} onChange={(x) => set({ lean: x as Style })} />
        {w.mode === 'rival' && <>
          <Label>The rivals</Label>
          <div class="row name-row"><label class="input"><span>Their name</span><input type="text" maxLength={32} value={w.rivals} onInput={(e) => set({ rivals: e.currentTarget.value })} /></label><Btn small onClick={() => set({ rivals: partyName(1, pick, w.rivals) })}>Another name</Btn></div>
          <Choices label="Difficulty" value={w.level} options={PLAYED.map((x): [RivalLevel, string] => [x, LEVEL[x]])} onChange={(level) => set({ level })} />
          <p class="quiet">They know no more than you do, and their dice are as good as yours. A higher level only thinks further ahead.</p>
          <Styles value={w.style} none={['hidden', 'A surprise', 'Their battles will tell you how they mean to play.']} onChange={(x) => set({ style: x as Wish['style'] })} />
          <Label>Secondary Objectives</Label>
          <Choices label="Secondary Objectives" value={w.second} options={(['rolled', 'draft', 'matched'] as const).map((x) => [x, SECOND[x][0]])} onChange={(second) => set({ second })} />
          <p class="quiet">{SECOND[w.second][1]}</p>
        </>}
        {wrong.value && <p class="said" role="alert">{wrong.value}</p>}
      </Page>
      <footer class="page-foot"><Btn onClick={all}>Choose for me</Btn><Btn kind="main" onClick={() => void start()}>{busy.value ? 'Signing them on' : 'Begin'}</Btn></footer>
    </div>
  );
}
