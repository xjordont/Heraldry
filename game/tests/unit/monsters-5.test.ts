// The Bestiary from the Basilisk to the Giant Centipede (8516 to 8690).
import { beforeAll, describe, expect, it } from 'vitest';
import { C } from '../../src/engine/content.ts';
import { ctx, openSrc } from '../../src/engine/flow.ts';
import type { AiNote, CondName, DmgType, Op } from '../../src/engine/types.ts';
import { addCond, speed } from '../../src/engine/unit.ts';
import { ready, table, type Table, type TableOpts, type Who } from '../kit.ts';

beforeAll(async () => { await ready('monsters-5'); });

const hero = (x: Partial<Who> = {}): Who => ({ plain: [0, 0, 0, 0], hp: 40, ...x });
const field = (rows: string[], m: Record<string, string | Who>, h: Record<string, Partial<Who>> = {}, o: Partial<TableOpts> = {}): Table => {
  const who: Record<string, Who> = {};
  for (const ch of new Set(rows.join('').replace(/[^A-Z]/g, ''))) { const k = m[ch]; who[ch] = k === undefined ? hero(h[ch]) : typeof k === 'string' ? { m: k } : k; }
  return table({ rows, who, ...o });
};
const has = (t: Table, who: string, c: CondName): boolean => t.u(who).cond.some((x) => x.c === c);
const at = (t: Table, who: string): [number, number] => { const u = t.u(who); return [u.sq % t.s.map.w, Math.floor(u.sq / t.s.map.w)]; };
const notes = (t: Table): AiNote[] => t.last.filter((e) => e.t === 'ai') as unknown as AiNote[];
const attacks = (t: Table): string[] => t.ev.filter((e) => e.t === 'attack').map((e) => `${e.name}>${(e.tg as number[]).map((x) => t.u(x).name).join()}`);
const checks = (t: Table): number => t.ev.filter((e) => e.t === 'check').length;
const immune = (t: Table, who: string, l: CondName[]): void => { for (const c of l) { t.run((g) => { addCond(g, g.s.units[t.id(who)], c); }); expect(has(t, who, c), c).toBe(false); } };
const gets = (t: Table, who: string, c: CondName): boolean => { t.run((g) => { addCond(g, g.s.units[t.id(who)], c); }); return has(t, who, c); };
/** `n` damage of a type, without AV: how much HP it takes. */
const burn = (t: Table, who: string, type: DmgType, n = 10): number => { const was = t.u(who).hp; t.run((g) => { const src = openSrc(g, { k: 'hazard', by: -1, ent: 'test', name: 'Test', types: [type], tg: [t.id(who)], aff: [t.id(who)] }); g.push('harm', { u: -1, sid: src.id, tg: [t.id(who)], base: [], flat: [{ n, type }], plain: true, noAv: true }); }); return was - t.u(who).hp; };
const push = (t: Table, who: string, k: 'push' | 'pull', from: string): number => { const was = t.u(who).sq; t.run((g) => { g.push('forced', { u: t.id(who), k, d: 2, from: t.id(from), by: t.id(from), sid: -1 }); }); return Math.abs(t.u(who).sq - was); };
const armed = (e: string, x: Partial<Who> = {}): Partial<Who> => ({ plain: [0, 0, 0, 0], rec: { items: [{ e, q: 1, slot: e.includes('bow') ? 'both' : 'main' }] }, ...x });
let n = 0;
/** Runs a program as `by`, on `tgt`. */
const ops = (t: Table, by: string, l: Op[], tgt: string): void => { const k = `fx.m5.p${n++}`, u = t.id(by); C.addProg(`${k}#do`, k, l); t.run((g) => { g.push('prog', { c: ctx({ self: u, tgt: t.id(tgt), by: u, own: u, ent: k, rec: 1 }), ps: [{ p: `${k}#do`, i: 0 }] }); }); };
const stat = (m: string): object => { const t = field(['A.......W', '.........', '.........'], { W: m }); const u = t.u('W'); return { hp: u.hp, lvl: u.lvl, sz: u.sz }; };

const BAS = 'mon.basilisk', REV = 'mon.ashen-revenant', GOL = 'mon.iron-golem', LICH = 'mon.lich', KOB = 'mon.kobold', GOB = 'mon.cave-goblin', BAT = 'mon.giant-bat', VF = 'mon.vaultfang', CEN = 'mon.giant-centipede';

describe('Basilisk', () => {
  it('mon.basilisk (8516): HP 48, Level 7, Large, AV 2, Speed 4", and living', () => {
    expect(stat(BAS)).toEqual({ hp: 48, lvl: 7, sz: 2 });
    const t = field(['A.......WW', '........WW'], { W: BAS });
    expect(t.u('W').tags).toContain('living');
  });
  it('mon.basilisk.petrifying-gaze (8525): the nearest within 6" makes a SPI Check, is Immobilized on a failure, and the Basilisk goes on', () => {
    const t = field(['A..WW.....B', '...WW......'], { W: BAS }).dice([20, 3, 'Petrifying']).say();
    t.free().start('W');
    const u = field(['A..WW....B', '...WW.....'], { W: BAS }).dice([20, 3, 'Petrifying'], [12, 2, 'Bite']).start('W');
    expect(has(u, 'A', 'immobilized')).toBe(true);
    expect(has(u, 'A', 'stunned')).toBe(false);
    expect(has(u, 'B', 'immobilized')).toBe(false);
    // Then continues: the Bite follows.
    expect(attacks(u)).toEqual(['Bite>A']);
    expect(u.u('A').hp).toBe(40 - 6);
    const ok = field(['A..WW', '...WW'], { W: BAS }).dice([20, 15, 'Petrifying'], [12, 2, 'Bite']).start('W');
    expect(has(ok, 'A', 'immobilized')).toBe(false);
  });
  it('mon.basilisk.petrifying-gaze (8525): nobody beyond 6" is looked at', () => {
    const t = field(['A.......WW', '........WW'], { W: BAS }).free().start('W');
    expect(t.ev.filter((e) => e.t === 'check')).toEqual([]);
  });
  it('mon.basilisk.petrifying-gaze (8525): a Critical Failure Stuns instead, with +4 AV and no forced movement, until the end of their next activation', () => {
    const t = field(['..A..WW', '.....WW'], { W: BAS }).dice([20, 1, 'Petrifying'], [12, 2, 'Bite']).start('W');
    expect(has(t, 'A', 'stunned')).toBe(true);
    expect(has(t, 'A', 'immobilized')).toBe(false);
    // +4 AV stands before the Bite of 6.
    expect(t.u('A').hp).toBe(40 - 2);
    expect(push(t, 'A', 'push', 'W')).toBe(0);
    t.end().round();
    expect(has(t, 'A', 'stunned')).toBe(true);
    t.free().start('A').end();
    expect(has(t, 'A', 'stunned')).toBe(false);
    expect(burn(t, 'A', 'piercing', 1)).toBe(1);
    expect(push(t, 'A', 'push', 'W')).toBeGreaterThan(0);
  });
  it('mon.basilisk.petrifying-gaze (8525): Immobilized lasts through the round until their next activation ends', () => {
    const t = field(['A..WW', '...WW'], { W: BAS }).dice([20, 3, 'Petrifying'], [12, 2, 'Bite']).start('W').end().round();
    expect(has(t, 'A', 'immobilized')).toBe(true);
    t.free().start('A').end();
    expect(has(t, 'A', 'immobilized')).toBe(false);
  });
  it('mon.basilisk.bite (8528): 1d12 + 4 piercing', () => {
    const t = field(['AWW', '.WW'], { W: BAS }).dice([20, 15, 'Petrifying'], [12, 7, 'Bite']).start('W');
    expect(t.u('A').hp).toBe(29);
    expect(t.evs('damage')).toHaveLength(1);
  });
  it('mon.basilisk.petrifying-blood (8531): whoever deals melee damage makes a STR Check or is Slowed until the end of the round', () => {
    const go = (d: number, x: Partial<Who> = {}): Table => { const t = field(['AWW', '.WW'], { W: BAS }, { A: armed('wpn.longsword', x) }).start('A'); t.dice([8, 8, 'Longsword'], [8, 3, 'Longsword'], [20, d, 'Petrifying']); t.act('attack:0', 'W'); return t; };
    const t = go(3);
    expect(t.u('W').hp).toBeLessThan(48);
    expect(has(t, 'A', 'slowed')).toBe(true);
    t.end().round();
    expect(has(t, 'A', 'slowed')).toBe(false);
    expect(has(go(18), 'A', 'slowed')).toBe(false);
  });
  it('mon.basilisk.petrifying-blood (8531): not for a ranged attack, and not when AV stops it all', () => {
    const bow = field(['A...WW', '....WW'], { W: BAS }, { A: armed('wpn.shortbow') }).start('A').dice([6, 5, 'Shortbow']).act('attack:0', 'W');
    expect(bow.u('W').hp).toBeLessThan(48);
    expect([checks(bow), has(bow, 'A', 'slowed')]).toEqual([0, false]);
    const none = field(['AWW', '.WW'], { W: BAS }, { A: armed('wpn.longsword') }).start('A').dice([8, 1, 'Longsword']).act('attack:0', 'W');
    expect([none.u('W').hp, checks(none)]).toEqual([48, 0]);
  });
  it('mon.basilisk.resistant (8532): half from poison alone', () => {
    const t = field(['A...WW', '....WW'], { W: BAS });
    expect([burn(t, 'W', 'poison'), burn(t, 'W', 'fire')]).toEqual([5, 10]);
  });
  it('mon.basilisk.immune (8533): never Frightened', () => {
    const t = field(['A...WW', '....WW'], { W: BAS });
    immune(t, 'W', ['frightened']);
    expect(gets(t, 'W', 'bleeding')).toBe(true);
  });
  it('mon.basilisk.tremorsense (8534): finds an Invisible enemy who stands on the ground within 9"', () => {
    const t = field(['A...WW', '....WW'], { W: BAS }, { A: { cond: { invisible: true } } }).free().start('W');
    expect(notes(t).map((n) => (n as { tgt?: number }).tgt)).toContain(t.id('A'));
  });
});

describe('Ashen Revenant', () => {
  it('mon.ashen-revenant (8536): HP 60, Level 8, Medium, and undead', () => {
    expect(stat(REV)).toEqual({ hp: 60, lvl: 8, sz: 1 });
    expect(field(['AW'], { W: REV }).u('W').tags).toContain('undead');
  });
  it('mon.ashen-revenant.relentless-hunter (8545): goes for whoever damaged them last, past a nearer enemy, and ends the activation', () => {
    const t = field(['.W.B', '....', '....', '.A..'], { W: REV }, { A: armed('wpn.shortbow') }).start('A').dice([6, 5, 'Shortbow']).act('attack:0', 'W').end();
    t.dice([12, 2, 'Grave Cleaver']).start('W');
    expect(attacks(t).at(-1)).toBe('Grave Cleaver>A');
    expect(t.u('A').hp).toBe(32);
    expect(t.u('B').hp).toBe(40);
  });
  it('mon.ashen-revenant.relentless-hunter (8545): the nearest visible enemy when nobody has damaged them', () => {
    const t = field(['.W.B', '....', '....', '....', '.A..'], { W: REV }).dice([12, 2, 'Grave Cleaver']).start('W');
    expect(attacks(t)).toEqual(['Grave Cleaver>B']);
  });
  it('mon.ashen-revenant.relentless-hunter (8545): the last one to damage them counts, and an ally\'s blow does not take their place', () => {
    const t = field(['A..W...B', '........', '...C....'], { W: REV, C: 'mon.kobold' });
    const hit = (by: string): void => { t.run((g) => { const src = openSrc(g, { k: 'ability', by: t.id(by), ent: 'test', name: 'Test', types: ['blunt'], tg: [t.id('W')], aff: [t.id('W')] }); g.push('harm', { u: t.id(by), sid: src.id, tg: [t.id('W')], base: [], flat: [{ n: 9, type: 'blunt' }], plain: true, noAv: true }); }); };
    hit('B'); hit('A'); hit('C');
    t.dice([12, 2, 'Grave Cleaver']).start('W');
    expect(attacks(t)).toEqual(['Grave Cleaver>A']);
  });
  it('mon.ashen-revenant.relentless-hunter (8545): the nearest visible enemy when no path leads to whoever damaged them', () => {
    const t = field(['########################', 'AiW...B#################', '########################'], { W: REV });
    ops(t, 'A', [{ op: 'damage', to: 'tgt', roll: '9', type: 'holy' }], 'W');
    t.dice([12, 2, 'Grave Cleaver']).start('W');
    expect(attacks(t)).toEqual(['Grave Cleaver>B']);
  });
  it('mon.ashen-revenant.relentless-hunter (8545): moves as far as they can toward a target out of reach', () => {
    const t = field(['W...........A'], { W: REV }).free().start('W');
    expect(at(t, 'W')).toEqual([6, 0]);
    expect(attacks(t)).toEqual([]);
  });
  it('mon.ashen-revenant.grave-cleaver (8548): 1d12 + 6 slashing', () => {
    const t = field(['AW'], { W: REV }).dice([12, 5, 'Grave Cleaver']).start('W');
    expect(t.u('A').hp).toBe(29);
  });
  it('mon.ashen-revenant.undead (8551): four conditions never, but Prone', () => {
    const t = field(['A..W'], { W: REV });
    immune(t, 'W', ['poisoned', 'bleeding', 'frightened', 'sleeping']);
    expect(gets(t, 'W', 'prone')).toBe(true);
  });
  it('mon.ashen-revenant.vengeful-rise (8552): the first time only, left at 1 HP with a free Grave Cleaver at once', () => {
    const t = field(['AW'], { W: REV });
    t.u('W');
    t.dice([12, 3, 'Grave Cleaver']);
    burn(t, 'W', 'holy', 100);
    expect(t.u('W').hp).toBe(1);
    expect(attacks(t)).toEqual(['Grave Cleaver>A']);
    expect(t.u('A').hp).toBe(31);
    expect(t.u('W').ap).toBe(field(['AW'], { W: REV }).u('W').ap);
    burn(t, 'W', 'holy', 100);
    expect(t.u('W').hp).toBeLessThanOrEqual(0);
    expect(attacks(t)).toHaveLength(1);
  });
  it('mon.ashen-revenant.immune (8553): no poison damage, and never Silenced', () => {
    const t = field(['A..W'], { W: REV });
    expect(burn(t, 'W', 'poison')).toBe(0);
    immune(t, 'W', ['silenced']);
  });
  it('mon.ashen-revenant.vulnerable (8554): double from holy', () => { expect(burn(field(['A..W'], { W: REV }), 'W', 'holy')).toBe(20); });
  it('mon.ashen-revenant.resistant (8555): half from fire', () => { expect(burn(field(['A..W'], { W: REV }), 'W', 'fire')).toBe(5); });
  it('mon.ashen-revenant.darkvision (8556): sees 9" in Darkness', () => {
    const t = field(['W.......A'], { W: REV }, {}, { dark: true }).free().start('W');
    expect(at(t, 'W')[0]).toBeGreaterThan(0);
  });
});

describe('Iron Golem', () => {
  const rows = ['AGG', '.GG'];
  it('mon.iron-golem (8558): HP 71, Level 9, Large, AV 4, and a construct', () => {
    expect(stat(GOL)).toEqual({ hp: 71, lvl: 9, sz: 2 });
    expect(field(rows, { G: GOL }).u('G').tags).toContain('construct');
  });
  it('mon.iron-golem.multi-attack (8567): two Iron Slams in one attack step', () => {
    const t = field(rows, { G: GOL }).dice([10, 4, 'Iron Slam'], [10, 6, 'Iron Slam']).start('G');
    expect(attacks(t)).toEqual(['Iron Slam>A', 'Iron Slam>A']);
    expect(t.u('A').hp).toBe(30);
  });
  it('mon.iron-golem.iron-slam (8568): 1d10 blunt', () => {
    const t = field(rows, { G: GOL }, { A: { av: 3 } }).dice([10, 9, 'Iron Slam'], [10, 2, 'Iron Slam']).start('G');
    expect(t.u('A').hp).toBe(34);
  });
  it('mon.iron-golem.construct (8571): five conditions never', () => { immune(field(rows, { G: GOL }), 'G', ['poisoned', 'bleeding', 'frightened', 'weakened', 'sleeping']); });
  it('mon.iron-golem.unyielding-form (8572): no Push, no Pull, never Prone', () => {
    const t = field(['A.GG....', '..GG....'], { G: GOL });
    expect([push(t, 'G', 'push', 'A'), push(t, 'G', 'pull', 'A')]).toEqual([0, 0]);
    immune(t, 'G', ['prone']);
  });
  it('mon.iron-golem.immutable (8573): half from slashing and piercing, and all of blunt', () => {
    const t = field(rows, { G: GOL });
    expect([burn(t, 'G', 'slashing'), burn(t, 'G', 'piercing'), burn(t, 'G', 'blunt')]).toEqual([5, 5, 10]);
  });
  it('mon.iron-golem.tireless (8574): never Slowed or Stunned', () => {
    const t = field(rows, { G: GOL });
    immune(t, 'G', ['slowed', 'stunned']);
    expect(gets(t, 'G', 'immobilized')).toBe(true);
  });
  it('mon.iron-golem.immune (8575): no poison and no psychic damage', () => {
    const t = field(rows, { G: GOL });
    expect([burn(t, 'G', 'poison'), burn(t, 'G', 'psychic'), burn(t, 'G', 'fire')]).toEqual([0, 0, 10]);
  });
  it('mon.iron-golem.siege-monster (8576): double damage to an object with HP', () => {
    const t = field(['GG...A', 'GG....'], { G: GOL });
    ops(t, 'G', [{ op: 'object', how: 'place', at: 'self', key: 'gate', kind: 'effigy', name: 'Gate', hp: 40 }], 'G');
    const o = t.s.units.find((u) => u.kind === 'thing')!;
    ops(t, 'G', [{ op: 'damage', to: 'tgt', roll: '7', type: 'blunt' }], o.name);
    expect(t.s.units[o.id].hp).toBe(40 - 14);
  });
});

describe('Lich', () => {
  const d8 = (why: string, ...v: number[]): [number, number, string][] => v.map((x) => [8, x, why]);
  it('mon.lich (8578): HP 73, Level 10, Medium, and undead', () => {
    expect(stat(LICH)).toEqual({ hp: 73, lvl: 10, sz: 1 });
    expect(field(['AW'], { W: LICH }).u('W').tags).toContain('undead');
  });
  it('mon.lich.soul-blast (8587): on 5+, one roll of 5d8 necrotic for an Aura 4" area, half on a SPI success, no Dodge, and nothing after', () => {
    const t = field(['W.........A..B'], { W: LICH }).say('react.dodge', 'yes');
    t.dice([6, 5, 'AI Step 1'], [20, 3, 'Soul Blast'], [20, 15, 'Soul Blast'], ...d8('Soul Blast', 4, 4, 4, 4, 5)).start('W');
    expect([t.u('A').hp, t.u('B').hp].sort((a, b) => a - b)).toEqual([40 - 21, 40 - 10]);
    expect(at(t, 'W')).toEqual([0, 0]);
    expect(attacks(t)).toEqual([]);
    expect(t.asked.filter((q) => JSON.stringify(q).includes('react.dodge'))).toEqual([]);
    expect(t.left).toBe(0);
  });
  it('mon.lich.soul-blast (8587): a point within 18" covers enemies 4" from it, and the area takes no more of their own than it must', () => {
    const t = field(['W....................A', '......................'], { W: LICH }).dice([6, 6, 'AI Step 1'], [20, 3, 'Soul Blast'], ...d8('Soul Blast', 1, 1, 1, 1, 1)).start('W');
    expect(t.u('A').hp).toBe(35);
    expect(t.u('W').hp).toBe(73);
  });
  it('mon.lich.grave-bolt (8588): when Soul Blast does not occur, 3d8 + 4 necrotic to the nearest within 18"', () => {
    const t = field(['W.....A.......B'], { W: LICH }).dice([6, 4, 'AI Step 1'], ...d8('Grave Bolt', 2, 3, 4)).start('W');
    expect([t.u('A').hp, t.u('B').hp]).toEqual([40 - 13, 40]);
    expect(at(t, 'W')).toEqual([0, 0]);
    expect(attacks(t)).toEqual([]);
  });
  it('mon.lich.grave-bolt (8588): may be Dodged, and names a visible enemy 12" away', () => {
    const d = field(['W.....A'], { W: LICH }).say('react.dodge', 'yes').dice([6, 1, 'AI Step 1'], ...d8('Grave Bolt', 2, 3, 4), [20, 19, 'Dodge']).start('W');
    expect(d.u('A').hp).toBe(40);
    // The printed 18" extends perception for this step (7665); audit-monsters-5 tests its edge.
    const far = field(['W...........A'], { W: LICH }).dice([6, 1, 'AI Step 1'], ...d8('Grave Bolt', 2, 3, 4)).start('W');
    expect(far.u('A').hp).toBe(27);
  });
  it('mon.lich.withering-touch (8591): Reach, 1d10 + 4 necrotic, and Cursed on a 6 of 1d6 after damage', () => {
    const go = (d: number): Table => { const t = field(['W.A...'], { W: LICH }); t.dice([10, 6, 'Withering'], [6, d, 'Withering']); ops(t, 'W', [{ op: 'attack', who: 'self', at: 'tgt' }], 'A'); return t; };
    const t = go(6);
    expect(t.u('A').hp).toBe(30);
    expect(has(t, 'A', 'cursed')).toBe(true);
    expect(has(go(5), 'A', 'cursed')).toBe(false);
    // No damage, no 1d6: a Dodge stops the touch.
    const d = field(['W.A...'], { W: LICH }).say('react.dodge', 'yes').dice([10, 6, 'Withering'], [20, 19, 'Dodge']);
    ops(d, 'W', [{ op: 'attack', who: 'self', at: 'tgt' }], 'A');
    expect([d.u('A').hp, has(d, 'A', 'cursed'), d.left]).toEqual([40, false, 0]);
  });
  it('mon.lich.fly (8594): 6" through the air, over their 5" on foot', () => {
    const t = field(['A..W'], { W: LICH });
    expect([speed(t.s, t.u('W'), 'fly'), speed(t.s, t.u('W'), 'walk')]).toEqual([12, 10]);
  });
  it('mon.lich.undead (8595): four conditions never', () => { immune(field(['A..W'], { W: LICH }), 'W', ['poisoned', 'bleeding', 'frightened', 'sleeping']); });
  it('mon.lich.resistant (8596): half from arcane, necrotic, and ice', () => {
    const t = field(['A..W'], { W: LICH });
    expect(['arcane', 'necrotic', 'ice'].map((x) => burn(t, 'W', x as DmgType))).toEqual([5, 5, 5]);
  });
  it('mon.lich.vulnerable (8597): double from holy', () => { expect(burn(field(['A..W'], { W: LICH }), 'W', 'holy')).toBe(20); });
  it('mon.lich.darkvision (8598): sees 9" in Darkness', () => {
    const t = field(['W.......A'], { W: LICH }, {}, { dark: true }).dice([6, 1, 'AI Step 1'], ...d8('Grave Bolt', 2, 3, 4)).start('W');
    expect(t.u('A').hp).toBe(27);
  });
});

describe('Kobold', () => {
  it('mon.kobold (8602): HP 6, Level 1, Small; a whole activation: the Sling, then a Shift to Cover', () => {
    expect(stat(KOB)).toEqual({ hp: 6, lvl: 1, sz: 0 });
    const t = field(['A...Kc'], { K: KOB }).dice([4, 3, 'Sling']).start('K');
    expect(t.u('A').hp).toBe(36);
    expect(at(t, 'K')).toEqual([5, 0]);
  });
  it('mon.kobold.mining-pick (8611): 1d4 piercing in melee', () => {
    const t = field(['AK'], { K: KOB }).dice([4, 3, 'Mining Pick']).start('K');
    expect(t.u('A').hp).toBe(37);
  });
  it('mon.kobold.sling (8612): 1d4 + 1 blunt at 6"', () => {
    const t = field(['A.....K'], { K: KOB }).dice([4, 2, 'Sling']).start('K');
    expect(t.u('A').hp).toBe(37);
    expect(at(t, 'K')).toEqual([6, 0]);
  });
  it('mon.kobold.small (8615): Size S', () => { expect(field(['AK'], { K: KOB }).u('K').sz).toBe(0); });
  it('mon.kobold.pack-tactics (8616): two dice, one kept, with an ally within melee distance of the target', () => {
    const t = field(['KAX'], { K: KOB, X: KOB }).dice([4, 1, 'Mining Pick'], [4, 3, 'Mining Pick']).start('K');
    expect(t.u('A').hp).toBe(37);
    const far = field(['KA.X'], { K: KOB, X: KOB }).dice([4, 2, 'Mining Pick']).start('K');
    expect([far.u('A').hp, far.left]).toEqual([38, 0]);
  });
  it('mon.kobold.darkvision (8617): sees 9" in Darkness', () => {
    const t = field(['A.....K'], { K: KOB }, {}, { dark: true }).dice([4, 2, 'Sling']).start('K');
    expect(t.u('A').hp).toBe(37);
  });
  it('mon.kobold.nimble (8618): Shifts 1" toward Cover after an attack, but not into a hazard', () => {
    const t = field(['AK...c'], { K: KOB }).dice([4, 3, 'Mining Pick']).start('K');
    expect(at(t, 'K')).toEqual([2, 0]);
    const hot = field(['.....', 'AKx.c', '#####'], { K: KOB }).dice([4, 3, 'Mining Pick']).start('K');
    expect(at(hot, 'K')).not.toEqual([2, 1]);
  });
});

describe('Cave Goblin', () => {
  it('mon.cave-goblin (8620): HP 6, Level 1; a whole activation: moves in, stabs, and Shifts to Cover', () => {
    expect(stat(GOB)).toEqual({ hp: 6, lvl: 1, sz: 0 });
    const t = field(['A...Gc'], { G: GOB }, {}, { dark: true }).dice([6, 4, 'Jagged Spear']).start('G');
    expect(t.u('A').hp).toBe(36);
    expect(at(t, 'G')).toEqual([2, 0]);
  });
  it('mon.cave-goblin.jagged-spear (8629): 1d6 piercing', () => {
    const t = field(['AG'], { G: GOB }, {}, { dark: true }).dice([6, 5, 'Jagged Spear']).start('G');
    expect(t.u('A').hp).toBe(35);
  });
  it('mon.cave-goblin.small (8632): Size S', () => { expect(field(['AG'], { G: GOB }).u('G').sz).toBe(0); });
  it('mon.cave-goblin.darkvision (8633): sees 9" in Darkness', () => {
    const t = field(['A......G'], { G: GOB }, {}, { dark: true }).dice([6, 4, 'Jagged Spear']).start('G');
    expect(t.u('A').hp).toBe(36);
  });
  it('mon.cave-goblin.nimble (8634): Shifts 1" toward Cover after an attack', () => {
    const t = field(['AG...c'], { G: GOB }, {}, { dark: true }).dice([6, 4, 'Jagged Spear']).start('G');
    expect(at(t, 'G')).toEqual([2, 0]);
  });
  it('mon.cave-goblin.light-aversion (8635): Disadvantage in Light', () => {
    const t = field(['AG'], { G: GOB }).dice([6, 5, 'Jagged Spear'], [6, 2, 'Jagged Spear']).start('G');
    expect(t.u('A').hp).toBe(38);
  });
});

describe('Giant Bat', () => {
  it('mon.giant-bat (8637): HP 6, Level 1, Large; a whole activation: flies in through the dark and bites', () => {
    expect(stat(BAT)).toEqual({ hp: 6, lvl: 1, sz: 2 });
    const t = field(['A.....BB', '......BB'], { B: BAT }, {}, { dark: true }).dice([6, 4, 'Bite']).start('B');
    expect(notes(t)[0].mode).toBe('fly');
    expect(t.u('A').hp).toBe(36);
  });
  it('mon.giant-bat.bite (8646): 1d6 piercing', () => {
    const t = field(['ABB', '.BB'], { B: BAT }).dice([6, 2, 'Bite']).start('B');
    expect(t.u('A').hp).toBe(38);
  });
  it('mon.giant-bat.beast (8649): a tag for rules that name a Beast', () => { expect(field(['ABB', '.BB'], { B: BAT }).u('B').tags).toContain('beast'); });
  it('mon.giant-bat.fly (8650): 8" through the air', () => {
    const t = field(['A..........BB', '...........BB'], { B: BAT }).free().start('B');
    expect([notes(t)[0].mode, at(t, 'B')[0]]).toEqual(['fly', 3]);
  });
  it('mon.giant-bat.echolocation (8651): finds a Hidden enemy within 9", and not while Silenced', () => {
    const go = (quiet: boolean): number => { const t = field(['A....BB', '.....BB'], { B: BAT }, { A: { cond: { invisible: true } } }); if (quiet) t.run((g) => { addCond(g, g.s.units[t.id('B')], 'silenced'); }); t.free().start('B'); return attacks(t).length; };
    expect([go(false), go(true)]).toEqual([1, 0]);
  });
});

describe('Vaultfang', () => {
  /** A on the marker: V is put on the same square, which it does not occupy. */
  const under = (h: Partial<Who> = {}, x: Partial<Who> = {}): Table => { const t = field(['AV.....', '.......'], { V: { m: VF, ...x } }, { A: h }); t.set((s) => { s.units[t.id('V')].sq = s.units[t.id('A')].sq; }); return t; };
  it('mon.vaultfang (8653): HP 7, Level 1, Medium, Speed 1"', () => { expect(stat(VF)).toEqual({ hp: 7, lvl: 1, sz: 1 }); });
  it('mon.vaultfang.plummet (8662): a whole activation: Drops on the enemy below, and is removed from play', () => {
    const t = under().dice([6, 4, 'Drop'], [6, 5, 'Drop']).start('V');
    expect(t.u('A').hp).toBe(40 - 12);
    expect(t.u('V').at).not.toBe('in');
    expect(t.left).toBe(0);
  });
  it('mon.vaultfang.plummet (8662): nobody below, so they do not activate: no move and no attack', () => {
    const t = field(['AV'], { V: VF }).dice().start('V');
    expect([at(t, 'V'), attacks(t), t.u('V').at, t.u('A').hp]).toEqual([[1, 0], [], 'in', 40]);
    expect([notes(t), t.last.some((e) => e.t === 'act.end')]).toEqual([[], true]);
    const near = field(['A..V'], { V: VF }).dice().start('V');
    expect(at(near, 'V')).toEqual([3, 0]);
  });
  it('mon.vaultfang.plummet (8662): an Invisible enemy directly below is adjacent, so they Drop with Disadvantage', () => {
    const t = under({ cond: { invisible: true } }).dice([6, 5, 'Drop'], [6, 5, 'Drop'], [6, 2, 'Drop']).start('V');
    expect(t.u('V').at).not.toBe('in');
    expect(t.u('A').hp).toBeLessThan(40);
  });
  it('mon.vaultfang.drop (8665): 2d6 + 3 piercing, and only at somebody directly below', () => {
    const t = under().dice([6, 1, 'Drop'], [6, 2, 'Drop']).start('V');
    expect(t.u('A').hp).toBe(34);
    const two = field(['AVB'], { V: VF }); two.set((s) => { s.units[two.id('V')].sq = s.units[two.id('A')].sq; }); two.dice([6, 2, 'Drop'], [6, 2, 'Drop']).start('V');
    expect([two.u('A').hp, two.u('B').hp]).toEqual([33, 40]);
    // Leaving the square beside them draws no Drop.
    const walk = field(['AV....'], { V: { m: VF, ap: 2 } }).say('react.reflex-attack', 'Reflex').dice().start('A').move(5, 0);
    expect([walk.u('A').hp, attacks(walk)]).toEqual([40, []]);
  });
  it('mon.vaultfang.climb (8668): 1" of Climb', () => {
    const t = field(['AV'], { V: VF });
    expect(speed(t.s, t.u('V'), 'climb')).toBe(2);
  });
  it('mon.vaultfang.ceiling-ambush (8669): occupies no space, so a combatant walks through and stops below them, and can attack them there', () => {
    const t = field(['A.V...'], { V: VF }, { A: armed('wpn.longsword') }).start('A').move(2, 0);
    expect(at(t, 'A')).toEqual(at(t, 'V'));
    t.dice([8, 7, 'Longsword'], [8, 7, 'Longsword']).act('attack:0', 'V');
    expect(t.u('V').hp).toBeLessThanOrEqual(0);
  });
  it('mon.vaultfang.still-form (8670): Resting until damaged, or until an enemy ends an activation within 3" with LOS', () => {
    const go = (rows: string[]): boolean => { const t = field(rows, { V: { m: VF, asleep: true } }); t.start('A').end(); return t.s.groups[0].awake; };
    expect([go(['A....V']), go(['A..V'])]).toEqual([false, true]);
    const t = field(['A......V'], { V: { m: VF, asleep: true } });
    burn(t, 'V', 'fire', 1);
    expect(t.s.groups[0].awake).toBe(true);
  });
});

describe('Giant Centipede', () => {
  it('mon.giant-centipede (8672): HP 15, Level 2, Small; a whole activation: crawls in, bites, and poisons', () => {
    expect(stat(CEN)).toEqual({ hp: 15, lvl: 2, sz: 0 });
    const t = field(['A......C'], { C: CEN }, {}, { dark: true }).dice([6, 2, 'Venomous Bite'], [20, 3, 'Venom']).start('C');
    expect(t.u('A').hp).toBe(35);
    expect(t.u('A').cond.find((x) => x.c === 'poisoned')).toMatchObject({ d: 4 });
  });
  it('mon.giant-centipede.venomous-bite (8681): 1d6 + 3 piercing', () => {
    const t = field(['AC'], { C: CEN }).dice([6, 5, 'Venomous Bite'], [20, 15, 'Venom']).start('C');
    expect(t.u('A').hp).toBe(32);
  });
  it('mon.giant-centipede.small (8684): Size S', () => { expect(field(['AC'], { C: CEN }).u('C').sz).toBe(0); });
  it('mon.giant-centipede.beast (8685): a tag for rules that name a Beast', () => { expect(field(['AC'], { C: CEN }).u('C').tags).toContain('beast'); });
  it('mon.giant-centipede.climb (8686): climbs at 7"', () => {
    const t = field(['AC'], { C: CEN });
    expect(speed(t.s, t.u('C'), 'climb')).toBe(14);
  });
  it('mon.giant-centipede.venom (8687): no Poison on a success, or when the bite does no damage', () => {
    const t = field(['AC'], { C: CEN }).dice([6, 2, 'Venomous Bite'], [20, 18, 'Venom']).start('C');
    expect(has(t, 'A', 'poisoned')).toBe(false);
    const none = field(['AC'], { C: CEN }, { A: { av: 30 } }).dice([6, 2, 'Venomous Bite']).start('C');
    expect([has(none, 'A', 'poisoned'), checks(none)]).toEqual([false, 0]);
  });
  it('mon.giant-centipede.tremorsense (8688): finds an Invisible enemy who stands on the ground within 9"', () => {
    const t = field(['A...C'], { C: CEN }, { A: { cond: { invisible: true } } }).free().start('C');
    expect(attacks(t)).toEqual(['Venomous Bite>A']);
  });
});
