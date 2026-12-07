/** W9 metadata. Labels: AxisSection, LabelsSection and SortingSection in the editor's Refine tab. */
import { chapter, click, type DemoChapter, move, settle, type } from '../../../demo/authoring';
import type { DemoMeta } from '../../../demo/registry';
import type { OperationCall } from '../../../lib/studio-demo';

export const AXES_ID = 'docs/make-the-chart/axes-labels-sorting';
export const AXES_TITLE = 'Axes, labels and sorting';
export const AXIS_TITLE = 'Journeys per week';
/** Illustrative counts, rather than a claim about a real transport network. */
export const SAMPLE = 'Route\tJourneys\nNorth\t1200\nSouth\t1800\nEast\t900\nWest\t1500';
export const VALUE_ORDER = ['South', 'West', 'North', 'East'];
export const END_CALLS: readonly OperationCall[] = [
  { name: 'axis.setTitle', input: { axis: 'x', title: AXIS_TITLE } },
  { name: 'axis.setZeroBaseline', input: { axis: 'x', choice: 'true' } },
  { name: 'labels.setDataLabels', input: { choice: 'all' } },
  { name: 'sorting.setOrder', input: { axis: 'y', by: 'value', descending: true } },
  {
    name: 'sorting.setOrder',
    input: { axis: 'y', by: 'manual', descending: false, order: VALUE_ORDER },
  },
];
export const END_UI = { section: 'sorting' };
const checkpoint = (count: number, section: string) => ({
  calls: END_CALLS.slice(0, count),
  ui: { section },
});
const section = (name: string) => ({ role: 'button' as const, name: new RegExp(`^${name}`) });
export const AXES_SCRIPT: readonly DemoChapter[] = [
  chapter(
    'Click an axis on the chart, or open its section in Refine.',
    [click({ role: 'button', name: 'Select the horizontal axis', proxy: 'chart part' }), settle()],
    checkpoint(0, 'none'),
  ),
  chapter(
    'Give the axis a title.',
    [type({ role: 'textbox', name: 'X axis title' }, AXIS_TITLE), settle()],
    checkpoint(0, 'x'),
  ),
  chapter(
    'Choose Include zero in Zero baseline so bar lengths start at zero.',
    [
      click({ role: 'button', name: / Zero baseline$/ }),
      click({ role: 'option', name: 'Include zero' }),
      settle(),
    ],
    checkpoint(1, 'x'),
  ),
  chapter(
    'Turn on Show values to label every bar.',
    [
      click(section('Horizontal axis')),
      click(section('Labels')),
      click({ role: 'switch', name: 'Show values' }),
      settle(),
    ],
    checkpoint(2, 'x'),
  ),
  chapter(
    'Sort the bars by Value in Bar order, largest first.',
    [
      click(section('Labels')),
      click(section('Sorting')),
      move({ role: 'radiogroup', name: 'Bar order' }),
      click({ role: 'radio', name: 'Value' }),
      settle(),
    ],
    checkpoint(3, 'labels'),
  ),
  chapter(
    'Choose By hand to keep an order you can rearrange.',
    [
      move({ role: 'radiogroup', name: 'Bar order' }),
      click({ role: 'radio', name: 'By hand' }),
      settle(),
    ],
    checkpoint(4, 'sorting'),
  ),
];
export const meta: DemoMeta = {
  title: AXES_TITLE,
  chapters: AXES_SCRIPT.map(({ caption, checkpoint }) => ({ caption, checkpoint })),
};
