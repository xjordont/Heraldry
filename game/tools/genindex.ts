// Finds content files by name and writes src/gen/content.ts, so that no two authors share a registry.
import { mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const root = join(import.meta.dirname, '..');
const out = join(root, 'src/gen');
mkdirSync(out, { recursive: true });

const ls = (dir: string, end: string): string[] =>
  existsSync(join(root, dir)) ? readdirSync(join(root, dir)).filter((f) => f.endsWith(end)).sort() : [];

const effects = ls('data/effects', '.ts').filter((f) => !f.endsWith('.custom.ts'));
const customs = ls('data/effects', '.custom.ts');
const scenarios = ls('src/scenarios', '.scn.ts');

const lines: string[] = ['// Written by tools/genindex.ts. Do not edit.'];
effects.forEach((f, i) => lines.push(`import e${i} from '../../data/effects/${f}';`));
customs.forEach((f, i) => lines.push(`import c${i} from '../../data/effects/${f}';`));
scenarios.forEach((f, i) => lines.push(`import s${i} from '../scenarios/${f}';`));
lines.push(`export const EFFECT_FILES: [string, unknown][] = [${effects.map((f, i) => `['${f}', e${i}]`).join(', ')}];`);
lines.push(`export const CUSTOM_FILES: [string, unknown][] = [${customs.map((f, i) => `['${f}', c${i}]`).join(', ')}];`);
lines.push(`export const SCENARIO_FILES: [string, unknown][] = [${scenarios.map((f, i) => `['${f}', s${i}]`).join(', ')}];`);
const text = lines.join('\n') + '\n';
const file = join(out, 'content.ts');
if (!existsSync(file) || readFileSync(file, 'utf8') !== text) {
  const tmp = `${file}.${process.pid}.tmp`;
  writeFileSync(tmp, text);
  renameSync(tmp, file);
}
