/** Verifies store selection and persistence for each location. */
import 'fake-indexeddb/auto';
import { createMemoryStore } from '@openstudio/library/memory-store';
import { chartFixture, titledChart } from '@openstudio/library/test/chart-fixtures';
import { expect, it, onTestFinished, vi } from 'vitest';
import { createChartSession } from '../charts/chart-session';
import { openStore } from './open-store';

it('opens the browser library when the page has no server tag', async () => {
  const opened = await openStore(new IDBFactory());
  expect({ ...opened, store: opened.store.kind }).toEqual({
    store: 'indexeddb',
    unavailableReason: null,
    location: { kind: 'browser' },
  });
  const chart = chartFixture('browser-chart');
  const meta = await opened.store.put(chart);
  expect(await opened.store.get(meta.id)).toEqual({ meta, body: chart.body });
});

it('requests persistence by browser location only when the store is durable', async () => {
  const requests: string[] = [];
  vi.stubGlobal('navigator', {
    storage: {
      persist: async () => {
        requests.push('persist');
        return true;
      },
    },
  });
  onTestFinished(() => {
    vi.unstubAllGlobals();
  });
  const store = createMemoryStore();
  const record = chartFixture('persistence');
  const meta = await store.put(record);
  const project = titledChart('Persist by location');
  const opened = { status: 'ready', id: meta.id, project, revision: meta.revision } as const;
  const folder = createChartSession(
    store,
    opened,
    { now: () => 200, thumbnail: () => null },
    { kind: 'folder', path: '/charts' },
  );
  const saved = await folder.save(project);
  expect(saved).toMatchObject({ status: 'saved' });
  expect(requests).toEqual([]);
  if (saved.status !== 'saved') throw new Error('Expected the folder save to succeed.');
  const temporary = createChartSession(
    store,
    { ...opened, revision: saved.meta.revision },
    { now: () => 300, thumbnail: () => null, unavailableReason: 'Temporary library.' },
    { kind: 'browser' },
  );
  const temporarySaved = await temporary.save(project);
  expect(temporarySaved).toMatchObject({ status: 'saved' });
  expect(requests).toEqual([]);
  if (temporarySaved.status !== 'saved') throw new Error('Expected the temporary save to succeed.');
  const browser = createChartSession(
    store,
    { ...opened, revision: temporarySaved.meta.revision },
    { now: () => 400, thumbnail: () => null },
    { kind: 'browser' },
  );
  expect(await browser.save(project)).toMatchObject({ status: 'saved' });
  expect(requests).toEqual(['persist']);
});

it('opens accounts and folder page tags as HTTP stores at their served locations', async () => {
  onTestFinished(() => {
    vi.unstubAllGlobals();
  });
  vi.stubGlobal('location', { origin: 'https://studio.example.org' });
  const requests: string[] = [];
  vi.stubGlobal('fetch', async (input: string) => {
    requests.push(String(input));
    return Response.json({ charts: [], misnamed: [] });
  });
  for (const mode of ['accounts', undefined]) {
    const tag = { token: 'csrf', folder: 'studio.example.org', version: '1', mode };
    vi.stubGlobal('document', { querySelector: () => ({ content: JSON.stringify(tag) }) });
    const opened = await openStore();
    expect({ ...opened, store: opened.store.kind, token: opened.token?.currentToken() }).toEqual({
      store: 'http',
      token: 'csrf',
      unavailableReason: null,
      location:
        mode === 'accounts'
          ? { kind: 'server', host: 'studio.example.org' }
          : { kind: 'folder', path: 'studio.example.org' },
    });
    expect(await opened.store.list()).toEqual([]);
  }
  expect(requests).toEqual(Array(2).fill('https://studio.example.org/_studio/v1/charts'));
});
