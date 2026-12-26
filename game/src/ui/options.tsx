// Settings, and the shelf of saved games.
import { signal } from '@preact/signals';
import type { ComponentChildren } from 'preact';
import { useEffect, useRef } from 'preact/hooks';
import { pageDownload } from '../save/cloud.ts';
import { fileName, type Meta } from '../save/codec.ts';
import { copied, Page, refreshSaves, resume, saves, store, trouble } from './app.tsx';
import { Btn, Check, Choices, SectionHead, Sheet } from './kit.tsx';
import { list } from './log.ts';
import { OrdersEditor } from './orders-ui.tsx';
import { ORDERS } from './orders.ts';
import { set, settings, type Settings as S } from './settings.ts';

const Field = ({ title, note, children }: { title: string; note?: string; children: ComponentChildren }) => <section class="field"><h3>{title}</h3>{note && <p class="quiet">{note}</p>}{children}</section>;
export function Settings() {
  const s = settings.value, on = <K extends keyof S>(k: K) => (v: S[K]): void => set({ [k]: v } as Partial<S>);
  return (
    <Page title="Settings" arms={2}>
      <SectionHead title="Reading" level={2} />
      <Field title="Text size"><Choices label="Text size" value={s.text} options={[[100, '100%'], [112, '112%'], [125, '125%'], [150, '150%']]} onChange={on('text')} /></Field>
      <Field title="High contrast" note="Heavier greys, a white page, and bolder patterns."><Choices label="High contrast" value={s.contrast} options={[['auto', 'As my device'], ['on', 'On'], ['off', 'Off']]} onChange={on('contrast')} /></Field>
      <Field title="Reduced motion" note="Pieces move at once, and nothing slides or shakes."><Choices label="Reduced motion" value={s.still} options={[['auto', 'As my device'], ['on', 'On'], ['off', 'Off']]} onChange={on('still')} /></Field>
      <SectionHead title="Play" level={2} />
      <Field title="Pace" note="How fast dice, moves, and Monster activations are shown."><Choices label="Pace" value={s.speed} options={[['normal', 'Normal'], ['fast', 'Fast'], ['instant', 'At once']]} onChange={on('speed')} /></Field>
      <Field title="Confirming" note="A second tap on the same square or target can confirm it, or only the button can."><Choices label="Confirming" value={s.confirm} options={[['once', 'Second tap'], ['button', 'Button only']]} onChange={on('confirm')} /></Field>
      <Field title="Buttons on a phone"><Choices label="Buttons on a phone" value={s.hand} options={[['right', 'Right hand'], ['left', 'Left hand']]} onChange={on('hand')} /></Field>
      <Check on={s.list} onChange={on('list')}>Show legal squares as a list beside the map</Check>
      <Check on={s.voice} onChange={on('voice')}>Show the book's own words at great moments</Check>
      <Check on={s.mercy} onChange={on('mercy')}>Merciful rivals: they never strike a Hero who is Knocked Out</Check>
      <SectionHead title="Standing orders" level={2} />
      <p class="quiet">What your Heroes do about Reactions and Luck without asking. You can change them for one Hero during play.</p>
      <OrdersEditor value={s.orders ?? ORDERS} onChange={on('orders')} />
      <SectionHead title="Sound" level={2} />
      <Check on={!s.mute} onChange={(x) => set({ mute: !x })}>Sound</Check>
      <Field title="Volume"><input type="range" min="0" max="1" step="0.05" value={s.volume} disabled={s.mute} aria-label="Volume" onInput={(e) => set({ volume: Number(e.currentTarget.value) })} /></Field>
      <Saves />
    </Page>
  );
}

const asking = signal<{ k: 'remove' | 'rename' | 'export' | 'import'; m?: Meta; text?: string } | null>(null);
const said = signal<string | null>(null);
/** Offers a game as a file: the share sheet, then a download, then a code to copy. */
export async function exportSave(ids: string[], m: Meta): Promise<void> {
  const st = store.peek();
  if (!st) return;
  try {
    const text = await st.exportText(ids), file = new File([text], fileName(m), { type: 'text/plain' });
    if (navigator.canShare?.({ files: [file] }) && matchMedia('(pointer: coarse)').matches) { try { await navigator.share({ files: [file], title: m.name }); return; } catch (e) { if ((e as Error).name === 'AbortError') return; } }
    asking.value = { k: 'export', m, text };
  } catch (e) { said.value = (e as Error).message; }
}
export function download(name: string, text: string): void {
  const a = document.createElement('a'), url = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
  a.href = url; a.download = name;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
async function take(text: string): Promise<void> {
  try { const l = await store.peek()!.importText(text); await refreshSaves(); asking.value = null; said.value = `Added ${list(l.map((m) => m.name))}.`; } catch (e) { said.value = (e as Error).message; }
}
const when = (at: number): string => new Date(at).toLocaleDateString('en-CA', { year: 'numeric', month: 'short', day: 'numeric' }) + ', ' + new Date(at).toLocaleTimeString('en-CA', { hour: 'numeric', minute: '2-digit' });

/** Asks before a game is deleted, or for a file to add. The page that calls this shows <SaveSheets />. */
export const askSave = (k: 'remove' | 'import', m?: Meta): void => { said.value = null; asking.value = { k, ...(m ? { m } : {}) }; };
/** What was done with the saved games, in a sentence. */
export const Said = () => (said.value ? <p class="panel" role="status">{said.value}</p> : null);
export function Saves() {
  const st = store.value;
  useEffect(() => { void refreshSaves(); return () => { said.value = null; }; }, [st]);
  return (
    <section class="saves">
      <SectionHead title="Saved games" level={2} />
      <p class="quiet">{!st ? 'Looking for saved games.' : st.where === 'memory' ? 'This browser does not let the game keep anything. Export a game before you close the page.' : copied.value ? 'Games are kept in this browser, and a private copy follows you to your other devices when you open this page there.' : 'Games are kept in this browser, on this device. A browser may clear them after a while, so export the ones you care about.'}</p>
      {trouble.value && <p class="panel" role="alert">{trouble.value}</p>}
      {said.value && <p class="panel" role="status">{said.value}</p>}
      <ul class="save-list">
        {saves.value.map((m) => (
          <li key={m.id}>
            <div><h3>{m.name}</h3><p class="quiet">{m.note}<br />{when(m.at)}</p></div>
            <div class="row">{resume.value && m.kind !== 'roster' && !m.done && <Btn kind="main" small onClick={() => void resume.value!(m)}>Continue</Btn>}<Btn small onClick={() => void exportSave([m.id], m)}>Export</Btn><Btn small kind="plain" onClick={() => { asking.value = { k: 'rename', m }; }}>Rename</Btn><Btn small kind="plain" onClick={() => { asking.value = { k: 'remove', m }; }}>Delete</Btn></div>
          </li>
        ))}
        {st && !saves.value.length && <li class="none">No games are saved here yet.</li>}
      </ul>
      <div class="row"><Btn onClick={() => { said.value = null; asking.value = { k: 'import' }; }}>Import a game</Btn>{saves.value.length > 1 && <Btn onClick={() => void exportSave(saves.value.map((m) => m.id), { ...saves.value[0], name: 'All games' })}>Export all</Btn>}</div>
      <SaveSheets />
    </section>
  );
}
export function SaveSheets({ gone }: { gone?: (m: Meta) => void }) {
  const a = asking.value, file = useRef<HTMLInputElement>(null), name = useRef<HTMLInputElement>(null), code = useRef<HTMLTextAreaElement>(null), st = store.value, close = (): void => { asking.value = null; };
  return (
    <>
      {a?.k === 'remove' && <Sheet title="Delete this game?" onClose={close} foot={<><Btn onClick={close}>Keep it</Btn><Btn kind="main" onClick={() => { gone?.(a.m!); void st!.remove(a.m!.id).then(refreshSaves); close(); }}>Delete</Btn></>}><p><strong>{a.m!.name}</strong>, {a.m!.note}. This cannot be undone.</p></Sheet>}
      {a?.k === 'rename' && <Sheet title="Rename this game" onClose={close} foot={<><Btn onClick={close}>Cancel</Btn><Btn kind="main" onClick={() => { const n = name.current!.value.trim(); if (n) void st!.rename(a.m!.id, n).then(refreshSaves); close(); }}>Rename</Btn></>}><label class="input"><span>Name</span><input ref={name} data-focus defaultValue={a.m!.name} maxLength={60} /></label></Sheet>}
      {a?.k === 'export' && (
        <Sheet title={`Export ${a.m!.name}`} onClose={close} foot={<><Btn onClick={() => { const c = code.current!; c.select(); void navigator.clipboard?.writeText(a.text!).then(() => { said.value = 'Copied.'; close(); }, () => {}); }}>Copy the code</Btn><Btn kind="main" onClick={() => { const name = fileName(a.m!), text = a.text!; void pageDownload(name, text).then((ok) => { if (!ok) download(name, text); said.value = 'Look in your downloads for the file.'; close(); }, () => { said.value = 'The file was not saved. Copy the code to keep this game.'; }); }}>Download a file</Btn></>}>
          <p>Keep the file, or copy this code and paste it into the game on another device.</p>
          <textarea ref={code} class="code" readOnly rows={6} value={a.text} onFocus={(e) => e.currentTarget.select()} aria-label="Code for this game" />
        </Sheet>
      )}
      {a?.k === 'import' && (
        <Sheet title="Import a game" onClose={close} foot={<><Btn onClick={() => file.current!.click()}>Choose a file</Btn><Btn kind="main" onClick={() => void take(code.current!.value)}>Use this code</Btn></>}>
          <p>Choose a file that this game exported, or paste its code here.</p>
          <textarea ref={code} class="code" rows={6} aria-label="Code to import" spellcheck={false} />
          <input ref={file} type="file" accept=".txt,text/plain" class="sr" tabIndex={-1} aria-hidden="true" onChange={(e) => { const f = e.currentTarget.files?.[0]; if (f) void f.text().then(take); }} />
          {said.value && <p class="panel" role="alert">{said.value}</p>}
        </Sheet>
      )}
    </>
  );
}
