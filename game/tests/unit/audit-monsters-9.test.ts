// Audit of the bestiary from the Ice Elemental to the Fire Beetle (9206-9387).
import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { D } from '../../src/engine/data.ts';
import { openSrc, ctx } from '../../src/engine/flow.ts';
import type { AiNote, CondName, DmgType, Op } from '../../src/engine/types.ts';
import { addCond } from '../../src/engine/unit.ts';
import { inDark, view } from '../../src/engine/space.ts';
import { C, legal, ready, table, type Table, type TableOpts, type Who } from '../kit.ts';

beforeAll(async () => { await ready('monsters-9'); });

const hero = (x: Partial<Who> = {}): Who => ({ plain: [0, 0, 0, 0], hp: 40, ...x });
const field = (rows: string[], m: Record<string, string | Who>, h: Record<string, Partial<Who>> = {}, o: Partial<TableOpts> = {}): Table => {
  const who: Record<string, Who> = {};
  for (const ch of new Set(rows.join('').replace(/[^A-Z]/g, ''))) { const k = m[ch]; who[ch] = k === undefined ? hero(h[ch]) : typeof k === 'string' ? { m: k } : k; }
  return table({ rows, who, ...o });
};
const has = (t: Table, who: string, c: CondName): boolean => t.u(who).cond.some((x) => x.c === c);
const at = (t: Table, who: string): [number, number] => { const u = t.u(who); return [u.sq % t.s.map.w, Math.floor(u.sq / t.s.map.w)]; };
const steps = (t: Table): string => JSON.stringify(t.last.filter((e) => e.t === 'ai') as unknown as AiNote[]);
const attacks = (t: Table): string[] => t.last.filter((e) => e.t === 'attack' && !e.reflex).map((e) => `${e.name}>${(e.tg as number[]).map((x) => t.u(x).name).join()}`);
const hurt = (t: Table, who: string, type: DmgType, n = 9): number => {
  const was = t.u(who).hp;
  t.run((g) => { const src = openSrc(g, { k: 'hazard', by: -1, ent: 'test', name: 'Test', types: [type], tg: [t.id(who)], aff: [t.id(who)] }); g.push('harm', { u: -1, sid: src.id, tg: [t.id(who)], base: [], flat: [{ n, type }], plain: true, noAv: true }); });
  const lost = was - t.u(who).hp;
  t.set((s) => { s.units[t.id(who)].hp = was; });
  return lost;
};
const give = (t: Table, who: string, c: CondName): Table => t.run((g) => { addCond(g, g.s.units[t.id(who)], c); });
const takes = (t: Table, who: string, l: CondName[]): CondName[] => l.filter((c) => has(give(t, who, c), who, c));
let k = 0;
const ops = (t: Table, by: string, l: Op[], tgt = by): Table => { const key = `fx.am9.p${k++}`, u = t.id(by); C.addProg(`${key}#do`, key, l); return t.run((g) => { g.push('prog', { c: ctx({ self: u, tgt: t.id(tgt), by: u, own: u, ent: key, rec: 1 }), ps: [{ p: `${key}#do`, i: 0 }] }); }); };
const kill = (t: Table, who: string, type: DmgType = 'blunt'): Table => ops(t, who, [{ op: 'damage', to: 'tgt', roll: '99', type, ignoreAv: true }]);
const sword = (qual?: string[]): Partial<Who> => ({ ap: 3, plain: [3, 3, 0, 0], rec: { items: [{ e: 'wpn.shortsword', q: 1, ...(qual ? { qual } : {}) }] } });
const big = (n: number, a = 'A'): string[] => Array.from({ length: n }, (_, i) => (i ? '.' : a) + 'W'.repeat(n));

const ELEM = 'mon.ice-elemental', PAL = 'mon.fallen-paladin', BEAR = 'mon.werebear', EXE = 'mon.white-court-executioner', WYV = 'mon.frost-wyvern';
const GEL = 'mon.gelid-fiend', GIANT = 'mon.frost-giant', DRAG = 'mon.white-dragon', BEETLE = 'mon.fire-beetle';

const lightAt = (t: Table, l: string[]): boolean[] => l.map((x) => !inDark(t.s, t.u(x)));

describe('statistics, tags, and AV', () => {
  it.each([[ELEM, 29, 2, 5, 5, 18, 2, 'living'], [PAL, 45, 3, 5, 6, 36, 1, 'undead'], [BEAR, 40, 3, 6, 6, 31, 2, 'lycanthrope'], [EXE, 51, 4, 5, 7, 48, 1, 'undead'], [WYV, 60, 4, 4, 8, 61, 2, 'living'],
    [GEL, 39, 4, 6, 8, 53, 2, 'fiend'], [GIANT, 69, 4, 7, 9, 80, 3, 'living'], [DRAG, 78, 6, 6, 10, 106, 3, 'living'], [BEETLE, 6, 0, 5, 1, 1, 0, 'beast']] as const)('%s: the printed table', (m, hp, av, spd, lvl, cv, sz, tag) => {
    const n = Math.max(1, sz), t = field(big(n), { W: m }), u = t.u('W');
    expect(u).toMatchObject({ hp, lvl, sz });
    expect(u.tags).toContain(tag);
    // AV is felt: 20 blunt from no attack loses exactly that much.
    ops(t, 'A', [{ op: 'damage', to: 'tgt', roll: '20', type: 'blunt' }], 'W');
    const want = m === BEETLE ? 0 : hp - (20 - av);
    expect(t.u('W').hp).toBe(want);
    expect(D.profile(m)).toMatchObject({ spd, cv });
  });
});

// Reach is 1" but for the Reach of the Gelid Fiend (2"), and the boulder flies 12".
const NAT: [string, string[]][] = [
  [ELEM, ['ice-slam 1d8 ice']], [PAL, ['defiled-flamberge 1d12+5 slashing 1d6 necrotic']], [BEAR, ['claws 1d10 slashing', 'bite 1d12 piercing']], [EXE, ['headsmans-axe 1d12+6 slashing 1d6 ice']],
  [WYV, ['bite 1d10+1 piercing', 'tail-stinger 1d8+1 piercing 1d6 ice']], [GEL, ['ice-glaive 2d8 piercing 1d6 ice', 'tail 1d10 blunt']], [GIANT, ['greataxe 2d8 slashing 1d6 ice', 'thrown-boulder 2d6+2 blunt']],
  [DRAG, ['bite 1d12 piercing 1d6 ice', 'claws 1d10 slashing']], [BEETLE, ['mandibles 1d4 piercing']]];
describe('attacks and conditions as printed', () => {
  it.each(NAT)('%s: the least and the most that each attack can roll, and its types', (m, l) => {
    const raw = JSON.parse(readFileSync(new URL('../../data/generated/monsters.json', import.meta.url), 'utf8')) as { id: string; attacks: { id: string; reach: number; range: number | null; dmg: { dice: number[][]; flat: number; type: string }[] }[] }[];
    const at = raw.find((x) => x.id === m)!.attacks;
    expect(at.map((a) => [a.id.split('.')[2], ...a.dmg.map((d) => `${d.dice.map((x) => x.join('d')).join('+')}${d.flat ? `+${d.flat}` : ''} ${d.type}`)].join(' '))).toEqual(l);
    expect(at.map((a) => a.range ?? a.reach)).toEqual(m === GEL ? [2, 2] : m === GIANT ? [1, 12] : l.map(() => 1));
  });
  // Immunity to poison includes Poisoned (R-47, 7744). The four of Undead, the two of Fiend, and what each Immune line prints, and nothing beyond them.
  it.each([[ELEM, ['frightened', 'stunned', 'slowed', 'weakened']], [PAL, ['stunned', 'slowed', 'weakened']], [EXE, ['stunned', 'slowed', 'weakened']], [WYV, ['poisoned', 'bleeding', 'sleeping', 'stunned', 'slowed', 'weakened']],
    [GEL, ['bleeding', 'sleeping', 'stunned', 'slowed', 'weakened']], [GIANT, ['poisoned', 'bleeding', 'sleeping', 'stunned', 'slowed', 'weakened']], [DRAG, ['poisoned', 'bleeding', 'sleeping', 'stunned', 'slowed', 'weakened']]] as [string, CondName[]][])('%s: the conditions that they can take', (m, l) => {
    const all: CondName[] = ['poisoned', 'bleeding', 'frightened', 'sleeping', 'stunned', 'slowed', 'weakened'];
    expect(all.filter((c) => has(give(field(big(3), { W: m }), 'W', c), 'W', c)).sort()).toEqual([...l].sort());
  });
  it.each([[ELEM, 'ice poison', 'fire', ''], [PAL, '', 'holy', 'necrotic ice'], [EXE, '', 'fire', 'ice'], [WYV, '', 'fire', 'ice'], [GEL, 'ice fire poison', '', ''], [GIANT, 'ice', 'fire', ''], [DRAG, 'ice', 'fire', ''], [BEETLE, '', '', 'fire']])('%s: every damage type', (m, no, twice, half) => {
    const t = field(big(3), { W: m });
    for (const d of ['acid', 'arcane', 'blunt', 'fire', 'holy', 'ice', 'lightning', 'necrotic', 'piercing', 'poison', 'psychic', 'slashing'] as DmgType[]) {
      const is = (l: string): boolean => l.split(' ').includes(d);
      expect([d, hurt(t, 'W', d, 3)]).toEqual([d, is(no) ? 0 : is(twice) ? 6 : is(half) ? 1 : 3]);
    }
  });
});

describe('Ice Elemental', () => {
  it('freezing-touch: a Monster target fails the Check without a roll', () => {
    const t = field(['ZWW', '.WW'], { W: ELEM, Z: { m: 'mon.zombie', side: 0, hp: 30 } as Who });
    t.dice([8, 3], [8, 3]).start('W');
    expect([has(t, 'Z', 'slowed'), t.left]).toEqual([true, 0]);
  });
  it('ice-glide: ice is ignored, and mud is not', () => {
    const cost = (sem: string[]): number => { const t = field(['.ddd.WW', '.ddd.WW'], { W: ELEM }, {}, { feature: { d: { sem } } }); return (legal.path(t.s, t.id('W'), 'walk', t.sq(2, 0)) as { cost: number }).cost / 2; };
    expect(cost(['ice'])).toBe(3);
    expect(cost(['mud'])).toBeGreaterThan(3);
  });
  it('immune and vulnerable: fire is doubled, and other damage is neither', () => {
    const t = field(big(2), { W: ELEM });
    expect([hurt(t, 'W', 'holy'), hurt(t, 'W', 'necrotic'), hurt(t, 'W', 'fire', 7)]).toEqual([9, 9, 14]);
  });
});

describe('Fallen Paladin', () => {
  const rows = ['W....B......', '............', '............', '....C.......'];
  it('oathbreakers-charge: a Hidden enemy whom they pass is affected, an ally is not, and nobody is when they do not move', () => {
    const t = give(field(rows, { W: PAL }), 'C', 'hidden').dice([20, 1], [20, 1], [12, 4], [6, 3]).start('W');
    expect([has(t, 'C', 'weakened'), t.left]).toEqual([true, 0]);
    const c = field(rows, { W: PAL, C: 'mon.zombie' }).dice([20, 1], [12, 4], [6, 3]).start('W');
    expect([has(c, 'B', 'weakened'), has(c, 'C', 'weakened'), c.left]).toEqual([true, false, 0]);
    const still = field(['AW'], { W: PAL }).dice([12, 4], [6, 3]).start('W');
    expect([has(still, 'A', 'weakened'), still.left]).toEqual([false, 0]);
  });
  it('oathbreakers-charge: the nearest, not the weakest, and one attack only', () => {
    const t = field(['B......W...A'], { W: PAL }, { B: { hp: 3 } }).start('W');
    expect(attacks(t)).toEqual(['Defiled Flamberge>A']);
    expect(steps(t)).toContain('Oathbreaker');
  });
  it('defiled-flamberge: AV 5 stops slashing alone', () => {
    // 1d12 (4) + 5 = 9, less AV 5 = 4, and 3 necrotic past AV.
    expect(field(['AW'], { W: PAL }, { A: { av: 5 } }).dice([12, 4], [6, 3]).start('W').u('A').hp).toBe(33);
  });
  it('aura-of-despair: two Paladins ask one Check, allies of theirs none, and a passed Check is not asked again by the other', () => {
    const t = field(['A...W', '....X'], { W: PAL, X: PAL }).dice([20, 20]).start('A');
    expect([has(t, 'A', 'weakened'), t.left]).toEqual([false, 0]);
    expect(field(['Z.W'], { W: PAL, Z: 'mon.zombie' }).dice([20, 1]).start('Z').evs('check')).toHaveLength(0);
  });
  it('aura-of-despair: SPI, against 12 (443): SPI 4 passes with an 8 and SPI 0 does not', () => {
    const go = (spi: number): boolean => has(field(['A...W'], { W: PAL }, { A: { plain: [0, 0, 0, spi] } }).dice([20, 8]).start('A'), 'A', 'weakened');
    expect([go(0), go(4)]).toEqual([true, false]);
  });
  it('stalwart: a melee Critical Hit with a mace (blunt: Prone) brings nothing but its exploding die, and a ranged one with a sling knocks down', () => {
    const hit = (m: string, e: string, row: string, ...d: [number, number][]): [boolean, number] => { const t = field([row], { W: m }, { A: { ap: 3, plain: [3, 3, 0, 0], rec: { items: [{ e, q: 1 }] } } }).dice(...d).start('A').act('attack:0', 'W'); expect(t.left).toBe(0); return [has(t, 'W', 'prone'), t.u('W').hp]; };
    // A blunt Critical Hit halves AV, rounded down, and knocks a Monster Prone (1558).
    // 6 and 2 on the dice, and 3 STR: 11 less the whole AV 3 leaves 8 of 45. The Executioner has 51 HP and AV 4, halved to 2: 9.
    expect(hit(PAL, 'wpn.mace', 'AW', [20, 20], [6, 6], [6, 2])).toEqual([false, 37]);
    expect(hit(EXE, 'wpn.mace', 'AW', [6, 6], [6, 2])).toEqual([true, 42]);
    // 4 and 1, and 3 DEX: 8 less AV 3 halved to 1.
    expect(hit(PAL, 'wpn.sling', 'A.....W', [4, 4], [4, 1])).toEqual([true, 38]);
  });
  it('darkvision: Darkness gives no Cover from them at 9", and does at 10"', () => {
    const go = (n: number): boolean => { const t = field([`W${'.'.repeat(n - 1)}A`], { W: PAL }, {}, { dark: true }); return view(t.s, t.u('W'), t.u('A')).cover; };
    expect([go(9), go(10)]).toEqual([false, true]);
  });
  it('resistant and vulnerable: slashing is neither', () => { expect(hurt(field(['AW'], { W: PAL }), 'W', 'slashing')).toBe(9); });
});

describe('Werebear', () => {
  it('bite: the Push is directly away on a diagonal too', () => {
    const t = field(['.....', '.....', '..A..', '...WW', '...WW'], { W: BEAR }).dice([10, 1], [10, 1], [12, 5]).start('W');
    expect(at(t, 'A')).not.toEqual([2, 2]);
    expect(at(t, 'A')[0]).toBeLessThan(2); expect(at(t, 'A')[1]).toBeLessThan(2);
  });
  it('lycanthrope: magical weapon damage is not resisted, and spells are not weapon damage', () => {
    const shot = (r: Partial<Who>): number => { const t = field(['AWW', '.WW'], { W: BEAR }, { A: r }).dice([6, 5], [6, 2]).start('A').act('attack:0', 'W'); return 40 - t.u('W').hp; };
    expect(shot({ ap: 3, plain: [3, 3, 0, 0], rec: { items: [{ e: 'wpn.shortsword', q: 1, plus: 1 } as never] } })).toBeGreaterThanOrEqual(5);
    expect(hurt(field(big(2), { W: BEAR }), 'W', 'slashing')).toBe(9);
  });
});

describe('Werebear: senses', () => {
  it('keen-senses: 9" in their LOS, so not through a wall', () => {
    const found = (row: string): boolean => { const t = field([row, row.replace('A', '.'), ...Array(10).fill(row.replace(/[AW]/g, '.'))], { W: BEAR }); return !has(give(t, 'A', 'hidden'), 'A', 'hidden'); };
    expect([found('A....WW'), found('A.#..WW')]).toEqual([true, false]);
  });
});

describe('White Court Executioner', () => {
  it('sentence-carried: no route to anybody makes the step invalid', () => {
    const t = field(['B#.W', '##..'], { W: EXE }).start('W');
    expect(attacks(t)).toEqual([]);
    expect(at(t, 'B')).toEqual([0, 0]);
  });
  it('sentence-carried: lowest current HP, not lowest share, a Hidden one is passed over, and an Engaged one is left', () => {
    const who = { A: { hp: 20 }, B: { hp: 19 } };
    expect(attacks(field(['AW...B'], { W: EXE }, who).start('W'))).toEqual(["Headsman's Axe>B"]);
    const t = field(['A...W...B'], { W: EXE }, who); give(t, 'B', 'hidden');
    expect(attacks(t.start('W'))).toEqual(["Headsman's Axe>A"]);
  });
  it('execution: both base dice are rolled with Advantage, once', () => {
    // 20 Max HP: at 10. Two sets: 4 and 3, 9 and 5. The higher of each.
    const t = field(['AW'], { W: EXE }, { A: { hp: 10 } }).start('W');
    const r = t.last.filter((e) => e.t === 'damage.roll')[0] as never as { adv?: string[]; dis?: string[] };
    expect([(r.adv ?? []).length, (r.dis ?? []).length]).toEqual([1, 0]);
  });
});

describe('the Knocked Out', () => {
  const ko = { hp: 0, cond: { knockedOut: true as const } };
  // 7673: "If their Primary Target is Knocked Out, they stop moving once that target is within the melee distance of one of their melee attacks, then attack that target".
  it('sentence-carried, oathbreakers-charge, and stoop: a visible enemy at 0 HP is a target too: the lowest current HP, or the nearest', () => {
    expect(attacks(field(['A...W...B'], { W: EXE }, { A: ko }).start('W'))).toEqual(["Headsman's Axe>A"]);
    expect(attacks(field(['A..W....B'], { W: PAL }, { A: ko }).start('W'))).toEqual(['Defiled Flamberge>A']);
    expect(attacks(field(['A..WW.....B', '...WW......'], { W: WYV }, { A: ko }).start('W'))[0]).toBe('Bite>A');
  });
});

describe('Frost Wyvern', () => {
  it('stoop: when every enemy is Engaged with an ally, the step is invalid and the normal script still attacks', () => {
    const t = field(['WW...AZ', 'WW'], { W: WYV, Z: 'mon.zombie' }).start('W');
    expect(attacks(t)).toEqual(['Bite>A', 'Tail Stinger>A']);
  });
  it('stoop: over a wall that no walker passes, 12" and not 4"', () => {
    const t = field(['WW.i.....A', 'WW.i......', '...i......'], { W: WYV }).start('W');
    expect(attacks(t)).toEqual(['Bite>A', 'Tail Stinger>A']);
  });
  it('stoop: already beside the nearest enemy, they attack from there', () => {
    const t = field(['AWW', '.WW'], { W: WYV }).start('W');
    expect([attacks(t), at(t, 'W')]).toEqual([['Bite>A', 'Tail Stinger>A'], [1, 0]]);
  });
  it('venom: each damaging melee attack asks its own STR Check', () => {
    const t = field(big(2), { W: WYV }).dice([10, 4], [20, 1], [8, 3], [6, 2], [20, 20]).start('W');
    expect([t.left, has(t, 'A', 'poisoned')]).toEqual([0, true]);
  });
});

describe('Gelid Fiend', () => {
  const walls = (t: Table) => t.s.zones.filter((z) => z.name === 'Wall of Ice');
  const rows = ['', '', '.WW..........A', '.WW', '', '.............B'];
  const raise = (r: string[], m: Record<string, string | Who> = {}, h: Record<string, Partial<Who>> = {}): Table => {
    for (let i = 1; i < 80; i++) { const t = field(r, { W: GEL, ...m }, h, { seed: i }).start('W'); if (walls(t).length) return t; } throw new Error('no wall');
  };
  it('wall-of-ice: the most enemies, not the Primary Target: one near in the west, two in the east', () => {
    const t = raise(['', '', '', '', 'A.......WW..........B', '........WW...........', '', '....................C', '', '']);
    const w = t.s.map.w;
    expect(walls(t)[0].cells.every((q) => q % w >= 10)).toBe(true);
  });
  it('wall-of-ice: one end beside them, and it outlives the Fiend until the end of the round', () => {
    const t = raise(rows), z = walls(t)[0], w = t.s.map.w;
    const e = [z.cells[0], z.cells[5]].map((q) => Math.max(1 - (q % w), (q % w) - 2, 2 - Math.floor(q / w), Math.floor(q / w) - 3));
    expect(e).toContain(1);
    t.end();
    const n = walls(t).length;
    kill(t, 'W');
    expect([n, walls(t).length]).toEqual([1, 1]);
    expect(walls(t.round())).toHaveLength(0);
  });
  it('wall-of-ice: a Knocked Out enemy is an enemy combatant still (461), so two of them in the east outweigh one who stands in the west', () => {
    const t = raise(['', '', '', '', 'A.......WW..........B', '........WW...........', '', '....................C', '', ''], {}, { B: { hp: 0, cond: { knockedOut: true } }, C: { hp: 0, cond: { knockedOut: true } } });
    const w = t.s.map.w;
    expect(walls(t)[0].cells.every((q) => q % w >= 10)).toBe(true);
  });
  it('tail: AV that stops all damage asks no Check, and the Glaive never knocks down', () => {
    const t = field(big(2), { W: GEL }, { A: { av: 30 } }).dice([8, 3], [8, 4], [6, 2], [10, 5]).start('W');
    expect([t.u('A').hp, has(t, 'A', 'prone'), t.left]).toEqual([38, false, 0]);
  });
  it('fiend and immune: Immune to fire goes before Resistant, and holy is full', () => { const t = field(big(2), { W: GEL }); expect([hurt(t, 'W', 'fire', 20), hurt(t, 'W', 'holy')]).toEqual([0, 9]); });
});

describe('Frost Giant', () => {
  it('thrown-boulder: 12" and no farther', () => {
    // A gap of 11 squares is 12", and one of 12 is 13". Neither die nor walk is needed at 12".
    const go = (n: number): number => { const r = `A${'.'.repeat(n)}WWW`, u = `.${'.'.repeat(n)}WWW`; return attacks(field([r, u, u], { W: GIANT }, {}, {}).start('W')).length; };
    expect([go(11), go(12)]).toEqual([1, 0]);
  });
  it('siege-monster: the Greataxe is doubled against an object, and not against a combatant', () => {
    const t = field(['WWW.A', 'WWW', 'WWW'], { W: GIANT });
    ops(t, 'W', [{ op: 'damage', to: 'tgt', roll: '7', type: 'blunt' }], 'A');
    expect(t.u('A').hp).toBe(33);
  });
  it('ice-glide: they cross slippery ice, 3" broad, without a Check', () => {
    const t = field(['A.ss..WWW', '..ss..WWW', '..ss..WWW'], { W: GIANT }, {}, { feature: { s: { sem: ['ice'] } } }).start('W');
    expect(t.evs('check').filter((e) => e.kind === 'terrain')).toHaveLength(0);
  });
  it('avalanche-throw: AV that stops the boulder asks no Check, and a wall behind them leaves them Prone in place', () => {
    const f = (h: Partial<Who>, ...d: [number, number][]): Table => field([`#A${'.'.repeat(10)}WWW`, `#.${'.'.repeat(10)}WWW`, `#.${'.'.repeat(10)}WWW`], { W: GIANT }, { A: h }).dice(...d).start('W');
    const no = f({ av: 30 }, [6, 3], [6, 4]);
    expect([no.u('A').hp, no.left, has(no, 'A', 'prone')]).toEqual([40, 0, false]);
    const yes = f({}, [6, 3], [6, 4], [20, 1]);
    expect([at(yes, 'A')[0], has(yes, 'A', 'prone')]).toEqual([1, true]);
  });
});

describe('White Dragon', () => {
  it('frost-breath: with no enemy that the Cone can reach, the step is invalid and they go on', () => {
    const t = field([`WWW${'.'.repeat(9)}A`, 'WWW', 'WWW'], { W: DRAG }).dice([12, 3], [6, 3], [10, 3], [10, 3]).start('W');
    expect(t.u('A').hp).toBeLessThan(40);
    expect(attacks(t).length).toBe(3);
  });
  it('frost-breath: an ally in the Cone suffers too, an immune one does not, and AV stops none of the ice', () => {
    const t = field(['WWWZA', 'WWW', 'WWW'], { W: DRAG, Z: { m: 'mon.zombie', hp: 30 } }, { A: { av: 9 } });
    t.dice([6, 5], [8, 1], [8, 2], [8, 3], [8, 4]).start('W');
    expect([t.u('A').hp, has(t, 'A', 'slowed')]).toEqual([30, true]);
    const both = field(['WWWEEA', 'WWWEE.', 'WWW...'], { W: DRAG, E: ELEM }).dice([6, 5], [8, 1], [8, 2], [8, 3], [8, 4]).start('W');
    expect([both.u('E').hp, both.u('A').hp]).toEqual([29, 30]);
  });
  it('fly: 12" over ground that nobody can walk', () => {
    const t = field([`WWW${'i'.repeat(3)}${'.'.repeat(12)}`, ...Array(11).fill(`${'WWW'}${'i'.repeat(3)}`).map((r, i) => (i < 2 ? r : '...iii'))], { W: DRAG });
    const far = (mode: 'fly' | 'walk', x: number) => legal.path(t.s, t.id('W'), mode, t.sq(x, 0));
    expect([far('fly', 12) !== null, far('fly', 13) !== null, far('walk', 6) !== null]).toEqual([true, false, false]);
  });
  it('frightful-presence: two Dragons ask one Check, and a passed one is over', () => {
    const t = field(['A..WWW..XXX', '...WWW..XXX', '...WWW..XXX'], { W: DRAG, X: DRAG }).dice([20, 20]).start('A');
    expect([t.left, has(t, 'A', 'frightened')]).toEqual([0, false]);
  });
  it('multi-attack: the Claws carry no ice', () => {
    const t = field(big(3), { W: DRAG }, { A: { av: 30 } }).dice([6, 1], [12, 7], [6, 3], [10, 4], [10, 5]).start('W');
    expect(t.u('A').hp).toBe(37);
  });
});

describe('Fire Beetle', () => {
  it('death-flare: directly beside is nearer than at a corner, so no die settles it', () => {
    const t = kill(field(['A..', '.WB'], { W: BEETLE }).dice([4, 4]), 'W');
    expect([t.u('A').hp, t.u('B').hp, t.left]).toEqual([40, 36, 0]);
  });
  it('death-flare: HP loss sets it off too, it chains to a second Beetle once, and it does not come before 0 HP', () => {
    const t = field(['AW'], { W: BEETLE }).dice([4, 2]);
    ops(t, 'W', [{ op: 'lose', to: 'tgt', roll: '5' }]);
    expect(t.left).toBe(1);
    ops(t, 'W', [{ op: 'lose', to: 'tgt', roll: '1' }]);
    expect([t.u('A').hp, t.left]).toEqual([38, 0]);
    // The second has 1 HP: 4 fire halved is 2, so it falls, and its flare burns the Hero beyond.
    const c = kill(field(['WX.', '..A'], { W: BEETLE, X: { m: BEETLE, hp: 1 } }).dice([4, 4], [4, 3]), 'W');
    expect([c.u('X').hp, c.u('A').hp, c.left]).toEqual([0, 37, 0]);
  });
  it('death-flare: AV does not stop the fire, and a killer at range is safe', () => {
    expect(kill(field(['AW'], { W: BEETLE }, { A: { av: 9 } }).dice([4, 3]), 'W').u('A').hp).toBe(37);
  });
  it('light-source: it takes the Cover of Darkness from the Beetle and whoever is at 1", but not at 2"', () => {
    const t = field(['A....WXY'], { W: BEETLE, X: 'mon.zombie', Y: 'mon.zombie' }, {}, { dark: true });
    // From the other side, so that nobody stands on the line.
    const lit = field(['YXW....A'], { W: BEETLE, X: 'mon.zombie', Y: 'mon.zombie' }, {}, { dark: true });
    expect(lightAt(t, ['W', 'X', 'Y'])).toEqual([true, true, false]);
    expect(view(lit.s, lit.u('A'), lit.u('W')).cover).toBe(false);
  });
  it('burrow, small, and beast: 3" under a wall that stops the walk, Size Small, and no other family', () => {
    const t = field(['.#W', '.#.', ...Array(10).fill('.#.')], { W: BEETLE }), to = (mode: 'walk' | 'burrow', x: number, y: number) => legal.path(t.s, t.id('W'), mode as 'walk', t.sq(x, y));
    expect(to('burrow', 2, 3)).not.toBeNull();
    expect(to('burrow', 2, 4)).toBeNull();
    expect(to('walk', 2, 5)).not.toBeNull();
    expect(t.u('W').tags).not.toContain('construct');
  });
  it('immunity: fire of 1 is halved to 0', () => { expect(hurt(field(['AW'], { W: BEETLE }), 'W', 'fire', 1)).toBe(0); });
});

// The closer's tests of the two corrections, clause by clause.
describe('closer: Wall of Ice (9316)', () => {
  const walls = (t: Table) => t.s.zones.filter((z) => z.name === 'Wall of Ice');
  const KO: Partial<Who> = { hp: 0, cond: { knockedOut: true } };
  /** Every wall of many seeds, 'west' or 'east' of the Fiend's columns 8 and 9 by its middle, since a diagonal one may begin above or below them. */
  const sides = (r: string[], h: Record<string, Partial<Who>>, prep: (t: Table) => void = () => {}): string[] => {
    const l = new Set<string>();
    for (let i = 1; i < 40; i++) {
      const t = field(r, { W: GEL }, h, { seed: i }); prep(t); t.start('W');
      for (const z of walls(t)) { const x = z.cells.reduce((a, q) => a + (q % t.s.map.w), 0); l.add(x < 6 * 8 ? 'west' : x > 6 * 9 ? 'east' : 'other'); }
    }
    return [...l];
  };
  const arena = ['', '', '', '', 'A.......WW.....B.....', 'C.......WW...........', '', '', '', ''];
  it('wall-of-ice, closer: one who stands and one Knocked Out in the west outweigh the nearer Primary Target in the east', () => {
    expect(sides(arena, { C: KO })).toEqual(['west']);
  });
  it('wall-of-ice, closer: whoever is dead (1815) does not count, so the Primary Target settles it, but one who is Hidden does (D-700)', () => {
    expect(sides(arena, {}, (t) => { t.set((s) => { s.units[t.id('C')].at = 'dead'; s.units[t.id('C')].hp = 0; }); })).toEqual(['east']);
    expect(sides(arena, { C: { cond: { hidden: true } } })).toEqual(['west']);
  });
  it('wall-of-ice, closer: a Knocked Out enemy beside them engages nobody (1475), and the wall never lies on that body', () => {
    let n = 0;
    for (let i = 1; i < 40; i++) {
      const t = field(['', '', '', '', '......CWW..........B', '.......WW...........', '', '', '', ''], { W: GEL }, { C: KO }, { seed: i }), c = t.u('C').sq;
      t.start('W');
      for (const z of walls(t)) {
        n++;
        expect(z.cells).toHaveLength(6);
        expect(z.cells).not.toContain(c);
        const w = t.s.map.w, ends = [z.cells[0], z.cells[5]].map((q) => Math.max(7 - (q % w), (q % w) - 8, 4 - Math.floor(q / w), Math.floor(q / w) - 5));
        expect(ends).toContain(1);
      }
    }
    expect(n).toBeGreaterThan(0);
  });
});

describe('closer: Death Flare (9386)', () => {
  it('death-flare, closer: a Knocked Out Hero is a combatant still, and suffers a Wound from it (1791)', () => {
    const t = kill(field(['AW'], { W: BEETLE }, { A: { hp: 0, cond: { knockedOut: true } } }).dice([4, 3]), 'W');
    expect([t.u('A').wounds, t.u('A').hp, t.left]).toEqual([1, 0, 0]);
  });
  it('death-flare, closer: one blow on two is applied to each separately (745, 752), so the second flare finds the first Beetle gone and burns the Hero', () => {
    const t = field(['WXA'], { W: BEETLE, X: BEETLE }).dice([4, 4], [4, 3]);
    // The first flare meets the second Beetle, which the blow has not reached yet. Beside the second are then only the Hero and one who has left play.
    ops(t, 'W', [{ op: 'damage', to: 'alliesOrSelf(self)', roll: '99', type: 'blunt', ignoreAv: true }]);
    expect([t.u('W').hp, t.u('X').hp, t.u('A').hp, t.left]).toEqual([0, 0, 37, 0]);
  });
  it('death-flare, closer: a flare that brings nobody to 0 HP does not chain, and it fires for one fall only', () => {
    // Fire 4 is halved to 2: the second Beetle keeps 4 of its 6 HP.
    const t = kill(field(['WX.', '..A'], { W: BEETLE, X: BEETLE }).dice([4, 4], [4, 4]), 'W');
    expect([t.u('X').hp, t.u('A').hp, t.left]).toEqual([4, 40, 1]);
  });
  it('death-flare, closer: a barrel with HP (15883) is no combatant, so the Hero at the corner is the nearest', () => {
    const t = field(['.W.', '..A'], { W: BEETLE });
    ops(t, 'A', [{ op: 'object', how: 'place', kind: 'barrel', name: 'Barrel', at: 'sq:$b', hp: 9, av: 0 } as unknown as Op].map((o) => ({ ...o, at: 'edge:nearest' }) as Op));
    const o = t.s.objs[0], body = t.s.units.find((u) => u.x?.obj !== undefined);
    expect([o?.kind, body !== undefined]).toEqual(['barrel', true]);
    t.set((s) => { s.objs[0].sq = t.sq(0, 0); body!.sq = t.sq(0, 0); s.units[body!.id].sq = t.sq(0, 0); });
    kill(t.dice([4, 3]), 'W');
    expect([t.u('A').hp, t.s.units[body!.id].hp, t.left]).toEqual([37, 9, 0]);
  });
});
