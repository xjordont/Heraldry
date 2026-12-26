// What one more point in an ability score does for this Hero, in numbers that the sheet and the weapon in hand give.
import type { Db } from '../../data/load.ts';
import type { HeroRecord } from '../../engine/api.ts';
import type { ItemInst } from '../../engine/types.ts';
import { sheet } from '../../setup/create.ts';
import { arsenal, mean } from '../arms.ts';
import { nameOf } from '../book.ts';

const AB = ['STR', 'DEX', 'INT', 'SPI'] as const;
export function gains(db: Db, h: HeroRecord, ab: (typeof AB)[number]): string {
  const up: HeroRecord = { ...h, ab: h.ab.map((n, i) => n + (AB[i] === ab ? 1 : 0)) as HeroRecord['ab'] }, a = sheet(db, h), b = sheet(db, up), out: string[] = [], held = h.items.filter((x) => x.slot === 'main' || x.slot === 'both') as ItemInst[];
  const diff = (name: string, n: number): void => { if (n) out.push(`${n > 0 ? '+' : ''}${n} ${name}`); };
  for (const it of held) { const both = it.slot === 'both', was = mean(arsenal(db, h)(it, both)), now = mean(arsenal(db, up)(it, both)), d = Math.round((now - was) * 10) / 10; if (d > 0) out.push(`${d} more damage on average with the ${nameOf(it.e)}`); }
  diff('Max NRG', b.nrg - a.nrg); diff('Max HP', b.hp - a.hp); diff('to Initiative', b.init - a.init); diff('Max Luck', b.luck - a.luck);
  return `+1 to every ${ab} Check${ab === 'DEX' && h.ab[1] < 5 ? ', a Dodge included' : ''}${out.length ? `, ${out.join(', ')}` : ''}.`;
}
