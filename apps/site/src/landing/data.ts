/**
 * The `data` section's words, sample table and script (plans/deliver-landing-site.md,
 * the `data` beat). The column types and suggested chart types come from core
 * at run time (src/lib/studio-data.ts); this module only says them in words.
 */
import { click, type DemoStep, settle, wait } from '../components/shared/demo-pointer';
import { site } from '../config';
import type { ColumnReading, FieldType, GalleryTypeId } from '../lib/studio-data';

/** Seats won by each party in a fictional 300-seat parliament. Made up for the demo. */
export const DATA_SAMPLE_CSV = `party,seats
Social Democrats,112
Conservatives,98
Greens,41
Liberals,27
Left Alliance,14
Independents,8
`;

/** The chart type the script picks: core's first suggestion for a text and a number column. */
export const DATA_PICK = { type: 'bar', name: 'Bar' } as const;

/** Searches the editor's own find screen offers, checked against OpenData's catalog. */
export const DATA_EXAMPLE_SEARCHES: readonly string[] = [
  'Unemployment rate since 2000',
  'Median household income by state',
  'US electricity generation by source',
];

export const dataCopy = {
  lede: 'Paste rows from a spreadsheet and the editor reads each column’s type and suggests charts that fit. Or search public tables from agencies like the Census Bureau and BLS.',
  tabsLabel: 'Ways to start',
  pasteTab: 'Paste a table',
  searchTab: 'Search public data',
  pasteLabel: 'Paste a table',
  pastePlaceholder: 'Paste rows with a header row, from a spreadsheet or a CSV file',
  useSample: 'Use the sample table',
  sampleNote: 'Sample data: seats won by each party in a fictional 300-seat parliament.',
  columnsHeading: 'Columns',
  columnsEmpty: 'Paste a table to see how each column reads.',
  suggestionsHeading: 'Suggested for your data',
  suggestionsEmpty:
    'No chart type fits these columns yet. Charts need at least one column of numbers.',
  chartEmpty: 'Pick a suggestion to draw it.',
  readFailed: 'This table could not be read. Check it and try again.',
  searchLabel: 'Search public data',
  searchText:
    'The editor searches public tables through OpenData and imports the one you pick into a new chart.',
  searchAction: 'Search in the editor',
  examplesHeading: 'Try one of these',
  searchNote: 'Your search is sent to OpenData when the editor opens.',
};

/** How the editor's Data step says a column's type: "party is text", "seats is a number". */
const TYPE_WORDS: Record<FieldType, string> = { text: 'text', number: 'a number', date: 'a date' };

/** The column types as one sentence, such as "party is text, seats is a number". */
export function columnTypesSentence(columns: readonly ColumnReading[]): string {
  return columns.map(({ field, type }) => `${field} is ${TYPE_WORDS[type]}`).join(', ');
}

/** The first column of each type, for naming them in a reason. */
function firstOf(columns: readonly ColumnReading[], type: FieldType): string | undefined {
  return columns.find((column) => column.type === type)?.field;
}

/**
 * Why a suggested chart type fits the pasted columns, in a few words that name
 * them. The types are the ones core suggests for a column profile
 * (`suggestChartTypes`); the reason says what that chart shows of these columns.
 */
export function suggestionReason(type: GalleryTypeId, columns: readonly ColumnReading[]): string {
  const text = firstOf(columns, 'text') ?? 'row';
  const number = firstOf(columns, 'number') ?? 'value';
  const date = firstOf(columns, 'date') ?? 'time';
  const numbers = columns
    .filter((column) => column.type === 'number')
    .map((column) => column.field);
  switch (type) {
    case 'bar':
      return `Compares ${number} by ${text}, with room for long names`;
    case 'column':
      return `Compares ${number} by ${text} in upright columns`;
    case 'donut':
      return `Shows each ${text}’s share of all ${number}`;
    case 'line':
      return `Follows ${number} over ${date}`;
    case 'area':
      return `Fills in ${number} over ${date}, to show its size`;
    case 'point':
      return `Plots ${numbers[0] ?? number} against ${numbers[1] ?? number}`;
    case 'histogram':
      return `Shows how ${number} is spread`;
    default:
      return 'Fits these columns';
  }
}

/** The editor's public-data search for `query`, as a link into its find screen. */
export function findDataUrl(query: string): string {
  const trimmed = query.trim();
  return `${site.editorUrl}#/new/find${trimmed ? `?q=${encodeURIComponent(trimmed)}` : ''}`;
}

/** The sample lands in the box as a paste does, the suggestions arrive, and the pointer picks Bar. */
export const DATA_SCRIPT: readonly DemoStep[] = [
  click({ role: 'button', name: dataCopy.useSample }),
  wait(1800),
  click({ role: 'button', name: DATA_PICK.name }),
  settle(),
];
