/** Defines the shared observable storage rules for browser and server adapters. */

import { parseProject } from '@openstudio/core/project';
import type { AssistantRecord } from '../src/assistant-record';
import { deriveMeta } from '../src/derive-meta';
import { ChartNotFoundError, StaleWriteError } from '../src/errors';
import type { ChartMeta, ChartStore } from '../src/types';
import { chartFixture, pendingChartFixture, socialChartFixture } from './chart-fixtures';

/**
 * Runs the observable chart storage contract against each adapter, comparing optional attribution
 * exactly alongside derived metadata. Callers without attribution retain the same expectations.
 */
export function describeChartStore(
  api: {
    describe: (name: string, run: () => void) => unknown;
    it: (name: string, run: () => Promise<void>) => unknown;
    expect: (actual: unknown) => {
      toBe(expected: unknown): unknown;
      toBeNull(): unknown;
      toBeUndefined(): unknown;
      toEqual(expected: unknown): unknown;
      toMatchObject(expected: object): unknown;
      rejects: {
        toBeInstanceOf(expected: typeof StaleWriteError | typeof ChartNotFoundError): unknown;
        toMatchObject(expected: object): unknown;
      };
    };
  },
  make: (env: { now: () => number }) => Promise<ChartStore> | ChartStore,
  variant: 'caller-meta' | 'derived-meta',
  options?: { attribution?: Pick<ChartMeta, 'createdBy' | 'updatedBy'> },
): void {
  const { describe, it, expect } = api;
  // The suite owns the clock: derived-meta stores take updatedAt from it, so the derived-meta
  // cases pass their own settable clock to make.
  const createStore = () => make({ now: () => 1_000 });
  // Shared cases compare bodies with what the store returned after the put, because a
  // derived-meta store may write different bytes (the file store pretty-prints).
  describe('shared core', () => {
    it("keeps a chart's size layouts at format version 5 through a put and a read", async () => {
      const store = await createStore();
      const record = socialChartFixture();
      const meta = await store.put(record);
      const stored = (await store.get(meta.id))!;
      expect([meta.formatVersion, JSON.parse(stored.body).version]).toEqual([5, 5]);
      expect(parseProject(stored.body)).toEqual(parseProject(record.body));
    });

    it('reads metadata alone, deleted charts included, and null for an unknown id', async () => {
      const store = await createStore();
      expect(await store.getMeta('chart-1')).toBeNull();
      const meta = await store.put(chartFixture('chart-1'));
      expect(await store.getMeta(meta.id)).toEqual(meta);
      await store.delete(meta.id, 50);
      expect(await store.getMeta(meta.id)).toEqual({ ...meta, revision: 2, deletedAt: 50 });
    });

    it('reads private assistant state independently, including deleted charts and copies', async () => {
      const store = await createStore();
      await expect(store.getAssistant('missing')).rejects.toBeInstanceOf(ChartNotFoundError);
      const meta = await store.put(chartFixture());
      expect(await store.getAssistant(meta.id)).toBeNull();
      const assistant: AssistantRecord = {
        sendRows: true,
        transcript: { entries: [{ role: 'you', id: 'request', text: 'Private' }] },
      };
      await store.putAssistant(meta.id, assistant);
      const read = await store.getAssistant(meta.id);
      expect(read).toEqual(assistant);
      if (read) read.transcript.entries[0].text = 'Changed by reader';
      expect(await store.getAssistant(meta.id)).toEqual(assistant);
      await store.delete(meta.id, 1);
      expect(await store.getAssistant(meta.id)).toEqual(assistant);
      await store.putAssistant(meta.id, null);
      expect(await store.getAssistant(meta.id)).toBeNull();
    });

    it('keeps, replaces and clears private assistant state without putting it in the body or metadata', async () => {
      const store = await createStore();
      const record = chartFixture();
      const first: AssistantRecord = {
        sendRows: false,
        rowChoice: 'on',
        rowScope: {
          version: 1,
          owner: 'browser',
          chart: record.meta.id,
          destination: 'openai',
          source: 'snapshot',
          via: 'public',
        },
        transcript: {
          entries: [
            { role: 'you', id: 'request', text: 'Private conversation', context: 'Selected title' },
          ],
        },
      };
      let meta = await store.put({ ...record, assistant: first });
      const body = (await store.get(meta.id))!.body;
      expect(JSON.parse(body)).toEqual(JSON.parse(record.body));
      expect(await store.get(meta.id)).toEqual({ meta, body, assistant: first });
      expect(await store.list()).toEqual([meta]);
      expect(await store.getMeta(meta.id)).toEqual(meta);
      first.transcript.entries[0].text = 'Changed by caller';
      const read = (await store.get(meta.id))!;
      if (read.assistant) read.assistant.transcript.entries[0].text = 'Changed by reader';
      const kept = {
        rowChoice: first.rowChoice,
        rowScope: first.rowScope,
        sendRows: false,
        transcript: {
          entries: [
            { role: 'you', id: 'request', text: 'Private conversation', context: 'Selected title' },
          ],
        },
      };
      meta = await store.put({ ...record, assistant: undefined });
      expect(await store.get(meta.id)).toEqual({ meta, body, assistant: kept });
      const replacement: AssistantRecord = {
        sendRows: true,
        transcript: { entries: [{ role: 'divider', id: 'new-topic', text: 'New conversation' }] },
      };
      meta = await store.put({ ...record, assistant: replacement });
      expect(await store.get(meta.id)).toEqual({ meta, body, assistant: replacement });
      await store.delete(meta.id, 50);
      await store.restore(meta.id);
      meta = { ...meta, revision: meta.revision + 2 };
      expect(await store.get(meta.id)).toEqual({ meta, body, assistant: replacement });
      meta = await store.put({ ...record, assistant: null });
      expect(await store.get(meta.id)).toEqual({ meta, body });
    });

    it('keeps the image sharing switch through chart and assistant writes, and saves off as absent', async () => {
      const store = await createStore();
      const on: AssistantRecord = {
        sendRows: false,
        sendImages: true,
        transcript: { entries: [] },
      };
      const meta = await store.put({ ...chartFixture(), assistant: on });
      expect(await store.getAssistant(meta.id)).toEqual(on);
      await store.put({ ...chartFixture(), assistant: undefined });
      expect(await store.getAssistant(meta.id)).toEqual(on);
      await store.putAssistant(meta.id, {
        sendRows: true,
        sendImages: false,
        transcript: { entries: [] },
      });
      const off = await store.getAssistant(meta.id);
      expect([off, off !== null && 'sendImages' in off]).toEqual([
        { sendRows: true, transcript: { entries: [] } },
        false,
      ]);
    });

    it('writes assistant state separately without advancing the chart revision and purges it with the chart', async () => {
      const store = await createStore();
      const record = chartFixture();
      const meta = await store.put(record);
      const body = (await store.get(meta.id))!.body;
      const assistant: AssistantRecord = { sendRows: true, transcript: { entries: [] } };
      await store.putAssistant(meta.id, assistant);
      expect(await store.get(meta.id)).toEqual({ meta, body, assistant });
      expect(await store.list()).toEqual([meta]);
      expect(await store.getMeta(meta.id)).toEqual(meta);
      await store.putAssistant(meta.id, null);
      expect(await store.get(meta.id)).toEqual({ meta, body });
      await store.putAssistant(meta.id, assistant);
      await store.delete(meta.id, 1);
      await store.purge(2);
      expect(await store.get(meta.id)).toBeNull();
      const recreated = await store.put(record);
      expect(await store.get(meta.id)).toEqual({ meta: recreated, body });
    });

    it('settles interrupted replies and retains every transcript field on read', async () => {
      const store = await createStore();
      const record = chartFixture();
      const assistant: AssistantRecord = {
        sendRows: true,
        transcript: {
          entries: [
            { role: 'you', id: 'you', text: 'Rename', context: 'Title' },
            {
              role: 'assistant',
              id: 'reply',
              text: 'Renamed',
              status: 'running',
              changes: [{ label: 'Rename', operation: 'layout.setMotion', ref: 'title' }],
            },
            {
              role: 'assistant',
              id: 'failed',
              text: '',
              status: 'providerError',
              changes: [],
              error: 'Provider unavailable',
            },
            {
              role: 'assistant',
              id: 'signup',
              text: '',
              status: 'hostEnded',
              changes: [],
              error: 'Free searches are used up.',
            },
            { role: 'divider', id: 'divider', text: 'New topic' },
          ],
        },
      };
      const meta = await store.put({ ...record, assistant });
      const body = (await store.get(meta.id))!.body;
      expect(await store.get(meta.id)).toEqual({
        meta,
        body,
        assistant: {
          ...assistant,
          transcript: {
            entries: assistant.transcript.entries.map((entry) =>
              entry.id === 'reply' ? { ...entry, status: 'stopped' } : entry,
            ),
          },
        },
      });
    });

    it('advances revisions on each write', async () => {
      const store = await createStore();
      const record = chartFixture();
      expect((await store.put(record)).revision).toBe(1);
      expect((await store.put(record, { expectedRevision: 1 })).revision).toBe(2);
      expect((await store.put(record, { expectedRevision: 2 })).revision).toBe(3);
    });

    for (const expectedRevision of [0, null]) {
      it(`refuses a write at revision ${expectedRevision} and leaves the stored record intact`, async () => {
        const store = await createStore();
        const record = chartFixture();
        const current = await store.put(record);
        const stored = await store.get(current.id);
        const put = store.put(chartFixture(current.id, { title: 'Another tab' }), {
          expectedRevision,
        });
        await expect(put).rejects.toBeInstanceOf(StaleWriteError);
        await expect(put).rejects.toMatchObject({ current });
        expect(stored?.meta).toEqual(current);
        expect(await store.get(current.id)).toEqual(stored);
      });
    }

    it('reports null metadata when the expected revision belongs to a missing chart', async () => {
      const store = await createStore();
      const record = chartFixture();
      const write = store.put(record, { expectedRevision: 1 });
      await expect(write).rejects.toBeInstanceOf(StaleWriteError);
      await expect(write).rejects.toMatchObject({ current: null });
      expect(await store.get(record.meta.id)).toBeNull();
    });

    it('advances revisions on delete and restore and retains the same body', async () => {
      const store = await createStore();
      const record = chartFixture();
      const meta = await store.put(record);
      const { body } = (await store.get(meta.id))!;
      await store.delete(meta.id, 200);
      expect(await store.get(meta.id)).toEqual({
        meta: { ...meta, deletedAt: 200, revision: 2 },
        body,
      });
      await store.restore(meta.id);
      expect(await store.get(meta.id)).toEqual({ meta: { ...meta, revision: 3 }, body });
    });

    it('rejects a conditional write against deleted metadata and only restore clears deletion', async () => {
      const store = await createStore();
      const record = chartFixture();
      const meta = await store.put(record);
      await store.delete(meta.id, 200);
      const deleted = await store.get(meta.id);
      expect(deleted?.meta.deletedAt).toBe(200);
      const write = store.put(record, { expectedRevision: deleted?.meta.revision });
      await expect(write).rejects.toBeInstanceOf(StaleWriteError);
      await expect(write).rejects.toMatchObject({ current: deleted?.meta });
      expect(await store.get(meta.id)).toEqual(deleted);
      await store.put(record);
      expect((await store.get(meta.id))?.meta.deletedAt).toBe(200);
      expect(await store.list()).toEqual([]);
      await store.restore(meta.id);
      expect((await store.list()).map(({ id }) => id)).toEqual([meta.id]);
      expect((await store.get(meta.id))?.meta.deletedAt).toBeUndefined();
    });

    it('purges both parts of only charts deleted before the cutoff', async () => {
      const store = await createStore();
      const purged = await store.put(chartFixture('purged'));
      const kept = await store.put(chartFixture('kept'));
      const live = await store.put(chartFixture('live'));
      await store.delete(purged.id, 199);
      await store.delete(kept.id, 200);
      expect(await store.purge(200)).toBe(1);
      expect(await store.get(purged.id)).toBeNull();
      expect((await store.list({ includeDeleted: true })).map(({ id }) => id).sort()).toEqual([
        'kept',
        'live',
      ]);
      expect(await store.get(kept.id)).toMatchObject({ meta: { deletedAt: 200 } });
      expect(await store.get(live.id)).toMatchObject({ meta: live });
      expect(await store.purge(200)).toBe(0);
    });

    it('lists a chart waiting for data as pending until a body with data replaces it', async () => {
      const store = await createStore();
      const pending = await store.put(pendingChartFixture(), { expectedRevision: null });
      expect(pending.pendingData).toBe(true);
      expect(await store.list()).toEqual([pending]);
      expect(await store.getMeta(pending.id)).toEqual(pending);
      const filled = await store.put(chartFixture(pending.id), {
        expectedRevision: pending.revision,
      });
      expect(filled.pendingData).toBeUndefined();
      expect(await store.list()).toEqual([filled]);
      expect(await store.getMeta(filled.id)).toEqual(filled);
    });

    it('returns copies from put, get, getMeta and list', async () => {
      const store = await createStore();
      const record = chartFixture();
      const original = await store.put(record);
      const expected = { ...original };
      const { body } = (await store.get(record.meta.id))!;
      original.title = 'put result changed';
      const result = (await store.get(record.meta.id))!;
      result.meta.title = 'get result changed';
      result.body = '{}';
      (await store.getMeta(record.meta.id))!.title = 'getMeta result changed';
      (await store.list())[0].title = 'list result changed';
      expect(await store.get(record.meta.id)).toEqual({ meta: expected, body });
    });
  });

  if (variant === 'derived-meta') {
    describe('derived meta', () => {
      it('derives the returned metadata from the stored body and the injected clock', async () => {
        const clock = { time: 1_000 };
        const store = await make({ now: () => clock.time });
        const record = chartFixture();
        record.meta = {
          ...record.meta,
          title: 'Wrong title',
          typeLabel: 'Wrong type',
          status: 'damaged',
          statusReason: 'Wrong reason',
          thumbnail: 'Wrong thumbnail',
          themeId: 'wrong-theme',
          pendingData: true,
          bytes: 1,
          createdAt: -1,
          updatedAt: -1,
        };
        const meta = await store.put(record, { expectedRevision: null });
        const stored = (await store.get(meta.id))!;
        expect(meta).toEqual({
          ...deriveMeta(record.meta.id, stored.body, null, clock.time),
          ...options?.attribution,
          revision: 1,
        });
        expect(stored).toEqual({ meta, body: stored.body });
      });

      it('marks a body waiting for data as pending even when the caller omits the flag', async () => {
        const clock = { time: 1_000 };
        const store = await make({ now: () => clock.time });
        const { pendingData: _pending, ...meta } = pendingChartFixture().meta;
        const stored = await store.put({ ...pendingChartFixture(), meta });
        const { body } = (await store.get(stored.id))!;
        expect(stored).toEqual({
          ...deriveMeta(stored.id, body, null, clock.time),
          ...options?.attribution,
          revision: 1,
        });
        expect(stored.pendingData).toBe(true);
      });

      it('advances revision and retains creation time when a later body replaces the first', async () => {
        const clock = { time: 1_000 };
        const store = await make({ now: () => clock.time });
        const first = await store.put(chartFixture());
        clock.time = 2_000;
        const second = await store.put(
          chartFixture(first.id, { title: 'Revised', createdAt: -1 }),
          {
            expectedRevision: first.revision,
          },
        );
        const stored = (await store.get(first.id))!;
        expect(second).toEqual({
          ...deriveMeta(first.id, stored.body, first, clock.time),
          ...options?.attribution,
          revision: first.revision + 1,
        });
        expect(stored).toEqual({ meta: second, body: stored.body });
      });

      it('reads back the same parsed project even when storage reformats its text', async () => {
        const clock = { time: 1_000 };
        const store = await make({ now: () => clock.time });
        const record = chartFixture();
        const meta = await store.put(record);
        const stored = (await store.get(meta.id))!;
        expect(parseProject(stored.body)).toEqual(parseProject(record.body));
        expect(stored.meta).toEqual({
          ...deriveMeta(meta.id, stored.body, null, clock.time),
          ...options?.attribution,
          revision: 1,
        });
      });

      it('lists by the advancing clock, excluding deleted charts unless requested', async () => {
        const clock = { time: 1_000 };
        const store = await make({ now: () => clock.time });
        const old = await store.put(chartFixture('old', { updatedAt: 30 }));
        clock.time = 2_000;
        const removed = await store.put(chartFixture('removed', { updatedAt: 20 }));
        clock.time = 3_000;
        const recent = await store.put(chartFixture('recent', { updatedAt: 10 }));
        await store.delete(removed.id, clock.time);
        expect(await store.list()).toEqual([recent, old]);
        expect(await store.list({ includeDeleted: true })).toEqual([
          recent,
          { ...removed, revision: removed.revision + 1, deletedAt: clock.time },
          old,
        ]);
      });
    });
    return;
  }
  describe('caller meta', () => {
    it('lists metadata newest first, excluding deleted charts unless requested', async () => {
      const store = await createStore();
      const old = await store.put(chartFixture('old', { updatedAt: 10 }));
      const removed = await store.put(chartFixture('removed', { updatedAt: 20 }));
      const recent = await store.put(chartFixture('recent', { updatedAt: 30 }));
      await store.delete(removed.id, 40);
      expect(await store.list()).toEqual([recent, old]);
      expect((await store.list({ includeDeleted: true })).map(({ id }) => id)).toEqual([
        recent.id,
        removed.id,
        old.id,
      ]);
    });

    it('returns null for an unknown id and reads back metadata and body after a put', async () => {
      const store = await createStore();
      const record = chartFixture();
      expect(await store.get(record.meta.id)).toBeNull();
      const meta = await store.put(record, { expectedRevision: null });
      expect(meta).toEqual({ ...record.meta, revision: 1 });
      expect(await store.get(meta.id)).toEqual({ meta, body: record.body });
    });

    it('returns the caller metadata after mutations to store results', async () => {
      const store = await createStore();
      const record = chartFixture();
      (await store.put(record)).title = 'put result changed';
      const result = (await store.get(record.meta.id))!;
      result.meta.title = 'get result changed';
      result.body = '{}';
      (await store.getMeta(record.meta.id))!.title = 'getMeta result changed';
      (await store.list())[0].title = 'list result changed';
      expect(await store.get(record.meta.id)).toEqual({
        meta: { ...record.meta, revision: 1 },
        body: record.body,
      });
    });
  });
}
