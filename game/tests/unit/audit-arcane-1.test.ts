// The independent audit of batch arcane-1: the likeliest mistake of each entry. Every number is worked out from the text.
import { beforeAll, describe, expect, it } from 'vitest';
import { C, ready, table, type Table, type TableOpts, type Who } from '../kit.ts';
import { addObj } from '../../src/scenarios/objects.ts';
import { maxNrg } from '../../src/engine/query.ts';
import { speedOf } from '../../src/engine/move.ts';

const FULL = 'fx.audit-arcane-1.full', ZAP = 'fx.audit-arcane-1.zap', FALL = 'fx.audit-arcane-1.shove', COLD = 'fx.audit-arcane-1.cold';
beforeAll(async () => {
  await ready('arcane-1');
  C.addRule(FULL, FULL, { name: 'Full', mods: [{ q: 'nrgMax', v: 9 }] });
  C.addRule(ZAP, ZAP, { name: 'Zap', acts: [{ id: 'go', name: 'Zap', cost: {}, target: [{ t: 'unit', who: 'any', range: 24 }], do: [{ op: 'damage', to: 'tgt', roll: '1', type: 'fire' }] }] });
  C.addRule(FALL, FALL, { name: 'Shove', acts: [{ id: 'go', name: 'Shove', cost: {}, target: [{ t: 'unit', who: 'any', range: 24 }], do: [{ op: 'push', to: 'tgt', d: 3 }] }] });
  C.addRule(COLD, COLD, { name: 'Cold', mods: [{ q: 'immune', v: 'ice' }] });
});
const p = (s: string): string => `pow.arcane.${s}`, cast = (s: string): string => `power:pow.arcane.${s}`;
const mage = (s: string | string[], x: Partial<Who> = {}, int = 2): Who => ({ plain: [0, 0, int, 0], ap: 9, nrg: 9, luck: 0, ...x, rules: [FULL, ...(x.rules ?? [])], rec: { powers: [s].flat().map(p), ...x.rec } });
const foe = (x: Partial<Who> = {}): Who => ({ plain: [0, 0, 0, 0], side: 1, hp: 40, luck: 0, ...x });
const swing = (x: Partial<Who> = {}): Who => ({ plain: [3, 0, 0, 0], side: 1, ap: 9, hp: 40, luck: 0, ...x, rec: { items: [{ e: 'wpn.longsword', q: 1 }] } });
const put = (rows: string[], who: Record<string, Who>, x: Partial<TableOpts> = {}): Table => table({ rows, who, ...x }).set((s) => { for (const u of s.units) delete u.x?.martial; });
const lost = (t: Table, who: string): number => t.u(who).hpMax - t.u(who).hp - (t.u(who).hpMax - 40);
const hurt = (t: Table, who: string): number => t.evs('damage').filter((e) => e.u === t.id(who)).reduce((n, e) => n + Number(e.n), 0);
const conds = (t: Table, who: string): string[] => t.u(who).cond.map((c) => c.c);
const boss = (t: Table, who: string): Table => t.set((s) => { s.units[t.id(who)].mon!.boss = true; });
const shaken = (t: Table, who: string): boolean => !!t.u(who).mon!.shaken;
/** Answers a granted Shift with a path along the top row. */
const slide = (t: Table, ...x: number[]): Table => t.decide({ n: t.ask!.n, act: { k: 'shift', path: x.map((q) => [q, 'w']) } } as never);
const OK: [number, number] = [20, 15];

describe('audit of arcane Tier 0', () => {
  it('pow.arcane.arcane-dart (5470): the Shift of a Critical Cast is 1", not 2"', () => {
    const t = put(['...A..B'], { A: mage('arcane-dart'), B: foe() }).start('A');
    t.stop = true;
    t.dice([20, 20], [4, 3]).act(cast('arcane-dart'), 'B'); t.answer('no');
    expect(() => slide(t, 2, 1)).toThrow();
    slide(t, 2);
    expect([t.u('A').ap, lost(t, 'B')]).toEqual([8, 3]);
  });
  it('pow.arcane.mage-hand (5477): no object that somebody carries, and no place farther than 8"', () => {
    const go = (x: number, held?: string): Table => {
      const t = put(['A...........', 'B...........'], { A: mage('mage-hand'), B: foe() });
      t.run((g) => { addObj(g, { at: t.sq(x, 0), kind: 'loot', name: 'Crate', key: 'crate', carry: true }); });
      if (held) t.set((s) => { s.objs[0].held = t.id(held); s.objs[0].sq = -1; s.units[t.id(held)].carry.push(0); });
      return t.start('A');
    };
    expect(go(3).no(cast('mage-hand'), { o: [0] }, [9, 0])).not.toBeNull();
    expect(go(3).no(cast('mage-hand'), { o: [0] }, [8, 0])).toBeNull();
    // The place is a point chosen for the Power: in LOS and within its Range too (5281).
    const w = put(['A...', '###.', '....'], { A: mage('mage-hand') });
    w.run((g) => { addObj(g, { at: w.sq(3, 0), kind: 'loot', name: 'Crate', key: 'crate', carry: true }); });
    expect(w.start('A').no(cast('mage-hand'), { o: [0] }, [0, 2])).not.toBeNull();
    expect(go(1, 'B').no(cast('mage-hand'), { o: [0] }, [5, 0])).not.toBeNull();
  });
  it('pow.arcane.spark-ward (5483): a Critical Cast makes it +4 AV (5326), still only once', () => {
    const t = put(['AB'], { A: mage('spark-ward', { hp: 40 }), B: swing() }).start('A').say('+1').dice([20, 20]).act(cast('spark-ward')).end().start('B');
    t.dice([10, 8]).act('attack:0', 'A');
    expect(hurt(t, 'A')).toBe(11 - 4);
    t.dice([10, 8], [10, 8]).act('attack:0', 'A');
    expect(hurt(t, 'A')).toBe(7 + 11);
  });
  it('pow.arcane.glamour-shard (5491): the Shift follows also when the target falls, and is 2" at most', () => {
    const t = put(['....A.B.....C'], { A: mage('glamour-shard'), B: { m: 'mon.goblin', hp: 1 }, C: { m: 'mon.goblin' } }).start('A');
    t.stop = true;
    t.dice(OK, [6, 4]).act(cast('glamour-shard'), 'B');
    expect(() => slide(t, 3, 2, 1)).toThrow();
    slide(t, 3, 2);
    expect(t.u('A').sq).toBe(2);
  });
  it('pow.arcane.false-footing (5497): a Boss falls Prone too, without a Check', () => {
    const t = boss(put(['A.B'], { A: mage('false-footing'), B: { m: 'mon.gorebeak-bear' } }), 'B').start('A').dice(OK).act(cast('false-footing'), 'B');
    expect([conds(t, 'B').includes('prone'), t.left, shaken(t, 'B')]).toEqual([true, 0, false]);
  });
  it('pow.arcane.stage-smoke (5503): whoever stands in the smoke has Cover: Disadvantage on the Casting Check and on the damage', () => {
    const t = put(['A.....B..'], { A: mage(['stage-smoke', 'arcane-bolt']), B: foe() }).start('A').dice(OK).act(cast('stage-smoke'), [6, 0]);
    t.dice(OK, OK, [12, 7], [12, 3]).act(cast('arcane-bolt'), 'B');
    expect([lost(t, 'B'), t.left]).toEqual([5, 0]);
  });
});

describe('audit of arcane Tier 1', () => {
  it('pow.arcane.arcane-salvo (5513): a negative INT modifier is shared out as it is, once in all', () => {
    const t = put(['A...B'], { A: mage('arcane-salvo', {}, -1), B: foe() }).start('A');
    t.dice([20, 18], [4, 2], [4, 2], [4, 2]).act(cast('arcane-salvo'), 'B', 'B', 'B');
    expect([lost(t, 'B'), t.left]).toEqual([3 * 4 - 1, 0]);
  });
  it('pow.arcane.arcane-salvo (5513): each instance is separate: AV counts against each, and a Mark only for the first', () => {
    const t = put(['A...B'], { A: mage(['arcane-salvo', 'arcane-mark'], {}, 0), B: foe({ av: 0 }) }).start('A').dice(OK).act(cast('arcane-mark'), 'B');
    t.dice(OK, [4, 1], [4, 1], [4, 1]).act(cast('arcane-salvo'), 'B', 'B', 'B');
    expect([lost(t, 'B'), t.evs('damage').filter((e) => e.u === t.id('B')).length]).toEqual([3 + 2 + 3 + 3, 3]);
  });
  it('pow.arcane.arcane-salvo (5513): a Critical Cast adds one die to one instance alone (5324)', () => {
    const t = put(['A...B'], { A: mage('arcane-salvo', {}, 0), B: foe() }).start('A');
    t.dice([20, 20], [4, 1], [4, 1], [4, 1], [4, 1]).act(cast('arcane-salvo'), 'B', 'B', 'B');
    expect([lost(t, 'B'), t.left]).toEqual([4 + 6, 0]);
  });
  it('pow.arcane.arcane-bolt (5520): the extra die of an Empowered Critical Cast is a d8', () => {
    const t = put(['A...B'], { A: mage('arcane-bolt'), B: foe() }).start('A');
    t.dice([20, 20], [8, 3], [8, 2], [8, 4]).act(cast('arcane-bolt'), 'B', { opts: ['emp:0'] });
    expect([lost(t, 'B'), t.left]).toEqual([11, 0]);
  });
  it('pow.arcane.burning-hands (5527): a Large enemy suffers it once, and Blocking Terrain shelters', () => {
    const t = put(['.....', '.....', 'AB...', '.....'], { A: mage('burning-hands'), B: { m: 'mon.gorebeak-bear', av: 0, hp: 40 } }).start('A');
    t.dice(OK, [6, 4]).act(cast('burning-hands'), { at: [0, 2], dir: t.sq(3, 2) });
    expect([t.evs('damage').length, t.left]).toEqual([1, 0]);
    const w = put(['.#...', 'C#B..', '.#...'], { C: mage('burning-hands'), B: foe() }).start('C').free();
    if (w.no(cast('burning-hands'), { at: [0, 1], dir: w.sq(3, 1) }) === null) w.dice(OK).act(cast('burning-hands'), { at: [0, 1], dir: w.sq(3, 1) });
    expect(lost(w, 'B')).toBe(0);
  });
  it('pow.arcane.ice-ray (5534): whoever is Immune to ice is slowed all the same, and two rays do not add up', () => {
    const t = put(['A...B'], { A: mage('ice-ray'), B: foe({ rules: [COLD] }) }).start('A'), was = speedOf(t.s, t.u('B'), 'walk');
    t.dice(OK, [10, 5]).act(cast('ice-ray'), 'B').dice(OK, [10, 5]).act(cast('ice-ray'), 'B', { opts: ['emp:0'] });
    expect([lost(t, 'B'), was - speedOf(t.s, t.u('B'), 'walk')]).toEqual([0, 10]);
  });
  it('pow.arcane.force-push (5541): a Boss is Pushed as anybody, and a Critical Cast adds a d4 to the Collision', () => {
    const t = boss(put(['........', 'AB......', '........'], { A: mage('force-push'), B: { m: 'mon.goblin' } }), 'B').start('A').dice(OK).act(cast('force-push'), 'B');
    expect([t.u('B').sq, shaken(t, 'B')]).toEqual([t.sq(3, 1), false]);
    const w = put(['###.....', 'AB#.....', '###.....'], { A: mage('force-push'), B: foe() }).start('A').dice([20, 20], [4, 1], [4, 2]).act(cast('force-push'), 'B');
    const own = w.evs('damage').filter((e) => e.u === w.id('B') && String(e.type) === 'arcane');
    expect([own.length, Number(own[0].n), w.left]).toEqual([1, 1 + 2 + 2, 0]);
  });
  it('pow.arcane.arcane-mark (5548): damage that is no attack and no Power counts as the next instance, and uses it up', () => {
    const t = put(['A...B'], { A: mage(['arcane-mark'], { rules: [ZAP] }), B: foe() }).start('A').dice(OK).act(cast('arcane-mark'), 'B');
    t.act(`ability:${ZAP}#act.go`, 'B');
    expect(lost(t, 'B')).toBe(3);
    t.act(`ability:${ZAP}#act.go`, 'B');
    expect(lost(t, 'B')).toBe(4);
  });
  it('pow.arcane.spell-shield (5555): a negative INT never adds to the damage', () => {
    const t = put(['A...B'], { A: mage('arcane-bolt', {}, 0), B: mage('spell-shield', { side: 1, hp: 40 }, -1) }).start('A').say('Spell Shield');
    t.dice(OK, [20, 18], [12, 9]).act(cast('arcane-bolt'), 'B');
    expect([lost(t, 'B'), t.u('B').ap, t.left]).toEqual([9, 8, 0]);
  });
  it('pow.arcane.feather-fall (5561): 13" is too far, and the caster may save themselves', () => {
    const go = (rows: string[], who: Record<string, Who>, say: string[]): Table => {
      const t = put(rows, who);
      t.set((s) => { const b = t.u('B').sq; s.patches.push({ id: 900, cells: [b - 1, b], elev: 4 } as never); s.terrKey = 'ledge'; for (const u of ['A', 'B']) s.units[t.id(u)].z = 4; });
      return t.start('A').say(...say).free().act(`ability:${FALL}#act.go`, 'B');
    };
    const A: Who = { plain: [0, 0, 0, 0], rules: [FALL] };
    const far = go(['.AB..............C'], { A, B: foe(), C: mage('feather-fall', { side: 1 }, 9) }, ['Feather Fall']);
    expect([far.u('C').ap, conds(far, 'B').includes('prone')]).toEqual([9, true]);
    const own = go(['.AB..............'], { A, B: mage('feather-fall', { side: 1, hp: 40 }, 30) }, ['Feather Fall']);
    expect(own.u('B').ap).toBe(8);
  });
  it('pow.arcane.grease (5567): whoever walks into it makes a DEX Check, and falls Prone on a failure (911)', () => {
    const t = put(['A.......', '......B.'], { A: mage('grease'), B: foe() }).start('A').dice(OK).act(cast('grease'), { at: [3, 0] }).end().start('B');
    t.dice([20, 3]).move(4, 1);
    expect([conds(t, 'B').includes('prone'), t.left]).toEqual([true, 0]);
  });
  it('pow.arcane.energize (5573): 6" and no farther, no enemy, and the caster too', () => {
    const t = put(['A.....B', 'C......', '......D'], { A: mage('energize'), B: foe({ side: 0 }), C: foe(), D: foe({ side: 0 }) }).start('A');
    expect([t.no(cast('energize'), 'B'), t.no(cast('energize'), 'C') === null]).toEqual([null, false]);
    t.dice(OK).act(cast('energize'), 'A');
    expect(t.u('A').ap).toBe(9 - 1 + 1);
    expect(put(['A......B'], { A: mage('energize'), B: foe({ side: 0 }) }).start('A').no(cast('energize'), 'B')).not.toBeNull();
  });
  it('pow.arcane.static-field (5580): a Monster fails without a roll, and whoever failed makes no Reflex Attack', () => {
    const m = put(['A..B'], { A: mage('static-field'), B: { m: 'mon.goblin', hp: 40 } }).start('A').dice(OK, [4, 3]).act(cast('static-field'), 'B');
    expect([m.left, m.u('B').rules.length > 0]).toEqual([0, true]);
    const go = (nat: number): number => put(['.....', 'BA...', '.....'], { A: mage('static-field', { hp: 40 }), B: swing() }).start('A').dice(OK, [4, 3], [20, nat]).act(cast('static-field'), 'B').free().say('Reflex').move(4, 1).u('B').ap;
    expect([go(18), go(2)]).toEqual([8, 9]);
  });
  it('pow.arcane.lull (5586): a Boss does not sleep, but is shaken (10165)', () => {
    const t = boss(put(['AB...', '.....'], { A: mage('lull'), B: { m: 'mon.goblin' } }), 'B').start('A').dice(OK).act(cast('lull'), 'B');
    expect([conds(t, 'B'), shaken(t, 'B'), t.left]).toEqual([[], true, 0]);
  });
  it('pow.arcane.shield-pulse (5593): the +1 AV comes also when the reduction stops everything, and ends with the round', () => {
    const t = put(['AB'], { A: swing({ side: 0 }), B: mage('shield-pulse', { side: 1, hp: 40 }) }).start('A').say('Shield Pulse');
    t.dice(OK, [10, 2], [6, 5]).act('attack:0', 'B');
    expect(lost(t, 'B')).toBe(0);
    t.dice([10, 8], [10, 8]).act('attack:0', 'B');
    expect(lost(t, 'B')).toBe(10);
    t.end().round().start('A').dice([10, 8]).act('attack:0', 'B');
    expect(lost(t, 'B')).toBe(10 + 11);
  });
  it('pow.arcane.mana-siphon (5599): at full NRG the caster gains nothing, and the target still loses 1', () => {
    const t = put(['A...B'], { A: mage('mana-siphon'), B: foe({ nrg: 2, rules: [FULL] }) }).set((s) => { s.units[0].nrg = maxNrg(s, s.units[0]); }).start('A'), was = t.u('A').nrg;
    t.dice(OK).act(cast('mana-siphon'), 'B');
    expect([t.u('A').nrg === was, t.u('B').nrg]).toEqual([true, 1]);
  });
  it('pow.arcane.phase-step (5606): 6" and no farther, not out of LOS, and not onto anybody', () => {
    const t = put(['A..B....', '####....', '........'], { A: mage('phase-step'), B: foe({ side: 0 }) }).start('A');
    t.stop = true;
    t.dice(OK).act(cast('phase-step'));
    const at = t.ask!.options.map((o) => Number(o.id.replace(/\D+/g, '')));
    expect([at.includes(6), at.includes(7), at.includes(3), at.includes(t.sq(0, 2))]).toEqual([true, false, false, false]);
  });
  it('pow.arcane.arcane-ward (5611): a second Ward does not add to the first: the stronger counts (500)', () => {
    const t = put(['AB.C'], { A: mage('arcane-ward'), B: foe({ side: 0 }), C: swing() }).start('A').dice(OK, OK).act(cast('arcane-ward'), 'B', { opts: ['emp:0'] }).act(cast('arcane-ward'), 'B').end().start('C');
    t.move(2, 0).dice([10, 8]).act('attack:0', 'B');
    expect(lost(t, 'B')).toBe(11 - 3);
  });
  it('pow.arcane.disrupt-focus (5618): the Monster really leaves out its AI Steps, and only for one activation', () => {
    const gore = (t: Table): boolean => t.last.some((e) => e.t === 'ai' && JSON.stringify(e).includes('charging-gore') && (e as { by?: unknown }).by === 'step');
    const go = (zap: boolean): Table => {
      const t = put(['A......B..', '..........', '..........'], { A: mage('disrupt-focus', { hp: 90, lvl: 9 }), B: { m: 'mon.gorebeak-bear' } }).start('A');
      if (zap) t.dice(OK).act(cast('disrupt-focus'), 'B');
      return t.free().end().start('B');
    };
    expect([gore(go(false)), gore(go(true))]).toEqual([true, false]);
  });
  it('pow.arcane.arcane-snare (5624): a Boss is shaken in place of Immobilized', () => {
    const t = boss(put(['A...B'], { A: mage('arcane-snare'), B: { m: 'mon.goblin' } }), 'B').start('A').dice(OK).act(cast('arcane-snare'), 'B');
    expect([conds(t, 'B'), shaken(t, 'B')]).toEqual([[], true]);
  });
  it('pow.arcane.mage-armour (5630): Temporary HP does not add up: the higher value stays (1586)', () => {
    const go = (thp: number): number => put(['A...'], { A: mage('mage-armour', { thp }) }).start('A').dice(OK).act(cast('mage-armour'), { opts: ['emp:0'] }).u('A').thp;
    expect([go(3), go(8)]).toEqual([5, 8]);
    // Without Empower, what they have is left alone.
    expect(put(['A...'], { A: mage('mage-armour', { thp: 4 }) }).start('A').dice(OK).act(cast('mage-armour')).u('A').thp).toBe(4);
  });
  it('pow.arcane.spell-lance (5636): a Hidden enemy cannot be chosen, and the next Power meets Cover as always', () => {
    const t = put(['A.C.B'], { A: mage(['spell-lance', 'arcane-bolt']), B: foe(), C: foe() }).start('A').dice(OK, [12, 7]).act(cast('spell-lance'), 'B');
    t.dice(OK, OK, [12, 7], [12, 3]).act(cast('arcane-bolt'), 'B');
    expect([lost(t, 'B'), t.left]).toEqual([9 + 5, 0]);
    const h = put(['A..cB'], { A: mage('spell-lance'), B: foe({ hidden: true }) }).start('A');
    expect(h.no(cast('spell-lance'), 'B')).toMatch(/Hidden/);
  });
  it('pow.arcane.spell-lance (5636, R-219): the Cover of Darkness still gives Disadvantage on the Casting Check', () => {
    const t = put(['A...B'], { A: mage('spell-lance'), B: foe() }, { dark: true }).start('A').dice(OK, OK, [12, 7], [12, 3]).act(cast('spell-lance'), 'B');
    expect([lost(t, 'B'), t.left]).toEqual([5, 0]);
  });
});

describe('second audit of arcane-1', () => {
  const lay = (t: Table, x: number, y: number, more: Record<string, unknown> = {}): Table => t.run((g) => { addObj(g, { at: t.sq(x, y), kind: 'loot', name: 'Crate', key: 'crate', carry: true, ...more }); }).start('A');
  const hand = (rows: string[], x: number, y: number, more: Record<string, unknown> = {}): Table => lay(put(rows, { A: mage('mage-hand'), ...(rows.join('').includes('B') ? { B: foe() } : {}) }), x, y, more);
  it('pow.arcane.mage-hand (5477, 5281): the object itself must be in LOS, and the place is measured from the caster', () => {
    expect(hand(['A...', '###.', '....'], 0, 2).no(cast('mage-hand'), { o: [0] }, [0, 0])).not.toBeNull();
    // A diagonal step counts 1.5": 6 across and 4 down are 8" from the caster, and 6 across and 5 down are 8.5", though only 5" from where it lay.
    const go = (): Table => hand(['A......', '.......', '.......', '.......', '.......', '.......'], 6, 0);
    expect(go().no(cast('mage-hand'), { o: [0] }, [6, 5])).not.toBeNull();
    const t = go().dice(OK).act(cast('mage-hand'), { o: [0] }, [6, 4]);
    expect([t.s.objs[0].sq, t.u('A').ap, t.u('A').nrg]).toEqual([t.sq(6, 4), 8, 9]);
  });
  it('pow.arcane.mage-hand (5477): sets nothing down inside a wall', () => {
    expect(hand(['A..#.'], 1, 0).no(cast('mage-hand'), { o: [0] }, [3, 0])).not.toBeNull();
  });
  it('pow.arcane.mage-hand (5477): moves no objective, whatever makes it one, and nothing when the Casting Check fails', () => {
    for (const more of [{ kind: 'objective' }, { cv: 5 }, { primary: true }, { kind: 'relic' }]) expect(hand(['A.......'], 2, 0, more).no(cast('mage-hand'), { o: [0] }, [4, 0])).not.toBeNull();
    const t = hand(['A.......'], 2, 0).dice([20, 2]).act(cast('mage-hand'), { o: [0] }, [4, 0]);
    expect([t.s.objs[0].sq, t.u('A').ap]).toEqual([2, 8]);
  });
  it('pow.arcane.mage-hand (5477): opens a door 8" away, but cannot open a locked one', () => {
    C.addRule('fx.audit-arcane-1.door', 'fx.audit-arcane-1.door', { name: 'Door', acts: [{ id: 'open', name: 'Open', cost: { ap: 1 }, do: [{ op: 'object', how: 'set', x: { open: 1 }, pass: true, terrain: { type: 0 } }] }] });
    const go = (x: Record<string, unknown>): Table => lay(put(['A.........'], { A: mage('mage-hand') }), 8, 0, { kind: 'door', name: 'Door', key: 'door', carry: false, terrain: { type: 3 }, rule: 'fx.audit-arcane-1.door', x });
    const t = go({}).dice(OK).act(cast('mage-hand'), { o: [0] });
    expect([t.s.objs[0].x!.open, t.u('A').ap]).toEqual([1, 8]);
    expect(go({ locked: 1 }).no(cast('mage-hand'), { o: [0] })).not.toBeNull();
  });
  it('pow.arcane.mage-hand (5477): completes an objective only where that objective allows Mage Hand', () => {
    C.addRule('fx.audit-arcane-1.goal', 'fx.audit-arcane-1.goal', { name: 'Goal', acts: [{ id: 'pull', name: 'Pull', cost: { ap: 1 }, do: [{ op: 'tally', key: 'pulled' }] }] });
    const go = (x: Record<string, unknown>): number => lay(put(['A......'], { A: mage('mage-hand') }), 5, 0, { kind: 'objective', name: 'Lever', key: 'lever', carry: false, rule: 'fx.audit-arcane-1.goal', x }).dice(OK).act(cast('mage-hand'), { o: [0] }).evs('interact').length;
    expect([go({}), go({ hand: 1 })]).toEqual([0, 1]);
  });
  it('pow.arcane.spell-lance (5636): Cover from terrain, a zone, or a rule does nothing, for 2 AP and 1 NRG within 24"', () => {
    const go = (rows: string[], more: Partial<Who> = {}): Table => put(rows, { A: mage('spell-lance'), B: foe(more) }).start('A');
    C.addRule('fx.audit-arcane-1.cover', 'fx.audit-arcane-1.cover', { name: 'Shelter', mods: [{ q: 'cover' }] });
    for (const t of [go(['A...B'], { rules: ['fx.audit-arcane-1.cover'] }), go(['A..iB'])]) {
      t.dice(OK, [12, 7]).act(cast('spell-lance'), 'B');
      expect([lost(t, 'B'), t.left, t.u('A').ap, t.u('A').nrg]).toEqual([9, 0, 7, 8]);
    }
    const far = (n: number): string | null => go(['A' + '.'.repeat(n - 1) + 'B']).no(cast('spell-lance'), 'B');
    expect([far(24), far(25) === null]).toEqual([null, false]);
  });
  it('pow.arcane.spell-lance (5636, 698, 812): ignoring Cover draws no LOS across the depth of Cover Terrain', () => {
    const go = (s: string): string | null => put(['A..c.B'], { A: mage(s), B: foe() }).start('A').no(cast(s), 'B');
    expect(go('arcane-bolt')).not.toBeNull();
    expect(go('spell-lance')).not.toBeNull();
  });
  it('pow.arcane.spell-lance (5636, 791): Darkness gives no Cover to somebody adjacent, and keeps its own when another Cover is ignored', () => {
    const near = put(['AB'], { A: mage('spell-lance'), B: foe() }, { dark: true }).start('A').dice(OK, [12, 7]).act(cast('spell-lance'), 'B');
    expect([lost(near, 'B'), near.left]).toEqual([9, 0]);
    const t = put(['A.C.B'], { A: mage('spell-lance'), B: foe(), C: foe() }, { dark: true }).start('A').dice(OK, OK, [12, 7], [12, 3]).act(cast('spell-lance'), 'B');
    expect([lost(t, 'B'), t.left]).toEqual([5, 0]);
  });
  it('pow.arcane.spell-lance (5636, 5281): no Power crosses a zone that lets none through', () => {
    C.addRule('fx.audit-arcane-1.seal', 'fx.audit-arcane-1.seal', { name: 'Seal', acts: [{ id: 'go', name: 'Seal', cost: {}, target: [{ t: 'point', range: 12 }], do: [{ op: 'zone', at: 't0', shape: { aura: 1 }, seal: true, name: 'Seal' }] }] });
    const t = put(['A.....B'], { A: mage(['spell-lance', 'arcane-bolt'], { rules: ['fx.audit-arcane-1.seal'] }), B: foe() }).start('A');
    expect(t.no(cast('spell-lance'), 'B')).toBeNull();
    t.act('ability:fx.audit-arcane-1.seal#act.go', [3, 0]);
    expect([t.no(cast('arcane-bolt'), 'B') === null, t.no(cast('spell-lance'), 'B') === null]).toEqual([false, false]);
  });
  it('pow.arcane.spell-lance (5636): a failed Casting Check deals nothing', () => {
    const t = put(['A.C.B'], { A: mage('spell-lance'), B: foe(), C: foe() }).start('A').dice([20, 2]).act(cast('spell-lance'), 'B');
    expect([lost(t, 'B'), t.left, t.u('A').ap]).toEqual([0, 0, 7]);
  });
});

describe('the sweep: rows that were corrected, audited by somebody else', () => {
  it('pow.arcane.spell-lance (5636, 5324): any combatant is a target, an ally in Cover too, a Critical Cast adds one d12, and who is Immune suffers nothing', () => {
    const t = put(['A.CB.'], { A: mage('spell-lance'), B: { ...foe(), side: 0 }, C: foe() }).start('A').dice([20, 20], [12, 7], [12, 4]).act(cast('spell-lance'), 'B');
    expect([lost(t, 'B'), lost(t, 'C'), t.left]).toEqual([7 + 2 + 4, 0, 0]);
    C.addRule('fx.audit-arcane-1.proof', 'fx.audit-arcane-1.proof', { name: 'Proof', mods: [{ q: 'immune', v: 'arcane' }] });
    const u = put(['A.C.B'], { A: mage('spell-lance'), B: foe({ rules: ['fx.audit-arcane-1.proof'] }), C: foe() }).start('A').dice(OK, [12, 7]).act(cast('spell-lance'), 'B');
    expect([lost(u, 'B'), u.left]).toEqual([0, 0]);
  });
});
