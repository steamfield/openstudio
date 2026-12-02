import { expect, onTestFinished, test } from 'bun:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chartFixture } from '@openstudio/library/test/chart-fixtures';
import { createFileStore } from '../../src/file-store/file-store';
import { testApp } from '../helpers/app';

test('file writes carry origin to subscribers and the events stream, while ordinary writes do not', async () => {
  const folder = await mkdtemp(join(tmpdir(), 'studio-origin-'));
  onTestFinished(() => rm(folder, { recursive: true, force: true }));
  const store = await createFileStore(folder, { now: () => 100 });
  onTestFinished(() => store.close());
  const { app } = testApp({ store });
  const events: unknown[] = [];
  onTestFinished(store.subscribe((event) => events.push(event)));
  const response = await app.request('/_studio/v1/events');
  expect(response.status).toBe(200);
  if (!response.body) throw new Error('Missing event stream');
  const reader = response.body.getReader();
  onTestFinished(() => reader.cancel());
  const decoder = new TextDecoder();
  expect(decoder.decode((await reader.read()).value)).toBe(': ping\n\n');
  const change = {
    by: 'Claude Code',
    changes: [{ operation: 'axis.setTitle' as const, label: 'Set y axis title', ref: 'axis:y' }],
  };
  await store.put(chartFixture(), { origin: change });
  const first = { id: 'chart-1', revision: 1, change };
  expect(events).toEqual([first]);
  expect(decoder.decode((await reader.read()).value)).toBe(`data: ${JSON.stringify(first)}\n\n`);
  await store.put(chartFixture(), { expectedRevision: 1 });
  const second = { id: 'chart-1', revision: 2 };
  expect(events).toEqual([first, second]);
  expect(decoder.decode((await reader.read()).value)).toBe(`data: ${JSON.stringify(second)}\n\n`);
});
