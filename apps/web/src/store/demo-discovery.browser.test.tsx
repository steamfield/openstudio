/**
 * The static demo page carries no server tag. These cases cover how it picks a library from a
 * remembered sign-in: only a member `GET /me` confirms opens the server's library, a signed-out
 * answer opens the browser's, and anything else stops the page until the person decides.
 */
import { titledChart } from '@openstudio/library/test/chart-fixtures';
import { http } from 'msw';
import { expect, onTestFinished, test, vi } from 'vitest';
import { demoMember, demoPage } from '../test/demo';
import { network } from '../test/network/browser';
import {
  forwardToServer,
  holdStudioRequest,
  localRoute,
  recordStudioExchanges,
} from '../test/network/studio-server';
import { renderStudio } from '../test/studio';
import { ME_PATH, SERVER_NOT_ANSWERING, versionMismatch } from './demo-session';

const BROWSER_STORED = 'Stored in this browser. Back up to keep them safe.';
const BROWSER_CHART = 'Kept in this browser';
const STOPPED_TITLE = 'Your account could not be opened';
const HINT = 'openstudio:member';

/** The requests the page itself makes to discover the session, without the account menu's. */
function discoveryRequests() {
  const sent = recordStudioExchanges((path) => path === ME_PATH);
  return () => sent.filter((exchange) => exchange.token === null).map(({ status }) => status);
}

function renderDemo(beforeMount: () => void | Promise<void>) {
  return renderStudio({ hash: '#/', project: titledChart(BROWSER_CHART), beforeMount });
}

async function expectBrowserLibrary(studio: Awaited<ReturnType<typeof renderDemo>>) {
  const library = studio.getByRole('navigation', { name: 'Library' });
  await expect.element(library.getByText(BROWSER_STORED, { exact: true })).toBeVisible();
  await expect
    .element(studio.getByRole('link', { name: BROWSER_CHART, exact: true }))
    .toBeVisible();
}

test('without a remembered sign-in the demo opens the browser library and never asks the server', async () => {
  const sent = discoveryRequests();
  const studio = await renderDemo(demoPage);
  await expectBrowserLibrary(studio);
  expect(sent()).toEqual([]);
});

test('an ordinary install ignores a sign-in hint without reading it', async () => {
  const sent = discoveryRequests();
  const read = vi.spyOn(Storage.prototype, 'getItem');
  onTestFinished(() => read.mockRestore());
  const studio = await renderDemo(() => localStorage.setItem(HINT, '1'));
  await expectBrowserLibrary(studio);
  expect(read.mock.calls.filter(([key]) => key === HINT)).toEqual([]);
  expect(sent()).toEqual([]);
});

test('a demo browser whose storage cannot be read opens the browser library', async () => {
  const sent = discoveryRequests();
  const studio = await renderDemo(() => {
    demoPage();
    localStorage.setItem(HINT, '1');
    const read = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('Storage is disabled.', 'SecurityError');
    });
    onTestFinished(() => read.mockRestore());
  });
  await expectBrowserLibrary(studio);
  expect(sent()).toEqual([]);
});

test('a server that answers signed out forgets the hint and opens the browser library', async () => {
  const sent = discoveryRequests();
  const studio = await renderDemo(async () => {
    const member = await demoMember();
    await member.signOut(member.accounts.admin.email);
  });
  await expectBrowserLibrary(studio);
  expect(localStorage.getItem(HINT)).toBeNull();
  expect(sent()).toEqual([401]);
});

test('a stopped server stops the page and offers Retry and Continue signed out', async () => {
  const studio = await renderDemo(async () => {
    await (await demoMember()).stop();
  });
  const page = studio.getByRole('main');
  await expect.element(page.getByText(STOPPED_TITLE, { exact: true })).toBeVisible();
  await expect.element(page.getByText(SERVER_NOT_ANSWERING, { exact: false })).toBeVisible();
  await expect.element(page.getByRole('button', { name: 'Retry', exact: true })).toBeVisible();
  await expect
    .element(page.getByRole('button', { name: 'Continue signed out', exact: true }))
    .toBeVisible();
  await expect
    .element(studio.getByRole('link', { name: BROWSER_CHART, exact: true }))
    .not.toBeInTheDocument();
  expect(localStorage.getItem(HINT)).toBe('1');
});

test('Retry asks the server again and opens the member library it confirms', async () => {
  const sent = discoveryRequests();
  const studio = await renderDemo(async () => {
    await demoMember();
    network.use(http.get(ME_PATH, () => new Response(null, { status: 503 }), { once: true }));
  });
  await expect.element(studio.getByText(STOPPED_TITLE, { exact: true })).toBeVisible();
  const member = Promise.withResolvers<void>();
  const projects = Promise.withResolvers<void>();
  const requested = Promise.withResolvers<void>();
  onTestFinished(() => {
    member.resolve();
    projects.resolve();
  });
  network.use(
    holdStudioRequest('/me', member.promise),
    holdStudioRequest('/projects', projects.promise, { onHeld: () => requested.resolve() }),
  );
  const opening = studio.getByRole('status', { name: 'Opening your charts' });
  await studio.getByRole('button', { name: 'Retry', exact: true }).click();
  await expect.element(opening).toBeVisible();
  member.resolve();
  await requested.promise;
  await expect.element(opening).toBeVisible();
  await expect
    .element(studio.getByRole('button', { name: 'Ada', exact: true }))
    .not.toBeInTheDocument();
  projects.resolve();
  await expect.element(opening).not.toBeInTheDocument();
  await expect.element(studio.getByRole('button', { name: 'Ada', exact: true })).toBeVisible();
  expect(sent()).toEqual([503, 200]);
});

test('Continue signed out forgets the hint and opens the browser library without asking again', async () => {
  const sent = discoveryRequests();
  const studio = await renderDemo(async () => {
    await (await demoMember()).stop();
  });
  await studio.getByRole('button', { name: 'Continue signed out', exact: true }).click();
  await expectBrowserLibrary(studio);
  expect(localStorage.getItem(HINT)).toBeNull();
  // The test proxy answers a stopped server with 500.
  expect(sent()).toEqual([500]);
});

test('a server on another release stops instead of opening its library', async () => {
  const studio = await renderDemo(async () => {
    const member = await demoMember();
    network.use(
      localRoute(
        'GET',
        (path) => path === ME_PATH,
        async ({ request }) => {
          const headers = new Headers(request.headers);
          headers.set('X-OpenStudio-Token', member.key);
          const answer = await (await forwardToServer(request, headers)).json();
          return Response.json({ ...answer, version: '0.0.1-older' });
        },
      ),
    );
  });
  await expect.element(studio.getByText(STOPPED_TITLE, { exact: true })).toBeVisible();
  await expect
    .element(studio.getByText(versionMismatch('0.0.1-older'), { exact: false }))
    .toBeVisible();
  await expect
    .element(studio.getByRole('button', { name: 'Ada', exact: true }))
    .not.toBeInTheDocument();
});
