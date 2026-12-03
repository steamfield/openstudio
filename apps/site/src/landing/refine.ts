/**
 * The refine section's data: the sample it draws, the edits its script makes
 * (as the operations the editor would record), the pointer's script, and the
 * words beside the chart. The island and the server render both build the end
 * state from `REFINE_END_CALLS`, so they can't drift apart.
 */
import { click, type DemoStep, settle, type } from '../components/shared/demo-pointer';
import type { OperationCall } from '../lib/studio-demo';

/** Core's sample the section draws: the energy-mix stacked area. */
export const REFINE_SAMPLE = 'composition';

/** The title the pointer types, true to the sample: renewables were 13.9% of the mix in 2022. */
export const REFINE_TITLE = 'Renewables reached 14% of the mix in 2022';

/** The area the script selects and highlights after the title. */
export const REFINE_SERIES = 'Renewables';

/** The edits the script makes, in order, as the editor records them. */
export const REFINE_END_CALLS: readonly OperationCall[] = [
  { name: 'text.set', input: { key: 'title', text: REFINE_TITLE } },
  { name: 'colors.setHighlight', input: { values: [REFINE_SERIES] } },
];

/** The chart's source line. */
export const REFINE_SOURCE = {
  label: 'Our World in Data, BP Statistical Review of World Energy',
  url: 'https://ourworldindata.org/energy',
};

/** The section's words: the lede and the panel beside the chart, in the editor's own labels. */
export const refineCopy = {
  lede: 'Click the title, an axis or an area, and the fields for that part open beside the chart. Each change is one step you can undo.',
  panelLabel: 'Fields for the selected part',
  nothingSelected: 'Click the title, an axis or an area on the chart.',
  titleField: 'Title',
  highlight: (series: string) => `Highlight ${series}`,
  gridField: 'Grid',
};

/** The accessible name of the target over a chart part, which the pointer and keyboard readers press. */
export const partTargetName = {
  title: 'Select the title',
  axis: (axis: 'x' | 'y') => `Select the ${axis === 'x' ? 'horizontal' : 'vertical'} axis`,
  series: (series: string) => `Select ${series}`,
};

/**
 * The beat, once the chart has drawn: click the title, type the new title (it commits with the last
 * character, as Enter would), then click the Renewables area and highlight it.
 */
export const REFINE_SCRIPT: readonly DemoStep[] = [
  settle(),
  click({ role: 'button', name: partTargetName.title }),
  settle(),
  type({ role: 'textbox', name: refineCopy.titleField }, REFINE_TITLE),
  settle(),
  click({ role: 'button', name: partTargetName.series(REFINE_SERIES) }),
  settle(),
  click({ role: 'button', name: refineCopy.highlight(REFINE_SERIES) }),
  settle(),
];
