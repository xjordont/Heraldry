// The independent audit of the Sun-Drowned Secondary Objectives (11686-11800). Every expected value is worked out from the text: the unit is 2 + (4 x APL), so 6 at APL 1.
import { beforeAll, describe, expect, it } from 'vitest';
import { everySize, load, scene, type Scene, type SceneOpts } from './kit.ts';
import { grid } from '../../src/engine/geom.ts';
import { C } from '../../src/engine/index.ts';
import { placeAt } from '../../src/engine/place.ts';
import { TAG } from '../../src/engine/types.ts';
import { secondaryDone } from '../../src/scenarios/judge.ts';
import { SCN } from '../../src/scenarios/registry.ts';

const S = 'scn.greenmark-1', ID = (k: string): string => `sec.sun-drowned.${k}`, FX = (k: string): string => `fx.sec-sun-drowned.${k}`;
const GEYSER = ID('sudden-sand-geyser-eruption'), OASIS = ID('shimmering-oasis-contested'), NEST = ID('giant-scorpions-guarded-nest'), PLATE = ID('ancient-tomb-entrance-hazard');
const STONE = ID('sunstone-monoliths-blessing-curse'), CARAVAN = ID('lost-caravans-secure-strongbox'), CURSE = ID('curse-of-the-desiccated-king'), AMBUSH = ID('constrictor-ambush');
const DUNE = ID('collapsing-dune-hazard'), CAIRNS = ID('nomads-hidden-water-stash'), VULTURE = ID('vultures-eye-on-the-fallen'), SCAR = ID('scorched-earth-scar');
const TOMB = ID('tomb-dead-awakening'), WHISPERS = ID('whispering-winds-of-prophecy'), BLOOM = ID('desert-bloom-oasis-fleeting'), CRAWLER = ID('abandoned-smugglers-sandcrawler');
const GLYPH = ID('glyph-of-the-burning-sun'), WIND = ID('thirsting-wind-predators-emergence'), MAP = ID('treasure-map-piece-desert-ruin'), MIRROR = ID('the-solar-reflector-array');
beforeAll(async () => { await load('scn-greenmark-1', 'scn-sun-drowned-3', 'sec-sun-drowned', 'camp-crew'); if (!C.rules.has('rule.11-1-5.recover-gear')) C.addRule('rule.11-1-5.recover-gear', 'Recover gear', { name: 'Recover gear' }); });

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
  it(`sec.sun-drowned.sudden-sand-geyser-eruption (11690): 2" away is within 2", 2 1/2" is not; a Monster passes without a roll (529); the ground is Difficult only after the eruption`, () => {
    const t = flat(go(GEYSER, { mode: 'pvpve' }));
    round(t, 2);
    const v = mid(t), w = t.s.map.w;
    shift(t, 'vent', v);
    exactly(t, 'A1', v + 2); exactly(t, 'A2', v + 2 + w); exactly(t, 'B1', 0); exactly(t, 'B2', 1);
    const m = goblin(t, v - 2 * w);
    expect(grid(t.s).tags[v + 1] & TAG.difficult).toBe(0);
    // 529 and R-333: a Monster succeeds on the Check of the vent, and stays.
    t.dice([20, 1], [3, 3]).fire('monsterPhaseStart').free();
    expect([t.u('A1').sq, conds(t, 'A1').includes('blinded')]).toEqual([v + 5, true]);
    expect([t.u('A2').sq, conds(t, 'A2').includes('blinded')]).toEqual([v + 2 + w, false]);
    expect([t.s.units[m].sq, conds(t, m).includes('blinded')]).toEqual([v - 2 * w, false]);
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
      t.ops('A1', [{ op: 'push', to: '$x', d: 1 }], { x: m }).free();
      // 529 and R-333: a Monster succeeds on the Check of the plate, and suffers nothing, but the blade has swung.
      expect([t.s.units[m].sq, t.s.units[m].hp, t.obj('plate').x!.sprung ?? 0]).toEqual([q, 40, safe ? 0 : 1]);
    }
  });
  it(`sec.sun-drowned.ancient-tomb-entrance-hazard (11808) with hire.scout (15686): "an INT Check to spot the hazard" is an Interact Check made to spot, so Keen Scout gives it Advantage; the DEX Check to neutralize is not`, () => {
    // A1 holds the Scout's own rule, Keen Scout. A 3 and an 18: with Advantage the 18 counts, and the plate is spotted. Neutralizing then rolls one die.
    const t = go(PLATE);
    t.set((s) => { s.units[t.id('A1')].rules.push({ r: 'hire.scout', id: s.nextId++, own: -1 } as never); });
    use(t, 'A1', 'plate', 'spot', [20, 3], [20, 18]);
    expect(t.s.objs.find((o) => o.key === 'plate')!.x?.spotted).toBe(1);
    t.set((s) => { const u = s.units[t.id('A1')]; u.ap = u.apMax; });
    use(t, 'A1', 'plate', 'disarm', [20, 18]);
    expect(t.evs('check').slice(-2).map((e) => [e.ab, e.d, e.adv])).toEqual([['INT', [3, 18], ['Scout']], ['DEX', [18], []]]);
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
  it(`sec.sun-drowned.collapsing-dune-hazard (11738): everybody on the dune makes the Check, and a Monster passes it (529), so nobody has defeated it`, () => {
    const t = go(DUNE, { mode: 'pvpve' }), cs = t.obj('dune').cells!;
    bare(t, 'A1', 'B1');
    exactly(t, 'A1', cs[0]); exactly(t, 'B1', cs[1]); exactly(t, 'A2', 0); exactly(t, 'B2', 1);
    const m = goblin(t, cs[2], 1), worth = t.s.units[m].mon!.cv;
    t.set((s) => { s.units[t.id('A1')].hp = 20; s.units[t.id('B1')].hp = 20; });
    t.start('B1').end();
    // 529 and R-333: the dune is a terrain feature of the Secondary Objective.
    expect([t.s.scen.sdFallen, t.s.units[m].hp, cv(t, 0), cv(t, 1), worth > 0]).toEqual([1, 1, 0, 0, true]);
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
    const t = flat(go(SCAR)), z = t.s.zones.find((x) => JSON.stringify(x).includes('Scorched'))!, h = t.obj('cinder').sq;
    expect(z).toBeDefined();
    use(t, 'A1', 'cinder', 'claim', [20, 18]);
    t.end();
    const d = h % t.s.map.w > t.s.map.w / 2 ? -1 : 1;
    bare(t, 'A2');
    for (const [k, n] of [[3, 1], [4, 0]]) { exactly(t, 'A2', h + k * d); const hp = t.u('A2').hp; t.start('A2').end(); expect(hp - t.u('A2').hp).toBe(n); }
  });
  it(`sec.sun-drowned.scorched-earth-scar (11752, 11023): a Heart that is dropped is picked up again for 1 AP, without another Check`, () => {
    const t = go(SCAR);
    use(t, 'A1', 'cinder', 'claim', [20, 18]);
    t.end().fell('A1');
    expect(t.obj('cinder').held).toBe(-1);
    t.put('A2', 'cinder').start('A2');
    expect((t.obj('cinder').acts ?? []).filter((x) => t.no(`interact:${t.obj('cinder').id}:${x}`) === null)).toEqual(['core.carry#act.take']);
  });
  it(`sec.sun-drowned.scorched-earth-scar (11753): the rival wants the Heart claimed, and then picked up where it was dropped`, () => {
    const t = go(SCAR);
    expect(goals(t, SCAR)).toMatchObject([{ k: 'use' }]);
    use(t, 'A1', 'cinder', 'claim', [20, 18]);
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
  it(`sec.sun-drowned.glyph-of-the-burning-sun (11783): 2" away sets nothing off; a Monster on a diagonal sets it off (2.6, owner) and passes (529), and the burst takes in those 3" away and nobody at 4"`, () => {
    const t = flat(go(GLYPH, { mode: 'pvpve' })), q = mid(t), w = t.s.map.w;
    bare(t, 'A1', 'A2', 'B1', 'B2');
    shift(t, 'glyph', q);
    exactly(t, 'A1', q - 3); exactly(t, 'A2', q - 4); exactly(t, 'B1', q + 3 * w); exactly(t, 'B2', 0);
    const m = goblin(t, q + 3 + w);
    const go1 = (dir: number): Scene => t.glide(m, 1, dir); // R-207 (owner): an own Shift
    go1(7);
    expect([t.s.units[m].sq, t.obj('glyph').x!.spent ?? 0]).toEqual([q + 2 + w, 0]);
    go1(7);
    // 529 and R-333: a Monster succeeds on the Check of the glyph.
    expect([t.s.units[m].sq, t.obj('glyph').x!.spent, conds(t, m).includes('weakened'), conds(t, 'A2').includes('weakened')]).toEqual([q + 1 + w, 1, false, false]);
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

/* The second audit: each correction of the first, clause by clause. */
const fact = (t: Scene, who: string, expr: string): boolean => { t.set((s) => { const u = s.units[t.id(who)]; u.cond = u.cond.filter((c) => c.c !== 'weakened'); }); t.ops(who, [{ op: 'cond', to: 'self', c: 'weakened', if: expr }]); const r = conds(t, who).includes('weakened'); t.set((s) => { const u = s.units[t.id(who)]; u.cond = u.cond.filter((c) => c.c !== 'weakened'); }); return r; };
const push = (t: Scene, who: string | number, d: number, dir: number): Scene => t.ops('', [{ op: 'push', to: '$x', d, dir } as never], { x: typeof who === 'number' ? who : t.id(who) });
const trueArea = (t: Scene): number[] => t.s.objs.find((x) => x.x?.sec === AMBUSH && x.secret === 'true')!.cells!;

describe('the second audit', () => {
  it(`sec.sun-drowned.sudden-sand-geyser-eruption (11690, second audit): it erupts with nobody near, and again in the next Monster Phase; a Knocked Out Hero is thrown too`, () => {
    const t = flat(go(GEYSER)); round(t, 2);
    const v = mid(t); shift(t, 'vent', v);
    exactly(t, 'A1', 0); exactly(t, 'A2', v + 1);
    t.set((s) => { s.units[t.id('A2')].sq = 1; });
    exactly(t, 'A1', v - 1).start('A1');
    expect(t.no(t.way('vent', 'gather'))).not.toBeNull();
    t.end(); exactly(t, 'A1', 0);
    t.fire('monsterPhaseStart');
    expect([t.obj('vent').x!.erupted, !!(grid(t.s).tags[v + 2] & TAG.difficult)]).toEqual([1, true]);
    const z = t.s.zones.length;
    bare(t, 'A1'); exactly(t, 'A1', v + 1); t.fell('A1');
    t.dice([20, 2], [3, 1]).fire('monsterPhaseStart').free();
    // 1" of Push is not enough for a square of Difficult Terrain (1385), so the Hero stays, and is Blinded all the same.
    expect([t.u('A1').sq, conds(t, 'A1').includes('blinded'), t.s.zones.length]).toEqual([v + 1, true, z]);
    t.dice([20, 2], [3, 3]).fire('monsterPhaseStart').free();
    expect(t.u('A1').sq).toBeGreaterThan(v + 1);
  });
  it(`sec.sun-drowned.sudden-sand-geyser-eruption (11688, 11689, second audit): a failed Check pays nothing and may be made again; the first party to pass takes the only reward, and the rival is shown nothing more`, () => {
    const t = round(go(GEYSER, { mode: 'pvpve' }), 2).fire('monsterPhaseStart');
    use(t, 'A1', 'vent', 'gather', [20, 2]);
    expect([paid(t, GEYSER, 0), t.no(t.way('vent', 'gather'))]).toEqual([0, null]);
    t.end(); use(t, 'B1', 'vent', 'gather', [20, 18]);
    expect([paid(t, GEYSER, 0), paid(t, GEYSER, 1), t.no(t.way('vent', 'gather')) === null, goals(t, GEYSER, 0)]).toEqual([0, 12, false, []]);
  });
  it(`sec.sun-drowned.ancient-tomb-entrance-hazard (11710, second audit): pushed right across it, or teleported onto it, sets it off once; the second combatant is safe`, () => {
    const t = flat(go(PLATE)), q = mid(t); shift(t, 'plate', q); bare(t, 'A1', 'A2');
    exactly(t, 'A1', q - 1).dice([20, 2], [10, 7]);
    const hp = t.u('A1').hp; push(t, 'A1', 2, 3).free();
    expect([t.u('A1').sq, hp - t.u('A1').hp]).toEqual([q + 1, 7]);
    exactly(t, 'A2', q - 1); const h2 = t.u('A2').hp; push(t, 'A2', 1, 3);
    expect([t.u('A2').sq, h2 - t.u('A2').hp]).toEqual([q, 0]);
    const p = flat(go(PLATE)); shift(p, 'plate', q); bare(p, 'A1');
    exactly(p, 'A1', q - 4).dice([20, 2], [10, 7]);
    const h3 = p.u('A1').hp; p.ops('A1', [{ op: 'teleport', who: 'self', d: 6, to: '$q' } as never], { q: placeAt(q) }).free();
    expect([p.u('A1').sq, h3 - p.u('A1').hp]).toEqual([q, 7]);
  });
  it(`sec.sun-drowned.ancient-tomb-entrance-hazard (11708, 11709, second audit): nobody neutralizes what is not spotted; an ally may do so after another has spotted it; the dagger is Silvered and paid once`, () => {
    const t = go(PLATE, { mode: 'pvpve' });
    t.put('A1', 'plate').start('A1');
    expect(t.no(t.way('plate', 'disarm'))).not.toBeNull();
    use(t, 'A1', 'plate', 'spot', [20, 2]);
    expect(t.no(t.way('plate', 'disarm'))).not.toBeNull();
    use(t, 'A1', 'plate', 'spot', [20, 18]); t.end();
    use(t, 'B1', 'plate', 'disarm', [20, 18]);
    expect([paid(t, PLATE, 0), paid(t, PLATE, 1), t.u('B1').items.filter((x) => x.e === 'wpn.dagger' && JSON.stringify(x).includes('silvered')).length]).toEqual([0, 18, 1]);
  });
  it(`sec.sun-drowned.lost-caravans-secure-strongbox (11724, second audit): in deep sand the Hide distance is 0", out of it 2" again; ignoring Blinded spends the same single use`, () => {
    const t = scene('scn.sun-drowned-3', { size: 2, sec: CARAVAN, seed: 3 }).clear(true), f = t.s.map.features.find((x) => x.art === 'sand')!;
    t.ops('A1', [{ op: 'grant', to: 'self', until: 'adventure', rule: FX('desert-veil') }]);
    exactly(t, 'A1', f.cells[0]);
    expect(fact(t, 'A1', 'self.hideDist == 2')).toBe(true);
    t.start('A1').act(`ability:${FX('desert-veil')}#act.hide`);
    expect(fact(t, 'A1', 'self.hideDist == 0')).toBe(true);
    const off = [...t.s.map.features.filter((x) => x.sem?.includes('floor'))].flatMap((x) => x.cells).find((q) => t.s.units.every((u) => u.sq !== q))!;
    exactly(t, 'A1', off);
    expect(fact(t, 'A1', 'self.hideDist == 2')).toBe(true);
    t.end();
    const b = go(CARAVAN); b.ops('A1', [{ op: 'grant', to: 'self', until: 'adventure', rule: FX('desert-veil') }]);
    b.ops('A1', [{ op: 'cond', to: 'self', c: 'blinded' }]);
    expect(conds(b, 'A1')).toContain('blinded');
    b.start('A1').act(`ability:${FX('desert-veil')}#act.clear`);
    expect([conds(b, 'A1').includes('blinded'), has(b, 'A1', FX('desert-veil'))]).toEqual([false, false]);
  });
  it(`sec.sun-drowned.constrictor-ambush (11732, 11734, second audit): pushed right through the true marker springs it, and only then is it shown; the blanks stay hidden`, () => {
    const t = flat(go(AMBUSH, { mode: 'pvpve' })), cs = trueArea(t), o = t.s.objs.find((x) => x.x?.sec === AMBUSH && x.secret === 'true')!, w = t.s.map.w;
    const right = cs[0] % w > 3;
    expect(o.known).toEqual([]);
    exactly(t, 'B1', right ? cs[0] - 1 : cs[2] + 1);
    push(t, 'B1', 4, right ? 3 : 7);
    expect([of(t, 'mon.giant-scorpion').length, o.gone || t.s.objs.find((x) => x.id === o.id)!.known]).toEqual([1, undefined]);
    expect(t.gap(of(t, 'mon.giant-scorpion')[0].sq, t.u('B1').sq)).toBeLessThanOrEqual(1.5);
    expect(t.s.objs.filter((x) => x.x?.sec === AMBUSH && x.secret === 'blank').map((x) => x.known)).toEqual([[], []]);
  });
  it(`sec.sun-drowned.constrictor-ambush (11734, second audit): the Advantage belongs to the first attack, also when that attack is Dodged`, () => {
    const t = go(AMBUSH);
    t.put('A1', trueArea(t)[4]).put('A2', 0).run((g) => g.fire('battleStart', { u: -1 }));
    const m = of(t, 'mon.giant-scorpion')[0];
    t.set((s) => { const u = s.units[t.id('A1')]; u.hp = 99; u.ab = [0, 60, 0, 0] as never; });
    const n = t.ev.length;
    t.say('react.dodge').start(m.id as never);
    const evs = t.ev.slice(n), atks = evs.filter((e) => e.t === 'attack' || e.t === 'damage.roll').map((e) => JSON.stringify(e).slice(0, 200));
    const r = evs.filter((e) => e.t === 'damage.roll') as unknown as { adv: unknown[] }[];
    expect(evs.some((e) => JSON.stringify(e).includes('react.dodge')), atks.join('\n')).toBe(true);
    expect(r.slice(1).every((x) => !x.adv.length), atks.join('\n')).toBe(true);
    expect(JSON.stringify(t.u(m.id).rules).includes('ambush'), atks.join('\n')).toBe(false);
  });
  it(`sec.sun-drowned.constrictor-ambush (11734, second audit): each of two Nagas has the Advantage of its own first attack`, () => {
    const t = go(AMBUSH, { lvl: 5 }), n0 = t.u('A1').rules.length;
    t.put('A1', trueArea(t)[4]).dice([2, 2]).run((g) => g.fire('battleStart', { u: -1 })).free();
    const l = of(t, 'mon.desert-naga');
    expect([l.length, n0 >= 0]).toEqual([2, true]);
    for (const m of l) { t.set((s) => { for (const k of ['A1', 'A2']) s.units[t.id(k)].hp = 200; }); const n = t.ev.length; t.start(m.id as never); const r = t.ev.slice(n).filter((e) => e.t === 'damage.roll' && (e as unknown as { u: number }).u === m.id) as unknown as { adv: unknown[] }[]; if (r.length) expect(r.map((x) => x.adv.length > 0)).toEqual(r.map((_, i) => i === 0)); }
  });
  it(`sec.sun-drowned.collapsing-dune-hazard (11738, second audit): an Explosion of nobody brings it down too, 2" away and no farther; whoever passes stays on their feet`, () => {
    for (const [gap, fell] of [[3, undefined], [2, 1]] as const) {
      const t = go(DUNE), cs = t.obj('dune').cells!, w = t.s.map.w, x1 = Math.max(...cs.map((q) => q % w)), x0 = Math.min(...cs.map((q) => q % w));
      const right = x1 + 6 < w, edge = cs.filter((q) => q % w === (right ? x1 : x0))[0], far = edge + (right ? gap : -gap);
      const ys = cs.filter((q) => t.gap(q, far) < gap); if (ys.length) throw new Error('the edge is not straight');
      bare(t, 'A1', 'A2'); exactly(t, 'A1', cs[0]); exactly(t, 'A2', far);
      const m = goblin(t, cs[2], 1), hp = [t.u('A1').hp, t.u('A2').hp];
      if (fell) t.dice([20, 19]);
      t.ops('', [{ op: 'area', at: '$q', shape: { rect: [1, 1] }, tags: ['explosion'] } as never, { op: 'damage', to: 'area', roll: '0', type: 'fire' }], { q: placeAt(far) });
      expect([gap, t.s.scen.sdFallen]).toEqual([gap, fell]);
      // 529 and R-333: the Monster succeeds without a die.
      if (fell) expect([t.s.units[m].hp, conds(t, 'A1'), t.u('A1').sq, t.u('A1').hp, conds(t, 'A2'), t.u('A2').sq]).toEqual([1, [], cs[0], hp[0], [], far]);
      else expect([t.u('A1').hp, t.u('A2').hp]).toEqual(hp);
    }
  });
  it(`sec.sun-drowned.collapsing-dune-hazard (11738, second audit): the Slide goes away from the middle of the dune, and a flier above it is not touched`, () => {
    const t = flat(go(DUNE)); shift(t, 'dune', mid(t)); const cs = t.obj('dune').cells!, w = t.s.map.w, y = (q: number): number => Math.floor(q / w);
    bare(t, 'A1', 'A2');
    const top = Math.round(cs.reduce((n, q) => n + y(q), 0) / cs.length) * w + Math.round(cs.reduce((n, q) => n + (q % w), 0) / cs.length);
    const d = (q: number): number => Math.max(Math.abs(q % w - top % w), Math.abs(y(q) - y(top)));
    const from = cs.find((q) => y(q) === y(top) && q % w === top % w - 1)!;
    exactly(t, 'A1', from); exactly(t, 'A2', cs.find((q) => q !== from)!);
    t.set((s) => { const u = s.units[t.id('A2')]; u.z = 6; (u.x ??= {}).flying = 1; });
    const hp = t.u('A2').hp;
    t.start('A1').dice([20, 1], [4, 1]).end();
    expect(t.left).toBe(0);
    expect([d(t.u('A1').sq) - d(from), t.u('A2').hp, conds(t, 'A2')]).toEqual([3, hp, []]);
  });
  it(`sec.sun-drowned.vultures-eye-on-the-fallen (11748, second audit): two who fall to one blow draw one Flock; it comes in the Party Phase and waits for the next; a fallen Hero who dies pays nothing`, () => {
    const t = go(VULTURE);
    t.put('A1', 'centre').put('A2', 'A1').dice([20, 5], [20, 5]).ops('', [{ op: 'lose', to: '$x + $y', roll: '999', sure: true }], { x: t.id('A1'), y: t.id('A2') }).free();
    expect([t.u('A1').hp, t.u('A2').hp, has(t, 'A1', FX('flock')) !== has(t, 'A2', FX('flock'))]).toEqual([0, 0, true]);
    const d = go(VULTURE);
    d.put('A1', 'centre').put('A2', 'A1').dice([20, 5]).ops('', [{ op: 'lose', to: '$x', roll: '999', sure: true }], { x: d.id('A1') }).free();
    expect(has(d, 'A1', FX('flock'))).toBe(true);
    d.set((s) => { s.units[d.id('A1')].wounds = 2; }).ops('', [{ op: 'lose', to: '$x', roll: '5', sure: true }], { x: d.id('A1') });
    expect(d.u('A1').at).toBe('dead');
    d.fire('partyPhaseStart').fire('partyPhaseEnd');
    expect(paid(d, VULTURE)).toBe(0);
  });
  it(`sec.sun-drowned.vultures-eye-on-the-fallen (11748, second audit): in a campaign the -2 counts on the next Injuries Roll alone, and no Coins are lost`, () => {
    const t = go(VULTURE);
    t.set((s) => { s.global.push({ r: 'rule.11-1-5.recover-gear', id: 99999, own: -1 }); });
    t.put('A1', 'centre').dice([20, 5]).fell('A1').free().fire('partyPhaseStart').fire('partyPhaseEnd');
    expect([paid(t, VULTURE), t.u('A1').x!.injuryMod, has(t, 'A1', FX('flock'))]).toEqual([0, -2, false]);
    t.set((s) => { const u = s.units[t.id('A1')]; u.hp = 5; u.cond = []; u.wounds = 0; });
    const had = [...t.u('A1').injuries];
    // 9 - 2 = 7.
    t.dice([20, 9]).fell('A1').free();
    expect([t.u('A1').x!.injuryMod ?? 0, had, t.u('A1').injuries]).toEqual([0, [5], [5, 7]]);
  });
  it(`sec.sun-drowned.scorched-earth-scar (11752, 11753, second audit): unclaimed it cannot simply be carried off; a failed Check claims nothing; the rival who finds it dropped carries it out for 4 x the unit`, () => {
    const t = go(SCAR, { mode: 'pvpve' });
    t.put('A1', 'cinder').start('A1');
    expect(t.obj('cinder').acts).toEqual([`${SCAR}#act.claim`]);
    use(t, 'A1', 'cinder', 'claim', [20, 2]);
    expect(t.obj('cinder').held).toBe(-1);
    use(t, 'A1', 'cinder', 'claim', [20, 18]); t.end().fell('A1');
    const ap = t.put('B1', 'cinder').start('B1').u('B1').ap;
    t.act(t.way('cinder', 'take'));
    expect([t.obj('cinder').held, ap - t.u('B1').ap]).toEqual([t.id('B1'), 1]);
    t.end(); t.leave('B1');
    expect([lines(t, 0).filter((c) => c.n === 24).length, lines(t, 1).filter((c) => c.n === 24).length]).toEqual([0, 1]);
  });
  it(`sec.sun-drowned.scorched-earth-scar (11753, second audit): whoever has it now may burn it, once, and then it is worth nothing`, () => {
    const t = go(SCAR);
    use(t, 'A1', 'cinder', 'claim', [20, 18]); t.end().fell('A1');
    t.put('A2', 'cinder').start('A2').act(t.way('cinder', 'take'));
    const burn = `ability:${SCAR}#act.claim.do.0.pass.0.bear#act.burn`;
    t.act(burn);
    expect([t.obj('cinder').gone, goals(t, SCAR)]).toEqual([true, []]);
    t.end().leave('A2');
    expect(lines(t, 0).filter((c) => c.n === 24)).toHaveLength(0);
  });
  it(`sec.sun-drowned.tomb-dead-awakening (11760, second audit): both Skeletons stand within the tomb, whichever square of it the searching Hero is in`, () => {
    for (let i = 0; i < 4; i++) {
      const t = go(TOMB), cs = t.obj('tomb').cells!;
      exactly(t, 'A1', cs[i]); exactly(t, 'A2', 0);
      t.start('A1').dice([20, 2]).act(t.way('tomb', 'search')).free();
      const l = of(t, 'mon.skeleton-warrior');
      expect([i, l.length, l.filter((m) => cs.includes(m.sq)).length]).toEqual([i, 2, 2]);
    }
  });
  it(`sec.sun-drowned.tomb-dead-awakening (11760, second audit): a Hero wakes them once, by a Chest 6" away, and a later search brings no more; a Monster's death by nobody pays the party in solo play`, () => {
    const t = go(TOMB), cs = t.obj('tomb').cells!, w = t.s.map.w, d = cs[0] % w > w / 2 ? -1 : 1, near = d < 0 ? cs[0] : cs[1];
    t.set((s) => { s.objs.find((o) => o.key === 'c1')!.sq = near + 6 * d; });
    exactly(t, 'A1', near + 7 * d); exactly(t, 'A2', 0);
    t.start('A1').act(t.way('c1', 'open')).end();
    expect(of(t, 'mon.skeleton-warrior')).toHaveLength(2);
    const l = of(t, 'mon.skeleton-warrior');
    expect(l.map((m) => t.s.groups[m.group - 1].awake)).toEqual([true, true]);
    use(t, 'A1', 'tomb', 'search', [20, 18]);
    expect([of(t, 'mon.skeleton-warrior').length, paid(t, TOMB)]).toEqual([2, 12]);
    for (const m of l) t.ops('', [{ op: 'damage', to: '$x', roll: '999', type: 'psychic', ignoreAv: true }], { x: m.id });
    expect(paid(t, TOMB)).toBe(12 + 30);
  });
  it(`sec.sun-drowned.glyph-of-the-burning-sun (11783, second audit): somebody already within 1" who moves on within 1" sets it off; pushed to within 1" does so too; and it bursts once`, () => {
    // RC532 1505: "A combatant moves within a distance when a Move, Shift, or forced movement takes them into it or farther through it. Teleportation does not count."
    const t = flat(go(GLYPH)), q = mid(t), w = t.s.map.w; shift(t, 'glyph', q); bare(t, 'A1', 'A2');
    exactly(t, 'A1', q + 1); exactly(t, 'A2', q + 2 * w);
    const hp = [t.u('A1').hp, t.u('A2').hp];
    t.start('A1').dice([20, 2], [20, 19], [10, 3]).move(q % w, Math.floor(q / w));
    expect([t.left, hp[0] - t.u('A1').hp, hp[1] - t.u('A2').hp, conds(t, 'A2')]).toEqual([0, 3, 0, []]);
    t.free().move(q % w + 1, Math.floor(q / w));
    expect(hp[0] - t.u('A1').hp).toBe(3);
    const p = flat(go(GLYPH)); shift(p, 'glyph', q); bare(p, 'A1'); exactly(p, 'A2', 0); exactly(p, 'A1', q - w - 3);
    push(p, 'A1', 1, 3); expect(p.obj('glyph').x!.spent ?? 0).toBe(0);
    push(p, 'A1', 2, 3); expect(p.obj('glyph').x!.spent).toBe(1);
  });
  it(`sec.sun-drowned.glyph-of-the-burning-sun (11781, second audit): behind a wall nobody neutralizes it, and a failure leaves it alive`, () => {
    const t = flat(go(GLYPH)), q = mid(t), w = t.s.map.w; shift(t, 'glyph', q); exactly(t, 'A1', q + 2).start('A1');
    use2(t, [20, 2]);
    expect([paid(t, GLYPH), t.obj('glyph').x!.spent ?? 0, t.no(t.way('glyph', 'neutralize')) === null || t.u('A1').ap < 2]).toEqual([0, 0, true]);
    t.end(); t.set((s) => { const ty = Uint8Array.from(s.map.type as never); for (let k = -3; k <= 3; k++) ty[q + 1 + k * w] = 3; s.map = { ...s.map, type: ty as never }; (s as unknown as { terrKey: string }).terrKey += '~wall'; });
    t.set((s) => { s.units[t.id('A1')].ap = 3; }).start('A1');
    expect(t.no(t.way('glyph', 'neutralize'))).not.toBeNull();
  });
  it(`sec.sun-drowned.thirsting-wind-predators-emergence (11788, second audit): a Waterskin that is declared against the Blistering Sun is a drink too`, () => {
    const t = go(WIND);
    t.set((s) => { s.units[t.id('A1')].items.push({ e: 'gear.waterskin', q: 1 } as never); });
    t.put('A1', 'centre').say('yes').ops('A1', [{ op: 'may', who: 'self', label: 'Declare a Waterskin', cost: { item: { e: 'gear.waterskin' } }, do: [] } as never]);
    expect([t.u('A1').items.some((x) => x.e === 'gear.waterskin' && x.q > 0), of(t, 'mon.imp').length]).toEqual([false, 1]);
    expect(t.s.groups[of(t, 'mon.imp')[0].group - 1].awake).toBe(true);
  });
  it(`sec.sun-drowned.thirsting-wind-predators-emergence (11787, second audit): the +3" is for one Move and not for a Shift; the party that defeats the Predator has the Core; a rival may pick it up`, () => {
    const t = go(WIND, { mode: 'pvpve' });
    t.put('A1', 'centre').ops('A1', [{ op: 'tally', key: 'sundrink' }]);
    t.say('B1').hurt(of(t, 'mon.imp')[0].id as never, 'B2', 999);
    expect([cv(t, 0), cv(t, 1) > 0, t.obj('core').held]).toEqual([0, true, t.id('B1')]);
    t.fell('B1');
    // No armour, whose Max Speed would cap the bonus.
    bare(t, 'A1').put('A1', 'core').start('A1').act(t.way('core', 'take'));
    const s0 = t.u('A1').sq, w = t.s.map.w, sp = (n: number): boolean => fact(t, 'A1', `self.spd == ${n}`);
    let base = 1; while (!sp(base) && base < 30) base++;
    t.set((s) => { s.units[t.id('A1')].ap = 4; });
    t.act(`ability:${WIND}#on.2.do.0.do.0.do.1.bear#act.consume`);
    expect(sp(base + 3)).toBe(true);
    const free = [1, -1, w, -w].map((d) => s0 + d).find((q) => t.s.units.every((u) => u.at !== 'in' || u.sq !== q) && grid(t.s).type[q] === 0)!;
    t.shift(free % w, Math.floor(free / w));
    expect(sp(base + 3)).toBe(true);
    t.move(s0 % w, Math.floor(s0 / w));
    expect([sp(base), t.obj('core').gone]).toEqual([true, true]);
    expect(lines(t, 0).filter((c) => c.n === 18)).toHaveLength(0);
  });
  it(`sec.sun-drowned.thirsting-wind-predators-emergence (11787, second audit): defeated while the whole party is Knocked Out, the Predator still leaves its Core`, () => {
    const t = go(WIND);
    t.put('A1', 'centre').ops('A1', [{ op: 'tally', key: 'sundrink' }]);
    const m = of(t, 'mon.imp')[0].id;
    t.set((s) => { for (const k of ['A1', 'A2']) { s.units[t.id(k)].hp = 0; } });
    t.ops('', [{ op: 'damage', to: '$x', roll: '999', type: 'psychic', ignoreAv: true }], { x: m });
    expect([t.obj('core').held, t.obj('core').cv]).toEqual([-1, 18]);
  });
});
function use2(t: Scene, d: Die): void { t.dice(d).act(t.way('glyph', 'neutralize')).free(); }

describe('sweep 3', () => {
  const canShoo = (t: Scene, who: string, tgt: string): boolean => { void who; try { return t.no(`ability:${FX('flock')}#act.shoo@${t.id(tgt)}`) === null; } catch { return false; } };
  it(`sec.sun-drowned.vultures-eye-on-the-fallen (11748): a fall in the Monster Phase has the whole next Party Phase for the ally, who must be adjacent`, () => {
    const t = go(VULTURE);
    t.put('A1', 'centre').fire('monsterPhaseStart').dice([20, 5]).fell('A1').free();
    expect(has(t, 'A1', FX('flock'))).toBe(true);
    t.fire('monsterPhaseEnd').fire('partyPhaseStart'); expect(paid(t, VULTURE)).toBe(0);
    exactly(t, 'A2', t.u('A1').sq + 2).start('A2'); expect(canShoo(t, 'A2', 'A1')).toBe(false); t.end();
    t.set((s) => { s.units[t.id('A2')].acted = false; s.units[t.id('A2')].ap = 3; }); exactly(t, 'A2', t.u('A1').sq + 1).start('A2'); expect(canShoo(t, 'A2', 'A1')).toBe(true);
    t.end().fire('partyPhaseEnd');
    expect([paid(t, VULTURE), has(t, 'A1', FX('flock'))]).toEqual([-12, false]);
    t.fire('partyPhaseStart').fire('partyPhaseEnd'); expect(paid(t, VULTURE)).toBe(-12);
  });
  it(`sec.sun-drowned.tomb-dead-awakening (11757, 11758): a failed search wakes the dead and pays nothing; a later success pays once and wakes no more`, () => {
    const t = go(TOMB); t.set((s) => { for (const w of ['A1', 'A2']) s.units[t.id(w)].rules = []; });
    use(t, 'A1', 'tomb', 'search', [20, 1]); expect([paid(t, TOMB), of(t, 'mon.skeleton-warrior').length]).toEqual([0, 2]);
    t.set((s) => { for (const u of s.units) if (u.key === 'mon.skeleton-warrior') u.at = 'gone'; }).end();
    use(t, 'A2', 'tomb', 'search', [20, 20]); expect([paid(t, TOMB), of(t, 'mon.skeleton-warrior').length, !!t.no(t.way('tomb', 'search'))]).toEqual([12, 0, true]);
  });
  it(`sec.sun-drowned.tomb-dead-awakening (11760): a Chest 6.5" away wakes nobody; the party that defeats the last of them has the Silks alone, and each pays its CV`, () => {
    const t = go(TOMB, { mode: 'pvpve' }), cs = t.obj('tomb').cells!, w = t.s.map.w, d = cs[0] % w > w / 2 ? -1 : 1, near = d < 0 ? cs[0] : cs[1];
    t.set((s) => { s.objs.find((o) => o.key === 'c1')!.sq = near + 6 * d + w * (Math.floor(near / w) > 4 ? -1 : 1) * 1; });
    const far = t.gap('tomb', 'c1'); expect(far).toBeGreaterThan(6);
    exactly(t, 'A1', t.obj('c1').sq + d).start('A1').act(t.way('c1', 'open')).free().end(); expect(of(t, 'mon.skeleton-warrior')).toHaveLength(0);
    use(t, 'B1', 'tomb', 'search', [20, 1]); t.end();
    const [a, b] = of(t, 'mon.skeleton-warrior').map((u) => u.id as never as string);
    t.hurt(a, 'A1', 999).hurt(b, 'B1', 999).free();
    expect([paid(t, TOMB, 0) - cv(t, 0), paid(t, TOMB, 1) - cv(t, 1) === 30 || paid(t, TOMB, 1) === 30, cv(t, 0) > 0, cv(t, 1) > 0].slice(1)).toEqual([true, true, true]);
    expect(lines(t, 0).filter((c) => c.n === 30)).toHaveLength(0);
  });
  it(`sec.sun-drowned.thirsting-wind-predators-emergence (11788): the Predator comes to the Hero who drinks, not to a Monster's sip, and never twice, though the first is slain`, () => {
    const t = go(WIND, { mode: 'pvpve' }), g = goblin(t, 0);
    t.ops(g as never, [{ op: 'tally', key: 'sundrink' }] as never); expect(of(t, 'mon.imp')).toHaveLength(0);
    t.put('A1', 'centre').put('B1', 0).ops('B1', [{ op: 'tally', key: 'sundrink' }]); const l = of(t, 'mon.imp');
    expect([l.length, t.gap(l[0].sq, 'B1') <= 6, t.s.groups[l[0].group - 1].awake]).toEqual([1, true, true]);
    t.say('A1').hurt(l[0].id as never, 'A1', 999); t.ops('A1', [{ op: 'tally', key: 'sundrink' }]);
    expect([of(t, 'mon.imp').length, t.obj('core').held, cv(t, 0) > 0]).toEqual([0, t.id('A1'), true]);
  });
});
