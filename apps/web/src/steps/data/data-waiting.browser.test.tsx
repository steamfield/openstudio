import { newProject, serializeProject } from '@openstudio/core/project';
import { revenueSpec } from '@openstudio/core/samples/patterns';
import { beforeAll, beforeEach, expect, test } from 'vitest';
import { parseAppRoute } from '../../app/routes';
import { openStore } from '../../store/open-store';
import { WARM_ASSISTANT_TIMEOUT, warmAssistantPanel } from '../../test/assistant';
import { holdChartLock } from '../../test/chart-lock';
import { paste } from '../../test/clipboard';
import { renameDocument } from '../../test/document-menu';
import { drag, fileTransfer } from '../../test/drag';
import { DATASET, findDataKeys, QUESTION } from '../../test/find-data';
import { discoverResponse, FAIR_MARKET_RENTS, stubOpenData } from '../../test/opendata';
import { renderStudio } from '../../test/studio';

beforeAll(warmAssistantPanel, WARM_ASSISTANT_TIMEOUT);
beforeEach(() => findDataKeys({ openData: false, model: false }));

async function waitingChart(name = DATASET.name, local = false) {
  stubOpenData({ '/v1/discover/batch': () => discoverResponse([{ ...FAIR_MARKET_RENTS, name }]) });
  const studio = await renderStudio({ hash: '#/new/find', ...(local ? { store: 'local' } : {}) });
  await studio.getByRole('textbox', { name: 'Search public data', exact: true }).fill(QUESTION);
  await studio.getByRole('button', { name: 'Search', exact: true }).click();
  await studio.getByRole('button', { name: 'Use this dataset', exact: true }).click();
  await expect
    .element(studio.getByRole('heading', { name: `Waiting for data from ${name}`, exact: true }))
    .toBeVisible();
  const panel = studio.getByRole('region', { name: 'Assistant', exact: true });
  await expect.element(panel.getByRole('region', { name: 'Find data steps' })).toBeVisible();
  await expect
    .element(panel.getByRole('button', { name: 'Connect OpenData', exact: true }))
    .toBeVisible();
  return studio;
}

type Studio = Awaited<ReturnType<typeof waitingChart>>;
function controls(studio: Studio) {
  const data = studio.getByRole('region', { name: 'Data', exact: true });
  const aside = data.getByRole('complementary', { name: 'Recipe and samples' });
  return [
    data.getByRole('button', { name: 'Undo', exact: true }),
    data.getByText(/\d+ rows, \d+ columns/),
    data.getByRole('radiogroup', { name: 'Data view' }),
    data.getByRole('button', { name: 'Download', exact: true }),
    data.getByText('First row is header', { exact: true }),
    data.getByRole('button', { name: 'Filter rows', exact: true }),
    aside.getByRole('button', { name: /Recipe/ }),
    aside.getByRole('button', { name: 'Apply preparation', exact: true }),
    aside.getByRole('button', { name: 'Proceed', exact: true }),
  ];
}
async function full(studio: Studio) {
  for (const control of controls(studio)) await expect.element(control).toBeVisible();
  await expect.element(studio.getByRole('grid', { name: 'Data editor' })).toBeVisible();
  await expect
    .element(
      studio.getByRole('heading', { name: `Waiting for data from ${DATASET.name}`, exact: true }),
    )
    .not.toBeInTheDocument();
  const panel = studio.getByRole('region', { name: 'Assistant', exact: true });
  await expect
    .element(panel.getByRole('heading', { name: 'Connect a provider', exact: true }))
    .toBeVisible();
  await expect
    .element(panel.getByRole('button', { name: 'Sign in with OpenRouter', exact: true }))
    .toBeVisible();
  await expect
    .element(panel.getByRole('region', { name: 'Find data steps' }))
    .not.toBeInTheDocument();
  await expect
    .element(panel.getByRole('button', { name: 'Connect OpenData', exact: true }))
    .not.toBeInTheDocument();
}

test('a chart created from pasted data opens ordinary assistant setup', async () => {
  const studio = await renderStudio({ hash: '#/new' });
  await studio
    .getByRole('textbox', { name: 'Your data', exact: true })
    .fill('City,Population\nChicago,2700000\nIowa,100');
  await studio.getByRole('button', { name: 'Create chart', exact: true }).click();
  await studio.getByRole('button', { name: 'Assistant', exact: true }).click();
  await full(studio);
});

test('waiting controls return after pasting data', async () => {
  const studio = await waitingChart();
  const data = studio.getByRole('region', { name: 'Data', exact: true });
  await expect
    .element(data.getByRole('button', { name: 'Import data', exact: true }))
    .toBeVisible();
  await expect.element(data.getByRole('button', { name: 'Samples', exact: true })).toBeVisible();
  await expect
    .element(
      data.getByText(
        'Describe the data you need in the assistant panel. When you use its data plan, the rows appear here. To use your own data instead, paste a table or choose Import data.',
        { exact: true },
      ),
    )
    .toBeVisible();
  for (const control of controls(studio)) await expect.element(control).not.toBeInTheDocument();
  await paste(document.body, 'City,Population\nChicago,2700000\nIowa,100');
  await studio
    .getByRole('dialog', { name: 'Start with your data' })
    .getByRole('button', { name: 'Preview your data' })
    .click();
  await full(studio);
});

test('undo remains available after renaming a waiting chart', async () => {
  const studio = await waitingChart();
  await renameDocument(studio, 'Waiting chart renamed');
  const data = studio.getByRole('region', { name: 'Data', exact: true });
  await expect.element(data.getByRole('button', { name: 'Undo', exact: true })).toBeEnabled();
  await expect
    .element(data.getByRole('heading', { name: `Waiting for data from ${DATASET.name}` }))
    .toBeVisible();
});

test('a viewer shows the full Data step when the owner saves source columns', async () => {
  const studio = await waitingChart(DATASET.name, true);
  const route = parseAppRoute(location.hash);
  if (route.name !== 'chart') throw new Error('Expected a chart');
  await holdChartLock(route.id, true);
  await expect
    .element(studio.getByRole('button', { name: 'Take over', exact: true }))
    .toBeVisible();
  const { store } = await openStore();
  const record = await store.get(route.id);
  if (!record) throw new Error('Expected the saved chart');
  const populated = { ...newProject(structuredClone(revenueSpec)), id: route.id };
  await store.put(
    { meta: record.meta, body: serializeProject(populated) },
    { expectedRevision: record.meta.revision },
  );
  await full(studio);
});

test('waiting controls return after choosing a sample', async () => {
  const studio = await waitingChart();
  await studio.getByRole('button', { name: 'A clear comparison', exact: true }).click();
  await studio.getByRole('link', { name: 'Data', exact: true }).click();
  await studio.getByRole('button', { name: 'Assistant', exact: true }).click();
  await full(studio);
});

test('waiting controls return after importing a file', async () => {
  const studio = await waitingChart();
  await studio.getByRole('button', { name: 'Import data', exact: true }).click();
  const dialog = studio.getByRole('dialog', { name: 'Start with your data' });
  await dialog
    .getByRole('button', { name: 'Start a new chart Import action', exact: true })
    .click();
  await studio.getByRole('option', { name: 'Replace data · keep this design' }).click();
  await drag(
    dialog.getByRole('button', { name: 'Choose a local file', exact: true }),
    'drop',
    fileTransfer(
      new File(['City,Population\nChicago,2700000\nIowa,100'], 'cities.csv', { type: 'text/csv' }),
    ),
  );
  await dialog.getByRole('button', { name: 'Preview your data' }).click();
  await full(studio);
});

test('long dataset names truncate with their full heading available', async () => {
  const name = 'A long dataset name '.repeat(20).trim();
  const studio = await waitingChart(name);
  const heading = studio.getByRole('heading', {
    name: `Waiting for data from ${name}`,
    exact: true,
  });
  await expect.element(heading).toHaveAttribute('title', `Waiting for data from ${name}`);
  const element = heading.element();
  expect(getComputedStyle(element).textOverflow).toBe('ellipsis');
  expect(element.scrollWidth).toBeGreaterThan(element.clientWidth);
});
