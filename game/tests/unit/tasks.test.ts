// What an independent reader of the campaigns still had to look up: what each count of the primary objective asks for, where, and at what cost, the way out
// through a gate, why an Interact is not possible yet, what an ending keeps, and a log and a report that leave nothing out.
import { beforeAll, describe, expect, it } from 'vitest';
import type { Db } from '../../src/data/load.ts';
import type { Ev, State } from '../../src/engine/types.ts';
import { begin } from '../../src/game/battle.ts';
import { briefing, facts, hereOf, known } from '../../src/game/brief.ts';
import { openRules } from '../../src/game/campaign.ts';
import { deedsOf } from '../../src/game/deeds.ts';
import { makePlan, type Plan } from '../../src/game/plan.ts';
import { brings, KEEPS, lastOut, TASKS } from '../../src/game/tasks.ts';
import { wayOut } from '../../src/game/ways.ts';
import { C } from '../../src/engine/content.ts';
import { SCN } from '../../src/scenarios/index.ts';
import { twice } from '../../src/ui/campaign/road.tsx';
import { nameOf, setDb } from '../../src/ui/book.ts';
import { Log } from '../../src/ui/log.ts';
import { ready } from '../kit.ts';

let db: Db;
beforeAll(async () => { db = await ready(); openRules(db); setDb(db); });
const plan = (scenario: string, mode: Plan['mode'], size = mode === 'pve' ? 3 : 4, seed = 7): Plan => makePlan(db, { from: 'skirmish', seed, scenario, mode, size, variants: ['auto-setup'] });
const core = (): string[] => [...SCN.scenarios.keys()].filter((x) => /^scn\.(?!basic|learn)/.test(x));
const goalsOf = (id: string, mode: Plan['mode']) => { const p = plan(id, mode), s = begin(p).state; return { p, s, b: briefing(db, s, p, []) }; };
const printed = (id: string): string => (db.raw as unknown as { scenarios: { id: string; blocks: { label: string; text: string }[] }[] }).scenarios.find((x) => x.id === id)!.blocks.map((x) => `${x.label}: ${x.text}`).join('\n');

describe('the primary objective', () => {
  it('says for every count what to do, in all 36 Core Scenarios and both ways of playing', () => {
    const bare: string[] = [];
    for (const id of core()) for (const mode of ['pve', 'pvpve'] as const) {
      const { b } = goalsOf(id, mode);
      if (process.env.SHOW) console.log(`== ${id} ${mode}\n${b.goals.map((g) => `* ${g.name} ${g.now ?? ''}/${g.of ?? ''} :: ${g.text ?? ''}`).join('\n')}`);
      for (const g of b.goals.slice(1)) if (g.side !== 1 && !g.secondary && !/leaves? the battlefield/.test(g.name) && !((g.text ?? '').length > 20)) bare.push(`${id} ${mode}: ${g.name}`);
      for (const g of b.goals) expect(g.text ?? '', `${id} ${g.name}`).not.toMatch(/undefined|NaN|  | at \.|APL|(Lens|Heartstone of the Colossus) lie |The Kest/);
    }
    expect(bare).toEqual([]);
  });
  it('takes every cost and every Check from the scenario itself', () => {
    const look = { solo: true, at: () => '', lie: () => '' };
    for (const [id, l] of Object.entries(TASKS)) {
      const book = printed(id).replace(/\*\*/g, '');
      for (const solo of [true, false]) for (const [k, t] of Object.entries(l)) {
        const text = typeof t === 'string' ? t : t({ ...look, solo, s: { opts: { mode: solo ? 'pve' : 'pvpve' } } as unknown as State });
        for (const m of text.matchAll(/Interact \[(\d) AP\]/g)) expect(book.includes(m[0]) || (id === 'scn.pale-city-4' && m[1] === '1') || (/^scn\.ashlands-1$/.test(id) && m[1] === '1') || (id === 'scn.ashlands-3' && m[1] === '1') || (id === 'scn.ashlands-4' && m[1] === '1'), `${id} ${k}: ${m[0]}`).toBe(true);
        for (const m of text.matchAll(/\b(INT|STR|SPI|DEX)\b(?= Check)/g)) expect(book, `${id} ${k}`).toMatch(new RegExp(`${m[1]} Check`));
        for (const m of text.matchAll(/\bRounds? (\d)/g)) expect(book, `${id} ${k}: ${m[0]}`).toMatch(new RegExp(`Rounds? ${m[1]}`));
      }
    }
  });
  it('tells the Clues, the Trials, the Gateway, and the Hoard in plain words', () => {
    const of = (id: string, mode: Plan['mode'], name: string): string => goalsOf(id, mode).b.goals.find((g) => g.name.startsWith(name))?.text ?? '';
    expect(of('scn.greenmark-5', 'pve', 'Clues deciphered')).toMatch(/Interact \[1 AP\] and an INT Check\..*They are at [A-Z]+\d+/);
    expect(of('scn.ashlands-2', 'pve', 'Trial Points')).toMatch(/Interact \[2 AP\].*INT for Insight at [A-Z]+\d+, STR for Might at [A-Z]+\d+, and SPI for Will at [A-Z]+\d+.*Guardian Construct, Awake/);
    expect(of('scn.ashlands-2', 'pve', 'The Gateway is open')).toMatch(/Interact \[3 AP\], with no Check.*all 3 for the objective.*Awake, within 6"/);
    expect(of('scn.pale-city-5', 'pve', 'The Hoard is extracted')).toMatch(/Once the Wyrm is defeated.*Interact \[3 AP\]/);
    expect(of('scn.pale-city-5', 'pvpve', 'The Central Hoard Pile is looted')).toMatch(/Interact \[3 AP\]\. Whoever loots it wins/);
  });
  it('names the Gateway as the way out, with its place', () => {
    const { p, s, b } = goalsOf('scn.ashlands-2', 'pve');
    expect(wayOut(s)).toMatch(/^the Sealed Gateway at [A-Z]+\d+( to [A-Z]+\d+)?, once it is open$/);
    expect(b.goals.find((g) => /leave the battlefield/.test(g.name))!.text).toContain('the Sealed Gateway at ');
    expect(known(db, s, facts(db, p.scenario, 'pve', hereOf(p)), hereOf(p)).find((f) => f.k === 'exits')!.text).toContain('Sealed Gateway');
  });
  it('leaves no scrap of the other way of playing in the terms', () => {
    for (const id of core()) for (const mode of ['pve', 'pvpve'] as const) for (const f of facts(db, id, mode, hereOf(plan(id, mode)))) {
      expect(f.text, `${id} ${mode} ${f.head}`).not.toMatch(/(^|\n)(- )?[\d.]+\*\*|(^|\n)- *(\n|$)|In competitive play|In solo/);
      expect((f.text.match(/\*\*/g) ?? []).length % 2, `${id} ${mode} ${f.head}`).toBe(0);
    }
  });
});

describe('an Interact that is not possible yet', () => {
  it('says why: the Wyrm still stands, and the Trial Points are missing', () => {
    // The words belong to the acts themselves, so that every screen has them.
    const needs = [...C.acts.values()].flatMap((a) => (a.spec.needs ?? []).map(([is, words]) => ({ a, is, words })));
    expect(needs.length).toBeGreaterThan(25);
    for (const { a, is, words } of needs) { expect(a.spec.if, a.path).toContain(is); expect(words, a.path).toMatch(/^[A-Z].*\.$/); }
    expect(needs.find((x) => /looting-the-hoard/.test(x.a.path) && /pc5Slain/.test(x.is))!.words).toBe('The Ice Wyrm has to be defeated first.');
  });
  it('is said before the AP are spent what the first Trial brings', () => {
    const { s } = goalsOf('scn.ashlands-2', 'pve'), u = s.units[s.parties[0]!.heroes[0]];
    expect(brings(s, u, 'interact:0:scn.ashlands-2.the-trials#act.insight')).toMatch(/gains 1 Trial Point\. .*Guardian Construct then appears.*Awake\. On a failure, nothing happens/);
  });
});

describe('the counts that misled', () => {
  it('Pursuit shows its value, and no count of rounds (14796)', () => {
    const { p, s } = goalsOf('scn.ashlands-2', 'pve'), t = { ...s, round: 4, phase: 'party' } as State;
    expect(briefing(db, t, p, []).clock).toMatchObject({ now: 0, of: 5, short: 'Pursuit 0' });
    expect(briefing(db, { ...t, round: 6, scen: { ...t.scen, pursuit: 2 } } as State, p, []).clock).toMatchObject({ now: 2, short: 'Pursuit 2' });
  });
  it('a side contract whose task is done says that only the way out is left (15530)', () => {
    const { p, s } = goalsOf('scn.ashlands-2', 'pve'), t = structuredClone(s) as State;
    p.camp = { contract: { id: 'survey', name: 'Survey Writ', text: 'During the adventure, a Hero must use **Interact [1 AP]**.', pay: 5 } } as never;
    const text = (x: State): string => briefing(db, x, p, []).goals.find((g) => /Survey Writ/.test(g.name))!.text!;
    expect(text(t)).toMatch(/a Hero must use Interact/);
    t.parties[0]!.x['contract.survey'] = 1;
    expect(text(t)).toBe('The survey is made. Only one thing is left: at least 1 Hero has to come out. It pays 5c.');
  });
  it('a report names what felled a Hero where nobody did', () => {
    const { s } = goalsOf('scn.ashlands-2', 'pve'), u = s.parties[0]!.heroes[0];
    const evs = [{ t: 'hploss', u, by: -1, n: 3, was: 3, now: 0, kind: 'loss', ent: 'wea.ashlands.dust-haze' }, { t: 'ko', u, by: -1 }] as unknown as Ev[], d = deedsOf(evs, s, 0);
    expect(d[0]).toMatchObject({ k: 'fell', u });
    expect(typeof d[0].of).toBe('string');
  });
  it('the terms say what a Withdrawal keeps and loses (10.5.10, 10.5.11)', () => {
    expect(facts(db, 'scn.greenmark-5', 'pve', hereOf(plan('scn.greenmark-5', 'pve'))).find((f) => f.head === 'If the party leaves early')!.text).toMatch(/ends as a \*\*Withdrawal\*\*\. It keeps only what the Heroes carried off.*are lost\./);
  });
});

describe('the last Hero, the log, and the Map Room', () => {
  it('says that the leave of the last Hero ends the adventure, and what the party keeps', () => {
    const s = structuredClone(goalsOf('scn.ashlands-2', 'pve').s) as State, [a, b, c] = s.parties[0]!.heroes;
    expect(lastOut(s, a)).toBeNull();
    for (const u of [b, c]) { s.units[u].at = 'dead'; s.units[u].hp = 0; }
    expect(lastOut(s, a)).toMatch(/^\*\*This ends the adventure as a Withdrawal\*\*, for nobody else is left\. The party keeps only what its Heroes carried off/);
    for (const g of ['major', 'costly', 'withdrawal', 'catastrophe']) expect(KEEPS[g], g).toMatch(/keeps/);
  });
  const lines = (s: State, evs: object[]): string[] => { const l = new Log({ name: (e) => nameOf(e) }); for (const e of evs) l.add(e as Ev, s); return l.lines.filter((x) => x.k === 'say').map((x) => x.text); };
  it('does not say that nobody stands while the Injuries Roll may still set the last Hero on their feet', () => {
    const s = structuredClone(goalsOf('scn.ashlands-2', 'pve').s) as State, [a, b, c] = s.parties[0]!.heroes;
    for (const u of [b, c]) { s.units[u].at = 'dead'; s.units[u].hp = 0; }
    const down = structuredClone(s) as State; down.units[a].hp = 0;
    const l = new Log({ name: (e) => nameOf(e) }), none = (): boolean => l.lines.some((x) => /None of your Heroes stands/.test(x.text));
    l.add({ t: 'ko', u: a, by: -1 } as unknown as Ev, down); l.add({ t: 'cond', u: a, c: 'prone', on: true } as unknown as Ev, down);
    l.add({ t: 'phase', phase: 'party' } as unknown as Ev, s);
    expect(none()).toBe(false);
    l.add({ t: 'ko', u: a, by: -1 } as unknown as Ev, down); l.add({ t: 'cond', u: a, c: 'prone', on: true } as unknown as Ev, down); l.add({ t: 'phase', phase: 'monster' } as unknown as Ev, down);
    expect(none()).toBe(true);
  });
  it('says that several arrive, and tells no arrival when nobody new comes', () => {
    const { s } = goalsOf('scn.ashlands-2', 'pve');
    expect(lines(s, [{ t: 'reinforce', ok: true, name: '3 Ghoul', sq: 40 }]).join(' ')).toMatch(/3 Ghouls\*{0,2} arrive at/);
  });
  it('says when the second roll of the Map Room was no choice (15531)', () => {
    expect(twice([2, 2], 'mire', undefined)).toContain('there was nothing to choose between');
    expect(twice([2, 5], 'mire', undefined)).toContain('had the choice');
    expect(twice([2, 4], 'mire', 'scn.mire-2')).toBe('The d6 showed 2, which is the adventure before this one, so it was rolled again: 4.');
  });
});
