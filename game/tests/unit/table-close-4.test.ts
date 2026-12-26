// What a critic and a playtester found at the table, once more: harm for one's own side, reasons for a refusal, what a preview leaves out, and rows without a word.
import { beforeAll, describe, expect, it } from 'vitest';
import { luck } from '../../src/engine/advice.ts';
import { C } from '../../src/engine/content.ts';
import { castNo } from '../../src/engine/cast.ts';
import * as legal from '../../src/engine/legal.ts';
import { preview } from '../../src/engine/preview.ts';
import { gist, purpose } from '../../src/ui/acts.ts';
import { setDb } from '../../src/ui/book.ts';
import { numbers } from '../../src/ui/card.tsx';
import { deed } from '../../src/ui/deeds.ts';
import { outcome, type Line } from '../../src/ui/log.ts';
import { ready, table } from '../kit.ts';

beforeAll(async () => { setDb(await ready('monsters-basic')); });
type Kit = ReturnType<typeof table>;
const at = (rows: string[], who: Record<string, object>): Kit => table({ rows, who } as never);
const plain = (x: string | null): string => (x ?? '').replace(/\*\*/g, '');
const no = (t: Kit, who: string, id: RegExp): string | undefined => legal.actions(t.s, t.id(who)).find((b) => id.test(b.id))?.no;

describe('harm', () => {
  it('is told apart from help in the answers to a choice, whoever stands there', () => {
    const t = at(['AB'], { A: { hero: 'hero.basic.oathscale', nrg: 9, rec: { powers: ['pow.divine.healing-touch', 'pow.divine.oathspark'] } }, B: { hero: 'hero.basic.ironscar', side: 0 } }).start('A');
    expect(legal.targets(t.s, t.id('A'), 'power:pow.divine.oathspark').harms).toBe(true); expect(legal.targets(t.s, t.id('A'), 'power:pow.divine.healing-touch').harms).toBeUndefined();
    const m = at(['A.B'], { A: { hero: 'hero.basic.mossgrave', nrg: 9, rec: { powers: ['pow.druidic.tanglefoot'] } }, B: { hero: 'hero.basic.ironscar', side: 1 } }).start('A');
    expect(legal.targets(m.s, m.id('A'), 'power:pow.druidic.tanglefoot').harms).toBe(true);
  });
  it('for oneself is not worth a Luck Point, nor is a cure for nobody', () => {
    const t = at(['A.'], { A: { hero: 'hero.basic.oathscale', nrg: 9, luck: 2, rec: { powers: ['pow.divine.oathspark'] } } }).start('A');
    t.stop = true; t.dice([20, 2]); t.act('power:pow.divine.oathspark', 'A'); if (t.ask!.point === 'react') t.answer('no');
    const a = t.s.ask!; expect(a.point).toBe('luck'); const l = luck(t.s, a)!; expect(l.matters).toBe(false); expect(l.stake).toMatch(/^Oathspark would strike \S+, who casts it\. Failing means that it has no effect\.$/);
  });
});
describe('a refusal says why', () => {
  it('no form after a Druidic Ritual of Tier 1, and no Apex Form without Great Shape (3196, 3226)', () => {
    const t = at(['A.'], { A: { hero: 'hero.basic.mossgrave', nrg: 9 } }).start('A');
    expect(no(t, 'A', /act\.wolf$/)).toBeUndefined(); expect(no(t, 'A', /act\.bear$/)).toBe('An Apex Form: only with Great Shape, for the form chosen there.');
    t.act('ability:tal.druid.wild-shape#act.wolf');
    expect(no(t, 'A', /act\.boar$/)).toBe('In Wild Shape already.');
    const p = t.u('A').powers.find((x: string) => !C.powers.get(x)!.spec.react)!; expect(castNo(t.s, t.u('A'), p)).toBe('Wild Shape Form prevents that.');
    t.act('ability:tal.druid.wild-shape#act.end'); expect(no(t, 'A', /act\.boar$/)).toBe('A form ended in this activation.');
    const r = at(['AB'], { A: { hero: 'hero.basic.mossgrave', nrg: 9, rules: ['fx.class-6.ritual-cast'] }, B: { hero: 'hero.basic.ironscar', side: 0 } }).start('A');
    expect(no(r, 'A', /act\.wolf$/)).toBe('A Druidic Ritual of Tier 1 or higher was cast in this activation.');
  });
});
describe('the preview of an attack', () => {
  const side = (dist: string): Kit => at([dist], { A: { hero: 'hero.basic.blackknife', side: 0 }, G: { hero: 'hero.basic.gnawthought', side: 0 }, B: { hero: 'hero.basic.ironscar', side: 1 } }).start('A');
  const hit = (t: Kit) => { const b = legal.actions(t.s, t.id('A')).find((x) => /^attack/.test(x.id) && !x.no && legal.targets(t.s, t.id('A'), x.id).units.some((u) => u.u === t.id('B') && !u.no))!, d = legal.declare(t.s, t.id('A'), b.id, [{ u: [t.id('B')] }]); return preview(t.s, t.id('A'), d); };
  it('counts the +1 of an ally within 6" who has Combat Assessment, and names it (17337)', () => {
    const close = hit(side('BAG')), off = hit(side('BA.........G'));
    expect(close.adds).toContainEqual({ why: 'Combat Assessment', n: '+1' }); expect(off.adds?.some((x) => x.why === 'Combat Assessment') ?? false).toBe(false); expect(close.odds[0].avg).toBeGreaterThan(off.odds[0].avg);
  });
  it('and no longer once it has been given this round', () => {
    const t = side('BAG'), first = hit(t).odds[0].avg; expect(hit(t).odds[0].avg).toBe(first);
    t.say('yes'); const b = legal.actions(t.s, t.id('A')).find((x) => /^attack/.test(x.id) && !x.no)!; t.act(b.id, 'B'); expect(hit(t).adds?.some((x) => x.why === 'Combat Assessment') ?? false).toBe(false);
  });
});
describe('a row in a list, and the preview', () => {
  const t0 = (hero: string): Kit => at(['A.B'], { A: { hero }, B: { hero: 'hero.basic.ironscar', side: 1 } }).start('A');
  it('has a sentence for every plain action', () => {
    const t = t0('hero.basic.ironscar'), u = t.u('A'); for (const id of ['move', 'shift', 'wait', 'gear']) expect(gist(t.s, u, { id })).toMatch(/\.$/);
    expect(gist(t.s, u, { id: 'shift' })).toMatch(/^Only 1", but no enemy can answer it with a Reflex Attack\./); expect(purpose(t.s, u, { id: 'wait' })).toMatch(/does nothing, for 1 AP\. .* The 2 AP that are left can pay for Reactions until the end of the round\.$/);
  });
  it('says where the Lantern goes, what a potion for an ally gives, and what the mark adds (17333, 17074, 17525)', () => {
    const d = t0('hero.basic.dawnwarden'), b = legal.actions(d.s, d.id('A')).find((x) => x.ent === 'gear.lantern')!; expect(purpose(d.s, d.u('A'), b)).toMatch(/^The Lantern is placed at A1, where \S+ stands, and is no longer carried\./);
    const say = (hero: string, id: string, ent: string, label: string, most: number): string => { const t = t0(hero); return plain(deed(t.s, t.u('A'), { id, ent, label }, most)); };
    for (const most of [200, 240, 330]) { const x = say('hero.basic.gnawthought', 'ability:hero.basic.gnawthought#act.give', 'hero.basic.gnawthought', 'Give a Healing Potion', most); expect(x).toMatch(/regains 1d6 HP/); expect(x).not.toMatch(/\||SPD/); }
    expect(say('hero.basic.thornmere', 'ability:tal.ranger.hunters-mark#act.mark', 'tal.ranger.hunters-mark', "Hunter's Mark", 200)).toMatch(/2 more damage/);
    const ill = 'scr.arcane.basic.scroll-of-minor-illusion'; expect(say('hero.basic.crowwick', 'item:2', ill, 'Scroll of Minor Illusion', 200)).toMatch(/Disadvantage/); expect(say('hero.basic.crowwick', 'item:2', ill, 'Scroll of Minor Illusion', 330)).toMatch(/^Place a false sound, .*suffers Disadvantage on that roll\.$/);
  });
  it('says nothing of a whole card for any scroll or item', () => {
    const t = t0('hero.basic.ironscar'); for (const e of [...C.uses.keys(), ...[...C.powers.keys()].filter((k) => k.startsWith('scr.'))]) expect(plain(deed(t.s, t.u('A'), { id: 'item:0', ent: e, label: C.name(e) }, 330)), e).not.toMatch(/\||Use with Read Scroll/);
  });
  it('speaks of several things in the plural', () => {
    const t = t0('hero.basic.ironscar'), u = t.u('A'); u.items[0] = { ...u.items[0], name: 'Throwing Knives' }; expect(purpose(t.s, u, { id: 'drop' }, undefined, '0')).toMatch(/^The Throwing Knives then lie at A1/); u.items[0].name = 'Mace'; expect(purpose(t.s, u, { id: 'drop' }, undefined, '0')).toMatch(/^The Mace then lies at A1/);
  });
});
describe('other words', () => {
  it('who knocks somebody Out stands before what else befalls them', () => {
    const l = { text: 'Oathscale has 0 HP. Oathscale is **Knocked Out** and **Prone**. Another long sentence stands here, so that nothing else has room beside it, whatever comes.' } as Line; expect(outcome(l, 'Dawnwarden')).toContain('Oathscale is Knocked Out by Dawnwarden, and is Prone.');
  });
  it('the numbers of a ready-made Hero are read out of the lines of the book (17123)', () => {
    const n = numbers(['**Class:** Paladin | **Ancestry and Background:** Drakeblood Soldier | **Level:** 1', '**HP:** 14 | **AD:** d6 (Chest) + d8 (Shield, Block only) | **SPD:** 5"', '**STR:** +3 | **DEX:** -1 | **INT:** +0 | **SPI:** +2'])!;
    expect(n.stats).toEqual([['HP', '14'], ['SPD', '5"']]); expect(n.more.map((x) => x[0])).toEqual(['AD']); expect(n.ab).toHaveLength(4); expect(n.who).toBe('Paladin, Drakeblood Soldier, Level 1');
  });
  it('a push that can go several ways knows who pushes, and how far (4.4.6)', () => {
    const t = at(['.....', '.AB..', '.....'], { A: { hero: 'hero.basic.ironscar' }, B: { hero: 'hero.basic.ironscar', side: 1 } }).start('A');
    t.dice([20, 19], [20, 18]); t.stop = true; t.act('push', 'B'); while (/luck|react/.test(t.ask!.point)) t.answer('no'); expect(t.s.ask?.ctx).toMatchObject({ force: 'push', by: t.id('A'), far: 2 });
  });
});
