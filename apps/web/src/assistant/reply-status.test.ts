/** History boundaries that are hard to arrange with inspector presses. */
import { withoutBundledGeometry } from '@openstudio/core/geography/reference';
import { recordOperation, undoHistory } from '@openstudio/core/history';
import { chartProject } from '@openstudio/core/test/generate/charts';
import { expect, it } from 'vitest';
import { ReplySteps, replyStatus } from './reply-status';

const entry = {
  role: 'assistant',
  id: 'edit',
  status: 'done',
  text: 'Updated.',
  changes: [{ operation: 'text.set' as const, label: 'Set the title to “Jobs”' }],
} as const;
const answer = { ...entry, changes: [...entry.changes] };
const original = chartProject('bar');
const after = chartProject('bar', { title: 'Jobs' });
const step = { before: new WeakRef(original), after: new WeakRef(after) };
const applied = recordOperation(
  { past: [], present: original, future: [] },
  after,
  'Assistant: Set the title to “Jobs”',
);

it('history eviction retires the action even when its label repeats', () => {
  let history = applied;
  for (let i = 0; i < 100; i++)
    history = recordOperation(
      history,
      { ...after, spec: { ...after.spec, chrome: { title: String(i) } } },
      'Assistant: Set the title to “Jobs”',
    );
  expect(replyStatus(answer, history, [step])).toEqual({ kind: 'superseded', text: 'Superseded' });
  expect(replyStatus(answer, history, [step], 'redone')).toEqual({
    kind: 'superseded',
    text: 'Redone · Superseded',
  });
});

it('an attached map copy keeps the action on either side of Undo', () => {
  const map = chartProject('choropleth', { refine: 0 });
  const waiting = withoutBundledGeometry(map);
  const step = { before: new WeakRef(original), after: new WeakRef(waiting) };
  const history = { ...applied, present: map };
  expect(replyStatus(answer, history, [step])).toEqual({
    kind: 'applied',
    text: 'Applied',
    action: 'undo',
  });
  expect(replyStatus(answer, undoHistory(history), [step])).toEqual({
    kind: 'undone',
    text: 'Undone',
    action: 'redo',
  });
});

it('saves a split reply as partly undone until its remaining step is undone or restored', () => {
  const steps = new ReplySteps();
  const first = { ...applied, group: 'assistant:edit' };
  steps.record(entry.id, first, false);
  const manual = recordOperation(first, chartProject('bar', { title: 'Manual' }), 'Manual');
  const last = recordOperation(
    manual,
    chartProject('bar', { title: 'Jobs again' }),
    'Assistant: Set the title to “Jobs again”',
    'assistant:edit',
  );
  steps.record(entry.id, last, false);
  const split = {
    ...answer,
    changes: [
      ...answer.changes,
      { operation: 'text.set' as const, label: 'Set the title to “Jobs again”' },
    ],
  };
  const transcript = { entries: [split] };
  const partial = steps.withReversals(transcript, undoHistory(last));
  expect(partial).toEqual({ entries: [{ ...split, reversal: 'partial' }] });
  expect(new ReplySteps().read(partial, applied).get(entry.id)).toEqual({
    kind: 'partial',
    text: 'Partially applied',
  });
  const undone = steps.withReversals(partial, undoHistory(undoHistory(undoHistory(last))));
  expect(undone).toEqual({ entries: [{ ...split, reversal: 'undone' }] });
  expect(steps.withReversals(undone, last)).toEqual(transcript);
});
