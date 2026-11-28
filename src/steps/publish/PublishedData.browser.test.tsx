import { exportCSV } from '@opendata-ai/openchart-vanilla';
import { expect, test } from 'vitest';
import { filteredPublication } from '../../__tests__/fixtures/phase-3-projects';
import { shippedData } from '../../core/shipped-data';
import { captureProjectDownload } from '../../editor/document-menu.browser';
import { renderStudio } from '../../test/studio';

test('Checks says exactly which columns and filtered rows leave with the chart', async () => {
  const studio = await renderStudio({ hash: '#/publish', project: filteredPublication() });
  const checks = studio.getByRole('region', { name: 'Checks', exact: true });
  const sentence = checks.getByText(
    'What leaves with the chart: the Year and Rate columns, 2 rows. The Region and Note columns stay in this project.',
    { exact: true },
  );
  await expect.element(sentence).toBeVisible();
});

test('Export CSV downloads exactly the rows and columns that ship', async () => {
  const project = filteredPublication();
  const studio = await renderStudio({ hash: '#/publish', project });
  const csv = studio.getByRole('radio', { name: 'CSV', exact: true });
  (await csv.findElement()).focus();
  await studio.userEvent.keyboard(' ');
  await expect.element(csv).toBeChecked();

  const files = captureProjectDownload();
  await studio
    .getByRole('group', { name: 'Export', exact: true })
    .getByRole('button', { name: 'Export', exact: true })
    .click();
  await expect.poll(() => files.map(({ name }) => name)).toEqual(['openchart.csv']);
  const contents = await files[0].text;
  expect(contents).toBe(
    exportCSV([
      { Year: '2023', Rate: 0.2 },
      { Year: '2025', Rate: 0.3 },
    ]),
  );
  expect(contents).toBe(exportCSV(shippedData(project).rows));
});
