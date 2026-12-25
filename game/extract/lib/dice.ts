// Dice, damage, costs, and requirements.
import type { DiceExpr, DmgExpr, Req, TraitRef } from '../../src/data/gen.ts';
import type { Ability, DmgType, SizeCode } from '../../src/engine/types.ts';
import { fail } from './error.ts';
import { plain } from './inline.ts';
import { slug } from './slug.ts';

/** Damage types, read from the manuscript's own table (5.4.3): abbreviation to type, and the set of names. */
export interface DmgTypes { byAbbr: Map<string, DmgType>; names: Set<string> }

const DIE = /^(\d*)d(\d+)$/;
// A named value: an ability score, a level, or either divided by a number.
const NAMED = /^(STR|DEX|INT|SPI|LVL|APL|Level)(?:\s*\/\s*(\d+))?$/;
const HALF = /^half (?:your |its |their |the )?(STR|DEX|INT|SPI|LVL|APL|Level)$/;

const canon = (name: string): string => (name === 'Level' ? 'LVL' : name);

/**
 * Reads a whole dice expression: '1d8+1', 'd12+5', '2d6 + STR', '1d10 + APL/3', '1d6 + half your Level', '3', '1d4 - 1'.
 * Throws if anything is left over. Named values go to `add` in the order printed, as 'STR', 'APL/3', 'LVL/2'
 * ('Level' is written LVL), with a leading '-' if they are subtracted.
 */
export function parseDice(raw: string, line: number): DiceExpr {
  const text = plain(raw).trim();
  const body = text.replace(/\s*\((?:rounded down|round down)\)/g, '').replace(/[\u2212\u2013]/g, '-');
  const parts = body.split(/\s*([+-])\s*/);
  const dice: [number, number][] = [];
  const add: string[] = [];
  let flat = 0;
  for (let i = 0; i < parts.length; i += 2) {
    const minus = i > 0 && parts[i - 1] === '-';
    const term = parts[i].trim();
    const d = DIE.exec(term);
    const v = NAMED.exec(term);
    const h = HALF.exec(term);
    if (d) {
      if (minus) fail(line, `dice cannot be subtracted: ${raw}`);
      dice.push([d[1] === '' ? 1 : parseInt(d[1], 10), parseInt(d[2], 10)]);
    } else if (/^\d+$/.test(term)) flat += minus ? -parseInt(term, 10) : parseInt(term, 10);
    else if (v) add.push((minus ? '-' : '') + canon(v[1]) + (v[2] ? '/' + v[2] : ''));
    else if (h) add.push((minus ? '-' : '') + canon(h[1]) + '/2');
    else fail(line, `cannot read dice expression: ${raw}`);
  }
  return { raw: text, dice, flat, ...(add.length ? { add } : {}) };
}

const TERM = String.raw`(?:\d*d\d+|\d+|STR|DEX|INT|SPI|LVL|APL(?:\/\d+)?|half (?:your |its |their |the )?(?:Level|APL|LVL))`;
const EXPR = String.raw`${TERM}(?:\s*[+-]\s*${TERM})*`;

/** Reads a whole list of damage parts: '2d8 + 4 piercing damage + 1d6 necrotic damage', '1d8 + STR slashing'. Throws on leftovers. */
export function parseDmg(raw: string, types: DmgTypes, line: number): DmgExpr[] {
  const text = plain(raw).trim().replace(/\.$/, '');
  const part = new RegExp(String.raw`^(${EXPR})\s+(${[...types.names].join('|')})(?: damage)?(?:\s*(?:\+|and|plus)\s*(?=\d|d\d)|$)`);
  const out: DmgExpr[] = [];
  let rest = text;
  while (rest) {
    const m = part.exec(rest);
    if (!m) fail(line, `cannot read damage: ${rest}`);
    out.push({ ...parseDice(m[1], line), type: m[2] as DmgType });
    rest = rest.slice(m[0].length);
  }
  if (!out.length) fail(line, 'empty damage expression');
  return out;
}

/** Every '<dice> <type> damage' inside a sentence, in order, with its place in the plain text. Never throws. */
export function findDmg(sentence: string, types: DmgTypes, line: number): { at: number; dmg: DmgExpr }[] {
  const re = new RegExp(String.raw`(?<![\w/])(${EXPR})\s+(${[...types.names].join('|')}) damage`, 'g');
  const text = plain(sentence);
  return [...text.matchAll(re)].map((m) => ({ at: m.index, dmg: { ...parseDice(m[1], line), type: m[2] as DmgType } }));
}

/** Damage cell of a weapon table. */
export interface WeaponDamage { dmg: DmgExpr[]; two?: DmgExpr[]; choice?: DmgType[] }
/** '1d8+1 (S)', '1d8/1d10 (S)' (one hand / two hands), '1d6 (P/S)' (a choice), '1 (B)'. A lone '-' is null. */
export function parseWeaponDamage(cell: string, types: DmgTypes, line: number): WeaponDamage | null {
  const x = plain(cell).trim();
  if (x === '-') return null;
  const m = /^(\S+?)(?:\/(\S+))?\s*\(([A-Za-z]+(?:\/[A-Za-z]+)*)\)$/.exec(x);
  if (!m) fail(line, `cannot read weapon damage: ${x}`);
  const choice = m[3].split('/').map((a) => types.byAbbr.get(a) ?? fail(line, `unknown damage type (${a})`));
  const one = (raw: string): DmgExpr[] => [{ ...parseDice(raw, line), type: choice[0] }];
  return { dmg: one(m[1]), ...(m[2] ? { two: one(m[2]) } : {}), ...(choice.length > 1 ? { choice } : {}) };
}

/** Cost in brackets: '[1 AP]', '[2 AP Reaction, 3 NRG]', '[2 AP, 5 NRG, Blood: 4]', '[1 TAP]'. */
export interface Cost { ap?: number; nrg?: number; blood?: number; tap?: number; reaction?: boolean }
/** Does this bracketed tag print a cost? */
export const isCost = (tag: string): boolean => /^\[\d+ (?:AP|NRG|TAP)\b/.test(tag);
/** Reads a cost tag, with or without its brackets. Throws on anything it does not know. */
export function parseCost(tag: string, line: number): Cost {
  const out: Cost = {};
  for (const part of plain(tag).replace(/^\[|\]$/g, '').split(/,\s*/)) {
    const m = /^(\d+) (AP|NRG|TAP)( Reaction)?$/.exec(part);
    const b = /^Blood: (\d+)$/.exec(part);
    if (b) out.blood = parseInt(b[1], 10);
    else if (m && !(m[3] && m[2] !== 'AP')) {
      const key = m[2].toLowerCase() as 'ap' | 'nrg' | 'tap';
      if (out[key] !== undefined) fail(line, `cost lists ${m[2]} twice: ${tag}`);
      out[key] = parseInt(m[1], 10);
      if (m[3]) out.reaction = true;
    } else fail(line, `cannot read cost: ${tag}`);
  }
  return out;
}

/** 'S', 'M', 'L', or 'H', as the code that the engine uses. */
export function parseSize(cell: string, line: number): SizeCode {
  const x = plain(cell).trim();
  const at = ['S', 'M', 'L', 'H'].indexOf(x);
  return at < 0 ? fail(line, `unknown size: ${x}`) : (at as SizeCode);
}

const SCORES: Ability[] = ['STR', 'DEX', 'INT', 'SPI'];
/** 'STR 3, SPI 2' or 'STR 1'. '-' and an all-zero '0 / 0 / 0 / 0' (in STR, DEX, INT, SPI order) give {}. */
export function parseReq(cell: string, line: number): Req {
  const x = plain(cell).trim();
  const out: Req = {};
  if (x === '-' || x === '') return out;
  const slashes = x.split(/\s*\/\s*/);
  if (slashes.length === 4 && slashes.every((s) => /^-?\d+$/.test(s))) {
    slashes.forEach((s, i) => { if (s !== '0') out[SCORES[i]] = parseInt(s, 10); });
    return out;
  }
  for (const part of x.split(/,\s*/)) {
    const m = /^(STR|DEX|INT|SPI) (\d+)$/.exec(part);
    if (!m) fail(line, `cannot read requirement: ${x}`);
    out[m[1] as Ability] = parseInt(m[2], 10);
  }
  return out;
}

/** Trait cell: '**Agile**, **Thrown 12"**, **Reach**' gives [{t:'agile'}, {t:'thrown', x:12}, {t:'reach'}]. '-' gives []. */
export function parseTraits(cell: string, line: number): TraitRef[] {
  if (cell.trim() === '-') return [];
  return cell.split(/,\s*/).map((part) => {
    const m = /^\*\*([A-Za-z][A-Za-z -]*?)(?:\s+(\d+)"?)?\*\*$/.exec(part.trim());
    if (!m) fail(line, `cannot read trait: ${part}`);
    return { t: slug(m[1]), ...(m[2] ? { x: parseInt(m[2], 10) } : {}) };
  });
}
