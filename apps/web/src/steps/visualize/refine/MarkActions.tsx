/** Actions for the bar or column clicked on the canvas: highlight it, or note its measured value. */
import type { ChartSpec } from '@opendata-ai/openchart-core';
import type { TypedOperationCall } from '@openstudio/core/operations/registry';
import type { OperationName } from '@openstudio/core/operations/types';
import { colorModeOf, highlightOf } from '@openstudio/core/refine/color-controls';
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
}

/**
 * Highlights the clicked mark, or adds a text note anchored at its category and measured value
 * through `annotation.add`, so the note follows the mark through sorting. Free placement stays on
 * Annotate. Refusals show their message here. @throws Never.
 */
export function MarkActions({ chart, target, operations }: MarkActionsProps) {
  const { applyAll, applyInDialog } = useEditor();
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const { category, noun } = target;
  const name = category || `the blank ${noun}`;
  const highlighted = highlightOf(chart);
  const highlight = () => {
    const call: TypedOperationCall = { name: 'colors.setHighlight', input: { values: [category] } };
    const calls: TypedOperationCall[] =
      colorModeOf(chart) === 'value'
        ? [{ name: 'colors.setByValue', input: { scheme: null } }, call]
        : [call];
    if (applyAll(calls, `Highlight ${category}`, setError)) setError('');
  };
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
      className="grid min-w-0 gap-2 border-b border-line pb-3"
    >
      <p className="type-body text-ink-2">
        Selected {noun}: <span className="type-body-strong text-ink">{name}</span>
      </p>
      {operations.includes('colors.setHighlight') && (
        <div>
          <Button
            isDisabled={highlighted.length === 1 && highlighted[0] === category}
            onPress={highlight}
          >
            {`Highlight ${name}`}
          </Button>
        </div>
      )}
      <Field label={`Note on ${name}`} layout="stack">
        <TextField label={`Note on ${name}`} value={note} onChange={setNote} />
      </Field>
      <div>
        <Button isDisabled={!note.trim()} onPress={addNote}>
          {`Add note to ${name}`}
        </Button>
      </div>
      {error && (
        <p role="alert" className="type-caption text-danger">
          {error}
        </p>
      )}
    </fieldset>
  );
}
