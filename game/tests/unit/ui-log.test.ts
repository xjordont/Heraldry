// The log speaks as the worked example does (A.11, lines 16403 to 16545), from the engine's real events.
import { beforeAll, describe, expect, it } from 'vitest';
import { nameOf, setDb } from '../../src/ui/book.ts';
import { heading, list, Log, outcome, plainLine, squareName, type Line } from '../../src/ui/log.ts';
import { backlash } from '../../src/ui/table.ts';
import type { Ev, State } from '../../src/engine/types.ts';
import { ready, table, type Table } from '../kit.ts';

beforeAll(async () => { setDb(await ready()); });
const told = (evs: Ev[], s: State): Log => { const l = new Log({ name: (e) => nameOf(e) }); for (const e of evs) l.add(e, s); return l; };
const says = (t: Table): string[] => told(t.ev, t.s).lines.filter((l) => l.k === 'say').map((l) => l.text);
/** Varek's Battleaxe is in one hand in the example, and Edric wears the Brigandine of 16182. */
const varek = { items: [{ e: 'wpn.battleaxe', q: 1, slot: 'main' as const }, { e: 'wpn.javelin', q: 1, slot: 'off' as const }] };
const edric = { items: [{ e: 'wpn.longsword', q: 1, slot: 'main' as const }, { e: 'arm.brigandine', q: 1, slot: 'chest' as const }, { e: 'shd.heater-shield', q: 1, slot: 'off' as const }] };
const scene = (x = {}): Table => table({ rows: ['........', '..EV....', '........', '........', '........', '......M.'], profile: 'learn', who: { E: { hero: 'hero.learn.edric', name: 'Edric', rec: edric, ap: 0, ...x }, V: { hero: 'hero.learn.varek', name: 'Varek', side: 1, rec: varek }, M: { hero: 'hero.learn.mara', name: 'Mara' } } });

describe('log', () => {
  it('tells an attack in one entry, with its arithmetic (16441, 16443)', () => {
    const t = scene();
    t.start('V'); t.dice([8, 6], [8, 4]).act('attack:0', 'E');
    expect(says(t)).toEqual(["Varek attacks Edric with the **Battleaxe**. 1d8 = 6, +3 STR, total 9. Edric's Brigandine rolls d8 = 4. Edric takes 5 slashing damage and falls from 16 HP to 11 HP."]);
    const l = told(t.ev, t.s).lines.at(-1)!;
    expect(l.sums.map((x) => [x.label, x.dice.map((d) => `d${d.d} ${d.r}`), x.parts.map((p) => p.text), x.total])).toEqual([['Battleaxe, damage', ['d8 6'], ['+3 STR'], '9'], ['Edric, AV', ['d8 4'], ['+4 Brigandine'], '4']]);
    expect(l.ents).toContain('wpn.battleaxe');
  });
  it('tells Advantage, and its cancelling (16485, 16487)', () => {
    const t = scene({ hp: 5, cond: { prone: true } });
    t.start('V'); t.dice([8, 4], [8, 5], [8, 6]).act('attack:0', 'E');
    t.dice([8, 4], [8, 3]).act('attack:0', 'E');
    const [a, b] = says(t);
    expect(a).toContain('With **Advantage**, 1d8 = 4 and 5, keep 5, +3 STR, total 8.');
    expect(a).toContain('falls from 5 HP to 3 HP.');
    expect(b).toContain('It is their second attack this activation. **Advantage** and **Disadvantage** cancel. 1d8 = 4, +3 STR, total 7.');
    expect(b).toContain('falls from 3 HP to 0 HP. Edric is **Knocked Out**.');
    expect(told(t.ev, t.s).lines.at(-1)!.strong).toBe(true);
  });
  it('tells moves, and starts an activation', () => {
    const t = scene();
    t.start('M').move(9, 5);
    const l = told(t.ev, t.s).lines;
    expect(l[0]).toMatchObject({ k: 'act', text: 'Activation 1: Mara' });
    expect(l[1].text).toBe('Mara moves 3" to J6.');
  });
  it('goes back to a mark', () => {
    const t = scene(), l = new Log({ name: (e) => nameOf(e) });
    t.start('M');
    for (const e of t.ev) l.add(e, t.s);
    const back = l.mark(), was = l.lines;
    t.move(9, 5);
    for (const e of t.last) l.add(e, t.s);
    expect(l.lines.length).toBe(was.length + 1);
    back();
    expect(l.lines).toBe(was);
  });
  it('asks about a Reaction by saying what happens', () => {
    const t = scene({ ap: 3 });
    t.stop = true;
    t.start('V').act('attack:0', 'E');
    expect(t.ask?.point).toBe('react');
    expect(heading(t.ask!, t.s)).toBe('Varek attacks Edric with the Battleaxe');
  });
  it('writes lists with the Oxford comma, and names squares', () => {
    expect([list([]), list(['A']), list(['A', 'B']), list(['A', 'B', 'C'])]).toEqual(['', 'A', 'A and B', 'A, B, and C']);
    expect([squareName(24, 0), squareName(24, 25), squareName(30, 27)]).toEqual(['A1', 'B2', 'AB1']);
  });
});

describe('the log in the words of a player', () => {
  const ev = (l: Record<string, unknown>[], s: State): Log => told(l as unknown as Ev[], s), text = (l: Record<string, unknown>[], s: State): string => ev(l, s).lines.filter((x) => x.k === 'say').map((x) => x.text).join(' ');
  it('says that Luck was spent, and which of the two rolls counts (981)', () => {
    const t = scene(), E = t.id('E'), roll = (r: number, again?: true) => ({ t: 'damage.roll', src: 9, u: E, name: 'Longsword', dice: [{ d: 8, r, type: 'slashing', k: 'base' }], flat: [], adv: [], dis: [], total: r, ...(again ? { again } : {}) });
    const l = ev([{ t: 'attack', src: 9, u: E, tg: [t.id('V')], name: 'Longsword', ent: 'wpn.longsword' }, roll(2), { t: 'luck', u: E, was: 1, now: 0 }, roll(7, true)], t.s).lines.at(-1)!;
    expect(l.text).toContain('Edric spends 1 **Luck**, so the roll is made again, and the new one counts.');
    expect(l.sums.map((x) => [x.label, x.total])).toEqual([['Longsword, damage, first roll', '2, does not count'], ['Longsword, damage, new roll', '7, counts']]);
  });
  it('tells a fall in one sentence, and a removal as Basic Mode has it (16570)', () => {
    const t = scene(), u = t.id('E'), l = [{ t: 'ko', src: 9, u, by: t.id('V') }, { t: 'cond', src: 9, u, c: 'knockedOut' }, { t: 'cond', src: 9, u, c: 'prone' }];
    expect(text(l, t.s)).toBe('Edric is **Knocked Out** and **Prone**.');
    expect(text([{ t: 'damage', src: 9, u, n: 7, parts: [{ type: 'blunt', n: 7 }] }, { t: 'hploss', src: 9, u, n: 0, was: 0, now: 0 }, { t: 'death', src: 9, u, why: 'x' }], t.s)).toBe('Edric takes 7 blunt damage while **Knocked Out**. Edric is removed from the game.');
  });
  it('gives reasons in sentences', () => {
    const t = scene(), s = t.s, u = t.id('M');
    for (const [why, says] of [['damaged', 'because one of them was hurt'], ['seen', 'because they see an enemy'], ['near', 'because an enemy comes near'], ['reinforced', 'because others have joined them']]) expect(text([{ t: 'wake', g: 1, why, units: [u] }], s)).toBe(`Mara wakes, ${says}.`);
    expect(text([{ t: 'note', k: 'fails', u, why: 'No legal target is left.' }], s)).toBe('Nothing happens: no legal target is left.');
    expect(text([{ t: 'av', u, rolls: [], parts: [], full: 2, n: 1, why: ['blunt Critical Hit'] }], s)).toContain('A blunt Critical Hit leaves AV 1.');
    expect(text([{ t: 'damage', u, n: 8, raw: 6, parts: [{ type: 'piercing', n: 8 }] }, { t: 'hploss', u, n: 8, was: 12, now: 4 }], s)).toBe('Another effect adds 2. Mara takes 8 piercing damage and falls from 12 HP to 4 HP.');
  });
  it('heads a question about Luck with who does what to whom', () => {
    const t = scene(), s = { ...t.s, srcs: [{ id: 9, k: 'attack', name: 'Battleaxe', ent: 'wpn.battleaxe', by: t.id('V'), tg: [t.id('E')], aff: [] }] } as unknown as State, ask = (title: string, ctx: object): never => ({ point: 'luck', title, side: 0, u: 0, options: [], ctx }) as never;
    expect(heading(ask('Battleaxe: 9', { k: 'damage', sid: 9, u: t.id('V') }), s)).toBe('Varek attacks Edric with the Battleaxe: 9');
    expect(heading(ask('Casting Check (Neural Jolt): 16 (total 19), passes', { k: 'check', u: t.id('V') }), s)).toBe('Varek passes the Casting Check for Neural Jolt, total 19');
    expect(heading(ask('Dodge: 4, fails', { k: 'check', u: t.id('E') }), s)).toBe('Edric fails the Dodge Check, total 4');
  });
  it('names the result of a natural 1, as printed (5402 to 5445)', () => {
    const t = scene(), l = new Log({ name: (e) => nameOf(e), backlash });
    l.add({ t: 'backlash', u: t.id('E'), trad: 'druidic', n: 3 } as unknown as Ev, t.s);
    expect(l.lines[0].text).toBe('The natural 1 brings a **Primal Backlash**, 1d6 = 3, **Nature Rejects the Plea:** The Ritual fails and its NRG is lost.');
    for (const trad of ['arcane', 'divine', 'druidic', 'psychic', 'sorcery']) for (let n = 1; n <= 6; n++) expect(backlash(trad, n)?.text, `${trad} ${n}`).toBeTruthy();
  });
});

/** Every printed Hero with a weapon, attacking a Monster until something falls. Nothing unprintable may come out. */
describe('log over many real fights', () => {
  it('is plain, whole, and free of gaps', async () => {
    const bad: string[] = [];
    const { all } = await import('../../src/ui/book.ts');
    for (const [i, h] of all('hero').entries()) {
      const t = table({ seed: 11 + i, rows: ['........', '..AW....', '...X....'], who: { A: { hero: h.id }, W: { m: 'mon.dire-wolf', name: 'Dire Wolf 1' }, X: { m: 'mon.goblin', name: 'Goblin 1' } } });
      for (let k = 0; k < 3; k++) {
        t.start('A');
        for (let j = 0; j < 3 && t.ask?.point === 'act'; j++) { try { t.act('attack:0', t.u('W').hp > 0 ? 'W' : 'X'); } catch { break; } }
        if (t.ask?.point === 'act') t.end();
        t.round();
      }
      const l = told(t.ev, t.s);
      for (const x of l.lines) for (const s of [plainLine(x), ...x.sums.flatMap((q) => [q.label, q.total ?? '', ...q.parts.map((p) => p.text), ...q.dice.map((d) => d.word ?? '')])]) if (/undefined|NaN|null|\[object|[—–…“”‘’]|\.\.|\s{2}|\b(wpn|mon|cond|rule|arm)\.[a-z]/.test(s)) bad.push(`${h.id}: ${s}`);
      expect(l.lines.length).toBeGreaterThan(3);
    }
    expect(bad).toEqual([]);
  });
  it('says when coins are banked at once', () => {
    const t = scene(), say = (banked?: true): string => { const l = told([{ t: 'coins', side: 0, n: 6, why: 'Hoard Chest', ...(banked ? { banked } : {}) } as unknown as Ev], t.s); return l.lines.filter((x) => x.k === 'say').map((x) => x.text).join(' '); };
    expect(say(true)).toMatch(/ banks .*6.* at once: Hoard Chest\.$/);
    expect(say()).toMatch(/ gains .*6.*: Hoard Chest\.$/);
  });
});

describe('Checks and Bosses in the log', () => {
  const check = (x: Record<string, unknown>) => { const t = scene(); return told([{ t: 'check', n: 0, u: t.id('E'), ab: 'STR', kind: 'trip', d: [13, 4], nat: 4, mod: 0, parts: [], adv: [], dis: [], total: 4, ok: false, ...x } as unknown as Ev], t.s).lines.find((l) => l.k === 'say')!; };
  it('names Disadvantage and Advantage by what the Check had (1217)', () => {
    expect(check({ dis: ['Trip'] }).text).toContain('With **Disadvantage**, 1d20 = 13 and 4, keep 4');
    expect(check({ adv: ['Help'], nat: 13, total: 13, ok: true }).text).toContain('With **Advantage**, 1d20 = 13 and 4, keep 13');
  });
  it('compares the total with the target number, and never with the number of a combatant', () => {
    expect(check({ vs: 5 }).sums[0].total).toBe('4 against 12');
    expect(check({ vs: 5, tn: 14 }).sums[0].total).toBe('4 against 14');
  });
  it('tells of Relentless Assault after the first Hero too, whose number is 0', () => {
    const t = table({ rows: ['A..WWW', '...WWW', '...WWW'], who: { A: { plain: [0, 0, 0, 0] }, W: { m: 'mon.the-ancient-void-dragon' } } }), boss = t.id('W'), ev = (assault?: number) => told([{ t: 'act.start', n: 0, u: boss, ...(assault === undefined ? {} : { assault }) } as unknown as Ev], t.s).lines.map((l) => l.text).join(' ');
    expect(ev(0)).toContain('**Relentless Assault:**');
    expect(ev(3)).toContain('**Relentless Assault:**');
    expect(ev()).not.toContain('Relentless');
  });
});

describe('the last line of the log on a phone', () => {
  const l = (text: string): Line => ({ id: 1, k: 'say', text, ents: [], sums: [] }) as unknown as Line;
  it('says whom it is about, when its end alone does not', () => {
    const far = 'Goblin 2 attacks Ironscar with the **Jagged Blade**. The attack is rolled with Disadvantage, because Ironscar stands in Cover. It is a Total Miss, and deals no damage to anybody at all.';
    expect(outcome(l(far), 'Goblin 2')).toMatch(/^Goblin 2: .*Total Miss/);
    expect(outcome(l('Edric moves 2" to C4.'), 'Edric')).toBe('Edric moves 2" to C4.');
  });
  it('begins with who won Initiative, not with the last roll', () => {
    expect(outcome(l('**Initiative** goes to the Tollgate Company. Tollgate Company: 1d20 = 17, +5, total 22. Cold Hearth Raiders: 1d20 = 12, +6, total 18.'))).toBe('Initiative goes to the Tollgate Company.');
  });
});
