import '../../../styles/global.css';
import '../../shared/chart-fonts';
import { within } from '@testing-library/dom';
import { renderToString } from 'react-dom/server';
import { beforeEach, expect, it, onTestFinished, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { COARSE_POINTER_QUERY, demoEntry } from '../../../demo';
import { describeDemo } from '../../../demo/test/describe-demo';
import { browserMatches, holdClock, playUntil, rowsOf } from '../../../demo/test/landing-demo';
import { END_SORT, energyTable, TABLES_SCRIPT } from '../../../landing/tables';
import { initAnalytics } from '../../../lib/analytics';
import { fakeSdk } from '../../../lib/analytics.test-support';
import { staticSvg } from '../../../lib/studio-demo';
import { TablesDemo } from './TablesDemo';
import { end } from './table-states';

beforeEach(() => page.viewport(1280, 900));

const LABEL = 'Tables contract';
function Island() {
  return (
    <section aria-label={LABEL}>
      <TablesDemo />
    </section>
  );
}

// The mount cannot start searched, so SSR shows all rows. The shared state
// compares sort and title; the existing tests assert every filtered row and search value.
function read(root: HTMLElement) {
  const query = within(root);
  const sorted = query
    .getAllByRole('columnheader')
    .find((header) => ['ascending', 'descending'].includes(header.getAttribute('aria-sort') ?? ''));
  return {
    title: query.getByRole('grid').getAttribute('aria-label'),
    column: sorted?.textContent,
    direction: sorted?.getAttribute('aria-sort'),
  };
}
function server() {
  const host = document.createElement('div');
  host.innerHTML = renderToString(
    <TablesDemo>
      <div dangerouslySetInnerHTML={{ __html: staticSvg(end(), { width: 880 }) }} />
    </TablesDemo>,
  );
  const svg = within(host).getByRole('img');
  const texts = [...svg.querySelectorAll('text')].map((text) => text.textContent);
  const sources = texts.filter((text) =>
    ['Oil', 'Coal', 'Gas', 'Renewables', 'Nuclear'].includes(text ?? ''),
  );
  expect(sources).toEqual(['Oil', 'Coal', 'Gas', 'Renewables', 'Nuclear']);
  // The static SVG carries no sort indicator; Tables.astro's end project uses END_SORT.
  return {
    title: svg.getAttribute('aria-label'),
    column: energyTable(END_SORT).columns.find((column) => column.key === END_SORT.column)?.label,
    direction: END_SORT.direction === 'asc' ? 'ascending' : 'descending',
  };
}

describeDemo(demoEntry('landing/tables'), {
  script: TABLES_SCRIPT,
  server,
  edited: (before) => ({ ...before, column: 'Kind', direction: 'ascending' }),
  render: async () => {
    const rendered = await render(<Island />);
    const root = page.getByRole('region', { name: LABEL, exact: true });
    await expect.element(root.getByRole('grid')).toBeVisible();
    const element = root.element();
    if (!(element instanceof HTMLElement)) throw new TypeError('Expected the tables region.');
    return {
      root,
      read: () => read(element),
      reset: async () => {
        // Restore source order through its real header.
        await root.getByRole('button', { name: 'Sort by Source', exact: true }).click();
        await expect
          .element(root.getByRole('columnheader', { name: /^Source/ }))
          .toHaveAttribute('aria-sort', 'ascending');
      },
      edit: () => root.getByRole('button', { name: 'Sort by Kind', exact: true }).click(),
      unmount: rendered.unmount,
    };
  },
});

it('reports tables play and pause with its registered analytics id', async () => {
  const sdk = fakeSdk();
  await initAnalytics({ key: 'phc_tables_test', site: 'openstudio' }, sdk.load);
  sdk.fireLoaded();
  sdk.calls.length = 0;
  holdClock();
  await render(<Island />);
  const root = page.getByRole('region', { name: LABEL, exact: true });
  const pause = root.getByRole('button', { name: 'Pause demo' });
  await expect.element(pause).toBeVisible();
  await expect
    .element(root.getByRole('img', { name: 'Demo pointer', includeHidden: true }))
    .toBeVisible();
  pause.element().focus();
  await userEvent.keyboard('{Enter}');
  expect(sdk.calls).toEqual(
    ['play', 'pause'].map((action) => [
      'capture',
      'demo_interacted',
      { demo: 'landing/tables', page: location.pathname, action },
    ]),
  );
});

it('pausing mid-search holds the filter deadline until playback resumes', async () => {
  // The coarse cursor travels on the pausable clock, so held time also controls the next sort.
  browserMatches(COARSE_POINTER_QUERY, true);
  holdClock();
  // Hold the renderer's input delivery so its real search remains pending.
  // This lets the player's deadline, rather than OpenChart's 200 ms debounce, decide the wait.
  const holdInput = (event: Event) => {
    if (
      event.target instanceof HTMLInputElement &&
      event.target.getAttribute('aria-label') === 'Search table'
    )
      event.stopImmediatePropagation();
  };
  document.addEventListener('input', holdInput, true);
  onTestFinished(() => document.removeEventListener('input', holdInput, true));
  await render(<Island />);
  const root = page.getByRole('region', { name: LABEL, exact: true });
  await expect.element(root.getByRole('grid')).toBeVisible();
  const search = root.getByRole('searchbox', { name: 'Search table' });
  await expect
    .poll(async () => {
      await vi.advanceTimersByTimeAsync(25);
      const input = search.element();
      return input instanceof HTMLInputElement ? input.value : null;
    })
    .toBe('fossil');
  root.getByRole('button', { name: 'Pause demo' }).element().focus();
  await userEvent.keyboard('{Enter}');
  const before = rowsOf(root);
  expect(before).toEqual([
    ['Coal', 'Fossil', '28.9', '26.2', '−2.7'],
    ['Gas', 'Fossil', '23.0', '23.6', '+0.6'],
    ['Nuclear', 'Low-carbon', '4.3', '3.9', '−0.4'],
    ['Oil', 'Fossil', '33.9', '31.5', '−2.4'],
    ['Renewables', 'Low-carbon', '10.0', '14.8', '+4.8'],
  ]);
  await vi.advanceTimersByTimeAsync(6000);
  expect(root.getByRole('button', { name: 'Play demo' }).query()).not.toBeNull();
  expect(rowsOf(root)).toEqual(before);
  root.getByRole('button', { name: 'Play demo' }).element().focus();
  await userEvent.keyboard('{Enter}');
  await vi.advanceTimersByTimeAsync(2000);
  expect(
    root
      .getByRole('columnheader', { name: /^Source/ })
      .element()
      .getAttribute('aria-sort'),
  ).toBe('ascending');
  expect(rowsOf(root)).toEqual(before);
  document.removeEventListener('input', holdInput, true);
  search.element().dispatchEvent(new Event('input', { bubbles: true }));
  await playUntil(root.getByRole('button', { name: 'Replay demo' }));
  expect(rowsOf(root)).toEqual([
    ['Oil', 'Fossil', '33.9', '31.5', '−2.4'],
    ['Coal', 'Fossil', '28.9', '26.2', '−2.7'],
    ['Gas', 'Fossil', '23.0', '23.6', '+0.6'],
  ]);
  expect(search.element()).toHaveValue('fossil');
});

it('a filter that never lands carries on after 1.5 seconds without logging an error', async () => {
  // The coarse cursor's travel uses held time, including the sort after the deadline.
  browserMatches(COARSE_POINTER_QUERY, true);
  holdClock({ script: TABLES_SCRIPT });
  const errors = vi.spyOn(console, 'error');
  onTestFinished(() => errors.mockRestore());
  const holdInput = (event: Event) => {
    if (
      event.target instanceof HTMLInputElement &&
      event.target.getAttribute('aria-label') === 'Search table'
    )
      event.stopImmediatePropagation();
  };
  document.addEventListener('input', holdInput, true);
  onTestFinished(() => document.removeEventListener('input', holdInput, true));
  await render(<Island />);
  const root = page.getByRole('region', { name: LABEL, exact: true });
  await expect.element(root.getByRole('grid')).toBeVisible();
  const search = root.getByRole('searchbox', { name: 'Search table' });
  await expect
    .poll(async () => {
      await vi.advanceTimersByTimeAsync(25);
      const input = search.element();
      return input instanceof HTMLInputElement ? input.value : null;
    })
    .toBe('fossil');
  await vi.advanceTimersByTimeAsync(1600);
  await new Promise(requestAnimationFrame);
  await vi.advanceTimersByTimeAsync(900);
  await new Promise(requestAnimationFrame);
  expect(
    root.getByRole('columnheader', { name: /^2024/ }).element().getAttribute('aria-sort'),
  ).toBe('ascending');
  await playUntil(root.getByRole('button', { name: 'Replay demo' }));
  expect(rowsOf(root)).toEqual([
    ['Oil', 'Fossil', '33.9', '31.5', '−2.4'],
    ['Coal', 'Fossil', '28.9', '26.2', '−2.7'],
    ['Gas', 'Fossil', '23.0', '23.6', '+0.6'],
    ['Renewables', 'Low-carbon', '10.0', '14.8', '+4.8'],
    ['Nuclear', 'Low-carbon', '4.3', '3.9', '−0.4'],
  ]);
  expect(
    root.getByRole('columnheader', { name: /^2024/ }).element().getAttribute('aria-sort'),
  ).toBe('descending');
  expect(root.getByRole('button', { name: 'Replay demo' }).query()).not.toBeNull();
  expect(errors.mock.calls).toEqual([]);
});
