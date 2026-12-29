// The ops about life and death: Wounds, the dead who return (4481), forms that take the place of the body (3220), and what a defeated Monster is worth.
import { putAt } from './battle.ts';
import { C } from './content.ts';
import { take } from './core.ts';
import { num } from './expr.ts';
import { D } from './data.ts';
import { nearestPlaces, sunk } from './geom.ts';
import { LEAVE, wound } from './hp.ts';
import { chooser, dealer, entOf, ex, MORE, name, targets, untilOf, values, type Run } from './ops.ts';
import { settle } from './move.ts';
import { flag, maxHp, moved, sum, touch } from './query.ts';
import { G2, occ } from './space.ts';
import type { Choice, Expiry, Op, SizeCode, State, Unit } from './types.ts';
import { addCond, attach, detach, endCond, ends, human, SIZE } from './unit.ts';

type O<K extends Op['op']> = Extract<Op, { op: K }>;

/** Marks Wounds, or takes them away. */
MORE.wound = (r: Run, o: O<'wound'>) => {
  const s = r.g.s;
  if (s.rules.wounds) for (const u of targets(r, o, o.to, o.if)) {
    const x = s.units[u], n = o.n === undefined ? 1 : num(o.n, ex(r, u)), was = x.wounds;
    if (x.kind !== 'hero' || !n) continue;
    if (n > 0) { wound(r.g, x, n); continue; }
    x.wounds = Math.max(0, was + n);
    if (x.wounds !== was) r.g.emit('wound', { u, n: x.wounds, was });
  }
};
/** The Coin Value of a Monster, for the final count. */
MORE.cv = (r: Run, o: O<'cv'>) => {
  for (const u of targets(r, o, o.to, o.if, true)) {
    const x = r.g.s.units[u], n = Math.max(0, num(o.v, ex(r, u)));
    if (!x.mon || x.mon.noCv || x.mon.cv === n) continue;
    x.mon.cv = n;
    r.g.emit('note', { k: 'text', u, text: n ? `${name(r)}: ${x.name} is now worth ${n} Coin${n === 1 ? '' : 's'}.` : `${name(r)}: from now on nobody gains Coins for the defeat of ${x.name}.`, ent: entOf(r) });
    LEAVE.worth(r.g, x);
  }
};

/** Is this end past? Nothing ends by itself on somebody who is dead, so whoever returns catches up. */
function over(s: State, e: Expiry): boolean {
  switch (e.t) {
    case 'roundEnd': return ends(e, { t: 'roundEnd', r: s.round - 1 });
    case 'roundStart': return ends(e, { t: 'roundStart', r: s.round });
    case 'actStart': return ends(e, { t: 'actStart', u: e.u, n: s.units[e.u].acts });
    case 'actEnd': { const u = s.units[e.u]; return ends(e, { t: 'actEnd', u: e.u, n: u.acts - (u.acting ? 1 : 0) }); }
    case 'zone': return !s.zones.some((z) => z.id === e.id);
    case 'src': return !s.srcs.some((x) => x.id === e.id);
    case 'adventure': case 'lasting': return false;
  }
}
/** The dead return to play. */
MORE.raise = (r: Run, o: O<'raise'>) => {
  const g = r.g, s = g.s;
  // One after the other: a step looks for the space and may ask, and the next one puts them there.
  const us = (r.x.l ??= targets(r, o, o.to, o.if, true)) as number[], pick = r.x.ask ? Number((take(r.f) as string[])[0]) : undefined;
  r.x.ask = 0;
  for (let i = r.x.i ?? 0; i < us.length; i++) {
    r.x.i = i;
    const u = us[i], x = s.units[u];
    if (x.at !== 'dead' || x.kind !== 'hero') continue;
    if (pick === undefined || i !== r.x.at) detach(g, x, (i) => !!i.until && over(s, i.until));
    if (flag(s, 'noRise', u)) { g.emit('note', { u, k: 'noRise', why: name(r) }); continue; }
    const l = nearestPlaces(G2(s), occ(s), x.sz, { sq: x.sq, sz: x.sz }, { pit: sunk(G2(s), x.sq, x.sz, x.z) });
    if (!l.length) continue;
    if (l.length > 1 && (pick === undefined || i !== r.x.at)) { r.x.ask = 1; r.x.at = i; settle(g, x, l); return r.st + 1; }
    const was = x.wounds, k = g.srcOpt(r.c.src)?.k;
    x.at = 'in'; x.hp = 1; x.lock = [];
    // No AP until the next refresh, and no ongoing effect (4481, D-416, D-417).
    x.ap = 0; x.apHeld = 0; delete x.purse;
    detach(g, x, (i) => !!i.until && i.until.t !== 'lasting');
    for (const n of ['died', 'cut', 'artery', ...(k === 'power' || k === 'scroll' ? ['bowel'] : [])]) delete x.x?.[n];
    touch(s); moved(s);
    for (const c of [...x.cond]) endCond(g, x, c.c, { why: 'returns to life' });
    x.wounds = Math.max(0, Math.min(2, num(o.wounds, ex(r, u))));
    x.hp = Math.max(1, Math.min(maxHp(s, x), num(o.hp, ex(r, u))));
    g.emit('heal', { u, by: dealer(r.c), n: x.hp, was: 0, now: x.hp, max: maxHp(s, x), ent: entOf(r) });
    if (x.wounds !== was) g.emit('wound', { u, n: x.wounds, was });
    addCond(g, x, 'prone', { by: dealer(r.c), ent: entOf(r), calm: true });
    putAt(g, x, l.length > 1 ? pick! : l[0], 'raised');
  }
};

/** The movement traits among the universal Special Abilities (4273). */
const MOVES = new Set(['sa.amphibious', 'sa.brachiation', 'sa.burrow', 'sa.climb', 'sa.earth-glide', 'sa.fly', 'sa.ice-glide', 'sa.standing-leap', 'sa.swim', 'sa.wallcrawler']);
const roomy = (s: State, x: Unit, sz: SizeCode): boolean => { const to = Math.max(0, Math.min(3, sz + sum(s, 'size', x.id))) as SizeCode; return x.at !== 'in' || to === x.sz || SIZE.room(s, x, to).length > 0; };
/** Every Monster of the bestiary with this tag and at most this LVL, once for each of its melee attacks. */
const shapes = (of: { tag: string; lvl: number }): [string, string][] => (D.bestiary ?? []).flatMap((k) => { const p = D.profile(k); return p.tags.includes(of.tag) && p.lvl <= of.lvl ? p.nat.filter((n) => D.nat(n).kind !== 'ranged').map((n): [string, string] => [k, n]) : []; });
/** A form takes the place of the body. */
MORE.form = (r: Run, o: O<'form'>) => {
  const g = r.g, s = g.s, l = (r.x.l ??= targets(r, o, o.to, o.if)) as number[], picks = typeof o.of !== 'string';
  for (let i = r.st >> 1; i < l.length; i++) {
    const u = l[i], x = s.units[u];
    let k = o.of as string, nat: string | undefined;
    if (picks) {
      const by = chooser(r), all = shapes(o.of as { tag: string; lvl: number }).filter(([m]) => roomy(s, x, D.profile(m).sz));
      if (r.st !== 2 * i + 1) {
        const opts = all.map(([m, n]): Choice => ({ id: `${m}|${n}`, label: `${D.profile(m).name}: ${D.nat(n).name}` }));
        if (!opts.length) { g.emit('note', { k: 'noRoom', u, ent: entOf(r), name: name(r) }); continue; }
        if (by && human(by.side)) { g.ask(by.side, 'pick', by.id, `${name(r)}: which form?`, opts, { ent: entOf(r), ctx: { u } }); return 2 * i + 1; }
        [k, nat] = all[g.rd(all.length, `${name(r)}: which form`, opts.map((c) => c.label))];
      } else { [k, nat] = (take(r.f) as string[])[0].split('|'); r.st = 2 * i + 2; }
    }
    const p = D.profile(k);
    if (!roomy(s, x, p.sz)) { g.emit('note', { k: 'noRoom', u, ent: entOf(r), name: name(r) }); continue; }
    if (x.form) { const old = x.form.id; detach(g, x, (q) => q.id === old, name(r)); }
    const path = o.rule === undefined ? 'core.form' : typeof o.rule === 'string' ? o.rule : `${r.path}.rule`, own = dealer(r.c);
    const inst = attach(g, x, path, own, untilOf(r, o.until, u), values(r, o.v as never, u));
    if (!x.rules.includes(inst)) continue;
    x.form = { id: inst.id, ent: entOf(r), k, sz: p.sz, ...(o.ab ? { ab: [...o.ab] } : {}), ...(o.dice === undefined ? {} : { dice: Math.max(1, num(o.dice, ex(r, u))) }), also: [], was: { spd: x.spd, av: x.av, nat: x.nat } };
    x.spd = p.spd * 2; x.av = p.av; x.nat = nat ? [nat] : [...p.nat];
    touch(s);
    const came: { r: string; v?: Record<string, number> }[] = p.rules.map((q) => (typeof q === 'string' ? { r: q } : q)).filter((q) => MOVES.has(q.r));
    if (p.kind !== 'monster' && C.rules.has(k)) came.push({ r: k });
    x.form = { ...x.form, also: came.map((q) => attach(g, x, q.r, own, { t: 'adventure' }, q.v).id) };
    g.emit('note', { k: 'text', u, text: `${x.name} takes the form of a ${p.name}.`, ent: entOf(r) });
    if (p.sz !== x.sz) g.then('resize', { u, id: inst.id });
  }
};
