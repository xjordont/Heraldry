// The Broken Courier (A.4): the first game.
import { canPlace, distHalf } from '../engine/geom.ts';
import { moved, touch } from '../engine/query.ts';
import { stand } from '../engine/setup.ts';
import { adj, G2, occ, on } from '../engine/space.ts';
import type { Unit } from '../engine/types.ts';
import { placesOf } from './placing.ts';
import type { ScenarioFile } from './types.ts';

const L = 'scn.learn-1';
export default {
  batch: 'learn-1',
  source: '16229-16262',
  scenarios: [{
    id: L,
    rounds: 4,
    rules: ['rule.a-9'],
    deploy: { zones: ['A', 'B'], word: 'short edge' },
    // 16249, D-1097: only whoever carries the Satchel (1374).
    exits: (s, u) => (u.carry.some((i) => s.objs[i].name === 'Dispatch Satchel') ? s.map.zones.x : null),
    objects: () => [
      { at: 'sat', kind: 'objective', name: 'Dispatch Satchel', carry: `${L}.dispatch-satchel#act.take`, cv: '8', primary: true, x: { here: 1 } },
      { at: 'chest', kind: 'chest', name: 'Treasure Chest', acts: [`${L}.treasure-chest#act.open`] },
    ],
    groups: () => [{ name: 'Dire Wolves', awake: true, guard: 'sat', units: ['w1', 'w2', 'w3', 'w4'].map((at) => ({ m: 'mon.learn.dire-wolf', at })) }],
    judge: {
      out: 'one',
      done: (j) => j.took('sat') === 0,
      ends: (j) => (j.took('sat') >= 0 ? 'The Dispatch Satchel has left the battlefield.' : null),
      winner: (j) => { const w = j.took('sat'); return w < 0 ? null : (w as 0 | 1); },
      // Whoever carries it, then the side with more surviving Heroes: also those who have walked off the battlefield alive.
      tie: (j, side) => (j.bearer('sat')?.side === side ? 100 : 0) + j.left(side).length + j.escaped(side).filter((u) => u.hp > 0).length,
      progress: (j) => j.sides().map((side) => ({ label: 'Coin Value', n: j.worth(side), side })),
    },
    // 16237: the group maker spreads a Group out; each wolf stands on its own mark, within 2" of the Satchel.
    ready: (a) => {
      a.s.units.filter((u) => u.kind === 'monster').forEach((u, i) => { if (canPlace(G2(a.s), occ(a.s), a.mark(`w${i + 1}`), u.sz, u.id)) stand(a.s, u, a.mark(`w${i + 1}`)); });
      moved(a.s); touch(a.s);
    },
    goals: (j, side) => {
      const sat = j.obj('sat'), chest = j.obj('chest'), b = j.bearer('sat');
      return [
        ...(sat && !sat.gone ? [b?.side === side ? { k: 'exit' as const, who: b.id, worth: 8 } : { k: b ? 'deny' as const : 'carry' as const, obj: sat.id, ...(b ? { u: b.id } : {}), worth: 8 }] : []),
        ...(chest && !chest.gone ? [{ k: 'use' as const, obj: chest.id, worth: 1 }] : []),
      ];
    },
  }],
  fns: {
    /** 16383: an Engaged wolf that is Engaged with the bearer of the Satchel takes nobody else, whatever their HP. */
    wolfSkips: (c) => {
      const s = c.s, u = s.units[c.self], has = (x: Unit): boolean => x.carry.some((i) => s.objs[i]?.key === 'sat');
      return u && s.units[c.tgt] && !has(s.units[c.tgt]) && s.units.some((x) => on(x) && x.hp > 0 && x.kind === 'hero' && has(x) && adj(s, u, x)) ? 1 : 0;
    },
    /** 16378 and 16385: the bearer of the Satchel, then whoever is within 6" of the centre. An Engaged wolf looks only for the bearer, and then at HP. */
    wolfRank: (c) => {
      const s = c.s, t = s.units[c.tgt], u = s.units[c.self];
      if (!t) return 0;
      if (t.carry.some((i) => s.objs[i]?.key === 'sat')) return 2;
      if (s.units.some((x) => on(x) && x.hp > 0 && x.kind === 'hero' && adj(s, u, x))) return 0;
      return placesOf(s, 'centre').some((q) => distHalf(s.map.w, q, 1, t.sq, t.sz) <= 12) ? 1 : 0;
    },
  },
  ops: {
    /** 16381 to 16389: after the lower HP comes Random Determination, without the most recent attacker of the full rules (7685). */
    wolfForgets(g) { g.drop(); for (const x of g.s.units) if (x.mon) { x.mon.lastHit = -1; delete x.mon.hits; } },
  },
  numbers: { 'rule.a-9': 'farther than any two squares of the battlefield: the priority names Heroes at any distance, seen or not (16385 to 16389)' },
  specs: {
    'rule.a-9': { name: 'The Dire Wolves', on: [{ at: 'damaged', who: 'any', if: 'it.side == 2', do: [{ op: 'custom', fn: 'wolfForgets' }] }], mods: [{ q: 'perception', type: 'sense', v: 99, if: 'self.side == 2 && !tgt.hiddenOrInvisible' }, { q: 'priority', v: "fn('wolfRank')", if: "self.side == 2" }, { q: 'priority', v: 'never', if: "self.side == 2 && fn('wolfSkips')" }] },
    [`${L}.dispatch-satchel`]: { name: 'Dispatch Satchel', acts: [{ id: 'take', name: 'Pick up the Satchel', cost: { ap: 1 }, harmful: false, if: "fn('mayTake') && !self.engaged", do: [{ op: 'custom', fn: 'pickUp' }] }] },
    [`${L}.treasure-chest`]: { name: 'Treasure Chest', acts: [{ id: 'open', name: 'Open the Chest', cost: { ap: 1 }, harmful: false, if: 'self.hero && !self.engaged', do: [{ op: 'coins', n: 1, why: 'Treasure Chest', kind: 'loot' }, { op: 'custom', fn: 'takeAway' }] }] },
  },
} satisfies ScenarioFile;
