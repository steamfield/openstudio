import { chartFixture } from '@openstudio/library/test/chart-fixtures';
import { expect, onTestFinished, test } from 'vitest';
import { openStore } from '../../store/open-store';
import { network } from '../../test/network/browser';
import { holdStudioRequest, refuseRequests } from '../../test/network/studio-server';
import {
  openRentsPublish,
  publishButton,
  publishElsewhere,
  publishFromCard,
  republishButton,
  serverPublication,
} from './hosted.test-support';

const PUBLISH_PATH = '/_studio/v1/charts/rents/publish';

test('a storage failure keeps the chart unpublished and Try again publishes it', async () => {
  const { server, studio } = await openRentsPublish();
  let refusing = true;
  network.use(
    refuseRequests(
      'POST',
      (path) => path === PUBLISH_PATH,
      {
        status: 503,
        code: 'publish_failed',
        message:
          'Published files could not be updated. Try again. If it keeps failing, ask an admin to check the server log.',
      },
      () => refusing,
    ),
  );
  await publishButton(studio).click();
  const alert = studio.getByRole('alert');
  await expect
    .element(alert)
    .toMatchTextContent(
      /^Not published\.Published files could not be updated\. Try again\. If it keeps failing, ask an admin to check the server log\.Try again$/,
    );
  await expect.element(publishButton(studio)).toBeVisible();
  expect(await serverPublication(server)).toMatchObject({ published: false, version: 0 });
  refusing = false;
  await alert.getByRole('button', { name: 'Try again' }).click();
  await expect.element(republishButton(studio)).toBeVisible();
  await expect.element(studio.getByText('Published version 1.', { exact: true })).toBeVisible();
  expect(await serverPublication(server)).toMatchObject({ published: true, version: 1 });
});

test('a failed Republish says the previous version is still live', async () => {
  const { server, studio } = await openRentsPublish();
  await publishFromCard(studio);
  network.use(
    refuseRequests('POST', (path) => path === PUBLISH_PATH, {
      status: 429,
      code: 'publish_quota',
      message: "You've reached today's publishing limit on this server.",
    }),
  );
  await republishButton(studio).click();
  const alert = studio.getByRole('alert');
  await expect
    .element(alert)
    .toMatchTextContent(
      /^Not published\. The previous version is still live\.You've reached today's publishing limit on this server\.Try again$/,
    );
  await expect.element(studio.getByRole('link', { name: 'View published chart' })).toBeVisible();
  expect(await serverPublication(server)).toMatchObject({ published: true, version: 1 });
});

test('a publication made elsewhere refreshes the card before the next Republish', async () => {
  const { server, studio } = await openRentsPublish();
  await expect.element(publishButton(studio)).toBeVisible();
  await publishElsewhere(server, 'rents', 1, 0);
  await publishButton(studio).click();
  await expect
    .element(studio.getByRole('alert'))
    .toMatchTextContent(
      /^Not published\. The previous version is still live\.Republished elsewhere as version 1\. Republish again to replace it\.Try again$/,
    );
  await republishButton(studio).click();
  await expect.element(studio.getByText('Published version 2.', { exact: true })).toBeVisible();
  expect(await serverPublication(server)).toMatchObject({ published: true, version: 2 });
});

test('a colleague’s save that lands before Publish shows the conflict notice', async () => {
  const { server, studio } = await openRentsPublish();
  const colleague = server.as(server.accounts.admin.email);
  const released = Promise.withResolvers<void>();
  const asked = Promise.withResolvers<void>();
  network.use(
    holdStudioRequest('/charts/rents/publish', released.promise, {
      method: 'POST',
      onHeld: () => asked.resolve(),
    }),
  );
  await publishButton(studio).click();
  await asked.promise;
  const saved = await colleague.request('/charts/rents', {
    method: 'PUT',
    headers: { 'Content-Type': 'text/plain', 'If-Match': '"1"' },
    body: chartFixture('rents', { title: 'Rents by city' }).body,
  });
  expect(saved.status).toBe(200);
  // Let this tab show the colleague's save first, so the notice is the publish's own answer.
  await expect.element(studio.getByRole('banner')).toMatchTextContent(/Rents by city/);
  released.resolve();
  await expect
    .element(studio.getByRole('alert'))
    .toMatchTextContent(
      /^This chart was changed by someone else\.Loading the latest chart discards this tab’s edits\. Keeping this tab replaces the entire chart at revision 2\.Load the newer versionKeep this tab's version$/,
    );
  await expect.element(publishButton(studio)).toBeVisible();
  expect(await serverPublication(server)).toMatchObject({ published: false, version: 0 });
});

test('keeping this tab after a Publish conflict cannot replace a later unseen revision', async () => {
  const release = Promise.withResolvers<void>();
  onTestFinished(() => release.resolve());
  const { server, studio } = await openRentsPublish({
    async before() {
      network.use(holdStudioRequest('/events', release.promise));
    },
  });
  const colleague = server.as(server.accounts.admin.email);
  async function save(title: string, revision: number) {
    const answer = await colleague.request('/charts/rents', {
      method: 'PUT',
      headers: { 'Content-Type': 'text/plain', 'If-Match': `"${revision}"` },
      body: chartFixture('rents', { title }).body,
    });
    expect(answer.status).toBe(200);
  }
  const notice = studio.getByRole('alert');
  await expect.element(publishButton(studio)).toBeVisible();
  await save('An earlier revision', 1);
  await publishButton(studio).click();
  await expect.element(notice).toMatchTextContent(/at revision 2\./);
  await save('A later revision', 2);
  const { store } = await openStore();
  const later = await store.get('rents');
  if (!later) throw new Error('Expected the colleague’s saved chart.');
  expect(later.meta.revision).toBe(3);
  const time = new Intl.DateTimeFormat(undefined, {
    hour: '2-digit',
    minute: '2-digit',
  }).format(later.meta.updatedAt);
  await notice.getByRole('button', { name: "Keep this tab's version" }).click();
  await expect
    .element(notice)
    .toHaveTextContent(
      `Ada changed this chart at ${time}.Loading the latest chart discards this tab’s edits. Keeping this tab replaces the entire chart at revision 3.Load the newer versionKeep this tab's version`,
    );
  expect(await store.get('rents')).toEqual(later);
});

test('with publishing turned off the card and the top bar badge stay hidden', async () => {
  const { studio } = await openRentsPublish({
    async before(server) {
      const answer = await server.as(server.accounts.admin.email).request('/admin/published', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ enabled: false }),
      });
      expect(answer.status).toBe(200);
    },
  });
  await expect.element(studio.getByRole('button', { name: 'Image', exact: true })).toBeVisible();
  await expect.element(publishButton(studio)).not.toBeInTheDocument();
  await expect
    .element(studio.getByRole('banner').getByText('Not published'))
    .not.toBeInTheDocument();
});

test('a live chart keeps its links and Unpublish after publishing is turned off', async () => {
  const { studio } = await openRentsPublish({
    async before(server) {
      await publishElsewhere(server, 'rents', 1, 0);
      const answer = await server.as(server.accounts.admin.email).request('/admin/published', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ enabled: false }),
      });
      expect(answer.status).toBe(200);
    },
  });
  await expect.element(republishButton(studio)).toBeDisabled();
  await expect
    .element(studio.getByText('An admin has turned off publishing on this server.'))
    .toBeVisible();
  await expect
    .element(studio.getByRole('button', { name: 'Unpublish', exact: true }))
    .toBeEnabled();
  await expect.element(studio.getByRole('link', { name: 'View published chart' })).toBeVisible();
});
