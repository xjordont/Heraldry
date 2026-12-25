// What the ancestry traits and the Human Trinkets need beyond the vocabulary.
import { adj, C, D, addCond, human, isAlly, maxHp, resolveWho, spendNrg, take, touch, type Ctx, type CustomFile, type ECtx, type G, type Sel, type Sq, type State, type Uid, type Unit } from '../../src/engine/custom.ts';
import { putAt } from '../../src/engine/battle.ts';
import { castCost, castCtx, castNo, specsOf } from '../../src/engine/cast.ts';
import { lineDirs, nearestPlaces, stepSq } from '../../src/engine/geom.ts';
import { moveNo, pathNo } from '../../src/engine/move.ts';
import { G2, occ } from '../../src/engine/space.ts';
import { selAny } from '../../src/engine/target.ts';
import { revive } from '../../src/engine/unit.ts';
import type { Choice, PathStep } from '../../src/engine/types.ts';

/** The Power that a Deep Elf chose at Hero creation (2355), or ''. */
function chosen(u: Unit): string {
  const p = String(u.x?.['pick:anc.deep-elf.deep-elf-magic'] ?? ''), id = p.startsWith('pow.') ? p : `pow.arcane.${p}`;
  return p && C.powers.has(id) ? id : '';
}
/** An item number for castNo, so that it does not ask whether the class of this Hero knows the Power (2355). Only scrolls look at the number. */
const KNOWN = 0;
const mayCast = (s: State, u: Unit): boolean => { const id = chosen(u), P = C.powers.get(id); if (!P || castNo(s, u, id, KNOWN)) return false; const l = specsOf(P.spec); return !l.length || !!selAny(s, u, l, castCtx(id, u)); };
/** What an Empower option adds to the NRG cost now. The Power itself costs 0 NRG here. */
const more = (s: State, u: Unit, id: string, i: number): number => castCost(s, u, id, i).nrg - castCost(s, u, id).nrg;

/** Is there a square for a Shift of 1", among those to which a Push from the attacker could move the holder (R-141, 1369)? */
function escapes(s: State, u: Unit, by: Unit | undefined): boolean {
  if (!by || u.at !== 'in' || by.sq < 0 || moveNo(s, u, 'shift', { granted: 1 })) return false;
  const { w, h } = s.map;
  return lineDirs(w, h, { sq: u.sq, sz: u.sz }, { sq: by.sq, sz: by.sz }, true).map(({ dir }) => stepSq(w, h, u.sq, u.sz, dir))
    .some((q) => q >= 0 && pathNo(s, u, { mode: 'shift', path: [[q, 'w']] as PathStep[], max: 2, granted: 1 }) === null);
}

/** At least 1 Wound, or at half Max HP or less (2306). */
const weak = (c: ECtx, t: Unit): boolean => t.wounds >= 1 || t.hp * 2 <= maxHp(c.s, t);
/** Another ally of the attacker, on their feet, is adjacent to the target (2339, R-144). */
const beset = (c: ECtx, u: Unit, t: Unit): boolean => c.s.units.some((x) => x.id !== u.id && x.id !== t.id && x.at === 'in' && x.hp > 0 && !x.still && isAlly(c.s, u, x) && adj(c.s, x, t));
const TESTS: Record<string, (c: ECtx, u: Unit, t: Unit) => boolean> = { weak: (c, _u, t) => weak(c, t), beset };

export default {
  ops: {
    /** What was true of each target when the attack was declared: a: { k }. */
    declared(g: G, f) {
      const c = f.v.c as Ctx, k = String(f.v.a.k), src = g.srcOpt(c.src), u = g.s.units[c.self];
      if (src) (src.v ??= {})[`anc:${k}`] = Object.fromEntries(src.tg.map((t: Uid) => [t, TESTS[k]({ ...c, s: g.s } as unknown as ECtx, u, g.s.units[t]) ? 1 : 0]));
      g.pop();
    },
    /** Returns a dead Hero to play: a: { hp, wounds }. They stand where they fell, or in the nearest free space. */
    raise(g: G, f) {
      const s = g.s, c = f.v.c as Ctx, a = f.v.a as { hp: number; wounds: number }, u = s.units[resolveWho(g, c, 't0')[0]];
      if (f.step === 0) {
        if (!u || u.at !== 'dead') return g.pop();
        f.step = 1;
        // Nothing that was to end while they were dead has ended: the rounds of the dead are not counted.
        u.cond = [];
        u.rules = u.rules.filter((r) => !r.until || r.until.t === 'adventure');
        u.wounds = a.wounds; u.thp = 0; u.hp = a.hp;
        for (const k of ['artery', 'bowel', 'cut', 'noWound', 'survive']) if (u.x) delete u.x[k];
        touch(s);
        const l = nearestPlaces(G2(s), occ(s), u.sz, { sq: u.sq, sz: u.sz });
        putAt(g, u, l.includes(u.sq) || !l.length ? u.sq : l[g.rd(l.length, `where ${u.name} returns`)], 'returned');
        g.emit('heal', { u: u.id, by: c.self, n: a.hp, was: 0, now: a.hp, max: maxHp(s, u), ent: 'trinket.1' });
        revive(g, u);
        return;
      }
      addCond(g, u, 'prone', { by: c.self });
      g.pop();
    },
    /** Casts the chosen Power. Its AP and Luck are paid: only the NRG of an Empower option is left (R-145). */
    deepElf(g: G, f) {
      const s = g.s, c = f.v.c as Ctx, u = s.units[c.self], id = chosen(u), P = C.powers.get(id);
      if (!P) return g.pop();
      if (f.step === 0) {
        f.step = 1;
        const l = (P.spec.emp ?? []).map((e, i) => ({ e, i, n: more(s, u, id, i) })).filter((x) => x.n <= u.nrg - u.nrgHeld);
        if (!l.length || !human(u.side)) { f.v.$ = ['no']; return; }
        return g.ask(u.side, 'pick', u.id, `${D.name(id)}: Empower it?`, [{ id: 'no', label: 'Do not' }, ...l.map((x): Choice => ({ id: `emp:${x.i}`, label: x.e.label ?? `Empower ${x.n} NRG` }))], { ent: id });
      }
      if (f.step === 1) {
        const p = (take(f) as string[])[0];
        f.v.emp = p === 'no' ? -1 : Number(p.slice(4));
        f.step = 2;
        g.push('sel', { u: u.id, specs: specsOf(P.spec, f.v.emp), c: castCtx(id, u, f.v.emp), title: D.name(id), ent: id });
        return;
      }
      if (f.step === 2) {
        const sel = take(f) as Sel[] | null, emp = f.v.emp as number;
        if (!sel) return g.pop();
        f.step = 3;
        if (emp >= 0) spendNrg(g, u, more(s, u, id, emp), D.name(id));
        g.push('cast', { u: u.id, p: id, sel, paid: 1, ...(emp >= 0 ? { emp } : {}) });
        return;
      }
      take(f);
      g.pop();
    },
  },
  fns: {
    /** Was it so when the attack was declared? Before that, and for a target that a Reaction brought in, is it so now? */
    ancWas: (c: ECtx, k: string, u: Uid, t: Uid) => { const m = c.src?.v?.[`anc:${k}`] as Record<number, number> | undefined; return t >= 0 && (m?.[t] ?? (TESTS[k](c, c.s.units[u], c.s.units[t]) ? 1 : 0)) === 1; },
    ancEscape: (c: ECtx, u: Uid, by: Uid) => escapes(c.s, c.s.units[u], c.s.units[by]),
    /** A dead Hero of the same side, whose marker is adjacent (2178). */
    ancFallen: (c: ECtx, u: Uid, t: Uid) => { const x = c.s.units[t]; return x.at === 'dead' && x.kind === 'hero' && x.side === c.s.units[u].side && x.sq >= 0 && adj(c.s, c.s.units[u], { ...x, at: 'in' }); },
    ancSpell: (c: ECtx, u: Uid) => mayCast(c.s, c.s.units[u]),
  },
} satisfies CustomFile;
