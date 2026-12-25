// The Triumph Finale (11.5.4), the last expedition of a solo campaign. Its bosses and objectives are not built: they go into FINALE.
import { apl } from '../setup/advance.ts';
import { defOps, K, NotBuilt, WAIT, type Handler } from './core.ts';

/** `prepare` rolls for the Climate, the ground, the Boss, and the objective, and settles adv.scenario, adv.climate, adv.weather, and adv.finale. The handler may ask. */
export const FINALE: { prepare: Handler | null } = { prepare: null };
const finaleNo = (k: K): string | null => {
  const p = k.party(0), n = apl(k.crew(0).map((m) => m.hero));
  return new Set(p.comps).size < 5 ? 'The Finale needs five completed Components.' : n < 9 ? `The Finale needs APL 9 or 10, and this party has APL ${n}.` : null;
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
