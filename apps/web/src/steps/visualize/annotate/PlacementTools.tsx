/** Arms one canvas note tool and explains its next gesture. */
import type { AnnotationPlacementTool, ChartSpec } from '@opendata-ai/openchart-core';
import { markOf } from '@openstudio/core/chart-type';
import { useSyncExternalStore } from 'react';
import { useEditor } from '../../../editor/EditorProvider';
import { ToolButtons } from '../../../ui';
import {
  ANNOTATION_KIND_OPTIONS,
  placementAxis,
  placementWords,
  rangeLineReason,
} from './annotations';

function observePointer(onChange: () => void) {
  const media = window.matchMedia('(pointer: coarse)');
  media.addEventListener('change', onChange);
  return () => media.removeEventListener('change', onChange);
}

function isCoarsePointer() {
  return window.matchMedia('(pointer: coarse)').matches;
}

function placementHint(tool: AnnotationPlacementTool | null, chart: ChartSpec, coarse: boolean) {
  if (!tool)
    return coarse
      ? 'Double-tap the chart where the note goes.'
      : 'Double-click the chart where the note goes.';
  const label = ANNOTATION_KIND_OPTIONS.find(({ value }) => value === tool.type)?.label;
  const off = coarse ? `Press ${label} again to turn it off.` : `Esc turns ${label} off.`;
  if (tool.type === 'range') {
    const across = placementWords(chart) === 'years' ? 'years on the chart' : 'chart';
    return `Drag across the ${across} to place the range. ${off}`;
  }
  const target = tool.type === 'text' ? 'note' : 'line';
  return `${coarse ? 'Tap' : 'Click'} the chart where the ${target} goes. ${off}`;
}

/** The Text, Range and Line tools, with an empty selection between placements. @throws Never. */
export function PlacementTools({ chart }: { chart: ChartSpec }) {
  const { state, dispatch, previewRef } = useEditor();
  const coarse = useSyncExternalStore(observePointer, isCoarsePointer);
  if (state.social.enabled)
    return (
      <p className="type-caption text-muted">
        Switch to Devices to place new notes on the interactive chart.
      </p>
    );
  const arc = markOf(chart) === 'arc';
  const options = ANNOTATION_KIND_OPTIONS.map((option) => ({
    ...option,
    isDisabled: arc || (option.value !== 'text' && placementAxis(chart) === null),
  }));
  const change = (value: AnnotationPlacementTool['type'] | null) => {
    const axis = value && value !== 'text' ? placementAxis(chart) : null;
    const tool: AnnotationPlacementTool | null =
      value === 'text' ? { type: 'text' } : value && axis ? { type: value, axis } : null;
    previewRef.current?.setPlacementTool(tool);
    dispatch({ type: 'placementToolChanged', tool });
  };
  const reason = arc
    ? rangeLineReason(chart, 'all')
    : placementAxis(chart) === null
      ? rangeLineReason(chart)
      : undefined;
  return (
    <div className="grid gap-2">
      <span className="type-label text-ink-2">Add</span>
      <ToolButtons
        label="Add a note"
        options={options}
        value={state.placementTool?.type ?? null}
        onChange={change}
      />
      <output className="type-caption text-muted">
        {reason ?? placementHint(state.placementTool, chart, coarse)}
      </output>
    </div>
  );
}
