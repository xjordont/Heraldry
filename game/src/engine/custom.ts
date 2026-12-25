// What a <batch>.custom.ts file may use. Import from here, so that a batch depends on one module.
export type { CustomFile, CustomRule } from './content.ts';
export type { ECtx } from './expr.ts';
export type { G, Handler } from './core.ts';
export { take } from './core.ts';
export { ctx, ectx, openSrc, closeSrc, type Ctx, type CheckResult } from './flow.ts';
export type { CustomFile as default } from './content.ts';
