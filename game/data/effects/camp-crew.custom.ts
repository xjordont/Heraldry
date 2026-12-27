// What Hirelings and Animal Companions need beyond the vocabulary: who commands whom, one bulky thing at a time, and an Arcane Spell without a Casting Check.
import { adj, C, hasCond, isAlly, mods, named, take, touch, view, zoneCells, type Ctx, type CustomFile, type ECtx, type G, type Obj, type Sq, type State, type Uid, type Unit } from '../../src/engine/custom.ts';
import { dropObj } from '../../src/engine/battle.ts';
import { probe } from '../../src/engine/cast.ts';
import { interactNo } from '../../src/engine/legal.ts';
import { takes } from '../../src/engine/object.ts';
import type { Choice } from '../../src/engine/types.ts';

/** One Hero of the campaign with the Hirelings under them, as src/campaign/crew.ts hands it over (15556). `n`: the SPI on the Hero sheet. */
interface Command { side: number; hero: string; n: number; v: string[] }
const commands = (s: State): Command[] => ((s.scen.carried as Record<string, unknown> | undefined)?.crew ?? []) as Command[];
/** 15560: the printed SPI, and nothing that an item or an effect adds. */
const spiOf = (s: State, u: Unit): number => commands(s).find((x) => u.key === `hero:${x.hero}`)?.n ?? u.ab?.[3] ?? 0;
/** The first way to pick this object up, if this combatant may use it now, whatever it costs. */
const takeAct = (s: State, u: Unit, o: Obj): string | undefined => o.acts?.find((h) => { const a = C.acts.get(h); return !!a && takes(a) && !interactNo(probe(s), u, o, h, true); });

/** The longest unbroken run in one of 8 directions among the Moves of this activation, in inches (R-03). A diagonal step is 1.5". */
function straight(s: State, u: Unit): number {
  const w = s.map.w, l = (u.x?.trail as Sq[] | undefined) ?? [];
  let best = 0, now = 0, way = '';
  for (let i = 1; i < l.length; i++) {
    if (l[i] < 0 || l[i - 1] < 0) { now = 0; way = ''; continue; }
    const dx = (l[i] % w) - (l[i - 1] % w), dy = Math.floor(l[i] / w) - Math.floor(l[i - 1] / w), d = `${Math.sign(dx)},${Math.sign(dy)}`, n = 2 * Math.max(Math.abs(dx), Math.abs(dy)) + Math.min(Math.abs(dx), Math.abs(dy));
    now = d === way ? now + n : n; way = d;
    best = Math.max(best, now);
  }
  return best / 2;
}

export default {
  ops: {
    /** Before Round 1: who commands whom in this adventure. */
    crewCommand(g: G, _f) {
      const s = g.s;
      g.pop();
      for (const x of commands(s)) {
        const h = s.units.find((u) => u.side === x.side && u.key === `hero:${x.hero}`);
        if (h) for (const id of x.v) { const u = s.units.find((y) => y.side === x.side && y.key === `hire:${id}`); if (u) (u.x ??= {}).own = h.id; }
      }
      touch(s);
    },
    /** 15639: another Hero takes over an Animal Companion, or it leaves. a: { spi }. The limits of 15545 are not checked again (15554). */
    crewHeir(g: G, f) {
      const s = g.s, c = f.v.c as Ctx, u = s.units[c.self], l = s.units.filter((h) => h.kind === 'hero' && h.at === 'in' && h.id !== u.x?.own && isAlly(s, u, h) && h.side === u.side && spiOf(s, h) >= Number(f.v.a.spi));
      if (u.at !== 'in') return g.pop();
      const give = (id: Uid): void => { (u.x ??= {}).own = id; touch(s); g.emit('note', { k: 'text', u: u.id, text: `${s.units[id].name} now commands ${u.name}.`, ent: 'rule.11-2-6.companion-control-and-replacement' }); g.pop(); };
      if (f.step === 1) return give(Number((take(f) as string[])[0]));
      if (!l.length) {
        g.pop();
        g.emit('note', { k: 'text', u: u.id, text: `Nobody can command ${u.name}, who leaves the battlefield.`, ent: 'rule.11-2-6.companion-control-and-replacement' });
        g.push('gone', { u: u.id, how: 'gone' });
        return;
      }
      if (l.length === 1) return give(l[0].id);
      f.step = 1;
      g.ask(u.side, 'pick', -1, `Who commands ${u.name} now?`, l.map((h): Choice => ({ id: String(h.id), label: h.name, u: h.id })), { ent: 'rule.11-2-6.companion-control-and-replacement' });
    },
    /** Picks up the object that was chosen, in the way that the object itself offers. The AP are paid already. */
    crewBear(g: G, f) {
      const c = f.v.c as Ctx, u = g.s.units[c.self], o = g.s.objs.find((x) => x.id === (c.sel?.[0]?.o as number[] | undefined)?.[0]), how = o && takeAct(g.s, u, o);
      g.pop();
      if (o && how) g.push('interact', { u: u.id, o: o.id, how, sel: [], free: 1 });
    },
    /** "One treasure chest, relic, or other bulky objective": what is one too many falls at once. */
    crewOne(g: G, f) {
      const u = g.s.units[(f.v.c as Ctx).self], o = u.carry.length > 1 ? g.s.objs.find((x) => x.id === u.carry[u.carry.length - 1]) : undefined;
      g.pop();
      if (o) dropObj(g, u, o);
    },
    /** Steady Shot: a ranged attack of this round has been resolved. */
    crewShot(g: G, f) { const u = g.s.units[(f.v.c as Ctx).self]; u.used['round:crew.shot'] = 1; touch(g.s); g.pop(); },
    /** Charge: the attack that follows the run has been resolved. */
    crewCharged(g: G, f) { const u = g.s.units[(f.v.c as Ctx).self]; u.used['act:crew.charge'] = 1; touch(g.s); g.pop(); },
    /** Ambush Predator: whom the companion has in LOS as its activation begins. */
    crewLook(g: G, f) { const s = g.s, u = s.units[(f.v.c as Ctx).self]; (u.x ??= {}).seen = s.units.filter((t) => t.id !== u.id && t.at === 'in' && view(s, u, t).ok).map((t) => t.id); touch(s); g.pop(); },
    /** Arcane Dart, once it is declared: from here on every rule meets a Tier 0 Arcane Spell, and those who answer the casting of a Power are asked. */
    crewSpell(g: G, f) {
      const c = f.v.c as Ctx, src = g.srcOpt(c.src);
      g.pop();
      if (!src) return;
      src.k = 'power'; src.tier = 0; src.trad = 'arcane';
      touch(g.s);
      g.push('window', { sid: src.id, w: 'cast' });
      g.fire('castDeclared', { u: src.by, src: src.id, tgt: src.tg[0], e: { tier: 0, trad: 'arcane', kind: src.ent } });
    },
    /** It has been cast, and there was no Casting Check that could be critical. */
    crewCast(g: G, f) { const src = g.srcOpt((f.v.c as Ctx).src); g.pop(); if (src) g.fire('castDone', { u: src.by, src: src.id, tgt: src.tg[0], e: { tier: 0, trad: 'arcane', kind: src.ent, harmful: 1, ok: 1, r: 0, n: Object.values(src.dealt).reduce((a, b) => a + b, 0) } }); },
  },
  fns: {
    /** Another ally of the attacker, on their feet, is adjacent to the target (R-144). */
    crewBeset: (c: ECtx) => { const u = c.s.units[c.self], t = c.s.units[c.tgt]; return !!t && c.s.units.some((x) => x.id !== u.id && x.id !== t.id && x.at === 'in' && x.hp > 0 && !x.still && isAlly(c.s, u, x) && adj(c.s, x, t)); },
    /** Inches of the longest straight run in this activation. */
    crewRun: (c: ECtx) => { const u = c.s.units[c.self]; return u.acting ? straight(c.s, u) : 0; },
    crewUnseen: (c: ECtx) => { const u = c.s.units[c.self]; return u.acting && c.tgt >= 0 && Array.isArray(u.x?.seen) && !(u.x!.seen as number[]).includes(c.tgt); },
    /** Is the object that is being chosen one to pick up, and an objective? */
    crewBulky: (c: ECtx) => { const o = c.s.objs[Number(c.names?.obj ?? -1)]; return !!o && !!takeAct(c.s, c.s.units[c.self], o); },
    /** Laden, and about to pick up another objective. Any other Interact is as for a Hero (15570). */
    crewLaden: (c: ECtx) => { const e = c.e as { obj?: number; how?: string } | undefined, a = e?.how === undefined ? undefined : C.acts.get(e.how); return c.s.units[c.self].carry.length > 0 && !!a && takes(a); },
    /** Nothing keeps this combatant from casting an Arcane Spell (as castNo in src/engine/cast.ts). */
    crewCasts: (c: ECtx) => {
      const s = c.s, u = s.units[c.self];
      return !hasCond(u, 'silenced') && !s.zones.some((z) => z.seal && zoneCells(s, z).includes(u.sq)) && !named(s, 'noPower', u.id, 'arcane', { e: { ent: 'hire.apprentice', tier: 0, trad: 'arcane', harmful: 1, scroll: 0 } })
        && !mods(s, 'noUse', u.id).some((m) => String(m.m.raw).split(' ').includes('power'));
    },
  },
} satisfies CustomFile;
