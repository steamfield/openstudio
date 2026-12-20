/** Setup the hosted Publish card's tests share: a saved chart on a real accounts server. */

import type { PublishStatus } from '@openstudio/library/publishing';
import { chartFixture } from '@openstudio/library/test/chart-fixtures';
import { expect } from 'vitest';
import { accountsServer } from '../../test/local-server';
import { renderStudio } from '../../test/studio';

type Server = Awaited<ReturnType<typeof accountsServer>>;
type Studio = Awaited<ReturnType<typeof renderStudio>>;

/** Saves `id` as the signed-in member, as the library's New chart would. */
export async function saveChart(server: Server, id: string, title: string): Promise<void> {
  const saved = await server.request(`/charts/${id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'text/plain', 'If-None-Match': '*' },
    body: chartFixture(id, { title }).body,
  });
  expect(saved.status).toBe(200);
}

/** Bea's saved "Household rents" chart, open on the Publish step. */
export async function openRentsPublish(options: { before?(server: Server): Promise<void> } = {}) {
  const server = await accountsServer({ as: 'member' });
  await saveChart(server, 'rents', 'Household rents');
  await options.before?.(server);
  const studio = await renderStudio({ hash: '#/chart/rents/publish' });
  return { server, studio };
}

/** What the server reports for a chart's publication. */
export async function serverPublication(server: Server, id = 'rents'): Promise<PublishStatus> {
  const answer = await server.request(`/charts/${id}/publish`);
  expect(answer.status).toBe(200);
  return (await answer.json()) as PublishStatus;
}

/** Publishes `id` at `revision` the way another tab or colleague would. */
export async function publishElsewhere(
  server: Server,
  id: string,
  revision: number,
  expectedVersion: number,
): Promise<void> {
  const answer = await server.request(`/charts/${id}/publish`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'If-Match': `"${revision}"` },
    body: JSON.stringify({ expectedVersion, noindex: false }),
  });
  expect(answer.status).toBe(200);
}

/** The card's main button before the chart's first publication. */
export function publishButton(studio: Studio) {
  return studio.getByRole('button', { name: 'Publish chart', exact: true });
}

/** The card's main button once the chart is published. */
export function republishButton(studio: Studio) {
  return studio.getByRole('button', { name: 'Republish', exact: true });
}

/** Publishes from the card and waits for the card to show the live version. */
export async function publishFromCard(studio: Studio): Promise<void> {
  await publishButton(studio).click();
  await expect.element(republishButton(studio)).toBeVisible();
}
