/**
 * The refine demo in Chromium: the script, selecting parts on the chart, and redrawing as Title and axis fields change.
 * Real operations and the real chart drawn through `mountVisualization`; shared fixtures are in refine.test-support.tsx.
 */

import { isInaccessible } from '@testing-library/dom';
import '../../../styles/global.css';
import '../../shared/chart-fonts';
import { beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { COARSE_POINTER_QUERY, STILL_WIDTHS } from '../../../demo';
import {
  browserMatches,
  holdClock,
  playUntil,
  preferReducedMotion,
  region,
  walkScript,
} from '../../../demo/test/landing-demo';
import {
  REFINE_AXIS_TITLE,
  REFINE_CHART_SIZES,
  REFINE_SCRIPT,
  REFINE_TITLE,
} from '../../../landing/refine';
import { staticSvg } from '../../../lib/studio-demo';
import { pointAlongLine } from '../../../test/chart-points';
import { chartSvg } from '../../../test/chart-svg';
import {
  AXIS_LABEL,
  chartTitled,
  END_PANEL,
  Island,
  lineChartName,
  panelOf,
  SAMPLE_TITLE,
} from './refine.test-support';
import { refineEnd } from './refine-states';

const TITLE_LABEL = `Undo: Set the title to “${REFINE_TITLE}”`;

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

  // The contract's case 1 walks this script too and checks every target and the end state; this
  // walk adds the kinds of control the refine script presses and types into.
  it("walks the script through a part target then its field, twice, and ends on the axis title's step", async () => {
    preferReducedMotion();
    const screen = await render(<Island label="Refine" />);
    const island = region('Refine');
    await expect.element(chartTitled(island, REFINE_TITLE)).toBeVisible();
    // Undo twice, back to the sample the script starts from.
    await island.getByRole('button', { name: AXIS_LABEL }).click();
    await island.getByRole('button', { name: TITLE_LABEL }).click();
    await expect.element(chartTitled(island, SAMPLE_TITLE)).toBeVisible();

    const walked = await walkScript(island.element() as HTMLElement, REFINE_SCRIPT);
    expect(walked.map((element) => element.localName)).toEqual([
      'button',
      'input',
      'button',
      'input',
    ]);
    await expect.element(island.getByRole('button', { name: AXIS_LABEL })).toBeVisible();
    screen.unmount();
  });

  // The contract's case 2 checks a full play ends in the server's panel and chart name. This play
  // adds a reader's pause partway through the title and its resume, the series the end state
  // draws, and that the resumed run recorded exactly its two steps; each reads the state the play
  // before it left.
  it('a full play paused mid-title resumes to draw every series and the axis title, with two Undo steps', async () => {
    browserMatches(COARSE_POINTER_QUERY, true);
    holdClock();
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
