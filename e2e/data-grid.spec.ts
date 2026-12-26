import { expect, type Page, test } from '@playwright/test';
import { throttle } from './support/fixtures';
import { goToStep } from './support/shell';

/**
 * Rows in the project; the flick ends near row 200. `bun run report:timings` asks for 20,000,
 * the size the frame rate bar is set for. Opening that many takes about 5 s of CPU on a CI
 * runner, which is as long as a wait may last.
 */
const ROWS = Number(process.env.DATA_GRID_ROWS ?? 5000);
const COLUMNS = 30;
/** The flick the bar is set for: 2,000 pixels a second for 3 seconds from the top. */
const SCROLL_PIXELS_PER_SECOND = 2000;
const SCROLL_SECONDS = 3;

/**
 * A saved project file of `ROWS` rows by 30 number columns, in the format version 2 envelope
 * with a table chart. A text import cannot carry that many columns, since its rows as JSON are
 * limited to 5 MB, so the new-chart screen opens it as a project, which has a 20 MB limit.
 */
function bigProject(): string {
  const headings = Array.from({ length: COLUMNS }, (_, c) => `c${c + 1}`);
  const rows = Array.from({ length: ROWS }, (_, r) => ({
    _rowId: String(r + 1),
    ...Object.fromEntries(headings.map((heading, c) => [heading, (r * 7 + c * 13) % 1000])),
  }));
  const fields = {
    ...Object.fromEntries(headings.map((heading) => [heading, { type: 'number' }])),
    _rowId: { type: 'text', role: 'identity' },
  };
  const columns = headings.map((heading) => ({ key: heading, label: heading, sortable: true }));
  return JSON.stringify({
    format: 'openchart-studio',
    version: 2,
    writtenBy: '0.1.0',
    chartType: 'table',
    spec: {
      type: 'table',
      watermark: false,
      mobileLayout: 'priority',
      rowKey: '_rowId',
      fields,
      data: rows,
      columns,
      pagination: { pageSize: 10 },
      chrome: { title: 'A long table' },
    },
    source: rows,
    sourceKey: '_rowId',
    sourceFields: fields,
    sourceColumns: columns,
    recipe: [],
  });
}

interface Flick {
  /** Median frames per second over the flick. */
  medianFps: number;
  /** The longest gap between two frames, in milliseconds. */
  longestFrameMs: number;
  /** How far the grid scrolled, in pixels. */
  scrolled: number;
  /** Data cells at least partly inside the grid's viewport once the flick ends. */
  visibleCells: number;
  /** Where the lowest visible cell ends and the grid's viewport ends, in page pixels. */
  lowestCellBottom: number;
  viewportBottom: number;
  /** The row number in the name of the first visible cell. */
  firstVisibleRow: number;
}

/** Scrolls the Data editor from the top and measures every animation frame of the flick. */
async function flick(page: Page): Promise<Flick> {
  return page.evaluate(
    async ({ speed, seconds }) => {
      const scroller = document.querySelector<HTMLElement>(
        '[role="grid"][aria-label="Data editor"]',
      );
      if (!scroller) throw new Error('The Data editor grid is not on the page.');
      const times: number[] = [];
      const begin = performance.now();
      let last = begin;
      await new Promise<void>((resolve) => {
        const tick = (now: number) => {
          times.push(now - last);
          last = now;
          const elapsed = now - begin;
          scroller.scrollTop = speed * Math.min(seconds, elapsed / 1000);
          if (elapsed < seconds * 1000) requestAnimationFrame(tick);
          else resolve();
        };
        requestAnimationFrame(tick);
      });
      // Two frames for the grid to settle on the final position.
      for (let i = 0; i < 2; i++) await new Promise((resolve) => requestAnimationFrame(resolve));
      const frames = times.slice(1);
      const sorted = [...frames].sort((a, b) => a - b);
      const median = sorted[Math.floor(sorted.length / 2)] ?? Number.POSITIVE_INFINITY;
      const view = scroller.getBoundingClientRect();
      const visible = [...scroller.querySelectorAll<HTMLElement>('[role="gridcell"]')].filter(
        (cell) => {
          const rect = cell.getBoundingClientRect();
          return rect.height > 0 && rect.bottom > view.top && rect.top < view.bottom;
        },
      );
      const rowOf = (cell: HTMLElement) => Number(/row (\d+)$/.exec(cell.ariaLabel ?? '')?.[1]);
      return {
        medianFps: 1000 / median,
        longestFrameMs: Math.max(...frames),
        scrolled: scroller.scrollTop,
        visibleCells: visible.length,
        lowestCellBottom: Math.max(...visible.map((cell) => cell.getBoundingClientRect().bottom)),
        viewportBottom: view.bottom,
        firstVisibleRow: Math.min(...visible.map(rowOf)),
      };
    },
    { speed: SCROLL_PIXELS_PER_SECOND, seconds: SCROLL_SECONDS },
  );
}

// Boundary: the built app's windowed layout during a real browser scroll, which guards it
// against react-aria-components upgrades. Frame rate is reported by `bun run report:timings`,
// not asserted: it depends on the host.
test('a grid of thousands of rows scrolls a 2,000 px/s flick with no blank area', async ({
  page,
}, info) => {
  test.setTimeout(180_000);
  await page.goto('./#/new');
  await page.locator('input[type="file"]').setInputFiles({
    name: 'big.studio.json',
    mimeType: 'application/json',
    buffer: Buffer.from(bigProject()),
  });
  await expect(page.getByRole('navigation', { name: 'Steps', exact: true })).toBeVisible();
  await goToStep(page, 'Data');
  const grid = page.getByRole('grid', { name: 'Data editor', exact: true });
  await expect(grid).toBeVisible();
  await expect(grid.getByRole('gridcell').first()).toBeVisible();
  await throttle(page, info);

  const result = await flick(page);
  info.annotations.push({ type: 'flick', description: JSON.stringify(result) });
  const { medianFps, longestFrameMs } = result;
  console.log(`TIMING data-grid-flick ${JSON.stringify({ rows: ROWS, medianFps, longestFrameMs })}`);

  expect(result.scrolled).toBeGreaterThan(SCROLL_PIXELS_PER_SECOND * SCROLL_SECONDS * 0.9);
  expect(result.visibleCells).toBeGreaterThan(0);
  expect(result.lowestCellBottom).toBeGreaterThanOrEqual(result.viewportBottom - 1);
  expect(result.firstVisibleRow).toBeGreaterThan(100);
  await expect(grid.getByRole('gridcell').first()).toBeVisible();
});
