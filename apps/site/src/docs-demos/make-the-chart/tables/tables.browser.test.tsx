import { renderToString } from 'react-dom/server';
import { beforeEach, describe, expect, it, onTestFinished } from 'vitest';
import { type Locator, page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { type ChapterStill, demoEntry, playCalls, STILLS_ATTRIBUTE } from '../../../demo';
import { chapterResult } from '../../../demo/react/WalkthroughIsland';
import { type DemoRenderOptions, describeDemo } from '../../../demo/test/describe-demo';
import { holdClock, playUntil, preferReducedMotion, rowsOf } from '../../../demo/test/landing-demo';
import { FAST_TIMING } from '../../../demo/test/timing';
import { demoContext, staticSvg } from '../../../lib/studio-demo';
import '../../../styles/global.css';
import Tables from './Tables';
import { start, stillAlt } from './tables-project';
import {
  TABLES_END_CALLS,
  TABLES_END_UI,
  TABLES_ID,
  TABLES_SCRIPT,
  TABLES_TITLE,
} from './tables-script';

beforeEach(() => page.viewport(1280, 900));
const GROUP = `Walkthrough: ${TABLES_TITLE}`;
const CAPTIONS = TABLES_SCRIPT.map(({ caption }) => caption);
const STILLS: ChapterStill[] = TABLES_SCRIPT.map((_, chapter) => {
  const checkpoint = chapterResult(
    TABLES_SCRIPT,
    { calls: TABLES_END_CALLS, ui: TABLES_END_UI },
    chapter,
  );
  const { project } = playCalls(start(), checkpoint.calls, demoContext('w11'));
  const draw = (width: number) =>
    `data:image/svg+xml,${encodeURIComponent(staticSvg(project, { width }))}`;
  return { chapter, alt: stillAlt(project), narrow: draw(335), wide: draw(560) };
});
/** Read SSR as well as the hydrated panel; its hidden controls still carry their written labels. */
function read(root: Element) {
  const panel = root.querySelector('fieldset[aria-label="Editor"]');
  if (!panel) throw new Error('W11 has no Editor panel.');
  const buttons = [...panel.querySelectorAll('button')];
  const named = (pattern: RegExp) =>
    buttons.find((button) =>
      pattern.test(button.getAttribute('aria-label') ?? button.textContent ?? ''),
    );
  const undo = named(/^Undo$/);
  if (!undo) throw new Error('W11 has no Undo.');
  const search = [...panel.querySelectorAll('label')]
    .find((label) => label.textContent?.trim() === 'Let readers search')
    ?.querySelector('input');
  return {
    tab: panel.querySelector('[role="tab"][aria-selected="true"]')?.textContent,
    reading: named(/Table columns & reading/)?.getAttribute('aria-expanded') ?? null,
    column:
      [...panel.querySelectorAll('label')]
        .find((label) => label.textContent?.trim() === 'Column heading')
        ?.querySelector('input')?.value ?? null,
    showAs: named(/(^|\s)Show as$/)?.textContent ?? null,
    search: search?.checked ?? null,
    page: named(/(^|\s)Rows per page$/)?.textContent ?? null,
    undo: document.getElementById(undo.getAttribute('aria-describedby') ?? '')?.textContent ?? '',
  };
}
type State = ReturnType<typeof read>;
function server(): State {
  const root = document.createElement('div');
  root.innerHTML = renderToString(<Tables />);
  document.body.append(root);
  try {
    return read(root);
  } finally {
    root.remove();
  }
}
async function mount({
  label = TABLES_ID,
  autoplay = false,
  timing,
  script,
}: DemoRenderOptions = {}) {
  const index = page.getByRole('group', { name: GROUP, exact: true }).elements().length;
  const wrapped = (auto: boolean) => (
    <div {...{ [STILLS_ATTRIBUTE]: JSON.stringify(STILLS) }}>
      <Tables label={label} autoplay={auto} timing={timing} script={script} />
    </div>
  );
  const rendered = await render(wrapped(autoplay));
  const root = page.getByRole('group', { name: GROUP, exact: true }).nth(index);
  return {
    root,
    read: () => read(root.element()),
    unmount: rendered.unmount,
    reset: async () => {
      const undo = root.getByRole('button', { name: 'Undo', exact: true });
      while (!(undo.element() as HTMLButtonElement).disabled) await undo.click();
      await root.getByRole('tab', { name: 'Chart type', exact: true }).click();
    },
    edit: async () => {
      await root.getByRole('tab', { name: 'Chart type', exact: true }).click();
      await root.getByRole('row', { name: 'Table', exact: true }).click();
    },
    seek: (index: number) =>
      root.getByRole('button', { name: CAPTIONS[index], exact: true }).click(),
    rebuild: () => rendered.rerender(wrapped(!autoplay)),
  };
}
const harness = {
  script: TABLES_SCRIPT,
  server,
  render: mount,
  edited: (before: State): State => ({
    ...before,
    tab: 'Chart type',
    reading: null,
    column: null,
    showAs: null,
    search: null,
    page: null,
    undo: before.undo === 'Nothing to undo' ? 'Change chart type to Table' : before.undo,
  }),
  captions: (view: { root: Locator }) =>
    view.root
      .getByRole('list', { name: 'Steps', exact: true })
      .getByRole('button')
      .elements()
      .map((button) => button.textContent ?? ''),
  still: {
    read: (view: { root: Locator }) =>
      (() => {
        const image = view.root.getByRole('img', { name: /^(Table|Bar chart) titled/ }).element();
        return image.getAttribute('aria-label') ?? image.getAttribute('alt');
      })(),
    fromState: (state: State) =>
      `${state.undo === 'Nothing to undo' ? 'Bar chart' : 'Table'} titled “World energy shares, 2015 and 2024”`,
  },
};
describeDemo(demoEntry(TABLES_ID), harness);

describe('W11 tables', () => {
  it('plays real operations with core’s exact Undo labels, including the default search and page size round trips', async () => {
    holdClock({ script: TABLES_SCRIPT, timing: FAST_TIMING });
    const view = await mount({ timing: FAST_TIMING });
    const labels: string[] = [];
    const record = () => {
      const label = view.read().undo;
      if (labels.at(-1) !== label) labels.push(label);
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
      'Show 10 rows per page',
      'Nothing to undo',
      'Change chart type to Table',
      'Show the 2024 share column as inline bars',
      'Hide table search',
      'Show table search',
      'Show 5 rows per page',
      'Show 10 rows per page',
    ]);
    expect(view.read()).toEqual(server());
  });
  it('offers all eight Show as choices with the disabled requirements core returns for the numeric column', async () => {
    preferReducedMotion();
    const view = await mount();
    await view.seek(2);
    await view.root.getByRole('button', { name: 'Bar Show as', exact: true }).click();
    expect(
      view.root
        .getByRole('listbox', { name: 'Show as' })
        .getByRole('option')
        .elements()
        .map((option) => [option.textContent, option.getAttribute('aria-disabled')]),
    ).toEqual([
      ['Text', null],
      ['Bar', null],
      ['Heatmap', null],
      ['Change', null],
      ['SparklineNeeds number lists', 'true'],
      ['ImageNeeds image links', 'true'],
      ['FlagNeeds country codes', 'true'],
      ['Colored category', null],
    ]);
    await view.root.getByRole('option', { name: 'Heatmap', exact: true }).click();
    await expect
      .element(view.root.getByRole('button', { name: 'Undo', exact: true }))
      .toHaveAccessibleDescription('Show the 2024 share column as a heatmap');
    await view.root.getByRole('button', { name: 'Undo', exact: true }).click();
    await expect
      .element(view.root.getByRole('button', { name: 'Bar Show as', exact: true }))
      .toBeVisible();
  });
  it('lets readers search and sort the real table, and removes its search box when the author turns search off', async () => {
    const view = await mount();
    // A press inside the frame starts the live chart before testing OpenChart’s reader controls.
    await view.root.getByRole('tab', { name: 'Refine', exact: true }).click();
    const search = view.root.getByRole('searchbox', { name: 'Search table' });
    await expect.element(search).toBeVisible();
    await userEvent.fill(search, 'fossil');
    await expect
      .poll(() => rowsOf(view.root))
      .toEqual([
        ['Oil', 'Fossil', '33.90', '31.50', '−2.40'],
        ['Coal', 'Fossil', '28.90', '26.20', '−2.70'],
        ['Gas', 'Fossil', '23', '23.60', '0.60'],
      ]);
    await view.root.getByRole('button', { name: 'Sort by Source', exact: true }).click();
    await expect
      .poll(() => rowsOf(view.root))
      .toEqual([
        ['Coal', 'Fossil', '28.90', '26.20', '−2.70'],
        ['Gas', 'Fossil', '23', '23.60', '0.60'],
        ['Oil', 'Fossil', '33.90', '31.50', '−2.40'],
      ]);
    await view.root.getByRole('checkbox', { name: 'Let readers search' }).click();
    await expect.element(search).not.toBeInTheDocument();
    await expect
      .element(view.root.getByRole('button', { name: 'Undo', exact: true }))
      .toHaveAccessibleDescription('Hide table search');
  });
});
