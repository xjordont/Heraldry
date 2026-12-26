// Wall of Ice (9316): the placement that separates the most enemy combatants from the Gelid Fiend. The vocabulary places walls, but cannot judge what they separate.
import type { Ctx, CustomFile, G, Sq, State, Unit } from '../../src/engine/custom.ts';
import { isEnemy, losToSq } from '../../src/engine/custom.ts';
import { bandsFlat, cellsOf, lineCrosses, los, runCells } from '../../src/engine/geom.ts';
import { G2 } from '../../src/engine/space.ts';
import { layNo } from '../../src/engine/target.ts';

/** R-33: an enemy is separated when the wall blocks the sight line between them (2.7.2): it crosses every line that is clear now. */
function parted(s: State, u: Unit, x: Unit, wall: Sq[]): boolean {
  const { w, h } = s.map, g = G2(s);
  let n = 0;
  for (const a of cellsOf(w, u.sq, u.sz)) for (const b of cellsOf(w, x.sq, x.sz)) if (los(g, a, 1, u.z, b, 1, x.z).ok) { if (!lineCrosses(w, h, a, b, wall)) return false; n++; }
  return n > 0;
}

export default {
  ops: {
    gelidWall(g: G, f) {
      const s = g.s, u = s.units[(f.v.c as Ctx).self], w = s.map.w, h = s.map.h;
      // Every enemy combatant counts, seen or not (D-700), and a Knocked Out Hero is one still (461). Whatever else is at 0 HP has left play (1787).
      const foes = s.units.filter((x) => x.at === 'in' && x.sq >= 0 && x.x?.obj === undefined && (x.hp > 0 || x.kind === 'hero') && isEnemy(s, u, x));
      const p = u.mon?.primary ?? -1;
      let best = -1, out: Sq[][] = [];
      const seen = new Set<string>();
      for (let q = 0; q < w * h; q++) {
        // "With one end adjacent to this Monster."
        if (bandsFlat(w, q, 1, u.sq, u.sz) > 1 || !losToSq(s, u, q, 999)) continue;
        for (let d = 0; d < 8; d++) {
          const cells = runCells(w, h, q, d, 6);
          if (!cells || layNo(s, u, { t: 'area', shape: { wall: 6 } }, cells, f.v.c as Ctx, []) !== null) continue;
          const key = [...cells].sort((a, b) => a - b).join();
          if (seen.has(key)) continue;
          seen.add(key);
          const cut = foes.filter((x) => parted(s, u, x, cells));
          // The most enemies, and among equals the Primary Target (7691).
          const score = cut.length * 2 + (cut.some((x) => x.id === p) ? 1 : 0);
          if (score > best) { best = score; out = []; }
          if (score === best) out.push(cells);
        }
      }
      const pick = out.length ? out[g.rd(out.length, `${u.name}: Wall of Ice`)] : [];
      g.pop({ names: { wallCells: pick } });
    },
  },
} satisfies CustomFile;
