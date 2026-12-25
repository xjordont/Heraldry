// Weapon traits (7.7): the mechanical table, and the material and craftsmanship table.
import type { Trait } from '../../src/data/gen.ts';
import { child, entry, expectCount, IdSet, ledger, onlyTable, plain, records, slug } from '../lib/index.ts';
import type { ExtractModule } from '../lib/index.ts';

const traits: ExtractModule = {
  name: 'traits',
  run(ctx) {
    const sec = ctx.sec('7.7');
    const ids = new IdSet();
    const read = (heading: RegExp, group: Trait['group'], prefix: string, want: number): Trait[] => {
      const table = onlyTable(child(sec, heading));
      expectCount(`${group} traits`, table.rows.length, want, table.n);
      return records(table, ['Trait', 'Rule']).map(({ n, cell }) => {
        const name = plain(cell.Trait);
        return entry(ctx, ids.claim(`${prefix}.${slug(name)}`, n), name, { n }, { group });
      });
    };
    const mechanical = read(/^Mechanical /, 'mechanical', 'trait', 17);
    const material = read(/^Material /, 'material', 'mat', 7);
    const all = [...mechanical, ...material];
    return {
      files: { 'traits.json': all },
      ledger: ledger('trait', all),
      data: all,
      counts: { mechanical: mechanical.length, material: material.length },
    };
  },
};
export default traits;
