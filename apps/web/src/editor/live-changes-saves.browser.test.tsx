/** Exercises saving while the folder changes underneath: event order, conflicts, stopped notices, reconnect and lost responses. */

import { newProject } from '@openstudio/core/project';
import { revenueSpec } from '@openstudio/core/samples/patterns';
import { chartTitle } from '@openstudio/library/chart-record';
import { expect, onTestFinished, test, vi } from 'vitest';
import { parseAppRoute } from '../app/routes';
import { announceLibraryChange, onLibraryChange } from '../charts/library-events';
import { holdAutosave, saveStatus } from '../test/autosave';
import { renameDocument } from '../test/document-menu';
import { renderStudio } from '../test/studio';
import { expectTooltip } from '../test/tooltip';
import {
  outsideWrite,
  path,
  pretty,
  title,
  titled,
  traceRequests,
} from './live-changes.test-support';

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
