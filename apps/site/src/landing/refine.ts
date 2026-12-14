/**
 * The refine section's data: the sample it draws, the edits its script makes
 * (as the operations the editor would record), the pointer's script, and the
 * words beside the chart. The island and the server render both build the end
 * state from the shared setup and `REFINE_END_CALLS`, so they cannot drift apart.
 */
import type { ChartSizes } from '../demo/authoring';
import { click, type DemoStep, settle, type } from '../demo/authoring';
import type { OperationCall } from '../lib/studio-demo';

/** Core's energy-mix sample, redrawn as lines by the setup below. */
export const REFINE_SAMPLE = 'composition';

/** Chart setup, shared by the still and island, before the script's Undo history starts. */
export const REFINE_SETUP_CALLS: readonly OperationCall[] = [
  { name: 'chartType.choose', input: { type: 'line' } },
  { name: 'colors.setHighlight', input: { values: ['Renewables'] } },
];

/** Phone still height. The live chart and its slot adapt to the available screen height. */
export const REFINE_PHONE_HEIGHT = 336;

/** The desk's chart heights. OpenChart draws this chart as tall as its host. */
export const REFINE_CHART_SIZES: ChartSizes = {
  phone: REFINE_PHONE_HEIGHT,
  host: { narrow: 400, wide: 536 },
  drawn: { narrow: 400, wide: 536 },
};

/** The title the pointer types, true to the sample: renewables were 13.9% of the mix in 2022. */
export const REFINE_TITLE = 'Renewables reached 14% of the mix in 2022';

/** The axis the script retitles after the title: the vertical one. */
export const REFINE_AXIS = 'y';

/** The vertical axis title the pointer types, naming the world as the title doesn't. */
export const REFINE_AXIS_TITLE = 'Share of world primary energy · %';

/** The edits the script makes, in order, as the editor records them. */
export const REFINE_END_CALLS: readonly OperationCall[] = [
  { name: 'text.set', input: { key: 'title', text: REFINE_TITLE } },
  { name: 'axis.setTitle', input: { axis: REFINE_AXIS, title: REFINE_AXIS_TITLE } },
];

/** The chart's source line. */
export const REFINE_SOURCE = {
  label: 'Our World in Data, BP Statistical Review of World Energy',
  url: 'https://ourworldindata.org/energy',
};

/** The section's words: the lede and the panel beside the chart, in the editor's own labels. */
export const refineCopy = {
  lede: 'Select a title, axis or line to see just the controls for that part. Try changing the title here, then undo the edit.',
  panelLabel: 'Fields for the selected part',
  nothingSelected: 'Click the title, an axis or a line on the chart.',
  titleField: 'Title',
  axisTitleField: (axis: 'x' | 'y') => `${axis.toUpperCase()} axis title`,
};

/** The accessible name of the target over a chart part, which the pointer and keyboard readers press. */
export const partTargetName = {
  title: 'Select the title',
  axis: (axis: 'x' | 'y') => `Select the ${axis === 'x' ? 'horizontal' : 'vertical'} axis`,
  series: (series: string) => `Select ${series}`,
};

/**
 * The beat, once the chart has drawn: click the title, type the new title (it commits with the last
 * character, as Enter would), then click the vertical axis and type its new title the same way.
 */
export const REFINE_SCRIPT: readonly DemoStep[] = [
  settle(),
  click({ role: 'button', name: partTargetName.title, proxy: 'chart part' }),
  settle(),
  type({ role: 'textbox', name: refineCopy.titleField }, REFINE_TITLE),
  settle(),
  click({ role: 'button', name: partTargetName.axis(REFINE_AXIS), proxy: 'chart part' }),
  settle(),
  type({ role: 'textbox', name: refineCopy.axisTitleField(REFINE_AXIS) }, REFINE_AXIS_TITLE),
  settle(),
];

/** Registry metadata for the landing demo’s implicit chapter. */
export const meta = { title: 'Refine', chapters: [] };
