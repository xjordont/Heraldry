// Rules that a campaign brings into a battle. The effects of single Journeys, Components, and Veterans belong into data/effects/<batch>.ts instead.
import { C } from '../engine/content.ts';
import { defOps, OPS, take, type G } from '../engine/core.ts';
import { distHalf } from '../engine/geom.ts';
import type { CondName, EffectFile, ItemInst, Obj, Side, State, Unit } from '../engine/types.ts';
import { addCond } from '../engine/unit.ts';
import { touch } from '../engine/query.ts';
import { credit, reveal } from '../scenarios/objects.ts';
import { roleOf } from '../scenarios/random.ts';
import { itemName } from '../setup/create.ts';
import { DB } from './core.ts';
import { FNS_1, openInjuries, OPS_1, RULES_1 } from './journey-1.ts';
import { OPS_2, RULES_2, SONG } from './journey-2.ts';
import { FNS_3, RULES_3 } from './journey-3.ts';
import type { Gear } from './types.ts';

export const RULES: EffectFile = {
  batch: 'camp-core', source: '15171, 15258, 15266, 15299',
  rules: {
    'camp.start': { name: 'On the Road', on: [{ at: 'battleStart', who: 'any', do: [{ op: 'custom', fn: 'camp.start' }] }] },
    'exp.1': { name: 'Ambush on the Road', mods: [{ q: 'custom', if: "e('k') == 'init' && round == 1", v: -1 }] },
    'exp.9': { name: 'Omen of Blood', on: [{ at: 'defeats', who: 'any', do: [{ op: 'custom', fn: 'camp.omen' }] }] },
    /** One random hidden hazard is revealed after setup, for each time that a party brings it (15324, 15394). */
    'camp.reveal': { name: 'A Hazard Revealed', on: [{ at: 'battleStart', who: 'any', do: [{ op: 'custom', fn: 'camp.reveal' }] }] },
    'rule.11-1-5.recover-gear': {
      name: 'Recover Gear',
      acts: [{ id: 'recover', name: 'Recover Gear', cost: { ap: 1 }, interact: true, harmful: false, target: [{ t: 'unit', who: 'corpse', range: 1, los: false, if: "ally(self, tgt) && fn('camp.gear', 0) > 0", label: 'Whose gear?' }], do: [{ op: 'custom', fn: 'camp.recover' }] }],
    },
  },
};
/** A hazard or trap with a face that nobody has seen. A blank among the tokens is none. */
const lurks = (o: Obj): boolean => !o.gone && o.secret !== undefined && !!o.known && !/^(blank|empty|nothing|safe|false|0|)$/i.test(String(o.secret ?? '')) && ([o.kind, ...(o.tags ?? [])].some((x) => x === 'hazard' || x === 'trap') || /^(trap|hazard)/i.test(String(o.secret)));
/** The enemies of someone on the battlefield: the other party, and Monsters. */
const foes = (s: State, u: Unit): Unit[] => s.units.filter((x) => x.at === 'in' && x.side !== u.side && x.hp > 0 && !x.still);
/** Every file of battle rules that a campaign brings, and its handlers. */
// Read when it is needed: these files import one another in a circle.
const files = (): EffectFile[] => [RULES, RULES_1, RULES_2, RULES_3, ...MORE.map((x) => x.file)];
const ops: Record<string, Parameters<typeof defOps>[0][string]> = {
  /** Conditions from before the battle, once everyone has been deployed. */
  ...OPS_1,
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
  'x:camp.reveal'(g, _f) {
    g.pop();
    let n = 0;
    for (const p of g.s.parties) if (p) { n += Number(p.x['camp.reveal'] ?? 0); delete p.x['camp.reveal']; }
    for (; n > 0; n--) { const l = g.s.objs.filter(lurks); if (l.length) reveal(g, l[g.rd(l.length, 'Hidden hazard')]); }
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
  /** 15171: "any number of items": the Hero who recovers them chooses which (D-1037, owner). What stays behind can be recovered later. */
  'x:camp.recover'(g: G, f) {
    const c = f.v.c as { self: number; tgt: number; t?: number[][] }, u = g.s.units[c.self], x = g.s.units[c.tgt >= 0 ? c.tgt : c.t?.[0]?.[0] ?? -1], l = x.items.filter((y) => y.q > 0), ent = 'rule.11-1-5.recover-gear';
    if (f.step === 0 && l.length > 1) {
      f.step = 1;
      return g.ask(u.side as Side, 'pick', u.id, `${u.name}: which items of ${x.name}?`, l.map((y, i) => ({ id: String(i), label: `${itemName(DB, y as never)}${y.q > 1 ? ` (${y.q})` : ''}` })), { min: 1, max: l.length, ent, ctx: { u: u.id, all: 1 } });
    }
    const got = f.step === 0 ? l : (take(f) as string[]).map((i) => l[Number(i)]).filter((y) => !!y);
    g.pop();
    for (const it of got) { const { slot: _, ...y } = it as ItemInst & Gear; u.items.push({ ...y, from: y.from ?? x.key } as Gear); }
    x.items = x.items.filter((y) => y.q > 0 && !got.includes(y));
    touch(g.s);
    g.emit('note', { k: 'text', u: u.id, text: x.items.length ? `${u.name} takes some of the gear of ${x.name}.` : `${u.name} takes the gear of ${x.name}.`, ent });
  },
};
/** What other files of the campaign bring into a battle: rules, handlers (named 'x:...'), and functions for expressions. */
const MORE: { file: EffectFile; ops: typeof ops; fns: typeof C.customFns }[] = [];
export const bring = (file: EffectFile, own: typeof ops = {}, fns: typeof C.customFns = {}): void => { MORE.push({ file, ops: own, fns }); };
/** Adds them to the engine. After every `init`. */
export function loadRules(): string[] {
  for (const k in ops) if (!OPS[k]) defOps({ [k]: ops[k] });
  C.customFns['camp.gear'] = (c: { s: State; tgt: number }) => (c.s.units[c.tgt]?.kind === 'hero' ? c.s.units[c.tgt].items.filter((x) => x.q > 0).length : 0);
  for (const k in OPS_2) if (!OPS[k]) defOps({ [k]: OPS_2[k] });
  Object.assign(C.customFns, FNS_1, FNS_3);
  openInjuries();
  for (const { ops: own, fns } of MORE) { for (const k in own) if (!OPS[k]) defOps({ [k]: own[k] }); Object.assign(C.customFns, fns); }
  for (const x of files()) if (!C.rules.has(Object.keys(x.rules!)[0])) C.load(x);
  // 10405, until the Boss who sings it has been written.
  if (!C.rules.has(SONG)) C.load({ batch: 'camp-journey-2', source: '10405', rules: { [SONG]: { mods: [{ q: 'spi', v: -1 }] } } });
  return C.problems.filter((x) => files().some((y) => x.startsWith(`${y.batch}:`)));
}
