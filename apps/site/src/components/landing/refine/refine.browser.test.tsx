/**
 * The refine demo in Chromium, with the real energy-mix chart drawn through
 * `mountVisualization` in select mode and the real operations behind every
 * field. Reduced motion leaves the island to the reader in its end state; a
 * coarse pointer autoplays the player's beats with a travelling arrow at
 * the page's own pace.
 */

import { isInaccessible } from '@testing-library/dom';
import '../../../styles/global.css';
import '../../shared/chart-fonts';
import { renderToString } from 'react-dom/server';
import { beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { cdp, type Locator, page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import {
  COARSE_POINTER_QUERY,
  demoEntry,
  demoStills,
  LIVE_UNAVAILABLE_TEXT,
  legendForEndLabels,
  PINNED_KEYBOARD_SETTLE_MS,
  STILL_WIDTHS,
} from '../../../demo';
import { describeDemo } from '../../../demo/test/describe-demo';
import {
  browserMatches,
  currentCaption,
  finishDockedRun,
  holdClock,
  playUntil,
  preferReducedMotion,
  recordBarCaptions,
  recordFocusMoves,
  region,
  stageOffset,
  walkScript,
} from '../../../demo/test/landing-demo';
import { scriptTargets } from '../../../demo/test/script-targets';
import {
  REFINE_AXIS_TITLE,
  REFINE_CHART_SIZES,
  REFINE_PHONE_HEIGHT,
  REFINE_SCRIPT,
  REFINE_TITLE,
} from '../../../landing/refine';
import { initAnalytics } from '../../../lib/analytics';
import { fakeSdk } from '../../../lib/analytics.test-support';
import { specFor, staticSvg } from '../../../lib/studio-demo';
import { pointAlongLine } from '../../../test/chart-points';
import { chartSvg } from '../../../test/chart-svg';
import { compactSpec } from './compact-spec';
import { RefineDemo } from './RefineDemo';
import { RefineFields } from './RefineFields';
import { refineEnd } from './refine-states';

const SAMPLE_TITLE = 'Fossil fuels still dominate the mix';

const TITLE_LABEL = `Undo: Set the title to “${REFINE_TITLE}”`;
const AXIS_LABEL = `Undo: Set the vertical axis title to “${REFINE_AXIS_TITLE}”`;

/** What the panel shows at the script's end: the vertical axis and its retitle. */
const END_PANEL = {
  heading: 'Vertical axis',
  fields: [`Y axis title: ${REFINE_AXIS_TITLE}`],
  pressed: [],
  undo: AXIS_LABEL,
};

/** The build-time still Refine.astro inlines, from the same end state and sizes. */
const STILLS = demoStills(REFINE_CHART_SIZES.drawn).map(({ id, width, height }) => {
  const { project } = refineEnd().history;
  const phoneProject = {
    ...project,
    spec: legendForEndLabels(compactSpec(specFor(project), REFINE_PHONE_HEIGHT)),
  };
  return {
    id,
    svg: staticSvg(id === 'narrow' ? phoneProject : project, {
      width,
      height: id === 'narrow' ? REFINE_PHONE_HEIGHT : height,
      idPrefix: `refine-${id}`,
    }),
  };
});

/** The island with its real still, inside a named region, as the page places it. */
function Island({ label }: { label: string }) {
  return (
    <section aria-label={label}>
      <RefineDemo>
        {STILLS.map(({ id, svg }) => (
          <div key={id} data-still={id} dangerouslySetInnerHTML={{ __html: svg }} />
        ))}
      </RefineDemo>
    </section>
  );
}

/** The live chart, named by OpenChart from its title. */
function chartTitled(island: Locator, title: string): Locator {
  return island.getByRole('img', { name: new RegExp(`showing ${title}`) });
}

function lineChartName(title: string): string {
  return `Line chart showing ${title} across 8 categories with 5 series (Oil, Natural Gas, Coal, Renewables, Nuclear) (40 data points)`;
}

/** What the fields panel shows: its heading, its fields' values, pressed options and the Undo line. */
function panelOf(island: Locator) {
  const panel = island.getByRole('region', { name: 'Fields for the selected part' });
  return {
    heading: panel.getByRole('heading').elements()[0]?.textContent ?? null,
    fields: panel
      .getByRole('textbox')
      .elements()
      .map((input) => {
        const field = input as HTMLInputElement;
        return `${field.labels?.[0]?.textContent}: ${field.value}`;
      }),
    pressed: panel
      .getByRole('checkbox', { checked: true })
      .elements()
      .map((checkbox) =>
        checkbox instanceof HTMLInputElement ? checkbox.labels?.[0]?.textContent : null,
      ),
    undo: island.getByRole('button', { name: /^(Undo:|Nothing to undo)/ }).element().textContent,
  };
}

beforeEach(async () => {
  await page.viewport(1280, 900);
});

describe('the refine demo', () => {
  it('at the first settle the chart has no selected part and the panel asks for one', async () => {
    await page.viewport(1280, 900);
    holdClock({ frames: true });
    let firstFrame:
      | { panel: ReturnType<typeof panelOf>; selectedParts: (string | null)[] }
      | undefined;
    const island = region('First settle');
    const observer = new MutationObserver(() => {
      if (firstFrame) return;
      const drawing = chartTitled(island, SAMPLE_TITLE).query();
      if (!drawing || isInaccessible(drawing)) return;
      // OpenChart's selection overlay has no role or accessible name. Read it
      // inside the drawing, as use-live-chart's theme-selection test does.
      firstFrame = {
        panel: panelOf(island),
        selectedParts: [...chartSvg(drawing).querySelectorAll('.oc-selection-overlay rect')].map(
          (outline) => outline.getAttribute('stroke'),
        ),
      };
    });
    observer.observe(document.body, { subtree: true, childList: true, attributes: true });
    onTestFinished(() => observer.disconnect());
    await render(<Island label="First settle" />);
    await expect
      .poll(() => firstFrame)
      .toEqual({
        panel: { heading: null, fields: [], pressed: [], undo: 'Nothing to undo yet' },
        selectedParts: [],
      });
  });

  it("resolves each of the script's targets when the script reaches it", async () => {
    preferReducedMotion();
    const screen = await render(<Island label="Refine" />);
    const island = region('Refine');
    await expect.element(chartTitled(island, REFINE_TITLE)).toBeVisible();
    // Undo twice, back to the sample the script starts from.
    await island.getByRole('button', { name: AXIS_LABEL }).click();
    await island.getByRole('button', { name: TITLE_LABEL }).click();
    await expect.element(chartTitled(island, SAMPLE_TITLE)).toBeVisible();

    const walked = await walkScript(island.element() as HTMLElement, REFINE_SCRIPT);
    expect(walked).toHaveLength(scriptTargets(REFINE_SCRIPT).length);
    expect(walked.map((element) => element.localName)).toEqual([
      'button',
      'input',
      'button',
      'input',
    ]);
    await expect.element(chartTitled(island, REFINE_TITLE)).toBeVisible();
    await expect.element(island.getByRole('button', { name: AXIS_LABEL })).toBeVisible();
    expect(panelOf(island)).toEqual(END_PANEL);
    screen.unmount();
  });

  it('ends a full play in the state the server renders', async () => {
    browserMatches(COARSE_POINTER_QUERY, true);
    holdClock();
    const server = document.createElement('div');
    server.innerHTML = renderToString(<Island label="Server render" />);
    document.body.append(server);
    await render(<Island label="Played" />);
    const played = region('Played');
    await expect
      .poll(async () => {
        await vi.advanceTimersByTimeAsync(100);
        const field = played.getByRole('textbox', { name: 'Title' }).elements()[0] as
          | HTMLInputElement
          | undefined;
        return field?.value.startsWith('Renewables re') && field.value.length < REFINE_TITLE.length;
      })
      .toBe(true);
    await played.getByRole('button', { name: 'Pause demo' }).click();
    const partial = (played.getByRole('textbox', { name: 'Title' }).element() as HTMLInputElement)
      .value;
    expect(partial).not.toBe(REFINE_TITLE);
    await expect
      .element(chartTitled(played, partial).getByText(partial, { exact: true }))
      .toBeVisible();
    expect(panelOf(played)).toEqual({
      heading: 'Title',
      fields: [`Title: ${partial}`],
      pressed: [],
      undo: 'Nothing to undo yet',
    });
    await played.getByRole('button', { name: 'Play demo' }).click();
    // The beats at the page's own pace: the title commits, then the axis title.
    await playUntil(played.getByRole('button', { name: TITLE_LABEL }));
    await expect.element(played.getByRole('button', { name: TITLE_LABEL })).toBeVisible();
    await playUntil(played.getByRole('button', { name: 'Replay demo' }));
    await expect.element(played.getByRole('button', { name: 'Replay demo' })).toBeVisible();
    await expect.element(chartTitled(played, REFINE_TITLE)).toBeVisible();
    await expect
      .element(played.getByRole('img', { name: lineChartName(REFINE_TITLE), exact: true }))
      .toBeVisible();
    expect(
      played
        .getByRole('img')
        .getByLabelText(/: line with 8 data points$/, { exact: false })
        .elements()
        .map((mark) => mark.getAttribute('aria-label')),
    ).toEqual([
      'Oil: line with 8 data points',
      'Natural Gas: line with 8 data points',
      'Coal: line with 8 data points',
      'Nuclear: line with 8 data points',
      'Renewables: line with 8 data points',
    ]);
    await expect
      .element(chartTitled(played, REFINE_TITLE).getByText(REFINE_AXIS_TITLE, { exact: true }))
      .toBeVisible();

    expect(panelOf(played)).toEqual(END_PANEL);
    expect(panelOf(region('Server render'))).toEqual(END_PANEL);
    // The real still names the same type, data and title the live chart draws.
    await expect
      .element(
        region('Server render').getByRole('img', {
          name: lineChartName(REFINE_TITLE),
          exact: true,
        }),
      )
      .toBeInTheDocument();
    server.remove();
    await played.getByRole('button', { name: AXIS_LABEL }).click();
    await played.getByRole('button', { name: TITLE_LABEL }).click();
    await expect.element(chartTitled(played, SAMPLE_TITLE)).toBeVisible();
    await expect
      .element(played.getByRole('button', { name: 'Nothing to undo yet' }))
      .toBeDisabled();
  });

  it('clicking the title on the chart selects it and opens the Title field', async () => {
    preferReducedMotion();
    await render(<Island label="Select" />);
    const island = region('Select');
    const chart = chartTitled(island, REFINE_TITLE);
    await expect.element(chart).toBeVisible();
    expect(panelOf(island)).toEqual(END_PANEL);

    await userEvent.click(chart.getByText(REFINE_TITLE, { exact: true }));
    await expect.element(island.getByRole('textbox', { name: 'Title' })).toHaveValue(REFINE_TITLE);
    expect(panelOf(island)).toEqual({
      heading: 'Title',
      fields: [`Title: ${REFINE_TITLE}`],
      pressed: [],
      undo: AXIS_LABEL,
    });
  });

  it('clicking a line selects it, toggles its Highlight and undoes the change', async () => {
    preferReducedMotion();
    await render(<Island label="Line" />);
    const island = region('Line');
    const chart = chartTitled(island, REFINE_TITLE);
    await expect.element(chart).toBeVisible();
    expect(panelOf(island)).toEqual(END_PANEL);

    const line = chart.getByLabelText('Renewables: line with 8 data points', {
      exact: true,
    });
    await expect.element(line).toBeInTheDocument();
    // OpenChart takes clicks once its entrance has ended, so the reader clicks until it does.
    await expect
      .poll(async () => {
        await userEvent.click(chart, {
          position: pointAlongLine(chart.element(), line.element(), 0.5),
        });
        return panelOf(island).heading;
      })
      .toBe('Renewables');
    await expect
      .element(island.getByRole('checkbox', { name: 'Highlight Renewables', checked: true }))
      .toBeVisible();
    expect(panelOf(island)).toEqual({
      heading: 'Renewables',
      fields: [],
      pressed: ['Renewables'],
      undo: AXIS_LABEL,
    });
    await island
      .getByRole('region', { name: 'Fields for the selected part' })
      .getByRole('group', { name: 'Highlight', exact: true })
      .getByText('Renewables', { exact: true })
      .click();
    expect(panelOf(island)).toEqual({
      heading: 'Renewables',
      fields: [],
      pressed: [],
      undo: 'Undo: Turn off highlight',
    });
    await island.getByRole('button', { name: 'Undo: Turn off highlight' }).click();
    await expect
      .element(island.getByRole('checkbox', { name: 'Highlight Renewables', checked: true }))
      .toBeVisible();
    expect(
      island
        .getByRole('group', { name: 'Parts of the chart' })
        .getByRole('button')
        .elements()
        .map((button) => button.getAttribute('aria-label')),
    ).toEqual([
      'Select the title',
      'Select the vertical axis',
      'Select the horizontal axis',
      'Select Oil',
      'Select Natural Gas',
      'Select Coal',
      'Select Renewables',
      'Select Nuclear',
    ]);
    (
      island.getByRole('button', { name: 'Select Coal', exact: true }).element() as HTMLElement
    ).focus();
    await userEvent.keyboard('{Enter}');
    expect(panelOf(island)).toEqual({ heading: 'Coal', fields: [], pressed: [], undo: AXIS_LABEL });
  });

  it('clicking an axis on the chart selects it and opens its title field', async () => {
    preferReducedMotion();
    await render(<Island label="Axis" />);
    const island = region('Axis');
    const chart = chartTitled(island, REFINE_TITLE);
    await expect.element(chart).toBeVisible();
    expect(panelOf(island)).toEqual(END_PANEL);

    await userEvent.click(chart.getByText('2017', { exact: true }));
    await expect.element(island.getByRole('textbox', { name: 'X axis title' })).toHaveValue('');
    expect(panelOf(island)).toEqual({
      heading: 'Horizontal axis',
      fields: ['X axis title: '],
      pressed: [],
      undo: AXIS_LABEL,
    });
  });

  it('redraws each Title keystroke before Enter records one named Undo step', async () => {
    preferReducedMotion();
    await render(<Island label="Edit" />);
    const island = region('Edit');
    await expect.element(chartTitled(island, REFINE_TITLE)).toBeVisible();
    // A keyboard reader's way in: the title's press target, focused and pressed.
    (island.getByRole('button', { name: 'Select the title' }).element() as HTMLElement).focus();
    await userEvent.keyboard('{Enter}');
    const field = island.getByRole('textbox', { name: 'Title' });
    await userEvent.fill(field, 'Oil is');
    await expect
      .element(chartTitled(island, 'Oil is').getByText('Oil is', { exact: true }))
      .toBeVisible();
    await userEvent.type(field, ' still');
    await expect
      .element(chartTitled(island, 'Oil is still').getByText('Oil is still', { exact: true }))
      .toBeVisible();
    expect(panelOf(island)).toEqual({
      heading: 'Title',
      fields: ['Title: Oil is still'],
      pressed: [],
      undo: AXIS_LABEL,
    });
    await userEvent.type(field, ' the largest source');
    await expect
      .element(
        chartTitled(island, 'Oil is still the largest source').getByText(
          'Oil is still the largest source',
          { exact: true },
        ),
      )
      .toBeVisible();
    await userEvent.keyboard('{Enter}');

    await expect.element(chartTitled(island, 'Oil is still the largest source')).toBeVisible();
    const undo = island.getByRole('button', { name: /^(Undo:|Nothing to undo)/ });
    const labels: string[] = [];
    const titles: string[] = [];
    for (let step = 0; step < 3; step++) {
      labels.push((await undo.findElement()).textContent ?? '');
      await undo.click();
      titles.push(
        ((await island.getByRole('textbox', { name: 'Title' }).findElement()) as HTMLInputElement)
          .value,
      );
    }
    expect(labels).toEqual([
      'Undo: Set the title to “Oil is still the largest source”',
      AXIS_LABEL,
      TITLE_LABEL,
    ]);
    await expect.element(undo).toHaveTextContent('Nothing to undo yet');
    await expect.element(undo).toBeDisabled();
    expect(titles).toEqual([REFINE_TITLE, REFINE_TITLE, SAMPLE_TITLE]);
    await expect.element(chartTitled(island, SAMPLE_TITLE)).toBeVisible();
  });

  it('redraws each Y axis title keystroke before blur records one named Undo step', async () => {
    preferReducedMotion();
    await render(<Island label="Axis edit" />);
    const island = region('Axis edit');
    const chart = chartTitled(island, REFINE_TITLE);
    await expect.element(chart).toBeVisible();
    const field = island.getByRole('textbox', { name: 'Y axis title' });
    await userEvent.fill(field, 'World');
    await expect.element(chart.getByText('World', { exact: true })).toBeVisible();
    await userEvent.type(field, ' energy');
    await expect.element(chart.getByText('World energy', { exact: true })).toBeVisible();
    expect(panelOf(island)).toEqual({
      heading: 'Vertical axis',
      fields: ['Y axis title: World energy'],
      pressed: [],
      undo: AXIS_LABEL,
    });
    await userEvent.type(field, ' share');
    await expect.element(chart.getByText('World energy share', { exact: true })).toBeVisible();
    await userEvent.tab();
    await expect
      .element(
        island.getByRole('button', {
          name: 'Undo: Set the vertical axis title to “World energy share”',
        }),
      )
      .toBeVisible();
    await island
      .getByRole('button', { name: 'Undo: Set the vertical axis title to “World energy share”' })
      .click();
    await expect.element(chart.getByText(REFINE_AXIS_TITLE, { exact: true })).toBeVisible();
    expect(panelOf(island)).toEqual(END_PANEL);
  });

  it('keeps drawing when title and axis title drafts are empty, and restores both with Undo', async () => {
    preferReducedMotion();
    await render(<Island label="Empty drafts" />);
    const island = region('Empty drafts');
    await expect.element(chartTitled(island, REFINE_TITLE)).toBeVisible();
    (island.getByRole('button', { name: 'Select the title' }).element() as HTMLElement).focus();
    await userEvent.keyboard('{Enter}');
    const title = island.getByRole('textbox', { name: 'Title' });
    await expect
      .element(island.getByRole('img').getByText(REFINE_TITLE, { exact: true }))
      .toBeVisible();
    await userEvent.fill(title, '');
    await expect.element(island.getByRole('img')).toBeVisible();
    await expect
      .element(island.getByRole('img').getByText(REFINE_TITLE, { exact: true }))
      .not.toBeInTheDocument();
    await userEvent.keyboard('{Enter}');
    expect(panelOf(island)).toEqual({
      heading: 'Title',
      fields: ['Title: '],
      pressed: [],
      undo: 'Undo: Clear the title',
    });
    (
      island.getByRole('button', { name: 'Select the vertical axis' }).element() as HTMLElement
    ).focus();
    await userEvent.keyboard('{Enter}');
    const axis = island.getByRole('textbox', { name: 'Y axis title' });
    await expect
      .element(island.getByRole('img').getByText(REFINE_AXIS_TITLE, { exact: true }))
      .toBeVisible();
    await userEvent.fill(axis, '');
    await expect.element(island.getByRole('img')).toBeVisible();
    await expect
      .element(island.getByRole('img').getByText(REFINE_AXIS_TITLE, { exact: true }))
      .not.toBeInTheDocument();
    await userEvent.keyboard('{Enter}');
    expect(panelOf(island)).toEqual({
      heading: 'Vertical axis',
      fields: ['Y axis title: '],
      pressed: [],
      undo: 'Undo: Clear the vertical axis title',
    });
    const undo = island.getByRole('button', { name: /^Undo:/ });
    await undo.click();
    await expect
      .element(island.getByRole('img').getByText(REFINE_AXIS_TITLE, { exact: true }))
      .toBeVisible();
    await undo.click();
    await expect.element(chartTitled(island, REFINE_TITLE)).toBeVisible();
    expect(panelOf(island)).toEqual(END_PANEL);
  });

  it('keeps the wide still and live chart equally tall', async () => {
    const width = STILL_WIDTHS.wide;
    const height = REFINE_CHART_SIZES.drawn.wide;
    preferReducedMotion();
    await page.viewport(width + 40, 900);
    await render(<Island label="Height" />);
    const chart = chartTitled(region('Height'), REFINE_TITLE);
    await expect.element(chart).toBeVisible();
    const still = new DOMParser().parseFromString(
      staticSvg(refineEnd().history.project, { width, height }),
      'image/svg+xml',
    ).documentElement;
    await expect
      .poll(() => ({
        live: Math.round(chartSvg(chart.element()).getBoundingClientRect().height),
        still: Number(still.getAttribute('viewBox')?.split(' ')[3]),
      }))
      .toEqual({ live: height, still: height });
  });
});

/** Each named target covers the drawn text or series it selects. */
function targetsCoverParts(island: Locator, title: string, horizontalTicks: readonly string[]) {
  const chart = chartTitled(island, title);
  const parts: [string, Locator[]][] = [
    [
      'Select the title',
      [
        chart.getByText(new RegExp(`^${title.split(' ').slice(0, 2).join('\\s*')}`), {
          exact: true,
        }),
      ],
    ],
    [
      'Select the vertical axis',
      ['10', '20', '30'].map((tick) => chart.getByText(tick, { exact: true })),
    ],
    [
      'Select the horizontal axis',
      horizontalTicks.map((tick) => chart.getByText(tick, { exact: true })),
    ],
    ...['Oil', 'Natural Gas', 'Coal', 'Renewables', 'Nuclear'].map(
      (series): [string, Locator[]] => [
        `Select ${series}`,
        [chart.getByLabelText(`${series}: line with 8 data points`, { exact: true })],
      ],
    ),
  ];
  const targets = parts.map(([name, drawings]) => {
    const box = island.getByRole('button', { name, exact: true }).element().getBoundingClientRect();
    return {
      name,
      covers: drawings.every((drawing) => {
        const part = drawing.element().getBoundingClientRect();
        return (
          box.left <= part.left + 1 &&
          box.top <= part.top + 1 &&
          box.right >= part.right - 1 &&
          box.bottom >= part.bottom - 1
        );
      }),
    };
  });
  return {
    horizontalTicks: chart
      .getByText(/^\d{4}$/)
      .elements()
      .map((tick) => tick.textContent),
    targets,
  };
}

describe('the stacked refine desk', () => {
  it('keeps the phone still and live drawing in the same box across 40rem', async () => {
    await page.viewport(375, 667);
    preferReducedMotion();
    const server = document.createElement('div');
    server.innerHTML = renderToString(<Island label="Server box" />);
    server.style.paddingInline = '20px';
    document.body.append(server);
    onTestFinished(() => server.remove());
    const still = region('Server box')
      .getByRole('img', { includeHidden: true })
      .elements()
      .find((image) => chartSvg(image).getBoundingClientRect().width > 0);
    if (!still) throw new Error('The server has no visible phone drawing.');
    const box = chartSvg(still).getBoundingClientRect();
    const intrinsicHeight = chartSvg(still).viewBox.baseVal.height;
    expect(intrinsicHeight).toBe(REFINE_PHONE_HEIGHT);
    const stillTitle = page
      .elementLocator(still)
      .getByText(/^Renewables\s*reached/)
      .element()
      .getBoundingClientRect();
    const titleTop = stillTitle.top - box.top;
    const stillAxis = page
      .elementLocator(still)
      .getByText(/^Share\s*of\s*world/)
      .element()
      .getBoundingClientRect();
    const horizontalAxisTitle = stillAxis.width > stillAxis.height;
    const stillType = [...chartSvg(still).querySelectorAll('text')].map(
      (text) => getComputedStyle(text).fontSize,
    );
    server.remove();
    await render(
      <div style={{ paddingInline: 20 }}>
        <Island label="Live box" />
      </div>,
    );
    const island = region('Live box');
    const chart = island.getByRole('img', { name: /^Line chart showing/ });
    await expect.element(island.getByRole('table')).toBeInTheDocument();
    await expect.element(chart).toBeVisible();
    const measured = () => {
      const svg = chartSvg(chart.element());
      const live = svg.getBoundingClientRect();
      return {
        width: live.width,
        height: live.height,
        intrinsicHeight: svg.viewBox.baseVal.height,
      };
    };
    await expect.poll(measured).toEqual({ width: box.width, height: box.height, intrinsicHeight });
    expect(
      [...chartSvg(chart.element()).querySelectorAll('text')]
        .map((text) => getComputedStyle(text).fontSize)
        .sort(),
    ).toEqual(stillType.sort());
    const liveAxis = chart
      .getByText(/^Share\s*of\s*world/)
      .element()
      .getBoundingClientRect();
    expect(liveAxis.width > liveAxis.height).toBe(horizontalAxisTitle);
    const liveTitle = chart
      .getByText(/^Renewables\s*reached/)
      .element()
      .getBoundingClientRect();
    expect(liveTitle.top - chartSvg(chart.element()).getBoundingClientRect().top).toBeCloseTo(
      titleTop,
      1,
    );
    expect(liveTitle.height).toBeCloseTo(stillTitle.height, 1);
    const phone = measured();
    await page.viewport(768, 900);
    await expect.poll(() => measured().height).toBeGreaterThan(phone.height);
    await page.viewport(375, 667);
    await expect.poll(measured).toEqual(phone);
  });

  it('keeps the phone inspector filled at one height for text, Highlight and a cleared selection', async () => {
    await page.viewport(375, 812);
    preferReducedMotion();
    await render(<Island label="Phone fields" />);
    const island = region('Phone fields');
    const panel = island.getByRole('region', { name: 'Fields for the selected part' });
    const title = island.getByRole('button', { name: 'Select the title', exact: true });
    await expect.element(title).toBeVisible();
    title.element().focus();
    await userEvent.keyboard('{Enter}');
    await expect
      .element(island.getByRole('textbox', { name: 'Title', exact: true }))
      .toHaveValue(REFINE_TITLE);
    const height = panel.element().getBoundingClientRect().height;
    island.getByRole('button', { name: 'Select Renewables', exact: true }).element().focus();
    await userEvent.keyboard('{Enter}');
    await expect.element(panel.getByText('Highlight', { exact: true })).toBeVisible();
    await expect.poll(() => panel.element().getBoundingClientRect().height).toBe(height);
    expect(panelOf(island)).toEqual({
      heading: 'Renewables',
      fields: [],
      pressed: ['Renewables'],
      undo: AXIS_LABEL,
    });
    title.element().focus();
    await userEvent.keyboard('{Enter}');
    await userEvent.keyboard('{Shift>}{Tab}{/Shift}{Escape}');
    await expect
      .element(island.getByRole('textbox', { name: 'Title', exact: true }))
      .toHaveValue(REFINE_TITLE);
    await expect.poll(() => panel.element().getBoundingClientRect().height).toBe(height);
    expect(panelOf(island)).toEqual({
      heading: 'Title',
      fields: [`Title: ${REFINE_TITLE}`],
      pressed: [],
      undo: AXIS_LABEL,
    });
  });

  it.each([
    375, 1280,
  ])('moves its one control across 1024px mid-run from %ipx and finishes with Replay', async (width) => {
    await page.viewport(width, 812);
    browserMatches(COARSE_POINTER_QUERY, true);
    holdClock();
    await render(<Island label="Resize" />);
    const island = region('Resize');
    const bar = island.getByRole('group', { name: 'Demo controls' });
    const panel = island.getByRole('region', { name: 'Fields for the selected part' });
    await expect.element(island.getByRole('button', { name: 'Pause demo' })).toBeVisible();
    await expect
      .poll(async () => {
        await vi.advanceTimersByTimeAsync(55);
        const title = island.getByRole('textbox', { name: 'Title' }).query();
        return (
          title instanceof HTMLInputElement &&
          title.value !== SAMPLE_TITLE &&
          REFINE_TITLE.startsWith(title.value)
        );
      })
      .toBe(true);
    expect(
      island
        .getByRole('button', { name: /^(Pause|Play|Replay) demo$/ })
        .elements()
        .map((button) => button.getAttribute('aria-label')),
    ).toEqual(['Pause demo']);
    if (width === 375) {
      await expect.element(bar.getByRole('button', { name: 'Pause demo' })).toBeVisible();
      await expect
        .element(panel.getByRole('group', { name: 'Demo controls' }))
        .not.toBeInTheDocument();
      await expect
        .poll(
          () =>
            Math.round(bar.element().getBoundingClientRect().top) -
            Math.round(
              chartSvg(
                island.getByRole('img', { name: /^Line chart showing/ }).element(),
              ).getBoundingClientRect().bottom,
            ),
        )
        .toBe(0);
      await expect
        .element(panel.getByRole('button', { name: 'Pause demo' }))
        .not.toBeInTheDocument();
    } else {
      await expect.element(bar).not.toBeInTheDocument();
      await expect.element(panel.getByRole('button', { name: 'Pause demo' })).toBeVisible();
    }
    await page.viewport(width === 375 ? 1280 : 375, 812);
    await expect.element(island.getByRole('button', { name: 'Replay demo' })).toBeVisible();
    expect(
      island
        .getByRole('button', { name: /^(Pause|Play|Replay) demo$/ })
        .elements()
        .map((button) => button.getAttribute('aria-label')),
    ).toEqual(['Replay demo']);
    expect(panelOf(island)).toEqual(END_PANEL);
    if (width === 375) {
      await expect.element(bar).not.toBeInTheDocument();
      await expect.element(panel.getByRole('button', { name: 'Replay demo' })).toBeVisible();
    } else {
      await expect.element(bar.getByRole('button', { name: 'Replay demo' })).toBeVisible();
      await expect
        .element(panel.getByRole('group', { name: 'Demo controls' }))
        .not.toBeInTheDocument();
      await expect
        .poll(
          () =>
            Math.round(bar.element().getBoundingClientRect().top) -
            Math.round(
              chartSvg(
                island.getByRole('img', { name: /^Line chart showing/ }).element(),
              ).getBoundingClientRect().bottom,
            ),
        )
        .toBe(0);
    }
  });

  it('joins the bar to the wide chart at 768px while docked', async () => {
    await page.viewport(768, 812);
    browserMatches(COARSE_POINTER_QUERY, true);
    holdClock();
    await render(<Island label="Wide dock" />);
    const island = region('Wide dock');
    await finishDockedRun(island);
    const chart = island.getByRole('img', { name: /^Line chart showing/ });
    const bar = island.getByRole('group', { name: 'Demo controls' });
    expect({
      height: Math.round(chartSvg(chart.element()).getBoundingClientRect().height),
      gap:
        Math.round(bar.element().getBoundingClientRect().top) -
        Math.round(chartSvg(chart.element()).getBoundingClientRect().bottom),
    }).toEqual({
      height: Math.round(
        (chartSvg(chart.element()).getBoundingClientRect().width * REFINE_CHART_SIZES.drawn.wide) /
          880,
      ),
      gap: 0,
    });
  });

  it('shows every caption in order with one stage origin through the full run, then clears the caption', async () => {
    await page.viewport(375, 812);
    browserMatches(COARSE_POINTER_QUERY, true);
    holdClock();
    await render(<Island label="Captions" />);
    const island = region('Captions');
    const bar = island.getByRole('group', { name: 'Demo controls' });
    await expect.element(bar).toBeVisible();
    await expect.element(island.getByRole('img', { name: /^Line chart showing/ })).toBeVisible();
    const recorded = recordBarCaptions(bar);
    const origin = stageOffset(island);
    const offsets = new Set([origin]);
    const observer = new MutationObserver(() => offsets.add(stageOffset(island)));
    observer.observe(bar.element(), { childList: true, characterData: true, subtree: true });
    onTestFinished(() => {
      recorded.stop();
      observer.disconnect();
    });
    await finishDockedRun(island);
    expect(recorded.captions()).toEqual([
      '',
      'Select the title',
      'Title',
      ...Array.from(REFINE_TITLE, (_, index) => `Title ${REFINE_TITLE.slice(0, index + 1)}`).filter(
        (value) => !value.endsWith(' '),
      ),
      'Select the vertical axis',
      'Y axis title',
      ...Array.from(
        REFINE_AXIS_TITLE,
        (_, index) => `Y axis title ${REFINE_AXIS_TITLE.slice(0, index + 1)}`,
      ).filter((value) => !value.endsWith(' ')),
      '',
    ]);
    expect([...offsets]).toEqual([origin]);
    expect(panelOf(island)).toEqual(END_PANEL);
    expect(currentCaption(bar)).toBe('');
  });

  it('waits while only the chart is on screen and starts with the controls visible', async () => {
    await page.viewport(375, 667);
    browserMatches(COARSE_POINTER_QUERY, true);
    holdClock();
    await render(
      <div style={{ paddingBlock: 1000 }}>
        <Island label="Visibility" />
      </div>,
    );
    const island = region('Visibility');
    const image = island.getByRole('img', { name: /^Line chart showing/ });
    const bar = island.getByRole('group', { name: 'Demo controls' });
    await expect
      .element(island.getByRole('group', { name: 'Parts of the chart' }))
      .toBeInTheDocument();
    const box = chartSvg(image.element()).getBoundingClientRect();
    window.scrollTo({
      top: window.scrollY + box.top - window.innerHeight + box.height,
      behavior: 'instant',
    });
    await expect.element(bar.getByRole('button', { name: 'Pause demo' })).toBeInTheDocument();
    const { gsap } = await import('gsap');
    for (let beat = 0; beat < 10; beat++) {
      await vi.advanceTimersByTimeAsync(3000);
      gsap.globalTimeline.totalTime(gsap.globalTimeline.totalTime() + 3);
      await new Promise(requestAnimationFrame);
    }
    expect(panelOf(island)).toEqual({
      heading: 'Title',
      fields: [`Title: ${SAMPLE_TITLE}`],
      pressed: [],
      undo: 'Nothing to undo yet',
    });
    const panel = island.getByRole('region', { name: 'Fields for the selected part' });
    const visibleChart = chartSvg(image.element()).getBoundingClientRect();
    expect(visibleChart.top).toBeGreaterThanOrEqual(0);
    expect(visibleChart.bottom).toBeLessThanOrEqual(window.innerHeight);
    expect(panel.element().getBoundingClientRect().top).toBeGreaterThanOrEqual(window.innerHeight);
    await expect
      .element(island.getByRole('button', { name: 'Nothing to undo yet' }))
      .toBeDisabled();
    expect(currentCaption(bar)).toBe('');
    window.scrollTo({
      top: window.scrollY + island.element().getBoundingClientRect().top,
      behavior: 'instant',
    });
    await playUntil(island.getByRole('button', { name: 'Replay demo' }));
    expect(panelOf(island)).toEqual(END_PANEL);
  });

  it('keeps page-body focus and scroll through a docked selection and playback', async () => {
    await page.viewport(375, 667);
    browserMatches(COARSE_POINTER_QUERY, true);
    holdClock();
    await render(
      <div style={{ paddingBlock: 1000, paddingInline: 20 }}>
        <Island label="Body focus" />
      </div>,
    );
    const island = region('Body focus');
    await expect
      .element(island.getByRole('group', { name: 'Parts of the chart' }))
      .toBeInTheDocument();
    const position = () => ({
      active: document.activeElement?.tagName,
      x: window.scrollX,
      y: window.scrollY,
    });
    expect(position()).toEqual({ active: 'BODY', x: 0, y: 0 });
    const focus = recordFocusMoves();
    onTestFinished(focus.stop);
    window.scrollTo({
      top: window.scrollY + island.element().getBoundingClientRect().top,
      behavior: 'instant',
    });
    await finishDockedRun(island);
    expect({
      ...position(),
      panel: panelOf(island),
      focusMoves: focus.moves(),
      bodyTabIndex: document.body.getAttribute('tabindex'),
    }).toEqual({
      active: 'BODY',
      x: 0,
      y: 1000,
      panel: END_PANEL,
      focusMoves: [],
      bodyTabIndex: null,
    });
  });

  it.each([
    [375, 667],
    [360, 640],
  ])('fits the chart, bar and whole panel at %i by %i', async (width, height) => {
    await page.viewport(width, height);
    const input = cdp();
    await input.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 2 });
    onTestFinished(async () => {
      await input.send('Emulation.setTouchEmulationEnabled', { enabled: false });
    });
    browserMatches(COARSE_POINTER_QUERY, true);
    holdClock();
    await render(
      <div style={{ paddingBlock: 1000, paddingInline: 20 }}>
        <Island label="Fit" />
      </div>,
    );
    const island = region('Fit');
    await expect
      .element(island.getByRole('group', { name: 'Parts of the chart' }))
      .toBeInTheDocument();
    const barLocator = island.getByRole('group', { name: 'Demo controls' });
    const image = island.getByRole('img', { name: /^Line chart showing/ });

    // Where the chart crosses the viewport bottom, the bar still docks at the bottom.
    window.scrollTo({
      top: window.scrollY + chartSvg(image.element()).getBoundingClientRect().bottom - height - 20,
      behavior: 'instant',
    });
    await expect.poll(() => barLocator.element().getBoundingClientRect().bottom).toBe(height);
    expect(chartSvg(image.element()).getBoundingClientRect().top).toBeGreaterThan(0);

    window.scrollTo({
      top: window.scrollY + island.element().getBoundingClientRect().top,
      behavior: 'instant',
    });
    const replay = barLocator.getByRole('button', { name: 'Replay demo' });
    await playUntil(replay);
    const chart = chartSvg(image.element()).getBoundingClientRect();
    const bar = barLocator.element().getBoundingClientRect();
    expect(replay.element().getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
    const panel = island
      .getByRole('region', { name: 'Fields for the selected part' })
      .element()
      .getBoundingClientRect();
    expect(panel.bottom - chart.top).toBeLessThanOrEqual(640);
    for (const box of [chart, bar, panel]) {
      expect(box.top).toBeGreaterThanOrEqual(0);
      expect(box.bottom).toBeLessThanOrEqual(window.innerHeight);
    }
    expect(bar.top).toBe(chart.bottom);
    expect(document.documentElement.scrollWidth).toBe(window.innerWidth);
    const pin = page.getByRole('region', { name: 'Pinned chart', includeHidden: true });
    await expect.element(pin).not.toBeVisible();
    await page.viewport(width, 400);
    scrollPanel(island, panel.top - bar.bottom);
    await expect.element(pin).toBeVisible();
    expect(chartSvg(image.element()).getBoundingClientRect().bottom).toBeLessThan(0);
  });

  it.each([
    { width: 375, horizontalTicks: ['2015', '2018', '2021', '2022'] },
    { width: 768, horizontalTicks: ['2015', '2017', '2019', '2021', '2022'] },
  ])('keeps the targets over the drawn parts after a docked run and a title redraw at $width px', async ({
    width,
    horizontalTicks,
  }) => {
    await page.viewport(width, 812);
    browserMatches(COARSE_POINTER_QUERY, true);
    holdClock();
    await render(<Island label="Targets" />);
    const island = region('Targets');
    await finishDockedRun(island);
    const target = island.getByRole('button', { name: 'Select the title', exact: true });
    const expectedTargets = [
      'Select the title',
      'Select the vertical axis',
      'Select the horizontal axis',
      'Select Oil',
      'Select Natural Gas',
      'Select Coal',
      'Select Renewables',
      'Select Nuclear',
    ].map((name) => ({ name, covers: true }));
    const expected = {
      horizontalTicks,
      targets: expectedTargets,
    };
    await expect
      .poll(() => targetsCoverParts(island, REFINE_TITLE, horizontalTicks))
      .toEqual(expected);
    const chart = chartTitled(island, REFINE_TITLE);
    const chartBox = chartSvg(chart.element()).getBoundingClientRect();
    const barBox = island
      .getByRole('group', { name: 'Demo controls' })
      .element()
      .getBoundingClientRect();
    expect(barBox.top).toBeGreaterThanOrEqual(chartBox.bottom);
    (target.element() as HTMLElement).focus();
    await userEvent.keyboard('{Enter}');
    await expect
      .element(island.getByRole('textbox', { name: 'Title', exact: true }))
      .toHaveValue(REFINE_TITLE);
    await userEvent.fill(
      island.getByRole('textbox', { name: 'Title', exact: true }),
      'Renewables are growing across the entire world primary energy mix',
    );
    await userEvent.keyboard('{Enter}');
    await expect
      .element(
        chartTitled(island, 'Renewables are growing across the entire world primary energy mix'),
      )
      .toBeVisible();
    await expect
      .poll(() =>
        targetsCoverParts(
          island,
          'Renewables are growing across the entire world primary energy mix',
          horizontalTicks,
        ),
      )
      .toEqual(expected);
  });

  it('keeps the failed chart still and its error above the docked bar', async () => {
    await page.viewport(375, 812);
    browserMatches(COARSE_POINTER_QUERY, true);
    holdClock();
    const measure = vi
      .spyOn(CanvasRenderingContext2D.prototype, 'measureText')
      .mockImplementation(() => {
        throw new Error('Chart text measurement is unavailable');
      });
    onTestFinished(() => measure.mockRestore());
    await render(<Island label="Failed" />);
    const island = region('Failed');
    await expect.element(island.getByText(LIVE_UNAVAILABLE_TEXT, { exact: true })).toBeVisible();
    await expect.element(pinnedChart()).not.toBeInTheDocument();
    await expect.element(island.getByRole('img')).toBeVisible();
    await expect
      .element(
        island
          .getByRole('group', { name: 'Demo controls' })
          .getByRole('button', { name: /^(Pause|Replay) demo$/ }),
      )
      .toBeVisible();
    // One control, whichever state the run has reached: a slow host may have finished it.
    expect(
      island
        .getByRole('button', { name: /^(Pause|Play|Replay) demo$/ })
        .elements()
        .map((button) => button.getAttribute('aria-label')),
    ).toEqual([expect.stringMatching(/^(Pause|Replay) demo$/)]);
    expect(
      island.getByRole('group', { name: 'Demo controls' }).element().getBoundingClientRect().top,
    ).toBeGreaterThanOrEqual(
      island.getByText(LIVE_UNAVAILABLE_TEXT, { exact: true }).element().getBoundingClientRect()
        .bottom,
    );
  });
});

/** The pin is an inert duplicate outside the island's accessibility tree. */
function pinnedChart() {
  return page.getByRole('region', { name: 'Pinned chart', includeHidden: true });
}

/** Reads only the duplicate's drawing, so the full chart cannot satisfy an assertion. */
function pinnedDrawing() {
  return pinnedChart().getByRole('img', { name: /^Line chart showing/, includeHidden: true });
}

/** Positions the fields at the pin boundary without focusing or moving a control. */
function scrollPanel(island: Locator, top = 240) {
  const panel = island.getByRole('region', { name: 'Fields for the selected part' });
  window.scrollTo({
    top: window.scrollY + panel.element().getBoundingClientRect().top - top,
    behavior: 'instant',
  });
}

/** A real phone island with enough surrounding page to scroll past both chart and fields. */
async function pinnedIsland() {
  await page.viewport(375, 812);
  preferReducedMotion();
  onTestFinished(() => {
    window.scrollTo({ top: 0, behavior: 'instant' });
    document.documentElement.classList.remove('dark', 'light');
  });
  await render(
    <div style={{ paddingBlock: 1000 }}>
      <Island label="Pinned fields" />
    </div>,
  );
  const island = region('Pinned fields');
  await expect
    .element(island.getByRole('img', { name: /^Line chart showing/ }))
    .toBeInTheDocument();
  await expect
    .element(island.getByRole('group', { name: 'Parts of the chart' }))
    .toBeInTheDocument();
  return island;
}

describe('the pinned refine fields', () => {
  it('previews title and axis keystrokes in the pin and restores each with Undo', async () => {
    const island = await pinnedIsland();
    const titleTarget = island.getByRole('button', { name: 'Select the title', exact: true });
    titleTarget.element().focus();
    await userEvent.keyboard('{Enter}');
    scrollPanel(island);
    await expect.element(pinnedChart()).toBeVisible();
    const title = island.getByRole('textbox', { name: 'Title', exact: true });
    await userEvent.fill(title, 'Energy');
    await expect.element(pinnedDrawing().getByText('Energy', { exact: true })).toBeVisible();
    await userEvent.keyboard('X');
    await expect.element(pinnedDrawing().getByText('EnergyX', { exact: true })).toBeVisible();
    await userEvent.keyboard('{Enter}');
    await island.getByRole('button', { name: 'Undo: Set the title to “EnergyX”' }).click();
    await expect
      .element(pinnedDrawing().getByText('Renewables reached 14% of the mix…', { exact: true }))
      .toBeVisible();
    island.getByRole('button', { name: 'Select the vertical axis' }).element().focus();
    await userEvent.keyboard('{Enter}');
    scrollPanel(island);
    const axis = island.getByRole('textbox', { name: 'Y axis title' });
    await userEvent.fill(axis, 'World');
    await expect.element(pinnedDrawing().getByText('World', { exact: true })).toBeVisible();
    await userEvent.keyboard('X');
    await expect.element(pinnedDrawing().getByText('WorldX', { exact: true })).toBeVisible();
    await userEvent.keyboard('{Enter}');
    await island
      .getByRole('button', { name: 'Undo: Set the vertical axis title to “WorldX”' })
      .click();
    await expect
      .element(pinnedDrawing().getByText(REFINE_AXIS_TITLE, { exact: true }))
      .toBeVisible();
    expect(panelOf(island)).toEqual(END_PANEL);
  });

  it('removes the pin at 1280px and draws it again only after docking', async () => {
    const island = await pinnedIsland();
    scrollPanel(island);
    await expect.element(pinnedChart()).toBeVisible();
    await page.viewport(1280, 900);
    await expect.element(pinnedChart()).not.toBeInTheDocument();
    await expect.element(chartTitled(island, REFINE_TITLE)).toBeInTheDocument();
    await page.viewport(375, 812);
    scrollPanel(island);
    await expect.element(pinnedChart()).toBeVisible();
    expect(panelOf(island)).toEqual(END_PANEL);
  });

  it('keeps the title, axis title and highlighted line drawn at keyboard heights', async () => {
    const island = await pinnedIsland();
    island.getByRole('button', { name: 'Select the title', exact: true }).element().focus();
    await userEvent.keyboard('{Enter}');
    await userEvent.fill(island.getByRole('textbox', { name: 'Title', exact: true }), 'Energy mix');
    await userEvent.keyboard('{Enter}');
    island.getByRole('button', { name: 'Select the vertical axis' }).element().focus();
    await userEvent.keyboard('{Enter}');
    scrollPanel(island);
    await expect.element(pinnedChart()).toBeVisible();
    const axisField = island.getByRole('textbox', { name: 'Y axis title' });
    await userEvent.fill(axisField, REFINE_AXIS_TITLE);
    await userEvent.keyboard('{Enter}');
    for (const height of [400, 320]) {
      await page.viewport(375, height);
      scrollPanel(island, 200);
      await expect.element(pinnedChart()).toBeVisible();
      await expect
        .poll(() => chartSvg(pinnedDrawing().element()).getBoundingClientRect().height)
        .toBe(200);
      await expect.element(pinnedDrawing().getByText('Energy mix', { exact: true })).toBeVisible();
      await expect
        .element(pinnedDrawing().getByText(REFINE_AXIS_TITLE, { exact: true }))
        .toBeVisible();
      await expect
        .element(
          pinnedDrawing().getByLabelText('Renewables: line with 8 data points', { exact: true }),
        )
        .toBeInTheDocument();
      const drawing = chartSvg(pinnedDrawing().element()).getBoundingClientRect();
      const axis = pinnedDrawing()
        .getByText(REFINE_AXIS_TITLE, { exact: true })
        .element()
        .getBoundingClientRect();
      expect({ top: axis.top >= drawing.top, bottom: axis.bottom <= drawing.bottom }).toEqual({
        top: true,
        bottom: true,
      });
    }
  });

  it('keeps the focused touch field inside a 375 by 320 visual viewport after keyboard settle', async () => {
    const session = cdp();
    await session.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 2 });
    onTestFinished(async () => {
      await session.send('Emulation.setTouchEmulationEnabled', { enabled: false });
    });
    const island = await pinnedIsland();
    scrollPanel(island);
    await expect.element(pinnedChart()).toBeVisible();
    const field = island.getByRole('textbox', { name: 'Y axis title' });
    holdClock();
    field.element().focus({ preventScroll: true });
    await page.viewport(375, 320);
    await new Promise(requestAnimationFrame);
    await vi.advanceTimersByTimeAsync(PINNED_KEYBOARD_SETTLE_MS);
    await expect
      .poll(() => {
        const rect = field.element().getBoundingClientRect();
        const height = window.visualViewport?.height ?? window.innerHeight;
        return {
          topInside: rect.top >= 0,
          bottomInside: rect.bottom <= height,
          belowPin: rect.top >= pinnedChart().element().getBoundingClientRect().bottom,
          fieldHeight: rect.height,
        };
      })
      .toEqual({ topInside: true, bottomInside: true, belowPin: true, fieldHeight: 44 });
    await expect.element(field).toHaveFocus();
    expect(panelOf(island)).toEqual(END_PANEL);
  });

  it('overlays without moving fields, scrolling or enlarging the bar-to-panel gap', async () => {
    await page.viewport(375, 812);
    browserMatches(COARSE_POINTER_QUERY, true);
    holdClock();
    onTestFinished(() => window.scrollTo({ top: 0, behavior: 'instant' }));
    const measurement = vi
      .spyOn(CanvasRenderingContext2D.prototype, 'measureText')
      .mockImplementation(() => {
        throw new Error('Chart text measurement is unavailable');
      });
    await render(
      <div style={{ paddingBlock: 1000 }}>
        <Island label="Overlay" />
      </div>,
    );
    const island = region('Overlay');
    await expect.element(island.getByText(LIVE_UNAVAILABLE_TEXT)).toBeInTheDocument();
    const field = island.getByRole('textbox', { name: 'Title', exact: true });
    field.element().focus({ preventScroll: true });
    await userEvent.keyboard('X');
    const panel = island.getByRole('region', { name: 'Fields for the selected part' });
    const bar = island.getByRole('group', { name: 'Demo controls' });
    scrollPanel(island, 282);
    await expect.element(pinnedChart()).not.toBeInTheDocument();
    const gap = () =>
      panel.element().getBoundingClientRect().top - bar.element().getBoundingClientRect().bottom;
    const neverMountedGap = gap();
    const fieldGap = () =>
      field.element().getBoundingClientRect().top - panel.element().getBoundingClientRect().top;
    const neverMountedFieldGap = fieldGap();
    measurement.mockRestore();
    await userEvent.keyboard('Y{Enter}');
    await expect
      .element(island.getByRole('group', { name: 'Parts of the chart' }))
      .toBeInTheDocument();
    (document.activeElement as HTMLElement).blur();
    const position = () => ({
      scroll: window.scrollY,
      height: island.element().getBoundingClientRect().height,
      controls: (['textbox', 'button'] as const).flatMap((role) =>
        panel
          .getByRole(role)
          .elements()
          .map((control) => ({
            name: control.getAttribute('aria-label') ?? control.textContent,
            top: control.getBoundingClientRect().top,
            left: control.getBoundingClientRect().left,
            height: control.getBoundingClientRect().height,
          })),
      ),
      gap: gap(),
    });
    scrollPanel(island, 282);
    await expect.element(pinnedChart()).not.toBeVisible();
    scrollPanel(island, 280);
    const before = position();
    await expect.element(pinnedChart()).toBeVisible();
    expect(position()).toEqual(before);
    expect(gap()).toBe(neverMountedGap);
    expect(fieldGap()).toBe(neverMountedFieldGap);
    scrollPanel(island, 282);
    const hidden = position();
    await expect.element(pinnedChart()).not.toBeVisible();
    expect(position()).toEqual(hidden);
    expect(gap()).toBe(neverMountedGap);
    expect(fieldGap()).toBe(neverMountedFieldGap);
  });
});

/** The contract reads the same fields and drawing name in SSR and live output. */
function contractRead(island: Locator) {
  return {
    panel: panelOf(island),
    chart: island
      .getByRole('img', { name: /^Line chart showing/ })
      .element()
      .getAttribute('aria-label'),
  };
}
function contractServer() {
  const container = document.createElement('div');
  container.innerHTML = renderToString(<Island label="Contract server" />);
  document.body.append(container);
  try {
    return contractRead(region('Contract server'));
  } finally {
    container.remove();
  }
}
describeDemo(demoEntry('landing/refine'), {
  script: REFINE_SCRIPT,
  server: contractServer,
  act: async (step, root) => {
    const element = root.element();
    if (!(element instanceof HTMLElement)) throw new Error('Missing refine root');
    await walkScript(element, [step]);
    return true;
  },
  edited: (before) => ({
    ...before,
    panel: {
      heading: 'Title',
      fields: ['Title: Reader title'],
      pressed: [],
      undo: 'Undo: Set the title to “Reader title”',
    },
    chart: lineChartName('Reader title'),
  }),
  render: async () => {
    const rendered = await render(<Island label="Contract" />);
    const root = region('Contract');
    await expect.element(root.getByRole('img', { name: /^Line chart showing/ })).toBeVisible();
    // Before selection this panel has only keyboard proxies; wait for its first editable field.
    await expect.element(root.getByRole('textbox')).toBeVisible();
    return {
      root,
      read: () => contractRead(root),
      reset: async () => {
        const undo = root.getByRole('button', { name: /^(Undo:|Nothing to undo)/ });
        while (!undo.element().hasAttribute('disabled')) await undo.click();
      },
      edit: async () => {
        const title = root.getByRole('button', { name: 'Select the title', exact: true });
        title.element().focus();
        await userEvent.keyboard('{Enter}');
        await root.getByRole('textbox', { name: 'Title', exact: true }).fill('Reader title');
        await userEvent.keyboard('{Enter}');
      },
      unmount: rendered.unmount,
    };
  },
});

it('reports reader takeover for landing/refine', async () => {
  const sdk = fakeSdk();
  await initAnalytics({ key: 'phc_refine_test', site: 'openstudio' }, sdk.load);
  sdk.fireLoaded();
  sdk.calls.length = 0;
  holdClock();
  await render(<Island label="Analytics" />);
  const root = region('Analytics');
  await expect.element(root.getByRole('button', { name: 'Pause demo' })).toBeVisible();
  const target = root.getByRole('button', { name: 'Select the title' });
  await expect.element(target).toBeInTheDocument();
  target.element().focus();
  await userEvent.keyboard('{Shift}');
  await expect.element(root.getByRole('button', { name: 'Replay demo' })).toBeVisible();
  expect(
    sdk.calls.filter(
      (call) =>
        call[1] === 'demo_interacted' &&
        typeof call[2] === 'object' &&
        call[2] !== null &&
        'action' in call[2] &&
        call[2].action === 'takeover',
    ),
  ).toEqual([
    [
      'capture',
      'demo_interacted',
      { demo: 'landing/refine', page: location.pathname, action: 'takeover' },
    ],
  ]);
});

it.each([
  1280, 640,
])('Highlight stays labelled at %ipx with its fine-pointer control height', async (width) => {
  await page.viewport(width, 900);
  onTestFinished(() => page.viewport(1280, 900));
  preferReducedMotion();
  await render(
    <section aria-label="Highlight label">
      <RefineDemo />
    </section>,
  );
  const island = region('Highlight label');
  const target = island.getByRole('button', { name: 'Select Renewables', exact: true });
  await expect.element(target).toBeVisible();
  target.element().focus();
  await userEvent.keyboard('{Enter}');
  const panel = island.getByRole('region', { name: 'Fields for the selected part' });
  await expect.element(panel.getByText('Highlight', { exact: true })).toBeVisible();
  const check = panel.getByRole('checkbox', { name: 'Highlight Renewables' }).element();
  if (!(check instanceof HTMLInputElement) || !check.labels?.[0])
    throw new Error('Missing Highlight label');
  expect(check.labels[0].getBoundingClientRect().height).toBe(28);
});

it('Refine Highlight stays disabled before hydration', () => {
  const host = document.createElement('div');
  host.innerHTML = renderToString(
    <section aria-label="Refine server">
      <RefineFields
        project={refineEnd().history.project}
        selected={{ kind: 'series', name: 'Renewables' }}
        draft={null}
        refusal={null}
        disabled
        onDraft={() => {}}
        onCommit={() => {}}
        onHighlight={() => {}}
      />
    </section>,
  );
  document.body.append(host);
  try {
    const check = region('Refine server')
      .getByRole('checkbox', { name: 'Highlight Renewables' })
      .element();
    if (!(check instanceof HTMLInputElement)) throw new Error('Missing checkbox');
    expect({ disabled: check.disabled, checked: check.checked }).toEqual({
      disabled: true,
      checked: true,
    });
    check.click();
    expect({ disabled: check.disabled, checked: check.checked }).toEqual({
      disabled: true,
      checked: true,
    });
  } finally {
    host.remove();
  }
});

it('a reader smooth scroll continues to its destination through a demo selection', async () => {
  preferReducedMotion();
  await render(
    <div style={{ paddingBottom: 4000 }}>
      <Island label="Smooth scroll" />
    </div>,
  );
  const island = region('Smooth scroll');
  const target = island.getByRole('button', { name: 'Select Renewables', exact: true });
  await expect.element(target).toBeInTheDocument();
  window.scrollTo({ top: 0, behavior: 'instant' });
  onTestFinished(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  const focus = recordFocusMoves();
  onTestFinished(focus.stop);
  window.scrollTo({ top: 1500, behavior: 'smooth' });
  await expect.poll(() => window.scrollY > 0 && window.scrollY < 1500).toBe(true);
  // Script presses are untrusted clicks, without a reader focus action.
  target.element().dispatchEvent(new MouseEvent('click', { bubbles: true }));
  await expect
    .element(island.getByRole('checkbox', { name: 'Highlight Renewables' }))
    .toBeChecked();
  await expect
    .poll(() => ({ y: window.scrollY, focusMoves: focus.moves() }))
    .toEqual({ y: 1500, focusMoves: [] });
});

it('at 1280 the end-state Undo wraps its full label inside the button', async () => {
  await page.viewport(1280, 800);
  preferReducedMotion();
  await render(<Island label="Readable Undo" />);
  const undo = region('Readable Undo').getByRole('button', { name: AXIS_LABEL, exact: true });
  await expect.element(undo).toBeVisible();
  const button = undo.element();
  const range = document.createRange();
  range.selectNodeContents(button.firstElementChild ?? button);
  const lines = [...range.getClientRects()];
  const bounds = button.getBoundingClientRect();
  expect({
    label: button.textContent,
    wraps: lines.length > 1,
    fits: lines.every(
      (line) =>
        line.left >= bounds.left &&
        line.right <= bounds.right &&
        line.top >= bounds.top &&
        line.bottom <= bounds.bottom,
    ),
    noOverflow:
      button.scrollWidth <= button.clientWidth && button.scrollHeight <= button.clientHeight,
    minimumHeight: bounds.height >= 28,
  }).toEqual({ label: AXIS_LABEL, wraps: true, fits: true, noOverflow: true, minimumHeight: true });
});
