/** Folder events through the real server, session, history and autosave. */
import { newProject, parseProject, type StudioProject } from '@openstudio/core/project';
import { revenueSpec } from '@openstudio/core/samples/patterns';
import { chartOf } from '@openstudio/core/spec-kind';
import { chartTitle } from '@openstudio/library/chart-record';
import { expect, onTestFinished, test, vi } from 'vitest';
import { parseAppRoute } from '../app/routes';
import { announceLibraryChange, onLibraryChange, onStoreReconnect } from '../charts/library-events';
import { openStore } from '../store/open-store';
import { addTypedNote, annotationRow } from '../test/annotate-step';
import { holdAutosave, saveStatus } from '../test/autosave';
import { holdChartLock } from '../test/chart-lock';
import { renameDocument } from '../test/document-menu';
import { renderStudio } from '../test/studio';
import { expectTooltip } from '../test/tooltip';
import { AUTOSAVE_DELAY_MS } from './autosave';

type Studio = Awaited<ReturnType<typeof renderStudio>>;
function pretty(project: StudioProject) {
  return JSON.stringify(project, null, 2);
}
function titled(project: StudioProject, title: string): StudioProject {
  return { ...project, spec: { ...project.spec, chrome: { ...project.spec.chrome, title } } };
}
function path() {
  const route = parseAppRoute(location.hash);
  if (route.name !== 'chart') throw new Error('Expected an open chart.');
  return `charts/${route.id}.studio.json`;
}
function title(studio: Studio, name: string) {
  return studio.getByRole('button', { name: `${name}, document menu`, exact: true });
}

// The trailing store read is also an ordering barrier: it forces the watcher to reconcile
// the file, then the real SSE event must arrive before a negative UI assertion counts.
async function outsideWrite(studio: Studio, project: StudioProject) {
  if (!studio.local) throw new Error('Expected a local server.');
  const received = Promise.withResolvers<void>();
  const route = parseAppRoute(location.hash);
  const unsubscribe = onLibraryChange((id) => {
    if (route.name === 'chart' && id === route.id) received.resolve();
  });
  onTestFinished(unsubscribe);
  await studio.local.writeFile(path(), pretty(project));
  const response = await studio.local.request('/charts');
  expect(response.status).toBe(200);
  await received.promise;
  unsubscribe();
}

interface RequestTrace {
  readonly requests: { method: string; path: string }[];
  /** Starts the trace once the chart's open-time reads have finished. */
  start(): Promise<void>;
}

// A folder session reads its chart when it opens and again after subscribing, and the events
// stream's first connection asks a subscribed session to check once more. Whether that third
// read happens depends on whether the session subscribed before the stream connected, so a
// trace starts only once the reconnect was announced and a chart read that began after it has
// finished with none in flight: the reconnect's own read, or the subscribe read when the
// session subscribed later. The trace then holds only the requests the test's own steps cause.
function traceRequests(
  afterResponse: (init: RequestInit | undefined) => Promise<void> = async () => {},
): RequestTrace {
  const requests: { method: string; path: string }[] = [];
  let tracing = false;
  let reconnected = false;
  let chartReads = 0;
  let readsAfterReconnect = 0;
  let readsInFlight = 0;
  onTestFinished(onStoreReconnect(() => (reconnected = true)));
  const network = globalThis.fetch.bind(globalThis);
  const fetch = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const path = new URL(String(input), location.origin).pathname;
    const method = init?.method ?? 'GET';
    const chartRead = method === 'GET' && /^\/_studio\/v1\/charts\/[^/]+$/.test(path);
    // A chart read ends with its assistant record's read, which follows a found chart.
    const assistantRead =
      method === 'GET' && /^\/_studio\/v1\/charts\/[^/]+\/assistant$/.test(path);
    if (tracing) requests.push({ method, path });
    else if (chartRead) {
      chartReads += 1;
      if (reconnected) readsAfterReconnect += 1;
      readsInFlight += 1;
    }
    let found = false;
    try {
      const response = await network(input, init);
      found = response.ok;
      if (tracing) await afterResponse(init);
      return response;
    } finally {
      if (!tracing && ((chartRead && !found) || assistantRead)) readsInFlight -= 1;
    }
  });
  onTestFinished(() => fetch.mockRestore());
  return {
    requests,
    async start() {
      await expect
        .poll(() => ({
          reconnected,
          settled: chartReads >= 2 && readsAfterReconnect >= 1 && readsInFlight === 0,
        }))
        .toEqual({ reconnected: true, settled: true });
      tracing = true;
    },
  };
}

test('an outside edit updates the saved canvas and Undo restores the previous chart as one named step', async () => {
  const initial = newProject(structuredClone(revenueSpec));
  const original = chartTitle(initial.spec);
  const studio = await renderStudio({ store: 'local', project: initial });
  await expect.element(title(studio, original)).toBeVisible();
  await expect
    .element(studio.getByRole('img', { name: new RegExp(original) }).first())
    .toBeInTheDocument();
  await outsideWrite(studio, titled(initial, 'Written outside'));
  await expect.element(title(studio, 'Written outside')).toBeVisible();
  await expect
    .element(studio.getByRole('img', { name: /Written outside/ }).first())
    .toBeInTheDocument();
  const undo = studio.getByRole('button', { name: 'Undo', exact: true });
  await expectTooltip(studio, undo, /^Undo: change made outside the editor$/);
  await expect.element(saveStatus(studio)).toHaveTextContent('Saved');
  await undo.click();
  await expect.element(title(studio, original)).toBeVisible();
  await expect.element(undo).toBeDisabled();
  await expect.element(saveStatus(studio)).toHaveTextContent('Saved');
  expect(await studio.local?.readFile(path())).toBe(pretty(initial));
  if (!studio.local) throw new Error('Expected a local server.');
  await studio.local.stop();
  await studio.local.writeFile(path(), pretty(titled(initial, 'Written while disconnected')));
  await studio.local.restart();
  await expect.element(title(studio, 'Written while disconnected')).toBeVisible();
  await expect
    .element(studio.getByRole('img', { name: /Written while disconnected/ }).first())
    .toBeInTheDocument();
  await expectTooltip(studio, undo, /^Undo: change made outside the editor$/);
});

test('an own save keeps its editor undo step when its event arrives before the save response', async () => {
  const initial = newProject(structuredClone(revenueSpec));
  const responseReady = Promise.withResolvers<void>();
  const release = Promise.withResolvers<void>();
  onTestFinished(() => release.resolve());
  const trace = traceRequests(async (init) => {
    if (init?.method === 'PUT') {
      responseReady.resolve();
      await release.promise;
    }
  });
  const studio = await renderStudio({ store: 'local', hash: '#/data', project: initial });
  await trace.start();
  const event = Promise.withResolvers<void>();
  onTestFinished(onLibraryChange(() => event.resolve()));
  await renameDocument(studio, 'Saved by this editor');
  await responseReady.promise;
  await event.promise;
  const undo = studio.getByRole('button', { name: 'Undo', exact: true });
  await expect.element(undo).toHaveAccessibleDescription('Rename to “Saved by this editor”');
  release.resolve();
  await expect.element(saveStatus(studio)).toHaveTextContent('Saved');
  await expectTooltip(studio, undo, /^Undo: rename to “Saved by this editor”$/);
  const route = parseAppRoute(location.hash);
  if (route.name !== 'chart') throw new Error('Expected an open chart.');
  expect(trace.requests).toEqual([
    { method: 'GET', path: `/_studio/v1/charts/${route.id}/meta` },
    { method: 'PUT', path: `/_studio/v1/charts/${route.id}` },
  ]);
  await undo.click();
  await expect.element(title(studio, chartTitle(initial.spec))).toBeVisible();
});

test('unsaved edits survive an outside event and the next save reports the folder conflict', async () => {
  const initial = newProject(structuredClone(revenueSpec));
  const trace = traceRequests();
  const studio = await renderStudio({ store: 'local', hash: '#/data', project: initial });
  await trace.start();
  holdAutosave();
  await renameDocument(studio, 'Unsaved in this tab');
  // Check before any waiting assertion advances the held autosave delay.
  expect(
    title(studio, 'Unsaved in this tab')
      .elements()
      .map((element) => element.getAttribute('aria-label')),
  ).toEqual(['Unsaved in this tab, document menu']);
  expect(await studio.local?.readFile(path())).toBe(pretty(initial));
  // Observe the outside write after the dirty edit, excluding open-time reads.
  trace.requests.length = 0;
  const outside = titled(initial, 'Outside while dirty');
  await outsideWrite(studio, outside);
  expect(trace.requests).toEqual([{ method: 'GET', path: '/_studio/v1/charts' }]);
  expect(
    title(studio, 'Unsaved in this tab')
      .elements()
      .map((element) => element.getAttribute('aria-label')),
  ).toEqual(['Unsaved in this tab, document menu']);
  window.dispatchEvent(new PageTransitionEvent('pagehide'));
  // Drop the held debounce: only the pagehide request can complete this save.
  vi.useRealTimers();
  const notice = studio.getByRole('region', { name: 'Notification' });
  await expect
    .element(notice)
    .toHaveTextContent(
      "This chart's file was changed outside this tab.Load the newer versionKeep this tab's version",
    );
  expect(await studio.local?.readFile(path())).toBe(pretty(outside));
});

test('a stopped edit saves after reconnect with no new edit and clears the stopped notice', async () => {
  const initial = newProject(structuredClone(revenueSpec));
  const studio = await renderStudio({ store: 'local', hash: '#/data', project: initial });
  if (!studio.local) throw new Error('Expected a local server.');
  await studio.local.stop();
  await renameDocument(studio, 'Retry this edit');
  await expect.element(saveStatus(studio)).toHaveTextContent('Not saved');
  const notice = studio.getByRole('region', { name: 'Notification' });
  await expect
    .element(notice)
    .toHaveTextContent(
      'OpenStudio on this computer stoppedStart it again; your edits are kept in this tab.',
    );
  expect(await studio.local.readFile(path())).toBe(pretty(initial));
  await studio.local.restart();
  await expect.element(saveStatus(studio)).toHaveTextContent('Saved');
  await expect.element(notice).not.toBeInTheDocument();
  expect(await studio.local.readFile(path())).toBe(pretty(titled(initial, 'Retry this edit')));
});

test('an outside event during an in-flight save waits for the save to settle before reloading', async () => {
  const initial = newProject(structuredClone(revenueSpec));
  let intercept = false;
  const network = globalThis.fetch.bind(globalThis);
  const responseReady = Promise.withResolvers<void>();
  const release = Promise.withResolvers<void>();
  onTestFinished(() => release.resolve());
  const fetch = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const response = await network(input, init);
    if (intercept && init?.method === 'PUT') {
      responseReady.resolve();
      await release.promise;
    }
    return response;
  });
  onTestFinished(() => fetch.mockRestore());
  const studio = await renderStudio({ store: 'local', hash: '#/data', project: initial });
  intercept = true;
  await renameDocument(studio, 'Save in flight');
  await responseReady.promise;
  const outside = titled(initial, 'Outside after write');
  await outsideWrite(studio, outside);
  expect(
    title(studio, 'Save in flight')
      .elements()
      .map((element) => element.getAttribute('aria-label')),
  ).toEqual(['Save in flight, document menu']);
  const route = parseAppRoute(location.hash);
  if (route.name !== 'chart') throw new Error('Expected an open chart.');
  // The stream and another writer's channel can deliver older announcements after newer ones.
  announceLibraryChange(route.id, 2);

  release.resolve();
  await expect.element(title(studio, 'Outside after write')).toBeVisible();
  await expect.element(saveStatus(studio)).toHaveTextContent('Saved');
  await studio.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect.element(title(studio, 'Save in flight')).toBeVisible();
});

test('an outside write keeps typed text in a focused commit-on-blur field', async () => {
  const initial = newProject(structuredClone(revenueSpec));
  const studio = await renderStudio({
    store: 'local',
    project: initial,
    hash: '#/visualize/annotate',
  });
  const alt = studio.getByRole('textbox', { name: 'Alt text', exact: true });
  await alt.fill('The author is still typing this description');
  const matchingDraft = titled(initial, 'Outside matched the typed draft');
  matchingDraft.spec.a11y = {
    ...matchingDraft.spec.a11y,
    description: 'The author is still typing this description',
  };
  await outsideWrite(studio, matchingDraft);
  await expect.element(title(studio, 'Outside matched the typed draft')).toBeVisible();
  await expect.element(alt).toHaveValue('The author is still typing this description');
  const conflictingDraft = titled(initial, 'Outside during typing');
  conflictingDraft.spec.a11y = {
    ...conflictingDraft.spec.a11y,
    description: 'Another description from the file',
  };
  await outsideWrite(studio, conflictingDraft);
  await expect.element(title(studio, 'Outside during typing')).toBeVisible();
  await expect.element(alt).toHaveValue('The author is still typing this description');
  await studio.userEvent.tab();
  await expect.element(saveStatus(studio)).toHaveTextContent('Saved');
  const saved = await studio.local?.readFile(path());
  expect(saved && JSON.parse(saved)).toEqual({
    ...titled(initial, 'Outside during typing'),
    spec: {
      ...titled(initial, 'Outside during typing').spec,
      a11y: {
        ...initial.spec.a11y,
        description: 'The author is still typing this description',
      },
    },
  });
});

test('an outside write leaves Import and its pasted table open', async () => {
  const initial = newProject(structuredClone(revenueSpec));
  const studio = await renderStudio({ store: 'local', project: initial, hash: '#/data' });
  await studio.getByRole('button', { name: 'Import data', exact: true }).click();
  const dialog = studio.getByRole('dialog', { name: 'Start with your data', exact: true });
  const paste = dialog.getByRole('textbox', { name: 'Or paste data', exact: true });
  await paste.fill('region,value\nNorth,3\nSouth,8');
  await outsideWrite(studio, titled(initial, 'Outside with Import open'));
  await expect
    .element(
      studio.getByRole('button', {
        name: 'Outside with Import open, document menu',
        exact: true,
        includeHidden: true,
      }),
    )
    .toBeInTheDocument();
  await expect.element(dialog).toBeVisible();
  await expect.element(paste).toHaveValue('region,value\nNorth,3\nSouth,8');
  await studio.userEvent.keyboard('{Escape}');
  await expect.element(title(studio, 'Outside with Import open')).toBeVisible();
});

test('a reload clears the old redo and Undo and Redo describe exactly the outside change', async () => {
  const initial = newProject(structuredClone(revenueSpec));
  const studio = await renderStudio({ store: 'local', hash: '#/data', project: initial });
  await renameDocument(studio, 'First edit');
  await expect.element(saveStatus(studio)).toHaveTextContent('Saved');
  await renameDocument(studio, 'Second edit');
  await expect.element(saveStatus(studio)).toHaveTextContent('Saved');
  const undo = studio.getByRole('button', { name: 'Undo', exact: true });
  const redo = studio.getByRole('button', { name: 'Redo', exact: true });
  await undo.click();
  await expect.element(saveStatus(studio)).toHaveTextContent('Saved');
  await expect.element(redo).toHaveAccessibleDescription('Rename to “Second edit”');
  await outsideWrite(studio, titled(initial, 'Outside after undo'));
  await expect.element(title(studio, 'Outside after undo')).toBeVisible();
  await expect.element(undo).toHaveAccessibleDescription('change made outside the editor');
  await expect.element(redo).toHaveAccessibleDescription('Nothing to redo');
  await expect.element(redo).toBeDisabled();
  await undo.click();
  await expect.element(title(studio, 'First edit')).toBeVisible();
  await expect.element(undo).toHaveAccessibleDescription('Rename to “First edit”');
  await expect.element(redo).toHaveAccessibleDescription('change made outside the editor');
  await redo.click();
  await expect.element(title(studio, 'Outside after undo')).toBeVisible();
  await expect.element(undo).toHaveAccessibleDescription('change made outside the editor');
  await expect.element(redo).toHaveAccessibleDescription('Nothing to redo');
});

test('a folder viewer follows the owner save with Undo and Redo unavailable', async () => {
  const initial = newProject(structuredClone(revenueSpec));
  const studio = await renderStudio({ store: 'local', hash: '#/data', project: initial });
  const route = parseAppRoute(location.hash);
  if (route.name !== 'chart') throw new Error('Expected an open chart.');
  await holdChartLock(route.id, true);
  await expect
    .element(studio.getByRole('button', { name: 'Take over', exact: true }))
    .toBeVisible();
  const undo = studio.getByRole('button', { name: 'Undo', exact: true });
  const redo = studio.getByRole('button', { name: 'Redo', exact: true });
  await expect.element(undo).toHaveAccessibleDescription('Nothing to undo');
  const { store } = await openStore();
  const record = await store.get(route.id);
  if (!record) throw new Error('Expected the saved chart.');
  const owner = titled(initial, 'Saved by the owning tab');
  await store.put(
    { meta: record.meta, body: pretty(owner) },
    { expectedRevision: record.meta.revision },
  );
  await expect.element(title(studio, 'Saved by the owning tab')).toBeVisible();
  await expect.element(undo).toBeDisabled();
  await expect.element(undo).toHaveAccessibleDescription('Nothing to undo');
  await expect.element(redo).toBeDisabled();
  await expect.element(redo).toHaveAccessibleDescription('Nothing to redo');
});

test('Keep pressed while stopped retries the overwrite and clears the conflict after reconnect', async () => {
  const initial = newProject(structuredClone(revenueSpec));
  const studio = await renderStudio({ store: 'local', hash: '#/data', project: initial });
  if (!studio.local) throw new Error('Expected a local server.');
  holdAutosave();
  await renameDocument(studio, 'Keep this version through restart');
  await outsideWrite(studio, titled(initial, 'Conflicting outside version'));
  window.dispatchEvent(new PageTransitionEvent('pagehide'));
  // Drop the held debounce: only the pagehide request can complete this save.
  vi.useRealTimers();
  const notice = studio.getByRole('region', { name: 'Notification' });
  const keep = notice.getByRole('button', { name: "Keep this tab's version", exact: true });
  await expect.element(keep).toBeVisible();
  await studio.local.stop();
  await keep.click();
  await expect.element(saveStatus(studio)).toHaveTextContent('Not saved');
  await expect
    .element(notice.getByText('OpenStudio on this computer stopped', { exact: true }))
    .toBeVisible();
  await studio.local.restart();
  await expect.element(saveStatus(studio)).toHaveTextContent('Saved');
  await expect.element(notice).not.toBeInTheDocument();
  expect(await studio.local.readFile(path())).toBe(
    pretty(titled(initial, 'Keep this version through restart')),
  );
});

test('an outside write loses no LiveInput frame racing the autosave debounce and completion', async () => {
  const initial = newProject(structuredClone(revenueSpec));
  const responseReady = Promise.withResolvers<void>();
  const release = Promise.withResolvers<void>();
  onTestFinished(() => release.resolve());
  let holdPut = false;
  let trackReload = false;
  const reloads: string[] = [];
  const network = globalThis.fetch.bind(globalThis);
  const fetch = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = new URL(String(input), location.origin);
    if (trackReload && (init?.method ?? 'GET') === 'GET' && /\/charts\/[^/]+$/.test(url.pathname))
      reloads.push(url.pathname);
    const response = await network(input, init);
    if (holdPut && init?.method === 'PUT') {
      holdPut = false;
      const read = response.text.bind(response);
      const text = vi.spyOn(response, 'text').mockImplementation(async () => {
        const result = await read();
        responseReady.resolve();
        await release.promise;
        return result;
      });
      onTestFinished(() => text.mockRestore());
    }
    return response;
  });
  onTestFinished(() => fetch.mockRestore());
  const studio = await renderStudio({
    store: 'local',
    project: initial,
    hash: '#/visualize/annotate',
  });
  const description = studio.getByRole('textbox', { name: 'Description', exact: true });
  holdAutosave();
  vi.useFakeTimers({
    toFake: ['setTimeout', 'clearTimeout', 'requestAnimationFrame', 'cancelAnimationFrame'],
  });
  await description.fill('First frame');
  vi.advanceTimersToNextFrame();
  await expect.element(saveStatus(studio)).toHaveTextContent('Saving');
  holdPut = true;
  vi.advanceTimersByTime(350);
  await responseReady.promise;
  await description.fill('Last frame must survive');
  release.resolve();
  vi.advanceTimersToNextFrame();
  await expect.element(description).toHaveValue('Last frame must survive');
  trackReload = true;
  await outsideWrite(studio, titled(initial, 'Outside while the next frame is unsaved'));
  expect(reloads).toEqual([]);
  window.dispatchEvent(new PageTransitionEvent('pagehide'));
  // Drop the held debounce: only the pagehide request can complete this save.
  vi.useRealTimers();
  await expect
    .element(studio.getByRole('region', { name: 'Notification' }))
    .toHaveTextContent(
      "This chart's file was changed outside this tab.Load the newer versionKeep this tab's version",
    );
  await expect.element(description).toHaveValue('Last frame must survive');
});

test('a write whose response was lost is saved on reconnect without another revision', async () => {
  const initial = newProject(structuredClone(revenueSpec));
  const project = titled(initial, 'Landed before the response was lost');
  let loseResponse = false;
  const network = globalThis.fetch.bind(globalThis);
  const fetch = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const response = await network(input, init);
    if (loseResponse && init?.method === 'PUT') {
      loseResponse = false;
      await response.body?.cancel();
      throw new TypeError('The connection closed before the save response arrived.');
    }
    return response;
  });
  onTestFinished(() => fetch.mockRestore());
  const studio = await renderStudio({ store: 'local', hash: '#/data', project: initial });
  if (!studio.local) throw new Error('Expected a local server.');
  loseResponse = true;
  await renameDocument(studio, 'Landed before the response was lost');
  await expect.element(saveStatus(studio)).toHaveTextContent('Not saved');
  expect(await studio.local.readFile(path())).toBe(pretty(project));
  const route = parseAppRoute(location.hash);
  if (route.name !== 'chart') throw new Error('Expected an open chart.');
  const before = await (await studio.local.request(`/charts/${route.id}`)).json();
  await studio.local.stop();
  await studio.local.restart();
  await expect.element(saveStatus(studio)).toHaveTextContent('Saved');
  await expect
    .element(studio.getByRole('region', { name: 'Notification' }))
    .not.toBeInTheDocument();
  expect(await (await studio.local.request(`/charts/${route.id}`)).json()).toEqual(before);
});

test('reconnect clears a stopped notice without writing when Undo restored the saved project', async () => {
  const initial = newProject(structuredClone(revenueSpec));
  const studio = await renderStudio({ store: 'local', hash: '#/data', project: initial });
  if (!studio.local) throw new Error('Expected a local server.');
  const route = parseAppRoute(location.hash);
  if (route.name !== 'chart') throw new Error('Expected an open chart.');
  const before = await (await studio.local.request(`/charts/${route.id}`)).json();
  await studio.local.stop();
  await renameDocument(studio, 'This stopped edit will be undone');
  await expect.element(saveStatus(studio)).toHaveTextContent('Not saved');
  holdAutosave();
  await studio.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect.element(title(studio, chartTitle(initial.spec))).toBeVisible();
  await studio.local.restart();
  await expect
    .element(studio.getByRole('region', { name: 'Notification' }))
    .not.toBeInTheDocument();
  await expect.element(saveStatus(studio)).toHaveTextContent('Saved');
  expect(await (await studio.local.request(`/charts/${route.id}`)).json()).toEqual(before);
});

test('a conditional PUT conflict adopts an identical project that already landed', async () => {
  const initial = newProject(structuredClone(revenueSpec));
  let race = false;
  const statuses: number[] = [];
  const network = globalThis.fetch.bind(globalThis);
  const fetch = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    if (race && init?.method === 'PUT') {
      race = false;
      const headers = new Headers(init.headers);
      headers.set('If-Match', '*');
      const landed = await network(input, { ...init, headers });
      statuses.push(landed.status);
      await landed.body?.cancel();
      const stale = await network(input, init);
      statuses.push(stale.status);
      return stale;
    }
    return network(input, init);
  });
  onTestFinished(() => fetch.mockRestore());
  const studio = await renderStudio({ store: 'local', hash: '#/data', project: initial });
  if (!studio.local) throw new Error('Expected a local server.');
  race = true;
  await renameDocument(studio, 'The identical project landed first');
  await expect.element(saveStatus(studio)).toHaveTextContent('Saved');
  expect(statuses).toEqual([200, 412]);
  const route = parseAppRoute(location.hash);
  if (route.name !== 'chart') throw new Error('Expected an open chart.');
  const meta = await (await studio.local.request(`/charts/${route.id}/meta`)).json();
  expect({ revision: meta.revision, body: await studio.local.readFile(path()) }).toEqual({
    revision: 2,
    body: pretty(titled(initial, 'The identical project landed first')),
  });
  await renameDocument(studio, 'Saved after adopting the landed revision');
  await expect.element(saveStatus(studio)).toHaveTextContent('Saved');
  const next = await (await studio.local.request(`/charts/${route.id}/meta`)).json();
  expect({ revision: next.revision, body: await studio.local.readFile(path()) }).toEqual({
    revision: 3,
    body: pretty(titled(initial, 'Saved after adopting the landed revision')),
  });
});

test('focusing an untouched commit-on-blur field accepts its outside value and blur writes nothing', async () => {
  const initial = newProject(structuredClone(revenueSpec));
  let tracking = false;
  const requests: { method: string; path: string }[] = [];
  const network = globalThis.fetch.bind(globalThis);
  const fetch = vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) => {
    if (tracking)
      requests.push({
        method: init?.method ?? 'GET',
        path: new URL(String(input), location.origin).pathname,
      });
    return network(input, init);
  });
  onTestFinished(() => fetch.mockRestore());
  const studio = await renderStudio({
    store: 'local',
    project: initial,
    hash: '#/visualize/annotate',
  });
  if (!studio.local) throw new Error('Expected a local server.');
  const alt = studio.getByRole('textbox', { name: 'Alt text', exact: true });
  await expect.element(alt).toHaveValue('');
  await alt.click();
  await expect.element(alt).toHaveFocus();
  const outside = titled(initial, 'Outside changed the untouched field');
  outside.spec.a11y = { ...outside.spec.a11y, description: 'This description was written outside' };
  await outsideWrite(studio, outside);
  await expect.element(title(studio, 'Outside changed the untouched field')).toBeVisible();
  const route = parseAppRoute(location.hash);
  if (route.name !== 'chart') throw new Error('Expected an open chart.');
  const before = await (await studio.local.request(`/charts/${route.id}`)).json();
  holdAutosave();
  tracking = true;
  await studio.userEvent.tab();
  vi.advanceTimersByTime(AUTOSAVE_DELAY_MS);
  await expect.element(alt).toHaveValue('This description was written outside');
  tracking = false;
  expect(requests).toEqual([]);
  expect(await (await studio.local.request(`/charts/${route.id}`)).json()).toEqual(before);
  expect(await studio.local.readFile(path())).toBe(pretty(outside));
});

test('outside writes keep a present selected note and clear a removed selection even when the note returns', async () => {
  const studio = await renderStudio({ store: 'local', hash: '#/visualize/annotate' });
  if (!studio.local) throw new Error('Expected a local server.');
  await addTypedNote(studio, {
    kind: 'Text',
    anchors: ['2022-01-01', '300'],
    text: 'Selected note',
  });
  await addTypedNote(studio, { kind: 'Text', anchors: ['2023-01-01', '450'], text: 'Other note' });
  await studio.getByRole('button', { name: 'Add with values', exact: true }).click();
  await expect.element(saveStatus(studio)).toHaveTextContent('Saved');
  const saved = parseProject(await studio.local.readFile(path()));
  const chart = chartOf(saved.spec);
  if (!chart) throw new Error('Expected an annotated chart.');
  const selected = chart.annotations?.find(
    (note) => note.type === 'text' && note.text === 'Selected note',
  );
  if (!selected?.id) throw new Error('Expected the selected note to have an id.');
  await annotationRow(studio, 'Selected note').click();
  const fields = studio.getByRole('textbox', { name: 'Text', exact: true });
  await expect
    .element(annotationRow(studio, 'Selected note'))
    .toHaveAttribute('aria-selected', 'true');
  await expect.element(fields).toHaveValue('Selected note');
  const kept = {
    ...saved,
    spec: {
      ...chart,
      annotations: [selected],
      chrome: { ...chart.chrome, title: 'Outside kept the selected note' },
    },
  };
  await outsideWrite(studio, kept);
  await expect.element(title(studio, 'Outside kept the selected note')).toBeVisible();
  await expect
    .element(annotationRow(studio, 'Selected note'))
    .toHaveAttribute('aria-selected', 'true');
  await expect.element(fields).toHaveValue('Selected note');
  const removed = {
    ...saved,
    spec: {
      ...chart,
      annotations: [],
      chrome: { ...chart.chrome, title: 'Outside removed the selected note' },
    },
  };
  await outsideWrite(studio, removed);
  await expect.element(title(studio, 'Outside removed the selected note')).toBeVisible();
  await expect.element(studio.getByText('No notes yet.', { exact: true })).toBeVisible();
  await expect.element(fields).not.toBeInTheDocument();
  const returned = {
    ...saved,
    spec: { ...chart, chrome: { ...chart.chrome, title: 'Outside restored both notes' } },
  };
  await outsideWrite(studio, returned);
  await expect.element(title(studio, 'Outside restored both notes')).toBeVisible();
  await expect
    .element(annotationRow(studio, 'Selected note'))
    .toHaveAttribute('aria-selected', 'false');
  await expect
    .element(annotationRow(studio, 'Other note'))
    .toHaveAttribute('aria-selected', 'false');
  await expect.element(fields).not.toBeInTheDocument();
});

test('an outside reload closes the stale fix preview and shows the reloaded chart', async () => {
  const initial = newProject({ ...revenueSpec, theme: { fonts: { sizes: { axisTick: 8 } } } });
  const studio = await renderStudio({ store: 'local', hash: '#/publish', project: initial });
  const check = studio
    .getByRole('region', { name: 'Checks', exact: true })
    .getByRole('listitem')
    .filter({
      hasText: 'Axis labels are smaller than the 12px editorial target.',
    });
  await check.getByRole('button', { name: 'Preview fix', exact: true }).click();
  const dialog = studio.getByRole('dialog', { name: 'Review the improvement', exact: true });
  await expect
    .element(dialog.getByRole('button', { name: 'Apply improvement', exact: true }))
    .toBeEnabled();
  await outsideWrite(studio, titled(initial, 'Outside the fix preview'));
  await expect.element(dialog).not.toBeInTheDocument();
  await expect.element(title(studio, 'Outside the fix preview')).toBeVisible();
  await expect
    .element(studio.getByRole('img', { name: /Outside the fix preview/ }).first())
    .toBeInTheDocument();
  await expect
    .element(studio.getByRole('button', { name: 'Undo', exact: true }))
    .toHaveAccessibleDescription('change made outside the editor');
  // Reopening must compute a fresh preview for the replacement chart.
  await check.getByRole('button', { name: 'Preview fix', exact: true }).click();
  await expect
    .element(dialog.getByRole('button', { name: 'Apply improvement', exact: true }))
    .toBeEnabled();
});

test('a formatting-only outside edit adopts its revision without adding an undo step', async () => {
  const initial = newProject(structuredClone(revenueSpec));
  const trace = traceRequests();
  const studio = await renderStudio({ store: 'local', hash: '#/data', project: initial });
  if (!studio.local) throw new Error('Expected a local server.');
  await trace.start();
  const route = parseAppRoute(location.hash);
  if (route.name !== 'chart') throw new Error('Expected an open chart.');
  const changed = Promise.withResolvers<void>();
  onTestFinished(onLibraryChange(() => changed.resolve()));
  // The file's bytes and revision change while its parsed project remains deeply equal.
  await studio.local.writeFile(path(), JSON.stringify(initial));
  expect((await studio.local.request('/charts')).status).toBe(200);
  await changed.promise;
  await expect
    .poll(() => trace.requests.filter(({ path }) => path === `/_studio/v1/charts/${route.id}`))
    .toEqual([{ method: 'GET', path: `/_studio/v1/charts/${route.id}` }]);
  const undo = studio.getByRole('button', { name: 'Undo', exact: true });
  await expect.element(undo).toBeDisabled();
  await expect.element(saveStatus(studio)).toMatchTextContent(/^Saved$/);
  await renameDocument(studio, 'Saved after formatting outside');
  await expect.element(saveStatus(studio)).toMatchTextContent(/^Saved$/);
  expect(await studio.local.readFile(path())).toBe(
    pretty(titled(initial, 'Saved after formatting outside')),
  );
  await expect
    .element(undo)
    .toHaveAccessibleDescription('Rename to “Saved after formatting outside”');
});
