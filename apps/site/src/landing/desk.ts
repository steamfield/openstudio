/**
 * The hero desk's data: the sample it opens, the chart types its list offers,
 * the title the script types, and the script itself (plans/deliver-landing-site.md,
 * the `desk` beat). The operation calls the script's clicks make are listed too,
 * so the server render draws the same end state the script reaches.
 */
import { click, type DemoStep, settle, type, wait } from '../demo/authoring';
import type { OperationCall } from '../lib/studio-demo';

/** Core's revenue sample: five companies' annual revenue as a line chart. */
export const DESK_SAMPLE = 'line';

/**
 * The paper's chart width with the desk at full size, and at a 390px phone,
 * and the imposed figure heights above the compact phone breakpoint. Both
 * stills and the live chart fit chrome inside that height, so reset and title
 * wrapping keep the room reserved; desk-*.browser.test.tsx check the sizes.
 */
export const DESK_STILLS = [
  { id: 'wide', width: 600, height: 571 },
  { id: 'narrow', width: 298, height: 661 },
] as const;

/** Keep the phone paper stable when the keyboard resizes the viewport under the Title field. */
export const DESK_PHONE_HEIGHT = 264;

/** The title the script types over the sample's own. */
export const DESK_TITLE = 'Amazon topped $600 billion in 2024';

/** The compact chart omits its subtitle, so the caption keeps the dates in view. */
export const deskCopy = {
  period: 'Revenue, 2019–2024',
  invitation: 'Try a headline in Refine.',
};

/** The series the script highlights. */
export const DESK_HIGHLIGHT = 'Amazon';

/** The Chart type list: each entry is `chartType.choose` on the same data, named as the editor's gallery names it. */
export const DESK_CHART_TYPES = [
  { type: 'line', name: 'Line' },
  { type: 'grouped-column', name: 'Grouped column' },
  { type: 'stacked-area', name: 'Stacked area' },
] as const;

/** One entry of the Chart type list. */
export type DeskChartType = (typeof DESK_CHART_TYPES)[number];

/** The inspector's two tabs, in order. */
export const DESK_TABS = [
  { id: 'chart-type', name: 'Chart type' },
  { id: 'refine', name: 'Refine' },
] as const;

/** One inspector tab. */
export type DeskTabId = (typeof DESK_TABS)[number]['id'];

/** The accessible name of the Highlight list's checkbox for `series`, as the editor names it. */
export function highlightName(series: string): string {
  return `Highlight ${series}`;
}

/** The operation each of the script's changes makes, in order: what the server render runs to draw the end state. */
export const DESK_SCRIPT_CALLS: readonly OperationCall[] = [
  { name: 'chartType.choose', input: { type: 'grouped-column' } },
  { name: 'chartType.choose', input: { type: 'line' } },
  { name: 'text.set', input: { key: 'title', text: DESK_TITLE } },
  { name: 'colors.setHighlight', input: { values: [DESK_HIGHLIGHT] } },
];

/**
 * About 14 seconds: Grouped column and back to Line, then the Refine tab, a new
 * title typed and committed, and Amazon highlighted. The waits after each
 * redraw let OpenChart's own transition play out before the pointer moves on.
 */
export const DESK_SCRIPT: readonly DemoStep[] = [
  click({ role: 'button', name: 'Grouped column' }),
  settle(),
  wait(1500),
  click({ role: 'button', name: 'Line' }),
  settle(),
  wait(1500),
  click({ role: 'tab', name: 'Refine' }),
  wait(400),
  click({ role: 'textbox', name: 'Title' }),
  wait(350),
  type({ role: 'textbox', name: 'Title' }, DESK_TITLE),
  settle(),
  wait(900),
  click({ role: 'checkbox', name: highlightName(DESK_HIGHLIGHT) }),
  settle(),
];

/** Registry metadata; landing playback has one implicit chapter. */
export const title = 'Hero desk';
export const chapters = [];
