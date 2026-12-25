// The Triumph Finale (11.5.4), the last expedition of a solo campaign: when it may be attempted, what is rolled for it, and what follows it.
// The battle itself is src/scenarios/triumph.scn.ts.
import type { Climate } from '../engine/types.ts';
import { apl } from '../setup/advance.ts';
import { DB, defOps, K, NotBuilt, WAIT, type Handler } from './core.ts';
import { CLIMATES } from './expedition.ts';
import type { Adventure } from './types.ts';

/** `prepare` settles the Climate, the ground, the Weather, the Boss, and the objective: adv.climate, adv.scenario, adv.weather, and adv.finale. */
export const FINALE: { prepare: Handler | null } = { prepare: null };
const finaleNo = (k: K): string | null => {
  const p = k.party(0), n = apl(k.crew(0).map((m) => m.hero));
  return new Set(p.comps).size < 5 ? 'The Finale needs five completed Components.' : n < 9 ? `The Finale needs APL 9 or 10, and this party has APL ${n}.` : null;
};
/** The variants by which the battle knows its ground and its Boss. Normal Secondary Objectives are ignored (15830). */
export const finaleWords = (v: Adventure): string[] => (v.finale?.ground ? [`ground:${v.finale.ground}`, `boss:${v.finale.boss}`, 'sec:none'] : []);
/** The Monster behind a row of the Triumph Boss table. */
export const bossOf = (row: string): string => row.replace('tboss.', 'mon.');

FINALE.prepare = (k, f) => {
  const v = k.c.adv!, SETUP = 'rule.11-5-4.triumph-setup', dice = { id: 'roll', label: 'Roll for it' };
  // 15834: the Climate, and one of its Core Scenarios for the ground. Either is chosen or rolled.
  const c = k.one(f, 'climate', { side: 0, at: 'climate', title: 'In which Climate is the Triumph Finale?', ent: 'rule.10-1-1', options: [...CLIMATES.map(([id, label]) => ({ id, label })), dice] });
  if (!c) return WAIT;
  const at = (c === 'roll' ? CLIMATES[k.roll(f, 'climate', 6, 'Climate', 'rule.10-1-1') - 1][0] : c) as Climate, l = Array.from({ length: 6 }, (_, i) => `scn.${at}-${i + 1}`);
  const pick = k.one(f, 'ground', { side: 0, at: 'scenario', title: 'Which Core Scenario gives the battlefield?', ent: SETUP, options: [...l.map((id) => ({ id, label: DB.scenarios.get(id).name, ent: id })), dice] });
  if (!pick) return WAIT;
  let ground = pick;
  if (pick === 'roll') {
    ground = l[k.roll(f, 'scenario', 6, 'Core Scenario', 'rule.10-1-1') - 1];
    // 15815: a rolled one that was the last to be played is rolled again, once.
    if (ground === k.c.past[k.c.past.length - 1]?.scenario) ground = l[k.roll(f, 'again', 6, 'Core Scenario', 'rule.10-1-1') - 1];
  }
  v.climate = at;
  // The battle rolls the Weather, unless something from the campaign changes that roll.
  if (!k.call(f, 'weather', 'weather', {})) return WAIT;
  const n = k.roll(f, 'boss', 20, 'Triumph Boss', 'rule.11-5-4.triumph-boss-table'), all = [...DB.triumphBosses.all].sort((a, b) => a.roll - b.roll);
  let row = all.find((b) => b.roll === n)?.id;
  if (!row) { const a = k.one(f, 'choice', { side: 0, at: 'boss', title: 'Which Triumph Boss do you face?', ent: 'rule.11-5-4.party-choice', options: all.map((b) => ({ id: b.id, label: b.name, ent: b.id })) }); if (!a) return WAIT; row = a; }
  const goal = k.roll(f, 'objective', 10, 'Triumph Objective', 'rule.11-5-4.triumph-objective-table');
  v.scenario = DB.triumphObjectives.all.find((x) => x.n === goal)!.id;
  v.finale = { ground, boss: bossOf(row) };
};
defOps({
  /** 15821: as soon as five Components stand and the Active Party has APL 9 or 10. */
  'finale.ask'(k, f) {
    if (k.rival || finaleNo(k)) return;
    const a = k.one(f, 'go', { side: 0, at: 'finale', title: 'Attempt the Triumph Finale? It is the last expedition: who loses it loses the campaign.', ent: 'rule.11-5-4', options: [{ id: 'yes', label: 'Attempt the Finale', ...(FINALE.prepare ? {} : { no: 'The Triumph Finale is not built.' }) }, { id: 'no', label: 'Not yet' }] });
    if (!a) return WAIT;
    if (a === 'yes') k.c.adv!.finale = {};
  },
  'finale.prepare'(k, f) { if (!k.c.adv!.finale) return; if (!FINALE.prepare) throw new NotBuilt('The Triumph Finale'); return FINALE.prepare(k, f); },
  /** 15873 to 15875: victory is Triumph. After a defeat there is no Journey, no Aftermath, and no Town. */
  'finale.end'(k) {
    const v = k.c.adv!;
    if (!v.finale) return;
    const r = v.result!, won = r.winner === 0, p = k.party(0);
    // The dead do not share in it (15212).
    for (const e of r.sides[0]!.heroes) if (e.at === 'dead' || e.wounds >= 3) k.die(0, e.id, `Died in ${k.name(v.scenario)}`, v.scenario, { round: r.round, sq: e.sq });
    return k.end(won ? [p.side] : [], won ? `${p.name} wins the Triumph Finale.` : `The Triumph Finale is lost: ${r.why}`, won ? 'rule.11-1-5.triumph' : 'rule.11-5-4.defeat');
  },
});
