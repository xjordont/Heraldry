// Inline markup: bold game terms, italics, labels, fields, and what shape says about a paragraph.
import { fail } from './error.ts';
import type { Block } from './blocks.ts';
import { spans } from '../../src/data/load.ts';

// What the game needs at run time too, to give texts and flavour back from the codex.
export { isExample, isFlavour, isItalic, plain, spans } from '../../src/data/load.ts';
export type { Span } from '../../src/data/load.ts';

/** Every bold term in order, without the asterisks. */
export function boldTerms(md: string): string[] {
  return (spans(md) ?? []).filter((s) => s.b).map((s) => s.x);
}

// Words that a sentence with a rule in it tends to hold.
const RULE_WORDS = /\b(?:unless|if|when|whenever|until|may|must|can|cannot|no|not|never|only|once|roll|choose|gains?|loses?|suffers?|resolves?|expires?|costs?|instead|counts?)\b/i;
/**
 * Is this an introduction, which says what comes next and states no rule? It has no number and no bold game term, and it
 * either ends in a colon or has no word that rules are made of.
 */
export const isIntro = (md: string): boolean => !/[\d*]/.test(md) && (md.endsWith(':') || !RULE_WORDS.test(md));
/** '**Label:** rest', '**Label.** rest', '**Label [1 AP]:** rest', or '**Label**: rest'. */
export interface Labelled {
  /** Label without its bracketed cost, its parenthesis, or its closing mark. */
  name: string;
  /** Bracketed tag with its brackets: '[1 AP Reaction]'. */
  tag?: string;
  /** Text in the label's closing parenthesis: '6"' in 'Standing Leap (6").' */
  paren?: string;
  /** Everything after the label. */
  text: string;
  /** Did the label end in a colon or a full stop? */
  closed: boolean;
}
/** Splits a leading bold label from its text, or returns null if there is none. */
export function labelled(md: string): Labelled | null {
  const m = /^\*\*([^*]+)\*\*([:.]?)\s*/.exec(md);
  if (!m) return null;
  let label = m[1].trim();
  const closed = m[2] !== '' || /[:.]$/.test(label);
  label = label.replace(/[:.]$/, '').trim();
  let tag: string | undefined, paren: string | undefined;
  const t = /^(.*?)\s*(\[[^\]]*\])$/.exec(label);
  if (t) { label = t[1]; tag = t[2]; }
  const p = /^(.+?)\s*\(([^()]*(?:\([^()]*\)[^()]*)*)\)$/.exec(label);
  if (p) { label = p[1]; paren = p[2]; }
  return { name: label, ...(tag ? { tag } : {}), ...(paren !== undefined ? { paren } : {}), text: md.slice(m[0].length), closed };
}

/** One '**Label:** value' field. `n` is its line. */
export interface Field { label: string; text: string; n: number }
/**
 * Fields of a block: a paragraph with one or more on each line ('**HP:** 16 | **Speed:** 5"'), or a list with one in
 * each item. A line without a label continues the field above it. Throws if the first line has none.
 */
export function fields(block: Block): Field[] {
  const out: Field[] = [];
  const add = (line: string, n: number): void => {
    for (const part of line.split(/ \| (?=\*\*[^*]+:\*\*|\*\*[^*]+\*\*:)/)) {
      const m = /^\*\*([^*]+?):\*\*\s*([\s\S]*)$/.exec(part) ?? /^\*\*([^*]+?)\*\*:\s*([\s\S]*)$/.exec(part);
      if (m) out.push({ label: m[1].trim(), text: m[2].trim(), n });
      else if (out.length) out[out.length - 1].text += (out[out.length - 1].text ? '\n' : '') + part;
      else fail(n, `expected a '**Label:** value' field, found: ${part.slice(0, 60)}`);
    }
  };
  if (block.t === 'p') block.x.split('\n').forEach((l, k) => add(l, block.n + k));
  else if (block.t === 'ul') for (const it of block.items) add(it.x, it.n);
  else fail(block.n, `fields() needs a paragraph or a bullet list, not ${block.t}`);
  return out;
}

/** Fields as a record. Throws on a repeated label. */
export function fieldMap(block: Block): Record<string, string> {
  const out: Record<string, string> = {};
  for (const f of fields(block)) {
    if (f.label in out) fail(f.n, `field ${f.label} appears twice`);
    out[f.label] = f.text;
  }
  return out;
}
