// The Aftermath in its printed steps: every Coin, every Injury, every death, and the way home.
import type { Campaign } from '../../campaign/index.ts';
import { trainingCost } from '../../setup/advance.ts';
import { home } from '../../game/tale.ts';
import { Page } from '../app.tsx';
import { db, entry, nameOf } from '../book.ts';
import { Brush, Btn, Coins, Label, Picture, Tag } from '../kit.tsx';
import { pictureOf } from '../muster.tsx';
import { Rich } from '../rich.tsx';
import { GRADE } from './hub.tsx';
import { camp, does, Happened, HeroLine, Line, many, Memorial, nextCost, Rolled, Sum, to, Word } from './parts.tsx';
import { Question, Settle, useChoice } from './question.tsx';

export function After({ c }: { c: Campaign }) {
  const s = camp.value!, a = s.ask.value, x = useChoice(a), h = home(s.tale.value), r = c.adv?.result, p = c.parties[0], went = (c.adv?.n === c.n ? p.heroes.filter((m) => p.active.includes(m.hero.id)) : []), dead = p.dead.filter((y) => y.adv === c.n), way = h.journey ? entry(h.journey) : undefined, name = c.adv?.scenario ?? '';
  const grade = r ? GRADE[r.grade] ?? (r.winner === 0 ? 'Victory' : r.winner === 1 ? 'Defeat' : 'A draw') : 'The battle is over', next = nextCost(c);
  const forward = (): void => { s.read(); to(s.place.peek() === 'over' ? 'go' : s.place.peek() === 'town' ? 'go' : ''); };
  return (
    <div class="muster">
      <Page title="The Aftermath" short="Aftermath" arms={11}>
        <Picture id={pictureOf({ id: name, climate: c.adv?.climate ?? '' })} cls="entry-art scenario" alt="" eager />
        <header class="muster-head"><Tag>{nameOf(name)}</Tag><h2>{grade}</h2><Brush /></header>
        {r && <p class="lede"><Rich text={/[.!?]$/.test(r.why) ? r.why : `${r.why}.`} /></p>}

        {dead.length > 0 && <section aria-label="The dead">{dead.map((y) => <Memorial key={y.m.hero.id} x={y} onClick={() => to(`hero/${y.m.hero.id}`)} />)}</section>}

        <Label>Step 1: Secure Coins and Loot</Label>
        <ul class="entry-lines">{h.coins.map((e) => <Line key={e.i} e={e} />)}{h.coins.length ? <Sum name="Brought home" n={h.sum} /> : <li class="entry-line"><div><span>No Coins came out of this battle.</span></div></li>}{h.loot.map((e) => <Line key={e.i} e={e} />)}</ul>

        <Label>Step 2: Resolve the Fallen</Label>
        {h.fallen.length + h.dead.length + h.lost.length ? <ul class="entry-lines">{[...h.dead, ...h.fallen, ...h.lost].map((e) => <Line key={e.i} e={e} />)}</ul> : <p class="quiet">Nobody fell. No Wounds, and no injuries.</p>}
        {h.later.length > 0 && <ul class="entry-lines">{h.later.map((e) => <Line key={e.i} e={e} />)}</ul>}

        <Label>Step 3: Journey Home</Label>
        {way ? <Rolled d={20} r={h.dice.at(-1)} title={way.e.name} ent={way.e.id}><p><Rich text={does(way.e.id, 420)} /></p></Rolled> : <p class="quiet">{a ? 'The road home is still ahead.' : went.length ? 'Nothing happened on the way.' : 'Nobody was left to walk home.'}</p>}
        {h.dice.length > 1 && <p class="quiet">Rolled: {h.dice.join(', ')}.</p>}
        {h.way.length > 0 && <ul class="entry-lines">{h.way.map((e, i) => <Happened key={i} e={e} c={c} />)}</ul>}

        {a && c.phase === 'aftermath' && <Question a={a} x={x} c={c} />}

        {!a || c.phase !== 'aftermath' ? <>
          <Label>Where they stand</Label>
          <ul class="roster">{went.map((m) => <HeroLine key={m.hero.id} m={m} leader={p.leader === m.hero.id} note={m.hero.lvl < 10 ? <>Level {m.hero.lvl + 1} costs <Coins n={trainingCost(db.value!, m.hero.lvl, m.hero.lvl + 1)} /> in Town.{m.hero.wounds === 2 ? ' The next Wound kills.' : ''}</> : 'Level 10 is the highest.'} onClick={() => to(`hero/${m.hero.id}`)} />)}</ul>
          <ul class="entry-lines"><Sum name="In the Treasury" n={p.coins} /></ul>
          <p class="quiet">{p.coins >= next ? <>That pays for the next Component, which costs <Coins n={next} />.</> : <>The next Component costs <Coins n={next} />.</>} Levels are gained at the Training Grounds.</p>
          {c.mode === 'solo' && dead.length > 0 && <p class="said">{many(p.graves.length + p.dead.length, 'Hero', 'Heroes')} of {p.name} {p.graves.length + p.dead.length === 1 ? 'is' : 'are'} dead. Whoever is not brought back in this Town Phase stays dead, and the fourth such death ends the campaign.</p>}
        </> : null}
        {!a && <Word />}
      </Page>
      <footer class="page-foot">{a && c.phase === 'aftermath' ? <Settle a={a} x={x} /> : s.told ? <Btn kind="main" onClick={forward}>{c.over ? 'How it ended' : 'To Town'}</Btn> : <p class="quiet" role="status">{s.busy.value ?? 'One moment.'}</p>}</footer>
    </div>
  );
}
