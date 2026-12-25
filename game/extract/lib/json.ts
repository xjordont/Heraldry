// Deterministic JSON with one entry on each line, so that a diff shows which entry changed.
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const lines = (v: unknown[]): string => (v.length ? '[\n' + v.map((x) => JSON.stringify(x)).join(',\n') + '\n]' : '[]');

/**
 * An array prints one compact element on each line. An object prints one key on each line, and an array or object of
 * objects below it is opened once more in the same way.
 */
export function toJson(value: unknown): string {
  if (Array.isArray(value)) return lines(value) + '\n';
  if (!isRecord(value)) return JSON.stringify(value) + '\n';
  const body = Object.entries(value).filter(([, v]) => v !== undefined).map(([k, v]) => {
    const key = JSON.stringify(k) + ': ';
    if (Array.isArray(v) && v.some((x) => typeof x === 'object' && x !== null)) return key + lines(v);
    if (isRecord(v) && Object.values(v).some((x) => typeof x === 'object' && x !== null)) {
      return key + '{\n' + Object.entries(v).map(([a, b]) => JSON.stringify(a) + ': ' + JSON.stringify(b)).join(',\n') + '\n}';
    }
    return key + JSON.stringify(v);
  });
  return '{\n' + body.join(',\n') + '\n}\n';
}

/** Writes JSON if it changed, through a temporary file, so that a reader never sees half of it. Returns true if it changed. */
export function writeJson(path: string, value: unknown, dryRun = false): boolean {
  const text = toJson(value);
  if (existsSync(path) && readFileSync(path, 'utf8') === text) return false;
  if (!dryRun) {
    mkdirSync(dirname(path), { recursive: true });
    const tmp = `${path}.${process.pid}.tmp`;
    writeFileSync(tmp, text);
    renameSync(tmp, path);
  }
  return true;
}
