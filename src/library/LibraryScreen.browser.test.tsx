import { expect, test } from 'vitest';
import {
  captureProjectDownload,
  renameDocument,
  SAMPLE_TITLE,
} from '../editor/document-menu.browser';
import { titledChart } from '../test/chart-fixtures';
import { seedDamagedChart } from '../test/storage';
import { renderStudio } from '../test/studio';

type Studio = Awaited<ReturnType<typeof renderStudio>>;
const heading = { name: 'Charts', exact: true };

function chart(studio: Studio, title: string) {
  return studio.getByRole('link', { name: title, exact: true });
}

async function rowAction(studio: Studio, title: string, action: string) {
  await studio.getByRole('button', { name: `Actions for ${title}`, exact: true }).click();
  await studio.getByRole('menuitem', { name: action, exact: true }).click();
}

test('search narrows six charts to the one matching title', async () => {
  const titles = [
    'Annual Revenue',
    'Home Prices',
    'Monthly Rainfall',
    'Council votes',
    'Regional Sales',
  ];
  const studio = await renderStudio({ hash: '#/', charts: titles.map(titledChart) });
  await expect.element(studio.getByText('6 charts', { exact: true })).toBeVisible();
  for (const title of [SAMPLE_TITLE, ...titles])
    await expect.element(chart(studio, title)).toBeVisible();
  await studio.getByRole('textbox', { name: 'Search by title', exact: true }).fill('  rAINfALL ');
  await expect.element(studio.getByText('1 chart', { exact: true })).toBeVisible();
  await expect.element(chart(studio, 'Monthly Rainfall')).toBeVisible();
  for (const title of [SAMPLE_TITLE, ...titles.filter((value) => value !== 'Monthly Rainfall')]) {
    await expect.element(chart(studio, title)).not.toBeInTheDocument();
  }
});

test('Duplicate opens the copy and editing it leaves the original intact', async () => {
  const studio = await renderStudio({ hash: '#/' });
  const copy = `Copy of ${SAMPLE_TITLE}`;
  await rowAction(studio, SAMPLE_TITLE, 'Duplicate');
  await expect
    .element(studio.getByRole('button', { name: `${copy}, document menu` }))
    .toBeVisible();
  await renameDocument(studio, 'Edited copy');
  await expect
    .element(studio.getByRole('banner').getByRole('status'))
    .toMatchTextContent(/^Saved$/);

  location.hash = '#/';
  await expect.element(chart(studio, 'Edited copy')).toBeVisible();
  await expect.element(chart(studio, copy)).not.toBeInTheDocument();
  await chart(studio, SAMPLE_TITLE).click();
  const preview = studio.getByRole('region', { name: 'Chart preview' });
  await expect.element(preview.getByText(SAMPLE_TITLE, { exact: true })).toBeVisible();
  await expect.element(preview.getByText('Edited copy', { exact: true })).not.toBeInTheDocument();
});

test('Rename updates the title in the chart row and in the editor', async () => {
  const studio = await renderStudio({ hash: '#/' });
  await rowAction(studio, SAMPLE_TITLE, 'Rename');
  const dialog = studio.getByRole('dialog', { name: /Rename/ });
  const title = dialog.getByRole('textbox');
  await expect.element(title).toHaveValue(SAMPLE_TITLE);
  await title.fill('Revenue by company');
  await dialog.getByRole('button', { name: 'Rename', exact: true }).click();
  await expect.element(chart(studio, SAMPLE_TITLE)).not.toBeInTheDocument();
  await chart(studio, 'Revenue by company').click();
  await expect
    .element(studio.getByRole('button', { name: 'Revenue by company, document menu' }))
    .toBeVisible();
});

test('Delete hides a chart and Undo restores it', async () => {
  const studio = await renderStudio({ hash: '#/' });
  await expect.element(chart(studio, SAMPLE_TITLE)).toBeVisible();
  await rowAction(studio, SAMPLE_TITLE, 'Delete chart');
  await expect.element(chart(studio, SAMPLE_TITLE)).not.toBeInTheDocument();
  await expect.element(studio.getByText(`Deleted ${SAMPLE_TITLE}.`, { exact: true })).toBeVisible();
  await studio.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect.element(chart(studio, SAMPLE_TITLE)).toBeVisible();
  await expect
    .element(studio.getByRole('button', { name: 'Undo', exact: true }))
    .not.toBeInTheDocument();
});

test('a damaged row explains the problem and downloads the original text', async () => {
  const studio = await renderStudio();
  const raw = '  { unreadable original draft\n';
  await seedDamagedChart(raw);
  location.hash = '#/';
  await expect.element(studio.getByText('Damaged chart', { exact: true })).toBeVisible();
  await expect
    .element(
      studio.getByText("This chart's file is damaged and cannot be opened here.", { exact: true }),
    )
    .toBeVisible();
  await expect.element(chart(studio, 'Damaged chart')).not.toBeInTheDocument();
  const downloads = captureProjectDownload();
  await studio.getByRole('button', { name: 'Download raw file', exact: true }).click();
  await expect.poll(() => downloads.length).toBe(1);
  expect(await downloads[0].text).toBe(raw);
});

test('an unknown chart id returns to the library with an explanation', async () => {
  const studio = await renderStudio({ hash: '#/chart/unknown/data' });
  await expect.element(studio.getByRole('heading', heading)).toBeVisible();
  await expect
    .element(studio.getByText('That chart is not in this browser.', { exact: true }))
    .toBeVisible();
  await expect.element(chart(studio, SAMPLE_TITLE)).toBeVisible();
  await expect.poll(() => location.hash).toBe('#/');
});

test('New chart opens the new-chart screen', async () => {
  const studio = await renderStudio({ hash: '#/' });
  await studio.getByRole('link', { name: 'New chart', exact: true }).click();
  await expect.poll(() => location.hash).toBe('#/new');
  await expect
    .element(studio.getByRole('heading', { name: 'Paste a table or drop a file', exact: true }))
    .toBeVisible();
  await expect
    .element(studio.getByRole('textbox', { name: 'Or paste data', exact: true }))
    .toBeVisible();
});
