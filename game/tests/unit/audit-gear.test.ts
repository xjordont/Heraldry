// The independent audit of batch gear: what a careless reading of 7.1 to 7.17 gets wrong.
import { beforeAll, describe, expect, it } from 'vitest';
import { C, legal, ready, table, type Db, type Table, type Who } from '../kit.ts';
import { D, setDb as setData } from '../../src/engine/data.ts';
import { TAG, type ItemInst, type RuleSpec } from '../../src/engine/types.ts';
import { dress, equipNo, itemName, PERMANENT_MAX } from '../../src/setup/create.ts';
import { rollTable, ware } from '../../src/scenarios/treasure.ts';
import { T } from '../../src/scenarios/data.ts';
import { lightOf as shine } from '../../src/engine/space.ts';
import { grid } from '../../src/engine/geom.ts';
import { addObj } from '../../src/scenarios/objects.ts';

let db: Db, n = 0;
beforeAll(async () => { db = await ready('gear', 'poison-1'); });
type Ab = [number, number, number, number];
const items = (l: string[]): ItemInst[] => l.map((x) => { const [e, slot] = x.split('@'); return { e, q: 1, ...(slot ? { slot: slot as 'main' } : {}) }; });
const hero = (l: string[] = [], x: Partial<Who> = {}, ab: Ab = [0, 0, 0, 0]): Who => ({ plain: ab, rec: { items: items(l) }, ...x });
const foe = (x: Partial<Who> = {}): Who => ({ plain: [0, 0, 0, 0], side: 1, ...x });
const put = (rows: string[], who: Record<string, Who>): Table => table({ rows, who });
const xy = (t: Table, who: string): [number, number] => { const u = t.u(who); return [u.sq % t.s.map.w, Math.floor(u.sq / t.s.map.w)]; };
const has = (t: Table, who: string, c: string): boolean => t.u(who).cond.some((x) => x.c === c);
const qty = (t: Table, who: string, e: string): number => t.u(who).items.filter((x) => x.e === e).reduce((k, x) => k + x.q, 0);
const awake = (t: Table, group: number): boolean => t.s.groups[group - 1].awake;
const lightOf = (t: Table, who = 'A'): number => shine(t.s, t.u(who));
const rule = (spec: RuleSpec): string => { const id = `fx.agear.r${n++}`; C.addRule(id, id, spec); return id; };
/** One piece of terrain on these squares. */
const paint = (t: Table, cells: [number, number][], type: 0 | 1 | 2 | 3, tags: number): Table => t.set((s) => {
  const m = { ...s.map, type: s.map.type.slice(), tags: s.map.tags.slice(), feat: s.map.feat.slice(), features: [...s.map.features] }, l = cells.map(([x, y]) => y * s.map.w + x);
  for (const q of l) { m.type[q] = type; m.tags[q] = tags; m.feat[q] = m.features.length; }
  m.features.push({ id: `p${l[0]}`, name: 'Piece', type, tags: [], cells: l } as never);
  s.map = m;
});
const run = (t: Table, ent: string, on: string, ops: unknown[], by = 'A'): Table => {
  const id = `${ent}#a${n++}`; C.addProg(id, ent, ops as never);
  return t.run((g) => g.push('prog', { c: { self: t.id(by), tgt: t.id(on), by: t.id(by), own: t.id(by), ent, names: {} } as never, ps: [{ p: id, i: 0 }] }));
};
const total = (t: Table, x: Record<string, unknown>): number => { t.dice([20, 10]); run(t, 'fx.agear.c', 'A', [{ op: 'check', who: 'self', ab: 'STR', ...x }]); return Number(t.evs('check').at(-1)!.total); };
const type = (t: Table, x: number, y: number): number => grid(t.s).type[t.sq(x, y)];
const chest = (t: Table, x: number, y: number, more: object = {}): number => { t.run((g) => { addObj(g, { kind: 'chest', key: `chest${n++}`, name: 'Chest', at: t.sq(x, y), rolls: { n: 1 }, ...more } as never); }); return t.s.objs.length - 1; };
/** An object to look at, and whether the Check about it had Advantage. */
const clue = (t: Table, x: number, y: number, about = 'search', key = ''): number => {
  const id = key || `fx.agear.k${n++}`;
  C.addRule(id, id, { name: 'Look', acts: [{ id: 'look', cost: {}, interact: true, open: true, reach: 6, do: [{ op: 'check', who: 'self', ab: 'INT', about }] }] } as never);
  t.run((g) => { addObj(g, { kind: 'marker', key: id, name: 'Clue', at: t.sq(x, y), acts: [`${id}#act.look`] } as never); });
  return t.s.objs.length - 1;
};
const adv = (t: Table, o: number): boolean => { t.dice([20, 5], [20, 15]).act(`interact:${o}:${t.s.objs[o].acts![0]}`); const l = t.left; t.free(); return l === 0; };
const bells = (t: Table): number => t.s.zones.filter((z) => z.name === 'Bell').length;

describe('audit: the rules of gear', () => {
  it('audit rule.7 (3346): the Healer\'s Kit follows its own text over the general rule that Bandages are expended', () => {
    const t = put(['AB'], { A: hero(['gear.healers-kit', 'gear.bandages'], { cond: { bleeding: true } }), B: foe() }).start('A').dice([20, 20]).act('item:1', 'A');
    expect([qty(t, 'A', 'gear.healers-kit'), qty(t, 'A', 'gear.bandages')]).toEqual([1, 0]);
  });
  it('audit rule.7-1.reading-path (3363): every ability of the requirement must be met, and at the exact score it is', () => {
    const h = (ab: Ab) => ({ anc: 'anc.human', ab });
    for (const a of db.armours.all as unknown as { id: string; req?: Record<string, number> }[]) {
      const need = a.req?.STR ?? 0;
      if (!need) continue;
      expect(equipNo(db, h([need, 9, 9, 9]), { e: a.id, q: 1 }), a.id).toBeNull();
      expect(equipNo(db, h([need - 1, 9, 9, 9]), { e: a.id, q: 1 }), a.id).toMatch(/STR/);
    }
  });
  it('audit rule.7-1.equipment-category-reference (3368): the entries of each category stand in the section that the table names', () => {
    const inside = (l: { lines?: number[] }[], a: number, b: number): boolean => l.length > 0 && l.every((x) => !x.lines || (x.lines[0] > a && x.lines[0] < b));
    expect([inside(db.potions.all as never, 4171, 4310), inside(db.poisons.all as never, 4310, 4452), inside(db.scrolls.all as never, 4452, 4633), inside(db.gear.all as never, 4633, 4669)]).toEqual([true, true, true, true]);
  });
  it('audit rule.7-2 (3389): no more than five permanent special items when a Hero is dressed, the held ones counted', () => {
    const l = (db.specialItems.all as unknown as { id: string; consumable?: boolean }[]).filter((x) => !x.consumable);
    const h = dress(db, { anc: 'anc.human', ab: [9, 9, 9, 9], talents: [], powers: [], items: items(l.map((x) => x.id)) } as never);
    expect(h.items.filter((x) => x.slot && x.e.startsWith('itm.'))).toHaveLength(PERMANENT_MAX);
  });
  it('audit rule.7-2 (3396): changing what is held stays within the limit of five (3389)', () => {
    const l = (db.specialItems.all as unknown as { id: string; slot?: string; req?: object; consumable?: boolean }[]).filter((x) => !x.consumable);
    const one = (s: string): string => l.find((x) => x.slot === s)!.id, slots = [...new Set(l.map((x) => x.slot))].filter((s): s is string => !!s && s !== 'hands' && s !== 'ring').slice(0, 5);
    expect(slots).toHaveLength(5);
    const place: Record<string, string> = { back: 'cloak', arms: 'gloves', feet: 'boots', waist: 'belt' };
    const blade = 'itm.ember-dagger';
    const t = put(['A...B'], { A: hero([...slots.map((s) => `${one(s)}@${place[s] ?? s}`), blade], {}, [9, 9, 9, 9]), B: foe() }).start('A');
    expect(t.u('A').items.filter((x) => x.slot && x.e.startsWith('itm.'))).toHaveLength(5);
    expect(() => t.decide({ n: t.s.ask!.n, act: { k: 'gear', main: 5 } })).toThrow();
  });
  it('audit rule.7-2 (3394, 3409): named weapons are magical, and those named after a wooden weapon are not metal', () => {
    setData(D as never);
    const w = (e: string) => D.weapon({ e: `itm.${e}`, q: 1 })!;
    for (const x of db.specialItems.all as unknown as { id: string }[]) { const y = D.weapon({ e: x.id, q: 1 }); if (y) expect(y.magical, x.id).toBe(true); }
    expect(['elven-bow', 'seeker-longbow', 'shadow-weaver-greatbow', 'the-three-strike-staff', 'ember-dagger', 'magehunter-crossbow'].map((e) => w(e).metal)).toEqual([false, false, false, false, true, true]);
    expect(['gravewarden-scale', 'saints-chain-of-glory', 'stormwrack-plate', 'emberguard-jack', 'archsage-vestments'].map((e) => D.armour({ e: `itm.${e}`, q: 1 })!.metal)).toEqual([true, true, true, false, false]);
  });
  it('audit rule.7-2 (3403): the higher of STR or DEX for a thrown weapon, STR for a melee one', () => {
    const t = put(['A...B'], { A: hero(['wpn.handaxe@main'], {}, [1, 3, 0, 0]), B: foe() }).start('A').dice([6, 2]).act('attack:0:thrown', 'B');
    expect(t.u('B').hp).toBe(20 - 5);
    const u = put(['AB'], { A: hero(['wpn.handaxe@main'], {}, [1, 3, 0, 0]), B: foe() }).start('A').dice([6, 2]).act('attack:0', 'B');
    expect(u.u('B').hp).toBe(20 - 3);
  });
  it('audit rule.7-16 (4635): an unlisted cost is Interact, so whoever may not Interact cannot use the item', () => {
    const t = put(['A...B'], { A: hero(['gear.holy-water'], { rules: [rule({ mods: [{ q: 'noUse', v: 'interact' }] })] }), B: foe() }).start('A');
    expect(t.no('item:0', { at: [3, 0] })).toBeTruthy();
  });
  it('audit rule.7-4 (3426): a replaced damage type is settled before the modifiers, which then take the new type', () => {
    const rules = [rule({ mods: [{ q: 'dmgType', v: 'fire' }] }), rule({ mods: [{ q: 'dmg', v: 2 }] })];
    const t = put(['AB'], { A: hero(['wpn.longsword@main'], { rules }), B: foe({ rules: [rule({ mods: [{ q: 'immune', v: 'slashing' }] })] }) }).start('A').dice([8, 5]).act('attack:0', 'B');
    expect(t.u('B').hp).toBe(20 - 7);
  });
  it('audit rule.7-4 (3429): whoever cannot be chosen is not chosen, adjacent, in LOS, or with sight of the Hidden', () => {
    const t = put(['AB'], { A: hero(['wpn.longsword@main'], { rules: [rule({ mods: [{ q: 'seeHidden' }, { q: 'ignoreCover' }] })] }), B: foe({ rules: [rule({ mods: [{ q: 'untargetable' }] })] }) }).start('A');
    expect(t.no('attack:0', 'B')).toBeTruthy();
  });
  it('audit rule.7-4 (3430): an effect that would put a combatant into an occupied space puts them into the nearest legal one', () => {
    const t = put(['A....B', '......'], { A: hero(), B: foe() }).start('A');
    run(t, 'itm.agear', 'B', [{ op: 'place', who: 'tgt', at: 'self' }]);
    const [x, y] = xy(t, 'B');
    expect([x === 0 && y === 0, x <= 1 && y <= 1]).toEqual([false, true]);
  });
  it('audit rule.7-5 (3437): a Tier 4 consumable is no mundane purchase, and no Tier 5 special item can be commissioned', () => {
    const p = (db.potions.all as unknown as { id: string }[]).find((x) => x.id.startsWith('pot.t4.'))!.id;
    expect(ware({ e: p }, 10).how).not.toBe('market');
    for (const e of T.legend) expect(ware({ e }, 10).how, e).toBeNull();
  });
});

describe('audit: the Enhanced tables', () => {
  const at: Record<string, number[]> = { weapon: [3784, 3859, 3934, 4009, 4078], armour: [3809, 3884, 3959, 4034, 4103], shield: [3834, 3909, 3984, 4059, 4128] };
  for (const kind of ['weapon', 'armour', 'shield'] as const) for (const tier of [1, 2, 3, 4, 5]) {
    const id = `tier-${tier}-enhanced-${kind}-table`;
    it(`audit rule.7-11.${id} (${at[kind][tier - 1]}): what is rolled is a ${kind} that fights as its name says`, () => {
      const t = put(['A.B'], { A: hero(), B: foe() });
      for (let d = 1; d <= 20; d++) {
        let it!: ItemInst;
        t.dice([20, d]).run((g) => { it = rollTable(g, id) as ItemInst; });
        const name = itemName(db, it), p = D[kind](it)!, plus = Number(/Enchanted \+(\d)/.exec(name)?.[1] ?? 0);
        expect(p, name).toBeTruthy();
        expect((p as { plus: number }).plus, name).toBe(plus);
        for (const q of ['Masterwork', 'Silvered', 'Cold Iron', 'Elven', 'Sacred', 'Palesteel', 'Adamantine']) expect(p.quals.some((x) => x.endsWith(q.toLowerCase().replace(' ', '-'))), `${name}: ${q}`).toBe(name.startsWith(q));
      }
    });
  }
});

describe('audit: potions, poisons, and scrolls', () => {
  it('audit rule.7-13 (4171): a potion used late in the round still ends with that round', () => {
    const t = put(['A...B'], { A: hero(), B: foe() }).start('B').end().start('A');
    run(t, 'pot.t1.agear', 'A', [{ op: 'grant', to: 'self', rule: { name: 'Draught', mods: [{ q: 'speed', v: 1 }] } }]);
    t.end();
    expect(t.u('A').rules).toHaveLength(1);
    t.round();
    expect(t.u('A').rules).toHaveLength(0);
  });
  it('audit rule.7-13-1 (4175, 4177): 1 AP is the listed cost, and of two potion bonuses of one type the highest counts', () => {
    for (const p of db.potions.all as unknown as { id: string; ap?: number }[]) expect(p.ap, p.id).toBe(1);
    const t = put(['A...B'], { A: hero(), B: foe() }).start('A');
    for (const v of [1, 2]) run(t, `pot.t${v}.agear`, 'A', [{ op: 'grant', to: 'self', rule: { name: `Draught ${v}`, mods: [{ q: 'check', v }] } }]);
    expect(total(t, {})).toBe(12);
  });
  it('audit rule.7-14 (4310): the poison is not rolled when a Block stops all of the damage', () => {
    const t = put(['AB'], { A: hero(['wpn.longsword@main', 'psn.t1.basic-venom']), B: foe({ av: 5 }) }).start('A').act('item:1', { o: [0] }).dice([8, 5]).act('attack:0', 'B');
    expect([t.u('B').hp, !!t.u('A').weapons[0].coat]).toEqual([20, true]);
  });
  it('audit rule.7-14-1 (4316): poison that is not used is gone at the end of the round, and it is used up by one damaging attack', () => {
    const t = put(['AB'], { A: hero(['wpn.longsword@main', 'psn.t1.basic-venom']), B: foe() }).start('A').act('item:1', { o: [0] }).end().round();
    expect(t.u('A').weapons[0].coat ?? null).toBeNull();
    const u = put(['AB'], { A: hero(['wpn.longsword@main', 'psn.t1.basic-venom'], { ap: 4 }), B: foe() }).start('A').act('item:1', { o: [0] }).dice([8, 3], [4, 1]).act('attack:0', 'B');
    // The second attack in the activation has Disadvantage: 3 of 3 and 5.
    u.dice([8, 3], [8, 5]).act('attack:0', 'B');
    expect([u.u('B').hp, u.left]).toEqual([20 - 3 - 1 - 3, 0]);
  });
  const E = 'scr.arcane.t1.scroll-of-arcane-bolt';
  const write = (spec: object): void => { C.powers.delete(E); C.addPower(E, { id: E, ...spec } as never); };
  it('audit rule.7-15.scroll-rules (4465): Disadvantage when a Monster of a higher Level would make a Check, and the others keep theirs', () => {
    write({ target: [{ t: 'unit', who: 'enemy', range: 12 }], do: [{ op: 'check', who: 'tgt', ab: 'DEX', fail: [{ op: 'damage', to: 'tgt', roll: '1d6', type: 'arcane' }] }] });
    const cast = (lvl: number, ...dice: [number, number][]): [number, number] => {
      const t = put(['A...M'], { A: { plain: [0, 0, 5, 0], lvl: 2, rec: { items: items([E]), cls: 'cls.wizard', lvl: 2 } }, M: { m: 'mon.goblin', lvl } } as never).start('A'), hp = t.u('M').hp;
      t.dice(...dice).act('item:0', 'M');
      return [hp - t.u('M').hp, t.left];
    };
    // 15 + 5 succeeds. With Disadvantage the 5 counts, and 10 fails. The Monster fails its Check without a roll (9.1).
    expect([cast(2, [20, 15], [6, 1]), cast(3, [20, 15], [20, 5])]).toEqual([[1, 0], [0, 0]]);
  });
  it('audit rule.7-15.scroll-rules (4467): a natural 1 fails whatever the total, destroys the scroll, and brings an Arcane Mishap', () => {
    write({ target: [{ t: 'unit', who: 'enemy', range: 12 }], do: [{ op: 'damage', to: 'tgt', roll: '1d6', type: 'arcane' }] });
    const t = put(['A...B'], { A: hero([E], {}, [0, 0, 20, 0]), B: foe() }).start('A');
    t.dice([20, 1], [20, 1]);
    let why = '';
    try { t.act('item:0', 'B'); } catch (e) { why = String(e); }
    expect(why + JSON.stringify(t.ev)).toMatch(/Mishap/);
    expect(t.u('B').hp).toBe(20);
  });
  it('audit rule.7-15.scroll-rules (4471): a scroll that is no Reaction is not offered as one, and one used as a Reaction is the scroll of the round', () => {
    const R = 'scr.arcane.t1.scroll-of-shield';
    C.powers.delete(R);
    C.addPower(R, { id: R, do: [{ op: 'grant', to: 'self', rule: { name: 'Shield', mods: [{ q: 'av', v: 3 }] } }], react: { on: 'declare', if: 'atk.attack && atk.at(self)' } } as never);
    write({ target: [{ t: 'unit', who: 'enemy', range: 12 }], do: [{ op: 'damage', to: 'tgt', roll: '1d6', type: 'arcane' }] });
    const t = put(['AB'], { A: hero(['wpn.longsword@main']), B: foe({ plain: [0, 0, 9, 0], rec: { items: items([R, E]) } }) }).start('A');
    const { ap, nrg } = t.u('B');
    t.say(R).dice([20, 9], [20, 9], [8, 5]).act('attack:0', 'B');
    expect([t.u('B').hp, t.u('B').ap, t.u('B').nrg, qty(t, 'B', R)]).toEqual([20 - 2, ap - 1, nrg, 0]);
    expect(JSON.stringify(t.asked)).not.toContain(E);
    t.end().start('B');
    expect(t.no('item:0', 'A') ?? t.no('item:1', 'A')).toBeTruthy();
  });
  it('audit rule.7-15.resurrection-scrolls (4481): a living ally and one who is Knocked Out cannot be returned', () => {
    const e = 'scr.divine.t3.scroll-of-true-resurrection';
    C.powers.delete(e);
    C.addPower(e, { id: e, target: [{ t: 'unit', who: 'corpse', range: 'global', los: false, if: 'ally(self, tgt) && tgt.hero' }], do: [{ op: 'raise', to: 't0', hp: 'tgt.maxHp', wounds: 0 }] });
    const t = put(['ACDB'], { A: hero([e], {}, [0, 0, 0, 9]), C: hero([], { hp: 0 }), D: hero(), B: foe() }).start('A');
    expect([t.no('item:0', 'C'), t.no('item:0', 'D')].every(Boolean)).toBe(true);
  });
  it('audit rule.7-3 (3417): a listed cost above 1 is paid in full, and a passive item offers no button', () => {
    const t = put(['Ad..B'], { A: hero(['gear.shovel', 'gear.crowbar']), B: foe() }).start('A'), ap = t.u('A').ap;
    expect(legal.actions(t.s, t.id('A')).map((b) => b.id)).not.toContain('item:1');
    t.act('item:0', { at: [1, 0] });
    expect(t.u('A').ap).toBe(ap - 2);
  });
  it('audit rule.7-17 (4669): every Tier of 1 to 4 has weapons, armour or shields, and other items', () => {
    const l = db.specialItems.all as unknown as { id: string; tier: number; slot?: string }[];
    for (const tier of [1, 2, 3, 4]) expect([l.some((x) => x.tier === tier && D.weapon({ e: x.id, q: 1 })), l.some((x) => x.tier === tier && !D.weapon({ e: x.id, q: 1 }))], `Tier ${tier}`).toEqual([true, true]);
  });
  it('audit rule.7-17-1 (4673): the Legendary Artifacts are exactly the Tier 5 items', () => {
    const five = (db.specialItems.all as unknown as { id: string; tier: number }[]).filter((x) => x.tier === 5).map((x) => x.id).sort();
    expect([...T.legend].filter((e) => e.startsWith('itm.')).sort()).toEqual(five);
  });
  it('audit rule.7-17-2 (4688): a Special Weapon takes Hands and Range from its mundane weapon, and its own damage', () => {
    const w = (e: string) => D.weapon({ e, q: 1 })!;
    expect([w('itm.seeker-longbow').hands, w('itm.seeker-longbow').range]).toEqual([w('wpn.longbow').hands, w('wpn.longbow').range]);
    expect(w('itm.earthshaker-maul').hands).toBe(w('wpn.war-maul').hands);
    expect(w('itm.shadow-weaver-greatbow').range).toEqual(w('wpn.greatbow').range);
  });
});

describe('audit: adventuring gear', () => {
  const sleeper = (x: Partial<Who> = {}): Who => ({ m: 'mon.goblin', asleep: true, ...x });
  it('audit gear.bell (4639): one bell of two that hang side by side rings alone, and a second time never', () => {
    const t = put(['A' + '.'.repeat(17) + 'S', '.'.repeat(19)], { A: hero(['gear.bell', 'gear.bell']), S: sleeper() });
    const a = chest(t, 1, 0); chest(t, 1, 1);
    t.start('A').act('item:0', [1, 0]);
    t.act('item:1', [1, 1]);
    expect(bells(t)).toBe(4);
    t.act(`interact:${a}:core.chest#act.open`);
    expect([bells(t), awake(t, 1)]).toEqual([2, true]);
  });
  it('audit gear.bell (4639): it hangs on the whole door, so that whoever passes through another square of it rings it, but not who walks past', () => {
    const t = put(['..#' + '.'.repeat(16) + 'S', 'A' + '.'.repeat(19), '.'.repeat(20), '..#' + '.'.repeat(17)], { A: hero(['gear.bell'], { ap: 4 }), S: sleeper() });
    paint(t, [[2, 1], [2, 2]], 0, TAG.door).start('A').move(1, 1).act('item:0', [2, 1]);
    t.move(1, 2);
    expect(awake(t, 1)).toBe(false);
    t.move(4, 2);
    expect([awake(t, 1), bells(t)]).toEqual([true, 0]);
  });
  it('audit gear.bell (4639): opening the closed door on which it hangs rings it', () => {
    const t = put(['A#' + '.'.repeat(16) + 'S'], { A: hero(['gear.bell', 'gear.lockpicks'], { ap: 4 }), S: sleeper() });
    paint(t, [[1, 0]], 3, TAG.door).start('A').act('ability:gear.bell#act.solid', [1, 0]);
    expect(qty(t, 'A', 'gear.bell')).toBe(0);
    t.dice([20, 2]).act('ability:gear.lockpicks#act.door', [1, 0]);
    expect(awake(t, 1)).toBe(false);
    t.dice([20, 15]).act('ability:gear.lockpicks#act.door', [1, 0]);
    expect([awake(t, 1), bells(t)]).toEqual([true, 0]);
  });
  it('audit gear.caltrops (4640): an enemy who already stands within 2" is stopped by the first step to another space there', () => {
    const t = put(['AB......'], { A: hero(['gear.caltrops']), B: foe({ rules: [rule({ mods: [{ q: 'noProvoke' }] })] }) }).start('A').act('item:0', [0, 0]).end().start('B').move(5, 0);
    expect(xy(t, 'B')).toEqual([2, 0]);
  });
  it('audit gear.snare (4651): an enemy who stood there when it was set springs it with the first step to another space within 1"', () => {
    const t = put(['AB......'], { A: hero(['gear.snare']), B: foe({ rules: [rule({ mods: [{ q: 'noProvoke' }] })] }) }).start('A').act('item:0', [1, 0]).end().start('B').dice([4, 2]).move(3, 0);
    expect([xy(t, 'B'), t.u('B').hp, has(t, 'B', 'immobilized')]).toEqual([[2, 0], 18, true]);
  });
  it('audit gear.candles (4641): five candles are five uses, and the light does not go along with the Hero', () => {
    const t = put(['A......B'], { A: { plain: [0, 0, 0, 0], rec: { items: [{ e: 'gear.candles', q: 5 }] } }, B: foe() }).start('A').act('item:0', [0, 0]);
    const o = t.s.objs.at(-1)!;
    t.move(4, 0).end().round().round();
    expect([t.s.objs[o.id].sq, lightOf(t), !!t.s.objs[o.id].gone]).toEqual([t.sq(0, 0), 0, false]);
  });
  it('audit gear.chalk (4642): whoever makes the Check has the Advantage, an opponent too, also in a later round', () => {
    const t = put(['A.B'], { A: hero(['gear.chalk']), B: foe() }).start('A').act('item:0', [1, 0]);
    const o = clue(t, 1, 0);
    t.end().round().start('B');
    expect(adv(t, o)).toBe(true);
  });
  it('audit gear.chalk (4642): of two objects of one kind only the marked one is easier to find', () => {
    const t = put(['A...B', '.....'], { A: hero(['gear.chalk']), B: foe() }).start('A').act('item:0', [1, 0]);
    const a = clue(t, 1, 0, 'search', 'fx.agear.twin1'), b = clue(t, 0, 1, 'search', 'fx.agear.twin1');
    expect([adv(t, a), adv(t, b)]).toEqual([true, false]);
  });
  it('audit gear.climbing-kit (4643): it is no bonus to a DEX Check, or to a STR Check that is no Climb', () => {
    const t = put(['A...B'], { A: hero(['gear.climbing-kit']), B: foe() }).start('A');
    expect([total(t, { ab: 'DEX' }), total(t, {})]).toEqual([10, 10]);
  });
  it('audit gear.crowbar (4644): it helps neither DEX nor the forcing of something that is no door or chest', () => {
    const t = put(['A...B'], { A: hero(['gear.crowbar']), B: foe() }).start('A');
    expect([total(t, { ab: 'DEX', about: 'force door' }), total(t, { about: 'force lever' }), total(t, { about: 'force lock' })]).toEqual([10, 10, 12]);
  });
  it('audit gear.grappling-hook (4645): not where LOS is blocked, and the Rope is not used up', () => {
    const t = put(['A.#.w'], { A: hero(['gear.grappling-hook', 'gear.rope'], {}, [2, 0, 0, 0]) }).start('A');
    expect(t.no('item:0', [4, 0])).toBeTruthy();
    const u = put(['A...w'], { A: hero(['gear.grappling-hook', 'gear.rope']) }).start('A').act('item:0', [4, 0]);
    expect([qty(u, 'A', 'gear.rope'), qty(u, 'A', 'gear.grappling-hook')]).toEqual([1, 1]);
  });
  it('audit gear.hammer (4646): 11 fails and 12 breaks, and a reach weapon in hand does not lengthen the arm', () => {
    const t = put(['A#.B'], { A: hero(['gear.hammer']), B: foe() });
    paint(t, [[1, 0]], 2, TAG.breakable).start('A').dice([20, 11]).act('item:0', [1, 0]);
    expect(type(t, 1, 0)).toBe(2);
    t.dice([20, 12]).act('item:0', [1, 0]);
    expect(type(t, 1, 0)).toBe(0);
    const u = put(['A.#B'], { A: hero(['gear.hammer', 'wpn.pike@both'], {}, [9, 9, 0, 0]), B: foe() });
    expect(paint(u, [[2, 0]], 2, TAG.breakable).start('A').no('item:0', [2, 0])).toBeTruthy();
  });
  it('audit gear.healers-kit (4647): adjacent is adjacent, also with a reach weapon in hand, and no enemy is healed', () => {
    const t = put(['A.CB'], { A: hero(['gear.healers-kit', 'wpn.pike@both'], {}, [9, 9, 0, 0]), C: hero([], { hp: 5 }), B: foe() }).start('A');
    expect(t.no('item:0', 'C')).toBeTruthy();
    expect(put(['AB'], { A: hero(['gear.healers-kit']), B: foe({ hp: 3 }) }).start('A').no('item:0', 'B')).toBeTruthy();
  });
  it('audit gear.bandages (4648): not on an ally at 2", whatever is in the hands', () => {
    const t = put(['A.CB'], { A: hero(['gear.bandages', 'wpn.pike@both'], {}, [9, 9, 0, 0]), C: hero([], { cond: { bleeding: true } }), B: foe() }).start('A');
    expect(t.no('item:0', 'C')).toBeTruthy();
  });
  it('audit gear.holy-water (4649): the area is an Aura 1", its origin at most 6" away, and an Undead beyond it is spared', () => {
    const t = put(['A.....U.V'], { A: hero(['gear.holy-water']), U: { m: 'mon.undead-warrior' }, V: { m: 'mon.undead-warrior' } } as never).start('A'), v = t.u('V').hp, u = t.u('U').hp;
    t.dice([6, 6]).act('item:0', { at: [6, 0] });
    expect([u - t.u('U').hp, v - t.u('V').hp]).toEqual([6, 0]);
  });
  it('audit gear.magnifying-glass (4650): no Advantage about an object that is not adjacent', () => {
    const t = put(['A....B'], { A: hero(['gear.magnifying-glass']), B: foe() }).start('A');
    expect([adv(t, clue(t, 3, 0)), adv(t, clue(t, 1, 0))]).toEqual([false, true]);
  });
  it('audit gear.magnifying-glass (4650): a distant object gets nothing from one of its kind that is adjacent', () => {
    const t = put(['A....B'], { A: hero(['gear.magnifying-glass']), B: foe() }).start('A');
    clue(t, 1, 0, 'search', 'fx.agear.twin2');
    expect(adv(t, clue(t, 3, 0, 'search', 'fx.agear.twin2'))).toBe(false);
  });
  it('audit gear.snare (4651): an ally walks through, and an enemy who is pulled into it is caught', () => {
    const t = put(['A....CB'], { A: hero(['gear.snare']), C: hero(), B: foe() }).start('A').act('item:0', [1, 0]).end().start('C').dice().move(2, 0).move(3, 0).end();
    expect(t.u('C').hp).toBe(20);
    const u = put(['A...B'], { A: hero(['gear.snare']), B: foe() }).start('A').act('item:0', [1, 0]).dice([4, 4]);
    run(u, 'fx.agear.pull', 'B', [{ op: 'pull', to: 'tgt', d: 3 }]);
    expect([u.u('B').hp, has(u, 'B', 'immobilized'), u.s.zones.length]).toEqual([16, true, 0]);
  });
  it('audit gear.torch (4652): it stays out over the end of the round, and an unlit one does not light the oil', () => {
    const t = put(['A.....B'], { A: hero(['gear.oil']), B: foe({ rec: { items: items(['gear.torch@main']) } }) }).start('B').act('ability:gear.torch#act.off').end().round();
    expect(lightOf(t, 'B')).toBe(0);
    t.start('A').act('item:0', { at: [1, 0] }).end().start('B').dice().move(2, 0);
    expect([t.u('B').hp, t.s.zones.length]).toEqual([20, 1]);
  });
  it('audit gear.lantern (4653): the one that is set down stays when the Hero goes, and only somebody beside it hoods it', () => {
    const t = put(['A......B'], { A: hero(['gear.lantern@main']), B: foe() }).start('A').act('item:0'), o = t.s.objs.at(-1)!;
    t.move(4, 0);
    expect([t.s.objs[o.id].sq, !!t.no(`interact:${o.id}:fx.gear.placed-lantern#act.hood`)]).toEqual([t.sq(0, 0), true]);
  });
  it('audit gear.lockpicks (4654): an open doorway has no lock, and a door at 2" is out of reach', () => {
    const t = put(['A...B'], { A: hero(['gear.lockpicks']), B: foe() });
    expect(paint(t, [[1, 0]], 0, TAG.door).start('A').no('ability:gear.lockpicks#act.door', [1, 0])).toBeTruthy();
    const u = put(['A.#B'], { A: hero(['gear.lockpicks', 'wpn.pike@both'], {}, [9, 9, 0, 0]), B: foe() });
    expect(paint(u, [[2, 0]], 3, TAG.door).start('A').no('ability:gear.lockpicks#act.door', [2, 0])).toBeTruthy();
  });
  it('audit gear.lockpicks (4654): they break on a natural 1 at a door too, whatever the DEX, and the door stays shut', () => {
    const t = put(['A#..B'], { A: hero(['gear.lockpicks'], {}, [0, 20, 0, 0]), B: foe() });
    paint(t, [[1, 0]], 3, TAG.door).start('A').dice([20, 1]).act('ability:gear.lockpicks#act.door', [1, 0]);
    expect([qty(t, 'A', 'gear.lockpicks'), type(t, 1, 0)]).toEqual([0, 3]);
  });
  it('audit gear.tinkers-tools (4655): they change no Check of their own', () => {
    expect(total(put(['A...B'], { A: hero(['gear.tinkers-tools']), B: foe() }).start('A'), { about: 'mechanical' })).toBe(10);
  });
  it('audit gear.manacles (4656): not at 2" with a reach weapon, and the wearer cannot Climb or strike unarmed', () => {
    const far = put(['A.C'], { A: hero(['gear.manacles', 'wpn.pike@both'], {}, [9, 9, 0, 0]), C: hero([], { side: 1, cond: { prone: true } }) }).start('A');
    expect(far.no('item:0', 'C')).toBeTruthy();
    const t = put(['AC1.'], { A: hero(['gear.manacles'], { side: 1 }), C: hero([], { hp: 0, side: 0 }) }).set((s) => { const m = { ...s.map, elev: s.map.elev.slice(), tags: s.map.tags.slice() }; m.elev[2] = 2; m.tags[2] = TAG.climbable; s.map = m; });
    t.start('A').act('item:0', 'C').end().set((s) => { s.units[t.id('C')].hp = 9; s.units[t.id('C')].cond = []; }).round().start('C');
    expect(legal.actions(t.s, t.id('C')).filter((b) => /^(attack|nat):/.test(b.id) && !b.no)).toEqual([]);
    expect(() => t.move(2, 0)).toThrow();
  });
  it('audit gear.oil (4657): a Torch that leaves the oil and comes back enters it, and lights it', () => {
    const t = put(['A.B....', '.......'], { A: hero(['gear.oil']), B: foe({ ap: 4, rec: { items: items(['gear.torch@main']) }, rules: [rule({ mods: [{ q: 'noProvoke' }] })] }) }).start('A').act('item:0', { at: [1, 0] }).end();
    t.start('B').dice([4, 1], [4, 1]).move(4, 0);
    expect(t.s.zones).toHaveLength(1);
    t.move(2, 0);
    expect([has(t, 'B', 'burning'), has(t, 'A', 'burning'), t.s.zones.length]).toEqual([true, true, 0]);
  });
  it('audit gear.pole-10-foot (4658): a hazard farther than 2" from the end of the pole still strikes', () => {
    const t = table({ rows: ['A...x.B'], who: { A: hero(['gear.pole-10-foot']), B: foe() }, feature: { x: { hazard: { roll: '3', type: 'fire' } } as never } });
    t.start('A').dice([20, 15]).act('item:0', [1, 0]).move(4, 0);
    expect(t.u('A').hp).toBe(17);
  });
  it('audit gear.rope (4659): along the anchored Rope the climb costs no more for a Move that starts away from it, and no Check', () => {
    const go = (from: number, spd: number): boolean => {
      const t = put(['..A1..B'], { A: hero(['gear.rope'], { spd, ap: 5 }), B: foe() }).set((s) => { const m = { ...s.map, elev: s.map.elev.slice() }; m.elev[3] = 2; s.map = m; }).start('A').act('item:0', [3, 0]);
      if (from !== 2) t.move(from, 0);
      try { t.dice().move(3, 0); return xy(t, 'A')[0] === 3; } catch { return false; }
    };
    const least = (from: number): number => [2, 3, 4, 5, 6, 7, 8, 9].find((spd) => go(from, spd))!;
    expect(least(1)).toBe(least(2) + 1);
  });
  it('audit gear.shovel (4660): nothing beyond the Aura 1", and what is cleared stays clear in later rounds', () => {
    const t = put(['Adddd'], { A: hero(['gear.shovel']) }).start('A').act('item:0', { at: [1, 0] }).end().round().round();
    expect([1, 2, 3, 4].map((x) => !!(grid(t.s).tags[t.sq(x, 0)] & TAG.difficult))).toEqual([false, false, true, true]);
  });
  it('audit gear.signal-whistle (4661): one Monster within 36" wakes the whole Group', () => {
    const t = put(['A' + '.'.repeat(35) + 'S....T'], { A: hero(['gear.signal-whistle']), S: sleeper({ group: 2 }), T: sleeper({ group: 2 }) }).start('A').act('item:0');
    expect(awake(t, 2)).toBe(true);
  });
  it('audit gear.spikes-iron (4662): the whole of a wide door is secured, and the whole of it is forced; an open doorway is not', () => {
    const rows = ['A#..', '.#..', '.#..'];
    const t = put(rows, { A: hero(['gear.spikes-iron', 'gear.lockpicks'], { ap: 6 }, [4, 0, 0, 0]) });
    paint(t, [[1, 0], [1, 1]], 3, TAG.door).start('A').act('item:0', [1, 0]);
    expect(t.no('ability:gear.lockpicks#act.door', [1, 1])).toBeTruthy();
    expect([type(t, 1, 0), type(t, 1, 1)]).toEqual([3, 3]);
    const force = legal.actions(t.s, t.id('A')).map((b) => b.id).find((x) => x.includes('act.force'))!;
    t.act(force);
    expect([type(t, 1, 0), type(t, 1, 1), type(t, 1, 2)]).toEqual([0, 0, 3]);
    const u = put(['A...'], { A: hero(['gear.spikes-iron']) });
    expect(paint(u, [[1, 0]], 0, TAG.door).start('A').no('item:0', [1, 0])).toBeTruthy();
  });
  it('audit gear.spyglass (4663): it lengthens no attack and leaves Cover as it is', () => {
    const at = (l: string[]): string | null => put(['A' + '.'.repeat(19) + 'B'], { A: hero(['wpn.shortbow@both', ...l], {}, [0, 5, 0, 0]), B: foe() }).start('A').no('attack:0', 'B');
    expect(at(['gear.spyglass'])).toBe(at([]));
  });
  it('audit gear.waterskin (4664): heat too, for its user alone, and a second Hero suffers', () => {
    C.addRule('wea.agear.heat', 'wea.agear.heat', { name: 'Heat', tags: ['heat', 'thirst'], on: [{ at: 'actEnd', who: 'any', do: [{ op: 'lose', to: 'self', roll: '1' }] }] });
    const t = put(['AC..B'], { A: hero(['gear.waterskin']), C: hero(), B: foe() }).start('A').act('item:0').set((s) => { s.global.push({ r: 'wea.agear.heat', id: 911, own: -1, wx: 1 } as never); });
    t.end().start('C').end();
    expect([t.u('A').hp, t.u('C').hp]).toEqual([20, 19]);
  });
  it('audit gear.arctic-gear (4665): an ice attack of 1 damage still hurts', () => {
    const t = put(['A...B'], { A: hero(['gear.arctic-gear']), B: foe() }).start('B');
    run(t, 'fx.agear.ice', 'A', [{ op: 'damage', to: 'tgt', roll: '1', type: 'ice' }], 'B');
    expect(t.u('A').hp).toBe(19);
  });
});
