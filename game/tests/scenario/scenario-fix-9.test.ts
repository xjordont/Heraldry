// What a ninth look at the 36 scenarios found: the panel of the Colossus kept its opening words, an item had the name of whatever gave it, and exhaustion and the Pressure Clocks went without a word.
import { beforeAll, describe, expect, it } from 'vitest';
import type { Db } from '../../src/data/load.ts';
import type { Ev, State } from '../../src/engine/types.ts';
import { briefing } from '../../src/game/brief.ts';
import { makePlan, type Plan } from '../../src/game/plan.ts';
import { brings } from '../../src/game/tasks.ts';
import { SCN } from '../../src/scenarios/registry.ts';
import { nameOf, setDb } from '../../src/ui/book.ts';
import { Log } from '../../src/ui/log.ts';
import { ready, table, type Table } from '../kit.ts';
import { load, scene, type Scene, type SceneOpts } from './kit.ts';

let db: Db;
beforeAll(async () => { db = await ready(); setDb(db); await load(); });
/** What the log says from this event on. */
const told = (t: { ev: Ev[]; s: State }, from = 0): string[] => { const l = new Log({ name: (e) => nameOf(e) }); for (const e of t.ev.slice(from)) l.add(e, t.s); return l.lines.map((x) => x.text); };

describe('the panel of the Cursed Colossus (14126, 14128, 14143)', () => {
  const C5 = 'scn.sun-drowned-5', HEART = 'The Heartstone is extracted';
  const five = (mode: Plan['mode'], size = 2): Scene => scene(C5, { size, mode }).clear() as Scene;
  const part = (t: Scene, id: string): number[] => t.s.map.features.find((f) => f.id === id)!.cells;
  const hurt = (t: Scene, n: number): Scene => { const cs = part(t, 'coll'); t.hurt(t.obj('statue').body!.find((i) => cs.includes(t.s.units[i].sq)) as never, 'A1', n); return t; };
  const cond = (t: Scene, how: 'cond' | 'uncond', c: string): Scene => { t.ops('', [{ op: how, to: '$x', c } as never], { x: t.id('colossus') }); return t; };
  const plans = new Map<string, Plan>();
  /** What the panel says of the Heartstone, and of the damage. Between rivals the first stands with the objective as a whole. */
  const panel = (t: Scene): [string, string] => {
    const mode = t.s.opts.mode as Plan['mode']; if (!plans.has(mode)) plans.set(mode, makePlan(db, { from: 'skirmish', seed: 7, scenario: C5, mode, size: mode === 'pve' ? 2 : 4, variants: ['auto-setup'] }));
    const g = briefing(db, t.s, plans.get(mode)!, []).goals;
    return [(mode === 'pve' ? g.find((x) => x.name === HEART)! : g[0]).text ?? '', g.find((x) => x.name.startsWith('Damage to the Colossus'))!.text ?? ''];
  };
  for (const mode of ['pve', 'pvpve'] as const) {
    it(`mon.cursed-colossus.awaken-protocol (14126): ${mode}, inert it is climbed and wakes, and awake it neither wakes nor is climbed while it stands`, () => {
      const t = five(mode);
      expect(panel(t)[0]).toMatch(/Climb to the chest of the Colossus.*Interact \[2 AP\] to take the Heartstone\. The Colossus then wakes/);
      expect(panel(t)[1]).toBe('Now 0. It wakes after 15 damage.');
      hurt(t, 15);
      const [a, b] = panel(t);
      expect(a).toMatch(/The Colossus is awake.* only while it is Prone, Immobilized, or Stunned\. .*STR Check.*Interact \[2 AP\]/);
      expect(b).toBe('Now 15. The Colossus is awake, and hostile to all.');
      for (const c of ['prone', 'immobilized', 'stunned']) {
        expect(panel(cond(t, 'cond', c))[0], c).toContain('Prone, Immobilized, or Stunned, as it is now.');
        expect(panel(cond(t, 'uncond', c))[0], c).not.toContain('as it is now');
      }
      expect(`${a} ${b}`).not.toMatch(/then wakes|wakes after/);
    });
    it(`mon.cursed-colossus.awaken-protocol (14128): ${mode}, defeated it is not climbed, and the Heartstone that nobody has picked up still costs 2 AP`, () => {
      const t = hurt(five(mode), 15); t.hurt('colossus', 'A1', 999);
      const [a, b] = panel(t);
      expect(a).toMatch(/The Colossus is defeated, and the Heartstone lies on the ground\. Beside it at [A-Z]+\d+: Interact \[2 AP\]/);
      expect(`${a} ${b}`).not.toMatch(/[Cc]limb|wakes/);
      expect(b).toMatch(/The Colossus is defeated\.$/);
      // The act says the same before the AP are spent.
      expect(brings(t.s, t.u('A2'), `interact:${t.obj('heart').id}:${C5}.retrieving-the-heartstone#act.take`)).not.toMatch(/wakes/);
    });
    it(`mon.cursed-colossus.awaken-protocol (14128): ${mode}, once picked up, the Heartstone is carried, dropped, and taken for 1 AP`, () => {
      const t = five(mode), q = part(t, 'colc')[0];
      t.set((s) => { const u = s.units[t.id('A1')]; u.sq = q; u.z = 3; }).start('A1').act(t.way('heart')).end();
      expect(panel(t)[0]).toMatch(/Whoever carries the Heartstone leaves by an edge of the map/);
      expect(panel(t)[0]).not.toMatch(/[Cc]limb|wakes|2 AP/);
      t.fell('A1');
      expect(panel(t)[0]).toMatch(/The Heartstone lies on the ground\. Beside it at [A-Z]+\d+: Interact \[1 AP\]/);
      expect(panel(t)[0]).not.toMatch(/[Cc]limb|wakes|2 AP/);
      // The price is the one that the engine asks.
      if (t.s.over) return;
      t.put('A2', 'heart').start('A2'); const ap = t.u('A2').ap; t.act(t.way('heart'));
      expect(ap - t.u('A2').ap).toBe(1);
    });
  }
});

describe('an item in the log (11206, 11325, 11368, 11608, 11709)', () => {
  const sec = (id: string, o: SceneOpts = {}): Scene => scene(`scn.${id.split('.')[1]}-1`, { size: 2, sec: id, ...o }).clear(true) as Scene;
  for (const [d, name] of [[3, 'Dagger'], [4, 'Spear'], [5, 'Round Shield']] as const) it(`sec.ashlands.scattered-legionnaires-gear (11368): a ${d} is told as a ${name}`, () => {
    const t = sec('sec.ashlands.scattered-legionnaires-gear'); t.put('A1', 'gear1').start('A1'); const n = t.ev.length;
    t.dice([6, d]).act(t.way('gear1'));
    const l = told(t, n).join('\n');
    expect(l).toContain(`${t.u('A1').name} gains **${name}**`);
    expect(l).not.toMatch(/gains \*\*Scattered/);
  });
  const say = (e: object): string => { const t = scene('scn.ashlands-1', { size: 2 }) as Scene, l = new Log({ name: (x) => nameOf(x) }); l.add({ t: 'item', u: t.id('A1'), n: 1, ...e } as never, t.s); return (l.lines[0]?.text ?? '').replace(t.u('A1').name, 'X'); };
  it('sec.ashlands.sealed-sarcophagus-chamber (11325): the event carries the quality, and the log names it and what gave it', () => {
    const t = scene('scn.ashlands-1', { size: 2 }) as Scene, n = t.ev.length;
    t.ops('A1', [{ op: 'item', to: 'self', e: 'wpn.dagger', qual: ['qual.w.silvered'] }]);
    expect(t.ev.slice(n).find((e) => e.t === 'item')).toMatchObject({ k: 'gained', e: 'wpn.dagger', qual: ['qual.w.silvered'] });
    expect(say({ k: 'gained', e: 'wpn.dagger', qual: ['qual.w.silvered'], ent: 'sec.ashlands.sealed-sarcophagus-chamber' })).toBe('X gains **Silvered Dagger**: Sealed Sarcophagus Chamber.');
  });
  it('bg.alchemist and tal.rogue.pickpocket: the potion is gained, and not the background, and what is stolen is lost by its name', () => {
    expect(say({ k: 'gained', e: 'pot.t1.healing-potion', ent: 'bg.alchemist' })).toBe('X gains **Healing Potion**: Alchemist.');
    expect(say({ k: 'used', e: 'pot.t1.healing-potion', ent: 'tal.rogue.pickpocket' })).toBe('X loses **Healing Potion**.');
    expect(say({ k: 'used', e: 'gear.bell', ent: 'gear.bell' })).toBe(`X uses **${nameOf('gear.bell')}**.`);
  });
});

describe('Unbearable Sun and Heat (11990)', () => {
  const HEAT = 'wea.sun-drowned.unbearable-sun-and-heat';
  const tired = (x: object = {}): Table => {
    const t = table({ rows: ['A..............B'], who: { A: { plain: [0, 0, 0, 0], ...x }, B: { plain: [0, 0, 0, 0], side: 1 } } as never } as never);
    t.set((s) => { for (const r of SCN.weathers.get(HEAT)!.rules ?? []) s.global.push({ r, id: 900 + s.global.length, own: -1, wx: 1 }); }).run((g) => g.fire('battleStart', { u: -1 }));
    return t.round().say('yes').start('A').move(3, 0).move(6, 0).end();
  };
  it('wea.sun-drowned.unbearable-sun-and-heat (11990): the log names the Weather as the cause of the lost HP', () => {
    const t = tired();
    expect(t.u('A').hp).toBe(19);
    expect(told(t as never).join('\n')).toContain('loses 1 HP to **Unbearable Sun and Heat** and falls from 20 HP to 19 HP.');
  });
  it('wea.sun-drowned.unbearable-sun-and-heat (11990, 2434): it is a loss from weather, so a Nomad suffers 1 less', () => {
    expect(tired({ rules: ['bg.nomad'] }).u('A').hp).toBe(20);
  });
  it('a loss by a rule that is no entry of the book has the name of that rule', () => {
    const t = tired(), l = new Log({ name: (x) => nameOf(x) });
    l.add({ t: 'hploss', u: t.id('A'), n: 1, was: 5, now: 4, kind: 'loss', ent: 'fx.sec-mire.leeches', why: 'Attached Swamp Leeches' } as never, t.s);
    expect(l.lines[0].text).toContain('loses 1 HP to **Attached Swamp Leeches**');
  });
});

describe('the Pressure Clocks in the log (14794, 14795, 14796)', () => {
  it('clock.ritual (14795): each advance is told, and so is a Hero who calms it', () => {
    const t = scene('scn.ashlands-6', { size: 4 }).clear(true) as Scene, n = t.ev.length;
    t.until(3);
    expect(told(t, n).filter((x) => /Pressure Ritual/.test(x))).toEqual(['The Pressure Ritual advances to 1 of 6.', 'The Pressure Ritual advances to 2 of 6.']);
    const calm = (): string => { const k = t.ev.length; t.put('A1', 'pressure-ritual').set((s) => { const u = s.units[t.id('A1')]; u.ap = u.apMax; u.acted = false; }).start('A1').say('INT').dice([20, 20]).act(t.way('pressure-ritual')); const l = told(t, k).join('\n'); t.end(); return l; };
    expect(calm()).toMatch(/They succeed.*The Pressure Ritual goes back to 1 of 6\./);
    t.set((s) => { s.scen.ritual = 0; });
    expect(calm()).toMatch(/The Pressure Ritual stays at 0 of 6\./);
  });
  it('clock.pursuit (14796): each rise is told with what it does', () => {
    const t = scene('scn.ashlands-1', { size: 2 }).clear(true) as Scene; t.set((s) => { s.round = 5; s.scen.pursuit = 1; s.scen.clock = 'clock.pursuit'; });
    const n = t.ev.length; t.ops('', [{ op: 'custom', fn: 'clockPursuit' }]);
    expect(told(t, n)).toEqual(['The Pursuit rises to 2: the first attack of each enemy each round that damages a target deals 2 more damage.']);
  });
  it('clock.swarm (14794): the Group that gains the bonus is named', () => {
    const t = scene('scn.sun-drowned-5', { size: 2 }) as Scene; t.set((s) => { s.round = 4; for (const g of s.groups) g.awake = true; });
    const n = t.ev.length; t.ops('', [{ op: 'custom', fn: 'clockSwarm' }]);
    const g = t.s.groups[(t.s.scen.swarmed as number[])[0] - 1], l = told(t, n).join('\n');
    expect(l).toMatch(/The Swarm spurs on .+: from now on, the first attack of this Monster Group each round that damages a target deals 1 more damage\./);
    for (const i of g.units) expect(l).toContain(t.s.units[i].name);
  });
});
