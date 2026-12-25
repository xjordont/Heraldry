// What a party could carry or lead out of an adventure besides what the primary objective asks for: treasure, relics, clues, captives, and carried objects (15525, 15528).
import { C } from '../engine/content.ts';
import { on } from '../engine/space.ts';
import type { State } from '../engine/types.ts';
import { DEF, SCN } from './registry.ts';

/** Is there anything of this kind in the adventure? For a state whose board has been laid out. */
export function spoils(s: State): boolean {
  const def = DEF.of(s), sec = ((s.scen.sec ?? []) as string[]).map((id) => SCN.secondaries.get(id)), seen = new Set<string>();
  if (def?.spoils || sec.some((x) => x?.spoils)) return true;
  // Treasure rolls become a bundle that is carried in solo and cooperative play, and where the scenario says so. Otherwise they count at once, and nobody extracts them.
  const loot = s.opts.mode === 'pve' || !!def?.carryLoot;
  /** Does a program bring something? The words of the vocabulary that do: treasure, a new object that can be carried, and somebody who belongs to a Secondary Objective. */
  const brings = (x: unknown, sec: boolean): boolean => {
    if (Array.isArray(x)) return x.some((y) => brings(y, sec));
    if (!x || typeof x !== 'object') return false;
    const o = x as Record<string, any>;
    if (o.op === 'treasure' && (loot || o.carried) && !o.banked) return true;
    if (o.op === 'object' && o.carry && !o.x?.primary && !o.primary) return true;
    if (o.op === 'arrive' && o.npc && sec) return true;
    return Object.values(o).some((y) => brings(y, sec));
  };
  const rule = (r: string | undefined): boolean => { const id = r?.split('#')[0] ?? ''; if (!id || seen.has(id)) return false; seen.add(id); return brings(C.rules.get(id)?.spec, id.startsWith('sec.')); };
  return s.objs.some((o) => !o.gone && !o.x?.primary && (!!o.x?.carry || (loot && !o.x?.banked && o.x?.mode !== undefined) || (o.acts ?? []).some(rule) || rule(o.r)))
    || s.units.some((u) => (u.kind === 'npc' && on(u) && !!u.x?.sec) || (u.side === 2 && u.rules.some((x) => rule(x.r))))
    || s.global.some((x) => rule(x.r));
}
