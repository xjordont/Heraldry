// The independent audit of batch gear: what a careless reading of 7.1 to 7.17 gets wrong.
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { C, legal, ready, table, type Db, type Table, type Who } from '../kit.ts';
import { D, setDb as setData } from '../../src/engine/data.ts';
import { TAG, type ItemInst, type RuleSpec } from '../../src/engine/types.ts';
import { dress, equipNo, itemName, PERMANENT_MAX } from '../../src/setup/create.ts';
import { rollTable, ware } from '../../src/scenarios/treasure.ts';
import { T } from '../../src/scenarios/data.ts';
import { lightOf as shine, zoneCells } from '../../src/engine/space.ts';
import { grid } from '../../src/engine/geom.ts';
import { addObj } from '../../src/scenarios/objects.ts';

let db: Db, n = 0;
beforeAll(async () => { db = await ready('gear', 'poison-1', 'potion-1', 'psychic-1'); });
type Ab = [number, number, number, number];
const items = (l: string[]): ItemInst[] => l.map((x) => { const [e, slot] = x.split('@'); return { e, q: 1, ...(slot ? { slot: slot as 'main' } : {}) }; });
const hero = (l: string[] = [], x: Partial<Who> = {}, ab: Ab = [0, 0, 0, 0]): Who => ({ plain: ab, rec: { items: items(l) }, ...x });
const foe = (x: Partial<Who> = {}): Who => ({ plain: [0, 0, 0, 0], side: 1, ...x });
const put = (rows: string[], who: Record<string, Who>, x: object = {}): Table => table({ rows, who, ...x } as never);
const xy = (t: Table, who: string): [number, number] => { const u = t.u(who); return [u.sq % t.s.map.w, Math.floor(u.sq / t.s.map.w)]; };
const has = (t: Table, who: string, c: string): boolean => t.u(who).cond.some((x) => x.c === c);
const qty = (t: Table, who: string, e: string): number => t.u(who).items.filter((x) => x.e === e).reduce((k, x) => k + x.q, 0);
const awake = (t: Table, group: number): boolean => t.s.groups[group - 1].awake;
const lightOf = (t: Table, who = 'A'): number => shine(t.s, t.u(who));
const rule = (spec: RuleSpec): string => { const id = `fx.agear.r${n++}`; C.addRule(id, id, spec); return id; };
/** One piece of terrain on these squares. */
const paint = (t: Table, cells: [number, number][], type: 0 | 1 | 2 | 3, tags: number, sem: string[] = []): Table => t.set((s) => {
  const m = { ...s.map, type: s.map.type.slice(), tags: s.map.tags.slice(), feat: s.map.feat.slice(), features: [...s.map.features] }, l = cells.map(([x, y]) => y * s.map.w + x);
  for (const q of l) { m.type[q] = type; m.tags[q] = tags; m.feat[q] = m.features.length; }
  m.features.push({ id: `p${l[0]}`, name: 'Piece', type, tags: [], cells: l, sem } as never);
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
    expect([inside(db.potions.all as never, 4242, 4383), inside(db.poisons.all as never, 4383, 4525), inside(db.scrolls.all as never, 4525, 4708), inside(db.gear.all as never, 4708, 4744)]).toEqual([true, true, true, true]);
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
    paint(t, [[1, 0]], 3, TAG.door, ['locked']).start('A').act('ability:gear.bell#act.solid', [1, 0]);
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
  it('audit gear.grappling-hook (4645): not where LOS is blocked, and the hook and the Rope are kept', () => {
    const t = put(['A.#.w'], { A: hero(['gear.grappling-hook', 'gear.rope'], {}, [2, 0, 0, 0]) }).start('A');
    expect(t.no('item:0', [4, 0])).toBeTruthy();
    const u = put(['A...w'], { A: hero(['gear.grappling-hook', 'gear.rope']) }).start('A').act('item:0', [4, 0]);
    // RC532 3463: "Other adventuring equipment is not expended unless its entry says so."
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
    paint(t, [[1, 0]], 3, TAG.door, ['locked']).start('A').dice([20, 1]).act('ability:gear.lockpicks#act.door', [1, 0]);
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

describe('the closing audit: what was corrected, and what waited for the engine', () => {
  type Spec = { target?: { t: string; range?: unknown; shape?: Record<string, unknown>; los?: boolean; n?: number }[]; do?: unknown[] };
  /** The entries as the book prints them: the game's own data has no text. */
  const texts = (f: string): { id: string; text: string; lines: [number, number] }[] => JSON.parse(readFileSync(join(import.meta.dirname, `../../data/generated/${f}.json`), 'utf8')) as never;
  /** Every spec that is written for a potion or a scroll, with its printed text. New batches are read as soon as they stand there. */
  const written = async (kind: 'potion' | 'scroll'): Promise<[string, string, Spec][]> => {
    const dir = join(import.meta.dirname, '../../data/effects'), out: [string, string, Spec][] = [];
    for (const f of readdirSync(dir).filter((x) => x.startsWith(`${kind}-`) && !x.includes('.custom'))) {
      const m = ((await import(/* @vite-ignore */ join(dir, f))) as { default: { uses?: Record<string, Spec>; powers?: Record<string, Spec> } }).default;
      for (const [id, x] of Object.entries({ ...m.uses, ...m.powers })) {
        const row = texts(`${kind}s`).find((y) => y.id === id);
        if (row) out.push([id, row.text.replace(/\*\*/g, ''), x]);
      }
    }
    return out;
  };
  /** These squares are 2" up. */
  const raise = (t: Table, cells: [number, number][], h = 2): Table => t.set((s) => { const m = { ...s.map, elev: s.map.elev.slice() }; for (const [x, y] of cells) m.elev[y * m.w + x] = h; s.map = m; });
  const free = (): string => rule({ mods: [{ q: 'noProvoke' }] });

  it('closing rule.7-2 (3389): with five equipped, a held one may be changed for another, and an Enchanted weapon never counts', () => {
    const five = ['itm.cloak-of-eternity@back', 'itm.boots-of-the-infinite-gale@feet', 'itm.belt-of-the-titans@waist', 'itm.amulet-of-immortality@neck', 'itm.ember-dagger@main'];
    const t = put(['A...B'], { A: hero([...five, 'itm.sunblade', 'wpn.longsword'], {}, [9, 9, 9, 9]), B: foe() }).set((s) => { Object.assign(s.units[0].items[6], { qual: ['qual.w.enchanted'], plus: 1 }); }).start('A'), ap = t.u('A').ap;
    t.decide({ n: t.s.ask!.n, act: { k: 'gear', main: 5 } } as never);
    expect([t.u('A').weapons.map((w) => w.w), t.u('A').ap]).toEqual([['itm.sunblade'], ap - 1]);
    const u = put(['A...B'], { A: hero([...five.slice(0, 4), 'itm.hanged-mans-knucklebone@ring1', 'wpn.longsword'], {}, [9, 9, 9, 9]), B: foe() }).set((s) => { Object.assign(s.units[0].items[5], { qual: ['qual.w.enchanted'], plus: 1 }); }).start('A');
    u.decide({ n: u.s.ask!.n, act: { k: 'gear', main: 5 } } as never);
    expect(u.u('A').weapons).toHaveLength(1);
  });
  it('closing rule.7-16 (4635): what lists its cost is not stopped with Interact, what lists none costs 1 AP, and a passive one works with 0 AP', () => {
    const no = rule({ mods: [{ q: 'noUse', v: 'interact' }] });
    const t = put(['A...B'], { A: hero(['gear.signal-whistle', 'gear.candles', 'gear.climbing-kit'], { rules: [no] }), B: foe() }).start('A');
    expect([t.no('item:0'), !!t.no('item:1', [0, 0])]).toEqual([null, true]);
    const u = put(['A...B'], { A: hero(['gear.candles', 'gear.crowbar'], { ap: 1 }), B: foe() }).start('A').act('item:0', [0, 0]);
    expect([u.u('A').ap, total(u, { about: 'force door' })]).toEqual([0, 12]);
  });
  it('closing rule.7-13-1 (4175 to 4179): every potion that is written takes its area and target from the general rule', async () => {
    const l = await written('potion');
    expect(l.length).toBeGreaterThanOrEqual(40);
    for (const [id, text, x] of l) {
      const thrown = /Thrown (\d+)" \(Aura (\d+)"\)/.exec(text), t = x.target?.[0], all = JSON.stringify(x);
      if (thrown) expect([t?.t, t?.shape, t?.range, t?.los], id).toEqual(['area', { burst: Number(thrown[2]) }, Number(thrown[1]), undefined]);
      // The Dragon Egg's Aura has a centre of its own, the marker "in an adjacent space" (4238), so 4179 does not move it to the user.
      else if (/Place a marker in an adjacent space\b/.test(text)) expect([t?.t, all.includes('"at":"t0"')], id).toEqual(['point', true]);
      else if (/^(?!.*(Light Source|Fear|within)).*\bAura \d+"/.test(text)) expect(all, id).toMatch(/"at":"self","shape":\{"aura":\d+\},"still":true/);
      // "You cannot be chosen as the target of" (4250, 4294) names no target of the potion: "explicit self-only wording remains self-only".
      else if (/\bas the target of\b/.test(text)) expect(t, id).toBeUndefined();
      // "The target" without a range is the user or one adjacent ally.
      else if (/\b[Tt]he target\b/.test(text) && !/within|Range/.test(text)) expect(t, id).toMatchObject({ t: 'unit', who: 'allyOrSelf' });
    }
  });
  it('closing rule.7-13-1 (4179): the Aura of a potion that is not thrown stays where the user stood', () => {
    const t = put(['A.........B'], { A: hero(['pot.t1.smokestick']), B: foe() }).start('A').act('item:0');
    const was = t.s.zones[0].cells.length ? [...t.s.zones[0].cells] : [];
    t.move(5, 0);
    expect([was.includes(t.sq(3, 0)), was.includes(t.sq(4, 0)), t.s.zones[0].cells, t.s.zones[0].on]).toEqual([true, false, was, undefined]);
  });
  it('closing rule.7-15.scroll-rules (4473): every scroll that is written takes its targets and its geometry from the general rule', async () => {
    const l = await written('scroll');
    expect(l.length).toBeGreaterThanOrEqual(30);
    for (const [id, text, x] of l) {
      if (text.includes('Reaction]')) { expect((x as { react?: unknown }).react, id).toBeTruthy(); continue; }
      expect((x as { react?: unknown }).react, id).toBeUndefined();
      const t = x.target?.[0], range = /Range (\d+)"/.exec(text), sq = /(\d)"×(\d)" square/.exec(text), own = /\b(Line|Cone) (\d+)"/.exec(text);
      if (range) expect([t?.range, t?.los], id).toEqual([Number(range[1]), undefined]);
      if (range && /\b[Tt]he target\b/.test(text) && !sq) expect([t?.t, t?.n ?? 1], id).toEqual(['unit', 1]);
      if (sq) expect([t?.t, t?.shape, t?.range], id).toEqual(['area', { rect: [Number(sq[1]), Number(sq[2])] }, range ? Number(range[1]) : 6]);
      if (own && !range) { const d = Number(own[2]); expect([t?.t, t?.range, t?.shape], id).toEqual(['area', undefined, own[1] === 'Cone' ? { cone: d } : { line: [d, 1] }]); }
    }
  });
  it('closing rule.7-17-2 (4682, 4683): each entry of 7.17.3 stands on the table of its tier and category, and all entries have one chance', () => {
    const l = texts('special-items').filter((x) => x.lines[0] > 4943); // RC531: 7.17.3 begins at 4943.
    expect(l).toHaveLength(29);
    for (const x of l) {
      const [, tier, what] = /^\*\*Tier (\d) (.+)\*\*/.exec(x.text)!;
      const id = ({ 'Special Item': `tier-${tier}-special-items`, 'Special Weapon': `tier-${tier}-special-weapons`, 'Legendary Weapon': 'tier-5-legendary-artifact-weapons', 'Legendary Artifact': 'tier-5-legendary-artifacts' } as Record<string, string>)[what];
      const on = [...T.tables.values()].filter((t) => (t.entries as { item?: { e: string } }[]).some((e) => e.item?.e === x.id)) as unknown as { id: string; die: number; entries: { item: { e: string } }[] }[];
      expect(on.map((t) => t.id), x.id).toEqual([id]);
      expect([on[0].die, new Set(on[0].entries.map((e) => e.item.e)).size], id).toEqual([0, on[0].entries.length]);
    }
  });
  it('closing rule.7-17-2 (4688): a weapon of 7.17.3 keeps its printed requirement, Hands, damage, and traits', () => {
    const w = D.weapon({ e: 'itm.caels-vigil-blade', q: 1 })! as unknown as { hands: number; dice: string; traits: string[]; range: unknown };
    expect(equipNo(db, { anc: 'anc.human', ab: [3, 0, 0, 3] }, { e: 'itm.caels-vigil-blade', q: 1 })).toBeNull();
    expect(equipNo(db, { anc: 'anc.human', ab: [3, 0, 0, 2] }, { e: 'itm.caels-vigil-blade', q: 1 })).toMatch(/SPI/);
    expect([w.hands, w.range]).toEqual([1, (D.weapon({ e: 'wpn.longsword', q: 1 }) as unknown as { range: unknown }).range]);
    const t = put(['AB'], { A: hero(['itm.caels-vigil-blade@main'], {}, [3, 0, 0, 3]), B: foe({ rules: [rule({ mods: [{ q: 'immune', v: 'slashing' }] })] }) }).start('A').dice([8, 4]).act('attack:0', 'B');
    expect(t.evs('damage')[0].type).toBe('holy');
  });

  const sleeper = (x: Partial<Who> = {}): Who => ({ m: 'mon.goblin', asleep: true, ...x });
  const door = (t: Table, x: number, y: number, acts: string[] = []): number => { t.run((g) => { addObj(g, { kind: 'door', key: `door${n++}`, name: 'Door', at: t.sq(x, y), x: { open: 0 }, terrain: { type: 3 }, acts } as never); }); return t.s.objs.length - 1; };
  it('closing gear.bell (4639): an attempt that leaves the door shut is silent, and the one that opens it rings', () => {
    const id = `fx.agear.k${n++}`;
    C.addRule(id, id, { name: 'Door', acts: [{ id: 'open', cost: { ap: 1 }, interact: true, open: true, do: [{ op: 'check', who: 'self', ab: 'STR', pass: [{ op: 'object', how: 'set', of: 'obj', x: { open: 1 }, pass: true, terrain: { type: 0 } }] }] }] } as never);
    const t = put(['A' + '.'.repeat(17) + 'S'], { A: hero(['gear.bell'], { ap: 6 }), S: sleeper() });
    const o = door(t, 1, 0, [`${id}#act.open`]);
    t.start('A').act('ability:gear.bell#act.door', { o: [o] });
    expect(bells(t)).toBe(2);
    t.dice([20, 5]).act(`interact:${o}:${id}#act.open`);
    expect([awake(t, 1), bells(t)]).toEqual([false, 2]);
    t.dice([20, 15]).act(`interact:${o}:${id}#act.open`);
    expect([awake(t, 1), bells(t), t.evs('note').filter((e) => e.k === 'bell').length <= 1]).toEqual([true, 0, true]);
  });
  it('closing gear.bell (4639): a Power that opens the door from afar rings it, and one about something else does not', () => {
    const t = put(['A.....B' + '.'.repeat(12) + 'S'], { A: hero(['gear.bell'], { ap: 9 }), B: foe(), S: sleeper() });
    const o = door(t, 1, 0); door(t, 5, 0);
    t.start('A').act('ability:gear.bell#act.door', { o: [o] });
    // The door is opened by what the Power does, 5" away from its caster, inside a cast of it.
    const cast = 'pow.agear.hand';
    const fire = (): void => { t.run((g) => { g.fire('actionDone', { u: t.id('B'), e: { kind: 'power', ok: 1, ent: cast } } as never); }); };
    fire();
    expect([awake(t, 1), bells(t)]).toEqual([false, 2]);
    run(t, cast, 'B', [{ op: 'object', how: 'set', of: `obj:${t.s.objs[o].key}`, x: { open: 1 }, pass: true, terrain: { type: 0 } }]);
    fire();
    expect([awake(t, 1), bells(t)]).toEqual([true, 0]);
  });
  it('closing gear.bell (4639): who takes the container away rings it, an ally too', () => {
    const t = put(['A' + '.'.repeat(17) + 'S', 'C' + '.'.repeat(18)], { A: hero(['gear.bell']), C: hero(), S: sleeper() });
    const o = chest(t, 1, 0, { carry: true });
    t.start('A').act('item:0', [1, 0]);
    t.run((g) => { t.s.objs[o].held = -1; g.fire('pickedUp', { u: t.id('C'), e: { obj: o, kind: 'chest' } } as never); });
    expect([awake(t, 1), bells(t)]).toEqual([true, 0]);
  });
  it('closing gear.caltrops (4640): a push from one space within 2" to another ends in the first, one straight out is not stopped, and a second enemy walks', () => {
    const at = (d: number, x: number): Table => run(put(['.A.B......'].map((r) => r.replace('B', '.').replace(/^(.{0,9})/, (m) => m.slice(0, x) + 'B' + m.slice(x + 1))), { A: hero(['gear.caltrops']), B: foe() }).start('A').act('item:0', [1, 0]), 'fx.agear.push', 'B', [{ op: 'push', to: 'tgt', d }]);
    // The marker is at 1, so 2 and 3 are within 2".
    expect(xy(at(3, 2), 'B')).toEqual([3, 0]);
    expect(xy(at(3, 3), 'B')).toEqual([6, 0]);
    const t = put(['A.....BC', '........'], { A: hero(['gear.caltrops']), B: foe({ spd: 9, rules: [free()] }), C: foe({ spd: 9, rules: [free()] }) }).start('A').act('item:0', [0, 0]).end().start('B').move(1, 0);
    expect(xy(t, 'B')).toEqual([2, 0]);
    t.end().start('C').move(1, 1);
    expect(xy(t, 'C')).toEqual([1, 1]);
  });
  it('closing gear.snare (4651): a push within 1" springs it once, and the second enemy is safe', () => {
    const t = put(['.AB.C...'], { A: hero(['gear.snare']), B: foe(), C: foe() }).start('A').act('item:0', [2, 0]).dice([4, 3]);
    run(t, 'fx.agear.push', 'B', [{ op: 'push', to: 'tgt', d: 1 }]);
    expect([xy(t, 'B'), t.u('B').hp, has(t, 'B', 'immobilized'), t.s.zones.length]).toEqual([[3, 0], 17, true, 0]);
    run(t.dice(), 'fx.agear.pull', 'C', [{ op: 'pull', to: 'tgt', d: 1 }]);
    expect([t.u('C').hp, has(t, 'C', 'immobilized')]).toEqual([20, false]);
  });
  it('closing gear.chalk (4642): the marked square alone, not one beside it, and only what is about finding', () => {
    const t = put(['A...B', '.....'], { A: hero(['gear.chalk'], { ap: 6 }), B: foe() }).start('A').act('item:0', [1, 0]);
    const l = [clue(t, 1, 1), clue(t, 1, 0, 'lever'), clue(t, 1, 0)];
    expect(l.map((o) => adv(t, o))).toEqual([false, false, true]);
  });
  it('closing gear.magnifying-glass (4650): a diagonal neighbour is adjacent, 2" is not, whatever has the same key, and Bandages are no observation', () => {
    const t = put(['A....B', '......'], { A: hero(['gear.magnifying-glass'], {}), B: foe() }).start('A');
    const l = [clue(t, 1, 1, 'clue', 'fx.agear.t3'), clue(t, 2, 0, 'clue', 'fx.agear.t3'), clue(t, 0, 1, 'lever')];
    expect(l.map((o) => adv(t, o))).toEqual([true, false, false]);
  });
  it('closing gear.rope (4659): whoever climbs it, an enemy too, pays 1" for 1" and makes no Check, and away from it nothing is easier', () => {
    const go = (spd: number, to: [number, number], rope: boolean): boolean => {
      const t = raise(put(['..A1.B.1', '........'], { A: hero(['gear.rope']), B: foe({ spd, rules: [free()] }) }), [[3, 0], [7, 0]]).start('A');
      if (rope) t.act('item:0', [3, 0]);
      t.end().start('B').dice();
      try { t.move(...to); return xy(t, 'B')[0] === to[0] && t.evs('check').length === 0; } catch { return false; }
    };
    // From 5 to 4 is 1", and the climb of 2" costs 2", with the step onto the ledge 1" more.
    expect([go(9, [3, 0], true), go(9, [3, 0], false), go(9, [7, 0], true)]).toEqual([true, false, false]);
  });
  it('closing gear.rope (4659), gear.grappling-hook (4645): a Rope that hangs stays there and is not expended, so that it hangs in a second place as well', () => {
    const ropes = (t: Table): number => t.s.zones.filter((z) => /Rope/.test(z.name)).length / 2;
    const t = put(['.wA..w.B'], { A: hero(['gear.rope', 'gear.grappling-hook'], { ap: 9 }), B: foe() }).start('A').act('item:0', [1, 0]);
    expect([ropes(t), t.s.zones.some((z) => z.cells.includes(t.sq(1, 0)))]).toEqual([1, true]);
    // RC532 3463: "Other adventuring equipment is not expended unless its entry says so."
    expect(ropes(t.act('item:1', [5, 0]))).toBe(2);
    const u = put(['.wA..w.B'], { A: { plain: [0, 0, 0, 0], ap: 9, rec: { items: [{ e: 'gear.rope', q: 2 }, { e: 'gear.grappling-hook', q: 1 }] } }, B: foe() }).start('A').act('item:0', [1, 0]).act('item:1', [5, 0]);
    expect(ropes(u)).toBe(2);
  });
  it('closing gear.grappling-hook (4645): the hooked Rope is climbed like any other, and its range follows STR', () => {
    const t = raise(put(['A...1..B'], { A: hero(['gear.grappling-hook', 'gear.rope'], { ap: 9 }), B: foe() }), [[4, 0]]).start('A').act('item:0', [4, 0]);
    t.dice().move(3, 0).move(4, 0);
    expect([xy(t, 'A'), t.evs('check').length]).toEqual([[4, 0], 0]);
    const far = (str: number): string | null => put(['A' + '.'.repeat(8) + 'w'], { A: hero(['gear.grappling-hook', 'gear.rope'], {}, [str, 0, 0, 0]) }).start('A').no('item:0', [9, 0]);
    expect([!!far(0), far(1)]).toEqual([true, null]);
  });
  it('closing gear.hammer (4646): what is not breakable cannot be chosen, and every combatant in reach is left alone', () => {
    const t = put(['A#.B', '.#..'], { A: hero(['gear.hammer']), B: foe() });
    expect(paint(t, [[1, 0]], 2, 0).start('A').no('item:0', [1, 0])).toBeTruthy();
    const u = put(['A#.B', '.#..'], { A: hero(['gear.hammer'], {}, [4, 0, 0, 0]), B: foe() });
    paint(u, [[1, 0], [1, 1]], 2, TAG.breakable).start('A').dice([20, 8]).act('item:0', [1, 0]);
    expect([type(u, 1, 0), type(u, 1, 1), u.u('B').hp, qty(u, 'A', 'gear.hammer')]).toEqual([0, 0, 20, 1]);
  });
  it('closing gear.healers-kit (4647): a Knocked Out ally beside the user is healed, a failure heals nobody, and the Kit is still there', () => {
    const t = put(['AC.B'], { A: hero(['gear.healers-kit']), C: hero([], { hp: 0 }), B: foe() }).start('A').dice([20, 11]).act('item:0', 'C');
    expect(t.u('C').hp).toBe(0);
    t.dice([20, 12], [4, 3]).act('item:0', 'C');
    expect([t.u('C').hp, qty(t, 'A', 'gear.healers-kit')]).toEqual([3, 1]);
  });
  it('closing gear.lockpicks (4654): a failure that is no natural 1 leaves them whole, a natural 1 on a locked chest breaks them, and what is not locked is no target', () => {
    const t = put(['A...B', '.....'], { A: hero(['gear.lockpicks'], { ap: 6 }), B: foe() });
    const a = chest(t, 1, 0, { x: { locked: 1 } }), b = chest(t, 1, 1);
    t.start('A');
    expect(t.no('item:0', { o: [b] })).toBeTruthy();
    t.dice([20, 2]).act('item:0', { o: [a] });
    expect([qty(t, 'A', 'gear.lockpicks'), t.s.objs[a].x!.locked]).toEqual([1, 1]);
    t.dice([20, 1]).act('item:0', { o: [a] });
    expect([qty(t, 'A', 'gear.lockpicks'), t.s.objs[a].x!.locked]).toEqual([0, 1]);
  });
  it('closing gear.manacles (4656): not on a beast of a Companion, no Check for the Knocked Out, and a success keeps them off and in the bag', () => {
    const t = put(['AC.B'], { A: hero(['gear.manacles'], { side: 1 }), C: hero([], { side: 0, cond: { prone: true } }), B: foe() });
    t.start('A').dice([20, 12]).act('item:0', 'C');
    expect([t.u('C').rules.length, qty(t, 'A', 'gear.manacles')]).toEqual([0, 1]);
    const hire = (types: string[]): string | null => put(['AC.B'], { A: hero(['gear.manacles'], { side: 1 }), C: hero([], { side: 0, cond: { prone: true } }), B: foe() }).set((s) => { const u = s.units.find((x) => x.side === 0)!; Object.assign(u, { kind: 'hireling', tags: types, types }); }).start('A').no('item:0', 'C');
    expect([hire([]), !!hire(['beast'])]).toEqual([null, true]);
    const k = put(['AC.B'], { A: hero(['gear.manacles'], { side: 1 }), C: hero([], { side: 0, hp: 0 }), B: foe() }).start('A').dice().act('item:0', 'C');
    expect([k.u('C').rules.length, k.left]).toEqual([1, 0]);
  });
  it('closing gear.oil (4657): a Torch that steps from one pool into another lights the second, and a hooded Lantern lights none', () => {
    const t = put(['A.B....', '.......'], { A: hero(['gear.oil', 'gear.oil'], { ap: 6 }), B: foe({ ap: 4, rec: { items: items(['gear.torch@main']) }, rules: [free()] }) }).start('A').act('item:0', { at: [1, 0] });
    t.move(3, 1).act('item:1', { at: [3, 1] }).end();
    expect(t.s.zones).toHaveLength(2);
    t.start('B').free().move(3, 0);
    expect([has(t, 'B', 'burning'), t.s.zones.length < 2]).toEqual([true, true]);
    const u = put(['A.....B'], { A: hero(['gear.oil']), B: foe({ spd: 9, ap: 4, rec: { items: items(['gear.lantern@main']) } }) }).start('B').act('ability:gear.lantern#act.off').end().start('A').act('item:0', { at: [1, 0] }).end().start('B').dice().move(2, 0);
    expect([u.u('B').hp, u.s.zones.length]).toEqual([20, 1]);
  });
  it('closing gear.oil (4657): whoever is Burning lights it, everyone in it suffers once, and nobody outside', () => {
    const t = put(['A....BC'], { A: hero(['gear.oil']), B: foe({ spd: 9, cond: { burning: true } }), C: foe() }).start('A').act('item:0', { at: [1, 0] }).end().start('B');
    const hp = t.u('B').hp;
    t.dice([4, 4], [4, 4]).move(2, 0);
    expect([hp - t.u('B').hp, t.u('A').hp, t.u('C').hp, t.s.zones.length]).toEqual([4, 16, 20, 0]);
  });
  it('closing gear.pole-10-foot (4658): a trap by the end of the pole is sprung without the user, and every hazard of the map there is passed', () => {
    const trap: RuleSpec = { name: 'Dart trap', tags: ['trap'], on: [{ at: 'enters', who: 'any', once: 'adventure', do: [{ op: 'damage', to: 'self', roll: '3', type: 'piercing' }] }] };
    const lay = (t: Table): Table => { const id = `fx.agear.trap${n++}`; C.addProg(id, id, [{ op: 'zone', at: 'point', shape: { aura: 0 }, until: 'adventure', name: 'Dart trap', rule: trap }] as never); return t.run((g) => g.push('prog', { c: { self: t.id('B'), tgt: t.id('B'), by: t.id('B'), own: t.id('B'), it: -1, src: -1, ent: id, names: { point: t.sq(3, 0) } } as never, ps: [{ p: id, i: 0 }] })); };
    const go = (die: number): number => { const t = lay(put(['A......B'], { A: hero(['gear.pole-10-foot']), B: foe() }).start('A')).dice([20, die]).act('item:0', [1, 0]).move(3, 0); return 20 - t.u('A').hp; };
    expect([go(12), go(11)]).toEqual([0, 3]);
    const two = (die: number): number => {
      const t = table({ rows: ['Ax.y..B'], who: { A: hero(['gear.pole-10-foot']), B: foe() }, feature: { x: { hazard: { roll: '3', type: 'fire' } } as never, y: { hazard: { roll: '2', type: 'acid' } } as never } });
      t.start('A').dice([20, die]).act('item:0', [1, 0]).move(1, 0).move(3, 0);
      return 20 - t.u('A').hp;
    };
    expect(two(12)).toBe(0);
  });
  it('closing gear.spikes-iron (4662): a door that is an object is secured and forced too, and STR 3 cannot', () => {
    const go = (str: number): [Table, string | undefined] => {
      const t = put(['A...B', '.....'], { A: hero(['gear.spikes-iron'], { ap: 6 }, [str, 0, 0, 0]), B: foe() });
      const o = door(t, 1, 0); t.start('A').act('ability:gear.spikes-iron#act.door', { o: [o] });
      expect(t.no('ability:gear.spikes-iron#act.door', { o: [o] })).toBeTruthy();
      return [t, legal.actions(t.s, t.id('A')).filter((b) => !b.no).map((b) => b.id).find((x) => x.includes('act.force'))];
    };
    expect(go(3)[1]).toBeUndefined();
    const [t, b] = go(4);
    expect(() => t.move(1, 0)).toThrow();
    t.act(b!);
    expect([t.s.objs[0].x!.open, t.s.zones.length]).toEqual([1, 0]);
    t.move(1, 0);
    expect(xy(t, 'A')).toEqual([1, 0]);
  });
  it('closing gear.spikes-iron (4662): a spike anchors a Rope on the bare edge of a height, and needs one', () => {
    const at = (l: string[]): Table => raise(put(['A.....B'], { A: hero(l, { ap: 6 }), B: foe() }), [[1, 0]]).start('A');
    expect(at(['gear.spikes-iron']).no('ability:gear.spikes-iron#act.anchor', [1, 0])).toBeTruthy();
    expect(at(['gear.rope', 'gear.spikes-iron']).no('item:0', [1, 0])).toBeTruthy();
    const t = at(['gear.rope', 'gear.spikes-iron']).act('ability:gear.spikes-iron#act.anchor', [1, 0]).dice().move(1, 0);
    // 4662: "Spikes, Iron (10)": one of the ten is used, and the bag stays.
    expect([xy(t, 'A'), t.u('A').items.find((x) => x.e === 'gear.spikes-iron')?.charges, qty(t, 'A', 'gear.rope')]).toEqual([[1, 0], 9, 1]); // the Rope is kept: see the sentence at 7.2 (RC532 3463)
  });
  it('closing gear.arctic-gear (4665): fire of a climate, 2 ice, and the wearer\'s companions are not covered', () => {
    const lost = (type: string, roll: string, tag: string): number[] => {
      const id = `wea.agear.${n++}`;
      C.addRule(id, id, { name: 'Cold', tags: ['cold', tag] as never, on: [{ at: 'actEnd', who: 'any', do: [{ op: 'damage', to: 'self', roll, type: type as never }] }] });
      const t = put(['AC..B'], { A: hero(['gear.arctic-gear']), C: hero(), B: foe() }).set((s) => { s.global.push({ r: id, id: 920 + n, own: -1, wx: 1 } as never); }).start('A').end().start('C').end();
      return [20 - t.u('A').hp, 20 - t.u('C').hp];
    };
    expect([lost('ice', '1', 'ice'), lost('ice', '2', 'ice'), lost('fire', '1', 'ice')]).toEqual([[0, 1], [2, 2], [1, 1]]);
  });
});

describe('the sweep: rows that were corrected, audited by somebody else', () => {
  const sleepy = (x: Partial<Who> = {}): Who => ({ m: 'mon.goblin', asleep: true, ...x });
  const lift = (t: Table, cells: [number, number][], h = 2): Table => t.set((s) => { const m = { ...s.map, elev: s.map.elev.slice() }; for (const [x, y] of cells) m.elev[y * m.w + x] = h; s.map = m; });
  it('sweep gear.bell (4639): whoever comes through rings it, an enemy or the one who hung it, and whoever stands beside it does not', () => {
    const go = (who: 'A' | 'B', to: [number, number]): boolean => {
      const t = put(['AcB' + '.'.repeat(17) + 'S', '.'.repeat(21)], { A: hero(['gear.bell'], { ap: 6 }), B: foe({ ap: 6, rules: [rule({ mods: [{ q: 'noProvoke' }] })] }), S: sleepy() }).start('A').act('item:0', [1, 0]);
      expect(t.u('A').ap).toBe(5);
      if (who === 'B') t.end().start('B');
      t.free().move(...to);
      return awake(t, 1);
    };
    expect([go('A', [1, 0]), go('B', [1, 0]), go('B', [2, 1])]).toEqual([true, true, false]);
  });
  it('sweep gear.grappling-hook (4645): the Rope comes with the same 1 AP, none is placed without one, and it is climbed down as well', () => {
    const t = lift(put(['A..1..B'], { A: hero(['gear.grappling-hook', 'gear.rope'], { ap: 9 }), B: foe() }), [[3, 0]]).start('A').act('item:0', [3, 0]);
    expect(t.u('A').ap).toBe(8);
    t.dice().move(2, 0).move(3, 0).decide({ n: t.ask!.n, act: { k: 'move', mode: 'walk', path: [[t.sq(2, 0), 'c']] } } as never);
    expect([xy(t, 'A'), t.evs('check').length]).toEqual([[2, 0], 0]);
    expect(put(['A..w'], { A: hero(['gear.grappling-hook']) }).start('A').no('item:0', [3, 0])).toBeTruthy();
  });
  it('sweep gear.manacles (4656): the wearer makes no Reflex Attack, and a failed Check to break free costs 2 AP and leaves them on', () => {
    const t = put(['AC.B'], { A: hero(['gear.manacles'], { side: 1, ap: 4 }), C: hero(['wpn.longsword@both'], { side: 0, hp: 0 }), B: foe() }).start('A').act('item:0', 'C').set((s) => { s.units[t0(s)].hp = 9; s.units[t0(s)].cond = []; });
    t.say('reflex').dice().move(0, 1);
    expect([t.u('C').ap, t.evs('attack').length]).toEqual([3, 0]);
    t.end().start('C').dice([20, 2]).act('ability:fx.gear.manacled#act.break');
    expect([t.u('C').ap, t.u('C').rules.some((r) => r.r === 'fx.gear.manacled'), !!t.no('attack:0', 'B')]).toEqual([1, true, true]);
  });
  const t0 = (s: Table['s']): number => s.units.findIndex((u) => u.side === 0);
  it('sweep gear.oil (4657): a Large combatant with one square in it suffers it once, and Burning is over with the round', () => {
    const t = put(['A..O....B', '.........'], { A: hero(['gear.oil'], { ap: 6 }), O: { m: 'mon.ogre' }, B: foe() }).start('A').move(1, 0).act('item:0', { at: [2, 0] });
    t.move(0, 1);
    const hp = t.u('O').hp;
    const id = rule({ name: 'Spark', acts: [{ id: 'go', name: 'Spark', cost: {}, target: [{ t: 'unit', who: 'any', range: 12 }], do: [{ op: 'damage', to: 't0', roll: '1', type: 'fire', noDodge: true }] }] } as never);
    t.set((s) => { s.units[t.id('A')].rules.push({ r: id, id: s.nextId++, own: -1 }); });
    // One d4: the Ogre is one combatant, and A stands outside.
    t.dice([4, 3]).act(`ability:${id}#act.go`, 'O');
    expect([hp - t.u('O').hp, has(t, 'O', 'burning'), t.u('A').hp, t.s.zones.length, t.left]).toEqual([1 + 3, true, 20, 0, 0]);
    t.free().end().round();
    expect(has(t, 'O', 'burning')).toBe(false);
  });
  it('sweep gear.pole-10-foot (4658): what it has done is over with the activation, and it is for the user alone', () => {
    const mk = (): Table => table({ rows: ['A..x..B', 'C......'], who: { A: hero(['gear.pole-10-foot']), B: foe(), C: hero() }, feature: { x: { hazard: { roll: '3', type: 'fire' } } as never } }).start('A').dice([20, 15]).act('item:0', [1, 0]);
    const t = mk().end().round().start('A').move(3, 0), u = mk().end().start('C').move(3, 0);
    expect([t.u('A').hp, u.u('C').hp]).toEqual([17, 17]);
  });
  it('sweep gear.rope (4659): a Large climber pays 1" for 1" beside the Rope and makes no Check', () => {
    const go = (spd: number, rope: boolean): boolean => {
      const t = lift(put(['A..11.B.', '...11...', '........'], { A: hero(['gear.rope'], { ap: 9, spd }), B: foe() }), [[3, 0], [4, 0], [3, 1], [4, 1]]).set((s) => { const u = s.units[0]; u.sz = 2; }).start('A');
      t.move(1, 0);
      if (rope) t.act('item:0', [3, 0]);
      t.dice();
      try { t.move(3, 0); return xy(t, 'A')[0] === 3 && t.evs('check').length === 0; } catch { return false; }
    };
    expect([go(4, true), go(4, false)]).toEqual([true, false]);
  });
  it('sweep gear.spikes-iron (4662): one of the ten for each door, and an enemy with STR 4 may force it from the other side', () => {
    const t = put(['A#B', '##.'], { A: { plain: [0, 0, 0, 0], ap: 6, rec: { items: [{ e: 'gear.spikes-iron', q: 1 }] } }, B: { ...foe({ ap: 6 }), plain: [4, 0, 0, 0] } });
    paint(t, [[1, 0]], 3, TAG.door).start('A').act('item:0', [1, 0]);
    expect([t.u('A').items[0].charges, t.u('A').ap, !!t.no('item:0', [1, 0])]).toEqual([9, 5, true]);
    t.end().start('B');
    const b = legal.actions(t.s, t.id('B')).find((x) => x.id.includes('act.force'))!;
    expect(b.no ?? null).toBeNull();
    t.act(b.id);
    expect([t.u('B').ap, type(t, 1, 0)]).toEqual([5, 0]);
  });
  it('sweep gear.spikes-iron (4662): "(10)": a Rope on a bare edge and a door that is an object cost one spike of the bag as well, and the tenth is the last', () => {
    const t = lift(put(['A.....B', '.......'], { A: hero(['gear.rope', 'gear.spikes-iron'], { ap: 9 }), B: foe() }), [[1, 0]]);
    t.run((g) => { addObj(g, { kind: 'door', key: `door${n++}`, name: 'Door', at: t.sq(0, 1), x: { open: 0 }, terrain: { type: 3 } } as never); });
    t.start('A').act('ability:gear.spikes-iron#act.anchor', [1, 0]);
    expect([t.u('A').items[1].charges, qty(t, 'A', 'gear.spikes-iron')]).toEqual([9, 1]);
    t.act('ability:gear.spikes-iron#act.door', { o: [t.s.objs.length - 1] });
    expect([t.u('A').items[1].charges, t.u('A').ap]).toEqual([8, 7]);
    t.set((s) => { s.units[t.id('A')].items[1].charges = 1; s.units[t.id('A')].items[0].q = 1; }).act('ability:gear.spikes-iron#act.anchor', [1, 0]);
    expect(qty(t, 'A', 'gear.spikes-iron')).toBe(0);
  });
});

describe('the second sweep', () => {
  it('gear.spikes-iron (4662): the door must be adjacent, neither act is free, and STR 4 is asked of whoever forces it, the owner too', () => {
    const t = put(['A.#', '...'], { A: hero(['gear.spikes-iron'], { ap: 3 }, [3, 0, 0, 0]) });
    paint(t, [[2, 0]], 3, TAG.door).start('A');
    expect(t.no('item:0', [2, 0])).toBeTruthy();
    t.move(1, 0).act('item:0', [2, 0]);
    expect([t.u('A').ap, t.u('A').items[0].charges, t.u('A').items[0].q]).toEqual([1, 9, 1]);
    const force = (): string | undefined => legal.actions(t.s, t.id('A')).filter((b) => !b.no).map((b) => b.id).find((x) => x.includes('act.force'));
    expect(force()).toBeUndefined();
    t.set((s) => { s.units[t.id('A')].ab = [4, 0, 0, 0] as never; });
    t.act(force()!);
    expect([t.u('A').ap, type(t, 2, 0)]).toEqual([0, 0]);
  });
});

describe('sweep 2: potions and scrolls', () => {
  beforeAll(async () => { db = await ready('gear', 'poison-1', 'potion-1', 'potion-2', 'potion-3', 'psychic-1', 'scroll-1', 'scroll-2', 'scroll-3', 'arcane-1', 'divine-1'); });
  const REVIVE = 'scr.divine.t2.scroll-of-revivify', RISE = 'scr.divine.t3.scroll-of-resurrection', HOLY = 'scr.divine.t1.scroll-of-holy-light', BLANK = 'scr.arcane.t3.scroll-of-mind-blank';
  const slain = (t: Table, who: string): Table => { run(t, 'fx.agear.slay', who, [{ op: 'lose', to: 'tgt', roll: '99', sure: true }]); expect(t.u(who).at).toBe('dead'); return t; };
  const no = (t: Table, ...a: Parameters<Table['no']>): string | null => { try { return t.no(...a); } catch (e) { return String(e); } };

  it('sweep 2 rule.7-13-1 (4176): "the target" is the user or one adjacent ally, never an enemy nor an ally farther off', () => {
    const t = put(['.BAC..D.'], { A: hero(['pot.t4.stone-salve']), B: foe(), C: hero(), D: hero() }).start('A');
    expect([no(t, 'item:0', 'A'), no(t, 'item:0', 'C'), no(t, 'item:0', 'B') === null, no(t, 'item:0', 'D') === null]).toEqual([null, null, false, false]);
  });
  it('sweep 2 rule.7-13-1 (4177): two different potions that raise STR give the higher bonus alone', () => {
    const t = put(['A...B'], { A: hero(['pot.t4.potion-of-cloud-giants-strength', 'pot.t4.potion-of-broodguard-transformation'], { ap: 9 }), B: foe() }).start('A').act('item:1');
    const str = (): number => Number(run(t.dice([20, 10]), 'fx.agear.str', 'A', [{ op: 'check', who: 'self', ab: 'STR' }]).evs('check').at(-1)!.total);
    expect(str()).toBe(14);
    t.free().act('item:0');
    expect(str()).toBe(16);
  });
  it('sweep 2 rule.7-13-1 (4178): the point of a thrown potion is within its range, and in LOS', () => {
    const t = put(['A......B', '#.......', '........'], { A: hero(['pot.t1.acid-phosphoric'], { ap: 9 }), B: foe() });
    const id = (db.potions.all as unknown as { id: string; name: string }[]).find((p) => /^Acid/.test(p.name))!.id;
    t.set((s) => { s.units[t.id('A')].items = [{ e: id, q: 1 }] as never; }).start('A');
    expect([no(t, 'item:0', { at: [6, 0] }), no(t, 'item:0', { at: [7, 0] }) === null, no(t, 'item:0', { at: [0, 2] }) === null]).toEqual([null, false, false]);
  });
  it('sweep 2 rule.7-15.scroll-rules (4466): a natural 1 on a Divine scroll brings Divine Rebuke, whatever the total', () => {
    const t = put(['A...B'], { A: hero([HOLY], {}, [0, 0, 0, 20]), B: foe() }).start('A');
    t.set((s) => { s.opts = { ...s.opts, script: [{ d: 20, r: 1 }, { d: 20, r: 1 }] as never }; s.scriptAt = 0; });
    let why = '';
    try { t.act('item:0'); } catch (e) { why = String(e); }
    expect(why + JSON.stringify(t.ev)).toMatch(/Rebuke/);
    expect(why + JSON.stringify(t.ev)).not.toMatch(/Mishap/);
  });
  it('sweep 2 rule.7-15.scroll-rules (4463): a Level that does not reach the Tier gives Disadvantage as a foreign Tradition does', () => {
    const left = (lvl: number): number => { const t = put(['A...B'], { A: { plain: [0, 0, 5, 0], rec: { items: items([BLANK]), cls: 'cls.wizard', lvl } } as Who, B: foe() }).start('A').dice([20, 15], [20, 15]).act('item:0'); return t.left; };
    expect([left(1), left(9)]).toEqual([0, 1]);
  });
  it('sweep 2 rule.7-15.scroll-rules (4470): metal does not keep a Divine scroll shut, and one scroll a round is the limit for both traditions together', () => {
    const t = put(['A...B'], { A: hero(['wpn.longsword@main', HOLY, 'scr.arcane.t1.scroll-of-arcane-bolt'], { ap: 9 }), B: foe() }).start('A');
    expect(no(t, 'item:1')).toBeNull();
    const u = put(['A...B'], { A: hero([HOLY, 'scr.arcane.t1.scroll-of-arcane-bolt'], { ap: 9 }), B: foe() }).start('A');
    expect(no(u, 'item:1', 'B')).toBeNull();
    u.dice([20, 15], [20, 15]).act('item:0').free();
    expect([no(u, 'item:1', 'B') === null, u.u('A').ap]).toEqual([false, 8]);
    u.end().round().start('A');
    expect(no(u, 'item:1', 'B')).toBeNull();
  });
  it('sweep 2 rule.7-15.scroll-rules (4474): an Aura without a centre is laid round the reader', () => {
    const t = put(['....A..........B'], { A: hero([HOLY], {}, [0, 0, 0, 5]), B: foe() }).start('A').dice([20, 15], [20, 15]).act('item:0').free();
    const lit = t.s.zones.filter((z) => z.light !== undefined);
    expect([lit.length > 0 || lightOf(t) === 4]).toEqual([true]);
    if (lit.length) expect([...[0, 8, 9].map((x) => zoneCells(t.s, lit[0]).includes(t.sq(x, 0)))]).toEqual([true, true, false]);
    t.end().round();
    expect([t.s.zones.filter((z) => z.light !== undefined).length, lightOf(t)]).toEqual([0, 0]);
  });
  it('sweep 2 rule.7-15.scroll-rules (4482): an allied Hero returns Prone where they fell with the HP and Wounds of the scroll, an enemy does not, and "this round" is this round', () => {
    const at = (scr: string, wait = false): Table => { const t = put(['A...C.D.E'], { E: foe(), A: hero([scr]), C: hero([], { rec: { wounds: 2 } } as never), D: foe({ rec: { wounds: 2 } } as never) }); slain(slain(t, 'C'), 'D'); if (wait) t.round(); return t.start('A'); };
    const t = at(REVIVE);
    expect(no(t, 'item:0', 'D')).not.toBeNull();
    t.dice([20, 15], [20, 15]).act('item:0', 'C');
    expect([t.u('C').at, t.u('C').hp, t.u('C').wounds, has(t, 'C', 'prone'), xy(t, 'C')]).toEqual(['in', 1, 2, true, [4, 0]]);
    expect(no(at(REVIVE, true), 'item:0', 'C')).not.toBeNull();
    const r = at(RISE, true).dice([20, 15], [20, 15]).act('item:0', 'C');
    expect([r.u('C').hp, r.u('C').wounds, has(r, 'C', 'prone')]).toEqual([Math.floor(r.u('C').hpMax / 2), 1, true]);
  });
});
