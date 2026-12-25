// The 120 results of the Journey Tables (15307 to 15454), in the vocabulary of types.ts. Those without an entry are not built.
import type { Out } from './types.ts';

export const JOURNEYS: Record<string, Out[]> = {
  // Two models: a random Hero and the next adventure, and a choice with a price and the Town Phase.
  'jny.greenmark.2': [{ o: 'who', how: 'random' }, { o: 'next', x: { k: 'hp', n: '1d8 + half' } }],
  'jny.greenmark.6': [{ o: 'choice', title: 'Broken Cart Track: the party loses time.', of: [{ label: 'Pay 3c', cost: 3 }, { label: 'The next Town Phase grants 3 TAP', do: [{ o: 'town', m: { k: 'tap', n: 3 } }] }] }],
};
