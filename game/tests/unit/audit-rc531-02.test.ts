// RC531 audit, job 02: the clauses that RC530 and RC531 wrote into gear, poison-3, general, druidic-3, and divine-2, where no older test asked them.
// Each test names the entry and its RC531 line. Every expected number is worked out from the RC531 text.
import { beforeAll, describe, expect, it } from 'vitest';
import { C, ready, table, type Db, type Table, type Who } from '../kit.ts';
import { D } from '../../src/engine/data.ts';
import { access, info } from '../../src/engine/cast.ts';
import { flag, spurns, sum } from '../../src/engine/query.ts';
import { addCond } from '../../src/engine/unit.ts';
import { equipNo, qualityNo } from '../../src/setup/create.ts';
import { T } from '../../src/scenarios/data.ts';
import { rollTable } from '../../src/scenarios/treasure.ts';
import type { ItemInst, PowerSpec, RuleSpec } from '../../src/engine/types.ts';

let db: Db, n = 0;
beforeAll(async () => { db = await ready('gear', 'poison-1', 'poison-3', 'potion-2', 'items-3', 'scroll-3', 'general', 'divine-2', 'druidic-3', 'monsters-basic', 'class-3', 'class-6'); });
type Ab = [number, number, number, number];
const items = (l: string[]): ItemInst[] => l.map((x) => { const [e, slot] = x.split('@'); return { e, q: 1, ...(slot ? { slot: slot as 'main' } : {}) }; });
const hero = (l: string[] = [], x: Partial<Who> = {}, ab: Ab = [3, 0, 0, 0]): Who => ({ plain: ab, ap: 9, hp: 40, luck: 0, ...x, rec: { items: items(l), ...x.rec } });
const foe = (x: Partial<Who> = {}): Who => ({ plain: [0, 0, 0, 0], side: 1, hp: 40, luck: 0, ...x });
const put = (rows: string[], who: Record<string, Who>): Table => table({ rows, who } as never).set((s) => { for (const u of s.units) delete u.x?.martial; });
const rule = (spec: RuleSpec): string => { const id = `fx.rc531-02.r${n++}`; C.addRule(id, id, spec); return id; };
const conds = (t: Table, who: string): string[] => t.u(who).cond.map((c) => c.c);
const holder = (ab: Ab, l: string[] = []): never => ({ anc: 'anc.human', ab, items: items(l) }) as never;

describe('batch gear', () => {
  it("rule.7-2 (3453): the Hollow Crown's own -1 SPI never stops its SPI 4, and it counts against another item's SPI 4", () => {
    const CROWN = { e: 'itm.the-hollow-crown', q: 1 }, CHAIN = { e: 'itm.saints-chain-of-glory', q: 1 };
    expect(equipNo(db, holder([0, 0, 7, 4]), CROWN)).toBeNull();
    expect(equipNo(db, holder([7, 0, 7, 4]), CHAIN)).toBeNull();
    expect(equipNo(db, holder([7, 0, 7, 4], ['itm.the-hollow-crown@head']), CHAIN)).toMatch(/SPI 4.*SPI 3/);
    // A Potion is no equipped item: requirements read the recorded scores.
    expect(equipNo(db, holder([5, 0, 7, 4], ['pot.t3.potion-of-barkskin']), CHAIN)).toMatch(/STR 7/);
  });
  it('rule.7-2 (3474): a placed Candle, whose entry says when it is removed, outlasts the end of the round', () => {
    const t = put(['A...B'], { A: { plain: [0, 0, 0, 0], ap: 9, rec: { items: [{ e: 'gear.candles', q: 5 }] } }, B: foe() }).start('A');
    t.act('item:0', [1, 0]);
    const o = t.s.objs.at(-1)!;
    t.end().round().end().round();
    expect([o.name, !!t.s.objs[o.id].gone]).toEqual(['Candle', false]);
  });
  it('rule.7-2 (3473): an attack lost before its damage dice does not count toward a limit of attacks', () => {
    const one = rule({ name: 'One attack', mods: [{ q: 'attackMax', v: 1 }] }), off = rule({ name: 'Ward', on: [{ at: 'attackDeclared', who: 'enemy', once: 'adventure', do: [{ op: 'cancel' }] }] });
    const t = put(['AB'], { A: hero(['wpn.longsword@main'], { rules: [one] }), B: foe({ rules: [off] }) }).start('A').act('attack:0', 'B');
    expect([t.evs('damage').length, t.u('B').hp]).toEqual([0, 40]);
    expect(t.no('attack:0', 'B')).toBeNull();
  });
  it('rule.7-2 (3473): an attack that is not lost still counts, and a lost one gives back no more than itself', () => {
    const one = rule({ name: 'Two attacks', mods: [{ q: 'attackMax', v: 2 }] }), off = rule({ name: 'Ward', on: [{ at: 'attackDeclared', who: 'enemy', once: 'adventure', do: [{ op: 'cancel' }] }] });
    const t = put(['AB'], { A: hero(['wpn.longsword@main'], { rules: [one] }), B: foe({ rules: [off] }) }).start('A').act('attack:0', 'B');
    // The first is lost, yet it stays in the Multiple Attacks chain (1818: no rule takes it out), so both that resolve roll with
    // Disadvantage. Then a fourth is one too many.
    t.dice([8, 5], [8, 4]).act('attack:0', 'B').dice([8, 5], [8, 4]).act('attack:0', 'B');
    expect(t.evs('damage').length).toBe(2);
    expect(t.no('attack:0', 'B')).toMatch(/No more than 2/);
  });
  it('rule.7-4 (3493): a consumable AV bonus replaces the item bonus of equipped places when it is higher', () => {
    const t = put(['AB'], { A: hero(['itm.cloak-of-divine-life@back', 'pot.t3.potion-of-barkskin'], {}, [0, 6, 0, 4]), B: foe() }).start('A');
    const before = sum(t.s, 'av', t.id('A'));
    t.act('item:1');
    expect([before, sum(t.s, 'av', t.id('A'))]).toEqual([1, 3]);
  });
  it('rule.7-11.tier-5-enhanced-shield-table (4215, 4216): 16 to 17 the Gorgon-Faced Wall Shield, 18 to 20 the Bulwark, and no Legendary Artifact', () => {
    const l = (T.tables.get('tier-5-enhanced-shield-table')!.entries as { roll: [number, number]; item: { e: string } }[]);
    expect(l.slice(-2).map((x) => [x.item.e, x.roll])).toEqual([['itm.gorgon-faced-wall-shield', [16, 17]], ['itm.bulwark-of-the-ancients', [18, 20]]]);
    expect(l.some((x) => ['itm.the-aegis', 'itm.wall-of-the-world'].includes(x.item.e))).toBe(false);
  });
  it('rule.7-14-1 (4388): a poison coats a weapon in your hands, and Unarmed Combat is none', () => {
    const t = put(['AB'], { A: hero(['psn.t1.basic-venom', 'wpn.dagger']), B: foe() }).start('A');
    expect(t.no('item:0', { o: [0] } as never)).not.toBeNull();
    expect(put(['AB'], { A: hero(['wpn.dagger@main', 'psn.t1.basic-venom']), B: foe() }).start('A').no('item:1', { o: [0] } as never)).toBeNull();
  });
  it("rule.7-14-1 (4389): the poison's damage is part of the damage roll, and Luck is offered once for both", () => {
    // Longsword 5 + STR 3, and the Basic Venom's 1d4 shows 2: 10.
    const t = put(['AB'], { A: hero(['wpn.longsword@main', 'psn.t1.basic-venom'], { luck: 2 }), B: foe() }).start('A').act('item:1', { o: [0] } as never);
    t.dice([8, 5], [4, 2]).act('attack:0', 'B');
    expect([t.u('B').hp, t.asked.filter((a) => a.options?.some((o) => !!o.cost?.luck)).length, t.left]).toEqual([30, 1, 0]);
  });
  it("rule.7-15.scroll-rules (4550): a scroll's tier and tradition are its table's: Sleep is Tier 1, and Sunburst is arcane", () => {
    const sleep = info('scr.arcane.t1.scroll-of-sleep'), sun = info('scr.arcane.t3.scroll-of-sunburst');
    expect([sleep.tier, sleep.trad, D.power('pow.arcane.sleep').tier, sun.trad, D.power('pow.divine.sunburst').trad]).toEqual([1, 'arcane', 2, 'arcane', 'divine']);
    // A Level 1 Wizard has access to Tier 1 arcane Powers, so the Scroll of Sleep is read without Disadvantage.
    const t = put(['AB'], { A: hero(['scr.arcane.t1.scroll-of-sleep'], { rec: { cls: 'cls.wizard', lvl: 1 } as never }, [0, 0, 3, 0]), B: foe() });
    expect([access(t.u('A'), sleep.trad, sleep.tier), access(t.u('A'), 'arcane', 2)]).toEqual([true, false]);
  });
  it('rule.7-15.scroll-rules (4551): a rule that adds damage to your Powers adds nothing to the Blood Price that a Power costs you', () => {
    const BIG = 'pow.sorcery.volatile-fireball', plus = rule({ name: 'Plus 2', mods: [{ q: 'dmg', v: 2, if: "atk.of('power')" }] });
    C.powers.delete(BIG);
    C.addPower(BIG, { id: BIG, target: [{ t: 'unit', who: 'enemy', range: 24 }], do: [{ op: 'damage', to: 'tgt', roll: '1d6', type: 'fire' }] } as PowerSpec);
    const t = put(['A..B'], { A: { plain: [0, 0, 0, 0], hp: 60, luck: 0, ap: 9, nrg: 9, rules: [plus], rec: { cls: 'cls.sorcerer', powers: [BIG], nrgMax: 9 } as never }, B: foe({ hp: 60 }) }).start('A');
    t.dice([20, 2], [6, 2]).act(`power:${BIG}`, 'B');
    // Blood Price 2 for a Tier 2 Sorcery; the 2 more go to B alone.
    expect([60 - t.u('A').hp, 60 - t.u('B').hp]).toEqual([2, 4]);
  });
  it('rule.7-15.resurrection-scrolls (4556): the returned Hero keeps their Lingering Injuries', () => {
    const t = put(['AC..B'], { A: hero(['scr.divine.t2.scroll-of-revivify'], {}, [0, 0, 0, 3]), C: hero([], { ap: 3 }), B: foe() });
    t.set((s) => { const c = s.units[t.id('C')] as never as { injuries: string[]; at: string; hp: number; x: Record<string, unknown> }; c.injuries = ['inj.fx']; c.at = 'dead'; c.hp = 0; c.x = { ...c.x, died: s.round }; });
    t.start('A').dice([20, 19], [20, 18]).act('item:0', 'C');
    expect([t.u('C').at, (t.u('C') as never as { injuries: string[] }).injuries, conds(t, 'C')]).toEqual(['in', ['inj.fx'], ['prone']]);
  });
  it('gear.hammer (4721): it is gear, not a weapon, and cannot gain an Item Quality', () => {
    expect(qualityNo(db, { e: 'gear.hammer' }, 'qual.w.masterwork')).not.toBeNull();
    expect(qualityNo(db, { e: 'wpn.hammer' }, 'qual.w.masterwork')).not.toBeNull();
    // A weapon of the weapon tables still may (3736): there is no War Hammer in RC531, so the War Pick stands for it.
    expect(qualityNo(db, { e: 'wpn.war-pick' }, 'qual.w.masterwork')).toBeNull();
  });
  it("gear.pole-10-foot (4733): the pole's end goes in a space adjacent to you, and no farther", () => {
    const t = put(['A...B'], { A: hero(['gear.pole-10-foot']), B: foe() }).start('A');
    expect([t.no('item:0', [1, 0]), t.no('item:0', [2, 0]) !== null]).toEqual([null, true]);
  });
  it('gear.oil (4732): a lit Lantern that moves into the oil lights it', () => {
    const t = put(['A.....B'], { A: hero(['gear.oil']), B: foe({ spd: 9, ap: 4, rec: { items: items(['gear.lantern@main']) } }) }).start('A').act('item:0', { at: [1, 0] } as never).end();
    t.start('B').free().move(2, 0);
    expect([conds(t, 'B').includes('burning'), t.s.zones.length]).toEqual([true, 0]);
  });
  it('gear.arctic-gear (4740): 1 ice damage of a climate is ignored each time, twice in one round too', () => {
    C.addRule('wea.rc531-02.cold', 'wea.rc531-02.cold', { name: 'Cold', tags: ['cold', 'ice'], on: [{ at: 'actEnd', who: 'any', do: [{ op: 'damage', to: 'self', roll: '1', type: 'ice' }] }] });
    const lost = (l: string[]): number => { const t = put(['A...B'], { A: hero(l), B: foe() }).set((s) => { s.global.push({ r: 'wea.rc531-02.cold', id: 903, own: -1, wx: 1 } as never); }).start('A').end().start('A').end(); return 40 - t.u('A').hp; };
    expect([lost(['gear.arctic-gear']), lost([])]).toEqual([0, 2]);
  });
  it('rule.7-17-2 (4757): the Tier 5 Legendary Shields join the Legendary Artifact Armour and Shields, all by Random Determination', () => {
    const id = 'tier-5-legendary-artifact-armour-and-shields', x = T.tables.get(id)! as unknown as { die: number; entries: { roll?: unknown; item: { e: string } }[] };
    expect([x.die, x.entries.length, x.entries.some((e) => e.roll), x.entries.slice(-2).map((e) => e.item.e)]).toEqual([0, 22, false, ['itm.the-aegis', 'itm.wall-of-the-world']]);
    const t = put(['AB'], { A: hero(), B: foe() }).free(), got = new Set<string>();
    t.run((g) => { for (let i = 0; i < 400; i++) got.add(rollTable(g, id).e); });
    expect([got.size, got.has('itm.the-aegis'), got.has('itm.wall-of-the-world')]).toEqual([22, true, true]);
  });
  it("rule.7-17-2 (4760): named armour uses only its printed rules: Sunforged Full Plate does not discard a Critical Hit's die as Full Plate does", () => {
    const t = put(['AB', 'C.'], { A: hero(['itm.sunforged-full-plate@chest'], {}, [8, 0, 0, 0]), B: foe(), C: hero(['arm.full-plate@chest'], {}, [6, 0, 0, 0]) });
    expect([sum(t.s, 'dropExplode', t.id('A')), sum(t.s, 'dropExplode', t.id('C'))]).toEqual([0, 1]);
  });
});

describe('batch poison-3', () => {
  const coat = (poison: string, b: Who, rows = ['.AB', '..C']): Table =>
    put(rows, { A: { plain: [3, 0, 0, 0], ap: 9, rec: { items: [{ e: 'wpn.longsword', q: 1 }, { e: poison, q: 1 }] } }, B: b, C: foe() }).start('A').act('item:1', { o: [0] } as never);
  it('psn.t4.nightmare-extract (4482): what an allied item or Talent would give the target is refused, and healing is not', () => {
    const t = coat('psn.t4.nightmare-extract', foe({ hp: 60 }));
    t.dice([10, 5], [6, 2], [6, 2], [6, 2]).act('attack:0', 'B');
    const sp = (k: string): boolean => spurns(t.s, t.id('B'), t.id('C'), k);
    expect([sp('bonus'), sp('item'), sp('talent'), sp('hp')]).toEqual([true, true, true, false]);
  });
  it("psn.t5.eclipse-extract (4508): neither an ally's item nor their Talent can choose the target", () => {
    const t = coat('psn.t5.eclipse-extract', foe({ hp: 60 }));
    t.dice([10, 5], [6, 1], [6, 1], [6, 1], [6, 1]).act('attack:0', 'B');
    const no = (what: string): boolean => flag(t.s, 'untargetable', t.id('B'), { e: { kind: 'ally', what } });
    expect([no('power'), no('item'), no('talent'), no('ability'), no('scroll')]).toEqual([true, true, true, true, true]);
  });
  it("psn.t5.void-widow-venom (4509): a Monster's printed AV and its Temporary HP still apply", () => {
    // Longsword two-handed 1d10 shows 5, + STR 3, less the Dire Wolf's AV 1: 7. The venom's 5d6 show 1s: 5. 12, of which the Temporary HP take 5.
    const t = coat('psn.t5.void-widow-venom', { m: 'mon.dire-wolf', hp: 30, thp: 5 } as never, ['AB']);
    t.dice([10, 5], [6, 1], [6, 1], [6, 1], [6, 1], [6, 1]).act('attack:0', 'B');
    expect([t.u('B').hp, t.u('B').thp, t.left]).toEqual([23, 0, 0]);
  });
  it("psn.t5.void-widow-venom (4509): a Monster's condition Immunity still applies", () => {
    const t = coat('psn.t5.void-widow-venom', { m: 'mon.zombie', hp: 60 } as never, ['AB']);
    t.free().act('attack:0', 'B');
    for (const c of ['poisoned', 'frightened', 'sleeping']) t.run((g) => addCond(g, g.s.units[t.id('B')], c as never, {}));
    expect(conds(t, 'B')).toEqual([]);
  });
});

describe('batch general', () => {
  it('gen.topple (2694): when the attack damaged two enemies, the Hero chooses which one falls', () => {
    const t = put(['BAC'], { A: hero(['wpn.great-falchion@both'], { rules: ['gen.topple'] }), B: { m: 'mon.dire-wolf', hp: 40 } as never, C: { m: 'mon.dire-wolf', hp: 40 } as never });
    t.start('A').say('Topple', 'C').dice([10, 4], [10, 6]).act('attack:0', 'B', { opts: ['sweep'] });
    expect([conds(t, 'B'), conds(t, 'C'), t.asked.some((q) => q.title === 'Topple: who becomes Prone?')]).toEqual([[], ['prone'], true]);
  });
});

describe('batch druidic-3', () => {
  it('pow.druidic.beast-commander (7204): one movement, then one attack, either of which may be skipped, and then the activation is over', () => {
    const t = put(['A.......WP', '.........E'], { A: { plain: [0, 0, 0, 2], ap: 9, nrg: 20, lvl: 9, rec: { powers: ['pow.druidic.beast-commander'] } }, W: { m: 'mon.dire-wolf', group: 1, hp: 40 } as never, P: hero(), E: hero() });
    t.start('A').dice([20, 15]).act('power:pow.druidic.beast-commander', 'W').end().free();
    t.stop = true;
    t.start('W');
    const seen: string[][] = [];
    for (let i = 0; i < 4 && t.ask && t.ask.title !== 'idle'; i++) { const o = t.ask.options.map((x) => x.id); seen.push(o); t.answer('no'); }
    expect(seen).toEqual([['walk', 'no'], ['nat:mon.dire-wolf.bite', 'no']]);
    expect([t.evs('attack').length, t.u('W').acting]).toEqual([0, false]);
  });
});

describe('batch divine-2', () => {
  it("pow.divine.luminous-wall (6252): the wall is ignored within the source's and the target's own spaces", () => {
    const t = put(['.....', '.....', 'A...B', '.....', '.....', '.....'], { A: { plain: [0, 0, 0, 2], ap: 9, nrg: 20, rec: { powers: ['pow.divine.luminous-wall', 'pow.divine.searing-lance'] } }, B: foe() }).start('A');
    t.dice([20, 15]).act('power:pow.divine.luminous-wall', { at: [2, 0], dir: 26 } as never);
    const lance = (): string | null => t.no('power:pow.divine.searing-lance', 'B');
    const blocked = lance() !== null;
    t.set((s) => { s.units[t.id('B')].sq = t.sq(2, 2); });
    const inWall = lance();
    t.set((s) => { s.units[t.id('B')].sq = t.sq(4, 2); s.units[t.id('A')].sq = t.sq(2, 3); });
    expect([blocked, inWall, lance()]).toEqual([true, null, null]);
  });
});
