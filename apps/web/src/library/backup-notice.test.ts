import { chartFixture } from '@openstudio/library/test/chart-fixtures';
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

test('a filing problem tells the author where to find the imported chart without asking for another import', () => {
  const issue = { name: 'Enrollment.studio.json', reason: 'Imported without its project.' };
  expect(
    importFeedback({
      created: [chartFixture('enrollment').meta],
      failed: [],
      filingIssues: [issue],
    }),
  ).toEqual({
    tone: 'warning',
    title: 'Some project details could not be restored',
    body: 'Imported 1 chart. Check the projects in All charts.',
    reasons: [issue],
  });
});
