// Ids.
import { fail } from './error.ts';
import { plain } from './inline.ts';

/** Lower-case ASCII; apostrophes dropped; everything else that is not a letter or digit becomes one hyphen. */
export function slug(text: string): string {
  return plain(text).normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/['\u2018\u2019]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}

/** Slug of a title without its closing '[tag]' or '(parenthesis)': 'Arcane Mishaps (...)' gives 'arcane-mishaps'. */
export function titleSlug(title: string): string {
  return slug(plain(title).replace(/(?:\s*(?:\[[^\]]*\]|\([^()]*\)))+$/, ''));
}

/** GitHub-style anchor, the same rule as tools/parse_source.py, so the manuscript's own links resolve. */
export function anchorSlug(title: string): string {
  return plain(title).trim().toLowerCase().replace(/[^\p{L}\p{N}_\- ]/gu, '').replace(/ /g, '-');
}

/** Hands out ids and throws on a collision. */
export class IdSet {
  readonly seen = new Map<string, number>();
  /** Returns `id` after recording it. */
  claim(id: string, line: number): string {
    if (!/^[a-z]+(?:\.[a-z0-9]+(?:-[a-z0-9]+)*)+$/.test(id)) fail(line, `malformed id ${id}`);
    const at = this.seen.get(id);
    if (at !== undefined) fail(line, `id ${id} is already used at line ${at}`);
    this.seen.set(id, line);
    return id;
  }
}
