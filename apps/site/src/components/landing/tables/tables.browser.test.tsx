/**
 * The tables demo in Chromium, with the real table drawn by OpenChart through
 * `mountVisualization`, and OpenChart's own search and sorting. Reduced motion
 * leaves the island to the reader in its end state; a coarse pointer runs the
 * player's beats through Play at the page's own pace.
 */
import { renderToString } from 'react-dom/server';
import { afterEach, describe, expect, it } from 'vitest';
import { type Locator, page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { TABLES_SCRIPT } from '../../../landing/tables';
import { COARSE_POINTER_QUERY } from '../../shared/demo-pointer';
import {
  browserMatches,
  preferReducedMotion,
  targetsOf,
  walkScript,
} from '../refine/landing-demo.test-support';
import { TablesDemo } from './TablesDemo';
import { tableStill } from './table-still';

/** Each row as OpenChart draws it: source, 2015, 2024 and change. */
const ROW = {
  coal: ['Coal', '28.9', '26.2', '−2.7'],
  oil: ['Oil', '33.9', '31.5', '−2.4'],
  gas: ['Gas', '23.0', '23.6', '+0.6'],
  nuclear: ['Nuclear', '4.3', '3.9', '−0.4'],
  renewables: ['Renewables', '10.0', '14.8', '+4.8'],
};

/** The script's end: searched for "a" (Oil is the one source without one), sorted by 2024, low to high. */
const END_ROWS = [ROW.nuclear, ROW.renewables, ROW.gas, ROW.coal];

const TABLE_NAME = /Fossil fuels still supply four-fifths/;

/** The island with a stand-in for its still, inside a named region, as the page places it. */
function Island({ label }: { label: string }) {
  return (
    <section aria-label={label}>
      <TablesDemo>
        <svg role="img" aria-label="The tables still" />
      </TablesDemo>
    </section>
  );
}

function region(label: string): Locator {
  return page.getByRole('region', { name: label, exact: true });
}

/** The live table's body rows, each as its cells' text. */
function rowsOf(island: Locator): string[][] {
  return island
    .getByRole('row')
    .elements()
    .map((row) =>
      page
        .elementLocator(row)
        .getByRole('gridcell')
        .elements()
        .map((cell) => cell.textContent ?? ''),
    )
    .filter((cells) => cells.length > 0);
}

/** The rows the build-time still draws, read from its text in drawing order. */
function stillRows(): string[][] {
  const svg = new DOMParser().parseFromString(tableStill(880, 'tables-check'), 'image/svg+xml');
  const texts = [...svg.querySelectorAll('text')].map((text) => text.textContent ?? '');
  const firstCell = texts.indexOf('CHANGE') + 1;
  const cells = texts.slice(firstCell, firstCell + END_ROWS.length * 4);
  return END_ROWS.map((_, index) => cells.slice(index * 4, index * 4 + 4));
}

function sortButton(island: Locator, label: string): Locator {
  return island.getByRole('button', { name: `Sort by ${label}`, exact: true });
}

afterEach(async () => {
  await page.viewport(1280, 900);
});

describe('the tables demo', () => {
  it("resolves each of the script's targets when the script reaches it", async () => {
    preferReducedMotion();
    await render(<Island label="Tables demo" />);
    const island = region('Tables demo');
    await expect.poll(() => rowsOf(island)).toEqual(END_ROWS);

    const walked = await walkScript(island.element() as HTMLElement, TABLES_SCRIPT);
    expect(walked).toHaveLength(targetsOf(TABLES_SCRIPT).length);
    expect(walked.map((element) => element.localName)).toEqual(['input', 'button']);
    // The table was already in the script's end state. OpenChart counts its spec's sort as no
    // click yet, so the first click on 2024 sorts it low to high again and the rows stay put.
    await expect.poll(() => rowsOf(island)).toEqual(END_ROWS);
    await expect.element(island.getByRole('searchbox', { name: 'Search table' })).toHaveValue('a');
  });

  it('ends a full play in the state the server renders', async () => {
    browserMatches(COARSE_POINTER_QUERY, true);
    const server = document.createElement('div');
    server.innerHTML = renderToString(<Island label="Server render" />);
    document.body.append(server);
    await render(<Island label="Played" />);
    const played = region('Played');
    await expect.poll(() => rowsOf(played)).toEqual(END_ROWS);
    await played.getByRole('button', { name: 'Play demo' }).click();

    // The beats at the page's own pace: every row by source, the search, then the sort.
    await expect
      .poll(() => rowsOf(played))
      .toEqual([ROW.coal, ROW.gas, ROW.nuclear, ROW.oil, ROW.renewables]);
    await expect
      .poll(() => rowsOf(played))
      .toEqual([ROW.coal, ROW.gas, ROW.nuclear, ROW.renewables]);
    await expect.element(played.getByRole('button', { name: 'Replay demo' })).toBeVisible();
    expect(rowsOf(played)).toEqual(END_ROWS);
    await expect.element(played.getByRole('searchbox', { name: 'Search table' })).toHaveValue('a');

    expect(stillRows()).toEqual(END_ROWS);
    // The server's island shows the still, named for the same table.
    await expect
      .element(region('Server render').getByRole('img', { name: 'The tables still' }))
      .toBeInTheDocument();
    expect(
      new DOMParser()
        .parseFromString(tableStill(880, 'x'), 'image/svg+xml')
        .documentElement.getAttribute('aria-label'),
    ).toMatch(TABLE_NAME);
    server.remove();
  });

  it('searching for "a" keeps exactly the rows with an "a" in them', async () => {
    preferReducedMotion();
    await render(<Island label="Search" />);
    const island = region('Search');
    await expect.poll(() => rowsOf(island)).toEqual(END_ROWS);
    const search = island.getByRole('searchbox', { name: 'Search table' });

    await userEvent.fill(search, 'o');
    await expect.poll(() => rowsOf(island)).toEqual([ROW.coal, ROW.oil]);
    await userEvent.fill(search, 'a');
    await expect.poll(() => rowsOf(island)).toEqual(END_ROWS);
    await userEvent.clear(search);
    await expect
      .poll(() => rowsOf(island))
      .toEqual([ROW.nuclear, ROW.renewables, ROW.gas, ROW.coal, ROW.oil]);
  });

  it('clicking the 2024 header sorts the rows by 2024', async () => {
    preferReducedMotion();
    await render(<Island label="Sort" />);
    const island = region('Sort');
    await expect.poll(() => rowsOf(island)).toEqual(END_ROWS);

    await sortButton(island, 'Source').click();
    await expect
      .poll(() => rowsOf(island))
      .toEqual([ROW.coal, ROW.gas, ROW.nuclear, ROW.renewables]);
    await sortButton(island, '2024').click();
    await expect
      .poll(() => rowsOf(island))
      .toEqual([ROW.nuclear, ROW.renewables, ROW.gas, ROW.coal]);
    await expect
      .element(island.getByRole('columnheader', { name: /^2024/ }))
      .toHaveAttribute('aria-sort', 'ascending');
    await sortButton(island, '2024').click();
    await expect
      .poll(() => rowsOf(island))
      .toEqual([ROW.coal, ROW.gas, ROW.renewables, ROW.nuclear]);
    await expect
      .element(island.getByRole('columnheader', { name: /^2024/ }))
      .toHaveAttribute('aria-sort', 'descending');
  });
});
