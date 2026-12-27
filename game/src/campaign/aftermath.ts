// Phase 3 (11.2.3): coins and loot, the fallen, and Journey Home. Each party resolves its own.
import type { Side } from '../engine/types.ts';
import { DB, defOps, K, NotBuilt, pile, WAIT } from './core.ts';
import { JOURNEYS } from './journeys.ts';
import { later } from './outcomes.ts';
import { best, perks } from './perks.ts';
import type { Gear, SideEnd } from './types.ts';

/** A chest or an effect of a scenario may bear a name of the engine that is no entry of the book. What came from it is then in the ledger under the scenario. */
const source = (ent: string | undefined, at: string): string => { try { return ent && DB.entry(ent) ? ent : at; } catch { return at; } };
const end = (k: K, side: Side): SideEnd => k.c.adv!.result!.sides[side]!;

defOps({
  /** Step 1. What was banked during play is a line of the same account, so nothing counts twice (15281). */
  secure(k, f) {
    const p = k.party(f.v.side), x = end(k, p.side), at = k.c.adv!.scenario;
    for (const l of x.lines) if (l.kept) {
      const from = source(l.ent, at);
      k.coins(p.side, l.n, l.why, from);
      for (const it of l.items ?? []) k.give(p.side, { ...it, road: 1 }, l.why, from);
    }
    if (x.cut) k.coins(p.side, -x.cut, 'The share that a costly victory takes', 'rule.10-5-11');
  },
  /** Step 2: the Heroes as the battle left them, Hirelings who are gone, and the dead. */
  fallen(k, f) {
    const v = k.c.adv!, p = k.party(f.v.side), x = end(k, p.side), where = k.name(v.scenario), shared = new Set<string>();
    // What earlier adventures and the road had in store has been used, except for Heroes who stayed at home and still wait for it.
    p.next = p.next.filter((n) => n.wait && n.hero && !p.active.includes(n.hero));
    for (const e of x.heroes) {
      const m = k.member(p.side, e.id), h = m.hero, dead = e.at === 'dead' || e.wounds >= 3;
      if (e.wounds !== h.wounds) k.log(p.side, { k: 'wound', n: e.wounds - h.wounds, hero: h.id, name: h.name, why: where, ent: 'rule.5-8.wounds' });
      for (const n of e.injuries.filter((i) => !h.injuries.includes(i))) k.log(p.side, { k: 'injury', n, hero: h.id, name: h.name, why: where, ent: 'rule.5-8.lingering-injuries' });
      for (const n of h.injuries.filter((i) => !e.injuries.includes(i))) k.log(p.side, { k: 'injury', n: -n, hero: h.id, name: h.name, why: where, ent: 'rule.5-8.lingering-injuries' });
      h.wounds = e.wounds; h.injuries = [...e.injuries]; h.items = e.items as Gear[];
      if (e.injuryMod) m.injuryMod = e.injuryMod; else delete m.injuryMod;
      // One use takes one of several equal tokens: the Hero's own first. What the party holds in common is named by each of its Heroes, and goes once.
      for (const r of new Set(e.used)) {
        let i = p.boons.findIndex((b) => b.r === r && b.hero === h.id);
        if (i < 0 && !shared.has(r)) { i = p.boons.findIndex((b) => b.r === r && !b.hero); shared.add(r); }
        if (i >= 0) p.boons.splice(i, 1);
        else { const n = p.goods.findIndex((x) => x.r === r && x.hero === h.id); if (n >= 0) k.log(p.side, { k: 'item', n: -1, hero: h.id, name: p.goods.splice(n, 1)[0].name, why: 'Used up', ent: source(r, v.scenario) }); }
      }
      if (dead) { k.die(p.side, h.id, `Died in ${where}`, v.scenario, { round: e.died ?? k.c.adv!.result!.round, sq: e.sq }); continue; }
      m.now = { hp: e.hp, nrg: e.nrg, luck: e.luck };
      // A mark that the battle did not have before is new. One that a rule took away in the battle is gone.
      for (const y of e.marks) if (!m.marks.some((z) => z.r === y.r)) { m.marks.push({ ...y, name: k.name(y.r) }); k.log(p.side, { k: 'mark', hero: h.id, name: k.name(y.r), why: where, ent: source(y.r, k.c.adv!.scenario) }); }
      m.done++;
      // 15237: from now on these are things like any other.
      for (const it of h.items as Gear[]) delete it.issue;
    }
    for (const id of x.slain) {
      const y = p.hirelings.find((z) => z.id === id);
      if (!y) continue;
      p.hirelings = p.hirelings.filter((z) => z !== y);
      k.log(p.side, { k: 'slain', name: y.name, e: y.entry, why: `Slain in ${where}`, ent: 'rule.11-2-3.step-2-resolve-the-fallen', pub: 1 });
    }
    p.command = {};
  },
  /** What the scenario leaves besides coins and items (Lasting in src/engine/api.ts). */
  lasting(k, f) {
    const p = k.party(f.v.side), l = end(k, p.side).lasting, alive = k.crew(p.side);
    for (let i = f.v.i ?? 0; i < l.length; i = f.v.i = i + 1) {
      const x = l[i];
      let to: (string | undefined)[] = x.hero ? [x.hero] : x.who === 'each' ? alive.map((m) => m.hero.id) : [undefined];
      if (x.who === 'choose' && !x.hero) {
        if (!alive.length) continue;
        const a = k.one(f, `who${i}`, { side: p.side, at: 'lasting', title: `${x.name}: choose a Hero.`, ent: x.ent, options: k.heroes(alive) });
        if (!a) return WAIT;
        to = [a];
      }
      for (const hero of to) {
        if (hero && !alive.some((m) => m.hero.id === hero)) continue;
        const h = hero ? { hero } : {};
        if (x.next) later(k, p.side, { ent: x.ent, from: 'lasting', ...h, ...(hero && x.who !== 'choose' ? { wait: 1 as const } : {}), x: x.next.k === 'rule' && !hero ? { ...x.next, all: true } : x.next });
        if (x.boon) { p.boons.push({ ent: x.ent, name: x.name, r: x.boon, ...h }); k.log(p.side, { k: 'mark', ...h, name: x.name, why: 'For any one future adventure', ent: source(x.ent, k.c.adv!.scenario) }); }
        if (x.goods) { p.goods.push({ id: `g${k.c.next++}`, ent: x.ent, name: x.name, ...x.goods, ...h }); k.log(p.side, { k: 'item', n: 1, ...h, name: x.name, why: k.name(k.c.adv!.scenario), ent: source(x.ent, k.c.adv!.scenario) }); }
      }
    }
  },
  /** Step 3: one roll on the Journey Table of the Climate, or several with one to choose (11.3). */
  journey(k, f) {
    const v = k.c.adv!, side = f.v.side as Side, n = best(k, side, 'journeys', 1), l: string[] = [];
    if (v.finale || !v.climate) return;
    for (let i = 0; i < n; i++) l.push(`jny.${v.climate}.${k.roll(f, `d${i}`, 20, 'Journey Home', 'rule.11-2-3.step-3-journey-home')}`);
    const of = [...new Set(l)], ent = of.length > 1 ? k.one(f, 'pick', { side, at: 'journey', title: 'Which way home?', ent: 'rule.11-2-3.step-3-journey-home', options: of.map((id) => ({ id, label: k.name(id), ent: id })) }) : of[0];
    if (!ent) return WAIT;
    if (k.first(f, 'say')) { k.ev.push({ t: 'result', side, ent }); (v.home ??= [])[side] = ent; }
    if (!JOURNEYS[ent]) throw new NotBuilt(`The Journey "${k.name(ent)}" (${ent})`);
    if (!k.outs(f, 'do', JOURNEYS[ent], ent)) return WAIT;
    for (const { id, x } of perks(k, side)) if (x.home && !k.outs(f, id, x.home, id, 'perk')) return WAIT;
    // From here on it is Storage like any other (15299).
    const p = k.party(side), all = p.storage;
    p.storage = [];
    for (const { road: _, ...it } of all) pile(p.storage, it);
  },
  record(k) {
    const c = k.c, v = c.adv!, r = v.result!;
    c.past.push({ n: v.n, scenario: v.scenario, climate: v.climate, ...(v.weather ? { weather: v.weather } : {}), grade: r.grade, winner: r.winner, active: c.parties.map((p) => [...p.active]), journey: [...(v.home ?? [])] });
  },
});
