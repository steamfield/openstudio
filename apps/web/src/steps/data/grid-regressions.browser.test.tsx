/** Regressions for the Data grid's lane: the chart catches up with edits made while the canvas is hidden. */

import { importDelimited } from '@openstudio/core/document';
import { tableProject } from '@openstudio/core/new-chart';
import { expect, test } from 'vitest';
import { goToStep, preview, type Studio } from '../../test/data-step';
import { editCell } from '../../test/grid';
import { renderStudio } from '../../test/studio';

const OBSERVATIONS = 'country,value\nJapan,84.7\nBrazil,75.8';

function previewCell(studio: Studio, text: string) {
  return preview(studio).getByRole('gridcell', { name: text, exact: true });
}

test('a chart opened on the Data step shows each edit made there once Visualize is shown', async () => {
  const project = tableProject(importDelimited(OBSERVATIONS));
  const studio = await renderStudio({ hash: '#/data', project });
  await editCell(studio, 'value', 1, '90.5');
  await goToStep(studio, 'Visualize');
  await expect.element(previewCell(studio, '90.50')).toBeVisible();

  await goToStep(studio, 'Data');
  await editCell(studio, 'value', 1, '91.5');
  await goToStep(studio, 'Visualize');
  await expect.element(previewCell(studio, '91.50')).toBeVisible();
  await expect.element(previewCell(studio, '90.50')).not.toBeInTheDocument();
});
