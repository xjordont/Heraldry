// The first page: the book's cover, then its contents. The order is settled in docs/BRIEF.md, section 19.
import { Arms, cx, Picture } from './kit.tsx';
import { resume, saves, trouble } from './app.tsx';
import { go } from './route.ts';
import { settings } from './settings.ts';

interface Row { id: string; name: string; note: string; arms: number; run?: () => void }
export function Title() {
  const last = saves.value.find((m) => m.kind !== 'roster' && !m.done), learn: Row = { id: 'learn', name: 'Learn to Play', note: 'The Broken Courier', arms: 12 };
  const rows: Row[] = [
    ...(last && resume.value ? [{ id: 'continue', name: 'Continue', note: `${last.name}. ${last.note}`, arms: 3, run: () => void resume.value!(last) }] : []),
    ...(settings.value.taught ? [] : [learn]),
    { id: 'play', name: 'Play Now', note: 'Wilds or rivals', arms: 5 }, { id: 'skirmish', name: 'Skirmish', note: 'Choose a scenario', arms: 10 }, { id: 'campaign', name: 'Campaign', note: 'A race to Triumph', arms: 11 },
    { id: 'heroes', name: 'Heroes', note: 'Build a party', arms: 6 }, ...(settings.value.taught ? [learn] : []), { id: 'codex', name: 'Codex', note: 'The whole rulebook', arms: 1 }, { id: 'settings', name: 'Settings', note: 'Text, pace, and saved games', arms: 2 },
  ];
  return (
    <main class="title">
      <div class="title-art"><Picture id="COVER-SCENE" alt="" eager /></div>
      <div class="title-page">
        <header><h1 class="wordmark"><span class="sr">Heraldry Skirmish</span><Picture id="COVER-WORDMARK" alt="" eager /><b aria-hidden="true">Heraldry</b></h1><p aria-hidden="true">Skirmish</p></header>
        <nav aria-label="Contents">
          <ol>{rows.map((r, i) => (
            <li key={r.id}><button type="button" class={cx('toc', i === 0 && 'first')} onClick={r.run ?? (() => go(r.id))}><Arms n={r.arms} /><b>{r.name}</b><i aria-hidden="true" /><span>{r.note}</span></button></li>
          ))}</ol>
        </nav>
        {trouble.value && <p class="trouble-line" role="alert">{trouble.value}</p>}
      </div>
    </main>
  );
}
