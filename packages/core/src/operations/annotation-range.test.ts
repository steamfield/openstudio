/** Typed range edits validate both ends before changing the document. */
import { expect, test } from 'vitest';
import { run } from '../../test/fixtures/operation-assertions';
import { refineProject } from '../../test/fixtures/refine-projects';

test('adding a temporal range rejects unparseable dates', () => {
  const project = refineProject('line');
  const before = structuredClone(project);
  expect(
    run(project, 'annotation.add', {
      draft: { kind: 'range', axis: 'x', x: '', y: '', start: 'soon', end: 'later', text: '' },
    }),
  ).toEqual({ ok: false, reason: 'input', message: 'Use a valid date for the note anchor.' });
  expect(project).toEqual(before);
});

test.each([
  ['x', '2023-01-01', '2024-01-01', '2025-01-01', 'The range has to end after it starts.'],
  ['x', '2023-01-01', '2024-01-01', 'soon', 'Use a valid date for the note anchor.'],
  ['y', '20', '30', '30', 'The range has to end after it starts.'],
] as const)(
  'updating the %s range validates the resulting endpoints (%s, %s to %s)',
  (axis, start, end, changed, message) => {
    const added = run(refineProject('line'), 'annotation.add', {
      draft: { kind: 'range', axis, x: '', y: '', start, end, text: 'Period' },
    });
    if (!added.ok) throw new Error(added.message);
    const before = structuredClone(added.project);
    expect(
      run(added.project, 'annotation.update', {
        ref: 'annotation:phase-3-id',
        changes: { [`${axis}1`]: changed },
      }),
    ).toEqual({ ok: false, reason: 'input', message });
    expect(added.project).toEqual(before);
  },
);
