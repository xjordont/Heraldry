// Rules that a campaign brings into a battle. The effects of single Journeys, Components, and Veterans belong into data/effects/<batch>.ts instead.
import { C } from '../engine/content.ts';
import { defOps, OPS, type G } from '../engine/core.ts';
import { distHalf } from '../engine/geom.ts';
import type { CondName, EffectFile, ItemInst, Side, State, Unit } from '../engine/types.ts';
import { addCond } from '../engine/unit.ts';
import { touch } from '../engine/query.ts';
import { credit } from '../scenarios/objects.ts';
import { roleOf } from '../scenarios/random.ts';
import type { Gear } from './types.ts';

export const RULES: EffectFile = {
  batch: 'camp-core', source: '15171, 15258, 15266, 15299',
  rules: {
    'camp.start': { name: 'On the Road', on: [{ at: 'battleStart', who: 'any', do: [{ op: 'custom', fn: 'camp.start' }] }] },
    'exp.1': { name: 'Ambush on the Road', mods: [{ q: 'custom', if: "e('k') == 'init' && round == 1", v: -1 }] },
    'exp.9': { name: 'Omen of Blood', on: [{ at: 'defeats', who: 'any', do: [{ op: 'custom', fn: 'camp.omen' }] }] },
    'rule.11-1-5.recover-gear': {
      name: 'Recover Gear',
      acts: [{ id: 'recover', name: 'Recover Gear', cost: { ap: 1 }, interact: true, harmful: false, target: [{ t: 'unit', who: 'corpse', range: 1, los: false, if: "ally(self, tgt) && fn('camp.gear', 0) > 0", label: 'Whose gear?' }], do: [{ op: 'custom', fn: 'camp.recover' }] }],
    },
  },
};
/** The enemies of someone on the battlefield: the other party, and Monsters. */
const foes = (s: State, u: Unit): Unit[] => s.units.filter((x) => x.at === 'in' && x.side !== u.side && x.hp > 0 && !x.still);
const ops: Record<string, Parameters<typeof defOps>[0][string]> = {
  /** Conditions from before the battle, once everyone has been deployed. */
  'x:camp.start'(g, _f) {
    const l = (g.s.scen.starts ?? []) as unknown as { u: number; c: CondName; d?: number; until?: 'act' | 'own'; ent?: string }[];
    g.s.scen.starts = [];
    g.pop();
    for (const x of l) {
      const u = g.s.units[x.u], until = x.until === 'own' ? undefined : ({ t: 'actEnd', u: u.id, n: 1 } as const);
      let by = -1;
      if (x.c === 'frightened') {
        // 15301: of the nearest enemy, and of nobody without one.
        const e = foes(g.s, u), w = g.s.map.w, d = e.map((y) => distHalf(w, u.sq, u.sz, y.sq, y.sz)), near = e.filter((_, i) => d[i] === Math.min(...d));
        if (!near.length) continue;
        by = near[g.rd(near.length, 'Frightened of', near.map((y) => y.name))].id;
      }
      addCond(g, u, x.c, { by, ...(by >= 0 ? { of: by } : {}), ...(x.d ? { d: x.d } : {}), ...(until ? { until } : {}), ...(x.ent ? { ent: x.ent } : {}) });
    }
  },
  /** 15266: the first enemy Hero or Elite of each party that drew the omen. */
  'x:camp.omen'(g, f) {
    const { it, tgt } = f.v.c as { it: number; tgt: number }, a = g.s.units[it], b = g.s.units[tgt];
    g.pop();
    const p = a && b ? g.s.parties[a.side as Side] : null;
    if (!p?.x['exp.9'] || p.x['exp.9:done'] || a.side === b.side || !(b.kind === 'hero' || roleOf(b.key) === 'Elite')) return;
    p.x['exp.9:done'] = 1;
    credit(g, a.side as Side, { n: 1, why: `Omen of Blood: ${b.name}`, kind: 'other', ent: 'exp.9' });
  },
  /** 15171: everything that the dead Hero had, into the pack of the Hero who takes it. */
  'x:camp.recover'(g: G, f) {
    const c = f.v.c as { self: number; tgt: number; t?: number[][] }, u = g.s.units[c.self], x = g.s.units[c.tgt >= 0 ? c.tgt : c.t?.[0]?.[0] ?? -1];
    g.pop();
    for (const it of x.items.filter((y) => y.q > 0)) { const { slot: _, ...y } = it as ItemInst & Gear; u.items.push({ ...y, from: y.from ?? x.key } as Gear); }
    x.items = [];
    touch(g.s);
    g.emit('note', { k: 'text', u: u.id, text: `${u.name} takes the gear of ${x.name}.`, ent: 'rule.11-1-5.recover-gear' });
  },
};
/** Adds them to the engine. After every `init`. */
export function loadRules(): string[] {
  for (const k in ops) if (!OPS[k]) defOps({ [k]: ops[k] });
  C.customFns['camp.gear'] = (c: { s: State; tgt: number }) => (c.s.units[c.tgt]?.kind === 'hero' ? c.s.units[c.tgt].items.filter((x) => x.q > 0).length : 0);
  if (!C.rules.has('camp.start')) C.load(RULES);
  return C.problems.filter((x) => x.startsWith('camp-core:'));
}
