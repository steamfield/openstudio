/** Checks private assistant records and their typed HTTP refusals. */
import { expect, test } from 'bun:test';
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { AssistantRecordError } from '@openstudio/library/assistant-record';
import { chartFixture } from '@openstudio/library/test/chart-fixtures';
import { removeMember } from '../../../src/accounts/users';
import { ErrorEnvelope } from '../../../src/errors';
import { fixture } from './fixture';

const adaRecord = {
  sendRows: true,
  transcript: { entries: [{ role: 'you', id: 'ada', text: 'Ada private' }] },
} as const;
const beaRecord = {
  sendRows: false,
  transcript: { entries: [{ role: 'you', id: 'bea', text: 'Bea private' }] },
} as const;

/** Produces an assistant subresource request. */
function assistantPut(value: unknown): RequestInit {
  return {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(value),
  };
}

test('assistant records stay private, null clears only one member and removing a member cascades', async () => {
  const f = await fixture();
  await f.put(f.browsers.ada, chartFixture().body);
  const path = '/charts/chart-1/assistant';
  expect((await f.request(f.browsers.ada, path, assistantPut(adaRecord))).status).toBe(204);
  expect(await (await f.request(f.browsers.bea, path)).json()).toEqual(null);
  expect((await f.request(f.browsers.bea, path, assistantPut(beaRecord))).status).toBe(204);
  expect(await (await f.request(f.browsers.ada, path)).json()).toEqual(adaRecord);
  expect(await (await f.request(f.browsers.bea, path)).json()).toEqual(beaRecord);
  expect((await f.request(f.browsers.bea, path, assistantPut(null))).status).toBe(204);
  expect(f.deps.db.query('SELECT * FROM chart_assistant').all()).toEqual([
    { chartId: 'chart-1', userId: f.ada.id, record: JSON.stringify(adaRecord) },
  ]);
  expect(await (await f.request(f.browsers.bea, path)).json()).toEqual(null);
  await f.request(f.browsers.bea, path, assistantPut(beaRecord));
  removeMember(f.deps.db, f.bea.id, f.deps.sessions.accessChanged);
  expect(f.deps.db.query('SELECT * FROM chart_assistant').all()).toEqual([
    { chartId: 'chart-1', userId: f.ada.id, record: JSON.stringify(adaRecord) },
  ]);
  expect((await readdir(join(f.folder, '.openstudio'))).sort()).toEqual([
    '.gitignore',
    'library.json',
    'thumbs',
    'tmp',
    'trash',
  ]);
});

test('an image sharing switch stays with the member who turned it on', async () => {
  const f = await fixture();
  await f.put(f.browsers.ada, chartFixture().body);
  const path = '/charts/chart-1/assistant';
  const adaImages = { ...adaRecord, sendImages: true };
  expect((await f.request(f.browsers.ada, path, assistantPut(adaImages))).status).toBe(204);
  expect(await (await f.request(f.browsers.bea, path)).json()).toEqual(null);
  expect((await f.request(f.browsers.bea, path, assistantPut(beaRecord))).status).toBe(204);
  expect([
    await (await f.request(f.browsers.ada, path)).json(),
    await (await f.request(f.browsers.bea, path)).json(),
  ]).toEqual([adaImages, beaRecord]);
  const rows = f.deps.db
    .query<{ chartId: string; userId: string; record: string }, [string]>(
      'SELECT * FROM chart_assistant ORDER BY userId = ?',
    )
    .all(f.bea.id);
  expect(rows.map((row) => ({ ...row, record: JSON.parse(row.record) }))).toEqual([
    { chartId: 'chart-1', userId: f.ada.id, record: adaImages },
    { chartId: 'chart-1', userId: f.bea.id, record: beaRecord },
  ]);
});

test('chart record puts use the member row and ignore an existing shared sidecar without reading it', async () => {
  const f = await fixture();
  await mkdir(join(f.folder, '.openstudio/assistant'));
  const path = join(f.folder, '.openstudio/assistant/chart-1.json');
  await writeFile(path, 'unreadable shared private contents');
  const adaStore = f.attribution.storeFor(f.store, f.ada.id);
  const beaStore = f.attribution.storeFor(f.store, f.bea.id);
  const assistant = { sendRows: true, transcript: { entries: [] } };
  const meta = await adaStore.put({ ...chartFixture(), assistant });
  const body = await readFile(join(f.folder, 'charts/chart-1.studio.json'), 'utf8');
  expect(await adaStore.get('chart-1')).toEqual({ meta, body, assistant });
  expect(await beaStore.get('chart-1')).toEqual({ meta, body });
  await f.store.hold(async () => {
    expect(await adaStore.get('chart-1')).toEqual({ meta, body, assistant });
  });
  expect(await beaStore.getAssistant('chart-1')).toBeNull();
  expect(await readFile(path, 'utf8')).toBe('unreadable shared private contents');
  expect(f.logs).toEqual([]);
  expect(f.deps.db.query('SELECT * FROM chart_assistant').all()).toEqual([
    { chartId: 'chart-1', userId: f.ada.id, record: JSON.stringify(assistant) },
  ]);
  await adaStore.put({ ...chartFixture(), assistant: null });
  expect(await adaStore.getAssistant('chart-1')).toBeNull();
});

test.each(['missing', 'bad!id'])(
  'unknown or invalid chart %s refuses assistant GET and PUT with a typed 404',
  async (id) => {
    const f = await fixture();
    for (const init of [{}, assistantPut(adaRecord)]) {
      const response = await f.request(f.browsers.ada, `/charts/${id}/assistant`, init);
      expect([response.status, ErrorEnvelope.parse(await response.json())]).toEqual([
        404,
        {
          error: {
            code: 'not_found',
            message: `There is no chart ${id}.`,
            id,
            requestId: 'attribution-test',
          },
        },
      ]);
    }
  },
);

test.each([{}, { sendRows: 'yes', transcript: { entries: [] } }])(
  'malformed assistant %j is a typed 400 without a row',
  async (record) => {
    const f = await fixture();
    await f.put(f.browsers.ada, chartFixture().body);
    const response = await f.request(
      f.browsers.ada,
      '/charts/chart-1/assistant',
      assistantPut(record),
    );
    expect([response.status, ErrorEnvelope.parse(await response.json())]).toEqual([
      400,
      {
        error: {
          code: 'invalid_assistant',
          message: 'The assistant "sendRows" field must be true or false.',
          requestId: 'attribution-test',
        },
      },
    ]);
    expect(f.deps.db.query('SELECT * FROM chart_assistant').all()).toEqual([]);
  },
);

test.each(['{"sendRows":"secret contents"}', '{unparseable secret contents'])(
  'unreadable stored assistant %s is reported and logged without contents',
  async (record) => {
    const f = await fixture();
    await f.put(f.browsers.ada, chartFixture().body);
    f.deps.db
      .query('INSERT INTO chart_assistant VALUES (?, ?, ?)')
      .run('chart-1', f.ada.id, record);
    const store = f.attribution.storeFor(f.store, f.ada.id);
    const meta = await store.getMeta('chart-1');
    if (!meta) throw new Error('Missing chart');
    await expect(store.getAssistant('chart-1')).rejects.toMatchObject({
      name: 'AssistantRecordError',
      message: 'The saved conversation could not be read.',
    });
    const saved = await store.get('chart-1');
    expect(saved).toEqual({
      meta,
      body: await readFile(join(f.folder, 'charts/chart-1.studio.json'), 'utf8'),
      assistantUnreadable: true,
    });
    expect(f.logs).toEqual(
      [0, 1].map(() => ({
        level: 'warn',
        time: expect.any(String),
        msg: 'unreadable chart assistant record',
        chartId: 'chart-1',
        memberId: f.ada.id,
        errorClass: record.startsWith('{unparseable') ? 'SyntaxError' : 'AssistantRecordError',
      })),
    );
  },
);

test('store assistant writes validate before changing any private record or chart', async () => {
  const f = await fixture();
  const store = f.attribution.storeFor(f.store, f.ada.id);
  const record = chartFixture();
  const assistant = { sendRows: true, transcript: { entries: [] } };
  await store.put({ ...record, assistant });
  const before = await store.get('chart-1');
  const invalid = { ...assistant, sendRows: undefined };
  // Exercise malformed caller input without bypassing its runtime validation.
  await expect(
    Reflect.apply(store.putAssistant, store, ['chart-1', invalid]),
  ).rejects.toBeInstanceOf(AssistantRecordError);
  await expect(
    Reflect.apply(store.put, store, [{ ...record, assistant: invalid }]),
  ).rejects.toBeInstanceOf(AssistantRecordError);
  expect(await store.get('chart-1')).toEqual(before);
});
