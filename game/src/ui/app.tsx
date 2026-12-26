// The frame around every screen, and the list of screens. Other parts of the game register theirs here.
import { signal } from '@preact/signals';
import type { ComponentChildren, ComponentType } from 'preact';
import type { Store } from '../save/store.ts';
import type { Meta } from '../save/codec.ts';
import { Arms, Btn } from './kit.tsx';
import { back, go, home } from './route.ts';
import type { Session } from './session.ts';

export interface Screen {
  /** For the running head, the page's title, and screen readers. */
  title: string;
  /** Number of the arms in the running head: src/ui/pages.ts, TABS. */
  arms?: number;
  view: ComponentType<{ arg: string }>;
}
const screens = new Map<string, Screen>();
/** Adds or replaces a screen: register('campaign', { title: 'Campaign', view: CampaignScreen }), then go('campaign'). */
export const register = (name: string, s: Screen): void => { screens.set(name, s); };
export const screen = (name: string): Screen | undefined => screens.get(name);

/** The game on the table. openBattle() puts one there and shows it. */
export const session = signal<Session | null>(null);
export function openBattle(s: Session): void { session.value = s; go('battle', s.id); }
/** Where the battle on the table leads when it is over, if it belongs to something larger: the Aftermath of a campaign. */
export const onward = signal<{ id: string; label: string; go: () => void } | null>(null);
/** Set by whoever can resume a save: opens the screen or the battle that it belongs to. */
export const resume = signal<((m: Meta) => void | Promise<void>) | null>(null);

export const store = signal<Store | null>(null);
/** The saved games are also copied to the page's own store (save/cloud.ts). */
export const copied = signal(false);
export const saves = signal<Meta[]>([]);
/** Something is wrong with keeping games, in one sentence. */
export const trouble = signal<string | null>(null);
export async function refreshSaves(): Promise<void> { const s = store.peek(); if (s) saves.value = await s.list(); }

/** A page of the book: running head with the chapter's arms, then the text. */
export function Page({ title, short, arms = 1, children, wide, right, plain, onBack }: { title: string; /** For a phone, where the title does not fit. */ short?: string; arms?: number; children: ComponentChildren; wide?: boolean; right?: ComponentChildren; /** The content scrolls by itself. */ plain?: boolean; onBack?: () => void }) {
  return (
    <div class="page">
      <header class="run-head">
        <Btn kind="plain" onClick={onBack ?? back} aria-label="Back to the page before">Back</Btn>
        <h1>{short ? <><span class="only-wide">{title}</span><span class="only-narrow">{short}</span></> : title}</h1>
        {right}
        <button type="button" class="home" onClick={home} aria-label="Title screen"><Arms n={arms} /></button>
      </header>
      {plain ? children : <main class={`scroll${wide ? ' wide' : ''}`} tabIndex={-1}>{children}</main>}
    </div>
  );
}
/** For a route that nothing has registered. It says so plainly. */
export function Unwritten({ title }: { title: string }) {
  return <Page title={title}><p class="lede">This part of the game is not in this build.</p><div class="row"><Btn kind="main" onClick={() => go('codex')}>Read the Codex</Btn><Btn onClick={home}>Title screen</Btn></div></Page>;
}
