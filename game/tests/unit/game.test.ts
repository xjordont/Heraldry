// Battles made from plans: dealing, saves, undo, giving up, and what the rival may see.
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { picker, randomAnswer } from '../../src/ai/random.ts';
import { loadDb, type Db } from '../../src/data/load.ts';
import type { Ask, State } from '../../src/engine/types.ts';
import { begin, newBattle, reopen, replayNo, type Battle, type Saved } from '../../src/game/battle.ts';
import { aim, briefing, facts, inShort } from '../../src/game/brief.ts';
import { openEngine } from '../../src/game/engine.ts';
import { lessonBefore, LESSONS, placeOf, quote, later, LATER } from '../../src/game/lessons.ts';
import { adventures, alter, draftOrder, draftPick, draftTurn, makePlan, planNo, roster, type Plan } from '../../src/game/plan.ts';
import { chance, rivalFor } from '../../src/game/rival.ts';
import { chosen, fitting, flip, HAND, packsOf, placing, VARIANTS, withPacks } from '../../src/game/variants.ts';
import { SCN, suggested } from '../../src/scenarios/index.ts';
import { engine } from '../../src/engine/index.ts';
import { decode, encode } from '../../src/save/codec.ts';
import { checkParty } from '../../src/setup/party.ts';
import type { Ev } from '../../src/engine/types.ts';
import { hurts, Stage } from '../../src/ui/stage.ts';

let db: Db;
beforeAll(async () => { db = await loadDb(); expect(openEngine(db)).toEqual([]); });

const sleep = (): Promise<void> => new Promise((ok) => setTimeout(ok));
/** Plays the player's side with legal answers until the battle is over, or `stop` says so. */
async function play(b: Battle, stop: (b: Battle) => boolean = () => false, seed = 7): Promise<void> {
  for (let i = 0; i < 4000 && !b.view.peek().over && !stop(b); i++) {
    const a = b.ask.peek();
    if (!a) { await sleep(); continue; }
    const own = suggested(a);
    expect(b.submit(own ? { n: a.n, pick: own } : randomAnswer(b.view.peek(), a, chance(seed, a.n)))).toBeNull();
    while (b.take());
  }
}
describe('the replay variants of Basic Mode (17659)', () => {
  it('are the nine of the book, off by default, and go when the scenario is another', () => {
    expect([...VARIANTS.map((v) => `variant.${v.id}`), 'variant.random-monster-groups'].sort()).toEqual((db.raw as unknown as { variants: { id: string }[] }).variants.map((v) => v.id).sort());
    const p = makePlan(db, { scenario: 'scn.basic-1', seed: 3 });
    expect([p.variants, chosen(p.variants)]).toEqual([[], []]);
    const on = alter(db, p, { variants: withPacks(flip(p.variants, 'traps', true), 'mire') });
    expect([chosen(on.variants), packsOf(on.variants)]).toEqual([['Random Monster Groups', 'Traps'], 'mire']);
    expect(alter(db, on, { size: 2 }).variants).toEqual(on.variants);
    expect(fitting([...on.variants, HAND, 'auto-setup', 'matched'], 'core')).toEqual(['auto-setup', 'matched']);
    expect(fitting(['traps', 'auto-setup', 'draft'], 'basic')).toEqual(['traps', 'auto-setup']);
  });
  it('the Ogre Toll brings its Ogre and goes with it (17687), and nobody lays terrain by hand while everybody is placed for them', () => {
    const l = flip([], 'ogre-toll', true);
    expect(l).toEqual(['advanced-ogre', 'ogre-toll']);
    expect([flip(l, 'advanced-ogre', false), flip(l, 'ogre-toll', false)]).toEqual([[], ['advanced-ogre']]);
    expect([placing([HAND, 'traps'], true), placing(['auto-setup', 'traps'], false)]).toEqual([['traps', 'auto-setup'], ['traps']]);
  });
  it('each of them begins a battle, alone and all together', () => {
    for (const v of [...VARIANTS.map((x) => flip([], x.id, true)), withPacks([], 'greenmark'), [HAND], VARIANTS.reduce((l, x) => flip(l, x.id, true), withPacks([], 'mire'))])
      expect(() => begin(makePlan(db, { scenario: 'scn.basic-1', seed: 5, variants: v })), v.join()).not.toThrow();
  });
});
describe('plans', () => {
  it('offers only what is built, and says why something else cannot be played', () => {
    const l = adventures(db);
    expect(l.map((a) => a.id)).toEqual(expect.arrayContaining(['scn.learn-1', 'scn.basic-1']));
    for (const a of l) { expect(a.name).toBeTruthy(); expect(a.rounds).toBeGreaterThan(3); }
    expect(l.find((a) => a.id === 'scn.learn-1')!.flavour).toMatch(/^A royal courier/);
    expect(planNo(db, { scenario: 'scn.none', mode: 'pve', size: 3, level: 1 })).toMatch(/not in this build/);
    expect(planNo(db, { scenario: 'scn.learn-1', mode: 'pvpve', size: 3, level: 1 })).toMatch(/2 Heroes/);
    expect(planNo(db, { scenario: 'scn.basic-1', mode: 'pve', size: 3, level: 1 })).toMatch(/rival party/);
  });
  it('deals the same plan from the same seed, with legal parties and nobody twice', () => {
    for (const seed of [1, 2, 3]) {
      const p = makePlan(db, { seed, scenario: 'scn.basic-1', size: 4 });
      expect(makePlan(db, { seed, scenario: 'scn.basic-1', size: 4 })).toEqual(p);
      const ids = p.parties.flatMap((x) => x.heroes.map((h) => h.id));
      expect(new Set(ids).size).toBe(8);
      expect(p.parties[0].name).not.toBe(p.parties[1].name);
      expect(p.rival).toMatchObject({ level: 'recruit', hidden: true });
      for (const x of p.parties) expect(checkParty(db, x.heroes, x.leader, { basic: true, draft: true, size: 4, lvl: 1 }).filter((f) => ['size', 'level', 'twice', 'leader'].includes(f.code))).toEqual([]);
    }
  });
  it('gives the learners their printed Heroes', () => {
    const p = makePlan(db, { scenario: 'scn.learn-1', from: 'learn' });
    expect(p.parties.map((x) => [x.name, x.heroes.map((h) => h.name)])).toEqual([['Road Wardens', ['Edric', 'Mara']], ['Black Briar Raiders', ['Varek', 'Senna']]]);
  });
  it('drafts in the printed order: A 1, B 2, A 2, B 2, A 1', () => {
    const order = (size: number): string => { const have: [number, number] = [0, 0]; let out = ''; for (let t = draftTurn(have, size); t; t = draftTurn(have, size)) { out += 'AB'[t.who]; have[t.who]++; } return out; };
    expect([1, 2, 3, 4].map(draftOrder)).toEqual([[1, 1], [1, 2, 1], [1, 2, 2, 1], [1, 2, 2, 2, 1]]);
    expect([4, 3, 2].map(order)).toEqual(['ABBAABBA', 'ABBAAB', 'ABBA']);
    const taken: string[] = [], own: string[] = [];
    while (own.length < 4) { const h = draftPick(db, own, taken, picker(own.length + 1)); expect(taken).not.toContain(h); own.push(h); taken.push(h); }
    expect(roster(db)).toHaveLength(24);
  });
  it('has a briefing in the words of the book for everything that is built', () => {
    for (const a of adventures(db)) for (const m of a.modes) {
      const f = facts(db, a.id, m);
      expect(f.map((x) => x.k)).toEqual(expect.arrayContaining(['win', 'rounds', 'exits']));
      expect(f.find((x) => x.k === 'rounds')!.text).toContain(String(a.rounds));
      // RC531 14940: "- every allied Hero is **Defeated**," (RC529 said "all allied Heroes are dead").
      if (m === 'pve') expect(f.find((x) => x.k === 'lose')!.text).toMatch(/every allied Hero is \*\*Defeated\*\*/);
    }
  });
});
describe('a battle', () => {
  const start = (p: Partial<Plan> = {}, keep?: (d: Saved) => void): Battle => newBattle(makePlan(db, { seed: 11, scenario: 'scn.learn-1', from: 'learn', variants: ['auto-setup'], ...p } as never), { db, id: 'b1', keep: (_, d) => keep?.(d) });
  it('is kept after every decision, opens again in the middle, and ends the same from its seed', async () => {
    let last: Saved | null = null, n = 0;
    const b = start({}, (d) => { last = d; n++; });
    expect(n).toBeGreaterThan(0);
    await play(b, (x) => x.view.peek().round >= 2 && !!x.ask.peek());
    const mid = decode<Saved>(encode(last));
    expect(mid.moves).toHaveLength(b.moves.length);
    expect(replayNo(mid)).toBeNull();
    const c = reopen(mid, { db, id: 'b1', keep: (_, d) => { last = d; } });
    expect(c.ask.peek()).toEqual(b.ask.peek());
    expect(c.history!.length).toBe(mid.moves.length + 1);
    await Promise.all([play(b), play(c)]);
    expect(encode(c.state)).toBe(encode(b.state));
    expect(replayNo(last!)).toBeNull();
    const r = c.brief.peek().report!;
    expect(r.grade).toMatch(/Victory|Defeat|draw/);
    expect(r.lines.length).toBeGreaterThan(1);
    expect(r.rival).toBeTruthy();
  });
  it('shows the rival its own view only', async () => {
    const seen: [State, Ask][] = [], plan = makePlan(db, { seed: 3, scenario: 'scn.basic-1', size: 2 }), own = rivalFor(plan);
    const b = newBattle(plan, { db, id: 'b2', rival: { decide: (v, a) => { seen.push([v, a]); return own.decide(v, a); } } });
    await play(b, (x) => x.view.peek().round >= 2);
    expect(seen.length).toBeGreaterThan(3);
    for (const [v, a] of seen) { expect(a.side).toBe(1); expect(v.opts.seed).toBe(0); expect(v.rng).toEqual({ setup: 0, dice: 0, rd: 0, cos: 0 }); }
    expect(b.view.peek().opts.seed).toBe(0);
  });
  it('takes back what nobody has learned from, and nothing else', async () => {
    const b = start();
    await play(b, (x) => x.ask.peek()?.point === 'activate' || x.ask.peek()?.point === 'act');
    const a = b.ask.peek()!, was = encode(b.state), n = b.moves.length;
    if (a.point === 'activate') expect(b.submit({ n: a.n, pick: [a.options.find((o) => !o.no)!.id] })).toBeNull();
    expect(b.canUndo.peek()).toBe(true);
    b.undo();
    expect(encode(b.state)).toBe(was);
    expect(b.moves).toHaveLength(n);
  });
  it('can still take back the last decision after it was closed and opened again, and nothing that a die has settled', async () => {
    let last: Saved | null = null;
    const b = start({}, (d) => { last = d; });
    await play(b, (x) => x.ask.peek()?.point === 'activate');
    const a = b.ask.peek()!, was = encode(b.state);
    expect(b.submit({ n: a.n, pick: [a.options.find((o) => !o.no)!.id] })).toBeNull();
    const c = reopen(decode<Saved>(encode(last)), { db, id: 'b1' });
    expect(c.canUndo.peek()).toBe(true);
    c.undo();
    expect(encode(c.state)).toBe(was);
    // After a roll, nothing.
    await play(b, (x) => x.moves.length > 12 && !!x.ask.peek() && !x.canUndo.peek());
    expect(reopen(decode<Saved>(encode(last)), { db, id: 'b1' }).canUndo.peek()).toBe(false);
  });
  it('says in a few words what an adventure is about', () => {
    const of = (id: string): string => inShort(aim(db, id, 'pve'));
    expect([of('scn.greenmark-1'), of('scn.greenmark-2'), of('scn.mire-3'), of('scn.pale-city-1'), of('tobj.the-gauntlet')]).toEqual(['Defeat the Great Forest Boar', 'Activate most of the Standing Stones', 'Defeat the Mire Titan', 'Extract half of the Arcane Treasure Chests', 'Slay the Boss']);
    for (const id of SCN.scenarios.keys()) expect(of(id).length, id).toBeLessThan(90);
  });
  it('can be given up, with a warning that says what it costs', async () => {
    const b = start();
    await play(b, (x) => !!x.ask.peek());
    expect(b.leave!.concede.text).toMatch(/Black Briar Raiders win/);
    // Basic Mode has no injuries, so none can stand (16570).
    expect(b.leave!.concede.text).toMatch(/^Black Briar Raiders win\. /);
    expect(b.view.peek().rules.injuries).toBe(false);
    expect(b.leave!.concede.text).not.toMatch(/injur/);
    b.leave!.concede.go();
    expect(b.view.peek().over).toMatchObject({ winner: 1, grade: 'conceded' });
    expect(b.ask.peek()).toBeNull();
    expect(b.leave).toBeUndefined();
    expect(replayNo(b.saved())).toBeNull();
  });
  it('ends in a report that says who took what home, and counts the defeated by kind', async () => {
    for (const seed of [11, 12, 13]) {
    const b = start({ seed, scenario: 'scn.basic-1', from: 'skirmish' });
    await play(b, undefined, seed);
    const r = b.brief.peek().report!, o = b.view.peek().over!, all = [...r.lines, r.rival ?? '', ...r.coins.map((c) => c.why)].join(' ');
    expect(o.grade).not.toBe('conceded');
    // Nobody takes anything home who carried nothing off: they win by their Coins.
    if (o.winner !== -1) { const name = b.view.peek().parties[o.winner]!.name, more = Math.abs(o.coins[0] - o.coins[1]); expect(all).toMatch(new RegExp(`${name} took home ${more}c more\\. \\S+ left with |${name} won by ${more}c\\. |came out ahead on the tiebreaker`)); }
    expect(r.coins.reduce((n, c) => n + c.n, 0)).toBe(o.coins[0]);
    for (const c of r.coins) expect(c.why).not.toMatch(/^cv:|\d+, defeated$/);
    for (const u of b.view.peek().units.filter((x) => x.side === 0 && x.kind === 'hero' && x.at === 'dead')) expect(all).toMatch(new RegExp(`${u.name} was (Knocked Out in Round \\d+[^.]*, and was )?removed from the game`));
    if (o.coins[1]) expect(all).toContain(`Their ${o.coins[1]}c: `);
    }
  }, 60_000);
  it('says what the Coins came from when nobody carried anything off, and how an even score was decided (16262, 17657)', async () => {
    const said = (scenario: string, over: object, change: (s: State) => void = () => {}): string => { const p = makePlan(db, { seed: 23, scenario, size: scenario === 'scn.learn-1' ? 2 : 3, variants: ['auto-setup'] } as never), s = structuredClone(newBattle(p, { db, id: 'r' }).state); s.parties = s.parties.map((x, i) => ({ ...x, name: ['Grey Pennon', 'Sable Hounds'][i] })) as never; s.round = 4; change(s); s.over = over as never; return briefing(db, s, p, []).report!.lines.join(' '); };
    const cv = (n: number, coins: number): object => ({ lines: Array.from({ length: n }, () => ({ why: 'Goblin', kind: 'cv', n: coins, kept: true })) }), box = { kind: 'objective', key: 'strongbox', name: 'Strongbox', id: 990, sq: 40, held: -1, x: { strongbox: true, primary: true } };
    const a = said('scn.basic-1', { winner: 1, grade: 'loss', coins: [3, 7], why: 'Round 6 is over.', detail: { accounts: [cv(3, 1), cv(7, 1)] } }, (s) => { s.objs = [...s.objs.filter((o) => !o.x?.strongbox), box as never]; });
    expect(a).toContain('Sable Hounds won by 4c. Their Coins came from 7 defeated Monsters, and Grey Pennon defeated 3. Nobody carried the **Strongbox** off the battlefield, so it counted for nobody.');
    expect(a).not.toContain('Only what is carried off');
    const even = { grade: 'win', coins: [2, 2], why: 'Round 4 is over.' }, satchel = (u: number) => (s: State): void => { const o = s.objs.find((x) => x.name === 'Dispatch Satchel')!; o.held = u < 0 ? -1 : s.units.filter((x) => x.kind === 'hero')[u].id; };
    expect(said('scn.learn-1', { ...even, winner: 0 }, satchel(0))).toMatch(/The tiebreaker decided it\. Both sides have 2c\. \*\*\S+\*\* of Grey Pennon was carrying the \*\*Dispatch Satchel\*\* when Round 4 ended/);
    const b = said('scn.learn-1', { ...even, winner: 0 }, (s) => { satchel(-1)(s); const x = s.units.filter((u) => u.kind === 'hero'); x.forEach((u, i) => { u.at = 'in'; u.hp = i === x.length - 1 ? 0 : 5; }); });
    expect(b).toMatch(/nobody was carrying the \*\*Dispatch Satchel\*\* at the end\. Grey Pennon won with more surviving Heroes, \d against \d\./);
  });
  it('goes on with a legal answer when the rival fails', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const b = newBattle(makePlan(db, { seed: 5, scenario: 'scn.learn-1' }), { db, id: 'b3', rival: { decide: async () => { throw new Error('asleep'); } } });
    await play(b, (x) => x.view.peek().round >= 2);
    expect(b.view.peek().round).toBeGreaterThanOrEqual(2);
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });
});
describe('the rival of the first game', () => {
  it('begins when it wins Initiative, and picks up the Satchel at its feet', async () => {
    const plan = makePlan(db, { scenario: 'scn.learn-1', seed: 4, from: 'learn' }), rival = rivalFor(plan);
    let st = newBattle(plan, { db, id: 'b' }).state;
    for (let i = 0; i < 120 && !(st.ask?.point === 'act' && st.ask.side === 1); i++) { const own = suggested(st.ask!); st = engine.step(st, own ? { n: st.ask!.n, pick: own } : engine.fallback(st, st.ask!)).state; }
    st = structuredClone(st);
    const me = st.units[st.ask!.u], w = st.map.w, o = st.objs.find((x) => x.name === 'Dispatch Satchel')!, near = [...Array(w * st.map.h).keys()].filter((q) => st.map.type[q] === 0 && q !== o.sq && Math.max(Math.abs((q % w) - (o.sq % w)), Math.abs(Math.floor(q / w) - Math.floor(o.sq / w))) === 1);
    expect(near.length).toBeGreaterThan(1);
    for (const [k, x] of st.units.filter((x) => x.side !== 1).entries()) x.sq = k;
    me.sq = near[0];
    expect(await rival.decide(st, st.ask!)).toMatchObject({ act: { k: 'interact' } });
    const first = { n: 1, side: 1, point: 'initiative.order', u: -1, title: '', options: [{ id: '0', label: 'A' }, { id: '1', label: 'B' }], ctx: {} } as never;
    expect(await rival.decide(st, first)).toMatchObject({ pick: ['1'] });
  });
});
describe('changing a plan', () => {
  it('keeps whatever the change does not touch', () => {
    const p = makePlan(db, { seed: 4, scenario: 'scn.basic-1', size: 3 }), ids = (x: Plan, i: number): string[] => x.parties[i].heroes.map((h) => h.id);
    const q = alter(db, p, { rival: { level: 'captain' } });
    expect([ids(q, 0), ids(q, 1), q.rival]).toEqual([ids(p, 0), ids(p, 1), { ...p.rival, level: 'captain' }]);
    expect(alter(db, p, { rival: { style: 'hexers' } }).rival).toEqual({ level: 'recruit', style: 'hexers' });
    expect(alter(db, alter(db, p, { rival: { style: 'hexers' } }), { rival: { style: null } }).rival!.hidden).toBe(true);
    expect(alter(db, p, { size: 4 }).parties.map((x) => x.heroes.length)).toEqual([4, 4]);
    expect(alter(db, p, { size: 9 }).size).toBe(4);
    const own = ids(p, 1), r = alter(db, p, { party: { ids: own } });
    expect(ids(r, 0)).toEqual(own);
    expect(ids(r, 1).some((x) => own.includes(x))).toBe(false);
  });
});
describe('the lessons', () => {
  it('quote sentences that the book prints, and nothing else', () => {
    for (const l of LESSONS) { const t = quote(db, l); expect(t.length, l.id).toBeGreaterThan(30); expect(t.length, l.id).toBeLessThan(620); expect(!!l.when || !!l.before).toBe(true); }
    expect(quote(db, LESSONS.find((l) => l.id === 'wolves')!)).toBe('Monsters do not choose actions the way players do. They follow AI. In practice, this means the Dire Wolves surge toward the centre fight and attack the satchel carrier first.');
  });
});
describe('the lesson about leaving', () => {
  it('comes when the one who carries the satchel stands at the edge and may leave, and not before', () => {
    const l = LESSONS.find((x) => x.id === 'leave')!, s = begin(makePlan(db, { seed: 4, scenario: 'scn.learn-1' })).state, u = s.units[0], o = { id: s.objs.length, x: { primary: true } }; s.objs.push(o as never);
    const at = (sq: number, carry: number[], id = 'leave', no?: string): boolean => { u.sq = sq; u.carry = carry; return l.when!({ ask: { n: 1, side: 0, point: 'act', u: 0, title: '', options: [], ctx: {} }, s, buttons: [{ id, no }] } as never); };
    expect([at(23, [o.id]), at(24 * 5, [o.id]), at(24 * 5 + 5, [o.id]), at(23, []), at(23, [o.id], 'leave', 'Not enough AP.'), at(23, [o.id], 'move')]).toEqual([true, true, false, false, false, false]);
    expect(quote(db, l)).toContain('the game ends immediately, and that side wins.'); expect(l.tap).toContain('Leave the battlefield');
  });
});
describe('a lesson among events', () => {
  it('waits until the thing that it speaks of has come, and not in front of what the Monsters still do', () => {
    const evs = [{ t: 'act.end', u: 0 }, { t: 'phase', k: 'monster' }, { t: 'attack', u: 9, tg: [0] }, { t: 'phase', k: 'end' }, { t: 'round.start', r: 2 }] as unknown as Ev[], first = lessonBefore(evs, [], false)!, rest = evs.slice(placeOf(evs, first) + 1), then = lessonBefore(rest, [first.id], false)!;
    expect([first.id, placeOf(evs, first), then.id, placeOf(rest, then)]).toEqual(['wolves', 1, 'end', 1]);
  });
  it('says one thing at a time: what the hands hold comes without what a change of it costs, and the AP are explained with the first of them', () => {
    const of = (id: string): string => { const l = LESSONS.find((x) => x.id === id)!; return `${quote(db, l)} ${l.tap ?? ''}`; };
    expect(of('hands')).not.toMatch(/0 AP|appendix|\*\*AD\*\*|printed/); expect(of('swap')).toContain('0 AP');
    expect(of('ap')).toContain('all Heroes refresh to **3 AP**'); expect(of('ap')).toContain('Action Points'); expect(of('react')).toContain('Every battle asks about every Reaction.');
  });
});
describe('after the first game', () => {
  it('names what comes next and was left out (16132): Powers, NRG, Casting Checks, and Luck, in the words of the glossary', () => {
    expect(LATER).toMatch(/Powers[^]*Luck/); expect(LATER).not.toMatch(/[\u2014\u2018\u2019\u201c\u201d\u2026]/);
    expect(later(db)).toEqual([{ name: 'NRG', text: 'Energy used to cast Powers and activate certain abilities.' }, { name: 'Casting Check', text: 'The **Check** made to resolve a Power.' }, { name: 'Luck (Luck Points)', text: 'A Hero resource. Spend **1 Luck Point** after seeing an eligible d20 **Check** or damage roll, but before applying consequences.' }]);
  });
});
describe('the end of a Monster Phase', () => {
  it('is whole when a lesson has cut it just before its end', async () => {
    const s = begin(makePlan(db, { seed: 4, scenario: 'scn.basic-1', size: 3, variants: ['auto-setup'] })).state, st = new Stage({ ...s, phase: 'party' }, { speed: () => 'instant', told: () => {}, board: () => null });
    await st.play([{ t: 'phase', k: 'monster' }, { t: 'attack', u: 9, tg: [0] }, { t: 'hploss', u: 0, n: 2, was: 14, now: 12 }] as unknown as Ev[], { ...s, phase: 'monster' } as State);
    await st.play([{ t: 'phase', k: 'end' }, { t: 'hploss', u: 0, n: 5, was: 12, now: 7 }] as unknown as Ev[], { ...s, phase: 'initiative' } as State);
    const l = st.last.peek()!; expect(l.over).toBe(true); expect(hurts(l.evs, l.start)).toMatchObject([{ u: 0, text: '1 attack, -2 HP' }]);
  });

  it('counts the whole phase, though questions cut it into pieces', async () => {
    const s = begin(makePlan(db, { seed: 4, scenario: 'scn.basic-1', size: 3, variants: ['auto-setup'] })).state, st = new Stage({ ...s, phase: 'party' }, { speed: () => 'instant', told: () => {}, board: () => null });
    const hit = (n: number): Ev[] => [{ t: 'attack', u: 9, tg: [0] }, { t: 'hploss', u: 0, n, was: 14, now: 14 - n }] as unknown as Ev[], mid = { ...s, phase: 'monster' } as State;
    await st.play([{ t: 'phase', k: 'monster' } as unknown as Ev, ...hit(2)], mid);
    expect(st.last.peek()).toMatchObject({ over: false });
    await st.play(hit(3), mid);
    await st.play([...hit(4), { t: 'phase', k: 'end' } as unknown as Ev, ...hit(5)], { ...s, phase: 'initiative' } as State);
    const l = st.last.peek()!;
    expect(l.over).toBe(true);
    expect(hurts(l.evs, l.start)).toMatchObject([{ u: 0, text: '3 attacks, -9 HP' }]);
  });
  it('no lesson holds back the events that end the battle, or the report would never be free', () => {
    const evs = [{ t: 'phase', k: 'end' }] as unknown as Ev[];
    expect([lessonBefore(evs, [], false)?.id, lessonBefore(evs, ['end'], false)?.id, lessonBefore(evs, [], true)]).toEqual(['end', undefined, undefined]);
  });
});

describe('the last words, and the last round', () => {
  it('tells three falls of one Hero in one sentence, and gives each thing that was carried out its article', async () => {
    const b = newBattle(makePlan(db, { seed: 11, scenario: 'scn.basic-1', from: 'skirmish' }), { db, id: 'words' }); await play(b, (x) => x.view.peek().round >= 1);
    const v = b.view.peek(), s = { ...v, over: { winner: -1, grade: 'draw', coins: [0, 0], why: 'Round 6 is over.' } } as unknown as State, u = v.units.find((x) => x.side === 0 && x.kind === 'hero')!, foe = v.units.find((x) => x.side === 2)!;
    const r = briefing(db, s, b.plan, [{ n: 1, r: 1, k: 'fell', side: 0, u: u.id, by: foe.id }, { n: 2, r: 3, k: 'fell', side: 0, u: u.id }, { n: 3, r: 5, k: 'fell', side: 0, u: u.id, by: foe.id }, { n: 4, r: 6, k: 'left', side: 0, u: u.id, name: 'Strongbox and Satchel and Satchel' }]).report!, all = r.lines.join(' ');
    expect(all).toContain(`${u.name} was Knocked Out three times: in Round 1 by ${foe.name}, in Round 3, and in Round 5 by ${foe.name}.`);
    expect(all).toContain(`${u.name} left with the Strongbox and 2 Satchels in Round 6.`);
  }, 30_000);
  it('sends the beginner of the first game to a Satchel that nobody holds, in the last round and not before (16251, 16262)', async () => {
    const plan = makePlan(db, { seed: 3, scenario: 'scn.learn-1', from: 'learn' }), b = newBattle(plan, { db, id: 'last' });
    await play(b, (x) => x.view.peek().round >= 1 && x.ask.peek()?.point === 'act');
    const v = structuredClone(b.view.peek()), a = b.ask.peek()!, me = v.units[a.u], w = v.map.w, o = v.objs.find((x) => x.x?.primary)!, rival = rivalFor(plan);
    for (const u of v.units) if (u.id !== me.id) u.at = 'gone';
    const from = [4, -4].map((d) => o.sq + d * w).find((q) => q >= 0 && q < w * v.map.h && v.map.type[q] === 0)!; me.sq = from; me.ap = 3;
    const go = async (round: number, ap = 3): Promise<number> => { me.ap = ap; const d = await rival.decide({ ...v, round }, a) as { act?: { k: string; path?: [number][] } }, to = d.act?.k === 'move' ? d.act.path!.at(-1)![0] : from; return Math.max(Math.abs((to % w) - (o.sq % w)), Math.abs(Math.floor(to / w) - Math.floor(o.sq / w))); };
    expect(await go(4)).toBeLessThanOrEqual(1); expect(await go(4, 1)).toBeGreaterThan(1);
  }, 30_000);
});
