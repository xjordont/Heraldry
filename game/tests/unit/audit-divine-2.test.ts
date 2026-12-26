// The independent audit of batch divine-2: the likeliest mistake of each entry. Every number is worked out from the text.
import { beforeAll, describe, expect, it } from 'vitest';
import { C, ready, table, type Table, type TableOpts, type Who } from '../kit.ts';
import { addCond, canReact } from '../../src/engine/unit.ts';

const X = 'fx.audit-divine-2', FULL = `${X}.full`, PROOF = `${X}.proof`, SHADE = `${X}.shade`, DO = `${X}.do`;
beforeAll(async () => {
  await ready('divine-1', 'divine-2', 'divine-3', 'arcane-1', 'scroll-1');
  C.addRule(FULL, FULL, { name: 'Full', mods: [{ q: 'nrgMax', v: 30 }] });
  C.addRule(PROOF, PROOF, { name: 'Proof', mods: [{ q: 'immune', v: 'fire' }] });
  C.addRule(SHADE, SHADE, { name: 'Shade', mods: [{ q: 'hideAnywhere', v: 'cover' }] });
  const at = { t: 'unit', who: 'any', range: 24, los: false } as const;
  C.addRule(DO, DO, { name: 'Trials', acts: [
    { id: 'drain', name: 'Drain', cost: {}, target: [at], do: [{ op: 'lose', to: 'tgt', roll: '3' }] },
    { id: 'burn', name: 'Burn', cost: {}, target: [at], do: [{ op: 'damage', to: 'tgt', roll: '9', type: 'fire' }] },
    { id: 'tire', name: 'Tire', cost: {}, target: [at], do: [{ op: 'ap', to: 'tgt', n: -2 }] },
    { id: 'pull', name: 'Pull', cost: {}, target: [at], do: [{ op: 'pull', to: 'tgt', d: 3 }] },
    { id: 'shove', name: 'Shove', cost: {}, target: [at], do: [{ op: 'push', to: 'tgt', d: 2 }] },
    { id: 'goad', name: 'Goad', cost: {}, target: [at], do: [{ op: 'attack', who: 'tgt', at: 'self', free: true }] },
  ] });
});
const id = (s: string): string => (s.includes('.') ? s : `pow.divine.${s}`), cast = (s: string): string => `power:${id(s)}`, trial = (s: string): string => `ability:${DO}#act.${s}`;
/** Level 10, so that no Monster is of a higher Level (5288). */
const priest = (s: string | string[], x: Partial<Who> = {}, spi = 2): Who => ({ plain: [0, 0, 0, spi], ap: 9, nrg: 30, luck: 0, hp: 60, lvl: 10, ...x, rules: [FULL, DO, ...(x.rules ?? [])], rec: { powers: [s].flat().map(id), ...x.rec } });
const foe = (x: Partial<Who> = {}): Who => ({ plain: [0, 0, 0, 0], side: 1, hp: 60, luck: 0, ...x });
const pal = (x: Partial<Who> = {}): Who => foe({ side: 0, ...x });
const swing = (x: Partial<Who> = {}, ...items: string[]): Who => ({ plain: [3, 0, 0, 0], ap: 9, hp: 60, luck: 0, ...x, rules: [DO, ...(x.rules ?? [])], rec: { items: (items.length ? items : ['wpn.longsword']).map((e, i, l) => ({ e, q: 1, ...(l.length > 1 ? { slot: i ? 'off' as const : 'main' as const } : {}) })) } });
const put = (rows: string[], who: Record<string, Who>, x: Partial<TableOpts> = {}): Table => table({ rows, who, ...x }).set((s) => { for (const u of s.units) delete u.x?.martial; });
const lost = (t: Table, who: string, from = 60): number => from - t.u(who).hp;
const hurt = (t: Table, who: string): number => t.u(who).hpMax - t.u(who).hp;
const conds = (t: Table, who: string): string[] => t.u(who).cond.map((c) => c.c);
const set = (t: Table, who: string, f: Record<string, unknown>): Table => t.set((s) => { Object.assign(s.units[t.id(who)], f); });
const boss = (t: Table, who: string): Table => t.set((s) => { s.units[t.id(who)].mon!.boss = true; });
const OK: [number, number] = [20, 15], NAT: [number, number] = [20, 20];
const n = (k: number, d: number, r: number): [number, number][] => Array.from({ length: k }, () => [d, r]);
const rolled = (t: Table, who: string): boolean[] => t.evs('damage.roll').filter((e) => e.u === t.id(who)).map((e) => (e.dis as unknown[]).length > 0);

describe('audit of divine Tier 2', () => {
  it('pow.divine.radiant-burst (6084): a Critical Cast adds one d4 to the shared roll, and the origin is within 18"', () => {
    const t = put(['A...BC..............'], { A: priest('radiant-burst'), B: foe(), C: foe() }).start('A');
    expect(t.no(cast('radiant-burst'), { at: [19, 0] })).not.toBeNull();
    t.dice(NAT, ...n(3, 4, 1)).act(cast('radiant-burst'), { at: [4, 0] });
    expect([lost(t, 'B'), lost(t, 'C'), t.left]).toEqual([5, 5, 0]);
  });
  it('pow.divine.searing-lance (6090): a die that shows 6 explodes (5332), and a wall stops it', () => {
    const t = put(['A...B'], { A: priest('searing-lance'), B: foe() }).start('A').dice(OK, [6, 6], [6, 1], [6, 1], [6, 3]).act(cast('searing-lance'), 'B');
    expect([lost(t, 'B'), t.left]).toEqual([13, 0]);
    expect(put(['A.#.B'], { A: priest('searing-lance'), B: foe() }).start('A').no(cast('searing-lance'), 'B')).not.toBeNull();
  });
  it('pow.divine.spirit-shackles (6096): a Monster fails without a roll, and a Boss is shaken instead (10165)', () => {
    const go = (b: boolean): Table => { const t = put(['A...B'], { A: priest('spirit-shackles'), B: { m: 'mon.undead-warrior' } }); if (b) boss(t, 'B'); return t.start('A').dice(OK).act(cast('spirit-shackles'), 'B'); };
    const t = go(false), b = go(true);
    expect([conds(t, 'B'), t.left]).toEqual([['immobilized'], 0]);
    expect([conds(b, 'B'), b.u('B').mon!.shaken]).toEqual([[], true]);
  });
  it('pow.divine.beacon-of-resolve (6102): it adds nothing to Temporary HP, takes none away, and a Critical Cast does not lengthen it', () => {
    const t = put(['ABCD'], { A: priest('beacon-of-resolve'), B: pal(), C: pal(), D: foe() });
    set(t, 'B', { thp: 5 }); set(t, 'C', { thp: 15 });
    t.start('A');
    expect(t.no(cast('beacon-of-resolve'), ['D'])).not.toBeNull();
    t.dice(NAT).act(cast('beacon-of-resolve'), ['B', 'C']);
    expect([t.u('B').thp, t.u('C').thp]).toEqual([12, 15]);
    t.end().round();
    expect(t.u('B').thp).toBe(0);
  });
  it('pow.divine.mass-healing-word (6108): a Critical Cast restores 1d6 more to one of them, and nobody exceeds Max HP', () => {
    const t = put(['ABC'], { A: priest('mass-healing-word'), B: pal(), C: pal() });
    set(t, 'B', { hp: 5 }); set(t, 'C', { hp: 5 });
    t.start('A').dice(NAT, [6, 3], [4, 2]).act(cast('mass-healing-word'), ['B', 'C']);
    expect([t.u('B').hp + t.u('C').hp, t.left]).toEqual([5 + 5 + 4 + 4 + 3, 0]);
    const f = put(['AB'], { A: priest('mass-healing-word'), B: pal() });
    set(f, 'B', { hp: f.u('B').hpMax - 1 }).start('A').dice(OK, [4, 4]).act(cast('mass-healing-word'), ['B']);
    expect(hurt(f, 'B')).toBe(0);
  });
  it('pow.divine.divine-smite (6114): a thrown weapon neither gains nor spends it, and a melee attack does', () => {
    const t = put(['AB'], { A: { ...priest('divine-smite'), rec: { powers: [id('divine-smite')], items: [{ e: 'wpn.handaxe', q: 1, slot: 'main' }, { e: 'wpn.handaxe', q: 1, slot: 'off' }] } }, B: foe() }).start('A').dice(OK).act(cast('divine-smite'));
    const held = (): number => t.u('A').rules.filter((r) => r.r.includes('divine-smite')).length;
    t.dice([6, 2]).act('attack:0:thrown', 'B');
    expect([lost(t, 'B'), held(), t.left]).toEqual([2, 1, 0]);
    t.free().act('attack:1', 'B');
    expect(held()).toBe(0);
  });
  it('pow.divine.circle-of-protection (6119): the blunt part of a Power counts, even when its primary type is another', () => {
    C.powers.delete('pow.arcane.disintegrate');
    C.addPower('pow.arcane.disintegrate', { id: 'pow.arcane.disintegrate', target: [{ t: 'unit', who: 'enemy', range: 12 }], do: [{ op: 'damage', to: 't0', roll: '4', type: 'ice', also: [{ roll: '6', type: 'blunt' }] }] });
    const t = put(['AB......', '........', '........', '.......C'], { A: priest('circle-of-protection'), B: pal(), C: priest('pow.arcane.disintegrate', { side: 1 }) }).start('A').dice(OK).act(cast('circle-of-protection'), { at: [1, 0] }).end().start('C');
    t.dice(OK).act(cast('pow.arcane.disintegrate'), 'B');
    expect(lost(t, 'B')).toBe(4 + 4);
  });
  it('pow.divine.circle-of-protection (6119): a thrown weapon is a ranged weapon attack, and an enemy in the square gains nothing', () => {
    const go = (w: string): Table => put(['AB.C', '.D..'], { A: priest('circle-of-protection'), B: pal(), D: foe(), C: swing({ side: w === 'D' ? 0 : 1, plain: [0, 0, 0, 0] }, 'wpn.handaxe', 'wpn.handaxe') }).start('A').dice(OK).act(cast('circle-of-protection'), { at: [1, 0] }).end().start('C').dice([6, 3]).act('attack:0:thrown', w);
    expect([lost(go('B'), 'B'), lost(go('D'), 'D')]).toEqual([1, 3]);
  });
  // The closer's tests of the correction: 4 ice and 6 blunt at once, and a zone of a Power that deals 6 blunt to whoever starts in it.
  const mixed = (): void => {
    C.powers.delete('pow.arcane.disintegrate');
    C.addPower('pow.arcane.disintegrate', { id: 'pow.arcane.disintegrate', target: [{ t: 'unit', who: 'enemy', range: 12 }], do: [{ op: 'damage', to: 't0', roll: '4', type: 'ice', also: [{ roll: '6', type: 'blunt' }] }] });
  };
  const ring = (cast1: [number, number], say: string[] = [], who: Record<string, Who> = {}): Table =>
    put(['AB......', 'D.......', '........', '.......C'], { A: priest('circle-of-protection'), B: pal({ ap: 9 }), D: priest('circle-of-protection'), C: priest('pow.arcane.disintegrate', { side: 1 }), ...who }).start('A').say(...say).dice(cast1).act(cast('circle-of-protection'), { at: [1, 0] });
  it('pow.divine.circle-of-protection (6119, 500): two Circles give +2 together, and none to who has left', () => {
    mixed();
    const t = ring(OK).end().start('D').dice(OK).act(cast('circle-of-protection'), { at: [1, 0] }).end().start('C').dice(OK).act(cast('pow.arcane.disintegrate'), 'B');
    expect(lost(t, 'B')).toBe(4 + 4);
    t.end().start('B').move(6, 0).end().start('C').dice(OK).act(cast('pow.arcane.disintegrate'), 'B');
    expect([lost(t, 'B'), t.left]).toEqual([8 + 10, 0]);
  });
  it('pow.divine.circle-of-protection (6119, 5325): a Critical Cast makes it +3, which a plain Circle laid later does not lower, or carries +2 to the end of the next round', () => {
    mixed();
    const t = ring(NAT, ['critPlus']).end().start('D').dice(OK).act(cast('circle-of-protection'), { at: [1, 0] }).end().start('C').dice(OK).act(cast('pow.arcane.disintegrate'), 'B');
    expect([lost(t, 'B'), t.left]).toEqual([4 + 3, 0]);
    const late = (c: [number, number], ...say: string[]): number => { const u = ring(c, say).end().round().start('C').dice(OK).act(cast('pow.arcane.disintegrate'), 'B'); return lost(u, 'B'); };
    expect([late(NAT, 'critExtend'), late(NAT, 'critPlus'), late(OK)]).toEqual([4 + 4, 10, 10]);
  });
  it('pow.divine.circle-of-protection (6119): the blunt damage of the zone of a Power is dealt by a Power too', () => {
    C.powers.delete('pow.arcane.disintegrate');
    C.addPower('pow.arcane.disintegrate', { id: 'pow.arcane.disintegrate', target: [{ t: 'area', shape: { rect: [4, 4] }, range: 12 }], do: [{ op: 'zone', at: 'area', name: 'Quake', until: 'roundEnd', rule: { on: [{ at: 'actStart', who: 'enemy', do: [{ op: 'damage', to: 'self', roll: '6', type: 'blunt' }] }] } }] });
    const t = ring(OK).end().start('C').dice(OK).act(cast('pow.arcane.disintegrate'), { at: [1, 0] }).end().start('B');
    expect([lost(t, 'B'), t.left]).toEqual([4, 0]);
    mixed();
  });
  it('pow.divine.blinding-radiance (6125): a Monster fails without a roll, and every attack damage roll has Disadvantage, not only the first', () => {
    const t = put(['AB...'], { A: priest('blinding-radiance'), B: { m: 'mon.gorebeak-bear' } }).start('A').dice(OK, [6, 1]).act(cast('blinding-radiance'), { at: [1, 0] });
    expect([hurt(t, 'B'), t.left]).toEqual([3, 0]);
    t.free().end().start('B');
    const l = rolled(t, 'B');
    expect([l.length > 1, l.every(Boolean)]).toEqual([true, true]);
  });
  it('pow.divine.blinding-radiance (6125): the damage roll of a Power has no Disadvantage', () => {
    const t = put(['A.B...'], { A: priest('blinding-radiance'), B: priest('searing-lance', { side: 1 }, 0) }).start('A').dice(OK, [6, 1], [20, 2]).act(cast('blinding-radiance'), { at: [2, 0] }).end().start('B');
    t.dice(OK, ...n(3, 6, 2)).act(cast('searing-lance'), 'A');
    expect([lost(t, 'A'), t.left]).toEqual([6, 0]);
  });
  it('pow.divine.rebuke-the-profane (6131): a harmless Power at exactly 18" sets it off, and so does one that fails', () => {
    const go = (nat: number): Table => put(['A.................B'], { A: priest('divine-smite', { side: 0 }), B: priest('rebuke-the-profane', { side: 1 }) }).start('A').say('Rebuke the Profane').dice([20, nat], OK, [6, 2], [6, 3]).act(cast('divine-smite'));
    for (const nat of [15, 3]) { const t = go(nat); expect([lost(t, 'A'), t.u('B').nrg, t.left]).toEqual([7, 23, 0]); }
  });
  it('pow.divine.rebuke-the-profane (6131): not for an ally of the caster of it', () => {
    const t = put(['AB'], { A: priest('divine-smite'), B: priest('rebuke-the-profane') }).start('A').say('Rebuke the Profane').dice(OK).act(cast('divine-smite'));
    expect([lost(t, 'A'), t.u('B').ap]).toEqual([0, 9]);
  });
  it('pow.divine.aegis-intercession (6137): against an ability that chooses the ally, but not against an area (R-191)', () => {
    const t = put(['CBA'], { A: priest('aegis-intercession'), B: pal(), C: swing({ side: 1 }) }).start('C').say('Aegis Intercession').dice(OK, [6, 1], [6, 2]).act(trial('burn'), 'B');
    expect([lost(t, 'B'), t.u('A').nrg]).toEqual([9 - 5, 24]);
    const u = put(['C...B..A'], { A: priest('aegis-intercession'), B: pal(), C: priest('radiant-burst', { side: 1 }) }).start('C').say('Aegis Intercession').dice(OK, [4, 2], [4, 1]).act(cast('radiant-burst'), { at: [4, 0] });
    expect([lost(u, 'B'), u.u('A').nrg]).toEqual([5, 30]);
  });
  it('pow.divine.aegis-intercession (6137): a Critical Cast reduces 1 more, and a failed Casting Check nothing', () => {
    const go = (...d: [number, number][]): Table => put(['CBA'], { A: priest('aegis-intercession'), B: pal(), C: swing({ side: 1 }) }).start('C').say('Aegis Intercession').dice(...d).act(trial('burn'), 'B');
    const t = go(NAT, [6, 1], [6, 2]), f = go([20, 3]);
    expect([lost(t, 'B'), lost(f, 'B'), f.u('A').ap, f.u('A').nrg]).toEqual([9 - 6, 9, 8, 24]);
  });
  it('pow.divine.holy-stride (6143): never onto somebody or into a wall, and never for an enemy', () => {
    const t = put(['AB.C.#'], { A: priest('holy-stride'), B: pal(), C: foe() }).start('A');
    expect(t.no(cast('holy-stride'), 'C')).not.toBeNull();
    t.dice(OK).act(cast('holy-stride'), 'B');
    const l = (t.asked.find((q) => /Holy Stride/.test(q.title)) as unknown as { options: { sq: number }[] }).options.map((o) => o.sq);
    expect([0, 2, 3, 4, 5].map((x) => l.includes(x))).toEqual([false, true, false, true, false]);
  });
  it('pow.divine.purging-flame (6149): who is Immune to fire loses the Temporary HP all the same', () => {
    const t = put(['A..B'], { A: priest('purging-flame'), B: foe({ rules: [PROOF] }) });
    set(t, 'B', { thp: 12 }).start('A').dice(OK, [6, 2], [6, 3]).act(cast('purging-flame'), 'B');
    expect([t.u('B').thp, lost(t, 'B')]).toEqual([0, 0]);
  });
  it('pow.divine.oath-of-vengeance (6155): HP loss is not damage, a Power is, and SPI is that of the caster of the Oath', () => {
    const t = put(['A.B.C'], { A: priest('oath-of-vengeance', {}, 3), B: foe(), C: priest('searing-lance', {}, 0) }).start('A').dice(OK).act(cast('oath-of-vengeance'), 'B').end().start('C');
    t.act(trial('drain'), 'B');
    expect([lost(t, 'B'), t.left]).toEqual([3, 0]);
    t.dice(OK, ...n(3, 6, 1), [8, 4]).act(cast('searing-lance'), 'B');
    expect([lost(t, 'B'), t.left]).toEqual([3 + 3 + 7, 0]);
  });
  it('pow.divine.banish-weakness (6161): a Monster suffers what 9.1 says for lost AP, and an ally is no target', () => {
    const t = put(['A.BC'], { A: priest('banish-weakness'), B: { m: 'mon.undead-warrior' }, C: pal() }).start('A');
    expect(t.no(cast('banish-weakness'), 'C')).not.toBeNull();
    t.dice(OK).act(cast('banish-weakness'), 'B');
    expect([t.u('B').mon!.shaken, t.left]).toEqual([true, 0]);
  });
  it('pow.divine.consecrate-weapon (6167): only the chosen one of two weapons, and its die does not explode', () => {
    const go = (w: string): Table => put(['CAB'], { A: swing({ plain: [0, 0, 0, 0] }, 'wpn.dagger', 'wpn.mace'), B: foe(), C: priest('consecrate-weapon') }).start('C').say('Mace').dice(OK).act(cast('consecrate-weapon'), 'A').end().start('A').free().act(w, 'B');
    const holy = (t: Table): boolean => JSON.stringify(t.evs('damage.roll')).includes('holy');
    expect([holy(go('attack:0')), holy(go('attack:1'))]).toEqual([false, true]);
    const t = put(['CAB'], { A: swing({}), B: foe(), C: priest('consecrate-weapon') }).start('C').dice(OK).act(cast('consecrate-weapon'), 'A').end().start('A').dice([10, 5], [6, 6]).act('attack:0', 'B');
    expect([lost(t, 'B'), t.left]).toEqual([8 + 6, 0]);
  });
  const wall = (cast1: [number, number], who: Record<string, Who> = {}): Table => put(['.......', '.......', 'A...BD.', '.......', '.......', '...C...'], { A: priest('luminous-wall'), B: foe({ ap: 9 }), C: foe({ ap: 9 }), D: pal({ ap: 9 }), ...who }).start('A').dice(cast1).act(cast('luminous-wall'), { at: [2, 0], dir: 26 });
  it('pow.divine.luminous-wall (6173): being Pulled through counts, once for each enemy, and allies pass unhurt', () => {
    const t = wall(OK);
    t.dice([6, 4]).act(trial('pull'), 'B');
    expect([lost(t, 'B'), t.left]).toEqual([6, 0]);
    t.end().start('D').move(1, 1);
    expect(lost(t, 'D')).toBe(0);
    t.end().start('C').dice([6, 1]).move(1, 5);
    expect([lost(t, 'C'), t.left]).toEqual([3, 0]);
  });
  it('pow.divine.luminous-wall (6173, 5324): the die of a Critical Cast joins the first of its damage rolls, and no other', () => {
    const t = wall(NAT);
    t.dice([6, 4], [6, 2]).act(trial('pull'), 'B');
    expect([lost(t, 'B'), t.left]).toEqual([8, 0]);
    t.end().start('C').dice([6, 1]).move(1, 5);
    expect([lost(t, 'C'), t.left]).toEqual([3, 0]);
  });
  it('pow.divine.luminous-wall (6173, 5324): an ally who passes first does not use up the die of a Critical Cast', () => {
    const t = wall(NAT).end().start('D').move(1, 1).end().start('B').dice([6, 4], [6, 2]).move(1, 2);
    expect([lost(t, 'D'), lost(t, 'B'), t.left]).toEqual([0, 4 + 2 + 2, 0]);
  });
  it('pow.divine.luminous-wall (6173, 5332): the die of a Critical Cast is a base die, which explodes, and nothing is left of it after the round', () => {
    const t = wall(NAT).dice([6, 1], [6, 6], [6, 3]).act(trial('pull'), 'B');
    expect([lost(t, 'B'), t.left]).toEqual([1 + 6 + 3 + 2, 0]);
    const u = wall(NAT).end().round().start('C').move(1, 5);
    expect([lost(u, 'C'), u.left]).toEqual([0, 0]);
  });
  it('pow.divine.luminous-wall (6173, 5324): of two walls, only the one that was a Critical Cast has the die, whichever is passed first', () => {
    for (const [first, second] of [[OK, NAT], [NAT, OK]]) {
      // The second wall stands nearer to the caster, because LOS does not pass the first: B meets the first one first.
      const t = put(['.......', '.......', 'A...BD.', '.......', '.......', '...C...'], { A: priest('luminous-wall'), B: foe({ ap: 9 }), C: foe({ ap: 9 }), D: pal({ ap: 9 }) }).start('A').dice(first).act(cast('luminous-wall'), { at: [2, 0], dir: 26 }).dice(second).act(cast('luminous-wall'), { at: [1, 0], dir: 26 });
      const near = first === NAT ? 2 : 1;
      t.dice(...n(near, 6, 1)).dice(...n(3 - near, 6, 2)).act(trial('pull'), 'B');
      expect([lost(t, 'B'), t.left]).toEqual([near + 2 + (3 - near) * 2 + 2, 0]);
    }
  });
  it('pow.divine.guardian-angel (6179): not for the caster, against a Power too, and not again in the round', () => {
    const t = put(['CAB'], { A: pal(), B: swing({ side: 1 }), C: priest('guardian-angel') });
    set(t, 'A', { hp: 2 }).start('C');
    expect(t.no(cast('guardian-angel'), 'C')).not.toBeNull();
    t.dice(OK).act(cast('guardian-angel'), 'A').end().start('B').act(trial('burn'), 'A');
    expect([t.u('A').hp, t.u('A').thp]).toEqual([1, 12]);
    t.free().act(trial('burn'), 'A').act(trial('burn'), 'A');
    expect(t.u('A').hp).toBe(0);
  });
  it('pow.divine.prayer-of-stillness (6185): it holds for who walks in, and no longer for who walks out', () => {
    const t = put(['AB......C'], { A: priest('prayer-of-stillness'), B: foe({ ap: 9 }), C: foe({ ap: 9 }) }).start('A').dice(OK).act(cast('prayer-of-stillness'), { at: [1, 0] }).end();
    t.start('B').move(6, 0).end().start('C').move(7, 0);
    expect([canReact(t.s, t.u('B')), canReact(t.s, t.u('C'))]).toEqual([true, true]);
    t.end();
    const u = put(['AB.....C.'], { A: priest('prayer-of-stillness'), B: foe(), C: foe({ ap: 9 }) }).start('A').dice(OK).act(cast('prayer-of-stillness'), { at: [1, 0] }).end().start('C').move(2, 0);
    expect(canReact(u.s, u.u('C'))).toBe(false);
  });
  it('pow.divine.sunbrand (6191): a Hidden enemy at 24" and not at 25", nor behind a wall', () => {
    const go = (row: string): Table => { const t = put([row], { A: priest('sunbrand'), B: foe({ rules: [SHADE] }) }); return t.set((s) => { s.units[t.id('B')].cond.push({ c: 'hidden', by: -1 }); }).start('A'); };
    expect(go(`A${'.'.repeat(23)}B`).no(cast('sunbrand'), 'B')).toBeNull();
    expect(go(`A${'.'.repeat(24)}B`).no(cast('sunbrand'), 'B')).not.toBeNull();
    expect(go('A.#.B').no(cast('sunbrand'), 'B')).not.toBeNull();
  });
  it('pow.divine.benediction (6197): the 2 are of the primary type, so AV stops them, and a Total Miss spends them (R-201)', () => {
    const go = (av: number): Table => put(['CAB'], { A: swing(), B: foe({ av }), C: priest('benediction') }).start('C').dice(OK).act(cast('benediction'), ['A']).end().start('A');
    expect(lost(go(9).dice([10, 5]).act('attack:0', 'B'), 'B')).toBe(5 + 3 + 2 - 9);
    const t = go(0).dice([10, 1]).act('attack:0', 'B').dice([10, 5], [10, 5]).act('attack:0', 'B');
    expect([lost(t, 'B'), t.left]).toEqual([8, 0]);
  });
});

describe('sweep 2: Circle of Protection', () => {
  it('sweep pow.divine.circle-of-protection (6123, 1766): the bolt of a Monster is a ranged attack, and only allies in the area have the +2 AV', () => {
    const go = (y: number, seed: number): number => { const t = put(['A..B......W', ...Array<string>(11).fill('...........')], { A: priest('circle-of-protection'), B: pal(), W: { m: 'mon.undead-crossbowman' } }, { seed }).start('A').dice(OK).act(cast('circle-of-protection'), { at: [2, y] }).free().end().start('W'); return lost(t, 'B'); };
    // 1d6 + 3: from 9 on it is a Critical Hit, and a piercing one ignores AV (1558).
    let n = 0;
    for (let seed = 1; seed <= 12; seed++) { const out = go(8, seed); if (out >= 2 && out < 9) { n++; expect(go(1, seed)).toBe(out - 2); } }
    expect(n).toBeGreaterThan(0);
  });
});
