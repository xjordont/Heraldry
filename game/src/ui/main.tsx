// Starts the interface. The title screen comes first, the saved games and the rulebook follow, and nothing waits for either.
import { effect } from '@preact/signals';
import { Component, render, type ComponentChildren } from 'preact';
import { openStore } from '../save/store.ts';
import { refreshSaves, register, screen, session, store, trouble, Unwritten } from './app.tsx';
import { Battle, table } from './battle.tsx';
import { loadBook } from './book.ts';
import { EntrySheet } from './card.tsx';
import { Codex } from './codex.tsx';
import { fakeSession } from './fake.ts';
import { Btn } from './kit.tsx';
import { Settings } from './options.tsx';
import { asking, TermSlip } from './rich.tsx';
import { home, route } from './route.ts';
import { applySettings, cleanSettings, settings } from './settings.ts';
import { Title } from './title.tsx';

register('title', { title: 'Heraldry Skirmish', view: Title });
register('codex', { title: 'Codex', arms: 1, view: Codex });
register('settings', { title: 'Settings', arms: 2, view: Settings });
register('battle', { title: 'Battle', arms: 5, view: Battle });
/** '#demo', or '#demo/react' for one of the questions in fake.ts. */
const demos = new Map<string, ReturnType<typeof fakeSession>>();
register('demo', { title: 'Battle', arms: 5, view: ({ arg }) => { if (!demos.has(arg)) demos.set(arg, fakeSession(arg)); if (session.peek() !== demos.get(arg)) session.value = demos.get(arg)!; return <Battle key={arg} arg={arg} />; } });

const NAMES: Record<string, string> = { learn: 'Learn to Play', play: 'Play Now', skirmish: 'Skirmish', campaign: 'Campaign', heroes: 'Heroes' };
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
  return <Guard key={r.name}>{View ? <View arg={r.arg} /> : <Unwritten title={NAMES[r.name] ?? 'Not found'} />}<EntrySheet /><TermSlip /></Guard>;
}

effect(() => { void route.value; asking.value = null; });
applySettings((s) => { void store.value?.setItem('settings', s); });
effect(() => { document.title = route.value.name === 'title' ? 'Heraldry Skirmish' : `${screen(route.value.name)?.title ?? NAMES[route.value.name] ?? ''} - Heraldry Skirmish`; });
const root = document.getElementById('app')!;
root.replaceChildren();
render(<App />, root);
void loadBook();
void openStore({ trouble: (why) => { trouble.value = why; } }).then(async (st) => {
  // localStorage was empty, but the store remembers: this browser cleared one and kept the other.
  let had = false;
  try { had = localStorage.getItem('heraldry.settings.seen') !== null; localStorage.setItem('heraldry.settings.seen', '1'); } catch { /* neither */ }
  if (!had) { const old = await st.getItem('settings'); if (old) settings.value = cleanSettings(old); }
  store.value = st;
  await refreshSaves();
});

/** For automated play. Not part of the game. */
(window as unknown as { __hs: unknown }).__hs = {
  state: () => session.peek()?.view.peek() ?? null,
  asks: () => session.peek()?.ask.peek() ?? null,
  decide: (json: string) => { const d = JSON.parse(json), t = table.peek(); return t ? t.decide(d) : session.peek()?.submit(d) ?? 'No battle is open.'; },
  text: () => `${table.peek()?.text() ?? ''}\n${document.getElementById('app')!.innerText}`,
};
