/** Checks that assistant credentials stay out of exported and stored chart data. */

import title from '@openstudio/assistant/test/recordings/openai/session-set-title.json';
import { sseResponse } from '@openstudio/assistant/test/sse';
import { parseProject, serializeProject } from '@openstudio/core/project';
import { strFromU8, unzipSync } from 'fflate';
import { wrap } from 'idb';
import { afterEach, expect, test, vi } from 'vitest';
import { LIBRARY_DB, openStore } from '../store/open-store';
import {
  captureProjectDownloadBytes,
  documentTrigger,
  RENDERED_DOWNLOAD,
} from '../test/document-menu';
import { renderStudio } from '../test/studio';
import { forgetKey } from './keys/vault';
import { KEYS_DATABASE } from './keys/vault-names';

const KEY = 'sk-or-SENTINEL-output-path-4792';
const HOST = 'http://localhost:11434';

afterEach(async () => {
  await forgetKey('custom');
  vi.restoreAllMocks();
});

async function connected() {
  const requests: Request[] = [];
  const original = globalThis.fetch;
  const exchanges = [...title.exchanges];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const request = new Request(input, init);
    requests.push(request.clone());
    if (request.headers.get('authorization')?.includes(KEY)) {
      if (request.method === 'GET') return Response.json({ data: [{ id: 'test-model' }] });
      const exchange = exchanges.shift();
      if (!exchange) throw new Error('Missing recorded response.');
      return sseResponse(
        exchange.events.map(({ frame }) => frame),
        exchange.status,
      );
    }
    return original(input, init);
  });
  const studio = await renderStudio({ viewport: { width: 1440, height: 900 } });
  await studio.getByRole('button', { name: 'Assistant', exact: true }).click();
  await studio.getByRole('button', { name: 'Use an endpoint', exact: true }).click();
  await studio.getByRole('textbox', { name: 'Base URL', exact: true }).fill(`${HOST}/v1`);
  await studio.getByLabelText('Key, if it needs one', { exact: true }).fill(KEY);
  await studio.getByRole('textbox', { name: 'Model', exact: true }).fill('test-model');
  await studio.getByText('Remember on this device', { exact: true }).click();
  await studio.getByRole('button', { name: 'Connect', exact: true }).click();
  const request = studio.getByRole('textbox', { name: 'Request', exact: true });
  await expect.element(request).toBeEnabled();
  await request.fill('Set a title');
  await studio.getByRole('button', { name: 'Send', exact: true }).click();
  await expect
    .element(studio.getByRole('log'))
    .toHaveTextContent(
      'YouSet a titleAssistantUpdated the title.Set the title to “Assistant title”Undo',
    );
  return { studio, requests };
}

async function records(database: string) {
  const db = await wrap(indexedDB.open(database));
  if (!db) throw new Error(`Could not open ${database}.`);
  const stores = Array.from(db.objectStoreNames);
  const entries = await Promise.all(stores.map(async (store) => [store, await db.getAll(store)]));
  db.close();
  return Object.fromEntries(entries);
}

function absent(value: unknown) {
  expect(JSON.stringify(value)).not.toContain(KEY);
}

function archiveWithoutKey(bytes: Uint8Array) {
  const archive = unzipSync(bytes);
  expect(Object.keys(archive).length).toBeGreaterThan(0);
  for (const contents of Object.values(archive))
    expect(strFromU8(contents, true)).not.toContain(KEY);
}

test('the key stays out of projects, downloads, storage and console output', async () => {
  const logs = ['log', 'info', 'warn', 'error', 'debug'].map((method) => {
    if (method === 'log') return vi.spyOn(console, 'log');
    if (method === 'info') return vi.spyOn(console, 'info');
    if (method === 'warn') return vi.spyOn(console, 'warn');
    if (method === 'error') return vi.spyOn(console, 'error');
    return vi.spyOn(console, 'debug');
  });
  const { studio } = await connected();
  await documentTrigger(studio).click();
  await studio.getByRole('button', { name: 'View JSON', exact: true }).click();
  const dialog = studio.getByRole('dialog', { name: 'Portable JSON document', exact: true });
  const json = dialog.getByRole('textbox', { name: 'JSON spec', exact: true });
  await expect.element(json).toBeVisible();
  const field = json.element();
  if (!(field instanceof HTMLTextAreaElement)) throw new Error('Expected a JSON text area.');
  expect(field.value).not.toContain(KEY);
  await studio.userEvent.keyboard('{Escape}');
  const files = captureProjectDownloadBytes();
  await studio.getByRole('link', { name: /^Publish\b/ }).click();
  await studio.getByRole('button', { name: 'Download embed', exact: true }).click();
  await expect
    .poll(() => files.map((file) => file.name), RENDERED_DOWNLOAD)
    .toEqual(['assistant-title.zip']);
  archiveWithoutKey(await files[0].bytes);
  for (const format of ['PNG', 'SVG']) {
    await studio
      .getByRole('radiogroup', { name: 'Format', exact: true })
      .getByText(format, { exact: true })
      .click();
    await studio.getByRole('button', { name: 'Export image', exact: true }).click();
    await expect
      .poll(() => files.map((file) => file.name), RENDERED_DOWNLOAD)
      .toContain(`assistant-title.${format.toLowerCase()}`);
    const file = files.find((entry) => entry.name === `assistant-title.${format.toLowerCase()}`);
    if (!file) throw new Error(`Missing ${format} export.`);
    expect(new TextDecoder().decode(await file.bytes)).not.toContain(KEY);
  }
  await studio.getByRole('link', { name: 'OpenStudio', exact: true }).click();
  await studio.getByRole('button', { name: 'Back up all', exact: true }).click();
  await expect
    .poll(() => files.some((file) => file.name.startsWith('openstudio-backup-')))
    .toBe(true);
  const backup = files.find((file) => file.name.startsWith('openstudio-backup-'));
  if (!backup) throw new Error('Missing backup.');
  archiveWithoutKey(await backup.bytes);
  const { store } = await openStore();
  const [chart] = await store.list();
  const saved = await store.get(chart.id);
  if (!saved) throw new Error('Missing saved project.');
  const project = serializeProject(parseProject(saved.body));
  expect(project).toContain('Assistant title');
  expect(project).not.toContain(KEY);
  absent(await records(LIBRARY_DB));
  const keys = await records(KEYS_DATABASE);
  absent(keys);
  const keyDb = await wrap(indexedDB.open(KEYS_DATABASE));
  if (!keyDb) throw new Error('Missing key database.');
  const savedKey: unknown = await keyDb.get('keys', 'custom');
  keyDb.close();
  if (!savedKey || typeof savedKey !== 'object' || !('ciphertext' in savedKey))
    throw new Error('Missing encrypted key record.');
  expect(Object.keys(savedKey).sort()).toEqual([
    'baseUrl',
    'ciphertext',
    'iv',
    'label',
    'provider',
  ]);
  expect(savedKey).toMatchObject({ provider: 'custom', label: '••••4792', baseUrl: `${HOST}/v1` });
  expect(savedKey.ciphertext).toBeInstanceOf(ArrayBuffer);
  if (!(savedKey.ciphertext instanceof ArrayBuffer)) throw new Error('Invalid ciphertext.');
  expect(new TextDecoder().decode(savedKey.ciphertext)).not.toContain(KEY);
  absent({ ...localStorage });
  absent({ ...sessionStorage });
  absent(logs.flatMap((log) => log.mock.calls));
});

test('every request carrying the key goes to the configured provider host', async () => {
  const { requests } = await connected();
  const carrying = (
    await Promise.all(
      requests.map(async (request) => ({
        request,
        contents: `${request.url} ${JSON.stringify([...request.headers])} ${await request.text()}`,
      })),
    )
  )
    .filter(({ contents }) => contents.includes(KEY))
    .map(({ request }) => request);
  expect(carrying.length).toBeGreaterThan(0);
  expect(carrying.map((request) => new URL(request.url).origin)).toEqual(carrying.map(() => HOST));
});
