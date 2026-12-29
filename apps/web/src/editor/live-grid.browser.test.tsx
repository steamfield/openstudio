/** A cell draft belongs to the observation the author started editing. */
import { pastedProject } from '@openstudio/core/test/generate/projects';
import { dataTable } from '@openstudio/core/test/generate/tables-custom';
import { csvParse } from 'd3-dsv';
import { expect, test } from 'vitest';
import { cell, expectCell } from '../test/grid';
import { renderStudio } from '../test/studio';
import { outsideWrite } from './live-changes.test-support';

function transit(rows: string) {
  return pastedProject(dataTable(csvParse(`Month,Bus\n${rows}`)));
}

test('replacing the table while typing keeps the draft off the new first row', async () => {
  const studio = await renderStudio({
    store: 'local',
    hash: '#/data',
    project: transit('Jan,1200\nMay,1590'),
  });
  await cell(studio, 'Bus', 1).dblClick();
  await studio.getByRole('textbox', { name: 'Bus, row 1' }).fill('1799');
  await outsideWrite(studio, transit('May,1590\nJan,1200'));
  await expectCell(studio, 'Month', 1, 'May');
  await studio.userEvent.keyboard('{Enter}');
  await expectCell(studio, 'Bus', 1, '1590');
  await expectCell(studio, 'Bus', 2, '1200');
  await expect.element(studio.getByText(/1799/)).toBeVisible();
});
