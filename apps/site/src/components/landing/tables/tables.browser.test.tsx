/**
 * The tables demo in Chromium, with the real table drawn by OpenChart through
 * `mountVisualization`, and OpenChart's own search and sorting. Reduced motion
 * leaves the island to the reader as it loads; a coarse pointer runs the
 * player's beats automatically at the page's own pace.
 */
import { renderToString } from 'react-dom/server';
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { cdp, type Locator, page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { TABLES_SCRIPT } from '../../../landing/tables';
import { staticSvg } from '../../../lib/studio-demo';
import {
  browserMatches,
  holdClock,
  playUntil,
  preferReducedMotion,
  recordBarCaptions,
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
  window.scrollTo(0, 0);
});

function sortHeader(island: Locator): Locator {
  return island.getByRole('columnheader', { name: /^2024/ });
}

describe('the tables demo', () => {
  it('waits for a cold renderer response before playing the table script', async () => {
    await page.viewport(375, 812);
    browserMatches(COARSE_POINTER_QUERY, true);
    holdClock();
    const session = cdp();
    let request = '';
    session.on('Fetch.requestPaused', (event) => {
      request = event.requestId;
    });
    await session.send('Fetch.enable', {
      patterns: [{ urlPattern: '*/packages/mount/src/table.ts*', requestStage: 'Response' }],
    });
    onTestFinished(async () => {
      await session.send('Fetch.disable');
    });
    await render(<Island label="Cold renderer" />);
    const island = region('Cold renderer');
    await expect.poll(() => request !== '').toBe(true);
    await expect.element(island.getByRole('button', { name: 'Pause demo' })).toBeVisible();
    const recording = recordBarCaptions(island.getByRole('group', { name: 'Demo controls' }));
    onTestFinished(() => recording.stop());
    await vi.advanceTimersByTimeAsync(1500);
    expect(recording.captions()).toEqual(['']);
    expect(rowsOf(island)).toEqual([]);
    expect(island.getByRole('button', { name: 'Replay demo' }).query()).toBeNull();
    await session.send('Fetch.continueRequest', { requestId: request });
    await expect
      .poll(async () => {
        await vi.advanceTimersByTimeAsync(25);
        return island.getByRole('button', { name: 'Replay demo' }).query() !== null;
      })
      .toBe(true);
    expect(rowsOf(island)).toEqual(FOSSIL_BY_2024);
    await expect.element(sortHeader(island)).toHaveAttribute('aria-sort', 'descending');
    await expect
      .element(island.getByRole('searchbox', { name: 'Search table' }))
      .toHaveValue('fossil');
    expect(recording.captions()).toEqual([
      '',
      'Search: ',
      'Search: f',
      'Search: fo',
      'Search: fos',
      'Search: foss',
      'Search: fossi',
      'Search: fossil',
      'Sort by 2024',
      '',
    ]);
  });

  it('docks the sole demo control inside the table stage on phones and returns it below on desktop', async () => {
    await page.viewport(375, 812);
    holdClock();
    await render(<Island label="Dock" />);
    const island = region('Dock');
    const bar = island.getByRole('group', { name: 'Demo controls' });
    await expect.element(bar).toBeVisible();
    await expect.element(island.getByRole('grid')).toBeVisible();
    const stage = bar.element().parentElement;
    expect(stage?.contains(island.getByRole('grid').element())).toBe(true);
    expect(island.getByRole('button', { name: /^(Pause|Play|Replay) demo$/ }).elements()).toEqual([
      bar.getByRole('button', { name: /^(Pause|Play|Replay) demo$/ }).element(),
    ]);
    await page.viewport(1280, 900);
    await expect.element(bar).not.toBeInTheDocument();
    await expect.element(island.getByRole('button', { name: 'Replay demo' })).toBeVisible();
    expect(stage?.contains(island.getByRole('button', { name: 'Replay demo' }).element())).toBe(
      false,
    );
  });

  it('shows every search prefix and both sort captions without moving the stage, then clears the bar', async () => {
    await page.viewport(375, 812);
    browserMatches(COARSE_POINTER_QUERY, true);
    holdClock();
    await render(<Island label="Captions" />);
    const island = region('Captions');
    const bar = island.getByRole('group', { name: 'Demo controls' });
    await expect.element(bar).toBeVisible();
    const stage = bar.element().parentElement;
    if (!stage) throw new Error('The bar has no stage.');
    const offsets: number[] = [];
    const recordOffset = () =>
      offsets.push(
        stage.getBoundingClientRect().top - island.element().getBoundingClientRect().top,
      );
    recordOffset();
    const observer = new MutationObserver(recordOffset);
    observer.observe(bar.element(), { subtree: true, childList: true, characterData: true });
    const recording = recordBarCaptions(bar);
    await expect
      .poll(async () => {
        await vi.advanceTimersByTimeAsync(100);
        return rowsOf(island);
      })
      .toEqual([ROW.gas, ROW.coal, ROW.oil]);
    await expect.element(sortHeader(island)).toHaveAttribute('aria-sort', 'ascending');
    await playUntil(island.getByRole('button', { name: 'Replay demo' }));
    recording.stop();
    observer.disconnect();
    // The header is pressed twice, while the bar shows the same chip throughout.
    expect(recording.captions()).toEqual([
      '',
      'Search: ',
      'Search: f',
      'Search: fo',
      'Search: fos',
      'Search: foss',
      'Search: fossi',
      'Search: fossil',
      'Sort by 2024',
      '',
    ]);
    expect([...new Set(offsets)]).toEqual([0]);
    expect(rowsOf(island)).toEqual(FOSSIL_BY_2024);
    await expect.element(sortHeader(island)).toHaveAttribute('aria-sort', 'descending');
    await userEvent.click(island.getByRole('button', { name: 'Replay demo' }));
    await playUntil(island.getByRole('button', { name: 'Replay demo' }));
    expect(island.getByRole('grid').elements()).toHaveLength(1);
    expect(island.getByRole('group', { name: 'Demo controls' }).elements()).toHaveLength(1);
    expect(bar.element().parentElement?.contains(island.getByRole('grid').element())).toBe(true);
    expect(rowsOf(island)).toEqual(FOSSIL_BY_2024);
  });

  it('keeps the phone bar at the viewport bottom with a touch-sized control and no page overflow', async () => {
    await page.viewport(360, 640);
    browserMatches(COARSE_POINTER_QUERY, true);
    holdClock();
    await render(
      <>
        <div style={{ height: 1400 }} />
        <Island label="Phone" />
        <div style={{ height: 800 }} />
      </>,
    );
    const island = region('Phone');
    const bar = island.getByRole('group', { name: 'Demo controls' });
    await expect.element(bar).toBeVisible();
    await expect.element(island.getByRole('button', { name: 'Pause demo' })).toBeVisible();
    const recording = recordBarCaptions(bar);
    onTestFinished(() => recording.stop());
    await expect
      .poll(() => rowsOf(island))
      .toEqual([ROW.coal, ROW.gas, ROW.nuclear, ROW.oil, ROW.renewables]);
    const grid = island.getByRole('grid').element();
    window.scrollTo(0, grid.getBoundingClientRect().top + window.scrollY - 400);
    const measure = () => {
      expect(Math.round(bar.element().getBoundingClientRect().bottom)).toBe(640);
      expect(island.getByRole('grid').element().getBoundingClientRect().top).toBeGreaterThanOrEqual(
        0,
      );
      expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(360);
      expect(
        bar.getByRole('button', { name: 'Pause demo' }).element().getBoundingClientRect().height,
      ).toBeGreaterThanOrEqual(44);
    };
    for (const caption of ['Search: fossil', 'Sort by 2024']) {
      await expect
        .poll(async () => {
          await vi.advanceTimersByTimeAsync(25);
          return recording.captions().at(-1);
        })
        .toBe(caption);
      measure();
    }
  });

  it('waits until the table stage is half visible before playing', async () => {
    await page.viewport(375, 812);
    browserMatches(COARSE_POINTER_QUERY, true);
    holdClock();
    await render(
      <>
        <div style={{ height: 1400 }} />
        <Island label="Visibility" />
        <div style={{ height: 1000 }} />
      </>,
    );
    const island = region('Visibility');
    const bar = island.getByRole('group', { name: 'Demo controls' });
    await expect.element(bar).toBeInTheDocument();
    await expect
      .poll(() => rowsOf(island))
      .toEqual([ROW.coal, ROW.gas, ROW.nuclear, ROW.oil, ROW.renewables]);
    const grid = island.getByRole('grid').element();
    window.scrollTo(0, grid.getBoundingClientRect().bottom + window.scrollY - 10);
    await vi.advanceTimersByTimeAsync(3000);
    expect(rowsOf(island)).toEqual([ROW.coal, ROW.gas, ROW.nuclear, ROW.oil, ROW.renewables]);
    await expect.element(bar).toBeVisible();
    window.scrollTo(0, grid.getBoundingClientRect().top + window.scrollY - 100);
    await playUntil(island.getByRole('button', { name: 'Replay demo' }));
    expect(rowsOf(island)).toEqual(FOSSIL_BY_2024);
  });

  it('finishes the run when the viewport crosses the docking breakpoint', async () => {
    await page.viewport(375, 812);
    browserMatches(COARSE_POINTER_QUERY, true);
    holdClock();
    await render(
      <>
        <div style={{ height: 1400 }} />
        <Island label="Resize" />
        <div style={{ height: 800 }} />
      </>,
    );
    const island = region('Resize');
    await expect.element(island.getByRole('button', { name: 'Pause demo' })).toBeVisible();
    const recording = recordBarCaptions(island.getByRole('group', { name: 'Demo controls' }));
    onTestFinished(() => recording.stop());
    await expect
      .poll(() => rowsOf(island))
      .toEqual([ROW.coal, ROW.gas, ROW.nuclear, ROW.oil, ROW.renewables]);
    const grid = island.getByRole('grid').element();
    window.scrollTo(0, grid.getBoundingClientRect().top + window.scrollY - 100);
    await expect
      .poll(async () => {
        await vi.advanceTimersByTimeAsync(25);
        return recording.captions().at(-1);
      })
      .toBe('Search: fo');
    island.getByRole('button', { name: 'Pause demo' }).element().focus();
    await userEvent.keyboard('{Enter}');
    await expect.element(island.getByRole('button', { name: 'Play demo' })).toBeVisible();
    await page.viewport(1280, 900);
    await expect.element(island.getByRole('button', { name: 'Replay demo' })).toBeVisible();
    await expect.poll(() => rowsOf(island)).toEqual(LOADED_ROWS);
    await expect.element(island.getByRole('searchbox', { name: 'Search table' })).toHaveValue('');
    await page.viewport(375, 812);
    await expect
      .element(
        island
          .getByRole('group', { name: 'Demo controls' })
          .getByRole('button', { name: 'Replay demo' }),
      )
      .toBeVisible();
    expect(rowsOf(island)).toEqual(LOADED_ROWS);
  });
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
