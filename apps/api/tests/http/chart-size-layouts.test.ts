/**
 * Size layouts through the chart routes: a version 5 body is stored as sent and listed at version 5,
 * and an older envelope carrying the field is refused before the store is touched.
 */

import { expect, it } from 'bun:test';
import { parseProject } from '@openstudio/core/project';
import { deriveMeta } from '@openstudio/library/derive-meta';
import { createMemoryStore } from '@openstudio/library/memory-store';
import { socialChartFixture } from '@openstudio/library/test/chart-fixtures';
import { ErrorEnvelope } from '../../src/errors';
import { testApp } from '../helpers/app';

const path = '/_studio/v1/charts/social-chart';
const put = (text: string): RequestInit => ({ method: 'PUT', body: text });

it('stores a version 5 body byte for byte and reads back its size layouts', async () => {
  const { app } = testApp({ now: () => 1000 });
  const { body } = socialChartFixture();
  const created = await app.request(path, put(body));
  expect(created.status).toBe(200);
  expect(await created.json()).toEqual({
    ...deriveMeta('social-chart', body, null, 1000),
    revision: 1,
  });
  const read = (await (await app.request(path)).json()) as {
    meta: { formatVersion: number };
    body: string;
  };
  expect([read.meta.formatVersion, read.body]).toEqual([5, body]);
  expect(parseProject(read.body).socialLayouts).toEqual(parseProject(body).socialLayouts);
});

it.each([2, 4])(
  'refuses size layouts in a version %i body with 422 before any store access',
  async (version) => {
    const forbidden = () => {
      throw new Error('Parsing must precede store access');
    };
    const memory = createMemoryStore();
    const { app } = testApp({ store: { ...memory, getMeta: forbidden, put: forbidden } });
    const text = JSON.stringify({ ...JSON.parse(socialChartFixture().body), version });
    const response = await app.request(path, put(text));
    expect(response.status).toBe(422);
    expect(ErrorEnvelope.parse(await response.json())).toEqual({
      error: {
        code: 'unprocessable',
        message: `Size layouts need project format version 5, but this project is saved as version ${version}.`,
        requestId: response.headers.get('x-request-id') ?? '',
      },
    });
    expect(await memory.list({ includeDeleted: true })).toEqual([]);
  },
);
