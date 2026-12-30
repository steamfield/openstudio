/** Browser navigation across the library and the editor steps. */
import { newProject, serializeProject } from '@openstudio/core/project';
import { revenueSpec } from '@openstudio/core/samples/patterns';
import { recordFor } from '@openstudio/library/chart-record';
import { expect, onTestFinished, test, vi } from 'vitest';
import { parseAppRoute } from '../app/routes';
import { openStore } from '../store/open-store';
import { documentTrigger, renameDocument, SAMPLE_TITLE } from '../test/document-menu';
import { stepLink as step } from '../test/fixtures/editor-controls';
import { expectCell } from '../test/grid';
import { failChartWrites } from '../test/storage';
import { renderStudio } from '../test/studio';

const TABS = [
  ['#/visualize/chart-type', 'Chart type'],
  ['#/visualize/refine', 'Refine'],
  ['#/visualize/annotate', 'Annotate'],
  ['#/visualize/layout', 'Layout'],
] as const;

const ORDER = ['#/data', ...TABS.map(([hash]) => hash), '#/publish'];

function chartPrefix() {
  return location.hash.split('/').slice(0, 3).join('/');
}

test.each(['', '#/', '#/nope', '#/visualize/nope'])(
  'the hash "%s" opens the library',
  async (hash) => {
    const studio = await renderStudio({ hash });
    await expect
      .element(studio.getByRole('heading', { name: 'All charts', exact: true }))
      .toBeVisible();
    await expect.element(studio.getByRole('navigation', { name: 'Steps' })).not.toBeInTheDocument();
  },
);

test('the Data deep link opens Data without an inspector', async () => {
  const studio = await renderStudio({ hash: '#/data' });
  await expect.element(step(studio, 'Data')).toHaveAttribute('aria-current', 'step');
  await expect.element(studio.getByRole('region', { name: 'Data', exact: true })).toBeVisible();
  await expect
    .element(studio.getByRole('complementary', { name: 'Inspector' }))
    .not.toBeInTheDocument();
});

test('an unknown chart opens the library with a notice on the history entry', async () => {
  const studio = await renderStudio({ hash: '#/chart/unknown/data' });
  await expect
    .element(studio.getByRole('heading', { name: 'All charts', exact: true }))
    .toBeVisible();
  expect(location.hash).toBe('#/');
  expect(history.state).toEqual({ message: 'That chart is not in this browser.' });
  await expect.element(studio.getByRole('navigation', { name: 'Steps' })).not.toBeInTheDocument();
});

test.each(TABS)('the hash "%s" opens Visualize on %s', async (hash, name) => {
  const studio = await renderStudio({ hash });
  await expect.element(step(studio, 'Visualize')).toHaveAttribute('aria-current', 'step');
  await expect.element(studio.getByRole('tab', { name, selected: true })).toBeVisible();
});

test('step links and Visualize tabs write the hash and Visualize remembers the last tab', async () => {
  const studio = await renderStudio();
  const chart = chartPrefix();
  expect(chart).toMatch(/^#\/chart\/[A-Za-z0-9-]+$/);
  await step(studio, 'Data').click();
  await expect.poll(() => location.hash).toBe(`${chart}/data`);
  await step(studio, 'Visualize').click();
  await studio.getByRole('tab', { name: 'Annotate', exact: true }).click();
  await expect.poll(() => location.hash).toBe(`${chart}/visualize/annotate`);

  await step(studio, 'Data').click();
  await expect.poll(() => location.hash).toBe(`${chart}/data`);
  await step(studio, 'Visualize').click();
  await expect.element(studio.getByRole('tab', { name: 'Annotate', selected: true })).toBeVisible();
});

test('Publish leaves Back to the four Visualize tabs', async () => {
  const studio = await renderStudio({ hash: '#/publish' });
  const chart = chartPrefix();
  const back = studio.getByRole('button', { name: 'Back', exact: true });
  await expect.element(studio.getByRole('button', { name: 'Export image' })).toBeVisible();
  await expect.element(back).not.toBeInTheDocument();
  await step(studio, 'Visualize').click();
  await studio.getByRole('tab', { name: 'Layout', exact: true }).click();
  for (const hash of ORDER.slice(0, -2).reverse()) {
    await expect.element(back).toBeVisible();
    await back.click();
    await expect.poll(() => location.hash).toBe(`${chart}${hash.slice(1)}`);
  }
  await expect.element(back).not.toBeInTheDocument();
});

test('browser Back returns to Data after Choose chart type', async () => {
  const studio = await renderStudio({ hash: '#/data' });
  const chart = chartPrefix();
  await studio.getByRole('button', { name: 'Choose chart type', exact: true }).click();
  await expect.poll(() => location.hash).toBe(`${chart}/visualize/chart-type`);
  history.back();
  await expect.poll(() => location.hash).toBe(`${chart}/data`);
});

test('Delete after a refused save lets Undo restore the last saved version', async () => {
  const studio = await renderStudio();
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  onTestFinished(() => {
    vi.useRealTimers();
  });
  failChartWrites();
  const unsavedTitle = 'Unsaved rename before Delete';
  await renameDocument(studio, unsavedTitle);
  await documentTrigger(studio).click();
  await studio.getByRole('button', { name: 'Delete chart', exact: true }).click();

  await expect
    .element(studio.getByRole('heading', { name: 'Make your first chart', exact: true }))
    .toBeVisible();
  await expect
    .element(
      studio.getByText(
        `Deleted ${unsavedTitle}. Your latest edits were not saved. Undo restores the last saved version.`,
        { exact: true },
      ),
    )
    .toBeVisible();
  const savedChart = studio.getByRole('link', { name: SAMPLE_TITLE, exact: true });
  await expect.element(savedChart).not.toBeInTheDocument();
  await studio.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect.element(savedChart).toBeVisible();
  await savedChart.click();
  await expect
    .element(
      studio.getByRole('button', {
        name: `${SAMPLE_TITLE}, document menu`,
        exact: true,
      }),
    )
    .toBeVisible();
});

test('the editor duplicate has a direct link when the author returns to Charts', async () => {
  const studio = await renderStudio({ hash: '#/data' });
  const original = chartPrefix();
  await documentTrigger(studio).click();
  await studio.getByRole('button', { name: 'Duplicate', exact: true }).click();
  await expect.poll(chartPrefix).not.toBe(original);
  const copy = parseAppRoute(location.hash);
  if (copy.name !== 'chart') throw new Error('Expected the copy to open.');
  await expect.element(documentTrigger(studio)).toHaveTextContent(`${SAMPLE_TITLE} copy`);
  await studio
    .getByRole('banner')
    .getByRole('link', { name: /^(OpenStudio|All charts)$/ })
    .click();
  const recent = studio.getByRole('list', { name: 'Just duplicated chart', exact: true });
  await expect
    .element(
      recent.getByRole('link', {
        name: `${SAMPLE_TITLE} copy · ID ${copy.id.slice(0, 6)}`,
        exact: true,
      }),
    )
    .toHaveAttribute('href', `#/chart/${copy.id}/visualize/refine`);
});

test('Duplicate copies the displayed chart after another tab saves a newer version', async () => {
  const studio = await renderStudio({ hash: '#/data' });
  const route = parseAppRoute(location.hash);
  if (route.name !== 'chart') throw new Error('Expected a chart route.');
  const { store } = await openStore();
  const displayed = await store.get(route.id);
  if (!displayed) throw new Error('Expected the displayed chart in storage.');
  // Historical revenue rows distinguish the displayed 280 from the newer tab's 900 below.
  const other = newProject({
    ...revenueSpec,
    chrome: { ...revenueSpec.chrome, title: 'Newer title from another tab' },
    data: revenueSpec.data.map((row) => ({ ...row, revenue: 900 })),
  });
  const otherBody = serializeProject(other);
  const otherMeta = await store.put(
    {
      meta: recordFor(other, displayed.meta, Date.now()),
      body: otherBody,
    },
    { expectedRevision: displayed.meta.revision },
  );

  await expect
    .element(
      studio.getByRole('button', {
        name: `${SAMPLE_TITLE}, document menu`,
        exact: true,
      }),
    )
    .toBeVisible();
  await documentTrigger(studio).click();
  await studio.getByRole('button', { name: 'Duplicate', exact: true }).click();

  await expect.poll(chartPrefix).not.toBe(`#/chart/${route.id}`);
  await expect
    .element(
      studio.getByRole('button', {
        name: `${SAMPLE_TITLE} copy, document menu`,
        exact: true,
      }),
    )
    .toBeVisible();
  await expectCell(studio, 'revenue', 1, '280');
  const copy = parseAppRoute(location.hash);
  if (copy.name !== 'chart') throw new Error('Expected the copy to open.');
  expect((await store.get(copy.id))?.body).toBe(displayed.body);
  expect(location.hash).toBe(`${chartPrefix()}/data`);
  expect(await store.list()).toHaveLength(2);
  expect(await store.get(route.id)).toEqual({ meta: otherMeta, body: otherBody });
});

test('the browser tab follows title edits and returns to OpenStudio in the library', async () => {
  const studio = await renderStudio();
  await expect.poll(() => document.title).toBe(`${SAMPLE_TITLE} | OpenStudio`);
  await renameDocument(studio, 'Monthly income');
  await expect.poll(() => document.title).toBe('Monthly income | OpenStudio');
  location.hash = '#/';
  await expect.poll(() => document.title).toBe('OpenStudio');
});

test('the copy number distinguishes a second duplicate without changing its public title', async () => {
  const studio = await renderStudio();
  for (const suffix of ['copy', 'copy 2']) {
    const original = chartPrefix();
    await documentTrigger(studio).click();
    await studio.getByRole('button', { name: 'Duplicate', exact: true }).click();
    await expect.poll(chartPrefix).not.toBe(original);
    await expect.element(documentTrigger(studio)).toHaveTextContent(`${SAMPLE_TITLE} ${suffix}`);
    await expect
      .element(
        studio
          .getByRole('region', { name: 'Chart preview' })
          .getByText(SAMPLE_TITLE, { exact: true }),
      )
      .toBeVisible();
  }
});
