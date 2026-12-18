/**
 * The annotate section's data: the revenue chart it draws, the note the
 * pointer adds and writes, where it drops it, the pointer's script, and the
 * words beside the chart. The island and the server render build the end
 * state from these, so they can't drift apart.
 */
import { MEASURE_NOTE_DROP, NOTE_DROP_ATTRIBUTES } from '../components/landing/annotate/note-drop';
import type { ChartSizes } from '../demo/authoring';
import { click, type DemoStep, drag, settle, type } from '../demo/authoring';
import type { NoteOffset } from '../lib/studio-annotate';

/** Core's sample the section draws: annual revenue for five companies, 2019 to 2024. */
export const ANNOTATE_SAMPLE = 'line';

/** Phone still height. The live chart and its slot adapt to the available screen height. */
export const ANNOTATE_PHONE_HEIGHT = 264;

/**
 * The full chart's host and drawing heights. A live draw of this chart adds the room its
 * title, subtitle, source and footer take below and above a plot as tall as
 * the host, so it runs past the host by that much (measured at the stills'
 * widths; a static render keeps to the height it is given). The still's box
 * reserves the drawn height, so the stage keeps it when the chart replaces it.
 */
export const ANNOTATE_CHART_SIZES: ChartSizes = {
  host: { narrow: 400, wide: 440 },
  drawn: { narrow: 557, wide: 583 },
};

/** The desk's chart heights, including the compact phone drawing. */
export const ANNOTATE_STILL_SIZES: ChartSizes = {
  phone: ANNOTATE_PHONE_HEIGHT,
  host: ANNOTATE_CHART_SIZES.host,
  drawn: { ...ANNOTATE_CHART_SIZES.drawn, narrow: 553 },
};

/** The series the pointer highlights. */
export const ANNOTATE_SERIES = 'Amazon';

/** Where the note is anchored: Amazon's 2024 revenue, in the chart's own values. */
export const NOTE_ANCHOR = { x: '2024-01-01', y: '638' };

/** The text a new note starts with: the value it points at. */
export const NOTE_FIRST_TEXT = '$638 billion';

/**
 * The text the pointer writes. Amazon's revenue rose from $574 billion in 2023,
 * 11% more. Kept short so the dropped note fits left of its point on a phone.
 */
export const NOTE_TEXT = '$638 billion, up 11%';

/**
 * Where the pointer drops the note: up and to the left of its point, above
 * Amazon's line, with room for its connector, from phone width to desktop.
 */
export const NOTE_DROP: NoteOffset = { dx: -180, dy: -30 };

/** How long the pointer's drag of the note takes, in milliseconds. */
export const NOTE_DRAG_MS = 1400;

/** The chart's source line. */
export const ANNOTATE_SOURCE = {
  label: 'Company annual reports (SEC 10-K filings)',
  url: 'https://www.sec.gov/cgi-bin/browse-edgar?action=getcompany',
};

/** The section's words: the lede and the Annotate fields, in the editor's labels. */
export const annotateCopy = {
  lede: 'Make one line stand out, then pin a note to the point that matters. Drag the note away from Amazon’s 2024 figure and the connector follows.',
  panelLabel: 'Annotate',
  highlightLabel: 'Highlight',
  notesHeading: 'Notes',
  noNote: 'Click Amazon’s 2024 point to add a note there.',
  textField: 'Text',
};

/** The accessible names of the press targets over the chart. */
export const annotateTargetName = {
  highlight: (series: string) => `Highlight ${series}`,
  point: (series: string) => `Add a note at ${series}’s 2024 value`,
  note: 'Move the note to open space',
};

/** Shared by the script and the note proxy's keyboard action. */
export const NOTE_MOVE_STEP = drag(
  { role: 'button', name: annotateTargetName.note, proxy: 'chart part' },
  (element) => measureNoteDrop(element),
  NOTE_DRAG_MS,
  { caption: 'Drag the note to open space' },
);

/**
 * The beat, once the chart has drawn: highlight Amazon, add a note at its 2024
 * point, write the note (it commits with the last character, as Enter would),
 * then drag it up and left. The last settle waits for the drop.
 */
export const ANNOTATE_SCRIPT: readonly DemoStep[] = [
  settle(),
  click({
    role: 'button',
    name: annotateTargetName.highlight(ANNOTATE_SERIES),
    proxy: 'chart part',
  }),
  settle(),
  click({ role: 'button', name: annotateTargetName.point(ANNOTATE_SERIES), proxy: 'chart part' }),
  settle(),
  type({ role: 'textbox', name: annotateCopy.textField }, NOTE_TEXT),
  settle(),
  NOTE_MOVE_STEP,
  settle(),
];

/** Travel measured by the island against a zero-offset draw, in screen pixels. */
export function measureNoteDrop(element: HTMLElement): { x: number; y: number } {
  const host = element.closest('.demo-stage')?.querySelector<HTMLElement>('.demo-live');
  host?.dispatchEvent(new Event(MEASURE_NOTE_DROP));
  const x = Number(host?.getAttribute(NOTE_DROP_ATTRIBUTES.x) ?? undefined);
  const y = Number(host?.getAttribute(NOTE_DROP_ATTRIBUTES.y) ?? undefined);
  if (!Number.isFinite(x) || !Number.isFinite(y))
    throw new Error('The annotate note has no measured drop.');
  return { x, y };
}

/** Registry metadata for the landing demo’s implicit chapter. */
export const meta = { title: 'Annotate', chapters: [] };
