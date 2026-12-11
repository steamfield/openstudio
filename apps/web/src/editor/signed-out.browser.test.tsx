/** Exercises ended sessions and reconnect recovery through the real editor and servers. */
import { parseProject, type StudioProject, serializeProject } from '@openstudio/core/project';
import { expect, test, vi } from 'vitest';
import { commands } from 'vitest/browser';
import { requestLeave } from '../app/leave-guard';
import { parseAppRoute } from '../app/routes';
import { openStore } from '../store/open-store';
import { holdAutosave, saveStatus } from '../test/autosave';
import { renameDocument } from '../test/document-menu';
import { accountsServer } from '../test/local-server';
import { renderStudio } from '../test/studio';

const SIGNED_OUT =
  'Signed outYour edits are kept in this tab. Sign in again in a new tab, and they save here.Sign in';

/** Returns the open chart's id.
 * @throws Error when the editor has no chart route.
 */
function chartId(): string {
  const route = parseAppRoute(location.hash);
  if (route.name !== 'chart') throw new Error('Expected an open chart.');
  return route.id;
}

/** Produces the complete project expected after a document rename. */
function titled(project: StudioProject, title: string): StudioProject {
  return { ...project, spec: { ...project.spec, chrome: { ...project.spec.chrome, title } } };
}

/** Reads the entire persisted chart even while the browser session is ended.
 * @throws Command or project-format errors when the chart cannot be read.
 */
async function diskProject(key: string, id: string): Promise<StudioProject> {
  return parseProject(await commands.localRead(key, `charts/${id}.studio.json`));
}

/** Checks the complete signed-out notice and the sign-in link's navigation contract. */
async function expectSignedOut(studio: Awaited<ReturnType<typeof renderStudio>>) {
  const notice = studio.getByRole('region', { name: 'Notification', exact: true });
  await expect.element(saveStatus(studio)).toHaveTextContent('Not saved');
  await expect
    .poll(() =>
      notice
        .getByRole('status')
        .elements()
        .map((element) => element.textContent),
    )
    .toEqual([SIGNED_OUT]);
  const link = notice.getByRole('link', { name: 'Sign in', exact: true });
  await expect.element(link).toBeVisible();
  const element = await link.findElement();
  expect({
    href: element.getAttribute('href'),
    target: element.getAttribute('target'),
    rel: element.getAttribute('rel'),
  }).toEqual({ href: '/sign-in', target: '_blank', rel: 'noopener' });
  return notice;
}

test.each([
  'autosave',
  'leave request',
] as const)('a signed-out edit from %s stays in the tab and saves on reconnect with its Undo step', async (path) => {
  const server = await accountsServer();
  const studio = await renderStudio();
  const id = chartId();
  const initial = await diskProject(server.key, id);
  await renameDocument(studio, 'Saved before sign-out');
  await expect.element(saveStatus(studio)).toHaveTextContent('Saved');
  const before = titled(initial, 'Saved before sign-out');
  expect(await diskProject(server.key, id)).toEqual(before);

  await server.signOut(server.accounts.admin.email);
  if (path === 'leave request') holdAutosave();
  await renameDocument(studio, 'Pending after sign-out');
  if (path === 'leave request') {
    await new Promise<void>((resolve) => requestLeave(resolve));
  }
  const notice = await expectSignedOut(studio);
  expect(await diskProject(server.key, id)).toEqual(before);
  await expect
    .element(
      studio.getByRole('button', {
        name: 'Pending after sign-out, document menu',
        exact: true,
      }),
    )
    .toBeVisible();

  await server.signIn(server.accounts.admin.email);
  await expect.element(saveStatus(studio)).toHaveTextContent('Saved');
  await expect.element(notice).not.toBeInTheDocument();
  const response = await server.request(`/charts/${id}`);
  expect(response.status).toBe(200);
  expect(parseProject((await response.json()).body)).toEqual(
    titled(initial, 'Pending after sign-out'),
  );
  const undo = studio.getByRole('button', { name: 'Undo', exact: true });
  await expect.element(undo).toHaveAccessibleDescription('Rename to “Pending after sign-out”');
  await undo.click();
  await expect.element(saveStatus(studio)).toHaveTextContent('Saved');
  expect(await diskProject(server.key, id)).toEqual(before);
});

test('a signed-out overwrite retries as an overwrite after sign-in and reconnect', async () => {
  const server = await accountsServer();
  const studio = await renderStudio();
  const id = chartId();
  const initial = await diskProject(server.key, id);
  const { store } = await openStore();
  const record = await store.get(id);
  if (!record) throw new Error('Expected the chart in the server library.');
  holdAutosave();
  await renameDocument(studio, 'Keep my pending version');
  const outside = titled(initial, 'Another author changed it');
  await store.put(
    { ...record, body: serializeProject(outside) },
    {
      expectedRevision: record.meta.revision,
    },
  );
  window.dispatchEvent(new PageTransitionEvent('pagehide'));
  // Drop the held debounce: only the pagehide request can complete this save.
  vi.useRealTimers();
  const notice = studio.getByRole('region', { name: 'Notification', exact: true });
  const keep = notice.getByRole('button', { name: "Keep this tab's version", exact: true });
  await expect.element(keep).toBeVisible();
  await server.signOut(server.accounts.admin.email);
  await keep.click();
  await expectSignedOut(studio);
  expect(await diskProject(server.key, id)).toEqual(outside);
  await renameDocument(studio, 'Keep my latest pending version');
  await expectSignedOut(studio);
  expect(await diskProject(server.key, id)).toEqual(outside);
  await server.signIn(server.accounts.admin.email);
  await expect.element(saveStatus(studio)).toHaveTextContent('Saved');
  await expect.element(notice).not.toBeInTheDocument();
  const response = await server.request(`/charts/${id}`);
  expect(response.status).toBe(200);
  expect(parseProject((await response.json()).body)).toEqual(
    titled(initial, 'Keep my latest pending version'),
  );
  await expect
    .element(studio.getByRole('button', { name: 'Undo', exact: true }))
    .toHaveAccessibleDescription('Rename to “Keep my latest pending version”');
});

test('a stopped local server shows its stopped notice and keeps the unsaved title', async () => {
  const studio = await renderStudio({ store: 'local' });
  if (!studio.local) throw new Error('Expected a local server.');
  const id = chartId();
  await renameDocument(studio, 'Saved on this computer');
  await expect.element(saveStatus(studio)).toHaveTextContent('Saved');
  const before = await diskProject(studio.local.token, id);
  await studio.local.stop();
  await renameDocument(studio, 'Pending on this computer');
  await expect.element(saveStatus(studio)).toHaveTextContent('Not saved');
  const notice = studio.getByRole('region', { name: 'Notification', exact: true });
  await expect
    .element(notice)
    .toHaveTextContent(
      'OpenStudio on this computer stoppedStart it again; your edits are kept in this tab.',
    );
  expect((await notice.findElement()).textContent).toBe(
    'OpenStudio on this computer stoppedStart it again; your edits are kept in this tab.',
  );
  await expect
    .element(notice.getByRole('link', { name: 'Sign in', exact: true }))
    .not.toBeInTheDocument();
  expect(await diskProject(studio.local.token, id)).toEqual(before);
  await expect
    .element(
      studio.getByRole('button', {
        name: 'Pending on this computer, document menu',
        exact: true,
      }),
    )
    .toBeVisible();
});

test('a stopped accounts server shows not answering without a sign-in link', async () => {
  const server = await accountsServer();
  const studio = await renderStudio();
  const id = chartId();
  const before = await diskProject(server.key, id);
  await commands.localStop(server.key);
  await renameDocument(studio, 'Pending on the server');
  await expect.element(saveStatus(studio)).toHaveTextContent('Not saved');
  const notice = studio.getByRole('region', { name: 'Notification', exact: true });
  await expect
    .poll(() =>
      notice
        .getByRole('status')
        .elements()
        .map((element) => element.textContent),
    )
    .toEqual([
      `${server.folder} is not answeringYour edits are kept in this tab and save when it answers.`,
    ]);
  await expect
    .element(notice.getByRole('link', { name: 'Sign in', exact: true }))
    .not.toBeInTheDocument();
  expect(await diskProject(server.key, id)).toEqual(before);
});
