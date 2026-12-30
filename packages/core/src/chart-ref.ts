/** Converts engine elements and observations to stable chart-part references. */
import type { ChromeKey, ElementRef, ObservationIdentity } from '@opendata-ai/openchart-core';
import type { StudioProject } from './project';
import { isPlainObject } from './project-format/fields';
import type { SupportedSpec } from './spec-kind';

/**
 * One stable reference scheme for the parts of a chart, used by operation
 * inputs and canvas edits. Annotations are referred to by id, never by index,
 * so a reference survives reordering.
 */

/** A part of a chart: a chrome text, an axis, a series, an annotation, the legend, a column or an observation. @throws Never. */
export type ChartRef =
  | { kind: 'chrome'; key: ChromeKey }
  | { kind: 'axis'; axis: 'x' | 'y' }
  | { kind: 'series'; name: string }
  | { kind: 'annotation'; id: string }
  | { kind: 'legend' }
  | { kind: 'column'; field: string }
  | { kind: 'observation'; id: string; series?: string };

/** The chart's chrome texts, in the order they read from top to bottom. @throws Never. */
export const CHROME_KEYS: readonly ChromeKey[] = [
  'title',
  'subtitle',
  'source',
  'byline',
  'footer',
];

const CHROME_NAMES: Record<ChromeKey, string> = {
  title: 'the title',
  subtitle: 'the description',
  source: 'the source',
  byline: 'the byline',
  footer: 'the notes',
};

// OpenChart observation ids and series names may hold "@", the separator, so
// observation parts escape "%" and "@".
function escapePart(text: string): string {
  return text.replaceAll('%', '%25').replaceAll('@', '%40');
}

function unescapePart(text: string): string {
  return text.replaceAll('%40', '@').replaceAll('%25', '%');
}

/** "chrome:title", "axis:x", "series:Acme", "annotation:annotation-2", "legend", "column:Rate", "observation:<id>[@<series>]". @throws Never. */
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
        ? `observation:${escapePart(ref.id)}`
        : `observation:${escapePart(ref.id)}@${escapePart(ref.series)}`;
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
  if (colon < 0) throw new Error(`“${text}” is not a reference to a part of the chart.`);
  switch (kind) {
    case 'chrome':
      if (CHROME_KEYS.includes(rest as ChromeKey)) return { kind, key: rest as ChromeKey };
      break;
    case 'axis':
      if (rest === 'x' || rest === 'y') return { kind, axis: rest };
      break;
    case 'series':
      // A blank category is a real series, so "series:" names it.
      return { kind, name: rest };
    case 'annotation':
      if (rest !== '') return { kind, id: rest };
      break;
    case 'column':
      if (rest !== '') return { kind, field: rest };
      break;
    case 'observation': {
      const [id, series, extra] = rest.split('@');
      // "row-1@" names the observation in the blank series.
      if (id === '' || extra !== undefined) break;
      return series === undefined
        ? { kind, id: unescapePart(id) }
        : { kind, id: unescapePart(id), series: unescapePart(series) };
    }
  }
  throw new Error(`“${text}” is not a reference to a part of the chart.`);
}

function isText(value: unknown): value is string {
  return typeof value === 'string';
}

/** Whether `value` is a reference in object form, as an operation input may give it. @throws Never. */
export function isChartRef(value: unknown): value is ChartRef {
  if (!isPlainObject(value)) return false;
  switch (value.kind) {
    case 'chrome':
      return CHROME_KEYS.some((key) => key === value.key);
    case 'axis':
      return value.axis === 'x' || value.axis === 'y';
    case 'series':
      return isText(value.name);
    case 'annotation':
      return isText(value.id);
    case 'legend':
      return true;
    case 'column':
      return isText(value.field);
    case 'observation':
      return isText(value.id) && (value.series === undefined || isText(value.series));
    default:
      return false;
  }
}

function annotationsOf(
  spec: SupportedSpec,
): readonly { id?: string; text?: unknown; label?: unknown }[] {
  const annotations = (spec as { annotations?: unknown }).annotations;
  return Array.isArray(annotations) ? annotations : [];
}

/**
 * OpenChart's ElementRef (annotation by index) to a reference by id; null when the part has no
 * stable identity. A table column's key is its data field, so it becomes `column:<field>`.
 * @throws Never.
 */
export function refFromElement(element: ElementRef, spec: SupportedSpec): ChartRef | null {
  switch (element.type) {
    case 'axis':
      // Studio has no section for a second x or y axis.
      return element.axis === 'x2' || element.axis === 'y2'
        ? null
        : { kind: 'axis', axis: element.axis };
    case 'mark':
    case 'series':
      return typeof element.series === 'string' ? { kind: 'series', name: element.series } : null;
    case 'annotation': {
      const annotations = annotationsOf(spec);
      const id = element.id ?? annotations[element.index]?.id;
      // OpenChart allows repeated ids; a repeated one names no single note.
      const unique = annotations.filter((annotation) => annotation.id === id).length === 1;
      return id && unique ? { kind: 'annotation', id } : null;
    }
    case 'chrome':
      return { kind: 'chrome', key: element.key };
    case 'legend':
      return { kind: 'legend' };
    case 'legend-entry':
      return { kind: 'series', name: element.series };
    case 'column':
      return { kind: 'column', field: element.key };
    default:
      return null;
  }
}

/** The reference to the observation OpenChart's reader identifies. @throws Never. */
export function refFromObservation(observation: ObservationIdentity): ChartRef {
  return observation.series === undefined
    ? { kind: 'observation', id: observation.observation }
    : { kind: 'observation', id: observation.observation, series: observation.series };
}

/** "the title", "the Acme series", "the note “Peak”", "the Rate column", for labels. @throws Never. */
export function refLabel(ref: ChartRef, project: StudioProject): string {
  switch (ref.kind) {
    case 'chrome':
      return CHROME_NAMES[ref.key];
    case 'axis':
      return ref.axis === 'x' ? 'the horizontal axis' : 'the vertical axis';
    case 'series':
      return ref.name === '' ? 'the blank series' : `the ${ref.name} series`;
    case 'annotation': {
      const note = annotationsOf(project.spec).find((annotation) => annotation.id === ref.id);
      const name = typeof note?.text === 'string' ? note.text : note?.label;
      return typeof name === 'string' && name !== '' ? `the note “${name}”` : 'the note';
    }
    case 'legend':
      return 'the legend';
    case 'column':
      return `the ${ref.field} column`;
    case 'observation':
      return ref.series === undefined ? 'the data point' : `the ${ref.series} data point`;
  }
}

/** Resolves a stable reference to an engine element. @throws Never. */
export function elementFromRef(ref: ChartRef, spec: SupportedSpec): ElementRef | null {
  if (ref.kind === 'axis')
    return { type: 'axis', axis: ref.axis, path: `/encoding/${ref.axis}/axis` };
  if (ref.kind === 'series') return { type: 'series', series: ref.name, path: '/encoding/color' };
  if (ref.kind === 'chrome') return { type: 'chrome', key: ref.key, path: `/chrome/${ref.key}` };
  if (ref.kind === 'legend') return { type: 'legend', path: '/legend' };
  if (ref.kind !== 'annotation' || !ref.id) return null;
  const notes = annotationsOf(spec);
  const matches = notes.flatMap((note, index) => (note.id === ref.id ? [index] : []));
  return matches.length === 1
    ? { type: 'annotation', index: matches[0], id: ref.id, path: `/annotations/${matches[0]}` }
    : null;
}
