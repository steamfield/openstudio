/**
 * W1 "Make your first chart" as pure metadata (plans/27-docs-and-demos/walkthrough-catalog.md,
 * W1): the pasted sample, the operations each chapter makes, the editor's labels
 * the script targets, and the seven chapters. The build reads this without React.
 *
 * Labels come from the editor:
 * - "New chart": apps/web/src/library/LibraryScreen.tsx
 * - "Your data", "Create chart": apps/web/src/library/ImportBox.tsx
 * - "Data", "Visualize", "Publish" and the Visualize tabs: apps/web/src/app/routes.ts
 * - "Colors", "Color mode", "Series", "Highlight": apps/web/src/steps/visualize/refine/ColorsSection.tsx and HighlightRows.tsx
 * - "Export image": apps/web/src/steps/publish/ImageSection.tsx
 */
import { chapter, click, type DemoChapter, move, paste, settle, type } from '../../demo/authoring';
import type { DemoMeta } from '../../demo/registry';
import type { OperationCall } from '../../lib/studio-demo';

/** The registry id, also the docs page the walkthrough lives on. */
export const FIRST_CHART_ID = 'docs/get-started/make-your-first-chart';

export const FIRST_CHART_TITLE = 'Make your first chart';

/**
 * Austin MetroBike trips per month in 2023 by pass type (City of Austin open
 * data, MetroBike trips; public domain), as a long table so each pass type is a
 * series the reader can highlight.
 */
const TRIPS: readonly (readonly [
  month: string,
  monthly: number,
  annual: number,
  student: number,
])[] = [
  ['2023-01', 3752, 2011, 11548],
  ['2023-02', 2768, 1605, 9462],
  ['2023-03', 3220, 2807, 12407],
  ['2023-04', 2877, 2544, 13909],
  ['2023-05', 3326, 3119, 4277],
  ['2023-06', 3600, 2976, 4284],
  ['2023-07', 3097, 3247, 5080],
  ['2023-08', 2851, 3077, 10732],
  ['2023-09', 3240, 3023, 23392],
  ['2023-10', 3793, 3056, 25129],
  ['2023-11', 3132, 2257, 16773],
  ['2023-12', 2771, 2147, 8696],
];

/** The series in the order the table first meets them; the first is what Highlight mode starts with. */
export const PASS_TYPES = ['Monthly pass', 'Annual pass', 'Student pass'] as const;

/** The pasted table, tab-separated as a spreadsheet's cells paste. */
export const FIRST_CHART_TSV = [
  'Month\tPass\tTrips',
  ...TRIPS.flatMap(([month, ...counts]) =>
    PASS_TYPES.map((pass, index) => `${month}\t${pass}\t${counts[index]}`),
  ),
].join('\n');

/** The series the story is about; not the first, so chapter 5 ticks it and unticks the first. */
export const STORY_SERIES = 'Student pass';

/** The title chapter 4 types. */
export const FIRST_CHART_CHART_TITLE = 'Student rides follow the semester';

/** The editor's steps and Visualize tabs, by id and visible name. */
export const EDITOR_STEPS = [
  { id: 'data', name: 'Data' },
  { id: 'visualize', name: 'Visualize' },
  { id: 'publish', name: 'Publish' },
] as const;
export const VISUALIZE_TABS = [
  { id: 'chart-type', name: 'Chart type' },
  { id: 'refine', name: 'Refine' },
  { id: 'annotate', name: 'Annotate' },
  { id: 'layout', name: 'Layout' },
] as const;

export const labels = {
  newChart: 'New chart',
  yourData: 'Your data',
  createChart: 'Create chart',
  title: 'Title',
  colorMode: 'Color mode',
  series: 'Series',
  highlight: 'Highlight',
  exportImage: 'Export image',
  highlightSeries: (series: string) => `Highlight ${series}`,
};

const TARGETS = {
  newChart: { role: 'link', name: labels.newChart },
  yourData: { role: 'textbox', name: labels.yourData },
  createChart: { role: 'button', name: labels.createChart },
  visualize: { role: 'link', name: 'Visualize' },
  annotate: { role: 'tab', name: 'Annotate' },
  title: { role: 'textbox', name: labels.title },
  refine: { role: 'tab', name: 'Refine' },
  colors: { role: 'button', name: /^Colors/ },
  highlightMode: { role: 'radio', name: labels.highlight },
  story: { role: 'checkbox', name: labels.highlightSeries(STORY_SERIES) },
  first: { role: 'checkbox', name: labels.highlightSeries(PASS_TYPES[0]) },
  // The editor's Undo and Redo are icon buttons named "Undo" and "Redo" (apps/web/src/editor/HistoryButtons.tsx).
  undo: { role: 'button', name: 'Undo' },
  redo: { role: 'button', name: 'Redo' },
  publish: { role: 'link', name: 'Publish' },
  exportImage: { role: 'button', name: labels.exportImage },
};

const CREATE: OperationCall = { name: 'chartType.applyFirstSuggestion', input: {} };
const SET_TITLE: OperationCall = {
  name: 'text.set',
  input: { key: 'title', text: FIRST_CHART_CHART_TITLE },
};
const HIGHLIGHT_FIRST: OperationCall = {
  name: 'colors.setHighlight',
  input: { values: [PASS_TYPES[0]] },
};
const HIGHLIGHT_BOTH: OperationCall = {
  name: 'colors.setHighlight',
  input: { values: [PASS_TYPES[0], STORY_SERIES] },
};
const HIGHLIGHT_STORY: OperationCall = {
  name: 'colors.setHighlight',
  input: { values: [STORY_SERIES] },
};

/** The project once the script ends: chapter 6's Redo put back the untick its Undo took, so only the story is highlighted. */
export const FIRST_CHART_END_CALLS: readonly OperationCall[] = [
  CREATE,
  SET_TITLE,
  HIGHLIGHT_FIRST,
  HIGHLIGHT_BOTH,
  HIGHLIGHT_STORY,
];

const PASTED = { paste: 'sample' } as const;
const ON_REFINE = { ...PASTED, step: 'visualize', tab: 'refine' } as const;

/** The UI the script leaves: Publish, with Visualize remembering Refine. */
export const FIRST_CHART_END_UI = { ...ON_REFINE, step: 'publish' } as const;

export const FIRST_CHART_SCRIPT: readonly DemoChapter[] = [
  chapter('Open New chart from your charts.', [click(TARGETS.newChart)], {
    calls: [],
    ui: { step: 'charts' },
  }),
  chapter(
    'Paste your table into the box. A spreadsheet’s cells paste as a table.',
    [paste(TARGETS.yourData, FIRST_CHART_TSV)],
    { calls: [], ui: { step: 'new' } },
  ),
  chapter(
    'Press Create chart. The editor reads your columns and picks a chart, here a line chart.',
    [click(TARGETS.createChart), settle()],
    { calls: [], ui: { ...PASTED, step: 'new' } },
  ),
  chapter(
    'Go to Visualize, then Annotate, and give the chart a title that says what it shows.',
    [
      click(TARGETS.visualize),
      settle(),
      click(TARGETS.annotate),
      click(TARGETS.title),
      type(TARGETS.title, FIRST_CHART_CHART_TITLE),
      settle(),
    ],
    { calls: [CREATE], ui: { ...PASTED, step: 'data' } },
  ),
  chapter(
    'Open Refine › Colors and choose Highlight, which starts on Monthly pass. Tick Student pass and untick Monthly pass.',
    [
      click(TARGETS.refine),
      // The editor opens Colors expanded (apps/web/src/ui/Section.tsx:101); pressing it would close it.
      move(TARGETS.colors),
      // Highlight starts on the first series, Monthly pass (HighlightRows.tsx, ColorModeControls).
      click(TARGETS.highlightMode),
      settle(),
      click(TARGETS.story),
      settle(),
      click(TARGETS.first),
      settle(),
    ],
    { calls: [CREATE, SET_TITLE], ui: { ...PASTED, step: 'visualize', tab: 'annotate' } },
  ),
  chapter(
    'Press Undo to take back the last change, then Redo to put it back. Point at either to see the change.',
    [
      move(TARGETS.undo),
      click(TARGETS.undo),
      settle(),
      move(TARGETS.redo),
      click(TARGETS.redo),
      settle(),
    ],
    { calls: FIRST_CHART_END_CALLS, ui: ON_REFINE },
  ),
  chapter(
    'Go to Publish and press Export image to save a PNG.',
    [click(TARGETS.publish), settle(), click(TARGETS.exportImage)],
    { calls: FIRST_CHART_END_CALLS, ui: ON_REFINE },
  ),
];

export const meta: DemoMeta = {
  title: FIRST_CHART_TITLE,
  chapters: FIRST_CHART_SCRIPT.map(({ caption, checkpoint }) => ({ caption, checkpoint })),
};
