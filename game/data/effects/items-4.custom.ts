// Gloves of Legendary Evasion (4855): which Checks are "to escape or avoid Areas of Effect" when no Source with an area asks for them.
import { C, cells, zoneCells, type CustomFile, type ECtx } from '../../src/engine/custom.ts';

/** The ground and the sky are no Areas of Effect (475). */
const GROUND: ReadonlySet<unknown> = new Set(['terrain', 'weather']);
/** Is this the program of a printed Aura (475), and not of a "within X"? */
function auraOf(path: string): boolean {
  const m = /^(.*?)#aura\.(\d+)/.exec(path);
  return !!m && !!C.rules.get(m[1])?.aura[Number(m[2])]?.area;
}
export default {
  fns: {
    /**
     * Does this Check come from an area that was laid, from a zone that somebody made, or from a printed Aura (475)? Such a rule asks without a Source.
     * The program that asks is on the stack, so it does not matter that the area has moved them out before they roll (4219).
     */
    'items-4.area'(c: ECtx): number {
      const ent = c.e?.ent as string | undefined, s = c.s, u = s.units[c.self];
      if (!ent || !u || GROUND.has(c.e?.what)) return 0;
      const here = cells(s, u), inside = (own: (r: string, e: string | undefined) => boolean): boolean => s.zones.some((z) => z.own >= 0 && own(z.r, z.ent ?? C.rules.get(z.r)?.ent) && zoneCells(s, z).some((q) => here.includes(q)));
      for (let i = s.stack.length - 1; i >= 0; i--) {
        const f = s.stack[i], path = f.op === 'prog' ? f.v.ps?.[0]?.p as string | undefined : undefined;
        if (path === undefined || (f.v.c?.ent ?? path.split('#')[0]) !== ent) continue;
        const n = f.v.c.names as Record<string, unknown> | undefined;
        if ((n?.area as number[] | undefined)?.includes(u.id) || auraOf(path)) return 1;
        return (n?.home !== undefined && f.v.c.own >= 0) || inside((r) => !!r && path.startsWith(`${r}#`)) ? 1 : 0;
      }
      // A forecast has no program on the stack yet.
      return inside((_, e) => e === ent) ? 1 : 0;
    },
  },
} satisfies CustomFile;
