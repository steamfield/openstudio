/**
 * The hero desk's shared demo contract, plus two regressions: Undo after restoring the committed title, and a failed live
 * chart while the title is drafted.
 * Real operations, the real chart drawn through `mountVisualization` and the real pointer player, with held timeouts and
 * condition waits as in the other desk files. Shared fixtures are in desk.test-support.tsx.
 */

import '@fontsource/inter/latin-400.css';
import '@fontsource/inter/latin-500.css';
import '@fontsource/inter/latin-600.css';
import '@fontsource/inter/latin-700.css';
// The page's base styles and tokens, as BaseLayout loads them.
import '../../../styles/global.css';
import { afterEach, beforeEach, expect, onTestFinished, test, vi } from 'vitest';
import { type Locator, page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { demoEntry, LIVE_UNAVAILABLE_TEXT, NOTHING_TO_UNDO } from '../../../demo';
import { describeDemo } from '../../../demo/test/describe-demo';
import { holdClock, region } from '../../../demo/test/landing-demo';
import { FAST_TIMING } from '../../../demo/test/timing';
import { DESK_SCRIPT, DESK_TITLE } from '../../../landing/desk';
import {
  chart,
  colorMap,
  Desk,
  drawnTitle,
  failChartMeasurement,
  playedDesk,
  SAMPLE_TITLE,
  seen,
  showServerRender,
  stillsHtml,
} from './desk.test-support';
import { HeroDesk } from './HeroDesk';

afterEach(() => {
  vi.restoreAllMocks();
});

beforeEach(async () => {
  await page.viewport(1280, 900);
});

/** Durable project output; the parity cases above wait for and assert every animated series color. */
function contractRead(root: Locator) {
  const state = seen(root);
  return {
    chart: state.chart,
    endLabels: state.endLabels,
    tab: state.tab,
    chartType: state.chartType,
    title: state.title,
    highlighted: state.highlighted,
    undo: state.undo,
  };
}

function contractServer() {
  const server = showServerRender('Hero contract server');
  try {
    return contractRead(server);
  } finally {
    server.element().remove();
  }
}

const CONTRACT_LABEL = 'Hero contract';

describeDemo(demoEntry('landing/hero'), {
  script: DESK_SCRIPT,
  server: contractServer,
  edited: (before) => ({
    ...before,
    tab: 'Refine',
    title: 'Reader',
    chart: before.chart?.replace(/showing .* from/, 'showing Reader from') ?? null,
    undo: 'Undo: Set the title to “Reader”',
  }),
  render: async () => {
    const rendered = await render(<Desk label={CONTRACT_LABEL} timing={FAST_TIMING} />);
    const root = region(CONTRACT_LABEL);
    await expect.element(chart(root)).toBeVisible();
    return {
      root,
      read: () => contractRead(root),
      reset: async () => {
        while (root.getByRole('button', { name: /^Undo: / }).query()) {
          await root.getByRole('button', { name: /^Undo: / }).click();
        }
        await root.getByRole('tab', { name: 'Chart type', exact: true }).click();
      },
      edit: async () => {
        await root.getByRole('tab', { name: 'Refine', exact: true }).click();
        await root.getByRole('textbox', { name: 'Title', exact: true }).fill('Reader');
        await userEvent.keyboard('{Enter}');
      },
      unmount: rendered.unmount,
    };
  },
});

test('restoring the committed title before Undo still undoes the highlight', async () => {
  const desk = await playedDesk();
  const before = seen(desk);
  const field = desk.getByRole('textbox', { name: 'Title', exact: true });
  await field.fill('Temporary title');
  await expect.element(drawnTitle(desk, 'Temporary title')).toBeVisible();
  await field.fill(DESK_TITLE);
  const undo = desk.getByRole('button', { name: 'Undo: Highlight Amazon', exact: true });
  await expect.element(undo).toBeVisible();
  await undo.click();
  await expect
    .poll(() => seen(desk))
    .toEqual({
      ...before,
      colors: colorMap(),
      endLabels: ['Amazon: 638', 'Apple: 396', 'Alphabet: 350', 'Microsoft: 262', 'Meta: 164'],
      highlighted: [],
      undo: `Undo: Set the title to “${DESK_TITLE}”`,
    });
});

test('a failed live chart keeps the start still while the title is drafted', async () => {
  const stills = stillsHtml();
  holdClock({ script: DESK_SCRIPT, timing: FAST_TIMING });
  document.documentElement.setAttribute('data-motion-ready', '');
  onTestFinished(() => document.documentElement.removeAttribute('data-motion-ready'));
  failChartMeasurement();
  await render(
    <section aria-label="Drafting failed desk" className="desk-frame" data-reveal>
      <HeroDesk timing={FAST_TIMING}>
        <div dangerouslySetInnerHTML={{ __html: stills }} />
      </HeroDesk>
    </section>,
  );
  const desk = region('Drafting failed desk');
  await expect.element(desk.getByText(LIVE_UNAVAILABLE_TEXT)).toBeVisible();
  await expect.element(desk.getByRole('button', { name: NOTHING_TO_UNDO })).toBeDisabled();
  await expect.element(drawnTitle(desk, SAMPLE_TITLE)).toBeVisible();
  await desk.getByRole('tab', { name: 'Refine', exact: true }).click();
  const before = seen(desk);
  await desk.getByRole('textbox', { name: 'Title', exact: true }).fill('Reader draft');
  expect(seen(desk)).toEqual({
    ...before,
    title: 'Reader draft',
    undo: 'Undo: Set the title to “Reader draft”',
  });
  await desk
    .getByRole('button', { name: 'Undo: Set the title to “Reader draft”', exact: true })
    .click();
  expect(seen(desk)).toEqual(before);
});
