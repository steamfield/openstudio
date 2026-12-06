/**
 * The refine section's data: the sample it draws, the edits its script makes
 * (as the operations the editor would record), the pointer's script, and the
 * words beside the chart. The island and the server render both build the end
 * state from the shared setup and `REFINE_END_CALLS`, so they cannot drift apart.
 */
import { click, type DemoStep, settle, type } from '../components/shared/demo-pointer';
import type { ChartSizes } from '../components/shared/demo-stills';
import type { OperationCall } from '../lib/studio-demo';

/** Core's energy-mix sample, redrawn as lines by the setup below. */
export const REFINE_SAMPLE = 'composition';

/** Chart setup, shared by the still and island, before the script's Undo history starts. */
export const REFINE_SETUP_CALLS: readonly OperationCall[] = [
  { name: 'chartType.choose', input: { type: 'line' } },
  { name: 'colors.setHighlight', input: { values: ['Renewables'] } },
];

/** Fixed phone chart height, leaving room for the playbar and fields. */
export const REFINE_PHONE_HEIGHT = 260;

/**
 * The chart host's height on a phone and from 40rem: room for a two-line
 * title above a readable plot. OpenChart draws this chart exactly as
 * tall as its host.
 */
export const REFINE_CHART_SIZES: ChartSizes = {
  phone: REFINE_PHONE_HEIGHT,
  host: { narrow: 400, wide: 440 },
  drawn: { narrow: 400, wide: 440 },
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
  lede: 'Click the title, an axis or a line, and the fields for that part appear. Each change is one step you can undo.',
  panelLabel: 'Fields for the selected part',
  nothingSelected: 'Click the title, an axis or a line on the chart.',
  titleField: 'Title',
  axisTitleField: (axis: 'x' | 'y') => `${axis.toUpperCase()} axis title`,
  highlight: (series: string) => `Highlight ${series}`,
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
  click({ role: 'button', name: partTargetName.title }),
  settle(),
  type({ role: 'textbox', name: refineCopy.titleField }, REFINE_TITLE),
  settle(),
  click({ role: 'button', name: partTargetName.axis(REFINE_AXIS) }),
  settle(),
  type({ role: 'textbox', name: refineCopy.axisTitleField(REFINE_AXIS) }, REFINE_AXIS_TITLE),
  settle(),
];
