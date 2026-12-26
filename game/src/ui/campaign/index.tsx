// The campaign's addresses: #/campaign is the list, #/campaign/new the form, and #/campaign/<id> the hub, with its pages behind it.
import { useEffect } from 'preact/hooks';
import { ended, type Ending } from '../../game/quick.ts';
import { Page, saves, store, trouble } from '../app.tsx';
import { Btn } from '../kit.tsx';
import { openers } from '../games.ts';
import { go } from '../route.ts';
import { After } from './after.tsx';
import { End, Fallen, Hero, Hub, Ledger, Roster } from './hub.tsx';
import { List, New } from './list.tsx';
import { Make } from './make.tsx';
import { begin, fight, kept, load, openCampaign, takeBack } from './open.ts';
import { camp, to } from './parts.tsx';
import { Brief, Road } from './road.tsx';
import { Outfit } from './gear.tsx';
import { Town } from './town.tsx';

function Waiting({ text }: { text: string }) { return <div class="muster"><Page title="Campaign" arms={11}><p class="lede" role="status">{text}</p></Page><footer class="page-foot"><Btn onClick={() => to()}>The Stronghold</Btn></footer></div>; }
/** The page for whatever comes next. */
function Now({ path }: { path: string[] }) {
  const s = camp.value!, c = s.c.value, a = s.ask.value;
  switch (s.place.value) {
    case 'over': return <End c={c} />;
    case 'home': return <After c={c} />;
    case 'brief': return <Brief c={c} />;
    case 'battle': case 'fought': return <div class="muster"><Page title={`Adventure ${c.n}`} arms={11}><p class="lede">{s.place.value === 'battle' ? 'The battle waits where you left it.' : 'The battle is over. Its result has not been taken home yet.'}</p></Page><footer class="page-foot">{s.place.value === 'fought' && <Btn onClick={() => { fight(); takeBack(); }}>To the Aftermath</Btn>}<Btn kind="main" onClick={() => fight()}>Back to the battle</Btn></footer></div>;
    case 'make': return <Make key={a!.title} a={a!} c={c} />;
    case 'outfit': return <Outfit a={a!} c={c} />;
    case 'road': return <Road a={a!} c={c} />;
    case 'town': return a!.k === 'draft' ? <Make a={a!} c={c} /> : <Town a={a!} c={c} path={path} />;
    default: return <Waiting text={s.busy.value ?? 'One moment.'} />;
  }
}
export function Campaigns({ arg }: { arg: string }) {
  const [id, page = '', ...path] = arg.split('/'), what = path.join('/'), here = !!id && id !== 'new', s = camp.value, meta = saves.value.find((m) => m.id === id);
  useEffect(() => { if (here && s?.id !== id && meta) void load(meta); }, [id, meta, s]);
  // Every step of the campaign begins at the top of its page.
  const step = s && s.id === id ? `${page}${what}|${s.place.value}|${s.c.value.n}|${s.ask.value?.at}${s.place.value === 'home' ? s.ask.value?.n ?? '' : ''}` : arg;
  useEffect(() => {
    const box = document.querySelector('.scroll');
    box?.scrollTo(0, 0);
    // A question of the Aftermath is never out of sight: on a small screen the page begins at it.
    const q = s?.place.value === 'home' ? box?.querySelector('.question') : null, one = q?.querySelector('.choice, .hero-row');
    if (box && q && one && one.getBoundingClientRect().bottom > box.getBoundingClientRect().bottom) box.scrollTo(0, q.getBoundingClientRect().top - box.getBoundingClientRect().top - 8);
  }, [step]);
  if (!id) return <List />;
  if (id === 'new') return <New />;
  if (s?.id !== id) return <Page title="Campaign" arms={11}>{trouble.value ? <p class="panel" role="alert">{trouble.value}</p> : store.value && saves.value.length && !meta ? <p class="lede">This campaign is not kept here any more.</p> : <p class="lede" role="status">Unrolling the map.</p>}<div class="row"><Btn onClick={() => go('campaign')}>Your campaigns</Btn></div></Page>;
  const c = s.c.value;
  switch (page) {
    case 'go': return <Now path={path} />;
    case 'hero': return <Hero c={c} id={what} />;
    case 'roster': return <Roster c={c} />;
    case 'ledger': return <Ledger c={c} />;
    case 'fallen': return <Fallen c={c} />;
    default: return <Hub c={c} />;
  }
}
/** Once, at the start of the page, after the hook. */
export function openCampaigns(): void {
  openers.campaign = openCampaign;
  // For automatic players: the campaign beside the battle of src/ui/hook.ts.
  Object.assign((window as unknown as { __hs: object }).__hs, {
    camp: {
      start: async (json: string, deal = true) => { await begin(JSON.parse(json), deal); to(); return camp.peek()!.id; },
      place: () => camp.peek()?.place.peek() ?? null, state: () => camp.peek()?.c.peek() ?? null, ask: () => camp.peek()?.ask.peek() ?? null, kept,
      say: (json: string) => camp.peek()!.say(JSON.parse(json)), choose: () => camp.peek()!.choose(), settled: () => camp.peek()?.settled(), go: () => to('go'),
      id: () => camp.peek()?.id ?? null, read: () => { const c = camp.peek()!; if (c.told) c.read(); return c.told; },
      /** Plays the battle that is due without showing it, and takes it back. */
      quick: (json = '{}') => { const c = camp.peek()!, b = c.fight(true); b.force({ state: ended(b.state, JSON.parse(json) as Ending), events: [], next: null }, { give: 0 }); return c.finish(); },
      /** Ends the battle on the table at once: '{"wounds":{"0":1}}'. */
      end: (json = '{}') => { const b = camp.peek()?.live; if (!b) return 'No battle is open.'; b.force({ state: ended(b.state, JSON.parse(json) as Ending), events: [], next: null }, { give: 0 }); return null; },
    },
  });
}
