// What a choice does, said at the moment of the choice: what heals and how much, what a form is, what a gift would lose, and what a Luck Point buys.
import { beforeAll, describe, expect, it } from 'vitest';
import { costAt, rangeAt, type Name } from '../../src/board/overlays.ts';
import { nameAt } from '../../src/board/pieces.ts';
import { advice } from '../../src/engine/advice.ts';
import { preview } from '../../src/engine/preview.ts';
import { probe } from '../../src/engine/cast.ts';
import { addCond, risen } from '../../src/engine/unit.ts';
import type { ActionDecl, Ask, Ev, Uid } from '../../src/engine/types.ts';
import { purpose, testsSay } from '../../src/ui/acts.ts';
import { setDb } from '../../src/ui/book.ts';
import { addsSay, deed, gainsSay, inBrief, resolveSays } from '../../src/ui/deeds.ts';
import { fakeSession } from '../../src/ui/fake.ts';
import { Log } from '../../src/ui/log.ts';
import { gift, ORDERS } from '../../src/ui/orders.ts';
import { Table } from '../../src/ui/table.ts';
import { ready, table, type Table as Kit } from '../kit.ts';

beforeAll(async () => { setDb(await ready('monsters-basic')); });
const at = (rows: string[], who: Record<string, object>): Kit => table({ rows, who } as never);
const cast = (p: string, u: Uid): ActionDecl => ({ k: 'power', p, sel: [{ u: [u] }] }) as ActionDecl;
const use = (r: string, u?: Uid): ActionDecl => ({ k: 'ability', r, sel: u === undefined ? [] : [{ u: [u] }] }) as ActionDecl;
const plain = (x: string): string => x.replace(/\*\*/g, '');
const say = (t: Kit, who: string, d: ActionDecl): string => { const p = preview(t.s, t.id(who), d); return plain(gainsSay(t.s, p, (p.check ?? 1) < 1).join(' ')); };
const healer = (power: string): object => ({ hero: 'hero.basic.oathscale', nrg: 9, rec: { powers: [power] } });

describe('what heals', () => {
  it('says how much on average, what is usual, and what they have now, and does not count what goes to waste', () => {
    const t = at(['AB'], { A: healer('pow.divine.healing-touch'), B: { hero: 'hero.basic.ironscar', side: 0, hp: 3 } }).start('A'), p = preview(t.s, t.id('A'), cast('pow.divine.healing-touch', t.id('B'))), g = p.gains![0];
    expect(g).toMatchObject({ u: t.id('B'), k: 'hp', room: risen(t.s, t.u('B')) - 3 }); expect(p.waste).toBeUndefined(); expect(g.avg).toBeGreaterThan(5); expect(g.lo).toBeLessThan(g.hi);
    expect(say(t, 'A', cast('pow.divine.healing-touch', t.id('B')))).toMatch(/^Once it is cast: \S+ regains [\d.]+ HP on average, usually \d+ to \d+\. They have 3 of \d+ HP\.$/);
    t.u('B').hp = risen(t.s, t.u('B')) - 1;
    expect(preview(t.s, t.id('A'), cast('pow.divine.healing-touch', t.id('B'))).gains![0]).toMatchObject({ avg: expect.closeTo(1), lo: 1, hi: 1 });
  });
  it('says that somebody has all of their HP, or is Cursed', () => {
    const t = at(['AB'], { A: healer('pow.divine.healing-touch'), B: { hero: 'hero.basic.ironscar', side: 0 } }).start('A'), d = cast('pow.divine.healing-touch', t.id('B'));
    expect(preview(t.s, t.id('A'), d).waste).toBe(true); expect(say(t, 'A', d)).toMatch(/ has all of their \d+ HP already, so this would restore nothing\.$/);
    const c = at(['AB'], { A: healer('pow.divine.healing-touch'), B: { hero: 'hero.basic.ironscar', side: 0, hp: 3, cond: { cursed: true } } }).start('A');
    expect(say(c, 'A', cast('pow.divine.healing-touch', c.id('B')))).toMatch(/ is Cursed, so this would restore nothing\.$/);
  });
  it('does so for Lay on Hands (2874)', () => {
    const t = at(['AB'], { A: { hero: 'hero.basic.oathscale', nrg: 9, rules: ['tal.paladin.lay-on-hands'] }, B: { hero: 'hero.basic.ironscar', side: 0, hp: 2 } }).start('A'), d = use('tal.paladin.lay-on-hands#act.use', t.id('B'));
    expect(say(t, 'A', d)).toMatch(/ regains [\d.]+ HP/);
    expect(plain(deed(t.s, t.u('A'), { id: 'ability:tal.paladin.lay-on-hands#act.use', ent: 'tal.paladin.lay-on-hands', label: 'Lay on Hands' }, 200)!)).toMatch(/HP/);
  });
  it('says when there is nothing to end (5945, 6765)', () => {
    const t = at(['AB'], { A: healer('pow.divine.steadfast-word'), B: { hero: 'hero.basic.ironscar', side: 0 } }).start('A');
    expect(say(t, 'A', cast('pow.divine.steadfast-word', t.id('B')))).toMatch(/ is neither Frightened nor Prone, so this would change nothing\.$/);
    const v = at(['AB'], { A: { hero: 'hero.basic.mossgrave', nrg: 9, rec: { powers: ['pow.druidic.verdant-touch'] } }, B: { hero: 'hero.basic.ironscar', side: 0, cond: { bleeding: true } } }).start('A'), x = say(v, 'A', cast('pow.druidic.verdant-touch', v.id('B')));
    expect(x).toMatch(/gains 2 Temporary HP\./); expect(x).toMatch(/ is no longer Bleeding\./);
  });
});
describe('the words of a button', () => {
  it('leave no placeholder of the book, and no Temporary HP out (6765)', () => {
    const x = plain(inBrief(undefined, undefined, 'pow.druidic.verdant-touch')!);
    expect(x).toContain('2 Temporary HP'); expect(x).not.toContain('[dX]'); expect(x).toMatch(/^Range 1"\. Remove Bleeding, Burning, or Poisoned from the target\./);
  });
  it('tell the forms of Wild Shape apart (3230 to 3233)', () => {
    const t = at(['A.'], { A: { hero: 'hero.basic.mossgrave' } }).start('A'), say = (k: string, most: number): string => plain(deed(t.s, t.u('A'), { id: `ability:tal.druid.wild-shape#act.${k}`, ent: 'tal.druid.wild-shape', label: `Wild Shape: ${k}` }, most)!);
    const l = ['wolf', 'boar', 'great-eagle', 'lynx'].map((k) => say(k, 200)); expect(new Set(l).size).toBe(4);
    expect(l[0]).toMatch(/^Speed 7"\. AV 1\. Bite 1d6( [+-] \d)? piercing\./); expect(l[2]).toMatch(/^Speed 5", Fly 10"\. AV 1\. Talons 1d4/);
    expect(say('boar', 330)).toMatch(/Speed 6", AV 2, and Tusks 1d6.* No Powers, scrolls, potions, Block, or Parry in this form\./); for (const x of l) expect(x).not.toMatch(/table/i);
  });
  it('say what an ability of a class or an ancestry does', () => {
    const t = at(['A.B'], { A: { hero: 'hero.basic.oathscale' }, B: { hero: 'hero.basic.ironscar', side: 1 } }).start('A'), u = t.u('A'), say = (r: string, label: string): string => plain(deed(t.s, u, { id: `ability:${r}`, ent: r.split('#')[0], label }, 200) ?? '');
    expect(say('anc.demonborn.fiendish-legacy.hellstep#act.hellstep', 'Hellstep')).toBe('Shift 3".');
    expect(say('tal.assassin.marked-for-death#act.mark', 'Marked for Death')).toMatch(/\+3/);
    expect(say('tal.ranger.hunters-mark#act.mark', "Hunter's Mark")).toMatch(/\d/);
    expect(say('anc.drakeblood.breath-weapon#act.cone', 'Breath Weapon: Cone 6"')).toMatch(/^\d+% to pass a SPI Check\. On a success, each enemy in it suffers 1d6( [a-z]+)? damage\. On a failure, nothing happens\. Once per round\.$/);
  });
  it('has the chance of a Breath Weapon once it is aimed', () => {
    const t = at(['A.B'], { A: { hero: 'hero.basic.oathscale' }, B: { hero: 'hero.basic.ironscar', side: 1 } }).start('A');
    const p = preview(t.s, t.id('A'), { k: 'ability', r: 'anc.drakeblood.breath-weapon#act.cone', sel: [{ dir: 2 }] } as unknown as ActionDecl); expect(p.check).toBeGreaterThan(0.1); expect(p.check).toBeLessThan(1);
  });
  it('say what the Chest of the first lesson holds (16247)', () => {
    expect(purpose({ map: { w: 10 }, units: [], objs: [] } as never, { name: 'Wren', carry: [] } as never, { id: 'interact:3:scn.learn-1.treasure-chest#act.open' })).toBe('Your party has 1c at once, and the Chest is gone. Nothing is rolled, and it holds no Trap.');
  });
  it('name the one Monster that is meant', () => {
    const t = at(['A..W'], { A: {}, W: { m: 'mon.basic.goblin', name: 'Bandit 2' } }); expect(plain(testsSay(t.s, [{ u: t.id('W'), ab: 'SPI', fail: 1 }], false)[0])).toBe('Bandit 2 fails the SPI Check without a roll, as every Monster does.');
  });
});
describe('what an attack counts in', () => {
  it('names a flat bonus by its rule, and no ability', () => {
    const t = at(['A.B'], { A: { hero: 'hero.basic.ironscar', rules: ['tal.barbarian.none'].slice(1) }, B: { hero: 'hero.basic.oathscale', side: 1 } }).start('A');
    expect(preview(t.s, t.id('A'), { k: 'attack', w: 0, how: 'melee', t: [t.id('B')] } as ActionDecl).adds).toBeUndefined();
    const g = at(['AB'], { A: { hero: 'hero.basic.ironscar', rules: ['anc.goblin.vicious-opportunist'] }, B: { hero: 'hero.basic.oathscale', side: 1, hp: 2 } }).start('A'), p = preview(g.s, g.id('A'), { k: 'attack', w: 0, how: 'melee', t: [g.id('B')] } as ActionDecl);
    expect(p.adds).toEqual([{ why: 'Vicious Opportunist', n: '+1' }]); expect(addsSay(p)).toBe('Counted in: Vicious Opportunist (+1).');
  });
});
describe('Determined Resolve (2226)', () => {
  it('says what the Luck Point buys, how likely it is, and what stays, and the log tells it', () => {
    const t = at(['AB'], { A: { hero: 'hero.basic.oathscale', side: 1 }, B: { hero: 'hero.basic.blackknife', side: 0, luck: 2, hp: 1, rules: ['anc.human.determined-resolve'] } });
    t.stop = true; t.run((g) => { g.push('lose', { u: t.id('B'), n: 5 }); });
    expect(t.ask?.title).toMatch(/Determined Resolve/);
    const x = plain(resolveSays(t.s, t.id('B'))!); expect(x).toMatch(/^It buys a SPI Check: \d+% to pass\. On a success, \S+ gains no Wound, and makes no Injuries Roll\. On a failure, both follow\. Either way they stay at 0 HP, Knocked Out, and Prone\. \d Luck would be left\.$/);
    const was = t.u('B').luck; t.dice([20, 19]); t.answer('yes'); expect(t.u('B').luck).toBe(was - 1); expect(t.u('B').wounds).toBeLessThan(2);
    if (t.ask?.point === 'luck') t.answer('no');
    expect(t.u('B').wounds).toBe(0); const log = new Log({ name: () => 'Determined Resolve' }); for (const e of [...t.evs('luck'), ...t.evs('note')]) log.add(e as unknown as Ev, t.s);
    const l = log.lines.map((y) => plain(y.text)).join(' '); expect(l).toContain('spends 1 Luck on Determined Resolve.'); expect(l).toContain('gains no Wound, and makes no Injuries Roll.'); expect(l).not.toContain('made again');
  });
});
describe('Reactions that are no answer to a threat', () => {
  it('a gift of an ally is not asked about, unless every Reaction is, and then the loss is named', () => {
    const t = at(['AB', 'C.'], { A: { hero: 'hero.basic.embervow', nrg: 9, rec: { powers: ['pow.divine.sign-of-warding'] } }, B: { hero: 'hero.basic.graveglass', side: 0 }, C: { hero: 'hero.basic.ironscar', side: 0, rules: ['gen.intercessor'] } }).start('A');
    t.stop = true; t.dice([20, 18]); t.run((g) => { g.push('cast', { u: t.id('A'), p: 'pow.divine.sign-of-warding', sel: [{ u: [t.id('B')] }] }); }); if (t.ask?.point === 'luck') t.answer('no');
    expect(t.ask?.point).toBe('react'); const o = advice.react(t.s, t.ask!)!; expect(o.options[0].gift).toBe(true); expect(o.options[0].note).toMatch(/^Sign of Warding is no attack\. \S+ would have its effect instead of \S+, who would have nothing\./); expect(o.options[0].note).not.toContain('Knocked Out');
    expect(gift(ORDERS.react, t.ask!, o)).toBe(true); expect(gift({ ...ORDERS.react, mode: 'ask' }, t.ask!, o)).toBe(false);
  });
});
describe('a Reflex Attack', () => {
  it('knows that Prone takes its Disadvantage away (553)', () => {
    const t = at(['AM..', '....', '....'], { A: { hero: 'hero.basic.ironscar' }, M: { hero: 'hero.basic.oathscale', side: 1 } }); t.stop = true; t.start('M').move(3, 2);
    const mode = (): unknown => advice.react(t.s, t.ask!)!.options.find((x) => x.id.includes('reflex'))!.mode; expect(t.ask?.point).toBe('react'); expect(mode()).toBe(-1);
    t.set((s) => { addCond(probe(s), s.units[t.id('M')], 'prone', {}); }); expect(mode()).toBe(0);
  });
});
describe('a step that a rule offers', () => {
  const ask = async (open: boolean): Promise<unknown[]> => {
    const s = fakeSession('act'), sent: unknown[] = [], a = { ...s.ask.peek()!, n: 77, u: 0, point: 'pick', domain: undefined, title: 'Elven Grace', options: [{ id: 'yes', label: 'Elven Grace: Shift 1"' }, { id: 'no', label: 'No' }], ctx: {} } as unknown as Ask;
    s.q.foresee = (x) => (x.n === 77 && !x.domain ? { ...x, domain: 'path', options: [{ id: 'no', label: 'Stay' }] } as never : null); s.q.askMoves = (x) => (x.domain === 'path' ? { mode: 'shift', max: 2, cost: [0, open ? 2 : -1, -1] } : null) as never; s.q.fallback = (x) => ({ n: x.n, pick: ['yes'] });
    const was = s.submit.bind(s); (s as { submit: unknown }).submit = (d: { n: number }, auto?: boolean) => { if (d.n !== 77) return was(d as never, auto); sent.push([d, auto]); return null; };
    const t = new Table(s); (s.ask as unknown as { value: Ask }).value = a; for (let i = 0; i < 40; i++) await new Promise((r) => setTimeout(r, 10)); void t; return sent;
  };
  it('is no question where no square is open to it, although it asks for a yes or a no first', async () => { expect(await ask(false)).toEqual([[{ n: 77, pick: ['no'] }, true]]); expect(await ask(true)).toEqual([]); });
});
describe('what stands on the map beside the names', () => {
  const name = (x: number, y: number, w = 0.9): Name => ({ x, y, w, h: 0.16 }), clear = (q: readonly [number, number], hw: number, hh: number, n: Name): boolean => Math.abs(q[0] - n.x) >= hw + n.w - 1e-6 || Math.abs(q[1] - n.y) >= hh + n.h - 1e-6;
  it('the length of a way keeps clear of pieces and names', () => {
    const at = (all: { x: number; y: number; r: number }[], names: Name[]): readonly [number, number] => costAt([5.5, 5.5], 0.5, 1, 0.35, 0.2, all, names, 24, 24);
    expect(at([], [])[0]).toBe(5.5); expect(at([], [])[1]).toBeGreaterThan(6);
    const below = name(5.5, 6), left = name(4.6, 6); expect(clear(at([{ x: 5.5, y: 6.5, r: 0.46 }], [below]), 0.35, 0.2, below)).toBe(true); expect(clear(at([{ x: 4.5, y: 6.5, r: 0.46 }], [left]), 0.35, 0.2, left)).toBe(true);
    expect(costAt([5.5, 23.5], 0.5, 1, 0.35, 0.2, [], [], 24, 24)[1]).toBeLessThan(23.5);
  });
  it('the name of a range goes elsewhere on its edge when a name would hide it', () => {
    const cells = [0, 1, 2].flatMap((y) => [0, 1, 2].map((x) => (y + 5) * 24 + x + 5)), tag = name(6.5, 5);
    expect(rangeAt([6.5, 5], cells, 0.5, 0.2, [], [], 24, 24)).toEqual([6.5, 5]); expect(clear(rangeAt([6.5, 5], cells, 0.5, 0.2, [], [tag], 24, 24), 0.5, 0.2, tag)).toBe(true);
  });
  it('a piece that is too small has no name', () => { const l = { form: 'yours', size: 1, name: 'Oathscale', label: 'O' } as never; expect(nameAt(l, 20, 1)).toBeNull(); expect(nameAt(l, 60, 1)!.w).toBeGreaterThan(20); });
});
