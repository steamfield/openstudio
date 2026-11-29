/** Pasting on the Data step: outside a cell it opens the import to replace the data, inside a cell it stays there. */

import { expect, test } from 'vitest';
import { newProject } from '../../core/project';
import { openStore } from '../../store/open-store';
import { holdChartLock } from '../../test/chart-lock';
import { paste } from '../../test/clipboard';
import { downloadProject, goToStep, type Studio, select } from '../../test/data-step';
import { SAMPLE_TITLE } from '../../test/document-menu';
import { renderStudio } from '../../test/studio';

const PASTED = 'region,value\nNorth,5\nSouth,7';

function importDialog(studio: Studio) {
  return studio.getByRole('dialog', { name: 'Start with your data' });
}

function revenueCell(studio: Studio) {
  return studio
    .getByRole('region', { name: 'Data editor' })
    .getByRole('textbox', { name: 'revenue, row 1', exact: true });
}

test('a paste outside a cell opens the import in replace mode with the text filled in', async () => {
  const studio = await renderStudio({ hash: '#/data' });
  await expect.element(revenueCell(studio)).toHaveValue('280');
  await paste(document.body, PASTED);
  const dialog = importDialog(studio);
  await expect
    .element(dialog.getByRole('textbox', { name: 'Or paste data', exact: true }))
    .toHaveValue(PASTED);
  await expect
    .element(select(dialog, 'Import action'))
    .toHaveTextContent('Replace data · keep this design');
});

test('a paste into a cell editor goes into the cell and opens no dialog', async () => {
  const studio = await renderStudio({ hash: '#/data' });
  const cell = revenueCell(studio);
  await cell.fill('');
  await paste(await cell.findElement(), '300');
  await expect.element(cell).toHaveValue('300');
  await expect.element(importDialog(studio)).not.toBeInTheDocument();
});

test('a chart open read-only in another tab ignores a paste on the Data step', async () => {
  const studio = await renderStudio({ hash: '#/' });
  const { store } = await openStore();
  const [chart] = await store.list();
  if (!chart) throw new Error('Expected the seeded chart in the library.');
  await holdChartLock(chart.id);
  await studio.getByRole('link', { name: SAMPLE_TITLE, exact: true }).click();
  await expect
    .element(studio.getByText('This chart is open in another tab.', { exact: true }))
    .toBeVisible();
  await studio.getByRole('link', { name: 'Data', exact: true }).click();
  await expect
    .element(studio.getByRole('region', { name: 'Data', exact: true, includeHidden: true }))
    .toBeInTheDocument();

  await paste(document.body, PASTED);
  await expect.element(importDialog(studio)).not.toBeInTheDocument();
  expect((await store.get(chart.id))?.meta.revision).toBe(chart.revision);
});

test('a pasted replacement keeps a numeric Year a number on a quantitative axis', async () => {
  // A scatter, since OpenChart refuses a quantitative x on a line chart.
  const scatter = newProject({
    mark: 'point',
    data: [
      { Year: 2020, value: 1 },
      { Year: 2021, value: 2 },
    ],
    encoding: {
      x: { field: 'Year', type: 'quantitative' },
      y: { field: 'value', type: 'quantitative' },
    },
  });
  const studio = await renderStudio({ hash: '#/data', project: scatter });
  await goToStep(studio, 'Data');
  await paste(document.body, 'Year,value\n2023,5\n2024,6');
  const dialog = importDialog(studio);
  await dialog.getByRole('button', { name: 'Preview your data' }).click();
  await expect.element(dialog).not.toBeInTheDocument();
  const project = await downloadProject(studio);
  expect(
    project.source.map(({ Year, value }: Record<string, unknown>) => ({ Year, value })),
  ).toEqual([
    { Year: 2023, value: 5 },
    { Year: 2024, value: 6 },
  ]);
  expect(project.sourceFields.Year).toEqual({ type: 'number' });
});
