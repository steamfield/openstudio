/**
 * The demos' undo history: each change is one step labelled by its
 * operation, Undo walks them back in order, and a refused change leaves the
 * history alone and passes the operation's message on as is. Redo puts back
 * what Undo took, newest undo first, until a new change clears it.
 */
import { chartProject } from '@openstudio/core/test/generate/charts';
import { describe, expect, it } from 'vitest';
import { demoContext, type OperationCall } from '../../lib/studio-demo';
import {
  DemoScriptError,
  playCalls,
  record,
  recordStep,
  redo,
  redoLabel,
  startHistory,
  undo,
  undoLabel,
} from './demo-history';

const retitle = (text: string): OperationCall => ({
  name: 'text.set',
  input: { key: 'title', text },
});
const titleOf = (history: { project: { spec: unknown } }) =>
  (history.project.spec as { chrome?: { title?: string } }).chrome?.title;

describe('a demo history', () => {
  it('names each step by its operation and undoes them newest first', () => {
    const start = startHistory(chartProject('line', { title: 'Starting title' }));

    const played = playCalls(
      start.project,
      [retitle('First'), retitle('Second')],
      demoContext('test'),
    );

    expect([undoLabel(played), undoLabel(undo(played)), undoLabel(undo(undo(played)))]).toEqual([
      'Set the title to “Second”',
      'Set the title to “First”',
      null,
    ]);
    expect([titleOf(played), titleOf(undo(played)), titleOf(undo(undo(played)))]).toEqual([
      'Second',
      'First',
      'Starting title',
    ]);
    expect(undo(undo(undo(played)))).toEqual(undo(undo(played)));
  });

  it('redoes what Undo took back, newest first, and a new change clears it', () => {
    const context = demoContext('test');
    const played = playCalls(
      chartProject('line', { title: 'Starting title' }),
      [retitle('First'), retitle('Second')],
      context,
    );
    const undone = undo(undo(played));
    const steps = [undone, redo(undone), redo(redo(undone))];
    expect(steps.map((step) => [titleOf(step), undoLabel(step), redoLabel(step)])).toEqual([
      ['Starting title', null, 'Set the title to “First”'],
      ['First', 'Set the title to “First”', 'Set the title to “Second”'],
      ['Second', 'Set the title to “Second”', null],
    ]);
    expect(redo(steps[2])).toBe(steps[2]);
    const changed = recordStep(undo(played), retitle('Third'), context);
    expect([titleOf(changed), undoLabel(changed), redoLabel(changed)]).toEqual([
      'Third',
      'Set the title to “Third”',
      null,
    ]);
  });

  it("keeps the history and returns the operation's message when a change is refused", () => {
    const start = startHistory(chartProject('line', { title: 'Starting title' }));
    const result = record(
      start,
      { name: 'colors.setHighlight', input: { values: 'Renewables' } },
      demoContext('test'),
    );
    expect(result).toEqual({ ok: false, message: '“values” must be a list of text.' });
    expect(undoLabel(start)).toBeNull();
  });

  it('stops a script whose step is refused, naming the operation', () => {
    const start = startHistory(chartProject('line', { title: 'Starting title' }));
    expect(() =>
      recordStep(
        start,
        { name: 'colors.setHighlight', input: { values: 'Renewables' } },
        demoContext('test'),
      ),
    ).toThrow(
      new DemoScriptError(
        "The demo's colors.setHighlight step was refused: “values” must be a list of text. Update the section's script to match the operation.",
      ),
    );
  });
});
