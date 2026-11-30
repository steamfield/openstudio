/** Optional range bounds and inline refusal for a numeric axis. */
import type { ChartSpec } from '@opendata-ai/openchart-core';
import { useEffect, useState } from 'react';
import { useEditor } from '../../../editor/EditorProvider';
import { Field, Notice, NumberField } from '../../../ui';

type RangeProps = {
  chart: ChartSpec;
  axis: 'x' | 'y';
  onInvalid(invalid: boolean): void;
};

function useRangeDraft({ chart, axis, onInvalid }: RangeProps) {
  const { state, applyInDialog } = useEditor();
  const project = state.history.present;
  const [draft, setDraft] = useState<{
    project: typeof project;
    min: number | null;
    max: number | null;
    message: string;
  } | null>(null);
  if (draft && draft.project !== project) setDraft(null);
  const current = draft?.project === project ? draft : null;
  useEffect(() => {
    onInvalid(current !== null);
    return () => onInvalid(false);
  }, [current, onInvalid]);
  const channel = chart.encoding[axis];
  const scale = channel?.scale;
  const domain = scale?.domain;
  const numericDomain =
    domain?.length === 2 && domain.every((end) => typeof end === 'number') ? domain : undefined;
  const min = current ? current.min : (scale?.domainMin ?? numericDomain?.[0] ?? null);
  const max = current ? current.max : (scale?.domainMax ?? numericDomain?.[1] ?? null);
  const commit = (min: number | null, max: number | null) => {
    const outcome = applyInDialog({ name: 'axis.setRange', input: { axis, min, max } });
    setDraft(outcome.ok ? null : { project, min, max, message: outcome.message });
  };
  return { min, max, message: current?.message, commit };
}

/** Edits the range and reports whether its draft was refused. @throws Never. */
export function AxisRangeField(props: RangeProps) {
  const { state } = useEditor();
  const { min, max, message, commit } = useRangeDraft(props);
  const ticks = state.drawnTicks[props.axis];
  const axis = props.chart.encoding[props.axis]?.axis;
  const config = typeof axis === 'object' && axis ? axis : {};
  return (
    <>
      <Field label="Range">
        <NumberField
          label="Range minimum"
          value={min}
          placeholder={ticks && String(ticks.first)}
          unit={config.labelSuffix}
          isInvalid={message !== undefined}
          onChange={(value) => commit(value, max)}
        />
        <span className="type-label text-muted">to</span>
        <NumberField
          label="Range maximum"
          value={max}
          placeholder={ticks && String(ticks.last)}
          unit={config.labelSuffix}
          onChange={(value) => commit(min, value)}
        />
      </Field>
      {message && (
        <div role="alert">
          <Notice tone="warning" title="Range not applied" isLive={false}>
            {message} The chart keeps its last range until this is fixed.
          </Notice>
        </div>
      )}
    </>
  );
}
