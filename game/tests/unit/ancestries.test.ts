// Ancestries, their traits, and the Human Trinkets (6.7 to 6.9). Expected numbers are worked out from the text of the entries.
import { beforeAll, describe, expect, it } from 'vitest';
import { C, legal, ready, table, type Db, type Table } from '../kit.ts';
import type { ActSpec, Op, RuleSpec } from '../../src/engine/types.ts';
import { heldItems } from '../../src/engine/actors.ts';
import { abilityMod, hideDistance } from '../../src/engine/unit.ts';
import { stand } from '../../src/engine/setup.ts';
import { darkAt, darkMap, view } from '../../src/engine/space.ts';
import { primaryOf } from '../../src/monsters/index.ts';
import { addObj } from '../../src/scenarios/objects.ts';
import { Camp } from '../../src/campaign/bench.ts';
import { check, fallback, newCampaign, openCampaign } from '../../src/campaign/index.ts';
import { ware } from '../../src/scenarios/treasure.ts';
import { draft, roll, traitPicks } from '../../src/setup/create.ts';
import { printed, record } from '../../src/setup/heroes.ts';
import { checkParty } from '../../src/setup/party.ts';

let db: Db;
const BOLT = 'pow.arcane.arcane-bolt', ARMOUR = 'pow.arcane.mage-armour';
beforeAll(async () => {
  db = await ready('ancestries');
  // Until the Arcane Spells land: 5501 and 5599, as far as these tests need them.
  if (!C.powers.has(BOLT)) C.addPower(BOLT, { target: [{ t: 'unit', who: 'enemy', range: 20 }], do: [{ op: 'damage', to: 't0', roll: "(n('n', 1))d(n('d', 12)) + INT", type: 'lightning' }], emp: [{ nrg: 1, set: { n: 2, d: 8 } }] } as never);
  if (!C.powers.has(ARMOUR)) C.addPower(ARMOUR, { do: [{ op: 'grant', to: 'self', rule: { name: 'Mage Armour', mods: [{ q: 'av', v: 2 }] } }] } as never);
});

type One = Record<string, unknown>;
type Abs = [number, number, number, number];
const ID = 'fx.test-ancestries.';
let n = 0;
const rule = (name: string, spec: RuleSpec): string => { const id = `${ID}${name}${n++}`; C.addRule(id, id, { name, ...spec }); return id; };
/** A Hero of an ancestry with nothing else: 20 HP and Speed 5", unless `x` says otherwise. */
const of = (anc: string, x: One = {}, ab: Abs = [0, 0, 0, 0]): One => ({ plain: ab, ap: 3, ...x, rec: { anc: `anc.${anc}`, ...(x.rec as object | undefined) } });
const hero = (x: One = {}, ab: Abs = [0, 0, 0, 0]): One => ({ plain: ab, ap: 3, ...x });
const foe = (x: One = {}, ab: Abs = [0, 0, 0, 0]): One => hero({ side: 1, ap: 0, ...x }, ab);
const has1 = (...l: (string | One)[]): One => ({ items: l.map((e) => (typeof e === 'string' ? { e, q: 1 } : { q: 1, ...e })) });
const gearOf = (...l: (string | One)[]): One => ({ rec: has1(...l) });
const put = (rows: string[], who: Record<string, One>, x: One = {}): Table => table({ rows, who, ...x } as never);
const lost = (t: Table, who: string): number => t.u(who).hpMax - t.u(who).hp;
const has = (t: Table, who: string, c: string): boolean => t.u(who).cond.some((x) => x.c === c);
const at = (t: Table, who: string): [number, number] => { const { sq } = t.u(who), w = t.s.map.w; return [sq % w, (sq / w) | 0]; };
type Rolled = { u: number; kind: string; ab: string; adv: string[]; dis: string[]; ok: boolean; nat: number; total: number };
const last = (t: Table, who: string): Rolled => (t.evs('check') as unknown as Rolled[]).filter((e) => e.u === t.id(who)).at(-1)!;
const mode = (t: Table, who = 'A'): string => { const c = last(t, who); return c.adv.length && !c.dis.length ? 'adv' : c.dis.length && !c.adv.length ? 'dis' : 'plain'; };
const dmgRoll = (t: Table): { adv: string[]; dis: string[] } => t.evs('damage.roll').at(-1) as never;
/** `who` uses an ability with this program, at `tgt` if one is named. */
const cause = (t: Table, who: string, doing: Op[], tgt?: string, x: Partial<ActSpec> = {}): Table => {
  const r = rule('Trial', { acts: [{ id: 'go', cost: { ap: 1 }, ...(tgt ? { target: [{ t: 'unit' as const, who: 'any' as const, range: 20 }] } : {}), do: doing, ...x }] });
  t.set((s) => { const u = s.units[t.id(who)]; u.rules.push({ r, id: s.nextId++, own: -1 }); u.ap = 3; });
  if (t.s.ask?.point !== 'act') t.start(who);
  return t.act(`ability:${r}#act.go`, ...(tgt ? [tgt] : []));
};
/** Is the button there, and may it be used? */
const offered = (t: Table, id: string): boolean => { const b = button(t, id); return !!b && !b.no; };
const button = (t: Table, id: string): { no?: string } | undefined => legal.actions(t.s, t.s.ask!.u).find((b) => b.id === id);
const USE = (i = 0): string => `item:${i}`;
const cond = (c: string): Op[] => [{ op: 'cond', to: 'tgt', c: c as 'prone' }];
/** The target rolls this Check against what `fail` would do to it. */
const resist = (ab: 'STR' | 'DEX' | 'INT' | 'SPI', fail: Op[], against?: string): Op[] => [{ op: 'check', who: 'tgt', ab, fail, ...(against ? { against } : {}) }];
/** How A, of this ancestry, rolls a Check that an ability of B calls for. */
const rolls = (a: One, ops: Op[]): string => mode(cause(put(['A..B....'], { A: a, B: foe() }), 'B', ops, 'A'));
const picks = (p: Record<string, string>): One => ({ rec: { picks: p } });
const statline = (anc: string): [number[], number, number, number, number, number] => {
  const c = { id: 'x', name: 'x', bg: 'bg.soldier', cls: 'cls.fighter', talents: [], powers: [], items: [] }, r = record(db, { ...c, anc: `anc.${anc}` } as never), h = record(db, { ...c, anc: 'anc.human' } as never), t = put(['A'], { A: { plain: [0, 0, 0, 0], rec: { ...r, fixed: undefined } } });
  const u = t.u('A');
  // Everything else about the two is the same, so the difference is that of the ancestries. A Human has 0, 0, 0, 0, HP 8, and Luck 2.
  return [r.ab.map((x, i) => x - h.ab[i]), r.hpMax - h.hpMax + 8, u.sz, u.spd / 2, r.luckMax - h.luckMax + 2, (C.rules.get(`anc.${anc}`)?.mods.darkvision?.[0]?.raw as number | undefined) ?? 0];
};

/* ----------------------------------------------------------- common traits */

describe('common traits (6.8)', () => {
  it('rule.6-8 (2191): the traits are named on the ancestries, and work from there', () => {
    const t = put(['A'], { A: of('halfling') });
    expect(t.u('A').rules.map((r) => r.r)).toEqual(expect.arrayContaining(['rule.6-8.small', 'rule.6-8.naturally-stealthy']));
    expect(put(['A'], { A: of('elf') }).u('A').rules.map((r) => r.r)).toContain('rule.6-8.fey-ancestry');
  });
  const GROW: Op[] = [{ op: 'grant', to: 'self', rule: { name: 'Growth', mods: [{ q: 'size', v: 1 }] }, until: 'roundEnd' }];
  const SMALL = (anc: string) => (): void => {
    const t = put(['.A.....'], { A: of(anc, gearOf('wpn.halberd'), [5, 5, 0, 0]) });
    expect(t.u('A').sz).toBe(0);
    expect(t.u('A').weapons).toHaveLength(0);
    const path = (u: One, grow = false): boolean => {
      const z = put(['ABB....', '#BB....', '#######'], { A: u, B: foe() }).set((s) => { s.units[1].sz = 2; });
      if (grow) cause(z, 'A', GROW); else z.start('A');
      return !!legal.path(z.s, z.id('A'), 'walk', z.sq(3, 0));
    };
    expect(path(of(anc))).toBe(true);
    expect(path(of('human'))).toBe(false);
    expect(path(of(anc), true)).toBe(false);
    // The space of the Large enemy is no place to stop.
    expect(legal.path(put(['ABB....', '#BB....', '#######'], { A: of(anc), B: foe() }).set((s) => { s.units[1].sz = 2; }).start('A').s, 0, 'walk', 1)).toBeNull();
  };
  it('rule.6-8.small (2193): Sz S moves through a Large enemy, cannot hold Heavy equipment, and loses this with another Size', SMALL('halfling'));
  it('anc.halfling.small (2240): Sz S moves through a Large enemy, cannot hold Heavy equipment, and loses this with another Size', SMALL('halfling'));
  it('anc.gnome.small (2288): Sz S moves through a Large enemy, cannot hold Heavy equipment, and loses this with another Size', SMALL('gnome'));
  it('anc.goblin.small (2304): Sz S moves through a Large enemy, cannot hold Heavy equipment, and loses this with another Size', SMALL('goblin'));
  it('anc.ratkin.small (2337): Sz S moves through a Large enemy, cannot hold Heavy equipment, and loses this with another Size', SMALL('ratkin'));
  it('rule.6-8.small (2193): an effect that changes the Size takes Small away, and it comes back with Sz S', () => {
    const t = cause(put(['A......'], { A: of('gnome') }), 'A', GROW);
    expect(t.u('A').sz).toBe(1);
    expect(t.end().round().u('A').sz).toBe(0);
  });

  const cover = (anc: string, inches: number, magic = false): boolean => {
    const row = `A${'.'.repeat(inches - 1)}B`, t = put([row], { A: of(anc), B: foe() }, { dark: true });
    if (magic) t.set((s) => { s.zones.push({ id: s.nextId++, name: 'Murk', cells: [inches], own: -1, dark: 'magical' } as never); });
    expect(view(t.s, t.u('A'), t.u('B')).ok).toBe(true);
    return view(t.s, t.u('A'), t.u('B')).cover;
  };
  it('rule.6-8.darkvision (2195): no Cover from Darkness within 12", but from 13" on, and in Magical Darkness', () => {
    for (const a of ['dwarf', 'gnome', 'orc', 'ratkin', 'demonborn']) expect([cover(a, 12), cover(a, 13), cover(a, 8, true)], a).toEqual([false, true, true]);
    expect(cover('human', 8)).toBe(true);
    // It makes no Light, and other Cover stays.
    expect(darkAt(put(['A.......B'], { A: of('dwarf'), B: foe() }, { dark: true }).s, 0)).toBe(1);
    const t = put(['A......cB'], { A: of('dwarf'), B: foe() }, { dark: true }).set((s) => { s.map = { ...s.map, type: s.map.type.slice() }; });
    expect(view(t.s, t.u('A'), t.u('B')).ok && !view(t.s, t.u('A'), t.u('B')).cover).toBe(false);
  });
  it('rule.6-8.superior-darkvision (2197): the same within 18", and Magical Darkness stops it too', () => {
    expect([cover('deep-elf', 18), cover('deep-elf', 19), cover('deep-elf', 8, true)]).toEqual([false, true, true]);
  });
  const FEY = () => (): void => {
    const t = cause(put(['A..B....'], { A: of('elf'), B: foe() }), 'B', [...cond('sleeping'), ...cond('weakened')], 'A');
    expect([has(t, 'A', 'sleeping'), has(t, 'A', 'weakened')]).toEqual([false, true]);
    expect(rolls(of('elf'), resist('SPI', cond('frightened')))).toBe('adv');
    expect(rolls(of('elf'), resist('STR', cond('frightened')))).toBe('adv');
    expect(rolls(of('elf'), resist('SPI', cond('weakened')))).toBe('plain');
  };
  it('rule.6-8.fey-ancestry (2199): Immune to Sleeping, Advantage against Frightened, and against nothing else', FEY());
  it('anc.elf.fey-ancestry (2272): Immune to Sleeping, Advantage against Frightened, and against nothing else', FEY());
  const STEALTH = () => (): void => {
    // Cover Terrain in one's own square is Cover (2.8.4). Hide distance is 2" without a rule.
    const t = put(['A.B.....'], { A: of('halfling'), B: foe() });
    expect(hideDistance(t.s, t.u('A'), t.u('B'))).toBe(2);
    const c = (anc: string): Table => put(['cc.B....'], { A: of(anc), B: foe() }).set((s) => { stand(s, s.units[0], 1); });
    expect(hideDistance(c('halfling').s, c('halfling').u('A'), c('halfling').u('B'))).toBe(0);
    expect(hideDistance(c('human').s, c('human').u('A'), c('human').u('B'))).toBe(2);
    // Within 2" of the enemy, the Halfling may Hide, and a Human may not.
    expect(c('halfling').start('A').no('hide')).toBeNull();
    expect(c('human').start('A').no('hide')).not.toBeNull();
    // Another enemy, without Cover between them, still counts with 2".
    const two = put(['cc.B....', '.C......'], { A: of('halfling'), B: foe(), C: foe() }).set((s) => { stand(s, s.units[0], 1); });
    expect(two.start('A').no('hide')).not.toBeNull();
  };
  it('rule.6-8.naturally-stealthy (2201): Hide distance 0" only from an enemy against whom there is Cover', STEALTH());
  it('anc.halfling.naturally-stealthy (2241): Hide distance 0" only from an enemy against whom there is Cover', STEALTH());
  const SUN = () => (): void => {
    const shot = (anc: string, dark: boolean, w = 'wpn.shortbow', row = 'A...B...'): string[] => dmgRoll(put([row], { A: of(anc, gearOf(w), [3, 3, 0, 0]), B: foe() }, { dark }).start('A').act('attack:0', 'B')).dis;
    expect(shot('deep-elf', false)).toEqual(['Sunlight Sensitivity']);
    expect(shot('deep-elf', true)).not.toContain('Sunlight Sensitivity');
    expect(shot('human', false)).toEqual([]);
    expect(shot('deep-elf', false, 'wpn.longsword', 'AB......')).toEqual([]);
    const look = (ab: 'INT' | 'SPI', about: string | undefined, dark = false): string => mode(cause(put(['A.......'], { A: of('deep-elf') }, { dark }), 'A', [{ op: 'check', who: 'self', ab, ...(about ? { about } : {}) }]));
    expect([look('INT', 'sight'), look('INT', undefined), look('SPI', 'sight'), look('INT', 'sight', true)]).toEqual(['dis', 'plain', 'plain', 'plain']);
  };
  it('rule.6-8.sunlight-sensitivity (2203): Disadvantage on ranged attack damage and on INT Checks of sight, in Light only', SUN());
  it('anc.deep-elf.sunlight-sensitivity (2354): Disadvantage on ranged attack damage and on INT Checks of sight, in Light only', SUN());
  const hurt = (a: One, type: string, dmg = '7'): number => lost(cause(put(['A..B....'], { A: a, B: foe() }), 'B', [{ op: 'damage', to: 'tgt', roll: dmg, type: type as 'fire' }], 'A'), 'A');
  const FIRE = () => (): void => {
    // 5.4.4: half, rounded down.
    expect([hurt(of('demonborn'), 'fire'), hurt(of('demonborn'), 'ice'), hurt(of('human'), 'fire')]).toEqual([3, 7, 7]);
  };
  it('rule.6-8.infernal-resistance (2205): Resistant to fire, and to nothing else', FIRE());
  it('anc.demonborn.infernal-resistance (2370): Resistant to fire, and to nothing else', FIRE());

  /* -------------------------------------------------------- ancestry traits */

  it('anc.drakeblood.draconic-resistance (2388): Resistant to the chosen type alone', () => {
    const d = (p: string): One => of('drakeblood', picks({ 'anc.drakeblood.draconic-resistance': p }));
    for (const p of ['acid', 'fire', 'ice', 'lightning', 'poison']) expect([hurt(d(p), p), hurt(d(p), p === 'ice' ? 'fire' : 'ice')], p).toEqual([3, 7]);
    expect(traitPicks(db, 'anc.drakeblood').find((q) => q.id === 'anc.drakeblood.draconic-resistance')!.options.map((o) => o.id)).toEqual(['acid', 'fire', 'ice', 'lightning', 'poison']);
  });
  it('anc.dwarf.dwarven-resilience (2257): Advantage on Checks against poison, and 1 poison damage less', () => {
    expect([hurt(of('dwarf'), 'poison'), hurt(of('dwarf'), 'acid'), hurt(of('dwarf'), 'poison', '1')]).toEqual([6, 7, 0]);
    expect(rolls(of('dwarf'), resist('STR', cond('poisoned')))).toBe('adv');
    expect(rolls(of('dwarf'), resist('STR', [{ op: 'damage', to: 'tgt', roll: '3', type: 'poison' }]))).toBe('adv');
    expect(rolls(of('dwarf'), resist('STR', cond('prone')))).toBe('plain');
  });
  it('anc.dwarf.heavy-step (2258): DEX Pen 1 smaller from STR Req 4 on, never above 0, and not with lighter armour', () => {
    // Brigandine: STR Req 4, DEX Pen -3. Steel Scale: STR Req 3, DEX Pen -4. Splinted Mail: STR Req 5, DEX Pen -5.
    const dex = (anc: string, a: string): number => { const t = put(['A'], { A: of(anc, gearOf(a), [6, 5, 0, 0]) }); return abilityMod(t.s, t.u('A'), 'DEX'); };
    expect([dex('human', 'arm.brigandine'), dex('dwarf', 'arm.brigandine')]).toEqual([2, 3]);
    expect([dex('human', 'arm.steel-scale'), dex('dwarf', 'arm.steel-scale')]).toEqual([1, 1]);
    expect(dex('dwarf', 'arm.splinted-mail')).toBe(1);
  });
  it('anc.halfling.brave-heart (2242): Immune to Frightened', () => {
    const t = cause(put(['A..B....'], { A: of('halfling'), B: foe() }), 'B', [...cond('frightened'), ...cond('weakened')], 'A');
    expect([has(t, 'A', 'frightened'), has(t, 'A', 'weakened')]).toEqual([false, true]);
  });
  it('anc.gnome.gnome-cunning (2289): INT and SPI Checks against an enemy effect that blinds, frightens, puts to sleep, weakens, or forces', () => {
    for (const c of ['blinded', 'frightened', 'sleeping', 'weakened']) expect(rolls(of('gnome'), resist('SPI', cond(c))), c).toBe('adv');
    expect(rolls(of('gnome'), resist('INT', cond('blinded')))).toBe('adv');
    expect(rolls(of('gnome'), resist('INT', [{ op: 'push', to: 'tgt', d: 2 }]))).toBe('adv');
    expect(rolls(of('gnome'), resist('SPI', [], 'choice'))).toBe('adv');
    expect(rolls(of('gnome'), resist('DEX', cond('blinded')))).toBe('plain');
    expect(rolls(of('gnome'), resist('SPI', cond('poisoned')))).toBe('plain');
    // An ally's effect is not an enemy effect.
    expect(mode(cause(put(['A..B....'], { A: of('gnome'), B: hero() }), 'B', resist('SPI', cond('weakened')), 'A'))).toBe('plain');
  });
  it('anc.gnome.artificers-touch (2290): INT Checks about something mechanical', () => {
    const go = (ab: 'INT' | 'DEX', about: string): string => mode(cause(put(['A.......'], { A: of('gnome') }), 'A', [{ op: 'check', who: 'self', ab, about }], undefined, { interact: true }));
    expect([go('INT', 'mechanical'), go('INT', 'magical'), go('DEX', 'mechanical')]).toEqual(['adv', 'plain', 'plain']);
    const t = put(['A.......'], { A: of('gnome') });
    const r = rule('Gears', { acts: [{ id: 'study', name: 'Study', cost: { ap: 1 }, do: [{ op: 'check', who: 'self', ab: 'INT' }] }] });
    t.run((g) => { const o = addObj(g, { at: t.sq(1, 0), kind: 'trap', name: 'Trap', key: 'trap', r } as never); o.tags = ['mechanical']; o.acts = [`${r}#act.study`]; });
    expect(mode(t.start('A').act(`interact:0:${r}#act.study`))).toBe('adv');
  });
  it('anc.demonborn.fiendish-legacy (2371): the option that was chosen works, and the others do not', () => {
    const d = (o: string): One => of('demonborn', picks({ 'anc.demonborn.fiendish-legacy': `anc.demonborn.fiendish-legacy.${o}` }));
    const burns = resist('SPI', cond('burning')), smoke = resist('STR', [], 'smoke'), scare = resist('SPI', cond('frightened')), shove = resist('SPI', [{ op: 'push', to: 'tgt', d: 1 }]);
    expect([burns, smoke, scare, shove].map((x) => rolls(d('ash-tongue'), x))).toEqual(['adv', 'adv', 'plain', 'plain']);
    expect([burns, smoke, scare, shove].map((x) => rolls(d('cruel-insight'), x))).toEqual(['plain', 'plain', 'adv', 'adv']);
    expect(rolls(d('cruel-insight'), resist('STR', cond('frightened')))).toBe('plain');
    expect(rolls(d('cruel-insight'), resist('SPI', cond('weakened')))).toBe('plain');
    expect(traitPicks(db, 'anc.demonborn')[0].options.map((o) => o.name)).toEqual(['Ash Tongue', 'Cruel Insight', 'Hellstep']);
  });
  it('anc.demonborn.fiendish-legacy (2374): Hellstep is a Shift of 3" for 1 AP, which nobody may answer with a Reflex Attack', () => {
    const HELL = 'ability:anc.demonborn.fiendish-legacy.hellstep#act.hellstep', d = (o: string): One => of('demonborn', picks({ 'anc.demonborn.fiendish-legacy': `anc.demonborn.fiendish-legacy.${o}` }));
    const t = put(['.....BA....'], { A: d('hellstep'), B: foe({ ap: 3, ...gearOf('wpn.longsword') }, [3, 0, 0, 0]) }).start('A');
    t.stop = true;
    t.act(HELL);
    const q = t.ask!;
    expect(q.ctx).toMatchObject({ mode: 'shift', max: 6 });
    t.decide({ n: q.n, act: { k: 'shift', path: legal.path(t.s, t.id('A'), 'shift', t.sq(9, 0))?.path ?? [[7, 'w'], [8, 'w'], [9, 'w']] } as never });
    expect(at(t, 'A')).toEqual([9, 0]);
    expect(t.u('A').ap).toBe(2);
    expect(lost(t, 'A')).toBe(0);
    expect(offered(t, HELL)).toBe(true);
    expect(button(put(['A'], { A: d('ash-tongue') }).start('A'), HELL)).toBeUndefined();
  });

  it('anc.human.versatile (2225): +1 to one ability score, whichever the player chooses', () => {
    const r = (p?: string): number[] => record(db, { id: 'x', name: 'x', anc: 'anc.human', bg: 'bg.soldier', cls: 'cls.fighter', talents: [], powers: [], items: [], ...(p ? { picks: { 'anc.human.versatile': p } } : {}) } as never).ab;
    ['STR', 'DEX', 'INT', 'SPI'].forEach((a, i) => expect(r(a).map((x, j) => x - r()[j]), a).toEqual([0, 1, 2, 3].map((j) => (i === j ? 1 : 0))));
    expect(traitPicks(db, 'anc.human')[0].options.map((o) => o.id)).toEqual(['STR', 'DEX', 'INT', 'SPI']);
  });
  const fall = (x: One, ...say: string[]): Table => put(['A..B....'], { A: of('human', { hp: 5, luck: 2, ...x }), B: foe() }).say(...say);
  const KILL: Op[] = [{ op: 'damage', to: 'tgt', roll: '9', type: 'acid' }];
  it('anc.human.determined-resolve (2226): 1 Luck Point and a passed SPI Check save the Wound and the Injury', () => {
    const t = cause(fall({}, 'yes').dice([20, 12, 'SPI']), 'B', KILL, 'A');
    expect([t.u('A').hp, t.u('A').wounds, t.u('A').luck, t.u('A').injuries.length, t.left]).toEqual([0, 0, 1, 0, 0]);
    expect([has(t, 'A', 'knockedOut'), has(t, 'A', 'prone')]).toEqual([true, true]);
    const no = cause(fall({}, 'yes').dice([20, 11, 'SPI'], [20, 10]), 'B', KILL, 'A');
    // The Wound, and the roll on the Injuries Table: 10 brings a Hero back to 1 HP (1834).
    expect([no.u('A').hp, no.u('A').wounds, no.u('A').luck, no.left]).toEqual([1, 1, 1, 0]);
    const not = cause(fall({}), 'B', KILL, 'A');
    expect([not.u('A').wounds, not.u('A').luck]).toEqual([1, 2]);
  });
  it('anc.human.determined-resolve (2226): not without Luck, and it cannot prevent a third Wound', () => {
    const poor = cause(fall({ luck: 0 }, 'yes'), 'B', KILL, 'A');
    expect(poor.u('A').wounds).toBe(1);
    const third = cause(fall({ rec: { wounds: 2 } }, 'yes'), 'B', KILL, 'A');
    expect([third.u('A').at, third.u('A').luck]).toEqual(['dead', 2]);
    const second = cause(fall({ rec: { wounds: 1 } }, 'yes').dice([20, 15, 'SPI']), 'B', KILL, 'A');
    expect(second.u('A').wounds).toBe(1);
  });

  it('anc.elf.elven-grace (2273): Shift 1" after a completed Move, once each round, and not after a Shift; it may be declined', () => {
    const t = put(['A.........'], { A: of('elf', { spd: 6 }) }).start('A');
    t.stop = true;
    // RC532 2336: "Once per round, after you complete a Move that was not cut short, you may Shift 1"."
    t.move(3, 0);
    expect(t.ask!.title).toMatch(/Elven Grace/);
    t.answer('yes');
    expect(t.ask!.title).toMatch(/Elven Grace/);
    expect(t.ask!.ctx).toMatchObject({ mode: 'shift', max: 2 });
    t.decide({ n: t.ask!.n, act: { k: 'shift', path: [[4, 'w']] } as never });
    expect(at(t, 'A')).toEqual([4, 0]);
    expect(t.u('A').ap).toBe(2);
    t.move(6, 0);
    expect(t.ask!.point).toBe('act');
    const s = put(['A.........'], { A: of('elf') }).start('A');
    s.stop = true;
    expect(s.shift(1, 0).ask!.point).toBe('act');
    // RC532 2336 says "may" (it replaces R-159), so whoever declines keeps the use of the round.
    s.move(3, 0).answer('no');
    expect(s.move(5, 0).ask!.title).toMatch(/Elven Grace/);
  });

  const stab = (rows: string[], x: One = {}, b: One = {}, w = 'wpn.longsword'): Table => put(rows, { A: of('goblin', { hp: 20, ap: 0, ...x }), B: foe({ ap: 3, ...gearOf(w), ...b }, [3, 3, 0, 0]) }).start('B');
  it('anc.goblin.nimble-escape (2305): Shift 1" directly away after an attack that damaged, once each round', () => {
    const t = stab(['...BA...']);
    t.stop = true;
    t.dice([10, 5]).act('attack:0', 'A');
    expect(t.ask!.title).toMatch(/Nimble Escape/);
    // R-141 (owner): "you may Shift 1".
    expect(t.ask!.options.some((o) => o.id === 'no')).toBe(true);
    t.answer('yes');
    // From an attacker to the west: every square of a Push. Each increases the grid distance (1369), as a diagonal counts 1.5" (604).
    expect(t.ask!.options.flatMap((o) => (o.sq === undefined ? [] : [o.sq])).sort((x, y) => x - y)).toEqual([t.sq(5, 0), t.sq(4, 1), t.sq(5, 1)]);
    t.answer(t.ask!.options.find((o) => o.sq === t.sq(5, 0))!.id);
    expect(at(t, 'A')).toEqual([5, 0]);
    expect(lost(t, 'A')).toBe(8);
    // The second attack of an activation rolls with Disadvantage.
    t.move(4, 0).dice([10, 5], [10, 5]).act('attack:0', 'A');
    expect(lost(t, 'A')).toBe(16);
    expect(t.ask!.title).not.toMatch(/Nimble Escape/);
  });
  it('anc.goblin.nimble-escape (2305): a ranged attack too, but not a Total Miss, an ability, or a fall to 0 HP, and no use is spent without a free square', () => {
    const asked = (t: Table): boolean => t.asked.some((q) => /Nimble Escape/.test(q.title)), bow = (): Table => stab(['B....A..'], {}, {}, 'wpn.shortbow');
    expect(asked(bow().dice([6, 4]).act('attack:0', 'A'))).toBe(true);
    expect(asked(bow().dice([6, 1]).act('attack:0', 'A'))).toBe(false);
    expect(asked(cause(bow(), 'B', [{ op: 'damage', to: 'tgt', roll: '3', type: 'fire' }], 'A'))).toBe(false);
    expect(asked(stab(['BA......'], { hp: 3 }).act('attack:0', 'A'))).toBe(false);
    const wall = stab(['#BA#', '####']).dice([10, 5]).act('attack:0', 'A');
    expect(asked(wall)).toBe(false);
    expect(Object.keys(wall.u('A').used).some((k) => k.includes('nimble-escape'))).toBe(false);
  });
  const hit = (a: One, b: One): number => lost(put(['AB......'], { A: a, B: foe(b) }).start('A').dice([10, 5]).act('attack:0', 'B'), 'B');
  const SWORD = gearOf('wpn.longsword');
  it('anc.goblin.vicious-opportunist (2306): +1 against a Wound or half Max HP or less, and never more', () => {
    const g = (b: One): number => hit(of('goblin', SWORD, [3, 0, 0, 0]), b), full = 5 + 3;
    expect(g({})).toBe(full);
    expect(g({ rec: { wounds: 1 } })).toBe(full + 1);
    const at1 = (hp: number): number => { const t = put(['AB......'], { A: of('goblin', SWORD, [3, 0, 0, 0]), B: foe({ hp }) }).start('A').dice([10, 5]).act('attack:0', 'B'); return hp - t.u('B').hp; };
    expect([at1(11), at1(10)]).toEqual([8, 9]);
    const both = put(['AB......'], { A: of('goblin', SWORD, [3, 0, 0, 0]), B: foe({ hp: 10, rec: { wounds: 1 } }) }).start('A').dice([10, 5]).act('attack:0', 'B');
    expect(10 - both.u('B').hp).toBe(9);
    // Its Powers and abilities are no attacks.
    expect(lost(cause(put(['AB......'], { A: of('goblin'), B: foe({ rec: { wounds: 1 } }) }), 'A', [{ op: 'damage', to: 'tgt', roll: '4', type: 'fire' }], 'B'), 'B')).toBe(4);
  });
  it('anc.goblin.vicious-opportunist (2306): what counts is the moment of the declaration, and each target of a Sweep by itself', () => {
    // A Reaction to the declaration heals the target above half: the attack was declared against 10 of 20 HP.
    const mend = rule('Mend', { on: [{ at: 'attackDeclared', who: 'enemy', do: [{ op: 'heal', to: 'self', roll: '5' }] }] });
    const t = put(['AB......'], { A: of('goblin', SWORD, [3, 0, 0, 0]), B: foe({ hp: 10, rules: [mend] }) }).start('A').dice([10, 5]).act('attack:0', 'B');
    expect(15 - t.u('B').hp).toBe(9);
    const s = put(['..B.....', '.A......', '..C.....'], { A: of('goblin', gearOf('wpn.glaive'), [3, 1, 0, 0]), B: foe({ hp: 10 }), C: foe() }).start('A').dice([10, 5], [10, 5]).act('attack:0', 'B', { opts: ['sweep'] });
    expect((10 - s.u('B').hp) - lost(s, 'C')).toBe(1);
  });
  it('anc.ratkin.pack-hunter (2339): +1 when another ally on their feet is adjacent to the target', () => {
    const go = (rows: string[], c: One, d: One = foe()): number => lost(put(rows, { A: of('ratkin', SWORD, [3, 0, 0, 0]), B: foe(), C: c, D: d }).start('A').dice([10, 5]).act('attack:0', 'B'), 'B');
    expect(go(['ABC.....'], hero())).toBe(9);
    expect(go(['AB.C....'], hero())).toBe(8);
    expect(go(['ABC.....'], hero({ cond: { knockedOut: true }, hp: 0 }))).toBe(8);
    expect(go(['ABD.....'], foe(), foe())).toBe(8);
    expect(go(['ABC.....'], { hire: 'hire.porter' })).toBe(9);
    const s = put(['..BC....', '.A......', '..D.....'], { A: of('ratkin', gearOf('wpn.glaive'), [3, 1, 0, 0]), B: foe(), C: hero(), D: foe() }).start('A').dice([10, 5], [10, 5]).act('attack:0', 'B', { opts: ['sweep'] });
    expect(lost(s, 'B') - lost(s, 'D')).toBe(1);
  });
  it('anc.ratkin.teeth (2338): 1d4 piercing with DEX, no hands, a melee weapon that is never dropped or paired', () => {
    const t = put(['AB......'], { A: of('ratkin', gearOf('wpn.dagger', 'wpn.dagger'), [0, 3, 0, 0]), B: foe() }).start('A');
    expect(t.u('A').nat).toEqual(['anc.ratkin.teeth']);
    const l = legal.actions(t.s, t.id('A')).map((b) => b.id);
    expect(l).toContain('nat:anc.ratkin.teeth');
    expect(l.filter((x) => x.includes('teeth'))).toEqual(['nat:anc.ratkin.teeth']);
    // Both hands hold a Dagger, and nothing that could be dropped or stowed is a Tooth.
    expect(heldItems(t.u('A')).map(({ it }) => it.e)).toEqual(['wpn.dagger', 'wpn.dagger']);
    t.dice([4, 2]).act('nat:anc.ratkin.teeth', 'B');
    expect(lost(t, 'B')).toBe(2 + 3);
    expect(t.evs('attack').at(-1)).toMatchObject({ how: 'melee', types: ['piercing'] });
    // Pack Hunter and talents count it as a melee weapon attack.
    const pack = put(['ABC.....'], { A: of('ratkin', { rules: [rule('Fang', { mods: [{ q: 'dmg', v: 1, if: 'atk.weapon && atk.melee' }] })] }, [0, 3, 0, 0]), B: foe(), C: hero() }).start('A').dice([4, 2]).act('nat:anc.ratkin.teeth', 'B');
    expect(lost(pack, 'B')).toBe(2 + 3 + 1 + 1);
  });

  const AGG = 'yes';
  it('anc.orc.aggressive (2321): up to 2" toward the nearest enemy in LOS before the first action, at no cost', () => {
    const t = put(['A......B......C'], { A: of('orc'), B: foe(), C: foe() });
    t.stop = true;
    t.start('A');
    expect(t.ask!.title).toMatch(/Aggressive/);
    t.answer(AGG);
    expect(t.ask!.ctx).toMatchObject({ mode: 'walk', max: 4, toward: t.id('B') });
    t.decide({ n: t.ask!.n, act: { k: 'move', mode: 'walk', path: [[1, 'w'], [2, 'w']] } as never });
    expect(at(t, 'A')).toEqual([2, 0]);
    expect([t.u('A').ap, t.ask!.point]).toEqual([3, 'act']);
  });
  it('anc.orc.aggressive (2321): not while Engaged, nor without an enemy in LOS, and one of two equally near is a choice', () => {
    const asks = (rows: string[]): string[] => { const t = put(rows, { A: of('orc'), B: foe() }); t.start('A'); return t.asked.map((q) => q.title); };
    expect(asks(['AB......'])).toEqual([]);
    expect(asks(['A.#..B..', '..#.....', '###.....'])).toEqual([]);
    const t = put(['B...A...C'], { A: of('orc'), B: foe(), C: foe() });
    t.stop = true;
    t.start('A').answer(AGG);
    expect(t.ask!.options.map((o) => o.u).sort()).toEqual([t.id('B'), t.id('C')].sort());
    // The nearest enemy is behind a wall: the one in LOS counts.
    const w = put(['B#A......C'], { A: of('orc'), B: foe(), C: foe() });
    w.stop = true;
    expect(w.start('A').answer(AGG).ask!.ctx.toward).toBe(w.id('C'));
  });
  it('anc.orc.aggressive (2321): it is a voluntary Move that a Reflex Attack may answer', () => {
    // C has a reach of 2", so that the Orc, who is not adjacent to anybody, leaves their melee distance on the way to B.
    const t = put(['......', 'C.A..B', '......'], { A: of('orc'), B: foe(), C: foe({ ap: 3, ...gearOf('wpn.glaive') }, [3, 1, 0, 0]) });
    t.stop = true;
    // B is 3" away and C 2": the way toward C is the only one, so let C stand farther than B by putting B nearer.
    t.set((s) => { stand(s, s.units[1], t.sq(4, 1)); }).start('A').answer(AGG);
    if (t.ask!.point !== 'pick' || !t.ask!.domain) t.answer(String(t.id('B')));
    t.say('reflex').decide({ n: t.ask!.n, act: { k: 'move', mode: 'walk', path: [[t.sq(3, 1), 'w']] } as never });
    expect(t.ask!.options.some((o) => o.id.includes('reflex'))).toBe(true);
  });
  it('anc.orc.aggressive (2321): a Hidden enemy is in LOS too (1265), so that the nearest one counts, Hidden or not', () => {
    const t = put(['..............', 'B....A.......C'], { A: of('orc'), B: foe({ cond: { hidden: true } }), C: foe() }); t.stop = true;
    t.start('A').answer('yes');
    if (!t.ask!.domain) t.answer(t.ask!.options.find((o) => o.u !== undefined)!.id);
    expect(t.ask!.ctx.toward).toBe(t.id('B'));
  });
  it('anc.orc.savage-attacks (2322): +2 on a melee Critical Hit that explodes, and it causes no other explosion', () => {
    const go = (w: string, dice: [number, number][], row = 'AB......', x: One = {}): Table => put([row], { A: of('orc', { ...gearOf(w), ...x }, [3, 3, 0, 0]), B: foe({ rec: { hpMax: 60 } }) }).start('A').dice(...dice).act('attack:0', 'B');
    const t = go('wpn.longsword', [[10, 10], [10, 8]]);
    // 10 and 8 are 18, and STR 3: with the +2 the second die would show 10, and still nothing more is rolled.
    expect([lost(t, 'B'), t.left]).toEqual([10 + 8 + 3 + 2, 0]);
    expect(lost(go('wpn.longsword', [[10, 9]]), 'B')).toBe(9 + 3);
    expect(lost(go('wpn.longsword', [[10, 10], [10, 10], [10, 4]]), 'B')).toBe(10 + 10 + 4 + 3 + 2);
    expect(lost(go('wpn.shortbow', [[6, 6], [6, 4]], 'A...B...'), 'B')).toBe(6 + 4 + 3);
    // R-143: a die below its maximum that counts as a Critical Hit explodes nothing.
    const keen = rule('Keen', { mods: [{ q: 'critOn', v: 1 }] });
    expect(lost(go('wpn.longsword', [[10, 9]], 'AB......', { rules: [keen] }), 'B')).toBe(9 + 3);
  });

  const BREATH = (k: string): string => `ability:anc.drakeblood.breath-weapon#act.${k}`;
  const drake = (lvl: number, p = 'lightning'): One => of('drakeblood', { rec: { lvl, picks: { 'anc.drakeblood.draconic-resistance': p } } }, [0, 0, 0, 2]);
  it('anc.drakeblood.breath-weapon (2389): 2 AP, a SPI Check, and 1d6 + half the Level of the chosen type to enemies alone', () => {
    const board1 = (lvl: number): Table => put(['A..B..C.D', '..E......'], { A: drake(lvl), B: foe(), C: foe(), D: foe(), E: hero() }).start('A');
    const t = board1(5).dice([20, 10, 'SPI'], [6, 4]).act(BREATH('line'), { at: [0, 0], dir: 2 });
    expect([lost(t, 'B'), lost(t, 'C'), lost(t, 'D'), lost(t, 'E'), t.u('A').ap]).toEqual([4 + 2, 6, 0, 0, 1]);
    // The type is the chosen one: another Drakeblood with it is Resistant, and one with fire is not (5.4.4).
    const kin = (p: string): number => lost(put(['A..B....'], { A: drake(5), B: { ...drake(1, p), side: 1, ap: 0 } }).start('A').dice([20, 10, 'SPI'], [6, 5]).act(BREATH('line'), { at: [0, 0], dir: 2 }), 'B');
    expect([kin('lightning'), kin('fire')]).toEqual([3, 7]);
    const miss = board1(5).dice([20, 9, 'SPI']).act(BREATH('line'), { at: [0, 0], dir: 2 });
    expect([lost(miss, 'B'), miss.u('A').ap]).toEqual([0, 1]);
    const cone = board1(1).dice([20, 10, 'SPI'], [6, 4]).act(BREATH('cone'), { at: [0, 0], dir: 2 });
    expect([lost(cone, 'B'), lost(cone, 'E')]).toEqual([4, 0]);
  });
  it('anc.drakeblood.breath-weapon (2389): once per round, whichever shape was used', () => {
    const t = put(['A..B....'], { A: drake(1), B: foe() }).start('A').dice([20, 10], [6, 4]).act(BREATH('cone'), { at: [0, 0], dir: 2 }).set((s) => { s.units[0].ap = 3; });
    expect([button(t, BREATH('cone'))?.no, button(t, BREATH('line'))?.no].every(Boolean)).toBe(true);
    t.free().end().round().start('A');
    expect([offered(t, BREATH('cone')), offered(t, BREATH('line'))]).toEqual([true, true]);
  });

  const MAGIC = 'power:pow.arcane.arcane-bolt@anc.deep-elf.deep-elf-magic#act.cast';
  const drow = (p: string, x: One = {}, more1: One = {}): One => of('deep-elf', { luck: 2, ...x, rec: { picks: { 'anc.deep-elf.deep-elf-magic': p }, ...more1 } }, [3, 0, 2, 0]);
  it('anc.deep-elf.deep-elf-magic (2355): 1 Luck, 1 AP, and 0 NRG for the chosen spell, with INT, and no NRG pool', () => {
    const t = put(['A...B...'], { A: drow('arcane-bolt'), B: foe() }).start('A').dice([20, 10, 'Casting'], [12, 5]).act(MAGIC, 'B');
    expect(lost(t, 'B')).toBe(5 + 2);
    expect(last(t, 'A')).toMatchObject({ kind: 'cast', ab: 'INT', total: 12 });
    expect([t.u('A').ap, t.u('A').luck, t.u('A').nrg]).toEqual([2, 1, 0]);
    expect(button(t, MAGIC)?.no).toMatch(/round/);
    expect(offered(t.free().end().round().start('A'), MAGIC)).toBe(true);
  });
  it('anc.deep-elf.deep-elf-magic (2355): the Luck is spent on a failure too, metal stops it, and so do Silenced and an empty Luck pool', () => {
    const t = put(['A...B...'], { A: drow('arcane-bolt'), B: foe() }).start('A').dice([20, 9, 'Casting']).act(MAGIC, 'B');
    expect([lost(t, 'B'), t.u('A').luck, t.u('A').ap]).toEqual([0, 1, 2]);
    const no = (x: One, y: One = {}): string | undefined => button(put(['A...B...'], { A: drow('arcane-bolt', x, y), B: foe() }).start('A'), MAGIC)?.no;
    expect(offered(put(['A...B...'], { A: drow('arcane-bolt'), B: foe() }).start('A'), MAGIC)).toBe(true);
    expect(no({}, has1('wpn.longsword'))).toBeDefined();
    expect(no({ cond: { silenced: true } })).toBeDefined();
    expect(no({ luck: 0 })).toBeDefined();
    // B is 20" away, and then 21": the spell reaches them, and then it does not. (The button stays: its target is "1 combatant", the caster too.)
    const far = (d: number): boolean => put([`A${'.'.repeat(d - 1)}B`], { A: drow('arcane-bolt'), B: foe() }).start('A').no(MAGIC, 'B') === null;
    expect([far(20), far(21)]).toEqual([true, false]);
  });
  it('anc.deep-elf.deep-elf-magic (2355): a spell on oneself, and Empower options at their own cost', () => {
    const t = put(['A...B...'], { A: drow('mage-armour'), B: foe() }).start('A').dice([20, 10, 'Casting']).act(MAGIC.replace('arcane-bolt', 'mage-armour'));
    expect(t.u('A').rules.some((r) => r.r.includes('mage-armour'))).toBe(true);
    // Owner, D-223: Empower options and other cost modifiers apply to these costs normally.
    const e = put(['A...B...'], { A: drow('arcane-bolt', { nrg: 1 }), B: foe() }).start('A');
    expect(e.no(MAGIC, 'B', { opts: ['emp:0'] })).toBeNull();
    expect(put(['A...B...'], { A: drow('arcane-bolt', { nrg: 0 }), B: foe() }).start('A').no(MAGIC, 'B', { opts: ['emp:0'] })).toMatch(/NRG/);
    expect(traitPicks(db, 'anc.deep-elf')[0].options).toHaveLength(20);
  });
  it('anc.deep-elf.deep-elf-magic (2355): a chosen Reaction is offered at its trigger for 1 AP, 1 Luck, and 0 NRG, and shares the use of the round', () => {
    const SHIELD = 'pow.arcane.spell-shield', was = C.powers.get(SHIELD)?.spec, bolt = C.powers.get(BOLT)!.spec;
    C.powers.delete(SHIELD); C.powers.delete(BOLT);
    // Stand-ins, so that the amounts do not depend on other batches.
    C.addPower(SHIELD, { id: SHIELD, react: { on: 'declare', if: 'atk.power', effect: { k: 'reduce', roll: '2 * INT' }, protects: 'self' }, do: [] });
    C.addPower(BOLT, { id: BOLT, target: [{ t: 'unit', who: 'enemy', range: 20 }], do: [{ op: 'damage', to: 't0', roll: '1d6', type: 'lightning' }] });
    try {
      const t = put(['A...B...'], { A: drow('spell-shield'), B: foe({ ap: 9, nrg: 9, rec: { powers: [BOLT] } }) }).start('A').act('wait').end().start('B').say('Deep Elf Magic');
      const a = { ...t.u('A') };
      t.set((s) => { s.units[t.id('B')].ap = 9; }).dice([20, 15], [20, 10], [6, 5]).act(`power:${BOLT}`, 'A');
      // 5 less 2 x INT 2.
      expect([t.left, a.hp - t.u('A').hp, a.ap - t.u('A').ap, a.luck - t.u('A').luck, t.u('A').nrg]).toEqual([0, 1, 1, 1, 0]);
      t.say('Deep Elf Magic').dice([20, 15], [6, 5]).act(`power:${BOLT}`, 'A');
      expect([t.left, a.hp - t.u('A').hp, t.u('A').luck]).toEqual([0, 6, a.luck - 1]);
    } finally { C.powers.delete(SHIELD); C.powers.delete(BOLT); if (was) C.addPower(SHIELD, was); C.addPower(BOLT, bolt); }
  });
});

/* --------------------------------------------------------------- statlines */

describe('ancestry statlines (6.9)', () => {
  // As printed: base scores, HP, Size (0 S, 1 M), Speed, Luck, and the inches of Darkvision.
  const ROWS: [string, string, Abs, number, number, number, number, number, string[]][] = [
    ['anc.human (2215): scores, HP, Size, Speed, Senses, Luck, and traits', 'human', [0, 0, 0, 0], 8, 1, 5, 2, 0, ['Versatile', 'Determined Resolve']],
    ['anc.halfling (2230): scores, HP, Size, Speed, Senses, Luck, and traits', 'halfling', [-1, 1, 0, 1], 6, 0, 5, 2, 0, ['Small', 'Naturally Stealthy', 'Brave Heart']],
    ['anc.dwarf (2246): scores, HP, Size, Speed, Senses, Luck, and traits', 'dwarf', [1, -1, 0, 1], 10, 1, 4, 1, 12, ['Dwarven Resilience', 'Heavy Step']],
    ['anc.elf (2262): scores, HP, Size, Speed, Senses, Luck, and traits', 'elf', [-1, 1, 1, 0], 7, 1, 6, 1, 0, ['Fey Ancestry', 'Elven Grace']],
    ['anc.gnome (2277): scores, HP, Size, Speed, Senses, Luck, and traits', 'gnome', [-1, 0, 2, 0], 7, 0, 5, 1, 12, ['Small', 'Gnome Cunning', "Artificer's Touch"]],
    ['anc.goblin (2294): scores, HP, Size, Speed, Senses, Luck, and traits', 'goblin', [-1, 2, 0, -1], 6, 0, 5, 2, 0, ['Small', 'Nimble Escape', 'Vicious Opportunist']],
    ['anc.orc (2310): scores, HP, Size, Speed, Senses, Luck, and traits', 'orc', [2, 0, -2, 0], 10, 1, 5, 1, 12, ['Aggressive', 'Savage Attacks']],
    ['anc.ratkin (2326): scores, HP, Size, Speed, Senses, Luck, and traits', 'ratkin', [-1, 2, 0, -1], 6, 0, 5, 1, 12, ['Small', 'Teeth', 'Pack Hunter']],
    ['anc.deep-elf (2343): scores, HP, Size, Speed, Senses, Luck, and traits', 'deep-elf', [0, 1, 1, -1], 7, 1, 6, 1, 18, ['Sunlight Sensitivity', 'Deep Elf Magic']],
    ['anc.demonborn (2359): scores, HP, Size, Speed, Senses, Luck, and traits', 'demonborn', [0, 0, 1, 1], 8, 1, 5, 0, 12, ['Infernal Resistance', 'Fiendish Legacy']],
    ['anc.drakeblood (2378): scores, HP, Size, Speed, Senses, Luck, and traits', 'drakeblood', [1, 0, 0, 1], 8, 1, 5, 1, 0, ['Draconic Resistance', 'Breath Weapon']],
  ];
  for (const [title, a, ab, hp, sz, spd, luck, dark, traits] of ROWS) it(title, () => {
    expect(statline(a)).toEqual([ab.map((x) => x + 0), hp, sz, spd, luck, dark]);
    expect(db.ancestries.get(`anc.${a}`).traits.map((t) => db.ancestryTraits.get(t).name)).toEqual(traits);
  });
  it('anc.human (2215): a printed Human Rogue has 8 HP from the ancestry and 3 from the class', () => { expect(printed(db, 'hero.basic.blackknife').hpMax).toBe(11); });
  it('rule.6-9 (2209): an ancestry without a Senses line has normal sight', () => {
    const c = (a: string): boolean => { const t = put(['A...B...'], { A: of(a), B: foe() }, { dark: true }); return view(t.s, t.u('A'), t.u('B')).cover; };
    for (const a of ['human', 'halfling', 'elf', 'goblin', 'drakeblood']) expect(c(a), a).toBe(true);
  });
  it('rule.6-9.rare-ancestries (2211): one Hero with a rare ancestry in a party, and a random result over the limit is rolled again', () => {
    expect(db.ancestries.all.filter((a) => a.rare).map((a) => a.name)).toEqual(['Goblin', 'Orc', 'Ratkin', 'Deep Elf', 'Demonborn', 'Drakeblood']);
    const two = [printed(db, 'hero.basic.gallowtusk'), printed(db, 'hero.basic.sootfinger')], one = [printed(db, 'hero.basic.gallowtusk'), printed(db, 'hero.basic.ironscar')];
    const rare = (l: typeof two): boolean => checkParty(db, l, 0).some((f) => f.code === 'rare');
    expect([rare(two), rare(one)]).toEqual([true, false]);
    // The first d10 leads to the table of rare ancestries, the third to a common one.
    const go = (f: object): [string, number] => { let i = 0; const seq = [9, 0, 0, 0, 0, 0]; const d = roll(db, draft('x'), 'anc', (k) => Math.min(k - 1, seq[i++] ?? 0), f); return [d.a.anc[0], i]; };
    const free = go({}), held = go({ rare: true });
    expect(db.ancestries.get(free[0]).rare).toBe(true);
    expect(db.ancestries.get(held[0]).rare ?? false).toBe(false);
    expect(held[1]).toBeGreaterThan(2);
  });
  it('rule.6-9.rare-ancestries (2211): a starting Roster refuses a second rare ancestry, chosen by hand, and a first one is free', () => {
    openCampaign(db);
    const t = new Camp(newCampaign({ seed: 3, mode: 'rival' }).state), no = (id: string): string | null => check(t.c, { draft: { set: 'anc', ids: [id] } });
    expect(no('anc.orc')).toBeNull();
    t.say({ draft: { quick: { anc: 'anc.goblin' } } });
    expect(t.p().heroes.map((m) => m.hero.anc)).toEqual(['anc.goblin']);
    expect([no('anc.orc'), no('anc.goblin')]).toEqual(['Only one Hero of a party may have a rare ancestry.', 'Only one Hero of a party may have a rare ancestry.']);
    expect(no('anc.dwarf')).toBeNull();
    while (t.p().heroes.length < 4) t.say(fallback(t.c));
    expect(t.p().heroes.filter((m) => db.ancestries.get(m.hero.anc).rare)).toHaveLength(1);
    // The other Roster has a limit of its own.
    while (t.c.ask!.side !== 1 || t.c.ask!.k !== 'draft') t.say(fallback(t.c));
    expect(no('anc.orc')).toBeNull();
  });
});

/* ---------------------------------------------------------------- trinkets */

describe('Human Trinkets (6.7)', () => {
  const bag = (e: string, q = 1): One => gearOf({ e, q });
  const count = (t: Table, who: string, e: string): number => t.u(who).items.filter((i) => i.e === e).reduce((k, i) => k + i.q, 0);
  it('rule.6-7 (2172): a random Human rolls 1d10 for a Trinket, which can be sold at its value and needs no ability score', () => {
    for (let i = 0; i < 10; i++) {
      let k = 0;
      const d = roll(db, draft('x'), 'anc', () => [0, i][k++] ?? 0);
      expect(d.a.anc).toEqual(['anc.human']);
      expect(d.a['anc.bonus']).toEqual([`trinket.${i + 1}`]);
    }
    expect([1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((i) => ware({ e: `trinket.${i}` }, 1).price)).toEqual([4, 2, 1, 1, 1, 1, 2, 2, 2, 3]);
    // Carried is enough, whatever the scores. A Simple Ring has to be worn, and takes one Ring location.
    const t = put(['A'], { A: hero({ ...gearOf('trinket.7', 'trinket.8'), nrg: 5 }, [-3, -3, -3, -3]) }).start('A');
    expect(offered(t, USE(0))).toBe(true);
    expect(t.u('A').items[1].slot).toBe('ring1');
    const off = put(['A'], { A: hero({ ...gearOf('trinket.8'), nrg: 5 }) }).set((s) => { delete s.units[0].items[0].slot; }).start('A');
    expect(button(off, 'ability:trinket.8#act.vanish')).toBeUndefined();
  });

  const grave = (rows: string[], x: One = {}): Table => put(rows, { A: hero({ ...bag('trinket.1'), hp: 4 }), B: hero({ hp: 3, rec: { wounds: 2 }, ...x }), C: hero(), D: foe() });
  const DIE: Op[] = [{ op: 'damage', to: 'tgt', roll: '9', type: 'acid' }];
  const slain = (rows: string[]): Table => { const t = cause(grave(rows), 'D', DIE, 'B'); expect(t.u('B').at).toBe('dead'); return t.end(); };
  it('trinket.1 (2178): returns an adjacent dead ally at 1 HP, Prone, and with 2 Wounds, for 2 AP and the Glyph', () => {
    const t = slain(['AB......', '......D.', '.......C']).start('A').act(USE(), 'B');
    expect(t.u('B')).toMatchObject({ at: 'in', hp: 1, wounds: 2 });
    expect([has(t, 'B', 'prone'), has(t, 'B', 'knockedOut'), at(t, 'B')]).toEqual([true, false, [1, 0]]);
    expect([t.u('A').ap, count(t, 'A', 'trinket.1')]).toEqual([1, 0]);
    // No AP before the next refresh (4481, D-416, owner). With some they act, and another fall is a third Wound.
    expect(t.u('B').ap).toBe(0);
    t.end().set((s) => { s.units[t.id('B')].ap = 3; }).start('B').act('stand').end();
    expect(cause(t, 'D', DIE, 'B').u('B').at).toBe('dead');
  });
  it('trinket.1 (2178): not from 2" away, not for the living, the Knocked Out, or an enemy, and beside whoever stands there now', () => {
    const far = slain(['A.B.....', '......D.', '.......C']).start('A');
    expect(far.no(USE(), 'B')).not.toBeNull();
    expect(slain(['.B......', 'A.....D.', '.......C']).start('A').no(USE(), 'B')).toBeNull();
    const ko = grave(['ABC.....', '......D.']).set((s) => { s.units[1].hp = 0; }).run(() => {}).start('A');
    expect([ko.no(USE(), 'B'), ko.no(USE(), 'C')].every((x) => x !== null)).toBe(true);
    const foes1 = cause(put(['AB......', '......CD'], { A: hero(bag('trinket.1')), B: foe({ hp: 3, rec: { wounds: 2 } }), C: hero(), D: foe() }), 'C', DIE, 'B').end().start('A');
    expect(foes1.u('B').at).toBe('dead');
    expect(foes1.no(USE(), 'B')).not.toBeNull();
    const taken = slain(['AB......', '......D.', '.......C']).set((s) => { stand(s, s.units[2], 1); }).start('A').act(USE(), 'B');
    expect(taken.u('B').at).toBe('in');
    expect(at(taken, 'B')).not.toEqual([1, 0]);
    expect(Math.max(Math.abs(at(taken, 'B')[0] - 1), at(taken, 'B')[1])).toBe(1);
  });

  const lamp = (row: string, x: One = {}): Table => put([row], { A: hero(bag('trinket.2')), H: { hire: 'hire.sellsword' }, I: { hire: 'hire.sellsword' }, B: foe(x) });
  it('trinket.2 (2179): 1 AP lights it and 1 AP puts it out, and it is a Light Source while lit', () => {
    const t = put(['A.......'], { A: hero(bag('trinket.2')) }, { dark: true }).start('A');
    const lit = (x: number): boolean => !(darkMap(t.s)?.[x] ?? 0);
    expect(lit(0)).toBe(false);
    t.act(USE());
    expect([lit(0), lit(3), lit(4), t.u('A').ap]).toEqual([true, true, false, 2]);
    expect(t.no('hide')).not.toBeNull();
    t.end().round().start('A');
    expect(lit(0)).toBe(true);
    t.act(USE());
    expect([lit(0), count(t, 'A', 'trinket.2')]).toEqual([false, 1]);
    // It gives light only to whoever carries it.
    t.act(USE()).set((s) => { s.units[0].items = []; });
    expect(lit(0)).toBe(false);
  });
  it('trinket.2 (2179): each allied Hireling within 12" deals 1 more with the first attack each round that is not a Total Miss', () => {
    const light = (t: Table): Table => t.start('A').act(USE()).end();
    const swing = (t: Table, r: number): number => { const was = t.u('B').hp; t.dice(...Array.from({ length: t.u(t.s.ask!.u).chain ? 2 : 1 }, (): [number, number] => [6, r])).act(legal.actions(t.s, t.s.ask!.u).find((b) => /^(nat|attack):/.test(b.id))!.id, 'B'); return was - t.u('B').hp; };
    const t = light(lamp('A..HBI..', { rec: { hpMax: 60 }, hp: 60 })).start('H');
    // A Total Miss does not use it up, and then only the first attack counts. Later attacks roll with Disadvantage (5.7).
    expect([swing(t, 1), swing(t, 3)]).toEqual([0, 4]);
    t.end().set((s) => { s.units[t.id('H')].ap = 2; }).start('H');
    expect(swing(t, 3)).toBe(3);
    // Each Hireling has their own.
    t.end().start('I');
    expect(swing(t, 4)).toBe(5);
    t.free().end().round().start('H');
    expect(swing(t, 3)).toBe(4);
    const row = (d: number): string => `A${'.'.repeat(d - 1)}HB`;
    expect(swing(light(put([row(12)], { A: hero(bag('trinket.2')), H: { hire: 'hire.sellsword' }, B: foe() })).start('H'), 3)).toBe(4);
    expect(swing(light(put([row(13)], { A: hero(bag('trinket.2')), H: { hire: 'hire.sellsword' }, B: foe() })).start('H'), 3)).toBe(3);
    // Neither unlit, nor for a Hero, nor for the Hireling of the other side.
    expect(swing(lamp('A..HBI..').start('H'), 3)).toBe(3);
    expect(lost(light(put(['A..HB...'], { A: hero(bag('trinket.2')), H: hero(gearOf('wpn.shortsword'), [2, 0, 0, 0]), B: foe() })).start('H').dice([6, 3]).act('attack:0', 'B'), 'B')).toBe(5);
    const their = light(put(['A..HB...'], { A: hero(bag('trinket.2')), H: { hire: 'hire.sellsword', side: 1 }, B: hero() })).start('H');
    expect(swing(their, 3)).toBe(3);
  });
  it('trinket.2 (2179): the first attack is the first of the round, also when it was made 13" away or before the candle was lit', () => {
    const go = (t: Table): number => { const was = t.u('B').hp; t.dice(...Array.from({ length: t.u('H').chain ? 2 : 1 }, (): [number, number] => [6, 3])).act(legal.actions(t.s, t.s.ask!.u).find((b) => /^(nat|attack):/.test(b.id))!.id, 'B'); return was - t.u('B').hp; };
    const far = put([`A${'.'.repeat(12)}HB`], { A: hero(bag('trinket.2')), H: { hire: 'hire.sellsword' }, B: foe({ rec: { hpMax: 60 }, hp: 60 }) }).start('A').act(USE()).end().start('H');
    expect(go(far)).toBe(3);
    far.set((s) => { stand(s, s.units[far.id('A')], 5); s.units[far.id('H')].ap = 2; });
    expect(go(far)).toBe(3);
    const late = put(['A..HB...'], { A: hero(bag('trinket.2')), H: { hire: 'hire.sellsword' }, B: foe({ rec: { hpMax: 60 }, hp: 60 }) }).start('H');
    expect(go(late)).toBe(3);
    late.end().start('A').act(USE()).end().set((s) => { s.units[late.id('H')].ap = 2; }).start('H');
    expect(go(late)).toBe(3);
  });
  it('trinket.2 (2179): an Animal Companion counts as a Hireling (3256, R-164)', () => {
    const go = (lit: boolean): number => { const t = put(['A..HB...'], { A: hero(bag('trinket.2')), H: { hire: 'hire.sellsword' }, B: foe() }).set((s) => { s.units[1].kind = 'companion'; }).start('A'); if (lit) t.act(USE()); t.end().start('H').dice([6, 3]); t.act(legal.actions(t.s, t.s.ask!.u).find((b) => /^(nat|attack):/.test(b.id))!.id, 'B'); return lost(t, 'B'); };
    expect([go(false), go(true)]).toEqual([3, 4]);
  });
  it('trinket.1 (2178): not a death that a rule of the scenario says cannot be reversed', () => {
    const t = slain(['AB......', '......D.', '.......C']);
    t.set((s) => { s.units[t.id('B')].rules.push({ r: rule('Doomed', { mods: [{ q: 'noRise' }] }), id: s.nextId++, own: -1 }); }).start('A');
    expect(t.no(USE(), 'B')).not.toBeNull();
    expect(count(t, 'A', 'trinket.1')).toBe(1);
  });
  it('trinket.3 (2180): 1 AP, and the Hero carries the effect until the end of the round', () => {
    const t = put(['A.......W'], { A: hero(bag('trinket.3')), W: { m: 'mon.dire-wolf' } }).start('A').act(USE());
    const rung = (): boolean => t.u('A').rules.some((r) => r.r.startsWith('trinket.3#'));
    expect([rung(), t.u('A').ap, count(t, 'A', 'trinket.3')]).toEqual([true, 2, 1]);
    t.end().round();
    expect(rung()).toBe(false);
  });
  it('trinket.3 (2180): Awake enemies within 12" treat them as 2" closer for the Primary Target alone, whoever has priority besides', () => {
    // B stands `b` inches from the Wolf on the other side, and A, with the Bell, `a` inches.
    const pick = (a: number, b: number, ring = true, f: (t: Table) => void = () => {}): number[] => {
      const t = put([`A${'.'.repeat(a - 1)}W${'.'.repeat(b - 1)}B`], { A: hero(bag('trinket.3')), B: hero(), W: { m: 'mon.dire-wolf' } }).start('A');
      if (ring) t.act(USE());
      f(t);
      return primaryOf(t.s, t.u('W')).tied.map((u) => (u === t.id('A') ? 1 : 2));
    };
    // 5" is 3", which is nearer than 4". 6" is 4", a tie that goes to the lower HP (7685).
    expect([pick(5, 4), pick(5, 4, false), pick(7, 4)]).toEqual([[1], [2], [2]]);
    expect(pick(6, 4, true, (t) => { t.set((s) => { s.units[t.id('A')].hp = 19; }); })).toEqual([1]);
    expect(pick(6, 4, true, (t) => { t.set((s) => { s.units[t.id('B')].hp = 19; }); })).toEqual([2]);
    // 12" and not 13", and only until the end of the round.
    expect([pick(12, 11), pick(13, 12)]).toEqual([[1], [2]]);
    expect(pick(5, 4, true, (t) => { t.end().round(); })).toEqual([2]);
    // The actual distance is the same.
    const t = put(['A...W'], { A: hero(bag('trinket.3')), W: { m: 'mon.dire-wolf' } }).start('A').act(USE());
    expect(at(t, 'A')).toEqual([0, 0]);
  });
  const lever = (t: Table, x: number, kind: string, tags: string[] = []): string => {
    const r = rule(`Thing ${kind}`, { acts: [{ id: 'use', name: 'Use', cost: { ap: 1 }, do: [{ op: 'check', who: 'self', ab: 'DEX' }] }] });
    t.run((g) => { const o = addObj(g, { at: t.sq(x, 0), kind, name: kind, key: kind } as never); o.acts = [`${r}#act.use`]; if (tags.length) o.tags = tags; });
    return `interact:${t.s.objs.at(-1)!.id}:${r}#act.use`;
  };
  it('trinket.4 (2181): Advantage on Interact Checks, and 1" more reach to hazards, levers, and floor plates', () => {
    const go = (e: string | null, x: number, kind: string): string | null => { const t = put(['A.......'], { A: hero(e ? bag(e) : {}) }), b = lever(t, x, kind); t.start('A'); return button(t, b) ? mode(t.act(b)) : null; };
    expect([go('trinket.4', 1, 'chest'), go(null, 1, 'chest')]).toEqual(['adv', 'plain']);
    for (const k of ['hazard', 'lever', 'plate']) expect([go('trinket.4', 2, k), go('trinket.4', 3, k), go(null, 2, k)], k).toEqual(['adv', null, null]);
    expect(go('trinket.4', 2, 'chest')).toBeNull();
    // Another Check gains nothing.
    expect(mode(cause(put(['A'], { A: hero(bag('trinket.4')) }), 'A', [{ op: 'check', who: 'self', ab: 'DEX' }]))).toBe('plain');
  });
  it('trinket.5 (2182): no HP loss and not Prone from a fall of 6" or less', () => {
    const go = (h: number, e: One): [boolean, boolean] => {
      const t = put(['...AB......'], { A: hero(), B: foe(e) }).set((s) => { const m = s.map; s.map = { ...m, elev: m.elev.slice() }; for (const q of [2, 3, 4, 26, 27, 28, 50, 51, 52]) s.map.elev[q] = h; s.map.id = `ledge${h}`; s.terrKey = `ledge${h}${e.rec ? 1 : 0}` as never; for (const u of s.units) u.z = h; });
      cause(t.say('East'), 'A', [{ op: 'push', to: 'tgt', d: 1 }], 'B');
      expect(at(t, 'B')[0]).toBe(5);
      return [lost(t, 'B') > 0, has(t, 'B', 'prone')];
    };
    expect(go(4, {})).toEqual([true, true]);
    expect(go(6, bag('trinket.5'))).toEqual([false, false]);
    expect(go(7, bag('trinket.5'))).toEqual([true, true]);
  });
  it('trinket.6 (2183): opens one adjacent locked non-magical object on 1 to 5, and never the one on which it showed a 6', () => {
    const t = put(['A...', '....'], { A: hero(bag('trinket.6')) });
    t.run((g) => { for (const [x, y, key, f] of [[1, 0, 'one', { locked: 1 }], [1, 1, 'two', { locked: 1 }], [0, 1, 'magic', { locked: 1, magic: 1 }], [2, 0, 'far', { locked: 1 }]] as const) addObj(g, { at: t.sq(x, y), kind: 'door', name: key, key, x: { ...f } } as never); });
    t.start('A');
    expect([2, 3].map((o) => t.no(USE(), { o: [o] }))).toEqual(['That object is not legal.', 'That object is not legal.']);
    t.dice([6, 6]).act(USE(), { o: [0] });
    expect(t.s.objs[0].x?.locked).toBe(1);
    expect(t.no(USE(), { o: [0] })).toBe('That object is not legal.');
    t.dice([6, 5]).act(USE(), { o: [1] });
    expect(t.s.objs[1].x?.locked).toBe(0);
    expect([t.u('A').ap, count(t, 'A', 'trinket.6')]).toEqual([1, 1]);
    expect(t.end().round().start('A').no(USE(), { o: [0] })).toBe('That object is not legal.');
  });
  it('trinket.7 (2184): five Wafers, each 1 AP for 1d6 NRG, up to the maximum', () => {
    expect(db.trinkets.get('trinket.7').qty).toBe(5);
    const t = put(['A'], { A: hero({ nrg: 9, rec: { ...has1({ e: 'trinket.7', q: 5 }), cls: 'cls.wizard' } }) }).set((s) => { s.units[0].nrg = 0; }).start('A').dice([6, 4]).act(USE());
    expect([t.u('A').nrg, t.u('A').ap, count(t, 'A', 'trinket.7')]).toEqual([4, 2, 4]);
    t.dice([6, 6]).act(USE());
    expect([t.u('A').nrg, count(t, 'A', 'trinket.7')]).toEqual([9, 3]);
  });
  it('trinket.8 (2185): 1 AP and 2 NRG for Invisible until the end of the round', () => {
    const VANISH = 'ability:trinket.8#act.vanish', t = put(['A...B...'], { A: hero({ ...bag('trinket.8'), nrg: 3 }), B: foe() }).start('A').act(VANISH);
    expect([has(t, 'A', 'invisible'), t.u('A').ap, t.u('A').nrg]).toEqual([true, 2, 1]);
    expect(button(t, VANISH)?.no).toMatch(/NRG/);
    expect(has(t.end().round(), 'A', 'invisible')).toBe(false);
  });
  it('trinket.9 (2186): the Horn is destroyed, and an Infernal Imp stands within 6" as an allied Summon', () => {
    const t = put(['A.........'], { A: hero(bag('trinket.9', 2)) }).start('A').act(USE());
    const imp = t.s.units.at(-1)!;
    // 3161: HP 10, AV 1, Speed 6", Small.
    expect(imp).toMatchObject({ kind: 'summon', side: 0, hp: 10, av: 1, sz: 0, at: 'in' });
    expect(Math.max(imp.sq % t.s.map.w, (imp.sq / t.s.map.w) | 0)).toBeLessThanOrEqual(6);
    expect([t.u('A').ap, count(t, 'A', 'trinket.9')]).toEqual([2, 1]);
    // R-137: a second Horn does not remove the first Imp.
    t.act(USE());
    expect(t.s.units.filter((u) => u.kind === 'summon' && u.at === 'in')).toHaveLength(2);
  });
  it('trinket.10 (2187): + the Level of the wielder in damage, and never more than 5', () => {
    const go = (lvl: number): number => lost(put(['AB......'], { A: hero({ rec: { lvl, ...has1('wpn.shortsword') }, rules: ['trinket.10'] }, [2, 0, 0, 0]), B: foe() }).start('A').dice([6, 3]).act('attack:0', 'B'), 'B');
    expect([go(1), go(5), go(6), go(10)]).toEqual([3 + 2 + 1, 3 + 2 + 5, 10, 10]);
  });
});
