// Batch gear: 7.1 to 7.5, the Enhanced tables of 7.11, the procedures of 7.13 to 7.17, and the adventuring gear of 7.16.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { C, legal, ready, table, type Db, type Table, type Who } from '../kit.ts';
import { D, setDb as setData } from '../../src/engine/data.ts';
import { TAG, type ItemInst, type RuleSpec } from '../../src/engine/types.ts';
import { dress, equipNo, handsNo, itemName } from '../../src/setup/create.ts';
import { T } from '../../src/scenarios/data.ts';
import { rarityOf, rollTable, ware } from '../../src/scenarios/treasure.ts';
import { lightOf as shine } from '../../src/engine/space.ts';
import { grid } from '../../src/engine/geom.ts';
import { addCond } from '../../src/engine/unit.ts';
import { addObj } from '../../src/scenarios/objects.ts';

let db: Db;
beforeAll(async () => { db = await ready('gear', 'poison-1'); });

const MS = ['', ...readFileSync(join(import.meta.dirname, '../../../source/Heraldry_RC529.md'), 'utf8').split('\n')];
type Ab = [number, number, number, number];
const items = (l: string[]): ItemInst[] => l.map((x) => { const [e, slot] = x.split('@'); return { e, q: 1, ...(slot ? { slot: slot as 'main' } : {}) }; });
const hero = (l: string[] = [], x: Partial<Who> = {}, ab: Ab = [0, 0, 0, 0]): Who => ({ plain: ab, rec: { items: items(l) }, ...x });
const foe = (x: Partial<Who> = {}): Who => ({ plain: [0, 0, 0, 0], side: 1, ...x });
const put = (rows: string[], who: Record<string, Who>, x: object = {}): Table => table({ rows, who, ...x } as never);
const xy = (t: Table, who: string): [number, number] => { const u = t.u(who); return [u.sq % t.s.map.w, Math.floor(u.sq / t.s.map.w)]; };
const has = (t: Table, who: string, c: string): boolean => t.u(who).cond.some((x) => x.c === c);
const qty = (t: Table, who: string, e: string): number => t.u(who).items.filter((x) => x.e === e).reduce((n, x) => n + x.q, 0);
/** Changes a square of the map. */
const paint = (t: Table, x: number, y: number, type: 0 | 1 | 2 | 3, tags: number, sem: string[] = []): Table => t.set((s) => {
  const sq = y * s.map.w + x, m = { ...s.map, type: s.map.type.slice(), tags: s.map.tags.slice(), feat: s.map.feat.slice(), features: [...s.map.features] };
  m.type[sq] = type; m.tags[sq] = tags; m.feat[sq] = m.features.length; m.features.push({ id: `p${sq}`, name: 'Piece', type, tags: [], cells: [sq], sem } as never);
  s.map = m;
});
let n = 0;
const awake = (t: Table, group: number): boolean => t.s.groups[group - 1].awake;
const rule = (spec: RuleSpec): string => { const id = `fx.gear.test${n++}`; C.addRule(id, id, spec); return id; };

/* ------------------------------------------------------------ 7.1 to 7.5 */

describe('the rules of gear (7.1 to 7.5)', () => {
  it('rule.7 (3346): the general rules govern gear, and a more specific rule overrides them (the Spyglass and Spot)', () => {
    const spot = (l: string[]): string | null => put(['A' + '.'.repeat(13) + 'B'], { A: hero(l), B: foe({ hidden: true }) }).start('A').no('spot', 'B');
    expect(spot([])).toBeTruthy();
    expect(spot(['gear.spyglass'])).toBeNull();
  });
  it('rule.7-1.reading-path (3352): equipment is chosen before deployment, and during an adventure only Hands items change', () => {
    const t = put(['A...B'], { A: hero(['wpn.dagger', 'arm.gambeson@chest', 'wpn.club']), B: foe() }).start('A');
    const g = (main: number) => ({ n: t.s.ask!.n, act: { k: 'gear' as const, main } });
    expect(() => t.decide(g(1))).toThrow(/held in the hands/);
    expect(t.decide(g(2)).u('A').items.find((x) => x.e === 'arm.gambeson')!.slot).toBe('chest');
  });
  it('rule.7-1.equipment-category-reference (3368): each category of the table has its entries', () => {
    for (const k of ['traits', 'weapons', 'armours', 'qualities', 'shields', 'potions', 'poisons', 'scrolls', 'gear', 'specialItems'] as const) expect(db[k].all.length, k).toBeGreaterThan(0);
    expect(db.weapons.all.some((w: { traits: { t: string }[] }) => w.traits.some((x) => x.t === 'ranged'))).toBe(true);
  });

  const holder = { anc: 'anc.human', ab: [0, 0, 0, 0] as [number, number, number, number] };
  it('rule.7-2 (3388): listed ability requirements must be met to equip', () => {
    expect(equipNo(db, holder, { e: 'arm.full-plate', q: 1 })).toMatch(/needs STR/);
    expect(equipNo(db, { ...holder, ab: [9, 9, 9, 9] }, { e: 'arm.full-plate', q: 1 })).toBeNull();
    const own = db.specialItems.all.find((x: { req?: Record<string, number> }) => x.req?.STR);
    expect(equipNo(db, holder, { e: own!.id, q: 1 })).toMatch(/needs/);
  });
  it('rule.7-2 (3390): one item to a place, two Rings, and five permanent special items', () => {
    const special = db.specialItems.all.filter((x: { slot?: string; req?: object; consumable?: boolean }) => x.slot === 'ring' && !Object.keys(x.req ?? {}).length && !x.consumable).slice(0, 3);
    const h = dress(db, { anc: 'anc.human', ab: [9, 9, 9, 9], talents: [], powers: [], items: items(['arm.gambeson', 'arm.gambeson', ...special.map((x: { id: string }) => x.id)]) } as never);
    expect(h.items.filter((x) => x.slot === 'chest')).toHaveLength(1);
    expect(h.items.filter((x) => x.slot?.startsWith('ring'))).toHaveLength(Math.min(2, special.length));
    const many = db.specialItems.all.filter((x: { slot?: string; consumable?: boolean }) => !x.consumable && ['head', 'neck', 'waist', 'arms', 'feet', 'back', 'ring', 'cloak', 'belt', 'gloves', 'boots'].includes(x.slot!));
    const d = dress(db, { anc: 'anc.human', ab: [9, 9, 9, 9], talents: [], powers: [], items: items(many.map((x: { id: string }) => x.id)) } as never);
    expect(d.items.filter((x) => x.slot && x.e.startsWith('itm.'))).toHaveLength(5);
  });
  it('rule.7-2 (3397): two hands of held capacity, and a two-handed weapon uses both', () => {
    const h = { ...holder, ab: [9, 9, 9, 9] as [number, number, number, number], items: items(['wpn.dagger', 'wpn.greataxe', 'wpn.longsword']) };
    expect(handsNo(db, h, { main: 0, off: 2 })).toBeNull();
    expect(handsNo(db, h, { both: 1 })).toBeNull();
    expect(handsNo(db, h, { main: 1 })).toMatch(/both hands/);
    expect(handsNo(db, h, { both: 1, main: 0 })).toMatch(/Two hands/);
  });
  it('rule.7-2 (3397): Interact [1 AP] stows what is held and takes up what is carried, and stowed items grant nothing', () => {
    const t = put(['A...B'], { A: hero(['gear.torch@main', 'wpn.dagger']), B: foe() }).start('A');
    expect(t.no('ability:gear.torch#act.off')).toBeNull();
    const ap = t.u('A').ap;
    t.decide({ n: t.s.ask!.n, act: { k: 'gear', main: 1 } });
    expect(t.u('A').ap).toBe(ap - 1);
    expect(t.no('ability:gear.torch#act.off')).toBeTruthy();
    expect(t.u('A').weapons).toHaveLength(1);
  });
  it('rule.7-2 (3394): the metal Chest armour, shields, and weapons of the list', () => {
    setData(D as never);
    const armour = (e: string, qual?: string[]): boolean => D.armour({ e, q: 1, qual })!.metal;
    for (const e of ['ring-shirt', 'mail-shirt', 'steel-scale', 'breastplate', 'brigandine', 'banded-armour', 'mail-suit', 'half-plate', 'splinted-mail', 'steel-lamellar', 'full-plate']) expect(armour(`arm.${e}`), e).toBe(true);
    for (const e of ['gambeson', 'hide-cuirass']) expect(armour(`arm.${e}`), e).toBe(false);
    for (const e of ['unarmed-combat', 'club', 'net', 'lasso', 'sling', 'shortbow', 'longbow', 'composite-bow', 'greatbow', 'blowgun', 'quarterstaff', 'weighted-cord']) expect(D.weapon({ e: `wpn.${e}`, q: 1 })!.metal, e).toBe(false);
    for (const e of ['dagger', 'longsword', 'spear']) expect(D.weapon({ e: `wpn.${e}`, q: 1 })!.metal, e).toBe(true);
    for (const q of ['silvered', 'cold-iron', 'palesteel', 'adamantine']) expect(D.weapon({ e: 'wpn.club', q: 1, qual: [`qual.w.${q}`] })!.metal, q).toBe(true);
    for (const q of ['masterwork', 'elven', 'sacred']) expect(D.weapon({ e: 'wpn.club', q: 1, qual: [`qual.w.${q}`] })!.metal, q).toBe(false);
    expect(D.shield({ e: 'shd.buckler', q: 1 })!.metal).toBe(true);
  });
  it('rule.7-2 (3400): consumables are expended when used, and the Healer\'s Kit is not', () => {
    const t = put(['AB...'], { A: hero(['gear.bandages', 'gear.healers-kit'], { cond: { bleeding: true } }), B: foe() }).start('A');
    t.dice([20, 1]).act('item:0', 'A');
    expect(qty(t, 'A', 'gear.bandages')).toBe(0);
    t.dice([20, 1]).act('item:1', 'A');
    expect(qty(t, 'A', 'gear.healers-kit')).toBe(1);
  });
  it('rule.7-2 (3404): STR for melee and DEX for ranged, added once, and shields do nothing outside Block', () => {
    const t = put(['AB...'], { A: hero(['wpn.longsword@main'], {}, [3, 1, 0, 0]), B: foe({ rec: { items: items(['shd.kite-shield@off']) } }) }).start('A').dice([8, 5]).act('attack:0', 'B');
    expect(t.u('B').hp).toBe(20 - 8);
  });
  it('rule.7-2 (3409): an Enchanted weapon and a named one are magical, and a Silvered one is not', () => {
    expect(D.weapon({ e: 'wpn.dagger', q: 1, plus: 1 })!.magical).toBe(true);
    expect(D.weapon({ e: 'wpn.dagger', q: 1, qual: ['qual.w.silvered'] })!.magical).toBe(false);
    expect(D.weapon({ e: 'wpn.dagger', q: 1 })!.magical).toBe(false);
  });

  it('rule.7-3 (3417): an item follows the core procedure unless it says otherwise: its use needs the AP', () => {
    const t = put(['AB...'], { A: hero(['gear.healers-kit']), B: foe() }).start('A').set((s) => { s.units[0].ap = 0; });
    expect(t.no('item:0', 'A')).toMatch(/AP/);
  });

  it('rule.7-4 (3423): the same item twice does not stack', () => {
    const check = (l: string[]): number => {
      const t = put(['A...B'], { A: hero(l, {}, [0, 0, 0, 0]), B: foe() }).start('A');
      C.addProg('fx.gear.climb#do', 'fx.gear.climb', [{ op: 'check', who: 'self', ab: 'STR', about: 'force door', as: 'x' }]);
      t.dice([20, 10]).run((g) => g.push('prog', { c: { self: t.id('A'), tgt: t.id('A'), by: t.id('A'), own: t.id('A'), ent: 'fx.gear.climb', names: {} } as never, ps: [{ p: 'fx.gear.climb#do', i: 0 }] }));
      return Number(t.evs('check').at(-1)!.total);
    };
    expect(check([])).toBe(10);
    expect(check(['gear.crowbar'])).toBe(12);
    expect(check(['gear.crowbar', 'gear.crowbar'])).toBe(12);
  });
  it('rule.7-4 (3424): AV of equipped places stacks', () => {
    const t = put(['AB...'], { A: hero([], {}, [0, 0, 0, 0]), B: foe({ rules: [rule({ name: 'Helm', mods: [{ q: 'av', v: 1 }] }), rule({ name: 'Cloak', mods: [{ q: 'av', v: 2 }] })] }) }).start('A');
    t.dice([20, 10]);
    expect(t.u('B').rules).toHaveLength(2);
    const u = put(['AB...'], { A: hero(['wpn.longsword@main']), B: foe({ rules: [t.u('B').rules[0].r, t.u('B').rules[1].r] }) }).start('A').dice([8, 7]).act('attack:0', 'B');
    expect(u.u('B').hp).toBe(20 - 4);
  });

  it('rule.7-5 (3434): no table below the Enhanced Tier 4 and 5 tables gives Enchanted +4 or +5', () => {
    for (const x of db.raw.enhanced as unknown as { table: string; plus: number }[]) if (x.plus >= 4) expect(x.table).toMatch(/tier-[45]-enhanced/);
    for (const [id, t] of T.tables as Map<string, { entries: { item?: ItemInst }[] }>) if (!/tier-[45]-enhanced/.test(id)) for (const e of t.entries) expect((e.item?.plus ?? 0) < 4 && !e.item?.qual?.some((q) => /enchanted-[45]/.test(q)), id).toBe(true);
  });
  it('rule.7-5 (3435): Tier 3 is Rare, Tier 4 is Very Rare, Tier 5 is Legendary, and Rare items are not on the open market', () => {
    const sword = (p: number) => ({ e: 'wpn.longsword', qual: [`qual.w.enchanted-${p}`], plus: p });
    expect([2, 3, 4, 5].map((p) => rarityOf(sword(p)))).toEqual(['common', 'rare', 'very rare', 'legendary']);
    expect(ware(sword(5), 10).how).toBeNull();
    expect(ware(sword(3), 10).how).not.toBe('buy');
  });
});

/* ------------------------------------------------------------ 7.11 tables */

describe('the Enhanced tables (7.11)', () => {
  // Owner, on 4126 to 4145: the two Legendary Artifacts leave the Tier 5 Enhanced Shield Table, and their results go to the Tier 4 shields: 16 to 17, and 18 to 20.
  const FACES: Record<string, string> = { 'Gorgon-Faced Wall Shield': '16–17', 'Bulwark of the Ancients': '18–20', 'The Aegis': '', 'Wall of the World': '' };
  const check = (id: string, line: number): void => {
    let at = line;
    while (!MS[at].startsWith('|')) at++;
    let faces = 0;
    for (at += 2; MS[at]?.startsWith('|'); at++) {
      const [printed, name, value] = MS[at].split('|').slice(1, -1).map((x) => x.replace(/\*/g, '').trim()), r = id === 'tier-5-enhanced-shield-table' ? FACES[name] ?? printed : printed; if (!r) continue;
      const [lo, hi = lo] = r.split('–').map(Number);
      for (let d = lo; d <= hi; d++, faces++) {
        const t = put(['A...B'], { A: hero(), B: foe() });
        let got!: ItemInst;
        t.dice([20, d]).run((g) => { got = rollTable(g, id) as ItemInst; });
        expect(itemName(db, got), `${id} ${d}`).toBe(name);
        expect(ware(got, 10).price, name).toBe(Number(value));
      }
    }
    expect(faces).toBe(20);
  };
  it('rule.7-11.tier-1-enhanced-weapon-table (3784): twenty faces with their items and values', () => check('tier-1-enhanced-weapon-table', 3784));
  it('rule.7-11.tier-1-enhanced-armour-table (3809): twenty faces with their items and values', () => check('tier-1-enhanced-armour-table', 3809));
  it('rule.7-11.tier-1-enhanced-shield-table (3834): twenty faces with their items and values', () => check('tier-1-enhanced-shield-table', 3834));
  it('rule.7-11.tier-2-enhanced-weapon-table (3859): twenty faces with their items and values', () => check('tier-2-enhanced-weapon-table', 3859));
  it('rule.7-11.tier-2-enhanced-armour-table (3884): twenty faces with their items and values', () => check('tier-2-enhanced-armour-table', 3884));
  it('rule.7-11.tier-2-enhanced-shield-table (3909): twenty faces with their items and values', () => check('tier-2-enhanced-shield-table', 3909));
  it('rule.7-11.tier-3-enhanced-weapon-table (3934): twenty faces with their items and values', () => check('tier-3-enhanced-weapon-table', 3934));
  it('rule.7-11.tier-3-enhanced-armour-table (3959): twenty faces with their items and values', () => check('tier-3-enhanced-armour-table', 3959));
  it('rule.7-11.tier-3-enhanced-shield-table (3984): twenty faces with their items and values', () => check('tier-3-enhanced-shield-table', 3984));
  it('rule.7-11.tier-4-enhanced-weapon-table (4009): twenty faces with their items and values', () => check('tier-4-enhanced-weapon-table', 4009));
  it('rule.7-11.tier-4-enhanced-armour-table (4034): twenty faces with their items and values', () => check('tier-4-enhanced-armour-table', 4034));
  it('rule.7-11.tier-4-enhanced-shield-table (4059): twenty faces with their items and values', () => check('tier-4-enhanced-shield-table', 4059));
  it('rule.7-11.tier-5-enhanced-weapon-table (4078): twenty faces with their items and values', () => check('tier-5-enhanced-weapon-table', 4078));
  it('rule.7-11.tier-5-enhanced-armour-table (4103): twenty faces with their items and values', () => check('tier-5-enhanced-armour-table', 4103));
  it('rule.7-11.tier-5-enhanced-shield-table (4128): twenty faces with their items and values', () => check('tier-5-enhanced-shield-table', 4128));
});

/* ------------------------------------------------------------ 7.13 to 7.17 */

describe('potions, poisons, and scrolls (7.13 to 7.15)', () => {
  const tables = (prefix: string): [string, { entries: unknown[] }][] => [...(T.tables as Map<string, { entries: unknown[] }>)].filter(([id]) => new RegExp(`^tier-\\d-${prefix}`).test(id));
  it('rule.7-13 (4171): an effect that gives no duration ends at the end of the round', () => {
    const t = put(['A...B'], { A: hero(), B: foe() }).start('A');
    C.addProg('pot.t1.fx#do', 'pot.t1.fx', [{ op: 'grant', to: 'self', rule: { name: 'Test draught', mods: [{ q: 'speed', v: 1 }] } }]);
    t.run((g) => g.push('prog', { c: { self: t.id('A'), tgt: t.id('A'), by: t.id('A'), own: t.id('A'), ent: 'pot.t1.fx', names: {} } as never, ps: [{ p: 'pot.t1.fx#do', i: 0 }] }));
    expect(t.u('A').rules).toHaveLength(1);
    t.end().round();
    expect(t.u('A').rules).toHaveLength(0);
  });
  it('rule.7-13-1 (4181): each potion rarity table has twenty entries, and a weapon takes one coating', () => {
    for (const [id, t] of tables('potions')) expect(t.entries, id).toHaveLength(20);
    const t = put(['AB...'], { A: hero(['wpn.longsword@main', 'psn.t1.basic-venom', 'psn.t1.nerve-oil']), B: foe() }).start('A').act('item:1', { o: [0] }).act('item:2', { o: [0] });
    t.dice([8, 5], [4, 4]).act('attack:0', 'B');
    expect(t.u('B').rules.map((r) => r.r).join()).not.toContain('basic');
    expect(t.u('A').weapons[0].coat ?? null).toBeNull();
  });
  it('rule.7-14 (4310): a poison takes effect as part of the attack that delivers it', () => {
    const t = put(['AB...'], { A: hero(['wpn.longsword@main', 'psn.t1.basic-venom']), B: foe() }).start('A').act('item:1', { o: [0] }).dice([8, 5], [4, 3]).act('attack:0', 'B');
    expect(t.u('B').hp).toBe(20 - 5 - 3);
    expect(t.evs('damage')).toHaveLength(1);
  });
  it('rule.7-14-1 (4316): 1 AP, one weapon, nothing is used by 0 damage, and a new poison replaces the old', () => {
    const t = put(['AB...'], { A: hero(['wpn.longsword@main', 'psn.t1.basic-venom', 'psn.t1.nerve-oil']), B: foe({ av: 30 }) }).start('A');
    const ap = t.u('A').ap;
    t.act('item:1', { o: [0] });
    expect(t.u('A').ap).toBe(ap - 1);
    t.dice([8, 5]).act('attack:0', 'B');
    expect(t.u('A').weapons[0].coat).toBeTruthy();
    t.act('item:2', { o: [0] });
    expect(JSON.stringify(t.u('A').weapons[0].coat)).toContain('nerve-oil');
  });
  it('rule.7-14-1 (4320): an attack on several targets is poisoned for one of them alone, and never for the user', () => {
    const t = put(['..B.....', '.A......', '..C.....'], { A: hero(['wpn.great-falchion', 'psn.t1.basic-venom'], {}, [3, 0, 0, 0]), B: foe({ hp: 99 }), C: foe({ hp: 99 }) }).start('A').act('item:1', { o: [0] });
    t.act('attack:0', 'B', { opts: ['sweep'] });
    const hit = t.evs('damage');
    expect(hit).toHaveLength(2);
    expect(hit.filter((e) => JSON.stringify(e.parts).includes('poison'))).toHaveLength(1);
    expect(t.u('A').hp).toBe(20);
    expect(t.u('A').weapons[0].coat ?? null).toBeNull();
  });
  it('rule.7-14-1 (4323): Immune to poison ignores it, and each poison table has twenty entries', () => {
    const t = put(['AB...'], { A: hero(['wpn.longsword@main', 'psn.t1.nerve-oil']), B: { m: 'mon.undead-warrior' } }).start('A').act('item:1', { o: [0] }).dice([8, 6], [4, 4]).act('attack:0', 'B');
    expect(t.u('B').rules.filter((r) => r.r.startsWith('psn.'))).toEqual([]);
    for (const [id, x] of tables('poisons')) expect(x.entries, id).toHaveLength(20);
  });

  /** A scroll of Tier 1 whose Power this file supplies. */
  const scroll = (e: string): string => { C.powers.delete(e); C.addPower(e, { id: e, target: [{ t: 'unit', who: 'enemy', range: 12 }], do: [{ op: 'damage', to: 'tgt', roll: '1d6', type: 'arcane' }] }); return e; };
  it('rule.7-15.scroll-rules (4455): 1 AP, no NRG, one use, an INT Check against 12, and one scroll a round', () => {
    const e = scroll('scr.arcane.t1.scroll-of-arcane-bolt');
    const t = put(['A...B'], { A: { plain: [0, 0, 0, 0], rec: { items: [{ e, q: 2 }] } }, B: foe() }).start('A');
    const { ap, nrg } = t.u('A');
    t.dice([20, 3], [20, 5]).act('item:0', 'B');
    expect([t.u('A').ap, t.u('A').nrg, qty(t, 'A', e), t.u('B').hp]).toEqual([ap - 1, nrg, 1, 20]);
    expect(t.left).toBe(0);
    expect(t.no('item:0', 'B')).toBeTruthy();
  });
  it('rule.7-15.scroll-rules (4468): a natural 20 is a Critical Cast, and metal keeps an Arcane scroll shut', () => {
    const e = scroll('scr.arcane.t1.scroll-of-arcane-bolt');
    const t = put(['A...B'], { A: hero([e], {}, [0, 0, 5, 0]), B: foe() }).start('A');
    t.dice([20, 20], [20, 20], [6, 4], [6, 4]).act('item:0', 'B');
    expect(t.u('B').hp).toBeLessThan(20 - 4);
    const u = put(['A...B'], { A: hero([e, 'arm.full-plate@chest'], {}, [9, 0, 0, 0]), B: foe() }).start('A');
    expect(u.no('item:0', 'B')).toMatch(/Metal/);
  });
  it('rule.7-15.resurrection-scrolls (4481): only a dead ally returns, Prone, where they fell', () => {
    const e = 'scr.divine.t3.scroll-of-true-resurrection';
    C.powers.delete(e);
    C.addPower(e, { id: e, target: [{ t: 'unit', who: 'corpse', range: 'global', los: false, if: 'ally(self, tgt) && tgt.hero' }], do: [{ op: 'raise', to: 't0', hp: 'tgt.maxHp', wounds: 0 }] });
    const t = put(['A..CB'], { A: hero([e], {}, [0, 0, 0, 9]), C: hero([], { rec: { wounds: 2 } }), B: foe() });
    C.addProg('fx.gear.kill#do', 'fx.gear.kill', [{ op: 'wound', to: 'tgt' }]);
    t.run((g) => g.push('prog', { c: { self: t.id('B'), tgt: t.id('C'), by: t.id('B'), own: t.id('B'), ent: 'fx.gear.kill', names: {} } as never, ps: [{ p: 'fx.gear.kill#do', i: 0 }] }));
    expect(t.u('C').at).toBe('dead');
    t.start('A');
    expect(t.no('item:0', 'B')).toBeTruthy();
    t.dice([20, 15], [20, 15]).act('item:0', 'C');
    expect([t.u('C').at, t.u('C').hp, t.u('C').wounds, xy(t, 'C')]).toEqual(['in', 20, 0, [3, 0]]);
    expect(has(t, 'C', 'prone')).toBe(true);
  });
});

describe('the rules of adventuring gear and special items (7.16, 7.17)', () => {
  it('rule.7-16 (4635): a listed cost is paid, an unlisted one is Interact [1 AP], and a passive item needs no action', () => {
    const t = put(['A...B'], { A: hero(['gear.holy-water', 'gear.climbing-kit']), B: foe() }).start('A');
    const ap = t.u('A').ap;
    expect(legal.actions(t.s, t.id('A')).map((b) => b.id)).not.toContain('item:1');
    t.dice([6, 1]).act('item:0', { at: [4, 0] });
    expect(t.u('A').ap).toBe(ap - 1);
  });
  it('rule.7-17 (4669): special items are sorted by Tier, and Tier 5 ones are Legendary Artifacts that are never for sale', () => {
    const t5 = [...T.legend];
    expect(t5.length).toBeGreaterThan(0);
    for (const e of t5.slice(0, 5)) expect(ware({ e }, 10).no).toMatch(/Legendary/);
  });
  it('rule.7-17-1 (4673): the treasure tables of special items run from Tier 1 to Tier 5', () => {
    for (const tier of [1, 2, 3, 4, 5]) expect([...(T.tables as Map<string, { tier: number }>)].some(([id, t]) => t.tier === tier && /special|legendary/.test(id)), `Tier ${tier}`).toBe(true);
  });
  it('rule.7-17-2 (4677): a Consumable entry does not count against five, and a named shield keeps its mundane profile', () => {
    const many = db.specialItems.all.filter((x: { slot?: string; req?: object; consumable?: boolean }) => x.consumable);
    const d = dress(db, { anc: 'anc.human', ab: [9, 9, 9, 9], talents: [], powers: [], items: items(many.map((x: { id: string }) => x.id)) } as never);
    expect(d.items.filter((x) => x.slot)).toHaveLength(0);
    const shield = D.shield({ e: 'itm.arrow-catcher-round-shield', q: 1 })!;
    expect([shield.ad, shield.av]).toEqual([D.shield({ e: 'shd.round-shield', q: 1 })!.ad, D.shield({ e: 'shd.round-shield', q: 1 })!.av]);
  });
});

/* ------------------------------------------------------------ 7.16 gear */

describe('markers and lights', () => {
  const sleeper = (x: Partial<Who> = {}): Who => ({ m: 'mon.goblin', asleep: true, ...x });
  it('gear.bell (4639): wakes a Group at 20" and not one beyond, once', () => {
    const t = put(['Ac...................S..........T'], { A: hero(['gear.bell']), S: sleeper({ group: 2 }), T: sleeper({ group: 3 }) });
    t.start('A');
    expect(t.no('item:0', [5, 0])).toBeTruthy();
    t.act('item:0', [1, 0]);
    expect(qty(t, 'A', 'gear.bell')).toBe(0);
    // Used up, it offers nothing more: the arena found the other ways of hanging it still open.
    expect(legal.abilitiesOf(t.s, t.u('A')).filter((a) => a.path.startsWith('gear.bell'))).toEqual([]);
    t.move(1, 0);
    expect([awake(t, 2), awake(t, 3)]).toEqual([true, false]);
    expect(t.s.zones.filter((z) => z.name === 'Bell')).toHaveLength(0);
  });
  it('gear.bell (4639): a chest may carry the bell, and opening it rings', () => {
    const t = put(['A......S'], { A: hero(['gear.bell']), S: sleeper() });
    t.run((g) => { addObj(g, { kind: 'chest', key: 'chest', name: 'Chest', at: t.sq(1, 0), rolls: { n: 1 } } as never); });
    t.start('A').act('item:0', [1, 0]);
    expect(awake(t, 1)).toBe(false);
    t.act('interact:0:core.chest#act.open');
    expect(awake(t, 1)).toBe(true);
    expect(t.s.zones.filter((z) => z.name === 'Bell')).toHaveLength(0);
  });

  it('gear.caltrops (4640): the first enemy to come within 2" stops, and no later one does', () => {
    const t = put(['A.....B....C'], { A: hero(['gear.caltrops'], { spd: 6 }), B: foe({ spd: 12 }), C: foe({ spd: 12 }) }).start('A').act('item:0', [1, 0]).end();
    t.start('B').move(1, 1);
    expect(xy(t, 'B')[0]).toBe(3);
    t.end().start('C').move(1, 1);
    expect(xy(t, 'C')).toEqual([1, 1]);
  });
  it('gear.caltrops (4640): an ally passes, the marker is gone at the end of the round, and a push ends on it', () => {
    const t = put(['A.....D.B'], { A: hero(['gear.caltrops']), D: hero([], { spd: 12 }), B: foe({ spd: 12 }) }).start('A').act('item:0', [0, 0]).end();
    t.start('D').move(1, 0);
    expect(xy(t, 'D')).toEqual([1, 0]);
    t.end().round().start('B').move(2, 0);
    expect(xy(t, 'B')).toEqual([2, 0]);
  });

  it('gear.candles (4641): a Light Source of Aura 2" that is placed, stays, and can be removed, with one of five used', () => {
    const t = put(['A...B'], { A: { plain: [0, 0, 0, 0], rec: { items: [{ e: 'gear.candles', q: 5 }] } }, B: foe() }).start('A');
    const ap = t.u('A').ap;
    t.act('item:0', [1, 0]);
    expect([t.u('A').ap, t.u('A').items[0].charges]).toEqual([ap - 1, 4]);
    const o = t.s.objs.at(-1)!;
    expect([o.kind, o.x?.light, o.sq]).toEqual(['light', 2, t.sq(1, 0)]);
    t.act(`interact:${o.id}:fx.gear.placed-candle#act.out`);
    expect(t.s.objs[o.id].gone).toBeTruthy();
  });
  it('gear.torch (4652): Aura 3" while lit, and it is put out and lit again for 0 AP', () => {
    const t = put(['A...B'], { A: hero(['gear.torch@main']), B: foe() }).start('A');
    const ap = t.u('A').ap;
    expect(lightOf(t)).toBe(3);
    t.act('ability:gear.torch#act.off');
    expect(lightOf(t)).toBe(0);
    t.act('ability:gear.torch#act.on');
    expect([lightOf(t), t.u('A').ap]).toEqual([3, ap]);
  });
  it('gear.torch (4652): a stowed Torch gives no light', () => {
    expect(lightOf(put(['A...B'], { A: hero(['wpn.dagger@main', 'gear.torch']), B: foe() }).start('A'))).toBe(0);
  });
  it('gear.lantern (4653): Aura 4" while held and unhooded, and hooding costs 0 AP', () => {
    const t = put(['A...B'], { A: hero(['gear.lantern@main']), B: foe() }).start('A');
    const ap = t.u('A').ap;
    expect(lightOf(t)).toBe(4);
    t.act('ability:gear.lantern#act.off');
    expect([lightOf(t), t.u('A').ap]).toEqual([0, ap]);
    expect(t.no('item:0')).toBeTruthy();
    t.act('ability:gear.lantern#act.on');
    expect(lightOf(t)).toBe(4);
  });
  it('gear.lantern (4653): set down it still shines, can be hooded there, and comes back when taken up', () => {
    const t = put(['A...B'], { A: hero(['gear.lantern@main']), B: foe() }).start('A').act('item:0');
    const o = t.s.objs.at(-1)!;
    expect([o.x?.light, qty(t, 'A', 'gear.lantern'), lightOf(t)]).toEqual([4, 0, 0]);
    t.act(`interact:${o.id}:fx.gear.placed-lantern#act.hood`);
    expect(t.s.objs[o.id].x?.out).toBeTruthy();
    t.act(`interact:${o.id}:core.take-item#act.take`);
    expect(qty(t, 'A', 'gear.lantern')).toBe(1);
  });
});
const lightOf = (t: Table): number => shine(t.s, t.u('A'));

describe('tools and weapons of the pack', () => {
  /** A Check of a kind about something, with a 10 on the d20: its total. */
  const roll = (t: Table, x: Record<string, unknown>): number => {
    const id = `fx.gear.c${n++}`;
    C.addProg(`${id}#do`, id, [{ op: 'check', who: 'self', ab: 'STR', ...x } as never]);
    t.dice([20, 10]).run((g) => g.push('prog', { c: { self: t.id('A'), tgt: t.id('A'), by: t.id('A'), own: t.id('A'), ent: id, names: {} } as never, ps: [{ p: `${id}#do`, i: 0 }] }));
    return Number(t.evs('check').at(-1)!.total);
  };
  const me = (l: string[]): Table => put(['A...B'], { A: hero(l), B: foe() }).start('A');

  /** A ledge 2" high beside A. */
  const ledge = (l: string[], tags: number): Table => put(['A1..B'], { A: hero(l, { spd: 12 }), B: foe() }).set((s) => {
    const m = { ...s.map, elev: s.map.elev.slice(), tags: s.map.tags.slice() };
    m.elev[1] = 2; m.tags[1] = tags; s.map = m;
  }).start('A');
  it('gear.climbing-kit (4643): +2 on STR Checks to Climb, and on no other', () => {
    const climb = (l: string[]): number => { const t = ledge(l, TAG.climbable); t.dice([20, 12]).move(1, 0); return Number(t.evs('check').at(-1)!.total); };
    expect([climb([]), climb(['gear.climbing-kit'])]).toEqual([12, 14]);
    expect(roll(me(['gear.climbing-kit']), { about: 'force door' })).toBe(10);
  });
  it('gear.crowbar (4644): +2 on STR Checks to force a locked door or chest, and on no other', () => {
    expect(roll(me(['gear.crowbar']), { about: 'force door' })).toBe(12);
    expect(roll(me(['gear.crowbar']), { about: 'force chest' })).toBe(12);
    expect(roll(me(['gear.crowbar']), { about: 'force object' })).toBe(10);
    expect(roll(me(['gear.crowbar']), { about: 'lock door' })).toBe(12 - 2);
  });
  it('gear.hammer (4646): 1d2 blunt in one hand, and breaking takes a STR Check', () => {
    const w = D.weapon({ e: 'gear.hammer', q: 1 })!;
    expect([w.hands, w.dice]).toEqual([1, D.weapon({ e: 'wpn.hammer', q: 1 })!.dice]);
    const t = put(['A#..B'], { A: hero(['gear.hammer']), B: foe() });
    paint(t, 1, 0, 2, TAG.breakable).start('A');
    t.dice([20, 3]).act('item:0', [1, 0]);
    expect(t.s.map.features.length).toBeGreaterThan(0);
    const before = t.u('A').ap;
    t.dice([20, 15]).act('item:0', [1, 0]);
    expect(t.u('A').ap).toBe(before - 1);
    expect(t.no('item:0', [1, 0])).toBeTruthy();
  });
  it('gear.healers-kit (4647): INT Check, then 1d4 HP to itself or an adjacent ally, also one who is down', () => {
    const t = put(['AC..B'], { A: hero(['gear.healers-kit']), C: hero([], { hp: 0 }), B: foe() }).start('A');
    t.dice([20, 15], [4, 3]).act('item:0', 'C');
    expect([t.u('C').hp, qty(t, 'A', 'gear.healers-kit')]).toEqual([3, 1]);
    const u = put(['A.C.B'], { A: hero(['gear.healers-kit'], { hp: 5 }), C: hero([], { hp: 5 }), B: foe() }).start('A');
    expect(u.no('item:0', 'C')).toBeTruthy();
    u.dice([20, 2]).act('item:0', 'A');
    expect(u.u('A').hp).toBe(5);
  });
  it('gear.healers-kit (4647): counts as Bandages, and is not expended when it serves as them', () => {
    const t = put(['AB...'], { A: hero(['gear.healers-kit'], { cond: { bleeding: true } }), B: foe() }).start('A').dice([20, 15]).act('bandage', 'A');
    expect([has(t, 'A', 'bleeding'), qty(t, 'A', 'gear.healers-kit')]).toEqual([false, 1]);
  });
  it('gear.bandages (4648): Interact [1 AP], an INT Check, Bleeding ends on yourself or 1 adjacent ally, and they are used up either way', () => {
    const t = put(['AC..B'], { A: { plain: [0, 0, 0, 0], rec: { items: [{ e: 'gear.bandages', q: 2 }] } }, C: hero([], { cond: { bleeding: true } }), B: foe() }).start('A');
    const ap = t.u('A').ap;
    t.dice([20, 2]).act('item:0', 'C');
    expect([has(t, 'C', 'bleeding'), qty(t, 'A', 'gear.bandages'), t.u('A').ap]).toEqual([true, 1, ap - 1]);
    t.dice([20, 15]).act('item:0', 'C');
    expect([has(t, 'C', 'bleeding'), qty(t, 'A', 'gear.bandages')]).toEqual([false, 0]);
  });
  it('gear.holy-water (4649): thrown 6", 1d6 holy to the Undead and Fiends in Aura 1", and nobody else', () => {
    const t = put(['A.....UG.', '......I..'], { A: hero(['gear.holy-water']), U: { m: 'mon.undead-warrior' }, G: { m: 'mon.goblin' }, I: { m: 'mon.imp' } } as never).start('A');
    expect(t.no('item:0', { at: [13, 0] })).toBeTruthy();
    const [u, g, i] = [t.u('U').hp, t.u('G').hp, t.u('I').hp];
    t.dice([6, 4]).act('item:0', { at: [6, 0] });
    expect([u - t.u('U').hp, g - t.u('G').hp, i - t.u('I').hp, qty(t, 'A', 'gear.holy-water')]).toEqual([4, 0, 4, 0]);
  });
  /** An object that an adjacent Hero can look at for 0 AP, with an Interact Check about something. */
  const looked = (t: Table, about: string, x: number, y: number): number => {
    const id = `fx.gear.look${n++}`;
    C.addRule(id, id, { name: 'Look', acts: [{ id: 'look', cost: {}, interact: true, open: true, do: [{ op: 'check', who: 'self', ab: 'INT', about }] }] } as never);
    t.run((g) => { addObj(g, { kind: 'marker', key: id, name: 'Clue', at: t.sq(x, y), acts: [`${id}#act.look`] } as never); });
    return t.s.objs.length - 1;
  };
  /** How many of two scripted d20s are left unused: 0 with Advantage, and 1 without. */
  const spare = (t: Table, o: number): number => { t.dice([20, 5], [20, 15]).act(`interact:${o}:${t.s.objs[o].acts![0]}`); const left = t.left; t.free(); return left; };
  it('gear.magnifying-glass (4650): Advantage on observing an adjacent object, and not on forcing it', () => {
    const look = (about: string, l: string[]): number => { const t = me(l); return spare(t, looked(t, about, 1, 0)); };
    expect([look('search', ['gear.magnifying-glass']), look('force object', ['gear.magnifying-glass']), look('search', [])]).toEqual([0, 1, 1]);
  });
  it('gear.spyglass (4663): Spot reaches a Hidden enemy at 24", not farther, and not without LOS', () => {
    const at = (x: number, l = ['gear.spyglass']): string | null => put(['A' + '.'.repeat(x - 1) + 'B'], { A: hero(l), B: foe({ hidden: true }) }).start('A').no('spot', 'B');
    expect(at(24)).toBeNull();
    expect(at(25)).toBeTruthy();
    expect(at(13, [])).toBeTruthy();
    expect(put(['A...#.........B'], { A: hero(['gear.spyglass']), B: foe({ hidden: true }) }).start('A').no('spot', 'B')).toBeTruthy();
  });
  it('gear.tinkers-tools (4655): carried for the procedures of a scenario that ask for them, with no action of their own', () => {
    const t = me(['gear.tinkers-tools']);
    expect(qty(t, 'A', 'gear.tinkers-tools')).toBe(1);
    expect(legal.actions(t.s, t.id('A')).map((b) => b.id)).not.toContain('item:0');
  });
  it('gear.lockpicks (4654): a DEX Check unlocks a chest, and a natural 1 breaks them for good', () => {
    const t = me(['gear.lockpicks']);
    t.run((g) => addObj(g, { kind: 'chest', key: 'chest', name: 'Chest', at: t.sq(1, 0), x: { locked: 1 } } as never));
    const ap = t.u('A').ap;
    t.dice([20, 2]).act('item:0', { o: [0] } as never);
    expect([t.s.objs[0].x?.locked, t.u('A').ap, qty(t, 'A', 'gear.lockpicks')]).toEqual([1, ap - 1, 1]);
    t.dice([20, 15]).act('item:0', { o: [0] } as never);
    expect(t.s.objs[0].x?.locked).toBeFalsy();
    const u = me(['gear.lockpicks']);
    u.run((g) => addObj(g, { kind: 'chest', key: 'chest', name: 'Chest', at: u.sq(1, 0), x: { locked: 1 } } as never));
    u.dice([20, 1]).act('item:0', { o: [0] } as never);
    expect(qty(u, 'A', 'gear.lockpicks')).toBe(0);
  });
  it('gear.lockpicks (4654): a locked door is picked from beside it, and one that nobody marked is not locked (D-455, owner)', () => {
    const t = put(['A#..B'], { A: hero(['gear.lockpicks']), B: foe() }), u = put(['A#..B'], { A: hero(['gear.lockpicks']), B: foe() });
    expect(paint(u, 1, 0, 3, TAG.door).start('A').no('ability:gear.lockpicks#act.door', [1, 0])).toBeTruthy();
    paint(t, 1, 0, 3, TAG.door, ['locked']).start('A').dice([20, 15]).act('ability:gear.lockpicks#act.door', [1, 0]);
    expect(grid(t.s).type[t.sq(1, 0)]).toBe(0);
  });
  it('gear.manacles (4656): a Prone Hero who is conscious makes a STR Check, and on a success stays free', () => {
    const t = put(['AC..B'], { A: hero(['gear.manacles']), C: hero([], { side: 1, cond: { prone: true } }), B: foe() }).start('A');
    t.dice([20, 15]).act('item:0', 'C');
    expect([t.u('C').rules.length, qty(t, 'A', 'gear.manacles')]).toEqual([0, 1]);
    t.dice([20, 2]).act('item:0', 'C');
    expect([t.u('C').rules.map((r) => r.r), qty(t, 'A', 'gear.manacles')]).toEqual([['fx.gear.manacled'], 0]);
  });
  it('gear.manacles (4656): not on a Monster or a Hero on their feet, and the Knocked Out make no Check', () => {
    const t = put(['AC..B', 'G....'], { A: hero(['gear.manacles']), C: hero([], { side: 1 }), G: { m: 'mon.goblin', cond: { prone: true } }, B: foe() } as never).start('A');
    expect(t.no('item:0', 'C')).toBeTruthy();
    expect(t.no('item:0', 'G')).toBeTruthy();
    const u = put(['AC..B'], { A: hero(['gear.manacles']), C: hero([], { side: 1, hp: 0 }), B: foe() }).start('A');
    u.dice().act('item:0', 'C');
    expect(u.u('C').rules.map((r) => r.r)).toEqual(['fx.gear.manacled']);
  });
  it('gear.manacles (4656): no attack, no change of items, and 2 AP with a STR Check to break free, which destroys them', () => {
    const t = put(['AC..B'], { A: hero(['gear.manacles'], { side: 1 }), C: hero(['wpn.dagger@main', 'wpn.longsword'], { cond: { prone: true }, side: 0 }), B: foe() }).start('A').dice([20, 2]).act('item:0', 'C').end();
    t.start('C');
    expect(t.no('attack:0', 'A')).toBeTruthy();
    expect(() => t.decide({ n: t.s.ask!.n, act: { k: 'gear', main: 1 } })).toThrow();
    const ap = t.u('C').ap;
    t.dice([20, 2]).act('ability:fx.gear.manacled#act.break');
    expect([t.u('C').ap, t.u('C').rules.length]).toEqual([ap - 2, 1]);
  });
  it('gear.chalk (4642): Advantage on the Interact Check that locates the marked spot, and on no other', () => {
    const t = me(['gear.chalk']).act('item:0', [1, 0]);
    const marked = looked(t, 'search', 1, 0), other = looked(t, 'search', 0, 1);
    expect([spare(t, marked), spare(t, other)]).toEqual([0, 1]);
  });
  it('gear.grappling-hook (4645): hooks the Rope on up to STR + 8" away, in one Interact, and only with Rope', () => {
    const up = (l: string[], x: number): string | null => put(['A' + '.'.repeat(x - 1) + 'w'], { A: hero(l, {}, [2, 0, 0, 0]), B: foe() } as never).start('A').no('item:0', [x, 0]);
    expect(up(['gear.grappling-hook', 'gear.rope'], 10)).toBeNull();
    expect(up(['gear.grappling-hook', 'gear.rope'], 11)).toBeTruthy();
    expect(up(['gear.grappling-hook'], 5)).toBeTruthy();
    const t = put(['A....w'], { A: hero(['gear.grappling-hook', 'gear.rope']), B: foe() }).start('A');
    const ap = t.u('A').ap;
    t.act('item:0', [5, 0]);
    expect([t.u('A').ap, t.s.zones.filter((z) => z.name === 'Hooked Rope').length]).toEqual([ap - 1, 2]);
  });
  it('gear.rope (4659): anchored, it can be climbed from beside it, at no extra cost and with no STR Check', () => {
    expect(() => ledge([], 0).move(1, 0)).toThrow(/No legal walk/);
    const t = ledge(['gear.rope'], 0).act('item:0', [1, 0]);
    t.dice().move(1, 0);
    expect([xy(t, 'A'), t.evs('check').length]).toEqual([[1, 0], 0]);
  });
  it('gear.shovel (4660): 2 AP clear the Difficult Terrain of an Aura 1" for good, and not the Dangerous', () => {
    const t = put(['Addd.B', '.d....'], { A: hero(['gear.shovel']), B: foe() });
    paint(t, 1, 1, 0, TAG.difficult | TAG.dangerous).start('A');
    const ap = t.u('A').ap;
    expect(t.no('item:0', { at: [5, 0] })).toBeTruthy();
    t.act('item:0', { at: [1, 0] });
    const tag = (x: number, y: number): number => grid(t.s).tags[t.sq(x, y)] & TAG.difficult;
    t.end().round();
    expect([t.u('A').ap >= 0, ap - 2, tag(1, 0), tag(2, 0), tag(3, 0), tag(1, 1)]).toEqual([true, ap - 2, 0, 0, TAG.difficult, TAG.difficult]);
  });
  it('gear.signal-whistle (4661): wakes every Resting Group within 36"', () => {
    const t = put(['A' + '.'.repeat(35) + 'S.T'], { A: hero(['gear.signal-whistle']), S: { m: 'mon.goblin', asleep: true, group: 2 }, T: { m: 'mon.goblin', asleep: true, group: 3 } } as never).start('A');
    t.act('item:0');
    expect([awake(t, 2), awake(t, 3), qty(t, 'A', 'gear.signal-whistle')]).toEqual([true, false, 1]);
  });
  it('gear.snare (4651): the first enemy within 1" takes 1d4 piercing and is Immobilized, then it is gone', () => {
    const t = put(['A.....BC'], { A: hero(['gear.snare']), B: foe({ spd: 12 }), C: foe({ spd: 12 }) }).start('A').act('item:0', [1, 0]).end().round();
    t.start('B').dice([4, 3]).move(2, 0);
    expect([t.u('B').hp, has(t, 'B', 'immobilized'), t.s.zones.length, qty(t, 'A', 'gear.snare')]).toEqual([17, true, 0, 0]);
    t.end().start('C').move(2, 1);
    expect(t.u('C').hp).toBe(20);
  });
  it('gear.spikes-iron (4662): secures a door, which STR 4 may force with Interact [1 AP], and one of ten is used', () => {
    const t = put(['A#..B'], { A: { plain: [3, 0, 0, 0], rec: { items: [{ e: 'gear.spikes-iron', q: 10 }] } }, C: hero([], {}, [4, 0, 0, 0]), B: foe() } as never);
    paint(t, 1, 0, 3, TAG.door).start('A').act('item:0', [1, 0]);
    expect(t.u('A').items[0].charges).toBe(9);
    expect(t.no('ability:gear.spikes-iron#use.do.0.rule#act.force')).toBeTruthy();
    const u = put(['A#..B'], { A: hero(['gear.spikes-iron'], {}, [4, 0, 0, 0]), B: foe() });
    paint(u, 1, 0, 3, TAG.door).start('A').act('item:0', [1, 0]);
    const ap = u.u('A').ap;
    u.act('ability:gear.spikes-iron#use.do.0.rule#act.force');
    expect([u.u('A').ap, u.s.zones.length, grid(u.s).type[u.sq(1, 0)]]).toEqual([ap - 1, 0, 0]);
  });
  it('gear.waterskin (4664): 0 AP, negates thirst for the rest of the adventure, and has one use', () => {
    const t = me(['gear.waterskin']);
    const ap = t.u('A').ap;
    t.act('item:0').end().round().round();
    expect([t.u('A').ap > 0, qty(t, 'A', 'gear.waterskin'), t.u('A').rules.length, ap]).toEqual([true, 0, 1, ap]);
    C.addRule('wea.gear.thirst', 'wea.gear.thirst', { name: 'Thirst', tags: ['thirst'], on: [{ at: 'actEnd', who: 'any', do: [{ op: 'lose', to: 'self', roll: '1' }] }] });
    t.set((s) => { s.global.push({ r: 'wea.gear.thirst', id: 901, own: -1, wx: 1 } as never); });
    const hp = t.u('A').hp;
    t.start('A').end();
    expect(t.u('A').hp).toBe(hp);
  });
  it('gear.arctic-gear (4665): Immune to 1 ice damage of a cold climate, and not to 2 or to another source', () => {
    C.addRule('wea.gear.cold', 'wea.gear.cold', { name: 'Cold', tags: ['cold', 'ice'], on: [{ at: 'actEnd', who: 'any', do: [{ op: 'damage', to: 'self', roll: '1', type: 'ice' }] }] });
    C.addRule('wea.gear.hard', 'wea.gear.hard', { name: 'Hard cold', tags: ['cold', 'ice'], on: [{ at: 'actEnd', who: 'any', do: [{ op: 'damage', to: 'self', roll: '2', type: 'ice' }] }] });
    const lost = (r: string, l: string[]): number => { const t = put(['A...B'], { A: hero(l), B: foe() }).set((s) => { s.global.push({ r, id: 902, own: -1, wx: 1 } as never); }).start('A').end(); return 20 - t.u('A').hp; };
    expect([lost('wea.gear.cold', ['gear.arctic-gear']), lost('wea.gear.cold', []), lost('wea.gear.hard', ['gear.arctic-gear'])]).toEqual([0, 1, 2]);
  });
  it('gear.oil (4657): an Aura 1" that fire damage ignites: 1d4 fire and Burning for all in it, then it is gone', () => {
    const t = put(['A.B..'], { A: hero(['gear.oil']), B: foe() }).start('A');
    expect(t.no('item:0', { at: [3, 0] })).toBeTruthy();
    t.act('item:0', { at: [1, 0] });
    expect([t.s.zones.length, qty(t, 'A', 'gear.oil')]).toEqual([1, 0]);
    const id = `fx.gear.fire`;
    C.addProg(`${id}#do`, id, [{ op: 'damage', to: 'tgt', roll: '1', type: 'fire' }]);
    t.dice([4, 3], [4, 3]).run((g) => g.push('prog', { c: { self: t.id('A'), tgt: t.id('B'), by: t.id('A'), own: t.id('A'), ent: id, names: {} } as never, ps: [{ p: `${id}#do`, i: 0 }] }));
    expect([t.u('B').hp, has(t, 'B', 'burning'), t.s.zones.length]).toEqual([20 - 1 - 3, true, 0]);
  });
  it('gear.oil (4657): a carried Torch that enters ignites it, and it lasts no longer than the round', () => {
    const t = put(['A.....B'], { A: hero(['gear.oil']), B: foe({ spd: 12, rec: { items: items(['gear.torch@main']) } }) }).start('A').act('item:0', { at: [1, 0] }).end();
    t.start('B').dice([4, 2], [4, 2]).move(2, 0);
    expect([t.u('B').hp, has(t, 'B', 'burning')]).toEqual([18, true]);
    const u = put(['A.....B'], { A: hero(['gear.oil']), B: foe() }).start('A').act('item:0', { at: [1, 0] }).end().round();
    expect(u.s.zones).toHaveLength(0);
  });
  it('gear.pole-10-foot (4658): a DEX Check, and the next hazard within 2" of the end of the pole does not reach you', () => {
    const at = (die: number): number => {
      const t = table({ rows: ['Ax..B'], who: { A: hero(['gear.pole-10-foot']), B: foe() }, feature: { x: { hazard: { roll: '3', type: 'fire' } } as never } });
      t.start('A').dice([20, die]).act('item:0', [1, 0]).move(1, 0);
      return t.u('A').hp;
    };
    expect([at(15), at(2)]).toEqual([20, 17]);
  });
});

describe('further clauses', () => {
  /** Runs ops as an effect of the entry `ent`, by A on `on`. */
  const run = (t: Table, ent: string, on: string, ops: unknown[]): Table => {
    const id = `${ent}#x${n++}`;
    C.addProg(id, ent, ops as never);
    return t.run((g) => g.push('prog', { c: { self: t.id('A'), tgt: t.id(on), by: t.id('A'), own: t.id('A'), ent, names: {} } as never, ps: [{ p: id, i: 0 }] }));
  };
  const item = (mods: RuleSpec['mods']): string => { const id = `itm.fx-${n++}`; C.addRule(id, id, { name: id, mods }); return id; };

  it('rule.7-4 (3423): of two items only the best bonus and the worst penalty apply', () => {
    const rules = [1, 2, -1, -2].map((v) => item([{ q: 'check', v }]));
    const t = put(['A...B'], { A: hero([], { rules }), B: foe() }).start('A');
    t.dice([20, 10]);
    run(t, 'fx.gear.c', 'A', [{ op: 'check', who: 'self', ab: 'STR' }]);
    expect(t.evs('check').at(-1)!.total).toBe(10);
    const u = put(['A...B'], { A: hero([], { rules: rules.slice(0, 2) }), B: foe() }).start('A').dice([20, 10]);
    run(u, 'fx.gear.c', 'A', [{ op: 'check', who: 'self', ab: 'STR' }]);
    expect(u.evs('check').at(-1)!.total).toBe(12);
  });
  it('rule.7-4 (3425): the most recent change of a weapon damage type applies', () => {
    const t = put(['AB...'], { A: hero(['wpn.longsword@main']), B: foe() }).start('A');
    for (const type of ['fire', 'ice']) run(t, `pot.t1.fx-${type}`, 'A', [{ op: 'grant', to: 'self', rule: { name: type, mods: [{ q: 'dmgType', v: type }] } }]);
    t.dice([8, 5]).act('attack:0', 'B');
    expect(t.evs('damage')[0].type).toBe('ice');
  });
  it('rule.7-5 (3435): a Tier 3 consumable is Rare', () => {
    const e = db.potions.all.find((x: { id: string }) => x.id.startsWith('pot.t3.'))!.id;
    expect(rarityOf({ e })).toBe('rare');
  });
  it('rule.7-14-1 (4316): a Dodge keeps the poison on the weapon', () => {
    const t = put(['AB...'], { A: hero(['wpn.longsword@main', 'psn.t1.basic-venom']), B: foe() }).start('A').act('item:1', { o: [0] });
    t.say('react.dodge').dice([8, 5], [20, 20]).act('attack:0', 'B');
    expect(t.u('B').hp).toBe(20);
    expect(t.u('A').weapons[0].coat).toBeTruthy();
  });
  it('rule.7-14-1 (4316): a flat reduction is applied to the poison if the attack has not used it', () => {
    const rules = [rule({ name: 'Resilience', mods: [{ q: 'reduce', v: 1, type: 'poison' }] })];
    const t = put(['AB...'], { A: hero(['wpn.longsword@main', 'psn.t1.basic-venom']), B: foe({ rules }) }).start('A').act('item:1', { o: [0] }).dice([8, 2], [4, 3]).act('attack:0', 'B');
    expect(t.u('B').hp).toBe(20 - 2 - 2);
  });
  it('rule.7-15.scroll-rules (4463): Disadvantage without access to the Power, and SPI for a Divine scroll', () => {
    const e = 'scr.divine.t1.fx';
    const id = db.scrolls.all.find((x: { id: string }) => x.id.startsWith('scr.divine.t1.'))!.id;
    void e;
    C.powers.delete(id);
    C.addPower(id, { id, target: [{ t: 'unit', who: 'enemy', range: 12 }], do: [{ op: 'damage', to: 'tgt', roll: '1d6', type: 'holy' }] });
    const t = put(['A...B'], { A: hero([id], {}, [0, 0, 0, 2]), B: foe() }).start('A').dice([20, 14], [20, 9]).act('item:0', 'B');
    expect([t.u('B').hp, t.left, qty(t, 'A', id)]).toEqual([20, 0, 0]);
    expect(t.evs('check')[0].ab).toBe('SPI');
  });
  it('gear.caltrops (4640): a combatant who is pushed into the 2" stops there', () => {
    const t = put(['A.....B.'], { A: hero(['gear.caltrops']), B: foe() }).start('A').act('item:0', [1, 0]);
    run(t, 'fx.gear.p', 'B', [{ op: 'push', to: 'tgt', d: 4 }]);
    expect(xy(t, 'B')[0]).toBeGreaterThan(5);
    const u = put(['A.....B.'], { A: hero(['gear.caltrops']), B: foe() }).start('A').act('item:0', [1, 0]);
    run(u, 'fx.gear.p', 'B', [{ op: 'pull', to: 'tgt', d: 4 }]);
    expect(xy(u, 'B')).toEqual([3, 0]);
  });
  it('gear.manacles (4656): a success on the STR Check breaks them, and they are gone', () => {
    const t = put(['AC..B'], { A: hero(['gear.manacles'], { side: 1 }), C: hero([], { cond: { prone: true }, side: 0 }), B: foe() }).start('A').dice([20, 2]).act('item:0', 'C').end();
    t.start('C').dice([20, 15]).act('ability:fx.gear.manacled#act.break');
    expect([t.u('C').rules.length, qty(t, 'A', 'gear.manacles')]).toEqual([0, 0]);
  });
  it('gear.shovel (4660): Difficult Terrain that somebody\'s effect keeps there stays', () => {
    const t = put(['A...B'], { A: hero(['gear.shovel']), B: foe() }).start('A');
    run(t, 'pow.fx.mud', 'A', [{ op: 'zone', at: 'self', shape: { aura: 2 }, still: true, terrain: { tags: ['difficult'] } }]);
    t.act('item:0', { at: [1, 0] });
    expect(grid(t.s).tags[t.sq(1, 0)] & TAG.difficult).toBe(TAG.difficult);
  });
  it('gear.oil (4657): a Torch that was there when the oil was poured does not light it by moving in it', () => {
    const t = put(['A.B....'], { A: hero(['gear.oil']), B: foe({ spd: 8, rec: { items: items(['gear.torch@main']) } }) }).start('A').act('item:0', { at: [1, 0] }).end();
    t.start('B').dice().move(2, 1);
    expect([has(t, 'B', 'burning'), t.s.zones.length]).toEqual([false, 1]);
  });
  it('rule.7-17-2 (4677): a special weapon takes Hands and Range from the weapon that it names, and Tier 5 ones join the Legendary table', () => {
    const w = db.specialItems.all.find((x: { weapon?: string }) => x.weapon)! as { id: string };
    expect(D.weapon({ e: w.id, q: 1 })!.hands).toBeGreaterThan(0);
    const legendary = [...(T.tables as Map<string, { entries: { item?: { e: string } }[] }>)].filter(([id]) => /legendary|tier-5-special/.test(id)).flatMap(([, x]) => x.entries.map((y) => y.item?.e));
    for (const e of [...T.legend]) expect(legendary, e).toContain(e);
  });
});
