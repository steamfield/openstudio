import { expect, it, onTestFinished } from 'vitest';
import { DemoScriptError } from '../../../demo';
import { DATA_PICK } from '../../../landing/data';
import { endDataProject } from './data-state';

it('tells the author how to repair a refused data demo end state', () => {
  const original = DATA_PICK.type;
  onTestFinished(() => {
    Object.defineProperty(DATA_PICK, 'type', { value: original });
  });
  // An invalid authored pick goes through the real core refusal path.
  Object.defineProperty(DATA_PICK, 'type', { value: 'custom' });
  expect(() => endDataProject()).toThrowError(
    new DemoScriptError(
      'The data demo cannot draw its end state: Choose a chart type from the gallery. Update DATA_EDITS or DATA_PICK in src/landing/data.ts to match core.',
    ),
  );
});
