// Hunt the Wild Beast (12021), the model for the other Core Scenarios (docs/SCENARIOS.md explains every field), and The Whispering Grove (12089).
import { C } from '../engine/content.ts';
import type { G } from '../engine/core.ts';
import { isScroll, specsOf } from '../engine/cast.ts';
import type { ECtx } from '../engine/expr.ts';
import type { Ctx } from '../engine/flow.ts';
import { distHalf } from '../engine/geom.ts';
import { touch } from '../engine/query.ts';
import { selNo } from '../engine/target.ts';
import type { Obj, Sel, Side } from '../engine/types.ts';
import type { J } from './judge.ts';
import { startNear } from './placing.ts';
import type { ScenarioFile } from './types.ts';

const S = 'scn.greenmark-1', BOAR = 'mon.great-forest-boar', FX = 'fx.scn-greenmark-1';
const S2 = 'scn.greenmark-2', WARDEN = 'mon.antlered-warden', CLAIM = 'greenmark2Claim';
/** 12083: damage to the Boar. Whoever loses HP is dealt no damage (1570). */
const harm = (j: J, side: Side): number => j.foes('boar').reduce((n, b) => n + j.s.units.reduce((m, u) => m + (u.side === side ? u.used[`adventure:hurt:${b.id}`] ?? 0 : 0), 0), 0);
const claimed = (j: J, side: Side): number => j.objs('stone').filter((o) => o.owner === side).length;
/** 12101: "A majority is more than half the number placed." */
const majority = (j: J, side: Side): boolean => claimed(j, side) * 2 > j.objs('stone').length;
const atHand = (g: G, c: Ctx): Obj => g.s.objs[c.names?.obj as number];
export default {
  batch: 'scn-greenmark-1',
  source: '12021-12157',
  scenarios: [{
    id: S,
    rounds: 8,
    rules: [`${S}.claiming-the-pelt`, `${FX}.hunters`],
    // 12072: "opposite long battlefield edges, within 6" of their edge".
    deploy: { zones: ['A', 'B'], word: 'long edge' },
    // 12078, X1: in competitive play the way of the Hero with the Pelt is open to everybody. 12035: in solo and cooperative play "any battlefield edge".
    exits: (s) => s.map.zones.x /* 11023, X1: whoever leaves by the way of the carriers may do so empty-handed */,
    // 12043: "3 Treasure Chests (1 Treasure roll with Disadvantage each)".
    objects: () => ['c1', 'c2', 'c3'].map((at) => ({ at, kind: 'chest', name: 'Treasure Chest', rolls: { mode: 'dis' as const } })),
    groups: () => [{ name: 'Great Forest Boar', awake: true, guard: 'wal', units: [{ m: BOAR, at: 'boar', key: 'boar', primary: true }] }],
    random: [{ at: 'g1' }, { at: 'g2' }],
    clock: 'clock.pursuit',
    judge: {
      out: 'one',
      done: (j) => j.took('pelt') === 0,
      lost: (j) => (j.obj('pelt')?.gone && j.took('pelt') < 0 ? 'The Pristine Boar Pelt is lost.' : null),
      ends: (j) => (j.took('pelt') >= 0 ? 'The Pristine Boar Pelt has left the battlefield.' : null),
      winner: (j) => {
        const w = j.took('pelt'), d = harm(j, 0) - harm(j, 1);
        return w >= 0 ? (w as 0 | 1) : d ? (d > 0 ? 0 : 1) : null;
      },
      // 12083: the consolation prize goes with the damage alone. 12087: after a tie the Coin Value decides, and nothing else is printed.
      prize: (j, w) => { if (!j.pve && w >= 0 && j.took('pelt') < 0 && harm(j, 0) !== harm(j, 1)) j.pay(w as 0 | 1, 3 * j.coin, 'Most damage to the Great Forest Boar'); },
      met: (j, side) => j.took('pelt') === side,
      tie: () => 0,
      progress: (j) => [
        ...(j.pve ? [{ label: 'The Boar is defeated', n: j.slain('boar') ? 1 : 0, of: 1 }, { label: 'The Pelt is extracted', n: j.took('pelt') === 0 ? 1 : 0, of: 1 }] : j.sides().map((side) => ({ label: 'Damage to the Boar', n: harm(j, side), side }))),
        ...j.sides().map((side) => ({ label: 'Coin Value', n: j.worth(side), side })),
      ],
    },
    goals: (j, side) => {
      const boar = j.foes('boar')[0], pelt = j.obj('pelt'), b = j.bearer('pelt'), worth = 5 * j.coin;
      return [
        ...(boar && !j.slain('boar') ? [{ k: 'kill' as const, u: boar.id, worth }] : []),
        ...(pelt && !pelt.gone ? [b?.side === side ? { k: 'exit' as const, who: b.id, worth } : { k: b ? 'deny' as const : 'carry' as const, obj: pelt.id, ...(b ? { u: b.id } : {}), worth }] : []),
        ...j.objs('chest').filter((o) => !o.gone).map((o) => ({ k: 'use' as const, obj: o.id, worth: j.coin / 2 })),
      ];
    },
  }, {
    id: S2,
    rounds: 7,
    rules: [`${S2}.groves-boon`, `${S2}.wild-magic-flux`, `${FX}.warden`],
    // 12143: "The winner chooses an 8"x8" corner zone. The other party deploys in the diagonally opposite corner."
    deploy: { zones: ['A', 'B'], word: 'corner', edges: true },
    // 12153: none in competitive play.
    exits: (s) => (s.opts.mode === 'pve' ? s.map.zones.x : null),
    // 12111, and 10.6.9 for the Stones. D-864: they are placed before the Monsters (11112, 11113), so Group 1 comes to one of them (12139).
    objects: (a) => {
      const all = a.marks('s'), used = all.slice(0, a.scaled(all.length));
      startNear(a.s, 'g1', used.map((m) => a.mark(m)), 3);
      return [
        ...all.flatMap((at, i) => (used.includes(at) ? [{ at, key: `s${i + 1}`, kind: 'stone', name: 'Standing Stone', primary: true, acts: [`${FX}.stone#act.activate`] }] : [])),
        ...['c1', 'c2'].map((at) => ({ at, kind: 'chest', name: 'Treasure Chest', rolls: { mode: 'dis' as const } })),
      ];
    },
    // 12135: the Warden comes later, and keeps room under the limit of six Groups.
    reserve: 1,
    random: [{ at: 'g1' }, { at: 'g2' }, { at: 'g3' }],
    clock: 'clock.swarm',
    judge: {
      out: 'one',
      done: (j) => majority(j, 0),
      ends: (j) => (j.sides().some((side) => majority(j, side)) ? 'A party has claimed a majority of the Standing Stones.' : null),
      winner: (j) => { const d = claimed(j, 0) - claimed(j, 1); return d ? (d > 0 ? 0 : 1) : null; },
      // 12147: each claimed stone is worth 2 x (2 + 4 x APL) Coins at the adventure's end.
      pay: (j) => { for (const side of j.sides()) if (claimed(j, side)) j.pay(side, 2 * j.coin * claimed(j, side), 'Claimed Standing Stones'); },
      // 12157: the winner is by Stones, then by Coin Value, which the layer compares. Nothing else is printed.
      tie: () => 0,
      progress: (j) => [
        ...j.sides().map((side) => ({ label: 'Standing Stones claimed', n: claimed(j, side), of: Math.floor(j.objs('stone').length / 2) + 1, side })),
        ...j.sides().map((side) => ({ label: 'Coin Value', n: j.worth(side), side })),
      ],
    },
    goals: (j, side) => {
      const done = j.pve && majority(j, 0), warden = j.foes(WARDEN)[0];
      return [
        ...(done ? j.heroes(side).filter((h) => h.at === 'in').map((h) => ({ k: 'exit' as const, who: h.id, worth: 6 * j.coin }))
          : j.objs('stone').filter((o) => !o.gone && !o.x?.claim).map((o) => ({ k: 'use' as const, obj: o.id, worth: 4 * j.coin }))),
        ...j.objs('chest').filter((o) => !o.gone).map((o) => ({ k: 'use' as const, obj: o.id, worth: j.coin / 2 })),
        ...(warden && !j.slain(WARDEN) ? [{ k: 'kill' as const, u: warden.id, worth: j.coin }] : []),
      ];
    },
  }],
  ops: {
    /** 12053: which enemy dealt damage to the Boar last (no other Monster, and not the Boar): their id + 1. -1: there was only a loss of HP so far, which is no damage (1570). */
    greenmark1Hurt(g, f) {
      const c = f.v.c as Ctx, b = g.s.units[c.self], hurt = (f.v.a as { loss?: number } | undefined)?.loss !== 1;
      if (hurt || !b.x?.hurtBy) { (b.x ??= {}).hurtBy = hurt ? c.tgt + 1 : -1; touch(g.s); }
      return g.pop();
    },
    /** 12123, 12135: who last tried a Stone. 12147: a success claims it for their party. */
    greenmark2Touch(g, f) {
      const c = f.v.c as Ctx, u = g.s.units[c.self];
      (u.x ??= {}).stoneAt = g.s.scen.stoneTries = Number(g.s.scen.stoneTries ?? 0) + 1;
      const first = g.s.scen.wardenCame ? 0 : 1;
      g.s.scen.wardenCame = 1;
      touch(g.s);
      return g.pop({ names: { first } });
    },
    greenmark2Claim(g, f) {
      const c = f.v.c as Ctx, u = g.s.units[c.self], o = atHand(g, c);
      o.owner = u.side as Side;
      (o.x ??= {}).claim = 1;
      o.name = `Standing Stone (claimed by ${g.s.parties[u.side as Side]!.name})`;
      touch(g.s);
      g.emit('note', { k: 'text', text: `${u.name} claims a Standing Stone.` });
      return g.pop();
    },
    /** 12151, a 2 on the 1d3, and D-867: only for a Power that targets exactly one combatant. Another within 3" of them, who is legal for the Power beside its other targets, takes their place wherever the Power chose them (each missile of an Arcane Salvo). */
    greenmark2Flux(g, f) {
      const c = f.v.c as Ctx, s = g.s, cast = s.stack.find((x) => x.op === 'cast' && x.v.sid === c.src), src = g.srcOpt(c.src!);
      const v = cast?.v as { p: string; emp?: number; sel: Sel[]; c: Ctx } | undefined, specs = v ? specsOf(C.powers.get(v.p)!.spec, v.emp ?? -1) : [];
      const i = v ? specs.findIndex((t, k) => t.t === 'unit' && !!v.sel[k]?.u?.length) : -1;
      if (!v || !src || i < 0 || new Set(v.sel.flatMap((q) => q.u ?? [])).size !== 1) return g.pop();
      const from = v.sel[i].u![0], o = s.units[from];
      // Nobody twice in one choice. Whether two choices may name the same one is for the Power to say (`distinct`).
      const twice = (x: number): boolean => x === from || v.sel.some((q) => q.u?.includes(from) && q.u.includes(x));
      const swap = (a: number[], to: number): number[] => a.map((x) => (x === from ? to : x)), other = (to: number): Sel[] => v.sel.map((q) => (q.u ? { ...q, u: swap(q.u, to) } : q));
      const l = s.units.filter((x) => x.at === 'in' && x.kind !== 'thing' && !twice(x.id) && distHalf(s.map.w, o.sq, o.sz, x.sq, x.sz) <= 6 && selNo(s, s.units[c.self], specs, other(x.id), v.c) === null);
      if (!l.length) return g.pop();
      const to = l[g.rd(l.length, 'Wild Magic Flux', l.map((x) => x.name))].id;
      v.sel = other(to);
      src.tg = [...new Set(swap(src.tg, to))]; src.aff = [...new Set(swap(src.aff, to))];
      g.emit('note', { k: 'redirect', src: src.id, u: from, to, ent: `${S2}.wild-magic-flux` });
      touch(s);
      return g.pop();
    },
  },
  fns: { greenmark2Power: (_c: ECtx, id: unknown) => (isScroll(String(id)) ? 0 : 1) },
  specs: {
    // 12147: "A Hero adjacent to a Standing Stone uses Interact [2 AP] and makes a SPI Check." 12135: the first Interact brings the Warden, beside the Stone, or where there is no room to the nearest legal space within 2" (11037).
    [`${FX}.stone`]: {
      name: 'Standing Stone',
      acts: [{ id: 'activate', name: 'Activate the Standing Stone', cost: { ap: 2 }, interact: true, harmful: false, if: "self.hero && self.contests && !o('claim')", needs: [["!o('claim')", "This Stone is claimed already."]], do: [
        { op: 'custom', fn: 'greenmark2Touch' },
        { op: 'arrive', if: "n('first')", units: [{ m: WARDEN }], at: 'obj', within: 'adj', awake: true, key: 'warden', name: 'Antlered Warden', cv: true },
        { op: 'check', who: 'self', ab: 'SPI', pass: [{ op: 'custom', fn: 'greenmark2Claim' }, { op: 'tally', key: CLAIM }] },
      ] }],
    },
    // 12119: "6" (ignores forest Difficult Terrain)". All the forest ground is natural. Given wherever the Warden is placed, also when they found no room at first and come later (11039).
    [`${FX}.warden`]: { name: 'The Antlered Warden', on: [{ at: 'placed', who: 'any', if: `self.key == '${WARDEN}' && !has(self, '${FX}.forest-stride')`, do: [{ op: 'grant', to: 'self', rule: `${FX}.forest-stride`, until: 'adventure' }] }] },
    [`${FX}.forest-stride`]: { name: 'Forest Stride', mods: [{ q: 'ignoreTerrain', v: 'natural' }] },
    // 12133.
    [`${WARDEN}.fey-resistance`]: { name: 'Fey Resistance', mods: [{ q: 'resist', v: 'arcane' }, { q: 'condImmune', v: 'frightened sleeping' }] },
    [`${S2}.activating-a-standing-stone`]: { name: 'Activating a Standing Stone' },
    [`${S2}.groves-boon`]: {
      name: "Grove's Boon",
      on: [{ at: 'tally', who: 'any', if: `kind == '${CLAIM}'`, do: [{ op: 'choose', title: "Grove's Boon", opts: [
        { label: 'Heal 1d6 HP', do: [{ op: 'heal', to: 'self', roll: '1d6' }] },
        { label: 'Regain 1d4 NRG', do: [{ op: 'nrg', to: 'self', n: '1d4' }] },
      ] }] }],
    },
    [`${S2}.wild-magic-flux`]: {
      // D-867: a Power, not a scroll.
      name: 'Wild Magic Flux',
      on: [{ at: 'castDeclared', who: 'any', if: "self.hero && fn('greenmark2Power', kind) && nearObj(self, 'stone', 6)", do: [{ op: 'table', die: 6, rows: [[1, 1, [{ op: 'table', die: 3, rows: [
        [1, 1, [{ op: 'lose', to: 'self', roll: '1d4' }]],
        [2, 2, [{ op: 'custom', fn: 'greenmark2Flux' }]],
        [3, 3, [{ op: 'nrg', to: 'self', n: -1 }]],
      ] }]]] }] }],
    },
    // 12123: "the valid Hero who most recently activated or attempted to activate a Standing Stone".
    [`${WARDEN}.target-priority`]: { mods: [{ q: 'priority', v: "tgt.x('stoneAt')", if: "tgt.hero && tgt.x('stoneAt') > 0" }] },
    [`${WARDEN}.entangling-roots`]: { acts: [{ id: 'step', cost: {}, target: [{ t: 'unit', who: 'enemy', range: 8, if: 'tgt == self.primary && !tgt.immobilized' }], do: [{ op: 'cond', to: 'tgt', c: 'immobilized' }] }] },
    [`${S}.claiming-the-pelt`]: {
      name: 'Claiming the Pelt',
      on: [{ at: 'zeroAfter', who: 'any', if: `self.key == '${BOAR}'`, once: 'adventure', do: [{ op: 'object', how: 'place', at: 'sq:self', kind: 'objective', key: 'pelt', name: 'Pristine Boar Pelt', carry: true, cv: '5 * coin', pass: true, x: { primary: 1 } }] }],
    },
    [`${BOAR}.target-priority`]: { mods: [{ q: 'priority', v: 1, if: "self.x('hurtBy') == tgt.id + 1 || (self.x('hurtBy') == 0 && tgt == self.lastHit)" }] },
    [`${FX}.hunters`]: { name: 'Hunters of the Boar', on: [
      { at: 'damaged', who: 'any', if: `self.key == '${BOAR}' && tgt >= 0 && enemy(self, tgt)`, do: [{ op: 'custom', fn: 'greenmark1Hurt' }] },
      { at: 'lostHp', who: 'any', if: `self.key == '${BOAR}'`, do: [{ op: 'custom', fn: 'greenmark1Hurt', a: { loss: 1 } }] },
    ] },
    // "moves at least 4" in a straight line before making a Gore attack in the same activation": in whatever direction, so the Trample counts too.
    [`${BOAR}.ferocious-charge`]: { name: 'Ferocious Charge', on: [{ at: 'moveEnd', if: "self.acting && e('run') >= 4", do: [{ op: 'grant', to: 'self', until: 'curActEnd', rule: { name: 'Ferocious Charge', mods: [{ q: 'dmg', v: '1d6', if: 'atk.attack' }] } }] }] },
    [`${BOAR}.trample`]: {
      name: 'Trample',
      on: [{ at: 'actStart', do: [
        // Enraged Bellow (12062) comes first and turns this Trample.
        { op: 'if', if: `has(self, '${FX}.fury') && !has(self, '${FX}.bellowed')`, then: [
          { op: 'grant', to: 'self', rule: `${FX}.bellowed`, until: 'adventure' },
          { op: 'wake', who: 'all' },
          { op: 'grant', to: 'self', rule: `${FX}.raging`, until: 'curActEnd' },
        ] },
        { op: 'if', if: 'self.primary >= 0 && !self.engaged', then: [
          { op: 'if', if: `has(self, '${FX}.raging')`,
            then: [{ op: 'move', who: 'self', d: 'self.spd', dir: 'random', straight: true, must: true, through: true }],
            else: [{ op: 'move', who: 'self', d: 'self.spd', toward: 'self.primary', straight: true, must: true, through: true }] },
          { op: 'each', of: '$passed', if: 'enemy(self, tgt)', do: [{ op: 'damage', to: 'tgt', roll: '1d8 + apl / 2', type: 'blunt', as: 'hurt' }, { op: 'cond', to: 'tgt', c: 'prone', if: "n('hurt') > 0" }] },
        ] },
      ] }],
    },
    [`${BOAR}.enraged-bellow`]: {
      name: 'Enraged Bellow',
      on: ['damaged' as const, 'lostHp' as const].map((at) => ({ at, if: `self.hp > 0 && self.hp * 4 <= self.maxHp && !has(self, '${FX}.fury')`, do: [{ op: 'grant' as const, to: 'self', rule: `${FX}.fury`, until: 'adventure' as const }] })),
    },
    [`${FX}.fury`]: { name: 'About to Bellow' },
    [`${FX}.bellowed`]: { name: 'Has Bellowed' },
    // Not the name of the ability itself: of two rules with one name on one combatant, one counts.
    [`${FX}.raging`]: { name: 'Bellowing', mods: [{ q: 'dmgAdv', if: 'atk.attack' }] },
    [`${BOAR}.thick-hide`]: { name: 'Thick Hide', mods: [{ q: 'reduce', v: 2, if: 'atk.ranged && atk.weapon' }] },
  },
  numbers: {
    [`${BOAR}.enraged-bellow`]: '4: a quarter is 25%.', [`${BOAR}.target-priority`]: 'A rank, and who: their id and 1.',
  },
} satisfies ScenarioFile;
