/** Exchange value-axis positions between amounts and shares without converting either. */
import type {
  Annotation,
  AxisConfig,
  ChartSpec,
  EncodingChannel,
} from '@opendata-ai/openchart-core';
import type { RefineSettings } from '../project-format/types';
import type { Axis } from './axes';

type Units = NonNullable<RefineSettings['units']>;

function usesAxis(note: Annotation, axis: Axis) {
  if (note.type !== 'range') return note[axis] !== undefined;
  return axis === 'x'
    ? note.x1 !== undefined || note.x2 !== undefined
    : note.y1 !== undefined || note.y2 !== undefined;
}

function exchangeNotes(chart: ChartSpec, axis: Axis, saved: Units | undefined, outgoing: Units) {
  const next = { ...chart };
  for (const view of [undefined, 'compact', 'medium', 'full'] as const) {
    const current = view ? chart.overrides?.[view] : chart;
    const restored = saved?.annotations?.filter((entry) => entry.view === view) ?? [];
    if (!current?.annotations && !restored.length) continue;
    const annotations = (current?.annotations ?? []).filter((note, index) => {
      if (!usesAxis(note, axis)) return true;
      (outgoing.annotations ??= []).push({ index, note, ...(view && { view }) });
      return false;
    });
    for (const { index, note } of restored) annotations.splice(index, 0, note);
    if (view) next.overrides = { ...next.overrides, [view]: { ...current, annotations } };
    else next.annotations = annotations;
  }
  return next;
}

/** Exchanges positions on the new channel and axis config. Neither belongs to the old spec. */
export function exchangePositions(
  chart: ChartSpec,
  axis: Axis,
  channel: EncodingChannel,
  config: AxisConfig,
  saved: Units | undefined,
  outgoing: Units,
) {
  const { domain, domainMin, domainMax, ...scale } = channel.scale ?? {};
  if (domain || domainMin !== undefined || domainMax !== undefined) {
    outgoing.range = {
      ...(domain && { domain }),
      ...(domainMin !== undefined && { domainMin }),
      ...(domainMax !== undefined && { domainMax }),
    };
  }
  if (saved?.range || Object.keys(scale).length) channel.scale = { ...scale, ...saved?.range };
  else delete channel.scale;
  if (typeof config.tickStep === 'number') {
    outgoing.tickStep = config.tickStep;
    delete config.tickStep;
  }
  if (saved?.tickStep !== undefined) {
    delete config.tickCount;
    config.tickStep = saved.tickStep;
  }
  return exchangeNotes(chart, axis, saved, outgoing);
}

function positionName(note: Annotation) {
  if (note.type === 'text') return `note “${note.text}”`;
  const kind = note.type === 'range' ? 'range' : 'line';
  const position =
    note.type === 'range' ? `${note.x1 ?? note.y1} to ${note.x2 ?? note.y2}` : (note.x ?? note.y);
  return note.label ? `${kind} “${note.label}”` : `${kind} at ${position}`;
}

/** Name each item in the units it was authored in. */
export function positionNotice(outgoing: Units, percent: boolean) {
  const names = outgoing.annotations?.map(({ note }) => positionName(note)) ?? [];
  if (outgoing.range) names.push('axis range');
  if (outgoing.tickStep !== undefined) names.push('tick interval');
  if (names.length)
    return `Set aside until you ${percent ? 'leave' : 'return to'} Percent: ${names.join(', ')}.`;
}
