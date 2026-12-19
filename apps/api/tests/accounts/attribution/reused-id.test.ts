/** Checks creation-time attribution against charts recreated outside accounts mode. */
import { expect, test } from 'bun:test';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { chartFixture } from '@openstudio/library/test/chart-fixtures';
import { fixture } from './fixture';

const assistant = { sendRows: true, transcript: { entries: [] } };

test.each(['list', 'getMeta', 'get', 'getAssistant', 'putAssistant', 'put'])(
  'reused ids clear old attribution before %s',
  async (entry) => {
    const f = await fixture();
    const store = f.attribution.storeFor(f.store, f.ada.id);
    await store.put({ ...chartFixture(), assistant });
    expect(await store.getAssistant('chart-1')).toEqual(assistant);
    await f.store.delete('chart-1', 1);
    await f.store.purge(2);
    f.clock.time = 2000;
    await writeFile(join(f.folder, 'charts/chart-1.studio.json'), chartFixture().body);
    await f.store.changed('chart-1.studio.json');
    const raw = await f.rawMeta();
    expect(raw.createdAt).toBe(2000);
    f.attribution.prune(new Set(['chart-1']));
    if (entry === 'list') expect(await store.list()).toEqual([raw]);
    if (entry === 'getMeta') expect(await store.getMeta('chart-1')).toEqual(raw);
    if (entry === 'get')
      expect(await store.get('chart-1')).toEqual({ meta: raw, body: chartFixture().body });
    if (entry === 'getAssistant') expect(await store.getAssistant('chart-1')).toBeNull();
    if (entry === 'putAssistant') await store.putAssistant('chart-1', null);
    if (entry === 'put') {
      const saved = await store.put(chartFixture());
      expect(saved).toEqual({ ...(await f.rawMeta()), updatedBy: { id: f.ada.id, name: 'Ada' } });
    } else {
      expect(await store.getMeta('chart-1')).toEqual(raw);
    }
    expect(await store.getAssistant('chart-1')).toBeNull();
    expect(f.deps.db.query('SELECT * FROM chart_assistant').all()).toEqual([]);
    expect(f.deps.db.query('SELECT * FROM chart_author').all()).toEqual(
      entry === 'put'
        ? [
            {
              chartId: 'chart-1',
              createdBy: null,
              updatedBy: f.ada.id,
              updatedAt: 2000,
              createdAt: 2000,
            },
          ]
        : [],
    );
  },
);

test('legacy null creation times are trusted and stamped by the next member save', async () => {
  const f = await fixture();
  const store = f.attribution.storeFor(f.store, f.ada.id);
  const saved = await store.put({ ...chartFixture(), assistant });
  f.deps.db.query('UPDATE chart_author SET createdAt = NULL').run();
  expect(await store.get('chart-1')).toEqual({
    meta: saved,
    body: (await f.rawRecord()).body,
    assistant,
  });
  f.clock.time = 2000;
  const next = await store.put(chartFixture());
  expect(next).toEqual({ ...saved, updatedAt: 2000, revision: 2 });
  expect(f.deps.db.query('SELECT * FROM chart_author').all()).toEqual([
    {
      chartId: 'chart-1',
      createdBy: f.ada.id,
      updatedBy: f.ada.id,
      updatedAt: 2000,
      createdAt: 1000,
    },
  ]);
  expect(await store.getAssistant('chart-1')).toEqual(assistant);
});
