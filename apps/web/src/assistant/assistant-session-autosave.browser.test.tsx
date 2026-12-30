/** Exercises useAssistant with editor autosave: the transcript persists, restores on reopen, aborts on a chart switch and resets on import. */

import modelsRecording from '@openstudio/assistant/test/recordings/openai/acceptance-models.json';
import twoParallelCallsRecording from '@openstudio/assistant/test/recordings/openai/two-parallel-calls.json';
import { importDelimited } from '@openstudio/core/document';
import { serializeProject } from '@openstudio/core/project';
import { dataTable } from '@openstudio/core/test/generate/tables-custom';
import { recordFor } from '@openstudio/library/chart-record';
import { deleteDB } from 'idb';
import { useEffect, useRef } from 'react';
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { cleanup, render } from 'vitest-browser-react/pure';
import { chartHash, DEFAULT_ROUTE } from '../app/routes';
import { StoreProvider } from '../app/StoreProvider';
import { openChart } from '../charts/chart-session';
import { type EditorApi, EditorProvider, useEditor } from '../editor/EditorProvider';
import { LIBRARY_DB, openStore } from '../store/open-store';
import { THEMES_DB } from '../store/open-theme-store';
import { assistantChart } from '../test/assistant-projects';
import { holdAutosave } from '../test/autosave';
import { holdChartLock } from '../test/chart-lock';
import { setHash } from '../test/studio';
import type { AssistantSession, AssistantView } from './assistant-session';
import {
  CUSTOM_BASE_URL,
  createHeldStreamResponse,
  replayExchange,
  STOPPED_COPY,
  stubProviderFetch,
  TEST_KEY,
  TEST_MODEL,
} from './assistant-session.test-support';
import { KEYS_DATABASE } from './keys/vault-names';
import { sharingSource } from './row-permission';
import { useAssistant } from './useAssistant';

async function resetBrowserStorage(): Promise<void> {
  await Promise.all([deleteDB(LIBRARY_DB), deleteDB(THEMES_DB), deleteDB(KEYS_DATABASE)]);
  localStorage.clear();
}

function AssistantHarness({
  onReady,
}: {
  onReady(api: { editor: EditorApi; view: AssistantView; session: AssistantSession }): void;
}) {
  const editor = useEditor();
  const { view, session } = useAssistant();
  const latest = useRef(onReady);
  latest.current = onReady;
  useEffect(() => {
    latest.current({ editor, view, session });
  }, [editor, view, session]);
  return (
    <div>
      <p>Rows: {view.sendRows ? 'on' : 'off'}</p>
      <p>Entries: {view.transcript.entries.length}</p>
      <p>ReadOnly: {view.readOnly ? 'yes' : 'no'}</p>
      <p>Save: {editor.saveBadge.label}</p>
    </div>
  );
}

describe('useAssistant and editor autosave persistence', () => {
  it('persists transcript and rows switch through autosave and restores them on chart reopen', async () => {
    onTestFinished(async () => {
      await cleanup();
      await resetBrowserStorage();
      setHash('');
    });
    await resetBrowserStorage();
    holdAutosave();

    stubProviderFetch((request, signal) => {
      if (request.url.endsWith('/models'))
        return replayExchange(modelsRecording.exchanges[0], signal);
      return replayExchange(twoParallelCallsRecording.exchanges[1], signal);
    });

    const seeded = assistantChart();
    const { store } = await openStore();
    const meta = recordFor(seeded, null, Date.now());
    await store.put({ meta, body: serializeProject(seeded) });
    setHash(chartHash(meta.id, DEFAULT_ROUTE));

    let current: { editor: EditorApi; view: AssistantView; session: AssistantSession } | null =
      null;
    const ready = () => {
      if (!current) throw new Error('Expected AssistantHarness to be ready.');
      return current;
    };
    const firstRender = await render(
      <StoreProvider>
        <EditorProvider chartId={meta.id} route={DEFAULT_ROUTE}>
          <AssistantHarness
            onReady={(api) => {
              current = api;
            }}
          />
        </EditorProvider>
      </StoreProvider>,
    );
    await expect
      .element(firstRender.getByText('Opening your charts', { exact: true }))
      .not.toBeInTheDocument();
    await expect.poll(() => current !== null).toBe(true);

    await ready().session.connect({
      provider: 'custom',
      key: TEST_KEY,
      baseUrl: CUSTOM_BASE_URL,
      model: TEST_MODEL,
      remember: true,
    });
    ready().session.setSendRows(true);
    ready().session.send('Keep this transcript');
    await expect.poll(() => ready().view.running).toBe(false);
    await expect.element(firstRender.getByText('Rows: on', { exact: true })).toBeVisible();
    await expect.element(firstRender.getByText('Entries: 2', { exact: true })).toBeVisible();

    await expect.element(firstRender.getByText('Save: Saving', { exact: true })).toBeVisible();
    vi.advanceTimersByTime(350);
    await expect.element(firstRender.getByText('Save: Saved', { exact: true })).toBeVisible();

    const stored = await openChart(store, meta.id);
    expect(stored.status).toBe('ready');
    if (stored.status !== 'ready') throw new Error('Expected ready chart.');
    expect(stored.assistant).toEqual({
      sendRows: false,
      rowChoice: 'on',
      rowScope: {
        version: 1,
        owner: '["browser"]',
        chart: meta.id,
        destination: CUSTOM_BASE_URL,
        source: sharingSource(ready().editor.state.history.present),
        via: 'chart',
      },
      transcript: ready().view.transcript,
    });

    await cleanup();
    current = null;

    const reopened = await render(
      <StoreProvider>
        <EditorProvider chartId={meta.id} route={DEFAULT_ROUTE}>
          <AssistantHarness
            onReady={(api) => {
              current = api;
            }}
          />
        </EditorProvider>
      </StoreProvider>,
    );
    await expect
      .element(reopened.getByText('Opening your charts', { exact: true }))
      .not.toBeInTheDocument();
    await expect.element(reopened.getByText('Rows: on', { exact: true })).toBeVisible();
    await expect.element(reopened.getByText('Entries: 2', { exact: true })).toBeVisible();
    await expect.poll(() => ready().view.connection.state).toBe('connected');
    expect(ready().view.transcript).toEqual(stored.assistant?.transcript);

    await holdChartLock(meta.id, true);
    await expect.element(reopened.getByText('ReadOnly: yes', { exact: true })).toBeVisible();
    await ready().session.forget();
  });

  it('aborts on a keyed chart switch and reopens the stopped transcript', async () => {
    onTestFinished(async () => {
      await cleanup();
      await resetBrowserStorage();
      setHash('');
    });
    await resetBrowserStorage();
    holdAutosave();
    let heldSignal: AbortSignal | undefined;
    stubProviderFetch((request, signal) => {
      if (request.url.endsWith('/models'))
        return replayExchange(modelsRecording.exchanges[0], signal);
      heldSignal = signal;
      return createHeldStreamResponse(signal).response;
    });
    const { store } = await openStore();
    const chartA = assistantChart();
    const chartB = assistantChart();
    const metaA = recordFor(chartA, null, Date.now());
    const metaB = recordFor(chartB, null, Date.now());
    await store.put({ meta: metaA, body: serializeProject(chartA) });
    await store.put({ meta: metaB, body: serializeProject(chartB) });
    let current: { editor: EditorApi; view: AssistantView; session: AssistantSession } | null =
      null;
    const ready = () => {
      if (!current) throw new Error('Expected assistant.');
      return current;
    };
    const tree = (id: string) => (
      <StoreProvider>
        <EditorProvider key={id} chartId={id} route={DEFAULT_ROUTE}>
          <AssistantHarness
            onReady={(api) => {
              current = api;
            }}
          />
        </EditorProvider>
      </StoreProvider>
    );
    setHash(chartHash(metaA.id, DEFAULT_ROUTE));
    const screen = await render(tree(metaA.id));
    await expect.poll(() => current !== null).toBe(true);
    await ready().session.connect({
      provider: 'custom',
      key: TEST_KEY,
      baseUrl: CUSTOM_BASE_URL,
      model: TEST_MODEL,
      remember: false,
    });
    ready().session.send('Held on chart A');
    await expect.poll(() => heldSignal !== undefined).toBe(true);
    const stoppedTranscript = {
      entries: [
        { role: 'you', id: ready().view.transcript.entries[0].id, text: 'Held on chart A' },
        {
          role: 'assistant',
          id: ready().view.transcript.entries[1].id,
          text: '',
          changes: [],
          status: 'stopped',
          error: STOPPED_COPY,
        },
      ],
    };
    current = null;
    setHash(chartHash(metaB.id, DEFAULT_ROUTE));
    await screen.rerender(tree(metaB.id));
    await expect.poll(() => heldSignal?.aborted).toBe(true);
    await expect.poll(() => current !== null).toBe(true);
    expect(ready().view.transcript).toEqual({ entries: [] });
    await expect
      .poll(async () => {
        const saved = await openChart(store, metaA.id);
        return saved.status === 'ready' ? saved.assistant?.transcript : null;
      })
      .toEqual(stoppedTranscript);
    current = null;
    setHash(chartHash(metaA.id, DEFAULT_ROUTE));
    await screen.rerender(tree(metaA.id));
    await expect.poll(() => current !== null).toBe(true);
    expect(ready().view.transcript).toEqual(stoppedTranscript);
    await ready().session.forget();
  });

  it('keeps the conversation across import, Undo, Redo and reopening', async () => {
    onTestFinished(async () => {
      await cleanup();
      await resetBrowserStorage();
      setHash('');
    });
    await resetBrowserStorage();
    holdAutosave();

    stubProviderFetch((request, signal) => {
      if (request.url.endsWith('/models'))
        return replayExchange(modelsRecording.exchanges[0], signal);
      return replayExchange(twoParallelCallsRecording.exchanges[1], signal);
    });

    const seeded = assistantChart();
    const { store } = await openStore();
    const meta = recordFor(seeded, null, Date.now());
    await store.put({ meta, body: serializeProject(seeded) });
    setHash(chartHash(meta.id, DEFAULT_ROUTE));

    let current: { editor: EditorApi; view: AssistantView; session: AssistantSession } | null =
      null;
    const ready = () => {
      if (!current) throw new Error('Expected AssistantHarness to be ready.');
      return current;
    };
    const screen = await render(
      <StoreProvider>
        <EditorProvider chartId={meta.id} route={DEFAULT_ROUTE}>
          <AssistantHarness
            onReady={(api) => {
              current = api;
            }}
          />
        </EditorProvider>
      </StoreProvider>,
    );
    await expect
      .element(screen.getByText('Opening your charts', { exact: true }))
      .not.toBeInTheDocument();
    await expect.poll(() => current !== null).toBe(true);

    await ready().session.connect({
      provider: 'custom',
      key: TEST_KEY,
      baseUrl: CUSTOM_BASE_URL,
      model: TEST_MODEL,
      remember: false,
    });
    ready().session.setSendRows(true);
    ready().session.send('Saved before import');
    await expect.poll(() => ready().view.running).toBe(false);
    await expect.element(screen.getByText('Save: Saving', { exact: true })).toBeVisible();
    vi.advanceTimersByTime(350);
    await expect.element(screen.getByText('Save: Saved', { exact: true })).toBeVisible();
    expect(await openChart(store, meta.id)).toEqual({
      status: 'ready',
      id: meta.id,
      project: ready().editor.state.history.present,
      revision: (await store.getMeta(meta.id))?.revision,
      assistant: {
        sendRows: false,
        rowChoice: 'on',
        rowScope: {
          version: 1,
          owner: '["browser"]',
          chart: meta.id,
          destination: CUSTOM_BASE_URL,
          source: sharingSource(ready().editor.state.history.present),
          via: 'chart',
        },
        transcript: ready().view.transcript,
      },
    });

    const entries = ready().view.transcript.entries;
    const transcript = {
      entries: [
        ...entries,
        { id: expect.any(String), role: 'divider', text: 'Data changed: 4 rows to 2 rows.' },
      ],
    };
    const imported = importDelimited(
      dataTable([
        { year: 2023, company: 'Amazon', revenue: 575 },
        { year: 2024, company: 'Amazon', revenue: 638 },
      ]).csv,
      () => crypto.randomUUID(),
    );
    const result = await ready().editor.importTable(imported, {
      mode: 'replace',
      mapping: { year: 'year', company: 'company', revenue: 'revenue' },
    });
    expect(result).toEqual({ ok: true, value: undefined });

    await expect.element(screen.getByText('Rows: off', { exact: true })).toBeVisible();
    await expect.poll(() => ready().view.transcript).toEqual(transcript);
    expect(ready().view.sendRows).toBe(false);
    await expect.element(screen.getByText('Save: Saving', { exact: true })).toBeVisible();
    vi.advanceTimersByTime(350);
    await expect.element(screen.getByText('Save: Saved', { exact: true })).toBeVisible();

    expect(await openChart(store, meta.id)).toEqual({
      status: 'ready',
      id: meta.id,
      project: ready().editor.state.history.present,
      revision: (await store.getMeta(meta.id))?.revision,
      assistant: { sendRows: false, transcript },
    });
    ready().editor.undo();
    await expect
      .poll(() => ready().view.transcript.entries)
      .toEqual([
        ...entries,
        {
          id: expect.any(String),
          role: 'divider',
          text: 'Data changed: 4 rows to 2 rows. Import undone.',
        },
      ]);
    ready().editor.redo();
    await expect.poll(() => ready().view.transcript).toEqual(transcript);

    await ready().session.forget();
  });

  it('keeps the stopped reply after the lock is lost mid-reply and the chart changes outside', async () => {
    onTestFinished(async () => {
      await cleanup();
      await resetBrowserStorage();
      setHash('');
    });
    await resetBrowserStorage();
    holdAutosave();
    let heldSignal: AbortSignal | undefined;
    stubProviderFetch((request, signal) => {
      if (request.url.endsWith('/models'))
        return replayExchange(modelsRecording.exchanges[0], signal);
      heldSignal = signal;
      return createHeldStreamResponse(signal).response;
    });
    const seeded = assistantChart();
    const { store } = await openStore();
    const meta = recordFor(seeded, null, Date.now());
    await store.put({ meta, body: serializeProject(seeded) });
    setHash(chartHash(meta.id, DEFAULT_ROUTE));
    let current: { editor: EditorApi; view: AssistantView; session: AssistantSession } | null =
      null;
    const ready = () => {
      if (!current) throw new Error('Expected AssistantHarness to be ready.');
      return current;
    };
    const screen = await render(
      <StoreProvider>
        <EditorProvider chartId={meta.id} route={DEFAULT_ROUTE}>
          <AssistantHarness
            onReady={(api) => {
              current = api;
            }}
          />
        </EditorProvider>
      </StoreProvider>,
    );
    await expect
      .element(screen.getByText('Opening your charts', { exact: true }))
      .not.toBeInTheDocument();
    await expect.poll(() => current !== null).toBe(true);
    await ready().session.connect({
      provider: 'custom',
      key: TEST_KEY,
      baseUrl: CUSTOM_BASE_URL,
      model: TEST_MODEL,
      remember: false,
    });
    ready().session.send('Held while the lock drops');
    await expect.poll(() => heldSignal !== undefined).toBe(true);
    await expect.element(screen.getByText('Save: Saving', { exact: true })).toBeVisible();
    vi.advanceTimersByTime(350);
    await expect.element(screen.getByText('Save: Saved', { exact: true })).toBeVisible();

    await holdChartLock(meta.id, true);
    await expect.element(screen.getByText('ReadOnly: yes', { exact: true })).toBeVisible();
    await expect.poll(() => ready().view.running).toBe(false);
    const stopped = {
      entries: [
        {
          role: 'you',
          id: ready().view.transcript.entries[0]?.id,
          text: 'Held while the lock drops',
        },
        {
          role: 'assistant',
          id: ready().view.transcript.entries[1]?.id,
          text: '',
          changes: [],
          status: 'stopped',
          error: 'Stopped because another tab took over the chart.',
        },
      ],
    };
    expect(ready().view.transcript).toEqual(stopped);

    const base = ready().editor.state.history.present;
    const outside = assistantChart({ title: 'Changed in another tab' });
    ready().editor.dispatch({ type: 'outsideChartChanged', project: outside, base });
    await expect.poll(() => ready().editor.state.history.present).toBe(outside);
    expect(ready().view.transcript).toEqual(stopped);
  });
});
