// What an eighth look at the 36 scenarios found: a Weather that ended was told as a new one, Coins that were lost as a gain, a Binding Point broke after what it caused, and the Swarm counted 0 of 0.
import { beforeAll, describe, expect, it } from 'vitest';
import type { Db } from '../../src/data/load.ts';
import type { State } from '../../src/engine/types.ts';
import { briefing } from '../../src/game/brief.ts';
import { makePlan } from '../../src/game/plan.ts';
import { nameOf, setDb } from '../../src/ui/book.ts';
import { Log } from '../../src/ui/log.ts';
import { ready } from '../kit.ts';
import { load, scene, type Scene, type SceneOpts } from './kit.ts';

let db: Db;
beforeAll(async () => { db = await ready('class-6'); setDb(db); await load(); });
/** What the log says from this event on. */
const told = (t: Scene, from = 0): string[] => { const l = new Log({ name: (e) => nameOf(e) }); for (const e of t.ev.slice(from)) l.add(e, t.s); return l.lines.map((x) => x.text); };
const sec = (id: string, o: SceneOpts = {}): Scene => scene(`scn.${id.split('.')[1]}-1`, { size: 2, sec: id, ...o }).clear(true) as Scene;
const beside = (t: Scene, who: string, key: string): Scene => { if (t.s.ask?.point === 'act') t.end(); return t.put(who, key).set((s) => { const u = s.units[t.id(who)]; u.ap = u.apMax; u.acted = false; }).start(who) as Scene; };

describe('the Weather that an objective ends (11430, 11682)', () => {
  const read = (pick: string, wea: string, dice: [number, number][]): string[] => { const t = sec('sec.ashlands.weathered-obelisk-of-omens', { wea }); beside(t, 'A1', 'obelisk').free(); t.say(pick); const n = t.ev.length; t.dice(...dice).act(t.way('obelisk', 'read')); return told(t, n); };
  it('sec.ashlands.weathered-obelisk-of-omens (11430): the log says which Weather ends, and names no objective as the Weather', () => {
    const l = read('End the', 'wea.ashlands.dust-haze', [[20, 20]]);
    expect(l).toContain('**Dust Haze** ends, and there is no Weather for the rest of the adventure.');
    expect(l.join('\n')).not.toMatch(/weather is now/i);
  });
  it('sec.ashlands.weathered-obelisk-of-omens (11430): a new roll ends the old Weather, and then names the new one, once', () => {
    const l = read('Roll a new', 'wea.ashlands.dust-haze', [[20, 20], [6, 1]]), row = db.weather.all.find((x) => x.climate === 'ashlands' && x.roll[0] === 1)!, i = l.indexOf('**Dust Haze** ends.');
    expect(i).toBeGreaterThanOrEqual(0);
    expect(l.slice(0, i + 1).join('\n')).not.toMatch(/weather is now/i);
    expect(l.slice(i).join('\n').match(/The weather is now [^.]+\./g)).toEqual([`The weather is now **${nameOf(row.id)}**.`]);
  });
  const lens = (wea?: string): string[] => { const t = sec('sec.pale-city.the-aurora-lens', { mode: 'pvpve', ...(wea ? { wea } : {}) }); beside(t, 'A1', 'pedestal1').act(t.way('pedestal1', 'align')); beside(t, 'B1', 'pedestal2'); const n = t.ev.length; t.act(t.way('pedestal2', 'align')); expect(t.s.scen.lensLit).toBe(1); return told(t, n); };
  it('sec.pale-city.the-aurora-lens (11682): the lit Lens ends the Weather by its name, and without any Weather nothing is said of it', () => {
    const w = db.weather.all.find((x) => x.climate === 'pale-city' && x.roll[0] === 1)!, l = lens(w.id).join('\n');
    expect(l).toContain(`**${nameOf(w.id)}** ends, and there is no Weather for the rest of the adventure.`);
    expect(l).not.toMatch(/weather is now/i);
    expect(lens().join('\n')).not.toMatch(/weather/i);
  });
});

describe('Coins that are lost (11748, 11893)', () => {
  it("sec.sun-drowned.vultures-eye-on-the-fallen (11748): the party loses the Coins, all of them, also when it has none", () => {
    const t = sec('sec.sun-drowned.vultures-eye-on-the-fallen', { mode: 'pvpve', lvl: 1 });
    t.dice([20, 5]).put('B1', 'centre').fell('B1').free().put('A1', 'B1');
    const n = t.ev.length;
    t.fire('partyPhaseStart').fire('partyPhaseEnd').fire('partyPhaseStart').fire('partyPhaseEnd');
    const l = told(t, n).filter((x) => /dropped to the vultures/.test(x));
    expect(l).toHaveLength(1);
    // 2 x (2 + 4 x 1).
    expect(l[0]).toMatch(/ loses? 12c: Gear dropped to the vultures\.$/);
    expect(t.coins(1)).toBe(-12);
  });
  it('sec.mire.territorial-lizardfolk-warrior (11893): the Pollen that is eaten is a loss, and what is gained stays a gain', () => {
    const t = sec('sec.mire.territorial-lizardfolk-warrior', { lvl: 1 }), say = (n: number, items?: unknown): string => { const l = new Log({ name: (e) => nameOf(e) }); l.add({ t: 'coins', side: 0, n, why: 'Golden Lily Pollen', ...(items ? { items } : {}) } as never, t.s); return l.lines[0].text; };
    expect(say(-30)).toMatch(/ loses? 30c: Golden Lily Pollen\.$/);
    expect(say(30)).toMatch(/ gains? 30c: Golden Lily Pollen\.$/);
  });
});

describe('the Binding Points of the Iron-Vein Vault (12907, 12909)', () => {
  it('scn.ashlands-6.breaking-a-binding-point (12907): each breaks under the name it had, once, and before what that causes', () => {
    const t = scene('scn.ashlands-6', { mode: 'pve', size: 4 }).clear() as Scene, l: string[] = [], keys = t.s.objs.filter((o) => o.kind === 'seal').map((o) => o.key!);
    for (const k of keys) { beside(t, 'A1', k); const n = t.ev.length; t.dice(...Array.from({ length: 12 }, (): [number, number] => [20, 20])).act(t.way(k, 'force')).free(); l.push(...told(t, n)); }
    // The log puts what belongs together into one paragraph, so the order is that of the sentences.
    const all = l.join('\n'), at = [...all.matchAll(/The Binding Point: [^().]+ \((\w+)\) breaks\./g)], door = all.indexOf('The iron door swings open.');
    expect(at.map((x) => x[1])).toEqual(keys.map(() => 'Unsealed'));
    expect(door).toBeGreaterThan(at[at.length - 1].index);
    expect(all.indexOf('Vault Presence')).toBeGreaterThan(door);
    for (const k of keys) expect([t.obj(k).x!.state, t.obj(k).x!.broken]).toEqual([2, 1]);
  });
});

describe('the Swarm when nobody is left (14794)', () => {
  it('clock.swarm (14794): the panel says that no Monsters are there, and that Round 8 still counts', () => {
    const plan = makePlan(db, { from: 'skirmish', seed: 7, scenario: 'scn.pale-city-1', mode: 'pve', size: 2, variants: ['auto-setup'] }), t = scene('scn.pale-city-1', { size: 2 }) as Scene;
    t.set((s) => { s.scen.clock = 'clock.swarm'; });
    const of = (s: State) => briefing(db, s, plan, []).clock!;
    expect(of(t.s).short).toMatch(/^Swarm: \d+ of [1-9]\d* Awake$/);
    t.clear(true);
    expect(of(t.s).short).toBe('Swarm: no Monsters');
    expect(of(t.s).text).toBe('No Monster Group is on the battlefield, so there is nobody to wake. Your party still loses if the objective is not complete at the end of Round 8. Nothing holds the Swarm back.');
  });
});
