import { expect, test } from 'vitest';
import { paste } from '../../test/clipboard';
import { DATASET, QUESTION } from '../../test/find-data';
import { discoverResponse, FAIR_MARKET_RENTS, stubOpenData } from '../../test/opendata';
import { renderStudio } from '../../test/studio';

async function waitingChart(name = DATASET.name) {
  stubOpenData({ '/v1/discover/batch': () => discoverResponse([{ ...FAIR_MARKET_RENTS, name }]) });
  const studio = await renderStudio({ hash: '#/new/find' });
  await studio.getByRole('textbox', { name: 'Search public data', exact: true }).fill(QUESTION);
  await studio.getByRole('button', { name: 'Search', exact: true }).click();
  await studio.getByRole('button', { name: 'Use this dataset', exact: true }).click();
  await expect
    .element(studio.getByRole('heading', { name: `Waiting for data from ${name}`, exact: true }))
    .toBeVisible();
  return studio;
}

type Studio = Awaited<ReturnType<typeof waitingChart>>;
function controls(studio: Studio) {
  const data = studio.getByRole('region', { name: 'Data', exact: true });
  const aside = data.getByRole('complementary', { name: 'Recipe and samples' });
  return [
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
  await expect
    .element(
      studio.getByRole('heading', { name: `Waiting for data from ${DATASET.name}`, exact: true }),
    )
    .not.toBeInTheDocument();
}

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

test('waiting controls return after choosing a sample', async () => {
  const studio = await waitingChart();
  await studio.getByRole('button', { name: 'A clear comparison', exact: true }).click();
  await studio.getByRole('link', { name: 'Data', exact: true }).click();
  await full(studio);
});

test('waiting controls return after importing a file', async () => {
  const studio = await waitingChart();
  await studio.getByRole('button', { name: 'Import data', exact: true }).click();
  const dialog = studio.getByRole('dialog', { name: 'Start with your data' });
  const transfer = new DataTransfer();
  transfer.items.add(
    new File(['City,Population\nChicago,2700000\nIowa,100'], 'cities.csv', { type: 'text/csv' }),
  );
  const chooser = await dialog
    .getByRole('button', { name: 'Choose a local file', exact: true })
    .findElement();
  chooser.dispatchEvent(
    new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: transfer }),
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
