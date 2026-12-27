// What a player reads before and after a choice: the price of a Sorcery, who fails a Check, why the dice are rolled twice, what a token may be, and what a line of the log is about.
import { beforeAll, describe, expect, it } from 'vitest';
import { heaps, shapeOf } from '../../src/board/objects.ts';
import { advice } from '../../src/engine/advice.ts';
import { preview } from '../../src/engine/preview.ts';
import { viewFor } from '../../src/engine/view.ts';
import type { ActionDecl, Ask, Ev, State, Uid } from '../../src/engine/types.ts';
import { bloodNote, bloodSays, purpose, testsSay } from '../../src/ui/acts.ts';
import { setDb } from '../../src/ui/book.ts';
import { fakeSession } from '../../src/ui/fake.ts';
import { company, Log } from '../../src/ui/log.ts';
import { Table } from '../../src/ui/table.ts';
import { legal, ready, table, type Table as Kit } from '../kit.ts';

beforeAll(async () => { setDb(await ready('monsters-basic')); });
const at = (rows: string[], who: Record<string, object>): Kit => table({ rows, who } as never);
const sorcerer = (power: string, x: object = {}): object => ({ hero: 'hero.basic.ashborn', nrg: 9, rec: { powers: [power] }, ...x });
const cast = (p: string, u: Uid): ActionDecl => ({ k: 'power', p, sel: [{ u: [u] }] }) as ActionDecl;
const plain = (x: string): string => x.replace(/\*\*/g, '');

describe('a Sorcery before it is cast (5241, 5300)', () => {
  it('always takes effect, and its Check decides only the Blood Price, the backlash, and the Critical Cast (D-1133, owner)', () => {
    const t = at(['A..B'], { A: sorcerer('pow.sorcery.ember-pulse'), B: { hero: 'hero.basic.ironscar', side: 1 } }).start('A'), p = preview(t.s, t.id('A'), cast('pow.sorcery.ember-pulse', t.id('B')));
    expect(p.blood!.n).toBe(1); expect(p.blood!.p).toBeCloseTo(1 - p.check!); expect(p.blood!.back).toBeCloseTo(0.05);
    expect(plain(bloodSays(t.u('A'), { n: 1, p: 0.35, back: 0.05, crit: 0.05 }))).toBe('35% that Ashborn pays the Blood Price, and loses 1 HP. 5% that a natural 1 brings Sorcerous Backlash too, and 5% for a Critical Cast.'.replace('Ashborn', t.u('A').name));
    expect(bloodSays({ ...t.u('A'), hp: 1 }, { n: 1, p: 0.35, back: 0.05, crit: 0.05 })).toContain('which would Knock them Out');
    expect(bloodNote(t.s, t.u('A'), 'pow.sorcery.ember-pulse')).toBe('Always takes effect. A failed Casting Check costs 1 HP.');
  });
  it('counts what a Sorcery adds to its own Blood Price (Bloodspark)', () => {
    const t = at(['A..B'], { A: sorcerer('pow.sorcery.bloodspark'), B: { hero: 'hero.basic.ironscar', side: 1 } }).start('A'), one = preview(t.s, t.id('A'), cast('pow.sorcery.bloodspark', t.id('B')));
    t.dice([20, 2], [10, 1]); const was = t.u('A').hp; t.run((g) => { g.push('cast', { u: t.id('A'), p: 'pow.sorcery.bloodspark', sel: [{ u: [t.id('B')] }] }); });
    for (let i = 0; i < 6 && t.ask && t.ask.point !== 'act'; i++) t.answer('no');
    expect(was - t.u('A').hp).toBe(one.blood!.n);
  });
  it('has no such price in another tradition', () => {
    const t = at(['A..B'], { A: { hero: 'hero.basic.graveglass', nrg: 9, rec: { powers: ['pow.arcane.arcane-bolt'] } }, B: { hero: 'hero.basic.ironscar', side: 1 } }).start('A');
    expect(preview(t.s, t.id('A'), cast('pow.arcane.arcane-bolt', t.id('B'))).blood).toBeUndefined(); expect(bloodNote(t.s, t.u('A'), 'pow.arcane.arcane-bolt')).toBeNull();
  });
});
describe('a Power that its target may resist', () => {
  it('says how likely a Hero is to fail, and that a Monster fails without a roll (5277)', () => {
    const t = at(['A..B', '...W'], { A: sorcerer('pow.sorcery.hex-glare'), B: { hero: 'hero.basic.ironscar', side: 1 }, W: { m: 'mon.basic.goblin' } }).start('A');
    const hero = preview(t.s, t.id('A'), cast('pow.sorcery.hex-glare', t.id('B'))).tests!, mon = preview(t.s, t.id('A'), cast('pow.sorcery.hex-glare', t.id('W'))).tests!;
    expect(hero).toHaveLength(1); expect(hero[0]).toMatchObject({ u: t.id('B'), ab: 'SPI' }); expect(hero[0].fail).toBeGreaterThan(0.04); expect(hero[0].fail).toBeLessThan(0.96);
    expect(mon).toEqual([{ u: t.id('W'), ab: 'SPI', fail: 1 }]);
    expect(plain(testsSay(t.s, mon, false)[0])).toBe(`${t.u('W').name.replace(/ \d+$/, '')} fails the SPI Check without a roll, as every Monster does.`);
    expect(plain(testsSay(t.s, [{ u: t.id('B'), ab: 'STR', fail: 0.45 }], true)[0])).toBe(`Once it is cast: 45% that ${t.u('B').name} fails the STR Check.`);
  });
});
describe('an attack before it is made', () => {
  it('names a Prone target as the reason for Disadvantage (560)', () => {
    const t = at(['A.....B'], { A: { hero: 'hero.basic.thornmere' }, B: { hero: 'hero.basic.ironscar', side: 1, cond: { prone: true } } }).start('A'), w = legal.actions(t.s, t.id('A')).find((b) => b.group === 'fight' && !b.no && legal.targets(t.s, t.id('A'), b.id, [], []).units.some((x) => x.u === t.id('B') && !x.no))!;
    expect(preview(t.s, t.id('A'), legal.declare(t.s, t.id('A'), w.id, [{ u: [t.id('B')] }], [])).notes).toContain('Prone target: Disadvantage.');
  });
});
describe('Arcane Salvo', () => {
  const go = (who: string): { t: Kit; v: State } => { const t = at(['A....B'], { A: { hero: 'hero.basic.graveglass', nrg: 9 }, B: { hero: who, side: 1 } }); t.stop = true; t.run((g) => { g.push('cast', { u: t.id('A'), p: 'pow.arcane.arcane-salvo', sel: [0, 1, 2].map(() => ({ u: [t.id('B')] })) }); }); for (let i = 0; i < 6 && t.ask && t.ask.point !== 'react'; i++) t.answer(String(t.ask.options[0].id)); return { t, v: viewFor(t.s, 1) }; };
  it('says how often it strikes, and that the shield counts against each', () => {
    const { t, v } = go('hero.basic.thoughtwake'); expect(t.ask?.point).toBe('react');
    const o = advice.react(v, t.ask!)!; expect(o.parts).toBe(3); expect(o.options.map((x) => x.note).join(' ')).toContain('from each of the damage rolls.');
  });
});
describe('handing something over', () => {
  it('says that somebody is Knocked Out, and not only that they do not qualify', async () => {
    const { unitNo } = await import('../../src/engine/target.ts'), t = at(['AB'], { A: {}, B: { side: 0, cond: { knockedOut: true, prone: true }, hp: 0 } }), id = t.id('A');
    expect(unitNo(t.s, t.u('A'), { t: 'unit', who: 'ally', range: 'melee', if: 'tgt.mayCarry && !tgt.knockedOut' } as never, { self: id, own: id, by: id, tgt: id, it: -1, src: -1 } as never, t.u('B'))).toBe(`${t.u('B').name} is Knocked Out.`);
  });
});
describe('treasure that may be trapped (17667 to 17671)', () => {
  const s = (secret: unknown): State => ({ map: { w: 10 }, units: [], objs: [{ id: 0, name: 'Satchel', cv: 4, x: { token: 1 }, secret }] }) as never, u = { name: 'Wren', carry: [] } as never, say = (id: string, secret: unknown = null): string => plain(purpose(s(secret), u, { id }) ?? '');
  it('says so before it is picked up', () => { expect(say('interact:0:scn.basic-1.interact#act.take')).toMatch(/^A face-down token lies under it\. If that is a Trap, Wren becomes Prone and Poisoned \(d8\), and does not get the Satchel\./); });
  it('knows what the party has seen', () => { expect(say('interact:0:scn.basic-1.interact#act.take', { trap: 0 })).toMatch(/^Your party knows that the token under it is blank\./); expect(say('interact:0:scn.basic-1.interact#act.take', { trap: 1 })).toMatch(/^Your party knows that the token under it is a Trap/); });
  it('says what a failure brings', () => { expect(say('interact:0:variant.traps#act.remove')).toContain('On a failure, it is turned over. If that is a Trap, Wren becomes Prone and Poisoned (d8).'); expect(say('interact:0:variant.traps#act.look')).toContain('On a failure, nothing is revealed'); });
});
describe('the map and the log', () => {
  it('draws the way in of Monsters as something else than an objective', () => { expect(shapeOf({ kind: 'entry', key: 'e1', name: 'Monster Entry' })).toBe('entry'); expect(heaps([{ kind: 'entry', key: 'e1', name: 'Monster Entry', sq: 3, held: -1 } as never], 10)[0].shape).toBe('entry'); });
  it('marks a treasure with a face-down token, and only that one', () => { const o = (sq: number, x: object): object => ({ kind: 'loot', key: 'satchel', name: 'Satchel', sq, held: -1, x }), l = heaps([o(3, { token: 1 }), o(4, {})] as never, 10); expect(l.map((x) => x.token)).toEqual([true, undefined]); });
  it('tells what a Critical Hit brings in the line of the attack, although the attacker has gone on', () => {
    const t = at(['A..B'], { A: { name: 'Goblin' }, B: { side: 1, name: 'Ironscar' } }), log = new Log({ name: (e) => (e.startsWith('rule') ? 'Critical Hits' : '') }), add = (e: object): void => { log.add(e as Ev, t.s); }, A = t.id('A'), B = t.id('B');
    add({ t: 'attack', u: A, tg: [B], name: 'Club', src: 1, nth: 1 }); add({ t: 'damage.roll', u: A, src: 1, name: 'Club', dice: [{ d: 6, r: 6, k: 'base', type: 'blunt' }], total: 6, crit: true }); add({ t: 'hploss', u: B, src: 1, n: 6, was: 16, now: 10 });
    add({ t: 'move.start', u: A, mode: 'shift' }); add({ t: 'step', u: A, cost: 2, sq: 1 }); add({ t: 'move.end', u: A, sq: 1, from: 0, why: 'done' }); add({ t: 'cond', u: B, c: 'prone', ent: 'rule.5-3', src: 1 });
    const l = log.lines.filter((x) => x.k === 'say').map((x) => plain(x.text)); expect(l).toHaveLength(2); expect(l[0]).toMatch(/The blunt Critical Hit knocks Ironscar Prone\.$/); expect(l[1]).toMatch(/Shifts 1" to B1\.$/);
  });
  it('names a party as English does', () => { expect(["Saint Orrin's Few", 'Bramble Knives', 'Quiet Bell'].map(company)).toEqual(["Saint Orrin's Few", 'the Bramble Knives', 'Quiet Bell']); });
});
describe('movement that a rule offers', () => {
  const path = async (open: boolean): Promise<unknown[]> => {
    const s = fakeSession('act'), sent: unknown[] = [], ask = { ...s.ask.peek()!, n: 77, u: 0, point: 'pick', domain: 'path', title: 'Elven Grace: Shift up to 1"', options: [{ id: 'no', label: 'Stay' }], ctx: { mode: 'shift', max: 2 } } as Ask;
    s.q.askMoves = () => ({ mode: 'shift', max: 2, cost: [0, open ? 2 : -1, -1] }) as never; s.q.fallback = (a) => ({ n: a.n, pick: ['no'] });
    const was = s.submit.bind(s); (s as { submit: unknown }).submit = (d: { n: number }, auto?: boolean) => { if (d.n !== 77) return was(d as never, auto); sent.push([d, auto]); return null; };
    const t = new Table(s); (s.ask as unknown as { value: Ask }).value = ask;
    for (let i = 0; i < 40; i++) await new Promise((r) => setTimeout(r, 10));
    void t; return sent;
  };
  it('asks nothing where no square is open to it, and asks where one is', async () => {
    expect(await path(false)).toEqual([[{ n: 77, pick: ['no'] }, true]]); expect(await path(true)).toEqual([]);
  });
});
describe('what the log is told', () => {
  it('names the INT that Arcane Salvo shares out apart from the 2 that is printed (5513)', () => {
    const t = at(['A..B'], { A: { hero: 'hero.basic.graveglass', nrg: 9, rec: { powers: ['pow.arcane.arcane-salvo'] } }, B: { hero: 'hero.basic.ironscar', side: 1, hp: 60, mhp: 60 } }).start('A');
    t.dice([20, 15], [4, 1], [4, 2], [4, 3]); t.run((g) => { g.push('cast', { u: t.id('A'), p: 'pow.arcane.arcane-salvo', sel: [0, 1, 2].map(() => ({ u: [t.id('B')] })) }); });
    for (let i = 0; i < 12 && t.ask && t.ask.point !== 'act'; i++) t.answer(t.ask.options.some((o) => o.id === 'no') ? 'no' : String(t.ask.options[0].id));
    const why = (t.evs('damage.roll') as unknown as { flat?: { n: number; why?: string }[] }[]).flatMap((e) => (e.flat ?? []).map((f) => f.why ?? ''));
    expect(why).toContain('share of INT'); expect(why).toContain('');
  });
});
