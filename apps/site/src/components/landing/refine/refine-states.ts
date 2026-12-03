/**
 * The refine demo's state, apart from React: which chart part is selected,
 * the field a reader is typing in, and the undo history. Its start is the
 * untouched sample; its end, which the server renders, is the sample after
 * `REFINE_END_CALLS` with the Renewables area selected.
 */
import type { ElementRef } from '@opendata-ai/openchart-core';
import { REFINE_END_CALLS, REFINE_SAMPLE, REFINE_SERIES } from '../../../landing/refine';
import { demoContext, type StudioProject, sampleProject } from '../../../lib/studio-demo';
import { type DemoHistory, type OperationContext, playCalls, startHistory } from './demo-history';

/** A part of the chart the demo edits. */
export type Part =
  | { kind: 'title' }
  | { kind: 'axis'; axis: 'x' | 'y' }
  | { kind: 'series'; name: string };

/** Text a reader is typing into a field, before it commits. */
export type Draft = { field: string; text: string };

/** Everything the island shows; `refusal` is the last refused edit's message, shown as written. */
export type RefineState = {
  history: DemoHistory;
  selected: Part | null;
  draft: Draft | null;
  refusal: string | null;
};

/** A fresh operation context for one play of the demo. */
export function refineContext(): OperationContext {
  return demoContext('refine');
}

/** Before the script: the sample as core ships it, nothing selected. */
export function refineStart(): RefineState {
  return {
    history: startHistory(sampleProject(REFINE_SAMPLE)),
    selected: null,
    draft: null,
    refusal: null,
  };
}

/** After the script, and what the server renders. */
export function refineEnd(): RefineState {
  const history = playCalls(sampleProject(REFINE_SAMPLE), REFINE_END_CALLS, refineContext());
  return {
    history,
    selected: { kind: 'series', name: REFINE_SERIES },
    draft: null,
    refusal: null,
  };
}

/** A stable key for a part, for comparing selections and keying targets. */
export function partKey(part: Part): string {
  if (part.kind === 'title') return 'title';
  return part.kind === 'axis' ? `axis:${part.axis}` : `series:${part.name}`;
}

/** The engine's reference for a part, as mount's `select` takes it. */
export function elementFor(part: Part): ElementRef {
  if (part.kind === 'title') return { type: 'chrome', key: 'title', path: '/chrome/title' };
  if (part.kind === 'axis')
    return { type: 'axis', axis: part.axis, path: `/encoding/${part.axis}/axis` };
  return { type: 'series', series: part.name, path: '/encoding/color' };
}

/** The part a selection on the chart names, or null for a part this demo has no fields for. */
export function partFrom(element: ElementRef): Part | null {
  if (element.type === 'chrome') return element.key === 'title' ? { kind: 'title' } : null;
  if (element.type === 'axis')
    return element.axis === 'y2' ? null : { kind: 'axis', axis: element.axis };
  if (element.type === 'series' && element.series !== null)
    return { kind: 'series', name: element.series };
  return null;
}

/** The chart's series, in the order its data first names them. */
export function seriesOf(project: StudioProject): string[] {
  const spec = project.spec;
  if (!('encoding' in spec)) return [];
  const color = spec.encoding.color;
  const field = color && 'field' in color ? color.field : undefined;
  if (!field) return [];
  const names = spec.data.map((row) => String((row as Record<string, unknown>)[field]));
  return [...new Set(names)];
}

/** The series the chart highlights now. */
export function highlightOf(project: StudioProject): string[] {
  const spec = project.spec;
  if (!('encoding' in spec)) return [];
  const color = spec.encoding.color;
  const highlight = color && 'highlight' in color ? color.highlight : undefined;
  return typeof highlight === 'string' ? [highlight] : (highlight ?? []);
}

/** The text of the chart's title. */
export function titleOf(project: StudioProject): string {
  const title = project.spec.chrome?.title;
  return typeof title === 'string' ? title : (title?.text ?? '');
}

/** The title authored on an axis, or an empty string when it has none. */
export function axisTitleOf(project: StudioProject, axis: 'x' | 'y'): string {
  const spec = project.spec;
  if (!('encoding' in spec)) return '';
  // Only some chart types have x and y channels; the rest have no axis title to show.
  const channel: unknown = (spec.encoding as Record<string, unknown>)[axis];
  if (typeof channel !== 'object' || channel === null || !('axis' in channel)) return '';
  const config = channel.axis;
  if (typeof config !== 'object' || config === null || !('title' in config)) return '';
  return typeof config.title === 'string' ? config.title : '';
}
