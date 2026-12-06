/**
 * The tables demo in Chromium, with the real table drawn by OpenChart through
 * `mountVisualization`, and OpenChart's own search and sorting. Reduced motion
 * leaves the island to the reader as it loads; a coarse pointer runs the
 * player's beats automatically at the page's own pace.
 */
import { renderToString } from 'react-dom/server';
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { type Locator, page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { TABLES_SCRIPT } from '../../../landing/tables';
import { staticSvg } from '../../../lib/studio-demo';
import {
  browserMatches,
  holdClock,
  playUntil,
  preferReducedMotion,
  region,
  walkScript,
} from '../../../test/landing-demo';
import { scriptTargets } from '../../../test/script-targets';
import { COARSE_POINTER_QUERY } from '../../shared/demo-pointer';
import { demoStills } from '../../shared/demo-stills';
import { TablesDemo } from './TablesDemo';
import { END_PROJECT } from './table-states';

/** Each row as OpenChart draws it: source, kind, 2015, 2024 and change. */
const ROW = {
  coal: ['Coal', 'Fossil', '28.9', '26.2', '−2.7'],
  oil: ['Oil', 'Fossil', '33.9', '31.5', '−2.4'],
  gas: ['Gas', 'Fossil', '23.0', '23.6', '+0.6'],
  nuclear: ['Nuclear', 'Low-carbon', '4.3', '3.9', '−0.4'],
  renewables: ['Renewables', 'Low-carbon', '10.0', '14.8', '+4.8'],
};

/** The table as it loads and the server renders it: every row, by 2024 high to low. */
const LOADED_ROWS = [ROW.oil, ROW.coal, ROW.gas, ROW.renewables, ROW.nuclear];

/** The script's end: searched for "fossil", by 2024 high to low. */
const FOSSIL_BY_2024 = [ROW.oil, ROW.coal, ROW.gas];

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

/** The build-time still `width` wide, as the server renders it. */
function stillSvg(width: number): Element {
  const svg = staticSvg(END_PROJECT, { width, idPrefix: `tables-check-${width}` });
  return new DOMParser().parseFromString(svg, 'image/svg+xml').documentElement;
}

/**
 * The rows a still draws, read from its text in drawing order after the last
 * header ("CHANGE", or "CHA…" where a phone's width truncates it). A cell the
 * still truncates reads as the expected text when it starts that text.
 */
function stillRows(width: number): string[][] {
  const texts = [...stillSvg(width).querySelectorAll('text')].map((text) => text.textContent ?? '');
  const firstCell = texts.findIndex((text) => text.startsWith('CHA')) + 1;
  const cells = texts.slice(firstCell, firstCell + LOADED_ROWS.length * 5);
  return LOADED_ROWS.map((row, index) =>
    cells.slice(index * 5, index * 5 + 5).map((cell, column) => {
      const expected = row[column] ?? '';
      return cell.endsWith('…') && expected.startsWith(cell.slice(0, -1)) ? expected : cell;
    }),
  );
}

function sortButton(island: Locator, label: string): Locator {
  return island.getByRole('button', { name: `Sort by ${label}`, exact: true });
}

afterEach(async () => {
  await page.viewport(1280, 900);
});

function sortHeader(island: Locator): Locator {
  return island.getByRole('columnheader', { name: /^2024/ });
}

describe('the tables demo', () => {
  it("resolves each of the script's targets when the script reaches it", async () => {
    preferReducedMotion();
    await render(<Island label="Tables demo" />);
    const island = region('Tables demo');
    await expect.poll(() => rowsOf(island)).toEqual(LOADED_ROWS);

    const walked = await walkScript(island.element() as HTMLElement, TABLES_SCRIPT);
    expect(walked).toHaveLength(scriptTargets(TABLES_SCRIPT).length);
    expect(walked.map((element) => element.localName)).toEqual(['input', 'button', 'button']);
    await expect.poll(() => rowsOf(island)).toEqual(FOSSIL_BY_2024);
    await expect
      .element(island.getByRole('searchbox', { name: 'Search table' }))
      .toHaveValue('fossil');
  });

  it('a full play searches for the fossil rows and sorts them by 2024, high to low', async () => {
    browserMatches(COARSE_POINTER_QUERY, true);
    holdClock();
    await render(<Island label="Played" />);
    const played = region('Played');

    // The beats at the page's own pace: every row by source, the search, then 2024 up and down.
    await expect
      .poll(() => rowsOf(played))
      .toEqual([ROW.coal, ROW.gas, ROW.nuclear, ROW.oil, ROW.renewables]);
    await expect
      .poll(async () => {
        await vi.advanceTimersByTimeAsync(100);
        return rowsOf(played);
      })
      .toEqual([ROW.coal, ROW.gas, ROW.oil]);
    await expect
      .poll(async () => {
        await vi.advanceTimersByTimeAsync(100);
        return rowsOf(played);
      })
      .toEqual([ROW.gas, ROW.coal, ROW.oil]);
    await playUntil(played.getByRole('button', { name: 'Replay demo' }));
    await expect.element(played.getByRole('button', { name: 'Replay demo' })).toBeVisible();
    expect(rowsOf(played)).toEqual(FOSSIL_BY_2024);
    await expect.element(sortHeader(played)).toHaveAttribute('aria-sort', 'descending');
    await expect
      .element(played.getByRole('searchbox', { name: 'Search table' }))
      .toHaveValue('fossil');
  });

  it('the server renders the table as it loads, at both still widths', async () => {
    const server = document.createElement('div');
    server.innerHTML = renderToString(<Island label="Server render" />);
    document.body.append(server);
    await expect
      .element(region('Server render').getByRole('img', { name: 'The tables still' }))
      .toBeInTheDocument();
    for (const { width } of demoStills()) {
      expect({ width, rows: stillRows(width) }).toEqual({ width, rows: LOADED_ROWS });
      expect(stillSvg(width).querySelector('[role="img"]')?.getAttribute('aria-label')).toMatch(
        TABLE_NAME,
      );
    }
    server.remove();
  });

  it('draws the live table across its section before the entrance, so the still never shows', async () => {
    document.documentElement.setAttribute('data-motion-ready', '');
    onTestFinished(() => document.documentElement.removeAttribute('data-motion-ready'));
    await render(
      <section aria-label="Entering" data-reveal style={{ width: 1100 }}>
        <TablesDemo>
          <svg role="img" aria-label="The tables still" />
        </TablesDemo>
      </section>,
    );
    const island = region('Entering');
    // The player has reset the table to the script's start: every row by source.
    await expect
      .poll(() => rowsOf(island))
      .toEqual([ROW.coal, ROW.gas, ROW.nuclear, ROW.oil, ROW.renewables]);
    await expect
      .element(island.getByRole('img', { name: 'The tables still' }))
      .not.toBeInTheDocument();
    expect(island.element().hasAttribute('data-revealed')).toBe(false);
    expect(Math.round(island.getByRole('grid').element().getBoundingClientRect().width)).toBe(1100);
  });

  it('searching keeps exactly the rows whose text matches, the Kind column included', async () => {
    preferReducedMotion();
    await render(<Island label="Search" />);
    const island = region('Search');
    await expect.poll(() => rowsOf(island)).toEqual(LOADED_ROWS);
    const search = island.getByRole('searchbox', { name: 'Search table' });

    await userEvent.fill(search, 'fossil');
    await expect.poll(() => rowsOf(island)).toEqual(FOSSIL_BY_2024);
    await userEvent.fill(search, 'low');
    await expect.poll(() => rowsOf(island)).toEqual([ROW.renewables, ROW.nuclear]);
    await userEvent.clear(search);
    await expect.poll(() => rowsOf(island)).toEqual(LOADED_ROWS);
  });

  it("a reader's first click on the 2024 header sorts the loaded table low to high", async () => {
    preferReducedMotion();
    await render(<Island label="Sort" />);
    const island = region('Sort');
    await expect.poll(() => rowsOf(island)).toEqual(LOADED_ROWS);
    await expect.element(sortHeader(island)).toHaveAttribute('aria-sort', 'descending');

    await sortButton(island, '2024').click();
    await expect
      .poll(() => rowsOf(island))
      .toEqual([ROW.nuclear, ROW.renewables, ROW.gas, ROW.coal, ROW.oil]);
    await expect.element(sortHeader(island)).toHaveAttribute('aria-sort', 'ascending');
    await sortButton(island, '2024').click();
    await expect.poll(() => rowsOf(island)).toEqual(LOADED_ROWS);
    await expect.element(sortHeader(island)).toHaveAttribute('aria-sort', 'descending');
  });
});
