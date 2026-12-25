// The 120 results of the Journey Tables (15307 to 15454), in the vocabulary of types.ts. Those without an entry are not built.
import { JOURNEYS_1 } from './journey-1.ts';
import { JOURNEYS_2 } from './journey-2.ts';
import { JOURNEYS_3 } from './journey-3.ts';
import type { Out } from './types.ts';

export const JOURNEYS: Record<string, Out[]> = { ...JOURNEYS_1, ...JOURNEYS_2, ...JOURNEYS_3 };
