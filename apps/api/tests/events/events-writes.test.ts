/** Covers which file changes emit events and how often: outside writes, editor writes, deletes, purges and throwing subscribers. */
import { afterEach, expect, jest, test } from 'bun:test';
import * as fs from 'node:fs/promises';
import { join } from 'node:path';
import type { ChartEvent } from '@openstudio/library/events';
import { chartFixture } from '@openstudio/library/test/chart-fixtures';
import { until } from '../helpers/until';
import { cleanup, expected, fixture } from './events.test-support';

afterEach(async () => {
  jest.useRealTimers();
  for (const close of cleanup.splice(0).reverse()) await close();
}, 8000);

test('an outside write with preserved size and mtime advances the revision exactly once', async () => {
  const f = await fixture();
  const path = join(f.folder, 'charts/chart-1.studio.json');
  await fs.utimes(path, new Date(2000), new Date(2000));
  await f.drain();
  const stream = await f.connect();
  expect((await f.store.getMeta('chart-1'))?.revision).toBe(1);
  const before = await fs.readFile(path, 'utf8');
  const text = before.replace('"title": "Revenue"', '"title": "Outside"');
  expect(text).not.toBe(before);
  expect(text.length).toBe(before.length);
  await fs.writeFile(path, text);
  await fs.utimes(path, new Date(2000), new Date(2000));
  await f.drain();
  await until('first chart event', () => stream.events.length > 0);
  expect([stream.events, f.deliveries]).toEqual([[expected(2)], [expected(2)]]);
  expect((await f.store.get('chart-1'))?.body).toBe(text);
}, 8000);

test('an editor PUT emits once and its watched rename adds no echo', async () => {
  const f = await fixture();
  const stream = await f.connect();
  const response = await fetch(`${f.base}/_studio/v1/charts/chart-1`, {
    method: 'PUT',
    headers: { ...f.headers, 'if-match': '"1"' },
    body: chartFixture('chart-1', { title: 'Editor' }).body,
  });
  expect(response.status).toBe(200);
  const meta = await response.json();
  expect(meta.revision).toBe(2);
  await f.drain();
  await until('first chart event', () => stream.events.length > 0);
  expect([stream.events, f.deliveries]).toEqual([[expected(2)], [expected(2)]]);
}, 8000);

test('touching the same bytes and unrelated or invalid filenames emits nothing', async () => {
  const f = await fixture();
  const stream = await f.connect();
  const path = join(f.folder, 'charts/chart-1.studio.json');
  const before = await f.store.getMeta('chart-1');
  await fs.utimes(path, new Date(2000), new Date(2000));
  await fs.writeFile(join(f.folder, 'charts/invalid name.studio.json'), chartFixture().body);
  await fs.writeFile(join(f.folder, 'charts/README'), 'ignored');
  await f.drain();
  expect([stream.events, f.deliveries, await f.store.getMeta('chart-1')]).toEqual([[], [], before]);
}, 8000);

test('delete and restore each emit once despite the watched moves', async () => {
  const f = await fixture();
  const stream = await f.connect();
  const deleted = await fetch(`${f.base}/_studio/v1/charts/chart-1?at=2000`, {
    method: 'DELETE',
    headers: f.headers,
  });
  expect([deleted.status, await deleted.text()]).toEqual([204, '']);
  await f.drain();
  await until('first chart event', () => stream.events.length > 0);
  expect([stream.events, f.deliveries]).toEqual([[expected(2)], [expected(2)]]);
  const restored = await fetch(`${f.base}/_studio/v1/charts/chart-1/restore`, {
    method: 'POST',
    headers: f.headers,
  });
  expect([restored.status, await restored.text()]).toEqual([204, '']);
  await f.drain();
  await until('second chart event', () => stream.events.length > 1);
  expect([stream.events, f.deliveries]).toEqual([
    [expected(2), expected(3)],
    [expected(2), expected(3)],
  ]);
}, 8000);

test('an outside removal and recreation keep advancing revisions', async () => {
  const f = await fixture();
  const stream = await f.connect();
  const path = join(f.folder, 'charts/chart-1.studio.json');
  const text = await fs.readFile(path, 'utf8');
  await fs.unlink(path);
  await f.drain();
  await until('first chart event', () => stream.events.length > 0);
  expect([stream.events, f.deliveries, await f.store.get('chart-1')]).toEqual([
    [expected(2)],
    [expected(2)],
    null,
  ]);
  await fs.writeFile(path, text);
  await f.drain();
  await until('second chart event', () => stream.events.length > 1);
  expect([stream.events, f.deliveries]).toEqual([
    [expected(2), expected(3)],
    [expected(2), expected(3)],
  ]);
}, 8000);

test('a read or stale conditional PUT that discovers outside bytes emits only that change', async () => {
  const f = await fixture();
  const stream = await f.connect();
  // Force detection through another entry point before the watcher's coalesced callback.
  await fs.writeFile(
    join(f.folder, 'charts/chart-1.studio.json'),
    chartFixture('chart-1', { title: 'Outside first' }).body,
  );
  const refused = await fetch(`${f.base}/_studio/v1/charts/chart-1`, {
    method: 'PUT',
    headers: { ...f.headers, 'if-match': '"1"' },
    body: chartFixture('chart-1', { title: 'Must not land' }).body,
  });
  expect([refused.status, (await refused.json()).error.current.revision]).toEqual([412, 2]);
  await f.drain();
  await until('first chart event', () => stream.events.length > 0);
  expect([stream.events, f.deliveries]).toEqual([[expected(2)], [expected(2)]]);
}, 8000);

test('purging a deleted chart emits its removal and a new PUT advances past it', async () => {
  const f = await fixture();
  const stream = await f.connect();
  await f.store.delete('chart-1', 2000);
  expect(await f.store.purge(3000)).toBe(1);
  const meta = await f.store.put(chartFixture());
  await f.drain();
  await until('three chart events', () => stream.events.length >= 3);
  expect([stream.events, f.deliveries, meta.revision]).toEqual([
    [expected(2), expected(3), expected(4)],
    [expected(2), expected(3), expected(4)],
    4,
  ]);
}, 8000);

test('a throwing subscriber is logged without failing a landed write or stopping other listeners', async () => {
  const f = await fixture();
  const stream = await f.connect();
  const off = f.store.subscribe(() => {
    throw new TypeError('private listener details');
  });
  cleanup.push(off);
  const later: ChartEvent[] = [];
  cleanup.push(f.store.subscribe((event) => later.push(event)));
  const record = chartFixture('chart-1', { title: 'Landed' });
  const meta = await f.store.put(record);
  await f.drain();
  await until('healthy subscriber event', () => stream.events.length > 0);
  expect([stream.events, f.deliveries, later, (await f.store.get('chart-1'))?.meta]).toEqual([
    [expected(2)],
    [expected(2)],
    [expected(2)],
    meta,
  ]);
  expect(
    f.logs.map(({ level, msg, id, revision, errorClass }) => ({
      level,
      msg,
      id,
      revision,
      errorClass,
    })),
  ).toEqual([
    {
      level: 'error',
      msg: 'chart event listener failed',
      id: 'chart-1',
      revision: 2,
      errorClass: 'TypeError',
    },
  ]);
  expect(
    f.logs.every((record) => !JSON.stringify(record).includes('private listener details')),
  ).toBe(true);
}, 8000);

test('filing changes reach the stream without announcing a chart edit', async () => {
  const f = await fixture();
  const stream = await f.connect();
  const before = await f.store.getMeta('chart-1');
  if (!before) throw new Error('Expected a saved chart.');
  const group = await f.store.projects.create({ name: 'Transit' });
  await f.store.projects.move('chart-1', group.id);
  await f.store.projects.update(group.id, { note: 'Ridership' });
  await f.store.projects.remove(group.id);
  await f.store.delete('chart-1', 2000);
  await until('ordered delete after filing', () =>
    stream.events.some((event) => event.id === 'chart-1'),
  );
  expect([stream.events, await f.store.getMeta('chart-1')]).toEqual([
    [
      { type: 'projects' },
      { type: 'projects' },
      { type: 'projects' },
      { type: 'projects' },
      expected(2),
    ],
    { ...before, deletedAt: 2000, revision: 2 },
  ]);
}, 8000);

test('outside changes to project filing reach open libraries once without a chart save', async () => {
  const f = await fixture();
  const project = await f.store.projects.create({ name: 'Maps' });
  await f.drain();
  const before = await f.store.get('chart-1');
  if (!before) throw new Error('Expected a saved chart.');
  const stream = await f.connect();
  const path = join(f.folder, '.openstudio/projects.json');
  const external = {
    projects: [{ ...project, note: 'Edited outside' }],
    assignments: { 'chart-1': project.id },
  };
  await fs.writeFile(path, JSON.stringify(external));
  await until('outside project event', () =>
    stream.events.some((event) => event.type === 'projects'),
  );
  await f.store.projects.update(project.id, { name: 'Transit' });
  await f.drain();
  await f.store.delete('chart-1', 2000);
  await until('subsequent chart edit', () => stream.events.some((event) => event.id === 'chart-1'));
  expect([stream.events, await f.store.projects.list(), await f.store.get('chart-1')]).toEqual([
    [{ type: 'projects' }, { type: 'projects' }, expected(2)],
    [{ ...project, name: 'Transit', note: 'Edited outside' }],
    { ...before, meta: { ...before.meta, revision: 2, deletedAt: 2000, projectId: project.id } },
  ]);
}, 12000);
