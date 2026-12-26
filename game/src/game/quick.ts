// A battle that is over at once, for tests and for the hidden hook: nobody plays it, and it is no part of the game.
import { cloneState } from '../engine/clone.ts';
import type { Json, State } from '../engine/types.ts';

export interface Ending { grade?: string; winner?: 0 | 1 | -1; /** Coins that the party secured, by their source. */ coins?: [why: string, n: number][]; /** Wounds to add, by the place of the Hero in the party. The third kills. */ wounds?: Record<number, number>; injuries?: Record<number, number>; /** The other party: its coins, and who dies. */ rivals?: { coins?: number; dead?: number[] }; dead?: number[] }
export function ended(was: State, o: Ending = {}): State {
  const s = cloneState(was), rival = !!s.parties[1], winner = o.winner ?? 0, lines = (o.coins ?? [['The primary objective', 9], ['Monsters defeated', 4]]).map(([why, n]) => ({ why, n, kind: 'other', kept: true })), sum = lines.reduce((n, l) => n + l.n, 0);
  s.ask = null; s.stack = []; s.phase = 'over'; s.active = -1; s.round = Math.max(4, s.round);
  for (const u of s.units) if (u.side !== 2 && u.at !== 'dead') u.at = 'escaped';
  s.parties[0]!.heroes.forEach((id, i) => {
    const u = s.units[id], w = o.wounds?.[i] ?? 0;
    u.wounds += w; if (w) { u.hp = 0; u.at = 'in'; }
    if (o.injuries?.[i]) u.injuries = [...new Set([...u.injuries, o.injuries[i]])];
    if (o.dead?.includes(i) || u.wounds >= 3) { u.at = 'dead'; u.hp = 0; if (u.sq < 0) u.sq = s.map.w * 12 + 9 + i; }
  });
  const foe = rival ? o.rivals?.coins ?? 0 : 0;
  if (rival) for (const i of o.rivals?.dead ?? []) { const u = s.units[s.parties[1]!.heroes[i]]; u.at = 'dead'; u.hp = 0; if (u.sq < 0) u.sq = s.map.w * 12 + 24 + i; }
  const account = { coins: sum, cut: 0, items: [], lines };
  s.over = { winner, grade: o.grade ?? (rival ? 'win' : 'major'), why: 'The battle was ended by the test hook', coins: [sum, foe], detail: { accounts: [account, rival ? { coins: foe, cut: 0, items: [], lines: foe ? [{ why: 'The primary objective', n: foe, kind: 'other', kept: true }] : [] } : null], secondaries: [], round: s.round } as unknown as Json };
  return s;
}
