/** Verifies how a failed save is reported: sentences, store locations and signed-out or forbidden servers. */
import { serializeProject } from '@openstudio/core/project';
import {
  StoreFullError,
  StoreStoppedError,
  StoreUnavailableError,
} from '@openstudio/library/errors';
import { createHttpStore } from '@openstudio/library/http-store';
import { chartFixture, titledChart } from '@openstudio/library/test/chart-fixtures';
import { network } from '@openstudio/test-network/node';
import { HttpResponse, http } from 'msw';
import { expect, it, onTestFinished, vi } from 'vitest';
import { createChartSession } from './chart-session';
import { id, readyChart } from './chart-session.test-support';

it('shows a fixed sentence, not the raw message, when a save fails for an unexpected reason', async () => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  onTestFinished(() => log.mockRestore());
  const { store, opened } = await readyChart();
  const session = createChartSession(
    {
      ...store,
      async put() {
        throw new TypeError("Cannot read properties of undefined (reading 'length')");
      },
    },
    opened,
    undefined,
    { kind: 'browser' },
  );
  expect(await session.save(titledChart('My edit'))).toEqual({
    status: 'failed',
    retryable: true,
    message: 'This browser could not save the chart. Try again, or download the project.',
  });
  expect(log).toHaveBeenCalledTimes(1);
});

it('refuses a save over 20 MB in UTF-8 and keeps the last saved chart', async () => {
  const { store, opened } = await readyChart();
  const before = await store.get(id);
  const session = createChartSession(store, opened, undefined, { kind: 'browser' });
  const oversize = { ...titledChart('Big'), source: [{ note: '界'.repeat(6_666_667) }] };
  expect(await session.save(oversize)).toEqual({
    status: 'failed',
    message: 'This project exceeds 20 MB. Reduce the source data before saving.',
  });
  expect(await store.get(id)).toEqual(before);
});

it.each([
  ['deleted', "This chart's file was deleted or moved."],
  ['full', 'This computer is out of disk space'],
  ['failed', "OpenStudio could not write the chart's file. Try again, or download the project."],
] as const)(
  'uses folder copy for a %s save even over a memory adapter',
  async (failure, message) => {
    const { store, opened } = await readyChart();
    const before = await store.get(id);
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    onTestFinished(() => log.mockRestore());
    if (failure === 'deleted') await store.delete(id, 300);
    const session = createChartSession(
      {
        ...store,
        async put() {
          if (failure === 'full') throw new StoreFullError('Private disk details');
          throw new Error('Private write details');
        },
      },
      opened,
      undefined,
      { kind: 'folder', path: '/charts' },
    );
    expect(await session.save(titledChart('Unsaved'))).toEqual({
      ...(failure === 'failed' && { retryable: true }),
      status: failure === 'full' ? 'full' : 'failed',
      message,
    });
    expect(await store.get(id)).toEqual(
      failure === 'deleted'
        ? {
            ...before,
            meta: { ...before?.meta, revision: opened.revision + 1, deletedAt: 300 },
          }
        : before,
    );
  },
);

it.each(['damaged', 'newer'] as const)(
  'keeping the tab may replace a %s folder file only when readable by this version',
  async (status) => {
    const { store, opened } = await readyChart();
    const raw =
      status === 'damaged'
        ? '{broken'
        : JSON.stringify({ ...titledChart('Future chart'), version: 6, writtenBy: '3.0.0' });
    const meta = await store.put(
      chartFixture(id, { status, formatVersion: status === 'damaged' ? null : 3 }, raw),
    );
    const session = createChartSession(
      store,
      opened,
      { now: () => 200, thumbnail: () => null },
      { kind: 'folder', path: '/charts' },
    );
    const project = titledChart('Kept in this tab');
    if (status === 'damaged') {
      const result = await session.overwrite(project);
      expect(result).toMatchObject({
        status: 'saved',
        meta: { revision: meta.revision + 1, title: 'Kept in this tab', status: 'ok' },
      });
      expect(await store.get(id)).toEqual({
        meta: result.status === 'saved' && result.meta,
        body: serializeProject(project),
      });
    } else {
      expect(await session.overwrite(project)).toEqual({
        status: 'failed',
        message: 'Saved by OpenStudio 3.0.0. Update this install to open it.',
      });
      expect(await store.get(id)).toEqual({ meta, body: raw });
    }
  },
);

it.each([
  ['browser', 'unavailable', 'failed'],
  ['folder', 'unavailable', 'failed'],
  ['folder', 'stopped', 'stopped'],
] as const)(
  'distinguishes a %s %s store and saves the next complete edit when requests resume',
  async (location, failure, status) => {
    const ErrorType = failure === 'stopped' ? StoreStoppedError : StoreUnavailableError;
    const { store, opened } = await readyChart();
    const before = await store.get(id);
    let stopped = true;
    const session = createChartSession(
      {
        ...store,
        async getMeta(id) {
          if (stopped) throw new ErrorType('Store request failed.');
          return store.getMeta(id);
        },
      },
      opened,
      { now: () => 200, thumbnail: () => null },
      location === 'folder' ? { kind: 'folder', path: '/charts' } : { kind: 'browser' },
    );
    expect(await session.save(titledChart('First unsaved edit'))).toEqual({
      status,
      ...(failure === 'unavailable' && { retryable: true }),
      message:
        failure === 'stopped'
          ? 'Store request failed.'
          : location === 'folder'
            ? "OpenStudio could not write the chart's file. Try again, or download the project."
            : 'This browser could not save the chart. Try again, or download the project.',
    });
    expect(await store.get(id)).toEqual(before);
    stopped = false;
    const project = titledChart('Next edit');
    const result = await session.save(project);
    expect(result).toMatchObject({
      status: 'saved',
      meta: { title: 'Next edit', revision: opened.revision + 1 },
    });
    expect(await store.get(id)).toEqual({
      meta: result.status === 'saved' && result.meta,
      body: serializeProject(project),
    });
  },
);

it('a signed-out server save keeps the edit in the stopped path', async () => {
  const { opened } = await readyChart();
  network.use(
    http.all('https://studio.example.org/*', () => new HttpResponse('any body', { status: 401 })),
  );
  const store = createHttpStore('https://studio.example.org', {
    fetch: globalThis.fetch,
    token: { currentToken: () => 'csrf', refreshToken: async () => null },
  });
  const session = createChartSession(
    store,
    opened,
    { now: () => 200, thumbnail: () => null },
    {
      kind: 'server',
      host: 'studio.example.org',
    },
  );
  expect(await session.save(opened.project)).toEqual({
    status: 'stopped',
    message: 'Signed out. Sign in again to save.',
    signedOut: true,
  });
});

it('a forbidden server save preserves the role refusal', async () => {
  const { opened } = await readyChart();
  network.use(
    http.all('https://studio.example.org/*', () =>
      HttpResponse.json(
        { error: { code: 'forbidden', message: 'Only admins can do this.' } },
        { status: 403 },
      ),
    ),
  );
  const store = createHttpStore('https://studio.example.org', {
    fetch: globalThis.fetch,
    token: { currentToken: () => 'csrf', refreshToken: async () => null },
  });
  const session = createChartSession(
    store,
    opened,
    { now: () => 200, thumbnail: () => null },
    {
      kind: 'server',
      host: 'studio.example.org',
    },
  );
  expect(await session.save(opened.project)).toEqual({
    status: 'failed',
    message: 'Only admins can do this.',
  });
});
