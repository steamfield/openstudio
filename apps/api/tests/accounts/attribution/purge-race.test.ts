/** Exercises runtime collection while another member creates a chart during a directory scan. */
import { expect, test } from 'bun:test';
import * as fs from 'node:fs/promises';
import { join } from 'node:path';
import { chartFixture } from '@openstudio/library/test/chart-fixtures';
import { purgeExpiredCharts } from '../../../src/retention';
import { fixture } from './fixture';

const assistant = { sendRows: true, transcript: { entries: [] } };

test.each(['member', 'daily'])(
  '%s purge preserves a member put during its listing and ignores live shadows',
  async (path) => {
    let insert: (() => Promise<void>) | undefined;
    let removed = false;
    const f = await fixture({
      ...fs,
      readdir: new Proxy(fs.readdir, {
        async apply(target, receiver, args) {
          const names = await Reflect.apply(target, receiver, args);
          if (removed && insert && String(args[0]).endsWith('/charts')) {
            const put = insert;
            insert = undefined;
            await put();
          }
          return names;
        },
      }),
    });
    const ada = f.attribution.storeFor(f.store, f.ada.id);
    const bea = f.attribution.storeFor(f.store, f.bea.id);
    await ada.put({ ...chartFixture('expired'), assistant });
    await ada.put({ ...chartFixture('live'), assistant });
    await ada.delete('expired', 1);
    const shadow = join(f.folder, '.openstudio/trash/live.studio.json');
    await fs.writeFile(shadow, chartFixture('live').body);
    await fs.utimes(shadow, 0, 0);
    const unsubscribe = f.store.subscribe((event) => {
      if (event.id === 'expired') removed = true;
    });
    insert = async () => {
      await bea.put({ ...chartFixture('new'), assistant });
    };
    try {
      expect(
        await (path === 'member'
          ? ada.purge(100)
          : purgeExpiredCharts(f.store, 100, f.attribution)),
      ).toBe(2);
      // A runtime purge need not scan live charts. This also completes the concurrent directory read.
      await f.store.list();
      expect(insert).toBeUndefined();
      const expected = await Promise.all(
        ['live', 'new'].map(async (id) => {
          const person =
            id === 'live' ? { id: f.ada.id, name: 'Ada' } : { id: f.bea.id, name: 'Bea' };
          return { ...(await f.rawMeta(id)), createdBy: person, updatedBy: person };
        }),
      );
      expect(await ada.list()).toEqual(expected);
      expect(f.deps.db.query('SELECT * FROM chart_author ORDER BY chartId').all()).toEqual(
        ['live', 'new'].map((chartId) => ({
          chartId,
          createdBy: chartId === 'live' ? f.ada.id : f.bea.id,
          updatedBy: chartId === 'live' ? f.ada.id : f.bea.id,
          updatedAt: 1000,
          createdAt: 1000,
        })),
      );
      expect(f.deps.db.query('SELECT * FROM chart_assistant ORDER BY chartId').all()).toEqual(
        ['live', 'new'].map((chartId) => ({
          chartId,
          userId: chartId === 'live' ? f.ada.id : f.bea.id,
          record: JSON.stringify(assistant),
        })),
      );
    } finally {
      unsubscribe();
    }
  },
);
