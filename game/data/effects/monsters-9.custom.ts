// Wall of Ice (9316): the placement that separates the most enemy combatants from the Gelid Fiend. The vocabulary places walls, but cannot judge what they separate.
import type { Ctx, CustomFile, G, Sq, Unit } from '../../src/engine/custom.ts';
import { isEnemy, losToSq, unseen } from '../../src/engine/custom.ts';
import { bandsFlat, cellsOf, runCells } from '../../src/engine/geom.ts';
import { layNo } from '../../src/engine/target.ts';

/** The centre of a body, in half squares. */
const centre = (w: number, u: Unit): [number, number] => {
  const l = cellsOf(w, u.sq, u.sz), a = l[0], b = l[l.length - 1];
  return [(a % w) + (b % w) + 1, Math.floor(a / w) + Math.floor(b / w) + 1];
};
/** R-33: whether the straight line between two centres crosses the wall, or slips between two of its squares at a corner. */
function crosses(w: number, a: [number, number], b: [number, number], wall: Sq[]): boolean {
  const side = (x: number, y: number): number => Math.sign((b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0]));
  const within = (i: 0 | 1, lo: number, hi: number): boolean => Math.max(a[i], b[i]) > lo && Math.min(a[i], b[i]) < hi;
  return wall.some((q) => {
    const x = 2 * (q % w), y = 2 * Math.floor(q / w), s = [side(x, y), side(x + 2, y), side(x, y + 2), side(x + 2, y + 2)];
    if (within(0, x, x + 2) && within(1, y, y + 2) && s.includes(1) && s.includes(-1)) return true;
    // A corner that this square shares with a diagonal neighbour in the wall.
    return wall.some((p) => {
      const dx = (p % w) - (q % w), dy = Math.floor(p / w) - Math.floor(q / w);
      if (Math.abs(dx) !== 1 || dy !== 1) return false;
      const cx = x + (dx > 0 ? 2 : 0), cy = y + 2;
      return side(cx, cy) === 0 && within(0, cx - 1, cx + 1) && within(1, cy - 1, cy + 1);
    });
  });
}

export default {
  ops: {
    gelidWall(g: G, f) {
      const s = g.s, u = s.units[(f.v.c as Ctx).self], w = s.map.w, h = s.map.h;
      // A Knocked Out Hero is an enemy combatant still (461), as for an Area of Effect. Whatever else is at 0 HP has left play (1787).
      const foes = s.units.filter((x) => x.at === 'in' && x.sq >= 0 && x.x?.obj === undefined && (x.hp > 0 || x.kind === 'hero') && isEnemy(s, u, x) && !unseen(s, u, x));
      const p = u.mon?.primary ?? -1, from = centre(w, u);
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
          const cut = foes.filter((x) => crosses(w, from, centre(w, x), cells));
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
