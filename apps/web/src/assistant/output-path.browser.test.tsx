/** Checks that assistant credentials stay out of exported and stored chart data. */

import type { EmbedManifest } from '@openstudio/core/embed-folder';
import { parseProject, serializeProject } from '@openstudio/core/project';
import { logRequests } from '@openstudio/test-network/request-log';
import { strFromU8, unzipSync } from 'fflate';
import { wrap } from 'idb';
import { afterEach, expect, test, vi } from 'vitest';
import { openStore } from '../store/open-store';
import { connectEndpoint, recordedReply } from '../test/assistant';
import {
  allStoredText,
  captureConsole,
  captureOtherRequests,
  diagnosticText,
} from '../test/assistant-output';
import {
  captureProjectDownloadBytes,
  documentTrigger,
  RENDERED_DOWNLOAD,
} from '../test/document-menu';
import { network } from '../test/network/browser';
import { MODEL_BASE, MODEL_ORIGIN, stubCustomModel } from '../test/network/models';
import { renderStudio } from '../test/studio';
import { forgetKey } from './keys/vault';
import { KEYS_DATABASE } from './keys/vault-names';

const KEY = 'sk-or-SENTINEL-output-path-4792';

afterEach(async () => {
  await forgetKey('custom');
  vi.restoreAllMocks();
});

/** Serves the endpoint (one recorded reply, or the chosen failure) and logs every request sent. */
function provider(failure?: 'refused' | 'failed' | 'broken') {
  const log = logRequests(network, () => true);
  const replies = recordedReply({
    name: 'text.set',
    input: { key: 'title', text: 'Assistant title' },
  });
  stubCustomModel(failure === 'failed' ? [failingTurn] : replies, {
    models: () => {
      if (failure === 'refused')
        return Response.json({ error: { message: 'Rejected credential' } }, { status: 401 });
      if (failure === 'broken')
        return new Response(
          new ReadableStream({
            pull(controller) {
              controller.error(new Error(KEY, { cause: new Error(KEY) }));
            },
          }),
          { headers: { 'content-type': 'application/json' } },
        );
      return Response.json({ data: [{ id: 'test-model' }] });
    },
  });
  return log;
}

const failingTurn = () =>
  Response.json({ error: { message: 'Upstream unavailable' } }, { status: 500 });

async function connected() {
  const log = provider();
  const studio = await renderStudio({ viewport: { width: 1440, height: 900 } });
  await connectEndpoint(studio, { key: KEY });
  const request = studio.getByRole('textbox', { name: 'Request', exact: true });
  await expect.element(request).toBeEnabled();
  await request.fill('Set a title');
  await studio.getByRole('button', { name: 'Send', exact: true }).click();
  await expect
    .element(studio.getByRole('log', { name: 'Conversation', exact: true }))
    .toHaveTextContent(
      'Set a titleUpdated the title.Set the title to “Assistant title”AppliedUndo',
    );
  return { studio, log };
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
  expect(diagnosticText(value)).not.toContain(KEY);
}

function archiveWithoutKey(bytes: Uint8Array, names: string[]) {
  const archive = unzipSync(bytes);
  expect(Object.keys(archive).sort()).toEqual(names.sort());
  for (const contents of Object.values(archive))
    expect(strFromU8(contents, true)).not.toContain(KEY);
}

test('the key stays out of projects, downloads, storage and console output', async () => {
  // One property over every output on purpose: the console check spans all of them, and each
  // surface alone would repeat the connected reply (about 0.8 s) that makes up most of the cost.
  const logs = captureConsole();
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
  await studio.getByRole('button', { name: 'Go to Embed', exact: true }).click();
  await studio.getByRole('button', { name: 'Download embed', exact: true }).click();
  await expect
    .poll(() => files.map((file) => file.name), RENDERED_DOWNLOAD)
    .toEqual(['assistant-title.zip']);
  const manifest: EmbedManifest = await (
    await fetch(new URL('embed/files.json', document.baseURI))
  ).json();
  const embedNames = [
    'index.html',
    'embed.js',
    'fallback.png',
    'fonts/fonts.css',
    'fonts/font-1.woff2',
    'fonts/font-2.woff2',
    ...manifest.files
      .filter(({ path, sequenceOnly }) => !sequenceOnly && path.startsWith('runtime/'))
      .map(({ path }) => path),
  ];
  archiveWithoutKey(
    await files[0].bytes,
    embedNames.map((name) => `assistant-title/${name}`),
  );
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
  const { store } = await openStore();
  const [chart] = await store.list();
  archiveWithoutKey(await backup.bytes, [
    `assistant-title-${chart.id.slice(0, 8)}.studio.json`,
    'themes/default.json',
  ]);
  const saved = await store.get(chart.id);
  if (!saved) throw new Error('Missing saved project.');
  const project = serializeProject(parseProject(saved.body));
  expect(project).toContain('Assistant title');
  expect(project).not.toContain(KEY);
  expect(await allStoredText()).not.toContain(KEY);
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
  expect(savedKey).toMatchObject({
    provider: 'custom',
    label: '••••4792',
    baseUrl: `${MODEL_BASE}`,
  });
  expect(savedKey.ciphertext).toBeInstanceOf(ArrayBuffer);
  if (!(savedKey.ciphertext instanceof ArrayBuffer)) throw new Error('Invalid ciphertext.');
  expect(new TextDecoder().decode(savedKey.ciphertext)).not.toContain(KEY);

  absent(logs.flatMap((log) => log.mock.calls));
});

test('every request carrying the key goes to the configured provider host', async () => {
  const others = captureOtherRequests();
  const { log } = await connected();
  const sent = await log.sent();
  const toEndpoint = sent.filter(({ url }) => new URL(url).origin === MODEL_ORIGIN);
  expect(toEndpoint.length).toBeGreaterThan(0);
  // Every request to the endpoint carries the key, as the old handler required.
  expect(toEndpoint.filter(({ headers }) => !headers.authorization?.includes(KEY))).toEqual([]);
  const fetched = sent.map(({ url, headers, body }) => ({
    url,
    contents: `${url} ${JSON.stringify(headers)} ${JSON.stringify(body)}`,
  }));
  const carrying = [...fetched, ...(await others())]
    .filter(({ contents }) => contents.includes(KEY))
    .map(({ url }) => url);
  expect(carrying.length).toBeGreaterThan(0);
  expect(carrying.map((request) => new URL(request, location.href).origin)).toEqual(
    carrying.map(() => MODEL_ORIGIN),
  );
});

test.each([
  {
    failure: 'refused',
    message:
      'Custom endpoint refused this key: “Rejected credential”. Check that you copied all of it.',
  },
  {
    failure: 'failed',
    message:
      'Custom endpoint is not answering right now. Try again in a minute, or choose another model.',
  },
  { failure: 'broken', message: 'Could not connect to Custom endpoint. Try again.' },
] as const)(
  'the key stays private after a $failure provider response',
  async ({ failure, message }) => {
    const logs = captureConsole();
    provider(failure);
    const studio = await renderStudio({ viewport: { width: 1440, height: 900 } });
    await connectEndpoint(studio, { key: KEY });
    if (failure === 'failed') {
      const request = studio.getByRole('textbox', { name: 'Request', exact: true });
      await expect.element(request).toBeEnabled();
      await request.fill('Set a title');
      await studio.getByRole('button', { name: 'Send', exact: true }).click();
    }
    await expect.element(studio.getByText(message, { exact: true })).toBeVisible();
    if (failure === 'broken')
      await expect
        .poll(() => logs.flatMap((log) => log.mock.calls))
        .toEqual([
          [
            'Assistant connect failed unexpectedly.',
            { provider: 'custom', errorClass: 'TypeError' },
          ],
        ]);
    expect(await allStoredText()).not.toContain(KEY);
    absent(logs.flatMap((log) => log.mock.calls));
  },
);
