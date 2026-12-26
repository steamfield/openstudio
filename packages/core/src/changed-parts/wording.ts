/** Changed parts in words an author uses, with what a part usually drags along named beside it. */
import { AXIS_NAMES } from '../operations/axes';
import { type CHART_PARTS, type ChartPart, noteIdOf } from './names';
import type { NoteTexts } from './notes';

/** A changed part and the changed parts it stands for when it is described or accepted. */
export interface PartGroup {
  part: ChartPart;
  includes: ChartPart[];
}

const WORDS: Record<(typeof CHART_PARTS)[number], string> = {
  title: 'title',
  subtitle: 'description',
  source: 'source',
  byline: 'byline',
  notes: 'notes',
  alt: 'alt text',
  type: 'chart type',
  columns: 'columns',
  data: 'data',
  recipe: 'data steps',
  colors: 'colors',
  highlight: 'highlight',
  'axis:x': AXIS_NAMES.x,
  'axis:y': AXIS_NAMES.y,
  legend: 'legend',
  labels: 'labels',
  size: 'size',
  motion: 'motion',
  theme: 'theme',
  map: 'map settings',
  table: 'table settings',
  sequence: 'sequence',
  publish: 'published data',
  social: 'social layouts',
  other: 'other settings',
};

/** What a change of the head usually changes with it. A head never appears under another head. */
const DRAGS_ALONG: Partial<Record<ChartPart, readonly ChartPart[]>> = {
  type: ['columns', 'highlight', 'axis:x', 'axis:y', 'legend', 'labels', 'map', 'table'],
  theme: ['colors'],
};

/**
 * Groups parts for wording and for accepting. Never use the groups to decide what changed. A part
 * whose head isn't in `parts` stands alone.
 *
 * @param notes - The notes on the chart after the change. With them, a note that disappeared
 *   while the type changed is grouped under the type; without them every note stands alone.
 */
export function partGroups(parts: readonly ChartPart[], notes?: NoteTexts): PartGroup[] {
  const wentWithType = (part: ChartPart) => {
    const id = noteIdOf(part);
    return id !== undefined && notes !== undefined && !notes.has(id);
  };
  const groups = parts.map((part) => ({
    part,
    includes: parts.filter(
      (other) => DRAGS_ALONG[part]?.includes(other) || (part === 'type' && wentWithType(other)),
    ),
  }));
  const grouped = new Set(groups.flatMap(({ includes }) => includes));
  return groups.filter(({ part }) => !grouped.has(part));
}

/** "a", "a and b", "a, b and c". */
function listed(words: readonly string[]): string {
  if (words.length < 2) return words.join('');
  return `${words.slice(0, -1).join(', ')} and ${words.at(-1)}`;
}

function wordsFor(part: ChartPart, notes: NoteTexts | undefined): string {
  const id = noteIdOf(part);
  if (id === undefined) return WORDS[part as keyof typeof WORDS];
  return `note “${notes?.get(id) || id}”`;
}

/**
 * The parts as a phrase for a sentence, such as "title, chart type (with its columns and legend)".
 * Empty for no parts.
 *
 * @param notes - The notes on the chart, from `noteTexts`. A note is quoted by its text when it is
 *   there and has one, and by its id otherwise.
 */
export function describeParts(parts: readonly ChartPart[], notes?: NoteTexts): string {
  return partGroups(parts, notes)
    .map(({ part, includes }) => {
      const words = wordsFor(part, notes);
      if (!includes.length) return words;
      return `${words} (with its ${listed(includes.map((other) => wordsFor(other, notes)))})`;
    })
    .join(', ');
}
