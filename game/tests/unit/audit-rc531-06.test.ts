// RC531 audit, job 06: the changed clauses of class-5, scroll-3, poison-2, and rules-3 entries.
// Every expected result is worked out by hand from source/Heraldry_RC531.md. Numbers in names are its lines.
import { beforeAll, describe, expect, it } from 'vitest';
import { C, ready, table, type Table, type Who } from '../kit.ts';
import { addCond, attach } from '../../src/engine/unit.ts';
import { addObj } from '../../src/scenarios/objects.ts';
import type { RuleSpec } from '../../src/engine/types.ts';

beforeAll(async () => {
  await ready('class-5', 'scroll-3', 'poison-2', 'divine-1');
  // A plain Power under a printed id, so that its Tier, Tradition, and cost come from the book.
  for (const [id, type] of [[TWIN, 'psychic'], [ARC, 'arcane']]) { C.powers.delete(id); C.addPower(id, { id, target: [{ t: 'unit', who: 'any', range: 24 }], do: [{ op: 'damage', to: 't0', roll: '1d6', type }] } as never); }
});

const ID = 'fx.rc531-06.';
const rule = (name: string, spec: RuleSpec, id = ID + name): string => { if (!C.rules.has(id)) C.addRule(id, id, { name, ...spec }); return id; };
const TWIN = 'pow.psychic.lapse', ARC = 'pow.arcane.arcane-bolt';
const PSY = (n: string): string => `tal.psion.${n}`, TRK = (n: string): string => `tal.trickster.${n}`;
const pc = (cls: string, talents: string[], o: Partial<Who> = {}, powers: string[] = [], plain: [number, number, number, number] = [0, 0, 3, 0], items: { e: string; q: number; qual?: string[] }[] = []): Who =>
  ({ plain, nrg: 9, ...o, rec: { cls, lvl: 9, talents, powers, items, ...o.rec } });
const other = (o: Partial<Who> = {}): Who => ({ plain: [0, 0, 0, 0], side: 1, ...o });
const asked = (t: Table, word: string): number => t.asked.filter((q) => JSON.stringify(q).includes(word)).length;
const where = (t: Table, who: string): [number, number] => [t.u(who).sq % t.s.map.w, Math.floor(t.u(who).sq / t.s.map.w)];
const cnd = (t: Table, who: string, c: string): boolean => t.u(who).cond.some((x) => x.c === c);
/** At the start of each enemy's activation, the holder casts this Power for 0 AP and 0 NRG: a Power outside their own activation. */
const spark = (p: string): string => rule(`spark-${p}`, { on: [{ at: 'actStart', who: 'enemy', do: [{ op: 'cast', p: `'${p}'`, ap: 0, nrg: 0 }] }] } as never);

describe('class-5: "once during each of your activations"', () => {
  it('tal.psion.psychic-echo (3138): not in the activation of an enemy, and there in their own', () => {
    const go = (own: boolean): number => {
      const t = table({ rows: ['P.A.....', '..B.....'], who: { P: pc('cls.psion', [PSY('psychic-echo')], { rules: [spark(TWIN)] }, [TWIN]), A: other({ hp: 20, ap: own ? 0 : 3 }), B: other({ hp: 20, ap: 0 }) } });
      // 1d20 15 + INT 3 casts. 1d6 = 2 to A. Echo, when it comes: 1d6 3 + INT 3 = 6 to B.
      if (own) t.dice([20, 15], [6, 2], [6, 3]).say('A', 'B').start('P').act(`power:${TWIN}`, 'A');
      else t.dice([20, 15], [6, 2]).say('A').start('A');
      expect(t.left).toBe(0);
      return 20 - t.u('B').hp;
    };
    expect([go(false), go(true)]).toEqual([0, 6]);
  });
  it('tal.psion.mindquake (3147) and tal.psion.psychic-overload (3145): neither is offered for a Psychic Ability in the activation of an enemy', () => {
    const t = table({ rows: ['P.A.....'], who: { P: pc('cls.psion', [PSY('mindquake'), PSY('psychic-overload')], { rules: [spark(TWIN)] }, [TWIN]), A: other({ hp: 20 }) } });
    t.dice([20, 15], [6, 2]).say('A').start('A');
    expect([20 - t.u('A').hp, asked(t, 'Mindquake'), asked(t, 'Psychic Overload'), t.u('P').nrg, t.left]).toEqual([2, 0, 0, 9, 0]);
  });
  it('tal.trickster.hexed-blade (3180): not on a Reflex Attack in the activation of an enemy', () => {
    const t = table({ rows: ['PE......'], who: { P: pc('cls.trickster', [TRK('hexed-blade')], { ap: 3 }, [], [0, 3, 2, 0], [{ e: 'wpn.dagger', q: 1 }]), E: other({ hp: 20, ap: 3 }) } });
    t.say('react.reflex').start('E').free().move(4, 0);
    // The dagger's damage alone, with no arcane 3 and no Silence.
    const arcane = (t.evs('damage') as unknown as { type?: string; types?: string[] }[]).filter((e) => JSON.stringify(e).includes('arcane')).length;
    expect([t.evs('attack').length, asked(t, 'Hexed Blade'), arcane, cnd(t, 'E', 'silenced')]).toEqual([1, 0, 0, false]);
  });
  it('tal.wizard.dimensional-step (3096), tal.psion.thoughtstep (3134), tal.psion.kinetic-push (3132), tal.psion.ego-lash (3139): one use in an activation, and one again in the next of their own', () => {
    const acts: [string, string, string, unknown[], unknown[]][] = [
      ['cls.wizard', 'tal.wizard.dimensional-step', 'blink', [[0, 2]], [[1, 2]]], ['cls.psion', PSY('thoughtstep'), 'blink', [[0, 2]], [[1, 2]]],
      ['cls.psion', PSY('kinetic-push'), 'push', ['E'], ['E']], ['cls.psion', PSY('ego-lash'), 'lash', ['E'], ['E']],
    ];
    for (const [cls, tal, id, on, again] of acts) {
      const t = table({ rows: ['P..E........', '............', '............'], who: { P: pc(cls, [tal], { ap: 9 }), E: other({ hp: 60 }) } }).free().start('P');
      const b = `ability:${tal}#act.${id}`;
      t.act(b, ...(on as never[]));
      expect(t.no(b, ...(again as never[])), tal).toBeTruthy();
      t.end().round().start('P');
      expect(t.no(b, ...(again as never[])), tal).toBeNull();
    }
  });
});

describe('class-5: other changed clauses', () => {
  it('tal.psion.ego-lash (3139): the Slide of 2" goes in any direction, toward the Psion too', () => {
    const t = table({ rows: ['P...E...', '........'], who: { P: pc('cls.psion', [PSY('ego-lash')]), E: other() } });
    t.start('P').say('West, 2"').dice([20, 2]).act(`ability:${PSY('ego-lash')}#act.lash`, 'E');
    expect([cnd(t, 'E', 'prone'), where(t, 'E')]).toEqual([true, [2, 0]]);
  });
  it('tal.trickster.smoke-and-mirrors (3172): Hidden without taking the Shift, where the conditions of 4.3.2 are met', () => {
    // A casts behind a wall that hides them from E: the Shift is not needed to become Hidden.
    const t = table({ rows: ['P#..E...', '.C......'], who: { P: pc('cls.trickster', [TRK('smoke-and-mirrors')], {}, [ARC], [0, 3, 2, 0]), C: { plain: [0, 0, 0, 0], hp: 20 }, E: other({ ap: 0, hp: 20 }) } });
    t.stop = true;
    t.start('P').dice([20, 15], [6, 1]).act(`power:${ARC}`, 'C');
    for (let n = 0; n < 4 && t.ask && t.ask.domain !== 'act' && t.ask.ctx?.mode !== 'shift'; n++) {
      const o = t.ask.options.find((x) => x.label.includes('Smoke and Mirrors')) ?? t.ask.options.find((x) => x.id === 'no') ?? t.ask.options[0];
      t.answer(o.id);
    }
    expect(t.ask?.ctx).toMatchObject({ mode: 'shift' });
    // "Stay": the Shift is declined.
    t.answer('no');
    expect([where(t, 'P'), cnd(t, 'P', 'hidden')]).toEqual([[0, 0], true]);
  });
});

describe('scroll-3', () => {
  const S = (n: string, tier = 1): string => `scr.divine.t${tier}.scroll-of-${n}`;
  const OK: [number, number][] = [[20, 15], [20, 15]];
  const reader = (items: string[], x: Partial<Who> = {}): Who => ({ plain: [3, 3, 0, 2], ...x, rec: { items: items.map((e) => ({ e, q: 1 })) } });
  it('scr.divine.t1.scroll-of-create-water (4642): burning terrain within the 6" line is a fire, and once it is put out nobody burns there', () => {
    const fire = { x: { hazard: { roll: '1d6', type: 'fire' as const } } };
    const t = table({ rows: ['A..xx...x', '..B......'], who: { A: reader([S('create-water')]), B: other() }, feature: fire as never }).start('A');
    t.dice(...OK).act('item:0', {}, {}, {}, [3, 0]);
    expect([t.u('A').items[0]?.q ?? 0, t.evs('terrain').length]).toEqual([0, 1]);
    // Both squares of the piece are out, so a walk across them costs nothing.
    t.end().start('B').free().move(5, 0, [3, 0], [4, 0]);
    expect(where(t, 'B')).toEqual([5, 0]);
    expect(t.u('B').hp).toBe(t.u('B').hpMax);
    // Without the scroll the same walk burns.
    const u = table({ rows: ['A..xx...x', '..B......'], who: { A: reader([S('create-water')]), B: other() }, feature: fire as never }).free().start('B').move(5, 0, [3, 0], [4, 0]);
    expect(u.u('B').hp).toBeLessThan(u.u('B').hpMax);
  });
  it('scr.divine.t1.scroll-of-create-water (4642): burning terrain beyond 6", and ground that is Dangerous without fire, cannot be chosen', () => {
    const t = table({ rows: ['A.....d.xx', '...yy.....'], who: { A: reader([S('create-water')]) }, feature: { x: { hazard: { roll: '1d6', type: 'fire' } }, y: { hazard: { roll: '1d6', type: 'acid' } } } as never }).start('A');
    t.set((s) => { for (const q of [t.sq(3, 1), t.sq(4, 1)]) s.map.tags[q] |= 4; });
    expect(t.no('item:0', {}, {}, {}, [8, 0])).toBeTruthy();
    expect(t.no('item:0', {}, {}, {}, [3, 1])).toBeTruthy();
    expect(t.no('item:0', {}, {}, {}, [6, 0])).toBeTruthy();
  });
  it('scr.divine.t1.scroll-of-create-water (4642): a fire marker is a fire too', () => {
    const t = table({ rows: ['A...........'], who: { A: reader([S('create-water')]) } }).start('A');
    t.run((g) => { addObj(g, { at: t.sq(4, 0), kind: 'other', name: 'Fire', key: 'fire', x: { fire: 1, lit: 1 } }); });
    t.dice(...OK).act('item:0', {}, { o: [0] } as never);
    expect(t.s.objs[0].x?.fire).toBe(0);
  });
  it('scr.divine.t2.scroll-of-dispel-evil-and-good (4670): Frightened ends on every combatant chosen within 10", and only where its source is Undead, Fiend, or Cursed', () => {
    const t = table({ rows: ['A.CD.......U......F'], who: { A: reader([S('dispel-evil-and-good', 2)]), C: { plain: [0, 0, 0, 0] }, D: { plain: [0, 0, 0, 0] }, U: { m: 'mon.undead-warrior', side: 1 }, F: other() } }).start('A');
    t.run((g) => { for (const k of ['C', 'D']) addCond(g, g.s.units[t.id(k)], 'frightened', { by: t.id(k === 'C' ? 'U' : 'F') }); });
    t.dice(...OK).act('item:0', {}, { u: [t.id('C'), t.id('D')] } as never);
    expect([cnd(t, 'C', 'frightened'), cnd(t, 'D', 'frightened')]).toEqual([false, true]);
  });
});

describe('poison-2', () => {
  it('psn.t3.hexblood-distillate (4466): an effect that the target\'s enemy made never grants a bonus, so the potion\'s ends', () => {
    const gift = rule('gift', { mods: [{ q: 'dmg', v: 2 }] } as never);
    const t = table({ rows: ['.AB.....'], who: { A: { plain: [3, 0, 0, 0], ap: 9, rec: { items: [{ e: 'wpn.longsword', q: 1 }, { e: 'psn.t3.hexblood-distillate', q: 1 }] } }, B: other({ hp: 60, ap: 9, rec: { items: [{ e: 'pot.t2.potion-of-recklessness', q: 1 }] } }) } });
    t.start('B').act('item:0').end();
    t.run((g) => { attach(g, g.s.units[t.id('B')], gift, t.id('A'), { t: 'adventure' }); });
    const before = t.u('B').rules.map((r) => r.r);
    t.start('A').act('item:1', { o: [0] }).free().act('attack:0', 'B');
    const after = t.u('B').rules.map((r) => r.r);
    // One rule is gone, and it is not A's gift.
    expect([before.length - after.length, after.includes(gift)]).toEqual([1, true]);
  });
});

describe('rules-3', () => {
  const plain = (o: Partial<Who> = {}): Who => ({ plain: [0, 0, 0, 0], ...o });
  it('rule.3-3-1 (1102): a rule that ends an activation early does not skip its end effects', () => {
    const stop = rule('stop', { acts: [{ id: 'stop', name: 'Stop', cost: { ap: 1 }, do: [{ op: 'endAct', who: 'self' }] }], on: [{ at: 'actEnd', do: [{ op: 'note', text: 'rc531-06 end' }] }] } as never);
    const t = table({ rows: ['A....B'], who: { A: plain({ ap: 3, rules: [stop], cond: { bleeding: true }, hp: 10 }), B: other() } }).start('A').act(`ability:${stop}#act.stop`);
    const notes = (t.evs('note') as unknown as { text?: string }[]).filter((e) => e.text === 'rc531-06 end').length;
    // Bleeding takes its HP at the end of the activation, which comes all the same.
    expect([notes, t.u('A').hp < 10, t.u('A').ap]).toEqual([1, true, 2]);
  });
  it('rule.3-6 (1180): terrain, then weather, then hazards, then the scenario, whatever order they came in', () => {
    const say = (x: string) => ({ on: [{ at: 'roundEnd', do: [{ op: 'note', text: `rc531-06 ${x}` }] }] });
    const ground = rule('ground', say('terrain') as never, 'a6.ground'), sky = rule('sky', say('weather') as never, 'wea.rc531-06');
    const pit = rule('pit', { tags: ['dangerous'], ...say('hazard') } as never, 'a6.pit'), tale = rule('tale', say('scenario') as never, 'scn.rc531-06');
    const t = table({ rows: ['A....B'], who: { A: plain(), B: other() } }).set((s) => { for (const r of [tale, pit, sky, ground]) s.global.push({ r, id: s.nextId++, own: -1 }); }).round();
    const order = (t.evs('note') as unknown as { text?: string }[]).map((e) => e.text ?? '').filter((x) => x.startsWith('rc531-06 ')).slice(0, 4);
    expect(order).toEqual(['rc531-06 terrain', 'rc531-06 weather', 'rc531-06 hazard', 'rc531-06 scenario']);
  });
  it('rule.3-3 (1083): a Summon that a scroll creates activates as the Summon Power Standard directs, right after the reader\'s activation', () => {
    const t = table({ mode: 'pvpve', rows: ['A......B', '........'], who: { A: { plain: [3, 3, 0, 5], rec: { items: [{ e: 'scr.divine.t2.scroll-of-guardian-of-faith', q: 1 }] } }, B: other() } }).start('A');
    t.dice([20, 15], [20, 15]).say('1,0').act('item:0');
    const g = t.s.units.find((u) => u.kind === 'summon')!;
    expect(g).toBeTruthy();
    t.free().end();
    expect(t.ask).toMatchObject({ point: 'act', u: g.id });
  });
});
