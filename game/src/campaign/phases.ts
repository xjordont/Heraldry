// The whole campaign on one page: its phases, and the steps of each (11.2). A new step is one word here, and one handler in a file.
import { PHASES } from './core.ts';
import './aftermath.ts';
import './battle.ts';
import './expedition.ts';
import './finale.ts';
import './outcomes.ts';
import './setup.ts';
import './stronghold.ts';
import './town.ts';
import './veterans.ts';

Object.assign(PHASES, {
  setup: { steps: [{ each: ['setup.heroes', 'leader', 'setup.outfit'] }], then: 'expedition' },
  expedition: { steps: ['begin', { each: ['leader', 'party', 'hirelings', 'goods'] }, 'finale.ask', 'ground', { each: ['event'] }, 'weather', { each: ['town.ready', 'armoury'] }], then: 'skirmish' },
  skirmish: { steps: ['finale.prepare', 'battle', 'finale.end'], then: 'aftermath' },
  aftermath: { steps: [{ each: ['secure', 'contract.pay', 'fallen', 'lasting', 'journey'] }, 'record'], then: 'town' },
  town: { steps: [{ each: ['town.open', 'town.act', 'town.close'] }, 'triumph'], then: 'expedition' },
  over: { steps: [], then: 'over' },
} satisfies typeof PHASES);
