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

const CHROME_KEYS: readonly ChromeKey[] = ['title', 'subtitle', 'source', 'byline', 'footer'];

const CHROME_NAMES: Record<ChromeKey, string> = {
  title: 'the title',
  subtitle: 'the subtitle',
  source: 'the source',
  byline: 'the byline',
  footer: 'the footer',
};

/** "chrome:title", "axis:x", "series:Acme", "annotation:annotation-2", "legend", "column:Rate", "observation:<id>[@<series>]". */
export function formatRef(ref: ChartRef): string {
  switch (ref.kind) {
    case 'chrome':
      return `chrome:${ref.key}`;
    case 'axis':
      return `axis:${ref.axis}`;
    case 'series':
      return `series:${ref.name}`;
    case 'annotation':
      return `annotation:${ref.id}`;
    case 'legend':
      return 'legend';
    case 'column':
      return `column:${ref.field}`;
    case 'observation':
      return ref.series === undefined
        ? `observation:${ref.id}`
        : `observation:${ref.id}@${ref.series}`;
  }
}

/**
 * The reference `text` names, the inverse of {@link formatRef}. Splits on the
 * first ":" so names may hold colons.
 * @throws {Error} When the text is not a reference.
 */
export function parseRef(text: string): ChartRef {
  if (text === 'legend') return { kind: 'legend' };
  const colon = text.indexOf(':');
  const kind = colon < 0 ? text : text.slice(0, colon);
  const rest = colon < 0 ? '' : text.slice(colon + 1);
  if (rest === '') throw new Error(`“${text}” is not a reference to a part of the chart.`);
  switch (kind) {
    case 'chrome':
      if (CHROME_KEYS.includes(rest as ChromeKey)) return { kind, key: rest as ChromeKey };
      break;
    case 'axis':
      if (rest === 'x' || rest === 'y') return { kind, axis: rest };
      break;
    case 'series':
      return { kind, name: rest };
    case 'annotation':
      return { kind, id: rest };
    case 'column':
      return { kind, field: rest };
    case 'observation': {
      // Observation ids come from OpenChart and hold no "@"; a series name may.
      const at = rest.indexOf('@');
      if (at < 0) return { kind, id: rest };
      if (at > 0) return { kind, id: rest.slice(0, at), series: rest.slice(at + 1) };
      break;
    }
  }
  throw new Error(`“${text}” is not a reference to a part of the chart.`);
}

function annotationsOf(spec: SupportedSpec): readonly { id?: string; text?: unknown }[] {
  const annotations = (spec as { annotations?: unknown }).annotations;
  return Array.isArray(annotations) ? annotations : [];
}

/** OpenChart's ElementRef (annotation by index) to a reference by id; null when the part has no stable identity. */
export function refFromElement(element: ElementRef, spec: SupportedSpec): ChartRef | null {
  switch (element.type) {
    case 'annotation': {
      const id = element.id ?? annotationsOf(spec)[element.index]?.id;
      return id ? { kind: 'annotation', id } : null;
    }
    case 'chrome':
      return { kind: 'chrome', key: element.key };
    case 'legend':
      return { kind: 'legend' };
    case 'legend-entry':
      return { kind: 'series', name: element.series };
    default:
      return null;
  }
}

/** The reference to the observation OpenChart's reader identifies. */
export function refFromObservation(observation: ObservationIdentity): ChartRef {
  return observation.series === undefined
    ? { kind: 'observation', id: observation.observation }
    : { kind: 'observation', id: observation.observation, series: observation.series };
}

/** "the title", "the Acme series", "the note “Peak”", "the Rate column", for labels. */
export function refLabel(ref: ChartRef, project: StudioProject): string {
  switch (ref.kind) {
    case 'chrome':
      return CHROME_NAMES[ref.key];
    case 'axis':
      return ref.axis === 'x' ? 'the horizontal axis' : 'the vertical axis';
    case 'series':
      return `the ${ref.name} series`;
    case 'annotation': {
      const note = annotationsOf(project.spec).find((annotation) => annotation.id === ref.id);
      return typeof note?.text === 'string' ? `the note “${note.text}”` : 'the note';
    }
    case 'legend':
      return 'the legend';
    case 'column':
      return `the ${ref.field} column`;
    case 'observation':
      return ref.series === undefined ? 'the data point' : `the ${ref.series} data point`;
  }
}
