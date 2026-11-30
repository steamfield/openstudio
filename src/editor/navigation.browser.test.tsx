/** Browser navigation across the library and the editor steps. */

import { expect, onTestFinished, test, vi } from 'vitest';
import { parseAppRoute } from '../app/routes';
import { recordFor } from '../charts/chart-record';
import { newProject, serializeProject } from '../core/project';
import { revenueSpec } from '../samples/patterns';
import { openStore } from '../store/open-store';
import { documentTrigger, renameDocument, SAMPLE_TITLE } from '../test/document-menu';
import { expectCell } from '../test/grid';
import { failChartWrites } from '../test/storage';
import { renderStudio } from '../test/studio';

type Studio = Awaited<ReturnType<typeof renderStudio>>;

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
const PHONE = { width: 390, height: 844 };

function step(studio: Studio, name: string | RegExp) {
  return studio.getByRole('navigation', { name: 'Steps' }).getByRole('link', { name, exact: true });
}

test.each([
  '',
  '#/',
  '#/nope',
  '#/visualize/nope',
])('the hash "%s" opens the library', async (hash) => {
  const studio = await renderStudio({ hash });
  await expect.element(studio.getByRole('heading', { name: 'Charts', exact: true })).toBeVisible();
  await expect.element(studio.getByRole('navigation', { name: 'Steps' })).not.toBeInTheDocument();
});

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
  await expect.element(studio.getByRole('heading', { name: 'Charts', exact: true })).toBeVisible();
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

// On a phone, so the walk also covers Proceed living in the sheet, which opens before it shows.
test('Proceed walks Data, the four Visualize tabs and Publish on a phone', async () => {
  const studio = await renderStudio({ hash: '#/data', viewport: PHONE });
  const chart = chartPrefix();
  const back = studio.getByRole('button', { name: 'Back', exact: true });
  const proceed = studio.getByRole('button', { name: 'Proceed', exact: true });
  await expect.element(back).not.toBeInTheDocument();
  await proceed.click();
  await expect.poll(() => location.hash).toBe(`${chart}/visualize/chart-type`);
  await expect.element(proceed).not.toBeInTheDocument();
  await studio.getByRole('button', { name: 'Editor panel, Chart type', exact: true }).click();
  for (const hash of ORDER.slice(2)) {
    await expect.element(proceed).toBeVisible();
    await proceed.click();
    await expect.poll(() => location.hash).toBe(`${chart}${hash.slice(1)}`);
  }
  await expect.element(proceed).not.toBeInTheDocument();
  await expect.element(back).toBeVisible();
});

test('Back walks Publish, the four Visualize tabs and Data', async () => {
  const studio = await renderStudio({ hash: '#/publish' });
  const chart = chartPrefix();
  const back = studio.getByRole('button', { name: 'Back', exact: true });
  for (const hash of ORDER.slice(0, -1).reverse()) {
    await expect.element(back).toBeVisible();
    await back.click();
    await expect.poll(() => location.hash).toBe(`${chart}${hash.slice(1)}`);
  }
  await expect.element(back).not.toBeInTheDocument();
});

test('on a phone Back waits in the collapsed Publish sheet until it opens', async () => {
  const studio = await renderStudio({ hash: '#/publish', viewport: PHONE });
  const back = studio.getByRole('button', { name: 'Back', exact: true });
  await expect.element(back).not.toBeInTheDocument();
  await studio.getByRole('button', { name: 'Editor panel, Publish', exact: true }).click();
  await expect.element(back).toBeVisible();
});

test('browser Back undoes a Proceed', async () => {
  const studio = await renderStudio({ hash: '#/data' });
  const chart = chartPrefix();
  await studio.getByRole('button', { name: 'Proceed', exact: true }).click();
  await expect.poll(() => location.hash).toBe(`${chart}/visualize/chart-type`);
  history.back();
  await expect.poll(() => location.hash).toBe(`${chart}/data`);
});

test('the editor offers the current steps and tabs without the prototype chrome', async () => {
  const studio = await renderStudio();
  await expect
    .element(studio.getByRole('button', { name: 'Patterns', exact: true }))
    .not.toBeInTheDocument();
  for (const name of ['Suggest', 'Review'])
    await expect.element(studio.getByRole('tab', { name, exact: true })).not.toBeInTheDocument();
  for (const copy of [
    'Local editing. Download a project to keep your work.',
    'Every chart starts with evidence.',
    'LIVE PREVIEW',
  ])
    await expect.element(studio.getByText(copy)).not.toBeInTheDocument();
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

  await expect.element(studio.getByRole('heading', { name: 'Charts', exact: true })).toBeVisible();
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

test('Duplicate copies the displayed chart after another tab saves a newer version', async () => {
  const studio = await renderStudio({ hash: '#/data' });
  const route = parseAppRoute(location.hash);
  if (route.name !== 'chart') throw new Error('Expected a chart route.');
  const { store } = await openStore();
  const displayed = await store.get(route.id);
  if (!displayed) throw new Error('Expected the displayed chart in storage.');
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

  await expect
    .element(
      studio.getByRole('button', {
        name: `Copy of ${SAMPLE_TITLE}, document menu`,
        exact: true,
      }),
    )
    .toBeVisible();
  await expectCell(studio, 'revenue', 1, '280');
  expect(chartPrefix()).not.toBe(`#/chart/${route.id}`);
  expect(location.hash).toBe(`${chartPrefix()}/data`);
  expect(await store.list()).toHaveLength(2);
  expect(await store.get(route.id)).toEqual({ meta: otherMeta, body: otherBody });
});
