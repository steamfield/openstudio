import { serializeProject } from '@openstudio/core/project';
import { brokenFilterChart } from '@openstudio/core/test/fixtures/broken-recipe';
import { chartFixture } from '@openstudio/library/test/chart-fixtures';
import { expect, test } from 'vitest';
import { accountsServer } from '../../test/local-server';
import { renderStudio } from '../../test/studio';

test('a member publishes a saved chart and can open the public link', async () => {
  const server = await accountsServer({ as: 'member' });
  const saved = await server.request('/charts/rents', {
    method: 'PUT',
    headers: { 'Content-Type': 'text/plain', 'If-None-Match': '*' },
    body: chartFixture('rents', { title: 'Household rents' }).body,
  });
  expect(saved.status).toBe(200);
  const studio = await renderStudio({ hash: '#/chart/rents/publish' });
  const publish = studio.getByRole('button', { name: 'Publish chart', exact: true });
  await publish.click();
  await expect
    .element(studio.getByRole('button', { name: 'Republish', exact: true }))
    .toBeVisible();
  const state = await (await server.request('/charts/rents/publish')).json();
  expect(state).toMatchObject({
    published: true,
    version: 1,
    title: 'Household rents',
    publisher: 'Bea',
  });
  await expect
    .element(studio.getByRole('link', { name: 'View published chart' }))
    .toHaveAttribute('href', state.url);
});

test('a broken recipe blocks hosted publication until repaired', async () => {
  const server = await accountsServer({ as: 'member' });
  const saved = await server.request('/charts/sales', {
    method: 'PUT',
    headers: { 'Content-Type': 'text/plain', 'If-None-Match': '*' },
    body: serializeProject(brokenFilterChart()),
  });
  expect(saved.status).toBe(200);
  const studio = await renderStudio({ hash: '#/chart/sales/publish' });
  const publish = studio.getByRole('button', { name: 'Publish chart', exact: true });
  await expect.element(publish).toBeDisabled();
  await expect
    .element(
      studio
        .getByRole('complementary', { name: 'Publish' })
        .getByText(
          'Showing previous data. Filter needs Region. Repair the recipe before using these rows.',
          { exact: true },
        ),
    )
    .toBeVisible();
  await studio.getByRole('button', { name: 'Review filter' }).click();
  await studio.getByRole('button', { name: 'Remove “Filtered: Region = West”' }).click();
  await studio.getByRole('link', { name: /^Publish/ }).click();
  await expect.element(publish).toBeEnabled();
});
