// Long work in steps. The page takes a breath between two of them (src/ui/pace.ts), and everyone else runs them through at once. The result is the same.
export type Steps<T> = Generator<void, T, void>;
/** Runs all steps at once. */
export function atOnce<T>(g: Steps<T>): T { let r = g.next(); while (!r.done) r = g.next(); return r.value; }
