// The bestiary from the Tundra Wolf to the White Court Sentinel (9044-9204).
import { beforeAll, describe, expect, it } from 'vitest';
import { openSrc } from '../../src/engine/flow.ts';
import { view } from '../../src/engine/space.ts';
import type { AiNote, CondName, DmgType } from '../../src/engine/types.ts';
import { addCond } from '../../src/engine/unit.ts';
import { DATA, legal, ready, table, type Table, type TableOpts, type Who } from '../kit.ts';

beforeAll(async () => { await ready('monsters-8'); });

const hero = (x: Partial<Who> = {}): Who => ({ plain: [0, 0, 0, 0], hp: 40, ...x });
const field = (rows: string[], m: Record<string, string | Who>, h: Record<string, Partial<Who>> = {}, o: Partial<TableOpts> = {}): Table => {
  const who: Record<string, Who> = {};
  for (const ch of new Set(rows.join('').replace(/[^A-Z]/g, ''))) { const k = m[ch]; who[ch] = k === undefined ? hero(h[ch]) : typeof k === 'string' ? { m: k } : k; }
  return table({ rows, who, ...o });
};
const has = (t: Table, who: string, c: CondName): boolean => t.u(who).cond.some((x) => x.c === c);
const at = (t: Table, who: string): [number, number] => { const u = t.u(who); return [u.sq % t.s.map.w, Math.floor(u.sq / t.s.map.w)]; };
const notes = (t: Table): AiNote[] => t.last.filter((e) => e.t === 'ai') as unknown as AiNote[];
const attacks = (t: Table): string[] => t.last.filter((e) => e.t === 'attack' && !e.reflex).map((e) => `${e.name}>${(e.tg as number[]).map((x) => t.u(x).name).join()}`);
/** Whether the first damage roll had Advantage, and from what. */
const adv = (t: Table): string => ((t.last.filter((e) => e.t === 'damage.roll')[0] as never as { adv: string[] }).adv ?? []).join();
/** What a walk to column x of the top row costs, in inches, over ice from column 1 to 4. */
const ice = (m: string): number => { const u = field(['.ddd.W'], { W: m }, {}, { feature: { d: { sem: ['ice'] } } }); return (legal.path(u.s, u.id('W'), 'walk', u.sq(1, 0)) as { cost: number }).cost / 2; };
/** So much damage of a type, without AV. Returns the HP lost. */
const hurt = (t: Table, who: string, type: DmgType, n = 9): number => {
  const was = t.u(who).hp;
  t.run((g) => { const src = openSrc(g, { k: 'hazard', by: -1, ent: 'test', name: 'Test', types: [type], tg: [t.id(who)], aff: [t.id(who)] }); g.push('harm', { u: -1, sid: src.id, tg: [t.id(who)], base: [], flat: [{ n, type }], plain: true, noAv: true }); });
  return was - t.u(who).hp;
};
const takes = (t: Table, who: string, l: CondName[]): CondName[] => l.filter((c) => { t.run((g) => { addCond(g, g.s.units[t.id(who)], c); }); return has(t, who, c); });
const FOUR: CondName[] = ['poisoned', 'bleeding', 'frightened', 'sleeping'];
const av = (t: Table, who: string): number => { const was = t.u(who).hp; t.run((g) => { const src = openSrc(g, { k: 'hazard', by: -1, ent: 'test', name: 'Test', types: ['blunt'], tg: [t.id(who)], aff: [t.id(who)] }); g.push('harm', { u: -1, sid: src.id, tg: [t.id(who)], base: [], flat: [{ n: 9, type: 'blunt' }], plain: true }); }); const lost = was - t.u(who).hp; t.set((s) => { s.units[t.id(who)].hp = was; }); return 9 - lost; };

const TUNDRA = 'mon.tundra-wolf', WAR = 'mon.ratkin-warrior', GUARD = 'mon.white-court-guard', SEER = 'mon.ratkin-seer', GHOUL = 'mon.frost-ghoul';
const ARCHER = 'mon.white-court-archer', HOUND = 'mon.blackfire-hound', WRAITH = 'mon.ice-wraith', SENT = 'mon.white-court-sentinel';
const nimbleWolf = 'mon.learn.dire-wolf';

const sees = (m: string): boolean => { const t = field(['W........A'], { W: m }); t.run((g) => { addCond(g, g.s.units[t.id('A')], 'hidden', {}); }); return !has(t, 'A', 'hidden'); };
const armed = (e: string, qual?: string[]): Partial<Who> => ({ ap: 3, plain: [3, 3, 0, 0], rec: { items: [{ e, q: 1, ...(qual ? { qual } : {}) }] } });
const crit = (m: string): boolean => { const t = field(['AW'], { W: m }, { A: armed('wpn.shortsword') }).start('A').dice([6, 6], [6, 2]).act('attack:0', 'W'); return has(t, 'W', 'bleeding'); };

describe('Tundra Wolf (9044)', () => {
  it('mon.tundra-wolf (9044): 15 HP, AV 1, Speed 8", and a whole activation: a Pounce over ice with the Bite', () => {
    const t = field(['A.ddddd.W'], { W: TUNDRA }, {}, { feature: { d: { sem: ['ice'] } } });
    expect(t.u('W')).toMatchObject({ hp: 15, sz: 1, lvl: 2 });
    t.dice([8, 3, 'Bite'], [8, 6, 'Bite'], [20, 3, 'Pounce']).start('W');
    expect(at(t, 'W')).toEqual([1, 0]);
    expect(t.u('A').hp).toBe(40 - 9);
    expect(has(t, 'A', 'prone')).toBe(true);
  });
  it('mon.tundra-wolf.bite (9053): 1d8 + 3 piercing', () => {
    const t = field(['AW'], { W: TUNDRA }).dice([8, 4, 'Bite']).start('W');
    expect([t.u('A').hp, attacks(t)]).toEqual([33, ['Bite>A']]);
  });
  it('mon.tundra-wolf.beast (9056): the Beast tag', () => { expect(field(['AW'], { W: TUNDRA }).u('W').tags).toContain('beast'); });
  it('mon.tundra-wolf.pack-tactics (9057): two base dice with another ally at the target, one alone', () => {
    expect(adv(field(['WAX'], { W: TUNDRA, X: TUNDRA }).start('W'))).toBe('Pack Tactics');
    expect(adv(field(['WA.X'], { W: TUNDRA, X: TUNDRA }).start('W'))).toBe('');
  });
  it('mon.tundra-wolf.ice-glide (9058): ice costs nothing more', () => { expect([ice(TUNDRA), ice(nimbleWolf) > 4]).toEqual([4, true]); });
  it('mon.tundra-wolf.keen-senses (9059): nobody stays Hidden at 9"', () => { expect(sees(TUNDRA)).toBe(true); });
  it('mon.tundra-wolf.resistant (9060): half ice damage, all of fire', () => {
    const t = field(['A...W'], { W: TUNDRA });
    expect([hurt(t, 'W', 'ice'), hurt(t, 'W', 'fire', 8)]).toEqual([4, 8]);
  });
  it('mon.tundra-wolf.pounce (9061): Advantage and a STR Check after 4" straight, neither after 3"', () => {
    const far = field(['A....W'], { W: TUNDRA }).start('W'), near = field(['A...W'], { W: TUNDRA }).start('W');
    expect([adv(far), adv(near)]).toEqual(['Pounce', '']);
    expect(near.last.filter((e) => e.t === 'check')).toEqual([]);
  });
});

describe('Ratkin Warrior (9063)', () => {
  it('mon.ratkin-warrior (9063): 16 HP, S, and a whole activation in a shield rank: Advantage, and +1 AV beside a Ratkin', () => {
    const t = field(['A...W', '...X.'], { W: WAR, X: WAR });
    expect(t.u('W')).toMatchObject({ hp: 16, sz: 0, lvl: 2 });
    t.set((s) => { s.units[t.id('X')].sq = t.sq(1, 1); }).dice([6, 2, 'Spear'], [6, 5, 'Spear']).start('W');
    expect(t.u('A').hp).toBe(40 - 8);
    expect(av(t, 'W')).toBe(2);
  });
  it('mon.ratkin-warrior.notched-spear (9072): 1d6 + 3 piercing', () => { expect(field(['AW'], { W: WAR }).dice([6, 4, 'Spear']).start('W').u('A').hp).toBe(33); });
  it('mon.ratkin-warrior.small (9075): Size S', () => { expect(field(['AW'], { W: WAR }).u('W').sz).toBe(0); });
  it('mon.ratkin-warrior.pack-tactics (9076): two base dice with another ally at the target', () => {
    expect(adv(field(['WAX'], { W: WAR, X: WAR }).start('W'))).toBe('Pack Tactics');
    expect(adv(field(['WA.X'], { W: WAR, X: WAR }).start('W'))).toBe('');
  });
  it('mon.ratkin-warrior.shield-wall (9077): +1 AV adjacent to an allied Ratkin, not alone, not apart, not beside another kind, and never +2', () => {
    const go = (rows: string[], x: string = WAR): number => av(field(rows, { W: WAR, X: x, Y: x }), 'W');
    expect([go(['WX..A']), go(['W...A', '.X...']), go(['W.X.A']), go(['W...A']), go(['WX..A'], nimbleWolf), go(['XWY.A'])]).toEqual([2, 2, 1, 1, 1, 2]);
    // An enemy Hero beside them is no ally.
    expect(go(['WA'])).toBe(1);
  });
});

describe('White Court Guard (9079)', () => {
  it('mon.white-court-guard (9079): 16 HP, Speed 5", and a whole activation: two Guards advance and lock shields', () => {
    const t = field(['A....W', '.X....'], { W: GUARD, X: GUARD });
    expect(t.u('W')).toMatchObject({ hp: 16, lvl: 2, sz: 1 });
    t.dice([8, 4, 'Longsword']).start('W');
    expect([t.u('A').hp, av(t, 'W'), av(t, 'X')]).toEqual([34, 2, 2]);
  });
  it('mon.white-court-guard.court-longsword (9088): 1d8 + 2 slashing', () => { expect(field(['AW'], { W: GUARD }).dice([8, 5, 'Longsword']).start('W').u('A').hp).toBe(33); });
  it('mon.white-court-guard.undead (9091): Immune to the four conditions, not to Prone', () => {
    expect(takes(field(['A...W'], { W: GUARD }), 'W', [...FOUR, 'prone'])).toEqual(['prone']);
  });
  it('mon.white-court-guard.shield-wall (9092): +1 AV adjacent to another White Court Monster, not to other undead, and not apart', () => {
    const go = (rows: string[], x: string = SENT): number => av(field(rows, { W: GUARD, X: x }), 'W');
    expect([go(['WX..A']), go(['WX..A'], ARCHER), go(['WX..A'], 'mon.the-frost-bailiff-magistrate'), go(['WX..A'], GHOUL), go(['W...A'])]).toEqual([3, 2, 1, 1, 1]);
    expect(go(['W....A', '.....', '....X'], GUARD)).toBe(1);
  });
  it('mon.white-court-guard.ice-glide (9093): ice costs nothing more', () => { expect(ice(GUARD)).toBe(4); });
  it('mon.white-court-guard.stalwart (9094): no rider from a melee Critical Hit', () => { expect([crit(GUARD), crit(WAR)]).toEqual([false, true]); });
});

describe('Ratkin Seer (9096)', () => {
  it('mon.ratkin-seer (9096): 19 HP, S, a whole activation: the hex on the nearest, Weakened, and then nothing else', () => {
    const t = field(['A.....B..W'], { W: SEER });
    expect(t.u('W')).toMatchObject({ hp: 19, sz: 0, lvl: 3 });
    t.dice([8, 4, 'Frost Hex']).start('W');
    expect([t.u('B').hp, t.u('A').hp, has(t, 'B', 'weakened'), at(t, 'W')]).toEqual([35, 40, true, [9, 0]]);
    expect(notes(t).map((n) => n.name)).toEqual(['Plague Murmur']);
  });
  it('mon.ratkin-seer.plague-murmur (9105): 10" and not 11", not Weakened without damage, until the end of the round, and not while Engaged', () => {
    const edge = field(['A.........W'], { W: SEER }).dice([8, 4, 'Frost Hex']).start('W');
    expect([edge.u('A').hp, notes(edge)[0].by]).toEqual([35, 'step']);
    edge.end().round();
    expect(has(edge, 'A', 'weakened')).toBe(false);
    const far = field(['A..........W'], { W: SEER }).start('W');
    expect(notes(far)[0].by).not.toBe('step');
    const armoured = field(['A.....W'], { W: SEER, A: { m: WRAITH, side: 0 } as Who }).dice([8, 4, 'Frost Hex']).start('W');
    expect(has(armoured, 'A', 'weakened')).toBe(false);
    const by = field(['AW'], { W: SEER }).start('W');
    expect([notes(by)[0].by === 'step', attacks(by), has(by, 'A', 'weakened')]).toEqual([false, ['Bone Staff>A'], false]);
  });
  it('mon.ratkin-seer.bone-staff (9108): 1d6 + 1 blunt', () => { expect(field(['AW'], { W: SEER }).dice([6, 4, 'Bone Staff']).start('W').u('A').hp).toBe(35); });
  it('mon.ratkin-seer.frost-hex (9109): Ranged 10", 1d8 + 1 ice', () => {
    const t = field(['A.........W'], { W: SEER }, { A: { rules: [] } }).dice([8, 6, 'Frost Hex']).start('W');
    expect([t.u('A').hp, attacks(t)]).toEqual([33, ['Frost Hex>A']]);
  });
  it('mon.ratkin-seer.small (9112): Size S', () => { expect(field(['AW'], { W: SEER }).u('W').sz).toBe(0); });
  it('mon.ratkin-seer.resistant (9113): half arcane damage, all of ice', () => {
    const t = field(['A...W'], { W: SEER });
    expect([hurt(t, 'W', 'arcane'), hurt(t, 'W', 'ice')]).toEqual([4, 9]);
  });
});

describe('Frost Ghoul (9115)', () => {
  it('mon.frost-ghoul (9115): 13 HP, and a whole activation: a ghoul drags down a victim with the pack', () => {
    const t = field(['A...W', '.X...'], { W: GHOUL, X: GHOUL });
    expect(t.u('W')).toMatchObject({ hp: 13, lvl: 3, sz: 1 });
    t.start('W');
    expect(attacks(t)).toHaveLength(1);
    expect(adv(t)).toBe('Pack Tactics');
    expect(t.u('A').hp).toBeLessThan(40);
  });
  const by = (name: string, d: number): Table => {
    for (let seed = 1; seed < 40; seed++) { const t = field(['AW'], { W: GHOUL }, {}, { seed }).start('W'); if (attacks(t)[0] === `${name}>A`) return t; }
    throw new Error(`${name} d${d} never chosen`);
  };
  it('mon.frost-ghoul.frozen-claws (9124): 1d6 + 1 slashing', () => {
    const l = by('Frozen Claws', 6).last.filter((e) => e.t === 'damage.roll')[0] as never as { dice: { d: number }[] };
    expect(l.dice.map((x) => x.d)).toEqual([6]);
  });
  it('mon.frost-ghoul.bite (9125): 1d4 piercing', () => {
    const t = by('Bite', 4), lost = 40 - t.u('A').hp;
    expect(lost).toBeGreaterThanOrEqual(1);
    expect((t.last.filter((e) => e.t === 'damage.roll')[0] as never as { dice: { d: number }[] }).dice[0].d).toBe(4);
  });
  it('mon.frost-ghoul.undead (9128): Immune to the four conditions, not to Prone', () => { expect(takes(field(['A...W'], { W: GHOUL }), 'W', [...FOUR, 'prone'])).toEqual(['prone']); });
  it('mon.frost-ghoul.pack-tactics (9129): two base dice with another ally at the target', () => {
    expect(adv(field(['WAX'], { W: GHOUL, X: GHOUL }).start('W'))).toBe('Pack Tactics');
    expect(adv(field(['WA.X'], { W: GHOUL, X: GHOUL }).start('W'))).toBe('');
  });
  it('mon.frost-ghoul.immune (9130): no poison damage', () => {
    const t = field(['A...W'], { W: GHOUL });
    expect([hurt(t, 'W', 'poison'), hurt(t, 'W', 'fire', 8)]).toEqual([0, 8]);
  });
  it('mon.frost-ghoul.keen-senses (9131): nobody stays Hidden at 9"', () => { expect(sees(GHOUL)).toBe(true); });
});

describe('White Court Archer (9133)', () => {
  it('mon.white-court-archer (9133): 14 HP, AV 0, and a whole activation: the volley on whom the soldiers have pinned', () => {
    const t = field(['A.......W', 'G'], { W: ARCHER, G: GUARD });
    expect(t.u('W')).toMatchObject({ hp: 14, lvl: 3 });
    expect(av(t, 'W')).toBe(0);
    t.dice([10, 3, 'Frostbow'], [10, 7, 'Frostbow']).start('W');
    expect([t.u('A').hp, attacks(t), at(t, 'W')]).toEqual([28, ['Frostbow>A'], [8, 0]]);
  });
  it('mon.white-court-archer.frostbow (9142): Ranged 18", 1d10 + 5 piercing', () => {
    expect(DATA.attacks.get('mon.white-court-archer.frostbow')).toMatchObject({ range: 18 });
    // 12" is as far as they perceive (7661), and they loose from where they stand.
    const t = field([`A${'.'.repeat(11)}W`], { W: ARCHER }).dice([10, 4, 'Frostbow']).start('W');
    expect([t.u('A').hp, at(t, 'W')]).toEqual([31, [12, 0]]);
  });
  it('mon.white-court-archer.undead (9145): Immune to the four conditions', () => { expect(takes(field(['A...W'], { W: ARCHER }), 'W', [...FOUR, 'prone'])).toEqual(['prone']); });
  it('mon.white-court-archer.ice-glide (9146): ice costs nothing more', () => { expect(ice(ARCHER)).toBe(4); });
  it('mon.white-court-archer.focused-volley (9147): Advantage within 8" on a target Engaged by a White Court ally, not at 9", not by others, not unengaged', () => {
    const go = (rows: string[], g: string = GUARD): boolean => adv(field(rows, { W: ARCHER, G: g }).start('W')).includes('Focused Volley');
    expect([go(['A.......W', 'G']), go(['A........W', 'G']), go(['A.......W', 'G'], GHOUL), go(['A.......W', '...G'])]).toEqual([true, false, false, false]);
  });
});

describe('Blackfire Hound (9149)', () => {
  it('mon.blackfire-hound (9149): 25 HP, and a whole activation: it runs 6", bites, and leaves embers on the last square that it left', () => {
    const t = field(['A......W'], { W: HOUND });
    expect(t.u('W')).toMatchObject({ hp: 25, lvl: 4, sz: 1 });
    t.dice([8, 4, 'Bite'], [4, 2, 'Bite']).start('W');
    expect([at(t, 'W'), t.u('A').hp]).toEqual([[1, 0], 30]);
    expect(t.s.zones.filter((z) => z.name === 'Ember Trail').map((z) => z.cells)).toEqual([[t.sq(2, 0)]]);
    t.end();
    t.round();
    expect(t.s.zones.filter((z) => z.name === 'Ember Trail')).toEqual([]);
  });
  it('mon.blackfire-hound.black-flame-bite (9158): 1d8 + 4 piercing and 1d4 fire', () => {
    const t = field(['AW'], { W: HOUND }, { A: { av: 1 } }).dice([8, 4, 'Bite'], [4, 3, 'Bite']).start('W');
    expect(t.u('A').hp).toBe(40 - 7 - 3);
  });
  it('mon.blackfire-hound.pack-tactics (9161): two base dice of the Bite with another ally at the target', () => {
    expect([adv(field(['WAX'], { W: HOUND, X: HOUND }).start('W')), adv(field(['WA.X'], { W: HOUND, X: HOUND }).start('W'))]).toEqual(['Pack Tactics', '']);
  });
  it('mon.blackfire-hound.unholy-flame (9162): their fire is not reduced by Resistance or Immune, in the Bite and in the embers, and others still resist', () => {
    const bite = (r: string): number => { const t = field(['AW'], { W: HOUND, A: { m: r, side: 0 } as Who }); t.set((s) => { const a = s.units[t.id('A')]; a.hp = 30; a.hpMax = 30; a.av = 0; }); t.dice([8, 4, 'Bite'], [4, 3, 'Bite'], ...(r === HOUND ? [] : [[6, 2, 'Fire Form'] as [number, number, string]])).start('W'); return 30 - t.u('A').hp; };
    // A Blackfire Hound is Resistant to fire itself, and a Fire Elemental is Immune (and answers a melee attack with 1d6 of its own, 9581).
    expect([bite(HOUND), bite('mon.fire-elemental')]).toEqual([11, 11]);
    const t = field(['A......W'], { W: HOUND }).dice([8, 4, 'Bite'], [4, 2, 'Bite']).start('W').end();
    expect(hurt(t, 'W', 'fire', 8)).toBe(4);
    // The embers burn another hound, which is Resistant, in full.
    const rows = ['A....W', ...Array(13).fill('......'), '.X.Y..'];
    const e = field(rows, { W: HOUND, X: { m: HOUND, side: 0 } as Who, Y: HOUND });
    e.dice([8, 4, 'Bite'], [4, 2, 'Bite']).start('W').end();
    e.set((q) => { q.units[e.id('X')].sq = e.sq(2, 1); q.units[e.id('Y')].sq = e.sq(2, 2); });
    const was = e.u('X').hp;
    e.dice([4, 3, 'Ember']).run((g) => { g.push('forced', { u: e.id('X'), k: 'push', d: 1, from: e.id('Y'), by: e.id('Y'), sid: -1 }); });
    expect(was - e.u('X').hp).toBe(3);
  });
  it('mon.blackfire-hound.ember-trail (9163): 4" straight and not 3", 1d4 fire for whoever enters, even an ally', () => {
    const three = field(['A...W'], { W: HOUND }).start('W');
    expect(three.s.zones).toEqual([]);
    const t = field(['A....W', '......'], { W: HOUND }).dice([8, 4, 'Bite'], [4, 2, 'Bite']).start('W').end();
    expect(t.s.zones.map((z) => z.cells)).toEqual([[t.sq(2, 0)]]);
    const u = field(['A....W', '.....X'], { W: HOUND, X: HOUND });
    u.dice([8, 4, 'Bite'], [4, 2, 'Bite']).start('W').end();
    const was = u.u('A').hp;
    u.dice([4, 3, 'Ember']).start('A').move(2, 0);
    expect(was - u.u('A').hp).toBe(3);
  });
  it('mon.blackfire-hound.keen-senses (9164): nobody stays Hidden at 9"', () => { expect(sees(HOUND)).toBe(true); });
  it('mon.blackfire-hound.resistant (9165): half fire damage, all of ice', () => {
    const t = field(['A...W'], { W: HOUND });
    expect([hurt(t, 'W', 'fire'), hurt(t, 'W', 'ice')]).toEqual([4, 9]);
  });
});

describe('Ice Wraith (9167)', () => {
  it('mon.ice-wraith (9167): 18 HP, and a whole activation: through a wall to its victim, the touch, and Slowed', () => {
    const t = field(['A.i..W', '..i...', '..i...', '..i...', '..i...', '..i...'], { W: WRAITH });
    expect(t.u('W')).toMatchObject({ hp: 18, lvl: 4, sz: 1 });
    t.dice([8, 2, 'Frost Touch'], [8, 3, 'Frost Touch'], [8, 4, 'Frost Touch'], [20, 2, 'Frost Touch']).start('W');
    expect([at(t, 'W'), t.u('A').hp, has(t, 'A', 'slowed')]).toEqual([[1, 0], 31, true]);
  });
  it('mon.ice-wraith.frost-touch (9176): 3d8 ice, a SPI Check only after damage, and no Slowed on a pass', () => {
    const t = field(['AW'], { W: WRAITH }).dice([8, 2, 'Frost Touch'], [8, 3, 'Frost Touch'], [8, 4, 'Frost Touch'], [20, 18, 'Frost Touch']).start('W');
    expect([t.u('A').hp, has(t, 'A', 'slowed'), t.left]).toEqual([31, false, 0]);
    const none = field(['AW'], { W: WRAITH, A: { m: WRAITH, side: 0 } as Who }).dice([8, 2, 'Frost Touch'], [8, 3, 'Frost Touch'], [8, 4, 'Frost Touch']).start('W');
    expect([has(none, 'A', 'slowed'), none.last.filter((e) => e.t === 'check')]).toEqual([false, []]);
  });
  it('mon.ice-wraith.fly (9179): flies at 8", beyond its 4" on foot', () => {
    const t = field(['A........W'], { W: WRAITH }).start('W');
    expect([notes(t)[0].mode, at(t, 'W')]).toEqual(['fly', [1, 0]]);
  });
  it('mon.ice-wraith.incorporeal (9180): half of non-magical weapon damage, all of a magical one, through walls, never ending in one', () => {
    const hit = (qual?: string[]): number => { const t = field(['AW'], { W: WRAITH }, { A: armed('wpn.dagger', qual) }); t.set((s) => { s.units[t.id('W')].av = 0; }); t.start('A').dice([4, 2]).act('attack:0', 'W'); return 18 - t.u('W').hp; };
    expect([hit(), hit(['qual.w.enchanted-1'])]).toEqual([2, 6]);
    const t = field(['A.i..W', '..i...', '..i...', '..i...', '..i...'], { W: WRAITH }).start('W');
    expect(at(t, 'W')).toEqual([1, 0]);
  });
  it('mon.ice-wraith.undead (9181): Immune to the four conditions', () => { expect(takes(field(['A...W'], { W: WRAITH }), 'W', [...FOUR, 'prone'])).toEqual(['prone']); });
  it('mon.ice-wraith.ice-glide (9182): ice costs nothing more on foot', () => { expect(ice(WRAITH)).toBe(4); });
  it('mon.ice-wraith.immune (9183): no ice and no poison damage', () => {
    const t = field(['A...W'], { W: WRAITH });
    expect([hurt(t, 'W', 'ice'), hurt(t, 'W', 'poison'), hurt(t, 'W', 'fire', 8)]).toEqual([0, 0, 8]);
  });
  it('mon.ice-wraith.darkvision (9184): 9" in the dark, not 10"', () => {
    const go = (gap: number): boolean => { const t = field([`W${'.'.repeat(gap - 1)}A`], { W: WRAITH }, {}, { dark: true }); return view(t.s, t.u('W'), t.u('A')).cover; };
    expect([go(9), go(10)]).toEqual([false, true]);
  });
});

describe('White Court Sentinel (9186)', () => {
  it('mon.white-court-sentinel (9186): 31 HP, AV 2, and a whole activation: beside their court they do not move, strike, and keep the Stance', () => {
    const t = field(['AW..', '.G..'], { W: SENT, G: GUARD });
    expect(t.u('W')).toMatchObject({ hp: 31, lvl: 4, sz: 1 });
    expect(av(t, 'W')).toBe(2);
    t.dice([8, 5, 'Greatshield']).start('W').end();
    // The Guard: 1, +1 for the Shield Wall beside the Sentinel, +1 for Guardian Stance.
    expect([t.u('A').hp, at(t, 'W'), av(t, 'G')]).toEqual([32, [1, 0], 3]);
  });
  it('mon.white-court-sentinel.form-the-line (9195): with an ally within 3" and no enemy in reach, the step is not valid (R-07)', () => {
    // Corrected by the auditor. 7681: "An AI Step is otherwise valid only if its trigger is met and every required target, route, attack, and placement is legal."
    // 9195 has no "if able", so without an enemy in reach the standard script goes on: 4" toward the nearest, who is then adjacent, and the attack.
    const t = field(['A....W', '....G.'], { W: SENT, G: GUARD }).start('W');
    expect([at(t, 'W'), attacks(t), notes(t)[0].by]).toEqual([[1, 0], ['Greatshield Bash>A'], 'visible']);
  });
  it('mon.white-court-sentinel.form-the-line (9195): without one, or with one 4" away, they advance on the nearest enemy and attack', () => {
    const t = field(['A...W', '.....', '.....', '.....', '....G'], { W: SENT, G: GUARD }).dice([8, 5, 'Greatshield']).start('W');
    expect([at(t, 'W'), t.u('A').hp]).toEqual([[1, 0], 32]);
    const two = field(['A.....W..B'], { W: SENT }).start('W');
    expect(at(two, 'W')).toEqual([8, 0]);
  });
  it('mon.white-court-sentinel.form-the-line (9195): with an ally near, the enemy in reach is attacked', () => {
    const t = field(['.AW.B', '..G..'], { W: SENT, G: GUARD }).dice([8, 5, 'Greatshield'], [8, 5, 'Greatshield']).start('W');
    expect([attacks(t), at(t, 'W')]).toEqual([['Greatshield Bash>A'], [2, 0]]);
  });
  it('mon.white-court-sentinel.greatshield-bash (9198): 1d8 + 3 blunt', () => { expect(field(['AW'], { W: SENT }).dice([8, 4, 'Greatshield']).start('W').u('A').hp).toBe(33); });
  it('mon.white-court-sentinel.undead (9201): Immune to the four conditions', () => { expect(takes(field(['A...W'], { W: SENT }), 'W', [...FOUR, 'prone'])).toEqual(['prone']); });
  it('mon.white-court-sentinel.ice-glide (9202): ice costs nothing more', () => { expect(ice(SENT)).toBe(4); });
  it('mon.white-court-sentinel.stalwart (9203): no rider from a melee Critical Hit', () => { expect(crit(SENT)).toBe(false); });
  it('mon.white-court-sentinel.guardian-stance (9204): +1 AV to White Court allies within 3", not themselves, not at 4", not others', () => {
    const go = (rows: string[], g: string = GUARD): number => av(field(rows, { W: SENT, G: g }), 'G');
    expect([go(['W..G.A']), go(['W...GA']), go(['W.G..A'], GHOUL), go(['W.G..A'], 'mon.the-frost-bailiff-magistrate') - av(field(['..G..A'], { G: 'mon.the-frost-bailiff-magistrate' }), 'G')]).toEqual([2, 1, 1, 0]);
    expect(av(field(['W.G.A'], { W: SENT, G: GUARD }), 'W')).toBe(2);
    expect(av(field(['WXG.A'], { W: SENT, X: SENT, G: GUARD }), 'G')).toBe(3);
  });
  it('mon.white-court-sentinel.guardian-stance (9204): lost by moving in their activation, and back after one without movement', () => {
    const t = field(['A......W', '.......G'], { W: SENT, G: GUARD });
    // The Guard stands beside them: 1, the Shield Wall, and the Stance.
    expect(av(t, 'G')).toBe(3);
    t.set((s) => { s.units[t.id('G')].hp = 0; });
    t.dice().start('W').end();
    expect(at(t, 'W')).not.toEqual([7, 0]);
    t.set((s) => { const g = s.units[t.id('G')], w = s.units[t.id('W')]; g.hp = 16; g.sq = w.sq + s.map.w; });
    expect(av(t, 'G')).toBe(2);
    t.round();
    // An enemy in reach, so that they stand and attack.
    t.set((s) => { s.units[t.id('A')].sq = s.units[t.id('W')].sq - 1; const g = s.units[t.id('G')]; g.sq = s.units[t.id('W')].sq + s.map.w; });
    t.free().start('W');
    t.set((s) => { const g = s.units[t.id('G')], w = s.units[t.id('W')]; g.sq = w.sq + s.map.w; });
    expect(av(t, 'G')).toBe(3);
  });
});
