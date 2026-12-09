/**
 * The docs home's own words: the masthead sentence, the five steps beside the
 * lead chart (each naming the page that teaches it), and the sentence each area
 * section opens with. Page names, descriptions and counts are never written
 * here; home-data.ts reads them from the pages.
 */
import type { AreaId } from '../../../lib/docs-types';

/** The sentence beside the page title. */
export const MASTHEAD =
  'Turn a spreadsheet into a chart, table or map in the browser, then export an image or an embed.';

/** One step of the lead chart's making: what was done, and the docs page id that teaches it. */
export type LeadStep = { text: string; page: string };

/** How the lead chart was made, in order. Each page id must exist, or the build fails. */
export const LEAD_STEPS: readonly LeadStep[] = [
  { text: 'Paste the monthly trip counts from a spreadsheet.', page: 'add-data/paste-a-table' },
  {
    text: 'Press Create chart, and the editor picks a line chart from your columns.',
    page: 'make-the-chart/choose-a-chart-type',
  },
  { text: 'Write a title that says what the chart shows.', page: 'make-the-chart/notes-and-text' },
  {
    text: 'Highlight the student pass so the other two step back.',
    page: 'make-the-chart/highlight-and-color',
  },
  { text: 'Export it as a PNG.', page: 'share/export-an-image' },
];

/** The steps panel's name. */
export const STEPS_NAME = 'How this chart was made';

/** The sentence beside each area's heading. */
export const AREA_LEDES: Readonly<Record<AreaId, string>> = {
  use: 'Get your data in, make the chart, give it your house style and share it.',
  run: 'The hosted editor, a static build, local mode with your charts as files, or Docker.',
  reference:
    'The chart types and operations lists are read from the editor’s own code when the site is built.',
};
