/** Exercises saving while the folder changes underneath: event order, conflicts, stopped notices, reconnect and lost responses. */
import { chartProject } from '@openstudio/core/test/generate/charts';
import { chartTitle } from '@openstudio/library/chart-record';
import { HttpResponse } from 'msw';
import { expect, onTestFinished, test, vi } from 'vitest';
import { parseAppRoute } from '../app/routes';
import { announceLibraryChange, onLibraryChange } from '../charts/library-events';
import { holdAutosave, saveStatus } from '../test/autosave';
import { documentMenu, renameDocument, retitled } from '../test/document-menu';
import { network } from '../test/network/browser';
import { forwardToServer, localRoute } from '../test/network/studio-server';
import { renderStudio } from '../test/studio';
import { expectTooltip } from '../test/tooltip';
import { outsideWrite, path, pretty, traceRequests } from './live-changes.test-support';

test('an own save keeps its editor undo step when its event arrives before the save response', async () => {
  const initial = chartProject('line', { title: 'Original chart', refine: 0, subtitle: '' });
  const responseReady = Promise.withResolvers<void>();
  const release = Promise.withResolvers<void>();
  onTestFinished(() => release.resolve());
  const trace = traceRequests(async (request) => {
    if (request.method === 'PUT') {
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
  expect(window.dispatchEvent(new Event('beforeunload', { cancelable: true }))).toBe(false);
  const undo = studio.getByRole('button', { name: 'Undo', exact: true });
  await expect.element(undo).toHaveAccessibleDescription('Rename to “Saved by this editor”');
  release.resolve();
  await expect.element(saveStatus(studio)).toHaveTextContent('Saved');
  expect(window.dispatchEvent(new Event('beforeunload', { cancelable: true }))).toBe(true);
  await expectTooltip(studio, undo, /^Undo: rename to “Saved by this editor”$/);
  const route = parseAppRoute(location.hash);
  if (route.name !== 'chart') throw new Error('Expected an open chart.');
  expect(trace.requests).toEqual([
    { method: 'GET', path: `/_studio/v1/charts/${route.id}/meta` },
    { method: 'PUT', path: `/_studio/v1/charts/${route.id}` },
  ]);
  await undo.click();
  await expect.element(documentMenu(studio, chartTitle(initial.spec))).toBeVisible();
});

test('unsaved edits survive an outside event and the next save reports the folder conflict', async () => {
  const initial = chartProject('line', { title: 'Original chart', refine: 0, subtitle: '' });
  const trace = traceRequests();
  const studio = await renderStudio({ store: 'local', hash: '#/data', project: initial });
  await trace.start();
  holdAutosave();
  await renameDocument(studio, 'Unsaved in this tab');
  // Check before any waiting assertion advances the held autosave delay.
  expect(
    documentMenu(studio, 'Unsaved in this tab')
      .elements()
      .map((element) => element.getAttribute('aria-label')),
  ).toEqual(['Unsaved in this tab, document menu']);
  expect(await studio.local?.readFile(path())).toBe(pretty(initial));
  // Observe the outside write after the dirty edit, excluding open-time reads.
  trace.requests.length = 0;
  const outside = retitled(initial, 'Outside while dirty');
  await outsideWrite(studio, outside);
  expect(trace.requests).toEqual([{ method: 'GET', path: '/_studio/v1/charts' }]);
  expect(
    documentMenu(studio, 'Unsaved in this tab')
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
      "This chart's file was changed outside this tab.Loading the latest chart discards this tab’s edits. Keeping this tab replaces the entire chart at revision 2.Load the newer versionKeep this tab's version",
    );
  expect(await studio.local?.readFile(path())).toBe(pretty(outside));
  const newer = retitled(initial, 'Changed again');
  await outsideWrite(studio, newer);
  const keep = notice.getByRole('button', { name: "Keep this tab's version" });
  await keep.click();
  await expect
    .element(notice)
    .toHaveTextContent(
      "This chart's file was changed outside this tab.Loading the latest chart discards this tab’s edits. Keeping this tab replaces the entire chart at revision 3.Load the newer versionKeep this tab's version",
    );
  expect(await studio.local?.readFile(path())).toBe(pretty(newer));
  await keep.click();
  await expect.element(saveStatus(studio)).toMatchTextContent(/^Saved$/);
  await expect.element(keep).not.toBeInTheDocument();
  expect(await studio.local?.readFile(path())).toBe(
    pretty(retitled(initial, 'Unsaved in this tab')),
  );
});

test('a stopped edit saves after reconnect with no new edit and clears the stopped notice', async () => {
  const initial = chartProject('line', { title: 'Original chart', refine: 0, subtitle: '' });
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
  expect(await studio.local.readFile(path())).toBe(pretty(retitled(initial, 'Retry this edit')));
});

test('an outside event during an in-flight save waits for the save to settle before reloading', async () => {
  const initial = chartProject('line', { title: 'Original chart', refine: 0, subtitle: '' });
  let intercept = false;
  const responseReady = Promise.withResolvers<void>();
  const release = Promise.withResolvers<void>();
  onTestFinished(() => release.resolve());
  network.use(
    localRoute(
      'PUT',
      () => intercept,
      async ({ request }) => {
        const response = await forwardToServer(request);
        responseReady.resolve();
        await release.promise;
        return response;
      },
    ),
  );
  const studio = await renderStudio({ store: 'local', hash: '#/data', project: initial });
  intercept = true;
  await renameDocument(studio, 'Save in flight');
  await responseReady.promise;
  const outside = retitled(initial, 'Outside after write');
  await outsideWrite(studio, outside);
  expect(
    documentMenu(studio, 'Save in flight')
      .elements()
      .map((element) => element.getAttribute('aria-label')),
  ).toEqual(['Save in flight, document menu']);
  const route = parseAppRoute(location.hash);
  if (route.name !== 'chart') throw new Error('Expected an open chart.');
  // The stream and another writer's channel can deliver older announcements after newer ones.
  announceLibraryChange(route.id, 2);

  release.resolve();
  await expect.element(documentMenu(studio, 'Outside after write')).toBeVisible();
  await expect.element(saveStatus(studio)).toHaveTextContent('Saved');
  await studio.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect.element(documentMenu(studio, 'Save in flight')).toBeVisible();
});

test('Keep pressed while stopped retries the overwrite and clears the conflict after reconnect', async () => {
  const initial = chartProject('line', { title: 'Original chart', refine: 0, subtitle: '' });
  const studio = await renderStudio({ store: 'local', hash: '#/data', project: initial });
  if (!studio.local) throw new Error('Expected a local server.');
  holdAutosave();
  await renameDocument(studio, 'Keep this version through restart');
  await outsideWrite(studio, retitled(initial, 'Conflicting outside version'));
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
    pretty(retitled(initial, 'Keep this version through restart')),
  );
});

test('a write whose response was lost is saved on reconnect without another revision', async () => {
  const initial = chartProject('line', { title: 'Original chart', refine: 0, subtitle: '' });
  const project = retitled(initial, 'Landed before the response was lost');
  let loseResponse = false;
  network.use(
    localRoute(
      'PUT',
      () => loseResponse,
      async ({ request }) => {
        loseResponse = false;
        const response = await forwardToServer(request);
        await response.body?.cancel();
        return HttpResponse.error();
      },
    ),
  );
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
  const initial = chartProject('line', { title: 'Original chart', refine: 0, subtitle: '' });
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
  await expect.element(documentMenu(studio, chartTitle(initial.spec))).toBeVisible();
  await studio.local.restart();
  await expect
    .element(studio.getByRole('region', { name: 'Notification' }))
    .not.toBeInTheDocument();
  await expect.element(saveStatus(studio)).toHaveTextContent('Saved');
  expect(await (await studio.local.request(`/charts/${route.id}`)).json()).toEqual(before);
});

test('a conditional PUT conflict adopts an identical project that already landed', async () => {
  const initial = chartProject('line', { title: 'Original chart', refine: 0, subtitle: '' });
  let race = false;
  const statuses: number[] = [];
  network.use(
    localRoute(
      'PUT',
      () => race,
      async ({ request }) => {
        race = false;
        const stale = request.clone();
        const headers = new Headers(request.headers);
        headers.set('If-Match', '*');
        const landed = await forwardToServer(request, headers);
        statuses.push(landed.status);
        await landed.body?.cancel();
        const refused = await forwardToServer(stale);
        statuses.push(refused.status);
        return refused;
      },
    ),
  );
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
    body: pretty(retitled(initial, 'The identical project landed first')),
  });
  await renameDocument(studio, 'Saved after adopting the landed revision');
  await expect.element(saveStatus(studio)).toHaveTextContent('Saved');
  const next = await (await studio.local.request(`/charts/${route.id}/meta`)).json();
  expect({ revision: next.revision, body: await studio.local.readFile(path()) }).toEqual({
    revision: 3,
    body: pretty(retitled(initial, 'Saved after adopting the landed revision')),
  });
});
