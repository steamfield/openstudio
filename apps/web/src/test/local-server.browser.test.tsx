import { APP_VERSION } from '@openstudio/core/project-format/version';
import { readServerTag } from '@openstudio/library/location';
import { chartFixture } from '@openstudio/library/test/chart-fixtures';
import type { ChartMeta } from '@openstudio/library/types';
import { expect, it } from 'vitest';
import { renderStudio } from './studio';

it('proxies health and lists a chart written into the local folder by a browser command', async () => {
  const studio = await renderStudio({ store: 'local', hash: '#/' });
  const local = studio.local;
  if (!local) throw new Error('The local harness did not return its server helpers.');
  expect(
    readServerTag(
      document.querySelector<HTMLMetaElement>('meta[name="openstudio-server"]')?.content ?? null,
    ),
  ).toEqual({
    folder: local.folder,
    token: local.token,
    version: APP_VERSION,
  });
  const health = await local.request('/health');
  expect([health.status, await health.json()]).toEqual([200, { version: APP_VERSION }]);
  const before: { charts: ChartMeta[]; misnamed: string[] } = await (
    await local.request('/charts')
  ).json();
  expect(before.misnamed).toEqual([]);
  const record = chartFixture('command-written', { title: 'Written outside the editor' });
  const filesBefore = await local.listCharts();
  await local.writeFile('charts/command-written.studio.json', record.body);
  expect(await local.readFile('charts/command-written.studio.json')).toBe(record.body);
  expect(await local.listCharts()).toEqual([...filesBefore, 'command-written.studio.json'].sort());
  const response = await local.request('/charts');
  const expected = {
    id: 'command-written',
    title: 'Written outside the editor',
    typeLabel: 'Line chart',
    createdAt: expect.any(Number),
    updatedAt: expect.any(Number),
    revision: 1,
    bytes: new TextEncoder().encode(record.body).length,
    formatVersion: 2,
    status: 'ok',
    thumbnail: expect.any(String),
    themeId: 'clarity',
  };
  expect([response.status, await response.json()]).toEqual([
    200,
    {
      charts: [expected, ...before.charts],
      misnamed: [],
    },
  ]);
  await local.stop();
  await local.restart();
  const restartedHealth = await local.request('/health');
  expect([restartedHealth.status, await restartedHealth.json()]).toEqual([
    200,
    { version: APP_VERSION },
  ]);
});
