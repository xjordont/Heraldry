// The session of a campaign: started, kept, answered for the rivals, handed to the battle and back, and opened again anywhere.
import { beforeAll, describe, expect, it } from 'vitest';
import { audit } from '../../src/campaign/bench.ts';
import type { Db } from '../../src/data/load.ts';
import { engine } from '../../src/engine/index.ts';
import { CampaignSession, openKept, startCampaign, type CampOptions, type Kept, type Start } from '../../src/game/campaign.ts';
import { aim, facts } from '../../src/game/brief.ts';
import { ended, type Ending } from '../../src/game/quick.ts';
import { fallen, home, ledger, road } from '../../src/game/tale.ts';
import { fromFile, seal, toFile, unseal, type Meta } from '../../src/save/codec.ts';
import { ready } from '../kit.ts';

let db: Db;
beforeAll(async () => { db = await ready(); });
const box = (): CampOptions & { kept: [Meta, Kept][] } => { const kept: [Meta, Kept][] = []; return { db, id: 'camp-t', name: 'Quiet Bell', keep: (m, k) => { kept.push([m, structuredClone(k)]); }, breath: async () => {}, kept }; };
const start = (w: Partial<Start> = {}, o = box()): CampaignSession => startCampaign({ mode: 'solo', seed: 11, name: 'Quiet Bell', ...w }, o);
/** Sound answers until the player stands here. */
function until(s: CampaignSession, at: string): void { for (let i = 0; i < 300 && s.place.value !== at; i++) { if (s.place.value === 'home' && s.told) s.read(); else if (s.choose() === null) throw new Error(`${s.place.value} never becomes ${at}`); } expect(s.place.value).toBe(at); }
function end(s: CampaignSession, o: Ending = {}): void { const b = s.fight(true); b.force({ state: ended(b.state, o), events: [], next: null }, { give: 0 }); expect(s.place.value).toBe('fought'); expect(s.finish()).toBeNull(); }

describe('a solo campaign', () => {
  it('signs on a full random party, and keeps every decision', () => {
    const o = box(), s = start({ size: 3 }, o);
    expect(s.place.value).toBe('make');
    expect(s.ask.value?.title).toBe('Create Hero 1 of 3.');
    const n = o.kept.length;
    s.deal();
    expect(s.c.value.parties[0].heroes).toHaveLength(3);
    expect(s.c.value.phase).toBe('expedition');
    expect(o.kept.length).toBeGreaterThan(n + 2);
    expect(o.kept.at(-1)![0]).toMatchObject({ id: 'camp-t', kind: 'campaign', name: 'Quiet Bell' });
    expect(audit(s.c.value)).toEqual([]);
  });
  it('shows a Hero before anybody signs, and refuses what the rules refuse', () => {
    const s = start(), m = s.peek({ draft: { quick: { cls: 'cls.wizard' } } });
    expect(m).toMatchObject({ hero: { cls: 'cls.wizard', lvl: 1 } });
    expect(s.c.value.parties[0].heroes).toHaveLength(0);
    expect(s.say({ draft: { done: true } })).toMatch(/Choose an ancestry/);
    expect(s.say('h1')).toBe('Create the Hero first.');
    expect(s.say({ draft: { quick: { cls: 'cls.wizard' } } })).toBeNull();
    expect(s.c.value.parties[0].heroes[0].hero).toEqual((m as { hero: unknown }).hero);
  });
  it('fills in whatever is open about a Hero, after a roll of the dice too, and leaves the signing to the player', () => {
    for (let seed = 1; seed <= 25; seed++) {
      const s = start({ seed, size: 1 });
      if (seed % 3) expect(s.say({ draft: { roll: seed % 3 === 1 ? 'anc' : 'bg' } })).toBeNull();
      if (seed % 2) expect(s.say({ draft: { roll: 'cls', die: 12 } })).toBeNull();
      expect(s.fill(), `seed ${seed}`).toBe(true);
      expect(s.c.value.parties[0].heroes).toHaveLength(0);
      expect(s.say({ draft: { done: true } }), `seed ${seed}`).toBeNull();
      expect(audit(s.c.value)).toEqual([]);
    }
  });
  it('goes from the road into the battle, and takes its result back with every Coin and Wound', () => {
    const s = start({ size: 3 });
    s.deal(); until(s, 'brief');
    const r = road(s.tale.value), c = s.c.value;
    expect(r.event?.ent).toMatch(/^exp\.\d+$/);
    expect(r.event?.ent).toBe(`exp.${r.event?.r}`);
    expect(r.scenario?.at(-1)).toBe(Number(c.adv!.scenario.split('-').at(-1)));
    const coins = c.parties[0].coins, b = s.fight(true);
    expect(b.id).toBe('camp-t');
    expect(b.plan.camp).toBeDefined();
    expect(b.state.units.filter((u) => u.kind === 'hero').map((u) => u.key)).toEqual(c.parties[0].active.map((x) => `hero:${x}`));
    end(s, { coins: [['The primary objective', 18], ['Monsters defeated', 5]], wounds: { 1: 1 }, injuries: { 1: 7 } });
    const h = home(s.tale.value);
    expect(h.sum).toBe(23);
    expect(h.coins.map((e) => [e.why, e.n])).toEqual([['The primary objective', 18], ['Monsters defeated', 5]]);
    expect(h.fallen.map((e) => [e.k, e.n])).toEqual([['wound', 1], ['injury', 7]]);
    expect(h.dice).toHaveLength(1);
    until(s, 'town');
    const done = home(s.tale.value);
    expect(done.journey).toBe(`jny.${c.adv!.climate}.${done.dice[0]}`);
    expect(s.c.value.parties[0].coins).toBe(coins + done.all);
    expect(ledger(s.c.value).at(-1)!.lines.at(-1)!.held).toBe(s.c.value.parties[0].coins);
  });
  it('is opened again in the middle of a battle, with the same dice to come, and after it', async () => {
    const o = box(), s = start({ size: 3 }, o);
    s.deal(); until(s, 'brief');
    const b = s.fight(true);
    for (let i = 0; i < 6 && b.ask.value; i++) expect(b.submit(engine.fallback(b.view.value, b.ask.value))).toBeNull();
    // As a file: sealed, packed, read, and opened.
    const [meta, data] = o.kept.at(-1)!, [rec] = await fromFile(await toFile([seal(meta, data, 1)])), got = unseal<Kept>(rec);
    if ('bad' in got) throw new Error(got.bad);
    const again = openKept(got.data, box());
    expect(again.place.value).toBe('battle');
    const x = again.fight();
    expect(x.state.turnNo).toBe(b.state.turnNo);
    expect(x.state.rng).toEqual(b.state.rng);
    expect(x.canUndo.value).toBe(b.canUndo.value);
    end(s, {}); end(again, {});
    expect(again.c.value).toEqual(s.c.value);
    const o2 = box(), third = openKept(again.saved(), o2);
    expect(third.place.value).toBe('home');
    until(third, 'town');
    expect(openKept(third.saved(), box()).place.value).toBe('town');
  });
  it('is opened between the end of a battle and its Aftermath', () => {
    const o = box(), s = start({ size: 2 }, o);
    s.deal(); until(s, 'brief');
    const b = s.fight(true);
    b.force({ state: ended(b.state), events: [], next: null }, { give: 0 });
    const x = openKept(o.kept.at(-1)![1], box());
    expect(x.place.value).toBe('fought');
    expect(x.finish()).toBeNull();
    expect(x.place.value).toBe('home');
  });
  it('remembers who died, and where they fell, and ends with the fourth death', () => {
    const s = start({ size: 4 });
    s.deal(); until(s, 'brief');
    const name = s.c.value.parties[0].heroes[0].hero.name, at = s.c.value.adv!.scenario;
    end(s, { grade: 'catastrophe', winner: -1, coins: [], dead: [0, 1, 2, 3] });
    expect(home(s.tale.value).dead).toHaveLength(4);
    expect(fallen(s.c.value)[0]).toMatchObject({ gone: false, scenario: at, round: 4, m: { hero: { name } } });
    until(s, 'town');
    expect(s.say('end')).toBeNull();
    expect(s.place.value).toBe('over');
    expect(s.c.value.over).toMatchObject({ winners: [] });
    expect(fallen(s.c.value).every((x) => x.gone)).toBe(true);
    expect(s.meta()).toMatchObject({ done: true, note: 'Solo campaign: defeat after 1 adventure' });
  });
  it('comes to the Triumph Finale, which has a briefing and a battle like any other, and to the end', () => {
    const s = start({ seed: 5, size: 4 });
    s.deal();
    let finale = '';
    for (let i = 0; i < 900 && s.place.value !== 'over'; i++) {
      if (s.place.value === 'home' && s.told) { s.read(); continue; }
      if (s.place.value !== 'brief') { if (s.choose() === null) throw new Error(`Stuck at ${s.place.value}`); continue; }
      if (s.c.value.adv!.finale) {
        finale = s.c.value.adv!.scenario;
        expect(facts(db, finale, 'pve').map((f) => f.k)).toEqual(expect.arrayContaining(['win', 'lose']));
        expect(facts(db, finale, 'pve').find((f) => f.k === 'lose')!.text).not.toMatch(/interaction fails|Triumph Success and Failure/);
        expect(aim(db, finale, 'pve').length).toBeGreaterThan(20);
        expect(s.fight(true).brief.value.name).toBeTruthy();
      }
      end(s, { coins: [['The primary objective', 320]] });
    }
    expect(finale).toMatch(/^tobj\./);
    expect(s.c.value.over?.winners).toEqual([0]);
    expect(s.meta().note).toMatch(/^Solo campaign: Triumph after \d+ adventures$/);
  }, 120_000);
  it('refuses a file of a newer version, and something that is no campaign, in plain words', () => {
    const k = start().saved();
    expect(() => openKept({ ...k, v: 99 }, box())).toThrow(/newer version/);
    expect(() => openKept({ ...k, c: { ...k.c, v: 99 } }, box())).toThrow(/newer version/);
    expect(() => openKept({ hello: 1 }, box())).toThrow(/not a campaign/);
  });
});

describe('a rival campaign', () => {
  it('is answered for by the other party, whose secrets stay its own, for a whole adventure', async () => {
    const o = box(), s = start({ mode: 'rival', size: 2, rival: { name: 'Rust Banner', level: 'veteran', style: 'shieldwall' } }, o);
    s.deal(); await s.settled();
    expect(s.c.value.parties[1].heroes).toHaveLength(2);
    expect(s.c.value.parties[1].style).toBeUndefined();
    // RC532 15568: "Each party's campaign records are open information." Its plans are not.
    expect(s.c.value.parties[1].coins).toBeGreaterThan(0);
    expect([s.c.value.parties[1].next, s.c.value.parties[1].mods, s.c.value.parties[1].boons]).toEqual([[], [], []]);
    for (let i = 0; i < 40 && s.place.value !== 'brief'; i++) { s.choose(); await s.settled(); }
    expect(s.place.value).toBe('brief');
    expect(s.tale.value.some((e) => e.side === 1)).toBe(false);
    const b = s.fight(true);
    expect(b.plan.rival).toMatchObject({ level: 'veteran', style: 'shieldwall' });
    end(s, { winner: 0 });
    for (let i = 0; i < 60 && s.c.value.n === 1; i++) { if (s.place.value === 'home' && s.told) s.read(); if (s.place.value === 'town') s.say('end'); else s.choose(); await s.settled(); }
    expect(s.c.value.n).toBe(2);
    expect(['road', 'brief']).toContain(s.place.value);
    expect(s.c.value.log.every((e) => e.side === 0 || e.pub)).toBe(true);
  }, 60_000);
  it('goes on with the rivals after it was closed while they were deciding', async () => {
    const o = box(), s = start({ mode: 'rival', size: 1, rival: { level: 'recruit' } }, o);
    s.deal(); s.close();
    const x = openKept(s.saved(), box());
    expect(x.place.value).toBe('wait');
    await x.settled();
    expect(x.c.value.parties[1].heroes).toHaveLength(1);
    expect(x.place.value).not.toBe('wait');
  });
});
