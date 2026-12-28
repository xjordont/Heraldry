// The log speaks as the worked example does (A.11, lines 16403 to 16545), from the engine's real events.
import { beforeAll, describe, expect, it } from 'vitest';
import { nameOf, setDb } from '../../src/ui/book.ts';
import { agree, crowd, heading, list, Log, outcome, plainLine, plenty, plural, squareName, type Line } from '../../src/ui/log.ts';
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
  it('leads from every line to a rule or an entry (brief, section 4)', () => {
    const t = scene(), s = { ...t.s, opts: { ...t.s.opts, scenario: 'scn.mire-3' } } as State, ents = (...e: object[]): string[] => told(e as Ev[], s).lines.at(-1)!.ents;
    t.start('M').move(9, 5);
    for (const l of told(t.ev, t.s).lines.filter((x) => x.k === 'say')) expect(l.ents.some((e) => nameOf(e)), l.text).toBe(true);
    expect(told(t.ev, t.s).lines.at(-1)!.ents).toEqual(['act.move']);
    expect(ents({ t: 'weather', id: 'wea.mire.still-fen-air' })).toEqual(['wea.mire.still-fen-air']);
    expect(ents({ t: 'wake', units: [2], why: 'near' })).toEqual(['rule.9-4']);
    expect(ents({ t: 'scenario', k: 'roles', roles: ['The Heist', 'The Hunt'] })).toEqual(['scn.mire-3', 'rule.10-1.asymmetric-role-assignment']);
    expect(ents({ t: 'reinforce', name: 'Hydra, 4 Zombie', sq: 3 })).toEqual(['rule.10.monsters-placed-after-setup']);
    // The end of a hazard says no more than its number: the way to its entry is that of its beginning.
    expect(ents({ t: 'zone', id: 7, name: 'Caltrops', ent: 'gear.caltrops', cells: [3] }, { t: 'act.end', u: 0, ap: 0 }, { t: 'zone.end', id: 7, name: 'Caltrops' })).toContain('gear.caltrops');
    for (const id of ['rule.9-4', 'act.move', 'rule.10-1.asymmetric-role-assignment', 'rule.10.monsters-placed-after-setup']) expect(nameOf(id), id).not.toBe('');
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

describe('what the log left unsaid', () => {
  const text = (l: Record<string, unknown>[], s: State): string => told(l as unknown as Ev[], s).lines.filter((x) => x.k === 'say').map((x) => x.text).join(' ');
  const roll = (u: number, name: string, r: number, n: number, why: string): Record<string, unknown> => ({ t: 'damage.roll', src: 9, u, name, dice: [{ d: 4, r, type: 'piercing', k: 'base' }], flat: [{ n, type: 'piercing', why }], adv: [], dis: [], total: r + n });
  it('says which of two Light weapons rolled what, and which one counts (3594)', () => {
    const t = scene(), u = t.id('E'), v = t.id('V'), two = [{ t: 'attack', src: 9, u, tg: [v], name: 'Dagger and Club', ent: 'wpn.dagger' }, roll(u, 'Dagger', 2, 3, 'DEX'), roll(u, 'Club', 3, 1, 'STR')];
    expect(text(two, t.s)).toContain('Dagger: 1d4 = 2, +3 DEX, total 5. Club: 1d4 = 3, +1 STR, total 4.');
    expect(text([...two, { t: 'damage', src: 9, u: v, n: 5, raw: 5, parts: [{ type: 'piercing', n: 5 }] }], t.s)).toContain('Of the two rolls, that of the Dagger counts.');
    const l = told([...two, { t: 'luck', u, was: 1, now: 0 }, roll(u, 'Dagger', 1, 3, 'DEX'), roll(u, 'Club', 2, 1, 'STR')] as unknown as Ev[], t.s).lines.at(-1)!;
    expect(l.sums.map((x) => [x.label, x.total])).toEqual([['Dagger, damage, first roll', '5, does not count'], ['Club, damage, first roll', '4, does not count'], ['Dagger, damage, new roll', '4, counts'], ['Club, damage, new roll', '3, counts']]);
  });
  it('says why the sum of a Total Miss is 0, and names an armour once', () => {
    const t = scene(), l = told([{ ...roll(t.id('E'), 'Dagger', 1, 3, 'DEX'), tm: true, total: 0 }, { t: 'av', src: 9, u: t.id('V'), rolls: [{ d: 8, r: 5, why: 'Breastplate' }], parts: [{ n: 5, why: 'Breastplate', ent: 'arm.breastplate' }], full: 5, n: 5, why: [] }] as unknown as Ev[], t.s).lines.at(-1)!;
    expect(l.sums[0].parts.map((p) => p.text)).toEqual(['Total Miss: no damage']);
    expect([l.sums[1].dice[0].word, l.sums[1].parts[0].shown]).toEqual([undefined, 'Breastplate']);
  });
  it('says why a tie in Initiative goes one way, and who the winner sends first', () => {
    const t = scene(), s = { ...t.s, parties: [{ name: 'Road Wardens' }, { name: 'The Black Briar Raiders' }] } as unknown as State, rolls = [{ u: t.id('E'), r: 15, n: 2, total: 17 }, { u: t.id('V'), r: 16, n: 1, total: 17 }];
    const x = text([{ t: 'initiative', mode: 'pvpve', rolls, winner: 1, why: 'higher DEX' }, { t: 'note', k: 'first', side: 0 }], s);
    expect(x).toMatch(/^\*\*Initiative\*\* goes to the Black Briar Raiders: the totals are equal, and they have the higher DEX\. /);
    expect(x).toMatch(/They choose to act second\.$/);
  });
  it('says what a piercing and a blunt Critical Hit do to the one who is hit (1558, 1559)', () => {
    const t = scene(), u = t.id('E'), v = t.id('V');
    expect(text([{ t: 'av', src: 9, u, rolls: [], parts: [], full: 0, n: 0, why: ['piercing Critical Hit'] }], t.s)).toBe("A piercing **Critical Hit** ignores Edric's **AV**.");
    expect(text([{ t: 'cond', u, c: 'prone', ent: 'rule.5-3' }], t.s)).toBe('The blunt **Critical Hit** knocks Edric **Prone**.');
    expect(text([{ t: 'ap', u: v, was: 2, now: 1, why: 'blunt Critical Hit', lost: true }], t.s)).toBe('The blunt **Critical Hit** costs Varek 1 AP.');
  });
  it('says what somebody does with a thing, when it is more than touching it', () => {
    const t = scene(), s = { ...t.s, objs: [{ id: 0, name: 'Lantern' }] } as unknown as State, u = t.id('E'), act = (name: string): string => text([{ t: 'interact', u, obj: 0, how: 'x', name }], s);
    expect([act('Hood the Lantern'), act('Open'), act('Pick up')]).toEqual(['Edric uses **Interact** to hood the Lantern.', 'Edric uses **Interact** to open the Lantern.', 'Edric uses **Interact** on the Lantern.']);
  });
  it('gives the last line on a phone a subject, and room for its end', () => {
    const l = (x: string): Line => ({ id: 1, k: 'say', text: x, ents: [], sums: [] }) as unknown as Line, check = 'Mara casts **Sleep** at Goblin 2 from the far side of the wall, over the heads of everybody else who stands there. Goblin 2 makes a **SPI Check**: 1d20 = 4, +1 SPI, total 5. They fail.';
    expect(outcome(l(check), 'Mara')).toBe('Goblin 2 makes a SPI Check: 1d20 = 4, +1 SPI, total 5. They fail.');
    expect(outcome(l(check.replace('Goblin 2 makes', 'The Advanced Goblin Shaman of the Broken Tooth makes')), 'Mara')).toBe('The Advanced Goblin Shaman of the Broken Tooth fails.');
    expect(outcome(l(`${check.replace('Goblin 2 makes', 'The Advanced Goblin Shaman of the Broken Tooth makes')} **Sleep** fails.`), 'Mara')).toBe('Sleep fails.');
    expect(outcome(l('Goblin, Goblin 2, Goblin 3, and Goblin 4 wake, because an enemy comes near and they have heard the noise of it.'), 'Goblin')).toBe('Goblin, Goblin 2, Goblin 3, and Goblin 4 wake.');
  });
  it('puts what a blow took before the condition that came with it', () => {
    const l = (x: string): Line => ({ id: 1, k: 'say', text: x, ents: [], sums: [] }) as unknown as Line, blow = 'Edric attacks Dire Wolf 3 with the **Longsword**. 1d8 = 8, +3 STR, explodes for 2, total 13. It is a **Critical Hit**. Dire Wolf 3 has **AV** 1. Dire Wolf 3 takes 12 slashing damage and falls from 20 HP to 8 HP. Dire Wolf 3 becomes **Bleeding**.';
    expect(outcome(l(blow), 'Edric')).toBe('Critical Hit: Dire Wolf 3 takes 12 slashing damage and falls from 20 HP to 8 HP.');
    expect(outcome(l(blow.replace('It is a **Critical Hit**. ', '').replaceAll('Dire Wolf 3', 'Orc')), 'Edric')).toBe('Orc takes 12 slashing damage from Edric and falls from 20 HP to 8 HP. Orc becomes Bleeding.');
  });
  it('names the attack on the last line, and not only which one of the activation it is', () => {
    expect(outcome({ id: 1, k: 'say', text: 'Mara attacks Goblin 2 with the **Dagger**. It is their second attack this activation.', ents: [], sums: [] } as unknown as Line, 'Mara')).toBe('Mara attacks Goblin 2 with the Dagger.');
  });
  // The book says "Allied Vrymk and Vaultfang" of more than one (RC529, line 8923).
  it('counts a crowd, and gives a party the verb of its name', () => {
    expect(['Goblin', 'Dire Wolf', 'Harpy', 'Strongbox', 'Undead Crossbowman', 'Frozen Skeleton', 'Imp', 'Banshee', 'Vrymk'].map(plural)).toEqual(['Goblins', 'Dire Wolves', 'Harpies', 'Strongboxes', 'Undead Crossbowmen', 'Frozen Skeletons', 'Imps', 'Banshees', 'Vrymk']);
    expect(crowd(['Lizardfolk Warrior', 'Bogling', 'Bogling 2'])).toBe('Lizardfolk Warrior and 2 Boglings');
    expect(['Black Briar Raiders', 'Black Pike Company', "Widow's Tithe", "Saint Orrin's Few", 'Broken Tabards'].map(plenty)).toEqual([true, false, false, true, true]);
    expect([agree('Road Wardens has given up.'), agree('Tollgate Company has given up.')]).toEqual(['Road Wardens have given up.', 'Tollgate Company has given up.']);
  });
  it('gives each thing that rolls for AV its own die, and says when something covers the whole map', () => {
    const t = scene(), u = t.id('E'), n = t.s.map.w * t.s.map.h;
    expect(text([{ t: 'av', src: 9, u, rolls: [{ d: 6, r: 1, why: 'Breastplate' }, { d: 8, r: 6, why: 'Kite Shield' }], parts: [{ n: 1, why: 'Breastplate' }, { n: 6, why: 'Kite Shield' }], full: 7, n: 7 }], t.s)).toBe("Edric's Breastplate rolls d6 = 1 and the Kite Shield rolls d8 = 6.");
    expect(text([{ t: 'zone', id: 4, name: 'Fog', cells: Array.from({ length: n }, (_, i) => i) }], t.s)).toBe('**Fog** covers the whole map.');
  });
  it('tells friend from foe among those who are hit together', () => {
    const t = scene(), E = t.id('E'), V = t.id('V'), M = t.id('M'), s = { ...t.s, srcs: [{ id: 9, k: 'ability', name: 'Thorn Burst', ent: '', by: M, tg: [V, E], aff: [] }] } as unknown as State;
    expect(heading({ point: 'react', title: 'Thorn Burst', side: 0, u: E, options: [], ctx: { sid: 9 } } as never, s)).toBe('Mara uses Thorn Burst on Edric and the enemy Varek');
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

describe('what the log leaves no doubt about', () => {
  const t = (): Table => scene(), ev = (l: object[], x: Partial<State> = {}): Line[] => { const y = t(); return told(l as Ev[], { ...y.s, ...x } as State).lines.filter((q) => q.k === 'say'); };
  it('names both parties of an Initiative roll, even when nobody of one is left to roll for it (3.2)', () => {
    const rolls = [{ side: 0, u: -1, r: 4, n: 0, parts: [], total: 4 }, { side: 1, u: 1, r: 12, n: 3, parts: [{ n: 3, why: 'INT' }], total: 15 }], y = t(), [l] = ev([{ t: 'initiative', winner: 1, rolls }], { parties: [{ name: 'Grey Pennon' }, { name: 'Sable Hounds' }] as never });
    expect(l.text).toContain('Grey Pennon: 1d20 = 4, +0, total 4. Sable Hounds: 1d20 = 12, +3, total 15.');
    expect(l.sums.map((x) => [x.label, x.parts.map((p) => p.text), x.total])).toEqual([['Grey Pennon, Initiative', ['+0'], '4'], ['Sable Hounds, Initiative', ['+3 INT'], '15']]); void y;
  });
  it('tells a die that keeps a Hero up, and what it comes to (Pauper, 16800)', () => {
    const [l] = ev([{ t: 'attack', src: 9, u: 1, tg: [0], name: 'Battleaxe', ent: 'wpn.battleaxe' }, { t: 'roll', why: 'Pauper', dice: [{ d: 6, r: 5 }], mod: 0, total: 5, expr: '1d6', u: 0, ent: 'bg.pauper' }, { t: 'damage', u: 0, by: 1, src: 9, n: 12, raw: 12, parts: [{ type: 'slashing', n: 12 }] }, { t: 'hploss', u: 0, src: 9, n: 7, was: 8, now: 1, held: true }]);
    expect(l.text).toContain('**Pauper** of Edric: 1d6 = 5.'); expect(l.text).toContain('but stays up, and falls only from 8 HP to 1 HP.');
  });
  it('tells a Blood Price once, with what it leaves, and says when none is paid', () => {
    const cast = [{ t: 'cast', u: 0, src: 9, ent: 'pow.sorcery.ember-pulse', name: 'Ember Pulse', tg: [1] }, { t: 'cast.result', u: 0, src: 9, ent: 'pow.sorcery.ember-pulse', ok: true, checked: false }];
    const [a] = ev([...cast, { t: 'blood', u: 0, n: 1, src: 9 }, { t: 'hploss', u: 0, by: -1, src: -1, n: 1, was: 8, now: 7, kind: 'loss' }]), [b] = ev([...cast, { t: 'damage.roll', u: 0, src: 9, name: 'Ember Pulse', dice: [{ d: 4, r: 2, type: 'fire', k: 'base', kept: true }], flat: [], total: 2 }]);
    expect(a.text.match(/Blood Price/g)).toHaveLength(1); expect(a.text).toContain('**Blood Price:** Edric loses 1 HP and falls from 8 HP to 7 HP.');
    expect(b.text).toContain('Edric pays no **Blood Price** for it.');
  });
  it('shows the die as it fell, and names what raised it (Keen Shot, 2634)', () => {
    const y = t(), roll = (id: string): Line => { y.s.units[0].rules = [{ r: id, own: -1 }] as never; return told([{ t: 'damage.roll', u: 0, src: 9, name: 'Longbow', dice: [{ d: 8, r: 4, k: 'base', type: 'piercing', kept: false }, { d: 8, r: 5, was: 4, why: '+1', k: 'base', type: 'piercing', kept: true }], flat: [{ n: 2, type: 'piercing', why: 'DEX' }], adv: ['Hidden'], total: 7 }] as unknown as Ev[], y.s).lines[0]; };
    const l = roll('gen.keen-shot'); expect(l.text).toBe('With **Advantage**, 1d8 = 4 and 4, keep 4, **Keen Shot** raises it to 5, +2 DEX, total 7.'); expect(l.sums[0].dice.map((d) => d.word)).toEqual([undefined, 'Keen Shot +1']);
    expect(roll('gen.finesse-strike').text).toContain('**Finesse Strike** raises it to 5');
  });
  it('names what goes off beside nobody, before its dice (Thorn Burst, 7928)', () => {
    const l = ev([{ t: 'src.start', src: 8, by: 1, k: 'ability', ent: 'mon.briarling.thorn-burst', name: 'Thorn Burst', tg: [1] }, { t: 'damage.roll', u: 1, src: 8, name: 'Thorn Burst', dice: [{ d: 4, r: 3, k: 'base', type: 'piercing', kept: true }], flat: [], total: 3 }]);
    expect(l.map((x) => x.text).join(' ')).toContain("Varek's **Thorn Burst** strikes nobody else.");
  });
  it('writes a roll without dice as a sum, and gives what goes off by itself its cause', () => {
    const [l] = ev([{ t: 'damage.roll', u: 0, src: 9, name: 'Unarmed Combat', dice: [], flat: [{ n: 1, type: 'blunt' }, { n: 2, type: 'blunt', why: 'STR' }], total: 3 }]), [b] = ev([{ t: 'src.start', src: 8, by: 1, k: 'ability', ent: 'mon.briarling.thorn-burst', name: 'Thorn Burst', tg: [0, 1] }, { t: 'react.window', src: 8 }]);
    expect(l.text).toBe('+1, +2 STR, total 3.'); expect(b.text).toBe("Varek's **Thorn Burst** strikes Edric.");
  });
  it('joins what is placed before the battle, and keeps no AP for whoever is down', () => {
    const l = ev([{ t: 'place', obj: 90, name: 'Satchel', sq: 0, kind: 'objective' }, { t: 'place', obj: 91, name: 'Satchel', sq: 9, kind: 'objective' }, { t: 'place', obj: 92, name: 'Strongbox', sq: 3, kind: 'objective' }, { t: 'place', u: 0, how: 'deploy', sq: 10 }]);
    const y = t(), at = (q: number): string => squareName(y.s.map.w, q);
    expect(l.map((x) => x.text)).toEqual([`On the battlefield: 2 Satchels at ${at(0)} and ${at(9)}, the Strongbox at ${at(3)}. Deployed: Edric at ${at(10)}.`]);
    y.s.units[0].hp = 0; expect(told([{ t: 'act.end', u: 0, ap: 2 }] as unknown as Ev[], y.s).lines).toEqual([]);
  });
  it('puts one name in a short line, and no more', () => {
    const l = (text: string): Line => ({ id: 1, k: 'say', text, sums: [], ents: [] });
    expect(outcome(l('Goblin 3 attacks Furrowroot, who stands on the far side of the ruin, with the Jagged Blade that it carries. With **Advantage**, 1d4 = 2 and 2, keep 2, total 2.'), 'Goblin 3')).toBe('Goblin 3 rolls with Advantage, 1d4 = 2 and 2, keep 2, total 2.');
    expect(outcome(l('Ironscar attacks the Bandit who stands on the far side of the ruin beside the road with the Mace. Bandit 2 has **AV** 1.'), 'Ironscar')).toBe('Bandit 2 has AV 1.');
  });
  it('puts no name before what a party gains, and says whose the Critical Hit is', () => {
    const l = (text: string): Line => ({ id: 1, k: 'say', text, sums: [], ents: [] }), long = 'Thornmere leaves the battlefield with the Strongbox, over the deployment edge of the party at the far side of the old road. ';
    expect(outcome(l(`${long}Bramble Knives gain 12c: Strongbox.`), 'Thornmere')).not.toMatch(/^Thornmere: /);
    expect(outcome(l(`${long}The Black Pike Company gains 12c: Strongbox.`), 'Thornmere')).not.toMatch(/^Thornmere: /);
    expect(outcome(l('Goblin 4 attacks Furrowroot, who stands on the far side of the ruin beside the road, with the Jagged Blade that it carries. It is a **Critical Hit**.'), 'Goblin 4')).toBe('Goblin 4 rolls a Critical Hit.');
  });
  it('puts no name before a sentence that has its own subject, and says who dealt a blow in the sentence', () => {
    const l = (text: string): Line => ({ id: 1, k: 'say', text, sums: [], ents: [] }), long = 'Ironscar attacks Oathscale with the **Mace**, from the far side of the ruin beside the old road, over the low wall. ';
    expect(outcome(l(`${long}Oathscale's Breastplate rolls d6 = 6.`), 'Ironscar')).toBe("Oathscale's Breastplate rolls d6 = 6.");
    expect(outcome(l(`${long}Bandit is defeated, worth 3c.`), 'Oathbell')).toBe('Bandit is defeated by Oathbell, worth 3c.');
  });
  it('tells the real Strongbox once, however many fakes go with it (17676)', () => {
    const y = t(), s = { ...y.s, objs: [{ id: 0, key: 'sb', name: 'Strongbox', x: {} }, { id: 1, key: 'fake1', name: 'Strongbox', x: { unid: 1 } }, { id: 2, key: 'fake2', name: 'Strongbox', x: { unid: 1 } }] } as unknown as State;
    const l = told([{ t: 'check', u: 0, ok: true, nat: 15, d: [15], parts: [], total: 15, kind: 'interact' }, { t: 'remove', obj: 1, name: 'Strongbox', how: 'spent' }, { t: 'remove', obj: 2, name: 'Strongbox', how: 'spent' }] as unknown as Ev[], s).lines.map((x) => x.text).join(' ');
    expect(l.match(/This is the real Strongbox\./g)).toHaveLength(1); expect(l).not.toContain('not the real');
  });
  it('gives the cost of a blunt Critical Hit a line of its own, when something else came last', () => {
    const l = ev([{ t: 'move.start', u: 0, mode: 'shift' }, { t: 'step', u: 0, sq: 3, cost: 2 }, { t: 'move.end', u: 0, from: 2, sq: 3 }, { t: 'ap', u: 0, was: 3, now: 2, lost: true, why: 'blunt Critical Hit' }]);
    expect(l).toHaveLength(2); expect(l[1].text).toBe('The blunt **Critical Hit** costs Edric 1 AP.');
  });
  it('says that an ability harms nobody when every Check against it has been passed', () => {
    const src = { id: 7, k: 'ability', name: 'Breath Weapon', ent: '', by: 1, tg: [], aff: [0], harmful: true }, y = t(), s = { ...y.s, srcs: [src] } as unknown as State, check = { t: 'check', u: 0, src: 7, ok: true, nat: 15, d: [15], parts: [], total: 15, kind: 'effect', ab: 'DEX' };
    const last = (...more: object[]): string => told([check, ...more, { t: 'src.end', src: 7 }] as unknown as Ev[], s).lines.at(-1)!.text;
    expect(last()).toMatch(/They succeed\. It harms nobody\.$/); expect(last({ t: 'cond', u: 0, c: 'slowed', src: 7 })).not.toContain('It harms nobody');
  });
  it('names the place of a cloud, and not the number of its squares', () => {
    const y = t(), w = y.s.map.w; expect(ev([{ t: 'zone', id: 4, name: 'Smokestick', cells: [w + 1, w + 2, w + 3] }])[0].text).toBe(`**Smokestick** covers the ground around ${squareName(w, w + 2)}.`);
  });
});
describe('where every number comes from', () => {
  const t = (): Table => table({ rows: ['A.B'], who: { A: { hero: 'hero.learn.varek', name: 'Varek' }, B: { hero: 'hero.learn.edric', name: 'Edric', side: 1 } } });
  const line = (flat: object[], dice: object[] = []): Line => told([{ t: 'damage.roll', u: 0, src: 9, name: 'Dagger', dice: [{ d: 4, r: 3, k: 'base', type: 'piercing', kept: true }, ...dice], flat, total: 9 }] as unknown as Ev[], t().s).lines[0];
  it('names the source of each bonus, and its type when it is another', () => {
    const l = line([{ n: 1, type: 'piercing' }, { n: 4, type: 'piercing', why: 'DEX' }, { n: 1, type: 'fire', why: 'Burning Soul' }, { n: 2, type: 'piercing', why: 'Enchanted +2' }], [{ d: 6, r: 5, k: 'bonus', type: 'fire', kept: true, why: 'Ember' }]);
    expect(l.text).toBe('1d4 = 3, +1 Dagger, +4 DEX, +1 fire from Burning Soul, +2 enchantment, 5 fire from Ember, total 9.');
    expect(l.sums[0].parts.map((p) => p.text)).toEqual(['+1 Dagger', '+4 DEX', '+1 fire from Burning Soul', '+2 enchantment']);
  });
  it('tells both types of one blow', () => {
    const s = t().s, l = told([{ t: 'damage', src: 9, u: 1, n: 4, parts: [{ type: 'piercing', n: 3 }, { type: 'fire', n: 1 }] }, { t: 'hploss', src: 9, u: 1, n: 4, was: 9, now: 5 }] as unknown as Ev[], s).lines;
    expect(l.at(-1)!.text).toContain('Edric takes 4 piercing and fire damage and falls from 9 HP to 5 HP.');
  });
  it('says that the round ends what has only just begun', () => {
    const s = t().s, of = (l: object[]): string[] => told(l as unknown as Ev[], s).lines.filter((x) => x.k === 'say').map((x) => x.text);
    expect(of([{ t: 'cond', u: 1, c: 'weakened' }, { t: 'phase', k: 'end' }, { t: 'cond.end', u: 1, c: 'weakened', why: 'ends' }])).toEqual(['Edric becomes **Weakened**.', 'The round ends: Edric is no longer **Weakened**.']);
    expect(of([{ t: 'phase', k: 'party' }, { t: 'cond.end', u: 1, c: 'weakened', why: 'ends' }])).toEqual(['Edric is no longer **Weakened**.']);
  });
});

describe('the end of a round, and damage that comes to nothing', () => {
  it('news of the end of a round stands on a line of its own, and not behind a movement or a burn', () => {
    const t = scene(), w = t.s.map.w;
    const walk = [{ t: 'move.start', u: 2, mode: 'walk' }, { t: 'step', u: 2, sq: w, cost: 2 }, { t: 'move.end', u: 2, from: 0, sq: w, why: 'done' }], end = { t: 'phase', k: 'end' }, note = (text: string) => ({ t: 'note', k: 'text', text });
    const lines = (...e: object[]): string[] => told(e as Ev[], t.s).lines.filter((l) => l.k === 'say').map((l) => l.text);
    const moved = lines(...walk);
    expect(moved).toHaveLength(1);
    expect(lines(...walk, end, note('Ritual Progress: 1 of 6.'))).toEqual([...moved, 'Ritual Progress: 1 of 6.']);
    // What burns first is no part of it, and two pieces of news in a row are one line.
    expect(lines(...walk, end, { t: 'note', k: 'text', u: 2, src: 9, text: 'Mara burns.' }, note('An Unstable Support Beam collapses.'), note('The Main Exit collapses.'))).toEqual([...moved, 'Mara burns.', 'An Unstable Support Beam collapses. The Main Exit collapses.']);
    // During a round it still belongs to what brought it about.
    expect(lines(...walk, note('The Gate opens.'))).toEqual([`${moved[0]} The Gate opens.`]);
    // Coins for the end of the round come after the last movement too.
    expect(lines(...walk, end, { t: 'coins', side: 0, n: 6, why: 'Ritual' })).toHaveLength(2);
  });
  it('says that AV stops the damage, where nothing else would give the cause (1509)', () => {
    const t = scene({ rec: edric });
    // 2 + 3 STR = 5 against a Brigandine that rolls 8.
    t.start('V'); t.dice([8, 2], [8, 8]).act('attack:0', 'E');
    expect(says(t).at(-1)).toMatch(/Edric takes no damage, because \*\*AV\*\* stops all 5\.$/);
  });
});
