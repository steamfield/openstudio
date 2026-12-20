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
