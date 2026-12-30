/** Checks everything kept beside a chart through absences, trash and backup. */
import { expect, test } from 'bun:test';
import { unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { AssistantRecord } from '@openstudio/library/assistant-record';
import { chartFixture } from '@openstudio/library/test/chart-fixtures';
import { createAttribution } from '../../src/attribution/attribution';
import { createBackups, restoreSnapshot } from '../../src/backup';
import { MIGRATIONS } from '../../src/db/migrations';
import { createFileStore } from '../../src/file-store/file-store';
import { diskPublications } from '../../src/file-store/publications';
import { editions, publication, recordEdition } from '../../src/publish/records';
import { addMember, setUp } from '../helpers/accounts';
import { mcpClient } from '../helpers/mcp-client';
import { cleanups, diskAccounts, fixture, NOW, temp } from './backup.test-support';

const id = 'one';
const key = 'c/123456789A/v/1/index.html';
function conversation(name: string): AssistantRecord {
  return {
    sendRows: true,
    sendImages: true,
    transcript: {
      entries: [
        { role: 'you', id: 'request', text: name },
        { role: 'assistant', id: 'reply', text: 'Saved', status: 'done', changes: [] },
      ],
    },
  };
}

async function setup() {
  const { folder, directory, store } = await fixture();
  const deps = await diskAccounts(folder);
  const ada = await setUp(deps);
  const bea = await addMember(deps, { name: 'Bea', email: 'bea@example.org' });
  const author = createAttribution(deps.db).storeFor(store, ada.id);
  await author.put(chartFixture(id), { origin: { by: 'Agent', changes: [] } });
  const saved = await author.put({
    ...chartFixture(id, { title: 'Mine' }),
    assistant: conversation('Ada'),
  });
  await createAttribution(deps.db).storeFor(store, bea.id).putAssistant(id, conversation('Bea'));
  await store.putAssistant(id, conversation('Local'));
  const project = await store.projects.create({ name: 'Budget' });
  await store.projects.move(id, project.id);
  const page = {
    key,
    contents: 'Edition one',
    cache: 'version',
    contentType: 'text/html',
  } as const;
  await diskPublications(folder).put(page);
  recordEdition(deps.db, {
    chartId: id,
    publicId: '123456789A',
    version: 1,
    now: NOW,
    runtime: 'runtime',
    actor: ada,
    noindex: true,
    fingerprint: 'edition',
    built: {
      files: [page],
      url: 'https://studio.example.org/p/c/123456789A/',
      height: 400,
      title: 'Mine',
      snippets: { responsive: '', iframe: '', image: '' },
    },
  });
  const body = (await store.get(id))?.body;
  if (!body) throw new Error('Missing chart');
  await store.close();
  const reopened = await createFileStore(folder, { now: () => NOW + 86400000 });
  cleanups.push(() => reopened.close());
  return { folder, directory, store: reopened, db: deps.db, ada, bea, project, saved, body };
}

test.each([
  'watcher',
  'read',
  'restart',
  'changed content',
  'trash',
  'backup',
  'backup while missing',
  'store write',
  'local write',
])('chart records survive %s', async (journey) => {
  const f = await setup();
  let { folder, store, db, body } = f;
  const published = [publication(db, id), editions(db, id)];
  const reopen = async () => {
    await store.close();
    store = await createFileStore(folder, { now: () => NOW + 86400000 });
    const opened = store;
    cleanups.push(() => opened.close());
  };
  const backup = async () => {
    const snapshot = await createBackups({
      folder,
      directory: f.directory,
      store,
      db,
      now: () => NOW,
      version: 'test',
    }).take();
    folder = join(await temp(), 'restored');
    await restoreSnapshot(snapshot.path, folder, { knownSchema: MIGRATIONS.length });
    db = (await diskAccounts(folder, true)).db;
    await reopen();
  };
  const check = () =>
    checkRecords({ ...f, folder, store, db, body }, published, journey === 'changed content');
  if (journey === 'backup') {
    await backup();
    return check();
  }
  if (journey === 'trash') {
    await store.delete(id, NOW);
    expect(await store.list()).toEqual([]);
    await store.restore(id);
    return check();
  }
  if (journey === 'restart') await store.close();
  await unlink(join(folder, 'charts/one.studio.json'));
  if (journey === 'restart') await reopen();
  if (journey === 'watcher') await store.changed('one.studio.json');
  expect(await store.get(id)).toBeNull();
  expect(await store.hold(() => store.list({ includeDeleted: true }))).toEqual([]);
  expect(await store.purge(NOW + 1)).toBe(0);
  if (journey === 'backup while missing') await backup();
  if (journey === 'local write') {
    await store.put({ meta: { id }, body });
    return check();
  }
  if (journey === 'store write') {
    await createAttribution(db)
      .storeFor(store, f.bea.id)
      .put({ ...chartFixture(id), body });
    return check();
  }
  if (journey === 'restart') await store.close();
  if (journey === 'changed content') body = `${body}\n`;
  await writeFile(join(folder, 'charts/one.studio.json'), body);
  if (journey === 'restart') await reopen();
  await store.changed('one.studio.json');
  await check();
});

test('a new chart cannot take a missing chart’s id, and the chart returns with its records', async () => {
  const f = await setup();
  const { folder, store } = f;
  const published = [publication(f.db, id), editions(f.db, id)];
  await unlink(join(folder, 'charts/one.studio.json'));
  await store.changed('one.studio.json');
  const { client } = await mcpClient({ era: 'modern', store });
  cleanups.push(() => client.close());
  const create = (chart: string) =>
    client.callTool({
      name: 'create_chart',
      arguments: { id: chart, csv: 'name,value\nA,1\nB,2' },
    });
  expect(await create(id)).toMatchObject({
    isError: true,
    content: [
      {
        text: 'one belongs to a chart whose file is missing from this folder. Bring the file back, or choose another id.',
      },
    ],
  });
  expect((await create('two')).isError).toBeUndefined();
  await store.delete('two', NOW);
  await writeFile(join(folder, 'charts/one.studio.json'), f.body);
  await store.changed('one.studio.json');
  await checkRecords(f, published, false);
});

async function checkRecords(
  f: Awaited<ReturnType<typeof setup>>,
  published: (ReturnType<typeof publication> | ReturnType<typeof editions>)[],
  changed: boolean,
) {
  const { folder, store, db, body } = f;
  const ada = createAttribution(db).storeFor(store, f.ada.id);
  const bea = createAttribution(db).storeFor(store, f.bea.id);
  const [meta] = await ada.list();
  const chart = await ada.get(id);
  expect({
    createdAt: meta.createdAt,
    createdBy: meta.createdBy,
    projectId: meta.projectId,
    thumbnail: meta.thumbnail,
    body: chart?.body === body,
    ada: chart?.assistant,
    bea: await bea.getAssistant(id),
    local: (await store.get(id))?.assistant,
    protected: await store.personParts(id),
    published: [publication(db, id), editions(db, id)],
    page: await diskPublications(folder).read(key),
  }).toEqual({
    createdAt: NOW,
    createdBy: { id: f.ada.id, name: 'Ada' },
    projectId: changed ? undefined : f.project.id,
    thumbnail: f.saved.thumbnail,
    body: true,
    ada: conversation('Ada'),
    bea: conversation('Bea'),
    local: conversation('Local'),
    protected: { status: 'known', parts: [{ part: 'title', at: NOW, revision: 2 }] },
    published,
    page: new TextEncoder().encode('Edition one'),
  });
}
