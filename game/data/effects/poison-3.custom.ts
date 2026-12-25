// What the vocabulary cannot say: every bonus on the target, also from an Aura or an area, and nothing that is none (4421, 4433), what else Oblivion Sap can end (4447),
// and an Injuries Roll that gives HP back although nothing may this round (4434, R-106), and Heroes who died of it (4434, 4440).
import { C, addCond, attach, detach, endCond, touch, type Ctx, type CustomFile, type ECtx, type G, type Uid } from '../../src/engine/custom.ts';
import { auraHas, burden, allied, type Entry } from '../../src/engine/query.ts';
import { inZone } from '../../src/engine/space.ts';
import { effects, madeBy } from '../../src/engine/spells.ts';
import { endZone } from '../../src/engine/unit.ts';
import type { CMod, CRule } from '../../src/engine/content.ts';
import type { Expiry, RuleInst, State, Unit } from '../../src/engine/types.ts';

const KINDS: ReadonlySet<string> = new Set(['power', 'potion', 'scroll', 'ability']);
const ongoing = (e: Expiry | undefined): boolean => !!e && e.t !== 'lasting' && e.t !== 'src' && e.t !== 'zone';
/** Keys that help whoever has them, when an enemy's effect brings them along with what harms (8525: +4 AV). */
const PLUS: ReadonlySet<string> = new Set(['av', 'ad', 'shieldAv', 'check', 'checkAdv', 'dodge', 'cast', 'castAdv', 'dmg', 'dmgAdv', 'bonusDice', 'baseDice', 'speed', 'str', 'dex', 'int', 'spi', 'hpMax', 'nrgMax', 'resist', 'immune', 'reduce', 'heal']);
/** The area of its own maker who says "allies" gives that maker nothing (461). */
const ALLIES = /ally\(own, self\)/;
/** Is this modifier a bonus to its holder? That nobody near can be Hidden or Invisible (4594) helps their enemies, and "0 - n" is a loss. */
const gives = (m: CMod, foe: boolean): boolean => !burden(m) && !(m.q === 'condImmune' && /^((hidden|invisible) ?)+$/.test(String(m.raw))) && !/^\s*0 -/.test(String(m.raw)) && (!foe || PLUS.has(m.q));
const all = (r: CRule): CMod[] => Object.values(r.mods).flat().filter((m): m is CMod => !!m);
/** Does its condition wait for an attack, a Power, or a Check? Then the bonus stands ready now, although no Source is at hand to ask about. */
const waits = (r: CRule, m: CMod): boolean => !!r.spec.mods?.some((x) => x.q === m.q && x.v === m.raw && /\b(atk\.|by\b|kind\b|ab\b|e\(|resists|about)/.test(x.if ?? ''));
/** Does this effect on the target give a bonus to the target? */
const boon = (s: State, t: Unit, i: RuleInst): boolean => {
  const r = C.rules.get(i.r), foe = i.own >= 0 && !allied(s, s.units[i.own], t);
  if (!r) return false;
  return all(r).some((m) => gives(m, foe)) || (!foe && (r.acts.length + r.reacts.length + r.on.length > 0
    || r.aura.some((a) => (a.who === 'allyOrSelf' || a.who === 'any') && all(a.rule).some((m) => gives(m, false)))));
};

export default {
  ops: {
    /** Ends every ongoing Power, potion, scroll, and Special Ability effect that gives the target a bonus now: what is on them, and the Auras and areas of their own side that reach them. */
    'poison3.strip'(g: G, f) {
      const c = f.v.c as Ctx, s = g.s, t = s.units[c.tgt], why = C.name(c.ent ?? '');
      const helps = (own: Uid, holder: Uid, v: Record<string, number> | undefined, r: CRule): boolean =>
        all(r).some((m) => gives(m, false) && (!m.if || m.aimed || waits(r, m) || !!m.if({ s, self: t.id, tgt: t.id, by: holder, own, it: -1, src: null, v })));
      detach(g, t, (i) => ongoing(i.until) && KINDS.has(madeBy(C.rules.get(i.r)?.ent)) && !t.form?.also.includes(i.id) && boon(s, t, i), why);
      // An oil, or a Power on a weapon in hand. A poison is no effect on whoever holds it.
      for (const w of t.weapons) if (w.coat && KINDS.has(madeBy(C.rules.get(w.coat.r)?.ent))) { w.coat = null; touch(s); }
      // A form is one effect with all of its traits: it ends as a whole when one of them is a bonus (3196, 4273), and never in part.
      const form = t.form;
      if (form && t.rules.some((i) => form.also.includes(i.id) && boon(s, t, i))) detach(g, t, (i) => i.id === form.id, why);
      if (t.at !== 'in') return g.pop();
      for (const h of s.units) {
        if (h.at !== 'in' || h.id === t.id || !allied(s, h, t)) continue;
        const gone = h.rules.filter((i) => {
          const r = C.rules.get(i.r);
          if (!r || i.off || !ongoing(i.until) || !KINDS.has(madeBy(r.ent))) return false;
          const en: Entry = { r, u: h.id, inst: i, own: i.own, wi: -1, item: 0 };
          return r.aura.some((aura) => auraHas(s, { aura, en }, t) && helps(h.id, h.id, i.v, aura.rule));
        }).map((i) => i.id);
        if (gone.length) detach(g, h, (i) => gone.includes(i.id), why);
      }
      for (const z of [...s.zones]) {
        const r = z.r ? C.rules.get(z.r) : undefined;
        if (r && z.own >= 0 && ongoing(z.until) && KINDS.has(madeBy(z.ent ?? r.ent)) && !(z.own === t.id && ALLIES.test(JSON.stringify(r.spec.mods ?? []))) && allied(s, s.units[z.own], t) && inZone(s, t, z) && helps(z.own, z.own, z.v, r)) endZone(g, z, why);
      }
      g.pop();
    },
    /** The Injuries Roll has brought back a Hero who cannot be brought back this round: all that the result restored is undone. */
    'poison3.down'(g: G, f) {
      const c = f.v.c as Ctx, t = g.s.units[c.tgt];
      if (t.at === 'in' && t.hp > 0) {
        t.hp = 0;
        if (t.x) delete t.x.surge;
        for (const k of ['stunned', 'bleeding'] as const) if (t.cond.some((x) => x.c === k && x.ent?.startsWith('inj.'))) endCond(g, t, k, { why: C.name(c.ent ?? '') });
        addCond(g, t, 'knockedOut', { by: c.self });
        addCond(g, t, 'prone', { by: c.self });
        touch(g.s);
        g.emit('note', { k: 'noRise', u: t.id, why: C.name(c.ent ?? '') });
      }
      g.pop();
    },
    /** Who has died of the blow gets no ongoing effect from the op `grant`, but must not be raised this round either (4434, 4440). */
    'poison3.bury'(g: G, f) {
      const c = f.v.c as Ctx, t = g.s.units[c.tgt];
      if (t.at === 'dead') attach(g, t, `${c.ent}#on.0.do.0.rule`, c.self, { t: 'roundEnd', r: g.s.round });
      g.pop();
    },
  },
  fns: {
    /** How many Summons, and effects marked as a form, there are to end. */
    'poison3.shapes': (c: ECtx) => effects(c, { of: 'summon form' }, [c.tgt], null).length,
  },
} satisfies CustomFile;
