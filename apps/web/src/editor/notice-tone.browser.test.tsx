/** Refused edits warn, clear after recovery, and leave save failures alone. */
import { newProject } from '@openstudio/core/project';
import { revenueSpec } from '@openstudio/core/samples/patterns';
import { expect, onTestFinished, test, vi } from 'vitest';
import { holdAutosave } from '../test/autosave';
import { storedTitle } from '../test/chart-lock';
import { choose, columnButton, goToStep, goToTab, type Studio } from '../test/data-step';
import { captureProjectDownload, renameDocument } from '../test/document-menu';
import { editCell, expectCell } from '../test/grid';
import { openedChartId } from '../test/opened-chart-id';
import { failChartWrites } from '../test/storage';
import { renderStudio } from '../test/studio';

function notification(studio: Studio) {
  return studio.getByRole('region', { name: 'Notification', exact: true });
}

async function deleteRevenue(studio: Studio) {
  await columnButton(studio, 'revenue').click();
  await studio.getByRole('menuitem', { name: /^Delete/ }).click();
}

test('A refused edit shows a warning', async () => {
  const studio = await renderStudio({ hash: '#/data' });
  await deleteRevenue(studio);
  const warning = notification(studio).getByRole('status');
  await expect
    .element(warning.getByText('revenue is in the chart.', { exact: true }))
    .toBeVisible();
  await expect
    .element(
      warning.getByText('Take it out in Visualize before deleting or hiding it.', { exact: true }),
    )
    .toBeVisible();
  await expect.element(warning.getByRole('img', { name: 'Warning', exact: true })).toBeVisible();
  await expect.element(notification(studio).getByRole('alert')).not.toBeInTheDocument();
});

test('A column refusal survives an unrelated cell edit until dismissed', async () => {
  const studio = await renderStudio({ hash: '#/data' });
  await deleteRevenue(studio);
  await expect.element(notification(studio)).toBeVisible();
  await editCell(studio, 'revenue', 1, '123');
  await expectCell(studio, 'revenue', 1, '123');
  await expect
    .element(notification(studio))
    .toHaveTextContent(
      'revenue is in the chart.Take it out in Visualize before deleting or hiding it.',
    );
  await notification(studio).getByRole('button', { name: 'Dismiss notification' }).click();
  await expect.element(notification(studio)).not.toBeInTheDocument();
  await expect
    .element(studio.getByRole('button', { name: 'Undo', exact: true }))
    .toHaveAccessibleDescription('Edit revenue, row 1');
});

test('A refusal follows the author to Visualize until the column is replaced', async () => {
  const project = newProject({
    ...revenueSpec,
    data: revenueSpec.data.map((row, i) => ({ ...row, profit: i + 1 })),
  });
  const studio = await renderStudio({ hash: '#/data', project });
  await deleteRevenue(studio);
  await expect.element(notification(studio)).toBeVisible();
  await goToTab(studio, 'Chart type');
  await expect
    .element(notification(studio))
    .toHaveTextContent(
      'revenue is in the chart.Take it out in Visualize before deleting or hiding it.',
    );
  await choose(studio, 'Values', 'profit');
  await expect.element(notification(studio)).not.toBeInTheDocument();
  await expect
    .element(studio.getByRole('button', { name: 'Undo', exact: true }))
    .toHaveAccessibleDescription('Show profit as values');
  await goToStep(studio, 'Data');
  await deleteRevenue(studio);
  await expect.element(columnButton(studio, 'revenue')).not.toBeInTheDocument();
  await expect.element(columnButton(studio, 'profit')).toBeVisible();
});

test('A save failure stays after an edit', async () => {
  const studio = await renderStudio({ hash: '#/data' });
  const originalPut = IDBObjectStore.prototype.put;
  const put = vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (
    this: IDBObjectStore,
    value,
    key,
  ) {
    if (this.name === 'bodies') throw new Error('Storage write unavailable');
    return originalPut.call(this, value, key);
  });
  onTestFinished(() => put.mockRestore());
  await renameDocument(studio, 'Unsaved chart');
  const failure = notification(studio).getByRole('alert');
  await expect
    .element(failure.getByText('Your changes are not saved in this browser', { exact: true }))
    .toBeVisible();
  holdAutosave();
  await editCell(studio, 'revenue', 1, '123');
  await expectCell(studio, 'revenue', 1, '123');
  expect(failure.query()).not.toBeNull();
  await expect
    .element(failure.getByText('Your changes are not saved in this browser', { exact: true }))
    .toBeVisible();
  await expect
    .element(failure.getByRole('button', { name: 'Download project', exact: true }))
    .toBeVisible();
  put.mockRestore();
  await failure.getByRole('button', { name: 'Try again', exact: true }).click();
  await expect.element(failure).not.toBeInTheDocument();
  await expect
    .element(studio.getByRole('banner').getByRole('status'))
    .toMatchTextContent(/^Saved$/);
  expect(await storedTitle(openedChartId())).toBe('Unsaved chart');
});

test('An unexpected failure is a danger notice with Download project', async () => {
  const studio = await renderStudio({ hash: '#/data' });
  await studio.getByRole('button', { name: 'Row 1. Open row menu', exact: true }).click();
  const random = vi.spyOn(crypto, 'randomUUID').mockImplementation(() => {
    throw new Error('Randomness unavailable');
  });
  onTestFinished(() => random.mockRestore());
  await studio.getByRole('menuitem', { name: 'Insert row above', exact: true }).click();
  random.mockRestore();
  const failure = notification(studio).getByRole('alert');
  await expect
    .element(failure.getByText("That change didn't work.", { exact: true }))
    .toBeVisible();
  await expect
    .element(
      failure.getByText(
        'Your chart is unchanged. If it keeps failing, download the project, then reload.',
        { exact: true },
      ),
    )
    .toBeVisible();
  const files = captureProjectDownload();
  await failure.getByRole('button', { name: 'Download project', exact: true }).click();
  expect(files.map(({ name }) => name)).toEqual(['amazon-pulls-away-from-its-peers.studio.json']);
  await editCell(studio, 'revenue', 1, '123');
  await expect
    .element(failure.getByText("That change didn't work.", { exact: true }))
    .toBeVisible();
});

test('A failed project download offers Download project and View JSON', async () => {
  const studio = await renderStudio();
  const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {
    throw new Error('Download blocked');
  });
  onTestFinished(() => click.mockRestore());
  await studio
    .getByRole('banner')
    .getByRole('button', { name: /, document menu$/ })
    .click();
  await studio.getByRole('button', { name: 'Download project', exact: true }).click();
  const failure = notification(studio).getByRole('alert');
  await expect
    .element(failure.getByText("The project file couldn't be made.", { exact: true }))
    .toBeVisible();
  await expect
    .element(failure.getByText('Keep this tab open, your edits are still here.', { exact: true }))
    .toBeVisible();
  click.mockRestore();
  const files = captureProjectDownload();
  await failure.getByRole('button', { name: 'Download project', exact: true }).click();
  expect(files.map(({ name }) => name)).toEqual(['amazon-pulls-away-from-its-peers.studio.json']);
  await failure.getByRole('button', { name: 'View JSON', exact: true }).click();
  await expect
    .element(studio.getByRole('dialog', { name: 'Portable JSON document', exact: true }))
    .toBeVisible();
});

test('A storage-full notice has no dismiss button', async () => {
  const studio = await renderStudio({ hash: '#/data' });
  failChartWrites();
  await renameDocument(studio, 'Unsaved chart');
  const recovery = notification(studio).getByRole('alert');
  await expect
    .element(recovery.getByText('This browser is out of space', { exact: true }))
    .toBeVisible();
  await deleteRevenue(studio);
  const warning = notification(studio).getByRole('status');
  await expect
    .element(warning.getByText('revenue is in the chart.', { exact: true }))
    .toBeVisible();
  await expect
    .element(recovery.getByRole('button', { name: 'Dismiss notification', exact: true }))
    .not.toBeInTheDocument();
  await expect
    .element(warning.getByText('revenue is in the chart.', { exact: true }))
    .toBeVisible();
  await warning.getByRole('button', { name: 'Dismiss notification', exact: true }).click();
  await expect.element(warning).not.toBeInTheDocument();
  await expect
    .element(recovery.getByText('This browser is out of space', { exact: true }))
    .toBeVisible();
  expect(
    recovery
      .getByRole('button')
      .elements()
      .map((button) => button.getAttribute('aria-label') ?? button.textContent),
  ).toEqual(['Download project', 'Try saving again']);
});
