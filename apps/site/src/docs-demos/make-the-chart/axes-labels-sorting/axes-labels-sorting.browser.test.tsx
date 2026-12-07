import { renderToString } from 'react-dom/server';
import { beforeEach, describe, expect, it, onTestFinished } from 'vitest';
import { type Locator, page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { type ChapterStill, demoEntry, playCalls, STILLS_ATTRIBUTE } from '../../../demo';
import { chapterResult } from '../../../demo/react/WalkthroughIsland';
import { type DemoRenderOptions, describeDemo } from '../../../demo/test/describe-demo';
import { holdClock, playUntil, preferReducedMotion } from '../../../demo/test/landing-demo';
import { FAST_TIMING } from '../../../demo/test/timing';
import { demoContext, staticSvg } from '../../../lib/studio-demo';
import '../../../styles/global.css';
import AxesLabelsSorting from './AxesLabelsSorting';
import { AXES_ID, AXES_SCRIPT, AXES_TITLE, END_CALLS, END_UI } from './axes-labels-sorting';
import { start, stillAlt } from './axes-labels-sorting-project';

beforeEach(() => page.viewport(1280, 900));
const GROUP = `Walkthrough: ${AXES_TITLE}`;
const CAPTIONS = AXES_SCRIPT.map(({ caption }) => caption);
const STILLS: ChapterStill[] = AXES_SCRIPT.map((_, chapter) => {
  const result = chapterResult(AXES_SCRIPT, { calls: END_CALLS, ui: END_UI }, chapter);
  const { project } = playCalls(start(), result.calls, demoContext('w9'));
  const draw = (width: number) =>
    `data:image/svg+xml,${encodeURIComponent(staticSvg(project, { width }))}`;
  return { chapter, alt: stillAlt(project), narrow: draw(335), wide: draw(560) };
});
type State = { controls: [string, string, string][]; undo: string };
function read(root: Element): State {
  const panel = root.querySelector('fieldset[aria-label="Editor"]');
  if (!panel) throw new Error('W9 needs its Editor panel.');
  const undo = panel.querySelector('button[aria-label="Undo"]');
  return {
    controls: [
      ...panel.querySelectorAll<HTMLElement>('button:not([aria-label="Undo"]), input'),
    ].map((element) => [
      element.getAttribute('role') ??
        (element instanceof HTMLInputElement ? element.type : 'button'),
      element.getAttribute('aria-label') ??
        (element instanceof HTMLInputElement
          ? element.labels?.[0]?.textContent?.trim()
          : element.textContent?.trim()) ??
        '',
      element instanceof HTMLInputElement
        ? element.type === 'radio' || element.type === 'checkbox'
          ? String(element.checked)
          : element.value
        : (element.getAttribute('aria-expanded') ?? element.getAttribute('aria-selected') ?? ''),
    ]),
    undo: document.getElementById(undo?.getAttribute('aria-describedby') ?? '')?.textContent ?? '',
  };
}
function server(): State {
  const root = document.createElement('div');
  root.innerHTML = renderToString(<AxesLabelsSorting />);
  document.body.append(root);
  try {
    return read(root);
  } finally {
    root.remove();
  }
}
const chartName = (root: Locator) => {
  const image = root.getByRole('img', { name: /^Bar chart of illustrative/ }).element();
  return image.getAttribute('aria-label') ?? image.getAttribute('alt');
};
const ALT_FOR_UNDO: Record<string, string> = {
  'Nothing to undo':
    'Bar chart of illustrative weekly journeys; axis title: none; baseline: auto; values: hidden; order: North, South, East, West',
  'Set the horizontal axis title to “Journeys per week”':
    'Bar chart of illustrative weekly journeys; axis title: Journeys per week; baseline: auto; values: hidden; order: North, South, East, West',
  'Include zero on the horizontal axis':
    'Bar chart of illustrative weekly journeys; axis title: Journeys per week; baseline: true; values: hidden; order: North, South, East, West',
  'Show all data labels':
    'Bar chart of illustrative weekly journeys; axis title: Journeys per week; baseline: true; values: shown; order: North, South, East, West',
  'Sort the bars by value, largest first':
    'Bar chart of illustrative weekly journeys; axis title: Journeys per week; baseline: true; values: shown; order: South, West, North, East',
  'Put the bars in a hand-set order':
    'Bar chart of illustrative weekly journeys; axis title: Journeys per week; baseline: true; values: shown; order: South, West, North, East',
};
const TABS: State['controls'] = [
  ['tab', 'Chart type', 'false'],
  ['tab', 'Refine', 'true'],
  ['tab', 'Annotate', 'false'],
  ['tab', 'Layout', 'false'],
];
const EDITED: State = {
  controls: [
    ...TABS,
    ['button', 'Horizontal axis', 'true'],
    ['text', 'X axis title', 'Weekly journeys'],
    ['button', 'Automatic for this chart Zero baseline', 'false'],
    ['button', 'Vertical axis', 'false'],
    ['button', 'Labels', 'false'],
    ['button', 'Sorting', 'false'],
  ],
  undo: 'Set the horizontal axis title to “Weekly journeys”',
};
async function titleAsReader(root: Locator) {
  const section = root.getByRole('button', { name: 'Horizontal axis', exact: true });
  if (section.element().getAttribute('aria-expanded') !== 'true') await section.click();
  await userEvent.fill(
    root.getByRole('textbox', { name: 'X axis title', exact: true }),
    'Weekly journeys',
  );
  await userEvent.keyboard('{Enter}');
}
async function mount({
  label = AXES_ID,
  autoplay = false,
  timing,
  script,
}: DemoRenderOptions = {}) {
  const index = page.getByRole('group', { name: GROUP, exact: true }).elements().length;
  const wrapper = (auto: boolean) => (
    <div {...{ [STILLS_ATTRIBUTE]: JSON.stringify(STILLS) }}>
      <AxesLabelsSorting label={label} autoplay={auto} timing={timing} script={script} />
    </div>
  );
  const rendered = await render(wrapper(autoplay));
  const root = page.getByRole('group', { name: GROUP, exact: true }).nth(index);
  return {
    root,
    read: () => read(root.element()),
    unmount: rendered.unmount,
    reset: async () => {
      const undo = root.getByRole('button', { name: 'Undo', exact: true });
      while (!(undo.element() as HTMLButtonElement).disabled) await undo.click();
      for (const name of ['Horizontal axis', 'Vertical axis', 'Labels', 'Sorting']) {
        const section = root.getByRole('button', { name, exact: true });
        if (section.element().getAttribute('aria-expanded') === 'true') await section.click();
      }
    },
    edit: () => titleAsReader(root),
    seek: (index: number) =>
      root.getByRole('button', { name: CAPTIONS[index], exact: true }).click(),
    rebuild: () => rendered.rerender(wrapper(!autoplay)),
  };
}
describeDemo(demoEntry(AXES_ID), {
  script: AXES_SCRIPT,
  server,
  render: mount,
  edited: () => EDITED,
  captions: (view) =>
    view.root
      .getByRole('list', { name: 'Steps' })
      .getByRole('button')
      .elements()
      .map((button) => button.textContent ?? ''),
  still: { read: (view) => chartName(view.root), fromState: (state) => ALT_FOR_UNDO[state.undo] },
});

describe('W9 axes, labels and sorting', () => {
  it('plays every change with core’s exact Undo label, then Undo restores the preceding whole chart', async () => {
    holdClock({ script: AXES_SCRIPT, timing: FAST_TIMING });
    const view = await mount({ timing: FAST_TIMING });
    const labels: string[] = [];
    const record = () => {
      const next = view.read().undo;
      if (labels.at(-1) !== next) labels.push(next);
    };
    const observer = new MutationObserver(record);
    observer.observe(view.root.element(), {
      subtree: true,
      childList: true,
      characterData: true,
      attributes: true,
    });
    onTestFinished(() => observer.disconnect());
    record();
    await view.root.getByRole('button', { name: 'Play demo', exact: true }).click();
    await playUntil(view.root.getByRole('button', { name: 'Replay demo', exact: true }));
    record();
    expect(labels).toEqual([
      'Put the bars in a hand-set order',
      'Nothing to undo',
      'Set the horizontal axis title to “Journeys per week”',
      'Include zero on the horizontal axis',
      'Show all data labels',
      'Sort the bars by value, largest first',
      'Put the bars in a hand-set order',
    ]);
    expect(view.read()).toEqual({
      controls: [
        ...TABS,
        ['button', 'Horizontal axis', 'false'],
        ['button', 'Vertical axis', 'false'],
        ['button', 'Labels', 'false'],
        ['button', 'Sorting', 'true'],
        ['radio', 'Data', 'false'],
        ['radio', 'Value', 'false'],
        ['radio', 'Name', 'false'],
        ['radio', 'By hand', 'true'],
      ],
      undo: 'Put the bars in a hand-set order',
    });
    await view.root.getByRole('button', { name: 'Undo', exact: true }).click();
    expect(view.read()).toEqual({
      controls: [
        ...TABS,
        ['button', 'Horizontal axis', 'false'],
        ['button', 'Vertical axis', 'false'],
        ['button', 'Labels', 'false'],
        ['button', 'Sorting', 'true'],
        ['radio', 'Data', 'false'],
        ['radio', 'Value', 'true'],
        ['radio', 'Name', 'false'],
        ['radio', 'By hand', 'false'],
      ],
      undo: 'Sort the bars by value, largest first',
    });
  });
  it('lets a reader title the axis, choose its baseline, show values and keep the ranked order By hand', async () => {
    preferReducedMotion();
    const view = await mount();
    await view.reset();
    await titleAsReader(view.root);
    expect(view.read()).toEqual(EDITED);
    await expect.element(view.root.getByText('Title', { exact: true })).toBeVisible();
    await view.root.getByRole('button', { name: / Zero baseline$/ }).click();
    await view.root.getByRole('option', { name: 'Include zero', exact: true }).click();
    await view.root.getByRole('button', { name: 'Horizontal axis', exact: true }).click();
    await view.root.getByRole('button', { name: 'Labels', exact: true }).click();
    await view.root.getByText('Show values', { exact: true }).click();
    await expect
      .element(view.root.getByRole('switch', { name: 'Show values', exact: true }))
      .toBeChecked();
    await view.root.getByRole('button', { name: 'Labels', exact: true }).click();
    await view.root.getByRole('button', { name: 'Sorting', exact: true }).click();
    const order = view.root.getByRole('radiogroup', { name: 'Bar order', exact: true });
    await order.getByText('Value', { exact: true }).click();
    await order.getByText('By hand', { exact: true }).click();
    await expect
      .element(view.root.getByRole('list', { name: 'Bar order, top first', exact: true }))
      .toHaveTextContent('SouthWestNorthEast');
    expect(view.read()).toEqual(server());
    expect(chartName(view.root)).toBe(
      'Bar chart of illustrative weekly journeys; axis title: Weekly journeys; baseline: true; values: shown; order: South, West, North, East',
    );
  });
});
