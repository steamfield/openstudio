/** Verifies local and cross-tab library notifications. */
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import {
  type AgentChange,
  announceChartWrite,
  announceFolderChanged,
  announceLibraryChange,
  LIBRARY_CHANNEL,
  onFolderChanged,
  onLibraryChange,
  onProjectsChanged,
} from './library-events';

describe('library events', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('delivers a posted library change to a listener on another channel instance', async () => {
    const received: string[] = [];
    const unsubscribe = onLibraryChange((id) => received.push(id));
    try {
      announceLibraryChange('chart-42');
      await vi.waitFor(() => expect(received).toEqual(['chart-42']));
    } finally {
      unsubscribe();
    }
  });

  it('ignores flush messages posted on the same channel', async () => {
    const received: string[] = [];
    const unsubscribe = onLibraryChange((id) => received.push(id));
    const sender = new BroadcastChannel(LIBRARY_CHANNEL);
    try {
      // Messages from one channel arrive in order, so once the trailing change shows up the
      // flush messages ahead of it have already been delivered and ignored.
      sender.postMessage({ type: 'flush', id: 'chart-42' });
      sender.postMessage({ type: 'flushed', id: 'chart-42' });
      sender.postMessage({ type: 'changed', id: 'chart-99', revision: 3 });
      await vi.waitFor(() => expect(received).toEqual(['chart-99']));
    } finally {
      sender.close();
      unsubscribe();
    }
  });

  it('stops delivering messages after unsubscribe', async () => {
    const received: string[] = [];
    const unsubscribe = onLibraryChange((id) => received.push(id));
    const probed: string[] = [];
    const stopProbe = onLibraryChange((id) => probed.push(id));
    try {
      announceLibraryChange('chart-1');
      await vi.waitFor(() => expect(received).toEqual(['chart-1']));
      unsubscribe();
      // The probe listens on a later channel, so seeing chart-2 there means it was
      // already offered to the unsubscribed listener.
      announceLibraryChange('chart-2');
      await vi.waitFor(() => expect(probed).toEqual(['chart-1', 'chart-2']));
      expect(received).toEqual(['chart-1']);
    } finally {
      stopProbe();
    }
  });

  it('still delivers locally when BroadcastChannel is unavailable', () => {
    vi.stubGlobal('BroadcastChannel', undefined);
    const received: string[] = [];
    const unsubscribe = onLibraryChange((id) => received.push(id));
    expect(() => announceLibraryChange('chart-1')).not.toThrow();
    expect(() => unsubscribe()).not.toThrow();
    expect(received).toEqual(['chart-1']);
  });
});

it('carries known and unknown revisions and ignores malformed changes and chart-lock messages', async () => {
  const received: { id: string; revision: number | null }[] = [];
  onTestFinished(onLibraryChange((id, revision) => received.push({ id, revision })));
  const sender = new BroadcastChannel(LIBRARY_CHANNEL);
  onTestFinished(() => sender.close());
  for (const revision of ['2', -1, 0, 1.5, {}, NaN]) {
    sender.postMessage({ type: 'changed', id: 'chart-1', revision });
  }
  sender.postMessage({ type: 'changed', id: 'legacy-chart' });
  sender.postMessage({ type: 'flush', id: 'chart-1' });
  sender.postMessage({ type: 'flushed', id: 'chart-1' });
  sender.postMessage({ type: 'changed', id: 'chart-1', revision: 7 });
  sender.postMessage({ type: 'changed', id: 'chart-2', revision: null });
  await vi.waitFor(() =>
    expect(received).toEqual([
      { id: 'legacy-chart', revision: null },
      { id: 'chart-1', revision: 7 },
      { id: 'chart-2', revision: null },
    ]),
  );
  const messages: unknown[] = [];
  sender.addEventListener('message', (event) => messages.push(event.data));
  announceLibraryChange('chart-3', 8);
  announceLibraryChange('chart-4');
  await vi.waitFor(() =>
    expect(messages).toEqual([
      { type: 'changed', id: 'chart-3', revision: 8, sender: expect.any(String) },
      { type: 'changed', id: 'chart-4', revision: null, sender: expect.any(String) },
    ]),
  );
  expect(received).toEqual([
    { id: 'legacy-chart', revision: null },
    { id: 'chart-1', revision: 7 },
    { id: 'chart-2', revision: null },
    { id: 'chart-3', revision: 8 },
    { id: 'chart-4', revision: null },
  ]);
});

it('a refused local listener cannot turn a landed write into a failure or stop other listeners', async () => {
  onTestFinished(
    onLibraryChange(() => {
      throw new Error('Listener failed.');
    }),
  );
  const received: unknown[] = [];
  onTestFinished(onLibraryChange((id, revision) => received.push({ id, revision })));
  expect(() => announceLibraryChange('chart-1', 2)).not.toThrow();
  expect(received).toEqual([{ id: 'chart-1', revision: 2 }]);
});

it('server and folder writes stay local while browser writes and stream events are broadcast once', async () => {
  const messages: unknown[] = [];
  const local: unknown[] = [];
  const channel = new BroadcastChannel(LIBRARY_CHANNEL);
  onTestFinished(() => channel.close());
  channel.addEventListener('message', ({ data }) => messages.push(data));
  onTestFinished(onLibraryChange((id, revision) => local.push({ id, revision })));
  announceChartWrite('server-chart', 1, { kind: 'server', host: 'studio.example.org' });
  announceChartWrite('folder-chart', 2, { kind: 'folder', path: '/charts' });
  announceChartWrite('browser-chart', 3, { kind: 'browser' });
  announceLibraryChange('folder-chart', 2);
  await vi.waitFor(() =>
    expect(messages).toEqual([
      { type: 'changed', id: 'browser-chart', revision: 3, sender: expect.any(String) },
      { type: 'changed', id: 'folder-chart', revision: 2, sender: expect.any(String) },
    ]),
  );
  expect(local).toEqual([
    { id: 'server-chart', revision: 1 },
    { id: 'folder-chart', revision: 2 },
    { id: 'browser-chart', revision: 3 },
    { id: 'folder-chart', revision: 2 },
  ]);
});

it('folder switches stay local and foreign folder switches cannot stop this tab', async () => {
  const notices: string[] = [];
  const messages: unknown[] = [];
  const channel = new BroadcastChannel(LIBRARY_CHANNEL);
  onTestFinished(() => channel.close());
  channel.addEventListener('message', ({ data }) => messages.push(data));
  onTestFinished(onFolderChanged(() => notices.push('folder changed here')));
  announceFolderChanged();
  announceLibraryChange('barrier', 1);
  await vi.waitFor(() =>
    expect(messages).toEqual([
      { type: 'changed', id: 'barrier', revision: 1, sender: expect.any(String) },
    ]),
  );
  const delivered: string[] = [];
  onTestFinished(onLibraryChange((id) => delivered.push(id)));
  channel.postMessage({ type: 'folder-changed' });
  channel.postMessage({ type: 'changed', id: 'foreign-barrier', revision: 1 });
  await vi.waitFor(() => expect(delivered).toEqual(['foreign-barrier']));
  expect(notices).toEqual(['folder changed here']);
});

it('carries the editor locally and through the BroadcastChannel round trip', async () => {
  const editor = { id: 'bea', name: 'Bea' };
  const change: AgentChange = {
    by: 'Claude Code',
    changes: [{ operation: 'chart.setTitle', label: 'Set title' }],
  };
  const received: unknown[] = [];
  const sent: unknown[] = [];
  onTestFinished(
    onLibraryChange((id, revision, change, editor) =>
      received.push({ id, revision, change, editor }),
    ),
  );
  const channel = new BroadcastChannel(LIBRARY_CHANNEL);
  onTestFinished(() => channel.close());
  channel.addEventListener('message', ({ data }) => {
    sent.push(data);
    channel.postMessage({ ...data, sender: 'another-tab', id: 'round-trip' });
  });
  announceLibraryChange('local', 2, change, editor);
  await vi.waitFor(() =>
    expect(received).toEqual([
      { id: 'local', revision: 2, change, editor },
      { id: 'round-trip', revision: 2, change, editor },
    ]),
  );
  expect(sent).toEqual([
    { type: 'changed', id: 'local', revision: 2, change, editor, sender: expect.any(String) },
  ]);
});

it.each([
  { id: 12, name: 'Bea' },
  { id: 'bea', name: 12 },
])('drops malformed editor %j while keeping the change', async (editor) => {
  const change: AgentChange = {
    by: 'Claude Code',
    changes: [{ operation: 'chart.setTitle', label: 'Set title' }],
  };
  const received: unknown[] = [];
  onTestFinished(
    onLibraryChange((id, revision, change, editor) =>
      received.push({ id, revision, change, editor }),
    ),
  );
  const channel = new BroadcastChannel(LIBRARY_CHANNEL);
  onTestFinished(() => channel.close());
  Reflect.apply(announceLibraryChange, undefined, ['local', 2, change, editor]);
  channel.postMessage({ type: 'changed', id: 'chart-1', revision: 2, change, editor });
  await vi.waitFor(() =>
    expect(received).toEqual([
      { id: 'local', revision: 2, change, editor: undefined },
      { id: 'chart-1', revision: 2, change, editor: undefined },
    ]),
  );
});

it('broadcast filing refreshes project views separately from chart edits', async () => {
  const changes: string[] = [];
  onTestFinished(onProjectsChanged(() => changes.push('filing')));
  onTestFinished(onLibraryChange((id) => changes.push(id)));
  const sender = new BroadcastChannel(LIBRARY_CHANNEL);
  onTestFinished(() => sender.close());
  sender.postMessage({ type: 'projects' });
  sender.postMessage({ type: 'changed', id: 'next', revision: 2 });
  await vi.waitFor(() => expect(changes).toEqual(['filing', 'next']));
});
