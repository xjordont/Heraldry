import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import SHOWN from '../../data/owner-rulings.json' with { type: 'json' };
import { read, replaced } from '../../tools/rulings.ts';

describe("the owner's rulings in the Codex", () => {
  it('come from the document, and are written as the book is', () => {
    const all = read(readFileSync(new URL('../../docs/owner/open-rulings.md', import.meta.url), 'utf8'));
    expect(all.length).toBeGreaterThan(300);
    // RC532 rewrote or reversed some: a note that quotes the old words would contradict the book.
    expect(SHOWN).toEqual(all.filter((x) => !replaced(x.text)));
    expect(SHOWN.length).toBeGreaterThan(200);
    expect(SHOWN.some((x) => /R-06|R-207|Q10|D-686|Question 29/.test(x.id))).toBe(false);
    for (const x of SHOWN) { expect(x.text, x.id).toMatch(/^[ -~]+$/); expect(x.text, x.id).not.toMatch(/\.\.\.|--|the build/i); }
  });
});
