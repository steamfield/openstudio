/**
 * The `data` section's words, sample table and script (plans/deliver-landing-site.md,
 * the `data` beat). The column types and suggested chart types come from core
 * at run time (src/lib/studio-data.ts); this module only says them in words.
 */
import { site } from '../config';
import { click, type DemoStep, settle, type, wait } from '../demo/authoring';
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

/**
 * The paper's chart width when the output column has room, and at a 390px
 * phone, with the height OpenChart draws the end state at each when its host
 * has no height (Chromium, Inter). Data.astro draws a still at each so the
 * live chart takes the room the still held; the data-demo-*.browser.test.tsx files check both.
 */
export const DATA_STILLS = [
  { id: 'wide', width: 600, height: 551 },
  { id: 'narrow', width: 316, height: 574 },
] as const;

/** Phone still height. The live chart and its slot adapt to the available screen height. */
export const DATA_PHONE_HEIGHT = 312;

/** The two seats cells the pointer replaces, one typed value at a time. */
export const DATA_EDITS = [
  { party: 'Conservatives', seats: '86' },
  { party: 'Greens', seats: '53' },
] as const;

/** The sample after the edits; the total remains 300. */
export const DATA_EDITED_CSV = DATA_EDITS.reduce(
  (text, { party, seats }) => text.replace(new RegExp(`${party},\\d+`), `${party},${seats}`),
  DATA_SAMPLE_CSV,
);

/** The final pick; Bar and Column draw before it. All three come from core's suggestions. */
export const DATA_PICK = { type: 'donut', name: 'Donut' } as const;

/**
 * The title the script types once Donut is drawn: what the sample shows. The
 * largest party's 112 of the sample's 300 seats is short of the 151 a
 * majority needs; change it with the sample.
 */
export const DATA_TITLE = 'Social Democrats won 112 of 300 seats, short of a majority';
/** The final chart's description of the fictional parliament. */
export const DATA_SUBTITLE = 'Seats by party, fictional 300-seat parliament';
/** The source line the script types on the final chart. */
export const DATA_SOURCE = 'Source: Electoral Commission, final results';

/** Searches the editor's own find screen offers, checked against OpenData's catalog. */
export const DATA_EXAMPLE_SEARCHES: readonly string[] = [
  'Unemployment rate since 2000',
  'Median household income by state',
  'US electricity generation by source',
];

/** Labels and supporting text for the data island. */
export const dataCopy = {
  lede: 'Paste your rows and OpenStudio suggests charts that fit the columns. Need figures for a story? Search tables from the Census Bureau, BLS and other public sources.',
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
  titleLabel: 'Title',
  subtitleLabel: 'Subtitle',
  sourceLabel: 'Source',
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
 * Bars and columns run along the text column, or the date column when there is
 * no text, as core's assignment does.
 */
export function suggestionReason(type: GalleryTypeId, columns: readonly ColumnReading[]): string {
  const date = firstOf(columns, 'date') ?? 'time';
  const labels = firstOf(columns, 'text') ?? firstOf(columns, 'date') ?? 'row';
  const number = firstOf(columns, 'number') ?? 'value';
  const numbers = columns
    .filter((column) => column.type === 'number')
    .map((column) => column.field);
  switch (type) {
    case 'bar':
      return `Compares ${number} by ${labels}, with room for long names`;
    case 'column':
      return `Compares ${number} by ${labels} in upright columns`;
    case 'donut':
      return `Shows each ${labels}’s share of all ${number}`;
    case 'line':
      return `Follows ${number} over ${date}`;
    case 'area':
      return `Fills the area under ${number} over ${date}`;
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

/**
 * Paste the sample, draw Bar, replace two seats cells, then try Column and
 * Donut. Type a title, subtitle and source, redrawing with every character.
 * Each textarea type step replaces one DATA_EDITS cell, rather than the table.
 * About 29 seconds plus the chart's settles at the landing page's pace.
 */
export const DATA_SCRIPT: readonly DemoStep[] = [
  click({ role: 'button', name: dataCopy.useSample }),
  wait(1800),
  click({ role: 'button', name: 'Bar' }),
  settle(),
  wait(900),
  ...DATA_EDITS.flatMap(({ party, seats }) => [
    click({ role: 'textbox', name: dataCopy.pasteLabel }, { caption: party }),
    wait(350),
    type({ role: 'textbox', name: dataCopy.pasteLabel }, seats, { caption: party }),
    settle(),
    wait(700),
  ]),
  click({ role: 'button', name: 'Column' }),
  settle(),
  wait(1000),
  click({ role: 'button', name: DATA_PICK.name }),
  settle(),
  wait(1000),
  ...[
    { name: dataCopy.titleLabel, text: DATA_TITLE },
    { name: dataCopy.subtitleLabel, text: DATA_SUBTITLE },
    { name: dataCopy.sourceLabel, text: DATA_SOURCE },
  ].flatMap(({ name, text }) => [
    click({ role: 'textbox', name }),
    wait(350),
    type({ role: 'textbox', name }, text),
    settle(),
    wait(650),
  ]),
];

/** Registry metadata; landing playback has one implicit chapter. */
export const title = 'Data';
export const chapters = [];
