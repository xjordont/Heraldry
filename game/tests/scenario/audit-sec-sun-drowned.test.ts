// The independent audit of the Sun-Drowned Secondary Objectives (11686-11800). Every expected value is worked out from the text: the unit is 2 + (4 x APL), so 6 at APL 1.
import { beforeAll, describe, expect, it } from 'vitest';
import { everySize, load, scene, type Scene, type SceneOpts } from './kit.ts';
import { grid } from '../../src/engine/geom.ts';
import { TAG } from '../../src/engine/types.ts';
import { secondaryDone } from '../../src/scenarios/judge.ts';
import { SCN } from '../../src/scenarios/registry.ts';

const S = 'scn.greenmark-1', ID = (k: string): string => `sec.sun-drowned.${k}`, FX = (k: string): string => `fx.sec-sun-drowned.${k}`;
const GEYSER = ID('sudden-sand-geyser-eruption'), OASIS = ID('shimmering-oasis-contested'), NEST = ID('giant-scorpions-guarded-nest'), PLATE = ID('ancient-tomb-entrance-hazard');
const STONE = ID('sunstone-monoliths-blessing-curse'), CARAVAN = ID('lost-caravans-secure-strongbox'), CURSE = ID('curse-of-the-desiccated-king'), AMBUSH = ID('constrictor-ambush');
const DUNE = ID('collapsing-dune-hazard'), CAIRNS = ID('nomads-hidden-water-stash'), VULTURE = ID('vultures-eye-on-the-fallen'), SCAR = ID('scorched-earth-scar');
const TOMB = ID('tomb-dead-awakening'), WHISPERS = ID('whispering-winds-of-prophecy'), BLOOM = ID('desert-bloom-oasis-fleeting'), CRAWLER = ID('abandoned-smugglers-sandcrawler');
const GLYPH = ID('glyph-of-the-burning-sun'), WIND = ID('thirsting-wind-predators-emergence'), MAP = ID('treasure-map-piece-desert-ruin'), MIRROR = ID('the-solar-reflector-array');
beforeAll(async () => { await load('scn-greenmark-1', 'scn-sun-drowned-3', 'sec-sun-drowned'); });

type Die = [number, number];
const go = (sec: string, o: SceneOpts = {}): Scene => scene(S, { size: 2, sec, ...o }).clear(true);
const lines = (t: Scene, side: number): { n: number; ent?: string; kind?: string; why: string }[] => (t.s.parties[side]?.coins ?? []) as never;
const paid = (t: Scene, id: string, side = 0): number => lines(t, side).filter((c) => c.ent === id).reduce((n, c) => n + c.n, 0);
const cv = (t: Scene, side = 0): number => lines(t, side).filter((c) => c.kind === 'cv').reduce((n, c) => n + c.n, 0);
const conds = (t: Scene, who: string | number): string[] => t.u(who).cond.map((c) => c.c);
const has = (t: Scene, who: string | number, r: string): boolean => t.u(who).rules.some((x) => x.r === r);
const of = (t: Scene, m: string) => t.s.units.filter((u) => u.key === m && u.at === 'in');
const use = (t: Scene, who: string, key: string, how: string, ...dice: Die[]): Scene => { if (!(t.s.ask?.point === 'act' && t.s.ask.u === t.id(who))) { t.put(who, key); t.start(who); } t.dice(...dice); t.act(t.way(key, how)); return t.free(); };
const round = (t: Scene, n: number): Scene => t.set((s) => { s.round = n; }).fire('roundStart');
const goals = (t: Scene, id: string, side: 0 | 1 = 0) => SCN.secondaries.get(id)!.goals!(t.j, side);
/** No armour and no ancestry or background, so that the damage named by a text is the damage taken. */
const bare = (t: Scene, ...who: string[]): Scene => t.set((s) => { for (const w of who) { const u = s.units[t.id(w)]; u.items = u.items.filter((x) => x.slot !== 'chest'); u.rules = u.rules.filter((x) => !x.r.startsWith('bg.') && !x.r.startsWith('anc.')); } });
/** Bare ground everywhere, so that distances alone decide. */
const flat = (t: Scene): Scene => t.set((s) => { const m = s.map as unknown as Record<string, { fill?: (n: number) => unknown; slice?: () => { fill: (n: number) => unknown } }>; for (const k of ['type', 'tags']) if (m[k]?.slice) (s.map as unknown as Record<string, unknown>)[k] = m[k].slice!().fill(0); s.map.features = s.map.features.map((f) => ({ ...f, cells: [] })); (s.map as unknown as { feat: Int16Array }).feat = new Int16Array(s.map.w * s.map.h).fill(-1); (s as unknown as { terrKey: string }).terrKey += '~flat'; });
const exactly = (t: Scene, who: string | number, q: number): Scene => t.set((s) => { const u = s.units[t.id(who as string)]; u.sq = q; u.at = 'in'; });
/** A Goblin with the HP that the test wants, worth its CV. */
const goblin = (t: Scene, q: number, hp = 40): number => { t.ops('', [{ op: 'arrive', key: 'x', units: [{ m: 'mon.goblin' }], at: 'centre', within: 9, cv: true }]); const m = of(t, 'mon.goblin').at(-1)!; exactly(t, m.id, q); t.set((s) => { s.units[m.id].hp = hp; }); return m.id; };
const mid = (t: Scene): number => (t.s.map.h >> 1) * t.s.map.w + (t.s.map.w >> 1);
const shift = (t: Scene, key: string, q: number): Scene => t.set((s) => { const o = s.objs.find((x) => x.key === key)!, d = q - o.sq; o.sq = q; if (o.cells) o.cells = o.cells.map((c) => c + d); });

describe('1-5', () => {
  it(`sec.sun-drowned.sudden-sand-geyser-eruption (11690): 2" away is within 2", 2 1/2" is not; a Monster fails without a roll; the ground is Difficult only after the eruption`, () => {
    const t = flat(go(GEYSER, { mode: 'pvpve' }));
    round(t, 2);
    const v = mid(t), w = t.s.map.w;
    shift(t, 'vent', v);
    exactly(t, 'A1', v + 2); exactly(t, 'A2', v + 2 + w); exactly(t, 'B1', 0); exactly(t, 'B2', 1);
    const m = goblin(t, v - 2 * w);
    expect(grid(t.s).tags[v + 1] & TAG.difficult).toBe(0);
    t.dice([20, 1], [3, 3], [3, 2]).fire('monsterPhaseStart').free();
    expect([t.u('A1').sq, conds(t, 'A1').includes('blinded')]).toEqual([v + 5, true]);
    expect([t.u('A2').sq, conds(t, 'A2').includes('blinded')]).toEqual([v + 2 + w, false]);
    expect([t.s.units[m].sq, conds(t, m).includes('blinded')]).toEqual([v - 4 * w, true]);
    expect([!!(grid(t.s).tags[v + 2] & TAG.difficult), !!(grid(t.s).tags[v + 3] & TAG.difficult)]).toEqual([true, false]);
  });
  it(`sec.sun-drowned.sudden-sand-geyser-eruption (11688): the rival is shown the vent once it has erupted`, () => {
    const t = round(go(GEYSER, { mode: 'pvpve' }), 2).fire('monsterPhaseStart');
    expect(goals(t, GEYSER, 1)).toHaveLength(1);
  });
  it(`sec.sun-drowned.shimmering-oasis-contested (11693, 11694): the water can be entered; the Drink heals no more than the maximum; 2" away is too far`, () => {
    const t = go(OASIS);
    exactly(t, 'A1', t.obj('oasis').cells![0]).set((s) => { const u = s.units[t.id('A1')]; u.hp -= 1; });
    const max = t.u('A1').hp + 1;
    expect(t.obj('oasis').x!.pass).toBe(true);
    use(t, 'A1', 'oasis', 'drink', [4, 4]);
    expect(t.u('A1').hp).toBe(max);
    t.end();
    const cs = t.obj('oasis').cells!;
    exactly(t, 'A2', cs[0] - 2).start('A2');
    expect(t.no(t.way('oasis', 'drink'))).not.toBeNull();
  });
  it(`sec.sun-drowned.giant-scorpions-guarded-nest (11702, 11703, R-230): 3" away the Scorpion still guards, 4" away it is lured off; a Scorpion at 0 HP guards nothing, and pays its CV`, () => {
    const t = flat(scene(S, { size: 2, sec: NEST }).clear());
    const m = of(t, 'mon.giant-scorpion')[0], v = mid(t);
    t.set((s) => { for (const u of s.units) if (u.kind === 'monster' && u.id !== m.id) u.at = 'gone'; });
    shift(t, 'nest', v);
    exactly(t, 'A1', v - 1).start('A1');
    exactly(t, m.id, v + 3);
    expect(t.no(t.way('nest', 'search'))).not.toBeNull();
    exactly(t, m.id, v + 4);
    expect(t.no(t.way('nest', 'search'))).toBeNull();
    exactly(t, m.id, v + 1);
    t.hurt(m.id as never, 'A1', 999);
    expect([t.no(t.way('nest', 'search')), cv(t)]).toEqual([null, m.mon!.cv]);
  });
  it(`sec.sun-drowned.giant-scorpions-guarded-nest (11701): the target makes the STR Check, and one who passes loses no AP, but is Poisoned all the same`, () => {
    const t = go(NEST, { mode: 'pvpve', rec: { A1: { items: [{ e: 'wpn.longsword', q: 1, slot: 'main' } as never] } } });
    bare(t, 'B1').ops('A1', [{ op: 'grant', to: 'self', until: 'adventure', rule: FX('venom-bottle') }]);
    t.put('A1', 'centre').put('B1', 'A1').start('A1');
    t.act(`ability:${FX('venom-bottle')}#act.apply`, { o: [t.u('A1').items.findIndex((x) => x.slot === 'main' || x.slot === 'both')] });
    t.dice([8, 5], [20, 20]).act('attack:0', 'B1').free();
    expect(conds(t, 'B1')).toContain('poisoned');
    t.end().start('B1');
    expect(t.u('B1').ap).toBe(t.u('B1').apMax);
  });
  it(`sec.sun-drowned.ancient-tomb-entrance-hazard (11710): any combatant sets it off, also one who is Pushed onto it; a neutralized plate harms nobody`, () => {
    for (const safe of [false, true]) {
      const t = flat(go(PLATE)), q = mid(t);
      shift(t, 'plate', q);
      const m = goblin(t, q + 1);
      if (safe) t.set((s) => { s.objs.find((o) => o.key === 'plate')!.x!.safe = 1; });
      exactly(t, 'A1', q + 2);
      if (!safe) t.dice([10, 6]);
      t.ops('A1', [{ op: 'push', to: '$x', d: 1 }], { x: m }).free();
      expect([t.s.units[m].sq, t.s.units[m].hp < 40]).toEqual([q, !safe]);
    }
  });
  it(`sec.sun-drowned.ancient-tomb-entrance-hazard (11707): the rival is shown the plate until it is neutralized`, () => {
    const t = go(PLATE);
    expect(goals(t, PLATE)).toHaveLength(1);
    use(t, 'A1', 'plate', 'spot', [20, 18]); use(t, 'A1', 'plate', 'disarm', [20, 18]);
    expect(goals(t, PLATE)).toHaveLength(0);
  });
  it(`sec.sun-drowned.sunstone-monoliths-blessing-curse (11718): a failed attempt is one of the three, and is that Hero's only one`, () => {
    const t = go(STONE, { mode: 'pvpve' });
    use(t, 'A1', 'monolith', 'touch', [20, 2]);
    expect(t.no(t.way('monolith', 'touch'))).not.toBeNull(); t.end();
    use(t, 'B1', 'monolith', 'touch', [20, 2]); t.end();
    use(t, 'A2', 'monolith', 'touch', [20, 2]); t.end();
    t.put('B2', 'monolith').start('B2');
    expect([t.no(t.way('monolith', 'touch')) !== null, paid(t, STONE, 0), paid(t, STONE, 1)]).toEqual([true, 0, 0]);
  });
  it(`sec.sun-drowned.sunstone-monoliths-blessing-curse (11715): "one weapon carried by that Hero": a weapon in the pack can be chosen; without any weapon the Coins are still gained`, () => {
    const t = go(STONE, { rec: { A1: { items: [{ e: 'wpn.longsword', q: 1, slot: 'main' }, { e: 'wpn.dagger', q: 1 }] as never } } });
    t.say('Dagger');
    use(t, 'A1', 'monolith', 'touch', [20, 18]);
    const r = t.u('A1').rules.find((x) => JSON.stringify(x).includes('monolith')) as { item?: number } | undefined;
    expect(r).toBeDefined();
    expect(t.u('A1').items.find((x, i) => x.e === 'wpn.dagger' && JSON.stringify(r).includes(String(i)))).toBeDefined();
    const n = go(STONE, { rec: { A1: { items: [] } } }).set((s) => { s.units[0].items = []; });
    use(n, 'A1', 'monolith', 'touch', [20, 18]);
    expect(paid(n, STONE)).toBe(6);
  });
});

describe('6-10', () => {
  it(`sec.sun-drowned.lost-caravans-secure-strongbox (11721): the wreck is Cover and Difficult Terrain that can be entered`, () => {
    const t = go(CARAVAN), g = grid(t.s);
    for (const q of t.obj('caravan').cells!) expect([g.type[q], !!(g.tags[q] & TAG.difficult)]).toEqual([1, true]);
    expect(t.obj('caravan').x!.pass).toBe(true);
  });
  it(`sec.sun-drowned.lost-caravans-secure-strongbox (11724): deep sand is sand; the Veil brings the Hide distance to 0", and gives up its other use`, () => {
    const t = scene('scn.sun-drowned-3', { size: 2, sec: CARAVAN, seed: 3 }).clear(true);
    const f = t.s.map.features.find((x) => x.art === 'sand')!;
    expect(f).toBeDefined();
    t.ops('A1', [{ op: 'grant', to: 'self', until: 'adventure', rule: FX('desert-veil') }]);
    exactly(t, 'A1', f.cells[0]).start('A1');
    t.act(`ability:${FX('desert-veil')}#act.hide`);
    expect(has(t, 'A1', FX('desert-veil'))).toBe(false);
  });
  it(`sec.sun-drowned.curse-of-the-desiccated-king (11728): a Knocked Out Hero has survived, and the party that is paid is that of the Hero, whoever won`, () => {
    const t = go(CURSE, { mode: 'pvpve' }), key = (t.s.scen as { sdCursed: string }).sdCursed;
    t.put('B1', key).start('B1').act(t.way(key, 'open')).end();
    t.fell('B1');
    t.run((g) => g.fire('battleEnd', { u: -1, e: { winner: 0, won: 1 } }));
    expect([paid(t, CURSE, 0), paid(t, CURSE, 1)]).toEqual([0, 30]);
  });
  const sprung = (t: Scene): { q: number } => { const o = t.s.objs.find((x) => x.x?.sec === AMBUSH && x.secret === 'true')!; return { q: o.cells![0] }; };
  it(`sec.sun-drowned.constrictor-ambush (11734): a Monster in the area sets nothing off; a Hero who is Pushed into it does`, () => {
    const t = flat(go(AMBUSH)), { q } = sprung(t), d = q % t.s.map.w > 3 ? -1 : 3;
    goblin(t, q + 1);
    t.ops('', [{ op: 'arrive', key: 'y', units: [{ m: 'mon.goblin' }], at: 'centre', within: 9 }]);
    expect(of(t, 'mon.giant-scorpion')).toHaveLength(0);
    exactly(t, 'A1', q + d);
    t.ops('A2', [{ op: 'push', to: '$x', d: 1, dir: String(d < 0 ? 3 : 7) }], { x: t.id('A1') });
    expect(of(t, 'mon.giant-scorpion')).toHaveLength(1);
  });
  it(`sec.sun-drowned.constrictor-ambush (11734): the Advantage is for the first attack, not for other damage that comes before it`, () => {
    const t = go(AMBUSH), { q } = sprung(t);
    t.put('A1', q).run((g) => g.fire('battleStart', { u: -1 }));
    const m = of(t, 'mon.giant-scorpion')[0], n = t.ev.length;
    t.set((s) => { s.units[t.id('A1')].hp = 99; s.units[t.id('A2')].hp = 99; });
    t.ops(m.id as never, [{ op: 'damage', to: '$x', roll: '1d6', type: 'fire' }], { x: t.id('A2') });
    t.start(m.id as never);
    const r = t.ev.slice(n).filter((e) => e.t === 'damage.roll') as unknown as { adv: unknown[] }[];
    expect([r[0].adv.length > 0, r[1].adv.length > 0]).toEqual([false, true]);
  });
  it(`sec.sun-drowned.collapsing-dune-hazard (11738): everybody on the dune makes the Check, a Monster fails it; whoever brought it down has defeated the Monster, and not whoever stands first in the list`, () => {
    const t = go(DUNE, { mode: 'pvpve' }), cs = t.obj('dune').cells!;
    bare(t, 'A1', 'B1');
    exactly(t, 'A1', cs[0]); exactly(t, 'B1', cs[1]); exactly(t, 'A2', 0); exactly(t, 'B2', 1);
    const m = goblin(t, cs[2], 1), worth = t.s.units[m].mon!.cv;
    t.set((s) => { s.units[t.id('A1')].hp = 20; s.units[t.id('B1')].hp = 20; });
    t.start('B1').end();
    expect([t.s.scen.sdFallen, t.s.units[m].hp, cv(t, 0), cv(t, 1)]).toEqual([1, 0, 0, worth]);
    expect(!!(grid(t.s).tags[cs[0]] & TAG.difficult)).toBe(true);
  });
  it(`sec.sun-drowned.nomads-hidden-water-stash (11743): the Waterskins stay with the one who found them, a blank Cairn's Monster is worth no CV, and the third Cairn can still be dismantled`, () => {
    const t = go(CAIRNS, { mode: 'pvpve' });
    const l = t.s.objs.filter((o) => o.x?.sec === CAIRNS), water = l.find((o) => o.secret === 'water')!, blank = l.filter((o) => o.secret === 'blank');
    use(t, 'B1', water.key, 'dismantle', [20, 18], [2, 1]); t.end();
    expect(t.u('B1').items.filter((x) => x.e === 'gear.waterskin').reduce((n, x) => n + x.q, 0)).toBeGreaterThanOrEqual(1);
    use(t, 'A1', blank[0].key, 'dismantle', [20, 18], [3, 2]);
    const m = of(t, 'mon.giant-scorpion')[0];
    expect([m.mon!.noCv, t.s.groups[m.group - 1].awake]).toEqual([true, true]);
    t.end();
    use(t, 'A2', blank[1].key, 'dismantle', [20, 18], [3, 3]);
    expect(paid(t, CAIRNS, 0)).toBe(3);
  });
});

describe('11-20', () => {
  it(`sec.sun-drowned.vultures-eye-on-the-fallen (11748): the party of the fallen Hero pays, and nothing more is lost in later Party Phases`, () => {
    const t = go(VULTURE, { mode: 'pvpve' });
    t.dice([20, 5]).put('B1', 'centre').fell('B1').free().put('A1', 'B1');
    t.fire('partyPhaseStart').fire('partyPhaseEnd').fire('partyPhaseStart').fire('partyPhaseEnd');
    expect([paid(t, VULTURE, 0), paid(t, VULTURE, 1)]).toEqual([0, -12]);
  });
  it(`sec.sun-drowned.vultures-eye-on-the-fallen (11748, 5.8.1): a Hero whom an Injury brings back at once has not remained Knocked Out: no Flock yet, and the next to fall draws it`, () => {
    const t = go(VULTURE);
    t.put('A1', 'centre').dice([20, 17]).ops('', [{ op: 'lose', to: '$x', roll: '999', sure: true }], { x: t.id('A1') });
    expect([t.u('A1').hp, has(t, 'A1', FX('flock'))]).toEqual([1, false]);
    t.dice([20, 5]).ops('', [{ op: 'lose', to: '$x', roll: '999', sure: true }], { x: t.id('A2') });
    expect([t.u('A2').hp, has(t, 'A2', FX('flock'))]).toEqual([0, true]);
  });
  it(`sec.sun-drowned.scorched-earth-scar (11751): the scorched ground stays when the Heart is taken, and reaches 3"`, () => {
    const t = flat(go(SCAR)), z = t.s.zones.find((x) => JSON.stringify(x).includes('Scorched'))!, h = t.obj('heart').sq;
    expect(z).toBeDefined();
    use(t, 'A1', 'heart', 'claim', [20, 18]);
    t.end();
    const d = h % t.s.map.w > t.s.map.w / 2 ? -1 : 1;
    bare(t, 'A2');
    for (const [k, n] of [[3, 1], [4, 0]]) { exactly(t, 'A2', h + k * d); const hp = t.u('A2').hp; t.start('A2').end(); expect(hp - t.u('A2').hp).toBe(n); }
  });
  it(`sec.sun-drowned.scorched-earth-scar (11752, 11023): a Heart that is dropped is picked up again for 1 AP, without another Check`, () => {
    const t = go(SCAR);
    use(t, 'A1', 'heart', 'claim', [20, 18]);
    t.end().fell('A1');
    expect(t.obj('heart').held).toBe(-1);
    t.put('A2', 'heart').start('A2');
    expect((t.obj('heart').acts ?? []).filter((x) => t.no(`interact:${t.obj('heart').id}:${x}`) === null)).toEqual(['core.carry#act.take']);
  });
  it(`sec.sun-drowned.scorched-earth-scar (11753): the rival wants the Heart claimed, and then picked up where it was dropped`, () => {
    const t = go(SCAR);
    expect(goals(t, SCAR)).toMatchObject([{ k: 'use' }]);
    use(t, 'A1', 'heart', 'claim', [20, 18]);
    expect(goals(t, SCAR)).toEqual([]);
    t.end().fell('A1');
    expect(goals(t, SCAR)).toMatchObject([{ k: 'carry', worth: 24 }]);
  });
  it(`sec.sun-drowned.tomb-dead-awakening (11760): the Tomb Dead are placed within the Sealed Tomb`, () => {
    for (const lvl of [1, 3]) {
      const t = go(TOMB, { lvl }), cs = t.obj('tomb').cells!;
      use(t, 'A1', 'tomb', 'search', [20, 2]);
      const l = of(t, lvl === 1 ? 'mon.skeleton-warrior' : 'mon.mummy');
      expect(l).toHaveLength(lvl === 1 ? 2 : 1);
      for (const m of l) expect(cs).toContain(m.sq);
      const cvs = l.reduce((n, m) => n + m.mon!.cv, 0);
      for (const m of l) t.hurt(m.id as never, 'A1', 999);
      expect(cv(t)).toBe(cvs);
    }
  });
  it(`sec.sun-drowned.whispering-winds-of-prophecy (11764, 11765): the party chooses which Hero hears the whispers`, () => {
    const t = go(WHISPERS);
    t.say('A2'); round(t, 2);
    expect([has(t, 'A1', FX('prophecy')), has(t, 'A2', FX('prophecy'))]).toEqual([false, true]);
  });
  it(`sec.sun-drowned.desert-bloom-oasis-fleeting (11770): the Coins go to the party of the last Drink, whoever had the first`, () => {
    const t = round(go(BLOOM, { mode: 'pvpve' }), 3);
    use(t, 'A1', 'bloom', 'drink', [8, 1]); t.end();
    use(t, 'B1', 'bloom', 'drink', [8, 1]);
    expect([paid(t, BLOOM, 0), paid(t, BLOOM, 1)]).toEqual([0, 12]);
  });
  it(`sec.sun-drowned.abandoned-smugglers-sandcrawler (11774, 11777): Impassable Terrain, and its Scorpions are Awake and worth no CV`, () => {
    const t = go(CRAWLER), g = grid(t.s);
    for (const q of t.obj('crawler').cells!) expect(g.type[q]).toBe(2);
    for (let seed = 1; seed < 40; seed++) {
      const x = go(CRAWLER, { seed });
      x.put('A1', 'crawler').start('A1').set((s) => { s.units[x.id('A1')].ab = [0, 0, 60, 0] as never; });
      x.act(x.way('crawler', 'search'));
      const l = of(x, 'mon.giant-scorpion');
      if (!l.length) continue;
      for (const m of l) expect([m.mon!.noCv, x.s.groups[m.group - 1].awake, x.gap(m.sq, 'crawler') <= 3]).toEqual([true, true, true]);
      return;
    }
    throw new Error('never a 1');
  });
  it(`sec.sun-drowned.glyph-of-the-burning-sun (11783): a diagonal neighbour is 1 1/2" away and sets nothing off; a Monster sets it off, and the burst takes in those 3" away and nobody at 4"`, () => {
    const t = flat(go(GLYPH, { mode: 'pvpve' })), q = mid(t), w = t.s.map.w;
    bare(t, 'A1', 'A2', 'B1', 'B2');
    shift(t, 'glyph', q);
    exactly(t, 'A1', q - 3); exactly(t, 'A2', q - 4); exactly(t, 'B1', q + 3 * w); exactly(t, 'B2', 0);
    const m = goblin(t, q + 2 + w);
    const push = (dir: number): Scene => t.ops('', [{ op: 'push', to: '$x', d: 1, dir } as never], { x: m });
    push(7);
    expect([t.s.units[m].sq, t.obj('glyph').x!.spent ?? 0]).toEqual([q + 1 + w, 0]);
    push(1);
    expect([t.s.units[m].sq, t.obj('glyph').x!.spent, conds(t, m).includes('weakened'), conds(t, 'A2').includes('weakened')]).toEqual([q + 1, 1, true, false]);
    expect(goals(t, GLYPH)).toHaveLength(0);
  });
  it(`sec.sun-drowned.glyph-of-the-burning-sun (11781): the rival is shown the glyph`, () => { expect(goals(go(GLYPH), GLYPH)).toHaveLength(1); });
  it(`sec.sun-drowned.thirsting-wind-predators-emergence (11787): the Core is carried out for 3 x the unit, and the Predator pays its CV`, () => {
    const t = go(WIND);
    t.put('A1', 'centre').ops('A1', [{ op: 'tally', key: 'sundrink' }]);
    const m = of(t, 'mon.imp')[0], worth = m.mon!.cv;
    t.say('A1').hurt(m.id as never, 'A1', 999);
    expect([cv(t), t.obj('core').x!.sec]).toEqual([worth, WIND]);
    t.leave('A1');
    expect(lines(t, 0).filter((c) => c.n === 18)).toHaveLength(1);
  });
  it(`sec.sun-drowned.thirsting-wind-predators-emergence (11787): the rival wants the Core that lies on the ground`, () => {
    const t = go(WIND);
    t.put('A1', 'centre').ops('A1', [{ op: 'tally', key: 'sundrink' }]);
    t.say('A1').hurt(of(t, 'mon.imp')[0].id as never, 'A1', 999);
    t.fell('A1');
    expect([t.obj('core').held, goals(t, WIND)]).toMatchObject([-1, [{ k: 'carry', worth: 18 }]]);
  });
  it(`sec.sun-drowned.treasure-map-piece-desert-ruin (11791, 11793): the Piece is paid once, and beside the contents of the Chest`, () => {
    const t = go(MAP), key = (t.s.scen as { sdMapChest: string }).sdMapChest;
    t.put('A1', key).start('A1').act(t.way(key, 'open')).end();
    // In solo play Treasure is carried out (3456), so the Coins come with the bearer.
    expect([paid(t, MAP), t.obj(key).gone, secondaryDone(t.s, MAP)]).toEqual([0, true, true]);
    t.leave('A1');
    expect(paid(t, MAP)).toBe(30);
  });
  it(`sec.sun-drowned.the-solar-reflector-array (11798, 11800): a beam that is aimed elsewhere opens nothing, and burns ally and Monster alike, 12" away and no farther`, () => {
    const t = flat(go(MIRROR)), r = t.obj('reflector').sq, v = t.obj('vault').sq, w = t.s.map.w;
    const [d] = [1, -1, w, -w].filter((x) => Math.sign(v % w - r % w) !== (Math.abs(x) === 1 ? x : 0) || Math.sign(Math.floor(v / w) - Math.floor(r / w)) !== (Math.abs(x) === 1 ? 0 : Math.sign(x)));
    bare(t, 'A2');
    exactly(t, 'A1', r - d).start('A1');
    exactly(t, 'A2', r + 11 * d);
    const m = goblin(t, r + 13 * d), hp = t.u('A2').hp;
    t.dice([20, 18], [20, 2], [6, 4]).say(String(r + 12 * d)).act(t.way('reflector', 'focus')).free();
    expect([hp - t.u('A2').hp, t.s.units[m].hp, paid(t, MIRROR), t.obj('vault').name]).toEqual([4, 40, 0, 'Sealed Vault']);
  });
});
describe('random games', () => { everySize('scn.sun-drowned-3', { seeds: 1, sizes: [2], variants: [`sec:${TOMB}`, `sec:${SCAR}`] }); });
