import { describeProjectStore } from '@openstudio/library/test/describe-project-store';
import 'fake-indexeddb/auto';
import { StoreFullError } from '@openstudio/library/errors';
import { chartFixture } from '@openstudio/library/test/chart-fixtures';
import { describeChartStore } from '@openstudio/library/test/describe-chart-store';
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { indexedStore } from '../test/indexed-store';

describeChartStore({ describe, it, expect }, indexedStore, 'caller-meta');

describe('IndexedDB capacity errors', () => {
  it.each(['request', 'transaction'] as const)(
    'keeps the cause of quota exhaustion from the %s',
    async (boundary) => {
      const store = await indexedStore();
      const quota = new DOMException('Browser quota reached', 'QuotaExceededError');
      const put = IDBObjectStore.prototype.put;
      const spy = vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (
        this: IDBObjectStore,
        value,
        key,
      ) {
        if (this.name !== 'bodies') return put.call(this, value, key);
        if (boundary === 'request') throw quota;
        const tx = this.transaction;
        tx.addEventListener('abort', () => Object.defineProperty(tx, 'error', { value: quota }), {
          once: true,
        });
        const request = put.call(this, value, key);
        request.addEventListener('success', () => {
          Object.defineProperty(tx, 'error', { value: quota, configurable: true });
          tx.abort();
        });
        return request;
      });
      onTestFinished(() => spy.mockRestore());
      const record = chartFixture();
      const write = store.put(record);
      await expect(write).rejects.toBeInstanceOf(StoreFullError);
      await expect(write).rejects.toHaveProperty('cause', quota);
      expect(await store.get(record.meta.id)).toBeNull();
    },
  );
});

describeProjectStore({ describe, it, expect }, indexedStore);
