import { pendingTableProject } from '@openstudio/core/new-chart';
import { expect, test } from 'vitest';
import { editorOver } from '../../charts/geography-editor.test-support';
import { downloadData } from '../../editor/commands/downloads';
import { paste } from '../../test/clipboard';
import { stepLink } from '../../test/fixtures/editor-controls';
import { renderStudio } from '../../test/studio';

test('a direct CSV command refuses an unfinished table even without its Publish controls', () => {
  const { deps } = editorOver(pendingTableProject('Rent by state'));
  expect(downloadData(deps)).toEqual({
    tone: 'warning',
    message: 'Waiting for data. Go to the Data step to continue setup or import a table.',
  });
});

test('Publish sends a waiting draft to Data and enables reader files after a paste', async () => {
  const studio = await renderStudio({
    hash: '#/publish',
    project: pendingTableProject('Rent by state'),
  });
  const waiting = studio.getByRole('heading', { name: 'Waiting for data', exact: true });
  await expect.element(waiting).toBeVisible();
  await studio.getByRole('button', { name: 'Go to Checks', exact: true }).click();
  await expect
    .element(
      studio.getByText('Add data before checking or publishing this chart.', { exact: true }),
    )
    .toBeVisible();
  await expect
    .element(studio.getByText('Showing previous data', { exact: true }))
    .not.toBeInTheDocument();
  const evidence = studio.getByRole('region', { name: 'Observation details' });
  const replay = studio.getByRole('button', { name: 'Replay', exact: true });
  await expect.element(evidence).not.toBeInTheDocument();
  await expect.element(replay).not.toBeInTheDocument();
  await studio.getByRole('button', { name: 'Go to Embed', exact: true }).click();
  const actions = ['Export image', 'Download embed', 'Test locally'].map((name) =>
    studio.getByRole('button', { name, exact: true }),
  );
  for (const action of actions) await expect.element(action).toBeDisabled();
  await studio.getByRole('button', { name: 'Go to Data', exact: true }).click();
  await expect
    .element(studio.getByRole('button', { name: 'Import data', exact: true }))
    .toBeVisible();
  await paste(document.body, 'State,Rent\nIllinois,1200\nIowa,900');
  await studio
    .getByRole('dialog', { name: 'Start with your data' })
    .getByRole('button', { name: 'Replace data', exact: true })
    .click();
  await expect.element(studio.getByRole('grid', { name: 'Data editor' })).toBeVisible();
  await stepLink(studio, /^Publish/).click();
  await studio.getByRole('button', { name: 'Go to Embed', exact: true }).click();
  await expect.element(waiting).not.toBeInTheDocument();
  for (const action of actions) await expect.element(action).toBeEnabled();
  await expect.element(evidence).toBeVisible();
  await expect.element(replay).toBeVisible();
});
