import { expect, it } from 'bun:test';
import { createHttpStore } from '@openstudio/library/http-store';
import { chartFixture } from '@openstudio/library/test/chart-fixtures';
import { tokenHolder } from '@openstudio/library/test/store-token';
import { testApp } from '../helpers/app';

it.each([60 * 1024 - 1, 60 * 1024, 60 * 1024 + 1])(
  'PUT keepalive is enabled only below 60 KiB of UTF-8 (%d bytes)',
  async (bytes) => {
    const { app } = testApp();
    const record = chartFixture('utf8', { title: '全年销售' });
    const body = record.body + ' '.repeat(bytes - new TextEncoder().encode(record.body).length);
    const received: { url: string; init: RequestInit | undefined }[] = [];
    const store = createHttpStore('http://127.0.0.1', {
      token: tokenHolder('test-token', async () => null),

      fetch: Object.assign(
        async (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
          received.push({ url: String(input), init });
          return app.request(String(input), init);
        },
        { preconnect: fetch.preconnect },
      ),
    });
    await store.put({ ...record, body }, { expectedRevision: null });
    expect(received).toEqual([
      {
        url: 'http://127.0.0.1/_studio/v1/charts/utf8',
        init: {
          method: 'PUT',
          headers: new Headers({
            'Content-Type': 'text/plain',
            'If-None-Match': '*',
            'X-OpenStudio-Token': 'test-token',
            Origin: 'http://127.0.0.1',
          }),
          body,
          ...(bytes < 60 * 1024 ? { keepalive: true } : {}),
        },
      },
    ]);
  },
);
