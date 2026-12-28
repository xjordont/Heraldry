// Engine checks for RC531 (lane fix1): Attacking Scenario Objects (11122) and Touching Objects (11128).
import { beforeAll, describe, expect, it } from 'vitest';
import { load, scene, type Scene } from './kit.ts';

beforeAll(async () => { await load('scn-ashlands-3', 'scn-sun-drowned-3', 'scn-mire-2', 'sec-pale-city'); });

const SWORD = { items: [{ e: 'wpn.longsword', q: 1 }] };
const rec = { A1: SWORD, A2: SWORD, B1: SWORD, B2: SWORD };
/** The letter of the party that has this role. */
const of = (t: Scene, role: string): 'A' | 'B' => ((t.s.scen.roles as string[])[0] === role ? 'A' : 'B');
const body = (t: Scene, k: string): number => t.obj(k).body![0];
/** Whoever stands beside the object, in their own activation: why an attack on it is illegal, or null. */
const swing = (t: Scene, who: string, k: string): string | null => t.put(who, k).start(who).no('attack:0', body(t, k) as never);

describe('rule.10.attacking-scenario-objects (11122)', () => {
  it('rule.10.attacking-scenario-objects (11122): Party A may attack a Binding Point, though only Party B may force one (Breaking a Binding Point (Party B), 13011)', () => {
    const t = scene('scn.ashlands-6', { lvl: 2, mode: 'pvpve', size: 2, variants: ['role:Sealers,Openers'], rec }).clear();
    const a = of(t, 'Sealers'), b = a === 'A' ? 'B' : 'A';
    expect(swing(t, `${a}1`, 'bp2')).toBeNull();
    expect(t.no(t.way('bp2', 'breaking-a-binding-point#act.force'))).not.toBeNull();
    t.end();
    expect(swing(t, `${b}1`, 'bp1')).toBeNull();
    expect(t.no(t.way('bp1', 'breaking-a-binding-point#act.force'))).toBeNull();
  });
  it('rule.10.attacking-scenario-objects (11122): the Jailers, Party A, may attack a Glyphic Stone (Shatter (Party B), 14330), and the Liberators may not Reinforce one', () => {
    const t = scene('scn.sun-drowned-6', { lvl: 2, mode: 'pvpve', size: 2, rec }).clear();
    const jail = of(t, 'Jailers'), free = jail === 'A' ? 'B' : 'A';
    expect(swing(t, `${jail}1`, 'gs1')).toBeNull();
    t.end();
    expect(swing(t, `${free}1`, 'gs2')).toBeNull();
    expect(t.no(t.way('gs2', 'reinforce'))).not.toBeNull();
  });
  it('rule.10.attacking-scenario-objects (11122): the Corruptors may attack the Heartwood (Destroying the Heartwood (Party A), 14635), and when it falls Party A, the Cleansers, still gains the Coins', () => {
    const t = scene('scn.mire-4', { lvl: 1, mode: 'pvpve', size: 2, rec }).clear();
    const cl = of(t, 'Cleansers'), co = cl === 'A' ? 'B' : 'A', side = (p: string): 0 | 1 => (p === 'A' ? 0 : 1);
    expect(swing(t, `${co}1`, 'hw')).toBeNull();
    const coins = (p: string): number => ((t.s.parties[side(p)]?.coins ?? []) as { n: number }[]).reduce((n, c) => n + c.n, 0);
    const was = [coins(cl), coins(co)];
    t.hurt(body(t, 'hw') as never, `${co}1`, 999);
    // 8 x (2 + 4 x 1) = 48 for the Cleansers, nothing for the Corruptors who felled it.
    expect([coins(cl) - was[0], coins(co) - was[1]]).toEqual([48, 0]);
  });
});

describe('rule.10.touching-objects (11128)', () => {
  const saints = (t: Scene) => t.s.units.filter((u) => u.key === 'mon.broken-saint-revenant');
  const awake = (t: Scene): boolean => t.s.groups[saints(t)[0].group - 1].awake;
  it('rule.10.touching-objects (11128): standing beside the altar and the Reliquary is no touch; picking a Bone Fragment up is, and so wakes the Saints (12903)', () => {
    const t = scene('scn.ashlands-5', { lvl: 2, mode: 'pve', size: 2 }).clear();
    t.put('A1', 'rel').start('A1').end();
    expect(awake(t)).toBe(false);
    t.put('A2', 'bf1').start('A2').act(t.way('bf1'));
    expect([t.obj('bf1').held, awake(t)]).toEqual([t.id('A2'), true]);
  });
});
