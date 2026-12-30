/** Optional range bounds and inline refusal for a numeric axis. */
import type { ChartSpec } from '@opendata-ai/openchart-core';
import { authoredDomainOf, axisConfigOf } from '@openstudio/core/refine/readers';
import { useEffect, useState } from 'react';
import { useEditor } from '../../../editor/EditorProvider';
import { Field, Notice, NumberField } from '../../../ui';
import { axisText, shareAxis } from '../axis-units';

type RangeProps = {
  chart: ChartSpec;
  axis: 'x' | 'y';
  onInvalid(invalid: boolean): void;
};

function useRangeDraft({ chart, axis, onInvalid }: RangeProps) {
  const { applyInDialog } = useEditor();
  const channel = chart.encoding[axis];
  const domain = authoredDomainOf(channel);
  const saved = JSON.stringify([channel?.field, domain?.min, domain?.max, channel?.scale?.type]);
  const [draft, setDraft] = useState<{
    saved: string;
    min: number | null;
    max: number | null;
    message: string;
    editedEnd: 'min' | 'max';
  } | null>(null);
  if (draft && draft.saved !== saved) setDraft(null);
  const current = draft?.saved === saved ? draft : null;
  useEffect(() => {
    onInvalid(current !== null);
    return () => onInvalid(false);
  }, [current, onInvalid]);
  const min = current ? current.min : (domain?.min ?? null);
  const max = current ? current.max : (domain?.max ?? null);
  const log = channel?.scale?.type === 'log';
  const nonpositiveMin = log && min !== null && min <= 0;
  const nonpositiveMax = log && max !== null && max <= 0;
  const invalidMin =
    current !== null && (nonpositiveMin || (!nonpositiveMax && current.editedEnd === 'min'));
  const invalidMax =
    current !== null && (nonpositiveMax || (!nonpositiveMin && current.editedEnd === 'max'));
  const commit = (min: number | null, max: number | null, editedEnd: 'min' | 'max') => {
    const outcome = applyInDialog({ name: 'axis.setRange', input: { axis, min, max } });
    setDraft(outcome.ok ? null : { saved, min, max, message: outcome.message, editedEnd });
  };
  return { min, max, message: current?.message, invalidMin, invalidMax, commit };
}

/** Edits the range and reports whether its draft was refused. @throws Never. */
export function AxisRangeField(props: RangeProps) {
  const { state } = useEditor();
  const { min, max, message, invalidMin, invalidMax, commit } = useRangeDraft(props);
  const ticks = state.drawnTicks[props.axis];
  const channel = props.chart.encoding[props.axis];
  const config = axisConfigOf(channel);
  const share = shareAxis(props.chart, props.axis);
  const range = authoredDomainOf(channel) ? 'last' : 'automatic';
  return (
    <>
      <Field label="Range">
        <NumberField
          label="Range minimum"
          value={min}
          percent={share}
          placeholder={ticks && axisText(ticks.first, share)}
          unit={config.labelSuffix}
          isInvalid={invalidMin}
          onChange={(value) => commit(value, max, 'min')}
        />
        <span className="type-label text-muted">to</span>
        <NumberField
          label="Range maximum"
          value={max}
          percent={share}
          placeholder={ticks && axisText(ticks.last, share)}
          unit={config.labelSuffix}
          isInvalid={invalidMax}
          onChange={(value) => commit(min, value, 'max')}
        />
      </Field>
      {message && (
        <div role="alert">
          <Notice tone="warning" title="Range not applied" isLive={false}>
            {message} The chart keeps its {range} range until this is fixed.
          </Notice>
        </div>
      )}
    </>
  );
}
