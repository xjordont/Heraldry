// The audit of the Wizard (3008 to 3042). Every expected number is worked out from the text before the first run.
import { beforeAll, describe, expect, it } from 'vitest';
import { C, ready, table, type Db, type Table, type Who } from '../kit.ts';
import { maxHp, maxNrg } from '../../src/engine/query.ts';
import { answered, asks, choose, draft, dueRolls, finish, roll, type Draft } from '../../src/setup/create.ts';
import { gainAsks, gainLevel, type Answers } from '../../src/setup/advance.ts';
import type { HeroRecord } from '../../src/engine/api.ts';

let db: Db;
const T = (name: string): string => `tal.wizard.${name}`;
const DART = 'pow.arcane.arcane-dart', BOLT = 'pow.arcane.arcane-bolt', SALVO = 'pow.arcane.arcane-salvo', FIRE = 'pow.arcane.fireball', SHIELD = 'pow.arcane.spell-shield', HOLY = 'pow.divine.sacred-flame', SCROLL = 'scr.arcane.t1.scroll-of-arcane-bolt', CLOUD = 'pow.arcane.arcane-snare';
const one = (roll: string, type: string) => ({ target: [{ t: 'unit', who: 'any', range: 24 }], do: [{ op: 'damage', to: 't0', roll, type }] });
const own = (id: string, p: object): void => { C.powers.delete(id); C.addPower(id, { ...p, id } as never); };
beforeAll(async () => {
  db = await ready('class-4', 'class-5');
  // Plain Powers under printed ids: the Tier, the Tradition, and the cost come from the book.
  own(DART, one('1d4', 'fire')); own(BOLT, one('1d6', 'arcane')); own(SALVO, one('1d6', 'arcane')); own(HOLY, one('1d6', 'holy')); own(SCROLL, one('1d6', 'arcane'));
  own(FIRE, { target: [{ t: 'unit', who: 'enemy', n: 2, upTo: true, range: 24 }], do: [{ op: 'damage', to: 't0', roll: '1d6', type: 'arcane' }] });
  own(SHIELD, { react: { on: 'declare', protects: 'self', effect: { k: 'reduce', roll: '4' } }, target: [], do: [] });
  own(CLOUD, { target: [{ t: 'area', shape: { rect: [2, 2] }, range: 12, hits: 'any' }], do: [{ op: 'zone', at: 'area', until: 'nextRoundEnd', name: 'Cloud', rule: { on: [{ at: 'actStart', who: 'any', do: [{ op: 'check', who: 'self', ab: 'STR', fail: [{ op: 'damage', to: 'self', roll: '1d6', type: 'arcane' }] }] }] } }] });
  C.addRule('fx.test.arcaneproof', 'fx.test.arcaneproof', { name: 'Arcaneproof', mods: [{ q: 'immune', v: 'arcane' }] });
  C.addRule('fx.test.spark', 'fx.test.spark', { name: 'Spark', mods: [{ q: 'bonusDice', v: '1d4', type: 'fire' }] });
});

function fill(d: Draft, set: Record<string, string | string[]>, seen?: (q: ReturnType<typeof asks>[number]) => void): Draft {
  for (let n = 0; n < 40; n++) {
    for (const r of dueRolls(d)) d = roll(db, d, r, (k) => Math.floor(k / 2));
    const q = asks(db, d).find((a) => !answered(a) && !a.wait);
    if (!q) break;
    seen?.(q);
    d = choose(db, d, q.id, set[q.id] ?? q.options.filter((o) => !o.no).slice(0, q.need).map((o) => o.id));
  }
  return d;
}
const pick = (pkg: string) => ({ anc: 'anc.human', bg: 'bg.scholar', cls: 'cls.wizard', 'anc.human.versatile': 'INT', pkg, talent: 'tal.wizard.dimensional-step' });
const made = (pkg: string) => finish(db, fill(draft('h1', 'Testwick'), pick(pkg)));
function gain(h: HeroRecord, want?: string): { h: HeroRecord; could: string[] } {
  const a: Answers = {}, could: string[] = [];
  for (let n = 0; n < 24; n++) {
    const q = gainAsks(db, h, a).find((x) => !answered(x));
    if (!q) break;
    const ok = q.options.filter((o) => !o.no).map((o) => o.id);
    if (q.id === 'learn') could.push(...ok);
    a[q.id] = want && ok.includes(want) ? [want] : ok.filter((o) => o !== T('spell-savant')).slice(0, q.need);
  }
  return { h: gainLevel(db, h, a), could };
}
const tierOf = (p: string): number => db.powers.get(p).tier;
const spells = (h: HeroRecord): number => h.powers.filter((p) => tierOf(p) > 0).length;

describe('the class', () => {
  it('cls.wizard (3008): 2 HP a Level, up to Level 9', () => {
    let h = made('pkg.wizard.a').hero;
    const from = h.hpMax;
    while (h.lvl < 9) h = gain(h).h;
    expect(h.hpMax - from).toBeGreaterThanOrEqual(16);
    expect(db.classes.get('cls.wizard').hpLevel).toBe(2);
  });
  it('cls.wizard.tier-0-cantrips (3015): only Tier 1 Arcane Spells are offered as known spells', () => {
    const seen: string[] = [];
    fill(draft('h1', 'Testwick'), pick('pkg.wizard.a'), (q) => { if (q.id === 'powers') seen.push(...q.options.filter((o) => !o.no).map((o) => o.id)); });
    expect(seen.length).toBeGreaterThan(4);
    expect(seen.every((p) => db.powers.get(p).trad === 'arcane' && tierOf(p) === 1)).toBe(true);
  });
  it('cls.wizard.starting-arcane-spells (3016): Tier 2 is offered from Level 5, and Tier 3 from Level 9', () => {
    let h = made('pkg.wizard.a').hero;
    const at: Record<number, number> = {};
    while (h.lvl < 9) { const g = gain(h); h = g.h; if (g.could.length) at[h.lvl] = Math.max(...g.could.map(tierOf)); }
    expect(at).toEqual({ 3: 1, 5: 2, 7: 2, 9: 3 });
  });
  it('pkg.wizard.a (3020): no Coins, against 1c in package B', () => {
    expect(made('pkg.wizard.b').coins - made('pkg.wizard.a').coins).toBe(1);
  });
  it('pkg.wizard.b (3021): no Bandages, and no Magnifying Glass', () => {
    const b = made('pkg.wizard.b'), l = [...b.hero.items, ...b.storage].map((i) => i.e);
    expect([l.includes('wpn.quarterstaff'), l.includes('gear.bandages'), l.includes('gear.magnifying-glass')]).toEqual([true, false, false]);
  });
  it('pkg.wizard.c (3022): the Dagger that the Hero receives is Elven, and there is one scroll', () => {
    const c = made('pkg.wizard.c'), l = [...c.hero.items, ...c.storage];
    expect(JSON.stringify(l.find((i) => i.e === 'wpn.dagger'))).toContain('qual.w.elven');
    expect(l.find((i) => i.e === SCROLL)!.q).toBe(1);
  });
});

const items = (...l: string[]) => l.map((e) => ({ e, q: 1 }));
const KNOWN = [DART, BOLT, SALVO, FIRE, HOLY, CLOUD];
const wiz = (talent: string | string[], x: Partial<Who> = {}): Who => ({ plain: [0, 0, 3, 0], ap: 9, nrg: 9, ...x, rec: { cls: 'cls.wizard', nrgMax: 9, talents: [talent].flat().filter(Boolean).map(T), powers: KNOWN, ...x.rec } });
const foe = (x: Partial<Who> = {}): Who => ({ plain: [0, 0, 0, 0], side: 1, hp: 60, ap: 9, ...x });
const put = (rows: string[], who: Record<string, Who>): Table => table({ rows, who }).set((s) => { for (const u of s.units) delete u.x?.martial; });
const lost = (t: Table, who: string): number => maxHp(t.s, t.u(who)) - t.u(who).hp;
const offered = (t: Table, name: string): number => t.asked.filter((a) => JSON.stringify(a.options).includes(name)).length;
const P = (id: string): string => `power:${id}`;
const d20 = (n: number): [number, number] => [20, n];
const last = (t: Table) => t.evs('check').at(-1) as unknown as { ok: boolean; total: number };
const spent = (t: Table, who: string, f: () => unknown): [number, number] => { const { ap, nrg } = t.u(who); f(); return [ap - t.u(who).ap, nrg - t.u(who).nrg]; };

describe('tal.wizard.arcane-reserve', () => {
  it('tal.wizard.arcane-reserve (3026): it grows with the Level: 11 at Level 10', () => {
    const n = (l: string[]): number => { const t = put(['A.'], { A: wiz(l, { lvl: 10 }) }); return maxNrg(t.s, t.u('A')); };
    expect(n(['arcane-reserve']) - n([])).toBe(11);
  });
});

describe('tal.wizard.spell-savant', () => {
  it('tal.wizard.spell-savant (3027): no +1 on a Divine Prayer', () => {
    const t = put(['A...B'], { A: wiz('spell-savant'), B: foe() }).start('A').dice(d20(15), [6, 2]).act(P(HOLY), 'B');
    const plain = put(['A...B'], { A: wiz([]), B: foe() }).start('A').dice(d20(15), [6, 2]).act(P(HOLY), 'B');
    expect(last(t).total).toBe(last(plain).total);
  });
  it('tal.wizard.spell-savant (3027): taken at a later Level, it brings 2 spells beside the one of the Level', () => {
    let a = made('pkg.wizard.a').hero, b = a;
    while (a.lvl < 9 && !b.talents.includes(T('spell-savant'))) { a = gain(a).h; b = gain(b, T('spell-savant')).h; }
    expect(b.talents).toContain(T('spell-savant'));
    expect(spells(b) - spells(a)).toBe(2);
  });
});

describe('tal.wizard.counterspell', () => {
  it('tal.wizard.counterspell (3028): a Power that is cast as a Reaction is declared and cast like any other', () => {
    // C attacks A with Arcane Bolt, A answers with Spell Shield, and C counters that: 9 + 3 = 12.
    const t = put(['C...A'], { C: wiz('counterspell', { side: 0 }), A: wiz([], { side: 1, hp: 60, rec: { cls: 'cls.wizard', nrgMax: 9, powers: [SHIELD] } }) }).start('C').say(SHIELD, 'Counterspell').dice(d20(15), d20(9), [6, 5]).act(P(BOLT), 'A');
    expect([offered(t, 'Counterspell'), lost(t, 'A'), t.u('A').nrg, t.u('A').ap]).toEqual([1, 5, 8, 8]);
  });
  it('tal.wizard.counterspell (3028): not without 1 NRG', () => {
    const t = put(['A...B', '...C.'], { A: wiz([], { side: 1 }), B: foe({ side: 0 }), C: wiz('counterspell', { nrg: 0 }) }).start('A').say('Counterspell').dice(d20(15), [6, 4]).act(P(BOLT), 'B');
    expect([t.left, offered(t, 'Counterspell'), lost(t, 'B')]).toEqual([0, 0, 4]);
  });
});

describe('tal.wizard.dimensional-step', () => {
  const B = `ability:${T('dimensional-step')}#act.blink`;
  it('tal.wizard.dimensional-step (3029): the edge of 6" on the diagonal, and not without NRG', () => {
    const rows = ['A......', '.......', '.......', '.......', '.......', '.......'], t = put(rows, { A: wiz('dimensional-step') }).start('A');
    // Four diagonal steps are 6", and three with two straight ones 6.5".
    expect([t.no(B, [4, 4]), !!t.no(B, [5, 3])]).toEqual([null, true]);
    expect(put(rows, { A: wiz('dimensional-step', { nrg: 0 }) }).start('A').no(B, [1, 1])).toMatch(/NRG/);
  });
});

describe('tal.wizard.empowered-cantrip', () => {
  it('tal.wizard.empowered-cantrip (3033): the 2 is arcane, also with a cantrip of fire', () => {
    const go = (x: Partial<Who>) => put(['A...B'], { A: wiz('empowered-cantrip'), B: foe(x) }).start('A').dice(d20(15), [4, 3]).act(P(DART), 'B');
    expect([lost(go({}), 'B'), lost(go({ rules: ['fx.test.arcaneproof'] }), 'B')]).toEqual([5, 3]);
  });
});

describe('tal.wizard.spell-echo', () => {
  const E = (p: string): string => `power:${p}@${T('spell-echo')}#act.echo`;
  const go = (x: Partial<Who> = {}) => put(['A...B'], { A: wiz('spell-echo', { ap: 20, nrg: 30, ...x, rec: { nrgMax: 30, cls: 'cls.wizard', talents: [T('spell-echo')], powers: KNOWN, ...x.rec } }), B: foe() }).start('A');
  it('tal.wizard.spell-echo (3034): another Tier 1 spell may be echoed in the same activation, but never the same one twice', () => {
    const t = go().dice(d20(15), [6, 2]).act(P(BOLT), 'B').dice(d20(15), [6, 2]).act(P(SALVO), 'B').dice(d20(15), [6, 2]).act(E(BOLT), 'B');
    expect(spent(t, 'A', () => t.dice(d20(15), [6, 2]).act(E(SALVO), 'B'))).toEqual([1, 2]);
    t.dice(d20(15), [6, 2]).act(P(BOLT), 'B');
    expect([!!t.no(E(BOLT), 'B'), !!t.no(E(SALVO), 'B'), lost(t, 'B')]).toEqual([true, true, 10]);
  });
  it('tal.wizard.spell-echo (3034): a Divine Prayer of Tier 1 is no Arcane Spell, and a failed echo has been cast', () => {
    const t = go().dice(d20(15), [6, 2]).act(P(HOLY), 'B').dice(d20(15), [6, 2]).act(P(BOLT), 'B').dice(d20(2)).act(E(BOLT), 'B');
    expect([!!t.no(E(HOLY), 'B'), !!t.no(E(BOLT), 'B')]).toEqual([true, true]);
  });
});

describe('tal.wizard.quick-cast', () => {
  const Q = `ability:${T('quick-cast')}#act.quicken`;
  const go = (l: string[] = [], x: Partial<Who> = {}) => put(['A...B'], { A: wiz(['quick-cast', ...l], x), B: foe() }).start('A');
  it('tal.wizard.quick-cast (3035): Tier 2 as well, and neither a Divine Prayer nor a scroll uses it up', () => {
    const t = go([], { rec: { cls: 'cls.wizard', nrgMax: 9, talents: [T('quick-cast')], powers: KNOWN, items: items(SCROLL) } }).act(Q);
    t.dice(d20(15), [6, 2]).act(P(HOLY), 'B');
    const prayer = last(t).total;
    t.dice(d20(15), [6, 2]).act('item:0', 'B');
    const scroll = last(t).total;
    const cost = spent(t, 'A', () => t.dice(d20(15), [6, 2]).act(P(FIRE), ['B']));
    // Fireball: 2 AP and 5 NRG. 15 + INT 3 + 1.
    expect([prayer, scroll, cost, last(t).total]).toEqual([15, 18, [1, 5], 19]);
  });
  it('tal.wizard.quick-cast (3035): an echoed spell costs 1 AP already, so it stays at 1', () => {
    const t = go(['spell-echo']).dice(d20(15), [6, 2]).act(P(BOLT), 'B').act(Q);
    expect(spent(t, 'A', () => t.dice(d20(15), [6, 2]).act(`power:${BOLT}@${T('spell-echo')}#act.echo`, 'B'))).toEqual([1, 2]);
    expect(last(t).total).toBe(19);
  });
});

describe('tal.wizard.arcane-resistance and tal.wizard.magic-resistance', () => {
  const cloud = (l: string[], side: 0 | 1 = 1) => put(['A.....', '...B..', '......'], { A: wiz([]), B: { ...wiz(l), side, hp: 60 } }).start('A').dice(d20(15)).act(P(CLOUD), { at: [3, 1] }).end().dice(d20(12)).start('B');
  it('tal.wizard.arcane-resistance (3036): +2 also on a Check that the area of an Arcane Spell asks for later', () => {
    // Both talents add up, for they are two rules.
    expect([last(cloud(['arcane-resistance'])).total, last(cloud(['magic-resistance', 'arcane-resistance'])).total]).toEqual([14, 16]);
  });
  it('tal.wizard.magic-resistance (3042): +2 there too, against an enemy and not an ally', () => {
    expect([last(cloud(['magic-resistance'])).total, last(cloud(['magic-resistance'], 0)).total]).toEqual([14, 12]);
  });
  it('tal.wizard.magic-resistance (3042): the flat 2 comes off before the half of Arcane Resistance (4316)', () => {
    const t = put(['A...B'], { A: wiz([]), B: { ...wiz(['arcane-resistance', 'magic-resistance']), side: 1, hp: 60 } }).start('A').dice(d20(15), [6, 5]).act(P(BOLT), 'B');
    // (5 - 2) / 2 = 1.
    expect(lost(t, 'B')).toBe(1);
  });
  it('tal.wizard.magic-resistance (3042): never below 0, and a fire Power counts as well', () => {
    const go = (n: number): number => lost(put(['A...B'], { A: wiz([]), B: { ...wiz('magic-resistance'), side: 1, hp: 60 } }).start('A').dice(d20(15), [4, n]).act(P(DART), 'B'), 'B');
    expect([go(1), go(3)]).toEqual([0, 1]);
  });
});

describe('tal.wizard.overchannel', () => {
  const go = (x: Partial<Who> = {}) => put(['A...B'], { A: wiz('overchannel', x), B: foe() }).start('A').say('Overchannel');
  it('tal.wizard.overchannel (3040): bonus damage dice are rolled again too', () => {
    const t = go({ rules: ['fx.test.spark'] }).dice(d20(15), [6, 3], [4, 1], [4, 3]).act(P(BOLT), 'B');
    expect([t.left, lost(t, 'B')]).toEqual([0, 6]);
  });
  it('tal.wizard.overchannel (3040): not for a Divine Prayer', () => {
    const t = go().dice(d20(15), [6, 1]).act(P(HOLY), 'B');
    expect([t.left, offered(t, 'Overchannel'), lost(t, 'B')]).toEqual([0, 0, 1]);
  });
});

describe('tal.wizard.perfect-formula', () => {
  const go = (x: Partial<Who> = {}) => put(['A...B'], { A: wiz('perfect-formula', x), B: foe() }).start('A').say('Perfect Formula', 'Perfect Formula');
  it('tal.wizard.perfect-formula (3041): the new result must be used, so it is not offered against its own reroll', () => {
    const t = go().dice(d20(2), d20(3), d20(4)).act(P(BOLT), 'B');
    // 1 NRG for the spell, and 1 for the reroll.
    expect([t.left, offered(t, 'Perfect Formula'), last(t).ok, t.u('A').nrg]).toEqual([0, 1, false, 7]);
  });
  it('tal.wizard.perfect-formula (3041): not for a Divine Prayer, and not without NRG', () => {
    const t = go().dice(d20(2)).act(P(HOLY), 'B');
    const poor = go({ nrg: 1 }).dice(d20(2)).act(P(BOLT), 'B');
    expect([offered(t, 'Perfect Formula'), offered(poor, 'Perfect Formula')]).toEqual([0, 0]);
  });
});

describe('the closer: tal.wizard.arcane-resistance', () => {
  const SNARE = { target: [{ t: 'area', shape: { rect: [2, 2] }, range: 12, hits: 'any' }], do: [{ op: 'zone', at: 'area', until: 'nextRoundEnd', name: 'Cloud', rule: { on: [{ at: 'actStart', who: 'any', do: [{ op: 'check', who: 'self', ab: 'STR', fail: [{ op: 'cond', to: 'self', c: 'immobilized' }] }] }] } }] };
  const ask = { target: [{ t: 'unit', who: 'any', range: 24 }], do: [{ op: 'check', who: 't0', ab: 'STR', fail: [{ op: 'cond', to: 'tgt', c: 'slowed' }] }] };
  const PRAY = 'pow.divine.censure';
  const at = (l: string[], face = 10, id = CLOUD) => { own(CLOUD, SNARE); own(PRAY, SNARE); return put(['A.....', '......', '......'], { A: wiz(l, { rec: { cls: 'cls.wizard', nrgMax: 9, talents: l.map(T), powers: [id] } }) }).start('A').dice(d20(15)).act(P(id), { at: [1, 1] }).move(1, 1).end().round().dice(d20(face)).start('A'); };
  it('tal.wizard.arcane-resistance (3036): "any combatant" in the area is the caster too, and the text does not ask whose Arcane Spell it is', () => {
    // 10 + 2 = 12 passes, and 9 + 2 does not. 3042 says "enemy Powers", and gives nothing here.
    expect([last(at(['arcane-resistance'])), last(at(['arcane-resistance'], 9)), last(at(['magic-resistance'])), last(at([]))].map((c) => [c.total, c.ok])).toEqual([[12, true], [11, false], [10, false], [10, false]]);
  });
  it('tal.wizard.arcane-resistance (3036): nothing in the area of a Divine Prayer', () => {
    expect(last(at(['arcane-resistance'], 10, PRAY)).total).toBe(10);
  });
  it("tal.wizard.arcane-resistance (3036): an ally's Arcane Spell counts, and the Casting Check of an Arcane Spell of their own does not", () => {
    own(DART, ask);
    const t = put(['A...B'], { A: wiz('arcane-resistance'), B: wiz('arcane-resistance') }).start('A').dice(d20(12), d20(7)).act(P(DART), 'B');
    const c = t.evs('check') as unknown as { total: number }[];
    // Casting: 12 + INT 3. Resisting: 7 + 2.
    expect([t.left, c.map((e) => e.total)]).toEqual([0, [15, 9]]);
  });
  it('tal.wizard.arcane-resistance (3036): arcane damage that is no spell is halved as well, and rounds down', () => {
    C.addRule('fx.test.arcanedge', 'fx.test.arcanedge', { name: 'Arcane Edge', mods: [{ q: 'dmgType', v: 'arcane', if: 'atk.weapon' }] });
    const t = put(['AB'], { A: { plain: [3, 0, 0, 0], ap: 9, rules: ['fx.test.arcanedge'], rec: { items: items('wpn.longsword') } }, B: { ...wiz('arcane-resistance'), side: 1, hp: 60 } }).start('A').dice([10, 4]).act('attack:0', 'B');
    // (4 + 3) / 2 = 3.
    expect(lost(t, 'B')).toBe(3);
  });
});
