/** Saves and publishes real fixture charts through the accounts server's own routes. */
import { chartFixture } from '@openstudio/library/test/chart-fixtures';
import { expect } from 'vitest';

/** A signed-in client: the test's own member through `server`, or another through `server.as`. */
export type Client = {
  request(path: string, init?: RequestInit): Promise<Response | { status: number; body: unknown }>;
};

async function answer(client: Client, path: string, init: RequestInit) {
  const reply = await client.request(path, init);
  if (reply instanceof Response) return { status: reply.status, body: await reply.json() };
  return reply;
}

/** Saves a new fixture chart titled `title` and returns its revision. */
export async function saveChart(client: Client, id: string, title: string): Promise<number> {
  const saved = await answer(client, `/charts/${id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'text/plain', 'If-None-Match': '*' },
    body: chartFixture(id, { title }).body,
  });
  expect(saved.status).toBe(200);
  return (saved.body as { revision: number }).revision;
}

/** Replaces a saved chart's body with a fixture titled `title`, as an edit elsewhere would. */
export async function editChart(client: Client, id: string, revision: number, title: string) {
  const saved = await answer(client, `/charts/${id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'text/plain', 'If-Match': `"${revision}"` },
    body: chartFixture(id, { title }).body,
  });
  expect(saved.status).toBe(200);
}

/** Publishes `id` at `revision` against the version the caller saw. */
export async function publishChart(
  client: Client,
  id: string,
  revision: number,
  expectedVersion = 0,
) {
  const published = await answer(client, `/charts/${id}/publish`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'If-Match': `"${revision}"` },
    body: JSON.stringify({ expectedVersion, noindex: false }),
  });
  expect(published.status).toBe(200);
}

/** Saves and publishes a fixture chart in one step. */
export async function savePublished(client: Client, id: string, title: string) {
  const revision = await saveChart(client, id, title);
  await publishChart(client, id, revision);
  return revision;
}

/** Whether the server still lists `id` as live. */
export async function isLive(client: Client, id: string): Promise<boolean> {
  const status = await answer(client, `/charts/${id}/publish`, { method: 'GET' });
  return (status.body as { published: boolean }).published;
}
