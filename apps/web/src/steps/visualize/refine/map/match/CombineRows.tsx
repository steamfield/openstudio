/** Preview the exact batch the author can apply to the current table. */
import { tidyNumber } from '@openstudio/core/geography/equal-ranges';
import type { LoadedGeography } from '@openstudio/core/geography/types';
import { isPercentFormat, numberText } from '@openstudio/core/reading/numbers';
import { useLayoutEffect, useRef } from 'react';
import { applyBatchResult } from '../../../../../editor/commands/run-operation';
import { useEditor } from '../../../../../editor/EditorProvider';
import { Button } from '../../../../../ui';
import { useHeldUntilChange } from '../use-held-until-change';
import { type CombinePreview, combinePreview } from './combine-preview';
import { needsPoolingAdvice } from './issue-fixes';
import { RefusalNote } from './RefusalNote';
import { useRowFocus } from './row-focus';

type Method = 'sum' | 'mean';

export function CombineRows({
  geography,
  measure,
}: {
  geography: LoadedGeography;
  measure?: string;
}) {
  const { state, commandDeps, navigate, dispatch } = useEditor();
  const project = state.history.present;
  const format = measure ? project.columns?.[measure]?.format : undefined;
  const focus = useRowFocus();
  const sum = useRef<HTMLButtonElement>(null);
  const mean = useRef<HTMLButtonElement>(null);
  const { value, hold } = useHeldUntilChange<{ method: Method; preview: CombinePreview }>();
  const preview = value?.preview;
  const panel = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (preview) panel.current?.scrollIntoView({ block: 'nearest' });
  }, [preview]);
  function show(method: Method) {
    hold({ method, preview: combinePreview(project, geography, method) }, project);
  }
  function cancel() {
    hold(undefined, project);
    (value?.method === 'sum' ? sum : mean).current?.focus();
  }
  function apply() {
    if (
      !value ||
      !preview ||
      'refusal' in preview ||
      commandDeps.getState().history.present !== project
    )
      return;
    const label = preview.edits.length
      ? `Correct place names and summarize ${measure} by ${project.geography?.match?.columns.join(', ')}`
      : undefined;
    const result = applyBatchResult(commandDeps, preview.calls, { label });
    if (result.ok) focus.rowRemoved('Several rows', undefined, []);
    else hold({ method: value.method, preview: { refusal: result.message } }, project);
  }
  const review = (
    <Button
      variant="text"
      onPress={() => {
        dispatch({ type: 'dataViewChanged', view: 'source' });
        navigate({ name: 'data' });
      }}
    >
      Review rows in Data
    </Button>
  );
  if (!measure)
    return (
      <div>
        <p className="type-caption text-muted">Choose a value column before combining rows.</p>
        {review}
      </div>
    );
  return (
    <div className="grid gap-2">
      <div className="flex flex-wrap gap-2">
        <Button ref={sum} onPress={() => show('sum')}>
          Sum
        </Button>
        <Button ref={mean} onPress={() => show('mean')}>
          Average
        </Button>
      </div>
      <div className="type-caption grid gap-1 text-muted">
        <p>Sum adds the values. Use it for counts.</p>
        <p>Unweighted average. Each row counts equally.</p>
        {needsPoolingAdvice(measure, isPercentFormat(format)) && (
          <p>
            If the groups don’t overlap, divide the total count by the total sample size to get the
            pooled rate.
          </p>
        )}
      </div>
      {preview && (
        <div ref={panel} aria-live="polite">
          {'refusal' in preview ? (
            <div>
              <RefusalNote message={preview.refusal} />
              {review}
            </div>
          ) : (
            <section
              aria-label="Summary preview"
              className="type-body grid gap-2 border-t border-line pt-2 wrap-anywhere text-ink-2"
            >
              <p className="type-body-strong text-ink">
                {value?.method === 'sum' ? 'Sum' : 'Unweighted average'} of {measure}
              </p>
              {preview.edits.length > 0 && (
                <p>{preview.edits.join(' ')} This changes the current source only.</p>
              )}
              <ul className="max-h-40 overflow-auto">
                {preview.values.map(({ name, value, featureId }) => (
                  <li key={featureId} className="flex justify-between gap-2">
                    <span>{name}</span>{' '}
                    <strong className="type-body-strong">
                      {format?.type === 'number'
                        ? numberText(tidyNumber(value), format.number)
                        : tidyNumber(value)}
                    </strong>
                  </li>
                ))}
              </ul>
              <p>
                {preview.before} prepared rows become {preview.after}.
              </p>
              {preview.dropped?.length ? (
                <p>The summary leaves out {preview.dropped.join(', ')}.</p>
              ) : null}
              <div className="flex gap-2">
                <Button onPress={apply}>Apply</Button>
                <Button variant="ghost" onPress={cancel}>
                  Cancel
                </Button>
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
}
