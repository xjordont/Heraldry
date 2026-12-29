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
    // Fireball: 2 AP and 5 NRG, and the 1 NRG of Quick Cast is paid with it (owner, D-299). 15 + INT 3 + 1.
    expect([prayer, scroll, cost, last(t).total]).toEqual([15, 18, [1, 6], 19]);
  });
  it('tal.wizard.quick-cast (3035): an echoed spell costs 1 AP already, so it stays at 1, and the 1 NRG is paid with it (owner, D-299)', () => {
    const t = go(['spell-echo']).dice(d20(15), [6, 2]).act(P(BOLT), 'B').act(Q);
    expect(spent(t, 'A', () => t.dice(d20(15), [6, 2]).act(`power:${BOLT}@${T('spell-echo')}#act.echo`, 'B'))).toEqual([1, 3]);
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

/* ============================================================ The audit of the Psion and the Trickster (3046 to 3119) */

type Four = [number, number, number, number];
type Bag = { e: string; q: number; qual?: string[] }[];
const PS = (n: string): string => `tal.psion.${n}`, TR = (n: string): string => `tal.trickster.${n}`;
const A1 = 'pow.psychic.lapse', A2 = 'pow.psychic.neural-jolt', TWO = 'pow.psychic.reality-pin', MOVE = 'pow.psychic.thought-snare', AREA = 'pow.psychic.psychic-static', KP = 'pow.psychic.telekinetic-push';
const FOOT = 'pow.arcane.false-footing', PUFF = 'pow.arcane.stage-smoke', MARK = 'pow.arcane.arcane-mark';
const unit = (who: string, n = 1) => [{ t: 'unit', who, range: 24, ...(n > 1 ? { n, upTo: true } : {}) }];
/** Plain Powers under printed ids, laid before each test of this part. */
const lay = (): void => {
  own(A1, { target: unit('any', 2), do: [{ op: 'damage', to: 't0', roll: '1d6', type: 'psychic' }] });
  own(A2, { target: unit('any', 2), do: [{ op: 'each', of: 't0', own: true, do: [{ op: 'damage', to: 'tgt', roll: '1d6', type: 'psychic' }] }] });
  own(TWO, { target: unit('any'), do: [{ op: 'damage', to: 't0', roll: '1d6', type: 'psychic' }, { op: 'damage', to: 't0', roll: '1d6', type: 'psychic' }] });
  own(MOVE, { target: unit('any'), do: [{ op: 'slide', to: 't0', d: 1, upTo: true }] });
  own(AREA, { target: [{ t: 'area', shape: { rect: [4, 4] }, range: 12, hits: 'enemy' }], do: [{ op: 'push', to: 'area', d: 1 }] });
  own(BOLT, one('1d6', 'arcane'));
  own(MARK, one('1d6', 'arcane'));
  own(DART, one('1d4', 'fire'));
};
const pc = (cls: string, talents: string[], x: Partial<Who> = {}, powers: string[] = [], items: Bag = [], plain: Four = [0, 0, 3, 0], lvl = 9): Who =>
  ({ plain, nrg: 9, ap: 3, ...x, rec: { cls, lvl, talents, powers, items } });
const psi = (talents: string[], x: Partial<Who> = {}, powers: string[] = [A1, A2, TWO, MOVE, AREA, KP, BOLT]): Who => pc('cls.psion', talents.map(PS), x, powers);
const DAGGER: Bag = [{ e: 'wpn.dagger', q: 1, qual: ['qual.w.elven'] }];
const trick = (talents: string[], x: Partial<Who> = {}, powers: string[] = [], items: Bag = DAGGER, plain: Four = [0, 3, 2, 0]): Who => pc('cls.trickster', talents.map(TR), x, powers, items, plain, 1);
const enemy = (x: Partial<Who> = {}): Who => ({ plain: [0, 0, 0, 0], side: 1, ap: 0, ...x });
const on = (rows: string[], who: Record<string, Who>): Table => table({ rows, who });
const has = (t: Table, who: string, c: string): boolean => t.u(who).cond.some((x) => x.c === c);
const at = (t: Table, who: string): [number, number] => [t.u(who).sq % t.s.map.w, Math.floor(t.u(who).sq / t.s.map.w)];
const named = (t: Table, what: string): boolean => t.asked.some((a) => a.options.some((o) => (o.id + o.label).includes(what)));
const pw = (id: string): string => `power:${id}`;
const ab = (id: string, act: string): string => `ability:${id}#act.${act}`;
/** Answers the open question with the option that names this. */
const take = (t: Table, what: string): Table => { const o = t.ask!.options.find((x) => (x.id + x.label).includes(what)); expect(o, `${what} in ${t.ask!.title}: ${t.ask!.options.map((x) => x.label).join(', ')}`).toBeTruthy(); return t.answer(o!.id); };
const slip = (t: Table, ...sq: [number, number][]): Table => t.decide({ n: t.ask!.n, act: { k: 'shift', path: sq.map(([x, y]) => [t.sq(x, y), 'w']) } } as never);
const stop = (t: Table): Table => { t.stop = true; return t; };
/** Declines everything that is still open. */
const nay = (t: Table): Table => { for (let n = 0; n < 10 && t.ask && t.ask.domain !== 'act'; n++) t.answer(t.ask.options.some((o) => o.id === 'no') ? 'no' : t.ask.options[0].id); return t; };

const born = (cls: string, pkg: string, talent: string, seen?: Parameters<typeof fill>[2]) => finish(db, fill(draft('h1', 'Testwick'), { ...pick(pkg), cls, talent }, seen));
/** Everything that the new Hero has from the package, worn, carried, or stored. */
const kit = (cls: string, pkg: string, talent: string): string[] => {
  const b = born(cls, pkg, talent), l: string[] = [];
  for (const i of [...b.hero.items, ...b.storage]) l.push(`${i.q} ${i.e}${(i as { qual?: string[] }).qual?.length ? ' elven' : ''}`);
  return l;
};

describe('the classes Psion and Trickster', () => {
  const psion = (pkg = 'pkg.psion.a') => born('cls.psion', pkg, PS('thoughtstep')).hero;
  const trickster = (pkg = 'pkg.trickster.a') => born('cls.trickster', pkg, TR('spellthief')).hero;
  const offeredAt = (h: HeroRecord): Record<number, string[]> => { const out: Record<number, string[]> = {}; while (h.lvl < 9) { const g = gain(h); h = g.h; out[h.lvl] = g.could; } return out; };
  const highest = (l: string[]): number => Math.max(...l.map(tierOf));
  for (const [id, line, make] of [['cls.psion', 3046, psion], ['cls.trickster', 3084, trickster]] as const) {
    it(`${id} (${line}): 2 HP a Level, up to Level 9`, () => {
      let h = make(); const from = h.hpMax;
      while (h.lvl < 9) h = gain(h).h;
      expect(h.hpMax - from).toBeGreaterThanOrEqual(16);
      expect(db.classes.get(id).hpLevel).toBe(2);
    });
  }
  it('cls.psion.tier-0-psychic-techniques (3053): the three of 8.7, and never offered among the known Abilities', () => {
    const l: string[] = [];
    const h = born('cls.psion', 'pkg.psion.a', PS('thoughtstep'), (q) => l.push(...q.options.map((o) => o.id).filter((o) => o.startsWith('pow.')))).hero;
    expect(h.powers.filter((p) => tierOf(p) === 0).sort()).toEqual(['pow.psychic.mind-needle', 'pow.psychic.telekinetic-hand', 'pow.psychic.thought-barrier']);
    expect([l.length > 0, l.every((p) => tierOf(p) === 1 && p.startsWith('pow.psychic.'))]).toEqual([true, true]);
  });
  it('cls.psion.starting-psychic-abilities (3054): Tier 2 is offered from Level 5, and Tier 3 from Level 9', () => {
    const o = offeredAt(psion());
    expect([3, 5, 7, 9].map((l) => highest(o[l]))).toEqual([1, 2, 2, 3]);
    expect([2, 4, 6, 8].map((l) => o[l].length)).toEqual([0, 0, 0, 0]);
  });
  it('cls.trickster.tier-0-cantrips (3091): the three of the Trickster, and not those of the Wizard', () => {
    const l: string[] = [];
    const h = born('cls.trickster', 'pkg.trickster.a', TR('spellthief'), (q) => l.push(...q.options.map((o) => o.id).filter((o) => o.startsWith('pow.')))).hero;
    expect(h.powers.filter((p) => tierOf(p) === 0).sort()).toEqual([FOOT, 'pow.arcane.glamour-shard', PUFF].sort());
    expect([l.length > 0, l.every((p) => tierOf(p) === 1 && p.startsWith('pow.arcane.'))]).toEqual([true, true]);
  });
  it('cls.trickster.starting-arcane-spells (3092): Tier 2 is offered from Level 7, and Tier 3 never', () => {
    const o = offeredAt(trickster());
    expect([3, 5, 7, 9].map((l) => highest(o[l]))).toEqual([1, 1, 2, 2]);
    expect([2, 4, 6, 8].map((l) => o[l].length)).toEqual([0, 0, 0, 0]);
  });
  // A Scholar brings a Quarterstaff of their own (2497).
  const PK: [string, number, string[]][] = [
    ['pkg.psion.a', 3058, ['1 wpn.dagger', '1 arm.gambeson', '1 shd.targe']],
    ['pkg.psion.b', 3059, ['2 wpn.quarterstaff', '1 arm.leather-coat', '1 gear.bandages', '1 gear.magnifying-glass']],
    ['pkg.psion.c', 3060, ['1 wpn.dagger', '1 arm.gambeson', '3 wpn.throwing-knives']],
    ['pkg.trickster.a', 3097, ['1 wpn.rapier elven', '1 arm.leather-coat', '1 gear.bandages']],
    ['pkg.trickster.b', 3098, ['1 wpn.shortbow', '1 wpn.dagger elven', '1 arm.gambeson', '1 gear.caltrops']],
    ['pkg.trickster.c', 3099, ['1 wpn.dagger elven', '1 arm.leather-coat', '1 gear.lockpicks', '3 wpn.throwing-knives elven', '1 pot.t1.smokestick', '1 gear.caltrops']],
  ];
  for (const [id, line, want] of PK) it(`${id} (${line}): what the new Hero really has, with its qualities and numbers`, () => {
    const cls = id.includes('psion') ? 'cls.psion' : 'cls.trickster';
    expect(kit(cls, id, cls === 'cls.psion' ? PS('thoughtstep') : TR('spellthief'))).toEqual(expect.arrayContaining(want));
  });
});

describe('the Psion talents', () => {
  beforeAll(() => {
    lay();
    C.addRule('fx.test.arcane-edge', 'fx.test.arcane-edge', { name: 'Arcane Edge', mods: [{ q: 'dmgType', v: 'arcane' }] });
    C.addRule('fx.test.half', 'fx.test.half', { name: 'Half', mods: [{ q: 'resist', v: 'psychic piercing' }] });
    const go = (id: string, fail: object) => ({ id, cost: {}, target: [{ t: 'unit', who: 'enemy', range: 9 }], do: [{ op: 'check', who: 't0', ab: 'SPI', fail: [fail] }] });
    C.addRule('fx.test.will', 'fx.test.will', { name: 'Will', acts: [
      go('puppet', { op: 'grant', to: 'tgt', rule: { name: 'Puppet', mods: [{ q: 'steer', v: 'attacks' }] } }),
      go('daze', { op: 'cond', to: 'tgt', c: 'slowed' }),
    ] as never });
  });
  it('tal.psion.mental-shield (3064): a weapon attack that deals arcane damage is such a source, and one of piercing damage is not', () => {
    const go = (rules: string[]): Table => on(['EP......'], { E: { plain: [0, 3, 0, 0], side: 1, rules, rec: { items: DAGGER } }, P: psi(['mental-shield']) }).start('E').say('Mental Shield').dice([4, 3]).act('attack:0', 'P');
    // 3 and DEX 3, less 6.
    const t = go(['fx.test.arcane-edge']), u = go([]);
    expect([t.u('P').hp, t.u('P').ap, u.u('P').hp, u.u('P').ap]).toEqual([20, 2, 14, 3]);
  });
  it('tal.psion.mental-shield (3064): 6 from the whole Power, not from each of its rolls, and not without 1 AP', () => {
    const go = (ap: number): Table => on(['E..P....'], { E: psi([], { side: 1 }), P: psi(['mental-shield'], { ap }) }).start('E').say('Mental Shield').dice([20, 15], [6, 5], [6, 5]).act(pw(TWO), 'P');
    expect([go(1).u('P').hp, go(0).u('P').hp]).toEqual([20 - 4, 20 - 10]);
  });
  it('tal.psion.kinetic-push (3065): not without 1 NRG, and again in the next activation', () => {
    const id = ab(PS('kinetic-push'), 'push');
    expect(on(['P..E....'], { P: psi(['kinetic-push'], { nrg: 0 }), E: enemy() }).start('P').no(id, 'E')).toBeTruthy();
    const t = on(['P..E............'], { P: psi(['kinetic-push']), E: enemy() }).start('P').dice([6, 1]).act(id, 'E').end().round().start('P').dice([6, 1]).act(id, 'E');
    expect([t.u('E').hp, at(t, 'E')]).toEqual([20 - 8, [9, 0]]);
  });
  it('tal.psion.mind-spear (3066): each target of a Power that rolls for them apart has the 3 (R-77)', () => {
    const t = on(['P.A.....', '..B.....'], { P: psi(['mind-spear']), A: enemy(), B: enemy() }).start('P').dice([20, 15], [6, 2], [6, 1]).act(pw(A2), ['A', 'B']);
    expect([t.u('A').hp, t.u('B').hp, t.left]).toEqual([20 - 5, 20 - 4, 0]);
  });
  it('tal.psion.thoughtstep (3067): a Blinded Psion does not see a space 8" away, and the next activation has its own use', () => {
    const id = ab(PS('thoughtstep'), 'blink');
    expect(on(['P.........'], { P: psi(['thoughtstep'], { cond: { blinded: true } }) }).start('P').no(id, [8, 0])).toBeTruthy();
    const t = on(['P.................'], { P: psi(['thoughtstep']) }).start('P').act(id, [8, 0]).end().round().start('P');
    expect(t.no(id, [16, 0])).toBeNull();
  });
  it('tal.psion.psychic-echo (3071): not when only an ally was damaged, and not after Kinetic Push', () => {
    const t = on(['P.F.....', '..B.....'], { P: psi(['psychic-echo', 'kinetic-push']), F: { plain: [0, 0, 0, 0] }, B: enemy() }).start('P').dice([20, 15], [6, 2]).act(pw(A1), 'F');
    expect([t.u('B').hp, t.left]).toEqual([20, 0]);
    const u = on(['P.A.....', '..B.....'], { P: psi(['psychic-echo', 'kinetic-push']), A: enemy(), B: enemy() }).start('P').dice([6, 2]).act(ab(PS('kinetic-push'), 'push'), 'A');
    expect([u.u('B').hp, u.left]).toEqual([20, 0]);
  });
  it('tal.psion.psychic-echo (3071): 6" from any damaged one, a damaged ally too, when an enemy was damaged as well', () => {
    // F is 6" from B, and A is 9" from B.
    const t = on(['P.A..F.....B....'], { P: psi(['psychic-echo']), A: enemy(), F: { plain: [0, 0, 0, 0] }, B: enemy() }).start('P').say('yes', 'yes', 'yes').dice([20, 15], [6, 2], [6, 1]).act(pw(A1), ['A', 'F']);
    expect([t.u('F').hp, t.u('B').hp, t.left]).toEqual([18, 20 - 4, 0]);
  });
  it('tal.psion.ego-lash (3072): a Monster fails without a roll, and the Psion chooses the direction', () => {
    const t = stop(on(['........', '........', '...E....', 'P.......'], { P: psi(['ego-lash']), E: { m: 'mon.orc' } }).start('P'));
    t.dice().act(ab(PS('ego-lash'), 'lash'), 'E');
    take(t, 'North, 2"');
    expect([has(t, 'E', 'prone'), at(t, 'E'), t.left]).toEqual([true, [3, 0], 0]);
  });
  const willed = (act: string) => { const t = on(['E..P....'], { E: enemy({ rules: ['fx.test.will'] }), P: psi(['iron-mind']) }).start('E'); return act ? t.dice([20, 2], [20, 19]).act(ab('fx.test.will', act), 'P') : t; };
  it('tal.psion.iron-mind (3073): Advantage against an effect that would choose their attacks, such as Mass Domination (7447)', () => {
    expect(willed('puppet').left).toBe(0);
  });
  it('tal.psion.iron-mind (3073): no Advantage against Slowed, and one reroll in each round', () => {
    const n = on(['E..P....'], { E: enemy({ rules: ['fx.test.will'] }), P: psi(['iron-mind']) }).start('E').dice([20, 2]).act(ab('fx.test.will', 'daze'), 'P');
    expect([has(n, 'P', 'slowed'), n.left]).toEqual([true, 0]);
    const u = willed('').say('Iron Mind').dice([20, 2], [20, 19]).act(ab('fx.test.will', 'daze'), 'P');
    expect([has(u, 'P', 'slowed'), u.left]).toEqual([false, 0]);
    u.end().round().start('E').say('Iron Mind').dice([20, 2], [20, 19]).act(ab('fx.test.will', 'daze'), 'P');
    expect([has(u, 'P', 'slowed'), u.left]).toEqual([false, 0]);
  });
  it('tal.psion.force-blast (3074): each enemy that an area pushes, and nobody whom a Power Slides', () => {
    const t = on(['P...A...', '........', '....B...'], { P: psi(['force-blast']), A: { m: 'mon.orc' }, B: { m: 'mon.orc' } }).start('P');
    const [a, b] = [t.u('A').hp, t.u('B').hp];
    t.dice([20, 15]).act(pw(AREA), { at: [3, 0] });
    expect([a - t.u('A').hp, b - t.u('B').hp, has(t, 'A', 'stunned'), has(t, 'B', 'stunned'), t.left]).toEqual([2, 2, true, true, 0]);
    const s = on(['P..E....'], { P: psi(['force-blast']), E: enemy() }).start('P').say('East, 1"').dice([20, 15]).act(pw(MOVE), 'E');
    expect([at(s, 'E'), s.u('E').hp, s.left]).toEqual([[4, 0], 20, 0]);
  });
  it('tal.psion.psychic-overload (3078): the bonus die comes before mitigation, and an ally cannot be chosen', () => {
    const t = on(['P.A.....', '..F.....'], { P: psi(['psychic-overload']), A: enemy({ rules: ['fx.test.half'] }), F: { plain: [0, 0, 0, 0] } }).start('P');
    t.say('Psychic Overload').dice([20, 15], [6, 2], [6, 6]).act(pw(A1), ['A', 'F']);
    // Half of 2 + 6 for A, and 2 for F.
    expect([t.u('A').hp, t.u('F').hp, t.left]).toEqual([16, 18, 0]);
    const f = on(['P.F.....'], { P: psi(['psychic-overload']), F: { plain: [0, 0, 0, 0] } }).start('P').dice([20, 15], [6, 2]).act(pw(A1), 'F');
    expect(named(f, 'Psychic Overload')).toBe(false);
  });
  it('tal.psion.master-telekinetic (3079): a Slide too, and an ally as well', () => {
    const go = (d: number): Table => on(['P..F............'], { P: psi(['master-telekinetic']), F: { plain: [0, 0, 0, 0] } }).start('P').say(`East, ${d}"`).dice([20, 15]).act(pw(MOVE), 'F');
    expect([at(go(5), 'F'), at(go(6), 'F')[0] < 9]).toEqual([[8, 0], true]);
  });
  it('tal.psion.mindquake (3080): a use is not spent on nobody, when the only enemy damaged has fallen', () => {
    const t = on(['P.A.....', '..B.....'], { P: psi(['mindquake'], { ap: 9 }), A: { m: 'mon.goblin', hp: 1 }, B: { m: 'mon.orc' } }).start('P').say('yes', 'yes', 'yes');
    t.dice([20, 15], [6, 2]).act(pw(A1), 'A').dice([20, 15], [6, 2]).act(pw(A1), 'B');
    expect([has(t, 'B', 'stunned'), t.left]).toEqual([true, 0]);
  });
  it('tal.psion.mindquake (3080): no choice of one who was not damaged, such as an ally or a bystander', () => {
    const t = on(['P.F.....', '..B.....'], { P: psi(['mindquake']), F: { plain: [0, 0, 0, 0] }, B: { m: 'mon.orc' } }).start('P').dice([20, 15], [6, 2]).act(pw(A1), 'F');
    expect([has(t, 'B', 'stunned'), t.u('F').ap, t.left]).toEqual([false, 3, 0]);
  });
});

describe('the Trickster talents', () => {
  beforeAll(lay);
  it('cls.trickster.practised-vanishing (3093): an enemy who comes to 2" does not end Hidden, as it does for anybody else', () => {
    for (const cls of ['cls.fighter', 'cls.trickster']) {
      const t = on(['Pw...E..'], { P: pc(cls, [], {}, [], [], [0, 0, 0, 0], 1), E: enemy({ ap: 3 }) }).start('P').act('hide');
      expect(has(t, 'P', 'hidden')).toBe(true);
      t.end().start('E').move(2, 0);
      expect(has(t, 'P', 'hidden'), cls).toBe(cls === 'cls.trickster');
    }
  });
  const GAMBIT = ab(TR('arcane-gambit'), 'gambit');
  it('tal.trickster.arcane-gambit (3103): one who began Hidden loses it with the attack, and is Hidden again after the Shift', () => {
    const t = stop(on(['PE......', '.w......'], { P: trick(['arcane-gambit'], { hidden: true }), E: enemy() }).start('P'));
    t.dice([4, 1], [4, 3]).act(GAMBIT, 'E');
    slip(t, [0, 1], [0, 2]);
    nay(t);
    expect([at(t, 'P'), has(t, 'P', 'hidden'), t.left]).toEqual([[0, 2], true, 0]);
  });
  it('tal.trickster.arcane-gambit (3103): it has no limit but its cost, and no weapon at range will do', () => {
    const t = on(['PE......'], { P: trick(['arcane-gambit'], { nrg: 2 }), E: enemy() }).start('P').dice([4, 2], [4, 1], [4, 2], [4, 1], [4, 1], [4, 1]);
    t.act(GAMBIT, 'E');
    expect(t.no(GAMBIT, 'E')).toBeNull();
    expect(on(['PE......'], { P: trick(['arcane-gambit'], {}, [], [{ e: 'wpn.shortbow', q: 1 }]), E: enemy() }).start('P').no(GAMBIT, 'E')).toBeTruthy();
  });
  it('tal.trickster.sleight-of-spell (3104): the first of all three together, and a Wizard Cantrip is none of them', () => {
    const t = on(['P.E.....'], { P: trick(['sleight-of-spell'], {}, [PUFF, FOOT, DART]), E: enemy() }).start('P');
    t.dice([20, 15], [4, 2]).act(pw(DART), 'E');
    expect(t.u('P').ap).toBe(2);
    t.dice([20, 15]).act(pw(FOOT), 'E');
    expect(t.u('P').ap).toBe(2);
    t.dice([20, 15]).act(pw(PUFF), [0, 4]);
    expect(t.u('P').ap).toBe(1);
  });
  it('tal.trickster.smoke-and-mirrors (3105): Hidden after the Shift, also when the spell was harmful and cast from hiding', () => {
    const t = stop(on(['P..E....', '.w......'], { P: trick(['smoke-and-mirrors'], { hidden: true }, [BOLT]), E: enemy() }).start('P'));
    t.dice([20, 15], [6, 2], [6, 1]).act(pw(BOLT), 'E');
    take(t, 'Smoke and Mirrors');
    slip(t, [0, 1], [0, 2]);
    nay(t);
    expect([at(t, 'P'), has(t, 'P', 'hidden')]).toEqual([[0, 2], true]);
  });
  it('tal.trickster.smoke-and-mirrors (3105): a Dodge of a Power counts, and a new round has a new use', () => {
    const t = stop(on(['P...E...'], { P: trick(['smoke-and-mirrors']), E: psi([], { side: 1 }, [A1]) }).start('E'));
    for (const x of [1, 2]) {
      t.dice([20, 15], [6, 2], [20, 18]).act(pw(A1), 'P');
      take(t, 'react.dodge');
      take(t, 'Smoke and Mirrors');
      slip(t, [0, x]);
      nay(t);
      expect([at(t, 'P'), t.u('P').hp]).toEqual([[0, x], 20]);
      t.end().round().start('E');
    }
  });
  it('tal.trickster.spellthief (3106): a thrown Handaxe is no melee weapon attack, and NRG does not pass its maximum', () => {
    const t = on(['P..E....'], { P: trick(['spellthief'], { nrg: 1 }, [], [{ e: 'wpn.handaxe', q: 1 }], [1, 3, 2, 0]), E: psi([], { side: 1, nrg: 3, ap: 0 }) }).start('P').dice([6, 2]).act('attack:0:thrown', 'E');
    expect([t.u('E').hp < maxHp(t.s, t.u('E')), t.u('P').nrg, t.u('E').nrg]).toEqual([true, 1, 3]);
    const u = on(['PE......'], { P: trick(['spellthief']), E: psi([], { side: 1, nrg: 3, ap: 0 }) }).start('P');
    u.set((s) => { s.units[u.id('P')].nrg = maxNrg(s, s.units[u.id('P')]); });
    u.say('yes').dice([4, 2]).act('attack:0', 'E'); // RC532 3169: "you may gain 1 NRG and Shift 2"".
    expect([u.u('P').nrg, u.u('E').nrg]).toEqual([maxNrg(u.s, u.u('P')), 2]);
  });
  it('tal.trickster.blink-step (3110): with 0 AP, but not without 1 NRG, and in sight only', () => {
    const id = ab(TR('blink-step'), 'blink');
    const go = (x: Partial<Who>, rows = ['P.......']): Table => on(rows, { P: trick(['blink-step'], x) }).start('P');
    const t = go({}).set((s) => { s.units[0].ap = 0; });
    expect([t.no(id, [6, 0]), !!go({ nrg: 0 }).no(id, [6, 0]), !!go({}, ['P#......', '##......']).no(id, [3, 0])]).toEqual([null, true, true]);
  });
  it('tal.trickster.dazzle-strike (3111): not without 1 AP, and mitigation that is no Reaction applies', () => {
    const go = (ap: number): Table => stop(on(['PE......'], { P: trick(['dazzle-strike'], {}, [PUFF]), E: enemy({ ap: 3, rules: ['fx.test.half'] }) }).start('P').set((s) => { s.units[0].ap = ap; }));
    const none = go(1).dice([20, 15]).act(pw(PUFF), [0, 4]);
    expect([JSON.stringify(none.ask ?? null).includes('Dazzle Strike'), named(none, 'Dazzle Strike'), none.left]).toEqual([false, false, 0]);
    const t = go(2).dice([20, 15], [4, 2]).act(pw(PUFF), [0, 4]);
    take(t, 'Dazzle Strike');
    nay(t);
    // Half of 2 + DEX 3.
    expect([t.u('E').hp, t.u('P').ap, t.left]).toEqual([18, 0, 0]);
  });
  it('tal.trickster.dazzle-strike (3111): the spell has ended Hidden, so the attack that follows has no Advantage from it', () => {
    const t = stop(on(['PE......'], { P: trick(['dazzle-strike'], { hidden: true }, [BOLT]), E: enemy() }).start('P'));
    t.dice([20, 15], [6, 2], [6, 1], [4, 2]).act(pw(BOLT), 'E');
    take(t, 'Dazzle Strike');
    nay(t);
    // 2 of the spell, and 2 + DEX 3.
    expect([t.u('E').hp, t.left]).toEqual([13, 0]);
  });
  it('tal.trickster.false-double (3112): every roll of the Power deals nothing, but what it does beside damage happens', () => {
    const t = stop(on(['P..E....'], { P: trick(['false-double']), E: psi([], { side: 1 }) }).start('E')).dice([20, 15], [6, 5], [6, 4]).act(pw(TWO), 'P');
    take(t, 'False Double');
    nay(t);
    expect([t.u('P').hp, t.u('P').ap, t.u('P').nrg]).toEqual([20, 2, 7]);
    const u = stop(on(['P.E.....'], { P: trick(['false-double']), E: psi([], { side: 1 }, [FOOT]) }).start('E')).dice([20, 15]).act(pw(FOOT), 'P');
    take(u, 'False Double');
    nay(u);
    expect(has(u, 'P', 'prone')).toBe(true);
  });
  it('tal.trickster.false-double (3112): not for an ally who is targeted', () => {
    const t = on(['P.F..E..'], { P: trick(['false-double']), F: { plain: [0, 0, 0, 0], ap: 0 }, E: psi([], { side: 1 }) }).start('E').dice([20, 15], [6, 5]).act(pw(A1), 'F');
    expect(named(t, 'False Double')).toBe(false);
  });
  it('tal.trickster.hexed-blade (3113): a Sweep adds 3 to each target, and each that is damaged is Silenced', () => {
    const t = on(['AP......', '.B......'], { P: trick(['hexed-blade'], {}, [], [{ e: 'wpn.flail', q: 1 }], [3, 3, 2, 0]), A: enemy(), B: enemy() }).start('P');
    t.say('Hexed Blade').dice([8, 4], [8, 5]).act('attack:0', 'A', { opts: ['sweep'] });
    // The lower die, 4, and STR 3, and 3 more.
    expect([t.u('A').hp, t.u('B').hp, has(t, 'A', 'silenced'), has(t, 'B', 'silenced'), t.left]).toEqual([10, 10, true, true, 0]);
  });
  const ASC = ['ascendant-deception'];
  it('tal.trickster.ascendant-deception (3117): a first spell that costs 1 AP already was the first, so the second costs what is printed', () => {
    expect([db.powers.get(MARK).ap, db.powers.get(BOLT).ap]).toEqual([1, 2]);
    const t = on(['P..E....'], { P: trick(ASC, {}, [MARK, BOLT]), E: enemy() }).start('P');
    t.dice([20, 2], [20, 15], [6, 2]).act(pw(MARK), 'E').dice([20, 15], [6, 2]).act(pw(BOLT), 'E');
    expect([t.u('P').ap, t.left]).toEqual([0, 0]);
  });
  it('tal.trickster.ascendant-deception (3117): a second spell breaks Hidden, also when the first was cast in the open', () => {
    const t = on(['PwE.....'], { P: trick(ASC, {}, [MARK, BOLT]), E: enemy() }).start('P');
    // Cover against it takes the Advantage of the first away, and gives the second Disadvantage.
    t.dice([20, 15], [6, 2], [6, 2]).act(pw(MARK), 'E');
    t.set((s) => { s.units[t.id('P')].cond.push({ c: 'hidden' } as never); });
    t.dice([20, 15], [20, 15], [6, 2]).act(pw(BOLT), 'E');
    expect([has(t, 'P', 'hidden'), t.left]).toEqual([false, 0]);
  });
  const hide = (t: Table): Table => t.set((s) => { s.units[t.id('P')].cond.push({ c: 'hidden' } as never); });
  it('tal.trickster.fatal-misdirection (3118): the first such attack is the only one, whatever it met: no AV, or a Total Miss', () => {
    const go = (av: number): Table => on(['PE......'], { P: trick(['fatal-misdirection'], { hidden: true }), E: enemy({ av }) }).start('P');
    const t = go(0).dice([4, 2], [4, 1], [6, 1]).act('attack:0', 'E');
    expect([t.u('E').hp, t.left]).toEqual([14, 0]);
    // From now on 3 AV: 2 and DEX 3, less 3.
    t.set((s) => { s.units[t.id('E')].av = 3; });
    hide(t).dice([4, 2], [4, 1]).act('attack:0', 'E');
    expect(t.left).toBe(0);
    const m = go(3).dice([4, 1], [4, 1]).act('attack:0', 'E');
    expect(m.u('E').hp).toBe(20);
    hide(m).dice([4, 2], [4, 1]).act('attack:0', 'E');
    expect([m.u('E').hp, m.left]).toEqual([18, 0]);
  });
  it('tal.trickster.phantom (3119): the attack itself ends Hidden, and the next one can be answered', () => {
    const t = on(['PE......'], { P: trick(['phantom'], { hidden: true }), E: enemy({ ap: 3 }) }).start('P').dice([4, 2], [4, 1]).act('attack:0', 'E');
    expect([has(t, 'P', 'hidden'), named(t, 'react.dodge')]).toEqual([false, false]);
    t.dice([4, 2]).act('attack:0', 'E');
    expect(named(t, 'react.dodge')).toBe(true);
  });
  it('tal.trickster.phantom (3119): a Trickster without Cover still loses Hidden to Spot', () => {
    const t = on(['Pw..E...'], { P: trick(['phantom'], { hidden: true }), E: enemy({ ap: 3, plain: [0, 0, 3, 0] }) }).start('P').move(0, 2);
    expect(has(t, 'P', 'hidden')).toBe(true);
    t.end().start('E').dice([20, 15]).act('spot', 'P');
    expect(has(t, 'P', 'hidden')).toBe(false);
  });
});

describe('the sweep: rows that were corrected, audited by somebody else', () => {
  it('tal.wizard.arcane-resistance (3036): +2 on the Check of an Arcane Spell scroll, and the 2 is added to the Check and not to what follows', () => {
    const ask = (id: string): void => own(id, { target: [{ t: 'unit', who: 'any', range: 24 }], do: [{ op: 'check', who: 't0', ab: 'SPI', fail: [{ op: 'cond', to: 't0', c: 'slowed' }] }] });
    ask(SCROLL); ask(BOLT);
    const go = (how: 'item' | 'power', talents: string[]): unknown[] => {
      const t = table({ rows: ['A...B'], who: {
        A: { plain: [0, 0, 5, 0], ap: 9, nrg: 9, lvl: 9, rec: { cls: 'cls.wizard', nrgMax: 9, powers: [BOLT], items: [{ e: SCROLL, q: 1 }] } },
        B: { plain: [0, 0, 0, 0], side: 1, rec: { talents } } } }).start('A').dice([20, 15], [20, 10]).act(how === 'item' ? 'item:0' : `power:${BOLT}`, 'B');
      const c = t.evs('check').at(-1)!;
      return [c.total, c.ok, t.u('B').cond.length, t.left];
    };
    const R = [T('arcane-resistance')];
    expect([go('power', R), go('item', R), go('item', [])]).toEqual([[12, true, 0, 0], [12, true, 0, 0], [10, false, 1, 0]]);
    own(SCROLL, one('1d6', 'arcane')); own(BOLT, one('1d6', 'arcane'));
  });
});

describe('the closer: the Psion and the Trickster', () => {
  const FLAME = 'pow.arcane.arcane-salvo', GUARD = 'pow.arcane.spell-shield';
  beforeAll(() => {
    lay();
    // Burns whoever is chosen and the caster as well.
    own(FLAME, { target: unit('any', 2), do: [{ op: 'damage', to: 't0', roll: '1d6', type: 'fire' }] });
    own(GUARD, { react: { on: 'declare', protects: 'self', effect: { k: 'reduce', roll: '4' } }, target: [], do: [] });
    const go = (id: string, who: string, mod: object) => ({ id, cost: {}, target: [{ t: 'unit', who, range: 9 }], do: [{ op: 'check', who: 't0', ab: 'STR', fail: [{ op: 'grant', to: 'tgt', rule: { name: 'Led', mods: [mod] } }] }] });
    C.addRule('fx.test.lead', 'fx.test.lead', { name: 'Lead', acts: [
      go('path', 'any', { q: 'steer', v: 'path' }), go('targets', 'any', { q: 'steer', v: 'targets' }), go('both', 'any', { q: 'steer', v: 'path targets' }), go('taunt', 'any', { q: 'priority', v: 1 }), go('slow', 'any', { q: 'speed', v: -2 }),
    ] as never });
  });
  const lead = (act: string, side: 0 | 1, talents = ['iron-mind'], ...d: number[]): Table =>
    on(['E..P....'], { E: enemy({ side, rules: ['fx.test.lead'] }), P: psi(talents) }).start('E').dice(...d.map((x): [number, number] => [20, x])).act(ab('fx.test.lead', act), 'P');
  it('tal.psion.iron-mind (3073): Advantage against a forced path, forced targets, both, and a taunt of an enemy', () => {
    for (const a of ['path', 'targets', 'both', 'taunt']) {
      const t = lead(a, 1, ['iron-mind'], 2, 19), c = t.evs('check').at(-1)!;
      expect([c.ok, t.left], a).toEqual([true, 0]);
    }
  });
  it('tal.psion.iron-mind (3073): none against a lower Speed, an ally, or without the talent', () => {
    for (const [a, side, l] of [['slow', 1, ['iron-mind']], ['both', 0, ['iron-mind']], ['both', 1, []]] as [string, 0 | 1, string[]][]) {
      const t = lead(a, side, l, 2);
      expect([t.evs('check').at(-1)!.ok, t.left], a + side).toEqual([false, 0]);
    }
  });
  it('tal.psion.iron-mind (3073): the reroll of a Check with Advantage is a use of the round, and a passed one is not offered it', () => {
    const go = (...d: number[]): Table => on(['E..P....'], { E: enemy({ rules: ['fx.test.will'] }), P: psi(['iron-mind']) }).start('E').say('Iron Mind').dice(...d.map((x): [number, number] => [20, x])).act(ab('fx.test.will', 'puppet'), 'P');
    const t = go(2, 19), u = go(2, 3, 2, 19);
    expect([named(t, 'Iron Mind'), t.left, u.evs('check').at(-1)!.ok, u.left]).toEqual([false, 0, true, 0]);
  });
  it('tal.psion.mindquake (3080): one who has fallen cannot be chosen beside one who stands, and the one who stands is Stunned', () => {
    const t = on(['P.A.....', '..B.....'], { P: psi(['mindquake']), A: { m: 'mon.goblin', hp: 1 }, B: { m: 'mon.orc' } }).start('P').say('yes', 'yes', 'yes').dice([20, 15], [6, 2]).act(pw(A1), ['A', 'B']);
    expect([t.u('A').at === 'in', has(t, 'B', 'stunned'), t.left]).toEqual([false, true, 0]);
  });
  it('tal.psion.mindquake (3080): one whom Psychic Echo has damaged was not damaged by the Psychic Ability', () => {
    const t = on(['P.A.....', '..B.....'], { P: psi(['psychic-echo', 'mindquake']), A: { m: 'mon.orc' }, B: { m: 'mon.orc' } }).start('P').say('yes', 'yes', 'yes').say('B').dice([20, 15], [6, 2], [6, 1]).act(pw(A1), 'A');
    expect([has(t, 'A', 'stunned'), has(t, 'B', 'stunned'), t.evs('damage').length, t.left]).toEqual([true, false, 2, 0]);
  });
  it('tal.psion.mindquake (3080): not after an Arcane Spell, nor when nothing was dealt, and either leaves the use', () => {
    C.addRule('fx.test.calm', 'fx.test.calm', { name: 'Calm', mods: [{ q: 'immune', v: 'psychic' }] });
    const t = on(['P.A.....', '..B.....'], { P: psi(['mindquake'], { ap: 9 }), A: { m: 'mon.orc', rules: ['fx.test.calm'] }, B: { m: 'mon.orc' } }).start('P').say('yes', 'yes', 'yes');
    t.dice([20, 15], [6, 2]).act(pw(BOLT), 'B');
    expect(has(t, 'B', 'stunned')).toBe(false);
    t.dice([20, 15], [6, 2]).act(pw(A1), 'A');
    expect(has(t, 'A', 'stunned')).toBe(false);
    t.dice([20, 15], [6, 2]).act(pw(A1), 'B');
    expect([has(t, 'B', 'stunned'), t.left]).toEqual([true, 0]);
  });
  it('tal.psion.mindquake (3080): the next activation has its own use', () => {
    const t = on(['P.A.....'], { P: psi(['mindquake']), A: enemy({ ap: 3 }) }).start('P').say('yes', 'yes', 'yes').dice([20, 15], [6, 2], [20, 2], [20, 2]).act(pw(A1), 'A');
    t.dice([20, 15], [6, 2]).act(pw(A1), 'A');
    expect([t.u('A').ap, t.left]).toEqual([2, 0]);
    t.end().round().start('P').say('yes', 'yes', 'yes').dice([20, 15], [6, 2], [20, 2], [20, 2]).act(pw(A1), 'A');
    expect([t.u('A').ap, t.left]).toEqual([2, 0]);
  });
  const offers = (t: Table, what: string): boolean => (t.ask?.options ?? []).some((o) => (o.id + o.label).includes(what));
  it('tal.trickster.smoke-and-mirrors (3105): without Cover the harmful spell has ended Hidden, and the Shift does not bring it back', () => {
    const t = stop(on(['P..E....'], { P: trick(['smoke-and-mirrors'], { hidden: true }, [BOLT]), E: enemy() }).start('P')).dice([20, 15], [6, 2], [6, 1]).act(pw(BOLT), 'E');
    take(t, 'Smoke and Mirrors');
    slip(t, [0, 1]);
    nay(t);
    expect([at(t, 'P'), has(t, 'P', 'hidden')]).toEqual([[0, 1], false]);
  });
  // A 4 leaves them Knocked Out (1828).
  it('tal.trickster.smoke-and-mirrors (3105): not for a caster whom their own spell has Knocked Out, and Dazzle Strike neither', () => {
    const t = stop(on(['PE......'], { P: trick(['smoke-and-mirrors', 'dazzle-strike'], { hp: 1 }, [FLAME]), E: enemy() }).start('P')).dice([20, 15], [6, 2], [20, 4, 'Injuries']).act(pw(FLAME), ['P', 'E']);
    let seen = false;
    for (let n = 0; n < 8 && t.ask && t.ask.domain !== 'act'; n++) { seen ||= offers(t, 'Smoke and Mirrors') || offers(t, 'Dazzle Strike'); t.answer(t.ask.options.at(-1)!.id); }
    expect([t.u('P').hp, seen]).toEqual([0, false]);
  });
  it('tal.trickster.smoke-and-mirrors (3105): a spell cast as a Reaction counts, in the activation of an enemy', () => {
    const t = stop(on(['PE......'], { P: trick(['smoke-and-mirrors'], {}, [GUARD]), E: enemy({ ap: 3, plain: [0, 3, 0, 0], rec: { items: DAGGER } }) }).start('E')).dice([20, 15], [4, 2]).act('attack:0', 'P');
    take(t, 'spell-shield');
    let n = 0, seen = 0;
    for (; n < 9 && t.ask && t.ask.domain !== 'act'; n++) { if (offers(t, 'Smoke and Mirrors')) seen++; t.answer(t.ask.options.at(-1)!.id); }
    expect(seen).toBe(1);
  });
  it('tal.trickster.smoke-and-mirrors (3105): not after a Divine Prayer', () => {
    const t = stop(on(['P..E....'], { P: trick(['smoke-and-mirrors', 'dazzle-strike'], {}, [HOLY]), E: enemy() }).start('P')).dice([20, 15], [6, 2]).act(pw(HOLY), 'E');
    expect([t.ask?.domain, t.left]).toEqual(['act', 0]);
  });
  it('tal.trickster.dazzle-strike (3111): Hidden again by Smoke and Mirrors before it, the attack has its Advantage', () => {
    const t = stop(on(['P..E....', '.w......'], { P: trick(['smoke-and-mirrors', 'dazzle-strike'], { hidden: true }, [BOLT]), E: enemy() }).start('P')).dice([20, 15], [6, 2], [6, 1]).act(pw(BOLT), 'E');
    take(t, 'Smoke and Mirrors');
    slip(t, [0, 1], [0, 2]);
    expect([has(t, 'P', 'hidden'), offers(t, 'Dazzle Strike')]).toEqual([true, true]);
  });
  it('tal.trickster.dazzle-strike (3111): the spell that does not break Hidden (3117) leaves the attack its Advantage', () => {
    const t = stop(on(['PE......'], { P: trick(['dazzle-strike', 'ascendant-deception'], { hidden: true }, [BOLT]), E: enemy() }).start('P'));
    // Advantage on the Casting Check (3117) and on both damage rolls (Hidden).
    t.dice([20, 15], [20, 3], [6, 2], [6, 1], [4, 2], [4, 1]).act(pw(BOLT), 'E');
    take(t, 'Dazzle Strike');
    nay(t);
    expect([t.u('E').hp, t.left]).toEqual([20 - 2 - 5, 0]);
  });
});

describe('sweep 2: Mind Spear and a zone (R-77)', () => {
  it('sweep tal.psion.mind-spear (3066): 3 once for each casting and combatant, also when its zone hurts them again', () => {
    const id = 'pow.psychic.reality-pin', was = C.powers.get(id)!;
    own(id, { target: [{ t: 'area', shape: { rect: [3, 3] }, range: 12 }], do: [{ op: 'zone', at: 'area', until: 'adventure', name: 'Ground', rule: { name: 'Ground', on: [{ at: 'actStart', who: 'any', do: [{ op: 'damage', to: 'self', roll: '1d4', type: 'psychic' }] }] } }] });
    const t = table({ rows: ['P...A...'], who: { P: { plain: [0, 0, 3, 0], ap: 9, nrg: 9, rec: { cls: 'cls.psion', lvl: 9, talents: ['tal.psion.mind-spear'], powers: [id] } }, A: { plain: [0, 0, 0, 0], side: 1, hp: 60, ap: 0 } } }).start('P');
    t.dice([20, 15]).act(`power:${id}`, { at: [4, 0] }).dice([4, 2]).end().start('A');
    expect(t.u('A').hp).toBe(60 - 5);
    t.end().round().dice([4, 2]).start('A');
    expect([t.u('A').hp, t.left]).toEqual([60 - 7, 0]);
    C.powers.set(id, was);
  });
});

describe('sweep 3: Mind Spear', () => {
  it('sweep 3 tal.psion.mind-spear (3066): two castings of one Power that lie in the same place each give the 3 once', () => {
    const id = 'pow.psychic.reality-pin', was = C.powers.get(id)!;
    own(id, { target: [{ t: 'area', shape: { rect: [3, 3] }, range: 12 }], do: [{ op: 'zone', at: 'area', until: 'adventure', name: 'Ground', rule: { name: 'Ground', stack: true, on: [{ at: 'actStart', who: 'any', do: [{ op: 'damage', to: 'self', roll: '1d4', type: 'psychic' }] }] } }] });
    const t = table({ rows: ['P...A...'], who: { P: { plain: [0, 0, 3, 0], ap: 9, nrg: 9, rec: { cls: 'cls.psion', lvl: 9, talents: ['tal.psion.mind-spear'], powers: [id] } }, A: { plain: [0, 0, 0, 0], side: 1, hp: 60, ap: 0 } } }).start('P');
    t.dice([20, 15], [20, 15]).act(`power:${id}`, { at: [4, 0] }).act(`power:${id}`, { at: [4, 0] }).dice([4, 2], [4, 1]).end().start('A');
    expect([t.u('A').hp, t.left]).toEqual([60 - 5 - 4, 0]);
    t.end().round().dice([4, 2], [4, 1]).start('A');
    expect([t.u('A').hp, t.left]).toEqual([60 - 9 - 3, 0]);
    C.powers.set(id, was);
  });
});
