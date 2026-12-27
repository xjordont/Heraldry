// Starts the interface. The title screen comes first, the saved games and the rulebook follow, and nothing waits for either.
import { effect, signal } from '@preact/signals';
import { Component, render, type ComponentChildren } from 'preact';
import { findCloud, withCloud } from '../save/cloud.ts';
import { openStore } from '../save/store.ts';
import { copied, refreshSaves, register, screen, session, store, trouble, Unwritten } from './app.tsx';
import { Battle } from './battle.tsx';
import { loadBook } from './book.ts';
import { EntrySheet } from './card.tsx';
import { Campaigns, openCampaigns } from './campaign/index.tsx';
import { Codex } from './codex.tsx';
import { fakeSession } from './fake.ts';
import { ready, watchSaves } from './games.ts';
import { Heroes } from './heroes.tsx';
import { watchFocus } from './focus.ts';
import { installHook } from './hook.ts';
import { Btn } from './kit.tsx';
import { Draft, Learn, Muster, PlayNow, Skirmish } from './muster.tsx';
import { Settings } from './options.tsx';
import { asking, TermSlip } from './rich.tsx';
import { home, route } from './route.ts';
import { applySettings, cleanSettings, settings } from './settings.ts';
import { startSound } from './sound.ts';
import { Title } from './title.tsx';

register('title', { title: 'Heraldry Skirmish', view: Title });
register('codex', { title: 'Codex', arms: 1, view: Codex });
register('play', { title: 'Play Now', arms: 5, view: PlayNow });
register('skirmish', { title: 'Skirmish', arms: 10, view: Skirmish });
register('learn', { title: 'Learn to Play', arms: 12, view: Learn });
register('muster', { title: 'Briefing', arms: 10, view: Muster });
register('draft', { title: 'The draft', arms: 13, view: Draft });
register('heroes', { title: 'Heroes', arms: 6, view: Heroes });
register('campaign', { title: 'Campaign', arms: 11, view: Campaigns });
register('settings', { title: 'Settings', arms: 2, view: Settings });
register('battle', { title: 'Battle', arms: 5, view: Battle });
/** '#demo', or '#demo/react' for one of the questions in fake.ts. Its screen asks the engine too, so it waits for the rules as every battle does. */
const demos = new Map<string, ReturnType<typeof fakeSession>>(), laid = signal(false);
register('demo', { title: 'Battle', arms: 5, view: ({ arg }) => { if (!laid.value) { void ready().then(() => { laid.value = true; }); return <main class="page"><h1 class="sr">Battle</h1></main>; } if (!demos.has(arg)) demos.set(arg, fakeSession(arg)); if (session.peek() !== demos.get(arg)) session.value = demos.get(arg)!; return <Battle key={arg} arg={arg} />; } });

const NAMES: Record<string, string> = { campaign: 'Campaign', heroes: 'Heroes' };
class Guard extends Component<{ children: ComponentChildren }, { why: string | null }> {
  override state = { why: null as string | null };
  static override getDerivedStateFromError(e: unknown): { why: string } { return { why: e instanceof Error ? e.message : String(e) }; }
  override componentDidCatch(e: unknown): void { console.error(e); }
  override render() {
    if (!this.state.why) return this.props.children;
    return <main class="page"><div class="scroll"><h1 class="oops">Something went wrong</h1><p>The game is kept up to your last decision. {this.state.why}</p><div class="row"><Btn kind="main" onClick={() => { this.setState({ why: null }); home(); }}>Title screen</Btn></div></div></main>;
  }
}
function App() {
  const r = route.value, s = screen(r.name), View = s?.view;
  return <Guard key={r.name}>{View ? <View arg={r.arg} /> : <Unwritten title={NAMES[r.name] ?? 'Not found'} />}<svg class="sr" width="0" height="0" aria-hidden="true"><filter id="soft-ink"><feGaussianBlur stdDeviation="0.3" /><feComponentTransfer><feFuncA type="linear" slope="1.5" intercept="-0.25" /></feComponentTransfer></filter></svg><EntrySheet /><TermSlip /></Guard>;
}

effect(() => { void route.value; asking.value = null; });
applySettings((s) => { void store.value?.setItem('settings', s); });
effect(() => { document.title = route.value.name === 'title' ? 'Heraldry Skirmish' : `${screen(route.value.name)?.title ?? NAMES[route.value.name] ?? ''} - Heraldry Skirmish`; });
const root = document.getElementById('app')!;
root.replaceChildren();
render(<App />, root);
watchFocus(root);
void loadBook();
void openStore({ trouble: (why) => { trouble.value = why; } }).then(async (own) => {
  // Opened as a private Claude artifact, the games are also copied to that page's store, and follow the player to other devices.
  const st = withCloud(own, findCloud(), { changed: () => void refreshSaves(), state: (on) => { copied.value = on; } });
  addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') void st.flush(); });
  // Safari may close a page without the first.
  addEventListener('pagehide', () => { void st.flush(); });
  // localStorage was empty, but the store remembers: this browser cleared one and kept the other.
  let had = false;
  try { had = localStorage.getItem('heraldry.settings.seen') !== null; localStorage.setItem('heraldry.settings.seen', '1'); } catch { /* neither */ }
  if (!had) { const old = await st.getItem('settings'); if (old) settings.value = cleanSettings(old); }
  store.value = st;
  await refreshSaves();
});

startSound();
watchSaves();
installHook();
openCampaigns();
