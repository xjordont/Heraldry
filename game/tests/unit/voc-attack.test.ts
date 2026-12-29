// The words with which rules speak about an attack: what it is made with, whom it hits, what is on the weapon, and what a defender may do about it.
import { beforeAll, describe, expect, it } from 'vitest';
import { C, legal, ready, table, type Table } from '../kit.ts';
import type { ActSpec, RuleSpec } from '../../src/engine/types.ts';

const ID = 'fx.voc-attack.';
/** A rule under a name of this file, for `rules` of a combatant. */
const rule = (name: string, spec: RuleSpec): string => { C.addRule(ID + name, ID + name, { name, ...spec }); return ID + name; };
/** The rule or the use of a printed item, as this file has it. */
const own = (id: string, spec: RuleSpec): string => { C.addRule(id, id, spec); return id; };
const use = (id: string, a: ActSpec): string => { C.uses.set(id, C.addAct(`${id}#use`, id, a)); return id; };
type One = Record<string, unknown>;
type Abs = [number, number, number, number];
const hero = (items: string[], x: One = {}, ab: Abs = [3, 0, 0, 0]): One => ({ plain: ab, rec: { items: items.map((e) => ({ e, q: 1 })) }, ...x });
const foe = (x: One = {}): One => ({ plain: [0, 0, 0, 0], side: 1, ...x });
const put = (rows: string[], who: Record<string, One>, x: One = {}): Table => table({ rows, who, ...x } as never);
const types = (t: Table): string[] => (t.evs('attack').at(-1) as unknown as { types: string[] }).types;
const button = (t: Table, id: string) => legal.actions(t.s, t.s.ask!.u).find((x) => x.id === id);
const asked = (t: Table, what: string): boolean => t.asked.some((q) => q.options.some((o) => o.id.includes(what)));
const lost = (t: Table, who: string): number => t.u(who).hpMax - t.u(who).hp;

beforeAll(async () => { await ready('poison-1'); });

describe('what an attack is made with', () => {
  it('atk.primary (2733): Martial Supremacy adds a die to the Primary Weapon, not to the other weapon of a Light pair', () => {
    const r = rule('supremacy', { mods: [{ q: 'baseDice', v: 1, if: 'atk.weapon && atk.primary' }] });
    const t = put(['.AB.....'], { A: hero(['wpn.dagger', 'wpn.dagger'], { rules: [r] }, [0, 3, 0, 0]), B: foe({ ap: 0 }) }).start('A');
    t.say('0').dice([4, 2], [4, 3], [4, 1]).act('attack:0+1', 'B');
    expect(t.left).toBe(0);
    expect(lost(t, 'B')).toBe(2 + 3 + 3);
    // The other dagger alone is the Off-Hand Weapon: one die.
    t.dice([4, 2]).act('attack:1', 'B');
    expect(t.left).toBe(0);
  });
  it('atk.weapon (3221): a Wild Shape attack is no weapon for a rule that does not name natural attacks', () => {
    const r = rule('weaponOnly', { mods: [{ q: 'dmg', v: 2, if: 'atk.weapon' }, { q: 'dmg', v: 1, if: 'atk.attack' }] });
    const t = put(['.AB.....'], { A: hero(['wpn.dagger'], { rules: [r] }, [0, 0, 0, 0]), B: foe() }).set((s) => { s.units[0].nat = ['tal.druid.wild-shape.wolf.bite']; }).start('A');
    t.dice([6, 2]).act('nat:tal.druid.wild-shape.wolf.bite', 'B');
    expect(lost(t, 'B')).toBe(2 + 1);
    t.dice([4, 2], [4, 3]).act('attack:0', 'B');
    expect(lost(t, 'B')).toBe(3 + 2 + 1 + 2);
  });
  it('anc.ratkin.teeth (2338): 1d4 piercing with Finesse and DEX, a melee weapon, and not the Primary Weapon', () => {
    const r = rule('teeth', { mods: [{ q: 'dmg', v: 1, if: "atk.weapon && atk.melee && atk.trait('finesse') && atk.ab == 'DEX'" }, { q: 'dmg', v: 5, if: 'atk.primary' }] });
    const t = put(['.AB.....'], { A: hero([], { rules: [r] }, [3, 2, 0, 0]), B: foe() }).set((s) => { s.units[0].nat = ['anc.ratkin.teeth']; }).start('A');
    t.dice([4, 3]).act('nat:anc.ratkin.teeth', 'B');
    expect(lost(t, 'B')).toBe(3 + 2 + 1);
    expect(types(t)).toEqual(['piercing']);
  });
  it('atk.hasType with two Light weapons (2628): each weapon is asked about its own damage', () => {
    // Weapon Specialist: "melee weapon attacks that deal piercing damage" are those with the dagger, and not those with the shortsword.
    const r = rule('specialist', { mods: [{ q: 'dmg', v: 2, if: "atk.melee && atk.weapon && atk.hasType('piercing')" }] });
    const pair = (): Table => put(['.AB.....'], { A: hero(['wpn.dagger', 'wpn.shortsword'], { rules: [r] }, [3, 3, 0, 0]), B: foe({ ap: 0 }) }).start('A');
    expect(lost(pair().say('1').dice([4, 2], [6, 3]).act('attack:0+1', 'B'), 'B')).toBe(3 + 3);
    expect(lost(pair().say('0').dice([4, 2], [6, 3]).act('attack:0+1', 'B'), 'B')).toBe(2 + 3 + 2);
  });
  it('gen.heavy-strike (2625): only a two-handed weapon that uses STR, chosen before the cost is paid', () => {
    const WITH = "atk.weapon && atk.twoHanded && atk.ab == 'STR'";
    const r = rule('heavyStrike', { acts: [{ id: 'strike', name: 'Heavy Strike', cost: { ap: 2 }, target: [{ t: 'unit', who: 'enemy', attack: { how: 'melee', with: WITH } }], do: [{ op: 'attack', who: 'self', at: 't0', how: 'melee', with: WITH, mods: [{ q: 'baseDice', v: 1 }] }] }] });
    const act = `ability:${r}#act.strike`, at = (w: string, row = '.AB.....'): Table => put([row], { A: hero([w], { rules: [r] }, [5, 0, 0, 0]), B: foe() }).start('A');
    const t = at('wpn.greataxe');
    t.dice([12, 4], [12, 5]).act(act, 'B');
    expect(lost(t, 'B')).toBe(4 + 5 + 1 + 5);
    expect(t.u('A').ap).toBe(1);
    // A Longsword in both hands is Versatile, not two-handed (R-15), and a bow uses DEX.
    expect(at('wpn.longsword').no(act, 'B')).toBe('No weapon in hand can make that attack.');
    expect(at('wpn.longbow').no(act, 'B')).toBeTruthy();
    expect(at('wpn.greataxe', '.A...B..').no(act, 'B')).toBe('Out of reach.');
    expect(button(at('wpn.longsword'), act)!.no).toBeTruthy();
  });
  it('tal.berserker.hewing-strike (2800): one more attack with the same weapon', () => {
    const r = rule('hewing', { on: [{ at: 'attackDone', if: "e('zero') > 0 && atk.melee && atk.weapon", once: 'act', may: 'Hewing Strike', cost: { ap: 1 }, do: [{ op: 'attack', who: 'self', at: 'choose', how: 'melee', same: true }] }] });
    const t = put(['.CB.....', '.A......'], { A: hero(['wpn.dagger', 'wpn.shortsword'], { rules: [r] }), B: { m: 'mon.goblin', hp: 1 }, C: foe() }).start('A');
    t.say('yes').dice([6, 2], [6, 3], [6, 4]).act('attack:1', 'B');
    expect(t.left).toBe(0);
    expect(t.evs('attack').map((e) => (e as unknown as { ent: string }).ent)).toEqual(['wpn.shortsword', 'wpn.shortsword']);
    expect(lost(t, 'C')).toBe(3 + 3);
  });
});

describe('choices at the declaration of an attack', () => {
  const blessed = (): string => rule('blessed', { atkOpts: [{ id: 'blessed', label: 'Blessed Weapon: holy damage', if: 'atk.weapon' }], mods: [{ q: 'dmgType', v: 'holy', if: "pick('blessed')" }] });
  it('tal.cleric.blessed-weapon (2959): holy instead of the normal type, before anybody may react', () => {
    const wrath = rule('wrath', { mods: [{ q: 'dmg', v: 2, type: 'holy', if: "atk.hasType('holy')" }] });
    const at = (): Table => put(['.AB.....'], { A: hero(['wpn.mace'], { rules: [blessed(), wrath] }), B: foe({ plain: [1, 0, 0, 0], rec: { items: [{ e: 'shd.round-shield', q: 1 }] } }) }).start('A');
    const t = at();
    expect(button(t, 'attack:0')!.opts?.map((o) => o.id)).toEqual(['blessed']);
    t.dice([6, 3]).act('attack:0', 'B', { opts: ['blessed'] });
    expect(types(t)).toEqual(['holy']);
    // Wrath of Faith (2951) sees the holy damage, and Block has nothing to say about it.
    expect(lost(t, 'B')).toBe(3 + 3 + 2);
    expect(asked(t, 'react.block')).toBe(false);
    const u = at();
    u.dice([6, 3]).act('attack:0', 'B');
    expect(types(u)).toEqual(['blunt']);
    expect(asked(u, 'react.block')).toBe(true);
  });
  it('refuses an option that nobody offers', () => {
    const t = put(['.AB.....'], { A: hero(['wpn.mace'], { rules: [blessed()] }), B: foe() }).start('A');
    expect(t.no('attack:0', 'B', { opts: ['blessed'] })).toBe(null);
    expect(t.no('attack:0', 'B', { opts: ['theurge'] })).toBeTruthy();
    expect(() => rule('bad', { atkOpts: [{ id: 'sweep', label: 'No' }] })).toThrow();
    expect(() => rule('bad', { atkOpts: [{ id: 'x', label: 'No', when: 'always' } as never] })).toThrow(/unknown key/);
  });
  it('tal.cleric.battle-theurge (2957): once per round, only with blunt melee attacks, and also for an attack that a rule grants', () => {
    const r = rule('theurge', { atkOpts: [{ id: 'theurge', label: 'Battle Theurge', if: "atk.melee && atk.weapon && atk.hasType('blunt')", limit: 'round' }], mods: [{ q: 'dmgType', v: 'holy', if: "pick('theurge')" }] });
    const free = rule('free', { acts: [{ id: 'go', name: 'Go', cost: { ap: 1 }, target: [{ t: 'unit', who: 'enemy', range: 'melee' }], do: [{ op: 'attack', who: 'self', at: 't0', how: 'melee' }] }] });
    const t = put(['.AB.....'], { A: hero(['wpn.mace'], { rules: [r, free] }), B: foe({ hp: 60 }) }).start('A');
    t.say('theurge').dice([6, 3]).act(`ability:${free}#act.go`, 'B');
    expect(types(t)).toEqual(['holy']);
    expect(button(t, 'attack:0')!.opts ?? []).toEqual([]);
    expect(t.no('attack:0', 'B', { opts: ['theurge'] })).toBeTruthy();
    t.end().round().start('A');
    expect(t.no('attack:0', 'B', { opts: ['theurge'] })).toBe(null);
    const s = put(['.AB.....'], { A: hero(['wpn.shortsword'], { rules: [r] }), B: foe() }).start('A');
    expect(s.no('attack:0', 'B', { opts: ['theurge'] })).toBeTruthy();
  });
});

describe('whom an attack hits', () => {
  // A Glaive reaches B and C. Sweep rolls its one die with Disadvantage.
  const sweep = (a: One, b: One = {}, c: One = {}): Table => put(['..B.....', '.A......', '..C.....'], { A: hero(['wpn.glaive'], a, [3, 1, 0, 0]), B: foe(b), C: foe(c) }).start('A');
  it('attackHit (4752): a Critical Hit Immobilizes each target that did not Dodge', () => {
    const r = rule('gorgon', { on: [{ at: 'attackHit', if: "e('crit')", do: [{ op: 'cond', to: 'tgt', c: 'immobilized', until: 'roundEnd' }] }] });
    const cond = (t: Table, u: string): boolean => t.u(u).cond.some((x) => x.c === 'immobilized');
    const t = sweep({ rules: [r] }).dice([10, 10], [10, 10], [10, 4]).act('attack:0', 'B', { opts: ['sweep'] });
    expect([cond(t, 'B'), cond(t, 'C')]).toEqual([true, true]);
    const u = sweep({ rules: [r] }).say('react.dodge').dice([10, 10], [10, 10], [10, 4], [20, 19]).act('attack:0', 'B', { opts: ['sweep'] });
    expect([cond(u, 'B'), cond(u, 'C')].sort()).toEqual([false, true]);
    const v = sweep({ rules: [r] }).dice([10, 7], [10, 6]).act('attack:0', 'B', { opts: ['sweep'] });
    expect([cond(v, 'B'), cond(v, 'C')]).toEqual([false, false]);
  });
  it('tal.paladin.zealous-smite (2998): `targets` takes a Sweep as a whole, for one roll', () => {
    const r = rule('smite', { on: [{ at: 'attackRolled', once: 'act', may: 'Zealous Smite', if: 'atk.melee && atk.weapon', do: [{ op: 'extra', to: 'targets', roll: '1d4', type: 'holy' }] }] });
    const t = sweep({ rules: [r] }).say('yes').dice([10, 5], [10, 6], [4, 3]).act('attack:0', 'B', { opts: ['sweep'] });
    expect(t.left).toBe(0);
    expect([lost(t, 'B'), lost(t, 'C')]).toEqual([5 + 3 + 3, 5 + 3 + 3]);
  });
  it('tal.psion.psychic-echo (3071): `hit` is everyone who was damaged, and a query goes round each of them', () => {
    const r = rule('echo', { on: [{ at: 'attackDone', do: [{ op: 'lose', to: 'enemies(hit, 3, atk.dealtTo(it) == 0)', roll: '1' }] }] });
    // D is within 3" of C alone, E of nobody, and B takes no damage.
    const t = put(['..B.....', '.A......', '..C..D......E'], { A: hero(['wpn.glaive'], { rules: [r] }, [3, 1, 0, 0]), B: foe({ av: 30 }), C: foe(), D: foe(), E: foe() }).start('A');
    t.dice([10, 5], [10, 6]).act('attack:0', 'B', { opts: ['sweep'] });
    expect(['B', 'C', 'D', 'E'].map((x) => lost(t, x))).toEqual([1, 8, 1, 0]);
  });
  it('tal.fighter.spiked-armour (2773): dealtTo and parriedBy name one of several targets', () => {
    const r = rule('spiked', { on: [{ at: 'attackDone', who: 'enemy', if: 'adj(self, by) && (atk.dealtTo(self) > 0 || atk.parriedBy(self))', do: [{ op: 'lose', to: 'by', roll: '1' }] }] });
    const go = (c: One): Table => sweep({}, {}, { rules: [r], ...c });
    expect(lost(go({}).dice([10, 5], [10, 6]).act('attack:0', 'B', { opts: ['sweep'] }), 'A')).toBe(1);
    expect(lost(go({ av: 30 }).dice([10, 5], [10, 6]).act('attack:0', 'B', { opts: ['sweep'] }), 'A')).toBe(0);
    const c = { ...hero(['wpn.rapier'], {}, [0, 3, 0, 0]), side: 1 };
    // 7 + 3 against 5 + 3: the Parry succeeds. 1 + 3 with two dice of a natural 1 would not.
    expect(lost(go(c).say('react.parry').dice([10, 5], [10, 6], [8, 7]).act('attack:0', 'B', { opts: ['sweep'] }), 'A')).toBe(1);
  });
  it('mon.forsaken-duelist.counterthrust (8513): atk.at knows the second target of a Total Miss', () => {
    const r = rule('counterthrust', { on: [{ at: 'attackMissed', who: 'enemy', if: 'atk.melee && atk.at(self)', do: [{ op: 'damage', to: 'by', roll: '1d8 + 4', type: 'piercing' }] }] });
    const t = sweep({}, {}, { rules: [r] }).dice([10, 1], [10, 6], [8, 3]).act('attack:0', 'B', { opts: ['sweep'] });
    expect(lost(t, 'A')).toBe(3 + 4);
    const u = put(['..B.....', '.A......', '..C.....'], { A: hero(['wpn.mace']), B: foe(), C: foe({ rules: [r] }) }).start('A').dice([6, 1]).act('attack:0', 'B');
    expect(lost(u, 'A')).toBe(0);
  });
  it('atk.reacts (3028): only one of a kind of Reaction against one Source', () => {
    const r = rule('counter', { reacts: [{ id: 'counter', name: 'Counter', on: 'declare', cost: { ap: 1 }, protects: 'none', if: `atk.attack && !atk.reacts('${ID}counter#react.counter')`, do: [{ op: 'thp', to: 'self', n: 1 }] }] });
    const t = put(['.ABC....'], { A: hero(['wpn.mace']), B: foe({ rules: [r] }), C: foe({ rules: [r] }) }).start('A');
    t.say('counter', 'counter').dice([6, 3]).act('attack:0', 'B');
    expect(t.u('B').ap + t.u('C').ap).toBe(5);
  });
  it('mat.cold-iron (3621): a Sweep carries the damage against Fey for the targets who are Fey', () => {
    const r = rule('coldIron', { mods: [{ q: 'dmg', v: 2, if: 'tgt.fey' }] }), fey = (t: Table, ...l: string[]): Table => t.set((s) => { for (const x of l) s.units[t.id(x)].tags = ['fey']; });
    const hit = (t: Table): number[] => { t.dice([10, 5], [10, 6]).act('attack:0', 'B', { opts: ['sweep'] }); return [lost(t, 'B'), lost(t, 'C')]; };
    expect(hit(fey(sweep({ rules: [r] }), 'B', 'C'))).toEqual([10, 10]);
    // RC532 768: "Add a flat bonus or penalty only to the damage of the targets it applies to."
    expect(hit(fey(sweep({ rules: [r] }), 'B'))).toEqual([10, 8]);
  });
  it('itm.bulwark-of-the-ancients (4719): Cleave passes over whom the shield protects', () => {
    const r = rule('bulwark', { aura: [{ who: 'allyOrSelf', r: 1, mods: [{ q: 'custom', if: "e('k') == 'noSweep'" }] }] });
    const go = (d: One): Table => put(['..B.....', '.A......', '..CD....'], { A: hero(['wpn.battleaxe']), B: { m: 'mon.goblin', hp: 1 }, C: { m: 'mon.goblin', hp: 60 }, D: { m: 'mon.goblin', ...d } }).start('A').say('C').dice([10, 5], [10, 4], [10, 6]);
    expect(lost(go({}).act('attack:0', 'B'), 'C')).toBeGreaterThan(0);
    const t = go({ rules: [r] }).act('attack:0', 'B');
    expect(t.asked.some((q) => q.ent === 'trait.cleave')).toBe(false);
    expect(lost(t, 'C')).toBe(0);
  });
});

describe('what is on a weapon', () => {
  const HELD = { t: 'item' as const, if: "n('held') == 1", label: 'Choose the weapon' };
  const oils = (): void => {
    own('pot.t1.oil-of-lesser-sharpness', { name: 'Oil of Lesser Sharpness', mods: [{ q: 'dmg', v: 1 }] });
    use('pot.t1.oil-of-lesser-sharpness', { id: 'use', cost: { ap: 1 }, target: [HELD], do: [{ op: 'coat', item: 't0' }] });
    own('pot.t1.oil-of-arcane-stones', { name: 'Oil of Arcane Stones', mods: [{ q: 'bonusDice', v: '1d4', type: 'arcane' }] });
    use('pot.t1.oil-of-arcane-stones', { id: 'use', cost: { ap: 1 }, target: [HELD], do: [{ op: 'coat', item: 't0', until: 'adventure', uses: 3 }] });
  };
  it('pot.t1.oil-of-lesser-sharpness (4195): +1 with that weapon until the end of the round, and nothing from the bag', () => {
    oils();
    const t = put(['.AB.....'], { A: { ...hero(['wpn.dagger', 'wpn.shortsword', 'pot.t1.oil-of-lesser-sharpness'], {}, [3, 2, 0, 0]), ap: 6 }, B: foe({ hp: 60 }) }).start('A');
    t.dice([6, 3]).act('attack:1', 'B');
    expect(lost(t, 'B')).toBe(3 + 3);
    t.act('item:2', { o: [1] });
    t.dice([6, 3], [6, 4]).act('attack:1', 'B').dice([6, 3], [6, 4]).act('attack:1', 'B');
    expect(lost(t, 'B')).toBe(6 + 7 + 7);
    t.dice([4, 2], [4, 3]).act('attack:0', 'B');
    expect(lost(t, 'B')).toBe(20 + 2 + 2);
    t.free().end().round();
    expect(t.u('A').weapons[1].coat ?? null).toBe(null);
  });
  it('pot.t1.oil-of-arcane-stones (4197): the next 3 attacks before the end of the adventure', () => {
    oils();
    const t = put(['.A....B.'], { A: { ...hero(['wpn.sling', 'pot.t1.oil-of-arcane-stones'], {}, [0, 1, 0, 0]), ap: 9 }, B: foe({ hp: 60 }) }).start('A');
    t.act('item:1', { o: [0] }).end().round();
    for (let i = 0; i < 4; i++) {
      const was = lost(t, 'B');
      t.start('A').dice([4, 2], ...(i < 3 ? [[4, 3]] as [number, number][] : [])).act('attack:0', 'B');
      expect(t.left).toBe(0);
      expect(lost(t, 'B') - was).toBe(2 + 1 + (i < 3 ? 3 : 0));
      t.act('reload:0').free().end().round();
    }
    expect(t.u('A').weapons[0].coat ?? null).toBe(null);
  });
  it('4318 (R-90): a new coating is used first, the poison is used up by the attack that it joins, and the oil stays', () => {
    oils();
    const t = put(['.AB.....'], { A: { ...hero(['wpn.dagger', 'pot.t1.oil-of-lesser-sharpness', 'psn.t1.basic-venom'], {}, [0, 3, 0, 0]), ap: 6 }, B: foe() }).start('A');
    t.act('item:1', { o: [0] }).act('item:2', { o: [0] });
    t.dice([4, 2], [4, 3, 'Basic Venom']).act('attack:0', 'B');
    expect(lost(t, 'B')).toBe(2 + 3 + 3);
    expect(t.u('A').weapons[0].coat?.r).toBe('pot.t1.oil-of-lesser-sharpness');
  });
  it('psn.t5.dream-eater-venom (4439) and psn.t4.leviathan-black (4423): the coating still speaks while its own dice are counted', () => {
    own('psn.t5.dream-eater-venom', { name: 'Dream Eater Venom', mods: [{ q: 'venom', v: '4d6', type: 'poison' }, { q: 'custom', if: "e('k') == 'venomAdv' && tgt.sleeping" }] });
    own('psn.t4.leviathan-black', { name: 'Leviathan Black', mods: [{ q: 'venom', v: '4d6', type: 'poison' }, { q: 'ignoreResist', v: 'poison' }] });
    const coat = (id: string) => (s: Parameters<Parameters<Table['set']>[0]>[0]): void => { s.units[0].weapons[0].coat = { r: id, by: 0, until: { t: 'roundEnd', r: 1 } }; };
    const go = (id: string, b: One): Table => put(['.AB.....'], { A: hero(['wpn.dagger'], {}, [0, 3, 0, 0]), B: foe({ hp: 60, ap: 0, ...b }) }).set(coat(id)).start('A');
    const four = (n: number): [number, number][] => Array.from({ length: n }, () => [6, 2]);
    const t = go('psn.t5.dream-eater-venom', { cond: { sleeping: true } }).dice([4, 2], [4, 1], [4, 1], ...four(5)).act('attack:0', 'B');
    expect(t.left).toBe(0);
    const u = go('psn.t5.dream-eater-venom', {}).dice([4, 2], ...four(4)).act('attack:0', 'B');
    expect(u.left).toBe(0);
    const tough = rule('tough', { mods: [{ q: 'resist', v: 'poison' }] });
    expect(lost(go('psn.t4.leviathan-black', { rules: [tough] }).dice([4, 2], ...four(4)).act('attack:0', 'B'), 'B')).toBe(2 + 3 + 8);
    expect(lost(go('psn.t5.dream-eater-venom', { rules: [tough] }).dice([4, 2], ...four(4)).act('attack:0', 'B'), 'B')).toBe(2 + 3 + 4);
  });
  it('scr.arcane.t2.scroll-of-arcane-weapon (4518): one weapon deals arcane damage', () => {
    const r = rule('arcaneWeapon', { acts: [{ id: 'go', name: 'Go', cost: { ap: 1 }, target: [HELD], do: [{ op: 'grant', to: 'self', weapon: 't0', rule: { name: 'Arcane Weapon', mods: [{ q: 'dmgType', v: 'arcane' }] } }] }] });
    const t = put(['.AB.....'], { A: hero(['wpn.dagger', 'wpn.shortsword'], { rules: [r] }), B: foe({ hp: 60 }) }).start('A').act(`ability:${r}#act.go`, { o: [1] });
    t.act('attack:1', 'B');
    expect(types(t)).toEqual(['arcane']);
    t.act('attack:0', 'B');
    expect(types(t)).toEqual(['piercing']);
  });
  it("pow.divine.consecrate-weapon (6167): the caster chooses one of the ally's weapons", () => {
    const r = rule('consecrate', { acts: [{ id: 'go', name: 'Go', cost: { ap: 1 }, target: [{ t: 'unit', who: 'ally', range: 6 }], do: [{ op: 'grant', to: 't0', weapon: 'choose', rule: { name: 'Consecrate Weapon', mods: [{ q: 'bonusDice', v: '1d6', type: 'holy' }] } }] }] });
    const go = (...w: string[]): Table => put(['CAB.....'], { A: hero(w, {}, [3, 2, 0, 0]), B: foe({ hp: 60 }), C: { plain: [0, 0, 0, 0], rules: [r] } }).start('C').say('Shortsword').act(`ability:${r}#act.go`, 'A').end().start('A');
    const t = go('wpn.dagger', 'wpn.shortsword');
    t.dice([6, 2], [6, 4]).act('attack:1', 'B');
    expect(lost(t, 'B')).toBe(2 + 3 + 4);
    t.dice([4, 2], [4, 3]).act('attack:0', 'B');
    expect(lost(t, 'B')).toBe(9 + 2 + 2);
    // With one weapon there is nothing to ask, and with none there is nothing to grant.
    expect(go('wpn.shortsword').asked.some((q) => /which weapon/.test(q.title))).toBe(false);
    expect(go().u('A').rules).toEqual([]);
  });
  it('itm.serpents-fangs (4766): one item in two hands is two Light weapons, each with a coating of its own', () => {
    oils();
    own('itm.serpents-fangs', { name: "Serpent's Fangs", on: [{ at: 'attackDamaged', if: 'tgt.living', do: [{ op: 'cond', to: 'tgt', c: 'poisoned', d: 6 }] }] });
    const t = put(['.AB.....'], { A: { ...hero(['itm.serpents-fangs', 'pot.t1.oil-of-lesser-sharpness'], {}, [0, 3, 0, 0]), ap: 6 }, B: foe({ ap: 0 }) }).start('A');
    expect(t.u('A').weapons).toHaveLength(2);
    expect(t.u('A').items.filter((x) => x.slot)).toHaveLength(1);
    t.act('item:1', { o: [0] });
    expect(t.u('A').weapons.filter((w) => w.coat)).toHaveLength(1);
    t.say('1').dice([4, 2], [4, 3]).act('attack:0+1', 'B');
    expect(lost(t, 'B')).toBe(3 + 3);
    expect(t.u('B').cond.filter((c) => c.c === 'poisoned').map((c) => c.d)).toEqual([6]);
    expect(t.evs('cond').length).toBeLessThanOrEqual(1);
  });
  it('itm.the-returning-spear-of-salttide (4797): back in hand at once, and thrown once in each activation', () => {
    own('itm.the-returning-spear-of-salttide', { name: 'The Returning Spear of Salttide', mods: [{ q: 'custom', if: "e('k') == 'returns' || e('k') == 'keepThrown'" }] });
    const go = (w: string): Table => put(['.A.B....'], { A: hero([w], { ap: 6 }, [3, 1, 0, 0]), B: foe({ hp: 60 }) }).start('A').act('attack:0:thrown', 'B');
    const t = go('itm.the-returning-spear-of-salttide');
    expect(t.no('attack:0:thrown', 'B')).toBe('It can be thrown once in each activation.');
    expect(t.no('attack:0', 'B')).toBe(null);
    t.end().round().start('A');
    expect(t.no('attack:0:thrown', 'B')).toBe(null);
    expect(go('wpn.spear').no('attack:0', 'B')).toBeTruthy();
  });
});

describe('reach, movement, and what allies give', () => {
  it('pot.t5.potion-of-titanic-strength (4301): 2" farther with melee attacks, during the own activation', () => {
    const r = rule('titanic', { mods: [{ q: 'reachPlus', v: 2, if: 'self.acting && atk.melee' }, { q: 'dmg', v: 6, if: 'atk.melee' }, { q: 'ignoreAv', v: 2, if: 'atk.melee' }] });
    const go = (row: string, l: string[]): Table => put([row], { A: hero(['wpn.mace'], { rules: l }), B: foe({ av: 3 }) }).start('A');
    expect(go('.A..B...', []).no('attack:0', 'B')).toBeTruthy();
    const far = go('.A..B...', [r]);
    expect(lost(far.dice([6, 3]).act('attack:0', 'B'), 'B')).toBe(3 + 3 + 6 - 1);
    expect(go('.A...B..', [r]).no('attack:0', 'B')).toBeTruthy();
  });
  it('pot.t4.potion-of-flying (4269): movement of the round before does not count', () => {
    const r = rule('flying', { mods: [{ q: 'dmg', v: 2, if: 'atk.moved >= 4' }] });
    const t = put(['A.....B.'], { A: hero(['wpn.mace'], { rules: [r] }), B: foe() }).start('A').move(5, 0);
    expect(lost(t.dice([6, 3]).act('attack:0', 'B'), 'B')).toBe(3 + 3 + 2);
    expect(t.u('A').x?.moved).toBeGreaterThanOrEqual(4);
    t.free().end().round();
    expect(t.u('A').x?.moved ?? 0).toBe(0);
  });
  it('psn.t3.widow-queen-venom (4398): nothing from an allied Power, item, or Special Ability', () => {
    const shut = rule('shut', { mods: [{ q: 'noBoon' }] }), near = rule('near', { mods: [{ q: 'noBoon', if: 'dist(self, by) <= 6' }] });
    const help = rule('help', {
      aura: [{ who: 'ally', r: 20, mods: [{ q: 'dmg', v: 2 }, { q: 'dmg', v: -1 }] }],
      acts: [{ id: 'go', name: 'Go', cost: { ap: 1 }, target: [{ t: 'unit', who: 'allyOrSelf', range: 20 }], do: [{ op: 'heal', to: 't0', roll: '5' }, { op: 'thp', to: 't0', n: 3 }, { op: 'ap', to: 't0', n: 1 }, { op: 'uncond', to: 't0', c: 'slowed' }, { op: 'grant', to: 't0', rule: { name: 'Bless', mods: [{ q: 'dmg', v: 4 }] } }] }],
    });
    const go = (l: string[], row = 'CAB.....'): Table => put([row], { A: hero(['wpn.mace'], { rules: l, hp: 20, cond: { slowed: true } }), B: foe({ hp: 60 }), C: { plain: [0, 0, 0, 0], rules: [help] } }).set((s) => { s.units[0].hp = 10; }).start('C').act(`ability:${help}#act.go`, 'A').end();
    const sum = (t: Table): unknown[] => [t.u('A').hp, t.u('A').thp, t.u('A').ap, t.u('A').cond.length];
    const t = go([]), u = go([shut]);
    expect(sum(t)).toEqual([15, 3, 4, 0]);
    expect(sum(u)).toEqual([10, 0, 3, 1]);
    expect(lost(t.start('A').dice([6, 3]).act('attack:0', 'B'), 'B')).toBe(3 + 3 + 2 - 1 + 4);
    // What holds it back comes from an ally as well as from anybody.
    expect(lost(u.start('A').dice([6, 3]).act('attack:0', 'B'), 'B')).toBe(3 + 3 - 1);
    expect(sum(go([near]))).toEqual([10, 0, 3, 1]);
    expect(sum(go([near], '.AB......C'))).toEqual([15, 3, 4, 0]);
  });
});

describe('what a defender may do about it', () => {
  it('arm.full-plate (3733) and itm.the-aegis (4725): an exploding die that does not count', () => {
    const at = (l: string[]): number => { const t = put(['.AB.....'], { A: hero(['wpn.mace'], { rules: [rule('two', { mods: [{ q: 'baseDice', v: 1 }] })] }), B: foe({ hp: 60, rules: l }) }).start('A'); return lost(t.dice([6, 6], [6, 6], [6, 2], [6, 5]).act('attack:0', 'B'), 'B'); };
    expect(at([])).toBe(6 + 6 + 2 + 5 + 3);
    expect(at([rule('plate', { mods: [{ q: 'dropExplode', v: 1 }] })])).toBe(6 + 6 + 2 + 3);
    expect(at([rule('aegis', { mods: [{ q: 'dropExplode', v: 1, type: 'first' }] })])).toBe(6 + 6 + 5 + 3);
  });
  it('itm.the-aegis (4725): no bonus damage from Deadly', () => {
    const at = (l: string[]): number => { const t = put(['.AB.....'], { A: hero(['wpn.stiletto'], {}, [3, 3, 0, 0]), B: foe({ rules: l }) }).start('A'); return lost(t.dice([4, 4], [4, 2], [4, 3]).act('attack:0', 'B'), 'B'); };
    expect(at([])).toBe(4 + 2 + 3 + 3);
    expect(at([rule('noDeadly', { mods: [{ q: 'custom', if: "e('k') == 'noFatalDeadly'" }] })])).toBeLessThan(4 + 2 + 3 + 3);
  });
  it('tal.fighter.guard-break (2770): parry total -1, and only against his own attack', () => {
    const r = rule('guardBreak', { mods: [{ q: 'custom', v: -1, if: "e('k') == 'parryFoe' && atk.melee && atk.weapon" }] });
    // 4 + 3 against 4 + 3: enough, unless Guard Break takes 1 away.
    const at = (l: string[]): number => { const t = put(['.AB.....'], { A: hero(['wpn.mace'], { rules: l }), B: { ...hero(['wpn.rapier'], {}, [0, 3, 0, 0]), side: 1 } }).start('A'); return lost(t.say('react.parry').dice([6, 4], [8, 4]).act('attack:0', 'B'), 'B'); };
    expect(at([])).toBe(0);
    expect(at([r])).toBe(7);
  });
  it('itm.dragonlord-bulwark (4815): Block against fire, and Resistant to it while Blocking', () => {
    own('itm.dragonlord-bulwark', { name: 'Dragonlord Bulwark', mods: [{ q: 'canBlock', v: 'fire ice acid' }, { q: 'resist', v: 'fire ice acid', if: 'atk.blocked' }] });
    const at = (w: string, sh = 'itm.dragonlord-bulwark'): Table => put(['.AB.....'], { A: hero([w], {}, [3, 3, 0, 0]), B: { ...hero(['wpn.mace', sh], {}, [8, 0, 0, 0]), side: 1 } }).start('A').act('attack:0', 'B');
    expect(asked(at('wpn.flametongue-shortsword'), 'react.block')).toBe(true);
    expect(asked(at('wpn.vampiric-stiletto'), 'react.block')).toBe(false);
    expect(asked(at('wpn.flametongue-shortsword', 'shd.round-shield'), 'react.block')).toBe(false);
  });
  it("itm.tricksters-rapier (4736): Parry against a ranged attack, for this weapon alone", () => {
    own('itm.tricksters-rapier', { name: "Trickster's Rapier", mods: [{ q: 'canParry', v: 'ranged' }] });
    const at = (w: string): Table => put(['.A....B.'], { A: hero(['wpn.longbow'], {}, [3, 3, 0, 0]), B: { ...hero([w], {}, [0, 3, 0, 0]), side: 1 } }).start('A');
    const t = at('itm.tricksters-rapier').say('react.parry').dice([8, 4], [8, 5]).act('attack:0', 'B');
    expect(lost(t, 'B')).toBe(0);
    expect(asked(at('wpn.rapier').act('attack:0', 'B'), 'react.parry')).toBe(false);
  });
  it('itm.the-aegis (4685, 4157): a Buckler by another name parries without dice', () => {
    const t = put(['.AB.....'], { A: hero(['wpn.mace'], {}, [1, 0, 0, 0]), B: { ...hero(['itm.the-aegis'], {}, [1, 3, 0, 0]), side: 1 } }).start('A');
    t.say('react.parry').dice([6, 2]).act('attack:0', 'B');
    expect(t.left).toBe(0);
    expect(lost(t, 'B')).toBe(0);
  });
  it('itm.saint-caels-burning-seal (4953): AD and Parry dice at their maximum, once in an adventure, against Undead', () => {
    const r = rule('seal', { mods: [{ q: 'maxAd', once: 'adventure', if: 'tgt.undead || tgt.fiend' }] });
    const at = (undead: boolean): Table => put(['.AB.....'], { A: hero(['wpn.mace'], { ap: 6 }), B: { ...hero(['wpn.rapier'], { rules: [r], hp: 60 }, [0, 3, 0, 0]), side: 1 } }).set((s) => { s.units[0].tags = [undead ? 'undead' : 'living']; }).start('A');
    const parry = (t: Table, ...d: [number, number][]): number => { const was = lost(t, 'B'); t.say('react.parry').dice(...d).act('attack:0', 'B'); return lost(t, 'B') - was; };
    const t = at(true);
    // The d8 counts as an 8 and explodes: 8 + 1 + 3 against 5 + 3, with a Riposte of 12.
    expect(parry(t, [6, 5], [8, 1])).toBe(0);
    expect(t.left).toBe(0);
    expect(lost(t, 'A')).toBe(12);
    const u = at(false);
    expect(parry(u, [6, 5], [8, 2])).toBe(8);
  });
  it('a defence key sees the attacker as tgt (4703): base dice with Disadvantage from afar', () => {
    const r = rule('catcher', { mods: [{ q: 'defDis', if: 'atk.ranged && dist(self, tgt) > 4' }] });
    const at = (row: string): Table => put([row], { A: hero(['wpn.throwing-knives'], {}, [0, 0, 0, 0]), B: foe({ rules: [r] }) }).start('A');
    expect(lost(at('.A.....B').dice([4, 3], [4, 2]).act('attack:0:thrown', 'B'), 'B')).toBe(2);
    expect(at('.A..B...').dice([4, 3]).act('attack:0:thrown', 'B').left).toBe(0);
  });
});

describe('a misspelt word is refused', () => {
  const bad = (spec: RuleSpec): (() => void) => () => { rule('bad', spec); };
  it('in every new place', () => {
    const act = (op: object): RuleSpec => ({ acts: [{ id: 'x', name: 'X', cost: {}, do: [op as never] }] });
    expect(bad(act({ op: 'coat', item: 'held' }))).toThrow();
    expect(bad(act({ op: 'coat', item: 't0', until: 'actEnd' }))).toThrow();
    expect(bad(act({ op: 'grant', to: 'self', weapon: 'sword', rule: {} }))).toThrow();
    expect(bad(act({ op: 'attack', who: 'self', at: 'choose', how: 'blade' }))).toThrow();
    expect(bad(act({ op: 'attack', who: 'self', at: 'choose', with: 'atk.twohanded' }))).toThrow();
    expect(bad({ mods: [{ q: 'dmg', v: 1, if: 'atk.dealtTo' }] })).toThrow();
    expect(bad({ acts: [{ id: 'x', name: 'X', cost: {}, target: [{ t: 'unit', attack: { when: 'melee' } as never }], do: [] }] })).toThrow(/unknown key/);
    expect(bad({ on: [{ at: 'attackDone', do: [{ op: 'lose', to: 'hits', roll: '1' }] }] })).toThrow();
  });
});
