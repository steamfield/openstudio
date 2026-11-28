import type { ChromeKey, ElementRef, ObservationIdentity } from '@opendata-ai/openchart-core';
import type { StudioProject } from './project';
import type { SupportedSpec } from './spec-kind';

/**
 * One stable reference scheme for the parts of a chart, used by operation
 * inputs and canvas edits. Annotations are referred to by id, never by index,
 * so a reference survives reordering.
 */

/** A part of a chart: a chrome text, an axis, a series, an annotation, the legend, a column or an observation. */
export type ChartRef =
  | { kind: 'chrome'; key: ChromeKey }
  | { kind: 'axis'; axis: 'x' | 'y' }
  | { kind: 'series'; name: string }
  | { kind: 'annotation'; id: string }
  | { kind: 'legend' }
  | { kind: 'column'; field: string }
  | { kind: 'observation'; id: string; series?: string };

/** "chrome:title", "axis:x", "series:Acme", "annotation:annotation-2", "legend", "column:Rate", "observation:<id>[@<series>]". */
export function formatRef(_ref: ChartRef): string {
  throw new Error('not implemented');
}

/**
 * The reference `text` names, the inverse of {@link formatRef}. Splits on the
 * first ":" so names may hold colons.
 * @throws When the text is not a reference.
 */
export function parseRef(_text: string): ChartRef {
  throw new Error('not implemented');
}

/** OpenChart's ElementRef (annotation by index) to a reference by id; null when the part has no stable identity. */
export function refFromElement(_element: ElementRef, _spec: SupportedSpec): ChartRef | null {
  throw new Error('not implemented');
}

/** The reference to the observation OpenChart's reader identifies. */
export function refFromObservation(_observation: ObservationIdentity): ChartRef {
  throw new Error('not implemented');
}

/** "the title", "the Acme series", "the note “Peak”", "the Rate column", for labels. */
export function refLabel(_ref: ChartRef, _project: StudioProject): string {
  throw new Error('not implemented');
}
