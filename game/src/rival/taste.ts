// The levels and the styles, as tables of numbers. A level says how well the rival thinks, and nothing else: rules, dice, and what it knows are the same
// for all four. A style is a set of multipliers on what things are worth, and the intents that it likes. Neither names an entry of the book.

export type Level = 'recruit' | 'veteran' | 'captain' | 'warlord';
export type Style = 'coinhounds' | 'wolf-pack' | 'shieldwall' | 'skirmishers' | 'carrion-crows' | 'hexers';
/** What a Hero has in mind for the round. */
export type Intent = 'grab' | 'carry' | 'focus' | 'kite' | 'hold' | 'support' | 'intercept' | 'lure' | 'extract';

/** Multipliers on what the scripted player counts. 1 is its own opinion. */
export interface Taste {
  /** Coins and objectives, the fall of an enemy, one's own skin, and AP that are kept for Reactions. */
  coin: number; blood: number; care: number; keep: number;
  /** Conditions, areas, and ground that is made hard to stand on. */
  hex: number; area: number;
  /** Being out of reach, with Cover or height, for whoever shoots. In points, not a multiplier: 0 is no opinion. */
  far: number;
  /** Monsters on somebody else's heels. In points: 0 is no opinion. */
  lure: number;
  /** How much sooner a target is struck that all can reach, or that is hurt already. In points: 0 is no opinion. */
  focus: number;
  /** Fear of waking those who sleep. */
  wake: number;
  /** Standing close to friends. In points for each of the first two: 0 is no opinion. */
  near: number;
  /** Going home with what one has while others stay for more. In points: 0 is no opinion. */
  early: number;
}
export const PLAIN: Taste = { coin: 1, blood: 1, care: 1, keep: 1, hex: 1, area: 1, far: 0, lure: 0, focus: 0, wake: 1, near: 0, early: 0 };

export interface Skill {
  /** Squares that are looked at closely, and sequences of actions that are kept from one step of the search to the next. */
  squares: number; beam: number;
  /** Plans that are played out, and samples for each of the best of them. 0: whatever looks best is done. */
  plans: number; samples: number;
  /** How far they are played: 0 to the end of its own activation, 1 through the reply, 2 through the Monster Phase. */
  look: number;
  /** Points by which it may misjudge a plan. */
  noise: number;
  /** 0 every Hero for themselves, 1 one target for all, 2 who does what is shared out, 3 and the enemy's plans are spoiled as well (no level does: together with `react` 3 it seemed to lose games). */
  team: number;
  /** 0 only what is obvious, 1 a simple price, 2 what the AP would really do, 3 and AP are kept on purpose. */
  react: number;
  /** How much of the danger it sees: a short-sighted player walks into the open. */
  sees: number;
  /** How much of what the scenario pays for it sees: a short-sighted player fights for a fight's sake. */
  aims: number;
  /** Points by which it thinks too little of its Powers, abilities, and items: whoever is new to the game forgets what stands on the sheet. */
  forgets: number;
  /** Work that one question may take on copies of the battle before the best plan so far is taken: a position that is judged is 1, on the map of the first scenario. */
  nodes: number;
  /** As many games played out as the first look at a plan counts for. The dice of two or three games say little about a plan that looks bad. */
  trust: number;
}
export const LEVELS: Record<Level, Skill> = {
  recruit: { squares: 3, beam: 0, plans: 0, samples: 0, look: 0, noise: 56, team: 0, react: 0, sees: 0, aims: 0.65, forgets: 10, nodes: 0, trust: 2 },
  veteran: { squares: 6, beam: 0, plans: 0, samples: 0, look: 0, noise: 16, team: 1, react: 1, sees: 0.3, aims: 1, forgets: 0, nodes: 0, trust: 2 },
  captain: { squares: 8, beam: 1, plans: 3, samples: 3, look: 0, noise: 5, team: 2, react: 1, sees: 0.5, aims: 1, forgets: 0, nodes: 10, trust: 2 },
  warlord: { squares: 8, beam: 2, plans: 5, samples: 10, look: 1, noise: 0, team: 2, react: 2, sees: 1, aims: 1, forgets: 0, nodes: 130, trust: 6 },
};

/** What a Hero is good at, each from 0 to 1. */
export interface Roles { melee: number; ranged: number; guard: number; heal: number; control: number; speed: number }
export interface Manner { taste: Partial<Taste>; likes: Partial<Record<Intent, number>>; /** The party that it suits. */ needs: Partial<Roles> }
export const STYLES: Record<Style, Manner> = {
  coinhounds: { taste: { coin: 1.6, early: 4, blood: 0.8, care: 1.15, wake: 0.9 }, likes: { grab: 2.5, carry: 4, extract: 4 }, needs: { speed: 4, ranged: 1, guard: 1 } },
  'wolf-pack': { taste: { blood: 2.2, care: 0.8, focus: 10, keep: 0.3, coin: 0.85 }, likes: { focus: 5, intercept: 2 }, needs: { melee: 4, speed: 1, control: 1 } },
  shieldwall: { taste: { care: 1.3, keep: 7, near: 2.5, blood: 0.95 }, likes: { hold: 3.5, support: 3 }, needs: { guard: 4, heal: 2, melee: 1 } },
  skirmishers: { taste: { far: 22, near: -1, care: 1.2, area: 1.1 }, likes: { kite: 5, hold: 0.5 }, needs: { ranged: 4, speed: 2 } },
  'carrion-crows': { taste: { lure: 11, wake: 0.2, blood: 0.9, coin: 1.15 }, likes: { lure: 5, intercept: 4 }, needs: { speed: 2, control: 2, ranged: 1 } },
  hexers: { taste: { hex: 9, area: 4, blood: 0.95 }, likes: { support: 0.5, focus: 0.5 }, needs: { control: 4, ranged: 1 } },
};
export const STYLE_LIST = Object.keys(STYLES) as Style[];
export interface Way { first: Style; second?: Style }

/** A first style, and sometimes a second that has a third of the say. */
export function tasteOf(way: Way | null): Taste {
  const out: Taste = { ...PLAIN };
  if (!way) return out;
  for (const [s, part] of [[way.first, way.second ? 0.67 : 1], [way.second, 0.33]] as const) {
    if (!s) continue;
    const t = STYLES[s].taste;
    for (const k in t) { const q = k as keyof Taste; out[q] += (t[q]! - PLAIN[q]) * part; }
  }
  return out;
}
export const liking = (way: Way | null, i: Intent): number => (way ? (STYLES[way.first].likes[i] ?? 0) * (way.second ? 0.67 : 1) + (way.second ? (STYLES[way.second].likes[i] ?? 0) * 0.33 : 0) : 0);
