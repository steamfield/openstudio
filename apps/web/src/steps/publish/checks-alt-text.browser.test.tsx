/** Automatic alt text is advice, separate from failed checks. */

import { newProject } from '@openstudio/core/project';
import { ratesTable } from '@openstudio/core/test/fixtures/phase-3-projects';
import { expect, test } from 'vitest';
import { renderStudio } from '../../test/studio';
import { goToStep } from '../../test/visualize-step';

const message = 'Alt text is automatic. Write one in Annotate.';
test('automatic alt text offers Annotate without adding an open check', async () => {
  const studio = await renderStudio({ hash: '#/publish' });
  await studio.getByRole('button', { name: 'Go to Checks', exact: true }).click();
  const checks = studio.getByRole('region', { name: 'Checks', exact: true });
  await expect.element(checks.getByText(message, { exact: true })).toBeVisible();
  const row = checks.getByRole('listitem').filter({ hasText: message });
  await expect.element(row.getByText('Advice', { exact: true })).toBeVisible();
  await expect.element(checks.getByText('0 open', { exact: true })).toBeVisible();
  await row.getByRole('button', { name: 'Open Annotate', exact: true }).click();
  await expect
    .element(studio.getByRole('tab', { name: 'Annotate', exact: true }))
    .toHaveAttribute('aria-selected', 'true');
  expect(location.hash).toMatch(/\/visualize\/annotate$/);
  await studio.getByRole('textbox', { name: 'Alt text', exact: true }).fill('Sales over time');
  await studio.userEvent.tab();
  await goToStep(studio, 'Publish');
  await studio.getByRole('button', { name: 'Go to Checks', exact: true }).click();
  await expect.element(checks.getByText(message, { exact: true })).not.toBeInTheDocument();
  await expect.element(checks.getByText('0 open', { exact: true })).toBeVisible();
});
test('tables never show automatic alt text advice', async () => {
  const studio = await renderStudio({ hash: '#/publish', project: newProject(ratesTable) });
  await studio.getByRole('button', { name: 'Go to Checks', exact: true }).click();
  await expect
    .element(
      studio
        .getByRole('region', { name: 'Checks', exact: true })
        .getByText('0 open', { exact: true }),
    )
    .toBeVisible();
  await expect.element(studio.getByText(message, { exact: true })).not.toBeInTheDocument();
});
