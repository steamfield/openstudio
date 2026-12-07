import { renderToString } from 'react-dom/server';
import { beforeEach, describe, expect, it, onTestFinished } from 'vitest';
import { type Locator, page } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { type ChapterStill, demoEntry, playCalls, STILLS_ATTRIBUTE } from '../../../demo';
import { chapterResult } from '../../../demo/react/WalkthroughIsland';
import {
  type DemoRenderOptions,
  describeDemo,
  walkDemoAsReader,
} from '../../../demo/test/describe-demo';
import {
  advanceDemoClock,
  holdClock,
  playUntil,
  preferReducedMotion,
} from '../../../demo/test/landing-demo';
import { FAST_TIMING } from '../../../demo/test/timing';
import { demoContext, staticSvg } from '../../../lib/studio-demo';
import '../../../styles/global.css';
import CheckColumns from './CheckColumns';
import {
  CHECK_COLUMNS_END_CALLS,
  CHECK_COLUMNS_END_UI,
  CHECK_COLUMNS_ID,
  CHECK_COLUMNS_SCRIPT,
  CHECK_COLUMNS_TITLE,
} from './check-columns';
import { start, stillAlt } from './check-columns-project';

beforeEach(() => page.viewport(1280, 900));
const GROUP = `Walkthrough: ${CHECK_COLUMNS_TITLE}`;
const CAPTIONS = CHECK_COLUMNS_SCRIPT.map(({ caption }) => caption);
const STILLS: ChapterStill[] = CHECK_COLUMNS_SCRIPT.map((_, chapter) => {
  const result = chapterResult(
    CHECK_COLUMNS_SCRIPT,
    { calls: CHECK_COLUMNS_END_CALLS, ui: CHECK_COLUMNS_END_UI },
    chapter,
  );
  const { project } = playCalls(start(), result.calls, demoContext('w5'));
  const draw = (width: number) =>
    `data:image/svg+xml,${encodeURIComponent(staticSvg(project, { width }))}`;
  return { chapter, alt: stillAlt(project), narrow: draw(335), wide: draw(560) };
});
type State = { headers: string[]; rows: string[][]; undo: string; notice: string | null };
const NUMBER_LABEL = 'Read Visitors as number and leave 1 value empty';
const NOTICE =
  'Visitors has mixed valuesVisitors is read as text. 2 of 3 values look like numbers. Row 3 holds “unknown”. A chart cannot use this column for values until it is a number.Go to row 3Read as number, leave row 3 empty';
const numeric: State = {
  headers: [
    'Year column, Date, as YYYY. Open column menu',
    'Visitors column, Number. Open column menu',
  ],
  rows: [
    ['2023', '120'],
    ['2024', '150'],
    ['2025', ''],
  ],
  undo: NUMBER_LABEL,
  notice: null,
};
function read(root: Element): State {
  const table = root.querySelector('table[aria-label="Data"]');
  const undo = root.querySelector('button[aria-label="Undo"]');
  if (!table || !undo) throw new Error('W5 needs its data and Undo.');
  return {
    headers: [...table.querySelectorAll('thead button')]
      .filter((button) => !button.hasAttribute('role'))
      .map((button) => button.getAttribute('aria-label') ?? ''),
    rows: [...table.querySelectorAll('tbody tr')].map((row) =>
      [...row.querySelectorAll('td')].map((cell) => cell.textContent?.trim() ?? ''),
    ),
    undo: document.getElementById(undo.getAttribute('aria-describedby') ?? '')?.textContent ?? '',
    notice: root.querySelector('section[aria-label="Column notices"]')?.textContent ?? null,
  };
}
function server(): State {
  const root = document.createElement('div');
  root.innerHTML = renderToString(<CheckColumns />);
  document.body.append(root);
  try {
    return read(root);
  } finally {
    root.remove();
  }
}
async function numberAsReader(root: Locator) {
  const menu = root.getByRole('menu', { name: 'Year column' });
  if (menu.query()) await root.getByRole('button', { name: /^Year column/ }).click();
  await root
    .getByRole('button', { name: 'Read as number, leave row 3 empty', exact: true })
    .click();
}
async function mount({
  label = CHECK_COLUMNS_ID,
  autoplay = false,
  timing,
  script,
}: DemoRenderOptions = {}) {
  const index = page.getByRole('group', { name: GROUP, exact: true }).elements().length;
  const wrapper = (auto: boolean) => (
    <div {...{ [STILLS_ATTRIBUTE]: JSON.stringify(STILLS) }}>
      <CheckColumns autoplay={auto} label={label} timing={timing} script={script} />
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
    },
    edit: () => numberAsReader(root),
    seek: (index: number) =>
      root.getByRole('button', { name: CAPTIONS[index], exact: true }).click(),
    rebuild: () => rendered.rerender(wrapper(!autoplay)),
  };
}
describeDemo(demoEntry(CHECK_COLUMNS_ID), {
  script: CHECK_COLUMNS_SCRIPT,
  server,
  edited: () => numeric,
  render: mount,
  act: async (step, root) => {
    if (step.kind !== 'hover') return false;
    await root.getByRole(step.target.role, { name: step.target.name, exact: true }).hover();
    return true;
  },
  still: {
    read: (view) =>
      view.root
        .getByRole('img', { name: /^Year read as/ })
        .element()
        .getAttribute('alt') ??
      view.root
        .getByRole('img', { name: /^Year read as/ })
        .element()
        .getAttribute('aria-label'),
    fromState: (state) =>
      `Year read as ${state.headers[0].includes('Date') ? 'date' : 'number'}: 2023, 2024, 2025; Visitors read as ${state.notice ? 'text' : 'number'}: 120, 150, ${state.notice ? 'unknown' : 'empty'}`,
  },
  captions: (view) =>
    view.root
      .getByRole('list', { name: 'Steps' })
      .getByRole('button')
      .elements()
      .map((button) => button.textContent ?? ''),
});

describe('W5 check columns', () => {
  it('requires a reader hover gesture instead of silently skipping it', async () => {
    preferReducedMotion();
    const view = await mount();
    await expect(
      walkDemoAsReader(
        demoEntry(CHECK_COLUMNS_ID),
        {
          script: CHECK_COLUMNS_SCRIPT[0].steps,
          render: mount,
          server,
          edited: () => numeric,
        },
        view,
      ),
    ).rejects.toThrow(
      "The docs/add-data/check-columns harness must provide the reader's hover gesture.",
    );
  });

  it.each([
    [0, 'Date, as YYYY3 values, none missingFirst values202320242025'],
    [
      1,
      'Text, 2 of 3 look like numbers3 values, 3 distinct, none missingFirst values120150unknown',
    ],
  ] as const)('keeps the hover card through chapter %i’s motion hold', async (index, text) => {
    const timing = { ...FAST_TIMING, chapterHoldMs: 2000 };
    holdClock({ script: CHECK_COLUMNS_SCRIPT, timing });
    const view = await mount({ timing });
    await view.seek(index);
    await view.root.getByRole('button', { name: 'Play demo', exact: true }).click();
    // The mouseout has fired, but the next chapter has not begun.
    await advanceDemoClock(30 + (index === 0 ? 1200 : 2000) + 1000);
    await expect.element(view.root.getByRole('tooltip')).toHaveTextContent(text);
    await expect
      .element(view.root.getByRole('button', { name: CAPTIONS[index], exact: true }))
      .toHaveAttribute('aria-current', 'step');
  });
  it('plays both core readings with their exact Undo labels and restores the previous whole table', async () => {
    holdClock({ script: CHECK_COLUMNS_SCRIPT, timing: FAST_TIMING });
    const view = await mount({ timing: FAST_TIMING });
    const states: State[] = [];
    const record = () => {
      const next = view.read();
      if (JSON.stringify(states.at(-1)) !== JSON.stringify(next)) states.push(next);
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
    expect(states).toEqual([
      numeric,
      {
        headers: [
          'Year column, Date, as YYYY. Open column menu',
          'Visitors column, Text, 2 of 3 look like numbers. Open column menu',
        ],
        rows: [
          ['2023', '120'],
          ['2024', '150'],
          ['2025', 'unknown'],
        ],
        undo: 'Nothing to undo',
        notice: NOTICE,
      },
      numeric,
      {
        ...numeric,
        headers: [
          'Year column, Number. Open column menu',
          'Visitors column, Number. Open column menu',
        ],
        undo: 'Read Year as number',
      },
      numeric,
    ]);
    await view.root.getByRole('button', { name: 'Undo', exact: true }).click();
    expect(view.read()).toEqual(states[1]);
  });

  it('shows the mixed summary and the missing count after a reader uses the notice', async () => {
    preferReducedMotion();
    const view = await mount();
    await view.reset();
    const header = view.root.getByRole('button', { name: /^Visitors column/ });
    await header.hover();
    await expect
      .element(view.root.getByRole('tooltip'))
      .toHaveTextContent(
        'Text, 2 of 3 look like numbers3 values, 3 distinct, none missingFirst values120150unknown',
      );
    await numberAsReader(view.root);
    expect(view.read()).toEqual(numeric);
    await header.hover();
    await expect
      .element(view.root.getByRole('tooltip'))
      .toHaveTextContent('NumberFrom 120 to 1502 values, 1 missingFirst values120150');
  });
});
