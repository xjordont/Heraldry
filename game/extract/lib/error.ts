// Errors that name the manuscript line they come from.

/** A parse failure. The message always starts with 'RC line N:'. */
export class ExtractError extends Error {
  readonly line: number;
  constructor(line: number, message: string) {
    super(`RC line ${line}: ${message}`);
    this.name = 'ExtractError';
    this.line = line;
  }
}

/** Throw with a manuscript line. Use it for every unmatched row, unknown name, and wrong count. */
export function fail(line: number, message: string): never {
  throw new ExtractError(line, message);
}

/** Count assertion: throws, with a line, unless `got` equals `want`. Returns `got`. */
export function expectCount(what: string, got: number, want: number, line: number): number {
  if (got !== want) fail(line, `expected ${want} ${what}, found ${got}`);
  return got;
}

/** Assert a value is present: `must(map.get(name), line, 'unknown weapon ' + name)`. */
export function must<T>(value: T | null | undefined, line: number, message: string): T {
  if (value === null || value === undefined) fail(line, message);
  return value;
}
