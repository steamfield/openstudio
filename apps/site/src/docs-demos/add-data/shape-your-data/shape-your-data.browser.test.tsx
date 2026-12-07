import { renderToString } from 'react-dom/server';
import { beforeEach, describe, expect, it } from 'vitest';
import { type Locator, page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { demoEntry, playCalls } from '../../../demo';
import {
  type ChapterStill,
  chapterResult,
  STILLS_ATTRIBUTE,
} from '../../../demo/react/WalkthroughIsland';
import { type DemoRenderOptions, describeDemo } from '../../../demo/test/describe-demo';
import { preferReducedMotion } from '../../../demo/test/landing-demo';
import { demoContext, staticSvg } from '../../../lib/studio-demo';
import '../../../styles/global.css';
import pageSource from '../../../content/docs/add-data/shape-your-data.mdx?raw';
import ShapeYourData from './ShapeYourData';
import { END_CALLS, END_UI, SHAPE_ID, SHAPE_SCRIPT, SHAPE_TITLE } from './shape-your-data';
import { assistantTranscript, start, stillAlt } from './shape-your-data-project';

beforeEach(() => page.viewport(1280, 900));
const CAPTIONS = SHAPE_SCRIPT.map(({ caption }) => caption);
const GROUP = `Walkthrough: ${SHAPE_TITLE}`;
const STILLS: ChapterStill[] = SHAPE_SCRIPT.map((_, chapter) => {
  const checkpoint = chapterResult(SHAPE_SCRIPT, { calls: END_CALLS, ui: END_UI }, chapter);
  const project = playCalls(
    start(),
    checkpoint.calls,
    demoContext(SHAPE_ID, () => 1000),
  ).project;
  const draw = (width: number) =>
    `data:image/svg+xml,${encodeURIComponent(staticSvg(project, { width, idPrefix: `shape-test-${chapter}-${width}` }))}`;
  return { chapter, alt: stillAlt(project), narrow: draw(335), wide: draw(560) };
});
function read(root: Element) {
  const panel = root.querySelector('fieldset[aria-label="Editor"]');
  if (!panel) throw new Error('No Editor panel');
  const undo = panel.querySelector('[aria-label="Undo"]');
  const description = undo?.getAttribute('aria-describedby');
  return {
    undo: description ? document.getElementById(description)?.textContent : null,
    controls: [...panel.querySelectorAll<HTMLElement>('button, input, textarea')].map(
      (element) => ({
        name: element.getAttribute('aria-label') ?? element.textContent?.trim(),
        text:
          element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement
            ? element.value
            : element.textContent?.trim(),
        expanded: element.getAttribute('aria-expanded'),
        disabled: element.hasAttribute('disabled'),
      }),
    ),
    rows: [...panel.querySelectorAll('tbody tr')].map((row) =>
      [...row.querySelectorAll('td')].map((cell) => cell.textContent),
    ),
  };
}
function server() {
  const root = document.createElement('div');
  root.innerHTML = renderToString(<ShapeYourData />);
  document.body.append(root);
  try {
    return read(root);
  } finally {
    root.remove();
  }
}
async function reset(root: Locator) {
  const cancel = root.getByRole('button', { name: 'Cancel', exact: true });
  if (cancel.query()) await cancel.click();
  const undo = root.getByRole('button', { name: 'Undo', exact: true });
  while (!(undo.element() as HTMLButtonElement).disabled) await undo.click();
}
async function filter(root: Locator, value: string) {
  await root.getByRole('button', { name: 'Filter rows', exact: true }).click();
  await root.getByRole('button', { name: 'Choose a column Column', exact: true }).click();
  await root.getByRole('option', { name: 'Trips', exact: true }).click();
  await root.getByRole('button', { name: 'is Comparison', exact: true }).click();
  await root.getByRole('option', { name: 'is at least', exact: true }).click();
  await userEvent.fill(root.getByRole('textbox', { name: 'Value', exact: true }), value);
  await root.getByRole('button', { name: 'Apply filter', exact: true }).click();
}
async function mount({
  autoplay = false,
  label = SHAPE_ID,
  timing,
  script,
}: DemoRenderOptions = {}) {
  const index = page.getByRole('group', { name: GROUP, exact: true }).elements().length;
  const wrapper = (auto: boolean) => (
    <div {...{ [STILLS_ATTRIBUTE]: JSON.stringify(STILLS) }}>
      <ShapeYourData autoplay={auto} label={label} timing={timing} script={script} />
    </div>
  );
  const rendered = await render(wrapper(autoplay));
  const root = page.getByRole('group', { name: GROUP, exact: true }).nth(index);
  return {
    root,
    unmount: rendered.unmount,
    read: () => read(root.element()),
    reset: () => reset(root),
    seek: (index: number) =>
      root.getByRole('button', { name: CAPTIONS[index], exact: true }).click(),
    edit: async () => {
      await reset(root);
      await filter(root, '60');
    },
    rebuild: () => rendered.rerender(wrapper(!autoplay)),
  };
}
const allRows = [
  ['2024-01-01', '20'],
  ['2024-01-15', '40'],
  ['2024-02-01', '60'],
  ['2024-02-15', '80'],
  ['2024-03-01', '100'],
  ['2024-03-15', '120'],
];
// The observable filtered panel, including the exact core Undo label and every row/action.
function filteredState() {
  const state = server();
  return {
    undo: 'Filter rows: Trips ≥ 60',
    controls: [
      state.controls[0],
      state.controls[1],
      { ...state.controls[2], name: 'Recipe Filter', text: 'Recipe Filter' },
      { name: 'Move “Filtered: Trips ≥ 60” up', text: 'Move up', expanded: null, disabled: true },
      {
        name: 'Move “Filtered: Trips ≥ 60” down',
        text: 'Move down',
        expanded: null,
        disabled: true,
      },
      { name: 'Remove “Filtered: Trips ≥ 60”', text: 'Remove', expanded: null, disabled: false },
    ],
    rows: allRows.slice(2),
  };
}
describeDemo(demoEntry(SHAPE_ID), {
  script: SHAPE_SCRIPT,
  server,
  edited: filteredState,
  still: {
    read: (view) => {
      const image = view.root.getByRole('img', { name: /^Trips by date,/ }).element();
      return image.getAttribute('aria-label') ?? image.getAttribute('alt');
    },
    fromState: (state) => `Trips by date, ${state.rows.length} rows`,
  },
  captions: (view) =>
    view.root
      .getByRole('list', { name: 'Steps' })
      .getByRole('button')
      .elements()
      .map((button) => button.textContent ?? ''),
  render: mount,
});

describe('Shape your data', () => {
  it('filters all chart rows with core’s Undo label, removes the step, and Undo restores the filter', async () => {
    preferReducedMotion();
    const view = await mount();
    await view.reset();
    expect(view.read().rows).toEqual(allRows);
    await filter(view.root, '60');
    expect(view.read()).toEqual(filteredState());
    await view.root.getByRole('button', { name: 'Remove “Filtered: Trips ≥ 60”' }).click();
    expect(view.read()).toEqual(server());
    expect(view.read().undo).toBe('Remove the step “Filtered: Trips ≥ 60”');
    await view.root.getByRole('button', { name: 'Undo', exact: true }).click();
    expect(view.read()).toEqual(filteredState());
  });
  it('keeps an incomplete filter open with the editor’s refusal and unchanged rows', async () => {
    preferReducedMotion();
    const view = await mount();
    await view.root.getByRole('button', { name: 'Filter rows', exact: true }).click();
    await view.root.getByRole('button', { name: 'Apply filter', exact: true }).click();
    await expect
      .element(view.root.getByRole('alert'))
      .toHaveTextContent('Choose a column for condition 1.');
    expect(view.read().rows).toEqual(allRows);
    await view.root.getByRole('button', { name: 'Cancel', exact: true }).click();
    expect(view.read()).toEqual(server());
  });
  it('runs the month total and calculated share with the exact operation and assistant Undo labels', () => {
    expect(assistantTranscript()).toEqual([
      {
        request: 'Show the monthly total.',
        reply: 'I added up Trips for each month of Date.',
        changes: ['Summarize: sum of Trips by Date (month)'],
        undo: 'Assistant: Summarize: sum of Trips by Date (month)',
      },
      {
        request: 'Add a column with the share of the total.',
        reply:
          'I added Total trips across the months, then divided Trips by Total trips to make Share.',
        changes: [
          'Add the step “Derived: sum of Trips”',
          'Add the step “Derived: Share = Trips ÷ Total trips”',
        ],
        undo: 'Assistant: Add the step “Derived: sum of Trips”',
      },
    ]);
    expect(
      pageSource
        .split('\n')
        .filter((line) => line.startsWith('> - ') || line.startsWith('> **Undo:**')),
    ).toEqual(
      assistantTranscript().flatMap((turn) => [
        ...turn.changes.map((label) => `> - ${label}`),
        `> **Undo:** ${turn.undo}`,
      ]),
    );
  });
});
