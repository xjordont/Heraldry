// The words with which rules speak about Checks, about Hidden, Invisible, Cover, and special sight, and about the universal actions.
// Requests of the survey, by the line in a test's name: classes.3 and monsters.32 (2845, 7977), classes.4 (2853, 2851, 3117), classes.5 and gear.31 (2838, 2845),
// classes.21 (3041), classes.23 and heroes.0 (2289, 2257, 3073), classes.24 and heroes.1 (2290, 2913, 2915), classes.43 (3232), consumables.8 (4415),
// consumables.12 (4420, 4436), consumables.24 (4271), consumables.25 (4245, 4277, 4302, 4303), gear.0 (4965), gear.13 (4726, 4798, 4859), gear.14 (4740, 3585, 3624),
// gear.15 (4710, 4693, 4644, and the refused words), heroes.8 (2258), heroes.25 (2578), heroes.26 (2650), heroes.37 (2458, 2201), heroes.38 (2197), heroes.39 (2619),
// monsters.7 (7726, 10084), monsters.8 (8436), monsters.9 (7746), monsters.10 (8807), monsters.31 (7771, and tests/golden/monster-ai.test.ts), monsters.35 (10165),
// powers-1.19 (6006), powers-1.32 (5935), powers-2.28 (2.3), powers-2.37 (7228), scenarios.14 (11957, 11762), scenarios.27 (12980, 13259).
import { beforeAll, describe, expect, it } from 'vitest';
import { C, legal, ready, table, type Table } from '../kit.ts';
import type { ActSpec, Obj, Op, PowerSpec, RuleSpec } from '../../src/engine/types.ts';
import { checkOdds } from '../../src/engine/flow.ts';
import { G } from '../../src/engine/core.ts';
import { D } from '../../src/engine/data.ts';
import { condBlocked, gear, hideDistance } from '../../src/engine/unit.ts';
import { losToSq, unseen, view } from '../../src/engine/space.ts';
import { preview } from '../../src/engine/preview.ts';

const ID = 'fx.voc-checks.';
/** A rule under a name of this file, for `rules` of a combatant. */
const rule = (name: string, spec: RuleSpec): string => { C.addRule(ID + name, ID + name, { name, ...spec }); return ID + name; };
/** An act at one target under a name of this file, and its button. */
const act = (name: string, x: Partial<ActSpec> & { do: Op[] }): string => rule(name, { acts: [{ id: 'use', name, cost: { ap: 1 }, target: [{ t: 'unit', who: 'any', range: 12 }], ...x }] });
const press = (r: string): string => `ability:${r}#act.use`;
/** What content.ts says about a spec that is wrong. */
const refused = (spec: RuleSpec): string => { try { C.addRule(`${ID}bad`, `${ID}bad`, spec); return ''; } catch (e) { return (e as Error).message; } };
type One = Record<string, unknown>;
type Abs = [number, number, number, number];
const hero = (x: One = {}, ab: Abs = [0, 0, 0, 0]): One => ({ plain: ab, ...x });
const foe = (x: One = {}, ab: Abs = [0, 0, 0, 0]): One => ({ plain: ab, side: 1, ...x });
const items = (...l: (string | One)[]): One => ({ rec: { items: l.map((e) => (typeof e === 'string' ? { e, q: 1 } : { q: 1, ...e })) } });
const put = (rows: string[], who: Record<string, One>, x: One = {}): Table => table({ rows, who, ...x } as never);
type Rolled = { u: number; ab: string; kind: string; d: number[]; ok: boolean; adv: string[]; dis: string[]; parts: { n: number; why: string }[]; total: number; nat: number; why: string; reroll: boolean; tn?: number };
const last = (t: Table, who?: string): Rolled => (t.evs('check') as unknown as Rolled[]).filter((e) => who === undefined || e.u === t.id(who)).at(-1)!;
const mode = (t: Table, who?: string): string => { const c = last(t, who); return c.adv.length && !c.dis.length ? 'adv' : c.dis.length && !c.adv.length ? 'dis' : 'normal'; };
/** What was added to the die. */
const plus = (t: Table, who?: string): number => { const c = last(t, who); return c.total - c.nat; };
const has = (t: Table, who: string, c: string): boolean => t.u(who).cond.some((x) => x.c === c);
const lost = (t: Table, who: string): number => t.u(who).hpMax - t.u(who).hp;

beforeAll(async () => { await ready('poison-1'); });

describe('what a Check resists', () => {
  /** B uses an effect on A, who makes the Check, and A has the rules `on`. */
  const hexed = (on: string[], o: Op[], x: One = {}, y: Partial<ActSpec> = {}): Table => put(['A..B'], { A: hero({ ap: 3, rules: on, ...x }), B: foe({ ap: 3, rules: [act('hex', { do: o, ...y })] }) }).start('B').act(press(`${ID}hex`), 'A');
  const ask = (ab: string, fail: Op[], more: One = {}): Op[] => [{ op: 'check', who: 't0', ab, fail, ...more } as Op];
  const cond = (c: string): Op => ({ op: 'cond', to: 'tgt', c } as Op);

  it('resists() (2289): Gnome Cunning helps an INT Check whose failure Frightens or moves the gnome, and no other', () => {
    const r = rule('cunning', { mods: [{ q: 'checkAdv', if: "(ab == 'INT' || ab == 'SPI') && by != self && (resists('blinded') || resists('frightened') || resists('sleeping') || resists('weakened') || resists('move') || resists('choice'))" }] });
    expect(mode(hexed([r], ask('INT', [cond('frightened')])))).toBe('adv');
    expect(mode(hexed([r], ask('SPI', [{ op: 'push', to: 'tgt', d: 2 }])))).toBe('adv');
    expect(mode(hexed([r], ask('INT', [{ op: 'if', if: 'tgt.hp > 0', then: [cond('sleeping')] }])))).toBe('adv');
    expect(mode(hexed([r], ask('INT', [cond('slowed')])))).toBe('normal');
    expect(mode(hexed([r], ask('STR', [cond('frightened')])))).toBe('normal');
  });
  it('resists() (2257, 2372): poison and fire are found in what the failure brings, or named by `against`', () => {
    const r = rule('resilience', { mods: [{ q: 'checkAdv', if: "resists('poison')" }] }), ash = rule('ashTongue', { mods: [{ q: 'checkAdv', if: "resists('fire') || resists('smoke')" }] });
    expect(mode(hexed([r], ask('STR', [cond('poisoned')])))).toBe('adv');
    expect(mode(hexed([r], ask('STR', [{ op: 'damage', to: 'tgt', roll: '1d6', type: 'poison' }])))).toBe('adv');
    expect(mode(hexed([r], ask('STR', [cond('burning')])))).toBe('normal');
    expect(mode(hexed([ash], ask('STR', [cond('burning')])))).toBe('adv');
    expect(mode(hexed([ash], ask('STR', [cond('blinded')], { against: 'smoke' })))).toBe('adv');
    expect(mode(hexed([ash], ask('STR', [cond('blinded')])))).toBe('normal');
  });
  it('resists() reads the ops that ask who failed, and those that remove a condition (2522: "resist or remove Frightened")', () => {
    const r = rule('steady', { mods: [{ q: 'checkAdv', if: "resists('frightened')" }] });
    expect(mode(hexed([r], [{ op: 'check', who: 't0', ab: 'SPI', as: 'x' }, { op: 'cond', to: '$xFailed', c: 'frightened' }]))).toBe('adv');
    expect(mode(hexed([r], [{ op: 'check', who: 't0', ab: 'SPI', as: 'x' }, { op: 'cond', to: '$xFailed', c: 'stunned' }]))).toBe('normal');
    const own = act('brace', { target: [], do: [{ op: 'check', who: 'self', ab: 'SPI', pass: [{ op: 'uncond', to: 'self', c: 'frightened' }] }] });
    const t = put(['A....B'], { A: hero({ ap: 3, rules: [r, own], cond: { frightened: true } }), B: foe() }).start('A').act(press(own));
    expect(last(t).adv).toContain('steady');
  });
  it('resists() (2442): a Check against forced movement by wind or water names both', () => {
    const r = rule('sailor', { mods: [{ q: 'checkAdv', if: "resists('move') && (resists('wind') || resists('water'))" }] });
    expect(mode(hexed([r], ask('STR', [{ op: 'push', to: 'tgt', d: 2 }], { against: 'wind' })))).toBe('adv');
    expect(mode(hexed([r], ask('STR', [{ op: 'push', to: 'tgt', d: 2 }])))).toBe('normal');
    expect(mode(hexed([r], ask('STR', [cond('prone')], { against: 'wind' })))).toBe('normal');
  });
  it('resists() (4710): enemy Powers and magic items, and not a Special Ability', () => {
    const r = rule('spellGuard', { mods: [{ q: 'checkAdv', if: "(ab == 'INT' || ab == 'SPI') && (resists('power') || resists('scroll') || resists('item'))" }] });
    expect(mode(hexed([r], ask('INT', [cond('slowed')])))).toBe('normal');
    C.addPower('pow.arcane.arcane-dart', { target: [{ t: 'unit', who: 'enemy' }], do: ask('INT', [cond('slowed')]) } as PowerSpec);
    const t = put(['A..B'], { A: hero({ ap: 3, rules: [r] }), B: foe({ ap: 3, nrg: 5, rec: { powers: ['pow.arcane.arcane-dart'] } }) }).start('B').dice([20, 15], [20, 5], [20, 7]).act('power:pow.arcane.arcane-dart', 'A');
    expect(last(t, 'A').adv).toEqual(['spellGuard']);
    // The Casting Check of the Power resists nothing.
    expect(last(t, 'B')?.adv ?? []).toEqual([]);
  });
  it('resists() (4693): the weather', () => {
    const r = rule('quilted', { mods: [{ q: 'checkAdv', if: "resists('weather')" }] });
    const w = (ent: string): Table => { C.addRule(ent, ent, { name: ent, on: [{ at: 'roundEnd', do: [{ op: 'each', of: 'heroes', do: [{ op: 'check', who: 'it', ab: 'STR', fail: [cond('slowed')] }] }] }] }); return put(['A...'], { A: hero({ rules: [r] }) }).set((s) => { s.global.push({ r: ent, id: s.nextId++, own: -1 }); }).round(); };
    expect(mode(w('wea.test.gale'))).toBe('adv');
    expect(mode(w('sec.test.quake'))).toBe('normal');
  });
  it("resists('area') (4855): Advantage and +4 to Dodge an Area of Effect, and not to Dodge an attack", () => {
    const r = rule('evasion', { mods: [{ q: 'checkAdv', if: "ab == 'DEX' && resists('area')" }, { q: 'check', v: 4, if: "ab == 'DEX' && resists('area')" }] });
    const blast = act('blast', { target: [{ t: 'area', shape: { burst: 2 }, range: 8 }], do: [{ op: 'damage', to: 'area', roll: '1d6', type: 'fire' }] });
    const t = put(['A...B'], { A: hero({ ap: 3, rules: [r], ...items('wpn.dagger') }), B: foe({ ap: 3, rules: [blast], ...items('wpn.shortbow') }, [0, 2, 0, 0]) }).start('B').say('react.dodge').act(press(blast), { at: [0, 0] });
    expect([last(t).kind, last(t).adv, plus(t)]).toEqual(['dodge', ['evasion'], 4]);
    t.set((s) => { s.units[0].ap = 3; s.units[0].hp = 20; }).say('react.dodge').act('attack:0', 'A');
    expect([last(t).kind, last(t).adv, plus(t)]).toEqual(['dodge', [], 0]);
  });
  it('a misspelt word is refused in resists(), about(), against, and about', () => {
    expect(refused({ mods: [{ q: 'checkAdv', if: "resists('freightened')" }] })).toMatch(/freightened/);
    expect(refused({ mods: [{ q: 'checkAdv', if: "about('locks')" }] })).toMatch(/locks/);
    expect(refused({ on: [{ at: 'actStart', do: [{ op: 'check', who: 'self', ab: 'INT', against: 'frighten' }] }] })).toMatch(/frighten/);
    expect(refused({ on: [{ at: 'actStart', do: [{ op: 'check', who: 'self', ab: 'INT', about: 'doors' }] }] })).toMatch(/doors/);
  });
});

describe('Checks of an Interact, and what they are about', () => {
  /** A lever, a trap, or anything else that asks for a Check of 1 AP. */
  const thing = (name: string, kind: string, tags: string[], o: One, x: Partial<Obj> = {}): { act: string; add: (t: Table) => Table } => {
    const r = rule(name, { acts: [{ id: 'use', name, cost: { ap: 1 }, do: [{ op: 'check', who: 'self', ...o } as Op] }] });
    return { act: `${r}#act.use`, add: (t) => t.set((s) => { s.objs.push({ id: s.nextId++, kind, key: name, name, sq: t.sq(1, 1), held: -1, acts: [`${r}#act.use`], ...(tags.length ? { tags } : {}), ...x } as Obj); }) };
  };
  const use = (t: Table, h: string): Table => t.act(`interact:${t.s.objs.at(-1)!.id}:${h}`);
  const at = (rules: string[], z: { act: string; add: (t: Table) => Table }, x: One = {}): Table => use(z.add(put(['A...', '....', '..F.'], { A: hero({ ap: 3, rules, ...x }), F: hero() })).start('A'), z.act);

  it("kind 'interact' (2651): Explorer gives an ally within 6\" +2 on Interact Checks, and not on another Check", () => {
    const r = rule('explorer', { aura: [{ r: 6, who: 'ally', mods: [{ q: 'check', v: 2, if: "kind == 'interact'" }] }] });
    const z = thing('crank', 'marker', [], { ab: 'STR' });
    const t = z.add(put(['A...', '....', '..F.'], { A: hero({ ap: 3, rules: [act('ponder', { target: [], do: [{ op: 'check', who: 'self', ab: 'INT' }] })] }), F: hero({ rules: [r] }) })).start('A');
    use(t, z.act);
    expect([last(t).kind, plus(t)]).toEqual(['interact', 2]);
    t.act(press(`${ID}ponder`));
    expect([last(t).kind, plus(t)]).toEqual(['check', 0]);
  });
  it('about() (2290, 2498): a mechanical trap, a non-magical inscription, and their magical like', () => {
    const touch = rule('artificer', { mods: [{ q: 'checkAdv', if: "ab == 'INT' && about('mechanical')" }] });
    const scholar = rule('scholar', { mods: [{ q: 'checkAdv', if: "ab == 'INT' && kind == 'interact' && !about('magical')" }] });
    const trap = thing('dartTrap', 'trap', ['mechanical'], { ab: 'INT' }), rune = thing('rune', 'marker', ['inscription magical'], { ab: 'INT' });
    expect([mode(at([touch], trap)), mode(at([scholar], trap))]).toEqual(['adv', 'adv']);
    expect([mode(at([touch], rune)), mode(at([scholar], rune))]).toEqual(['normal', 'normal']);
  });
  it('about of the op (4644, 11957): a Crowbar for a door forced with STR, and speech that Unsettling Stillness hinders', () => {
    const bar = rule('crowbar', { mods: [{ q: 'check', v: 2, if: "ab == 'STR' && about('force') && (about('door') || about('chest'))" }] });
    const still = rule('stillness', { mods: [{ q: 'checkDis', if: "kind == 'spot' || kind == 'interact' && (about('speech') || about('hearing'))" }] });
    const door = thing('door', 'door', [], { ab: 'STR', about: 'force' }), pick = thing('pick', 'door', [], { ab: 'STR' }), call = thing('call', 'marker', [], { ab: 'SPI', about: 'speech' });
    expect([plus(at([bar], door)), plus(at([bar], pick))]).toEqual([2, 0]);
    expect([mode(at([still], call)), mode(at([still], door))]).toEqual(['dis', 'normal']);
  });
  it("about('sight') makes Blinded count (1866, 2203)", () => {
    const read = thing('read', 'marker', [], { ab: 'INT', about: 'sight' }), feel = thing('feel', 'marker', [], { ab: 'INT' });
    expect([mode(at([], read, { cond: { blinded: true } })), mode(at([], feel, { cond: { blinded: true } }))]).toEqual(['dis', 'normal']);
  });
  it('an act that is an Interact without an object says so with `interact` (4654)', () => {
    const r = act('lockpicks', { target: [], interact: true, do: [{ op: 'check', who: 'self', ab: 'DEX', about: 'lock door' }] });
    const savvy = rule('count', { on: [{ at: 'actionDone', if: "e('kind') == 'interact'", do: [{ op: 'heal', to: 'self', roll: '1' }] }] });
    const t = put(['A..'], { A: hero({ ap: 3, hp: 5, rules: [r, savvy] }) }).start('A').act(press(r));
    expect([last(t).kind, t.u('A').hp]).toEqual(['interact', 6]);
  });
  it('the first Check of an Interact in an adventure (11762) has Advantage once', () => {
    const r = rule('whispers', { mods: [{ q: 'checkAdv', if: "kind == 'interact'", once: 'adventure' }] }), z = thing('stone', 'marker', [], { ab: 'INT' });
    const t = z.add(put(['A..'], { A: hero({ ap: 3, rules: [r, act('ponder', { target: [], do: [{ op: 'check', who: 'self', ab: 'INT' }] })] }) })).start('A').act(press(`${ID}ponder`));
    expect(mode(t)).toBe('normal');
    expect(mode(use(t, z.act))).toBe('adv');
    expect(mode(use(t, z.act))).toBe('normal');
  });
  it('pardon (2650): Savvy ignores what a failure with a trap brings, unless the die was a natural 1, and never with an objective', () => {
    const r = rule('savvy', { on: [{ at: 'checkFailed', once: 'round', if: "kind == 'interact' && !e('primary') && e('okind') != 'chest' && e('nat') != 1", do: [{ op: 'pardon' }] }] });
    const z = (o: Partial<Obj> = {}): ReturnType<typeof thing> => thing('snare', 'trap', [], { ab: 'INT', fail: [{ op: 'damage', to: 'self', roll: '1d6', type: 'piercing' }], fumble: [{ op: 'damage', to: 'self', roll: '1d6', type: 'piercing' }] }, o);
    const go = (nat: number, on: string[], o: Partial<Obj> = {}, ...more: [number, number][]): Table => { const y = z(o); return use(y.add(put(['A..'], { A: hero({ ap: 3, rules: on }) })).start('A').dice([20, nat], ...more), y.act); };
    const t = go(5, [r]);
    expect([last(t).ok, lost(t, 'A'), t.left]).toEqual([false, 0, 0]);
    // Once each round.
    use(t.dice([20, 5], [6, 4]), `${ID}snare#act.use`);
    expect(lost(t, 'A')).toBe(4);
    expect(lost(go(5, [], {}, [6, 3]), 'A')).toBe(3);
    expect(lost(go(1, [r], {}, [6, 3]), 'A')).toBe(3);
    expect(lost(go(5, [r], { x: { primary: 1 } }, [6, 3]), 'A')).toBe(3);
  });
});

describe('the roll of a Check', () => {
  it('tn (4965, 5104): a Check against 16 or 14 passes only there', () => {
    const r = act('threshold', { do: [{ op: 'check', who: 't0', ab: 'SPI', tn: 16, fail: [{ op: 'cond', to: 'tgt', c: 'slowed' }] }] });
    const at = (n: number): Table => put(['A..B'], { A: hero({ ap: 3, rules: [r] }), B: foe({}, [0, 0, 0, 2]) }).start('A').dice([20, n]).act(press(r), 'B');
    expect([at(13), at(14)].map((t) => [last(t).ok, last(t).tn, has(t, 'B', 'slowed')])).toEqual([[false, 16, true], [true, 16, false]]);
    // The forecast knows the number too: 16 to 20 of 20 faces, squared to 400 pairs.
    const t = at(14), g = new G(t.s);
    expect([checkOdds(g, { u: 1, ab: 'SPI', kind: 'check', why: '', tn: 16 }), checkOdds(g, { u: 1, ab: 'SPI', kind: 'check', why: '' })]).toEqual([7 * 20, 11 * 20]);
  });
  it('reroll { adv } (3041): Perfect Formula rerolls a failed Casting Check of an Arcane Spell with Advantage, and no other Check', () => {
    C.addPower('pow.arcane.arcane-dart', { target: [{ t: 'unit', who: 'enemy' }], do: [{ op: 'damage', to: 't0', roll: '1d4', type: 'arcane' }] } as PowerSpec);
    const r = rule('formula', { reacts: [{ id: 'use', name: 'Perfect Formula', on: 'check', cost: { nrg: 1 }, if: "self == by && kind == 'cast' && e('trad') == 'arcane' && !e('r')", effect: { k: 'reroll', adv: true } }] });
    const p = act('ponder', { target: [], do: [{ op: 'check', who: 'self', ab: 'INT' }] });
    const at = (): Table => put(['A..B'], { A: hero({ ap: 3, nrg: 5, rules: [r, p], rec: { powers: ['pow.arcane.arcane-dart'] } }), B: foe() }).start('A').say(`${r}#react.use`, `${r}#react.use`);
    const t = at().dice([20, 5], [20, 7], [20, 14], [4, 2]).act('power:pow.arcane.arcane-dart', 'B');
    expect([t.left, last(t).ok, last(t).d, last(t).adv, lost(t, 'B')]).toEqual([0, true, [7, 14], ['Perfect Formula'], 2]);
    const u = at().dice([20, 5]).act(press(p));
    expect([u.left, last(u).ok]).toEqual([0, false]);
  });
  it('reroll by a trigger (2578): one die, without `adv`', () => {
    const p = act('ponder', { target: [], do: [{ op: 'check', who: 'self', ab: 'INT' }] });
    const at = (adv?: true): Table => put(['A..'], { A: hero({ ap: 3, rules: [p, rule('again', { on: [{ at: 'checkRolled', once: 'round', if: "!e('r')", do: [{ op: 'reroll', ...(adv ? { adv } : {}) }] }] })] }) }).start('A');
    expect(last(at().dice([20, 5], [20, 7]).act(press(p))).d).toEqual([7]);
    expect(last(at(true).dice([20, 5], [20, 7], [20, 14]).act(press(p))).d).toEqual([7, 14]);
  });
  it("e('rx') (2578, 2772): a Check that belongs to a Reaction says so, and a Dodge does", () => {
    const r = rule('vagabond', { on: [{ at: 'checkRolled', once: 'round', if: "kind != 'cast' && !e('rx') && e('nat') == 1", do: [{ op: 'reroll' }] }] });
    const p = act('ponder', { target: [], do: [{ op: 'check', who: 'self', ab: 'INT' }] });
    const t = put(['A..B'], { A: hero({ ap: 3, rules: [r, p] }), B: foe({ ap: 3, ...items('wpn.shortbow') }, [0, 2, 0, 0]) }).start('A').dice([20, 1], [20, 15]).act(press(p));
    expect([t.left, last(t).ok]).toEqual([0, true]);
    const u = put(['A..B'], { A: hero({ ap: 3, rules: [r] }), B: foe({ ap: 3, ...items('wpn.shortbow') }, [0, 2, 0, 0]) }).start('B').say('react.dodge').dice([6, 3], [20, 1]).act('attack:0', 'A');
    expect([u.left, last(u, 'A').kind, last(u, 'A').ok]).toEqual([0, 'dodge', false]);
  });
  it("kind 'trip' (4740): the rule of a weapon speaks of a Trip with that weapon, and not of one with the other hand", () => {
    C.addRule('wpn.flail', 'wpn.flail', { name: 'Flail', mods: [{ q: 'check', v: 2, if: "kind == 'trip'" }] });
    const at = (w: number): Table => put(['AB'], { A: hero({ ap: 3, ...items('wpn.flail', 'wpn.sickle') }, [3, 2, 0, 0]), B: foe() }).start('A').act(`trip:${w}`, 'B', { opts: ['STR'] });
    expect([plus(at(0)), plus(at(1))]).toEqual([3 + 2, 3]);
    // A Push is made with no weapon.
    expect(plus(put(['AB'], { A: hero({ ap: 3, ...items('wpn.flail') }, [3, 0, 0, 0]), B: foe() }).start('A').act('push', 'B'))).toBe(3);
    C.addRule('wpn.flail', 'wpn.flail', { name: 'Flail' });
  });
});

describe('the weapon in a Check, and Interacts of the table', () => {
  it('Masterwork (3624): a natural 1 of the Check for a Trip is rolled again, once each round', () => {
    const at = (qual: string[]): Table => put(['AB'], { A: hero({ ap: 6, ...items({ e: 'wpn.flail', qual }) }, [3, 0, 0, 0]), B: foe() }).start('A');
    const t = at(['qual.w.masterwork']).dice([20, 1], [20, 15], [20, 14]).act('trip:0', 'B', { opts: ['STR'] });
    expect([t.left, last(t).ok, last(t).nat]).toEqual([0, true, 14]);
    t.set((s) => { s.units[1].cond = []; }).dice([20, 1], [20, 15]).act('trip:0', 'B', { opts: ['STR'] });
    expect([t.left, last(t).ok]).toEqual([0, false]);
    const u = at([]).dice([20, 1], [20, 15]).act('trip:0', 'B', { opts: ['STR'] });
    expect([u.left, last(u).ok]).toEqual([0, false]);
  });
  it("Bandages (1826) are an Interact, and their Check is about('wound')", () => {
    const medic = rule('medic', { mods: [{ q: 'check', v: 3, if: "kind == 'interact' && about('wound')" }] });
    const t = put(['AC'], { A: hero({ ap: 3, rules: [medic], ...items('gear.bandages') }), C: hero() }).set((s) => { const c = s.units[1]; (c.x ??= {}).artery = 1; }).start('A');
    const b = legal.actions(t.s, 0).find((x) => x.id.startsWith('bandage'))!;
    t.act(b.id, 'C');
    expect([last(t).kind, plus(t)]).toEqual(['interact', 3]);
  });
});

describe('Hidden', () => {
  it('canHide() and hide (2845, 2876, 3110): only where 4.3.2 lets them, for no AP', () => {
    const fade = act('fade', { cost: { ap: 0 }, target: [], do: [{ op: 'hide', who: 'self' }] });
    const vanish = act('vanish', { cost: { ap: 0 }, target: [], if: 'canHide(self)', do: [{ op: 'cond', to: 'self', c: 'hidden' }] });
    const at = (row: string): Table => put([row], { A: hero({ ap: 3, rules: [fade, vanish] }), B: foe() }).start('A');
    // A low wall gives Cover from B, 5" away.
    expect(at('A.i..B').act(press(fade)).u('A').cond.map((c) => c.c)).toEqual(['hidden']);
    expect(at('A.i..B').no(press(vanish))).toBeNull();
    expect(at('A..B').act(press(fade)).u('A').cond).toEqual([]);
    expect(at('A..B').no(press(vanish))).not.toBeNull();
    // Within the Hide distance of 2", nobody can.
    expect(at('AiB').no(press(vanish))).not.toBeNull();
    expect(at('A.i..B').act(press(fade)).u('A').ap).toBe(3);
  });
  it('hide with `may` asks (3105), and does not ask who cannot', () => {
    const r = rule('smoke', { on: [{ at: 'actionDone', if: "e('kind') == 'shift'", do: [{ op: 'hide', who: 'self', may: true }] }] });
    const at = (say: string, row = 'A.i..B'): Table => put([row, '......'], { A: hero({ ap: 3, rules: [r] }), B: foe() }).start('A').say(say).shift(0, 1);
    const wall = ['A.i..B', '..i...'];
    const t = put(wall, { A: hero({ ap: 3, rules: [r] }), B: foe() }).start('A').say('yes').shift(0, 1);
    expect(has(t, 'A', 'hidden')).toBe(true);
    const u = put(wall, { A: hero({ ap: 3, rules: [r] }), B: foe() }).start('A').say('no').shift(0, 1);
    expect([has(u, 'A', 'hidden'), u.asked.some((q) => q.title.includes('Hide?'))]).toEqual([false, true]);
    expect(at('yes', 'A....B').asked.some((q) => q.title.includes('Hide?'))).toBe(false);
  });
  it("actionDone (2838, 2771): after a Hide, and after a Push that succeeded, with e('ok')", () => {
    const quick = rule('quick', { on: [{ at: 'actionDone', if: "e('kind') == 'hide' && e('ok')", do: [{ op: 'thp', to: 'self', n: 4 }] }] });
    const relentless = rule('relentless', { on: [{ at: 'actionDone', if: "(e('kind') == 'push' || e('kind') == 'trip') && e('ok')", do: [{ op: 'damage', to: 'tgt', roll: '2', type: 'blunt' }] }] });
    const t = put(['A.i..B'], { A: hero({ ap: 3, rules: [quick] }), B: foe() }).start('A').act('hide');
    expect([has(t, 'A', 'hidden'), t.u('A').thp]).toEqual([true, 4]);
    expect(put(['A.....B'], { A: hero({ ap: 3, rules: [quick] }), B: foe() }).start('A').shift(1, 0).u('A').thp).toBe(0);
    const at = (n: number): Table => put(['AB....'], { A: hero({ ap: 3, rules: [relentless] }), B: foe() }).start('A').dice([20, n], [20, 15]).act('push', 'B');
    expect([lost(at(15), 'B'), lost(at(5), 'B')]).toEqual([2, 0]);
  });
  it('actionDone (2845): each kind once, and an ability is not a Move', () => {
    const l: string[] = [];
    const r = rule('kinds', { on: ['move', 'shift', 'wait', 'attack', 'ability', 'interact'].map((k) => ({ at: 'actionDone' as const, if: `e('kind') == '${k}'`, do: [{ op: 'note', text: k } as Op] })) });
    const jump = act('leap', { target: [], do: [{ op: 'shift', who: 'self', d: 2 } as Op] });
    const t = put(['A.......B'], { A: hero({ ap: 6, rules: [r, jump], ...items('wpn.shortbow') }, [0, 2, 0, 0]), B: foe() }).start('A').move(1, 0).shift(1, 1).act('attack:0', 'B').act(press(jump)).act('wait');
    for (const e of t.evs('note') as unknown as { k: string; text: string }[]) if (e.k === 'text') l.push(e.text);
    expect(l).toEqual(['move', 'shift', 'attack', 'ability', 'wait']);
  });
  it("stayHidden and e('kind'), e('how') (3119, 3117, 4271): what each rule speaks of keeps Hidden or Invisible, and nothing else does", () => {
    const wall = ['A.i..B'], keep = (name: string, w: string): string => rule(name, { mods: [{ q: 'stayHidden', if: w }] });
    const shot = (r: string): boolean => has(put(wall, { A: hero({ ap: 3, hidden: true, rules: [r], ...items('wpn.shortbow') }, [0, 2, 0, 0]), B: foe({ ap: 0 }) }).start('A').act('attack:0', 'B'), 'A', 'hidden');
    expect([shot(keep('any', "e('kind') == 'attack' && atk.attack")), shot(keep('spells', "e('kind') == 'attack' && atk.power"))]).toEqual([true, false]);
    // The potion: Push and Trip do not end Invisible, and an attack does.
    const potion = rule('potion', { mods: [{ q: 'stayHidden', if: "e('kind') == 'invisible' && (e('how') == 'push' || e('how') == 'trip')" }] });
    const at = (rules: string[]): Table => put(['AB....'], { A: hero({ ap: 3, cond: { invisible: true }, rules, ...items('wpn.dagger') }), B: foe({ ap: 0 }) }).start('A');
    expect([has(at([potion]).act('push', 'B'), 'A', 'invisible'), has(at([]).act('push', 'B'), 'A', 'invisible'), has(at([potion]).act('attack:0', 'B'), 'A', 'invisible')]).toEqual([true, false, false]);
  });
  it("stayHidden 'reveal' (2853, 2884): movement in the open does not end Hidden, and the attack after it has Advantage and does", () => {
    const leap = rule('leapt', { mods: [{ q: 'stayHidden', if: "e('kind') == 'reveal'" }] });
    const at = (rules: string[]): Table => put(['A....B'], { A: hero({ ap: 3, hidden: true, rules, ...items('wpn.dagger') }), B: foe({ ap: 0 }) }, { feature: {} }).start('A');
    const t = at([leap]).move(4, 0);
    expect(has(t, 'A', 'hidden')).toBe(true);
    t.act('attack:0', 'B');
    expect([(t.evs('damage.roll').at(-1) as unknown as { adv: string[] }).adv, has(t, 'A', 'hidden')]).toEqual([['Hidden'], false]);
  });
  it("hideAnywhere 'cover' (2851): treated as in Cover to become and stay Hidden, but not within the Hide distance, and with no Cover", () => {
    const ghost = rule('ghost', { mods: [{ q: 'hideAnywhere', v: 'cover' }] });
    const at = (row: string, rules: string[]): Table => put([row], { A: hero({ ap: 3, rules }), B: foe({ ap: 3, ...items('wpn.shortbow') }, [0, 2, 0, 0]) }).start('A');
    expect([at('A...B', [ghost]).no('hide'), at('A...B', []).no('hide') !== null, at('A.B', [ghost]).no('hide') !== null]).toEqual([null, true, true]);
    const t = at('A...B', [ghost]).act('hide').act('wait');
    expect([has(t, 'A', 'hidden'), view(t.s, t.u('B'), t.u('A')).cover]).toEqual([true, false]);
  });
  it("stayHidden 'cover', 'near', 'engaged' (8807): Transparent keeps Hidden in the open beside an enemy, and loses it by an attack", () => {
    const see = rule('transparent', { mods: [{ q: 'stayHidden', if: "e('kind') == 'cover' || e('kind') == 'near' || e('kind') == 'engaged'" }] });
    const at = (rules: string[]): Table => put(['A....B'], { A: hero({ ap: 3, hidden: true, rules, ...items('wpn.dagger') }), B: foe({ ap: 0 }) }).start('A');
    expect(has(at([]).act('wait'), 'A', 'hidden')).toBe(false);
    const t = at([see]).move(4, 0);
    expect(has(t, 'A', 'hidden')).toBe(true);
    expect(has(t.act('attack:0', 'B'), 'A', 'hidden')).toBe(false);
  });
  it('condImmune (7746): Keen Senses takes Hidden from who is within 9" and in LOS, and lets nobody hide there', () => {
    const keen = rule('keen', { aura: [{ r: 9, who: 'other', los: true, mods: [{ q: 'condImmune', v: 'hidden' }] }] });
    const at = (row: string, x: One = {}): Table => put([row], { A: hero({ ap: 3, ...x }), B: foe({ rules: [keen] }) }).start('A');
    expect(at('A.i....B').no('hide')).not.toBeNull();
    expect(at('A.i.........B').no('hide')).toBeNull();
    expect(at('A.#....B').no('hide')).toBeNull();
    // 12" away it is Hidden, and 9" away no longer.
    const t = put(['Ai...........B', '..............'], { A: hero({ ap: 3, hidden: true, spd: 12 }), B: foe({ rules: [keen] }) }).start('A');
    expect(has(t, 'A', 'hidden')).toBe(true);
    expect(has(t.move(4, 1), 'A', 'hidden')).toBe(false);
  });
  it('noHiddenAdv (8436): an attack from Hidden has no Advantage against the Minotaur', () => {
    const maze = rule('maze', { mods: [{ q: 'noHiddenAdv' }] });
    const adv = (rules: string[]): string[] => (put(['A.i..B'], { A: hero({ ap: 3, hidden: true, ...items('wpn.shortbow') }, [0, 2, 0, 0]), B: foe({ ap: 0, rules }) }).start('A').act('attack:0', 'B').evs('damage.roll').at(-1) as unknown as { adv: string[] }).adv;
    expect([adv([]), adv([maze])]).toEqual([['Hidden'], []]);
  });
  it('hideDist and `by` (2458, 2638): 0" while in Cover from that enemy, or on Difficult Terrain', () => {
    const smug = rule('smuggler', { mods: [{ q: 'hideDist', v: 0, if: 'cover(self, by)' }] }), camo = rule('camouflage', { mods: [{ q: 'hideDist', v: 0, if: "terrain(self, 'difficult')" }] });
    const at = (row: string, r?: string): boolean => put([row], { A: hero({ ap: 3, rules: r ? [r] : [] }), B: foe() }).start('A').no('hide') === null;
    expect([at('AiB', smug), at('AiB')]).toEqual([true, false]);
    // The Hero steps onto the rough ground beside the wall, 2" from B.
    const rough = (r: string[]): boolean => put(['AdiB'], { A: hero({ ap: 3, rules: r }), B: foe() }).start('A').move(1, 0).no('hide') === null;
    expect([rough([camo]), rough([]), at('AiB', camo)]).toEqual([true, false, false]);
    const t = put(['A.B'], { A: hero({ rules: [smug] }), B: foe() });
    expect(hideDistance(t.s, t.u('A'), t.u('B'))).toBe(2);
  });
  it('uncond (5935): "immediately lose Hidden" keeps it away until the end of the round (826)', () => {
    const lantern = act('lantern', { cost: { ap: 0 }, target: [{ t: 'area', shape: { burst: 5 }, range: 12 }], do: [{ op: 'uncond', to: 'area', if: 'enemy(self, tgt)', c: 'hidden' }] });
    const t = put(['A...i.B'], { A: hero({ ap: 3, rules: [lantern] }), B: foe({ ap: 3, hidden: true }) }).start('A').act(press(lantern), { at: [5, 0] }).end().start('B');
    expect([has(t, 'B', 'hidden'), t.no('hide') !== null]).toEqual([false, true]);
    expect(put(['A...i.B'], { A: hero(), B: foe({ ap: 3 }) }).start('B').no('hide')).toBeNull();
  });
});

describe('sight', () => {
  const blind = (inches: number): string => rule(`blindsight${inches}`, { mods: [{ q: 'blindsight', v: inches }] });
  const look = (row: string, a: One, b: One = {}, x: One = {}): Table => put([row], { A: hero(a), B: foe(b) }, x);
  const see = (t: Table): [boolean, boolean, boolean] => { const v = view(t.s, t.u('A'), t.u('B')); return [v.ok, v.cover, unseen(t.s, t.u('A'), t.u('B')) === null]; };

  it('blindsight with a distance (4277, 7726): Darkness, Cover Terrain, Blinded, Hidden, and Invisible, and nothing beyond it', () => {
    const r = [blind(9)];
    expect(see(look('A.......B', { rules: r }, {}, { dark: true }))).toEqual([true, false, true]);
    expect(see(look('A..........B', { rules: r }, {}, { dark: true }))).toEqual([true, true, true]);
    expect(see(look('A..cc..B', { rules: r }))[0]).toBe(true);
    expect(see(look('A..cc.......B', { rules: r }))[0]).toBe(false);
    expect(see(look('A..##..B', { rules: r }))[0]).toBe(false);
    expect(see(look('A.......B', { rules: r, cond: { blinded: true } }))[0]).toBe(true);
    expect(see(look('A..........B', { rules: r, cond: { blinded: true } }))[0]).toBe(false);
    expect(see(look('A.......B', { rules: r }, { cond: { invisible: true } }))[2]).toBe(true);
    expect(see(look('A..........B', { rules: r }, { cond: { invisible: true } }))[2]).toBe(false);
    // Physical terrain gives Cover as ever.
    expect(see(look('A..i...B', { rules: r }))[1]).toBe(true);
  });
  it('blindsight lifts the Disadvantage of Blinded within its distance (7726), and ignoreBlind `dis` only that (10084)', () => {
    const dis = (a: One, row = 'AB'): string[] => (put([row], { A: hero({ ap: 3, cond: { blinded: true }, ...items('wpn.dagger'), ...a }), B: foe({ ap: 0 }) }).start('A').act('attack:0', 'B').evs('damage.roll').at(-1) as unknown as { dis: string[] }).dis;
    const heads = rule('heads', { mods: [{ q: 'ignoreBlind', v: 'dis' }] });
    expect([dis({}).length, dis({ rules: [blind(9)] }), dis({ rules: [heads] })]).toEqual([1, [], []]);
    expect(see(look('A.....B', { rules: [heads], cond: { blinded: true } }))[0]).toBe(false);
    expect(refused({ mods: [{ q: 'ignoreBlind', v: 'eyes' }] })).toMatch(/eyes/);
  });
  it('ignoreCover `through` with a distance (4245): LOS through Cover Terrain within 12", and not through Blocking Terrain', () => {
    const r = rule('clairvoyance', { mods: [{ q: 'ignoreCover', v: 'through', if: 'dist(self, tgt) <= 12' }] });
    expect([see(look('A..cc..B', { rules: [r] }))[0], see(look('A..cc..B', {}))[0], see(look('A..cc.........B', { rules: [r] }))[0], see(look('A..#...B', { rules: [r] }))[0]]).toEqual([true, false, false, false]);
  });
  it('perception `sense` (4302, 7771): who is detected gains nothing from Hidden or Invisible, and LOS is still needed', () => {
    const r = rule('tremor', { mods: [{ q: 'perception', v: 14, type: 'sense' }] });
    expect(see(look('A.....B', { rules: [r] }, { cond: { invisible: true } }))).toEqual([true, false, true]);
    expect(see(look('A................B', { rules: [r] }, { cond: { invisible: true } }))[2]).toBe(false);
    const wall = look('A..#..B', { rules: [r] }, { cond: { invisible: true } });
    expect(see(wall)[0]).toBe(false);
    // 7771: "in contact with the same continuous ground surface".
    const ground = rule('tremor2', { mods: [{ q: 'perception', v: 9, type: 'sense', if: 'grounded(self, tgt)' }] });
    expect(see(look('A.....B', { rules: [ground] }, { cond: { invisible: true } }))[2]).toBe(true);
    const air = look('A.....B', { rules: [ground] }, { cond: { invisible: true } }).set((s) => { s.units[1].z = 4; });
    expect(see(air)[2]).toBe(false);
  });
  it('superDark and darkvision (2197, 4278, 7765): Magical Darkness stops the sight of a Hero and of the potion', () => {
    const dark = (q: 'darkvision' | 'superDark', magic: boolean): boolean => {
      const t = look('A.......B', { rules: [rule(q, { mods: [{ q, v: 24 }] })] }, {}, { dark: true });
      if (magic) t.set((s) => { s.zones.push({ id: s.nextId++, name: 'Murk', cells: [8], own: -1, dark: 'magical' } as never); });
      return see(t)[1];
    };
    expect([dark('darkvision', false), dark('darkvision', true), dark('superDark', false), dark('superDark', true)]).toEqual([false, true, false, false]);
    const e = C.rules.get('anc.deep-elf')?.mods ?? {};
    expect([!!e.darkvision, !!e.superDark]).toEqual([true, false]);
  });
  it('sight, sightFree (4369, 4303): Truesight lifts the limit of the weather, and not the poison in the eyes', () => {
    const fog = 'wea.test.fog';
    C.addRule(fog, fog, { name: 'Fog', mods: [{ q: 'sight', v: 6 }] });
    const venom = rule('gloomcap', { mods: [{ q: 'sight', v: 6 }] }), truth = rule('truesight', { mods: [{ q: 'sightFree' }, { q: 'ignoreCover' }, { q: 'ignoreCover', v: 'through dark' }, { q: 'seeHidden' }, { q: 'seeInvisible' }] });
    const at = (rules: string[], foggy: boolean): boolean => { const t = look('A........B', { rules }); if (foggy) t.set((s) => { s.global.push({ r: fog, id: s.nextId++, own: -1 }); }); return see(t)[0]; };
    expect([at([], false), at([], true), at([truth], true), at([venom], false), at([truth, venom], false)]).toEqual([true, false, true, false, false]);
    // It sees through Cover Terrain and into Darkness, and Hidden does not stop it.
    expect(see(look('A..cc..B', { rules: [truth] }, { cond: { invisible: true } }, { dark: true }))).toEqual([true, false, true]);
    expect(see(look('A..#...B', { rules: [truth] }))[0]).toBe(false);
  });
  it("ignoreCover for some attacks only (4751, 4767, 4832), and that of Darkness with the rest (R-219)", () => {
    const at = (r: string, row: string, x: One = {}): string[] => (put([row], { A: hero({ ap: 3, rules: [r], ...items('wpn.shortbow') }, [0, 2, 0, 0]), B: foe({ ap: 0 }) }, x).start('A').act('attack:0', 'B').evs('damage.roll').at(-1) as unknown as { dis: string[] }).dis;
    const lens = rule('lenses', { mods: [{ q: 'ignoreCover', if: 'atk.ranged && atk.weapon && dist(self, tgt) <= 8' }] }), storm = rule('stormcaller', { mods: [{ q: 'ignoreCover', v: 'all dark', if: 'atk.weapon' }] });
    expect([at(lens, 'A.i..B'), at(lens, 'A.i.........B'), at(lens, 'A....B', { dark: true }), at(storm, 'A.i..B', { dark: true })]).toEqual([[], ['Cover'], [], []]);
    const t = put(['A.i..B'], { A: hero({ rules: [lens] }), B: foe() });
    expect(view(t.s, t.u('A'), t.u('B')).cover).toBe(true);
  });
  it('seeHidden and seeInvisible for attacks only (7228): Mind Link lets the ally attack them, and not cast at them', () => {
    const link = rule('link', { mods: [{ q: 'seeInvisible', if: 'atk.attack' }, { q: 'seeHidden', if: 'atk.attack' }, { q: 'ignoreCover', v: 'all dark', if: 'atk.attack' }] });
    const hex = act('hex2', { target: [{ t: 'unit', who: 'enemy', range: 12 }], do: [{ op: 'damage', to: 't0', roll: '1', type: 'fire' }] });
    const t = put(['A....B'], { A: hero({ ap: 3, rules: [link, hex], ...items('wpn.shortbow') }, [0, 2, 0, 0]), B: foe({ ap: 0, cond: { invisible: true } }) }).start('A');
    expect([t.no('attack:0', 'B'), t.no(press(hex), 'B') !== null]).toEqual([null, true]);
  });
  it("noCover and e('from') (3232): no Cover from terrain while they fly", () => {
    const wing = rule('eagle', { mods: [{ q: 'noCover', if: "self.flying && e('from') == 'terrain'" }, { q: 'fly', v: 10 }] });
    const all = rule('bare', { mods: [{ q: 'noCover', if: "e('from') == 'terrain'" }] });
    expect([see(look('A..i.B', {}, { rules: [wing] }))[1], see(look('A..i.B', {}, { rules: [all] }))[1], see(look('A....B', {}, { rules: [all] }, { dark: true }))[1]]).toEqual([true, false, true]);
    const t = look('A..i.B', {}, { rules: [wing] });
    t.s.stack.push({ op: 'move', step: 1, v: { u: 1, mode: 'fly' } } as never);
    expect(see(t)[1]).toBe(false);
  });
  it("dim (13259, 14306): no LOS to or from the dark squares, light helps and Darkvision does not (R-224), and water stops LOS after 1\"", () => {
    const at = (z: One, a: One = {}, b: One = {}, x: One = {}): boolean => see(look('A......B', a, b, x).set((s) => { s.zones.push({ id: s.nextId++, name: 'Z', cells: [5, 6, 7, 8], own: -1, ...z } as never); }))[0];
    expect([at({ dark: 'plain', dim: 0 }), at({ dark: 'plain' })]).toEqual([false, true]);
    expect(at({ dark: 'plain', dim: 0 }, { rules: [rule('dv', { mods: [{ q: 'darkvision', v: 12 }] })] })).toBe(false);
    expect(at({ dark: 'plain', dim: 0 }, {}, { rules: [rule('lamp', { mods: [{ q: 'light', v: 3 }] })] })).toBe(true);
    expect([at({ dim: 1 }), at({ dim: 1 }, { rules: [rule('dv', { mods: [{ q: 'darkvision', v: 12 }] })] })]).toEqual([false, false]);
    const t = look('A......B', {}).set((s) => { s.zones.push({ id: s.nextId++, name: 'Z', cells: [5, 6, 7, 8], own: -1, dark: 'plain', dim: 0 } as never); });
    expect([losToSq(t.s, t.u('A'), 4), losToSq(t.s, t.u('A'), 6)]).toEqual([true, false]);
  });
  it("sight with the type 'dark' (12980): 2\" for who has no Light Source, unless Darkvision reaches farther", () => {
    const cave = 'sec.test.cave';
    C.addRule(cave, cave, { name: 'Ambient Darkness', mods: [{ q: 'sight', v: 2, type: 'dark', if: '!self.light' }] });
    const at = (row: string, rules: string[] = []): boolean => see(look(row, { rules }).set((s) => { s.global.push({ r: cave, id: s.nextId++, own: -1 }); }))[0];
    expect([at('A.B'), at('A...B'), at('A...B', [rule('lamp', { mods: [{ q: 'light', v: 3 }] })]), at('A...B', [rule('dv', { mods: [{ q: 'darkvision', v: 12 }] })]), at('A..............B', [rule('dv', { mods: [{ q: 'darkvision', v: 12 }] })])]).toEqual([true, false, true, true, false]);
  });
});

describe('what a condition, a Power, or an attack is, for whoever is kept from it', () => {
  it("condImmune and noProne with e('what'), e('ent'), and the weapon (4726, 4859)", () => {
    const wall = rule('pavise', { mods: [{ q: 'noProne', if: "(e('what') == 'attack' || e('what') == 'trip') && !atk.magical" }] });
    const anklet = rule('anklet', { mods: [{ q: 'condImmune', v: 'immobilized', if: "e('what') == 'terrain' || e('what') == 'weather'" }, { q: 'noProne', if: "e('what') == 'terrain' || e('what') == 'weather'" }] });
    const t = put(['A..B'], { A: hero({ rules: [wall] }), B: foe({ rules: [anklet] }) }), a = t.u('A'), b = t.u('B');
    expect([condBlocked(t.s, a, 'prone', 1, null, 'trait.heavy') !== null, condBlocked(t.s, a, 'prone', 1, null, 'pow.x') !== null]).toEqual([true, false]);
    expect([condBlocked(t.s, b, 'prone', -1, null, 'rule.2-9-5') !== null, condBlocked(t.s, b, 'immobilized', 0, null, 'trait.entangle') !== null, condBlocked(t.s, b, 'immobilized', -1, null, 'wea.x') !== null]).toEqual([true, false, true]);
    // Owner, D-156 and D-157: they may be tripped, to no effect.
    const u = put(['AB'], { A: hero({ rules: [wall] }), B: foe({ ap: 3, ...items('wpn.flail') }, [3, 0, 0, 0]) }).start('B');
    expect(u.no('trip:0', 'A', { opts: ['STR'] })).toBeNull();
    u.dice([20, 20], [20, 19]).act('trip:0', 'A', { opts: ['STR'] });
    expect(u.u('A').cond.some((c) => c.c === 'prone')).toBe(false);
  });
  it("condGained and e('ent') (4798): a target that the Entangle of the chain Immobilizes, and no other", () => {
    const chain = rule('chain', { on: [{ at: 'condGained', who: 'any', if: "cname == 'immobilized' && e('ent') == 'trait.entangle' && by == self && atk.weapon", do: [{ op: 'cond', to: 'tgt', c: 'burning' }] }] });
    const pin = act('pin', { do: [{ op: 'cond', to: 't0', c: 'immobilized' }] });
    const at = (): Table => put(['AB'], { A: hero({ ap: 3, rules: [chain, pin], ...items('wpn.hook-and-chain') }, [2, 4, 0, 0]), B: foe({ ap: 0 }) }).start('A');
    const state = (t: Table): boolean[] => [has(t, 'B', 'immobilized'), has(t, 'B', 'burning')];
    expect(state(at().dice([6, 2], [20, 15], [20, 15]).act('attack:0', 'B'))).toEqual([true, true]);
    expect(state(at().act(press(pin), 'B'))).toEqual([true, false]);
  });
  it('untargetable and noPower (4415): beneficial Powers and no others, from allies and from oneself', () => {
    const hollow = rule('hollow', { mods: [{ q: 'noPower', if: "!e('harmful')" }, { q: 'untargetable', if: "e('what') == 'power' && !e('harmful')" }] });
    C.addPower('pow.arcane.arcane-dart', { target: [{ t: 'unit', who: 'enemy' }], do: [{ op: 'damage', to: 't0', roll: '1d4', type: 'arcane' }] } as PowerSpec);
    const good = 'pow.divine.healing-touch';
    C.addPower(good, { target: [{ t: 'unit', who: 'allyOrSelf' }], harmful: false, do: [{ op: 'heal', to: 't0', roll: '1' }] } as unknown as PowerSpec);
    const two = ['pow.arcane.arcane-dart', good];
    const t = put(['A.C..B'], { A: hero({ ap: 3, nrg: 9, rules: [hollow], rec: { powers: two } }), C: hero({ ap: 3, nrg: 9, rec: { powers: two } }), B: foe({ rules: [hollow] }) });
    const a = put(['A.C..B'], { A: hero({ ap: 3, nrg: 9, rules: [hollow], rec: { powers: two } }), C: hero({ ap: 3, nrg: 9, rec: { powers: two } }), B: foe({ rules: [hollow] }) }).start('A');
    const l = (x: Table): string[] => legal.actions(x.s, x.s.ask!.u).filter((q) => q.id.startsWith('power:') && !q.no).map((q) => q.id.slice(6));
    expect(l(a)).toEqual(['pow.arcane.arcane-dart']);
    t.start('C');
    expect([t.no(`power:${good}`, 'A') !== null, t.no(`power:${good}`, 'C'), t.no('power:pow.arcane.arcane-dart', 'B')]).toEqual([true, null, null]);
  });
  it("noAttack and e('how') (6006): no melee attacks, and ranged ones as ever", () => {
    const turn = rule('turned', { mods: [{ q: 'noAttack', if: "e('how') == 'melee'" }] });
    const t = put(['AB...C'], { A: hero({ ap: 3, rules: [turn], ...items('wpn.throwing-knives') }, [0, 3, 0, 0]), B: foe(), C: foe() }).start('A');
    const l = legal.actions(t.s, 0).filter((x) => x.id.startsWith('attack:'));
    expect(l.map((x) => [x.id, !x.no]).filter((x) => x[1]).length).toBeGreaterThan(0);
    expect(l.filter((x) => !x.no).every((x) => /throw/i.test(x.id + x.label))).toBe(true);
    // No Reflex Attack either.
    const u = put(['AB....'], { A: hero({ ap: 3, rules: [turn], ...items('wpn.longsword') }, [3, 0, 0, 0]), B: foe({ ap: 3 }) }).start('B').say('react.reflex').move(3, 0);
    expect(u.asked.some((q) => q.point === 'react')).toBe(false);
  });
  it('a Boss is Immune to five conditions (10165), and an Elite is not', () => {
    const t = put(['A...O...G'], { A: hero(), O: { m: 'mon.the-last-colossus' }, G: { m: 'mon.goblin' } });
    const five = ['stunned', 'sleeping', 'immobilized', 'silenced', 'frightened'] as const;
    expect(five.map((c) => condBlocked(t.s, t.u('O'), c, 0) !== null)).toEqual([true, true, true, true, true]);
    expect(five.map((c) => condBlocked(t.s, t.u('G'), c, 0) !== null)).toEqual([false, false, false, false, false]);
    expect(condBlocked(t.s, t.u('O'), 'slowed', 0)).toBeNull();
  });
  it('the Casting Check against a stronger Monster (2.3, 7202, 6652): Disadvantage only when the Power would ask that Monster for a Check', () => {
    const dis = (o: Op[], m: string): string[] => {
      C.addPower('pow.arcane.arcane-dart', { target: [{ t: 'unit', who: 'enemy' }], do: o } as PowerSpec);
      const t = put(['A...O'], { A: hero({ ap: 3, nrg: 9, rec: { powers: ['pow.arcane.arcane-dart'] } }), O: { m, lvl: 9 } }).start('A').dice([20, 2], [20, 2]);
      try { t.act('power:pow.arcane.arcane-dart', 'O'); } catch { t.free(); }
      return last(t, 'A').dis;
    };
    const ask: Op = { op: 'check', who: 't0', ab: 'INT', fail: [{ op: 'cond', to: 'tgt', c: 'slowed' }] } as Op;
    expect(dis([ask], 'mon.goblin').length).toBe(1);
    expect(dis([{ ...ask, if: '!tgt.monster' } as Op], 'mon.goblin')).toEqual([]);
    const fracture: Op[] = [{ op: 'if', if: 'tgt.boss', then: [{ op: 'note', text: 'x' }], else: [ask] } as Op];
    expect([dis(fracture, 'mon.goblin').length, dis(fracture, 'mon.the-last-colossus')]).toEqual([1, []]);
  });
});

describe('equipment that does not count', () => {
  // Brigandine: STR Req 4, DEX Pen -3, and metal. Ring Shirt: STR Req 2, DEX Pen -2.
  const strong: Abs = [6, 3, 0, 0];

  it('gearOff (4420, 4436, 4273): hands, armour, and chest shield weapons', () => {
    const at = (v?: string): Table => put(['AB'], { A: hero({ ap: 3, rules: v ? [rule(`off.${v.replace(/ /g, '-')}`, { mods: [{ q: 'gearOff', v }] })] : [], rec: { items: [{ e: 'arm.brigandine', q: 1 }, { e: 'wpn.longsword', q: 1 }, { e: 'shd.targe', q: 1 }] } }, strong), B: foe() }).start('A');
    const g = (v?: string): [boolean, boolean, boolean] => { const t = at(v), x = gear(t.s, t.u('A')); return [!!x.chest, !!x.shield, legal.actions(t.s, 0).some((b) => b.id === 'attack:0' && !b.no)]; };
    expect([g(), g('hands'), g('armour'), g('chest shield weapons')]).toEqual([[true, true, true], [true, false, false], [false, false, true], [false, false, false]]);
    expect(gear(at('armour').s, at('armour').u('A')).dexPen).toBe(gear(at().s, at().u('A')).dexPen);
    expect(refused({ mods: [{ q: 'gearOff', v: 'boots' }] })).toMatch(/boots/);
    expect(refused({ mods: [{ q: 'gearOff', v: 'hands', if: 'self.acting' }] })).toMatch(/if/);
  });
  it("dexPen and e('str') (2258): Heavy Step takes 1 off the penalty of Chest armour with STR Req 4 or higher", () => {
    const r = rule('heavyStep', { mods: [{ q: 'dexPen', v: 1, if: "e('str') >= 4" }] });
    const pen = (e: string, on: boolean): number => { const t = put(['A..'], { A: hero({ rules: on ? [r] : [], rec: { items: [{ e, q: 1 }] } }, strong) }); return gear(t.s, t.u('A')).dexPen; };
    expect([pen('arm.brigandine', false), pen('arm.brigandine', true)]).toEqual([-3, -2]);
    expect([pen('arm.ring-shirt', false), pen('arm.ring-shirt', true)]).toEqual([-2, -2]);
  });
  it('self.metalChest (2619, 3772): Elven plate is metal for Bulwark, and does not stop a spell', () => {
    const t = put(['A..'], { A: hero({ rec: { items: [{ e: 'arm.brigandine', q: 1, qual: ['qual.a.elven'] }] } }, strong) }), g = gear(t.s, t.u('A'));
    expect([g.metalChest, g.castChest]).toEqual([true, false]);
    const u = put(['A..'], { A: hero({ rec: { items: [{ e: 'arm.brigandine', q: 1 }] } }, strong) }), h = gear(u.s, u.u('A'));
    expect([h.metalChest, h.castChest]).toEqual([true, true]);
  });
});

describe('clauses that the tests above leave out, by request', () => {
  const DART = 'pow.arcane.arcane-dart';
  const dart = (o: Op[], x: Partial<PowerSpec> = {}): string => { C.addPower(DART, { target: [{ t: 'unit', who: 'enemy' }], do: o, ...x } as PowerSpec); return `power:${DART}`; };
  const texts = (t: Table): string[] => (t.evs('note') as unknown as { k: string; text: string }[]).filter((e) => e.k === 'text').map((e) => e.text);
  const harm = (t: Table): { adv: string[]; dis: string[] } => t.evs('damage.roll').at(-1) as never;
  const bow: Abs = [0, 2, 0, 0];

  it('consumables.15 (4220): Disadvantage on attack damage rolls and on the Checks of harmful Powers and Special Abilities against the holder, and against nobody else', () => {
    const pom = rule('pomander', { aura: [{ r: 99, who: 'enemy', mods: [{ q: 'dmgDis', if: 'atk.attack && atk.at(own)' }, { q: 'checkDis', if: '(atk.power || atk.ability) && atk.harmful && atk.at(own)' }] }] });
    const hex = act('burn', { do: [{ op: 'check', who: 'self', ab: 'INT', pass: [{ op: 'damage', to: 't0', roll: '1', type: 'fire' }] }] });
    const cast = dart([{ op: 'damage', to: 't0', roll: '1d4', type: 'arcane' }]);
    const t = (): Table => put(['A..B', '....', '....', 'C...'], { A: hero({ ap: 6, nrg: 9, rules: [hex], rec: { powers: [DART], items: [{ e: 'wpn.shortbow', q: 1 }] } }, bow), B: foe({ ap: 0, hp: 40, rules: [pom] }), C: foe({ ap: 0, hp: 40 }) }).start('A');
    expect(['B', 'C'].map((k) => mode(t().act(cast, k), 'A'))).toEqual(['dis', 'normal']);
    expect(['B', 'C'].map((k) => mode(t().act(press(hex), k), 'A'))).toEqual(['dis', 'normal']);
    // The forecast knows it: 9 of 20 faces, twice.
    expect(['B', 'C'].map((k) => { const x = t(); return preview(x.s, 0, x.decl(cast, [k])).check; })).toEqual([81 / 400, 180 / 400]);
    expect(['B', 'C'].map((k) => harm(t().act('attack:0', k)).dis)).toEqual([['pomander'], []]);
  });
  it("classes.5 and gear.31 (4.3): actionDone for a Trip, a Spot, an Interact of every sort, Stand, Reload, and Douse, with e('ok')", () => {
    const all = ['trip', 'spot', 'interact', 'stand', 'reload', 'douse', 'item'];
    const ear = rule('ear', { on: all.flatMap((k) => [0, 1].map((ok) => ({ at: 'actionDone' as const, if: `e('kind') == '${k}' && e('ok') == ${ok}`, do: [{ op: 'note', text: `${k} ${ok}` } as Op] }))) });
    const at = (rows: string[], a: One, b: One = foe(), more: Record<string, One> = {}): Table => put(rows, { A: hero({ ap: 6, rules: [ear], ...a }, [0, 3, 0, 0]), B: b, ...more }).start('A');
    const trip = (n: number): string[] => texts(at(['AB'], {}).dice([20, n], [20, n]).act('trip:-1', 'B', { opts: ['STR'] }));
    const spot = (n: number): string[] => texts(at(['A..i.B'], {}, foe({ hidden: true })).dice([20, n], [20, n]).act('spot', 'B'));
    expect([trip(18), trip(2), spot(18), spot(2)]).toEqual([['trip 1'], ['trip 0'], ['spot 1'], ['spot 0']]);
    expect(texts(at(['A...B'], { cond: { prone: true } }).act('stand'))).toEqual(['stand 1']);
    expect(texts(at(['A...B'], { cond: { burning: 2 } }).act('douse'))).toEqual(['douse 1']);
    expect(texts(at(['A....B'], items('wpn.hand-crossbow')).act('attack:0', 'B').act('reload:0'))).toEqual(['reload 1']);
    // Waking an ally, Bandages, and a change of gear are Interacts (4.3.1).
    const help = at(['AC..B'], items('gear.bandages', 'wpn.dagger'), foe(), { C: hero({ cond: { sleeping: true } }) }).act('wake', 'C');
    expect(texts(help)).toEqual(['interact 1']);
    const cut = (n: number): string[] => { const t = at(['AC..B'], items('gear.bandages'), foe(), { C: hero() }).set((s) => { (s.units[2].x ??= {}).artery = 1; }).dice([20, n]); return texts(t.act(legal.actions(t.s, 0).find((x) => x.id.startsWith('bandage'))!.id, 'C')); };
    expect([cut(18), cut(2)]).toEqual([['interact 1'], ['interact 0']]);
  });
  it('heroes.37 (2201, 9.4): a Hidden Hero whose Hide distance is 0" in Cover does not wake a Resting group 2" away, and the preview knows it', () => {
    const smug = rule('smug2', { mods: [{ q: 'hideDist', v: 0, if: 'cover(self, by)' }] });
    const at = (rules: string[]): Table => put(['A..iM', '.....'], { A: hero({ ap: 3, hidden: true, rules }), M: { m: 'mon.goblin', asleep: true } }).start('A');
    const wakes = (t: Table): [number, boolean] => { const p = legal.path(t.s, 0, 'walk', t.sq(2, 0))!; return [p.wakes.length, t.move(2, 0).s.groups[0].awake]; };
    expect([wakes(at([smug])), wakes(at([]))]).toEqual([[0, false], [1, true]]);
  });
  it('monsters.8 (8436, 1899, 1900): noHiddenAdv takes the benefit from Powers and Special Abilities as well', () => {
    const maze = rule('maze2', { mods: [{ q: 'noHiddenAdv' }] });
    const own = act('own', { do: [{ op: 'check', who: 'self', ab: 'INT', pass: [{ op: 'cond', to: 't0', c: 'slowed' }] }], harmful: true } as never), theirs = act('theirs', { do: [{ op: 'check', who: 't0', ab: 'INT', fail: [{ op: 'cond', to: 'tgt', c: 'slowed' }] }] });
    const at = (rules: string[]): Table => put(['A..i.B'], { A: hero({ ap: 6, nrg: 9, hidden: true, rules: [own, theirs], rec: { powers: [DART] } }), B: foe({ ap: 0, hp: 40, rules }) }).start('A');
    const cast = dart([{ op: 'cond', to: 't0', c: 'slowed' }]);
    const three = (rules: string[]): string[][] => [last(at(rules).act(press(own), 'B'), 'A').adv, last(at(rules).act(press(theirs), 'B'), 'B').dis, last(at(rules).act(cast, 'B'), 'A').adv];
    expect(three([])).toEqual([['Hidden'], ['Hidden'], ['Hidden']]);
    expect(three([maze])).toEqual([[], [], []]);
  });
  it('consumables.25 (4302): whom Tremorsense detects gains no benefit from Hidden, which noHiddenAdv says beside the sense, and who is farther away does', () => {
    const feel = rule('tremor3', { mods: [{ q: 'perception', v: 14, type: 'sense' }, { q: 'noHiddenAdv', if: 'dist(self, tgt) <= 14' }] });
    const adv = (row: string): string[] => harm(put([row], { A: hero({ ap: 3, hidden: true, ...items('wpn.longbow') }, [2, 3, 0, 0]), B: foe({ ap: 0, rules: [feel] }) }).start('A').act('attack:0', 'B')).adv;
    expect([adv('A.i.......B'), adv('A.i............B')]).toEqual([[], ['Hidden']]);
  });
  it("gear.13 (4859): no Prone from a Push into somebody or from a fall, which e('how') and e('what') tell, and still from a blow", () => {
    const anklet = rule('anklet2', { mods: ['condImmune', 'noProne'].map((q) => ({ q, ...(q === 'condImmune' ? { v: 'immobilized' } : {}), if: "e('how') != '' || e('what') == 'terrain' || e('what') == 'weather' || e('what') == 'fall'" }) as never) });
    const shove = act('shove', { do: [{ op: 'push', to: 't0', d: 2, collide: [{ op: 'cond', to: 'tgt', c: 'prone' }, { op: 'cond', to: 'tgt', c: 'immobilized' }] }] }), floor = act('floor', { do: [{ op: 'cond', to: 't0', c: 'prone' }, { op: 'cond', to: 't0', c: 'immobilized' }] });
    const at = (row: string, rules: string[], r: string): string[] => put([row, '#####'], { A: hero({ ap: 3, rules: [shove, floor] }), B: foe({ hp: 40, rules }), C: foe({ hp: 40 }) }).start('A').act(press(r), 'B').u('B').cond.map((c) => c.c).sort();
    expect([at('AB#C', [], shove), at('AB#C', [anklet], shove), at('AB#C', [anklet], floor)]).toEqual([['immobilized', 'prone'], [], ['immobilized', 'prone']]);
    // Over the edge of a pit.
    const pit = (rules: string[]): boolean => has(put(['ABooC', '#####'], { A: hero({ ap: 3, rules: [shove] }), B: foe({ hp: 40, rules }), C: foe() }).start('A').act(press(shove), 'B'), 'B', 'prone');
    expect([pit([]), pit([anklet])]).toEqual([true, false]);
  });
  it("gear.14 (3585, 3624): the Check of Entangle belongs to the weapon: its own rule and its Masterwork count, and a rule of the other weapon does not", () => {
    C.addRule('wpn.hook-and-chain', 'wpn.hook-and-chain', { name: 'Hook-and-Chain', mods: [{ q: 'check', v: 2, if: "against == 'entangle'" }] });
    C.addRule('wpn.dagger', 'wpn.dagger', { name: 'Dagger', mods: [{ q: 'check', v: 5 }] });
    const at = (qual: string[]): Table => put(['AB'], { A: hero({ ap: 3, ...items({ e: 'wpn.hook-and-chain', qual }, 'wpn.dagger') }, [2, 4, 0, 0]), B: foe({ ap: 0, hp: 40 }) }).start('A');
    const t = at([]).dice([6, 2], [20, 9], [20, 8]).act('attack:0', 'B');
    expect([last(t).why, last(t).dis, plus(t), last(t).ok]).toEqual(['Entangle', ['Entangle'], 4 + 2, true]);
    const u = at(['qual.w.masterwork']).dice([6, 2], [20, 1], [20, 9], [20, 15]).act('attack:0', 'B');
    expect([u.left, last(u).nat, last(u).ok]).toEqual([0, 15, true]);
    for (const w of ['wpn.hook-and-chain', 'wpn.dagger']) C.addRule(w, w, { name: C.name(w) });
  });
  it('heroes.0 and classes.23 (2289, 3073): a forced attack and a steered target are a `choice`, in a program and in a rule that it grants', () => {
    const mind = rule('ironMind', { mods: [{ q: 'checkAdv', if: "resists('choice')" }] });
    const at = (fail: Op[]): string => { const r = act('steer', { do: [{ op: 'check', who: 't0', ab: 'SPI', fail }] }); return mode(put(['AC.B'], { A: hero({ ap: 3, rules: [mind] }), B: foe({ ap: 3, rules: [r] }), C: hero() }).start('B').act(press(r), 'A'), 'A'); };
    expect(at([{ op: 'attack', who: 'tgt', at: 'nearest(allies(tgt))' }])).toBe('adv');
    expect(at([{ op: 'grant', to: 'tgt', rule: { name: 'Taunted', mods: [{ q: 'priority', v: 1, if: 'same(tgt, own)' }] } }])).toBe('adv');
    expect(at([{ op: 'grant', to: 'tgt', rule: { name: 'Marked', mods: [{ q: 'defAdv' }] } }])).toBe('normal');
  });
  it('gear.0 (4957): the forecast of the player shows the chance against 16', () => {
    // With SPI 0, 5 of 20 faces are 16 or more. An Interact shows its chance before anybody presses it.
    const show = (tn?: number): number | undefined => { const r = act(`gate${tn ?? 12}`, { target: [], interact: true, do: [{ op: 'check', who: 'self', ab: 'SPI', ...(tn ? { tn } : {}) } as Op] }), t = put(['A'], { A: hero({ ap: 3, rules: [r] }) }).start('A'); return preview(t.s, 0, t.decl(press(r))).check; };
    expect([show(16), show(14), show()]).toEqual([5 / 20, 7 / 20, 9 / 20]);
  });
  it('classes.24 (2913, 2915): Interact Checks and Terrain Checks on Natural ground, and Interact Checks about the tracks of a Beast', () => {
    const craft = rule('fieldcraft', { mods: [{ q: 'checkAdv', if: "terrain(self, 'natural') && (kind == 'interact' || (kind == 'climb' || kind == 'jump' || kind == 'terrain' || kind == 'slip') && (ab == 'DEX' || ab == 'INT'))" }] });
    const hunter = rule('hunter', { mods: [{ q: 'checkAdv', if: "kind == 'interact' && about('track') && (about('beast') || about('monster'))" }] });
    const look = (name: string, about?: string): string => act(name, { target: [], interact: true, do: [{ op: 'check', who: 'self', ab: 'INT', ...(about ? { about } : {}) } as Op] });
    const spoor = look('spoor', 'track beast'), trail = look('trail', 'track'), stone = look('stone'), ponder = act('ponder2', { target: [], do: [{ op: 'check', who: 'self', ab: 'INT' }] });
    const at = (rules: string[], r: string, row = 'A..'): string => mode(put([row], { A: hero({ ap: 3, rules: [...rules, r] }) }).start('A').act(press(r)));
    expect([at([hunter], spoor), at([hunter], trail), at([hunter], stone)]).toEqual(['adv', 'normal', 'normal']);
    // A Hero stands on Natural ground after one step.
    const wild = (r: string): string => mode(put(['An.'], { A: hero({ ap: 3, rules: [craft, r] }) }).start('A').move(1, 0).act(press(r)));
    expect([wild(stone), wild(ponder), at([craft], stone)]).toEqual(['adv', 'normal', 'normal']);
  });
  it('monsters.32 (7977): Lurk makes a Monster Hidden where 4.3.2 lets them, and they go on with their activation', () => {
    C.addRule('mon.bugbear.lurk', 'mon.bugbear.lurk', { name: 'Lurk', acts: [{ id: 'step', name: 'Lurk', cost: {}, if: 'canHide(self)', do: [{ op: 'hide', who: 'self' }] }] });
    const at = (row: string): [boolean, boolean] => { const t = put([row], { A: hero({ ap: 0, hp: 60 }), M: { m: 'mon.bugbear' } }).start('M'); return [t.evs('cond').some((e) => e.c === 'hidden' && e.u === t.id('M')), t.evs('move').length + t.evs('attack').length > 0]; };
    expect([at('A...iM'), at('A....M'), at('AiM')]).toEqual([[true, true], [false, true], [false, true]]);
  });
  it("consumables.12 (4436): gearOff `armour wards` takes away armour, shields, and the protection of Powers, and leaves that of anything else", () => {
    C.addRule('pow.arcane.arcane-dart#ward', 'pow.arcane.arcane-dart', { name: 'Ward', mods: [{ q: 'av', v: 2 }, { q: 'reduce', v: 1 }, { q: 'resist', v: 'piercing' }], on: [{ at: 'incoming', do: [{ op: 'mitigate', n: 1 }] }] });
    C.addRule('pow.arcane.arcane-dart#curse', 'pow.arcane.arcane-dart', { name: 'Curse', mods: [{ q: 'av', v: -1 }] });
    const venom = rule('widow', { mods: [{ q: 'gearOff', v: 'armour wards' }] }), stone = rule('stoneSkin', { mods: [{ q: 'av', v: 2 }] });
    const shot = (rules: string[]): number => { const t = put(['A...B'], { A: hero({ ap: 3, ...items('wpn.shortbow') }, bow), B: foe({ ap: 0, hp: 40, rules }) }).start('A').dice([6, 5]).act('attack:0', 'B'); return lost(t, 'B'); };
    // 1d6 and DEX 2: 7 piercing damage. AV 2, the reduction of 1, half, and 1 more at the end.
    expect([shot([]), shot(['pow.arcane.arcane-dart#ward']), shot([venom, 'pow.arcane.arcane-dart#ward']), shot([venom])]).toEqual([7, 1, 7, 7]);
    // A trait still protects, and the curse of a Power is no protection.
    expect([shot([venom, stone]), shot([venom, stone, 'pow.arcane.arcane-dart#curse'])]).toEqual([5, 6]);
    expect(refused({ mods: [{ q: 'gearOff', v: 'ward' }] })).toMatch(/ward/);
  });
  it("consumables.8 (4415): untargetable knows an item and an ability from a Power by e('what'), and heroes.25: checkCrit knows the Power", () => {
    const closed = (w: string): string => rule(`closed-${w}`, { mods: [{ q: 'untargetable', if: `e('what') == '${w}' && !e('harmful')` }] });
    const aid = 'tal.vc.aid';
    C.addRule(aid, aid, { name: 'Aid', acts: [{ id: 'use', name: 'Aid', cost: { ap: 1 }, target: [{ t: 'unit', who: 'allyOrSelf', range: 6 }], do: [{ op: 'heal', to: 't0', roll: '1' }] }] });
    const no = (w: string): boolean => put(['A.C'], { A: hero({ ap: 3, rules: [aid] }), C: hero({ rules: [closed(w)] }) }).start('A').no(press(aid), 'C') !== null;
    expect([no('ability'), no('power'), no('item')]).toEqual([true, false, false]);
    const cast = dart([{ op: 'damage', to: 't0', roll: '1d4', type: 'arcane' }]);
    const joy = rule('joy', { on: [{ at: 'checkCrit', if: "kind == 'cast' && e('trad') == 'arcane' && e('nat') == 20 && !e('rx')", do: [{ op: 'thp', to: 'self', n: 3 }] }] });
    const at = (n: number): number => put(['A..B'], { A: hero({ ap: 3, nrg: 5, rules: [joy], rec: { powers: [DART] } }), B: foe({ hp: 40 }) }).start('A').dice([20, n], [4, 2], [4, 2]).act(cast, 'B').u('A').thp;
    expect([at(20), at(15)]).toEqual([3, 0]);
  });
});
