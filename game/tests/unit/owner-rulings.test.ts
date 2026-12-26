import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import SHOWN from '../../data/owner-rulings.json' with { type: 'json' };
import { read } from '../../tools/rulings.ts';

describe("the owner's rulings in the Codex", () => {
  it('come from the document, and are written as the book is', () => {
    expect(SHOWN).toEqual(read(readFileSync(new URL('../../docs/owner/open-rulings.md', import.meta.url), 'utf8')));
    expect(SHOWN.length).toBeGreaterThan(300);
    for (const x of SHOWN) { expect(x.text, x.id).toMatch(/^[ -~]+$/); expect(x.text, x.id).not.toMatch(/\.\.\.|--|the build/i); }
  });
});
