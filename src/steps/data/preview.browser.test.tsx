import { expect, test, vi } from 'vitest';
import { choose, goToTab, preview, type Studio } from '../../test/data-step';
import { renderStudio } from '../../test/studio';

async function openMap(studio: Studio, phone = false) {
  await studio.getByRole('button', { name: 'A geographic lens', exact: true }).click();
  if (phone) await studio.getByRole('button', { name: /^Editor panel,/ }).click();
  await goToTab(studio, 'Refine');
}

test('changing the map palette changes a country’s fill', async () => {
  const studio = await renderStudio({ hash: '#/data' });
  await openMap(studio);
  const country = preview(studio).getByRole('listitem', { name: /^United States of America:/ });
  const before = (await country.findElement()).getAttribute('fill');
  expect(before).toBeTruthy();
  await choose(studio, 'Map palette', 'teal');
  await expect
    .poll(async () => (await country.findElement()).getAttribute('fill'))
    .not.toBe(before);
});

test('missing-data hatches stay valid while map appearance updates', async () => {
  const studio = await renderStudio({ hash: '#/data' });
  await openMap(studio);
  const missing = preview(studio).getByRole('listitem', { name: /: no data$/i });
  await expect.element(missing.first()).toBeVisible();
  const invalidFills = new Set<string>();
  let frame = 0;
  function checkFrame() {
    const regions = missing.elements();
    if (!regions.length) invalidFills.add('No regions with missing data');
    for (const region of regions) {
      const fill = region.getAttribute('fill') ?? '';
      const id = /^url\(#(.+)\)$/.exec(fill)?.[1];
      const pattern = id && region.ownerDocument.getElementById(id);
      if (!pattern) invalidFills.add(fill);
    }
    frame = requestAnimationFrame(checkFrame);
  }
  frame = requestAnimationFrame(checkFrame);
  try {
    await choose(studio, 'Map palette', 'teal');
    await choose(studio, 'Number format', 'US dollars');
    for (let i = 0; i < 30; i++) await new Promise(requestAnimationFrame);
    expect([...invalidFills]).toEqual([]);
  } finally {
    cancelAnimationFrame(frame);
  }
});

test.each([
  { name: 'desktop', width: 1280, height: 900, phone: false },
  { name: 'phone', width: 390, height: 844, phone: true },
])('map legend labels use dollars without overlapping on $name', async ({
  width,
  height,
  phone,
}) => {
  const studio = await renderStudio({ hash: '#/data', viewport: { width, height } });
  await openMap(studio, phone);
  await choose(studio, 'Number format', 'Automatic');
  const labels = preview(studio).getByText(/^\$[\d,]+$/);
  await expect.element(labels.first()).not.toBeInTheDocument();
  await choose(studio, 'Number format', 'US dollars');
  await expect.element(labels.first()).toBeVisible();

  const bounds = labels.elements().map((label) => label.getBoundingClientRect());
  for (const [index, current] of bounds.entries()) {
    for (const previous of bounds.slice(0, index)) {
      if (Math.abs(current.top - previous.top) < 1) {
        expect(Math.max(current.left, previous.left)).toBeGreaterThan(
          Math.min(current.right, previous.right),
        );
      }
    }
  }
});

test.each([
  { name: 'desktop', width: 1280, height: 900 },
  { name: 'phone', width: 390, height: 844 },
])('table search keeps keyboard focus through filtering and preview resize on $name', async ({
  name,
  width,
  height,
}) => {
  const studio = await renderStudio({ hash: '#/data', viewport: { width, height } });
  await studio.getByRole('button', { name: 'The details matter', exact: true }).click();
  const chart = preview(studio);
  const search = chart.getByRole('searchbox', { name: 'Search table' });
  const result = chart.getByRole('row', { name: /^MSFT\b/ });
  const grid = chart.getByRole('grid');
  await expect.element(search).toBeVisible();

  const chartElement = await chart.findElement();
  const initialHeight = chartElement.clientHeight;
  let currentHeight = initialHeight;
  const resize = new ResizeObserver(() => {
    currentHeight = chartElement.clientHeight;
  });
  resize.observe(chartElement);
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  try {
    await search.fill('MSFT');
    await vi.runOnlyPendingTimersAsync();
    await expect.element(result).toBeVisible();
    expect(grid.getByRole('row').elements()).toHaveLength(2);
    if (name === 'phone') {
      await expect
        .element(result.getByLabelText('More details for MSFT', { exact: true }))
        .toBeVisible();
    }
    const filteredSearch = await search.findElement();

    // Wait for the height change, then let the table finish its debounced resize.
    await expect.poll(() => currentHeight).toBeLessThan(initialHeight);
    await vi.runAllTimersAsync();
    await expect
      .poll(() => filteredSearch.isConnected, {
        message: 'The resize should redraw the filtered table',
      })
      .toBe(false);
    await expect.element(search).toHaveFocus();
    await studio.userEvent.keyboard('{Backspace}');
    await expect.element(search).toHaveValue('MSF');
  } finally {
    vi.useRealTimers();
    resize.disconnect();
  }
});
