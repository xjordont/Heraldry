// RC531 audit, job 10: chapter 5, the ancestries and Trinkets, Salttide's Reckoning, the Serpent's Sunken Hoard, the Chasm Crossing, Mage Hand, and
// Clairvoyant Sweep, each where its text changed from RC529. Every expected number is worked out by hand from the RC531 line in the name.
import { beforeAll, describe, expect, it } from 'vitest';
import { load, scene } from '../scenario/kit.ts';
import { C, table, type Table, type Who } from '../kit.ts';
import { flag } from '../../src/engine/query.ts';
import { G2 } from '../../src/engine/space.ts';
import { addObj } from '../../src/scenarios/objects.ts';
import type { RuleSpec } from '../../src/engine/types.ts';

beforeAll(async () => { await load('ancestries', 'arcane-1', 'psychic-2', 'scn-mire-3', 'scn-undermarches-1'); });

const FX = 'fx.audit-rc531-10.';
let n = 0;
const rule = (name: string, spec: RuleSpec): string => { const id = `${FX}${name}${n++}`; C.addRule(id, id, { name, ...spec }); return id; };
const foe = (x: Partial<Who> = {}): Who => ({ plain: [0, 0, 0, 0], side: 1, hp: 40, ap: 0, ...x });
const put = (rows: string[], who: Record<string, Who>): Table => table({ rows, who }).set((s) => { for (const u of s.units) delete u.x?.martial; });
const lost = (t: Table, who: string): number => t.u(who).hpMax - t.u(who).hp;
const at = (t: Table, who: string): [number, number] => { const { sq } = t.u(who), w = t.s.map.w; return [sq % w, (sq / w) | 0]; };

/* ------------------------------------------------ chapter 5 */

describe('chapter 5', () => {
  it('rule.5-2 (1594): rules that add base damage dice add none to an attack of flat damage', () => {
    // Unarmed Combat deals 1 + STR 3 = 4 blunt and rolls no die. A rule that adds a base die, and a Sleeping target (one more base die for a melee attack), add none.
    const more = rule('more', { mods: [{ q: 'baseDice', v: 1 }] });
    const t = put(['AB'], { A: { plain: [3, 0, 0, 0], ap: 3, rules: [more] }, B: foe({ cond: { sleeping: true } }) }).start('A').dice().act('nat:wpn.unarmed-combat', 'B');
    expect([lost(t, 'B'), t.evs('damage.roll').flatMap((e) => (e as unknown as { dice?: unknown[] }).dice ?? []).length]).toEqual([4, 0]);
  });
  it('rule.5-4-1 (1632): damage that another rule deals because of an attack gains none of the attack\'s bonuses', () => {
    // Longsword 1d10 with a free hand (Versatile) + STR 3, and +3 to attacks: 8 + 3 + 3 = 14. Then 4 slashing after the attack resolves, as its own source: 4, not 7.
    const plus = rule('plus', { mods: [{ q: 'dmg', v: 3, if: 'atk.attack' }] });
    const late = rule('late', { on: [{ at: 'attackDone', if: 'atk.attack', do: [{ op: 'damage', to: 'tgt', roll: '4', type: 'slashing' }] }] });
    const t = put(['AB'], { A: { plain: [3, 0, 0, 0], ap: 3, rules: [plus, late], rec: { items: [{ e: 'wpn.longsword', q: 1 }] } }, B: foe({ hp: 60 }) }).start('A').dice([10, 8]).act('attack:0', 'B');
    expect(lost(t, 'B')).toBe(8 + 3 + 3 + 4);
  });
});

/* ------------------------------------------------ ancestries and Trinkets */

describe('ancestries and Trinkets', () => {
  it('trinket.5 (2249): a fall of 6" or less costs no HP and no Prone, also where the landing had to be moved', () => {
    const t = put(['A'], { A: { plain: [0, 0, 0, 0], rec: { items: [{ e: 'trinket.5', q: 1 }] } } }), a = t.id('A');
    const kept = (k: string, d: number, moved: number): boolean => flag(t.s, 'custom', a, { e: { k, d, moved } });
    expect([kept('noFallLoss', 6, 2), kept('noFallProne', 6, 2), kept('noFallLoss', 6, 0)]).toEqual([true, true, true]);
    expect([kept('noFallLoss', 7, 0), kept('noFallProne', 7, 2)]).toEqual([false, false]);
  });
  it('anc.ratkin.teeth (2405): Teeth are never a Primary Weapon or an Off-Hand Weapon, with or without a weapon in hand', () => {
    // 1d4 + DEX 3. A rule that rewards the Primary Weapon (+5) or the Off-Hand Weapon (+7) adds nothing.
    const fav = rule('fav', { mods: [{ q: 'dmg', v: 5, if: 'atk.primary' }, { q: 'dmg', v: 7, if: 'atk.offhand' }] });
    for (const items of [[], [{ e: 'wpn.dagger', q: 1 }]]) {
      const t = put(['AB'], { A: { plain: [0, 3, 0, 0], ap: 3, rules: [fav], rec: { anc: 'anc.ratkin', items } }, B: foe() }).start('A').dice([4, 2]).act('nat:anc.ratkin.teeth', 'B');
      expect(lost(t, 'B')).toBe(2 + 3);
    }
    // The Dagger itself is the Primary Weapon: 1d4 + DEX 3 + 5.
    const d = put(['AB'], { A: { plain: [0, 3, 0, 0], ap: 3, rules: [fav], rec: { anc: 'anc.ratkin', items: [{ e: 'wpn.dagger', q: 1 }] } }, B: foe() }).start('A').dice([4, 2]).act('attack:0', 'B');
    expect(lost(d, 'B')).toBe(2 + 3 + 5);
  });
});

/* ------------------------------------------------ Salttide's Reckoning and the Serpent's Sunken Hoard */

const SAL = 'mon.edrava-salttide';
const open = (w = 20, h = 12): string[] => Array.from({ length: h }, () => '.'.repeat(w));
const lay = (l: Record<string, [number, number]>): string[] => { const r = open().map((x) => x.split('')); for (const k in l) r[l[k][1]][l[k][0]] = k; return r.map((x) => x.join('')); };
const plain: Who = { plain: [0, 0, 0, 0], hp: 60 };
const salt = (l: Record<string, [number, number]>, who: Record<string, Who>, pact: boolean): Table =>
  table({ rows: lay(l), who: { S: { m: SAL }, ...who } } as never).set((s) => { s.scen.roles = ['Cursebreakers', 'Power Usurpers']; if (pact) s.scen.pact = 1; });

describe("Salttide's Pact and the placement of an area", () => {
  const B = { ...plain, side: 1 as const };
  it('mon.edrava-salttide.target-priority (14686): under the Pact, Party B does not count where Salttide places a cloud', () => {
    // A cloud would take in A and both of Party B. Without the Pact that is three enemies, and Salttide makes the cloud.
    const l: Record<string, [number, number]> = { S: [0, 5], A: [5, 5], B: [4, 5], C: [6, 5] };
    expect(salt(l, { A: plain, B, C: B }, false).free().start('S').s.zones.map((z) => z.name)).toEqual(['Salttide Cloud']);
    // Under the Pact only A counts, which is not two enemies (14584): the roots go to A, the nearest valid enemy.
    expect(salt(l, { A: plain, B, C: B }, true).free().start('S').s.zones.map((z) => z.name)).toEqual(['Grasping Roots']);
  });
  it('mon.edrava-salttide (14686): a cloud placed for two of Party A still covers Party B where it lies', () => {
    const t = salt({ S: [0, 5], A: [4, 5], B: [5, 5], D: [7, 5] }, { A: plain, B, D: plain }, true).free().start('S');
    const z = t.s.zones.find((x) => x.name === 'Salttide Cloud') as unknown as { cells: number[] } | undefined;
    expect(z).toBeTruthy();
    expect(['A', 'B', 'D'].map((w) => z!.cells.includes(t.u(w).sq))).toEqual([true, true, true]);
  });
  it('mon.great-swamp-serpent (14772): the Serpent is a Beast', () => {
    const t = table({ rows: ['W..A'], who: { W: { m: 'mon.great-swamp-serpent' }, A: plain } } as never);
    expect(t.u('W').tags ?? []).toContain('beast');
  });
});

/* ------------------------------------------------ the Chasm Crossing */

describe('the Chasm Crossing', () => {
  it('scn.undermarches-2 (13116): apart from the Chasm, its Ledges, and the rock alcoves of the Chests, the battlefield is Open Terrain', () => {
    for (const seed of [1, 2, 3, 4]) {
      const t = scene('scn.undermarches-2', { size: 2, seed }), g = G2(t.s), names = new Set<string>();
      for (let q = 0; q < g.n; q++) if (g.type[q] !== 0) names.add(t.s.map.features[g.feat[q]]?.name ?? '?');
      expect([...names].filter((x) => !/^(Chasm|Ledge|Crumbling Ledge|Alcove|Alcove wall)$/.test(x))).toEqual([]);
      for (const c of t.s.objs.filter((o) => o.kind === 'chest')) expect(t.s.map.features[g.feat[c.sq]]?.name).toBe('Alcove');
    }
  });
});

/* ------------------------------------------------ Mage Hand and Clairvoyant Sweep */

describe('Mage Hand and Clairvoyant Sweep', () => {
  const FULL = rule('full', { mods: [{ q: 'nrgMax', v: 20 }] });
  const mage = (p: string[]): Who => ({ plain: [0, 0, 2, 0], ap: 9, nrg: 20, luck: 0, lvl: 5, rules: [FULL], rec: { powers: p } });
  it('pow.arcane.mage-hand (5556): an object is moved to another space, never left where it lies, and never into anybody\'s possession', () => {
    const hand = (): Table => put(['A.....C.'], { A: mage(['pow.arcane.mage-hand']), C: { plain: [0, 0, 0, 0] } }).run((g) => { addObj(g, { at: 3, kind: 'loot', name: 'Crate', key: 'crate', carry: true }); }).start('A');
    expect(hand().no('power:pow.arcane.mage-hand', { o: [0] }, [3, 0])).not.toBeNull();
    const onto = hand();
    if (onto.no('power:pow.arcane.mage-hand', { o: [0] }, [6, 0]) === null) onto.dice([20, 15]).act('power:pow.arcane.mage-hand', { o: [0] }, [6, 0]);
    expect(onto.s.objs[0].held).toBe(-1);
    const t = hand().dice([20, 15]).act('power:pow.arcane.mage-hand', { o: [0] }, [5, 0]);
    expect([t.s.objs[0].sq, t.s.objs[0].held]).toEqual([5, -1]);
  });
  it('pow.psychic.clairvoyant-sweep (7409): one who is Hidden again is seen while within 12", and not once farther off, whom the caster saw before', () => {
    const t = put([`A.......B.....`], { A: mage(['pow.psychic.clairvoyant-sweep', 'pow.psychic.psychic-lance']), B: foe({ hidden: true, hp: 60 }) });
    t.start('A').dice([20, 15]).act('power:pow.psychic.clairvoyant-sweep');
    expect(t.no('power:pow.psychic.psychic-lance', 'B')).toBeNull();
    const hide = (sq: number): Table => t.set((s) => { const u = s.units[t.id('B')]; u.sq = sq; if (!u.cond.some((c) => c.c === 'hidden')) u.cond.push({ c: 'hidden', by: -1 } as never); });
    expect([at(hide(13), 'B'), t.no('power:pow.psychic.psychic-lance', 'B') !== null]).toEqual([[13, 0], true]);
    expect([at(hide(8), 'B'), t.no('power:pow.psychic.psychic-lance', 'B')]).toEqual([[8, 0], null]);
  });
});
