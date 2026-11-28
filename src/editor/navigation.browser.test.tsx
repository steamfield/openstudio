/** Browser navigation across the library and the editor steps. */

import { expect, test } from 'vitest';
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
const LAYOUTS = [
  { name: 'desktop', viewport: undefined },
  { name: 'phone', viewport: { width: 390, height: 844 } },
];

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

test.each(LAYOUTS)('Proceed walks Data, the four Visualize tabs and Publish on $name', async ({
  viewport,
}) => {
  const studio = await renderStudio({ hash: '#/data', viewport });
  const chart = chartPrefix();
  const back = studio.getByRole('button', { name: 'Back', exact: true });
  const proceed = studio.getByRole('button', { name: 'Proceed', exact: true });
  await expect.element(back).not.toBeInTheDocument();
  await proceed.click();
  await expect.poll(() => location.hash).toBe(`${chart}/visualize/chart-type`);
  if (viewport) {
    await expect.element(proceed).not.toBeInTheDocument();
    await studio.getByRole('button', { name: 'Editor panel, Chart type', exact: true }).click();
  }
  for (const hash of ORDER.slice(2)) {
    await expect.element(proceed).toBeVisible();
    await proceed.click();
    await expect.poll(() => location.hash).toBe(`${chart}${hash.slice(1)}`);
  }
  await expect.element(proceed).not.toBeInTheDocument();
  await expect.element(back).toBeVisible();
});

test.each(LAYOUTS)('Back walks Publish, the four Visualize tabs and Data on $name', async ({
  viewport,
}) => {
  const studio = await renderStudio({ hash: '#/publish', viewport });
  const chart = chartPrefix();
  const back = studio.getByRole('button', { name: 'Back', exact: true });
  if (viewport) {
    await expect.element(back).not.toBeInTheDocument();
    await studio.getByRole('button', { name: 'Editor panel, Publish', exact: true }).click();
  }
  for (const hash of ORDER.slice(0, -1).reverse()) {
    await expect.element(back).toBeVisible();
    await back.click();
    await expect.poll(() => location.hash).toBe(`${chart}${hash.slice(1)}`);
  }
  await expect.element(back).not.toBeInTheDocument();
});

test('browser Back undoes a Proceed', async () => {
  const studio = await renderStudio({ hash: '#/data' });
  const chart = chartPrefix();
  const historyLength = history.length;
  await studio.getByRole('button', { name: 'Proceed', exact: true }).click();
  await expect.poll(() => location.hash).toBe(`${chart}/visualize/chart-type`);
  expect(history.length).toBeGreaterThan(historyLength);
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
