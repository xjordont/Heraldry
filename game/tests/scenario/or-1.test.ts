// The owner's open rulings, Sections 1 to 6 (docs/owner/open-rulings.md), on the boards of the scenarios. Each test names the owner's ID.
import { beforeAll, describe, expect, it } from 'vitest';
import { load, scene, type Scene } from './kit.ts';

const SPRING = 'sec.undermarches.subterranean-spring-of-vigour', CHIME = 'sec.greenmark.wind-chime-warning-system', POSTS = 'sec.greenmark.goblin-ambush-signposts';
beforeAll(async () => { await load(); });

describe('Section 5: Subterranean Spring of Vigour (11462, 11463)', () => {
  const drinks = (size: number): { n: number; paid: number } => {
    const t = scene('scn.undermarches-3', { size, sec: SPRING, lvl: 1 }).clear(true).free();
    let n = 0;
    for (let i = 1; i <= size; i++) { t.put(`A${i}`, 'spring').start(`A${i}`).act(t.way('spring', 'drink')); n++; if (i < size) { expect(t.coins()).toBe(0); t.end(); } }
    expect(t.s.objs.some((o) => o.key === 'spring' && !o.gone)).toBe(false);
    return { n, paid: t.coins() };
  };
  it('the last drink pays, whatever the size of the party', () => {
    for (const size of [1, 2, 3, 4]) expect(drinks(size)).toEqual({ n: size, paid: 12 });
  });
});

describe('Q20: Costly Victory (14851)', () => {
  it('cuts the total of these coin rewards, and not what was banked at once', () => {
    const go = (banked: boolean): number => {
      const t = scene('scn.greenmark-1', { size: 2, sec: CHIME }).clear();
      t.set((s) => { s.parties[0]!.coins = [{ n: 40, why: 'Wolf', banked: false, kind: 'cv' }, { n: 20, why: 'Token', banked, kind: 'loot' }]; });
      t.fell('boar', 'A1').use('A1', 'pelt').leave('A1');
      expect(t.end_!.grade).toBe('costly');
      const all = (t.end_!.detail as unknown as { accounts: { cut: number; lines: { n: number; kept: boolean; safe?: boolean }[] }[] }).accounts[0], cut = all.lines.filter((x) => x.kept && !x.safe).reduce((n, x) => n + x.n, 0);
      expect(all.cut).toBe(cut - Math.floor((cut * 3) / 4));
      return cut;
    };
    expect(go(false) - go(true)).toBe(20);
  });
});

describe('Q26: Goblin Ambush Signposts (11219)', () => {
  const at = (): Scene => scene('scn.greenmark-1', { size: 2, sec: POSTS, lvl: 1 }).clear(true), beasts = (t: Scene): number => t.s.units.filter((u) => u.key === 'mon.beastman' && u.at === 'in').length;
  it('a failed Check to read one springs it at once', () => {
    const t = at(); t.put('A1', 'signpost1').start('A1').dice([20, 1]).say('no'); t.free().act(t.way('signpost1', 'read'));
    const read = t.obj('signpost1').x!;
    expect(!!read.sprung).toBe(!read.read);
    expect(beasts(t) > 0).toBe(!read.read);
  });
});
