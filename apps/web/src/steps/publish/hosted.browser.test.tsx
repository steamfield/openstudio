import { serializeProject } from '@openstudio/core/project';
import { brokenFilterChart } from '@openstudio/core/test/fixtures/broken-recipe';
import { chartFixture } from '@openstudio/library/test/chart-fixtures';
import { expect, test } from 'vitest';
import { accountsServer } from '../../test/local-server';
import { renderStudio } from '../../test/studio';
import { symbolMapFrom } from '../visualize/refine/map/fixtures/symbol-map-project';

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

test('hosted publication warns about hidden city names before the author includes them', async () => {
  const server = await accountsServer({ as: 'member' });
  const project = await symbolMapFrom(
    'City,Lat,Lon,Visits\nAustin,30.27,-97.74,120\nColumbus,39.96,-83,80\nAtlanta,33.75,-84.39,95',
  );
  const saved = await server.request('/charts/cities', {
    method: 'PUT',
    headers: { 'Content-Type': 'text/plain', 'If-None-Match': '*' },
    body: serializeProject(project),
  });
  expect(saved.status).toBe(200);
  const studio = await renderStudio({ hash: '#/chart/cities/publish' });
  const publish = studio.getByRole('button', { name: 'Publish chart', exact: true });
  await expect.element(publish).toBeEnabled();
  const warning = studio.getByText('Readers won’t see the symbol names in the City column.', {
    exact: true,
  });
  await expect.element(warning).toBeVisible();
  await studio.getByRole('button', { name: 'Include symbol names' }).click();
  await expect.element(warning).not.toBeInTheDocument();
  await publish.click();
  await expect
    .element(studio.getByRole('button', { name: 'Republish', exact: true }))
    .toBeVisible();
  const stored = await server.request('/charts/cities');
  expect(JSON.parse((await stored.json()).body).published.columns).toEqual([
    'Lat',
    'Lon',
    'Visits',
    'City',
  ]);
});
