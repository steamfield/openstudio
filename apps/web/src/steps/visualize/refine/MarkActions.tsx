/** Actions for the bar or column clicked on the canvas: highlight it, or note its measured value. */
import type { ChartSpec } from '@opendata-ai/openchart-core';
import type { OperationName } from '@openstudio/core/operations/types';
import { highlightOf } from '@openstudio/core/refine/color-controls';
import { useState } from 'react';
import { useEditor } from '../../../editor/EditorProvider';
import { type MarkTarget, markNoteDraft } from '../../../editor/state/selected-mark';
import { Button, Field, TextField } from '../../../ui';

/** Props for {@link MarkActions}. @throws Never. */
export interface MarkActionsProps {
  /** The chart the mark belongs to. */
  chart: ChartSpec;
  /** The clicked mark, resolved in `chart`. */
  target: MarkTarget;
  /** The Colors operations the chart's type admits. */
  operations: readonly OperationName[];
  /** The same highlight edit used by the Color by control. */
  onHighlight(values: string[]): void;
}

/**
 * Highlights the clicked mark, or adds a text note anchored at its category and measured value
 * through `annotation.add`, so the note follows the mark through sorting. Free placement stays on
 * Annotate. Refusals show their message here. @throws Never.
 */
export function MarkActions({ chart, target, operations, onHighlight }: MarkActionsProps) {
  const { applyInDialog, state, dispatch } = useEditor();
  const key = JSON.stringify([
    target.field,
    target.category,
    chart.encoding[target.valueAxis]?.field,
  ]);
  const note = state.markDrafts.get(key) ?? '';
  const setNote = (text: string) => dispatch({ type: 'markDraftChanged', key, text });
  const [error, setError] = useState('');
  const { category: name, noun } = target;
  const highlighted = highlightOf(chart);
  const addNote = () => {
    const draft = markNoteDraft(target, note.trim());
    const outcome = applyInDialog({ name: 'annotation.add', input: { draft } });
    if (!outcome.ok) return setError(outcome.message);
    setError('');
    setNote('');
  };
  return (
    <fieldset
      aria-label={`Selected ${noun}`}
      className="grid min-w-0 grid-cols-1 gap-2 wrap-anywhere border-b border-line pb-3"
    >
      <p className="type-body text-ink-2">
        Selected {noun}: <span className="type-body-strong text-ink">{name}</span>
      </p>
      {operations.includes('colors.setHighlight') && (
        <div className="flex [&>button]:min-w-0">
          <Button
            isDisabled={highlighted.length === 1 && highlighted[0] === name}
            onPress={() => onHighlight([name])}
          >
            <span className="truncate">{`Highlight ${name}`}</span>
          </Button>
        </div>
      )}
      <form
        className="grid min-w-0 grid-cols-1 gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          if (note.trim()) addNote();
        }}
      >
        <Field label={`Note on ${name}`} layout="stack">
          <TextField label={`Note on ${name}`} value={note} onChange={setNote} />
        </Field>
        <div className="flex [&>button]:min-w-0">
          <Button isDisabled={!note.trim()} type="submit">
            <span className="truncate">{`Add note to ${name}`}</span>
          </Button>
        </div>
      </form>
      {error && (
        <p role="alert" className="type-caption text-danger">
          {error}
        </p>
      )}
    </fieldset>
  );
}
