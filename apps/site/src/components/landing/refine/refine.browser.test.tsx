/**
 * The refine demo in Chromium, with the real energy-mix chart drawn through
 * `mountVisualization` in select mode and the real operations behind every
 * field. Reduced motion leaves the island to the reader in its end state; a
 * coarse pointer runs the player's beats through Play, without a cursor, at
 * the page's own pace.
 */
import { renderToString } from 'react-dom/server';
import { afterEach, describe, expect, it } from 'vitest';
import { type Locator, page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { REFINE_SCRIPT, REFINE_TITLE } from '../../../landing/refine';
import { staticSvg } from '../../../lib/studio-demo';
import { COARSE_POINTER_QUERY } from '../../shared/demo-pointer';
import {
  browserMatches,
  preferReducedMotion,
  targetsOf,
  walkScript,
} from './landing-demo.test-support';
import { RefineDemo } from './RefineDemo';
import { refineEnd } from './refine-states';

const SAMPLE_TITLE = 'Fossil fuels still dominate the mix';

/** The accessible name of the build-time still Refine.astro inlines. */
const STILL_NAME =
  new DOMParser()
    .parseFromString(
      staticSvg(refineEnd().history.project, { width: 880, height: 440, idPrefix: 'refine' }),
      'image/svg+xml',
    )
    .documentElement.getAttribute('aria-label') ?? '';

/** The island with a stand-in for its still, inside a named region, as the page places it. */
function Island({ label }: { label: string }) {
  return (
    <section aria-label={label}>
      <RefineDemo>
        <svg role="img" aria-label={STILL_NAME} />
      </RefineDemo>
    </section>
  );
}

function region(label: string): Locator {
  return page.getByRole('region', { name: label, exact: true });
}

/** The live chart, named by OpenChart from its title. */
function chartTitled(island: Locator, title: string): Locator {
  return island.getByRole('img', { name: new RegExp(`showing ${title}`) });
}

/** What the fields panel shows: its heading, its fields' values, pressed options and the Undo line. */
function panelOf(island: Locator) {
  const panel = island.getByRole('region', { name: 'Fields for the selected part' }).element();
  return {
    heading: panel.querySelector('h3')?.textContent ?? null,
    fields: [...panel.querySelectorAll('input')].map(
      (input) => `${input.labels?.[0]?.textContent}: ${input.value}`,
    ),
    pressed: [...panel.querySelectorAll('[aria-pressed="true"]')].map(
      (button) => button.textContent,
    ),
    undo: island.getByRole('button', { name: /^(Undo:|Nothing to undo)/ }).element().textContent,
  };
}

afterEach(async () => {
  await page.viewport(1280, 900);
});

describe('the refine demo', () => {
  it("resolves each of the script's targets when the script reaches it", async () => {
    preferReducedMotion();
    const screen = await render(<Island label="Refine" />);
    const island = region('Refine');
    await expect.element(chartTitled(island, REFINE_TITLE)).toBeVisible();
    // Undo twice, back to the sample the script starts from.
    await island.getByRole('button', { name: /^Undo:/ }).click();
    await island.getByRole('button', { name: /^Undo:/ }).click();
    await expect.element(chartTitled(island, SAMPLE_TITLE)).toBeVisible();

    const walked = await walkScript(island.element() as HTMLElement, REFINE_SCRIPT);
    expect(walked).toHaveLength(targetsOf(REFINE_SCRIPT).length);
    expect(walked.map((element) => element.localName)).toEqual([
      'button',
      'input',
      'button',
      'button',
    ]);
    await expect.element(chartTitled(island, REFINE_TITLE)).toBeVisible();
    screen.unmount();
  });

  it('ends a full play in the state the server renders', async () => {
    browserMatches(COARSE_POINTER_QUERY, true);
    const server = document.createElement('div');
    server.innerHTML = renderToString(<Island label="Server render" />);
    document.body.append(server);
    await render(<Island label="Played" />);
    const played = region('Played');
    await played.getByRole('button', { name: 'Play demo' }).click();
    // The beats at the page's own pace: the title commits, then the highlight lands.
    await expect
      .element(played.getByRole('button', { name: `Undo: Set the title to “${REFINE_TITLE}”` }))
      .toBeVisible();
    await expect.element(played.getByRole('button', { name: 'Replay demo' })).toBeVisible();
    await expect.element(chartTitled(played, REFINE_TITLE)).toBeVisible();

    const expected = {
      heading: 'Renewables',
      fields: [],
      pressed: ['Highlight Renewables'],
      undo: 'Undo: Highlight Renewables',
    };
    expect(panelOf(played)).toEqual(expected);
    expect(panelOf(region('Server render'))).toEqual(expected);
    // The still names the same title the live chart draws.
    await expect
      .element(
        region('Server render').getByRole('img', { name: new RegExp(`showing ${REFINE_TITLE}`) }),
      )
      .toBeInTheDocument();
    server.remove();
  });

  it('clicking the title on the chart selects it and opens the Title field', async () => {
    preferReducedMotion();
    await render(<Island label="Select" />);
    const island = region('Select');
    const chart = chartTitled(island, REFINE_TITLE);
    await expect.element(chart).toBeVisible();
    expect(panelOf(island).heading).toBe('Renewables');

    await userEvent.click(chart.getByText(REFINE_TITLE, { exact: true }));
    await expect.element(island.getByRole('textbox', { name: 'Title' })).toHaveValue(REFINE_TITLE);
    expect(panelOf(island)).toEqual({
      heading: 'Title',
      fields: [`Title: ${REFINE_TITLE}`],
      pressed: [],
      undo: 'Undo: Highlight Renewables',
    });
  });

  it('committing the Title field retitles the chart, and Undo names and takes back each step', async () => {
    preferReducedMotion();
    await render(<Island label="Edit" />);
    const island = region('Edit');
    await expect.element(chartTitled(island, REFINE_TITLE)).toBeVisible();
    // A keyboard reader's way in: the title's press target, focused and pressed.
    (island.getByRole('button', { name: 'Select the title' }).element() as HTMLElement).focus();
    await userEvent.keyboard('{Enter}');
    const field = island.getByRole('textbox', { name: 'Title' });
    await userEvent.fill(field, 'Oil is still the largest source');
    // Typing alone changes only the draft.
    await expect.element(chartTitled(island, REFINE_TITLE)).toBeVisible();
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
      'Undo: Highlight Renewables',
      `Undo: Set the title to “${REFINE_TITLE}”`,
    ]);
    await expect.element(undo).toHaveTextContent('Nothing to undo yet');
    await expect.element(undo).toBeDisabled();
    expect(titles).toEqual([REFINE_TITLE, REFINE_TITLE, SAMPLE_TITLE]);
    await expect.element(chartTitled(island, SAMPLE_TITLE)).toBeVisible();
  });
});
