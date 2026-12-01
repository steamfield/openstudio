import { expect, test } from 'vitest';
import { importFeedback } from './backup-notice';

test('the copy notice uses the name actually returned by restore', () => {
  expect(
    importFeedback({ created: [], failed: [] }, 1, [{ from: 'Herald', to: 'Herald newsroom' }]),
  ).toEqual({
    tone: 'info',
    title: 'Imported 1 theme.',
    body: '“Herald” was imported as “Herald newsroom”.',
    reasons: [],
  });
});
