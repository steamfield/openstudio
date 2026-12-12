/** Exercises stopped overwrite retries against intervening member writes and repeated flushes. */
import { parseProject, type StudioProject, serializeProject } from '@openstudio/core/project';
import { HttpResponse } from 'msw';
import { expect, onTestFinished, test, vi } from 'vitest';
import { parseAppRoute } from '../app/routes';
import { openStore } from '../store/open-store';
import { holdAutosave, saveStatus } from '../test/autosave';
import { renameDocument } from '../test/document-menu';
import { accountsServer } from '../test/local-server';
import { network as pageNetwork } from '../test/network/browser';
import { localRoute, requestPath } from '../test/network/studio-server';
import { renderStudio } from '../test/studio';

/** Returns a complete project after a document rename. */
function titled(project: StudioProject, title: string): StudioProject {
  return { ...project, spec: { ...project.spec, chrome: { ...project.spec.chrome, title } } };
}

/** Holds network responses while leaving the app's stores and sessions real. */
function holdNetwork() {
  const reconnect = Promise.withResolvers<void>();
  const putReady = Promise.withResolvers<void>();
  const putRelease = Promise.withResolvers<void>();
  const requests: { path: string; body: unknown; expected: string | null }[] = [];
  const control = {
    holdEvents: false,
    offline: false,
    putPath: '',
    reconnect,
    putReady,
    putRelease,
    requests,
  };
  pageNetwork.use(
    localRoute(
      '*',
      () => true,
      async ({ request }) => {
        const path = requestPath(request);
        const { signal } = request;
        if (path === '/_studio/v1/events' && control.holdEvents) {
          const aborted = new Promise<void>((resolve) => {
            if (signal.aborted) resolve();
            else signal.addEventListener('abort', () => resolve(), { once: true });
          });
          await Promise.race([reconnect.promise, aborted]);
          if (signal.aborted) return HttpResponse.error();
        }
        if (path.startsWith('/_studio/v1/charts/') && control.offline) return HttpResponse.error();
        if (request.method === 'PUT' && path === control.putPath) {
          requests.push({
            path,
            body: await request.clone().text(),
            expected: request.headers.get('If-Match'),
          });
          putReady.resolve();
          await putRelease.promise;
        }
        // Anything not refused or held reaches the real server as it is.
      },
    ),
  );
  onTestFinished(() => {
    reconnect.resolve();
    putRelease.resolve();
  });
  return control;
}

/** Holds reconnect requests while a real sign-out stops an explicitly chosen overwrite.
 * @throws Server, store or browser errors when the scenario cannot reach its stopped save.
 */
async function stoppedOverwrite(signedOut = true) {
  const server = await accountsServer();
  const network = holdNetwork();
  const studio = await renderStudio();
  const route = parseAppRoute(location.hash);
  if (route.name !== 'chart') throw new Error('Expected an open chart.');
  const id = route.id;
  const { store } = await openStore();
  const record = await store.get(id);
  if (!record) throw new Error('Expected a stored chart.');
  const initial = parseProject(record.body);
  // Waiting browser commands can move held timers. Keep the editor's draft off the server
  // until the competing write is committed, while the other store still makes its real PUT.
  const draftRelease = Promise.withResolvers<void>();
  onTestFinished(() => draftRelease.resolve());
  pageNetwork.use(
    localRoute(
      'PUT',
      (path) => path === `/_studio/v1/charts/${id}`,
      async ({ request }) => {
        if (
          parseProject(await request.clone().text()).spec.chrome?.title === 'Ada keeps this draft'
        )
          await draftRelease.promise;
      },
    ),
  );
  holdAutosave();
  await renameDocument(studio, 'Ada keeps this draft');
  const conflicting = await store.put(
    {
      ...record,
      body: serializeProject(titled(initial, 'First outside edit')),
    },
    { expectedRevision: record.meta.revision },
  );
  draftRelease.resolve();
  window.dispatchEvent(new PageTransitionEvent('pagehide'));
  // Drop the held debounce: only the pagehide request can complete this save.
  vi.useRealTimers();
  const notice = studio.getByRole('region', { name: 'Notification', exact: true });
  const keep = notice.getByRole('button', { name: "Keep this tab's version", exact: true });
  await expect.element(keep).toBeVisible();
  network.holdEvents = true;
  if (signedOut) await server.signOut(server.accounts.admin.email);
  else network.offline = true;
  await keep.click();
  await expect.element(saveStatus(studio)).toHaveTextContent('Not saved');
  await expect
    .element(notice.getByRole('status'))
    .toHaveTextContent(
      signedOut
        ? 'Signed outYour edits are kept in this tab. Sign in again in a new tab, and they save here.Sign in'
        : `${server.folder} is not answeringYour edits are kept in this tab and save when it answers.`,
    );
  return { server, studio, id, initial, conflicting, notice, network };
}

test.each([
  'autosave',
  'reconnect',
] as const)('a stopped overwrite retried by %s refuses a newer member revision', async (retry) => {
  const { server, studio, id, initial, conflicting, notice, network } = await stoppedOverwrite();
  const bea = await server.signIn(server.accounts.member.email);
  const outside = titled(initial, 'Bea saved a newer revision');
  const written = await server.request(`/charts/${id}`, {
    method: 'PUT',
    headers: {
      'X-OpenStudio-Token': bea.token,
      'If-Match': `"${conflicting.revision}"`,
      'Content-Type': 'text/plain',
    },
    body: serializeProject(outside),
  });
  expect(written.status).toBe(200);
  const { updatedAt } = await written.json();
  const conflictText = `Bea changed this chart at ${new Intl.DateTimeFormat(undefined, {
    hour: '2-digit',
    minute: '2-digit',
  }).format(updatedAt)}.Load the newer versionKeep this tab's version`;
  await server.signIn(server.accounts.admin.email);
  if (retry === 'reconnect') network.reconnect.resolve();
  else window.dispatchEvent(new PageTransitionEvent('pagehide'));
  await expect.element(notice.getByRole('status')).not.toBeInTheDocument();
  await expect.element(notice.getByRole('alert')).toHaveTextContent(conflictText);
  expect((await notice.getByRole('alert').findElement()).textContent).toBe(conflictText);
  await expect.element(saveStatus(studio)).toHaveTextContent('Not saved');
  const stored = await server.request(`/charts/${id}`);
  expect(stored.status).toBe(200);
  expect(parseProject((await stored.json()).body)).toEqual(outside);
});

test('pagehide and a hidden tab share one pending overwrite of an unchanged draft', async () => {
  const { server, studio, id, initial, conflicting, network } = await stoppedOverwrite(false);
  network.offline = false;
  network.putPath = `/_studio/v1/charts/${id}`;
  const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
  onTestFinished(() => visibility.mockRestore());
  window.dispatchEvent(new PageTransitionEvent('pagehide'));
  await network.putReady.promise;
  document.dispatchEvent(new Event('visibilitychange'));
  network.putRelease.resolve();
  await expect.element(saveStatus(studio)).toHaveTextContent('Saved');
  expect(network.requests).toEqual([
    {
      path: `/_studio/v1/charts/${id}`,
      body: serializeProject(titled(initial, 'Ada keeps this draft')),
      expected: `"${conflicting.revision}"`,
    },
  ]);
  const stored = await server.request(`/charts/${id}`);
  expect(stored.status).toBe(200);
  expect(parseProject((await stored.json()).body)).toEqual(titled(initial, 'Ada keeps this draft'));
});
