import { render } from 'preact';
import { signal } from '@preact/signals';

const ready = signal(false);
function App() {
  return (
    <main class="boot">
      <h1>Heraldry Skirmish</h1>
      <p>The Dying Lands</p>
      <button onClick={() => (ready.value = true)}>{ready.value ? 'Ready' : 'Begin'}</button>
    </main>
  );
}
render(<App />, document.getElementById('app')!);
