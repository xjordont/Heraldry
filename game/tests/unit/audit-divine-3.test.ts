// The independent audit of batch divine-3: the likeliest mistake of each entry. Every number is worked out from the text.
import { beforeAll, describe, expect, it } from 'vitest';
import { C, ready, table, type Table, type TableOpts, type Who } from '../kit.ts';
import { addCond, canReact } from '../../src/engine/unit.ts';
import { mods, sum } from '../../src/engine/query.ts';

const X = 'fx.audit-divine-3', FULL = `${X}.full`, PROOF = `${X}.proof`, SHADE = `${X}.shade`, DO = `${X}.do`;
beforeAll(async () => {
  await ready('divine-1', 'divine-2', 'divine-3', 'arcane-1', 'scroll-1');
  C.addRule(FULL, FULL, { name: 'Full', mods: [{ q: 'nrgMax', v: 30 }] });
  C.addRule(PROOF, PROOF, { name: 'Proof', mods: [{ q: 'immune', v: 'fire' }] });
  C.addRule(SHADE, SHADE, { name: 'Shade', mods: [{ q: 'hideAnywhere', v: 'cover' }] });
  const at = { t: 'unit', who: 'any', range: 24, los: false } as const;
  C.addRule(DO, DO, { name: 'Trials', acts: [
    { id: 'drain', name: 'Drain', cost: {}, target: [at], do: [{ op: 'lose', to: 'tgt', roll: '3' }] },
    { id: 'burn', name: 'Burn', cost: {}, target: [at], do: [{ op: 'damage', to: 'tgt', roll: '9', type: 'fire' }] },
    { id: 'tire', name: 'Tire', cost: {}, target: [at], do: [{ op: 'ap', to: 'tgt', n: -2 }] },
    { id: 'pull', name: 'Pull', cost: {}, target: [at], do: [{ op: 'pull', to: 'tgt', d: 3 }] },
    { id: 'shove', name: 'Shove', cost: {}, target: [at], do: [{ op: 'push', to: 'tgt', d: 2 }] },
    { id: 'goad', name: 'Goad', cost: {}, target: [at], do: [{ op: 'attack', who: 'tgt', at: 'self', free: true }] },
  ] });
});
const id = (s: string): string => (s.includes('.') ? s : `pow.divine.${s}`), cast = (s: string): string => `power:${id(s)}`, trial = (s: string): string => `ability:${DO}#act.${s}`;
/** Level 10, so that no Monster is of a higher Level (5288). */
const priest = (s: string | string[], x: Partial<Who> = {}, spi = 2): Who => ({ plain: [0, 0, 0, spi], ap: 9, nrg: 30, luck: 0, hp: 60, lvl: 10, ...x, rules: [FULL, DO, ...(x.rules ?? [])], rec: { powers: [s].flat().map(id), ...x.rec } });
const foe = (x: Partial<Who> = {}): Who => ({ plain: [0, 0, 0, 0], side: 1, hp: 60, luck: 0, ...x });
const pal = (x: Partial<Who> = {}): Who => foe({ side: 0, ...x });
const swing = (x: Partial<Who> = {}, ...items: string[]): Who => ({ plain: [3, 0, 0, 0], ap: 9, hp: 60, luck: 0, ...x, rules: [DO, ...(x.rules ?? [])], rec: { items: (items.length ? items : ['wpn.longsword']).map((e, i, l) => ({ e, q: 1, ...(l.length > 1 ? { slot: i ? 'off' as const : 'main' as const } : {}) })) } });
const put = (rows: string[], who: Record<string, Who>, x: Partial<TableOpts> = {}): Table => table({ rows, who, ...x }).set((s) => { for (const u of s.units) delete u.x?.martial; });
const lost = (t: Table, who: string, from = 60): number => from - t.u(who).hp;
const hurt = (t: Table, who: string): number => t.u(who).hpMax - t.u(who).hp;
const conds = (t: Table, who: string): string[] => t.u(who).cond.map((c) => c.c);
const set = (t: Table, who: string, f: Record<string, unknown>): Table => t.set((s) => { Object.assign(s.units[t.id(who)], f); });
const boss = (t: Table, who: string): Table => t.set((s) => { s.units[t.id(who)].mon!.boss = true; });
const OK: [number, number] = [20, 15], NAT: [number, number] = [20, 20];
const n = (k: number, d: number, r: number): [number, number][] => Array.from({ length: k }, () => [d, r]);
const rolled = (t: Table, who: string): boolean[] => t.evs('damage.roll').filter((e) => e.u === t.id(who)).map((e) => (e.dis as unknown[]).length > 0);

describe('audit of divine Tier 3', () => {
  it('pow.divine.divine-wrath (6209): a Critical Cast adds one d8 to the shared roll, and a wall shelters', () => {
    const t = put(['A.B#C'], { A: priest('divine-wrath'), B: foe(), C: foe() }).start('A').dice(NAT, ...n(5, 8, 2)).act(cast('divine-wrath'), { at: [2, 0] });
    expect([lost(t, 'B'), lost(t, 'C'), t.left]).toEqual([12, 0, 0]);
  });
  it('pow.divine.heavens-spear (6215): it stops at Blocking Terrain, and reaches 24" and no farther', () => {
    const w = put(['AB#C'], { A: priest('heavens-spear'), B: foe(), C: foe() }).start('A').dice(OK, ...n(5, 6, 1)).act(cast('heavens-spear'), { dir: 1 } as never);
    expect([lost(w, 'B'), lost(w, 'C')]).toEqual([7, 0]);
    const t = put([`A${'.'.repeat(23)}BC`], { A: priest('heavens-spear'), B: foe(), C: foe() }).start('A').dice(OK, ...n(5, 6, 1)).act(cast('heavens-spear'), { dir: 1 } as never);
    expect([lost(t, 'B'), lost(t, 'C')]).toEqual([7, 0]);
  });
  const guard = (c: [number, number]): Table => put(['A........BC', '...........'], { A: priest('spirit-guardians'), B: foe({ ap: 9 }), C: foe({ ap: 9 }) }).start('A').dice(c).act(cast('spirit-guardians'));
  it('pow.divine.spirit-guardians (6221): being Pulled in counts as entering, and not a second time at the start of their activation', () => {
    const t = guard(OK).dice([6, 1], [6, 2]).act(trial('pull'), 'B');
    expect([lost(t, 'B'), t.left]).toEqual([5, 0]);
    t.end().start('B');
    expect(lost(t, 'B')).toBe(5);
  });
  it('pow.divine.spirit-guardians (6221, 5324): the die of a Critical Cast joins the first of its damage rolls, and no other', () => {
    const t = guard(NAT).dice(...n(3, 6, 1)).act(trial('pull'), 'B');
    expect([lost(t, 'B'), t.left]).toEqual([5, 0]);
    t.dice(...n(2, 6, 1)).act(trial('pull'), 'C').end();
    t.start('C').move(5, 1);
    expect([lost(t, 'C'), t.left]).toEqual([4, 0]);
  });
  it('pow.divine.spirit-guardians (6221, 500): the Auras of two casters hurt the same enemy once in the round', () => {
    const t = put(['AD.......B'], { A: priest('spirit-guardians'), D: priest('spirit-guardians'), B: foe({ ap: 9 }) }).start('A').dice(OK).act(cast('spirit-guardians')).end().start('D').dice(OK).act(cast('spirit-guardians')).end().start('B');
    t.dice([6, 1], [6, 1]).move(5, 0);
    expect([lost(t, 'B'), t.left]).toEqual([4, 0]);
  });
  const two = (a: [number, number], d: [number, number], spi: [number, number]): Table =>
    put(['A.........C', '.........B.', 'D..........'], { A: priest('spirit-guardians', {}, spi[0]), D: priest('spirit-guardians', {}, spi[1]), B: foe({ ap: 9 }), C: foe({ ap: 9 }) }).start('A').dice(a).act(cast('spirit-guardians')).end().start('D').dice(d).act(cast('spirit-guardians')).end();
  it('pow.divine.spirit-guardians (6221, 5324): the die joins the damage at the start of an activation too, and it is a base die, which explodes (5332)', () => {
    const t = put(['A.....BC'], { A: priest('spirit-guardians'), B: foe({ ap: 9 }), C: foe({ ap: 9 }) }).start('A').dice(NAT).act(cast('spirit-guardians')).end();
    t.start('C');
    expect(lost(t, 'C')).toBe(0);
    t.end().dice([6, 1], [6, 1], [6, 6], [6, 3]).start('B');
    expect([lost(t, 'B'), t.left]).toEqual([1 + 1 + 6 + 3 + 2, 0]);
  });
  it('pow.divine.spirit-guardians (6221, 500): of two Auras entered at once the stronger one counts, whichever was laid first', () => {
    for (const spi of [[1, 4], [4, 1]] as [number, number][]) {
      const t = two(OK, OK, spi).start('B').dice(...n(2, 6, 1)).move(5, 1);
      expect([lost(t, 'B'), t.left]).toEqual([2 + 4, 0]);
    }
  });
  it('pow.divine.spirit-guardians (6221, 500, 5324): of two equal Auras the Critical Cast counts, and one that hurts nobody keeps its die', () => {
    for (const [a, d] of [[NAT, OK], [OK, NAT]]) {
      const t = two(a, d, [2, 2]).start('B').dice(...n(3, 6, 1)).move(5, 1).end();
      expect([lost(t, 'B'), t.left]).toEqual([3 + 2, 0]);
      t.start('C').dice(...n(2, 6, 1)).move(5, 0);
      expect([lost(t, 'C'), t.left]).toEqual([2 + 2, 0]);
    }
    // 3d6 + 0 is 10 on average, and 2d6 + 5 is 12. The stronger one hurts B, and the die waits for C, whom only that Aura reaches.
    const t = put(['D.A...B.C'], { A: priest('spirit-guardians', {}, 0), D: priest('spirit-guardians', {}, 5), B: foe(), C: foe() }).start('A').dice(NAT).act(cast('spirit-guardians')).end().start('D').dice(OK).act(cast('spirit-guardians')).end();
    t.dice(...n(2, 6, 1)).start('B').end();
    t.dice(...n(3, 6, 1)).start('C');
    expect([lost(t, 'B'), lost(t, 'C'), t.left]).toEqual([2 + 5, 3, 0]);
  });
  it('pow.divine.spirit-guardians (6221, 5324): the die is kept while nobody is hurt, and is gone with the round', () => {
    const t = guard(NAT).end().start('B').end().round().start('B').move(5, 0);
    expect([lost(t, 'B'), t.left]).toEqual([0, 0]);
    t.end().start('A').dice(OK).act(cast('spirit-guardians')).end().dice([6, 1], [6, 2]).start('B');
    expect([lost(t, 'B'), t.left]).toEqual([1 + 2 + 2, 0]);
  });
  it('pow.divine.mass-heal (6227): a Critical Cast restores 1d6 more to one of them, and an ally at 0 HP is healed too', () => {
    const t = put(['ABC'], { A: priest('mass-heal'), B: pal(), C: pal() });
    set(t, 'B', { hp: 0 }); set(t, 'C', { hp: 5 });
    t.start('A').dice(NAT, [6, 4], [8, 2], [8, 3]).act(cast('mass-heal'), ['B', 'C']);
    expect([t.u('B').hp + t.u('C').hp, t.left]).toEqual([7 + 5 + 7 + 4, 0]);
  });
  const down = (rows: string[], who: Record<string, Who> = {}): Table => {
    const t = put(rows, { A: priest('resurrection-light'), B: pal(), ...who });
    return set(t, 'B', { hp: 0, wounds: 1 }).run((g) => { addCond(g, g.s.units[t.id('B')], 'knockedOut', {}); addCond(g, g.s.units[t.id('B')], 'prone', {}); }).start('A');
  };
  it('pow.divine.resurrection-light (6233): the Shift is 2" at most, and never next to an enemy', () => {
    const t = down(['AB....C', '.......'], { C: foe() });
    t.stop = true;
    t.dice(OK).act(cast('resurrection-light'), 'B');
    const go = (...x: number[]): string => { try { t.decide({ n: t.ask!.n, act: { k: 'shift', path: x.map((q) => [q, 'w']) } } as never); return 'ok'; } catch { return 'no'; } };
    expect(go(2, 3, 4)).toBe('no');
    expect([go(2, 3), t.u('B').sq, t.u('B').ap]).toEqual(['ok', 3, t.u('B').ap]);
    const near = down(['AB..C', '.....'], { C: foe() });
    near.stop = true;
    near.dice(OK).act(cast('resurrection-light'), 'B');
    let ok = true;
    try { near.decide({ n: near.ask!.n, act: { k: 'shift', path: [[2, 'w'], [3, 'w']] } } as never); } catch { ok = false; }
    expect(ok).toBe(false);
  });
  it('pow.divine.resurrection-light (6233, R-203): a Critical Cast restores 1d6 more, and an enemy at 0 HP is no target', () => {
    const t = down(['AB'], {}).dice(NAT, [6, 4]).act(cast('resurrection-light'), 'B');
    expect([t.u('B').hp, t.u('B').wounds, t.left]).toEqual([5, 1, 0]);
    const f = put(['AB'], { A: priest('resurrection-light'), B: foe() });
    expect(set(f, 'B', { hp: 0 }).start('A').no(cast('resurrection-light'), 'B')).not.toBeNull();
  });
  it('pow.divine.judgement-of-chains (6239): a Monster fails without a roll, and a Boss suffers the damage but is not Immobilized', () => {
    const go = (b: boolean): Table => { const t = put(['A...B'], { A: priest('judgement-of-chains'), B: { m: 'mon.gorebeak-bear' } }); if (b) boss(t, 'B'); return t.start('A').dice(OK, ...n(4, 8, 2)).act(cast('judgement-of-chains'), 'B'); };
    const t = go(false), b = go(true);
    expect([hurt(t, 'B'), conds(t, 'B'), t.left]).toEqual([10, ['immobilized'], 0]);
    expect([hurt(b, 'B'), conds(b, 'B'), b.u('B').mon!.shaken]).toEqual([10, [], true]);
  });
  it('pow.divine.purifying-inferno (6245): allies in the square are untouched, and a Monster has no Disadvantage from it', () => {
    const t = put(['A...BC.'], { A: priest('purifying-inferno'), B: pal({ ap: 3 }), C: { m: 'mon.gorebeak-bear' } }).start('A').dice(OK, ...n(4, 4, 1)).act(cast('purifying-inferno'), { at: [4, 0] });
    expect([lost(t, 'B'), t.u('B').ap, hurt(t, 'C')]).toEqual([0, 3, 6]);
    t.free().end().start('C');
    const l = rolled(t, 'C');
    expect([l.length > 0, l.some(Boolean)]).toEqual([true, false]);
  });
  it('pow.divine.holy-cathedra (6251): a Critical Cast raises one of its two bonuses by 1, not both, and enemies gain nothing', () => {
    const t = put(['ABC..'], { A: priest('holy-cathedra'), B: pal({ rules: [DO] }), C: foe({ rules: [DO] }) }).start('A').say('critPlus').dice(NAT).act(cast('holy-cathedra'), { at: [2, 0] });
    expect(mods(t.s, 'av', t.id('C'))).toHaveLength(0);
    expect(mods(t.s, 'av', t.id('B'))).toHaveLength(1);
    expect(mods(t.s, 'check', t.id('B'))).toHaveLength(1);
    expect(sum(t.s, 'av', t.id('B')) + sum(t.s, 'check', t.id('B'))).toBe(2 + 2 + 1);
  });
  it('pow.divine.miraculous-intercession (6257): not when another Reaction has modified the attack against the ally', () => {
    const t = put(['CBA'], { A: priest('miraculous-intercession'), B: swing({ plain: [0, 0, 0, 0] }), C: swing({ side: 1 }) });
    set(t, 'B', { hp: 3 }).start('C').say('react.dodge').dice([10, 8], [20, 2], [20, 2]).act('attack:0', 'B');
    // One question holds both Reactions, and whoever takes the one has no other against this attack.
    const l = t.asked.map((q) => JSON.stringify((q as { options?: unknown }).options ?? [])).filter((q) => /Dodge/.test(q) || /Miraculous/.test(q));
    expect([t.u('B').hp, t.u('B').ap, t.u('A').nrg, l.length, /Dodge.*Miraculous|Miraculous.*Dodge/.test(l[0] ?? '')]).toEqual([0, 8, 30, 1, l.length > 0]);
  });
  it('pow.divine.miraculous-intercession (6257): an area will do, and a failed Casting Check spends the cost and saves nobody', () => {
    const go = (nat: number): Table => {
      const t = put(['C...B.A'], { A: priest('miraculous-intercession'), B: pal(), C: priest('radiant-burst', { side: 1 }) });
      return set(t, 'B', { hp: 3 }).start('C').say('Miraculous Intercession').dice(OK, [4, 2], [4, 1], [20, nat], ...(nat < 10 ? [[20, 2] as [number, number]] : [])).act(cast('radiant-burst'), { at: [3, 0] });
    };
    const t = go(15), f = go(4);
    expect([t.u('B').hp, t.u('B').thp, t.u('A').nrg]).toEqual([1, 12, 24]);
    expect([f.u('B').hp, f.u('A').ap, f.u('A').nrg]).toEqual([0, 7, 24]);
  });
  it('pow.divine.miraculous-intercession (6257): HP loss counts, as the trigger names no damage', () => {
    const t = put(['CBA'], { A: priest('miraculous-intercession'), B: pal(), C: swing({ side: 1 }) });
    set(t, 'B', { hp: 2 }).start('C').say('Miraculous Intercession').dice(OK).act(trial('drain'), 'B');
    expect([t.u('B').hp, t.u('B').thp, t.u('A').nrg]).toEqual([1, 12, 24]);
  });
  it('pow.divine.atonement (6263): a failed Check that is no Casting Check, and not the natural 20 of an ally', () => {
    const t = put(['AB...'], { A: priest(['atonement']), B: foe() }).start('A').say('Atonement').dice([20, 5], [20, 5], OK, [20, 18], [20, 18]).act('push', 'B');
    expect([t.u('A').nrg, t.u('A').ap, t.u('B').sq, t.left]).toEqual([27, 6, 3, 0]);
    const u = put(['A.B'], { A: priest('mass-heal', { side: 1 }), B: priest('atonement', { side: 1 }) });
    set(u, 'B', { hp: 5 }).start('A').say('Atonement').dice(NAT, [6, 1], [8, 1], [8, 1]).act(cast('mass-heal'), ['B']);
    expect([u.u('B').nrg, u.left]).toEqual([30, 0]);
  });
  it('pow.divine.atonement (6263): the natural 20 of an enemy who Pushes you is rerolled', () => {
    const t = put(['AB....'], { A: swing(), B: priest('atonement', { side: 1 }) }).start('A').say('Atonement').dice(NAT, NAT, OK, [20, 2], [20, 2]).act('push', 'B');
    expect([t.u('B').sq, t.u('B').ap, t.u('B').nrg]).toEqual([1, 7, 27]);
  });
  const goaded = (p: string, dice: [number, number][], sel: unknown, b: boolean, m: string): Table => {
    const t = put(['AB...', '.....'], { A: priest(p), B: { m } });
    if (b) boss(t, 'B');
    t.start('A').dice(OK, ...dice).act(cast(p), sel as never).free();
    expect([mods(t.s, 'noAiSteps', t.id('B')).length, rolled(t, 'B')]).toEqual([1, []]);
    return t.act(trial('goad'), 'B');
  };
  it('pow.divine.sunburst (6269): the first attack spends the Disadvantage alone, and the AI Steps stay barred until the end of their next activation', () => {
    const t = goaded('sunburst', n(4, 4, 1), { at: [2, 0] }, false, 'mon.gorebeak-bear');
    expect([rolled(t, 'B'), mods(t.s, 'noAiSteps', t.id('B')).length]).toEqual([[true], 1]);
    t.act(trial('goad'), 'B');
    expect(rolled(t, 'B')).toEqual([true, false]);
    t.end().start('B');
    expect(mods(t.s, 'noAiSteps', t.id('B'))).toHaveLength(0);
  });
  it('pow.divine.banish-the-profane (6275): a Boss who attacks out of turn still has no AI Step in their next activation', () => {
    const t = goaded('banish-the-profane', [], 'B', true, 'mon.undead-warrior');
    expect([rolled(t, 'B'), mods(t.s, 'noAiSteps', t.id('B')).length]).toEqual([[true], 1]);
  });
  it('pow.divine.banish-the-profane (6275): while away they are no target, keep their effects, and return beside a space that is taken', () => {
    const t = put(['A..B.', '.....'], { A: priest(['banish-the-profane', 'searing-lance']), B: { m: 'mon.undead-warrior' } });
    t.run((g) => { addCond(g, g.s.units[t.id('B')], 'burning', {}); }).start('A').dice(OK).act(cast('banish-the-profane'), 'B');
    expect(t.no(cast('searing-lance'), 'B')).not.toBeNull();
    expect(conds(t, 'B')).toContain('burning');
    t.free().move(3, 0).end().round();
    const [w, q] = [t.s.map.w, t.u('B').sq];
    expect(t.u('B').at).toBe('in');
    expect([Math.abs((q % w) - 3) <= 1, Math.floor(q / w) <= 1, q !== 3]).toEqual([true, true, true]);
  });
  it('pow.divine.radiant-dominion (6281): a Prayer that is a Reaction costs 1 less AP too, and healing gains nothing', () => {
    const t = put(['A...B'], { A: priest(['radiant-dominion', 'atonement', 'mass-heal', 'searing-lance'], {}, 0), B: foe() }).start('A').say('Atonement').dice(OK).act(cast('radiant-dominion'));
    expect(t.u('A').ap).toBe(7);
    t.dice([20, 3], OK, OK, ...n(3, 6, 1), [6, 2]).act(cast('searing-lance'), 'B');
    expect([t.u('A').ap, lost(t, 'B'), t.left]).toEqual([7 - 1 - 1, 5, 0]);
  });
  it('pow.divine.unbreakable-vow (6286): no Pull, no Push, no AP taken, but the ally still pays for what they do', () => {
    const t = put(['A....B.C'], { A: priest('unbreakable-vow'), B: swing({ ap: 4 }), C: swing({ side: 1 }) }).start('A');
    expect(t.no(cast('unbreakable-vow'), 'A')).not.toBeNull();
    t.dice(OK).act(cast('unbreakable-vow'), 'B').end().start('C').act(trial('pull'), 'B').act(trial('shove'), 'B').act(trial('tire'), 'B');
    expect([t.u('B').sq, t.u('B').ap]).toEqual([5, 4]);
    t.end().start('B', { ap: 4 });
    const was = t.u('B').ap;
    t.shift(4, 0);
    expect(t.u('B').ap).toBe(was - 1);
  });
  it('pow.divine.seraphic-strike (6292): a space diagonal to the target is within 1" (2.6, owner), one farther off is not, and the space of another is taken', () => {
    const t = put(['A.....C.', '.......B', '........'], { A: priest('seraphic-strike'), B: foe(), C: foe() }).start('A');
    expect([t.no(cast('seraphic-strike'), 'B', [6, 0]) !== null, t.no(cast('seraphic-strike'), 'B', [6, 2]) !== null, t.no(cast('seraphic-strike'), 'B', [5, 1]) !== null, t.no(cast('seraphic-strike'), 'B', [6, 1])]).toEqual([true, false, true, null]);
  });
  it('pow.divine.edict-of-silence (6298): a Reaction Power is silenced too, and who walks out may cast', () => {
    const go = (edict: boolean): Table => {
      const t = put(['AB......'], { A: priest(['edict-of-silence', 'divine-smite']), B: priest(['rebuke-the-profane', 'sacred-flame'], { side: 1 }) }).start('A').free();
      if (edict) t.dice(OK).act(cast('edict-of-silence'), { at: [1, 0] }).free();
      return t.say('Rebuke the Profane').act(cast('divine-smite'));
    };
    expect(go(false).u('B').nrg).toBe(23);
    const t = go(true);
    expect(t.u('B').nrg).toBe(30);
    t.end().start('B');
    expect(t.no(cast('sacred-flame'), 'A')).not.toBeNull();
    expect(t.move(6, 0).no(cast('sacred-flame'), 'A')).toBeNull();
  });
  it('pow.divine.hammer-of-dawn (6304): a Critical Cast adds one d6 against a Monster, and no more', () => {
    const t = put(['A...B'], { A: priest('hammer-of-dawn'), B: { m: 'mon.gorebeak-bear' } }).start('A').dice(NAT, ...n(8, 6, 1)).act(cast('hammer-of-dawn'), 'B');
    expect([hurt(t, 'B'), t.left]).toEqual([10, 0]);
  });
  it('pow.divine.angelic-bulwark (6310): AV stops no fire, and the +1 of a Critical Cast makes it 4', () => {
    const t = put(['CAB'], { A: pal(), B: swing({ side: 1 }), C: priest('angelic-bulwark') }).start('C').say('critPlus').dice(NAT).act(cast('angelic-bulwark'), ['A']).end().start('B');
    t.act(trial('burn'), 'A');
    expect([t.u('A').thp, lost(t, 'A')]).toEqual([0, 1]);
    t.dice([10, 8]).act('attack:0', 'A');
    expect(lost(t, 'A')).toBe(1 + 11 - 4);
  });
  it('pow.divine.chains-of-mercy (6316): the caster is no ally, a Monster fails without a roll, and a Critical Cast heals 1d6 more', () => {
    const t = put(['ABC..'], { A: priest('chains-of-mercy'), B: { m: 'mon.undead-warrior' }, C: pal() });
    set(t, 'A', { hp: 10 }); set(t, 'C', { hp: 10 });
    t.start('A').dice(NAT, [6, 4], [6, 2]).act(cast('chains-of-mercy'), { at: [1, 0] });
    expect([t.u('A').hp, t.u('C').hp, conds(t, 'B'), t.left]).toEqual([10, 10 + 6 + 2, ['immobilized'], 0]);
  });
  it('pow.divine.final-verdict (6322): a Monster below half suffers what 9.1 says for lost AP, and one above half does not', () => {
    const go = (hp: number): boolean => { const t = put(['A...B'], { A: priest('final-verdict'), B: { m: 'mon.gorebeak-bear' } }); set(t, 'B', { hp }).start('A').dice(OK, ...n(4, 8, 2)).act(cast('final-verdict'), 'B'); return !!t.u('B').mon!.shaken; };
    // Max HP 38 and 10 damage: 28 leaves 18, and 29 leaves 19, which is half.
    expect([go(28), go(29)]).toEqual([true, false]);
  });
});

describe('sweep 2: Spirit Guardians', () => {
  it('sweep pow.divine.spirit-guardians (6225): a Large enemy with its near edge at exactly 6" starts in the Aura, one at 7" suffers when it comes, and each once', () => {
    for (const gap of [6, 7]) {
      const row = `A${'.'.repeat(gap - 1)}WW`, t = put([row, row.replace('A', '.')], { A: priest('spirit-guardians'), W: { m: 'mon.ogre' } }).start('A').dice(OK).act(cast('spirit-guardians')).free().end();
      const holy = (): number => t.evs('damage').filter((e) => e.u === t.id('W') && e.type === 'holy').length;
      expect(holy()).toBe(0);
      t.start('W'); expect(holy(), String(gap)).toBe(1);
      const k = t.last.map((e) => e.t), walked = k.indexOf('move.start'), hurt = k.indexOf('damage');
      expect(gap === 6 ? hurt < walked : hurt > walked, String(gap)).toBe(true);
    }
  });
});
