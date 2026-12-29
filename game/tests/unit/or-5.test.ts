// What the owner ruled on the core rules and the Heroes (docs/owner/open-rulings.md, section 10). Each name begins with the owner's id and has the line of the manuscript.
import { beforeAll, describe, expect, it } from 'vitest';
import { C, ready, table, type Table, type Who } from '../kit.ts';
import { compile } from '../../src/engine/expr.ts';
import { ctx, type Ctx } from '../../src/engine/flow.ts';
import { dropObj } from '../../src/engine/battle.ts';
import { losToSq, view } from '../../src/engine/space.ts';
import { lookCtx, TELE } from '../../src/engine/target.ts';
import { heading } from '../../src/engine/unit.ts';
import type { Op, PowerSpec, RuleSpec } from '../../src/engine/types.ts';

beforeAll(async () => { await ready(); });

const ID = 'fx.or-5.';
let n = 0;
const rule = (name: string, spec: RuleSpec): string => { const id = `${ID}${name.toLowerCase().replaceAll(' ', '-')}`; if (!C.rules.has(id)) C.addRule(id, id, { name, ...spec }); return id; };
const power = (id: string, spec: Omit<PowerSpec, 'id'>): string => { C.powers.delete(id); C.addPower(id, { id, ...spec } as never); return id; };
const hero = (x: Partial<Who> = {}): Who => ({ plain: [0, 0, 0, 0], hp: 60, luck: 0, ap: 0, ...x });
const foe = (x: Partial<Who> = {}): Who => hero({ side: 1, ...x });
const caster = (p: string, x: Partial<Who> = {}): Who => hero({ plain: [0, 0, 3, 0], ap: 9, nrg: 30, rec: { powers: [p] }, ...x });
const put = (rows: string[], who: Record<string, Who>, x: Record<string, unknown> = {}): Table => table({ rows, who, ...x } as never);
const run = (t: Table, who: string, ops: Op[], x: Partial<Ctx> = {}): Table => {
  const ent = `${ID}p${n++}`, u = t.id(who);
  C.addProg(`${ent}#do`, ent, ops);
  return t.run((g) => g.push('prog', { c: ctx({ self: u, tgt: u, by: u, own: u, ent, ...x }), ps: [{ p: `${ent}#do`, i: 0 }] }));
};
const lost = (t: Table, who: string, from = 60): number => from - t.u(who).hp;
const has = (t: Table, who: string, c: string): boolean => t.u(who).cond.some((x) => x.c === c);
const at = (t: Table, who: string): [number, number] => [t.u(who).sq % t.s.map.w, Math.floor(t.u(who).sq / t.s.map.w)];
/** Stays Hidden on open ground. */
const shade = (): string => rule('Shade', { mods: [{ q: 'hideAnywhere', v: 'cover' }] });
const BOLT = 'pow.arcane.arcane-bolt';

describe('Core rules', () => {
  it('D-60 (915): who becomes Prone in the middle of a movement travels the way they entered the last square', () => {
    const u = put(['A...'], { A: hero() });
    u.set((s) => { s.stack.push({ op: 'move', step: 3, v: { u: 0, dir: 2, trail: [s.map.w, 0], info: { sq: s.map.w, how: 'w' }, path: [[0, 'w'], [s.map.w, 'w']] } } as never); });
    // The next step, which something interrupts, would go south.
    expect(heading(u.s, u.u('A'))).toBe(2);
  });
  it('D-36 (684): two on the same roof see each other across it', () => {
    const t = put(['A222B', '22222'].map((r) => r.replace('A', '2').replace('B', '2')), { A: hero(), B: foe() });
    t.set((s) => { for (const [i, x] of [[0, 0], [1, 4]]) { s.units[i].at = 'in'; s.units[i].sq = x; s.units[i].z = 2; } });
    expect([view(t.s, t.u('A'), t.u('B')).ok, losToSq(t.s, t.u('A'), 4)]).toEqual([true, true]);
  });
  it('D-39 (1890): an ally cannot target somebody Hidden either, and a rule that needs no LOS still can', () => {
    const go = (los: boolean, hidden: boolean): string | null => {
      const r = rule(`Aid ${los}`, { acts: [{ id: 'go', name: 'Aid', cost: { ap: 1 }, target: [{ t: 'unit', who: 'ally', range: 12, ...(los ? {} : { los: false as const }) }], do: [{ op: 'heal', to: 't0', roll: '1' }] }] });
      return put(['A....B'], { A: hero({ ap: 3, rules: [r] }), B: hero({ hidden, rules: [shade()] }) }).start('A').no(`ability:${r}#act.go`, 'B');
    };
    expect([go(true, false), go(true, true), go(false, true)]).toEqual([null, expect.stringMatching(/Hidden/), null]);
  });
  it('D-85 (10171): the Boss answers an activation inside another one, and the outer one goes on afterwards', () => {
    const t = put(['A.B.......', '..........', '..........', '........M.'], { A: hero({ ap: 3 }), B: hero({ ap: 3 }), M: { m: 'mon.the-ancient-void-dragon' } }).start('A');
    run(t, 'A', [{ op: 'extraAct', who: 'tgt' }], { tgt: t.id('B') });
    expect(t.ask?.u).toBe(t.id('B'));
    t.end();
    expect((t.evs('act.start') as unknown as { u: number; assault?: number }[]).map((e) => [e.u, e.assault])).toEqual([[t.id('A'), undefined], [t.id('B'), undefined], [t.id('M'), t.id('B')]]);
    // The outer one ends after the Boss's.
    expect(t.evs('act.end').map((e) => e.u).slice(0, 2)).toEqual([t.id('B'), t.id('M')]);
    if (t.u('A').hp > 0) expect([t.ask?.point, t.ask?.u, t.u('A').acting]).toEqual(['act', t.id('A'), true]);
  });
  it('D-95 (7519): Command the Moment does not choose somebody whose own activation is in progress', () => {
    const P = 'pow.psychic.command-the-moment', t = put(['A...B'], { A: caster(P), B: hero({ ap: 3 }) }).start('A');
    expect(t.no(`power:${P}`, 'B')).toBeNull();
    t.set((s) => { s.units[t.id('B')].acting = true; });
    expect(t.no(`power:${P}`, 'B')).not.toBeNull();
  });
  it('D-89 (1075): 1 AP that went to a Reaction counts as spent in the activation', () => {
    const r = rule('Answer', { reacts: [{ id: 'r', name: 'Answer', on: 'declare', cost: { ap: 1 }, effect: { k: 'reduce', roll: '1' } }] });
    const t = put(['A...B'], { A: hero({ ap: 3, rules: [r] }), B: foe({ ap: 3 }) }).start('A');
    expect(t.s.ask!.ctx.end).toBe(false);
    run(t.say(r), 'B', [{ op: 'damage', to: 'tgt', roll: '3', type: 'fire' }], { tgt: t.id('A') });
    expect([lost(t, 'A'), t.u('A').ap, t.u('A').spentAp]).toEqual([2, 2, 1]);
  });
  it('D-125 (1439): other AV counts first, and each effect spends only what the shield has prevented', () => {
    const S = power('pow.arcane.arcane-salvo', { target: [1, 2, 3].map(() => ({ t: 'unit' as const, who: 'enemy' as const, range: 12 })), do: [{ op: 'each', of: 't0 + t1 + t2', do: [{ op: 'damage', to: 'tgt', roll: '2', type: 'blunt' }] }] });
    const half = rule('Thin Plate', { mods: [{ q: 'defAvMult', v: 0.5 }] });
    const t = put(['A...B'], { A: caster(S), B: foe({ av: 2, ap: 3, rules: [half], rec: { items: [{ e: 'shd.targe', q: 1, slot: 'off' }] } as never }) }).start('A').say('react.block').dice([20, 15], [4, 4]).act(`power:${S}`, 'B', 'B', 'B');
    // Of 2 the other AV, halved, stops 1 each time, and the shield the other 1. Its 4 are enough for all three.
    expect([lost(t, 'B'), t.left]).toEqual([0, 0]);
  });
  it('D-129 to D-131 (1509): the controller of the target says which flat reduction applies first when that matters', () => {
    const all = rule('Any Ward', { mods: [{ q: 'reduce', v: 4 }] }), fire = rule('Fire Ward', { mods: [{ q: 'reduce', v: 4, type: 'fire' }] });
    const go = (rules: string[], ...say: string[]): Table => { const t = put(['A...B'], { A: foe(), B: hero({ rules }) }).say(...say); return run(t, 'A', [{ op: 'damage', to: 'tgt', roll: '5', type: 'fire', also: [{ roll: '5', type: 'ice' }] }], { tgt: t.id('B') }); };
    const best = go([all, fire]), other = go([all, fire], 'Any Ward');
    // Fire first: 5 - 4 = 1, and then 1 of the fire and 3 of the ice. Any first: 4 of the fire, and then the last 1 of it.
    expect([lost(best, 'B'), lost(other, 'B')]).toEqual([2, 5]);
    expect([best, other, go([all]), go([fire])].map((t) => t.asked.filter((q) => q.point === 'order').length)).toEqual([1, 1, 0, 0]);
  });
  it('D-158 (1906 to 1914): to be Knocked Out does not end Hidden', () => {
    const t = put(['A....B'], { A: foe(), B: hero({ hp: 3, hidden: true, rules: [shade()] }) });
    run(t, 'B', [{ op: 'lose', to: 'self', roll: '9' }]);
    expect([t.u('B').hp, has(t, 'B', 'knockedOut'), has(t, 'B', 'hidden')]).toEqual([0, true, true]);
  });
  it('D-162 (1809): with only one Hand left, the controller chooses what stays in it', () => {
    const arm = rule('Bad Arm', { mods: [{ q: 'handsMax', v: 1 }] });
    const go = (...say: string[]): string[] => {
      const t = put(['A...B'], { A: hero({ hp: 0, cond: { knockedOut: true }, rules: [arm], rec: { items: [{ e: 'wpn.dagger', q: 1, slot: 'main' }, { e: 'shd.buckler', q: 1, slot: 'off' }] } as never }), B: foe() }).say(...say);
      run(t, 'A', [{ op: 'heal', to: 'self', roll: '5' }]);
      return t.u('A').items.filter((x) => x.slot).map((x) => x.e);
    };
    expect([go(), go('Buckler')]).toEqual([['wpn.dagger'], ['shd.buckler']]);
  });
  it('D-185 (1902): a harmful Power whose Casting Check fails ends Hidden all the same', () => {
    const go = (die: number): boolean => { const t = put(['A.....B'], { A: caster(BOLT, { hidden: true, rules: [shade()] }), B: foe() }).start('A'); t.dice([20, die], [12, 3], [12, 3]).act(`power:${BOLT}`, 'B'); return has(t, 'A', 'hidden'); };
    expect([go(2), go(15)]).toEqual([false, false]);
  });
  it('D-188 (1900): each target makes its own first Check with Disadvantage', () => {
    const r = rule('Quake', { acts: [{ id: 'go', name: 'Quake', cost: { ap: 1 }, target: [{ t: 'area', shape: { burst: 2 }, range: 12, hits: 'any' }], do: [{ op: 'check', who: 'area', ab: 'STR', fail: [{ op: 'cond', to: 'tgt', c: 'slowed' }] }] }] });
    const t = put(['A......B.', '.......C.'], { A: hero({ ap: 3, hidden: true, rules: [shade(), r] }), B: foe(), C: foe() }).start('A').dice([20, 15], [20, 2], [20, 15], [20, 2]).act(`ability:${r}#act.go`, { at: [7, 0] });
    expect([has(t, 'B', 'slowed'), has(t, 'C', 'slowed'), t.left]).toEqual([true, true, 0]);
  });
  it('D-410 (1309): who cannot move does not choose to teleport either, but may be teleported by somebody else', () => {
    const still = rule('Stillness', { mods: [{ q: 'noMove' }] }), t = put(['A...B'], { A: hero({ rules: [still] }), B: hero() }), a = t.u('A');
    expect([TELE.test(t.s, a, a.id, false), TELE.test(t.s, a, t.id('B'), false) !== null]).toEqual([null, true]);
  });
  it('D-927 (3427): of equally near spaces the controller chooses, and dice do for a Monster', () => {
    const go = (who: Who): Table => { const t = put(['.....', '.....', '..A..', '.....', 'B....'], { A: hero(), B: who }); t.stop = true; return run(t, 'A', [{ op: 'place', who: 'tgt', at: 'self' }], { tgt: t.id('B') }); };
    const t = go(hero());
    expect([t.ask?.point, t.ask?.u, t.ask!.options.length > 1]).toEqual(['square', t.id('B'), true]);
    const pick = t.ask!.options.at(-1)!;
    t.answer(pick.id);
    expect(t.u('B').sq).toBe(pick.sq);
    const m = go({ m: 'mon.orc' });
    expect([m.ask?.title, at(m, 'B')[1] < 4]).toEqual(['idle', true]);
  });
  it('D-22 (590): what a Summon drops lies in its own space, on top of another object too', () => {
    const t = put(['S....'], { S: { m: 'mon.summon.dire-wolf', side: 0 } });
    t.run((g) => { for (const key of ['x', 'y']) g.s.objs.push({ id: g.s.nextId++, key, name: key, kind: 'token', sq: t.sq(0, 0), held: -1, owner: -1 } as never); g.s.objs[1].held = t.id('S'); g.s.objs[1].sq = -1; dropObj(g, g.s.units[t.id('S')], g.s.objs[1]); g.pop(); });
    expect(t.s.objs.map((o) => o.sq)).toEqual([t.sq(0, 0), t.sq(0, 0)]);
  });
  it('D-322 (1361 to 1365): a Push is "up to", so that its maker may leave the target where it is', () => {
    const go = (...say: string[]): [number, number] => { const t = put(['A.B.......'], { A: hero(), B: foe() }).say(...say); return at(run(t, 'A', [{ op: 'push', to: 'tgt', d: 3 }], { tgt: t.id('B') }), 'B'); };
    expect([go(), go('East, 1'), go('stay')]).toEqual([[5, 0], [3, 0], [2, 0]]);
  });
});

describe('Heroes', () => {
  it('D-205 and D-319 (3256): an Animal Companion counts as a Hireling', () => {
    const t = put(['A.B'], { A: hero(), B: hero() }).set((s) => { s.units[1].kind = 'companion'; }), says = (w: string): unknown => compile('self.hireling')(lookCtx(t.s, ctx({ self: t.id(w), own: t.id(w), tgt: t.id(w) })));
    expect([says('A'), says('B')].map(Boolean)).toEqual([false, true]);
  });
  it('D-227 (2482): what lowers the final damage comes off after the coating has joined', () => {
    const less = rule('Dull', { mods: [{ q: 'finalDmg', v: -1 }] });
    const go = (rules: string[]): number => {
      const t = put(['AB'], { A: hero({ ap: 3, rules, rec: { items: [{ e: 'wpn.dagger', q: 1, slot: 'main' }] } as never }), B: foe() });
      t.set((s) => { s.units[t.id('A')].weapons[0].coat = { r: 'psn.t1.basic-venom', by: t.id('A') } as never; }).start('A').dice([4, 2], [4, 3]);
      t.act('attack:0', 'B');
      return lost(t, 'B');
    };
    expect(go([]) - go([less])).toBe(1);
  });
  it('D-233 (2538): Dark Devotion that restores nothing is not used up', () => {
    const t = put(['ACBD....'], { A: hero({ hp: 20, rec: { bg: 'bg.cultist' } }), C: hero(), B: foe({ hp: 1 }), D: foe({ hp: 1 }) });
    const kill = (w: string): number => { run(t, 'C', [{ op: 'damage', to: 'tgt', roll: '5', type: 'fire' }], { tgt: t.id(w) }); return t.u('A').hp; };
    t.set((s) => { s.units[t.id('A')].hp = s.units[t.id('A')].hpMax; });
    const full = kill('B');
    t.set((s) => { s.units[t.id('A')].hp = 5; });
    t.say('yes'); // RC532 2601: "you may restore up to 2 HP to yourself. If this restores no HP, the use is not spent."
    expect([full, kill('D')]).toEqual([20, 7]);
  });
  it('D-219 (2322): the +2 of Savage Attacks has the type of the die that exploded', () => {
    const r = rule('Fire Edge', { mods: [{ q: 'dmgType', v: 'fire' }] });
    const t = put(['AB'], { A: hero({ ap: 3, rules: [r], rec: { anc: 'anc.orc', items: [{ e: 'wpn.longsword', q: 1, slot: 'main' }] } as never }), B: foe() }).start('A').dice([8, 8], [8, 7]).act('attack:0', 'B');
    expect((t.evs('note') as unknown as { k: string; type?: string }[]).filter((e) => e.k === 'extra').map((e) => e.type)).toEqual(['fire']);
  });
  it('D-299 (3035): Quick Cast costs nothing without a spell, and makes a 2 AP Reaction spell cost 1 AP and 1 NRG more', () => {
    const Q = 'tal.wizard.quick-cast', wiz = (p: string, x: Partial<Who> = {}): Who => hero({ plain: [0, 0, 3, 0], ap: 3, nrg: 9, rec: { cls: 'cls.wizard', lvl: 9, nrgMax: 9, powers: [p], talents: [Q] } as never, ...x });
    const t = put(['A...B'], { A: wiz(BOLT), B: foe() }).start('A').act(`ability:${Q}#act.quicken`);
    expect(t.u('A').nrg).toBe(9);
    // Q1 with D-299: only in the Wizard's own activation. Chrono Reversal costs 2 AP and 5 NRG, and with Quick Cast 1 AP and 6 NRG.
    const go = (own: boolean, say: string): number[] => { const u = put(['A...B'], { A: wiz('pow.arcane.chrono-reversal', { hp: 3 }), B: foe({ ap: 3 }) }).start(own ? 'A' : 'B').say(say, 'no'); run(u, 'B', [{ op: 'damage', to: 'tgt', roll: '1d8 + 9', type: 'fire' }], { tgt: u.id('A') }); return [3 - u.u('A').ap, 9 - u.u('A').nrg]; };
    expect([go(true, 'Quick Cast: Chrono Reversal'), go(true, 'chrono-reversal#react|'), go(false, 'Quick Cast: Chrono Reversal')]).toEqual([[1, 6], [2, 5], [0, 0]]);
  });
});
