/**
 * The closed list of part names. They are saved in a folder's records and sent by agents, so
 * renaming or removing one is a breaking change.
 */

/** The parts a chart is made of, in the order they are listed. A note is `note:<id>` instead. */
export const CHART_PARTS = [
  'title',
  'subtitle',
  'source',
  'byline',
  'notes',
  'alt',
  'type',
  'columns',
  'data',
  'recipe',
  'colors',
  'highlight',
  'axis:x',
  'axis:y',
  'legend',
  'labels',
  'size',
  'motion',
  'theme',
  'map',
  'table',
  'sequence',
  'publish',
  'social',
  'other',
] as const;

/** One of {@link CHART_PARTS}, or a single note by its annotation id. */
export type ChartPart = (typeof CHART_PARTS)[number] | `note:${string}`;

const NAMES: ReadonlySet<string> = new Set(CHART_PARTS);
const NOTE = 'note:';

/** Whether `name` is a part's name. A note's name is one whether or not the note exists. */
export function isChartPart(name: string): name is ChartPart {
  return NAMES.has(name) || (name.startsWith(NOTE) && name.length > NOTE.length);
}

/** The part a note is, by its annotation id. */
export function notePart(id: string): ChartPart {
  return `${NOTE}${id}`;
}

/** The annotation id in a note's part, or undefined for any other part. */
export function noteIdOf(part: ChartPart): string | undefined {
  return part.startsWith(NOTE) ? part.slice(NOTE.length) : undefined;
}
