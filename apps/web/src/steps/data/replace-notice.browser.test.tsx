/**
 * A replace's success notice through the editor's notice row: said once, replaced by the next
 * notice, and gone when the chart is opened again. Needs 4/d's replace that drops unused columns.
 */

import type { StudioProject } from '@openstudio/core/project';
import { run } from '@openstudio/core/test/fixtures/operation-assertions';
import { pastedProject } from '@openstudio/core/test/generate/projects';
import { dataTable } from '@openstudio/core/test/generate/tables-custom';
import { expect, test } from 'vitest';
import { goToStep, importData } from '../../test/data-step';
import { notification } from '../../test/recipe-controls';
import { renderStudio } from '../../test/studio';

/** A pasted table drawn as Lines of value by year, so Note and Source are read by nothing. */
function linesWithNotes(): StudioProject {
  const table = pastedProject(
    dataTable([
      { year: '2019', value: '1', Note: 'a', Source: 'x' },
      { year: '2020', value: '2', Note: 'b', Source: 'y' },
    ]),
  );
  const assignment = { labels: ['year'], values: ['value'] };
  const charted = run(table, 'chartType.choose', { type: 'line', assignment });
  if (!charted.ok) throw new Error(charted.message);
  const titled = run(charted.project, 'document.rename', { title: 'Notes chart' });
  if (!titled.ok) throw new Error(titled.message);
  return titled.project;
}

test('a replace notice is said once: the next notice replaces it and reopening clears it', async () => {
  const studio = await renderStudio({ hash: '#/data', project: linesWithNotes() });
  const first = notification(studio).getByText('Note was not in the new data and was removed.', {
    exact: true,
  });
  const second = 'Source was not in the new data and was removed.';

  await importData(studio, 'year,value,Source\n2021,3,z', {});
  await expect.element(first).toBeVisible();
  await importData(studio, 'year,value\n2022,4', {});
  await expect.element(notification(studio).getByText(second, { exact: true })).toBeVisible();
  await expect.element(first).not.toBeInTheDocument();

  await studio.getByRole('link', { name: 'OpenStudio', exact: true }).click();
  await studio.getByRole('link', { name: 'Notes chart', exact: true }).click();
  await goToStep(studio, 'Data');
  await expect
    .element(studio.getByRole('button', { name: 'Import data', exact: true }))
    .toBeVisible();
  await expect.element(studio.getByText(second, { exact: true })).not.toBeInTheDocument();
});
